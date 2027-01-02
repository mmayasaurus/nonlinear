//! Agents and the owner work, and meanwhile the server is stopped hard again and again. What was
//! answered with yes is there once. Everything else is there whole or not at all.
//!
//! Some stops come at any moment. For the others the server has saved something already, and its
//! answer gets lost. `non` asks again then, once there is a server, and that mustn't do it twice.
//!
//! What each kind of change leaves is in `common/kept.rs`. A new kind goes there, and into
//! `Worker::works` or `owner_works` here. Removing something for good isn't among them: the owner
//! does that by hand and rarely.
//!
//! Between `non` and the server stands somebody who only hands on whole answers. So `non` never
//! gets half of one here. That it doesn't take one for a yes is tried in its own tests, in
//! `crates/non/src/client_tests.rs`.
//!
//! If this is itself stopped hard, its server stays and has to be stopped by hand: it is called
//! `proof-server`. So does its folder, in the folder for temporary files, a few MB with a name
//! that begins with `.tmp`.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::print_stdout)]

mod common;

use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::io::{self, BufRead, BufReader, Write};
use std::net::TcpStream;
use std::ops::Bound::{Excluded, Included, Unbounded};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Condvar, Mutex, MutexGuard};
use std::thread;
use std::time::{Duration, Instant, SystemTime};

use rand::rngs::StdRng;
use rand::seq::{IndexedRandom, IteratorRandom};
use rand::{RngExt, SeedableRng};
use serde_json::{Value, json};
use uuid::Uuid;

use common::between::{Answer, Asked, Between, Watch};
use common::kept::{Kept, Kind, files_are_whole, fits_together, kept, the_last_word_counts};
use common::running::{LONG, Place, Running, in_short, send};
use common::timed::Timed;
use common::{Agent, Look, number, server_program, starts_alone};

const AGENTS: usize = 8;
/// How many changes of the agents there are for one of the owner's.
const OWNERS_SHARE: usize = 6;
/// A stop that comes at any moment comes this long after its turn, at the most.
const ANY_MOMENT: Duration = Duration::from_millis(20);
/// A start that takes longer than this is told with what the server said meanwhile.
const SLOW: Duration = Duration::from_secs(2);
/// No command of an agent may take longer, however busy the Mac is. A stop and the start after
/// it are part of that.
const ONE_COMMAND: Duration = Duration::from_secs(30);
/// What changes something. Everything else only looks, or says that a notice was read.
const CHANGES: [&str; 13] = [
    "create", "claim", "comment", "handoff", "attach", "prove", "stuck", "unclaim", "done",
    "check", "ask", "edit", "owner",
];

/// How `non` ends a sentence about an issue that is there.
const IN_THE_TRASH: &str = " is in Trash.";

// ---- What somebody wants, and what came of it ----

/// A change that was asked for.
struct Change {
    number: usize,
    kind: Kind,
    who: String,
    issue: String,
    came: Came,
    took: Duration,
}

/// What whoever asked for it was told.
#[derive(Debug, Clone)]
enum Came {
    /// It is done, and this came back.
    Yes(Value),
    /// It isn't done.
    No,
    /// It isn't known.
    Unsure,
}

impl Came {
    fn of(code: Option<i32>, document: &Value) -> Came {
        let said = document["error"]["message"].as_str().unwrap_or_default();
        match code {
            Some(0) => Came::Yes(document["ok"].clone()),
            // Somebody else was there first.
            Some(2) => Came::No,
            Some(1) if said.contains("The outcome is unknown.") => Came::Unsure,
            Some(1) if said.starts_with("Nonlinear isn't running.") => Came::No,
            // It was finished after this agent had chosen it.
            Some(1) if said.ends_with(" is already done.") => Came::No,
            // The same, and the owner has put it into the trash.
            Some(1) if said.ends_with(IN_THE_TRASH) => Came::No,
            // The owner has changed the words since this checker read them. `looks` reads them again.
            Some(1) if said.contains(" asks for has changed. Read it again ") => Came::No,
            // Nobody here asks for anything that is wrong in itself.
            _ => panic!("exit code {code:?}: {document}"),
        }
    }
}

/// The words by which a change is found again. Some of them are long.
fn words(kind: Kind, number: usize) -> String {
    let more = match kind {
        // A title and a file's name are one short line.
        Kind::Create | Kind::Attach => 0,
        _ => [0, 60, 2500][number % 3],
    };
    let words = format!("change {number} {}", "x".repeat(more));
    words.trim_end().into()
}

/// What is in the file of a change, up to 200 KB. No two are the same.
fn content(number: usize) -> Vec<u8> {
    let line = format!("the file of change {number}\n");
    let length = 1 + number * 7919 % 200_000;
    line.bytes().cycle().take(line.len().max(length)).collect()
}

// ---- What goes by between them and the server ----

/// Remembers each request for a change, however often it was sent, and loses an answer when it
/// is told to.
///
/// Right after a start `server.json` has the server's own port for a moment. A request that
/// is sent again just then goes past this. So whether one came through in the end is known only
/// from what its sender was told.
#[derive(Default)]
struct Passing {
    sent: Mutex<BTreeMap<String, Sent>>,
    /// The change that each of them is asking for just now, by the folder they are in.
    asking: Mutex<BTreeMap<PathBuf, usize>>,
    trap: Mutex<Trap>,
    moved: Condvar,
}

#[derive(Debug)]
struct Sent {
    /// The change that it is for.
    number: usize,
    times: usize,
    /// What came of it the first time.
    first: Way,
}

#[derive(Debug, Clone, PartialEq)]
enum Way {
    /// It didn't get to a server.
    Nothing,
    /// The server was stopped before its answer was out. That was seen at this time, when no
    /// other one had begun yet.
    CutOff(i64),
    /// The server had answered this by then, and nobody ever got it.
    Lost(Value, i64),
    Answered,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
enum Trap {
    #[default]
    Open,
    /// The next answer to a `non` about something that was done stays here.
    Set,
    /// One does, and waits until the server is gone.
    Caught,
}

impl Passing {
    fn note(&self, asked: &Asked, way: Way) {
        if let Some(id) = asked.id()
            && let Some(sent) = self.sent.lock().unwrap().get_mut(id)
            && sent.times == 1
        {
            sent.first = way;
        }
    }

