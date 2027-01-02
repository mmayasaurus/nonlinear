//! A row survives removal so a chat and its spending always refer to the same choice.
//! Only the server knows how to turn an item name into a password.
use jiff::tz::TimeZone;
use nonlinear_wire::{CompanyKeys, KeyLimit, KeyModels, KeyRow, KeySettings, KeyState};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use crate::chats::{model_name, owner_only};
use crate::days::{beginning_of, day_of};
use crate::{CoreError, Ctx, Ms, Store};

pub struct CompanyKey {
    pub row: KeyRow,
    pub item: String,
}

fn changed() -> CoreError {
    CoreError::Invalid("These settings changed. Review them and try again.".into())
}

fn cents(limit: KeyLimit) -> Result<Option<i64>, CoreError> {
    match limit {
        KeyLimit::No => Ok(None),
        KeyLimit::Cents(n) if n <= 9_007_199_254_740_991 / 10_000 => Ok(Some(n as i64)),
        _ => Err(CoreError::Invalid("Enter a smaller limit.".into())),
    }
}

fn starts(now: Ms, day: u8) -> Result<(Ms, Ms), CoreError> {
    if day > 31 {
        return Err(changed());
    }
    let zone = TimeZone::system();
    let clock = || CoreError::Internal("Check the date on your Mac.".into());
    let today = day_of(now, &zone).ok_or_else(clock)?;
    // The credit renews sometime on the chosen day. Count on it the next morning.
    let mut first = today;
    while first.day() != 1 || day != 0 {
        let previous = first.yesterday().map_err(|_| clock())?;
        if day != 0 && previous.day() == (day as i8).min(previous.last_of_month().day()) {
            break;
        }
        first = previous;
    }
    Ok((
        beginning_of(today, &zone).ok_or_else(clock)?,
        beginning_of(first, &zone).ok_or_else(clock)?,
    ))
}

// Both ends use the same local calendar as starts, including short months and clock changes.
fn ends(now: Ms, day: u8) -> Result<(Ms, Ms), CoreError> {
    if !(1..=31).contains(&day) {
        return Err(changed());
    }
    let zone = TimeZone::system();
    let clock = || CoreError::Internal("Check the date on your Mac.".into());
    let mut last = day_of(now, &zone).ok_or_else(clock)?;
    let tomorrow = last.tomorrow().map_err(|_| clock())?;
    while last.day() != (day as i8).min(last.last_of_month().day()) {
        last = last.tomorrow().map_err(|_| clock())?;
    }
    let next = last.tomorrow().map_err(|_| clock())?;
    Ok((
        beginning_of(tomorrow, &zone).ok_or_else(clock)?,
        beginning_of(next, &zone).ok_or_else(clock)?,
    ))
}

#[derive(Default)]
struct Totals {
    spent: u64,
    held: u64,
    unknown: u32,
}

fn totals(conn: &Connection, id: Option<i64>, from: Ms) -> Result<Totals, CoreError> {
    // An unpriced answer stays unknown on the message. Its reservation still counts against limits.
    Ok(conn.query_row(
        "SELECT coalesce(sum(coalesce(cost,held)) FILTER (WHERE settled=1),0), coalesce(sum(held) FILTER (WHERE settled=0),0),
         count(*) FILTER (WHERE settled=1 AND cost IS NULL)
         FROM key_holds WHERE (key_id=?1 OR ?1 IS NULL) AND (at>=?2 OR settled=0)",
        params![id, from],
        |r| {
            Ok(Totals {
                spent: r.get::<_, i64>(0)? as u64,
                held: r.get::<_, i64>(1)? as u64,
                unknown: r.get(2)?,
            })
        },
    )?)
}

fn shared(conn: &Connection) -> Result<(KeyLimit, Ms), CoreError> {
    Ok(conn.query_row(
        "SELECT month_cents,changed_at FROM all_keys WHERE id=1",
        [],
        |r| {
            Ok((
                r.get::<_, Option<i64>>(0)?
                    .map_or(KeyLimit::No, |n| KeyLimit::Cents(n as u64)),
                r.get(1)?,
            ))
        },
    )?)
}

