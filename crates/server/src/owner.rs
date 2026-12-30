//! `nonlinear-server owner '<call>'`: the owner's door on a test copy, until
//! there is an app. It sends one call and prints the answer.

use std::ffi::OsStr;
use std::path::Path;
use std::time::Duration;

use nonlinear_core::CoreError;
use nonlinear_wire::{
    CHALLENGE_HEADER, Call, ErrorBody, NoServer, Op, OwnerOp, Place, Reply, ServerFile, text_shown,
};
use ureq::Agent;
use uuid::Uuid;

use crate::keyring;
use crate::program::{say, say_json};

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
    let agent: Agent = Agent::config_builder()
        // The key is for this Mac. No proxy gets to see it, and it is never sent
        // on to another address.
        .proxy(None)
        .max_redirects(0)
        .http_status_as_error(false)
        .timeout_global(Some(PATIENCE))
        .build()
        .into();
    let at = |port: u16| format!("http://127.0.0.1:{port}");
    let ask = |port, challenge: &str| {
        let health = agent
            .get(format!("{}/v1/health", at(port)))
            .header(CHALLENGE_HEADER, challenge);
        health.call().ok()?.body_mut().read_to_string().ok()
    };
    let there = ServerFile::find(home, ask).map_err(|why| {
        CoreError::Invalid(match why {
            NoServer::NotRunning => "Nonlinear isn't running on this data folder. Start \
                                     `nonlinear-server` with the same NONLINEAR_HOME first."
                .into(),
            NoServer::Unclear(why) => why,
        })
    })?;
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
            program_run: None,
            settings: None,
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
        .post(format!("{}/v1/call", at(there.port)))
        .header("Authorization", format!("Bearer {key}"))
        .header("Content-Type", "application/json")
        .send(serde_json::to_vec(&call)?)
        .map_err(lost)?;
    let text = answer.body_mut().read_to_string().map_err(lost)?;
    let printed = if answer.status().is_success() {
        serde_json::from_str::<Reply>(&text).map(|reply| say_json(&reply))
    } else {
        serde_json::from_str::<ErrorBody>(&text).map(|error| say_json(&error))
    };
    printed
        .or_else(|_| serde_json::from_str::<serde_json::Value>(&text).map(|value| say_json(&value)))
        .unwrap_or_else(|_| say(text_shown(&text)))
        .map_err(|_| {
            CoreError::Internal(
                "The answer couldn't be written out, but the server gave one.".into(),
            )
        })?;
    if answer.status().is_success() {
        Ok(())
    } else {
        Err(CoreError::Invalid(
            "That didn't work. The answer says why.".into(),
        ))
    }
}
