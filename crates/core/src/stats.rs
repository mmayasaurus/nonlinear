//! What was done, day by day, by whom, and in which project. Each number comes with the issues
//! behind it.
//!
//! What counts:
//! - An issue is finished if its status says "done" now, on the day that it got there. So one
//!   whose "done" was taken back isn't, and one that was opened again and finished anew counts
//!   once, on the later day. Canceled ones and duplicates aren't finished.
//! - Nothing that is in the trash counts, nor the time that somebody spent on it.
//! - Days are those of a time zone. A span goes from a moment up to another one, without it.
//! - Nobody is ranked: the agents stand in the crew's order.

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};

use jiff::civil::Date;
use jiff::tz::TimeZone;
use rusqlite::{Connection, OptionalExtension};

use crate::claims::{NEEDS_CHECK, awake_until};
use crate::days::{beginning_of, day_of, each_day, last_days};
use crate::stats_times::{
    Held, Jumps, Stretch, Time, answered, length, once_stuck, stuck_times, verdicts,
};
use crate::teams::{finishes, team_id};
use crate::{
    Actor, Agent, AgentStats, Behind, Checks, CoreError, HowLong, Lasted, Ms, ProjectStats, Store,
    StuckTimes, Took, WorkDay, WorkStats,
};

/// How many of the longest are named.
const NAMED: usize = 5;

impl Store {
    /// What was done from one moment up to another, by the days of this Mac's time zone. From 0
    /// means from the beginning, and what is still to come is left out. With the prefix of a
    /// team only what is in that one.
    pub fn work_stats(&self, from: Ms, to: Ms, team: Option<&str>) -> Result<WorkStats, CoreError> {
        self.work_stats_in(&TimeZone::system(), from, to, team)
    }

    /// The same by the days of another time zone.
    pub fn work_stats_in(
        &self,
        zone: &TimeZone,
        from: Ms,
        to: Ms,
        team: Option<&str>,
    ) -> Result<WorkStats, CoreError> {
        let now = self.now();
        self.read(|conn| {
            let team = team.map(|prefix| team_id(conn, prefix)).transpose()?;
            let all = All::load(conn, team)?;
            let span = Span::new(zone, (from, to), now, || all.first_made())?;
            let awake = awake_until(conn, now, self.limits())?;
            all.stats(conn, &span, awake)
        })
    }

    /// When the first of the last so many days began, by this Mac's time zone. Today is one of
    /// them. For whoever asks for the numbers of 7 or 30 days.
    pub fn last_days(&self, days: u32) -> Ms {
        self.last_days_in(&TimeZone::system(), days)
    }

    /// The same by another time zone.
    pub fn last_days_in(&self, zone: &TimeZone, days: u32) -> Ms {
        last_days(days, self.now(), zone).unwrap_or(0)
    }
}

// ---- From when to when ----

/// What the numbers are about.
pub(crate) struct Span<'a> {
    zone: &'a TimeZone,
    pub from: Ms,
    /// The first moment that isn't in it any more.
    until: Ms,
    pub to: Ms,
    pub now: Ms,
    first: Date,
    last: Date,
}

