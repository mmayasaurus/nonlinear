//! What the owner is told about backups. Each notice is there once while it is
//! open, and closes itself when there is nothing left to tell. Once the owner has
//! closed it, it stays away for a while, but only until that trouble is over: the
//! next one is new.

use std::collections::BTreeSet;

use jiff::Timestamp;
use jiff::tz::TimeZone;
use rusqlite::params;

use crate::asks::{add_notice, add_notice_of, close_notice, notice_over};
use crate::backup_files::Lacking;
use crate::error::{IN_THE_APP, ToGoBackTo, go_on_from};
use crate::{CoreError, Ms, Tx};

pub(crate) const DAY: Ms = 24 * 60 * 60_000;

/// One thing that can need telling. Nothing in the text may change from hour to
/// hour, or each hour would bring a new one.
pub(crate) struct About {
    /// The first sentence, which is what tells it from the others.
    pub what: &'static str,
    /// What to do about it.
    pub advice: &'static str,
    /// How long it stays away after the owner has closed it, if it goes on. For
    /// good if there is nothing here.
    pub quiet: Option<Ms>,
}

pub(crate) const FAILED: About = About {
    what: "The last backup didn't work.",
    advice: "Free up some space on the disk, and check that you're allowed to change the folder \
             \"backups\" in Nonlinear's data folder and what is in it.",
    quiet: Some(DAY),
};

/// In place of `FAILED`, when it is the database that is wrong.
pub(crate) const DAMAGED: About = About {
    what: "Nonlinear's database is damaged, so it can't be backed up.",
    advice: "Stop work now, so that nothing more is lost.",
    quiet: Some(DAY),
};

/// Only for when there is one.
const STILL_THERE: &str = "Your earlier backups are still there.";

pub(crate) const UNREACHABLE: About = About {
    what: "The second backup folder can't be reached.",
    advice: "Connect the disk it's on. If it is connected, check that it has free space and that \
             you're allowed to change the folder, or choose another folder. The backups on this \
             Mac still work.",
    quiet: Some(DAY),
};

// A dismissal lasts until a copy works or another place is chosen. A fault on
// a disk that is there has different advice and still needs to be heard.
pub(crate) const AWAY: About = About {
    advice: "Check the disk and connect it again, or choose another folder. The backups on this Mac still work.",
    quiet: None,
    ..UNREACHABLE
};

/// One notice for as long as the disk doesn't answer, whatever the owner does with it.
pub(crate) const SILENT: About = About {
    advice: "The disk it's on doesn't answer. Take it off the Mac and connect it again. If that \
             doesn't help, restart the Mac, or choose another folder. The backups on this Mac \
             still work.",
    quiet: None,
    ..UNREACHABLE
};

/// A later copy can fix the folder, but it won't copy this backup again.
pub(crate) fn second_about(number: u32) -> String {
    let which = if number == 1 {
        String::new()
    } else {
        format!(" (folder ending in -{number})")
    };
    format!("The backup made just before going back{which} is from")
}

pub(crate) fn missed_second(tx: &Tx, backup: (Ms, u32), advice: &str) -> Result<(), CoreError> {
    second_notice(
        tx,
        backup,
        &format!("It wasn't copied to the second folder. {advice}"),
    )
}

pub(crate) fn second_notice(
    tx: &Tx,
    (at, number): (Ms, u32),
    outcome: &str,
) -> Result<(), CoreError> {
    Lacking::set_pending(tx, None)?;
    let about = second_about(number);
    if is_told(tx, &about, at)? {
        return Ok(());
    }
    // This notice can stay open for days, so don't say "today".
    let when = Timestamp::from_millisecond(at)
        .map(|time| {
            time.to_zoned_datetime(TimeZone::system())
                .strftime("%-d %B %Y at %H:%M:%S")
                .to_string()
        })
        .unwrap_or_else(|_| "an unknown time".into());
    let text = format!("{about} {when}. {outcome} Keep the backup on this Mac.");
    add_notice_of(tx, &text, at)
}

pub(crate) const NO_SECOND: About = About {
    what: "There's no second backup folder yet, so your backups are only on this Mac.",
    advice: "Choose a folder on another disk, or one that is copied to the internet by itself. \
             Then your work is safe even if this Mac is lost.",
    quiet: Some(7 * DAY),
};

pub(crate) const NOT_PUT_BACK: About = About {
    what: "Nonlinear couldn't put back these files from a backup.",
    advice: "Keep the backup. Check that there's room on the disk and that Nonlinear can write \
             in the folder \"files\", then back up again.",
    // They have heard which files these are.
    quiet: None,
};

pub(crate) const NOT_COPIED: About = About {
    what: "Some attached files couldn't be copied into the last backup.",
    advice: "If it's all of them, check that the folder \"files\" in Nonlinear's data folder is \
             there, that it's a real folder and not a link, and that you're allowed to open it. \
             No good copy was found for these files. If you still have the originals, attach \
             them again.",
    // What is lost stays lost, and the owner has seen which files they are.
    quiet: None,
};

