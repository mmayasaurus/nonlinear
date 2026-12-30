//! Everything that the app does outside of itself: other programs, dialogs, and what the Mac
//! keeps for the owner. It is behind a trait, so that a test sees what would have been done.

use std::path::{Path, PathBuf};

use tauri::AppHandle;
use tauri_plugin_opener::{open_path, open_url, reveal_item_in_dir};

use crate::quit::{Answer, Question};
use crate::{bundle, login, mac};

/// Each of these may take as long as it needs. Only `ask` is called on the main thread. An
/// error is what the Mac said.
pub trait Outside: Send + Sync {
    fn open_link(&self, url: &str) -> Result<(), String>;
    /// In the program that the Mac chooses.
    fn open_file(&self, path: &Path) -> Result<(), String>;
    /// Only the app just chosen in a dialog on the Mac.
    fn open_in(&self, _folder: &Path, _app: &str) -> Result<(), String> {
        Err("Open the folder in your editor on the Mac.".into())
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

impl Outside for TheMac {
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
        // On the Mac the title is the line above the folders.
        rfd::FileDialog::new()
            .set_title(why)
            .set_can_create_directories(true)
            .pick_folder()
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
