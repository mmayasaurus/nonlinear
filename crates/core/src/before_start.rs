//! What a start looks at before it opens the database, after a run that was cut off or
//! with a log that has something in it.

use std::cmp::Reverse;
use std::error::Error;
use std::fs::{self, File, Metadata, Permissions};
use std::io::{self, ErrorKind, Read, Write};
use std::os::unix::fs::{MetadataExt, PermissionsExt};
use std::path::{Path, PathBuf};
use std::thread;
use std::time::{Duration, SystemTime};

use nonlinear_wire::SERVER_FILE;
use rusqlite::{Connection, ErrorCode, OpenFlags};
use rustix::fs::{FlockOperation, fcntl_lock};
use rustix::io::Errno;
use tempfile::NamedTempFile;

use crate::backup_keep::take_away_copy;
use crate::backup_make::{DATABASE, is_sound};
use crate::disk::wait_for_the_disk;
use crate::error::{about_path, damaged, damaged_before_start, disk_words, is_damaged};
use crate::files::{make_folder, still_ours};
use crate::guarded;
use crate::home::{INDEX, JOURNAL, LOG};
use crate::made_here::{has_all_it_had, is_only_ours, is_untouched, note_what_it_holds};
use crate::store::{BUSY_TIMEOUT, fold_in_by_itself, known_version, rename_in, sync_folder};
use crate::table_files::TableFile;
use crate::to_tell::{Kept, ToTell, left_to_tell, note, together};
use crate::{CantUse, CoreError, Found, Home, Lacking, LastLog, Ms};

/// How long the beginning of SQLite's index is, and where in it the two numbers are
/// that are used here (sqlite.org: walformat.html, 2.1). That page also says 128 for the
/// second one, but in SQLite's own source it is 96.
const HEADER: usize = 136;
const IN_LOG: usize = 16;
const IN_DATABASE: usize = 96;

/// Where the copies are in the data folder, each in a folder of its own that is named by
/// its number. They aren't backups. A restore refuses one that has a log, because it would
/// leave out what is in there.
pub(crate) const COPIES: &str = "before-start";
/// The text beside the copies, which says for people how to use them, and its name. It names
/// steps and files, so whoever changes what a copy has or what a start does changes it too. A
/// test follows it.
pub(crate) const TEXT: &str = include_str!("before_start_read_me.txt");
pub(crate) const TEXT_NAME: &str = "READ ME.txt";
/// How many copies stay.
const STAY: usize = 20;
/// How often both files are copied at most until nobody has changed them meanwhile, and how
/// long is waited before each try but the first.
const TRIES: u32 = 5;
const PAUSE: Duration = Duration::from_millis(100);
/// How much of a file is read at once.
const PIECE: usize = 64 * 1024;
/// How the name of a copy, or of a file beside them, starts until it is whole. So many
/// letters and digits at random come after that, and then nothing more. Nobody chooses such
/// a name by chance.
const BEGUN: &str = ".nonlinear-unfinished-";
const RANDOM: usize = 32;

/// Where another program can come in between.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Step {
    Opened,
    Counted,
    LookedThrough,
    LogCopied,
    OldOneHasNoNumber,
    TextIsMissing,
}

/// Looks at what the run before this one left, before the store has anything open. If the
/// newest work may be missing, that is written down first of all, because nothing says so
/// any more after the look.
/// Refuses the start if going on could lose some of the newest work, or if the database is
/// damaged, and leaves the database and its log as they were. If it goes on with a log that has
/// something in it, there is a copy of both files first, because the start uses the log up.
/// If it goes on although the log is gone, there is one of the database: should that log
/// turn up, it fits only the database as it is now.
///
/// `steps` are the upgrades that there are here, and `now` is what the store's clock says.
pub(crate) fn look(home: &Home, steps: &[TableFile], now: Ms) -> Result<Found, CoreError> {
    clear_what_was_left(home);
    look_and(home, steps, now, &|_| ()).map_err(|error| {
        // SQLite can say so at any step, not only once it has looked through everything.
        if is_damaged(&error) {
            damaged_before_start(&home.dir)
        } else {
            error
        }
    })
}

