//! Read only the fields we recognize. An incomplete list can prove a failure, but
//! never that all checks passed or all comments were resolved.

use super::{No, Time};
use nonlinear_core::{HeldBack, Ms, PullFacts, PullState, RepoFacts, SeenPull, is_repo_name};
use nonlinear_wire::{CheckResult, PullCheck, PullThread, as_seen};
use serde_json::Value;
use std::collections::HashMap;

pub(super) struct Page {
    pub repo: RepoFacts,
    pub pulls: Vec<SeenPull>,
    pub facts: HashMap<u32, PullFacts>,
    pub open: Option<String>,
    pub closed: Option<String>,
    pub newest_closed: Option<Ms>,
    pub odd: usize,
    pub quiet: bool,
}

fn number(value: &Value) -> Option<u32> {
    value.as_u64()?.try_into().ok()
}

pub(super) fn time(value: &Value) -> Option<Ms> {
    Some(Time::try_from(value.as_str()?.to_owned()).ok()?.0)
}

fn text(value: &Value) -> Option<String> {
    let value = value.as_str()?;
    (!value.is_empty()).then(|| value.to_owned())
}

fn outside(value: &Value) -> Option<String> {
    let plain: String = value
        .as_str()?
        .chars()
        .take(500)
        .map(|c| if c.is_control() { ' ' } else { c })
        .collect();
    let visible = as_seen(&plain);
    (!visible.is_empty()).then_some(visible)
}

fn next(list: &Value) -> Result<Option<String>, No> {
    let page = &list["pageInfo"];
    match page["hasNextPage"].as_bool() {
        Some(false) => Ok(None),
        Some(true) => text(&page["endCursor"]).map(Some).ok_or(No::Odd),
        None => Err(No::Odd),
    }
}

pub(super) fn read(
    root: &Value,
    since: Option<Ms>,
    open_after: Option<&str>,
    closed_after: Option<&str>,
) -> Result<Page, No> {
    if let Some(errors) = root.get("errors")
        && !errors.as_array().is_some_and(Vec::is_empty)
    {
        return Err(
            if root["data"]["repository"].is_null()
                && errors.as_array().is_some_and(|all| {
                    all.iter().any(|error| {
                        matches!(error["type"].as_str(), Some("NOT_FOUND" | "FORBIDDEN"))
                    })
                })
            {
                No::Gone
            } else {
                No::Odd
            },
        );
    }
    let repo = &root["data"]["repository"];
    let name = text(&repo["nameWithOwner"])
        .filter(|name| is_repo_name(name))
        .ok_or(No::Odd)?;
    let mut page = Page {
        repo: RepoFacts {
            github_id: repo["databaseId"]
                .as_i64()
                .filter(|id| *id > 0)
                .ok_or(No::Odd)?,
            name,
            private: repo["isPrivate"].as_bool().ok_or(No::Odd)?,
            default_branch: match repo.get("defaultBranchRef") {
                Some(Value::Null) => String::new(),
                Some(branch) => text(&branch["name"]).ok_or(No::Odd)?,
                None => return Err(No::Odd),
            },
        },
        open: None,
        closed: None,
        newest_closed: None,
        pulls: Vec::new(),
        facts: HashMap::new(),
        odd: 0,
        quiet: false,
    };
    for (key, open, after) in [("open", true, open_after), ("closed", false, closed_after)] {
        // Both lists come in every answer. Don't start a finished one over while the other continues.
        if after.is_none() && (open_after.is_some() || closed_after.is_some()) {
            continue;
        }
        let cursor = next(&repo[key])?;
        if cursor.is_some() && cursor.as_deref() == after {
            return Err(No::Odd);
        }
        if open {
            page.open = cursor;
        } else {
            page.closed = cursor;
        }
        let nodes = repo[key]["nodes"].as_array().ok_or(No::Odd)?;
        if open {
            page.quiet = nodes.is_empty() && page.open.is_none();
        }
        for node in nodes {
            let Some(one) = pull(node, open) else {
                page.odd += 1;
                continue;
            };
            if open {
                page.facts.insert(one.number, facts(node, &one.commit));
            } else {
                page.newest_closed = page.newest_closed.max(Some(one.updated_at));
                if since.is_none_or(|since| one.updated_at < since) {
                    page.closed = None;
                }
            }
            page.pulls.push(one);
        }
    }
    if page.repo.default_branch.is_empty() && !page.pulls.is_empty() {
        return Err(No::Odd);
    }
    Ok(page)
}

fn pull(node: &Value, open: bool) -> Option<SeenPull> {
    let state = match (open, node["state"].as_str()?) {
        (true, "OPEN") if node["isDraft"].as_bool()? => PullState::Draft,
        (true, "OPEN") => PullState::Open,
        (false, "MERGED") => PullState::Merged,
        (false, "CLOSED") => PullState::Closed,
        _ => return None,
    };
    let from = match node["isCrossRepository"].as_bool() {
        Some(false) => text(&node["headRepository"]["nameWithOwner"]),
        _ => None,
    };
    Some(SeenPull {
        number: number(&node["number"]).filter(|n| *n > 0)?,
        title: node["title"].as_str()?.into(),
        body: node["body"].as_str()?.into(),
        branch: text(&node["headRefName"])?,
        base: text(&node["baseRefName"])?,
        stack_base: text(&node["stack"]["baseRefName"]),
        commit: text(&node["headRefOid"])?,
        state,
        from,
        by_a_person: node["author"]["__typename"] == "User",
        created_at: time(&node["createdAt"])?,
        updated_at: time(&node["updatedAt"])?,
        merged_at: if state == PullState::Merged {
            Some(time(&node["mergedAt"])?)
        } else {
            None
        },
        closed_at: if open {
            None
        } else {
            Some(time(&node["closedAt"])?)
        },
    })
}

