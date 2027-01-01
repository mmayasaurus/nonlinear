//! What the AI programs read and wrote, counted from their own session files. The server reads
//! those; here is what is kept of them, which is numbers only.
//!
//! The same answer of a model stands in the files several times: once for each part of it, and
//! again in every session that was copied from another one. So each answer goes by the name that
//! the program gave it, of which only a hash is kept, and counts once. If it grew since it was
//! seen the last time, what came to it is added. How far a file was read is saved together with
//! what was counted in it, so nothing counts twice if that is cut off in the middle.
//!
//! These names would pile up. Once every file in a folder has been read, all answers from more
//! than a week before are settled, and their names go. Whatever is that old and isn't known is
//! a copy, if its run was counted on that day. If not, a file came back that was away, and
//! nobody can tell any more whether what stands in it was counted. Then it isn't, and the day
//! is one whose sum isn't known.
//!
//! Each account can have a folder of its own, and a conversation can be copied from one into
//! another. An answer is for the account in whose folder it was read first. In a folder that is
//! read for the first time everything counts, however old it is, but not what another folder has
//! of the same run and day already.

use std::collections::{HashMap, HashSet};

use jiff::civil::Date;
use jiff::tz::TimeZone;
use rusqlite::{Connection, OptionalExtension, Row, params};
use serde_json::json;

use crate::days::day_of;
use crate::prices::{is_a_rate, joined};
use crate::{Actor, AiProgram, CoreError, Ctx, Ms, Store, Thinks, Tx, limits};

/// The setting that says whether tokens are counted. Off until the owner turns it on.
const COUNTING: &str = "count_tokens";

const DAY: Ms = 24 * 60 * 60_000;
/// How old an answer is that can't turn up for the first time any more.
const SETTLES: Ms = 7 * DAY;
/// For how long the programs keep their files at least, if nobody has changed that. Claude Code
/// takes them away after 30 days (code.claude.com/docs/en/claude-directory).
const KEPT: Ms = 28 * DAY;

/// The most tokens that one answer can have of each kind. More is no answer of today's models.
pub const MOST_IN_ONE: i64 = 1_000_000_000;
/// How long the name of a run and of a model can be.
const RUN: usize = 100;
const MODEL: usize = 100;

/// One answer of a model.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Answer {
    /// Made from the name that the program gave it. The same one is the same answer.
    pub id: i64,
    /// The program's own name of the run that it belongs to.
    pub run: String,
    pub at: Ms,
    /// As the program writes it, if it can be shown.
    pub model: Option<String>,
    /// What its price goes by beside that, as `rate_of` writes it.
    pub rate: String,
    pub used: Used,
}

/// How many tokens. None of them stands in two of these, but for `cache_write_long`.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Used {
    /// What was new, apart from what is in `cache_write`.
    pub input: i64,
    pub output: i64,
    /// Text kept from a moment before.
    pub cache_read: i64,
    /// What was new and is kept for the next time.
    pub cache_write: i64,
    /// How much of `cache_write` is kept for an hour. That has another price.
    pub cache_write_long: i64,
}

/// How far a file was read.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Mark {
    /// In bytes, behind the end of a line.
    pub read_to: i64,
    /// Stands for the last bytes before that. If they are others, it is another file.
    pub tail: i64,
    /// When the file was changed the last time, as it was when all of it was read. In nanoseconds.
    pub changed_at: i64,
    /// What the lines after that go by. Whoever reads the files writes it, and only names of
    /// runs and models, words that a price goes by, and numbers may be in it.
    pub state: String,
    /// It, or the rest of it, couldn't be read. What is missing is from before this moment, and
    /// after `changed_at`.
    pub unread_to: Option<Ms>,
    /// Why the reader skips it. Only the reader's own words, never a path.
    pub skipped: Option<String>,
}

/// A folder in which an AI program keeps its session files.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TokenFolder {
    pub program: AiProgram,
    /// The number of the account whose folder it is, or nothing for the program's usual sign-in.
    pub account: Option<i64>,
    /// Stands for the folder: a hash of its path.
    pub key: String,
}

/// What was read in one file, all of it or a part.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct FilePart {
    /// What stands for the file: which of the program's folders it is in, and a hash of its place
    /// there.
    pub file: String,
    /// How far that goes.
    pub mark: Mark,
    pub answers: Vec<Answer>,
    /// How hard the run thought, each time that the file says it.
    pub thinks: Vec<Thinks>,
    /// The lines that have a form that isn't known. A hash stands for each, so that it is said
    /// once, in whatever file it is found.
    pub odd: Vec<i64>,
}

