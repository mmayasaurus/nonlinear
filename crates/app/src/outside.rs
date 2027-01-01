//! Everything that the app does outside of itself: other programs, dialogs, and what the Mac
//! keeps for the owner. It is behind a trait, so that a test sees what would have been done.

use objc2::{MainThreadMarker, rc::Retained};
use objc2_app_kit::{
    NSApplication, NSApplicationActivationOptions, NSRunningApplication, NSWorkspace,
};
use std::cell::RefCell;
use std::path::{Path, PathBuf};

use tauri::AppHandle;
use tauri_plugin_opener::{open_path, open_url, reveal_item_in_dir};

use crate::quit::{Answer, Question};
use crate::{bundle, login, mac};

/// Each of these may take as long as it needs. Only `ask` and the focus calls run on the main thread. An
/// error is what the Mac said.
pub trait Outside: Send + Sync {
    /// A trial must never activate another application.
    fn remember_front(&self) {}
    fn return_front(&self) {}
    fn forget_front(&self) {}

    fn open_link(&self, url: &str) -> Result<(), String>;
    /// In the program that the Mac chooses.
    fn open_file(&self, path: &Path) -> Result<(), String>;
    /// Only the app just chosen in a dialog on the Mac.
    fn open_in(&self, _folder: &Path, _app: &str) -> Result<(), String> {
        Err("Open the folder in your editor on the Mac.".into())
    }
    fn docs_item(
        &self,
        _file: &std::fs::File,
        _root: &nonlinear_core::code::Fenced,
        _relative: &str,
        _app: Option<&str>,
    ) -> Result<(), String> {
        Err("Use Finder to open this item.".into())
    }
    fn show_in_finder(&self, path: &Path) -> Result<(), String>;
    /// Shows in the Finder what is in a folder.
    fn show_inside(&self, folder: &Path) -> Result<(), String>;
    /// Puts a folder into the Mac's Trash. It never deletes one.
    fn to_the_trash(&self, folder: &Path) -> Result<(), String>;
    /// Opens the Mac's own settings, at the page about notices of this app.
    fn open_notice_settings(&self) -> Result<(), String>;
    /// Has Terminal run a small program. It is a file, so that no words are ever put together
    /// for a shell.
    fn run_in_terminal(&self, program: &Path) -> Result<(), String>;
    /// Lets the owner choose a folder, with this line above it.
    fn choose_folder(&self, why: &str) -> Option<PathBuf>;
    /// The same for a file.
    fn choose_file(&self, why: &str) -> Option<PathBuf>;
    /// Lets the owner choose where a file goes, which begins with this name. It asks before
    /// something else is replaced.
    fn choose_place(&self, name: &str) -> Option<PathBuf>;
    /// Whether Nonlinear starts when the owner logs in, after changing it if asked to. Here an
    /// error is a sentence for the owner.
    fn at_login(&self, on: Option<bool>) -> Result<bool, String>;
    /// Asks the owner. Nothing, if it can't be asked.
    fn ask(&self, question: &Question) -> Option<Answer>;
}

/// The Mac itself.
#[cfg_attr(
    feature = "trial",
    expect(dead_code, reason = "a try only writes it down")
)]
pub struct TheMac {
    pub app: AppHandle,
}

// Quick Add can come and go without another window of ours ever coming to the front.
thread_local! {
    static BEFORE_QUICK: RefCell<Option<Retained<NSRunningApplication>>> = const { RefCell::new(None) };
}

pub fn pick_folder(why: &str) -> Option<PathBuf> {
    // On the Mac the title is the line above the folders.
    rfd::FileDialog::new()
        .set_title(why)
        .set_can_create_directories(true)
        .pick_folder()
}

impl Outside for TheMac {
    fn remember_front(&self) {
        let before = (!NSRunningApplication::currentApplication().isActive())
            .then(|| NSWorkspace::sharedWorkspace().frontmostApplication())
            .flatten();
        BEFORE_QUICK.set(before);
    }

    fn forget_front(&self) {
        BEFORE_QUICK.set(None);
    }

    fn return_front(&self) {
        if let Some(before) = BEFORE_QUICK.take()
            && let Some(main) = MainThreadMarker::new()
        {
            let app = NSApplication::sharedApplication(main);
            if app.isActive() {
                app.yieldActivationToApplication(&before);
                before.activateFromApplication_options(
                    &NSRunningApplication::currentApplication(),
                    NSApplicationActivationOptions::empty(),
                );
            }
        }
    }

    fn open_link(&self, url: &str) -> Result<(), String> {
        open_url(url, None::<&str>).map_err(|error| error.to_string())
    }

