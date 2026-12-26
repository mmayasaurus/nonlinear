//! What the owner is told about backups. Each notice is there once while it is
//! open, and closes itself when there is nothing left to tell. Once the owner has
//! closed it, it stays away for a while, but only until that trouble is over: the
//! next one is new.

use rusqlite::params;

use crate::asks::{add_notice, close_notice, notice_over};
use crate::error::go_on_from;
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

pub(crate) const NO_SECOND: About = About {
    what: "There's no second backup folder yet, so your backups are only on this Mac.",
    advice: "Choose a folder on another disk, or one that is copied to the internet by itself. \
             Then your work is safe even if this Mac is lost.",
    quiet: Some(7 * DAY),
};

pub(crate) const NOT_COPIED: About = About {
    what: "Some attached files couldn't be copied into the last backup.",
    advice: "If it's all of them, check that the folder \"files\" in Nonlinear's data folder is \
             there, that it's a real folder and not a link, and that you're allowed to open it. \
             Everything else is in the backup. If you still have those files, attach them again.",
    // What is lost stays lost, and the owner has seen which files they are.
    quiet: None,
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

    /// With the files it is about, each on a line of its own.
    pub(crate) fn listing(&self, files: &str) -> String {
        format!(
            "{} Missing or damaged:\n{files}\n{}",
            self.what, self.advice
        )
    }
}

/// The text of `DAMAGED`. `earlier` says whether there is a backup on this Mac, and `copies`
/// whether there are any from before a start.
pub(crate) fn damaged(earlier: bool, copies: bool) -> String {
    let then = match (earlier, copies) {
        (true, _) => {
            let place = if copies {
                "in Nonlinear's data folder, "
            } else {
                ""
            };
            format!(
                "Then stop Nonlinear. If somebody replaced nonlinear.db and you still have the \
                 right one, put that in its place, alone. Otherwise, {place}{} {STILL_THERE}",
                go_on_from(copies)
            )
        }
        (false, true) => "There is no backup on this Mac to go back to. But the newest folder in \
             before-start in Nonlinear's data folder has the database as it was before a start. \
             WHAT TO DO in READ ME.txt there says how to go on from it, or from a backup in a \
             second backup folder, if you ever chose one."
            .into(),
        (false, false) => {
            "There is no backup on this Mac to go back to, so leave Nonlinear's data folder as it \
             is. If you ever chose a second backup folder, look there. If it has a backup, stop \
             Nonlinear, move every file whose name begins with nonlinear.db out of its data \
             folder, keep them, and put a copy of nonlinear.db from the newest backup in their \
             place."
                .into()
        }
    };
    format!("{} {then}", DAMAGED.text())
}

/// Tells the owner, unless they are being told already or have heard it lately.
/// One that is open with another text says something that is no longer so.
pub(crate) fn raise(tx: &Tx, about: &About, text: &str) -> Result<(), CoreError> {
    let mut told = false;
    for (id, open) in notices(tx, about, OPEN)? {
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

/// What closes a notice when it has happened once more.
const NEWER: &str = "A newer notice takes the place of this one.";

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
pub(crate) fn is_told(tx: &Tx, about: &About, at: Ms) -> Result<bool, CoreError> {
    Ok(tx.conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM asks
             WHERE issue_id IS NULL AND crew_id IS NULL
               AND substr(question, 1, length(?1)) = ?1 AND asked_at = ?2)",
        params![about.what, at],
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
