//! What happened, as a person reads it. The history keeps numbers of the database,
//! so that a new name never rewrites it. Here they are names again.

use std::collections::hash_map::Entry;
use std::collections::{BTreeMap, HashMap};

use rusqlite::{Connection, OptionalExtension, Params, params};
use serde_json::{Value, json};

use crate::clock::span;
use crate::edit_events::name_of as name_of_field;
use crate::edit_rules::{Kind, changed_by, field_of};
use crate::emptying::removed_words;
use crate::error::given_back;
use crate::history_fields::{comment_is_outside, field_words, people};
use crate::issues::{OUTSIDE, find_issue};
use crate::label_names::in_group;
use crate::pulls::about_a_pull;
use crate::sizes::at_once;
use crate::undo_rules::{Verdict, goes_back, why_not_in_history};
use crate::views::{Text, file_is_outside, shown};
use crate::{Actor, CanGoBack, CoreError, Ctx, Field, HistoryBy, HistoryLine, Ms, Store};

/// What can be read, and whether somebody outside wrote any of it.
type Said = (Option<String>, bool);

/// A label's group and its name.
type Label = (Option<String>, String);

/// Stands for a file that is in the trash or was removed for good.
const TRASHED_FILE: &str = "a file that is in Trash";
const REMOVED_FILE: &str = "a file that was permanently removed";

impl Store {
    /// Total time in each status, including the visit still in progress.
    pub fn in_statuses(&self, id: &str) -> Result<Vec<(i64, Ms)>, CoreError> {
        self.read(|conn| {
            let issue = find_issue(conn, id)?.id;
            let (current, since, created): (i64, Ms, Ms) = conn.query_row(
                "SELECT status_id, status_since, created_at FROM issues WHERE id = ?1",
                [issue],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )?;
            // A move to another team has the status number in place of its name.
            let mut statement = conn.prepare(
                "SELECT step, undoes, at, coalesce(before ->> 'column', before ->> 'status'),
                     before ->> 'status_since'
                 FROM events WHERE issue_id = ?1 AND kind IN ('issue.status', 'issue.team')
                     AND (kind = 'issue.team' OR before ->> 'column' IS NOT NULL)
                 ORDER BY id DESC",
            )?;
            let mut rows = statement.query([issue])?;
            // Work backwards so an undo of an undo leaves the original visit in place.
            // If another visit came between a change and its undo, both moves count.
            let mut moves = Vec::<(Option<i64>, Ms, i64, Ms)>::new();
            while let Some(row) = rows.next()? {
                if let Some(step) = row.get(0)?
                    && moves.last().is_some_and(|last| last.0 == Some(step))
                {
                    moves.pop();
                } else {
                    moves.push((
                        row.get(1)?,
                        row.get(2)?,
                        row.get(3)?,
                        row.get::<_, Option<Ms>>(4)?.unwrap_or(created),
                    ));
                }
            }
            let mut totals = BTreeMap::<i64, Ms>::new();
            let mut count = |status, start, end: Ms| {
                if end > start || status == current {
                    let total = totals.entry(status).or_default();
                    *total = total.saturating_add(end.saturating_sub(start).max(0));
                }
            };
            let (mut status, mut start, mut end) = (current, since, self.now());
            for (_, at, before, from) in moves {
                count(status, at, end);
                (status, start, end) = (before, from, at);
            }
            count(status, start, end);
            Ok(totals.into_iter().collect())
        })
    }

    /// The history of one issue or all of it, newest first. It leaves out draft saves, and that
    /// somebody looked at the Inbox: a window notes that by itself, and nobody chose it.
    /// `before` is the number of an event. Only earlier lines are given.
    pub fn history(
        &self,
        issue: Option<&str>,
        before: Option<i64>,
        limit: u32,
    ) -> Result<Vec<HistoryLine>, CoreError> {
        self.history_by(issue, before, limit, HistoryBy::Everyone)
    }

    /// The same, of the lines that these wrote. `limit` counts those only.
    pub fn history_by(
        &self,
        issue: Option<&str>,
        before: Option<i64>,
        limit: u32,
        by: HistoryBy,
    ) -> Result<Vec<HistoryLine>, CoreError> {
        self.history_at(issue, before, limit, by)
            .map(|(lines, _)| lines)
    }

    /// What of the owner's changes can still be taken back, and the newest event in the same
    /// snapshot.
    pub fn can_go_back(&self, limit: u32) -> Result<(CanGoBack, crate::Newest), CoreError> {
        at_once(limit as usize, "lines of the history")?;
        self.read(|conn| {
            let found = can_go_back(conn, limit as usize)?;
            Ok((found, crate::changes::newest(conn)?))
        })
    }

    /// The newest event in the same snapshot, even for the history of just one issue.
    pub fn history_at(
        &self,
        issue: Option<&str>,
        before: Option<i64>,
        limit: u32,
        by: HistoryBy,
    ) -> Result<(Vec<HistoryLine>, crate::Newest), CoreError> {
        at_once(limit as usize, "lines of the history")?;
        self.read(|conn| {
            let issue = issue
                .map(|id| find_issue(conn, id).map(|i| i.id))
                .transpose()?;
            // Local event numbers stay in order even when the clock goes backwards.
            let timed = by != HistoryBy::Local
                && conn.query_row(
                    "SELECT max(id) IS NOT NULL FROM imported_history",
                    [],
                    |r| r.get::<_, bool>(0),
                )?;
            let number = before.unwrap_or(i64::MAX);
            let at = if timed && before.is_some() {
                let sql = if number < 0 {
                    "SELECT at FROM imported_history WHERE id=-?1"
                } else {
                    "SELECT at FROM events WHERE id=?1"
                };
                let Some(at) = conn
                    .query_row(sql, [number], |r| r.get::<_, i64>(0))
                    .optional()?
                else {
                    return Ok((Vec::new(), crate::changes::newest(conn)?));
                };
                at
            } else {
                i64::MAX
            };
            // Read at most one page from each index. The batch itself already appears
            // in the full history, so only an issue needs the extra lookup.
            let mut history = Vec::new();
            let mut read = |table: &str, event: &str| -> Result<(), CoreError> {
                let past = table == "imported_history";
                // One issue has its own index. For all local events, use history_by.
                // Earlier lines can also be by people outside the crew.
                let theirs = match (past, issue, by) {
                    (_, _, HistoryBy::Everyone | HistoryBy::Local) => "",
                    (true, _, HistoryBy::Agents) => "AND who LIKE 'crew:%'",
                    (true, _, HistoryBy::Owner) => "AND who = 'owner'",
                    (false, Some(_), HistoryBy::Agents) => "AND actor LIKE 'crew:%'",
                    (false, Some(_), HistoryBy::Owner) => "AND actor = 'owner'",
                    (false, None, HistoryBy::Agents) => {
                        "AND actor <> 'system' AND (actor = 'owner') = 0"
                    }
                    (false, None, HistoryBy::Owner) => {
                        "AND actor <> 'system' AND (actor = 'owner') = 1"
                    }
                };
                let order = if past {
                    "imported_history.id ASC".into()
                } else {
                    format!("{event} DESC")
                };
                let one = if issue.is_some() {
                    format!("AND {table}.issue_id = ?4")
                } else {
                    String::new()
                };
                let (range, sort) = if timed {
                    (
                        format!("{table}.at<=?1 AND ({table}.at,{event})<(?1,?2)"),
                        format!("{table}.at DESC,"),
                    )
                } else {
                    (format!("{event}<?2"), String::new())
                };
                // Keep every write in the log. Show the last reaction of a burst once,
                // even when the page ends in the middle of it.
                let burst = if table == "events" {
                    "AND (events.kind <> 'issue.reaction' OR NOT EXISTS(
                       SELECT 1 FROM events newer WHERE newer.issue_id=events.issue_id
                       AND newer.id>events.id AND newer.at BETWEEN events.at AND events.at+30000
                       AND newer.kind='issue.reaction' AND newer.actor=events.actor))"
                } else {
                    ""
                };
                let select = history_select(table, event);
                let sql = format!(
                    "{select} AND {range} {one} {theirs} {burst} ORDER BY {sort}{order} LIMIT ?3"
                );
                let part = match issue {
                    Some(id) => lines(conn, &sql, params![at, number, limit, id], false)?,
                    None => lines(conn, &sql, params![at, number, limit], false)?,
                };
                history.extend(part);
                Ok(())
            };
            read("events", "events.id")?;
            if issue.is_some() && by != HistoryBy::Agents {
                read("import_issues", "import_issues.event")?;
            }
            if timed {
                read("imported_history", "-imported_history.id")?;
                history.sort_by_key(|line| std::cmp::Reverse((line.at, line.event)));
            } else if issue.is_some() {
                history.sort_by_key(|line| std::cmp::Reverse(line.event));
            }
            history.truncate(limit as usize);
            Ok((history, crate::changes::newest(conn)?))
        })
    }

    /// The same words and warnings as in the list, without shortening either side.
    pub fn history_texts(&self, ctx: &Ctx, event: i64) -> Result<HistoryLine, CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can read earlier texts. Ask the owner to look in History.".into(),
            ));
        }
        self.read(|conn| {
            let (select, which) = if event < 0 {
                (history_select("imported_history", "-imported_history.id"), "imported_history.id=-?1")
            } else {
                (history_select("events", "events.id"), "events.id=?1")
            };
            lines(conn, &format!("{select} AND {which}"), [event], true)?
                .pop()
                .filter(has_texts)
                .ok_or_else(|| CoreError::NotFound(
                    "These texts are no longer available. Close this window and check the history.".into(),
                ))
        })
    }
}

