//! The link to GitHub: looks at the linked repositories once a minute, and hands what it saw to
//! the core. That knows which issues a pull request is about and what it does to them.
//!
//! It is a task of its own and no regular job: a GitHub that is slow would hold up the
//! backups and the claims otherwise. `gh.rs` has the program that is asked.

mod allowance;
mod details;
mod look;
mod review;
mod send;

use std::collections::{BTreeMap, HashSet, VecDeque};
use std::panic::AssertUnwindSafe;
use std::path::PathBuf;
use std::sync::{Arc, Mutex as Lock, MutexGuard, PoisonError};
use std::time::Duration;

use axum::http::StatusCode;
use futures_util::FutureExt;
use jiff::fmt::rfc2822;
use nonlinear_core::{
    CoreError, Ms, Part, RepoSeen, RepoToAsk, Trouble, WorkClone, WorkPull, is_repo_name,
};
use nonlinear_wire::pull_facts::Time;
use nonlinear_wire::{CopyKind, GhState, GitHubAllowance, GitHubNow, RepoChoice, RepoNow};
use serde::Deserialize;
use serde::de::DeserializeOwned;
use tokio::sync::{Mutex, Notify, watch};
use tokio::task;
use tokio::time::{Instant, sleep, timeout};

use crate::door::{App, blocking, without_folder};
use crate::gh::{Answer, Gate, NoAnswer, Patience, Question, find};
use crate::jobs;
use crate::refusal::Refusal;
use crate::window::Window;

const REPOS: &str = ".[]|{full_name,private,pushed_at,archived}";

/// How many pages of repositories are read, at 100 each.
const PAGES_TO_CHOOSE: usize = 10;
/// How long is waited for more news before anybody looks what they are about.
const GATHERING: Duration = Duration::from_millis(100);
/// The shortest time between two rounds.
const LEAST: Duration = Duration::from_millis(5);
/// How far the Mac's clock can get away from the time that work took before the Mac has slept
/// meanwhile, or somebody has set its clock.
const NAP: Ms = 2_000;
/// The first wait if GitHub says that there were too many questions, but not how long to wait.
/// It gets longer each time. That is what GitHub's page about its limits asks for.
const MINUTE: Ms = 60_000;
const HOUR: Ms = 60 * MINUTE;
/// What a person reads about a repository that GitHub gives an error for.
const TROUBLE: &str = "Nonlinear couldn’t read this repository on GitHub. It will keep trying.";
/// The same about one of which something was left out.
const MISSING: &str = "Some pull requests may be missing. Nonlinear couldn’t read them all and will \
                       check each missing pull request again when it changes.";
/// The longest that a wait can be, whatever stands in an answer.
const DAY: Ms = 24 * HOUR;

/// How GitHub is asked. Tests need other times.
#[derive(Debug, Clone)]
pub struct Asking {
    /// Where GitHub's own program can be. The first one that is there counts, and each time
    /// anew. Usually there is no place at all, and then nobody ever asks GitHub: the real
    /// program has the owner's sign-in. Only the finished app gives those of
    /// `Places::gh`.
    pub gh: Vec<PathBuf>,
    /// How long one answer may take.
    pub patience: Duration,
    /// How long one that hangs is left alone before it is asked to end.
    pub gives_up: Duration,
    /// How often each repository is looked at.
    pub every: Duration,
    /// How often one is that GitHub doesn't know.
    pub gone: Duration,
    /// How often is looked whether somebody has signed in, while a page waits for that.
    pub soon: Duration,
    /// For how long at most. After that it is as often as everything else.
    pub soon_for: Duration,
    /// How long a page counts as open after it has asked.
    pub open_for: Duration,
}

impl Default for Asking {
    fn default() -> Self {
        Asking {
            gh: Vec::new(),
            patience: Duration::from_secs(20),
            gives_up: Duration::from_secs(10 * 60),
            every: Duration::from_secs(60),
            gone: Duration::from_secs(60 * 60),
            soon: Duration::from_secs(5),
            soon_for: Duration::from_secs(10 * 60),
            open_for: Duration::from_secs(15),
        }
    }
}

/// How asking went the last time.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Went {
    /// Nobody has asked yet.
    Unknown,
    Fine,
    NoProgram,
    NotSignedIn,
    Away {
        since: Ms,
    },
}

const LIMIT: &str = "GitHub’s request limit was reached. Try again when it resets.";
const SIGN_IN: &str = "Sign in to GitHub and try again.";
const NO_GH: &str = "GitHub CLI (gh) isn’t on this Mac. Install it and try again.";
const ACCESS: &str = "Check your access and refresh the review.";
const INVALID: &str = "Check your changes and refresh the review.";

/// Why something wasn't found out.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum No {
    /// Nobody gets an answer just now, whatever they ask. `GitHub::went` or the limits say why.
    Answer,
    /// GitHub doesn't give this one thing.
    Gone,
    /// GitHub has answered, and it couldn't be saved.
    Save,
    /// GitHub answers, but with an error for this one repository, or with half of what is there.
    Odd,
}

impl No {
    // A refused secondary question says nothing about the repository itself.
    fn secondary(self) -> Self {
        if self == Self::Gone { Self::Odd } else { self }
    }
}

pub(crate) struct GitHub {
    asking: Asking,
    /// This copy of Nonlinear never asks.
    is_off: bool,
    gate: Mutex<Gate>,
    reviews: Lock<BTreeMap<i64, review::Files>>,
    went: watch::Sender<Went>,
    limits: Lock<Limits>,
    page: Lock<Page>,
    repos: Lock<BTreeMap<String, Known>>,
    /// When was last asked whether GitHub answers at all.
    checked: Lock<Option<Instant>>,
    /// Whether the owner was told that something is wrong, if anything was said yet.
    told: Lock<Option<bool>>,
    wake: Arc<Notify>,
}

