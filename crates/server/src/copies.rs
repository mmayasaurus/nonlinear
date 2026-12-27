//! Copies of attachments, for other programs. Nonlinear keeps a file under its hash, and
//! nobody else may ever write there. So another program gets a copy with the file's own
//! name, which can only be read.
//!
//! They are in the data folder, and not in the Mac's temporary folder: agents that may write
//! nearly nowhere may often write there, and could put a program in the place of a picture.
//!
//! The owner finds them in the Finder, and may unpack one, write into it or put something
//! beside it. That is their work. So nothing in there is ever taken away but a copy that is
//! still exactly as it was made, and a folder with nothing in it but what the Mac itself
//! puts in folders.

use std::collections::{BTreeMap, BTreeSet};
use std::fs::{self, DirBuilder, DirEntry, File, Permissions};
use std::io::{self, ErrorKind, Read, Write};
use std::os::unix::fs::{DirBuilderExt, MetadataExt, OpenOptionsExt, PermissionsExt};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::Instant;

use axum::http::StatusCode;
use nonlinear_core::{CoreError, OF_THE_MAC, Store, kept_in_copies};
use nonlinear_wire::hex;
use sha2::{Digest, Sha256};
use unicode_normalization::UnicodeNormalization;

use crate::downloaded::mark_as_downloaded;
use crate::kinds::{START, could_open_as, opens_as};
use crate::refusal::Refusal;

/// Where they are in the data folder.
const FOLDER: &str = nonlinear_core::FOR_OTHERS;
/// What stands before the name of a copy's folder until the copy is whole. The Finder
/// doesn't show such a folder, and nobody would call one of their own like that.
const UNFINISHED: &str = ".unfinished-";
/// The permissions of a copy. One that has others was unlocked, and may be open in an
/// editor.
const ONLY_READ: u32 = 0o400;
/// How much of a file is held at once while it is read.
const PIECE: usize = 64 * 1024;

/// What the copy is for.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum For {
    /// A program opens it, so it has to be of a kind that may be opened.
    Opening,
    /// The owner sees it in the Finder.
    Showing,
}

/// The copies in a data folder.
///
/// Each copy has a folder of its own, because names repeat. That folder's name is a hash of
/// what was put in: the copy's name, and what is in it. So whether a copy is as it was made
/// can be told from the disk alone, also after the server was ended the hard way.
#[derive(Default)]
pub(crate) struct Copies {
    /// Held while one is made or taken away, and never while one is only read at the start.
    given: Mutex<Given>,
    /// Nobody tidies up any more but the stop.
    stops: AtomicBool,
}

/// The copies that somebody was given since the start, by the name of the folder, with their
/// marks from then.
type Given = BTreeMap<String, Marks>;

/// When the copies are tidied up.
#[derive(Debug, Clone, Copy)]
pub(crate) enum When {
    /// At the start, beside everything else, until the server stops. What somebody was given
    /// since then isn't touched.
    Start,
    /// At the stop, for as long as there is time.
    Stop { until: Instant },
}

/// What tidying up leaves.
#[derive(Debug, PartialEq, Eq)]
pub(crate) struct Left {
    /// How many things stay.
    pub things: usize,
    /// Each of them was looked at.
    pub all_seen: bool,
}

/// What the file system says about a copy. As long as all of it is the same, so is what is
/// in it: the last two say when anything about it changed, and nobody can set those.
type Marks = [i64; 6];

impl Copies {
    /// Makes a copy of an attachment, or finds the one that is there and still the same.
    pub(crate) fn of(
        &self,
        store: &Store,
        id: i64,
        version: Option<u32>,
        what_for: For,
    ) -> Result<PathBuf, Refusal> {
        let file = store.attached_file(id, version)?;
        let kept = store.blob_path(&file.sha)?;
        let name = match what_for {
            For::Showing => plain_name(&file.name),
            For::Opening => {
                let ending = ending_to_open(&file.name, &kept)?;
                let (before, _) = file.name.rsplit_once('.').unwrap_or((&file.name, ""));
                opened_name(before, ending)
            }
        };
        let top = store.dir().join(FOLDER);
        // Held while it is copied. Only a page waits for this, and only for the Mac.
        find_or_make(&mut self.given(), &top, &kept, &file.sha, &name).map_err(|_| {
            Refusal::new(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Nonlinear couldn't make a copy of that file in the folder \"copies\" in its data \
                 folder. Look whether the disk is full, and whether \"copies\" is an ordinary \
                 folder. Then try again.",
            )
        })
    }

