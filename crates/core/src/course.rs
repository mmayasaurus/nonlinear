//! How the issues of a project stood on earlier days, by its history. Each issue begins with what it is today,
//! and every change since then is taken off again, the newest first: an edit keeps what was there before it.

use std::collections::HashMap;

use jiff::civil::Date;
use jiff::tz::TimeZone;
use jiff::{ToSpan, civil::Weekday};
use nonlinear_wire::{CoursePoint, CourseWhich, ProjectCourse};
use rusqlite::Connection;
use serde_json::json;

use crate::days::{beginning_of, day_of};
use crate::{CoreError, Ms, Store};

/// So many weeks are drawn at most.
const WEEKS: i32 = 26;

impl Store {
    /// The course of a project from week to week, up to today.
    pub fn project_course(&self, project: i64) -> Result<ProjectCourse, CoreError> {
        let now = self.now();
        self.read(|conn| course(conn, project, now, &TimeZone::system()))
    }

    /// The issues behind one number of that course.
    pub fn project_day(
        &self,
        project: i64,
        day: &str,
        which: CourseWhich,
    ) -> Result<Vec<String>, CoreError> {
        let zone = TimeZone::system();
        let today = day_of(self.now(), &zone);
        let ends = day
            .parse::<Date>()
            .ok()
            .and_then(|day| end_of(day, today, &zone))
            .ok_or_else(|| CoreError::Invalid("Write the day as in 2026-12-31.".into()))?;
        self.read(|conn| {
            let trashings = trashings(conn)?;
            let mut found = Vec::new();
            for mut one in all(conn, project)? {
                let stands = one.at(ends, &trashings);
                let fits = match which {
                    CourseWhich::All => stands.is_some(),
                    CourseWhich::Begun => stands == Some(Stands::Begun),
                    CourseWhich::Done => stands == Some(Stands::Done),
                    CourseWhich::NotBegun => stands == Some(Stands::Waits),
                    CourseWhich::Open => stands.is_some() && stands != Some(Stands::Done),
                };
                if fits {
                    found.push(one.name);
                }
            }
            Ok(found)
        })
    }
}

