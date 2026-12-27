//! What has to be inside before the app that the owner uses may be built. `build.rs` asks this,
//! and `tests/whole.rs` tries it out.

use std::fs;
use std::path::Path;

/// The words of everybody whose work is inside.
pub const LICENSES: &str = "pages/licenses.html";
/// The page of the window.
pub const PAGE: &str = "../../web/dist/index.html";
/// The command for agents, without the name of the computer that it is for.
pub const NON: &str = "binaries/non";

/// Says what is missing, if anything is. `app` is the folder of this crate, and `target` the kind
/// of computer. `settings` are those that Tauri's own program adds while it makes an app, and
/// nothing if a mere program is built.
pub fn missing(app: &Path, target: &str, settings: Option<&str>) -> Option<&'static str> {
    let licenses = fs::read_to_string(app.join(LICENSES)).unwrap_or_default();
    if !licenses.contains("<details") {
        return Some("The licenses of what is inside are missing.");
    }
    if !app.join(PAGE).is_file() {
        return Some("The page of the window is missing.");
    }
    let has_non =
        fs::metadata(app.join(format!("{NON}-{target}"))).is_ok_and(|file| file.len() > 0);
    if !has_non || settings.is_some_and(|settings| !settings.contains(NON)) {
        return Some("The command `non` is missing.");
    }
    None
}