/// What is known of a linked repository besides the database.
#[derive(Debug, Clone, Default)]
struct Known {
    open: Option<String>,
    closed: Option<String>,
    /// Keep the same cutoff while following older pages of closed requests.
    since: Option<Ms>,
    /// Changes during pagination belong to the next pass as well.
    through: Option<Ms>,
    quiet: bool,
    active: bool,
    looked_at: Option<Ms>,
    gone: bool,
    /// GitHub had no answer about it the last time, though it answers.
    is_odd: bool,
    asked: Option<Instant>,
    /// When its last turn was, whatever came of it.
    tried: Option<Instant>,
    /// Only the first page can say how long ago we saw everything in this pass.
    pass_began: Option<(Ms, Option<Ms>)>,
    /// When the last look began that found out everything until then.
    last_look: Option<(Ms, Option<Ms>)>,
    /// A look had to leave something out. So something may be missing, and nobody can tell for
    /// sure any more how all of it was at the last one.
    left_out: bool,
    /// Unlinked requests have no branch in the database. Keep their branch
    /// and head here only for this pass, never their titles or bodies.
    work: Option<Arc<WorkPass>>,
}

#[derive(Debug, Clone)]
pub(crate) struct WorkPass {
    paths: BTreeMap<(String, String), Option<Arc<Vec<String>>>>,
    pub(crate) default_branch: String,
    pub(crate) default_tip: Option<String>,
    github_id: i64,
    pub(crate) pulls: Vec<WorkPull>,
}

/// The page that shows how the link is doing, if one is open.
#[derive(Debug, Default)]
struct Page {
    asked: Option<Instant>,
    /// Since when somebody waits for a sign-in.
    waits_since: Option<Instant>,
}

/// When GitHub may be asked again.
#[derive(Debug, Default)]
struct Limits {
    graph: BTreeMap<Ms, GitHubAllowance>,
    share_ends: Option<Ms>,
    spent_here: u32,
    work: VecDeque<(Instant, Duration)>,
    /// Those that are used up, by the name and the time that GitHub gives. It has two with the
    /// same name, so one that still has something left says nothing about the other.
    used_up: BTreeMap<(String, i64), Ms>,
    /// What GitHub asked for besides those.
    pause: Option<Ms>,
    /// How often it didn't say for how long, and when the last such wait is over. After an
    /// hour without another one it is forgotten.
    unclear: (u32, Ms),
}

impl Limits {
    /// Until when nobody may ask, if that isn't over.
    fn until(&mut self, now: Ms) -> Option<Ms> {
        // One that is further ahead than any wait can be comes from a clock that was set back.
        let holds = |until: &Ms| (now..=now.saturating_add(DAY)).contains(until) && *until > now;
        self.used_up.retain(|_, until| holds(until));
        self.allowance(now);
        self.pause = self.pause.filter(holds);
        self.used_up.values().copied().chain(self.pause).max()
    }

    /// Notes what an answer says about them. Its times are by GitHub's clock.
    fn note(&mut self, answer: &Answer, now: Ms) {
        let used_up = answer.number("x-ratelimit-remaining") == Some(0);
        let reset = answer.number("x-ratelimit-reset").filter(|_| used_up);
        if let (Some(reset), Some(theirs)) = (reset, date_of(answer)) {
            let wait = reset.saturating_mul(1000).saturating_sub(theirs);
            let name = answer.header("x-ratelimit-resource").unwrap_or_default();
            // One second more, because it is given in whole ones.
            let wait = wait.max(0).saturating_add(1000).min(DAY);
            let until = now.saturating_add(wait);
            self.used_up.insert((name.to_owned(), reset), until);
        }
    }

    /// Notes that GitHub refused because there were too many questions.
    fn refused(&mut self, answer: &Answer, now: Ms) {
        let wait = match answer.number("retry-after") {
            Some(seconds) if seconds >= 0 => (seconds.saturating_mul(1000)).clamp(1000, DAY),
            _ if self.until(now).is_some() => return,
            _ => {
                let (before, over) = self.unclear;
                let times = if now - over > HOUR { 0 } else { before };
                let wait = (MINUTE << times.min(6)).min(HOUR);
                self.unclear = (times.saturating_add(1), now.saturating_add(wait));
                wait
            }
        };
        self.pause = Some(now.saturating_add(wait));
    }
}

/// When GitHub answered, by its own clock.
fn date_of(answer: &Answer) -> Option<Ms> {
    let date = rfc2822::parse(answer.header("date")?).ok()?;
    Some(date.timestamp().as_millisecond())
}

/// Whether a refusal is about how much was asked. Otherwise it is about this one thing.
fn is_a_limit(answer: &Answer) -> bool {
    let says_so = || answer.body.to_ascii_lowercase().contains("rate limit");
    answer.status == 429
        || (answer.status == 403
            && (answer.header("retry-after").is_some()
                || answer.number("x-ratelimit-remaining") == Some(0)
                // Without words nobody can tell, and then waiting is right.
                || answer.body.trim().is_empty()
                || says_so()))
}

