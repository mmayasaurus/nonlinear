//! Random courses of events around one issue. All the rules about sessions serve two:
//!
//! 1. Whoever works keeps the claim.
//! 2. What nobody works on ends by itself.
//!
//! An agent claims an issue and works on it for four hours, in ordinary ways. Around it
//! things happen that have cost an agent its issue before, or have kept one that nobody
//! worked on: it goes to another worktree, clears its conversation, starts a helper,
//! somebody opens a second window under its name, and another agent works next door. Now
//! and then it is in one command of 40 minutes, in which only its files show it, and which
//! starts a helper at its end: that one takes its place and says when it has ended. In
//! some courses its own start was never heard. Then it stops, with a word or without, and
//! everybody else goes on. The first rule is looked at after every step, the second after
//! the end.
//!
//! What a course leaves out, because Nonlinear can't tell it from work, or from none:
//! - An agent with hooks is heard from every five minutes, but for one long command. One
//!   without types a command at least every 100 minutes, where it counts: where it is if
//!   its commands name its run, and otherwise where it claimed, as it is told to.
//! - Helpers and the second window are Claude Code, whose commands name their run. A
//!   helper of another program can't be told from the agent that started it.
//! - A long command is where the agent claimed, and ends well before the agent stops. While
//!   the helper from its end has the place, the agent clears nothing and types nothing.
//! - After the end nobody changes a file where the agent was, and nobody types a command
//!   under its name. Either could be work on its issue.
//! - The computer never sleeps, and files are watched all the time.
//!
//! A second kind of walk goes through chats with AI models, at the end of this file: the
//! owner begins some, says something, asks again and throws them away, while the server
//! takes messages, writes answers in pieces and ends them, and now and then starts anew.
//! After every step all that was said is there once and in its order, and nothing of it is
//! anywhere that an agent reads. Each run goes through a few such walks only. For more:
//! `PROPTEST_CASES=500 cargo test -p nonlinear-core --test walk`
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::PathBuf;

use common::bin::{empty, put_back, trash};
use nonlinear_core::testing::{Agent, Bench, owner_ctx};
use nonlinear_core::{
    Actor, AiProgram, ChatFind, ChatPlace, Clock, CoreError, Ctx, NewChat, NewChatFile, NewCrew,
    Report, SaidBy, SaidState, SignOn, Spot, Start, TrashKind,
};
use nonlinear_wire::{Change, Edit, Field, Outcome, Place, What, names_its_run};
use proptest::prelude::*;
use serde_json::json;

const MINUTE: i64 = 60_000;
/// How many steps of five minutes the agent works, and how many the others go on after.
const WORKS: u64 = 48;
const AFTER: u64 = 27;
/// After the last work on an issue nobody may have it for longer than this: the limit that
/// counts for its agent, and one step. That is the longer one for an agent that shows only
/// by its commands that it is there, and the shorter one for an agent with hooks.
const FREE_AFTER: i64 = 125 * MINUTE;
const FREE_AFTER_HOOKS: i64 = 35 * MINUTE;
/// How many steps one long command takes, and how long before the agent stops the last
/// one may begin: the helper from its end has to be over by then.
const LONG: u64 = 8;
const LAST_LONG: u64 = WORKS - LONG - 4;
/// The two worktrees: the one that the agent claims in, and another.
const MAIN: usize = 0;
const TREE: usize = 1;

/// Dice that fall the same way for the same seed.
struct Dice(u64);

impl Dice {
    fn new(seed: u64) -> Dice {
        Dice(seed.wrapping_mul(0x9E37_79B9_7F4A_7C15) | 1)
    }

    fn below(&mut self, n: u64) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 >> 11) % n
    }

    fn one_in(&mut self, n: u64) -> bool {
        self.below(n) == 0
    }
}

/// A program at work under an agent's name.
#[derive(Clone)]
struct Program {
    crew: i64,
    /// What it is called. The commands of "claude" always name their run, and those of
    /// the others never do.
    name: &'static str,
    /// What its hooks call the run, and its commands if they name it.
    run: String,
    hooks: bool,
}

struct World {
    b: Bench,
    places: [PathBuf; 2],
    /// What happened, for whoever has to find out why a rule was broken.
    log: Vec<String>,
}