    /// Waits until an answer is caught, and has it lost after `stop`.
    fn loses_one(&self, stop: impl FnOnce()) {
        *self.trap.lock().unwrap() = Trap::Set;
        let trap = self.trap.lock().unwrap();
        let caught = |trap: &mut Trap| *trap != Trap::Caught;
        let waited = self.moved.wait_timeout_while(trap, LONG, caught).unwrap();
        assert!(!waited.1.timed_out(), "nobody changes anything any more");
        drop(waited);
        stop();
        *self.trap.lock().unwrap() = Trap::Open;
        self.moved.notify_all();
    }
}

impl Watch for Passing {
    fn asked(&self, asked: &Asked) {
        if !asked.op().is_some_and(|op| CHANGES.contains(&op)) {
            return;
        }
        let folder = Path::new(asked.call["place"]["folder"].as_str().unwrap());
        // What was made before it all began has no number.
        let Some(&number) = self.asking.lock().unwrap().get(folder) else {
            return;
        };
        let new = || Sent {
            number,
            times: 0,
            first: Way::Nothing,
        };
        let mut sent = self.sent.lock().unwrap();
        let id = asked.id().unwrap().to_owned();
        sent.entry(id).or_insert_with(new).times += 1;
    }

    fn answered(&self, asked: &Asked, answer: &Answer) -> bool {
        // Only of `non`. The owner's calls are sent by the test itself.
        let is_done = answer.status == 200
            && asked.op().is_some_and(|op| CHANGES.contains(&op))
            && asked.call["place"]["program"] == "non";
        let mut trap = self.trap.lock().unwrap();
        if is_done && *trap == Trap::Set {
            let caught = now();
            *trap = Trap::Caught;
            self.moved.notify_all();
            drop(
                self.moved
                    .wait_while(trap, |trap| *trap == Trap::Caught)
                    .unwrap(),
            );
            self.note(asked, Way::Lost(answer.body["ok"].clone(), caught));
            return false;
        }
        drop(trap);
        self.note(asked, Way::Answered);
        true
    }

    fn cut_off(&self, asked: &Asked) {
        self.note(asked, Way::CutOff(now()));
    }
}

fn now() -> i64 {
    let since = SystemTime::now().duration_since(SystemTime::UNIX_EPOCH);
    since.unwrap().as_millis().try_into().unwrap()
}

// ---- What everybody shares ----

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Stage {
    Open,
    NeedsCheck,
    Finished,
    /// Until the owner puts it back.
    Trashed,
}

impl Stage {
    fn of(status_kind: &str) -> Stage {
        match status_kind {
            "done" => Stage::Finished,
            "needs_check" => Stage::NeedsCheck,
            _ => Stage::Open,
        }
    }
}

#[derive(Default)]
struct Known {
    changes: Vec<Change>,
    /// How many were asked for, by their kind.
    begun: BTreeMap<Kind, usize>,
    /// How many were answered with yes.
    done: BTreeMap<Kind, usize>,
    issues: BTreeMap<String, Stage>,
}

impl Known {
    fn done(&self) -> usize {
        self.done.values().sum()
    }
}

struct Work {
    place: Place,
    between: Between,
    passing: Arc<Passing>,
    /// How many changes have to be answered with yes, and by when. The check on GitHub ends after
    /// 45 minutes, and then nobody would hear why.
    goal: usize,
    until: Instant,
    known: Mutex<Known>,
    moved: Condvar,
    /// The port of the server and the key of its window, while there is one.
    window: Mutex<Option<(u16, String)>>,
    /// Up to which number the window has heard of everything.
    heard: Mutex<Vec<Heard>>,
    over: AtomicBool,
    /// More stops are to come, so everybody goes on, also once enough was done. Otherwise a late
    /// one waits for a change that nobody makes any more.
    stops: AtomicBool,
}

impl Work {
    fn known(&self) -> MutexGuard<'_, Known> {
        self.known.lock().unwrap()
    }

    /// Gives a number to a change that somebody in this folder asks for from now on.
    fn begins(&self, kind: Kind, folder: &Path) -> usize {
        let mut known = self.known();
        *known.begun.entry(kind).or_default() += 1;
        let number = known.begun.values().sum();
        let mut asking = self.passing.asking.lock().unwrap();
        asking.insert(folder.into(), number);
        number
    }

    fn came(&self, change: Change) {
        let mut known = self.known();
        if matches!(change.came, Came::Yes(_)) {
            *known.done.entry(change.kind).or_default() += 1;
        }
        known.changes.push(change);
        self.moved.notify_all();
    }

    fn is_over(&self) -> bool {
        self.is_over_with(&self.known())
    }

    /// Enough was done, and something of each kind. If there is still nothing of one after 1,000
    /// more, it can't be done, and the end says so. Also if somebody ended early because
    /// something is wrong.
    fn is_over_with(&self, known: &Known) -> bool {
        let of_each = known.done.len() == Kind::ALL.len();
        let enough = !self.stops.load(Ordering::SeqCst)
            && known.done() >= self.goal + if of_each { 0 } else { 1000 };
        enough || self.over.load(Ordering::SeqCst) || self.until <= Instant::now()
    }

    /// Fails if the time was over before enough was done.
    fn is_in_time(&self) {
        let known = self.known();
        let (done, late) = (known.done(), self.until <= Instant::now());
        if !late || done >= self.goal {
            return;
        }
        let slowest = known.changes.iter().max_by_key(|one| one.took);
        let slowest = slowest.map(|one| {
            let Change { number, kind, .. } = one;
            format!(
                "change {number}, {kind:?} on {}, with {:?}",
                one.issue, one.took
            )
        });
        drop(known);
        panic!(
            "the time is over, and only {done} of {} changes were done. The slowest was {}",
            self.goal,
            slowest.unwrap_or("none, because none came to an end".into())
        );
    }