/// `look`, which says how far it has come.
fn look_and(
    home: &Home,
    steps: &[TableFile],
    now: Ms,
    at: &dyn Fn(Step),
) -> Result<Found, CoreError> {
    let database = home.database()?;
    let left = Left::by_the_last_run(home)?;
    let earlier = left_to_tell(home, now);
    let nothing = Found {
        to_tell: earlier.clone(),
        ..Found::default()
    };
    if !left.has_a_database {
        return Ok(nothing);
    }
    let conn = match left.log {
        Some(1..) => Some(beside_others(&database)?),
        _ => None,
    };
    at(Step::Opened);
    let log = match &conn {
        Some(conn) => what_there_is_of_it(conn, &left),
        None if lacks_its_log(home, &database, &left, steps)? => Ok(LastLog::Gone),
        None => return Ok(nothing),
    };
    // Before anything else can refuse the start: SQLite has begun the index anew by now, so
    // the next one couldn't see it any more.
    let missing = log.as_ref().ok().copied();
    let missing = missing.filter(|log| log.is_missing_something() && left.was_cut_off);
    let missing = missing.map(|log| ToTell::just_found(log, now));
    let mut noted = Ok(());
    let mut written = earlier.clone();
    // If the log is gone, the next start finds the same, so one that is there already is
    // enough until there is a copy.
    if let Some(missing) = missing
        && (written.is_empty() || missing.log == LastLog::NotWhole)
    {
        written.push(missing);
        noted = note(home, &written);
    }
    at(Step::Counted);
    if let Some(conn) = conn {
        look_through(&conn, home, steps)?;
    }
    // What was in the way of counting is gone again then. That is no reason to refuse it.
    let log = log.unwrap_or(LastLog::NotCounted);
    // No connection is open any more, because closing a file drops all the locks that a
    // program has on it (sqlite.org: howtocorrupt.html, 2.2).
    at(Step::LookedThrough);
    // Without a copy, the start goes on all the same, and without the text too.
    let copy = keep(home, &earlier, at);
    let kept = copy.as_ref().map_or(Kept::No, |number| Kept::As(*number));
    let to_tell = together(earlier, missing, kept);
    if to_tell != written {
        noted = note(home, &to_tell);
    }
    let text = copy.as_ref().map_or(Ok(()), |_| explain(home, at));
    Ok(Found {
        cut_off: left.was_cut_off,
        log,
        copy: Some(match copy {
            Ok(number) => Ok(format!("{COPIES}/{number}")),
            Err(why) => Err(why.to_string()),
        }),
        no_text: text.err().map(|why| why.to_string()),
        to_tell,
        not_noted: noted.err().map(|why| why.to_string()),
        kept_chat_folders: Vec::new(),
    })
}

/// What there is of a log with something in it. Never a reason to refuse the start: after a
/// power cut the index can be wrong.
fn what_there_is_of_it(conn: &Connection, left: &Left) -> rusqlite::Result<LastLog> {
    let counted = left.counted.map_or(0, |counted| counted.in_log);
    Ok(match entries_in_the_log(conn)? {
        ..0 => LastLog::NotCounted,
        read if read < i64::from(counted) => LastLog::NotWhole,
        _ => LastLog::Whole,
    })
}

/// Whether the last run was cut off and its log is gone or empty, so that something may be
/// missing. Refuses the start if something is, if another program may still go by the old
/// log, or if the database isn't in order.
fn lacks_its_log(
    home: &Home,
    database: &Path,
    left: &Left,
    steps: &[TableFile],
) -> Result<bool, CoreError> {
    // First comes what the index says, because whoever opens the database may begin that
    // anew. The next start couldn't see any more then that something is missing.
    if left.lacks_some() {
        return Err(log_is_missing(home, left.log.is_some()));
    }
    // A database with a journal has no log yet. SQLite takes back what is in there, as
    // when a first start was cut off.
    let was_cut_off = left.was_cut_off && !left.has_a_journal;
    let must_be_alone = left.somebody_may_go_by_the_old_log();
    if !must_be_alone && !was_cut_off {
        return Ok(false);
    }
    let conn = match alone(database, left.log.is_some(), must_be_alone)? {
        Some(conn) => conn,
        None if must_be_alone => return Err(somebody_has_it_open(home)),
        None => beside_others(database)?,
    };
    if must_be_alone {
        // If the database was replaced, the other program has a lock on the old file,
        // but still shares the index (SQLite's unixLockSharedMemory). Check that lock
        // too, before SQLite changes a backup to use a log. `alone` never opens the index.
        let index = File::options().write(true).open(home.dir.join(INDEX));
        let trouble = |e| CoreError::Invalid(disk_words(&home.dir, &e));
        match index {
            Ok(file) => match fcntl_lock(file, FlockOperation::NonBlockingLockExclusive) {
                Ok(()) => {}
                Err(Errno::AGAIN | Errno::ACCESS) => return Err(somebody_has_it_open(home)),
                Err(error) => return Err(trouble(error.into())),
            },
            Err(error) if error.kind() == ErrorKind::NotFound => {}
            Err(error) => return Err(trouble(error)),
        }
    }
    if was_cut_off {
        look_through(&conn, home, steps)?;
    }
    Ok(was_cut_off)
}

