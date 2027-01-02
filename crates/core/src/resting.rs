//! A reading can lengthen an existing claim. It never moves one. Keep the
//! promised reset even when the next look fails or the Mac sleeps through it.
use crate::{
    Allowance, AllowanceHolds, AllowanceLeft, CoreError, MayBegin, Ms, NotKnownWhy, Store, Tx,
    accounts, asks, claims, crew_talk, issues::issue_name, may_begin,
};
use nonlinear_wire::{CrewPlan, PlanLeft};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

const FRESH: Ms = 20 * 60_000;
const HOUR: Ms = 3_600_000;

// A single window can prevent a return even when another one has a reset.
fn exhausted(one: &Allowance, model: &str, family: &str, now: Ms) -> bool {
    !one.costs_money
        && matches!(
            may_begin(
                std::slice::from_ref(one),
                model,
                family,
                false,
                100,
                false,
                now
            ),
            MayBegin::NoRoom { .. }
        )
}

/// First ask about actual exhaustion, then about the owner's early warning.
/// A paid fallback is never permission to spend money.
pub fn plan_left(
    all: &[Allowance],
    model: Option<&str>,
    family: &str,
    paid_on: bool,
    nearly: Option<u8>,
    now: Ms,
) -> PlanLeft {
    let model = model.unwrap_or_default();
    let check = |windows: &[Allowance], share| {
        may_begin(
            windows,
            model,
            family,
            false,
            share,
            paid_on && share == 100,
            now,
        )
    };
    let find = |name: &str| {
        all.iter()
            .filter(|a| {
                a.name == name
                    && a.holds == AllowanceHolds::Together
                    && a.models.covers(model, family, false)
            })
            .min_by_key(|a| a.costs_money)
    };
    let fine = match check(all, 100) {
        MayBegin::NoRoom {
            allowance,
            starts_anew,
            ..
        }
        | MayBegin::WouldCost {
            allowance,
            starts_anew,
        } => {
            if find(&allowance).is_some_and(|a| a.costs_money) && !paid_on {
                return PlanLeft::Unknown(NotKnownWhy::PaidKey);
            }
            // If two included windows are empty, both must start anew.
            let last = all
                .iter()
                .filter(|a| exhausted(a, model, family, now))
                // No return time is certain if any of them has none.
                .max_by_key(|a| (a.starts_anew.is_none(), a.starts_anew));
            return PlanLeft::Out {
                allowance: Some(last.map_or(allowance, |a| a.name.clone())),
                starts_anew: last.map_or(starts_anew, |a| a.starts_anew),
            };
        }
        MayBegin::NotTold => Err(NotKnownWhy::NotTold),
        MayBegin::NoAnswer(why) => Err(NotKnownWhy::NoAnswer(why)),
        MayBegin::Yes { tightest, .. } => Ok(tightest),
    };
    // A known low window still counts if another window didn't answer.
    if let Some(share) = nearly
        && !fine.as_ref().is_ok_and(|a| a.costs_money)
        && let MayBegin::NoRoom { allowance, .. } | MayBegin::WouldCost { allowance, .. } =
            check(all, share)
        && let Some(one) = find(&allowance)
        && !one.costs_money
    {
        return PlanLeft::Nearly(one.clone());
    }
    let fine = match fine {
        Ok(one) => one,
        Err(why) => return PlanLeft::Unknown(why),
    };
    if let Some(why) = all.iter().find_map(|a| match &a.left {
        left if a.holds == AllowanceHolds::Together
            && !a.costs_money
            && a.models.covers(model, family, false)
            && left.fraction().is_none() =>
        {
            Some(match left {
                AllowanceLeft::NotKnown(why) => why.clone(),
                _ => NotKnownWhy::NotTold,
            })
        }
        _ => None,
    }) {
        return PlanLeft::Unknown(why);
    }
    PlanLeft::Fine(fine)
}

// Only current runs. The setting goes away with the last rest. The event of
// each claim keeps the history, including after a new reading.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
struct Rest {
    crew: i64,
    session: String,
    account: String,
    model: Option<String>,
    at: Ms,
    allowance: Option<String>,
    until: Option<Ms>,
    notice: Option<i64>,
    awake: bool,
}

impl Rest {
    // A hook can report a limit before it tells us the run’s model.
    fn covers_run(&self, model: Option<&str>) -> bool {
        self.allowance.is_none() && self.model.is_none() || self.model.as_deref() == model
    }

