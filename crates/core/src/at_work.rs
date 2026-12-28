//! Who is at work and on what, for the owner. What decides whether an agent counts as being
//! at work is in `claims.rs`.

use std::collections::{HashMap, HashSet};

use rusqlite::{Connection, OptionalExtension, named_params};

use crate::claims::{ON_SHIFT, awake_until, quiet_before, working};
use crate::pulls::pulls_by_crew;
use crate::rows::{crew, rows_of};
use crate::undo_rules::held_after;
use crate::{AgentWork, Became, CoreError, CrewMember, IssueRow, Lately, Ms, Store};

/// How long it is told what became of an issue.
const LATELY: Ms = 24 * 60 * 60_000;

/// How many lines of work come with each agent if all of them are asked for. What an agent has
/// now comes in any case.
const FEW: usize = 20;
/// How many of those are about what it did lately, at most.
const FEW_LATELY: usize = 5;

/// Something that an agent has to do with an issue.
struct Tie {
    crew: i64,
    /// The issue's number in the database.
    issue: i64,
    how: How,
}

enum How {
    Has {
        check: bool,
        session: String,
    },
    Owns,
    /// The end of a claim, or the verdict of a check.
    Was(Became, Ms),
}

impl Store {
    /// Everybody in the crew by name, with what each does, as it all was at one moment.
    pub fn crew_at_work(&self) -> Result<Vec<CrewMember>, CoreError> {
        self.at_work_where(None)
    }

    /// The same of one of them.
    pub fn member_at_work(&self, id: i64) -> Result<CrewMember, CoreError> {
        let found = self.at_work_where(Some(id))?.pop();
        match found {
            Some(member) => Ok(member),
            None => Err(self.read(|conn| not_there(conn, id))?),
        }
    }

    /// What one of the crew has, checks and owns, and what it did in the last 24 hours. The
    /// owner's: it says which session has what.
    pub fn work_of(&self, id: i64) -> Result<AgentWork, CoreError> {
        Ok(self.member_at_work(id)?.work)
    }

    fn at_work_where(&self, only: Option<i64>) -> Result<Vec<CrewMember>, CoreError> {
        self.read(|conn| {
            let now = self.now();
            let awake = awake_until(conn, now, self.limits())?;
            let quiet = quiet_before(conn, now, self.limits())?;
            let ties = ties(conn, only, now - LATELY)?;
            let issues: Vec<i64> = ties.iter().map(|tie| tie.issue).collect();
            let rows = rows_of(conn, &issues, quiet)?;
            let mut works = works(ties, &rows, only.is_none());
            let mut signs = signs(conn, only, awake)?;
            let mut pulls = pulls_by_crew(conn, only)?;
            let there = crew(conn)?.into_iter();
            let members = there
                .filter(|member| only.is_none_or(|id| id == member.id))
                .map(|crew| {
                    let sign = signs.remove(&crew.id).unwrap_or_default();
                    let mut work = works.remove(&crew.id).unwrap_or_default();
                    work.waiting_on_you = sign.waiting;
                    (work.pulls, work.pulls_in_all) = pulls.remove(&crew.id).unwrap_or_default();
                    CrewMember {
                        on_shift: sign.on_shift,
                        working: sign.working,
                        last_heard: sign.last_heard,
                        crew,
                        work,
                    }
                });
            Ok(members.collect())
        })
    }
}

/// Why there is nothing to say about this number: whoever asks may still have the page of
/// somebody open who has been retired since.
pub(crate) fn not_there(conn: &Connection, crew: i64) -> Result<CoreError, CoreError> {
    let sql = "SELECT name FROM crew WHERE id = ?1 AND trashed_at IS NOT NULL";
    let retired: Option<String> = conn.query_row(sql, [crew], |r| r.get(0)).optional()?;
    Ok(CoreError::NotFound(match retired {
        Some(name) => format!("\"{name}\" is retired."),
        None => "There's no such crew member.".into(),
    }))
}

/// What goes by the sessions of an agent, and its questions.
#[derive(Default)]
struct Signs {
    on_shift: bool,
    working: bool,
    last_heard: Option<Ms>,
    waiting: u32,
}