/// Refuses a newer version's database, one of another shape, and one in which SQLite finds
/// anything that isn't in order. This reads all of it.
fn look_through(conn: &Connection, home: &Home, steps: &[TableFile]) -> Result<(), CoreError> {
    known_version(conn, home, steps)?;
    if is_sound(conn)? {
        Ok(())
    } else {
        Err(damaged())
    }
}

/// A connection for looking, which puts nothing from the log into the database.
fn beside_others(database: &Path) -> Result<Connection, CoreError> {
    let conn = open(database)?;
    conn.busy_timeout(BUSY_TIMEOUT)?;
    fold_in_by_itself(&conn, false)?;
    Ok(conn)
}

/// Not only to read: SQLite may have to begin its index anew, and take back what is in a
/// journal.
fn open(database: &Path) -> rusqlite::Result<Connection> {
    let flags = OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_NO_MUTEX;
    guarded::open(database, flags)
}

/// Keeps a copy of the database as it is now, and of the log if that has something in it.
/// Gives back its number, or why there can't be one, for a log. `untold` is what the owner
/// still has to hear of earlier starts.
///
/// Only for while this program has no connection to the database.
fn keep(home: &Home, untold: &[ToTell], at: &dyn Fn(Step)) -> Result<u64, Box<dyn Error>> {
    // Again, because it refuses links, and none of them is followed here either.
    home.database()?;
    let copies = home.dir.join(COPIES);
    make_folder(&home.dir, &copies)?;
    // Its name is only safe from a power cut once the folder it is in is synced.
    sync_folder(&home.dir)?;
    take_away_unfinished(&copies, true, &|| true);
    let (highest, mut numbers) = numbered(&copies, is_only_ours)?;
    if let Some(newest) = numbers.iter().max() {
        // A start that is refused later, as when its port is taken, leaves both files as
        // they were. If each try made another copy, they would use up the older ones.
        let copy = copies.join(newest.to_string());
        if no_run_since(home, &copy)
            && same_in(&home.dir, &copy, LOG)
            && same_in(&home.dir, &copy, DATABASE)
        {
            sync_folder(&copies)?;
            return Ok(*newest);
        }
    }

    let number = highest
        .checked_add(1)
        .ok_or_else(|| format!("There is no higher number left for it in \"{COPIES}\""))?;
    let partial = unfinished_folder(&copies)?;
    let made = copy_both(home, &partial, at).and_then(|names| {
        note_what_it_holds(&partial, number, &names)?;
        sync_folder(&partial)?;
        Ok(rename_in(
            &copies,
            &partial,
            &copies.join(number.to_string()),
        )?)
    });
    if made.is_err() {
        // It may be what fills the disk.
        let _ = take_away_copy(&partial, &|| true);
    }
    made?;
    numbers.push(number);
    numbers.sort_unstable_by_key(|number| Reverse(*number));
    // One that the owner still has to be told of isn't taken away before they could look at it.
    let named = |number: u64| untold.iter().any(|one| one.copy == Kept::As(number));
    for old in numbers.iter().skip(STAY).filter(|old| !named(**old)) {
        // Nothing to do about a failure but to leave it.
        let _ = take_away_old(&copies, *old, at);
    }
    Ok(number)
}

