//! Everything that the app does outside of itself: other programs, dialogs, and what the Mac
//! keeps for the owner. It is behind a trait, so that a test sees what would have been done.

use std::path::{Path, PathBuf};

use tauri::AppHandle;
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_opener::{open_path, open_url, reveal_item_in_dir};

use crate::mac;
use crate::quit::{Answer, Question};

/// Each of these may take as long as it needs. Only `ask` is called on the main thread. An
/// error is what the Mac said.
pub trait Outside: Send + Sync {
    fn open_link(&self, url: &str) -> Result<(), String>;
    /// In the program that the Mac chooses.
    fn open_file(&self, path: &Path) -> Result<(), String>;
    fn show_in_finder(&self, path: &Path) -> Result<(), String>;
    /// Has Terminal run a small program. It is a file, so that no words are ever put together
    /// for a shell.
    fn run_in_terminal(&self, program: &Path) -> Result<(), String>;
    /// Lets the owner choose a folder, with this line above it.
    fn choose_folder(&self, why: &str) -> Option<PathBuf>;
    /// Lets the owner choose where a file goes, which begins with this name. It asks before
    /// something else is replaced.
    fn choose_place(&self, name: &str) -> Option<PathBuf>;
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

    fn show_in_finder(&self, path: &Path) -> Result<(), String> {
        reveal_item_in_dir(path).map_err(|error| error.to_string())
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

    fn choose_place(&self, name: &str) -> Option<PathBuf> {
        rfd::FileDialog::new().set_file_name(name).save_file()
    }

    fn at_login(&self, on: Option<bool>) -> Result<bool, String> {
        let login = self.app.autolaunch();
        match on {
            Some(true) => login.enable(),
            // Taking away what isn't there would be an error.
            Some(false) if login.is_enabled().unwrap_or(false) => login.disable(),
            Some(false) | None => Ok(()),
        }
        .and_then(|()| login.is_enabled())
        .map_err(|error| error.to_string())
    }

    fn ask(&self, question: &Question) -> Option<Answer> {
        mac::ask(question)
    }
}
