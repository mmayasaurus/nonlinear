//! Going back to a backup. Whatever moment this is cut off at, there is one whole data
//! folder where the data folder was: the one from before, or the one from the backup. Nothing
//! is ever removed for it.
//!
//! The steps, and what is on the disk after each:
//!
//! 1. A backup of how it is now, on this Mac. Only the new server asks the second disk.
//! 2. The chosen backup is copied into a new folder beside the data folder, whose name begins
//!    with `.restoring-`, and checked. Its note is published in one step before the database
//!    is copied. Each file gets a line in that note as it is made. Saved work folders
//!    come along with their lists, even newer ones. If their marks fill the note,
//!    the lists still come along and the files remain in the original folder.
//! 3. The numbers in that copy go on above those that were given out until now. If those can't
//!    be read any more, the note says so, and then the owner's notice. Every claim and
//!    every session in it is ended, each claim with a handoff that says why. Unfinished answers
//!    are stopped and chats let go of the program's copies. An earlier mark for GitHub
//!    goes. Only the copy changes.
//! 4. The server stops, and the copy and the data folder change places in one step, which the
//!    disk does at once or not at all. From here on the data folder is the one from the
//!    backup. The one from before has the other name for a moment, and no note in it.
//!    The note gets the time on GitHub if known. Without it the first dated look sets it.
//! 5. The folder from before gets its name, "Nonlinear before" and the day.
//! 6. The next start tells the owner what happened. Once the folder from before has its
//!    name, the note goes. Otherwise the next start tries to name the folder again.
//!
//! Cut off before step 4, the next start finds everything as it was, and beside it a copy
//! if it got that far. Only files recorded before the stop can be taken away. Cut off after
//! step 4, the next start finds the note in the data folder itself, and does step 5 if needed.
//!
//! So a folder whose name begins with `.restoring-` may only ever be taken away if it has
//! the note in it that names that very folder. The folder from before never has: the note
//! goes with the copy into the place of the data folder.

use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::{self, ErrorKind, Read};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use jiff::Timestamp;
use jiff::tz::TimeZone;
use rustix::fs::{CWD, RenameFlags, renameat_with};
use rustix::io::Errno;
use serde::{Deserialize, Serialize};

use crate::backup_files::Lacking;
use crate::backup_keep::time_and_number;
use crate::backup_make::{Checked, DATABASE, random_ending};
use crate::backup_notices::{self as notices, About, no_longer_applies, raise};
use crate::backup_opened::{
    LONGEST, Made, is_plain_file, is_real_folder, take_file, take_what_nonlinear_put,
};
use crate::backups_along::{
    bring_backups, bring_states, take_brought_backups, take_brought_states,
};
use crate::cut_off::from_when;
use crate::error::about_path;
use crate::home::is_same;
use crate::left_out::{AsItIs, NAMED, Untold, words_for_the_owner};
use crate::made_here::Held;
use crate::put_back::{self, Again, Replaced, Settled, Way, words_about};
use crate::restore::{BUILD, Extra, build_beside};
use crate::store::{NoChanges, SYSTEM, sync_folder, word_in};
use crate::{CoreError, Home, Ms, Snapshot, Store};

/// How long a requested backup waits for the disk.
pub const WAIT_FOR_BACKUP: Duration = Duration::from_secs(25);

/// The file that says what a copy is for. See the top of this file.
pub(crate) const NOTE: &str = ".going-back";
/// How the name of the folder with everything from before begins.
const BEFORE: &str = "Nonlinear before ";
/// How many names are tried for that folder.
const NAMES: u32 = 100;
/// How many things in a copy are looked at to say how big it is.
const MANY: usize = 100_000;

const WENT_BACK: About = About {
    what: "Nonlinear went back to a backup.",
    advice: "By hand instead: quit Nonlinear, give its data folder another name in the Finder, \
             and give that folder the name of the data folder.",
    quiet: None,
};

const NOT_GONE_BACK: About = About {
    what: "Nonlinear was stopped while it got ready to go back to a backup.",
    advice: "Nothing was changed, and everything is as it was. What it had prepared is still on \
             the disk. To restore it, select the backup again.",
    quiet: None,
};

/// What the note says.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct Note {
    /// How the name of the folder ends that it was written into.
    ending: String,
    /// The data folder that the copy is for.
    from: String,
    /// The folder being exchanged. Somebody can move it again before it gets its name.
    #[serde(default)]
    original: Option<(u64, u64)>,
    #[serde(default)]
    heard: bool,
    /// When the backup was made.
    to: Ms,
    /// When this began.
    at: Ms,
    /// The exchange, by GitHub's clock if known.
    github: Option<Ms>,
    /// What the folder with everything from before is to be called.
    aside: String,
    /// Who was at work on what the backup doesn't have, for the owner's notice. Five at
    /// most.
    #[serde(default)]
    untold: Vec<Untold>,
    /// How many more of them there are.
    #[serde(default)]
    more: u32,
    /// Who was retired after the backup and is in the crew again. Five at most.
    #[serde(default)]
    crew_again: Vec<String>,
    /// How many more of them there are.
    #[serde(default)]
    more_crew_again: u32,
    /// Something is there again that was removed from the trash for good after the backup.
    #[serde(default)]
    removed_again: bool,
    /// Numbers that were given out after the backup can come again.
    #[serde(default)]
    numbers_again: bool,
    /// When the backup of how it was just before was made. None if there couldn't be one,
    /// because the database was damaged.
    #[serde(default)]
    of_now: Option<Ms>,
    /// Answers whose last words couldn't be saved in the damaged database.
    #[serde(default)]
    unsaved_answers: usize,
    /// The exact snapshot and the second folder chosen before the exchange.
    #[serde(default)]
    second: Option<(Snapshot, PathBuf)>,
    /// The earlier backups couldn't come along, and are only in the folder from before.
    #[serde(default)]
    backups_stayed: bool,
    /// Backups that came along without a check for files still set aside.
    #[serde(default)]
    unchecked_backups: usize,
    /// Sign-ins and account folders don't go back with the list.
    #[serde(default)]
    check_accounts: bool,
    #[serde(default)]
    left_folders: bool,
    /// The names of attached files that the backup doesn't have whole. Five at most.
    #[serde(default)]
    missing: Vec<String>,
    /// How many more of them there are.
    #[serde(default)]
    more_missing: u32,
    /// What going back again to the backup of now cannot bring back.
    #[serde(default)]
    missing_now: Vec<String>,
    #[serde(default)]
    more_missing_now: u32,
    /// The folders from before that the data folder knew of when this began. The backup
    /// may know of fewer.
    #[serde(default)]
    earlier: Vec<Kept>,
    #[serde(default)]
    upgrades: Vec<Held>,
    #[serde(default)]
    made: Made,
    #[serde(default)]
    brought: Made,
    #[serde(default)]
    states: Made,
    #[serde(default)]
    states_stayed: bool,
    #[serde(default)]
    lists_stayed: bool,
    #[serde(default)]
    added_states: usize,
    #[serde(default)]
    renumbered_states: usize,
    #[serde(default)]
    states_elsewhere: bool,
}

/// Where the data folder keeps the names of the folders from before. It is a setting,
/// because no table has a place for it.
const FROM_BEFORE: &str = "folders_from_before";

/// A folder with everything as it was before Nonlinear went back to a backup, as the data
/// folder remembers it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
struct Kept {
    name: String,
    // Only when there were too many marks for the note. A name alone
    // must never send a reader into a replacement folder.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    states: Option<u64>,
    /// When Nonlinear went back.
    at: Ms,
    /// When the backup was made that it went back to.
    to: Ms,
}

/// A folder with everything as it was before Nonlinear went back to a backup. It is beside
/// the data folder, and nothing in Nonlinear ever takes it away.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FromBefore {
    pub name: String,
    /// When Nonlinear went back.
    pub at: Ms,
    /// When the backup was made that it went back to.
    pub to: Ms,
    pub folder: PathBuf,
    /// Whether a folder of that name is there now. The owner may have moved it.
    pub is_there: bool,
}

fn kept_from_before(conn: &rusqlite::Connection) -> Result<Vec<Kept>, CoreError> {
    use rusqlite::OptionalExtension;
    let text: Option<String> = conn
        .query_row(
            "SELECT value FROM settings WHERE key = ?1",
            [FROM_BEFORE],
            |row| row.get(0),
        )
        .optional()?;
    // What can't be read is none: this never stands in the way of anything.
    Ok(text
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default())
}

