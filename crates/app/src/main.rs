//! Nonlinear for the Mac: the server and its window in one program.

#[cfg(all(feature = "everyday", debug_assertions))]
compile_error!("Only a release build may open the everyday data folder. Add --release.");
#[cfg(all(feature = "everyday", feature = "trial"))]
compile_error!("The everyday app can’t run in test mode. Leave out `trial`.");

/// Tauri's feature `devtools` puts a web inspector into every window. Then a window has a method
/// with this name of its own, that one is meant below, and it doesn't compile.
#[cfg(feature = "everyday")]
mod no_inspector {
    struct NoInspectorInTheOwnersApp;

    trait Without {
        fn open_devtools(&self) -> NoInspectorInTheOwnersApp {
            NoInspectorInTheOwnersApp
        }
    }

    impl Without for tauri::WebviewWindow {}

    const _: fn(&tauri::WebviewWindow) -> NoInspectorInTheOwnersApp =
        |window| window.open_devtools();
}

mod address;
mod app;
mod bundle;
mod cut_out;
mod desk;
mod given;
mod hotkey;
mod leaving;
mod life;
mod link;
mod login;
mod mac;
mod menu;
mod note;
// The unit tests only read and count. The app that the tries start never has this module.
#[cfg_attr(
    feature = "trial",
    allow(dead_code, reason = "only the unit tests use it")
)]
#[cfg(any(test, not(feature = "trial")))]
mod notice_center;
mod notices;
mod outside;
mod pages;
mod pdf;
mod problem;
mod quit;
mod reasons;
mod region;
mod running;
mod saved;
mod start;
#[cfg(feature = "trial")]
mod trial;
mod turn;
mod windows;
mod words;

use std::process::ExitCode;

fn main() -> ExitCode {
    if std::env::args_os().nth(1).as_deref() == Some(std::ffi::OsStr::new("--read-pdf")) {
        return pdf::read();
    }
    app::run()
}
