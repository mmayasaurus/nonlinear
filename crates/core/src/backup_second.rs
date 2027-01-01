//! The folder that every backup is copied to as well, meant to be off this Mac.

use std::fs::{self, DirBuilder};
use std::io::{self, ErrorKind};
use std::os::unix::fs::DirBuilderExt;
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::backup_keep::name_of;
use crate::backup_make::random_ending;
use crate::backup_notices::{NO_SECOND, UNREACHABLE, no_longer_applies};
use crate::before_start::{TEXT, TEXT_NAME, take_away_unfinished, unfinished_while};
use crate::crew::not_text;
use crate::disk_look::{ask_disk, ask_disk_to};
use crate::error::about_path;
use crate::home::{is_inside, is_same, outside, real_data_folder};
use crate::sizes::SECOND_FOLDER;
use crate::store::sync_folder;
use crate::{Actor, CoreError, Ctx, Ms, Store};

const SETTING: &str = "backup.second_folder";
/// How the name of a folder for second copies starts.
const OWN: &str = "nonlinear-backup-";
/// The heading of the part of the text about the copies from before a start that is about
/// backups. It is the last one, and stands alone.
const SECTION: &str = "\nIN A NEW FOLDER\n\n";

/// What the setting holds. Both, because a restored copy has the setting too:
/// it must not write into the original's folder, or clear old backups there.
#[derive(Debug, Serialize, Deserialize)]
struct Chosen {
    folder: String,
    /// The data folder that it was chosen for.
    data_folder: String,
}

impl Chosen {
    fn own_for(&self, data: &Path) -> Option<&Path> {
        is_same(Path::new(&self.data_folder), data).then(|| Path::new(&self.folder))
    }
}

/// The page shows the folder the owner chose, one above the one we made in it.
pub(crate) fn chosen_folder(own: &Path) -> &Path {
    own.parent().unwrap_or(own)
}

/// What a backup finds chosen when it wants to make its second copy.
pub(crate) struct Choice {
    /// As it is kept. Each choice makes a folder with a name of its own, so this
    /// also tells whether something else has been chosen since.
    pub kept: Option<String>,
    /// The folder, if it was chosen for the data folder that is open.
    pub folder: Option<PathBuf>,
}

