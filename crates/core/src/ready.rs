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
use uuid::Uuid;

const SECOND_LOOK: Ms = 45_000;

pub(crate) struct Looks {
    // GitHub's repository number survives a rename. A name can be reused.
    by_pull: HashMap<(i64, u32), Look>,
    /// Counts on with each question to GitHub and with each comment that goes there, when it
    /// begins and when it ends. Only this tells what came first: a clock can be set back.
    turn: u64,
    /// Turns count within one run. Nothing of an earlier one is still on its way.
    run: Uuid,
}

impl Default for Looks {
    fn default() -> Self {
        Self {
            by_pull: HashMap::new(),
            turn: 0,
            run: Uuid::new_v4(),
        }
    }
}

/// The turns in which GitHub was asked and in which the answer was here.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Asked {
    pub began: u64,
    pub answered: u64,
}

/// A comment of the owner's that is on its way to GitHub.
#[derive(Debug, Clone, Copy)]
pub struct Sending {
    pull: i64,
    run: Uuid,
    began: u64,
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
    /// The turn in which this was asked for.
    began: u64,
    no_checks_confirmed: bool,
    pub status: PullStatus,
    pub conflict: bool,
    pub details: PullDetails,
    pub heard: HashMap<(i64, i64), Heard>,
}

impl Looks {
    fn next_turn(&mut self) -> u64 {
        self.turn += 1;
        self.turn
    }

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

    /// Taken before a question to GitHub, and once more when the answer is here.
    pub fn asked(&self) -> Asked {
        let turn = self.pull_looks().next_turn();
        Asked {
            began: turn,
            answered: turn,
        }
    }

