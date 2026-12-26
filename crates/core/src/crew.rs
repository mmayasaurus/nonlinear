//! Crew, the keys they sign in with, and their sessions: one running agent
//! program in one folder.

use std::collections::HashSet;
use std::fs;
use std::io::ErrorKind;
use std::path::{Component, Path, PathBuf};

use nonlinear_wire::{Place, as_seen, is_hidden, is_readable_line, name_key};
use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;
use serde_json::{Value, json};
use uuid::Uuid;

use crate::claims::{self, Ending, awake_until, refresh};
use crate::clock::ago;
use crate::crew_settings::{fits_account, fits_family, fits_portrait, fits_strengths, teams};
use crate::edit_events::Said;
use crate::error::about_path;
use crate::issues::no_hidden_words;
use crate::keys::{key_hash, new_key, same_hash};
use crate::sizes::TEAMS;
use crate::store::{SYSTEM, newest_event};
use crate::teams::team_id;
use crate::things::Thing;
use crate::undo_rules::events_of_step;
use crate::{
    Actor, CoreError, Ctx, Field, Limits, Me, Ms, NewCrew, Role, Shift, Sign, StandDownCode, Store,
    Tx, What,
};

const KEY_PREFIX: &str = "nlc_";
const NAME_LIMIT: usize = 100;

/// What an agent says about itself when it starts.
#[derive(Debug, Clone, Serialize)]
pub struct SignOn {
    pub program: String,
    pub folder: PathBuf,
    pub worktree: Option<PathBuf>,
    /// The agent program's own name for this run.
    pub external_id: Option<String>,
    pub hooked: bool,
    pub wrapped: bool,
    /// End this crew member's session somewhere else, if there is one.
    pub take_over: bool,
}

/// A session that hasn't ended.
#[derive(Clone)]
struct Session {
    id: String,
    folder: String,
    worktree: Option<String>,
    external_id: Option<String>,
    last_heard: Ms,
    expires_at: Ms,
    /// Nobody signed on to it.
    by_itself: bool,
}

/// Where a request comes from, as real paths, and which run it says it is.
#[derive(Debug, Clone)]
pub struct Spot {
    folder: String,
    worktree: Option<String>,
    run: Option<String>,
}

impl Spot {
    /// Looks up where a place really is. This waits for the disk that the folder
    /// is on, which may never answer. So it comes before everything else, while
    /// nobody waits for whoever does it.
    pub fn look_up(from: &Place) -> Result<Spot, CoreError> {
        Ok(Spot {
            folder: real_path(&from.folder)?,
            worktree: from.worktree.as_deref().map(real_path).transpose()?,
            run: from.session.clone(),
        })
    }

    /// The worktree if there is one, otherwise the folder.
    fn path(&self) -> &Path {
        Path::new(self.worktree.as_ref().unwrap_or(&self.folder))
    }
}

impl Session {
    /// Whether that is the same place: the same worktree or, without git on
    /// both sides, this folder or one inside it. Inside only for the same run,
    /// or if neither has a name: a helper that doesn't say which run it is could
    /// be anywhere below, and would let go of what this one holds.
    fn is_at(&self, spot: &Spot) -> bool {
        let there = spot.path();
        match &self.worktree {
            Some(mine) => Path::new(mine) == there,
            None if spot.worktree.is_some() || self.external_id != spot.run => {
                Path::new(&self.folder) == there
            }
            None => there.starts_with(&self.folder),
        }
    }

    fn past_limit(&self, now: Ms) -> bool {
        now > self.expires_at
    }

    /// Whether this can be the run of the agent program that is signing on.
    /// Two names that differ show that it isn't. Past its limit, a run with a
    /// name has most likely ended, so one that gives no name is another run.
    fn may_be_run(&self, external_id: Option<&str>, now: Ms) -> bool {
        match (self.external_id.as_deref(), external_id) {
            (Some(mine), Some(theirs)) => mine == theirs,
            (Some(_), None) => !self.past_limit(now),
            (None, _) => true,
        }
    }

    /// Whether this one keeps the same agent from working anywhere else. One
    /// that started by itself and holds no claim doesn't: its agent only said
    /// something, and may have been closed since. `claims::ON_SHIFT` asks the
    /// same for everybody else.
    fn keeps_others_out(&self, conn: &Connection) -> Result<bool, CoreError> {
        Ok(!self.by_itself || !claims::held_by(conn, &self.id)?.is_empty())
    }
}