    fn current_at(&self, now: Ms) -> bool {
        self.until
            .map_or_else(|| now - self.at < FRESH, |reset| reset > now)
    }
}

fn current(conn: &Connection) -> Result<Vec<Rest>, CoreError> {
    let saved: Option<String> = conn
        .prepare_cached("SELECT value FROM settings WHERE key='crew.rest'")?
        .query_row([], |r| r.get(0))
        .optional()?;
    Ok(saved
        .map(|s| serde_json::from_str(&s))
        .transpose()?
        .unwrap_or_default())
}

fn keep(tx: &Tx, rests: &[Rest]) -> Result<(), CoreError> {
    if rests.is_empty() {
        tx.conn
            .execute("DELETE FROM settings WHERE key='crew.rest'", [])?;
    } else {
        tx.conn.execute(
            "INSERT INTO settings(key,value) VALUES('crew.rest',?1)
            ON CONFLICT(key) DO UPDATE SET value=excluded.value",
            [serde_json::to_string(rests)?],
        )?;
    }
    Ok(())
}

pub(crate) fn model_of(conn: &Connection, session: &str) -> Result<Option<String>, CoreError> {
    Ok(conn
        .prepare_cached(
            "SELECT model FROM run_models WHERE run=(
        SELECT coalesce(program_run,external_id) FROM sessions WHERE id=?1)
        AND model IS NOT NULL ORDER BY id DESC LIMIT 1",
        )?
        .query_row([session], |r| r.get(0))
        .optional()?)
}

/// How hard the program of a shift thinks, as it said it last.
pub(crate) fn effort_of(conn: &Connection, session: &str) -> Result<Option<String>, CoreError> {
    Ok(conn
        .prepare_cached(
            "SELECT effort FROM run_models WHERE run=(
        SELECT coalesce(program_run,external_id) FROM sessions WHERE id=?1)
        AND effort IS NOT NULL ORDER BY id DESC LIMIT 1",
        )?
        .query_row([session], |r| r.get(0))
        .optional()?)
}

fn reading(
    conn: &Connection,
    account: &str,
    model: Option<&str>,
    family: &str,
    nearly: Option<u8>,
    now: Ms,
) -> Result<PlanLeft, CoreError> {
    let Some(known) = Store::allowances_at(conn, account, now)? else {
        return Ok(PlanLeft::Unknown(NotKnownWhy::NotTold));
    };
    if now - known.at > FRESH {
        return Ok(PlanLeft::Unknown(NotKnownWhy::Stale));
    }
    Ok(plan_left(
        &known.allowances,
        model,
        family,
        false,
        nearly,
        now,
    ))
}

fn long(at: Ms, until: Option<Ms>, hours: Option<u32>) -> bool {
    hours
        .zip(until)
        .is_some_and(|(h, t)| t.saturating_sub(at) > i64::from(h) * HOUR)
}

pub(crate) fn for_session(
    conn: &Connection,
    crew: i64,
    session: &str,
    now: Ms,
    nearly: Option<u8>,
) -> Result<PlanLeft, CoreError> {
    let Some(run) = accounts::for_session(conn, crew, session)? else {
        return Ok(PlanLeft::Unknown(NotKnownWhy::NotTold));
    };
    let account = accounts::key(run.which());
    let model = model_of(conn, session)?;
    if unnamed(&current(conn)?, &account, model.as_deref(), session, now) {
        return Ok(PlanLeft::Out {
            allowance: None,
            starts_anew: None,
        });
    }
    reading(conn, &account, model.as_deref(), run.family(), nearly, now)
}

fn unnamed(rests: &[Rest], account: &str, model: Option<&str>, session: &str, now: Ms) -> bool {
    rests.iter().any(|r| {
        r.allowance.is_none()
            && r.current_at(now)
            && r.account == account
            && (r.session == session && r.model.is_none()
                || r.model
                    .as_deref()
                    .zip(model)
                    .is_some_and(|(a, b)| a.eq_ignore_ascii_case(b)))
    })
}

pub(crate) const LIMIT: &str = "The program reported a limit without naming the allowance. Keep your issues and wait for a new reading before taking more work.";

pub(crate) fn check_new(tx: &Tx, crew: i64, session: &str) -> Result<(), CoreError> {
    let all = current(tx.conn)?;
    if all.iter().any(|r| r.allowance.is_none())
        && let Some(run) = accounts::for_session(tx.conn, crew, session)?
        && unnamed(
            &all,
            &accounts::key(run.which()),
            model_of(tx.conn, session)?.as_deref(),
            session,
            tx.now,
        )
    {
        return Err(CoreError::StandDown {
            code: crate::StandDownCode::Paused,
            message: LIMIT.into(),
            detail: json!({"limit":true}),
        });
    }
    Ok(())
}

