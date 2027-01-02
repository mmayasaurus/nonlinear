//! For the tests of the window in a browser, see web/tests/nonlinear.ts: a real server on a
//! test copy, filled by the core's bench. It can be stopped and started again with the same
//! key and at the same port, so that a page that is open finds it again.
//!
//! `test_copy finish ISSUES` makes a data folder in the folder for temporary files, with its
//! keys and its first backup, prints where it is, and ends. No test works in that one: each gets
//! a copy, which takes far less time than to fill one and to back it up.
//!
//! `test_copy copy FINISHED FOLDER` makes such a copy and serves it, and
//! `test_copy again FOLDER PORT KEY` goes on with one. Both print one line of JSON when they
//! answer, and stop when they are asked to or when whoever started them is gone.
//!
//! A folder `home` beside the data folder stands for the owner's home. AI programs are looked for
//! in its `.local/bin` and nowhere else, and their settings are in there too. So a test puts
//! small programs of its own there, and no real one is ever started.
//!
//! What the Mac would have been asked for goes into `mac.jsonl` beside the data folder, one line
//! of JSON for each. If there is a folder `picked` too, the owner picks that one in each dialog.
//! Without it they close the dialog. A backup that is opened to look into has a server and a key
//! of its own: both go into `copies.jsonl` there, one line for each.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs::{self, DirBuilder, OpenOptions};
use std::io::{self, Read, Write};
use std::ops::Range;
use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use nonlinear_core::testing::{Bench, fill, nothing_waits_for_the_disk, stand_in};
use nonlinear_core::{Clock, Home, Store, SystemClock};
use nonlinear_server::{
    Answers, Log, Places, Settings, StandIn, Window, close, listen, serve_until,
};
use nonlinear_wire::{CopyKind, HookTask};
use rusqlite::config::DbConfig;
use rusqlite::{Connection, MAIN_DB};
use serde_json::{Value, json};
use tokio::signal::unix::{SignalKind, signal};
use tokio::sync::oneshot;

/// The clock with which a bench begins.
const BEGINNING: i64 = 1_700_000_000_000;
const DATABASE: &str = "nonlinear.db";
/// Long enough for a small program that was just written, also on a busy Mac.
const PATIENCE: Duration = Duration::from_secs(60);
/// How often is looked for new tokens, so that no test waits for minutes.
const SOON: Duration = Duration::from_millis(500);

fn main() {
    let given: Vec<String> = std::env::args().skip(1).collect();
    let given: Vec<&str> = given.iter().map(String::as_str).collect();
    // Nothing here is about the disk, and that may be busy.
    nothing_waits_for_the_disk();
    match given.as_slice() {
        ["finish", issues] => finish(issues.parse().expect("how many issues")),
        ["copy", finished, folder] => {
            let folder = PathBuf::from(folder);
            copy(Path::new(finished), &folder);
            serve(&folder, 0, None);
        }
        ["again", folder, port, key] => {
            let port = port.parse().expect("a port");
            serve(Path::new(folder), port, Some((*key).to_owned()));
        }
        _ => panic!(
            "Use it like this: test_copy finish ISSUES, test_copy copy FINISHED FOLDER, or \
             test_copy again FOLDER PORT KEY"
        ),
    }
}

#[cfg(debug_assertions)]
#[path = "support/companies.rs"]
mod companies;

fn serve(folder: &Path, port: u16, key: Option<String>) {
    // The browser can supply an answer before a restart. Only this test program
    // ever looks in this home folder.
    let home = folder.with_file_name("home");
    if home.join("usage.json").is_file() {
        let bin = home.join(".local/bin");
        fs::create_dir_all(&bin).unwrap();
        stand_in(
            &bin.join("agy"),
            r#"
            [ "$*" = "usage --json" ] || exit 1
            cat "$HOME/usage.json"
        "#,
        );
    }
    let mac = Arc::new(a_mac(folder));
    tells_of_copies(Arc::clone(&mac), folder.with_file_name("copies.jsonl"));
    #[cfg(debug_assertions)]
    let companies = home.join("company-keys").is_file();
    #[cfg(debug_assertions)]
    if companies {
        mac.type_secret(nonlinear_server::Secret::new(
            companies::KEY.as_bytes().to_vec(),
        ));
    }
    let mut window = Window::new(mac, CopyKind::Test).unwrap();
    if let Some(key) = key {
        window.key = key;
    }
    with_a_server(folder, async |store| {
        #[cfg(debug_assertions)]
        if companies {
            window.company_port = Some(companies::start(|_, _, _| {}).await);
        }
        run(store, folder, port, window).await;
    });
}

