//! The parts of a brief that come from the shared brain: how to work here, what
//! was decided and what was learned.

use rusqlite::params;

use crate::brief_parts::{About, field};
use crate::duplicates::telling;
use crate::issues::quoted;
use crate::search::{any_of, words};
use crate::views::shown;
use crate::{CoreError, Ms};

/// How many facts that were found by words are shown.
const MATCHED: usize = 10;

/// One entry of the shared brain.
struct Fact {
    text: String,
    source: Option<String>,
    author: String,
    at: Ms,
}

pub(crate) fn how(about: &About) -> Result<Vec<String>, CoreError> {
    let mut entries = Vec::new();
    if let Some((_, _, agreement)) = about.project()?
        && !agreement.trim().is_empty()
    {
        entries.push(field("The project's agreement", &agreement, false));
    }
    // Rules always apply, whatever they say.
    for rule in facts(about, "rule", None)? {
        entries.push(entry(about, "rule", &rule)?);
    }
    Ok(entries)
}

/// Decisions from this issue, newest first, then those that share a word
/// with it.
pub(crate) fn decided(about: &About) -> Result<Vec<String>, CoreError> {
    let here = Some(about.view.id.as_str());
    let mut facts = facts(about, "decision", None)?;
    facts.retain(|fact| fact.source.as_deref() == here);
    facts.reverse();
    let others = matched(about, "decision")?.into_iter();
    facts.extend(
        others
            .filter(|fact| fact.source.as_deref() != here)
            .take(MATCHED),
    );
    facts.iter().map(|f| entry(about, "decision", f)).collect()
}

pub(crate) fn learned(about: &About) -> Result<Vec<String>, CoreError> {
    let facts = matched(about, "learned")?;
    facts
        .iter()
        .take(MATCHED)
        .map(|fact| entry(about, "learned", fact))
        .collect()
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
             ORDER BY bm25(search), b.at DESC, b.id DESC"
        ),
        None => format!(
            "SELECT b.text, b.source, b.author, b.at FROM brain b
             WHERE ?4 IS NULL AND {applies}
             ORDER BY b.at, b.id"
        ),
    };
    let mut statement = about.conn.prepare(&sql)?;
    let values = params![kind, about.view.project, about.issue.team, query];
    let facts = statement
        .query_map(values, |r| {
            Ok(Fact {
                text: r.get(0)?,
                source: r.get(1)?,
                author: r.get(2)?,
                at: r.get(3)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(facts)
}

/// An entry of the shared brain, with who wrote it and when.
fn entry(about: &About, kind: &str, fact: &Fact) -> Result<String, CoreError> {
    let when = about.ago(fact.at);
    let who = if fact.author == "owner" {
        format!("By the owner, {when}.")
    } else {
        let by = shown(about.conn, fact.author.clone())?;
        if kind == "decision" {
            format!("Reported by {by}. The owner hasn't confirmed it. Saved {when}.")
        } else {
            format!("By \"{by}\", {when}.")
        }
    };
    let mut entry = format!("{who}\n{}", quoted("", &fact.text));
    if let Some(source) = &fact.source {
        entry = format!("{entry}\n{}", field("Source", source, false));
    }
    Ok(entry)
}
