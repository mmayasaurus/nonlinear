//! A run belongs to the everyday server. Its selection goes with the unfinished
//! database, so another start can use the same page markers and choices.
use std::fs;
use std::io::Seek;
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use std::sync::{Arc, MutexGuard, PoisonError, mpsc};

use nonlinear_core::{
    Actor, Clock, CoreError, Ctx, Home, NewCrew, Store, SystemClock, wait_for_the_disk,
};
use nonlinear_linear::{
    Error, Keys, Kind, Linear, Pages, Progress, RawRead, Stop, report, suggest, translate_until,
};
use nonlinear_wire::{
    Choices, CopyKind, FolderId, PRACTICE_NOTE, PracticeChoices, PracticeFrom, PracticeName,
    PracticeNote, PracticePhase as Phase, PracticeProgress, PracticeTeam, WindowOp,
    practice_folder,
};
use rustix::fs::{CWD, RenameFlags, renameat_with};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use super::{Practice, close, everyday_only, note, problem, trash};
use crate::{App, Desk, keyring, linear_key, refusal::Refusal};

const RUN: &str = "run.json";
const REPORT: &str = "comparison.md";
const OWNER: Ctx = Ctx {
    actor: Actor::Owner,
    session: None,
    request_id: None,
};

#[derive(Serialize, Deserialize)]
struct Run {
    teams: Vec<String>,
    choices: Option<Choices>,
    replaces: Option<FolderId>,
}

pub(super) struct Job {
    progress: PracticeProgress,
    stop: Stop,
    choose: Option<mpsc::Sender<Choices>>,
}

impl Job {
    fn active(&self) -> bool {
        !matches!(self.progress.phase, Phase::Stopped | Phase::Done)
    }

    fn progress(&self) -> PracticeProgress {
        let mut p = self.progress.clone();
        p.waits_until = self.stop.waits_until();
        p.wait_ms = p
            .waits_until
            .map(|until| until.saturating_sub(SystemClock.now() as u64));
        p
    }
}

impl Practice {
    fn job(&self) -> MutexGuard<'_, Option<Job>> {
        self.job.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub(super) fn running(&self) -> bool {
        self.job().as_ref().is_some_and(Job::active)
    }

    pub(super) fn stop(&self) {
        if let Some(job) = self.job().as_mut() {
            job.stop.stop();
            job.choose = None;
        }
    }

    fn update(&self, change: impl FnOnce(&mut PracticeProgress)) {
        if let Some(job) = self.job().as_mut() {
            change(&mut job.progress);
        }
    }

    fn finish(&self, result: Result<(), Refusal>) {
        self.update(|p| {
            p.current = None;
            p.doing = None;
            p.choose = None;
            match result {
                Ok(()) => p.phase = Phase::Done,
                Err(why) => {
                    p.phase = Phase::Stopped;
                    if why.message != Error::Stopped.to_string() {
                        p.problem = Some(why.message);
                    }
                }
            }
        });
    }
}

fn failed(error: Error) -> Refusal {
    match error {
        Error::Key => Refusal::invalid(
            "Linear no longer accepts the key. Paste a new read-only key, then continue the copy.",
        ),
        _ => Refusal::invalid(error.to_string()),
    }
}

fn client(app: &App) -> Result<Linear, Refusal> {
    let window = app.settings.window.as_ref().ok_or_else(everyday_only)?;
    let _turn = app.busy.with("Linear key")?;
    let key = app
        .linear_keys()
        .ok_or_else(everyday_only)?
        .get()
        .map_err(failed)?
        .ok_or_else(|| Refusal::invalid("Paste a read-only Linear key first, then try again."))?;
    let everyday = window.copy == CopyKind::Everyday && app.safe.is_keychain();
    Linear::for_board(key, everyday, window.linear_port).ok_or_else(linear_key::no_linear)
}

