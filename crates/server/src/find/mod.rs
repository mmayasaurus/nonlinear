//! Only the window can start a download. A question can wait for its
//! own numbers, never for a library build.
mod downloads;
mod engine;
pub use engine::read_pdf;
mod work;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError, mpsc};
use std::time::{Duration, Instant};

use crate::{App, refusal::Refusal};
use nonlinear_core::{
    Ctx,
    find::{Finding, Meaning},
};
use nonlinear_wire::{
    FindHit, FindPlace, FindWhy, FindingAction, FindingProgress, FindingState, Finds, How,
};

const WAITING: &str = "The model is still reading. Try again in a moment.";
#[cfg(target_os = "macos")]
const MEMORY: &str = "The search model used more memory than you chose. Raise the amount in More options and try again.";
const FAILED: &str = "The search model stopped. Try again in Finding.";

#[derive(Clone, Copy, PartialEq, Eq)]
enum Start {
    Refresh,
    ReadNew,
    MakeAnew,
}

#[derive(Default)]
pub(crate) struct Finder(Mutex<State>);

#[derive(Default)]
struct State {
    stop: Arc<AtomicBool>,
    getting: bool,
    progress: Option<FindingProgress>,
    trouble: Option<String>,
    // Keep a failed model from starting on every housekeeping tick.
    // A changed choice or an explicit retry always gets through.
    retry: Option<(Finding, Option<Instant>)>,
    active: Option<(Finding, mpsc::Sender<work::Request>)>,
}

impl State {
    fn retire(&mut self) {
        self.stop.store(true, Ordering::Release);
        *self = Self::default();
    }
}

impl Finder {
    fn lock(&self) -> MutexGuard<'_, State> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn stop(&self) {
        self.lock().retire();
    }

    pub fn state(&self, app: &App) -> FindingState {
        let installed = downloads::present(app);
        let state = self.lock();
        FindingState {
            files: downloads::details(),
            installed,
            getting: state.getting,
            progress: state.progress.clone(),
            trouble: state.trouble.clone(),
            supported: downloads::supported(app),
        }
    }

    pub fn change(&self, app: &Arc<App>, ctx: &Ctx, action: FindingAction) -> Result<(), Refusal> {
        if app.is_practice() || app.is_only_looked_at() || ctx.actor != nonlinear_core::Actor::Owner
        {
            return Err(Refusal::forbidden(
                "Open Finding in your usual window to change this.",
            ));
        }
        match action {
            FindingAction::GetReady => {
                if !downloads::supported(app) {
                    return Err(Refusal::invalid(
                        "Use the Mac app on Apple silicon to get the search files.",
                    ));
                }
                let prefs = app.store.finding()?;
                if !prefs.enabled || prefs.engine.is_some() {
                    return Err(Refusal::invalid(
                        "Turn on Finding and choose the two downloads first.",
                    ));
                }
                let mut state = self.lock();
                if state.getting {
                    return Ok(());
                }
                state.retire();
                state.getting = true;
                let stop = state.stop.clone();
                let app = Arc::downgrade(app);
                let ctx = ctx.clone();
                if std::thread::Builder::new()
                    .name("finding-download".into())
                    .spawn(move || {
                        let got = downloads::get(&app, &stop);
                        let Some(app) = app.upgrade() else { return; };
                        let mut state = app.finder.lock();
                        if stop.load(Ordering::Acquire) {
                            return;
                        }
                        state.getting = false;
                        let enabled = got.and_then(|()| {
                            let prefs = app.store.finding().map_err(|_| FAILED)?;
                            if !prefs.enabled || prefs.engine.is_some() {
                                return Err("Your choice changed during the download. Check Finding before turning on search by meaning.");
                            }
                            app.store
                                .set_pref(&ctx, "finding.meaning", true.into())
                                .map_err(|_| FAILED)
                        });
                        if let Err(reason) = enabled {
                            state.trouble = Some(reason.into());
                        } else {
                            drop(state);
                            app.finder.begin(&app, Start::ReadNew);
                        }
                    })
                    .is_err()
                {
                    state.retire();
                    return Err(Refusal::invalid(FAILED));
                }
            }
            FindingAction::Stop | FindingAction::RemoveDownloads => {
                let mut state = self.lock();
                state.retire();
                app.store.set_pref(ctx, "finding.meaning", false.into())?;
                drop(state);
                if action == FindingAction::RemoveDownloads {
                    downloads::remove(app).map_err(Refusal::invalid)?;
                }
            }
            FindingAction::ReadNew => self.begin(app, Start::ReadNew),
            FindingAction::MakeAnew => self.begin(app, Start::MakeAnew),
        }
        Ok(())
    }

    pub fn refresh(&self, app: &Arc<App>) {
        self.begin(app, Start::Refresh);
    }

    fn begin(&self, app: &Arc<App>, start: Start) {
        if app.is_only_looked_at() || app.is_practice() {
            return;
        }
        let Ok(settings) = app.store.finding() else {
            self.stop();
            return;
        };
        let mut state = self.lock();
        if state.getting {
            if !settings.enabled || settings.engine.is_some() {
                state.retire();
            } else {
                return;
            }
        }
        if !settings.enabled || !settings.meaning {
            if state.active.is_some() || state.progress.is_some() || state.retry.is_some() {
                state.retire();
            }
            return;
        }
        if start == Start::Refresh
            && let Some((previous, after)) = &state.retry
            && previous == &settings
            && after.is_none_or(|time| Instant::now() < time)
        {
            return;
        }
        if start == Start::Refresh
            && let Some((old, send)) = &state.active
            && old == &settings
            && send.send(work::Request::Refresh).is_ok()
        {
            return;
        }
        state.retire();
        let stop = state.stop.clone();
        let (send, received) = mpsc::channel();
        state.active = Some((settings.clone(), send));
        let app = Arc::downgrade(app);
        if std::thread::Builder::new()
            .name("finder".into())
            .spawn(move || {
                let result = work::run(&app, &settings, &stop, received, start);
                if let Err(reason) = result
                    && let Some(app) = app.upgrade()
                {
                    let mut state = app.finder.lock();
                    if !stop.load(Ordering::Acquire) {
                        state.trouble = Some(reason.into());
                        let after = Some(Instant::now() + Duration::from_secs(60));
                        #[cfg(target_os = "macos")]
                        let after = if reason == MEMORY { None } else { after };
                        state.retry = Some((settings, after));
                        state.active = None;
                    }
                }
            })
            .is_err()
        {
            state.active = None;
            state.trouble = Some(FAILED.into());
        }
    }

    /// A cold start can outlast the first search. Let the window ask again
    /// as soon as the reader has had a chance to catch up.
    pub fn waiting_progress(&self, reason: Option<&str>) -> Option<FindingProgress> {
        if reason != Some(WAITING) {
            return None;
        }
        let state = self.lock();
        state
            .active
            .as_ref()
            .map(|_| state.progress.clone().unwrap_or_default())
    }

    pub fn question(&self, settings: &Finding, how: How, words: &str) -> Result<Meaning, String> {
        if !settings.enabled || !settings.meaning || how == How::Words || words.trim().is_empty() {
            return Err("Search by meaning is off.".into());
        }
        let (give, take) = mpsc::sync_channel(1);
        {
            let state = self.lock();
            if let Some(reason) = &state.trouble {
                return Err(reason.clone());
            }
            let Some((old, send)) = &state.active else {
                return Err(WAITING.into());
            };
            if old != settings {
                return Err(WAITING.into());
            }
            let until = (settings.wait_ms > 0)
                .then(|| {
                    std::time::Instant::now().checked_add(Duration::from_millis(settings.wait_ms))
                })
                .flatten();
            send.send(work::Request::Question(words.into(), give, until))
                .map_err(|_| FAILED)?;
        }
        if settings.wait_ms == 0 {
            take.recv().map_err(|_| FAILED.into())
        } else {
            take.recv_timeout(Duration::from_millis(settings.wait_ms))
                .map_err(|_| WAITING.into())
        }
    }
}

