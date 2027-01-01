//! An ordinary pause stops only new claims. A stop holds every scope until the owner resumes. Deadlines use the wall clock even when claims get extra time after sleep.
use nonlinear_wire::{PauseView, PauseWhat, Times};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use crate::accounts;
use crate::history::one;
use crate::store::newest_event;
use crate::undo::Event;
use crate::{Actor, CoreError, Ctx, Ms, StandDownCode, Store, Tx};

impl Store {
    pub fn pause(
        &self,
        ctx: &Ctx,
        what: &PauseWhat,
        until: Option<Ms>,
    ) -> Result<Vec<i64>, CoreError> {
        owner(ctx)?;
        self.write(ctx, "pause", &(what, until), |tx| {
            check_time(tx.now, until)?;
            set(tx, &scope(tx.conn, what)?, (Some(tx.now), until))
        })
    }

    pub fn go_on(&self, ctx: &Ctx, what: &PauseWhat) -> Result<Vec<i64>, CoreError> {
        owner(ctx)?;
        self.write(ctx, "go_on", what, |tx| {
            set(tx, &scope(tx.conn, what)?, (None, None))
        })
    }

    /// Resolve the words for the Mac and keep the account number through the question.
    pub fn pause_target(
        &self,
        what: &PauseWhat,
        until: Option<Ms>,
    ) -> Result<(PauseWhat, String), CoreError> {
        check_time(self.now(), until)?;
        self.read(|conn| target(conn, what))
    }

    /// Keep a no as well as a yes. Repeating the request returns the original answer.
    pub fn answer_pause(
        &self,
        ctx: &Ctx,
        what: &PauseWhat,
        until: Option<Ms>,
        resume: bool,
        confirmed: Option<(PauseWhat, String)>,
    ) -> Result<Option<Vec<i64>>, CoreError> {
        owner(ctx)?;
        self.write(ctx, "ask_pause", &(what, until, resume), |tx| {
            let Some(approved) = confirmed else {
                return Ok(None);
            };
            check_time(tx.now, until)?;
            if target(tx.conn, what)? != approved {
                return Err(missing());
            }
            let after = if resume {
                (None, None)
            } else {
                (Some(tx.now), until)
            };
            set(tx, &approved.0, after).map(Some)
        })
    }

    pub fn pauses(&self) -> Result<Vec<PauseView>, CoreError> {
        self.read(|conn| active(conn, self.now()))
    }
}

fn check_time(now: Ms, until: Option<Ms>) -> Result<(), CoreError> {
    if until.is_some_and(|at| at <= now || jiff::Timestamp::from_millisecond(at).is_err()) {
        return Err(CoreError::Invalid("Choose a time in the future.".into()));
    }
    Ok(())
}

fn target(conn: &Connection, what: &PauseWhat) -> Result<(PauseWhat, String), CoreError> {
    let key = scope(conn, what)?;
    let (_, name) = named(conn, key.clone())?.ok_or_else(missing)?;
    let words = match &key {
        PauseWhat::All => "everyone".into(),
        PauseWhat::Team(prefix) => format!("team {name} ({prefix})"),
        PauseWhat::Account(_) => format!("account {name}"),
        PauseWhat::Project(_) => format!("project {name}"),
        PauseWhat::Crew(_) => format!("agent {name}"),
    };
    Ok((key, words))
}

pub(crate) fn owner(ctx: &Ctx) -> Result<(), CoreError> {
    if ctx.actor != Actor::Owner {
        return Err(CoreError::Forbidden(
            "Only the owner can pause or resume new work.".into(),
        ));
    }
    Ok(())
}

fn missing() -> CoreError {
    CoreError::NotFound(
        "That choice is no longer available. Check the list and choose again.".into(),
    )
}

// Keep account numbers through renames. Look up names only for display, so emptying
// the trash leaves no copy of a project name in the pause or its history.
fn scope(conn: &Connection, what: &PauseWhat) -> Result<PauseWhat, CoreError> {
    Ok(match what {
        PauseWhat::Team(prefix) => PauseWhat::Team(crate::claims::team_prefix(
            conn,
            crate::teams::team_id(conn, prefix)?,
        )?),
        PauseWhat::Account(label) => {
            let account = accounts::with_label(accounts::all(conn)?, label).ok_or_else(missing)?;
            PauseWhat::Account(accounts::key(account.which()))
        }
        _ => {
            named(conn, what.clone())?.ok_or_else(missing)?;
            what.clone()
        }
    })
}

