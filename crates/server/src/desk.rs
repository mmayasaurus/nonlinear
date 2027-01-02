//! What only the Mac can do, such as showing a dialog. The app fills this in. The page
//! never gets there by itself: it asks the server, which looks at what it asks for first.

use std::collections::BTreeSet;
use std::fmt;
use std::fs::{self, File};
use std::io::{self, ErrorKind};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

use axum::http::StatusCode;
use nonlinear_core::GoingBack;
use nonlinear_wire::{InboxKind, MacShows, Ms, NonLink, Quick, QuickReply, SignInTo, WorthNotice};
use serde::{Deserialize, Serialize};
use tokio::time::sleep;

use crate::Secret;
use crate::downloaded::mark_as_downloaded;
use crate::refusal::Refusal;

/// The server supplies the words. A page cannot choose what the owner is asked for.
#[derive(Clone)]
pub struct AskFor {
    pub title: String,
    pub why: String,
    pub below: String,
    pub button: &'static str,
}

pub enum NotTyped {
    Cancelled,
    NotShown(String),
    Empty,
    Broken,
}

/// The Mac, as far as Nonlinear uses it.
///
/// Each of these is called from a thread of its own and may take as long as it needs, also
/// for ever. An error is a sentence for the owner: what happened, and what to do next.
/// Nothing in here may be given to a shell.
pub trait Desk: Send + Sync {
    /// Only an app with a trusted, independently drawn pane can offer project work.
    fn has_work_pane(&self) -> bool {
        false
    }

