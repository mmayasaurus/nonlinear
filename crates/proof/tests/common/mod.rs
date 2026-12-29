//! The finished programs, as somebody starts them. Nothing in here asks anything of the core.
//! Its tests' `built` only sees to a program's first start.
//!
//! The server and its data folder come from the server's own tests. The tests of `non` start it
//! for a server that runs inside the test itself, and here both have to be programs of their
//! own. So this has its own few lines for that.
#![allow(clippy::unwrap_used, clippy::expect_used, dead_code)]

pub mod between;
pub mod kept;
#[path = "../../../server/tests/common/running.rs"]
pub mod running;
pub mod timed;

use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{PoisonError, RwLock};
use std::thread;

use nonlinear_core::testing::built;
use rusqlite::{Connection, OpenFlags};
use serde_json::{Value, json};
use tempfile::TempDir;

use running::{DATABASE, Place, Running, copy_folder};

/// Where `non` is. Every test that starts it asks here, see [`built`].
pub fn non_program() -> &'static str {
    built(env!("CARGO_BIN_EXE_proof-non"))
}

/// The same for the server.
pub fn server_program() -> &'static str {
    built(env!("CARGO_BIN_EXE_proof-server"))
}

/// Held alone while a program is started that goes on for long, and together by the short ones.
/// On a Mac a pipe can't be made private in one step. A server started right then would hold the
/// pipe of a `non` as well, and whoever reads what that said would wait until the server ends.
static STARTS: RwLock<()> = RwLock::new(());

/// Starts a program that goes on beside others.
pub fn starts_alone(command: &mut Command) -> Child {
    let _alone = STARTS.write().unwrap_or_else(PoisonError::into_inner);
    command.spawn().unwrap()
}

/// Somebody who types `non` in a folder of their own.
#[derive(Clone)]
pub struct Agent {
    /// Without one they can only look.
    pub name: Option<String>,
    pub folder: PathBuf,
    home: PathBuf,
}

/// What came of a command.
#[derive(Debug, Clone)]
pub struct Said {
    pub code: Option<i32>,
    pub out: String,
    pub err: String,
}

impl Agent {
    /// An agent of the crew that isn't on shift yet.
    pub fn new(server: &Running, place: &Place, name: &str) -> Agent {
        // Each has a model family of its own, so that everybody may check for everybody.
        let new = json!({ "owner": { "add_crew": { "name": name, "family": name } } });
        let (status, answer) = server.ask(new);
        assert_eq!(status, 200, "{answer}");
        Agent::at(place, Some(name))
    }

    pub fn at(place: &Place, name: Option<&str>) -> Agent {
        let folder = place.top.join("work").join(name.unwrap_or("nobody"));
        fs::create_dir_all(&folder).unwrap();
        Agent {
            name: name.map(str::to_owned),
            folder,
            home: place.data.clone(),
        }
    }

    /// The same agent in the same folder, while Nonlinear's data folder is another one.
    pub fn with_data_in(self, place: &Place) -> Agent {
        Agent {
            home: place.data.clone(),
            ..self
        }
    }

    /// With an empty environment, so that nothing of whoever runs the tests has a say.
    pub fn command(&self, words: &[&str]) -> Command {
        self.command_of(non_program(), words)
    }

    /// The same for another program that starts `non`.
    pub fn command_of(&self, program: &str, words: &[&str]) -> Command {
        let mut command = Command::new(program);
        command
            .env_clear()
            .env("HOME", &self.folder)
            .env("NONLINEAR_HOME", &self.home)
            .envs(self.name.as_ref().map(|name| ("NONLINEAR_AGENT", name)))
            .current_dir(&self.folder)
            .stdin(Stdio::null())
            .args(words);
        command
    }

    pub fn says(&self, words: &[&str]) -> Said {
        let mut command = self.command(words);
        command.stdout(Stdio::piped()).stderr(Stdio::piped());
        let starts = STARTS.read().unwrap_or_else(PoisonError::into_inner);
        let child = command.spawn().unwrap();
        drop(starts);
        let output = child.wait_with_output().unwrap();
        Said {
            code: output.status.code(),
            out: String::from_utf8(output.stdout).unwrap(),
            err: String::from_utf8(output.stderr).unwrap(),
        }
    }

    /// The exit code and the whole document.
    pub fn json(&self, words: &[&str]) -> (Option<i32>, Value) {
        let said = self.says(&[&["--json"], words].concat());
        let document = serde_json::from_str(&said.out);
        let document = document.unwrap_or_else(|_| panic!("{words:?}: {said:?}"));
        (said.code, document)
    }

    /// What is in `ok`, of a command that has to work.
    pub fn ok(&self, words: &[&str]) -> Value {
        let (code, document) = self.json(words);
        assert_eq!(code, Some(0), "{words:?}: {document}");
        document["ok"].clone()
    }
}

/// Does the same for each of them, a few at a time.
pub fn for_each<T: Sync>(all: &[T], what: impl Fn(&T) + Sync) {
    let (share, what) = (all.len().div_ceil(8).max(1), &what);
    thread::scope(|scope| {
        for some in all.chunks(share) {
            scope.spawn(move || some.iter().for_each(what));
        }
    });
}

/// What is in a database that nobody has open any more. It is a copy, because whoever opens
/// the real one can change it.
pub struct Look {
    pub conn: Connection,
    pub data: PathBuf,
    _dir: TempDir,
}

impl Look {
    pub fn at(data: &Path) -> Look {
        let dir = TempDir::new().unwrap();
        let copy = dir.path().join("data");
        copy_folder(data, &copy);
        let flags = OpenFlags::SQLITE_OPEN_READ_ONLY;
        Look {
            conn: Connection::open_with_flags(copy.join(DATABASE), flags).unwrap(),
            data: copy,
            _dir: dir,
        }
    }

    pub fn number(&self, sql: &str) -> i64 {
        self.conn.query_row(sql, [], |row| row.get(0)).unwrap()
    }

    /// The first column of each row, as text.
    pub fn texts(&self, sql: &str) -> Vec<String> {
        let mut statement = self.conn.prepare(sql).unwrap();
        let rows = statement.query_map([], |row| row.get(0)).unwrap();
        rows.collect::<Result<_, _>>().unwrap()
    }

    /// Where the content of an attached file lies, by the name that it was attached under. No two
    /// have the same name.
    pub fn file(&self, name: &str) -> PathBuf {
        let sql = "SELECT sha FROM attachments
                   JOIN attachment_versions ON attachment_id = attachments.id WHERE name = ?1";
        let sha: String = self.conn.query_row(sql, [name], |row| row.get(0)).unwrap();
        self.data.join("files").join(&sha[..2]).join(sha)
    }

    /// Whether SQLite finds the database whole, and nothing in it that points to nothing.
    pub fn is_sound(&self) {
        assert_eq!(self.texts("PRAGMA integrity_check"), ["ok"]);
        let lost = self.texts("SELECT \"table\" FROM pragma_foreign_key_check");
        assert_eq!(lost, [""; 0], "rows that point to nothing");
    }
}

/// A number that somebody who runs this by hand can set.
pub fn number(name: &str, usual: impl FnOnce() -> u64) -> u64 {
    std::env::var(name).map_or_else(|_| usual(), |number| number.parse().unwrap())
}