pub fn add_folders(
    app: &App,
    ctx: &Ctx,
    window: bool,
    words: &str,
    limit: usize,
    found: &mut Finds,
) -> Result<(), Refusal> {
    let files = crate::docs_folders::matching(app, ctx, window, words)?;
    if !files.is_empty() {
        found.closest = None;
        let exact = found.hits.first().is_some_and(|h| h.hit.place == "id");
        let files = files
            .into_iter()
            .map(|hit| FindHit {
                at: FindPlace {
                    id: 0,
                    version: hit.at,
                    from: 0,
                    to: 0,
                },
                hit,
                heading: Vec::new(),
                checked: None,
                why: FindWhy::Words,
            })
            .collect();
        found.more += crate::docs_folders::merge(&mut found.hits, files, exact, limit);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[allow(clippy::unwrap_used)]
    fn a_test_copy_cannot_fetch_files_and_default_search_starts_nothing() {
        use nonlinear_core::testing::{Bench, owner_ctx};
        let b = Bench::new();
        let app = Arc::new(App::new(Arc::new(b.store), 0, crate::Settings::default()).unwrap());
        app.finder.refresh(&app);
        assert!(app.finder.lock().active.is_none());
        assert!(
            app.finder
                .change(&app, &owner_ctx(), FindingAction::GetReady)
                .is_err()
        );
        assert!(!app.store.dir().join("models").exists());
        assert!(!app.store.dir().join("finding.db").exists());
    }

    #[test]
    fn words_bypass_the_worker_and_a_stalled_question_expires() {
        let finder = Finder::default();
        let prefs = Finding {
            meaning: true,
            wait_ms: 2,
            ..Finding::default()
        };
        let (send, take) = mpsc::channel();
        finder.lock().active = Some((prefs.clone(), send));
        assert!(finder.question(&prefs, How::Words, "receipts").is_err());
        assert!(take.try_recv().is_err());
        assert!(
            matches!(finder.question(&prefs, How::Best, "receipts"), Err(message) if message == WAITING)
        );
        let stop = finder.lock().stop.clone();
        finder.stop();
        assert!(stop.load(Ordering::Acquire));
        assert!(matches!(
            take.try_recv(),
            Ok(work::Request::Question(_, _, Some(_)))
        ));
    }
}
