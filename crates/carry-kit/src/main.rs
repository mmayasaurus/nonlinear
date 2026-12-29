//! `carry-kit`: tries out a carrier at an address. What it needs to know is in
//! `docs/carrier.md`. It speaks to no address but the one that somebody typed.

use std::env;
use std::fmt::Display;
use std::io::{self, Write};
use std::net::Ipv4Addr;
use std::path::PathBuf;
use std::process::{Command, ExitCode};
use std::sync::Arc;

use clap::{Args, Parser, Subcommand};
use nonlinear_carry_kit::{CHECKS, Kit, LONG, Liar, Lie, Stop, stand_before};
use nonlinear_server::carry::OverHttp;
use nonlinear_wire::carry::DoorKey;
use nonlinear_wire::text_shown;
use tokio::net::TcpListener;
use tokio::runtime::Runtime;

/// Where the home's key comes from. Not from the command: everybody on a computer can read
/// those.
const HOME: &str = "CARRY_KIT_HOME";

/// Tries out a carrier. CARRY_KIT_HOME has to hold the home's key.
#[derive(Parser)]
#[command(args_conflicts_with_subcommands = true)]
struct Asked {
    #[command(subcommand)]
    other: Option<Other>,
    #[command(flatten)]
    kit: Option<Tried>,
}

#[derive(Args)]
struct Tried {
    /// Such as http://127.0.0.1:8080
    address: String,
    /// The folder with the files that the carrier should hand out
    #[arg(long)]
    app: Option<PathBuf>,
    /// A command that stops the carrier hard and starts it again at the same address
    #[arg(long)]
    again: Option<String>,
    /// The kit may use up what is left of the day there
    #[arg(long)]
    use_up_the_day: bool,
}

#[derive(Subcommand)]
enum Other {
    /// Makes a key for the home, and says its fingerprint
    Key,
    /// Stands before a carrier and lies about what lies in it
    Liar {
        /// Such as http://127.0.0.1:8080
        address: String,
        /// How often it lies, from 0 to 1
        #[arg(long, default_value_t = 0.3)]
        often: f64,
        /// The same number gives the same lies
        #[arg(long, default_value_t = 1)]
        seed: u64,
        /// Where it listens on this computer. 0: the system picks
        #[arg(long, default_value_t = 0)]
        port: u16,
    },
}

fn main() -> ExitCode {
    let asked = match Asked::try_parse() {
        Ok(asked) => asked,
        Err(error) => {
            // By itself it would end with 2, and that says here that nothing was found wrong.
            return if error.use_stderr() {
                let _ = write!(io::stderr().lock(), "{}", text_shown(&error.to_string()));
                ExitCode::FAILURE
            } else {
                let _ = error.print();
                ExitCode::SUCCESS
            };
        }
    };
    let done = match (asked.other, asked.kit) {
        (Some(Other::Key), _) => key(),
        (
            Some(Other::Liar {
                address,
                often,
                seed,
                port,
            }),
            _,
        ) => lie(&address, Liar::new(&Lie::ALL, often, seed), port),
        (None, Some(kit)) => tries(kit),
        (None, None) => Err("Say the address of a carrier, or --help.".into()),
    };
    match done {
        Ok(code) => code,
        Err(why) => {
            // If nobody listens, there is nobody to tell.
            let _ = writeln!(io::stderr().lock(), "{}", text_shown(&why));
            ExitCode::FAILURE
        }
    }
}

fn say(what: impl Display) -> Result<(), String> {
    writeln!(io::stdout().lock(), "{}", text_shown(&what.to_string()))
        .map_err(|error| format!("Nothing can be written out. Details: {error}"))
}

fn key() -> Result<ExitCode, String> {
    let key = DoorKey::random()?;
    say(format!("key          {}", key.as_str()))?;
    say(format!("fingerprint  {}", String::from(key.hash())))?;
    Ok(ExitCode::SUCCESS)
}

fn lie(address: &str, liar: Liar, port: u16) -> Result<ExitCode, String> {
    OverHttp::typed(address, None)?;
    let failed = |error| format!("The liar can't listen on port {port}. Details: {error}");
    Runtime::new().map_err(failed)?.block_on(async {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, port))
            .await
            .map_err(failed)?;
        let at = listener.local_addr().map_err(failed)?;
        say(format!("The liar is listening on {at}."))?;
        let ended = stand_before(listener, address, Arc::new(liar)).await;
        ended.map_err(failed)
    })?;
    Ok(ExitCode::SUCCESS)
}

fn tries(asked: Tried) -> Result<ExitCode, String> {
    let home = env::var(HOME)
        .ok()
        .and_then(|key| DoorKey::try_from(key).ok());
    let home = home.ok_or(format!(
        "Put the home's key into {HOME}: 64 letters, 0 to 9 and a to f. `carry-kit key` makes \
         one. The carrier has to know its fingerprint."
    ))?;
    let carrier = OverHttp::typed(&asked.address, Some(LONG))?;
    let again = asked.again.map(|command| {
        move || {
            let ended = Command::new("sh").arg("-c").arg(&command).status();
            match ended {
                Ok(status) if status.success() => Ok(()),
                Ok(status) => Err(format!("The command of --again ended with {status}")),
                Err(error) => Err(format!("The command of --again can't run: {error}")),
            }
        }
    });
    let kit = Kit {
        carrier: &carrier,
        home,
        address: Some(asked.address),
        app: asked.app,
        again: again.as_ref().map(|again| again as _),
        use_up_the_day: asked.use_up_the_day,
    };
    let mut wrong = 0;
    let mut skipped = 0;
    for (name, check) in CHECKS {
        let name = name.replace('_', " ");
        match check(&kit) {
            Ok(()) => say(format!("ok             {name}"))?,
            Err(Stop::NotLookedAt(why)) => {
                skipped += 1;
                say(format!("not looked at  {name}: {why}"))?;
            }
            Err(Stop::Wrong(why)) => {
                wrong += 1;
                say(format!("WRONG          {name}\n               {why}"))?;
            }
        }
    }
    let total = CHECKS.len();
    if wrong > 0 {
        say(format!(
            "{wrong} of {total} are wrong. {skipped} were not looked at. See the reasons above."
        ))?;
        Ok(ExitCode::FAILURE)
    } else if skipped > 0 {
        say(format!(
            "{skipped} of {total} checks were not looked at. See the reasons above and try again."
        ))?;
        Ok(ExitCode::from(2))
    } else {
        say(format!("All {total} checks passed."))?;
        Ok(ExitCode::SUCCESS)
    }
}
