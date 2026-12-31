//! Read a practice copy from Linear. Only the caller knows where it will be kept.

mod ask;
mod fetch;
mod kinds;
mod people;
mod queries;
pub mod report;
#[cfg(feature = "testing")]
pub mod stand_in;
mod text;
mod translate;

pub use ask::key::{Keys, Secret};
pub use ask::{Linear, Stop};
pub use fetch::{Fetched, Hidden, Progress, Team, Who};

pub use kinds::{Kind, Mark, Page, Pages, Raw, RawRead};
#[cfg(feature = "testing")]
pub use stand_in::memory::Memory;
pub use translate::{
    Choices, Odd, PersonId, StatusKind, Translated, suggest, translate, translate_until,
    translate_with_files,
};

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
    #[error("Linear has asked us to wait. Try again later.")]
    Limited,
    #[error("This key can't read that list. Try a key with access to it.")]
    Hidden,
    /// The place for keys supplies its own words for the owner.
    #[error("{0}")]
    Storage(String),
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
    #[error("This file is too big to copy. Open its link in Linear.")]
    FileTooLarge,
    #[error("This file is gone or the key can't read it. Check it in Linear.")]
    Gone,
    #[error("Linear sent the file to another address. Open its link in Linear to check it.")]
    Redirect,
    #[error("The file couldn't be saved. Check the space on the disk and try again.")]
    Disk,
    #[error("This build could log the key. Use a build without detailed network logging.")]
    Logging,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn logging_on_the_worker_or_started_during_a_request_cannot_show_secrets() {
        use std::sync::Mutex;

        struct Logs(Mutex<String>);
        impl log::Log for Logs {
            fn enabled(&self, _: &log::Metadata) -> bool {
                std::thread::current().name().is_none()
            }
            fn log(&self, record: &log::Record) {
                if self.enabled(record.metadata()) {
                    self.0.lock().unwrap().push_str(&record.args().to_string());
                }
            }
            fn flush(&self) {}
        }
        static LOGS: Logs = Logs(Mutex::new(String::new()));
        log::set_logger(&LOGS).unwrap();
        let server = stand_in::Server::new(|r| {
            if r.path == "/file" {
                log::set_max_level(log::LevelFilter::Debug);
                stand_in::Reply::text(200, "ok").header("Server", "private-words")
            } else {
                r.sample(0, 0, 0)
            }
        })
        .unwrap();
        let linear = server.linear();
        log::set_max_level(log::LevelFilter::Trace);
        linear.who(&Stop::default()).unwrap();
        // The trace prints the key in rows of sixteen bytes.
        let traced = {
            let logs = LOGS.0.lock().unwrap();
            let (start, end) = stand_in::KEY.split_at(stand_in::KEY.len() / 2);
            logs.contains(start) || logs.contains(end)
        };
        log::set_max_level(log::LevelFilter::Info);
        linear
            .file(&server.url("/file"), &mut Vec::new(), &Stop::default())
            .unwrap();
        let echoed = LOGS.0.lock().unwrap().contains("private-words");
        assert_eq!((traced, echoed), (false, false));
    }
}