impl Store {
    /// Chooses where backups are copied to as well, or with none, that they
    /// aren't. Each choice gets a new folder of its own inside the one given, so
    /// nothing that is there already is ever touched. Copies made before stay
    /// where they are. `from` is the folder the owner saw, or none.
    pub fn set_second_backup_folder(
        &self,
        ctx: &Ctx,
        folder: Option<&Path>,
        from: Option<&Path>,
    ) -> Result<(), CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can choose backup locations.".into(),
            ));
        }
        let data_folder = text(self.dir())?;
        // All of it before the change, which makes everyone else wait: the disk
        // may take long to answer.
        let made = folder
            .map(|folder| make_in_time(self.dir(), folder, self.now()))
            .transpose();
        let own = made.as_ref().ok().cloned().flatten();
        let asked = (
            folder.map(Path::to_string_lossy),
            from.map(Path::to_string_lossy),
        );
        let mut used = false;
        let set = self.write(ctx, "set_second_backup_folder", &asked, |tx| {
            let before = read_choice(kept_choice(tx.conn)?.as_deref())?;
            let now = before
                .as_ref()
                .and_then(|one| one.own_for(self.dir()))
                .map(chosen_folder);
            if now != from {
                return Err(CoreError::SecondFolderChanged(now.map(Path::to_owned)));
            }
            let chosen = match made? {
                Some(own) => Some(Chosen {
                    folder: text(&own)?,
                    data_folder,
                }),
                None if before.is_none() => return Ok(()),
                None => None,
            };
            tx.conn.execute(
                "INSERT INTO settings(key, value) VALUES(?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![SETTING, serde_json::to_string(&chosen)?],
            )?;
            // A new choice has no copies yet. An old disk may still answer later.
            tx.conn.execute(
                "DELETE FROM settings WHERE key = ?1",
                [crate::backup_known::SECOND_COPIED],
            )?;
            crate::backup_files::ReadParts::clear_second(tx)?;
            tx.event("backup.second_folder", None, json!(before), json!(chosen))?;
            // The next backup says so if the new one can't be reached either.
            no_longer_applies(tx, &UNREACHABLE)?;
            if chosen.is_some() {
                no_longer_applies(tx, &NO_SECOND)?;
            }
            used = true;
            Ok(())
        });
        if used && set.is_ok() {
            self.running.forget_second_look();
            // Taken out, it says nothing: another window may have chosen one since. One backup too
            // many does no harm.
            if folder.is_some() {
                self.running.wants_second.store(true, Ordering::SeqCst);
            }
        }
        // Refused, or a repeat of an earlier request: the folder made for it is
        // nobody's. This only takes one that is empty.
        if let Some(own) = own.filter(|_| !used || set.is_err()) {
            let _ = ask_disk(&own.clone(), move || fs::remove_dir(own));
        }
        set
    }

    /// Whether a second folder waits for its first copy. Only a backup that begins ends this, so it
    /// holds however another one stood when the folder was chosen.
    pub fn wants_second_copy(&self) -> bool {
        self.running.wants_second.load(Ordering::SeqCst)
    }

    /// After a start: the same for a folder that was chosen before it and has no copy yet.
    pub fn look_for_a_first_copy(&self) -> Result<(), CoreError> {
        let now = self.now();
        let copied = self.read(|conn| crate::backup_known::last_second_copy(conn, now))?;
        if copied.is_none() && self.second_choice()?.folder.is_some() {
            self.running.wants_second.store(true, Ordering::SeqCst);
        }
        Ok(())
    }

    /// What is chosen for second copies. The disk of that folder isn't asked
    /// anything here.
    pub(crate) fn second_choice(&self) -> Result<Choice, CoreError> {
        let kept = self.read(kept_choice)?;
        let folder = read_choice(kept.as_deref())?
            .and_then(|chosen| chosen.own_for(self.dir()).map(Path::to_owned));
        Ok(Choice { kept, folder })
    }

    /// The folders that Nonlinear itself writes to: the data folder, and the one for
    /// second copies if there is one.
    pub fn own_folders(&self) -> Result<Vec<PathBuf>, CoreError> {
        let second = self.second_choice()?.folder;
        Ok([self.dir().to_owned()].into_iter().chain(second).collect())
    }

    /// Why a folder can't be the one for second copies, if it can't: it is the data folder,
    /// in it or around it, the owner's real one, or no folder at all. For whoever shows a
    /// folder before it is chosen. Nothing is made or changed.
    pub fn cant_be_second_folder(data: &Path, folder: &Path) -> Option<CoreError> {
        Self::can_serve(data, folder).err()
    }

    /// Where a folder really is, if backups can be copied into it.
    fn can_serve(data: &Path, folder: &Path) -> Result<PathBuf, CoreError> {
        let real = real_data_folder()?;
        let place = outside(folder, &real, SECOND_FOLDER, "Choose another folder.")?;
        // It is kept as text, so find out now if it can't be.
        text(&place)?;
        if is_inside(&place, data) || is_inside(data, &place) {
            return Err(CoreError::Invalid(about_path(
                "The second backup folder has to be apart from Nonlinear's data folder, neither \
                 in it nor around it, and the one below isn't. Choose a different folder, best on \
                 another disk.",
                folder,
            )));
        }
        if !fs::metadata(&place).is_ok_and(|found| found.is_dir()) {
            return Err(CoreError::Invalid(about_path(
                "No folder exists at the path below. Create it first or choose another folder.",
                folder,
            )));
        }
        Ok(place)
    }
}

/// Whether the folder for second copies is where it was. If not, it is never made
/// again: a disk that isn't connected would turn into a folder on this one. A
/// link isn't followed, because it could lead anywhere.
pub(crate) fn is_there(folder: &Path) -> bool {
    fs::symlink_metadata(folder).is_ok_and(|found| found.is_dir())
}