    fn show_pane(
        &self,
        _pane: &crate::WorkPane,
    ) -> Result<Option<crate::WorkAnswer>, &'static str> {
        Err("Open this chat in the Mac app and try again.")
    }

    /// The same pane with a field that has `now` in it. What stands there when the owner answers
    /// is the `reason` of the answer. Only the person at the Mac can write in it.
    fn write_command(
        &self,
        _pane: &crate::WorkPane,
        _now: &str,
    ) -> Result<Option<crate::WorkAnswer>, &'static str> {
        Err("Open this folder in the Mac app and try again.")
    }

    /// Only the Mac's password field sees what the owner types.
    fn ask_secret(&self, for_what: &AskFor) -> Result<Secret, NotTyped>;

    /// Lets the owner choose a folder, under this one line. None if they didn't.
    fn pick_folder(&self, why: &str) -> Option<PathBuf>;

    /// The same for a file.
    fn pick_file(&self, why: &str) -> Option<PathBuf>;

    /// Asks the owner in a small window of the Mac itself, which no script in our page can
    /// press. `words` say all that will be, and `button` is the one that says yes. Only that
    /// one is a yes.
    fn yes(&self, words: &str, button: &'static str) -> bool;

    /// A change of limits can name the amount that a cancellation keeps.
    fn confirm(&self, words: &str, _keep: &str, button: &'static str) -> bool {
        self.yes(words, button)
    }

    /// Lets the owner choose where a copy of the file `from` goes, and puts it there. It
    /// begins with this name. Gives back where it is, or None if they didn't save it.
    ///
    /// Only what is in the file may be copied, and none of its permissions. Somebody else
    /// may have made it, so the copy has to be marked with `mark_as_downloaded`. If that
    /// fails, the copy has to go again, and it wasn't saved.
    fn save_as(&self, name: &str, from: &Path) -> Result<Option<PathBuf>, String>;

    /// Cuts out what stands in front in a picture, and gives it back as a PNG of the same size.
    /// Nothing leaves this Mac. A browser has no way to do that.
    fn cut_out(&self, _picture: &Path) -> Result<Vec<u8>, String> {
        Err("Removing a background works only in the Nonlinear app for Mac.".into())
    }

    /// The open item is held until the Mac has taken it.
    fn show_docs_item(
        &self,
        _root: &nonlinear_core::code::Fenced,
        _path: &str,
        _file: &File,
        _open_in: bool,
    ) -> Result<(), String> {
        Err("Open this item in Finder on your Mac.".into())
    }

    /// A folder the owner can hand to an app they choose on the Mac.
    fn open_tool(&self, _folder: &nonlinear_core::code::Fenced) -> Result<(), String> {
        Err("Open the folder in your editor on the Mac.".into())
    }

    /// Opens an address in the owner's browser. It begins with `http://` or `https://`.
    fn open_link(&self, url: &str) -> Result<(), String>;

    /// Opens a file in the program that the Mac chooses. It is a copy that can't be
    /// changed, and surely a picture, a PDF, plain text, a sound or a video. It is marked as
    /// downloaded already.
    fn open_file(&self, path: &Path) -> Result<(), String>;

    /// Shows a file in the Finder, and doesn't open it. It is a copy, and it can be of any
    /// kind. It is marked as downloaded already, so the Mac asks before it runs something.
    fn show_in_finder(&self, path: &Path) -> Result<(), String>;

    /// Puts a folder into the Mac's Trash, by the Mac's own call for that. It is one of
    /// Nonlinear's own, of an account that was removed. If that can't be done, the folder stays
    /// where it is: it is never deleted.
    fn to_the_trash(&self, folder: &Path) -> Result<(), String>;

    /// Tells the owner that something happened: with a notice on the Mac, or in the page if
    /// one of our windows is in front. Says what became of it. Call it once for each thing.
    ///
    /// This and the two below ask the Mac and the page, and can take many seconds. Call them on
    /// a thread of its own, and never while the store is held.
    fn tell(&self, notice: &MacNotice) -> Result<Told, String>;

    /// A desk that holds lines for one notice sends their numbers once it has shown them.
    fn when_shown_together(&self, _shown: tokio::sync::mpsc::UnboundedSender<Vec<i64>>) {}

    /// The lines that a notice on the Mac still stands for, or will after a while. They can be
    /// from before the last start.
    fn notices_there(&self) -> Vec<i64>;

    /// Takes the notices of these lines away from the Mac, because the owner has seen them in
    /// the window, or they don't matter any more. One notice can stand for several lines, and
    /// goes only with all of them. So name every line of `notices_there` that is over, and not
    /// just the newest.
    fn notices_over(&self, lines: &[i64]);

    /// Whether the Mac shows notices of ours. It asks nobody.
    fn mac_shows(&self) -> Result<MacShows, String>;

    /// Has the Mac ask the owner, if it hasn't yet. Comes back when they have answered.
    fn ask_for_notices(&self) -> Result<MacShows, String>;

    /// Opens the Mac's own settings, at the page of this app.
    fn open_notice_settings(&self) -> Result<(), String>;

    /// Puts the number of things that wait for the owner on the app's icon. 0 is none.
    fn badge(&self, waiting: u32);

    /// Opens another window of our own page. `address` begins with one `/`, and belongs
    /// right behind `http://127.0.0.1:<port>`.
    fn new_window(&self, address: &str) -> Result<(), String>;

    fn quick(&self, _what: Quick) -> Result<QuickReply, String> {
        Err("Open Quick Add from the Nonlinear app.".into())
    }

    /// Opens Terminal with one of the fixed commands that sign in. `folder` is the account's
    /// own, if it has one, and its name is one that Nonlinear has made up. No word of a call
    /// ever gets here.
    fn sign_in(&self, to: SignInTo, folder: Option<&Path>) -> Result<(), String>;

    /// Sets whether the app starts when the owner logs in, or only looks. Gives back how it
    /// is now.
    fn at_login(&self, on: Option<bool>) -> Result<bool, String>;

    /// Checks the link to this app's command. Only `make` may offer to put it there.
    fn non_link(&self, make: bool) -> Result<NonLink, String>;

    /// Ends the app.
    fn quit(&self);

    /// Opens a window on a backup or practice copy, which another server of this program shows at
    /// `http://127.0.0.1:<port>/`. The page there gets the key, and nobody else. When that
    /// window is gone, however it went, `closed` has to be called once: the copy's server and
    /// its folder only go then.
    fn look_inside(&self, copy: Opened) -> Result<(), String>;

    /// Closes the window on the copy that is shown at this port, if there is one. `closed`
    /// is called as for any other way that the window goes.
    fn close_copy(&self, port: u16);

    /// A replacement or the Trash must wait until the writable page has saved its drafts.
    fn before_closing_practice(&self, _port: u16) -> Result<(), String> {
        Ok(())
    }
    /// Asks the pages to save while they still can. Gives back the labels of any that
    /// stayed silent on a second try, for the last check before the server stops.
    fn before_going_back(&self) -> Result<Vec<String>, String>;
    /// Goes back to a backup, for which everything is ready: stops this server, waits until
    /// its store is closed, calls `nonlinear_core::go_back` with the data folder, and starts
    /// a server again, whatever came of that. This only begins it and comes back at once,
    /// because the server that asks is the one that stops.
    ///
    /// If it can't even begin, it gives up what was prepared with `GoingBack::give_up`, and
    /// says why. Nothing was changed then.
    fn go_back(&self, ready: GoingBack, silent: Vec<String>) -> Result<(), String>;
}

