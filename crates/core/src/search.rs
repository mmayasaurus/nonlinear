//! Search: the rows it looks through, how typed words are read and what comes
//! back.

use std::collections::HashSet;

use nonlinear_wire::{is_invisible, name_key};
use rusqlite::{Connection, OptionalExtension, params};
use unicode_normalization::char::is_combining_mark;

use crate::issues::{breaks_line, find_issue};
use crate::sizes::{LINE, at_most};
use crate::snippets::snippet;
use crate::views::{shown, who_described, writings};
use crate::{CoreError, Hit, Store};

/// How much of a fact stands as its title, and of a description as a snippet.
const TITLE_SHOWN: usize = 80;
pub(crate) const SNIPPET_SHOWN: usize = 160;
/// How many different words are looked for: more would keep the database busy.
const WORDS_LOOKED_FOR: usize = 32;

/// The tables that search looks through. Each row there has a number made from this and
/// the number that it has in its table, so that it is found without reading the others.
#[derive(Clone, Copy)]
enum Of {
    Issues,
    Comments,
    Brain,
}

const TABLES: i64 = 3;

impl Of {
    fn row(self, id: i64) -> i64 {
        id * TABLES + self as i64
    }

    fn kind(kind: &str) -> Of {
        match kind {
            "issue" => Of::Issues,
            "comment" => Of::Comments,
            _ => Of::Brain,
        }
    }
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
    let row = Of::kind(kind).row(ref_id);
    conn.execute(
        "INSERT INTO search(rowid, kind, ref, title, body) VALUES(?1, ?2, ?3, ?4, ?5)",
        params![row, kind, ref_id, visible(title), visible(body)],
    )?;
    Ok(())
}

/// Gives that row other words.
fn change_row(
    conn: &Connection,
    of: Of,
    ref_id: i64,
    title: &str,
    body: &str,
) -> Result<(), CoreError> {
    conn.execute(
        "UPDATE search SET title = ?1, body = ?2 WHERE rowid = ?3",
        params![visible(title), visible(body), of.row(ref_id)],
    )?;
    Ok(())
}

/// Takes the row of something out, for good. What the index knows of its words goes only
/// once that is built anew.
pub(crate) fn take_out(conn: &Connection, kind: &str, ref_id: i64) -> Result<(), CoreError> {
    let row = Of::kind(kind).row(ref_id);
    conn.execute("DELETE FROM search WHERE rowid = ?1", [row])?;
    Ok(())
}

/// What an issue is found by, apart from its title.
pub(crate) fn issue_body(description: &str, lines: &[&str]) -> String {
    [&[description][..], lines].concat().join("\n")
}

