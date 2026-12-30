//! A server without a network: a real data folder, a clock that the test moves,
//! and everything the server writes down.
#![allow(clippy::unwrap_used, clippy::expect_used, dead_code)]

pub mod ai;
pub mod open;
pub mod window_ops;

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use axum::Router;
use axum::body::Body;
use axum::http::{Method, Request};
use axum::response::Response;
use http_body_util::BodyExt;
use nonlinear_core::testing::TestClock;
use nonlinear_core::{Clock, Home, Store};
use nonlinear_server::{App, Log, Settings, StandIn, Window, talk::Prepared};
use nonlinear_wire::CopyKind;
use rusqlite::types::FromSql;
use serde_json::{Value, json};
use tempfile::TempDir;
use tower::ServiceExt;
use uuid::Uuid;

pub const PORT: u16 = 4321;

/// Keeps what the server writes down.
#[derive(Clone, Default)]
pub struct Lines(Arc<Mutex<Vec<String>>>);

impl Lines {
    pub fn log(&self) -> Log {
        let lines = Arc::clone(&self.0);
        Log::new(move |line| lines.lock().unwrap().push(line.into()))
    }

    pub fn all(&self) -> Vec<String> {
        self.0.lock().unwrap().clone()
    }

    pub fn last(&self) -> String {
        self.all().last().cloned().expect("a line")
    }
}

pub struct Server {
    pub router: Router,
    pub app: Arc<App>,
    pub store: Arc<Store>,
    pub clock: Arc<TestClock>,
    pub lines: Lines,
    // Last, so that everything else lets go of it first.
    pub dir: TempDir,
}

/// Who asks, and from where.
#[derive(Clone)]
pub struct Agent {
    pub key: String,
    pub folder: PathBuf,
    pub worktree: Option<PathBuf>,
    pub run: Option<String>,
}

impl Agent {
    pub fn place(&self) -> Value {
        json!({
            "program": "test",
            "folder": self.folder,
            "worktree": self.worktree,
            "session": self.run,
        })
    }

    /// The same agent in another folder.
    pub fn at(&self, folder: &Path) -> Agent {
        Agent {
            folder: folder.into(),
            ..self.clone()
        }
    }

    /// Another run of the same agent.
    pub fn run(&self, run: &str) -> Agent {
        Agent {
            run: Some(run.into()),
            ..self.clone()
        }
    }
}

/// What came back: the status and the JSON.
#[derive(Debug, Clone)]
pub struct Answer {
    pub status: u16,
    pub body: Value,
}

impl Answer {
    /// What a call that worked gives back.
    pub fn ok(self) -> Value {
        assert_eq!(self.status, 200, "{}", self.body);
        self.body["ok"].clone()
    }

    /// The words of one that was refused with this status.
    pub fn refused(self, status: u16) -> String {
        assert_eq!(self.status, status, "{}", self.body);
        self.body["message"].as_str().expect("words").to_owned()
    }

    pub fn stand_down(&self) -> Option<&str> {
        self.body["stand_down"].as_str()
    }

    pub fn notice(&self) -> Option<&str> {
        self.body["notice"]["line"].as_str()
    }
}

pub fn talking() -> (Server, Agent, Arc<Prepared>) {
    let win = Window::new(Arc::new(StandIn::default()), CopyKind::Test).unwrap();
    let key = win.key.clone();
    let fake = Arc::new(Prepared::default());
    let s = Server::with(|settings| {
        settings.window = Some(win);
        settings.talk_with = Some(fake.clone());
    });
    let who = Agent { key, ..s.owner() };
    (s, who, fake)
}

impl Server {
    /// With the team `TST` and nobody in the crew.
    pub fn new() -> Server {
        let clock = Arc::new(TestClock::new());
        Server::on(TempDir::new().unwrap(), clock.clone(), clock, |_| ())
    }

    /// On a folder that may have something in it, with other settings.
    pub fn on(
        dir: TempDir,
        clock: Arc<TestClock>,
        read_by: Arc<dyn Clock>,
        change: impl FnOnce(&mut Settings),
    ) -> Server {
        let store = Store::open(Home::open(dir.path()).unwrap(), read_by).unwrap();
        let store = Arc::new(store);
        let teams: i64 = one(&store, "SELECT count(*) FROM teams");
        if teams == 0 {
            let owner = nonlinear_core::testing::owner_ctx();
            store.add_team(&owner, "TST", "Test").unwrap();
        }
        let lines = Lines::default();
        let mut settings = Settings {
            log: lines.log(),
            // Never the owner's own iCloud Drive.
            cloud: None,
            ..Settings::default()
        };
        change(&mut settings);
        let app = Arc::new(App::new(Arc::clone(&store), PORT, settings).unwrap());
        store.start_worked().unwrap();
        Server {
            router: Arc::clone(&app).router(),
            app,
            store,
            clock,
            lines,
            dir,
        }
    }

    pub fn with(change: impl FnOnce(&mut Settings)) -> Server {
        let clock = Arc::new(TestClock::new());
        Server::on(TempDir::new().unwrap(), clock.clone(), clock, change)
    }

