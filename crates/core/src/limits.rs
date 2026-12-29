//! How full the AI plans are, as their programs said it, and when one is used up if it goes
//! on like this.

use jiff::tz::TimeZone;
use nonlinear_wire::is_readable_line;
use rusqlite::{Connection, params};

use crate::days::day_of;
use crate::sizes::NAME;
use crate::{AiProgram, CoreError, KnownLimits, Limit, LimitView, Ms, Store};

const MINUTE: Ms = 60_000;
const HOUR: Ms = 60 * MINUTE;
const DAY: Ms = 24 * HOUR;

/// How long every reading is kept. After that the last one of each day stays.
const ALL_KEPT: Ms = 8 * DAY;

/// How far back the speed is taken from: the last hours, and nothing else. A whole day has long
/// pauses in it. Whatever is too slow to be seen in these few hours hardly runs out within a
/// week.
const LOOK_BACK: Ms = 3 * HOUR;
/// With less than this nobody can tell a speed: readings, the time between them, and how much
/// was used meanwhile, in percent. The programs say whole percents, so one more can be next to
/// nothing.
const READINGS: usize = 3;
const APART: Ms = 30 * MINUTE;
const GREW: f64 = 2.0;
/// A newest reading that is older than this says nothing about now.
const OLD: Ms = HOUR;
/// So much less used than before isn't a number that was rounded. The limit has begun again.
const FELL: f64 = 1.0;

/// What a program said once about one limit.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Reading {
    /// In percent.
    pub used: f64,
    /// When it begins again, if the program said so.
    pub full_again: Option<Ms>,
    pub at: Ms,
}

/// When a limit is used up, if it goes on being used as fast as in the last three hours. Nothing
/// if it begins again before that, if hardly anything of it was used in these hours, if it is
/// used up already, and whenever there is too little to tell. The readings are those of one
/// limit, in any order.
pub fn runs_out(readings: &[Reading], now: Ms) -> Option<Ms> {
    let known = |one: &&Reading| one.used.is_finite() && one.at <= now;
    let mut readings: Vec<&Reading> = readings.iter().filter(known).collect();
    readings.sort_by_key(|one| one.at);
    let last = *readings.last()?;
    let is_over = last.full_again.is_some_and(|again| again <= now);
    if now - last.at > OLD || last.used >= 100.0 || is_over {
        return None;
    }
    // Only since it began the last time.
    let began = readings
        .windows(2)
        .rposition(|two| began_again(two[0], two[1]))
        .map_or(0, |before| before + 1);
    let since = &readings[began..];
    let from = since.partition_point(|one| one.at < last.at - LOOK_BACK);
    let seen = &since[from..];
    let first = *seen.first()?;
    let (grew, took) = (last.used - first.used, last.at - first.at);
    if seen.len() < READINGS || took < APART || grew < GREW {
        return None;
    }
    #[allow(clippy::cast_precision_loss, clippy::cast_possible_truncation)]
    let left = ((100.0 - last.used) / grew * took as f64) as Ms;
    // By the last reading it can be over already. Nobody has said so yet.
    let at = last.at.saturating_add(left).max(now + MINUTE);
    last.full_again.is_none_or(|again| at < again).then_some(at)
}

fn began_again(before: &Reading, after: &Reading) -> bool {
    after.used < before.used - FELL || before.full_again.is_some_and(|again| again <= after.at)
}

impl Store {
    /// Keeps what an account's program has just said about its limits. `account` is the number
    /// of an account that Nonlinear knows, or nothing for the program's usual sign-in.
    pub fn save_limits(
        &self,
        program: AiProgram,
        account: Option<i64>,
        limits: &[Limit],
    ) -> Result<(), CoreError> {
        self.save_limits_in(&TimeZone::system(), program, account, limits)
    }

    /// The same by the days of another time zone: of old readings one of each day stays.
    pub fn save_limits_in(
        &self,
        zone: &TimeZone,
        program: AiProgram,
        account: Option<i64>,
        limits: &[Limit],
    ) -> Result<(), CoreError> {
        for limit in limits {
            fits(limit)?;
        }
        if limits.is_empty() {
            return Ok(());
        }
        let account = key(program, account);
        // A reading, so it has no event.
        self.without_history(|tx| {
            let mut save = tx.conn.prepare(
                "INSERT INTO limit_readings(account, name, used, window_minutes, full_again, at)
                 VALUES(?1, ?2, ?3, ?4, ?5, ?6)
                 ON CONFLICT DO UPDATE SET used = excluded.used,
                     window_minutes = excluded.window_minutes, full_again = excluded.full_again",
            )?;
            for limit in limits {
                let Limit {
                    name,
                    used,
                    window,
                    full_again,
                } = limit;
                save.execute(params![account, name, used, window, full_again, tx.now])?;
            }
            thin_out(tx.conn, &account, tx.now - ALL_KEPT, zone)
        })
    }