/// The local events that have a line. Nobody chose the others: a window saves them by itself.
const SHOWN: &str = "events.kind <> 'draft.set'
    AND NOT (events.kind='note' AND events.op IS 'keep_state')
    AND NOT (kind='pref.set' AND iif(json_valid(after), after ->> 'pref' IS 'inbox.visited', 0))
    AND NOT (kind='issue.outside' AND before=after
        AND iif(json_valid(before), before -> 'with' IS NOT NULL, 0))";

/// Who, what, from what and to what, and whether it can have words from outside, of a local event.
/// Even after undo clears the warning, later lines can quote the old words. The first text of the
/// edit can precede its warning in the same step.
const LOCAL: &str = "actor,kind,before,after,coalesce(i.outside,0) OR EXISTS(
    SELECT 1 FROM events m WHERE m.issue_id=events.issue_id
    AND m.kind='issue.outside' AND m.step <= events.id)";

/// So many lines of the owner's are looked at to find what goes back.
const LOOKED_AT: usize = 1000;

/// Whoever only answers and claims has many lines, and none of them goes back: they are left out by
/// their call, before anything else is looked up.
fn can_go_back(conn: &Connection, limit: usize) -> Result<CanGoBack, CoreError> {
    let mut statement = conn.prepare_cached(&format!(
        "SELECT id, step, op FROM events
         WHERE actor <> 'system' AND (actor = 'owner') = 1 AND {SHOWN} ORDER BY id DESC"
    ))?;
    let mut rows = statement.query([])?;
    let (mut looked_at, mut last) = (0, None);
    let mut looked_to = None;
    // All of a call goes back together, so its lines stay together too.
    let mut steps: HashMap<i64, bool> = HashMap::new();
    let mut shown: Vec<i64> = Vec::new();
    while let Some(row) = rows.next()? {
        if shown.len() >= limit || looked_at == LOOKED_AT {
            looked_to = last;
            break;
        }
        let (event, step): (i64, Option<i64>) = (row.get(0)?, row.get(1)?);
        looked_at += 1;
        last = Some(event);
        let op = row.get::<_, Option<String>>(2)?.unwrap_or_default();
        let goes = match step
            .filter(|_| goes_back(&op))
            .map(|step| (step, steps.entry(step)))
        {
            None => false,
            Some((_, Entry::Occupied(known))) => *known.get(),
            Some((step, Entry::Vacant(new))) => {
                let verdict = Verdict::of(conn, step)?;
                let is_offered =
                    |(event, _): &(i64, _)| why_not_in_history(Some(&verdict), *event).is_none();
                // The window that filed an issue can take that back, though no line offers it.
                let is_filing = matches!(op.as_str(), "create_issue" | "create_many");
                *new.insert(
                    is_filing && verdict.undone_by.is_none() || verdict.ways.iter().any(is_offered),
                )
            }
        };
        if goes || shown.is_empty() {
            shown.push(event);
        }
    }
    let sql = format!(
        "{} AND events.id IN (SELECT value FROM json_each(?1)) ORDER BY events.id DESC",
        history_select("events", "events.id")
    );
    let lines = lines(conn, &sql, [json!(shown).to_string()], false)?;
    Ok(CanGoBack { lines, looked_to })
}

/// Select whole calls, even when the last call has several lines.
pub(crate) fn by_agent(
    conn: &Connection,
    crew: i64,
    since: Ms,
    before: Option<i64>,
) -> Result<(Vec<HistoryLine>, usize), CoreError> {
    let who = Actor::Crew(crew).author()?;
    let sql = format!(
        "SELECT DISTINCT coalesce(step,id) AS first FROM events WHERE {SHOWN}
        AND actor=?1 AND at>=?2 AND id<?3 ORDER BY first DESC"
    );
    let mut query = conn.prepare_cached(&sql)?;
    let mut rows = query.query(params![who, since, before.unwrap_or(i64::MAX)])?;
    let mut steps = Vec::new();
    let mut left = 0;
    while let Some(r) = rows.next()? {
        if steps.len() < crate::sizes::AT_ONCE {
            steps.push(r.get::<_, i64>(0)?);
        } else {
            left += 1;
        }
    }
    let sql = format!(
        "{} AND coalesce(events.step,events.id) IN (SELECT value FROM json_each(?2))
        AND (events.actor=?1 OR (events.op='automation_run'
          AND events.kind NOT IN ('automation.run','automation.stop')
          AND (SELECT first_event<=events.id AND undone IS NULL FROM automation_runs
               WHERE event>=events.id ORDER BY event LIMIT 1)))
        ORDER BY events.id DESC",
        history_select("events", "events.id")
    );
    let mut group = lines(conn, &sql, params![who, json!(steps).to_string()], false)?;
    // Automations use the owner’s rights. The owner didn’t make these edits by hand.
    for line in &mut group {
        if line.by == "owner" {
            line.by = "system".into();
        }
    }
    Ok((group, left))
}

