//! Files that change where an agent works, seen by a real server: real git worktrees,
//! real files, and the system's own word about them. macOS only gives that to a program
//! outside of a sandbox, so these tests need to run outside of one too.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpStream;
use std::os::unix::fs::symlink;
use std::path::{Path, PathBuf};
use std::process::{Child, Command};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, mpsc};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use common::{Lines, one, wait_for_the_last_hold};
use nonlinear_core::testing::{TestClock, built, owner_ctx, stand_in};
use nonlinear_core::{
    Actor, Clock, CoreError, Ctx, Found, Home, Ms, NewCrew, QUIET, QUIET_UNSEEN, Report, SignOn,
    Spot, Start, Store, SystemClock,
};
use nonlinear_server::{Log, Settings, StandIn, Watches, Watching, Window, listen, serve_until};
use nonlinear_wire::{CopyKind, SERVER_FILE};
use rusqlite::{Connection, OpenFlags};
use serde_json::{Value, json};
use tempfile::TempDir;
use tokio::sync::oneshot;
use uuid::Uuid;

/// Long enough for any computer, and never waited for when all is well.
const LONG: Duration = Duration::from_secs(60);
const MINUTE: Ms = 60_000;
/// Enough for many rounds, where a test needs to see that there are none.
const A_WHILE: Duration = Duration::from_millis(500);

/// Waits until something is so.
fn until(what: &str, mut so: impl FnMut() -> bool) {
    let since = Instant::now();
    // macOS can take a while to start a watch or report a save. Git still
    // gets its own minute to answer.
    while !so() {
        assert!(since.elapsed() < 2 * LONG, "waited too long for: {what}");
        thread::sleep(Duration::from_millis(5));
    }
}

/// A clock that moves when it is told to, and knows how often somebody looked at it.
/// Every round of the watching does.
#[derive(Default)]
struct Counting {
    clock: TestClock,
    looks: AtomicUsize,
}

impl Clock for Counting {
    fn now(&self) -> Ms {
        self.looks.fetch_add(1, Ordering::SeqCst);
        self.clock.now()
    }
}

impl Counting {
    /// For a data folder that the real program was at work in.
    fn as_now() -> Arc<Counting> {
        let clock = Arc::<Counting>::default();
        clock.clock.advance(SystemClock.now() - clock.clock.now());
        clock
    }
}

/// Where everything of a test is. The server gets a git that writes down what it is
/// asked, and that knows nothing of how git is set up on this computer.
struct Place {
    top: PathBuf,
    // Last, so that everything else lets go of it first.
    dir: TempDir,
}

impl Place {
    fn new() -> Place {
        let dir = TempDir::new().unwrap();
        let top = dir.path().canonicalize().unwrap();
        for folder in ["home", "work", "asked"] {
            fs::create_dir(top.join(folder)).unwrap();
        }
        let place = Place { top, dir };
        place.writes_down_what_git_is_asked();
        place
    }

    /// The data folder and all the rest are inside this worktree.
    fn in_a_worktree() -> (Place, PathBuf) {
        let mut place = Place::new();
        let tree = place.worktree("one");
        let around = place.top.clone();
        place.top = tree.clone();
        for name in ["home", "asked", "git"] {
            fs::rename(around.join(name), tree.join(name)).unwrap();
        }
        place.writes_down_what_git_is_asked();
        fs::write(tree.join(".gitignore"), "/asked/\n*.log\n").unwrap();
        (place, tree)
    }

    fn writes_down_what_git_is_asked(&self) {
        let find = Command::new("/bin/sh")
            .args(["-c", "command -v git"])
            .output();
        let git = String::from_utf8(find.unwrap().stdout).unwrap();
        let line = format!(
            "by=index\ncase \"$*\" in *--no-index*) by=rules;; esac\n\
             tee \"$ASKED/$by-$$\" | '{}' \"$@\"\n",
            git.trim()
        );
        self.script("git", &line);
    }

    /// A program that is a few lines for the shell.
    fn script(&self, name: &str, lines: &str) -> PathBuf {
        let path = self.top.join(name);
        let (home, asked) = (self.top.join("home"), self.top.join("asked"));
        let start = format!(
            "export HOME='{}' ASKED='{}'\n",
            home.display(),
            asked.display()
        );
        stand_in(&path, &format!("{start}{lines}"));
        path
    }

    /// A git worktree with one file in it, and rules about what doesn't count.
    fn worktree(&self, name: &str) -> PathBuf {
        let tree = self.top.join("work").join(name);
        fs::create_dir_all(tree.join("src")).unwrap();
        fs::write(tree.join("src/main.rs"), "one").unwrap();
        fs::write(tree.join(".gitignore"), "/target/\n*.log\n").unwrap();
        git(&tree, &["init", "-q"]);
        git(&tree, &["add", "."]);
        git(&tree, &["commit", "-q", "-m", "one"]);
        tree
    }

    /// Puts a file into a worktree in one step. The system may tell of a save in two
    /// parts, and the second one could be a sign of its own.
    fn puts(&self, file: &Path) {
        let new = self.top.join("new");
        fs::write(&new, "").unwrap();
        fs::rename(new, file).unwrap();
    }

    /// The names that git was asked about, in all questions together.
    fn asked(&self) -> Vec<String> {
        let mut names = Vec::new();
        for question in fs::read_dir(self.top.join("asked")).unwrap() {
            let bytes = fs::read(question.unwrap().path()).unwrap_or_default();
            let of_it = bytes.split(|byte| *byte == 0);
            names.extend(of_it.map(|name| String::from_utf8_lossy(name).into_owned()));
        }
        names
    }

    fn questions(&self) -> usize {
        fs::read_dir(self.top.join("asked")).unwrap().count()
    }
}

/// Git as a test uses it, whatever is set up for it on this computer.
fn git(tree: &Path, args: &[&str]) {
    let mut command = Command::new("git");
    command.arg("-C").arg(tree).args(args);
    for (name, value) in [
        ("GIT_CONFIG_GLOBAL", "/dev/null"),
        ("GIT_CONFIG_SYSTEM", "/dev/null"),
        ("GIT_AUTHOR_NAME", "agent-a"),
        ("GIT_AUTHOR_EMAIL", "agent-a@example.com"),
        ("GIT_COMMITTER_NAME", "agent-a"),
        ("GIT_COMMITTER_EMAIL", "agent-a@example.com"),
    ] {
        command.env(name, value);
    }
    let done = command.output().unwrap();
    let said = String::from_utf8_lossy(&done.stderr);
    assert!(done.status.success(), "{args:?}: {said}");
}

/// A server that watches, in a thread of its own.
struct Running {
    store: Arc<Store>,
    clock: Arc<Counting>,
    lines: Lines,
    port: u16,
    stop: Option<oneshot::Sender<()>>,
    served: Option<JoinHandle<Result<(), CoreError>>>,
}

struct Agent {
    crew: i64,
    session: String,
}

impl Agent {
    fn ctx(&self) -> Ctx {
        ctx(self.crew, Some(&self.session))
    }
}

fn ctx(crew: i64, session: Option<&str>) -> Ctx {
    Ctx {
        actor: Actor::Crew(crew),
        session: session.map(Into::into),
        request_id: Some(Uuid::new_v4()),
    }
}

impl Running {
    /// On the data folder of this place, new or as another server left it.
    fn start(place: &Place, clock: &Arc<Counting>, change: impl FnOnce(&mut Watching)) -> Running {
        Running::start_with(place, clock, |settings| change(&mut settings.watching))
    }

    /// The same, as the app does it with this kind of copy.
    fn in_a_window(place: &Place, clock: &Arc<Counting>, copy: CopyKind) -> Running {
        Running::start_with(place, clock, |settings| {
            settings.window = Some(Window::new(Arc::new(StandIn::default()), copy).unwrap());
        })
    }

    fn start_with(
        place: &Place,
        clock: &Arc<Counting>,
        change: impl FnOnce(&mut Settings),
    ) -> Running {
        let home = Home::open(&place.top.join("data")).unwrap();
        let store = Arc::new(Store::open(home, clock.clone()).unwrap());
        if one::<i64>(&store, "SELECT count(*) FROM teams") == 0 {
            store.add_team(&owner_ctx(), "TST", "Test").unwrap();
        }
        let lines = Lines::default();
        let mut settings = Settings {
            log: lines.log(),
            watching: Watching {
                git: place.top.join("git"),
                patience: LONG,
                user: Some(place.top.join("home")),
                look: Duration::from_millis(50),
                between: Duration::ZERO,
                ..Watching::default()
            },
            ..Settings::default()
        };
        change(&mut settings);
        let (stop, stopped) = oneshot::channel();
        let (listens, port) = mpsc::channel();
        let served = {
            let store = Arc::clone(&store);
            thread::spawn(move || {
                let runtime = tokio::runtime::Runtime::new().unwrap();
                let served = runtime.block_on(async {
                    let listener = listen(0).await?;
                    listens.send(listener.local_addr().unwrap().port()).unwrap();
                    let stop = async { drop(stopped.await) };
                    serve_until(store, listener, settings, stop).await
                });
                if served.is_err() {
                    // Whatever such a start has begun all the same gets time to go on.
                    thread::sleep(A_WHILE);
                }
                runtime.shutdown_background();
                served
            })
        };
        Running {
            store,
            clock: Arc::clone(clock),
            lines,
            port: port.recv_timeout(LONG).unwrap(),
            stop: Some(stop),
            served: Some(served),
        }
    }

    fn new(place: &Place) -> Running {
        Running::start(place, &Arc::default(), |_| ())
    }