/// Where going back has got to. Tests stop it there.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Step {
    /// There is a backup of how it is now.
    BackedUp,
    /// Before the first rewrite of the note.
    FilesCopied,
    /// The copy of the chosen backup is whole.
    Copied,
    /// Every claim in the copy is ended, and the copy is closed.
    Ready,
    /// The note and the held folder have been checked.
    #[cfg(feature = "testing")]
    Checked,
    /// Just before the disk exchanges the two names.
    #[cfg(feature = "testing")]
    Exchanging,
    /// The copy is in the place of the data folder.
    InPlace,
    /// The folder from before has its name.
    Named,
}

/// A copy of a backup that is ready to take the place of the data folder.
#[derive(Debug)]
pub struct GoingBack {
    /// When the backup was made.
    pub to: Ms,
    /// What the folder with everything as it is now will be called.
    pub kept_as: String,
    /// The backup of how it is now. None if the database is damaged, so that there can't be
    /// one: the folder is kept whole all the same.
    pub backed_up: Option<Snapshot>,
    /// How many claims were ended in the copy: those that were open in the backup, and those
    /// that somebody held at the last moment, if the backup knows the agent and the issue.
    pub ended: usize,
    /// The earlier backups, and the backup of now, are in the copy too. If not, they are
    /// only in the folder from before.
    pub has_the_backups: bool,
    /// Attachments and chats with a file missing or damaged in the backup.
    pub missing: Vec<String>,
    copy: PathBuf,
    data: PathBuf,
    ending: String,
    /// Until this is gone, the store that it came from takes no changes.
    no_changes: NoChanges,
    github: Arc<Mutex<Option<crate::pulls::GitHubTime>>>,
}

impl GoingBack {
    /// The Mac may still call this off after the server has answered.
    /// Wake anything waiting on this store only once it can save again.
    pub fn when_changes_resume(&mut self, resume: impl FnOnce() + Send + Sync + 'static) {
        self.no_changes.resume = Some(Box::new(resume));
    }

    /// Takes away what was prepared, because nothing comes of it. The data folder is as it
    /// was, and changes go on.
    pub fn give_up(self) {
        // It is ours, and nobody else knows of it.
        let _ = take_away_leftover(&self.copy);
    }
}

/// Nonlinear went back to a backup.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WentBack {
    /// When the backup was made.
    pub to: Ms,
    /// When it went back.
    pub at: Ms,
    /// The last known place of the folder with everything as it was before.
    pub kept_as: PathBuf,
    /// For the new server, once the start has worked.
    pub second: Option<(Snapshot, PathBuf)>,
}

/// A copy that going back had prepared when it was cut off, before anything was changed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Leftover {
    pub folder: PathBuf,
    /// What it takes on the disk. Not counted to the end if there is very much in it.
    pub bytes: u64,
    /// When going back began.
    pub at: Ms,
    /// When the backup was made.
    pub to: Ms,
}

impl Store {
    /// Gets everything ready to go back to one of this data folder's backups, and changes
    /// nothing in the data folder but for one new backup of how it is now. `snapshot` is the
    /// folder of a backup, exactly as `snapshots` gives it.
    ///
    /// From its first moment this store takes no changes from anybody: what was done after
    /// the backup of now would be gone without a word. It does again when this is refused,
    /// or when what it gives back is given up or dropped. Only one at a time.
    ///
    /// Whoever has this stops the server, closes this store, and calls `go_back`. If they
    /// don't, what was prepared stays beside the data folder: `left_by_going_back` finds it.
    pub fn get_ready_to_go_back(self: &Arc<Self>, snapshot: &Path) -> Result<GoingBack, CoreError> {
        self.ready_in_steps(snapshot, &|_| (), write_note)
    }

    /// `get_ready_to_go_back`, for tests that stop it at a step.
    #[cfg(feature = "testing")]
    pub fn get_ready_to_go_back_with(
        self: &Arc<Self>,
        snapshot: &Path,
        at: impl Fn(Step),
    ) -> Result<GoingBack, CoreError> {
        self.ready_in_steps(snapshot, &at, write_note)
    }

    #[cfg(feature = "testing")]
    pub fn get_ready_with_failed_note(
        self: &Arc<Self>,
        snapshot: &Path,
        fail_at: usize,
    ) -> Result<GoingBack, CoreError> {
        let mut writes = 0;
        self.ready_in_steps(snapshot, &|_| (), |folder, note| {
            writes += 1;
            if writes == fail_at {
                return Err(io::Error::other("The note couldn't be saved."));
            }
            write_note(folder, note)
        })
    }

