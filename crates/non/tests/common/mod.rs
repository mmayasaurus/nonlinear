//! A real server on a free port, and `non` as an agent runs it.
#![allow(clippy::unwrap_used, clippy::expect_used, dead_code)]

pub mod events;
pub mod fake;
pub mod mcp;

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex, Weak};
use std::time::{Duration, Instant};

use nonlinear_core::testing::{built, owner_ctx};
use nonlinear_core::{CoreError, Home, Store, SystemClock};
use nonlinear_server::{Log, Places, Settings, Window, listen, serve_until};
use nonlinear_wire::{SERVER_FILE, ServerFile, name_key};
use serde_json::{Value, json};
use tempfile::TempDir;
use tokio::runtime::Runtime;
use tokio::sync::oneshot;
use tokio::task::JoinHandle;

/// The message that has to be exactly this.
pub const NOT_RUNNING: &str =
    "Nonlinear isn't running. Carry on with your work and try again later.\n";

/// A server that runs in this process, on a data folder of its own.
pub struct Server {
    pub store: Arc<Store>,
    pub home: PathBuf,
    stop: Option<oneshot::Sender<()>>,
    serving: Option<JoinHandle<()>>,
    runtime: Option<Runtime>,
    // Last, when nothing uses it any more.
    dir: TempDir,
}

fn is_a_backup(window: &Window) -> bool {
    matches!(window.copy, nonlinear_wire::CopyKind::Backup { .. })
}

/// Whether a server answers at this port.
fn answers(port: u16) -> bool {
    use std::io::{Read, Write};
    let Ok(mut to) = std::net::TcpStream::connect(("127.0.0.1", port)) else {
        return false;
    };
    let _ = to.set_read_timeout(Some(Duration::from_secs(2)));
    let ask =
        format!("GET /v1/health HTTP/1.1\r\nhost: 127.0.0.1:{port}\r\nconnection: close\r\n\r\n");
    to.write_all(ask.as_bytes()).is_ok() && to.read(&mut [0; 1]).is_ok_and(|read| read == 1)
}

impl Server {
    pub fn start() -> Server {
        Server::on(TempDir::new().unwrap())
    }

    /// On a folder that a server may have run on before.
    pub fn on(dir: TempDir) -> Server {
        Server::with(dir, None)
    }

    /// The same, with Nonlinear's window or without.
    pub fn with(dir: TempDir, window: Option<Window>) -> Server {
        // So that no test ever looks for an agent's name further up.
        fs::write(dir.path().join(".fleet-agent"), "").unwrap();
        let home = dir.path().canonicalize().unwrap().join("data");
        let store = Store::open(Home::open(&home).unwrap(), Arc::new(SystemClock)).unwrap();
        let store = Arc::new(store);
        // Most tests are about what comes after a yes, and name an agent by a file as if there
        // had been one. So this is said here, whatever it is at first. `new_folders.rs` is about
        // the question, and turns it on.
        store.ask_about_folders(&owner_ctx(), false).unwrap();
        let runtime = Runtime::new().unwrap();
        let (stop, stopped) = oneshot::channel();
        let (served, listener) = (Arc::clone(&store), runtime.block_on(listen(0)).unwrap());
        let port = listener.local_addr().unwrap().port();
        // A backup that is looked into says in no file where it listens.
        let is_hidden = matches!(&window, Some(window) if is_a_backup(window));
        let settings = Settings {
            log: Log::new(|_| ()),
            window,
            // Nothing of anybody's is in there.
            places: Some(Places::under(&dir.path().join("owner"))),
            ..Settings::default()
        };
        let serving = runtime.spawn(async move {
            let asked = async {
                let _ = stopped.await;
            };
            serve_until(served, listener, settings, asked)
                .await
                .unwrap();
        });
        let since = Instant::now();
        while !(home.join(SERVER_FILE).exists() || is_hidden && answers(port)) {
            assert!(!serving.is_finished(), "it doesn't start");
            assert!(
                since.elapsed() < Duration::from_secs(60),
                "it doesn't come up"
            );
            std::thread::sleep(Duration::from_millis(2));
        }
        Server {
            store,
            home,
            stop: Some(stop),
            serving: Some(serving),
            runtime: Some(runtime),
            dir,
        }
    }

