//! Read only the fields we recognize. An incomplete list can prove a failure, but
//! never that all checks passed or all comments were resolved.

use super::{No, WorkPass};
use nonlinear_core::{Ms, PullFacts, PullState, RepoFacts, SeenPull, is_repo_name};
use nonlinear_wire::CheckResult;
pub(super) use nonlinear_wire::pull_facts::time;
use nonlinear_wire::pull_facts::{complete, facts, number, outside};
use serde_json::Value;
use std::collections::HashMap;

pub(super) struct Page {
    pub repo: RepoFacts,
    pub comparisons: HashMap<u32, (String, u32)>,
    pub work: Option<WorkPass>,
    pub pulls: Vec<SeenPull>,
    pub facts: HashMap<u32, PullFacts>,
    pub open: Option<String>,
    pub closed: Option<String>,
    pub newest_closed: Option<Ms>,
    pub odd: usize,
    pub quiet: bool,
}

pub(super) fn text(value: &Value) -> Option<String> {
    let value = value.as_str()?;
    (!value.is_empty()).then(|| value.to_owned())
}

pub(super) fn oid(value: &Value) -> Option<String> {
    nonlinear_wire::object_id(value.as_str()?.as_bytes()).map(str::to_owned)
}

pub(super) fn next(list: &Value) -> Result<Option<String>, No> {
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
    let github_id = repo["databaseId"]
        .as_i64()
        .filter(|id| *id > 0)
        .ok_or(No::Odd)?;
    let default_branch = match repo.get("defaultBranchRef") {
        Some(Value::Null) => String::new(),
        Some(branch) => text(&branch["name"]).ok_or(No::Odd)?,
        None => return Err(No::Odd),
    };
    let mut page = Page {
        comparisons: HashMap::new(),
        work: Some(WorkPass {
            paths: Default::default(),
            default_tip: oid(&repo["defaultBranchRef"]["target"]["oid"]),
            default_branch: default_branch.clone(),
            github_id,
            pulls: Vec::new(),
        }),
        repo: RepoFacts {
            github_id,
            name,
            private: repo["isPrivate"].as_bool().ok_or(No::Odd)?,
            default_branch,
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
            let Some(mut one) = pull(node, open) else {
                page.odd += 1;
                continue;
            };
            if open || one.state == PullState::Merged {
                let same = one
                    .from
                    .as_ref()
                    .is_some_and(|name| name.eq_ignore_ascii_case(&page.repo.name));
                if same && let Some(work) = &mut page.work {
                    let merge = &node["mergeCommit"];
                    let result = oid(&merge["oid"]);
                    let direct = !open && one.base == work.default_branch;
                    // When the last merge is the current tip, GitHub already
                    // proves its parents even if the clone hasn't fetched it.
                    let at_tip = direct && result.is_some() && result == work.default_tip;
                    let includes_head = at_tip
                        && one.work.parents == Some(2)
                        && merge["parents"]["nodes"].as_array().is_some_and(|parents| {
                            parents.iter().any(|parent| parent["oid"] == one.commit)
                        });
                    work.pulls.push(nonlinear_core::WorkPull {
                        number: one.number,
                        branch: one.branch.clone(),
                        commit: one.commit.clone(),
                        issue: None,
                        url: nonlinear_wire::pull_url(&page.repo.name, one.number),
                        open,
                        in_default: if includes_head {
                            Some(one.commit.clone())
                        } else {
                            work.default_tip.clone()
                        },
                        squash: if direct && one.work.parents == Some(1) {
                            result
                        } else {
                            None
                        },
                    });
                } else if open && node["isCrossRepository"] != true && !same {
                    // An open request of uncertain origin can't prove the
                    // absence of another request on this branch.
                    page.work = None;
                }
            }
            let facts = facts(node, &one.commit);
            if open {
                let files = &node["files"];
                if complete(files) {
                    one.work.files = files["nodes"]
                        .as_array()
                        .and_then(|all| all.iter().map(|f| text(&f["path"])).collect());
                }
                let renamed = files["nodes"]
                    .as_array()
                    .is_some_and(|nodes| nodes.iter().any(|f| f["changeType"] == "RENAMED"));
                if (renamed || one.work.files.is_none())
                    && let (Some(base), Some(total)) =
                        (text(&node["baseRefOid"]), number(&files["totalCount"]))
                {
                    page.comparisons.insert(one.number, (base, total));
                }
                page.facts.insert(one.number, facts);
            } else {
                if facts.checks_complete {
                    let mut counts = (0, 0, 0);
                    let mut known = true;
                    for check in facts.details.checks {
                        match check.result {
                            CheckResult::Passed => counts.0 += 1,
                            CheckResult::Failed => counts.1 += 1,
                            CheckResult::Running => counts.2 += 1,
                            CheckResult::Unknown => known = false,
                        }
                    }
                    one.work.checks = known.then_some(counts);
                }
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
        work: nonlinear_core::SeenWork {
            author_id: text(&node["author"]["id"]),
            login: outside(&node["author"]["login"]),
            viewer: node["viewerDidAuthor"] == true,
            parents: number(&node["mergeCommit"]["parents"]["totalCount"]),
            ..Default::default()
        },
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

/// Compare returns the earlier name of a rename. A truncated response
/// must never replace the paths the person planned to touch.
pub(super) fn both_names(answer: &str, total: u32) -> Option<Vec<String>> {
    let files: Vec<Value> = serde_json::from_str(answer).ok()?;
    if files.len() != total as usize {
        return None;
    }
    let mut paths = Vec::new();
    for file in files {
        paths.push(text(&file["filename"])?);
        if file["status"] == "renamed" {
            paths.push(text(&file["previous_filename"])?);
        }
    }
    Some(paths)
}