    fn ready_in_steps(
        self: &Arc<Self>,
        snapshot: &Path,
        at: &dyn Fn(Step),
        mut save: impl FnMut(&Path, &Note) -> io::Result<()>,
    ) -> Result<GoingBack, CoreError> {
        // Before everything else. A change that is under way gets through first, so the
        // backup of now has it.
        let (no_changes, current) = self.take_no_changes()?;
        // Before the backups are looked for: they are found by the path of the data folder,
        // and that leads somewhere else by now.
        if let Some(moved) = self.moved() {
            return Err(CoreError::Internal(about_path(
                &format!(
                    "{} So Nonlinear couldn't restore the backup. Nothing changed. {}",
                    moved.what(),
                    moved.advice()
                ),
                self.dir(),
            )));
        }
        if self.running.has_a_second() {
            return Err(CoreError::Invalid(
                "Nonlinear is still using the second backup folder. Nothing was changed. \
                 Wait for it to finish or disconnect that disk. Then try again."
                    .into(),
            ));
        }
        let no_such = || {
            CoreError::NotFound(
                "That backup isn't in Nonlinear's data folder. Nothing changed. Choose a backup \
                 from the list."
                    .into(),
            )
        };
        let all = self.snapshots()?;
        let wanted = all.iter().find(|one| one.dir == snapshot);
        let wanted = wanted.ok_or_else(no_such)?;
        // A backup that began earlier may still be clearing old copies.
        let mut held = self.hold_backup(wanted.at);
        let all = self.snapshots()?;
        let found = all.iter().find(|one| one.dir == snapshot);
        let found = found.ok_or_else(no_such)?;
        // "Nothing was changed" is only said if the backup that was chosen is still there.
        let refused = |why: &CoreError| {
            let listed = self.snapshots();
            let is_there = listed.is_ok_and(|all| all.iter().any(|one| one.dir == snapshot));
            not_gone_back(why, is_there.then_some(snapshot))
        };
        // Said now, and not after everything was copied to another disk in vain: only a
        // folder on the same disk can take the place of the data folder in one step.
        if !has_room_beside(self.dir()) {
            return Err(CoreError::Invalid(about_path(
                "Nonlinear's data folder is the top folder of a disk, and going back needs a place \
                 beside it on the same disk. So Nonlinear couldn't restore the backup. Nothing \
                 changed. Keep Nonlinear's data in a folder on that disk and not at its top, \
                 then try again.",
                self.dir(),
            )));
        }
        let now = self.now();
        let mut missing_now = Vec::new();
        // The last half second of an answer may still be waiting in memory.
        let mut unsaved_answers = 0;
        // A damaged chat can skip the backup of now and with it the check for
        // another backup or cleanup still at work in this folder.
        if self.running.is_busy() {
            return Err(refused(&CoreError::Invalid(
                crate::backup::ALREADY_RUNNING.into(),
            )));
        }
        let backup = match self.chat_save() {
            Ok(_) => self.backup_of_now(),
            Err(why) => {
                unsaved_answers = self.answers_waiting();
                Err(why)
            }
        };
        let backed_up = match backup {
            Ok(made) => {
                if !made.missing.is_empty() {
                    // Ask the copy. The live database may no longer be readable.
                    let files = Checked::open(&made.snapshot.dir.join(DATABASE))
                        .and_then(|copy| copy.files().ok())
                        .ok_or_else(|| {
                            refused(&CoreError::Internal(
                                "The new backup couldn't be read. Check the disk and try again."
                                    .into(),
                            ))
                        })?;
                    let mut missing = files
                        .into_iter()
                        .filter(|file| made.missing.contains(&file.sha))
                        .collect::<Vec<_>>();
                    missing.dedup_by_key(|file| file.of);
                    missing_now = missing.into_iter().map(|file| file.name).collect();
                }
                Some(made.snapshot)
            }
            // There can be no backup of it, and going back is what is left to do then. The
            // folder with the damaged database is kept whole.
            Err(why) if why.is_damage() => None,
            Err(why) => return Err(refused(&why)),
        };
        if let Some(made) = &backed_up {
            held.also(made.at);
        }
        at(Step::BackedUp);

        let ending = self.free_ending()?;
        // The name that is free at this moment, so that what is said now is what it gets. If
        // something takes it before the change, the next free one is taken then.
        let aside = self.would_be_kept_as();
        let mut note = Note {
            ending: ending.clone(),
            original: which_folder(self.dir()),
            heard: false,
            github: None,
            from: self.dir().to_string_lossy().into_owned(),
            to: found.at,
            at: now,
            aside: aside.clone(),
            untold: Vec::new(),
            more: 0,
            crew_again: Vec::new(),
            more_crew_again: 0,
            removed_again: false,
            numbers_again: false,
            of_now: backed_up.as_ref().map(|made| made.at),
            unsaved_answers,
            second: backed_up
                .clone()
                .zip(self.second_choice().ok().and_then(|choice| choice.folder)),
            backups_stayed: false,
            unchecked_backups: 0,
            check_accounts: false,
            left_folders: false,
            missing: Vec::new(),
            more_missing: 0,
            more_missing_now: u32::try_from(missing_now.len().saturating_sub(NAMED))
                .unwrap_or(u32::MAX),
            missing_now: missing_now.into_iter().take(NAMED).collect(),
            // A database that can't be read knows of none.
            upgrades: Vec::new(),
            made: Made::default(),
            brought: Made::default(),
            states: Made::default(),
            states_stayed: false,
            lists_stayed: false,
            added_states: 0,
            renumbered_states: 0,
            states_elsewhere: false,
            earlier: self.read(kept_from_before).unwrap_or_default(),
        };
        let first = Extra {
            name: NOTE,
            bytes: &serde_json::to_vec(&note)?,
        };
        let (copy, restored, made) =
            build_beside(&found.dir, self.dir(), &ending, &first).map_err(|why| refused(&why))?;
        // The earlier backups come along, with the backup of now among them: see
        // `backups_along.rs`. If they can't, Nonlinear goes back without them, and nothing
        // half is left. They are held meanwhile, as the one that was chosen.
        note.made = made;
        note.brought.writing = note.made.writing.take();
        let brought = bring_backups(&self.backups(), &copy, &mut note.brought);
        let has_the_backups = brought.is_ok();
        match brought {
            Ok(unchecked) => note.unchecked_backups = unchecked,
            Err(_) => take_brought_backups(&copy, &note.brought),
        }
        note.states.writing = note.brought.writing.take();
        if let Err(error) = bring_states(self.dir(), &copy, &mut note.states) {
            note.states_stayed = true;
            note.states_elsewhere = error.kind() == ErrorKind::FileTooLarge;
        }
        note.states.writing = None;
        if note.states_stayed {
            take_brought_states(&copy, &note.states);
            note.states = Made::default();
        }
        at(Step::FilesCopied);
        let unsaved = |error| CoreError::Internal(disk_words_for(&copy, &error));
        let given_up = |why: CoreError, known: &Note| {
            // If writing failed, the last marks may be only in memory.
            let _ = take_away_in_steps(&copy, &|| (), Some(known));
            refused(&why)
        };
        // The rewritten note also has the words for the owner. If those
        // no longer fit, leave just the saved copies in the original folder.
        let mut save_note = |note: &mut Note| match save(&copy, note) {
            Err(e) if e.kind() == ErrorKind::FileTooLarge && !note.states.files.is_empty() => {
                take_brought_states(&copy, &note.states);
                note.states = Made::default();
                note.states_stayed = true;
                note.states_elsewhere = true;
                save(&copy, note)
            }
            other => other,
        };
        save_note(&mut note).map_err(|e| given_up(unsaved(e), &note))?;
        at(Step::Copied);
        let (ended, untold, again, check_accounts, left_folders) = self
            .end_claims_in(&copy, found.at, &current, &mut note)
            .map_err(|why| given_up(why, &note))?;
        let (lists_stayed, added, renumbered) =
            (note.lists_stayed, note.added_states, note.renumbered_states);
        // Opening the copy may have made an upgrade backup and added it to the note.
        note = own_note(&copy)
            .filter(|current| current.ending == ending)
            .ok_or_else(|| {
                given_up(
                    CoreError::Internal("The prepared copy changed. Try again.".into()),
                    &note,
                )
            })?;
        // For the notice at the next start, which only has the note.
        let more = untold.len().saturating_sub(NAMED);
        note.more = u32::try_from(more).unwrap_or(u32::MAX);
        note.untold = untold.into_iter().take(NAMED).collect();
        let more = again.crew.len().saturating_sub(NAMED);
        note.more_crew_again = u32::try_from(more).unwrap_or(u32::MAX);
        note.crew_again = again.crew.into_iter().take(NAMED).collect();
        note.removed_again = again.removed;
        note.numbers_again = again.numbers;
        note.check_accounts = check_accounts;
        note.left_folders = left_folders;
        note.backups_stayed = !has_the_backups;
        note.lists_stayed = lists_stayed;
        note.added_states = added;
        note.renumbered_states = renumbered;
        let more = restored.missing.len().saturating_sub(NAMED);
        note.more_missing = u32::try_from(more).unwrap_or(u32::MAX);
        note.missing = restored.missing.iter().take(NAMED).cloned().collect();
        note.made
            .record(&copy, &copy.join(DATABASE))
            .map_err(|e| given_up(unsaved(e), &note))?;
        save_note(&mut note)
            .map_err(unsaved)
            .map_err(|why| given_up(why, &note))?;
        at(Step::Ready);
        Ok(GoingBack {
            to: found.at,
            kept_as: aside,
            backed_up,
            ended,
            has_the_backups,
            missing: restored.missing,
            copy,
            data: self.dir().to_owned(),
            ending,
            no_changes,
            github: Arc::clone(&self.github_time),
        })
    }

    /// What the folder with everything as it is now would be called if Nonlinear went back
    /// to a backup at this moment.
    pub fn would_be_kept_as(&self) -> String {
        let wanted = format!("{BEFORE}{}", day_of(self.now()));
        let Some(above) = self.dir().parent() else {
            return wanted;
        };
        // The owner can bring a folder back after moving it to another disk.
        let earlier = self.read(kept_from_before).unwrap_or_default();
        let free = |name: &String| {
            !earlier.iter().any(|kept| kept.name == *name)
                && fs::symlink_metadata(above.join(name)).is_err()
        };
        let more = (2..=NAMES).map(|number| format!("{wanted} ({number})"));
        let mut names = std::iter::once(wanted.clone()).chain(more);
        names.find(free).unwrap_or(wanted)
    }

    /// An ending that no folder beside the data folder has, and that the note in the data
    /// folder doesn't name, if one is left there.
    fn free_ending(&self) -> Result<String, CoreError> {
        loop {
            let ending = random_ending()?;
            let named = note_in(self.dir()).is_some_and(|note| note.ending == ending);
            let taken = self.dir().parent().is_some_and(|above| {
                fs::symlink_metadata(above.join(format!("{BUILD}{ending}"))).is_ok()
            });
            if !named && !taken {
                return Ok(ending);
            }
        }
    }