impl<'a> Span<'a> {
    /// `beginning` is the first moment that there is anything from, for whoever asks for all.
    pub(crate) fn new(
        zone: &'a TimeZone,
        (from, to): Time,
        now: Ms,
        beginning: impl FnOnce() -> Option<Ms>,
    ) -> Result<Span<'a>, CoreError> {
        // What happens right now is in it.
        let until = if to >= now { now + 1 } else { to };
        let from = if from > 0 {
            from
        } else {
            let first = beginning().unwrap_or(now).min(until - 1);
            let begins = day_of(first, zone).and_then(|day| beginning_of(day, zone));
            begins.unwrap_or(first)
        };
        let days = (from < until).then(|| (day_of(from, zone), day_of(until - 1, zone)));
        let Some((Some(first), Some(last))) = days else {
            return Err(CoreError::Invalid(
                "There is no time between these two moments. Ask from an earlier one up to a \
                 later one."
                    .into(),
            ));
        };
        Ok(Span {
            zone,
            from,
            until,
            to: to.min(now),
            now,
            first,
            last,
        })
    }

    pub(crate) fn has(&self, at: Ms) -> bool {
        (self.from..self.until).contains(&at)
    }

    /// So much of a time as is in it. If it goes on until now, then to the end: a clock that
    /// ran ahead can have shown a later one.
    fn part_of(&self, stretch: Stretch) -> Stretch {
        let (from, to) = stretch.time;
        let to = if self.until > self.now {
            to
        } else {
            to.min(self.until)
        };
        Stretch {
            time: (from.max(self.from), to),
            ..stretch
        }
    }

    pub(crate) fn days(&self) -> impl Iterator<Item = Date> + use<> {
        each_day(self.first, self.last)
    }

    /// From the beginning of its first day up to the first moment outside its last day.
    /// Today includes what happens right now.
    pub(crate) fn whole_days(&self) -> Time {
        let begins = beginning_of(self.first, self.zone).unwrap_or(self.from);
        let next = self.last.tomorrow().ok();
        let ends = next.and_then(|next| beginning_of(next, self.zone));
        (begins, ends.unwrap_or(self.now + 1).min(self.now + 1))
    }

    pub(crate) fn day_of(&self, at: Ms) -> Option<Date> {
        day_of(at, self.zone)
    }

    /// Today, as a day is kept.
    fn today(&self) -> String {
        self.day_of(self.now)
            .map(|day| day.to_string())
            .unwrap_or_default()
    }
}

// ---- Who ----

/// Everybody in the crew in its order, and behind them those who are retired, the last one
/// first. With each whether they are retired.
pub(crate) fn everybody(conn: &Connection) -> Result<Vec<(Agent, bool)>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT id, name, portrait, trashed_at IS NOT NULL FROM crew
         ORDER BY trashed_at IS NOT NULL, trashed_at DESC, name_key",
    )?;
    let agents = statement
        .query_map([], |r| {
            let agent = Agent {
                id: r.get(0)?,
                name: r.get(1)?,
                portrait: r.get(2)?,
            };
            Ok((agent, r.get(3)?))
        })?
        .collect::<Result<_, _>>()?;
    Ok(agents)
}

// ---- What there is ----

struct Issue {
    /// Its number in the database.
    id: i64,
    /// Such as `ABC-12`.
    name: String,
    title: String,
    kind: String,
    project: Option<i64>,
    due_on: Option<String>,
    made: Ms,
    /// When anything about it was changed the last time.
    changed: Ms,
    /// When it was done, canceled, or said to be a duplicate, if it still is.
    closed: Option<Ms>,
}

struct Claim {
    issue: usize,
    crew: i64,
    is_check: bool,
    from: Ms,
    to: Option<Ms>,
    finished: bool,
    /// The newest events from before it and from its end.
    after_event: i64,
    ended_event: Option<i64>,
}

/// Places in the list of issues. That is by team and number, so whatever is made of a set of
/// them is, too.
type Places = BTreeSet<usize>;

struct All {
    issues: Vec<Issue>,
    places: HashMap<i64, usize>,
    /// The first one first.
    claims: Vec<Claim>,
}

/// An event that gave an issue another kind of status: a move to another team can do that too, and
/// above all taking one back. What pull requests do to issues needs the same. Once that is here,
/// there are two of these, and one of them can go.
const MOVED: &str = "(events.kind = 'issue.status' OR events.kind = 'issue.team'
    AND (SELECT kind FROM statuses WHERE statuses.id = before ->> 'status')
        IS NOT (SELECT kind FROM statuses WHERE statuses.id = after ->> 'status'))";

/// The kind of the status on one side of such an event, which is `before` or `after`. A move says
/// only which status it was.
fn kind_in(side: &str) -> String {
    format!(
        "iif(events.kind = 'issue.status', {side} ->> 'kind',
             (SELECT kind FROM statuses WHERE statuses.id = {side} ->> 'status'))"
    )
}

