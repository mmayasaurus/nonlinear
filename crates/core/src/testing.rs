//! A test bench: a real database in a temporary folder, with a clock the test
//! controls.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::collections::{BTreeMap, BTreeSet};
use std::fs::{self, Permissions};
use std::io::ErrorKind;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::process::{Command, ExitStatus, Stdio};
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, OnceLock, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

use nonlinear_wire::Place;
use rusqlite::Connection;
use tempfile::TempDir;
use uuid::Uuid;

use crate::backup_make::DATABASE;
pub use crate::disk::nothing_waits_for_the_disk;
pub use crate::disk_look::stand_in::{Hangs, a_disk_that_hangs};
use crate::edit::{Purpose, edit_in};
use crate::{
    Actor, Clock, CoreError, Ctx, Edit, Had, Home, Ms, NewCrew, NewIssue, Rows, ShownInTrash,
    SignOn, Spot, Store, TrashId, Tx,
};

/// A file that only a chat names.
pub fn chat_with_file(store: &Store, content: &[u8]) -> (i64, String) {
    use crate::{AiProgram, ChatPlace, NewChat, NewChatFile};

    let new = NewChat {
        place: ChatPlace::Account {
            program: AiProgram::ALL[0],
            account: None,
        },
        model: "model-a".into(),
    };
    let chat = store.chat_new(&owner_ctx(), &new).unwrap();
    let (sha, _) = store.save_blob(&owner_ctx(), content).unwrap();
    let file = NewChatFile {
        name: "notes.txt".into(),
        sha: sha.clone(),
    };
    store.chat_say(&owner_ctx(), chat, "", &[file]).unwrap();
    (chat, sha)
}

/// The name of what `draft_with_file` keeps.
pub const FILE_DRAFT: &str = "draft.new-1.picks";

/// A draft of a new issue that has this file, as the window keeps one, in the place of the one
/// before it. Gives back the hash of the file. `put_draft_away` ends it.
pub fn draft_with_file(store: &Store, content: &[u8]) -> String {
    let (sha, _) = store.save_blob(&owner_ctx(), content).unwrap();
    let text = format!("team TST\nfile {sha} my notes.txt");
    keep_draft(store, serde_json::json!({ "from": "", "text": text }));
    sha
}

pub fn put_draft_away(store: &Store) {
    keep_draft(store, serde_json::Value::Null);
}

fn keep_draft(store: &Store, value: serde_json::Value) {
    let there = store.drafts_named(&[FILE_DRAFT.into()]).unwrap();
    let there = there.first().and_then(|draft| draft.value["text"].as_str());
    store
        .set_draft(&owner_ctx(), FILE_DRAFT, there, value, None)
        .unwrap();
}

/// A clock that moves only when told to.
pub struct TestClock {
    now: AtomicI64,
    awake: AtomicI64,
    elapsed: AtomicI64,
}

impl TestClock {
    pub fn new() -> TestClock {
        TestClock {
            now: AtomicI64::new(1_700_000_000_000),
            awake: AtomicI64::new(0),
            elapsed: AtomicI64::new(0),
        }
    }

    /// Moves the time on, or back if negative.
    pub fn advance(&self, ms: Ms) {
        self.awake.fetch_add(ms.max(0), Ordering::SeqCst);
        self.sleep(ms);
    }

    pub fn sleep(&self, ms: Ms) {
        self.elapsed.fetch_add(ms.max(0), Ordering::SeqCst);
        self.now.fetch_add(ms, Ordering::SeqCst);
    }

    pub fn set(&self, at: Ms) {
        self.now.store(at, Ordering::SeqCst);
    }
}

impl Default for TestClock {
    fn default() -> Self {
        TestClock::new()
    }
}

impl Clock for TestClock {
    fn elapsed(&self) -> (Ms, Ms) {
        (
            self.awake.load(Ordering::SeqCst),
            self.elapsed.load(Ordering::SeqCst),
        )
    }

    fn now(&self) -> Ms {
        self.now.load(Ordering::SeqCst)
    }
}

/// How long a first start may take. Nothing is measured while it goes on.
const FIRST_START: Duration = Duration::from_secs(2 * 60);