    pub fn stop(mut self) -> TempDir {
        self.halt();
        // A round that waits for the disk can still be at work, and until it ends no other
        // server can have the folder.
        let since = Instant::now();
        while Arc::strong_count(&self.store) > 1 {
            let waited = since.elapsed();
            assert!(waited < Duration::from_secs(60), "somebody holds the store");
            std::thread::sleep(Duration::from_millis(5));
        }
        // It has nothing in it by now but what the test needs.
        std::mem::replace(&mut self.dir, TempDir::new().unwrap())
    }

    fn halt(&mut self) {
        drop(self.stop.take());
        if let (Some(serving), Some(runtime)) = (self.serving.take(), self.runtime.take()) {
            let _ = runtime.block_on(serving);
            runtime.shutdown_background();
        }
    }

    pub fn file(&self) -> ServerFile {
        ServerFile::read(&self.home).unwrap()
    }

    /// Does something as the owner, through the door.
    pub fn owner(&self, op: Value) -> Value {
        let key = fs::read_to_string(self.home.join("owner.key")).unwrap();
        let call = json!({
            "request_id": uuid::Uuid::new_v4(),
            "place": { "program": "test", "folder": self.home },
            "op": op,
        });
        let at = format!("http://127.0.0.1:{}/v1/call", self.file().port);
        let mut answer = ureq::post(at)
            .header("Authorization", format!("Bearer {key}"))
            .send(call.to_string())
            .unwrap_or_else(|error| panic!("{op}: {error}"));
        let text = answer.body_mut().read_to_string().unwrap();
        serde_json::from_str::<Value>(&text).unwrap()["ok"].clone()
    }

    /// What stands for the owner's home folder.
    pub fn owners_home(&self) -> PathBuf {
        self.dir.path().join("owner")
    }

    /// A folder in which nobody has said who works there.
    pub fn folder(&self, name: &str) -> PathBuf {
        let folder = self
            .dir
            .path()
            .canonicalize()
            .unwrap()
            .join("work")
            .join(name);
        fs::create_dir_all(&folder).unwrap();
        folder
    }
}

impl Drop for Server {
    fn drop(&mut self) {
        self.halt();
    }
}

/// The server that the tests of one file share for as long as one of them runs.
static SHARED: Mutex<Weak<Server>> = Mutex::new(Weak::new());
/// How many teams there are in it.
static TEAMS: AtomicU32 = AtomicU32::new(0);

/// A team with its own agents and issues on the shared server. A test writes `TST`
/// and `agent-a`, and gets to read them, whatever they are called really. So no
/// test sees what another one does.
pub struct Team {
    pub server: Arc<Server>,
    number: u32,
}

impl Team {
    pub fn new() -> Team {
        let server = {
            let mut shared = SHARED.lock().unwrap();
            shared.upgrade().unwrap_or_else(|| {
                let server = Arc::new(Server::start());
                *shared = Arc::downgrade(&server);
                server
            })
        };
        Team::on(server)
    }

    pub fn on(server: Arc<Server>) -> Team {
        let number = 100 + TEAMS.fetch_add(1, Ordering::Relaxed);
        let team = Team { server, number };
        let prefix = team.real("TST");
        team.server
            .store
            .add_team(&owner_ctx(), &prefix, "Test")
            .unwrap();
        team
    }

    /// As it is called in the database. What is so already stays.
    pub fn real(&self, text: &str) -> String {
        let mut real = String::new();
        let mut rest = text;
        while let Some(at) = rest.find(['T', 'a', 'A']) {
            let (before, from) = rest.split_at(at);
            real.push_str(before);
            let names = ["TST", "agent-a", "agent-b", "agent-c", "AGENT-A", "AGENT-B"];
            let name = names.into_iter().find(|name| from.starts_with(name));
            let (name, after) = from.split_at(name.map_or(1, str::len));
            real.push_str(name);
            let whole = !after.starts_with(|c: char| c.is_alphanumeric());
            if name.len() > 1 && whole {
                real.push_str(&self.number.to_string());
            }
            rest = after;
        }
        real + rest
    }

