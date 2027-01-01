//! What was read and written, put together by day, agent, program, model, project and issue.
//!
//! Each of these comes to the same sum. What nobody can be told to have read and written, and
//! what was on no issue, stands by itself and is never left out.

use std::cmp::Reverse;
use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};

use jiff::civil::Date;
use jiff::tz::TimeZone;
use rusqlite::{Connection, params};

use crate::accounts::{self, Account};
use crate::days::{beginning_of, last_days};
use crate::limits::number_in;
use crate::prices;
use crate::stats::{Span, everybody};
use crate::tokens::is_counting;
use crate::{
    AccountTokens, Agent, AgentTokens, AiProgram, CoreError, Counts, IssueTokens, KeySpend,
    ModelTokens, Ms, NoIssueTokens, OtherTokens, ProgramTokens, ProjectTokens, Store, TokenDay,
    TokenPrice, Tokens, Used, WouldCost,
};

/// The programs whose session files are read, and how people call them.
fn counted() -> impl Iterator<Item = AiProgram> {
    AiProgram::ALL
        .into_iter()
        .filter(|p| !p.facts().sessions.is_empty())
}
/// How many issues are listed one by one.
const LISTED: usize = 7;

impl Store {
    /// What was read and written on the days from one moment up to another, by this Mac's time
    /// zone. Each of the days counts as a whole. From 0 means from the first day that there is.
    pub fn tokens(&self, from: Ms, to: Ms) -> Result<Tokens, CoreError> {
        self.tokens_in(&TimeZone::system(), from, to)
    }

    /// The same by the days of another time zone. An answer stays on the day that it was put on
    /// when it was counted.
    pub fn tokens_in(&self, zone: &TimeZone, from: Ms, to: Ms) -> Result<Tokens, CoreError> {
        self.tokens_with_issues(zone, from, to, None)
    }

    pub fn tokens_with_issues(
        &self,
        zone: &TimeZone,
        from: Ms,
        to: Ms,
        issues: Option<(bool, u32)>,
    ) -> Result<Tokens, CoreError> {
        let now = self.now();
        self.read(|conn| {
            let first_key: Option<Ms> = conn.query_row("SELECT min(at) FROM key_holds WHERE settled=1 AND said IS NOT NULL", [], |r| r.get(0))?;
            let beginning = first_day(conn, None)?.and_then(|day| beginning_of(day, zone)).into_iter().chain(first_key).min();
            let span = Span::new(zone, (from, to), now, || beginning)?;
            let days: Vec<String> = span.days().map(|day| day.to_string()).collect();
            let (begins, until) = span.whole_days();
            let prices = prices::PublicPrices::read(conn)?;
            let previous = if from != 0
                && let Some(start) = last_days(days.len() as u32, begins - 1, zone).filter(|n| *n > 0)
            {
                let before = Span::new(zone, (start, begins), now, || None)?;
                let earlier: Vec<_> = before.days().map(|d| d.to_string()).collect();
                let old = rows(conn, &prices, &earlier)?;
                by_day(conn, &before, earlier, &old)?
            } else {
                Vec::new()
            };
            let mut rows = rows(conn, &prices, &days)?;
            let days = by_day(conn, &span, days, &rows)?;
            // A missing day can have no rows at all. It affects every group, but not the other days.
            if days.iter().any(|day| day.tokens.is_none()) {
                for row in &mut rows {
                    row.incomplete = true;
                }
            }
            let names = issue_names(conn, &rows)?;
            let projects = by_project(&rows, &names);
            let (issues, other_issues) = by_issue(conn, &rows, issues, names)?;
            let earlier_prices: BTreeSet<_> = rows.iter()
                .filter_map(|r| r.source.as_ref().filter(|s| r.day < s.2).map(|s| s.2.clone()))
                .collect();
            let sources: BTreeSet<_> = rows.iter().filter_map(|r| r.source.clone()).collect();
            let spent = conn.query_row(
                "SELECT coalesce(sum(cost) FILTER(WHERE reported),0),
                    coalesce(sum(cost) FILTER(WHERE NOT reported),0), count(*) FILTER(WHERE cost IS NULL)
                 FROM key_holds WHERE at>=?1 AND at<?2 AND settled=1 AND said IS NOT NULL",
                params![begins,until], |r| Ok(KeySpend {reported:r.get(0)?,estimated:r.get(1)?,unknown:r.get(2)?}))?;
            Ok(Tokens {
                projects,
                earlier_prices: earlier_prices.into_iter().collect(),
                spent,
                previous,
                sources: sources.into_iter().collect(),
                is_counting: is_counting(conn)?,
                from: begins,
                to: until.min(now),
                days,
                agents: by_agent(conn, begins, until, &rows)?,
                no_agent: some(rows.iter().filter(|row| row.crew == 0)),
                programs: by_program(conn, &rows)?,
                counted_programs: counted().map(|p| p.facts().name.to_owned()).collect(),
                models: by_model(rows.iter()),
                issues,
                other_issues,
                would_have_cost: would_have_cost(&rows),
                no_issue: some(rows.iter().filter(|row| row.issue == 0)).map(|all| NoIssueTokens {
                    would_have_cost: all.would_have_cost,
                    tokens: all.read + all.written,
                    sessions: all.sessions,
                }),
                is_reading: is_reading(conn)?,
                // Only whoever reads them knows how many there are.
                files: None,
            })
        })
    }

