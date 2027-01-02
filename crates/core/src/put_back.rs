//! A database that was put back from a backup, in whichever way: with Nonlinear, or by hand.
//!
//! It is from an earlier day, and knows nothing of what came after. Its claims and sessions
//! are those of that day, and so are the keys of its crew, with those of agents that have
//! been retired since. The numbers that it gives out next were given out already. So its first
//! start ends the claims and the sessions, lets no old key open anything, and tells the owner.
//!
//! How it is recognised: a backup is written with `VACUUM INTO`, which makes a database without
//! a log of its own. The first start switches it to one, and it stays so for good, also when its
//! folder is moved or copied (sqlite.org: wal.html, 3.3). So a database with a history and
//! without that switch has never been started since it was written as a backup. A copy of a
//! database that was started has the switch, and isn't noticed: one from `before-start`, or one
//! out of Time Machine.

use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::io::ErrorKind;
use std::path::Path;

use nonlinear_wire::{CREW_FILE, CREW_HIGHEST, CREW_NUMBER};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::backup_files::{Lacking, ReadParts};
use crate::backup_keep::BACKUPS;
use crate::backup_make::{DATABASE, open_as_it_is};
use crate::backup_notices::{About, raise};
use crate::before_start::COPIES;
use crate::claims::{self, end_all_after_going_back};
use crate::cut_off::from_when;
use crate::left_out::{AsItIs, Untold, carry_over};
use crate::remains::BEFORE_UPGRADE;
use crate::store::{Call, linear_key_in, newest_event, word_in};
use crate::trash::table;
use crate::{Actor, CoreError, Ms, TrashKind, Tx, chat_says, crew};

/// Where such a database says so until the owner was told. Holds a JSON `Pending` snapshot of
/// what belonged to the backup's day (or, from an earlier build, just the timestamp string).
const SETTING: &str = "put_back";

/// Where the copy of a backup keeps from which number on a team goes on that it doesn't have,
/// by the prefix. It is a setting, because there is no row for such a team.
const NEXT: &str = "next_numbers";

const PUT_BACK: About = About {
    what: "Nonlinear's database was put back from a backup.",
    advice: "",
    quiet: None,
};

const MEMORY_NOTICE: &str = " Memory and rule files are off in chats. To turn them back on, open Settings > Chats and memory > Memory and rule files. \
     Project permissions are reset to “Ask me before anything”.";
/// Shared with `go_back.rs` so both restore notices say the same about AI accounts.
pub(crate) const ACCOUNTS_NOTICE: &str = " The backup brought back the list of AI accounts and who \
    uses them. It didn't bring back sign-ins or account folders. Check each agent's account before \
    starting a program. Restoring a backup turns off agent access to Mac folders. To allow it \
    again, open the folder settings in Docs.";

/// Numbers from here on aren't carried over. Nobody ever gives out so many, so the database
/// that has them is damaged, and after such a number there may be none left.
const TOO_HIGH: i64 = 1 << 52;

/// What belonged to the backup's day when it was first opened, so a delayed settle ends only
/// the backup's work and leaves anything taken on after the start alone.
#[derive(Debug, Default, Serialize, Deserialize)]
pub(crate) struct Pending {
    last: Option<Ms>,
    #[serde(default)]
    event: Option<i64>,
    #[serde(default)]
    claim: Option<i64>,
    #[serde(default)]
    sessions: Option<Vec<String>>,
    #[serde(default)]
    chat_said: Option<i64>,
    #[serde(default)]
    left_folders: bool,
}

impl Pending {
    fn from_setting(raw: &str) -> Pending {
        if let Ok(pending) = serde_json::from_str::<Pending>(raw) {
            return pending;
        }
        Pending {
            last: raw.parse::<Ms>().ok(),
            ..Pending::default()
        }
    }
}

fn read_pending(conn: &Connection) -> rusqlite::Result<Option<Pending>> {
    let raw: Option<String> = conn
        .query_row(
            "SELECT value FROM settings WHERE key = ?1",
            [SETTING],
            |row| row.get(0),
        )
        .optional()?;
    Ok(raw.as_deref().map(Pending::from_setting))
}

fn close_offers(conn: &Connection, chat_through: Option<i64>) -> rusqlite::Result<()> {
    // No old decision can be reopened by undo. A superseded offer keeps
    // its issue event, but one from another day has no such baseline.
    conn.execute(
        "UPDATE chat_offers SET state='over', choice_event=NULL, issue_event=NULL
         WHERE state IN ('open','left') AND (?1 IS NULL OR answer<=?1)",
        [chat_through],
    )?;
    Ok(())
}

// ---- Opened for the first time ----