fn named(conn: &Connection, mut what: PauseWhat) -> Result<Option<(PauseWhat, String)>, CoreError> {
    let name = match &mut what {
        PauseWhat::All => Some("Everybody".into()),
        PauseWhat::Team(prefix) => conn
            .query_row(
                "SELECT name FROM teams WHERE prefix=?1 AND trashed_at IS NULL",
                [&*prefix],
                |r| r.get(0),
            )
            .optional()?,
        PauseWhat::Project(id) => one(
            conn,
            "SELECT p.name FROM projects p JOIN teams t ON p.team_id=t.id
            WHERE p.id=?1 AND p.trashed_at IS NULL AND t.trashed_at IS NULL",
            *id,
        )?,
        PauseWhat::Crew(id) => one(
            conn,
            "SELECT name FROM crew WHERE id=?1 AND trashed_at IS NULL",
            *id,
        )?,
        PauseWhat::Account(key) => accounts::all(conn)?
            .into_iter()
            .find(|a| accounts::key(a.which()) == *key)
            .map(|a| {
                key.clone_from(&a.label);
                a.label
            }),
    };
    Ok(name.map(|name| (what, name)))
}

type State = (Option<Ms>, Option<Ms>);

fn current(tx: &Tx, scope: &str) -> Result<State, CoreError> {
    Ok(tx
        .conn
        .query_row(
            "SELECT at, until_ms FROM pauses WHERE scope=?1",
            [scope],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?
        .unwrap_or_default())
}

fn set(tx: &Tx, what: &PauseWhat, after: State) -> Result<Vec<i64>, CoreError> {
    if tx.work_stopped() {
        return Err(CoreError::Invalid(
            "Everything is stopped. Choose Resume work in Crew before changing a pause.".into(),
        ));
    }
    save(tx, what, after)
}

fn save(tx: &Tx, what: &PauseWhat, after: State) -> Result<Vec<i64>, CoreError> {
    let key = serde_json::to_string(what)?;
    let before = current(tx, &key)?;
    if before == after {
        return Ok(Vec::new());
    }
    let side = |state: State| json!({"scope":what, "state":state});
    tx.event("owner.pause", None, side(before), side(after))?;
    let event = newest_event(tx.conn)?;
    tx.conn.execute("INSERT INTO pauses(scope,at,until_ms,event) VALUES(?1,?2,?3,?4)
        ON CONFLICT(scope) DO UPDATE SET at=excluded.at, until_ms=excluded.until_ms, event=excluded.event",
        params![key, after.0, after.1, event])?;
    Ok(vec![event])
}

pub(crate) fn removed_account(tx: &Tx, key: String) -> Result<(), CoreError> {
    save(tx, &PauseWhat::Account(key), (None, None)).map(drop)
}

pub(crate) fn take_back(tx: &Tx, event: &Event) -> Result<String, CoreError> {
    let what = serde_json::from_value(event.before["scope"].clone())?;
    let before: State = serde_json::from_value(event.before["state"].clone())?;
    let after: State = serde_json::from_value(event.after["state"].clone())?;
    if current(tx, &serde_json::to_string(&what)?)? != after {
        return Err(CoreError::Invalid(
            "The pause changed. Check the current pauses in Crew and accounts.".into(),
        ));
    }
    set(tx, &what, before)?;
    Ok("Undid the change to new claims.".into())
}

pub(crate) fn words(conn: &Connection, side: &Value) -> Result<Option<String>, CoreError> {
    let Some(scope) = side.get("scope") else {
        return Ok(None);
    };
    let name = match named(conn, serde_json::from_value(scope.clone())?)? {
        Some((_, name)) => name,
        None if scope.get("account").is_some() => "the removed account".into(),
        None => return Ok(None),
    };
    let state: State = serde_json::from_value(side["state"].clone())?;
    Ok(Some(match state {
        (None, _) => format!("Resumed for {name}"),
        (_, None) => format!("Paused for {name}"),
        (_, Some(until)) => format!("Paused for {name} until {}", Times::here().at(until)),
    }))
}

fn active(conn: &Connection, now: Ms) -> Result<Vec<PauseView>, CoreError> {
    let mut stmt = conn.prepare_cached(
        "SELECT event, scope, at, until_ms FROM pauses
        WHERE at IS NOT NULL AND (until_ms IS NULL OR until_ms > ?1) ORDER BY event DESC",
    )?;
    let mut rows = stmt.query([now])?;
    let mut pauses = Vec::new();
    while let Some(r) = rows.next()? {
        let what = serde_json::from_str(&r.get::<_, String>(1)?)?;
        if let Some((what, name)) = named(conn, what)? {
            pauses.push(PauseView {
                id: r.get(0)?,
                what,
                name,
                by: "owner".into(),
                at: r.get(2)?,
                until: r.get(3)?,
            });
        }
    }
    Ok(pauses)
}

/// For a proposed assignment there is no session yet. Use the crew's current
/// accounts and tell the model only which crew members a paused account affects.
pub(crate) fn for_project(
    conn: &Connection,
    now: Ms,
    project: i64,
    team: i64,
    members: &[(i64, Option<String>)],
) -> Result<Vec<PauseWhat>, CoreError> {
    use nonlinear_wire::name_key;
    let mut paused = Vec::new();
    for pause in active(conn, now)? {
        match &pause.what {
            PauseWhat::All => {}
            PauseWhat::Team(prefix) if *prefix == crate::claims::team_prefix(conn, team)? => {}
            PauseWhat::Project(id) if *id == project => {}
            PauseWhat::Crew(id) if members.iter().any(|(n, _)| n == id) => {}
            PauseWhat::Account(label) => {
                let key = name_key(label);
                for (id, account) in members {
                    if account.as_ref().is_some_and(|a| name_key(a) == key) {
                        paused.push(PauseWhat::Crew(*id));
                    }
                }
                continue;
            }
            _ => continue,
        }
        paused.push(pause.what);
    }
    Ok(paused)
}

pub(crate) fn for_agent(
    conn: &Connection,
    now: Ms,
    crew: i64,
    session: &str,
) -> Result<Vec<PauseView>, CoreError> {
    let mut pauses = active(conn, now)?;
    if pauses
        .iter()
        .any(|p| matches!(p.what, PauseWhat::Account(_)))
    {
        let run: Option<String> =
            conn.query_row("SELECT account FROM sessions WHERE id=?1", [session], |r| {
                r.get(0)
            })?;
        let key = match run {
            Some(_) => run,
            None => accounts::key_of(conn, crew)?,
        };
        let account = accounts::all(conn)?
            .into_iter()
            .find(|a| Some(accounts::key(a.which())) == key);
        pauses.retain(|p| !matches!(&p.what, PauseWhat::Account(label) if account.as_ref().map(|a| &a.label) != Some(label)));
    }
    pauses.retain(|p| !matches!(p.what, PauseWhat::Crew(id) if id != crew));
    Ok(pauses)
}

pub(crate) fn holds<'a>(
    pauses: &'a [PauseView],
    issue: &str,
    project: Option<i64>,
) -> Option<&'a PauseView> {
    pauses.iter().find(|p| match &p.what {
        PauseWhat::Team(prefix) => issue
            .split_once('-')
            .is_some_and(|(team, _)| team == prefix),
        PauseWhat::Project(id) => Some(*id) == project,
        _ => true,
    })
}