fn a_mac(folder: &Path) -> StandIn {
    // Only a browser fixture can arrange this before startup. No page can answer the pane.
    let trial = folder.with_file_name("home").join("permission-trial");
    if trial.is_dir() {
        use nonlinear_server::{WorkAnswer, WorkChoice};
        let mac = StandIn::with_work_pane(|pane| {
            let choice = match pane.choices.as_slice() {
                [WorkChoice::Start] => WorkChoice::Start,
                [WorkChoice::Confirm] => WorkChoice::Confirm,
                _ => return None,
            };
            Some(WorkAnswer {
                suppress: false,
                choice,
                reason: String::new(),
            })
        });
        mac.prepare(Answers {
            folder: Some(if trial.join("work").is_dir() {
                trial.join("work")
            } else {
                nonlinear_core::testing::linked_worktree(&trial)
            }),
            ..Answers::default()
        });
        return mac;
    }
    let (asked, picked) = (
        folder.with_file_name("mac.jsonl"),
        folder.with_file_name("picked"),
    );
    let mac = StandIn::heard_by(move |what| {
        let file = OpenOptions::new().create(true).append(true).open(&asked);
        // In one go with its end: two calls can ask at the same moment.
        let line = serde_json::to_string(what).unwrap() + "\n";
        file.unwrap().write_all(line.as_bytes()).unwrap();
    });
    // Browser tests of editing use their own folder and stand-in Trash.
    let editing = folder.with_file_name("allow-docs-edits").is_file();
    mac.prepare(Answers {
        folder: picked.is_dir().then_some(picked),
        trash: editing.then(|| folder.with_file_name("test-trash")),
        #[cfg(debug_assertions)]
        yes: editing
            || fs::read(folder.with_file_name("home").join("company-keys"))
                .is_ok_and(|s| s == b"yes"),
        #[cfg(not(debug_assertions))]
        yes: editing,
        ..Answers::default()
    });
    mac
}

/// The app opens a window for each. A test does that itself, and needs its key for that.
fn tells_of_copies(mac: Arc<StandIn>, into: PathBuf) {
    std::thread::spawn(move || {
        let mut told = Vec::new();
        loop {
            for copy in mac.windows_of_copies() {
                if !told.contains(&copy.port) {
                    let file = OpenOptions::new().create(true).append(true).open(&into);
                    let line = format!("{}\n", json!({ "port": copy.port, "key": copy.key }));
                    file.unwrap().write_all(line.as_bytes()).unwrap();
                    told.push(copy.port);
                }
            }
            std::thread::sleep(Duration::from_millis(50));
        }
    });
}

/// Opens a folder for a server, and closes it in good order after that.
fn with_a_server(folder: &Path, work: impl AsyncFnOnce(Arc<Store>)) {
    let store = Store::open(Home::open(folder).unwrap(), Arc::new(SystemClock)).unwrap();
    let store = Arc::new(store);
    let runtime = tokio::runtime::Runtime::new().unwrap();
    runtime.block_on(work(Arc::clone(&store)));
    runtime.shutdown_timeout(Duration::from_secs(1));
    if let Some(store) = Arc::into_inner(store) {
        close(store, &Log::standard());
    }
}

/// Everything that a data folder has once a server has run on it for a while.
fn finish(issues: i64) {
    let folder = fill_one(issues);
    with_a_server(&folder, async |store| {
        // It makes the keys, and stops at once.
        let listener = listen(0).await.unwrap();
        let settings = Settings {
            log: Log::standard(),
            ..Settings::default()
        };
        serve_until(store, listener, settings, async {})
            .await
            .unwrap();
    });
    say(&json!({ "folder": folder }));
}

/// The team `TST` with ten agents, and as many issues as asked for with what hangs on them.
/// All of it is as if it had happened until now. Each agent has a folder of its own in there,
/// which is named for its number.
fn fill_one(issues: i64) -> PathBuf {
    let bench = Bench::quick();
    bench.clock.advance(SystemClock.now() - BEGINNING);
    if issues > 0 {
        bench.ten_agents();
    } else {
        for name in ["agent-a", "agent-b"] {
            bench.agent(name, "one");
        }
    }
    // Then none is due while a test runs. It is from before the issues, so that it is small.
    bench.store.back_up().unwrap();
    let Bench { store, dir, clock } = bench;
    store.close().expect("all of it is in the database");
    if issues > 0 {
        let database = dir.path().join(DATABASE);
        change(&database, &database, |conn| {
            fill(conn, clock.now(), issues).unwrap();
        });
    }
    dir.keep()
}

