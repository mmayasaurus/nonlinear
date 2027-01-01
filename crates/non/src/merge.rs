//! One request for the inspected commit. A lost reply only leads to a read.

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
    if repo.default_branch != allowed.default_branch
        || !gh.matches(&allowed, &branch, &repo.default_branch)?
        || git.branch()? != branch
        || ready.before::<MergeView>(command, op)? != allowed
    {
        return Err(Failed {
            stand_down: Some("blocked".into()),
            ..Failed::new(
                "The pull request or its rules changed. Wait for the latest checks and review it again.",
            )
        });
    }
    let (status, text) = match send(&gh, &allowed)? {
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
    let ok = json!({ "number": number, "status": status, "commit": allowed.commit });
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
    let result = gh.ask(allowed, WAIT);
    let conflict = result.as_ref().is_ok_and(|answer| answer.status == 409);
    let mut answer = result
        .ok()
        .and_then(|one| read_answer(one.status, &one.body).ok());
    // Only a 409 with a request ID refers to a merge already under way.
    // It needn't be for our commit. A plain refusal still says what went wrong.
    let another = conflict && matches!(answer, Some(MergeSays::Waits { .. }));
    loop {
        match answer {
            Some(MergeSays::Waits { uuid }) if Instant::now() + BETWEEN < until => {
                let id = uuid::Uuid::parse_str(&uuid)
                    .map_err(|_| Failed::new("GitHub didn’t identify the merge request."))?;
                thread::sleep(BETWEEN);
                // An error reading the status isn't a refusal of the original write.
                answer = gh
                    .poll(number, &id, until.saturating_duration_since(Instant::now()))
                    .ok()
                    .filter(|one| one.status < 400)
                    .and_then(|one| read_answer(one.status, &one.body).ok());
            }
            Some(done) if !another => return Ok(done),
            // If the answer was lost, never submit a second merge automatically.
            unconfirmed => {
                let left = until.saturating_duration_since(Instant::now());
                if !left.is_zero() && matches!(gh.merged(allowed, left), Ok(true)) {
                    return Ok(MergeSays::Merged);
                }
                if matches!(unconfirmed, Some(MergeSays::Waits { .. })) {
                    return Err(Failed::new(format!(
                        "GitHub reports another merge in progress for pull request {number}. Check it on GitHub before running `non merge {number}` again."
                    )));
                }
                return Err(Failed::new(format!(
                    "Nonlinear couldn’t confirm whether pull request {number} merged. Check it on GitHub before trying again."
                )));
            }
        }
    }
}
