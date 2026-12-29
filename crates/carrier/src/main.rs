//! `nonlinear-carrier`: the carrier as a program of its own, on this computer only.
//!
//! - `CARRIER_HOMES`: a file with the fingerprints of the homes that may use it, one a line
//! - `CARRIER_PORT`: the port. Without it, or with 0, the system picks one
//! - `CARRIER_APP`: the folder with the phone's app, if it is to hand that out

use std::env;
use std::fs;
use std::io::{self, Write};
use std::net::Ipv4Addr;
use std::path::Path;
use std::process::ExitCode;

use nonlinear_carrier::{AppFiles, Settings, serve};
use nonlinear_wire::carry::KeyHash;
use tokio::net::TcpListener;
use tokio::runtime::Runtime;

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(why) => {
            say(&why);
            ExitCode::FAILURE
        }
    }
}

fn say(what: &str) {
    // If nobody listens, there is nobody to tell.
    let _ = writeln!(io::stderr().lock(), "{what}");
}

fn run() -> Result<(), String> {
    let mut settings = Settings::new(homes()?);
    let limits = &mut settings.limits;
    limits.lines = limit("CARRIER_LINES", limits.lines)?;
    limits.door_lines = limit("CARRIER_DOOR_LINES", limits.door_lines)?;
    limits.piece = limit("CARRIER_PIECE", limits.piece)?;
    limits.waiting = limit("CARRIER_WAITING", limits.waiting)?;
    limits.places = limit("CARRIER_PLACES", limits.places)?;
    limits.stored = limit("CARRIER_STORED", limits.stored)?;
    limits.frames = limit("CARRIER_FRAMES", limits.frames.map(|n| n as u64))?.map(|n| n as usize);
    if let Some(value) = env::var_os("CARRIER_ALLOWANCE")
        && value != "none"
    {
        limits.allowance = value
            .to_str()
            .and_then(|s| serde_json::from_str(s).ok())
            .ok_or("Give CARRIER_ALLOWANCE a JSON list as in the answer to about.")?;
    }
    settings.requests_a_day = limit("CARRIER_REQUESTS_A_DAY", settings.requests_a_day)?;
    settings.quiet = limit("CARRIER_QUIET", settings.quiet.map(|d| d.as_secs()))?
        .map(std::time::Duration::from_secs);
    settings.message = limit("CARRIER_MESSAGE", settings.message.map(|d| d.as_secs()))?
        .map(std::time::Duration::from_secs);
    settings.slow = limit("CARRIER_SLOW", settings.slow.map(|d| d.as_secs()))?
        .map(std::time::Duration::from_secs);
    settings.answer = limit("CARRIER_ANSWER", settings.answer.map(|d| d.as_secs()))?
        .map(std::time::Duration::from_secs);
    settings.patience = limit("CARRIER_PATIENCE", settings.patience.map(|d| d.as_secs()))?
        .map(std::time::Duration::from_secs);
    settings.strangers = match limit("CARRIER_STRANGERS", settings.strangers.map(|n| n as u64))? {
        Some(n) => {
            Some(usize::try_from(n).map_err(|_| "Set CARRIER_STRANGERS to a smaller number.")?)
        }
        None => None,
    };
    settings.stranger_bytes = limit("CARRIER_STRANGER_BYTES", settings.stranger_bytes)?;
    settings.queue = limit("CARRIER_QUEUE", Some(settings.queue as u64))?
        .and_then(|n| usize::try_from(n).ok())
        .ok_or("Give CARRIER_QUEUE a size. A slow reader needs a bounded queue.")?;
    settings.check()?;
    if let Some(folder) = env::var_os("CARRIER_APP") {
        let files = AppFiles::read(Path::new(&folder)).map_err(|error| {
            format!("The phone's app in CARRIER_APP can't be read. Details: {error}")
        })?;
        settings.app = Some(files);
    }
    let port = match env::var("CARRIER_PORT") {
        Ok(port) => port
            .parse()
            .map_err(|_| "CARRIER_PORT has to be a number up to 65535.".to_owned())?,
        Err(_) => 0u16,
    };
    let runtime =
        Runtime::new().map_err(|error| format!("The carrier can't start. Details: {error}"))?;
    runtime.block_on(async {
        let busy = |error| {
            format!(
                "The carrier can't use port {port}. Set CARRIER_PORT to another. Details: {error}"
            )
        };
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, port))
            .await
            .map_err(busy)?;
        let at = listener.local_addr().map_err(busy)?;
        say(&format!(
            "The carrier is listening on {at}. It keeps everything in memory only."
        ));
        let ended = serve(listener, settings, std::future::pending()).await;
        ended.map_err(|error| format!("The carrier stopped. Details: {error}"))
    })
}

fn homes() -> Result<Vec<KeyHash>, String> {
    let file = env::var_os("CARRIER_HOMES").ok_or(
        "Set CARRIER_HOMES to a file with the fingerprints of the homes that may use this \
         carrier, one a line.",
    )?;
    let text = fs::read_to_string(&file)
        .map_err(|error| format!("The file in CARRIER_HOMES can't be read. Details: {error}"))?;
    let lines = text.lines().map(str::trim).filter(|line| !line.is_empty());
    let homes: Vec<KeyHash> = lines
        .map(|line| KeyHash::try_from(line.to_owned()))
        .collect::<Result<_, _>>()
        .map_err(|why| format!("A line in CARRIER_HOMES can't be right: {why}."))?;
    if homes.is_empty() {
        return Err("There is no fingerprint in the file in CARRIER_HOMES.".into());
    }
    Ok(homes)
}

fn limit(name: &str, default: Option<u64>) -> Result<Option<u64>, String> {
    match env::var(name) {
        Err(env::VarError::NotPresent) => Ok(default),
        Ok(value) if value == "none" => Ok(None),
        value => value
            .ok()
            .and_then(|s| s.parse().ok())
            .filter(|n| *n > 0 && *n <= nonlinear_wire::carry::NUMBER_MOST)
            .map(Some)
            .ok_or_else(|| format!("Set {name} to a positive whole number.")),
    }
}
