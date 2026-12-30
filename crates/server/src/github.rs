//! The link to GitHub: looks at the linked repositories once a minute, and hands what it saw to
//! the core. That knows which issues a pull request is about and what it does to them.
//!
//! It is a task of its own and no regular job: a GitHub that is slow would hold up the
//! backups and the claims otherwise. `gh.rs` has the program that is asked.

use std::collections::{BTreeMap, HashSet};
use std::panic::AssertUnwindSafe;
use std::path::PathBuf;
use std::sync::{Arc, Mutex as Lock, MutexGuard, PoisonError};
use std::time::Duration;

use axum::http::StatusCode;
use futures_util::FutureExt;
use jiff::Timestamp;
use jiff::fmt::rfc2822;
use nonlinear_core::{
    CoreError, Ms, Part, PullState, RepoFacts, RepoSeen, RepoToAsk, SeenPull, Trouble, is_repo_name,
};
use nonlinear_wire::{CopyKind, GhState, GitHubNow, RepoChoice, RepoNow};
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

/// What is wanted of each pull request, one on a line. Without this an answer has many times
/// as much in it.
const PULLS: &str = ".[]|{number,title,body,state,draft,created_at,closed_at,merged_at,updated_at,\
    by:.user.type,\
    branch:.head.ref,commit:.head.sha,from:.head.repo.full_name,base:.base.ref,stack_base:.stack.base.ref,\
    repo:.base.repo.full_name,repo_id:.base.repo.id,private:.base.repo.private,\
    default_branch:.base.repo.default_branch}";
const REPOS: &str = ".[]|{full_name,private,pushed_at,archived}";

/// The type of an account that is a person's. The others are `Bot` and `Organization`, by the
/// schemas that GitHub publishes for its webhooks. The page about pull requests names no values,
/// so whatever else stands there is no person.
const A_PERSON: &str = "User";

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
const TROUBLE: &str = "GitHub can't answer for this one at the moment. Nonlinear goes on asking.";
/// The same about one of which something was left out.
const MISSING: &str = "Nonlinear couldn't read all pull requests of this repository, so some may be \
                       missing. A missing one is read again when something changes on it.";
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
    /// How many pages of pull requests are read in one look, at 50 each.
    pub pages: usize,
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
            pages: 40,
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

pub(crate) struct GitHub {
    asking: Asking,
    /// This copy of Nonlinear never asks.
    is_off: bool,
    gate: Mutex<Gate>,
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
    /// The tag of the last answer. If nothing has changed since, that costs nothing of the
    /// limit. It belongs to the address, and with another name all of this begins anew.
    tag: Option<String>,
    /// All that changed before this has been seen.
    until: Option<Ms>,
    looked_at: Option<Ms>,
    gone: bool,
    /// GitHub had no answer about it the last time, though it answers.
    is_odd: bool,
    asked: Option<Instant>,
    /// When its last turn was, whatever came of it.
    tried: Option<Instant>,
    /// When the last look began that found out everything until then.
    last_look: Option<(Ms, Option<Ms>)>,
    /// A look had to leave something out. So something may be missing, and nobody can tell for
    /// sure any more how all of it was at the last one.
    left_out: bool,
    /// All that are open were wanted then.
    was_whole: bool,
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

fn lock<T>(what: &Lock<T>) -> MutexGuard<'_, T> {
    what.lock().unwrap_or_else(PoisonError::into_inner)
}

