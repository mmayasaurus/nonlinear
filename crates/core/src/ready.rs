//! A look belongs to one head commit. It lives only as long as this store, so opening
//! a backup or starting again can never bring back an old green light.
//!
//! What counts as news is another matter. Comments and failures also come while Nonlinear is
//! closed, so what the last reading had is in the database, and it changes in the same step
//! that tells of the news. See `Told`.

use std::collections::{BTreeMap, HashMap};
use std::sync::PoisonError;

use nonlinear_wire::pull_facts::FRESH;
pub use nonlinear_wire::pull_facts::{HeldBack, PullFacts};
use nonlinear_wire::{CheckResult, PullDetails, PullStatus, PullVerdict, hex};

use crate::store::SYSTEM;
use crate::{CoreError, InboxKind, Ms, PullState, SeenPull, Store, Tx};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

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
        let mut readings = Vec::new();
        let mut refreshed = false;
        for pull in pulls {
            let key = (repo, pull.number);
            let Some(facts) = facts.remove(&pull.number) else {
                refreshed |= looks.by_pull.remove(&key).is_some();
                continue;
            };
            if matches!(pull.state, PullState::Open | PullState::Draft) {
                readings.push(Reading::of(pull, &facts));
            }
            let old = looks.by_pull.remove(&key).filter(|one| {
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
        let fresh = self.read(|conn| fresh(conn, repo, &readings, now))?;
        if changed.is_empty() && !fresh.iter().any(Fresh::tells) {
            if !fresh.is_empty() {
                // Where the first look began, or a check that passed. Nobody is shown that.
                self.without_history(|tx| {
                    self.takes_changes()?;
                    // Should one tell something by now, the next look does.
                    for one in self::fresh(tx.conn, repo, &readings, now)? {
                        if !one.tells() {
                            save(tx.conn, one.id, &one.told)?;
                        }
                    }
                    Ok(())
                })?;
            }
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
            // Read again here: a reply of the owner can have been noted since.
            for one in self::fresh(tx.conn, repo, &readings, now)? {
                one.tell(tx)?;
                save(tx.conn, one.id, &one.told)?;
            }
            Ok(refreshed)
        })
    }

    /// The owner sent a comment from here. It is no news to them, so the next look expects it.
    pub fn sent_a_comment(&self, pull: i64) -> Result<(), CoreError> {
        self.without_history(|tx| {
            if let Some(mut told) = told(tx.conn, pull)?
                && let Some(count) = told.comments
            {
                told.comments = Some(count.saturating_add(1));
                save(tx.conn, pull, &told)?;
            }
            Ok(())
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

// ---- News ----

/// One that was opened so shortly before we first saw it had no comments and no results
/// before. A quiet repository is looked at every five minutes.
const JUST_OPENED: Ms = 15 * 60_000;

/// What the last reading of a pull request had, apart from what GitHub left out of it. It is
/// kept for each that is linked to an issue, in the settings. Names of checks come from
/// outside, so only a mark of each is kept, with how many of that name failed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
struct Told {
    comments: Option<u32>,
    failed: Option<BTreeMap<String, u32>>,
}

fn told(conn: &Connection, pull: i64) -> Result<Option<Told>, CoreError> {
    let kept: Option<String> = conn
        .prepare_cached("SELECT value FROM settings WHERE key = 'pull.told.' || ?1")?
        .query_row([pull], |row| row.get(0))
        .optional()?;
    // One that can't be read counts as none: then this look is where the next one begins.
    Ok(kept.and_then(|kept| serde_json::from_str(&kept).ok()))
}

fn save(conn: &Connection, pull: i64, told: &Told) -> Result<(), CoreError> {
    conn.execute(
        "INSERT INTO settings(key, value) VALUES('pull.told.' || ?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![pull, serde_json::to_string(told)?],
    )?;
    Ok(())
}

/// What one look says of it.
struct Reading<'a> {
    pull: &'a SeenPull,
    comments: Option<u32>,
    /// How many of each name failed. Nothing if the result of one of them isn't known.
    failed: BTreeMap<String, Option<u32>>,
    all_checks: bool,
}

impl<'a> Reading<'a> {
    fn of(pull: &'a SeenPull, facts: &PullFacts) -> Self {
        let mut failed = BTreeMap::new();
        for check in &facts.details.checks {
            let mark = hex(&Sha256::digest(&check.name)[..8]);
            let one = (check.result != CheckResult::Unknown)
                .then_some(u32::from(check.result == CheckResult::Failed));
            let count = failed.entry(mark).or_insert(Some(0_u32));
            *count = count.zip(one).map(|(count, one)| count + one);
        }
        Self {
            pull,
            comments: facts.details.comments,
            failed,
            all_checks: facts.checks_complete,
        }
    }

    /// What is known after this look, how many comments are new, and whether a check turned red.
    /// A failure can arrive while another check is still red, and a push can't bring comments
    /// back. What GitHub didn't say stays as it was, or the next whole answer would be news.
    fn after(&self, before: Option<Told>, now: Ms) -> (Told, u32, bool) {
        let mut told = before.unwrap_or_else(|| {
            let is_new = now.saturating_sub(self.pull.created_at) <= JUST_OPENED;
            Told {
                comments: is_new.then_some(0),
                failed: is_new.then(BTreeMap::new),
            }
        });
        let comments = self
            .comments
            .zip(told.comments)
            .map_or(0, |(is, was)| is.saturating_sub(was));
        told.comments = self.comments.or(told.comments);
        if self.failed.is_empty() && !self.all_checks {
            return (told, comments, false);
        }
        let is_first = told.failed.is_none();
        let was = told.failed.take().unwrap_or_default();
        let mut failed = if self.all_checks {
            BTreeMap::new()
        } else {
            was.clone()
        };
        let mut turned_red = false;
        for (mark, count) in &self.failed {
            let before = was.get(mark).copied().unwrap_or_default();
            let count = count.unwrap_or(before);
            turned_red |= !is_first && count > before;
            if count > 0 {
                failed.insert(mark.clone(), count);
            } else {
                failed.remove(mark);
            }
        }
        told.failed = Some(failed);
        (told, comments, turned_red)
    }
}

/// One of which something isn't as it was at the last look.
struct Fresh<'a> {
    id: i64,
    pull: &'a SeenPull,
    told: Told,
    comments: u32,
    failed: bool,
}

/// Those that count for an issue now. An answer that is older than what we have says nothing,
/// and one that no issue is linked to waits with its news until it is linked again.
fn fresh<'a>(
    conn: &Connection,
    repo: i64,
    readings: &[Reading<'a>],
    now: Ms,
) -> Result<Vec<Fresh<'a>>, CoreError> {
    let mut query = conn.prepare_cached(
        "SELECT p.id FROM repos JOIN pull_requests p ON p.repo_id = repos.id
         WHERE repos.github_id = ?1 AND p.number = ?2 AND p.commit_id = ?3 AND p.state = ?4
           AND p.updated_at <= ?5 AND EXISTS(
               SELECT 1 FROM issue_pulls ip JOIN issues i ON i.id = ip.issue_id
               JOIN teams t ON t.id = i.team_id
               WHERE ip.pull_id = p.id AND ip.kind <> 'not'
                 AND i.trashed_at IS NULL AND t.trashed_at IS NULL)",
    )?;
    let mut all = Vec::new();
    for reading in readings {
        let pull = reading.pull;
        let id: Option<i64> = query
            .query_row(
                params![
                    repo,
                    pull.number,
                    pull.commit,
                    pull.state.word(),
                    pull.updated_at
                ],
                |row| row.get(0),
            )
            .optional()?;
        let Some(id) = id else {
            continue;
        };
        let before = told(conn, id)?;
        let (told, comments, failed) = reading.after(before.clone(), now);
        if before.as_ref() != Some(&told) {
            all.push(Fresh {
                id,
                pull,
                told,
                comments,
                failed,
            });
        }
    }
    Ok(all)
}

impl Fresh<'_> {
    fn tells(&self) -> bool {
        self.comments > 0 || self.failed
    }

    /// A line on each issue for new comments, and one notice for the owner for each kind of
    /// news, if the work is an agent's.
    fn tell(&self, tx: &Tx) -> Result<(), CoreError> {
        if !self.tells() {
            return Ok(());
        }
        // A marker names its board, and `SeenWork::counts` has checked it: `other_board`.
        let marked = self.pull.body.contains("<!-- nonlinear:");
        let mut linked = tx.conn.prepare_cached(
            "SELECT ip.issue_id, p.viewer AND NOT p.from_outside AND NOT p.other_board
                 AND (?2 OR EXISTS(SELECT 1 FROM claims c WHERE c.issue_id = i.id
                     AND c.kind = 'work' AND c.work_repo = p.repo_id AND c.branch = p.branch))
             FROM pull_requests p
             JOIN issue_pulls ip ON ip.pull_id = p.id AND ip.kind <> 'not'
             JOIN issues i ON i.id = ip.issue_id AND i.trashed_at IS NULL
             JOIN teams t ON t.id = i.team_id AND t.trashed_at IS NULL
             WHERE p.id = ?1 ORDER BY ip.issue_id",
        )?;
        let found = linked
            .query_map(params![self.id, marked], |row| {
                Ok((row.get::<_, i64>(0)?, row.get::<_, bool>(1)?))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        let number = self.pull.number;
        if self.comments > 0 {
            for (issue, _) in &found {
                tx.event(
                    "pull.comments",
                    Some(*issue),
                    Value::Null,
                    json!({"pull": self.id, "number": number, "count": self.comments}),
                )?;
            }
        }
        if !found.iter().any(|(_, by_an_agent)| *by_an_agent) {
            return Ok(());
        }
        let issues: Vec<i64> = found.into_iter().map(|(issue, _)| issue).collect();
        for (happened, kind) in [
            (self.comments > 0, InboxKind::PullComments),
            (self.failed, InboxKind::PullFailed),
        ] {
            if happened {
                crate::inbox::tell_pull(tx, kind, &issues, self.id, number)?;
            }
        }
        Ok(())
    }
}