    /// Signed on in a worktree, with nothing else that shows that it is there.
    fn agent(&self, name: &str, worktree: &Path) -> Agent {
        let new = NewCrew {
            name: name.into(),
            family: "one".into(),
            portrait: None,
            strengths: String::new(),
            account_label: None,
            teams: Vec::new(),
        };
        let (crew, _) = self.store.add_crew(&owner_ctx(), new).unwrap();
        let on = SignOn {
            program: "test".into(),
            folder: worktree.into(),
            worktree: Some(worktree.into()),
            external_id: None,
            hooked: false,
            wrapped: false,
            take_over: false,
        };
        let session = self.store.sign_on(&ctx(crew, None), on).unwrap();
        Agent { crew, session }
    }

    /// A new key for it. While the server starts, it gives one to everybody who isn't in its file,
    /// and that would end this one. So it has to be through with that.
    fn key_of(&self, agent: &Agent) -> String {
        until("it to listen", || self.says(" is listening on ") > 0);
        let mut keys = self.store.issue_keys(&[agent.crew]).unwrap();
        keys.remove(0).1
    }

    /// The same, with an issue that it has claimed.
    fn at_work(&self, name: &str, worktree: &Path) -> Agent {
        let agent = self.agent(name, worktree);
        self.claims(&agent);
        agent
    }

    fn claims(&self, agent: &Agent) -> String {
        let new = json!({ "title": format!("For {}", agent.crew), "team": "TST" });
        let new = serde_json::from_value(new).unwrap();
        let id = self.store.create_issue(&owner_ctx(), new, true).unwrap();
        self.store.claim(&agent.ctx(), &id, false, &[]).unwrap();
        id
    }

    fn of(&self, what: &str, agent: &Agent) -> i64 {
        let session = &agent.session;
        let sql = format!("SELECT {what} FROM sessions WHERE id = '{session}'");
        one(&self.store, &sql)
    }

    fn is_watched(&self, agent: &Agent) -> bool {
        self.of("watched", agent) == 1
    }

    /// How often it was noted that files are watched, or no longer.
    fn turns(&self) -> i64 {
        let sql = "SELECT count(*) FROM events WHERE kind = 'session.watch'";
        one(&self.store, sql)
    }

    fn heard(&self, agent: &Agent) -> i64 {
        self.of("last_heard", agent)
    }

    /// Waits until the files of these are watched, and lets a minute pass, so that a
    /// sign after that can be told from one before.
    fn watches(&self, agents: &[&Agent]) {
        for agent in agents {
            until("the watch to begin", || self.is_watched(agent));
        }
        self.passes(MINUTE);
    }

    fn passes(&self, ms: Ms) {
        self.clock.clock.advance(ms);
    }

    /// Waits until a sign of life has come from this agent.
    fn hears(&self, agent: &Agent) {
        let now = self.clock.clock.now();
        until("a sign of life", || self.heard(agent) == now);
    }

    /// Saves one file again and again, and nothing else, until that is a sign of life.
    fn hears_of_nothing_but(&self, file: &Path, agent: &Agent) {
        self.passes(MINUTE);
        let (now, since) = (self.clock.clock.now(), Instant::now());
        until("a sign from this file alone", || {
            fs::write(file, format!("{:?}", since.elapsed())).unwrap();
            self.heard(agent) == now
        });
    }

    /// Lets time pass until what the agent's last command gave is nearly over. Only then
    /// does it show what a file that changes gives: it never takes anything away.
    fn has_little_time_left(&self, agent: &Agent) {
        while self.of("expires_at", agent) - self.clock.clock.now() > 20 * MINUTE {
            self.passes(MINUTE);
            self.store.tick().unwrap();
        }
    }

    /// Waits until several rounds have come and gone. Whatever a watch has found by
    /// now is passed on after that.
    fn rounds(&self) {
        let before = self.clock.looks.load(Ordering::SeqCst);
        until("a few rounds", || {
            self.clock.looks.load(Ordering::SeqCst) > before + 20
        });
    }

    /// Waits until everything that happened in a worktree so far was looked at. The
    /// system says what happens there in its order, and git is asked about these files.
    fn has_seen_all(&self, place: &Place, tree: &Path) {
        // Once git is asked about the second one, it has answered about all before the first.
        for _ in 0..2 {
            let name = format!("{}.log", Uuid::new_v4());
            // Saved again and again: while a sign waits to be noted, no file is kept.
            until("the mark to be seen", || {
                fs::write(tree.join(&name), "a mark").unwrap();
                place.asked().iter().any(|asked| asked.ends_with(&name))
            });
        }
        self.rounds();
    }

    fn says(&self, words: &str) -> usize {
        let lines = self.lines.all();
        lines.iter().filter(|line| line.contains(words)).count()
    }

    // On a new folder the server starts a backup at once. Let it finish
    // before choosing where the one by hand will put its second copy.
    fn waits_for_first_backup(&self) {
        until("the first backup", || self.says("backup made") > 0);
    }

    fn backs_up_to(&self, chosen: &Path) {
        let made = self.store.back_up().unwrap();
        // Choosing a folder already puts an empty folder in it. Look for this copy.
        let own = self.store.own_folders().unwrap().remove(1);
        assert_eq!(own.parent(), Some(chosen));
        let copy = own.join(made.dir.file_name().unwrap());
        assert!(copy.join("nonlinear.db").is_file());
    }

    /// Stops it, with nothing holding on to its folder any more.
    fn stop(self) {
        wait_for_the_last_hold(&self.stop_serving());
    }

    /// Stops it, and gives back its store. A round can still be at work.
    fn stop_serving(mut self) -> Arc<Store> {
        drop(self.stop.take());
        let served = self.served.take().unwrap();
        until("the server to stop", || served.is_finished());
        served.join().unwrap().unwrap();
        Arc::clone(&self.store)
    }
}

impl Drop for Running {
    fn drop(&mut self) {
        drop(self.stop.take());
    }
}

#[test]
fn a_saved_file_is_a_sign_of_life() {
    let place = Place::new();
    let s = Running::new(&place);
    // One that belongs to a repository elsewhere, as agents mostly work.
    let (tree, other) = (place.top.join("work/An é in it"), place.worktree("two"));
    let to = tree.to_str().unwrap();
    git(&other, &["worktree", "add", "-q", to, "-b", "one"]);
    let tree = tree.canonicalize().unwrap();
    assert!(tree.join(".git").is_file());
    let (a, z) = (s.at_work("agent-a", &tree), s.at_work("agent-b", &other));
    s.watches(&[&a, &z]);
    let quiet = s.heard(&z);
    let long = s.of("expires_at", &a);
    fs::write(tree.join("src/main.rs"), "two").unwrap();
    s.hears(&a);
    // It takes nothing from what the claim gave.
    assert_eq!(s.of("expires_at", &a), long);
    // Once that is nearly over, a file is good for the limit of somebody who shows what
    // they do.
    s.has_little_time_left(&a);
    s.passes(MINUTE);
    fs::write(tree.join("src/main.rs"), "three").unwrap();
    s.hears(&a);
    assert_eq!(s.of("expires_at", &a), s.heard(&a) + QUIET);
    // Every other way to change a file.
    let source = |name: &str| tree.join("src").join(name);
    let ways: [(&str, &dyn Fn()); 5] = [
        ("a new one", &|| fs::write(source("new.rs"), "").unwrap()),
        ("a new folder with one in it", &|| {
            fs::create_dir_all(source("deep/er")).unwrap();
            fs::write(source("deep/er/x.rs"), "").unwrap();
        }),
        ("another name", &|| {
            fs::rename(source("new.rs"), source("old.rs")).unwrap();
        }),
        ("one put in the place of another, as editors do", &|| {
            fs::write(source("tmp"), "four").unwrap();
            fs::rename(source("tmp"), source("main.rs")).unwrap();
        }),
        ("one that goes", &|| {
            fs::remove_file(source("old.rs")).unwrap();
        }),
    ];
    for (way, change) in ways {
        s.passes(MINUTE);
        change();
        let now = s.clock.clock.now();
        until(way, || s.heard(&a) == now);
    }
    // Nobody else was heard from, and none of this is in the history.
    assert_eq!(s.heard(&z), quiet);
    let kinds = "SELECT count(*) FROM events WHERE kind = 'session.watch'";
    assert_eq!(one::<i64>(&s.store, kinds), 2);
    s.stop();
}

/// An agent that only edits files keeps its issue, and one that stops loses it.
#[test]
fn a_busy_agent_keeps_its_issue_and_one_that_has_gone_does_not() {
    let place = Place::new();
    let s = Running::new(&place);
    let tree = place.worktree("one");
    let a = s.agent("agent-a", &tree);
    let id = s.claims(&a);
    s.watches(&[&a]);
    for turn in 0..10 {
        fs::write(tree.join("src/main.rs"), format!("{turn}")).unwrap();
        s.hears(&a);
        // The system may tell of one save in two parts.
        s.has_seen_all(&place, &tree);
        for _ in 0..25 {
            s.passes(MINUTE);
            s.store.tick().unwrap();
        }
    }
    let held = || s.store.view_issue(&id).unwrap().claim.is_some();
    assert!(held(), "over four hours of work");
    for _ in 0..6 {
        s.passes(MINUTE);
        s.store.tick().unwrap();
    }
    assert!(!held());
    until("the watch to end", || !s.is_watched(&a));
    s.stop();
}