/// Takes away one of the older copies, if it is still as it was made. It gives up its number
/// first. Whatever a hard stop leaves of it is then cleared like a copy that was never
/// finished, and nobody finds half a copy under a number.
fn take_away_old(copies: &Path, number: u64, at: &dyn Fn(Step)) -> io::Result<()> {
    let old = copies.join(number.to_string());
    if !is_untouched(&old, number) {
        return Ok(());
    }
    // It takes the place of an empty folder.
    let going = unfinished_folder(copies)?;
    rename_in(copies, &old, &going)?;
    at(Step::OldOneHasNoNumber);
    let gone = take_away_copy(&going, &|| true);
    // As when somebody has locked a file in it. The number is only for a whole copy. What is
    // left of any other stays without one, and every start that makes a copy tries to clear it.
    if gone.is_err() && is_only_ours(&going, number) {
        rename_in(copies, &going, &old)?;
    }
    gone
}

/// A new folder beside the copies for the owner alone, under a name for what isn't finished.
pub(crate) fn unfinished_folder(copies: &Path) -> io::Result<PathBuf> {
    let begun = tempfile::Builder::new()
        .prefix(BEGUN)
        .rand_bytes(RANDOM)
        .permissions(Permissions::from_mode(0o700))
        .tempdir_in(copies)?;
    // Or it would go by itself, with whatever is in it.
    Ok(begun.keep())
}

/// Whether something beside the copies has the name of what isn't finished, to the letter.
/// Such a thing is never a copy, whatever is in it.
pub(crate) fn is_unfinished(name: &str) -> bool {
    let random = name.strip_prefix(BEGUN);
    random.is_some_and(|random| {
        random.len() == RANDOM && random.bytes().all(|b| b.is_ascii_alphanumeric())
    })
}

/// Clears what was left unfinished beside the copies, at every start, before anything else
/// looks there. A start that was cut off leaves such a thing, and so does a look at the files
/// of the backups: it copies a copy there to read it, and nothing waits for a backup when
/// Nonlinear quits. Without this, only a start after a hard stop would clear it.
///
/// Only for while this program has the data folder's lock and no backup runs yet.
fn clear_what_was_left(home: &Home) {
    let copies = home.dir.join(COPIES);
    // No link is followed.
    if fs::symlink_metadata(&copies).is_ok_and(|found| found.is_dir()) {
        take_away_unfinished(&copies, true, &|| true);
    }
}

/// Only in before-start can an unfinished folder have such a name. Elsewhere only
/// files go: the text beside a second backup, or a copy begun before an upgrade.
/// A folder with that name in the second backup folder may be a backup kept by hand.
pub(crate) fn take_away_unfinished(
    folder: &Path,
    also_copies: bool,
    keep_going: &dyn Fn() -> bool,
) -> bool {
    let mut removed = false;
    if !keep_going() {
        return removed;
    }
    for entry in fs::read_dir(folder).into_iter().flatten().flatten() {
        if !keep_going() {
            break;
        }
        if !entry.file_name().to_str().is_some_and(is_unfinished) {
            continue;
        }
        // Says what the entry itself is, so no link is followed. There is nothing to do
        // about a failure but to leave it.
        removed |= match entry.file_type() {
            Ok(kind) if also_copies && kind.is_dir() => {
                // A folder with anything else in it stays, even on success.
                take_away_copy(&entry.path(), keep_going).is_ok()
                    && matches!(entry.path().try_exists(), Ok(false))
            }
            Ok(kind) if kind.is_file() && keep_going() => fs::remove_file(entry.path()).is_ok(),
            _ => false,
        };
    }
    removed
}

/// Puts the text beside the copies, unless there is anything with that name: somebody may
/// have written into it.
fn explain(home: &Home, at: &dyn Fn(Step)) -> io::Result<()> {
    let copies = home.dir.join(COPIES);
    let text = copies.join(TEXT_NAME);
    match fs::symlink_metadata(&text) {
        Err(error) if error.kind() == ErrorKind::NotFound => {}
        there => return there.map(|_| ()),
    }
    at(Step::TextIsMissing);
    match unfinished(&copies, TEXT.as_bytes())?.persist_noclobber(&text) {
        Err(error) if error.error.kind() == ErrorKind::AlreadyExists => Ok(()),
        written => written.map(|_| ()).map_err(|error| error.error),
    }?;
    sync_folder(&copies)
}

