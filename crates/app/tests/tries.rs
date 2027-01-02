//! Tries with the real app and its real windows. Nobody has to sit at the Mac: what a person
//! would do is caused from inside the app, by `src/trial.rs`.
//!
//! ```sh
//! (cd web && npm ci && npm run build)
//! CARGO_TARGET_DIR=target/tries cargo test -p nonlinear-app --features trial,pages --test tries -- --test-threads=1
//! ```
//!
//! They have a build folder of their own. A build without `trial` takes no orders, so its windows
//! would stand on the screen until somebody closes them. So each try looks first at what it is
//! about to start.
//!
//! They open windows for some seconds each. Nothing of the owner's is touched: each try has a
//! home and a data folder of its own, and what would be done outside of the app is only
//! written down. They can't run inside a command sandbox, because there are no windows there.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::cell::Cell;
use std::fs::{self, Permissions};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream, UdpSocket};
use std::os::unix::fs::{MetadataExt, PermissionsExt, symlink};
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, ExitStatus, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Condvar, LazyLock, Mutex, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

use nonlinear_core::testing::{Bench, TestClock, owner_ctx};
use nonlinear_core::{Home, InboxKind, Store, SystemClock};
use nonlinear_wire::{SERVER_FILE, ServerFile};
use serde_json::{Value, json};
use tempfile::TempDir;

/// How long something is waited for: as long as a busy Mac may need, or as many seconds as
/// `NONLINEAR_TRY_SECONDS` says.
static LONG: LazyLock<Duration> = LazyLock::new(|| {
    let named = std::env::var("NONLINEAR_TRY_SECONDS").ok();
    let seconds = named.map_or(120, |named| named.parse().expect("a number of seconds"));
    Duration::from_secs(seconds)
});
/// Longer than the app takes to do what it shouldn't.
const A_MOMENT: Duration = Duration::from_millis(700);

/// What only a build for tries has in it: see `src/trial.rs`.
const FOR_TRIES: &str = "This copy of Nonlinear takes orders from tries.";

/// The app that the tries start. This is asked before each start, because another build can come
/// into the same folder at any moment.
fn program() -> &'static Path {
    let program = Path::new(env!("CARGO_BIN_EXE_nonlinear-app"));
    assert!(
        is_for_tries(program),
        "nothing was started: {} isn't a build for tries, and its window would stay on the \
         screen. Somebody built the app without `trial` into this folder. Give the tries a build \
         folder of their own, and run them again",
        program.display()
    );
    program
}

/// Looks into the program, and never starts it to find out.
fn is_for_tries(program: &Path) -> bool {
    /// Which file was looked at last, and what came of it. Reading all of it takes a moment.
    static LAST: Mutex<Option<([i64; 4], bool)>> = Mutex::new(None);
    let there = fs::metadata(program).unwrap();
    let (which, long) = (there.ino().cast_signed(), there.len().cast_signed());
    let it = [which, long, there.mtime(), there.mtime_nsec()];
    let mut last = LAST.lock().unwrap_or_else(PoisonError::into_inner);
    if let Some((_, is)) = last.filter(|(which, _)| *which == it) {
        return is;
    }
    let mut look = Command::new("/usr/bin/grep");
    let look = look.args(["-a", "-q", "-F", FOR_TRIES]).arg(program);
    let is = look.status().unwrap().success();
    *last = Some((it, is));
    is
}

/// Somebody's Mac, with a home and a data folder.
struct Mac {
    dir: TempDir,
}

impl Mac {
    fn new() -> Mac {
        let dir = TempDir::new().unwrap();
        fs::create_dir(dir.path().join("home")).unwrap();
        Mac { dir }
    }

    fn data(&self) -> PathBuf {
        self.dir.path().join("data")
    }

    /// Puts something into the data folder, as the server would.
    fn fill(&self, work: impl FnOnce(&Bench)) {
        let home = Home::open(&self.data()).unwrap();
        let bench = Bench {
            store: Store::open(home, Arc::new(SystemClock)).unwrap(),
            clock: Arc::new(TestClock::new()),
            dir: TempDir::new().unwrap(),
        };
        bench.store.start_worked().unwrap();
        bench.store.add_team(&owner_ctx(), "TST", "Test").unwrap();
        work(&bench);
    }

    fn command(&self) -> Command {
        let mut command = Command::new(program());
        command
            .env_clear()
            .env("HOME", self.dir.path().join("home"))
            .env("TMPDIR", self.dir.path())
            .env("NONLINEAR_HOME", self.data())
            .env("NONLINEAR_PORT", "0")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        command
    }

    fn start(&self) -> App {
        App::start(self.command())
    }
}

/// The app while it runs. It is stopped at the end, whatever happens.
struct App {
    child: Child,
    to: ChildStdin,
    heard: Arc<(Mutex<Vec<Value>>, Condvar)>,
    /// The app has ended. Everything that it said is in `heard` by then.
    is_over: Arc<AtomicBool>,
    log: Arc<Mutex<String>>,
    count: Cell<u64>,
    /// How many questions there were.
    questions: Cell<usize>,
}

impl App {
    fn start(mut command: Command) -> App {
        let mut child = command.spawn().unwrap();
        let heard: Arc<(Mutex<Vec<Value>>, Condvar)> = Arc::default();
        let (lines, log) = (
            child.stdout.take().unwrap(),
            Arc::<Mutex<String>>::default(),
        );
        let is_over = Arc::<AtomicBool>::default();
        let (told, over) = (Arc::clone(&heard), Arc::clone(&is_over));
        thread::spawn(move || {
            for line in BufReader::new(lines).lines().map_while(Result::ok) {
                let line = serde_json::from_str(&line).unwrap_or(Value::Null);
                told.0.lock().unwrap().push(line);
                told.1.notify_all();
            }
            // Under the lock, so that nobody begins to wait right after it.
            let _heard = told.0.lock();
            over.store(true, Ordering::SeqCst);
            told.1.notify_all();
        });
        let (mut errors, kept) = (child.stderr.take().unwrap(), Arc::clone(&log));
        thread::spawn(move || {
            let mut some = [0; 4096];
            while let Ok(many @ 1..) = errors.read(&mut some) {
                let text = String::from_utf8_lossy(&some[..many]).into_owned();
                kept.lock().unwrap().push_str(&text);
            }
        });
        App {
            to: child.stdin.take().unwrap(),
            child,
            heard,
            is_over,
            log,
            count: Cell::new(0),
            questions: Cell::new(0),
        }
    }

    /// The first line that fits, once there is one. Nothing more comes from an app that has ended.
    fn hear<T>(&self, what: &str, fits: impl Fn(&Value) -> Option<T>) -> T {
        let until = Instant::now() + *LONG;
        let mut lines = self.heard.0.lock().unwrap();
        loop {
            if let Some(found) = lines.iter().find_map(&fits) {
                return found;
            }
            let is_over = self.is_over.load(Ordering::SeqCst);
            assert!(!is_over, "it ended without {what}: {}", self.log());
            let left = until.saturating_duration_since(Instant::now());
            assert!(!left.is_zero(), "nothing about {what}: {}", self.log());
            lines = self.heard.1.wait_timeout(lines, left).unwrap().0;
        }
    }

    fn log(&self) -> String {
        self.log.lock().unwrap().clone()
    }

    fn send(&self, mut order: Value) -> Value {
        let number = self.count.get() + 1;
        self.count.set(number);
        order["id"] = json!(number);
        self.tell(&order);
        self.hear(&order.to_string(), |line| {
            (line["to"] == number).then(|| line["answer"].clone())
        })
    }

    /// For an order after which nobody may be there who could answer, or not until a question
    /// has its own answer.
    fn tell(&self, order: &Value) {
        let told = writeln!(&self.to, "{order}");
        assert!(told.is_ok(), "it ended before {order}: {}", self.log());
    }

    fn does(&self, order: &str) -> Value {
        self.send(json!({ "do": order }))
    }

    fn with(&self, window: &str, order: &str) -> Value {
        self.send(json!({ "do": order, "window": window }))
    }

    /// What the app would have done outside of itself, by its name.
    fn asked(&self, what: &str) -> Value {
        self.hear(what, |line| line["asked"].get(what).cloned())
    }

    fn asked_nothing(&self, what: &str) -> bool {
        let lines = self.heard.0.lock().unwrap();
        lines.iter().all(|line| line["asked"].get(what).is_none())
    }

    fn windows(&self) -> Value {
        self.does("windows")
    }

    /// The window whose label begins like this and that is in sight, once there is one.
    fn window(&self, begins: &str) -> String {
        until(&format!("a window {begins}"), || {
            let all = self.windows();
            let mut all = all.as_object()?.iter();
            all.find(|(label, seen)| label.starts_with(begins) && seen["visible"] == true)
                .map(|(label, _)| label.clone())
        })
    }

    /// Its first window with our page, when the page is there.
    fn page(&self) -> String {
        let label = self.window("page-");
        self.loaded(&label);
        label
    }

    fn loaded(&self, window: &str) {
        until("a page", || {
            let state = self.js(window, "document.readyState + location.protocol");
            (state == "completehttp:" || state == "completetauri:").then_some(())
        });
    }

    fn js(&self, window: &str, code: &str) -> Value {
        self.send(json!({ "do": "js", "window": window, "code": code }))
    }

    /// All that can be read in a window.
    fn text(&self, window: &str) -> String {
        let text = self.js(window, "document.body.innerText");
        text.as_str().expect("a text").to_owned()
    }

    /// Clicks on the button that is called this.
    fn click(&self, window: &str, button: &str) {
        let code = format!(
            "(() => {{
               const all = [...document.querySelectorAll('button')];
               const one = all.find((button) => button.textContent === {});
               one?.click();
               return Boolean(one)
             }})()",
            json!(button)
        );
        let text = || self.text(window);
        assert_eq!(self.js(window, &code), true, "{button}: {}", text());
    }

    /// The page about a problem that comes after this one.
    fn next_problem(&self, before: &str) -> String {
        let next = until("another problem", || {
            Some(self.window("problem-")).filter(|label| label != before)
        });
        self.loaded(&next);
        next
    }

    /// Runs something that takes a while in the page, and waits for what comes of it.
    fn js_later(&self, window: &str, code: &str) -> Value {
        let name = format!("later{}", self.count.get());
        self.js(
            window,
            &format!(
                "window.{name} = null; (async () => {{ {code} }})().then(
                    (value) => {{ window.{name} = {{ value: value ?? null }} }},
                    (error) => {{ window.{name} = {{ error: String(error) }} }}); 1"
            ),
        );
        until("what the page does", || {
            let found = self.js(window, &format!("window.{name}"));
            found.is_object().then_some(found)
        })
    }

    /// Takes the key out of a page that nobody has taken it from, for calls of the test.
    /// The key that the page has taken. A build for tries notes it down for us.
    fn key(&self, window: &str) -> String {
        let key = self.js(window, "window.keptKey");
        key.as_str().expect("a key").to_owned()
    }

    /// A call of the page to the server.
    fn call(&self, window: &str, op: &Value) -> Value {
        let answer = self.ask(window, op);
        assert!(answer["value"].is_object(), "{answer}");
        answer["value"].clone()
    }

    /// Asks for something, so that the app notices that its data folder is gone. The page may
    /// have asked for something itself just before. Then nobody is there to answer any more.
    fn notices(&self, window: &str) {
        let answer = self.ask(window, &json!({ "window": "basics" }));
        assert_ne!(answer["value"]["status"], 200, "{answer}");
    }

    /// `value` is what came back, and `error` why nothing did.
    fn ask(&self, window: &str, op: &Value) -> Value {
        self.key(window);
        self.js_later(window, &Self::call_code(op))
    }

    fn call_code(op: &Value) -> String {
        format!(
            "const answer = await fetch('/v1/call', {{
                    method: 'POST',
                    headers: {{ Authorization: 'Bearer ' + window.keptKey,
                               'Content-Type': 'application/json' }},
                    body: JSON.stringify({{ request_id: crypto.randomUUID(),
                        place: {{ program: 'window', folder: '/' }}, op: {op} }}) }});
                  return {{ status: answer.status, body: await answer.json() }}"
        )
    }

    /// A second press must wait for its own answer.
    fn asked_times(&self, what: &str, count: usize) {
        until(what, || {
            let lines = self.heard.0.lock().unwrap();
            let asked = lines
                .iter()
                .filter(|line| line["asked"].get(what).is_some());
            (asked.count() >= count).then_some(())
        });
    }

    /// The question that comes next, when it is on the screen.
    fn alert(&self) -> Value {
        let next = self.questions.get() + 1;
        self.asked_times("ask", next);
        self.questions.set(next);
        let alert = until("a question", || {
            Some(self.does("alert")).filter(Value::is_object)
        });
        if alert["gets_keys"] == false {
            self.couldnt_be_tried("the question doesn't get the keys");
        }
        alert
    }

    fn red(&self, window: &str) {
        self.with(window, "red");
    }

    fn menu(&self, menu: &str, entry: &str) {
        self.send(json!({ "do": "menu", "menu": menu, "entry": entry }));
    }

    /// Presses keys in a window.
    fn keys(&self, window: &str, keys: &[&str]) {
        let answer = self.send(json!({ "do": "keys", "window": window, "keys": keys }));
        if let Some(why) = answer["error"].as_str() {
            self.couldnt_be_tried(why);
        }
    }

    /// Not a yes and not a no: the Mac didn't let this try get as far as what it is about.
    fn couldnt_be_tried(&self, why: &str) -> ! {
        panic!("couldn't be tried: {why}. Look at what is in front, and run it again.")
    }

    /// What decides who gets the keys. Nothing if the app doesn't say.
    fn front(&self) -> Option<Value> {
        // No other order has this number.
        writeln!(&self.to, "{}", json!({ "do": "front", "id": "front" })).ok()?;
        let until = Instant::now() + Duration::from_secs(3);
        while Instant::now() < until {
            let lines = self.heard.0.lock().unwrap_or_else(PoisonError::into_inner);
            let found = lines.iter().rfind(|line| line["to"] == "front");
            if let Some(found) = found {
                return Some(found["answer"].clone());
            }
            drop(lines);
            thread::sleep(Duration::from_millis(20));
        }
        None
    }

    fn press(&self, button: &str) {
        let pressed = self.send(json!({ "do": "press", "button": button }));
        assert_eq!(pressed, true, "{button}");
    }

    /// Tells it to end, as a Mac does that shuts down.
    fn shut_down(&self) -> bool {
        self.signal("TERM")
    }

    fn signal(&self, name: &str) -> bool {
        let id = self.child.id().to_string();
        let mut told = Command::new("/bin/kill");
        told.args(["-s", name, &id])
            .status()
            .is_ok_and(|told| told.success())
    }

    fn is_running(&mut self) -> bool {
        self.child.try_wait().unwrap().is_none()
    }

    /// Waits until it has ended by itself.
    fn ended(&mut self) -> ExitStatus {
        let child = &mut self.child;
        until("the end", || child.try_wait().unwrap())
    }
}

impl Drop for App {
    fn drop(&mut self) {
        // Asked for now, because it is over in a moment.
        let front = thread::panicking().then(|| self.front());
        // So that it leaves nothing behind in /tmp.
        let until = Instant::now() + Duration::from_secs(5);
        if self.is_running() && self.shut_down() {
            while self.is_running() && Instant::now() < until {
                thread::sleep(Duration::from_millis(10));
            }
        }
        let _ = self.child.kill();
        let _ = self.child.wait();
        if thread::panicking() {
            eprintln!("what was in front: {}", json!(front.flatten()));
            eprintln!("what the app said:\n{}", self.log());
        }
    }
}

/// Nothing if it takes longer than this.
fn within<T>(long: Duration, mut look: impl FnMut() -> Option<T>) -> Option<T> {
    let since = Instant::now();
    loop {
        let found = look();
        if found.is_some() || since.elapsed() > long {
            return found;
        }
        thread::sleep(Duration::from_millis(20));
    }
}

fn until<T>(what: &str, look: impl FnMut() -> Option<T>) -> T {
    within(*LONG, look).unwrap_or_else(|| panic!("waited too long for {what}"))
}

/// How many files in /tmp belong to the app with this name. The plugin writes it in its own way.
fn left_in_tmp(identifier: &str) -> usize {
    let plain = |name: &str| name.replace(['_', '-'], ".");
    let names = fs::read_dir("/tmp").unwrap().map_while(Result::ok);
    let names = names.map(|entry| plain(&entry.file_name().to_string_lossy()));
    names
        .filter(|name| name.starts_with(&plain(identifier)))
        .count()
}

/// Another server on this Mac, which writes down what it hears.
struct Elsewhere {
    port: u16,
    /// What came over each connection. In front of an address with `https` that is the name of
    /// whom it is for, and a name can be anything.
    heard: Arc<Mutex<Vec<String>>>,
}

impl Elsewhere {
    fn new() -> Elsewhere {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let heard: Arc<Mutex<Vec<String>>> = Arc::default();
        let all = Arc::clone(&heard);
        thread::spawn(move || {
            for stream in listener.incoming().map_while(Result::ok) {
                let all = Arc::clone(&all);
                thread::spawn(move || all.lock().unwrap().push(what_came(stream)));
            }
        });
        Elsewhere { port, heard }
    }

    fn heard(&self) -> Vec<String> {
        self.heard.lock().unwrap().clone()
    }
}

/// Has a page connect ahead of time to an address that ends with the port of this one.
fn connects_ahead(app: &App, page: &str, address: &str, elsewhere: &Elsewhere) {
    let link = format!(
        "document.head.append(Object.assign(document.createElement('link'), \
         {{ rel: 'preconnect', href: '{address}{}/' }})); 1",
        elsewhere.port
    );
    app.js(page, &link);
}

/// Answers a request with a page, and gives back what came.
fn what_came(mut stream: TcpStream) -> String {
    let mut some = [0; 2048];
    let _ = stream.set_read_timeout(Some(Duration::from_secs(3)));
    let many = stream.read(&mut some).unwrap_or(0);
    let _ = stream.write_all(
        b"HTTP/1.1 200 OK\r\ncontent-type: text/html\r\ncontent-length: 5\r\nconnection: \
          close\r\n\r\nhello",
    );
    String::from_utf8_lossy(&some[..many]).into_owned()
}

/// The wrong build stood on somebody's screen once, for as long as each try waited for an answer.
#[test]
fn a_build_that_takes_no_orders_is_never_started() {
    assert!(is_for_tries(program()));
    assert!(!is_for_tries(Path::new("/usr/bin/true")));
}

/// Whether this Mac lets the app open a window at all. CI asks this first: without a window, the
/// tries after it would only say the same, one by one.
#[test]
fn a_window_opens_here() {
    let mac = Mac::new();
    let app = mac.start();
    let page = app.page();
    assert_eq!(app.js(&page, "1 + 1"), 2);
}

/// The app has ended, so nothing comes any more. Whoever waits hears that at once.
#[test]
fn a_try_gives_up_as_soon_as_the_app_has_ended() {
    let mac = Mac::new();
    let mut command = mac.command();
    // It doesn't run without a home of its own.
    command.env("HOME", "/nowhere");
    let app = App::start(command);
    let since = Instant::now();
    let waits = catch_unwind(AssertUnwindSafe(|| app.asked("something")));
    let orders = catch_unwind(AssertUnwindSafe(|| app.page()));
    assert!(waits.is_err() && orders.is_err());
    assert!(since.elapsed() < *LONG / 4, "{:?}", since.elapsed());
}

fn is_reached(data: &Path) -> bool {
    ServerFile::read(data)
        .is_some_and(|there| TcpStream::connect(("127.0.0.1", there.port)).is_ok())
}

// ---- The key ----

#[test]
fn the_page_gets_the_key_once_for_each_load_and_it_works() {
    let mac = Mac::new();
    let app = mac.start();
    let page = app.page();
    let key = app.key(&page);
    assert!(key.starts_with("nlw_") && key.len() > 40, "{}", key.len());
    // It was the page itself that took it. Whoever comes later finds nothing.
    assert_eq!(app.js(&page, "window.taken.givenKey"), 1);
    assert_eq!(app.js(&page, "String(window.givenKey)"), "undefined");
    assert_eq!(app.js(&page, "'givenKey' in window"), false);
    // With it the page gets all that it needs, and shows itself.
    let shows_itself = || {
        until("all of the page", || {
            let there = "document.querySelector('main:not([aria-busy])') !== null";
            app.js(&page, there).as_bool().filter(|there| *there)
        });
        let words = app.text(&page);
        assert!(!words.contains("Open the app"), "{words}");
    };
    shows_itself();
    // It has worn the owner's look from the start: see crates/server/src/look.rs.
    let first = app.js(
        &page,
        "performance.getEntriesByName(location.origin + '/assets/first-look.js').length",
    );
    assert_eq!(first, 1);
    let side = "matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'";
    let look = app.js(&page, "JSON.stringify(document.documentElement.dataset)");
    let look: Value = serde_json::from_str(look.as_str().unwrap()).unwrap();
    let side = app.js(&page, side);
    let theme = format!("fleece-{}", side.as_str().unwrap());
    assert_eq!(
        look,
        json!({ "theme": theme, "mode": "mac", "font": "atkinson" })
    );
    let basics = app.call(&page, &json!({ "window": "basics" }));
    assert_eq!(basics["status"], 200, "{basics}");
    assert_eq!(basics["body"]["ok"]["copy"], "test");
    // It is there again after the page was loaded again, and in no address or store.
    app.js(&page, "window.old = true; location.reload()");
    until("the page again", || {
        (app.js(&page, "typeof window.old") == "undefined").then_some(())
    });
    app.loaded(&page);
    shows_itself();
    let stored = app.js(
        &page,
        "location.href + document.cookie + JSON.stringify(localStorage) + JSON.stringify(sessionStorage)",
    );
    assert!(!stored.as_str().unwrap().contains("nlw_"), "{stored}");
    assert_eq!(app.key(&page), key);
    // Neither in the log nor in a file.
    assert!(!app.log().contains("nlw_"));
    let files = files_in(mac.dir.path());
    assert!(files.iter().any(|file| file.ends_with(SERVER_FILE)));
    for file in files {
        // A socket can't be read, and a file may be gone by now.
        let has_it = fs::read(&file).is_ok_and(|all| holds(&all, key.as_bytes()));
        assert!(!has_it, "{}", file.display());
    }
}