#[test]
fn there_is_one_sign_at_most_in_a_while() {
    let place = Place::new();
    let s = Running::start(&place, &Arc::default(), |watching| watching.between = LONG);
    let tree = place.worktree("one");
    let a = s.at_work("agent-a", &tree);
    s.watches(&[&a]);
    place.puts(&tree.join("src/first.rs"));
    s.hears(&a);
    let first = s.heard(&a);
    s.has_seen_all(&place, &tree);
    s.passes(MINUTE);
    place.puts(&tree.join("src/other.rs"));
    until("git to be asked again", || {
        place.asked().iter().any(|name| name == "./src/other.rs")
    });
    s.rounds();
    assert_eq!(s.heard(&a), first);
    s.stop();
}

#[test]
fn two_agents_in_one_folder_are_not_kept_alive() {
    let place = Place::new();
    let s = Running::new(&place);
    let tree = place.worktree("one");
    let a = s.at_work("agent-a", &tree);
    s.watches(&[&a]);
    fs::write(tree.join("src/main.rs"), "two").unwrap();
    s.hears(&a);

    // Another one comes, also in a folder further inside.
    let z = s.agent("agent-b", &tree);
    until("the watch to end", || !s.is_watched(&a));
    // Now nothing shows which of them is at work, so both have the longer limit.
    assert_eq!(s.of("expires_at", &a), s.heard(&a) + QUIET_UNSEEN);
    let before = (s.heard(&a), s.heard(&z));
    s.claims(&z);
    let before = (before.0, s.heard(&z).max(before.1));
    s.passes(MINUTE);
    fs::write(tree.join("src/main.rs"), "three").unwrap();
    s.rounds();
    assert_eq!((s.heard(&a), s.heard(&z)), before);
    assert!(!s.is_watched(&a) && !s.is_watched(&z));

    // Alone again, it counts again.
    s.store.sign_off(&z.ctx()).unwrap();
    s.watches(&[&a]);
    fs::write(tree.join("src/main.rs"), "four").unwrap();
    s.hears(&a);
    s.stop();
}

#[test]
fn the_home_folder_and_ordinary_folders_are_never_watched() {
    let place = Place::new();
    let s = Running::new(&place);
    // Some keep what is in their home folder in git, or everything above it.
    let home = place.top.join("home");
    git(&home, &["init", "-q"]);
    git(&place.top, &["init", "-q"]);
    let plain = place.top.join("work/plain");
    fs::create_dir(&plain).unwrap();
    let missing = place.top.join("work/missing");
    // A folder in the home folder is as good as any other.
    let inside = home.join("project");
    fs::create_dir(&inside).unwrap();
    git(&inside, &["init", "-q"]);
    let never = [
        s.at_work("agent-a", &home),
        s.at_work("agent-b", &place.top),
        s.at_work("agent-c", Path::new("/")),
        s.at_work("agent-d", &plain),
        s.at_work("agent-e", &missing),
    ];
    let a = s.at_work("agent-f", &inside);
    s.watches(&[&a]);
    until("all of them to be refused", || {
        let refused = "an agent's worktree isn't watched: ";
        s.says(&format!("{refused}it is the home folder")) == 3
            && s.says(&format!("{refused}it isn't there any more")) == 2
    });
    fs::write(home.join("a.txt"), "").unwrap();
    fs::write(place.top.join("a.txt"), "").unwrap();
    fs::write(plain.join("a.txt"), "").unwrap();
    fs::write(inside.join("a.txt"), "").unwrap();
    s.hears(&a);
    s.rounds();
    for agent in &never {
        assert!(!s.is_watched(agent));
        assert!(s.heard(agent) < s.heard(&a));
        assert_eq!(s.of("expires_at", agent), s.heard(agent) + QUIET_UNSEEN);
    }
    // One that becomes a worktree is watched soon after.
    git(&plain, &["init", "-q"]);
    s.watches(&[&never[3]]);
    s.stop();
}

#[test]
fn only_real_work_counts() {
    let place = Place::new();
    let s = Running::new(&place);
    let tree = place.worktree("one");
    fs::create_dir(tree.join("kept")).unwrap();
    fs::write(tree.join("kept/by-git.log"), "one").unwrap();
    git(&tree, &["add", "-f", "kept"]);
    // Worktrees and repositories inside this one, one of them out of git's sight.
    git(&tree, &["worktree", "add", "-q", "inside", "-b", "inside"]);
    let hidden = tree.join("target/worktrees/hidden");
    let of_it = hidden.to_str().unwrap();
    git(&tree, &["worktree", "add", "-q", of_it, "-b", "hidden"]);
    let a = s.at_work("agent-a", &tree);
    s.watches(&[&a]);
    s.has_seen_all(&place, &tree);
    s.passes(MINUTE);
    let before = s.heard(&a);

    let write = |name: &str| {
        let path = tree.join(name);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, Uuid::new_v4().to_string()).unwrap();
    };
    let nothing: [(&str, &dyn Fn()); 9] = [
        ("what a build makes", &|| write("target/debug/main.o")),
        ("a log", &|| write("src/run.log")),
        ("what the Finder leaves", &|| {
            write(".DS_Store");
            write("src/.DS_Store");
            write("src/._main.rs");
        }),
        ("git's own files", &|| {
            git(&tree, &["branch", "another"]);
            write(".git/a-file");
        }),
        ("another worktree", &|| write("inside/src/main.rs")),
        ("a worktree in a folder that is ignored", &|| {
            write("target/worktrees/hidden/src/main.rs");
        }),
        ("a folder with nothing in it", &|| {
            fs::create_dir(tree.join("empty")).unwrap();
        }),
        ("a folder that is ignored, once it goes", &|| {
            fs::remove_dir_all(tree.join("target/debug")).unwrap();
        }),
        ("a file that somebody only reads", &|| {
            fs::read(tree.join("src/main.rs")).unwrap();
        }),
    ];
    for (what, change) in nothing {
        change();
        s.has_seen_all(&place, &tree);
        assert_eq!(s.heard(&a), before, "{what}");
    }
    // A rule says that this one doesn't count, but git keeps it all the same.
    write("kept/by-git.log");
    s.hears(&a);
    s.has_seen_all(&place, &tree);
    // What was ignored until now counts as soon as the rule is gone.
    s.passes(MINUTE);
    fs::write(tree.join(".gitignore"), "*.log\n").unwrap();
    s.hears(&a);
    s.passes(MINUTE);
    write("target/debug/main.rs");
    s.hears(&a);
    s.stop();
}

/// Nothing counts in a folder that is a repository of its own. Once it isn't one any
/// more, the agent may work in there and nowhere else.
#[test]
fn a_clone_that_becomes_part_of_the_worktree_counts() {
    let place = Place::new();
    let s = Running::start(&place, &Arc::default(), |watching| {
        watching.remembered = Duration::from_secs(2);
    });
    let tree = place.worktree("one");
    let a = s.at_work("agent-a", &tree);
    s.watches(&[&a]);
    let clone = tree.join("clone");
    fs::create_dir(&clone).unwrap();
    git(&clone, &["init", "-q"]);
    let before = s.heard(&a);
    fs::write(clone.join("x.rs"), "one").unwrap();
    s.has_seen_all(&place, &tree);
    assert_eq!(s.heard(&a), before);
    fs::rename(clone.join(".git"), place.top.join("aside")).unwrap();
    s.hears_of_nothing_but(&clone.join("x.rs"), &a);
    s.stop();
}

/// While a sign of life waits to be passed on, nobody takes in what else changes.
#[test]
fn a_rule_that_goes_while_a_sign_waits_is_noticed_too() {
    let place = Place::new();
    let s = Running::start(&place, &Arc::default(), |watching| {
        watching.between = Duration::from_secs(4);
        watching.remembered = Duration::from_secs(6);
    });
    let tree = place.worktree("one");
    let a = s.at_work("agent-a", &tree);
    s.watches(&[&a]);
    let before = s.heard(&a);
    fs::create_dir(tree.join("target")).unwrap();
    fs::write(tree.join("target/x.rs"), "one").unwrap();
    s.has_seen_all(&place, &tree);
    assert_eq!(s.heard(&a), before);
    // The first sign goes at once, and the second one waits.
    place.puts(&tree.join("src/first.rs"));
    s.hears(&a);
    s.passes(MINUTE);
    place.puts(&tree.join("src/second.rs"));
    until("git to be asked about the second one", || {
        place.asked().iter().any(|name| name == "./src/second.rs")
    });
    // It has answered by then.
    s.rounds();
    fs::write(tree.join(".gitignore"), "*.log\n").unwrap();
    s.hears(&a);
    s.hears_of_nothing_but(&tree.join("target/x.rs"), &a);
    s.stop();
}

/// Work in a submodule isn't seen. So the agent has as long as one that isn't watched,
/// and what is seen of it still counts.
#[test]
fn an_agent_that_works_in_a_submodule_keeps_its_issue() {
    let place = Place::new();
    let s = Running::new(&place);
    let (library, tree) = (place.worktree("library"), place.worktree("one"));
    let mut add = vec!["-c", "protocol.file.allow=always", "submodule", "add", "-q"];
    add.extend([library.to_str().unwrap(), "library"]);
    git(&tree, &add);
    let a = s.agent("agent-a", &tree);
    let id = s.claims(&a);
    s.hears_of_nothing_but(&tree.join("src/main.rs"), &a);
    s.rounds();
    assert!(!s.is_watched(&a));
    assert_eq!(s.of("expires_at", &a), s.heard(&a) + QUIET_UNSEEN);
    for minute in 0..60 {
        fs::write(tree.join("library/src/main.rs"), format!("{minute}")).unwrap();
        s.passes(MINUTE);
        s.store.tick().unwrap();
    }
    assert!(s.store.view_issue(&id).unwrap().claim.is_some());
    // Without submodules everything is seen, and with the first one not any more.
    let (there, aside) = (tree.join(".gitmodules"), place.top.join("aside"));
    fs::rename(&there, &aside).unwrap();
    s.watches(&[&a]);
    s.has_little_time_left(&a);
    s.hears_of_nothing_but(&tree.join("src/main.rs"), &a);
    assert_eq!(s.of("expires_at", &a), s.heard(&a) + QUIET);
    fs::rename(&aside, &there).unwrap();
    until("the longer limit", || !s.is_watched(&a));
    assert_eq!(s.of("expires_at", &a), s.heard(&a) + QUIET_UNSEEN);
    assert_eq!(s.says("isn't watched"), 0);
    // Whoever wonders about the limit finds the reason, and once is enough.
    s.rounds();
    assert_eq!(s.says("has git submodules"), 1);
    s.stop();
}

