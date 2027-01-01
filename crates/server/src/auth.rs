//! Who is asking, from where, and whether they may have what is at that address.
//! `judge` is the only place that says so.

use std::fmt;

use axum::http::header::{AUTHORIZATION, HOST, ORIGIN, REFERER};
use axum::http::request::Parts;
use axum::http::{HeaderMap, HeaderName, Method, StatusCode};
use nonlinear_core::{Actor, UNKNOWN_KEY};

use crate::call::Needs;
use crate::pages;
use crate::refusal::Refusal;

/// Whose key came with a call. There is no way to be Nonlinear itself.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Caller {
    /// Nonlinear's own window, which is the owner with the Mac at hand.
    Window,
    Quick,
    /// The owner's key in a file, which only a test copy has.
    Owner,
    /// May look, and change nothing.
    ReadOnly,
    Crew(i64),
    /// The number of a retired key, never a crew member's number.
    Companion(i64),
}

impl Caller {
    pub(crate) fn actor(self) -> Actor {
        match self {
            Caller::Window | Caller::Quick | Caller::Owner => Actor::Owner,
            Caller::ReadOnly | Caller::Companion(_) => Actor::ReadOnly,
            Caller::Crew(id) => Actor::Crew(id),
        }
    }

    pub(crate) fn is_a_window(self) -> bool {
        matches!(self, Caller::Window | Caller::Quick)
    }
}

impl fmt::Display for Caller {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        match self {
            Caller::Window => f.write_str("window"),
            Caller::Quick => f.write_str("quick add"),
            Caller::Owner => f.write_str("owner"),
            Caller::ReadOnly => f.write_str("read only"),
            Caller::Companion(_) => f.write_str("companion"),
            Caller::Crew(id) => write!(f, "crew {id}"),
        }
    }
}

/// What a request is for, going by the path as it was sent. Nothing in it is decoded or
/// tidied up, so no two ways of writing one address can be judged differently.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Address<'a> {
    Health,
    Call,
    SaveFile,
    /// By its hash.
    FetchFile(&'a str),
    /// What changed, as it happens.
    Changes,
    Folder(&'a str),
    Words,
    /// The page. Every screen has an address of its own, and the same file is there.
    Page,
    /// The empty page that a screen on a canvas is shown in.
    Frame,
    /// A file that the page is made of, by its name under `/assets/`.
    Asset(&'a str),
    /// Nothing is there, where programs ask.
    NoCall,
    /// Nothing is there, where a page could be.
    NoPage,
}

impl<'a> Address<'a> {
    /// Without a window there is no page either.
    pub(crate) fn of(path: &'a str, has_window: bool) -> Address<'a> {
        match path {
            "/v1/health" => return Address::Health,
            "/v1/call" => return Address::Call,
            "/v1/blobs" => return Address::SaveFile,
            _ => {}
        }
        if let Some(sha) = path.strip_prefix("/v1/blobs/") {
            return Address::FetchFile(sha);
        }
        if has_window
            && let Some(n) = path
                .strip_prefix("/v1/folders/")
                .and_then(|p| p.strip_suffix("/live"))
            && n.len() == 64
            && n.bytes().all(|b| b.is_ascii_hexdigit())
        {
            return Address::Folder(n);
        }
        if !has_window || path == "/v1" || path.starts_with("/v1/") {
            return match path {
                "/v1/changes" if has_window => Address::Changes,
                "/v1/words" if has_window => Address::Words,
                _ => Address::NoCall,
            };
        }
        if pages::FRAMES.contains(&path) {
            return Address::Frame;
        }
        match path.strip_prefix("/assets/") {
            Some(name) if pages::is_a_file(name) => Address::Asset(name),
            None if pages::is_a_screen(path) => Address::Page,
            _ => Address::NoPage,
        }
    }

    /// What the log calls it, until it is known what a call is.
    pub(crate) fn name(self) -> &'static str {
        match self {
            Address::Health => "health",
            Address::Call => "call",
            Address::SaveFile => "save file",
            Address::FetchFile(_) => "fetch file",
            Address::Changes => "changes",
            Address::Folder(_) => "folder changes",
            Address::Words => "chat words",
            Address::Page => "page",
            Address::Frame => "frame of a screen",
            Address::Asset(_) => "part of the page",
            Address::NoCall | Address::NoPage => "unknown address",
        }
    }

    /// The one way of asking that it takes.
    pub(crate) fn method(self) -> Method {
        match self {
            Address::Call => Method::POST,
            Address::SaveFile => Method::PUT,
            Address::Health
            | Address::FetchFile(_)
            | Address::Changes
            | Address::Folder(_)
            | Address::Words
            | Address::Page
            | Address::Frame
            | Address::Asset(_)
            | Address::NoCall
            | Address::NoPage => Method::GET,
        }
    }

    /// What it does, which decides who may have it and whether a backup that is looked into
    /// has it. `None` is for those where nobody's rights matter, and for a call, which says
    /// it itself. An address that saves something never gives `None`.
    pub(crate) fn needs(self) -> Option<Needs> {
        match self {
            Address::SaveFile => Some(Needs::Works),
            Address::FetchFile(_) => Some(Needs::Looks),
            Address::Changes | Address::Words | Address::Folder(_) => Some(Needs::Shows),
            Address::Call => None,
            Address::Health | Address::Page | Address::Frame | Address::Asset(_) => None,
            Address::NoCall | Address::NoPage => None,
        }
    }

    /// Whether it matters whose key came along.
    pub(crate) fn needs_a_key(self) -> bool {
        match self {
            Address::Health
            | Address::Page
            | Address::Frame
            | Address::Asset(_)
            | Address::NoPage => false,
            Address::Call
            | Address::SaveFile
            | Address::FetchFile(_)
            | Address::Changes
            | Address::Folder(_)
            | Address::Words
            | Address::NoCall => true,
        }
    }
}

/// Which page a request comes from, if it comes from one.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Source {
    /// No browser sent it.
    Program,
    /// Our own page.
    OurPage,
    /// No page: the app, or the owner who typed the address.
    Typed,
    /// Any other page, and everything that can't be told.
    Elsewhere,
}

/// Why somebody can't have what they ask for.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum No {
    /// It is for programs, or for another page than the one that asks.
    WebPage,
    /// It needs a key that works.
    Key,
    /// It is only for the window.
    OnlyTheWindow,
    /// Nothing is there.
    Nothing,
}

