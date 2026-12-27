//! Who is at work and on what, for the owner. What decides whether an agent counts as being
//! at work is in `claims.rs`.

use std::collections::{HashMap, HashSet};

use rusqlite::{Connection, named_params};
use serde::Serialize;

use crate::claims::{ON_SHIFT, awake_until, quiet_before, working};
use crate::rows::{crew, rows_of};
use crate::{AgentWork, Became, CoreError, CrewMember, IssueRow, Lately, Ms, Store};

/// How long it is told what became of an issue.
const LATELY: Ms = 24 * 60 * 60_000;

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

/// When a hook of an agent's program last said something. For whoever wants to know whether
/// hooks arrive.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct HookSign {
    /// As the hook names it.
    pub program: String,
    /// What the agent runs on, if that is known.
    pub account: Option<String>,
    pub at: Ms,
}

impl Store {
    /// Everybody in the crew by name, with what each does, as it all was at one moment.
    pub fn crew_at_work(&self) -> Result<Vec<CrewMember>, CoreError> {
        self.at_work_where(None)
    }

    /// The same of one of them.
    pub fn member_at_work(&self, id: i64) -> Result<CrewMember, CoreError> {
        let found = self.at_work_where(Some(id))?.pop();
        found.ok_or_else(|| CoreError::NotFound("There's no such crew member.".into()))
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
            let mut works = works(ties, &rows);
            let mut signs = signs(conn, only, awake)?;
            let there = crew(conn)?.into_iter();
            let members = there
                .filter(|member| only.is_none_or(|id| id == member.id))
                .map(|crew| {
                    let sign = signs.remove(&crew.id).unwrap_or_default();
                    let mut work = works.remove(&crew.id).unwrap_or_default();
                    work.waiting_on_you = sign.waiting;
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

    /// When a hook last said something, for each program and each account that agents run
    /// on. Only the hooks of agents say anything.
    pub fn hook_signs(&self) -> Result<Vec<HookSign>, CoreError> {
        self.read(|conn| {
            // Once the program has ended, only the last sign of the session is known. The
            // companion of `non run` can have been the one that gave it, a moment later.
            // A session from before its agent got another account ran on the old one.
            let mut statement = conn.prepare(
                "SELECT program, account_label, max(coalesce(program_heard, last_heard))
                 FROM sessions JOIN crew ON crew.id = sessions.crew_id
                 LEFT JOIN (SELECT after ->> 'crew' AS whose, max(at) AS at FROM events
                            WHERE kind = 'crew.account' GROUP BY whose) moved
                     ON moved.whose = crew.id
                 WHERE hooked AND started_at >= coalesce(moved.at, 0)
                 GROUP BY program, account_label ORDER BY program, account_label",
            )?;
            let signs = statement
                .query_map([], |r| {
                    Ok(HookSign {
                        program: r.get(0)?,
                        account: r.get(1)?,
                        at: r.get(2)?,
                    })
                })?
                .collect::<Result<_, _>>()?;
            Ok(signs)
        })
    }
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

/// What each has to do with which issue: first what it has, then what it owns, then what
/// became of others, the newest first.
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
    let mut statement = conn.prepare(
        "SELECT crew_id, issue_id FROM issue_owners
         JOIN issues ON issues.id = issue_id JOIN statuses ON statuses.id = status_id
         WHERE crew_id IS NOT NULL AND (?1 IS NULL OR crew_id = ?1)
             AND statuses.kind NOT IN ('done', 'canceled', 'duplicate')
         ORDER BY issues.priority = 0, issues.priority, issues.id",
    )?;
    let mut rows = statement.query([only])?;
    while let Some(r) = rows.next()? {
        ties.push(Tie {
            crew: r.get(0)?,
            issue: r.get(1)?,
            how: How::Owns,
        });
    }
    // The owner's verdict ends a check that an agent has just as its own does. Whose it was
    // is only in the history, where the events of one issue are found by an index.
    let mut statement = conn.prepare(
        "SELECT crew_id, issue_id,
             CASE WHEN kind = 'work' THEN iif(end_reason = 'finished', 'done', 'let_go')
                  ELSE coalesce((SELECT iif(kind = 'check.pass', 'checked', 'sent_back')
                      FROM events WHERE issue_id = claims.issue_id AND id > claims.after_event
                          AND kind IN ('check.pass', 'check.fail')
                          AND actor = 'crew:' || claims.crew_id
                      ORDER BY id LIMIT 1), 'let_go') END,
             ended_at
         FROM claims WHERE ended_at >= ?2 AND (?1 IS NULL OR crew_id = ?1)
         ORDER BY ended_at DESC, id DESC",
    )?;
    let mut rows = statement.query(rusqlite::params![only, since])?;
    while let Some(r) = rows.next()? {
        let what: String = r.get(2)?;
        let became = match what.as_str() {
            "done" => Became::Done,
            "checked" => Became::Checked,
            "sent_back" => Became::SentBack,
            _ => Became::LetGo,
        };
        ties.push(Tie {
            crew: r.get(0)?,
            issue: r.get(1)?,
            how: How::Was(became, r.get(3)?),
        });
    }
    Ok(ties)
}

/// Puts it together for each of the crew. Of an issue in the trash there is no row, so it
/// is nowhere in here.
fn works(ties: Vec<Tie>, rows: &HashMap<i64, IssueRow>) -> HashMap<i64, AgentWork> {
    let mut works: HashMap<i64, AgentWork> = HashMap::new();
    let mut said = HashSet::new();
    for Tie { crew, issue, how } in ties {
        let Some(row) = rows.get(&issue) else {
            continue;
        };
        // What it has comes first and isn't said again, and of the rest only the last thing.
        let is_new = match &how {
            How::Owns => !said.contains(&(crew, issue)),
            _ => said.insert((crew, issue)),
        };
        if !is_new {
            continue;
        }
        let work = works.entry(crew).or_default();
        let row = row.clone();
        match how {
            How::Has { check, session } => {
                work.held_by.push((row.id.clone(), session));
                match check {
                    true => work.checks.push(row),
                    false => work.has.push(row),
                }
            }
            How::Owns => work.owns.push(row),
            How::Was(what, at) => {
                if let Some(what) = still(what, &row) {
                    work.lately.push(Lately { row, what, at });
                }
            }
        }
    }
    works
}

/// What is still true of an issue. Work that was finished and then sent back, or that
/// ended because the owner canceled the issue, isn't done.
fn still(what: Became, row: &IssueRow) -> Option<Became> {
    let is_done = matches!(row.status_kind.as_str(), "done" | "needs_check");
    (what != Became::Done || is_done).then_some(what)
}
