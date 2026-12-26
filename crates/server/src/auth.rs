//! Who is asking, and whether they are at the right door.

use std::fmt;

use axum::http::header::{AUTHORIZATION, HOST, ORIGIN};
use axum::http::request::Parts;
use axum::http::{HeaderMap, HeaderName, StatusCode};
use nonlinear_core::Actor;

use crate::refusal::Refusal;

/// Whose key came with a call. There is no way to be Nonlinear itself.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Caller {
    Owner,
    /// May look, and change nothing.
    ReadOnly,
    Crew(i64),
}

impl Caller {
    pub(crate) fn actor(self) -> Actor {
        match self {
            Caller::Owner => Actor::Owner,
            Caller::ReadOnly => Actor::ReadOnly,
            Caller::Crew(id) => Actor::Crew(id),
        }
    }
}

impl fmt::Display for Caller {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        match self {
            Caller::Owner => f.write_str("owner"),
            Caller::ReadOnly => f.write_str("read only"),
            Caller::Crew(id) => write!(f, "crew {id}"),
        }
    }
}

/// Refuses what a web page could have sent. A page can make a browser call this
/// Mac under a name of its own, which shows in `Host`, or say where it comes
/// from in `Origin`. Nonlinear has no page yet, so nothing with an origin is
/// from here.
pub(crate) fn at_the_right_door(request: &Parts, port: u16) -> Result<(), Refusal> {
    let ours = |name: &str| {
        name.rsplit_once(':').is_some_and(|(host, at)| {
            (host == "127.0.0.1" || host.eq_ignore_ascii_case("localhost"))
                && at == port.to_string()
        })
    };
    // Whoever writes the whole address into the first line names a host there too.
    let named = request.uri.authority().is_none_or(|at| ours(at.as_str()));
    if !named || !only(&request.headers, HOST).is_some_and(ours) {
        return Err(Refusal::forbidden(format!(
            "Nonlinear only answers to its own address on this Mac. Use http://127.0.0.1:{port}."
        )));
    }
    // Only browsers say the second, about whatever they load for a page or for
    // somebody who typed the address.
    let site = HeaderName::from_static("sec-fetch-site");
    if request.headers.contains_key(ORIGIN) || request.headers.contains_key(site) {
        return Err(Refusal::forbidden(
            "Nonlinear doesn't answer web pages. Use the command instead.",
        ));
    }
    Ok(())
}

/// The key that came with a call. It is only ever looked for in one place.
pub(crate) fn key(headers: &HeaderMap) -> Result<&str, Refusal> {
    let refuse = |message| Err(Refusal::new(StatusCode::UNAUTHORIZED, message));
    if !headers.contains_key(AUTHORIZATION) {
        return refuse("This needs a key, in the header \"Authorization: Bearer\".");
    }
    let key = only(headers, AUTHORIZATION)
        .and_then(|value| value.split_once(' '))
        .filter(|(kind, key)| kind.eq_ignore_ascii_case("bearer") && !key.is_empty());
    match key {
        Some((_, key)) => Ok(key),
        None => refuse("That isn't how a key is sent. Use one header \"Authorization: Bearer\"."),
    }
}

pub(crate) fn unknown_key() -> Refusal {
    Refusal::new(
        StatusCode::UNAUTHORIZED,
        "That key doesn't work any more, or never did. The ones that do are in the files \
         keys.json and read.key in Nonlinear's data folder.",
    )
}

/// The value of a header that has to be there exactly once, as plain text.
pub(crate) fn only(headers: &HeaderMap, name: HeaderName) -> Option<&str> {
    let mut all = headers.get_all(name).iter();
    match (all.next(), all.next()) {
        (Some(value), None) => value.to_str().ok(),
        _ => None,
    }
}