/// The first moment after a day. Today has no end yet: a clock that was put back leaves changes behind that
/// seem to come later, and they count now.
fn end_of(day: Date, today: Option<Date>, zone: &TimeZone) -> Option<Ms> {
    if Some(day) >= today {
        return Some(Ms::MAX);
    }
    beginning_of(day.checked_add(1.day()).ok()?, zone)
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Stands {
    Waits,
    Begun,
    Done,
}

/// What an issue was before a change.
struct Was {
    at: Ms,
    status: Option<(String, Option<Ms>)>,
    here: Option<bool>,
    trashed: Option<bool>,
    team: Option<i64>,
}

/// When a team went into the trash and came back, the newest first: from when on, and whether it lay there.
type Trashings = HashMap<i64, Vec<(Ms, bool)>>;

struct One {
    id: i64,
    /// Its ID of today.
    name: String,
    team: i64,
    created_at: Ms,
    /// Its last import. What it was before that is in no event, apart from when it was finished.
    imported_at: Option<Ms>,
    kind: String,
    finished_at: Option<Ms>,
    here: bool,
    trashed: bool,
    /// The oldest first, so that the newest is taken off the end.
    past: Vec<Was>,
}

impl One {
    // Moving an old issue here today doesn't give the project its earlier weeks.
    fn first_here(&self) -> Ms {
        let mut here = self.here;
        let mut first = self.created_at;
        for change in self.past.iter().rev() {
            if let Some(before) = change.here {
                if here && !before {
                    first = change.at;
                }
                here = before;
            }
        }
        if here { self.created_at } else { first }
    }

    /// How it stood right before a moment. Each time an earlier one than before. Nothing if it wasn't in the
    /// project, or counts nowhere.
    fn at(&mut self, moment: Ms, trashings: &Trashings) -> Option<Stands> {
        while let Some(was) = self.past.pop_if(|was| was.at >= moment) {
            if let Some((kind, finished_at)) = was.status {
                (self.kind, self.finished_at) = (kind, finished_at);
            }
            self.here = was.here.unwrap_or(self.here);
            self.trashed = was.trashed.unwrap_or(self.trashed);
            self.team = was.team.unwrap_or(self.team);
        }
        let team_trashed = trashings
            .get(&self.team)
            .and_then(|all| all.iter().find(|(from, _)| *from < moment))
            .is_some_and(|(_, trashed)| *trashed);
        if self.created_at >= moment || !self.here || self.trashed || team_trashed {
            return None;
        }
        if self.imported_at.is_some_and(|at| moment <= at)
            && self.finished_at.is_none_or(|at| at >= moment)
        {
            return Some(Stands::Waits);
        }
        match &*self.kind {
            "done" => Some(Stands::Done),
            "canceled" | "duplicate" => None,
            "progress" | "review" | "needs_check" => Some(Stands::Begun),
            _ => Some(Stands::Waits),
        }
    }
}

/// Every issue that is in the project, or was once.
fn all(conn: &Connection, project: i64) -> Result<Vec<One>, CoreError> {
    let mut query = conn.prepare_cached(
        "SELECT i.id, i.created_at, (SELECT max(at) FROM import_issues WHERE issue_id = i.id), s.kind,
             i.finished_at, i.project_id IS ?1, i.trashed_at IS NOT NULL, t.prefix || '-' || i.number, t.id
         FROM issues i JOIN statuses s ON s.id = i.status_id JOIN teams t ON t.id = i.team_id
         WHERE i.emptied_at IS NULL AND (i.project_id = ?1 OR i.id IN (
             -- Said as the index `project_moves` says it.
             SELECT issue_id FROM events WHERE kind IN ('issue.project','issue.team')
             AND coalesce(before -> 'fields' ->> 'project', before ->> 'project') = ?1))
         ORDER BY i.id",
    )?;
    let mut found: Vec<One> = query
        .query_map([project], |r| {
            Ok(One {
                id: r.get(0)?,
                created_at: r.get(1)?,
                imported_at: r.get(2)?,
                kind: r.get(3)?,
                finished_at: r.get(4)?,
                here: r.get(5)?,
                trashed: r.get(6)?,
                name: r.get(7)?,
                team: r.get(8)?,
                past: Vec::new(),
            })
        })?
        .collect::<Result<_, _>>()?;
    let ids: Vec<i64> = found.iter().map(|one| one.id).collect();
    let mut query = conn.prepare_cached(
        "SELECT e.issue_id, e.at, e.kind,
             CASE e.kind WHEN 'issue.status' THEN e.before ->> 'kind'
                 WHEN 'issue.team' THEN (SELECT kind FROM statuses WHERE id = e.before ->> 'status') END,
             CASE e.kind WHEN 'issue.status' THEN e.before ->> '$.fields.status.finished_at'
                 WHEN 'issue.team' THEN e.before ->> 'finished_at' END,
             CASE e.kind WHEN 'issue.project' THEN e.before ->> '$.fields.project'
                 WHEN 'issue.team' THEN e.before ->> 'project' END IS ?2,
             CASE e.kind WHEN 'issue.team' THEN e.before ->> 'team' END
         FROM json_each(?1) these CROSS JOIN events e ON e.issue_id = these.value
         WHERE e.kind IN ('issue.status','issue.project','issue.team','issue.trash','issue.put_back')
         ORDER BY e.id",
    )?;
    let mut rows = query.query((json!(ids).to_string(), project))?;
    while let Some(r) = rows.next()? {
        let id: i64 = r.get(0)?;
        let Ok(at) = found.binary_search_by_key(&id, |one| one.id) else {
            continue;
        };
        let kind: String = r.get(2)?;
        let is_moved = matches!(&*kind, "issue.project" | "issue.team");
        let is_trash = matches!(&*kind, "issue.trash" | "issue.put_back");
        found[at].past.push(Was {
            at: r.get(1)?,
            status: match &*kind {
                "issue.status" | "issue.team" => {
                    let was: Option<String> = r.get(3)?;
                    Some((was.unwrap_or_default(), r.get(4)?))
                }
                _ => None,
            },
            here: is_moved.then(|| r.get(5)).transpose()?,
            trashed: is_trash.then_some(kind == "issue.put_back"),
            team: r.get(6)?,
        });
    }
    Ok(found)
}

fn trashings(conn: &Connection) -> Result<Trashings, CoreError> {
    let mut query = conn.prepare_cached(
        "SELECT after ->> 'team', at, kind = 'team.trash' FROM events
         WHERE kind IN ('team.trash', 'team.put_back') AND after ->> 'team' IS NOT NULL ORDER BY id DESC",
    )?;
    let mut rows = query.query([])?;
    let mut all = Trashings::new();
    while let Some(r) = rows.next()? {
        all.entry(r.get(0)?)
            .or_default()
            .push((r.get(1)?, r.get(2)?));
    }
    Ok(all)
}

/// When the project had which state, the newest first: from when on, and whether it was running.
fn running(conn: &Connection, project: i64) -> Result<Vec<(Ms, bool)>, CoreError> {
    let mut state: String =
        conn.query_row("SELECT state FROM projects WHERE id = ?1", [project], |r| {
            r.get(0)
        })?;
    let mut query = conn.prepare_cached(
        // Said as the index `edits_of_project` says it.
        "SELECT at, before -> 'fields' ->> 'state' FROM events
         WHERE kind GLOB 'project.*' AND kind = 'project.state' AND after ->> 'project' = ?1 ORDER BY id DESC",
    )?;
    let mut rows = query.query([project])?;
    let mut spans = Vec::new();
    // No span begins after the one that follows it, also if the clock was put back.
    let mut next = Ms::MAX;
    while let Some(r) = rows.next()? {
        next = next.min(r.get(0)?);
        spans.push((next, state == "started"));
        state = r.get::<_, Option<String>>(1)?.unwrap_or_default();
    }
    spans.push((Ms::MIN, state == "started"));
    Ok(spans)
}

// The intervals are newest first. A pause for even part of a week excludes it.
fn rested(spans: &[(Ms, bool)], since: Ms, until: Ms) -> bool {
    let mut end = Ms::MAX;
    spans.iter().any(|(from, runs)| {
        let touches = *from < until && end > since;
        end = *from;
        touches && !runs
    })
}

fn course(
    conn: &Connection,
    project: i64,
    now: Ms,
    zone: &TimeZone,
) -> Result<ProjectCourse, CoreError> {
    let mut issues = all(conn, project)?;
    let emptied = conn.query_row(
        "SELECT emptied FROM projects WHERE id = ?1",
        [project],
        |r| r.get(0),
    )?;
    let nothing = ProjectCourse {
        whole_weeks: 0,
        points: Vec::new(),
        begun_known_from: None,
        emptied,
    };
    let (Some(today), Some(first)) = (
        day_of(now, zone),
        issues
            .iter()
            .map(One::first_here)
            .min()
            .and_then(|at| day_of(at, zone)),
    ) else {
        return Ok(nothing);
    };
    // Whole weeks end on a Sunday. The last point is today, and the first one the day of the first issue.
    let mut days = vec![today];
    let mut sunday = today
        .nth_weekday(-1, Weekday::Sunday)
        .map_err(|error| CoreError::Internal(error.to_string()))?;
    // Keep counting before the graph starts, without replaying the issues there.
    let spans = running(conn, project)?;
    let mut whole_weeks = 0;
    let mut remaining = spans.as_slice();
    while sunday > first {
        if days.len() <= WEEKS as usize {
            days.push(sunday);
        }
        let previous = sunday
            .checked_sub(1.week())
            .map_err(|error| CoreError::Internal(error.to_string()))?;
        if previous >= first
            && let (Some(since), Some(until)) = (
                end_of(previous, Some(today), zone),
                end_of(sunday, Some(today), zone),
            )
        {
            remaining = &remaining[remaining.partition_point(|(from, _)| *from >= until)..];
            whole_weeks += u32::from(!rested(remaining, since, until));
        }
        sunday = previous;
    }
    if days.len() <= WEEKS as usize && first < days[days.len() - 1] {
        days.push(first);
    }
    // Also of an issue that has left the project or lies in the trash: it is in the points before that.
    let known_from = issues
        .iter()
        .filter_map(|one| one.imported_at)
        .max()
        .and_then(|at| day_of(at, zone));
    let mut points: Vec<CoursePoint> = Vec::new();
    let mut later: Option<(Ms, Vec<Option<Stands>>)> = None;
    let trashings = trashings(conn)?;
    // One that was opened again counts only where it was done for the last time, and nowhere while it is open.
    let mut is_settled = vec![false; issues.len()];
    for day in days {
        let Some(ends) = end_of(day, Some(today), zone) else {
            continue;
        };
        let stand: Vec<Option<Stands>> = issues
            .iter_mut()
            .map(|one| one.at(ends, &trashings))
            .collect();
        // What came and was finished between this point and the one after it belongs to that one.
        if let (Some((until, then)), Some(point)) = (&later, points.last_mut()) {
            for (i, (now, before)) in then.iter().zip(&stand).enumerate() {
                if now.is_some() && before.is_none() {
                    point.came.push(issues[i].name.clone());
                }
                let is_done = *now == Some(Stands::Done);
                if is_done && *before != Some(Stands::Done) && !is_settled[i] {
                    point.went.push(issues[i].name.clone());
                }
                is_settled[i] |= now.is_some() && !(is_done && *before == Some(Stands::Done));
            }
            point.rested = rested(&spans, ends, *until);
        }
        let count = |what| u32::try_from(stand.iter().filter(|one| **one == Some(what)).count());
        let (begun, done) = (
            count(Stands::Begun).unwrap_or(u32::MAX),
            count(Stands::Done).unwrap_or(u32::MAX),
        );
        points.push(CoursePoint {
            day: day.to_string(),
            all: u32::try_from(stand.iter().flatten().count()).unwrap_or(u32::MAX),
            begun: known_from.is_none_or(|from| day >= from).then_some(begun),
            done,
            came: Vec::new(),
            went: Vec::new(),
            rested: false,
        });
        later = Some((ends, stand));
    }
    // Before the first issue came into the project there was nothing to draw.
    while points.len() > 1 && points.last().is_some_and(|point| point.all == 0) {
        points.pop();
    }
    points.reverse();
    let begins = points.first().map(|point| point.day.clone());
    Ok(ProjectCourse {
        begun_known_from: known_from
            .map(|day| day.to_string())
            .filter(|day| begins.is_some_and(|first| *day > first)),
        points,
        whole_weeks,
        emptied,
    })
}