impl World {
    fn new() -> World {
        let b = Bench::quick();
        let places = ["main", "tree"].map(|name| {
            let path = b.dir.path().join(name);
            fs::create_dir_all(&path).unwrap();
            path.canonicalize().unwrap()
        });
        let log = Vec::new();
        World { b, places, log }
    }

    fn crew(&self, name: &str) -> i64 {
        let new = NewCrew {
            name: name.into(),
            family: "one".into(),
            portrait: None,
            strengths: String::new(),
            account_label: None,
            teams: Vec::new(),
        };
        self.b.store.add_crew(&owner_ctx(), new).unwrap().0
    }

    fn spot(&self, program: &Program, place: usize, names_the_run: bool) -> Spot {
        let folder = self.places[place].clone();
        Spot::look_up(&Place {
            program: program.name.into(),
            worktree: Some(folder.clone()),
            folder,
            session: names_the_run.then(|| program.run.clone()),
            program_run: None,
            settings: None,
        })
        .unwrap()
    }

    /// What a hook of the program says from a place.
    fn hook(&self, program: &Program, place: usize, report: Report) {
        let spot = self.spot(program, place, true);
        // A start can be refused. Then the program goes on all the same.
        let _ = self
            .b
            .store
            .report(&ctx(program.crew, None), program.name, &spot, report);
    }

    /// What the server does with a command from a place: it finds the session that the
    /// command counts for, and notes that somebody was there. Gives back that session.
    fn command(&self, program: &Program, place: usize) -> Option<String> {
        let spot = self.spot(program, place, names_its_run(program.name));
        let session = self.b.store.session_for(program.crew, &spot).ok()?;
        match &session {
            Some(session) => self.b.store.asked_from(session, &spot).unwrap(),
            None => self.b.store.asked_elsewhere(program.crew, &spot).unwrap(),
        }
        session
    }

    /// Claims an issue with a command, which begins a session if there is none.
    fn claims(&self, program: &Program, place: usize, id: &str) {
        let session = self.command(program, place).unwrap_or_else(|| {
            let spot = self.spot(program, place, names_its_run(program.name));
            let on = SignOn {
                program: program.name.into(),
                folder: self.places[place].clone(),
                worktree: Some(self.places[place].clone()),
                external_id: names_its_run(program.name).then(|| program.run.clone()),
                hooked: false,
                wrapped: false,
                take_over: false,
            };
            let started = self.b.store.start_session_at(program.crew, on, &spot);
            started.unwrap()
        });
        let asks = ctx(program.crew, Some(session));
        self.b.store.claim(&asks, id, false, &[]).unwrap();
    }

    /// A file changes in a place, and the watch passes that on.
    fn file_changes(&self, place: usize) {
        let to_watch = self.b.store.worktrees_to_watch().unwrap();
        self.b.store.note_watched(&to_watch).unwrap();
        self.b.store.note_change_in(&self.places[place]).unwrap();
    }

    fn held(&self, id: &str) -> bool {
        self.b.store.view_issue(id).unwrap().claim.is_some()
    }

    /// Five minutes pass. No part of them is long enough to pass for a sleep.
    fn step(&self) {
        for minutes in [2, 2, 1] {
            self.b.clock.advance(minutes * MINUTE);
            self.b.store.tick().unwrap();
        }
    }
}

fn ctx(crew: i64, session: Option<String>) -> Ctx {
    Ctx {
        actor: Actor::Crew(crew),
        session,
        request_id: None,
    }
}