    /// The folders that the copies of all attached files can have.
    pub(crate) fn of_what_is_attached(store: &Store) -> Result<BTreeSet<String>, CoreError> {
        let names = store.attached_names()?;
        let of_a_file = |(sha, name): &(String, String)| {
            let shown = Some(plain_name(name));
            let opened = name.rsplit_once('.').and_then(|(before, _)| {
                let ending = could_open_as(name)?;
                Some(opened_name(before, ending))
            });
            let names = shown.into_iter().chain(opened);
            names
                .map(|name| folder_name(sha, &name))
                .collect::<Vec<_>>()
        };
        Ok(names.iter().flat_map(of_a_file).collect())
    }

    /// Takes away the copies of files that were removed for good, right after that. As
    /// everywhere here, one that somebody has changed is theirs and stays. Gives back how many
    /// of those there are. `before` is what `of_what_is_attached` said before the removal.
    pub(crate) fn take_away_removed(
        &self,
        store: &Store,
        before: &BTreeSet<String>,
    ) -> Result<u32, CoreError> {
        // Nobody makes one meanwhile. Only a page waits for this.
        let mut given = self.given();
        let still = Copies::of_what_is_attached(store)?;
        Ok(take_away_others(store, &mut given, &still, before))
    }

    /// Has the tidying up at the start end where it is, because the server stops.
    pub(crate) fn give_way(&self) {
        self.stops.store(true, Ordering::SeqCst);
    }

    /// Takes away every copy that is still as it was made, and then its folder if nothing
    /// else is in it. Whatever there is no time for stays until the next start.
    ///
    /// This can take long, and the data folder can be moved meanwhile. So right before anything
    /// goes, it is asked once more whether that is still in its place.
    pub(crate) fn clear(&self, store: &Store, when: When) -> Left {
        let goes_on = || match when {
            When::Start => !self.stops.load(Ordering::SeqCst),
            When::Stop { until } => Instant::now() < until,
        };
        let top = store.dir().join(FOLDER);
        let mut things = 0;
        // A link could lead to a folder of somebody else's.
        if is_folder(&top) {
            let mut entries: Vec<_> = fs::read_dir(&top).into_iter().flatten().flatten().collect();
            // The small ones first, because reading a large one can use up the time.
            entries.sort_by_cached_key(|entry| {
                let folder = Some(entry.path()).filter(|path| is_folder(path));
                let files = folder.iter().flat_map(|folder| files_in(folder));
                files
                    .filter_map(|file| Some(file.metadata().ok()?.len()))
                    .max()
            });
            for entry in entries {
                if is_of_the_mac(&entry) || !goes_on() {
                    continue;
                }
                let name = entry.file_name();
                let name = name.to_string_lossy();
                self.clear_one(store, &entry.path(), &name, when, &goes_on);
                let is_new = matches!(when, When::Start) && self.given().contains_key(&*name);
                things += usize::from(!is_new && !is_free(&entry.path()).unwrap_or(false));
            }
            let _nobody_makes_one = self.given();
            if store.is_in_place() {
                take_away_if_empty(&top);
            }
        }
        Left {
            things,
            all_seen: goes_on() && store.is_in_place(),
        }
    }

