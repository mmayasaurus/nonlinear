//! What the owner is told about backups. Each notice is there once while it is
//! open, stays away for a while after the owner has closed it, and closes itself
//! when there is nothing left to tell.

use rusqlite::params;

use crate::asks::{add_notice, close_notice};
use crate::{CoreError, Ms, Tx};

const DAY: Ms = 24 * 60 * 60_000;

/// One thing that can need telling. Nothing in the text may change from hour to
/// hour, or each hour would bring a new one.
pub(crate) struct About {
    /// The first sentence, which is what tells it from the others.
    what: &'static str,
    /// What to do about it.
    advice: &'static str,
    /// How long it stays away after the owner has closed it.
    quiet: Ms,
}

pub(crate) const FAILED: About = About {
    what: "The last backup didn't work.",
    advice: "Free up some space on the disk, and check that you're allowed to change the folder \
             \"backups\" in Nonlinear's data folder and what is in it.",
    quiet: DAY,
};

/// In place of `FAILED`, when it is the database that is wrong.
pub(crate) const DAMAGED: About = About {
    what: "Nonlinear's database is damaged, so it can't be backed up.",
    advice: "Stop work now, so that nothing more is lost.",
    quiet: DAY,
};

/// Only for when there is one.
const STILL_THERE: &str = "Your earlier backups are still there.";

pub(crate) const UNREACHABLE: About = About {
    what: "The second backup folder can't be reached.",
    advice: "Connect the disk it's on. If it is connected, check that it has free space and that \
             you're allowed to change the folder, or choose another folder. The backups on this \
             Mac still work.",
    quiet: DAY,
};

pub(crate) const NO_SECOND: About = About {
    what: "There's no second backup folder yet, so your backups are only on this Mac.",
    advice: "Choose a folder on another disk, or one that is copied to the internet by itself. \
             Then your work is safe even if this Mac is lost.",
    quiet: 7 * DAY,
};

pub(crate) const NOT_COPIED: About = About {
    what: "Some attached files couldn't be copied into the last backup.",
    advice: "Everything else is in it. If you still have those files, attach them again.",
    quiet: DAY,
};

impl About {
    pub(crate) fn text(&self) -> String {
        format!("{} {}", self.what, self.advice)
    }
}

/// The text of `FAILED`. `earlier` says whether there is a backup already.
pub(crate) fn failed(earlier: bool) -> String {
    if earlier {
        format!("{} {STILL_THERE}", FAILED.text())
    } else {
        FAILED.text()
    }
}

/// The text of `DAMAGED`.
pub(crate) fn damaged(earlier: bool) -> String {
    let then = if earlier {
        format!("Then restore the newest backup into a new folder, and go on there. {STILL_THERE}")
    } else {
        "There is no backup on this Mac to go back to, so leave Nonlinear's data folder as it is. \
         If you ever chose a second backup folder, look there: a backup from it can be restored \
         into a new folder."
            .into()
    };
    format!("{} {then}", DAMAGED.text())
}

/// The text of `NOT_COPIED`, which says how many.
pub(crate) fn not_copied(many: usize) -> String {
    let files = if many == 1 { "file is" } else { "files are" };
    format!(
        "{} {many} {files} missing or damaged. {}",
        NOT_COPIED.what, NOT_COPIED.advice
    )
}

/// Tells the owner, unless they are being told already or have heard it lately.
/// One that is open with another text says something that is no longer so.
pub(crate) fn raise(tx: &Tx, about: &About, text: &str) -> Result<(), CoreError> {
    let mut told = false;
    for (id, open) in open(tx, about)? {
        if open == text {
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

/// Closes what is open about this, because it is told in another way now.
pub(crate) fn told_otherwise(tx: &Tx, about: &About) -> Result<(), CoreError> {
    close(tx, about, "This no longer applies.")
}

/// Closes what is open about this, because a backup worked.
pub(crate) fn works_again(tx: &Tx, about: &About) -> Result<(), CoreError> {
    close(tx, about, "This works again.")
}

/// Closes what is open about this, because something else was chosen.
pub(crate) fn no_longer_applies(tx: &Tx, about: &About) -> Result<(), CoreError> {
    close(tx, about, "This no longer applies.")
}

fn close(tx: &Tx, about: &About, answer: &'static str) -> Result<(), CoreError> {
    for (id, _) in open(tx, about)? {
        close_notice(tx, id, answer)?;
    }
    Ok(())
}

/// The open notices about this: their numbers and texts.
fn open(tx: &Tx, about: &About) -> Result<Vec<(i64, String)>, CoreError> {
    let mut found = tx.conn.prepare(
        "SELECT id, question FROM asks
         WHERE closed_at IS NULL AND issue_id IS NULL AND crew_id IS NULL
           AND substr(question, 1, length(?1)) = ?1",
    )?;
    let rows = found.query_map([about.what], |r| Ok((r.get(0)?, r.get(1)?)))?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Whether the owner closed a notice with this text lately. One that closed
/// itself wasn't heard, and the history says who closed it. A time well ahead of
/// now comes from a clock that was wrong, and says nothing.
fn heard(tx: &Tx, text: &str, quiet: Ms) -> Result<bool, CoreError> {
    Ok(tx.conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM asks a
             WHERE a.issue_id IS NULL AND a.crew_id IS NULL AND a.question = ?1
               AND a.closed_at BETWEEN ?2 AND ?3
               AND 'owner' = (SELECT e.actor FROM events e
                   WHERE e.kind IN ('ask.answer', 'ask.report') AND e.issue_id IS NULL
                     AND e.after ->> '$.ask' = a.id
                   ORDER BY e.id DESC LIMIT 1))",
        params![text, tx.now - quiet, tx.now + quiet],
        |r| r.get(0),
    )?)
}
