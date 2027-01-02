//! How full the AI plans are, as their programs said it, and when one is used up if it goes
//! on like this.

use jiff::tz::TimeZone;
use nonlinear_wire::{USAGE_LOOK_BACK, USAGE_OLD, is_readable_line};
use rusqlite::types::Value;
use rusqlite::{Connection, params};

use crate::days::day_of;
use crate::sizes::NAME;
use crate::{
    AiProgram, Allowance, AllowanceHolds, AllowanceLeft, CoreError, ForModels, KnownAllowances, Ms,
    NotKnownWhy, Reading, Store, is_a_models_name, runs_out,
};

const MINUTE: Ms = 60_000;
const HOUR: Ms = 60 * MINUTE;
const DAY: Ms = 24 * HOUR;

/// How long every reading is kept. After that the last one of each day stays, and the last one
/// before a window began anew: how full a week was in the end is said nowhere else.
const ALL_KEPT: Ms = 8 * DAY;

impl Store {
    /// A program that took a turn for a reading must not be tried on the next account
    /// either, even if the first account has since gone away.
    pub fn stopped_asking(&self, program: AiProgram) -> Result<Option<Ms>, CoreError> {
        self.read(|conn| {
            let sql = "SELECT max(at) FROM limit_readings WHERE left_note = ?1
                        AND (account = ?2 OR account GLOB ?3)";
            let note = serde_json::to_string(&NotKnownWhy::UsedModel)?;
            let name = program.word();
            Ok(
                conn.query_row(sql, params![note, name, format!("{name}/*")], |row| {
                    row.get(0)
                })?,
            )
        })
    }

    /// A reading is a whole answer. A window that isn't in it isn't current any more.
    pub fn save_allowances(
        &self,
        program: AiProgram,
        account: Option<i64>,
        all: &[Allowance],
    ) -> Result<(), CoreError> {
        self.save_allowances_in(&TimeZone::system(), program, account, all)
    }

