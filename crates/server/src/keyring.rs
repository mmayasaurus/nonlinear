//! The files with keys in them, and `server.json`. All of them are for the
//! owner's account alone, and nobody ever reads half of one.

use std::collections::BTreeMap;
use std::fs::{self, File, Permissions};
use std::io::{self, ErrorKind, Write};
use std::os::unix::fs::PermissionsExt;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, MutexGuard, PoisonError};

use nonlinear_core::{
    Actor, CantUse, CoreError, Ctx, Edit, Field, Moved, NewCrew, Store, ToTrash, TrashId,
    TrashKind, Undone, What, key_hash, new_key, same_hash, wait_for_the_disk,
};
use nonlinear_wire::{CREW_FILE, CopyKind, OWNER_FILE, READ_FILE, SERVER_FILE, ServerFile};

use crate::auth::Caller;
use crate::log::Log;
use crate::window::{STARTS, Window};

pub(crate) const OWNER: &str = OWNER_FILE;
const READ: &str = READ_FILE;
const CREW: &str = CREW_FILE;

/// How many letters and digits at random the name of an unfinished file ends with.
const RANDOM: usize = 6;

/// How long a key is, without what it starts with: 32 bytes in base64.
const KEY_LENGTH: usize = 43;

/// The keys that work. The window's, the owner's and the one that may only look are
/// kept as hashes. Those of the crew are what goes into `keys.json`.
pub(crate) struct KeyRing {
    /// Never in a file.
    window: Option<Vec<u8>>,
    quick: Option<Vec<u8>>,
    /// Only a test copy has one.
    owner: Option<Vec<u8>>,
    /// A backup that is looked into has none.
    read: Option<Vec<u8>>,
    crew: Mutex<Crew>,
    /// Whether the crew's keys open anything. In a backup that is looked into they don't:
    /// that is for the owner alone, and the database there still knows every agent's key.
    crew_gets_in: AtomicBool,
}

/// The crew's keys, and whether `keys.json` says the same.
#[derive(Default)]
struct Crew {
    /// By the crew member's number, so that a new name changes nothing here.
    keys: BTreeMap<i64, String>,
    /// The file may be behind the database.
    owed: bool,
}

impl KeyRing {
    /// Reads the files, and makes what is missing or doesn't work any more. A
    /// restored copy has no keys at all, and an older database has forgotten the
    /// newest ones.
    pub(crate) fn open(
        store: &Store,
        log: &Log,
        window: Option<&Window>,
    ) -> Result<KeyRing, CoreError> {
        if window.is_some_and(|window| {
            !is_one_of_ours(&window.key, STARTS)
                || !is_one_of_ours(&window.quick_key, STARTS)
                || window.quick_key == window.key
        }) {
            return Err(CoreError::Internal(
                "The window's key isn't one that Nonlinear has made, so it didn't start. This is \
                 a mistake in Nonlinear."
                    .into(),
            ));
        }
        let window_key = window.map(|window| key_hash(&window.key));
        let copy = window.map(|window| window.copy);
        // A backup that is looked into stays as it was, and what isn't there can't be found.
        // Whatever lies there all the same stays too, and opens nothing.
        if matches!(copy, Some(CopyKind::Backup { .. })) {
            return Ok(KeyRing {
                window: window_key,
                quick: window.map(|w| key_hash(&w.quick_key)),
                owner: None,
                read: None,
                crew: Mutex::default(),
                crew_gets_in: AtomicBool::new(false),
            });
        }
        let dir = store.dir();
        take_away_unfinished(dir);
        // For test copies only. Everywhere else the owner has the window, and one that
        // lies in the folder all the same opens nothing.
        let owner = match copy {
            None | Some(CopyKind::Test) => Some(single(store, OWNER, "nlo_", log)?),
            Some(CopyKind::Everyday | CopyKind::Backup { .. } | CopyKind::Practice { .. }) => None,
        };
        if matches!(copy, Some(CopyKind::Practice { .. })) {
            // A copy never accepts a key left by another board, even in a copied file.
            let read = new_key("nlr_")?;
            write_private(store, READ, read.as_bytes()).map_err(|why| cant_start(READ, &why))?;
            let ring = KeyRing {
                window: window_key,
                quick: window.map(|w| key_hash(&w.quick_key)),
                owner: None,
                read: Some(key_hash(&read)),
                crew: Mutex::default(),
                crew_gets_in: AtomicBool::new(false),
            };
            if crate::practice::note(dir)?.is_some_and(|note| note.agents) {
                ring.practice_agents(store, true)?;
            }
            return Ok(ring);
        }
        let read = single(store, READ, "nlr_", log)?;
        let found = crew_file(dir, log)?;
        let mut crew = Crew::default();
        let mut missing = Vec::new();
        for (id, name) in store.crew_keys_by_name()? {
            match found.get(&name) {
                Some(key) if store.crew_for_key(key)? == Some(id) => {
                    crew.keys.insert(id, key.clone());
                }
                _ => missing.push(id),
            }
        }
        // All at once. If this isn't the database that the log belongs to, that may only
        // show at a later key, and the ones before it would stay in the log.
        crew.keys.extend(store.issue_keys(&missing)?);
        // Also if nothing is new: a start that can't write any files here is refused before it
        // has saved its first sign of life. Otherwise each try would keep another copy of the
        // database as it was before a start.
        save(store, &mut crew).map_err(|why| cant_start(CREW, &why))?;
        Ok(KeyRing {
            window: window_key,
            quick: window.map(|w| key_hash(&w.quick_key)),
            owner: owner.as_deref().map(key_hash),
            read: Some(key_hash(&read)),
            crew: Mutex::new(crew),
            crew_gets_in: AtomicBool::new(true),
        })
    }