impl Store {
    /// Adds a crew member and gives back its id and its key. The key is shown
    /// this once: only its hash is kept. Repeating the request replaces the
    /// key, because a reply that was saved could not have held it.
    pub fn add_crew(&self, ctx: &Ctx, new: NewCrew) -> Result<(i64, String), CoreError> {
        // Checked here because a repeated request never reaches the change.
        owner(ctx)?;
        let name = clean_name(&new.name)?;
        fits(&new)?;
        let teams = teams_once(&new.teams)?;
        let key = new_key(KEY_PREFIX)?;
        let hash = key_hash(&key);
        let mut added = false;
        let id = self.write(ctx, "add_crew", &new, |tx| {
            added = true;
            insert_crew(tx, &name, &new, &teams, &hash)
        })?;
        if !added {
            self.replace_keys(ctx, &[(id, hash)])?;
        }
        Ok((id, key))
    }

    pub fn rename_crew(&self, ctx: &Ctx, id: i64, name: &str) -> Result<Vec<i64>, CoreError> {
        owner(ctx)?;
        let asked = name;
        let name = clean_name(name)?;
        self.write(ctx, "rename_crew", &(id, asked), |tx| {
            // As an edit does, so that it can be taken back.
            Thing::find(tx.conn, &What::Crew(id))?;
            let since = newest_event(tx.conn)?;
            set_name(tx, id, &name)?;
            events_of_step(tx.conn, since)
        })
    }

    /// Whose key this is, if it still works. Every key that does is looked at, so
    /// the time this takes says nothing about any of them.
    pub fn crew_for_key(&self, key: &str) -> Result<Option<i64>, CoreError> {
        let hash = key_hash(key);
        self.read_keys(|conn| {
            let mut statement = conn.prepare(
                "SELECT crew.id, crew_keys.hash FROM crew_keys
                 JOIN crew ON crew.id = crew_keys.crew_id
                 WHERE crew_keys.revoked_at IS NULL AND crew.trashed_at IS NULL",
            )?;
            let mut rows = statement.query([])?;
            let mut whose = None;
            while let Some(row) = rows.next()? {
                if same_hash(&row.get::<_, Vec<u8>>(1)?, &hash) {
                    whose = Some(row.get(0)?);
                }
            }
            Ok(whose)
        })
    }

    /// Gives each of these crew members a new key in place of the ones it had: all of
    /// them, or none. This is for the server, which keeps the file that agents read
    /// their keys from. Each key is shown this once, with whose it is.
    pub fn issue_keys(&self, ids: &[i64]) -> Result<Vec<(i64, String)>, CoreError> {
        let keys = ids.iter().map(|id| Ok((*id, new_key(KEY_PREFIX)?)));
        let keys: Vec<_> = keys.collect::<Result<_, CoreError>>()?;
        let hashes: Vec<_> = keys.iter().map(|(id, key)| (*id, key_hash(key))).collect();
        self.replace_keys(&SYSTEM, &hashes)?;
        Ok(keys)
    }

    /// The crew that isn't in the trash: each one's id, and its name in the form
    /// that names are compared in.
    pub fn crew_keys_by_name(&self) -> Result<Vec<(i64, String)>, CoreError> {
        self.read(|conn| {
            let mut statement =
                conn.prepare("SELECT id, name_key FROM crew WHERE trashed_at IS NULL ORDER BY id")?;
            let names = statement
                .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
                .collect::<Result<_, _>>()?;
            Ok(names)
        })
    }

