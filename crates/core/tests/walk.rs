//! Random courses of events around one issue. All the rules about sessions serve two:
//!
//! 1. Whoever works keeps the claim.
//! 2. What nobody works on ends by itself.
//!
//! An agent claims an issue and works on it for four hours, in ordinary ways. Around it
//! things happen that have cost an agent its issue before, or have kept one that nobody
//! worked on: it goes to another worktree, clears its conversation, starts a helper,
//! somebody opens a second window under its name, and another agent works next door. Then
//! it stops, with a word or without, and everybody else goes on. The first rule is looked
//! at after every step, the second after the end.
//!
//! What a course leaves out, because Nonlinear can't tell it from work, or from none:
//! - An agent with hooks is heard from every five minutes. One without types a command at
//!   least every 100 minutes, where it counts: where it is if its commands name its run,
//!   and otherwise where it claimed, as it is told to.
//! - Helpers and the second window are Claude Code, whose commands name their run. A
//!   helper of another program can't be told from the agent that started it.
//! - After the end nobody changes a file where the agent was, and nobody types a command
//!   under its name. Either could be work on its issue.
//! - The computer never sleeps, and files are watched all the time.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs;
use std::path::PathBuf;

use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{Actor, Ctx, NewCrew, Report, SignOn, Spot, Start};
use nonlinear_wire::{Place, names_its_run};

const MINUTE: i64 = 60_000;
/// How many steps of five minutes the agent works, and how many the others go on after.
const WORKS: u64 = 48;
const AFTER: u64 = 27;
/// After the last work on an issue nobody may have it for longer than this: the longer
/// limit, and one step.
const FREE_AFTER: i64 = 125 * MINUTE;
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

    if agent.hooks {
        w.hook(&agent, MAIN, Report::Started(Start::New));
    }
    w.claims(&agent, MAIN, &id);
    if let Some(neighbour) = &neighbour {
        w.hook(neighbour, TREE, Report::Started(Start::New));
        w.claims(neighbour, TREE, &theirs);
    }
    // Where the agent is, when its next command is due, and who else is there under its
    // name.
    let (mut at, mut due) = (MAIN, 1 + dice.below(12));
    let (mut helper, mut window): (Option<(Program, usize)>, Option<Program>) = (None, None);
    let mut ended = 0;

    for step in 0..WORKS + AFTER {
        w.step();
        let works = step < WORKS;
        let mut happened = Vec::new();
        if works {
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
            if dice.one_in(8) {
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
        let free_by_now = !works && w.b.store.now() - ended > FREE_AFTER;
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