pub(crate) fn reason(p: &PauseView) -> String {
    let who = match &p.what {
        PauseWhat::All => "everyone".into(),
        PauseWhat::Team(prefix) => format!("team {prefix}"),
        PauseWhat::Project(id) => format!("project {id}"),
        PauseWhat::Account(_) => format!("account {}", p.name),
        PauseWhat::Crew(_) => p.name.clone(),
    };
    let end = p
        .until
        .map_or_else(|| "the owner resumes".into(), |at| Times::here().at(at));
    format!("The owner paused new claims for {who} until {end}. Continue existing work.")
        .replace(nonlinear_wire::breaks_line, " ")
}

pub(crate) fn check(
    tx: &Tx,
    crew: i64,
    session: &str,
    issue: &crate::issues::Found,
) -> Result<(), CoreError> {
    if tx.work_stopped() {
        return Err(crate::stop_all::held());
    }
    let pauses = for_agent(tx.conn, tx.now, crew, session)?;
    if pauses.is_empty() {
        return Ok(());
    }
    let project = tx.conn.query_row(
        "SELECT project_id FROM issues WHERE id=?1",
        [issue.id],
        |r| r.get(0),
    )?;
    if let Some(pause) = holds(&pauses, &issue.name, project) {
        return Err(CoreError::StandDown {
            code: StandDownCode::Paused,
            message: format!("STAND DOWN. {}", reason(pause)),
            detail: json!({"what":pause.what,"until":pause.until}),
        });
    }
    Ok(())
}
