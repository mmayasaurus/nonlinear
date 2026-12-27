//! 200 agents want the same issue at once. One gets it, and the other 199 are told who.
//!
//! Each round is run in two ways. In the first, 200 programs stand ready and are let go by one
//! and the same thing, and each finds the server by itself. The computer can still only start
//! some of them at a time. So in the second they all run already, and each has asked for the
//! issue, before the server gets to see the first of these requests.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::print_stdout)]

mod common;

use std::collections::BTreeMap;
use std::fs;
use std::io::{self, Read};
use std::process::Child;
use std::sync::{Arc, Condvar, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use rustix::process::{Resource, Rlimit, getrlimit, setrlimit};
use serde_json::json;

use common::between::{Answer, Asked, Between, Watch, sends_everybody_to};
use common::running::{Place, Running};
use common::{Agent, Look, NON, for_each};

const AGENTS: usize = 200;

/// Says that it is ready, waits until the other end of its standard input is closed, and
/// becomes the program that it was given. What that says goes into two files.
const READY_THEN: &str = r#"echo; read -r go; exec "$@" >"$0.out" 2>"$0.err""#;

/// Holds the claims of a round back until all of them are there, and notes when each was handed
/// on and answered.
#[derive(Default)]
struct Together {
    seen: Mutex<Vec<Seen>>,
    all_here: Condvar,
}

struct Seen {
    id: String,
    handed_on: Option<Instant>,
    answered: Option<Instant>,
}

impl Watch for Together {
    fn asked(&self, asked: &Asked) {
        if asked.op() != Some("claim") {
            return;
        }
        let id = asked.id().unwrap();
        let mut seen = self.seen.lock().unwrap();
        // One whose connection broke comes again. It counts once, and finds all the others there.
        if !seen.iter().any(|one| one.id == id) {
            seen.push(Seen {
                id: id.into(),
                handed_on: None,
                answered: None,
            });
            self.all_here.notify_all();
        }
        let here = self.all_here.wait_while(seen, |seen| seen.len() < AGENTS);
        let mut seen = here.unwrap();
        let one = seen.iter_mut().find(|one| one.id == id).unwrap();
        one.handed_on.get_or_insert_with(Instant::now);
    }

    fn answered(&self, asked: &Asked, _: &Answer) -> bool {
        let mut seen = self.seen.lock().unwrap();
        if let Some(one) = seen.iter_mut().find(|one| Some(&*one.id) == asked.id()) {
            one.answered = Some(Instant::now());
        }
        true
    }
}

impl Together {
    /// How many claims waited for the server at one moment, at the most: handed on, and not
    /// answered yet. It takes in 100 connections at a time, and the others wait at its door.
    /// Then how long it took from the first that was handed on until the last was answered.
    /// After that this is ready for another round.
    fn most_at_once(&self) -> (usize, Duration) {
        let seen = std::mem::take(&mut *self.seen.lock().unwrap());
        assert_eq!(seen.len(), AGENTS);
        let waits = |now: Instant, one: &&Seen| {
            one.handed_on.unwrap() <= now && now < one.answered.unwrap()
        };
        let at = |now| seen.iter().filter(|one| waits(now, one)).count();
        let moments = seen.iter().map(|one| at(one.handed_on.unwrap()));
        let most = moments.max().unwrap();
        let first = seen.iter().map(|one| one.handed_on).min().unwrap();
        let last = seen.iter().map(|one| one.answered).max().unwrap();
        (most, last.unwrap() - first.unwrap())
    }
}

/// How a round went.
struct Ran {
    codes: Vec<Option<i32>>,
    /// From the moment that all were let go until the first of them had ended.
    first: Duration,
    /// And until the last.
    last: Duration,
}

struct Race {
    server: Running,
    place: Place,
    agents: Vec<Agent>,
    /// Which issue went to whom.
    won: BTreeMap<String, String>,
}

impl Race {
    /// A server with 200 agents on shift.
    fn new() -> Race {
        let place = Place::new();
        let server = Running::start(&place.top);
        assert_eq!(server.add_team("TST").0, 200);
        let agents: Vec<_> = (1..=AGENTS)
            .map(|n| Agent::new(&server, &place, &format!("agent-{n:03}")))
            .collect();
        for_each(&agents, |agent| drop(agent.ok(&["sign-on"])));
        Race {
            server,
            place,
            agents,
            won: BTreeMap::new(),
        }
    }

    fn issue(&self) -> String {
        let issue = json!({ "title": "One of them gets it" });
        let (status, answer) = self
            .server
            .ask(json!({ "create": { "issue": issue, "anyway": true } }));
        assert_eq!(status, 200, "{answer}");
        answer["ok"].as_str().unwrap().into()
    }

    /// Starts a claim for each of them, and lets all go once every one has said that it is
    /// ready.
    fn runs(&self, id: &str) -> Ran {
        let (mut ready, says) = io::pipe().unwrap();
        let (go, hold) = io::pipe().unwrap();
        let start = |agent: &Agent| {
            let said = agent.folder.join("said");
            let words = ["-c", READY_THEN, said.to_str().unwrap(), NON, "claim", id];
            let mut shell = agent.command_of("/bin/sh", &words);
            shell.stdin(go.try_clone().unwrap());
            shell.stdout(says.try_clone().unwrap());
            shell.spawn().unwrap()
        };
        let programs: Vec<_> = self.agents.iter().map(start).collect();
        ready.read_exact(&mut [0; AGENTS]).unwrap();
        thread::scope(|scope| {
            let ends = |mut program: Child| {
                scope.spawn(move || {
                    let code = program.wait().unwrap().code();
                    (code, Instant::now())
                })
            };
            let all: Vec<_> = programs.into_iter().map(ends).collect();
            let since = Instant::now();
            drop(hold);
            let all = all.into_iter().map(|one| one.join().unwrap());
            let (codes, ended): (Vec<_>, Vec<_>) = all.unzip();
            Ran {
                codes,
                first: *ended.iter().min().unwrap() - since,
                last: *ended.iter().max().unwrap() - since,
            }
        })
    }

    /// One of them has the issue, and everybody else was told who that is.
    fn one_has(&mut self, id: &str, ran: &Ran) {
        let mut winners = Vec::new();
        let mut others = Vec::new();
        let mut never_there = Vec::new();
        for (agent, code) in self.agents.iter().zip(&ran.codes) {
            let said = |end| fs::read_to_string(agent.folder.join(format!("said.{end}"))).unwrap();
            let (out, err) = (said("out"), said("err"));
            match code {
                Some(0) => {
                    assert!(out.starts_with(&format!("{id} is yours. ")), "{out}{err}");
                    winners.push(agent);
                }
                Some(2) => others.push(err),
                code => never_there.push(format!("exit code {code:?}: {out}{err}")),
            }
        }
        // Whoever didn't reach the server hasn't lost against anybody.
        assert!(
            never_there.is_empty(),
            "{} of {AGENTS} took no part in the race for {id}: {never_there:#?}",
            never_there.len(),
        );
        assert_eq!(winners.len(), 1, "so many have {id}");
        assert_eq!(others.len(), AGENTS - 1);
        let winner = winners[0].name.as_deref().unwrap();
        for said in others {
            let who = format!("\"{winner}\" has {id}, claimed ");
            assert!(said.starts_with(&who), "{winner} has it: {said}");
        }
        self.won.insert(id.into(), winner.into());
        // So that everybody begins the next round with nothing.
        winners[0].ok(&["unclaim", id]);
    }

    /// The history knows of one claim for each issue, by the one who was told so, and there is
    /// no other.
    fn ends_in_the_history(self) {
        self.server.stops();
        let look = Look::at(&self.place.data);
        look.is_sound();
        let expected: Vec<_> = self
            .won
            .iter()
            .map(|(id, winner)| format!("{id} {winner}"))
            .collect();
        let claims = "FROM claims JOIN issues ON issues.id = claims.issue_id
                      JOIN crew ON crew.id = claims.crew_id ORDER BY number + 0";
        let mut in_the_table = look.texts(&format!(
            "SELECT 'TST-' || number || ' ' || crew.name {claims}"
        ));
        in_the_table.sort();
        assert_eq!(in_the_table, expected);
        let mut told = look.texts(
            "SELECT 'TST-' || number || ' ' || crew.name FROM events
             JOIN issues ON issues.id = events.issue_id
             JOIN crew ON events.actor = 'crew:' || crew.id
             WHERE events.kind = 'claim.start'",
        );
        told.sort();
        assert_eq!(told, expected);
    }
}

/// A Mac lets a program have 256 files open. With a connection for each agent on both sides the
/// test needs more. The server is started before this, and gets what it always gets.
fn may_open_more_files() {
    let limit = getrlimit(Resource::Nofile);
    let enough = 4 * AGENTS as u64;
    if limit.current.is_some_and(|now| now < enough) {
        let more = Rlimit {
            current: Some(enough),
            ..limit
        };
        setrlimit(Resource::Nofile, more).unwrap();
    }
}

fn rounds(count: usize) {
    let mut race = Race::new();
    may_open_more_files();
    let together = Arc::new(Together::default());
    let between = Between::new(Arc::clone(&together));
    for round in 1..=count {
        let id = race.issue();
        let ran = race.runs(&id);
        race.one_has(&id, &ran);
        let Ran { first, last, .. } = ran;
        println!(
            "round {round}: let go together, the first had ended after {first:?}, the last after {last:?}"
        );

        let id = race.issue();
        between.stands_before(&race.place, race.server.port);
        let ran = race.runs(&id);
        sends_everybody_to(&race.place, race.server.port);
        race.one_has(&id, &ran);
        let (most, took) = together.most_at_once();
        // If they came one by one after all, this was no race.
        assert!(
            most > AGENTS / 2,
            "only {most} waited for the server at once"
        );
        println!(
            "round {round}: all had asked before the first was heard, {most} of them waited for the server at once, which took {took:?} for all"
        );
    }
    race.ends_in_the_history();
}

#[test]
fn of_200_who_claim_an_issue_at_once_one_gets_it() {
    rounds(3);
}

#[test]
#[ignore = "takes minutes, see AGENTS.md"]
fn of_200_who_claim_an_issue_at_once_one_gets_it_50_times() {
    rounds(50);
}
