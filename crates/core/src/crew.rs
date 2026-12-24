//! Crew, the keys they sign in with, and their sessions: one running agent
//! program in one folder.

use std::fs;
use std::path::{Path, PathBuf};

use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use rand::TryRng;
use rand::rngs::SysRng;
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use unicode_normalization::UnicodeNormalization;
use uuid::Uuid;

use crate::{Actor, CoreError, Ctx, Ms, StandDownCode, Store, Tx};

const KEY_PREFIX: &str = "nlc_";
const NAME_LIMIT: usize = 100;

/// A crew member to add.
#[derive(Debug, Clone)]
pub struct NewCrew {
    pub name: String,
    pub family: String,
    pub portrait: Option<String>,
    pub strengths: String,
    pub account_label: Option<String>,
    /// Team prefixes. None at all means every team.
    pub teams: Vec<String>,
}

/// What an agent says about itself when it starts.
#[derive(Debug, Clone)]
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
struct Session {
    id: String,
    folder: String,
    worktree: Option<String>,
    last_heard: Ms,
    /// Something other than the agent's own word shows that it is at work.
    seen: bool,
}

impl Session {
    /// The worktree if there is one, otherwise the folder.
    fn is_at(&self, place: &str) -> bool {
        let mine = self.worktree.as_deref().unwrap_or(&self.folder);
        Path::new(mine) == Path::new(place)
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
        let (key, hash) = new_key()?;
        let mut added = false;
        let id = self.write(ctx, "add_crew", |tx| {
            added = true;
            insert_crew(tx, &name, &new, &hash)
        })?;
        if !added {
            self.replace_key(ctx, id, &hash)?;
        }
        Ok((id, key))
    }

    pub fn rename_crew(&self, ctx: &Ctx, id: i64, name: &str) -> Result<(), CoreError> {
        owner(ctx)?;
        let name = clean_name(name)?;
        self.write(ctx, "rename_crew", |tx| {
            let old: String = tx
                .conn
                .query_row("SELECT name FROM crew WHERE id = ?1", [id], |r| r.get(0))
                .optional()?
                .ok_or_else(|| CoreError::NotFound("There's no such crew member.".into()))?;
            let key = free_name_key(tx.conn, &name, Some(id))?;
            tx.conn.execute(
                "UPDATE crew SET name = ?1, name_key = ?2 WHERE id = ?3",
                params![name, key, id],
            )?;
            tx.event(
                "crew.rename",
                None,
                json!({ "crew": id, "name": old }),
                json!({ "crew": id, "name": name }),
            )
        })
    }

    /// Whose key this is, if it still works.
    pub fn crew_for_key(&self, key: &str) -> Result<Option<i64>, CoreError> {
        let hash = hash_of(key);
        self.read(|conn| {
            Ok(conn
                .query_row(
                    "SELECT crew.id FROM crew_keys JOIN crew ON crew.id = crew_keys.crew_id
                     WHERE crew_keys.hash = ?1 AND crew_keys.revoked_at IS NULL
                       AND crew.trashed_at IS NULL",
                    [&hash[..]],
                    |r| r.get(0),
                )
                .optional()?)
        })
    }

    /// Starts a session, or carries on the one already in this place, and
    /// gives back its id. A crew member works in one place at a time.
    pub fn sign_on(&self, ctx: &Ctx, on: SignOn) -> Result<String, CoreError> {
        let crew = crew_member(ctx)?;
        let folder = real_path(&on.folder)?;
        let worktree = on.worktree.as_deref().map(real_path).transpose()?;
        self.write(ctx, "sign_on", |tx| {
            let name: String = tx
                .conn
                .query_row(
                    "SELECT name FROM crew WHERE id = ?1 AND trashed_at IS NULL",
                    [crew],
                    |r| r.get(0),
                )
                .optional()?
                .ok_or_else(|| {
                    CoreError::Forbidden("This crew member can't sign on any more.".into())
                })?;
            let place = worktree.as_deref().unwrap_or(&folder);
            let sessions = live_sessions(tx.conn, crew)?;
            if let Some(session) = sessions.iter().find(|s| s.is_at(place)) {
                resume(tx, &session.id, &on)?;
                return Ok(session.id.clone());
            }
            let limits = self.limits();
            for session in &sessions {
                let limit = if session.seen {
                    limits.quiet
                } else {
                    limits.unseen
                };
                // Less than nothing if the clock has gone back.
                let quiet_for = tx.now - session.last_heard;
                if quiet_for > limit {
                    end(tx, &session.id, "session.end")?;
                } else if on.take_over {
                    end(tx, &session.id, "session.take_over")?;
                } else {
                    return Err(name_in_use(&name, session, quiet_for));
                }
            }
            start(tx, crew, &on, &folder, worktree.as_deref())
        })
    }