/// One course. Panics with all that happened in it if one of the two rules is broken.
fn course(seed: u64) {
    let mut dice = Dice::new(seed);
    let mut w = World::new();
    let (crew, next_door) = (w.crew("agent-a"), w.crew("agent-b"));
    let (id, theirs) = (w.b.issue("One"), w.b.issue("Next door"));
    let program = |name, run: &str, hooks| Program {
        crew,
        name,
        run: run.into(),
        hooks,
    };
    let mut agent = match seed % 4 {
        0 => program("claude", "run-0", true),
        1 => program("codex", "run-0", true),
        // Claude Code without its hooks, and a program that has none.
        2 => program("claude", "run-0", false),
        _ => program("other", "run-0", false),
    };
    let neighbour = (seed % 8 < 4).then(|| Program {
        crew: next_door,
        ..program("claude", "next-door", true)
    });
    w.log.push(format!(
        "{} with hooks: {}, a neighbour: {}",
        agent.name,
        agent.hooks,
        neighbour.is_some()
    ));

    // In one course of three nobody hears its start, as when the server was closed then.
    let start_is_heard = seed % 3 != 2;
    if agent.hooks && start_is_heard {
        w.hook(&agent, MAIN, Report::Started(Start::New));
    }
    w.log.push(format!("its start is heard: {start_is_heard}"));
    w.claims(&agent, MAIN, &id);
    if let Some(neighbour) = &neighbour {
        w.hook(neighbour, TREE, Report::Started(Start::New));
        w.claims(neighbour, TREE, &theirs);
    }
    // Where the agent is, when its next command is due, and who else is there under its
    // name.
    let (mut at, mut due) = (MAIN, 1 + dice.below(12));
    let (mut helper, mut window): (Option<(Program, usize)>, Option<Program>) = (None, None);
    // How many steps of one long command are left, and whether the helper from its end
    // has the agent's place.
    let (mut long, mut waits) = (0, false);
    let mut ended = 0;

    for step in 0..WORKS + AFTER {
        w.step();
        let works = step < WORKS;
        let mut happened = Vec::new();
        if works && waits {
            // The helper says that it has ended. The agent's command is over with that,
            // and what its tools say next has to give it the place back.
            if let Some((program, place)) = helper.take() {
                w.hook(&program, place, Report::Ended);
            }
            waits = false;
            happened.push("the helper from its long command has ended".into());
        }
        if works && long > 0 {
            // Nothing is heard from it, and nothing else happens around it.
            long -= 1;
            w.file_changes(MAIN);
            happened.push("is in its long command, and changes a file".into());
            if long == 0 {
                let new = program("claude", &format!("helper-{step}"), true);
                w.hook(&new, MAIN, Report::Started(Start::New));
                helper = Some((new, MAIN));
                waits = true;
                // It types nothing for a while after, so only its hooks can show it.
                due = due.max(step + LONG);
                happened.push("ends it by starting a helper, which has its place".into());
            }
        } else if works {
            match dice.below(12) {
                0 => {
                    at = 1 - at;
                    // Most of the time it types something there soon.
                    due = due.min(step + dice.below(3));
                    happened.push(format!("goes to {}", ["main", "tree"][at]));
                }
                1 if agent.hooks && agent.name == "claude" => {
                    w.hook(&agent, at, Report::Cleared);
                    agent.run = format!("run-{step}");
                    w.hook(&agent, at, Report::Started(Start::Cleared));
                    happened.push("clears its conversation".into());
                }
                2 if helper.is_none() => {
                    let new = program("claude", &format!("helper-{step}"), true);
                    w.hook(&new, at, Report::Started(Start::New));
                    helper = Some((new, at));
                    happened.push("starts a helper".into());
                }
                3 if window.is_none() => {
                    let new = program("claude", "window", true);
                    w.hook(&new, MAIN, Report::Started(Start::New));
                    window = Some(new);
                    happened.push("a second window opens".into());
                }
                4 if agent.hooks && at == MAIN && helper.is_none() && step < LAST_LONG => {
                    long = LONG;
                    happened.push("begins one long command".into());
                }
                _ => {}
            }
            // The agent works: its tools say so, a file changes, or it types a command.
            if agent.hooks {
                w.hook(&agent, at, Report::Working);
            }
            if dice.one_in(2) {
                w.file_changes(at);
                happened.push("changes a file".into());
            }
            if step >= due {
                // Where that doesn't count, it is told to carry on where it claimed.
                let counts = w.command(&agent, at).or_else(|| w.command(&agent, MAIN));
                due = step + 8 + dice.below(13);
                happened.push(format!(
                    "types a command, which counts: {}",
                    counts.is_some()
                ));
            }
        } else if step == WORKS {
            ended = w.b.store.now();
            let with_a_word = agent.hooks && dice.one_in(2);
            if with_a_word {
                w.hook(&agent, at, Report::Ended);
            }
            happened.push(format!("stops, with a word: {with_a_word}"));
        }
        // Everybody else goes on, whether the agent is there or not. What a helper types
        // after its agent has stopped would be work on the issue, so it types nothing then.
        if let Some((program, place)) = &helper {
            w.hook(program, *place, Report::Working);
            if works && dice.one_in(3) {
                w.command(program, *place);
            }
            // The one from a long command ends with a word, in the next step.
            if !waits && dice.one_in(8) {
                // Stopped hard, it says nothing.
                if dice.one_in(2) {
                    w.hook(program, *place, Report::Ended);
                }
                helper = None;
                happened.push("the helper is gone".into());
            }
        }
        if let Some(window) = &window {
            w.hook(window, MAIN, Report::Working);
        }
        // The neighbour is in one long command, with nothing but its files to show it.
        if neighbour.is_some() {
            w.file_changes(TREE);
        }
        w.log.push(format!("{step}: {}", happened.join(", ")));

        let told = |rule: &str| format!("seed {seed}: {rule}\n{}", w.log.join("\n"));
        let free_after = if agent.hooks {
            FREE_AFTER_HOOKS
        } else {
            FREE_AFTER
        };
        let free_by_now = !works && w.b.store.now() - ended > free_after;
        if works {
            assert!(
                w.held(&id),
                "{}",
                told("the agent works and lost its issue")
            );
        } else if free_by_now {
            assert!(
                !w.held(&id),
                "{}",
                told("nobody works on the issue, and it is held")
            );
        }
        let neighbour_has_it = neighbour.is_none() || w.held(&theirs);
        assert!(neighbour_has_it, "{}", told("the neighbour lost its issue"));
    }

    // The first run can come back under the other name long after the work ended.
    if names_its_run(agent.name) {
        let store = &w.b.store;
        let allow = dice.one_in(2);
        let rule = Edit {
            what: What::Team("TST".into()),
            changes: vec![Change {
                field: Field::OwnChecks,
                from: json!(false),
                to: json!(allow),
            }],
        };
        store.edit(&owner_ctx(), &[rule]).unwrap();
        store.set_status(&owner_ctx(), &id, "needs_check").unwrap();
        let on = SignOn {
            program: agent.name.into(),
            folder: w.places[TREE].clone(),
            worktree: Some(w.places[TREE].clone()),
            external_id: Some("run-0".into()),
            hooked: false,
            wrapped: false,
            take_over: true,
        };
        let session = store.sign_on(&ctx(next_door, None), on).unwrap();
        let checker = ctx(next_door, Some(session));
        store.claim(&checker, &id, false, &[]).unwrap();
        let got = store.check(&checker, &id, true, "Seen.").unwrap();
        let expected = if allow {
            Outcome::Done
        } else {
            Outcome::NeedsCheck {
                own_checks: false,
                level: "owner".into(),
            }
        };
        assert_eq!(got, expected, "seed {seed}");
        let issue = store.view_issue(&id).unwrap();
        assert_eq!(
            issue.comments.last().unwrap().check_mark.as_deref(),
            Some("from the same run as the work")
        );
    }
}

