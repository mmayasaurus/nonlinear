//! What a start found about the run before it, and how the owner is told.
//!
//! There are two notices: one that Nonlinear was cut off the last time, and one that the
//! newest work may be missing. A newer one takes the place of an older one of its kind. The
//! first says the same each time, so one that is open stays. The second is about other work
//! each time, so the newer one has a time of its own, and says how often it was and when
//! else. It also takes the place of the first, but never the other way round: that there is
//! a copy now says nothing about what was gone before. Otherwise each stays until the owner
//! closes it.

use std::sync::atomic::Ordering;

use jiff::tz::TimeZone;
use jiff::{Timestamp, ZonedDateTime};
use serde::{Deserialize, Serialize};

use crate::asks::add_notice_of;
use crate::backup_notices::{About, is_told, over, raise, told_anew, told_otherwise};
use crate::before_start::is_explained;
use crate::store::SYSTEM;
use crate::to_tell::{Kept, ToTell, forget, written_down};
use crate::{CoreError, Ms, Store};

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
    /// Each time that the newest work may be missing, if the owner has to be told, the newest
    /// last: this start found it, or an earlier one that couldn't tell it any more.
    pub to_tell: Vec<ToTell>,
    /// Why that couldn't be written down, for a log. The next start doesn't know of it then,
    /// if this one is refused.
    pub not_noted: Option<String>,
    /// A different database left these chat folders to be removed.
    pub kept_chat_folders: Vec<i64>,
}

impl Found {
    /// Whether this start itself found that the newest work may be missing.
    pub fn is_missing_something(&self) -> bool {
        self.log.is_missing_something()
    }

    /// Whether the last run was cut off in a way that the owner hears of.
    fn says_so_of_the_last_run(&self) -> bool {
        self.cut_off && self.log != LastLog::None
    }
}

/// What there was of the log of the run before.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LastLog {
    /// None, and nothing that says that there should be one.
    #[default]
    None,
    /// It had something in it, and nothing says that there should be more.
    Whole,
    /// It had something in it, but SQLite couldn't say how much of it can be read, because
    /// another program was just using it.
    NotCounted,
    /// SQLite's index counts more than can be read from it, so the newest work may be
    /// missing. A log of which only a part is left ends too early, and so does an older one.
    /// Behind an entry that is damaged SQLite reads nothing either.
    NotWhole,
    /// It was gone or empty after a run that was cut off, so the newest work may be missing.
    Gone,
}