    /// Who is asking, as they are known here.
    pub fn whoami(&self, ctx: &Ctx) -> Result<Me, CoreError> {
        let nobody = |role| Me {
            role,
            crew: None,
            name: None,
            family: None,
            teams: Vec::new(),
            teams_in_trash: Vec::new(),
            session: None,
        };
        let id = match ctx.actor {
            Actor::Crew(id) => id,
            Actor::Owner | Actor::System => return Ok(nobody(Role::Owner)),
            Actor::ReadOnly => return Ok(nobody(Role::ReadOnly)),
        };
        self.read(|conn| {
            let (name, family) =
                conn.query_row("SELECT name, family FROM crew WHERE id = ?1", [id], |r| {
                    Ok((r.get(0)?, r.get(1)?))
                })?;
            let session = conn
                .query_row(
                    "SELECT id, program, folder, worktree, started_at FROM sessions
                     WHERE id = ?1 AND crew_id = ?2 AND ended_at IS NULL",
                    params![ctx.session, id],
                    |r| {
                        Ok(Shift {
                            id: r.get(0)?,
                            program: r.get(1)?,
                            folder: r.get::<_, String>(2)?.into(),
                            worktree: r.get::<_, Option<String>>(3)?.map(Into::into),
                            since: r.get(4)?,
                        })
                    },
                )
                .optional()?;
            Ok(Me {
                role: Role::Crew,
                crew: Some(id),
                name: Some(name),
                family: Some(family),
                teams: teams(conn, id, false)?,
                teams_in_trash: teams(conn, id, true)?,
                session,
            })
        })
    }

    /// Starts a session and gives back its id. One that is already in this place
    /// carries on, and one of this very run does so too and moves here. A
    /// session is one run of an agent program, and a crew member has one at a
    /// time. A second run is refused, in the same place too, or two of them
    /// would share their claims. Only a session that started by itself and holds
    /// no claim makes way.
    pub fn sign_on_at(&self, ctx: &Ctx, on: &SignOn, at: &Spot) -> Result<String, CoreError> {
        self.on_shift(ctx, on, at, false)
    }

    /// Starts a session for a crew member that asks for a change and hasn't
    /// signed on. It ends with its last claim, unless the agent signs on in the
    /// meantime. One that is open in this place is given back as it is, and one
    /// anywhere else is never taken over, but may make way.
    pub fn start_session_at(&self, crew: i64, on: SignOn, at: &Spot) -> Result<String, CoreError> {
        let ctx = Ctx {
            actor: Actor::Crew(crew),
            session: None,
            request_id: None,
        };
        let on = SignOn {
            take_over: false,
            ..on
        };
        self.on_shift(&ctx, &on, at, true)
    }

    fn on_shift(
        &self,
        ctx: &Ctx,
        on: &SignOn,
        at: &Spot,
        by_itself: bool,
    ) -> Result<String, CoreError> {
        let crew = crew_member(ctx)?;
        let (folder, worktree) = (&at.folder, at.worktree.as_deref());
        let run = at.run.as_deref();
        // From no session, or signing on here would be a sign of life for one
        // that is somewhere else.
        let ctx = Ctx {
            session: None,
            ..ctx.clone()
        };
        self.write(&ctx, "sign_on", on, |tx| {
            let name: String =
                tx.conn
                    .query_row("SELECT name FROM crew WHERE id = ?1", [crew], |r| r.get(0))?;
            let sessions = live_sessions(tx.conn, crew)?;
            if let Some(session) = belongs_to(&sessions, at).filter(|s| s.may_be_run(run, tx.now)) {
                if by_itself {
                    take_run(tx, session, run)?;
                } else {
                    // Coming back from a folder inside makes its place no
                    // smaller, or the agent would be elsewhere once it goes up.
                    let inside =
                        session.is_at(at) && session.worktree.is_none() && worktree.is_none();
                    let folder = if inside { &session.folder } else { folder };
                    resume(tx, &session.id, on, folder, worktree)?;
                }
                return Ok(session.id.clone());
            }
            for session in in_the_way(tx, &sessions)? {
                if !on.take_over {
                    let same_place = session.is_at(at);
                    return Err(name_in_use(tx.now, tx.limits, &name, session, same_place));
                }
                end(tx, &session.id, "session.take_over", Ending::TakenOver)?;
            }
            start(tx, crew, on, folder, worktree, by_itself)
        })
    }

