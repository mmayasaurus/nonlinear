//! What the server asks of the Mac, answered. The server has looked at each thing before it
//! gets here, and a file that it hands over to be opened or shown is marked as one from
//! outside already. Only a copy that is saved is written here, so it is marked here.

use std::fs::{File, Permissions};
use std::io::{self, Write};
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use nonlinear_core::{GoingBack, folder_for_terminal};
use nonlinear_server::{AskFor, Desk, MacNotice, NotTyped, Opened, Secret, Told};
use nonlinear_wire::{
    AiProgram, MacShows, NO_PROFILES, NonLink, Quick, QuickReply, SignInTo, before_the_folder,
    for_a_shell, is_readable_line,
};

use crate::link;
use crate::notices::Notices;
use crate::outside::Outside;
use crate::quit::{A_COPY, Answer, Question};
use crate::saved;

/// Our own windows and icons.
pub trait Front: Send + Sync {
    /// `address` is one of our own page, from the first `/` on.
    fn new_window(&self, address: &str) -> Result<(), String>;
    fn quick(&self, what: Quick) -> Result<QuickReply, String>;
    /// So many things wait for the owner.
    fn waiting(&self, waiting: u32);
    /// The owner is asked first, if there is a reason.
    fn quit(&self);
    /// Shows a question in a dialog of the Mac and waits for the answer. Not from the main
    /// thread. Nothing, if it can't be asked.
    fn asks(&self, question: Question) -> Option<Answer>;
    /// Opens a window on a copy of a backup, which another server of this app shows. When
    /// that window is gone, `closed` in there is called.
    fn look_inside(&self, copy: Opened) -> Result<(), String>;
    /// Closes the window on the copy at this port.
    fn close_copy(&self, port: u16);
    fn before_closing_practice(&self, port: u16) -> Result<(), String>;
    /// Asks the pages while they can still save.
    fn before_going_back(&self) -> Result<Vec<String>, String>;
    /// Stops the server, puts the copy of a backup that is ready in the place of the data
    /// folder, and starts again. Only begins that, and comes back at once.
    fn go_back(&self, ready: GoingBack, silent: Vec<String>) -> Result<(), String>;
}

pub struct Mac {
    pub outside: Arc<dyn Outside>,
    pub front: Arc<dyn Front>,
    pub notices: Arc<Notices>,
    /// This is what the owner uses every day, and not a copy for tests.
    pub everyday: bool,
    /// The data folder.
    pub data: PathBuf,
}

impl Mac {
    fn open_with(
        &self,
        folder: &nonlinear_core::code::Fenced,
        item: Option<(&str, &File)>,
    ) -> Result<(), String> {
        let what = if item.is_some() {
            "file"
        } else {
            "work folder"
        };
        let Some(app) = self
            .outside
            .choose_file(&format!("Choose an app to open the {what}"))
        else {
            return Ok(());
        };
        let path = folder.path();
        let invalid = if item.is_some() {
            "Choose an app from Applications, outside the folder."
        } else {
            "Choose an app from Applications, outside the work folder."
        };
        if !app.is_absolute() || app.starts_with(path) {
            return Err(invalid.into());
        }
        // Confirm and open the same bundle even if a link changes after the question.
        let app = app
            .canonicalize()
            .map_err(|_| "Can’t find this app. Choose it again.")?;
        let Some(program) = app.to_str().filter(|s| is_readable_line(s)) else {
            return Err("Choose an app with a readable name.".into());
        };
        if !app.is_dir() || app.extension().is_none_or(|ext| ext != "app") || app.starts_with(path)
        {
            return Err(invalid.into());
        }
        let shown = item.map_or_else(|| path.to_owned(), |(relative, _)| path.join(relative));
        let Some(name) = shown.to_str().filter(|s| is_readable_line(s)) else {
            return Err(if item.is_some() {
                "Check the folder name and try again."
            } else {
                "Check the name of the work folder and try again."
            }
            .into());
        };
        if !self.yes(
            &format!("Open this {what} in {program}?\n\n{name}"),
            if item.is_some() {
                "Open file"
            } else {
                "Open folder"
            },
        ) {
            return Ok(());
        }
        folder
            .check()
            .map_err(|_| "The folder changed. Choose it again.")?;
        if app.canonicalize().ok().as_ref() != Some(&app) {
            return Err("The app changed. Choose it again.".into());
        }
        if let Some((relative, file)) = item {
            let same = folder
                .file_for_app(relative)
                .and_then(|f| f.metadata())
                .ok();
            use std::os::unix::fs::MetadataExt;
            if !same
                .zip(file.metadata().ok())
                .is_some_and(|(a, b)| (a.dev(), a.ino()) == (b.dev(), b.ino()))
            {
                return Err("The file changed. Open it again.".into());
            }
            return self
                .outside
                .docs_item(file, folder, relative, Some(program));
        }
        self.outside.open_in(path, program)
    }

