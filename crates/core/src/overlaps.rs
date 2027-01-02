//! Which issues that someone has now touch the same files.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::rc::Rc;

use nonlinear_wire::plain;
use rusqlite::Connection;

use crate::issues::Found;
use crate::{CoreError, Overlap};

/// An issue that someone works on now.
struct AtWork {
    issue: i64,
    team: i64,
    /// Its ID.
    name: String,
    paths: Vec<Paths>,
    outside: bool,
    active: bool,
}

struct Paths {
    repo: Option<i64>,
    located: bool,
    all: Rc<Touched>,
    real: Rc<Touched>,
}

impl AtWork {
    // A team without a linked repository shares paths only with itself.
    fn scope(&self, paths: &Paths) -> (bool, i64) {
        (paths.repo.is_some(), paths.repo.unwrap_or(self.team))
    }

    fn pairs<'a>(&'a self, other: &'a Self) -> impl Iterator<Item = (&'a Paths, &'a Paths)> {
        self.paths.iter().flat_map(move |a| {
            other
                .paths
                .iter()
                .filter_map(move |b| (self.scope(a) == other.scope(b)).then_some((a, b)))
        })
    }

    fn meets(&self, other: &Self) -> bool {
        self.issue != other.issue && self.pairs(other).any(|(a, b)| a.all.meets(&b.all))
    }
}

// Include the requested issues even before a claim, and in Trash: those that shared
// files with one have to hear that it went. Keep each repository's paths
// separate when the same team works in several repositories.
fn at_work(conn: &Connection, include: &[i64]) -> Result<Vec<AtWork>, CoreError> {
    // Without a claim, only a pull request with a file list is evidence
    // that someone is working on these paths. A claim keeps its plan while
    // the file list is still unknown.
    let mut q = conn.prepare(
        "SELECT i.id,i.team_id,t.prefix||'-'||i.number,i.touches,i.outside,rt.repo_id,
           f.state,f.changed_files,c.issue_id IS NOT NULL,r.lock_files,c.work_repo
         FROM issues i JOIN teams t ON t.id=i.team_id
         LEFT JOIN claims c ON c.issue_id=i.id AND c.ended_at IS NULL AND c.kind='work'
         LEFT JOIN repo_teams rt ON rt.team_id=i.team_id AND rt.linked_at IS NOT NULL
         LEFT JOIN repos r ON r.id=rt.repo_id
         LEFT JOIN issue_pulls ip ON ip.issue_id=i.id AND ip.kind IN ('part','finishes')
         LEFT JOIN pull_requests f ON f.id=ip.pull_id AND f.repo_id=rt.repo_id
           AND f.state IN ('open','draft') AND f.counts_here
         WHERE (i.trashed_at IS NULL AND t.trashed_at IS NULL
             OR i.id IN (SELECT value FROM json_each(?1))) AND i.id IN (
             SELECT issue_id FROM claims INDEXED BY live_claims_by_expiry
               WHERE ended_at IS NULL AND kind='work'
             UNION SELECT l.issue_id FROM pull_requests p CROSS JOIN issue_pulls l ON l.pull_id=p.id
               JOIN issues other ON other.id=l.issue_id
               JOIN repo_teams linked ON linked.team_id=other.team_id AND linked.repo_id=p.repo_id
               WHERE p.state IN ('open','draft') AND p.changed_files IS NOT NULL AND p.counts_here
                 AND l.kind IN ('part','finishes') AND linked.linked_at IS NOT NULL
             UNION SELECT value FROM json_each(?1))
         ORDER BY i.number,i.id,rt.repo_id",
    )?;
    let mut rows = q.query([serde_json::to_string(include)?])?;
    let mut found: Vec<AtWork> = Vec::new();
    let mut row = rows.next()?;
    while let Some(first) = row {
        let issue = first.get(0)?;
        let repo: Option<i64> = first.get(5)?;
        let planned: String = first.get(3)?;
        let omit: Vec<String> = first
            .get::<_, Option<String>>(9)?
            .as_deref()
            .map(serde_json::from_str)
            .transpose()?
            .unwrap_or_default();
        let kept = |p: &String| !omit.iter().any(|name| Path::new(p).ends_with(name));
        if found.last().is_none_or(|one| one.issue != issue) {
            found.push(AtWork {
                issue,
                team: first.get(1)?,
                name: first.get(2)?,
                paths: vec![],
                outside: first.get(4)?,
                active: first.get(8)?,
            });
        }
        let claimed_here = repo.is_some() && repo == first.get::<_, Option<i64>>(10)?;
        let mut has_pull = false;
        let mut files = Vec::new();
        let mut ready = false;
        while let Some(one) = row {
            if one.get::<_, i64>(0)? != issue || one.get::<_, Option<i64>>(5)? != repo {
                break;
            }
            let state = one.get::<_, Option<String>>(6)?;
            has_pull |= state.is_some();
            if let Some(raw) = one.get::<_, Option<String>>(7)? {
                if let Some(active) = found.last_mut() {
                    active.active = true;
                }
                ready |= state.as_deref() == Some("open");
                files.extend(serde_json::from_str::<Vec<String>>(&raw)?);
            }
            row = rows.next()?;
        }
        files.retain(kept);
        let real = Rc::new(Touched::of(&files));
        let all = if ready {
            Rc::clone(&real)
        } else {
            files.extend(
                serde_json::from_str::<Vec<String>>(&planned)?
                    .into_iter()
                    .filter(kept),
            );
            Rc::new(Touched::of(&files))
        };
        if let Some(one) = found.last_mut() {
            one.paths.push(Paths {
                repo,
                located: has_pull || claimed_here,
                all,
                real,
            });
        }
    }
    // A plan has no repository of its own. Once a worktree or a pull
    // request locates it, don't repeat that plan in every other repository.
    for one in &mut found {
        if one.paths.iter().any(|p| p.located) {
            one.paths.retain(|p| p.located);
        }
    }
    Ok(found)
}