/// Every sign of life is saved. If that counted as one, it would never end.
#[test]
fn what_nonlinear_writes_itself_is_no_sign_of_life() {
    // The folder for backups is in there too.
    let (place, tree) = Place::in_a_worktree();
    let s = Running::start(&place, &Arc::default(), |watching| watching.user = None);
    s.waits_for_first_backup();
    let second = tree.join("second");
    fs::create_dir(&second).unwrap();
    s.store
        .set_second_backup_folder(&owner_ctx(), Some(&second), None)
        .unwrap();
    let a = s.at_work("agent-a", &tree);
    s.watches(&[&a]);
    fs::write(tree.join("src/main.rs"), "two").unwrap();
    s.hears(&a);
    let first = s.heard(&a);
    s.has_seen_all(&place, &tree);
    s.passes(MINUTE);
    s.backs_up_to(&second);
    s.has_seen_all(&place, &tree);
    assert_eq!(s.heard(&a), first);
    s.stop();
}

/// The owner may choose a folder for second copies that lies around the agents' work, or
/// that is somebody's worktree. Only the copies in there are Nonlinear's own.
#[test]
fn work_in_the_folder_for_second_copies_counts() {
    for chosen in ["work", "work/one"] {
        let place = Place::new();
        let s = Running::new(&place);
        s.waits_for_first_backup();
        let tree = place.worktree("one");
        let chosen = place.top.join(chosen);
        let choose = s
            .store
            .set_second_backup_folder(&owner_ctx(), Some(&chosen), None);
        choose.unwrap();
        let a = s.at_work("agent-a", &tree);
        s.watches(&[&a]);
        fs::write(tree.join("src/main.rs"), "two").unwrap();
        s.hears(&a);
        s.has_seen_all(&place, &tree);
        let first = s.heard(&a);
        s.passes(MINUTE);
        s.backs_up_to(&chosen);
        s.has_seen_all(&place, &tree);
        assert_eq!(s.heard(&a), first, "{chosen:?}");
        s.stop();
    }
}

/// Such as with a data folder for trying things out that somebody also works in.
#[test]
fn work_in_the_data_folder_counts_but_not_what_nonlinear_does_there() {
    let place = Place::new();
    let s = Running::new(&place);
    let (data, tree) = (place.top.join("data"), place.top.join("data/one"));
    fs::rename(place.worktree("one"), &tree).unwrap();
    let a = s.at_work("agent-a", &tree);
    s.watches(&[&a]);
    fs::write(tree.join("src/main.rs"), "two").unwrap();
    s.hears(&a);
    // In the data folder itself every sign of life is a change, and so on for ever.
    git(&data, &["init", "-q"]);
    let z = s.at_work("agent-b", &data);
    until("the data folder to be refused", || {
        s.says("isn't watched: Nonlinear itself writes to it all the time") == 1
    });
    assert!(!s.is_watched(&z));
    assert_eq!(s.of("expires_at", &z), s.heard(&z) + QUIET_UNSEEN);
    s.stop();
}

#[test]
fn a_deleted_worktree_is_handled() {
    let place = Place::new();
    let s = Running::new(&place);
    let tree = place.worktree("one");
    let a = s.at_work("agent-a", &tree);
    s.watches(&[&a]);
    fs::write(tree.join("src/main.rs"), "two").unwrap();
    s.hears(&a);

    // Moved away, with everything in it. What happens there is somebody else's.
    let moved = place.top.join("work/moved");
    fs::rename(&tree, &moved).unwrap();
    until("the watch to end", || !s.is_watched(&a));
    assert_eq!(s.of("expires_at", &a), s.heard(&a) + QUIET_UNSEEN);
    let before = s.heard(&a);
    s.passes(MINUTE);
    fs::write(moved.join("src/main.rs"), "three").unwrap();
    s.rounds();
    assert_eq!(s.heard(&a), before);
    // It is said once, however often it is tried again.
    assert_eq!(s.says("it isn't there any more"), 1);

    // Back in its place, it counts again.
    fs::rename(&moved, &tree).unwrap();
    s.watches(&[&a]);
    fs::write(tree.join("src/main.rs"), "four").unwrap();
    s.hears(&a);

    // Another one in its place counts too, and by its own rules. In the first one nothing
    // counted in this folder.
    fs::create_dir(tree.join("target")).unwrap();
    fs::write(tree.join("target/main.rs"), "").unwrap();
    s.has_seen_all(&place, &tree);
    let new = place.top.join("work/new");
    fs::create_dir_all(new.join("target")).unwrap();
    git(&new, &["init", "-q"]);
    // Right behind the other one, so that the place is hardly ever empty.
    fs::rename(&tree, &moved).unwrap();
    fs::rename(&new, &tree).unwrap();
    s.hears_of_nothing_but(&tree.join("target/main.rs"), &a);

    // Gone for good.
    fs::remove_dir_all(&tree).unwrap();
    until("the watch to end", || !s.is_watched(&a));
    // Nobody else noticed anything.
    let z = s.at_work("agent-b", &moved);
    s.watches(&[&z]);
    s.stop();
}

/// Each try ends at once and is told to the rounds. That must not set off the next one.
#[test]
fn a_worktree_that_is_gone_keeps_nobody_busy() {
    let place = Place::new();
    let look = Duration::from_millis(200);
    let s = Running::start(&place, &Arc::default(), |watching| {
        watching.look = look;
        watching.git = place.top.join("no-such-git");
    });
    s.at_work("agent-a", &place.top.join("work/missing"));
    s.at_work("agent-b", &place.worktree("one"));
    until("both to be given up", || s.says("isn't watched") == 2);
    let (looks, since) = (|| s.clock.looks.load(Ordering::SeqCst), Instant::now());
    let before = looks();
    // Time itself is what this is about.
    thread::sleep(10 * look);
    let (count, took) = (looks() - before, since.elapsed());
    // Two rounds for each look at most, one of them because a try has ended, and none
    // looks at the clock more than a few times.
    let most = 10 * (took.as_millis() / look.as_millis() + 1);
    assert!(count as u128 <= most, "{count} in {took:?}");
    s.stop();
}

#[test]
fn a_session_that_ends_is_no_longer_watched_and_a_later_claim_is() {
    let place = Place::new();
    let s = Running::new(&place);
    let (tree, other) = (place.worktree("one"), place.worktree("two"));
    let (a, z) = (s.agent("agent-a", &tree), s.at_work("agent-b", &other));
    s.rounds();
    assert!(!s.is_watched(&a), "it has claimed nothing");
    let id = s.claims(&a);
    s.watches(&[&a, &z]);
    s.has_seen_all(&place, &tree);
    s.store.unclaim(&a.ctx(), &id, None).unwrap();
    until("the watch to end", || !s.is_watched(&a));
    let before = s.heard(&a);
    s.passes(MINUTE);
    fs::write(tree.join("src/unseen.rs"), "").unwrap();
    // Nobody looks there any more, and the system does say what changes elsewhere.
    s.has_seen_all(&place, &other);
    assert_eq!(s.heard(&a), before);
    let asked = place.asked();
    assert!(!asked.iter().any(|name| name.contains("unseen")));
    s.claims(&a);
    s.watches(&[&a]);
    s.store.sign_off(&a.ctx()).unwrap();
    until("the watch to end", || !s.is_watched(&a));
    assert_eq!(s.says("isn't watched"), 0, "that is nothing to write down");
    s.stop();
}

/// The session of the first one stays open for its issue. It is no second one there, and
/// what the other one does keeps nothing of it.
#[test]
fn what_changes_where_a_run_has_ended_is_somebody_elses_work() {
    let place = Place::new();
    let s = Running::new(&place);
    let tree = place.worktree("one");
    let (a, z) = (s.at_work("agent-a", &tree), s.at_work("agent-b", &tree));
    let says = |report: Report| {
        let spot = Spot::look_up(&nonlinear_wire::Place {
            program: "test".into(),
            folder: tree.clone(),
            worktree: Some(tree.clone()),
            session: Some("run-1".into()),
            program_run: None,
            settings: None,
        });
        let said = s
            .store
            .report(&ctx(a.crew, None), "test", &spot.unwrap(), report);
        assert!(said.unwrap().known, "{report:?}");
    };
    says(Report::Started(Start::New));
    s.rounds();
    assert!(!s.is_watched(&a) && !s.is_watched(&z), "it could be either");
    says(Report::Ended);
    let ended = s.heard(&a);
    s.watches(&[&z]);
    fs::write(tree.join("src/new.rs"), "").unwrap();
    s.hears(&z);
    s.rounds();
    assert_eq!((s.heard(&a), s.is_watched(&a)), (ended, false));
    assert_eq!(s.of("ended_at IS NULL", &a), 1);
    s.stop();
}