    /// How many files in there aren't copies as Nonlinear made them: what the owner has
    /// unpacked, changed or put there. Nothing is taken away. This reads a copy that was
    /// touched to its end, so nobody should wait for it who has something else to do.
    pub(crate) fn changed_by_the_owner(&self, store: &Store) -> usize {
        let top = store.dir().join(FOLDER);
        if !is_folder(&top) {
            return 0;
        }
        let mut as_made_still = 0;
        for entry in fs::read_dir(&top).into_iter().flatten().flatten() {
            let name = entry.file_name();
            let name = name.to_string_lossy();
            let folder = entry.path();
            if !is_folder(&folder) || hash_in(&name).is_none() {
                continue;
            }
            let known = self.given().get(&*name).copied();
            let untouched =
                files_in(&folder).filter(|copy| as_made(known, copy, &name, &|| true).is_some());
            as_made_still += untouched.count();
        }
        kept_in_copies(store.dir()).saturating_sub(as_made_still)
    }

    fn clear_one(
        &self,
        store: &Store,
        folder: &Path,
        name: &str,
        when: When,
        goes_on: &dyn Fn() -> bool,
    ) {
        if !is_folder(folder) {
            return;
        }
        if is_unfinished(name) {
            // Nobody makes one meanwhile, so it is from before.
            let _nobody_makes_one = self.given();
            if store.is_in_place() {
                clear_unfinished(folder);
            }
            return;
        }
        if hash_in(name).is_none() {
            return;
        }
        // Read without holding up anybody who wants a copy.
        let known = self.given().get(name).copied();
        let untouched: Vec<_> = files_in(folder)
            .filter_map(|copy| Some((as_made(known, &copy, name, goes_on)?, copy)))
            .collect();
        let given = self.given();
        let is_new = matches!(when, When::Start) && given.contains_key(name);
        if is_new || !store.is_in_place() {
            return;
        }
        for (marks, copy) in untouched {
            take_away(&copy, &marks);
        }
        take_away_if_empty(folder);
    }