/// Six courses for one kind of agent, half of them with a neighbour.
fn courses(kind: u64) {
    for round in 0..6 {
        course(kind + 4 * round);
    }
}

#[test]
fn the_two_rules_hold_for_claude_code_with_hooks() {
    courses(0);
}

#[test]
fn the_two_rules_hold_for_codex_with_hooks() {
    courses(1);
}

#[test]
fn the_two_rules_hold_for_claude_code_without_hooks() {
    courses(2);
}

#[test]
fn the_two_rules_hold_for_a_program_without_hooks() {
    courses(3);
}

// ---- Chats ----

/// Every word of every chat in a walk has this in it, and nothing else has.
const MARK: &str = "zyrkon";

/// What happens next in a walk through chats. A number picks a chat or an answer of those
/// that there are, whatever has become of it: as many times around as it takes.
#[derive(Debug, Clone)]
enum ChatStep {
    /// The owner begins a chat.
    Begin,
    /// Says something in one, with a file or without.
    Say(usize, bool),
    /// Asks again.
    Again(usize),
    /// The server takes the oldest message of a chat that waits, or tries one that doesn't.
    Take(usize),
    /// A piece for each of these answers, in one call.
    Words(Vec<usize>),
    /// So many milliseconds pass.
    Pass(i64),
    /// The server saves what waits, as it does half a second after a piece.
    Save,
    /// The housekeeping runs.
    Tick,
    /// An answer ends: whole, stopped by the owner, or with a fault.
    End(usize, u8),
    /// The server starts, and marks what was coming as stopped.
    Start,
    Trash(usize),
    PutBack(usize),
    /// Removed for good, if it is in the trash.
    Empty(usize),
}