/// Whether the second backup folder was looked into for a good copy.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum LookedThere {
    /// None is chosen.
    NoFolder,
    Yes,
    /// Its disk is away, or doesn't answer, or another copy is still being made there.
    No,
}

impl LookedThere {
    /// The advice of `NOT_COPIED`, with what is true about the copies.
    pub(crate) fn advice(self) -> String {
        let found = "No good copy was found for these files.";
        let so = match self {
            LookedThere::NoFolder => return NOT_COPIED.advice.into(),
            LookedThere::Yes => "No good copy was found in either backup folder.",
            LookedThere::No => {
                "No good copy was found on this Mac, and the second backup folder couldn't be \
                 looked at. Connect its disk if it isn't connected. The next backup looks there \
                 by itself."
            }
        };
        NOT_COPIED.advice.replace(found, so)
    }
}

/// For while the newest backups are so far from those before that the clock can be wrong.
pub(crate) const JUMPED: About = About {
    what: "Nonlinear takes no old backups away for now.",
    advice: "More than a month lies between the newest backups and the ones before them. If this \
             Mac was off for so long, there is nothing to do: once there are two days of new \
             backups, old ones go again as usual. If the Mac's clock is wrong, set it right, \
             because Nonlinear would soon take all the earlier backups for old ones.",
    quiet: Some(7 * DAY),
};

impl About {
    pub(crate) fn text(&self) -> String {
        format!("{} {}", self.what, self.advice)
    }

    /// The text about a backup that there isn't. `earlier` says whether there is
    /// one already.
    pub(crate) fn with_earlier(&self, earlier: bool) -> String {
        if earlier {
            format!("{} {STILL_THERE}", self.text())
        } else {
            self.text()
        }
    }

    /// With the files it is about, each on a line of its own, and what to do about them.
    pub(crate) fn listing_with(&self, files: &str, advice: &str) -> String {
        format!("{} Missing or damaged:\n{files}\n{advice}", self.what)
    }
}

/// The text of `DAMAGED`. Whoever still has the right file needs nothing else. With a backup
/// there, the app's own way to go back comes first, and the way by hand stays below it: it is
/// what is left if Nonlinear doesn't start any more. Without one, everybody stops Nonlinear
/// first. While it runs it can often still show what isn't damaged, and whoever has nothing
/// to go back to may be looking at that for the last time.
pub(crate) fn damaged(there: ToGoBackTo) -> String {
    let place = if there.has_steps() {
        "in Nonlinear's data folder, "
    } else {
        ""
    };
    let by_hand = go_on_from(there);
    if there.backup {
        return format!(
            "{} If somebody replaced nonlinear.db and you still have the right one, stop \
             Nonlinear and put that in its place, alone. Otherwise go back to a backup: \
             {IN_THE_APP} If Nonlinear doesn't start any more, or if that doesn't work, do it by \
             hand: stop Nonlinear, then {place}{by_hand} {STILL_THERE}",
            DAMAGED.text()
        );
    }
    let look = if there.copy {
        ""
    } else {
        "Once you stop Nonlinear, it may not start again, so if you still see something in it \
         that you need, copy that out first. "
    };
    format!(
        "{} {look}Then stop Nonlinear. If somebody replaced nonlinear.db and you still have the \
         right one, put that in its place, alone. Otherwise, {place}{by_hand}",
        DAMAGED.text()
    )
}

/// Tells the owner, unless they are being told already or have heard it lately.
/// One that is open with another text says something that is no longer so.
pub(crate) fn raise(tx: &Tx, about: &About, text: &str) -> Result<(), CoreError> {
    let mut told = false;
    for (id, open) in notices(tx, about, OPEN)? {
        // One open warning already covers the second folder, even if a disk
        // that was missing now answers but still cannot take a copy.
        if open == text || about.what == UNREACHABLE.what {
            told = true;
        } else {
            close_notice(tx, id, "This no longer applies.")?;
        }
    }
    if told || heard(tx, text, about.quiet)? {
        return Ok(());
    }
    add_notice(tx, text)
}

/// The same for something that the owner hears of once, however often they look: again only if
/// something about it `is_new`. One that is still open is always kept true.
pub(crate) fn raise_once(
    tx: &Tx,
    about: &About,
    text: &str,
    is_new: bool,
) -> Result<(), CoreError> {
    if is_new {
        // What the owner has heard of were others.
        over(tx, about)?;
    } else if notices(tx, about, OPEN)?.is_empty() {
        return Ok(());
    }
    raise(tx, about, text)
}

/// Closes what is open about this, because it is told in another way now.
pub(crate) fn told_otherwise(tx: &Tx, about: &About) -> Result<(), CoreError> {
    close(tx, about, "This no longer applies.")
}

/// What closes a notice when it has happened once more.
pub(crate) const NEWER: &str = "A newer notice takes the place of this one.";