    /// The session this crew member has open for a request: the one of its run,
    /// wherever that is, or else the one where it comes from. A request from
    /// another run is refused, or it would count as the first one's. If the
    /// session keeps nobody out, there is just none for it. A session that
    /// doesn't know its run yet takes this one.
    pub fn session_for(&self, crew: i64, from: &Spot) -> Result<Option<String>, CoreError> {
        let run = from.run.as_deref();
        let Some(session) = self.find_session(crew, from)? else {
            return Ok(None);
        };
        if session.external_id.is_some() || run.is_none() {
            return Ok(Some(session.id));
        }
        // From no session: it may turn out to be another run's request, which is
        // no sign of life for this one.
        let ctx = Ctx {
            actor: Actor::Crew(crew),
            session: None,
            request_id: None,
        };
        self.write(&ctx, "session_run", &run, |tx| {
            // Looked up again: two runs may be asking for it at once.
            let sessions = live_sessions(tx.conn, crew)?;
            let Some(session) = belongs_to(&sessions, from) else {
                return Ok(None);
            };
            if !session.may_be_run(run, tx.now) {
                if !session.keeps_others_out(tx.conn)? {
                    return Ok(None);
                }
                return another_run(tx.conn, crew, tx.now, tx.limits, session);
            }
            take_run(tx, session, run)?;
            Ok(Some(session.id.clone()))
        })
    }

    /// The same, for a request that only looks while nothing can be saved. It
    /// notes nothing, so it settles nothing either: the next run that asks may
    /// get the session too.
    pub fn session_to_look(&self, crew: i64, from: &Spot) -> Result<Option<String>, CoreError> {
        let found = self.find_session(crew, from)?;
        Ok(found.map(|session| session.id))
    }

    /// The session that a request goes to, if it may be its run.
    fn find_session(&self, crew: i64, spot: &Spot) -> Result<Option<Session>, CoreError> {
        let limits = self.limits();
        self.read(|conn| {
            let sessions = live_sessions(conn, crew)?;
            let Some(session) = belongs_to(&sessions, spot) else {
                return Ok(None);
            };
            // Time the computer slept doesn't count, as when signing on.
            let now = awake_until(conn, self.now(), limits)?;
            if session.may_be_run(spot.run.as_deref(), now) {
                return Ok(Some(session.clone()));
            }
            if session.past_limit(now) || !session.keeps_others_out(conn)? {
                return Ok(None);
            }
            another_run(conn, crew, now, limits, session)
        })
    }

