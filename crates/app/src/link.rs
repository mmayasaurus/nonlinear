//! A link to `non`, so that agents find it. The program itself stays inside the app, and
//! goes with it from one version to the next.

use std::env;
use std::fs::{self, DirBuilder};
use std::io::{self, ErrorKind};
use std::os::unix::fs::symlink;
use std::path::{Path, PathBuf};

use nonlinear_wire::NonLink;
use rustix::fs::{Access, CWD, RenameFlags, access, renameat_with};
use uuid::Uuid;

use crate::login::is_passing;
use crate::quit::Question;

/// Where the link goes, as the owner reads it.
pub const SHOWN: &str = "~/.local/bin/non";
const FOLDER: &str = nonlinear_wire::LOCAL_BIN;
/// Where `non` is in an app of ours. A build for tries has the same name.
const INSIDE: &str = "Nonlinear.app/Contents/MacOS/non";

/// What is there now.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Link {
    Missing,
    /// It leads to this app.
    There,
    /// It led to an app of ours that isn't there any more.
    Stale,
    /// Something else has that name. It stays.
    Taken,
}

/// `non` inside this app.
pub fn program() -> Option<PathBuf> {
    let me = env::current_exe().ok()?.canonicalize().ok()?;
    Some(me.parent()?.join("non"))
}

/// What the window can say without starting a shell or changing anything.
pub fn status(user: &Path, non: &Path) -> NonLink {
    let there = look(user, non);
    let bin = user.join(FOLDER);
    // The link can be there and work even if the folder is no longer writable.
    let problem = match there {
        Link::Taken => Some(taken()),
        Link::Missing | Link::Stale
            if !bin
                .ancestors()
                .find(|dir| dir.symlink_metadata().is_ok())
                .is_some_and(|dir| {
                    dir.is_dir() && access(dir, Access::WRITE_OK | Access::EXEC_OK).is_ok()
                }) =>
        {
            Some(folder_problem())
        }
        _ => can_link(non).err(),
    };
    let linked = there == Link::There && problem.is_none();
    let command = if linked {
        Some(SHOWN.into())
    } else {
        non.to_str()
            .filter(|path| nonlinear_wire::is_readable_line(path))
            .map(nonlinear_wire::for_a_shell)
    };
    NonLink {
        path: SHOWN.into(),
        command,
        linked,
        problem,
    }
}

fn folder_problem() -> String {
    format!(
        "Nonlinear can’t put the link in ~/{FOLDER}. Check that it’s a folder you’re allowed to change, then try again."
    )
}

fn taken() -> String {
    format!(
        "There’s already something else at {SHOWN}. Nonlinear left it unchanged. If you don’t need \
         it there, move it and try again."
    )
}

/// What the owner is asked before anything is made.
pub fn question() -> Question {
    Question {
        title: "Link non?".into(),
        text: format!(
            "Agents use the terminal tool (non) to connect to Nonlinear. This creates a link at {SHOWN} \
             and changes nothing else."
        ),
        first: "Link non".into(),
        second: Some("Not now"),
    }
}

/// Looks, and changes nothing. `user` is a person's home, and `non` is the program inside this
/// app.
pub fn look(user: &Path, non: &Path) -> Link {
    let at = place(user);
    match fs::read_link(&at) {
        Ok(to) if to == non => Link::There,
        Ok(to) if was_ours(&to) => Link::Stale,
        Ok(_) => Link::Taken,
        Err(_) if fs::symlink_metadata(&at).is_ok() => Link::Taken,
        Err(_) => Link::Missing,
    }
}

fn can_link(non: &Path) -> Result<(), String> {
    if is_passing(non) {
        return Err(
            "Nonlinear is running from a temporary location. A link would soon stop working. Quit \
             Nonlinear, move it to Applications, and open it there."
                .into(),
        );
    }
    if !non.is_file() {
        return Err(
            "This copy of Nonlinear doesn’t include the terminal tool (non), so it can’t create a link."
                .into(),
        );
    }
    Ok(())
}

/// Makes the link, if nothing else is there. An error is a sentence for the owner.
pub fn make(user: &Path, non: &Path) -> Result<(), String> {
    can_link(non)?;
    match look(user, non) {
        Link::There => return Ok(()),
        Link::Taken => return Err(taken()),
        Link::Missing | Link::Stale => {}
    }
    // A broken link in the way of the folder can give AlreadyExists too.
    DirBuilder::new()
        .recursive(true)
        .create(user.join(FOLDER))
        .map_err(|_| folder_problem())?;
    put(user, non).map_err(|error| match error.kind() {
        ErrorKind::AlreadyExists => taken(),
        _ => format!(
            "Couldn’t create the link at {SHOWN}. Check that you can write to that folder and try \
             again. Details: {error}"
        ),
    })
}

/// Puts the link there in one step, so that there is never half of one. If anything else has come
/// there since somebody looked, that stays, and this says that it exists.
fn put(user: &Path, non: &Path) -> io::Result<()> {
    let at = place(user);
    match fs::read_link(&at) {
        Ok(old) if was_ours(&old) => exchange(&old, non, &at),
        _ => symlink(non, at),
    }
}

/// Whether a link leads to where `non` was in an app of ours that isn't there any more.
fn was_ours(to: &Path) -> bool {
    to.is_absolute() && to.ends_with(INSIDE) && !to.exists()
}

/// Puts a link to `non` in the place of the `old` one. The two change places in one step, and what
/// comes out is looked at. If it isn't the old one, it goes back.
fn exchange(old: &Path, non: &Path, at: &Path) -> io::Result<()> {
    let new = at.with_file_name(format!(".non-{}", Uuid::new_v4()));
    let swap = || renameat_with(CWD, &new, CWD, at, RenameFlags::EXCHANGE);
    let leads_to = |to: &Path| fs::read_link(&new).is_ok_and(|there| there == to);
    symlink(non, &new)?;
    let mut done = swap().map_err(io::Error::from);
    if done.is_ok() && !leads_to(old) {
        done = Err(match swap() {
            Ok(()) => ErrorKind::AlreadyExists.into(),
            Err(error) => {
                let new = new.display();
                io::Error::other(format!("The previous item is now at {new}. {error}"))
            }
        });
    }
    // Only ever a link of ours.
    if leads_to(old) || leads_to(non) {
        let _ = fs::remove_file(&new);
    }
    done
}

fn place(user: &Path) -> PathBuf {
    user.join(FOLDER).join("non")
}

#[cfg(test)]
#[path = "link_tests.rs"]
mod link_tests;
