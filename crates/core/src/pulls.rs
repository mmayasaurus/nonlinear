//! What Nonlinear knows of the pull requests in the linked repositories. The server asks
//! GitHub, and hands what it saw to `saw_pulls`. `pull_ids.rs` says which issues each one is
//! about, and `pull_moves.rs` what it does to them.
//!
//! A repository goes by GitHub's own number for it. Its name can change, and then somebody
//! else can take the old one.
//!
//! Titles and branches are texts from outside. They are never in the history, and only kept
//! for as long as the pull request belongs to an issue: a branch is often called like its
//! issue, and nothing of that may be left once the issue was removed for good.

use std::collections::{BTreeSet, HashMap};
use std::sync::{Arc, PoisonError};

use nonlinear_wire::{PullKind, PullMark, PullState, PullView, as_seen};
use rusqlite::{Connection, OptionalExtension, Rows, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::history::one;
use crate::inbox::{self, About};
use crate::issues::{is_there, known_issue};
use crate::pull_ids::named_in;
use crate::pull_moves::{Changed, Counts, follow, is_its_branch, moves_issues_of};
use crate::store::SYSTEM;
use crate::things::Thing;
use crate::{CoreError, Field, InboxKind, Ms, Store, Tx, What};

/// How much of a title and of a branch's name is kept, in characters. GitHub allows 256 for a
/// title.
const TEXT: usize = 500;

/// How many marks a row has at most.
const IN_A_ROW: usize = 10;

/// What the history says of one that came to name an issue when it was merged already. It is
/// shown there, and never counts for the issue: its tie is "related", as if somebody had said so.
const LATE: &str = "merged before";
pub(crate) const LINKS_CHANGED: &str = "approval expired after link change";

/// Only a look made by this running store can tell the time at an exchange.
pub(crate) struct GitHubTime {
    clock: Arc<dyn crate::Clock>,
    at: Ms,
    awake: Ms,
    elapsed: Ms,
}

impl std::fmt::Debug for GitHubTime {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("GitHubTime")
            .field("at", &self.at)
            .finish_non_exhaustive()
    }
}

impl GitHubTime {
    pub(crate) fn now(&self) -> Option<Ms> {
        let (awake, elapsed) = self.clock.elapsed();
        // GitHub's clock keeps going during sleep. Only awake time ages the reading.
        (awake - self.awake < 3_600_000).then(|| self.at.saturating_add(elapsed - self.elapsed))
    }
}

/// What GitHub said about a linked repository in one look.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RepoSeen {
    /// The name that it was asked by, which is how its teams have it.
    pub linked_as: String,
    /// When GitHub gave the first answer of this look, by GitHub's own clock.
    pub answered_at: Ms,
    /// How far the Mac's clock is ahead of GitHub's, at least. Nothing if the answers didn't
    /// say. Then nobody can tell what came first, and nothing is moved.
    pub ahead: Option<Ms>,
    /// The last complete look, by the Mac's clock and by GitHub's if known.
    pub last_look: Option<(Ms, Option<Ms>)>,
    /// All that are open were asked for, and not only what changed. A team that has linked the
    /// repository while somebody looked waits for such a look.
    pub whole: bool,
    /// Nothing if it has no pull request yet. Then GitHub says nothing about it either.
    pub facts: Option<RepoFacts>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RepoFacts {
    /// GitHub's own number for it.
    pub github_id: i64,
    /// What it is called today.
    pub name: String,
    pub private: bool,
    pub default_branch: String,
}

/// A pull request as GitHub gives it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SeenPull {
    pub work: crate::SeenWork,
    pub number: u32,
    pub title: String,
    pub body: String,
    pub branch: String,
    /// The branch directly below it.
    pub base: String,
    /// Where the whole stack goes, if GitHub named a stack.
    pub stack_base: Option<String>,
    pub commit: String,
    pub state: PullState,
    /// The repository that its branch is in. Nothing if that is gone.
    pub from: Option<String>,
    /// GitHub says that a person has opened it. Otherwise it was a program, or nobody knows.
    pub by_a_person: bool,
    pub created_at: Ms,
    pub merged_at: Option<Ms>,
    /// When it was closed, also by a merge.
    pub closed_at: Option<Ms>,
    /// When anything about it changed, such as a comment. It says nothing about when its state
    /// did.
    pub updated_at: Ms,
}

/// An issue that was moved because of a pull request, and the kinds of its two statuses.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Followed {
    pub issue: String,
    pub pull: u32,
    pub from: String,
    pub to: String,
}

/// A repository that some team has linked.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RepoToAsk {
    pub name: String,
    /// A team has it that didn't at the last look, so all that are open have to be seen again.
    pub whole: bool,
    /// A team that uses this repository has a live claim.
    pub active: bool,
    /// All that changed before this has been seen, by GitHub's clock. Nothing if nobody has
    /// ever looked.
    pub known_until: Option<Ms>,
    /// A check may finish without advancing the pull request's updatedAt.
    pub waiting_since: Option<Ms>,
    pub trust_push: bool,
}

pub use nonlinear_wire::is_repo_name;

impl Store {
    /// The repositories that the teams have linked, each once. Those of a team in the trash
    /// don't count.
    pub fn repos_to_ask(&self) -> Result<Vec<RepoToAsk>, CoreError> {
        self.read(|conn| {
            let mut statement = conn.prepare(
                "SELECT chosen.value,
                     (SELECT max(linked_at, coalesce(
                             (SELECT max(updated_at) FROM pull_requests WHERE repo_id = repos.id), 0))
                         FROM repo_teams JOIN repos ON repos.id = repo_id
                         WHERE team_id = teams.id AND linked_at IS NOT NULL
                             AND repos.name = chosen.value),
                     EXISTS(SELECT 1 FROM claims JOIN issues i ON i.id=claims.issue_id
                         WHERE claims.ended_at IS NULL AND i.team_id=teams.id AND i.trashed_at IS NULL),
                     (SELECT min(p.updated_at) FROM pull_requests p
                       JOIN repos r ON r.id=p.repo_id
                       JOIN repo_teams rt ON rt.repo_id=r.id AND rt.team_id=teams.id
                       WHERE r.name=chosen.value AND rt.linked_at IS NOT NULL
                         AND p.state='merged' AND p.into_default AND p.counts_here
                         AND p.merged_at <= ?1 AND (teams.merge_rules->>'wait_hours' IS NULL
                           OR p.merged_at >= ?1 - 3600000 * (teams.merge_rules->>'wait_hours'))
                         AND teams.merge_rules->>'$.on_pull.merged' <> 'leave'
                         AND (p.checks IS NULL OR (json_extract(p.checks,'$[1]')=0
                           AND json_extract(p.checks,'$[2]')>0))
                         AND EXISTS(SELECT 1 FROM issue_pulls ip WHERE ip.pull_id=p.id
                             AND ip.kind='finishes' AND ip.issue_id IN
                               (SELECT i.id FROM issues i JOIN statuses s ON s.id=i.status_id
                                WHERE i.team_id=teams.id AND i.trashed_at IS NULL AND s.kind='needs_check'
                                AND NOT EXISTS(SELECT 1 FROM claims c WHERE c.issue_id=i.id AND c.ended_at IS NULL)))),
                     EXISTS(SELECT 1 FROM repos WHERE name=chosen.value AND trust_push)
                 FROM teams, json_each(teams.repos) chosen
                 WHERE teams.trashed_at IS NULL ORDER BY teams.id, chosen.key",
            )?;
            let now = self.now();
            let mut rows = statement.query([now])?;
            let mut all: Vec<RepoToAsk> = Vec::new();
            while let Some(row) = rows.next()? {
                let (name, known_until): (String, Option<Ms>) = (row.get(0)?, row.get(1)?);
                let active: bool = row.get(2)?;
                let waiting_since: Option<Ms> = row.get(3)?;
                let there = all
                    .iter_mut()
                    .find(|one| one.name.eq_ignore_ascii_case(&name));
                match there {
                    Some(there) => {
                        there.active |= active;
                        there.waiting_since = there.waiting_since.into_iter().chain(waiting_since).min();
                        there.whole |= known_until.is_none();
                        there.known_until = there.known_until.max(known_until);
                    }
                    None => all.push(RepoToAsk {
                        name,
                        whole: known_until.is_none(),
                        active,
                        known_until,
                        waiting_since,
                        trust_push: row.get(4)?,
                    }),
                }
            }
            Ok(all)
        })
    }