    /// Ends the session the request comes from, and its claims. Without one the
    /// agent is most likely off shift already, which is all that was asked for.
    /// If it is on shift somewhere else, this is refused, or it would go and
    /// leave what it holds behind. The session isn't part of the request, so
    /// repeating it never ends a later one.
    pub fn sign_off(&self, ctx: &Ctx) -> Result<(), CoreError> {
        let crew = crew_member(ctx)?;
        self.write(ctx, "sign_off", &(), |tx| {
            let Some(session) = ctx.session.as_deref() else {
                let sessions = live_sessions(tx.conn, crew)?;
                return match in_the_way(tx, &sessions)?.first() {
                    Some(session) => still_on_shift(tx, crew, session),
                    None => Ok(()),
                };
            };
            let (holder, ended): (i64, bool) = tx
                .conn
                .query_row(
                    "SELECT crew_id, ended_at IS NOT NULL FROM sessions WHERE id = ?1",
                    [session],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?
                .ok_or_else(|| CoreError::NotFound("There's no such session.".into()))?;
            if holder != crew {
                return Err(CoreError::Forbidden(
                    "That session belongs to another crew member.".into(),
                ));
            }
            if !ended {
                end(tx, session, "session.end", Ending::SignedOff)?;
            }
            Ok(())
        })
    }

    /// Revokes the keys that these crew members have and gives each the one with this
    /// hash, all in one change.
    fn replace_keys(&self, ctx: &Ctx, new: &[(i64, Vec<u8>)]) -> Result<(), CoreError> {
        // Not even the housekeeping is saved for nothing.
        if new.is_empty() {
            return Ok(());
        }
        // A change of its own: under the same request id it wouldn't run.
        let request = ctx.request_id.map(|id| id.to_string());
        let ctx = Ctx {
            request_id: None,
            ..ctx.clone()
        };
        let ids: Vec<_> = new.iter().map(|(id, _)| id).collect();
        self.write(&ctx, "replace_keys", &ids, |tx| {
            for (id, hash) in new {
                let there: bool = tx.conn.query_row(
                    "SELECT EXISTS(SELECT 1 FROM crew WHERE id = ?1 AND trashed_at IS NULL)",
                    [id],
                    |r| r.get(0),
                )?;
                if !there {
                    return Err(CoreError::NotFound("There's no such crew member.".into()));
                }
                tx.conn.execute(
                    "UPDATE crew_keys SET revoked_at = ?1
                     WHERE crew_id = ?2 AND revoked_at IS NULL",
                    params![tx.now, id],
                )?;
                insert_key(tx, *id, hash)?;
                tx.event(
                    "crew.key",
                    None,
                    Value::Null,
                    json!({ "crew": id, "request": request }),
                )?;
            }
            Ok(())
        })
    }
}

fn owner(ctx: &Ctx) -> Result<(), CoreError> {
    match ctx.actor {
        Actor::Owner => Ok(()),
        _ => Err(CoreError::Forbidden(
            "Only the owner can add or rename crew.".into(),
        )),
    }
}

/// Which crew member is asking.
fn crew_member(ctx: &Ctx) -> Result<i64, CoreError> {
    match ctx.actor {
        Actor::Crew(id) => Ok(id),
        _ => Err(CoreError::Forbidden(
            "Only a crew member can sign on or off, and only for itself.".into(),
        )),
    }
}

/// A crew member's name as it will be stored.
pub(crate) fn clean_name(name: &str) -> Result<String, CoreError> {
    let name = readable_name(name)?;
    // So that nobody can pass for the owner or for Nonlinear itself.
    if ["owner", "system"].map(name_key).contains(&name_key(&name)) {
        return Err(CoreError::Invalid(format!(
            "The name \"{name}\" is reserved. Choose another."
        )));
    }
    Ok(name)
}

/// A name as it will be stored, checked for what every name needs: something to
/// read, a sensible length and nothing hidden.
pub(crate) fn readable_name(name: &str) -> Result<String, CoreError> {
    let name = name.trim();
    let refuse = |why: &str| Err(CoreError::Invalid(why.into()));
    // Nothing to read, whether or not there are characters in it.
    if name_key(name).is_empty() {
        return refuse("A name can't be empty.");
    }
    if name.chars().count() > NAME_LIMIT {
        return refuse("A name can be 100 characters at most.");
    }
    // The last two are line breaks that don't count as control characters.
    if name
        .chars()
        .any(|c| c.is_control() || c == '\u{2028}' || c == '\u{2029}')
    {
        return refuse(
            "A name can't contain line breaks, tabs or other hidden control characters.",
        );
    }
    if name.chars().any(is_hidden) {
        return refuse("A name can't contain invisible characters, such as a zero-width space.");
    }
    no_hidden_words(name, "A name")?;
    Ok(name.into())
}

/// Gives a crew member this name, unless it has it already.
pub(crate) fn set_name(tx: &Tx, id: i64, name: &str) -> Result<(), CoreError> {
    let old: String = tx
        .conn
        .query_row("SELECT name FROM crew WHERE id = ?1", [id], |r| r.get(0))
        .optional()?
        .ok_or_else(|| CoreError::NotFound("There's no such crew member.".into()))?;
    if old == name {
        return Ok(());
    }
    let key = free_name_key(tx.conn, name, Some(id))?;
    tx.conn.execute(
        "UPDATE crew SET name = ?1, name_key = ?2 WHERE id = ?3",
        params![name, key, id],
    )?;
    Said::of("crew", id)
        .field(Field::Name, json!(old), json!(name))
        .save(tx, "crew.rename")
}

/// The form names are compared in, refused if someone else has it. Those who are
/// retired keep their names.
fn free_name_key(conn: &Connection, name: &str, own: Option<i64>) -> Result<String, CoreError> {
    let key = name_key(name);
    let holder: Option<(i64, String, bool)> = conn
        .query_row(
            "SELECT id, name, trashed_at IS NOT NULL FROM crew WHERE name_key = ?1",
            [&key],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?;
    match holder {
        Some((id, held, trashed)) if Some(id) != own => {
            let mut message = format!("The name \"{name}\" is already used by \"{held}\"");
            message.push_str(if trashed { ", who is retired." } else { "." });
            // Unless capitals play no part in why they are the same.
            if as_seen(&held) != as_seen(name) {
                message.push_str(" Capital letters don't make a name different.");
            }
            Err(CoreError::Invalid(message))
        }
        _ => Ok(key),
    }
}

/// Refuses a crew member with a text that is too long.
fn fits(new: &NewCrew) -> Result<(), CoreError> {
    fits_family(&new.family)?;
    fits_account(new.account_label.as_deref())?;
    fits_portrait(new.portrait.as_deref())?;
    fits_strengths(&new.strengths)
}

/// The prefixes of teams as they were given, each once. Capitals make no
/// difference, as when a team is looked up.
pub(crate) fn teams_once(given: &[String]) -> Result<Vec<&str>, CoreError> {
    let mut seen = HashSet::new();
    let mut teams: Vec<&str> = given.iter().map(String::as_str).collect();
    teams.retain(|team| seen.insert(team.to_ascii_lowercase()));
    if teams.len() > TEAMS {
        return Err(CoreError::Invalid(format!(
            "A crew member can be limited to {TEAMS} teams at most. Name none at all, and it can \
             work in every team."
        )));
    }
    Ok(teams)
}

fn insert_crew(
    tx: &Tx,
    name: &str,
    new: &NewCrew,
    teams: &[&str],
    hash: &[u8],
) -> Result<i64, CoreError> {
    let name_key = free_name_key(tx.conn, name, None)?;
    tx.conn.execute(
        "INSERT INTO crew(name, name_key, family, portrait, strengths, account_label)
         VALUES(?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            name,
            name_key,
            new.family,
            new.portrait,
            new.strengths,
            new.account_label
        ],
    )?;
    let id = tx.conn.last_insert_rowid();
    for prefix in teams {
        let team = team_id(tx.conn, prefix)?;
        tx.conn.execute(
            "INSERT INTO crew_teams(crew_id, team_id) VALUES(?1, ?2)",
            [id, team],
        )?;
    }
    insert_key(tx, id, hash)?;
    tx.event(
        "crew.add",
        None,
        Value::Null,
        json!({ "crew": id, "name": name, "family": new.family, "teams": teams }),
    )?;
    Ok(id)
}

fn insert_key(tx: &Tx, crew: i64, hash: &[u8]) -> Result<(), CoreError> {
    tx.conn.execute(
        "INSERT INTO crew_keys(crew_id, hash, created_at) VALUES(?1, ?2, ?3)",
        params![crew, hash, tx.now],
    )?;
    Ok(())
}

/// A path as it is compared and stored: its real location, so that a link and
/// what it points to are one place. Where the end of it doesn't exist, the real
/// location of the part that does, with the rest added back. One that hides
/// something is refused. A link with a plain name can lead there too, so only the
/// real location shows that.
fn real_path(path: &Path) -> Result<String, CoreError> {
    let refused = |why| CoreError::Invalid(about_path(why, path));
    let readable = |path: String| match is_readable_line(&path) {
        true => Ok(path),
        false => Err(CoreError::Invalid(
            "The real name of that folder, or of one above it, has line breaks or invisible \
             characters in it. Give it a plain name, or use another folder."
                .into(),
        )),
    };
    if path.to_str().is_none() {
        return Err(not_text(path));
    }
    if !path.is_absolute() {
        return Err(refused(
            "This isn't a whole path. Give all of it, starting with \"/\".",
        ));
    }
    let unreadable = || {
        refused(
            "Nonlinear can't look at the folder below. Check that it can be opened, and the \
             folders above it, then try again.",
        )
    };
    // The path itself comes first, then each folder above it.
    for above in path.ancestors() {
        let mut real = match fs::canonicalize(above) {
            Ok(real) => real,
            Err(error) if error.kind() == ErrorKind::NotFound => continue,
            Err(_) => return Err(unreadable()),
        };
        let missing = path.strip_prefix(above).map_err(|_| unreadable())?;
        for part in missing.components() {
            if part == Component::ParentDir {
                return Err(refused(
                    "This path has \"..\" after a folder that doesn't exist. Give the path \
                     without it.",
                ));
            }
            real.push(part);
        }
        let real = real.into_os_string().into_string();
        return real.map_err(|_| not_text(path)).and_then(readable);
    }
    Err(unreadable())
}

pub(crate) fn not_text(path: &Path) -> CoreError {
    CoreError::Invalid(about_path(
        "The path below has a name Nonlinear can't read as text. Use another folder.",
        path,
    ))
}

fn live_sessions(conn: &Connection, crew: i64) -> Result<Vec<Session>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT id, folder, worktree, external_id, last_heard, expires_at, by_itself
         FROM sessions WHERE crew_id = ?1 AND ended_at IS NULL",
    )?;
    let sessions = statement
        .query_map([crew], |r| {
            Ok(Session {
                id: r.get(0)?,
                folder: r.get(1)?,
                worktree: r.get(2)?,
                external_id: r.get(3)?,
                last_heard: r.get(4)?,
                expires_at: r.get(5)?,
                by_itself: r.get(6)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(sessions)
}

/// Ends those of a crew member's sessions that keep it from nothing, and gives
/// back the others.
fn in_the_way<'a>(tx: &Tx, sessions: &'a [Session]) -> Result<Vec<&'a Session>, CoreError> {
    let mut left = Vec::new();
    for session in sessions {
        if session.past_limit(tx.now) {
            end(tx, &session.id, "session.lapse", Ending::Lapsed)?;
        } else if session.keeps_others_out(tx.conn)? {
            left.push(session);
        } else {
            end(tx, &session.id, "session.end", Ending::SignedOff)?;
        }
    }
    Ok(left)
}

/// The session that a request goes to. The same run is the same session, also
/// when the agent has changed its folder in the middle of its work. Otherwise
/// the place decides, and whether it may be that run is still to be seen.
fn belongs_to<'a>(sessions: &'a [Session], spot: &Spot) -> Option<&'a Session> {
    let same_run = |s: &&Session| spot.run.is_some() && s.external_id == spot.run;
    let here = || sessions.iter().find(|s| s.is_at(spot));
    sessions.iter().find(same_run).or_else(here)
}

