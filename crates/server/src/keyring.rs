//! The files with keys in them, and `server.json`. All of them are for the
//! owner's account alone, and nobody ever reads half of one.

use std::collections::BTreeMap;
use std::fs::{self, File, Permissions};
use std::io::{self, ErrorKind, Write};
use std::os::unix::fs::PermissionsExt;
use std::path::Path;
use std::sync::{Mutex, MutexGuard, PoisonError};

use nonlinear_core::{CoreError, Ctx, NewCrew, Store, key_hash, new_key, same_hash};
use nonlinear_wire::ServerFile;

use crate::auth::Caller;
use crate::log::Log;

pub(crate) const OWNER: &str = "owner.key";
const READ: &str = "read.key";
const CREW: &str = "keys.json";
pub(crate) const SERVER: &str = "server.json";

/// How long a key is, without what it starts with: 32 bytes in base64.
const KEY_LENGTH: usize = 43;

/// The keys that work. The owner's and the one that may only look are kept as
/// hashes. Those of the crew are what goes into `keys.json`.
pub(crate) struct KeyRing {
    owner: Vec<u8>,
    read: Vec<u8>,
    /// By the crew member's number, so that a new name changes nothing here.
    crew: Mutex<BTreeMap<i64, String>>,
}

impl KeyRing {
    /// Reads the files, and makes what is missing or doesn't work any more. A
    /// restored copy has no keys at all, and an older database has forgotten the
    /// newest ones.
    pub(crate) fn open(store: &Store, log: &Log) -> Result<KeyRing, CoreError> {
        let dir = store.dir();
        // For test copies only. The app keeps the owner's key out of files.
        let owner = single(store, OWNER, "nlo_", log)?;
        let read = single(store, READ, "nlr_", log)?;
        let found = crew_file(dir, log)?;
        let mut crew = BTreeMap::new();
        for (id, name) in store.crew_keys_by_name()? {
            let works = match found.get(&name) {
                Some(key) => store.crew_for_key(key)? == Some(id),
                None => false,
            };
            let key = match found.get(&name) {
                Some(key) if works => key.clone(),
                _ => store.issue_key(id)?,
            };
            crew.insert(id, key);
        }
        let ring = KeyRing {
            owner: key_hash(&owner),
            read: key_hash(&read),
            crew: Mutex::new(crew),
        };
        ring.save(store, &ring.crew())?;
        Ok(ring)
    }

    /// Whose key this is. All of them are compared, whichever it turns out to be.
    pub(crate) fn whose(&self, store: &Store, key: &str) -> Result<Option<Caller>, CoreError> {
        let hash = key_hash(key);
        let owner = same_hash(&hash, &self.owner);
        let read = same_hash(&hash, &self.read);
        let crew = store.crew_for_key(key);
        if owner {
            return Ok(Some(Caller::Owner));
        }
        if read {
            return Ok(Some(Caller::ReadOnly));
        }
        Ok(crew?.map(Caller::Crew))
    }

    /// Adds a crew member and puts its key into the file. The key goes nowhere
    /// else.
    pub(crate) fn add_crew(
        &self,
        store: &Store,
        ctx: &Ctx,
        new: NewCrew,
    ) -> Result<i64, CoreError> {
        let mut crew = self.crew();
        let (id, key) = store.add_crew(ctx, new)?;
        crew.insert(id, key);
        self.save(store, &crew)?;
        Ok(id)
    }

    /// Gives a crew member another name, in the file too.
    pub(crate) fn rename_crew(
        &self,
        store: &Store,
        ctx: &Ctx,
        id: i64,
        name: &str,
    ) -> Result<(), CoreError> {
        let crew = self.crew();
        store.rename_crew(ctx, id, name)?;
        self.save(store, &crew)
    }

    fn crew(&self) -> MutexGuard<'_, BTreeMap<i64, String>> {
        // A crash leaves the map as it was before or after the change.
        self.crew.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Writes `keys.json` as the crew is now.
    fn save(&self, store: &Store, crew: &BTreeMap<i64, String>) -> Result<(), CoreError> {
        let mut file: BTreeMap<String, &str> = BTreeMap::new();
        for (id, name) in store.crew_keys_by_name()? {
            if let Some(key) = crew.get(&id) {
                file.insert(name, key);
            }
        }
        write_private(store, CREW, &serde_json::to_vec_pretty(&file)?)
    }
}

/// The one key in a file, made if there is none that Nonlinear could have made.
fn single(store: &Store, name: &str, starts: &str, log: &Log) -> Result<String, CoreError> {
    let dir = store.dir();
    let path = dir.join(name);
    match read_private(&path) {
        Ok(Some(text)) => {
            let key = text.trim_end();
            let ours = key.strip_prefix(starts).is_some_and(|rest| {
                rest.len() == KEY_LENGTH
                    && rest
                        .bytes()
                        .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
            });
            if ours {
                return Ok(key.to_owned());
            }
            set_aside(dir, name, log)?;
        }
        Ok(None) => {}
        Err(_) => set_aside(dir, name, log)?,
    }
    let key = new_key(starts)?;
    write_private(store, name, key.as_bytes())?;
    Ok(key)
}

