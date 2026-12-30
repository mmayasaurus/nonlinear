//! A carrier: it keeps sealed pieces and passes them on, and can read none. `docs/carrier.md`
//! says what it has to do. For now its boxes are in memory only, so they are gone when it
//! stops.

mod boxes;
mod door;
mod files;
mod logs;
mod progress;
mod rooms;
mod strangers;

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
    /// Room messages waiting to go out on one socket. A full queue ends that line.
    pub queue: usize,
    /// Time to show a key, or to resume an unfinished message.
    pub patience: Option<std::time::Duration>,
    /// A trickle of bytes cannot keep a half message forever.
    pub message: Option<std::time::Duration>,
    /// How long a write of mail to a line may go without progress. Any other write has `patience`.
    pub slow: Option<std::time::Duration>,
    /// How long an answer to a stranger may go without the other side taking a byte.
    pub answer: Option<std::time::Duration>,
    /// How long to wait for a sign of life.
    pub quiet: Option<std::time::Duration>,
    /// Connections waiting to show a key across this carrier. If there is no more room, one of them goes.
    pub strangers: Option<usize>,
    /// Bytes held together by connections that haven't shown a key yet.
    pub stranger_bytes: Option<u64>,
    /// How many requests with a good key a day has. `None`: no end.
    pub requests_a_day: Option<u64>,
    /// The phone's app, if it is handed out here.
    pub app: Option<AppFiles>,
}

/// The least that `stranger_bytes` can be: the head of one request.
pub const STRANGER_BYTES_LEAST: u64 = progress::HEAD_MOST;

impl Settings {
    /// Why a carrier can't start with these.
    pub fn check(&self) -> Result<(), String> {
        if self.limits.allowance.len() + usize::from(self.requests_a_day.is_some())
            > nonlinear_wire::carry::ALLOWANCES_MOST
        {
            return Err("Give at most 100 allowances, including the daily request limit.".into());
        }
        if self.queue == 0 || self.queue > tokio::sync::Semaphore::MAX_PERMITS {
            return Err("Choose a queue size that fits in memory.".into());
        }
        if self.strangers == Some(0) {
            return Err("Leave room for at least one stranger, or nobody can show a key.".into());
        }
        if self
            .stranger_bytes
            .is_some_and(|n| n < STRANGER_BYTES_LEAST)
        {
            return Err(format!(
                "Set CARRIER_STRANGER_BYTES to at least {STRANGER_BYTES_LEAST}. \
                 A single request may need that much."
            ));
        }
        Ok(())
    }

    pub fn new(homes: Vec<KeyHash>) -> Settings {
        Settings {
            homes,
            limits: CarrierLimits {
                piece: Some(nonlinear_wire::carry::PIECE_BYTES),
                waiting: Some(6 * 1024 * 1024),
                frames: Some(nonlinear_wire::carry::FRAMES_MOST),
                places: Some(1000),
                lines: None,
                door_lines: Some(8),
                // It is all in memory.
                stored: Some(256 * 1024 * 1024),
                allowance: Vec::new(),
            },
            queue: 32,
            patience: Some(std::time::Duration::from_secs(10)),
            message: Some(std::time::Duration::from_secs(
                nonlinear_wire::carry::MESSAGE_SECONDS,
            )),
            // The system reports progress only in steps of hundreds of kilobytes. In between, a
            // slow reader looks the same as one that has stopped. Whoever says nothing at all
            // goes by `quiet`, long before that.
            slow: Some(std::time::Duration::from_secs(600)),
            answer: Some(std::time::Duration::from_secs(600)),
            quiet: Some(std::time::Duration::from_secs(90)),
            strangers: Some(128),
            stranger_bytes: Some(4 * 1024 * 1024),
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
    settings
        .check()
        .map_err(|why| io::Error::new(io::ErrorKind::InvalidInput, why))?;
    serve_app(listener, Arc::new(door::App::new(settings)), stop).await
}

async fn serve_app(
    listener: TcpListener,
    app: Arc<door::App>,
    stop: impl Future<Output = ()>,
) -> io::Result<()> {
    let router = Router::new().fallback(door::door).with_state(app.clone());
    let listening = progress::Listening::new(
        listener,
        app.waiting.clone(),
        app.settings.patience,
        app.settings.answer,
    );
    let result = tokio::select! {
        ended = async { axum::serve(listening, router.into_make_service_with_connect_info::<progress::Progress>()).await } => ended,
        () = stop => Ok(()),
    };
    // An upgraded connection lives outside the HTTP server.
    app.stopped.send_replace(true);
    result
}

#[tokio::test]
async fn a_daily_request_limit_counts_towards_the_hundred_allowances() -> io::Result<()> {
    use nonlinear_wire::carry::{Allowance, Of};
    let listener = TcpListener::bind("127.0.0.1:0").await?;
    let mut settings = Settings::new(vec![]);
    settings.requests_a_day = Some(1);
    settings.limits.allowance = vec![
        Allowance {
            of: Of::Requests,
            most: 10,
            used: None,
            ends_at: 1,
        };
        100
    ];
    let result = serve(listener, settings, async {}).await;
    assert!(result.is_err_and(|e| e.kind() == io::ErrorKind::InvalidInput));
    Ok(())
}