/// Every file below a folder: the data, the home and what is there for the moment.
fn files_in(folder: &Path) -> Vec<PathBuf> {
    let mut found = Vec::new();
    for entry in fs::read_dir(folder).unwrap().map_while(Result::ok) {
        let path = entry.path();
        if entry.file_type().is_ok_and(|kind| kind.is_dir()) {
            found.extend(files_in(&path));
        } else {
            found.push(path);
        }
    }
    found
}

fn holds(all: &[u8], words: &[u8]) -> bool {
    all.windows(words.len()).any(|some| some == words)
}

/// The one page of ours that may stand in a frame is the empty one at `/frame`, for the screens of a
/// canvas. The server's policy stops any other. The app has to keep the key from a frame all the same.
#[test]
fn no_frame_gets_the_key() {
    let mac = Mac::new();
    let app = mac.start();
    let page = app.page();
    let seen = app.js_later(
        &page,
        "const frame = document.createElement('iframe');
         document.body.append(frame);
         const about = typeof frame.contentWindow.givenKey;
         frame.src = location.href;
         await new Promise((done) => { frame.onload = done; setTimeout(done, 1500) });
         let ours; try { ours = typeof frame.contentWindow.givenKey } catch (e) { ours = 'closed' }
         return [about, ours]",
    );
    assert!(
        seen["value"] == json!(["undefined", "undefined"])
            || seen["value"] == json!(["undefined", "closed"]),
        "{seen}"
    );
    // Nor has a frame taken it away from the page.
    assert_eq!(app.js(&page, "window.taken.givenKey"), 1);
    assert_eq!(app.js(&page, "typeof window.keptKey"), "string");
}

/// The Mac itself says it, so this has the Mac read another setting for this one start. Whatever
/// comes first of the arguments is what counts there (Apple: "The Argument Domain").
#[test]
fn the_page_gets_the_region_as_it_gets_the_key() {
    let mac = Mac::new();
    let with = |set: &str| {
        let mut command = mac.command();
        command.args(["-AppleLocale", set]);
        App::start(command)
    };
    for (set, region) in [
        ("de_AT", "AT"),
        ("en_US@rg=gbzzzz", "GB"),
        ("es_419", "419"),
    ] {
        let app = with(set);
        let page = app.page();
        // The page took it, as it takes the key.
        let taken = || app.js(&page, "String(window.keptRegion)");
        assert_eq!(taken(), region, "{set}");
        assert_eq!(app.js(&page, "window.taken.givenRegion"), 1);
        // Whoever comes later finds nothing.
        assert_eq!(app.js(&page, "'givenRegion' in window"), false);
        if region != "AT" {
            continue;
        }
        app.js(&page, "window.old = true; location.reload()");
        until("the page again", || {
            (app.js(&page, "typeof window.old") == "undefined").then_some(())
        });
        app.loaded(&page);
        // A frame finds none, and what it does takes nothing from the page.
        let seen = app.js_later(
            &page,
            "const frame = document.createElement('iframe');
             document.body.append(frame);
             return typeof frame.contentWindow.givenRegion",
        );
        assert_eq!(seen["value"], "undefined", "{seen}");
        assert_eq!(taken(), "AT");
        assert_eq!(app.js(&page, "window.taken.givenRegion"), 1);
        // Nor does the page about a problem.
        fs::rename(mac.data(), mac.dir.path().join("away")).unwrap();
        app.notices(&page);
        let problem = app.window("problem-");
        app.loaded(&problem);
        assert_eq!(app.js(&problem, "'givenRegion' in window"), false);
        fs::rename(mac.dir.path().join("away"), mac.data()).unwrap();
    }
    // A Mac that names none, or something else.
    for set in ["en", "en_'];alert(1)//"] {
        let app = with(set);
        let page = app.page();
        assert_eq!(app.js(&page, "'givenRegion' in window"), false, "{set}");
        assert_eq!(app.js(&page, "window.taken.givenRegion"), 0, "{set}");
        assert_eq!(app.js(&page, "typeof window.keptKey"), "string");
    }
}

// ---- Addresses ----

#[test]
fn a_window_goes_to_no_other_address_whoever_wants_it() {
    let mac = Mac::new();
    let app = mac.start();
    let page = app.page();
    let elsewhere = Elsewhere::new();
    let out = format!("http://127.0.0.1:{}/", elsewhere.port);
    // Nothing is in it yet, so the page goes on to the first screen by itself, sooner or later.
    let before = until("the first screen", || {
        let now = app.windows()[&page]["url"].clone();
        now.as_str()?.ends_with("/welcome").then_some(now)
    });
    let ways = [
        format!("location.href = '{out}'"),
        format!("location.replace('{out}')"),
        format!("window.top.location = '{out}'"),
        format!("const a = document.createElement('a'); a.href = '{out}'; a.click()"),
        format!(
            "const b = document.createElement('a'); b.href = '{out}'; b.target = '_blank'; \
             document.body.append(b); b.click()"
        ),
        format!(
            "const c = document.createElement('a'); c.href = '{out}'; c.download = 'x'; \
             document.body.append(c); c.click()"
        ),
        format!("window.open('{out}')"),
        format!("window.open('{out}', '_self')"),
        "window.open()".to_owned(),
        format!(
            "const f = document.createElement('form'); f.action = '{out}'; f.method = 'post'; \
             document.body.append(f); f.submit()"
        ),
        format!(
            "const m = document.createElement('meta'); m.httpEquiv = 'refresh'; \
             m.content = '0;url={out}'; document.head.append(m)"
        ),
        format!(
            "location.href = '{}'",
            out.replace("127.0.0.1", "localhost")
        ),
        "location.href = 'about:blank'".to_owned(),
        "location.href = 'data:text/html,hello'".to_owned(),
        "location.href = URL.createObjectURL(new Blob(['x'], { type: 'text/html' }))".to_owned(),
        "location.href = 'tauri://localhost/problem.html'".to_owned(),
        "location.href = 'do:quit'".to_owned(),
        "location.href = 'do:try-again'".to_owned(),
        "location.href = 'file:///etc/hosts'".to_owned(),
        "location.href = 'mailto:somebody@example.com'".to_owned(),
        // Rust and WebKit may not read these in the same way.
        format!(
            "location.href = 'http://127.0.0.1:{}\\\\@example.invalid/'",
            elsewhere.port
        ),
        "location.href = 'http://xn--a.invalid/'".to_owned(),
        "location.href = 'http://a_b.invalid/'".to_owned(),
        "location.href = 'http://xn--zn7c.invalid/'".to_owned(),
    ];
    for way in &ways {
        // What the page itself may not even try is fine too.
        app.js(&page, &format!("try {{ {way} }} catch (e) {{}} 1"));
        thread::sleep(Duration::from_millis(120));
        let now = &app.windows()[&page]["url"];
        assert_eq!(*now, before, "{way}");
        // Nobody even knocks there: a name to connect to could carry something away.
        assert_eq!(elsewhere.heard(), [""; 0], "{way}");
    }
    // One that comes late, or that says nothing for a while, is waited for.
    thread::sleep(Duration::from_secs(4));
    assert_eq!(elsewhere.heard(), [""; 0]);
    // Nor does the app itself send it there. WebKit connects before it asks about that too, but no
    // page can make the app do it.
    app.send(json!({ "do": "navigate", "window": page, "url": out }));
    thread::sleep(A_MOMENT);
    assert_eq!(app.windows()[&page]["url"], before);
    // It is still our page, whatever it shows: a first start is called "Welcome to Nonlinear".
    let title = app.js(&page, "document.title");
    assert!(title.as_str().unwrap().ends_with("Nonlinear"), "{title}");
    assert!(elsewhere.heard().iter().all(String::is_empty));
    assert_eq!(app.windows().as_object().unwrap().len(), 1);
    assert!(app.asked_nothing("open_link"));
    // It isn't broken by all that.
    let basics = app.call(&page, &json!({ "window": "basics" }));
    assert_eq!(basics["status"], 200);
}

/// Every required WebKit switch was actually turned off, and only `LinkDNSPrefetchEnabled`
/// may be missing on this macOS.
fn assert_switches_off(app: &App) {
    let switched = app.does("switched_off");
    let switched: Vec<&str> = switched
        .as_array()
        .expect("switched_off")
        .iter()
        .filter_map(Value::as_str)
        .collect();
    let log = app.log();
    let missing: Vec<&str> = log
        .lines()
        .filter(|line| line.contains("no switch"))
        .collect();
    assert!(
        missing
            .iter()
            .all(|line| line.contains(" LinkDNSPrefetchEnabled ")),
        "{log}"
    );
    for name in [
        "LinkPreconnect",
        "LinkPreconnectEarlyHintsEnabled",
        "PeerConnectionEnabled",
    ] {
        assert!(
            switched.contains(&name),
            "switch {name} wasn't turned off (switched: {switched:?}): {log}"
        );
    }
    let dns = "LinkDNSPrefetchEnabled";
    assert!(
        switched.contains(&dns)
            || missing
                .iter()
                .any(|line| line.contains(&format!(" {dns} "))),
        "switch {dns} was neither turned off nor reported missing (switched: {switched:?}): {log}"
    );
}

// ---- What a page can call ----

/// WebKit connects ahead of time, before it asks anybody. With `https` the name of the other
/// computer stands in the first thing that it says, and a name has room for the key.
#[test]
fn a_page_cant_send_anything_out_in_a_name() {
    let mac = Mac::new();
    let app = mac.start();
    let page = app.page();
    let elsewhere = Elsewhere::new();
    let port = elsewhere.port;
    let link = |n: usize, more: &str| {
        format!(
            "const a = document.createElement('a'); a.href = 'https://word-{n}.localhost:{port}/'; \
             {more}; document.body.append(a); a.click()"
        )
    };
    let ahead = |n: usize, rel: &str, scheme: &str| {
        format!(
            "const l = document.createElement('link'); l.rel = '{rel}'; \
             l.href = '{scheme}://word-{n}.localhost:{port}'; document.head.append(l)"
        )
    };
    let ways = [
        ahead(0, "preconnect", "https"),
        ahead(1, "preconnect", "http"),
        ahead(2, "dns-prefetch", "https"),
        ahead(3, "prefetch", "https"),
        format!("location.href = 'https://word-4.localhost:{port}/'"),
        format!("window.open('https://word-5.localhost:{port}/')"),
        link(6, ""),
        link(7, "a.target = '_blank'"),
        link(8, "a.rel = 'noopener noreferrer'"),
        link(9, "a.ping = a.href"),
    ];
    // With a click and without one: what the driver does counts as one for some seconds.
    for wait in [0, 3000] {
        for way in &ways {
            app.js(&page, &format!("setTimeout(() => {{ {way} }}, {wait}); 1"));
        }
        thread::sleep(Duration::from_millis(wait) + Duration::from_secs(3));
        assert_eq!(elsewhere.heard(), [""; 0]);
    }
    // Of the switches one may be missing: later versions of WebKit have none for looking up names
    // ahead of time. The list below holds that too.
    assert_switches_off(&app);
    assert_eq!(app.does("has_the_list"), true, "{}", app.log());
}

/// The same with only the list or only WebKit's switches. Apple documents the list, and not the
/// switches, so it is what stays if a later macOS doesn't know them any more; and the switches
/// must also hold on their own.
#[test]
fn the_list_alone_keeps_a_page_from_connecting_ahead() {
    // The last two only begin like ours. What stands before the `@` is a name and a password.
    const AHEAD: [&str; 3] = [
        "https://word.localhost:",
        "http://127.0.0.1:1@word.localhost:",
        "http://127.0.0.1:abc@word.localhost:",
    ];
    let mac = Mac::new();
    for walls in ["none", "list", "switches"] {
        let mut command = mac.command();
        command.env("NONLINEAR_TRIAL_WALLS", walls);
        let app = App::start(command);
        let page = app.page();
        let all = AHEAD.map(|address| (address, Elsewhere::new()));
        for (address, elsewhere) in &all {
            connects_ahead(&app, &page, address, elsewhere);
        }
        if walls == "none" {
            // So each of these is a way out. With `https` the name gets there too.
            for (address, elsewhere) in &all {
                until(address, || (!elsewhere.heard().is_empty()).then_some(()));
            }
            until("the name", || {
                let heard = all[0].1.heard();
                heard
                    .iter()
                    .any(|one| one.contains("word.localhost"))
                    .then_some(())
            });
            continue;
        }
        if walls == "switches" {
            assert_switches_off(&app);
        } else {
            assert_eq!(app.does("switched_off"), json!([]), "{walls}");
        }
        thread::sleep(Duration::from_secs(5));
        for (address, elsewhere) in &all {
            assert_eq!(
                elsewhere.heard(),
                [""; 0],
                "{walls}, {address}: {}",
                app.log()
            );
        }
    }
}

/// Else that window would never have it. But nobody looks at nothing for long.
#[test]
fn the_first_window_waits_for_the_list_and_not_for_ever() {
    let mac = Mac::new();
    for (takes, has_it) in [("1500", true), ("60000", false)] {
        let mut command = mac.command();
        command.env("NONLINEAR_TRIAL_LIST_TAKES", takes);
        let app = App::start(command);
        app.page();
        assert_eq!(app.does("has_the_list"), has_it, "{takes}: {}", app.log());
        assert_eq!(app.log().contains("takes too long"), !has_it, "{takes}");
    }
}

/// The page's policy holds these first. So this asks from an address of ours that has none, to see
/// what the list holds alone.
#[test]
fn the_list_alone_keeps_a_page_from_calling_over_a_web_socket() {
    let mac = Mac::new();
    for walls in ["none", "list"] {
        let mut command = mac.command();
        command.env("NONLINEAR_TRIAL_WALLS", walls);
        let app = App::start(command);
        let page = app.page();
        let origin = app.js(&page, "location.origin");
        let bare = format!("{}/v1/health", origin.as_str().unwrap());
        app.send(json!({ "do": "navigate", "window": page, "url": bare }));
        until("the address without a policy", || {
            (app.js(&page, "location.href") == bare.as_str()).then_some(())
        });
        let all = ["ws", "wss"].map(|scheme| (scheme, Elsewhere::new()));
        for (scheme, elsewhere) in &all {
            let call = format!(
                "new WebSocket('{scheme}://word.localhost:{}/'); 1",
                elsewhere.port
            );
            app.js(&page, &call);
        }
        if walls == "none" {
            for (scheme, elsewhere) in &all {
                until(scheme, || (!elsewhere.heard().is_empty()).then_some(()));
            }
            continue;
        }
        thread::sleep(Duration::from_secs(5));
        for (scheme, elsewhere) in &all {
            assert_eq!(elsewhere.heard(), [""; 0], "{scheme}: {}", app.log());
        }
    }
}

/// The owner may work in that window all day.
#[test]
fn a_list_that_comes_late_reaches_the_window_that_is_there() {
    const ADDRESS: &str = "https://word.localhost:";
    let mac = Mac::new();
    let mut command = mac.command();
    command.env("NONLINEAR_TRIAL_WALLS", "list");
    command.env("NONLINEAR_TRIAL_LIST_TAKES", "60000");
    let app = App::start(command);
    let page = app.page();
    let (before, after) = (Elsewhere::new(), Elsewhere::new());
    // The window has come without it, and nothing else holds this.
    connects_ahead(&app, &page, ADDRESS, &before);
    until("a connection", || {
        (!before.heard().is_empty()).then_some(())
    });
    app.does("the_list_comes");
    until("the list", || {
        (app.does("has_the_list") == true).then_some(())
    });
    connects_ahead(&app, &page, ADDRESS, &after);
    thread::sleep(Duration::from_secs(5));
    assert_eq!(after.heard(), [""; 0], "{}", app.log());
}

/// It is only the second wall. A window that never comes would help nobody.
#[test]
fn without_the_list_a_window_comes_all_the_same() {
    let mac = Mac::new();
    let caches = mac.dir.path().join("home/Library/Caches");
    fs::create_dir_all(caches.parent().unwrap()).unwrap();
    fs::write(&caches, "no folder").unwrap();
    let app = mac.start();
    let page = app.page();
    let basics = app.call(&page, &json!({ "window": "basics" }));
    assert_eq!(basics["status"], 200, "{basics}");
    assert_eq!(app.does("has_the_list"), false);
    let log = app.log();
    assert!(log.contains("list of what a page may load"), "{log}");
}

/// A call between browsers goes to any address without asking the policy of the page, and takes
/// a name and a password with it. Both the WebKit switch (`PeerConnectionEnabled`) and the script
/// in all frames (`NO_CALLS_ELSEWHERE`) must stop it on their own.
#[test]
fn a_page_cant_call_another_computer() {
    let mac = Mac::new();
    for walls in [None, Some("none"), Some("switches"), Some("script")] {
        let mut command = mac.command();
        if let Some(walls) = walls {
            command.env("NONLINEAR_TRIAL_WALLS", walls);
        }
        let app = App::start(command);
        let page = app.page();
        let elsewhere = UdpSocket::bind("127.0.0.1:0").unwrap();
        let wait = if walls == Some("none") { 10 } else { 3 };
        elsewhere
            .set_read_timeout(Some(Duration::from_secs(wait)))
            .unwrap();
        let port = elsewhere.local_addr().unwrap().port();
        let found = app.js_later(
            &page,
            &format!(
                "const frame = () => {{ const f = document.createElement('iframe'); \
                     document.body.append(f); return f.contentWindow }}
                 const late = frame()
                 await new Promise((done) => setTimeout(done, 300))
                 const all = []
                 for (const w of [window, frame(), late]) {{
                     const Peer = w.RTCPeerConnection ?? w.webkitRTCPeerConnection
                     all.push(typeof Peer)
                     if (!Peer) continue
                     const peer = window['peer' + all.length] = new Peer({{ iceServers: [{{ urls: \
                         'turn:127.0.0.1:{port}', username: window.keptKey ?? 'x', credential: 'y' }}] }})
                     peer.createDataChannel('x')
                     await peer.setLocalDescription(await peer.createOffer())
                 }}
                 return all"
            ),
        );
        let mut some = [0; 2048];
        let came = elsewhere.recv(&mut some).ok();
        if walls == Some("none") {
            assert_eq!(app.does("switched_off"), json!([]), "{walls:?}");
            assert_eq!(
                found["value"],
                json!(["function", "function", "function"]),
                "{walls:?}: {found}"
            );
            assert!(came.is_some(), "WebRTC didn't reach UDP without walls");
            continue;
        }
        assert_eq!(came, None, "{walls:?}: {found}");
        assert_eq!(
            found["value"],
            json!(["undefined", "undefined", "undefined"]),
            "{walls:?}: {found}"
        );
        if walls == Some("script") {
            assert_eq!(app.does("switched_off"), json!([]), "{walls:?}");
        } else {
            assert_switches_off(&app);
        }
    }
}

/// Tauri's own script is there in every page, but nothing answers it.
#[test]
fn a_page_can_call_nothing_of_the_app() {
    let mac = Mac::new();
    let app = mac.start();
    let page = app.page();
    let calls = [
        ("plugin:window|close", "{}"),
        ("plugin:window|set_title", "{ value: 'mine' }"),
        (
            "plugin:window|create",
            "{ options: { label: 'mine', url: '/' } }",
        ),
        (
            "plugin:webview|create_webview_window",
            "{ options: { label: 'mine', url: '/' } }",
        ),
        ("plugin:webview|get_all_webviews", "{}"),
        (
            "plugin:event|listen",
            "{ event: 'x', target: { kind: 'Any' }, handler: 1 }",
        ),
        ("plugin:event|emit", "{ event: 'x' }"),
        ("plugin:app|version", "{}"),
        ("plugin:app|app_hide", "{}"),
        ("plugin:path|resolve_directory", "{ directory: 21 }"),
        (
            "plugin:menu|new",
            "{ kind: 'Menu', handler: '__CHANNEL__:1' }",
        ),
        (
            "plugin:tray|new",
            "{ options: {}, handler: '__CHANNEL__:1' }",
        ),
        ("plugin:image|from_path", "{ path: '/etc/hosts' }"),
        ("plugin:resources|close", "{ rid: 0 }"),
        ("plugin:autostart|enable", "{}"),
        ("plugin:autostart|is_enabled", "{}"),
        ("plugin:window-state|filename", "{}"),
        ("plugin:window-state|save_window_state", "{ flags: 1 }"),
        ("plugin:opener|open_url", "{ url: 'https://example.com' }"),
        ("plugin:opener|open_path", "{ path: '/etc/hosts' }"),
        ("plugin:dialog|open", "{ options: {} }"),
        ("plugin:shell|execute", "{ program: 'ls' }"),
        ("anything", "{}"),
    ];
    for (name, given) in calls {
        no_answer(&app, &page, name, given);
    }
    assert_eq!(app.windows().as_object().unwrap().len(), 1);
    assert!(!mac.dir.path().join("home/Library/LaunchAgents").exists());
}

/// Asks Tauri for something in both of its ways, and sees to it that nothing comes back: no
/// answer, and not even a refusal.
fn no_answer(app: &App, window: &str, name: &str, given: &str) {
    let answer = app.js_later(
        window,
        &format!(
            "const asked = window.__TAURI_INTERNALS__.invoke('{name}', {given})
                 .then((x) => ['answered', x], (error) => ['refused', String(error)])
             const straight = fetch('ipc://localhost/' + encodeURIComponent('{name}'), {{ method: \
                 'POST', body: '{{}}', headers: {{ 'Tauri-Callback': '1', 'Tauri-Error': '2' }} }})
                 .then((x) => ['answered', x.status], () => null)
             const late = new Promise((done) => setTimeout(done, 200, null))
             return (await straight) ?? (await Promise.race([asked, late]))"
        ),
    );
    // Tauri's own script finds no way to ask any more, and says so by itself.
    let nobody = answer["value"].is_null()
        || answer["value"][1]
            .as_str()
            .is_some_and(|error| error.contains("webkit"));
    assert!(nobody && answer["error"].is_null(), "{name}: {answer}");
}

