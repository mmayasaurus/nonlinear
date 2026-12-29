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

use rusqlite::{Connection, OptionalExtension, params};

use crate::backup_files::{Lacking, ReadParts};
use crate::backup_notices::{About, raise};
use crate::claims::{self, end_all_after_going_back};
use crate::cut_off::from_when;
use crate::left_out::{AsItIs, Untold, carry_over};
use crate::store::{Call, newest_event, word_in};
use crate::trash::table;
use crate::{Actor, CoreError, Ms, TrashKind, Tx, chat_says, crew};

/// Where such a database says so until the owner was told. The value is the time of the last
/// thing in it.
const SETTING: &str = "put_back";

/// Where the copy of a backup keeps from which number on a team goes on that it doesn't have,
/// by the prefix. It is a setting, because there is no row for such a team.
const NEXT: &str = "next_numbers";

const PUT_BACK: About = About {
    what: "Nonlinear's database was put back from a backup.",
    advice: "",
    quiet: None,
};

/// Numbers from here on aren't carried over. Nobody ever gives out so many, so the database
/// that has them is damaged, and after such a number there may be none left.
const TOO_HIGH: i64 = 1 << 52;

// ---- Opened for the first time ----

/// Notes in a database that is being opened that it was put back, if it was, and that no key
/// from before opens anything any more: the server makes new ones. For before the database gets
/// a log of its own, because nothing shows it after that.
pub(crate) fn note(conn: &mut Connection, now: Ms) -> rusqlite::Result<()> {
    let journal: String = conn.query_row("PRAGMA journal_mode", [], |row| row.get(0))?;
    if journal.eq_ignore_ascii_case("wal") {
        return Ok(());
    }
    // A start that was cut off can have made the tables and no more.
    let last = "SELECT at FROM events ORDER BY id DESC LIMIT 1";
    let last: Option<Ms> = conn.query_row(last, [], |row| row.get(0)).optional()?;
    let Some(last) = last else {
        return Ok(());
    };
    let tx = conn.transaction()?;
    tx.execute(
        "INSERT OR REPLACE INTO settings(key, value) VALUES(?1, ?2)",
        params![SETTING, last.to_string()],
    )?;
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
    tx.commit()
}

/// Whether this database was opened fresh from a backup and hasn't been settled yet.
/// While this holds, housekeeping must not end claims as "quiet": they belong to the
/// backup's day and are ended by the restore, with its note.
pub(crate) fn is_pending(conn: &Connection) -> rusqlite::Result<bool> {
    conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM settings WHERE key = ?1)",
        [SETTING],
        |row| row.get(0),
    )
}