enum NotSent {
    Local(&'static str),
    Rejected(&'static str),
}

fn lock<T>(what: &Lock<T>) -> MutexGuard<'_, T> {
    what.lock().unwrap_or_else(PoisonError::into_inner)
}

fn confirmed_merge(value: &serde_json::Value, github_id: i64, pull: &WorkPull) -> bool {
    value["merged"] == true
        && value["base_ref"]
            .as_str()
            .is_some_and(|name| !name.is_empty())
        && value["base_ref"] == value["default_branch"]
        && value["number"] == pull.number
        && value["repo"] == github_id
        && value["source"] == github_id
        && value["branch"] == pull.branch
        && value["head"] == pull.commit
        && nonlinear_wire::object_id(pull.commit.as_bytes()).is_some()
}

impl Known {
    fn saw(&mut self, page: Seen, began: Ms, now: Ms) {
        if self.open.is_none() && self.closed.is_none() {
            self.work = page.work.map(Arc::new);
            self.pass_began = Some((began, page.started_at));
            self.since = page.since;
            self.through = page.through;
            self.left_out = false;
            self.quiet = page.quiet;
        } else if let (Some(pass), Some(more)) = (&mut self.work, page.work)
            && pass.github_id == more.github_id
            && pass.default_branch == more.default_branch
            && pass.default_tip == more.default_tip
        {
            let pass = Arc::make_mut(pass);
            pass.pulls.extend(more.pulls);
            pass.paths.extend(more.paths);
        } else {
            self.work = None;
        }
        self.open = page.open;
        self.closed = page.closed;
        if page.left_out {
            self.work = None;
            self.left_out = true;
            self.pass_began = None;
            self.last_look = None;
        }
        if self.open.is_none() && self.closed.is_none() {
            self.last_look = self.pass_began.take();
            if !self.left_out {
                self.since = self.through;
            }
        } else {
            self.asked = None;
        }
        self.looked_at = Some(now);
        self.gone = false;
    }

    /// What the owner has to know about this one.
    fn trouble(&self) -> Option<&'static str> {
        match (self.is_odd, self.left_out) {
            (true, _) => Some(TROUBLE),
            (false, true) => Some(MISSING),
            (false, false) => None,
        }
    }
}

impl GitHub {
    pub(crate) fn new(asking: Asking, window: Option<&Window>) -> GitHub {
        let is_a_copy = window.is_some_and(|window| {
            matches!(
                window.copy,
                CopyKind::Backup { .. } | CopyKind::Practice { .. }
            )
        });
        GitHub {
            is_off: is_a_copy || asking.gh.is_empty(),
            asking,
            gate: Mutex::default(),
            reviews: Lock::default(),
            went: watch::Sender::new(Went::Unknown),
            limits: Lock::default(),
            page: Lock::default(),
            repos: Lock::default(),
            checked: Lock::default(),
            told: Lock::default(),
            wake: Arc::default(),
        }
    }

    pub(crate) fn work_for(&self, copy: &WorkClone, now: Ms) -> Option<(Arc<WorkPass>, Ms)> {
        if *self.went.borrow() != Went::Fine {
            return None;
        }
        let all = lock(&self.repos);
        let known = all.get(&key(&copy.repo))?;
        let pass = known.work.as_ref()?;
        let (began, _) = known.last_look?;
        (pass.github_id == copy.github_id
            && !known.gone
            && known.trouble().is_none()
            && known.open.is_none()
            && known.closed.is_none()
            && known.pass_began.is_none()
            && (0..=5 * MINUTE).contains(&now.saturating_sub(began)))
        .then(|| (Arc::clone(pass), began.saturating_add(5 * MINUTE)))
    }

    /// A matching number in the database only tells us what to ask about.
    /// Never send a branch name that may only exist on this Mac.
    pub(crate) async fn still_merged(
        &self,
        app: &App,
        copy: &WorkClone,
        pull: &WorkPull,
        default: &str,
    ) -> Option<String> {
        let question = Question::pull_files(&copy.repo, pull.number, None)?;
        let (answer, _) = self.ask(app, &question).await.ok()?;
        let value: serde_json::Value = serde_json::from_str(&answer.body).ok()?;
        if !confirmed_merge(&value, copy.github_id, pull) || value["default_branch"] != default {
            return None;
        }
        nonlinear_wire::object_id(value["merge_commit_sha"].as_str()?.as_bytes()).map(str::to_owned)
    }

    fn has_program(&self) -> bool {
        find(&self.asking.gh).is_some()
    }

    /// Notes how asking went, and tells the pages if that is news.
    fn went(&self, app: &App, went: Went) {
        let news = self.went.send_if_modified(|before| {
            let is_news = match (*before, went) {
                // Since the first time.
                (Went::Away { .. }, Went::Away { .. }) => false,
                (before, went) => before != went,
            };
            if is_news {
                *before = went;
            }
            is_news
        });
        if !news {
            return;
        }
        let line = match went {
            Went::Unknown => return,
            Went::Fine => "GitHub is responding",
            Went::NoProgram => "GitHub CLI (gh) not found",
            Went::NotSignedIn => "GitHub CLI (gh) isn’t signed in",
            Went::Away { .. } => "GitHub isn’t responding. Nonlinear will try again.",
        };
        app.settings.log.line(line);
        app.live.name(Part::Teams);
    }

    /// Asks GitHub something. Everything goes through this, one thing after the other. The answer
    /// comes with when it was asked for, by the Mac's clock.
    async fn ask(&self, app: &App, question: &Question) -> Result<(Answer, Ms), No> {
        self.attempt(app, question, false)
            .await
            .map_err(|(why, _)| why)
    }