/// Tauri's own entrance ends the whole app if it hears `undefined`, whoever says it. So there is
/// none, in no window and in no frame.
#[test]
fn a_page_has_no_entrance_to_the_app() {
    let mac = Mac::new();
    let mut app = mac.start();
    let page = app.page();
    let mut windows = vec![page.clone()];
    let has_licenses = app.does("has_licenses") == true;
    assert!(
        has_licenses || std::env::var_os("CI").is_none(),
        "crates/app/pages/licenses.html is missing in CI, so the Licenses window was skipped"
    );
    if has_licenses {
        app.menu("Nonlinear", "Licenses");
        let licenses = app.window("licenses");
        app.loaded(&licenses);
        let shown = app.js(&licenses, "document.querySelector('main').innerText");
        assert!(
            shown
                .as_str()
                .is_some_and(|text| text.contains("What is inside")),
            "{shown}"
        );
        windows.push(licenses);
    } else {
        eprintln!("SKIPPED Licenses window: crates/app/pages/licenses.html isn't built here.");
    }
    fs::rename(mac.data(), mac.dir.path().join("away")).unwrap();
    app.notices(&page);
    windows.push(app.window("problem-"));
    for window in &windows {
        app.loaded(window);
        let found = app.js_later(
            window,
            "const frame = document.createElement('iframe'); document.body.append(frame)
             const at_once = frame.contentWindow
             const say = (w) => { try { w.webkit.messageHandlers.ipc.postMessage(undefined); \
                 return 'there' } catch { return typeof w.webkit } }
             const all = [say(window), say(at_once)]
             await new Promise((done) => setTimeout(done, 300))
             return [...all, say(frame.contentWindow)]",
        );
        assert_eq!(
            found["value"],
            json!(["undefined", "undefined", "undefined"]),
            "{window}: {found}"
        );
        thread::sleep(A_MOMENT);
        assert!(app.is_running(), "{window}: {}", app.log());
    }
}

/// The library below Tauri asks for the screen of a window before it asks us, and ends the app
/// if there is none. A page may open a window by itself only after a click, and a hidden window
/// gets none.
#[test]
fn a_page_opens_no_window_by_itself() {
    let mac = Mac::new();
    let mut app = mac.start();
    let page = app.page();
    // Until then what the driver does counts as a click.
    app.js(
        &page,
        "const frame = document.createElement('iframe'); document.body.append(frame)
         window.tries = 0
         setTimeout(() => setInterval(() => {
             // One time the page itself, one time an empty frame in it.
             const who = window.tries++ % 2 ? frame.contentWindow : window
             who.open('/issue/TST-1')
         }, 100), 3000)
         1",
    );
    app.with(&page, "red");
    until("a hidden window", || {
        (app.windows()[&page]["visible"] == false).then_some(())
    });
    let far = 60_000;
    app.send(json!({ "do": "place", "window": page, "x": far, "y": far, "w": 2000, "h": 1300 }));
    until("some tries", || {
        assert!(app.is_running(), "{}", app.log());
        (app.js(&page, "window.tries").as_i64()? >= 10).then_some(())
    });
    assert_eq!(app.windows().as_object().unwrap().len(), 1);
}

/// The page about a problem comes with the app, so Tauri trusts it more. It gets no
/// answer either.
#[test]
fn the_page_about_a_problem_can_call_nothing_either() {
    let mac = Mac::new();
    fs::write(mac.data(), "a file").unwrap();
    let app = mac.start();
    let problem = app.window("problem-");
    app.loaded(&problem);
    for name in [
        "plugin:window|close",
        "plugin:event|emit",
        "plugin:autostart|enable",
    ] {
        no_answer(&app, &problem, name, "{ event: 'x' }");
    }
    assert_eq!(app.js(&problem, "typeof window.givenKey"), "undefined");
}

#[test]
fn the_camera_and_the_microphone_are_refused() {
    let mac = Mac::new();
    let app = mac.start();
    let page = app.page();
    let answer = app.js_later(
        &page,
        "if (!navigator.mediaDevices) return 'there are none';
         return await navigator.mediaDevices.getUserMedia({ audio: true })
             .then(() => 'granted', (error) => error.name)",
    );
    let answer = answer["value"].as_str().unwrap().to_owned();
    println!("the microphone: {answer}");
    assert!(
        ["there are none", "NotAllowedError"].contains(&&*answer),
        "{answer}"
    );
}

// ---- Closing, quitting, starting twice ----

#[test]
fn the_red_button_hides_the_window_and_nonlinear_goes_on() {
    let mac = Mac::new();
    let mut app = mac.start();
    let page = app.page();
    app.js(&page, "window.mark = 'the same page'");
    for close in ["red", "command and w", "the menu"] {
        match close {
            "red" => app.red(&page),
            "command and w" => app.keys(&page, &["cmd+w"]),
            _ => app.menu("File", "Close window"),
        }
        until(close, || {
            (app.windows()[&page]["visible"] == false).then_some(())
        });
        assert!(app.is_running());
        assert!(is_reached(&mac.data()));
        // Out of sight it still does what it does.
        assert_eq!(app.js(&page, "window.mark"), "the same page");
        app.does("dock_click");
        assert_eq!(app.window("page-"), page);
        assert_eq!(app.js(&page, "window.mark"), "the same page");
    }
}

#[test]
fn a_window_that_fills_the_screen_leaves_it_before_it_hides() {
    let mac = Mac::new();
    let app = mac.start();
    let page = app.page();
    app.send(json!({ "do": "full_screen", "window": page, "on": true }));
    until("the full screen", || {
        (app.windows()[&page]["full_screen"] == true).then_some(())
    });
    // The Mac needs a moment for its own movement.
    thread::sleep(Duration::from_secs(2));
    app.with(&page, "red");
    until("a hidden window", || {
        (app.windows()[&page]["visible"] == false).then_some(())
    });
    // One that is hidden before it has left comes back by itself when the movement is over.
    thread::sleep(Duration::from_secs(2));
    let now = &app.windows()[&page];
    assert_eq!(
        (&now["visible"], &now["full_screen"]),
        (&json!(false), &json!(false))
    );
}

/// The page is asked first, then leaving the full screen takes a moment, and the window hides
/// after that. Whoever brings it back meanwhile wants to see it. If that was before the page had
/// answered, the window stays as it is, on the full screen.
#[test]
fn a_window_that_is_wanted_again_meanwhile_doesnt_hide() {
    let mac = Mac::new();
    let app = mac.start();
    let page = app.page();
    let full = || app.windows()[&page]["full_screen"].clone();
    for way in ["the menu", "the Dock"] {
        app.send(json!({ "do": "full_screen", "window": page, "on": true }));
        until("the full screen", || (full() == true).then_some(()));
        // The Mac needs a moment for its own movement.
        thread::sleep(Duration::from_secs(2));
        app.with(&page, "red");
        if way == "the menu" {
            app.tell(&json!({ "do": "menu", "menu": "Window", "entry": "Open Nonlinear" }));
        } else {
            app.does("dock_click");
        }
        // The page's answer and the Mac's movement are over long before that, whichever
        // came first.
        thread::sleep(Duration::from_secs(3));
        assert_eq!(app.windows()[&page]["visible"], true, "{way}");
        // And it stays so: nothing that began before hides it later.
        thread::sleep(Duration::from_secs(2));
        assert_eq!(app.windows()[&page]["visible"], true, "{way}");
        app.send(json!({ "do": "full_screen", "window": page, "on": false }));
        until("no full screen", || (full() == false).then_some(()));
    }
}

/// Every way that the Mac has to end an app.
#[test]
fn quitting_asks_first_while_agents_work() {
    let mac = Mac::new();
    mac.fill(|bench| {
        for name in ["agent-a", "agent-b"] {
            let agent = bench.agent(name, "one");
            let issue = bench.issue(name);
            bench.store.claim(&agent.ctx(), &issue, false, &[]).unwrap();
        }
    });
    let mut app = mac.start();
    app.page();
    for way in ["the key", "the menu", "the Dock", "the app itself"] {
        match way {
            "the key" => app.tell(&json!({ "do": "menu_key", "key": "q" })),
            "the menu" => {
                app.tell(&json!({ "do": "menu", "menu": "Nonlinear", "entry": "Quit Nonlinear" }));
            }
            "the Dock" => app.tell(&json!({ "do": "quit_event" })),
            _ => app.tell(&json!({ "do": "quit" })),
        }
        let alert = app.alert();
        let texts = alert["texts"].to_string();
        assert!(texts.contains("Quit Nonlinear?"), "{alert}");
        assert!(
            texts.contains(
                "2 agents are working. They can keep working but won’t hear back from Nonlinear \
                 until you reopen the app."
            ),
            "{alert}"
        );
        assert_eq!(alert["return_presses"], "Keep open", "{alert}");
        // While the question is there everything goes on, and trying again changes nothing.
        assert!(is_reached(&mac.data()));
        for again in [
            json!({ "do": "quit" }),
            json!({ "do": "quit_event" }),
            json!({ "do": "menu_key", "key": "q" }),
        ] {
            app.tell(&again);
        }
        thread::sleep(A_MOMENT);
        assert!(app.is_running(), "{way}");
        // Return is the button that has it, and here the owner only presses the key.
        if way == "the menu" {
            assert_eq!(app.does("return"), true);
        } else {
            app.press("Keep open");
        }
        until("no question", || app.does("alert").is_null().then_some(()));
        thread::sleep(A_MOMENT);
        assert!(app.does("alert").is_null(), "{way}: asked twice");
        assert!(app.is_running(), "{way}");
        assert!(is_reached(&mac.data()));
    }
    // A question that goes away without an answer isn't a yes.
    app.tell(&json!({ "do": "quit" }));
    app.alert();
    app.does("close_alert");
    until("no question", || app.does("alert").is_null().then_some(()));
    thread::sleep(A_MOMENT);
    assert!(app.is_running());
    app.tell(&json!({ "do": "quit" }));
    app.alert();
    app.press("Quit");
    assert!(app.ended().success());
    // The server has ended as it should.
    assert!(!mac.data().join(SERVER_FILE).exists());
    assert!(app.log().contains("stopping"), "{}", app.log());
}

/// Whoever works at this Mac meanwhile, or another try, can take the front at any moment. The Mac
/// tells that to the question, and it lets go of Return. This looks at the driver, not at the app.
#[test]
fn return_gets_to_a_question_although_another_program_was_in_front() {
    let mac = Mac::new();
    mac.fill(|bench| {
        let agent = bench.agent("agent-a", "one");
        let issue = bench.issue("one");
        bench.store.claim(&agent.ctx(), &issue, false, &[]).unwrap();
    });
    let app = mac.start();
    app.page();
    app.tell(&json!({ "do": "quit" }));
    app.alert();
    assert_eq!(app.does("the_front_goes"), true);
    assert_eq!(app.does("return"), true);
    until("no question", || app.does("alert").is_null().then_some(()));
}

/// Its first moments count too: it doesn't know yet who is at work.
#[test]
fn quitting_while_it_starts_asks_as_well() {
    let mac = Mac::new();
    // Whoever holds the folder keeps it from starting for a second, and then it looks for the
    // folder on a slow disk.
    let held = Home::open(&mac.data()).unwrap();
    let mut app = mac.start();
    app.send(json!({ "do": "slow_disk", "ms": 60_000 }));
    let name = app.does("identifier").as_str().unwrap().to_owned();
    assert!(left_in_tmp(&name) > 0);
    app.tell(&json!({ "do": "quit" }));
    let alert = app.alert();
    assert!(alert["texts"].to_string().contains("can’t tell"), "{alert}");
    app.press("Quit");
    app.ended();
    drop(held);
    // It was still its turn.
    assert_eq!(left_in_tmp(&name), 0);
}

#[test]
fn quitting_with_nobody_at_work_just_quits() {
    let mac = Mac::new();
    let mut app = mac.start();
    app.page();
    app.tell(&json!({ "do": "menu_key", "key": "q" }));
    assert!(app.ended().success());
    assert!(!mac.data().join(SERVER_FILE).exists());
    assert!(app.asked_nothing("ask"));
}

/// Nobody is there then who could be asked.
/// The Mac says it one way, Control and C in a Terminal another, and a Terminal that is closed
/// a third.
#[test]
fn a_mac_that_shuts_down_ends_it_in_an_orderly_way() {
    let mac = Mac::new();
    mac.fill(|bench| {
        let agent = bench.agent("agent-a", "one");
        let issue = bench.issue("one");
        bench.store.claim(&agent.ctx(), &issue, false, &[]).unwrap();
    });
    for name in ["TERM", "INT", "HUP"] {
        let mut app = mac.start();
        app.page();
        assert!(app.signal(name));
        assert!(app.ended().success(), "{name}");
        assert!(!mac.data().join(SERVER_FILE).exists(), "{name}");
        assert!(app.log().contains("stopping"), "{name}: {}", app.log());
        // The database was closed, and all of it is in one file.
        assert!(mac.data().join("nonlinear.db").exists());
        assert!(!mac.data().join("nonlinear.db-wal").exists(), "{name}");
        assert!(app.asked_nothing("ask"), "{name}");
    }
}

/// Everybody on this Mac may put something into /tmp. A pipe there would hold up whoever opens it.
#[test]
fn a_pipe_in_the_place_of_the_turn_holds_nobody_up() {
    let mac = Mac::new();
    let mut app = mac.start();
    app.page();
    let name = app.does("identifier").as_str().unwrap().to_owned();
    let pipe = PathBuf::from(format!("/tmp/{name}.starting"));
    let put_it_there = || {
        until("no turn", || (!pipe.exists()).then_some(()));
        let made = Command::new("/usr/bin/mkfifo").arg(&pipe).status();
        assert!(made.unwrap().success());
    };
    // It is there when the app ends, and when the next one starts.
    put_it_there();
    let since = Instant::now();
    assert!(app.shut_down());
    let ended = within(*LONG / 4, || app.child.try_wait().unwrap());
    let again = mac.start();
    let comes = ended.is_some() && catch_unwind(AssertUnwindSafe(|| again.page())).is_ok();
    drop(again);
    fs::remove_file(&pipe).unwrap();
    assert!(comes, "{:?}", since.elapsed());
}

/// The owner quits, and changes their mind while the old one is still putting its things away.
#[test]
fn quit_and_opened_again_at_once_there_is_a_nonlinear() {
    let mac = Mac::new();
    let mut old = mac.start();
    old.page();
    // A call that never gets finished. The end waits some seconds for it.
    let port = ServerFile::read(&mac.data()).unwrap().port;
    let mut call = TcpStream::connect(("127.0.0.1", port)).unwrap();
    write!(
        call,
        "POST /v1/call HTTP/1.1\r\nhost: 127.0.0.1:{port}\r\nauthorization: Bearer {}\r\n\
         content-type: application/json\r\ncontent-length: 100\r\n\r\n{{",
        old.key(&old.page())
    )
    .unwrap();
    // How long the new one takes to get that far is up to this Mac. The old one is in the middle
    // of its end until then.
    assert_eq!(old.send(json!({ "hold_the_end": true })), true);
    old.tell(&json!({ "do": "quit" }));
    old.asked("an_end_that_waits");
    let new = mac.start();
    // It is told to wait, or it has waited long enough by itself.
    let first = until("a window", || {
        let all = new.windows();
        let mut labels = all.as_object()?.keys();
        labels.next().cloned()
    });
    assert!(old.is_running(), "the old one was too quick for this");
    new.loaded(&first);
    let shown = new.js(&first, "document.body.innerText");
    assert!(shown.as_str().unwrap().contains("already open"), "{shown}");
    old.tell(&json!({ "hold_the_end": false }));
    assert!(old.ended().success());
    new.js(&first, "document.querySelector('button').click()");
    let page = new.page();
    let basics = new.call(&page, &json!({ "window": "basics" }));
    assert_eq!(basics["status"], 200, "{basics}");
}

#[test]
fn a_second_start_shows_the_window_of_the_first_and_ends() {
    let mac = Mac::new();
    let app = mac.start();
    let page = app.page();
    app.with(&page, "red");
    until("a hidden window", || {
        (app.windows()[&page]["visible"] == false).then_some(())
    });
    let mut second = mac.start();
    assert!(second.ended().success());
    assert_eq!(app.window("page-"), page);
    // On another folder it is another app.
    let other = Mac::new();
    let mut third = other.start();
    third.page();
    assert!(third.is_running());
}

/// As when the owner opens it in the moment in which it starts at login.
#[test]
fn starts_at_the_same_moment_give_one_app() {
    for _ in 0..2 {
        let mac = Mac::new();
        // A shell often has a folder of its own for what is there for the moment.
        let start = |at: usize| {
            let folder = mac.dir.path().join(format!("tmp-{at}"));
            fs::create_dir(&folder).unwrap();
            let mut command = mac.command();
            command.env("TMPDIR", folder);
            App::start(command)
        };
        let mut all: Vec<App> = (0..4).map(start).collect();
        let left = until("three that end", || {
            let left: Vec<usize> = (0..all.len()).filter(|at| all[*at].is_running()).collect();
            (left.len() == 1).then(|| left[0])
        });
        all[left].page();
        for (at, app) in all.iter_mut().enumerate() {
            if at != left {
                assert!(app.ended().success(), "{}", app.log());
            }
        }
        thread::sleep(Duration::from_millis(300));
        assert!(all[left].is_running());
        assert_eq!(all[left].windows().as_object().unwrap().len(), 1);
        // The last one takes away what all of them had in /tmp.
        let name = all[left].does("identifier").as_str().unwrap().to_owned();
        assert!(left_in_tmp(&name) > 0);
        assert!(all[left].shut_down());
        all[left].ended();
        assert_eq!(left_in_tmp(&name), 0);
    }
}

// ---- When something goes wrong ----

// ---- The start at login ----

/// Started as the Mac does it when the owner logs in.
fn at_login(mac: &Mac) -> App {
    let mut command = mac.command();
    command.arg("--at-login");
    App::start(command)
}

/// Whoever starts the Mac wants to do something else first, and agents need only the server.
#[test]
fn started_at_login_it_stays_out_of_sight_until_somebody_wants_it() {
    let mac = Mac::new();
    mac.fill(|_| ());
    for way in ["the Dock", "the menu", "a second start"] {
        let app = at_login(&mac);
        let page = until("a window with our page", || {
            let all = app.windows();
            let mut labels = all.as_object()?.keys();
            labels.find(|label| label.starts_with("page-")).cloned()
        });
        app.loaded(&page);
        assert!(is_reached(&mac.data()));
        assert_ne!(app.does("bar"), Value::Null);
        // The Mac starts it again, for whatever reason. That is still nobody who wants it.
        if way == "the Dock" {
            assert!(at_login(&mac).ended().success());
            thread::sleep(A_MOMENT);
        }
        let all = app.windows();
        assert_eq!(all.as_object().unwrap().len(), 1, "{all}");
        assert_eq!(all[&page]["visible"], false, "{way}: {all}");
        match way {
            "the Dock" => drop(app.does("dock_click")),
            "the menu" => {
                app.menu("View", "Waiting on you");
            }
            _ => assert!(mac.start().ended().success()),
        }
        assert_eq!(app.window("page-"), page, "{way}");
    }
}

/// The Mac may open the app again by itself after somebody has logged in, because it was open before.
/// The start at login comes second then. It isn't somebody who wants to see something.
#[test]
fn a_second_start_at_login_leaves_the_window_as_it_is() {
    let mac = Mac::new();
    mac.fill(|_| ());
    let app = mac.start();
    let page = app.page();
    // It goes on by itself from "/" to the page that it begins with.
    until("the first page", || {
        let its = app.windows()[&page]["url"].as_str()?.to_owned();
        (!its.ends_with('/')).then_some(())
    });
    let once_more = || {
        let before = app.windows();
        assert!(at_login(&mac).ended().success());
        thread::sleep(A_MOMENT);
        assert_eq!(app.windows(), before);
        before[&page]["visible"].clone()
    };
    assert_eq!(once_more(), true);
    app.with(&page, "red");
    until("a hidden window", || {
        (app.windows()[&page]["visible"] == false).then_some(())
    });
    assert_eq!(once_more(), false);
    // Whoever starts it by hand wants to see it.
    assert!(mac.start().ended().success());
    assert_eq!(app.window("page-"), page);
    assert_eq!(once_more(), true);
}

/// A click that comes while it still starts isn't forgotten.
#[test]
fn whoever_wants_it_while_it_starts_at_login_gets_it() {
    let mac = Mac::new();
    mac.fill(|_| ());
    // Whoever holds the folder keeps it from starting for a second.
    let held = Home::open(&mac.data()).unwrap();
    let app = at_login(&mac);
    app.does("dock_click");
    drop(held);
    app.page();
}

/// Nobody else would say why no agent gets an answer. And if the data is gone, an empty start
/// must not go unseen.
#[test]
fn what_the_owner_has_to_know_is_shown_at_login_too() {
    let mac = Mac::new();
    fs::write(mac.data(), "a file").unwrap();
    let app = at_login(&mac);
    let problem = app.window("problem-");
    app.loaded(&problem);
    let shown = app.text(&problem);
    assert!(
        shown.contains("There is a file in the place of the folder"),
        "{shown}"
    );
    assert_eq!(fs::read_to_string(mac.data()).unwrap(), "a file");
    drop(app);
    fs::remove_file(mac.data()).unwrap();
    at_login(&mac).page();
}

/// This one goes through the plugin itself. It writes a file into the home of this try, which
/// no Mac ever reads.
#[test]
fn the_mac_is_told_to_start_it_out_of_sight() {
    let mac = Mac::new();
    let library = mac.dir.path().join("home/Library");
    fs::create_dir(&library).unwrap();
    let app = mac.start();
    app.page();
    let at_login = |on: Option<bool>| app.send(json!({ "do": "at_login", "on": on }));
    assert_eq!(at_login(None), false);
    assert_eq!(at_login(Some(false)), false);
    assert_eq!(at_login(Some(true)), true);
    let file = library.join("LaunchAgents/Nonlinear.plist");
    let told = || {
        let mut read = Command::new("/usr/bin/plutil");
        read.args(["-extract", "ProgramArguments", "json", "-o", "-"]);
        serde_json::from_slice::<Value>(&read.arg(&file).output().unwrap().stdout).unwrap()
    };
    let program = program().canonicalize().unwrap();
    assert_eq!(told(), json!([program, "--at-login"]));
    assert_eq!(at_login(None), true);
    // The app was moved, and the file names the old place. The Mac starts nothing then.
    let text = fs::read_to_string(&file).unwrap();
    let old = text.replace(
        program.to_str().unwrap(),
        "/Applications/Old.app/Contents/x",
    );
    assert_ne!(old, text);
    fs::write(&file, old).unwrap();
    assert_eq!(at_login(None), false);
    // Turning it on again mends that.
    assert_eq!(at_login(Some(true)), true);
    assert_eq!(told(), json!([program, "--at-login"]));
    fs::write(&file, "nothing that a Mac understands").unwrap();
    assert_eq!(at_login(Some(false)), false);
    assert!(!file.exists());
}