fn unfinished(data: &Path) -> PathBuf {
    let mut name = practice_folder(data).into_os_string();
    name.push(", unfinished");
    name.into()
}

fn disk(_: std::io::Error) -> Refusal {
    failed(Error::Disk)
}

fn saved(folder: &Path) -> Result<Run, Refusal> {
    if !folder.symlink_metadata().is_ok_and(|m| m.is_dir()) {
        return Err(problem().into());
    }
    let bytes = fs::read(folder.join(RUN)).map_err(|_| problem())?;
    serde_json::from_slice(&bytes).map_err(|_| problem().into())
}

fn write(folder: &Path, name: &str, value: &impl Serialize) -> Result<(), Refusal> {
    let bytes = serde_json::to_vec(value).map_err(CoreError::from)?;
    keyring::write_in(folder, name, &bytes).map_err(disk)
}

fn initial(teams: Vec<String>, phase: Phase) -> PracticeProgress {
    PracticeProgress {
        teams,
        phase,
        steps: Default::default(),
        current: None,
        doing: None,
        waits_until: None,
        wait_ms: None,
        choose: None,
        problem: None,
    }
}

pub(super) fn answer(app: &Arc<App>, desk: &Arc<dyn Desk>, op: WindowOp) -> Result<Value, Refusal> {
    let practice = &app.practice;
    let folder = practice_folder(app.store.dir());
    let work = unfinished(app.store.dir());
    match op {
        WindowOp::PracticeTeams => {
            let who = client(app)?.who(&Stop::default()).map_err(failed)?;
            let teams: Vec<_> = who
                .teams
                .into_iter()
                .map(|team| PracticeTeam {
                    id: team.id,
                    key: team.key,
                    name: team.name,
                    issue_count: team.issue_count,
                    outside: true,
                })
                .collect();
            return Ok(json!(teams));
        }
        WindowOp::PracticeStart { mut teams } => {
            teams.sort();
            teams.dedup();
            if teams.is_empty() || teams.iter().any(|t| t.trim().is_empty()) {
                return Err(failed(Error::Team));
            }
            let _open = practice.open();
            let mut job = practice.job();
            if job.as_ref().is_some_and(Job::active) {
                return Err(Refusal::invalid(
                    "Practice is being filled already. Look at its progress or stop it first.",
                ));
            }
            if practice.stopping.load(Ordering::Acquire) {
                return Err(CoreError::Stopping.into());
            }
            let stop = Stop::default();
            let mut progress = initial(teams.clone(), Phase::Fetching);
            progress.current = Some(0);
            progress.doing = Some("teams".into());
            *job = Some(Job {
                progress,
                stop: stop.clone(),
                choose: None,
            });
            drop(job);
            let (app, desk) = (app.clone(), desk.clone());
            let worker = move || {
                let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                    fill(&app, &desk, teams, &stop)
                }));
                app.practice
                    .finish(result.unwrap_or_else(|_| Err(Refusal::crashed())));
            };
            if std::thread::Builder::new()
                .name("fill practice".into())
                .spawn(worker)
                .is_err()
            {
                *practice.job() = None;
                return Err(Refusal::invalid(
                    "The copy couldn't start. Try again in a moment.",
                ));
            }
        }
        WindowOp::PracticeChoose(choices) => {
            let send = practice
                .job()
                .as_mut()
                .and_then(|job| job.choose.take())
                .ok_or_else(|| {
                    Refusal::invalid("Practice isn't waiting for choices. Check its progress.")
                })?;
            send.send(choices).map_err(|_| failed(Error::Stopped))?;
        }
        WindowOp::PracticeStop => practice.stop(),
        WindowOp::PracticeProgress => {
            let current = practice.job().as_ref().map(Job::progress);
            if let Some(p) = current {
                return Ok(json!(p));
            }
            if work.try_exists().map_err(disk)? && !replaced(&folder, &work)? {
                let run = saved(&work)?;
                let mut progress = initial(run.teams, Phase::Stopped);
                // The app can stop between saving the selection and creating the tables.
                if let Ok(db) = super::read_only(&work) {
                    let _ = counts(&db, &mut progress);
                }
                return Ok(json!(progress));
            }
        }
        WindowOp::PracticeReport => {
            let _open = practice.open();
            if note(&folder)?.is_some_and(|n| n.filled == PracticeFrom::Linear) {
                let report = fs::read_to_string(folder.join(REPORT)).map_err(|_| problem())?;
                return Ok(json!({"theirs":report}));
            }
        }
        _ => return Err(everyday_only()),
    }
    Ok(Value::Null)
}

