//! What becomes of an account that was removed. First the list and the crew change in the
//! store, in one step. Then the account's program signs out in the account's own folder,
//! because the sign-in can be in the Mac's Keychain. Last the folder goes to the Mac's Trash.
//! Nonlinear never deletes it.
//!
//! The store remembers the folder until it is in the Trash. So if all of it ends in the middle,
//! or one of the two doesn't work, the next start goes on with it.

use std::fs;
use std::io::ErrorKind;
use std::path::Path;
use std::sync::Arc;
use std::sync::mpsc::{self, RecvTimeoutError};
use std::thread;
use std::time::{Duration, Instant};

use nonlinear_core::{Ctx, LeftFolder, RemovedAccount};
use nonlinear_wire::{AccountMove, AccountRemoved, WhichAccount};

use crate::accounts::NOT_HERE;
use crate::desk::Desk;
use crate::door::App;
use crate::hooks::as_read;
use crate::programs::{Places, name_of, sign_out};
use crate::refusal::Refusal;

/// How long the Mac may take to put a folder into its Trash.
const TRASH: Duration = Duration::from_secs(30);
/// How often is looked whether the server ends meanwhile.
const PAUSE: Duration = Duration::from_millis(50);

/// Takes an account out of the list. Nothing outside of the store has happened yet.
pub(crate) fn from_the_list(
    app: &App,
    ctx: &Ctx,
    which: WhichAccount,
    moves: &[AccountMove],
) -> Result<(), Refusal> {
    // Before anything is changed: nobody could take its folder away.
    if which.id.is_some() && app.settings.places.is_none() {
        return Err(Refusal::invalid(NOT_HERE));
    }
    Ok(app.store.remove_account(ctx, which, moves)?)
}

/// Signs it out and has its folder go to the Trash, if there is one. Tried once: a repeated
/// request only hears what is left.
pub(crate) fn clear_away(app: &App, which: WhichAccount) -> AccountRemoved {
    let left = which.id.and_then(|id| Leaving::of(app)?.go(id, false));
    AccountRemoved { left }
}

/// Goes on with what is left from before this start.
pub(crate) fn once_more(app: &App) {
    // The folders belong to the Nonlinear that is used every day, and not to a backup of it.
    if app.is_only_looked_at() || !app.store.is_in_place() {
        return;
    }
    let (Some(leaving), Ok(all)) = (Leaving::of(app), app.store.removed_accounts()) else {
        return;
    };
    for one in all.iter().filter(|one| one.left.is_some()) {
        if app.asked.is_over() {
            return;
        }
        // Nobody asked just now, so nobody hears it. The owner was told the first time.
        leaving.go(one.id, true);
    }
}

/// Everything that is needed for it.
struct Leaving<'a> {
    app: &'a App,
    places: &'a Places,
    desk: &'a Arc<dyn Desk>,
}