    /// Stops this one and starts another on the same folder.
    pub fn again(self) -> Server {
        let Server {
            router,
            app,
            store,
            clock,
            dir,
            ..
        } = self;
        drop((router, app));
        drop(store);
        Server::on(dir, clock.clone(), clock, |_| ())
    }

    pub fn file(&self, name: &str) -> PathBuf {
        self.store.dir().join(name)
    }

    pub fn read(&self, name: &str) -> String {
        fs::read_to_string(self.file(name)).unwrap()
    }

    /// The crew's keys as an agent finds them.
    pub fn keys(&self) -> BTreeMap<String, String> {
        let mut keys: BTreeMap<String, String> =
            serde_json::from_str(&self.read("keys.json")).unwrap();
        keys.retain(|name, _| !name.starts_with(nonlinear_wire::CREW_NUMBER));
        keys
    }

    pub fn key_of(&self, name: &str) -> String {
        self.keys()[&nonlinear_wire::name_key(name)].clone()
    }

    /// The owner, as `nonlinear-server owner` calls.
    pub fn owner(&self) -> Agent {
        Agent {
            key: self.read("owner.key"),
            folder: self.dir.path().into(),
            worktree: None,
            run: None,
        }
    }

    pub fn reader(&self) -> Agent {
        Agent {
            key: self.read("read.key"),
            ..self.owner()
        }
    }

    /// Adds a crew member through the door, in a folder of its own. It isn't
    /// signed on.
    pub async fn agent(&self, name: &str) -> Agent {
        let new = json!({ "owner": { "add_crew": { "name": name, "family": name } } });
        self.call(&self.owner(), new).await.ok();
        Agent {
            key: self.key_of(name),
            folder: self.folder(&format!("at {name}")),
            worktree: None,
            run: None,
        }
    }

    /// A folder to work in.
    pub fn folder(&self, name: &str) -> PathBuf {
        let folder = self.dir.path().join("work").join(name);
        fs::create_dir_all(&folder).unwrap();
        folder.canonicalize().unwrap()
    }

    /// An issue of the owner's.
    pub async fn issue(&self, title: &str) -> String {
        let new = json!({ "create": { "issue": { "title": title }, "anyway": true } });
        let id = self.call(&self.owner(), new).await.ok();
        id.as_str().unwrap().into()
    }

    pub async fn call(&self, who: &Agent, op: Value) -> Answer {
        self.repeat(who, Uuid::new_v4(), op).await
    }

    /// A call with a request id of the test's choice.
    pub async fn repeat(&self, who: &Agent, id: Uuid, op: Value) -> Answer {
        let call = json!({ "request_id": id, "place": who.place(), "is_read": true, "op": op });
        self.post(&who.key, serde_json::to_vec(&call).unwrap())
            .await
    }

    pub async fn post(&self, key: &str, body: Vec<u8>) -> Answer {
        let request = request(Method::POST, "/v1/call", Some(key));
        self.send(request.body(Body::from(body)).unwrap()).await
    }

    pub async fn send(&self, request: Request<Body>) -> Answer {
        let response = self.raw(request).await;
        let status = response.status().as_u16();
        let bytes = response.into_body().collect().await.unwrap().to_bytes();
        Answer {
            status,
            body: serde_json::from_slice(&bytes).unwrap(),
        }
    }

    pub async fn raw(&self, request: Request<Body>) -> Response {
        self.router.clone().oneshot(request).await.unwrap()
    }

    /// One value from the database.
    pub fn one<T: FromSql>(&self, sql: &str) -> T {
        one(&self.store, sql)
    }

    /// How many sessions are open.
    pub fn sessions(&self) -> i64 {
        self.one("SELECT count(*) FROM sessions WHERE ended_at IS NULL")
    }

    /// Time passes with the housekeeping running, but no longer than needed.
    pub fn pass(&self, ms: i64) {
        let mut left = ms;
        while left > 0 {
            let step = left.min(60_000);
            self.clock.advance(step);
            self.store.tick().unwrap();
            left -= step;
        }
    }
}

/// Waits until nobody else holds a store. A server that has stopped can still have a round at
/// work in a thread that waits for the disk. That can't be broken off, and until it ends no
/// other server can have the folder. The program itself ends then, but a test goes on.
///
/// Whoever waits lets go last, and so closes the store. If the other one did, the folder would
/// still be taken for a moment after that.
pub fn wait_for_the_last_hold(store: &Arc<Store>) {
    let since = Instant::now();
    while Arc::strong_count(store) > 1 {
        let waited = since.elapsed();
        assert!(waited < Duration::from_secs(60), "somebody holds the store");
        thread::sleep(Duration::from_millis(5));
    }
}

pub fn one<T: FromSql>(store: &Store, sql: &str) -> T {
    store
        .read(|conn| Ok(conn.query_row(sql, [], |row| row.get(0))?))
        .unwrap()
}

/// A request as `non` would send it.
pub fn request(method: Method, path: &str, key: Option<&str>) -> axum::http::request::Builder {
    let request = Request::builder()
        .method(method)
        .uri(path)
        .header("host", format!("127.0.0.1:{PORT}"));
    match key {
        Some(key) => request.header("authorization", format!("Bearer {key}")),
        None => request,
    }
}