/// Whether there is a copy in a data folder that somebody can go back to. What else they may
/// have put in it takes nothing from it.
pub(crate) fn has_a_copy(dir: &Path) -> bool {
    let copies = dir.join(COPIES);
    fs::symlink_metadata(&copies).is_ok_and(|found| found.is_dir())
        && numbered(&copies, has_all_it_had).is_ok_and(|(_, numbers)| !numbers.is_empty())
}

/// How many copies there are in a data folder, whoever has changed them since.
pub(crate) fn how_many(dir: &Path) -> usize {
    let copies = dir.join(COPIES);
    let has_a_database = |copy: &Path, _| copy.join(DATABASE).is_file();
    if !fs::symlink_metadata(&copies).is_ok_and(|found| found.is_dir()) {
        return 0;
    }
    numbered(&copies, has_a_database).map_or(0, |(_, numbers)| numbers.len())
}

/// Whether the text is there in a data folder, so that a notice or a refusal can point to it.
pub(crate) fn is_explained(dir: &Path) -> bool {
    beside_the_copies(dir, TEXT_NAME).is_some()
}

/// Where a file beside the copies in a data folder is, if it is there. No link is followed, and anything else
/// with its name isn't from here.
pub(crate) fn beside_the_copies(dir: &Path, name: &str) -> Option<PathBuf> {
    let is = |path: &Path, kind: fn(&Metadata) -> bool| {
        fs::symlink_metadata(path).is_ok_and(|found| kind(&found))
    };
    let copies = dir.join(COPIES);
    let file = copies.join(name);
    (is(&copies, Metadata::is_dir) && is(&file, Metadata::is_file)).then_some(file)
}

/// A file beside the copies for the owner alone, which has no name of its own until all of
/// it is safely on the disk. It goes by itself if it never gets one.
pub(crate) fn unfinished(copies: &Path, what: &[u8]) -> io::Result<NamedTempFile> {
    unfinished_while(copies, what, &|| true)
}

pub(crate) fn unfinished_while(
    copies: &Path,
    what: &[u8],
    keep_going: &dyn Fn() -> bool,
) -> io::Result<NamedTempFile> {
    let mut file = tempfile::Builder::new()
        .prefix(BEGUN)
        .rand_bytes(RANDOM)
        .permissions(Permissions::from_mode(0o600))
        .tempfile_in(copies)?;
    // A second disk can go to sleep even while making the empty file.
    let check = || {
        keep_going()
            .then_some(())
            .ok_or_else(|| io::Error::from(ErrorKind::Interrupted))
    };
    still_ours(&mut file, &check)?;
    let written = file.write_all(what);
    still_ours(&mut file, &check)?;
    written?;
    let waited = wait_for_the_disk(file.as_file());
    still_ours(&mut file, &check)?;
    waited?;
    Ok(file)
}

/// Copies both files as they were at one moment. The folder's lock keeps only Nonlinear out.
/// If another program saves in between and puts the log into the database, an older log and
/// a newer database would be together, and SQLite would find nothing wrong with that. So
/// both are copied again until neither has changed meanwhile, but not for ever. Gives back the
/// names of what there is.
fn copy_both(
    home: &Home,
    to: &Path,
    at: &dyn Fn(Step),
) -> Result<Vec<&'static str>, Box<dyn Error>> {
    for again in 0..TRIES {
        if again > 0 {
            thread::sleep(PAUSE);
        }
        let before = as_they_are(home)?;
        let names = copy_once(home, to, at)?;
        if as_they_are(home)? == before {
            for name in &names {
                wait_for_the_disk(&File::open(to.join(name))?)?;
            }
            return Ok(names);
        }
        for name in names {
            fs::remove_file(to.join(name))?;
        }
    }
    Err("Another program is just saving to the database".into())
}

