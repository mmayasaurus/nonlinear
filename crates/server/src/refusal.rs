//! How a call is refused: a status, and words that say what to do next.

use axum::http::StatusCode;
use nonlinear_core::{CoreError, given_back};
use serde_json::{Value, json};

/// What has happened when `Store::is_in_place` says no.
pub(crate) const MOVED: &str = "The data folder, or the database in it, was moved or replaced \
                                while Nonlinear was running, or that file has a second name now.";
/// What to do about that. A new start alone would go on with whatever stands
/// there now, or with an empty database.
pub(crate) const PUT_BACK: &str = "Put back what was there, or set NONLINEAR_HOME to where the \
                                   folder is now, then start it again. Whoever changes something \
                                   in that folder has to stop Nonlinear first.";

/// Why a call didn't work.
#[derive(Debug)]
pub(crate) struct Refusal {
    pub status: StatusCode,
    pub stand_down: Option<&'static str>,
    pub message: String,
    pub detail: Value,
}

impl Refusal {
    pub(crate) fn new(status: StatusCode, message: impl Into<String>) -> Refusal {
        Refusal {
            status,
            stand_down: None,
            message: message.into(),
            detail: Value::Null,
        }
    }

    pub(crate) fn forbidden(message: impl Into<String>) -> Refusal {
        Refusal::new(StatusCode::FORBIDDEN, message)
    }

    pub(crate) fn invalid(message: impl Into<String>) -> Refusal {
        Refusal::new(StatusCode::BAD_REQUEST, message)
    }

    pub(crate) fn too_large(message: impl Into<String>) -> Refusal {
        Refusal::new(StatusCode::PAYLOAD_TOO_LARGE, message)
    }

    pub(crate) fn too_slow() -> Refusal {
        Refusal::new(
            StatusCode::REQUEST_TIMEOUT,
            "Nothing more arrived for a while, so nothing was done. Send it again.",
        )
    }

    pub(crate) fn cut_off() -> Refusal {
        Refusal::invalid("Not all of it arrived, so nothing was done. Send it again.")
    }

    /// The data folder or its database isn't what it was, so nothing can be done
    /// any more.
    pub(crate) fn moved() -> Refusal {
        Refusal::new(
            StatusCode::SERVICE_UNAVAILABLE,
            format!("{MOVED} So nothing was done, and the server stops. {PUT_BACK}"),
        )
    }

    /// A crash. What it said isn't passed on.
    pub(crate) fn crashed() -> Refusal {
        Refusal::new(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Something went wrong inside Nonlinear, and it carries on. Look whether what you \
             asked for was done before you ask again.",
        )
    }

    /// A call that can't be read, or that this server doesn't know. The reason
    /// names what it doesn't know, however long that is.
    pub(crate) fn unreadable(why: &serde_json::Error) -> Refusal {
        Refusal {
            detail: json!({ "why": given_back(&why.to_string()) }),
            ..Refusal::invalid(
                "Nonlinear can't read that call. The server may be older than the command that \
                 sent it. Stop the server, with Ctrl-C where it runs, and start \
                 `nonlinear-server` again from the same version as the command.",
            )
        }
    }
}

impl From<CoreError> for Refusal {
    fn from(error: CoreError) -> Self {
        match error {
            CoreError::StandDown {
                code,
                message,
                detail,
            } => Refusal {
                status: StatusCode::CONFLICT,
                stand_down: Some(code.name()),
                message,
                detail,
            },
            CoreError::NotFound(message) => Refusal::new(StatusCode::NOT_FOUND, message),
            CoreError::Invalid(message) => Refusal::invalid(message),
            CoreError::Forbidden(message) => Refusal::forbidden(message),
            CoreError::Internal(message) => {
                Refusal::new(StatusCode::INTERNAL_SERVER_ERROR, message)
            }
        }
    }
}