impl Used {
    pub(crate) fn all(self) -> [i64; 5] {
        [
            self.input,
            self.output,
            self.cache_read,
            self.cache_write,
            self.cache_write_long,
        ]
    }

    /// The larger one of each. Later lines of an answer have as much or more.
    fn most(self, other: Used) -> Used {
        Used {
            input: self.input.max(other.input),
            output: self.output.max(other.output),
            cache_read: self.cache_read.max(other.cache_read),
            cache_write: self.cache_write.max(other.cache_write),
            cache_write_long: self.cache_write_long.max(other.cache_write_long),
        }
    }

    fn without(self, other: Used) -> Used {
        Used {
            input: self.input - other.input,
            output: self.output - other.output,
            cache_read: self.cache_read - other.cache_read,
            cache_write: self.cache_write - other.cache_write,
            cache_write_long: self.cache_write_long - other.cache_write_long,
        }
    }
}

impl Store {
    /// Turns counting on or off. Owner only. What was counted stays.
    pub fn count_tokens(&self, ctx: &Ctx, on: bool) -> Result<(), CoreError> {
        // Checked here because a repeated request never reaches the change.
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can say whether tokens are counted.".into(),
            ));
        }
        self.write(ctx, "count_tokens", &on, |tx| {
            let was = is_counting(tx.conn)?;
            if was == on {
                return Ok(());
            }
            tx.conn.execute(
                "INSERT INTO settings(key, value) VALUES(?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![COUNTING, on.to_string()],
            )?;
            tx.event(
                "tokens.count",
                None,
                json!({ "on": was }),
                json!({ "on": on }),
            )
        })
    }

    /// Whether the owner has turned it on.
    pub fn counts_tokens(&self) -> Result<bool, CoreError> {
        self.read(is_counting)
    }

    /// How far each file in a folder was read. `folder` stands for it: a hash of its path.
    pub fn token_marks(&self, folder: &str) -> Result<HashMap<String, Mark>, CoreError> {
        self.read(|conn| {
            let mut statement = conn.prepare(
                "SELECT file, read_to, tail, changed_at, state, unread_to, skipped
                 FROM token_files JOIN token_folders ON token_folders.id = folder_id
                 WHERE key = ?1",
            )?;
            let files = statement
                .query_map([folder], |r| {
                    let mark = Mark {
                        read_to: r.get(1)?,
                        tail: r.get(2)?,
                        changed_at: r.get(3)?,
                        state: r.get(4)?,
                        unread_to: r.get(5)?,
                        skipped: r.get(6)?,
                    };
                    Ok((r.get(0)?, mark))
                })?
                .collect::<Result<_, _>>()?;
            Ok(files)
        })
    }

    /// Counts what stands in these parts of files, and notes how far each goes: all of it or
    /// nothing. Gives back the answers that came too late to be counted, also those that are
    /// taken for copies of counted ones.
    /// Refused if the owner doesn't want it counted, also if they have only just said so.
    /// `zone` says which day each answer is on.
    pub fn save_tokens(
        &self,
        folder: &TokenFolder,
        parts: &[FilePart],
        zone: &TimeZone,
    ) -> Result<HashSet<i64>, CoreError> {
        for answer in parts.iter().flat_map(|part| &part.answers) {
            fits(answer)?;
        }
        // Readings, so they have no event.
        self.without_history(|tx| {
            wanted(tx.conn)?;
            let folder = KnownFolder::of(tx, folder)?;
            let mut too_old = HashSet::new();
            for answer in parts.iter().flat_map(|part| &part.answers) {
                if let Some(day) = day_of(answer.at, zone)
                    && !add(tx.conn, &folder, answer, day)?
                {
                    too_old.insert(answer.id);
                }
            }
            for thinks in parts.iter().flat_map(|part| &part.thinks) {
                thinks.note(tx.conn)?;
            }
            let mut odd = tx.conn.prepare(
                "INSERT INTO token_odd(id, folder_id) VALUES(?1, ?2) ON CONFLICT DO NOTHING",
            )?;
            for line in parts.iter().flat_map(|part| &part.odd) {
                odd.execute([*line, folder.id])?;
            }
            let mut save = tx.conn.prepare(
                "INSERT INTO token_files(folder_id, file, read_to, tail, changed_at, state,
                     unread_to, skipped)
                 VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
                 ON CONFLICT DO UPDATE SET read_to = excluded.read_to, tail = excluded.tail,
                     changed_at = excluded.changed_at, state = excluded.state,
                     unread_to = excluded.unread_to, skipped = excluded.skipped",
            )?;
            for FilePart { file, mark, .. } in parts {
                save.execute(params![
                    folder.id,
                    file,
                    mark.read_to,
                    mark.tail,
                    mark.changed_at,
                    mark.state,
                    mark.unread_to,
                    mark.skipped
                ])?;
            }
            Ok(too_old)
        })
    }

    /// Notes that everything in a folder has been read that was there at `began`. `files` are
    /// all that are there: what is known of others goes, and what was counted in them stays.
    ///
    /// `settles`: every file that can be read at all was. If not, nothing settles, because the
    /// missing one may have old answers in it that nobody has seen.
    pub fn tokens_are_read(
        &self,
        folder: &TokenFolder,
        files: &[String],
        began: Ms,
        settles: bool,
        zone: &TimeZone,
    ) -> Result<(), CoreError> {
        let files = serde_json::to_string(files)?;
        self.without_history(|tx| {
            wanted(tx.conn)?;
            let KnownFolder {
                id: folder,
                settled,
                ..
            } = KnownFolder::of(tx, folder)?;
            tx.conn.execute(
                "DELETE FROM token_files
                 WHERE folder_id = ?1 AND file NOT IN (SELECT value FROM json_each(?2))",
                params![folder, files],
            )?;
            let (before, sure_from): (Option<Ms>, Option<String>) = tx.conn.query_row(
                "SELECT read_at, sure_from FROM token_folders WHERE id = ?1",
                [folder],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )?;
            // After a long time without a look, files may have come and gone.
            let missed = before.is_none_or(|before| began - before > KEPT);
            let sure_from = match missed {
                true => day_of(began - KEPT, zone).map(|day| day.to_string()),
                false => sure_from,
            };
            let settled = match settles {
                // The names from before the previous limit are gone.
                true => settled.max(Some(began - SETTLES)),
                false => settled,
            };
            tx.conn.execute(
                "UPDATE token_folders SET read_at = ?1, sure_from = ?2, settled = ?3, is_away = 0
                 WHERE id = ?4",
                params![began, sure_from, settled, folder],
            )?;
            tx.conn.execute(
                "DELETE FROM token_answers WHERE folder_id = ?1 AND at < ?2",
                params![folder, settled],
            )?;
            Ok(())
        })
    }

    /// Notes that a folder isn't there, or a part of it, and may come back: it is on a disk that
    /// isn't connected. Nobody knows of any day since it was read the last time. What was counted
    /// stays, and how far its files were read.
    pub fn tokens_are_away(&self, folder: &TokenFolder) -> Result<(), CoreError> {
        self.without_history(|tx| {
            wanted(tx.conn)?;
            let folder = KnownFolder::of(tx, folder)?;
            let sql = "UPDATE token_folders SET is_away = 1 WHERE id = ?1";
            tx.conn.execute(sql, [folder.id])?;
            Ok(())
        })
    }

    /// Notes that these are the folders of all accounts. Whichever else is known was that of an
    /// account that has been removed, or that has another folder now. Nobody looks into it any
    /// more, so the days from now on don't wait for it. What was counted stays. If somebody reads
    /// it again later, it is one of them again.
    pub fn tokens_are_only_in(&self, folders: &[&TokenFolder]) -> Result<(), CoreError> {
        let keys: Vec<&str> = folders.iter().map(|folder| &*folder.key).collect();
        let keys = serde_json::to_string(&keys)?;
        self.without_history(|tx| {
            wanted(tx.conn)?;
            let sql = "UPDATE token_folders SET left_at = ?1
                       WHERE left_at IS NULL AND key NOT IN (SELECT value FROM json_each(?2))";
            tx.conn.execute(sql, params![tx.now, keys])?;
            Ok(())
        })
    }
}