    pub(crate) fn practice_agents(&self, store: &Store, on: bool) -> Result<(), CoreError> {
        let mut crew = self.crew();
        *crew = Crew::default();
        if on {
            save(store, &mut crew).map_err(|why| cant_start(CREW, &why))?;
        }
        self.crew_gets_in.store(on, Ordering::Release);
        Ok(())
    }

    /// Whose key this is. All of them are compared, whichever it turns out to be.
    pub(crate) fn whose(&self, store: &Store, key: &str) -> Result<Option<Caller>, CoreError> {
        let hash = key_hash(key);
        let is = |there: &Option<Vec<u8>>| there.as_ref().is_some_and(|it| same_hash(&hash, it));
        let window = is(&self.window);
        let quick = is(&self.quick);
        let owner = is(&self.owner);
        let read = is(&self.read);
        let crew = store.crew_for_key(key);
        if window {
            return Ok(Some(Caller::Window));
        }
        if quick {
            return Ok(Some(Caller::Quick));
        }
        if owner {
            return Ok(Some(Caller::Owner));
        }
        if read {
            return Ok(Some(Caller::ReadOnly));
        }
        if !self.crew_gets_in.load(Ordering::Acquire) {
            return Ok(None);
        }
        if let Some(id) = crew? {
            return Ok(Some(Caller::Crew(id)));
        }
        // A retired member's companion can still end its own run.
        if let Some(id) = store.companion_for_key(key)? {
            return Ok(Some(Caller::Companion(id)));
        }
        // A retirement can reach the database before the file. Distinguish
        // that crew member from an unknown key without accepting the key.
        let mut was = None;
        for (id, old) in &self.crew().keys {
            if same_hash(&hash, &key_hash(old)) {
                was = Some(*id);
            }
        }
        if let Some(id) = was {
            store.still_here(Actor::Crew(id))?;
        }
        Ok(None)
    }

    /// Adds a crew member and puts its key into the file. The key goes nowhere
    /// else.
    pub(crate) fn add_crew(
        &self,
        store: &Store,
        ctx: &Ctx,
        new: NewCrew,
    ) -> Result<i64, CoreError> {
        const DONE: &str = "The agent was added, but its key couldn't be saved in keys.json. \
                            Don't add it again.";
        self.change(store, DONE, |keys| {
            let (id, key) = store.add_crew(ctx, new)?;
            keys.insert(id, key);
            Ok(id)
        })
    }

    /// Gives a crew member another name, in the file too.
    pub(crate) fn rename_crew(
        &self,
        store: &Store,
        ctx: &Ctx,
        id: i64,
        name: &str,
    ) -> Result<Vec<i64>, CoreError> {
        const DONE: &str = "The agent has its new name, but it couldn't be saved in keys.json.";
        self.change(store, DONE, |_| store.rename_crew(ctx, id, name))
    }