    /// Ends every claim in a copy that nobody can reach yet, and closes the copy so that
    /// nothing is left beside its database. Those that somebody holds in this data folder
    /// at this moment are ended in the copy too, if it knows the agent and the issue: see
    /// `left_out.rs`. Also checks whether the owner needs to look at the crew's accounts.
    fn end_claims_in(
        &self,
        copy: &Path,
        to: Ms,
        current: &AsItIs,
        note: &mut Note,
    ) -> Result<(usize, Vec<Untold>, Again, bool, bool), CoreError> {
        let home = Home::open(copy)?.only_what_is_there();
        let opened = Store::open_with_limits(home, self.clock(), self.limits())?;
        // Compare the folders too. Another account can have the same name by now.
        let accounts = |conn: &rusqlite::Connection| {
            let mut rows =
                conn.prepare("SELECT id, account_label FROM crew WHERE trashed_at IS NULL")?;
            let crew = rows
                .query_map([], |r| {
                    let label: Option<String> = r.get(1)?;
                    Ok((
                        r.get::<_, i64>(0)?,
                        label.as_deref().map(nonlinear_wire::name_key),
                    ))
                })?
                .collect::<rusqlite::Result<BTreeMap<_, _>>>()?;
            Ok((crate::accounts::all(conn)?, crew))
        };
        // A damaged database mustn't prevent going back.
        let check_accounts = match (self.read(accounts), opened.read(accounts)) {
            (Ok((before, crew)), Ok((after, restored))) => {
                before != after
                    || crew
                        .iter()
                        .any(|(id, label)| restored.get(id).is_some_and(|other| other != label))
            }
            _ => true,
        };
        // As late as this, because Nonlinear's own notes still get numbers during the pause.
        let replaced = self
            .read(|conn| Ok(Replaced::read(conn)))
            .unwrap_or_default();
        let safe_word = self.read(word_in).ok().flatten();
        let linear_key = self.linear_key_name().ok().flatten();
        let Settled {
            ended,
            untold,
            again,
            left_folders,
        } = opened.before_housekeeping(|tx| {
            put_back::leave_that_day(
                tx,
                Way::GoBack {
                    to,
                    replaced: &replaced,
                    current,
                    safe_word,
                    linear_key,
                },
            )
        })?;
        let left_folders = left_folders
            || self
                .removed_accounts()
                .is_ok_and(|all| all.iter().any(|one| one.left.is_some()));
        // Only `go_back` has the replaced store to carry over the last second-copy time;
        // keep it only if the same folder is still chosen.
        if let Ok(Some(second)) = self.second_folder()
            && let Some(at) = second.last_copy
            && let Ok(choice) = self.second_choice()
            && choice.folder.as_ref() == Some(&second.own)
        {
            opened.note_second_copy(&choice, at, false, None)?;
        }
        // A damaged database mustn't prevent going back. The original
        // folder still holds every list and all of its files.
        match crate::file_states::bring_lists(self, &opened) {
            Ok((added, renumbered)) => {
                note.added_states = added;
                note.renumbered_states = renumbered;
            }
            Err(_) => note.lists_stayed = true,
        }
        opened.start_worked()?;
        opened.fold_in_the_log()?;
        if opened.close().is_none() {
            return Err(CoreError::Internal(about_path(
                "The copy of the backup couldn't be closed in order. Check that the disk with \
                 the folder below works, then try again.",
                copy,
            )));
        }
        sync_folder(copy).map_err(|error| CoreError::Internal(disk_words_for(copy, &error)))?;
        Ok((ended, untold, again, check_accounts, left_folders))
    }

    /// For whoever has just opened the store, before anybody can reach it. If Nonlinear went
    /// back to a backup and this is the first start since, this gives the folder from before
    /// its name if it hasn't got it yet, tells the owner, and says what happened. If going
    /// back was cut off before anything changed, it tells the owner that instead.
    ///
    /// Nothing here is in the way of a start: whatever fails is tried again at the next one.
    pub fn after_going_back(&self) -> Result<Option<WentBack>, CoreError> {
        self.sweep();
        let note = note_in(self.dir());
        let finished = note.as_ref().map(|note| self.finish_going_back(note));
        // If the folder from before can't get its name, the owner is told the one that it
        // has, and the next start tries again.
        let is_named = matches!(finished, Some((_, true)));
        let mut went = finished.map(|(went, _)| went);
        let left = self.left_by_going_back_checked();
        let unheard: Vec<_> = left
            .iter()
            .flatten()
            .filter_map(|copy| {
                let note = own_note(&copy.folder)?;
                (!note.heard).then_some((&copy.folder, note))
            })
            .collect();
        let now = self.now();
        self.write(&SYSTEM, "after_going_back", &(), |tx| {
            put_back::settle(tx)?;
            // A stop can leave both the mark in the database and the note on disk.
            // Tell once, even if we stop again before the note goes.
            if let Some(backup) = Lacking::of(tx.conn)?.pending {
                notices::second_notice(
                    tx,
                    backup,
                    "Nonlinear stopped before it could confirm the copy. Check the second folder.",
                )?;
            }
            if let (Some(went), Some(note)) = (&mut went, &note) {
                let text = went_back_words(went, note, now);
                raise(tx, &WENT_BACK, &text)?;
                if let Some((snapshot, _)) = &note.second {
                    let (at, number) = time_and_number(snapshot);
                    if notices::is_told(tx, &notices::second_about(number), at)? {
                        went.second = None;
                    } else if note.backups_stayed {
                        notices::missed_second(
                            tx,
                            (at, number),
                            "Couldn't transfer the backups. Look for them in the previous data folder.",
                        )?;
                    } else {
                        Lacking::set_pending(tx, Some((at, number)))?;
                    }
                }
                if is_named {
                    remember_from_before(tx, went, note)?;
                }
                // Include news from while the old server was stopping. A later start may
                // still have the note if the folder couldn't get its name.
                if tx.conn.execute(
                    "UPDATE settings SET value = ?1 WHERE key = 'pulls.restore_event' AND value = '-1'",
                    [crate::store::newest_event(tx.conn)?],
                )? != 0 {
                    tx.conn.execute(
                        "INSERT OR REPLACE INTO settings VALUES('pulls.github', coalesce(?1, ''))",
                        [note.github],
                    )?;
                }
            }
            if !unheard.is_empty() {
                raise(tx, &NOT_GONE_BACK, &NOT_GONE_BACK.text())
            } else if left.as_ref().is_some_and(Vec::is_empty) {
                no_longer_applies(tx, &NOT_GONE_BACK)
            } else {
                Ok(())
            }
        })?;
        // Only after the notice was saved. A new copy will have its own note.
        for (folder, mut note) in unheard {
            note.heard = true;
            write_note(folder, &note)
                .map_err(|e| CoreError::Internal(disk_words_for(folder, &e)))?;
        }
        if is_named {
            // Only now that the owner is told. Until then each start tries again.
            take_file(&self.dir().join(NOTE));
            let _ = sync_folder(self.dir());
        } else if let Some(mut note) = note
            && note.second.take().is_some()
        {
            // A later start may still have to name the folder. It must not
            // send the same backup a second time.
            write_note(self.dir(), &note)
                .map_err(|e| CoreError::Internal(disk_words_for(self.dir(), &e)))?;
        }
        Ok(went)
    }

    /// Look again each time. A folder that was missing can be back,
    /// and the disk can have a different device number after a restart.
    pub(crate) fn earlier_states(&self) -> Result<Vec<PathBuf>, CoreError> {
        let Some(above) = self.dir().parent() else {
            return Ok(Vec::new());
        };
        let device = which_folder(self.dir()).map(|(dev, _)| dev);
        Ok(self
            .read(kept_from_before)?
            .into_iter()
            .filter_map(|old| {
                let id = old.states?;
                if Path::new(&old.name).file_name()? != old.name.as_str() {
                    return None;
                }
                let folder = above.join(&old.name);
                if which_folder(&folder)? != (device?, id) {
                    return None;
                }
                let states = folder.join("states");
                is_real_folder(&states).then_some(states)
            })
            .collect())
    }

    /// The folders with everything as it was before Nonlinear went back to a backup, the
    /// newest first: every one that this data folder knows of, also those from before the
    /// backup that it comes from. Nothing in Nonlinear takes one away.
    pub fn folders_from_before(&self) -> Result<Vec<FromBefore>, CoreError> {
        let above = self.dir().parent().unwrap_or(self.dir()).to_owned();
        let mut all = self.read(kept_from_before)?;
        all.sort_by_key(|kept| std::cmp::Reverse(kept.at));
        Ok(all
            .into_iter()
            .map(|kept| {
                let folder = above.join(&kept.name);
                FromBefore {
                    is_there: is_real_folder(&folder),
                    folder,
                    name: kept.name,
                    at: kept.at,
                    to: kept.to,
                }
            })
            .collect())
    }

    /// Gives the folder from before its name, if it still has the one from the moment of the
    /// change, and says where it is.
    ///
    /// Says also whether it has its name. Otherwise the path is its last known place.
    fn finish_going_back(&self, note: &Note) -> (WentBack, bool) {
        let above = self.dir().parent().unwrap_or(self.dir());
        let named = name_what_was_before(self.dir(), above, note);
        let is_named = named.is_ok();
        let waiting = above.join(format!("{BUILD}{}", note.ending));
        let went = WentBack {
            to: note.to,
            at: note.at,
            kept_as: named.unwrap_or(waiting),
            second: note.second.clone().filter(|_| !note.backups_stayed),
        };
        (went, is_named)
    }

    /// Only an empty folder can go without a note. Even a fragment may be somebody's.
    fn sweep(&self) {
        let Some(above) = self.dir().parent() else {
            return;
        };
        for entry in fs::read_dir(above).into_iter().flatten().flatten() {
            let folder = entry.path();
            let named = entry
                .file_name()
                .to_str()
                .is_some_and(|name| name.starts_with(BUILD));
            if !named || !is_real_folder(&folder) || note_in(&folder).is_some() {
                continue;
            }
            // Another Nonlinear, with its data folder beside this one, may be making its
            // own at this moment.
            if !was_made_long_ago(&folder) {
                continue;
            }
            let _ = fs::remove_dir(&folder);
        }
    }

