//! The parts of a brief that come from the shared brain: how to work here, what
//! was decided and what was learned.

use nonlinear_wire::quoted_by;
use rusqlite::{Row, params};

use crate::brief::{Entry, Share};
use crate::brief_parts::{About, field, field_by, who};
use crate::duplicates::telling;
use crate::issues::{breaks_line, quoted};
use crate::moved_issues::old_ids;
use crate::search::{any_of, words};
use crate::views::shown;
use crate::{Actor, CoreError, Ms};

/// How many facts that were found by words are shown.
const MATCHED: i64 = 10;

/// Which brain rows apply to an issue: `?1` is the kind, `?2` its project and
/// `?3` its team.
const APPLIES: &str = "b.kind = ?1 AND b.trashed_at IS NULL
     AND (b.project_id = ?2 AND EXISTS(SELECT 1 FROM projects p
              WHERE p.id = b.project_id AND p.trashed_at IS NULL)
          OR b.project_id IS NULL AND (b.team_id = ?3 OR b.team_id IS NULL))";

/// One entry of the shared brain.
struct Fact {
    /// Its number.
    id: i64,
    text: String,
    outside: bool,
    source: Option<String>,
    author: String,
    at: Ms,
}

pub(crate) fn how(about: &About) -> Result<Vec<Entry>, CoreError> {
    let who = crate::house_rules::WhoGets::on_issue(
        about.conn,
        about.ctx,
        about.issue.team,
        about.view.project,
    )?;
    let mut entries: Vec<_> = crate::house_rules::in_the_brief(about.conn, &who)?
        .into_iter()
        .map(|rule| Entry::shared(Share::Rule, rule))
        .collect();
    if let Some((_, _, agreement)) = about.project()? {
        for (place, paragraph) in paragraphs(&agreement).iter().enumerate() {
            let text = if place == 0 {
                field("The project's agreement", paragraph, false)
            } else {
                quoted("", paragraph)
            };
            entries.push(Entry::shared(Share::Agreement, text));
        }
        if crate::access::can_see_team(about.conn, about.ctx.actor, about.issue.team)? {
            let mut goals = about.conn.prepare(
                "SELECT i.name,i.goal FROM initiative_projects p JOIN initiatives i ON i.id=p.initiative
                 WHERE p.project=?1 AND i.trashed_at IS NULL AND i.goal<>'' ORDER BY i.id",
            )?;
            let mut rows = goals.query([about.view.project])?;
            while let Some(row) = rows.next()? {
                let name: String = row.get(0)?;
                let goal: String = row.get(1)?;
                let line = format!("{name} — {goal}");
                entries.push(Entry::shared(
                    Share::Agreement,
                    field("Initiative", &line, false),
                ));
            }
        }
    }
    // Rules always apply, whatever they say, and are never left out.
    for rule in rules(about)? {
        entries.push(Entry::whole(entry(about, "rule", &rule)?).of_fact(rule.id));
    }
    Ok(entries)
}

/// The text's paragraphs, which blank lines keep apart.
fn paragraphs(text: &str) -> Vec<String> {
    let text = text.replace("\r\n", "\n");
    let lines: Vec<&str> = text.split(breaks_line).collect();
    lines
        .split(|line| line.trim().is_empty())
        .filter(|lines| !lines.is_empty())
        .map(|lines| lines.join("\n"))
        .collect()
}

/// Decisions from this issue, newest first, then those that share a word
/// with it.
pub(crate) fn decided(about: &About) -> Result<Vec<Entry>, CoreError> {
    let mut entries = Vec::new();
    // What the owner decided here is never left out. What an agent passed on
    // may be, or it could make the brief any size.
    for fact in from_here(about)? {
        let text = entry(about, "decision", &fact)?;
        let entry = if fact.author == "owner" {
            Entry::whole(text)
        } else {
            Entry::shared(Share::Reported, text)
        };
        entries.push(entry.of_fact(fact.id));
    }
    entries.extend(answered_without_words(about)?);
    // Those from here are in already, so they don't count against the limit.
    for fact in matched(about, "decision", Some(&its_ids(about)?))? {
        let text = entry(about, "decision", &fact)?;
        entries.push(Entry::shared(Share::Decision, text).of_fact(fact.id));
    }
    Ok(entries)
}

/// The decisions that came from this very issue. They count wherever the issue
/// or its project has gone since.
fn from_here(about: &About) -> Result<Vec<Fact>, CoreError> {
    let mut statement = about.conn.prepare(
        "SELECT text, source, author, at, id, outside FROM brain
         WHERE kind = 'decision' AND source IN (SELECT value FROM json_each(?1))
           AND trashed_at IS NULL
         ORDER BY id DESC",
    )?;
    let facts = statement
        .query_map([its_ids(about)?], fact)?
        .collect::<Result<_, _>>()?;
    Ok(facts)
}