impl LastLog {
    pub(crate) fn is_missing_something(self) -> bool {
        matches!(self, LastLog::NotWhole | LastLog::Gone)
    }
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
const NEXT_TIME: &str = "So that a copy works the next time, check that no other program has \
                         Nonlinear's database open, that the disk has free space, that you're \
                         allowed to change Nonlinear's data folder, and that before-start in \
                         there is an ordinary folder.";

/// That Nonlinear was cut off the last time it ran. `explained` says whether the text beside
/// the copies is there.
fn last_time(found: &Found, explained: bool) -> String {
    let About { what, advice, .. } = LAST_TIME;
    let what = format!("{what} The database is in order");
    if matches!(found.copy, Some(Ok(_))) {
        let how = if explained {
            ", and READ ME.txt in it says how to use that"
        } else {
            ""
        };
        format!(
            "{what}. {advice} If somebody did, the folder before-start in there has the database \
             as it was before each start like this one{how}."
        )
    } else {
        let how = if explained {
            ", and READ ME.txt in there says how to use it"
        } else {
            ""
        };
        format!(
            "{what}, but it couldn't be copied before it was used again. {advice} If somebody \
             swapped nonlinear.db, something is missing, and the right one turns up, stop \
             Nonlinear, move nonlinear.db, nonlinear.db-wal, nonlinear.db-shm and stopped out of the data \
             folder, keep them, and put the right nonlinear.db there alone. {NEXT_TIME} What is in \
             it already is from earlier starts{how}."
        )
    }
}

/// That the newest work may be missing. `before` is when else that was since the owner closed
/// such a notice, the newest first.
///
/// Neither notice names a copy. The right one is from the first start after a file was
/// swapped, and nobody here knows which that is: after one more cut-off run, the newest is
/// another one. The text beside the copies says how to find it, and how to use it.
fn may_be_missing(told: &ToTell, before: &[Ms], explained: bool, here: &Here) -> String {
    let About { what, .. } = MAY_BE_MISSING;
    let again = again(before.len() + 1);
    let log = match told.log {
        LastLog::NotWhole => "the end of its log nonlinear.db-wal was missing or couldn't be read",
        // The last program that closes the database puts all of the log into it.
        LastLog::Gone => {
            "its log nonlinear.db-wal was gone or empty. This is also said if another program has \
             opened the database since Nonlinear was cut off"
        }
        _ => "something was wrong with its log nonlinear.db-wal",
    };
    let look = look_for(before, here);
    let then = match told.copy {
        Kept::As(_) if explained => ": the database has changed since. READ ME.txt in the folder \
             before-start in Nonlinear's data folder says how to put it together with the \
             database as it was before that start."
            .into(),
        Kept::As(_) => ", but keep it: the database has changed since. The folder before-start in \
             Nonlinear's data folder has the database as it was before that start."
            .into(),
        Kept::No => {
            // The older notice may have pointed there, and this one takes its place.
            let others = if explained && !before.is_empty() {
                " If one from an earlier time turns up, READ ME.txt in there says how to use it."
            } else {
                ""
            };
            format!(
                ", but keep it: the database has changed since, and it couldn't be copied before \
                 that start. {NEXT_TIME} What is in it already is from earlier starts and doesn't \
                 fit that file.{others}"
            )
        }
        Kept::Unknown => {
            let how = if explained {
                ", and READ ME.txt in there says how to use it"
            } else {
                ""
            };
            format!(
                ", but keep it: the database has changed since. If there is a copy from before \
                 that start, it is in the folder before-start in Nonlinear's data folder{how}."
            )
        }
    };
    format!(
        "{what}{again} When it was started again, {log}. The database is in order. {look} If the \
         right file turns up, don't put it back{then}"
    )
}

/// How many of the earlier times are named, besides the first.
const NAMED: usize = 3;

/// What the owner has to look for. The first time is always named, however often it was: it
/// may be the only one at which something was really lost.
fn look_for(before: &[Ms], here: &Here) -> String {
    let Some(first) = before.last() else {
        return MAY_BE_MISSING.advice.into();
    };
    let named: Vec<_> = before.iter().take(NAMED).map(|at| here.on(*at)).collect();
    let and_first = match before.len() - named.len() {
        0 => String::new(),
        1 => format!(", and once before that, {}", here.on(*first)),
        more => format!(", and {more} times before that, first {}", here.on(*first)),
    };
    let named = match named.split_last() {
        Some((last, more)) if !more.is_empty() => format!("{} and {last}", more.join(", ")),
        _ => named.concat(),
    };
    format!("It also happened {named}{and_first}. Look for what was done last before each of them.")
}

/// Says when something was, as seen from one moment in one time zone.
struct Here {
    now: Ms,
    zone: TimeZone,
}

impl Here {
    /// Such as `on 24 December at 10:12`, with the year after the month if that isn't this
    /// one.
    fn on(&self, at: Ms) -> String {
        let Some(at) = self.zoned(at) else {
            return "at an unknown time".into();
        };
        let form = match self.zoned(self.now) {
            Some(now) if now.year() == at.year() => "on %-d %B at %H:%M",
            _ => "on %-d %B %Y at %H:%M",
        };
        at.strftime(form).to_string()
    }