    /// Called after the core accepts the repository. An old answer cannot lend a verdict
    /// to a newer commit: every reader compares the commit in its own snapshot.
    /// Returns whether any live results were refreshed or removed.
    pub fn saw_checks(
        &self,
        asked: Asked,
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
            // An answer to an earlier question says nothing about now.
            let later = looks.by_pull.get(&key);
            if later.is_some_and(|one| one.began > asked.began) {
                continue;
            }
            let Some(facts) = facts.remove(&pull.number) else {
                refreshed |= looks.by_pull.remove(&key).is_some();
                continue;
            };
            if matches!(pull.state, PullState::Open | PullState::Draft) {
                readings.push(Reading::of(pull, &facts, asked, looks.run));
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
                    began: asked.began,
                    status,
                    conflict: facts.conflicts == Some(true),
                    details: facts.details,
                    heard,
                },
            );
        }
        drop(looks);
        // Whoever asked later may have been here meanwhile.
        let only_newest = |readings: &mut Vec<Reading>| {
            let looks = self.pull_looks();
            readings.retain(|one| {
                let look = looks.by_pull.get(&(repo, one.pull.number));
                look.is_some_and(|look| look.began == asked.began)
            });
        };
        let fresh = self.read(|conn| fresh(conn, repo, &readings, now))?;
        if changed.is_empty() && !fresh.iter().any(Fresh::tells) {
            if !fresh.is_empty() {
                // Where the first look began, or a check that passed. Nobody is shown that.
                self.without_history(|tx| {
                    self.takes_changes()?;
                    only_newest(&mut readings);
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
            only_newest(&mut readings);
            for one in self::fresh(tx.conn, repo, &readings, now)? {
                one.tell(tx)?;
                save(tx.conn, one.id, &one.told)?;
            }
            Ok(refreshed)
        })
    }

    /// The owner is about to send a comment from here. Noted before it goes, because a look can
    /// find it on GitHub before we hear that it arrived. `updated` is when the pull request was
    /// last changed before that, by GitHub's clock.
    pub fn sends_a_comment(&self, pull: i64, updated: Ms) -> Result<Sending, CoreError> {
        let (run, began) = {
            let mut looks = self.pull_looks();
            (looks.run, looks.next_turn())
        };
        self.without_history(|tx| {
            let mut told = told(tx.conn, pull)?.unwrap_or_default();
            told.own.push(Own {
                run,
                began,
                ended: None,
                sure: false,
                updated,
            });
            save(tx.conn, pull, &told)
        })?;
        Ok(Sending { pull, run, began })
    }

    /// Whether it arrived. Nothing if GitHub didn't say.
    pub fn sent_a_comment(&self, one: Sending, arrived: Option<bool>) -> Result<(), CoreError> {
        let ended = self.pull_looks().next_turn();
        self.without_history(|tx| {
            let Some(mut told) = told(tx.conn, one.pull)? else {
                return Ok(());
            };
            let is_it = |own: &Own| (own.run, own.began) == (one.run, one.began);
            if arrived == Some(false) {
                told.own.retain(|own| !is_it(own));
            } else if let Some(own) = told.own.iter_mut().find(|own| is_it(own)) {
                own.ended = Some(ended);
                own.sure = arrived == Some(true);
            }
            save(tx.conn, one.pull, &told)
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

/// What of a pull request was told, for each that is linked to an issue. It is in the settings.
///
/// **The rule for every order of events.** A look that was asked for before the newest one is
/// ignored. Of the others, what GitHub has more than the last one had is news, less the comments
/// that the owner sent from here before this one was asked for. One that the owner sent after
/// its answer isn't in it, and waits for the next. If the two were on their way at the same
/// time nobody can tell, so that look says nothing about comments and the next one does. What a
/// look left out stays as it was.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
struct Told {
    comments: Option<u32>,
    /// The owner's own that no look has accounted for yet.
    own: Vec<Own>,
    /// All checks were seen at least once. Until then one that is new to us may have failed
    /// long ago.
    whole: bool,
    /// By a mark of the name, because names of checks come from outside.
    checks: BTreeMap<String, Named>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
struct Own {
    run: Uuid,
    began: u64,
    ended: Option<u64>,
    /// GitHub confirmed it.
    sure: bool,
    updated: Ms,
}

/// The checks with one name: several workflows can use the same.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
struct Named {
    failed: u32,
    all: u32,
}

impl Told {
    /// Takes in a number of comments, and says how many of them are news.
    fn count(&mut self, count: u32, look: &Reading) -> u32 {
        let before = |one: &Own| {
            one.run != look.run || one.ended.is_some_and(|ended| ended < look.asked.began)
        };
        let after = |one: &Own| one.run == look.run && one.began > look.asked.answered;
        if !self.own.iter().all(|one| before(one) || after(one)) {
            return 0;
        }
        let Some(was) = self.comments.replace(count) else {
            self.own.retain(after);
            return 0;
        };
        let more = count.saturating_sub(was);
        let sent = self.own.iter().filter(|one| before(one)).count();
        let sent = u32::try_from(sent).unwrap_or(u32::MAX);
        // One of GitHub's computers can be behind. If it shows nothing that is newer than the
        // comment, that is still to come. Otherwise it never arrived, or is gone again.
        let mut missing = sent.saturating_sub(more);
        self.own.retain(|one| {
            let comes = one.sure && missing > 0 && look.pull.updated_at <= one.updated;
            let stays = after(one) || comes;
            if stays && !after(one) {
                missing -= 1;
            }
            stays
        });
        more.saturating_sub(sent)
    }

    /// Takes in the checks, and says whether one turned red. A failure can arrive while
    /// another check is still red.
    fn check(&mut self, look: &Reading) -> bool {
        if look.checks.is_empty() && !look.all_checks {
            return false;
        }
        let was = std::mem::take(&mut self.checks);
        let mut now = if look.all_checks {
            BTreeMap::new()
        } else {
            was.clone()
        };
        let mut turned_red = false;
        for (mark, &(seen, unknown)) in &look.checks {
            let before = was.get(mark).copied().unwrap_or_default();
            let new_to_us = if self.whole {
                0
            } else {
                seen.all.saturating_sub(before.all)
            };
            turned_red |= seen.failed > before.failed + new_to_us;
            // One that failed before can be among those that this look doesn't tell of.
            let hidden = if look.all_checks {
                unknown
            } else {
                unknown + before.all.saturating_sub(seen.all)
            };
            let failed = before.failed.min(seen.failed + hidden).max(seen.failed);
            let all = if look.all_checks {
                seen.all
            } else {
                seen.all.max(before.all)
            };
            now.insert(mark.clone(), Named { failed, all });
        }
        self.whole |= look.all_checks;
        if self.whole {
            now.retain(|_, one| one.failed > 0 || one.all > 1);
        }
        self.checks = now;
        turned_red
    }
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
    asked: Asked,
    run: Uuid,
    comments: Option<u32>,
    /// With how many of each name have a result that we don't know.
    checks: BTreeMap<String, (Named, u32)>,
    all_checks: bool,
}

impl<'a> Reading<'a> {
    fn of(pull: &'a SeenPull, facts: &PullFacts, asked: Asked, run: Uuid) -> Self {
        let mut checks = BTreeMap::<String, (Named, u32)>::new();
        for check in &facts.details.checks {
            let mark = hex(&Sha256::digest(&check.name)[..8]);
            let (named, unknown) = checks.entry(mark).or_default();
            named.all += 1;
            named.failed += u32::from(check.result == CheckResult::Failed);
            *unknown += u32::from(check.result == CheckResult::Unknown);
        }
        Self {
            pull,
            asked,
            run,
            comments: facts.details.comments,
            checks,
            all_checks: facts.checks_complete,
        }
    }

    /// What is told after this look, how many comments are new, and whether a check turned red.
    fn after(&self, before: Option<Told>, now: Ms) -> (Told, u32, bool) {
        let mut told = before.unwrap_or_default();
        if now.saturating_sub(self.pull.created_at) <= JUST_OPENED {
            told.comments.get_or_insert(0);
            told.whole |= told.checks.is_empty();
        }
        let comments = self.comments.map_or(0, |count| told.count(count, self));
        let turned_red = told.check(self);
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
