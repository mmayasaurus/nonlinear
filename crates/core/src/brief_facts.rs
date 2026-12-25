//! The parts of a brief that come from the shared brain: how to work here, what
//! was decided and what was learned.

use rusqlite::{Row, params};

use crate::brief::{Entry, Share};
use crate::brief_parts::{About, field, who};
use crate::duplicates::telling;
use crate::issues::{breaks_line, quoted};
use crate::search::{any_of, words};
use crate::views::shown;
use crate::{Actor, CoreError, Ms};

/// How many facts that were found by words are shown.
const MATCHED: usize = 10;

/// One entry of the shared brain.
struct Fact {
    text: String,
    source: Option<String>,
    author: String,
    at: Ms,
}

pub(crate) fn how(about: &About) -> Result<Vec<Entry>, CoreError> {
    let mut entries = Vec::new();
    if let Some((_, _, agreement)) = about.project()? {
        for (place, paragraph) in paragraphs(&agreement).iter().enumerate() {
            let text = if place == 0 {
                field("The project's agreement", paragraph, false)
            } else {
                quoted("", paragraph)
            };
            entries.push(Entry::shared(Share::Agreement, text));
        }
    }
    // Rules always apply, whatever they say, and are never left out.
    for rule in facts(about, "rule", None)? {
        entries.push(Entry::whole(entry(about, "rule", &rule)?));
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
        entries.push(if fact.author == "owner" {
            Entry::whole(text)
        } else {
            Entry::shared(Share::Reported, text)
        });
    }
    entries.extend(answered_without_words(about)?);
    let here = Some(about.view.id.as_str());
    let others = matched(about, "decision")?.into_iter();
    for fact in others
        .filter(|fact| fact.source.as_deref() != here)
        .take(MATCHED)
    {
        let text = entry(about, "decision", &fact)?;
        entries.push(Entry::shared(Share::Decision, text));
    }
    Ok(entries)
}

/// The decisions that came from this very issue. They count wherever the issue
/// or its project has gone since.
fn from_here(about: &About) -> Result<Vec<Fact>, CoreError> {
    let mut statement = about.conn.prepare(
        "SELECT text, source, author, at FROM brain
         WHERE kind = 'decision' AND source = ?1 AND trashed_at IS NULL
         ORDER BY id DESC",
    )?;
    let facts = statement
        .query_map([&about.view.id], fact)?
        .collect::<Result<_, _>>()?;
    Ok(facts)
}

/// Questions on this issue that an agent reported as answered in chat without
/// saying what the answer was. No decision holds them.
fn answered_without_words(about: &About) -> Result<Vec<Entry>, CoreError> {
    let mut statement = about.conn.prepare(
        "SELECT reported_by, question, answered_at FROM asks
         WHERE issue_id = ?1 AND reported_by IS NOT NULL AND decision_id IS NULL
           AND closed_at IS NOT NULL
         ORDER BY id DESC",
    )?;
    let found: Vec<(i64, String, Ms)> = statement
        .query_map([about.issue.id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .collect::<Result<_, _>>()?;
    let mut entries = Vec::new();
    for (reporter, question, at) in found {
        let by = who(&shown(about.conn, Actor::Crew(reporter).author()?)?);
        let label = format!(
            "A question was answered in chat. The words weren't written down. Reported by {by}, \
             {}. The owner hasn't confirmed it. The question was",
            about.ago(at)
        );
        let text = field(&label, &question, false);
        entries.push(Entry::shared(Share::Reported, text));
    }
    Ok(entries)
}

pub(crate) fn learned(about: &About) -> Result<Vec<Entry>, CoreError> {
    matched(about, "learned")?
        .iter()
        .take(MATCHED)
        .map(|fact| Ok(Entry::shared(Share::Fact, entry(about, "learned", fact)?)))
        .collect()
}

fn fact(r: &Row) -> rusqlite::Result<Fact> {
    Ok(Fact {
        text: r.get(0)?,
        source: r.get(1)?,
        author: r.get(2)?,
        at: r.get(3)?,
    })
}

/// The facts of a kind that share a word with the issue's title or area,
/// the best first.
fn matched(about: &About, kind: &'static str) -> Result<Vec<Fact>, CoreError> {
    let area = about.view.area.as_deref().unwrap_or_default();
    let mine = words(&format!("{} {area}", about.view.title));
    match any_of(&telling(&mine)) {
        Some(any) => facts(about, kind, Some(&any)),
        None => Ok(Vec::new()),
    }
}

/// The entries of a kind that apply to this issue: those of its project, of
/// its team and of everywhere. With a query, those it finds, the best first,
/// and otherwise all, the oldest first.
fn facts(about: &About, kind: &'static str, query: Option<&str>) -> Result<Vec<Fact>, CoreError> {
    let applies = "b.kind = ?1 AND b.trashed_at IS NULL
         AND (b.project_id = ?2 AND EXISTS(SELECT 1 FROM projects p
                  WHERE p.id = b.project_id AND p.trashed_at IS NULL)
              OR b.project_id IS NULL AND (b.team_id = ?3 OR b.team_id IS NULL))";
    let sql = match query {
        Some(_) => format!(
            "SELECT b.text, b.source, b.author, b.at FROM search
             JOIN brain b ON search.kind = b.kind AND b.id = search.ref
             WHERE search MATCH ?4 AND {applies}
             ORDER BY bm25(search), b.id DESC"
        ),
        None => format!(
            "SELECT b.text, b.source, b.author, b.at FROM brain b
             WHERE ?4 IS NULL AND {applies}
             ORDER BY b.id"
        ),
    };
    let mut statement = about.conn.prepare(&sql)?;
    let values = params![kind, about.view.project, about.issue.team, query];
    let facts = statement
        .query_map(values, fact)?
        .collect::<Result<_, _>>()?;
    Ok(facts)
}

/// An entry of the shared brain, with who wrote it and when.
fn entry(about: &About, kind: &str, fact: &Fact) -> Result<String, CoreError> {
    let when = about.ago(fact.at);
    let by = who(&shown(about.conn, fact.author.clone())?);
    let head = if kind == "decision" && fact.author != "owner" {
        format!("Reported by {by}. The owner hasn't confirmed it. Saved {when}.")
    } else {
        format!("By {by}, {when}.")
    };
    let mut entry = format!("{head}\n{}", quoted("", &fact.text));
    if let Some(source) = &fact.source {
        entry = format!("{entry}\n{}", field("Source", source, false));
    }
    Ok(entry)
}
