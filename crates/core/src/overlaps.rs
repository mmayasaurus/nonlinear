//! Which issues that someone has now touch the same files.

use std::path::{Component, Path, PathBuf};

use rusqlite::Connection;

use crate::issues::Found;
use crate::{CoreError, Overlap};

/// The other issues in the same team that someone works on now and that touch
/// some of the same files. A check changes no files, so it doesn't count.
pub(crate) fn overlaps(conn: &Connection, issue: &Found) -> Result<Vec<Overlap>, CoreError> {
    let mine: String = conn.query_row(
        "SELECT touches FROM issues WHERE id = ?1",
        [issue.id],
        |r| r.get(0),
    )?;
    let mine: Vec<String> = serde_json::from_str(&mine)?;
    let mut statement = conn.prepare(
        "SELECT teams.prefix || '-' || issues.number, issues.touches
         FROM claims
         JOIN issues ON issues.id = claims.issue_id
         JOIN teams ON teams.id = issues.team_id
         WHERE claims.ended_at IS NULL AND claims.kind = 'work'
           AND issues.team_id = ?1 AND issues.id <> ?2 AND issues.trashed_at IS NULL
         ORDER BY issues.number",
    )?;
    let others: Vec<(String, String)> = statement
        .query_map([issue.team, issue.id], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?;
    let mut found = Vec::new();
    for (other, theirs) in others {
        let theirs: Vec<String> = serde_json::from_str(&theirs)?;
        let mut files: Vec<String> = mine
            .iter()
            .flat_map(|mine| theirs.iter().filter_map(|theirs| meet(mine, theirs)))
            .collect();
        files.sort();
        files.dedup();
        if !files.is_empty() {
            found.push(Overlap {
                issue: other,
                files,
            });
        }
    }
    Ok(found)
}

/// A path as its text reads it, without asking the disk: it belongs to an
/// agent's worktree, not to the folder this program is in. `..` takes away the
/// ordinary part before it and otherwise stays, but right after the root it
/// means the root.
pub(crate) fn plain(path: &Path) -> PathBuf {
    let mut parts = Vec::new();
    // Comparing by parts leaves a slash at the end out of it.
    for part in path.components() {
        match (part, parts.last()) {
            (Component::CurDir, _) | (Component::ParentDir, Some(Component::RootDir)) => {}
            (Component::ParentDir, Some(Component::Normal(_))) => {
                parts.pop();
            }
            _ => parts.push(part),
        }
    }
    parts.iter().collect()
}

/// The narrower of two paths, if they are the same or one is a folder that
/// holds the other.
fn meet(one: &str, other: &str) -> Option<String> {
    let (one, other) = (plain(Path::new(one)), plain(Path::new(other)));
    let narrower = if one.starts_with(&other) {
        one
    } else if other.starts_with(&one) {
        other
    } else {
        return None;
    };
    let shown = narrower.display().to_string();
    // Both are the whole folder that everything is in.
    Some(if shown.is_empty() { ".".into() } else { shown })
}
