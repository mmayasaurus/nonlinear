//! Whether a new issue looks like one that is filed already, going by the
//! titles.

use std::collections::{BTreeMap, BTreeSet};

use nonlinear_wire::name_key;
use rusqlite::{Connection, params};
use serde_json::json;

use crate::issues::quoted_from;
use crate::search::{WEIGHTS, any_of_every, words};
use crate::{CoreError, Ms, StandDownCode};

/// Work finished longer ago than this may well be wanted again.
const FINISHED_COUNTS: Ms = 30 * 24 * 60 * 60 * 1000;

/// How many likely originals a refusal names.
const NAMED: usize = 10;

/// Words that say nothing about what the work is. Verbs such as "add" and "fix"
/// do, and so does "not".
const COMMON: [&str; 36] = [
    "a", "an", "the", "and", "or", "but", "of", "to", "in", "on", "at", "by", "for", "from",
    "with", "as", "into", "onto", "over", "is", "are", "was", "were", "be", "been", "being", "it",
    "its", "this", "that", "these", "those", "so", "than", "then", "there",
];

/// An issue that the new one may be a copy of.
struct Likely {
    /// Its number in the database.
    row: i64,
    id: String,
    title: String,
    status: String,
    outside: bool,
    /// How many of the words the two titles share, and how many they have.
    share: (usize, usize),
}

/// Refuses a title that is likely the same work as an issue of the team that is
/// open or was finished lately. The new issue's own parent doesn't count: a part
/// of the work is often named after the whole.
pub(crate) fn refuse_copy(
    conn: &Connection,
    now: Ms,
    team: i64,
    title: &str,
    parent: Option<i64>,
) -> Result<(), CoreError> {
    let likely = likely(conn, now, team, title, parent)?;
    if likely.is_empty() {
        return Ok(());
    }
    Err(refusal(&likely, &[]))
}

/// Name existing issues together. For a repeat within the list only the line
/// numbers are real. No issue number has been assigned yet.
pub(crate) fn check_list(
    tx: &crate::Tx,
    titles: &[(i64, &str, Option<i64>)],
    under: &[Option<usize>],
) -> Result<(), CoreError> {
    let mut existing = BTreeMap::new();
    let mut earlier: BTreeMap<_, Vec<usize>> = BTreeMap::new();
    let mut seen = Vec::new();
    let mut repeats = Vec::new();
    for (i, &(team, title, parent)) in titles.iter().enumerate() {
        for issue in likely(tx.conn, tx.now, team, title, parent)? {
            existing.insert(issue.row, issue);
        }
        let mine: BTreeSet<_> = telling(&words(title))
            .iter()
            .map(|word| name_key(word))
            .collect();
        // Only compare lines with a word in common, as the search does.
        let mut compared = BTreeSet::new();
        for key in &mine {
            let others = earlier.entry((team, key.clone())).or_default();
            for &j in others.iter() {
                if Some(j) != under[i]
                    && compared.insert(j)
                    && shared_words(&mine, &seen[j]).is_some()
                {
                    repeats.push((j + 1, i + 1));
                    break;
                }
            }
            others.push(i);
        }
        seen.push(mine);
    }
    if existing.is_empty() && repeats.is_empty() {
        return Ok(());
    }
    repeats.sort_unstable();
    repeats.dedup();
    Err(refusal(
        &existing.into_values().collect::<Vec<_>>(),
        &repeats,
    ))
}

/// The issues that `refuse_copy` would name for this title, by their numbers in the database
/// and in its order. For whoever wants to show them before anything is filed.
pub(crate) fn alike(
    conn: &Connection,
    now: Ms,
    team: i64,
    title: &str,
    parent: Option<i64>,
) -> Result<Vec<i64>, CoreError> {
    let likely = likely(conn, now, team, title, parent)?;
    Ok(likely.into_iter().map(|issue| issue.row).collect())
}

/// The issues of a team that a new one with this title is likely the same work as, the
/// closest first, as many as are named. The one rule for both of the above.
fn likely(
    conn: &Connection,
    now: Ms,
    team: i64,
    title: &str,
    parent: Option<i64>,
) -> Result<Vec<Likely>, CoreError> {
    let mine = words(title);
    // Every word, or a long title could share only the ones not looked for.
    let Some(any) = any_of_every(&telling(&mine)) else {
        return Ok(Vec::new());
    };
    // Every issue that shares a word is compared: any limit here could leave out
    // the original.
    let mut statement = conn.prepare(&format!(
        "SELECT t.prefix || '-' || i.number, i.title, s.name, i.outside, i.id
         FROM search
         JOIN issues i ON search.kind = 'issue' AND i.id = search.ref
         JOIN teams t ON t.id = i.team_id
         JOIN statuses s ON s.id = i.status_id
         WHERE search MATCH ?1 AND i.team_id = ?2 AND i.trashed_at IS NULL
           AND (i.finished_at IS NULL OR i.finished_at >= ?3) AND i.id IS NOT ?4
         ORDER BY bm25(search, {WEIGHTS}), i.id DESC"
    ))?;
    let query = format!("title : ({any})");
    let mut rows = statement.query(params![query, team, now - FINISHED_COUNTS, parent])?;
    let mut likely = Vec::new();
    while let Some(row) = rows.next()? {
        let theirs: String = row.get(1)?;
        if let Some(share) = same_work(&mine, &words(&theirs)) {
            likely.push(Likely {
                row: row.get(4)?,
                id: row.get(0)?,
                title: theirs,
                status: row.get(2)?,
                outside: row.get(3)?,
                share,
            });
        }
    }
    // The closest first. Equal ones stay in the order they were found.
    likely.sort_by(|a, b| (b.share.0 * a.share.1).cmp(&(a.share.0 * b.share.1)));
    Ok(likely.into_iter().take(NAMED).collect())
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
    shared_words(&mine, &theirs)
}

fn shared_words(mine: &BTreeSet<String>, theirs: &BTreeSet<String>) -> Option<(usize, usize)> {
    // Each with a number of its own, as in "task 9" and "task 10".
    let own_number = |one: &BTreeSet<String>, other: &BTreeSet<String>| {
        one.difference(other)
            .any(|word| word.chars().any(char::is_numeric))
    };
    if own_number(mine, theirs) && own_number(theirs, mine) {
        return None;
    }
    let shared = mine.intersection(theirs).count();
    let all = mine.union(theirs).count();
    // Six in ten will do when one title holds every word of the other. When each
    // has a word of its own, as in "for search" and "for briefs", it takes three
    // in four.
    let holds = shared == mine.len() || shared == theirs.len();
    let (of, needs) = if holds { (5, 3) } else { (4, 3) };
    (all > 0 && shared * of >= all * needs).then_some((shared, all))
}

fn refusal(likely: &[Likely], repeats: &[(usize, usize)]) -> CoreError {
    let mut named: Vec<String> = likely
        .iter()
        .map(|issue| {
            let title = quoted_from(&issue.title, issue.outside);
            format!("{}, whose status is {}:\n{title}", issue.id, issue.status)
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
    let mut detail = json!({ "issues": issues });
    if !repeats.is_empty() {
        detail["lines"] = json!(repeats);
        named.extend(
            repeats
                .iter()
                .map(|(a, b)| format!("Lines {a} and {b} look like the same work.")),
        );
    }
    CoreError::StandDown {
        code: StandDownCode::LikelyDuplicate,
        message: format!(
            "This looks like it is filed already, so nothing was saved:\n{}\n\
             If yours is different work, file it again and add anyway.",
            named.join("\n")
        ),
        detail,
    }
}