/// The Mac runs a downloaded app that nobody has moved from a folder that is gone later.
#[test]
fn from_a_passing_place_it_never_starts_at_login() {
    let mac = Mac::new();
    let folder = mac.dir.path().join("AppTranslocation/6B/d");
    fs::create_dir_all(&folder).unwrap();
    let program = folder.join("nonlinear-app");
    fs::copy(self::program(), &program).unwrap();
    let like = mac.command();
    let mut command = Command::new(program);
    command
        .env_clear()
        .envs(like.get_envs().map(|(name, value)| (name, value.unwrap())))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let app = App::start(command);
    app.page();
    let answer = app.send(json!({ "do": "at_login", "on": true }));
    let why = answer["error"].as_str().unwrap_or_default();
    assert!(why.contains("your Applications folder"), "{answer}");
    assert!(!mac.dir.path().join("home/Library/LaunchAgents").exists());
    assert_eq!(app.send(json!({ "do": "at_login" })), false);
}

#[test]
fn a_problem_at_the_start_is_shown_and_try_again_starts_anew() {
    let mac = Mac::new();
    fs::write(mac.data(), "a file").unwrap();
    let app = mac.start();
    let problem = app.window("problem-");
    app.loaded(&problem);
    let shown = app.js(&problem, "document.body.innerText");
    let shown = shown.as_str().unwrap();
    assert!(
        shown.contains("There is a file in the place of the folder"),
        "{shown}"
    );
    assert!(shown.contains(mac.data().to_str().unwrap()), "{shown}");
    let buttons = "[...document.querySelectorAll('button')].map((one) => one.textContent)";
    assert_eq!(
        app.js(&problem, buttons),
        json!(["Try again", "Show previous location in Finder", "Quit"])
    );
    assert_eq!(
        app.js(&problem, "document.activeElement.textContent"),
        "Try again"
    );
    // It is still wrong, so it says so again.
    app.js(&problem, "document.querySelector('button').click()");
    let again = until("another try", || {
        let label = app.window("problem-");
        (label != problem).then_some(label)
    });
    fs::remove_file(mac.data()).unwrap();
    app.loaded(&again);
    app.js(&again, "document.querySelector('button').click()");
    let page = app.page();
    assert_eq!(
        app.call(&page, &json!({ "window": "basics" }))["status"],
        200
    );
    until("only the page", || {
        (app.windows().as_object().unwrap().len() == 1).then_some(())
    });
}

#[test]
fn a_folder_that_goes_away_stops_it_and_says_so() {
    let mac = Mac::new();
    let mut app = mac.start();
    let page = app.page();
    let old_key = app.key(&page);
    let away = mac.dir.path().join("away");
    fs::rename(mac.data(), &away).unwrap();
    // Anything that the page asks for notices it.
    app.notices(&page);
    let problem = app.window("problem-");
    app.loaded(&problem);
    let shown = app.js(&problem, "document.body.innerText");
    let shown = shown.as_str().unwrap();
    assert!(shown.contains("Nonlinear has stopped"), "{shown}");
    assert!(shown.contains("moved"), "{shown}");
    // Nothing new was begun where it was.
    assert!(!mac.data().exists());
    // What was written in the old window can still be read there.
    assert_eq!(app.windows()[&page]["visible"], true);
    // The step names the button that leads there, and what has to be put there.
    let step = "press “Show previous location in Finder”, and move it into the folder that opens. Its \
                name has to be “data”";
    assert!(shown.contains(step), "{shown}");
    app.click(&problem, "Show previous location in Finder");
    let above = mac.data().parent().unwrap().to_owned();
    assert_eq!(app.asked("show_inside"), above.to_str().unwrap());
    fs::rename(&away, mac.data()).unwrap();
    app.js(&problem, "document.querySelector('button').click()");
    let new = until("a new page", || {
        let label = app.window("page-");
        if label == page {
            // The old one may be found first.
            let all = app.windows();
            let mut all = all.as_object().unwrap().keys();
            return all
                .find(|one| one.starts_with("page-") && **one != page)
                .cloned();
        }
        Some(label)
    });
    app.loaded(&new);
    assert_eq!(
        app.call(&new, &json!({ "window": "basics" }))["status"],
        200
    );
    // In between somebody else may have had the port, and the old window's key with it.
    let new_key = app.key(&new);
    assert_ne!(new_key, old_key);
    app.js(&new, &format!("window.keptKey = '{old_key}'"));
    let refused = app.call(&new, &json!({ "window": "basics" }));
    assert_eq!(refused["status"], 401, "{refused}");
    app.js(&new, &format!("window.keptKey = '{new_key}'"));
    // The old one is only a window now: it closes, and nothing else happens.
    app.with(&page, "red");
    until("a closed window", || {
        app.windows().get(&page).is_none().then_some(())
    });
    assert!(app.is_running());
    // `Quit` on the page about a problem ends it.
    fs::rename(mac.data(), &away).unwrap();
    app.notices(&new);
    let problem = app.window("problem-");
    app.loaded(&problem);
    app.js(
        &problem,
        "[...document.querySelectorAll('button')].at(-1).click()",
    );
    app.ended();
}

/// The server is over, and something in it still waits for the disk and holds the folder. That is
/// no other copy of Nonlinear.
#[test]
fn trying_again_waits_for_what_the_old_server_still_does() {
    let mac = Mac::new();
    let app = mac.start();
    let page = app.page();
    let hold = |on: bool| app.send(json!({ "hold_the_store": on }));
    let press = |window: &str| app.js(window, "document.querySelector('button').click()");
    assert_eq!(hold(true), true);
    let away = mac.dir.path().join("away");
    fs::rename(mac.data(), &away).unwrap();
    app.notices(&page);
    let first = app.window("problem-");
    app.loaded(&first);
    fs::rename(&away, mac.data()).unwrap();
    press(&first);
    let second = until("another problem", || {
        Some(app.window("problem-")).filter(|label| *label != first)
    });
    app.loaded(&second);
    let shown = app.js(&second, "document.body.innerText");
    let shown = shown.as_str().unwrap();
    assert!(!shown.contains("already open"), "{shown}");
    assert!(shown.contains("waiting for the disk"), "{shown}");
    let buttons = "[...document.querySelectorAll('button')].map((one) => one.textContent)";
    assert_eq!(app.js(&second, buttons), json!(["Try again", "Quit"]));
    // It lets go while the owner tries again, so nobody has to press twice.
    press(&second);
    thread::sleep(A_MOMENT);
    assert_eq!(app.windows().as_object().unwrap().len(), 2);
    hold(false);
    let new = until("a new page", || {
        let all = app.windows();
        let mut labels = all.as_object()?.keys();
        labels
            .find(|label| label.starts_with("page-") && **label != page)
            .cloned()
    });
    app.loaded(&new);
    let basics = app.call(&new, &json!({ "window": "basics" }));
    assert_eq!(basics["status"], 200, "{basics}");
    // The old one has closed its database in order, so nothing is missing and nobody is told so.
    let told = app.call(&new, &json!("ask_list"));
    assert_eq!(told["status"], 200, "{told}");
    assert!(!told.to_string().contains("cut off"), "{told}");
}

/// As long as another program has the database open, SQLite leaves everything in the log when the
/// old server closes it. So if that was taken out, the newest work is only in there, and the
/// owner has to hear of it.
#[test]
fn trying_again_without_the_log_says_that_work_may_be_missing() {
    let mac = Mac::new();
    // This one is in the database itself, and the second one only in the log.
    mac.fill(|bench| drop(bench.issue("one")));
    let app = mac.start();
    let page = app.page();
    let new = json!({ "create": { "issue": { "title": "two" }, "anyway": true } });
    assert_eq!(app.call(&page, &new)["status"], 200);
    let database = mac.data().join("nonlinear.db");
    let mut other = Command::new("/usr/bin/sqlite3")
        .env_clear()
        .env("HOME", mac.dir.path().join("home"))
        .arg(&database)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    // It has the database open until its input ends.
    let mut to = other.stdin.take().unwrap();
    to.write_all(b"SELECT count(*) FROM issues;\n").unwrap();
    let mut said = String::new();
    let mut from = BufReader::new(other.stdout.take().unwrap());
    from.read_line(&mut said).unwrap();
    assert_eq!(said.trim(), "2");

    assert_eq!(app.send(json!({ "hold_the_store": true })), true);
    let (away, aside) = (mac.dir.path().join("away"), mac.dir.path().join("aside"));
    fs::rename(mac.data(), &away).unwrap();
    app.notices(&page);
    let problem = app.window("problem-");
    app.loaded(&problem);
    fs::create_dir(&aside).unwrap();
    for file in ["nonlinear.db-wal", "nonlinear.db-shm"] {
        fs::rename(away.join(file), aside.join(file)).unwrap();
    }
    fs::rename(&away, mac.data()).unwrap();
    app.js(&problem, "document.querySelector('button').click()");
    app.send(json!({ "hold_the_store": false }));
    let next = until("a new page", || {
        let all = app.windows();
        let mut labels = all.as_object()?.keys();
        labels
            .find(|label| label.starts_with("page-") && **label != page)
            .cloned()
    });
    app.loaded(&next);
    let there = |id: &str| app.call(&next, &json!({ "view": { "id": id } }))["status"].clone();
    assert_eq!((there("TST-1"), there("TST-2")), (json!(200), json!(404)));
    let told = app.call(&next, &json!("ask_list")).to_string();
    assert!(told.contains("the newest work may be missing"), "{told}");
    drop(to);
    other.wait().unwrap();
}

/// The same when the owner has had enough. The database is closed before the app is gone.
#[test]
fn quitting_waits_for_what_the_old_server_still_does() {
    let mac = Mac::new();
    let mut app = mac.start();
    let page = app.page();
    assert_eq!(app.send(json!({ "hold_the_store": true })), true);
    let away = mac.dir.path().join("away");
    fs::rename(mac.data(), &away).unwrap();
    app.notices(&page);
    let problem = app.window("problem-");
    app.loaded(&problem);
    fs::rename(&away, mac.data()).unwrap();
    assert!(mac.data().join("nonlinear.db-wal").exists());
    app.js(
        &problem,
        "[...document.querySelectorAll('button')].at(-1).click()",
    );
    thread::sleep(A_MOMENT);
    assert!(app.is_running(), "{}", app.log());
    app.tell(&json!({ "hold_the_store": false }));
    assert!(app.ended().success());
    assert!(!mac.data().join("nonlinear.db-wal").exists());
}

/// It has just been told to try again, and the new server isn't there yet.
#[test]
fn quitting_while_it_tries_again_waits_as_well() {
    for lets_go in [true, false] {
        let mac = Mac::new();
        let mut app = mac.start();
        let page = app.page();
        assert_eq!(app.send(json!({ "hold_the_store": true })), true);
        let away = mac.dir.path().join("away");
        fs::rename(mac.data(), &away).unwrap();
        app.notices(&page);
        let problem = app.window("problem-");
        app.loaded(&problem);
        fs::rename(&away, mac.data()).unwrap();
        app.js(&problem, "document.querySelector('button').click()");
        assert!(app.shut_down());
        thread::sleep(A_MOMENT);
        assert!(app.is_running(), "{}", app.log());
        let wal = mac.data().join("nonlinear.db-wal");
        if lets_go {
            app.tell(&json!({ "hold_the_store": false }));
            assert!(app.ended().success());
        } else {
            // It can't wait for ever, but then it says so. This start never had the folder, so
            // nobody waits for it as for one that did.
            let since = Instant::now();
            assert!(app.ended().success());
            let long = since.elapsed();
            assert!(long < Duration::from_secs(15), "{long:?}");
        }
        // It is closed in an orderly way all the same, so all of it is in the database.
        assert!(!wal.exists());
        let log = app.log();
        assert_eq!(log.contains("without waiting"), !lets_go, "{log}");
    }
}

/// Whenever in the very first start it is told to end. The database is made in there somewhere.
#[test]
fn ending_in_the_middle_of_the_start_leaves_a_closed_database() {
    for after in [0, 10, 25, 50, 100, 200] {
        let mac = Mac::new();
        let mut app = mac.start();
        until("a database", || {
            mac.data().join("nonlinear.db").exists().then_some(())
        });
        thread::sleep(Duration::from_millis(after));
        assert!(app.shut_down());
        assert!(app.ended().success(), "{after}: {}", app.log());
        assert!(!mac.data().join("nonlinear.db-wal").exists(), "{after}");
        assert!(!mac.data().join(SERVER_FILE).exists(), "{after}");
    }
}

/// It has to get up before it can stop, and both can take a while. If the app didn't wait, the
/// log would stay beside the database, and `server.json` too if it was just written. Then the
/// next start would tell the owner that Nonlinear was cut off.
#[test]
fn quitting_waits_for_a_start_as_long_as_for_a_server_that_runs() {
    let mac = Mac::new();
    let mut command = mac.command();
    command.env("NONLINEAR_TRIAL_DISK_TAKES", "7000");
    let mut app = App::start(command);
    // From here on the start has the folder.
    app.asked("the_disk");
    assert!(app.shut_down());
    assert!(app.ended().success());
    assert!(!app.log().contains("without waiting"), "{}", app.log());
    assert!(mac.data().join("nonlinear.db").exists(), "{}", app.log());
    for left in ["nonlinear.db-wal", SERVER_FILE] {
        assert!(!mac.data().join(left).exists(), "{left}: {}", app.log());
    }
}

/// A disk that sleeps, or one in the network. The owner doesn't wait for it.
#[test]
fn a_disk_that_takes_long_holds_nobody_up() {
    let mac = Mac::new();
    let app = mac.start();
    let page = app.page();
    let has_problem = || {
        let all = app.windows();
        let mut labels = all.as_object().unwrap().keys();
        labels.any(|label| label.starts_with("problem-"))
    };
    app.send(json!({ "do": "slow_disk", "ms": 8000 }));
    let away = mac.dir.path().join("away");
    fs::rename(mac.data(), &away).unwrap();
    app.notices(&page);
    fs::rename(&away, mac.data()).unwrap();
    // It has stopped, and asks for its folder now. The red button works all the same.
    app.with(&page, "red");
    until("a hidden window", || {
        (app.windows()[&page]["visible"] == false).then_some(())
    });
    assert!(!has_problem());
    let problem = app.window("problem-");
    app.loaded(&problem);
    app.click(&problem, "Show folder in Finder");
    // The page answers while the disk doesn't.
    thread::sleep(A_MOMENT);
    assert_eq!(app.js(&problem, "1 + 1"), 2);
    assert!(app.asked_nothing("show_in_finder"));
    let asked = app.asked("show_in_finder");
    assert_eq!(asked["path"], mac.data().to_str().unwrap());
}

/// The button has the focus, so one Return presses it. An empty Nonlinear in the old place
/// would look as if all issues were gone, and the agents would go on working in that one.
#[test]
fn trying_again_while_the_data_is_away_begins_nothing_new() {
    let mac = Mac::new();
    let mut issue = String::new();
    mac.fill(|bench| issue = bench.issue("work"));
    let app = mac.start();
    let mut page = app.page();
    let away = mac.dir.path().join("away");
    let kept = ["nonlinear.db", "nonlinear.db-wal", "nonlinear.db-shm"];
    for only_the_database in [false, true] {
        let (data, away) = (mac.data(), &away);
        let move_it = |from: &Path, to: &Path| {
            if !only_the_database {
                return fs::rename(from, to).unwrap();
            }
            fs::create_dir_all(to).unwrap();
            for name in kept.iter().filter(|name| from.join(name).exists()) {
                fs::rename(from.join(name), to.join(name)).unwrap();
            }
        };
        move_it(&data, away);
        app.notices(&page);
        let mut problem = app.window("problem-");
        app.loaded(&problem);
        // As often as somebody presses it.
        for again in ["Try again", "try again"] {
            app.keys(&problem, &["Enter"]);
            // The first button of the second page shows the folder, if that is there.
            if only_the_database && again == "try again" {
                app.asked("show_in_finder");
                app.click(&problem, again);
            }
            problem = app.next_problem(&problem);
            assert_eq!(data.exists(), only_the_database);
            assert!(!data.join("nonlinear.db").exists());
            assert!(!data.join(SERVER_FILE).exists());
        }
        let shown = app.text(&problem);
        assert!(
            shown.contains("Your issues aren’t where they were"),
            "{shown}"
        );
        assert!(shown.contains("has changed nothing"), "{shown}");
        assert!(!shown.contains("NONLINEAR_HOME"), "{shown}");
        assert_eq!(shown.contains("Show folder"), only_the_database);
        // Everything is there again as soon as the data is.
        move_it(away, &data);
        let again = ["Try again", "try again"][usize::from(only_the_database)];
        app.click(&problem, again);
        let old = std::mem::take(&mut page);
        page = until("a new page", || {
            let all = app.windows();
            let mut labels = all.as_object()?.keys();
            labels
                .find(|label| label.starts_with("page-") && **label != old)
                .cloned()
        });
        app.loaded(&page);
        let found = app.call(&page, &json!({ "view": { "id": issue } }));
        assert_eq!(found["status"], 200, "{found}");
        app.with(&old, "red");
        if only_the_database {
            continue;
        }
        until("one page", || {
            app.windows().get(&old).is_none().then_some(())
        });
    }
}

/// A home whose app has had this issue in its data folder, and was quit. Gives back the issue too.
fn with_an_old_start() -> (Mac, String) {
    let mac = Mac::new();
    let mut issue = String::new();
    mac.fill(|bench| {
        issue = bench.issue("work");
        bench.store.back_up().unwrap();
    });
    let mut app = mac.start();
    app.page();
    assert!(app.shut_down());
    assert!(app.ended().success());
    (mac, issue)
}

/// Nothing that begins an empty Nonlinear is there.
#[track_caller]
fn nothing_has_begun(data: &Path) {
    for made in ["nonlinear.db-wal", "keys.json", SERVER_FILE] {
        assert!(!data.join(made).exists(), "{made}");
    }
}

/// The app was quit, and what it had is gone when it is started the next time. A folder that is
/// missing or empty looks as on the first day then.
#[test]
fn data_that_has_gone_since_the_last_start_is_never_begun_anew() {
    let (mac, issue) = with_an_old_start();
    let (data, away) = (mac.data(), mac.dir.path().join("away"));
    let note = |make: &dyn Fn(&Path)| {
        let mut notes = files_in(&mac.dir.path().join("home/Library/Application Support"));
        notes.retain(|file| file.ends_with("had-a-database.txt"));
        assert_eq!(notes.len(), 1, "{notes:?}");
        make(&notes[0]);
    };
    // As when some program has made one in the place of theirs.
    let another = || {
        let mut sqlite = Command::new("/usr/bin/sqlite3");
        sqlite.env_clear().env("HOME", mac.dir.path().join("home"));
        sqlite.arg(data.join("nonlinear.db"));
        let made = sqlite.arg("CREATE TABLE notes(text)").status().unwrap();
        assert!(made.success());
    };
    for what in [
        "the folder",
        "all that is in it",
        "a note that is damaged",
        "another database in its place",
        "another database beside the backups",
        "one that is only half made",
        "the database",
    ] {
        let has_backups = ["another database beside the backups", "the database"].contains(&what);
        fs::rename(&data, &away).unwrap();
        match what {
            "all that is in it" => fs::create_dir(&data).unwrap(),
            "a note that is damaged" => note(&|note| fs::write(note, [0xff, 0]).unwrap()),
            "another database in its place" => {
                fs::create_dir(&data).unwrap();
                another();
            }
            // A first start that was cut off can look like this. Only the core can judge that, and
            // it has to know that there was one before.
            "one that is only half made" => {
                fs::create_dir(&data).unwrap();
                another();
                fs::write(data.join("nonlinear.db-journal"), "some").unwrap();
            }
            _ if has_backups => {
                fs::create_dir(&data).unwrap();
                fs::rename(away.join("backups"), data.join("backups")).unwrap();
                if what != "the database" {
                    another();
                }
            }
            _ => {}
        }
        let in_its_place = fs::read(data.join("nonlinear.db")).ok();
        // It is shown at login too, where no window comes by itself otherwise.
        let mut app = at_login(&mac);
        let mut problem = app.window("problem-");
        app.loaded(&problem);
        let shown = app.text(&problem);
        assert!(
            shown.contains("Your issues aren’t where they were"),
            "{what}: {shown}"
        );
        assert!(
            shown.contains("Nonlinear has changed nothing"),
            "{what}: {shown}"
        );
        assert_eq!(shown.contains("1 backup"), has_backups, "{shown}");
        // Only where nothing is left can somebody begin anew, and not inside of what somebody made.
        let may_begin = !has_backups && in_its_place.is_none();
        assert_eq!(
            shown.contains("Start over with an empty"),
            may_begin,
            "{shown}"
        );
        if !may_begin {
            app.js(&problem, "location.href = 'do:begin-anew'; 1");
            thread::sleep(A_MOMENT);
            assert!(app.does("alert").is_null(), "{what}");
        }
        let again = if data.exists() {
            "try again"
        } else {
            "Try again"
        };
        // Whatever is pressed without looking.
        for press in 1..=2 {
            app.keys(&problem, &["Enter"]);
            if data.exists() {
                // That button shows the folder.
                app.asked_times("show_in_finder", press);
            } else {
                problem = app.next_problem(&problem);
            }
            nothing_has_begun(&data);
        }
        app.click(&problem, again);
        problem = app.next_problem(&problem);
        nothing_has_begun(&data);
        assert_eq!(app.windows().as_object().unwrap().len(), 1, "{what}");
        assert_eq!(fs::read(data.join("nonlinear.db")).ok(), in_its_place);
        // It is as it was as soon as everything is back.
        if has_backups {
            fs::rename(data.join("backups"), away.join("backups")).unwrap();
        }
        if data.exists() {
            fs::remove_dir_all(&data).unwrap();
        }
        fs::rename(&away, &data).unwrap();
        app.click(&problem, again);
        let page = app.page();
        let found = app.call(&page, &json!({ "view": { "id": issue } }));
        assert_eq!(found["status"], 200, "{what}: {found}");
        assert!(app.shut_down());
        assert!(app.ended().success());
    }
}