impl All {
    fn load(conn: &Connection, team: Option<i64>) -> Result<All, CoreError> {
        let mut statement = conn.prepare(
            "SELECT issues.id, prefix || '-' || number, title, kind, project_id, due_on, created_at,
                 finished_at, updated_at
             FROM issues JOIN teams ON teams.id = issues.team_id
             JOIN statuses ON statuses.id = status_id
             WHERE issues.trashed_at IS NULL AND teams.trashed_at IS NULL
               AND (?1 IS NULL OR issues.team_id = ?1)
             ORDER BY prefix, number",
        )?;
        let issues = statement
            .query_map([team], |r| {
                let kind: String = r.get(3)?;
                let closed: Option<Ms> = r.get(7)?;
                Ok(Issue {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    title: r.get(2)?,
                    closed: closed.filter(|_| finishes(&kind)),
                    kind,
                    project: r.get(4)?,
                    due_on: r.get(5)?,
                    made: r.get(6)?,
                    changed: r.get(8)?,
                })
            })?
            .collect::<Result<Vec<Issue>, _>>()?;
        let places: HashMap<i64, usize> = issues
            .iter()
            .enumerate()
            .map(|(at, one)| (one.id, at))
            .collect();
        let mut statement = conn.prepare(
            "SELECT issue_id, crew_id, kind = 'check', started_at, ended_at,
                 coalesce(end_reason = 'finished', 0), after_event, ended_event
             FROM claims ORDER BY id",
        )?;
        let mut rows = statement.query([])?;
        let mut claims = Vec::new();
        while let Some(r) = rows.next()? {
            let Some(issue) = places.get(&r.get(0)?).copied() else {
                continue;
            };
            claims.push(Claim {
                issue,
                crew: r.get(1)?,
                is_check: r.get(2)?,
                from: r.get(3)?,
                to: r.get(4)?,
                finished: r.get(5)?,
                after_event: r.get(6)?,
                ended_event: r.get(7)?,
            });
        }
        Ok(All {
            issues,
            places,
            claims,
        })
    }

    fn first_made(&self) -> Option<Ms> {
        self.issues.iter().map(|issue| issue.made).min()
    }

    fn stats(&self, conn: &Connection, span: &Span, awake: Ms) -> Result<WorkStats, CoreError> {
        let finished = self.those(|issue| issue.finished_in(span));
        let opened = self.those(|issue| span.has(issue.made));
        let work = self.work(conn, span, awake, &finished)?;
        Ok(WorkStats {
            from: span.from,
            to: span.to,
            days: self.days(span, &finished, &opened),
            open_before: self.open_at(conn, span.from)?,
            open_after: self.open_at(conn, span.until)?,
            finished: self.behind(&finished),
            opened: self.behind(&opened),
            projects: self.projects(conn, span, &finished, &work)?,
            agents: self.agents(conn, work)?,
            waited: self.waited(conn, span)?,
            took: self.took(&finished),
            stuck: self.stuck(conn, span)?,
            checks: self.checks(conn, span)?,
        })
    }

    // ---- Issues ----

    fn those(&self, is_one: impl Fn(&Issue) -> bool) -> Places {
        let all = self.issues.iter().enumerate();
        all.filter(|(_, issue)| is_one(issue))
            .map(|(at, _)| at)
            .collect()
    }

    fn behind(&self, places: &Places) -> Behind {
        Behind {
            count: count(places.len()),
            issues: places
                .iter()
                .map(|at| self.issues[*at].name.clone())
                .collect(),
        }
    }

    /// How many were open just before this moment. The first change of its status since then
    /// says what an issue was until that, whatever became of it later.
    fn open_at(&self, conn: &Connection, at: Ms) -> Result<i64, CoreError> {
        let mut next = conn.prepare(&format!(
            "SELECT {} FROM events WHERE issue_id = ?1 AND {MOVED} AND at >= ?2
             ORDER BY id LIMIT 1",
            kind_in("before")
        ))?;
        let mut open = 0;
        for issue in self.issues.iter().filter(|issue| issue.made < at) {
            let was: Option<String> = match issue.changed < at {
                true => None,
                false => next.query_row([issue.id, at], |r| r.get(0)).optional()?,
            };
            open += i64::from(!finishes(was.as_deref().unwrap_or(&issue.kind)));
        }
        Ok(open)
    }