    /// Whether a place is in Nonlinear's own folder, whatever way it is written.
    fn is_its_own(&self, place: &Path) -> bool {
        let Ok(data) = self.data.canonicalize() else {
            return false;
        };
        let folder = place.parent().and_then(|folder| folder.canonicalize().ok());
        folder.is_some_and(|folder| {
            folder.starts_with(&data)
                || folder.starts_with(nonlinear_wire::practice_folder(&data))
                || folder.starts_with(nonlinear_wire::practice_unfinished(&data))
        })
    }

    fn pane(
        &self,
        pane: &nonlinear_server::WorkPane,
        write: Option<String>,
    ) -> Result<Option<nonlinear_server::WorkAnswer>, &'static str> {
        if !self.has_work_pane() {
            return Err("Project access is off. Open this chat in the trial app.");
        }
        let (send, receive) = std::sync::mpsc::channel();
        let pane = pane.clone();
        crate::mac::later(move || {
            let _ = send.send(crate::mac::work_pane(&pane, write.as_deref()));
        });
        receive
            .recv()
            .map_err(|_| "The question couldn’t open. Try again.")?
    }

    fn sign_in_with(&self, name: &str, words: &str) -> io::Result<PathBuf> {
        let folder = folder_for_terminal(&self.data).map_err(io::Error::other)?;
        let path = folder.join(format!("Sign in to {name}.command"));
        let mut file = File::create_new(&path)?;
        file.write_all(words.as_bytes())?;
        file.set_permissions(Permissions::from_mode(0o700))?;
        Ok(path)
    }
}

/// The name that the owner knows a program by, and what its own sign-in is started with. These
/// are all there are. Nothing that anybody says ever gets in here.
fn sign_in(to: SignInTo) -> Result<(&'static str, String), String> {
    let SignInTo::Ai { program, .. } = to else {
        return Ok(("GitHub", include_str!("sign_in/github.sh").into()));
    };
    let facts = program.facts();
    let Some(login) = facts.sign_in else {
        return Err("This program doesn't have a sign-in command.".into());
    };
    let (name, command, args) = (facts.name, facts.command, login.join(" "));
    Ok((
        name,
        format!(
            r#"#!/bin/bash
# Opened by Nonlinear in Terminal. It starts {name}'s own sign-in, and Nonlinear sees none of it.
if ! command -v {command} >/dev/null; then
  echo "The command {command} isn't on this Mac, or Terminal doesn't find it. Install {name} first."
  exit 1
fi
exec {command} {args}
"#
        ),
    ))
}

/// The same program for an account that has a folder of its own. The path goes in as one word
/// for a shell. Nobody but Nonlinear has named that folder, but the home folder is above it.
fn in_its_folder(to: SignInTo, words: &str, folder: &Path) -> Result<String, String> {
    const NOT_OPENED: &str = "So nothing was opened.";
    let (variable, before) = match to {
        SignInTo::Ai { program, .. } => (program.folder_variable(), before_the_folder(program)),
        SignInTo::GitHub => (None, &[][..]),
    };
    let variable =
        variable.ok_or_else(|| format!("This program has only one sign-in. {NOT_OPENED}"))?;
    let folder = folder.to_str().filter(|folder| is_readable_line(folder));
    let folder = folder.ok_or_else(|| {
        format!("The account folder’s path can’t be used in a command. {NOT_OPENED}")
    })?;
    let (first, rest) = words.split_once('\n').unwrap_or((words, ""));
    let folder = for_a_shell(folder);
    let unset = before.join(" ");
    // Terminal starts later and can outlive the app. Hold the same lock as
    // removal for the whole login. Never create or unlink the folder.
    let login = for_a_shell(&format!(
        "test -d \"${variable}\" && test ! -L \"${variable}\" || exit 1\n{rest}"
    ));
    Ok(format!(
        r#"{first}
export {variable}={folder}
unset {unset}
/usr/bin/lockf -kns -t 0 "${variable}" /bin/bash -c {login} && exit 0
echo "Sign-in didn't finish. Check the account in Nonlinear and try again."
exit 1
"#
    ))
}