// Both ways of reading a line leave out the same private and removed words.
fn history_select(table: &str, event: &str) -> String {
    let past = table == "imported_history";
    let from = if table == "import_issues" {
        "import_issues JOIN events ON events.id=import_issues.event"
    } else {
        table
    };
    let (columns, step, undoes, visible) = if past {
        (
            "who,what,before,after,imported_history.outside",
            "NULL",
            "NULL",
            "imported_history.emptied_at IS NULL",
        )
    } else {
        (LOCAL, "step", "undoes", SHOWN)
    };
    format!(
        "SELECT {event},{table}.at,{columns},t.prefix||'-'||i.number,{step},{table}.issue_id,{undoes}
         FROM {from}
         LEFT JOIN issues i ON i.id={table}.issue_id LEFT JOIN teams t ON t.id=i.team_id
         WHERE {visible}"
    )
}

// An edit can also put words into an empty field or clear it. A new comment or a filing
// has no earlier version.
fn has_texts(line: &HistoryLine) -> bool {
    line.before != line.after
        && ((line.before.is_some() && line.after.is_some())
            || field_of(&line.what).is_some()
            || (line.imported && line.what == "description"))
}

// A comparison can stay open after its line has left the page. Only that one read
// needs the name of what was changed.
fn about_change(conn: &Connection, what: &str, side: &Value) -> Result<Option<String>, CoreError> {
    let Some((kind, _)) = changed_by(what) else {
        return Ok(None);
    };
    let (key, table) = kind.in_events();
    let Some(id) = side[key].as_i64() else {
        return Ok(None);
    };
    match kind {
        Kind::Fact => Ok(Some(format!("Fact number {id}"))),
        Kind::Crew => name_of(conn, id).map(Some),
        Kind::Label => label_names(conn, &json!([id])),
        Kind::Project | Kind::Team | Kind::Status => {
            one(conn, &format!("SELECT name FROM {table} WHERE id = ?1"), id)
        }
        Kind::Canvas => one(conn, "SELECT title FROM canvases WHERE id = ?1", id),
        Kind::Issue | Kind::Comment => Ok(None),
    }
}

fn lines(
    conn: &Connection,
    sql: &str,
    values: impl Params,
    whole: bool,
) -> Result<Vec<HistoryLine>, CoreError> {
    let mut statement = conn.prepare_cached(sql)?;
    let mut rows = statement.query(values)?;
    let mut lines = Vec::new();
    let mut push = |mut line: HistoryLine| {
        if !whole {
            // A change can start beyond the end of two identical previews.
            let compare = has_texts(&line);
            let mut cut = false;
            for text in [&mut line.before, &mut line.after].into_iter().flatten() {
                let start = given_back(text);
                cut |= start != *text;
                *text = start;
            }
            line.more_text = cut && compare;
        }
        lines.push(line);
    };
    // What one call did stands together, and is judged once.
    let mut verdicts: HashMap<i64, Verdict> = HashMap::new();
    // An agent can have many lines on one page, all under the same current name.
    let mut authors = HashMap::<String, String>::new();
    let mut author = |actor: String| -> Result<String, CoreError> {
        if let Some(name) = authors.get(&actor) {
            return Ok(name.clone());
        }
        let name = shown(conn, actor.clone())?;
        authors.insert(actor, name.clone());
        Ok(name)
    };
    while let Some(row) = rows.next()? {
        let what: String = row.get(3)?;
        let (event, step): (i64, Option<i64>) = (row.get(0)?, row.get(8)?);
        let issue = row.get(9)?;
        let mut about = match issue {
            Some(id) if whole => one(
                conn,
                "SELECT title FROM issues WHERE id = ?1 AND trashed_at IS NULL",
                id,
            )?,
            _ => None,
        };
        if event < 0 {
            let actor: String = row.get(2)?;
            let by_person = actor.starts_with("person:");
            push(HistoryLine {
                imported: true,
                review: None,
                event,
                step: None,
                at: row.get(1)?,
                by: author(actor)?,
                by_person,
                issue: row.get(7)?,
                about,
                what,
                before: row.get(4)?,
                after: row.get(5)?,
                more_text: false,
                outside: row.get(6)?,
                together: 0,
                undone_by: None,
                can_undo: false,
                undone: false,
                undoes: None,
                why_not: Some(crate::undo_rules::IMPORTED.into()),
                undo_reason: None,
            });
            continue;
        }
        let verdict = match step {
            Some(step) => Some(match verdicts.entry(step) {
                Entry::Occupied(known) => known.into_mut(),
                Entry::Vacant(new) => new.insert(Verdict::of(conn, step)?),
            }),
            None => None,
        };
        // One that can't be read must not keep the others from being shown.
        let side = |stored: String| serde_json::from_str(&stored).unwrap_or(Value::Null);
        let (before, after) = (side(row.get(4)?), side(row.get(5)?));
        let review = if what == "pull.comments" {
            after["pull"].as_i64()
        } else {
            None
        };
        let issue_is_outside: bool = row.get(6)?;
        if what == "bell.arrived" || (what == "bell.set" && issue.is_none()) {
            let target = if what == "bell.arrived" {
                Some("saved_views")
            } else {
                after["target"].as_str()
            };
            about = match (target, after["view"].as_i64().or_else(|| after["id"].as_i64())) {
                (Some("projects"), Some(id)) => one(conn,
                    "SELECT p.name FROM projects p JOIN teams t ON t.id=p.team_id
                     WHERE p.id=?1 AND p.trashed_at IS NULL AND t.trashed_at IS NULL", id)?,
                (Some("saved_views"), Some(id)) => one(conn,
                    "SELECT v.name FROM saved_views v LEFT JOIN projects p ON p.id=v.project_id
                     LEFT JOIN teams t ON t.id=coalesce(p.team_id,v.team_id)
                     WHERE v.id=?1 AND v.trashed_at IS NULL AND p.trashed_at IS NULL AND t.trashed_at IS NULL", id)?,
                _ => None,
            };
        } else if whole && issue.is_none() {
            about = about_change(conn, &what, &before)?;
        }
        let of_the_trash = trashed_words(conn, event, &what, &before, issue, issue_is_outside)?;
        let undone_by = verdict
            .as_ref()
            .and_then(|v| v.undone_by.clone())
            .map(&mut author)
            .transpose()?;
        let (why_not, undo_reason) = match why_not_in_history(verdict.as_deref(), event) {
            Some((why, reason)) => (Some(why.to_owned()), reason),
            None => (None, None),
        };
        let issues = if what == "import.batch" {
            after["issues"]
                .as_u64()
                .and_then(|n| usize::try_from(n).ok())
                .unwrap_or(0)
        } else {
            verdict.map_or(0, |v| v.issues)
        };
        let named = outside_name(conn, &what, &before)? || outside_name(conn, &what, &after)?;
        let [(before, was_outside), (after, is_outside)] = match of_the_trash {
            Some(sides) => sides,
            None if what == "page.change" && after["change"]["rename"].is_object() => [
                (before["name"].as_str().map(str::to_owned), false),
                (
                    after["change"]["rename"]["name"]
                        .as_str()
                        .map(str::to_owned),
                    false,
                ),
            ],
            None if matches!(
                what.as_str(),
                "docs_folder.change"
                    | "docs_folder.permission"
                    | "docs_folder.kept"
                    | "docs_folder.written"
                    | "page.new"
                    | "page.version"
                    | "page.change"
                    | "page.move"
                    | "page.suggest"
                    | "page.suggest_why"
                    | "page.suggest_answer"
            ) =>
            {
                [
                    (None, false),
                    words(conn, event, &what, &after, issue_is_outside)?,
                ]
            }
            None if what == "owner.sidebar"
                && before["layout"]["hidden"].as_array().map(Vec::len)
                    == after["layout"]["hidden"].as_array().map(Vec::len) =>
            {
                let summary = [
                    ("hidden", "Changed which places are hidden"),
                    ("names", "Renamed a section"),
                    ("sections", "Changed the order of sections"),
                    ("places", "Changed the order of places"),
                    ("projects", "Changed the order of projects"),
                    ("views", "Changed the order of saved views"),
                    ("folded", "Expanded or collapsed a section"),
                ]
                .into_iter()
                .find(|(key, _)| before["layout"][key] != after["layout"][key])
                .map_or("Changed sidebar pins or folders", |(_, words)| words);
                [(None, false), (Some(summary.into()), false)]
            }
            None => [
                words(conn, event, &what, &before, issue_is_outside)?,
                words(conn, event, &what, &after, issue_is_outside)?,
            ],
        };
        let actor: String = row.get(2)?;
        let by_person = actor.starts_with("person:");
        push(HistoryLine {
            imported: false,
            review,
            event,
            step,
            at: row.get(1)?,
            by: author(actor)?,
            by_person,
            issue: row.get(7)?,
            about,
            outside: was_outside || is_outside || named,
            what,
            before,
            after,
            more_text: false,
            can_undo: why_not.is_none(),
            together: issues.saturating_sub(usize::from(issue.is_some())),
            undone: undone_by.is_some(),
            undone_by,
            undoes: row.get(10)?,
            why_not,
            undo_reason,
        });
    }
    Ok(lines)
}

// A local event can name something that came with the copy.
fn outside_name(conn: &Connection, kind: &str, side: &Value) -> Result<bool, CoreError> {
    if kind.starts_with("brain.")
        && let Some(id) = side["brain"].as_i64()
    {
        return Ok(conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM brain WHERE id=?1 AND outside)",
            [id],
            |r| r.get(0),
        )?);
    }
    let (of, key) = match kind {
        "issue.status" => ("status", "column"),
        "issue.project" | "team.who_checks" => ("project", "project"),
        "label.join" | "label.unjoin" if side["into"].is_i64() => ("label", "into"),
        "issue.label" | "project.labels" => {
            if let Some(ids) = side["fields"]["labels"]["add"].as_array() {
                for id in ids.iter().filter_map(Value::as_i64) {
                    if crate::imported::from_outside(conn, "label", id)? {
                        return Ok(true);
                    }
                }
            }
            return Ok(false);
        }
        _ => match kind.split_once('.') {
            Some((of @ ("status" | "label" | "project"), _)) => (of, of),
            _ => return Ok(false),
        },
    };
    let id = if kind == "team.who_checks" {
        side["fields"]["who_checks"][key].as_i64()
    } else {
        side[key].as_i64().or_else(|| side["fields"][key].as_i64())
    };
    match id {
        Some(id) => crate::imported::from_outside(conn, of, id),
        None => Ok(false),
    }
}