    /// Reads need only the state of the link. For a write, Some also proves
    /// that nothing was sent or that the request was explicitly rejected.
    async fn attempt(
        &self,
        app: &App,
        question: &Question,
        writing: bool,
    ) -> Result<(Answer, Ms), (No, Option<NotSent>)> {
        // Before anything is started, and again by whoever has waited for their turn.
        let mut gate = self.gate.lock().await;
        if self.is_off {
            return Err((No::Answer, Some(NotSent::Local(NO_GH))));
        }
        if lock(&self.limits).until(app.store.now()).is_some() {
            return Err((No::Answer, Some(NotSent::Local(LIMIT))));
        }
        // A long log takes longer than any other answer.
        let times = if question.is_log() { 2 } else { 1 };
        let patience = Patience {
            waits: self.asking.patience * times,
            gives_up: self.asking.gives_up,
        };
        let started = Instant::now();
        let began = app.store.elapsed();
        let asked = gate
            .ask(&self.asking.gh, app.store.dir(), question, patience)
            .await;
        let (awake, elapsed) = app.store.elapsed();
        let passed = elapsed - began.1;
        if question.is_about_one() {
            // Use the same awake clock as the timeout check. A clock jump during
            // the question cannot cost more than the time we actually waited.
            let took = Duration::from_millis(u64::try_from(awake - began.0).unwrap_or(0));
            lock(&self.limits)
                .work
                .push_back((Instant::now(), took.min(started.elapsed())));
        }
        if let Ok(answer) = &asked {
            // Old reads are no longer evidence of the current state. A
            // definite answer to a post still tells us whether it went out.
            let stale = is_stale(passed, awake - began.0, patience.waits);
            if stale && !writing {
                return Err((No::Answer, None));
            }
            if !stale
                && question.is_about_one()
                && !question.is_log()
                && matches!(answer.status, 200 | 304)
                && let Some(date) = date_of(answer)
            {
                app.store.measured_github_time(date, began);
            }
        }

        let now = app.store.now();
        let away = Went::Away { since: now };
        let answer = match asked {
            Ok(answer) => answer,
            // What there is about the others can still be found out.
            Err(NoAnswer::Half) => return Err((No::Odd, None)),
            // One that is slow to come says nothing about how GitHub is.
            Err(NoAnswer::Silent) if question.is_log() => return Err((No::Odd, None)),
            Err(why) => {
                let (state, reason) = match why {
                    NoAnswer::NoProgram => (Went::NoProgram, Some(NO_GH)),
                    NoAnswer::NotSignedIn => (Went::NotSignedIn, Some(SIGN_IN)),
                    NoAnswer::Busy => (away, Some("GitHub CLI is still busy. Try again later.")),
                    NoAnswer::NotStarted => (
                        away,
                        Some("GitHub CLI couldn’t start. Check the installation and try again."),
                    ),
                    NoAnswer::Silent | NoAnswer::Half => (away, None),
                };
                self.went(app, state);
                return Err((No::Answer, reason.map(NotSent::Local)));
            }
        };
        let had_to_wait = lock(&self.limits).until(now).is_some();
        {
            let mut limits = lock(&self.limits);
            limits.note(&answer, now);
            // Refusals also carry the shared allowance, even without a GraphQL body.
            if question.is_graphql() && answer.status != 200 {
                limits.spent(&answer, &serde_json::Value::Null, now);
            }
        }
        let no = match answer.status {
            200 | 304 => {
                self.went(app, Went::Fine);
                None
            }
            401 => {
                self.went(app, Went::NotSignedIn);
                Some((No::Answer, Some(NotSent::Rejected(SIGN_IN))))
            }
            403 | 429 if is_a_limit(&answer) => {
                lock(&self.limits).refused(&answer, now);
                // It has answered, and it knows who asks.
                self.went(app, Went::Fine);
                Some((No::Answer, Some(NotSent::Rejected(LIMIT))))
            }
            403 | 404 | 410 | 451 => {
                self.went(app, Went::Fine);
                Some((No::Gone, Some(NotSent::Rejected(ACCESS))))
            }
            // One that is too large for GitHub would hold up all others for ever otherwise. What
            // goes wrong with one says nothing about how GitHub is: the lists tell that.
            400..=499 if writing && answer.status != 408 => {
                Some((No::Odd, Some(NotSent::Rejected(INVALID))))
            }
            _ if question.is_about_one() => Some((No::Odd, None)),
            _ => {
                self.went(app, away);
                Some((No::Answer, None))
            }
        };
        if !had_to_wait && lock(&self.limits).until(now).is_some() {
            app.settings
                .log
                .line("GitHub requests paused. Nonlinear will try again later.");
            app.live.name(Part::Teams);
        }
        // Only local changes, such as moving an issue by hand, need the Mac's time.
        match no {
            Some(why) => Err(why),
            None => Ok((answer, now.saturating_sub(passed))),
        }
    }

    // ---- For the window ----

    /// How the link is doing. It asks GitHub nothing itself, but the first time it waits until
    /// somebody has.
    pub(crate) async fn now(&self, app: &Arc<App>) -> Result<GitHubNow, Refusal> {
        let linked = {
            let app = Arc::clone(app);
            blocking(move || {
                app.in_place()?;
                app.store.repos_to_ask().map_err(Refusal::from)
            })
            .await??
        };
        let gh = if self.is_off {
            GhState::Off
        } else {
            self.state(app).await?
        };
        let known = lock(&self.repos);
        let mut repos: Vec<RepoNow> = linked
            .into_iter()
            .map(|repo| {
                let known = known.get(&key(&repo.name));
                RepoNow {
                    looked_at: known.and_then(|known| known.looked_at),
                    gone: known.is_some_and(|known| known.gone),
                    trouble: known.and_then(Known::trouble).map(Into::into),
                    name: repo.name,
                }
            })
            .collect();
        repos.sort_by_key(|repo| key(&repo.name));
        let allowance = lock(&self.limits).allowance(app.store.now());
        Ok(GitHubNow {
            gh,
            repos,
            allowance,
        })
    }

    async fn state(&self, app: &App) -> Result<GhState, Refusal> {
        lock(&self.page).asked = Some(Instant::now());
        if !self.has_program() {
            self.went(app, Went::NoProgram);
            self.wake.notify_one();
            return Ok(GhState::NotThere);
        }
        // One that has just come back isn't known yet.
        self.went.send_if_modified(|went| {
            let is_back = *went == Went::NoProgram;
            if is_back {
                *went = Went::Unknown;
            }
            is_back
        });
        self.wake.notify_one();
        let mut went = self.went.subscribe();
        let known = went.wait_for(|went| *went != Went::Unknown);
        // One question can wait for another one that hangs.
        let most = 2 * self.asking.patience + Duration::from_secs(5);
        let went = tokio::select! {
            known = timeout(most, known) => match known {
                Ok(Ok(known)) => *known,
                _ => Went::Away { since: app.store.now() },
            },
            () = app.live.over() => return Err(CoreError::Stopping.into()),
        };
        if let Some(until) = lock(&self.limits).until(app.store.now()) {
            return Ok(GhState::Waits { until });
        }
        Ok(match went {
            Went::Unknown | Went::Fine => GhState::Fine,
            Went::NoProgram => GhState::NotThere,
            Went::NotSignedIn => GhState::NotSignedIn,
            Went::Away { since } => GhState::Away { since },
        })
    }