/// Closes older open notices starting with `prefix` whose listed files are all covered by
/// `new_text`. Notices that list additional files or that were truncated stay open.
pub(crate) fn close_covered(tx: &Tx, prefix: &str, new_text: &str) -> Result<(), CoreError> {
    let Some(covered) = listed_files(new_text) else {
        return Ok(());
    };
    let mut found = tx.conn.prepare(
        "SELECT id, question FROM asks
         WHERE closed_at IS NULL AND issue_id IS NULL AND crew_id IS NULL
           AND substr(question, 1, length(?1)) = ?1",
    )?;
    let rows: Vec<(i64, String)> = found
        .query_map([prefix], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?;
    for (id, open) in rows {
        if listed_files(&open).is_some_and(|older| older.is_subset(&covered)) {
            close_notice(tx, id, NEWER)?;
        }
    }
    Ok(())
}

fn listed_files(notice: &str) -> Option<BTreeSet<&str>> {
    let mut files = BTreeSet::new();
    for line in notice.lines() {
        if line.starts_with("And ") && line.ends_with(" more.") {
            return None;
        }
        if line.starts_with("> ") {
            files.insert(line);
        }
    }
    (!files.is_empty()).then_some(files)
}

/// The same, because it has happened once more and a newer notice says so. Gives back when
/// each of those was that the owner hasn't closed themselves, the newest first. One that they
/// have closed says that they knew of everything before it.
pub(crate) fn told_anew(tx: &Tx, about: &About) -> Result<Vec<Ms>, CoreError> {
    close(tx, about, NEWER)?;
    let mut all = tx.conn.prepare(
        "SELECT asked_at, answer FROM asks
         WHERE issue_id IS NULL AND crew_id IS NULL
           AND substr(question, 1, length(?1)) = ?1
         ORDER BY id DESC",
    )?;
    let mut all = all.query([about.what])?;
    let mut times = Vec::new();
    while let Some(row) = all.next()? {
        let answer: Option<String> = row.get(1)?;
        if answer.as_deref() != Some(NEWER) {
            break;
        }
        times.push(row.get(0)?);
    }
    Ok(times)
}

/// Whether there is a notice about this from that time already, whatever has become of it.
pub(crate) fn is_told(tx: &Tx, what: &str, at: Ms) -> Result<bool, CoreError> {
    Ok(tx.conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM asks
             WHERE issue_id IS NULL AND crew_id IS NULL
               AND substr(question, 1, length(?1)) = ?1 AND asked_at = ?2)",
        params![what, at],
        |r| r.get(0),
    )?)
}

/// Closes what is open about this, because a backup worked, and with that the
/// trouble is over.
pub(crate) fn works_again(tx: &Tx, about: &About) -> Result<(), CoreError> {
    close(tx, about, "This works again.")?;
    over(tx, about)
}

/// The same, because something else was chosen.
pub(crate) fn no_longer_applies(tx: &Tx, about: &About) -> Result<(), CoreError> {
    close(tx, about, "This no longer applies.")?;
    over(tx, about)
}

/// What the owner closed about this until now is no longer what they have heard.
/// Leaves a row in the history only if there was something.
pub(crate) fn over(tx: &Tx, about: &About) -> Result<(), CoreError> {
    for (id, _) in notices(tx, about, "closed_at IS NOT NULL AND told_at IS NULL")? {
        notice_over(tx, id)?;
    }
    Ok(())
}

fn close(tx: &Tx, about: &About, answer: &'static str) -> Result<(), CoreError> {
    for (id, _) in notices(tx, about, OPEN)? {
        close_notice(tx, id, answer)?;
    }
    Ok(())
}

const OPEN: &str = "closed_at IS NULL";

/// The notices about this that fit a condition: their numbers and texts.
fn notices(
    tx: &Tx,
    about: &About,
    condition: &'static str,
) -> Result<Vec<(i64, String)>, CoreError> {
    let mut found = tx.conn.prepare(&format!(
        "SELECT id, question FROM asks
         WHERE {condition} AND issue_id IS NULL AND crew_id IS NULL
           AND substr(question, 1, length(?1)) = ?1"
    ))?;
    let rows = found.query_map([about.what], |r| Ok((r.get(0)?, r.get(1)?)))?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Whether the owner closed a notice with this text lately, and that trouble goes
/// on. A time well ahead of now comes from a clock that was wrong, and says
/// nothing.
fn heard(tx: &Tx, text: &str, quiet: Option<Ms>) -> Result<bool, CoreError> {
    let (from, to) = quiet.map_or((Ms::MIN, Ms::MAX), |quiet| (tx.now - quiet, tx.now + quiet));
    Ok(tx.conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM asks
             WHERE issue_id IS NULL AND crew_id IS NULL AND question = ?1
               AND told_at IS NULL AND closed_at BETWEEN ?2 AND ?3)",
        params![text, from, to],
        |r| r.get(0),
    )?)
}

#[cfg(test)]
#[path = "backup_notices_tests.rs"]
mod backup_notices_tests;