    /// Waits until so many changes are done, or it is over. On a busy Mac that may take long.
    /// But if nothing at all gets done for a whole minute, something stands still.
    fn waits_for(&self, done: usize) {
        let since = Instant::now();
        let mut known = self.known();
        let first = known.done();
        while known.done() < done && !self.is_over_with(&known) {
            let before = known.done();
            let same = |known: &mut Known| known.done() == before && !self.is_over_with(known);
            let (now, waited) = self.moved.wait_timeout_while(known, LONG, same).unwrap();
            if waited.timed_out() {
                let open = self.still_open(&now);
                drop(now);
                panic!("nobody changes anything any more after {before}, and {open}");
            }
            known = now;
        }
        if since.elapsed() > LONG / 6 {
            let more = known.done() - first;
            println!("it took {:?} until {more} more were done", since.elapsed());
        }
    }

    /// Waits until somebody whose answer got lost has it after all. It is only over before that if
    /// somebody ended early. Then the run fails anyway, and says why.
    fn waits_for_a_lost_answer(&self) {
        let has_one = |known: &Known| {
            let sent = self.passing.sent.lock().unwrap();
            let lost = |one: &&Sent| matches!(one.first, Way::Lost(..));
            let lost: BTreeSet<_> = sent.values().filter(lost).map(|one| one.number).collect();
            let mut told = known.changes.iter();
            told.any(|one| matches!(one.came, Came::Yes(_)) && lost.contains(&one.number))
        };
        let none = |known: &mut Known| !has_one(known) && !self.over.load(Ordering::SeqCst);
        let waited = self.moved.wait_timeout_while(self.known(), LONG, none);
        assert!(
            !waited.unwrap().1.timed_out(),
            "an answer got lost, and nobody got it by asking again"
        );
    }

    /// Which changes somebody has asked for and has no answer to.
    fn still_open(&self, known: &Known) -> String {
        let answered: BTreeSet<_> = known.changes.iter().map(|one| one.number).collect();
        let asking = self.passing.asking.lock().unwrap().clone();
        let open: BTreeSet<_> = asking
            .into_values()
            .filter(|number| !answered.contains(number))
            .collect();
        let sent = self.passing.sent.lock().unwrap();
        let sent: Vec<_> = sent
            .values()
            .filter(|sent| open.contains(&sent.number))
            .collect();
        format!("without an answer are {open:?}, of which were sent {sent:?}")
    }

    /// The issues on which somebody has commented.
    fn with_comments(&self) -> BTreeSet<String> {
        let known = self.known();
        let all = known.changes.iter();
        let all = all.filter(|one| one.kind == Kind::Comment && matches!(one.came, Came::Yes(_)));
        all.map(|one| one.issue.clone()).collect()
    }

    fn is_now(&self, issue: &str, stage: Stage) {
        self.known().issues.insert(issue.into(), stage);
    }

    /// One of these kinds, each with its share. One that nobody has asked for yet goes first.
    fn next(&self, dice: &mut StdRng, among: &[(Kind, u32)]) -> Kind {
        let known = self.known();
        let new = among
            .iter()
            .find(|(kind, _)| !known.begun.contains_key(kind));
        let by_share = || among.choose_weighted(dice, |(_, share)| *share).unwrap();
        new.unwrap_or_else(by_share).0
    }

    /// Any of the issues for which this is so.
    /// None that is in the trash.
    fn any(&self, dice: &mut StdRng, which: impl Fn(&str, Stage) -> bool) -> Option<String> {
        let known = self.known();
        let there = known.issues.iter();
        let there = there.filter(|(_, stage)| **stage != Stage::Trashed);
        let some = there.filter(|(id, stage)| which(id, **stage));
        some.map(|(id, _)| id.clone()).choose(dice)
    }

    /// Starts the server, with a window that a test can listen in on.
    fn starts(&self) -> Running {
        let mut command = Command::new(server_program());
        command
            .arg("--window-for-tests")
            .env_clear()
            .env("HOME", &self.place.top)
            .env("NONLINEAR_HOME", &self.place.data)
            .env("NONLINEAR_PORT", "0")
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        let mut child = starts_alone(&mut command);
        let mut address = String::new();
        let mut out = BufReader::new(child.stdout.take().unwrap());
        out.read_line(&mut address).unwrap();
        let running = Running {
            said: BufReader::new(child.stderr.take().unwrap()),
            heard: String::new(),
            child,
            port: 0,
            key: String::new(),
        };
        let running = running
            .listens(&self.place.top)
            .expect("a start that goes on");
        self.between.stands_before(&self.place, running.port);
        let key = address.trim().split_once("#key=").unwrap().1.to_owned();
        *self.window.lock().unwrap() = Some((running.port, key));
        running
    }

    /// Stops it hard, and waits until it is gone.
    fn stops_hard(&self, server: &mut Running) {
        server.child.kill().unwrap();
        server.child.wait().unwrap();
        self.between.stands_alone();
        *self.window.lock().unwrap() = None;
    }
}

// ---- The agents ----

struct Has {
    issue: String,
    to_check: bool,
    /// The number of a file that this agent has put on it.
    file: Option<i64>,
}

struct Worker<'a> {
    agent: Agent,
    work: &'a Work,
    dice: StdRng,
    has: Option<Has>,
    /// What it has worked on, and so can't check.
    worked_on: BTreeSet<String>,
}

