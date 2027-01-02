//! Publish commits already made by the agent. No description, comments or
//! attachments from the issue go into the pull request.

use nonlinear_wire::{
    IssueView, Op, RepoView, ReviewState, ReviewTarget, pull_ids_in, quoted_from,
};
use serde_json::json;

use crate::args::Command;
use crate::commands::{Ready, found};
use crate::ending::{Done, Failed};
use crate::git::Git;
use crate::github::GitHub;
use crate::start::check_team;

pub(crate) fn open(ready: &mut Ready, command: &Command) -> Result<Done, Failed> {
    let Command::Pr {
        draft,
        part,
        title,
        text,
    } = command
    else {
        return Err(Failed::new("Use `non pr` to open a pull request."));
    };
    let git = Git::here(&crate::place::here()?)?;
    let branch = git.branch()?;
    let Some((0, issue)) = pull_ids_in(&branch).next() else {
        return Err(Failed::new(
            "Use a branch that starts with the issue ID. Run `non start ID` to make its worktree.",
        ));
    };
    let id = issue.id();
    let commit = git.commit()?;
    let (known, view, notice) = {
        let repo: RepoView = ready.before(
            command,
            Op::Repo {
                name: git.repo.clone(),
            },
        )?;
        check_team(&repo, &issue.prefix)?;
        let reply = ready.call(command, Op::View { id: id.clone() })?;
        let issue: IssueView = found(&reply.ok, reply.notice.as_ref())?;
        if issue.id != id {
            return Err(Failed::new(
                "The issue has moved. Check its new ID before publishing this branch.",
            ));
        }
        (repo, issue, reply.notice)
    };
    let page = crate::review::page(ready, command, &id)?;
    let target = ReviewTarget {
        base: if page.required > 0 || page.state == ReviewState::Bypassed {
            Some(git.review_base(&known.default_branch, &commit)?)
        } else {
            None
        },
        repo: git.repo.clone(),
        branch: branch.clone(),
        commit: commit.clone(),
    };
    let allowed = permission(ready, command, &id, &target, Some((&git, page)))?;
    let gh = GitHub::new(&git.repo)?;
    let current = gh.repository(Some(known.github_id))?;
    if allowed.is_some() && current.default_branch != known.default_branch {
        return Err(Failed::new(
            "The default branch changed. Refresh GitHub in Nonlinear and request a new review.",
        ));
    }
    if branch == current.default_branch {
        return Err(Failed::new(
            "This is the default branch. Go to the issue’s worktree before pushing.",
        ));
    }
    let public_title = known.public_title;
    if !current.private && !public_title && !branch.eq_ignore_ascii_case(&id) {
        return Err(Failed::new(
            "This repository is public. Use only the issue ID for the branch name so the title stays private.",
        ));
    }
    let old = gh.open_pull(&branch, &current.default_branch)?;
    if old.is_some() && *part && text.is_none() {
        return Err(Failed::new(
            "This pull request already has a description. Choose “Part of” on the issue or pass the whole description with --text.",
        ));
    }
    let title = match (title.as_deref(), old) {
        (Some(value), _) if value.trim().is_empty() => {
            return Err(Failed::new("Enter a title for the pull request."));
        }
        (None, None) if !current.private && !public_title => {
            return Err(Failed::new(
                "This repository is public. Give the pull request a public title with --title. Nothing was pushed.",
            ));
        }
        (None, None) => Some(view.title.as_str()),
        (given, _) => given,
    };
    let mut body = description(&id, *part, text.as_deref(), &known.board_word);
    if allowed.is_some_and(|(_, bypass)| bypass) {
        if old.is_some() && text.is_none() {
            return Err(Failed::new(
                "This commit needs a note about the skipped review. Pass the full existing description with --text to keep it.",
            ));
        }
        body.push_str(&format!(
            "\n\nThe owner skipped the remaining reviews for commit {commit}."
        ));
    }
    let uncommitted = git.uncommitted()?;
    if allowed != permission(ready, command, &id, &target, None)? {
        return Err(Failed::new(
            "The review changed. Check the issue before pushing.",
        ));
    }
    if let Some(base) = &target.base {
        let tip = gh.review_tip(known.github_id, &base.branch)?;
        if let Some(found) = git.merge_base_if_here(&tip, &commit)? {
            check_review_base(base, &found)?;
        }
    }
    git.push(&branch, &commit)?;
    if old.is_none() || title.is_some() || text.is_some() {
        crate::github::between_writes();
    }
    if allowed
        != permission(ready, command, &id, &target, None).map_err(|mut error| {
            error.message = format!("The branch was pushed. {}", error.message);
            error
        })?
        || (allowed.is_some() && (git.branch()? != branch || git.commit()? != commit))
    {
        return Err(Failed::new(
            "The branch was pushed. The review, branch or commit changed. Check the issue before opening or updating the pull request.",
        ));
    }
    if let Some(base) = &target.base {
        gh.review_tip(known.github_id, &base.branch)
            .and_then(|tip| gh.merge_base(&tip, &commit))
            .and_then(|found| check_review_base(base, &found))
            .map_err(|mut error| {
                error.message = format!("The branch was pushed. {}", error.message);
                error
            })?;
    }
    let published = match old {
        Some(number) if title.is_some() || text.is_some() => gh
            .edit(number, title, text.as_ref().map(|_| body.as_str()))
            .map(|()| number),
        Some(number) => Ok(number),
        None => gh.create(
            &branch,
            &current.default_branch,
            *draft,
            title.unwrap_or(&id),
            &body,
        ),
    };
    let number = published.map_err(|mut error| {
        error.message = format!("The branch was pushed. {}", error.message);
        error
    })?;
    let repo = &current.full_name;
    let url = nonlinear_wire::pull_url(repo, number);
    let action = if old.is_some() { "Updated" } else { "Opened" };
    let mut line = format!("{action} pull request {number}.\n{url}");
    if !uncommitted.is_empty() {
        line.push_str("\nThese uncommitted changes stayed here.\n");
        line.push_str(&quoted_from(&uncommitted.join("\n"), true));
    }
    Ok(Done {
        ok: json!({ "number": number, "url": url, "opened": old.is_none(), "uncommitted": uncommitted }),
        text: line,
        notice,
        more: None,
        held: None,
    })
}