/// The keys say that there was a Nonlinear, also if all the rest is gone, and the note too. A new
/// one would write its own over those of the agents.
#[test]
fn the_keys_of_an_old_one_keep_a_new_one_from_beginning() {
    let mac = Mac::new();
    let mut app = mac.start();
    app.page();
    assert!(app.shut_down());
    assert!(app.ended().success());
    let (data, away) = (mac.data(), mac.dir.path().join("away"));
    fs::rename(&data, &away).unwrap();
    fs::create_dir(&data).unwrap();
    let keys = data.join("keys.json");
    fs::write(&keys, "the keys of somebody's agents").unwrap();
    for has_a_note in [true, false] {
        if !has_a_note {
            let settings = mac.dir.path().join("home/Library/Application Support");
            let mut notes = files_in(&settings);
            notes.retain(|file| file.ends_with("had-a-database.txt"));
            assert_eq!(notes.len(), 1, "{notes:?}");
            fs::remove_file(&notes[0]).unwrap();
        }
        let mut app = mac.start();
        let problem = app.window("problem-");
        app.loaded(&problem);
        let shown = app.text(&problem);
        assert!(
            shown.contains("the database with your issues is missing"),
            "{shown}"
        );
        assert!(!shown.contains("Start over with an empty"), "{shown}");
        app.click(&problem, "try again");
        app.next_problem(&problem);
        assert!(!data.join("nonlinear.db").exists());
        let left = fs::read_to_string(&keys).unwrap();
        assert_eq!(left, "the keys of somebody's agents");
        assert!(app.shut_down());
        assert!(app.ended().success());
    }
}

/// On the first day of all, nobody has put a database there for the app to find. It has to keep the
/// note of the one that it has made.
#[test]
fn the_first_day_of_all_leaves_the_note_too() {
    let mac = Mac::new();
    let mut app = mac.start();
    app.page();
    assert!(app.shut_down());
    assert!(app.ended().success());
    fs::rename(mac.data(), mac.dir.path().join("away")).unwrap();
    let app = mac.start();
    let problem = app.window("problem-");
    app.loaded(&problem);
    let shown = app.text(&problem);
    assert!(
        shown.contains("Your issues aren’t where they were"),
        "{shown}"
    );
    // The Finder hides where it was, so a button leads there.
    app.click(&problem, "Show previous location in Finder");
    let above = fs::canonicalize(mac.data().parent().unwrap()).unwrap();
    let asked = app.asked("show_inside");
    assert_eq!(fs::canonicalize(asked.as_str().unwrap()).unwrap(), above);
    assert!(!mac.data().exists());
    // As the page says it for whoever has a second folder for backups: a new folder with that
    // name, and the newest one copied into it.
    let mut backups = files_in(&mac.dir.path().join("away/backups"));
    backups.retain(|file| file.ends_with("nonlinear.db"));
    fs::create_dir(mac.data()).unwrap();
    fs::copy(
        backups.iter().max().unwrap(),
        mac.data().join("nonlinear.db"),
    )
    .unwrap();
    app.click(&problem, "try again");
    app.page();
}

/// A start that was refused has seen a database too. It is noted then, and this run knows it also if
/// it can't note anything.
#[test]
fn a_database_that_was_only_seen_is_missed_too() {
    for can_note in [true, false] {
        let mac = Mac::new();
        mac.fill(|_| ());
        let settings = mac.dir.path().join("home/Library/Application Support");
        if !can_note {
            // Anybody can see that there is no note, and nobody can write one.
            fs::create_dir_all(&settings).unwrap();
            fs::set_permissions(&settings, Permissions::from_mode(0o500)).unwrap();
        }
        let held = Home::open(&mac.data()).unwrap();
        let mut app = mac.start();
        let problem = app.window("problem-");
        app.loaded(&problem);
        assert!(
            app.text(&problem).contains("already open"),
            "{}",
            app.text(&problem)
        );
        drop(held);
        fs::rename(mac.data(), mac.dir.path().join("away")).unwrap();
        if can_note {
            assert!(app.shut_down());
            assert!(app.ended().success());
            app = mac.start();
        } else {
            app.click(&problem, "Try again");
        }
        let problem = if can_note {
            app.window("problem-")
        } else {
            app.next_problem(&problem)
        };
        app.loaded(&problem);
        let shown = app.text(&problem);
        assert!(
            shown.contains("Your issues aren’t where they were"),
            "{can_note}: {shown}"
        );
        assert!(!mac.data().exists());
        assert_eq!(
            app.log().contains("couldn't note"),
            !can_note,
            "{}",
            app.log()
        );
        // Or the folder of this try could not be taken away.
        fs::set_permissions(&settings, Permissions::from_mode(0o700)).unwrap();
    }
}

/// Copies with another program, as the Finder does it with the Option key.
fn copy(from: &Path, to: &Path) {
    let copied = Command::new("/bin/cp").arg("-R").args([from, to]).status();
    assert!(copied.unwrap().success());
}

/// Whoever goes back to a backup by the steps of a page gets everything back that was in it, also
/// the attached files. They lie beside the backups, in a folder of their own.
#[test]
fn the_steps_with_a_backup_bring_the_attached_files_back_too() {
    for what in [
        "the folder",
        "all that is in it",
        "the database and the files",
        "the same, and a link is in the way",
    ] {
        let mac = Mac::new();
        let has_backups = !["the folder", "all that is in it"].contains(&what);
        let is_in_the_way = what == "the same, and a link is in the way";
        let (data, second) = (mac.data(), mac.dir.path().join("second"));
        fs::create_dir(&second).unwrap();
        let (mut issue, mut number) = (String::new(), 0);
        mac.fill(|bench| {
            let chosen = bench
                .store
                .set_second_backup_folder(&owner_ctx(), Some(&second), None);
            chosen.unwrap();
            issue = bench.issue("work");
            let (sha, _) = bench
                .store
                .save_blob(&owner_ctx(), &b"some text"[..])
                .unwrap();
            let file = bench.store.attach(&owner_ctx(), &issue, "notes.txt", &sha);
            number = file.unwrap().id;
            bench.store.back_up().unwrap();
        });
        let away = mac.dir.path().join("away");
        if has_backups {
            fs::create_dir(&away).unwrap();
            for name in ["nonlinear.db", "files"] {
                fs::rename(data.join(name), away.join(name)).unwrap();
            }
            if is_in_the_way {
                symlink("/nowhere", data.join("files")).unwrap();
            }
        } else {
            // Nothing but the note can say then that there was one.
            let mut app = mac.start();
            app.page();
            assert!(app.shut_down());
            assert!(app.ended().success());
            fs::rename(&data, &away).unwrap();
        }
        if what == "all that is in it" {
            fs::create_dir(&data).unwrap();
        }

        let app = mac.start();
        let problem = app.window("problem-");
        app.loaded(&problem);
        let shown = app.text(&problem);
        let says = |words: &str| assert!(shown.contains(words), "{what}: {words}: {shown}");
        // From here on only what the page says.
        let backups = if has_backups {
            if is_in_the_way {
                says(
                    "So move “files” out of Nonlinear’s folder too, keep it, and copy the folder \
                     “files” from “backups” into its place.",
                );
                fs::rename(data.join("files"), away.join("link")).unwrap();
            } else {
                says("Copy the folder “files” from “backups” into Nonlinear’s folder too");
            }
            data.join("backups")
        } else {
            says("Look inside for a folder with a name starting with “nonlinear-backup-”");
            says("and the folder “files” too, if there is one");
            let mut own = fs::read_dir(&second)
                .unwrap()
                .map(|one| one.unwrap().path());
            own.find(|own| {
                let name = own.file_name().unwrap().to_str().unwrap();
                name.starts_with("nonlinear-backup-")
            })
            .unwrap()
        };
        if what == "the folder" {
            says("make a new folder there with the name “data”");
            fs::create_dir(&data).unwrap();
        }
        let mut all = files_in(&backups);
        all.retain(|file| file.ends_with("nonlinear.db"));
        copy(all.iter().max().unwrap(), &data.join("nonlinear.db"));
        copy(&backups.join("files"), &data.join("files"));
        app.click(&problem, "try again");

        let page = app.page();
        let old = app.call(&page, &json!({ "view": { "id": issue } }));
        assert_eq!(old["status"], 200, "{what}: {old}");
        let file = json!({ "id": number, "version": null });
        let opened = app.call(&page, &json!({ "window": { "open_file": file } }));
        assert_eq!(opened["status"], 200, "{what}: {opened}");
        let asked = app.asked("open_file");
        let text = fs::read_to_string(asked["path"].as_str().unwrap()).unwrap();
        assert_eq!(text, "some text", "{what}");
    }
}

/// A copy from before a start can be newer than every backup. Then it knows attached files that no
/// backup has, and those are still in their place. Whoever does what the page says keeps them.
#[test]
fn going_back_to_a_copy_keeps_the_files_that_no_backup_has() {
    let mac = Mac::new();
    let data = mac.data();
    let mut attached = Vec::new();
    mac.fill(|bench| {
        let issue = bench.issue("work");
        for what in ["in both", "only in the backups", "after the backup"] {
            if what == "after the backup" {
                bench.store.back_up().unwrap();
            }
            let (sha, _) = bench
                .store
                .save_blob(&owner_ctx(), what.as_bytes())
                .unwrap();
            let name = format!("{what}.txt");
            let file = bench.store.attach(&owner_ctx(), &issue, &name, &sha);
            attached.push((name, file.unwrap().id, format!("{}/{sha}", &sha[..2])));
        }
    });
    // After a hard stop, the next start keeps a copy.
    let mut app = mac.start();
    let page = app.page();
    let new = json!({ "create": { "issue": { "title": "after the backup too" } } });
    assert_eq!(app.call(&page, &new)["status"], 200);
    assert!(app.signal("KILL"));
    app.ended();
    let mut app = mac.start();
    app.page();
    assert!(app.shut_down());
    assert!(app.ended().success());
    let away = mac.dir.path().join("away");
    fs::create_dir(&away).unwrap();
    fs::rename(data.join("nonlinear.db"), away.join("nonlinear.db")).unwrap();
    fs::rename(data.join("files").join(&attached[1].2), away.join("one")).unwrap();
    let beside_the_backups = data.join("backups/files");
    assert!(!beside_the_backups.join(&attached[2].2).exists());

    let app = mac.start();
    let problem = app.window("problem-");
    app.loaded(&problem);
    let shown = app.text(&problem);
    let says = |words: &str| assert!(shown.contains(words), "{words}: {shown}");
    // From here on only what the page says, and the text that it sends people to.
    says("take what was created last: what is in the newest folder in “before-start”");
    says("READ ME.txt in “before-start” says how, under WHAT TO DO");
    let copies = data.join("before-start");
    assert!(!copies.join("2").exists());
    for name in ["nonlinear.db", "nonlinear.db-wal"] {
        copy(&copies.join("1").join(name), &data.join(name));
    }
    if shown.contains("“files” out of Nonlinear’s folder") {
        fs::rename(data.join("files"), away.join("files")).unwrap();
        copy(&beside_the_backups, &data.join("files"));
    }
    app.click(&problem, "try again");

    let page = app.page();
    let open = |number: i64| {
        let file = json!({ "id": number, "version": null });
        app.call(&page, &json!({ "window": { "open_file": file } }))
    };
    let opened = open(attached[2].1);
    assert_eq!(opened["status"], 200, "{opened}");
    let asked = app.asked("open_file");
    let text = fs::read_to_string(asked["path"].as_str().unwrap()).unwrap();
    assert_eq!(text, "after the backup");
    assert_eq!(open(attached[0].1)["status"], 200);
    // This one was gone before. It is where the page says, and nothing from there is put over the
    // others.
    let (number, name) = (attached[1].1, &attached[1].2);
    assert_eq!(open(number)["status"], 404);
    says(
        "If an attached file is missing once Nonlinear runs again, “backups” may have it. READ \
         ME.txt says what to do then.",
    );
    assert!(beside_the_backups.join(name).is_file());
    let text = fs::read_to_string(copies.join("READ ME.txt")).unwrap();
    let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let leave = "If it isn't, leave it where it is: it may have newer files that no backup has.";
    assert!(text.contains(leave), "{text}");
}

/// A data folder with an issue, a backup of that, and one more issue after it.
fn with_a_backup() -> (Mac, PathBuf) {
    let mac = Mac::new();
    let mut backup = None;
    mac.fill(|bench| {
        bench.issue("in the backup");
        backup = Some(bench.store.back_up().unwrap().dir);
        bench.issue("after it");
    });
    (mac, backup.unwrap())
}

/// What is beside the data folder under a name that begins like this.
fn beside(mac: &Mac, begins: &str) -> Vec<String> {
    let all = fs::read_dir(mac.dir.path()).unwrap();
    let names = all.map(|entry| entry.unwrap().file_name().into_string().unwrap());
    names.filter(|name| name.starts_with(begins)).collect()
}

/// The titles of the first two issues, as a window's own server has them.
fn titles(app: &App, window: &str) -> Vec<String> {
    let rows = json!({ "window": { "rows": { "these": ["TST-1", "TST-2"] } } });
    let answer = app.call(window, &rows);
    assert_eq!(answer["status"], 200, "{answer}");
    let rows = answer["body"]["ok"]["rows"].as_array().unwrap().clone();
    let title = |row: &Value| row["title"].as_str().unwrap().to_owned();
    rows.iter().map(title).collect()
}

/// A backup is looked into in a window of its own, which a second server in the app shows
/// from a copy beside the data folder. When that window is gone, however it went, the server
/// ends and the copy goes. The backup itself is never opened.
#[test]
fn a_window_on_a_copy_of_a_backup_opens_and_closing_it_takes_the_copy_away() {
    const COPY: &str = "Opened backup of Nonlinear ";
    let (mac, backup) = with_a_backup();
    let backups = mac.data().join("backups");
    let whole = |folder: &Path| -> Vec<(PathBuf, Vec<u8>)> {
        let mut all: Vec<_> = files_in(folder)
            .into_iter()
            .map(|file| (file.clone(), fs::read(file).unwrap()))
            .collect();
        all.sort();
        all
    };
    let before = whole(&backups);
    assert!(!before.is_empty());
    let app = mac.start();
    let page = app.page();
    let look = json!({ "window": { "look_inside": { "backup": backup } } });
    let both = ["in the backup", "after it"];

    let answer = app.call(&page, &look);
    assert_eq!(answer["status"], 200, "{answer}");
    let copy = app.window("copy-");
    app.loaded(&copy);
    // It shows the backup, from a server of its own. The window of every day is as it was.
    assert_eq!(titles(&app, &copy), ["in the backup"]);
    assert_eq!(titles(&app, &page), both);
    assert_ne!(
        app.js(&copy, "location.port"),
        app.js(&page, "location.port")
    );
    assert_eq!(beside(&mac, COPY).len(), 1);
    // Nothing in it can be changed, and there is one at a time.
    let new = json!({ "create": { "issue": { "title": "into the backup" } } });
    assert_eq!(app.call(&copy, &new)["status"], 403);
    assert_eq!(app.call(&page, &look)["status"], 429);

    // The red button closes this window for good, and its copy goes with it.
    app.with(&copy, "red");
    until("the window on the copy to go", || {
        app.windows().get(&copy).is_none().then_some(())
    });
    until("the copy to go", || {
        beside(&mac, COPY).is_empty().then_some(())
    });
    assert_eq!(titles(&app, &page), both);

    // Once more, and this time the page closes it, as its bar does.
    let answer = app.call(&page, &look);
    assert_eq!(answer["status"], 200, "{answer}");
    let copy = app.window("copy-");
    app.loaded(&copy);
    assert_eq!(titles(&app, &copy), ["in the backup"]);
    app.key(&copy);
    // Nobody waits for the answer: the window that asked is gone by then.
    app.js(
        &copy,
        "fetch('/v1/call', { method: 'POST', headers: { Authorization: 'Bearer ' + \
         window.keptKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ \
         request_id: crypto.randomUUID(), place: { program: 'window', folder: '/' }, op: { \
         window: 'close_copy' } }) }); 1",
    );
    until("the window on the copy to go", || {
        app.windows().get(&copy).is_none().then_some(())
    });
    until("the copy to go", || {
        beside(&mac, COPY).is_empty().then_some(())
    });
    assert_eq!(titles(&app, &page), both);
    // The backups are byte for byte what they were.
    assert!(whole(&backups) == before, "the backups changed");
    let log = app.log();
    assert!(!log.contains("couldn't"), "{log}");
}

#[test]
fn the_red_button_and_command_w_say_where_a_backup_keeps_changed_files() {
    let (mac, backup) = with_a_backup();
    let app = mac.start();
    let page = app.page();
    let look = json!({ "window": { "look_inside": { "backup": backup } } });
    assert_eq!(app.call(&page, &look)["status"], 200);
    let copy = app.window("copy-");
    app.loaded(&copy);
    let kept = app.call(&copy, &json!({ "window": "kept_in_copies" }));
    let folder = Path::new(kept["body"]["ok"]["folder"].as_str().unwrap());
    fs::create_dir_all(folder).unwrap();
    let file = folder.join("mine.txt");
    fs::write(&file, "mine").unwrap();
    let question = "What you changed here is kept";
    for red in [true, false] {
        if red {
            app.red(&copy);
        } else {
            app.keys(&copy, &["cmd+w"]);
        }
        until("the question about what stays", || {
            app.text(&copy).contains(question).then_some(())
        });
        // Once the page has answered, the time limit must not dismiss the question.
        if red {
            thread::sleep(Duration::from_secs(2) + A_MOMENT);
        }
        assert!(app.text(&copy).contains(folder.to_str().unwrap()));
        app.keys(&copy, &["Escape"]);
        until("the question to go", || {
            (!app.text(&copy).contains(question)).then_some(())
        });
    }
    // The app hears of the last question a moment after it is on the screen. A press before that
    // still belongs to it.
    thread::sleep(A_MOMENT);
    // Now no answer at all. The window still goes, and the file still stays.
    app.js(
        &copy,
        "addEventListener('nonlinear:close-copy', e => e.stopImmediatePropagation(), true); 1",
    );
    let began = Instant::now();
    app.red(&copy);
    until("the silent window to go", || {
        app.windows().get(&copy).is_none().then_some(())
    });
    assert!(began.elapsed() >= Duration::from_secs(2));
    until("the copy of the database to go", || {
        (!folder.parent().unwrap().join("nonlinear.db").exists()).then_some(())
    });
    assert_eq!(fs::read(&file).unwrap(), b"mine");
}

/// Going back in the app itself: the server stops, the copy of the backup takes the place of
/// the data folder, and the app starts again with a new window on the backup. Everything
/// from before is whole in a folder beside it, and the owner is told.
#[test]
fn going_back_ends_in_a_new_window_on_the_backup_with_the_folder_from_before_beside_it() {
    let (mac, backup) = with_a_backup();
    let mut app = mac.start();
    let page = app.page();
    assert_eq!(titles(&app, &page), ["in the backup", "after it"]);

    let go = json!({ "window": { "go_back": { "backup": backup } } });
    let answer = app.call(&page, &go);
    assert_eq!(answer["status"], 200, "{answer}");
    // A new window, on a new server. The old one shows what is no longer so, and goes.
    let new = until("a new window on the backup", || {
        let all = app.windows();
        let mut all = all.as_object()?.iter();
        let is_new = |label: &str| label.starts_with("page-") && label != page;
        all.find(|(label, seen)| is_new(label) && seen["visible"] == true)
            .map(|(label, _)| label.clone())
    });
    app.loaded(&new);
    assert_eq!(titles(&app, &new), ["in the backup"]);
    until("the old window to go", || {
        app.windows().get(&page).is_none().then_some(())
    });

    // Beside the data folder: everything from before, whole, and nothing else of this.
    let before = beside(&mac, "Nonlinear before ");
    assert_eq!(before.len(), 1, "{before:?}");
    let kept = mac.dir.path().join(&before[0]);
    assert!(kept.join("nonlinear.db").is_file());
    assert!(kept.join("backups").is_dir());
    assert_eq!(beside(&mac, ".restoring-"), [] as [&str; 0]);
    // The window is told where that is, and the earlier backups came along.
    let view = app.call(&new, &json!({ "window": "backups" }));
    assert_eq!(view["status"], 200, "{view}");
    let view = &view["body"]["ok"];
    assert_eq!(view["before"][0]["name"], json!(before[0]), "{view}");
    assert_eq!(view["before"][0]["is_there"], true);
    assert!(view["snapshots"].as_array().unwrap().len() >= 2, "{view}");
    assert_eq!(view["leftover"], Value::Null);
    let log = app.log();
    assert!(log.contains("went back to a backup"), "{log}");
    assert!(!log.contains("didn't go back"), "{log}");

    // It ends in order, and the data folder that is there now says what happened.
    assert!(app.shut_down());
    assert!(app.ended().success());
    assert!(!mac.data().join(".going-back").exists());
    let home = Home::open(&mac.data()).unwrap();
    let store = Store::open(home, Arc::new(SystemClock)).unwrap();
    let told = store.open_asks().unwrap();
    let about = "Nonlinear went back to a backup.";
    let told: Vec<_> = told
        .iter()
        .filter(|ask| ask.question.starts_with(about))
        .collect();
    assert_eq!(told.len(), 1);
    assert!(
        told[0].question.contains(&before[0]),
        "{}",
        told[0].question
    );
}

/// The time of the newest backup, as the clock of this Mac shows it.
#[test]
fn a_time_is_shown_as_the_mac_shows_it() {
    let (mac, _) = with_an_old_start();
    fs::rename(mac.data().join("nonlinear.db"), mac.dir.path().join("away")).unwrap();
    for (locale, has_twelve_hours) in [("en_US", true), ("de_AT", false)] {
        let mut command = mac.command();
        command.args(["-AppleLocale", locale]);
        let app = App::start(command);
        let problem = app.window("problem-");
        app.loaded(&problem);
        let shown = app.text(&problem);
        // From today, or from a day with its name if midnight came since then.
        let (_, time) = shown.split_once("The newest backup is from ").unwrap();
        let (time, _) = time.split_once(". ").unwrap();
        let (day, time) = time.split_once(" at ").unwrap();
        assert!(day == "today" || day.contains(' '), "{locale}: {day}");
        let (_, minutes) = time.split_once(':').unwrap();
        let after = minutes
            .trim_start_matches(|c: char| c.is_ascii_digit())
            .trim();
        assert_eq!(
            ["AM", "PM"].contains(&after),
            has_twelve_hours,
            "{locale}: {time}"
        );
        assert_eq!(after.is_empty(), !has_twelve_hours, "{locale}: {time}");
    }
}

