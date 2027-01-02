//! Only a saved reading can ring. Keep the numbers already crossed with the
//! account's stable number, separate from the owner's choices and the Inbox.
use std::collections::BTreeMap;

use nonlinear_wire::{KeyLimit, KeyRow, KeyState, Money, TellAt};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::{
    Allowance, AllowanceLeft, CoreError, Ctx, InboxKind, Ms, Store, Tx, accounts, company_keys,
    inbox, prefs,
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
    let invalid =
        || CoreError::Invalid("Check the amounts. Enter percentages from 1 to 100.".into());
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
    // The chats that got it, each once. Every agent on the key has work of its own to save.
    #[serde(default)]
    told: Vec<i64>,
    at: Ms,
}

type Record = BTreeMap<String, Seen>;

// Some programs say the same reset a few seconds off each time.
const ABOUT: Ms = 5 * 60_000;
const DAY: Ms = 24 * 60 * 60_000;

impl Seen {
    /// A new window can show a moment before the old one is over, or the company can start
    /// it early. The end of a window that nobody uses can move along with the clock.
    fn renewed(&self, one: &Reading<'_>, now: Ms) -> bool {
        match (self.until, one.until) {
            (Some(old), Some(new)) => {
                let moved = new.saturating_sub(old);
                moved > ABOUT && (old <= now || moved > now.saturating_sub(self.at).max(0) + ABOUT)
            }
            (Some(old), None) => old <= now,
            (None, _) => self
                .last
                .as_ref()
                .and_then(AllowanceLeft::fraction)
                .zip(one.left.fraction())
                .is_some_and(|(old, new)| old < 1. && new == 1.),
        }
    }
}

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

// Never say that nothing is left while something is.
fn share(n: f64) -> String {
    if n > 0. && n < 1. {
        return "less than 1%".into();
    }
    format!("{}%", n.round())
}