    /// Pair even an unchanged answer's date with the clocks from before the question.
    pub fn measured_github_time(&self, date: Ms, (awake, elapsed): (Ms, Ms)) {
        let reading = GitHubTime {
            clock: self.clock(),
            // GitHub gives whole seconds. Err on the late side so old news stays old.
            at: date.saturating_add(1000),
            awake,
            elapsed,
        };
        *self
            .github_time
            .lock()
            .unwrap_or_else(PoisonError::into_inner) = Some(reading);
    }

    /// Notes what GitHub said about a repository and its pull requests, ties each to the
    /// issues that it names, and moves those along. Whatever is known already changes nothing,
    /// so the same can come as often as it likes and in any order.
    ///
    /// `seen` has to be all that changed since `RepoToAsk::known_until`, and with
    /// `RepoToAsk::whole` also all that are open. Half of it would be taken for all.
    ///
    /// Refused as `NotFound` if GitHub gives another repository under this name than the one
    /// that was linked.
    pub fn saw_pulls(
        &self,
        repo: &RepoSeen,
        seen: &[SeenPull],
    ) -> Result<Vec<Followed>, CoreError> {
        loop {
            // Nearly always there is nothing new, and then nothing is written.
            let look = self.read(|conn| Look::at(conn, repo, seen))?;
            if look.tells() {
                let followed = self.write(&SYSTEM, "saw_pulls", &(), |tx| {
                    self.takes_changes()?;
                    let look = Look::at(tx.conn, repo, seen)?;
                    look.tells().then(|| look.save(tx, self)).transpose()
                })?;
                if let Some(followed) = followed {
                    return Ok(followed);
                }
            } else if look.notes(repo) {
                // Nobody is shown any of this, so the history has no line for it.
                let noted = self.without_history(|tx| {
                    self.takes_changes()?;
                    let look = Look::at(tx.conn, repo, seen)?;
                    (!look.tells()).then(|| look.note(tx)).transpose()
                })?;
                if noted.is_some() {
                    return Ok(Vec::new());
                }
            } else {
                return Ok(Vec::new());
            }
            // Somebody has changed something since the first look, and it has to be saved in the
            // other way now. Nobody brings the same again, so it is looked at once more.
        }
    }
}

// ---- One look ----

/// A team that has the repository.
struct Linked {
    team: i64,
    prefix: String,
    /// What was closed before this doesn't count for it.
    since: Ms,
    /// It had the repository at the last look already.
    is_known: bool,
}

/// A repository as the database has it.
#[derive(Debug, Clone, PartialEq, Eq)]
struct RepoRow {
    id: i64,
    github_id: Option<i64>,
    name: String,
    private: bool,
    default_branch: Option<String>,
}

/// What is there, beside what was seen. It only reads.
struct Look<'a> {
    repo: &'a RepoSeen,
    teams: Vec<Linked>,
    row: Option<RepoRow>,
    pulls: Vec<Pull<'a>>,
    first_time: bool,
}

/// One pull request that isn't as it was, or that is new.
struct Pull<'a> {
    default_changed: bool,
    work_changed: bool,
    seen: &'a SeenPull,
    was: Option<PullRow>,
    now: Now,
    /// The issues that it is tied to by now, and before.
    ties: Vec<Tie>,
    /// It was closed before anybody here looked at the repository, so it moves nothing.
    is_old: bool,
    times: Times,
}

/// A move by hand has a local time. Going back has a GitHub time.
/// Keep both readings, since one pull can name issues of both kinds.
#[derive(Debug, Clone, Copy, Default)]
pub(crate) struct When {
    pub mac: Option<Ms>,
    pub github: Option<Ms>,
}

impl When {
    fn latest(self, other: Self) -> Self {
        Self {
            mac: self.mac.max(other.mac),
            github: self.github.max(other.github),
        }
    }
}

/// When something happened to a pull request. Where GitHub doesn't say, it
/// is the last moment at which it surely hadn't happened yet. Nothing if nobody can tell.
#[derive(Clone, Copy, Default)]
struct Times {
    /// It became ready to be looked at.
    ready: When,
    merged: When,
    /// It was closed, became a draft again, or lost the ID of an issue.
    left: When,
    /// The last time that everything about it was as it is stored.
    as_it_was: Option<Ms>,
}

/// What is stored of a pull request, apart from its number.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Now {
    counts_here: bool,
    other_board: bool,
    checks: Option<String>,
    files: Option<String>,
    author_id: Option<String>,
    login: Option<String>,
    viewer: bool,
    title: String,
    branch: String,
    state: PullState,
    into_default: bool,
    stacked: bool,
    from_outside: bool,
    by_a_person: bool,
}

impl Now {
    /// How it counts for an issue that it finishes.
    fn counts(&self, conn: &Connection, issue: i64) -> Result<Counts, CoreError> {
        if !self.counts_here {
            return Ok(Counts::NotYet);
        }
        let is_own = self.by_a_person || is_its_branch(conn, &self.branch, issue)?;
        let only_shown = self.from_outside || !is_own;
        Ok(Counts::of(self.state, self.into_default, only_shown))
    }
}

struct PullRow {
    id: i64,
    approved: Option<String>,
    now: Now,
    commit: String,
    /// By GitHub's clock.
    updated_at: Ms,
    ready_at: When,
    merged_at: When,
}

/// A missing ID and an explicit "Ignore" are different. Only the latter has a row.
struct Tie {
    issue: i64,
    before: Option<PullKind>,
    now: Option<PullKind>,
    by_hand: bool,
}

impl Tie {
    fn shown(&self) -> bool {
        self.now.is_some_and(|kind| kind != PullKind::Not)
    }
}

impl Pull<'_> {
    /// There is something about it that somebody is shown.
    fn tells(&self) -> bool {
        self.was.is_none() || self.ties.iter().any(|tie| tie.before != tie.now) || self.is_another()
    }

    fn approval_expired(&self) -> bool {
        self.was.as_ref().is_some_and(|old| {
            !self.default_changed // A change for the whole repository is recorded in Look::save.
                && old.approved.is_some()
                && (self.work_changed
                    || old.commit != self.seen.commit
                    || !self.now.into_default
                    || self.now.stacked
                    || self.now.from_outside)
        })
    }

    /// It was there before, and what is shown of it isn't as it was.
    fn is_another(&self) -> bool {
        self.was.as_ref().is_some_and(|was| {
            self.state_changed()
                || self.approval_expired()
                || self.now.into_default != was.now.into_default
                || (self.now.state == PullState::Open && self.now.stacked != was.now.stacked)
                || self.now.title != was.now.title
                || self.now.files != was.now.files
                || self.now.checks != was.now.checks
                || self.now.author_id != was.now.author_id
                || self.now.login != was.now.login
                || self.now.counts_here != was.now.counts_here
                || self.now.viewer != was.now.viewer
                || self.now.other_board != was.now.other_board
                || self.now.branch != was.now.branch
                || self.now.from_outside != was.now.from_outside
        })
    }

    /// Learning where a merge went can finish the issue too.
    fn state_changed(&self) -> bool {
        self.was.as_ref().is_some_and(|was| {
            self.now.state != was.now.state
                || (self.now.state == PullState::Merged
                    && self.now.into_default != was.now.into_default)
        })
    }

    fn differs(&self) -> bool {
        let same = |was: &PullRow| {
            was.now.into_default == self.now.into_default
                && was.now.stacked == self.now.stacked
                && was.commit == self.seen.commit
        };
        self.tells() || self.default_changed || !self.was.as_ref().is_some_and(same)
    }
}

