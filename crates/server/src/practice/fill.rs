//! A run belongs to the everyday server. Its selection goes with the unfinished
//! database, so another start can use the same page markers and choices.
use std::fs;
use std::io::Seek;
use std::path::Path;
use std::sync::atomic::Ordering;
use std::sync::{Arc, MutexGuard, PoisonError, mpsc};

use nonlinear_core::{
    Actor, Clock, CoreError, Ctx, Home, NewCrew, Store, SystemClock, wait_for_the_disk,
};
use nonlinear_linear::{
    Error, Keys, Kind, Linear, Pages, Progress, RawRead, Stop, report, suggest, translate_until,
};
use nonlinear_wire::{
    Choices, CopyKind, FolderId, Ms, PRACTICE_NOTE, PracticeChoices, PracticeFrom, PracticeName,
    PracticeNote, PracticePhase as Phase, PracticeProgress, PracticeTeam, WindowOp,
    practice_folder, practice_unfinished as unfinished,
};
use rustix::fs::{CWD, RenameFlags, renameat_with};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use super::{Practice, close, everyday_only, expect_since, note, ordinary, problem, trash};
use crate::{App, Desk, keyring, linear_key, refusal::Refusal};

const RUN: &str = "run.json";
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
            if p.phase == Phase::Done {
                return;
            }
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

pub(crate) async fn begin(
    app: &Arc<App>,
    window: &crate::Window,
    op: WindowOp,
) -> Result<Value, Refusal> {
    let keys = app.linear_keys().ok_or_else(everyday_only)?;
    let everyday = window.copy == CopyKind::Everyday && app.safe.is_keychain();
    let port = window.linear_port;
    let turn = tokio::select! {
        turn = app.busy.soon_with("Linear key") => turn?,
        () = app.live.over() => return Err(CoreError::Stopping.into()),
    };
    let connect = crate::door::blocking(move || {
        let _turn = turn;
        let key = keys.get().map_err(failed)?.ok_or_else(|| {
            Refusal::invalid("Paste a read-only Linear key first, then try again.")
        })?;
        Linear::for_board(key, everyday, port).ok_or_else(linear_key::no_linear)
    });
    let linear = tokio::select! {
        answer = connect => answer?,
        () = app.live.over() => return Err(CoreError::Stopping.into()),
    };
    if let WindowOp::PracticeStart { teams, since } = op {
        let app = app.clone();
        let desk = window.desk.clone();
        return crate::door::blocking(move || start(&app, &desk, teams, since, linear)).await?;
    }
    let linear = linear?;
    let stop = Stop::interactive();
    let watching = stop.clone();
    let ask = crate::door::blocking(move || linear.who(&watching));
    let who = tokio::select! {
        answer = ask => answer?.map_err(failed)?,
        () = app.live.over() => {
            stop.stop();
            return Err(CoreError::Stopping.into());
        }
    };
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
    Ok(json!(teams))
}

pub(super) fn disk(_: impl std::error::Error) -> Refusal {
    failed(Error::Disk)
}

fn saved(folder: &Path) -> Result<Run, Refusal> {
    if !ordinary(folder, true)? || !ordinary(&folder.join(RUN), false)? {
        return Err(problem().into());
    }
    let bytes = fs::read(folder.join(RUN)).map_err(|_| problem())?;
    serde_json::from_slice(&bytes).map_err(|_| problem().into())
}