fn start(
    tx: &Tx,
    crew: i64,
    on: &SignOn,
    folder: &str,
    worktree: Option<&str>,
    by_itself: bool,
) -> Result<String, CoreError> {
    let id = Uuid::new_v4().to_string();
    tx.conn.execute(
        "INSERT INTO sessions(id, crew_id, program, folder, worktree, external_id, hooked,
             wrapped, started_at, last_heard, last_moved, expires_at, by_itself)
         VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9, ?9, ?9, ?10)",
        params![
            id,
            crew,
            on.program,
            folder,
            worktree,
            on.external_id,
            on.hooked,
            on.wrapped,
            tx.now,
            by_itself
        ],
    )?;
    // Gives it its limit.
    refresh(tx, &id, Sign::Command)?;
    tx.event(
        "session.start",
        None,
        Value::Null,
        json!({ "session": id, "program": on.program, "folder": folder, "worktree": worktree }),
    )?;
    Ok(id)
}

/// The same agent back in the same place, or the same run in another one, which
/// is a sign of life. The folder and worktree are taken together, so that the
/// place is one that the agent was in.
/// The run's name stays known if it isn't given this time, or another run
/// couldn't be told from it. Whoever signs on also signs off, so the session no
/// longer ends by itself.
fn resume(
    tx: &Tx,
    id: &str,
    on: &SignOn,
    folder: &str,
    worktree: Option<&str>,
) -> Result<(), CoreError> {
    tx.conn.execute(
        "UPDATE sessions SET program = ?1, external_id = coalesce(?2, external_id),
             hooked = ?3, wrapped = ?4, folder = ?5, worktree = ?6, by_itself = 0
         WHERE id = ?7",
        params![
            on.program,
            on.external_id,
            on.hooked,
            on.wrapped,
            folder,
            worktree,
            id
        ],
    )?;
    refresh(tx, id, Sign::Command)?;
    tx.event(
        "session.continue",
        None,
        Value::Null,
        json!({ "session": id, "program": on.program, "folder": folder, "worktree": worktree }),
    )
}