impl<'a> Look<'a> {
    fn at(
        conn: &Connection,
        repo: &'a RepoSeen,
        seen: &'a [SeenPull],
    ) -> Result<Look<'a>, CoreError> {
        let row = row_of(conn, repo)?;
        let teams = linked(conn, repo, row.as_ref())?;
        let mut look = Look {
            repo,
            teams,
            row,
            pulls: Vec::new(),
            first_time: repo.ahead.is_some()
                && conn.query_row(
                    "SELECT EXISTS(SELECT 1 FROM settings WHERE key = 'pulls.github' AND value = '')",
                    [],
                    |r| r.get(0),
                )?,
        };
        let mut numbers = BTreeSet::new();
        for pull in seen {
            // GitHub gives the same one twice if it changes while somebody goes through the
            // pages. The first one is the newest.
            if numbers.insert(pull.number) {
                look.pulls.extend(look.pull(conn, pull)?);
            }
        }
        Ok(look)
    }

    /// Nothing if it is as it was, or was over before the repository was linked.
    fn pull(&self, conn: &Connection, seen: &'a SeenPull) -> Result<Option<Pull<'a>>, CoreError> {
        // Without these nobody can tell where it is from and where it goes.
        let Some(facts) = &self.repo.facts else {
            return Ok(None);
        };
        let was = match &self.row {
            Some(row) => pull_row(conn, row.id, seen.number)?,
            None => None,
        };
        // GitHub answers from more than one computer, and one of them can be behind.
        let is_older = |was: &PullRow| was.updated_at > seen.updated_at;
        // An edited or re-used branch can’t lend a later head’s checks
        // to the commit that was actually merged.
        if was.as_ref().is_some_and(|old| {
            is_older(old)
                || (old.now.state == PullState::Merged
                    && !old.commit.is_empty()
                    && old.commit != seen.commit
                    && seen.state == PullState::Merged)
        }) {
            return Ok(None);
        }
        let is_over = matches!(seen.state, PullState::Merged | PullState::Closed);
        let over_at = seen.merged_at.or(seen.closed_at).unwrap_or(seen.updated_at);
        let over_at = is_over.then_some(over_at);
        let counts_for = |team: &Linked| over_at.is_none_or(|at| at > team.since);
        let is_old = !self.teams.iter().any(counts_for);
        if is_old && was.is_none() {
            return Ok(None);
        }
        let from = seen.from.as_deref();
        let from_outside = from.is_none_or(|from| !from.eq_ignore_ascii_case(&facts.name));
        let (ties, work_changed) = self.ties(conn, seen, from_outside, was.as_ref(), counts_for)?;
        let is_tied = ties.iter().any(Tie::shown);
        let text = |text: &str| match is_tied {
            true => clean(text),
            false => String::new(),
        };
        let previous = was.as_ref().map(|row| &row.now);
        let (into_default, stacked) = match (previous, &seen.stack_base) {
            // The main branch can get another name. Only a stack that tells us a
            // different destination gives us a reason to judge an old merge again.
            (Some(old), stack)
                if old.state == PullState::Merged
                    && (old.stacked || stack.as_ref().is_none_or(|base| base == &seen.base)) =>
            {
                (old.into_default, old.stacked || stack.is_some())
            }
            // Only a PR directly targeting the default can be approved. Keep the
            // stack destination for issue transitions even when it targets a lower PR.
            (_, Some(base)) => (base == &facts.default_branch, true),
            // GitHub may leave the stack out at the merge. The pull request can
            // still name the branch below it, or name the main branch directly.
            (Some(old), None)
                if seen.state == PullState::Merged
                    && old.stacked
                    && matches!(old.state, PullState::Open | PullState::Draft) =>
            {
                // This is only remembered: what GitHub says of the stack later goes before it.
                (seen.base == facts.default_branch || old.into_default, false)
            }
            _ => (seen.base == facts.default_branch, false),
        };
        let (counts_here, other_board) =
            seen.work
                .counts(conn, self.row.as_ref().map(|r| r.id), &seen.body)?;
        let now = Now {
            counts_here,
            other_board,
            checks: crate::merged::checks(seen)?,
            files: if is_tied {
                seen.work
                    .files
                    .as_ref()
                    .map(serde_json::to_string)
                    .transpose()?
            } else {
                None
            },
            author_id: seen.work.author_id.clone(),
            login: seen.work.login.clone(),
            viewer: seen.work.viewer,
            title: text(&seen.title),
            branch: text(&seen.branch),
            state: seen.state,
            into_default,
            stacked,
            from_outside,
            by_a_person: seen.by_a_person,
        };
        let times = self.times(seen, was.as_ref(), is_old);
        let pull = Pull {
            work_changed,
            default_changed: self
                .row
                .as_ref()
                .is_some_and(|row| row.default_branch.as_ref() != Some(&facts.default_branch)),
            seen,
            was,
            now,
            ties,
            is_old,
            times,
        };
        Ok(pull.differs().then_some(pull))
    }

    fn times(&self, seen: &SeenPull, was: Option<&PullRow>, is_old: bool) -> Times {
        let both = |at: Ms| When {
            mac: self.repo.ahead.map(|ahead| at + ahead),
            github: self.repo.ahead.map(|_| at),
        };
        // It was as it is stored when that was written, and also at the last look.
        let last = self.repo.last_look.map(|(mac, github)| When {
            mac: Some(mac),
            github,
        });
        let as_it_was = was
            .map(|was| both(was.updated_at).latest(last.unwrap_or_default()))
            .unwrap_or_default();
        let since = both(seen.created_at).latest(as_it_was);
        let before = was.map(|was| was.now.state);
        Times {
            ready: match (before, was) {
                (Some(PullState::Open), Some(was)) => was.ready_at,
                _ => since,
            },
            merged: match (before, was) {
                (Some(PullState::Merged), Some(was)) => was.merged_at,
                // What happened while nobody had it linked never counts.
                _ if is_old => When::default(),
                _ => seen.merged_at.map(both).unwrap_or_default(),
            },
            left: match seen.state {
                PullState::Closed if before != Some(PullState::Closed) => {
                    seen.closed_at.map(both).unwrap_or_default()
                }
                _ => since,
            },
            as_it_was: as_it_was.mac,
        }
    }

    fn ties(
        &self,
        conn: &Connection,
        seen: &SeenPull,
        from_outside: bool,
        was: Option<&PullRow>,
        counts_for: impl Fn(&Linked) -> bool,
    ) -> Result<(Vec<Tie>, bool), CoreError> {
        // Compare the work before writing the links. GitHub can change them and
        // report a merge in the same answer, even with an unchanged head.
        let work = |kind: Option<PullKind>| {
            kind.filter(|k| matches!(k, PullKind::Part | PullKind::Finishes))
        };
        let mut work_changed = false;
        let mut eligible = Vec::new();
        let mut named = HashMap::new();
        for (one, kind) in named_in(seen, from_outside) {
            // Whoever wrote it may have meant anything. What is no issue's ID says nothing.
            let (issue, shows) = match known_issue(conn, &one.id()) {
                Ok(found) => found,
                Err(CoreError::NotFound(_) | CoreError::Invalid(_)) => continue,
                Err(error) => return Err(error),
            };
            // An old ID and a new one can name the same issue.
            let said = named.entry(issue.id).or_insert(kind);
            *said = (*said).max(kind);
            let mut teams = self.teams.iter().filter(|team| team.prefix == one.prefix);
            if shows && teams.next().is_some_and(&counts_for) && !eligible.contains(&issue.id) {
                eligible.push(issue.id);
            }
        }
        let mut all = Vec::new();
        if let Some(was) = was {
            let sql = "SELECT ip.issue_id, ip.kind, ip.by IS NULL, i.team_id, i.trashed_at IS NULL
                FROM issue_pulls ip JOIN issues i ON i.id=ip.issue_id WHERE ip.pull_id = ?1";
            let mut statement = conn.prepare(sql)?;
            let mut rows = statement.query([was.id])?;
            while let Some(row) = rows.next()? {
                let issue = row.get(0)?;
                let word: String = row.get(1)?;
                let kind = PullKind::ALL
                    .into_iter()
                    .find(|kind| kind.word() == word)
                    .ok_or_else(|| {
                        CoreError::Internal("Unknown kind of link to a pull request.".into())
                    })?;
                let by_a_look: bool = row.get(2)?;
                let said = named.remove(&issue);
                // Whoever merged it saw the old words. Neither later edits nor a new
                // reading of the same words can change that, or a choice made by hand.
                let would_upgrade = said == Some(PullKind::Finishes)
                    && kind != PullKind::Finishes
                    && !eligible.contains(&issue);
                let now = if !by_a_look || was.now.state == PullState::Merged {
                    Some(kind)
                } else if would_upgrade {
                    // A new finishing link needs the same word on an eligible issue.
                    Some(if seen.state == PullState::Merged {
                        PullKind::Related
                    } else {
                        kind
                    })
                } else {
                    said
                };
                let team: i64 = row.get(3)?;
                if row.get::<_, bool>(4)?
                    && let Some(link) = self.teams.iter().find(|t| t.team == team)
                {
                    work_changed |= work(link.is_known.then_some(kind)) != work(now);
                }
                all.push(Tie {
                    issue,
                    before: Some(kind),
                    now,
                    by_hand: !by_a_look,
                });
            }
        }
        for issue in eligible {
            if let Some(kind) = named.remove(&issue) {
                work_changed |= work(Some(kind)).is_some();
                all.push(Tie {
                    issue,
                    before: None,
                    now: Some(kind),
                    by_hand: false,
                });
            }
        }
        // As before, report new links first, then those that went, then those that stayed.
        all.sort_by_key(|tie| (tie.before.is_some(), tie.now.is_some()));
        Ok((all, work_changed))
    }

    /// The repository has another name than the one that is known here.
    fn new_name(&self) -> Option<&str> {
        let (row, facts) = (self.row.as_ref()?, self.repo.facts.as_ref()?);
        (!row.name.is_empty() && row.name != facts.name).then_some(&facts.name)
    }

    /// A team has it under a name that isn't its own any more.
    fn is_linked_by_an_old_name(&self) -> bool {
        self.repo.facts.as_ref().is_some_and(|facts| {
            is_repo_name(&facts.name) && !facts.name.eq_ignore_ascii_case(&self.repo.linked_as)
        })
    }

    fn new_default(&self) -> Option<(i64, &str, &str)> {
        let row = self.row.as_ref()?;
        let old = row.default_branch.as_deref()?;
        let new = self.repo.facts.as_ref()?.default_branch.as_str();
        (old != new).then_some((row.id, old, new))
    }

    /// Whether the history gets something to say.
    fn tells(&self) -> bool {
        // Nobody has linked it any more by now.
        !self.teams.is_empty()
            && (self.new_default().is_some()
                || self.new_name().is_some()
                || self.is_linked_by_an_old_name()
                || self.pulls.iter().any(Pull::tells))
    }

    /// Whether there is something to note that nobody is shown.
    fn notes(&self, repo: &RepoSeen) -> bool {
        let as_it_is = |row: &RepoRow| *row == RepoRow::from(repo, row.id, Some(row));
        !self.teams.is_empty()
            && (self.first_time
                || !self.pulls.is_empty()
                || self.teams.iter().any(|team| !team.is_known)
                || !self.row.as_ref().is_some_and(as_it_is))
    }

    /// Saves what nobody is shown, and gives back the repository's number here.
    fn note(&self, tx: &Tx) -> Result<i64, CoreError> {
        let conn = tx.conn;
        if self.first_time {
            conn.execute(
                "UPDATE settings SET value = ?1 WHERE key = 'pulls.github' AND value = ''",
                [self.repo.answered_at],
            )?;
        }
        let row = RepoRow::from(self.repo, 0, self.row.as_ref());
        let id = match &self.row {
            Some(was) => {
                if was.default_branch != row.default_branch {
                    // Other pages may arrive much later. Re-establish each target only
                    // when the pull request itself has been seen on the new default.
                    conn.execute(
                        "UPDATE pull_requests SET approved=NULL,into_default=0
                        WHERE repo_id=?1 AND state IN ('open','draft')",
                        [was.id],
                    )?;
                }
                conn.execute(
                    "UPDATE repos SET github_id = ?1, name = ?2, private = ?3, default_branch = ?4
                     WHERE id = ?5",
                    params![
                        row.github_id,
                        row.name,
                        row.private,
                        row.default_branch,
                        was.id
                    ],
                )?;
                was.id
            }
            None => {
                conn.execute(
                    "INSERT INTO repos(github_id, name, private, default_branch)
                     VALUES(?1, ?2, ?3, ?4)",
                    params![row.github_id, row.name, row.private, row.default_branch],
                )?;
                conn.last_insert_rowid()
            }
        };
        for team in self.teams.iter().filter(|team| !team.is_known) {
            conn.execute(
                "INSERT INTO repo_teams(team_id, repo_id, linked_at) VALUES(?1, ?2, ?3)
                 ON CONFLICT(team_id, repo_id) DO UPDATE SET linked_at = excluded.linked_at",
                params![team.team, id, team.since],
            )?;
            crate::git_work::check_team_links(conn, team.team)?;
        }
        for pull in &self.pulls {
            pull.store(tx, id)?;
        }
        Ok(id)
    }

    fn save(&self, tx: &Tx, store: &Store) -> Result<Vec<Followed>, CoreError> {
        if let Some((repo, old, new)) = self.new_default() {
            // This is one repository change, even when GitHub answers in pages.
            // Report all approvals together, before note invalidates them.
            let side = |branch: &str| json!({"repo": repo, "branch": branch});
            tx.event("repo.default_branch", None, side(old), side(new))?;
            let mut q = tx.conn.prepare(&format!(
                "SELECT p.id,p.number,p.state,ip.issue_id FROM pull_requests p
                 LEFT JOIN issue_pulls ip ON ip.pull_id=p.id AND ip.kind<>'not'
                 WHERE p.repo_id=?1 AND p.state IN ('open','draft') AND {}",
                crate::git_work::approved("p")
            ))?;
            let mut rows = q.query([repo])?;
            while let Some(row) = rows.next()? {
                let number: u32 = row.get(1)?;
                let before = json!({"pull":row.get::<_,i64>(0)?, "repo":repo, "number":number, "state":row.get::<_,String>(2)?});
                let mut after = before.clone();
                after["what"] = json!("approval expired");
                tx.event("pull.change", row.get(3)?, before, after)?;
            }
        }
        let repo = self.note(tx)?;
        if let (Some(row), Some(name)) = (&self.row, self.new_name()) {
            tx.event(
                "repo.name",
                None,
                json!({ "repo": repo, "name": row.name }),
                json!({ "repo": repo, "name": name }),
            )?;
        }
        if self.is_linked_by_an_old_name() {
            self.rename(tx, &self.repo.linked_as, &self.teams)?;
        }
        // Whoever has it by the name that was known here until now means this one too. Under
        // that name somebody else's would be taken for it.
        if let (Some(row), Some(new)) = (&self.row, self.new_name())
            && is_repo_name(new)
            && !row.name.eq_ignore_ascii_case(new)
        {
            let by_the_old_name = RepoSeen {
                linked_as: row.name.clone(),
                // A team that has linked that name since the last look may mean the other one.
                whole: false,
                ..self.repo.clone()
            };
            let teams = linked(tx.conn, &by_the_old_name, Some(row))?;
            self.rename(tx, &row.name, &teams)?;
            rename_in_the_trash(tx.conn, row, new)?;
        }
        let mut changed: Vec<Changed> = Vec::new();
        for pull in &self.pulls {
            pull.save(tx, store, repo, &mut changed)?;
        }
        // Only now, because all pull requests of an issue count together.
        let mut followed = Vec::new();
        for one in &changed {
            followed.extend(follow(tx, one, self.first_time)?);
        }
        let paths: Vec<_> = self
            .pulls
            .iter()
            .filter(|p| {
                p.now.files.is_some()
                    && p.was
                        .as_ref()
                        .is_none_or(|old| old.now.files != p.now.files)
            })
            .flat_map(|p| p.ties.iter())
            .filter(|t| matches!(t.now, Some(PullKind::Part | PullKind::Finishes)))
            .map(|t| t.issue)
            .collect();
        crate::overlaps::warn(tx.conn, &paths, true)?;
        Ok(followed)
    }

    /// These teams have it under its new name from now on. Nobody would hear of the repository
    /// again otherwise once somebody else took the old one.
    fn rename(&self, tx: &Tx, old: &str, teams: &[Linked]) -> Result<(), CoreError> {
        let Some(facts) = &self.repo.facts else {
            return Ok(());
        };
        for team in teams {
            let thing = Thing::find(tx.conn, &What::Team(team.prefix.clone()))?;
            let sql = "SELECT repos FROM teams WHERE id = ?1";
            let before: String = tx.conn.query_row(sql, [team.team], |r| r.get(0))?;
            let before: Vec<String> = serde_json::from_str(&before)?;
            let after = json!(with_new_name(&before, old, &facts.name));
            thing.store(tx, "repos", &after)?;
            let said = thing.said().field(Field::Repos, json!(before), after);
            said.save(tx, "team.repos")?;
        }
        Ok(())
    }
}

