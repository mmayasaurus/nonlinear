//! Finding a chat by its words.
//!
//! Chats have a table of their own for that. The table `search` is what agents ask, and what
//! the check for duplicates and the briefs read, so no word of a chat is ever put there. This
//! file is the only one that names the table of the chats, and nothing here is reached by
//! anything that an agent can start.

use nonlinear_wire::is_invisible;
use rusqlite::{Connection, params};

use crate::CoreError;
use crate::chat_says::says_nothing;
use crate::search::{SNIPPET_SHOWN, cut, one_line, query_of};
use crate::snippets::{PIECE, of_pieces};

/// The chats that were looked for, whichever was used last first, each with a few of the
/// words that it was found by. And how many more are in the trash.
pub(crate) struct Found {
    pub total: i64,
    pub chats: Vec<(i64, String)>,
    pub in_trash: u32,
}

/// The row of a message, and the row of a chat's name. Each has a number made from its own.
fn row_of_said(said: i64) -> i64 {
    said * 2
}

fn row_of_name(chat: i64) -> i64 {
    chat * 2 + 1
}

/// The text without its invisible characters, which would cut a word in two.
fn visible(text: &str) -> String {
    text.chars().filter(|c| !is_invisible(*c)).collect()
}

fn put(conn: &Connection, row: i64, chat: i64, words: &str) -> Result<(), CoreError> {
    conn.execute("DELETE FROM search_chats WHERE rowid = ?1", [row])?;
    if !says_nothing(words) {
        conn.execute(
            "INSERT INTO search_chats(rowid, chat, words) VALUES(?1, ?2, ?3)",
            params![row, chat, visible(words)],
        )?;
    }
    Ok(())
}

/// What a message is found by from now on. In the same change as the message.
pub(crate) fn said_row(
    conn: &Connection,
    chat: i64,
    said: i64,
    words: &str,
) -> Result<(), CoreError> {
    put(conn, row_of_said(said), chat, words)
}

/// The same for the name of a chat.
pub(crate) fn name_row(conn: &Connection, chat: i64, name: &str) -> Result<(), CoreError> {
    put(conn, row_of_name(chat), chat, name)
}

/// Takes out everything that these chats were found by, for good: `chats` is a list of
/// their numbers as JSON. The index is built anew, because it keeps the words of rows that
/// went until then.
pub(crate) fn take_out(conn: &Connection, chats: &str) -> Result<(), CoreError> {
    conn.execute(
        "DELETE FROM search_chats WHERE chat IN (SELECT value FROM json_each(?1))",
        [chats],
    )?;
    conn.execute(
        "INSERT INTO search_chats(search_chats) VALUES('rebuild')",
        [],
    )?;
    Ok(())
}

/// The chats that have every one of these words in their name or in one message. `typed`
/// is what was looked for, each piece quoted for the search engine.
pub(crate) fn found(
    conn: &Connection,
    typed: &[String],
    limit: u32,
    after: Option<(i64, i64)>,
) -> Result<Found, CoreError> {
    let query = query_of(typed, " ");
    // Of each chat the row with the highest number that has them: mostly its newest message.
    let mut statement = conn.prepare(
        "WITH hits AS MATERIALIZED (
             SELECT chat, max(rowid) AS hit FROM search_chats WHERE search_chats MATCH ?1
             GROUP BY chat)
         SELECT chats.id, hits.hit, chats.trashed_at IS NOT NULL FROM hits
         JOIN chats ON chats.id = hits.chat
         WHERE chats.emptied_at IS NULL AND (chats.used_at,chats.id) < (?2,?3)
           AND (?4 < 0 OR chats.trashed_at IS NULL)
         ORDER BY chats.used_at DESC, chats.id DESC LIMIT ?4",
    )?;
    // Only the first part counts all matches, including the ones in Trash.
    let (used, id) = after.unwrap_or((i64::MAX, i64::MAX));
    let take = if after.is_none() {
        -1
    } else {
        i64::from(limit)
    };
    let mut rows = statement.query((&query, used, id, take))?;
    let mut total = 0;
    let (mut hits, mut in_trash) = (Vec::new(), 0);
    while let Some(row) = rows.next()? {
        if row.get(2)? {
            in_trash += 1;
        } else {
            total += 1;
            let id = row.get(0)?;
            if hits.len() < limit as usize {
                hits.push((id, row.get(1)?));
            }
        }
    }
    let mut chats = Vec::new();
    for (chat, row) in hits {
        chats.push((chat, snippet(conn, row, typed)?));
    }
    Ok(Found {
        chats,
        in_trash,
        total,
    })
}

/// The words around the best match in one row, on one line. A long text is cut into pieces
/// first, as for every other search: how long SQLite takes grows with the square of how often
/// a word stands in it.
fn snippet(conn: &Connection, row: i64, typed: &[String]) -> Result<String, CoreError> {
    let sql = "SELECT words FROM search_chats WHERE rowid = ?1";
    let words: String = conn.query_row(sql, [row], |r| r.get(0))?;
    let short = words.len() <= PIECE || words.chars().take(PIECE + 1).count() <= PIECE;
    let snippet = if short {
        conn.query_row(
            "SELECT snippet(search_chats, 1, '', '', '…', 24) FROM search_chats
             WHERE search_chats MATCH ?1 AND rowid = ?2",
            params![query_of(typed, " "), row],
            |r| r.get(0),
        )?
    } else {
        of_pieces("", &words, typed)?
    };
    Ok(cut(&one_line(&snippet), SNIPPET_SHOWN))
}