/// Whether somebody may have what is at an address. Every request comes through here, and
/// what isn't allowed by name is refused: also a new address, until somebody has put it in.
///
/// It says nothing about what they may do there. That is `Address::needs`, and for a call
/// what the call itself needs.
pub(crate) fn judge(address: Address, from: Source, who: Option<Caller>) -> Result<(), No> {
    use Address::{
        Asset, Call, Changes, FetchFile, Folder, Frame, Health, NoCall, NoPage, Page, SaveFile,
        Words,
    };
    use Source::{Elsewhere, OurPage, Program, Typed};
    match (address, from, who) {
        // Whatever it asks for and whatever it brings along.
        (_, Elsewhere, _) => Err(No::WebPage),

        // These hold nothing private. A browser has to have them before it has a key.
        (Page | Frame | Asset(_), Program | OurPage | Typed, _) => Ok(()),
        (NoPage, Program | OurPage | Typed, _) => Err(No::Nothing),

        // For programs that look for the server.
        (Health, Program, _) => Ok(()),
        (Health, OurPage | Typed, _) => Err(No::WebPage),

        // From here on it needs a key, which no browser sends by itself.
        (_, Typed, _) => Err(No::WebPage),
        (_, _, None) => Err(No::Key),

        // The call itself checks the report and which run it came from.
        (Call, Program, Some(Caller::Companion(_))) => Ok(()),
        (_, _, Some(Caller::Companion(_))) => Err(No::Key),

        // The small window follows changes and loads the owner's fonts. It sends no files.
        (Call | Changes | FetchFile(_), OurPage | Program, Some(Caller::Quick)) => Ok(()),
        (_, _, Some(Caller::Quick)) => Err(No::OnlyTheWindow),

        // Our own page has the window's key. If it has another one, it isn't our page.
        (_, OurPage, Some(Caller::Owner | Caller::ReadOnly | Caller::Crew(_))) => Err(No::WebPage),

        (Call | SaveFile | FetchFile(_), OurPage, Some(Caller::Window)) => Ok(()),
        (Call | SaveFile | FetchFile(_), Program, Some(_)) => Ok(()),

        (Changes | Words | Folder(_), OurPage | Program, Some(Caller::Window)) => Ok(()),
        (
            Changes | Words | Folder(_),
            Program,
            Some(Caller::Owner | Caller::ReadOnly | Caller::Crew(_)),
        ) => Err(No::OnlyTheWindow),

        (NoCall, OurPage | Program, Some(_)) => Err(No::Nothing),
    }
}

/// Refuses whoever came under another name than our own. A page on the internet can give
/// this Mac a name of its own, which shows in `Host`.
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
    Ok(())
}

/// Which page sent this. Browsers say it in two headers that no page can change: `Origin`,
/// which they leave out when a page only looks at its own address, and `Sec-Fetch-Site`,
/// about whatever they load, for a page or for somebody who typed the address. Every one of
/// the two that is there has to say that it is ours.
pub(crate) fn from(headers: &HeaderMap, port: u16) -> Source {
    let said = |name: HeaderName| headers.contains_key(&name).then(|| only(headers, name));
    let site = said(HeaderName::from_static("sec-fetch-site"));
    let origin = said(ORIGIN);
    if (origin, site) == (None, None) {
        return Source::Program;
    }
    // This Mac has two names, and to a browser they are two addresses. Our page is at one.
    let here = format!("127.0.0.1:{port}");
    let expected = format!("http://{here}");
    let ours = origin.is_none_or(|origin| origin == Some(expected.as_str()));
    if !ours || only(headers, HOST) != Some(here.as_str()) {
        return Source::Elsewhere;
    }
    // Chromium says "none" also when another page has it fetch an address before anybody goes
    // there. Then it says which page that was, or that nobody has gone there yet.
    let early = headers.contains_key(REFERER) || headers.contains_key("sec-purpose");
    match (origin, site) {
        (_, Some(Some("same-origin"))) | (Some(_), None) => Source::OurPage,
        (None, Some(Some("none"))) if !early => Source::Typed,
        _ => Source::Elsewhere,
    }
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

pub(crate) fn unknown_key(from: Source) -> Refusal {
    Refusal::new(
        StatusCode::UNAUTHORIZED,
        match from {
            Source::OurPage => {
                "Nonlinear restarted. This window can no longer save changes. Copy your unsaved \
                 work, then close this window and open a new one."
            }
            Source::Program | Source::Typed | Source::Elsewhere => UNKNOWN_KEY,
        },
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

#[cfg(test)]
#[path = "auth_tests.rs"]
mod auth_tests;