pub(crate) fn is_counting(conn: &Connection) -> Result<bool, CoreError> {
    let sql = "SELECT value FROM settings WHERE key = ?1";
    let value: Option<String> = conn.query_row(sql, [COUNTING], |r| r.get(0)).optional()?;
    Ok(value.as_deref() == Some("true"))
}

fn wanted(conn: &Connection) -> Result<(), CoreError> {
    if is_counting(conn)? {
        return Ok(());
    }
    Err(CoreError::Forbidden(
        "Counting tokens is off, so nothing was counted. The owner can turn it on.".into(),
    ))
}

/// Refuses what is no answer. It doesn't say what it got, which came from a file with a
/// conversation in it.
fn fits(answer: &Answer) -> Result<(), CoreError> {
    let used = answer.used.all();
    let counts = used.iter().all(|one| (0..=MOST_IN_ONE).contains(one))
        && answer.used.cache_write_long <= answer.used.cache_write;
    let model = answer.model.as_deref().is_none_or(is_a_models_name);
    if counts && model && is_a_rate(&answer.rate) && is_a_runs_name(&answer.run) {
        return Ok(());
    }
    Err(CoreError::Invalid(
        "What was read in a session file isn't the count of an answer, so nothing was kept.".into(),
    ))
}

/// Whether this can be the name that a program gives a run. No sentence can.
pub fn is_a_runs_name(name: &str) -> bool {
    let plain = |b: u8| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_');
    !name.is_empty() && name.len() <= RUN && name.bytes().all(plain)
}