impl crate::Store {
    pub fn shared_work(&self, issue: &str) -> Result<Vec<nonlinear_wire::SharedWork>, CoreError> {
        self.read(|conn| conflicts(conn, &crate::issues::find_issue(conn, issue)?))
    }
}

/// Use the same paths, draft rules and repository boundaries as the agents.
pub(crate) fn conflicts(
    conn: &Connection,
    issue: &Found,
) -> Result<Vec<nonlinear_wire::SharedWork>, CoreError> {
    let all = at_work(conn, &[])?;
    let Some(mine) = all.iter().find(|i| i.issue == issue.id) else {
        return Ok(Vec::new());
    };
    let mut result = Vec::new();
    for other in all.iter().filter(|i| i.issue != mine.issue) {
        for (a, b) in mine.pairs(other) {
            let Some(repo) = a.repo else { continue };
            if !a.real.meets(&b.all) && !b.real.meets(&a.all) {
                continue;
            }
            let (repo, waiting_for) = conn.query_row(
                "SELECT name,(SELECT until_pull FROM relations WHERE kind='blocks'
                  AND ((from_id=?2 AND to_id=?3) OR (from_id=?3 AND to_id=?2)))
                 FROM repos WHERE id=?1",
                [repo, mine.issue, other.issue],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )?;
            let files = a
                .all
                .shared_with(&b.all)
                .into_iter()
                .map(|path| {
                    let p = plain(Path::new(&path));
                    nonlinear_wire::SharedPath {
                        here: a.real.hold(&p),
                        there: b.real.hold(&p),
                        path,
                    }
                })
                .collect();
            result.push(nonlinear_wire::SharedWork {
                issue: other.name.clone(),
                repo,
                files,
                waiting_for,
            });
        }
    }
    Ok(result)
}

pub(crate) fn overlaps(
    conn: &Connection,
    issue: &Found,
    actor: crate::Actor,
) -> Result<Vec<Overlap>, CoreError> {
    let all = at_work(conn, &[issue.id])?;
    let Some(mine) = all.iter().find(|i| i.issue == issue.id) else {
        return Ok(Vec::new());
    };
    let mut found = Vec::new();
    for other in all.iter().filter(|o| o.active && o.issue != mine.issue) {
        if other.team != mine.team && !crate::access::can_see_team(conn, actor, other.team)? {
            continue;
        }
        let mut files = Vec::new();
        let mut real = false;
        for (a, b) in mine.pairs(other) {
            files.extend(a.all.shared_with(&b.all));
            real |= a.real.meets(&b.all) || b.real.meets(&a.all);
        }
        if !files.is_empty() {
            files.sort();
            files.dedup();
            found.push(Overlap {
                issue: other.name.clone(),
                files,
                real,
                outside: real || other.outside || mine.outside,
            });
        }
    }
    Ok(found)
}