/// A backup or practice copy that a window is wanted for.
#[derive(Clone)]
pub struct Opened {
    pub practice: bool,
    pub port: u16,
    /// The key of that window. It goes into its page and nowhere else.
    pub key: String,
    /// When the backup or practice copy was made.
    pub of: Ms,
    /// To be called when the window is gone.
    pub closed: Arc<dyn Fn() + Send + Sync>,
}

impl fmt::Debug for Opened {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.debug_struct("Opened")
            .field("port", &self.port)
            .field("of", &self.of)
            .finish_non_exhaustive()
    }
}

/// Something that is worth a notice on the Mac. The app makes the words of it, and sees to it
/// that they can stand on a locked screen: nothing but these ever gets there.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MacNotice {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub account: Option<String>,
    pub ask: Option<i64>,
    /// The number of its line in the Inbox. No two notices have the same.
    pub line: i64,
    pub at: Ms,
    pub kind: InboxKind,
    /// The name of the agent who did it, if that is known.
    pub by: Option<String>,
    /// The issue, such as `ABC-12`.
    pub issue: Option<String>,
    /// The issue's title. Anybody may have written it.
    pub title: Option<String>,
    /// An agent corrected a project update that is out.
    #[serde(default)]
    pub corrected: bool,
}

impl From<WorthNotice> for MacNotice {
    fn from(worth: WorthNotice) -> MacNotice {
        // Whoever wrote the title: the app takes out what could mislead, for every one.
        let WorthNotice {
            chosen: _,
            account,
            ask,
            line,
            at,
            kind,
            by,
            issue,
            title,
            outside: _,
            corrected,
        } = worth;
        MacNotice {
            account,
            ask,
            line,
            at,
            kind,
            by,
            issue,
            title,
            corrected,
        }
    }
}

/// What became of a notice.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Told {
    /// The Mac has it. While a Focus is on, it only stands in Notification Center.
    Shown,
    /// Another one came just before. One notice stands for both after 30 seconds, or after some
    /// minutes if many came and nobody looked.
    WithOthers,
    /// A window of ours is in front and somebody uses the Mac, so the page says it.
    InThePage,
    /// The Mac hasn't asked the owner yet. Nobody was told, and the page offers it when a
    /// window of ours is in front again.
    Unasked,
    /// The owner has turned notices off. Nobody was told.
    Off,
    /// This copy can't have any. Nobody was told.
    Unable,
}

/// How long whoever only looks waits for the ones before.
const A_WHILE: Duration = Duration::from_secs(3);
/// How often they look whether it is their turn.
const AGAIN: Duration = Duration::from_millis(10);

