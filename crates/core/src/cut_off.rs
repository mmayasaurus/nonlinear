//! What a start found about the run before it, and how the owner is told.
//!
//! There are two notices: one that Nonlinear was cut off the last time, and one that the
//! newest work may be missing. A newer one takes the place of an older one of its kind. The
//! first says the same each time, so one that is open stays. The second is about other work
//! each time, so the newer one has a new time and says how often it was. It also takes the
//! place of the first, but never the other way round: that there is a copy now says nothing
//! about what was gone before. Otherwise each stays until the owner closes it.

use std::sync::atomic::Ordering;

use crate::asks::add_notice;
use crate::backup_notices::{About, over, raise, told_anew, told_otherwise};
use crate::store::SYSTEM;
use crate::{CoreError, Store};

/// What a start found in the data folder before it opened the database.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Found {
    /// Whether the run before this one was cut off, as far as anybody can tell.
    pub cut_off: bool,
    pub log: LastLog,
    /// The name that the copy of the database as it was before this start has in the data
    /// folder, or why there is none. That is for a log, and the data folder's path can be
    /// in it. Nothing if there was nothing to keep.
    pub copy: Option<Result<String, String>>,
    /// Why the text beside the copies isn't there, if it should be. Also for a log.
    pub no_text: Option<String>,
}

/// What there was of the log of the run before.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub enum LastLog {
    /// None, and nothing that says that there should be one.
    #[default]
    None,
    /// It had something in it, and nothing says that there should be more.
    Whole,
    /// SQLite's index counts more than can be read from it, so the newest work may be
    /// missing. A log of which only a part is left ends too early, and so does an older one.
    /// Behind an entry that is damaged SQLite reads nothing either.
    NotWhole,
    /// It was gone or empty after a run that was cut off, so the newest work may be missing.
    Gone,
}

const LAST_TIME: About = About {
    what: "Nonlinear was cut off the last time it ran.",
    advice: "If nobody changed anything in Nonlinear's data folder, there is nothing to do.",
    // Whatever the owner has closed was about an earlier time.
    quiet: None,
};

/// It can stay open for long, so nothing in it is about the last time.
const MAY_BE_MISSING: About = About {
    what: "Nonlinear was cut off, and the newest work may be missing.",
    advice: "Look whether what was done last before that is there.",
    quiet: None,
};

/// What to do about a copy that couldn't be made.
const NEXT_TIME: &str = "So that a copy works the next time, check that the disk has free space, \
                         that you're allowed to change Nonlinear's data folder, and that \
                         before-start in there is an ordinary folder.";

/// Which of the two the owner is told, if any.
fn notice(found: &Found) -> Option<&'static About> {
    match found.log {
        _ if !found.cut_off => None,
        LastLog::None => None,
        LastLog::Whole => Some(&LAST_TIME),
        LastLog::NotWhole | LastLog::Gone => Some(&MAY_BE_MISSING),
    }
}

/// What it says. That work may be missing may have been told before and still be open:
/// `times` says how often it was with this one.
///
/// Neither names a copy. The right one is from the first start after a file was swapped, and
/// nobody here knows which that is: after one more cut-off run, the newest is another one.
/// The text beside the copies says how to find it, and how to use it.
fn words(about: &About, found: &Found, times: u32) -> String {
    let copied = matches!(found.copy, Some(Ok(_)));
    let log = match found.log {
        LastLog::NotWhole => "the end of its log nonlinear.db-wal was missing or couldn't be read",
        // The last program that closes the database puts all of the log into it.
        _ => {
            "its log nonlinear.db-wal was gone or empty. This is also said if another program has \
             opened the database since Nonlinear was cut off"
        }
    };
    let About { what, advice, .. } = about;
    let again = again(times);
    match (found.log, copied) {
        (LastLog::Whole, true) => format!(
            "{what} The database is in order. {advice} If somebody did, the folder before-start \
             in there has the database as it was before each start like this one, and READ ME.txt \
             in it says how to use that."
        ),
        (LastLog::Whole, false) => format!(
            "{what} The database is in order, but it couldn't be copied before it was used \
             again. {advice} {NEXT_TIME} What is in it already is from earlier starts."
        ),
        (_, true) => format!(
            "{what}{again} When it was started again, {log}. The database is in order. {advice} If the \
             right file turns up, don't put it back: the database has changed since. READ ME.txt \
             in the folder before-start in Nonlinear's data folder says how to put it together \
             with the database as it was before that start."
        ),
        (_, false) => format!(
            "{what}{again} When it was started again, {log}. The database is in order. {advice} If the \
             right file turns up, don't put it back, but keep it: the database has changed \
             since, and it couldn't be copied before that start. {NEXT_TIME}"
        ),
    }
}

/// What stands before and after how often it was.
const AGAIN: (&str, &str) = (" This is the ", " time since you last closed this notice.");
const IN_WORDS: [(u32, &str); 3] = [(2, "second"), (3, "third"), (4, "fourth")];

/// How often it was, for in the notice. Nothing the first time.
fn again(times: u32) -> String {
    let (before, after) = AGAIN;
    let end = match (times % 100, times % 10) {
        _ if times < 2 => return String::new(),
        (11..=13, _) => "th",
        (_, 1) => "st",
        (_, 2) => "nd",
        (_, 3) => "rd",
        _ => "th",
    };
    match IN_WORDS.iter().find(|(number, _)| *number == times) {
        Some((_, word)) => format!("{before}{word}{after}"),
        None => format!("{before}{times}{end}{after}"),
    }
}

/// How often it was by what a notice says, which is the only place that has it.
fn times_in(notice: &str) -> u32 {
    let (before, after) = AGAIN;
    let times = notice.split_once(after).and_then(|(until, _)| {
        let (_, word) = until.rsplit_once(before)?;
        let in_words = IN_WORDS.iter().find(|(_, one)| *one == word);
        let digits = word.trim_end_matches(|one: char| !one.is_ascii_digit());
        in_words.map_or_else(|| digits.parse().ok(), |(number, _)| Some(*number))
    });
    times.unwrap_or(1)
}

impl Store {
    /// What the start found before it opened the database.
    pub fn found(&self) -> &Found {
        &self.found
    }

    /// Tells the owner, if the run before this one was cut off. Only to be called after
    /// the start has worked: the notice says that the database is in order.
    ///
    /// Once that has worked, it does nothing any more, so it can be tried again and again.
    pub fn tell_cut_off(&self) -> Result<(), CoreError> {
        if self.told.load(Ordering::SeqCst) {
            return Ok(());
        }
        let Some(about) = notice(&self.found) else {
            return Ok(());
        };
        self.write(&SYSTEM, "cut_off", &(), |tx| {
            over(tx, about)?;
            if about.what == LAST_TIME.what {
                return raise(tx, about, &words(about, &self.found, 1));
            }
            // That was about a run before the last one.
            told_otherwise(tx, &LAST_TIME)?;
            let before = told_anew(tx, about)?;
            let times = before.iter().map(|text| times_in(text)).sum::<u32>();
            add_notice(tx, &words(about, &self.found, times.saturating_add(1)))
        })?;
        self.told.store(true, Ordering::SeqCst);
        Ok(())
    }
}

#[cfg(test)]
#[path = "cut_off_tests.rs"]
mod cut_off_tests;