/// Whether this can be the name of a model that may be kept and shown. A path isn't, because
/// it has the names of folders in it, nor an address, nor what has an account's number in it.
/// One word may stand before the name, such as that of the maker.
pub fn is_a_models_name(name: &str) -> bool {
    let plain = |b: u8| b.is_ascii_alphanumeric() || b"-_.:/@+[]".contains(&b);
    // `model@20251101` is one. In an address there is a name behind it.
    let version = |behind: &str| behind.bytes().all(|b| b.is_ascii_digit());
    let long_number = |part: &str| part.len() >= 12 && part.bytes().all(|b| b.is_ascii_digit());
    name.len() <= MODEL
        && name.starts_with(|c: char| c.is_ascii_alphanumeric())
        && name.bytes().all(plain)
        && name
            .split_once('@')
            .is_none_or(|(_, behind)| version(behind))
        && !name.contains(":/")
        && !name.ends_with('/')
        && name.matches('/').count() <= 1
        && !name
            .split([':', '/'])
            .any(|part| long_number(part) || part == "Users")
}

/// A folder as it is known, for what is counted in it.
struct KnownFolder {
    id: i64,
    program: AiProgram,
    /// As it is written in the tables.
    account: String,
    /// Up to when everything in it is settled.
    settled: Option<Ms>,
    /// The same of whichever other folder of the program is the furthest.
    others_settled: Option<Ms>,
}

impl KnownFolder {
    /// The folder gets a number if it has none yet.
    fn of(tx: &Tx, folder: &TokenFolder) -> Result<KnownFolder, CoreError> {
        let TokenFolder {
            program,
            account,
            key,
        } = folder;
        let (program, account) = (*program, limits::key(*program, *account));
        // Setting the clock back doesn't bring old names back. Keep the limit up to
        // this moment, but let new answers in, even in folders read again later.
        tx.conn.execute(
            "UPDATE token_folders SET settled = ?1 WHERE settled > ?1",
            [tx.now],
        )?;
        tx.conn.execute(
            "INSERT INTO token_folders(program, account, key) VALUES(?1, ?2, ?3)
             ON CONFLICT(key) DO UPDATE SET account = excluded.account, left_at = NULL",
            [program.word(), &account, key],
        )?;
        let sql = "SELECT id, settled, (SELECT max(settled) FROM token_folders
                       WHERE program = one.program AND id <> one.id)
                   FROM token_folders one WHERE key = ?1";
        let known = |r: &Row| {
            Ok(KnownFolder {
                id: r.get(0)?,
                program,
                account: account.clone(),
                settled: r.get(1)?,
                others_settled: r.get(2)?,
            })
        };
        Ok(tx.conn.query_row(sql, [key], known)?)
    }

    /// Whether an answer that isn't known is left out, because the names of its time are gone and
    /// it can be counted already.
    ///
    /// If something of its run was counted on that day, it is taken for a copy. If not, and this
    /// folder was read through before, nobody can tell, and it is noted that the sum of the day
    /// isn't known. If this folder is new, only another one can have it.
    fn leaves_out(&self, conn: &Connection, answer: &Answer, day: Date) -> Result<bool, CoreError> {
        let day = day.to_string();
        let was_counted = |not_in: i64| {
            let sql = "SELECT EXISTS(SELECT 1 FROM token_days
                       WHERE program = ?1 AND run = ?2 AND day = ?3 AND folder_id <> ?4)";
            let of = params![self.program.word(), answer.run, day, not_in];
            let mut counted = conn.prepare_cached(sql)?;
            Ok::<bool, CoreError>(counted.query_row(of, |r| r.get(0))?)
        };
        let is_before = |settled: Option<Ms>| settled.is_some_and(|at| answer.at < at);
        if is_before(self.settled) {
            if !was_counted(0)? {
                conn.prepare_cached(
                    "INSERT INTO token_gaps(day) VALUES(?1) ON CONFLICT DO NOTHING",
                )?
                .execute([&day])?;
            }
            return Ok(true);
        }
        Ok(is_before(self.others_settled) && was_counted(self.id)?)
    }
}