/// Notes in a database that is being opened that it was put back, if it was, and that no key
/// from before opens anything any more: the server makes new ones. Also clears backup-only
/// handles (`companion_heard`, chat `their_id`, pending second-copy marker, removed account
/// folders) and advances crew, chat and saved folder numbers above those in other copies.
pub(crate) fn note(
    conn: &mut Connection,
    dir: &Path,
    now: Ms,
    chats: &std::sync::OnceLock<i64>,
    found: &mut crate::Found,
) -> Result<(), CoreError> {
    let journal: String = conn.query_row("PRAGMA journal_mode", [], |row| row.get(0))?;
    if journal.eq_ignore_ascii_case("wal") {
        let tx = conn.transaction()?;
        crate::emptying::leave_chat_folders_alone(&tx, Some(dir), found)?;
        tx.commit()?;
        return Ok(());
    }
    // A start that was cut off can have made the tables and no more.
    let last: Option<(i64, Ms)> = conn
        .query_row(
            "SELECT id, at FROM events ORDER BY id DESC LIMIT 1",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?;
    let Some((last_event, last_at)) = last else {
        return Ok(());
    };
    // A damaged cache must never stop a backup from opening. If clearing
    // it fails, require a successful reset before the next opt-in.
    let reset = crate::find::after_backup(dir).is_ok();
    let max_claim: i64 = conn.query_row("SELECT coalesce(max(id), 0) FROM claims", [], |row| {
        row.get(0)
    })?;
    let open_sessions: Vec<String> = conn
        .prepare("SELECT id FROM sessions WHERE ended_at IS NULL ORDER BY id")?
        .query_map([], |row| row.get(0))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let max_chat_said: i64 =
        conn.query_row("SELECT coalesce(max(id), 0) FROM chat_said", [], |row| {
            row.get(0)
        })?;
    let (crew, chats, states) = highest_known(dir, chats, true);

    let tx = conn.transaction()?;
    tx.execute(
        "UPDATE crew_keys SET revoked_at = ?1 WHERE revoked_at IS NULL",
        [now],
    )?;
    // A companion from the backup's day isn't running for this restore, so its old key
    // must not authenticate through `companion_for_key` or hold an AI account open.
    tx.execute(
        "UPDATE sessions SET companion_heard = NULL WHERE companion_heard IS NOT NULL",
        [],
    )?;
    crate::stop_all::leave_behind(&tx, Some(dir))?;
    end_approvals(&tx)?;
    finding_off(&tx, now, reset)?;
    // Revoke before agents can sign on. A later retry must leave new grants alone.
    pause_chats(&tx, now)?;
    tx.execute("UPDATE docs_folders SET agents=0,write_allowed=0,revision=revision+1 WHERE agents OR write_allowed", [])?;
    // The program's conversation can go further than the backup. Clear `their_id` before any
    // post-start chat can set a new one.
    tx.execute(
        "UPDATE chats SET their_id = NULL WHERE their_id IS NOT NULL",
        [],
    )?;
    // The window can already answer offers while the rest of the restore is retried.
    close_offers(&tx, None)?;
    // A pending second copy from the backup's day is not under way after this restore.
    Lacking::clear_pending(&tx)?;
    crate::bells::after_restore(&tx)?;
    ReadParts::forget(&tx)?;
    // Leave backup's removed account folders alone immediately so `removed::once_more` can't
    // touch them even if `settle` fails at start.
    let left_folders = crate::accounts::leave_folders_alone(&tx)?;
    crate::emptying::leave_chat_folders_alone(&tx, None, found)?;
    for (table, last) in [("crew", crew), ("chats", chats), ("file_states", states)] {
        if last > 0 {
            raise_number(&tx, table, last)?;
        }
    }
    let pending = Pending {
        last: Some(last_at),
        event: Some(last_event),
        claim: Some(max_claim),
        sessions: Some(open_sessions),
        chat_said: Some(max_chat_said),
        left_folders,
    };
    tx.execute(
        "INSERT OR REPLACE INTO settings(key, value) VALUES(?1, ?2)",
        params![SETTING, serde_json::to_string(&pending)?],
    )?;
    tx.commit()?;
    Ok(())
}

/// Another copy can know a number even after a chat folder or a key has gone.
/// Only a restore needs crew and saved state numbers. Read them on the same visit to each copy.
pub(crate) fn highest_known(
    dir: &Path,
    cache: &std::sync::OnceLock<i64>,
    restoring: bool,
) -> (i64, i64, i64) {
    if !restoring && let Some(&known) = cache.get() {
        return (0, known, 0);
    }
    let (mut crew, mut chats, mut states) = (0, 0, 0);
    let mut complete = true;
    let set_aside = format!("{CREW_FILE}.set-aside");
    for place in ["", BACKUPS, COPIES] {
        let top = dir.join(place);
        match fs::symlink_metadata(&top) {
            Err(why) if why.kind() == ErrorKind::NotFound => continue,
            Ok(meta) if meta.is_dir() => {}
            _ => {
                complete = false;
                continue;
            }
        }
        let Ok(entries) = fs::read_dir(&top) else {
            complete = false;
            continue;
        };
        for entry in entries {
            let Ok(entry) = entry else {
                complete = false;
                continue;
            };
            let name = entry.file_name();
            let name = name.to_str().unwrap_or_default();
            let path = entry.path();
            let Ok(kind) = entry.file_type() else {
                complete = false;
                continue;
            };
            let db = if place.is_empty() {
                if !kind.is_file() {
                    continue;
                }
                if restoring
                    && (name == CREW_FILE || name.starts_with(&set_aside))
                    && let Ok(text) = fs::read_to_string(&path)
                    && let Ok(keys) = serde_json::from_str::<BTreeMap<String, String>>(&text)
                {
                    for (k, v) in keys {
                        let number = if k == CREW_HIGHEST {
                            Some(v.as_str())
                        } else {
                            k.strip_prefix(CREW_NUMBER)
                        };
                        if let Some(id) = number.and_then(|n| n.parse::<i64>().ok())
                            && (1..TOO_HIGH).contains(&id)
                        {
                            crew = crew.max(id);
                        }
                    }
                }
                if !name.starts_with(BEFORE_UPGRADE) || !name.ends_with(".db") {
                    continue;
                }
                path
            } else {
                if !kind.is_dir()
                    || place == BACKUPS && crate::backup_keep::read_name(name).is_none()
                    || place == COPIES && crate::before_start::is_unfinished(name)
                {
                    continue;
                }
                let db = path.join(DATABASE);
                match fs::symlink_metadata(&db) {
                    Ok(meta) if meta.is_file() => db,
                    Err(why) if why.kind() == ErrorKind::NotFound => continue,
                    _ => {
                        complete = false;
                        continue;
                    }
                }
            };
            let read = |conn: &Connection| {
                let crew = if restoring {
                    highest_in_db(conn, "crew")
                } else {
                    Ok(0)
                };
                let states = if restoring {
                    highest_in_db(conn, "file_states")
                } else {
                    Ok(0)
                };
                (crew, highest_in_db(conn, "chats"), states)
            };
            let mut numbers = None;
            if place == COPIES {
                let log = db.with_file_name("nonlinear.db-wal");
                match fs::symlink_metadata(&log) {
                    Ok(m) if m.is_file() && m.len() > 0 => {
                        numbers = crate::backup_needs::Reader::through_a_copy(
                            &top,
                            &db,
                            &log,
                            &|| true,
                            |conn| Ok(read(conn)),
                        )
                        .ok();
                        complete &= numbers.is_some();
                    }
                    Ok(m) if m.is_file() => {}
                    Err(why) if why.kind() == ErrorKind::NotFound => {}
                    _ => complete = false,
                }
            }
            let Some((last_crew, last_chat, last_state)) =
                numbers.or_else(|| open_as_it_is(&db).ok().map(|conn| read(&conn)))
            else {
                complete = false;
                continue;
            };
            complete &= last_crew.is_ok() && last_chat.is_ok();
            crew = crew.max(last_crew.unwrap_or_default());
            chats = chats.max(last_chat.unwrap_or_default());
            states = states.max(last_state.unwrap_or_default());
        }
    }
    if complete {
        let _ = cache.set(chats);
    }
    (crew, chats, states)
}

fn highest_in_db(conn: &Connection, table: &str) -> rusqlite::Result<i64> {
    let row_max: i64 = conn.query_row(
        &format!("SELECT coalesce(max(id), 0) FROM {table}"),
        [],
        |r| r.get(0),
    )?;
    let seq_max: Option<i64> = conn
        .query_row(
            "SELECT seq FROM sqlite_sequence WHERE name = ?1",
            [table],
            |r| r.get(0),
        )
        .optional()?;
    Ok([row_max, seq_max.unwrap_or_default()]
        .into_iter()
        .filter(|n| (1..TOO_HIGH).contains(n))
        .max()
        .unwrap_or_default())
}

fn pause_chats(conn: &Connection, now: Ms) -> rusqlite::Result<()> {
    crate::chat_context::pause(conn, now)?;
    crate::handoff::interrupt(conn, i64::MAX)?;
    conn.execute(
        "UPDATE chat_said SET previous=NULL WHERE previous IS NOT NULL",
        [],
    )?;
    conn.execute("UPDATE chats SET fill=NULL WHERE fill IS NOT NULL", [])?;
    // A listener, and any permission to send its key, belonged to that
    // particular running program. The owner can reconnect it explicitly.
    conn.execute(
        "UPDATE mac_engines SET listens=NULL WHERE listens IS NOT NULL",
        [],
    )?;
    // An older choice must never shorten a newer one without asking.
    conn.execute(
        "UPDATE chat_retention SET paused=1,revision=revision+1 WHERE days IS NOT NULL",
        [],
    )?;
    Ok(())
}

fn raise_number(conn: &Connection, table: &str, last: i64) -> rusqlite::Result<()> {
    let raised = conn.execute(
        "UPDATE sqlite_sequence SET seq = max(seq, ?2) WHERE name = ?1",
        params![table, last],
    )?;
    // SQLite makes the row only with the first number that a table gives out
    // (sqlite.org: autoinc.html).
    if raised == 0 {
        conn.execute(
            "INSERT INTO sqlite_sequence(name, seq)
             SELECT name, ?2 FROM sqlite_schema
             WHERE type = 'table' AND name = ?1
               AND instr(upper(sql), 'AUTOINCREMENT') > 0",
            params![table, last],
        )?;
    }
    Ok(())
}

/// If this database was opened fresh from a backup and hasn't been settled yet, returns the
/// upper bound on claim IDs that belong to the backup's day (so housekeeping doesn't end them
/// as "quiet", while post-start claims still expire normally). `Some(None)` means a legacy
/// pending marker without a bound.
pub(crate) fn skip_claims_through(conn: &Connection) -> rusqlite::Result<Option<Option<i64>>> {
    Ok(read_pending(conn)?.map(|pending| pending.claim))
}

/// The database that Nonlinear itself goes back to isn't told of like one that was put back by
/// hand. It has a notice of its own, which knows more.
pub(crate) fn is_told_otherwise(tx: &Tx) -> Result<(), CoreError> {
    tx.conn
        .execute("DELETE FROM settings WHERE key = ?1", [SETTING])?;
    Ok(())
}

// A restored approval ends before the first sign-on. Retrying a delayed
// settlement must never touch approvals given since that start.
fn end_approvals(conn: &Connection) -> Result<(), CoreError> {
    // Keep the record of each round. Neither a pending assignment nor
    // permission to publish a commit can come back with yesterday’s copy.
    conn.execute(
        "UPDATE issues SET commit_reviews=json_set(commit_reviews,
         '$.rule',NULL,'$.recipient',NULL,'$.page.state','waiting','$.page.revision',-1,
         '$.page.target',NULL,'$.page.by',NULL,'$.page.skipped',json('[]'),
         '$.model',NULL,'$.chat',NULL,'$.message',NULL,'$.reader',NULL,
         '$.last_hand_in',NULL,'$.credits',json('[]'))
         WHERE commit_reviews IS NOT NULL",
        [],
    )?;
    conn.execute(
        "UPDATE pull_requests SET approved=NULL WHERE approved IS NOT NULL",
        [],
    )?;
    Ok(())
}