/// What went into the trash stands before that, and what came back after it. Nothing if the
/// event is about something else.
fn trashed_words(
    conn: &Connection,
    event: i64,
    kind: &str,
    before: &Value,
    issue: Option<i64>,
    issue_is_outside: bool,
) -> Result<Option<[Said; 2]>, CoreError> {
    let (of, is_back) = match kind.split_once('.') {
        Some((of, "trash" | "retire")) => (of, false),
        Some((of, "put_back" | "bring_back")) => (of, true),
        _ => return Ok(None),
    };
    let id = before[of].as_i64();
    let named = |sql| Ok::<_, CoreError>(id.map(|id| one(conn, sql, id)).transpose()?.flatten());
    let said = match of {
        "issue" => {
            let sql = "SELECT title FROM issues WHERE id = ?1 AND emptied_at IS NULL";
            let title = issue.map(|id| one(conn, sql, id)).transpose()?.flatten();
            let outside = title.is_some() && Text::Own.is_outside(issue_is_outside);
            (title, outside)
        }
        // Nobody reads what a comment says while it is in the trash.
        "comment" => comment(conn, event, id)?,
        "attachment" => match id.map(|id| file(conn, id)).transpose()?.flatten() {
            Some(file) => (Some(file.name), file.outside),
            None => (None, false),
        },
        "link" => link(conn, id)?,
        "label" => (label_names(conn, &json!([id]))?, false),
        "brain" => (fact(conn, event, id)?, false),
        "view" => (
            named("SELECT name FROM saved_views WHERE id = ?1 AND emptied_at IS NULL")?,
            false,
        ),
        "own_field" => (
            named("SELECT name FROM own_fields WHERE id = ?1 AND emptied_at IS NULL")?,
            false,
        ),
        "docs_folder" => (
            named("SELECT name FROM docs_folders WHERE id=?1 AND emptied_at IS NULL")?,
            true,
        ),
        "page" => (
            named("SELECT name FROM pages WHERE id = ?1 AND emptied_at IS NULL")?,
            false,
        ),
        "project" => (named("SELECT name FROM projects WHERE id = ?1")?, false),
        "milestone" => (named("SELECT name FROM milestones WHERE id = ?1")?, false),
        "team" => (
            named("SELECT name || ' (' || prefix || ')' FROM teams WHERE id = ?1")?,
            false,
        ),
        "crew" => (id.map(|id| name_of(conn, id)).transpose()?, false),
        // By its number alone. Its name is made of the owner's words.
        "message" => (id.map(|id| format!("Message m{id}")), false),
        "chat" => (id.map(chat_number), false),
        "canvas" => (id.map(|n| format!("Canvas {n}")), false),
        "note" => (id.map(|n| format!("Note {n}")), false),
        "initiative" => (
            named("SELECT name FROM initiatives WHERE id=?1 AND emptied_at IS NULL")?,
            false,
        ),
        "look" => (named("SELECT name FROM looks WHERE id = ?1")?, false),
        "font" => (named("SELECT name FROM fonts WHERE id = ?1")?, false),
        _ => return Ok(None),
    };
    let nothing = (None, false);
    Ok(Some(match is_back {
        true => [nothing, said],
        false => [said, nothing],
    }))
}