    /// The repositories that whoever is signed in can open, those with the newest work first.
    async fn choices(&self, app: &App) -> Result<Vec<RepoChoice>, Refusal> {
        #[derive(Deserialize)]
        struct Line {
            full_name: String,
            private: bool,
            pushed_at: Option<Time>,
            archived: bool,
        }
        let mut all: Vec<RepoChoice> = Vec::new();
        let mut names = HashSet::new();
        let mut next = Question::to("user/repos?sort=pushed&per_page=100");
        for _ in 0..PAGES_TO_CHOOSE {
            let Some(mut question) = next else {
                break;
            };
            question.only = Some(REPOS);
            let asked = self.ask(app, &question).await;
            let (answer, _) = asked.map_err(|_| self.why_not(app))?;
            let (lines, _) = lines_of::<Line>(&answer.body);
            for line in lines {
                let fits = !line.archived && is_repo_name(&line.full_name);
                if fits && names.insert(key(&line.full_name)) {
                    all.push(RepoChoice {
                        name: line.full_name,
                        private: line.private,
                        pushed_at: line.pushed_at.map(|at| at.0),
                    });
                }
            }
            next = answer.next();
        }
        Ok(all)
    }

    /// Why there is no answer, for a person.
    fn why_not(&self, app: &App) -> Refusal {
        let went = *self.went.borrow();
        let why = if lock(&self.limits).until(app.store.now()).is_some() {
            "GitHub's request limit was reached. Try again in a few minutes."
        } else {
            match went {
                Went::NoProgram => {
                    "GitHub CLI (gh) isn't on this Mac. Install it from cli.github.com and try again."
                }
                Went::NotSignedIn => SIGN_IN,
                _ => {
                    "GitHub didn't answer. Check that this Mac is on the internet, then try again."
                }
            }
        };
        Refusal::new(StatusCode::BAD_GATEWAY, why)
    }

    // ---- Looking ----

    /// Does what is due, and says how long there is nothing to do.
    async fn round(&self, app: &Arc<App>) -> Duration {
        let every = self.asking.every;
        // The regular jobs find that out too, and the server stops.
        if !app.store.is_in_place() {
            return every;
        }
        let asked = {
            let app = Arc::clone(app);
            blocking(move || app.store.repos_to_ask()).await
        };
        let linked = match asked {
            Ok(Ok(linked)) => linked,
            Ok(Err(error)) => {
                self.write_down(app, "finding the linked repositories", &error);
                return every;
            }
            Err(_) => return every,
        };
        let is_open = {
            let page = lock(&self.page);
            let asked = page.asked;
            asked.is_some_and(|asked| asked.elapsed() < self.asking.open_for)
        };
        {
            let mut known = lock(&self.repos);
            let names: HashSet<String> = linked.iter().map(|repo| key(&repo.name)).collect();
            known.retain(|name, _| names.contains(name));
        }
        if !self.has_program() {
            self.went(app, Went::NoProgram);
        } else if linked.is_empty() && !is_open {
            // Nobody wants to know anything.
        } else if *self.went.borrow() == Went::Fine && !linked.is_empty() {
            self.look_at_all(app, &linked).await;
        } else if self.may_check(is_open) {
            self.check(app).await;
            if *self.went.borrow() == Went::Fine {
                self.look_at_all(app, &linked).await;
            }
        }
        self.tell(app, !linked.is_empty()).await;
        self.rest(app, is_open, &linked)
    }

    /// Whether it is time to find out if GitHub answers at all.
    fn may_check(&self, is_open: bool) -> bool {
        let last = *lock(&self.checked);
        *self.went.borrow() == Went::Unknown
            || last.is_none_or(|last| last.elapsed() >= self.between(is_open))
    }

    /// How much time is between two such questions.
    fn between(&self, is_open: bool) -> Duration {
        let mut page = lock(&self.page);
        if !is_open || *self.went.borrow() != Went::NotSignedIn {
            page.waits_since = None;
            return self.asking.every;
        }
        let since = *page.waits_since.get_or_insert_with(Instant::now);
        if since.elapsed() < self.asking.soon_for {
            self.asking.soon
        } else {
            self.asking.every
        }
    }

    /// Asks for something that costs nothing and says whether somebody is signed in. Never
    /// `gh auth status`: that can renew the sign-in.
    async fn check(&self, app: &App) {
        *lock(&self.checked) = Some(Instant::now());
        if let Some(question) = Question::to("rate_limit") {
            // How it went is noted already.
            let _ = self.ask(app, &question).await;
        }
    }