    fn days(&self, span: &Span, finished: &Places, opened: &Places) -> Vec<WorkDay> {
        let by_day = |places: &Places, when: fn(&Issue) -> Option<Ms>| {
            let mut days: HashMap<Date, Places> = HashMap::new();
            for at in places {
                if let Some(day) = when(&self.issues[*at]).and_then(|at| span.day_of(at)) {
                    days.entry(day).or_default().insert(*at);
                }
            }
            days
        };
        let finished = by_day(finished, |issue| issue.closed);
        let opened = by_day(opened, |issue| Some(issue.made));
        let of = |days: &HashMap<Date, Places>, day| {
            days.get(&day)
                .map(|places| self.behind(places))
                .unwrap_or_default()
        };
        let day = |day: Date| WorkDay {
            day: day.to_string(),
            finished: of(&finished, day),
            opened: of(&opened, day),
        };
        span.days().map(day).collect()
    }

    // ---- Who did what ----

    /// Who worked on each issue, the first one first.
    fn worked_on(&self) -> HashMap<usize, Vec<&Claim>> {
        let mut worked: HashMap<usize, Vec<&Claim>> = HashMap::new();
        for claim in self.claims.iter().filter(|claim| !claim.is_check) {
            worked.entry(claim.issue).or_default().push(claim);
        }
        worked
    }

    fn work(
        &self,
        conn: &Connection,
        span: &Span,
        awake: Ms,
        finished: &Places,
    ) -> Result<Work, CoreError> {
        let mut work = Work::default();
        let jumps = Jumps::of(conn, 0, i64::MAX)?;
        // Whose work it was in the end. If they had let go of it, nobody's.
        let worked = self.worked_on();
        for issue in finished {
            let last = worked.get(issue).and_then(|claims| claims.last());
            if let Some(claim) = last.filter(|claim| claim.finished)
                && !self.opened_again(conn, claim)?
            {
                work.of(claim.crew).finished.insert(*issue);
            }
        }
        for claim in &self.claims {
            let held = Held {
                time: (claim.from, claim.to.unwrap_or(awake)),
                after_event: claim.after_event,
                ended_event: claim.ended_event,
            };
            for stretch in jumps.between(&held) {
                let stretch = span.part_of(stretch);
                if stretch.time.0 < stretch.time.1 {
                    let its = (claim.issue, stretch.awake());
                    work.of(claim.crew).times.push(its);
                }
            }
        }
        for verdict in verdicts(conn)? {
            let Some(issue) = self.places.get(&verdict.issue).copied() else {
                continue;
            };
            if !span.has(verdict.at) {
                continue;
            }
            if let Some(crew) = number_of(&verdict.by) {
                work.of(crew).checked.insert(issue);
            }
            if verdict.passed {
                continue;
            }
            let mut before = worked.get(&issue).into_iter().flatten().rev();
            let last = before.find(|claim| claim.after_event < verdict.event);
            if let Some(claim) = last.filter(|claim| claim.finished) {
                work.of(claim.crew).sent_back.insert(issue);
            }
        }
        Ok(work)
    }

