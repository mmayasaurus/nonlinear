//! Only the everyday server moves Practice or gives its agents permission to work.
mod fill;
use std::fs;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError, Weak};

use axum::http::StatusCode;
use nonlinear_core::{CoreError, Home};
use nonlinear_wire::{
    CopyKind, PRACTICE_NOTE, PracticeLook, PracticeNote, WindowOp, practice_folder,
};
use rusqlite::{Connection, OpenFlags};
use serde_json::{Value, json};

use crate::refusal::Refusal;
use crate::{App, Desk, Looked, Opened, keyring, look_into};

#[derive(Default)]
pub(crate) struct Practice {
    open: Mutex<Option<Looked>>,
    job: Mutex<Option<fill::Job>>,
    stopping: AtomicBool,
}

impl App {
    pub(crate) fn is_practice(&self) -> bool {
        self.settings
            .window
            .as_ref()
            .is_some_and(|w| matches!(w.copy, CopyKind::Practice { .. }))
    }
}

pub(crate) fn everyday_only() -> Refusal {
    Refusal::forbidden("Use the everyday window for that. Nothing was changed.")
}

fn problem() -> CoreError {
    CoreError::Invalid(
        "Nonlinear couldn't read the practice copy. Check its folder and try again.".into(),
    )
}

pub(crate) fn note(folder: &Path) -> Result<Option<PracticeNote>, CoreError> {
    let path = folder.join(PRACTICE_NOTE);
    match folder.symlink_metadata() {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Ok(meta) if meta.is_dir() => {}
        _ => return Err(problem()),
    }
    if !path.try_exists().map_err(|_| problem())? {
        return Ok(None);
    }
    if !path.symlink_metadata().is_ok_and(|m| m.is_file())
        || !folder
            .join("nonlinear.db")
            .symlink_metadata()
            .is_ok_and(|m| m.is_file())
    {
        return Err(problem());
    }
    serde_json::from_slice(&fs::read(path).map_err(|_| problem())?)
        .map(Some)
        .map_err(|_| problem())
}

fn bytes(folder: &Path) -> Option<u64> {
    let mut total = 0u64;
    let mut dirs = vec![folder.to_owned()];
    while let Some(dir) = dirs.pop() {
        for entry in fs::read_dir(dir).ok()? {
            let entry = entry.ok()?;
            let meta = entry.metadata().ok()?;
            if meta.is_dir() {
                dirs.push(entry.path());
            } else if meta.is_file() {
                total = total.checked_add(meta.len())?;
            }
        }
    }
    Some(total)
}

fn read_only(folder: &Path) -> Result<Connection, CoreError> {
    let path = folder.join("nonlinear.db");
    if !path.symlink_metadata().is_ok_and(|m| m.is_file()) {
        return Err(problem());
    }
    Ok(Connection::open_with_flags(
        path,
        OpenFlags::SQLITE_OPEN_READ_ONLY,
    )?)
}

fn look(folder: &Path, note: &PracticeNote, open: bool) -> Result<PracticeLook, CoreError> {
    let db = read_only(folder)?;
    let (issues, changes, comments) = db.query_row(
        "SELECT count(*) FILTER (WHERE kind='issue.create'),
                count(*) FILTER (WHERE kind NOT IN ('issue.create','comment.add')),
                count(*) FILTER (WHERE kind='comment.add')
         FROM events WHERE id > ?1 AND actor <> 'system' AND issue_id IS NOT NULL",
        [note.after],
        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
    )?;
    Ok(PracticeLook {
        since: note.since,
        filled: note.filled,
        agents: note.agents,
        open,
        bytes: bytes(folder),
        issues,
        changes,
        comments,
    })
}

impl Practice {
    fn open(&self) -> MutexGuard<'_, Option<Looked>> {
        self.open.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub(crate) fn end(&self, desk: Option<&Arc<dyn Desk>>) {
        self.stopping.store(true, Ordering::Release);
        self.stop();
        if let Some(desk) = desk {
            let _ = close(&mut self.open(), desk);
        }
    }
}

fn close(open: &mut Option<Looked>, desk: &Arc<dyn Desk>) -> Result<(), Refusal> {
    if let Some(server) = open.take() {
        desk.close_copy(server.port);
        if !server.close() {
            return Err(Refusal::invalid(
                "Practice is still closing. Try again in a moment.",
            ));
        }
    }
    Ok(())
}