/// A folder of its own for one test. The agents' folders are stored as whole paths in
/// both the database and its first backup.
fn copy(finished: &Path, folder: &Path) {
    copy_all(finished, folder);
    let paths = [finished, folder].map(|path| path.to_str().expect("a path in plain letters"));
    let point_here = |conn: &Connection| {
        // The history can't be changed otherwise.
        conn.set_db_config(DbConfig::SQLITE_DBCONFIG_ENABLE_TRIGGER, false)
            .unwrap();
        let texts: Vec<(String, String)> = conn
            .prepare(
                "SELECT t.name, c.name FROM sqlite_schema t, pragma_table_info(t.name) c
                     WHERE t.type = 'table' AND c.type = 'TEXT'",
            )
            .unwrap()
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap();
        for (table, column) in texts {
            conn.execute(
                &format!(
                    "UPDATE \"{table}\" SET \"{column}\" = replace(\"{column}\", ?1, ?2)
                         WHERE instr(\"{column}\", ?1)"
                ),
                paths,
            )
            .unwrap();
        }
    };
    change(&finished.join(DATABASE), &folder.join(DATABASE), point_here);
    for backup in fs::read_dir(folder.join("backups")).unwrap() {
        let database = backup.unwrap().path().join(DATABASE);
        change(&database, &database, point_here);
    }
}

/// Changes a database that nobody has open. That happens in memory, and it is written in one go:
/// SQLite writes a file page by page, first into its log and then into the database, and on a
/// busy disk 5,000 issues took a minute like that.
fn change(from: &Path, to: &Path, work: impl FnOnce(&Connection)) {
    // Where a database says that it has a log beside it. In memory there is none
    // (sqlite.org: c3ref/deserialize.html).
    const HAS_A_LOG: Range<usize> = 18..20;
    let mut bytes = fs::read(from).unwrap();
    // The backup, unlike the live database, has no log.
    let original = bytes[HAS_A_LOG].to_vec();
    bytes[HAS_A_LOG].fill(1);
    let mut conn = Connection::open_in_memory().unwrap();
    conn.deserialize_read_exact(MAIN_DB, bytes.as_slice(), bytes.len(), false)
        .unwrap();
    work(&conn);
    let mut bytes = conn.serialize(MAIN_DB).unwrap().to_vec();
    bytes[HAS_A_LOG].copy_from_slice(&original);
    fs::write(to, bytes).unwrap();
}

/// Reads and writes each file. A clone, which `fs::copy` makes where it can, isn't faster for files
/// of this size, and on a busy disk it was slower.
fn copy_all(from: &Path, to: &Path) {
    DirBuilder::new().mode(0o700).create(to).unwrap();
    for one in fs::read_dir(from).unwrap() {
        let one = one.unwrap();
        let (from, to) = (one.path(), to.join(one.file_name()));
        if one.file_type().unwrap().is_dir() {
            copy_all(&from, &to);
        } else {
            let mut new = OpenOptions::new();
            let mut new = new
                .write(true)
                .create_new(true)
                .mode(0o600)
                .open(to)
                .unwrap();
            new.write_all(&fs::read(from).unwrap()).unwrap();
        }
    }
}

/// One line for whoever started this.
fn say(what: &Value) {
    let mut out = io::stdout().lock();
    writeln!(out, "{what}").unwrap();
    out.flush().unwrap();
}

async fn run(store: Arc<Store>, folder: &Path, port: u16, window: Window) {
    let listener = listen(port).await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let mut asked = signal(SignalKind::terminate()).unwrap();
    let (alone, is_alone) = oneshot::channel();
    std::thread::spawn(move || {
        // It ends when the other side is gone.
        let _ = io::stdin().read_to_end(&mut Vec::new());
        let _ = alone.send(());
    });
    // Connections wait from here on, so nobody has to ask whether it answers yet.
    say(&json!({ "folder": folder, "port": port, "key": window.key }));
    let stop = async {
        tokio::select! {
            _ = asked.recv() => {}
            _ = is_alone => {}
        }
    };
    let mut places = Places::under(&folder.with_file_name("home"));
    places.non = Some(places.search[0].join("non"));
    places.patience = PATIENCE;
    let example_tasks = places.home.join("running").is_file().then(|| {
        let agent = store.crew_at_work().unwrap()[0].crew.id;
        let task = |id: &str, what: &str, last: &str, command| HookTask {
            id: id.into(),
            what: Some(what.into()),
            last: Some(last.into()),
            command,
            ..Default::default()
        };
        (
            agent,
            vec![
                task("h1", "Check the build", "Checking the build", false),
                task("h2", "Review the changes", "Reading the changes", false),
                task("c1", "Run the tests", "Running tests", true),
            ],
        )
    });
    let settings = Settings {
        log: Log::standard(),
        example_tasks,
        window: Some(window),
        talk_with: Some(nonlinear_server::talk::on_accounts(&places)),
        github: nonlinear_server::Asking {
            gh: vec![places.home.join(".local/bin/gh")]
                .into_iter()
                .filter(|file| file.is_file())
                .collect(),
            ..Default::default()
        },
        places: Some(places),
        counting: SOON,
        ..Settings::default()
    };
    serve_until(store, listener, settings, stop).await.unwrap();
}
