//! A look belongs to one head commit. It lives only as long as this store, so opening
//! a backup or starting again can never bring back an old green light.

use std::collections::HashMap;
use std::sync::PoisonError;

use nonlinear_wire::pull_facts::FRESH;
pub use nonlinear_wire::pull_facts::{HeldBack, PullFacts};
use nonlinear_wire::{PullDetails, PullStatus, PullVerdict};

use crate::store::SYSTEM;
use crate::{CoreError, InboxKind, Ms, PullState, SeenPull, Store};
use rusqlite::params;
use serde_json::json;

const SECOND_LOOK: Ms = 45_000;
#[derive(Default)]
pub(crate) struct Looks {
    // GitHub's repository number survives a rename. A name can be reused.
    by_pull: HashMap<(i64, u32), Look>,
}

/// Only an acknowledgement from this claim, for this verdict and next action.
pub(crate) struct Heard {
    pub at: Ms,
    pub verdict: PullVerdict,
    pub action: String,
}

pub(crate) struct Look {
    // Until the owner links a pull request its words stay out of the database.
    pub title: String,
    text_mark: [u8; 32],
    pub branch: String,
    pub files: Option<Vec<String>>,
    commit: String,
    state: PullState,
    first_clean: Option<Ms>,
    last: Ms,
    no_checks_confirmed: bool,
    pub status: PullStatus,
    pub conflict: bool,
    pub details: PullDetails,
    pub heard: HashMap<(i64, i64), Heard>,
}

impl Looks {
    pub(crate) fn is_empty(&self) -> bool {
        self.by_pull.is_empty()
    }