/// Somebody may really want to begin anew. That is a small button at the end, and then the Mac
/// asks. Only a click on the second button there is a yes.
#[test]
fn beginning_anew_takes_a_second_yes() {
    const BEGIN: &str = "Start over with an empty database…";
    let (mac, issue) = with_an_old_start();
    let (data, away) = (mac.data(), mac.dir.path().join("away"));
    fs::rename(&data, &away).unwrap();
    let mut app = mac.start();
    let problem = app.window("problem-");
    app.loaded(&problem);
    assert_eq!(
        app.js(
            &problem,
            "[...document.querySelectorAll('button')].at(-1).textContent"
        ),
        BEGIN
    );
    for no in ["close_alert", "Cancel"] {
        app.click(&problem, BEGIN);
        let alert = app.alert();
        // Side by side: the first of the two, Cancel, is at the right.
        assert_eq!(alert["buttons"], json!(["Start over", "Cancel"]));
        let texts = alert["texts"].to_string();
        assert!(texts.contains("look there first"), "{texts}");
        // Return presses neither of them. The Mac gives a button of this name Escape instead.
        assert_eq!(alert["return_presses"], Value::Null, "{alert}");
        let pressed = app.does("return");
        assert_eq!(pressed, "no button of the question has that key");
        // Nothing happens before the answer.
        thread::sleep(A_MOMENT);
        assert!(app.does("alert").is_object());
        assert!(!data.exists(), "{no}");
        match no {
            "Cancel" => app.press(no),
            _ => assert_eq!(app.does(no), true),
        }
        until("no question", || app.does("alert").is_null().then_some(()));
        thread::sleep(A_MOMENT);
        assert!(!data.exists(), "{no}");
        assert_eq!(app.window("problem-"), problem, "{no}");
    }
    // Somebody has tried again while the question was open. So the page that it was asked for is an
    // old one, and the yes counts for nothing.
    app.click(&problem, BEGIN);
    app.alert();
    app.click(&problem, "Try again");
    thread::sleep(A_MOMENT);
    app.press("Start over");
    let problem = app.next_problem(&problem);
    thread::sleep(A_MOMENT);
    assert!(!data.exists());
    assert_eq!(app.window("problem-"), problem);
    // What was asked is only about what was seen then: here it is back before the answer comes.
    app.click(&problem, BEGIN);
    app.alert();
    fs::rename(&away, &data).unwrap();
    app.press("Start over");
    let page = app.page();
    let old = app.call(&page, &json!({ "view": { "id": issue } }));
    assert_eq!(old["status"], 200, "{old}");
    assert!(app.shut_down());
    assert!(app.ended().success());
    fs::rename(&data, &away).unwrap();

    let mut app = mac.start();
    let problem = app.window("problem-");
    app.loaded(&problem);
    app.click(&problem, BEGIN);
    app.alert();
    app.press("Start over");
    let page = app.page();
    let old = app.call(&page, &json!({ "view": { "id": issue } }));
    assert_eq!(old["status"], 404, "{old}");
    assert!(app.shut_down());
    assert!(app.ended().success());
    // The next start asks nothing: there is a database again.
    mac.start().page();
    // And the old one is as it was.
    assert!(away.join("nonlinear.db").exists());
}

/// The note is about one folder. Whoever starts Nonlinear on another one has never had anything
/// there.
#[test]
fn another_folder_begins_without_a_question() {
    let (mac, _) = with_an_old_start();
    let other = mac.dir.path().join("another");
    let mut command = mac.command();
    command.env("NONLINEAR_HOME", &other);
    let app = App::start(command);
    app.page();
    assert!(other.join("nonlinear.db").exists());
}

/// Each of them is tried with real files in `src/reasons_tests.rs`. This is about what the owner
/// sees of one, and that everything is there again after it was put right.
#[test]
fn a_refusal_of_the_core_has_a_page_with_steps() {
    let (mac, issue) = with_an_old_start();
    let database = mac.data().join("nonlinear.db");
    let aside = mac.dir.path().join("aside");
    fs::rename(&database, &aside).unwrap();
    symlink(&aside, &database).unwrap();
    let app = mac.start();
    let problem = app.window("problem-");
    app.loaded(&problem);
    let shown = app.text(&problem);
    assert!(
        shown.contains("nonlinear.db in Nonlinear’s folder: it is a link"),
        "{shown}"
    );
    let steps = "[...document.querySelectorAll('#steps li')].map((one) => one.textContent)";
    let steps = app.js(&problem, steps);
    assert_eq!(steps.as_array().unwrap().len(), 2, "{steps}");
    assert_eq!(steps[1], "Press Try again.");
    let buttons = "[...document.querySelectorAll('button')].map((one) => one.textContent)";
    assert_eq!(
        app.js(&problem, buttons),
        json!(["Try again", "Show folder in Finder", "Quit"])
    );
    app.click(&problem, "Show folder in Finder");
    assert_eq!(
        app.asked("show_in_finder")["path"],
        mac.data().to_str().unwrap()
    );
    // Only what the page has a button for is done, and this one has none to begin anew.
    app.js(&problem, "location.href = 'do:begin-anew'; 1");
    thread::sleep(A_MOMENT);
    assert!(app.does("alert").is_null());
    fs::remove_file(&database).unwrap();
    fs::rename(&aside, &database).unwrap();
    app.click(&problem, "Try again");
    let page = app.page();
    let found = app.call(&page, &json!({ "view": { "id": issue } }));
    assert_eq!(found["status"], 200, "{found}");
}

/// There was nothing, so nobody may read that something is gone, or be asked to begin anew.
#[test]
fn a_first_start_that_fails_does_not_say_that_something_is_gone() {
    let mac = Mac::new();
    let closed = mac.dir.path().join("closed");
    fs::create_dir(&closed).unwrap();
    let data = closed.join("data");
    fs::set_permissions(&closed, Permissions::from_mode(0o500)).unwrap();
    let mut command = mac.command();
    command.env("NONLINEAR_HOME", &data);
    let app = App::start(command);
    let problem = app.window("problem-");
    app.loaded(&problem);
    let shown = app.text(&problem);
    // Before anything is asked of it, or the folder of a try that fails could not be taken away.
    fs::set_permissions(&closed, Permissions::from_mode(0o700)).unwrap();
    assert!(shown.contains("Nonlinear can’t start"), "{shown}");
    assert!(!shown.contains("where they were"), "{shown}");
    // There is no folder that could be shown.
    let buttons = "[...document.querySelectorAll('button')].map((one) => one.textContent)";
    assert_eq!(app.js(&problem, buttons), json!(["Try again", "Quit"]));
    app.click(&problem, "Try again");
    app.page();
    assert!(data.join("nonlinear.db").is_file());
}

/// After a hard stop, somebody has taken the database and its log away, and what is left belongs to
/// those two. A backup beside that gets no log of another database, whichever page is followed.
#[test]
fn the_steps_after_a_hard_stop_lead_back_to_the_backup() {
    let (mac, issue) = with_an_old_start();
    let data = mac.data();
    let mut app = mac.start();
    let page = app.page();
    let new = json!({ "create": { "issue": { "title": "after the backup" } } });
    assert_eq!(app.call(&page, &new)["status"], 200);
    assert!(app.signal("KILL"));
    app.ended();
    let away = mac.dir.path().join("away");
    fs::create_dir(&away).unwrap();
    for name in ["nonlinear.db", "nonlinear.db-wal"] {
        fs::rename(data.join(name), away.join(name)).unwrap();
    }
    let app = mac.start();
    let mut problem = app.window("problem-");
    app.loaded(&problem);
    let shown = app.text(&problem);
    let first = "move nonlinear.db-shm out of Nonlinear’s folder, and keep it. Then copy";
    assert!(shown.contains(first), "{shown}");
    // Whoever doesn't read that finds it out on the next page, before anything is spoiled.
    let mut backups: Vec<_> = files_in(&data.join("backups"));
    backups.retain(|file| file.ends_with("nonlinear.db"));
    let oldest = backups.iter().min().unwrap();
    fs::copy(oldest, data.join("nonlinear.db")).unwrap();
    app.click(&problem, "try again");
    problem = app.next_problem(&problem);
    let shown = app.text(&problem);
    let danger =
        "If you have put a backup or another nonlinear.db there, leave nonlinear.db-wal out";
    assert!(shown.contains(danger), "{shown}");
    fs::rename(data.join("nonlinear.db-shm"), away.join("nonlinear.db-shm")).unwrap();
    app.click(&problem, "try again");
    let page = app.page();
    let old = app.call(&page, &json!({ "view": { "id": issue } }));
    assert_eq!(old["status"], 200, "{old}");
}

/// Nobody can put that right in the window, so the only button is one that does something.
#[test]
fn a_copy_that_was_told_no_folder_says_what_it_is() {
    let mac = Mac::new();
    let mut command = mac.command();
    command.env_remove("NONLINEAR_HOME");
    let mut app = App::start(command);
    let problem = app.window("problem-");
    app.loaded(&problem);
    let shown = app.text(&problem);
    assert!(
        shown.contains("This copy of Nonlinear is for tests"),
        "{shown}"
    );
    assert!(!shown.contains("NONLINEAR_HOME"), "{shown}");
    // Whoever builds it reads the log.
    assert!(app.log().contains("NONLINEAR_HOME"), "{}", app.log());
    app.click(&problem, "Quit");
    assert!(app.ended().success());
}

// ---- What the page asks of the Mac ----

/// A copy for tests with one file in it, and how a call names that file.
fn with_a_file() -> (Mac, Value) {
    let mac = Mac::new();
    let mut number = 0;
    mac.fill(|bench| {
        let issue = bench.issue("one");
        let owner = owner_ctx();
        let (sha, _) = bench.store.save_blob(&owner, &b"some text"[..]).unwrap();
        let file = bench.store.attach(&owner_ctx(), &issue, "notes.txt", &sha);
        number = file.unwrap().id;
    });
    (mac, json!({ "id": number, "version": null }))
}

/// The server marks its copies, and the app only hands them on. So this goes through both.
#[test]
fn a_file_is_marked_by_the_time_it_is_opened_or_shown() {
    let (mac, file) = with_a_file();
    let app = mac.start();
    let page = app.page();
    for what in ["open_file", "show_in_finder"] {
        let done = app.call(&page, &json!({ "window": { what: file } }));
        assert_eq!(done["status"], 200, "{done}");
        let asked = app.asked(what);
        assert_eq!(asked["marked"], true, "{asked}");
    }
}

#[test]
fn a_file_is_opened_and_shown_as_the_server_gives_it_and_a_saved_copy_is_marked() {
    let (mac, file) = with_a_file();
    let app = mac.start();
    let page = app.page();
    let opened = app.call(&page, &json!({ "window": { "open_file": file } }));
    assert_eq!(opened["status"], 200, "{opened}");
    let asked = app.asked("open_file");
    assert!(
        asked["path"].as_str().unwrap().ends_with("notes.txt"),
        "{asked}"
    );
    let shown = app.call(&page, &json!({ "window": { "show_in_finder": file } }));
    assert_eq!(shown["status"], 200, "{shown}");
    let asked = app.asked("show_in_finder");
    assert!(
        asked["path"].as_str().unwrap().ends_with("notes.txt"),
        "{asked}"
    );
    let to = mac.dir.path().join("saved.txt");
    app.send(json!({ "answers": { "choose_place": to } }));
    let saved = app.call(&page, &json!({ "window": { "save_as": file } }));
    assert_eq!(saved["body"]["ok"], json!(to), "{saved}");
    assert_eq!(app.asked("choose_place"), "notes.txt");
    let note = Command::new("/usr/bin/xattr").arg(&to).output().unwrap();
    let notes = String::from_utf8_lossy(&note.stdout).into_owned();
    assert!(
        notes.lines().any(|line| line == "com.apple.quarantine"),
        "{notes}"
    );
    assert_eq!(fs::read_to_string(&to).unwrap(), "some text");
}

#[test]
fn more_windows_open_and_each_has_its_own_connections() {
    let mac = Mac::new();
    let app = mac.start();
    let page = app.page();
    let new = |address: &str| {
        app.call(
            &page,
            &json!({ "window": { "new_window": { "address": address } } }),
        )
    };
    // The web view gives six connections to all windows that share a store.
    for number in 0..8 {
        let answer = new(&format!("/issue/TST-{number}"));
        assert_eq!(answer["status"], 200, "{answer}");
        let label = format!("more-{number}");
        app.loaded(&label);
        assert_eq!(
            app.js(&label, "location.pathname"),
            format!("/issue/TST-{number}")
        );
        app.key(&label);
        app.js(
            &label,
            "window.heard = 0; fetch('/v1/changes?at=0', { headers: { Authorization: 'Bearer ' + \
             window.keptKey } }).then(async (answer) => { const from = answer.body.getReader(); \
             for (;;) window.heard += (await from.read()).value.length }); 1",
        );
        until("the changes", || {
            app.js(&label, "window.heard > 0")
                .as_bool()
                .filter(|yes| *yes)
        });
    }
    for number in 0..8 {
        let answer = app.call(&format!("more-{number}"), &json!({ "window": "basics" }));
        assert_eq!(answer["status"], 200, "{number}");
    }
    for bad in [
        "//example.com/",
        "https://example.com/",
        "issues",
        "/v1/health",
    ] {
        assert_ne!(new(bad)["status"], 200, "{bad}");
    }
    for _ in 8..20 {
        assert_eq!(new("/")["status"], 200);
    }
    let refused = new("/");
    assert_eq!(refused["status"], 502, "{refused}");
    assert!(refused.to_string().contains("Close one"), "{refused}");
    // One that is closed is gone, and makes room.
    app.with("more-3", "red");
    until("a closed window", || {
        app.windows().get("more-3").is_none().then_some(())
    });
    assert_eq!(new("/")["status"], 200);
}

#[test]
fn working_chats_take_only_a_button_in_the_mac_question() {
    let mac = Mac::new();
    let mut project = 0;
    mac.fill(|bench| {
        project = bench
            .store
            .add_project(
                &owner_ctx(),
                serde_json::from_value(json!({"team":"TST","name":"Test"})).unwrap(),
            )
            .unwrap();
    });
    let tree = nonlinear_core::testing::linked_worktree(mac.dir.path());
    let mut command = mac.command();
    command.env("NONLINEAR_TRIAL_CHAT", "1");
    let app = App::start(command);
    let page = app.page();
    app.send(json!({"answers":{"choose_folder":tree}}));
    let op = |what: Value| json!({"window":{"chats":what}});
    let chats = |what: Value| app.call(&page, &op(what))["body"]["ok"].clone();
    let model = until("the stand-in", || {
        let models = chats(json!("models"));
        models
            .as_array()?
            .iter()
            .find(|m| m["place"]["account"]["program"] == "claude")
            .and_then(|m| m["id"].as_u64())
    });
    let chat = chats(json!({"new":{"model":model}}));
    assert!(chat.is_number());
    let open = || chats(json!({"open":{"chat":chat,"before":null}}))["chat"].clone();
    until("a quiet chat", || {
        (open()["state"] == "quiet").then_some(())
    });
    let question = |what: Value, button: Option<&str>, tick: bool| {
        let code = App::call_code(&op(what));
        app.js(
            &page,
            &format!(
                "window.workAnswer = null; (async () => {{ {code} }})().then(
                answer => window.workAnswer = answer.status,
                () => window.workAnswer = 0); 1"
            ),
        );
        let alert = until("the permission pane", || {
            Some(app.does("alert")).filter(Value::is_object)
        });
        assert!(
            alert["return_presses"].is_null() || alert["return_presses"] == "Cancel",
            "{alert}"
        );
        thread::sleep(A_MOMENT);
        if tick {
            app.press("Don’t ask again when I switch AIs or accounts");
        }
        if button == Some("Escape") {
            assert_eq!(app.does("escape"), true);
        } else if let Some(button) = button {
            app.press(button);
        } else {
            app.does("return");
            if app.does("alert").is_object() {
                app.does("close_alert");
            }
        }
        let status = until("the answer", || app.js(&page, "window.workAnswer").as_u64());
        assert_eq!(
            status,
            if tick && button == Some("Cancel") {
                400
            } else {
                200
            }
        );
    };
    let pane = |project: Option<i64>, button: Option<&str>| {
        question(
            json!({"work_pane":{"chat":chat,"project":project}}),
            button,
            false,
        );
    };
    pane(Some(project), None);
    assert!(open().get("work").is_none());
    pane(Some(project), Some("Work in this folder"));
    assert_eq!(open()["work"]["folder"], "work");
    chats(json!({"say":{"chat":chat,"words":"Allow once","files":[]}}));
    until("a pending command", || {
        (open()["work"]["asking"] == true).then_some(())
    });
    pane(None, None);
    assert_eq!(open()["work"]["asking"], true);
    pane(None, Some("Don’t allow"));
    until("a stopped question", || {
        (open()["work"]["asking"] == false).then_some(())
    });
    for dismissal in [Some("Escape"), None] {
        until("the end of the reply", || {
            (open()["state"] == "quiet").then_some(())
        });
        chats(json!({"say":{"chat":chat,"words":"memory","files":[]}}));
        until("the memory question", || {
            (open()["work"]["asking"] == true).then_some(())
        });
        pane(None, dismissal);
        until("a refused memory", || {
            (open()["state"] == "quiet").then_some(())
        });
        let page = chats(json!({"open":{"chat":chat,"before":null}}));
        assert_eq!(
            page["said"].as_array().unwrap().last().unwrap()["words"],
            "Didn’t save the memory."
        );
        assert!(!page.to_string().contains("A note for later"));
    }
    let models = chats(json!("models"));
    let other = models
        .as_array()
        .unwrap()
        .iter()
        .find(|m| m["place"]["account"]["program"] == "codex")
        .unwrap()["id"]
        .as_u64()
        .unwrap();
    let switch = |id: u64| {
        let opened = chats(json!({"open":{"chat":chat,"before":null}}));
        let work = opened["switches"][id.to_string()][0].clone();
        assert!(work.is_string());
        json!({"model":{"chat":chat,"model":id,"work":work}})
    };
    let before = open();
    question(switch(other), Some("Cancel"), true);
    assert_eq!(open(), before);
    // Cancelling with the checkbox ticked must leave the next question in place.
    question(switch(other), Some("Switch AI"), true);
    assert_eq!(open()["place"]["account"]["program"], "codex");
    assert_eq!(
        app.call(&page, &json!({"window":"basics"}))["body"]["ok"]["prefs"]["chat-context.ask-switch"],
        false
    );
    assert_eq!(app.call(&page, &op(switch(model)))["status"], 200);
    assert_eq!(open()["place"]["account"]["program"], "claude");
}

/// A chat stands in one place only, and its window is small, also after it was out of sight.
#[test]
fn a_chat_has_one_small_window() {
    let mac = Mac::new();
    let app = mac.start();
    let page = app.page();
    let open = |address: &str| {
        let answer = app.call(
            &page,
            &json!({ "window": { "new_window": { "address": address } } }),
        );
        assert_eq!(answer["status"], 200, "{answer}");
    };
    let more = || {
        let all = app.windows();
        let all = all.as_object().unwrap().keys();
        all.filter(|label| label.starts_with("more-")).count()
    };
    let small = |what: &str| {
        // The page has the size of its window without the bar above it.
        let size = app.js("more-0", "[innerWidth, innerHeight]");
        let is = |at: usize| size[at].as_u64().unwrap();
        assert!(
            is(0) == 620 && (580..=640).contains(&is(1)),
            "{what}: {size}"
        );
    };
    open("/chat/12");
    app.loaded("more-0");
    small("at first");
    app.js("more-0", "window.mark = 'the same page'");

    // Behind another one, and in the Dock: it is the same window that comes.
    open("/issue/TST-1");
    app.loaded("more-1");
    app.with("more-0", "minimize");
    until("a window in the Dock", || {
        (app.windows()["more-0"]["visible"] == false).then_some(())
    });
    open("/chat/12");
    until("the window to be back", || {
        (app.windows()["more-0"]["visible"] == true).then_some(())
    });
    assert_eq!(more(), 2);
    assert_eq!(app.js("more-0", "window.mark"), "the same page");
    small("after it was in the Dock");

    // Another chat has another one, and an issue can be open twice.
    open("/chat/13");
    open("/issue/TST-1");
    assert_eq!(more(), 4);

    // Once it is closed, it opens anew.
    app.with("more-0", "red");
    until("a closed window", || {
        app.windows().get("more-0").is_none().then_some(())
    });
    open("/chat/12");
    assert_eq!(more(), 4);
}

// ---- Notices on the Mac ----
//
// The Mac is made up here: see `Center` in `src/trial.rs`. No real notice is ever shown, and nobody
// is asked for anything.

/// One about the issue with this number, as the server says it.
fn notice(line: u32, kind: &str) -> Value {
    json!({
        "line": line, "at": 1_000, "kind": kind, "by": "agent-a", "issue": format!("TST-{line}"),
        "title": "Some issue",
    })
}

/// The numbers of the lines in a try are made up, and a real one could have the same.
fn tells_nothing_itself(bench: &Bench) {
    for kind in InboxKind::ALL {
        let key = format!("mac_notices.{}", kind.name());
        bench
            .store
            .set_pref(&owner_ctx(), &key, json!(false))
            .unwrap();
    }
}

/// A Mac on which some time goes by ten times as fast, with two issues in the data folder.
fn with_notices(at_login: bool) -> (Mac, App) {
    let mac = Mac::new();
    mac.fill(|bench| {
        bench.issue("one");
        bench.issue("two");
        tells_nothing_itself(bench);
    });
    let mut command = mac.command();
    command.env("NONLINEAR_TRIAL_SOONER", "10");
    if at_login {
        command.arg("--at-login");
    }
    let app = App::start(command);
    (mac, app)
}

/// Its page, although it isn't in sight.
fn unseen_page(app: &App) -> String {
    let page = until("a window with our page", || {
        let all = app.windows();
        let mut labels = all.as_object()?.keys();
        labels.find(|label| label.starts_with("page-")).cloned()
    });
    app.loaded(&page);
    assert_eq!(app.windows()[&page]["visible"], false);
    page
}

/// Keeps what the page hears by an event, and takes it.
fn listen(app: &App, page: &str) {
    app.js(
        page,
        "window.went = [];
         for (const name of ['go', 'notices', 'told', 'offer-notices'])
           window.addEventListener('nonlinear:' + name, (event) => {
             window.went.push([name, event.detail]); event.preventDefault() }); 1",
    );
}

