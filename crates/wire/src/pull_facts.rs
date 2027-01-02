//! One reading of GitHub's checks and reviews for the server's regular
//! look and the final look in the agent's own terminal.
use crate::{
    CheckResult, Ms, PullCheck, PullDetails, PullStatus, PullThread, PullVerdict, as_seen,
};
use jiff::Timestamp;
use serde::Deserialize;
use serde_json::Value;

// A quiet repository waits five minutes before the next pass, which can take several pages.
pub const FRESH: Ms = 10 * 60_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HeldBack {
    Review,
    Behind,
    Rule,
    Unstable,
    Queue,
}

/// Missing or incomplete lists can still contain a known failure.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct PullFacts {
    pub details: PullDetails,
    pub checks_complete: bool,
    pub threads_complete: bool,
    pub changes_asked: Option<bool>,
    pub conflicts: Option<bool>,
    pub rules_known: bool,
    pub held: Vec<HeldBack>,
}

impl PullFacts {
    pub fn status(&self, draft: bool, now: Ms) -> PullStatus {
        let mut reasons = Vec::new();
        let mut unknown = Vec::new();
        let mut passed = 0;
        let mut running = 0;
        let mut failed = 0;
        let mut complete = self.checks_complete;
        for check in &self.details.checks {
            match check.result {
                CheckResult::Passed => passed += 1,
                CheckResult::Running => running += 1,
                CheckResult::Failed => failed += 1,
                CheckResult::Unknown => complete = false,
            }
        }
        let total = u32::try_from(self.details.checks.len()).unwrap_or(u32::MAX);
        if failed != 0 {
            let s = if failed == 1 { "" } else { "s" };
            reasons.push(format!("{failed} check{s} failed"));
        }
        match self.conflicts {
            Some(true) => reasons.push("Merge conflict".into()),
            None => unknown.push("Merge conflicts unknown".into()),
            Some(false) => {}
        }
        match self.changes_asked {
            Some(true) => reasons.push("A reviewer requested changes".into()),
            None => unknown.push("Review status unknown".into()),
            Some(false) => {}
        }
        let open = self.details.threads.len();
        if open != 0 {
            let s = if open == 1 { "" } else { "s" };
            reasons.push(format!("{open} open review thread{s}"));
        }
        if draft {
            reasons.push("Draft".into());
        }
        let blocked = !reasons.is_empty();
        if running != 0 {
            let s = if running == 1 { "" } else { "s" };
            reasons.push(format!("{running} check{s} still running"));
        }
        if !complete {
            unknown.push("Some check results are still unknown".into());
        } else if total == 0 {
            unknown.push("No checks reported".into());
        }
        if !self.threads_complete {
            unknown.push("Some review threads couldn’t be checked".into());
        }
        if !self.rules_known {
            unknown.push("GitHub’s merge rules are still unknown".into());
        }
        for hold in &self.held {
            reasons.push(
                match hold {
                    HeldBack::Review => "GitHub requires a review",
                    HeldBack::Behind => "The branch is behind the base branch",
                    HeldBack::Unstable => "An optional check failed or is still running",
                    HeldBack::Rule => "A GitHub rule prevents merging",
                    HeldBack::Queue => "In the merge queue",
                }
                .into(),
            );
        }
        let verdict = if blocked {
            PullVerdict::Blocked
        } else if !unknown.is_empty() {
            PullVerdict::Unknown
        } else if !reasons.is_empty() {
            PullVerdict::Waiting
        } else {
            PullVerdict::Clean
        };
        reasons.extend(unknown);
        PullStatus {
            verdict,
            reasons,
            passed,
            running,
            failed,
            open_conversations: u32::try_from(open).unwrap_or(u32::MAX),
            conversations_complete: self.threads_complete,
            checks_complete: complete,
            total,
            looked_at: now,
            valid_until: now.saturating_add(FRESH),
        }
    }
}

impl PullStatus {
    pub fn only_missing_checks(&self) -> bool {
        self.reasons == ["No checks reported"]
    }
}

/// A time as GitHub writes it, such as `2026-12-27T01:09:56Z`.
#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(try_from = "String")]
pub struct Time(pub Ms);

impl TryFrom<String> for Time {
    type Error = jiff::Error;

    fn try_from(text: String) -> Result<Time, jiff::Error> {
        Ok(Time(text.parse::<Timestamp>()?.as_millisecond()))
    }
}

pub fn number(value: &Value) -> Option<u32> {
    value.as_u64()?.try_into().ok()
}

pub fn time(value: &Value) -> Option<Ms> {
    Some(Time::try_from(value.as_str()?.to_owned()).ok()?.0)
}

pub fn outside(value: &Value) -> Option<String> {
    let plain: String = value
        .as_str()?
        .chars()
        .take(500)
        .map(|c| if c.is_control() { ' ' } else { c })
        .collect();
    let visible = as_seen(&plain);
    (!visible.is_empty()).then_some(visible)
}

pub fn complete(list: &Value) -> bool {
    list["nodes"]
        .as_array()
        .is_some_and(|nodes| list["totalCount"].as_u64() == Some(nodes.len() as u64))
}

pub fn facts(node: &Value, head: &str) -> PullFacts {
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
    facts.details.comments = number(&node["totalCommentsCount"]);
    facts.details.other_comments = number(&node["comments"]["totalCount"]);
    facts.details.last_comment_at = time(&node["comments"]["nodes"][0]["updatedAt"]);
    facts
}

// A check run number need not be its workflow job number. Only take the
// latter from an Actions link. Never send a request to an integrator's URL.
fn actions_job(item: &Value) -> Option<(String, String)> {
    if item["checkSuite"]["app"]["slug"] != "github-actions" {
        return None;
    }
    let url = item["detailsUrl"].as_str()?;
    let (repo, path) = url
        .strip_prefix("https://github.com/")?
        .split_once("/actions/runs/")?;
    let (run, job) = path.split_once("/job/")?;
    if !crate::is_repo_name(repo)
        || ![run, job]
            .iter()
            .all(|n| n.parse::<u64>().is_ok_and(|i| i > 0 && i.to_string() == *n))
    {
        return None;
    }
    Some((job.into(), url.into()))
}

pub fn check(item: &Value) -> Option<PullCheck> {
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
        job: actions_job(item),
        name,
        result,
        duration,
    })
}