impl<'a> Leaving<'a> {
    fn of(app: &'a App) -> Option<Leaving<'a>> {
        Some(Leaving {
            app,
            places: app.settings.places.as_ref()?,
            desk: &app.settings.window.as_ref()?.desk,
        })
    }

    /// Gives back what is left and where, in words. `at_start` is the second time.
    fn go(&self, id: i64, at_start: bool) -> Option<String> {
        // Nobody else is asked anything meanwhile. A program that is still at it could write
        // into the folder that has just gone, and make a new one.
        let _alone = self.app.asked.alone();
        let all = match self.app.store.removed_accounts() {
            Ok(all) => all,
            Err(error) => {
                return Some(format!(
                    "What is left of this account couldn't be looked up, so it wasn't signed out, \
                     and its folder is still there. Nonlinear tries it when it starts the next \
                     time. Details: {error}"
                ));
            }
        };
        let one = all.into_iter().find(|one| one.id == id)?;
        let RemovedAccount { program, left, .. } = one;
        let mut left = left?;
        let name = name_of(program);
        let Some(path) = self.places.own_folder(&left.folder) else {
            let why = "The folder of this account has a name that Nonlinear never gives, so it was \
                       left alone.";
            self.log(why);
            return Some(why.into());
        };
        let place = as_read(self.places, &path);
        if left.tried && !at_start {
            return Some(match left.signed_in {
                true => still_signed_in(name, None, &place),
                false => not_in_the_trash(None, &place),
            });
        }
        if is_gone(&path) {
            self.note(id, None);
            return left.signed_in.then(|| {
                format!(
                    "The folder of this account wasn't there any more, so {name} couldn't be \
                     signed out in it. Its sign-in may still be in the Mac's Keychain."
                )
            });
        }
        if left.signed_in {
            let signed_out = sign_out(self.places, program, &path, &self.app.asked.stop);
            if self.app.asked.is_over() {
                // The next start does it, as if nothing had been tried.
                return Some(still_signed_in(name, None, &place));
            }
            match signed_out {
                Ok(()) => {
                    left.signed_in = false;
                    self.note(id, Some(&left));
                }
                Err(why) => {
                    self.log(&format!(
                        "{name} couldn't be signed out for an account that was removed. {why}"
                    ));
                    // Its program finds the sign-in only by the place of the folder. So that
                    // stays for one more try, and after that it goes in any case.
                    if !left.tried {
                        left.tried = true;
                        self.note(id, Some(&left));
                        return Some(still_signed_in(name, Some(&why), &place));
                    }
                }
            }
        }
        match self.to_the_trash(&path) {
            Ok(()) => {
                self.note(id, None);
                None
            }
            Err(_) if self.app.asked.is_over() => Some(not_in_the_trash(None, &place)),
            Err(why) => {
                // Its words are the Mac's, and can have the path in them.
                self.log(
                    "the folder of an account that was removed couldn't go to the Mac's Trash",
                );
                left.tried = true;
                self.note(id, Some(&left));
                Some(not_in_the_trash(Some(&why), &place))
            }
        }
    }

    /// Has the Mac do it, and looks whether it did. A Mac that never answers holds nobody up.
    fn to_the_trash(&self, path: &Path) -> Result<(), String> {
        let is_a_folder = fs::symlink_metadata(path).is_ok_and(|it| it.is_dir());
        if !is_a_folder {
            return Err("There is something else in its place, such as a link.".into());
        }
        let (done, heard) = mpsc::channel();
        let (desk, folder) = (Arc::clone(self.desk), path.to_owned());
        let ask = move || {
            // Nobody may be waiting for it any more.
            let _ = done.send(desk.to_the_trash(&folder));
        };
        let failed = |error: std::io::Error| format!("The Mac couldn't be asked. Details: {error}");
        thread::Builder::new().spawn(ask).map_err(failed)?;
        let until = Instant::now() + TRASH;
        let answer = loop {
            match heard.recv_timeout(PAUSE) {
                Ok(answer) => break answer,
                Err(RecvTimeoutError::Disconnected) => {
                    break Err("Asking the Mac crashed because of a mistake in Nonlinear.".into());
                }
                Err(RecvTimeoutError::Timeout) => {}
            }
            if self.app.asked.is_over() || Instant::now() >= until {
                break Err("The Mac didn't answer in time.".into());
            }
        };
        match answer {
            Ok(()) if !is_gone(path) => {
                Err("The Mac says that it did, and it is still there.".into())
            }
            // Whatever the Mac says about it.
            Err(_) if is_gone(path) => Ok(()),
            answer => answer,
        }
    }

    fn note(&self, id: i64, left: Option<&LeftFolder>) {
        if self.app.store.note_what_is_left(id, left.cloned()).is_err() {
            // The next start finds the folder gone, or tries again.
            self.log("what is left of an account that was removed couldn't be noted");
        }
    }

    fn log(&self, line: &str) {
        self.app.settings.log.line(line);
    }
}

fn is_gone(path: &Path) -> bool {
    matches!(fs::symlink_metadata(path), Err(error) if error.kind() == ErrorKind::NotFound)
}

fn still_signed_in(name: &str, why: Option<&str>, place: &str) -> String {
    let why = why.map(|why| format!(" {why}")).unwrap_or_default();
    format!(
        "{name} couldn't be signed out.{why} So this account's folder is still there, with its old \
         conversations: {place}. Nonlinear tries once more when it starts the next time, and then \
         the folder goes to the Mac's Trash in any case."
    )
}

fn not_in_the_trash(why: Option<&str>, place: &str) -> String {
    let why = why.map(|why| format!(" {why}")).unwrap_or_default();
    format!(
        "The account is signed out, but its folder couldn't go to the Mac's Trash.{why} It is still \
         there, with this account's old conversations: {place}. Nonlinear tries again when it \
         starts the next time. You can also put it into the Trash yourself."
    )
}