/// A linked worktree for a stand-in, with both references but no git process.
pub fn linked_worktree(home: &Path) -> PathBuf {
    let root = home.canonicalize().unwrap();
    let tree = root.join("work");
    let git = root.join(".git/worktrees/one");
    fs::create_dir_all(&git).unwrap();
    fs::create_dir(&tree).unwrap();
    fs::write(git.join("commondir"), "../..").unwrap();
    fs::write(git.join("gitdir"), tree.join(".git").to_str().unwrap()).unwrap();
    fs::write(tree.join(".git"), format!("gitdir: {}", git.display())).unwrap();
    tree
}

/// Writes a shell script that a test or the server starts, such as one in the place of git,
/// and starts it once. macOS looks at a new script when it is started for the first time. On
/// a busy Mac that takes seconds, sometimes more than the server waits for an answer. This
/// first start does nothing: it ends before the first of `lines`. One that is there by that
/// name is replaced in one step, so a server that runs meanwhile finds the old or the new one.
pub fn stand_in(script: &Path, lines: &str) {
    let ends = r#"[ -z "$NONLINEAR_FIRST_START" ] || exit 0"#;
    // Written under another name: a program that is still open for writing can't be started.
    let new = script.with_extension("new");
    fs::write(&new, format!("#!/bin/sh\n{ends}\n{lines}\n")).unwrap();
    fs::set_permissions(&new, Permissions::from_mode(0o755)).unwrap();
    let mut first = Command::new(&new);
    first
        .env("NONLINEAR_FIRST_START", "1")
        .stdout(Stdio::null());
    let ended = first_start(&mut first);
    assert!(ended.success(), "{}: {ended}", script.display());
    fs::rename(new, script).unwrap();
}

