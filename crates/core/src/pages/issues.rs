//! A live list of issues in a page. In the text it is a code block named `issues` with a line for
//! each condition, such as `label: claims`, in words that anybody can read. The window and `non`
//! both ask here, so both show the same issues. No row ever goes into the text.
use nonlinear_wire::{Flag, IssueRow, IssuesBlock, SavedView, name_key};
use rusqlite::{Connection, params};
use serde_json::{Value, json};

use crate::claims::quiet_before;
use crate::teams::open_condition;
use crate::views::{BY_URGENCY, VISIBLE_TEAMS};
use crate::{Actor, CoreError, Ctx, Store, views_saved};

const MOST: usize = 50;
const NONE: &str = "none";
const PRIORITIES: [&str; 5] = [NONE, "urgent", "high", "medium", "low"];
/// What a filter can go by, with its word in the text. The first word is the one that is written.
const KEYS: &[(&str, &[&str])] = &[
    ("status", &["status"]),
    ("who", &["claimed by", "who"]),
    ("priority", &["priority"]),
    ("label", &["label", "labels"]),
    ("due", &["due"]),
    ("owner", &["owner", "owners"]),
    ("type", &["type"]),
    ("area", &["area"]),
    ("project", &["project"]),
    ("milestone", &["milestone"]),
    ("flag", &["flag", "flags"]),
    ("in_status", &["in status for more than"]),
];
const DUES: [&str; 4] = ["overdue", "today", "week", "later"];
const FLAGS: [&str; 8] = [
    "stuck",
    "waiting_on_you",
    "needs_your_check",
    "needs_owner",
    "running_quiet",
    "blocked",
    "same_files",
    "flagged",
];

enum Says {
    Team(String),
    View(String),
    Condition(Value),
    Empty,
    Unknown,
}
struct Line<'a> {
    text: &'a str,
    says: Says,
    /// It names something that isn't there any more.
    is_odd: bool,
}

/// Values that are written one after the other. One with a comma in it stands in quotes, and a
/// quote inside those is written twice.
fn values(text: &str) -> Vec<String> {
    let (mut all, mut now, mut quoted) = (Vec::new(), String::new(), false);
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            '"' if quoted && chars.next_if_eq(&'"').is_some() => now.push('"'),
            '"' if quoted || now.trim().is_empty() => quoted = !quoted,
            ',' if !quoted => all.push(std::mem::take(&mut now)),
            c => now.push(c),
        }
    }
    all.push(now);
    all.into_iter()
        .map(|one| one.trim().to_owned())
        .filter(|one| !one.is_empty())
        .collect()
}

fn written(value: &str) -> String {
    if value.contains(',') || value.starts_with('"') {
        format!("\"{}\"", value.replace('"', "\"\""))
    } else {
        value.to_owned()
    }
}

/// The names that something can have here, each with its number.
fn names(c: &Connection, by: &str) -> Result<Vec<(String, Value)>, CoreError> {
    let sql = match by {
        "status" => {
            "SELECT s.name,s.id FROM statuses s JOIN teams t ON t.id=s.team_id WHERE s.trashed_at IS NULL AND t.trashed_at IS NULL ORDER BY s.position,s.id"
        }
        "label" => {
            "SELECT coalesce(l.grp||' › ','')||l.name,l.id FROM labels l
             LEFT JOIN teams t ON t.id=l.team_id
             WHERE l.trashed_at IS NULL AND t.trashed_at IS NULL ORDER BY l.id"
        }
        "project" => {
            "SELECT p.name,p.id FROM projects p JOIN teams t ON t.id=p.team_id
             WHERE p.trashed_at IS NULL AND t.trashed_at IS NULL ORDER BY p.id"
        }
        "milestone" => {
            "SELECT m.name,m.id FROM milestones m JOIN projects p ON p.id=m.project_id
             JOIN teams t ON t.id=p.team_id WHERE m.trashed_at IS NULL AND p.trashed_at IS NULL
             AND t.trashed_at IS NULL ORDER BY m.id"
        }
        _ => return Ok(Vec::new()),
    };
    let mut q = c.prepare_cached(sql)?;
    Ok(
        q.query_map([], |r| Ok((r.get(0)?, json!(r.get::<_, i64>(1)?))))?
            .collect::<Result<_, _>>()?,
    )
}

