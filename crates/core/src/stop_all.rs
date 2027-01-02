//! The owner's strongest pause. The writer can be busy for seconds, so the
//! live gate and the file come first. Only an explicit resume can open either.
use std::fs::File;
use std::io::{self, Read, Write};
use std::os::unix::fs::{MetadataExt, OpenOptionsExt};
use std::path::Path;
use std::sync::{
    Arc, Mutex, MutexGuard, PoisonError,
    atomic::{AtomicI64, Ordering},
};

use nonlinear_wire::{
    AskedToStop, Notice, STOP_FILE as FILE, StoppedChat, WORK_ALLOWED as OPEN, WorkStop,
};
use rusqlite::{Connection, OptionalExtension, named_params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::{CoreError, Ctx, Ms, Store, Tx, claims, store::newest_event};

const STOP: &str =
    "Everything is stopped. Stop now. Keep your claims and summarize your progress in one line.";

#[derive(Default, Serialize, Deserialize, Clone)]
struct Press {
    at: Ms,
    chats: Vec<i64>,
    // Only a live request can supply an id, never the marker on disk.
    #[serde(skip)]
    request_id: Option<uuid::Uuid>,
}

#[derive(Serialize, Deserialize)]
struct Saved {
    press: Press,
    event: i64,
    shifts: Vec<Shift>,
}

#[derive(Serialize, Deserialize)]
struct Shift {
    session: String,
    crew: i64,
    issues: Vec<String>,
    place: String,
    heard_at: Option<Ms>,
}

const RUNNING: Ms = Ms::MIN;

pub(crate) struct Gate {
    closed_at: AtomicI64,
    pending: Mutex<Option<Arc<Press>>>,
    // Serialize retries with resume. The database can be saved before the file.
    file_saved: Mutex<bool>,
}

// Leave a file in place even between stops. Truncating it needs no new data
// block. Empty, incomplete and unreadable all mean stop. Never follow a link.
fn marker(dir: &Path, create: bool) -> io::Result<File> {
    use rustix::fs::OFlags;
    let file = File::options()
        .read(true)
        .write(true)
        .create_new(create)
        .custom_flags((OFlags::NOFOLLOW | OFlags::NONBLOCK).bits() as i32)
        .open(dir.join(FILE))?;
    let info = file.metadata()?;
    if !info.is_file() || info.nlink() != 1 {
        return Err(io::ErrorKind::InvalidData.into());
    }
    Ok(file)
}

fn read_marker(dir: &Path) -> io::Result<Option<Press>> {
    let mut bytes = Vec::new();
    match marker(dir, false) {
        Ok(file) => file.take(65536).read_to_end(&mut bytes)?,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(e),
    };
    if bytes == OPEN {
        return Ok(None);
    }
    // A torn write of either form is ours. Do not overwrite a foreign file.
    let prefix = b"{\"at\":";
    if !OPEN.starts_with(&bytes) && !prefix.starts_with(&bytes) && !bytes.starts_with(prefix) {
        return Err(io::ErrorKind::InvalidData.into());
    }
    Ok(Some(serde_json::from_slice(&bytes).unwrap_or_default()))
}

fn allow_work(dir: &Path) -> io::Result<()> {
    let mut file = marker(dir, false)?;
    file.set_len(0)?;
    file.write_all(OPEN)?;
    file.sync_all()
}

// A stop belongs to the data it was pressed on. At a manual restore this
// runs before Gate::open, even if the next housekeeping precedes settlement.
pub(crate) fn leave_behind(conn: &Connection, dir: Option<&Path>) -> Result<(), CoreError> {
    if let Some(dir) = dir {
        let reset = || -> io::Result<()> {
            if read_marker(dir)?.is_some() {
                allow_work(dir)?;
            }
            Ok(())
        };
        reset().map_err(|error| CoreError::Internal(crate::error::disk_words(dir, &error)))?;
    }
    conn.execute("DELETE FROM settings WHERE key='work.stopped'", [])?;
    Ok(())
}

// Exactly the shifts that share this conversation, including the program
// identity inside a wrapper. A name guessed from a folder cannot speak for it.
fn shared_shifts(
    conn: &Connection,
    crew: i64,
    spot: &crate::Spot,
) -> Result<Vec<(i64, String)>, CoreError> {
    let Some(run) = &spot.run else {
        return Ok(vec![]);
    };
    let agents = crate::runs::agents_in_run(conn, run, spot.program_run.as_deref())?;
    let mut shifts = Vec::new();
    if agents.len() > 1 && agents.iter().any(|(id, _)| *id == crew) {
        for (id, _) in agents {
            if let Some(session) = crate::runs::known_run(conn, id, spot)? {
                shifts.push((id, session.id));
            }
        }
    }
    Ok(shifts)
}

fn instruction(event: i64) -> Notice {
    Notice {
        stop: Some(event),
        line: STOP.into(),
        ..Notice::default()
    }
}

// A shared hook never reports personal news as read. It can still print
// the global stop. Looking here changes nothing, even if the reply is lost.
pub(crate) fn shared_stop(
    conn: &Connection,
    crew: i64,
    spot: &crate::Spot,
) -> Result<Option<Notice>, CoreError> {
    let Some(state) = saved(conn)? else {
        return Ok(None);
    };
    let waiting = shared_shifts(conn, crew, spot)?.iter().any(|(id, key)| {
        !state
            .shifts
            .iter()
            .any(|s| s.crew == *id && s.session == *key && s.heard_at.is_some())
    });
    Ok(waiting.then(|| instruction(state.event)))
}

fn saved(conn: &Connection) -> Result<Option<Saved>, CoreError> {
    let text: Option<String> = conn
        .query_row(
            "SELECT value FROM settings WHERE key='work.stopped'",
            [],
            |r| r.get(0),
        )
        .optional()?;
    Ok(text.map(|s| serde_json::from_str(&s)).transpose()?)
}

fn keep(tx: &Tx, state: &Saved) -> Result<(), CoreError> {
    tx.conn.execute(
        "INSERT INTO settings(key,value) VALUES('work.stopped',?1)
        ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        [serde_json::to_string(state)?],
    )?;
    Ok(())
}

impl Gate {
    pub(crate) fn stopped_at(&self) -> Option<Ms> {
        let at = self.closed_at.load(Ordering::SeqCst);
        (at != RUNNING).then_some(at)
    }

    fn pending(&self) -> MutexGuard<'_, Option<Arc<Press>>> {
        self.pending.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub(crate) fn open(conn: &Connection, dir: &Path, now: Ms) -> Result<Self, CoreError> {
        let in_db = saved(conn)?.map(|state| state.press.at);
        let mut pending = read_marker(dir).unwrap_or_else(|_| Some(Press::default()));
        if in_db.is_some() {
            pending = None;
        }
        if let Some(press) = &mut pending
            && press.at == 0
        {
            press.at = now;
        }
        Ok(Self {
            closed_at: AtomicI64::new(
                in_db
                    .or_else(|| pending.as_ref().map(|p| p.at))
                    .unwrap_or(RUNNING),
            ),
            pending: Mutex::new(pending.map(Arc::new)),
            file_saved: Mutex::new(false),
        })
    }
}

fn shifts(conn: &Connection, now: Ms) -> Result<Vec<Shift>, CoreError> {
    let mut query =
        conn.prepare(&format!(
        "SELECT id, crew_id, CASE WHEN wrapped OR program='non' THEN 'Terminal' ELSE program END
            FROM sessions WHERE {} ORDER BY crew_id, id", claims::ON_SHIFT))?;
    let mut rows = query.query(named_params! {":now": now})?;
    let mut shifts = Vec::new();
    while let Some(row) = rows.next()? {
        let session: String = row.get(0)?;
        let issues = crate::crew::held_ids(conn, &session)?;
        shifts.push(Shift {
            session,
            crew: row.get(1)?,
            place: row.get(2)?,
            issues,
            heard_at: None,
        });
    }
    Ok(shifts)
}

impl Store {
    pub fn work_stopped(&self) -> bool {
        self.work_gate.stopped_at().is_some()
    }

    // Called only for a writable server, after the data folder has been accepted.
    pub fn prepare_stop_file(&self) -> io::Result<()> {
        match marker(self.dir(), true) {
            Ok(mut file) => {
                if !self.work_stopped() {
                    file.write_all(OPEN)?;
                }
                file.sync_all()?;
                crate::store::sync_folder(self.dir())
            }
            Err(e) if e.kind() == io::ErrorKind::AlreadyExists => {
                if self.work_stopped() && read_marker(self.dir())?.is_none() {
                    let file = marker(self.dir(), false)?;
                    file.set_len(0)?;
                    file.sync_all()?;
                }
                Ok(())
            }
            Err(e) => Err(e),
        }
    }

    /// Called with the chat book locked. No disk or writer lock here.
    pub fn block_work(&self, ctx: &Ctx, chats: Vec<i64>) -> Result<(), CoreError> {
        crate::pause::owner(ctx)?;
        let mut pending = self.work_gate.pending();
        if !self.work_stopped() {
            let at = self.now();
            self.work_gate.closed_at.store(at, Ordering::SeqCst);
            *pending = Some(Arc::new(Press {
                at,
                chats,
                request_id: ctx.request_id,
            }));
        }
        Ok(())
    }

    /// Stand in for a stop file that takes as long as this guard is kept.
    #[cfg(feature = "testing")]
    pub fn hold_stop_file(&self) -> impl Drop + '_ {
        self.work_gate
            .file_saved
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
    }

    pub fn stop_file_saved(&self) -> bool {
        *self
            .work_gate
            .file_saved
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
    }

    pub fn save_stop_file(&self) -> io::Result<()> {
        let mut saved = self
            .work_gate
            .file_saved
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        if !self.work_stopped() || *saved {
            return Ok(());
        }
        self.prepare_stop_file()?;
        let mut file = marker(self.dir(), false)?;
        file.sync_all()?;
        crate::store::sync_folder(self.dir())?;
        *saved = true;
        // The synced empty marker is sufficient even when the disk can't fit
        // a description. An incomplete description also means stopped.
        if let Some(press) = self.work_gate.pending().clone()
            && file.metadata().is_ok_and(|info| info.len() == 0)
            && file.write_all(&serde_json::to_vec(&*press)?).is_ok()
        {
            let _ = file.sync_all();
        }
        Ok(())
    }

    /// Retry a file-only stop after a crash, a busy writer or a full disk.
    pub fn save_stop(&self, ctx: &Ctx) -> Result<(), CoreError> {
        crate::pause::owner(ctx)?;
        let Some(press) = self.work_gate.pending().clone() else {
            if ctx.request_id.is_some() {
                // Remember a second press too, so a late retry cannot stop a later shift.
                self.write(ctx, "stop_all", &(), |_| Ok(()))?;
            }
            return Ok(());
        };
        let same = |current: &Arc<Press>| Arc::ptr_eq(current, &press);
        // Take the list before waiting for the writer, including when another
        // program has locked the database. Late callers join in stop_notice.
        let at_press =
            self.read(|conn| shifts(conn, claims::awake_until(conn, press.at, self.limits())?));
        // Housekeeping or an agent's next call can be the first successful save.
        let original = Ctx {
            request_id: press.request_id.or(ctx.request_id),
            ..ctx.clone()
        };
        self.write(&original, "stop_all", &(), |tx| {
            if self.work_gate.pending().as_ref().is_some_and(same) && saved(tx.conn)?.is_none() {
                let shifts = match at_press {
                    Ok(shifts) => shifts,
                    Err(_) => shifts(tx.conn, tx.now)?,
                };
                tx.event("owner.stop", None, Value::Null, json!(true))?;
                keep(
                    tx,
                    &Saved {
                        press: (*press).clone(),
                        event: newest_event(tx.conn)?,
                        shifts,
                    },
                )?;
            }
            Ok(())
        })?;
        self.work_gate.pending().take_if(|current| same(current));
        if ctx.request_id.is_some() && ctx.request_id != original.request_id {
            self.write(ctx, "stop_all", &(), |_| Ok(()))?;
        }
        Ok(())
    }

    pub fn resume_all(&self, ctx: &Ctx, event: i64) -> Result<(), CoreError> {
        crate::pause::owner(ctx)?;
        let mut file_saved = self
            .work_gate
            .file_saved
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        let mut resumed = false;
        self.write(ctx, "resume_all", &event, |tx| {
            if saved(tx.conn)?.is_none_or(|state| state.event != event) {
                return Err(CoreError::Invalid(
                    "The stop status changed. Check Crew before trying again.".into(),
                ));
            }
            // Until this transaction commits, the database still says stop.
            *file_saved = false;
            self.prepare_stop_file()
                .and_then(|()| allow_work(self.dir()))
                .map_err(|error| {
                    CoreError::Internal(crate::error::disk_words(self.dir(), &error))
                })?;
            tx.conn
                .execute("DELETE FROM settings WHERE key='work.stopped'", [])?;
            resumed = true;
            tx.event("owner.stop", None, json!(true), json!(false))
        })?;
        if resumed {
            self.work_gate.closed_at.store(RUNNING, Ordering::SeqCst);
        }
        Ok(())
    }

    pub fn work_stop(&self, active: &[i64]) -> Result<WorkStop, CoreError> {
        let file_saved = self.stop_file_saved();
        self.read(|conn| {
            let (event, at, ids, shifts) = match saved(conn)? {
                Some(state) => (
                    Some(state.event),
                    Some(state.press.at),
                    state.press.chats,
                    state.shifts,
                ),
                None => {
                    let pending = self.work_gate.pending().clone();
                    let now = claims::awake_until(conn, self.now(), self.limits())?;
                    (
                        None,
                        pending.as_ref().map(|p| p.at),
                        pending.map_or_else(|| active.to_vec(), |p| p.chats.clone()),
                        shifts(conn, now)?,
                    )
                }
            };
            let asked = shifts
                .into_iter()
                .map(|shift| AskedToStop {
                    crew: shift.crew,
                    place: shift.place,
                    issues: shift.issues,
                    heard_at: shift.heard_at,
                })
                .collect();
            let mut chats = Vec::new();
            for chat in ids {
                if let Some(mut row) = conn
                    .query_row(
                        "SELECT lead_crew,name,model FROM chats WHERE id=?1 AND emptied_at IS NULL",
                        [chat],
                        |r| {
                            Ok(StoppedChat {
                                chat,
                                crew: r.get(0)?,
                                name: r.get(1)?,
                                model: r.get(2)?,
                                finishing: active.contains(&chat),
                            })
                        },
                    )
                    .optional()?
                {
                    let request = crate::chat_says::answering(conn, chat)?;
                    if row.name.is_empty() {
                        row.name = request;
                    } else if !request.is_empty() && row.name != request {
                        row.name = format!("{} · {request}", row.name);
                    }
                    chats.push(row);
                }
            }
            Ok(WorkStop {
                file_saved,
                event,
                at,
                chats,
                asked,
                // The server knows them.
                commands: Vec::new(),
            })
        })
    }

    pub(crate) fn stop_notice(
        &self,
        crew: i64,
        spot: &crate::Spot,
        receipt: Option<i64>,
    ) -> Result<Option<Notice>, CoreError> {
        if self.work_gate.pending().is_some() {
            self.save_stop(&Ctx {
                actor: crate::Actor::Owner,
                ..crate::store::SYSTEM
            })?;
        }
        self.without_history(|tx| {
            let Some(mut state) = saved(tx.conn)? else {
                return Ok(None);
            };
            let session =
                match crate::crew::session_for_command(tx.conn, crew, spot, (tx.now, tx.limits)) {
                    // Another program in the same folder must get its own notice.
                    Err(CoreError::StandDown {
                        code: crate::StandDownCode::NameInUse,
                        ..
                    }) => None,
                    other => other?,
                };
            // A refused start has no session. Identify its later receipt without
            // opening a shift or letting it acknowledge another run's notice.
            let key = match &session {
                Some(one) => one.id.clone(),
                None => match &spot.run {
                    Some(run) => format!("run:{run}"),
                    None => format!("place:{}", spot.path().display()),
                },
            };
            if receipt.is_some_and(|event| event != state.event) {
                return Ok(None);
            }
            let mut shifts = shared_shifts(tx.conn, crew, spot)?;
            let shared = !shifts.is_empty();
            if !shared {
                shifts.push((crew, key));
            }
            let mut changed = false;
            let mut waiting = false;
            for (crew, key) in shifts {
                let shift = state
                    .shifts
                    .iter_mut()
                    .find(|s| s.crew == crew && s.session == key);
                if let Some(shift) = shift {
                    if shift.heard_at.is_some() {
                        continue;
                    }
                    if receipt.is_some() {
                        shift.heard_at = Some(tx.now);
                        changed = true;
                    }
                } else {
                    if receipt.is_some() && !shared {
                        continue;
                    }
                    let issues = crate::crew::held_ids(tx.conn, &key)?;
                    let place = if spot.program == "non" || spot.program_run.is_some() {
                        "Terminal".into()
                    } else {
                        spot.program.clone()
                    };
                    state.shifts.push(Shift {
                        crew,
                        session: key,
                        issues,
                        place,
                        heard_at: receipt.map(|_| tx.now),
                    });
                    changed = true;
                }
                waiting = true;
            }
            if changed {
                keep(tx, &state)?;
            }
            // A lost answer isn't a receipt. Repeat until the printing client confirms.
            Ok((waiting && receipt.is_none()).then(|| instruction(state.event)))
        })
    }
}

impl Tx<'_> {
    pub(crate) fn work_stopped(&self) -> bool {
        self.work_gate.stopped_at().is_some()
    }
}

pub(crate) fn held() -> CoreError {
    CoreError::StandDown {
        code: crate::StandDownCode::Paused,
        message: "Everything is stopped. Wait for the owner to resume work.".into(),
        detail: json!({"what":"all","until":null}),
    }
}