    /// Whether an issue that was over was opened again since this claim on it ended, and that
    /// still holds. Whatever was done since then and taken back is as if it had never been, and
    /// taking that back in turn brings it back.
    fn opened_again(&self, conn: &Connection, claim: &Claim) -> Result<bool, CoreError> {
        let mut events = conn.prepare_cached(&format!(
            "SELECT step, undoes, iif({MOVED}, {}, NULL), iif({MOVED}, {}, NULL) FROM events
             WHERE issue_id = ?1 AND id > ?2 ORDER BY id DESC",
            kind_in("before"),
            kind_in("after")
        ))?;
        type Row = (Option<i64>, Option<i64>, Option<String>, Option<String>);
        let since = claim.ended_event.unwrap_or(i64::MAX);
        let events = events
            .query_map([self.issues[claim.issue].id, since], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))
            })?
            .collect::<Result<Vec<Row>, _>>()?;
        let steps: HashSet<i64> = events.iter().filter_map(|event| event.0).collect();
        // The newest first, so of each it is known whether it was taken back for good.
        let mut taken_back = HashSet::new();
        for (step, undoes, from, to) in events {
            if step.is_some_and(|step| taken_back.contains(&step)) {
                continue;
            }
            if let Some(undone) = undoes {
                taken_back.insert(undone);
                if steps.contains(&undone) {
                    continue;
                }
            }
            if let (Some(from), Some(to)) = (from, to)
                && finishes(&from)
                && !finishes(&to)
            {
                return Ok(true);
            }
        }
        Ok(false)
    }

    fn agents(&self, conn: &Connection, mut work: Work) -> Result<Vec<AgentStats>, CoreError> {
        let mut agents = Vec::new();
        for (agent, is_retired) in everybody(conn)? {
            let did = work.by_crew.remove(&agent.id);
            if is_retired && did.is_none() {
                continue;
            }
            let did = did.unwrap_or_default();
            let times = did.times.iter().map(|(_, time)| *time).collect();
            agents.push(AgentStats {
                agent,
                finished: self.behind(&did.finished),
                checked: self.behind(&did.checked),
                sent_back: self.behind(&did.sent_back),
                at_work: length(times),
            });
        }
        Ok(agents)
    }

    fn projects(
        &self,
        conn: &Connection,
        span: &Span,
        finished: &Places,
        work: &Work,
    ) -> Result<Vec<ProjectStats>, CoreError> {
        let mut at_work: HashMap<i64, Ms> = HashMap::new();
        for did in work.by_crew.values() {
            let mut times: BTreeMap<i64, Vec<Time>> = BTreeMap::new();
            for (issue, time) in &did.times {
                if let Some(project) = self.issues[*issue].project {
                    times.entry(project).or_default().push(*time);
                }
            }
            for (project, times) in times {
                *at_work.entry(project).or_default() += length(times);
            }
        }
        let today = span.today();
        let mut projects = Vec::new();
        for one in crate::rows::projects(conn)? {
            let its = |issue: &Issue| issue.project == Some(one.id);
            let open = self.those(|issue| its(issue) && issue.is_open());
            let late = |issue: &Issue| issue.due_on.as_ref().is_some_and(|due| *due < today);
            let overdue = self.those(|issue| its(issue) && issue.is_open() && late(issue));
            let done = finished.iter().filter(|at| its(&self.issues[**at]));
            let done: Places = done.copied().collect();
            let at_work = at_work.get(&one.id).copied().unwrap_or_default();
            if open.is_empty() && done.is_empty() && at_work == 0 {
                continue;
            }
            projects.push(ProjectStats {
                id: one.id,
                team: one.team,
                name: one.name,
                color: one.color,
                open: self.behind(&open),
                finished: self.behind(&done),
                overdue: self.behind(&overdue),
                at_work,
            });
        }
        Ok(projects)
    }

    // ---- How long ----

    /// Of these, how long each took. Nothing if there are none.
    fn how_long(&self, mut each: Vec<(usize, Ms)>) -> Option<HowLong> {
        each.sort_by_key(|(at, took)| (*took, *at));
        // With an even number the lower one of the two in the middle.
        let (_, half) = *each.get(each.len().checked_sub(1)? / 2)?;
        let longest = each.iter().rev().take(NAMED);
        Some(HowLong {
            half,
            of: Behind {
                count: count(each.len()),
                ..self.behind(&each.iter().map(|(at, _)| *at).collect())
            },
            longest: longest.map(|(at, took)| self.one(*at, *took)).collect(),
        })
    }

    fn one(&self, at: usize, took: Ms) -> Took {
        let issue = &self.issues[at];
        Took {
            id: issue.name.clone(),
            title: issue.title.clone(),
            took,
        }
    }

    fn took(&self, finished: &Places) -> Option<HowLong> {
        let mut first: HashMap<usize, Ms> = HashMap::new();
        for claim in self.claims.iter().filter(|claim| !claim.is_check) {
            first.entry(claim.issue).or_insert(claim.from);
        }
        let took = finished.iter().filter_map(|at| {
            let took = self.issues[*at].closed? - first.get(at)?;
            // It was claimed first after it had been done.
            (took >= 0).then_some((*at, took))
        });
        self.how_long(took.collect())
    }

    fn waited(&self, conn: &Connection, span: &Span) -> Result<Option<HowLong>, CoreError> {
        let mut waited = Vec::new();
        for one in answered(conn)? {
            let (asked, answered) = one.waited;
            if let Some(at) = self.places.get(&one.issue)
                && span.has(answered)
            {
                waited.push((*at, answered - asked));
            }
        }
        Ok(self.how_long(waited))
    }

    fn stuck(&self, conn: &Connection, span: &Span) -> Result<StuckTimes, CoreError> {
        let mut stuck = Vec::new();
        for issue in once_stuck(conn)? {
            let Some(at) = self.places.get(&issue) else {
                continue;
            };
            let times = stuck_times(conn, issue, span.now)?;
            let its = times.into_iter().filter(|(from, _)| span.has(*from));
            stuck.extend(its.map(|(from, to)| (*at, to - from)));
        }
        let Some(all) = self.how_long(stuck) else {
            return Ok(StuckTimes::default());
        };
        Ok(StuckTimes {
            times: all.of,
            longest: all.longest.into_iter().next().map(|one| Lasted {
                id: one.id,
                title: one.title,
                lasted: one.took,
            }),
        })
    }

    fn checks(&self, conn: &Connection, span: &Span) -> Result<Checks, CoreError> {
        let (mut seen, mut passed, mut sent_back) = (Places::new(), Places::new(), Places::new());
        for verdict in verdicts(conn)? {
            let Some(at) = self.places.get(&verdict.issue).copied() else {
                continue;
            };
            // The agent checked it, but only the owner's verdict decides the result.
            if verdict.waits {
                continue;
            }
            let is_first = seen.insert(at);
            if !span.has(verdict.at) {
                continue;
            }
            if !verdict.passed {
                sent_back.insert(at);
            } else if is_first {
                passed.insert(at);
            }
        }
        // Whatever was sent back stands there only.
        passed.retain(|at| !sent_back.contains(at));
        Ok(Checks {
            passed: self.behind(&passed),
            sent_back: self.behind(&sent_back),
            open: self.behind(&self.those(|issue| issue.kind == NEEDS_CHECK)),
        })
    }
}

impl Issue {
    fn is_open(&self) -> bool {
        !finishes(&self.kind)
    }

    fn finished_in(&self, span: &Span) -> bool {
        self.kind == "done" && self.closed.is_some_and(|at| span.has(at))
    }
}

/// What everybody did.
#[derive(Default)]
struct Work {
    by_crew: HashMap<i64, Did>,
}

#[derive(Default)]
struct Did {
    finished: Places,
    checked: Places,
    sent_back: Places,
    /// When it had which issue, without the jumps of the clock.
    times: Vec<(usize, Time)>,
}

impl Work {
    fn of(&mut self, crew: i64) -> &mut Did {
        self.by_crew.entry(crew).or_default()
    }
}

/// The number of the crew member that is written down like this, if it is one.
fn number_of(author: &str) -> Option<i64> {
    let number = author.strip_prefix("crew:")?.parse().ok()?;
    // Written in the one place that knows how.
    (Actor::Crew(number).author().ok()? == author).then_some(number)
}

fn count(many: usize) -> i64 {
    i64::try_from(many).unwrap_or(i64::MAX)
}