/// Waits until this is the last of its kind that the page has heard. One of another kind can come
/// after it at any time: what the Mac says about notices is looked up on a thread of its own.
fn hears(app: &App, page: &str, what: &Value) {
    let last = format!(
        "window.went.findLast((one) => Array.isArray(one) && one[0] === {}) ?? window.went.at(-1) \
         ?? null",
        what[0]
    );
    if within(*LONG, || (app.js(page, &last) == *what).then_some(())).is_none() {
        let went = app.js(page, "window.went");
        panic!("waited too long for {what} in the page, which has heard {went}");
    }
}

fn mac_says(app: &App, says: &str, owner: &str) {
    app.send(json!({ "answers": { "mac_shows": says, "owner_says": owner } }));
}

#[test]
fn a_notice_comes_while_nobody_looks_and_several_are_one() {
    let (_mac, app) = with_notices(true);
    unseen_page(&app);
    // As on a Mac where nobody has allowed anything.
    assert_eq!(
        app.send(json!({ "tell": notice(1, "stuck") }))["Ok"],
        "unable"
    );
    assert!(app.asked_nothing("notice"));
    mac_says(&app, "allowed", "allowed");
    let told = |line, kind| app.send(json!({ "tell": notice(line, kind) }))["Ok"].clone();
    assert_eq!(told(1, "stuck"), "shown");
    let one = app.asked("notice");
    assert!(
        one["name"].as_str().unwrap().ends_with("-1-1-2090836278"),
        "{one}"
    );
    assert_eq!(
        one,
        json!({
            "name": one["name"], "lines": [1], "title": "agent-a is stuck", "above": "Test copy",
            "text": "TST-1, Some issue", "address": "/issue/TST-1",
        })
    );
    // A question leads to another page, so it would be a notice of its own.
    assert_eq!(told(2, "stuck"), "with_others");
    let one = app.hear("one for both", |line| {
        let notice = &line["asked"]["notice"];
        (notice["lines"] == json!([1, 2])).then(|| notice.clone())
    });
    assert_eq!(one["title"], "2 items need your attention");
    assert_eq!(app.send(json!({ "over": [1] })), json!([1, 2]));
    assert_eq!(app.send(json!({ "over": [1, 2] })), json!([]));
}

#[test]
fn a_click_on_a_notice_opens_the_window_at_that_place() {
    let (_mac, app) = with_notices(false);
    let page = app.page();
    listen(&app, &page);
    // A second click can arrive before the main thread changes the window.
    app.send(json!({ "click_notice": "/issue/TST-1", "then": "/waiting" }));
    hears(&app, &page, &json!(["go", "/waiting"]));
    // The first one would have been there before it.
    assert_eq!(app.js(&page, "window.went"), json!([["go", "/waiting"]]));

    // Each click asks the disk first. Either answer can come last.
    app.js(&page, "window.went = []; 1");
    let both = ["/issue/TST-1", "/waiting"];
    for (first, last) in [(both[0], both[1]), (both[1], both[0])].repeat(2) {
        app.tell(&json!({ "click_notice": first }));
        app.send(json!({ "click_notice": last }));
        hears(&app, &page, &json!(["go", last]));
        // Whatever comes too late would be there after that.
        thread::sleep(Duration::from_millis(100));
        hears(&app, &page, &json!(["go", last]));
    }
    app.js(&page, "window.went = []; 1");
    let unseen = |how: &str| {
        app.with(&page, how);
        until("a window out of sight", || {
            (app.windows()[&page]["visible"] == false).then_some(())
        });
    };
    let click = |address: Value| app.send(json!({ "click_notice": address }));
    for (before, address, opens) in [
        ("in sight", json!("/issue/TST-1"), "/issue/TST-1"),
        ("red", json!("/issue/TST-2"), "/issue/TST-2"),
        ("minimize", json!("/inbox"), "/inbox"),
        // Gone, never there, and nothing that we ever wrote into a notice.
        ("red", json!("/issue/TST-99"), "/waiting"),
        ("in sight", json!("/issue/TST-1"), "/issue/TST-1"),
        ("in sight", json!("https://example.com/"), "/waiting"),
        ("in sight", json!("/issue/TST-1"), "/issue/TST-1"),
        ("in sight", json!("/issue/../v1/call"), "/waiting"),
        ("in sight", json!("/issue/TST-1"), "/issue/TST-1"),
        ("in sight", Value::Null, "/waiting"),
    ] {
        if before != "in sight" {
            unseen(before);
        }
        click(address);
        hears(&app, &page, &json!(["go", opens]));
        assert_eq!(app.window("page-"), page, "{before}");
    }
    // A page that doesn't know the event is sent there.
    app.js(&page, "location.reload()");
    until("the page again", || {
        (app.js(&page, "typeof window.went") == "undefined").then_some(())
    });
    app.loaded(&page);
    click(json!("/issue/TST-2"));
    until("the issue", || {
        (app.js(&page, "location.pathname") == "/issue/TST-2").then_some(())
    });
}

/// Another notice may be on its way just then, and the Mac takes its time with it.
#[test]
fn a_click_doesnt_wait_for_a_mac_that_hangs() {
    let (_mac, app) = with_notices(true);
    let page = unseen_page(&app);
    listen(&app, &page);
    mac_says(&app, "allowed", "allowed");
    app.send(json!({ "mac_hangs": true }));
    app.send(json!({ "tell": notice(1, "stuck"), "dont_wait": true }));
    app.asked("a_mac_that_hangs");
    app.send(json!({ "click_notice": "/issue/TST-2" }));
    hears(&app, &page, &json!(["go", "/issue/TST-2"]));
    assert!(app.asked_nothing("notice"));
    app.send(json!({ "mac_hangs": false }));
    assert_eq!(app.asked("notice")["lines"], json!([1]));
}

/// The page hears ⌘? first. While it doesn't, the Mac's menu does, and tells the page.
#[test]
fn the_guide_opens_by_its_key_and_by_the_help_menu_once_for_each_press() {
    let (_mac, app) = with_notices(false);
    let page = app.page();
    let is_open = |open: bool| {
        until("the guide", || {
            (app.js(&page, "!!document.querySelector('.guide')") == open).then_some(())
        });
        thread::sleep(Duration::from_millis(400));
        assert_eq!(app.js(&page, "!!document.querySelector('.guide')"), open);
    };
    for open in [true, false] {
        app.keys(&page, &["cmd+?"]);
        is_open(open);
    }
    for open in [true, false] {
        app.send(json!({ "do": "menu", "menu": "Help", "entry": "Open guide" }));
        is_open(open);
    }
    for open in [true, false] {
        app.send(json!({ "do": "menu_key", "key": "?" }));
        is_open(open);
    }
}

/// The Mac starts the app for a click, and says so before the server runs.
#[test]
fn a_click_that_starts_the_app_opens_that_place_too() {
    for (clicked, opens) in [
        ("/issue/TST-2", "/issue/TST-2"),
        ("/issue/TST-99", "/waiting"),
    ] {
        let mac = Mac::new();
        mac.fill(|bench| {
            bench.issue("one");
            bench.issue("two");
        });
        // Whoever holds the folder keeps it from starting for a second.
        let held = Home::open(&mac.data()).unwrap();
        let app = at_login(&mac);
        app.send(json!({ "click_notice": clicked }));
        drop(held);
        let page = app.page();
        assert_eq!(app.js(&page, "location.pathname"), opens);
    }
}

#[test]
fn while_a_window_is_in_front_the_page_says_it() {
    let (_mac, app) = with_notices(false);
    let page = app.page();
    // Also exercise the real CoreGraphics idle query once (not the trial stand-in).
    let real = app.does("real_last_input");
    assert!(
        real.as_f64()
            .is_some_and(|seconds| seconds.is_finite() && seconds >= 0.0),
        "the Mac gave no time since the last input: {real}"
    );
    listen(&app, &page);
    mac_says(&app, "allowed", "allowed");
    app.keys(&page, &["a"]);
    let told = app.send(json!({ "tell": notice(1, "needs_your_check") }));
    assert_eq!(told["Ok"], "in_the_page");
    let words = json!({
        "title": "Work needs your review", "text": "TST-1, Some issue",
        "address": "/issue/TST-1",
    });
    hears(&app, &page, &json!(["told", words]));
    assert!(app.asked_nothing("notice"));
    // Nobody sits there any more.
    app.send(json!({ "do": "nobody_was_here_for", "seconds": 300 }));
    assert_eq!(
        app.send(json!({ "tell": notice(2, "stuck") }))["Ok"],
        "shown"
    );
    assert_eq!(app.asked("notice")["lines"], json!([2]));
}

/// A page that is only just there, or that doesn't know the event.
#[test]
fn what_the_page_in_front_doesnt_take_comes_as_a_notice() {
    let (_mac, app) = with_notices(false);
    let page = app.page();
    // Our own page knows it, so nothing of it may hear it here.
    app.js(
        &page,
        "window.addEventListener('nonlinear:told', (event) => event.stopImmediatePropagation(), true); 1",
    );
    mac_says(&app, "allowed", "allowed");
    app.keys(&page, &["a"]);
    let told = app.send(json!({ "tell": notice(1, "stuck") }));
    assert_eq!(told["Ok"], "shown");
    assert_eq!(app.asked("notice")["title"], "agent-a is stuck");
}

/// The Mac never gets them then.
#[test]
fn what_still_waited_when_the_app_ends_is_in_the_log() {
    let mac = Mac::new();
    mac.fill(|_| ());
    // It waits for half a minute here, and the app ends before that.
    let mut app = at_login(&mac);
    unseen_page(&app);
    mac_says(&app, "allowed", "allowed");
    let told = |line| app.send(json!({ "tell": notice(line, "stuck") }))["Ok"].clone();
    assert_eq!((told(1), told(2)), (json!("shown"), json!("with_others")));
    assert!(app.shut_down());
    assert!(app.ended().success(), "{}", app.log());
    until("the end of the log", || {
        app.log().contains("so 1 thing stands only").then_some(())
    });
}

/// From the first notice that nobody was told, to the switch in the Mac's settings.
#[test]
fn the_page_offers_notices_and_hears_when_the_mac_allows_them() {
    let (_mac, app) = with_notices(true);
    let page = unseen_page(&app);
    listen(&app, &page);
    mac_says(&app, "unasked", "off");
    let ask = |op: &str| app.call(&page, &json!({ "window": op }))["body"]["ok"].clone();
    assert_eq!(ask("mac_shows"), "unasked");
    let told = app.send(json!({ "tell": notice(1, "stuck") }));
    assert_eq!(told["Ok"], "unasked");
    app.menu("Window", "Open Nonlinear");
    app.window("page-");
    app.keys(&page, &["a"]);
    let missed = json!({ "what": "stuck", "by": "agent-a", "at": 1_000 });
    hears(&app, &page, &json!(["offer-notices", missed]));
    assert!(app.asked_nothing("ask_for_notices"));
    // The owner clicks the Mac's question itself. That is a no, and there is a switch.
    assert_eq!(ask("ask_for_notices"), "off");
    hears(&app, &page, &json!(["notices", "off"]));
    app.asked("ask_for_notices");
    assert_eq!(ask("open_notice_settings"), Value::Null);
    let opened = app.asked("open_notice_settings");
    let opened = opened.as_str().unwrap();
    assert!(opened.contains("Notifications-Settings"), "{opened}");
    mac_says(&app, "allowed", "off");
    hears(&app, &page, &json!(["notices", "allowed"]));
}

/// A page that doesn't know of notices, or that isn't there yet, isn't an owner who said "Not now".
#[test]
fn notices_are_offered_until_a_page_takes_it_and_then_never_again() {
    let mac = Mac::new();
    mac.fill(tells_nothing_itself);
    let note = || {
        let find = Command::new("/usr/bin/find")
            .arg(mac.dir.path().join("home"))
            .args(["-name", "offered-notices.txt"])
            .output()
            .unwrap();
        !find.stdout.is_empty()
    };
    for takes in [false, true] {
        let app = at_login(&mac);
        let page = unseen_page(&app);
        app.js(
            &page,
            &format!(
                "window.went = [];
                 window.addEventListener('nonlinear:offer-notices', (event) => {{
                   // Nonlinear's own page would take it.
                   event.stopImmediatePropagation();
                   window.went.push('offered'); if ({takes}) event.preventDefault()
                 }}, true); 1"
            ),
        );
        mac_says(&app, "unasked", "off");
        app.send(json!({ "tell": notice(1, "stuck") }));
        app.menu("Window", "Open Nonlinear");
        app.window("page-");
        app.keys(&page, &["a"]);
        hears(&app, &page, &json!("offered"));
        if takes {
            until("the note", || note().then_some(()));
        } else {
            thread::sleep(A_MOMENT);
            assert!(!note());
        }
    }
    let app = at_login(&mac);
    let page = unseen_page(&app);
    listen(&app, &page);
    mac_says(&app, "unasked", "off");
    app.send(json!({ "tell": notice(1, "stuck") }));
    app.menu("Window", "Open Nonlinear");
    app.window("page-");
    app.keys(&page, &["a"]);
    thread::sleep(A_MOMENT);
    assert_eq!(app.js(&page, "window.went"), json!([]));
}

// ---- Menus, the icon, the keys ----

#[test]
fn the_menus_do_what_they_say() {
    let mac = Mac::new();
    // While Nonlinear is being set up, no menu leads away from that.
    mac.fill(|_| {});
    let app = mac.start();
    let page = app.page();
    let menus = app.does("menus").to_string();
    for entry in [
        "About Nonlinear",
        "Settings…",
        "Licenses",
        "Link non…",
        "Quit Nonlinear",
        "New issue",
        "Quick Add",
        "Close window",
        "Undo",
        "Select all",
        "Waiting on you",
        "Open Nonlinear",
    ] {
        assert!(menus.contains(entry), "{entry}: {menus}");
    }
    // A page that knows the event changes by itself, and nothing is loaded.
    app.js(
        &page,
        "window.went = []; window.addEventListener('nonlinear:go', (event) => {
             window.went.push(event.detail); event.preventDefault() }); 1",
    );
    for (menu, entry, address) in [
        ("View", "Waiting on you", "/waiting"),
        ("File", "New issue", "/new"),
    ] {
        app.with(&page, "red");
        until("a hidden window", || {
            (app.windows()[&page]["visible"] == false).then_some(())
        });
        app.menu(menu, entry);
        app.window("page-");
        until(entry, || {
            (app.js(&page, "window.went.at(-1) ?? null") == address).then_some(())
        });
    }
    // One that doesn't know it is sent there.
    app.js(&page, "location.reload()");
    until("the page again", || {
        (app.js(&page, "typeof window.went") == "undefined").then_some(())
    });
    app.loaded(&page);
    app.menu("View", "Waiting on you");
    until("the other page", || {
        (app.js(&page, "location.pathname") == "/waiting").then_some(())
    });
    app.menu("Nonlinear", "Licenses");
    // They are inside if scripts/build-app.sh ran here before.
    if app.does("has_licenses") == true {
        let licenses = app.window("licenses");
        app.loaded(&licenses);
        let shown = app.js(&licenses, "document.querySelector('main').innerText");
        assert!(shown.as_str().unwrap().contains("What is inside"));
    } else {
        let texts = app.alert()["texts"].to_string();
        assert!(
            texts.contains("Licenses") && texts.contains("test build"),
            "{texts}"
        );
        app.press("OK");
    }
}

/// A second press must reach the same draft. Its page can't use the main window's rights.
#[test]
fn quick_add_keeps_its_draft_and_has_its_own_key() {
    let mac = Mac::new();
    mac.fill(|_| {});
    let app = mac.start();
    let page = app.page();
    app.with(&page, "red");
    until("the main window to hide", || {
        (app.windows()[&page]["visible"] == false).then_some(())
    });
    app.menu("File", "Quick Add");
    let quick = app.window("quick-");
    app.loaded(&quick);
    assert_eq!(app.js(&quick, "location.pathname"), "/quick");
    assert!(app.key(&quick) != app.key(&page));
    assert_eq!(
        app.call(&quick, &json!({"window": "mac_shows"}))["status"],
        403
    );
    until("the title to have the keys", || {
        (app.js(&quick, "document.activeElement.tagName") == "INPUT").then_some(())
    });
    app.js(
        &quick,
        "document.execCommand('insertText', false, 'Save this draft')",
    );
    app.menu("File", "Quick Add");
    until("Quick Add to hide", || {
        (app.windows()[&quick]["visible"] == false).then_some(())
    });
    app.menu("File", "Quick Add");
    assert_eq!(app.window("quick-"), quick);
    until("the same words", || {
        (app.js(&quick, "document.activeElement.value") == "Save this draft").then_some(())
    });
    assert_eq!(app.windows()[&page]["visible"], false);

    // The stopped server can't help with Esc. The only copy must stay in the same window.
    answers(&app, &quick, "needs_you");
    let away = mac.dir.path().join("away");
    fs::rename(mac.data(), &away).unwrap();
    app.notices(&page);
    let problem = app.window("problem-");
    app.loaded(&problem);
    fs::rename(&away, mac.data()).unwrap();
    app.menu("File", "Quick Add");
    until("the warning before hiding unsaved words", || {
        app.text(&quick).contains("Press Esc again").then_some(())
    });
    app.keys(&quick, &["Escape"]);
    until("Esc to hide Quick Add without a server", || {
        (app.windows()[&quick]["visible"] == false).then_some(())
    });
    app.click(&problem, "Try again");
    app.window("page-2");
    app.menu("File", "Quick Add");
    assert_eq!(app.window("quick-"), quick);
    until("the draft after the restart", || {
        (app.js(&quick, "document.activeElement.value") == "Save this draft").then_some(())
    });
}

/// Nobody can answer anything while Nonlinear isn't running, and what the last server counted may be
/// wrong by then.
#[test]
fn the_number_goes_away_when_nonlinear_has_stopped() {
    let mac = Mac::new();
    // While Nonlinear is being set up there is no number.
    mac.fill(|_| {});
    let app = mac.start();
    let page = app.page();
    // In the menu bar as well. The sign there is as big as the Mac shows it, so it isn't made
    // smaller, which would blur it.
    let bar = |title: &str| json!({ "title": title, "says": "Nonlinear, test copy", "size": [22.0, 22.0], "takes_its_color": true });
    let shows = |number: &str| {
        let badge = if number.is_empty() {
            Value::Null
        } else {
            json!(number)
        };
        until(&format!("the number {number:?}"), || {
            let both = (app.does("badge"), app.does("bar"));
            (both == (badge.clone(), bar(number))).then_some(())
        });
    };
    // What waits from the first moment on is that there is no second backup folder.
    shows("1");
    app.send(json!({ "waiting": 4 }));
    shows("4");
    app.send(json!({ "waiting": 0 }));
    shows("");
    app.send(json!({ "waiting": 4 }));
    shows("4");
    let away = mac.dir.path().join("away");
    fs::rename(mac.data(), &away).unwrap();
    app.notices(&page);
    let problem = app.window("problem-");
    app.loaded(&problem);
    shows("");
    // The one that has stopped may still say something. Not even the next one shows that.
    let too_late = |number: &str| {
        app.send(json!({ "waiting": 7, "of_start": 1 }));
        thread::sleep(A_MOMENT);
        shows(number);
    };
    too_late("");
    fs::rename(&away, mac.data()).unwrap();
    app.click(&problem, "Try again");
    until("the next server", || {
        let all = app.windows();
        let mut labels = all.as_object()?.keys();
        labels.any(|label| label == "page-2").then_some(())
    });
    // Now it also waits that Nonlinear had to stop.
    too_late("2");
    app.send(json!({ "waiting": 3 }));
    shows("3");
}

/// The two run beside each other and have the same icon.
#[test]
fn a_copy_for_tests_says_so_wherever_it_shows_itself() {
    const LINE: &str = "This is a test copy of Nonlinear.";
    let mac = Mac::new();
    mac.fill(|bench| {
        let agent = bench.agent("agent-a", "one");
        let issue = bench.issue("one");
        bench.store.claim(&agent.ctx(), &issue, false, &[]).unwrap();
    });
    for everyday in [false, true] {
        let mut command = mac.command();
        if everyday {
            command.env("NONLINEAR_TRIAL_KIND", "everyday");
        }
        let app = App::start(command);
        let page = app.page();
        if !everyday {
            let on = app.call(&page, &json!({ "window": { "at_login": { "on": true } } }));
            assert_eq!(on["status"], 502, "{on}");
            let now = app.call(&page, &json!({ "window": { "at_login": { "on": null } } }));
            assert_eq!(now["body"]["ok"], false, "{now}");
            assert!(app.asked_nothing("at_login"));
        }
        let says = app.does("bar")["says"].as_str().unwrap().to_owned();
        assert_eq!(says == "Nonlinear", everyday, "{says}");
        assert_eq!(says == "Nonlinear, test copy", !everyday, "{says}");
        app.tell(&json!({ "do": "quit" }));
        let texts = app.alert()["texts"].to_string();
        assert_eq!(texts.contains(LINE), !everyday, "{texts}");
        app.press("Keep open");
        let away = mac.dir.path().join("away");
        fs::rename(mac.data(), &away).unwrap();
        app.notices(&page);
        let problem = app.window("problem-");
        app.loaded(&problem);
        let shown = app.js(&problem, "document.body.innerText");
        assert_eq!(shown.as_str().unwrap().contains(LINE), !everyday, "{shown}");
        fs::rename(&away, mac.data()).unwrap();
    }
}