/// Notes which run a session is, if it didn't know that yet.
fn take_run(tx: &Tx, session: &Session, run: Option<&str>) -> Result<(), CoreError> {
    let (None, Some(run)) = (&session.external_id, run) else {
        return Ok(());
    };
    tx.conn.execute(
        "UPDATE sessions SET external_id = ?1 WHERE id = ?2",
        params![run, session.id],
    )?;
    tx.event(
        "session.run",
        None,
        Value::Null,
        json!({ "session": session.id, "run": run }),
    )
}

/// Ends a session that started by itself, once it has no claim left. Called
/// whenever one of its claims has ended.
pub(crate) fn end_with_last_claim(tx: &Tx, id: &str) -> Result<(), CoreError> {
    let over: bool = tx.conn.query_row(
        "SELECT by_itself AND ended_at IS NULL FROM sessions WHERE id = ?1",
        [id],
        |r| r.get(0),
    )?;
    if over && claims::held_by(tx.conn, id)?.is_empty() {
        end(tx, id, "session.end", Ending::SignedOff)?;
    }
    Ok(())
}

/// Ends all sessions of somebody who is retired.
pub(crate) fn end_all(tx: &Tx, crew: i64) -> Result<(), CoreError> {
    let sql = "SELECT id FROM sessions WHERE crew_id = ?1 AND ended_at IS NULL";
    let mut statement = tx.conn.prepare(sql)?;
    let sessions = statement
        .query_map([crew], |r| r.get(0))?
        .collect::<Result<Vec<String>, _>>()?;
    for session in sessions {
        end(tx, &session, "session.end", Ending::Retired)?;
    }
    Ok(())
}