fn trash(desk: &Arc<dyn Desk>, folder: &Path) -> Result<(), Refusal> {
    // Never move a folder that another server still holds.
    let _held = Home::open(folder)?;
    desk.to_the_trash(folder)
        .map_err(|why| Refusal::new(StatusCode::BAD_GATEWAY, why))
}

pub(crate) fn answer(app: &Arc<App>, desk: &Arc<dyn Desk>, op: WindowOp) -> Result<Value, Refusal> {
    if app.linear_keys().is_none() {
        return Err(everyday_only());
    }
    app.in_place()?;
    if !matches!(
        op,
        WindowOp::PracticeOpen
            | WindowOp::PracticeLook
            | WindowOp::PracticeThrowAway
            | WindowOp::PracticeAgents(_)
    ) {
        return fill::answer(app, desk, op);
    }
    let mut open = app.practice.open();
    if app.practice.stopping.load(Ordering::Acquire) {
        return Err(CoreError::Stopping.into());
    }
    let folder = practice_folder(app.store.dir());
    let Some(mut note) = note(&folder)? else {
        if op == WindowOp::PracticeLook {
            return Ok(Value::Null);
        }
        return Err(Refusal::invalid(
            "There is no practice copy. Fill it first in Preferences.",
        ));
    };
    match op {
        WindowOp::PracticeLook => return Ok(json!(look(&folder, &note, open.is_some())?)),
        WindowOp::PracticeOpen => {
            if open.is_some() {
                return Err(Refusal::invalid(
                    "Practice is open already. Use its window.",
                ));
            }
            let copy = CopyKind::Practice {
                since: note.since,
                filled: note.filled,
            };
            let server = look_into(&folder, copy, desk.clone(), &app.settings.log)?;
            let parent = Arc::downgrade(app);
            let port = server.port;
            let this = server.server.clone();
            // The Mac must never wait here, even when it is closing the window for us.
            let closed = move || {
                let parent = parent.clone();
                let this = this.clone();
                let _ = std::thread::Builder::new()
                    .name("close practice".into())
                    .spawn(move || {
                        if let Some(app) = parent.upgrade() {
                            let mut open = app.practice.open();
                            if open.as_ref().is_some_and(|s| Arc::ptr_eq(&s.server, &this))
                                && let Some(server) = open.take()
                            {
                                server.close();
                            }
                        }
                    });
            };
            let window = Opened {
                port,
                key: server.key.clone(),
                of: note.since,
                closed: Arc::new(closed),
            };
            if let Err(why) = desk.look_inside(window) {
                server.close();
                return Err(Refusal::new(StatusCode::BAD_GATEWAY, why));
            }
            *open = Some(server);
        }
        WindowOp::PracticeThrowAway => {
            if app.practice.running() {
                return Err(Refusal::invalid(
                    "Practice is being filled. Stop the copy first.",
                ));
            }
            close(&mut open, desk)?;
            trash(desk, &folder)?;
            *app.practice
                .job
                .lock()
                .unwrap_or_else(PoisonError::into_inner) = None;
        }
        WindowOp::PracticeAgents(on) => {
            if note.agents == on {
                return Ok(Value::Null);
            }
            let server = open
                .as_ref()
                .map(|s| {
                    s.server
                        .get()
                        .and_then(Weak::upgrade)
                        .ok_or(CoreError::Stopping)
                })
                .transpose()?;
            let _calls = server.as_ref().map(|s| s.practice_calls.blocking_write());
            note.agents = on;
            let bytes = serde_json::to_vec(&note).map_err(CoreError::from)?;
            if let Some(server) = &server {
                server.in_place()?;
                if on {
                    server.keys.practice_agents(&server.store, true)?;
                }
            }
            if let Err(why) = keyring::write_in(&folder, PRACTICE_NOTE, &bytes) {
                if on && let Some(server) = &server {
                    server.keys.practice_agents(&server.store, false)?;
                }
                return Err(Refusal::invalid(format!(
                    "Couldn't save the choice for Practice. Check the disk and try again. {why}"
                )));
            }
            if !on && let Some(server) = &server {
                server.keys.practice_agents(&server.store, false)?;
            }
        }
        _ => return Err(everyday_only()),
    }
    Ok(Value::Null)
}
