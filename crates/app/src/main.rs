//! Nonlinear for the Mac: the server and its window in one program.

#[cfg(all(feature = "everyday", debug_assertions))]
compile_error!("Only a release build may open the everyday data folder. Add --release.");
#[cfg(all(feature = "everyday", feature = "trial"))]
compile_error!("The app that the owner uses doesn't take orders from anybody. Leave out `trial`.");

mod address;
mod app;
mod desk;
mod downloaded;
mod given;
mod life;
mod link;
mod login;
mod mac;
mod menu;
mod outside;
mod problem;
mod quit;
mod running;
#[cfg(feature = "trial")]
mod trial;
mod turn;
mod windows;

use std::process::ExitCode;

fn main() -> ExitCode {
    app::run()
}