impl Worker<'_> {
    fn name(&self) -> &str {
        self.agent.name.as_deref().unwrap()
    }

    /// Asks for a change on an issue. `command` makes a command line of its words.
    fn does(&self, kind: Kind, issue: &str, command: impl Fn(&str) -> Vec<String>) -> Came {
        let number = self.work.begins(kind, &self.agent.folder);
        let command = command(&words(kind, number));
        let command: Vec<&str> = command.iter().map(String::as_str).collect();
        if kind == Kind::Attach {
            fs::write(self.agent.folder.join("file"), content(number)).unwrap();
        }
        let since = Instant::now();
        let (code, document) = self.agent.json(&command);
        let took = since.elapsed();
        assert!(
            took < ONE_COMMAND,
            "change {number}, {kind:?} on {issue:?}, took {took:?}: {document}"
        );
        let came = Came::of(code, &document);
        // Whoever files one hears its ID only now.
        let issue = match (kind, &came) {
            (Kind::Create, Came::Yes(id)) => id.as_str().unwrap(),
            _ => issue,
        };
        self.work.came(Change {
            number,
            kind,
            who: self.name().into(),
            issue: issue.into(),
            came: came.clone(),
            took,
        });
        came
    }

    /// Does something on an issue that is given by its ID right after the command.
    fn does_on(&self, kind: Kind, issue: &str, command: &str) -> Came {
        self.does(kind, issue, |words| line(&[command, issue, words]))
    }

    /// Looks what is so now, after an answer that didn't say.
    fn looks(&mut self, issue: &str) {
        let since = Instant::now();
        let view = loop {
            let (code, document) = self.agent.json(&["view", issue]);
            if code == Some(0) {
                break document["ok"].clone();
            }
            let said = document["error"]["message"].as_str().unwrap_or_default();
            if said.ends_with(IN_THE_TRASH) {
                self.has = None;
                return;
            }
            let is_over = self.work.over.load(Ordering::SeqCst);
            assert!(!is_over && since.elapsed() < LONG, "{issue}: {document}");
        };
        let stage = Stage::of(view["status_kind"].as_str().unwrap());
        self.work.is_now(issue, stage);
        let mine = view["claim"]["crew"] == *self.name();
        if !mine {
            self.has = None;
        } else if self.has.is_none() {
            let to_check = view["claim"]["kind"] == "check";
            self.takes(issue, to_check);
        }
    }

    fn takes(&mut self, issue: &str, to_check: bool) {
        if !to_check {
            self.worked_on.insert(issue.into());
        }
        self.has = Some(Has {
            issue: issue.into(),
            to_check,
            file: None,
        });
    }

    fn works(&mut self) {
        match self.has.take() {
            None => self.looks_for_work(),
            Some(has) if has.to_check => self.checks(has),
            Some(has) => self.goes_on(has),
        }
    }

    fn looks_for_work(&mut self) {
        let shares = [(Kind::Create, 15), (Kind::Comment, 10), (Kind::Claim, 75)];
        match self.work.next(&mut self.dice, &shares) {
            Kind::Create => {
                // One kind of issue is done when its worker says so, the other needs a check.
                let kind = ["chore", "feature"][self.dice.random_range(0..2)];
                let came = self.does(Kind::Create, "", |words| {
                    line(&["create", words, "--type", kind, "--anyway"])
                });
                if let Came::Yes(id) = came {
                    self.work.is_now(id.as_str().unwrap(), Stage::Open);
                }
            }
            Kind::Comment => {
                let issue = self.work.any(&mut self.dice, |_, _| true).unwrap();
                self.does_on(Kind::Comment, &issue, "comment");
            }
            _ => self.claims(),
        }
    }

    fn claims(&mut self) {
        let worked_on = &self.worked_on;
        let may_check = |id: &str, stage| stage == Stage::NeedsCheck && !worked_on.contains(id);
        // Both verdicts are rare, so the first ones don't wait for chance.
        let no_verdict = |known: &Known| {
            let verdicts = [Kind::Pass, Kind::SendBack];
            verdicts.iter().any(|kind| !known.begun.contains_key(kind))
        };
        let checks_first = no_verdict(&self.work.known()) || self.dice.random_bool(0.5);
        let to_check = self.work.any(&mut self.dice, may_check);
        let to_work_on = self
            .work
            .any(&mut self.dice, |_, stage| stage == Stage::Open);
        let issue = match checks_first {
            true => to_check.or(to_work_on),
            false => to_work_on.or(to_check),
        };
        // If there is none, somebody files another one.
        let Some(issue) = issue else {
            return;
        };
        let came = self.does(Kind::Claim, &issue, |_| line(&["claim", &issue]));
        match came {
            Came::Yes(claim) => {
                // It would be, if the same request had been done twice.
                assert_eq!(claim["already_yours"], false, "{issue}: {claim}");
                if claim["kind"] == "check" {
                    // A checker reads what was asked for, including an edit by the owner.
                    // This also checks that the claim is still ours after a restart.
                    self.looks(&issue);
                } else {
                    self.takes(&issue, false);
                }
            }
            Came::No => {}
            Came::Unsure => self.looks(&issue),
        }
    }

    fn goes_on(&mut self, mut has: Has) {
        let issue = has.issue.clone();
        // A file is put on the issue first, and then it is given as proof.
        let with_a_file = match has.file {
            None => Kind::Attach,
            Some(_) => Kind::Prove,
        };
        let shares = [
            (with_a_file, 25),
            (Kind::Comment, 20),
            (Kind::Handoff, 15),
            (Kind::Stuck, 10),
            (Kind::Ask, 10),
            (Kind::Unclaim, 8),
            (Kind::Done, 12),
        ];
        let kind = self.work.next(&mut self.dice, &shares);
        let file = has.file.take().map(|file| file.to_string());
        let came = self.does(kind, &issue, |words| match kind {
            Kind::Attach => line(&["attach", &issue, "file", "--name", words]),
            Kind::Prove => line(&["prove", &issue, words, "--file", file.as_ref().unwrap()]),
            Kind::Comment => line(&["comment", &issue, words]),
            Kind::Handoff => line(&["handoff", &issue, "--tried", words]),
            Kind::Stuck => line(&["stuck", &issue, words]),
            Kind::Ask => line(&["ask", &issue, words]),
            Kind::Unclaim => line(&["unclaim", &issue, words]),
            _ => line(&["done", &issue, words]),
        });
        match (kind, came) {
            (_, Came::No | Came::Unsure) => {
                self.has = Some(has);
                self.looks(&issue);
            }
            (Kind::Unclaim, _) => {}
            (Kind::Done, Came::Yes(outcome)) => {
                let is_finished = outcome == "done";
                let stage = [Stage::NeedsCheck, Stage::Finished][usize::from(is_finished)];
                self.work.is_now(&issue, stage);
            }
            (_, Came::Yes(came)) => {
                has.file = came["id"].as_i64().filter(|_| kind == Kind::Attach);
                self.has = Some(has);
            }
        }
    }

    fn checks(&mut self, has: Has) {
        let issue = has.issue.clone();
        let shares = [(Kind::Pass, 45), (Kind::SendBack, 25), (Kind::Comment, 30)];
        let kind = self.work.next(&mut self.dice, &shares);
        let came = self.does(kind, &issue, |words| match kind {
            Kind::Pass => line(&["check", &issue, "--pass", words]),
            Kind::SendBack => line(&["check", &issue, "--fail", words]),
            _ => line(&["comment", &issue, words]),
        });
        match (kind, came) {
            (_, Came::No | Came::Unsure) => {
                self.has = Some(has);
                self.looks(&issue);
            }
            (Kind::Pass, _) => self.work.is_now(&issue, Stage::Finished),
            (Kind::SendBack, _) => self.work.is_now(&issue, Stage::Open),
            _ => self.has = Some(has),
        }
    }
}

