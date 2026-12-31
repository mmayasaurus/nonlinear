//! How the issues of a project stood on earlier days, by its history. Each issue begins with what it is today,
//! and every change since then is taken off again, the newest first: an edit keeps what was there before it.

use jiff::civil::Date;
use jiff::tz::TimeZone;
use jiff::{ToSpan, civil::Weekday};
use nonlinear_wire::{CoursePoint, CourseWhich, ProjectCourse};
use rusqlite::{Connection, params};
use serde_json::{Value, json};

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
        let ends = day
            .parse::<Date>()
            .ok()
            .and_then(|day| end_of(day, &zone))
            .ok_or_else(|| CoreError::Invalid("Write the day as in 2026-12-31.".into()))?;
        self.read(|conn| {
            let mut found = Vec::new();
            for mut one in all(conn, project)? {
                let stands = one.at(ends);
                let fits = match which {
                    CourseWhich::All => stands.is_some(),
                    CourseWhich::Begun => stands == Some(Stands::Begun),
                    CourseWhich::Done => stands == Some(Stands::Done),
                    CourseWhich::NotBegun => stands == Some(Stands::Waits),
                    CourseWhich::Open => stands.is_some() && stands != Some(Stands::Done),
                };
                if fits {
                    found.push(crate::issues::issue_name(conn, one.id)?);
                }
            }
            Ok(found)
        })
    }
}

/// The first moment after a day.
fn end_of(day: Date, zone: &TimeZone) -> Option<Ms> {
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
}

struct One {
    id: i64,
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
    /// How it stood right before a moment. Each time an earlier one than before. Nothing if it wasn't in the
    /// project, or counts nowhere.
    fn at(&mut self, moment: Ms) -> Option<Stands> {
        while let Some(was) = self.past.pop_if(|was| was.at >= moment) {
            if let Some((kind, finished_at)) = was.status {
                (self.kind, self.finished_at) = (kind, finished_at);
            }
            self.here = was.here.unwrap_or(self.here);
            self.trashed = was.trashed.unwrap_or(self.trashed);
        }
        if self.created_at >= moment || !self.here || self.trashed {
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
             i.finished_at, i.project_id IS ?1, i.trashed_at IS NOT NULL
         FROM issues i JOIN statuses s ON s.id = i.status_id
         WHERE i.emptied_at IS NULL AND (i.project_id = ?1 OR i.id IN (
             SELECT issue_id FROM events WHERE kind IN ('issue.project','issue.team')
             AND ?1 IN (before -> 'fields' ->> 'project', before ->> 'project')))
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
                past: Vec::new(),
            })
        })?
        .collect::<Result<_, _>>()?;
    let ids: Vec<i64> = found.iter().map(|one| one.id).collect();
    let mut query = conn.prepare_cached(
        "SELECT e.issue_id, e.at, e.kind, e.before,
             (SELECT kind FROM statuses WHERE id = e.before ->> 'status')
         FROM json_each(?1) these CROSS JOIN events e ON e.issue_id = these.value
         WHERE e.kind IN ('issue.status','issue.project','issue.team','issue.trash','issue.put_back')
         ORDER BY e.id",
    )?;
    let mut rows = query.query([json!(ids).to_string()])?;
    while let Some(r) = rows.next()? {
        let id: i64 = r.get(0)?;
        let Ok(at) = found.binary_search_by_key(&id, |one| one.id) else {
            continue;
        };
        let before: Option<String> = r.get(3)?;
        let before: Value = before.map_or(Ok(Value::Null), |text| serde_json::from_str(&text))?;
        let mut was = Was {
            at: r.get(1)?,
            status: None,
            here: None,
            trashed: None,
        };
        match &*r.get::<_, String>(2)? {
            "issue.status" => {
                let kind = before["kind"].as_str().unwrap_or_default().to_owned();
                was.status = Some((kind, before["fields"]["status"]["finished_at"].as_i64()));
            }
            "issue.project" => {
                was.here = Some(before["fields"]["project"].as_i64() == Some(project));
            }
            "issue.team" => {
                let kind = r.get::<_, Option<String>>(4)?.unwrap_or_default();
                was.status = Some((kind, before["finished_at"].as_i64()));
                was.here = Some(before["project"].as_i64() == Some(project));
            }
            kind => was.trashed = Some(kind == "issue.put_back"),
        }
        found[at].past.push(was);
    }
    Ok(found)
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
    while let Some(r) = rows.next()? {
        spans.push((r.get(0)?, state == "started"));
        state = r.get::<_, Option<String>>(1)?.unwrap_or_default();
    }
    spans.push((Ms::MIN, state == "started"));
    Ok(spans)
}

fn course(
    conn: &Connection,
    project: i64,
    now: Ms,
    zone: &TimeZone,
) -> Result<ProjectCourse, CoreError> {
    let mut issues = all(conn, project)?;
    let emptied = conn.query_row(
        "SELECT count(*) FROM issues WHERE project_id = ?1 AND emptied_at IS NOT NULL",
        params![project],
        |r| r.get(0),
    )?;
    let nothing = ProjectCourse {
        points: Vec::new(),
        begun_known_from: None,
        emptied,
    };
    let (Some(today), Some(first)) = (
        day_of(now, zone),
        issues
            .iter()
            .map(|one| one.created_at)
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
    while sunday > first && days.len() <= WEEKS as usize {
        days.push(sunday);
        sunday = sunday
            .checked_sub(1.week())
            .map_err(|error| CoreError::Internal(error.to_string()))?;
    }
    if days.len() <= WEEKS as usize && first < days[days.len() - 1] {
        days.push(first);
    }
    let known_from = issues
        .iter()
        .filter(|one| one.here && !one.trashed)
        .filter_map(|one| one.imported_at)
        .max()
        .and_then(|at| day_of(at, zone));
    let spans = running(conn, project)?;
    let mut points: Vec<CoursePoint> = Vec::new();
    let mut later: Option<(Ms, Vec<Option<Stands>>)> = None;
    for day in days {
        let Some(ends) = end_of(day, zone) else {
            continue;
        };
        let stand: Vec<Option<Stands>> = issues.iter_mut().map(|one| one.at(ends)).collect();
        // What came and was finished between this point and the one after it belongs to that one.
        if let (Some((until, then)), Some(point)) = (&later, points.last_mut()) {
            for ((one, now), before) in issues.iter().zip(then).zip(&stand) {
                let (is_new, is_done) = (
                    now.is_some() && before.is_none(),
                    *now == Some(Stands::Done) && *before != Some(Stands::Done),
                );
                if is_new || is_done {
                    let name = crate::issues::issue_name(conn, one.id)?;
                    if is_new {
                        point.came.push(name.clone());
                    }
                    if is_done {
                        point.went.push(name);
                    }
                }
            }
            let mut end = Ms::MAX;
            point.rested = spans.iter().any(|(from, runs)| {
                let touches = *from < *until && end > ends;
                end = *from;
                touches && !runs
            });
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
        ..nothing
    })
}