impl Desk for Mac {
    // Stage 12b stays out of the everyday app until the real-program trial,
    // independent review and file recovery checks.
    fn has_work_pane(&self) -> bool {
        #[cfg(feature = "trial")]
        return crate::trial::tries_chat() && !self.everyday;
        #[cfg(not(feature = "trial"))]
        false
    }

    fn show_pane(
        &self,
        pane: &nonlinear_server::WorkPane,
    ) -> Result<Option<nonlinear_server::WorkAnswer>, &'static str> {
        self.pane(pane, None)
    }

    fn write_command(
        &self,
        pane: &nonlinear_server::WorkPane,
        now: &str,
    ) -> Result<Option<nonlinear_server::WorkAnswer>, &'static str> {
        self.pane(pane, Some(now.to_owned()))
    }

    fn ask_secret(&self, for_what: &AskFor) -> Result<Secret, NotTyped> {
        let (send, receive) = std::sync::mpsc::channel();
        let words = for_what.clone();
        crate::mac::later(move || {
            let _ = send.send(crate::mac::ask_secret(&words));
        });
        receive.recv().unwrap_or_else(|_| {
            Err(NotTyped::NotShown(
                "The window couldn't open. Try again.".into(),
            ))
        })
    }

    fn pick_folder(&self, why: &str) -> Option<PathBuf> {
        self.outside.choose_folder(why)
    }

    fn pick_file(&self, why: &str) -> Option<PathBuf> {
        self.outside.choose_file(why)
    }

    fn yes(&self, words: &str, button: &'static str) -> bool {
        self.confirm(words, "Cancel", button)
    }

    fn confirm(&self, words: &str, keep: &str, button: &'static str) -> bool {
        let answer = self.front.asks(Question {
            title: "Do you want this?".into(),
            text: if self.everyday {
                words.into()
            } else {
                format!("{A_COPY}\n\n{words}")
            },
            // Return says no. A yes has to be meant.
            first: keep.into(),
            second: Some(button),
        });
        answer == Some(Answer::Second)
    }

    fn save_as(&self, name: &str, from: &Path) -> Result<Option<PathBuf>, String> {
        let Some(to) = self.outside.choose_place(name) else {
            return Ok(None);
        };
        if self.is_its_own(&to) {
            return Err(
                "Saving in Nonlinear’s data folder could overwrite your issues. Nothing was saved. \
                 Choose another folder."
                    .into(),
            );
        }
        saved::copy(from, &to).map_err(|error| {
            format!(
                "The copy couldn't be saved. Check that there is room on the disk and that you're \
                 allowed to save there, then try again. Details: {error}"
            )
        })?;
        Ok(Some(to))
    }

    fn cut_out(&self, picture: &Path) -> Result<Vec<u8>, String> {
        crate::cut_out::cut_out(picture)
    }

    fn open_link(&self, url: &str) -> Result<(), String> {
        self.outside.open_link(url).map_err(|error| {
            format!("Your browser couldn't be opened. Try again. Details: {error}")
        })
    }

    fn open_tool(&self, folder: &nonlinear_core::code::Fenced) -> Result<(), String> {
        self.open_with(folder, None)
    }

    fn show_docs_item(
        &self,
        root: &nonlinear_core::code::Fenced,
        path: &str,
        file: &File,
        open_in: bool,
    ) -> Result<(), String> {
        if open_in {
            self.open_with(root, Some((path, file)))
        } else {
            self.outside.docs_item(file, root, path, None)
        }
    }

    fn open_file(&self, path: &Path) -> Result<(), String> {
        self.outside.open_file(path).map_err(|error| {
            format!(
                "The Mac couldn't open that file. Choose \"Show in Finder\" and open it from \
                 there. Details: {error}"
            )
        })
    }

    fn show_in_finder(&self, path: &Path) -> Result<(), String> {
        self.outside.show_in_finder(path).map_err(|error| {
            format!("The Finder couldn't show that file. Try again. Details: {error}")
        })
    }

    fn to_the_trash(&self, folder: &Path) -> Result<(), String> {
        // The server says the rest, and where the folder still is.
        self.outside.to_the_trash(folder)
    }

    fn tell(&self, notice: &MacNotice) -> Result<Told, String> {
        self.notices.tell(notice).map_err(|error| {
            format!(
                "Your Mac couldn’t show the notification. Open Nonlinear to read it. Details: \
                     {error}"
            )
        })
    }

    fn when_shown_together(&self, shown: tokio::sync::mpsc::UnboundedSender<Vec<i64>>) {
        self.notices.when_shown_together(shown);
    }

    fn notices_there(&self) -> Vec<i64> {
        self.notices.there()
    }

    fn notices_over(&self, lines: &[i64]) {
        self.notices.over(lines);
    }

    fn mac_shows(&self) -> Result<MacShows, String> {
        self.notices.look().map_err(|error| {
            format!("Your Mac couldn’t check notification settings. Try again. Details: {error}")
        })
    }

    fn ask_for_notices(&self) -> Result<MacShows, String> {
        self.notices.ask().map_err(|error| {
            format!(
                "Your Mac couldn’t request permission. In System Settings, choose Notifications \
                 and turn them on for Nonlinear. Details: {error}"
            )
        })
    }

    fn open_notice_settings(&self) -> Result<(), String> {
        self.notices.open_settings().map_err(|error| {
            format!(
                "System Settings couldn't be opened. Open them yourself, choose Notifications, \
                 and then Nonlinear. Details: {error}"
            )
        })
    }

    fn badge(&self, waiting: u32) {
        self.front.waiting(waiting);
    }

    fn new_window(&self, address: &str) -> Result<(), String> {
        self.front.new_window(address)
    }

    fn quick(&self, what: Quick) -> Result<QuickReply, String> {
        self.front.quick(what)
    }

    fn sign_in(&self, to: SignInTo, folder: Option<&Path>) -> Result<(), String> {
        let (name, mut words) = sign_in(to)?;
        // Keep Terminal's choices first, then the same fallbacks as Places::found.
        let local = nonlinear_wire::LOCAL_BIN;
        let more = nonlinear_wire::OTHER_BINS.join(":");
        let path = format!("\nexport PATH=\"${{PATH:-/usr/bin:/bin}}:$HOME/{local}:{more}\"\n");
        words = words.replacen('\n', &path, 1);
        if let SignInTo::Ai { program, .. } = to {
            let paid = nonlinear_wire::paid().collect::<Vec<_>>().join(" ");
            let mut setup = format!("\nunset {paid}\n");
            // Terminal starts a fresh shell. These names depend on the models the owner configured.
            for prefix in program.facts().strip_prefixes {
                setup.push_str(&format!("unset \"${{!{prefix}@}}\"\n"));
            }
            // Signing in and asking about the sign-in must see the same profiles.
            if program == AiProgram::Claude {
                setup.push_str(&format!("export ANTHROPIC_CONFIG_DIR={NO_PROFILES}\n"));
            }
            words = words.replacen('\n', &setup, 1);
        }
        let words = match folder {
            Some(folder) => in_its_folder(to, &words, folder)?,
            None => words,
        };
        let program = self.sign_in_with(name, &words).map_err(|_| {
            "The sign-in didn’t start because Nonlinear couldn’t write to its data folder. Make \
             sure its disk is connected and has free space, then try again."
        })?;
        self.outside
            .run_in_terminal(&program)
            .map_err(|error| format!("Terminal couldn't be opened. Try again. Details: {error}"))
    }

    fn non_link(&self, make: bool) -> Result<NonLink, String> {
        if !self.everyday {
            return Err("Only the app you use every day can check or create the link.".into());
        }
        let (Some(user), Some(non)) = (std::env::home_dir(), link::program()) else {
            return Err(
                "Nonlinear couldn't find your home folder or its command. Quit and open it again."
                    .into(),
            );
        };
        let now = link::status(&user, &non);
        if !make || now.linked || now.problem.is_some() {
            return Ok(now);
        }
        // The page has said where the link goes, next to what the owner pressed.
        link::make(&user, &non)?;
        Ok(link::status(&user, &non))
    }

    fn at_login(&self, on: Option<bool>) -> Result<bool, String> {
        if !self.everyday {
            return match on {
                None | Some(false) => Ok(false),
                Some(true) => Err(
                    "This is a test copy. Only the app you use every day can open at login. \
                     Nothing changed."
                        .into(),
                ),
            };
        }
        self.outside.at_login(on)
    }

    fn quit(&self) {
        self.front.quit();
    }

    fn look_inside(&self, copy: Opened) -> Result<(), String> {
        self.front.look_inside(copy)
    }

    fn before_closing_practice(&self, port: u16) -> Result<(), String> {
        self.front.before_closing_practice(port)
    }

    fn close_copy(&self, port: u16) {
        self.front.close_copy(port);
    }

    fn before_going_back(&self) -> Result<Vec<String>, String> {
        self.front.before_going_back()
    }

    fn go_back(&self, ready: GoingBack, silent: Vec<String>) -> Result<(), String> {
        self.front.go_back(ready, silent)
    }
}

#[cfg(test)]
#[path = "desk_tests.rs"]
mod desk_tests;