pub(crate) fn hears_only_owner(
    conn: &Connection,
    crew: i64,
    now: Ms,
    nearly: Option<u8>,
) -> Result<bool, CoreError> {
    // An unclaimed, self-started session can hear messages too.
    let mut q = conn.prepare_cached(
        "SELECT id FROM sessions WHERE crew_id=?1 AND ended_at IS NULL
         AND run_ended_at IS NULL AND expires_at>=?2",
    )?;
    for id in q.query_map((crew, now), |r| r.get::<_, String>(0))? {
        if matches!(
            for_session(conn, crew, &id?, now, nearly)?,
            PlanLeft::Nearly(_) | PlanLeft::Out { .. }
        ) {
            return Ok(true);
        }
    }
    Ok(false)
}

pub(crate) fn crew_plan(
    conn: &Connection,
    crew: i64,
    now: Ms,
) -> Result<Option<CrewPlan>, CoreError> {
    let session: Option<(String, Ms)> = conn
        .prepare_cached(&format!(
            "SELECT id,last_heard FROM sessions WHERE crew_id=?1 AND {}
         ORDER BY last_heard DESC, rowid DESC LIMIT 1",
            claims::ON_SHIFT
        ))?
        .query_row((crew, now), |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()?;
    let Some((session, heard)) = session else {
        return Ok(None);
    };
    let Some(run) = accounts::for_session(conn, crew, &session)? else {
        return Ok(None);
    };
    let account = accounts::key(run.which());
    let model = model_of(conn, &session)?;
    let numbers = crew_talk::settings(conn)?.numbers;
    let rests = current(conn)?;
    let rest = rests.iter().find(|r| {
        r.session == session
            && r.account == account
            && r.covers_run(model.as_deref())
            && !r.awake
            && heard <= r.at
            && r.current_at(now)
    });
    let left = if let Some(r) = rest {
        PlanLeft::Out {
            allowance: r.allowance.clone(),
            starts_anew: r.until,
        }
    } else if unnamed(&rests, &account, model.as_deref(), &session, now) {
        PlanLeft::Out {
            allowance: None,
            starts_anew: None,
        }
    } else {
        reading(
            conn,
            &account,
            model.as_deref(),
            run.family(),
            numbers.nearly,
            now,
        )?
    };
    Ok(Some(CrewPlan {
        family: run.family().into(),
        account: run.label,
        left,
        model,
        resting: rest.is_some(),
        out_of_plan: rest.is_some_and(|r| long(r.at, r.until, numbers.out_after)),
    }))
}

/// Called in the transaction saving the reading. No other writer can take
/// a claim between seeing the limit and extending the deadline.
pub(crate) fn read(tx: &Tx, account: &str, all: &[Allowance]) -> Result<(), CoreError> {
    let mut rests = current(tx.conn)?;
    let before = rests.clone();
    let mut q = tx.conn.prepare_cached(&format!(
        "SELECT sessions.id,c.id FROM sessions JOIN crew c ON c.id=sessions.crew_id
        WHERE c.trashed_at IS NULL AND {} AND (sessions.account IS NULL OR sessions.account=?2)",
        claims::ON_SHIFT
    ))?;
    let mut rows = q.query((tx.now, account))?;
    while let Some(row) = rows.next()? {
        let crew = row.get(1)?;
        let session: String = row.get(0)?;
        let Some(run) = accounts::for_session(tx.conn, crew, &session)? else {
            continue;
        };
        if accounts::key(run.which()) != account {
            continue;
        }
        let model = model_of(tx.conn, &session)?;
        let family = run.family();
        let left = plan_left(all, model.as_deref(), family, false, None, tx.now);
        let old = rests.iter().position(|r| r.session == session);
        let PlanLeft::Out {
            allowance,
            starts_anew: until,
        } = left
        else {
            if let Some(i) = old
                && matches!(left, PlanLeft::Fine(_))
                && rests[i].account == account
                && rests[i].covers_run(model.as_deref())
                && rests[i].current_at(tx.now)
                && rests[i].allowance.as_ref().is_none_or(|name| {
                    all.iter().any(|a| {
                        &a.name == name
                            && a.models
                                .covers(model.as_deref().unwrap_or_default(), family, false)
                    })
                })
            {
                finish(tx, &rests.remove(i), true)?;
            }
            continue;
        };
        let mut rest = Rest {
            crew,
            session,
            account: account.into(),
            model,
            at: tx.now,
            allowance,
            until,
            notice: None,
            awake: false,
        };
        if let Some(i) = old {
            let previous = &rests[i];
            let same = previous.account == rest.account
                && previous.model == rest.model
                && previous.allowance == rest.allowance
                && previous.current_at(tx.now)
                // One previous reset cannot speak for several exhausted windows.
                && (until.is_some() || previous.until.is_none() || !all.iter().any(|a|
                    Some(&a.name) != rest.allowance.as_ref()
                    && exhausted(a, rest.model.as_deref().unwrap_or_default(), family, tx.now)));
            if same
                && previous
                    .until
                    .is_some_and(|reset| until.is_none_or(|new| reset >= new))
            {
                // Only this same uninterrupted exhaustion can keep a promised reset.
                continue;
            }
            let previous = rests.remove(i);
            if same {
                rest.notice = previous.notice;
                if until.is_some() {
                    rest.at = previous.at;
                }
                rest.awake = previous.awake;
            } else {
                finish(
                    tx,
                    &previous,
                    !previous.awake && previous.current_at(tx.now),
                )?;
                rest.awake = previous.awake
                    && previous.allowance.is_none()
                    && previous.account == rest.account
                    && previous.model == rest.model;
            }
        }
        if !rest.awake
            && let Some(reset) = rest.until
        {
            let end = reset.saturating_add(tx.limits.quiet);
            tx.conn.execute(
                "UPDATE sessions SET expires_at=max(expires_at,?1) WHERE id=?2",
                params![end, rest.session],
            )?;
            for claim in claims::held_by(tx.conn, &rest.session)? {
                if tx.conn.execute(
                    "UPDATE claims SET expires_at=?1 WHERE id=?2 AND expires_at<?1",
                    [end, claim.id],
                )? > 0
                {
                    tx.event(
                        "claim.rest",
                        Some(claim.issue),
                        Value::Null,
                        json!({"claim":claim.id,"crew":crew,"until":reset,"expires_at":end}),
                    )?;
                }
            }
        }
        ask(tx, &mut rest, &rests)?;
        rests.push(rest);
    }
    if before != rests {
        keep(tx, &rests)?;
    }
    Ok(())
}

fn ask(tx: &Tx, rest: &mut Rest, others: &[Rest]) -> Result<(), CoreError> {
    if rest.awake
        || rest.notice.is_some()
        || others
            .iter()
            .any(|r| r.crew == rest.crew && r.notice.is_some())
        || !long(
            rest.at,
            rest.until,
            crew_talk::settings(tx.conn)?.numbers.out_after,
        )
    {
        return Ok(());
    }
    let claims = claims::held_by(tx.conn, &rest.session)?;
    let Some(first) = claims.first() else {
        return Ok(());
    };
    let ids = claims
        .iter()
        .map(|c| issue_name(tx.conn, c.issue))
        .collect::<Result<Vec<_>, _>>()?;
    let text = format!(
        "{} is out of plan. Leave {} with this agent or give the work to someone else in Crew?",
        first.name,
        ids.join(", ")
    );
    rest.notice = Some(asks::add_notice_returning_id(tx, &text, tx.now)?);
    Ok(())
}

fn finish(tx: &Tx, rest: &Rest, early: bool) -> Result<(), CoreError> {
    if let Some(id) = rest.notice
        && tx.conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM asks WHERE id=?1 AND closed_at IS NULL)",
            [id],
            |r| r.get::<_, bool>(0),
        )?
    {
        asks::close_notice(tx, id, "The work no longer needs to wait.")?;
    }
    if early && let Some(reset) = rest.until {
        let previous = reset.saturating_add(tx.limits.quiet);
        let fresh = tx.now + claims::limit_of(tx, &rest.session)?;
        for (table, key) in claims::TIMED {
            let sql = format!(
                "UPDATE {table} SET expires_at=?1 WHERE {key}=?2
                AND expires_at=?3 AND ended_at IS NULL"
            );
            tx.conn
                .execute(&sql, params![fresh, rest.session, previous])?;
        }
    }
    Ok(())
}