/// A team's repositories, each once, with another name for one of them.
fn with_new_name<'a>(before: &'a [String], old: &str, new: &'a str) -> Vec<&'a str> {
    let mut after: Vec<&str> = Vec::new();
    for name in before {
        let is_it = name.eq_ignore_ascii_case(old);
        let name = if is_it { new } else { name };
        if !after.iter().any(|there| there.eq_ignore_ascii_case(name)) {
            after.push(name);
        }
    }
    after
}

/// A team in the trash can come back, and has to mean the same repository then. Nobody is told
/// of it: what is in there can't be looked at.
fn rename_in_the_trash(conn: &Connection, repo: &RepoRow, new: &str) -> Result<(), CoreError> {
    let mut statement = conn.prepare(
        "SELECT id, repos FROM teams WHERE trashed_at IS NOT NULL
             AND id IN (SELECT team_id FROM repo_teams WHERE repo_id = ?1)",
    )?;
    let teams: Vec<(i64, String)> = statement
        .query_map([repo.id], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?;
    for (team, before) in teams {
        let before: Vec<String> = serde_json::from_str(&before)?;
        let after = json!(with_new_name(&before, &repo.name, new)).to_string();
        conn.execute(
            "UPDATE teams SET repos = ?1 WHERE id = ?2",
            params![after, team],
        )?;
    }
    Ok(())
}

impl RepoRow {
    /// As it is to be, by what GitHub said and by what is known already.
    fn from(repo: &RepoSeen, id: i64, was: Option<&RepoRow>) -> RepoRow {
        match (&repo.facts, was) {
            (Some(facts), _) => RepoRow {
                id,
                github_id: Some(facts.github_id),
                name: facts.name.clone(),
                private: facts.private,
                default_branch: Some(facts.default_branch.clone()),
            },
            (None, Some(was)) => RepoRow { id, ..was.clone() },
            (None, None) => RepoRow {
                id,
                github_id: None,
                name: repo.linked_as.clone(),
                private: true,
                default_branch: None,
            },
        }
    }
}

impl Pull<'_> {
    /// Its row, and what it is tied to. Gives back its number here.
    fn store(&self, tx: &Tx, repo: i64) -> Result<i64, CoreError> {
        let conn = tx.conn;
        let now = &self.now;
        conn.execute(
            "INSERT INTO pull_requests(repo_id, number, title, branch, state, into_default,
                 from_outside, by_a_person, commit_id, updated_at, ready_at, merged_at,
                 github_ready, github_merged, stacked)
             VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)
             ON CONFLICT(repo_id, number) DO UPDATE SET title = excluded.title,
                 branch = excluded.branch, state = excluded.state,
                 into_default = excluded.into_default, stacked = excluded.stacked,
                 from_outside = excluded.from_outside,
                 by_a_person = excluded.by_a_person,
                 commit_id = excluded.commit_id, updated_at = excluded.updated_at,
                 ready_at = excluded.ready_at, merged_at = excluded.merged_at,
                 github_ready = excluded.github_ready, github_merged = excluded.github_merged",
            params![
                repo,
                self.seen.number,
                now.title,
                now.branch,
                now.state.word(),
                now.into_default,
                now.from_outside,
                now.by_a_person,
                self.seen.commit,
                self.seen.updated_at,
                self.times.ready.mac,
                self.times.merged.mac,
                self.times.ready.github,
                self.times.merged.github,
                now.stacked,
            ],
        )?;
        let pull: i64 = conn.query_row(
            "SELECT id FROM pull_requests WHERE repo_id = ?1 AND number = ?2",
            params![repo, self.seen.number],
            |r| r.get(0),
        )?;
        conn.execute("UPDATE pull_requests SET author_id=?1,author_login=?2,viewer=?3,other_board=?4,counts_here=?5,
            checks=?6,changed_files=?7 WHERE id=?8",
            params![now.author_id,now.login,now.viewer,now.other_board,now.counts_here,now.checks,now.files,pull])?;
        // Emptying can leave a choice without an earlier commit to compare with.
        if self
            .was
            .as_ref()
            .is_some_and(|was| !was.commit.is_empty() && was.commit != self.seen.commit)
        {
            // If nobody can tell since when, it can have been at any time.
            let after = self.times.as_it_was.unwrap_or_default();
            conn.execute(
                "INSERT INTO pull_commits(pull_id, after, seen_at) VALUES(?1, ?2, ?3)",
                [pull, after, tx.now],
            )?;
        }
        for tie in &self.ties {
            let issue = tie.issue;
            if let Some(mut kind) = tie.now {
                // A late link and a merge while the team had no repository must
                // never finish the issue, even after the team links it again.
                if !tie.by_hand
                    && kind == PullKind::Finishes
                    && (self.missed_merge(conn, repo, issue)? || self.is_late(conn, tie)?)
                {
                    kind = PullKind::Related;
                }
                if tie.before != Some(kind) {
                    conn.execute(
                        "INSERT INTO issue_pulls(issue_id, pull_id, kind) VALUES(?1, ?2, ?3)
                         ON CONFLICT(issue_id, pull_id) DO UPDATE SET kind = excluded.kind",
                        params![issue, pull, kind.word()],
                    )?;
                }
            } else {
                conn.execute(
                    "DELETE FROM issue_pulls WHERE issue_id = ?1 AND pull_id = ?2",
                    [issue, pull],
                )?;
            }
        }
        crate::git_work::expire_approval(conn, pull)?;
        Ok(pull)
    }

    fn after_merge(
        &self,
        tx: &Tx,
        store: &Store,
        repo: i64,
        issue: i64,
    ) -> Result<&'static str, CoreError> {
        use nonlinear_wire::{MergeHow, MergeWho};
        // No rule applies to another board or to a passing mention.
        if !self.now.counts_here
            || !self.ties.iter().any(|t| {
                t.issue == issue && matches!(t.now, Some(PullKind::Part | PullKind::Finishes))
            })
        {
            return Ok("merged");
        }
        let (team, github, default_branch): (i64, i64, String) = tx.conn.query_row(
            "SELECT i.team_id, r.github_id, r.default_branch FROM issues i JOIN repos r ON r.id=?1 WHERE i.id=?2",
            params![repo, issue],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )?;
        let rule = crate::git_work::rules(tx.conn, team)?;
        let head = &self.seen.commit;
        let approved = !self.default_changed
            && !self.approval_expired()
            && self.was.as_ref().and_then(|old| old.approved.as_ref()) == Some(head)
            && self.seen.base == default_branch;
        let how = self.seen.work.parents;
        Ok(if rule.who == MergeWho::Owner {
            "merged owner only"
        } else if rule.who == MergeWho::AfterYes && !approved {
            "merged without approval"
        } else if matches!(
            (rule.how, how),
            (MergeHow::Merge, Some(1)) | (MergeHow::Squash, Some(2..))
        ) {
            "merged other way"
        } else if store
            .pull_looks()
            .get(github, self.seen.number, head, PullState::Open)
            .is_some_and(|look| {
                self.times.merged.mac.map_or_else(
                    || {
                        look.for_team(tx.now, store.elapsed().1, rule.no_checks)
                            .verdict
                            != nonlinear_wire::PullVerdict::Clean
                    },
                    |at| !look.clean_at_merge(at, rule.no_checks),
                )
            })
            || self.seen.work.checks.is_some_and(|(ok, failed, running)| {
                failed > 0 || running > 0 || (ok == 0 && !rule.no_checks)
            })
        {
            "merged before clean"
        } else {
            "merged"
        })
    }

    /// Says what changed, once for each issue that it is about. The row is stored already.
    fn save(
        &self,
        tx: &Tx,
        store: &Store,
        repo: i64,
        changed: &mut Vec<Changed>,
    ) -> Result<(), CoreError> {
        if !self.tells() {
            return Ok(());
        }
        let number = self.seen.number;
        let pull: i64 = tx.conn.query_row(
            "SELECT id FROM pull_requests WHERE repo_id = ?1 AND number = ?2",
            params![repo, number],
            |r| r.get(0),
        )?;
        crate::relations::release_finished_waits(tx, pull, true)?;
        let side = |state: PullState| json!({ "pull": pull, "repo": repo, "number": number, "state": state });
        let (is, was) = (self.now.state, self.was.as_ref().map(|was| was.now.state));
        let say =
            |kind: &str, issue: Option<i64>, what: &str, missed: bool| -> Result<(), CoreError> {
                let mut after = side(is);
                after["what"] = if let Some(issue) = issue
                    && what == "merged"
                    && !missed
                    && !self.is_old
                    && was != Some(PullState::Merged)
                    && crate::issues::is_there(tx.conn, issue)?
                {
                    crate::reviews::merged(tx, issue, repo, &self.seen.branch, &self.seen.commit)?;
                    json!(self.after_merge(tx, store, repo, issue)?)
                } else {
                    json!(what)
                };
                if missed {
                    // The choice stays. Only this merge must stay out of later counts.
                    after["missed_merge"] = json!(true);
                }
                let before = match kind {
                    "pull.new" => Value::Null,
                    _ => side(was.unwrap_or(is)),
                };
                tx.event(kind, issue, before, after)?;
                // A merge can leave the issue in review while another pull request is open.
                if let Some(issue) = issue
                    && what == "merged"
                    && was != Some(PullState::Merged)
                {
                    inbox::tell(tx, InboxKind::PullMerged, About::issue(issue))?;
                }
                Ok(())
            };
        let mut changes = Vec::new();
        let mut told = false;
        for tie in &self.ties {
            let issue = tie.issue;
            let finishes = Some(PullKind::Finishes);
            let late = tie.now == finishes && self.is_late(tx.conn, tie)?;
            let kind = if late {
                Some(PullKind::Related)
            } else {
                tie.now
            };
            let (event, what) = match (tie.before, kind) {
                (None, Some(PullKind::Not)) | (Some(PullKind::Not), None) => continue,
                // A checker must know when the pull first appeared on the issue.
                (None, _) | (Some(PullKind::Not), _) if tie.shown() => {
                    ("pull.new", if late { LATE } else { self.how_it_is() })
                }
                (_, None) => ("pull.change", "untied"),
                // One line tells how it ended, even if the words changed at the same time.
                _ if tie.shown() && self.state_changed() => ("pull.change", self.what_changed()),
                (before, Some(kind)) if before != Some(kind) => {
                    let what = if kind == PullKind::Finishes && is == PullState::Closed {
                        self.how_it_is()
                    } else {
                        kind.word()
                    };
                    ("pull.change", what)
                }
                _ if tie.shown() && self.is_another() => ("pull.change", self.what_changed()),
                _ => continue,
            };
            let missed = tie.now == finishes && self.missed_merge(tx.conn, repo, issue)?;
            say(event, Some(issue), what, missed && tie.by_hand)?;
            if tie.before != kind
                && self.work_changed
                && is == PullState::Open
                && self.approval_expired()
            {
                say("pull.change", Some(issue), LINKS_CHANGED, false)?;
            }
            told = true;
            if missed || late || self.is_old {
                continue;
            }
            // Whether it said from the beginning that it finishes the issue is all the same, and
            // one that first counts at close never put the issue in review. Weaker words alone
            // move nothing: dropping a finishing link must not let an older merge end a claim.
            if tie.now == finishes && tie.before != finishes {
                changes.push((issue, None, Some(self.now.counts(tx.conn, issue)?)));
            } else if let Some(old) = self.was.as_ref().filter(|_| tie.before == finishes) {
                if tie.now == finishes
                    && was == Some(PullState::Merged)
                    && is == PullState::Merged
                    && self.now.counts_here
                    && old.now.counts_here
                    && self.now.checks != old.now.checks
                    && self.seen.commit == old.commit
                    && old
                        .now
                        .checks
                        .as_deref()
                        .map(serde_json::from_str::<(u32, u32, u32)>)
                        .transpose()?
                        .is_none_or(|(_, failed, running)| failed == 0 && running > 0)
                {
                    crate::pull_moves::late(tx, issue, pull, number)?;
                }
                let was = Some(old.now.counts(tx.conn, issue)?);
                if tie.now.is_none() {
                    changes.push((issue, was, None));
                } else if tie.now == finishes && self.state_changed() {
                    changes.push((issue, was, Some(self.now.counts(tx.conn, issue)?)));
                }
            }
        }
        if !told {
            match was {
                None => say("pull.new", None, self.how_it_is(), false)?,
                Some(_) if !self.is_another() => say("pull.change", None, "ignored issues", false)?,
                Some(_) => say("pull.change", None, self.what_changed(), false)?,
            }
        }
        for (issue, was, is) in changes {
            if !moves_issues_of(tx.conn, repo, issue, None)? {
                continue;
            }
            // One of a stranger or a program is only shown, until it is merged. And one that was
            // over before anybody saw it has changed nothing.
            let only_shown = is.or(was) == Some(Counts::NotYet);
            if only_shown || (was, is) == (None, Some(Counts::Closed)) {
                continue;
            }
            let ready = Some(Counts::Ready);
            // A merge is no reason to take anything back, whatever its times say.
            let is_away = is != ready && is != Some(Counts::Merged);
            let one = match changed.iter_mut().find(|one| one.issue == issue) {
                Some(there) => there,
                None => changed.push_mut(Changed {
                    issue,
                    pull: number,
                    ..Changed::default()
                }),
            };
            // Learning that a merge went elsewhere didn't open it for review again.
            if is == ready && was != Some(Counts::Merged) {
                one.ready_at = one.ready_at.latest(self.times.ready);
            }
            if is == Some(Counts::Draft) && was != Some(Counts::Draft) {
                one.draft_at = one.draft_at.latest(self.times.left);
            }
            if was == Some(Counts::Draft) && is_away {
                one.draft_closed_at = one.draft_closed_at.latest(self.times.left);
            }
            if was == ready && is_away {
                one.left_at = one.left_at.latest(self.times.left);
            }
        }
        Ok(())
    }

    /// Another team may have seen the merge while this one was away.
    fn missed_merge(&self, conn: &Connection, repo: i64, issue: i64) -> Result<bool, CoreError> {
        if self.now.state != PullState::Merged
            || self
                .was
                .as_ref()
                .is_some_and(|was| was.now.state == PullState::Merged)
        {
            return Ok(false);
        }
        Ok(!is_there(conn, issue)? || !moves_issues_of(conn, repo, issue, self.seen.merged_at)?)
    }

    /// Whoever opened it can write into it for ever, also after it was merged. Whoever merged
    /// it hasn't said yes to that. If it is from a copy or a program's, that holds as well for
    /// what was never seen before the merge. Only the branch of a program can't have come later.
    fn is_late(&self, conn: &Connection, tie: &Tie) -> Result<bool, CoreError> {
        let is_merged = |state: PullState| state == PullState::Merged;
        if !is_merged(self.now.state) || tie.before == Some(PullKind::Finishes) {
            return Ok(false);
        }
        let issue = tie.issue;
        let was = self.was.as_ref();
        if self.now.from_outside || was.is_some_and(|was| is_merged(was.now.state)) {
            return Ok(true);
        }
        Ok(!self.now.by_a_person && !is_its_branch(conn, &self.now.branch, issue)?)
    }

    /// For the first time that it is told, which can be long after it was opened.
    fn how_it_is(&self) -> &'static str {
        match self.now.state {
            PullState::Draft => "a draft",
            PullState::Open => "open",
            PullState::Merged => self.where_to(),
            PullState::Closed => "closed",
        }
    }

    fn what_changed(&self) -> &'static str {
        if self.was.as_ref().is_some_and(|was| was.commit.is_empty()) {
            return self.how_it_is();
        }
        let was = self.was.as_ref().map(|was| was.now.state);
        match (was, self.now.state) {
            _ if self.approval_expired() && self.now.state == PullState::Open => {
                if self.work_changed {
                    LINKS_CHANGED
                } else {
                    "approval expired"
                }
            }
            _ if !self.state_changed()
                && self
                    .was
                    .as_ref()
                    .is_some_and(|old| old.now.counts_here != self.now.counts_here) =>
            {
                if self.now.counts_here {
                    "counts here"
                } else {
                    "no longer counts here"
                }
            }
            _ if !self.state_changed() => "other words",
            (Some(PullState::Draft), PullState::Open) => "ready",
            (_, PullState::Open) => "opened again",
            (_, PullState::Draft) => "a draft again",
            (_, PullState::Merged) => self.where_to(),
            (_, PullState::Closed) => "closed",
        }
    }

    fn where_to(&self) -> &'static str {
        match self.now.into_default {
            true => "merged",
            false => "merged elsewhere",
        }
    }
}