    /// Like `left_by_going_back`, but returns `None` when going back is under way or the folder
    /// above the data folder can't be read, so callers don't mistake an error for "nothing left".
    fn left_by_going_back_checked(&self) -> Option<Vec<Leftover>> {
        // What is beside the data folder at this moment is being made, or about to be used.
        if self.is_going_back() {
            return None;
        }
        let above = self.dir().parent()?;
        let entries = fs::read_dir(above).ok()?;
        // The folder from before, if it still has the name from the moment of the change.
        let from_before = note_in(self.dir()).map(|note| note.ending);
        let mut found: Vec<Leftover> = entries
            .flatten()
            .filter_map(|entry| {
                let folder = entry.path();
                let note = own_note(&folder)?;
                let is_ours = is_same(Path::new(&note.from), self.dir())
                    && from_before.as_ref() != Some(&note.ending);
                is_ours.then(|| Leftover {
                    bytes: size_of(&folder),
                    at: note.at,
                    to: note.to,
                    folder,
                })
            })
            .collect();
        found.sort_by(|one, other| one.folder.cmp(&other.folder));
        Some(found)
    }

    /// The copies that going back had prepared for this data folder when it was cut off,
    /// before anything was changed. Each can be taken away.
    pub fn left_by_going_back(&self) -> Vec<Leftover> {
        self.left_by_going_back_checked().unwrap_or_default()
    }

    /// Takes away what going back had prepared when it was cut off, and closes the notice
    /// about it. Gives back the folders that stay because something else is in them.
    pub fn take_away_what_going_back_left(&self) -> Result<Vec<PathBuf>, CoreError> {
        self.takes_changes()?;
        self.sweep();
        let Some(all_left) = self.left_by_going_back_checked() else {
            let above = self.dir().parent().unwrap_or(self.dir());
            return Err(CoreError::Internal(about_path(
                "The folder beside Nonlinear's data folder couldn't be read, so nothing was taken \
                 away. Check your permissions on it, then try again.",
                above,
            )));
        };
        let mut stay = Vec::new();
        for left in all_left {
            if !take_away_leftover(&left.folder)? {
                stay.push(left.folder);
            }
        }
        self.write(&SYSTEM, "take_away_leftover", &(), |tx| {
            no_longer_applies(tx, &NOT_GONE_BACK)
        })?;
        Ok(stay)
    }
}

/// Puts the copy that is ready in the place of the data folder, and gives the folder from
/// before its name. `home` is the data folder, held by nobody else: the server has stopped
/// and its store is closed. See the top of this file for what is on the disk after each step.
///
/// If the disk can't change two folders' places in one step, nothing is changed, and what was
/// prepared is taken away again.
pub fn go_back(ready: GoingBack, home: Home) -> Result<WentBack, CoreError> {
    go_back_in_steps(ready, home, &|_| ())
}

/// `go_back`, for tests that stop it at a step.
#[cfg(feature = "testing")]
pub fn go_back_with(
    ready: GoingBack,
    home: Home,
    at: impl Fn(Step),
) -> Result<WentBack, CoreError> {
    go_back_in_steps(ready, home, &at)
}

fn go_back_in_steps(
    ready: GoingBack,
    home: Home,
    at: &dyn Fn(Step),
) -> Result<WentBack, CoreError> {
    let unchanged = |why: &str| {
        // It is ours, and nobody goes on with it.
        let _ = take_away_leftover(&ready.copy);
        CoreError::Internal(about_path(
            &format!(
                "{why} So Nonlinear couldn't restore the backup. Nothing changed. Your \
                 data folder is below."
            ),
            &ready.data,
        ))
    };
    let Some(above) = ready.data.parent() else {
        return Err(unchanged("Nonlinear's data folder is a whole disk."));
    };
    let moved = || {
        unchanged(
            "The data folder, or the copy of the backup beside it, isn't where it was any more.",
        )
    };
    let (Ok(parent), Some(data), Some(copy), Some(prepared)) = (
        File::open(above),
        ready.data.file_name(),
        ready.copy.file_name(),
        which_folder(&ready.copy),
    ) else {
        return Err(moved());
    };
    // The folder that is held has to be the one at that path, and the copy the one that was
    // made for it.
    let is_the_one = is_same(&home.dir, &ready.data) && home.is_the_folder_at(&ready.data);
    let note = own_note(&ready.copy).filter(|note| {
        note.ending == ready.ending
            && note.original.is_some()
            && note.original == which_folder(&home.dir)
    });
    let (true, Some(mut note)) = (is_the_one, note) else {
        return Err(moved());
    };
    if !note.made.unchanged(&ready.copy, &ready.copy.join(DATABASE)) {
        return Err(unchanged(
            "The prepared copy of the backup changed after Nonlinear checked it.",
        ));
    }
    #[cfg(feature = "testing")]
    at(Step::Checked);
    // Resolve both names in the very directory that the disk will use for the exchange.
    if folder_at(&parent, copy) != Some(prepared) || folder_at(&parent, data) != note.original {
        return Err(moved());
    }
    #[cfg(feature = "testing")]
    at(Step::Exchanging);
    if let Err(error) = renameat_with(&parent, copy, &parent, data, RenameFlags::EXCHANGE) {
        let why = match error {
            Errno::NOTSUP | Errno::XDEV | Errno::INVAL => {
                "The disk that Nonlinear's data folder is on can't put one folder in the place \
                 of another in one step, and Nonlinear doesn't go back in any other way."
                    .to_owned()
            }
            _ => format!(
                "The copy of the backup couldn't be put in the place of the data folder. Details: \
                 {error}."
            ),
        };
        return Err(unchanged(&why));
    }
    // The disk swaps names, with no condition on their identities. If a name changed
    // in that last instant, don't write a note or rename an unrecognized folder.
    if folder_at(&parent, copy) != note.original || which_folder(&ready.data) != Some(prepared) {
        let _ = crate::disk::wait_for_the_disk(&parent);
        return Err(CoreError::Internal(about_path(
            "The folders changed during the restore. Nonlinear exchanged them but couldn't verify \
             which folder it moved aside. Keep both folders. The Finder hides the name used for \
             the folder moved aside. Look for it here.",
            &ready.copy,
        )));
    }
    // A stop before this is saved leaves the first dated look to set the time.
    if let Ok(last) = ready.github.lock()
        && let Some(time) = last.as_ref().and_then(crate::pulls::GitHubTime::now)
    {
        note.github = Some(time);
        let _ = write_note(&ready.data, &note);
    }
    // From here on the data folder is the one from the backup. Whatever fails now, the next
    // start goes on with it.
    let _ = sync_folder(above);
    at(Step::InPlace);
    // If it can't get its name now, it keeps the one from the moment of the change, and the
    // next start tries again. That is no reason to say that Nonlinear didn't go back.
    let waiting = above.join(format!("{BUILD}{}", note.ending));
    let kept_as = name_what_was_before(&ready.data, above, &note).unwrap_or(waiting);
    at(Step::Named);
    // The lock is in the folder from before, and goes with this.
    drop(home);
    Ok(WentBack {
        to: note.to,
        at: note.at,
        kept_as,
        second: note.second.filter(|_| !note.backups_stayed),
    })
}

fn folder_at(parent: &File, name: &std::ffi::OsStr) -> Option<(u64, u64)> {
    use rustix::fs::{Mode, OFlags, openat};
    let flags = OFlags::RDONLY | OFlags::DIRECTORY | OFlags::NOFOLLOW | OFlags::CLOEXEC;
    let folder = File::from(openat(parent, name, flags, Mode::empty()).ok()?);
    Some(crate::home::number(&folder.metadata().ok()?))
}

fn is_original(waiting: &Path, note: &Note) -> bool {
    // Both folders are on the same disk. Its number can change at each mount.
    note.original
        .is_some_and(|(_, number)| which_folder(waiting).is_some_and(|(_, found)| found == number))
        && own_note(waiting).is_none()
}

