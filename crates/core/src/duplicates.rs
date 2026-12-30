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
pub(crate) struct Likely {
    /// Its number in the database.
    row: i64,
    pub(crate) id: String,
    title: String,
    status: String,
    status_kind: String,
    status_outside: bool,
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
    let likely = likely(conn, now, &[(team, title, parent)])?.remove(0);
    if likely.is_empty() {
        return Ok(());
    }
    Err(refusal(&likely, &[]))
}

/// Name existing issues together. A repeat within the list has only line numbers.
pub(crate) fn check_list(
    conn: &Connection,
    now: Ms,
    titles: &[(i64, &str, Option<i64>)],
    under: &[Option<usize>],
) -> Result<(), CoreError> {
    let mut existing = BTreeMap::new();
    for issue in likely(conn, now, titles)?.into_iter().flatten() {
        existing.insert(issue.row, issue);
    }
    let mut earlier: BTreeMap<_, Vec<usize>> = BTreeMap::new();
    let mut seen = Vec::new();
    let mut compared = vec![0; under.len()];
    let mut repeats = Vec::new();
    for (i, &(team, title, _)) in titles.iter().enumerate() {
        let mine: BTreeSet<_> = telling(&words(title))
            .iter()
            .map(|word| name_key(word))
            .collect();
        let mut named = false;
        for key in &mine {
            let others = earlier.entry((team, key.clone())).or_default();
            if !named {
                for &j in others.iter() {
                    // Two lines may share several words. Compare them only once.
                    if Some(j) != under[i] && compared[j] != i {
                        compared[j] = i;
                        if shared_words(&mine, &seen[j]).is_some() {
                            repeats.push((j + 1, i + 1));
                            named = true;
                            break;
                        }
                    }
                }
            }
            others.push(i);
        }
        seen.push(mine);
    }
    if existing.is_empty() && repeats.is_empty() {
        return Ok(());
    }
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
    let likely = likely(conn, now, &[(team, title, parent)])?.remove(0);
    Ok(likely.into_iter().map(|issue| issue.row).collect())
}

/// Search once for all the titles. Keep the order and the limit for each
/// title separately, just as when filing a single issue.
pub(crate) fn likely(
    conn: &Connection,
    now: Ms,
    titles: &[(i64, &str, Option<i64>)],
) -> Result<Vec<Vec<Likely>>, CoreError> {
    let mut queries = Vec::new();
    let mut mine = Vec::new();
    for &(team, title, parent) in titles {
        let terms = words(title);
        if let Some(any) = any_of_every(&telling(&terms)) {
            queries.push((mine.len(), format!("title : ({any})"), team, parent));
        }
        mine.push(terms);
    }
    let mut found: Vec<Vec<Likely>> = titles.iter().map(|_| Vec::new()).collect();
    if queries.is_empty() {
        return Ok(found);
    }
    // Each MATCH needs its own terms and ranking. Let SQLite read them in
    // one statement, including the current ID so a preview needs no more reads.
    let mut statement = conn.prepare_cached(&format!(
        "SELECT t.prefix || '-' || i.number, i.title, s.name, i.outside, i.id, s.kind,
                EXISTS(SELECT 1 FROM imported_ids WHERE kind = 'status' AND ours = s.id), q.value ->> 0
         FROM json_each(?1) q CROSS JOIN search
         JOIN issues i ON search.kind = 'issue' AND i.id = search.ref
         JOIN teams t ON t.id = i.team_id
         JOIN statuses s ON s.id = i.status_id
         WHERE search MATCH (q.value ->> 1) AND i.team_id = (q.value ->> 2) AND i.trashed_at IS NULL
           AND (i.finished_at IS NULL OR i.finished_at >= ?2) AND i.id IS NOT (q.value ->> 3)
         ORDER BY bm25(search, {WEIGHTS}), i.id DESC"
    ))?;
    let mut rows = statement.query(params![
        serde_json::to_string(&queries)?,
        now - FINISHED_COUNTS
    ])?;
    while let Some(row) = rows.next()? {
        let theirs: String = row.get(1)?;
        let index = usize::from(row.get::<_, u16>(7)?);
        if let Some(share) = same_work(&mine[index], &words(&theirs)) {
            found[index].push(Likely {
                row: row.get(4)?,
                id: row.get(0)?,
                title: theirs,
                status: row.get(2)?,
                status_kind: row.get(5)?,
                status_outside: row.get(6)?,
                outside: row.get(3)?,
                share,
            });
        }
    }
    for likely in &mut found {
        likely.sort_by(|a, b| (b.share.0 * a.share.1).cmp(&(a.share.0 * b.share.1)));
        likely.truncate(NAMED);
    }
    Ok(found)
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
            if issue.status_outside {
                return format!(
                    "{}, whose status is {}:\n{title}\nStatus:\n{}",
                    issue.id,
                    nonlinear_wire::status_word(&issue.status_kind),
                    quoted_from(&issue.status, true)
                );
            }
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
                "status_outside":issue.status_outside,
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
            "{}, so nothing was saved:\n{}\n\
             If yours is different work, file it again and add anyway.",
            if likely.is_empty() {
                "Some of these lines say the same"
            } else {
                "This looks like it is filed already"
            },
            named.join("\n")
        ),
        detail,
    }
}
