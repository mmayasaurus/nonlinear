//! Work in progress belongs to a run, never to a folder. Only the window sees it.
//! A hook can supply words, but never a process, a place to look or a way to stop.

mod processes;
pub(crate) use processes::{chat_began, chat_ended, confirmed, launcher, signed_on};

use std::collections::{BTreeMap, HashSet};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use axum::http::StatusCode;
use nonlinear_core::{CoreError, Store, is_a_runs_name};
use nonlinear_wire::{
    AiProgram, HookTask, Ms, Part, Place, Process, Running, RunningBy, RunningCount, RunningFor,
    RunningKind, RunningNow, RunningState, RunningText, RunsSaid, Stops, Tells, is_hidden,
};

use crate::door::{App, blocking};
use crate::refusal::Refusal;

const KEEP: Ms = 5 * 60_000;
const TEXT: usize = 200 * 1024;

pub(crate) struct Tasks {
    since: Ms,
    all: Mutex<Vec<Run>>,
    pending: Arc<AtomicBool>,
}

impl Tasks {
    pub(crate) fn new(since: Ms, settings: &crate::Settings) -> Self {
        let mut all = Vec::new();
        if let Some((agent, tasks)) = &settings.example_tasks
            && matches!(
                settings.window.as_ref().map(|w| w.copy),
                Some(nonlinear_wire::CopyKind::Test)
            )
        {
            let mut run = Run::new(Shift {
                agent: *agent,
                session: String::new(),
                outer: String::new(),
                inner: None,
                program: Some(AiProgram::Claude),
                account: None,
            });
            run.example = true;
            run.apply(RunsSaid::All(tasks.clone()), since);
            for line in run.lines.values_mut() {
                if line.shown.kind == RunningKind::Command {
                    line.shown.stops = Stops::Here;
                }
            }
            all.push(run);
        }
        Self {
            since,
            all: Mutex::new(all),
            pending: Arc::default(),
        }
    }

    fn lock(&self) -> MutexGuard<'_, Vec<Run>> {
        self.all.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

#[derive(Clone, PartialEq, Eq)]
struct Shift {
    agent: i64,
    session: String,
    outer: String,
    inner: Option<String>,
    program: Option<AiProgram>,
    account: Option<String>,
}

impl Shift {
    fn run(&self) -> &str {
        self.inner.as_deref().unwrap_or(&self.outer)
    }