/// Gives back a program that cargo has just built, `non` or the server, once it has been
/// started in this test program. It is new to macOS too. So every test that starts such a
/// program gets its path from here.
pub fn built(program: &'static str) -> &'static str {
    static STARTED: Mutex<BTreeSet<&str>> = Mutex::new(BTreeSet::new());
    // Held while it starts, so that no other test measures anything meanwhile.
    let mut started = STARTED.lock().unwrap_or_else(PoisonError::into_inner);
    if !started.contains(program) {
        // `non` says its version and the server how it is used. Neither opens anything, and
        // with no surroundings neither could.
        let mut first = Command::new(program);
        first
            .arg("--version")
            .env_clear()
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        // Both server builds end in "-server". They report usage with exit code 1.
        let expected = if program.ends_with("-server") { 1 } else { 0 };
        let ended = first_start(&mut first);
        assert_eq!(ended.code(), Some(expected), "{program}: {ended}");
        started.insert(program);
    }
    program
}

/// Starts a program and waits for its end. It gets nothing to read.
fn first_start(program: &mut Command) -> ExitStatus {
    let name = program.get_program().to_string_lossy().into_owned();
    program.stdin(Stdio::null());
    let since = Instant::now();
    let mut child = loop {
        match program.spawn() {
            Ok(child) => break child,
            // Linux doesn't start a file that is open for writing. This one was closed, but a
            // program that another test started in the same moment can still hold it.
            Err(why)
                if why.kind() == ErrorKind::ExecutableFileBusy && since.elapsed() < FIRST_START =>
            {
                thread::sleep(Duration::from_millis(5));
            }
            Err(why) => panic!("{name} couldn't be started: {why}"),
        }
    };
    loop {
        if let Some(ended) = child.try_wait().expect("how the first start is doing") {
            return ended;
        }
        if since.elapsed() >= FIRST_START {
            let _ = child.kill();
            let _ = child.wait();
            panic!("waited two minutes for the first start of {name}, which should end at once");
        }
        thread::sleep(Duration::from_millis(5));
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

    /// A bench with nothing in it. The database was there before, as at most starts. A test of
    /// how one begins opens a folder of its own.
    pub fn empty() -> Bench {
        let dir = TempDir::new().expect("a temporary folder");
        fs::write(dir.path().join(DATABASE), empty_database()).expect("a database");
        let clock = Arc::new(TestClock::new());
        let home = Home::open(dir.path()).expect("the folder opens");
        let store = Store::open(home, clock.clone()).expect("the store opens");
        store.start_worked().expect("the start works");
        Bench { store, clock, dir }
    }

    /// The same as `new`, but nothing waits for the disk. For every test that doesn't ask what is
    /// left after a power cut: waiting for the disk takes most of the time of a test that saves.
    pub fn quick() -> Bench {
        let bench = Bench::empty();
        bench
            .store
            .with_writer(|c| {
                c.pragma_update(None, "synchronous", "OFF")?;
                Ok(c.pragma_update(None, "fullfsync", false)?)
            })
            .expect("the settings");
        bench
            .store
            .add_team(&owner_ctx(), "TST", "Test")
            .expect("a team");
        bench
    }

    /// Fills team `TST`, which has to be empty, as a long time of work would: with
    /// this many issues that are open or were finished in the last two weeks, a fifth
    /// as many older ones, and what hangs on them. Ten agents hold one in 25.
    ///
    /// It goes around every rule, or it would take minutes. So nothing of it is found
    /// by searching, and no history says how it came about in full.
    pub fn fill(&self, issues: i64) -> Vec<Agent> {
        let agents = self.ten_agents();
        self.store
            .write(&owner_ctx(), "fill", &issues, |tx| {
                Ok(fill(tx.conn, tx.now, issues)?)
            })
            .expect("the bench is filled");
        agents
    }

    /// `agent-a` to `agent-j`, whom `fill` needs.
    pub fn ten_agents(&self) -> Vec<Agent> {
        let agents = ('a'..='j').map(|letter| self.agent(&format!("agent-{letter}"), "one"));
        agents.collect()
    }

    /// A feature in team `TST`, created by the owner. Gives back its ID. Tests
    /// reuse titles, so it is filed even if it looks like a duplicate.
    pub fn issue(&self, title: &str) -> String {
        let new = NewIssue {
            fields: Vec::new(),
            team: Some("TST".into()),
            title: title.into(),
            description: String::new(),
            kind: Some("feature".into()),
            area: None,
            priority: 0,
            project: None,
            milestone: None,
            parent: None,
            labels: Vec::new(),
            done_means: Vec::new(),
            touches: Vec::new(),
            outside: false,
            status: None,
            owners: Vec::new(),
            cycle: None,
            estimate: None,
            starts_on: None,
            due_on: None,
            files: Vec::new(),
        };
        self.store
            .create_issue(&owner_ctx(), new, true)
            .expect("an issue")
    }

    /// Who has an issue, as its card shows it: what the owner sends along with a change that
    /// ends the claim.
    pub fn shown(&self, id: &str) -> Option<Had> {
        let page = self.store.rows(Rows::These(vec![id.into()])).ok()?;
        let claim = page.rows.first()?.claim.clone()?;
        Some(Had {
            crew: claim.crew,
            since: claim.since,
        })
    }

    /// The same for several issues, by their IDs. Those that nobody has are left out.
    pub fn shown_all(&self, ids: &[String]) -> BTreeMap<String, Had> {
        let shown = |id: &String| Some((id.clone(), self.shown(id)?));
        ids.iter().filter_map(shown).collect()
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
        self.clock.sleep(ms);
    }
}

/// Build an older test database from the same ordered steps the app uses, including Rust steps.
pub fn make_tables(conn: &mut Connection, version: usize) {
    crate::table_files::bring_up_to_date(conn, &crate::store::MIGRATIONS[..version]).unwrap();
}

/// The file of a database that has nothing but its tables. Making one takes longer than most
/// tests, so each program makes one, when it first needs it, and every bench begins with a copy.
fn empty_database() -> &'static [u8] {
    static MADE: OnceLock<Vec<u8>> = OnceLock::new();
    MADE.get_or_init(|| {
        let dir = TempDir::new().expect("a temporary folder");
        let home = Home::open(dir.path()).expect("the folder opens");
        let store = Store::open(home, Arc::new(TestClock::new())).expect("the store opens");
        store.start_worked().expect("the start works");
        // Nothing is left beside it, or a copy of this one file would lack that.
        store.close().expect("all of it is in the database");
        fs::read(dir.path().join(DATABASE)).expect("the database")
    })
}

/// What `Bench::fill` does once its agents are there. Each table as one statement, in which `i`
/// counts from 0.
pub fn fill(conn: &Connection, now: Ms, issues: i64) -> rusqlite::Result<()> {
    const WORDS: &str = "Some words that somebody wrote about this. ";
    let all = issues + issues / 5;
    let (description, comment) = (WORDS.repeat(50), WORDS.repeat(10));
    let team = "(SELECT id FROM teams WHERE prefix = 'TST')";
    let crew = "(SELECT min(id) FROM crew) + i % 10";
    let rows: [(i64, &str, String); 19] = [
        (
            12,
            "labels(id, team_id, grp, pick_one, name)",
            format!("i + 1, {team}, iif(i < 4, 'Group', NULL), i < 4, 'label ' || i"),
        ),
        (
            3,
            "projects(id, team_id, name)",
            format!("i + 1, {team}, 'project ' || i"),
        ),
        (
            all,
            "issues(id, team_id, number, title, description, type, area, status_id, board_order,
                 priority, project_id, parent_id, touches, due_on, stuck_reason, created_by,
                 created_at, updated_at, status_since, finished_at)",
            format!(
                "i + 1, {team}, i + 1, 'An issue with the number ' || (i + 1), '{description}',
                 'feature', 'area ' || (i % 20),
                 (SELECT id FROM statuses WHERE team_id = {team} AND kind = CASE
                     WHEN i >= {issues} OR i % 10 = 0 THEN 'done' WHEN i % 10 < 3 THEN 'backlog'
                     WHEN i % 10 < 5 THEN 'todo' WHEN i % 10 < 7 THEN 'progress'
                     WHEN i % 10 = 7 THEN 'review' WHEN i % 10 = 8 THEN 'needs_check'
                     ELSE 'canceled' END),
                 -i, i % 5, iif(i % 4 = 0, NULL, i % 4), iif(i % 10 = 3, i - 1, NULL),
                 json_array('src/part-' || (i % 97) || '/a.rs', 'docs/' || i || '.md'),
                 iif(i % 8 = 0, '2023-12-24', NULL), iif(i % 40 = 6, 'No idea.', NULL), 'owner',
                 {now} - i * 60000, {now} - i * 1000, {now} - i * 60000,
                 CASE WHEN i >= {issues} THEN {now} - 20 * 86400000 - i * 60000
                      WHEN i % 10 IN (0, 9) THEN {now} - i % 13 * 86400000 END"
            ),
        ),
        (
            all * 3,
            "issue_labels(issue_id, label_id)",
            "i / 3 + 1, (i / 3 + i % 3 * 4) % 12 + 1".into(),
        ),
        (
            all * 3,
            "done_means(issue_id, position, text, met_at)",
            format!("i / 3 + 1, i % 3, 'This works.', iif(i % 3 = 0, {now}, NULL)"),
        ),
        (
            all / 2,
            "issue_owners(issue_id, crew_id)",
            format!("i * 2 + 1, iif(i % 3 = 0, NULL, {crew})"),
        ),
        (
            all / 7,
            "relations(from_id, to_id, kind)",
            "i * 7 + 1, i * 7 + 2, 'blocks'".into(),
        ),
        (
            all / 10,
            "asks(issue_id, crew_id, question, asked_at, answer, answered_at, closed_at)",
            format!(
                "i * 10 + 4, {crew}, 'Which one?', {now}, iif(i % 2, 'This one.', NULL),
                 iif(i % 2, {now}, NULL), iif(i % 2, {now}, NULL)"
            ),
        ),
        (
            all / 3,
            "attachments(id, issue_id, name)",
            "i + 1, i * 3 + 1, 'picture.png'".into(),
        ),
        (
            all / 3,
            "attachment_versions(attachment_id, version, sha, size, author, at)",
            format!("i + 1, 1, printf('%064x', i), 1000, 'owner', {now}"),
        ),
        (
            all * 4,
            "comments(id, issue_id, author, body, at)",
            format!("i + 1, i / 4 + 1, 'owner', '{comment}', {now}"),
        ),
        (
            all * 2,
            "claims(issue_id, kind, crew_id, session_id, started_at, last_heard, last_moved,
                 expires_at, ended_at, end_reason)",
            format!(
                "i / 2 + 1, 'work', {crew}, (SELECT id FROM sessions WHERE crew_id = {crew}),
                 {now} - 2, {now} - 1, {now} - 1, {now}, {now} - 1, 'unclaimed'"
            ),
        ),
        (
            1,
            "repos(id, github_id, name)",
            "1, 5, 'somebody/something'".into(),
        ),
        (1, "repo_teams", format!("{team}, 1, 0")),
        // The second of each two is about the same issue.
        (
            all * 2,
            "pull_requests(id, repo_id, number, title, branch, state, into_default, commit_id,
                 updated_at)",
            "i + 1, 1, i + 1, 'A title of a pull request', 'tst-' || (i / 2 + 1),
             iif(i % 3, 'merged', 'open'), 1, printf('%040x', i), i"
                .into(),
        ),
        (
            all * 2,
            "issue_pulls(issue_id, pull_id)",
            "i / 2 + 1, i + 1".into(),
        ),
        // One issue in progress and one that needs a check, in every 50.
        (
            issues / 25,
            "claims(issue_id, kind, crew_id, session_id, started_at, last_heard, last_moved,
                 expires_at)",
            format!(
                "i / 2 * 50 + iif(i % 2, 9, 6), iif(i % 2, 'check', 'work'), {crew},
                 (SELECT id FROM sessions WHERE crew_id = {crew}), {now}, {now}, {now},
                 {now} + 1800000"
            ),
        ),
        (
            all * 4,
            "events(at, actor, kind, issue_id, before, after)",
            format!(
                "{now}, 'owner', 'comment.add', i / 4 + 1, 'null', json_object('comment', i + 1)"
            ),
        ),
        (
            all * 5,
            "events(at, actor, kind, issue_id, before, after)",
            format!(
                "{now}, 'owner', 'issue.status', i / 5 + 1,
                 '{{\"status\":\"Backlog\",\"kind\":\"backlog\"}}',
                 '{{\"status\":\"To do\",\"kind\":\"todo\"}}'"
            ),
        ),
    ];
    for (count, table, values) in rows {
        conn.execute(
            &format!(
                "WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i + 1 < {count})
                 INSERT INTO {table} SELECT {values} FROM n"
            ),
            [],
        )?;
    }
    conn.execute(
        "UPDATE teams SET next_number = ?1 WHERE prefix = 'TST'",
        [all + 1],
    )?;
    Ok(())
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
        settings: None,
    })
}