/// Claimed in one worktree, and then at work in another. The agent shows nothing but its
/// commands and the files it changes.
#[test]
fn an_agent_that_goes_to_another_worktree_is_watched_there() {
    let place = Place::new();
    let s = Running::new(&place);
    let (one, two) = (place.worktree("one"), place.worktree("two"));
    let a = s.agent("agent-a", &one);
    let key = &s.key_of(&a);
    let calls = |tree: &Path, op: Value| {
        let run = "run-1";
        let from = json!({ "program": "test", "folder": tree, "worktree": tree, "session": run });
        call(s.port, key, &from, &op);
    };
    // The session doesn't know its run yet, and takes this one.
    calls(&one, json!("whoami"));
    let id = s.claims(&a);
    s.watches(&[&a]);
    s.has_little_time_left(&a);
    s.hears_of_nothing_but(&one.join("src/main.rs"), &a);
    assert_eq!(s.of("expires_at", &a), s.heard(&a) + QUIET);
    calls(&two, json!({ "comment": { "id": id, "body": "Here now" } }));
    assert_eq!(s.of("expires_at", &a), s.heard(&a) + QUIET_UNSEEN);
    s.watches(&[&a]);
    s.has_little_time_left(&a);
    s.hears_of_nothing_but(&two.join("src/main.rs"), &a);
    assert_eq!(s.of("expires_at", &a), s.heard(&a) + QUIET);
    s.stop();
}

/// The same with commands that name no run. They can't move its session, and are no sign of
/// life, but it gets the time of an agent that nobody sees.
#[test]
fn an_agent_whose_commands_name_no_run_has_more_time_in_another_worktree() {
    let place = Place::new();
    let s = Running::new(&place);
    let (one, two) = (place.worktree("one"), place.worktree("two"));
    let a = s.at_work("agent-a", &one);
    let key = &s.key_of(&a);
    let answers = |tree: &Path, op: Value| {
        let from = json!({ "program": "test", "folder": tree, "worktree": tree });
        ask(s.port, key, &from, &op).0
    };
    s.watches(&[&a]);
    // To look at something is enough, and so is to want to sign on there.
    let sign_on = |wrapped: bool| json!({ "sign_on": { "wrapped": wrapped } });
    for (op, code) in [(json!("whoami"), 200), (sign_on(false), 409)] {
        assert_eq!(answers(&one, json!("whoami")), 200);
        // A file that changes is the last that is seen of it, with little time left.
        s.has_little_time_left(&a);
        s.hears_of_nothing_but(&one.join("src/main.rs"), &a);
        // Not only the save that was heard first, or a later one would be another sign.
        s.has_seen_all(&place, &one);
        let last = s.heard(&a);
        assert_eq!(s.of("expires_at", &a), last + QUIET);
        s.passes(MINUTE);
        // A run that `non run` wants to start is never this one.
        assert_eq!(answers(&two, sign_on(true)), 409);
        assert_eq!(s.of("expires_at", &a), last + QUIET);
        assert_eq!(answers(&two, op.clone()), code, "{op}");
        assert_eq!(s.of("expires_at", &a), last + QUIET_UNSEEN, "{op}");
        assert_eq!(s.heard(&a), last, "{op}");
    }
    s.stop();
}

/// Its shell stays in the worktree that it claimed in, and it works in another one. What
/// it changes there shows nothing of it, so its commands have to be enough, also while
/// the files where it claimed are watched.
#[test]
fn an_agent_that_types_in_one_worktree_and_works_in_another_keeps_its_issue() {
    let place = Place::new();
    let s = Running::new(&place);
    let (one, two) = (place.worktree("one"), place.worktree("two"));
    let a = s.agent("agent-a", &one);
    let id = s.claims(&a);
    let key = &s.key_of(&a);
    let from = json!({ "program": "test", "folder": one, "worktree": one });
    s.watches(&[&a]);
    for turn in 0..6 {
        call(s.port, key, &from, &json!("whoami"));
        fs::write(two.join("src/main.rs"), format!("{turn}")).unwrap();
        for _ in 0..20 {
            s.passes(2 * MINUTE);
            s.store.tick().unwrap();
        }
        let held = s.store.view_issue(&id).unwrap().claim.is_some();
        assert!(held, "after {} minutes", (turn + 1) * 40);
    }
    assert!(s.is_watched(&a));
    s.stop();
}

/// An agent whose commands name its run looks something up in another agent's worktree.
/// That one is in a long command, and all that shows it are the files that it saves.
#[test]
fn a_look_from_another_agents_worktree_takes_nothing_from_it() {
    let place = Place::new();
    let s = Running::new(&place);
    let (one, two) = (place.worktree("one"), place.worktree("two"));
    let a = s.agent("agent-a", &one);
    let key = &s.key_of(&a);
    let looks = |tree: &Path| {
        let run = "run-1";
        let from = json!({ "program": "test", "folder": tree, "worktree": tree, "session": run });
        call(s.port, key, &from, &json!("whoami"));
    };
    looks(&one);
    let z = s.agent("agent-b", &two);
    let theirs = s.claims(&z);
    s.watches(&[&z]);
    looks(&two);
    assert_eq!(s.of(&format!("worktree = '{}'", one.display()), &a), 1);
    for turn in 0..10 {
        fs::write(two.join("src/main.rs"), format!("{turn}")).unwrap();
        s.hears(&z);
        s.has_seen_all(&place, &two);
        for _ in 0..13 {
            s.passes(2 * MINUTE);
            s.store.tick().unwrap();
        }
    }
    let held = s.store.view_issue(&theirs).unwrap().claim.is_some();
    assert!(held, "over four hours of work");
    assert!(s.is_watched(&z));
    s.stop();
}

/// Without git nobody can tell what counts, so nobody may think that all is seen.
#[test]
fn without_an_answer_from_git_nothing_counts_as_watched() {
    let place = Place::new();
    place.script("fails", "exit 128\n");
    place.script("hangs", "echo $$ > \"$ASKED/pid\"\nexec sleep 1000\n");
    let gives_up = |name: &str, git: PathBuf, patience: u64| {
        let clock = Arc::default();
        let s = Running::start(&place, &clock, |watching| {
            watching.git = git;
            watching.patience = Duration::from_secs(patience);
            // Long enough that it isn't tried again.
            watching.between = LONG;
        });
        let tree = place.worktree(name);
        let a = s.at_work(name, &tree);
        until(&format!("{name} to be given up"), || {
            s.says("git isn't there, takes too long") == 1
        });
        // The server goes on meanwhile.
        s.store.whoami(&a.ctx()).unwrap();
        let before = s.heard(&a);
        s.passes(MINUTE);
        fs::write(tree.join("src/main.rs"), "two").unwrap();
        s.rounds();
        assert!(!s.is_watched(&a), "{name}");
        assert_eq!(s.heard(&a), before, "{name}");
        s.store.sign_off(&a.ctx()).unwrap();
        s.stop();
    };
    gives_up("missing", place.top.join("no-such-git"), 5);
    gives_up("fails", place.top.join("fails"), 5);
    // One that hangs has to have begun, or nothing hung. The server counts its patience from
    // when it starts the script, and a very busy Mac can take longer than that to begin it.
    // So a round only counts if the script has written its number down, and the next one has
    // more patience.
    let pid = [5, 20, 40].into_iter().find_map(|patience| {
        let name = format!("hangs-{patience}");
        gives_up(&name, place.top.join("hangs"), patience);
        let pid = fs::read_to_string(place.top.join("asked/pid")).unwrap_or_default();
        pid.ends_with('\n').then_some(pid)
    });
    let pid = pid.expect("the stand-in that hangs never began");
    // It isn't left behind either.
    let there = Command::new("/bin/kill").args(["-0", pid.trim()]).output();
    assert!(!there.unwrap().status.success());
}

/// Such as about a file where another repository belongs that isn't there. It takes back
/// the answer for everything else that it was asked about, too.
fn where_git_refuses(tree: &Path) -> PathBuf {
    let entry = format!("160000,{},vendor", "1".repeat(40));
    git(tree, &["update-index", "--add", "--cacheinfo", &entry]);
    fs::create_dir(tree.join("vendor")).unwrap();
    tree.join("vendor/x.log")
}

#[test]
fn a_question_that_git_refuses_ends_no_watch() {
    let place = Place::new();
    let s = Running::start(&place, &Arc::default(), |watching| watching.between = LONG);
    let tree = place.worktree("one");
    let odd = where_git_refuses(&tree);
    let a = s.at_work("agent-a", &tree);
    s.watches(&[&a]);
    let before = s.heard(&a);
    fs::write(odd, "").unwrap();
    until("git to be asked", || {
        place.asked().iter().any(|name| name == "./vendor/x.log")
    });
    // Nobody knows what else changed together with it, so the agent has longer for now.
    until("the longer limit", || !s.is_watched(&a));
    assert_eq!(s.heard(&a), before);
    assert_eq!(s.of("expires_at", &a), before + QUIET_UNSEEN);
    // The watch goes on all the same, and the next sign settles it.
    s.has_little_time_left(&a);
    s.passes(MINUTE);
    fs::write(tree.join("src/main.rs"), "two").unwrap();
    s.hears(&a);
    until("the shorter limit", || s.is_watched(&a));
    assert_eq!(s.of("expires_at", &a), s.heard(&a) + QUIET);
    assert_eq!(s.says("isn't watched"), 0);
    s.stop();
}