// As with folder grants, do this before the first worker can start.
// A late retry of settlement must leave a new owner choice alone.
fn finding_off(conn: &Connection, now: Ms, reset: bool) -> rusqlite::Result<()> {
    let updated = conn.execute(
        "UPDATE prefs SET value='false', updated_at=?1 WHERE key=?2 AND value='true'",
        (now, crate::find::MEANING_PREF),
    )?;
    // A previous backup notice belongs to that day too. A failed cache
    // reset still needs a retry on opt-in, even if there is nothing to tell.
    conn.execute("DELETE FROM settings WHERE key='finding.after_backup'", [])?;
    if updated != 0 || !reset {
        let state = match (reset, updated) {
            (true, _) => "off",
            (false, 0) => "silent",
            (false, _) => "retry",
        };
        conn.execute(
            "INSERT INTO settings(key,value) VALUES('finding.after_backup',?1)",
            [state],
        )?;
    }
    Ok(())
}

/// How a backup is being put back. Both ways run through `leave_that_day` so a cleanup added
/// later can't be forgotten in one of them. The variants hold only what exists in one way.
pub(crate) enum Way<'a> {
    /// Going back inside Nonlinear itself, while preparing the copy before the swap.
    /// Only here is the database being replaced still at hand (for earlier numbers, what came
    /// back, last-moment claims and missing crew, and this Mac's Keychain word).
    GoBack {
        to: Ms,
        replaced: &'a Replaced,
        current: &'a AsItIs,
        safe_word: Option<String>,
        linear_key: Option<String>,
    },
    /// A backup put into the data folder by hand (or via `restore_into`), settled at its
    /// first start (or on a later round if start couldn't settle it).
    ByHand { pending: Pending },
}