/// A line of the history about a pull request. Only what there is since says something.
pub(crate) fn about_a_pull(conn: &Connection, side: &Value) -> Result<Option<String>, CoreError> {
    let what = match side["what"].as_str() {
        Some("clean") => "passed all checks and reviews",
        Some("blocked") => "needs attention before it can merge",
        Some("waiting") => "is waiting for GitHub",
        Some("unknown") => "has an unknown merge status",
        Some("a draft") => "is a draft",
        Some("open") => "is open",
        Some("ready") => "is ready to be looked at",
        Some("opened again") => "was opened again",
        Some("a draft again") => "is a draft again",
        Some("merged") => "was merged",
        Some(what) if crate::merged::warning(what).is_some() => "was merged",
        Some("merged elsewhere") => "was merged, but not into the main branch",
        Some(LATE) => "names this issue now, and was merged already",
        Some("closed") => "was closed without being merged",
        Some("approval expired") => "needs approval again",
        Some(LINKS_CHANGED) => "needs approval again because its issue links changed",
        Some("counts here") => "now counts for this board",
        Some("no longer counts here") => "no longer counts for this board",
        Some("other words") => "has another title or comes from another branch",
        Some("ignored issues") => "has a different list of issues to ignore",
        Some("finishes") => "now finishes this issue when merged",
        Some("part") => "covers part of this issue",
        Some("related") => "is related to this issue",
        Some("not") => "no longer counts for this issue",
        Some("untied") => "doesn't name this issue any more",
        _ => return Ok(None),
    };
    let Some(number) = side["number"].as_i64() else {
        return Ok(None);
    };
    let sql = "SELECT name FROM repos WHERE id = ?1 AND name <> ''";
    let repo = side["repo"].as_i64().map(|repo| one(conn, sql, repo));
    let of = match repo.transpose()?.flatten() {
        Some(name) => format!(" of {name}"),
        None => String::new(),
    };
    let reason = side["what"]
        .as_str()
        .and_then(crate::merged::warning)
        .map(|words| format!(". {words}"))
        .unwrap_or_default();
    Ok(Some(format!("Pull request {number}{of} {what}{reason}")))
}

