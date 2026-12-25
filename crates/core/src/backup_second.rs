//! The folder that every backup is copied to as well, meant to be off this Mac.

use std::fs::{self, DirBuilder};
use std::io;
use std::os::unix::fs::DirBuilderExt;
use std::path::{Path, PathBuf};

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::backup_make::random_ending;
use crate::backup_notices::{NO_SECOND, UNREACHABLE, no_longer_applies};
use crate::crew::not_text;
use crate::home::{is_inside, is_same, outside, real_data_folder};
use crate::store::sync_folder;
use crate::{Actor, CoreError, Ctx, Store};

const SETTING: &str = "backup.second_folder";

/// What the setting holds. Both, because a restored copy has the setting too:
/// it must not write into the original's folder, or clear old backups there.
#[derive(Debug, Serialize, Deserialize)]
struct Chosen {
    folder: String,
    /// The data folder that it was chosen for.
    data_folder: String,
}

impl Store {
    /// Chooses where backups are copied to as well, or with none, that they
    /// aren't. Each choice gets a new folder of its own inside the one given, so
    /// nothing that is there already is ever touched. Copies made before stay
    /// where they are.
    pub fn set_second_backup_folder(
        &self,
        ctx: &Ctx,
        folder: Option<&Path>,
    ) -> Result<(), CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can choose where backups go.".into(),
            ));
        }
        let data_folder = text(self.dir())?;
        // Before the change, which makes everyone else wait.
        let place = folder.map(|folder| self.can_serve(folder)).transpose();
        let asked = folder.map(Path::to_string_lossy);
        self.write(ctx, "set_second_backup_folder", &asked, |tx| {
            let before = setting(tx.conn)?;
            let chosen = match place? {
                Some(place) => Some(Chosen {
                    folder: text(&make_own(&place)?)?,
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
            tx.event("backup.second_folder", None, json!(before), json!(chosen))?;
            // The next backup says so if the new one can't be reached either.
            no_longer_applies(tx, &UNREACHABLE)?;
            match chosen {
                Some(_) => no_longer_applies(tx, &NO_SECOND),
                None => Ok(()),
            }
        })
    }

    /// The folder for second copies, if one was chosen for the data folder that
    /// is open. It is an error if that isn't there: it is never made again,
    /// because a disk that isn't connected would turn into a folder on this one.
    pub(crate) fn second_backup_folder(&self) -> Result<Option<PathBuf>, CoreError> {
        let Some(chosen) = self.read(setting)? else {
            return Ok(None);
        };
        if !is_same(Path::new(&chosen.data_folder), self.dir()) {
            return Ok(None);
        }
        let folder = PathBuf::from(chosen.folder);
        // A link isn't followed: it could lead anywhere.
        if fs::symlink_metadata(&folder).is_ok_and(|found| found.is_dir()) {
            Ok(Some(folder))
        } else {
            Err(CoreError::Invalid(UNREACHABLE.text()))
        }
    }

    /// Where a folder really is, if backups can be copied into it.
    fn can_serve(&self, folder: &Path) -> Result<PathBuf, CoreError> {
        let place = outside(folder, &real_data_folder()?, "Choose a different folder.")?;
        // It is kept as text, so find out now if it can't be.
        text(&place)?;
        if is_inside(&place, self.dir()) || is_inside(self.dir(), &place) {
            return Err(CoreError::Invalid(format!(
                "The second backup folder has to be apart from Nonlinear's data folder, neither \
                 in it nor around it, and {} isn't. Choose a different folder, best on another \
                 disk.",
                folder.display()
            )));
        }
        if !fs::metadata(&place).is_ok_and(|found| found.is_dir()) {
            return Err(CoreError::Invalid(format!(
                "There's no folder at {}. Make it first, or choose another.",
                folder.display()
            )));
        }
        Ok(place)
    }
}

/// What was chosen, for whichever data folder.
fn setting(conn: &Connection) -> Result<Option<Chosen>, CoreError> {
    let value: Option<String> = conn
        .query_row(
            "SELECT value FROM settings WHERE key = ?1",
            [SETTING],
            |r| r.get(0),
        )
        .optional()?;
    match value {
        // "null" once none was chosen again.
        Some(value) => Ok(serde_json::from_str(&value)?),
        None => Ok(None),
    }
}

/// Makes a folder that nothing else uses in the chosen one.
fn make_own(place: &Path) -> Result<PathBuf, CoreError> {
    let own = place.join(format!("nonlinear-backup-{}", random_ending()?));
    let failed = |_: io::Error| {
        CoreError::Invalid(format!(
            "Nonlinear can't make a folder in {}, so it wasn't chosen. Check that you're allowed \
             to change it and that its disk has free space, or choose another.",
            place.display()
        ))
    };
    // Fails if there is one of that name, so an earlier one is never used again.
    DirBuilder::new().mode(0o700).create(&own).map_err(failed)?;
    sync_folder(place).map_err(failed)?;
    Ok(own)
}

fn text(path: &Path) -> Result<String, CoreError> {
    path.to_str()
        .map(str::to_owned)
        .ok_or_else(|| not_text(path))
}