/// What a word means for a condition. Nothing if there is no such thing.
fn meant(c: &Connection, by: &str, word: &str) -> Result<Vec<Value>, CoreError> {
    let key = name_key(word);
    let plain = key.to_lowercase();
    if by == "priority" {
        let found = PRIORITIES.iter().position(|one| *one == plain);
        return Ok(found.map(|n| json!(n)).into_iter().collect());
    }
    if plain == NONE && by != "in_status" {
        return Ok(vec![Value::Null]);
    }
    let of = |known: &[&str]| {
        let word = plain.replace(' ', "_");
        known.iter().find(|one| **one == word).map(|one| json!(one))
    };
    Ok(match by {
        "status" | "label" | "project" | "milestone" => names(c, by)?
            .into_iter()
            .filter(|(name, _)| {
                let name = name_key(name);
                name == key || name.rsplit(" › ").next() == Some(key.as_str())
            })
            .map(|(_, id)| id)
            .collect(),
        "due" => of(&DUES).into_iter().collect(),
        "flag" => of(&FLAGS)
            .into_iter()
            .chain((plain == "overdue").then(|| json!(plain)))
            .collect(),
        "in_status" => {
            let days = plain
                .trim_end_matches("days")
                .trim_end_matches("day")
                .trim();
            days.parse::<u32>()
                .ok()
                .map(|n| json!(n))
                .into_iter()
                .collect()
        }
        // As it is written on the issues.
        "who" | "owner" => {
            let mut q = c.prepare_cached("SELECT name FROM crew WHERE name_key=?1")?;
            let mut found: Vec<Value> = q
                .query_map([&key], |r| Ok(json!(r.get::<_, String>(0)?)))?
                .collect::<Result<_, _>>()?;
            if plain == "owner" {
                found.push(json!("owner"));
            }
            found
        }
        "type" | "area" => {
            let column = if by == "type" { "type" } else { "area" };
            let mut q = c.prepare_cached(&format!(
                "SELECT DISTINCT i.{column} FROM issues i JOIN teams t ON t.id=i.team_id
                 LEFT JOIN projects p ON p.id=i.project_id WHERE i.{column} IS NOT NULL
                 AND i.trashed_at IS NULL AND p.trashed_at IS NULL AND t.trashed_at IS NULL"
            ))?;
            let all: Vec<String> = q.query_map([], |r| r.get(0))?.collect::<Result<_, _>>()?;
            all.into_iter()
                .filter(|one| name_key(one) == key)
                .map(|one| json!(one))
                .collect()
        }
        _ => Vec::new(),
    })
}

fn read<'a>(c: &Connection, text: &'a str) -> Result<Vec<Line<'a>>, CoreError> {
    let mut lines = Vec::new();
    for text in text.lines() {
        let mut is_odd = false;
        let says = match text.split_once(':') {
            _ if text.trim().is_empty() => Says::Empty,
            None => Says::Unknown,
            Some((key, rest)) => {
                let key = name_key(key).to_lowercase();
                let (word, is) = match key.strip_suffix(" not") {
                    Some(word) => (word, false),
                    None => (key.as_str(), true),
                };
                let its = values(rest);
                let by = KEYS.iter().find(|(_, words)| words.contains(&word));
                match (word, by, its.as_slice()) {
                    ("team", _, [one]) if is => Says::Team(one.clone()),
                    ("view", _, [one]) if is => Says::View(one.clone()),
                    (_, Some((by, _)), [_, ..]) if is || *by != "in_status" => {
                        let mut any = Vec::new();
                        for one in &its {
                            let found = meant(c, by, one)?;
                            is_odd |= found.is_empty();
                            any.extend(found);
                        }
                        Says::Condition(json!({"by":by,"is":is,"any":any}))
                    }
                    _ => Says::Unknown,
                }
            }
        };
        lines.push(Line { text, says, is_odd });
    }
    Ok(lines)
}

fn has_team(c: &Connection, prefix: &str) -> Result<bool, CoreError> {
    let sql =
        "SELECT EXISTS(SELECT 1 FROM teams WHERE prefix=?1 COLLATE NOCASE AND trashed_at IS NULL)";
    Ok(c.query_row(sql, [prefix], |r| r.get(0))?)
}