fn check_review_base(base: &nonlinear_wire::ReviewBase, found: &str) -> Result<(), Failed> {
    if found != base.commit {
        return Err(Failed::new(
            "The base commit used for this review differs from the one on GitHub. Run git fetch origin, request a new review, then try again.",
        ));
    }
    Ok(())
}

fn description(id: &str, part: bool, text: Option<&str>, board: &str) -> String {
    let link = if part { "Part of" } else { "Fixes" };
    let mut body = format!("{link} {id}");
    body.push_str(&format!("\n\n<!-- nonlinear:{board} -->"));
    if let Some(words) = text {
        body.push_str("\n\n");
        body.push_str(words);
    }
    body
}

/// Only the first check can ask for work. A retry after a push always
/// comes back through the same checks, including the owner’s exception.
fn permission(
    ready: &mut Ready,
    command: &Command,
    id: &str,
    target: &ReviewTarget,
    ask: Option<(&Git, nonlinear_wire::ReviewPage)>,
) -> Result<Option<(i64, bool)>, Failed> {
    let (git, page) = match ask {
        Some((git, page)) => (Some(git), page),
        None => (None, crate::review::page(ready, command, id)?),
    };
    let same = page.target.as_ref() == Some(target);
    if same && matches!(page.state, ReviewState::Passed | ReviewState::Bypassed) {
        return Ok(Some((page.revision, page.state == ReviewState::Bypassed)));
    }
    if page.required == 0 {
        return Ok(None);
    }
    if let Some(git) = git
        && (!same || page.state == ReviewState::Waiting)
    {
        let change = crate::review::request(git, target.clone(), &page)?;
        let _: Vec<i64> = ready.before(
            command,
            Op::Review {
                id: id.into(),
                change,
            },
        )?;
    }
    Err(Failed::new(format!(
        "This commit still needs review. Read the next step with non review {id}. Only the owner can skip the remaining reviews."
    )))
}