/// Counts an answer, or what came to it since it was counted. Gives back whether it is counted
/// now for sure.
fn add(
    conn: &Connection,
    folder: &KnownFolder,
    answer: &Answer,
    day: Date,
) -> Result<bool, CoreError> {
    let known = conn
        .prepare_cached(
            "SELECT counted_in, input, output, cache_read, cache_write, cache_write_long, at
             FROM token_answers WHERE id = ?1",
        )?
        .query_row([answer.id], |r| {
            let used = Used {
                input: r.get(1)?,
                output: r.get(2)?,
                cache_read: r.get(3)?,
                cache_write: r.get(4)?,
                cache_write_long: r.get(5)?,
            };
            Ok((r.get::<_, i64>(0)?, used, r.get::<_, Ms>(6)?))
        })
        .optional()?;
    let (was_in, had, at) = match known {
        Some(known) => known,
        None if folder.leaves_out(conn, answer, day)? => return Ok(false),
        None => (
            row_for(conn, folder, answer, day)?,
            Used::default(),
            answer.at,
        ),
    };
    let used = had.most(answer.used);
    let counted_in = match known {
        Some(_) => with_its_rate(conn, was_in, had, answer, used, at)?,
        None => was_in,
    };
    if known.is_some() && used == had && counted_in == was_in {
        return Ok(true);
    }
    let [input, output, cache_read, cache_write, cache_write_long] = used.all();
    conn.prepare_cached(
        "INSERT INTO token_answers(id, folder_id, at, counted_in, input, output, cache_read,
             cache_write, cache_write_long)
         VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
         ON CONFLICT(id) DO UPDATE SET counted_in = excluded.counted_in,
             input = excluded.input, output = excluded.output,
             cache_read = excluded.cache_read, cache_write = excluded.cache_write,
             cache_write_long = excluded.cache_write_long",
    )?
    .execute(params![
        answer.id,
        folder.id,
        answer.at,
        counted_in,
        input,
        output,
        cache_read,
        cache_write,
        cache_write_long
    ])?;
    if counted_in == was_in {
        count(conn, was_in, used.without(had))?;
    } else {
        count(conn, was_in, Used::default().without(had))?;
        count(conn, counted_in, used)?;
    }
    Ok(true)
}

/// Adds this to what a row counts.
fn count(conn: &Connection, row: i64, more: Used) -> rusqlite::Result<()> {
    let [input, output, cache_read, cache_write, cache_write_long] = more.all();
    conn.prepare_cached(
        "UPDATE token_days SET input = input + ?1, output = output + ?2,
             cache_read = cache_read + ?3, cache_write = cache_write + ?4,
             cache_write_long = cache_write_long + ?5
         WHERE id = ?6",
    )?
    .execute(params![
        input,
        output,
        cache_read,
        cache_write,
        cache_write_long,
        row
    ])?;
    Ok(())
}

