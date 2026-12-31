//! The everyday board keeps the key even when it replaces the practice copy.

use std::sync::Arc;

use axum::http::StatusCode;
use nonlinear_core::CoreError;
use nonlinear_linear::{Error, Keys, Linear, Secret};
use nonlinear_wire::{CopyKind, LinearKey, WindowOp};
use serde_json::{Value, json};

use crate::door::blocking;
use crate::refusal::Refusal;
use crate::{App, AskFor, NoSafe, NotTyped, Window};

struct LinearKeys {
    store: std::sync::Weak<nonlinear_core::Store>,
    safe: Arc<dyn crate::Safe>,
}

impl App {
    /// Use on a blocking thread. Only the board that starts the copy has these keys.
    pub fn linear_keys(&self) -> Option<impl Keys + use<>> {
        match self.settings.window.as_ref()?.copy {
            CopyKind::Everyday | CopyKind::Test => Some(LinearKeys {
                store: Arc::downgrade(&self.store),
                safe: self.safe.clone(),
            }),
            CopyKind::Backup { .. } | CopyKind::Practice { .. } => None,
        }
    }
}

fn storage(error: Refusal) -> Error {
    Error::Storage(error.message)
}

impl LinearKeys {
    fn store(&self) -> Result<Arc<nonlinear_core::Store>, Refusal> {
        self.store
            .upgrade()
            .ok_or_else(|| CoreError::Stopping.into())
    }

    fn item(&self) -> Result<Option<crate::Secret>, Refusal> {
        let Some(name) = self.store()?.linear_key_name()? else {
            return Ok(None);
        };
        self.safe.get(&name).map_err(keychain)
    }

    fn save(&self, key: &crate::Secret) -> Result<(), Refusal> {
        let name = self.store()?.make_linear_key_name()?;
        self.store()?.takes_changes()?;
        self.safe.put(&name, key).map_err(keychain)
    }

    fn remove(&self) -> Result<(), Refusal> {
        let name = self.store()?.linear_key_name()?;
        self.store()?.takes_changes()?;
        if let Some(name) = name {
            self.safe.take_away(&name).map_err(keychain)?;
        }
        Ok(())
    }
}

impl Keys for LinearKeys {
    fn get(&self) -> Result<Option<Secret>, Error> {
        let Some(key) = self.item().map_err(storage)? else {
            return Ok(None);
        };
        let text = std::str::from_utf8(key.open()).map_err(|_| Error::Key)?;
        Secret::new(text.split_once('\n').map_or(text, |(key, _)| key).into()).map(Some)
    }

    fn keep(&self, key: &Secret) -> Result<(), Error> {
        self.save(&crate::Secret::new(key.open().as_bytes().to_vec()))
            .map_err(storage)
    }

    fn forget(&self) -> Result<(), Error> {
        self.remove().map_err(storage)
    }
}

pub(crate) fn keychain(error: NoSafe) -> Refusal {
    let kind = match error {
        NoSafe::Silent => "keychain_silent",
        NoSafe::Refused => "keychain_refused",
        _ => "keychain",
    };
    Refusal {
        detail: json!({"kind":kind}),
        ..Refusal::new(StatusCode::BAD_GATEWAY, error.to_string())
    }
}

fn refused(kind: &str, words: &str, theirs: Option<String>) -> Refusal {
    Refusal {
        detail: json!({"kind":kind, "theirs":theirs}),
        ..Refusal::invalid(words)
    }
}

fn broken() -> Refusal {
    refused(
        "broken",
        "The key looks incomplete. Copy the whole key again, without spaces or line breaks inside it.",
        None,
    )
}

fn check_failed((error, theirs): (Error, Option<String>)) -> Refusal {
    // A 403 alone can also have come from a firewall.
    if let Some(text) = &theirs {
        let lower = text
            .to_ascii_lowercase()
            .replace("personal api keys", "personal keys");
        if [
            "personal keys are disabled",
            "personal keys are not allowed",
            "personal keys are turned off",
        ]
        .iter()
        .any(|words| lower.contains(words))
        {
            return refused(
                "not_allowed",
                "Personal keys are disabled in this workspace. Ask a workspace administrator to \
                 enable them, then try again.",
                theirs,
            );
        }
    }
    match error {
        Error::Key => refused(
            "rejected",
            "Linear didn't accept this key. Copy the whole key again or make a new read-only key. Check that the workspace allows personal keys.",
            theirs,
        ),
        Error::Connection | Error::Server => refused("away", &error.to_string(), theirs),
        _ => refused("unchecked", &error.to_string(), theirs),
    }
}