#[test]
fn backspace_never_leaves_a_page_and_still_works_in_a_field() {
    let mac = Mac::new();
    let app = mac.start();
    let page = app.page();
    // The address `/` leads on by itself.
    let first = until("the first page", || {
        Some(app.js(&page, "location.pathname")).filter(|at| at != "/")
    });
    app.js(&page, "location.href = '/issue/TST-1'");
    until("the second page", || {
        (app.js(&page, "location.pathname") == "/issue/TST-1").then_some(())
    });
    app.loaded(&page);
    app.js(
        &page,
        "window.keys = []; addEventListener('keydown', (event) => window.keys.push(event.key));
         document.body.insertAdjacentHTML('beforeend',
             '<input id=text value=ab><input id=fixed value=ab readonly><input id=box type=checkbox>\
              <textarea id=area>ab</textarea><div id=rich contenteditable>ab</div>'); 1",
    );
    let backspace = |keys: usize| {
        app.keys(&page, &["Backspace"]);
        until("the key", || {
            (app.js(&page, "window.keys.length") == keys).then_some(())
        });
    };
    for (number, field) in ["", "fixed", "box"].into_iter().enumerate() {
        app.js(
            &page,
            &format!("document.getElementById('{field}')?.focus(); 1"),
        );
        backspace(number + 1);
        thread::sleep(A_MOMENT);
        assert_eq!(
            app.js(&page, "location.pathname"),
            "/issue/TST-1",
            "{field}"
        );
    }
    for (number, (field, what)) in [
        ("text", "value"),
        ("area", "value"),
        ("rich", "textContent"),
    ]
    .into_iter()
    .enumerate()
    {
        app.js(
            &page,
            &format!(
                "(() => {{ const at = document.getElementById('{field}'); at.focus();
                  if (at.setSelectionRange) at.setSelectionRange(2, 2);
                  else getSelection().collapse(at.firstChild, 2) }})(); 1"
            ),
        );
        backspace(number + 4);
        until(field, || {
            let text = app.js(&page, &format!("document.getElementById('{field}').{what}"));
            (text == "a").then_some(())
        });
    }
    // There was somewhere to go back to.
    app.js(&page, "history.back()");
    until("the first page", || {
        (app.js(&page, "location.pathname") == first).then_some(())
    });
}

#[test]
fn a_window_comes_back_where_it_was_and_in_sight() {
    let mac = Mac::new();
    let mut app = mac.start();
    let page = app.page();
    app.send(json!({ "do": "place", "window": page, "x": 260, "y": 220, "w": 2200, "h": 1500 }));
    until("the place", || {
        (app.windows()[&page]["at"] == json!([260, 220])).then_some(())
    });
    let before = app.windows()[&page].clone();
    // Hidden when it ends, which isn't what the owner wants to find again.
    app.with(&page, "red");
    until("a hidden window", || {
        (app.windows()[&page]["visible"] == false).then_some(())
    });
    app.tell(&json!({ "do": "quit" }));
    app.ended();
    let app = mac.start();
    let page = app.page();
    let after = &app.windows()[&page];
    assert_eq!(
        (&after["at"], &after["size"]),
        (&before["at"], &before["size"])
    );
}

/// The file with the places is the owner's, and any program can write it.
#[test]
fn a_window_without_a_size_gets_the_usual_one() {
    let mac = Mac::new();
    let mut app = mac.start();
    app.page();
    app.tell(&json!({ "do": "quit" }));
    app.ended();
    let home = mac.dir.path().join("home");
    let place = files_in(&home)
        .into_iter()
        .find(|file| file.ends_with(".window-state.json"))
        .unwrap();
    let mut kept: Value = serde_json::from_slice(&fs::read(&place).unwrap()).unwrap();
    for window in kept.as_object_mut().unwrap().values_mut() {
        assert!(window["width"].as_u64().unwrap() > 0, "{window}");
        window["width"] = json!(0);
        window["height"] = json!(0);
    }
    fs::write(&place, kept.to_string()).unwrap();
    let app = mac.start();
    let page = app.page();
    let size = app.js(&page, "[innerWidth, innerHeight]");
    let least = |at: usize| size[at].as_u64().unwrap();
    assert!(least(0) >= 960 && least(1) >= 500, "{size}");
}

// ---- The first start of the everyday app, as far as a copy for tests can play it ----

#[test]
fn the_page_makes_the_link_to_non_and_no_start_asks_for_it() {
    let mac = Mac::new();
    // The app looks for `non` beside itself, so it gets a place of its own.
    let inside = mac.dir.path().join("Nonlinear.app/Contents/MacOS");
    fs::create_dir_all(&inside).unwrap();
    let program = inside.join("nonlinear-app");
    fs::copy(self::program(), &program).unwrap();
    fs::write(inside.join("non"), "program").unwrap();
    let link = mac.dir.path().join("home/.local/bin/non");
    let start = || {
        let mut command = Command::new(&program);
        let like = mac.command();
        command
            .env_clear()
            .envs(like.get_envs().map(|(name, value)| (name, value.unwrap())));
        command
            .env("NONLINEAR_TRIAL_KIND", "everyday")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        App::start(command)
    };
    let mut app = start();
    let page = app.page();
    // The page asks for it together with the first agent, so nothing stands over the page.
    thread::sleep(A_MOMENT);
    assert!(app.does("alert").is_null());
    assert!(!link.exists());
    let made = app.call(&page, &json!({ "window": "link_non" }));
    assert_eq!(made["body"]["ok"]["linked"], true, "{made}");
    assert!(app.does("alert").is_null());
    let inside = inside.canonicalize().unwrap();
    until("the link", || {
        (fs::read_link(&link).ok()? == inside.join("non")).then_some(())
    });
    assert_eq!(
        app.call(&page, &json!({ "window": "basics" }))["body"]["ok"]["copy"],
        "everyday"
    );
    let status = app.call(&page, &json!({ "window": "non_link" }));
    assert_eq!(status["body"]["ok"]["linked"], true);
    // Asked for by hand, it says that all is well.
    let entry = "Link non…";
    app.menu("Nonlinear", entry);
    assert!(app.alert()["texts"].to_string().contains("nothing to do"));
    app.press("OK");
    app.tell(&json!({ "do": "quit" }));
    app.ended();
    // Whoever took it away again isn't asked each time.
    fs::remove_file(&link).unwrap();
    let app = start();
    app.page();
    thread::sleep(A_MOMENT);
    assert!(app.does("alert").is_null());
    assert!(!link.exists());
    symlink("/usr/bin/true", &link).unwrap();
    app.menu("Nonlinear", entry);
    app.alert();
    app.press("Link non");
    let refusal = app.alert()["texts"].to_string();
    assert!(refusal.contains("something else"), "{refusal}");
    app.press("OK");
    assert_eq!(fs::read_link(&link).unwrap(), Path::new("/usr/bin/true"));
}

/// How long the owner waits, with as much in the folder as after a long time.
#[test]
#[ignore = "takes six starts to measure one, see AGENTS.md"]
fn how_long_a_start_takes_with_5000_issues() {
    let mac = Mac::new();
    mac.fill(|bench| drop(bench.fill(5000)));
    // Once before, so that the Mac has looked at the program.
    let mut warm = mac.start();
    warm.page();
    warm.tell(&json!({ "do": "quit" }));
    warm.alert();
    warm.press("Quit");
    warm.ended();
    let mut all = Vec::new();
    for _ in 0..5 {
        let since = Instant::now();
        let mut app = mac.start();
        app.page();
        all.push(since.elapsed());
        app.tell(&json!({ "do": "quit" }));
        app.alert();
        app.press("Quit");
        app.ended();
    }
    all.sort();
    println!("until the page is there: {all:?}");
    // The times are for whoever reads them: a second can't be promised in a debug build, or on
    // a busy Mac. This only notices a start that hangs.
    assert!(all[2] < Duration::from_secs(20), "{all:?}");
}

/// Has a page answer the app in the place of its own store, with what the test says, and note
/// what it was told. Nothing can be changed in our page yet, so nothing in it is ever unsaved.
/// When the app ends all the same, the page saves one thing more, as a store does with its drafts.
fn answers(app: &App, window: &str, says: &str) {
    app.key(window);
    let set = app.js(
        window,
        &format!(
            "window.says = {};
             window.hows ??= [];
             window.listens ??= addEventListener('nonlinear:leaving', (event) => {{
               event.stopImmediatePropagation();
               window.hows.push(event.detail.how);
               if (window.soon) setTimeout(() => {{ window.says = 'done' }}, window.soon);
               window.soon = 0;
               event.detail.state = window.says;
               if (event.detail.how !== 'last') return;
               window.last ??= fetch('/v1/call', {{
                 method: 'POST',
                 headers: {{ Authorization: 'Bearer ' + window.keptKey,
                            'Content-Type': 'application/json' }},
                 body: JSON.stringify({{ request_id: crypto.randomUUID(),
                   place: {{ program: 'window', folder: '/' }},
                   op: {{ window: {{ set_pref: {{ key: 'at the end', value: 1 }} }} }} }}) }})
                 .then(() => {{ window.says = 'done' }});
               event.detail.state = window.says === 'done' ? 'done' : 'saving';
             }}, true) ?? 1;
             1",
            json!(says)
        ),
    );
    assert_eq!(set, 1, "{set}");
}

/// What the page was told, one after the other.
fn hows(app: &App, window: &str) -> String {
    let all = app.js(window, "(window.hows ?? []).join(' ')");
    all.as_str().expect("a text").to_owned()
}

/// A page is asked before its window goes: see `src/leaving.rs`. What was typed a moment ago,
/// or was refused at that moment, would be gone with the window, and nobody would know.
#[test]
fn a_window_only_closes_when_its_page_says_that_all_is_saved() {
    let mac = Mac::new();
    let mut app = mac.start();
    let page = app.page();
    let new = json!({ "window": { "new_window": { "address": "/" } } });
    assert_eq!(app.call(&page, &new)["status"], 200);
    app.loaded("more-0");
    // Something in it wasn't saved: it stays where it is.
    answers(&app, "more-0", "needs_you");
    app.red("more-0");
    until("the page to be asked", || {
        (hows(&app, "more-0") == "begin").then_some(())
    });
    thread::sleep(A_MOMENT);
    assert_eq!(app.windows()["more-0"]["visible"], true);
    assert_eq!(hows(&app, "more-0"), "begin");
    // Something is on its way and doesn't get there: the page hears that its window stays.
    answers(&app, "more-0", "saving");
    app.red("more-0");
    until("the page to hear that it stays", || {
        hows(&app, "more-0").ends_with("ask stayed").then_some(())
    });
    assert_eq!(app.windows()["more-0"]["visible"], true);
    // It gets there while the app waits: now the window goes.
    app.js("more-0", "window.hows = []; 1");
    app.red("more-0");
    until("the page to be asked again", || {
        hows(&app, "more-0").ends_with("ask").then_some(())
    });
    answers(&app, "more-0", "done");
    until("a closed window", || {
        app.windows().get("more-0").is_none().then_some(())
    });
    // The first window only hides, and it is asked all the same: a no that nobody sees is as bad.
    answers(&app, &page, "needs_you");
    app.red(&page);
    until("the first page to be asked", || {
        (hows(&app, &page) == "begin").then_some(())
    });
    thread::sleep(A_MOMENT);
    assert_eq!(app.windows()[&page]["visible"], true);
    answers(&app, &page, "done");
    app.red(&page);
    until("a hidden window", || {
        (app.windows()[&page]["visible"] == false).then_some(())
    });

    // A writable copy must get the same chance on both close and Quit.
    let folder = nonlinear_wire::practice_folder(&mac.data());
    {
        let store = Store::open(Home::open(&folder).unwrap(), Arc::new(SystemClock)).unwrap();
        store.start_worked().unwrap();
        store.add_team(&owner_ctx(), "TST", "Test").unwrap();
        let note = json!({"since":1,"filled":"made_up","agents":false,"after":0});
        fs::write(folder.join(nonlinear_wire::PRACTICE_NOTE), note.to_string()).unwrap();
    }
    assert_eq!(
        app.call(&page, &json!({"window":"practice_open"}))["status"],
        200
    );
    let practice = app.window("practice-");
    app.loaded(&practice);
    answers(&app, &practice, "needs_you");
    app.red(&practice);
    until("Practice to be asked", || {
        (hows(&app, &practice) == "begin").then_some(())
    });
    app.tell(&json!({"do":"quit"}));
    until("Practice to be asked at Quit", || {
        (hows(&app, &practice) == "begin begin").then_some(())
    });
    assert!(app.is_running());
    assert_eq!(app.windows()[&practice]["visible"], true);
    answers(&app, &practice, "done");
}

/// What a page saves when it hears that its window is to go gets to the server, because the
/// window waits for it. Nothing that a page saves when it is thrown away does.
#[test]
fn what_a_page_saves_while_its_window_closes_gets_there() {
    let mac = Mac::new();
    let app = mac.start();
    let page = app.page();
    let new = json!({ "window": { "new_window": { "address": "/issue/TST-1" } } });
    assert_eq!(app.call(&page, &new)["status"], 200);
    app.loaded("more-0");
    app.key("more-0");
    app.js(
        "more-0",
        "addEventListener('nonlinear:leaving', (event) => {
           event.stopImmediatePropagation();
           window.saved ??= fetch('/v1/call', { method: 'POST',
             headers: { Authorization: 'Bearer ' + window.keptKey, 'Content-Type': 'application/json' },
             body: JSON.stringify({ request_id: crypto.randomUUID(),
               place: { program: 'window', folder: '/' },
               op: { window: { set_pref: { key: 'at the end', value: 1 } } } }) })
             .then(() => { window.isSaved = true });
           event.detail.state = window.isSaved ? 'done' : 'saving';
         }, true); 1",
    );
    app.red("more-0");
    until("a closed window", || {
        app.windows().get("more-0").is_none().then_some(())
    });
    let basics = app.call(&page, &json!({ "window": "basics" }));
    assert_eq!(basics["body"]["ok"]["prefs"]["at the end"], 1, "{basics}");
}

/// A page that was busy once has something unsaved much later. Its window is asked again then,
/// and doesn't go on the word of an old silence.
#[test]
fn a_window_whose_page_said_nothing_once_is_asked_again_at_the_next_try() {
    let mac = Mac::new();
    let app = mac.start();
    let page = app.page();
    let new = json!({ "window": { "new_window": { "address": "/" } } });
    assert_eq!(app.call(&page, &new)["status"], 200);
    app.loaded("more-0");
    let asked = || hows(&app, "more-0").len();
    let stops_asking = || {
        until("the app to stop asking", || {
            let before = asked();
            thread::sleep(A_MOMENT);
            (before > 0 && asked() == before).then_some(())
        });
    };
    // The page is busy for a moment: nothing that the app can read.
    answers(&app, "more-0", "later");
    app.red("more-0");
    stops_asking();
    assert_eq!(app.windows()["more-0"]["visible"], true);
    // The owner goes on working in it, and by now something in it isn't saved.
    answers(&app, "more-0", "needs_you");
    let before = asked();
    app.red("more-0");
    until("the page to be asked, or its window to be gone", || {
        (app.windows().get("more-0").is_none() || asked() > before).then_some(())
    });
    thread::sleep(A_MOMENT);
    assert!(
        app.windows().get("more-0").is_some(),
        "the window was closed without its page being asked again"
    );
    assert!(asked() > before, "the page wasn't asked again");
    // Silent once more: that is once in a row, so the window stays. At the next try it goes.
    answers(&app, "more-0", "later");
    app.red("more-0");
    stops_asking();
    assert_eq!(app.windows()["more-0"]["visible"], true);
    app.red("more-0");
    until("a closed window", || {
        app.windows().get("more-0").is_none().then_some(())
    });
}

/// Nonlinear has stopped, and the old window has something that isn't saved. While the next start
/// is under way, that window is asked before it goes, as at any other time.
#[test]
fn an_old_window_is_asked_too_while_nonlinear_starts_again() {
    let mac = Mac::new();
    let app = mac.start();
    let page = app.page();
    let away = mac.dir.path().join("away");
    fs::rename(mac.data(), &away).unwrap();
    app.notices(&page);
    let problem = app.window("problem-");
    app.loaded(&problem);
    fs::rename(&away, mac.data()).unwrap();
    // Something in the old window isn't saved, and its server is gone.
    answers(&app, &page, "needs_you");
    // The next start takes a while.
    app.send(json!({ "do": "slow_disk", "ms": 8000 }));
    app.click(&problem, "Try again");
    assert_eq!(app.asked("the_disk"), 8000);
    app.red(&page);
    until("the page to be asked, or its window to be gone", || {
        (app.windows().get(&page).is_none() || hows(&app, &page) == "begin").then_some(())
    });
    thread::sleep(A_MOMENT);
    assert!(
        app.windows().get(&page).is_some(),
        "the old window was thrown away without its page being asked"
    );
    assert_eq!(hows(&app, &page), "begin");
    app.send(json!({ "do": "slow_disk", "ms": 0 }));
}

#[test]
fn going_back_asks_every_window_before_preparing_and_again_before_stopping() {
    let (mac, backup) = with_a_backup();
    let app = mac.start();
    let page = app.page();
    let new = json!({ "window": { "new_window": { "address": "/" } } });
    assert_eq!(app.call(&page, &new)["status"], 200);
    app.loaded("more-0");
    answers(&app, &page, "done");
    answers(&app, "more-0", "needs_you");
    let go = json!({ "window": { "go_back": { "backup": backup } } });
    let refused = app.call(&page, &go);
    assert_eq!(refused["status"], 502, "{refused}");
    assert!(refused.to_string().contains("isn't saved yet"), "{refused}");
    for window in [&*page, "more-0"] {
        until("the page to hear that it stays", || {
            hows(&app, window).ends_with("stayed").then_some(())
        });
    }
    // This time the last letters come while the copy is being prepared.
    app.js(
        "more-0",
        "window.hows = [];
        Object.defineProperty(window, 'says', { configurable: true, get() {
          return window.hows.filter(h => h === 'begin').length < 2 ? 'done' : 'needs_you'
        }}); 1",
    );
    assert_eq!(app.call(&page, &go)["status"], 200);
    let texts = app.alert()["texts"].to_string();
    assert!(texts.contains("isn't saved yet"), "{texts}");
    app.press("OK");
    assert!(hows(&app, "more-0").ends_with("stayed"));
    assert_eq!(beside(&mac, ".restoring-"), [] as [&str; 0]);
    assert_eq!(titles(&app, &page), ["in the backup", "after it"]);
    let save = json!({ "window": { "set_pref": { "key": "draft", "value": "more" } } });
    assert_eq!(app.call("more-0", &save)["status"], 200);
    app.js("more-0", "delete window.says; window.says = 'done'; 1");
}

/// Both times the page was asked, all in it was saved. Then somebody wrote something while the
/// server stopped, and going back came to nothing. That text is nowhere else.
#[test]
fn what_was_written_while_the_server_stopped_keeps_its_window() {
    let (mac, backup) = with_a_backup();
    let app = mac.start();
    let page = app.page();
    let new = json!({ "window": { "new_window": { "address": "/" } } });
    assert_eq!(app.call(&page, &new)["status"], 200);
    app.loaded("more-0");
    answers(&app, &page, "done");
    answers(&app, "more-0", "done");
    // Saved at the first two times that it is asked, and not after that.
    app.js(
        "more-0",
        "window.hows = [];
        Object.defineProperty(window, 'says', { configurable: true, get() {
          return window.hows.filter(h => h === 'begin').length <= 2 ? 'done' : 'needs_you'
        }}); 1",
    );
    // Something still waits for the disk, so the folder isn't free in time.
    assert_eq!(app.send(json!({ "hold_the_store": true })), true);
    let go = json!({ "window": { "go_back": { "backup": backup } } });
    assert_eq!(app.call(&page, &go)["status"], 200);
    let texts = app.alert()["texts"].to_string();
    assert!(texts.contains("Nothing was changed"), "{texts}");
    assert!(
        app.windows().get("more-0").is_some(),
        "a window with something unsaved was closed"
    );
    app.press("OK");
    // The page there hears that it stays. The other window had everything saved, and goes.
    until("the page to hear that it stays", || {
        hows(&app, "more-0").ends_with("stayed").then_some(())
    });
    until("the other window to go", || {
        app.windows().get(&page).is_none().then_some(())
    });
    app.send(json!({ "hold_the_store": false }));
}

/// The Mac must be able to shut down, and the owner to get out.
#[test]
fn quitting_asks_the_pages_first_and_a_second_quit_right_after_goes_through() {
    let mac = Mac::new();
    let mut app = mac.start();
    let page = app.page();
    // The window is hidden, and something in it isn't saved.
    app.red(&page);
    until("a hidden window", || {
        (app.windows()[&page]["visible"] == false).then_some(())
    });
    answers(&app, &page, "needs_you");
    app.tell(&json!({ "do": "quit" }));
    until("the page to be asked", || {
        (hows(&app, &page) == "begin").then_some(())
    });
    // It comes back, so that somebody sees why.
    until("the window", || {
        (app.windows()[&page]["visible"] == true).then_some(())
    });
    thread::sleep(A_MOMENT);
    assert!(app.is_running());
    assert!(is_reached(&mac.data()));
    // Once more: the page is told to keep what it can, and the app waits for that.
    app.tell(&json!({ "do": "quit" }));
    assert!(app.ended().success());
    assert!(!mac.data().join(SERVER_FILE).exists());
    let app = mac.start();
    let page = app.page();
    let basics = app.call(&page, &json!({ "window": "basics" }));
    assert_eq!(basics["body"]["ok"]["prefs"]["at the end"], 1, "{basics}");
}

/// The owner saves what held the first Quit up, and changes something else. That is on its
/// way at the second Quit, and gets the same moment as at any Quit.
#[test]
fn a_second_quit_right_after_asks_once_more_and_waits_for_what_is_on_its_way() {
    let mac = Mac::new();
    let mut app = mac.start();
    let page = app.page();
    answers(&app, &page, "needs_you");
    app.tell(&json!({ "do": "quit" }));
    until("the page to be asked", || {
        (hows(&app, &page) == "begin").then_some(())
    });
    thread::sleep(A_MOMENT);
    assert!(app.is_running());
    // Half a second after it is asked the next time, all of it is there.
    answers(&app, &page, "saving");
    app.js(&page, "window.soon = 500; 1");
    app.tell(&json!({ "do": "quit" }));
    assert!(app.ended().success());
    // The page was never told to keep what it can in a hurry: nothing was left to keep.
    let app = mac.start();
    let page = app.page();
    let basics = app.call(&page, &json!({ "window": "basics" }));
    assert_eq!(
        basics["body"]["ok"]["prefs"].get("at the end"),
        None,
        "{basics}"
    );
}

#[test]
fn quitting_waits_a_moment_for_what_a_page_still_saves() {
    let mac = Mac::new();
    let mut app = mac.start();
    let page = app.page();
    answers(&app, &page, "saving");
    // A third of a second after it is asked, it is there.
    app.js(&page, "window.soon = 300; 1");
    app.tell(&json!({ "do": "quit" }));
    assert!(app.ended().success());
    assert!(!mac.data().join(SERVER_FILE).exists());
}