/// One line without anything that nobody sees, and not longer than it has to be.
pub(crate) fn clean(text: &str) -> String {
    let text: String = text
        .chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .collect();
    as_seen(&text).chars().take(TEXT).collect()
}

// ---- What is there ----

/// The row of the repository, if it has one.
fn row_of(conn: &Connection, repo: &RepoSeen) -> Result<Option<RepoRow>, CoreError> {
    let read = |condition: &str, value: &dyn rusqlite::ToSql| {
        let sql = format!(
            "SELECT id, github_id, name, private, default_branch FROM repos
             WHERE {condition} ORDER BY id DESC LIMIT 1"
        );
        let row = conn.query_row(&sql, [value], |r| {
            Ok(RepoRow {
                id: r.get(0)?,
                github_id: r.get(1)?,
                name: r.get(2)?,
                private: r.get(3)?,
                default_branch: r.get(4)?,
            })
        });
        row.optional()
    };
    let linked = "name = ?1 AND EXISTS(SELECT 1 FROM repo_teams
        WHERE repo_id = repos.id AND linked_at IS NOT NULL)";
    let linked = read(linked, &repo.linked_as)?;
    let Some(facts) = &repo.facts else {
        return Ok(linked);
    };
    let known = linked.as_ref().and_then(|row| row.github_id);
    if known.is_some_and(|known| known != facts.github_id) {
        return Err(CoreError::NotFound(format!(
            "GitHub has another repository under the name {} now, so nothing of it was taken. \
             Unlink it. If you want that one, link it after that.",
            repo.linked_as
        )));
    }
    Ok(read("github_id = ?1", &facts.github_id)?.or(linked))
}