/// A repeated reading of the same exhausted window must not silence a working run again.
pub(crate) fn active(tx: &Tx, session: &str, sign: crate::Sign) -> Result<bool, CoreError> {
    let mut rests = current(tx.conn)?;
    if let Some(i) = rests.iter().position(|r| r.session == session) {
        let rest = &mut rests[i];
        // A request to claim work can itself be refused. It doesn't show that
        // the program resumed. A working hook or a changed file does.
        if rest.allowance.is_none() && matches!(sign, crate::Sign::Hook | crate::Sign::FileChange) {
            rests.remove(i);
            keep(tx, &rests)?;
            return Ok(true);
        }
        if rest.awake {
            return Ok(true);
        }
        // The companion reports an open process every minute, including while
        // the agent sleeps. Only activity by the agent ends its rest.
        if sign == crate::Sign::Running {
            return Ok(false);
        }
        finish(tx, rest, true)?;
        rest.notice = None;
        rest.awake = true;
        keep(tx, &rests)?;
    }
    Ok(true)
}

pub(crate) fn clock(tx: &Tx) -> Result<(), CoreError> {
    let rests = current(tx.conn)?;
    if rests.is_empty() {
        return Ok(());
    }
    // An earlier session can become eligible when the threshold changes,
    // while a later session of the same agent already has a question.
    let asked: Vec<_> = rests
        .iter()
        .filter(|r| r.notice.is_some())
        .map(|r| r.crew)
        .collect();
    let mut kept = Vec::new();
    let mut changed = false;
    for mut rest in rests {
        let live: bool = tx
            .conn
            .prepare_cached(
                "SELECT EXISTS(SELECT 1 FROM sessions WHERE id=?1 AND ended_at IS NULL
             AND run_ended_at IS NULL AND expires_at>=?2)",
            )?
            .query_row(params![rest.session, tx.now], |r| r.get(0))?;
        let reset = rest.until.is_some_and(|t| t <= tx.now);
        let moved = live
            && accounts::for_session(tx.conn, rest.crew, &rest.session)?
                .is_none_or(|run| accounts::key(run.which()) != rest.account);
        if (reset && rest.awake)
            || moved
            || !live
            || rest.until.is_none() && !rest.current_at(tx.now)
        {
            finish(tx, &rest, !reset && live && !rest.awake)?;
            changed = true;
        } else {
            let notice = rest.notice;
            if notice.is_some()
                && (reset
                    || !long(
                        rest.at,
                        rest.until,
                        crew_talk::settings(tx.conn)?.numbers.out_after,
                    )
                    || claims::held_by(tx.conn, &rest.session)?.is_empty())
            {
                finish(tx, &rest, false)?;
                rest.notice = None;
            } else if !reset && notice.is_none() && !asked.contains(&rest.crew) {
                ask(tx, &mut rest, &kept)?;
            }
            changed |= notice != rest.notice;
            kept.push(rest);
        }
    }
    if changed {
        keep(tx, &kept)?;
    }
    Ok(())
}