fn line(words: &[&str]) -> Vec<String> {
    words.iter().map(|&word| word.to_owned()).collect()
}

// ---- The owner ----

/// Sends a call as the window does for the owner, and the same one again if no answer came.
fn as_the_owner(work: &Work, op: &Value) -> (Came, Value) {
    let key = fs::read_to_string(work.place.data.join("owner.key")).unwrap();
    let call = json!({
        "request_id": Uuid::new_v4(),
        "place": { "program": "test", "folder": "/" },
        "op": op,
    })
    .to_string();
    let since = Instant::now();
    while since.elapsed() < LONG && !work.over.load(Ordering::SeqCst) {
        match send(work.between.port(), &key, &call) {
            Ok((200, answer)) => return (Came::Yes(answer["ok"].clone()), answer),
            Ok((_, answer)) => return (Came::No, answer),
            // As often as `non` does.
            Err(_) => thread::sleep(Duration::from_millis(250)),
        }
    }
    (Came::Unsure, Value::Null)
}

/// Answers what is asked, writes descriptions and takes some of them back, and puts issues into
/// the trash and out of it again.
fn owner_works(work: &Work, mut dice: StdRng) {
    let mut described: BTreeMap<String, String> = BTreeMap::new();
    // By the issue, the event of the last description and what was there before.
    let mut can_be_undone: BTreeMap<String, (i64, String)> = BTreeMap::new();
    let mut in_the_trash: BTreeSet<String> = BTreeSet::new();
    let mut next = OWNERS_SHARE;
    while !work.is_over() {
        work.waits_for(next);
        next = work.known().done() + OWNERS_SHARE;
        let (_, open) = as_the_owner(work, &json!("ask_list"));
        let open = open["ok"].as_array().cloned().unwrap_or_default();
        // Nonlinear's own notices are about the stops.
        let question = open
            .iter()
            .filter(|ask| ask["crew"].is_string())
            .choose(&mut dice);
        let undone = can_be_undone.iter();
        let undone = undone.filter(|(issue, _)| !in_the_trash.contains(*issue));
        let undone = undone.map(|(issue, _)| issue.clone()).choose(&mut dice);
        let from_the_trash = in_the_trash.iter().cloned().choose(&mut dice);
        let could_be = [
            (Kind::Answer, 40, question.is_some()),
            (Kind::Describe, 25, true),
            (Kind::Undo, 12, undone.is_some()),
            (Kind::Trash, 12, true),
            (Kind::PutBack, 11, from_the_trash.is_some()),
        ];
        let could_be = could_be.iter().filter(|(.., is_there)| *is_there);
        let could_be: Vec<_> = could_be.collect();
        // One that was never done goes first. The trash can be refused.
        let known = work.known();
        let new = could_be
            .iter()
            .find(|(kind, ..)| !known.done.contains_key(kind));
        let new = new.map(|(kind, ..)| *kind);
        drop(known);
        let by_share = could_be.choose_weighted(&mut dice, |(_, share, _)| *share);
        let kind = new.unwrap_or(by_share.unwrap().0);

        // One that the owner has put into the trash is out of reach, whatever an agent has said
        // of it since.
        let there = |id: &str, _| !in_the_trash.contains(id);
        let issue = match kind {
            Kind::Answer => question.unwrap()["issue"].as_str().map(str::to_owned),
            Kind::Undo => undone,
            Kind::PutBack => from_the_trash,
            // With something on it, if there is one, or nothing could get lost on the way.
            Kind::Trash => {
                let said_on = work.with_comments();
                let any = work.any(&mut dice, |id, stage| {
                    there(id, stage) && said_on.contains(id)
                });
                any.or_else(|| work.any(&mut dice, there))
            }
            _ => work.any(&mut dice, there),
        };
        let issue = issue.unwrap();
        let number = work.begins(kind, Path::new("/"));
        let trashed = json!([{ "kind": "issue", "id": issue }]);
        let to = words(kind, number);
        let op = match kind {
            Kind::Answer => {
                let answer = json!({ "ask": question.unwrap()["id"], "answer": to });
                json!({ "owner": { "answer": answer } })
            }
            Kind::Undo => json!({ "owner": { "undo": { "event": can_be_undone[&issue].0 } } }),
            Kind::Trash => json!({ "owner": { "trash": trashed } }),
            Kind::PutBack => json!({ "owner": { "put_back": trashed } }),
            _ => {
                let from = described.get(&issue).map_or("", String::as_str);
                let change = json!({ "field": "description", "from": from, "to": to });
                json!({ "edit": [{ "what": { "issue": issue }, "changes": [change] }] })
            }
        };
        let since = Instant::now();
        let (came, answer) = as_the_owner(work, &op);
        let took = since.elapsed();
        if work.over.load(Ordering::SeqCst) {
            return;
        }
        match (kind, &came) {
            (Kind::Describe, Came::Yes(events)) => {
                let from = described.insert(issue.clone(), to).unwrap_or_default();
                can_be_undone.insert(issue.clone(), (events[0].as_i64().unwrap(), from));
            }
            (Kind::Undo, Came::Yes(_)) => {
                let (_, from) = can_be_undone.remove(&issue).unwrap();
                described.insert(issue.clone(), from);
            }
            (Kind::Trash, Came::Yes(_)) => {
                in_the_trash.insert(issue.clone());
                work.is_now(&issue, Stage::Trashed);
            }
            // Somebody works on it.
            (Kind::Trash, Came::No) => {
                let said = answer.to_string();
                assert!(
                    said.contains(" can't be moved to Trash right now: "),
                    "{answer}"
                );
            }
            (Kind::PutBack, Came::Yes(_)) => {
                in_the_trash.remove(&issue);
                let (_, view) = as_the_owner(work, &json!({ "view": { "id": issue } }));
                let Some(status_kind) = view["ok"]["status_kind"].as_str() else {
                    panic!("{issue} came back, and can't be seen: {view}");
                };
                work.is_now(&issue, Stage::of(status_kind));
            }
            (_, came) => assert!(matches!(came, Came::Yes(_)), "{op}: {answer}"),
        }
        work.came(Change {
            number,
            kind,
            who: "owner".into(),
            issue,
            came,
            took,
        });
    }
}