fn signs(conn: &Connection, only: Option<i64>, now: Ms) -> Result<HashMap<i64, Signs>, CoreError> {
    let working = working();
    let mut statement = conn.prepare(&format!(
        "SELECT crew.id,
             EXISTS(SELECT 1 FROM sessions WHERE crew_id = crew.id AND {ON_SHIFT}),
             EXISTS(SELECT 1 FROM sessions WHERE crew_id = crew.id AND {working}),
             heard.last,
             (SELECT count(*) FROM asks LEFT JOIN issues ON issues.id = asks.issue_id
                 LEFT JOIN teams ON teams.id = issues.team_id
                 WHERE asks.crew_id = crew.id AND asks.closed_at IS NULL
                     AND issues.trashed_at IS NULL AND teams.trashed_at IS NULL)
         FROM crew
         LEFT JOIN (SELECT crew_id, max(last_heard) AS last FROM sessions GROUP BY crew_id) heard
             ON heard.crew_id = crew.id
         WHERE :only IS NULL OR crew.id = :only"
    ))?;
    let signs = statement
        .query_map(named_params! { ":only": only, ":now": now }, |r| {
            let signs = Signs {
                on_shift: r.get(1)?,
                working: r.get(2)?,
                last_heard: r.get(3)?,
                waiting: r.get(4)?,
            };
            Ok((r.get(0)?, signs))
        })?
        .collect::<Result<_, _>>()?;
    Ok(signs)
}

/// What each has to do with which issue: first what it has, then what became of others, the
/// newest first, and then what it owns.
fn ties(conn: &Connection, only: Option<i64>, since: Ms) -> Result<Vec<Tie>, CoreError> {
    let mut ties = Vec::new();
    let mut statement = conn.prepare(
        "SELECT crew_id, issue_id, kind = 'check', session_id FROM claims
         WHERE ended_at IS NULL AND (?1 IS NULL OR crew_id = ?1) ORDER BY id",
    )?;
    let mut rows = statement.query([only])?;
    while let Some(r) = rows.next()? {
        ties.push(Tie {
            crew: r.get(0)?,
            issue: r.get(1)?,
            how: How::Has {
                check: r.get(2)?,
                session: r.get(3)?,
            },
        });
    }
    // The owner's verdict ends a check that an agent has just as its own does. Whose it was
    // is only in the history, where the events of one issue are found by an index. So is who
    // finished one without a claim. That is only looked for where it could still be said: among
    // those that wait for a check or were finished since. The numbers of the events say what came
    // last if the clock doesn't.
    let mut statement = conn.prepare(
        "SELECT crew_id, claims.issue_id,
             CASE WHEN claims.kind = 'work' THEN iif(end_reason IN ('finished', 'merged'), 'done', 'let_go')
                  ELSE coalesce(verdict.kind, 'let_go') END,
             ended_at AS at, coalesce(ended_event, 0) AS event, verdict.step
         FROM claims LEFT JOIN events verdict ON claims.kind = 'check' AND verdict.id = (
             SELECT id FROM events WHERE issue_id = claims.issue_id AND id > claims.after_event
                 AND kind IN ('check.pass', 'check.fail') AND actor = 'crew:' || claims.crew_id
             ORDER BY id LIMIT 1)
         WHERE ended_at >= ?2 AND (?1 IS NULL OR crew_id = ?1)
         UNION ALL
         SELECT crew.id, these.id, 'done', events.at, events.id, NULL
         FROM (SELECT id FROM issues WHERE finished_at >= ?2
               UNION SELECT issues.id FROM statuses
                   CROSS JOIN issues ON issues.status_id = statuses.id
                   WHERE statuses.kind = 'needs_check') these
         CROSS JOIN events ON events.issue_id = these.id AND events.kind = 'issue.status'
             AND events.op = 'done' AND events.at >= ?2
         JOIN crew ON events.actor = 'crew:' || crew.id AND (?1 IS NULL OR crew.id = ?1)
         ORDER BY at DESC, event DESC",
    )?;
    let mut rows = statement.query(rusqlite::params![only, since])?;
    while let Some(r) = rows.next()? {
        let what: String = r.get(2)?;
        let became = match what.as_str() {
            "done" => Became::Done,
            "check.pass" if held_after(conn, r.get(5)?, i64::MAX)? => Became::Checked,
            "check.fail" => Became::SentBack,
            _ => Became::LetGo,
        };
        ties.push(Tie {
            crew: r.get(0)?,
            issue: r.get(1)?,
            how: How::Was(became, r.get(3)?),
        });
    }
    let mut statement = conn.prepare(
        "SELECT crew_id, issue_id FROM issue_owners
         JOIN issues ON issues.id = issue_id JOIN statuses ON statuses.id = status_id
         WHERE crew_id IS NOT NULL AND (?1 IS NULL OR crew_id = ?1)
             AND statuses.kind NOT IN ('done', 'canceled', 'duplicate')
         ORDER BY issues.id DESC",
    )?;
    let mut rows = statement.query([only])?;
    while let Some(r) = rows.next()? {
        ties.push(Tie {
            crew: r.get(0)?,
            issue: r.get(1)?,
            how: How::Owns,
        });
    }
    Ok(ties)
}

