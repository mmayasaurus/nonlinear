//! Read a practice copy from Linear. Only the caller knows where it will be kept.

mod ask;
mod fetch;
mod kinds;
mod queries;
#[cfg(feature = "testing")]
pub mod stand_in;

pub use ask::key::{Keychain, Keys, Secret};
pub use ask::{Linear, Stop};
pub use fetch::{Fetched, Hidden, Progress, Team, Who};

pub use kinds::{Kind, Mark, Page, Pages, Raw, RawRead};
#[cfg(feature = "testing")]
pub use stand_in::memory::Memory;

/// No server message, address, or underlying error may travel with an answer.
#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum Error {
    #[error("That Linear key doesn't work. Try a new key that can read the team.")]
    Key,
    #[error("This key can't see that team. Choose a team it can read or try another key.")]
    Team,
    #[error("This key can't see that team's {0}. Choose another team or try a key with access.")]
    TeamList(Kind),
    #[error("Linear refused the list of {0}. Check what the key can read.")]
    List(Kind),
    #[error("Linear refused the request. Check what the key can read.")]
    Refused,
    #[error("Linear has trouble at the moment. Try again later.")]
    Server,
    #[error("This key can't read that list. Try a key with access to it.")]
    Hidden,
    #[error("The Mac couldn't use the Keychain. Unlock it and try again.")]
    Keychain,
    #[error("Linear didn't answer. Check the connection and try again.")]
    Connection,
    #[error("Linear sent an incomplete page. Try again later.")]
    Answer,
    #[error("Linear sent more than the copy can read at once. Try a smaller selection.")]
    TooLarge,
    #[error("A record changed while it was being copied. Continue the copy.")]
    Changed,
    #[error("Choose the same teams to continue this copy.")]
    Selection,
    #[error("The copy stopped. Continue it when you like.")]
    Stopped,
    #[error("The page couldn't be saved. Check the space on the disk and try again.")]
    Save,
    #[error("That file isn't at Linear's file address. Check its link.")]
    Address,
    #[error("This file is gone or the key can't read it. Check it in Linear.")]
    Gone,
    #[error("Linear sent the file to another address. Open its link in Linear to check it.")]
    Redirect,
    #[error("The file couldn't be saved. Check the space on the disk and try again.")]
    Disk,
    #[error(
        "Detailed network logging could show the key. Ask whoever started the app to turn it off."
    )]
    Logging,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn logging_http_bytes_or_headers_stops_before_the_key_leaves() {
        struct Trace;
        impl log::Log for Trace {
            fn enabled(&self, _: &log::Metadata) -> bool {
                std::thread::current().name().is_some_and(|s| {
                    s.ends_with("logging_http_bytes_or_headers_stops_before_the_key_leaves")
                })
            }
            fn log(&self, _: &log::Record) {}
            fn flush(&self) {}
        }
        log::set_logger(&Trace).unwrap();
        log::set_max_level(log::LevelFilter::Trace);
        let server = stand_in::Server::new(|_| stand_in::Reply::Disconnect).unwrap();
        let linear = server.linear();
        assert!(matches!(linear.who(&Stop::default()), Err(Error::Logging)));
        assert!(matches!(
            linear.file(&server.url("/file"), &mut Vec::new(), &Stop::default()),
            Err(Error::Logging)
        ));
        log::set_max_level(log::LevelFilter::Debug);
        assert!(matches!(linear.who(&Stop::default()), Err(Error::Logging)));
        assert_eq!(server.calls(), 0);
    }
}
