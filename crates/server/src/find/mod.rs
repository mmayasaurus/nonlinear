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
const FAILED: &str = "The search model stopped. Try again in Settings > Search.";

#[derive(Clone, Copy, PartialEq, Eq)]
enum Start {
    Refresh,
    ReadNew,
    MakeAnew,
}

#[derive(Default)]
pub(crate) struct Finder {
    pub(crate) notes: crate::docs_folders::Notes,
    state: Mutex<State>,
    // Only callers take this lock. The retiring thread can still publish or
    // finish a download without waiting for the caller that is joining it.
    control: Mutex<Control>,
    program: Arc<Mutex<Option<crate::programs::Asked>>>,
}

#[derive(Default)]
struct Control {
    thread: Option<std::thread::JoinHandle<()>>,
    paused: bool,
}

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
    fn started(&mut self, settings: Finding, send: mpsc::Sender<work::Request>) {
        self.active = Some((settings, send));
        self.progress = Some(FindingProgress {
            reading: true,
            ..Default::default()
        });
    }

    fn retire(&mut self) {
        self.stop.store(true, Ordering::Release);
        *self = Self::default();
    }
}

impl Finder {
    fn lock(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn control(&self) -> MutexGuard<'_, Control> {
        self.control.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn retire(&self, control: &mut Control) -> bool {
        self.lock().retire();
        let Some(thread) = control.thread.take() else {
            return true;
        };
        let began = Instant::now();
        while !thread.is_finished() {
            if began.elapsed() >= Duration::from_secs(5) {
                // Drop Asked, which owns and ends the entire group. Never
                // signal a PID from a previous run or an owner's own model.
                self.program
                    .lock()
                    .unwrap_or_else(PoisonError::into_inner)
                    .take();
                // Give the worker a chance to finish unwinding the failed request.
                let killed = Instant::now();
                while !thread.is_finished() && killed.elapsed() < Duration::from_millis(200) {
                    std::thread::sleep(Duration::from_millis(10));
                }
                if !thread.is_finished() {
                    control.thread = Some(thread);
                    return false;
                }
                break;
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        thread.join().is_ok()
    }

    pub fn stop(&self) -> bool {
        let mut control = self.control();
        control.paused = true;
        self.retire(&mut control)
    }

    pub fn resume(&self, app: &Arc<App>) {
        app.store.resume_pdfs();
        let mut control = self.control();
        control.paused = false;
        let Some(retiring) = control.thread.as_ref() else {
            drop(control);
            self.refresh(app);
            return;
        };
        // The restore timed out. Leave the handle in place so no caller
        // can start another worker before this one finishes.
        let id = retiring.thread().id();
        let app = Arc::downgrade(app);
        if std::thread::Builder::new()
            .name("resume-finding".into())
            .spawn(move || {
                loop {
                    let Some(app) = app.upgrade() else { return };
                    {
                        let control = app.finder.control();
                        let Some(worker) = &control.thread else {
                            return;
                        };
                        if control.paused || worker.thread().id() != id {
                            return;
                        }
                        if worker.is_finished() {
                            drop(control);
                            app.finder.refresh(&app);
                            return;
                        }
                    }
                    drop(app);
                    std::thread::sleep(Duration::from_millis(25));
                }
            })
            .is_err()
        {
            self.lock().trouble = Some(FAILED.into());
        }
    }

    pub fn state(&self, app: &App) -> FindingState {
        let installed = downloads::present(app);
        let restored = app.store.finding_after_backup().unwrap_or(false);
        let state = self.lock();
        FindingState {
            files: downloads::details(),
            installed,
            getting: state.getting,
            progress: state.progress.clone(),
            trouble: state.trouble.clone().or_else(|| {
                (restored && !state.getting).then(|| nonlinear_core::find::AFTER_BACKUP.into())
            }),
            supported: downloads::supported(app),
        }
    }

    pub fn change(&self, app: &Arc<App>, ctx: &Ctx, action: FindingAction) -> Result<(), Refusal> {
        if app.is_practice() || app.is_only_looked_at() || ctx.actor != nonlinear_core::Actor::Owner
        {
            return Err(Refusal::forbidden(
                "Open Settings > Search in your usual window to change this.",
            ));
        }
        let mut control = self.control();
        if control.paused || app.asked.is_over() {
            return Err(Refusal::invalid(WAITING));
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
                        "First, turn on Search and briefings. Under Search model, choose “The two downloads.”",
                    ));
                }
                if self.lock().getting {
                    return Ok(());
                }
                self.start(app, &mut control, prefs, Start::ReadNew, Some(ctx.clone()))?;
            }
            FindingAction::Stop | FindingAction::RemoveDownloads => {
                let ended = self.retire(&mut control);
                app.store.set_pref(ctx, "finding.meaning", false.into())?;
                if !ended {
                    return Err(Refusal::invalid(WAITING));
                }
                if action == FindingAction::RemoveDownloads {
                    downloads::remove(app).map_err(Refusal::invalid)?;
                }
            }
            FindingAction::ReadNew | FindingAction::MakeAnew => {
                let start = if action == FindingAction::ReadNew {
                    Start::ReadNew
                } else {
                    Start::MakeAnew
                };
                self.begin(app, &mut control, start)?;
            }
        }
        Ok(())
    }

    pub fn refresh(&self, app: &Arc<App>) {
        let mut control = self.control();
        if let Err(error) = self.begin(app, &mut control, Start::Refresh) {
            self.lock().trouble = Some(error.message);
        }
    }

    fn begin(&self, app: &Arc<App>, control: &mut Control, start: Start) -> Result<(), Refusal> {
        if control.paused || app.asked.is_over() || app.is_only_looked_at() || app.is_practice() {
            return Ok(());
        }
        let settings = app.store.finding().inspect_err(|_| {
            self.retire(control);
        })?;
        let state = self.lock();
        if state.getting && settings.enabled && settings.engine.is_none() {
            return Ok(());
        }
        if !settings.enabled || !settings.meaning {
            let active = state.getting
                || state.active.is_some()
                || state.progress.is_some()
                || state.retry.is_some();
            drop(state);
            if active {
                self.retire(control);
            }
            return Ok(());
        }
        if settings.engine.is_none() && !downloads::present(app) {
            drop(state);
            self.retire(control);
            self.lock().trouble = Some(downloads::MISSING.into());
            return Ok(());
        }
        if start == Start::Refresh
            && let Some((previous, after)) = &state.retry
            && previous == &settings
            && after.is_none_or(|time| Instant::now() < time)
        {
            return Ok(());
        }
        if start == Start::Refresh
            && let Some((old, send)) = &state.active
            && old == &settings
            && send.send(work::Request::Refresh).is_ok()
        {
            return Ok(());
        }
        drop(state);
        self.start(app, control, settings, start, None)
    }

    fn start(
        &self,
        app: &Arc<App>,
        control: &mut Control,
        mut settings: Finding,
        start: Start,
        download: Option<Ctx>,
    ) -> Result<(), Refusal> {
        if !self.retire(control) {
            return Err(Refusal::invalid(WAITING));
        }
        let mut state = self.lock();
        let stop = state.stop.clone();
        let (send, received) = mpsc::channel();
        state.getting = download.is_some();
        if !state.getting {
            state.started(settings.clone(), send.clone());
        }
        let app = Arc::downgrade(app);
        let task = std::thread::Builder::new()
            .name(if state.getting { "finding-download" } else { "finder" }.into())
            .spawn(move || {
                if let Some(ctx) = download {
                    let got = downloads::get(&app, &stop);
                    let Some(app) = app.upgrade() else { return };
                    let mut state = app.finder.lock();
                    if stop.load(Ordering::Acquire) { return; }
                    state.getting = false;
                    let enabled = got.and_then(|()| {
                        settings = app.store.finding().map_err(|_| FAILED)?;
                        if !settings.enabled || settings.engine.is_some() {
                            return Err("Your search settings changed during the download. Check Settings > Search before turning on search by meaning.");
                        }
                        app.store.set_pref(&ctx, "finding.meaning", true.into()).map_err(|_| FAILED)
                    });
                    if let Err(reason) = enabled {
                        state.trouble = Some(reason.into());
                        return;
                    }
                    settings.meaning = true;
                    state.started(settings.clone(), send);
                }
                if let Err(reason) = work::run(&app, &settings, &stop, received, start)
                    && let Some(app) = app.upgrade() {
                    let mut state = app.finder.lock();
                    if !stop.load(Ordering::Acquire) {
                        state.trouble = Some(reason.into());
                        if let Some(progress) = &mut state.progress { progress.reading = false; }
                        let after = Some(Instant::now() + Duration::from_secs(60));
                        #[cfg(target_os = "macos")]
                        let after = if reason == MEMORY { None } else { after };
                        state.retry = Some((settings, after));
                        state.active = None;
                    }
                }
            }).map_err(|_| {
                state.retire();
                Refusal::invalid(FAILED)
            })?;
        control.thread = Some(task);
        Ok(())
    }

    /// A cold start can outlast the first search. Let the window ask again
    /// as soon as the reader has had a chance to catch up.
    pub fn waiting_progress(&self, reason: Option<&str>) -> Option<FindingProgress> {
        if reason != Some(WAITING) {
            return None;
        }
        let state = self.lock();
        state.active.as_ref()?;
        state.progress.clone()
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
            take.recv().map_err(|_| FAILED.to_owned())?
        } else {
            take.recv_timeout(Duration::from_millis(settings.wait_ms))
                .map_err(|_| WAITING.to_owned())?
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
    let (files, omitted) = crate::docs_folders::matching(app, ctx, window, words, limit)?;
    if !files.is_empty() {
        found.total += files.len() + omitted;
        found.more += omitted;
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
                    line: None,
                    pdf_page: None,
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
    #[allow(clippy::unwrap_used)]
    fn resuming_a_failed_restore_restarts_after_the_worker_leaves() {
        use nonlinear_core::testing::{Bench, owner_ctx};
        let b = Bench::new();
        b.store
            .set_pref(&owner_ctx(), "finding.meaning", true.into())
            .unwrap();
        let app = Arc::new(App::new(Arc::new(b.store), 0, crate::Settings::default()).unwrap());
        let (finish, wait) = mpsc::channel();
        // The stop deadline expired. The retiring handle still owns the worker.
        app.finder.control().paused = true;
        app.finder.control().thread = Some(std::thread::spawn(move || {
            let _ = wait.recv();
        }));
        app.finder.resume(&app);
        finish.send(()).unwrap();
        let until = Instant::now() + Duration::from_secs(2);
        while app.finder.state(&app).trouble.is_none() && Instant::now() < until {
            std::thread::sleep(Duration::from_millis(10));
        }
        // There are no downloads in a test copy. A fresh check should say so.
        assert_eq!(
            app.finder.state(&app).trouble.as_deref(),
            Some(downloads::MISSING)
        );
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
