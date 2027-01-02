//! Only a saved reading can ring. Keep the numbers already crossed with the
//! account's stable number, separate from the owner's choices and the Inbox.
use std::collections::BTreeMap;

use nonlinear_wire::{KeyLimit, KeyRow, KeyState, Money, TellAt};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::{
    Allowance, AllowanceLeft, CoreError, Ctx, InboxKind, Ms, Store, Tx, accounts, inbox, prefs,
};

fn preference(account: &str) -> String {
    format!("tell_at.{account}")
}

impl Store {
    pub fn tell_at(
        &self,
        ctx: &Ctx,
        account: Option<&str>,
        at: Option<Vec<TellAt>>,
    ) -> Result<(), CoreError> {
        let key = preference(account.unwrap_or("all"));
        self.set_pref(ctx, &key, serde_json::to_value(at)?)
    }
}

pub(crate) fn validate(key: &str, value: &Value) -> Result<(), CoreError> {
    let invalid = || {
        CoreError::Invalid("Check the notice amounts and choose percentages from 1 to 100.".into())
    };
    if !key.starts_with("tell_at.") {
        return Ok(());
    }
    let at: Vec<TellAt> = serde_json::from_value(value.clone()).map_err(|_| invalid())?;
    for rule in at {
        let valid = match rule {
            TellAt::Used { percent, allowance } => {
                (1..=100).contains(&percent)
                    && allowance.is_none_or(|s| {
                        !s.trim().is_empty() && nonlinear_wire::is_readable_line(&s)
                    })
            }
            TellAt::OfLimit { percent } => (1..=100).contains(&percent),
            TellAt::MuchLeft { percent, before } => (1..=100).contains(&percent) && before > 0,
            TellAt::Left { amount } | TellAt::Spent { amount } => {
                amount.micros <= 9_007_199_254_740_991
                    && amount.currency.len() == 3
                    && amount.currency.bytes().all(|b| b.is_ascii_uppercase())
            }
            TellAt::LeftCredits { credits } => credits.is_finite() && credits >= 0.,
            TellAt::FullAgain => true,
        };
        if !valid {
            return Err(invalid());
        }
    }
    Ok(())
}

fn choices(conn: &Connection, account: &str) -> Result<Vec<TellAt>, CoreError> {
    let own = prefs::pref(conn, &preference(account))?;
    Ok(match own.or(prefs::pref(conn, &preference("all"))?) {
        Some(value) => serde_json::from_value(value)?,
        None => vec![
            TellAt::Used {
                percent: 90,
                allowance: Some("day+".into()),
            },
            TellAt::OfLimit { percent: 80 },
        ],
    })
}

#[derive(Default, Serialize, Deserialize)]
struct Seen {
    until: Option<Ms>,
    last: Option<AllowanceLeft>,
    crossed: Vec<TellAt>,
    // The agent never receives the owner's words, only a fixed reminder.
    #[serde(default)]
    remind: Option<u8>,
    #[serde(default)]
    reminded: bool,
    at: Ms,
}

type Record = BTreeMap<String, Seen>;

fn saved(conn: &Connection, key: &str) -> Result<Record, CoreError> {
    let raw: Option<String> = conn
        .query_row("SELECT value FROM settings WHERE key=?1", [key], |r| {
            r.get(0)
        })
        .optional()?;
    Ok(raw
        .map(|s| serde_json::from_str(&s))
        .transpose()?
        .unwrap_or_default())
}

fn keep(tx: &Tx, key: &str, record: &Record) -> Result<(), CoreError> {
    tx.conn.execute(
        "INSERT INTO settings(key,value) VALUES(?1,?2)
        ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        params![key, serde_json::to_string(record)?],
    )?;
    Ok(())
}

struct Reading<'a> {
    name: &'a str,
    left: AllowanceLeft,
    until: Option<Ms>,
    window: Option<u32>,
    // Only the key meter knows actual spending. A balance need not have a limit.
    spent: Option<u64>,
    save_work: Option<u8>,
}

fn dollars(n: u64) -> String {
    let cents = n / 10_000;
    if n > 0 && cents == 0 {
        return "less than $0.01".into();
    }
    format!("${}.{:02}", cents / 100, cents % 100)
}