/// A condition as a line of the block.
fn line_of(c: &Connection, condition: &Value) -> Result<Option<String>, CoreError> {
    let by = condition["by"].as_str().unwrap_or_default();
    let Some((_, words)) = KEYS.iter().find(|(one, _)| *one == by) else {
        return Ok(None);
    };
    let known = names(c, by)?;
    let mut all: Vec<String> = Vec::new();
    for value in condition["any"].as_array().into_iter().flatten() {
        let word = match value {
            Value::Null => NONE.to_owned(),
            Value::Number(n) if by == "priority" => {
                let n = n.as_u64().and_then(|n| usize::try_from(n).ok());
                n.and_then(|n| PRIORITIES.get(n))
                    .unwrap_or(&NONE)
                    .to_string()
            }
            Value::Number(n) if by == "in_status" => format!("{n} days"),
            Value::String(word) if matches!(by, "flag" | "due") => word.replace('_', " "),
            Value::String(word) => word.clone(),
            other => match known.iter().find(|(_, id)| id == other) {
                Some((name, _)) => name.clone(),
                None => continue,
            },
        };
        // Several teams can have a status of this name.
        if !all.contains(&word) {
            all.push(word);
        }
    }
    let not = if condition["is"] == false { " not" } else { "" };
    let values: Vec<_> = all.iter().map(|one| written(one)).collect();
    Ok((!all.is_empty()).then(|| format!("{}{not}: {}", words[0], values.join(", "))))
}

impl Store {
    /// The issues that a block in a page lists: at most 50, and how many more there are. An agent
    /// sees those of its teams.
    pub fn issues_block(&self, ctx: &Ctx, text: &str) -> Result<IssuesBlock, CoreError> {
        self.issues_block_from(ctx, text, 0, None)
    }

    pub fn issues_block_from(
        &self,
        ctx: &Ctx,
        text: &str,
        offset: u32,
        extra: Option<u32>,
    ) -> Result<IssuesBlock, CoreError> {
        self.read(|c| {
            let mut block = IssuesBlock::default();
            let mut filter = Vec::new();
            let mut views = Vec::new();
            for line in read(c, text)? {
                match line.says {
                    Says::Team(prefix) => {
                        if has_team(c, &prefix)? {
                            block.team = Some(prefix.to_ascii_uppercase());
                        } else {
                            block.unknown.push(line.text.into());
                            // No team is none of them, and not all.
                            filter.push(json!({"by":"status","is":true,"any":[{}]}));
                        }
                    }
                    Says::View(name) => match views_saved::named(c, ctx.actor, &name) {
                        Ok(view) => {
                            block.view = Some(view.id);
                            views.push(view);
                        }
                        Err(CoreError::Invalid(_)) => {
                            block.unknown.push(line.text.into());
                            filter.push(json!({"by":"status","is":true,"any":[{}]}));
                        }
                        Err(error) => return Err(error),
                    },
                    Says::Condition(condition) => {
                        if line.is_odd {
                            block.unknown.push(line.text.into());
                        }
                        // What isn't there fits no issue. Without a value it would fit all.
                        let is_empty = condition["any"].as_array().is_some_and(Vec::is_empty);
                        filter.push(if is_empty {
                            json!({"by":"status","is":condition["is"],"any":[{}]})
                        } else {
                            condition.clone()
                        });
                        block.filter.push(condition);
                    }
                    Says::Unknown => block.unknown.push(line.text.into()),
                    Says::Empty => {}
                }
            }
            views.push(SavedView {
                id: 0,
                revision: 0,
                name: String::new(),
                icon: String::new(),
                team: None,
                project: None,
                view: json!({"v":2,"filter":filter,"snoozed":"show"}),
                table: json!({}),
            });
            let (now, quiet) = (self.now(), quiet_before(c, self.now(), self.limits())?);
            let mut found = Vec::new();
            // The filters already read the flags and claims. Keep them for the order
            // so a question for the owner never hides behind “Show more”.
            let mut waiting = std::collections::HashSet::new();
            let mut active = std::collections::HashSet::new();
            for view in &views {
                found.push(views_saved::matching(c, view, now, quiet, |id, row| {
                    if row.flags.iter().any(|flag| matches!(flag, Flag::WaitingOnYou | Flag::NeedsYourCheck | Flag::NeedsOwner)) {
                        waiting.insert(id);
                    } else if row.claim.is_some() || row.status_kind == "progress" {
                        active.insert(id);
                    }
                })?);
            }
            let crew = match ctx.actor {
                Actor::Crew(id) => Some(id),
                _ => None,
            };
            let mut q = c.prepare_cached(&format!(
                "SELECT i.id FROM issues i JOIN teams t ON t.id=i.team_id JOIN statuses s ON s.id=i.status_id
                 WHERE i.trashed_at IS NULL AND t.trashed_at IS NULL AND {} AND {VISIBLE_TEAMS}
                 AND (?1 IS NULL OR t.prefix=?1) ORDER BY {BY_URGENCY}",
                open_condition("s.kind")
            ))?;
            let (mut first, mut working, mut others) = (Vec::new(), Vec::new(), Vec::new());
            for id in q.query_map(params![block.team, crew], |r| r.get(0))? {
                let id = id?;
                if !found.iter().all(|one| one.contains(&id)) {
                    continue;
                }
                block.total += 1;
                if waiting.contains(&id) {
                    first.push(id);
                    block.waiting += 1;
                } else if active.contains(&id) {
                    working.push(id);
                } else {
                    others.push(id);
                }
            }
            let limit = match (ctx.actor, extra) {
                (Actor::Owner, Some(extra)) => MOST.max(first.len()).saturating_add(extra as usize),
                _ => MOST,
            };
            let ids: Vec<_> = first.into_iter().chain(working).chain(others)
                .skip(offset as usize).take(limit).collect();
            block.more = block.total.saturating_sub(offset) - ids.len() as u32;
            let mut rows: std::collections::HashMap<i64, IssueRow> = crate::rows::numbered_where(
                Some(self),
                crew,
                c,
                "i.id IN (SELECT value FROM json_each(?1))",
                [json!(ids).to_string()],
                quiet,
            )?.into_iter().collect();
            block.rows = ids.iter().filter_map(|id| rows.remove(id)).collect();
            Ok(block)
        })
    }