    /// How many session files were read until now, of those that are still looked at. Not those
    /// in a folder that is away: nobody reads it before it is back.
    pub fn session_files_read(&self) -> Result<i64, CoreError> {
        self.read(|conn| {
            let sql = "SELECT count(*) FROM token_files JOIN token_folders ON token_folders.id = folder_id
                       WHERE skipped IS NULL AND left_at IS NULL AND NOT is_away";
            Ok(conn.query_row(sql, [], |r| r.get(0))?)
        })
    }
}

/// What a run read and wrote on a day, with one model, for one issue.
struct Row {
    program: String,
    run: String,
    day: String,
    /// The number of the account, or none for the program's usual sign-in.
    account: Option<i64>,
    model: String,
    crew: i64,
    issue: i64,
    read: i64,
    written: i64,
    read_again: i64,
    // A gap leaves the recorded tokens in their groups, but the day has no price.
    gap: bool,
    incomplete: bool,
    /// What it would have cost, as `prices::cost` says it.
    cost: Option<i128>,
    source: Option<prices::Source>,
}

impl Row {
    fn tokens(&self) -> i64 {
        self.read + self.written
    }
}

/// The rows of these days. Who it was can have become known only after it was counted: whoever
/// signs on by hand has read something before that. A row without anything is one that its
/// answers have left for another one.
fn rows(
    conn: &Connection,
    prices: &prices::PublicPrices,
    days: &[String],
) -> Result<Vec<Row>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT program, run, day, account, model,
             iif(crew_id <> 0, crew_id, coalesce((
                 SELECT sessions.crew_id FROM session_runs
                 JOIN sessions ON sessions.id = session_id
                 WHERE session_runs.run = token_days.run ORDER BY started_at LIMIT 1), 0)),
             issue_id, input, output, cache_read, cache_write, cache_write_long, rate,
             day IN (SELECT day FROM token_gaps)
         FROM token_days WHERE day BETWEEN ?1 AND ?2
             AND input + output + cache_read + cache_write > 0",
    )?;
    let rows = statement
        .query_map(params![days.first(), days.last()], |r| {
            let used = Used {
                input: r.get(7)?,
                output: r.get(8)?,
                cache_read: r.get(9)?,
                cache_write: r.get(10)?,
                cache_write_long: r.get(11)?,
            };
            let model: String = r.get(4)?;
            let day: String = r.get(2)?;
            let gap = r.get(13)?;
            let (cost, source) = if gap {
                (None, None)
            } else {
                prices::cost(prices, &model, &r.get::<_, String>(12)?, &used, &day).unzip()
            };
            Ok(Row {
                gap,
                incomplete: false,
                cost,
                source,
                program: r.get(0)?,
                run: r.get(1)?,
                day,
                account: number_in(&r.get::<_, String>(3)?),
                model,
                crew: r.get(5)?,
                issue: r.get(6)?,
                read: used.input + used.cache_write,
                written: used.output,
                read_again: used.cache_read,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(rows)
}

#[derive(Default)]
struct Total {
    known: Option<i128>,
    missing: bool,
}

impl Total {
    fn add(&mut self, row: &Row) {
        if let Some(n) = row.cost {
            *self.known.get_or_insert(0) += n;
        }
        self.missing |= row.cost.is_none() || row.incomplete;
    }

    fn price(&self) -> Option<TokenPrice> {
        Some(TokenPrice {
            micros: ((self.known? + 999_999) / 1_000_000).try_into().ok()?,
            partial: self.missing,
        })
    }
}

fn sum<'a>(rows: impl Iterator<Item = &'a Row>) -> Counts {
    let mut counts = Counts::default();
    let mut price = Total::default();
    let mut runs = BTreeSet::new();
    for row in rows {
        price.add(row);
        counts.read += row.read;
        counts.written += row.written;
        counts.read_again += row.read_again;
        runs.insert((&row.program, &row.run));
    }
    counts.would_have_cost = price.price();
    counts.sessions = i64::try_from(runs.len()).unwrap_or(i64::MAX);
    counts
}

/// The sum, if there is anything to add up.
fn some<'a>(rows: impl Iterator<Item = &'a Row>) -> Option<Counts> {
    let mut rows = rows.peekable();
    rows.peek()?;
    Some(sum(rows))
}

/// The first day that anything is known of, of one program or of all.
fn first_day(conn: &Connection, program: Option<AiProgram>) -> Result<Option<Date>, CoreError> {
    let sql = "SELECT min(day) FROM token_days WHERE ?1 IS NULL OR program = ?1";
    let program = program.map(AiProgram::word);
    let day: Option<String> = conn.query_row(sql, [program], |r| r.get(0))?;
    Ok(day.and_then(|day| day.parse().ok()))
}

/// What a folder says about the days that have no number.
struct Folder {
    sure_from: Option<String>,
    /// The day on which it was read through the last time.
    read_on: Option<String>,
    is_away: bool,
    /// The day since when no account has it any more.
    left_on: Option<String>,
}

impl Folder {
    fn all(conn: &Connection, span: &Span) -> Result<Vec<Folder>, CoreError> {
        let on = |at: Option<Ms>| Some(span.day_of(at?)?.to_string());
        let sql = "SELECT sure_from, read_at, is_away, left_at FROM token_folders";
        let folders = conn
            .prepare(sql)?
            .query_map([], |r| {
                Ok(Folder {
                    sure_from: r.get(0)?,
                    read_on: on(r.get(1)?),
                    is_away: r.get(2)?,
                    left_on: on(r.get(3)?),
                })
            })?
            .collect::<Result<_, _>>()?;
        Ok(folders)
    }

    /// Whether everything is known that was in it on this day: it was looked through since then,
    /// and files from that day couldn't have been taken away before.
    fn knows(&self, day: &str, today: Option<&str>) -> bool {
        if self.left_on.as_deref().is_some_and(|left_on| day > left_on) {
            return true;
        }
        let (Some(sure_from), Some(read_on)) = (&self.sure_from, &self.read_on) else {
            return false;
        };
        // On the day of the last look something can have come after it. Like every number for
        // today, its 0 says what there was at the last look. On any other day it would be wrong
        // for good.
        let is_today = Some(day) == today && Some(&**read_on) == today;
        let is_looked_at = self.left_on.is_none() && !self.is_away;
        day >= &**sure_from && (day < &**read_on || (is_today && is_looked_at))
    }
}

/// The days on which there can be something in a file that couldn't be read: from the one on which
/// it was read the last time to the one on which it was changed.
fn unread(conn: &Connection, span: &Span) -> Result<Vec<(String, String)>, CoreError> {
    let sql = "SELECT changed_at / 1000000, unread_to FROM token_files WHERE unread_to IS NOT NULL";
    let times = conn
        .prepare(sql)?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<Vec<(Ms, Ms)>, _>>()?;
    let day = |at| span.day_of(at).map(|day| day.to_string());
    let days = times.into_iter();
    Ok(days
        .filter_map(|(from, to)| Some((day(from)?, day(to)?)))
        .collect())
}

/// The sum of each day. One that something was left out of isn't known. One without a number had
/// nothing only if every folder says so, and no file is missing that could be about it.
fn by_day(
    conn: &Connection,
    span: &Span,
    days: Vec<String>,
    rows: &[Row],
) -> Result<Vec<TokenDay>, CoreError> {
    let mut sums: HashMap<&str, (i64, Total)> = HashMap::new();
    for row in rows {
        let (tokens, price) = sums.entry(&row.day).or_default();
        *tokens += row.tokens();
        price.add(row);
    }
    let folders = Folder::all(conn, span)?;
    let is_looked_at = folders.iter().any(|folder| folder.left_on.is_none());
    let today = span.day_of(span.now).map(|day| day.to_string());
    let unread = unread(conn, span)?;
    let known = |day: &String| {
        let is_unread = unread.iter().any(|(from, to)| (from..=to).contains(&day));
        is_looked_at
            && !is_unread
            && (folders.iter()).all(|folder| folder.knows(day, today.as_deref()))
    };
    let gaps: HashSet<String> = conn
        .prepare("SELECT day FROM token_gaps")?
        .query_map([], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    let of = |day: String| {
        let tokens = match sums.get(&*day) {
            _ if gaps.contains(&day) => None,
            Some((sum, _)) => Some(*sum),
            None => known(&day).then_some(0),
        };
        let would_have_cost = match sums.get(&*day) {
            _ if gaps.contains(&day) => None,
            Some((_, cost)) => cost.price(),
            None => tokens.map(|_| TokenPrice {
                micros: 0,
                partial: false,
            }),
        };
        TokenDay {
            day,
            tokens,
            would_have_cost,
        }
    };
    Ok(days.into_iter().map(of).collect())
}

fn by_agent(
    conn: &Connection,
    from: Ms,
    until: Ms,
    rows: &[Row],
) -> Result<Vec<AgentTokens>, CoreError> {
    let mut on_shift = conn.prepare(
        "SELECT EXISTS(SELECT 1 FROM sessions
         WHERE crew_id = ?1 AND started_at < ?2 AND coalesce(ended_at, last_heard) >= ?3)",
    )?;
    let mut agents = Vec::new();
    for (agent, is_retired) in everybody(conn)? {
        let its = || rows.iter().filter(|row| row.crew == agent.id);
        let counts = match some(its()) {
            None if is_retired => continue,
            None => {
                let worked = params![agent.id, until, from];
                let worked: bool = on_shift.query_row(worked, |r| r.get(0))?;
                (!worked).then(Counts::default)
            }
            some => some,
        };
        agents.push(AgentTokens {
            model: by_model(its()).into_iter().next().and_then(|one| one.name),
            agent,
            counts,
        });
    }
    Ok(agents)
}

fn by_program(conn: &Connection, rows: &[Row]) -> Result<Vec<ProgramTokens>, CoreError> {
    let accounts = accounts::all(conn)?;
    let one = |program: AiProgram| {
        let sql = "SELECT
                 (SELECT count(*) FROM token_odd JOIN token_folders ON token_folders.id = folder_id
                  WHERE program = ?1),
                 (SELECT count(*) FROM token_files JOIN token_folders ON token_folders.id = folder_id
                  WHERE program = ?1 AND (unread_to IS NOT NULL OR skipped IS NOT NULL))
                 + (SELECT count(*) FROM token_folders WHERE program = ?1 AND is_away AND left_at IS NULL)";
        let missing = |r: &rusqlite::Row| Ok((r.get(0)?, r.get(1)?));
        let (not_understood, not_read) = conn.query_row(sql, [program.word()], missing)?;
        Ok(ProgramTokens {
            program,
            counts: sum(rows.iter().filter(|row| row.program == program.word())),
            since: first_day(conn, Some(program))?.map(|day| day.to_string()),
            not_understood,
            not_read,
            accounts: by_account(program, &accounts, rows),
        })
    };
    counted().map(one).collect()
}

/// The accounts of a program that there are, and behind them those that were removed.
fn by_account(program: AiProgram, accounts: &[Account], rows: &[Row]) -> Vec<AccountTokens> {
    let mut its: BTreeMap<Option<i64>, Vec<&Row>> = BTreeMap::new();
    for row in rows.iter().filter(|row| row.program == program.word()) {
        its.entry(row.account).or_default().push(row);
    }
    let one = |account, name, rows: Vec<&Row>| AccountTokens {
        account,
        name,
        counts: sum(rows.into_iter()),
    };
    let there = accounts.iter().filter(|account| account.program == program);
    let mut all: Vec<AccountTokens> = there
        .map(|there| {
            let rows = its.remove(&there.id).unwrap_or_default();
            one(there.id, Some(there.label.clone()), rows)
        })
        .collect();
    all.extend(its.into_iter().map(|(gone, rows)| one(gone, None, rows)));
    all
}

/// The one that read and wrote the most comes first.
fn by_model<'a>(rows: impl Iterator<Item = &'a Row>) -> Vec<ModelTokens> {
    let mut models: BTreeMap<&str, Vec<&Row>> = BTreeMap::new();
    for row in rows {
        models.entry(&row.model).or_default().push(row);
    }
    let one = |(name, rows): (&str, Vec<&Row>)| ModelTokens {
        name: (!name.is_empty()).then(|| name.to_owned()),
        counts: sum(rows.into_iter()),
    };
    let mut models: Vec<ModelTokens> = models.into_iter().map(one).collect();
    models.sort_by_key(|one| Reverse(one.counts.read + one.counts.written));
    models
}