impl Default for Bench {
    fn default() -> Self {
        Bench::new()
    }
}

/// Takes back what one event did, with the edit that its two sides make, as undo does it:
/// inside a change, one event after the other, the last one first.
pub fn take_back(tx: &Tx, event: i64, back: &Edit) -> Result<(), CoreError> {
    let purpose = Purpose::TakeBack { event, since: None };
    edit_in(tx, std::slice::from_ref(back), purpose)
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

/// These things in the trash as the list shows them now, for removing them for good. One that
/// isn't there has no number.
pub fn shown(store: &Store, these: &[TrashId]) -> Vec<ShownInTrash> {
    let items = store.trashed().expect("the trash").items;
    let one = |one: &TrashId| {
        let mut there = items.iter().filter(|item| item.kind == one.kind);
        let there = there.find(|item| item.id == one.id);
        ShownInTrash {
            kind: one.kind,
            id: one.id.clone(),
            event: there.map_or(0, |item| item.event),
            shared_projects: there
                .map(|item| item.shared_projects.clone())
                .unwrap_or_default(),
        }
    };
    these.iter().map(one).collect()
}

/// As long as this is kept, the store takes a backup to be under way, and starts no other.
pub fn hold_backups(store: &Store) -> MutexGuard<'_, ()> {
    store.running.hold_the_first()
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