fn usd(amount: &Money) -> Option<u64> {
    (amount.currency == "USD").then_some(amount.micros)
}

impl Reading<'_> {
    fn matches(&self, rule: &TellAt, now: Ms, renewed: bool) -> bool {
        let fraction = if matches!(
            self.left,
            AllowanceLeft::Money {
                of: None | Some(0),
                ..
            } | AllowanceLeft::Credits(_)
                | AllowanceLeft::Requests { of: 0, .. }
        ) {
            None
        } else {
            self.left.fraction()
        };
        let used =
            |p: u8| fraction.is_some_and(|n| n <= f64::from(100_u8.saturating_sub(p)) / 100.);
        match rule {
            TellAt::Used { percent, allowance } => {
                self.spent.is_none()
                    && used(*percent)
                    && match allowance.as_deref() {
                        None => true,
                        Some("day+") => self.window.is_some_and(|n| n >= 1440),
                        Some(name) => self.name == name,
                    }
            }
            TellAt::OfLimit { percent } => self.spent.is_some() && used(*percent),
            TellAt::Left { amount } => {
                self.spent.is_none()
                    && matches!(self.left,
                AllowanceLeft::Money { left, .. } if usd(amount).is_some_and(|n| left <= n))
            }
            TellAt::LeftCredits { credits } => {
                matches!(self.left, AllowanceLeft::Credits(n) if n <= *credits)
            }
            TellAt::Spent { amount } => {
                self.name == MONTHLY
                    && self
                        .spent
                        .zip(usd(amount))
                        .is_some_and(|(spent, n)| spent >= n)
            }
            TellAt::FullAgain => renewed && (self.spent.is_none() || fraction.is_some()),
            TellAt::MuchLeft { percent, before } => {
                self.until
                    .is_some_and(|end| end.saturating_sub(now) <= *before)
                    && fraction.is_some_and(|n| n >= f64::from(*percent) / 100.)
            }
        }
    }

    fn words(&self, now: Ms, renewed: bool) -> String {
        let mut amount = match self.left {
            AllowanceLeft::Percent(n) => format!("{n}% left"),
            AllowanceLeft::Money { left, of: None } if self.spent.is_some() => {
                format!("{} spent this month", dollars(self.spent.unwrap_or(left)))
            }
            AllowanceLeft::Money { left, .. } => format!("{} left", dollars(left)),
            AllowanceLeft::Credits(n) => format!("{n} credits left"),
            AllowanceLeft::Requests { left, .. } => format!("{left} requests left"),
            AllowanceLeft::NotKnown(_) => return String::new(),
        };
        if self.name == MONTHLY
            && let Some(spent) = self.spent
            && matches!(self.left, AllowanceLeft::Money { of: Some(_), .. })
        {
            amount.push_str(&format!(", {} spent this month", dollars(spent)));
        }
        let reset = self.until.map_or_else(String::new, |at| {
            format!(" Resets {}.", crate::cut_off::from_when(at, now))
        });
        let again = if renewed {
            "The allowance started again. "
        } else {
            ""
        };
        format!("{}. {again}{amount}.{reset}", self.name)
    }
}