/// Gives the folder from before the name that the note in the data folder says, or the next
/// one that is free, and gives back where it is. If it has its name already, that is where.
/// The note says the name before the folder has it, so that a start that goes on from here
/// says the same.
fn name_what_was_before(data: &Path, above: &Path, note: &Note) -> Result<PathBuf, CoreError> {
    let waiting = above.join(format!("{BUILD}{}", note.ending));
    let named = above.join(&note.aside);
    // One with its own note in it is a copy that never got to the place of the data folder,
    // and not the folder from before.
    if !is_original(&waiting, note) {
        return if is_original(&named, note) {
            Ok(named)
        } else {
            Err(CoreError::Internal(MISSING_BEFORE.into()))
        };
    }
    let failed = |error: io::Error| {
        CoreError::Internal(about_path(
            &format!(
                "Nonlinear restored the backup, but the folder with everything as it was \
                 before couldn't get its name. It is still called \"{BUILD}{}\", beside the data \
                 folder below, and the Finder doesn't show it. The next start tries again. \
                 Details: {error}.",
                note.ending
            ),
            data,
        ))
    };
    let base = note
        .aside
        .rsplit_once(" (")
        .map_or(note.aside.as_str(), |(base, _)| base);
    for number in 1..=NAMES {
        let name = match number {
            1 => note.aside.clone(),
            _ => format!("{base} ({number})"),
        };
        if note.earlier.iter().any(|kept| kept.name == name) {
            continue;
        }
        let to = above.join(&name);
        // Nobody looks first whether the name is free: the disk says so when it is asked to
        // give the name, and only then is that true.
        if name != note.aside {
            let note = Note {
                aside: name,
                ..note.clone()
            };
            write_note(data, &note).map_err(failed)?;
        }
        match renameat_with(CWD, &waiting, CWD, &to, RenameFlags::NOREPLACE) {
            Ok(()) => {
                let _ = sync_folder(above);
                return Ok(to);
            }
            // Something took the name just now.
            Err(Errno::EXIST) => {}
            Err(error) => return Err(failed(error.into())),
        }
    }
    Err(failed(io::Error::other("every name is taken")))
}

/// Writes the note anew, so that whoever reads it finds all of the old one or all of the new
/// one.
fn write_note(folder: &Path, note: &Note) -> io::Result<()> {
    let bytes = serde_json::to_vec(note)?;
    if bytes.len() as u64 > LONGEST {
        return Err(io::Error::new(
            ErrorKind::FileTooLarge,
            "Too many files to keep track of in this copy.",
        ));
    }
    let new = crate::before_start::unfinished(folder, &bytes)?;
    if !note_in(folder).is_some_and(|old| old.ending == note.ending) {
        return Err(io::Error::other("The note about going back changed."));
    }
    new.persist(folder.join(NOTE))?;
    sync_folder(folder)
}

pub(crate) fn note_upgrade(folder: &Path, name: &str) -> io::Result<()> {
    if let Some(mut note) = own_note(folder) {
        note.upgrades.push(Held::read(folder, name)?);
        write_note(folder, &note)?;
    }
    Ok(())
}

/// What the note in a folder says, if there is one. No link is followed.
fn note_in(folder: &Path) -> Option<Note> {
    let note = folder.join(NOTE);
    if !is_real_folder(folder) || !is_plain_file(&note) {
        return None;
    }
    let mut text = Vec::new();
    let file = File::open(note).ok()?;
    file.take(LONGEST + 1).read_to_end(&mut text).ok()?;
    let mut lines = text.split(|byte| *byte == b'\n');
    let mut note: Note = serde_json::from_slice(lines.next()?).ok()?;
    for line in lines {
        let Ok((brought, name, mark)) = serde_json::from_slice::<(bool, PathBuf, [i64; 7])>(line)
        else {
            // A hard stop can leave the last line unfinished.
            break;
        };
        if !brought && let Ok(file) = name.strip_prefix("states") {
            note.states.files.insert(file.to_owned(), mark);
            continue;
        }
        let made = if brought {
            &mut note.brought
        } else {
            &mut note.made
        };
        made.files.insert(name, mark);
    }
    Some(note)
}

/// What the note in a folder says, if this is a copy that going back made and that is still
/// waiting beside the data folder: its name is the one that the note in it says.
fn own_note(folder: &Path) -> Option<Note> {
    let name = folder.file_name()?.to_str()?;
    let ending = name.strip_prefix(BUILD)?;
    note_in(folder).filter(|note| note.ending == ending)
}

/// Takes away what is recorded and unchanged in a prepared copy, and then the folder
/// if nothing else is in it. Says whether it is gone. Any other
/// folder is refused, and nothing in it is touched.
pub fn take_away_leftover(folder: &Path) -> Result<bool, CoreError> {
    take_away_in_steps(folder, &|| (), None)
}

/// `take_away_leftover`, for a test that changes something after the folder was looked at.
#[cfg(feature = "testing")]
pub fn take_away_leftover_with(folder: &Path, then: impl Fn()) -> Result<bool, CoreError> {
    take_away_in_steps(folder, &then, None)
}

fn take_away_in_steps(
    folder: &Path,
    then: &dyn Fn(),
    known: Option<&Note>,
) -> Result<bool, CoreError> {
    let not_one = || {
        CoreError::Invalid(about_path(
            "Nonlinear didn’t prepare the folder below for a backup restore. Nothing was removed \
             from it.",
            folder,
        ))
    };
    let looked = which_folder(folder).zip(own_note(folder));
    let Some((which, note)) = looked else {
        return Err(not_one());
    };
    let note = known.unwrap_or(&note);
    then();
    // Looked at again before each part that is taken. If the folders had changed places
    // meanwhile, this path would be the data folder from before, with everything in it.
    // Nothing in Nonlinear does that while this runs. It is looked at all the same.
    let is_still_the_one = || {
        let is_same_folder = which_folder(folder) == Some(which);
        is_same_folder && own_note(folder).is_some_and(|now| now.ending == note.ending)
    };
    // The note goes last. Until then the folder is known for what it is.
    let parts: [&dyn Fn(); 3] = [
        &|| take_brought_states(folder, &note.states),
        &|| take_what_nonlinear_put(folder, &note.made, &note.upgrades),
        &|| {
            take_brought_backups(folder, &note.brought);
        },
    ];
    for take in parts {
        if !is_still_the_one() {
            return Err(not_one());
        }
        take();
    }
    if !is_still_the_one() {
        return Err(not_one());
    }
    if !fs::read_dir(folder)
        .is_ok_and(|mut entries| entries.all(|one| one.is_ok_and(|e| e.file_name() == NOTE)))
    {
        return Ok(false);
    }
    take_file(&folder.join(NOTE));
    match fs::remove_dir(folder) {
        Ok(()) => Ok(true),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(true),
        Err(_) => Ok(false),
    }
}

/// Keeps the name of the folder from before in the data folder that came from the backup,
/// with those that the data folder knew of before, and says so in the history. For the
/// change that tells the owner, once the folder has its name.
fn remember_from_before(tx: &crate::Tx, went: &WentBack, note: &Note) -> Result<(), CoreError> {
    let Some(name) = went.kept_as.file_name().and_then(|name| name.to_str()) else {
        return Ok(());
    };
    let mut all = kept_from_before(tx.conn)?;
    let known = |all: &[Kept], name: &str| all.iter().any(|kept| kept.name == name);
    for earlier in &note.earlier {
        if !known(&all, &earlier.name) {
            all.push(earlier.clone());
        }
    }
    if all
        .iter()
        .any(|kept| kept.name == name && kept.at == note.at && kept.to == note.to)
    {
        return Ok(());
    }
    all.retain(|kept| kept.name != name);
    all.push(Kept {
        name: name.to_owned(),
        states: note
            .original
            .filter(|_| note.states_stayed)
            .map(|(_, ino)| ino),
        at: note.at,
        to: note.to,
    });
    tx.conn.execute(
        "INSERT INTO settings(key, value) VALUES(?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        rusqlite::params![FROM_BEFORE, serde_json::to_string(&all)?],
    )?;
    let words = format!(
        "Nonlinear went back to a backup. Your data from just before the restore is in the folder \
         \"{name}\", beside the data folder."
    );
    tx.event(
        "note",
        None,
        serde_json::Value::Null,
        serde_json::Value::String(words),
    )?;
    Ok(())
}

/// Where to find the previous data when a start is refused before the owner was told.
/// No note means there is nothing to report. A missing folder needs a warning.
pub fn folder_before_restore(data: &Path) -> Result<Option<String>, CoreError> {
    let Some(note) = note_in(data) else {
        return Ok(None);
    };
    let above = data.parent().unwrap_or(data);
    // It may not have its name yet.
    let waiting = above.join(format!("{BUILD}{}", note.ending));
    if is_original(&waiting, &note) {
        Ok(Some(format!("{BUILD}{}", note.ending)))
    } else if is_original(&above.join(&note.aside), &note) {
        Ok(Some(note.aside))
    } else {
        Err(CoreError::Internal(MISSING_BEFORE.into()))
    }
}