// ---- The window ----

/// What the window was told: what changed after one event, up to another.
struct Heard {
    from: i64,
    to: i64,
    issues: BTreeSet<String>,
    /// What else changed, such as `asks`.
    parts: BTreeSet<String>,
    too_many: bool,
    life: String,
}

/// Follows what changes, as the window does. When the server is gone it asks the next one for
/// everything since the last number that it was told.
fn window_listens(work: &Work) {
    let mut from = 0;
    while !work.over.load(Ordering::SeqCst) {
        let there = work.window.lock().unwrap().clone();
        let Some(stream) = there.and_then(|(port, key)| listens_from(from, port, &key).ok()) else {
            thread::sleep(Duration::from_millis(5));
            continue;
        };
        // Each message is on one line. What stands between them is only for HTTP.
        for line in BufReader::new(stream).lines().map_while(Result::ok) {
            let Some(message) = line.strip_prefix("data: ") else {
                continue;
            };
            // One that was cut off never came.
            let Ok(message) = serde_json::from_str::<Value>(message) else {
                break;
            };
            let changes = &message["ok"];
            let to = changes["at"].as_i64().unwrap();
            let all = |of: &str| {
                let all = changes[of].as_array().unwrap().iter();
                all.map(|one| one.as_str().unwrap().into()).collect()
            };
            work.heard.lock().unwrap().push(Heard {
                from,
                to,
                issues: all("issues"),
                parts: all("parts"),
                too_many: changes["too_many"] == true,
                life: message["life"].as_str().unwrap().into(),
            });
            from = to;
        }
    }
}

fn listens_from(from: i64, port: u16, key: &str) -> io::Result<TcpStream> {
    let mut stream = TcpStream::connect(("127.0.0.1", port))?;
    stream.set_read_timeout(Some(LONG))?;
    write!(
        stream,
        "GET /v1/changes?at={from} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n\
         Authorization: Bearer {key}\r\n\r\n"
    )?;
    Ok(stream)
}

// ---- All of it ----

/// Says that it is over, whatever happens, so that nobody waits for ever.
struct Over<'a>(&'a AtomicBool);

impl Drop for Over<'_> {
    fn drop(&mut self) {
        self.0.store(true, Ordering::SeqCst);
    }
}

/// Ends everything if whoever has this ends because something is wrong. The others would only go
/// on for as long as it takes.
struct EndsAll<'a>(&'a Work);

impl Drop for EndsAll<'_> {
    fn drop(&mut self) {
        if thread::panicking() {
            self.0.over.store(true, Ordering::SeqCst);
            self.0.moved.notify_all();
        }
    }
}