pub(crate) fn in_use(conn: &Connection) -> Result<Vec<i64>, CoreError> {
    let mut rows =
        conn.prepare_cached("SELECT id FROM company_keys WHERE state='saved' ORDER BY id")?;
    Ok(rows
        .query_map([], |r| r.get(0))?
        .collect::<Result<_, _>>()?)
}

pub(crate) fn read(conn: &Connection, id: i64, now: Ms) -> Result<CompanyKey, CoreError> {
    let (item, settings, state, changed_at, left, at, models_at, ends_in) = conn
        .query_row("SELECT item,settings,state,changed_at,balance,checked_at,as_of,ends_in FROM company_keys WHERE id=?1", [id], |r| {
            Ok((r.get(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get(3)?, r.get::<_, Option<i64>>(4)?, r.get(5)?, r.get(6)?, r.get(7)?))
        })
        .optional()?
        .ok_or_else(changed)?;
    let settings: KeySettings = serde_json::from_str(&settings)?;
    let (today, month) = starts(now, settings.limits.month_day)?;
    let (day_ends, month_ends) = ends(now, settings.limits.month_day)?;
    let totals_day = totals(conn, Some(id), today)?;
    let total = totals(conn, Some(id), month)?;
    Ok(CompanyKey {
        item,
        row: KeyRow {
            ends_in,
            id,
            settings,
            changed_at,
            models_at,
            state: match state.as_str() {
                "saved" => KeyState::Saved,
                "waiting" => KeyState::Waiting,
                "paused" => KeyState::Paused,
                _ => KeyState::Removed,
            },
            today: totals_day.spent,
            spent: total.spent,
            held: total.held,
            unknown: total.unknown,
            left_there: left.zip(at),
            day_ends,
            month_ends,
            today_unknown: totals_day.unknown,
        },
    })
}

impl Store {
    pub fn company_key(&self, id: i64) -> Result<CompanyKey, CoreError> {
        self.read(|conn| read(conn, id, self.now()))
    }

    pub fn company_keys(&self) -> Result<CompanyKeys, CoreError> {
        self.read(|conn| {
            let now = self.now();
            let (month, changed_at) = shared(conn)?;
            let total = totals(conn, None, starts(now, 0)?.1)?;
            let mut rows = conn.prepare("SELECT id FROM company_keys ORDER BY id")?;
            let mut keys = Vec::new();
            for id in rows.query_map([], |r| r.get(0))? {
                keys.push(read(conn, id?, now)?.row);
            }
            Ok(CompanyKeys {
                companies: Vec::new(),
                keys,
                month,
                changed_at,
                spent: total.spent,
                held: total.held,
                unknown: total.unknown,
            })
        })
    }

    pub fn save_company_key(
        &self,
        ctx: &Ctx,
        id: Option<i64>,
        settings: &KeySettings,
        seen: Option<Ms>,
    ) -> Result<i64, CoreError> {
        owner_only(ctx)?;
        if settings.save_work.is_some_and(|p| p > 100) {
            return Err(CoreError::Invalid(
                "Set the reminder to 1–100% or turn it off.".into(),
            ));
        }
        cents(settings.limits.day)?;
        cents(settings.limits.month)?;
        if !(1..=31).contains(&settings.limits.month_day) {
            return Err(CoreError::Invalid("Choose a day from 1 to 31.".into()));
        }
        if settings.name.trim().is_empty()
            || settings.name.chars().count() > 100
            || settings.name.contains(char::is_control)
        {
            return Err(CoreError::Invalid(
                "Enter a name of up to 100 characters on one line.".into(),
            ));
        }
        self.write(ctx, "save_company_key", &(id, settings, seen), |tx| {
            let text = serde_json::to_string(settings)?;
            let id = if let Some(id) = id {
                let old = read(tx.conn, id, tx.now)?.row;
                if Some(old.changed_at) != seen || old.state == KeyState::Removed {
                    return Err(changed());
                }
                let target = |s: &KeySettings| s.service.as_ref().map(|other| (other.address.clone(), other.form, other.needs_key));
                if old.settings.company != settings.company || target(&old.settings) != target(settings) {
                    return Err(CoreError::Invalid("Add a new key to change the service or address.".into()));
                }
                if old.settings.service != settings.service {
                    tx.conn.execute("UPDATE company_keys SET models=NULL, as_of=NULL WHERE id=?1", [id])?;
                }
                tx.conn.execute("UPDATE company_keys SET settings=?1, changed_at=max(changed_at+1,?2) WHERE id=?3", params![text, tx.now, id])?;
                id
            } else {
                if seen.is_some() {
                    return Err(changed());
                }
                tx.conn.execute(
                    "INSERT INTO company_keys(item,settings,state,changed_at)
                    VALUES('company.' || lower(hex(randomblob(16))),?1,'waiting',?2)",
                    params![text, tx.now],
                )?;
                tx.conn.last_insert_rowid()
            };
            tx.event("company_key.change", None, Value::Null, json!({"key_id":id}))?;
            Ok(id)
        })
    }

    pub fn company_key_state(
        &self,
        ctx: &Ctx,
        id: i64,
        seen: Ms,
        remove: bool,
        balance: Option<i64>,
        ends_in: Option<&str>,
    ) -> Result<(), CoreError> {
        owner_only(ctx)?;
        self.write(ctx, "company_key_state", &(id, seen, remove), |tx| {
            let state = if remove { "removed" } else { "saved" };
            let rows = tx.conn.execute(
                "UPDATE company_keys SET state=?1, changed_at=max(changed_at+1,?2),
                balance=?3,checked_at=?2,ends_in=CASE WHEN ?1='removed' THEN ends_in ELSE ?6 END WHERE id=?4 AND changed_at=?5 AND state!='removed'",
                params![state, tx.now, balance, id, seen, ends_in],
            )?;
            if rows != 1 {
                return Err(changed());
            }
            tx.event(
                "company_key.change",
                None,
                Value::Null,
                json!({"key_id":id,"state":state}),
            )?;
            if !remove && balance.is_some() {
                crate::account_notices::key_read(tx, &read(tx.conn, id, tx.now)?.row, true)?;
            }
            Ok(())
        })
    }

    /// What the company says is left now. Like any reading of usage it has no line in the
    /// history, and the key stays as the owner saved it. `asked` is when the company was
    /// asked: an answer that comes late never takes the place of a newer one. Says whether
    /// it was saved.
    pub fn company_key_balance(
        &self,
        id: i64,
        seen: Ms,
        asked: Ms,
        balance: i64,
    ) -> Result<bool, CoreError> {
        self.without_history(|tx| {
            // A later time than now is from before the clock was set back.
            let rows = tx.conn.execute(
                "UPDATE company_keys SET balance=?1, checked_at=?2
                 WHERE id=?3 AND changed_at=?4 AND state='saved'
                     AND (checked_at IS NULL OR checked_at<=?2 OR checked_at>?5)",
                params![balance, asked, id, seen, tx.now],
            )?;
            if rows == 1 {
                crate::account_notices::key_read(tx, &read(tx.conn, id, tx.now)?.row, true)?;
            }
            Ok(rows == 1)
        })
    }

    pub fn limit_all_keys(&self, ctx: &Ctx, month: KeyLimit, seen: Ms) -> Result<(), CoreError> {
        owner_only(ctx)?;
        self.write(ctx, "all_keys_limit", &(month, seen), |tx| {
            let rows = tx
                .conn
                .execute("UPDATE all_keys SET month_cents=?1, changed_at=max(changed_at+1,?2) WHERE id=1 AND changed_at=?3", params![cents(month)?, tx.now, seen])?;
            if rows != 1 {
                return Err(changed());
            }
            tx.event("company_key.limit", None, Value::Null, json!({"month":month}))
        })
    }

    pub fn key_models(&self, id: i64) -> Result<KeyModels, CoreError> {
        self.read(|conn| {
            let (models, as_of): (Option<String>, Option<Ms>) = conn
                .query_row(
                    "SELECT models,as_of FROM company_keys WHERE id=?1",
                    [id],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?
                .ok_or_else(changed)?;
            Ok(KeyModels {
                models: serde_json::from_str(models.as_deref().unwrap_or("[]"))?,
                as_of,
                problem: None,
            })
        })
    }

    pub fn cache_key_models(&self, id: i64, seen: Ms, list: &KeyModels) -> Result<(), CoreError> {
        self.without_history(|tx| {
            let rows = tx.conn.execute(
                "UPDATE company_keys SET models=?1,as_of=?2 WHERE id=?3 AND changed_at=?4 AND state='saved'",
                params![serde_json::to_string(&list.models)?, list.as_of, id, seen],
            )?;
            if rows != 1 {
                return Err(changed());
            }
            Ok(())
        })
    }

    pub fn pick_key_model(&self, ctx: &Ctx, id: i64, name: &str) -> Result<String, CoreError> {
        owner_only(ctx)?;
        let name = model_name(name)?;
        self.write(ctx, "pick_key_model", &(id, &name), |tx| {
            if read(tx.conn, id, tx.now)?.row.state != KeyState::Saved {
                return Err(changed());
            }
            if tx.conn.execute(
                "INSERT OR IGNORE INTO key_picks VALUES(?1,?2)",
                params![id, name],
            )? != 0
            {
                tx.event("company_key.pick", None, Value::Null, json!({"key_id":id}))?;
            }
            Ok(name.clone())
        })
    }

    pub fn key_picks(&self) -> Result<Vec<(i64, String, KeySettings)>, CoreError> {
        self.read(|conn| {
            let mut stmt = conn.prepare("SELECT k.id,p.model,k.settings FROM key_picks p JOIN company_keys k ON k.id=p.key_id WHERE k.state='saved' ORDER BY k.id,p.model")?;
            let mut rows = stmt.query([])?;
            let mut picked = Vec::new();
            while let Some(row) = rows.next()? {
                picked.push((row.get(0)?, row.get(1)?, serde_json::from_str(&row.get::<_, String>(2)?)?));
            }
            Ok(picked)
        })
    }
}

use nonlinear_wire::{ChatBill, KeyCost};

/// A request belongs to one answer. All its retries share this reservation.
pub struct Hold<'a> {
    pub key: i64,
    pub seen: Ms,
    pub said: i64,
    pub model: &'a str,
    pub likely: Option<u64>,
}

/// Millionths of a dollar available before this request reserves its estimate.
#[derive(Clone, Copy)]
pub struct Room {
    pub left: u64,
    which: &'static str,
    pub stopped: &'static str,
}

impl Room {
    pub fn exceeded(self) -> CoreError {
        CoreError::Invalid(format!(
            "This message would exceed {}. Change the limit or try again later.",
            self.which
        ))
    }
}

impl Store {
    pub fn hold(&self, ask: &Hold<'_>) -> Result<(i64, Option<Room>), CoreError> {
        self.without_history(|tx| {
            self.takes_changes()?;
            let row = read(tx.conn, ask.key, tx.now)?.row;
            if row.changed_at != ask.seen || row.state != KeyState::Saved {
                return Err(changed());
            }
            let picked: bool = tx.conn.query_row(
                "SELECT EXISTS(SELECT 1 FROM chat_said s
                JOIN chats c ON c.id=s.chat_id JOIN key_picks p ON p.model=c.model
                WHERE s.id=?1 AND c.trashed_at IS NULL AND c.program=?4
                AND p.key_id=?2 AND p.model=?3 AND ((s.state='coming' AND s.model=p.model)
                    OR (s.said_by='note' AND json_extract(c.refresh,'$.note')=s.id
                        AND json_extract(c.refresh,'$.stage')='writing')))",
                params![ask.said, ask.key, ask.model, crate::chat_tuning::tuning_name(&nonlinear_wire::ChatPlace::Key { id: ask.key })],
                |r| r.get(0),
            )?;
            if !picked {
                return Err(CoreError::Invalid("Choose the key and model again.".into()));
            }
            let recent: Option<i64> = tx.conn.query_row(
                "SELECT max(cost) FROM
                (SELECT cost FROM key_holds WHERE key_id=?1 AND model=?2 AND settled=1 AND said IS NOT NULL
                 ORDER BY id DESC LIMIT 20)",
                params![ask.key, ask.model],
                |r| r.get(0),
            )?;
            let likely = recent.map(|n| n as u64).max(ask.likely);
            let mut least: Option<Room> = None;
            let mut room = |limit, spent: u64, held: u64, which, stopped| -> Result<(), CoreError> {
                if let Some(cents) = cents(limit)? {
                    let cost = likely.ok_or_else(|| CoreError::Invalid("No price is available. Refresh the model list or choose a model with a price.".into()))?;
                    let left = (cents as u64 * 10_000).saturating_sub(spent.saturating_add(held));
                    let room = Room { left, which, stopped };
                    if cost > left || left == 0 {
                        return Err(room.exceeded());
                    }
                    if least.is_none_or(|old| left < old.left) {
                        least = Some(room);
                    }
                }
                Ok(())
            };
            room(row.settings.limits.day, row.today, row.held, "your daily limit",
                "This reply stopped at your daily limit. Change the limit to continue.")?;
            room(row.settings.limits.month, row.spent, row.held, "your monthly limit",
                "This reply stopped at your monthly limit. Change the limit to continue.")?;
            let (month, _) = shared(tx.conn)?;
            if month != KeyLimit::No {
                let all = totals(tx.conn, None, starts(tx.now, 0)?.1)?;
                room(month, all.spent, all.held, "the monthly limit for all keys",
                    "This reply stopped at the monthly limit for all keys. Change the limit to continue.")?;
            }
            tx.conn.execute(
                "INSERT INTO key_holds(key_id,model,said,at,held) VALUES(?1,?2,?3,?4,?5)",
                params![ask.key, ask.model, ask.said, tx.now, likely.map(|n| n.min(9_007_199_254_740_991) as i64)],
            )?;
            Ok((tx.conn.last_insert_rowid(), least))
        })
    }

    /// None means every attempt was refused before a model answered.
    pub fn settle(&self, hold: i64, bill: Option<ChatBill>) -> Result<(), CoreError> {
        self.without_history(|tx| {
            if let Some(bill) = bill {
                let cost = match bill.cost {
                    KeyCost::Reported(n) | KeyCost::Estimated(n) => Some(n as i64),
                    KeyCost::Unknown => None,
                };
                let changed = tx.conn.execute(
                    "UPDATE key_holds SET settled=1,cost=?1,reported=?2,input=?3,output=?4
                    WHERE id=?5 AND key_id=?6 AND settled=0",
                    params![
                        cost,
                        matches!(bill.cost, KeyCost::Reported(_)),
                        bill.input.map(|n| n as i64),
                        bill.output.map(|n| n as i64),
                        hold,
                        bill.key_id
                    ],
                )?;
                if changed == 1 && cost.is_some() {
                    let row = read(tx.conn, bill.key_id, tx.now)?.row;
                    crate::account_notices::key_read(tx, &row, false)?;
                }
            } else {
                tx.conn.execute(
                    "UPDATE key_holds SET settled=1,cost=0,said=NULL WHERE id=?1 AND settled=0",
                    [hold],
                )?;
            }
            Ok(())
        })
    }
}