/// What one side of an event of a kind says, if a person can read anything in it.
fn words(
    conn: &Connection,
    event: i64,
    kind: &str,
    side: &Value,
    issue_is_outside: bool,
) -> Result<Said, CoreError> {
    let text = |key: &str| side[key].as_str().map(str::to_owned);
    let number = |key: &str| side[key].as_i64();
    let records = || {
        number("count")
            .and_then(|n| usize::try_from(n).ok())
            .map(|n| nonlinear_wire::counted(n, "record"))
    };
    let crew = || number("crew").map(|id| name_of(conn, id)).transpose();
    // What stands on the issue, and is from outside if that is.
    let its = |said: Option<String>, text: Text| {
        let outside = said.is_some() && text.is_outside(issue_is_outside);
        Ok((said, outside))
    };
    // Nobody reads what a comment said either while it is in the trash.
    if kind == "comment.body" && !shows(conn, number("comment"))? {
        return Ok((None, false));
    }
    if let Some(field) = field_of(kind) {
        let value = &side["fields"][name_of_field(field)];
        // A blank field says nothing in an undo question. Copy still needs every line break.
        let said = match value.as_str() {
            Some(text) if !text.is_empty() && text.trim().is_empty() => Some(text.to_owned()),
            _ => field_words(conn, field, value)?,
        };
        return match kind {
            "comment.body" => {
                let outside = said.is_some() && comment_is_outside(conn, number("comment"))?;
                Ok((said, outside))
            }
            // Nobody else but the issue's own author says these.
            "issue.title" | "issue.description" | "issue.type" | "issue.area" | "issue.touches"
            | "issue.done_means" => its(said, Text::Own),
            _ => Ok((said, false)),
        };
    }
    let ours = match kind {
        "issue.outside" => side["outside"]
            .as_bool()
            .map(|_| "Includes text from outside the crew".into()),
        "import.batch" => records().map(|n| format!("Imported {n}")),
        "import.page" => records()
            .zip(text("kind"))
            .map(|(n, k)| format!("Kept {n} of {k}")),
        "link.add" => return link(conn, number("link")),
        "issue.snooze" | "issue.snooze_time" if !side.is_null() => Some(
            number("until_ms")
                .map(|ms| format!("Until {}", nonlinear_wire::Times::here().at(ms)))
                .unwrap_or_else(|| {
                    text("until").map_or_else(
                        || "Until the next update".into(),
                        |day| format!("Until {day}"),
                    )
                }),
        ),
        "automation.stop" | "automation.tell" => return its(text("reason"), Text::Own),
        "automation.skip" | "automation.unskip" => {
            number("at").map(|ms| format!("Next run {}", nonlinear_wire::Times::here().at(ms)))
        }
        "automation.undo" => side["runs"].as_array().map(|runs| match runs.len() {
            1 => "Undid one run".into(),
            n => format!("Undid {n} runs"),
        }),
        "initiative.save" => {
            return its(side["value"]["name"].as_str().map(str::to_owned), Text::Own);
        }
        "cycle.dates" => side["dates"].as_array().and_then(|dates| {
            Some(format!(
                "{} to {}",
                dates.first()?.as_str()?,
                dates.get(1)?.as_str()?
            ))
        }),
        "cycle.end" => text("ends_on"),
        "automation.run" | "automation.save" | "template.save" | "milestone.save" => {
            return its(text("name"), Text::Own);
        }
        "house_rule.save" => return its(text("words"), Text::Own),
        // The words are on the project's page.
        "update.edit" => return its(text("text"), Text::Own),
        "update.draft" | "update.publish" | "update.discard" => {
            let name = match number("project") {
                Some(id) => one(conn, "SELECT name FROM projects WHERE id = ?1", id)?,
                None => None,
            };
            return its(name, Text::Own);
        }
        "team.triage" => {
            let rule = &side["rule"];
            let intake = if rule["agents_wait"] == true {
                "Agent findings go to Triage"
            } else {
                "Agent findings skip Triage"
            };
            let who = match rule["sorted_by"].as_i64() {
                Some(id) => format!("you and {}", name_of(conn, id)?),
                None => "only you".into(),
            };
            let needs = rule["needs"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|field| match field.as_str()? {
                    "type" => Some("Type"),
                    "priority" => Some("Priority"),
                    "project" => Some("Project"),
                    "done_means" => Some("Done means"),
                    _ => None,
                })
                .collect::<Vec<_>>();
            let mut words = format!("{intake} · {who}");
            if !needs.is_empty() {
                words.push_str(&format!(" · Required for To do: {}", needs.join(", ")));
            }
            Some(words)
        }
        "issue.create" => return its(text("title"), Text::Own),
        "attachment.add" => {
            let file = number("attachment").map(|id| file(conn, id)).transpose()?;
            let outside = file.flatten().is_some_and(|file| file.outside);
            // Where it was, if that wasn't where the agent worked.
            let said = match (text("name"), text("from")) {
                (Some(name), Some(from)) => Some(format!("{name} (from {})", in_one_line(&from))),
                (name, _) => name,
            };
            return Ok((said, outside));
        }
        "account.add" | "account.remove" | "account.rename" | "project.add" | "status.add"
        | "crew.add" => text("name"),
        "hooks.add" | "hooks.take_away" => text("place"),
        "issue.status" => text("status").map(|status| match (stuck(side), number("pull")) {
            (Some(why), _) => format!("{status}, stuck: {why}"),
            (None, Some(pull)) => format!("{status}, because of pull request {pull}"),
            (None, None) => status,
        }),
        "pull.comments" => {
            side["count"]
                .as_u64()
                .zip(side["number"].as_u64())
                .map(|(count, number)| {
                    let s = if count == 1 { "" } else { "s" };
                    format!("{count} new comment{s} on pull request {number}")
                })
        }
        "pull.alert" => side["number"].as_u64().map(|number| {
            if side["kind"] == "pull_failed" {
                format!("A check failed on pull request {number}")
            } else {
                format!("New comments on pull request {number}")
            }
        }),
        "pull.change" | "pull.new" | "pull.verdict" => about_a_pull(conn, side)?,
        "repo.name" => text("name"),
        "owner.chat_context" => Some(crate::chat_context::describe(side)),
        "repo.default_branch" => {
            let branch = text("branch");
            let outside = branch.is_some();
            return Ok((branch, outside));
        }
        "team.merging" => Some("Changed who may merge and how".into()),
        "repo.work" => Some("Changed repository settings".into()),
        "repo.approve" | "repo.merge_approval" => Some(
            if side["value"] == true {
                "Approved this commit for merging"
            } else {
                "No approval for this commit"
            }
            .into(),
        ),
        "repo.trust" => Some(
            if side["value"].is_null() {
                "Author isn’t on the trusted list"
            } else {
                "Author is on the trusted list"
            }
            .into(),
        ),
        "repo.folder" => Some(
            if side["value"] == true {
                "Added a working copy"
            } else {
                "Took a working copy off the list"
            }
            .into(),
        ),
        "claim.started" if !side.is_null() => Some("Started work in a separate folder".into()),
        "pull.link" => Some(
            match side["value"][0].as_str() {
                Some("finishes") => "This pull request finishes the issue",
                Some("part") => "This pull request does part of the work",
                Some("related") => "This pull request is related",
                _ => "No link to the pull request",
            }
            .into(),
        ),
        "owner.tools" => Some(
            match side["same"].as_bool() {
                Some(true) => "Same tool",
                Some(false) => "Separate tools",
                None => "No answer",
            }
            .into(),
        ),
        // The level that applied, which isn't always one of its own.
        "issue.proof_level" => text("proof_level"),
        "issue.not_related" => text("name"),
        "issue.relate" | "issue.unrelate" | "issue.wait_pull" | "issue.release_pull" => {
            relation(side, false)
        }
        "issue.team" => text("issue"),
        "owner.sidebar" => side["layout"]["hidden"]
            .as_array()
            .map(|items| nonlinear_wire::counted(items.len(), "hidden place")),
        "owner.favorites" => side
            .as_array()
            .map(|items| nonlinear_wire::counted(items.len(), "sidebar pin")),
        "bell.set" => match side["bell"].as_str() {
            Some("default") => Some("Use notification defaults".into()),
            Some("everything") => Some("All activity".into()),
            Some("needs_me") => Some("Only when I’m needed".into()),
            Some("nothing") => Some("Mute".into()),
            _ => match &side["bell"]["view"] {
                view if view["begins"] == true && view["finished"] == true => {
                    Some("Issues added to this view and completed issues".into())
                }
                view if view["begins"] == true => Some("Issues added to this view".into()),
                view if view["finished"] == true => Some("Completed issues".into()),
                _ => None,
            },
        },
        "bell.arrived" => number("count")
            .and_then(|n| usize::try_from(n).ok())
            .map(|count| nonlinear_wire::counted(count, "issue")),
        "view.save" => side["saved"]["name"].as_str().map(str::to_owned),
        "label.create" => text("name").map(|name| in_group(text("group").as_deref(), &name)),
        "team.add" => text("name").zip(text("prefix")).map(|(name, prefix)| {
            // Both, because either is what somebody may know it by.
            format!("{name} ({prefix})")
        }),
        "claim.start" => crew()?.map(|name| match side["kind"].as_str() {
            Some("check") => format!("{name}, to check it"),
            _ => name,
        }),
        // Whose it was before, and why it ended after.
        "claim.end" => match text("reason") {
            Some(reason) => Some(ending(&reason, text("words"))),
            None => crew()?,
        },
        // Who was asked.
        "claim.ask_handoff" => number("claim")
            .map(|claim| crew_of_claim(conn, claim))
            .transpose()?
            .flatten(),
        "claim.override" => side["blocked_by"].as_array().and_then(|by| {
            let by: Vec<&str> = by.iter().filter_map(Value::as_str).collect();
            (!by.is_empty()).then(|| by.join(", "))
        }),
        "check.wait" => side["waits"].as_bool().map(|waits| match waits {
            true => "Waiting for the owner".into(),
            false => "Check undone".into(),
        }),
        "comment.add" | "check.fail" | "check.pass" => {
            return comment(conn, event, number("comment"));
        }
        "proof.add" => {
            return match number("line") {
                Some(line) => proof_of_line(conn, line, side),
                None => comment(conn, event, number("comment")),
            };
        }
        "handoff.add" => return handoff(conn, number("handoff"), issue_is_outside),
        "issue.reaction" => text("reason"),
        "own_field.save" => side["saved"]["name"].as_str().map(str::to_owned),
        "issue.own" => text("words").filter(|_| !side["value"].is_null()),
        "issue.woke" => text("reason"),
        "ask.new" => return Ok(asked(text("question"))),
        // What it was about.
        "ask.over" => {
            let ask =
                number("ask").map(|id| one(conn, "SELECT question FROM asks WHERE id = ?1", id));
            return Ok(asked(ask.transpose()?.flatten()));
        }
        "ask.answer" | "ask.reopen" | "ask.report" => text("answer"),
        "triage.told" | "ask.told" | "claim.told" | "room.told" | "house_rule.told"
        | "review.told" | "opinion.told" | "opinion.writer" | "vote.told" | "canvas.heard"
        | "code.heard" | "crew.key" => crew()?,
        // Who was asked and who has voted, never what anybody said.
        "issue.review" => text("summary"),
        "opinion.ask" | "vote.ask" => people(conn, &side["asked"])?,
        "opinion.say" | "opinion.summary" => None,
        "vote.say" => side["again"].as_bool().map(|again| {
            if again {
                "Changed vote"
            } else {
                "Response to the vote"
            }
            .to_owned()
        }),
        "opinion.end" | "vote.end" => number("voted")
            .zip(number("of"))
            .map(|(n, of)| format!("{n} of {of} responded")),
        "vote.settle" => side["settled"].as_bool().map(|settled| {
            if settled {
                "Estimate unchanged"
            } else {
                "Awaiting your decision"
            }
            .to_owned()
        }),
        "room.say" => match number("message") {
            Some(id) => Some(
                match one(
                    conn,
                    "SELECT 'm' || answers FROM messages WHERE id=?1 AND answers IS NOT NULL",
                    id,
                )? {
                    Some(parent) => format!("Message m{id} in reply to {parent}"),
                    None => format!("Message m{id}"),
                },
            ),
            None => None,
        },
        "room.list" | "room.hide" => text("issue"),
        "room.read" => number("count")
            .and_then(|n| usize::try_from(n).ok())
            .map(|n| nonlinear_wire::counted(n, "message"))
            .or_else(|| text("upto").map(|id| format!("Through {id}"))),
        "brain.add" => fact(conn, event, number("brain"))?,
        "docs_folder.add"
        | "docs_folder.change"
        | "docs_folder.permission"
        | "docs_folder.kept"
        | "docs_folder.written" => number("docs_folder")
            .map(|id| {
                one(
                    conn,
                    "SELECT name FROM docs_folders WHERE id=?1 AND emptied_at IS NULL",
                    id,
                )
            })
            .transpose()?
            .flatten(),
        "page.new"
        | "page.version"
        | "page.check"
        | "page.wrong"
        | "page.change"
        | "page.move"
        | "page.settle"
        | "page.suggest"
        | "page.suggest_why"
        | "page.suggest_answer" => number("page")
            .map(|id| {
                one(
                    conn,
                    "SELECT name FROM pages WHERE id=?1 AND emptied_at IS NULL",
                    id,
                )
            })
            .transpose()?
            .flatten(),
        "session.continue" | "session.start" => text("program")
            .zip(text("folder"))
            .map(|(program, folder)| format!("{program} in {folder}")),
        "session.clear" | "session.end" | "session.lapse" | "session.run" | "session.run_end"
        | "session.take_over" => {
            place_of(conn, side)?.map(|(_, program, folder)| format!("{program} in {folder}"))
        }
        // Nonlinear does that by itself, so the line has to say whose files they are.
        "session.watch" => place_of(conn, side)?.zip(side["watched"].as_bool()).map(
            |((name, _, folder), watched)| {
                let how = if watched { "watched" } else { "not watched" };
                format!("{name} in {folder}, {how}")
            },
        ),
        "backup.second_folder" => text("folder"),
        "backup.not_copied" => number("first").zip(number("second")).map(not_copied),
        "clock.gap" => number("from").zip(number("to")).map(gap),
        "requests.forget" => number("replies").map(|replies| match replies {
            1 => "1 reply older than 7 days".into(),
            _ => format!("{replies} replies older than 7 days"),
        }),
        "inbox.read" => number("lines").map(|lines| match lines {
            1 => "1 line of the inbox".into(),
            _ => format!("{lines} lines of the inbox"),
        }),
        "pref.set" => text("pref"),
        "look.wear" => crate::looks::words(side),
        "font.add" | "font.name" | "look.add" | "look.name" => text("name"),
        "owner.name" => text("name"),
        "crew.talk" => crate::crew_talk::words(side),
        "claim.rest" => number("expires_at")
            .map(|ms| format!("Claim kept until {}", nonlinear_wire::Times::here().at(ms))),
        "run.limit" => crew()?.map(|name| format!("{name} reported a plan limit")),
        "owner.stop" => side.as_bool().map(|stop| {
            if stop {
                "Stopped everything".into()
            } else {
                "Resumed work".into()
            }
        }),
        "owner.pause" => crate::pause::words(conn, side)?,
        "owner.waits_for_me" => side
            .get("limit")
            .and_then(|limit| serde_json::from_value(limit.clone()).ok())
            .map(crate::waits_for_me::words),
        // Before it the one that went, and after it the one that everything has instead.
        "label.join" | "label.unjoin" => {
            label_names(conn, &json!([number("label").or(number("into"))]))?
        }
        "folder.name" => text("name")
            .zip(text("folder"))
            .zip(side["counts"].as_bool())
            .map(|((name, folder), counts)| {
                let says = if counts { "yes" } else { "no" };
                format!("{name} in {}: {says}", in_one_line(&folder))
            }),
        "folders.ask" => side["on"].as_bool().map(|on| match on {
            true => "You are asked about new folders".into(),
            false => "You aren't asked about new folders".into(),
        }),
        "tokens.count" => side["on"].as_bool().map(|on| match on {
            true => "Tokens are counted".into(),
            false => "Tokens aren't counted".into(),
        }),
        "trash.empty" => removed_words(side),
        "trash.finished" => number("files").map(|_| {
            let at_work = "in the name of a folder where an agent is still at work";
            let but = match ["in_backups", "at_work"].map(|what| side[what] == json!(true)) {
                [false, false] => String::new(),
                [true, false] => " but in backups".into(),
                [false, true] => format!(" but {at_work}"),
                [true, true] => format!(" but in backups and {at_work}"),
            };
            format!("Nothing of it is left{but}")
        }),
        // ---- Chats with AI models: which one, and never a word of it. ----
        "company_key.change" => number("key_id").map(|id| format!("API key {id}")),
        "company_key.limit" => side
            .get("month")
            .map(|_| "Monthly limit for all API keys".into()),
        "company_key.pick" => {
            number("key_id").map(|id| format!("Selected a model for API key {id}"))
        }
        "canvas.new" | "canvas.change" | "canvas.issue" | "canvas.filed" => {
            number("canvas").map(|id| format!("Canvas {id}"))
        }
        "note.state" => number("note").map(|id| {
            let state = match side["state"].as_str() {
                Some("settled") => "Resolved",
                Some("did") => "Done",
                _ => "Open",
            };
            format!("Note {id} · {state}")
        }),
        "note.add" | "note.answer" | "note.issue" | "note.line" | "note.give" | "note.pin"
        | "note.place" | "note.settle" | "note.seen" => {
            number("note").map(|id| format!("Note {id}"))
        }
        "chat.keep" => {
            let mut time = match side["days"].as_u64() {
                Some(1) => "1 day".into(),
                Some(days) => format!("{days} days"),
                None => "For good".into(),
            };
            if side["also_here"] == true {
                time.push_str(", including chats begun here");
            }
            if side["paused"] == true {
                time.push_str(" (paused)");
            }
            Some(time)
        }
        "chat.refresh" | "chat.refreshed" | "chat.brought" | "chat.again" | "chat.model"
        | "chat.name" | "chat.new" | "chat.say" | "chat.tune" | "chat.offer_choice"
        | "chat.took_offer" | "chat.chapter" | "chat.branch" => number("chat").map(chat_number),
        "chat.answer" => number("chat").map(|chat| {
            let how = match side["state"].as_str() {
                Some("whole") => "the answer is there",
                Some("failed") => "the answer ended with a fault",
                _ => "the answer stopped before its end",
            };
            format!("{}: {how}", chat_number(chat))
        }),
        // The owner's own models. What was opened is in words of Nonlinear's own.
        "mac_model.add" | "mac_model.away" | "mac_model.back" | "mac_model.change" => {
            number("mac_model").map(own_model_number)
        }
        "mac_model.open" => number("mac_model")
            .zip(text("opens"))
            .map(|(model, opens)| format!("{} {opens}", own_model_number(model))),
        "mac_engine.change" => text("engine"),
        "code.save" => text("lines"),
        // Which model stays out: its name can be anything.
        "tuning.usual" => side
            .as_object()
            .map(|_| "How new chats with a model are set".into()),
        // A column that was numbered again has only numbers in it. Anything else is
        // newer than this program.
        _ => None,
    };
    Ok((ours, false))
}