fn complete(list: &Value) -> bool {
    list["nodes"]
        .as_array()
        .is_some_and(|nodes| list["totalCount"].as_u64() == Some(nodes.len() as u64))
}

fn facts(node: &Value, head: &str) -> PullFacts {
    let mut facts = PullFacts::default();
    let commit = &node["commits"]["nodes"][0]["commit"];
    if commit["oid"] == head {
        let rollup = &commit["statusCheckRollup"];
        let checks = &rollup["contexts"];
        facts.checks_complete =
            commit.get("statusCheckRollup") == Some(&Value::Null) || complete(checks);
        for item in checks["nodes"].as_array().into_iter().flatten() {
            if let Some(check) = check(item) {
                facts.details.checks.push(check);
            } else {
                facts.checks_complete = false;
            }
        }
    }
    let threads = &node["reviewThreads"];
    facts.threads_complete = complete(threads);
    for thread in threads["nodes"].as_array().into_iter().flatten() {
        match thread["isResolved"].as_bool() {
            Some(false) => facts.details.threads.push(PullThread {
                path: outside(&thread["path"]),
                line: number(&thread["line"]),
                outdated: thread["isOutdated"].as_bool(),
            }),
            Some(true) => {}
            None => facts.threads_complete = false,
        }
    }
    let reviews = &node["latestOpinionatedReviews"];
    let mut known = complete(reviews);
    let mut changes = false;
    for review in reviews["nodes"].as_array().into_iter().flatten() {
        match review["state"].as_str() {
            Some("CHANGES_REQUESTED") => {
                changes = true;
                if let Some(login) = outside(&review["author"]["login"]) {
                    facts.details.requested_by.push(login);
                }
            }
            Some("APPROVED" | "DISMISSED") => {}
            _ => known = false,
        }
    }
    match node.get("reviewDecision") {
        Some(Value::Null) => {}
        Some(v) if v == "APPROVED" => {}
        Some(v) if v == "CHANGES_REQUESTED" => changes = true,
        Some(v) if v == "REVIEW_REQUIRED" => facts.held.push(HeldBack::Review),
        _ => known = false,
    }
    facts.changes_asked = (changes || known).then_some(changes);
    facts.conflicts = match node["mergeable"].as_str() {
        Some("MERGEABLE") => Some(false),
        Some("CONFLICTING") => Some(true),
        _ => None,
    };
    facts.rules_known = match node["isInMergeQueue"].as_bool() {
        Some(queued) => {
            if queued {
                facts.held.push(HeldBack::Queue);
            }
            true
        }
        None => false,
    };
    match node["mergeStateStatus"].as_str() {
        Some("CLEAN") => {}
        Some("DRAFT") if node["isDraft"] == true => {}
        Some("DIRTY") => facts.conflicts = Some(true),
        Some("BEHIND") => facts.held.push(HeldBack::Behind),
        Some("UNSTABLE") => facts.held.push(HeldBack::Unstable),
        Some("BLOCKED" | "HAS_HOOKS") => facts.held.push(HeldBack::Rule),
        _ => facts.rules_known = false,
    }
    facts.details.other_comments = number(&node["comments"]["totalCount"]);
    facts.details.last_comment_at = time(&node["comments"]["nodes"][0]["updatedAt"]);
    facts
}

fn check(item: &Value) -> Option<PullCheck> {
    use CheckResult::{Failed, Passed, Running, Unknown};
    let (name, result) = match item["__typename"].as_str()? {
        "CheckRun" => (
            outside(&item["name"])?,
            match item["status"].as_str() {
                Some("COMPLETED") => match item.get("conclusion") {
                    Some(Value::Null) => Running,
                    Some(v) => match v.as_str() {
                        Some("SUCCESS" | "NEUTRAL" | "SKIPPED") => Passed,
                        Some(
                            "FAILURE" | "TIMED_OUT" | "CANCELLED" | "ACTION_REQUIRED" | "STALE"
                            | "STARTUP_FAILURE" | "ERROR",
                        ) => Failed,
                        _ => Unknown,
                    },
                    None => Unknown,
                },
                Some(
                    "EXPECTED" | "IN_PROGRESS" | "PENDING" | "QUEUED" | "REQUESTED" | "WAITING",
                ) => Running,
                _ => Unknown,
            },
        ),
        "StatusContext" => (
            outside(&item["context"])?,
            match item["state"].as_str() {
                Some("SUCCESS") => Passed,
                Some("ERROR" | "FAILURE") => Failed,
                Some("PENDING" | "EXPECTED") => Running,
                _ => Unknown,
            },
        ),
        _ => return None,
    };
    let duration = time(&item["completedAt"])
        .zip(time(&item["startedAt"]))
        .and_then(|(end, start)| end.checked_sub(start))
        .filter(|ms| *ms >= 0);
    Some(PullCheck {
        name,
        result,
        duration,
    })
}
