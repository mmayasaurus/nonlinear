//! Publish commits already made by the agent. No description, comments or
//! attachments from the issue go into the pull request.

use nonlinear_wire::{IssueView, Op, RepoView, pull_ids_in, quoted_from};
use serde_json::json;

use crate::args::Command;
use crate::commands::{Ready, found};
use crate::ending::{Done, Failed};
use crate::git::Git;
use crate::github::GitHub;
use crate::start::check_team;

pub(crate) fn open(ready: Option<&mut Ready>, command: &Command) -> Result<Done, Failed> {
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
    let (known, view, notice) = if let Some(ready) = ready {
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
        (Some(repo), Some(issue), reply.notice)
    } else {
        (None, None, None)
    };
    let gh = GitHub::new(&git.repo)?;
    let current = gh.repository(known.as_ref().map(|repo| repo.github_id))?;
    if branch == current.default_branch {
        return Err(Failed::new(
            "This is the default branch. Go to the issue’s worktree before pushing.",
        ));
    }
    let public_title = known.as_ref().is_some_and(|repo| repo.public_title);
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
        (None, None) => Some(
            view.as_ref()
                .map_or(id.as_str(), |issue| issue.title.as_str()),
        ),
        (given, _) => given,
    };
    let body = description(
        &id,
        *part,
        text.as_deref(),
        known.as_ref().map(|repo| repo.board_word.as_str()),
    );
    let uncommitted = git.uncommitted()?;
    git.push(&branch, &commit)?;
    if old.is_none() || title.is_some() || text.is_some() {
        crate::github::between_writes();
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
    if known.is_none() {
        line.push_str("\nNonlinear wasn’t running. The issue ID came from the branch name.");
    }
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

fn description(id: &str, part: bool, text: Option<&str>, board: Option<&str>) -> String {
    let link = if part { "Part of" } else { "Fixes" };
    let mut body = format!("{link} {id}");
    if let Some(word) = board {
        body.push_str(&format!("\n\n<!-- nonlinear:{word} -->"));
    }
    if let Some(words) = text {
        body.push_str("\n\n");
        body.push_str(words);
    }
    body
}
