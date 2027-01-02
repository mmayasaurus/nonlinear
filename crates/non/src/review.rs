//! The command running in the writer’s worktree reads Git. A reviewer
//! needs neither a worktree nor permission to run anything in one.
use crate::args::Command;
use crate::commands::Ready;
use crate::ending::{Done, Failed};
use crate::git::Git;
use nonlinear_wire::{
    Op, RepoView, ReviewAction, ReviewPage, ReviewState, ReviewTarget, quoted_from,
};

pub(crate) fn page(ready: &mut Ready, command: &Command, id: &str) -> Result<ReviewPage, Failed> {
    ready.before(command, Op::Reviews { id: id.into() })
}

pub(crate) fn request(
    git: &Git,
    target: ReviewTarget,
    page: &ReviewPage,
) -> Result<ReviewAction, Failed> {
    let previous = page.target.as_ref().filter(|old| {
        old.branch == target.branch
            && old.repo == target.repo
            && old.base == target.base
            && old.commit != target.commit
            && page.state == ReviewState::Passed
    });
    let base = target
        .base
        .as_ref()
        .ok_or_else(|| Failed::new("Check the default branch and request the review again."))?;
    let patch = git.review_patch(&base.commit, &target.commit, false)?;
    if let Some(old) = previous
        && let Ok(difference) = git.review_patch(&old.commit, &target.commit, true)
    {
        return Ok(ReviewAction::Since {
            revision: page.revision,
            target,
            patch,
            difference,
        });
    }
    Ok(ReviewAction::Request { target, patch })
}

pub(crate) fn status(page: ReviewPage) -> String {
    if page.required == 0 && page.state != ReviewState::Bypassed {
        return "Reviews are off for this issue.".into();
    }
    let state = match page.state {
        ReviewState::Waiting => {
            "Waiting for a reviewer. Check Team settings > Reviews or ask again with --request."
        }
        ReviewState::Reading => "The reviewer is reading the change.",
        ReviewState::Mending => "The writer is answering findings.",
        ReviewState::Checking => "The reviewer is checking the answers.",
        ReviewState::Open => "Findings are still open. Ask the owner to look at the issue.",
        ReviewState::Passed => "The review passed.",
        ReviewState::Bypassed => "The owner skipped the remaining reviews.",
    };
    let mut lines = Vec::new();
    if page.nothing_shown {
        lines.push(nonlinear_wire::NOTHING_SHOWN.trim_end().to_owned());
    }
    let count = page.protected.len();
    if count > 0 {
        let what = if count == 1 {
            "protected file isn’t"
        } else {
            "protected files aren’t"
        };
        lines.push(format!("{count} {what} shown."));
        for name in page.protected {
            lines.push(quoted_from(&name, true));
        }
    }
    let count = page.unreadable.len();
    if count != 0 {
        let files = if count == 1 { "file" } else { "files" };
        lines.push(format!("Reviewers couldn’t read {count} binary {files}."));
        for name in page.unreadable {
            lines.push(quoted_from(&name, true));
        }
    }
    if let Some(task) = page.task {
        lines.push(task);
        return lines.join("\n");
    }
    lines.insert(0, state.to_owned());
    if let Some(target) = page.target {
        lines.push(format!("Commit {}", target.commit));
    }
    for skipped in page.skipped {
        lines.push(quoted_from(&skipped, true));
    }
    if !page.next.is_empty() {
        let next: Vec<_> = page
            .next
            .iter()
            .map(|one| match &one.effort {
                Some(effort) => format!("{} (effort: {effort})", one.name),
                None => one.name.clone(),
            })
            .collect();
        lines.push(quoted_from(&format!("Next: {}", next.join(", ")), true));
    }
    for round in page.rounds {
        lines.push(quoted_from(
            &format!(
                "Round {} by {}{} at {}",
                round.number,
                round.by,
                round
                    .effort
                    .as_ref()
                    .map(|effort| format!(" (effort: {effort})"))
                    .unwrap_or_default(),
                round.target.commit
            ),
            true,
        ));
        for (i, one) in round.findings.iter().enumerate() {
            use nonlinear_wire::{ReviewVerdict, ReviewWeight};
            let verdict = match round.verdicts.get(i) {
                Some(ReviewVerdict::Mended) => "Fixed".into(),
                Some(ReviewVerdict::StillThere) => "Still open".into(),
                Some(ReviewVerdict::DoesntApply(why)) => format!("Doesn’t apply · {why}"),
                None => "Not answered yet".into(),
            };
            let weight = match one.weight {
                ReviewWeight::Must => "Must fix",
                ReviewWeight::Should => "Should fix",
                ReviewWeight::Think => "For consideration",
            };
            let mut finding = vec![weight, &one.what, &one.why];
            finding.extend(one.place.as_deref());
            finding.extend(one.example.as_deref());
            finding.extend(round.answers.get(i).map(String::as_str));
            finding.push(&verdict);
            lines.push(quoted_from(&finding.join(" · "), true));
        }
    }
    lines.join("\n")
}