// The exchange may have been the very last thing the previous process did.
// Only its recorded predecessor can be waiting here for the Mac's Trash.
fn replaced(folder: &Path, work: &Path) -> Result<bool, Refusal> {
    if note(folder)?.is_none()
        || !folder.join(RUN).try_exists().map_err(disk)?
        || note(work)?.is_none()
    {
        return Ok(false);
    }
    Ok(saved(folder)?
        .replaces
        .is_some_and(|id| FolderId::of(work).ok() == Some(id)))
}

fn fill(app: &App, desk: &Arc<dyn Desk>, teams: Vec<String>, stop: &Stop) -> Result<(), Refusal> {
    let practice = &app.practice;
    let folder = practice_folder(app.store.dir());
    let work = unfinished(app.store.dir());
    stop.check().map_err(failed)?;
    let linear = client(app)?;
    stop.check().map_err(failed)?;
    let mut run = {
        let _open = practice.open();
        app.in_place()?;
        if work.try_exists().map_err(disk)? && replaced(&folder, &work)? {
            trash(desk, &work)?;
        }
        if work.try_exists().map_err(disk)? {
            let run = saved(&work)?;
            if run.teams != teams {
                practice.update(|p| p.teams = run.teams);
                return Err(failed(Error::Selection));
            }
            run
        } else {
            let replaces = if folder.try_exists().map_err(disk)? {
                note(&folder)?.ok_or_else(problem)?;
                Some(FolderId::of(&folder).map_err(disk)?)
            } else {
                None
            };
            let run = Run {
                teams,
                choices: None,
                replaces,
            };
            // The selection is there even if the first page never arrives.
            let temp = tempfile::Builder::new()
                .prefix(".practice-")
                .tempdir_in(work.parent().ok_or_else(problem)?)
                .map_err(disk)?;
            write(temp.path(), RUN, &run)?;
            renameat_with(CWD, temp.path(), CWD, &work, RenameFlags::NOREPLACE)
                .map_err(|_| failed(Error::Disk))?;
            let _ = temp.keep();
            run
        }
    };
    stop.check().map_err(failed)?;
    let store = Store::open(Home::open(&work)?, Arc::new(SystemClock))?;
    store.start_worked()?;
    stop.check().map_err(failed)?;
    seed(app, &store)?;
    let raw = Pages {
        store: &store,
        ctx: &OWNER,
    };
    // Previous pages will not be fetched again, even if the next one must wait.
    let mut progress = initial(run.teams.clone(), Phase::Fetching);
    store.read(|db| counts(db, &mut progress))?;
    practice.update(|p| p.steps = progress.steps);
    let fetched = linear
        .fetch(
            &run.teams,
            &raw,
            &|p| fetched_page(practice, &store, p),
            stop,
        )
        .map_err(failed)?;
    stop.check().map_err(failed)?;
    // Count archived issues once, after the last page, without reading all the
    // descriptions again for every page. Linear's trash is archived too.
    let archived: u32 = store.read(|db| {
        Ok(db.query_row(
            "SELECT count(*) FROM import_raw WHERE source=?1 AND kind='issues'
             AND json ->> 'archivedAt' IS NOT NULL AND json ->> 'trashed' IS NOT 1",
            [nonlinear_core::LINEAR],
            |row| row.get(0),
        )?)
    })?;
    practice.update(|p| {
        p.steps[1].counts.insert("archived".into(), archived.into());
        for step in &mut p.steps[..3] {
            step.done = true;
        }
    });
    if run.choices.is_none() {
        let choose = choices(&raw).map_err(failed)?;
        let (send, receive) = mpsc::channel();
        {
            let mut job = practice.job();
            stop.check().map_err(failed)?;
            let job = job.as_mut().ok_or_else(|| failed(Error::Stopped))?;
            job.choose = Some(send);
            job.progress.phase = Phase::Choosing;
            job.progress.current = None;
            job.progress.doing = None;
            job.progress.choose = Some(choose);
        }
        run.choices = Some(receive.recv().map_err(|_| failed(Error::Stopped))?);
        write(&work, RUN, &run)?;
    }
    stop.check().map_err(failed)?;
    practice.update(|p| {
        p.phase = Phase::Translating;
        p.choose = None;
        p.current = Some(3);
        p.doing = Some("files and issues".into());
    });
    let chosen = run.choices.as_ref().ok_or_else(problem)?;
    let translated = translate_until(
        &raw,
        chosen,
        &store,
        &|p| practice.update(|state| state.doing = Some(p.kind.to_string())),
        &|url| file(&linear, &store, url, stop),
        stop,
    )
    .map_err(failed)?;
    stop.check().map_err(failed)?;
    practice.update(|p| {
        p.steps[3].done = true;
        p.phase = Phase::Counting;
        p.current = Some(4);
        p.doing = Some("counting both sides".into());
    });
    let report =
        report::compare(&linear, &raw, &store, &fetched, &translated, stop).map_err(failed)?;
    stop.check().map_err(failed)?;
    keyring::write_in(&work, REPORT, report.markdown().as_bytes()).map_err(disk)?;
    let note = PracticeNote {
        since: store.now(),
        filled: PracticeFrom::Linear,
        agents: false,
        after: store.newest()?.event,
    };
    write(&work, PRACTICE_NOTE, &note)?;
    let held = store.close().ok_or_else(|| failed(Error::Save))?;
    practice.update(|p| {
        p.steps[3]
            .counts
            .insert("files".into(), report.files.0.into());
        p.steps[3].counts.insert("bytes".into(), report.files.1);
        for line in &report.lines {
            p.steps[4]
                .counts
                .insert(line.kind.to_string(), line.here.into());
        }
        p.steps[4].done = true;
        p.phase = Phase::Replacing;
        p.current = None;
        p.doing = Some("opening the way for the new copy".into());
    });
    let mut open = practice.open();
    stop.check().map_err(failed)?;
    app.in_place()?;
    app.store.takes_changes()?;
    let old = if let Some(id) = run.replaces
        && folder.try_exists().map_err(disk)?
    {
        if FolderId::of(&folder).ok() != Some(id) {
            return Err(problem().into());
        }
        close(&mut open, desk)?;
        Some(Home::open(&folder)?)
    } else {
        None
    };
    if !held.is_the_folder_at(&work) {
        return Err(problem().into());
    }
    let flags = if old.is_some() {
        RenameFlags::EXCHANGE
    } else {
        RenameFlags::NOREPLACE
    };
    {
        let _job = practice.job();
        stop.check().map_err(failed)?;
        renameat_with(CWD, &work, CWD, &folder, flags).map_err(|_| {
            Refusal::invalid(
                "The folders couldn't change places. Check the disk, then continue the copy.",
            )
        })?;
    }
    wait_for_the_disk(&fs::File::open(folder.parent().ok_or_else(problem)?).map_err(disk)?)
        .map_err(disk)?;
    if old.is_some() {
        desk.to_the_trash(&work).map_err(|why| {
            Refusal::invalid(format!(
                "The new copy is in place. The old one couldn't go to the Trash. {why}"
            ))
        })?;
    }
    Ok(())
}

