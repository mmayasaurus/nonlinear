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
const PATIENCE: Duration = Duration::from_secs(2);

/// What git is told about another repository, such as while it runs a hook.
const ELSEWHERE: [&str; 3] = ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"];

/// This folder, and what the environment says about the program.
pub(crate) fn here() -> Result<Place, String> {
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
) -> Result<Place, String> {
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
    let worktree = worktree(OsStr::new("git"), &folder, patience)
        .filter(|worktree| worktree.to_str().is_some());
    Ok(Place {
        program,
        folder,
        worktree,
        session,
    })
}

/// The top of the git worktree that a folder is in. Nothing if there is none, or
/// git isn't there, or it doesn't say in time.
fn worktree(git: &OsStr, folder: &Path, patience: Duration) -> Option<PathBuf> {
    let until = Instant::now() + patience;
    let mut git = Command::new(git);
    for name in ELSEWHERE {
        git.env_remove(name);
    }
    let mut git = git
        .args(["rev-parse", "--show-toplevel"])
        .current_dir(folder)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    let mut stdout = git.stdout.take()?;
    let (say, said) = mpsc::channel();
    thread::spawn(move || {
        let mut all = Vec::new();
        let read = stdout.read_to_end(&mut all);
        let _ = say.send(read.map(|_| all));
    });
    let mut answer = || {
        let said = said.recv_timeout(patience).ok()?.ok()?;
        // It has said everything, and ends at once unless something is wrong.
        loop {
            match git.try_wait().ok()? {
                Some(status) => return status.success().then_some(said),
                None if Instant::now() >= until => return None,
                None => thread::sleep(Duration::from_millis(1)),
            }
        }
    };
    let Some(mut path) = answer() else {
        // One that hangs isn't waited for. It may have ended by itself.
        let _ = git.kill();
        return None;
    };
    if path.last() == Some(&b'\n') {
        path.pop();
    }
    (!path.is_empty()).then(|| OsString::from_vec(path).into())
}

#[cfg(test)]
#[path = "place_tests.rs"]
mod place_tests;