/// Copies what there is of the two, and gives back the names. Nothing is safely on the disk
/// yet: that takes long, and another program could come in between.
fn copy_once(home: &Home, to: &Path, at: &dyn Fn(Step)) -> io::Result<Vec<&'static str>> {
    let mut names = Vec::new();
    match fs::copy(home.dir.join(LOG), to.join(LOG)) {
        // Then everything that was in it is in the database.
        Err(error) if error.kind() == ErrorKind::NotFound => {}
        // An empty one would only be in the way of a log that turns up later.
        Ok(0) => fs::remove_file(to.join(LOG))?,
        copied => {
            copied?;
            names.push(LOG);
        }
    }
    at(Step::LogCopied);
    fs::copy(home.dir.join(DATABASE), to.join(DATABASE))?;
    names.push(DATABASE);
    Ok(names)
}

/// What shows that a file is still the same, and that nobody has written to it: its number
/// on the disk, how long it is, and when it was last changed, to the nanosecond.
type AsItIs = Option<(u64, u64, i64, i64)>;

/// The log and the database as they are at the moment. Nothing for one that isn't there.
fn as_they_are(home: &Home) -> io::Result<[AsItIs; 2]> {
    let as_it_is = |name: &str| match fs::symlink_metadata(home.dir.join(name)) {
        Ok(found) => Ok(Some((
            found.ino(),
            found.len(),
            found.mtime(),
            found.mtime_nsec(),
        ))),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error),
    };
    Ok([as_it_is(LOG)?, as_it_is(DATABASE)?])
}

/// Whether no run has begun since a copy was made. What a run saved can all have been in a
/// log that was taken away then, so that both files are the same again. But people look for
/// the first copy from after that, by its date.
///
/// A run writes `server.json` anew when it begins, and a start that is refused leaves it as
/// it is. If it is gone, the last run stopped in order, and whatever that saved shows in one
/// of the two files.
fn no_run_since(home: &Home, copy: &Path) -> bool {
    let times = || {
        let about = fs::symlink_metadata(copy)?;
        let made = time_made(about.created(), || about.modified())?;
        let began = match fs::symlink_metadata(home.dir.join(SERVER_FILE)) {
            Err(error) if error.kind() == ErrorKind::NotFound => None,
            address => Some(address?.modified()?),
        };
        Ok::<_, io::Error>(is_newer(made, began, SystemTime::now()))
    };
    times().unwrap_or(false)
}

/// When a folder was made. Some Linux disks, such as tmpfs, keep no creation time; there
/// when it was last changed stands in, because nothing writes into a finished copy.
fn time_made(
    created: io::Result<SystemTime>,
    modified: impl FnOnce() -> io::Result<SystemTime>,
) -> io::Result<SystemTime> {
    match created {
        Err(error) if error.kind() == ErrorKind::Unsupported => modified(),
        other => other,
    }
}

/// Whether a copy was made after the last run began. Not if it is from a time that is still
/// to come: then a clock was wrong, and the times say nothing.
fn is_newer(made: SystemTime, began: Option<SystemTime>, now: SystemTime) -> bool {
    made <= now && began.is_none_or(|began| began < made)
}

/// Whether the file with this name is the same in both folders. If that can't be seen, it
/// isn't. One that isn't there is as good as an empty one: a start that goes on without a
/// log leaves an empty one if it is refused later.
fn same_in(one: &Path, other: &Path, name: &str) -> bool {
    is_the_same(&one.join(name), &other.join(name))
}

/// The same of any two files.
pub(crate) fn is_the_same(one: &Path, other: &Path) -> bool {
    let same = || {
        let long = length(one)?;
        Ok::<_, io::Error>(long == length(other)? && (long == 0 || begins_the_same(one, other)?))
    };
    same().unwrap_or(false)
}

/// How long a file is, and 0 if it isn't there. Anything but a file is an error.
fn length(path: &Path) -> io::Result<u64> {
    match fs::symlink_metadata(path) {
        Ok(found) if found.is_file() => Ok(found.len()),
        Ok(_) => Err(ErrorKind::InvalidInput.into()),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(0),
        Err(error) => Err(error),
    }
}