pub(super) fn write(folder: &Path, name: &str, value: &impl Serialize) -> Result<(), Refusal> {
    if !ordinary(folder, true)? {
        return Err(problem().into());
    }
    ordinary(&folder.join(name), false)?;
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

fn start(
    app: &Arc<App>,
    desk: &Arc<dyn Desk>,
    mut teams: Vec<String>,
    since: Option<Ms>,
    linear: Result<Linear, Refusal>,
) -> Result<Value, Refusal> {
    app.in_place()?;
    teams.sort();
    teams.dedup();
    if teams.is_empty() || teams.iter().any(|t| t.trim().is_empty()) {
        return Err(failed(Error::Team));
    }
    let practice = &app.practice;
    let _open = practice.open();
    if practice.running() {
        return Err(Refusal::invalid(
            "A copy into Practice is already in progress. Check its progress or stop it first.",
        ));
    }
    let data = app.store.dir().to_owned();
    let folder = practice_folder(&data);
    let work = unfinished(&data);
    let current = note(&folder)?;
    expect_since(current.as_ref(), since)?;
    let replaces = if ordinary(&folder, true)? {
        current.ok_or_else(problem)?;
        Some(FolderId::of(&folder).map_err(disk)?)
    } else {
        None
    };
    cleanup(&data, desk)?;
    let resume = ordinary(&work, true)?;
    let mut run = if resume {
        let run = saved(&work)?;
        if run.teams != teams {
            return Err(Refusal::invalid(
                "Continue with the same teams, or move the unfinished copy to the Trash first.",
            ));
        }
        run
    } else {
        Run {
            teams: teams.clone(),
            choices: None,
            replaces,
        }
    };
    let linear = linear?;
    // The owner may have thrown away the previous copy while the run was stopped.
    if run.replaces.map(|id| id.inode) != replaces.map(|id| id.inode) {
        run.replaces = replaces;
        write(&work, RUN, &run)?;
    }
    let mut worker = practice
        .worker
        .lock()
        .unwrap_or_else(PoisonError::into_inner);
    if practice.stopping.load(Ordering::Acquire) {
        return Err(CoreError::Stopping.into());
    }
    let stop = Stop::default();
    let mut progress = initial(teams, Phase::Fetching);
    progress.current = Some(0);
    progress.doing = Some("teams".into());
    *practice.job() = Some(Job {
        progress,
        stop: stop.clone(),
        choose: None,
    });
    let (finished, wait) = mpsc::channel();
    let parent = Arc::downgrade(app);
    let state = practice.clone();
    let desk = desk.clone();
    let work_on_copy = move || {
        let _finished = finished;
        let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            fill(&parent, &state, &desk, run, resume, linear, &stop)
        }))
        .unwrap_or_else(|_| Err(Refusal::crashed()));
        if let Err(why) = result {
            state.finish(Err(why));
        }
    };
    if std::thread::Builder::new()
        .name("fill practice".into())
        .spawn(work_on_copy)
        .is_err()
    {
        *practice.job() = None;
        return Err(Refusal::invalid(
            "The copy couldn't start. Try again in a moment.",
        ));
    }
    *worker = Some(wait);
    Ok(Value::Null)
}

pub(super) fn answer(app: &Arc<App>, desk: &Arc<dyn Desk>, op: WindowOp) -> Result<Value, Refusal> {
    let practice = &app.practice;
    let folder = practice_folder(app.store.dir());
    let work = unfinished(app.store.dir());
    match op {
        WindowOp::PracticeDiscard => {
            let _open = practice.open();
            if practice.running() {
                return Err(Refusal::invalid(
                    "Stop the copy before you put it in the Trash.",
                ));
            }
            if !ordinary(&work, true)? || replaced(&folder, &work)? {
                // Linear refused the first question, so there is no folder yet. The owner still
                // has to get out of the stopped run, to choose other teams.
                if practice.job().take().is_some() {
                    return Ok(Value::Null);
                }
                return Err(Refusal::invalid(
                    "No unfinished copy found. Check Practice again.",
                ));
            }
            saved(&work)?;
            trash(desk, &work)?;
            *practice.job() = None;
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
            let _open = practice.open();
            if ordinary(&work, true)? && !replaced(&folder, &work)? {
                let run = saved(&work)?;
                let mut progress = initial(run.teams, Phase::Stopped);
                // The app can stop between saving the selection and creating the tables.
                if let Ok(db) = super::read_only(&work) {
                    let _ = counts(&db, &mut progress);
                }
                return Ok(json!(progress));
            }
            if note(&folder)?.is_some_and(|n| n.filled == PracticeFrom::Linear) {
                let run = saved(&folder)?;
                let mut progress = initial(run.teams, Phase::Done);
                counts(&super::read_only(&folder)?, &mut progress)?;
                for step in &mut progress.steps {
                    step.done = true;
                }
                return Ok(json!(progress));
            }
        }
        WindowOp::PracticeReport => {
            let _open = practice.open();
            return super::report::read(&folder);
        }
        _ => return Err(everyday_only()),
    }
    Ok(Value::Null)
}