/// Has an agent at work in a new git worktree, on a server whose rounds the test does
/// itself. Gives back the worktree.
fn somebody_at_work(s: &common::Server) -> PathBuf {
    let tree = s.folder("one");
    git(&tree, &["init", "-q"]);
    let store = &s.store;
    let new = json!({ "name": "agent-a", "family": "one" });
    let (crew, _) = store
        .add_crew(&owner_ctx(), serde_json::from_value(new).unwrap())
        .unwrap();
    let on = SignOn {
        program: "test".into(),
        folder: tree.clone(),
        worktree: Some(tree.clone()),
        external_id: None,
        hooked: false,
        wrapped: false,
        take_over: false,
    };
    let session = store.sign_on(&ctx(crew, None), on).unwrap();
    let new = serde_json::from_value(json!({ "title": "one" })).unwrap();
    let id = store.create_issue(&owner_ctx(), new, true).unwrap();
    let asks = ctx(crew, Some(&session));
    store.claim(&asks, &id, false, &[]).unwrap();
    tree
}

/// Something that every round needs to read, and can't.
const NONSENSE: &str = "INSERT INTO settings VALUES('backup.second_folder', 'nonsense')";
const NO_NONSENSE: &str = "DELETE FROM settings WHERE key = 'backup.second_folder'";

fn change(store: &Store, sql: &str) {
    let changed = store.write(&owner_ctx(), "change", &sql, |tx| {
        tx.conn.execute_batch(sql)?;
        tx.event("change", None, Value::Null, Value::Null)
    });
    changed.unwrap();
}

/// Then nobody looks at what changes, and the agent needs the time of one that nobody sees.
#[test]
fn while_there_is_trouble_nothing_counts_as_watched() {
    let s = common::Server::new();
    let mut watches = Watches::new(Arc::clone(&s.app));
    let tree = somebody_at_work(&s);
    let of = |what: &str| -> i64 { one(&s.store, &format!("SELECT {what} FROM sessions")) };
    until("the watch to begin", || {
        assert!(watches.round());
        of("watched") == 1
    });
    // With the shorter limit, as after a sign when what the claim gave is nearly over.
    s.pass(100 * MINUTE);
    let mut turn = 0;
    until("a sign of life", || {
        turn += 1;
        fs::write(tree.join("main.rs"), format!("{turn}")).unwrap();
        assert!(watches.round());
        of("expires_at - last_heard") == QUIET
    });
    change(&s.store, NONSENSE);
    let events = || {
        one::<i64>(
            &s.store,
            "SELECT count(*) FROM events WHERE kind = 'session.watch'",
        )
    };
    let before = events();
    for _ in 0..3 {
        assert!(!watches.round());
        assert_eq!(of("watched"), 0);
        assert_eq!(of("expires_at - last_heard"), QUIET_UNSEEN);
    }
    assert_eq!(events(), before + 1);
    // It goes on by itself.
    change(&s.store, NO_NONSENSE);
    until("the watch to count again", || {
        assert!(watches.round());
        of("watched") == 1
    });
}

#[test]
fn trouble_with_it_is_told_once_and_ends() {
    let s = common::Server::new();
    let mut watches = Watches::new(Arc::clone(&s.app));
    assert!(watches.round());
    somebody_at_work(&s);
    let store = &s.store;
    change(store, NONSENSE);
    let told = || -> Vec<String> {
        let asks = store.open_asks().unwrap();
        let of_it = asks.into_iter().map(|ask| ask.question);
        let of_it = of_it.filter(|ask| ask.contains("agents are changing files"));
        of_it.collect()
    };
    for _ in 0..2 {
        assert!(!watches.round());
        assert_eq!(told().len(), 1);
    }
    let lines = s.lines.all();
    let failed = lines
        .iter()
        .filter(|line| line.contains(" watching for changes of files failed: "));
    assert_eq!(failed.count(), 2);
    change(store, NO_NONSENSE);
    assert!(watches.round());
    assert_eq!(told(), [] as [String; 0]);
}

/// It can also stop in the middle, such as when it is updated.
#[test]
fn a_git_that_stops_answering_ends_the_watch_until_it_answers_again() {
    let place = Place::new();
    let s = Running::start(&place, &Arc::default(), |watching| {
        watching.between = Duration::from_millis(20);
    });
    let tree = place.worktree("one");
    let a = s.at_work("agent-a", &tree);
    s.watches(&[&a]);
    fs::write(tree.join("src/main.rs"), "two").unwrap();
    s.hears(&a);
    let aside = place.top.join("aside");
    fs::rename(place.top.join("git"), &aside).unwrap();
    fs::write(tree.join("src/main.rs"), "three").unwrap();
    until("the watch to end", || !s.is_watched(&a));
    assert_eq!(s.of("expires_at", &a), s.heard(&a) + QUIET_UNSEEN);
    fs::rename(&aside, place.top.join("git")).unwrap();
    s.watches(&[&a]);
    fs::write(tree.join("src/main.rs"), "four").unwrap();
    s.hears(&a);
    s.stop();
}

#[test]
fn thousands_of_files_at_once_cost_little_and_hide_nothing() {
    let place = Place::new();
    let s = Running::start(&place, &Arc::default(), |watching| {
        watching.look = Duration::from_millis(500);
    });
    let tree = place.worktree("one");
    let a = s.at_work("agent-a", &tree);
    s.watches(&[&a]);
    s.has_seen_all(&place, &tree);
    s.passes(MINUTE);
    let before = (s.heard(&a), place.questions());
    // In many folders, as a build does. New files can take long on a busy disk, so there
    // are far more of them only where no disk is needed.
    let build = |turn: usize, folders: usize| {
        for folder in 0..folders {
            let folder = tree.join(format!("target/{turn}/{folder}"));
            fs::create_dir_all(&folder).unwrap();
            for file in 0..100 {
                fs::write(folder.join(format!("{file}.o")), "").unwrap();
            }
        }
    };
    let since = Instant::now();
    build(0, 20);
    s.has_seen_all(&place, &tree);
    let took = since.elapsed();
    assert_eq!(s.heard(&a), before.0);
    let asked = place.questions() - before.1;
    // Twice each time: by its rules, and whether it keeps one of them all the same.
    let most = 2 * (took.as_millis() / 500 + 2);
    assert!(asked as u128 <= most, "{asked} questions in {took:?}");
    // Going through all that it keeps takes git long, if it does so for many names.
    for question in fs::read_dir(place.top.join("asked")).unwrap() {
        let question = question.unwrap();
        let names = fs::read(question.path()).unwrap();
        let names = names.iter().filter(|byte| **byte == 0).count();
        let by_index = question.file_name().to_string_lossy().starts_with("index");
        assert!(!by_index || names <= 100, "{names}");
    }
    // Once it is known that nothing counts in there, git isn't asked about it again.
    let names = || {
        place
            .asked()
            .iter()
            .filter(|name| name.contains("target/1"))
            .count()
    };
    build(1, 10);
    s.has_seen_all(&place, &tree);
    assert_eq!(names(), 0);
    // And one file among all of them is seen.
    thread::scope(|both| {
        both.spawn(|| build(2, 10));
        fs::write(tree.join("src/main.rs"), "two").unwrap();
        s.hears(&a);
    });
    // Also if git knows nothing of a build.
    s.passes(MINUTE);
    fs::write(tree.join(".gitignore"), "").unwrap();
    s.hears(&a);
    s.passes(MINUTE);
    build(3, 1);
    s.hears(&a);
    s.stop();
}

/// A name can hold a secret, or anything else.
#[test]
fn no_name_of_a_file_or_folder_gets_out() {
    let place = Place::new();
    let s = Running::new(&place);
    let tree = place.worktree("sk-secret-folder");
    let a = s.at_work("agent-a", &tree);
    let z = s.agent("agent-b", &place.worktree("two"));
    s.watches(&[&a]);
    for name in [
        ":!sk-secret",
        ":(top)sk-secret",
        "-sk-secret",
        "--sk-secret",
        "*sk-secret*",
        "\"sk-secret\"",
        "sk-secret\nnew line",
        "sk-secret\u{202e}back",
        "sk-secret $(touch ran) `touch ran`",
        "é-sk-secret-😀",
        " sk-secret ",
    ] {
        s.passes(MINUTE);
        fs::write(tree.join(name), "").unwrap();
        let now = s.clock.clock.now();
        until(name, || s.heard(&a) == now);
    }
    // Ignored under every such name too.
    s.has_seen_all(&place, &tree);
    s.passes(MINUTE);
    let before = s.heard(&a);
    for name in [":!sk-secret.log", "a\nsk-secret.log", "*.log", "-.log"] {
        fs::write(tree.join(name), "").unwrap();
    }
    s.has_seen_all(&place, &tree);
    assert_eq!(s.heard(&a), before);
    // A link to somewhere else, and what stood in its place before.
    fs::create_dir(tree.join("was-a-folder")).unwrap();
    fs::write(tree.join("was-a-folder/sk-secret"), "").unwrap();
    s.hears(&a);
    s.passes(MINUTE);
    fs::rename(tree.join("was-a-folder"), place.top.join("elsewhere")).unwrap();
    symlink(place.top.join("elsewhere"), tree.join("was-a-folder")).unwrap();
    s.hears(&a);
    // Also when something goes wrong.
    fs::rename(&tree, place.top.join("work/sk-secret-moved")).unwrap();
    until("the watch to end", || !s.is_watched(&a));
    let lines = s.lines.all().join("\n");
    assert!(lines.contains("isn't watched"), "{lines}");
    let asks = format!("{:?}", s.store.open_asks().unwrap());
    let next = format!("{:?}", s.store.notice_for(z.crew).unwrap());
    for said in [&lines, &asks, &next] {
        assert!(
            !said.contains("secret") && !said.contains("work/"),
            "{said}"
        );
    }
    assert!(!tree.join("ran").exists() && !Path::new("ran").exists());
    s.stop();
}