/// The database that Nonlinear itself goes back to isn't told of like one that was put back by
/// hand. It has a notice of its own, which knows more.
pub(crate) fn is_told_otherwise(tx: &Tx) -> Result<(), CoreError> {
    tx.conn
        .execute("DELETE FROM settings WHERE key = ?1", [SETTING])?;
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
    },
    /// A backup put into the data folder by hand (or via `restore_into`), settled at its
    /// first start. `last` is the timestamp stored in `settings['put_back']`.
    ByHand { last: String },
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
///   already run `claims::catch_up` (skipping `end_quiet` while `settings['put_back']` is
///   present), then all day-specific cleanups run under `op = "after_going_back"`, the
///   owner's notice is raised, GitHub's restore mark is set, and finally `settings['put_back']`
///   is cleared.
pub(crate) fn leave_that_day(tx: &Tx, way: Way<'_>) -> Result<Settled, CoreError> {
    let mut settled = Settled::default();
    let (claim_note, step_call) = match &way {
        Way::GoBack { to, replaced, .. } => {
            // Only `GoBack` has the database being replaced to read earlier numbers and
            // retired/emptied items from. Advance numbers before `catch_up` so a `clock.gap`
            // event never reuses an event ID from after the backup.
            replaced.numbers_go_on(tx)?;
            settled.again = replaced.back_again(tx)?;
            claims::catch_up(tx)?;
            let note = format!(
                "Nonlinear went back to a backup from {}, in which this claim was still open. \
                 What was done on the issue after that backup isn't here any more. Look at \
                 what is there before you go on.",
                from_when(*to, tx.now)
            );
            let call = Call {
                op: "go_back",
                step: newest_event(tx.conn)? + 1,
                undoes: None,
            };
            (note, Some(call))
        }
        Way::ByHand { last } => {
            // Only the time would be missing, and that is no reason not to tell.
            let when = match last.parse() {
                Ok(at) => from_when(at, tx.now),
                Err(_) => "an unknown time".into(),
            };
            let note = format!(
                "Nonlinear's database was put back from a backup, in which this claim was still \
                 open. The last thing in it is from {when}. What was done on the issue after \
                 that isn't here any more. Look at what is there before you go on."
            );
            // `ByHand` already runs inside `after_going_back`'s `Store::write` transaction,
            // which ran `catch_up` (skipping `end_quiet`) and set `tx.call`.
            (note, tx.call)
        }
    };
    let step_tx = Tx {
        call: step_call,
        ..*tx
    };
    settled.ended = end_all_after_going_back(&step_tx, &claim_note)?;
    crew::end_everybodys(&step_tx)?;
    if let Way::GoBack { to, current, .. } = &way {
        // Only `GoBack` knows who held claims or was in the crew in the replaced database.
        let carried = carry_over(&step_tx, current, *to)?;
        settled.ended += carried.ended;
        settled.untold = carried.untold;
    }
    chat_says::end_coming(&step_tx)?;
    // The program's conversation can go further than the backup. Keep the list of copies,
    // but never resume one of them.
    step_tx.conn.execute(
        "UPDATE chats SET their_id = NULL WHERE their_id IS NOT NULL",
        [],
    )?;
    // A pending second copy from the backup's day is not under way after this restore.
    Lacking::set_pending(&step_tx, None)?;
    ReadParts::forget(&step_tx)?;
    settled.left_folders = crate::accounts::leave_folders_alone(step_tx.conn)?;
    match &way {
        Way::GoBack { safe_word, .. } => {
            // Only `GoBack` has the replaced database's Keychain word to carry over into a
            // backup made before `safe.word` existed; by hand, `Store::safe_word` creates one
            // on demand.
            if word_in(step_tx.conn)?.is_none()
                && let Some(word) = safe_word
            {
                step_tx
                    .conn
                    .execute("INSERT INTO settings VALUES('safe.word', ?1)", [word])?;
            }
            // Before the swap we don't yet know the post-swap newest event or GitHub's clock
            // at exchange time (`note.github`). `-1` blocks pull moves until the first start's
            // `after_going_back` fills in both.
            step_tx.conn.execute(
                "INSERT OR REPLACE INTO settings VALUES('pulls.restore_event', -1)",
                [],
            )?;
            step_tx
                .conn
                .execute("DELETE FROM settings WHERE key = 'pulls.github'", [])?;
        }
        Way::ByHand { last } => {
            // `GoBack` raises its own notice (`WENT_BACK`) at the first start after the swap,
            // once the folder from before has its name. By hand, this start is the one that
            // tells the owner.
            let when = match last.parse() {
                Ok(at) => from_when(at, step_tx.now),
                Err(_) => "an unknown time".into(),
            };
            let folders = if settled.left_folders {
                " Nonlinear leaves the folders of removed accounts alone in \"Nonlinear \
                 Accounts\", where they may still have their sign-ins."
            } else {
                ""
            };
            let text = format!(
                "{} The last thing in it is from {when}. What was done after that isn't here. \
                 Every claim and every session that was open in it was ended, with a note on \
                 each issue that somebody had, and each agent gets a new key by itself. Whoever \
                 was retired after that is in the crew again, and what was removed from the \
                 trash for good after that is there again. Retire or remove them again if they \
                 should go. New issues go on from the last number in the backup. So an ID in a \
                 branch or a note from after the backup can mean another issue now.{folders}",
                PUT_BACK.what
            );
            raise(&step_tx, &PUT_BACK, &text)?;
            // This IS the first start after the restore, with no `.going-back` note carrying
            // GitHub's time. Setting `pulls.github = ''` blocks pre-restore merges until the
            // first dated look at GitHub records GitHub's clock (`pulls.rs`).
            step_tx.conn.execute(
                "INSERT OR REPLACE INTO settings VALUES('pulls.restore_event', ?1)",
                [newest_event(step_tx.conn)?],
            )?;
            step_tx.conn.execute(
                "INSERT OR REPLACE INTO settings VALUES('pulls.github', '')",
                [],
            )?;
        }
    }
    // Cleared last in the same transaction so `housekeeping` resumes `end_quiet` only after
    // every claim from the backup has been ended with its note.
    is_told_otherwise(&step_tx)?;
    Ok(settled)
}

