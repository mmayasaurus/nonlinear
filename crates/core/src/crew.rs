//! Crew, the keys they sign in with, and their sessions: one running agent
//! program in one folder.

use std::fs;
use std::io::ErrorKind;
use std::path::{Component, Path, PathBuf};

use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use rand::TryRng;
use rand::rngs::SysRng;
use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use unicode_normalization::UnicodeNormalization;
use uuid::Uuid;

use crate::claims::{self, Ending, Sign, refresh};
use crate::clock::ago;
use crate::issues::no_hidden_words;
use crate::teams::team_id;
use crate::{Actor, CoreError, Ctx, Ms, StandDownCode, Store, Tx};

const KEY_PREFIX: &str = "nlc_";
const NAME_LIMIT: usize = 100;

/// A crew member to add.
#[derive(Debug, Clone, Serialize)]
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
struct Session {
    id: String,
    folder: String,
    worktree: Option<String>,
    external_id: Option<String>,
    last_heard: Ms,
    expires_at: Ms,
}

impl Session {
    /// The worktree if there is one, otherwise the folder.
    fn is_at(&self, place: &str) -> bool {
        let mine = self.worktree.as_deref().unwrap_or(&self.folder);
        Path::new(mine) == Path::new(place)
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
        let id = self.write(ctx, "add_crew", &new, |tx| {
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
        let asked = name;
        let name = clean_name(name)?;
        self.write(ctx, "rename_crew", &(id, asked), |tx| {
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
    /// gives back its id. A session is one run of an agent program, and a crew
    /// member has one at a time. A second run is refused, in the same place too,
    /// or two of them would share their claims.
    pub fn sign_on(&self, ctx: &Ctx, on: SignOn) -> Result<String, CoreError> {
        let crew = crew_member(ctx)?;
        let folder = real_path(&on.folder)?;
        let worktree = on.worktree.as_deref().map(real_path).transpose()?;
        // From no session, or signing on here would be a sign of life for one
        // that is somewhere else.
        let ctx = Ctx {
            session: None,
            ..ctx.clone()
        };
        self.write(&ctx, "sign_on", &on, |tx| {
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
            let run = on.external_id.as_deref();
            if let Some(session) = sessions
                .iter()
                .find(|s| s.is_at(place) && s.may_be_run(run, tx.now))
            {
                resume(tx, &session.id, &on, &folder, worktree.as_deref())?;
                return Ok(session.id.clone());
            }
            for session in &sessions {
                if session.past_limit(tx.now) {
                    end(tx, &session.id, "session.lapse", Ending::Lapsed)?;
                } else if on.take_over {
                    end(tx, &session.id, "session.take_over", Ending::TakenOver)?;
                } else {
                    return Err(name_in_use(tx, &name, session, session.is_at(place)));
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

    /// Ends the session the request comes from, and its claims. Doing it twice
    /// is fine.
    pub fn sign_off(&self, ctx: &Ctx) -> Result<(), CoreError> {
        let crew = crew_member(ctx)?;
        let Some(session) = ctx.session.as_deref() else {
            return Err(CoreError::Invalid(
                "There's no session to sign off. Sign on first.".into(),
            ));
        };
        self.write(ctx, "sign_off", &session, |tx| {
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

    /// Revokes a crew member's keys and gives it the one with this hash.
    fn replace_key(&self, ctx: &Ctx, id: i64, hash: &[u8]) -> Result<(), CoreError> {
        // A change of its own: under the same request id it wouldn't run.
        let request = ctx.request_id.map(|id| id.to_string());
        let ctx = Ctx {
            request_id: None,
            ..ctx.clone()
        };
        self.write(&ctx, "replace_key", &id, |tx| {
            tx.conn.execute(
                "UPDATE crew_keys SET revoked_at = ?1 WHERE crew_id = ?2 AND revoked_at IS NULL",
                params![tx.now, id],
            )?;
            insert_key(tx, id, hash)?;
            tx.event(
                "crew.key",
                None,
                Value::Null,
                json!({ "crew": id, "request": request }),
            )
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
fn clean_name(name: &str) -> Result<String, CoreError> {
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

/// The characters that show as nothing: Unicode 18.0.0's property
/// Default_Ignorable_Code_Point, from
/// <https://www.unicode.org/Public/UCD/latest/ucd/DerivedCoreProperties.txt>,
/// with ranges that touch joined up. 4174 characters in all.
const INVISIBLE: [(char, char); 17] = [
    ('\u{ad}', '\u{ad}'),
    ('\u{34f}', '\u{34f}'),
    ('\u{61c}', '\u{61c}'),
    ('\u{115f}', '\u{1160}'),
    ('\u{17b4}', '\u{17b5}'),
    ('\u{180b}', '\u{180f}'),
    ('\u{200b}', '\u{200f}'),
    ('\u{202a}', '\u{202e}'),
    ('\u{2060}', '\u{206f}'),
    ('\u{3164}', '\u{3164}'),
    ('\u{fe00}', '\u{fe0f}'),
    ('\u{feff}', '\u{feff}'),
    ('\u{ffa0}', '\u{ffa0}'),
    ('\u{fff0}', '\u{fff8}'),
    ('\u{1bca0}', '\u{1bca3}'),
    ('\u{1d173}', '\u{1d17a}'),
    ('\u{e0000}', '\u{e0fff}'),
];

/// Whether a character shows as nothing.
pub(crate) fn is_invisible(c: char) -> bool {
    INVISIBLE
        .iter()
        .any(|(first, last)| (*first..=*last).contains(&c))
}

/// An invisible character that a name has no use for.
pub(crate) fn is_hidden(c: char) -> bool {
    is_invisible(c) && !may_be_kept(c)
}

/// The invisible characters that real words and emoji need, so that a name may
/// hold them: the joiners, the variation selectors and the tags of flag emoji.
/// `no_hidden_words` sees to it that tags are only ever in a flag.
fn may_be_kept(c: char) -> bool {
    matches!(
        c,
        '\u{200c}' | '\u{200d}' | '\u{180b}'..='\u{180d}' | '\u{180f}'
            | '\u{fe00}'..='\u{fe0f}' | '\u{e0100}'..='\u{e01ef}' | '\u{e0020}'..='\u{e007f}'
    )
}

/// The form names are compared in, refused if someone else has it. Crew in the
/// trash keep their names.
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
            message.push_str(if trashed {
                ", who is in the trash."
            } else {
                "."
            });
            // Unless capitals play no part in why they are the same.
            if as_seen(&held) != as_seen(name) {
                message.push_str(" Capital letters don't make a name different.");
            }
            Err(CoreError::Invalid(message))
        }
        _ => Ok(key),
    }
}

/// The form names, labels and areas are compared in.
pub(crate) fn name_key(name: &str) -> String {
    // Lowercasing alone has two Greek sigmas, by place in the word, so capitals
    // follow.
    as_seen(&name.nfc().collect::<String>().to_lowercase().to_uppercase())
}

/// What a reader can tell apart, capitals included: no invisible characters,
/// one space for each run of them and none at the ends.
fn as_seen(name: &str) -> String {
    let visible: String = name.chars().filter(|c| !is_invisible(*c)).collect();
    let spaced = visible.split_whitespace().collect::<Vec<_>>().join(" ");
    // Changing case and leaving characters out can put letters and accents side
    // by side that have a joined form, so this comes last.
    spaced.nfc().collect()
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
        let team = team_id(tx.conn, prefix)?;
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

/// A path as it is compared and stored: its real location, so that a link and
/// what it points to are one place. Where the end of it doesn't exist, the real
/// location of the part that does, with the rest added back.
fn real_path(path: &Path) -> Result<String, CoreError> {
    let shown = path.display();
    if path.to_str().is_none() {
        return Err(not_text(path));
    }
    if !path.is_absolute() {
        return Err(CoreError::Invalid(format!(
            "The path {shown} isn't a whole path. Give all of it, starting with \"/\"."
        )));
    }
    let unreadable = || {
        CoreError::Invalid(format!(
            "Nonlinear can't look at the folder {shown}. Check that it can be opened, \
             and the folders above it, then try again."
        ))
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
                return Err(CoreError::Invalid(format!(
                    "The path {shown} has \"..\" after a folder that doesn't exist. \
                     Give the path without it."
                )));
            }
            real.push(part);
        }
        return real
            .into_os_string()
            .into_string()
            .map_err(|_| not_text(path));
    }
    Err(unreadable())
}

pub(crate) fn not_text(path: &Path) -> CoreError {
    CoreError::Invalid(format!(
        "The path {} has a name Nonlinear can't read as text. Use another folder.",
        path.display()
    ))
}

fn live_sessions(conn: &Connection, crew: i64) -> Result<Vec<Session>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT id, folder, worktree, external_id, last_heard, expires_at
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
             wrapped, started_at, last_heard, last_moved, expires_at)
         VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9, ?9, ?9)",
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

/// The same agent back in the same place, which is a sign of life. The folder
/// and worktree are taken together, so that the place stays the one that matched.
/// The run's name stays known if it isn't given this time, or another run
/// couldn't be told from it.
fn resume(
    tx: &Tx,
    id: &str,
    on: &SignOn,
    folder: &str,
    worktree: Option<&str>,
) -> Result<(), CoreError> {
    tx.conn.execute(
        "UPDATE sessions SET program = ?1, external_id = coalesce(?2, external_id),
             hooked = ?3, wrapped = ?4, folder = ?5, worktree = ?6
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

/// Ends a session and its claims. `kind` says why in the history, and `ending`
/// says it for the claims.
fn end(tx: &Tx, id: &str, kind: &str, ending: Ending) -> Result<(), CoreError> {
    tx.conn.execute(
        "UPDATE sessions SET ended_at = ?1 WHERE id = ?2",
        params![tx.now, id],
    )?;
    tx.event(kind, None, json!({ "session": id }), Value::Null)?;
    for claim in claims::held_by(tx.conn, id)? {
        claims::end(tx, &claim, ending, None)?;
    }
    Ok(())
}

/// `same_place` says that it is another run where this one is signing on.
fn name_in_use(tx: &Tx, name: &str, session: &Session, same_place: bool) -> CoreError {
    let ago = ago(tx.now - session.last_heard, tx.limits.gap);
    let place = session.worktree.as_deref().unwrap_or(&session.folder);
    let (at, instead) = if same_place {
        (
            format!("in this same place, {place}, in another run"),
            "Sign that session off first.",
        )
    } else {
        (
            format!("in {place}"),
            "Carry on there, or sign that session off.",
        )
    };
    CoreError::StandDown {
        code: StandDownCode::NameInUse,
        message: format!(
            "\"{name}\" is already working {at}, last heard from {ago}. \
             {instead} If it has stopped for good, sign on here again and take over. \
             Or sign on under another name."
        ),
        detail: json!({
            "folder": session.folder,
            "worktree": session.worktree,
            "last_heard": session.last_heard,
        }),
    }
}

#[cfg(test)]
mod tests {
    use super::name_key;

    #[test]
    fn every_letter_and_its_capitals_get_one_key() {
        let mut split = Vec::new();
        for c in '\0'..=char::MAX {
            let upper: String = c.to_uppercase().collect();
            let lower: String = c.to_lowercase().collect();
            let own = c.to_string();
            if upper == own && lower == own {
                continue;
            }
            let keys = [name_key(&own), name_key(&upper), name_key(&lower)];
            if keys[0] != keys[1] || keys[0] != keys[2] {
                split.push(format!("U+{:04X} {c}: {keys:?}", u32::from(c)));
            }
        }
        assert!(split.is_empty(), "{}", split.join("\n"));
    }
}
