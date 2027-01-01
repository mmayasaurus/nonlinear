//! A single worker owns the model and its batches. Only an immutable snapshot
//! goes to a question. Stopping retires the channel with all its answers.
use std::collections::{HashMap, VecDeque};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Weak, mpsc};
use std::time::{Duration, Instant};

use nonlinear_core::CoreError;
use nonlinear_core::find::{Cache, Cached, Finding, Kind, Meaning, Numbers, Prepared, Work};
use nonlinear_wire::FindingProgress;

use super::{FAILED, Start, engine::Engine};
use crate::App;

pub(super) enum Request {
    Question(
        String,
        mpsc::SyncSender<Result<Meaning, String>>,
        Option<Instant>,
    ),
    Refresh,
}

#[derive(Default)]
struct Library {
    pdf_revision: u64,
    at: Option<i64>,
    cache: Option<Cache>,
    ready: Arc<Prepared>,
    left: VecDeque<Work>,
    progress: FindingProgress,
    pages: HashMap<i64, usize>,
    batch: Batch,
}

impl Library {
    fn refresh(
        &mut self,
        app: &App,
        prefs: &Finding,
        stop: &AtomicBool,
        anew: bool,
    ) -> Result<bool, &'static str> {
        let revision = app.store.pdf_revision();
        if self.pdf_revision != revision {
            self.at = None;
            self.pdf_revision = revision;
        }
        if self
            .cache
            .as_ref()
            .is_some_and(|cache| !app.store.current_round(cache))
        {
            self.at = None;
        }
        let event = app.store.newest().map_err(|_| FAILED)?.event;
        if self.at == Some(event) {
            return Ok(true);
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
                return Ok(true);
            }
        }
        let cache = app.store.finding_round();
        let work = app
            .store
            .finding_work_until(prefs.words, stop)
            .map_err(|_| FAILED)?;
        let ready = match app
            .store
            .prepared_passages(&cache, &work, prefs.engine, anew, stop)
        {
            Ok(ready) => ready,
            Err(CoreError::Stopping) => {
                self.at = None;
                return Ok(false);
            }
            Err(_) => return Err(FAILED),
        };
        self.ready = Arc::new(ready);
        self.cache = Some(cache);
        self.replace(event, work);
        Ok(true)
    }

    fn replace(&mut self, event: i64, work: Vec<Work>) {
        self.batch = Batch::default();
        self.progress.failed = self.ready.values().filter(|(_, row)| row.failed()).count();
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
            self.progress.failed += usize::from(row.failed());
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

#[derive(Default)]
struct Batch {
    // Only one passage can straddle two batches.
    rest: VecDeque<String>,
    previous: Vec<Vec<f32>>,
    retry: Option<usize>,
}

impl Batch {
    fn next(
        &mut self,
        left: &VecDeque<Work>,
        size: usize,
        engine: &Engine,
        stop: &AtomicBool,
    ) -> Result<Vec<Cached>, &'static str> {
        let size = self.retry.unwrap_or(size).min(size);
        let mut texts = Vec::new();
        let mut pieces = Vec::new();
        for work in left.iter().take(size) {
            if !self.rest.is_empty() {
                let count = size.min(self.rest.len());
                texts.extend(self.rest.drain(..count));
                pieces.push((&work.passage, count + self.previous.len()));
                break;
            }
            let inputs = work.texts();
            if !texts.is_empty() && texts.len() + inputs.len() > size {
                break;
            }
            let mut inputs = inputs.into_iter();
            let count = inputs.len().min(size);
            texts.extend(inputs.by_ref().take(count));
            pieces.push((&work.passage, count + self.previous.len()));
            if inputs.len() > 0 {
                self.rest.extend(inputs);
                break;
            }
            if texts.len() == size || !self.previous.is_empty() {
                break;
            }
        }
        let vectors = match engine.numbers(&texts, stop) {
            Ok(values) => values,
            Err(super::engine::REJECTED) if texts.len() > 1 => {
                // Try fewer at once. A bad input must not condemn its neighbors.
                self.retry = Some(texts.len() / 2);
                if pieces.len() == 1 {
                    for text in texts.into_iter().rev() {
                        self.rest.push_front(text);
                    }
                }
                return Ok(Vec::new());
            }
            Err(super::engine::REJECTED) => {
                *self = Self::default();
                let piece = &left.front().ok_or(FAILED)?.passage;
                return Ok(vec![(piece.at, piece.print, Arc::new(Numbers::FAILED))]);
            }
            Err(why) => return Err(why),
        };
        self.retry = None;
        self.previous.extend(vectors);
        if !self.rest.is_empty() {
            return Ok(Vec::new());
        }
        let mut rows = Vec::new();
        let mut vectors = self.previous.as_slice();
        for (piece, count) in pieces {
            let (these, rest) = vectors.split_at_checked(count).ok_or(FAILED)?;
            let row = Numbers::average(these).unwrap_or(Numbers::FAILED);
            rows.push((piece.at, piece.print, Arc::new(row)));
            vectors = rest;
        }
        self.previous.clear();
        Ok(rows)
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
    let mut searched: Option<Instant> = None;
    #[cfg(target_os = "macos")]
    let mut measured = None;
    let mut refresh = true;
    let mut retry_question = None;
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
            if !library.refresh(&app, prefs, stop, anew)? {
                model = None;
                continue;
            }
            anew = false;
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
        library.progress.reading = !library.left.is_empty() && !resting;
        if let Some(app) = app.upgrade() {
            library.publish(&app, stop);
        }
        let wait = if library.left.is_empty() || resting {
            Duration::from_secs(1)
        } else {
            Duration::ZERO
        };
        let request = match retry_question
            .take()
            .map_or_else(|| recv.recv_timeout(wait), Ok)
        {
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
                match app.store.same_reader(cache, &probe, stop) {
                    Ok(true) => (),
                    Ok(false) | Err(CoreError::Stopping) => {
                        // The cache changed while this model was asleep. Keep
                        // the question and its original deadline across refresh.
                        retry_question = request
                            .map(|(words, give, until)| Request::Question(words, give, until));
                        library.at = None;
                        refresh = true;
                        continue;
                    }
                    Err(_) => return Err(FAILED),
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
            searched = Some(Instant::now());
            if until.is_some_and(|at| Instant::now() >= at) {
                continue;
            }
            let query = [format!("task: search result | query: {words}")];
            let answer = match engine.numbers(&query, stop) {
                Ok(answer) => answer,
                Err(super::engine::REJECTED) => {
                    let _ = give.send(Err(super::engine::REJECTED.into()));
                    continue;
                }
                Err(error) => return Err(error),
            };
            let question = Numbers::average(&answer).ok_or(FAILED)?;
            if !stop.load(Ordering::Acquire) {
                let _ = give.send(Ok(Meaning {
                    question,
                    prepared: library.ready.clone(),
                    progress: library.progress.clone(),
                }));
            }
        } else {
            // Yield to the channel between *every* two model calls, including
            // parts of one long passage and retries of a rejected batch.
            let mut size = prefs.batch.max(1);
            if searched.is_some_and(|at| at.elapsed() < Duration::from_secs(10)) {
                size = size.min(4);
            }
            let rows = library.batch.next(&library.left, size, engine, stop)?;
            if rows.is_empty() {
                continue;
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
        }
        last = Instant::now();
    }
    Ok(())
}
