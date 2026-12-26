//! Where a call comes from: the folder, its git worktree, and which program's
//! which run this is.

use std::env;
use std::ffi::{OsStr, OsString};
use std::io::{ErrorKind, Read};
use std::os::unix::ffi::OsStringExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::mpsc;
use std::thread;
use std::time::{Duration, Instant};

use nonlinear_wire::Place;

/// How long git may take.
const PATIENCE: Duration = Duration::from_secs(5);

/// What git is told about another repository, such as while it runs a hook.
const ELSEWHERE: [&str; 3] = ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"];

/// Where this is, as far as anybody could tell.
#[derive(Debug)]
pub(crate) struct Here {
    pub place: Place,
    /// Why there may be a worktree after all, in words. Without it, a folder below
    /// its top would look like another place, and an agent there like another run of
    /// itself.
    pub unsure: Option<String>,
}

/// Why git didn't say which worktree this is.
#[derive(Debug, PartialEq, Eq)]
enum Unsure {
    Late,
    /// It is there and can't be started, for the reason given.
    NotStarted(String),
    /// Something ended it, or broke off what it said.
    Ended,
}

impl Unsure {
    fn words(&self) -> String {
        match self {
            Unsure::Late => format!(
                "Git didn't say within {} seconds which work tree this is, so nothing was sent. \
                 Try again in a moment.",
                PATIENCE.as_secs()
            ),
            Unsure::NotStarted(why) => format!(
                "Git can't be started, so `non` doesn't know which work tree this is, and nothing \
                 was sent. Try again in a moment. Details: {why}"
            ),
            Unsure::Ended => "Git ended before it said which work tree this is, so nothing was \
                              sent. Try again in a moment."
                .into(),
        }
    }
}

/// This folder, and what the environment says about the program.
pub(crate) fn here() -> Result<Here, String> {
    let folder = env::current_dir().map_err(|_| gone())?;
    place_in(&folder, |name| env::var_os(name), PATIENCE)
}

fn gone() -> String {
    "The folder you're in can't be looked at. It may not exist any more. Go to one that does, \
     then try again."
        .into()
}

fn place_in(
    folder: &Path,
    variable: impl Fn(&str) -> Option<OsString>,
    patience: Duration,
) -> Result<Here, String> {
    // Only what is set is said. A program that makes something up here, above all a
    // run, would share what another one has claimed.
    let said = |name: &str| match variable(name) {
        Some(value) if !value.is_empty() => value.into_string().map(Some).map_err(|_| {
            format!(
                "The environment variable {name} can't be read as text: it isn't UTF-8. Whatever \
                 started this has to set it to plain text, or not at all."
            )
        }),
        _ => Ok(None),
    };
    let program = said("NONLINEAR_PROGRAM")?.unwrap_or_else(|| "non".into());
    let session = said("NONLINEAR_SESSION")?;
    let folder = folder.canonicalize().map_err(|_| gone())?;
    if folder.to_str().is_none() {
        return Err(
            "The path of the folder you're in can't be read as text: it isn't UTF-8. Work in \
             another folder."
                .into(),
        );
    }
    let found = worktree(OsStr::new("git"), &folder, patience);
    let unsure = found.as_ref().err().map(Unsure::words);
    let worktree = found.ok().flatten();
    let place = Place {
        program,
        folder,
        worktree: worktree.filter(|worktree| worktree.to_str().is_some()),
        session,
    };
    Ok(Here { place, unsure })
}

/// The top of the git worktree that a folder is in. Nothing if there is none, or
/// git isn't there. Whatever else goes wrong says nothing about it.
fn worktree(git: &OsStr, folder: &Path, patience: Duration) -> Result<Option<PathBuf>, Unsure> {
    let until = Instant::now() + patience;
    let mut git = Command::new(git);
    for name in ELSEWHERE {
        git.env_remove(name);
    }
    let git = git
        .args(["rev-parse", "--show-toplevel"])
        .current_dir(folder)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn();
    let mut git = match git {
        Ok(git) => git,
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(Unsure::NotStarted(error.to_string())),
    };
    let mut stdout = git.stdout.take().ok_or(Unsure::Ended)?;
    let (say, said) = mpsc::channel();
    thread::spawn(move || {
        let mut all = Vec::new();
        let read = stdout.read_to_end(&mut all);
        let _ = say.send(read.map(|_| all));
    });
    let mut answer = || {
        let said = said.recv_timeout(patience).map_err(|_| Unsure::Late)?;
        let said = said.map_err(|_| Unsure::Ended)?;
        // It has said everything, and ends at once unless something is wrong.
        loop {
            match git.try_wait() {
                Ok(Some(status)) if status.success() => return Ok(Some(said)),
                // It says no in its own words. Without a number something ended it.
                Ok(Some(status)) => return status.code().map(|_| None).ok_or(Unsure::Ended),
                Ok(None) if Instant::now() >= until => return Err(Unsure::Late),
                Ok(None) => thread::sleep(Duration::from_millis(1)),
                Err(_) => return Err(Unsure::Ended),
            }
        }
    };
    let answer = answer();
    if answer.is_err() {
        // One that hangs isn't waited for. It may have ended by itself.
        let _ = git.kill();
    }
    let path = answer?.map(|mut path| {
        if path.last() == Some(&b'\n') {
            path.pop();
        }
        path
    });
    let path = path.filter(|path| !path.is_empty());
    Ok(path.map(|path| OsString::from_vec(path).into()))
}

#[cfg(test)]
#[path = "place_tests.rs"]
mod place_tests;