fn seed(app: &App, store: &Store) -> Result<(), CoreError> {
    if !store.raw_marks(nonlinear_core::LINEAR)?.is_empty() {
        return Ok(());
    }
    let basics = app.store.basics(CopyKind::Everyday)?;
    let here = store.crew_keys_by_name()?;
    for member in basics.crew {
        if !here
            .iter()
            .any(|(_, name)| *name == nonlinear_wire::name_key(&member.name))
        {
            store.add_crew(
                &OWNER,
                NewCrew {
                    name: member.name,
                    family: member.family,
                    portrait: member.portrait,
                    strengths: String::new(),
                    account_label: None,
                    teams: vec![],
                },
            )?;
        }
    }
    if let Some(owner) = basics.owner_name {
        store.call_owner(&OWNER, Some(&owner), None)?;
    }
    for (key, value) in basics.prefs {
        if key.starts_with("look.") {
            store.set_pref(&OWNER, &key, value)?;
        }
    }
    Ok(())
}

fn step(kind: &str) -> usize {
    match kind {
        "issues" | "relations" | "links" => 1,
        "comments" | "history" => 2,
        _ => 0,
    }
}

fn fetched_page(practice: &Practice, store: &Store, p: Progress) {
    let kind = p.kind.to_string();
    // Two pages may share records. Count the IDs the store actually kept.
    let n = store.read(|db| {
        Ok(db.query_row(
            "SELECT count(*) FROM import_raw WHERE source=?1 AND kind=?2",
            (nonlinear_core::LINEAR, &kind),
            |row| row.get::<_, u32>(0),
        )?)
    });
    practice.update(|state| {
        let index = step(&kind);
        state.current = Some(index);
        state.doing = Some(kind.clone());
        if let Ok(n) = n {
            state.steps[index].counts.insert(kind, n.into());
        }
    });
}

