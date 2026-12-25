//! Whether a new issue looks like one that is filed already, going by the
//! titles.

use std::collections::BTreeSet;

use rusqlite::{Connection, params};
use serde_json::json;

use crate::crew::name_key;
use crate::search::{any_of, words};
use crate::{CoreError, Ms, StandDownCode};

/// Work finished longer ago than this may well be wanted again.
const FINISHED_COUNTS: Ms = 30 * 24 * 60 * 60 * 1000;

/// Words that say nothing about what the work is. Verbs such as "add" and "fix"
/// do, and so does "not".
const COMMON: [&str; 36] = [
    "a", "an", "the", "and", "or", "but", "of", "to", "in", "on", "at", "by", "for", "from",
    "with", "as", "into", "onto", "over", "is", "are", "was", "were", "be", "been", "being", "it",
    "its", "this", "that", "these", "those", "so", "than", "then", "there",
];

/// An issue that the new one may be a copy of.
struct Likely {
    id: String,
    title: String,
    status: String,
    outside: bool,
    /// How many of the words the two titles share, and how many they have.
    share: (usize, usize),
}

/// Refuses a title that is likely the same work as an issue of the team that is
/// open or was finished lately.
pub(crate) fn refuse_copy(
    conn: &Connection,
    now: Ms,
    team: i64,
    title: &str,
) -> Result<(), CoreError> {
    let mine = words(title);
    let Some(any) = any_of(&telling(&mine)) else {
        return Ok(());
    };
    // What doesn't count is left out before the ten are taken.
    let mut statement = conn.prepare(
        "SELECT t.prefix || '-' || i.number, i.title, s.name, i.outside
         FROM search
         JOIN issues i ON search.kind = 'issue' AND i.id = search.ref
         JOIN teams t ON t.id = i.team_id
         JOIN statuses s ON s.id = i.status_id
         WHERE search MATCH ?1 AND i.team_id = ?2 AND i.trashed_at IS NULL
           AND (i.finished_at IS NULL OR i.finished_at >= ?3)
         ORDER BY bm25(search, 1.0, 1.0, 5.0, 1.0), i.id DESC
         LIMIT 10",
    )?;
    let query = format!("title : ({any})");
    let mut rows = statement.query(params![query, team, now - FINISHED_COUNTS])?;
    let mut likely = Vec::new();
    while let Some(row) = rows.next()? {
        let theirs: String = row.get(1)?;
        if let Some(share) = same_work(&mine, &words(&theirs)) {
            likely.push(Likely {
                id: row.get(0)?,
                title: theirs,
                status: row.get(2)?,
                outside: row.get(3)?,
                share,
            });
        }
    }
    if likely.is_empty() {
        return Ok(());
    }
    // The closest first. Equal ones stay in the order they were found.
    likely.sort_by(|a, b| (b.share.0 * a.share.1).cmp(&(a.share.0 * b.share.1)));
    Err(refusal(&likely))
}

fn is_common(key: &str) -> bool {
    COMMON.contains(&key.to_lowercase().as_str())
}

/// The words that aren't common ones, or all of them if there are no others.
pub(crate) fn telling(words: &[String]) -> Vec<String> {
    let kept: Vec<String> = words
        .iter()
        .filter(|word| !is_common(&name_key(word)))
        .cloned()
        .collect();
    if kept.is_empty() {
        words.to_vec()
    } else {
        kept
    }
}

/// The words two titles share and have between them, if that is enough to take
/// them for the same work.
fn same_work(mine: &[String], theirs: &[String]) -> Option<(usize, usize)> {
    let keys = |words: &[String]| -> BTreeSet<String> {
        words.iter().map(|word| name_key(word)).collect()
    };
    let (mut mine, mut theirs) = (keys(mine), keys(theirs));
    let without_common = |all: &BTreeSet<String>| -> BTreeSet<String> {
        all.iter().filter(|key| !is_common(key)).cloned().collect()
    };
    let (mine_telling, theirs_telling) = (without_common(&mine), without_common(&theirs));
    if !mine_telling.is_empty() && !theirs_telling.is_empty() {
        (mine, theirs) = (mine_telling, theirs_telling);
    }
    // Each with a number of its own, as in "task 9" and "task 10".
    let own_number = |one: &BTreeSet<String>, other: &BTreeSet<String>| {
        one.difference(other)
            .any(|word| word.chars().any(char::is_numeric))
    };
    if own_number(&mine, &theirs) && own_number(&theirs, &mine) {
        return None;
    }
    let shared = mine.intersection(&theirs).count();
    let all = mine.union(&theirs).count();
    // Six in ten, or more.
    (all > 0 && shared * 5 >= all * 3).then_some((shared, all))
}

fn refusal(likely: &[Likely]) -> CoreError {
    let named: Vec<String> = likely
        .iter()
        .map(|issue| {
            let outside = if issue.outside {
                " (written by someone outside)"
            } else {
                ""
            };
            format!(
                "{} \"{}\"{outside}, which is {}",
                issue.id, issue.title, issue.status
            )
        })
        .collect();
    let issues: Vec<_> = likely
        .iter()
        .map(|issue| {
            json!({
                "id": issue.id,
                "title": issue.title,
                "status": issue.status,
                "outside": issue.outside,
            })
        })
        .collect();
    CoreError::StandDown {
        code: StandDownCode::LikelyDuplicate,
        message: format!(
            "This looks like it is filed already: {}. Nothing was saved. \
             If yours is different work, file it again and add anyway.",
            named.join("; ")
        ),
        detail: json!({ "issues": issues }),
    }
}