    pub fn save_allowances_in(
        &self,
        zone: &TimeZone,
        program: AiProgram,
        account: Option<i64>,
        all: &[Allowance],
    ) -> Result<(), CoreError> {
        if all.is_empty() {
            return Ok(());
        }
        let account = key(program, account);
        self.without_history(|tx| {
            // Two answers can have the same time. Never mix their windows.
            tx.conn.execute(
                "DELETE FROM limit_readings WHERE account = ?1 AND at = ?2",
                params![account, tx.now],
            )?;
            let mut save = tx.conn.prepare(
                "INSERT INTO limit_readings(account, name, models, left_kind, left_value, left_of,
                    left_note, window_minutes, starts_anew, holds, costs_money, at)
                 VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
            )?;
            for one in all {
                if !fits(one) {
                    return Err(odd());
                }
                let (kind, value, of, note) = match &one.left {
                    AllowanceLeft::Percent(n) => ("percent", Value::Real(*n), None, None),
                    AllowanceLeft::Credits(n) => ("credits", Value::Real(*n), None, None),
                    AllowanceLeft::Money { left, of } => (
                        "money",
                        Value::Integer(i64::try_from(*left).map_err(|_| odd())?),
                        *of,
                        None,
                    ),
                    AllowanceLeft::Requests { left, of } => {
                        ("requests", Value::from(*left), Some(u64::from(*of)), None)
                    }
                    AllowanceLeft::NotKnown(why) => (
                        "unknown",
                        Value::Null,
                        None,
                        Some(serde_json::to_string(why)?),
                    ),
                };
                let holds = match one.holds {
                    AllowanceHolds::Together => "together",
                    AllowanceHolds::After => "after",
                };
                save.execute(params![
                    account,
                    one.name,
                    serde_json::to_string(&one.models)?,
                    kind,
                    value,
                    of.map(i64::try_from).transpose().map_err(|_| odd())?,
                    note,
                    one.window,
                    one.starts_anew,
                    holds,
                    one.costs_money,
                    tx.now
                ])?;
            }
            crate::resting::read(tx, &account, all)?;
            crate::account_notices::plan(tx, &account, all)?;
            thin_out(tx.conn, &account, tx.now - ALL_KEPT, zone)
        })
    }

    /// What an account's program said last up to now, allowing for a small clock correction.
    pub fn known_allowances(
        &self,
        program: AiProgram,
        account: Option<i64>,
    ) -> Result<Option<KnownAllowances>, CoreError> {
        let (account, now) = (key(program, account), self.now());
        self.read(|conn| Self::allowances_at(conn, &account, now))
    }

    pub(crate) fn allowances_at(
        conn: &Connection,
        account: &str,
        now: Ms,
    ) -> Result<Option<KnownAllowances>, CoreError> {
        let sql = "SELECT max(at) FROM limit_readings WHERE account = ?1 AND at <= ?2";
        let through = now.saturating_add(crate::clock::SMALL_CORRECTION);
        let at: Option<Ms> = conn.query_row(sql, params![account, through], |r| r.get(0))?;
        let Some(at) = at else { return Ok(None) };
        let mut statement = conn.prepare(
            "SELECT name, models, left_kind, left_value, left_of, left_note,
                    window_minutes, starts_anew, holds, costs_money
             FROM limit_readings WHERE account = ?1 AND at = ?2 ORDER BY name",
        )?;
        let mut rows = statement.query(params![account, at])?;
        let mut allowances = Vec::new();
        while let Some(row) = rows.next()? {
            let name: String = row.get(0)?;
            let models = serde_json::from_str(&row.get::<_, String>(1)?)?;
            let mut left = match row.get::<_, String>(2)?.as_str() {
                "percent" => AllowanceLeft::Percent(row.get(3)?),
                "money" => AllowanceLeft::Money {
                    left: u64::try_from(row.get::<_, i64>(3)?).map_err(|_| odd())?,
                    of: row
                        .get::<_, Option<i64>>(4)?
                        .map(u64::try_from)
                        .transpose()
                        .map_err(|_| odd())?,
                },
                "credits" => AllowanceLeft::Credits(row.get(3)?),
                "requests" => AllowanceLeft::Requests {
                    left: row.get(3)?,
                    of: row.get(4)?,
                },
                "unknown" => {
                    AllowanceLeft::NotKnown(serde_json::from_str(&row.get::<_, String>(5)?)?)
                }
                _ => return Err(odd()),
            };
            let starts_anew: Option<Ms> = row.get(7)?;
            let holds = match row.get::<_, String>(8)?.as_str() {
                "together" => AllowanceHolds::Together,
                "after" => AllowanceHolds::After,
                _ => return Err(odd()),
            };
            let stale = now - at > USAGE_OLD || starts_anew.is_some_and(|reset| reset <= now);
            if stale && !matches!(left, AllowanceLeft::NotKnown(_)) {
                left = AllowanceLeft::NotKnown(NotKnownWhy::Stale);
            }
            let runs_out = if matches!(left, AllowanceLeft::Percent(_)) && starts_anew.is_some() {
                runs_out(&readings(conn, account, &name, at)?, now)
            } else {
                None
            };
            allowances.push(Allowance {
                name,
                models,
                left,
                window: row.get(6)?,
                starts_anew,
                holds,
                costs_money: row.get(9)?,
                runs_out,
            });
        }
        // Used up first, then those predicted to run out, then the least left.
        let order = |one: &Allowance| {
            (
                matches!(one.left, AllowanceLeft::NotKnown(_)),
                one.holds == AllowanceHolds::After || one.costs_money,
                one.left.fraction() != Some(0.0),
                one.runs_out.unwrap_or(Ms::MAX),
            )
        };
        allowances.sort_by(|a, b| {
            order(a)
                .cmp(&order(b))
                .then_with(|| {
                    a.left
                        .fraction()
                        .unwrap_or(1.0)
                        .total_cmp(&b.left.fraction().unwrap_or(1.0))
                })
                .then_with(|| {
                    a.starts_anew
                        .unwrap_or(Ms::MAX)
                        .cmp(&b.starts_anew.unwrap_or(Ms::MAX))
                })
        });
        Ok(Some(KnownAllowances { at, allowances }))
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

fn fits(one: &Allowance) -> bool {
    const MOST: u64 = 1 << 53;
    let named = |name: &str| {
        !name.trim().is_empty()
            && name.chars().count() <= NAME
            && !name.contains('@')
            && is_readable_line(name)
    };
    let models = match &one.models {
        ForModels::All | ForModels::Free => true,
        ForModels::Named(names) | ForModels::Families(names) => {
            !names.is_empty() && names.iter().all(|name| is_a_models_name(name))
        }
    };
    let valid = match &one.left {
        AllowanceLeft::Percent(n) => (0.0..=100.0).contains(n),
        AllowanceLeft::Money { left, of } => {
            *left <= MOST && of.is_none_or(|of| *left <= of && of <= MOST)
        }
        AllowanceLeft::Requests { left, of } => left <= of,
        AllowanceLeft::Credits(n) => n.is_finite() && *n >= 0.0,
        AllowanceLeft::NotKnown(NotKnownWhy::NoAnswer(why)) => named(why),
        AllowanceLeft::NotKnown(_) => true,
    };
    valid && named(&one.name) && models && one.window != Some(0)
}

fn odd() -> CoreError {
    CoreError::Invalid(
        "The answer about this plan has a form Nonlinear doesn't know yet. Nothing was kept."
            .into(),
    )
}

fn readings(
    conn: &Connection,
    account: &str,
    name: &str,
    at: Ms,
) -> Result<Vec<Reading>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT 100 - left_value, starts_anew, at FROM limit_readings
         WHERE account = ?1 AND name = ?2 AND left_kind = 'percent' AND at BETWEEN ?3 AND ?4 ORDER BY at",
    )?;
    let readings = statement
        .query_map(params![account, name, at - USAGE_LOOK_BACK, at], |r| {
            Ok(Reading {
                used: r.get(0)?,
                full_again: r.get(1)?,
                at: r.get(2)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(readings)
}

/// Whether a window began anew between two readings, each with its time and when it said that the
/// window does. The program's clock can be another one than ours, so a new window can show a
/// moment before the old one is over, and an old one a moment after. If in doubt it did: then one
/// reading more stays.
fn ends_between((at, anew): (Ms, Ms), (next, next_anew): (Ms, Option<Ms>)) -> bool {
    // Some programs say it a second off each time.
    const ABOUT: Ms = 5 * MINUTE;
    let later = |new: Ms| {
        let moved = new - anew;
        // The end of a window that nobody uses can move along with the clock, and none ends then.
        moved > ABOUT && (at >= anew || moved > next - at + ABOUT)
    };
    (at < anew && anew <= next) || next_anew.is_none_or(later)
}

/// Of each limit only the last reading of a day stays, of those from before then, and the last
/// one before its window began anew. The answers that nobody could read are thinned out by
/// themselves, so none of them stands in for a reading.
fn thin_out(
    conn: &Connection,
    account: &str,
    before: Ms,
    zone: &TimeZone,
) -> Result<(), CoreError> {
    // With whatever can be on the same day as one of those.
    let mut readings = conn.prepare(
        "SELECT name, at, starts_anew, lead(at) OVER later, lead(starts_anew) OVER later
         FROM limit_readings
         WHERE account = ?1 AND at < ?2
         WINDOW later AS (PARTITION BY name, left_kind = 'unknown' ORDER BY at)",
    )?;
    // When each was, when its window begins anew, and the same of the next one.
    type Times = (Ms, Option<Ms>, Option<Ms>, Option<Ms>);
    let readings: Vec<(String, Times)> = readings
        .query_map(params![account, before + 2 * DAY], |r| {
            Ok((r.get(0)?, (r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)))
        })?
        .collect::<Result<_, _>>()?;
    let mut forget =
        conn.prepare("DELETE FROM limit_readings WHERE account = ?1 AND name = ?2 AND at = ?3")?;
    for (name, (at, starts_anew, next, next_anew)) in readings {
        let has_a_later_one = next.is_some_and(|next| day_of(next, zone) == day_of(at, zone));
        let is_the_last = (next.zip(starts_anew))
            .is_some_and(|(next, anew)| ends_between((at, anew), (next, next_anew)));
        if at < before && has_a_later_one && !is_the_last {
            forget.execute(params![account, name, at])?;
        }
    }
    Ok(())
}