    /// The name of a run as this team's programs say it. Every test calls its runs "run-1"
    /// and the like, and the server tells whose a run is by its name alone, whatever the
    /// team. What is so already stays.
    pub fn run(&self, name: &str) -> String {
        let own = format!("@{}", self.number);
        match name.ends_with(&own) {
            true => name.into(),
            false => format!("{name}{own}"),
        }
    }

    /// As the test calls it.
    pub fn plain(&self, text: &str) -> String {
        let mut text = text.to_owned();
        for name in ["TST", "agent-a", "agent-b", "agent-c"] {
            text = text.replace(&format!("{name}{}", self.number), name);
        }
        text
    }

    /// Something the owner does.
    pub fn owner(&self, op: Value) -> Value {
        let op = serde_json::from_str(&self.real(&op.to_string())).unwrap();
        let done = self.server.owner(op);
        serde_json::from_str(&self.plain(&done.to_string())).unwrap()
    }

    /// Who the owner sees on an issue before ending its claim.
    pub fn shown(&self, id: &str) -> Value {
        let issue = self.owner(json!({ "view": { "id": id } }));
        let claim = &issue["claim"];
        if claim.is_null() {
            return Value::Null;
        }
        json!({ "crew": claim["crew"], "since": claim["since"] })
    }

    /// Adds an agent that works in this team only, in a folder of its own. Its model
    /// family has the same name.
    pub fn agent(&self, name: &str) -> Agent<'_> {
        self.owner(json!({ "owner": { "add_crew": {
            "name": name, "family": name, "teams": ["TST"],
        } } }));
        Agent {
            team: self,
            name: Some(name.into()),
            folder: self.server.folder(&self.real(name)),
            vars: Vec::new(),
        }
    }

    /// Somebody who doesn't say who it is.
    pub fn nobody(&self) -> Agent<'_> {
        Agent {
            team: self,
            name: None,
            folder: self.server.folder(&format!("nobody {}", self.number)),
            vars: Vec::new(),
        }
    }

    /// An issue of the owner's, ready to be worked on.
    pub fn issue(&self, title: &str) -> String {
        self.issue_with(json!({ "title": title }))
    }

    pub fn issue_with(&self, mut issue: Value) -> String {
        issue["team"] = json!("TST");
        let id = self.owner(json!({ "create": { "issue": issue, "anyway": true } }));
        let id = id.as_str().unwrap().to_owned();
        self.server
            .store
            .set_status(&owner_ctx(), &self.real(&id), "todo")
            .unwrap();
        id
    }

    pub fn key_of(&self, name: &str) -> String {
        let keys = fs::read_to_string(self.server.home.join("keys.json")).unwrap();
        let keys: Value = serde_json::from_str(&keys).unwrap();
        keys[name_key(&self.real(name))].as_str().unwrap().into()
    }
}

/// The variables in which a program says which run it is.
const RUNS: [&str; 4] = [
    "NONLINEAR_SESSION",
    "CLAUDE_CODE_SESSION_ID",
    "CODEX_SESSION_ID",
    "CODEX_THREAD_ID",
];

/// Somebody in a folder who types `non`.
#[derive(Clone)]
pub struct Agent<'a> {
    pub team: &'a Team,
    pub name: Option<String>,
    pub folder: PathBuf,
    /// What else is in the environment.
    pub vars: Vec<(String, String)>,
}

/// What came of a command.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Said {
    pub code: Option<i32>,
    pub out: String,
    pub err: String,
}