    /// What an account's program said last up to now. The clock may have run ahead.
    pub fn known_limits(
        &self,
        program: AiProgram,
        account: Option<i64>,
    ) -> Result<Option<KnownLimits>, CoreError> {
        let (account, now) = (key(program, account), self.now());
        self.read(|conn| {
            let sql = "SELECT max(at) FROM limit_readings WHERE account = ?1 AND at <= ?2";
            let Some(at) =
                conn.query_row(sql, params![account, now], |r| r.get::<_, Option<Ms>>(0))?
            else {
                return Ok(None);
            };
            let mut names = conn.prepare(
                "SELECT name FROM limit_readings WHERE account = ?1 AND at = ?2 ORDER BY name",
            )?;
            let names: Vec<String> = names
                .query_map(params![account, at], |r| r.get(0))?
                .collect::<Result<_, _>>()?;
            let mut limits = Vec::new();
            for name in names {
                let readings = readings(conn, &account, &name, at)?;
                let newest = readings.last();
                limits.extend(newest.map(|one| LimitView {
                    name,
                    used: one.used,
                    full_again: one.full_again,
                    runs_out: runs_out(&readings, now),
                }));
            }
            Ok(Some(KnownLimits { at, limits }))
        })
    }
}

/// How an account is called in the tables of readings: `claude`, or `claude/7`.
pub(crate) fn key(program: AiProgram, account: Option<i64>) -> String {
    match account {
        None => program.word().into(),
        Some(account) => format!("{}/{account}", program.word()),
    }
}

/// The number of an account that is called like that. None for a program's usual sign-in.
pub(crate) fn number_in(key: &str) -> Option<i64> {
    key.split_once('/')?.1.parse().ok()
}

/// Refuses what is no limit. It doesn't say what it got: that came from a program, and could
/// have anything in it.
fn fits(limit: &Limit) -> Result<(), CoreError> {
    let name = &limit.name;
    let named = !name.trim().is_empty()
        && name.chars().count() <= NAME
        && !name.contains('@')
        && is_readable_line(name);
    if named && limit.used.is_finite() && limit.used >= 0.0 {
        return Ok(());
    }
    Err(CoreError::Invalid(
        "What the program said about its limits has a form that Nonlinear doesn't know, so \
         nothing was kept."
            .into(),
    ))
}

fn readings(
    conn: &Connection,
    account: &str,
    name: &str,
    at: Ms,
) -> Result<Vec<Reading>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT used, full_again, at FROM limit_readings
         WHERE account = ?1 AND name = ?2 AND at BETWEEN ?3 AND ?4 ORDER BY at",
    )?;
    let readings = statement
        .query_map(params![account, name, at - LOOK_BACK, at], |r| {
            Ok(Reading {
                used: r.get(0)?,
                full_again: r.get(1)?,
                at: r.get(2)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(readings)
}

/// Of each limit only the last reading of a day stays, of those from before then.
fn thin_out(
    conn: &Connection,
    account: &str,
    before: Ms,
    zone: &TimeZone,
) -> Result<(), CoreError> {
    // With whatever can be on the same day as one of those.
    let mut readings = conn.prepare(
        "SELECT name, at, lead(at) OVER (PARTITION BY name ORDER BY at) FROM limit_readings
         WHERE account = ?1 AND at < ?2",
    )?;
    let readings: Vec<(String, Ms, Option<Ms>)> = readings
        .query_map(params![account, before + 2 * DAY], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?))
        })?
        .collect::<Result<_, _>>()?;
    let mut forget =
        conn.prepare("DELETE FROM limit_readings WHERE account = ?1 AND name = ?2 AND at = ?3")?;
    for (name, at, next) in readings {
        let has_a_later_one = next.is_some_and(|next| day_of(next, zone) == day_of(at, zone));
        if at < before && has_a_later_one {
            forget.execute(params![account, name, at])?;
        }
    }
    Ok(())
}
