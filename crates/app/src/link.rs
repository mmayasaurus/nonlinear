//! A link to `non`, so that agents find it. The program itself stays inside the app, and
//! goes with it from one version to the next.

use std::fs::{self, DirBuilder};
use std::io;
use std::os::unix::fs::symlink;
use std::path::{Path, PathBuf};

use uuid::Uuid;

use crate::quit::Question;

/// Where the link goes, as the owner reads it.
pub const SHOWN: &str = "~/.local/bin/non";
const FOLDER: &str = ".local/bin";
/// Where `non` is in an app.
const INSIDE: &str = "Contents/MacOS/non";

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

/// What the owner is asked before anything is made.
pub fn question() -> Question {
    Question {
        title: "Let your agents find Nonlinear?".into(),
        text: format!(
            "They talk to it with the command non. This puts a link to it at {SHOWN}, and changes \
             nothing else."
        ),
        first: "Put the link there",
        second: Some("Not now"),
    }
}

/// Looks, and changes nothing. `user` is a person's home, and `non` is the program inside this
/// app.
pub fn look(user: &Path, non: &Path) -> Link {
    let at = place(user);
    match fs::read_link(&at) {
        Ok(to) if to == non => Link::There,
        Ok(to) if to.is_absolute() && to.ends_with(INSIDE) && !to.exists() => Link::Stale,
        Ok(_) => Link::Taken,
        Err(_) if fs::symlink_metadata(&at).is_ok() => Link::Taken,
        Err(_) => Link::Missing,
    }
}

/// Makes the link, if nothing else is there. An error is a sentence for the owner.
pub fn make(user: &Path, non: &Path) -> Result<(), String> {
    if non
        .components()
        .any(|part| part.as_os_str() == "AppTranslocation")
    {
        return Err(
            "Nonlinear runs from a place that the Mac made for this one time, so a link to it \
             would soon lead nowhere. Quit Nonlinear, move it into your Applications folder, and \
             open it from there."
                .into(),
        );
    }
    if !non.is_file() {
        return Err(
            "This copy of Nonlinear comes without the command `non`, so there is nothing to link \
             to."
            .into(),
        );
    }
    match look(user, non) {
        Link::There => return Ok(()),
        Link::Taken => {
            return Err(format!(
                "There is something else at {SHOWN} already, so Nonlinear left it as it is. Move \
                 it somewhere else if you don't need it, then try again."
            ));
        }
        Link::Missing | Link::Stale => {}
    }
    put(user, non).map_err(|error| {
        format!(
            "The link at {SHOWN} couldn't be made. Check that you're allowed to change what is in \
             that folder, then try again. Details: {error}"
        )
    })
}

/// Puts the link there in one step, so that there is never half of one.
fn put(user: &Path, non: &Path) -> io::Result<()> {
    let folder = user.join(FOLDER);
    DirBuilder::new().recursive(true).create(&folder)?;
    if look(user, non) != Link::Stale {
        // It fails if anything has come there meanwhile.
        return symlink(non, place(user));
    }
    let new = folder.join(format!(".non-{}", Uuid::new_v4()));
    symlink(non, &new)?;
    fs::rename(&new, place(user)).inspect_err(|_| {
        let _ = fs::remove_file(&new);
    })
}

fn place(user: &Path) -> PathBuf {
    user.join(FOLDER).join("non")
}

#[cfg(test)]
#[path = "link_tests.rs"]
mod link_tests;
