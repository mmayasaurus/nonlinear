//! Nonlinear starts when the owner logs in. The plugin puts a small file into their Library, and
//! the Mac starts the program that is named in it.

use std::path::{Path, PathBuf};
use std::{env, io};

use tauri::AppHandle;
use tauri_plugin_autostart::ManagerExt;

/// Where that file is in a home. The plugin gives it the name that `app::run` says.
const FILE: &str = "Library/LaunchAgents/Nonlinear.plist";

/// Turns it on or off, or only looks. Gives back whether the Mac starts this program now. An error
/// is a sentence for the owner.
pub fn at_login(app: &AppHandle, on: Option<bool>) -> Result<bool, String> {
    let login = app.autolaunch();
    let me = program().map_err(|error| refused(&error))?;
    match on {
        Some(true) if is_passing(&me) => return Err(PASSING.into()),
        Some(true) => login.enable(),
        // Taking away what isn't there would be an error.
        Some(false) if login.is_enabled().unwrap_or(false) => login.disable(),
        Some(false) | None => Ok(()),
    }
    .map_err(|error| refused(&error))?;
    Ok(env::home_dir().is_some_and(|home| names(&home.join(FILE), &me)))
}

const PASSING: &str = "Nonlinear runs from a place that the Mac made for this one time, so it \
                       couldn't be started from there later. Quit Nonlinear, move it into your \
                       Applications folder, and open it from there.";

fn refused(error: &dyn std::fmt::Display) -> String {
    format!(
        "The Mac didn't take that, so nothing was changed. You can do it by hand in System \
         Settings, under General, Login Items. Details: {error}"
    )
}

/// As the plugin writes it into the file.
fn program() -> io::Result<PathBuf> {
    env::current_exe()?.canonicalize()
}

/// The Mac runs an app that came from the internet, and that nobody has moved yet, from a folder
/// that is gone after that.
pub fn is_passing(program: &Path) -> bool {
    let mut parts = program.components();
    parts.any(|part| part.as_os_str() == "AppTranslocation")
}

/// Whether the file has the Mac start this program. It stays as it is when the app is moved, and
/// then it starts nothing.
fn names(file: &Path, program: &Path) -> bool {
    let started = plist::Value::from_file(file).ok().and_then(|all| {
        let words = all.as_dictionary()?.get("ProgramArguments")?.as_array()?;
        words.first()?.as_string().map(PathBuf::from)
    });
    started.is_some_and(|started| started == program)
}