    /// The session this crew member has open in a worktree or folder.
    pub fn session_for(
        &self,
        crew: i64,
        worktree_or_folder: &Path,
    ) -> Result<Option<String>, CoreError> {
        let place = real_path(worktree_or_folder)?;
        self.read(|conn| {
            Ok(live_sessions(conn, crew)?
                .into_iter()
                .find(|s| s.is_at(&place))
                .map(|s| s.id))
        })
    }

    /// Ends the session the request comes from. Doing it twice is fine.
    pub fn sign_off(&self, ctx: &Ctx) -> Result<(), CoreError> {
        let crew = crew_member(ctx)?;
        let Some(session) = ctx.session.as_deref() else {
            return Err(CoreError::Invalid(
                "There's no session to sign off. Sign on first.".into(),
            ));
        };
        self.write(ctx, "sign_off", |tx| {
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
                end(tx, session, "session.end")?;
            }
            Ok(())
        })
    }

    /// Revokes a crew member's keys and gives it the one with this hash.
    fn replace_key(&self, ctx: &Ctx, id: i64, hash: &[u8]) -> Result<(), CoreError> {
        // A change of its own: under the same request id it wouldn't run.
        let ctx = Ctx {
            request_id: None,
            ..ctx.clone()
        };
        self.write(&ctx, "replace_key", |tx| {
            tx.conn.execute(
                "UPDATE crew_keys SET revoked_at = ?1 WHERE crew_id = ?2 AND revoked_at IS NULL",
                params![tx.now, id],
            )?;
            insert_key(tx, id, hash)?;
            tx.event("crew.key", None, Value::Null, json!({ "crew": id }))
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

/// The name as it will be stored.
fn clean_name(name: &str) -> Result<String, CoreError> {
    let name = name.trim();
    let refuse = |why: &str| Err(CoreError::Invalid(why.into()));
    if name.is_empty() {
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
    Ok(name.into())
}

/// The form names are compared in, refused if someone else has it. Crew in the
/// trash keep their names.
fn free_name_key(conn: &Connection, name: &str, own: Option<i64>) -> Result<String, CoreError> {
    let key = name.nfc().collect::<String>().to_lowercase();
    let holder: Option<i64> = conn
        .query_row("SELECT id FROM crew WHERE name_key = ?1", [&key], |r| {
            r.get(0)
        })
        .optional()?;
    if holder.is_some() && holder != own {
        return Err(CoreError::Invalid(format!(
            "The name \"{name}\" is already used. Capital letters don't make a name different."
        )));
    }
    Ok(key)
}

/// A new key and its hash, from the operating system's secure random numbers.
fn new_key() -> Result<(String, Vec<u8>), CoreError> {
    let mut random = [0u8; 32];
    SysRng.try_fill_bytes(&mut random).map_err(|error| {
        CoreError::Internal(format!(
            "The computer couldn't make a secure key, so nothing was saved. Details: {error}"
        ))
    })?;
    let key = format!("{KEY_PREFIX}{}", URL_SAFE_NO_PAD.encode(random));
    let hash = hash_of(&key);
    Ok((key, hash))
}

/// What is stored in place of a key.
fn hash_of(key: &str) -> Vec<u8> {
    Sha256::digest(key.as_bytes()).to_vec()
}

fn insert_crew(tx: &Tx, name: &str, new: &NewCrew, hash: &[u8]) -> Result<i64, CoreError> {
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
    for prefix in &new.teams {
        let team: i64 = tx
            .conn
            .query_row(
                "SELECT id FROM teams WHERE prefix = ?1 AND trashed_at IS NULL",
                [prefix],
                |r| r.get(0),
            )
            .optional()?
            .ok_or_else(|| {
                CoreError::Invalid(format!("There's no team with the prefix \"{prefix}\"."))
            })?;
        // The same team may be named twice.
        tx.conn.execute(
            "INSERT OR IGNORE INTO crew_teams(crew_id, team_id) VALUES(?1, ?2)",
            [id, team],
        )?;
    }
    insert_key(tx, id, hash)?;
    tx.event(
        "crew.add",
        None,
        Value::Null,
        json!({ "crew": id, "name": name, "family": new.family, "teams": new.teams }),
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

/// A path as it is compared and stored: its real location if it exists, so that
/// a link and what it points to are one place.
fn real_path(path: &Path) -> Result<String, CoreError> {
    let real = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    real.into_os_string().into_string().map_err(|odd| {
        CoreError::Invalid(format!(
            "The path {} has a name Nonlinear can't read as text. Use another folder.",
            odd.to_string_lossy()
        ))
    })
}

fn live_sessions(conn: &Connection, crew: i64) -> Result<Vec<Session>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT id, folder, worktree, last_heard, hooked OR wrapped OR watched
         FROM sessions WHERE crew_id = ?1 AND ended_at IS NULL",
    )?;
    let sessions = statement
        .query_map([crew], |r| {
            Ok(Session {
                id: r.get(0)?,
                folder: r.get(1)?,
                worktree: r.get(2)?,
                last_heard: r.get(3)?,
                seen: r.get(4)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(sessions)
}

fn start(
    tx: &Tx,
    crew: i64,
    on: &SignOn,
    folder: &str,
    worktree: Option<&str>,
) -> Result<String, CoreError> {
    let id = Uuid::new_v4().to_string();
    tx.conn.execute(
        "INSERT INTO sessions(id, crew_id, program, folder, worktree, external_id, hooked,
             wrapped, started_at, last_heard, last_moved)
         VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9, ?9)",
        params![
            id,
            crew,
            on.program,
            folder,
            worktree,
            on.external_id,
            on.hooked,
            on.wrapped,
            tx.now
        ],
    )?;
    tx.event(
        "session.start",
        None,
        Value::Null,
        json!({ "session": id, "program": on.program, "folder": folder, "worktree": worktree }),
    )?;
    Ok(id)
}

/// The same agent back in the same place.
fn resume(tx: &Tx, id: &str, on: &SignOn) -> Result<(), CoreError> {
    tx.conn.execute(
        "UPDATE sessions SET program = ?1, external_id = ?2, hooked = ?3, wrapped = ?4,
             last_heard = ?5, last_moved = ?5
         WHERE id = ?6",
        params![
            on.program,
            on.external_id,
            on.hooked,
            on.wrapped,
            tx.now,
            id
        ],
    )?;
    tx.event(
        "session.continue",
        None,
        Value::Null,
        json!({ "session": id, "program": on.program }),
    )
}

/// Ends a session. `kind` says why, in the history.
fn end(tx: &Tx, id: &str, kind: &str) -> Result<(), CoreError> {
    tx.conn.execute(
        "UPDATE sessions SET ended_at = ?1 WHERE id = ?2",
        params![tx.now, id],
    )?;
    tx.event(kind, None, json!({ "session": id }), Value::Null)
}

fn name_in_use(name: &str, session: &Session, quiet_for: Ms) -> CoreError {
    let ago = match quiet_for.max(0) / 60_000 {
        0 => "less than a minute ago".into(),
        1 => "1 minute ago".into(),
        minutes => format!("{minutes} minutes ago"),
    };
    let place = session.worktree.as_deref().unwrap_or(&session.folder);
    CoreError::StandDown {
        code: StandDownCode::NameInUse,
        message: format!(
            "\"{name}\" is already working in {place}, last heard from {ago}. \
             Carry on there, or sign that session off. If it has stopped for good, \
             sign on here again and take over."
        ),
        detail: json!({
            "folder": session.folder,
            "worktree": session.worktree,
            "last_heard": session.last_heard,
        }),
    }
}