/// What `leave_that_day` ended and found, for `go_back`'s note.
#[derive(Debug, Default)]
pub(crate) struct Settled {
    pub ended: usize,
    pub untold: Vec<Untold>,
    pub again: Again,
    pub left_folders: bool,
}

/// Ends what belonged to the day a backup was made, for both going back in Nonlinear and
/// putting a backup back by hand.
///
/// Order:
/// - In `GoBack` (called via `before_housekeeping`): `numbers_go_on` and `back_again` run
///   first, then `claims::catch_up` (without `end_quiet`), then all day-specific cleanups
///   under `op = "go_back"`, and finally clearing `settings['put_back']`.
/// - In `ByHand` (called via `after_going_back` inside `Store::write`): `housekeeping` has
///   already run `claims::catch_up` (skipping `end_quiet` for backup claims while
///   `settings['put_back']` is present), then backup-only cleanups run under
///   `op = "after_going_back"`, the owner's notice is raised, a `"note"` line is written into
///   the history, GitHub's restore mark is set, and finally `settings['put_back']` is cleared.
pub(crate) fn leave_that_day(tx: &Tx, way: Way<'_>) -> Result<Settled, CoreError> {
    crate::automations::after_restore(tx, None)?;
    crate::bells::after_restore(tx.conn)?;
    // Leave the unread lines in place, but never notify again for the backup's events.
    tx.conn.execute(
        "INSERT OR REPLACE INTO settings(key,value) VALUES('usage.before_restore',?1)",
        [newest_event(tx.conn)?.to_string()],
    )?;
    // A message that waited for a reset on that day waits for the owner now.
    crate::account_notices::let_held_go(tx)?;
    if let Way::GoBack { replaced, .. } = &way
        && let Some(usage) = &replaced.usage
    {
        tx.conn
            .execute("DELETE FROM settings WHERE key='usage.restored'", [])?;
        for (key, value) in usage {
            tx.conn.execute(
                "INSERT OR REPLACE INTO settings(key,value) VALUES(?1,?2)",
                [key, value],
            )?;
        }
    } else {
        tx.conn.execute(
            "INSERT OR REPLACE INTO settings(key,value) VALUES('usage.restored',?1)",
            [tx.now.to_string()],
        )?;
    }
    if matches!(way, Way::GoBack { .. }) {
        finding_off(tx.conn, tx.now, true)?;
    }
    // The backup may predate a removal or a lower spending limit.
    tx.conn.execute(
        "UPDATE company_keys SET state='paused' WHERE state <> 'removed'",
        [],
    )?;
    let mut settled = Settled::default();
    let without_event = std::cell::Cell::new(0);
    let (claim_note, step_call) = match &way {
        Way::GoBack { to, replaced, .. } => {
            // Only `GoBack` has the database being replaced to read earlier numbers and
            // retired/emptied items from. Advance numbers before `catch_up` so a `clock.gap`
            // event never reuses an event ID from after the backup.
            replaced.numbers_go_on(tx)?;
            settled.again = replaced.back_again(tx)?;
            claims::catch_up(tx)?;
            let note = format!(
                "Nonlinear restored a backup from {}, in which this claim was still open. \
                 What was done on the issue after that backup isn't here any more. Look at \
                 what is there before you go on.",
                from_when(*to, tx.now)
            );
            let call = Call {
                op: "go_back",
                step: newest_event(tx.conn)? + 1,
                undoes: None,
                without_event: &without_event,
            };
            (note, Some(call))
        }
        Way::ByHand { pending } => {
            // Only the time would be missing, and that is no reason not to tell.
            let when = pending
                .last
                .map_or_else(|| "an unknown time".into(), |at| from_when(at, tx.now));
            let note = format!(
                "Nonlinear's database was put back from a backup, in which this claim was still \
                 open. The latest change was {when}. What was done on the issue after \
                 that isn't here any more. Look at what is there before you go on."
            );
            // `ByHand` already runs inside `after_going_back`'s `Store::write` transaction,
            // which ran `catch_up` (skipping `end_quiet` for backup claims) and set `tx.call`.
            (note, tx.call)
        }
    };
    let step_tx = Tx {
        call: step_call,
        ..*tx
    };
    let (claim_through, session_ids, after_event, chat_through, clear_global) = match &way {
        Way::GoBack { .. } => (None, None, None, None, true),
        Way::ByHand { pending } => (
            pending.claim,
            pending.sessions.as_deref(),
            pending.event,
            pending.chat_said,
            pending.event.is_none(),
        ),
    };
    settled.ended = end_all_after_going_back(&step_tx, &claim_note, claim_through)?;
    crew::end_everybodys(&step_tx, session_ids, after_event)?;
    crate::resting::clock(&step_tx)?;
    crate::votes::end_after_going_back(&step_tx, after_event)?;
    // Finish the gap once, after claims from the backup have ended.
    let saved_at = match &way {
        Way::GoBack { to, .. } => *to,
        Way::ByHand { pending } => pending.last.unwrap_or(0),
    };
    crate::cycles::advance(&step_tx, Some(saved_at))?;
    // Keep unread messages, but don't repeat a notice from the backup's day.
    // A delayed restore can already have newer deliveries.
    step_tx.conn.execute(
        "UPDATE room_names SET again_at=?1 WHERE by_crew IS NULL AND told_at IS NOT NULL
         AND read_at IS NULL AND again_at IS NULL AND (?2 IS NULL OR batch<=?2)",
        (tx.now, after_event),
    )?;
    if let Way::GoBack { to, current, .. } = &way {
        // Only `GoBack` knows who held claims or was in the crew in the replaced database.
        let carried = carry_over(&step_tx, current, *to)?;
        settled.ended += carried.ended;
        settled.untold = carried.untold;
    }
    chat_says::end_coming_through(&step_tx, chat_through)?;
    close_offers(step_tx.conn, chat_through)?;
    if clear_global {
        crate::stop_all::leave_behind(step_tx.conn, None)?;
        end_approvals(step_tx.conn)?;
        pause_chats(step_tx.conn, step_tx.now)?;
        step_tx
            .conn
            .execute("UPDATE docs_folders SET agents=0,write_allowed=0,revision=revision+1 WHERE agents OR write_allowed", [])?;
        // The program's conversation can go further than the backup. Keep the list of copies,
        // but never resume one of them. (In `ByHand` with a recorded `Pending`, `note` already
        // cleared these before any post-start work could begin.)
        step_tx.conn.execute(
            "UPDATE chats SET their_id = NULL WHERE their_id IS NOT NULL",
            [],
        )?;
        // A pending second copy from the backup's day is not under way after this restore.
        Lacking::set_pending(&step_tx, None)?;
        ReadParts::forget(step_tx.conn)?;
    }
    settled.left_folders = match &way {
        Way::GoBack { .. } => {
            let from_note = read_pending(step_tx.conn)?.is_some_and(|p| p.left_folders);
            from_note || crate::accounts::leave_folders_alone(step_tx.conn)?
        }
        Way::ByHand { pending } if pending.event.is_some() => pending.left_folders,
        Way::ByHand { .. } => crate::accounts::leave_folders_alone(step_tx.conn)?,
    };
    match &way {
        Way::GoBack {
            safe_word,
            linear_key,
            ..
        } => {
            // An older backup can predate either name. Never carry an item's name
            // over to a different database's place for keys.
            let word = word_in(step_tx.conn)?;
            if word.is_none()
                && let Some(word) = safe_word
            {
                step_tx
                    .conn
                    .execute("INSERT INTO settings VALUES('safe.word', ?1)", [word])?;
            }
            if linear_key_in(step_tx.conn)?.is_none()
                && let Some(name) = linear_key
                && safe_word.is_some()
                && (word.is_none() || &word == safe_word)
            {
                step_tx
                    .conn
                    .execute("INSERT INTO settings VALUES('linear.key', ?1)", [name])?;
            }
            // Before the swap we don't yet know the post-swap newest event or GitHub's clock
            // at exchange time (`note.github`). `-1` blocks pull moves until the first start's
            // `after_going_back` fills in both.
            step_tx.conn.execute(
                "INSERT OR REPLACE INTO settings VALUES('pulls.restore_event', '-1')",
                [],
            )?;
            step_tx
                .conn
                .execute("DELETE FROM settings WHERE key = 'pulls.github'", [])?;
        }
        Way::ByHand { pending } => {
            // `GoBack` raises its own notice (`WENT_BACK`) at the first start after the swap,
            // once the folder from before has its name. By hand, this start is the one that
            // tells the owner.
            let when = pending
                .last
                .map_or_else(|| "an unknown time".into(), |at| from_when(at, step_tx.now));
            let folders = if settled.left_folders {
                " Nonlinear leaves the folders of removed accounts alone in \"Nonlinear \
                 Accounts\", where they may still have their sign-ins."
            } else {
                ""
            };
            let text = format!(
                "{} The latest change was {when}. What was done after that isn't here. \
                 Every claim and every session that was open in it was ended, with a note on \
                 each issue that somebody had, and each agent gets a new key by itself. Whoever \
                 was retired after that is in the crew again, and what was removed from the \
                 trash for good after that is there again. Retire or remove them again if they \
                 should go. New issues go on from the last number in the backup. So an ID in a \
                 branch or a note from after the backup can mean another issue \
                 now.{ACCOUNTS_NOTICE}{MEMORY_NOTICE}{folders}",
                PUT_BACK.what
            );
            raise(&step_tx, &PUT_BACK, &text)?;
            // Always record a history line of its own, even if the same notice was already open
            // and nothing was open to end, so `Store::write` always sees a history entry.
            step_tx.event(
                "note",
                None,
                Value::Null,
                Value::String(format!(
                    "Nonlinear's database was put back from a backup. The latest change was {when}."
                )),
            )?;
            // This IS the first start after the restore, with no `.going-back` note carrying
            // GitHub's time. Setting `pulls.github = ''` blocks pre-restore merges until the
            // first dated look at GitHub records GitHub's clock (`pulls.rs`).
            step_tx.conn.execute(
                "INSERT OR REPLACE INTO settings VALUES('pulls.restore_event', ?1)",
                [newest_event(step_tx.conn)?.to_string()],
            )?;
            step_tx.conn.execute(
                "INSERT OR REPLACE INTO settings VALUES('pulls.github', '')",
                [],
            )?;
        }
    }
    // Cleared last in the same transaction so `housekeeping` resumes `end_quiet` for all claims
    // only after every claim from the backup has been ended with its note.
    is_told_otherwise(&step_tx)?;
    Ok(settled)
}