/// The database remembers what was watched before. Nothing is, until this server does.
#[test]
fn after_a_restart_only_what_is_watched_again_counts() {
    let place = Place::new();
    let clock = Arc::<Counting>::default();
    let s = Running::start(&place, &clock, |_| ());
    let (tree, gone) = (place.worktree("one"), place.worktree("two"));
    let (a, z) = (s.at_work("agent-a", &tree), s.at_work("agent-b", &gone));
    s.watches(&[&a, &z]);
    for tree in [&tree, &gone] {
        fs::write(tree.join("src/main.rs"), "two").unwrap();
    }
    s.hears(&a);
    s.hears(&z);
    let sign = s.heard(&a);
    s.stop();
    let noted = Connection::open(place.top.join("data/nonlinear.db")).unwrap();
    let count: i64 = noted
        .query_row("SELECT sum(watched) FROM sessions", [], |row| row.get(0))
        .unwrap();
    assert_eq!(count, 2);
    drop(noted);

    // Meanwhile one of the two was moved away.
    fs::rename(&gone, place.top.join("work/moved")).unwrap();
    clock.clock.advance(MINUTE);
    let s = Running::start(&place, &clock, |_| ());
    until("the one that is gone to be noted", || !s.is_watched(&z));
    assert_eq!(s.of("expires_at", &z), sign + QUIET_UNSEEN);
    s.watches(&[&a]);
    fs::write(tree.join("src/main.rs"), "three").unwrap();
    s.hears(&a);
    assert_eq!(s.heard(&z), sign);
    s.stop();
}

// ---- The real program ----

#[test]
fn a_backup_that_is_looked_into_watches_nothing() {
    let place = Place::new();
    let tree = place.worktree("one");
    let clock = Arc::default();
    let s = Running::start(&place, &clock, |_| ());
    let a = s.at_work("agent-a", &tree);
    s.watches(&[&a]);
    let turns = s.turns();
    s.stop();

    let questions = place.questions();
    for (copy, watches) in [
        (CopyKind::Backup { of: 1 }, false),
        // The same folder as another kind of copy, so that it is the kind that decides.
        (CopyKind::Test, true),
    ] {
        let s = Running::in_a_window(&place, &clock, copy);
        until("it to listen", || s.says(" is listening on ") == 1);
        let before = ["watched", "last_heard", "expires_at"].map(|what| s.of(what, &a));
        if watches {
            // The database still says that it is watched, as the first server had noted it. A
            // file that is written before this one's own watch has begun is told to nobody. So
            // wait until this one has noted the longer limit for that, and then its own watch.
            until("this server's own watch", || s.turns() == turns + 2);
            assert_eq!(s.of("expires_at", &a), s.heard(&a) + QUIET_UNSEEN);
            s.watches(&[&a]);
            fs::write(tree.join("src/main.rs"), "three").unwrap();
            s.hears(&a);
        } else {
            s.passes(MINUTE);
            fs::write(tree.join("src/main.rs"), "two").unwrap();
            // Time for many rounds, if there were any.
            thread::sleep(Duration::from_secs(1));
            let now = ["watched", "last_heard", "expires_at"].map(|what| s.of(what, &a));
            assert_eq!(now, before);
            assert_eq!(place.questions(), questions);
        }
        s.stop();
    }
}

/// What a server answers to a call from a place, which has to work.
fn call(port: u16, key: &str, place: &Value, op: &Value) -> Value {
    let (code, answer) = ask(port, key, place, op);
    assert_eq!(code, 200, "{answer}");
    answer["ok"].clone()
}

/// What it answers to a call, and with which code.
fn ask(port: u16, key: &str, place: &Value, op: &Value) -> (u16, Value) {
    let call = json!({ "request_id": Uuid::new_v4(), "place": place, "op": op });
    let call = serde_json::to_vec(&call).unwrap();
    let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
    stream.set_read_timeout(Some(LONG)).unwrap();
    let head = format!(
        "POST /v1/call HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nAuthorization: Bearer {key}\r\n\
         Connection: close\r\nContent-Length: {}\r\n\r\n",
        call.len()
    );
    stream
        .write_all(&[head.as_bytes(), &call].concat())
        .unwrap();
    let mut answer = BufReader::new(stream);
    let mut line = String::new();
    answer.read_line(&mut line).unwrap();
    while answer.read_line(&mut String::new()).unwrap() > 2 {}
    let mut body = String::new();
    answer.read_to_string(&mut body).unwrap();
    let code = line.split(' ').nth(1).unwrap().parse().unwrap();
    (code, serde_json::from_str(&body).unwrap())
}

/// The real program, with its own clock and its usual settings.
struct Program {
    child: Child,
    port: u16,
}

impl Drop for Program {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

impl Place {
    fn program(&self, shell: &str, change: impl FnOnce(&mut Command)) -> Program {
        let mut command = Command::new("/bin/sh");
        let server = built(env!("CARGO_BIN_EXE_nonlinear-server"));
        command
            .args(["-c", &format!("{shell} exec '{server}'")])
            .env_clear()
            .env("HOME", self.top.join("home"))
            .env("PATH", "/usr/bin:/bin")
            .env("NONLINEAR_HOME", self.top.join("data"))
            .env("NONLINEAR_PORT", "0")
            .stderr(fs::File::create(self.top.join("log")).unwrap());
        change(&mut command);
        let child = command.spawn().unwrap();
        let mut program = Program { child, port: 0 };
        until("it to listen", || !self.log("is listening on").is_empty());
        let line = self.log("is listening on").remove(0);
        program.port = line.rsplit(':').next().unwrap().parse().unwrap();
        program
    }

    /// The lines of its log with these words in them.
    fn log(&self, words: &str) -> Vec<String> {
        let log = fs::read_to_string(self.top.join("log")).unwrap();
        let lines = log.lines().filter(|line| line.contains(words));
        lines.map(str::to_owned).collect()
    }

    fn number(&self, sql: &str) -> i64 {
        let path = self.top.join("data/nonlinear.db");
        let flags = OpenFlags::SQLITE_OPEN_READ_ONLY;
        let database = Connection::open_with_flags(path, flags).unwrap();
        database.busy_timeout(LONG).unwrap();
        let number: Option<i64> = database.query_row(sql, [], |row| row.get(0)).unwrap();
        number.unwrap_or(0)
    }

    fn secret(&self, name: &str) -> Value {
        let text = fs::read_to_string(self.top.join("data").join(name)).unwrap();
        serde_json::from_str(&text).unwrap_or(Value::String(text))
    }
}

impl Program {
    /// What it answers to a call that has to work.
    fn call(&self, key: &str, folder: &Path, op: &Value) -> Value {
        let place = json!({ "program": "test", "folder": folder, "worktree": folder });
        call(self.port, key, &place, op)
    }