fn chat_step() -> impl Strategy<Value = ChatStep> {
    let one = any::<usize>;
    prop_oneof![
        3 => Just(ChatStep::Begin),
        6 => (one(), any::<bool>()).prop_map(|(chat, file)| ChatStep::Say(chat, file)),
        3 => one().prop_map(ChatStep::Again),
        6 => one().prop_map(ChatStep::Take),
        12 => prop::collection::vec(one(), 1..4).prop_map(ChatStep::Words),
        6 => (0..700_i64).prop_map(ChatStep::Pass),
        3 => Just(ChatStep::Save),
        1 => Just(ChatStep::Tick),
        6 => (one(), 0..3_u8).prop_map(|(answer, how)| ChatStep::End(answer, how)),
        1 => Just(ChatStep::Start),
        2 => one().prop_map(ChatStep::Trash),
        2 => one().prop_map(ChatStep::PutBack),
        1 => one().prop_map(ChatStep::Empty),
    ]
}

/// One thing that was said, as it has to be kept.
#[derive(Debug, Clone, PartialEq)]
struct Line {
    id: i64,
    by: SaidBy,
    words: String,
    state: SaidState,
    files: Vec<String>,
}

#[derive(Debug, Default)]
struct OneChat {
    id: i64,
    said: Vec<Line>,
    trashed: bool,
    /// Removed for good.
    gone: bool,
}

/// The chats of a walk: the store, and beside it what has to be in it.
struct Chats {
    b: Bench,
    agent: Agent,
    issue: String,
    chats: Vec<OneChat>,
    /// Every answer that ever began.
    answers: Vec<i64>,
    /// The words that came and aren't saved yet, when words were saved last, and the answers
    /// that take nothing more: what the store keeps in memory.
    waiting: BTreeMap<i64, String>,
    saved_at: Option<i64>,
    closed: BTreeSet<i64>,
    /// Counts up, so that no two things that are said are the same.
    said: u32,
    /// Asks every table that has nothing to do with chats for the mark.
    outside: String,
}

