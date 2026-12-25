//! `nonlinear-server owner '<call>'`: the owner's door on a test copy, until
//! there is an app. It sends one call and prints the answer.

use std::ffi::OsStr;
use std::io::{self, Write};
use std::path::Path;
use std::time::Duration;

use nonlinear_core::{CoreError, random_bytes};
use nonlinear_wire::{CHALLENGE_HEADER, Call, Health, Op, OwnerOp, Place, hex};
use ureq::Agent;
use uuid::Uuid;

use crate::keyring;

/// Longer than the server waits for anything.
const PATIENCE: Duration = Duration::from_secs(60);

/// Sends one call to the server of a data folder, with the owner's key. Prints
/// the answer whether it worked or not.
pub(crate) fn ask(home: &Path, call: &OsStr) -> Result<(), CoreError> {
    let op: OwnerOp = call
        .to_str()
        .and_then(|call| serde_json::from_str(call).ok())
        .ok_or_else(|| {
            CoreError::Invalid(
                "That isn't a call for the owner. It is JSON, such as \
                 '{\"add_team\":{\"prefix\":\"ABC\",\"name\":\"A team\"}}' or '\"back_up_now\"'."
                    .into(),
            )
        })?;
    let not_running = || {
        CoreError::Invalid(
            "Nonlinear isn't running on this data folder. Start `nonlinear-server` with the same \
             NONLINEAR_HOME first."
                .into(),
        )
    };
    // In a copy of a data folder the file is about the original, which this call
    // isn't for.
    let there = keyring::where_it_is(home).ok_or_else(not_running)?;
    let about = there
        .is_about(home)
        .map_err(|error| CoreError::Invalid(error.to_string()))?;
    if !about {
        return Err(not_running());
    }
    let agent: Agent = Agent::config_builder()
        // The key is for this Mac. No proxy gets to see it, and it is never sent
        // on to another address.
        .proxy(None)
        .max_redirects(0)
        .http_status_as_error(false)
        .timeout_global(Some(PATIENCE))
        .build()
        .into();
    let at = format!("http://127.0.0.1:{}", there.port);
    // The file may be left from a server that crashed, and something else may
    // listen there by now. So it first has to prove that it wrote the file.
    let challenge = hex(&random_bytes()?);
    let health: Option<Health> = agent
        .get(format!("{at}/v1/health"))
        .header(CHALLENGE_HEADER, &challenge)
        .call()
        .ok()
        .and_then(|mut answer| answer.body_mut().read_to_string().ok())
        .and_then(|text| serde_json::from_str(&text).ok());
    if !health.is_some_and(|health| there.is_from(&health, &challenge)) {
        return Err(not_running());
    }
    let key = keyring::owner_key(home).ok_or_else(|| {
        CoreError::Invalid(format!(
            "The file {} can't be read. Stop the server and start it again: it makes a new one.",
            keyring::OWNER
        ))
    })?;
    let call = Call {
        request_id: Uuid::new_v4(),
        place: Place {
            program: "nonlinear-server".into(),
            folder: home.into(),
            worktree: None,
            session: None,
        },
        op: Op::Owner(op),
    };
    let lost = |_| {
        CoreError::Internal(
            "The server didn't answer, so it isn't known whether that was done. Look before you \
             ask again."
                .into(),
        )
    };
    let mut answer = agent
        .post(format!("{at}/v1/call"))
        .header("Authorization", format!("Bearer {key}"))
        .header("Content-Type", "application/json")
        .send(serde_json::to_vec(&call)?)
        .map_err(lost)?;
    let text = answer.body_mut().read_to_string().map_err(lost)?;
    writeln!(io::stdout().lock(), "{text}").map_err(|_| {
        CoreError::Internal("The answer couldn't be written out, but the server gave one.".into())
    })?;
    if answer.status().is_success() {
        Ok(())
    } else {
        Err(CoreError::Invalid(
            "That didn't work. The answer says why.".into(),
        ))
    }
}
