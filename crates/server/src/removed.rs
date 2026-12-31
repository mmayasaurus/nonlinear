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

use nonlinear_core::{Ctx, RemovedAccount};
use nonlinear_wire::{AccountMove, AccountRemoved, AiProgram, WhichAccount};

use crate::accounts::NOT_HERE;
use crate::desk::Desk;
use crate::door::App;
use crate::hooks::as_read;
use crate::programs::{LAST_WORDS, Places, is_own_folder, name_of, sign_out};
use crate::refusal::Refusal;

/// How long the Mac may take to put a folder into its Trash.
const TRASH: Duration = Duration::from_secs(30);
/// How often is looked whether the server ends meanwhile.
const PAUSE: Duration = Duration::from_millis(50);

/// Takes an account out of the list. Nothing outside of the store has happened yet.
pub(crate) fn from_the_list(
    app: &Arc<App>,
    ctx: &Ctx,
    which: WhichAccount,
    moves: &[AccountMove],
) -> Result<(), Refusal> {
    let remove = || app.store.remove_account(ctx, which, moves);
    if app.store.has_answered(ctx)? {
        // The account may already be gone. Let the window retry after a pause,
        // or have the store check the original request and give back its reply.
        app.store.before_pause()()?;
        return Ok(remove()?);
    }
    // Before anything is changed: nobody could take its folder away.
    if which.id.is_some()
        && which.program.folder_variable().is_some()
        && app.settings.places.is_none()
    {
        return Err(Refusal::invalid(NOT_HERE));
    }
    app.talks.without_account(app, which, remove)
}

/// Signs it out and has its folder go to the Trash, if there is one. Tried once: a repeated
/// request only hears what is left.
pub(crate) fn clear_away(app: &App, which: WhichAccount) -> AccountRemoved {
    let mut warning = None;
    let left = which
        .id
        .and_then(|_| Leaving::of(app)?.go(which, false, &mut warning));
    AccountRemoved {
        left,
        sign_out_warning: warning,
    }
}

// A copy can share the same sign-in as a link. We never read either file to find out.
pub(crate) fn sign_out_warning(which: WhichAccount) -> Option<String> {
    (which.program == AiProgram::Codex && which.id.is_some()).then(|| {
        "When Codex signs out, it asks OpenAI to end the sign-in. If this account's auth.json is \
         a link to or a copy of the one for your usual sign-in, you may have to sign in there \
         again."
            .into()
    })
}

