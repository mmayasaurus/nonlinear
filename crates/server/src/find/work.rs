//! A single worker owns the model and its batches. Only an immutable snapshot
//! goes to a question. Stopping retires the channel with all its answers.
use std::collections::{HashMap, VecDeque};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Weak, mpsc};
use std::time::{Duration, Instant};

use nonlinear_core::find::{Cache, Cached, Finding, Kind, Meaning, Numbers, Prepared, Work};
use nonlinear_wire::FindingProgress;

use super::{FAILED, Start, engine::Engine};
use crate::App;

pub(super) enum Request {
    Question(String, mpsc::SyncSender<Meaning>, Option<Instant>),
    Refresh,
}

#[derive(Default)]
struct Library {
    at: Option<i64>,
    cache: Option<Cache>,
    ready: Arc<Prepared>,
    left: VecDeque<Work>,
    progress: FindingProgress,
    pages: HashMap<i64, usize>,
}

impl Library {
    fn refresh(
        &mut self,
        app: &App,
        prefs: &Finding,
        stop: &AtomicBool,
        anew: bool,
    ) -> Result<(), &'static str> {
        let event = app.store.newest().map_err(|_| FAILED)?.event;
        if self.at == Some(event) {
            return Ok(());
        }
        if let Some(at) = self.at {
            use nonlinear_wire::Part;
            let changes = app.store.changes_since(at).map_err(|_| FAILED)?;
            if !changes.too_many
                && changes.issues.is_empty()
                && !changes.parts.iter().any(|p| {
                    matches!(
                        p,
                        Part::Pages
                            | Part::Trash
                            | Part::Brain
                            | Part::Projects
                            | Part::Teams
                            | Part::Notes
                            | Part::Fields
                    )
                })
            {
                self.at = Some(changes.at);
                return Ok(());
            }
        }
        let cache = app.store.finding_round();
        let work = app.store.finding_work(prefs.words).map_err(|_| FAILED)?;
        let ready = app
            .store
            .prepared_passages(&cache, &work, prefs.engine, anew, stop)
            .map_err(|_| FAILED)?;
        self.ready = Arc::new(ready);
        self.cache = Some(cache);
        self.replace(event, work);
        Ok(())
    }

    fn replace(&mut self, event: i64, work: Vec<Work>) {
        self.pages.clear();
        self.left.clear();
        for piece in work {
            let at = piece.passage.at;
            if at.kind == Kind::Page {
                self.pages.entry(at.id).or_default();
            }
            if !self.ready.contains_key(&at) {
                if at.kind == Kind::Page {
                    *self.pages.entry(at.id).or_default() += 1;
                }
                self.left.push_back(piece);
            }
        }
        self.progress.total = self.pages.len();
        self.progress.done = self.pages.values().filter(|&&n| n == 0).count();
        self.progress.remaining = self.left.len();
        self.at = Some(event);
    }

    fn accept(&mut self, rows: Vec<Cached>) {
        let ready = Arc::make_mut(&mut self.ready);
        for (_, _, row) in rows {
            let Some(piece) = self.left.pop_front() else {
                break;
            };
            let piece = piece.passage;
            ready.insert(piece.at, (piece.print, row));
            self.progress.remaining = self.left.len();
            if piece.at.kind == Kind::Page
                && let Some(count) = self.pages.get_mut(&piece.at.id)
            {
                *count -= 1;
                if *count == 0 {
                    self.progress.done += 1;
                }
            }
        }
    }

    fn publish(&self, app: &App, stop: &AtomicBool) {
        let mut state = app.finder.lock();
        if !stop.load(Ordering::Acquire) {
            state.progress = Some(self.progress.clone());
        }
    }
}