/// What is chosen, as it is kept, for whichever data folder. Nothing if none is.
pub(crate) fn kept_choice(conn: &Connection) -> Result<Option<String>, CoreError> {
    let value: Option<String> = conn
        .query_row(
            "SELECT value FROM settings WHERE key = ?1",
            [SETTING],
            |r| r.get(0),
        )
        .optional()?;
    // "null" once none was chosen again.
    Ok(value.filter(|value| value != "null"))
}

fn read_choice(kept: Option<&str>) -> Result<Option<Chosen>, CoreError> {
    Ok(kept.map(serde_json::from_str).transpose()?)
}

/// Puts the steps for beginning again beside the backups: whoever has lost the Mac has nothing
/// but this folder. If there is anything with that name it stays, because somebody may have
/// written into it.
pub(crate) fn explain(folder: &Path, keep_going: &dyn Fn() -> bool) -> io::Result<()> {
    // A late copy can leave unfinished steps even after another run wrote the text.
    take_away_unfinished(folder, false, keep_going);
    if !keep_going() {
        return Ok(());
    }
    let text = folder.join(TEXT_NAME);
    match fs::symlink_metadata(&text) {
        Err(error) if error.kind() == ErrorKind::NotFound => {}
        there => return there.map(|_| ()),
    }
    if !keep_going() {
        return Ok(());
    }
    let (_, section) = TEXT.split_once(SECTION).unwrap_or(("", TEXT));
    let steps = format!("How to restore one of these backups\n\n{section}");
    // Not in the way that never writes over anything. Some of the disks that people keep
    // backups on can't do that, and nobody else makes this name.
    let copy = unfinished_while(folder, steps.as_bytes(), keep_going)?;
    crate::files::persist_while(copy, &text, keep_going)?;
    if keep_going() {
        sync_folder(folder)?;
    }
    Ok(())
}

/// Makes the folder for the copies in the chosen one, unless its disk doesn't answer.
fn make_in_time(data: &Path, folder: &Path, now: Ms) -> Result<PathBuf, CoreError> {
    let (data, chosen) = (data.to_owned(), folder.to_owned());
    let make = move || make_own(&Store::can_serve(&data, &chosen)?, now);
    // Nobody will ever use one that is made later. This only takes one that is empty.
    let too_late = |made: Result<PathBuf, CoreError>| {
        if let Ok(own) = made {
            let _ = fs::remove_dir(own);
        }
    };
    ask_disk_to(folder, make, too_late).unwrap_or_else(|| {
        Err(CoreError::Invalid(about_path(
            "The disk with the folder below doesn't answer, so it wasn't chosen. A disk that was \
             asleep needs a moment. Try again, or choose a folder on another disk.",
            folder,
        )))
    })
}

/// Makes a folder that nothing else uses in the chosen one. The time in its name, written as in
/// the name of a backup, tells which is the newest if there are several.
fn make_own(place: &Path, now: Ms) -> Result<PathBuf, CoreError> {
    let own = place.join(format!("{OWN}{}-{}", name_of(now, 1)?, random_ending()?));
    // Fails if there is one of that name, so an earlier one is never used again.
    DirBuilder::new().mode(0o700).create(&own).map_err(|_| {
        CoreError::Invalid(about_path(
            "Nonlinear can't make a folder in the one below, so it wasn't chosen. Check that \
             you're allowed to change it and that its disk has free space, or choose another.",
            place,
        ))
    })?;
    if sync_folder(place).is_err() {
        // Each backup would fail there. This only takes one that is empty.
        let _ = fs::remove_dir(&own);
        return Err(CoreError::Invalid(about_path(
            "The disk with the folder below can't be used for backups, because it doesn't tell \
             Nonlinear when something is safely on it. So it wasn't chosen. Choose a folder on \
             another disk.",
            place,
        )));
    }
    Ok(own)
}

/// Whether this is a folder for second copies, by its name.
pub(crate) fn is_own(folder: &Path) -> bool {
    folder.file_name().is_some_and(|name| {
        // The usual Mac disk ignores capital letters.
        let name = name.to_string_lossy().to_lowercase();
        name.starts_with(OWN)
    })
}

fn text(path: &Path) -> Result<String, CoreError> {
    path.to_str()
        .map(str::to_owned)
        .ok_or_else(|| not_text(path))
}