/// Only the writer’s terminal can supply a revision of the change.
/// The file names neither a repository nor a commit to read.
#[derive(serde::Deserialize)]
#[serde(deny_unknown_fields)]
struct Explanation {
    answer: Responses,
}

#[derive(serde::Deserialize)]
#[serde(deny_unknown_fields)]
struct Responses {
    revision: i64,
    each: Vec<String>,
}

fn explain(
    ready: &mut Ready,
    command: &Command,
    id: &str,
    answer: Responses,
) -> Result<ReviewAction, Failed> {
    if ready.show.by_a_tool {
        return Err(Failed::new(format!(
            "Send the writer’s answers from the worktree so Git can check the commit. Use non review {id} --file answer.json."
        )));
    }
    let page = page(ready, command, id)?;
    let git = Git::here(&ready.place)?;
    let branch = git.branch()?;
    let commit = git.commit()?;
    let old = page
        .target
        .filter(|old| {
            old.repo == git.repo
                && old.branch == branch
                && page.revision == answer.revision
                && page.state == ReviewState::Mending
        })
        .ok_or_else(|| Failed::new("Check the review and the branch before answering."))?;
    let mut target = old;
    let base = target.base.as_mut().ok_or_else(|| {
        Failed::new(
            "No base commit was recorded for this review. Request a new review from the worktree.",
        )
    })?;
    let (patch, difference) = if target.commit == commit {
        (String::new(), String::new())
    } else {
        *base = git.review_base(&base.branch, &commit)?;
        let patch = git.review_patch(&base.commit, &commit, false)?;
        let difference = git.review_patch(&target.commit, &commit, true)?;
        target.commit = commit;
        (patch, difference)
    };
    Ok(ReviewAction::Answer {
        revision: answer.revision,
        target,
        patch,
        difference,
        each: answer.each,
    })
}

pub(crate) fn run(ready: &mut Ready, command: &Command) -> Result<Done, Failed> {
    let Command::Review {
        id,
        request: ask,
        answer,
        stop,
        ..
    } = command
    else {
        return Err(Failed::new("Use non review with an issue ID."));
    };
    let change = if *ask {
        let git = Git::here(&ready.place)?;
        let repo: RepoView = ready.before(
            command,
            Op::Repo {
                name: git.repo.clone(),
            },
        )?;
        let commit = git.commit()?;
        let target = ReviewTarget {
            base: Some(git.review_base(&repo.default_branch, &commit)?),
            repo: git.repo.clone(),
            branch: git.branch()?,
            commit,
        };
        request(&git, target, &page(ready, command, id)?)?
    } else if *stop {
        ReviewAction::Stop {
            revision: page(ready, command, id)?.revision,
        }
    } else if let Some(words) = answer {
        let bad = || {
            Failed::new(
                "Your answer wasn’t saved. Check that the JSON matches the format shown by non review for this issue.",
            )
        };
        if let Ok(explanation) = serde_json::from_str::<Explanation>(words) {
            explain(ready, command, id, explanation.answer)?
        } else {
            match serde_json::from_str(words).map_err(|_| bad())? {
                action @ (ReviewAction::HandIn { .. } | ReviewAction::Judge { .. }) => action,
                _ => return Err(bad()),
            }
        }
    } else {
        let tool = ready.show.by_a_tool;
        return ready.look(
            command,
            Op::Reviews { id: id.clone() },
            |_, page: ReviewPage| {
                let how = if page.task.is_none() {
                    String::new()
                } else if tool {
                    "\nFor review findings or verdicts, set answer to the JSON text in the review tool. Send the writer’s answers from the worktree with non review.".into()
                } else {
                    format!("\nSend the JSON with non review {id} --file answer.json")
                };
                format!("{}{how}", status(page))
            },
        );
    };
    ready.change(
        command,
        Op::Review {
            id: id.clone(),
            change,
        },
        |_, _: Vec<i64>| format!("Read the latest review with non review {id}."),
    )
}
