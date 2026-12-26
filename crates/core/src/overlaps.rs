//! Which issues that someone has now touch the same files.

use std::collections::HashMap;
use std::path::{Component, Path, PathBuf};

use rusqlite::Connection;

use crate::issues::Found;
use crate::{CoreError, Overlap};

/// An issue that someone works on now.
struct AtWork {
    issue: i64,
    team: i64,
    /// Its ID.
    name: String,
    touches: Touched,
    outside: bool,
}

/// Every issue that someone works on now, in the order of their numbers. A check
/// changes no files, so it doesn't count.
fn at_work(conn: &Connection) -> Result<Vec<AtWork>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT issues.id, issues.team_id, teams.prefix || '-' || issues.number, issues.touches,
             issues.outside
         FROM claims
         JOIN issues ON issues.id = claims.issue_id
         JOIN teams ON teams.id = issues.team_id
         WHERE claims.ended_at IS NULL AND claims.kind = 'work' AND issues.trashed_at IS NULL
         ORDER BY issues.number",
    )?;
    let mut rows = statement.query([])?;
    let mut found = Vec::new();
    while let Some(row) = rows.next()? {
        found.push(AtWork {
            issue: row.get(0)?,
            team: row.get(1)?,
            name: row.get(2)?,
            touches: Touched::read(&row.get::<_, String>(3)?)?,
            outside: row.get(4)?,
        });
    }
    Ok(found)
}