/// Makes so many changes while the server is stopped hard so many times, and looks at what is
/// there after that.
fn run(name: &'static str, goal: usize, stops: usize, longest: Duration) {
    let mut timed = Timed::new(name);
    let seed = number("CHANCE", rand::random);
    println!("CHANCE={seed} gives the same choices again, but never quite the same moments");
    let mut dice = StdRng::seed_from_u64(seed);
    let passing = Arc::new(Passing::default());
    let work = Work {
        place: Place::new(),
        between: Between::new(Arc::clone(&passing)),
        passing,
        goal,
        until: Instant::now() + longest,
        known: Mutex::default(),
        moved: Condvar::new(),
        window: Mutex::default(),
        heard: Mutex::default(),
        over: AtomicBool::new(false),
        stops: AtomicBool::new(true),
    };
    let server = work.starts();
    assert_eq!(server.add_team("TST").0, 200);
    let mut workers = Vec::new();
    for number in 1..=AGENTS {
        let agent = Agent::new(&server, &work.place, &format!("agent-{number}"));
        agent.ok(&["sign-on"]);
        workers.push(Worker {
            agent,
            work: &work,
            dice: StdRng::seed_from_u64(dice.random()),
            has: None,
            worked_on: BTreeSet::new(),
        });
    }
    // Something to begin with.
    for number in 0..AGENTS {
        let kind = ["chore", "feature"][number % 2];
        let id = workers[0].agent.ok(&[
            "create",
            &format!("the first {number}"),
            "--type",
            kind,
            "--anyway",
        ]);
        work.is_now(id.as_str().unwrap(), Stage::Open);
    }
    let mut turns = (1..goal * 19 / 20).sample(&mut dice, stops);
    turns.sort_unstable();
    let owners = StdRng::seed_from_u64(dice.random());

    let since = Instant::now();
    thread::scope(|scope| {
        let over = Over(&work.over);
        // In here, so that it is gone before anybody waits for whoever listens to it.
        let mut server = server;
        let mut longest = Duration::ZERO;
        scope.spawn(|| window_listens(&work));
        let mut all = vec![scope.spawn(|| {
            let _ends = EndsAll(&work);
            owner_works(&work, owners);
        })];
        for mut worker in workers {
            all.push(scope.spawn(move || {
                let _ends = EndsAll(worker.work);
                while !worker.work.is_over() {
                    worker.works();
                }
            }));
        }
        for (stop, turn) in turns.into_iter().enumerate() {
            work.waits_for(turn);
            work.is_in_time();
            if work.over.load(Ordering::SeqCst) {
                break;
            }
            // The first one is of this kind each time, or a small run could be without one. Its
            // `non` hears that the answer got lost once there is a server again. Otherwise it
            // depends on how fast this Mac starts one whether anybody gets that answer: `non`
            // waits for 5 seconds.
            if stop == 0 {
                work.passing.loses_one(|| {
                    work.stops_hard(&mut server);
                    server = work.starts();
                });
                work.waits_for_a_lost_answer();
                continue;
            }
            if dice.random_bool(0.5) {
                work.passing.loses_one(|| work.stops_hard(&mut server));
            } else {
                thread::sleep(dice.random_range(Duration::ZERO..ANY_MOMENT));
                work.stops_hard(&mut server);
            }
            let since = Instant::now();
            server = work.starts();
            // So that a slow one can be told apart later: each line begins with the time.
            if since.elapsed() > SLOW {
                println!("a start took {:?}: {}", since.elapsed(), server.heard);
            }
            longest = longest.max(since.elapsed());
        }
        {
            // Held, so that nobody begins to wait between the two.
            let _known = work.known();
            work.stops.store(false, Ordering::SeqCst);
            work.moved.notify_all();
        }
        // `non` waits for 5 seconds.
        println!("after a stop there was a server again within {longest:?}");
        for one in all {
            assert!(
                one.join().is_ok(),
                "somebody ended early, and said why above"
            );
        }
        work.is_in_time();
        // Until the window has heard of all that.
        let (_, key) = work.window.lock().unwrap().clone().unwrap();
        let newest = json!({ "window": { "changes_since": { "at": 0 } } });
        let (status, answer) = server.ask_with(&key, newest).unwrap();
        assert_eq!(status, 200, "{answer}");
        let newest = answer["ok"]["at"].as_i64().unwrap();
        let since = Instant::now();
        while work
            .heard
            .lock()
            .unwrap()
            .last()
            .is_none_or(|last| last.to < newest)
        {
            assert!(
                since.elapsed() < LONG,
                "the window doesn't hear of {newest}"
            );
            thread::sleep(Duration::from_millis(5));
        }
        drop(over);
        server.stops();
    });
    let took = since.elapsed();
    timed.note(format_args!("the changes took {:.1} s", took.as_secs_f64()));

    let look = Look::at(&work.place.data);
    fits_together(&look, &[]);
    the_last_word_counts(&look);
    files_are_whole(&look);
    let known = work.known();
    println!(
        "{} changes were asked for in {took:?}, with {stops} hard stops",
        known.changes.len()
    );
    everything_was_done_once(&known.changes, &look, &kept(&look));
    nothing_was_done_twice(&known.changes, &work.passing, &look);
    the_window_missed_nothing(&work.heard.lock().unwrap(), &look);
}

/// What was answered with yes is there once, what was answered with no isn't there, and the rest
/// is there once or not at all. Whatever is there is on the issue that it was meant for, and by
/// the one who asked for it. Nothing else is there.
fn everything_was_done_once(changes: &[Change], look: &Look, kept: &Kept) {
    let mut kept = kept.clone();
    // These were there before.
    kept.retain(|(_, words), _| !words.starts_with("the first "));
    let mut count: BTreeMap<Kind, [usize; 3]> = BTreeMap::new();
    let mut open_claims = Vec::new();
    for change in changes {
        let Change { number, kind, .. } = change;
        let words = match (kind, &change.came) {
            (Kind::Claim, Came::Yes(claim)) => claim["claim"].to_string(),
            (Kind::Undo | Kind::PutBack, Came::Yes(back)) => back["events"][0].to_string(),
            (Kind::Trash, Came::Yes(events)) => events[0].to_string(),
            // Nobody was told a number, so it is one of those that are left at the end.
            (kind, came) if kind.has_only_a_number() => {
                if matches!(came, Came::Unsure) {
                    open_claims.push((change.who.as_str(), change.issue.as_str()));
                    count.entry(*kind).or_default()[2] += 1;
                } else {
                    count.entry(*kind).or_default()[1] += 1;
                }
                continue;
            }
            _ => words(*kind, *number),
        };
        let there = kept.remove(&(*kind, words.clone())).unwrap_or_default();
        let times = there.len();
        let (may_be, column): (&[usize], _) = match change.came {
            Came::Yes(_) => (&[1], 0),
            Came::No => (&[0], 1),
            Came::Unsure => (&[0, 1], 2),
        };
        assert!(
            may_be.contains(&times),
            "change {number}, {kind:?} on {} by {}, is there {times} times: {:?}",
            change.issue,
            change.who,
            change.came
        );
        for whose in there {
            let meant = format!("{} {}", change.who, change.issue);
            assert_eq!(
                whose, meant,
                "change {number}, {kind:?}: whose it is and where"
            );
        }
        count.entry(*kind).or_default()[column] += 1;
        if *kind == Kind::Attach && times == 1 {
            let content = content(*number);
            // Where the attachment says that it is, and not where it should be.
            let kept = fs::read(look.file(&words)).unwrap();
            assert!(kept == content, "the file of change {number}");
        }
    }
    for ((kind, words), whose) in &kept {
        assert_eq!(*kind, Kind::Claim, "nobody asked for {:?}", in_short(words));
        let asked = |(who, issue): &(&str, &str)| whose[0] == format!("{who} {issue}");
        let found = open_claims.iter().position(asked);
        let found = found.unwrap_or_else(|| panic!("nobody asked for claim {words}: {whose:?}"));
        open_claims.remove(found);
    }
    println!("yes, no and not known, by kind: {count:?}");
    // Otherwise nothing is known about that kind.
    for kind in Kind::ALL {
        assert!(
            count.get(&kind).is_some_and(|[yes, ..]| *yes > 0),
            "no {kind:?} was ever done"
        );
    }
}

