//! Where a call comes from: the folder, its git worktree, and which program's
//! which run this is.

use std::env;
use std::ffi::{OsStr, OsString};
use std::io::Read;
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
    /// There may be a worktree after all. Without it, a folder below its top would
    /// look like another place, and an agent there like another run of itself.
    pub git_was_late: bool,
}

/// Git didn't say anything in time.
#[derive(Debug, PartialEq, Eq)]
struct TooLate;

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
    let git_was_late = found.is_err();
    let worktree = found.ok().flatten();
    let place = Place {
        program,
        folder,
        worktree: worktree.filter(|worktree| worktree.to_str().is_some()),
        session,
    };
    Ok(Here {
        place,
        git_was_late,
    })
}

/// The top of the git worktree that a folder is in. Nothing if there is none, or
/// git isn't there.
fn worktree(git: &OsStr, folder: &Path, patience: Duration) -> Result<Option<PathBuf>, TooLate> {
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
    let Ok(mut git) = git else {
        return Ok(None);
    };
    let Some(mut stdout) = git.stdout.take() else {
        return Ok(None);
    };
    let (say, said) = mpsc::channel();
    thread::spawn(move || {
        let mut all = Vec::new();
        let read = stdout.read_to_end(&mut all);
        let _ = say.send(read.map(|_| all));
    });
    let mut answer = || {
        let said = said.recv_timeout(patience).map_err(|_| TooLate)?;
        // It has said everything, and ends at once unless something is wrong.
        loop {
            match git.try_wait() {
                Ok(Some(status)) => return Ok(said.ok().filter(|_| status.success())),
                Ok(None) if Instant::now() >= until => return Err(TooLate),
                Ok(None) => thread::sleep(Duration::from_millis(1)),
                Err(_) => return Ok(None),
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