/// Brings what an issue is found by up to date with its text.
pub(crate) fn refresh_issue(conn: &Connection, issue: i64) -> Result<(), CoreError> {
    let (title, description): (String, String) = conn.query_row(
        "SELECT title, description FROM issues WHERE id = ?1",
        [issue],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    let mut statement =
        conn.prepare("SELECT text FROM done_means WHERE issue_id = ?1 ORDER BY position, id")?;
    let lines: Vec<String> = statement
        .query_map([issue], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    let lines: Vec<&str> = lines.iter().map(String::as_str).collect();
    let body = issue_body(&description, &lines);
    change_row(conn, Of::Issues, issue, &title, &body)
}

/// The same for a comment.
pub(crate) fn refresh_comment(
    conn: &Connection,
    comment: i64,
    body: &str,
) -> Result<(), CoreError> {
    change_row(conn, Of::Comments, comment, "", body)
}

/// What an entry of the shared brain is found by.
pub(crate) fn fact_body(text: &str, source: Option<&str>) -> String {
    match source {
        Some(source) => format!("{text}\n{source}"),
        None => text.to_owned(),
    }
}

/// The same for an entry of the shared brain.
pub(crate) fn refresh_fact(conn: &Connection, fact: i64) -> Result<(), CoreError> {
    let (text, source): (String, Option<String>) = conn.query_row(
        "SELECT text, source FROM brain WHERE id = ?1",
        [fact],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    let body = fact_body(&text, source.as_deref());
    change_row(conn, Of::Brain, fact, "", &body)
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

/// Quoted pieces with `between` them.
pub(crate) fn query_of(terms: &[String], between: &str) -> String {
    terms.join(between)
}

/// A query that any one of these words satisfies, if there are any.
fn any(words: impl Iterator<Item = String>) -> Option<String> {
    let terms: Vec<String> = words.map(|word| quoted_term(&word)).collect();
    (!terms.is_empty()).then(|| query_of(&terms, " OR "))
}

/// A query that any one of the first words satisfies, if there is one.
pub(crate) fn any_of(words: &[String]) -> Option<String> {
    any(different(words.iter().cloned()).take(WORDS_LOOKED_FOR))
}

/// The same, for every one of the words. Only for a short text such as a title.
pub(crate) fn any_of_every(words: &[String]) -> Option<String> {
    any(different(words.iter().cloned()))
}

/// The pieces of what someone typed, each quoted. Every one of them has to match.
/// A piece such as `a-b` counts as the words it is cut into, and one that there
/// isn't room for is looked for by its first words.
pub(crate) fn all_typed(typed: &str) -> Vec<String> {
    let pieces = typed
        .split_whitespace()
        // A NUL would end the query in the middle.
        .map(|piece| visible(&piece.replace('\0', "")))
        .filter(|piece| piece.chars().any(char::is_alphanumeric));
    let mut room = WORDS_LOOKED_FOR;
    let mut fitting = Vec::new();
    for piece in different(pieces) {
        if room == 0 {
            break;
        }
        let inside = words(&piece);
        if inside.len() > room {
            fitting.push(quoted_term(&inside[..room].join(" ")));
            break;
        }
        room -= inside.len();
        fitting.push(quoted_term(&piece));
    }
    fitting
}

impl Store {
    /// Looks through issues, comments and the shared brain, the best match
    /// first and then the newest. An issue's ID finds that issue first. 0 means
    /// no limit.
    pub fn search(&self, words: &str, limit: usize) -> Result<Vec<Hit>, CoreError> {
        at_most(LINE, words, "A search", "Look for fewer words.")?;
        self.read(|conn| {
            let mut hits: Vec<Hit> = by_id(conn, words)?.into_iter().collect();
            let named = hits.first().map(|hit| hit.id.clone());
            let typed = all_typed(words);
            if typed.is_empty() {
                return Ok(hits);
            }
            let limit = if limit == 0 { usize::MAX } else { limit };
            // The trash is decided here, by the real tables. A title counts five
            // times as much as the rest.
            let mut statement = conn.prepare(
                "SELECT search.kind, search.ref, search.rowid,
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
            let mut rows = statement.query([query_of(&typed, " ")])?;
            // The snippets only once it is known which hits are left.
            let mut found = Vec::new();
            while hits.len() < limit
                && let Some(row) = rows.next()?
            {
                let kind: String = row.get(0)?;
                let issue: Option<String> = row.get(3)?;
                let hit = match issue {
                    Some(id) => Hit {
                        title: row.get(4)?,
                        outside: row.get(5)?,
                        by: row.get(7)?,
                        authors: vec![row.get(7)?],
                        reported: row.get(8)?,
                        kind,
                        id,
                        snippet: String::new(),
                    },
                    None => Hit {
                        id: row.get::<_, i64>(1)?.to_string(),
                        title: title_of(&row.get::<_, String>(6)?),
                        outside: false,
                        by: row.get(7)?,
                        authors: vec![row.get(7)?],
                        reported: row.get(8)?,
                        kind,
                        snippet: String::new(),
                    },
                };
                // The issue that was asked for by name is there already.
                if hit.kind == "issue" && Some(&hit.id) == named.as_ref() {
                    continue;
                }
                found.push((hits.len(), row.get(2)?));
                hits.push(hit);
            }
            for (at, row) in found {
                let hit = &mut hits[at];
                if hit.kind == "decision" {
                    let parts = conn
                        .prepare_cached(
                            "SELECT a.question, a.crew_id, b.text, b.source, a.choices
                         FROM asks a JOIN brain b ON b.id = a.decision_id
                         WHERE b.id = ?1 AND a.crew_id IS NOT NULL AND a.answer IS NOT NULL",
                        )?
                        .query_row([row / TABLES], |r| {
                            Ok((
                                r.get::<_, String>(0)?,
                                r.get::<_, i64>(1)?,
                                r.get::<_, String>(2)?,
                                r.get::<_, Option<String>>(3)?,
                                r.get::<_, String>(4)?,
                            ))
                        })
                        .optional()?;
                    if let Some((question, asker, text, source, choices)) = parts {
                        let choices: Vec<String> = serde_json::from_str(&choices)?;
                        let end = crate::asks::question_end(&question, &choices);
                        let by = format!("crew:{asker}");
                        if let Some(answer) = text.strip_suffix(&end) {
                            // A pasted copy needn't have the blank line before it.
                            let answer = answer.replace(end.trim_start_matches('\n'), "\n\n");
                            let answer = visible(&fact_body(&answer, source.as_deref()));
                            let (excerpt, asked) =
                                crate::snippets::decision(&answer, &visible(&end), &typed)?;
                            hit.snippet = excerpt;
                            if asked {
                                hit.authors = vec![by];
                            }
                            continue;
                        }
                        // The owner edited the quotation too. We can't tell where it starts.
                        if !hit.authors.contains(&by) {
                            hit.authors.push(by);
                        }
                    }
                }
                hit.snippet = snippet(conn, row, &typed)?;
                if hit.kind == "issue" {
                    hit.authors = who_wrote(conn, row / TABLES, hit)?;
                }
            }
            for hit in &mut hits {
                hit.by = shown(conn, std::mem::take(&mut hit.by))?;
                for author in &mut hit.authors {
                    *author = shown(conn, std::mem::take(author))?;
                }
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
    let described_by = who_described(conn, issue.id)?;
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
                    authors: vec![described_by.map_or_else(|| r.get(3), Ok)?],
                    reported: false,
                })
            },
        )
        .optional()?)
}

/// Everybody who wrote some of what the snippet of an issue shows. It is a piece of the
/// issue's texts, one after the other, and may begin in one and end in the next.
fn who_wrote(conn: &Connection, issue: i64, hit: &Hit) -> Result<Vec<String>, CoreError> {
    let writings = writings(conn, issue)?;
    let filed_by = vec![hit.by.clone()];
    if writings.iter().all(|(_, by)| *by == hit.by) {
        return Ok(filed_by);
    }
    let mut all = String::new();
    let mut parts = Vec::new();
    for (text, by) in writings {
        let text = one_line(&visible(&text));
        if text.is_empty() {
            continue;
        }
        if !all.is_empty() {
            all.push(' ');
        }
        let begins = all.len();
        all.push_str(&text);
        parts.push((begins..all.len(), by));
    }
    let shown = one_line(&visible(&hit.snippet));
    let shown = shown.trim_matches(|c: char| c == '…' || c.is_whitespace());
    let mut authors = Vec::new();
    if !shown.is_empty() {
        // The same words may stand there twice, by different people.
        for (begins, found) in all.match_indices(shown) {
            let ends = begins + found.len();
            for (part, by) in &parts {
                if part.start < ends && begins < part.end && !authors.contains(by) {
                    authors.push(by.clone());
                }
            }
        }
    }
    // What stands nowhere there is from the title.
    Ok(if authors.is_empty() {
        filed_by
    } else {
        authors
    })
}

pub(crate) fn one_line(text: &str) -> String {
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
pub(crate) fn cut(text: &str, limit: usize) -> String {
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
