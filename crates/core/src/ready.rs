//! A look belongs to one head commit. It lives only as long as this store, so opening
//! a backup or starting again can never bring back an old green light.

use std::collections::HashMap;
use std::sync::PoisonError;

use nonlinear_wire::{CheckResult, PullDetails, PullStatus, PullVerdict};

use crate::store::SYSTEM;
use crate::{CoreError, Ms, PullState, SeenPull, Store};
use rusqlite::params;
use serde_json::json;

const SECOND_LOOK: Ms = 45_000;
// A quiet repository waits five minutes before the next pass, which can take several pages.
const FRESH: Ms = 10 * 60_000;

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
    fn status(&self, draft: bool, now: Ms) -> PullStatus {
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
            checks_complete: complete,
            total,
            looked_at: now,
            valid_until: now.saturating_add(FRESH),
        }
    }
}

#[derive(Default)]
pub(crate) struct Looks {
    // GitHub's repository number survives a rename. A name can be reused.
    by_pull: HashMap<(i64, u32), Look>,
}

pub(crate) struct Look {
    commit: String,
    state: PullState,
    first_clean: Option<Ms>,
    last: Ms,
    pub status: PullStatus,
    pub details: PullDetails,
    pub heard: HashMap<(i64, i64), PullVerdict>,
}

impl Looks {
    pub(crate) fn is_empty(&self) -> bool {
        self.by_pull.is_empty()
    }

    pub(crate) fn heard(
        &mut self,
        crew: i64,
        (claim, repo, number, at, delivered): (i64, i64, u32, Ms, PullVerdict),
    ) {
        if let Some(one) = self.by_pull.get_mut(&(repo, number))
            && one.status.looked_at == at
        {
            one.heard.insert((crew, claim), delivered);
        }
    }

    pub(crate) fn get(
        &self,
        repo: i64,
        number: u32,
        commit: &str,
        state: PullState,
    ) -> Option<&Look> {
        self.by_pull
            .get(&(repo, number))
            .filter(|one| one.commit == commit && one.state == state)
    }
}

impl Store {
    pub(crate) fn pull_looks(&self) -> std::sync::MutexGuard<'_, Looks> {
        self.pull_looks
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
    }

    /// Called after the core accepts the repository. An old answer cannot lend a verdict
    /// to a newer commit: every reader compares the commit in its own snapshot.
    /// Returns whether any live results were refreshed or removed.
    pub fn saw_checks(
        &self,
        repo: i64,
        pulls: &[SeenPull],
        mut facts: HashMap<u32, PullFacts>,
    ) -> Result<bool, CoreError> {
        let now = self.now();
        let elapsed = self.elapsed().1;
        let mut looks = self.pull_looks();
        // A quiet repository can be polled five minutes apart. Keep the time of an
        // expired look, even when other repositories are still answering.
        looks
            .by_pull
            .retain(|_, one| elapsed.saturating_sub(one.last) <= 24 * 60 * 60_000);
        let mut changed = Vec::new();
        let mut refreshed = false;
        for pull in pulls {
            let key = (repo, pull.number);
            let Some(facts) = facts.remove(&pull.number) else {
                refreshed |= looks.by_pull.remove(&key).is_some();
                continue;
            };
            let old = looks.by_pull.remove(&key).filter(|one| {
                one.commit == pull.commit && one.state == pull.state && one.status.looked_at <= now
            });
            let mut status = facts.status(pull.state == PullState::Draft, now);
            let first_clean = if status.verdict == PullVerdict::Clean {
                let first = old
                    .as_ref()
                    .and_then(|one| one.first_clean)
                    .unwrap_or(elapsed);
                if elapsed.saturating_sub(first) < SECOND_LOOK {
                    status.verdict = PullVerdict::Waiting;
                    status
                        .reasons
                        .push("Passed so far. Waiting for confirmation".into());
                }
                Some(first)
            } else {
                None
            };
            if let Some(one) = &old
                && one.status.verdict != status.verdict
            {
                changed.push((pull, one.status.verdict, status.verdict));
            }
            refreshed |= old.as_ref().is_none_or(|one| {
                one.status != status || one.details != facts.details || one.last != elapsed
            });
            let heard = old
                .filter(|one| {
                    one.status.verdict == status.verdict
                        && one.status.reasons == status.reasons
                        && one.details.checks == facts.details.checks
                        && one.details.threads == facts.details.threads
                })
                .map(|one| one.heard)
                .unwrap_or_default();
            looks.by_pull.insert(
                key,
                Look {
                    commit: pull.commit.clone(),
                    state: pull.state,
                    first_clean,
                    last: elapsed,
                    status,
                    details: facts.details,
                    heard,
                },
            );
        }
        drop(looks);
        if changed.is_empty() {
            return Ok(refreshed);
        }
        // The snapshot above never holds up a reader while we wait for the writer.
        // Only a change on a still-linked issue goes into history, without outside text.
        self.write(&SYSTEM, "saw_pulls", &(), |tx| {
            self.takes_changes()?;
            let mut linked = tx.conn.prepare_cached(
                "SELECT repos.id, p.id, ip.issue_id FROM repos
                 JOIN pull_requests p ON p.repo_id = repos.id
                 JOIN issue_pulls ip ON ip.pull_id = p.id AND ip.kind <> 'not'
                 JOIN issues i ON i.id = ip.issue_id AND i.trashed_at IS NULL
                 JOIN teams t ON t.id = i.team_id AND t.trashed_at IS NULL
                 WHERE repos.github_id = ?1 AND p.number = ?2 AND p.commit_id = ?3 AND p.state = ?4"
            )?;
            for (pull, before, after) in changed {
                let mut rows =
                    linked.query(params![repo, pull.number, pull.commit, pull.state.word()])?;
                while let Some(row) = rows.next()? {
                    let repo: i64 = row.get(0)?;
                    let id: i64 = row.get(1)?;
                    let side = |verdict: PullVerdict| {
                        json!({
                            "pull": id, "repo": repo, "number": pull.number, "what": verdict
                        })
                    };
                    tx.event("pull.verdict", Some(row.get(2)?), side(before), side(after))?;
                }
            }
            Ok(refreshed)
        })
    }
}

impl Look {
    pub(crate) fn current(&self, now: Ms, elapsed: Ms) -> PullStatus {
        let mut status = self.status.clone();
        let age = elapsed.saturating_sub(self.last);
        if !(0..=FRESH).contains(&age) || !(status.looked_at..=status.valid_until).contains(&now) {
            status.verdict = PullVerdict::Unknown;
            status.reasons = vec!["Current status unknown".into()];
            status.checks_complete = false;
            status.valid_until = status.looked_at.saturating_sub(1);
        }
        status
    }
}