    /// Makes an edit, which may give a crew member another name. The file follows then.
    pub(crate) fn edit(
        &self,
        store: &Store,
        ctx: &Ctx,
        edits: &[Edit],
    ) -> Result<Vec<i64>, CoreError> {
        const DONE: &str = "All of it was changed, but an agent's new name couldn't be saved in \
                            keys.json.";
        let is_name = |edit: &Edit| {
            matches!(edit.what, What::Crew(_))
                && edit
                    .changes
                    .iter()
                    .any(|change| change.field == Field::Name)
        };
        // Nobody else gives one, and what is refused must not touch the file.
        if ctx.actor == Actor::Owner && edits.iter().any(is_name) {
            self.change(store, DONE, |_| store.edit(ctx, edits))
        } else {
            store.edit(ctx, edits)
        }
    }

    /// Takes back what a call changed. That can be somebody's name, or that they were retired.
    pub(crate) fn undo(
        &self,
        store: &Store,
        ctx: &Ctx,
        event: i64,
        anyway: Option<&str>,
    ) -> Result<Undone, CoreError> {
        const DONE: &str = "The change was undone, but the updated agent keys couldn't be saved in \
                            keys.json.";
        let undo = || store.undo(ctx, event, anyway);
        // As above. The core refuses everybody else.
        if ctx.actor == Actor::Owner && store.undo_changes_the_crew(event)? {
            self.change(store, DONE, |_| undo())
        } else {
            undo()
        }
    }

    /// Puts things into the trash. The key of whoever is retired goes out of the file too.
    pub(crate) fn trash(
        &self,
        store: &Store,
        ctx: &Ctx,
        these: &[ToTrash],
    ) -> Result<Vec<i64>, CoreError> {
        const DONE: &str = "The agent is retired. Its key no longer works, but couldn't be removed \
                            from keys.json.";
        let kinds = these.iter().map(|one| one.kind);
        self.with_the_crew(store, ctx, kinds, DONE, || store.trash_all(ctx, these))
    }

    /// Puts things back. Whoever comes back to the crew gets a new key.
    pub(crate) fn put_back(
        &self,
        store: &Store,
        ctx: &Ctx,
        these: &[TrashId],
    ) -> Result<nonlinear_wire::CameBack, CoreError> {
        const DONE: &str = "The agent is back in the crew, but its new key couldn't be saved in \
                            keys.json.";
        let kinds = these.iter().map(|one| one.kind);
        self.with_the_crew(store, ctx, kinds, DONE, || store.put_all_back(ctx, these))
    }

    fn with_the_crew<T>(
        &self,
        store: &Store,
        ctx: &Ctx,
        mut kinds: impl Iterator<Item = TrashKind>,
        done: &str,
        change: impl FnOnce() -> Result<T, CoreError>,
    ) -> Result<T, CoreError> {
        if ctx.actor == Actor::Owner && kinds.any(|kind| kind == TrashKind::Crew) {
            self.change(store, done, |_| change())
        } else {
            change()
        }
    }

    /// Changes the crew and then the file. What the file still owes comes first:
    /// if a name was given away that it doesn't know of yet, the next one to get
    /// that name would find somebody else's key under it.
    fn change<T>(
        &self,
        store: &Store,
        done: &str,
        change: impl FnOnce(&mut BTreeMap<i64, String>) -> Result<T, CoreError>,
    ) -> Result<T, CoreError> {
        let mut crew = self.crew();
        if !self.crew_gets_in.load(Ordering::Acquire) {
            return change(&mut BTreeMap::new());
        }
        if crew.owed {
            save(store, &mut crew).map_err(|why| {
                CoreError::Internal(format!(
                    "Nothing was done, because an earlier change couldn't be saved in keys.json \
                     yet. {}",
                    why.advice()
                ))
            })?;
        }
        // Before the change, and it stays if that fails: saving once too often
        // does no harm.
        crew.owed = true;
        let changed = change(&mut crew.keys)?;
        save(store, &mut crew)
            .map_err(|why| CoreError::Internal(format!("{done} {}", why.advice())))?;
        Ok(changed)
    }

