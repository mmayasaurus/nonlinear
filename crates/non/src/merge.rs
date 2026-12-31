//! One request for the inspected commit. A lost reply only leads to a read.
//! A separate choice concerns the remote branch alone, after a confirmed merge.

use std::thread;
use std::time::{Duration, Instant};

use nonlinear_wire::{MergeSays, MergeView, Op, object_id, quoted_from, read_answer};
use serde_json::json;

use crate::args::Command;
use crate::commands::{Ready, found};
use crate::ending::{Done, Failed};
use crate::git::Git;
use crate::github::GitHub;

const WAIT: Duration = Duration::from_secs(120);
const BETWEEN: Duration = Duration::from_secs(5);

pub(crate) fn merge(
    ready: &mut Ready,
    command: &Command,
    wanted: Option<u32>,
) -> Result<Done, Failed> {
    let git = Git::here(&ready.place)?;
    let branch = git.branch()?;
    let op = Op::ToMerge {
        repo: git.repo.clone(),
        branch: branch.clone(),
        number: wanted,
    };
    let reply = ready.call(command, op.clone())?;
    let allowed: MergeView = found(&reply.ok, reply.notice.as_ref())?;
    let number = allowed.number;
    if number == 0
        || wanted.is_some_and(|n| n != number)
        || object_id(allowed.commit.as_bytes()).is_none()
        || !matches!(allowed.how.as_str(), "merge" | "squash")
    {
        return Err(Failed::new(
            "Nonlinear couldn’t confirm which commit to merge. Check the pull request on the issue.",
        ));
    }
    let gh = GitHub::new(&git.repo)?;
    let repo = gh.repository(Some(allowed.github_id))?;
    if !gh.matches(&allowed, &branch, &repo.default_branch)?
        || git.branch()? != branch
        || ready.before::<MergeView>(command, op.clone())? != allowed
    {
        return Err(Failed {
            stand_down: Some("blocked".into()),
            ..Failed::new(
                "The pull request or its rules changed. Wait for the latest checks and review it again.",
            )
        });
    }
    let (status, mut text) = match send(&gh, &allowed)? {
        MergeSays::Merged => ("merged", format!("GitHub merged pull request {number}.")),
        MergeSays::InTheQueue => (
            "enqueued",
            format!("GitHub added pull request {number} to the merge queue. It hasn’t merged yet."),
        ),
        MergeSays::Waits { .. } => (
            "pending",
            format!("GitHub is still merging. Run `non merge {number}` to check again."),
        ),
        MergeSays::Refused(why) => {
            return Err(Failed::new(format!(
                "GitHub refused to merge pull request {number}.\n{}",
                quoted_from(&why, true)
            )));
        }
    };
    let mut ok = json!({ "number": number, "status": status, "commit": allowed.commit });
    if status == "merged" {
        let result = gh
            .after_merge(&allowed, &branch, || {
                ready
                    .before::<MergeView>(command, op)
                    .is_ok_and(|now| now == allowed)
            })
            .unwrap_or_else(|_| {
                "GitHub didn’t confirm what happened to the branch. Check the branch on GitHub."
                    .into()
            });
        text.push(' ');
        text.push_str(&result);
        ok["branch"] = json!(result);
    }
    Ok(Done {
        ok,
        text,
        notice: reply.notice,
        more: None,
        held: None,
    })
}

fn send(gh: &GitHub<'_>, allowed: &MergeView) -> Result<MergeSays, Failed> {
    let until = Instant::now() + WAIT;
    let number = allowed.number;
    let mut result = gh.ask(allowed, WAIT);
    loop {
        let answer =
            result.and_then(|answer| read_answer(answer.status, &answer.body).map_err(Failed::new));
        match answer {
            Ok(MergeSays::Waits { uuid }) => {
                if Instant::now() + BETWEEN >= until {
                    return Ok(MergeSays::Waits { uuid });
                }
                let id = uuid::Uuid::parse_str(&uuid)
                    .map_err(|_| Failed::new("GitHub didn’t identify the merge request."))?;
                thread::sleep(BETWEEN);
                result = gh.poll(number, &id, until.saturating_duration_since(Instant::now()));
            }
            // If the answer was lost, never submit a second merge automatically.
            Err(why) if Instant::now() < until => {
                return match gh.merged(number, until.saturating_duration_since(Instant::now())) {
                    Ok(true) => Ok(MergeSays::Merged),
                    _ => Err(why),
                };
            }
            other => return other,
        }
    }
}