/// The teams that have the repository under the name that it was asked by.
fn linked(
    conn: &Connection,
    repo: &RepoSeen,
    row: Option<&RepoRow>,
) -> Result<Vec<Linked>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT id, prefix,
             (SELECT linked_at FROM repo_teams WHERE team_id = teams.id AND repo_id = ?2)
         FROM teams WHERE trashed_at IS NULL AND EXISTS(
             SELECT 1 FROM json_each(teams.repos) WHERE value = ?1 COLLATE NOCASE)
         ORDER BY id",
    )?;
    let teams: Vec<Linked> = statement
        .query_map(params![repo.linked_as, row.map(|row| row.id)], |r| {
            let since: Option<Ms> = r.get(2)?;
            Ok(Linked {
                team: r.get(0)?,
                prefix: r.get(1)?,
                since: since.unwrap_or(repo.answered_at),
                is_known: since.is_some(),
            })
        })?
        .collect::<Result<_, _>>()?;
    let seen = |team: &Linked| team.is_known || repo.whole;
    Ok(teams.into_iter().filter(seen).collect())
}

fn pull_row(conn: &Connection, repo: i64, number: u32) -> Result<Option<PullRow>, CoreError> {
    let row = conn
        .query_row(
            &format!("SELECT id, title, branch, state, into_default, from_outside, by_a_person,
                 commit_id, updated_at, ready_at, merged_at, github_ready, github_merged, stacked,
                 counts_here,other_board,checks,changed_files,author_id,author_login,viewer,CASE WHEN {} THEN commit_id END
             FROM pull_requests WHERE repo_id = ?1 AND number = ?2", crate::git_work::approved("pull_requests")),
            params![repo, number],
            |r| {
                let state: String = r.get(3)?;
                let row = PullRow {
                    id: r.get(0)?,
                    approved: r.get(21)?,
                    now: Now {
                        counts_here: r.get(14)?,
                        other_board: r.get(15)?,
                        checks: r.get(16)?,
                        files: r.get(17)?,
                        author_id: r.get(18)?,
                        login: r.get(19)?,
                        viewer: r.get(20)?,
                        title: r.get(1)?,
                        branch: r.get(2)?,
                        // Put right below, where an error can say what is wrong.
                        state: PullState::Draft,
                        into_default: r.get(4)?,
                        stacked: r.get(13)?,
                        from_outside: r.get(5)?,
                        by_a_person: r.get(6)?,
                    },
                    commit: r.get(7)?,
                    updated_at: r.get(8)?,
                    ready_at: When {
                        mac: r.get(9)?,
                        github: r.get(11)?,
                    },
                    merged_at: When {
                        mac: r.get(10)?,
                        github: r.get(12)?,
                    },
                };
                Ok((row, state))
            },
        )
        .optional()?;
    let Some((mut row, state)) = row else {
        return Ok(None);
    };
    row.now.state = state_of(&state)?;
    Ok(Some(row))
}

/// A state as it is stored.
pub(crate) fn state_of(word: &str) -> Result<PullState, CoreError> {
    let mut all = PullState::ALL.into_iter();
    all.find(|state| state.word() == word).ok_or_else(|| {
        CoreError::Internal(format!(
            "The database has a pull request with the state \"{word}\", which Nonlinear doesn't \
             know."
        ))
    })
}

/// A move or trash changes the live links without changing the pull request.
pub(crate) fn issue_link_changed(tx: &Tx, issue: i64) -> Result<(), CoreError> {
    // Upgrade tests trash issues before the tables have waits or approvals.
    #[cfg(test)]
    if !tx.conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('relations') WHERE name='until_pull')",
        [],
        |row| row.get::<_, bool>(0),
    )? {
        return Ok(());
    }
    let mut q = tx.conn.prepare_cached(
        "SELECT pull_id FROM issue_pulls WHERE issue_id=?1
        UNION SELECT until_pull FROM relations WHERE from_id=?1 AND until_pull IS NOT NULL",
    )?;
    let pulls = q
        .query_map([issue], |row| row.get(0))?
        .collect::<Result<Vec<_>, _>>()?;
    for pull in pulls {
        crate::git_work::expire_approval(tx.conn, pull)?;
        crate::relations::release_finished_waits(tx, pull, true)?;
    }
    Ok(())
}

/// The repositories that a team took off its list. The row stays without a time: that is how this
/// is told from a team that never had it. If it gets one back, what was closed meanwhile doesn't
/// count. A trashed team keeps its links for restore, but its grants and waits end now.
pub(crate) fn forget_unlinked(tx: &Tx, team: i64, repos: Option<&Value>) -> Result<(), CoreError> {
    let mut q = tx.conn.prepare(
        "SELECT repo_id FROM repo_teams JOIN repos ON repos.id=repo_id
         WHERE team_id=?1 AND linked_at IS NOT NULL AND name NOT IN (SELECT value FROM json_each(?2))",
    )?;
    let removed = q
        .query_map(params![team, repos.map(Value::to_string)], |r| {
            r.get::<_, i64>(0)
        })?
        .collect::<Result<Vec<_>, _>>()?;
    for repo in removed {
        if repos.is_some() {
            tx.conn.execute(
                "UPDATE repo_teams SET linked_at=NULL WHERE team_id=?1 AND repo_id=?2",
                [team, repo],
            )?;
        }
        let mut waits = tx.conn.prepare_cached(
            "SELECT until_pull FROM relations JOIN pull_requests p ON p.id=until_pull WHERE p.repo_id=?1
             UNION SELECT id FROM pull_requests WHERE repo_id=?1 AND approved IS NOT NULL",
        )?;
        let pulls = waits
            .query_map([repo], |r| r.get(0))?
            .collect::<Result<Vec<_>, _>>()?;
        for pull in pulls {
            crate::git_work::expire_approval(tx.conn, pull)?;
            crate::relations::release_finished_waits(tx, pull, true)?;
        }
    }
    Ok(())
}

// ---- What is shown ----

/// A link on the issue survives a move or unlink. Live results follow repository access.
/// Start with teams so SQLite uses the team-first index and builds the list just once.
pub(crate) const LIVE_REPO: &str = "repos.id IN (
    SELECT rt.repo_id FROM teams CROSS JOIN repo_teams rt ON rt.team_id = teams.id
    WHERE rt.linked_at IS NOT NULL AND teams.trashed_at IS NULL
      AND (NOT EXISTS(SELECT 1 FROM crew_teams WHERE crew_id = ?1)
           OR EXISTS(SELECT 1 FROM crew_teams WHERE crew_id = ?1 AND team_id = teams.id)))";

