//! Search: the rows it looks through, how typed words are read and what comes
//! back.

use std::collections::HashSet;

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use unicode_normalization::char::is_combining_mark;

use crate::crew::{is_invisible, name_key};
use crate::issues::{breaks_line, find_issue};
use crate::views::shown;
use crate::{CoreError, Store};

/// How much of a fact stands as its title, and of a description as a snippet.
const TITLE_SHOWN: usize = 80;
const SNIPPET_SHOWN: usize = 160;
/// How many different words are looked for: more would keep the database busy.
const WORDS_LOOKED_FOR: usize = 32;

/// Something that was found.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Hit {
    /// `issue`, `comment`, `decision`, `learned` or `rule`.
    pub kind: String,
    /// The issue's ID, also for a comment. The row's number for the others.
    pub id: String,
    /// The issue's title, or the start of the fact.
    pub title: String,
    pub snippet: String,
    /// Some of what it shows was written by someone outside.
    pub outside: bool,
    /// Who wrote it: the issue, the comment or the fact.
    pub by: String,
    /// A decision that an agent passed on, which the owner hasn't confirmed.
    pub reported: bool,
}

/// Adds the row that search looks through for one of `ref_id`'s table. It is
/// written in the same change as that row. Nothing takes it away again: what is
/// in the trash is left out when searching. Invisible characters are left out of
/// the row, or they would cut a word in two.
pub(crate) fn add_row(
    conn: &Connection,
    kind: &str,
    ref_id: i64,
    title: &str,
    body: &str,
) -> Result<(), CoreError> {
    conn.execute(
        "INSERT INTO search(kind, ref, title, body) VALUES(?1, ?2, ?3, ?4)",
        params![kind, ref_id, visible(title), visible(body)],
    )?;
    Ok(())
}

/// The text without its invisible characters.
fn visible(text: &str) -> String {
    text.chars().filter(|c| !is_invisible(*c)).collect()
}

/// The words of a text: runs of letters and digits, with the marks that belong
/// to them.
pub(crate) fn words(text: &str) -> Vec<String> {
    visible(text)
        .split(|c: char| !c.is_alphanumeric() && !is_combining_mark(c))
        // A mark with no letter under it is no word.
        .map(|word| word.trim_start_matches(is_combining_mark))
        .filter(|word| !word.is_empty())
        .map(str::to_owned)
        .collect()
}

/// One piece of text as a string that the search engine reads as words only,
/// never as a command.
fn quoted_term(piece: &str) -> String {
    format!("\"{}\"", piece.replace('"', "\"\""))
}

/// Each word once, however it is written.
fn different(words: impl Iterator<Item = String>) -> impl Iterator<Item = String> {
    let mut seen = HashSet::new();
    words.filter(move |word| seen.insert(name_key(word)))
}

/// The words as quoted strings with `between` them, if there are any.
fn query_of(words: impl Iterator<Item = String>, between: &str) -> Option<String> {
    let terms: Vec<String> = words.map(|word| quoted_term(&word)).collect();
    (!terms.is_empty()).then(|| terms.join(between))
}

/// A query that any one of the first words satisfies, if there is one.
pub(crate) fn any_of(words: &[String]) -> Option<String> {
    let first = different(words.iter().cloned()).take(WORDS_LOOKED_FOR);
    query_of(first, " OR ")
}

/// The same, for every one of the words. Only for a short text such as a title.
pub(crate) fn any_of_every(words: &[String]) -> Option<String> {
    query_of(different(words.iter().cloned()), " OR ")
}

/// A query for what someone typed, where every piece has to match.
fn all_typed(typed: &str) -> Option<String> {
    let pieces = typed
        .split_whitespace()
        // A NUL would end the query in the middle.
        .map(|piece| visible(&piece.replace('\0', "")))
        .filter(|piece| piece.chars().any(char::is_alphanumeric));
    query_of(different(pieces).take(WORDS_LOOKED_FOR), " ")
}