/// Ends what was open in a database that was put back by hand, and tells the owner. Once: all
/// of it is one change, so a start that is cut off before does it at the next one.
pub(crate) fn settle(tx: &Tx) -> Result<(), CoreError> {
    let sql = "SELECT value FROM settings WHERE key = ?1";
    let last: Option<String> = tx
        .conn
        .query_row(sql, [SETTING], |row| row.get(0))
        .optional()?;
    let Some(last) = last else {
        return Ok(());
    };
    leave_that_day(tx, Way::ByHand { last })?;
    Ok(())
}

// ---- What the database had that is replaced ----

/// What Nonlinear can still read in the database that a backup takes the place of. What is
/// `None` can't be read.
#[derive(Debug, Default)]
pub(crate) struct Replaced {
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
const REMOVABLE: [TrashKind; 8] = [
    TrashKind::Issue,
    TrashKind::Comment,
    TrashKind::File,
    TrashKind::Project,
    TrashKind::Label,
    TrashKind::Fact,
    TrashKind::Team,
    TrashKind::Chat,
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
        Replaced {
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
            let raised = tx.conn.execute(
                "UPDATE sqlite_sequence SET seq = max(seq, ?2) WHERE name = ?1",
                params![table, last],
            )?;
            // SQLite makes the row only with the first number that a table gives out
            // (sqlite.org: autoinc.html).
            if raised == 0 {
                tx.conn.execute(
                    "INSERT INTO sqlite_sequence(name, seq)
                     SELECT name, ?2 FROM sqlite_schema
                     WHERE type = 'table' AND name = ?1
                       AND instr(upper(sql), 'AUTOINCREMENT') > 0",
                    params![table, last],
                )?;
            }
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
            "Nonlinear went back to this backup. New issues, comments and lines in the history \
             get numbers above those that were given out until then."
        } else {
            "Nonlinear went back to this backup. It couldn't read all the numbers that were \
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

/// From which number on a new team with this prefix files its issues: the first one, unless
/// there was such a team before Nonlinear went back to a backup that doesn't have it. For the
/// change that makes the team. What was kept goes.
pub(crate) fn first_number(tx: &Tx, prefix: &str) -> Result<i64, CoreError> {
    let mut missing = next_of_the_missing(tx.conn)?;
    let Some(next) = missing.remove(prefix) else {
        return Ok(1);
    };
    keep_next(tx, &missing)?;
    Ok(next)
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
    let mut words = String::new();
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
        words += " What you removed from the trash for good after the backup is there again.";
    }
    if numbers {
        words += " Nonlinear couldn't read all the numbers that were given out after the backup. \
                  So an ID in a branch, a pull request or a note from after the backup can mean \
                  another issue now. Look at the issue before you go by such an ID.";
    }
    words
}
