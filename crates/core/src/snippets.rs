//! The few words around a match that a search shows.
//!
//! SQLite makes them, and how long that takes grows with the square of how often
//! a word stands in the text. In a log it may be on every line. So only a short
//! text is left to SQLite as it is. A longer one is cut into short pieces, and it
//! gets the best of them.

use rusqlite::{Connection, params};

use crate::CoreError;
use crate::search::{SNIPPET_SHOWN, cut, one_line, query_of};

/// How long a text that is left to SQLite can be, in characters.
pub(crate) const PIECE: usize = 2_000;
/// How much of a long text is looked at to find its best piece. Only if nothing
/// is found in it, as much again is looked at after that.
const LOOKED_AT: usize = 100_000;

/// The words around the best match in one row of `search`, on one line. `typed`
/// is what was looked for, each piece quoted for the search engine.
pub(crate) fn snippet(conn: &Connection, row: i64, typed: &[String]) -> Result<String, CoreError> {
    // What "done" means for an issue stands behind its description, as one text.
    let (title, body): (String, String) = conn
        .prepare_cached(
            "SELECT title, iif(ifnull(lines, '') = '', body, body || char(10) || lines) FROM search
             WHERE rowid = ?1",
        )?
        .query_row([row], |r| Ok((r.get(0)?, r.get(1)?)))?;
    let short = title.len() + body.len() <= PIECE
        || title.chars().count() + body.chars().take(PIECE + 1).count() <= PIECE;
    let snippet = if short {
        conn.prepare_cached(
            "SELECT snippet(search, -1, '', '', '…', 24) FROM search
             WHERE search MATCH ?1 AND rowid = ?2",
        )?
        .query_row(params![query_of(typed, " "), row], |r| r.get(0))?
    } else {
        of_pieces(&title, &body, typed)?
    };
    Ok(one_line(&snippet))
}

/// Keep the two writers in separate rows, also for decisions saved before this
/// version. A match near the end of a question can lose every quotation mark.
pub(crate) fn decision(
    answer: &str,
    question: &str,
    typed: &[String],
) -> Result<(String, bool), CoreError> {
    let index = index(&[answer, question])?;
    let counts = words_in_each(&index, 2, typed)?;
    let asked = counts[1] > counts[0];
    let text = if asked { question } else { answer };
    Ok((one_line(&of_pieces("", text, typed)?), asked))
}

/// The same for a long text. The best piece has the most of the words, and is the
/// first of several that do. The title counts if it has more of them than any.
pub(crate) fn of_pieces(title: &str, body: &str, typed: &[String]) -> Result<String, CoreError> {
    let mut left = body;
    loop {
        let begins = left.len() == body.len();
        let (looked_at, after) = split(left, LOOKED_AT);
        let mut pieces = Vec::new();
        let mut rest = looked_at;
        while !rest.is_empty() {
            let (piece, next) = split(rest, PIECE);
            pieces.push(piece);
            rest = next;
        }
        let of_body = pieces.len();
        pieces.push(title);
        let index = index(&pieces)?;
        let found = words_in_each(&index, pieces.len(), typed)?;
        if found[..of_body].iter().all(|words| *words == 0) && !after.is_empty() {
            left = after;
            continue;
        }
        let most = found.iter().max().copied().unwrap_or_default();
        let best = found.iter().position(|words| *words == most && most > 0);
        let Some(best) = best else {
            // Something like `a-b` is looked for as words that follow each other. A
            // text that was cut between them has it in none of its pieces.
            return Ok(cut(&one_line(body), SNIPPET_SHOWN));
        };
        let mut snippet: String = index.query_row(
            "SELECT snippet(pieces, 0, '', '', '…', 24) FROM pieces
             WHERE pieces MATCH ?1 AND rowid = ?2",
            params![query_of(typed, " OR "), row_of(best)],
            |r| r.get(0),
        )?;
        // SQLite doesn't know that there is more on either side of a piece.
        let in_body = best < of_body;
        if in_body && !(begins && best == 0) && !snippet.starts_with('…') {
            snippet.insert(0, '…');
        }
        if in_body && !(after.is_empty() && best + 1 == of_body) && !snippet.ends_with('…') {
            snippet.push('…');
        }
        return Ok(snippet);
    }
}

/// Cuts a text after this many characters at most: behind the last line that fits
/// whole, or else behind the last word. Both halves are the whole text.
fn split(text: &str, limit: usize) -> (&str, &str) {
    let Some((end, _)) = text.char_indices().nth(limit) else {
        return (text, "");
    };
    let fits = &text[..end];
    let behind = |found: Option<usize>| found.map(|at| at + 1);
    let end = behind(fits.rfind('\n'))
        .or_else(|| behind(fits.rfind(' ')))
        .unwrap_or(end);
    text.split_at(end)
}

/// A search index of these texts and nothing else, which is gone after use. It
/// reads words as `search` does.
fn index(texts: &[&str]) -> Result<Connection, CoreError> {
    let mut conn = Connection::open_in_memory()?;
    let tx = conn.transaction()?;
    tx.execute_batch(
        "CREATE VIRTUAL TABLE pieces USING fts5(text, tokenize = 'porter unicode61')",
    )?;
    for (at, text) in texts.iter().enumerate() {
        tx.execute(
            "INSERT INTO pieces(rowid, text) VALUES(?1, ?2)",
            params![row_of(at), text],
        )?;
    }
    tx.commit()?;
    Ok(conn)
}

fn row_of(at: usize) -> i64 {
    i64::try_from(at).unwrap_or(i64::MAX)
}

/// How many of the words that were looked for each text has.
fn words_in_each(
    index: &Connection,
    texts: usize,
    typed: &[String],
) -> Result<Vec<usize>, CoreError> {
    let mut found = vec![0; texts];
    let mut statement = index.prepare("SELECT rowid FROM pieces WHERE pieces MATCH ?1")?;
    for word in typed {
        let mut rows = statement.query([word])?;
        while let Some(row) = rows.next()? {
            let at = usize::try_from(row.get::<_, i64>(0)?).unwrap_or(texts);
            if let Some(words) = found.get_mut(at) {
                *words += 1;
            }
        }
    }
    Ok(found)
}