/// Ends a session and its claims. `kind` says why in the history, and `ending`
/// says it for the claims.
fn end(tx: &Tx, id: &str, kind: &str, ending: Ending) -> Result<(), CoreError> {
    tx.conn.execute(
        "UPDATE sessions SET ended_at = ?1, watched = 0 WHERE id = ?2",
        params![tx.now, id],
    )?;
    tx.event(kind, None, json!({ "session": id }), Value::Null)?;
    for claim in claims::held_by(tx.conn, id)? {
        claims::end(tx, &claim, ending, None)?;
    }
    Ok(())
}

/// Refuses a request from another run than the one `session` belongs to.
fn another_run<T>(
    conn: &Connection,
    crew: i64,
    now: Ms,
    limits: Limits,
    session: &Session,
) -> Result<T, CoreError> {
    Err(name_in_use(
        now,
        limits,
        &name_of(conn, crew)?,
        session,
        true,
    ))
}

/// Refuses to sign off from where the crew member has no session, while it has
/// this one.
fn still_on_shift<T>(tx: &Tx, crew: i64, session: &Session) -> Result<T, CoreError> {
    let name = name_of(tx.conn, crew)?;
    let ago = ago(tx.now - session.last_heard, tx.limits.gap);
    Err(in_use(
        session,
        &format!(
            "\"{name}\" is still on shift in the folder below, last heard from {ago}, so nobody \
             was signed off. Sign off there. If that can't be done any more, run `non sign-on \
             --take-over` here first, and then sign off."
        ),
    ))
}

fn name_of(conn: &Connection, crew: i64) -> Result<String, CoreError> {
    let name = conn.query_row("SELECT name FROM crew WHERE id = ?1", [crew], |r| r.get(0))?;
    Ok(name)
}

/// `same_place` says that it is another run where this one is.
fn name_in_use(
    now: Ms,
    limits: Limits,
    name: &str,
    session: &Session,
    same_place: bool,
) -> CoreError {
    let ago = ago(now - session.last_heard, limits.gap);
    let (at, instead) = if same_place {
        (
            "in this same place, the folder below, in another run",
            "Sign that session off first.",
        )
    } else {
        (
            "in the folder below",
            "Carry on there, or sign that session off.",
        )
    };
    in_use(
        session,
        &format!(
            "\"{name}\" is already working {at}, last heard from {ago}. {instead} If it has \
             stopped for good, sign on here again and take over. Or sign on under another name."
        ),
    )
}

/// A refusal because of a session, which is where the path below `message` says.
fn in_use(session: &Session, message: &str) -> CoreError {
    let place = session.worktree.as_deref().unwrap_or(&session.folder);
    CoreError::StandDown {
        code: StandDownCode::NameInUse,
        message: about_path(message, Path::new(place)),
        detail: json!({
            "folder": session.folder,
            "worktree": session.worktree,
            "last_heard": session.last_heard,
        }),
    }
}

/// Refuses whoever isn't in the crew any more. They asked while they still were, and had to
/// wait for their turn.
pub(crate) fn still_here(conn: &Connection, ctx: &Ctx) -> Result<(), CoreError> {
    let Actor::Crew(id) = ctx.actor else {
        return Ok(());
    };
    let sql = "SELECT EXISTS(SELECT 1 FROM crew WHERE id = ?1 AND trashed_at IS NULL)";
    match conn.query_row(sql, [id], |r| r.get(0))? {
        true => Ok(()),
        false => Err(CoreError::UnknownKey),
    }
}
