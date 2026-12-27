//! Which app this is, as far as the Mac knows. It keeps by that what the owner allowed.
//!
//! The Mac gives notices only to an app that is signed as a whole. A program that `cargo` made
//! has a signature from the linker, and that holds only the program itself.

use std::env;
use std::path::Path;

/// The page about notices in the Mac's settings. Apple writes down neither this address nor the
/// `id` behind it. Others have seen that it opens the page of that app, and without an `id` the
/// list of all apps.
const NOTICES: &str = "x-apple.systempreferences:com.apple.Notifications-Settings.extension";

/// The identifier of the app that this program belongs to. Nothing if there is none, or if it
/// isn't signed as a whole.
pub fn identifier() -> Option<String> {
    of(&env::current_exe().ok()?.canonicalize().ok()?)
}

fn of(program: &Path) -> Option<String> {
    let programs = program.parent()?;
    let contents = programs.parent()?;
    let is_app = contents.parent()?.extension()? == "app";
    let is_in_its_place = programs.ends_with("Contents/MacOS");
    // `codesign` writes this list of everything inside. A linker doesn't.
    let is_sealed = contents.join("_CodeSignature/CodeResources").is_file();
    if !(is_app && is_in_its_place && is_sealed) {
        return None;
    }
    let info = plist::Value::from_file(contents.join("Info.plist")).ok()?;
    let word = |key: &str| Some(info.as_dictionary()?.get(key)?.as_string()?.to_owned());
    // Another program that lies in the app isn't the app.
    let is_the_app = program.file_name()?.to_str()? == word("CFBundleExecutable")?;
    word("CFBundleIdentifier").filter(|name| is_the_app && is_plain(name))
}

/// It stands in an address.
fn is_plain(name: &str) -> bool {
    let fits = |letter: char| letter.is_ascii_alphanumeric() || matches!(letter, '-' | '.');
    !name.is_empty() && name.chars().all(fits)
}

/// The address of the Mac's settings about notices of this app.
pub fn notice_settings() -> String {
    at(identifier().as_deref())
}

fn at(identifier: Option<&str>) -> String {
    identifier.map_or(NOTICES.into(), |name| format!("{NOTICES}?id={name}"))
}

#[cfg(test)]
#[path = "bundle_tests.rs"]
mod bundle_tests;
