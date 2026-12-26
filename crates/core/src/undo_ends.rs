//! What somebody has begun since a change, and what taking that change back would end: a claim,
//! and that an issue is stuck.
//!
//! Neither is a field that has another value now, so the edits that take something back don't
//! notice. They only find a status that fits what it was.

use rusqlite::Connection;
use serde_json::json;

use crate::edit_events::name_of;
use crate::stuck::{Stuck, stuck_now};
use crate::views::shown;
use crate::{Actor, ChangedSince, CoreError, Field, given_back};

/// What a sentence calls a claim. It has no field.
const CLAIM: &str = "claim";

/// The marks of the issues that a step is about, from before anything of it goes back.
pub(crate) struct Marks(Vec<(i64, Stuck)>);

impl Marks {
    /// Without those that the step has put there itself. Taking them away is what is asked for.
    pub(crate) fn of(conn: &Connection, step: &[i64]) -> Result<Marks, CoreError> {
        let step = json!(step).to_string();
        let mut statement = conn.prepare(
            "SELECT DISTINCT issue_id FROM events
             WHERE id IN (SELECT value FROM json_each(?1)) AND issue_id IS NOT NULL",
        )?;
        let issues = statement
            .query_map([&step], |r| r.get(0))?
            .collect::<Result<Vec<i64>, _>>()?;
        let mut its_own = conn.prepare(
            "SELECT after -> 'fields' -> ?3 FROM events
             WHERE id IN (SELECT value FROM json_each(?1)) AND issue_id = ?2
               AND after -> 'fields' ->> ?3 IS NOT NULL",
        )?;
        let mut marks = Vec::new();
        for issue in issues {
            let Some(stuck) = stuck_now(conn, issue)? else {
                continue;
            };
            let name = name_of(Field::NotStuck);
            let own = its_own
                .query_map((&step, issue, name), |r| r.get::<_, String>(0))?
                .collect::<Result<Vec<_>, _>>()?;
            let is_it =
                |own: &String| serde_json::from_str(own).is_ok_and(|own: Stuck| own == stuck);
            if !own.iter().any(is_it) {
                marks.push((issue, stuck));
            }
        }
        Ok(Marks(marks))
    }

    /// Those that are gone now.
    pub(crate) fn gone(
        self,
        conn: &Connection,
        called: impl Fn(i64) -> Result<String, CoreError>,
    ) -> Result<Vec<ChangedSince>, CoreError> {
        let mut gone = Vec::new();
        for (issue, stuck) in self.0 {
            if stuck_now(conn, issue)?.is_some() {
                continue;
            }
            let what = called(issue)?;
            gone.push(ChangedSince {
                also: Some(format!("{what} is stuck by now, and wouldn't be any more.")),
                what,
                field: Some(Field::NotStuck),
                called: Field::NotStuck.called().into(),
                now: Some(given_back(&stuck.reason)),
                back: None,
                by: Some(shown(conn, stuck.by)?),
                at: Some(stuck.at),
            });
        }
        Ok(gone)
    }
}

/// A claim that has just ended.
pub(crate) struct Ended {
    pub issue: i64,
    pub crew: i64,
    pub said: ChangedSince,
}

/// The claims that ended after this event.
pub(crate) fn claims_over(
    conn: &Connection,
    after: i64,
    called: impl Fn(i64) -> Result<String, CoreError>,
) -> Result<Vec<Ended>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT claims.issue_id, claims.crew_id, claims.kind = 'check', claims.started_at
         FROM events JOIN claims ON claims.id = before ->> 'claim'
         WHERE events.id > ?1 AND events.kind = 'claim.end' ORDER BY events.id",
    )?;
    let mut rows = statement.query([after])?;
    let mut over = Vec::new();
    while let Some(row) = rows.next()? {
        let (issue, crew, checks): (i64, i64, bool) = (row.get(0)?, row.get(1)?, row.get(2)?);
        let name = shown(conn, Actor::Crew(crew).author()?)?;
        let what = called(issue)?;
        let (does, now) = match checks {
            true => ("checks", format!("{name}, to check it")),
            false => ("works on", name.clone()),
        };
        over.push(Ended {
            issue,
            crew,
            said: ChangedSince {
                also: Some(format!("{name} {does} {what} by now, and that would end.")),
                what,
                field: None,
                called: CLAIM.into(),
                now: Some(now),
                back: None,
                by: Some(name),
                at: Some(row.get(3)?),
            },
        });
    }
    Ok(over)
}

/// Whether that is a claim that ended.
pub(crate) fn is_a_claim(one: &ChangedSince) -> bool {
    one.field.is_none() && one.called == CLAIM
}