    fn open_file(&self, path: &Path) -> Result<(), String> {
        open_path(path, None::<&str>).map_err(|error| error.to_string())
    }

    fn open_in(&self, folder: &Path, app: &str) -> Result<(), String> {
        open_path(folder, Some(app))
            .map_err(|_| "Couldn’t open the folder. Try a different app.".into())
    }

    fn docs_item(
        &self,
        file: &std::fs::File,
        root: &nonlinear_core::code::Fenced,
        relative: &str,
        app: Option<&str>,
    ) -> Result<(), String> {
        use objc2_app_kit::NSWorkspaceOpenConfiguration;
        use objc2_foundation::{NSArray, NSError, NSString, NSURL};
        use std::os::unix::fs::MetadataExt;
        // Finder's usual helper resolves the name again. Give the Mac a reference to the
        // open file instead, so a link swapped in after the check cannot redirect it.
        let changed = "Can’t locate this item. Open it again in Docs.";
        let info = file.metadata().map_err(|_| changed)?;
        let identity = format!("/.vol/{}/{}", info.dev(), info.ino());
        let reference = std::fs::symlink_metadata(&identity)
            .ok()
            .filter(|found| (info.dev(), info.ino()) == (found.dev(), found.ino()))
            .and_then(|_| {
                NSURL::fileURLWithPath_isDirectory(&NSString::from_str(&identity), info.is_dir())
                    .fileReferenceURL()
                    .filter(|url| url.isFileReferenceURL())
            });
        let url = if let Some(reference) = reference {
            reference
        } else {
            // Some volumes have no file references. Check both the root and the selected
            // item again just before passing the name to the Mac.
            root.check().map_err(|_| changed)?;
            let again = if info.is_dir() {
                root.directory(relative)
            } else {
                root.file_for_app(relative)
            }
            .and_then(|item| item.metadata())
            .map_err(|_| changed)?;
            if (info.dev(), info.ino()) != (again.dev(), again.ino()) {
                return Err(changed.into());
            }
            let path = root.path().join(relative);
            NSURL::fileURLWithPath_isDirectory(
                &NSString::from_str(path.to_str().ok_or(changed)?),
                info.is_dir(),
            )
        };
        let items = NSArray::from_retained_slice(&[url]);
        let desk = NSWorkspace::sharedWorkspace();
        let Some(app) = app else {
            desk.activateFileViewerSelectingURLs(&items);
            return Ok(());
        };
        let program = NSURL::fileURLWithPath_isDirectory(&NSString::from_str(app), true);
        let (send, receive) = std::sync::mpsc::channel();
        let done =
            block2::RcBlock::new(move |_: *mut NSRunningApplication, error: *mut NSError| {
                let _ = send.send(error.is_null());
            });
        desk.openURLs_withApplicationAtURL_configuration_completionHandler(
            &items,
            &program,
            &NSWorkspaceOpenConfiguration::configuration(),
            Some(&done),
        );
        match receive.recv_timeout(std::time::Duration::from_secs(15)) {
            Ok(true) => Ok(()),
            Ok(false) => Err("Couldn’t open this file. Choose another app.".into()),
            Err(_) => Err("Check whether the file opened in the app you chose.".into()),
        }
    }

    fn show_in_finder(&self, path: &Path) -> Result<(), String> {
        reveal_item_in_dir(path).map_err(|error| error.to_string())
    }

    fn show_inside(&self, folder: &Path) -> Result<(), String> {
        // By its name, because a folder can also be one that the Mac would start as a program.
        open_path(folder, Some("Finder")).map_err(|error| error.to_string())
    }

    fn to_the_trash(&self, folder: &Path) -> Result<(), String> {
        mac::to_the_trash(folder).map(drop)
    }

    fn open_notice_settings(&self) -> Result<(), String> {
        open_url(bundle::notice_settings(), None::<&str>).map_err(|error| error.to_string())
    }

    fn run_in_terminal(&self, program: &Path) -> Result<(), String> {
        open_path(program, Some("Terminal")).map_err(|error| error.to_string())
    }

    fn choose_folder(&self, why: &str) -> Option<PathBuf> {
        pick_folder(why)
    }

    fn choose_file(&self, why: &str) -> Option<PathBuf> {
        rfd::FileDialog::new().set_title(why).pick_file()
    }

    fn choose_place(&self, name: &str) -> Option<PathBuf> {
        rfd::FileDialog::new().set_file_name(name).save_file()
    }

    fn at_login(&self, on: Option<bool>) -> Result<bool, String> {
        login::at_login(&self.app, on)
    }

    fn ask(&self, question: &Question) -> Option<Answer> {
        mac::ask(question)
    }
}