    /// Adds agents and gives each one an issue that it has claimed in its worktree.
    fn at_work(&self, place: &Place, trees: &[PathBuf]) {
        let key = place.secret("owner.key");
        let owner = |op: Value| self.call(key.as_str().unwrap(), &place.top, &op);
        owner(json!({ "owner": { "add_team": { "prefix": "TST", "name": "Test" } } }));
        for (number, tree) in trees.iter().enumerate() {
            let name = format!("agent-{number}");
            let new = json!({ "name": name, "family": "one" });
            owner(json!({ "owner": { "add_crew": new } }));
            let new = json!({ "title": name });
            let id = owner(json!({ "create": { "issue": new, "anyway": true } }));
            let keys = place.secret("keys.json");
            let key = keys[name.to_uppercase()].as_str().unwrap();
            self.call(key, tree, &json!({ "sign_on": {} }));
            self.call(key, tree, &json!({ "claim": { "id": id } }));
        }
    }
}

/// With the usual settings, in an environment that would lead git somewhere else, and
/// with a repository that would have it start a program.
#[test]
fn the_real_program_sees_files_that_change_also_after_a_crash() {
    let place = Place::new();
    let tree = place.worktree("one");
    let odd = where_git_refuses(&tree);
    let ran = place.top.join("ran");
    let monitor = place.script("monitor", &format!("echo ran >> '{}'\n", ran.display()));
    let monitor = monitor.to_str().unwrap();
    git(&tree, &["config", "core.fsmonitor", monitor]);
    assert!(!ran.exists());
    let nonsense = place.top.join("nonsense");
    let lead_astray = |command: &mut Command| {
        for name in [
            "GIT_DIR",
            "GIT_WORK_TREE",
            "GIT_INDEX_FILE",
            "GIT_COMMON_DIR",
        ] {
            command.env(name, &nonsense);
        }
        command.env("GIT_TRACE", place.top.join("trace"));
    };
    let program = place.program("", |command| {
        lead_astray(command);
        // The one here first, which writes down what it is asked.
        command.env("PATH", format!("{}:/usr/bin:/bin", place.top.display()));
    });
    // By another name of the same folder.
    let link = place.top.join("link");
    symlink(place.top.join("work"), &link).unwrap();
    program.at_work(&place, &[link.join("one")]);
    let watched = "SELECT sum(watched) FROM sessions";
    until("the watch to begin", || place.number(watched) == 1);
    let heard = "SELECT max(last_heard) FROM sessions";
    let before = place.number(heard);
    let since = Instant::now();
    fs::write(tree.join("src/main.rs"), "two").unwrap();
    until("a sign of life", || place.number(heard) > before);
    assert!(since.elapsed() < Duration::from_secs(35));
    // What git says about this one has its name in it, and goes nowhere. Once it has
    // refused, it is asked whether it answers at all, as at the start.
    fs::write(odd, "").unwrap();
    until("git to refuse", || {
        let asked = place.asked();
        let there = |one: &str| asked.iter().filter(|name| *name == one).count();
        there("./vendor/x.log") > 0 && there("./a") > 1
    });
    assert!(!ran.exists(), "git started what the repository told it to");
    assert!(!place.top.join("trace").exists());
    until("the longer limit", || place.number(watched) == 0);
    fs::write(tree.join("src/main.rs"), "three").unwrap();
    until("the shorter limit", || place.number(watched) == 1);

    // It ends in the middle of everything, as in a crash, and what it had noted stays.
    // The next one finds no git.
    drop(program);
    assert_eq!(place.log("vendor"), [] as [String; 0]);
    assert_eq!(place.number(watched), 1);
    let sign = place.number(heard);
    let program = place.program("", |command| {
        command.env("PATH", place.top.join("home"));
    });
    until("the truth to be noted", || place.number(watched) == 0);
    let runs_out = |table: &str| place.number(&format!("SELECT min(expires_at) FROM {table}"));
    let long = sign + QUIET_UNSEEN;
    // Only if starting took so long that it counts as a sleep, it is later than that.
    assert!(runs_out("sessions") >= long && runs_out("claims") >= long);
    until("why to be written down", || {
        !place.log("isn't watched: git isn't there").is_empty()
    });
    drop(program);
    let log = fs::read_to_string(place.top.join("log")).unwrap();
    assert!(!log.contains(place.top.to_str().unwrap()), "{log}");
}

/// Every watch needs open files, and a Mac can be set up to give a program only a few.
#[test]
fn too_many_worktrees_leave_room_for_everything_else() {
    let place = Place::new();
    let trees: Vec<PathBuf> = (0..12)
        .map(|number| place.worktree(&format!("deep/in/many/folders/of/its/own/{number}")))
        .collect();
    let program = place.program("ulimit -n 256;", |_| ());
    program.at_work(&place, &trees);
    until("it to say that there is no room", || {
        !place.log("no room to watch all the worktrees").is_empty()
    });
    let watched = "SELECT sum(watched) FROM sessions";
    until("the first ones to be watched", || place.number(watched) > 0);
    let count = place.number(watched);
    assert!(count < 12, "{count}");
    // As many connections as there may be, and calls that need the database.
    let many: Vec<TcpStream> = (0..100)
        .map(|_| TcpStream::connect(("127.0.0.1", program.port)).unwrap())
        .collect();
    let key = place.secret("owner.key");
    let new = json!({ "create": { "issue": { "title": "one more" }, "anyway": true } });
    program.call(key.as_str().unwrap(), &place.top, &new);
    assert_eq!(many.len(), 100);
    assert_eq!(place.log("failed"), [] as [String; 0]);
    assert_eq!(place.log("no room").len(), 1);
    // How many are left out can change after that, so it isn't said.
    let said = place.log("no room").remove(0);
    let all = "worktrees of agents. This Mac lets Nonlinear have 256 files open";
    assert!(said.ends_with(all), "{said}");
}

// ---- After a crash, with the log of the database gone ----

/// What the watches have noted.
const NOTED: &str = "SELECT count(*) FROM events WHERE kind = 'session.watch'";

impl Place {
    /// Nonlinear crashes while an agent is at work in this worktree, and then the log of its
    /// database is lost. The agent is in the database, and that its files are watched. An
    /// issue was only in the log.
    fn loses_its_log(&self, tree: &Path) {
        // Around everything, because a worktree around the home folder isn't watched.
        let user = self.dir.path().canonicalize().unwrap();
        let program = self.program("", |command| {
            command.env("HOME", user);
        });
        program.at_work(self, &[tree.to_owned()]);
        until("the watch to begin", || {
            self.number("SELECT sum(watched) FROM sessions") == 1
        });
        let data = self.top.join("data");
        let database = Connection::open(data.join("nonlinear.db")).unwrap();
        database.busy_timeout(LONG).unwrap();
        let held_up = database.query_row("PRAGMA wal_checkpoint(FULL)", [], |row| row.get(0));
        assert_eq!(held_up, Ok(0));
        drop(database);
        let new = json!({ "create": { "issue": { "title": "lost" }, "anyway": true } });
        let key = self.secret("owner.key");
        program.call(key.as_str().unwrap(), &self.top, &new);
        drop(program);
        for name in ["nonlinear.db-wal", "nonlinear.db-shm"] {
            fs::rename(data.join(name), self.top.join(name)).unwrap();
        }
    }
}

/// Does something when the start says in its log that work may be missing. It has opened the
/// database by then, and tells the owner right after that.
fn before_the_owner_is_told(what: impl Fn() + Send + Sync + 'static) -> Log {
    Log::new(move |line| {
        if line.contains("was gone or empty, so the newest work may be missing") {
            what();
        }
    })
}

/// The first round has something to note at once, because the worktree is gone. The owner
/// comes first.
#[test]
fn nothing_is_watched_before_the_owner_was_told_what_may_be_missing() {
    let place = Place::new();
    let tree = place.worktree("one");
    place.loses_its_log(&tree);
    fs::rename(&tree, place.top.join("work/moved")).unwrap();
    let noted = place.number(NOTED);
    let s = Running::start_with(&place, &Counting::as_now(), |settings| {
        settings.log = before_the_owner_is_told(|| thread::sleep(A_WHILE));
    });
    until("the first round", || place.number(NOTED) > noted);
    let newest = |kind: &str| {
        let sql = format!("SELECT max(id) FROM events WHERE kind = '{kind}'");
        one::<i64>(&s.store, &sql)
    };
    let about = "SELECT count(*) FROM asks WHERE question LIKE '%newest work may be missing%'";
    assert_eq!(place.number(about), 1);
    assert!(newest("ask.new") < newest("session.watch"));
    s.stop();
}

/// It may be another database than the one that belongs there.
#[test]
fn a_start_that_is_refused_watches_nothing() {
    let place = Place::new();
    let tree = place.worktree("one");
    place.loses_its_log(&tree);
    fs::rename(&tree, place.top.join("work/moved")).unwrap();
    let noted = place.number(NOTED);
    // The last file that a start writes before it has worked.
    let address = place.top.join("data").join(SERVER_FILE);
    fs::rename(&address, place.top.join(SERVER_FILE)).unwrap();
    fs::create_dir(&address).unwrap();
    let mut s = Running::start(&place, &Counting::as_now(), |_| ());
    let refused = s.served.take().unwrap().join().unwrap().unwrap_err();
    assert!(refused.to_string().contains(SERVER_FILE), "{refused}");
    assert_eq!(place.number(NOTED), noted);
    assert_eq!(place.number("SELECT sum(watched) FROM sessions"), 1);
}

/// What has to be told is written down in the data folder until the database has it. Here
/// that is only once the files are watched, because somebody reads.
#[test]
fn what_a_start_keeps_and_takes_away_is_no_sign_of_life() {
    let (place, tree) = Place::in_a_worktree();
    place.loses_its_log(&tree);
    let reading = Arc::new(Mutex::new(None));
    let s = Running::start_with(&place, &Counting::as_now(), |settings| {
        let (reading, data) = (Arc::clone(&reading), place.top.join("data"));
        settings.log = before_the_owner_is_told(move || {
            let other = Connection::open(data.join("nonlinear.db")).unwrap();
            let begin = "BEGIN; SELECT count(*) FROM teams;";
            other.execute_batch(begin).unwrap();
            *reading.lock().unwrap() = Some(other);
        });
        settings.every = Duration::from_millis(50);
        settings.watching.user = None;
    });
    let a = Agent {
        crew: one(&s.store, "SELECT crew_id FROM sessions"),
        session: one(&s.store, "SELECT id FROM sessions"),
    };
    s.hears_of_nothing_but(&tree.join("src/main.rs"), &a);
    s.has_seen_all(&place, &tree);
    let before = s.heard(&a);
    s.passes(MINUTE);
    let note = place.top.join("data/before-start/to-tell.json");
    assert!(note.exists());
    drop(reading.lock().unwrap().take());
    until("the note to go", || !note.exists());
    s.has_seen_all(&place, &tree);
    assert_eq!(s.heard(&a), before);
    let asked = place.asked();
    assert!(
        !asked.iter().any(|name| name.contains("data/")),
        "{asked:?}"
    );
    s.stop();
}

/// It can be in the middle of everything when the server stops. If it noted something once
/// the log is in the database, that would be in a new log, and the next start would find one
/// although Nonlinear stopped in order.
#[test]
fn a_round_that_goes_on_after_the_server_notes_nothing() {
    let place = Place::new();
    let (clock, tree) = (Arc::default(), place.worktree("one"));
    let (stands, stood) = mpsc::channel();
    let (goes_on, may_go_on) = mpsc::channel::<()>();
    let may_go_on = Mutex::new(may_go_on);
    let s = Running::start_with(&place, &clock, |settings| {
        settings.log = Log::new(move |line| {
            // A round says this before it notes it.
            if line.contains("isn't watched") {
                stands.send(()).unwrap();
                let _ = may_go_on.lock().unwrap().recv();
            }
        });
    });
    let a = s.at_work("agent-a", &tree);
    s.watches(&[&a]);
    fs::rename(&tree, place.top.join("work/moved")).unwrap();
    stood.recv_timeout(LONG).unwrap();
    let store = s.stop_serving();
    drop(goes_on);
    wait_for_the_last_hold(&store);
    let log = fs::metadata(place.top.join("data/nonlinear.db-wal"));
    assert_eq!(log.map_or(0, |log| log.len()), 0);
    assert_eq!(one::<i64>(&store, "SELECT watched FROM sessions"), 1);
    drop(store);

    // The next one finds nothing to say, and notes it.
    let s = Running::start(&place, &clock, |_| ());
    assert_eq!(*s.store.found(), Found::default());
    until("the truth to be noted", || !s.is_watched(&a));
    s.stop();
}