fn counts(db: &rusqlite::Connection, p: &mut PracticeProgress) -> Result<(), CoreError> {
    let mut query =
        db.prepare("SELECT kind,count(*) FROM import_raw WHERE source=?1 GROUP BY kind")?;
    let mut rows = query.query([nonlinear_core::LINEAR])?;
    while let Some(row) = rows.next()? {
        let kind: String = row.get(0)?;
        p.steps[step(&kind)]
            .counts
            .insert(kind, row.get::<_, u32>(1)?.into());
    }
    Ok(())
}

fn choices(raw: &Pages<'_>) -> Result<PracticeChoices, Error> {
    let names = |kind: Kind| -> Result<Vec<PracticeName>, Error> {
        Ok(raw
            .records(kind)?
            .into_iter()
            .filter(|(_, row)| match kind {
                Kind::State => row["type"] == "started",
                Kind::Label => row["isGroup"] == true,
                _ => row["app"] != true,
            })
            .map(|(id, row)| PracticeName {
                name: row["name"].as_str().unwrap_or(&id).to_owned(),
                id,
                team: row["team"]["id"].as_str().map(str::to_owned),
                outside: true,
            })
            .collect())
    };
    Ok(PracticeChoices {
        suggested: suggest(raw)?,
        people: names(Kind::User)?,
        started: names(Kind::State)?,
        groups: names(Kind::Label)?,
    })
}

fn file(linear: &Linear, store: &Store, url: &str, stop: &Stop) -> Result<Option<String>, Error> {
    let mut file = tempfile::tempfile_in(store.dir()).map_err(|_| Error::Disk)?;
    match linear.file(url, &mut file, stop) {
        Ok(_) => {
            file.rewind().map_err(|_| Error::Disk)?;
            store
                .save_blob(&OWNER, file)
                .map(|(sha, _)| Some(sha))
                .map_err(|_| Error::Disk)
        }
        Err(
            Error::Address | Error::FileTooLarge | Error::Gone | Error::Redirect | Error::Refused,
        ) => Ok(None),
        Err(error) => Err(error),
    }
}