impl Known {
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
            went: watch::Sender::new(Went::Unknown),
            limits: Lock::default(),
            page: Lock::default(),
            repos: Lock::default(),
            checked: Lock::default(),
            told: Lock::default(),
            wake: Arc::default(),
        }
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
            Went::Fine => "GitHub answers",
            Went::NoProgram => "GitHub's program gh isn't there",
            Went::NotSignedIn => "nobody is signed in to GitHub's program gh",
            Went::Away { .. } => "GitHub doesn't answer. It is tried again",
        };
        app.settings.log.line(line);
        app.live.name(Part::Teams);
    }

    /// Asks GitHub something. Everything goes through this, one thing after the other. The answer
    /// comes with when it was asked for, by the Mac's clock.
    async fn ask(&self, app: &App, question: &Question) -> Result<(Answer, Ms), No> {
        // Before anything is started, and again by whoever has waited for their turn.
        let mut gate = self.gate.lock().await;
        if self.is_off || lock(&self.limits).until(app.store.now()).is_some() {
            return Err(No::Answer);
        }
        let patience = Patience {
            waits: self.asking.patience,
            gives_up: self.asking.gives_up,
        };
        let began = app.store.elapsed();
        let asked = gate.ask(&self.asking.gh, question, patience).await;
        let (awake, elapsed) = app.store.elapsed();
        let passed = elapsed - began.1;
        if let Ok(answer) = &asked {
            if is_stale(passed, awake - began.0, patience.waits) {
                // Its turn is again at once. That says nothing about how GitHub is.
                return Err(No::Answer);
            }
            if question.is_about_one()
                && matches!(answer.status, 200 | 304)
                && let Some(date) = date_of(answer)
            {
                app.store.measured_github_time(date, began);
            }
        }
        drop(gate);
        let now = app.store.now();
        let away = Went::Away { since: now };
        let answer = match asked {
            Ok(answer) => answer,
            // What there is about the others can still be found out.
            Err(NoAnswer::Half) => return Err(No::Odd),
            Err(why) => {
                self.went(
                    app,
                    match why {
                        NoAnswer::NoProgram => Went::NoProgram,
                        NoAnswer::NotSignedIn => Went::NotSignedIn,
                        NoAnswer::Silent | NoAnswer::Half => away,
                    },
                );
                return Err(No::Answer);
            }
        };
        let had_to_wait = lock(&self.limits).until(now).is_some();
        lock(&self.limits).note(&answer, now);
        let no = match answer.status {
            200 | 304 => {
                self.went(app, Went::Fine);
                None
            }
            401 => {
                self.went(app, Went::NotSignedIn);
                Some(No::Answer)
            }
            403 | 429 if is_a_limit(&answer) => {
                lock(&self.limits).refused(&answer, now);
                // It has answered, and it knows who asks.
                self.went(app, Went::Fine);
                Some(No::Answer)
            }
            403 | 404 | 410 | 451 => {
                self.went(app, Went::Fine);
                Some(No::Gone)
            }
            // One that is too large for GitHub would hold up all others for ever otherwise. What
            // goes wrong with one says nothing about how GitHub is: the lists tell that.
            _ if question.is_about_one() => Some(No::Odd),
            _ => {
                self.went(app, away);
                Some(No::Answer)
            }
        };
        if !had_to_wait && lock(&self.limits).until(now).is_some() {
            app.settings
                .log
                .line("GitHub wants to be left alone for a while");
            app.live.name(Part::Teams);
        }
        // Only local changes, such as moving an issue by hand, need the Mac's time.
        no.map_or(Ok((answer, now.saturating_sub(passed))), Err)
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
        Ok(GitHubNow { gh, repos })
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
            "GitHub wants to be left alone for a while, because too much was asked. Try again in \
             a few minutes."
        } else {
            match went {
                Went::NoProgram => {
                    "GitHub's own program, gh, isn't on this Mac. Install it from cli.github.com, \
                     then try again."
                }
                Went::NotSignedIn => "Nobody is signed in to GitHub. Sign in, then try again.",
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
        for repo in linked {
            let known = {
                let mut all = lock(&self.repos);
                let known = all.entry(key(&repo.name)).or_default();
                // Another team has it since the last look, so that one has to be made anew.
                let is_new = repo.whole && !known.was_whole;
                let is_due = known
                    .asked
                    .is_none_or(|at| at.elapsed() >= self.pause_of(known));
                if !is_new && !is_due {
                    continue;
                }
                known.asked = Some(Instant::now());
                known.tried = known.asked;
                known.was_whole = repo.whole;
                known.clone()
            };
            let began = app.store.now();
            let looked = self.look(app, repo, &known).await;
            let now = app.store.now();
            let mut all = lock(&self.repos);
            let known = all.entry(key(&repo.name)).or_default();
            let before = (known.gone, known.is_odd, known.left_out);
            // Without an answer, or if that couldn't be saved, nothing is known about it.
            known.is_odd = match looked {
                Ok(_) | Err(No::Gone) => false,
                Err(No::Odd) => true,
                Err(No::Answer | No::Save) => known.is_odd,
            };
            match looked {
                Ok(seen) => {
                    (known.tag, known.until) = (seen.tag, seen.until);
                    known.left_out |= seen.left_out;
                    known.last_look = (!known.left_out).then_some((began, seen.answered_at));
                    (known.looked_at, known.gone) = (Some(now), false);
                    // If all of it is wanted again, that is for a team that came since.
                    known.was_whole = false;
                }
                Err(No::Gone) => (known.looked_at, known.gone) = (Some(now), true),
                Err(No::Answer) => {
                    // Its turn is as soon as there are answers again.
                    (known.asked, known.was_whole) = (None, false);
                    return;
                }
                // The first isn't GitHub's fault. The log has both.
                Err(No::Save | No::Odd) => {}
            }
            let after = (known.gone, known.is_odd, known.left_out);
            drop(all);
            if after.1 != before.1 {
                app.settings.log.line(match after.1 {
                    true => "GitHub can't answer for one of the repositories. It is tried again",
                    false => "GitHub answers for that repository again",
                });
            }
            if after != before {
                app.live.name(Part::Teams);
            }
        }
    }

    fn pause_of(&self, known: &Known) -> Duration {
        match known.gone {
            true => self.asking.gone,
            false => self.asking.every,
        }
    }

    /// Looks at one repository, and hands what is new there to the core. Nothing if nothing is.
    async fn look(&self, app: &Arc<App>, repo: &RepoToAsk, known: &Known) -> Result<Seen, No> {
        let address = |state: &str| {
            let name = &repo.name;
            format!("repos/{name}/pulls?state={state}&sort=updated&direction=desc&per_page=50")
        };
        let mut open = Pulls::default();
        if repo.whole {
            // The oldest can be on the last of a hundred pages if all are asked for.
            self.read(app, address("open"), None, None, &mut open)
                .await?;
        }
        // Without either of the first two nobody has ever looked, and then only what was closed
        // since this look began counts.
        let until = known.until.max(repo.known_until).or(open.answered_at);
        // Unchanged says nothing about what a team wants that wasn't there before.
        let tag = known.tag.clone().filter(|_| !repo.whole);
        let mut all = Pulls::default();
        if !self.read(app, address("all"), tag, until, &mut all).await? {
            // An unchanged answer can still be the first dated look after going back.
            all.tag.clone_from(&known.tag);
        }
        let odd = open.odd + all.odd;
        // Once, and not each minute if none can be read.
        if odd > 0 && !known.is_odd {
            let log = &app.settings.log;
            log.line(format!("{odd} pull requests of a repository can't be read"));
        }
        if odd > 0 && all.seen.is_empty() {
            // Then GitHub says it in another way by now, and it isn't an empty repository.
            return Err(No::Odd);
        }
        // The next look goes on from the newest, so nobody asks for these again. If nobody knows
        // of a time to look back to, the oldest were closed before it was linked.
        let left_out = odd > 0 || open.is_cut_short || (all.is_cut_short && until.is_some());
        // By the first answer: whatever was closed since then was open when it was linked.
        let answered_at = open.answered_at.or(all.answered_at);

        let newest = all.seen.iter().map(|(_, pull)| pull.updated_at).max();
        // Those that came last are first, because they are newer.
        let mut seen = all.seen;
        seen.extend(open.seen);
        let facts = seen.first().map(|(facts, _)| facts.clone());
        let pulls: Vec<SeenPull> = seen.into_iter().map(|(_, pull)| pull).collect();
        let about = RepoSeen {
            linked_as: repo.name.clone(),
            whole: repo.whole,
            answered_at: answered_at.unwrap_or_else(|| app.store.now()),
            // Without a time in one of the answers nobody can tell for that one.
            ahead: open.ahead.into_iter().chain(all.ahead).min().flatten(),
            last_look: known.last_look,
            facts,
        };
        let saved = {
            let app = Arc::clone(app);
            let save = move || match app.store.is_in_place() {
                true => app.store.saw_pulls(&about, &pulls).map(drop),
                false => Err(CoreError::Stopping),
            };
            blocking(save).await.map_err(|_| No::Save)?
        };
        match saved {
            Ok(()) => Ok(Seen {
                answered_at,
                tag: all.tag,
                until: newest.max(until),
                left_out,
            }),
            // Another repository has this name now.
            Err(CoreError::NotFound(_)) => Err(No::Gone),
            Err(CoreError::Stopping | CoreError::GoingBack) => Err(No::Save),
            Err(error) => {
                self.write_down(app, "saving what GitHub said", &error);
                Err(No::Save)
            }
        }
    }

    /// Reads pages of pull requests, the newest first, until everything on one has been seen
    /// before. Says no if nothing has changed since the answer with this tag.
    async fn read(
        &self,
        app: &App,
        address: String,
        tag: Option<String>,
        until: Option<Ms>,
        into: &mut Pulls,
    ) -> Result<bool, No> {
        // The name was checked when it was linked, and again here.
        let mut next = Some(Question::to(address).ok_or(No::Gone)?);
        for page in 0..self.asking.pages {
            let Some(mut question) = next else {
                return Ok(true);
            };
            question.only = Some(PULLS);
            question.unless = tag.clone().filter(|_| page == 0);
            let (answer, asked_at) = self.ask(app, &question).await?;
            // GitHub gives whole seconds, and it answered after it was asked. So this is less
            // than the truth, if anything, and what happened there never seems later than it was.
            into.ahead
                .push(date_of(&answer).map(|date| asked_at - date - 1000));
            if page == 0 {
                into.answered_at = date_of(&answer);
                into.tag = answer.header("etag").map(Into::into);
            }
            if answer.status == 304 {
                return Ok(false);
            }
            let (lines, odd) = lines_of::<Line>(&answer.body);
            into.odd += odd;
            let oldest = lines.last().map(|line| line.updated_at.0);
            into.seen.extend(lines.into_iter().map(Line::read));
            next = answer.next();
            // Several can have changed in the same second.
            if oldest
                .zip(until)
                .is_some_and(|(oldest, until)| oldest < until)
            {
                return Ok(true);
            }
        }
        if next.is_some() {
            into.is_cut_short = true;
            app.settings.log.line(
                "a repository has more pull requests than Nonlinear reads at once, so the oldest \
                 were left out",
            );
        }
        Ok(true)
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
            app.settings.log.line("looking at GitHub crashed");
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
    answered_at: Option<Ms>,
    tag: Option<String>,
    until: Option<Ms>,
    left_out: bool,
}

/// What stood on some pages.
#[derive(Default)]
struct Pulls {
    seen: Vec<(RepoFacts, SeenPull)>,
    /// How many can't be read. One of them must not hold up all the others for ever.
    odd: usize,
    is_cut_short: bool,
    /// How far the Mac's clock is ahead of GitHub's by each answer, or nothing if that one
    /// didn't say.
    ahead: Vec<Option<Ms>>,
    answered_at: Option<Ms>,
    tag: Option<String>,
}

/// A time as GitHub writes it, such as `2026-12-27T01:09:56Z`.
#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(try_from = "String")]
struct Time(Ms);

impl TryFrom<String> for Time {
    type Error = jiff::Error;

    fn try_from(text: String) -> Result<Time, jiff::Error> {
        Ok(Time(text.parse::<Timestamp>()?.as_millisecond()))
    }
}

/// A pull request as `PULLS` asks for it.
#[derive(Deserialize)]
struct Line {
    number: u32,
    title: String,
    body: Option<String>,
    state: String,
    #[serde(default)]
    draft: bool,
    created_at: Time,
    closed_at: Option<Time>,
    merged_at: Option<Time>,
    updated_at: Time,
    branch: String,
    commit: String,
    from: Option<String>,
    base: String,
    stack_base: Option<String>,
    /// What kind of account has opened it.
    by: Option<String>,
    repo: String,
    repo_id: i64,
    private: bool,
    default_branch: String,
}

impl Line {
    fn read(self) -> (RepoFacts, SeenPull) {
        let state = match (self.merged_at, self.state.as_str()) {
            (Some(_), _) => PullState::Merged,
            (None, "closed") => PullState::Closed,
            _ if self.draft => PullState::Draft,
            _ => PullState::Open,
        };
        let facts = RepoFacts {
            github_id: self.repo_id,
            name: self.repo,
            private: self.private,
            default_branch: self.default_branch,
        };
        let pull = SeenPull {
            number: self.number,
            title: self.title,
            body: self.body.unwrap_or_default(),
            branch: self.branch,
            base: self.base,
            stack_base: self.stack_base,
            commit: self.commit,
            state,
            from: self.from,
            by_a_person: self.by.as_deref() == Some(A_PERSON),
            created_at: self.created_at.0,
            closed_at: self.closed_at.map(|at| at.0),
            merged_at: self.merged_at.map(|at| at.0),
            updated_at: self.updated_at.0,
        };
        (facts, pull)
    }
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