fn credits(n: f64) -> String {
    if n > 0. && n < 0.01 {
        return "less than 0.01 credits".into();
    }
    let n = (n * 100.).round() / 100.;
    format!("{n} credit{}", if n == 1. { "" } else { "s" })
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
                        // A program that doesn't say how long it lasts can still show that it is longer.
                        Some("day+") => match self.window {
                            Some(minutes) => minutes >= 1440,
                            None => self.until.is_some_and(|end| end.saturating_sub(now) >= DAY),
                        },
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
            AllowanceLeft::Percent(n) => format!("{} left", share(n)),
            AllowanceLeft::Money { left, of: None } if self.spent.is_some() => {
                format!("{} spent this month", dollars(self.spent.unwrap_or(left)))
            }
            AllowanceLeft::Money { left, .. } => format!("{} left", dollars(left)),
            AllowanceLeft::Credits(n) => format!("{} left", credits(n)),
            AllowanceLeft::Requests { left, .. } => {
                format!("{left} request{} left", if left == 1 { "" } else { "s" })
            }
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
            "Your allowance has reset. "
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
        // Without a reset time, only a clear drop shows that it started again. A share that
        // goes up and down around a number is no news.
        if seen.until.is_none() && one.until.is_none() {
            seen.crossed
                .retain(|rule| match (one.left.fraction(), rule) {
                    (Some(left), TellAt::Used { percent, .. }) => {
                        left < (f64::from(100_u8.saturating_sub(*percent)) / 100. + 0.1).min(1.)
                    }
                    _ => true,
                });
        }
        // The owner chose another limit. Its share is a new number, even in the same month.
        if let (
            Some(AllowanceLeft::Money { of: Some(was), .. }),
            AllowanceLeft::Money { of: Some(of), .. },
        ) = (&seen.last, &one.left)
            && one.spent.is_some()
            && was != of
        {
            seen.crossed.retain(|rule| one.matches(rule, tx.now, false));
            if let Some(percent) = seen.remind
                && !one.matches(&TellAt::OfLimit { percent }, tx.now, false)
            {
                seen.remind = None;
                seen.told.clear();
            }
        }
        let renewed = seen.renewed(one, tx.now);
        // What was never used isn't full again.
        let again = renewed && seen.last.as_ref().and_then(AllowanceLeft::fraction) != Some(1.);
        if renewed {
            seen.crossed.clear();
            seen.remind = None;
            seen.told.clear();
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
            let reached = percent > 0 && one.matches(&TellAt::OfLimit { percent }, tx.now, again);
            if reached && !baseline && seen.remind != Some(percent) {
                seen.remind = Some(percent);
                seen.told.clear();
            }
        }
        let mut crossed = false;
        let mut full_again = false;
        for rule in &rules {
            if !one.matches(rule, tx.now, again) {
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
        // A program can leave the reset out while nothing is used.
        seen.until = one.until.or(seen.until.filter(|end| *end > tx.now));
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
    let readings: Vec<_> = if balance {
        let left = row.left_there.map(|(n, _)| Reading {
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
        left.into_iter().collect()
    } else {
        limit_readings(row)
    };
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

fn limit_readings(row: &KeyRow) -> Vec<Reading<'static>> {
    key_limits(row)
        .filter_map(|(name, limit, spent, end)| {
            // Says when the day or the month began, for a copy that was put back by hand.
            let days = if name == MONTHLY { 31 } else { 1 };
            let of = match limit {
                KeyLimit::Cents(n) => Some(n * 10_000),
                KeyLimit::No if name == MONTHLY => None,
                KeyLimit::No => return None,
            };
            Some(Reading {
                name,
                until: Some(end),
                window: Some(days * 1440),
                spent: Some(spent),
                save_work: Some(row.settings.save_work.unwrap_or(80)),
                left: AllowanceLeft::Money {
                    left: of.map_or(spent, |n| n.saturating_sub(spent)),
                    of,
                },
            })
        })
        .collect()
}

/// Whether time alone has brought a notice that the owner chose: a day or a month began, or
/// its end came near. Our own count of a key stays true while nobody uses it.
fn time_came(conn: &Connection, id: i64, now: Ms) -> Result<bool, CoreError> {
    let account = format!("key/{id}");
    let rules = choices(conn, &account)?;
    let by_time = |rule: &TellAt| matches!(rule, TellAt::FullAgain | TellAt::MuchLeft { .. });
    if !rules.iter().any(by_time) {
        return Ok(false);
    }
    let record = saved(conn, &format!("usage.seen.{account}"))?;
    let row = company_keys::read(conn, id, now)?.row;
    Ok(limit_readings(&row).iter().any(|one| {
        // Without a first look nobody would know later that it started again.
        let Some(seen) = record.get(one.name) else {
            return true;
        };
        seen.renewed(one, now)
            || rules.iter().any(|rule| {
                by_time(rule) && one.matches(rule, now, false) && !seen.crossed.contains(rule)
            })
    }))
}

impl Store {
    /// With the regular jobs. It asks no company, and saves only when something has come.
    pub fn key_notices_on_time(&self) -> Result<(), CoreError> {
        let due = self.read(|conn| {
            let now = self.now();
            let mut due = Vec::new();
            for id in company_keys::in_use(conn)? {
                if time_came(conn, id, now)? {
                    due.push(id);
                }
            }
            Ok(due)
        })?;
        for id in due {
            self.without_history(|tx| {
                let row = company_keys::read(tx.conn, id, tx.now)?.row;
                key_read(tx, &row, false)
            })?;
        }
        Ok(())
    }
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

impl Seen {
    fn to_remind(&self, percent: u8, limit: u64, end: Ms, chat: i64) -> bool {
        self.until == Some(end)
            && matches!(self.last, Some(AllowanceLeft::Money { of: Some(of), .. }) if of == limit)
            && self.remind == Some(percent)
            && !self.told.contains(&chat)
    }
}

// The limits that can remind: the name, the owner's share, the limit in millionths, and its end.
fn reminders(row: &KeyRow, now: Ms) -> impl Iterator<Item = (&'static str, u8, u64, Ms)> {
    let percent = row.settings.save_work.unwrap_or(80);
    let on = percent > 0 && row.state == KeyState::Saved;
    key_limits(row).filter_map(move |(name, limit, _, end)| match limit {
        KeyLimit::Cents(n) if on && end > now => Some((name, percent, n * 10_000, end)),
        _ => None,
    })
}

impl Store {
    /// Whether this chat still has to hear that its key is close to a limit. Nothing is
    /// noted: a request can fail before the company gets it.
    pub fn key_reminder(&self, row: &KeyRow, chat: i64) -> Result<bool, CoreError> {
        let now = self.now();
        self.read(|conn| {
            let record = saved(conn, &format!("usage.seen.key/{}", row.id))?;
            Ok(reminders(row, now).any(|(name, percent, limit, end)| {
                record
                    .get(name)
                    .is_some_and(|seen| seen.to_remind(percent, limit, end, chat))
            }))
        })
    }

    /// The company took the request that had the reminder in it.
    pub fn key_reminded(&self, row: &KeyRow, chat: i64) -> Result<(), CoreError> {
        self.without_history(|tx| {
            let key = format!("usage.seen.key/{}", row.id);
            let mut record = saved(tx.conn, &key)?;
            for (name, percent, limit, end) in reminders(row, tx.now) {
                if let Some(seen) = record.get_mut(name)
                    && seen.to_remind(percent, limit, end, chat)
                {
                    seen.told.push(chat);
                }
            }
            keep(tx, &key, &record)
        })
    }

    fn plan_of(
        &self,
        run: &crate::ChatToRun,
    ) -> Result<Option<nonlinear_wire::PlanLeft>, CoreError> {
        let nonlinear_wire::ChatPlace::Account { program, account } = run.place else {
            return Ok(None);
        };
        let known = self.known_allowances(program, account)?;
        Ok(known.map(|known| {
            crate::plan_left(
                &known.allowances,
                Some(&run.model),
                program.facts().family,
                false,
                None,
                self.now(),
            )
        }))
    }

    /// A company can start an allowance earlier than it said. Only a reading that knows
    /// every allowance of this chat shortens a wait.
    pub fn chat_has_room(&self, run: &crate::ChatToRun) -> Result<bool, CoreError> {
        use nonlinear_wire::PlanLeft;
        Ok(matches!(
            self.plan_of(run)?,
            Some(PlanLeft::Fine(_) | PlanLeft::Nearly(_))
        ))
    }

    /// Only a known exhausted allowance can delay sending. Never apply
    /// the owner's early warning as a limit, or start paid fallback work.
    pub fn chat_limit(
        &self,
        run: &crate::ChatToRun,
    ) -> Result<Option<nonlinear_wire::ChatWait>, CoreError> {
        use nonlinear_wire::{ChatPlace, ChatWait, PlanLeft};
        let until = match run.place {
            ChatPlace::Account { .. } => {
                let Some(PlanLeft::Out { starts_anew, .. }) = self.plan_of(run)? else {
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

/// A chat whose messages wait for an allowance to start again.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct HeldChat {
    pub chat: i64,
    /// The messages that wait for it. The chat can have others that wait for the owner.
    #[serde(default)]
    pub said: Vec<i64>,
    pub place: nonlinear_wire::ChatPlace,
    pub until: Option<Ms>,
}

const HELD: &str = "held_chats";

pub(crate) fn let_held_go(tx: &Tx) -> Result<(), CoreError> {
    tx.conn
        .execute("UPDATE settings SET value='[]' WHERE key=?1", [HELD])?;
    Ok(())
}

// What can't be read is no promise any more: the messages wait for the owner.
fn held_now(conn: &Connection) -> Result<Vec<HeldChat>, CoreError> {
    let held: Option<String> = conn
        .query_row("SELECT value FROM settings WHERE key=?1", [HELD], |r| {
            r.get(0)
        })
        .optional()?;
    Ok(held
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default())
}

fn keep_held(tx: &Tx, held: &[HeldChat]) -> Result<(), CoreError> {
    tx.conn.execute(
        "INSERT INTO settings(key,value) VALUES(?1,?2)
         ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        params![HELD, serde_json::to_string(held)?],
    )?;
    Ok(())
}

impl Store {
    /// Which chats go on by themselves after a restart. Every other message that waits is
    /// for the owner to send.
    pub fn keep_held_chats(&self, held: &[HeldChat]) -> Result<(), CoreError> {
        self.without_history(|tx| keep_held(tx, held))
    }

    /// The owner stopped this chat, or all of them. Nothing of it goes on by itself.
    pub fn let_chats_go(&self, chat: Option<i64>) -> Result<(), CoreError> {
        let stays = |one: &HeldChat| chat.is_some_and(|id| one.chat != id);
        if self.read(held_now)?.iter().all(stays) {
            return Ok(());
        }
        self.without_history(|tx| {
            let mut held = held_now(tx.conn)?;
            held.retain(stays);
            keep_held(tx, &held)
        })
    }

    /// Those chats, each with the messages that still wait. None right after a backup was
    /// put back by hand: what waited on another day isn't sent today.
    pub fn held_chats(&self) -> Result<Vec<HeldChat>, CoreError> {
        self.read(|conn| {
            let put_back: bool = conn.query_row(
                "SELECT EXISTS(SELECT 1 FROM settings WHERE key='put_back')",
                [],
                |r| r.get(0),
            )?;
            if put_back {
                return Ok(Vec::new());
            }
            let mut all = held_now(conn)?;
            for one in &mut all {
                let waiting = crate::chat_says::waiting_messages(conn, one.chat)?;
                one.said.retain(|id| waiting.contains(id));
            }
            all.retain(|one| !one.said.is_empty());
            Ok(all)
        })
    }
}