/// Every ID that this issue has had, as a list in JSON: a decision keeps the one of its
/// day.
fn its_ids(about: &About) -> Result<String, CoreError> {
    let mut ids = old_ids(about.conn, about.issue.id)?;
    ids.push(about.view.id.clone());
    Ok(serde_json::to_string(&ids)?)
}

/// Questions on this issue that an agent reported as answered in chat without
/// saying what the answer was. No decision holds them.
fn answered_without_words(about: &About) -> Result<Vec<Entry>, CoreError> {
    let mut statement = about.conn.prepare(
        "SELECT reported_by, question, answered_at, crew_id FROM asks
         WHERE issue_id = ?1 AND reported_by IS NOT NULL AND decision_id IS NULL
           AND closed_at IS NOT NULL
         ORDER BY id DESC",
    )?;
    let found: Vec<(i64, String, Ms, i64)> = statement
        .query_map([about.issue.id], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))
        })?
        .collect::<Result<_, _>>()?;
    let mut entries = Vec::new();
    for (reporter, question, at, asker) in found {
        let name = |crew| shown(about.conn, Actor::Crew(crew).author()?);
        let (by, asker) = (who(&name(reporter)?), name(asker)?);
        let label = format!(
            "A question was answered in chat. The words weren't written down. Reported by {by}, \
             {}. The owner hasn't confirmed it. The question was",
            about.ago(at)
        );
        let text = field_by(&label, &question, false, about.another(&asker));
        entries.push(Entry::shared(Share::Reported, text));
    }
    Ok(entries)
}

pub(crate) fn learned(about: &About) -> Result<Vec<Entry>, CoreError> {
    matched(about, "learned", None)?
        .iter()
        .map(|fact| {
            let text = entry(about, "learned", fact)?;
            Ok(Entry::shared(Share::Fact, text).of_fact(fact.id))
        })
        .collect()
}

fn fact(r: &Row) -> rusqlite::Result<Fact> {
    Ok(Fact {
        id: r.get(4)?,
        outside: r.get(5)?,
        text: r.get(0)?,
        source: r.get(1)?,
        author: r.get(2)?,
        at: r.get(3)?,
    })
}

/// The facts of a kind that share a word with the issue's title or area, the
/// best first, as many as are shown. `except` leaves out those from some sources, which
/// it lists in JSON.
fn matched(about: &About, kind: &str, except: Option<&str>) -> Result<Vec<Fact>, CoreError> {
    let area = about.view.area.as_deref().unwrap_or_default();
    let mine = words(&format!("{} {area}", about.view.title));
    let Some(any) = any_of(&telling(&mine)) else {
        return Ok(Vec::new());
    };
    let mut statement = about.conn.prepare(&format!(
        "SELECT b.text, b.source, b.author, b.at, b.id, b.outside FROM search
         JOIN brain b ON search.kind = b.kind AND b.id = search.ref
         WHERE search MATCH ?4 AND {APPLIES} AND (?5 IS NULL OR b.source IS NULL
             OR b.source NOT IN (SELECT value FROM json_each(?5)))
         ORDER BY bm25(search), b.id DESC
         LIMIT ?6"
    ))?;
    let (project, team) = (about.view.project, about.issue.team);
    let values = params![kind, project, team, any, except, MATCHED];
    let facts = statement
        .query_map(values, fact)?
        .collect::<Result<_, _>>()?;
    Ok(facts)
}

/// The rules that apply to this issue, the oldest first: all of them.
fn rules(about: &About) -> Result<Vec<Fact>, CoreError> {
    let mut statement = about.conn.prepare(&format!(
        "SELECT b.text, b.source, b.author, b.at, b.id, b.outside FROM brain b
         WHERE {APPLIES}
         ORDER BY b.id"
    ))?;
    let values = params!["rule", about.view.project, about.issue.team];
    let facts = statement
        .query_map(values, fact)?
        .collect::<Result<_, _>>()?;
    Ok(facts)
}

/// An entry of the shared brain, with who wrote it and when.
fn entry(about: &About, kind: &str, fact: &Fact) -> Result<String, CoreError> {
    let when = about.ago(fact.at);
    let author = shown(about.conn, fact.author.clone())?;
    let by = who(&author);
    let head = if kind == "decision" && fact.author != "owner" {
        format!("Reported by {by}. The owner hasn't confirmed it. Saved {when}.")
    } else {
        format!("By {by}, {when}.")
    };
    let text = quoted_by(&fact.text, fact.outside, about.another(&author));
    let mut entry = format!("{head}\n{text}");
    if let Some(source) = &fact.source {
        entry = format!("{entry}\n{}", field("Source", source, false));
    }
    Ok(entry)
}