/// The pull requests of an issue, apart from those of which somebody said that they aren't
/// about it. `these` is a list of the numbers of issues. Anybody can open as many as they
/// like, so those of the repository itself come first.
fn shown(details: bool) -> String {
    use crate::relations::WAITING_FOR_PULL;
    let target = if details {
        crate::git_work::approval_key("pull_requests")
    } else {
        "NULL".into()
    };
    let approved = crate::git_work::approved("pull_requests");
    let linked = crate::git_work::team_links_repo("pull_requests");
    format!(
        "
    SELECT issue_pulls.issue_id, repos.name, pull_requests.number, pull_requests.state,
        pull_requests.from_outside, CASE WHEN ?1 IS NULL OR {LIVE_REPO} THEN repos.github_id END,
        pull_requests.commit_id, pull_requests.title, pull_requests.branch, pull_requests.id, {approved},
        issue_pulls.kind, pull_requests.author_id, pull_requests.author_login, pull_requests.viewer, pull_requests.counts_here,
        EXISTS(SELECT 1 FROM trusted WHERE repo_id=repos.id AND github_id=pull_requests.author_id),
        (SELECT merge_rules FROM teams t WHERE t.id=i.team_id) AS merge_rules,
        pull_requests.into_default AND NOT pull_requests.stacked,
        (SELECT c.id FROM claims c WHERE c.issue_id=issue_pulls.issue_id AND c.ended_at IS NULL AND c.kind='work'),
        issue_pulls.issue_id IN ({WAITING_FOR_PULL}), repos.default_branch, {linked}, {target}
    FROM json_each(?2) these
    CROSS JOIN issues i ON i.id=these.value
    CROSS JOIN issue_pulls ON issue_pulls.issue_id = these.value AND issue_pulls.kind <> 'not'
    CROSS JOIN pull_requests ON pull_requests.id = issue_pulls.pull_id AND commit_id <> ''
    CROSS JOIN repos ON repos.id = pull_requests.repo_id
    ORDER BY pull_requests.from_outside, pull_requests.number DESC, repos.name"
    )
}

/// The first few marks of each, and how many there are.
type Marks = HashMap<i64, (Vec<PullMark>, u32)>;

/// The marks for the rows of these issues, all with one question.
pub(crate) fn pulls_of(
    store: Option<&Store>,
    conn: &Connection,
    these: &str,
    crew: Option<i64>,
) -> Result<Marks, CoreError> {
    marks(
        store,
        conn.prepare_cached(&shown(false))?
            .query(params![crew, these])?,
    )
}

/// The same for each of the crew, or for only one: those of the issues that it works on, or was
/// the last to work on. In the same order, and each once.
pub(crate) fn pulls_by_crew(
    store: &Store,
    conn: &Connection,
    only: Option<i64>,
) -> Result<Marks, CoreError> {
    let sql = "
        SELECT DISTINCT claims.crew_id, repos.name, pull_requests.number, pull_requests.state,
            pull_requests.from_outside, repos.github_id, pull_requests.commit_id, teams.merge_rules
        FROM issue_pulls
        JOIN claims ON claims.id = (SELECT max(id) FROM claims
            WHERE claims.issue_id = issue_pulls.issue_id AND claims.kind = 'work')
        JOIN issues ON issues.id = issue_pulls.issue_id AND issues.trashed_at IS NULL
        JOIN teams ON teams.id = issues.team_id AND teams.trashed_at IS NULL
        JOIN pull_requests ON pull_requests.id = issue_pulls.pull_id AND commit_id <> ''
        JOIN repos ON repos.id = pull_requests.repo_id
        WHERE issue_pulls.kind <> 'not' AND (?1 IS NULL OR claims.crew_id = ?1)
        ORDER BY pull_requests.from_outside, pull_requests.number DESC, repos.name";
    marks(Some(store), conn.prepare(sql)?.query([only])?)
}

/// Each row begins with whose it is. Then comes what the mark says.
fn marks(store: Option<&Store>, mut rows: Rows) -> Result<Marks, CoreError> {
    let mut found = Marks::new();
    let snapshot = store.map(|store| (store.pull_looks(), store.now(), store.elapsed().1));
    while let Some(row) = rows.next()? {
        let (marks, in_all) = found.entry(row.get(0)?).or_default();
        *in_all += 1;
        if marks.len() == IN_A_ROW {
            continue;
        }
        let mut mark = PullMark {
            status: None,
            repo: row.get(1)?,
            number: row.get(2)?,
            state: state_of(&row.get::<_, String>(3)?)?,
            from_outside: row.get(4)?,
        };
        if let (Some((looks, now, elapsed)), Some(repo)) = (&snapshot, row.get(5)?) {
            let commit: String = row.get(6)?;
            let rule: nonlinear_wire::MergeRules =
                serde_json::from_str(&row.get::<_, String>("merge_rules")?)?;
            mark.status = looks
                .get(repo, mark.number, &commit, mark.state)
                .map(|one| one.for_team(*now, *elapsed, rule.no_checks));
        }
        marks.push(mark);
    }
    Ok(found)
}

/// The pull requests of one issue, with their titles.
pub(crate) fn pulls_on(
    store: &Store,
    conn: &Connection,
    issue: i64,
    crew: Option<i64>,
) -> Result<Vec<PullView>, CoreError> {
    let mut statement = conn.prepare_cached(&shown(crew.is_none()))?;
    let mut rows = statement.query(params![crew, json!([issue]).to_string()])?;
    let looks = store.pull_looks();
    let (now, elapsed) = (store.now(), store.elapsed().1);
    let mut found = Vec::new();
    while let Some(row) = rows.next()? {
        let (repo, number): (String, u32) = (row.get(1)?, row.get(2)?);
        let state = state_of(&row.get::<_, String>(3)?)?;
        let commit: String = row.get(6)?;
        let seen = row
            .get::<_, Option<i64>>(5)?
            .and_then(|id| looks.get(id, number, &commit, state));
        let rules: nonlinear_wire::MergeRules = serde_json::from_str(&row.get::<_, String>(17)?)?;
        let kind: String = row.get(11)?;
        let claim: Option<i64> = row.get(19)?;
        let status = seen.map(|one| one.for_team(now, elapsed, rules.no_checks));
        let told_at = seen.and_then(|one| {
            one.heard.iter().find_map(|((_, id), heard)| {
                (Some(*id) == claim && status.as_ref().is_some_and(|s| s.verdict == heard.verdict))
                    .then_some(heard.at)
            })
        });
        let linked: bool = row.get(22)?;
        let work = nonlinear_wire::PullWork {
            target: row
                .get::<_, Option<String>>(23)?
                .as_deref()
                .map(crate::git_work::approval_mark),
            told_at,
            into_default: linked && row.get(18)?,
            default_branch: row.get::<_, Option<String>>(21)?.unwrap_or_default(),
            waiting: row.get(20)?,
            id: row.get(9)?,
            commit,
            approved: linked && row.get(10)?,
            kind: PullKind::ALL
                .into_iter()
                .find(|k| k.word() == kind)
                .ok_or_else(|| CoreError::Internal("Unknown pull link.".into()))?,
            trusted: row.get(16)?,
            who: rules.who,
            author_id: row.get(12)?,
            login: row.get(13)?,
            viewer: row.get(14)?,
            counts: row.get(15)?,
        };
        found.push(PullView {
            linked: if crew.is_none() {
                Some(linked_issues(conn, work.id)?)
            } else {
                None
            },
            work: row.get::<_, Option<i64>>(5)?.map(|_| work),
            status,
            details: seen.map(|one| one.details.clone()),
            url: nonlinear_wire::pull_url(&repo, number),
            repo,
            number,
            state,
            from_outside: row.get(4)?,
            title: row.get(7)?,
            branch: row.get(8)?,
        });
    }
    Ok(found)
}

/// Only for the owner. An agent may not have access to all these teams.
pub(crate) fn linked_issues(conn: &Connection, pull: i64) -> Result<Vec<String>, CoreError> {
    let mut query = conn.prepare_cached(
        "SELECT t.prefix || '-' || i.number FROM issue_pulls ip
         JOIN issues i ON i.id=ip.issue_id JOIN teams t ON t.id=i.team_id
         WHERE ip.pull_id=?1 AND ip.kind<>'not'
           AND i.trashed_at IS NULL AND t.trashed_at IS NULL
         ORDER BY t.prefix, i.number",
    )?;
    Ok(query
        .query_map([pull], |row| row.get(0))?
        .collect::<Result<_, _>>()?)
}