    fn tells(&self) -> Tells {
        match self.program {
            Some(AiProgram::Claude) => Tells::HelpersAndCommands,
            Some(AiProgram::Codex) => Tells::HelpersOnly,
            _ => Tells::Nothing,
        }
    }
}

/// A shift can stay open for its claims after the program itself has gone.
/// A wrapper can also have a different program now.
fn shifts(store: &Store) -> Result<Vec<Shift>, CoreError> {
    store.read(|conn| {
        let mut query = conn.prepare_cached(
            "SELECT crew_id, sessions.id, external_id,
                    CASE WHEN program_heard IS NOT NULL THEN program_run END, program, account
             FROM sessions JOIN crew ON crew.id = crew_id
             WHERE ended_at IS NULL AND external_id IS NOT NULL AND crew.trashed_at IS NULL
             ORDER BY sessions.rowid",
        )?;
        let rows = query.query_map([], |row| {
            Ok(Shift {
                agent: row.get(0)?,
                session: row.get(1)?,
                outer: row.get(2)?,
                inner: row.get(3)?,
                program: AiProgram::from_command(&row.get::<_, String>(4)?),
                account: row.get(5)?,
            })
        })?;
        Ok(rows.collect::<Result<_, _>>()?)
    })
}

struct Run {
    shift: Shift,
    /// A chat has no shift and no agent. Its program is the root.
    chat: Option<i64>,
    example: bool,
    root: Option<Process>,
    confirmed: bool,
    prefix: String,
    lines: BTreeMap<String, Line>,
    // Wait until a child has lasted five seconds before showing it.
    waiting: BTreeMap<u32, (Process, Ms)>,
    // An end can arrive before the start. Remember the number, without inventing a start.
    ended: HashSet<String>,
}

struct Line {
    shown: Running,
    ended: Option<Ms>,
    process: Option<Process>,
    stopping: bool,
    words: String,
    named: bool,
    cut: bool,
}

fn plain(text: &str) -> String {
    text.chars()
        .filter(|&c| c == '\n' || (!c.is_control() && !is_hidden(c)))
        .collect()
}

fn short(text: &str) -> String {
    plain(&text[..text.floor_char_boundary(1024)])
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn tail(text: &str) -> (&str, bool) {
    let from = text.ceil_char_boundary(text.len().saturating_sub(TEXT));
    (&text[from..], from != 0)
}

impl Line {
    fn new(id: String, kind: RunningKind, what: String, by: RunningBy, since: Ms) -> Self {
        Self {
            shown: Running {
                id,
                again: None,
                kind,
                what,
                model: None,
                since,
                state: RunningState::Works,
                by,
                under: None,
                port: None,
                last: None,
                tokens: None,
                stops: Stops::AskTheAgent,
            },
            ended: None,
            process: None,
            stopping: false,
            words: String::new(),
            named: false,
            cut: false,
        }
    }

    fn finish(&mut self, now: Ms, state: RunningState) {
        self.ended.get_or_insert(now);
        self.shown.state = state;
        self.shown.stops = Stops::No {
            why: "This task has ended.".into(),
        };
    }
}

impl Run {
    fn new(shift: Shift) -> Self {
        Self {
            shift,
            chat: None,
            example: false,
            root: None,
            confirmed: false,
            prefix: uuid::Uuid::new_v4().to_string(),
            lines: BTreeMap::new(),
            waiting: BTreeMap::new(),
            ended: HashSet::new(),
        }
    }

    fn apply(&mut self, said: RunsSaid, now: Ms) {
        match said {
            RunsSaid::Began(task) => self.note(task, now, false),
            RunsSaid::Named(task) => self.note(task, now, true),
            RunsSaid::Ended(mut task) => {
                if !is_a_runs_name(&task.id) {
                    return;
                }
                if !self.lines.contains_key(&task.id) {
                    self.ended.insert(task.id);
                    return;
                }
                task.state = Some(
                    task.state
                        .filter(|s| !s.live())
                        .unwrap_or(RunningState::Done),
                );
                self.note(task, now, false);
            }
            RunsSaid::All(tasks) => {
                // An incomplete list says nothing about the end of any task.
                if tasks.iter().any(|t| !is_a_runs_name(&t.id)) {
                    return;
                }
                let current: HashSet<_> = tasks.iter().map(|t| &t.id).collect();
                for (id, line) in &mut self.lines {
                    if line.ended.is_none() && !current.contains(id) {
                        line.finish(now, RunningState::Done);
                        line.shown.by = RunningBy::Hook { heard: now };
                    }
                }
                for task in tasks {
                    self.note(task, now, false);
                }
            }
        }
    }

    fn note(&mut self, task: HookTask, now: Ms, named: bool) {
        if !is_a_runs_name(&task.id) || self.ended.contains(&task.id) {
            return;
        }
        let kind = if task.command {
            RunningKind::Command
        } else {
            RunningKind::Helper
        };
        let by = RunningBy::Hook { heard: now };
        let id = |number: &str| format!("{}:{number}", self.prefix);
        let line = self.lines.entry(task.id.clone()).or_insert_with(|| {
            let what = if task.command { "Command" } else { "Helper" };
            Line::new(id(&task.id), kind, what.into(), by, now)
        });
        let shown = &mut line.shown;
        if shown.kind != kind || (line.ended.is_some() && !named && task.last.is_none()) {
            return;
        }
        shown.by = by;
        if let Some(what) = task.what.as_deref().map(short).filter(|s| !s.is_empty())
            && (named || !line.named)
        {
            shown.what = what;
            line.named = named;
        }
        if let Some(model) = task.model.filter(|s| nonlinear_core::is_a_models_name(s))
            && (named || shown.model.is_none())
        {
            shown.model = Some(model);
        }
        if let Some(parent) = task.under.filter(|p| is_a_runs_name(p) && p != &task.id) {
            shown.under = Some(id(&parent));
        }
        if let Some(last) = task.last {
            let (last, cut) = tail(&last);
            line.words = plain(last);
            line.cut = cut;
            shown.last = line.words.lines().next_back().map(short);
        }
        if let Some(state) = task.state
            && line.ended.is_none()
        {
            if state.live() {
                shown.state = state;
            } else {
                line.finish(now, state);
            }
        }
    }
}

pub(crate) fn heard(
    app: &App,
    crew: i64,
    place: &Place,
    said: RunsSaid,
) -> Result<bool, CoreError> {
    let here = |s: &Shift| {
        s.agent == crew && Some(&s.outer) == place.session.as_ref() && s.inner == place.program_run
    };
    let mut all = app.running.lock();
    let Some(mut shift) = shifts(&app.store)?.into_iter().find(here) else {
        return Ok(false);
    };
    // A wrapper can be a script. Its hook names the program inside.
    let program = AiProgram::from_command(&place.program);
    if shift.inner.is_none() && shift.program.is_some() && shift.program != program {
        return Ok(false);
    }
    shift.program = program;
    if shift.tells() == Tells::Nothing {
        return Ok(false);
    }
    let same = |r: &&mut Run| {
        !r.example
            && r.root.is_none()
            && r.shift.outer == shift.outer
            && r.shift.inner == shift.inner
    };
    match all.iter_mut().find(same) {
        Some(run) => run.apply(said, app.store.now()),
        None => {
            let mut run = Run::new(shift);
            run.apply(said, app.store.now());
            all.push(run);
        }
    }
    changed(app);
    Ok(true)
}

fn prune(all: &mut Vec<Run>, shifts: &[Shift], now: Ms) -> bool {
    let before = all.len();
    let mut changed = false;
    all.retain_mut(|run| {
        if run.example {
            for line in run.lines.values_mut() {
                if line.shown.stops == Stops::Here && now - line.shown.since >= 5_000 {
                    line.finish(now, RunningState::Done);
                    changed = true;
                }
            }
        } else if run.root.is_some() {
            // A child may still be running after the wrapper signed off.
            if !run.confirmed
                && !shifts
                    .iter()
                    .any(|s| s.session == run.shift.session && s.outer == run.shift.outer)
            {
                return false;
            }
        } else {
            let same = |s: &&Shift| s.outer == run.shift.outer && s.inner == run.shift.inner;
            let Some(owner) = shifts
                .iter()
                .filter(same)
                .find(|s| s.session == run.shift.session)
                .or_else(|| shifts.iter().find(same))
            else {
                return false;
            };
            if owner.session != run.shift.session {
                run.shift.session.clone_from(&owner.session);
                run.shift.agent = owner.agent;
                run.shift.account.clone_from(&owner.account);
                changed = true;
            }
        }
        run.lines.retain(|id, line| {
            if line.ended.is_some_and(|at| now.saturating_sub(at) >= KEEP) {
                if run.root.is_none() {
                    run.ended.insert(id.clone());
                }
                changed = true;
                return false;
            }
            true
        });
        true
    });
    changed || before != all.len()
}

fn current(app: &App) -> Result<(MutexGuard<'_, Vec<Run>>, Vec<Shift>), CoreError> {
    let mut all = app.running.lock();
    let shifts = shifts(&app.store)?;
    if prune(&mut all, &shifts, app.store.now()) {
        changed(app);
    }
    Ok((all, shifts))
}

pub(crate) fn of(app: &App, who: RunningFor) -> Result<RunningNow, CoreError> {
    let mut answer = RunningNow {
        since: app.running.since,
        lines: Vec::new(),
        tells: Tells::Nothing,
    };
    let sessions: Vec<_> = match &who {
        RunningFor::Agent(_) | RunningFor::Chat(_) => Vec::new(),
        RunningFor::Issue(issue) => app
            .store
            .crew_at_work()?
            .into_iter()
            .flat_map(|member| member.work.held_by)
            .filter_map(|(id, session)| (&id == issue).then_some(session))
            .collect(),
    };
    let matches = |s: &Shift| match who {
        RunningFor::Agent(id) => id == s.agent,
        RunningFor::Issue(_) => sessions.contains(&s.session),
        RunningFor::Chat(_) => false,
    };
    let mut tells = |s: &Shift| match (answer.tells, s.tells()) {
        (_, Tells::HelpersAndCommands) => answer.tells = Tells::HelpersAndCommands,
        (Tells::Nothing, other) => answer.tells = other,
        _ => {}
    };
    let (all, shifts) = current(app)?;
    for s in shifts.iter().filter(|s| matches(s)) {
        tells(s);
    }
    let its = |run: &Run| match who {
        RunningFor::Chat(id) => run.chat == Some(id),
        _ => run.chat.is_none() && matches(&run.shift),
    };
    for run in all.iter().filter(|r| its(r)) {
        tells(&run.shift);
        answer
            .lines
            .extend(run.lines.values().map(|l| l.shown.clone()));
    }
    answer.lines.sort_by_key(|l| l.since);
    Ok(answer)
}

pub(crate) fn counts(app: &App) -> Result<Vec<RunningCount>, CoreError> {
    let crew = app.store.crew_at_work()?;
    let (all, _) = current(app)?;
    Ok(crew
        .into_iter()
        .map(|member| {
            let agent = member.crew.id;
            let mut count = RunningCount {
                agent,
                ..Default::default()
            };
            for run in all.iter().filter(|r| r.shift.agent == agent) {
                for line in run.lines.values().filter(|line| line.shown.state.live()) {
                    if line.shown.kind == RunningKind::Command {
                        count.commands += 1;
                    } else {
                        count.helpers += 1;
                    }
                    count.live += 1;
                }
            }
            count
        })
        .collect())
}

fn gone() -> Refusal {
    Refusal::new(
        StatusCode::NOT_FOUND,
        "This task is no longer listed. Check the list again.",
    )
}

pub(crate) fn text_of(app: &App, id: &str) -> Result<RunningText, Refusal> {
    let (all, _) = current(app)?;
    let (run, number, line) = all
        .iter()
        .find_map(|run| {
            let (number, line) = run.lines.iter().find(|(_, l)| l.shown.id == id)?;
            Some((run, number, line))
        })
        .ok_or_else(gone)?;
    let live = line.shown.state.live();
    let mut answer = RunningText {
        words: line.words.clone(),
        cut: line.cut,
        live,
    };
    let shift = run.shift.clone();
    let helper = (!run.example && line.shown.kind == RunningKind::Helper).then(|| number.clone());
    drop(all);
    if let Some(helper) = helper
        && shift.program == Some(AiProgram::Claude)
        && let Some(places) = &app.settings.places
        && let Some((words, cut)) = crate::usage::helper_text(
            places,
            &app.store.accounts()?,
            shift.account.as_deref(),
            shift.run(),
            &helper,
            TEXT,
        )
    {
        let (words, clipped) = tail(&words);
        answer.words = plain(words);
        answer.cut = cut || clipped;
    }
    Ok(answer)
}

pub(crate) fn stop(app: &App, id: &str) -> Result<(), Refusal> {
    let (mut all, _) = current(app)?;
    for run in &mut *all {
        let Some(line) = run.lines.values_mut().find(|l| l.shown.id == id) else {
            continue;
        };
        if line.shown.stops != Stops::Here {
            return Err(Refusal::invalid(
                "This task can’t be stopped here. Check the list again.",
            ));
        }
        if run.example {
            line.finish(app.store.now(), RunningState::Stopped);
            changed(app);
            return Ok(());
        }
        if let Some(process) = line.process.clone() {
            drop(all);
            return processes::stop(app, &process);
        }
    }
    Err(gone())
}

/// The first change sets a deadline. More changes don't move it.
fn changed(app: &App) {
    if app.running.pending.swap(true, Ordering::AcqRel) {
        return;
    }
    let live = Arc::clone(&app.live);
    let pending = Arc::clone(&app.running.pending);
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(300)).await;
        pending.store(false, Ordering::Release);
        live.name(Part::Running);
    });
}

pub(crate) async fn follow(app: Arc<App>) {
    loop {
        tokio::time::sleep(Duration::from_millis(450)).await;
        if !app.running.lock().is_empty() {
            let check = Arc::clone(&app);
            if !matches!(blocking(move || processes::look(&check)).await, Ok(Ok(()))) {
                // An unavailable store says nothing about whether the work ended.
                tokio::time::sleep(Duration::from_secs(1)).await;
            }
        }
    }
}

#[cfg(test)]
#[path = "running/process_tests.rs"]
mod process_tests;