/// What the history calls a chat.
fn chat_number(chat: i64) -> String {
    format!("Chat number {chat}")
}

/// What the history calls one of the owner's own models: a name can be anything.
fn own_model_number(model: i64) -> String {
    format!("Own model number {model}")
}

/// What was asked. Nonlinear's own notices can name files of several issues, and their
/// text says which of those are from outside.
fn asked(question: Option<String>) -> Said {
    let mut lines = question.iter().flat_map(|question| question.lines());
    let outside = lines.any(|line| line == OUTSIDE);
    (question, outside)
}

/// A path as it can stand in a line. Names are refused if they hide something, but a file on
/// a Mac can be called anything.
fn in_one_line(path: &str) -> String {
    nonlinear_wire::line_shown(path).into_owned()
}

/// How many files the last backup lacks, in the first folder and in the second.
fn not_copied((first, second): (i64, i64)) -> String {
    let files = |count: i64| match count {
        1 => "1 file wasn't copied".to_owned(),
        _ => format!("{count} files weren't copied"),
    };
    match (first, second) {
        (0, 0) => "Every file was copied".into(),
        (_, 0) => files(first),
        (0, _) => format!("{} to the second folder", files(second)),
        _ => format!(
            "{}, and {} to the second folder",
            files(first),
            files(second)
        ),
    }
}