/// The other issues in the same team that someone works on now and that touch
/// some of the same files.
pub(crate) fn overlaps(conn: &Connection, issue: &Found) -> Result<Vec<Overlap>, CoreError> {
    let (mine, outside): (String, bool) = conn.query_row(
        "SELECT touches, outside FROM issues WHERE id = ?1",
        [issue.id],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    let mine = Touched::read(&mine)?;
    let mut found = Vec::new();
    for other in at_work(conn)? {
        if other.team != issue.team || other.issue == issue.id {
            continue;
        }
        let files = mine.shared_with(&other.touches);
        if !files.is_empty() {
            found.push(Overlap {
                issue: other.name,
                files,
                // Either of the two may be where a path's text came from.
                outside: outside || other.outside,
            });
        }
    }
    Ok(found)
}

/// For each issue that someone works on now, by its number, the IDs of those that
/// `overlaps` would name.
pub(crate) fn same_files_now(conn: &Connection) -> Result<HashMap<i64, Vec<String>>, CoreError> {
    let all = at_work(conn)?;
    let others = |mine: &AtWork| -> Vec<String> {
        all.iter()
            .filter(|other| other.team == mine.team && other.issue != mine.issue)
            .filter(|other| mine.touches.meets(&other.touches))
            .map(|other| other.name.clone())
            .collect()
    };
    Ok(all.iter().map(|mine| (mine.issue, others(mine))).collect())
}

/// The issues that someone works on now and that touch some of the same files as one
/// of these, by their numbers. Nobody has to work on these.
pub(crate) fn with_the_same_files(
    conn: &Connection,
    issues: &[i64],
) -> Result<Vec<i64>, CoreError> {
    if issues.is_empty() {
        return Ok(Vec::new());
    }
    let at_work = at_work(conn)?;
    let mut statement = conn.prepare(
        "SELECT id, team_id, touches FROM issues WHERE id IN (SELECT value FROM json_each(?1))",
    )?;
    let mut rows = statement.query([serde_json::to_string(issues)?])?;
    let mut found = Vec::new();
    while let Some(row) = rows.next()? {
        let (issue, team): (i64, i64) = (row.get(0)?, row.get(1)?);
        let touches = Touched::read(&row.get::<_, String>(2)?)?;
        let others = at_work
            .iter()
            .filter(|other| other.team == team && other.issue != issue)
            .filter(|other| touches.meets(&other.touches));
        found.extend(others.map(|other| other.issue));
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

/// The files that an issue touches, ready to be compared with another's. Two lists
/// are never compared each path with each: that takes the square of the time.
struct Touched {
    /// Sorted by their parts, so that everything in a folder comes right after it.
    all: Vec<PathBuf>,
    /// Those that no other one in the list holds, sorted too.
    topmost: Vec<PathBuf>,
}

impl Touched {
    /// From the list as it is stored.
    fn read(stored: &str) -> Result<Touched, CoreError> {
        Ok(Touched::of(&serde_json::from_str::<Vec<String>>(stored)?))
    }

    fn of(paths: &[String]) -> Touched {
        let mut all: Vec<PathBuf> = paths.iter().map(|path| plain(Path::new(path))).collect();
        all.sort();
        all.dedup();
        let mut topmost: Vec<PathBuf> = Vec::new();
        for path in &all {
            if !topmost.last().is_some_and(|above| path.starts_with(above)) {
                topmost.push(path.clone());
            }
        }
        Touched { all, topmost }
    }

    /// Whether a path is one of these, or in one that is a folder.
    fn hold(&self, path: &Path) -> bool {
        // None of the topmost is in another, so only the last one that doesn't
        // come after the path can hold it.
        let after = self.topmost.partition_point(|top| top.as_path() <= path);
        after > 0 && path.starts_with(&self.topmost[after - 1])
    }

    /// Whether `shared_with` would name anything. The topmost ones tell: if two paths
    /// meet, so do the ones that hold them.
    fn meets(&self, other: &Touched) -> bool {
        self.topmost.iter().any(|path| other.hold(path))
            || other.topmost.iter().any(|path| self.hold(path))
    }

    /// The paths that are the same in both lists or in a folder that the other
    /// has: the narrower one of each two that meet.
    fn shared_with(&self, other: &Touched) -> Vec<String> {
        let mine = self.all.iter().filter(|path| other.hold(path));
        let theirs = other.all.iter().filter(|path| self.hold(path));
        let mut files: Vec<String> = mine
            .chain(theirs)
            .map(|path| {
                let shown = path.display().to_string();
                // Both are the whole folder that everything is in.
                if shown.is_empty() { ".".into() } else { shown }
            })
            .collect();
        files.sort();
        files.dedup();
        files
    }
}

#[cfg(test)]
mod tests {
    use std::path::Path;
    use std::time::{Duration, Instant};

    use proptest::prelude::*;

    use super::{Touched, plain};

    fn shared(mine: &[String], theirs: &[String]) -> Vec<String> {
        Touched::of(mine).shared_with(&Touched::of(theirs))
    }

    /// Each path with each other one: too slow to use, but plainly right.
    fn each_with_each(mine: &[String], theirs: &[String]) -> Vec<String> {
        let mut files = Vec::new();
        for mine in mine {
            for theirs in theirs {
                let (mine, theirs) = (plain(Path::new(mine)), plain(Path::new(theirs)));
                let narrower = if mine.starts_with(&theirs) {
                    mine
                } else if theirs.starts_with(&mine) {
                    theirs
                } else {
                    continue;
                };
                let shown = narrower.display().to_string();
                files.push(if shown.is_empty() { ".".into() } else { shown });
            }
        }
        files.sort();
        files.dedup();
        files
    }

    /// Paths from few names, so that many meet. `a.b` and `a-b` sort before
    /// `a/b` as text, and after it as a path.
    fn some_paths() -> impl Strategy<Value = Vec<String>> {
        let part = prop::sample::select(vec!["a", "b", "a.b", "a-b", "A", ".", ".."]);
        let path = (
            any::<bool>(),
            prop::collection::vec(part, 0..5),
            any::<bool>(),
        )
            .prop_map(|(whole, parts, slash)| {
                let start = if whole { "/" } else { "" };
                let end = if slash { "/" } else { "" };
                format!("{start}{}{end}", parts.join("/"))
            });
        prop::collection::vec(path, 0..12)
    }

    proptest! {
        #![proptest_config(ProptestConfig::with_cases(4000))]

        #[test]
        fn the_same_is_found_as_by_comparing_each_with_each(
            mine in some_paths(), theirs in some_paths()
        ) {
            let wanted = each_with_each(&mine, &theirs);
            prop_assert_eq!(&shared(&mine, &theirs), &wanted);
            let meet = Touched::of(&mine).meets(&Touched::of(&theirs));
            prop_assert_eq!(meet, !wanted.is_empty());
        }
    }

    #[test]
    fn the_whole_folder_holds_everything_and_long_lists_take_no_longer_by_the_square() {
        let list = |name: &str| -> Vec<String> {
            (0..20_000)
                .map(|n| format!("src/{}/{name}-{n}.rs", n % 50))
                .collect()
        };
        let (mine, mut theirs) = (list("mine"), list("theirs"));
        theirs.push("./src/7/mine-7.rs".into());
        let since = Instant::now();
        assert_eq!(shared(&mine, &theirs), ["src/7/mine-7.rs"]);
        assert_eq!(shared(&mine, &mine).len(), mine.len());
        assert_eq!(shared(&mine, &[".".into()]).len(), mine.len());
        // Each with each is 400 million pairs, which takes many minutes.
        assert!(
            since.elapsed() < Duration::from_secs(20),
            "{:?}",
            since.elapsed()
        );
    }
}
