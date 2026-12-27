use std::env;
use std::path::Path;

mod whole;

fn main() {
    // Nobody may be given an app that isn't whole.
    if env::var_os("CARGO_FEATURE_EVERYDAY").is_some()
        && let Some(what) = what_is_missing()
    {
        println!(
            "cargo::error={what} Build the app with scripts/build-app.sh, which puts everything \
             together."
        );
        return;
    }
    // Makes what `tauri::generate_context!` reads. It fails with words of its own.
    tauri_build::build();
}

fn what_is_missing() -> Option<&'static str> {
    let target = env::var("TARGET").unwrap_or_default();
    let non = format!("{}-{target}", whole::NON);
    for file in [whole::LICENSES, whole::PAGE, &non] {
        println!("cargo::rerun-if-changed={file}");
    }
    // Tauri's own program sets the first one for each app that it makes, and cargo doesn't. The
    // second one has the settings that were named to it.
    for name in ["MACOSX_DEPLOYMENT_TARGET", "TAURI_CONFIG"] {
        println!("cargo::rerun-if-env-changed={name}");
    }
    let settings = env::var_os("MACOSX_DEPLOYMENT_TARGET")
        .map(|_| env::var("TAURI_CONFIG").unwrap_or_default());
    whole::missing(Path::new("."), &target, settings.as_deref())
}