/// Does something that a backup of the server's own can be in the way of, until none is.
/// The server makes one soon after its start.
pub fn when_no_backup_runs<T>(mut work: impl FnMut() -> Result<T, CoreError>) -> T {
    let since = Instant::now();
    loop {
        match work() {
            Err(why) if why.to_string().contains("A backup is already running") => {
                assert!(since.elapsed() < Duration::from_secs(60), "{why}");
                std::thread::sleep(Duration::from_millis(20));
            }
            other => return other.unwrap(),
        }
    }
}

/// Where `non` is. Every test that starts it asks here, see [`built`].
pub fn program() -> &'static str {
    built(env!("CARGO_BIN_EXE_non"))
}

/// `non` with an empty environment, so that nothing of whoever runs the tests has
/// a say: no agent's name, no data folder and no proxy.
pub fn non(home: &Path, folder: &Path) -> Command {
    let mut command = Command::new(program());
    command
        .env_clear()
        .env("HOME", folder)
        .env("TZ", "America/New_York")
        .env("NONLINEAR_HOME", home)
        .current_dir(folder)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    command
}

/// Runs a command to its end, with something on its standard input.
pub fn run(mut command: Command, input: Option<&[u8]>) -> Said {
    if input.is_some() {
        command.stdin(Stdio::piped());
    }
    let mut child: Child = command.spawn().unwrap();
    let writing = input.map(|input| {
        let (mut stdin, input) = (child.stdin.take().unwrap(), input.to_vec());
        // It may not want all of it.
        std::thread::spawn(move || drop(stdin.write_all(&input)))
    });
    let output = child.wait_with_output().unwrap();
    if let Some(writing) = writing {
        writing.join().unwrap();
    }
    Said {
        code: output.status.code(),
        out: String::from_utf8(output.stdout).unwrap(),
        err: String::from_utf8(output.stderr).unwrap(),
    }
}

impl Agent<'_> {
    /// The name and number a run inherited before the owner gave that name to someone else.
    pub fn after_rename(&self) -> Self {
        let id = self.ok(&["whoami"])["crew"].clone();
        let folder = nonlinear_wire::FolderId::of(&self.team.server.home).unwrap();
        let run = self.with(
            "NONLINEAR_CREW",
            &json!([folder, id, "AGENT-A"]).to_string(),
        );
        self.team
            .owner(json!({"owner":{"rename_crew":{"id":id,"name":"agent-b"}}}));
        self.team.owner(
            json!({"owner":{"add_crew":{"name":"agent-a","family":"agent-a","teams":["TST"]}}}),
        );
        run
    }

    pub fn with(&self, name: &str, value: &str) -> Self {
        let mut agent = self.clone();
        agent.vars.push((name.into(), self.team.real(value)));
        agent
    }

    pub fn at(&self, folder: &Path) -> Self {
        Agent {
            folder: folder.into(),
            ..self.clone()
        }
    }

    pub fn command(&self, words: &[&str]) -> Command {
        let mut command = non(&self.team.server.home, &self.folder);
        if let Some(name) = &self.name {
            command.env("NONLINEAR_AGENT", self.team.real(name));
        }
        for (name, value) in &self.vars {
            match RUNS.contains(&name.as_str()) {
                true => command.env(name, self.team.run(value)),
                false => command.env(name, value),
            };
        }
        command.args(words.iter().map(|word| self.team.real(word)));
        command
    }

    pub fn non(&self, words: &[&str]) -> Said {
        self.non_with(words, None)
    }

    pub fn non_with(&self, words: &[&str], input: Option<&[u8]>) -> Said {
        // What a program says to its hook names the run too.
        let event = input.filter(|_| words.first() == Some(&"hook"));
        let event = event.and_then(|event| serde_json::from_slice::<Value>(event).ok());
        let named = event.and_then(|mut event| {
            let run = self.team.run(event.get("session_id")?.as_str()?);
            event["session_id"] = json!(run);
            Some(event.to_string().into_bytes())
        });
        let input = named.as_deref().or(input);
        let Said { code, out, err } = run(self.command(words), input);
        Said {
            code,
            out: self.team.plain(&out),
            err: self.team.plain(&err),
        }
    }

    /// What a command prints that has to work.
    pub fn does(&self, words: &[&str]) -> String {
        let said = self.non(words);
        assert_eq!(
            (said.code, said.err.as_str()),
            (Some(0), ""),
            "{words:?}: {said:?}"
        );
        said.out
    }

    /// What a command prints that has to fail with this exit code.
    pub fn fails(&self, code: i32, words: &[&str]) -> String {
        let said = self.non(words);
        assert_eq!(
            (said.code, said.out.as_str()),
            (Some(code), ""),
            "{words:?}: {said:?}"
        );
        said.err
    }

    /// The whole document, whatever the exit code.
    pub fn json(&self, words: &[&str]) -> (i32, Value) {
        let said = self.non(&[&["--json"], words].concat());
        assert_eq!(said.err, "", "{words:?}");
        assert_eq!(said.out.lines().count(), 1, "{words:?}: {said:?}");
        let value = serde_json::from_str(&said.out).unwrap_or_else(|_| panic!("{said:?}"));
        (said.code.unwrap(), value)
    }

    /// Types a line that `non` itself told somebody to type, in a shell.
    pub fn types(&self, line: &str) -> String {
        let non = Path::new(program()).parent().unwrap();
        let mut shell = Command::new("/bin/sh");
        for (name, value) in self.command(&[]).get_envs() {
            if let Some(value) = value {
                shell.env(name, value);
            }
        }
        let path = format!("{}:/opt/homebrew/bin:/usr/bin:/bin", non.display());
        shell
            .env("PATH", path)
            .current_dir(&self.folder)
            .args(["-c", &self.team.real(line)])
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        let said = run(shell, None);
        assert_eq!((said.code, said.err.as_str()), (Some(0), ""), "{line}");
        self.team.plain(&said.out)
    }

    /// What is in `ok`, of a command that has to work.
    pub fn ok(&self, words: &[&str]) -> Value {
        let (code, value) = self.json(words);
        assert_eq!(code, 0, "{words:?}: {value}");
        value["ok"].clone()
    }
}