impl Chats {
    fn new() -> Chats {
        let b = Bench::quick();
        let agent = b.agent("agent-a", "one");
        let issue = b.issue("Work that goes on beside the chats");
        let outside = b.store.read(|c| {
            let mut columns = c.prepare(
                "SELECT t.name, c.name FROM sqlite_schema t, pragma_table_info(t.name) c
                 WHERE t.type = 'table' AND t.name NOT LIKE 'chat%'
                     AND t.name NOT LIKE 'search_chats%' AND t.name NOT LIKE 'sqlite_%'
                     AND t.name NOT IN ('mac_models', 'tuning_usual')",
            )?;
            let counts = columns.query_map([], |r| {
                let (table, column): (String, String) = (r.get(0)?, r.get(1)?);
                Ok(format!(
                    "(SELECT count(*) FROM \"{table}\"
                      WHERE instr(CAST(\"{column}\" AS BLOB), CAST(?1 AS BLOB)) > 0)"
                ))
            })?;
            let counts = counts.collect::<Result<Vec<_>, _>>()?;
            assert!(counts.len() > 100, "{}", counts.len());
            Ok(format!("SELECT {}", counts.join(" + ")))
        });
        Chats {
            b,
            agent,
            issue,
            chats: Vec::new(),
            answers: Vec::new(),
            waiting: BTreeMap::new(),
            saved_at: None,
            closed: BTreeSet::new(),
            said: 0,
            outside: outside.unwrap(),
        }
    }

    fn now(&self) -> i64 {
        Clock::now(&*self.b.clock)
    }

    /// Something to say that nothing else says.
    fn words(&mut self, what: &str) -> String {
        self.said += 1;
        format!("{MARK}{} {what} ", self.said)
    }

    /// The line of an answer, if it is still coming.
    fn coming(&mut self, answer: i64) -> Option<&mut Line> {
        let kept = self.chats.iter_mut().filter(|chat| !chat.gone);
        let mut lines = kept.flat_map(|chat| chat.said.iter_mut());
        lines.find(|line| line.id == answer && line.state == SaidState::Coming)
    }

    /// What waits is saved now. Gives back the answers that took none of it.
    fn save(&mut self) -> Vec<i64> {
        self.saved_at = Some(self.now());
        let mut refused = Vec::new();
        for (answer, words) in std::mem::take(&mut self.waiting) {
            match self.coming(answer) {
                Some(line) => line.words.push_str(&words),
                None => refused.push(answer),
            }
        }
        self.closed.extend(&refused);
        refused
    }

    fn take(&mut self, step: &ChatStep) {
        let owner = owner_ctx();
        let pick = |number: &usize, of: usize| (of > 0).then(|| number % of);
        match step {
            ChatStep::Begin => {
                let new = NewChat {
                    place: ChatPlace::Account {
                        program: AiProgram::Codex,
                        account: None,
                    },
                    model: format!("{MARK}-model"),
                };
                let id = self.b.store.chat_new(&owner, &new).unwrap();
                self.chats.push(OneChat {
                    id,
                    ..OneChat::default()
                });
            }
            ChatStep::Say(chat, with_file) => {
                let Some(at) = pick(chat, self.chats.len()) else {
                    return;
                };
                let words = self.words("asks");
                let mut files = Vec::new();
                if *with_file {
                    let content = self.words("in a file");
                    let (sha, _) = self.b.store.save_blob(&owner, content.as_bytes()).unwrap();
                    let name = format!("{MARK}{}.txt", self.said);
                    files.push(NewChatFile { name, sha });
                }
                let chat = &mut self.chats[at];
                let said = self.b.store.chat_say(&owner, chat.id, &words, &files);
                if chat.trashed || chat.gone {
                    assert!(matches!(said, Err(CoreError::NotFound(_))), "{said:?}");
                    return;
                }
                chat.said.push(Line {
                    id: said.unwrap(),
                    by: SaidBy::Owner,
                    words,
                    state: SaidState::Waits,
                    files: files.into_iter().map(|file| file.name).collect(),
                });
            }
            ChatStep::Again(chat) => {
                let Some(at) = pick(chat, self.chats.len()) else {
                    return;
                };
                let chat = &mut self.chats[at];
                let began = self.b.store.chat_again(&owner, chat.id).unwrap();
                let over =
                    |line: &Line| !matches!(line.state, SaidState::Waits | SaidState::Coming);
                let asked = chat.said.iter().any(|line| line.by == SaidBy::Owner);
                let may = !chat.trashed && !chat.gone && asked && chat.said.iter().all(over);
                assert_eq!(began.is_some(), may, "chat {}", chat.id);
                if let Some(id) = began {
                    chat.said.push(Line {
                        id,
                        by: SaidBy::Model,
                        words: String::new(),
                        state: SaidState::Coming,
                        files: Vec::new(),
                    });
                    self.answers.push(id);
                }
            }
            ChatStep::Take(chat) => {
                let Some(at) = pick(chat, self.chats.len()) else {
                    return;
                };
                let chat = &mut self.chats[at];
                let waits = |line: &&mut Line| line.state == SaidState::Waits;
                let Some(message) = chat.said.iter_mut().find(waits) else {
                    // Nothing waits there, so nothing is taken, also not a second time.
                    for line in chat.said.iter().filter(|line| line.by == SaidBy::Owner) {
                        assert_eq!(self.b.store.chat_take(line.id).unwrap(), None);
                    }
                    return;
                };
                let took = self.b.store.chat_take(message.id).unwrap();
                if chat.trashed || chat.gone {
                    assert_eq!(took, None);
                    return;
                }
                message.state = SaidState::Whole;
                let id = took.expect("a message that waits is taken");
                chat.said.push(Line {
                    id,
                    by: SaidBy::Model,
                    words: String::new(),
                    state: SaidState::Coming,
                    files: Vec::new(),
                });
                self.answers.push(id);
            }
            ChatStep::Words(to) => {
                if self.answers.is_empty() {
                    return;
                }
                let mut pieces = Vec::new();
                let mut refused = BTreeSet::new();
                for answer in to {
                    let answer = self.answers[answer % self.answers.len()];
                    let words = self.words("answers");
                    if self.closed.contains(&answer) {
                        refused.insert(answer);
                    } else {
                        self.waiting.entry(answer).or_default().push_str(&words);
                    }
                    pieces.push((answer, words));
                }
                let now = self.now();
                if self.saved_at.is_none_or(|at| (now - at).abs() >= 500) {
                    refused.extend(self.save());
                }
                let told = self.b.store.chat_add(&pieces).unwrap();
                assert_eq!(told, refused.into_iter().collect::<Vec<_>>());
            }
            ChatStep::Pass(ms) => self.b.clock.advance(*ms),
            ChatStep::Save => {
                let refused = match self.waiting.is_empty() {
                    true => Vec::new(),
                    false => self.save(),
                };
                assert_eq!(self.b.store.chat_save().unwrap(), refused);
            }
            ChatStep::Tick => {
                self.save();
                self.b.store.tick().unwrap();
            }
            ChatStep::End(answer, how) => {
                let Some(at) = pick(answer, self.answers.len()) else {
                    return;
                };
                let answer = self.answers[at];
                let why = self.words("is why it failed");
                let state = match how {
                    0 => SaidState::Whole,
                    1 => SaidState::Stopped,
                    _ => SaidState::Failed(why.trim().to_owned()),
                };
                let ends = self.coming(answer).is_some();
                if ends {
                    // What still waited of all answers is saved with the end of this one.
                    self.save();
                    self.coming(answer).unwrap().state = state.clone();
                    self.closed.remove(&answer);
                }
                assert_eq!(self.b.store.chat_said(answer, state).unwrap(), ends);
            }
            ChatStep::Start => {
                let kept = self.chats.iter_mut().filter(|chat| !chat.gone);
                let lines = kept.flat_map(|chat| chat.said.iter_mut());
                let mut stopped = 0;
                for line in lines.filter(|line| line.state == SaidState::Coming) {
                    line.state = SaidState::Stopped;
                    stopped += 1;
                }
                assert_eq!(self.b.store.chats_were_cut_off().unwrap(), stopped);
            }
            ChatStep::Trash(chat) | ChatStep::PutBack(chat) | ChatStep::Empty(chat) => {
                let Some(at) = pick(chat, self.chats.len()) else {
                    return;
                };
                let chat = &mut self.chats[at];
                match step {
                    _ if chat.gone => {}
                    ChatStep::Trash(_) if !chat.trashed => {
                        trash(&self.b, TrashKind::Chat, chat.id);
                        chat.trashed = true;
                    }
                    ChatStep::PutBack(_) if chat.trashed => {
                        put_back(&self.b, TrashKind::Chat, chat.id);
                        chat.trashed = false;
                    }
                    ChatStep::Empty(_) if chat.trashed => {
                        empty(&self.b, &[(TrashKind::Chat, &chat.id)]);
                        chat.gone = true;
                        chat.said.clear();
                    }
                    _ => {}
                }
            }
        }
    }

    /// One number that the database gives.
    fn count(&self, sql: &str, with: &str) -> i64 {
        let read = self
            .b
            .store
            .read(|c| Ok(c.query_row(sql, [with], |r| r.get(0))?));
        read.unwrap()
    }

    /// Holds that everything that was said is there once, as it was said, and nowhere else.
    fn check(&self, after: &ChatStep) {
        let store = &self.b.store;
        for chat in &self.chats {
            let rows = "SELECT count(*) FROM chat_said WHERE chat_id = CAST(?1 AS INTEGER)";
            let rows = self.count(rows, &chat.id.to_string());
            assert_eq!(
                rows as usize,
                chat.said.len(),
                "chat {} after {after:?}",
                chat.id
            );
            if chat.trashed || chat.gone {
                let page = store.chat(chat.id, None);
                assert!(matches!(page, Err(CoreError::NotFound(_))), "{page:?}");
                continue;
            }
            let page = store.chat(chat.id, None).unwrap();
            assert!(!page.more);
            let there = page.said.into_iter().map(|one| Line {
                id: one.id,
                by: one.by,
                words: one.words,
                state: one.state,
                files: one.files.into_iter().map(|file| file.name).collect(),
            });
            let there: Vec<Line> = there.collect();
            assert_eq!(there, chat.said, "chat {} after {after:?}", chat.id);
            // It is called by something as soon as something was said in it.
            assert_eq!(page.chat.name.is_empty(), chat.said.is_empty());
            // And every answer is to a message of the same chat that was sent.
            let astray = "SELECT count(*) FROM chat_said a WHERE a.chat_id = CAST(?1 AS INTEGER)
                          AND a.said_by = 'model' AND NOT EXISTS(
                              SELECT 1 FROM chat_said m WHERE m.id = a.answers
                                  AND m.chat_id = a.chat_id AND m.said_by = 'owner'
                                  AND m.state = 'whole' AND m.id < a.id)";
            assert_eq!(
                self.count(astray, &chat.id.to_string()),
                0,
                "after {after:?}"
            );
        }
        // The list has those that aren't in the trash, whichever was used last first.
        let listed = store.chats(&ChatFind::default()).unwrap();
        let mut ids: Vec<i64> = listed.chats.iter().map(|chat| chat.id).collect();
        let used: Vec<i64> = listed.chats.iter().map(|chat| chat.used_at).collect();
        assert!(used.is_sorted_by(|a, b| a >= b), "{used:?}");
        ids.sort_unstable();
        let kept = |chat: &&OneChat| !chat.trashed && !chat.gone;
        let open: Vec<i64> = self.chats.iter().filter(kept).map(|chat| chat.id).collect();
        assert_eq!(ids, open, "after {after:?}");
        let in_trash = self.chats.iter().filter(|chat| chat.trashed && !chat.gone);
        assert_eq!(listed.in_trash as usize, in_trash.count());
        // A chat is found by what was said in it, unless it is gone.
        for chat in &self.chats {
            let Some(first) = chat.said.first() else {
                continue;
            };
            let find = ChatFind {
                words: first.words.split(' ').next().unwrap().to_owned(),
                limit: 0,
            };
            let found = store.chats(&find).unwrap();
            let ids: Vec<i64> = found.chats.iter().map(|chat| chat.id).collect();
            let wanted = match chat.trashed {
                true => (Vec::new(), 1),
                false => (vec![chat.id], 0),
            };
            assert_eq!((ids, found.in_trash), wanted, "after {after:?}");
        }
        // Nothing of any chat is in the history, in what was answered to a request, in what
        // agents search, or in any other table that isn't of the chats.
        assert_eq!(self.count(&self.outside, MARK), 0, "after {after:?}");
        assert!(store.search(MARK, 0).unwrap().is_empty());
        let prefix = "SELECT count(*) FROM search WHERE search MATCH ?1 || '*'";
        assert_eq!(self.count(prefix, MARK), 0);
        let brief = format!("{:?}", store.brief(&self.agent.ctx(), &self.issue, None));
        assert!(!brief.contains(MARK), "{brief}");
        let history = format!("{:?}", store.history(None, None, 1000).unwrap());
        assert!(!history.contains(MARK), "{history}");
    }
}

/// A few walks, or as many as proptest's own variable says.
fn walks(usual: u32) -> ProptestConfig {
    let mut config = ProptestConfig {
        // What fails is printed. No file is kept.
        failure_persistence: None,
        ..ProptestConfig::default()
    };
    if std::env::var_os("PROPTEST_CASES").is_none() {
        config.cases = usual;
    }
    // Each try is a whole walk, and that is what takes time.
    if std::env::var_os("PROPTEST_MAX_SHRINK_ITERS").is_none() {
        config.max_shrink_iters = 300;
    }
    config
}

proptest! {
    #![proptest_config(walks(12))]

    /// Whatever the owner and the server do to chats, and in whatever order: nothing that was
    /// said is there twice or lost, no message is sent twice, and nothing of a chat is where
    /// an agent reads.
    #[test]
    fn nothing_said_in_a_chat_is_lost_or_twice_or_read_by_an_agent(
        steps in prop::collection::vec(chat_step(), 1..60),
    ) {
        let mut chats = Chats::new();
        // Two chats with an answer under way, so that every walk has something to go on with.
        let begins = [
            ChatStep::Begin,
            ChatStep::Say(0, false),
            ChatStep::Take(0),
            ChatStep::Begin,
            ChatStep::Say(1, true),
            ChatStep::Take(1),
        ];
        for step in begins.iter().chain(&steps) {
            chats.take(step);
            chats.check(step);
        }
        prop_assert!(chats.answers.len() >= 2);
        // At the end everything that came is saved, and every answer has all of its pieces.
        chats.take(&ChatStep::Save);
        chats.check(&ChatStep::Save);
        prop_assert!(chats.waiting.is_empty());
    }
}