    pub(crate) fn heard(
        &mut self,
        crew: i64,
        (claim, repo, number, at, delivered): (i64, i64, u32, Ms, PullVerdict),
        now: Ms,
        action: String,
    ) {
        if let Some(one) = self.by_pull.get_mut(&(repo, number))
            && one.status.looked_at == at
        {
            one.heard.insert(
                (crew, claim),
                Heard {
                    at: now,
                    verdict: delivered,
                    action,
                },
            );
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
            let previous = looks.by_pull.remove(&key);
            // A push doesn't start a new conversation. Compare counts even across
            // commits, but never reuse a verdict from a different commit.
            let previous = previous.filter(|one| one.status.looked_at <= now);
            let (comments, failed) = previous
                .as_ref()
                .filter(|_| matches!(pull.state, PullState::Open | PullState::Draft))
                .map(|one| news(&one.details, &facts.details))
                .unwrap_or_default();
            let old = previous.filter(|one| {
                one.commit == pull.commit && one.state == pull.state && one.status.looked_at <= now
            });
            let mut status = facts.status(pull.state == PullState::Draft, now);
            let no_checks = status.only_missing_checks();
            let mut no_checks_confirmed = false;
            let first_clean = if status.verdict == PullVerdict::Clean || no_checks {
                let first = old
                    .as_ref()
                    .filter(|one| (one.status.total == 0) == no_checks)
                    .and_then(|one| one.first_clean)
                    .unwrap_or(elapsed);
                if no_checks {
                    // Let delayed workflows appear before treating an empty list as final.
                    no_checks_confirmed = elapsed.saturating_sub(first) >= 5 * 60_000;
                } else if elapsed.saturating_sub(first) < SECOND_LOOK {
                    status.verdict = PullVerdict::Waiting;
                    status
                        .reasons
                        .push("Passed so far. Waiting for confirmation".into());
                }
                Some(first)
            } else {
                None
            };
            let verdict = old
                .as_ref()
                .map(|one| one.status.verdict)
                .filter(|v| *v != status.verdict);
            if verdict.is_some() || comments > 0 || failed {
                changed.push((pull, verdict, status.verdict, comments, failed));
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
                    title: crate::pulls::clean(&pull.title),
                    text_mark: nonlinear_wire::text_mark(&pull.title, &pull.body),
                    branch: crate::pulls::clean(&pull.branch),
                    files: pull.work.files.clone(),
                    commit: pull.commit.clone(),
                    state: pull.state,
                    first_clean,
                    no_checks_confirmed,
                    last: elapsed,
                    status,
                    conflict: facts.conflicts == Some(true),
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
                "SELECT repos.id, p.id, ip.issue_id,
                   p.viewer AND NOT p.from_outside AND NOT p.other_board AND
                   (EXISTS(SELECT 1 FROM claims c WHERE c.issue_id=i.id AND c.kind='work'
                         AND c.work_repo=p.repo_id AND c.branch=p.branch)
                    OR ?5)
                 FROM repos
                 JOIN pull_requests p ON p.repo_id = repos.id
                 JOIN issue_pulls ip ON ip.pull_id = p.id AND ip.kind <> 'not'
                 JOIN issues i ON i.id = ip.issue_id AND i.trashed_at IS NULL
                 JOIN teams t ON t.id = i.team_id AND t.trashed_at IS NULL
                 WHERE repos.github_id = ?1 AND p.number = ?2 AND p.commit_id = ?3 AND p.state = ?4"
            )?;
            for (pull, before, after, comments, failed) in changed {
                // SeenWork::counts already checked every marker against this board.
                let marked = pull.body.contains("<!-- nonlinear:");
                let mut rows = linked.query(params![
                    repo,
                    pull.number,
                    pull.commit,
                    pull.state.word(),
                    marked
                ])?;
                let mut issues = Vec::new();
                let mut agent_pull = None;
                while let Some(row) = rows.next()? {
                    let repo: i64 = row.get(0)?;
                    let id: i64 = row.get(1)?;
                    let side = |verdict: PullVerdict| {
                        json!({
                            "pull": id, "repo": repo, "number": pull.number, "what": verdict
                        })
                    };
                    let issue = row.get(2)?;
                    issues.push(issue);
                    if row.get::<_, bool>(3)? {
                        agent_pull = Some(id);
                    }
                    if let Some(before) = before {
                        tx.event("pull.verdict", Some(issue), side(before), side(after))?;
                    }
                    if comments > 0 {
                        tx.event(
                            "pull.comments",
                            Some(issue),
                            serde_json::Value::Null,
                            json!({"pull": id, "number": pull.number, "count": comments}),
                        )?;
                    }
                }
                if let Some(id) = agent_pull {
                    for (occurred, kind) in [
                        (comments > 0, InboxKind::PullComments),
                        (failed, InboxKind::PullFailed),
                    ] {
                        if occurred {
                            crate::inbox::tell_pull(tx, kind, &issues, id, pull.number)?;
                        }
                    }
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

impl Look {
    // A poll after sleep can be late even though the merge was on time.
    pub(crate) fn clean_at_merge(&self, at: Ms, no_checks: bool) -> bool {
        // GitHub only dates the merge to a whole second. The open look
        // necessarily preceded it, even when both happened in that second.
        at <= self.status.valid_until
            && (self.status.verdict == PullVerdict::Clean
                || (no_checks && self.no_checks_confirmed))
    }

    pub(crate) fn for_team(&self, now: Ms, elapsed: Ms, no_checks: bool) -> PullStatus {
        let mut status = self.current(now, elapsed);
        if no_checks && self.no_checks_confirmed && status.checks_complete && status.total == 0 {
            status.verdict = PullVerdict::Clean;
            status.reasons.clear();
        }
        status
    }
}

impl Store {
    pub(crate) fn checked_head(
        &self,
        github: i64,
        number: u32,
        commit: &str,
        no_checks: bool,
    ) -> Option<(u32, [u8; 32])> {
        let looks = self.pull_looks();
        let look = looks.get(github, number, commit, PullState::Open)?;
        let status = look.for_team(self.now(), self.elapsed().1, no_checks);
        (status.verdict == PullVerdict::Clean).then_some((status.total, look.text_mark))
    }
}

// A first observation is a baseline. A failure can arrive while a different
// check is still red, leaving both the verdict and the failure count unchanged.
fn news(before: &PullDetails, after: &PullDetails) -> (u32, bool) {
    let comments = after
        .comments
        .zip(before.comments)
        .or_else(|| after.other_comments.zip(before.other_comments))
        .map_or(0, |(now, was)| now.saturating_sub(was));
    let failed = |details: &PullDetails| {
        let mut counts = HashMap::new();
        for check in &details.checks {
            if check.result == nonlinear_wire::CheckResult::Failed {
                *counts.entry(check.name.clone()).or_insert(0usize) += 1;
            }
        }
        counts
    };
    let was = failed(before);
    (
        comments,
        failed(after)
            .iter()
            .any(|(name, count)| *count > was.get(name).copied().unwrap_or_default()),
    )
}