fn check(tx: &Tx, account: &str, label: &str, readings: &[Reading<'_>]) -> Result<(), CoreError> {
    let rules = choices(tx.conn, account)?;
    let key = format!("usage.seen.{account}");
    let mut record = saved(tx.conn, &key)?;
    let restored: Option<Ms> = tx
        .conn
        .query_row(
            "SELECT CAST(value AS INTEGER) FROM settings WHERE key='usage.restored'",
            [],
            |r| r.get(0),
        )
        .optional()?;
    let mut tell = Vec::new();
    for one in readings {
        if matches!(one.left, AllowanceLeft::NotKnown(_))
            || one.until.is_some_and(|end| end <= tx.now)
        {
            continue;
        }
        let seen = record.entry(one.name.into()).or_default();
        if seen.at > tx.now {
            continue;
        }
        // A top-up with no reported total is not evidence of a full allowance.
        // Only re-arm the balance thresholds it actually rose above.
        if seen.until.is_none() && one.until.is_none() && one.spent.is_none() {
            seen.crossed.retain(|rule| match (&one.left, rule) {
                (AllowanceLeft::Money { left, .. }, TellAt::Left { amount }) => {
                    usd(amount).is_none_or(|n| *left <= n)
                }
                (AllowanceLeft::Credits(left), TellAt::LeftCredits { credits }) => left <= credits,
                _ => true,
            });
        }
        let replenished = seen.until.is_none()
            && seen
                .last
                .as_ref()
                .and_then(AllowanceLeft::fraction)
                .zip(one.left.fraction())
                .is_some_and(|(old, new)| old < 1. && new == 1.);
        let renewed = seen.until.is_some_and(|end| end <= tx.now) || replenished;
        if renewed {
            seen.crossed.clear();
            seen.remind = None;
            seen.reminded = false;
        }
        // A copy put back by hand has no later history. Learn what has
        // already passed silently, once for each allowance, even after a restart.
        let baseline = restored.is_some_and(|at| {
            let began = one
                .until
                .zip(one.window)
                .map(|(end, minutes)| end.saturating_sub(i64::from(minutes) * 60_000));
            seen.at < at
                && began.is_none_or(|start| start <= at)
                && !seen.until.is_some_and(|end| end > at && end <= tx.now)
        });
        if let Some(percent) = one.save_work {
            let reached = percent > 0 && one.matches(&TellAt::OfLimit { percent }, tx.now, renewed);
            if reached && !baseline && seen.remind != Some(percent) {
                seen.remind = Some(percent);
                seen.reminded = false;
            }
        }
        let mut crossed = false;
        let mut full_again = false;
        for rule in &rules {
            if !one.matches(rule, tx.now, renewed) {
                continue;
            }
            // Changing the scope of a number doesn't cross it again on the same allowance.
            let number = match rule {
                TellAt::Used { percent, .. } => TellAt::Used {
                    percent: *percent,
                    allowance: None,
                },
                _ => rule.clone(),
            };
            if !seen.crossed.contains(&number) {
                full_again |= number == TellAt::FullAgain;
                seen.crossed.push(number);
                crossed = true;
            }
        }
        if crossed && !baseline {
            // The actual reading includes the furthest number passed, once.
            tell.push(one.words(tx.now, full_again));
        }
        seen.until = one.until;
        seen.last = Some(one.left.clone());
        seen.at = tx.now;
    }
    keep(tx, &key, &record)?;
    if !tell.is_empty() {
        let reason = format!("{label}. {}", tell.join(" "));
        tx.event(
            "account.low",
            None,
            Value::Null,
            json!({"account":account,"reason":reason}),
        )?;
        inbox::tell_anyway(tx, InboxKind::AccountLow, inbox::About::default())?;
    }
    Ok(())
}

pub(crate) fn plan(tx: &Tx, account: &str, all: &[Allowance]) -> Result<(), CoreError> {
    let Some(owner) = accounts::all(tx.conn)?
        .into_iter()
        .find(|a| accounts::key(a.which()) == account)
    else {
        return Ok(());
    };
    let readings: Vec<_> = all
        .iter()
        .map(|a| Reading {
            name: &a.name,
            left: a.left.clone(),
            until: a.starts_anew,
            window: a.window,
            spent: None,
            save_work: None,
        })
        .collect();
    check(tx, account, &owner.label, &readings)
}

pub(crate) fn key_read(tx: &Tx, row: &KeyRow, balance: bool) -> Result<(), CoreError> {
    if row.state != KeyState::Saved {
        return Ok(());
    }
    let mut readings = Vec::new();
    if balance {
        if let Some((n, _)) = row.left_there {
            readings.push(Reading {
                name: "Balance",
                left: AllowanceLeft::Money {
                    left: n.max(0) as u64,
                    of: None,
                },
                until: None,
                window: None,
                spent: None,
                save_work: None,
            });
        }
    } else {
        for (name, limit, spent, end) in key_limits(row) {
            let of = match limit {
                KeyLimit::Cents(n) => Some(n * 10_000),
                KeyLimit::No if name == MONTHLY => None,
                KeyLimit::No => continue,
            };
            readings.push(Reading {
                name,
                until: Some(end),
                window: None,
                spent: Some(spent),
                save_work: Some(row.settings.save_work.unwrap_or(80)),
                left: AllowanceLeft::Money {
                    left: of.map_or(spent, |n| n.saturating_sub(spent)),
                    of,
                },
            });
        }
    }
    if readings.is_empty() {
        return Ok(());
    }
    check(
        tx,
        &format!("key/{}", row.id),
        &row.settings.name,
        &readings,
    )
}

const MONTHLY: &str = "Monthly limit";

// Reuse the same two limits for the owner's notices, the optional agent
// reminder and a queued message. Never count an unpriced reservation as a bill.
fn key_limits(row: &KeyRow) -> impl Iterator<Item = (&'static str, KeyLimit, u64, Ms)> {
    [
        (
            "Daily limit",
            row.settings.limits.day,
            row.today,
            row.day_ends,
            row.today_unknown,
        ),
        (
            MONTHLY,
            row.settings.limits.month,
            row.spent,
            row.month_ends,
            row.unknown,
        ),
    ]
    .into_iter()
    .filter_map(|(name, limit, spent, end, unknown)| {
        (unknown == 0).then_some((name, limit, spent, end))
    })
}

impl Store {
    /// Take a reminder recorded at settlement just once, even when two
    /// agent chats use the same key at the same time.
    pub fn take_key_reminder(&self, row: &KeyRow) -> Result<bool, CoreError> {
        let percent = row.settings.save_work.unwrap_or(80);
        if percent == 0 || row.state != KeyState::Saved {
            return Ok(false);
        }
        self.without_history(|tx| {
            let key = format!("usage.seen.key/{}", row.id);
            let mut record = saved(tx.conn, &key)?;
            let mut give = false;
            for (name, limit, _, end) in key_limits(row) {
                if let KeyLimit::Cents(n) = limit
                    && let Some(seen) = record.get_mut(name)
                    && seen.until == Some(end) && end > tx.now
                    && matches!(seen.last, Some(AllowanceLeft::Money { of: Some(of), .. }) if of == n * 10_000)
                    && seen.remind == Some(percent) && !seen.reminded
                {
                    seen.reminded = true;
                    give = true;
                }
            }
            if give {
                keep(tx, &key, &record)?;
            }
            Ok(give)
        })
    }

    /// Only a known exhausted allowance can delay sending. Never apply
    /// the owner's early warning as a limit, or start paid fallback work.
    pub fn chat_limit(
        &self,
        run: &crate::ChatToRun,
    ) -> Result<Option<nonlinear_wire::ChatWait>, CoreError> {
        use nonlinear_wire::{ChatPlace, ChatWait, PlanLeft};
        let until = match run.place {
            ChatPlace::Account { program, account } => {
                let Some(known) = self.known_allowances(program, account)? else {
                    return Ok(None);
                };
                let PlanLeft::Out { starts_anew, .. } = crate::plan_left(
                    &known.allowances,
                    Some(&run.model),
                    program.facts().family,
                    false,
                    None,
                    self.now(),
                ) else {
                    return Ok(None);
                };
                starts_anew
            }
            ChatPlace::Key { id } => {
                let row = self.company_key(id)?.row;
                if row.state != KeyState::Saved {
                    return Ok(None);
                }
                if row.left_there.is_some_and(|(n, at)| {
                    n <= 0 && self.now().saturating_sub(at) <= nonlinear_wire::USAGE_OLD
                }) {
                    return Ok(Some(ChatWait::Limit { until: None }));
                }
                let end = key_limits(&row)
                    .filter_map(|(_, limit, spent, end)| {
                        matches!(limit, KeyLimit::Cents(n) if spent >= n * 10_000).then_some(end)
                    })
                    .max();
                if end.is_none() {
                    return Ok(None);
                }
                end
            }
            _ => return Ok(None),
        };
        Ok(Some(ChatWait::Limit { until }))
    }
}