/// At the prices for paid keys. Keep the names even when no price is known.
fn would_have_cost(rows: &[Row]) -> Option<WouldCost> {
    let mut total = Total::default();
    let mut without = BTreeSet::new();
    for row in rows.iter().filter(|row| !row.gap) {
        total.add(row);
        if row.cost.is_none() {
            without.insert((!row.model.is_empty()).then(|| row.model.clone()));
        }
    }
    if total.known.is_none() && !total.missing {
        return None;
    }
    Some(WouldCost {
        partial: total.missing,
        micros: total.price().map(|p| p.micros),
        without: without.into_iter().collect(),
    })
}

struct IssueName {
    id: String,
    title: String,
    status_kind: String,
    project: Option<(i64, String)>,
}

fn issue_names(conn: &Connection, rows: &[Row]) -> Result<HashMap<i64, IssueName>, CoreError> {
    let ids: HashSet<_> = rows.iter().map(|r| r.issue).filter(|id| *id != 0).collect();
    let mut query = conn.prepare(
        "SELECT i.id,t.prefix || '-' || i.number,i.title,s.kind,p.id,p.name
         FROM issues i JOIN teams t ON t.id=i.team_id JOIN statuses s ON s.id=i.status_id
         LEFT JOIN projects p ON p.id=i.project_id AND p.trashed_at IS NULL
            AND EXISTS (SELECT 1 FROM teams WHERE id=p.team_id AND trashed_at IS NULL)
         WHERE i.id IN (SELECT value FROM json_each(?1)) AND i.trashed_at IS NULL AND t.trashed_at IS NULL")?;
    Ok(query
        .query_map([serde_json::to_string(&ids)?], |r| {
            Ok((
                r.get(0)?,
                IssueName {
                    id: r.get(1)?,
                    title: r.get(2)?,
                    status_kind: r.get(3)?,
                    project: r.get::<_, Option<i64>>(4)?.zip(r.get(5)?),
                },
            ))
        })?
        .collect::<rusqlite::Result<_>>()?)
}

fn by_project(rows: &[Row], names: &HashMap<i64, IssueName>) -> Vec<ProjectTokens> {
    let mut groups = BTreeMap::new();
    for row in rows {
        let project = names.get(&row.issue).and_then(|i| i.project.as_ref());
        groups.entry(project).or_insert_with(Vec::new).push(row);
    }
    let mut projects: Vec<_> = groups
        .into_iter()
        .map(|(project, rows)| ProjectTokens {
            id: project.map(|p| p.0),
            name: project.map(|p| p.1.clone()),
            counts: sum(rows.into_iter()),
        })
        .collect();
    projects.sort_by_key(|p| Reverse(p.counts.read + p.counts.written));
    projects
}

/// The issues with the most, and all others together.
fn by_issue(
    conn: &Connection,
    rows: &[Row],
    listing: Option<(bool, u32)>,
    mut names: HashMap<i64, IssueName>,
) -> Result<(Vec<IssueTokens>, Option<OtherTokens>), CoreError> {
    let mut issues: BTreeMap<i64, Vec<&Row>> = BTreeMap::new();
    for row in rows.iter().filter(|row| row.issue != 0) {
        issues.entry(row.issue).or_default().push(row);
    }
    let much = |rows: &[&Row]| rows.iter().map(|row| row.tokens()).sum::<i64>();
    let mut issues: Vec<(i64, Vec<&Row>)> = issues.into_iter().collect();
    let (by_price, limit) = listing.unwrap_or((false, LISTED as u32));
    if by_price {
        issues.sort_by_cached_key(|(_, rows)| {
            let mut total = Total::default();
            for row in rows {
                total.add(row);
            }
            (total.missing, Reverse(total.known))
        });
    } else {
        issues.sort_by_cached_key(|(_, rows)| Reverse(much(rows)));
    }
    let everybody: Vec<Agent> = everybody(conn)?
        .into_iter()
        .map(|(agent, _)| agent)
        .collect();
    let (mut listed, mut others) = (Vec::new(), Vec::new());
    let mut more = 0;
    for (issue, rows) in issues {
        let shown = names.remove(&issue);
        let full = listed.len() >= limit as usize;
        if full && shown.is_some() {
            more += 1;
        }
        let Some(IssueName {
            id,
            title,
            status_kind,
            ..
        }) = shown.filter(|_| !full)
        else {
            others.push(rows);
            continue;
        };
        let had_it = |agent: &&Agent| rows.iter().any(|row| row.crew == agent.id);
        let counts = sum(rows.iter().copied());
        listed.push(IssueTokens {
            id,
            title,
            status_kind,
            agents: everybody.iter().filter(had_it).cloned().collect(),
            tokens: much(&rows),
            sessions: counts.sessions,
            would_have_cost: counts.would_have_cost,
        });
    }
    let many = i64::try_from(others.len()).unwrap_or(i64::MAX);
    let all = some(others.iter().flatten().copied());
    let others = all.map(|all| OtherTokens {
        issues: many,
        more,
        would_have_cost: all.would_have_cost,
        tokens: all.read + all.written,
        sessions: all.sessions,
    });
    Ok((listed, others))
}

/// Whether some folder hasn't been read through yet, not even once. One that isn't there isn't
/// being read.
fn is_reading(conn: &Connection) -> Result<bool, CoreError> {
    let sql = "SELECT count(*) = 0 OR sum(read_at IS NULL AND NOT is_away) > 0 FROM token_folders
               WHERE left_at IS NULL";
    Ok(is_counting(conn)? && conn.query_row(sql, [], |r| r.get::<_, bool>(0))?)
}