    /// Looks at each repository whose turn it is.
    async fn look_at_all(&self, app: &Arc<App>, linked: &[RepoToAsk]) {
        // A round ends at one without an answer. If that was always the first, those behind it
        // would never have a turn. So whoever had one last comes last.
        let mut linked: Vec<&RepoToAsk> = linked.iter().collect();
        {
            let all = lock(&self.repos);
            linked.sort_by_key(|repo| all.get(&key(&repo.name)).and_then(|known| known.tried));
        }
        let mut pending = VecDeque::from(linked);
        let mut refreshed = false;
        while let Some(repo) = pending.pop_front() {
            let known = {
                let mut all = lock(&self.repos);
                let known = all.entry(key(&repo.name)).or_default();
                known.active = repo.active || repo.whole;
                if known
                    .asked
                    .is_some_and(|at| at.elapsed() < self.pause_of(known))
                {
                    continue;
                }
                if self.rest_for_work().is_some()
                    || lock(&self.limits).until(app.store.now()).is_some()
                {
                    break;
                }
                known.asked = Some(Instant::now());
                known.tried = known.asked;
                // Reuse immutable comparisons while the next pass is under
                // way. Nobody judging a worktree may use the old verdict.
                let previous = known.clone();
                if known.open.is_none() && known.closed.is_none() {
                    known.work = None;
                }
                previous
            };
            let began = app.store.now();
            let looked = self.look(app, repo, &known).await;
            drop(known);
            let now = app.store.now();
            let mut all = lock(&self.repos);
            let known = all.entry(key(&repo.name)).or_default();
            let new_name = looked.as_ref().ok().map(|seen| key(&seen.name));
            let before = (known.gone, known.is_odd, known.left_out);
            if looked.is_err() {
                known.work = None;
            }
            // Without an answer, or if that couldn't be saved, nothing is known about it.
            known.is_odd = match looked {
                Ok(_) | Err(No::Gone) => false,
                Err(No::Odd) => true,
                Err(No::Answer | No::Save) => known.is_odd,
            };
            match looked {
                Ok(seen) => {
                    refreshed |= seen.refreshed;
                    let same_name = seen.name.eq_ignore_ascii_case(&repo.name);
                    known.saw(seen, began, now);
                    // A page continues this turn, with the same time and point limits as any other question.
                    if known.asked.is_none() && same_name {
                        pending.push_front(repo);
                    }
                }
                Err(reason @ (No::Gone | No::Odd)) => {
                    // Reusing a rejected cursor would keep us on this page forever.
                    known.open = None;
                    known.closed = None;
                    known.pass_began = None;
                    known.through = None;
                    if matches!(reason, No::Gone) {
                        known.since = None;
                        known.last_look = None;
                        known.left_out = false;
                        (known.looked_at, known.gone) = (Some(now), true);
                    }
                }
                Err(No::Answer) => {
                    known.asked = None;
                    break;
                }
                Err(No::Save) => {}
            }
            let after = (known.gone, known.is_odd, known.left_out);
            // A rename must not give the same repository a second turn this minute.
            if let Some(name) = new_name
                && name != key(&repo.name)
            {
                let renamed = known.clone();
                all.remove(&key(&repo.name));
                all.insert(name, renamed);
            }
            drop(all);
            if after.1 != before.1 {
                app.settings.log.line(match after.1 {
                    true => "Couldn’t read one GitHub repository. Nonlinear will try again.",
                    false => "Nonlinear can read that GitHub repository again",
                });
            }
            if after != before {
                app.live.name(Part::Teams);
            }
        }
        if refreshed {
            app.live.name(Part::Pulls);
        }
    }

    fn pause_of(&self, known: &Known) -> Duration {
        if known.gone {
            return self.asking.gone.max(self.asking.every);
        }
        let slow = lock(&self.limits)
            .graph
            .values()
            .any(|limit| limit.remaining < 2_000);
        if slow || (known.quiet && !known.active) {
            self.asking.every.saturating_mul(5)
        } else {
            self.asking.every
        }
    }

    // Leave room for one more slow answer. No question runs alongside another.
    fn rest_for_work(&self) -> Option<Duration> {
        let mut limits = lock(&self.limits);
        let minute = Duration::from_secs(60);
        while limits
            .work
            .front()
            .is_some_and(|(at, _)| at.elapsed() >= minute)
        {
            limits.work.pop_front();
        }
        let used: Duration = limits.work.iter().map(|(_, took)| *took).sum();
        let room = Duration::from_secs(30)
            .saturating_sub(self.asking.patience.min(Duration::from_secs(20)));
        if used <= room {
            return None;
        }
        Some(minute.saturating_sub(limits.work.front()?.0.elapsed()))
    }

    /// GitHub lists at most 300 files in a comparison. The files endpoint
    /// takes a number instead of a commit, so check for a push or a change
    /// of base before accepting any page. A short list leaves the plan intact.
    async fn paths(
        &self,
        app: &Arc<App>,
        repo: &nonlinear_core::RepoFacts,
        number: u32,
        pair: &(String, String),
        total: u32,
    ) -> Result<Option<Vec<String>>, No> {
        // GitHub's files endpoint stops after 3,000 entries. This is
        // a known omission for this comparison, not a transient failure.
        if total > 3000 {
            return Ok(None);
        }
        if total <= 300 {
            let question = Question::comparison(&repo.name, &pair.0, &pair.1).ok_or(No::Odd)?;
            let (answer, _) = self.ask(app, &question).await?;
            return look::both_names(&answer.body, total)
                .map(Some)
                .ok_or(No::Odd);
        }
        let question = |page| Question::pull_files(&repo.name, number, page).ok_or(No::Odd);
        let mut paths = Vec::new();
        for page in 1..=total.div_ceil(100) {
            let (answer, _) = self.ask(app, &question(Some(page))?).await?;
            let expected = (total - (page - 1) * 100).min(100);
            paths.extend(look::both_names(&answer.body, expected).ok_or(No::Odd)?);
        }
        let (answer, _) = self.ask(app, &question(None)?).await?;
        let check: serde_json::Value = serde_json::from_str(&answer.body).map_err(|_| No::Odd)?;
        if check["repo"] != repo.github_id
            || check["base"] != pair.0
            || check["head"] != pair.1
            || check["total"] != total
        {
            return Err(No::Odd);
        }
        Ok(Some(paths))
    }

    fn graph_answer(&self, app: &App, answer: &Answer, now: Ms) -> Result<serde_json::Value, No> {
        let (root, limited) = self.graph_response(app, answer, now);
        if limited { Err(No::Answer) } else { Ok(root) }
    }

