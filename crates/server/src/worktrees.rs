//! Only the owner's registered main copies are searched. Git supplies the list
//! of linked worktrees. Each one must also point back to that same repository.
mod judge;

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Instant;

use crate::door::blocking;
use nonlinear_core::code::{CodeRoot, Fenced};
use nonlinear_core::{WorkClone, WorkPull};
use nonlinear_wire::{
    Stay, Worktree, WorktreeEntry, WorktreeVerdict, github_origin, repository_at, work_folder,
    worktree_entries,
};

use crate::git::{By, Git, Inspect};
use crate::refusal::Refusal;
use crate::{App, Watching};

pub use judge::judge;

const UNKNOWN: &str =
    "Couldn’t check this folder. Make sure it’s still there and Git 2.36 or later can open it.";
const CHANGED: &str = "Something changed during the check. Check this folder again.";

fn git_at<'a>(how: &'a Watching, folder: &'a Path) -> Git<'a> {
    Git {
        program: &how.git,
        patience: how.patience,
        worktree: folder,
    }
}

fn root(how: &Watching, path: &Path) -> Option<Fenced> {
    CodeRoot::for_worktree(path.into())
        .open(how.user.as_deref())
        .ok()
}

fn usable(git: &Git<'_>, until: Instant) -> Option<()> {
    if !git.can_start() {
        return None;
    }
    let version = git.inspect(Inspect::Version, until)?;
    let mut parts = str::from_utf8(&version)
        .ok()?
        .strip_prefix("git version ")?
        .split('.');
    let major: u32 = parts.next()?.parse().ok()?;
    let minor: u32 = parts.next()?.parse().ok()?;
    ((major, minor) >= (2, 36)).then_some(())
}

fn same_origin(git: &Git<'_>, repo: &str, until: Instant) -> bool {
    git.inspect(Inspect::Origin, until)
        .as_deref()
        .and_then(|url| github_origin(str::from_utf8(url).ok()?))
        .is_some_and(|name| name.eq_ignore_ascii_case(repo))
}

pub(crate) fn main_copy(how: &Watching, folder: &Path, repo: &str) -> Result<PathBuf, Refusal> {
    let git = git_at(how, folder);
    let until = Instant::now() + how.patience;
    let main = root(how, folder).ok_or_else(|| Refusal::invalid(UNKNOWN))?;
    if repository_at(folder).as_ref() != Some(&folder.join(".git")) {
        return Err(Refusal::invalid(
            "Choose the main copy of this repository. This folder is a linked worktree.",
        ));
    }
    usable(&git, until).ok_or_else(|| Refusal::invalid(UNKNOWN))?;
    if !same_origin(&git, repo, until) {
        return Err(Refusal::invalid(
            "The origin of this folder doesn’t match the repository you chose. Check the address in Git.",
        ));
    }
    main.check().map_err(|_| Refusal::invalid(CHANGED))?;
    Ok(folder.into())
}

pub(crate) fn confirm_worktree(
    how: &Watching,
    folder: &Path,
    repo: &str,
    branch: &str,
) -> Result<(), Refusal> {
    let git = git_at(how, folder);
    let until = Instant::now() + how.patience;
    let here = root(how, folder).ok_or_else(|| Refusal::invalid(UNKNOWN))?;
    usable(&git, until).ok_or_else(|| Refusal::invalid(UNKNOWN))?;
    let listed = entries(&git, until).ok_or_else(|| Refusal::invalid(UNKNOWN))?;
    if !same_origin(&git, repo, until)
        || !listed.iter().skip(1).any(|entry| {
            entry.folder == folder && entry.branch.as_deref() == Some(branch) && !entry.missing
        })
        || repository_at(folder) != listed.first().map(|main| main.folder.join(".git"))
    {
        return Err(Refusal::invalid(
            "This worktree doesn’t have the expected repository and branch. Check both in Git.",
        ));
    }
    here.check().map_err(|_| Refusal::invalid(CHANGED))
}