/// Ends what was open in a database that was put back by hand, and tells the owner. Once: all
/// of it is one change, so a start that is cut off before does it at the next one.
pub(crate) fn settle(tx: &Tx) -> Result<(), CoreError> {
    let Some(pending) = read_pending(tx.conn)? else {
        return Ok(());
    };
    leave_that_day(tx, Way::ByHand { pending })?;
    Ok(())
}

// ---- What the database had that is replaced ----

/// What Nonlinear can still read in the database that a backup takes the place of. What is
/// `None` can't be read.
#[derive(Debug, Default)]
pub(crate) struct Replaced {
    usage: Option<Vec<(String, String)>>,
    /// The last number of each table that gives none out twice.
    last: Option<BTreeMap<String, i64>>,
    /// The next number for an issue, by the prefix of the team. Also of those that an earlier
    /// going back left out.
    next: Option<BTreeMap<String, i64>>,
    /// The number of the last line of the history.
    history: Option<i64>,
    /// Who is in the crew, by number and by name.
    crew: Option<Vec<(i64, String)>>,
    /// What was removed from the trash for good.
    removed: Vec<(TrashKind, i64)>,
}

/// What a backup brought back that was gone.
#[derive(Debug, Default)]
pub(crate) struct Again {
    /// Who was retired after the backup, by name.
    pub crew: Vec<String>,
    /// Whether something is there again that was removed for good.
    pub removed: bool,
    /// Whether a number can come again that was given out after the backup, because nobody can
    /// read any more which those are.
    pub numbers: bool,
}