/// Whether the second of two files begins with all that is in the first.
fn begins_the_same(one: &Path, other: &Path) -> io::Result<bool> {
    let (mut one, mut other) = (File::open(one)?, File::open(other)?);
    let (mut here, mut there) = (vec![0; PIECE], vec![0; PIECE]);
    loop {
        let read = one.read(&mut here)?;
        if read == 0 {
            return Ok(true);
        }
        other.read_exact(&mut there[..read])?;
        if here[..read] != there[..read] {
            return Ok(false);
        }
    }
}

/// The highest number that anything there has for a name, and the numbers of all the copies
/// that count. A name counts if it is written as this writes it, so "07" isn't one. No number
/// is used again, whatever has it.
fn numbered(copies: &Path, counts: fn(&Path, u64) -> bool) -> io::Result<(u64, Vec<u64>)> {
    let (mut highest, mut numbers) = (0, Vec::new());
    for entry in fs::read_dir(copies)? {
        let entry = entry?;
        let name = entry.file_name();
        let number = name.to_str().and_then(|name| {
            let number: u64 = name.parse().ok()?;
            (number.to_string() == name).then_some(number)
        });
        let Some(number) = number else {
            continue;
        };
        highest = highest.max(number);
        // Says what the entry itself is, so a link isn't taken for a folder.
        if entry.file_type()?.is_dir() && counts(&entry.path(), number) {
            numbers.push(number);
        }
    }
    Ok((highest, numbers))
}

/// The files of a data folder as they are found.
struct Left {
    has_a_database: bool,
    log: Option<u64>,
    has_an_index: bool,
    counted: Option<Counted>,
    has_a_journal: bool,
    was_cut_off: bool,
}

impl Left {
    fn by_the_last_run(home: &Home) -> Result<Left, CoreError> {
        let holds = |name: &str| Ok::<_, CoreError>(home.size(name)?.is_some_and(|size| size > 0));
        Ok(Left {
            has_a_database: holds(DATABASE)?,
            // Before the index. Another program that closes the database takes the index
            // away first, and then the log. The other way round this could see an index
            // that still counts something, and then no log any more.
            log: home.size(LOG)?,
            has_an_index: home.size(INDEX)?.is_some(),
            counted: counted(&home.dir.join(INDEX))
                .map_err(|error| CoreError::Invalid(disk_words(&home.dir, &error)))?,
            has_a_journal: holds(JOURNAL)?,
            // The server takes it away when it stops, unless it is cut off.
            was_cut_off: home.size(SERVER_FILE)?.is_some(),
        })
    }

    /// Whether the log had something that isn't in the database.
    fn lacks_some(&self) -> bool {
        self.counted
            .is_some_and(|counted| counted.in_log > counted.in_database)
    }

    /// Whether another program may still go by a log that isn't there any more. If it was
    /// only emptied, the index counts nothing.
    fn somebody_may_go_by_the_old_log(&self) -> bool {
        let counts = self.counted.is_some_and(|counted| counted.in_log > 0);
        self.has_an_index && (self.log.is_none() || counts)
    }
}

/// Refuses the start if SQLite counts entries in a log that has nothing in it, asked on
/// the store's own connection before that saves anything. Whoever is first to open the
/// index begins it anew, so somebody else has it open then. Another program could have
/// opened it since `look` checked.
pub(crate) fn goes_by_its_own_log(conn: &Connection, home: &Home) -> Result<(), CoreError> {
    if entries_in_the_log(conn)? > 0 && home.size(LOG)?.is_none_or(|size| size == 0) {
        return Err(somebody_has_it_open(home));
    }
    Ok(())
}

/// Whether a database that looks damaged to the store's own connection is that. If somebody
/// else has the old one open, a sound one that was put in its place is read by the old index,
/// and if it has more pages than that counts, SQLite calls it damaged. It can't be asked for
/// its log then either. But the index still says so: whoever is alone has begun it anew, and
/// without a log it counts nothing.
///
/// Only for while this program has no connection to the database, as `counted` says.
pub(crate) fn why_damaged(home: &Home, error: CoreError) -> CoreError {
    if !is_damaged(&error) {
        return error;
    }
    let has_no_log = home
        .size(LOG)
        .is_ok_and(|size| size.is_none_or(|size| size == 0));
    let counts = counted(&home.dir.join(INDEX))
        .is_ok_and(|counted| counted.is_some_and(|counted| counted.in_log > 0));
    if has_no_log && counts {
        somebody_has_it_open(home)
    } else {
        error
    }
}