    fn graph_response(&self, app: &App, answer: &Answer, now: Ms) -> (serde_json::Value, bool) {
        let root = serde_json::from_str::<serde_json::Value>(&answer.body).unwrap_or_default();
        let limited = root["errors"].as_array().is_some_and(|errors| {
            errors.iter().any(|error| {
                error["type"] == "RATE_LIMITED"
                    || error["extensions"]["code"] == "RATE_LIMITED"
                    || error["message"]
                        .as_str()
                        .is_some_and(|s| s.to_ascii_lowercase().contains("rate limit"))
            })
        });
        {
            let mut limits = lock(&self.limits);
            limits.spent(answer, &root, now);
            if limited {
                limits.refused(answer, now);
            }
            if limits.until(now).is_some() {
                app.live.name(Part::Teams);
            }
        }
        (root, limited)
    }

    async fn look(&self, app: &Arc<App>, repo: &RepoToAsk, known: &Known) -> Result<Seen, No> {
        let question = Question::look(&repo.name, known.open.as_deref(), known.closed.as_deref())
            .ok_or(No::Gone)?;
        let (answer, asked_at) = self.ask(app, &question).await?;
        let answered_at = date_of(&answer);
        let now = app.store.now();
        // Date can be later than the snapshot, and GitHub gives only whole seconds.
        let start = answered_at.map(|at| {
            at.saturating_sub(now.saturating_sub(asked_at))
                .saturating_sub(1000)
        });
        let since = known.since.or(repo.known_until).or(start);
        let app = Arc::clone(app);
        let repo = repo.clone();
        let last_look = known.last_look;
        let was_odd = known.is_odd;
        let (open, closed) = (known.open.clone(), known.closed.clone());
        let first_page = open.is_none() && closed.is_none();
        // Follow the same cutoff through every page of a pass, even if
        // an earlier page just settled one of the pending check results.
        let since = if first_page {
            since.into_iter().chain(repo.waiting_since).min()
        } else {
            since
        };
        let reading = Arc::clone(&app);
        let mut page = blocking(move || {
            let app = reading;
            let root = app.github.graph_answer(&app, &answer, now)?;
            let page = look::read(&root, since, open.as_deref(), closed.as_deref())?;
            if page.odd > 0 {
                if !was_odd {
                    app.settings.log.line(format!(
                        "Couldn’t read {} in this repository.",
                        nonlinear_wire::counted(page.odd, "pull request")
                    ));
                }
                if page.pulls.is_empty() {
                    return Err(No::Odd);
                }
            }
            Ok(page)
        })
        .await
        .map_err(|_| No::Save)??;
        // Anyone can open a request between existing branches. Only GitHub
        // can tell us who has write access now. Ask once per author on this page.
        if repo.trust_push {
            let mut allowed = BTreeMap::new();
            for pull in &mut page.pulls {
                let work = &mut pull.work;
                if work.viewer || !pull.by_a_person {
                    continue;
                }
                let (Some(id), Some(login)) = (&work.author_id, &work.login) else {
                    return Err(No::Odd);
                };
                if let Some(&can_push) = allowed.get(id) {
                    work.can_push = can_push;
                    continue;
                }
                let question = Question::permission(&page.repo.name, login).ok_or(No::Odd)?;
                // Refusal of a secondary question says nothing about the
                // repository or the author's rights. Don't save half a page.
                let (answer, _) = self.ask(&app, &question).await.map_err(No::secondary)?;
                let body: serde_json::Value =
                    serde_json::from_str(&answer.body).map_err(|_| No::Odd)?;
                let account = body["id"].as_str().ok_or(No::Odd)?;
                let permission = body["permission"].as_str().ok_or(No::Odd)?;
                let can_push = account == id && matches!(permission, "write" | "admin");
                work.can_push = can_push;
                allowed.insert(id.clone(), can_push);
            }
        }
        // GraphQL supplies one page and only the new name of a rename. The
        // comparison is immutable for this exact pair of commits. Keep only
        // the last pass so a quiet repository isn’t charged on every poll.
        for pull in &mut page.pulls {
            let Some((base, total)) = page.comparisons.remove(&pull.number) else {
                continue;
            };
            let pair = (base, pull.commit.clone());
            let paths = if let Some(paths) = known
                .work
                .as_ref()
                .filter(|w| w.github_id == page.repo.github_id)
                .and_then(|w| w.paths.get(&pair))
            {
                paths.clone()
            } else {
                self.paths(&app, &page.repo, pull.number, &pair, total)
                    .await
                    .map_err(No::secondary)?
                    .map(Arc::new)
            };
            pull.work.files = paths.as_deref().cloned();
            if let Some(pass) = &mut page.work {
                pass.paths.insert(pair, paths);
            }
        }
        blocking(move || {
            let id = page.repo.github_id;
            let name = page.repo.name.clone();
            let quiet = page.open.is_none()
                && page.closed.is_none()
                && page.odd == 0
                && (page.quiet
                    || first_page
                        && answered_at.is_some_and(|at| {
                            page.pulls
                                .iter()
                                .all(|pull| pull.updated_at <= at.saturating_sub(HOUR))
                        }));
            let about = RepoSeen {
                linked_as: repo.name,
                whole: repo.whole,
                answered_at: answered_at.unwrap_or(now),
                ahead: answered_at.map(|at| asked_at.saturating_sub(at).saturating_sub(1000)),
                last_look,
                facts: Some(page.repo),
            };
            if !app.store.is_in_place() {
                return Err(No::Save);
            }
            match app.store.saw_pulls(&about, &page.pulls) {
                Ok(_) => {
                    let refreshed =
                        app.store
                            .saw_checks(id, &page.pulls, page.facts)
                            .map_err(|error| {
                                app.github.write_down(
                                    &app,
                                    "saving the status of a pull request",
                                    &error,
                                );
                                No::Save
                            })?;
                    Ok(Seen {
                        work: page.work,
                        name,
                        refreshed,
                        through: page.newest_closed.or(start),
                        started_at: start,
                        since,
                        quiet,
                        open: page.open,
                        closed: page.closed,
                        left_out: page.odd > 0,
                    })
                }
                Err(CoreError::NotFound(_)) => Err(No::Gone),
                Err(CoreError::Stopping | CoreError::GoingBack) => Err(No::Save),
                Err(error) => {
                    app.github
                        .write_down(&app, "saving the response from GitHub", &error);
                    Err(No::Save)
                }
            }
        })
        .await
        .map_err(|_| No::Save)?
    }