    /// Tries again to write what the file still owes, if anything.
    pub(crate) fn save_what_is_owed(&self, store: &Store) -> Result<(), CoreError> {
        let mut crew = self.crew();
        if !crew.owed {
            return Ok(());
        }
        save(store, &mut crew).map_err(|why| {
            CoreError::Internal(format!("keys.json is behind the crew. {}", why.advice()))
        })
    }

    fn crew(&self) -> MutexGuard<'_, Crew> {
        // A crash leaves the keys as they were before or after the change, and
        // the file is owed.
        self.crew.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

/// Writes `keys.json` as the crew is now. Whoever is in it and has no key gets one, and the
/// key of whoever isn't is forgotten.
fn save(store: &Store, crew: &mut Crew) -> Result<(), Unsaved> {
    let names = store.crew_keys_by_name()?;
    crew.keys
        .retain(|id, _| names.iter().any(|(one, _)| one == id));
    let ids = names.iter().map(|(id, _)| *id);
    let missing: Vec<i64> = ids.filter(|id| !crew.keys.contains_key(id)).collect();
    if !missing.is_empty() {
        crew.keys.extend(store.issue_keys(&missing)?);
    }
    let max_active = names.iter().map(|(id, _)| *id).max().unwrap_or(0);
    let highest = store.highest_crew_id()?;
    let mut file = BTreeMap::new();
    for (id, name) in names {
        if let Some(key) = crew.keys.get(&id) {
            // A rename and both ways to find the key must reach a run together.
            file.insert(format!("{}{id}", nonlinear_wire::CREW_NUMBER), name.clone());
            file.insert(name, key.clone());
        }
    }
    if highest > max_active {
        file.insert(nonlinear_wire::CREW_HIGHEST.into(), highest.to_string());
    }
    let bytes = serde_json::to_vec_pretty(&file).map_err(CoreError::from)?;
    write_private(store, CREW, &bytes)?;
    crew.owed = false;
    Ok(())
}

/// Takes away what a server that was stopped hard in the middle of `write_private`
/// has left. They can hold keys. Only ordinary files with exactly such a name are
/// its own, and only the server that holds the lock writes here.
fn take_away_unfinished(dir: &Path) {
    let ours = |name: &str| {
        let random = [
            OWNER,
            READ,
            CREW,
            SERVER_FILE,
            crate::lately::FILE,
            nonlinear_wire::TABS_FILE,
            nonlinear_wire::PANES_FILE,
        ]
        .iter()
        .find_map(|file| name.strip_prefix(&unfinished(file)));
        random.is_some_and(|random| {
            random.len() == RANDOM && random.bytes().all(|b| b.is_ascii_alphanumeric())
        })
    };
    for entry in fs::read_dir(dir).into_iter().flatten().flatten() {
        let is_file = entry.file_type().is_ok_and(|kind| kind.is_file());
        if is_file && entry.file_name().to_str().is_some_and(ours) {
            // One that stays does no harm, and the next start tries again.
            let _ = fs::remove_file(entry.path());
        }
    }
}

/// What the name of a file begins with until it is whole.
pub(crate) fn unfinished(name: &str) -> String {
    format!(".{name}-")
}

/// The one key in a file, made if there is none that Nonlinear could have made.
fn single(store: &Store, name: &str, starts: &str, log: &Log) -> Result<String, CoreError> {
    let dir = store.dir();
    let path = dir.join(name);
    match read_private(&path) {
        Ok(Some(text)) => {
            let key = text.trim_end();
            if is_one_of_ours(key, starts) {
                return Ok(key.to_owned());
            }
            set_aside(dir, name, log)?;
        }
        Ok(None) => {}
        Err(_) => set_aside(dir, name, log)?,
    }
    let key = new_key(starts)?;
    write_private(store, name, key.as_bytes()).map_err(|why| cant_start(name, &why))?;
    Ok(key)
}

/// Whether Nonlinear could have made this key.
fn is_one_of_ours(key: &str, starts: &str) -> bool {
    let plain = |b: u8| b.is_ascii_alphanumeric() || b == b'-' || b == b'_';
    key.strip_prefix(starts)
        .is_some_and(|rest| rest.len() == KEY_LENGTH && rest.bytes().all(plain))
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
    let failed = |error: io::Error| cant_start(name, &Unsaved::from(error));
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
fn write_private(store: &Store, name: &str, bytes: &[u8]) -> Result<(), Unsaved> {
    // Another folder there has keys of its own.
    if let Some(moved) = store.moved() {
        return Err(Unsaved::Moved(moved));
    }
    write_in(store.dir(), name, bytes).map_err(Into::into)
}

pub(crate) fn write_in(dir: &Path, name: &str, bytes: &[u8]) -> io::Result<()> {
    let mut file = tempfile::Builder::new()
        .prefix(&unfinished(name))
        .rand_bytes(RANDOM)
        .permissions(Permissions::from_mode(0o600))
        .tempfile_in(dir)?;
    // Said again, because the umask has a say in what a new file gets.
    file.as_file()
        .set_permissions(Permissions::from_mode(0o600))?;
    file.write_all(bytes)?;
    wait_for_the_disk(file.as_file())?;
    file.persist(dir.join(name)).map_err(|error| error.error)?;
    wait_for_the_disk(&File::open(dir)?)?;
    Ok(())
}

/// Why a file couldn't be saved.
#[derive(Debug)]
enum Unsaved {
    Moved(Moved),
    Full,
    Denied,
    /// It isn't known what belongs in it. The database says why.
    Unknown(CoreError),
}

impl Unsaved {
    /// What to do about it while the server runs.
    fn advice(&self) -> String {
        let advice = match self {
            Unsaved::Unknown(why) => return why.to_string(),
            Unsaved::Moved(moved) => {
                let (what, then, advice) = (moved.what(), moved.then(), moved.advice());
                return format!(
                    "{what} So it {then}. {advice} It makes every key that is missing when \
                     it starts."
                );
            }
            Unsaved::Full => {
                "The disk is full. Free up some space. Nonlinear retries every 30 seconds."
            }
            Unsaved::Denied => {
                "Check that you're allowed to change the data folder and what is in it. Nonlinear \
                 retries every 30 seconds."
            }
        };
        advice.into()
    }
}

impl From<CoreError> for Unsaved {
    fn from(error: CoreError) -> Unsaved {
        Unsaved::Unknown(error)
    }
}

impl From<io::Error> for Unsaved {
    fn from(error: io::Error) -> Unsaved {
        match error.kind() {
            ErrorKind::StorageFull | ErrorKind::QuotaExceeded => Unsaved::Full,
            _ => Unsaved::Denied,
        }
    }
}

/// A server without its key files doesn't start.
fn cant_start(name: &str, why: &Unsaved) -> CoreError {
    let mut moved = None;
    let why = match why {
        Unsaved::Unknown(why) => return CoreError::Internal(why.to_string()),
        Unsaved::Moved(Moved::Folder) => {
            moved = Some(CantUse::FolderMoved);
            "The folder was moved. Set NONLINEAR_HOME to where it is now"
        }
        // Nothing was saved since it was opened, so it has all that it had.
        Unsaved::Moved(Moved::Log) => {
            let all_is_saved = false;
            moved = Some(CantUse::LogMoved { all_is_saved });
            "The file nonlinear.db-wal in it was moved. Put it back"
        }
        Unsaved::Full => "The disk is full. Free up some space",
        Unsaved::Denied => "Check that you're allowed to change the data folder and what is in it",
    };
    let words = format!(
        "Nonlinear can't save the file {name} in its data folder. {why}, then start Nonlinear \
         again. It makes every key that is missing when it starts."
    );
    match moved {
        Some(moved) => moved.because(words),
        None => CoreError::Internal(words),
    }
}

/// Says where the server listens, for the programs that look for it.
pub(crate) fn say_where(store: &Store, here: &ServerFile) -> Result<(), CoreError> {
    write_private(store, SERVER_FILE, &serde_json::to_vec(here)?)
        .map_err(|why| cant_start(SERVER_FILE, &why))
}

/// What `server.json` says, if it is there and can be read.
pub(crate) fn where_it_is(dir: &Path) -> Option<ServerFile> {
    ServerFile::read(dir)
}

/// The owner's key, for the owner's own program.
pub(crate) fn owner_key(dir: &Path) -> Option<String> {
    let text = read_private(&dir.join(OWNER)).ok()??;
    Some(text.trim_end().to_owned())
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;
    use std::fs;
    use std::sync::Arc;

    use nonlinear_core::testing::{TestClock, owner_ctx};
    use nonlinear_core::{Home, NewCrew, Store, ToTrash, TrashKind};
    use tempfile::TempDir;

    use super::KeyRing;
    use crate::log::Log;

    fn crew(name: &str) -> NewCrew {
        NewCrew {
            name: name.into(),
            family: "one".into(),
            portrait: None,
            strengths: String::new(),
            account_label: None,
            teams: Vec::new(),
        }
    }

    fn read_keys(dir: &std::path::Path) -> BTreeMap<String, String> {
        let text = fs::read_to_string(dir.join("keys.json")).unwrap();
        serde_json::from_str(&text).unwrap()
    }

    /// Putting a backup back by hand in the same folder never reuses the crew number of an agent
    /// added after the backup — whether that agent was still active or already retired, and even
    /// across a second restore by hand before adding the next agent.
    #[test]
    fn putting_back_by_hand_never_reuses_an_active_or_retired_crew_number() {
        for retire_first in [false, true] {
            let dir = TempDir::new().unwrap();
            let data = dir.path().join("data");
            let clock = Arc::new(TestClock::new());
            let log = Log::new(|_| ());

            let store = Store::open(Home::open(&data).unwrap(), clock.clone()).unwrap();
            store.start_worked().unwrap();
            let ring = KeyRing::open(&store, &log, None).unwrap();
            assert_eq!(
                ring.add_crew(&store, &owner_ctx(), crew("agent-a"))
                    .unwrap(),
                1
            );
            let backup = store.back_up().unwrap();

            // agent-c added after the backup gets id 2.
            assert_eq!(
                ring.add_crew(&store, &owner_ctx(), crew("agent-c"))
                    .unwrap(),
                2
            );
            if retire_first {
                ring.trash(
                    &store,
                    &owner_ctx(),
                    &[ToTrash {
                        kind: TrashKind::Crew,
                        id: "2".into(),
                        had: Default::default(),
                        held_by: None,
                    }],
                )
                .unwrap();
            }
            drop(ring);
            assert!(store.close().is_some());

            // Put backup back by hand (keeping keys.json; remove backups/ so only keys.json knows 2).
            let backup_db = fs::read(backup.dir.join("nonlinear.db")).unwrap();
            fs::remove_dir_all(data.join("backups")).unwrap();
            for beside in ["nonlinear.db-wal", "nonlinear.db-shm"] {
                let _ = fs::remove_file(data.join(beside));
            }
            fs::write(data.join("nonlinear.db"), &backup_db).unwrap();

            let store = Store::open(Home::open(&data).unwrap(), clock.clone()).unwrap();
            store.start_worked().unwrap();
            let ring = KeyRing::open(&store, &log, None).unwrap();
            store.after_going_back().unwrap();
            drop(ring);
            assert!(store.close().is_some());

            // Put the same backup back a second time before adding agent-d.
            for beside in ["nonlinear.db-wal", "nonlinear.db-shm"] {
                let _ = fs::remove_file(data.join(beside));
            }
            fs::write(data.join("nonlinear.db"), &backup_db).unwrap();

            let store = Store::open(Home::open(&data).unwrap(), clock.clone()).unwrap();
            store.start_worked().unwrap();
            let ring = KeyRing::open(&store, &log, None).unwrap();
            store.after_going_back().unwrap();

            let d_id = ring
                .add_crew(&store, &owner_ctx(), crew("agent-d"))
                .unwrap();
            assert_eq!(d_id, 3, "retire_first={retire_first}");
            let keys = read_keys(&data);
            assert!(
                !keys.contains_key("crew:2"),
                "retire_first={retire_first}: {keys:?}"
            );
            assert_eq!(
                keys.get("crew:3").map(String::as_str),
                Some("AGENT-D"),
                "retire_first={retire_first}: {keys:?}"
            );
        }
    }
}