/// What can be removed for good. Nobody of the crew ever is.
const REMOVABLE: [TrashKind; 24] = [
    TrashKind::Page,
    TrashKind::DocsFolder,
    TrashKind::Issue,
    TrashKind::Comment,
    TrashKind::Link,
    TrashKind::File,
    TrashKind::Project,
    TrashKind::Template,
    TrashKind::Initiative,
    TrashKind::Milestone,
    TrashKind::Automation,
    TrashKind::HouseRule,
    TrashKind::Status,
    TrashKind::Label,
    TrashKind::Fact,
    TrashKind::Team,
    TrashKind::View,
    TrashKind::OwnField,
    TrashKind::Chat,
    TrashKind::Message,
    TrashKind::Canvas,
    TrashKind::Note,
    TrashKind::Look,
    TrashKind::Font,
];

impl Replaced {
    /// Reads each part by itself. The database can be damaged, which may be why somebody goes
    /// back, and what can't be read is left out.
    pub(crate) fn read(conn: &Connection) -> Replaced {
        let numbers = |sql: &str| -> rusqlite::Result<BTreeMap<String, i64>> {
            conn.prepare(sql)?
                .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
                .collect()
        };
        let crew = || -> rusqlite::Result<Vec<(i64, String)>> {
            conn.prepare("SELECT id, name_key FROM crew WHERE trashed_at IS NULL")?
                .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
                .collect()
        };
        let removed = |kind: TrashKind| -> rusqlite::Result<Vec<(TrashKind, i64)>> {
            let table = table(kind);
            conn.prepare(&format!(
                "SELECT id FROM {table} WHERE emptied_at IS NOT NULL"
            ))?
            .query_map([], |row| Ok((kind, row.get(0)?)))?
            .collect()
        };
        let next = || -> rusqlite::Result<BTreeMap<String, i64>> {
            let mut next = next_of_the_missing(conn)?;
            next.extend(numbers("SELECT prefix, next_number FROM teams")?);
            Ok(next)
        };
        let usage = || -> rusqlite::Result<Vec<(String, String)>> {
            conn.prepare("SELECT key,value FROM settings WHERE key GLOB 'usage.seen.*' OR key='usage.restored'")?
                .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?.collect()
        };
        Replaced {
            usage: usage().ok(),
            last: numbers("SELECT name, seq FROM sqlite_sequence").ok(),
            next: next().ok(),
            history: newest_event(conn).ok(),
            crew: crew().ok(),
            removed: REMOVABLE
                .into_iter()
                .flat_map(|kind| removed(kind).unwrap_or_default())
                .collect(),
        }
    }