    /// The same for behind "from": `today at 10:12`, or `24 December at 10:12`.
    fn from(&self, at: Ms) -> String {
        let is_today = |at: ZonedDateTime| {
            let now = self.zoned(self.now);
            now.is_some_and(|now| now.date() == at.date())
        };
        let on = self.on(at);
        let (Some(at), Some(day)) = (self.zoned(at), on.strip_prefix("on ")) else {
            return "an unknown time".into();
        };
        if is_today(at.clone()) {
            at.strftime("today at %H:%M").to_string()
        } else {
            day.into()
        }
    }

    /// Nothing if it is further away than any calendar goes.
    fn zoned(&self, at: Ms) -> Option<ZonedDateTime> {
        let at = Timestamp::from_millisecond(at).ok()?;
        Some(at.to_zoned_datetime(self.zone.clone()))
    }
}

/// When something was, as this computer's clock and time zone have it now, such as `today at 10:12`
/// or `24 December at 10:12`. For words like "The newest backup is from".
pub fn from_when(at: Ms, now: Ms) -> String {
    let zone = TimeZone::system();
    Here { now, zone }.from(at)
}

/// How often it was, for in the notice. Nothing the first time.
fn again(times: usize) -> String {
    let word = match times {
        ..2 => return String::new(),
        2 => "second".into(),
        3 => "third".into(),
        4 => "fourth".into(),
        _ => {
            let end = match (times % 100, times % 10) {
                (11..=13, _) => "th",
                (_, 1) => "st",
                (_, 2) => "nd",
                (_, 3) => "rd",
                _ => "th",
            };
            format!("{times}{end}")
        }
    };
    format!(" This is the {word} time since you last closed this notice.")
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
        let found = &self.found;
        if found.to_tell.is_empty() && !found.says_so_of_the_last_run() {
            return Ok(());
        }
        let explained = is_explained(&self.home.dir);
        self.write(&SYSTEM, "cut_off", &(), |tx| {
            // What was told stays written down until its notice is in the database itself.
            // The time tells which that is.
            let mut untold = Vec::new();
            for missing in &found.to_tell {
                if !is_told(tx, MAY_BE_MISSING.what, missing.at)? {
                    untold.push(missing);
                }
            }
            if untold.is_empty() {
                if !found.says_so_of_the_last_run() {
                    return Ok(());
                }
                over(tx, &LAST_TIME)?;
                return raise(tx, &LAST_TIME, &last_time(found, explained));
            }
            over(tx, &MAY_BE_MISSING)?;
            // That was about a run before the last one.
            told_otherwise(tx, &LAST_TIME)?;
            let (now, zone) = (tx.now, TimeZone::system());
            let here = Here { now, zone };
            // Each of them, although the next one closes it at once: later notices go by
            // these to say how often it was, and when.
            for missing in untold {
                let before = told_anew(tx, &MAY_BE_MISSING)?;
                let said = may_be_missing(missing, &before, explained, &here);
                add_notice_of(tx, &said, missing.at)?;
            }
            Ok(())
        })?;
        self.told.store(true, Ordering::SeqCst);
        Ok(())
    }

    /// Once the owner has been told that work may be missing, nothing needs to remember it
    /// any more. If this fails, it is tried again, also by the next start.
    ///
    /// Not before the notice is in the database itself. Until then it is only in the log,
    /// which can get lost like the one that the notice is about. If somebody who reads keeps
    /// it out of the database, this does nothing yet, so it can be tried again and again.
    pub fn forget_what_was_told(&self) -> Result<(), CoreError> {
        if self.found.to_tell.is_empty() || !self.told.load(Ordering::SeqCst) {
            return Ok(());
        }
        let Some(note) = written_down(&self.home) else {
            return Ok(());
        };
        if self.fold_in_at_once()? {
            forget(&self.home, &note).map_err(|why| CoreError::Internal(why.to_string()))?;
        }
        Ok(())
    }
}

#[cfg(test)]
#[path = "cut_off_tests.rs"]
mod cut_off_tests;
