//! What the owner is told when one of the server's regular jobs gives trouble.
//! As with a backup that fails: once while it lasts, not again for a day after
//! the owner has closed it, and it closes itself when all is well again. If it
//! comes back after that, it is new.

use crate::backup_notices::{About, DAY, raise, works_again};
use crate::store::SYSTEM;
use crate::{CoreError, Store};

/// Trouble with a regular job.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Trouble {
    /// There has been no backup for three hours in which the Mac was awake.
    LateBackup,
    /// A backup stopped because of a mistake in Nonlinear. One that fails says
    /// so itself.
    Backup,
    /// `tick`
    Housekeeping,
    /// `forget_old_replies`
    OldReplies,
    /// The file with the agents' keys is behind the crew.
    AgentKeys,
    /// `worktrees_to_watch`, `note_watched` or `note_change_in`
    Watching,
    /// `finish_emptying`
    Emptying,
    /// Repositories are linked, and nobody is signed in to GitHub's own program.
    GitHubSignIn,
    /// The same, and the program isn't there.
    GitHubProgram,
}

const LATE: About = About {
    what: "There hasn't been a backup for 3 hours.",
    advice: "A disk that doesn't answer can hold one up. Check the disk that the second backup \
             folder is on, then stop Nonlinear and start it again. It makes a backup when it \
             starts.",
    quiet: Some(DAY),
};

const BACKUP: About = About {
    what: "The last backup stopped because of a mistake in Nonlinear.",
    advice: "Nonlinear retries every hour.",
    quiet: Some(DAY),
};

const HOUSEKEEPING: About = About {
    what: "Nonlinear can't do its regular housekeeping.",
    advice: "Until it can, an issue stays with an agent that has stopped. Check that the disk has \
             free space. It is tried again every 30 seconds.",
    quiet: Some(DAY),
};

const REPLIES: About = About {
    what: "Nonlinear can't clear away the old copies of its replies.",
    advice: "Nothing is lost, but its database grows. Check that the disk has free space. It is \
             tried again every day.",
    quiet: Some(DAY),
};

const KEYS: About = About {
    what: "Nonlinear can't save the file with the agents' keys.",
    advice: "An agent that was just added or renamed isn't found in it, and until it is saved no \
             other can be added or renamed. Check that the disk has free space, and that you're \
             allowed to change Nonlinear's data folder and the file keys.json in it. It is tried \
             again every 30 seconds.",
    quiet: Some(DAY),
};

const WATCHING: About = About {
    what: "Nonlinear can't note that agents are changing files.",
    advice: "Until it can, an agent that does nothing else for a long time can lose the issue \
             that it is working on. Check that the disk has free space. It is tried again every \
             30 seconds.",
    quiet: Some(DAY),
};

const EMPTYING: About = About {
    what: "What you removed from the trash is gone for everybody, but Nonlinear couldn't clear \
           away all traces of it on the disk yet.",
    advice: "Check that you're allowed to change the folders \"files\" and \"chats\" in Nonlinear's \
             data folder and what is in them, that no file in there is locked, and that the disk works.",
    quiet: Some(DAY),
};

const GITHUB_SIGN_IN: About = About {
    what: "Nobody is signed in to GitHub on this Mac, so Nonlinear can't look at your pull \
           requests.",
    advice: "Sign in again in the settings of a team, under GitHub. Until then your issues stay \
             where they are.",
    quiet: Some(DAY),
};

const GITHUB_PROGRAM: About = About {
    what: "GitHub's own program, gh, isn't on this Mac any more, so Nonlinear can't look at your \
           pull requests.",
    advice: "Install it from cli.github.com. It is free. Until then your issues stay where they \
             are.",
    quiet: Some(DAY),
};

/// Whatever is wrong with it.
const EMPTYING_AGAIN: &str = "Nonlinear retries automatically at least once an hour.";

impl Trouble {
    fn about(self) -> &'static About {
        match self {
            Trouble::LateBackup => &LATE,
            Trouble::Backup => &BACKUP,
            Trouble::Housekeeping => &HOUSEKEEPING,
            Trouble::OldReplies => &REPLIES,
            Trouble::AgentKeys => &KEYS,
            Trouble::Watching => &WATCHING,
            Trouble::Emptying => &EMPTYING,
            Trouble::GitHubSignIn => &GITHUB_SIGN_IN,
            Trouble::GitHubProgram => &GITHUB_PROGRAM,
        }
    }
}

impl Store {
    /// Tells the owner about trouble that is there, or notes that it is over once
    /// it isn't. Most of the time there is nothing to change, and then nothing is
    /// written.
    pub fn tell_trouble(&self, trouble: Trouble, there: bool) -> Result<(), CoreError> {
        let about = trouble.about();
        // Before anything else, because it looks at the disk.
        let text = match trouble {
            Trouble::Backup => about.with_earlier(self.has_a_backup()),
            Trouble::Emptying => {
                let disk = if there {
                    self.no_room_to_finish()?
                } else {
                    None
                };
                let advice = disk.map_or(about.advice.into(), |disk| disk.advice());
                format!("{} {advice} {EMPTYING_AGAIN}", about.what)
            }
            _ => about.text(),
        };
        let (state, words) = if there {
            ("closed_at IS NULL AND question = ?1", text.as_str())
        } else {
            // One that the owner closed isn't open, but it isn't over yet either.
            // It counts whatever it said to do.
            (
                "told_at IS NULL AND substr(question, 1, length(?1)) = ?1",
                about.what,
            )
        };
        let found: bool = self.read(|conn| {
            Ok(conn.query_row(
                &format!(
                    "SELECT EXISTS(SELECT 1 FROM asks
                         WHERE {state} AND issue_id IS NULL AND crew_id IS NULL)"
                ),
                [words],
                |r| r.get(0),
            )?)
        })?;
        if found == there {
            return Ok(());
        }
        self.write(&SYSTEM, "trouble", &(), |tx| {
            if there {
                raise(tx, about, &text)
            } else {
                works_again(tx, about)
            }
        })
    }
}