// The exchange may have been the very last thing the previous process did.
// Only its recorded predecessor can be waiting here for the Mac's Trash.
fn replaced(folder: &Path, work: &Path) -> Result<bool, Refusal> {
    if note(folder)?.is_none() || !ordinary(&folder.join(RUN), false)? || note(work)?.is_none() {
        return Ok(false);
    }
    // The folders are on the same disk. Its device number can change at restart.
    let work = FolderId::of(work).map_err(disk)?;
    Ok(saved(folder)?
        .replaces
        .is_some_and(|old| old.inode == work.inode))
}

pub(super) fn cleanup(data: &Path, desk: &Arc<dyn Desk>) -> Result<(), Refusal> {
    let work = unfinished(data);
    if ordinary(&work, true)? && replaced(&practice_folder(data), &work)? {
        trash(desk, &work)?;
    }
    Ok(())
}

impl Practice {
    pub(crate) fn clean_up(&self, data: &Path, desk: &Arc<dyn Desk>) {
        let _open = self.open();
        if !self.running() && !self.stopping.load(Ordering::Acquire) {
            // If the Trash is still unavailable, the next start can try again.
            let _ = cleanup(data, desk);
        }
    }
}

fn fill(
    parent: &std::sync::Weak<App>,
    practice: &Practice,
    desk: &Arc<dyn Desk>,
    mut run: Run,
    resume: bool,
    linear: Linear,
    stop: &Stop,
) -> Result<(), Refusal> {
    let board = || parent.upgrade().ok_or(CoreError::Stopping);
    let data = board()?.store.dir().to_owned();
    let folder = practice_folder(&data);
    let work = unfinished(&data);
    stop.check().map_err(failed)?;
    if !resume {
        let who = linear.who(stop).map_err(failed)?;
        if run
            .teams
            .iter()
            .any(|id| !who.teams.iter().any(|t| &t.id == id))
        {
            return Err(failed(Error::Team));
        }
        stop.check().map_err(failed)?;
        let _open = practice.open();
        board()?.in_place()?;
        // The selection is there even if the first page never arrives.
        let temp = tempfile::Builder::new()
            .prefix(".practice-")
            .tempdir_in(work.parent().ok_or_else(problem)?)
            .map_err(disk)?;
        write(temp.path(), RUN, &run)?;
        renameat_with(CWD, temp.path(), CWD, &work, RenameFlags::NOREPLACE)
            .map_err(|_| failed(Error::Disk))?;
        let _ = temp.keep();
    }
    stop.check().map_err(failed)?;
    if !ordinary(&work, true)? {
        return Err(problem().into());
    }
    let store = Store::open(Home::open(&work)?, Arc::new(SystemClock))?;
    store.start_worked()?;
    stop.check().map_err(failed)?;
    seed(&*board()?, &store)?;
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
        if !store.is_in_place() {
            return Err(problem().into());
        }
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
    if !ordinary(&work, true)? || !store.is_in_place() {
        return Err(problem().into());
    }
    super::report::keep(&work, &report)?;
    let copy = PracticeNote {
        since: store
            .now()
            .max(note(&folder)?.map_or(0, |old| old.since.saturating_add(1))),
        filled: PracticeFrom::Linear,
        agents: false,
        after: store.newest()?.event,
    };
    write(&work, PRACTICE_NOTE, &copy)?;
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
    board()?.in_place()?;
    board()?.store.takes_changes()?;
    let old = if let Some(id) = run.replaces {
        if !ordinary(&folder, true)? || FolderId::of(&folder).map_err(disk)?.inode != id.inode {
            return Err(problem().into());
        }
        close(&mut open, desk, true)?;
        Some(Home::open(&folder)?)
    } else {
        None
    };
    if !ordinary(&work, true)?
        || !held.is_the_folder_at(&work)
        || ordinary(&folder, true)? != old.is_some()
        || old
            .as_ref()
            .is_some_and(|held| !held.is_the_folder_at(&folder))
    {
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
            Refusal::invalid("Couldn't swap the folders. Check the disk, then resume copying.")
        })?;
    }
    // After the exchange nothing can make this an unfinished copy again.
    practice.finish(Ok(()));
    let synced = folder
        .parent()
        .and_then(|dir| fs::File::open(dir).ok())
        .is_some_and(|dir| wait_for_the_disk(&dir).is_ok());
    if !synced {
        practice.update(|p| {
            p.problem =
                Some("The new copy is in place. Check the disk before you close the app.".into())
        });
    } else if let Some(previous) = old
        && (!ordinary(&work, true).unwrap_or(false)
            || !previous.is_the_folder_at(&work)
            || desk.to_the_trash(&work).is_err())
    {
        practice.update(|p| {
            p.problem = Some(
                "The new copy is in place. Nonlinear will try moving the old copy to Trash again \
                 next time you open the app."
                    .into(),
            );
        });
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
    // The practice copy looks like the window around it. Fonts of the owner's own aren't copied, and
    // the usual one shows in their place.
    let look = basics.prefs.get("look").cloned();
    if let Some(look) = look.and_then(|look| serde_json::from_value(look).ok()) {
        store.set_look(&OWNER, &look)?;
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

pub(super) fn teams(db: &rusqlite::Connection) -> Result<Vec<PracticeTeam>, CoreError> {
    let mut query = db.prepare(
        "SELECT id,json ->> 'key',json ->> 'name',json ->> 'issueCount'
        FROM import_raw WHERE source=?1 AND kind='teams' ORDER BY id",
    )?;
    let rows = query.query_map([nonlinear_core::LINEAR], |row| {
        Ok(PracticeTeam {
            id: row.get(0)?,
            key: row.get(1)?,
            name: row.get(2)?,
            issue_count: row.get::<_, u32>(3)?.into(),
            outside: true,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

fn choices(raw: &Pages<'_>) -> Result<PracticeChoices, Error> {
    let (teams, people, statuses) = raw
        .store
        .read(|db| {
            let mut people = std::collections::BTreeMap::new();
            let mut statuses = std::collections::BTreeMap::new();
            let mut query = db.prepare(
                "SELECT json ->> '$.assignee.id', json ->> '$.state.id', count(*)
             FROM import_raw WHERE source=?1 AND kind='issues'
             AND json ->> 'trashed' IS NOT 1 GROUP BY 1,2",
            )?;
            let mut rows = query.query([nonlinear_core::LINEAR])?;
            while let Some(row) = rows.next()? {
                let count = row.get::<_, u32>(2)?;
                if let Some(id) = row.get::<_, Option<String>>(0)? {
                    *people.entry(id).or_insert(0u32) += count;
                }
                if let Some(id) = row.get::<_, Option<String>>(1)? {
                    *statuses.entry(id).or_insert(0u32) += count;
                }
            }
            Ok((teams(db)?, people, statuses))
        })
        .map_err(|_| Error::Save)?;
    let names = |kind: Kind| -> Result<Vec<PracticeName>, Error> {
        Ok(raw
            .records(kind)?
            .into_iter()
            .filter(|(_, row)| match kind {
                Kind::State => true,
                Kind::Label => row["isGroup"] == true,
                _ => row["app"] != true,
            })
            .map(|(id, row)| PracticeName {
                email: row["email"].as_str().map(str::to_owned),
                kind: row["type"].as_str().map(str::to_owned),
                issue_count: match kind {
                    Kind::User => Some(*people.get(&id).unwrap_or(&0)),
                    Kind::State => Some(*statuses.get(&id).unwrap_or(&0)),
                    _ => None,
                },
                name: row["name"].as_str().unwrap_or(&id).to_owned(),
                id,
                team: row["team"]["id"].as_str().map(str::to_owned),
                outside: true,
            })
            .collect())
    };
    let statuses = names(Kind::State)?;
    Ok(PracticeChoices {
        teams,
        started: statuses
            .iter()
            .filter(|s| s.kind.as_deref() == Some("started"))
            .cloned()
            .collect(),
        statuses,
        suggested: suggest(raw)?,
        people: names(Kind::User)?,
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