    /// The text of a block after somebody chose something else in its menus. Whatever is still
    /// true stays as it is written, and so does a line that nobody here understands.
    pub fn issues_lines(
        &self,
        text: &str,
        team: Option<&str>,
        view: Option<i64>,
        filter: &[Value],
    ) -> Result<String, CoreError> {
        self.read(|c| {
            let says_something =
                |one: &Value| one["any"].as_array().is_some_and(|any| !any.is_empty());
            let mut left: Vec<&Value> = filter.iter().collect();
            let (mut team, mut view) = (team, view);
            let mut out: Vec<String> = Vec::new();
            for line in read(c, text)? {
                match &line.says {
                    // A team or view that isn't there any more lists nothing. Its line stays until
                    // somebody chooses another one: without it the list would show far too much.
                    Says::Team(prefix) => {
                        let stays = match team {
                            Some(one) => one.eq_ignore_ascii_case(prefix),
                            None => !has_team(c, prefix)?,
                        };
                        if stays {
                            team = None;
                            out.push(line.text.into());
                        }
                    }
                    Says::View(name) => {
                        let stays = match views_saved::named(c, Actor::Owner, name) {
                            Ok(one) => view == Some(one.id),
                            Err(CoreError::Invalid(_)) => view.is_none(),
                            Err(error) => return Err(error),
                        };
                        if stays {
                            view = None;
                            out.push(line.text.into());
                        }
                    }
                    Says::Condition(was) => {
                        let Some(at) = left.iter().position(|one| one["by"] == was["by"]) else {
                            continue;
                        };
                        let now = left.remove(at);
                        // Also a line about something that has another name by now: it lists nothing, and
                        // stays until somebody takes it away.
                        if now == was {
                            out.push(line.text.into());
                        } else if says_something(now) {
                            out.extend(line_of(c, now)?);
                        }
                    }
                    Says::Unknown | Says::Empty => out.push(line.text.into()),
                }
            }
            if let Some(id) = view
                && let Some(view) = views_saved::saved(c)?.into_iter().find(|one| one.id == id)
            {
                out.insert(0, format!("view: {}", written(&view.name)));
            }
            if let Some(team) = team {
                out.insert(0, format!("team: {team}"));
            }
            for condition in left.into_iter().filter(|one| says_something(one)) {
                out.extend(line_of(c, condition)?);
            }
            Ok(out.join("\n"))
        })
    }
}