/// The component order used by Touched puts descendants next to their
/// parent. Walk the sorted paths once, even when all the requests changed.
/// For notices keep real paths below a broader planned folder as well.
fn shared_pairs(all: &[AtWork], real_only: bool) -> HashSet<(usize, usize)> {
    let mut by_path = Vec::new();
    for (i, issue) in all.iter().enumerate() {
        for group in &issue.paths {
            let scope = issue.scope(group);
            let all_real = Rc::ptr_eq(&group.all, &group.real);
            for path in &group.all.topmost {
                by_path.push((scope, path.as_path(), i, all_real));
            }
            if real_only && !all_real {
                for path in &group.real.topmost {
                    by_path.push((scope, path.as_path(), i, true));
                }
            }
        }
    }
    by_path.sort_unstable();
    let mut shared = HashSet::new();
    let mut above = Vec::new();
    for (scope, path, i, real) in by_path {
        while above
            .last()
            .is_some_and(|&(other, parent, _, _): &(_, &Path, usize, bool)| {
                other != scope || !path.starts_with(parent)
            })
        {
            above.pop();
        }
        for &(_, _, j, other_real) in &above {
            if i != j && (!real_only || real || other_real) {
                shared.insert((i, j));
                shared.insert((j, i));
            }
        }
        above.push((scope, path, i, real));
    }
    shared
}

pub(crate) fn same_files_now(
    conn: &Connection,
    crew: Option<i64>,
) -> Result<HashMap<i64, Vec<String>>, CoreError> {
    let mut all = at_work(conn, &[])?;
    if let Some(id) = crew {
        // A common repository is not permission to name the other team's issues.
        let mut visible = HashMap::new();
        for issue in &all {
            if let std::collections::hash_map::Entry::Vacant(entry) = visible.entry(issue.team) {
                entry.insert(crate::access::can_see_team(
                    conn,
                    crate::Actor::Crew(id),
                    issue.team,
                )?);
            }
        }
        all.retain(|issue| visible[&issue.team]);
    }
    let shared = shared_pairs(&all, false);
    let mut result = HashMap::new();
    for (i, one) in all.iter().enumerate() {
        let others = all
            .iter()
            .enumerate()
            .filter(|(j, _)| shared.contains(&(i, *j)))
            .map(|(_, o)| o.name.clone())
            .collect();
        result.insert(one.issue, others);
    }
    Ok(result)
}

pub(crate) fn with_the_same_files(
    conn: &Connection,
    issues: &[i64],
) -> Result<Vec<i64>, CoreError> {
    if issues.is_empty() {
        return Ok(Vec::new());
    }
    let all = at_work(conn, issues)?;
    Ok(all
        .iter()
        .filter(|one| {
            one.active
                && all
                    .iter()
                    .any(|mine| issues.contains(&mine.issue) && mine.meets(one))
        })
        .map(|one| one.issue)
        .collect())
}

/// Only a newly shared GitHub path needs an extra notice. A claim already
/// returns the overlap to its caller, so it only wakes the other side.
pub(crate) fn warn(conn: &Connection, changed: &[i64], also_mine: bool) -> Result<(), CoreError> {
    if changed.is_empty() || !conn.prepare_cached(
        "SELECT 1 FROM pull_requests WHERE state IN ('open','draft') AND changed_files IS NOT NULL AND counts_here
            AND EXISTS(SELECT 1 FROM claims WHERE ended_at IS NULL AND kind='work')")?.exists([])? {
        return Ok(());
    }
    let all = at_work(conn, &[])?;
    let mut affected = HashSet::new();
    let changed: HashSet<_> = changed.iter().copied().collect();
    for (i, j) in shared_pairs(&all, true) {
        if changed.contains(&all[i].issue) {
            affected.insert(all[j].issue);
            if also_mine {
                affected.insert(all[i].issue);
            }
        }
    }
    if !affected.is_empty() {
        conn.execute(
            "UPDATE claims SET overlap_pending=(SELECT max(id) FROM events)
            WHERE ended_at IS NULL AND kind='work' AND issue_id IN (SELECT value FROM json_each(?1))
              AND NOT EXISTS(SELECT 1 FROM events WHERE id=claims.overlap_pending AND issue_id=claims.issue_id
                AND kind IN ('issue.wait_pull','issue.release_pull'))",
            [serde_json::to_string(&affected)?],
        )?;
    }
    Ok(())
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
    fn of(paths: &[String]) -> Touched {
        let mut all: Vec<PathBuf> = paths
            .iter()
            .map(|path| plain(Path::new(path)))
            .filter(|path| {
                !matches!(
                    path.file_name().and_then(|name| name.to_str()),
                    Some("Cargo.lock" | "package-lock.json")
                )
            })
            .collect();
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