    /// Whether nothing is missing of the numbers that were given out.
    fn has_all_numbers(&self) -> bool {
        let known = |numbers: &Option<BTreeMap<String, i64>>| {
            let numbers = numbers.as_ref();
            numbers.is_some_and(|all| all.values().all(|number| *number < TOO_HIGH))
        };
        known(&self.last) && known(&self.next) && self.history.is_some_and(|last| last < TOO_HIGH)
    }

    /// Lets the numbers in the copy of a backup go on above those that were given out until
    /// now. They stand in branches, in notes and in what agents remember, and would mean
    /// something else otherwise. For before anything new is written there.
    pub(crate) fn numbers_go_on(&self, tx: &Tx) -> Result<(), CoreError> {
        let sound = |number: i64| (1..TOO_HIGH).contains(&number);
        let last = self.last.iter().flatten();
        for (table, last) in last.filter(|(_, last)| sound(**last)) {
            raise_number(tx.conn, table, *last)?;
        }
        let mut missing = next_of_the_missing(tx.conn)?;
        let next = self.next.iter().flatten();
        for (prefix, next) in next.filter(|(_, next)| sound(**next)) {
            let raised = tx.conn.execute(
                "UPDATE teams SET next_number = max(next_number, ?2) WHERE prefix = ?1",
                params![prefix, next],
            )?;
            if raised == 0 {
                let kept = missing.entry(prefix.clone()).or_default();
                *kept = (*next).max(*kept);
            }
        }
        keep_next(tx, &missing)?;
        // The history gives a line the number after the last one. So this line gets a number
        // above all, and the others follow.
        let until_then = self.history.filter(|last| sound(*last)).unwrap_or_default();
        let words = if self.has_all_numbers() {
            "Nonlinear restored this backup. New issues, comments and lines in the history \
             get numbers above those that were given out until then."
        } else {
            "Nonlinear restored this backup. It couldn't read all the numbers that were \
             given out until then, so some of them can come again."
        };
        tx.conn.execute(
            "INSERT INTO events(id, at, actor, kind, before, after)
             VALUES(?1, ?2, ?3, 'note', 'null', ?4)",
            params![
                newest_event(tx.conn)?.max(until_then) + 1,
                tx.now,
                Actor::System.author()?,
                serde_json::Value::from(words).to_string()
            ],
        )?;
        Ok(())
    }

