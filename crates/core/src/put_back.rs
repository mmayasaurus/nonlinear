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

use crate::backup_notices::{About, raise};
use crate::claims::end_all_after_going_back;
use crate::cut_off::from_when;
use crate::store::newest_event;
use crate::trash::table;
use crate::{Actor, CoreError, Ms, TrashKind, Tx, crew};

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
    tx.commit()
}

/// The database that Nonlinear itself goes back to isn't told of like one that was put back by
/// hand. It has a notice of its own, which knows more.
pub(crate) fn is_told_otherwise(tx: &Tx) -> Result<(), CoreError> {
    tx.conn
        .execute("DELETE FROM settings WHERE key = ?1", [SETTING])?;
    Ok(())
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
    // Only the time would be missing, and that is no reason not to tell.
    let when = match last.parse() {
        Ok(at) => from_when(at, tx.now),
        Err(_) => "an unknown time".into(),
    };
    end_all_after_going_back(
        tx,
        &format!(
            "Nonlinear's database was put back from a backup, in which this claim was still \
             open. The last thing in it is from {when}. What was done on the issue after that \
             isn't here any more. Look at what is there before you go on."
        ),
    )?;
    crew::end_everybodys(tx)?;
    let text = format!(
        "{} The last thing in it is from {when}. What was done after that isn't here. Every \
         claim and every session that was open in it was ended, with a note on each issue that \
         somebody had, and each agent gets a new key by itself. Whoever was retired after that \
         is in the crew again, and what was removed from the trash for good after that is there \
         again. Retire or remove them again if they should go. New issues go on from the last \
         number in the backup. So an ID in a branch or a note from after the backup can mean \
         another issue now.",
        PUT_BACK.what
    );
    raise(tx, &PUT_BACK, &text)?;
    is_told_otherwise(tx)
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
