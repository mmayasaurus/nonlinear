//! How a call is refused: a status, and words that say what to do next.

use axum::http::StatusCode;
use nonlinear_core::{CoreError, Moved, given_back};
use nonlinear_wire::CRASHED;
use serde_json::{Value, json};

use crate::auth::{Source, unknown_key};

/// Why a call didn't work.
#[derive(Debug)]
pub(crate) struct Refusal {
    pub status: StatusCode,
    pub stand_down: Option<&'static str>,
    pub message: String,
    pub detail: Value,
    /// No earlier try of the same request was carried out. See `ErrorBody`.
    pub nothing_done: bool,
}

impl Refusal {
    pub(crate) fn new(status: StatusCode, message: impl Into<String>) -> Refusal {
        Refusal {
            status,
            stand_down: None,
            message: message.into(),
            detail: Value::Null,
            nothing_done: false,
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
            "The transfer timed out. Nothing changed. Send the request again.",
        )
    }

    pub(crate) fn cut_off() -> Refusal {
        Refusal::invalid("The request was incomplete. Nothing changed. Send it again.")
    }

    /// The data folder, its database or the log of that isn't what it was, so
    /// nothing can be done any more.
    pub(crate) fn moved(moved: Moved) -> Refusal {
        let (what, then, advice) = (moved.what(), moved.then(), moved.advice());
        Refusal::new(
            StatusCode::SERVICE_UNAVAILABLE,
            format!("{what} So nothing was done, and the server {then}. {advice}"),
        )
    }

    /// A crash. What it said isn't passed on.
    pub(crate) fn crashed() -> Refusal {
        Refusal::new(StatusCode::INTERNAL_SERVER_ERROR, CRASHED)
    }

    /// A call that can't be read, or that this server doesn't know. The reason
    /// names what it doesn't know, however long that is.
    pub(crate) fn unreadable(why: &serde_json::Error) -> Refusal {
        Refusal {
            detail: json!({ "why": given_back(&why.to_string()) }),
            ..Refusal::invalid(
                "Nonlinear can't read that call. The server may be older than the command that \
                 sent it. Ask the owner to quit Nonlinear and open it again. Carry on with your work.",
            )
        }
    }
}

impl From<CoreError> for Refusal {
    fn from(error: CoreError) -> Self {
        let words = error.to_string();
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
                nothing_done: false,
            },
            // Another window was first. Whoever asked puts both texts together.
            CoreError::OtherDraft { key, now } => Refusal {
                status: StatusCode::CONFLICT,
                stand_down: None,
                message: words,
                detail: json!({ "draft": key, "now": now }),
                nothing_done: false,
            },
            // An answer that is older than the one that is there. Whoever answers again says that
            // they have seen this one.
            CoreError::AnsweredSince {
                folder,
                counts,
                answered_at,
            } => Refusal {
                status: StatusCode::CONFLICT,
                stand_down: None,
                message: words,
                detail: json!({ "folder": folder, "counts": counts, "answered_at": answered_at }),
                nothing_done: false,
            },
            // Nobody has to stand down. Whoever asked looks at what is there, and decides.
            // `changed` says which thing of the call it was, as the call named it. Not to be
            // taken for the list of the same name that an undo is refused with: that one has
            // no `field`.
            CoreError::Changed {
                what,
                field,
                now,
                asked,
            } => Refusal {
                status: StatusCode::CONFLICT,
                stand_down: None,
                message: words,
                detail: json!({ "what": what, "field": field, "now": now, "changed": asked }),
                nothing_done: false,
            },
            CoreError::SecondFolderChanged(shown) => Refusal {
                detail: json!({ "shown": shown }),
                ..Refusal::new(StatusCode::CONFLICT, words)
            },
            CoreError::AccountRenamed(shown) | CoreError::Unsent { shown, .. } => Refusal {
                status: StatusCode::CONFLICT,
                stand_down: None,
                message: words,
                detail: json!({ "shown": shown }),
                nothing_done: false,
            },
            CoreError::ChangedSince { changed, shown } => Refusal {
                status: StatusCode::CONFLICT,
                stand_down: None,
                message: words,
                detail: json!({ "changed": changed, "shown": shown }),
                nothing_done: false,
            },
            CoreError::LinkInTrash { id, event, title } => Refusal {
                detail: json!({ "link_in_trash": { "id": id.to_string(), "event": event, "title": title } }),
                ..Refusal::new(StatusCode::CONFLICT, words)
            },
            CoreError::Held { message, held } => Refusal {
                status: StatusCode::CONFLICT,
                stand_down: None,
                message,
                detail: json!({ "held": held }),
                nothing_done: false,
            },
            CoreError::NotFound(message) => Refusal::new(StatusCode::NOT_FOUND, message),
            CoreError::HiddenIssue { id, message } => Refusal {
                detail: json!({ "issue": id }),
                ..Refusal::new(StatusCode::NOT_FOUND, message)
            },
            CoreError::DamagedFile(message) => Refusal {
                status: StatusCode::CONFLICT,
                stand_down: None,
                message,
                detail: json!({ "damaged": true }),
                nothing_done: false,
            },
            CoreError::SignOnRequired(message) => Refusal {
                detail: json!({ "sign_on_required": true }),
                ..Refusal::invalid(message)
            },
            CoreError::InvalidField { field, message } => Refusal {
                detail: json!({ "invalid_field": field }),
                ..Refusal::invalid(message)
            },
            CoreError::DocsUncertain => Refusal {
                detail: json!({ "uncertain": true }),
                ..Refusal::invalid(words)
            },
            CoreError::Invalid(message)
            | CoreError::NotFolder { message, .. }
            | CoreError::CantUse { message, .. } => Refusal::invalid(message),
            CoreError::AccountFolderGone(message) => Refusal {
                detail: json!({ "account_folder_gone": true }),
                ..Refusal::invalid(message)
            },
            CoreError::AlreadyDone(message) => Refusal {
                detail: json!({ "done": true }),
                ..Refusal::invalid(message)
            },
            CoreError::Forbidden(message) => Refusal::forbidden(message),
            // The same as at the door, which they had passed.
            CoreError::UnknownKey => Refusal {
                detail: json!({"crew_gone":true}),
                ..unknown_key(Source::Program)
            },
            CoreError::Internal(message) | CoreError::InternalAfterRestore(message) => {
                Refusal::new(StatusCode::INTERNAL_SERVER_ERROR, message)
            }
            CoreError::Stopping | CoreError::GoingBack => {
                Refusal::new(StatusCode::SERVICE_UNAVAILABLE, words)
            }
        }
    }
}