pub(crate) fn where_to_start(
    how: &Watching,
    main: &Path,
    branch: &str,
) -> Result<PathBuf, Refusal> {
    let git = git_at(how, main);
    let until = Instant::now() + how.patience;
    let missing = || Refusal::invalid(UNKNOWN);
    root(how, main).ok_or_else(missing)?;
    usable(&git, until).ok_or_else(missing)?;
    let listed = entries(&git, until).ok_or_else(missing)?;
    if listed.first().is_none_or(|tree| tree.folder != main) {
        return Err(missing());
    }
    if let Some(tree) = listed
        .iter()
        .find(|tree| tree.branch.as_deref() == Some(branch))
    {
        if tree.folder == main
            || tree.missing
            || repository_at(&tree.folder) != Some(main.join(".git"))
        {
            return Err(missing());
        }
        return Ok(tree.folder.clone());
    }
    let name = PathBuf::from(".worktrees");
    let ignored = git
        .ignored(By::RulesAndIndex, &[], &BTreeSet::from([name.clone()]))
        .map_err(|_| missing())?;
    Ok(work_folder(main, branch, ignored.folders.contains(&name)))
}

fn entries(git: &Git<'_>, until: Instant) -> Option<Vec<WorktreeEntry>> {
    worktree_entries(&git.inspect(Inspect::Worktrees, until)?)
}

/// The usual look includes every open request but only recent merges.
/// Check older ones only for branches actually checked out in this copy.
fn earlier(how: &Watching, copy: &WorkClone, recent: &[WorkPull]) -> Vec<WorkPull> {
    let needed = |pull: &&WorkPull| !pull.open && !recent.iter().any(|p| p.branch == pull.branch);
    let mut old = copy.pulls.iter().filter(needed).peekable();
    if old.peek().is_none() || main_copy(how, &copy.folder, &copy.repo).is_err() {
        return Vec::new();
    }
    let git = git_at(how, &copy.folder);
    let Some(list) = entries(&git, Instant::now() + how.patience) else {
        return Vec::new();
    };
    let mut names: BTreeSet<_> = list
        .into_iter()
        .skip(1)
        .filter_map(|entry| entry.branch)
        .collect();
    // The database supplies the newest merge for each branch first.
    old.filter(|p| names.remove(&p.branch)).cloned().collect()
}

/// Neither the database nor a turn at it is held while Git or the disk answers.
pub(crate) async fn list(app: Arc<App>) -> Result<Vec<Worktree>, Refusal> {
    let copies = |app: Arc<App>| {
        blocking(move || {
            app.in_place()?;
            let mut copies = app.store.work_clones()?;
            // A command of the owner's runs in there as an agent does.
            if let Some(window) = &app.settings.window {
                let runs = window.runs.places();
                copies
                    .iter_mut()
                    .for_each(|copy| copy.busy.extend(runs.iter().cloned()));
            }
            Ok::<_, Refusal>(copies)
        })
    };
    let copies_before = copies(Arc::clone(&app)).await??;
    let mut all = Vec::new();
    for copy in &copies_before {
        let now = app.store.now();
        let pass = app.github.work_for(copy, now);
        let mut with_unlinked = copy.clone();
        let mut uncertain = BTreeSet::new();
        if let Some((pass, until)) = &pass {
            // Only this pass can vouch for a merge. The database supplies
            // issue links, never proof that an old branch is safe to discard.
            let issues: std::collections::HashMap<_, _> = copy
                .pulls
                .iter()
                .filter_map(|p| Some((p.url.as_str(), p.issue.as_ref()?)))
                .collect();
            let disk = Arc::clone(&app);
            let saved = copy.clone();
            let latest = Arc::clone(pass);
            let old =
                blocking(move || earlier(&disk.settings.watching, &saved, &latest.pulls)).await?;
            with_unlinked.pulls.clone_from(&pass.pulls);
            for mut pull in old {
                if app.store.now() <= *until
                    && let Some(result) = app
                        .github
                        .still_merged(&app, copy, &pull, &pass.default_branch)
                        .await
                {
                    // REST has no parents. Only the actual commit can
                    // confirm a one-parent squash from an older request.
                    let disk = Arc::clone(&app);
                    let folder = copy.folder.clone();
                    pull.squash = blocking(move || {
                        let how = &disk.settings.watching;
                        let git = git_at(how, &folder);
                        let data =
                            git.inspect(Inspect::Commit(&result), Instant::now() + how.patience)?;
                        let parents = data
                            .split(|b| *b == b'\n')
                            .take_while(|line| !line.is_empty())
                            .filter(|line| line.starts_with(b"parent "))
                            .count();
                        (parents == 1).then_some(result)
                    })
                    .await?;
                    pull.in_default.clone_from(&pass.default_tip);
                    with_unlinked.pulls.push(pull);
                } else {
                    uncertain.insert(pull.branch);
                }
            }
            for pull in &mut with_unlinked.pulls {
                pull.issue = issues.get(pull.url.as_str()).copied().cloned();
            }
        }
        let disk = Arc::clone(&app);
        let fresh = pass.is_some();
        let mut rows =
            blocking(move || judge(&disk.settings.watching, &with_unlinked, fresh, now)).await?;
        for row in &mut rows {
            if row
                .branch
                .as_ref()
                .is_some_and(|name| uncertain.contains(name))
                && let WorktreeVerdict::Stays(reasons) = &mut row.verdict
            {
                for reason in reasons {
                    if *reason == Stay::NotMerged {
                        *reason = Stay::CantTell(
                            "GitHub couldn’t confirm the earlier merge. Choose Refresh.".into(),
                        );
                    }
                }
            }
        }
        all.push((copy, pass, rows));
    }
    let current = copies(Arc::clone(&app)).await??;
    let mut answer = Vec::new();
    for (copy, pass, mut rows) in all {
        let same = pass
            .zip(app.github.work_for(copy, app.store.now()))
            .filter(|((then, _), (now, _))| Arc::ptr_eq(then, now));
        if let Some(((_, until), _)) = same.filter(|_| current.contains(copy)) {
            for row in &mut rows {
                if row.verdict == WorktreeVerdict::CanGo {
                    row.valid_until = Some(until);
                }
            }
        } else {
            changed(&mut rows);
        }
        answer.extend(rows);
    }
    Ok(answer)
}