/// Puts it together for each of the crew. Of an issue in the trash there is no row, so it
/// is nowhere in here.
fn works(ties: Vec<Tie>, rows: &HashMap<i64, IssueRow>, few: bool) -> HashMap<i64, AgentWork> {
    let mut lines: HashMap<i64, Vec<(How, &IssueRow)>> = HashMap::new();
    // Of what it has done with an issue only the last thing counts, also if there is nothing to
    // say about that.
    let (mut seen, mut said) = (HashSet::new(), HashSet::new());
    for Tie { crew, issue, how } in ties {
        let Some(row) = rows.get(&issue) else {
            continue;
        };
        let how = match how {
            How::Was(what, at) if seen.insert((crew, issue)) => {
                still(what, row).map(|what| How::Was(what, at))
            }
            How::Was(..) => None,
            how => {
                seen.insert((crew, issue));
                Some(how)
            }
        };
        // The ties come by how much they say, and each issue is said once.
        if let Some(how) = how
            && said.insert((crew, issue))
        {
            lines.entry(crew).or_default().push((how, row));
        }
    }
    let lines = lines.into_iter();
    lines.map(|(crew, all)| (crew, work(all, few))).collect()
}

/// The lines of one of them, all or a few.
fn work(lines: Vec<(How, &IssueRow)>, few: bool) -> AgentWork {
    let mut work = AgentWork {
        all: u32::try_from(lines.len()).unwrap_or(u32::MAX),
        ..AgentWork::default()
    };
    let count = |is: fn(&How) -> bool| lines.iter().filter(|(how, _)| is(how)).count();
    let has = count(|how| matches!(how, How::Has { .. }));
    let did = count(|how| matches!(how, How::Was(..)));
    let (most_lately, most_owned) = if few {
        let room = FEW.saturating_sub(has);
        let lately = did.min(FEW_LATELY).min(room);
        (lately, room - lately)
    } else {
        (usize::MAX, usize::MAX)
    };
    for (how, row) in lines {
        match how {
            How::Has { check, session } => {
                work.held_by.push((row.id.clone(), session));
                match check {
                    true => work.checks.push(row.clone()),
                    false => work.has.push(row.clone()),
                }
            }
            How::Owns if work.owns.len() < most_owned => work.owns.push(row.clone()),
            How::Was(what, at) if work.lately.len() < most_lately => {
                let row = row.clone();
                work.lately.push(Lately { row, what, at });
            }
            How::Owns | How::Was(..) => {}
        }
    }
    work
}

/// What is still true of an issue. Work that was finished and then sent back, or that
/// ended because the owner canceled the issue, isn't done.
fn still(what: Became, row: &IssueRow) -> Option<Became> {
    let is_done = matches!(row.status_kind.as_str(), "done" | "needs_check");
    (what != Became::Done || is_done).then_some(what)
}
