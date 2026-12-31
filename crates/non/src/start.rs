//! Claim first. A failed Git command never releases a claim or replaces a branch.

use std::io::ErrorKind;
use std::path::PathBuf;

use nonlinear_wire::{
    ClaimReply, IssueView, Op, RepoView, quoted_from, repository_at, work_branch, work_folder,
};
use serde_json::json;

use crate::args::Command;
use crate::commands::Ready;
use crate::ending::{Done, Failed};
use crate::git::Git;
use crate::words::claimed;

pub(crate) fn start(ready: &mut Ready, command: &Command, id: &str) -> Result<Done, Failed> {
    let git = Git::here(&ready.place)?;
    let repo: RepoView = ready.before(
        command,
        Op::Repo {
            name: git.repo.clone(),
        },
    )?;
    let issue: IssueView = ready.before(command, Op::View { id: id.to_owned() })?;
    check_team(&repo, &issue.team)?;
    let branch = work_branch(
        &issue.id,
        &issue.branch_name,
        repo.private,
        repo.public_title,
    );
    if branch == repo.default_branch
        || branch.contains('/')
        || branch.starts_with('-')
        || branch.is_empty()
    {
        return Err(Failed::new(
            "The suggested branch can’t be used for this issue. Check the default branch and issue title.",
        ));
    }
    let id = issue.id;
    let claim: ClaimReply = ready.before(
        command,
        Op::Claim {
            id: id.clone(),
            anyway: false,
            with: Vec::new(),
        },
    )?;
    let first = claimed(&ready.show, &id, &claim);
    if claim.kind != "work" {
        return Err(Failed::new(format!(
            "{first}\nThis is a review claim. No worktree was created."
        )));
    }
    // Titles and privacy settings can change while a claim is open. Never
    // split that work between two folders, even if the first one went missing.
    let expected = claim.worktree.as_ref().map(|place| place.folder.as_str());
    let branch = claim
        .worktree
        .as_ref()
        .map_or(branch, |place| place.branch.clone());
    let tree = make(&git, &branch, &repo.default_branch, expected).map_err(|mut failed| {
        failed.message = format!("{}\nYour claim on {id} stays open.", failed.message);
        failed
    })?;
    let folder = tree.folder;
    let where_now = quoted_from(&folder.to_string_lossy(), true);
    let op = Op::Started {
        id: id.clone(),
        repo: git.repo,
        branch: branch.clone(),
        folder: folder.clone(),
        made: tree.made,
        on: None,
    };
    let mut done = ready.change(command, op, |_, (): ()| {
        let offline = if tree.offline { " Git couldn’t fetch the latest changes, so this uses the local copy." } else { "" };
        format!("{first}\nContinue in this worktree.{offline}\n{where_now}")
    }).map_err(|mut failed| {
        failed.message = format!("The worktree is here. Nonlinear couldn’t confirm the folder for {id}.\n{where_now}\n{}", failed.message);
        failed
    })?;
    done.ok = json!({"id": id, "folder": folder, "branch": branch, "made": tree.made, "offline": tree.offline, "claim": claim});
    Ok(done)
}

pub(crate) fn check_team(repo: &RepoView, team: &str) -> Result<(), Failed> {
    if !repo
        .teams
        .iter()
        .any(|prefix| prefix.eq_ignore_ascii_case(team))
    {
        return Err(Failed::new(
            "This repository isn’t linked to the issue’s team. Go to the right repository and try again.",
        ));
    }
    Ok(())
}

struct Tree {
    folder: PathBuf,
    made: bool,
    offline: bool,
}

fn make(git: &Git, branch: &str, default: &str, expected: Option<&str>) -> Result<Tree, Failed> {
    if let Some(tree) = git
        .worktrees()?
        .into_iter()
        .find(|tree| tree.branch.as_deref() == Some(branch))
    {
        if tree.folder == git.main
            || branch == default
            || expected.is_some_and(|path| tree.folder != std::path::Path::new(path))
            || tree.missing
            || repository_at(&tree.folder) != Some(git.main.join(".git"))
        {
            return Err(Failed::new(
                "Git already has this branch in a folder it can’t reuse. Check `git worktree list`.",
            ));
        }
        return Ok(Tree {
            folder: tree.folder,
            made: false,
            offline: false,
        });
    }
    if expected.is_some() {
        return Err(Failed::new(
            "The worktree on your claim has moved or changed branches. Check the folder on the issue before starting again.",
        ));
    }
    let folder = work_folder(&git.main, branch, git.ignores_worktrees()?);
    // Git also accepts an existing empty folder. Everything already here stays as it is.
    let free = folder
        .symlink_metadata()
        .is_err_and(|e| e.kind() == ErrorKind::NotFound);
    let parent_ok = folder
        .parent()
        .is_some_and(|parent| match parent.symlink_metadata() {
            Ok(meta) => meta.is_dir(),
            Err(error) => error.kind() == ErrorKind::NotFound,
        });
    if !free || !parent_ok {
        return Err(Failed::new(format!(
            "The worktree folder isn’t free. Everything there stays as it is.\n{}",
            quoted_from(&folder.to_string_lossy(), true)
        )));
    }

    let mut made = false;
    let mut offline = false;
    let remote = |name: &str| format!("refs/remotes/origin/{name}");
    let from = if git.has(&format!("refs/heads/{branch}"))? {
        None
    } else {
        let fetched = git.fetch(branch)?;
        if git.has(&remote(branch))? {
            offline = !fetched;
            Some(remote(branch))
        } else {
            offline = !git.fetch(default)?;
            made = true;
            Some(if git.has(&remote(default))? {
                remote(default)
            } else {
                format!("refs/heads/{default}")
            })
        }
    };
    git.add(&folder, branch, from.as_deref())?;
    Ok(Tree {
        folder,
        made,
        offline,
    })
}