/// How far the clock went at once. The Mac slept, Nonlinear didn't run, or the clock was
/// changed.
fn gap((from, to): (Ms, Ms)) -> String {
    let by = span(from.abs_diff(to));
    if to < from {
        format!("The clock went back by {by}.")
    } else {
        format!("The clock is {by} further on. That time doesn't count.")
    }
}

/// One text by the number of its row. Nothing if that is gone.
pub(crate) fn one(conn: &Connection, sql: &str, id: i64) -> Result<Option<String>, CoreError> {
    Ok(conn.query_row(sql, [id], |r| r.get(0)).optional()?)
}

fn name_of(conn: &Connection, crew: i64) -> Result<String, CoreError> {
    shown(conn, format!("crew:{crew}"))
}

fn crew_of_claim(conn: &Connection, claim: i64) -> Result<Option<String>, CoreError> {
    let sql = "SELECT 'crew:' || crew_id FROM claims WHERE id = ?1";
    one(conn, sql, claim)?
        .map(|crew| shown(conn, crew))
        .transpose()
}

/// Whose session this is about, with which program, and where that is today: the
/// worktree if there is one.
fn place_of(
    conn: &Connection,
    side: &Value,
) -> Result<Option<(String, String, String)>, CoreError> {
    let found = conn
        .query_row(
            // It has none any more if it was called like an issue that was removed for good.
            "SELECT 'crew:' || crew_id, program,
                 iif(folder = '', 'a folder whose name was removed', coalesce(worktree, folder))
             FROM sessions WHERE id = ?1",
            [side["session"].as_str()],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?;
    let Some((crew, program, place)) = found else {
        return Ok(None);
    };
    Ok(Some((shown(conn, crew)?, program, place)))
}

/// Why an issue was stuck until it was given another status.
fn stuck(side: &Value) -> Option<&str> {
    side["fields"][name_of_field(Field::NotStuck)]["reason"].as_str()
}

pub(crate) fn relation(side: &Value, removed: bool) -> Option<String> {
    let kind = match side["kind"].as_str()? {
        "blocks" if removed => "no longer blocks",
        "related" if removed => "is no longer related to",
        "duplicate" if removed => "is no longer a duplicate of",
        "blocks" => "blocks",
        "related" => "is related to",
        "duplicate" => "is a duplicate of",
        _ => return None,
    };
    let (from, to) = (side["from"].as_str()?, side["to"].as_str()?);
    Some(format!("{from} {kind} {to}"))
}

/// Labels by their names of today, also those in the trash.
pub(crate) fn label_names(conn: &Connection, labels: &Value) -> Result<Option<String>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT grp, iif(emptied_at IS NULL, name, 'a label that was permanently removed')
         FROM labels WHERE id = ?1",
    )?;
    let mut names = Vec::new();
    for id in labels.as_array().into_iter().flatten() {
        let label = statement
            .query_row([id.as_i64()], |r| Ok((r.get(0)?, r.get(1)?)))
            .optional()?;
        names.extend(label.map(|(group, name): Label| in_group(group.as_deref(), &name)));
    }
    Ok((!names.is_empty()).then(|| names.join(", ")))
}

