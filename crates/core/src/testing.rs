//! A test bench: a real database in a temporary folder, with a clock the test
//! controls.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs;
use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::{AtomicI64, Ordering};

use nonlinear_wire::Place;
use tempfile::TempDir;
use uuid::Uuid;

use crate::{Actor, Clock, CoreError, Ctx, Home, Ms, NewCrew, NewIssue, SignOn, Spot, Store};

/// A clock that moves only when told to.
pub struct TestClock(AtomicI64);

impl TestClock {
    pub fn new() -> TestClock {
        TestClock(AtomicI64::new(1_700_000_000_000))
    }

    /// Moves the time on, or back if negative.
    pub fn advance(&self, ms: Ms) {
        self.0.fetch_add(ms, Ordering::SeqCst);
    }
}

impl Default for TestClock {
    fn default() -> Self {
        TestClock::new()
    }
}

impl Clock for TestClock {
    fn now(&self) -> Ms {
        self.0.load(Ordering::SeqCst)
    }
}

pub struct Bench {
    // Declared in this order so the store closes before its folder is removed.
    pub store: Store,
    pub clock: Arc<TestClock>,
    pub dir: TempDir,
}

impl Bench {
    /// A bench with one team, whose prefix is `TST`.
    pub fn new() -> Bench {
        let bench = Bench::empty();
        bench
            .store
            .add_team(&owner_ctx(), "TST", "Test")
            .expect("a team");
        bench
    }

    /// A bench with nothing in it.
    pub fn empty() -> Bench {
        let dir = TempDir::new().expect("a temporary folder");
        let clock = Arc::new(TestClock::new());
        let home = Home::open(dir.path()).expect("the folder opens");
        let store = Store::open(home, clock.clone()).expect("the store opens");
        store.start_worked().expect("the start works");
        Bench { store, clock, dir }
    }

    /// A feature in team `TST`, created by the owner. Gives back its ID. Tests
    /// reuse titles, so it is filed even if it looks like a duplicate.
    pub fn issue(&self, title: &str) -> String {
        let new = NewIssue {
            team: Some("TST".into()),
            title: title.into(),
            description: String::new(),
            kind: Some("feature".into()),
            area: None,
            priority: 0,
            project: None,
            parent: None,
            labels: Vec::new(),
            done_means: Vec::new(),
            touches: Vec::new(),
            outside: false,
        };
        self.store
            .create_issue(&owner_ctx(), new, true)
            .expect("an issue")
    }

    /// Time passes in 30-second steps, with the housekeeping running.
    pub fn pass(&self, ms: Ms) {
        let mut left = ms;
        while left > 0 {
            let step = left.min(30_000);
            self.clock.advance(step);
            self.store.tick().expect("tick");
            left -= step;
        }
    }

    /// A crew member, added and signed on in a folder of its own, with hooks.
    pub fn agent(&self, name: &str, family: &str) -> Agent {
        let new = NewCrew {
            name: name.into(),
            family: family.into(),
            portrait: None,
            strengths: String::new(),
            account_label: None,
            teams: Vec::new(),
        };
        let (id, key) = self.store.add_crew(&owner_ctx(), new).expect("crew added");
        // Named by id: a crew member's name needn't work as a folder's.
        let folder = self.dir.path().join(format!("crew-{id}"));
        fs::create_dir_all(&folder).expect("a folder to work in");
        let session = self
            .store
            .sign_on(&request(Actor::Crew(id), None), hooked_in(folder))
            .expect("signed on");
        Agent { id, key, session }
    }

    /// The same crew member signed off, and then in a session that started by
    /// itself.
    pub fn unseen(&self, agent: &Agent) -> Agent {
        self.store.sign_off(&agent.ctx()).expect("signed off");
        let folder = self.dir.path().join(format!("crew-{}", agent.id));
        let session = self
            .store
            .start_session(agent.id, hooked_in(folder))
            .expect("a session");
        Agent {
            session,
            ..agent.clone()
        }
    }

    /// One jump with no ticks: the computer slept.
    pub fn sleep(&self, ms: Ms) {
        self.clock.advance(ms);
    }
}

/// The server looks a folder up on its own first, where nobody waits for it. In
/// most tests the two are one step.
impl Store {
    pub fn sign_on(&self, ctx: &Ctx, on: SignOn) -> Result<String, CoreError> {
        self.sign_on_at(ctx, &on, &spot(&on)?)
    }

    pub fn start_session(&self, crew: i64, on: SignOn) -> Result<String, CoreError> {
        let spot = spot(&on)?;
        self.start_session_at(crew, on, &spot)
    }
}

fn spot(on: &SignOn) -> Result<Spot, CoreError> {
    Spot::look_up(&Place {
        program: on.program.clone(),
        folder: on.folder.clone(),
        worktree: on.worktree.clone(),
        session: on.external_id.clone(),
        program_run: None,
    })
}

impl Default for Bench {
    fn default() -> Self {
        Bench::new()
    }
}

fn hooked_in(folder: PathBuf) -> SignOn {
    SignOn {
        program: "test".into(),
        folder,
        worktree: None,
        external_id: None,
        hooked: true,
        wrapped: false,
        take_over: false,
    }
}

/// A crew member on shift.
#[derive(Clone)]
pub struct Agent {
    pub id: i64,
    pub key: String,
    pub session: String,
}

impl Agent {
    /// This agent asking from its session, with a request id of its own.
    pub fn ctx(&self) -> Ctx {
        request(Actor::Crew(self.id), Some(self.session.clone()))
    }
}

/// The owner, with a request id of its own.
pub fn owner_ctx() -> Ctx {
    request(Actor::Owner, None)
}

fn request(actor: Actor, session: Option<String>) -> Ctx {
    Ctx {
        actor,
        session,
        request_id: Some(Uuid::new_v4()),
    }
}

/// Holds that a message about a path has it once, on a line that nothing else is
/// on. A name can hold whole sentences, and none may pass for one of Nonlinear's.
pub fn stands_alone(message: &str, path: &str) {
    let on_its_own = format!("> {path}");
    let lines = message.lines().filter(|line| *line == on_its_own);
    assert_eq!(lines.count(), 1, "{message}");
    assert_eq!(message.matches(path).count(), 1, "{message}");
    assert!(!message.starts_with('>'), "{message}");
}