/// For a start that is refused. If Nonlinear went back to a backup and no start has told the
/// owner yet, the words say that too, and where everything from before is: whoever reads
/// only that the database can't be used, right after going back, thinks the worst. Once a
/// start has told the owner, the note is gone and this adds nothing.
pub(crate) fn said_at_a_refused_start(error: CoreError, data: &Path) -> CoreError {
    let place = match folder_before_restore(data) {
        Ok(None) => return error,
        Ok(Some(name)) => format!(
            "Your data from just before the restore is in the folder \"{name}\", beside the data folder, \
             and nothing in it was changed."
        ),
        Err(_) => MISSING_BEFORE.to_owned(),
    };
    let more = format!(" Nonlinear just restored a backup. {place}");
    // Before the path that the words end with, if they do.
    let add = |message: String| match message.split_once("\n> ") {
        Some((words, path)) => format!("{words}{more}\n> {path}"),
        None => format!("{message}{more}"),
    };
    match error {
        CoreError::Internal(message) => CoreError::InternalAfterRestore(add(message)),
        CoreError::CantUse { why, message } => CoreError::CantUse {
            why,
            message: add(message),
        },
        other => other,
    }
}

/// How long a folder that was cut off in its first moment is left alone.
const FIRST_MOMENT: std::time::Duration = std::time::Duration::from_secs(10 * 60);

/// Whether a folder was last changed more than ten minutes ago, by the clock of this
/// computer. If that can't be told, or the time is later than now, it wasn't.
fn was_made_long_ago(folder: &Path) -> bool {
    let changed = fs::symlink_metadata(folder).and_then(|found| found.modified());
    let since = changed.ok().and_then(|at| at.elapsed().ok());
    since.is_some_and(|since| since > FIRST_MOMENT)
}

/// Whether the folder that a data folder is in is on the same disk. If not, the data folder
/// is the top of a disk, and nothing beside it can take its place in one step.
fn has_room_beside(data: &Path) -> bool {
    use std::os::unix::fs::MetadataExt;
    let disk = |folder: &Path| fs::metadata(folder).ok().map(|found| found.dev());
    let above = data.parent().and_then(disk);
    above.is_some() && above == disk(data)
}

/// Which folder is at a path at this moment, as the disk tells its folders apart. Nothing if
/// it isn't a real folder.
fn which_folder(folder: &Path) -> Option<(u64, u64)> {
    use std::os::unix::fs::MetadataExt;
    let found = fs::symlink_metadata(folder).ok()?;
    found.is_dir().then(|| (found.dev(), found.ino()))
}

/// What a folder takes on the disk. No link is followed.
pub(crate) fn size_of(folder: &Path) -> u64 {
    let (mut bytes, mut seen) = (0, 0);
    let mut left = vec![folder.to_owned()];
    while let Some(next) = left.pop() {
        for entry in fs::read_dir(&next).into_iter().flatten().flatten() {
            seen += 1;
            if seen > MANY {
                return bytes;
            }
            let Ok(found) = fs::symlink_metadata(entry.path()) else {
                continue;
            };
            if found.is_dir() {
                left.push(entry.path());
            } else {
                bytes += found.len();
            }
        }
    }
    bytes
}

/// The day, as this computer's clock and time zone have it, such as `December 27`.
fn day_of(at: Ms) -> String {
    let day = Timestamp::from_millisecond(at).map(|at| at.to_zoned_datetime(TimeZone::system()));
    let day = day.map(|at| at.strftime("%B %-d").to_string());
    day.unwrap_or_else(|_| "today".into())
}

const MISSING_BEFORE: &str = "The folder with everything from before isn't where it was. \
    Look for it in the Finder. Keep both folders if another one has taken its place.";

fn went_back_words(went: &WentBack, note: &Note, now: Ms) -> String {
    let accounts = if note.check_accounts {
        put_back::ACCOUNTS_NOTICE
    } else {
        ""
    };
    let folders = if note.left_folders {
        " Nonlinear leaves the folders of removed accounts alone in \"Nonlinear Accounts\", \
         where they may still have their sign-ins."
    } else {
        ""
    };
    let answers = match note.unsaved_answers {
        0 => String::new(),
        n => {
            let what = if n == 1 { "answer" } else { "answers" };
            format!(
                " Nonlinear couldn't save the last words of {n} chat {what}. Ask again if you still need them."
            )
        }
    };
    let mut states = String::new();
    if note.added_states > 0 {
        states.push_str(" Nonlinear transferred the lists of saved work folders.");
    }
    if note.renumbered_states > 0 {
        states.push_str(
            " Where two copies had the same number, both were kept and one got a new number.",
        );
    }
    if note.lists_stayed && (note.states_stayed || !note.states.files.is_empty()) {
        states.push_str(" Nonlinear couldn't read the lists of saved work folders in the old database. Keep the folder from before.");
    }
    if note.states_elsewhere {
        states.push_str(" Too many saved files to list here. They stayed in the states folder in the folder from before. Keep that folder so Nonlinear can find them.");
    } else if note.states_stayed {
        states.push_str(" Nonlinear couldn't bring the saved files along. Keep the folder from before so Nonlinear can look for them there.");
    } else if !note.states.files.is_empty() {
        states.push_str(" Nonlinear also transferred the saved files.");
    }
    let unchecked = match note.unchecked_backups {
        0 => String::new(),
        n => {
            let what = if n == 1 { "backup" } else { "backups" };
            format!(
                " Nonlinear couldn't check the files set aside for {n} {what}. The folder from before still has them."
            )
        }
    };
    let again = words_about(
        &note.crew_again,
        note.more_crew_again,
        note.removed_again,
        note.numbers_again,
    );
    if !is_original(&went.kept_as, note) {
        return format!(
            "{}{answers}{again}{accounts}{folders}{states}{unchecked} {MISSING_BEFORE} Its name just after the change was \"{BUILD}{}\". \
             The Finder hides names that begin with a dot.{}",
            WENT_BACK.what,
            note.ending,
            words_for_the_owner(&note.untold, note.more)
        );
    }
    let name = went.kept_as.file_name().unwrap_or_default();
    let name = name.to_string_lossy();
    // It couldn't get its name yet.
    let hidden = if name.starts_with(BUILD) {
        " The Finder doesn't show that folder, because its name begins with a dot. Nonlinear \
         gives it another name at its next start, if it can."
    } else {
        ""
    };
    // The way in the app first, if there is one, and never by the name of a screen: the
    // screens can change, and this is read long after.
    let undo = match (note.of_now, note.backups_stayed) {
        (Some(of_now), false) if !note.missing_now.is_empty() => format!(
            "To undo this, restore the backup Nonlinear made {} just before the restore.",
            on_when(of_now, now)
        ),
        (Some(of_now), false) => format!(
            "To undo this, follow the same steps to restore the backup Nonlinear made \
             {} just before the restore: it has everything as it was then. If you chose the \
             wrong backup, choose another one: the earlier backups are all still there.",
            on_when(of_now, now)
        ),
        (_, true) => "Your earlier backups couldn't be brought along. They are in that folder, \
                      and not in the list of backups, so this can't be undone in Nonlinear \
                      itself."
            .to_owned(),
        (None, false) => "There is no backup of how it was just before, because that database \
                          was damaged. So this can't be undone in Nonlinear itself. The earlier \
                          backups are all still there, and that folder has the damaged database \
                          as it was."
            .to_owned(),
    };
    let missing = |names: &[String], more: u32, what: &str| {
        if names.is_empty() {
            return String::new();
        }
        let names: Vec<String> = names.iter().map(|name| format!("\"{name}\"")).collect();
        let more = match more {
            0 => String::new(),
            more => format!(", and {more} more"),
        };
        format!(
            " {what}: {}{more}. Look for them in that folder.",
            names.join(", ")
        )
    };
    let missing_now = missing(
        &note.missing_now,
        note.more_missing_now,
        "The backup made just before going back can't bring back these attached files in full",
    );
    let missing = missing(
        &note.missing,
        note.more_missing,
        "These attachments are missing because the backup didn't contain complete copies",
    );
    let later = if note.added_states == 0 && (note.states.files.is_empty() || note.states_stayed) {
        "Work since the backup is only in that folder."
    } else {
        "Other work since the backup is only in that folder."
    };
    let text = format!(
        "{}{answers} The backup was made {}. Your data from just before the restore is in the folder \"{name}\", \
         beside Nonlinear's data folder, and nothing in it was changed.{hidden} {later} Every claim that was open in the backup was ended, \
         with a note for whoever had it.{}{again}{accounts}{folders}{missing} {undo}{missing_now}{states}{unchecked} {} The folder is here:",
        WENT_BACK.what,
        on_when(went.to, now),
        words_for_the_owner(&note.untold, note.more),
        WENT_BACK.advice
    );
    about_path(&text, &went.kept_as)
}

