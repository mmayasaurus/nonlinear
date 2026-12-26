use std::env;
use std::path::Path;

/// The words of everybody whose work is inside. `scripts/build-app.sh` makes this page.
const LICENSES: &str = "pages/licenses.html";

fn main() {
    println!("cargo::rerun-if-changed={LICENSES}");
    // Nobody may be given an app without them.
    if env::var_os("CARGO_FEATURE_EVERYDAY").is_some() && !Path::new(LICENSES).is_file() {
        println!(
            "cargo::error=The licenses of what is inside are missing. Build the app with \
             scripts/build-app.sh, which puts them together."
        );
        return;
    }
    // Makes what `tauri::generate_context!` reads. It fails with words of its own.
    tauri_build::build();
}