/// The first line might not name the model. Its time still decides the price.
fn timed_rate(model: &str, at: Ms, mut rate: String) -> String {
    if matches!(model, "deepseek-flash" | "deepseek-v4-pro") {
        let hour = at.div_euclid(3_600_000);
        let weekend = (hour.div_euclid(24) + 3).rem_euclid(7) >= 5;
        let peak = if weekend || !matches!(hour.rem_euclid(24), 1..=3 | 6..=9) {
            false
        } else {
            // China's published holiday calendars. Don't guess a weekday price in later years.
            let Some(date) = day_of(at, &TimeZone::UTC) else {
                return rate;
            };
            let md = (date.month(), date.day());
            match date.year() {
                2026 => !matches!(
                    md,
                    (1, 1..=3)
                        | (2, 15..=23)
                        | (4, 4..=6)
                        | (5, 1..=5)
                        | (6, 19..=21)
                        | (9, 25..=27)
                        | (10, 1..=7)
                ),
                2027 => !matches!(
                    md,
                    (1, 1..=3)
                        | (2, 5..=13)
                        | (4, 3..=5)
                        | (5, 1..=5)
                        | (6, 9)
                        | (9, 15)
                        | (10, 1..=7)
                ),
                _ => return rate,
            }
        };
        if !rate.is_empty() {
            rate.push(' ');
        }
        rate.push_str(if peak { "peak" } else { "off-peak" });
    }
    rate
}

/// The row that an answer belongs in which was counted in this one: the same with the rate that
/// comes of what was known and what this line says, and with the model if only this line has it. `had` is what was counted, and `used` what
/// it comes to now.
fn with_its_rate(
    conn: &Connection,
    row: i64,
    had: Used,
    line: &Answer,
    used: Used,
    at: Ms,
) -> Result<i64, CoreError> {
    let (was, named): (String, String) = conn
        .prepare_cached("SELECT rate, model FROM token_days WHERE id = ?1")?
        .query_row([row], |r| Ok((r.get(0)?, r.get(1)?)))?;
    let rate = joined((&was, &had), (&line.rate, &line.used), &used);
    let model = match &line.model {
        Some(model) if named.is_empty() => model,
        _ => &named,
    };
    let rate = if named.is_empty() && !model.is_empty() {
        timed_rate(model, at, rate)
    } else {
        rate
    };
    if was == rate && named == *model {
        return Ok(row);
    }
    Ok(row_at_rate(conn, row, model, &rate)?)
}

fn row_at_rate(conn: &Connection, row: i64, model: &str, rate: &str) -> rusqlite::Result<i64> {
    conn.prepare_cached(
        "INSERT INTO token_days(program, run, day, account, folder_id, model, crew_id, issue_id,
             rate, input, output, cache_read, cache_write, cache_write_long)
         SELECT program, run, day, account, folder_id, ?3, crew_id, issue_id, ?2, 0, 0, 0, 0, 0
         FROM token_days WHERE id = ?1 ON CONFLICT DO NOTHING",
    )?
    .execute(params![row, rate, model])?;
    let sql = "SELECT its.id FROM token_days was JOIN token_days its
                   USING(program, run, day, account, folder_id, crew_id, issue_id)
               WHERE was.id = ?1 AND its.rate = ?2 AND its.model = ?3";
    conn.prepare_cached(sql)?
        .query_row(params![row, rate, model], |r| r.get(0))
}

/// The row that an answer counts in: that of its run, its day, its account and folder, its
/// model, its rate, and whoever had which issue at that moment.
fn row_for(
    conn: &Connection,
    folder: &KnownFolder,
    answer: &Answer,
    day: Date,
) -> Result<i64, CoreError> {
    let (crew, issue) = whose(conn, &answer.run, answer.at)?;
    let rate = timed_rate(
        answer.model.as_deref().unwrap_or_default(),
        answer.at,
        answer.rate.clone(),
    );
    let row = params![
        folder.program.word(),
        answer.run,
        day.to_string(),
        folder.account,
        folder.id,
        answer.model.as_deref().unwrap_or_default(),
        crew,
        issue,
        rate
    ];
    conn.prepare_cached(
        "INSERT INTO token_days(program, run, day, account, folder_id, model, crew_id, issue_id,
             rate, input, output, cache_read, cache_write, cache_write_long)
         VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 0, 0, 0, 0, 0) ON CONFLICT DO NOTHING",
    )?
    .execute(row)?;
    let sql = "SELECT id FROM token_days WHERE program = ?1 AND run = ?2 AND day = ?3
                   AND account = ?4 AND folder_id = ?5 AND model = ?6 AND crew_id = ?7
                   AND issue_id = ?8 AND rate = ?9";
    Ok(conn.prepare_cached(sql)?.query_row(row, |r| r.get(0))?)
}