fn changed(rows: &mut [Worktree]) {
    for row in rows {
        if row.verdict == WorktreeVerdict::CanGo {
            row.verdict = WorktreeVerdict::Stays(vec![Stay::CantTell(CHANGED.into())]);
            row.seal = [0; 32];
        }
    }
}

/// Only a worktree previously confirmed for this claim can supply a review.
/// Compare the entire text, including the delta seen by a returning reviewer.
pub(crate) fn verify_review(
    how: &Watching,
    source: &nonlinear_core::ReviewSource,
    target: &nonlinear_wire::ReviewTarget,
    patch: &str,
    difference: Option<&str>,
) -> Result<(), nonlinear_core::CoreError> {
    use nonlinear_core::CoreError;
    let folder = Path::new(&source.folder);
    confirm_worktree(how, folder, &target.repo, &target.branch)
        .map_err(|why| CoreError::Invalid(why.message))?;
    let git = git_at(how, folder);
    let until = Instant::now() + how.patience;
    let ask = |args: &[&str]| {
        let bytes = match args {
            ["cat-file", "blob", id] => git.blob(id, nonlinear_wire::BINARY_PREFIX as u64, until),
            _ => git.read(args, nonlinear_wire::MAX_CALL as u64, until),
        };
        bytes.ok_or("Git couldn’t read the change. Check the base branch and both commits in this worktree.")
    };
    let base = target.base.as_ref().ok_or_else(|| {
        CoreError::Invalid("Check the default branch and request a new review.".into())
    })?;
    if nonlinear_wire::review_base(&source.base, &target.commit, ask)
        .map_err(|why| CoreError::Invalid(why.into()))?
        != *base
    {
        return Err(CoreError::Invalid(
            "The merge base doesn’t match the worktree. Check the default branch and try again."
                .into(),
        ));
    }
    let read = |base: &str, previous| {
        nonlinear_wire::review_patch(base, &target.commit, previous, ask)
            .map_err(|why| CoreError::Invalid(why.into()))
    };
    let mismatch = || {
        CoreError::Invalid(
        "The change doesn’t match the commit in the issue’s worktree. Check the branch and request the review again.".into()
    )
    };
    if let Some(old) = &source.previous {
        if old == &target.commit {
            return if patch.is_empty() && difference == Some("") {
                Ok(())
            } else {
                Err(mismatch())
            };
        }
        let delta = read(old, true)?;
        if difference != Some(delta.as_str()) {
            return Err(mismatch());
        }
    }
    if read(&base.commit, false)? != patch {
        return Err(mismatch());
    }
    Ok(())
}