    fn given(&self) -> MutexGuard<'_, Given> {
        self.given.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

fn find_or_make(
    given: &mut Given,
    top: &Path,
    kept: &Path,
    sha: &str,
    name: &str,
) -> io::Result<PathBuf> {
    if !is_folder(top) {
        // Fails if anything else is there, also a link.
        DirBuilder::new().mode(0o700).create(top)?;
    }
    let first = folder_name(sha, name);
    let mut number = 1;
    loop {
        let folder = match number {
            1 => first.clone(),
            more => format!("{first}-{more}"),
        };
        let path = top.join(&folder).join(name);
        let marks = if is_free(&top.join(&folder))? {
            make(kept, &path, &top.join(format!("{UNFINISHED}{first}")))?;
            Some(marks(&path).ok_or(ErrorKind::NotFound)?)
        } else {
            // One that somebody has changed stays as it is: that is their work now.
            as_made(given.get(&folder).copied(), &path, &folder, &|| true)
        };
        if let Some(marks) = marks {
            given.insert(folder, marks);
            return Ok(path);
        }
        number += 1;
    }
}

/// Makes a copy, which gets its place only when it is whole and marked. Until then it is in
/// the folder `unfinished`.
fn make(kept: &Path, path: &Path, unfinished: &Path) -> io::Result<()> {
    let (Some(folder), Some(name)) = (path.parent(), path.file_name()) else {
        return Err(ErrorKind::InvalidInput.into());
    };
    // One can be there from before that couldn't be taken away.
    clear_unfinished(unfinished);
    DirBuilder::new().mode(0o700).create(unfinished)?;
    let made =
        copy_and_mark(kept, &unfinished.join(name)).and_then(|()| fs::rename(unfinished, folder));
    if made.is_err() {
        clear_unfinished(unfinished);
    }
    made
}

fn copy_and_mark(kept: &Path, path: &Path) -> io::Result<()> {
    // Only what is in the file: what else belongs to it could say how to open it.
    let mut to = File::options()
        .write(true)
        .create_new(true)
        .mode(0o600)
        .open(path)?;
    io::copy(&mut File::open(kept)?, &mut to)?;
    to.flush()?;
    mark_as_downloaded(&to)?;
    to.set_permissions(Permissions::from_mode(ONLY_READ))
}

/// Takes away a copy that isn't whole. It was never given to anybody, so nobody has to look
/// at what is in it.
fn clear_unfinished(folder: &Path) {
    if is_folder(folder) {
        for file in files_in(folder) {
            let _ = fs::remove_file(file);
        }
        let _ = fs::remove_dir(folder);
    }
}

/// Takes away every copy but those of `still`, and counts the changed ones of `before`.
fn take_away_others(
    store: &Store,
    given: &mut Given,
    still: &BTreeSet<String>,
    before: &BTreeSet<String>,
) -> u32 {
    let top = store.dir().join(FOLDER);
    let mut changed = 0;
    if !is_folder(&top) {
        return changed;
    }
    for entry in fs::read_dir(&top).into_iter().flatten().flatten() {
        // Before each, because reading them takes a while.
        if !store.is_in_place() {
            break;
        }
        let (folder, name) = (entry.path(), entry.file_name());
        let name = name.to_string_lossy();
        if is_unfinished(&name) {
            clear_unfinished(&folder);
            continue;
        }
        let hash = hash_in(&name).filter(|_| is_folder(&folder));
        let Some(hash) = hash.filter(|hash| !still.contains(*hash)) else {
            continue;
        };
        for copy in files_in(&folder) {
            match as_made(given.get(&*name).copied(), &copy, &name, &|| true) {
                Some(marks) => take_away(&copy, &marks),
                None => changed += u32::from(before.contains(hash)),
            }
        }
        take_away_if_empty(&folder);
        given.remove(&*name);
    }
    changed
}

/// The marks of a copy that still has the name, the permissions and everything in it that it
/// was made with. They are from before it was looked at. `known` are its marks from when it
/// was given to somebody, and `folder` is the name of its folder.
fn as_made(
    known: Option<Marks>,
    path: &Path,
    folder: &str,
    goes_on: &dyn Fn() -> bool,
) -> Option<Marks> {
    let now = marks(path)?;
    if is_the_same(known, now) {
        return Some(now);
    }
    let (name, made) = (path.file_name()?.to_str()?, hash_in(folder)?);
    let sha = hash_of(path, goes_on).ok()??;
    (folder_name(&sha, name) == made).then_some(now)
}

/// Whether the marks alone say that nothing was changed since a copy was given to somebody.
/// Some disks keep only whole seconds. There a copy can have changed later in the second that
/// it was made in, so it has to be read.
fn is_the_same(known: Option<Marks>, now: Marks) -> bool {
    known == Some(now) && now[5] != 0
}

/// Takes away a copy, if it still has the marks from before it was looked at. Looking takes
/// a while for a large one, and whatever was saved there meanwhile is the owner's.
fn take_away(path: &Path, before: &Marks) {
    if marks(path).as_ref() == Some(before) {
        let _ = fs::remove_file(path);
    }
}

/// The marks of a file that has the permissions of a copy.
fn marks(path: &Path) -> Option<Marks> {
    let found = fs::symlink_metadata(path).ok()?;
    let locked = found.is_file() && found.permissions().mode() & 0o777 == ONLY_READ;
    locked.then(|| {
        [
            found.ino().cast_signed(),
            found.len().cast_signed(),
            found.mtime(),
            found.mtime_nsec(),
            found.ctime(),
            found.ctime_nsec(),
        ]
    })
}

/// What a copy's folder is called. A second one of the same has a number behind that. Some
/// disks give a name back with its accents apart, so it is put into the form that the core
/// keeps names in.
fn folder_name(sha: &str, name: &str) -> String {
    let name: String = name.nfc().collect();
    hex(&Sha256::digest(format!("{sha}/{name}"))[..16])
}

/// The hash in the name of a copy's folder. Nothing if it has any other name, such as one
/// that the owner has given it.
fn hash_in(folder: &str) -> Option<&str> {
    let (hash, number) = folder.split_once('-').unwrap_or((folder, "2"));
    let is_ours = number
        .parse::<u32>()
        .is_ok_and(|n| n >= 2 && n.to_string() == number);
    (is_ours && is_hash(hash)).then_some(hash)
}

/// Whether this is exactly what `make` calls a folder until the copy is whole.
fn is_unfinished(folder: &str) -> bool {
    folder.strip_prefix(UNFINISHED).is_some_and(is_hash)
}

fn is_hash(text: &str) -> bool {
    text.len() == 32 && text.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

/// The hash of what is in a file. Nothing if it doesn't go on until all of it is read, which
/// can take long.
fn hash_of(path: &Path, goes_on: &dyn Fn() -> bool) -> io::Result<Option<String>> {
    let (mut file, mut hash) = (File::open(path)?, Sha256::new());
    let mut piece = vec![0; PIECE];
    while goes_on() {
        match file.read(&mut piece)? {
            0 => return Ok(Some(hex(&hash.finalize()))),
            some => hash.update(&piece[..some]),
        }
    }
    Ok(None)
}

/// Takes away a folder that holds nothing, or only what the Mac itself put there. If there is
/// anything else in it, all of it stays.
fn take_away_if_empty(folder: &Path) {
    let Ok(entries) = fs::read_dir(folder) else {
        return;
    };
    let mut of_the_mac = Vec::new();
    for entry in entries {
        match entry {
            Ok(entry) if is_of_the_mac(&entry) => of_the_mac.push(entry.path()),
            _ => return,
        }
    }
    for file in of_the_mac {
        let _ = fs::remove_file(file);
    }
    // Fails if something has come meanwhile.
    let _ = fs::remove_dir(folder);
}

fn is_of_the_mac(entry: &DirEntry) -> bool {
    let is_file = entry.file_type().is_ok_and(|kind| kind.is_file());
    is_file && OF_THE_MAC.iter().any(|name| entry.file_name() == *name)
}

/// Whether this is a folder itself, and not a link to one.
fn is_folder(path: &Path) -> bool {
    fs::symlink_metadata(path).is_ok_and(|found| found.is_dir())
}

/// Whether nothing at all is there.
fn is_free(path: &Path) -> io::Result<bool> {
    match fs::symlink_metadata(path) {
        Ok(_) => Ok(false),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(true),
        Err(error) => Err(error),
    }
}

/// The files right in a folder, without links and without what is further down.
fn files_in(folder: &Path) -> impl Iterator<Item = PathBuf> {
    let entries = fs::read_dir(folder).into_iter().flatten().flatten();
    entries
        .filter(|entry| entry.file_type().is_ok_and(|kind| kind.is_file()))
        .map(|entry| entry.path())
}

/// How the name of the copy has to end so that the Mac opens it as what it is.
fn ending_to_open(name: &str, kept: &Path) -> Result<&'static str, Refusal> {
    let look = || {
        let file = File::open(kept)?;
        let marked = file.metadata()?.permissions().mode() & 0o111 != 0;
        let mut start = Vec::new();
        file.take(START as u64).read_to_end(&mut start)?;
        io::Result::Ok((marked, start))
    };
    let (marked, start) = look().map_err(|_| {
        Refusal::new(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Nonlinear can't read that file in its data folder. Check that you're allowed to \
             read what is in there, then try again.",
        )
    })?;
    let ending = if marked { None } else { opens_as(name, &start) };
    ending.ok_or_else(|| {
        Refusal::invalid(
            "Nonlinear opens only pictures, PDFs, plain text, sound and video, because other \
             files could run something on this Mac. This one isn't one of those, or its name \
             says something else than what is in it. Choose \"Show in Finder\" instead.",
        )
    })
}

/// The name of a copy that is opened. `before` is the file's own name without its ending.
fn opened_name(before: &str, ending: &str) -> String {
    format!("{}.{ending}", plain_name(before))
}

/// A name that means nothing special to the Mac. The core has seen to it that it is one line
/// and no path. A dot at the start would hide the file, and the Finder shows `:` as `/`.
pub(crate) fn plain_name(name: &str) -> String {
    let name = name.replace([':', '/', '\0'], "-");
    match name.strip_prefix('.') {
        Some(rest) => format!("_{rest}"),
        None => name,
    }
}

#[cfg(test)]
#[path = "copies_tests.rs"]
mod copies_tests;