/// Goes on with what is left from before this start.
pub(crate) fn once_more(app: &App) {
    // The folders belong to the Nonlinear that is used every day, and not to a backup of it.
    let check = app.store.before_pause();
    if app.is_practice() || app.is_only_looked_at() || !app.store.is_in_place() || check().is_err()
    {
        return;
    }
    let (Some(leaving), Ok(all)) = (Leaving::of(app), app.store.removed_accounts()) else {
        return;
    };
    for one in all.iter().filter(|one| one.left.is_some()) {
        if app.asked.is_over() || check().is_err() {
            return;
        }
        // Nobody asked just now, so nobody hears it. The owner was told the first time.
        let account = WhichAccount {
            program: one.program,
            id: Some(one.id),
        };
        leaving.go(account, true, &mut None);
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
    fn go(
        &self,
        which: WhichAccount,
        at_start: bool,
        warning: &mut Option<String>,
    ) -> Option<String> {
        let id = which.id?;
        let check = self.app.store.before_pause();
        let interrupted = || self.app.asked.is_over() || check().is_err();
        // The account is off the list. Only a check that began before that
        // can still write here. Let other accounts go while it finishes.
        // A plan check asks about the sign-in first, then about the plan.
        let quiet = self.app.asked.wait_for_sign_ins(
            id,
            2 * (self.places.patience + LAST_WORDS),
            interrupted,
        );
        // A chat or a check of the whole list could otherwise write into the
        // folder after it has gone and make a new one.
        let alone = quiet
            .then(|| self.app.asked.alone(which, interrupted))
            .flatten();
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
        let mut it = all.into_iter().find(|one| one.id == id)?;
        let left = it.left.clone()?;
        let name = name_of(it.program);
        let Some(path) = self.places.own_folder(&left.folder) else {
            let why = "The account folder has an unexpected name. Nonlinear left it unchanged.";
            self.log(why);
            return Some(why.into());
        };
        let place = as_read(self.places, &path);
        let later = || {
            format!(
                "This account is off the list, but its folder is still at {place}. \
             Nonlinear will try again the next time it starts."
            )
        };
        if interrupted() {
            return Some(later());
        }
        if alone.is_none() {
            let why = if quiet {
                "The account folders are busy."
            } else {
                "A chat is still checking the sign-in."
            };
            return Some(format!(
                "{why} This account is off the list, but its folder is still at {place}. \
                 Restart Nonlinear to try again."
            ));
        }
        // A disk that is away for a moment has taken nothing away for good.
        if !self.places.accounts.is_dir() {
            return Some(away(&place));
        }
        // A copy on another disk can have the very same folder names.
        if self.places.accounts.is_symlink() {
            return Some(something_else(&as_read(self.places, &self.places.accounts)));
        }
        if is_gone(&path) {
            it.left = None;
            self.note(&it);
            return it.signed_in.then(|| {
                format!(
                    "The folder of this account wasn't there any more, so {name} couldn't be \
                     signed out in it. Its sign-in may still be in the Mac's Keychain."
                )
            });
        }
        // Behind a link is another folder, such as that of the usual sign-in. Its program would
        // sign out there.
        if !is_own_folder(&path) {
            self.log(
                "there is something else in the place of the folder of an account that was removed",
            );
            return Some(something_else(&place));
        }
        if left.tried && !at_start {
            return Some(match it.signed_in {
                true => still_signed_in(name, None, &place),
                false => not_in_the_trash(None, &place),
            });
        }
        // Terminal can still be signing in long after the window opened it.
        // It locks the folder itself, so the next start can tell too.
        let Ok(folder) = fs::File::open(&path) else {
            return Some(away(&place));
        };
        if folder.try_lock().is_err() {
            return Some(format!(
                "Nonlinear couldn't lock the folder at {place}. Finish any sign-in in Terminal, \
                 then restart Nonlinear to try again."
            ));
        }
        if interrupted() {
            return Some(later());
        }
        if it.signed_in && it.program.facts().sign_out.is_some() {
            *warning = sign_out_warning(which);
            let signed_out = sign_out(self.places, it.program, &path, &self.app.asked.stop);
            if signed_out.is_err() && interrupted() {
                // A successful sign-out still counts, even if the folder must stay.
                return Some(still_signed_in(name, None, &place));
            }
            if self.places.accounts.is_symlink() || !is_own_folder(&path) {
                self.tried(&mut it);
                return Some(format!(
                    "The folder changed while {name} was signing out, so nothing was moved. Check \
                     the folder at {place}. Nonlinear tries again the next time it starts."
                ));
            }
            match signed_out {
                Ok(()) => {
                    it.signed_in = false;
                    self.note(&it);
                }
                Err(why) => {
                    self.log(&format!(
                        "{name} couldn't be signed out for an account that was removed. {why}"
                    ));
                    // Its program finds the sign-in only by the place of the folder. So that
                    // stays for one more try, and after that it goes in any case.
                    if !left.tried {
                        self.tried(&mut it);
                        return Some(still_signed_in(name, Some(&why), &place));
                    }
                }
            }
        }
        if interrupted() {
            return Some(later());
        }
        match self.to_the_trash(&path) {
            Ok(()) => {
                it.left = None;
                it.in_the_trash = true;
                self.note(&it);
                None
            }
            Err(_) if self.app.asked.is_over() => Some(not_in_the_trash(None, &place)),
            Err(why) => {
                // Its words are the Mac's, and can have the path in them.
                self.log(
                    "the folder of an account that was removed couldn't go to the Mac's Trash",
                );
                self.tried(&mut it);
                Some(not_in_the_trash(Some(&why), &place))
            }
        }
    }

    /// Notes that it was tried once, and didn't work.
    fn tried(&self, it: &mut RemovedAccount) {
        if let Some(left) = &mut it.left {
            left.tried = true;
        }
        self.note(it);
    }

    fn to_the_trash(&self, path: &Path) -> Result<(), String> {
        let (desk, folder) = (Arc::clone(self.desk), path.to_owned());
        let ask = move || desk.to_the_trash(&folder);
        has_gone(path, ask, TRASH, || self.app.asked.is_over())
    }

    fn note(&self, it: &RemovedAccount) {
        if self.app.store.note_what_became(it).is_err() {
            // The next start finds the folder gone, or tries again.
            self.log("what is left of an account that was removed couldn't be noted");
        }
    }

    fn log(&self, line: &str) {
        self.app.settings.log.line(line);
    }
}

/// Asks the Mac for it, and looks whether that is so. A Mac that doesn't answer within `most`
/// holds nobody up, and neither does a server that ends.
fn has_gone(
    path: &Path,
    ask: impl FnOnce() -> Result<(), String> + Send + 'static,
    most: Duration,
    is_over: impl Fn() -> bool,
) -> Result<(), String> {
    let (done, heard) = mpsc::channel();
    let ask = move || {
        // Nobody may be waiting for it any more.
        let _ = done.send(ask());
    };
    let failed = |error: std::io::Error| format!("The Mac couldn't be asked. Details: {error}");
    thread::Builder::new().spawn(ask).map_err(failed)?;
    let until = Instant::now() + most;
    let answer = loop {
        match heard.recv_timeout(PAUSE) {
            Ok(answer) => break answer,
            Err(RecvTimeoutError::Disconnected) => {
                break Err("Asking the Mac crashed because of a mistake in Nonlinear.".into());
            }
            Err(RecvTimeoutError::Timeout) => {}
        }
        if is_over() || Instant::now() >= until {
            break Err("The Mac didn't answer in time.".into());
        }
    };
    match answer {
        Ok(()) if !is_gone(path) => Err("Your Mac reported success, but the folder is still \
                                         there."
            .into()),
        // Whatever the Mac says about it.
        Err(_) if is_gone(path) => Ok(()),
        answer => answer,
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
         the folder goes to the Mac's Trash in any case. If signing out doesn't work then either, \
         the sign-in may stay in the Mac's Keychain."
    )
}

fn away(place: &str) -> String {
    format!(
        "The accounts folder isn't available right now. Its disk may not be \
         connected. So nobody was signed out, and nothing was moved. This account's folder was \
         here: {place}. Nonlinear tries again when it starts the next time."
    )
}

fn something_else(place: &str) -> String {
    format!(
        "There is something else, such as a link, where the folder of this account was: {place}. \
         So nobody was signed out, and nothing was moved. Put the folder back and restart Nonlinear."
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

#[cfg(test)]
#[path = "removed_tests.rs"]
mod removed_tests;