    // ---- After a round ----

    /// Tells the owner once if nobody can look at the linked repositories, and notes when that
    /// is over. No internet is no such thing.
    async fn tell(&self, app: &Arc<App>, is_linked: bool) {
        let went = *self.went.borrow();
        let known = !matches!(went, Went::Unknown | Went::Away { .. });
        if is_linked && !known {
            return;
        }
        let wrong = [
            (
                Trouble::GitHubSignIn,
                is_linked && went == Went::NotSignedIn,
            ),
            (Trouble::GitHubProgram, is_linked && went == Went::NoProgram),
        ];
        let is_there = wrong.iter().any(|(_, there)| *there);
        let before = lock(&self.told).replace(is_there);
        // Trouble that goes on is told again after a while, if the owner has closed it.
        if !is_there && before == Some(false) {
            return;
        }
        let app = Arc::clone(app);
        let tell = move || {
            for (trouble, there) in wrong {
                jobs::tell(&app.store, &app.settings.log, trouble, there);
            }
        };
        let _ = blocking(tell).await;
    }

    /// How long there is nothing to do.
    fn rest(&self, app: &App, is_open: bool, linked: &[RepoToAsk]) -> Duration {
        let every = self.asking.every;
        if let Some(until) = lock(&self.limits).until(app.store.now()) {
            let left = u64::try_from(until - app.store.now()).unwrap_or(0);
            return Duration::from_millis(left).min(every);
        }
        if let Some(wait) = self.rest_for_work() {
            return wait.min(every);
        }
        let left = |asked: Option<Instant>, pause: Duration| {
            asked.map_or(Duration::ZERO, |at| pause.saturating_sub(at.elapsed()))
        };
        let went = *self.went.borrow();
        if went != Went::Fine || linked.is_empty() {
            // Without the program nothing was asked, so no time counts from that. Whoever opens
            // the page has it looked for at once.
            if went == Went::NoProgram || linked.is_empty() && !is_open {
                return every;
            }
            return left(*lock(&self.checked), self.between(is_open)).min(every);
        }
        let known = lock(&self.repos);
        let each = known
            .values()
            .map(|one| left(one.asked, self.pause_of(one)));
        each.min().unwrap_or(every).min(every)
    }

    fn write_down(&self, app: &App, name: &str, error: &CoreError) {
        let why = without_folder(&app.store, &error.to_string());
        app.settings.log.line(format!("{name} failed: {why}"));
    }
}

/// An answer that took too long, including a nap, has to be asked for again.
fn is_stale(passed: Ms, awake: Ms, patience: Duration) -> bool {
    passed > Ms::try_from(patience.as_millis()).unwrap_or(Ms::MAX) || passed - awake > NAP
}

/// Follows the linked repositories until the server stops. If `gh` is at work then, nobody
/// touches it.
pub(crate) async fn follow(app: Arc<App>) {
    let github = &app.github;
    if github.is_off {
        return;
    }
    // A repository can be linked at any moment, and nobody should wait a minute for the first
    // look.
    let wake = Arc::clone(&github.wake);
    app.store.when_changed(Box::new(move |_| wake.notify_one()));
    loop {
        let round = AssertUnwindSafe(github.round(&app)).catch_unwind().await;
        let rest = round.unwrap_or_else(|_| {
            app.settings
                .log
                .line("The GitHub update stopped unexpectedly");
            github.asking.every
        });
        // However little there is to wait for: a mistake here must not keep the Mac busy.
        if timeout(rest.max(LEAST), github.wake.notified())
            .await
            .is_ok()
        {
            sleep(GATHERING).await;
        }
    }
}

/// What a look has found out for the next one.
struct Seen {
    work: Option<WorkPass>,
    name: String,
    refreshed: bool,
    through: Option<Ms>,
    started_at: Option<Ms>,
    open: Option<String>,
    closed: Option<String>,
    since: Option<Ms>,
    quiet: bool,
    left_out: bool,
}

/// Everything about the repositories that the owner can link. It goes on if the page goes away:
/// nobody would hear of a `gh` that hangs otherwise.
pub(crate) async fn to_choose(app: &Arc<App>) -> Result<Vec<RepoChoice>, Refusal> {
    if app.github.is_off {
        return Ok(Vec::new());
    }
    let asked = {
        let app = Arc::clone(app);
        task::spawn(async move { app.github.choices(&app).await })
    };
    tokio::select! {
        choices = asked => choices.map_err(|_| Refusal::crashed())?,
        () = app.live.over() => Err(CoreError::Stopping.into()),
    }
}

/// GitHub makes no difference between capitals and small letters.
fn key(name: &str) -> String {
    name.to_ascii_lowercase()
}

/// Reads one thing on each line, and says how many of them can't be read.
fn lines_of<T: DeserializeOwned>(body: &str) -> (Vec<T>, usize) {
    let lines: Vec<&str> = body
        .lines()
        .filter(|line| !line.trim().is_empty())
        .collect();
    let read = lines
        .iter()
        .filter_map(|line| serde_json::from_str(line).ok());
    let read: Vec<T> = read.collect();
    let odd = lines.len() - read.len();
    (read, odd)
}

#[cfg(test)]
#[path = "github_tests.rs"]
mod github_tests;