/// How many entries SQLite finds in the log, up to the last one that it can read. This only
/// asks, and changes nothing (sqlite.org: pragma.html, wal_checkpoint).
///
/// Below zero as long as the database has no log, and if SQLite can't say: another program
/// is just writing the index, or was stopped while it did.
fn entries_in_the_log(conn: &Connection) -> rusqlite::Result<i64> {
    conn.query_row("PRAGMA wal_checkpoint(NOOP)", [], |row| row.get(1))
}

fn log_is_missing(home: &Home, is_there: bool) -> CoreError {
    let (what, lacking) = if is_there {
        ("empty", Lacking::Empty)
    } else {
        ("gone", Lacking::Missing)
    };
    CantUse::NoLog(lacking).because(about_path(
        &format!(
            "The file nonlinear.db-wal in the folder below is {what}, and some of the newest work \
             was only in there. Starting now would lose that, so Nonlinear doesn't start, and \
             nothing was changed. Close every other program that has the database open, put \
             nonlinear.db-wal back, then start Nonlinear again. Only if the database was replaced \
             on purpose, or if that file is lost for good, move nonlinear.db-shm out of the \
             folder as well."
        ),
        &home.dir,
    ))
}

fn somebody_has_it_open(home: &Home) -> CoreError {
    CantUse::OpenElsewhere.because(about_path(
        "Another program still has the database in the folder below open, but its log \
         nonlinear.db-wal is gone. What is saved now could be lost, so Nonlinear doesn't \
         start. Close that program, then start Nonlinear again.",
        &home.dir,
    ))
}

/// A connection that has the database for itself, or nothing if another program has it
/// open. That one would go by what it knows about the old log, and so would this one.
/// SQLite would write a new log on from where the old one ended. Without its beginning
/// nobody can read it, so everything in it would be gone at the next start.
///
/// Whoever has a database with a log open holds a shared lock on it all the time. One
/// that wants it for itself needs the exclusive lock, and gets that before it opens
/// the log (sqlite.org: walformat.html, 2.3.1, and wal.html, 8). It never touches the
/// index. A log that wasn't there is gone again once it closes, and an empty one stays.
/// So whatever this comes to, the next start finds the same.
fn alone(database: &Path, has_a_log: bool, wait: bool) -> Result<Option<Connection>, CoreError> {
    let conn = open(database)?;
    // The other one may just be about to go.
    conn.busy_timeout(if wait { BUSY_TIMEOUT } else { Duration::ZERO })?;
    if has_a_log {
        fold_in_by_itself(&conn, false)?;
    }
    conn.pragma_update_and_check(None, "locking_mode", "EXCLUSIVE", |_| Ok(()))?;
    match conn.query_row("PRAGMA schema_version", [], |_| Ok(())) {
        Err(error) if error.sqlite_error_code() == Some(ErrorCode::DatabaseBusy) => Ok(None),
        looked => {
            looked?;
            Ok(Some(conn))
        }
    }
}

/// How many entries the log has, and how many of them are in the database itself.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Counted {
    in_log: u32,
    in_database: u32,
}

/// What SQLite's index of the log says, if it is there and long enough to say anything.
///
/// Only for while this program has no connection to the database: closing a file drops
/// all the locks that a program has on it (sqlite.org: howtocorrupt.html, 2.2).
fn counted(index: &Path) -> io::Result<Option<Counted>> {
    let mut header = [0; HEADER];
    let read = File::open(index).and_then(|mut index| index.read_exact(&mut header));
    match read {
        Ok(()) => {}
        Err(error) if matches!(error.kind(), ErrorKind::NotFound | ErrorKind::UnexpectedEof) => {
            return Ok(None);
        }
        Err(error) => return Err(error),
    }
    // As this computer writes numbers, unlike in the log.
    let number = |at: usize| {
        u32::from_ne_bytes([header[at], header[at + 1], header[at + 2], header[at + 3]])
    };
    Ok(Some(Counted {
        in_log: number(IN_LOG),
        in_database: number(IN_DATABASE),
    }))
}

#[cfg(test)]
#[path = "before_start_tests.rs"]
mod before_start_tests;