    /// What the copy of a backup has that was gone from the database that it replaces.
    pub(crate) fn back_again(&self, tx: &Tx) -> Result<Again, CoreError> {
        let mut again = Again {
            numbers: !self.has_all_numbers(),
            ..Again::default()
        };
        if let Some(crew) = &self.crew {
            // Somebody can have another name by now, or have been added anew.
            let numbers: BTreeSet<i64> = crew.iter().map(|one| one.0).collect();
            let names: BTreeSet<&str> = crew.iter().map(|one| one.1.as_str()).collect();
            let sql = "SELECT id, name_key, name FROM crew WHERE trashed_at IS NULL ORDER BY id";
            let mut all = tx.conn.prepare(sql)?;
            let mut all = all.query([])?;
            while let Some(row) = all.next()? {
                let (number, key): (i64, String) = (row.get(0)?, row.get(1)?);
                if !numbers.contains(&number) && !names.contains(key.as_str()) {
                    again.crew.push(row.get(2)?);
                }
            }
        }
        for (kind, id) in &self.removed {
            let sql = format!(
                "SELECT EXISTS(SELECT 1 FROM {} WHERE id = ?1 AND emptied_at IS NULL)",
                table(*kind)
            );
            if tx.conn.query_row(&sql, [id], |row| row.get(0))? {
                again.removed = true;
                break;
            }
        }
        Ok(again)
    }
}

/// A renamed team leaves its prefix free, but not its numbers.
pub(crate) fn keep_number(tx: &Tx, prefix: &str, next: i64) -> Result<(), CoreError> {
    let mut missing = next_of_the_missing(tx.conn)?;
    let kept = missing.entry(prefix.to_owned()).or_default();
    *kept = next.max(*kept);
    keep_next(tx, &missing)
}

/// A new team starts above both the old IDs that still lead to issues and the
/// numbers kept for this prefix after a rename or a restore.
pub(crate) fn first_number(tx: &Tx, prefix: &str) -> Result<i64, CoreError> {
    let mut missing = next_of_the_missing(tx.conn)?;
    let next = missing.remove(prefix);
    if next.is_some() {
        keep_next(tx, &missing)?;
    }
    let highest: i64 = tx.conn.query_row(
        "SELECT coalesce(max(CAST(substr(old, instr(old, '-') + 1) AS INTEGER)), 0)
         FROM issue_aliases WHERE old GLOB ?1",
        [format!("{prefix}-*")],
        |r| r.get(0),
    )?;
    Ok(next.unwrap_or(1).max(highest.saturating_add(1)))
}

fn next_of_the_missing(conn: &Connection) -> rusqlite::Result<BTreeMap<String, i64>> {
    let sql = "SELECT value FROM settings WHERE key = ?1";
    let text: Option<String> = conn.query_row(sql, [NEXT], |row| row.get(0)).optional()?;
    // What can't be read is as if it weren't there: it never stands in the way of a new team.
    let read = text.and_then(|text| serde_json::from_str(&text).ok());
    Ok(read.unwrap_or_default())
}

fn keep_next(tx: &Tx, missing: &BTreeMap<String, i64>) -> Result<(), CoreError> {
    if missing.is_empty() {
        tx.conn
            .execute("DELETE FROM settings WHERE key = ?1", [NEXT])?;
        return Ok(());
    }
    tx.conn.execute(
        "INSERT OR REPLACE INTO settings(key, value) VALUES(?1, ?2)",
        params![NEXT, serde_json::to_string(missing)?],
    )?;
    Ok(())
}

/// What the owner's notice says about that. `more` is how many of the crew there are besides
/// those that are named.
pub(crate) fn words_about(crew: &[String], more: u32, removed: bool, numbers: bool) -> String {
    let mut words = MEMORY_NOTICE.to_owned();
    if !crew.is_empty() {
        let names: Vec<String> = crew.iter().map(|name| format!("\"{name}\"")).collect();
        let more = match more {
            0 => String::new(),
            more => format!(", and {more} more"),
        };
        words += &format!(
            " These were retired after the backup and are in the crew again: {}{more}. Retire \
             them again if they should go.",
            names.join(", ")
        );
    }
    if removed {
        words += " Items you permanently removed from Trash after this backup have been restored.";
    }
    if numbers {
        words += " Nonlinear couldn't read all the numbers that were given out after the backup. \
                  So an ID in a branch, a pull request or a note from after the backup can mean \
                  another issue now. Look at the issue before you go by such an ID.";
    }
    words
}
