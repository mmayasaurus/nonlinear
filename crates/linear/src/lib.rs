//! Read a practice copy from Linear. Only the caller knows where it will be kept.

mod ask;
mod fetch;
mod files;
mod key;
mod queries;
#[cfg(feature = "testing")]
pub mod stand_in;

pub use ask::{Linear, Stop};
pub use fetch::{Fetched, Kind, Mark, Page, Progress, Raw, Team, Who};
pub use key::{Key, Keys};

/// No server message, address, or underlying error may travel with an answer.
#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum Error {
    #[error("That Linear key doesn't work. Try a new key that can read the team.")]
    Key,
    #[error("This key can't see that team. Choose a team it can read or try another key.")]
    Team,
    #[error("This key can't read that list. Try a key with access to it.")]
    Hidden,
    #[error("The Mac couldn't use the Keychain. Unlock it and try again.")]
    Keychain,
    #[error("Linear didn't answer. Check the connection and continue the copy.")]
    Connection,
    #[error("Linear didn't send a whole page. Try continuing the copy.")]
    Answer,
    #[error("The copy stopped. Continue it when you like.")]
    Stopped,
    #[error("The page couldn't be saved. Check the space on the disk and try again.")]
    Save,
    #[error("That file isn't at Linear's file address. Check its link.")]
    Address,
    #[error("The file couldn't be copied. Check the link and the space on the disk.")]
    File,
    #[error("Turn off detailed network logging before using a Linear key.")]
    Logging,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_agent_never_uses_a_proxy_or_follows_a_redirect() {
        let client = Linear::new(Key::new("invented".into()).unwrap());
        assert!(client.agent.config().proxy().is_none());
        assert_eq!(client.agent.config().max_redirects(), 0);
    }

    #[test]
    fn only_the_uploads_host_over_https() {
        assert!(files::upload("https://uploads.linear.app/file?x=1").is_ok());
        for url in [
            "http://uploads.linear.app/file",
            "https://uploads.linear.app:8443/file",
            "https://uploads.linear.app@elsewhere.invalid/file",
            "https://elsewhere.invalid@uploads.linear.app/file",
            "https://uploads.linear.app.invalid/file",
            "https://elsewhere.invalid/uploads.linear.app",
            "https://uploads.linear.app./file",
            "//uploads.linear.app/file",
            "https://api.linear.app/graphql",
            "https://uploads.linear.app\\@elsewhere.invalid/file",
        ] {
            assert!(files::upload(url).is_err());
        }
    }

    #[test]
    fn logging_http_bytes_or_headers_stops_before_the_key_leaves() {
        struct Trace;
        impl log::Log for Trace {
            fn enabled(&self, _: &log::Metadata) -> bool {
                true
            }
            fn log(&self, _: &log::Record) {}
            fn flush(&self) {}
        }
        log::set_logger(&Trace).unwrap();
        log::set_max_level(log::LevelFilter::Trace);
        let server = stand_in::Server::new(|_| stand_in::Reply::Disconnect).unwrap();
        let linear = server.linear();
        assert!(matches!(linear.who(), Err(Error::Logging)));
        assert!(matches!(
            linear.file(&server.url("/file"), &mut Vec::new()),
            Err(Error::Logging)
        ));
        log::set_max_level(log::LevelFilter::Debug);
        assert!(matches!(linear.who(), Err(Error::Logging)));
        assert_eq!(server.calls(), 0);
    }
}