/// Whose run this was at a moment, and which issue they had, or 0 for each that nobody knows.
/// With several issues at once it is the one that they took last.
fn whose(conn: &Connection, run: &str, at: Ms) -> Result<(i64, i64), CoreError> {
    let claimed = conn
        .prepare_cached(
            "SELECT claims.crew_id, issue_id FROM session_runs
             JOIN claims ON claims.session_id = session_runs.session_id
             WHERE run = ?1 AND started_at <= ?2 AND (ended_at IS NULL OR ended_at > ?2)
             ORDER BY claims.id DESC LIMIT 1",
        )?
        .query_row(params![run, at], |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()?;
    if let Some(claimed) = claimed {
        return Ok(claimed);
    }
    // The session that had begun by then, or else the first one: whoever signs on has read
    // something before that.
    let crew = conn
        .prepare_cached(
            "SELECT crew_id FROM session_runs JOIN sessions ON sessions.id = session_id
             WHERE run = ?1
             ORDER BY started_at > ?2, abs(started_at - ?2) LIMIT 1",
        )?
        .query_row(params![run, at], |r| r.get(0))
        .optional()?;
    Ok((crew.unwrap_or(0), 0))
}

/// An older total may contain questions on both sides of a new price boundary.
/// Split only answers for which the original counts are still available.
pub(crate) fn new_rates(tx: &rusqlite::Transaction) -> rusqlite_migration::HookResult {
    let mut statement = tx.prepare(
        "SELECT a.id,a.at,a.counted_in,d.model,d.rate,a.input,a.output,a.cache_read,a.cache_write,a.cache_write_long
         FROM token_answers a JOIN token_days d ON d.id=a.counted_in
         WHERE a.input+a.cache_read+a.cache_write BETWEEN 32001 AND 100000
            OR a.input+a.cache_read+a.cache_write=200000 OR d.model IN ('deepseek-flash','deepseek-v4-pro')")?;
    let mut rows = statement.query([])?;
    while let Some(row) = rows.next()? {
        let id: i64 = row.get(0)?;
        let at = row.get(1)?;
        let old = row.get(2)?;
        let model: String = row.get(3)?;
        let rate: String = row.get(4)?;
        let used = Used {
            input: row.get(5)?,
            output: row.get(6)?,
            cache_read: row.get(7)?,
            cache_write: row.get(8)?,
            cache_write_long: row.get(9)?,
        };
        let updated = crate::prices::new_marks(&rate, &used);
        let updated = if updated.contains("off-peak") {
            updated
        } else {
            timed_rate(&model, at, updated)
        };
        if updated == rate {
            continue;
        }
        let new = row_at_rate(tx, old, &model, &updated)?;
        count(tx, old, Used::default().without(used))?;
        count(tx, new, used)?;
        tx.execute(
            "UPDATE token_answers SET counted_in=?1 WHERE id=?2",
            params![new, id],
        )?;
    }
    // A day can have both retained and expired answers. Move only the remainder,
    // so another reading of a retained answer still finds its original counts.
    let mut archived = tx.prepare(
        "SELECT d.id,d.model,d.rate,
                d.input-coalesce(sum(a.input),0), d.output-coalesce(sum(a.output),0),
                d.cache_read-coalesce(sum(a.cache_read),0),
                d.cache_write-coalesce(sum(a.cache_write),0),
                d.cache_write_long-coalesce(sum(a.cache_write_long),0)
         FROM token_days d LEFT JOIN token_answers a ON a.counted_in=d.id
         WHERE d.input+d.cache_read+d.cache_write>32000 GROUP BY d.id",
    )?;
    let mut rows = archived.query([])?;
    let mut moves = Vec::new();
    while let Some(row) = rows.next()? {
        let old = row.get(0)?;
        let model: String = row.get(1)?;
        let rate: String = row.get(2)?;
        let used = Used {
            input: row.get(3)?,
            output: row.get(4)?,
            cache_read: row.get(5)?,
            cache_write: row.get(6)?,
            cache_write_long: row.get(7)?,
        };
        if let Some(updated) = crate::prices::archived_rate(&model, &rate, &used) {
            moves.push((old, model, updated, used));
        }
    }
    for (old, model, updated, used) in moves {
        let new = row_at_rate(tx, old, &model, &updated)?;
        count(tx, old, Used::default().without(used))?;
        count(tx, new, used)?;
    }
    Ok(())
}
