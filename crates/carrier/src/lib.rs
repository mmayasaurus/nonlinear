//! A carrier: it keeps sealed pieces and passes them on, and can read none. `docs/carrier.md`
//! says what it has to do. For now its boxes are in memory only, so they are gone when it
//! stops.

mod boxes;
mod door;
mod files;

use std::future::Future;
use std::io;
use std::sync::Arc;

use axum::Router;
use nonlinear_wire::carry::{CarrierLimits, KeyHash};
use tokio::net::TcpListener;

pub use files::AppFiles;

pub struct Settings {
    /// The fingerprints of the homes that may use it. Nobody becomes one later.
    pub homes: Vec<KeyHash>,
    pub limits: CarrierLimits,
    /// How many requests with a good key a day has. `None`: no end.
    pub requests_a_day: Option<u64>,
    /// The phone's app, if it is handed out here.
    pub app: Option<AppFiles>,
}

impl Settings {
    pub fn new(homes: Vec<KeyHash>) -> Settings {
        Settings {
            homes,
            limits: CarrierLimits {
                piece: Some(600 * 1024),
                waiting: Some(6 * 1024 * 1024),
                frames: Some(nonlinear_wire::carry::FRAMES_MOST),
                places: Some(1000),
                lines: None,
                // It is all in memory.
                stored: Some(256 * 1024 * 1024),
                allowance: Vec::new(),
            },
            requests_a_day: None,
            app: None,
        }
    }
}

/// Answers whoever comes to this listener, until `stop`. What waits then is cut off.
pub async fn serve(
    listener: TcpListener,
    settings: Settings,
    stop: impl Future<Output = ()>,
) -> io::Result<()> {
    let app = Arc::new(door::App::new(settings));
    let router = Router::new().fallback(door::door).with_state(app);
    tokio::select! {
        ended = async { axum::serve(listener, router).await } => ended,
        () = stop => Ok(()),
    }
}