/// Why a claim ended, and what the agent said about it.
fn ending(reason: &str, said: Option<String>) -> String {
    let why = match reason {
        "quiet" => "Claim expired after inactivity",
        "unclaimed" => "Let go",
        "signed off" => "Signed off",
        "taken over" | "lapsed" => "Started a new session",
        "owner" => "The owner ended it",
        "moved" => "The owner gave the issue to someone else",
        "finished" => "It was done",
        "merged" => "A pull request was merged",
        "waiting" => "Took something else while this waited for an answer",
        "checked" => "The check was over",
        "new status" => "It was given another status",
        "another team" => "The issue moved to another team",
        "retired" => "The owner retired its agent",
        "trash" => "The issue moved to Trash",
        other => other,
    };
    match said {
        Some(said) => format!("{why}: {said}"),
        None => why.into(),
    }
}

fn link(conn: &Connection, id: Option<i64>) -> Result<Said, CoreError> {
    Ok(conn
        .query_row(
            "SELECT title,outside FROM links WHERE id=?1 AND emptied_at IS NULL",
            [id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?
        .unwrap_or_default())
}

/// What a comment says. Nothing while it is in the trash. One that only came with a
/// file has the file's name.
fn comment(conn: &Connection, event: i64, id: Option<i64>) -> Result<Said, CoreError> {
    let found = conn
        .query_row(
            "SELECT coalesce(check_mark || ': ', '') || body, attachment_id, outside, answers
             FROM comments WHERE id = ?1 AND trashed_at IS NULL",
            [id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get::<_, Option<i64>>(3)?)),
        )
        .optional()?;
    let Some((body, file, outside, parent)) = found else {
        return Ok((None, false));
    };
    let body = said_until_later(conn, event, ("comment.body", id), Field::Body)?.unwrap_or(body);
    let (said, name_is_outside) = with_file(conn, Some(body), file)?;
    let said = match parent {
        Some(id) => said.map(|words| format!("Reply to c{id}: {words}")),
        None => said,
    };
    Ok((said, outside || name_is_outside))
}

/// What a fact says at an event.
fn fact(conn: &Connection, event: i64, id: Option<i64>) -> Result<Option<String>, CoreError> {
    let Some(id) = id else {
        return Ok(None);
    };
    match said_until_later(conn, event, ("brain.text", Some(id)), Field::Text)? {
        Some(text) => Ok(Some(text)),
        None => one(conn, "SELECT text FROM brain WHERE id = ?1", id),
    }
}

/// What a comment or a fact said at an event, if somebody has changed its words since. An
/// event has only its number, and the row has the words of now, which somebody else may have
/// written. So the first change after the event says what it changed. Nothing if there was
/// none, or if the words were removed for good.
fn said_until_later(
    conn: &Connection,
    event: i64,
    (kind, id): (&str, Option<i64>),
    field: Field,
) -> Result<Option<String>, CoreError> {
    // Both kinds in one `IN`, as the partial index `rewordings` has them, narrowed to one kind
    // and target row so SQLite seeks straight to its first rewording after `event`.
    let said: Option<Option<String>> = conn
        .query_row(
            "SELECT before ->> '$.fields' ->> ?4 FROM events
             WHERE kind IN ('brain.text', 'comment.body') AND kind = ?2
               AND coalesce(before ->> 'brain', before ->> 'comment') = ?3 AND id > ?1
             ORDER BY id LIMIT 1",
            params![event, kind, id, name_of_field(field)],
            |r| r.get(0),
        )
        .optional()?;
    Ok(said.flatten())
}

/// Whether a comment isn't in the trash.
fn shows(conn: &Connection, id: Option<i64>) -> Result<bool, CoreError> {
    let sql = "SELECT EXISTS(SELECT 1 FROM comments WHERE id = ?1 AND trashed_at IS NULL)";
    Ok(conn.query_row(sql, [id], |r| r.get(0))?)
}

/// The proof of a line, if the line is met with it.
fn proof_of_line(conn: &Connection, line: i64, side: &Value) -> Result<Said, CoreError> {
    let words = side["proof"].as_str().map(str::to_owned);
    let file = side["attachment"].as_i64();
    let (proof, outside) = with_file(conn, words, file)?;
    Ok((proof.map(|proof| format!("Line {line}: {proof}")), outside))
}

/// Words, and the name of the file that came with them. Only the name is looked at for
/// whether it is from outside.
fn with_file(
    conn: &Connection,
    words: Option<String>,
    file: Option<i64>,
) -> Result<Said, CoreError> {
    let words = words.filter(|words| !words.trim().is_empty());
    let Some(file) = file else {
        return Ok((words, false));
    };
    let file = self::file(conn, file)?;
    let (name, outside) = match file {
        Some(file) if !file.trashed => (file.name, file.outside),
        Some(file) if file.emptied => (REMOVED_FILE.into(), false),
        _ => (TRASHED_FILE.into(), false),
    };
    let said = match words {
        Some(words) => format!("{words} ({name})"),
        None => name,
    };
    Ok((Some(said), outside))
}

struct File {
    name: String,
    trashed: bool,
    emptied: bool,
    outside: bool,
}

fn file(conn: &Connection, id: i64) -> Result<Option<File>, CoreError> {
    let sql = format!(
        "SELECT name, trashed_at IS NOT NULL, emptied_at IS NOT NULL, {}
         FROM attachments WHERE id = ?1",
        file_is_outside("attachments")
    );
    let file = conn.query_row(&sql, [id], |r| {
        Ok(File {
            name: r.get(0)?,
            trashed: r.get(1)?,
            emptied: r.get(2)?,
            outside: r.get(3)?,
        })
    });
    Ok(file.optional()?)
}

fn handoff(conn: &Connection, id: Option<i64>, issue_is_outside: bool) -> Result<Said, CoreError> {
    let parts: Option<[String; 4]> = conn
        .query_row(
            "SELECT tried, works, next, coalesce(branch, '') FROM handoffs WHERE id = ?1",
            [id],
            |r| Ok([r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?]),
        )
        .optional()?;
    let named = [
        ("Tried", Text::Note),
        ("Works", Text::Note),
        ("Next", Text::Note),
        ("Branch", Text::Branch),
    ];
    let mut said = Vec::new();
    let mut outside = false;
    for ((name, text), part) in named.into_iter().zip(parts.into_iter().flatten()) {
        if !part.trim().is_empty() {
            outside |= text.is_outside(issue_is_outside);
            said.push(format!("{name}: {part}"));
        }
    }
    Ok(((!said.is_empty()).then(|| said.join("\n")), outside))
}
