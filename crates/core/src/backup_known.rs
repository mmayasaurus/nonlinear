//! What is known about the backups, for the owner's page. Nothing here changes anything.
//! What asks a disk is apart from what asks the database, because a disk may never answer.

use std::fs;
use std::os::unix::fs::MetadataExt;
use std::path::{Component, Path, PathBuf};

pub use nonlinear_wire::PlaceKind;
use rusqlite::OptionalExtension;

use crate::backup_keep::snapshots_in;
use crate::backup_notices::{DAMAGED, FAILED, UNREACHABLE};
use crate::backup_second::{chosen_folder, is_there};
use crate::go_back::size_of;
use crate::{CoreError, Ms, Store};

/// Where the newest second copy's time is kept, for when its disk is away.
pub(crate) const SECOND_COPIED: &str = "backup.second_copied";

/// A clock that was once far ahead says nothing about how recent a copy is.
pub(crate) fn last_second_copy(
    conn: &rusqlite::Connection,
    now: Ms,
) -> Result<Option<Ms>, CoreError> {
    let copied: Option<String> = conn
        .query_row(
            "SELECT value FROM settings WHERE key = ?1",
            [SECOND_COPIED],
            |row| row.get(0),
        )
        .optional()?;
    Ok(copied
        .and_then(|at| at.parse::<Ms>().ok())
        .filter(|at| at.saturating_sub(now) <= crate::backup_notices::DAY))
}

/// The folder that was chosen for the second copy of every backup, as the database knows it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SecondFolder {
    /// The folder that the owner chose.
    pub chosen: PathBuf,
    /// The folder of Nonlinear's own in it, where the copies are.
    pub own: PathBuf,
    /// When the newest copy was made that the database knows of.
    pub last_copy: Option<Ms>,
    /// What the owner is being told about it, if there is trouble with it.
    pub trouble: Option<String>,
}

/// What a folder's disk says about it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Placed {
    pub kind: PlaceKind,
    /// Such as "iCloud Drive", or the name of the disk or of the folder.
    pub name: String,
    /// It is there, and it is a real folder.
    pub is_there: bool,
    /// It is on the data disk and nothing copies it to the internet.
    pub is_same_disk: bool,
    /// When the newest backup in it was made, if it has any.
    pub newest: Option<Ms>,
}

impl Store {
    /// Whether a backup is being made now.
    pub fn is_backing_up(&self) -> bool {
        self.running.is_busy()
    }

    /// What all the backups on this Mac take on the disk, with their files. Not counted to
    /// the end if there are very many files.
    pub fn backups_take(&self) -> u64 {
        size_of(&self.backups())
    }

    /// Why there is no new backup, if the last one didn't work: what the owner is being told
    /// about it, also after they have closed that.
    pub fn backup_trouble(&self) -> Result<Option<String>, CoreError> {
        self.read(|conn| {
            for about in [&DAMAGED, &FAILED] {
                if let Some(text) = going_on(conn, about.what)? {
                    return Ok(Some(text));
                }
            }
            Ok(None)
        })
    }

    /// The folder that was chosen for second copies of this data folder. Its disk isn't asked
    /// anything here.
    pub fn second_folder(&self) -> Result<Option<SecondFolder>, CoreError> {
        let Some(own) = self.second_choice()?.folder else {
            return Ok(None);
        };
        let chosen = chosen_folder(&own).to_owned();
        self.read(|conn| {
            let last_copy = last_second_copy(conn, self.now())?;
            Ok(Some(SecondFolder {
                chosen,
                own,
                last_copy,
                trouble: going_on(conn, UNREACHABLE.what)?,
            }))
        })
    }
}

/// The newest notice that begins like this and whose trouble isn't over.
fn going_on(conn: &rusqlite::Connection, what: &str) -> Result<Option<String>, CoreError> {
    Ok(conn
        .query_row(
            "SELECT question FROM asks
             WHERE told_at IS NULL AND issue_id IS NULL AND crew_id IS NULL
               AND substr(question, 1, length(?1)) = ?1
             ORDER BY id DESC LIMIT 1",
            [what],
            |row| row.get(0),
        )
        .optional()?)
}

/// Asks the disk about a folder that backups are copied to, or could be. `own` is the folder
/// of Nonlinear's in it, if one was made. This can take as long as the disk likes, so nobody
/// should wait for it who can't give up.
pub fn look_at_place(
    chosen: &Path,
    own: Option<&Path>,
    data: &Path,
    cloud: Option<&Path>,
) -> Placed {
    let disk = |path: &Path| fs::metadata(path).ok().map(|found| found.dev());
    let there = own.unwrap_or(chosen);
    let is_there = is_there(there);
    let (kind, name) = name_of_place(chosen, cloud);
    // A link in iCloud Drive that leads out of it is copied nowhere.
    let is_copied = kind == PlaceKind::Cloud
        && fs::canonicalize(there).is_ok_and(|real| {
            let cloud = cloud.and_then(|cloud| fs::canonicalize(cloud).ok());
            real == there || name_of_place(&real, cloud.as_deref()).0 == PlaceKind::Cloud
        });
    Placed {
        kind,
        name,
        is_there,
        is_same_disk: is_there
            && !is_copied
            && disk(there).is_some_and(|its| Some(its) == disk(data)),
        newest: own
            .filter(|_| is_there)
            .and_then(|own| snapshots_in(own).ok()?.first().map(|newest| newest.at)),
    }
}

/// Where iCloud Drive is on this Mac, going by `HOME`. Nothing if nobody can say where the
/// home folder is. Whether it is turned on shows in whether that folder is there.
pub fn cloud_folder() -> Option<PathBuf> {
    let home = std::env::home_dir()?;
    Some(home.join("Library/Mobile Documents/com~apple~CloudDocs"))
}

/// What kind of place a folder is, and what the owner calls it. Only its path is looked at,
/// so this never waits for a disk.
///
/// `cloud` is where iCloud Drive is, as `cloud_folder` says it.
pub fn name_of_place(folder: &Path, cloud: Option<&Path>) -> (PlaceKind, String) {
    let own_name = || {
        let name = folder.file_name().unwrap_or(folder.as_os_str());
        name.to_string_lossy().into_owned()
    };
    if cloud.is_some_and(|cloud| folder.starts_with(cloud)) {
        return (PlaceKind::Cloud, "iCloud Drive".into());
    }
    // Where the Mac keeps what other programs copy to the internet.
    let synced = std::env::home_dir().map(|home| home.join("Library/CloudStorage"));
    if synced.is_some_and(|synced| folder.starts_with(synced)) {
        return (PlaceKind::Cloud, own_name());
    }
    // The Mac shows each disk but its own as a folder in `/Volumes`.
    let mut parts = folder.components();
    let in_volumes = parts.next() == Some(Component::RootDir)
        && parts.next() == Some(Component::Normal("Volumes".as_ref()));
    match parts.next() {
        Some(Component::Normal(disk)) if in_volumes => {
            (PlaceKind::Disk, disk.to_string_lossy().into_owned())
        }
        _ => (PlaceKind::Folder, own_name()),
    }
}