/// `today at 10:12`, or `on 24 December at 10:12`.
fn on_when(at: Ms, now: Ms) -> String {
    let when = from_when(at, now);
    if when.starts_with("today") {
        when
    } else {
        format!("on {when}")
    }
}

/// Why nothing came of it. The words say that nothing was changed if the backup that was
/// chosen is still there, which is what `chosen` says, and that it is gone if it isn't.
fn not_gone_back(why: &CoreError, chosen: Option<&Path>) -> CoreError {
    let words = match chosen {
        Some(_) => format!(
            "Nonlinear couldn't restore the backup. Nothing changed. What went wrong: \
             {why}"
        ),
        None => format!(
            "Nonlinear couldn't restore the backup. The backup that you chose isn't there any \
             more. Everything else is as it was: your data folder wasn't changed. Choose another \
             backup from the list. What went wrong: {why}"
        ),
    };
    match why {
        CoreError::NotFound(_) => CoreError::NotFound(words),
        CoreError::Invalid(_) | CoreError::NotFolder { .. } | CoreError::CantUse { .. } => {
            CoreError::Invalid(words)
        }
        _ => CoreError::Internal(words),
    }
}

fn disk_words_for(folder: &Path, error: &io::Error) -> String {
    about_path(
        &format!("The computer couldn't write to the folder below. Details: {error}."),
        folder,
    )
}

// ---- What a backup doesn't have ----

/// What happened after a backup was made, so it isn't in it. Only what somebody did counts:
/// not what Nonlinear noted by itself, such as a backup.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct NotInIt {
    /// Issues that were filed since and aren't in the trash now.
    pub issues: u32,
    /// Comments that were written since and aren't in the trash now, on such issues.
    pub comments: u32,
    /// Messages the owner sent in chats that aren't in the trash now.
    pub chat_messages: u32,
    /// Everything else in the history.
    pub others: u32,
}

impl Store {
    /// Counts what one of this data folder's backups doesn't have: what somebody did after its
    /// last entry in the history. Nothing if that can't be known, because the history of the
    /// backup isn't the beginning of the one that is here, as after Nonlinear went back to an
    /// earlier backup, or because the database here is damaged. That is when somebody needs to
    /// go back most. Whoever shows this never takes "not known" for "nothing".
    pub fn not_in_backup(&self, snapshot: &Path) -> Result<Option<NotInIt>, CoreError> {
        let all = self.snapshots()?;
        let Some(found) = all.iter().find(|one| one.dir == snapshot) else {
            return Err(CoreError::NotFound(
                "That backup isn't in Nonlinear's data folder. Choose a backup from the list."
                    .into(),
            ));
        };
        let Some(copy) = Checked::open(&found.dir.join(DATABASE)) else {
            return Ok(None);
        };
        let Ok(last) = copy.last_event() else {
            return Ok(None);
        };
        let counted = self.read(|conn| {
            let after = match &last {
                None => 0,
                Some(last) => {
                    // The same entry has to be here under the same number. If not, the two
                    // histories parted before it.
                    let here = crate::backup_make::event(conn, last.id)?;
                    if here.as_ref() != Some(last) {
                        return Ok(None);
                    }
                    last.id
                }
            };
            // An issue or a comment that is in the trash by now isn't one that would be
            // missed. What was done to it is still among everything else.
            let counted = conn.query_row(
                "SELECT count(*) FILTER (WHERE kind = 'issue.create' AND EXISTS(
                            SELECT 1 FROM issues i JOIN teams t ON t.id = i.team_id
                            WHERE i.id = events.issue_id
                              AND i.trashed_at IS NULL AND t.trashed_at IS NULL)),
                        count(*) FILTER (WHERE kind = 'comment.add' AND EXISTS(
                            SELECT 1 FROM comments c JOIN issues i ON i.id = c.issue_id
                              JOIN teams t ON t.id = i.team_id
                            WHERE c.id = events.after ->> '$.comment' AND c.trashed_at IS NULL
                              AND i.trashed_at IS NULL AND t.trashed_at IS NULL)),
                        count(*) FILTER (WHERE kind = 'chat.say' AND EXISTS(
                            SELECT 1 FROM chats c WHERE c.id = events.after ->> '$.chat'
                              AND c.trashed_at IS NULL AND c.emptied_at IS NULL)),
                        count(*)
                 FROM events WHERE id > ?1 AND actor <> 'system'",
                [after],
                |row| {
                    let (issues, comments, chat_messages, all): (u32, u32, u32, u32) =
                        (row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?);
                    Ok(NotInIt {
                        issues,
                        comments,
                        chat_messages,
                        others: all
                            .saturating_sub(issues)
                            .saturating_sub(comments)
                            .saturating_sub(chat_messages),
                    })
                },
            )?;
            Ok(Some(counted))
        });
        match counted {
            Err(why) if why.is_damage() => Ok(None),
            other => other,
        }
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod state_tests {
    use super::*;
    use crate::file_states::Why;
    use crate::testing::TestClock;

    #[test]
    fn the_last_state_mark_never_overflows_the_note() {
        let dir = tempfile::TempDir::new().unwrap();
        let coming = dir.path().join(crate::backups_along::STATES_COMING);
        fs::create_dir(&coming).unwrap();
        let path = coming.join("one");
        fs::write(&path, "one").unwrap();
        let file = fs::File::create(dir.path().join("note")).unwrap();
        file.set_len(LONGEST - 1).unwrap();
        let mut marks = Made {
            writing: Some(Arc::new(
                fs::OpenOptions::new()
                    .append(true)
                    .open(dir.path().join("note"))
                    .unwrap(),
            )),
            ..Made::default()
        };
        assert!(marks.record(&coming, &path).is_err());
        assert!(file.metadata().unwrap().len() <= LONGEST);
    }

    #[test]
    fn even_when_the_state_marks_do_not_fit_the_backup_can_be_put_back() {
        let top = tempfile::TempDir::new().unwrap();
        let clock = Arc::new(TestClock::new());
        let home = Home::open(&top.path().join("data")).unwrap();
        let store = Arc::new(Store::open(home, clock.clone()).unwrap());
        store.start_worked().unwrap();
        let backup = store.back_up().unwrap();
        clock.advance(61_000);
        let path = top.path().join("one");
        fs::write(&path, "kept").unwrap();
        let mut save = store.start_state(None);
        let kept = save
            .keep_file(&mut fs::File::open(path).unwrap(), 100, Some(3))
            .unwrap();
        let crate::file_states::Kept::File { ref sha, .. } = kept else {
            panic!()
        };
        let sha = sha.clone();
        let mut list = crate::file_states::List::default();
        list.paths.insert(
            "one".into(),
            crate::file_states::Entry { kept, marks: None },
        );
        let (id, _) = save.remember("work", Why::First, None, &list).unwrap();
        let at = store.dir().to_owned();
        let ready = store
            .ready_in_steps(&backup.dir, &|_| (), |folder, note| {
                if note.states.files.is_empty() {
                    return write_note(folder, note);
                }
                let mut full = note.clone();
                full.states
                    .files
                    .insert(PathBuf::from("a".repeat(LONGEST as usize)), [0; 7]);
                write_note(folder, &full)
            })
            .unwrap();
        drop(store);
        let went = go_back(ready, Home::open(&at).unwrap()).unwrap();
        let store = Store::open(Home::open(&at).unwrap(), clock).unwrap();
        store.after_going_back().unwrap();
        let state = store.file_state(id).unwrap();
        assert!(state.whole);
        assert!(
            store
                .state_path(&state.list_sha, None)
                .unwrap()
                .starts_with(&went.kept_as)
        );
        let local = at.join("states/files").join(&sha[..2]).join(&sha);
        fs::create_dir_all(local.parent().unwrap()).unwrap();
        fs::write(&local, b"k").unwrap();
        assert!(store.file_state(id).unwrap().whole);
        assert_eq!(
            fs::read(store.state_path(&sha, Some(4)).unwrap()).unwrap(),
            b"kept"
        );
        let away = top.path().join("away");
        fs::rename(&went.kept_as, &away).unwrap();
        assert!(!store.file_state(id).unwrap().whole);
        fs::rename(&away, &went.kept_as).unwrap();
        assert!(store.file_state(id).unwrap().whole);
        assert!(
            store
                .open_asks()
                .unwrap()
                .iter()
                .any(|q| q.question.contains("states folder")
                    && q.question.contains("lists")
                    && !q.question.contains("Work since the backup is only"))
        );
    }
}