/// Whoever asked again for something that had been done already got the first answer once more.
/// That has to have happened, or this says nothing about it.
fn nothing_was_done_twice(changes: &[Change], passing: &Passing, look: &Look) {
    let mut statement = look
        .conn
        .prepare("SELECT id, at, reply FROM requests")
        .unwrap();
    let rows = statement.query_map([], |row| Ok((row.get(0)?, (row.get(1)?, row.get(2)?))));
    let saved: BTreeMap<String, (i64, String)> = rows.unwrap().collect::<Result<_, _>>().unwrap();
    let told: BTreeMap<_, _> = changes.iter().map(|one| (one.number, one)).collect();
    let (mut again, mut lost, mut lost_by_itself, mut owners) = (0, 0, 0, 0);
    for (id, sent) in &*passing.sent.lock().unwrap() {
        // The first of these got no answer. So if there was one, it was asked for again.
        let change = told[&sent.number];
        let Came::Yes(told) = &change.came else {
            continue;
        };
        let (at, reply) = &saved[id];
        let reply: Value = serde_json::from_str(reply).unwrap();
        // The store keeps the whole filing. An agent gets just the ID and has no undo.
        let expected = if change.kind == Kind::Create {
            json!({"id": told, "events": []})
        } else {
            told.clone()
        };
        assert_eq!(
            expected, reply,
            "change {} got another answer than was kept",
            sent.number
        );
        let by_non = change.who != "owner";
        match &sent.first {
            Way::Answered => continue,
            Way::Lost(answer, caught) => {
                assert!(
                    at <= caught,
                    "change {} was answered before it was saved",
                    sent.number
                );
                assert_eq!(
                    told, answer,
                    "change {} got another answer than the first",
                    sent.number
                );
                lost += 1;
            }
            // Saved by that server, or only by the next one.
            Way::CutOff(gone) if at <= gone && by_non => lost_by_itself += 1,
            Way::CutOff(gone) => owners += usize::from(at <= gone),
            Way::Nothing => {}
        }
        again += usize::from(by_non);
    }
    println!(
        "`non` sent {again} requests again, and they were answered. {} of them had been done before: \
         for {lost} the answer got lost on the way, and for {lost_by_itself} the server was stopped \
         before it was out. The same happened to {owners} of the owner's, which the test sends itself",
        lost + lost_by_itself
    );
    assert!(
        lost + lost_by_itself > 0,
        "no answer got lost, so nothing is proven about that"
    );
}

/// Which part of what the window shows changes with an event, besides its issue. Everything that
/// this test does changes only these.
const PARTS: &str = "CASE
        WHEN kind LIKE 'ask.%' THEN 'asks'
        WHEN kind LIKE 'brain.%' THEN 'brain'
        WHEN kind LIKE 'session.%' AND kind <> 'session.watch' OR kind LIKE 'crew.%' THEN 'crew'
        WHEN kind LIKE 'team.%' THEN 'teams'
        WHEN kind IN ('issue.trash', 'issue.put_back') THEN 'trash'
    END";

/// Whatever is in the history, the window was told of it, or that it has to load everything.
fn the_window_missed_nothing(heard: &[Heard], look: &Look) {
    let sql = format!(
        "SELECT events.id, 'TST-' || number, {PARTS} FROM events
         LEFT JOIN issues ON issues.id = issue_id"
    );
    let mut statement = look.conn.prepare(&sql).unwrap();
    let rows = statement.query_map([], |row| Ok((row.get(0)?, (row.get(1)?, row.get(2)?))));
    let events: BTreeMap<i64, (Option<String>, Option<String>)> =
        rows.unwrap().collect::<Result<_, _>>().unwrap();
    let mut at = 0;
    for one in heard {
        // It goes on where the last message ended. A number that is lower or a server that says
        // that everything is new would mean that something it was told of is gone.
        assert!(
            one.from == at && one.to >= at,
            "from {at} to {} to {}",
            one.from,
            one.to
        );
        assert!(!one.too_many, "after {at}");
        at = one.to;
        let missed: Vec<_> = events
            .range((Excluded(one.from), Included(one.to)))
            .filter(|(_, (issue, part))| {
                issue.as_ref().is_some_and(|it| !one.issues.contains(it))
                    || part.as_ref().is_some_and(|it| !one.parts.contains(it))
            })
            .collect();
        assert!(
            missed.is_empty(),
            "from {} to {}: {missed:?}",
            one.from,
            one.to
        );
    }
    // That somebody has read an answer is only noted once their `non` has ended. So on a slow Mac
    // it can come after the window was asked for the last time.
    let read = look.texts("SELECT CAST(id AS TEXT) FROM events WHERE kind LIKE '%.told'");
    let after: Vec<_> = events
        .range((Excluded(at), Unbounded))
        .filter(|(id, _)| !read.contains(&id.to_string()))
        .collect();
    assert!(after.is_empty(), "nobody was told of {after:?}");
    let lives: BTreeSet<_> = heard.iter().map(|one| &one.life).collect();
    println!(
        "the window heard of {at} events in {} messages from {} servers",
        heard.len(),
        lives.len()
    );
    assert!(lives.len() > 1);
}

#[test]
fn what_was_answered_is_there_once_after_3_hard_stops() {
    run("crash", 100, 3, Duration::from_mins(15));
}

#[test]
#[ignore = "takes a minute, see AGENTS.md"]
fn what_was_answered_is_there_once_after_20_hard_stops() {
    run("the long crash", 1000, 20, Duration::from_hours(2));
}