pub(crate) async fn answer(app: Arc<App>, window: &Window, op: WindowOp) -> Result<Value, Refusal> {
    if app.linear_keys().is_none() {
        return Err(Refusal::forbidden(
            "Manage your Linear key in your regular Nonlinear window.",
        ));
    }
    let turn = match op {
        WindowOp::LinearKey => app.busy.soon_with("Linear key").await?,
        WindowOp::AskLinearKey => app.busy.with_dialog("Linear key")?,
        _ => app.busy.with("Linear key")?,
    };
    let (turn, checked) = if op == WindowOp::AskLinearKey {
        let desk = window.desk.clone();
        let everyday = window.copy == CopyKind::Everyday && app.safe.is_keychain();
        let port = window.linear_port;
        // The dialog and the connection may outlive this call. Neither holds the store
        // or has any way to save a key if the call ends before the answer arrives.
        let check = blocking(move || {
            let field = desk.ask_secret(&AskFor {
                title: "Paste your Linear key".into(),
                why: "Only used to copy data into Practice. Nonlinear only reads from Linear."
                    .into(),
                below: "Saved directly in Keychain. No page or agent ever sees the key.".into(),
                button: "Save and check",
            });
            let typed = match field {
                Ok(typed) => typed,
                Err(NotTyped::Cancelled) => return Ok(None),
                Err(NotTyped::Empty) => {
                    return Err(refused(
                        "empty",
                        "Nothing was entered. Paste the whole key and try again.",
                        None,
                    ));
                }
                Err(NotTyped::Broken) => return Err(broken()),
                Err(NotTyped::NotShown(why)) => return Err(refused("not_shown", &why, None)),
            };
            let text = std::str::from_utf8(typed.open()).map_err(|_| broken())?;
            let key = Secret::new(text.into()).map_err(|_| broken())?;
            let linear = Linear::for_board(key, everyday, port).ok_or_else(no_linear)?;
            let names = linear.check_key().map_err(check_failed)?;
            Ok(Some((turn, typed, names)))
        });
        let result = tokio::select! {
            result = check => result??,
            () = app.live.over() => return Err(CoreError::Stopping.into()),
        };
        let Some((turn, typed, names)) = result else {
            return Ok(Value::Null);
        };
        (turn, Some((typed, names)))
    } else {
        (turn, None)
    };
    let live = app.live.clone();
    let save = blocking(move || {
        let _turn = turn;
        app.in_place()?;
        if app.live.is_over() {
            return Err(CoreError::Stopping.into());
        }
        let keys = LinearKeys {
            store: Arc::downgrade(&app.store),
            safe: app.safe.clone(),
        };
        let since = app.store.now();
        drop(app);
        if let Some((key, (whose, workspace))) = checked {
            let info = LinearKey {
                whose,
                workspace,
                since,
            };
            // One Keychain write, even if the Mac answers after the timeout or the
            // app stops. A key never contains a newline. JSON escapes its own.
            let names = serde_json::to_vec(&info).map_err(CoreError::from)?;
            let mut item = Vec::with_capacity(key.open().len() + 1 + names.len());
            item.extend_from_slice(key.open());
            item.push(b'\n');
            item.extend_from_slice(&names);
            keys.save(&crate::Secret::new(item))?;
            return Ok(json!(info));
        }
        if op == WindowOp::ForgetLinearKey {
            keys.remove()?;
            return Ok(Value::Null);
        }
        let Some(item) = keys.item()? else {
            return Ok(Value::Null);
        };
        let info = std::str::from_utf8(item.open())
            .ok()
            .and_then(|text| text.split_once('\n'))
            .and_then(|(_, names)| serde_json::from_str::<LinearKey>(names).ok())
            .ok_or_else(|| {
                Refusal::invalid(
                    "The saved key has no readable details. Paste it again to check it.",
                )
            })?;
        Ok(json!(info))
    });
    tokio::select! {
        result = save => result?,
        () = live.over() => Err(CoreError::Stopping.into()),
    }
}

pub(crate) fn no_linear() -> Refusal {
    Refusal::invalid("This test copy can't contact Linear. Use your regular Nonlinear window.")
}

#[cfg(test)]
#[path = "linear_key_tests.rs"]
mod linear_key_tests;