/// What the Mac is busy with. While it waits for the owner with one thing, a second one of
/// that kind doesn't wait behind it: nobody would see why nothing happens.
#[derive(Clone, Default)]
pub(crate) struct Busy(Arc<Mutex<BTreeSet<&'static str>>>);

/// The Mac is busy with one thing of this kind for as long as this is there.
pub(crate) struct AtIt {
    busy: Busy,
    kind: &'static str,
}

impl Busy {
    /// Begins one thing of a kind, unless the last one isn't over.
    pub(crate) fn with(&self, kind: &'static str) -> Result<AtIt, Refusal> {
        self.begin(kind).ok_or_else(|| {
            busy("Your Mac is still handling the previous request. Try again in a moment.")
        })
    }

    /// The same for a kind that shows a dialog, which the owner may have lost sight of.
    pub(crate) fn with_dialog(&self, kind: &'static str) -> Result<AtIt, Refusal> {
        self.begin(kind).ok_or_else(|| {
            busy(
                "Your Mac is still handling the previous request. Check for a Nonlinear dialog and \
                 respond if needed, then try again.",
            )
        })
    }

    /// The same for a kind that only looks. It waits until the ones before are over, but not
    /// for long: a Mac that hangs would have more and more of them wait.
    pub(crate) async fn soon_with(&self, kind: &'static str) -> Result<AtIt, Refusal> {
        let since = Instant::now();
        loop {
            match self.with(kind) {
                Err(_) if since.elapsed() < A_WHILE => sleep(AGAIN).await,
                begun => return begun,
            }
        }
    }

    fn begin(&self, kind: &'static str) -> Option<AtIt> {
        self.all().insert(kind).then(|| AtIt {
            busy: self.clone(),
            kind,
        })
    }

    fn all(&self) -> MutexGuard<'_, BTreeSet<&'static str>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

fn busy(why: &str) -> Refusal {
    Refusal::new(StatusCode::TOO_MANY_REQUESTS, why)
}

impl Drop for AtIt {
    fn drop(&mut self) {
        self.busy.all().remove(self.kind);
    }
}

// ---- For tests ----

/// Stands in for the Mac in tests. It does nothing but write down what it was asked, and
/// gives the answers that were prepared.
#[derive(Default)]
pub struct StandIn {
    asked: Mutex<Vec<AskedOfMac>>,
    work: Option<Box<WorkAnswerer>>,
    /// What the server tells by itself, whatever a page does.
    told: Mutex<Vec<AskedOfMac>>,
    answers: Mutex<Answers>,
    typed: Mutex<Option<Secret>>,
    hear: Option<Box<Hear>>,
    /// The copies of backups that it was asked to open a window for, and whose window is
    /// still there.
    copies: Mutex<Vec<Opened>>,
    /// The lines whose notice stands there.
    standing: Mutex<BTreeSet<i64>>,
    /// What was ready the last time it was asked to go back to a backup.
    ready: Mutex<Option<GoingBack>>,
}

type Hear = dyn Fn(&AskedOfMac) + Send + Sync;

/// What the stand-in answers.
#[derive(Debug, Clone)]
pub struct Answers {
    /// The folder that is chosen, and in which copies are saved. None is a dialog that was
    /// closed again.
    pub folder: Option<PathBuf>,
    /// The file that is chosen.
    pub file: Option<PathBuf>,
    /// What the owner answers in the Mac's own window.
    pub yes: bool,
    /// Whether the app starts when the owner logs in.
    pub at_login: bool,
    pub non_linked: bool,
    /// The folder that stands for the Mac's Trash. Without one there is no Trash.
    pub trash: Option<PathBuf>,
    /// What the Mac says about notices.
    pub mac_shows: MacShows,
    /// Keep the notice for later, as the app does when several come together.
    pub with_others: bool,
    /// What went wrong, for everything that can go wrong.
    pub fails: Option<String>,
}

impl Default for Answers {
    fn default() -> Answers {
        Answers {
            folder: None,
            file: None,
            yes: false,
            at_login: false,
            non_linked: false,
            trash: None,
            mac_shows: MacShows::Unasked,
            with_others: false,
            fails: None,
        }
    }
}

/// What the stand-in was asked.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum AskedOfMac {
    AskSecret,
    PickFolder {
        why: String,
    },
    PickFile {
        why: String,
    },
    Yes {
        words: String,
        button: String,
    },
    SaveAs {
        name: String,
        from: PathBuf,
    },
    OpenTool {
        folder: PathBuf,
    },
    OpenLink {
        url: String,
    },
    OpenFile {
        path: PathBuf,
    },
    ShowInFinder {
        path: PathBuf,
    },
    ToTheTrash {
        folder: PathBuf,
    },
    Tell(MacNotice),
    NoticesOver {
        lines: Vec<i64>,
    },
    MacShows,
    AskForNotices,
    OpenNoticeSettings,
    Badge {
        waiting: u32,
    },
    Quick(Quick),
    NewWindow {
        address: String,
    },
    SignIn {
        to: SignInTo,
        /// The account's own folder.
        #[serde(skip_serializing_if = "Option::is_none")]
        folder: Option<PathBuf>,
    },
    NonLink {
        make: bool,
    },
    AtLogin {
        on: Option<bool>,
    },
    Quit,
    /// Without the key.
    LookInside {
        port: u16,
        of: Ms,
    },
    BeforeClosingPractice {
        port: u16,
    },
    CloseCopy {
        port: u16,
    },
    BeforeGoingBack,
    /// To the backup from this time. The folder with everything from before gets this name.
    GoBack {
        to: Ms,
        kept_as: String,
    },
}

type WorkAnswerer = dyn Fn(&crate::WorkPane) -> Option<crate::WorkAnswer> + Send + Sync;

impl StandIn {
    /// Stand-in for the native pane. Never set by the test window over the wire.
    pub fn with_work_pane(
        answer: impl Fn(&crate::WorkPane) -> Option<crate::WorkAnswer> + Send + Sync + 'static,
    ) -> Self {
        Self {
            work: Some(Box::new(answer)),
            ..Self::default()
        }
    }

    /// One that also hands on each thing as soon as it is asked.
    pub fn heard_by(hear: impl Fn(&AskedOfMac) + Send + Sync + 'static) -> StandIn {
        StandIn {
            hear: Some(Box::new(hear)),
            ..StandIn::default()
        }
    }

    /// For just the next question. Never put it among the answers that can be printed.
    pub fn type_secret(&self, secret: Secret) {
        *self.typed.lock().unwrap_or_else(PoisonError::into_inner) = Some(secret);
    }

    pub fn prepare(&self, answers: Answers) {
        *self.answers.lock().unwrap_or_else(PoisonError::into_inner) = answers;
    }

    /// Everything that it was asked until now, in that order, but what is in `told`.
    pub fn asked(&self) -> Vec<AskedOfMac> {
        let asked = self.asked.lock().unwrap_or_else(PoisonError::into_inner);
        asked.clone()
    }

    /// The notices, those that are over, and the number on the icon, in that order. The server
    /// says those by itself.
    pub fn told(&self) -> Vec<AskedOfMac> {
        let told = self.told.lock().unwrap_or_else(PoisonError::into_inner);
        told.clone()
    }

    /// The copies of backups that have a window, in the order in which they were opened.
    pub fn windows_of_copies(&self) -> Vec<Opened> {
        self.copies().clone()
    }

    /// As when the owner closes the window on the copy at this port.
    pub fn close_window_of(&self, port: u16) {
        let mut copies = self.copies();
        let gone: Vec<Opened> = copies.extract_if(.., |copy| copy.port == port).collect();
        drop(copies);
        for copy in gone {
            (copy.closed)();
        }
    }

    /// What was ready when it was last asked to go back to a backup, for a test that does
    /// what the app does then: stop the server, and call `nonlinear_core::go_back`.
    pub fn ready_to_go_back(&self) -> Option<GoingBack> {
        let mut kept = self.ready.lock().unwrap_or_else(PoisonError::into_inner);
        kept.take()
    }

    fn standing(&self) -> MutexGuard<'_, BTreeSet<i64>> {
        self.standing.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn copies(&self) -> MutexGuard<'_, Vec<Opened>> {
        self.copies.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn note(&self, asked: AskedOfMac) -> Answers {
        if let Some(hear) = &self.hear {
            hear(&asked);
        }
        let is_told = matches!(
            asked,
            AskedOfMac::Tell(_) | AskedOfMac::NoticesOver { .. } | AskedOfMac::Badge { .. }
        );
        let all = if is_told { &self.told } else { &self.asked };
        let mut all = all.lock().unwrap_or_else(PoisonError::into_inner);
        all.push(asked);
        drop(all);
        let answers = self.answers.lock().unwrap_or_else(PoisonError::into_inner);
        answers.clone()
    }

    fn done(&self, asked: AskedOfMac) -> Result<(), String> {
        self.note(asked).fails.map_or(Ok(()), Err)
    }
}

impl Desk for StandIn {
    fn has_work_pane(&self) -> bool {
        self.work.is_some()
    }

    fn show_pane(&self, pane: &crate::WorkPane) -> Result<Option<crate::WorkAnswer>, &'static str> {
        Ok(self.work.as_ref().and_then(|show| show(pane)))
    }

    /// Whoever answers finds what stands in the field below the text.
    fn write_command(
        &self,
        pane: &crate::WorkPane,
        now: &str,
    ) -> Result<Option<crate::WorkAnswer>, &'static str> {
        let mut pane = pane.clone();
        pane.text.push_str(&format!("\n[{now}]"));
        self.show_pane(&pane)
    }

    fn ask_secret(&self, _: &AskFor) -> Result<Secret, NotTyped> {
        let typed = self
            .typed
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .take();
        if let Some(why) = self.note(AskedOfMac::AskSecret).fails {
            return Err(NotTyped::NotShown(why));
        }
        typed.ok_or(NotTyped::Cancelled)?.trimmed()
    }

    fn pick_folder(&self, why: &str) -> Option<PathBuf> {
        self.note(AskedOfMac::PickFolder { why: why.into() }).folder
    }

    fn pick_file(&self, why: &str) -> Option<PathBuf> {
        self.note(AskedOfMac::PickFile { why: why.into() }).file
    }

    fn yes(&self, words: &str, button: &'static str) -> bool {
        let asked = AskedOfMac::Yes {
            words: words.into(),
            button: button.into(),
        };
        self.note(asked).yes
    }

    fn save_as(&self, name: &str, from: &Path) -> Result<Option<PathBuf>, String> {
        let answers = self.note(AskedOfMac::SaveAs {
            name: name.into(),
            from: from.into(),
        });
        if let Some(why) = answers.fails {
            return Err(why);
        }
        let Some(folder) = answers.folder else {
            return Ok(None);
        };
        let to = folder.join(name);
        let failed = |error: io::Error| format!("The copy couldn't be saved. Details: {error}");
        // Nobody was asked whether something else may be written over.
        let mut copy = File::create_new(&to).map_err(|error| match error.kind() {
            ErrorKind::AlreadyExists => format!(
                "\"{name}\" already exists in that folder. The copy wasn't saved. Choose another \
                 folder or rename the existing item."
            ),
            _ => failed(error),
        })?;
        let copied = File::open(from)
            .and_then(|mut from| io::copy(&mut from, &mut copy))
            .and_then(|_| mark_as_downloaded(&copy));
        copied.map_err(|error| {
            let _ = fs::remove_file(&to);
            failed(error)
        })?;
        Ok(Some(to))
    }

    fn show_docs_item(
        &self,
        root: &nonlinear_core::code::Fenced,
        path: &str,
        _file: &File,
        open_in: bool,
    ) -> Result<(), String> {
        let path = root.path().join(path);
        if open_in {
            self.open_file(&path)
        } else {
            self.show_in_finder(&path)
        }
    }

    fn open_tool(&self, folder: &nonlinear_core::code::Fenced) -> Result<(), String> {
        self.done(AskedOfMac::OpenTool {
            folder: folder.path().into(),
        })
    }

    fn open_link(&self, url: &str) -> Result<(), String> {
        self.done(AskedOfMac::OpenLink { url: url.into() })
    }

    fn open_file(&self, path: &Path) -> Result<(), String> {
        self.done(AskedOfMac::OpenFile { path: path.into() })
    }

    fn show_in_finder(&self, path: &Path) -> Result<(), String> {
        self.done(AskedOfMac::ShowInFinder { path: path.into() })
    }

    fn to_the_trash(&self, folder: &Path) -> Result<(), String> {
        let asked = AskedOfMac::ToTheTrash {
            folder: folder.into(),
        };
        let answers = self.note(asked);
        if let Some(why) = answers.fails {
            return Err(why);
        }
        let trash = answers.trash.ok_or("This Mac has no Trash.")?;
        let name = folder.file_name().ok_or("It has no name.")?;
        let moved = fs::create_dir_all(&trash).and_then(|()| fs::rename(folder, trash.join(name)));
        moved.map_err(|error| error.to_string())
    }

    fn tell(&self, notice: &MacNotice) -> Result<Told, String> {
        let answers = self.note(AskedOfMac::Tell(notice.clone()));
        match answers.fails {
            Some(why) => Err(why),
            None => Ok(match answers.mac_shows {
                MacShows::Allowed if answers.with_others => Told::WithOthers,
                MacShows::Allowed => {
                    self.standing().insert(notice.line);
                    Told::Shown
                }
                MacShows::Unasked => Told::Unasked,
                MacShows::Off => Told::Off,
                MacShows::Unable => Told::Unable,
            }),
        }
    }

    fn notices_there(&self) -> Vec<i64> {
        self.standing().iter().copied().collect()
    }

    fn notices_over(&self, lines: &[i64]) {
        self.standing().retain(|line| !lines.contains(line));
        self.note(AskedOfMac::NoticesOver {
            lines: lines.into(),
        });
    }

    fn mac_shows(&self) -> Result<MacShows, String> {
        let answers = self.note(AskedOfMac::MacShows);
        answers.fails.map_or(Ok(answers.mac_shows), Err)
    }

    fn ask_for_notices(&self) -> Result<MacShows, String> {
        let answers = self.note(AskedOfMac::AskForNotices);
        answers.fails.map_or(Ok(answers.mac_shows), Err)
    }

    fn open_notice_settings(&self) -> Result<(), String> {
        self.done(AskedOfMac::OpenNoticeSettings)
    }

    fn badge(&self, waiting: u32) {
        self.note(AskedOfMac::Badge { waiting });
    }

    fn quick(&self, what: Quick) -> Result<QuickReply, String> {
        let reply = match what {
            Quick::Shortcut | Quick::Try { .. } | Quick::Check { .. } => QuickReply::Unavailable,
            _ => QuickReply::Done,
        };
        self.done(AskedOfMac::Quick(what)).map(|()| reply)
    }

    fn new_window(&self, address: &str) -> Result<(), String> {
        let address = address.into();
        self.done(AskedOfMac::NewWindow { address })
    }

    fn sign_in(&self, to: SignInTo, folder: Option<&Path>) -> Result<(), String> {
        let folder = folder.map(Path::to_owned);
        self.done(AskedOfMac::SignIn { to, folder })
    }

    fn non_link(&self, make: bool) -> Result<NonLink, String> {
        let answers = self.note(AskedOfMac::NonLink { make });
        if let Some(why) = answers.fails {
            return Err(why);
        }
        let mut answers = self.answers.lock().unwrap_or_else(PoisonError::into_inner);
        if make && answers.yes {
            answers.non_linked = true;
        }
        Ok(NonLink {
            path: "~/.local/bin/non".into(),
            command: None,
            linked: answers.non_linked,
            problem: None,
        })
    }

    fn at_login(&self, on: Option<bool>) -> Result<bool, String> {
        let answers = self.note(AskedOfMac::AtLogin { on });
        if let Some(why) = answers.fails {
            return Err(why);
        }
        let Some(on) = on else {
            return Ok(answers.at_login);
        };
        let mut answers = self.answers.lock().unwrap_or_else(PoisonError::into_inner);
        answers.at_login = on;
        Ok(on)
    }

    fn quit(&self) {
        self.note(AskedOfMac::Quit);
    }

    fn look_inside(&self, copy: Opened) -> Result<(), String> {
        let (port, of) = (copy.port, copy.of);
        self.done(AskedOfMac::LookInside { port, of })?;
        self.copies().push(copy);
        Ok(())
    }

    fn close_copy(&self, port: u16) {
        self.note(AskedOfMac::CloseCopy { port });
        self.close_window_of(port);
    }

    fn before_closing_practice(&self, port: u16) -> Result<(), String> {
        self.done(AskedOfMac::BeforeClosingPractice { port })
    }

    fn before_going_back(&self) -> Result<Vec<String>, String> {
        self.done(AskedOfMac::BeforeGoingBack)?;
        Ok(Vec::new())
    }

    fn go_back(&self, ready: GoingBack, _: Vec<String>) -> Result<(), String> {
        let (to, kept_as) = (ready.to, ready.kept_as.clone());
        if let Some(why) = self.note(AskedOfMac::GoBack { to, kept_as }).fails {
            ready.give_up();
            return Err(why);
        }
        let mut kept = self.ready.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some(earlier) = kept.replace(ready) {
            earlier.give_up();
        }
        Ok(())
    }
}