/// The last line of a text.
pub fn last(text: &str) -> &str {
    text.lines().last().unwrap_or_default()
}

/// The same command once more.
pub fn again(command: &Command) -> Command {
    let mut again = Command::new(command.get_program());
    again.env_clear().args(command.get_args());
    for (name, value) in command.get_envs() {
        if let Some(value) = value {
            again.env(name, value);
        }
    }
    again
        .current_dir(command.get_current_dir().unwrap())
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    again
}

/// How long it takes to start `non` at all, which on a busy computer can be a while.
pub fn to_start() -> Duration {
    let nowhere = Path::new("/");
    let mut command = non(nowhere, nowhere);
    command.arg("--version");
    let since = Instant::now();
    run(command, None);
    since.elapsed()
}

/// Holds that something takes no longer than this, beside starting `non`. A busy computer can hold up any program
/// for a while, so it is tried again then. One that waits by itself does so each time.
pub fn in_time(most: Duration, what: &str, mut once: impl FnMut()) {
    let mut tried = Vec::new();
    while tried.len() < 5 {
        let most = most + 2 * to_start();
        let since = Instant::now();
        once();
        let took = since.elapsed();
        if took < most {
            return;
        }
        tried.push((took, most));
    }
    panic!("{what} took longer than it may: {tried:?}");
}

/// Looks again for as long as a look still tells what was told already. That a notice was
/// read is said once and briefly, and whatever comes of that, the notice only comes again.
/// On a busy computer it does. One that is never marked as read is told for ever, and that
/// is found out here after a minute.
pub fn until_read(mut tells_it_again: impl FnMut() -> bool) {
    let since = Instant::now();
    while tells_it_again() {
        let waited = since.elapsed();
        assert!(waited < Duration::from_secs(60), "it is never read");
        std::thread::sleep(Duration::from_millis(5));
    }
}