/// What is in `keys.json`. One that can't be read is set aside, and then there
/// is nothing in it.
fn crew_file(dir: &Path, log: &Log) -> Result<BTreeMap<String, String>, CoreError> {
    let read = match read_private(&dir.join(CREW)) {
        Ok(None) => return Ok(BTreeMap::new()),
        Ok(Some(text)) => serde_json::from_str(&text).ok(),
        Err(_) => None,
    };
    if let Some(keys) = read {
        return Ok(keys);
    }
    set_aside(dir, CREW, log)?;
    Ok(BTreeMap::new())
}

/// The text of a file that only the owner's account may read. One that others
/// could read is closed to them. Nothing if there is no such file.
fn read_private(path: &Path) -> io::Result<Option<String>> {
    let found = match fs::symlink_metadata(path) {
        Ok(found) => found,
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(error),
    };
    // A link could lead anywhere.
    if !found.is_file() {
        return Err(io::Error::other("not an ordinary file"));
    }
    if found.permissions().mode() & 0o177 != 0 {
        fs::set_permissions(path, Permissions::from_mode(0o600))?;
    }
    fs::read_to_string(path).map(Some)
}

/// Gives a file that can't be used another name, so that nothing in it is lost.
fn set_aside(dir: &Path, name: &str, log: &Log) -> Result<(), CoreError> {
    let failed = |error: io::Error| cant_save(name, &error);
    let mut number = 1;
    let aside = loop {
        let aside = match number {
            1 => format!("{name}.set-aside"),
            _ => format!("{name}.set-aside-{number}"),
        };
        match fs::symlink_metadata(dir.join(&aside)) {
            Err(error) if error.kind() == ErrorKind::NotFound => break aside,
            Err(error) => return Err(failed(error)),
            Ok(_) => number += 1,
        }
    };
    fs::rename(dir.join(name), dir.join(&aside)).map_err(failed)?;
    // It may hold keys. A link or a folder keeps the mode it has.
    if fs::symlink_metadata(dir.join(&aside)).is_ok_and(|found| found.is_file()) {
        fs::set_permissions(dir.join(&aside), Permissions::from_mode(0o600)).map_err(failed)?;
    }
    log.line(format!(
        "The file {name} couldn't be read. It is called {aside} now, and there are new keys."
    ));
    Ok(())
}

/// Writes a file for the owner's account alone, beside its place first, so that
/// whoever reads it gets all of the old one or all of the new one.
fn write_private(store: &Store, name: &str, bytes: &[u8]) -> Result<(), CoreError> {
    // Another folder there has keys of its own.
    if !store.is_in_place() {
        return Err(CoreError::Internal(format!(
            "The file {name} can't be saved: the data folder was moved or replaced while \
             Nonlinear was running, so it stops. Start it again with NONLINEAR_HOME set to where \
             the folder is now. It makes every key that is missing when it starts."
        )));
    }
    let dir = store.dir();
    let write = || -> io::Result<()> {
        let mut file = tempfile::Builder::new()
            .prefix(&format!(".{name}-"))
            .permissions(Permissions::from_mode(0o600))
            .tempfile_in(dir)?;
        // Said again, because the umask has a say in what a new file gets.
        file.as_file()
            .set_permissions(Permissions::from_mode(0o600))?;
        file.write_all(bytes)?;
        file.as_file().sync_all()?;
        file.persist(dir.join(name)).map_err(|error| error.error)?;
        File::open(dir)?.sync_all()
    };
    write().map_err(|error| cant_save(name, &error))
}

fn cant_save(name: &str, error: &io::Error) -> CoreError {
    let why = match error.kind() {
        ErrorKind::StorageFull | ErrorKind::QuotaExceeded => "The disk is full. Free up some space",
        _ => "Check that you're allowed to change the data folder and what is in it",
    };
    CoreError::Internal(format!(
        "Nonlinear can't save the file {name} in its data folder. {why}, then start Nonlinear \
         again. It makes every key that is missing when it starts."
    ))
}

/// Says where the server listens, for the programs that look for it.
pub(crate) fn say_where(store: &Store, here: &ServerFile) -> Result<(), CoreError> {
    write_private(store, SERVER, &serde_json::to_vec(here)?)
}

/// What `server.json` says, if it is there and can be read.
pub(crate) fn where_it_is(dir: &Path) -> Option<ServerFile> {
    let text = read_private(&dir.join(SERVER)).ok()??;
    serde_json::from_str(&text).ok()
}

/// The owner's key, for the owner's own program.
pub(crate) fn owner_key(dir: &Path) -> Option<String> {
    let text = read_private(&dir.join(OWNER)).ok()??;
    Some(text.trim_end().to_owned())
}