impl Store {
    /// Looks through issues, comments and the shared brain, the best match
    /// first and then the newest. An issue's ID finds that issue first. 0 means
    /// no limit.
    pub fn search(&self, words: &str, limit: usize) -> Result<Vec<Hit>, CoreError> {
        self.read(|conn| {
            let mut hits: Vec<Hit> = by_id(conn, words)?.into_iter().collect();
            let named = hits.first().map(|hit| hit.id.clone());
            let Some(query) = all_typed(words) else {
                return Ok(hits);
            };
            let limit = if limit == 0 { usize::MAX } else { limit };
            // The trash is decided here, by the real tables. A title counts five
            // times as much as the rest.
            let mut statement = conn.prepare(
                "SELECT search.kind, search.ref, snippet(search, -1, '', '', '…', 24),
                     t.prefix || '-' || i.number, i.title, i.outside OR ifnull(c.outside, 0),
                     b.text, coalesce(c.author, b.author, i.created_by),
                     ifnull(b.kind = 'decision' AND b.author <> 'owner', 0)
                 FROM search
                 LEFT JOIN comments c ON search.kind = 'comment' AND c.id = search.ref
                 LEFT JOIN issues i ON i.id =
                     CASE search.kind WHEN 'issue' THEN search.ref ELSE c.issue_id END
                 LEFT JOIN teams t ON t.id = i.team_id
                 LEFT JOIN brain b
                     ON search.kind NOT IN ('issue', 'comment') AND b.id = search.ref
                 LEFT JOIN teams bt ON bt.id = b.team_id
                 LEFT JOIN projects bp ON bp.id = b.project_id
                 WHERE search MATCH ?1
                   AND ((i.id IS NOT NULL AND i.trashed_at IS NULL AND t.trashed_at IS NULL
                         AND c.trashed_at IS NULL)
                        OR (b.id IS NOT NULL AND b.trashed_at IS NULL AND bt.trashed_at IS NULL
                            AND bp.trashed_at IS NULL))
                 ORDER BY bm25(search, 1.0, 1.0, 5.0, 1.0),
                     coalesce(c.at, i.created_at, b.at) DESC, search.rowid DESC",
            )?;
            let mut rows = statement.query([query])?;
            while hits.len() < limit
                && let Some(row) = rows.next()?
            {
                let kind: String = row.get(0)?;
                let snippet = one_line(&row.get::<_, String>(2)?);
                let issue: Option<String> = row.get(3)?;
                let hit = match issue {
                    Some(id) => Hit {
                        title: row.get(4)?,
                        outside: row.get(5)?,
                        by: row.get(7)?,
                        reported: row.get(8)?,
                        kind,
                        id,
                        snippet,
                    },
                    None => Hit {
                        id: row.get::<_, i64>(1)?.to_string(),
                        title: title_of(&row.get::<_, String>(6)?),
                        outside: false,
                        by: row.get(7)?,
                        reported: row.get(8)?,
                        kind,
                        snippet,
                    },
                };
                // The issue that was asked for by name is there already.
                if hit.kind == "issue" && Some(&hit.id) == named.as_ref() {
                    continue;
                }
                hits.push(hit);
            }
            for hit in &mut hits {
                hit.by = shown(conn, std::mem::take(&mut hit.by))?;
            }
            Ok(hits)
        })
    }
}

/// The issue that the whole text names, if there is one that isn't in the trash.
fn by_id(conn: &Connection, typed: &str) -> Result<Option<Hit>, CoreError> {
    let issue = match find_issue(conn, typed) {
        Ok(issue) => issue,
        // Ordinary words, or an ID that nothing has.
        Err(CoreError::Invalid(_) | CoreError::NotFound(_)) => return Ok(None),
        Err(error) => return Err(error),
    };
    Ok(conn
        .query_row(
            "SELECT title, description, outside, created_by FROM issues WHERE id = ?1",
            [issue.id],
            |r| {
                let description: String = r.get(1)?;
                Ok(Hit {
                    kind: "issue".into(),
                    id: issue.name.clone(),
                    title: r.get(0)?,
                    snippet: cut(&one_line(&description), SNIPPET_SHOWN),
                    outside: r.get(2)?,
                    by: r.get(3)?,
                    reported: false,
                })
            },
        )
        .optional()?)
}

fn one_line(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// The first line of a fact that says something, cut to fit.
fn title_of(text: &str) -> String {
    let first = text
        .split(breaks_line)
        .map(str::trim)
        .find(|l| !l.is_empty());
    cut(first.unwrap_or_default(), TITLE_SHOWN)
}

/// Text cut between words to this many characters, with `…` if it was cut.
fn cut(text: &str, limit: usize) -> String {
    let Some((end, next)) = text.char_indices().nth(limit) else {
        return text.to_owned();
    };
    let mut kept = &text[..end];
    // One word too long to fit is cut in the middle.
    if !next.is_whitespace()
        && let Some(space) = kept.rfind(char::is_whitespace)
    {
        kept = &kept[..space];
    }
    format!("{}…", kept.trim_end())
}