pub(super) fn run(
    app: &Weak<App>,
    prefs: &Finding,
    stop: &AtomicBool,
    recv: mpsc::Receiver<Request>,
    start: Start,
) -> Result<(), &'static str> {
    let mut library = Library::default();
    let mut model = None;
    let mut last = Instant::now();
    #[cfg(target_os = "macos")]
    let mut measured = None;
    let mut refresh = true;
    let mut anew = start == Start::MakeAnew;
    let manual = prefs.when == "manual";
    let mut one_run = manual && start != Start::Refresh;
    let mut checked = None;
    let mut resting = manual && !one_run;
    let quiet = Duration::from_secs(prefs.quiet_minutes.saturating_mul(60));
    while !stop.load(Ordering::Acquire) {
        if refresh {
            let Some(app) = app.upgrade() else {
                break;
            };
            library.refresh(&app, prefs, stop, anew)?;
            anew = false;
            library.publish(&app, stop);
            refresh = false;
        }
        if one_run && library.left.is_empty() {
            one_run = false;
            resting = true;
        }
        if !manual
            && !library.left.is_empty()
            && checked.is_none_or(|at: Instant| at.elapsed() >= Duration::from_secs(10))
        {
            resting = !super::engine::can_read(&prefs.when, stop);
            checked = Some(Instant::now());
        }
        let wait = if library.left.is_empty() || resting {
            Duration::from_secs(1)
        } else {
            Duration::ZERO
        };
        let request = match recv.recv_timeout(wait) {
            Ok(Request::Refresh) => {
                refresh = !one_run;
                continue;
            }
            Ok(Request::Question(words, give, until)) => {
                if until.is_some_and(|at| Instant::now() >= at) {
                    continue;
                }
                Some((words, give, until))
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => break,
            Err(mpsc::RecvTimeoutError::Timeout) => None,
        };
        if request.is_none() && (library.left.is_empty() || resting) {
            if !quiet.is_zero() && last.elapsed() >= quiet {
                model = None;
            }
            continue;
        }
        if stop.load(Ordering::Acquire) {
            break;
        }
        if model.is_none() || prefs.engine.is_some() {
            let Some(app) = app.upgrade() else {
                break;
            };
            if model.is_none() {
                let (opened, probe) = Engine::open(&app, prefs.engine, stop)?;
                let cache = library.cache.as_ref().ok_or(FAILED)?;
                if !app
                    .store
                    .same_reader(cache, &probe, stop)
                    .map_err(|_| FAILED)?
                {
                    library.at = None;
                    library.refresh(&app, prefs, stop, false)?;
                    library.publish(&app, stop);
                }
                model = Some(opened);
            } else if let Some(id) = prefs.engine
                && !app.store.mac_model(id).is_ok_and(|chosen| !chosen.is_away)
            {
                return Err(super::engine::CHOOSE);
            }
        }
        let engine = model.as_ref().ok_or(FAILED)?;
        #[cfg(target_os = "macos")]
        if measured.is_none_or(|at: Instant| at.elapsed() >= Duration::from_secs(5)) {
            if engine.over_budget(prefs.memory_mb) {
                return Err(super::MEMORY);
            }
            measured = Some(Instant::now());
        }
        if let Some((words, give, until)) = request {
            if until.is_some_and(|at| Instant::now() >= at) {
                continue;
            }
            let query = [format!("task: search result | query: {words}")];
            let question = Numbers::average(&engine.numbers(&query, stop)?).ok_or(FAILED)?;
            if !stop.load(Ordering::Acquire) {
                let _ = give.send(Meaning {
                    question,
                    prepared: library.ready.clone(),
                    progress: library.progress.clone(),
                });
            }
        } else {
            let mut texts = Vec::new();
            let mut pieces = Vec::new();
            let batch = prefs.batch.max(1);
            for work in library.left.iter().take(batch) {
                let inputs = work.texts();
                if !texts.is_empty() && texts.len() + inputs.len() > batch {
                    break;
                }
                pieces.push((&work.passage, inputs.len()));
                texts.extend(inputs);
            }
            let mut vectors = Vec::new();
            for group in texts.chunks(batch) {
                vectors.extend(engine.numbers(group, stop)?);
            }
            let mut vectors = vectors.as_slice();
            let mut rows = Vec::new();
            for (piece, n) in pieces {
                let (these, rest) = vectors.split_at_checked(n).ok_or(FAILED)?;
                let row = Numbers::average(these).ok_or(FAILED)?;
                rows.push((piece.at, piece.print, Arc::new(row)));
                vectors = rest;
            }
            if stop.load(Ordering::Acquire) {
                break;
            }
            let Some(app) = app.upgrade() else {
                break;
            };
            let cache = library.cache.as_ref().ok_or(FAILED)?;
            if !app
                .store
                .keep_passages(cache, &rows, stop)
                .map_err(|_| FAILED)?
            {
                library.at = None;
                model = None;
                refresh = true;
                continue;
            }
            library.accept(rows);
            library.publish(&app, stop);
        }
        last = Instant::now();
    }
    Ok(())
}