impl Store {
    /// A hook names a run. Another run of the same agent may use another account.
    pub fn reported_account(
        &self,
        crew: i64,
        at: &crate::Spot,
    ) -> Result<Option<crate::WhichAccount>, CoreError> {
        self.read(|conn| {
            let Some(session) = crate::runs::known_run(conn, crew, at)? else {
                return Ok(None);
            };
            let Some(rest) = current(conn)?.into_iter().find(|r| r.session == session.id) else {
                return Ok(None);
            };
            Ok(accounts::all(conn)?
                .into_iter()
                .map(|a| a.which())
                .find(|which| accounts::key(*which) == rest.account))
        })
    }
}

pub(crate) fn reported(tx: &Tx, crew: i64, session: &str) -> Result<(), CoreError> {
    let mut rests = current(tx.conn)?;
    let account: Option<String> =
        tx.conn
            .query_row("SELECT account FROM sessions WHERE id=?1", [session], |r| {
                r.get(0)
            })?;
    let Some(account) = account else {
        return Ok(());
    };
    if let Some(i) = rests.iter().position(|r| r.session == session) {
        if !rests[i].awake && rests[i].current_at(tx.now) {
            return Ok(());
        }
        finish(tx, &rests.remove(i), false)?;
    }
    rests.push(Rest {
        crew,
        session: session.into(),
        account,
        model: model_of(tx.conn, session)?,
        at: tx.now,
        allowance: None,
        until: None,
        notice: None,
        awake: false,
    });
    keep(tx, &rests)?;
    tx.event(
        "run.limit",
        None,
        Value::Null,
        json!({"crew":crew,"session":session}),
    )
}
