//! What a backup lets go, it lets go with its files. A backup folder keeps what is in every
//! attached file once, for all its backups. When no copy of the database needs one of them any
//! more, it is set aside, into a folder beside the others. It goes for good a day later at the
//! earliest, if nobody has needed it since. If somebody has, it is back in its place.
//!
//! This is the only code that takes a file of the owner's away by itself, and what is gone
//! can't be got back. So whatever is unclear stays:
//!
//! - What is needed is asked of every copy of the database itself (`backup_needs.rs`). With
//!   one doubt about one of them, nothing moves in that round.
//! - Only a plain file moves whose name is the hash of what is in it, in the folder that such
//!   a file belongs in. It is read to its end right before. Anything else is left where it is.
//! - Each file is moved or removed by its own name. No folder is ever emptied, no link is
//!   followed, and no file is ever written over.
//! - It runs only while no backup is written in that folder, and stops when the data folder or
//!   the backup folder isn't the one that it was.

use std::collections::BTreeSet;
use std::fmt;
use std::fs::{self, File, Metadata};
use std::io::{self, ErrorKind, Read};
use std::os::unix::fs::{MetadataExt, OpenOptionsExt};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use rustix::fs::{CWD, OFlags, RenameFlags, renameat_with};
use rustix::io::Errno;
use sha2::{Digest, Sha256};

use crate::backup_needs::{Among, CopyOf, Doubt, Hash, InTheWay, Known, hash_named, identity};
use crate::files::{kept_at, make_folder};
use crate::store::sync_folder;
use crate::{Ms, Store};

/// The folder in a backup folder for what no backup needs any more. In it they are kept as
/// in the backup folder itself, under `files`.
pub(crate) const ASIDE: &str = "set-aside";

/// How long a file is set aside at least before it goes for good.
pub(crate) const ASIDE_FOR: Ms = 24 * 60 * 60_000;

/// How much of a file is read at once.
const PIECE: usize = 64 * 1024;

/// One of the two folders that backups are kept in.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum BackupFolder {
    /// In the data folder.
    First,
    /// The one that the owner chose, meant to be off this Mac.
    Second,
}

/// What one look at the files of a backup folder came to.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LetGo {
    pub folder: BackupFolder,
    /// How many were set aside, because no copy of the database needs them any more.
    pub set_aside: usize,
    /// How many are back in their place, because one needs them again.
    pub brought_back: usize,
    /// How many are gone for good.
    pub gone: usize,
    /// How many stay set aside: their day isn't over, or somebody needs them and their place is
    /// taken.
    pub waiting: usize,
    /// How many things were left where they are that nobody needs: what isn't a plain file with
    /// the name of what is in it, and what is on the disk only by its name.
    pub left_alone: usize,
    /// How many of those that were left alone are files that nobody needs and that are on
    /// the disk only by name, as in iCloud Drive. Nothing is fetched to look at them.
    pub only_by_name: usize,
    /// How many of them are files that nobody needs and that aren't what their names say.
    pub not_themselves: usize,
    /// How many couldn't be moved or removed. They are tried again.
    pub failed: usize,
    /// Why nothing more was done, if something stood in the way.
    pub nothing_because: Option<Doubt>,
    /// The same for the owner, with the name of the thing and what to do about it. The name
    /// can be the owner's own words, so this isn't for the log.
    pub for_the_owner: Option<String>,
    /// The look before this one stopped for the same reason, and nothing has moved since.
    pub again: bool,
    pub(crate) complete: bool,
}

impl LetGo {
    fn of(folder: BackupFolder) -> LetGo {
        LetGo {
            folder,
            set_aside: 0,
            brought_back: 0,
            gone: 0,
            waiting: 0,
            left_alone: 0,
            only_by_name: 0,
            not_themselves: 0,
            failed: 0,
            nothing_because: None,
            for_the_owner: None,
            again: false,
            complete: true,
        }
    }

    /// Counts a file that nobody needs and that stays where it is, by why it does.
    fn leave(&mut self, looked: &Looked) {
        match looked {
            Looked::OnlyByName => self.only_by_name += 1,
            Looked::NotItself => self.not_themselves += 1,
            _ => {}
        }
        self.left_alone += 1;
    }

    /// If nothing stood in the way of the look, but files that nobody needs stayed all the
    /// same, this says which and what to do about it, for the owner.
    fn say_what_stayed(&mut self) {
        if self.for_the_owner.is_some() {
            return;
        }
        let place = match self.folder {
            BackupFolder::First => "the backup folder",
            BackupFolder::Second => "the second backup folder",
        };
        let mut said = Vec::new();
        if let many @ 1.. = self.only_by_name {
            said.push(format!(
                "some that no backup needs any more are in {place} only by name ({many}), and \
                 what is in them is somewhere else, as in iCloud Drive. Let the Mac download the \
                 folders files and set-aside there, and they go."
            ));
        }
        if let many @ 1.. = self.failed {
            said.push(format!(
                "Nonlinear couldn't move or remove some that no backup needs any more in \
                 {place} ({many}). It tries again with the next backup. If this stays, look \
                 whether they are locked."
            ));
        }
        if let many @ 1.. = self.not_themselves {
            said.push(format!(
                "some in {place} that no backup needs any more aren't what their names say \
                 ({many}), so Nonlinear leaves them where they are, in the folders files and \
                 set-aside there. Take them out if you don't need them."
            ));
        }
        if !said.is_empty() {
            self.for_the_owner = Some(said.join(" "));
        }
    }

    fn stopped_by(&mut self, why: InTheWay) {
        self.for_the_owner = Some(why.for_the_owner(self.folder));
        self.nothing_because = Some(why.doubt);
    }

    /// Whether there is anything to say about it in the log. The same reason isn't said
    /// again each hour: the list of the trash has it for as long as it lasts.
    pub fn says_something(&self) -> bool {
        self.moved() > 0 || (self.nothing_because.is_some() && !self.again)
    }

    fn moved(&self) -> usize {
        self.set_aside + self.brought_back + self.gone + self.failed
    }

    /// Notes whether this says the same as the look before it.
    pub(crate) fn after(&mut self, before: Option<&LetGo>) {
        let same = before.is_some_and(|before| before.nothing_because == self.nothing_because);
        self.again = same && self.nothing_because.is_some() && self.moved() == 0;
    }
}

/// One line for the server's log. It names no folder and no file.
impl fmt::Display for LetGo {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self.folder {
            BackupFolder::First => "files of the backups on this Mac: ",
            BackupFolder::Second => "files of the backups in the second folder: ",
        })?;
        let moved = self.set_aside + self.brought_back + self.gone;
        if let (Some(why), 0) = (&self.nothing_because, moved) {
            return write!(
                f,
                "nothing was let go, because {why}. The list of the trash says what to do"
            );
        }
        write!(
            f,
            "{} set aside, {} back in their place, {} gone for good, {} waiting for their day, \
             {} left alone",
            self.set_aside, self.brought_back, self.gone, self.waiting, self.left_alone
        )?;
        if self.failed > 0 {
            write!(f, ", {} couldn't be moved", self.failed)?;
        }
        if let Some(why) = &self.nothing_because {
            write!(f, ". It stopped there, because {why}")?;
        }
        Ok(())
    }
}

/// Where a look at the files has got to. Tests come in between there.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LetGoStep {
    /// It is known what is needed, and nothing has moved yet.
    Known,
    /// Right before one file is looked at to be moved or removed.
    Moving,
    /// A file was found, and is about to be opened.
    Opening,
    /// A file was read to its end and is what its name says. Next it is moved or removed, if
    /// it is still the same file.
    Read,
    #[cfg(test)]
    Copying,
    /// A copy of the database was read. Next it is looked whether it is still the same file.
    CopyRead,
}

/// When to stop looking at files, and what a test can change along the way.
pub struct Meddle<'a> {
    /// A stop leaves the rest for the next backup.
    pub keep_going: &'a dyn Fn() -> bool,
    /// Says of a path that it is on the disk only by its name. Nobody can make such a file for
    /// a test.
    pub only_by_name: &'a dyn Fn(&Path) -> bool,
    /// Is told before each step, and in which folder that is.
    pub before: &'a dyn Fn(BackupFolder, LetGoStep),
    /// As on a disk that can't move a file in a way that never writes over another, such as
    /// one with exFAT. Nobody has such a disk in a test that runs by itself.
    pub as_on_another_disk: bool,
}

impl Meddle<'_> {
    /// Nothing is changed.
    pub const NOT: Meddle<'static> = Meddle {
        keep_going: &|| true,
        only_by_name: &|_| false,
        before: &|_, _| (),
        as_on_another_disk: false,
    };

    /// Whether a file or a folder is on the disk only by its name, so that reading it would
    /// fetch it from somewhere, or fail.
    pub(crate) fn is_only_by_name(&self, path: &Path, found: &Metadata) -> bool {
        has_no_content_here(found) || (self.only_by_name)(path)
    }
}

/// The Mac marks such a file (chflags(2): "SF_DATALESS, the file is a dataless placeholder.
/// The system will attempt to materialize it when accessed").
#[cfg(target_os = "macos")]
fn has_no_content_here(found: &Metadata) -> bool {
    use std::os::macos::fs::MetadataExt as _;
    const DATALESS: u32 = 0x4000_0000;
    found.st_flags() & DATALESS != 0
}

#[cfg(not(target_os = "macos"))]
fn has_no_content_here(_: &Metadata) -> bool {
    false
}

/// One file in a backup folder, or in what is set aside there, that is named as a hash in the
/// folder for such a hash.
struct Named {
    hash: Hash,
    name: String,
}

/// What there is under `files` in a place: the files that are named as they have to be, and
/// how many other things.
struct Listed {
    named: Vec<Named>,
    others: usize,
    /// A folder that could have held files couldn't be checked.
    skipped_part: bool,
}

/// Lists the files in a place, which is a backup folder or what is set aside in one. Nothing
/// is read. A folder that isn't there has nothing in it.
fn listed(place: &Path, meddle: &Meddle, recover: bool) -> Result<Listed, InTheWay> {
    let mut all = Listed {
        named: Vec::new(),
        others: 0,
        skipped_part: false,
    };
    let files = place.join("files");
    for folder in [place, &files] {
        if !(meddle.keep_going)() {
            return Ok(all);
        }
        match fs::symlink_metadata(folder) {
            Ok(found) if found.is_dir() && !meddle.is_only_by_name(folder, &found) => {}
            Err(error) if error.kind() == ErrorKind::NotFound => return Ok(all),
            Ok(found) => {
                let name = folder.file_name().unwrap_or_default();
                let why = if found.is_dir() {
                    Doubt::OnlyByName(CopyOf::Backup)
                } else {
                    Doubt::NotABackup
                };
                return Err(InTheWay::named(why, name, Among::Backups));
            }
            Err(_) => return Err(Doubt::CantLook.into()),
        }
    }
    if !(meddle.keep_going)() {
        return Ok(all);
    }
    for part in fs::read_dir(&files).map_err(|_| Doubt::CantLook)? {
        if !(meddle.keep_going)() {
            return Ok(all);
        }
        if let Err(why) = all.list_part(part, meddle) {
            // Cleanup needs a full count. Recovery can still use every readable part.
            if !recover {
                return Err(why.into());
            }
            all.skipped_part = true;
        }
    }
    Ok(all)
}

impl Listed {
    fn list_part(&mut self, part: io::Result<fs::DirEntry>, meddle: &Meddle) -> Result<(), Doubt> {
        let part = part.map_err(|_| Doubt::CantLook)?;
        let begins = part.file_name();
        let begins = begins.to_string_lossy();
        // Where copies are written until they are whole. And what the Mac put beside a folder.
        if begins == "tmp" || is_the_macs_own(&part) {
            return Ok(());
        }
        let is_part = begins.len() == 2 && begins.bytes().all(is_of_a_hash);
        let found = part.metadata().map_err(|_| Doubt::CantLook)?;
        if !is_part || !found.is_dir() || meddle.is_only_by_name(&part.path(), &found) {
            self.others += 1;
            self.skipped_part |= is_part;
            return Ok(());
        }
        if !(meddle.keep_going)() {
            return Ok(());
        }
        for entry in fs::read_dir(part.path()).map_err(|_| Doubt::CantLook)? {
            if !(meddle.keep_going)() {
                return Ok(());
            }
            let entry = entry.map_err(|_| Doubt::CantLook)?;
            if is_the_macs_own(&entry) {
                continue;
            }
            let name = entry.file_name();
            let name = name.to_string_lossy();
            let hash = hash_named(&name).filter(|_| name.starts_with(&*begins));
            // Says what the entry itself is, so a link isn't taken for a file.
            let is_file = entry.file_type().is_ok_and(|kind| kind.is_file());
            match hash {
                Some(hash) if is_file => self.named.push(Named {
                    hash,
                    name: name.into_owned(),
                }),
                _ => self.others += 1,
            }
        }
        Ok(())
    }
}

/// What can fill a gap when the backups come along, and whether any part was missed.
pub(crate) fn set_aside_in(aside: &Path) -> (BTreeSet<String>, bool) {
    let Ok(files) = listed(aside, &Meddle::NOT, true) else {
        return (BTreeSet::new(), true);
    };
    let names = files.named.into_iter().map(|file| file.name).collect();
    (names, files.skipped_part)
}

/// Whether this is a plain file that the Mac itself put beside another file or folder.
fn is_the_macs_own(entry: &fs::DirEntry) -> bool {
    let named = entry.file_name().to_string_lossy().starts_with(OF_THE_MAC);
    named && entry.file_type().is_ok_and(|kind| kind.is_file())
}

/// Whether this can stand in a hash as it is written here.
fn is_of_a_hash(c: u8) -> bool {
    c.is_ascii_digit() || (b'a'..=b'f').contains(&c)
}

/// What tells a file from another with the same name.
fn number(found: &Metadata) -> (u64, u64) {
    (found.dev(), found.ino())
}

/// When a file was last changed, as the store's clock counts.
fn changed(found: &Metadata) -> Ms {
    found.mtime().saturating_mul(1000) + found.mtime_nsec() / 1_000_000
}

/// A plain file in a place that was read to its end just now, and is what its name says.
struct Whole {
    path: PathBuf,
    found: Metadata,
}

/// What became of looking at one file.
enum Looked {
    Whole(Whole),
    /// It was read to its end, and isn't what its name says.
    NotItself,
    /// It is there only by name. Nothing of it was read.
    OnlyByName,
    /// It isn't a plain file, or there is none. Nothing was read.
    NotRead,
    /// It couldn't be read.
    Failed,
}

/// Looks whether the file with this name in a place is a plain file that holds what its name
/// says. No link is followed, in its place or on the way to it.
fn look_at(
    place: &Path,
    named: &Named,
    who: BackupFolder,
    known: &Known,
    meddle: &Meddle,
) -> Looked {
    if !(meddle.keep_going)() {
        return Looked::NotRead;
    }
    let Some(path) = kept_at(place, &named.name) else {
        return Looked::NotRead;
    };
    let Ok(found) = fs::symlink_metadata(&path) else {
        return Looked::Failed;
    };
    if !found.is_file() {
        return Looked::NotRead;
    }
    if meddle.is_only_by_name(&path, &found) {
        return Looked::OnlyByName;
    }
    // Read before, and still the same file.
    if known.was_left_alone(&path) {
        return Looked::NotItself;
    }
    (meddle.before)(who, LetGoStep::Opening);
    if !(meddle.keep_going)() {
        return Looked::NotRead;
    }
    // Refuses a link that was put there since.
    let nofollow = i32::try_from(OFlags::NOFOLLOW.bits()).unwrap_or(0);
    let opened = File::options()
        .read(true)
        .custom_flags(nofollow)
        .open(&path);
    let Ok(mut file) = opened else {
        return Looked::Failed;
    };
    // The one that was just looked at, and not another that has its name by now.
    if !file
        .metadata()
        .is_ok_and(|open| number(&open) == number(&found))
    {
        return Looked::Failed;
    }
    match hash_of(&mut file, meddle.keep_going) {
        Ok(None) => Looked::NotRead,
        Ok(Some(hash)) if hash == named.hash => {
            (meddle.before)(who, LetGoStep::Read);
            Looked::Whole(Whole { path, found })
        }
        Ok(_) => {
            known.leave_alone(&path, &found);
            Looked::NotItself
        }
        Err(_) => Looked::Failed,
    }
}

fn hash_of(file: &mut File, keep_going: &dyn Fn() -> bool) -> io::Result<Option<Hash>> {
    let mut piece = vec![0; PIECE];
    let mut hash = Sha256::new();
    loop {
        if !keep_going() {
            return Ok(None);
        }
        match file.read(&mut piece) {
            Ok(0) => break,
            Ok(read) => hash.update(&piece[..read]),
            Err(error) if error.kind() == ErrorKind::Interrupted => {}
            Err(error) => return Err(error),
        }
    }
    Ok(Some(hash.finalize().into()))
}

/// Whether what is at a path is still the file that was looked at, unchanged since.
fn is_still(whole: &Whole) -> bool {
    fs::symlink_metadata(&whole.path).is_ok_and(|now| {
        // Also when something was last done to it, which no program can set back.
        now.is_file() && identity(&now) == identity(&whole.found)
    })
}

/// Notes on a file that it is set aside from now on, or needed until now. Its day counts
/// from there.
fn begin_its_day(path: &Path, now: Ms, keep_going: &dyn Fn() -> bool) -> io::Result<()> {
    let now = u64::try_from(now).map_err(|_| ErrorKind::InvalidInput)?;
    let nofollow = i32::try_from(OFlags::NOFOLLOW.bits()).unwrap_or(0);
    let file = File::options()
        .write(true)
        .custom_flags(nofollow)
        .open(path)?;
    if !keep_going() {
        return Err(ErrorKind::Interrupted.into());
    }
    file.set_modified(SystemTime::UNIX_EPOCH + Duration::from_millis(now))?;
    // Before the file is moved. A power cut could otherwise leave it set aside with the
    // time that it had before, which can be long ago, and then its day would be over at once.
    file.sync_all()
}

/// What became of moving one file.
enum Moved {
    Done,
    /// Something has that name there already. It is never written over.
    Taken,
    Failed,
}

/// Gives a file another place, unless something is there already.
///
/// The Mac can do both in one step, and then nothing can come between. A disk with exFAT,
/// which is what most outside disks come with, says that it can't. There this looks first,
/// and moves if nothing has that name. Only for while this program has the folder's lock: no
/// other backup of it comes between then. The name is the hash of a content that was read to
/// its end just before, so all that could be written over in that moment is what another
/// program puts under that very name.
fn move_to(from: &Path, to: &Path, meddle: &Meddle, keep_going: &dyn Fn() -> bool) -> Moved {
    let moved = if meddle.as_on_another_disk {
        Err(Errno::NOTSUP)
    } else {
        renameat_with(CWD, from, CWD, to, RenameFlags::NOREPLACE)
    };
    match moved {
        Ok(()) => Moved::Done,
        Err(Errno::EXIST) => Moved::Taken,
        Err(Errno::NOTSUP | Errno::NOSYS | Errno::INVAL) => look_then_move(from, to, keep_going),
        Err(_) => Moved::Failed,
    }
}

fn look_then_move(from: &Path, to: &Path, keep_going: &dyn Fn() -> bool) -> Moved {
    match fs::symlink_metadata(to) {
        // Whatever it is, a link that leads nowhere too.
        Ok(_) => Moved::Taken,
        Err(error) if error.kind() == ErrorKind::NotFound && keep_going() => {
            match fs::rename(from, to) {
                Ok(()) => Moved::Done,
                Err(_) => Moved::Failed,
            }
        }
        Err(_) => Moved::Failed,
    }
}

/// How the name of a file begins that the Mac itself puts beside another, on a disk that
/// can't keep everything in the file that it belongs to.
const OF_THE_MAC: &str = "._";

/// Takes away what the Mac put beside a file that has just left its place: a plain file
/// with that file's name after `._`. It is nobody's work, and the Mac makes it anew where
/// the file is now. Nothing to do about a failure but to leave it.
pub(crate) fn take_the_macs_own(left: &Path, keep_going: &dyn Fn() -> bool) {
    let Some(name) = left.file_name() else {
        return;
    };
    let own = left.with_file_name(format!("{OF_THE_MAC}{}", name.to_string_lossy()));
    if fs::symlink_metadata(&own).is_ok_and(|found| found.is_file()) && keep_going() {
        let _ = fs::remove_file(own);
    }
}

/// Where the file with a name belongs in a place.
fn belongs(place: &Path, name: &str) -> (PathBuf, PathBuf) {
    let folder = place.join("files").join(&name[..2]);
    let path = folder.join(name);
    (folder, path)
}

/// Makes the folder in a place that the file with this name belongs in. Each of them is a
/// real folder then, and no link.
fn make_room(top: &Path, place: &Path, name: &str, keep_going: &dyn Fn() -> bool) -> bool {
    let (folder, _) = belongs(place, name);
    let files = place.join("files");
    let mut all = vec![files.as_path(), folder.as_path()];
    if place != top {
        all.insert(0, place);
    }
    all.into_iter()
        .all(|folder| keep_going() && make_folder(top, folder).is_ok())
}

/// One look at the files of a backup folder.
struct Round<'a> {
    top: &'a Path,
    aside: PathBuf,
    now: Ms,
    needed: BTreeSet<Hash>,
    known: &'a Known,
    meddle: &'a Meddle<'a>,
    /// Whether the folders are still the ones that this began with.
    in_place: &'a dyn Fn() -> bool,
    /// The folders in which a name changed.
    touched: BTreeSet<PathBuf>,
    out: LetGo,
}

impl Round<'_> {
    /// Asked before each file. Somebody may have just put another folder in the place of one
    /// of them, and what is in that one isn't of this database.
    fn before_each(&self) -> Result<(), Doubt> {
        (self.meddle.before)(self.out.folder, LetGoStep::Moving);
        if (self.in_place)() {
            Ok(())
        } else {
            Err(Doubt::Moved)
        }
    }

    fn failed(&mut self) {
        // A different folder says nothing about whether the file was locked.
        if (self.in_place)() {
            self.out.failed += 1;
        } else {
            self.out.stopped_by(Doubt::Moved.into());
        }
    }

    fn touch(&mut self, paths: [&Path; 2]) {
        let folders = paths.into_iter().filter_map(Path::parent);
        self.touched.extend(folders.map(Path::to_owned));
    }

    /// What is set aside: back if somebody needs it, gone if its day is over, and else it
    /// waits.
    fn look_at_what_is_aside(&mut self, there: &[Named]) -> Result<(), Doubt> {
        for named in there {
            if !(self.meddle.keep_going)() {
                break;
            }
            self.before_each()?;
            if self.needed.contains(&named.hash) {
                self.bring_back(named);
            } else {
                self.let_go(named);
            }
        }
        Ok(())
    }

    /// Puts a file back in its place that somebody needs again. It is read first: only what
    /// is still what its name says comes back.
    fn bring_back(&mut self, named: &Named) {
        let whole = match look_at(&self.aside, named, self.out.folder, self.known, self.meddle) {
            Looked::Whole(whole) => whole,
            other @ (Looked::NotItself | Looked::OnlyByName | Looked::NotRead) => {
                return self.out.leave(&other);
            }
            Looked::Failed => return self.failed(),
        };
        let (_, to) = belongs(self.top, &named.name);
        if !make_room(self.top, self.top, &named.name, self.in_place)
            || !is_still(&whole)
            || !(self.in_place)()
        {
            return self.failed();
        }
        match move_to(&whole.path, &to, self.meddle, self.in_place) {
            Moved::Done => {
                take_the_macs_own(&whole.path, self.in_place);
                self.touch([&whole.path, &to]);
                self.out.brought_back += 1;
            }
            // It stays set aside for as long as somebody needs it, and for a day after.
            Moved::Taken => {
                let _ = begin_its_day(&whole.path, self.now, self.in_place);
                self.out.waiting += 1;
            }
            Moved::Failed => self.failed(),
        }
    }

    /// Takes a file away for good that nobody needs, if it has been set aside for a day. This
    /// is the one place where something goes that can't be got back.
    fn let_go(&mut self, named: &Named) {
        // A time that is still to come is from a clock that was wrong.
        let now = self.now;
        let is_over = |found: &Metadata| {
            let since = changed(found);
            since <= now && now - since >= ASIDE_FOR
        };
        // Before it is read, which takes long, and would be done every hour of its day.
        let (_, path) = belongs(&self.aside, &named.name);
        if fs::symlink_metadata(path).is_ok_and(|found| found.is_file() && !is_over(&found)) {
            return self.out.waiting += 1;
        }
        let whole = match look_at(&self.aside, named, self.out.folder, self.known, self.meddle) {
            Looked::Whole(whole) => whole,
            other @ (Looked::NotItself | Looked::OnlyByName | Looked::NotRead) => {
                return self.out.leave(&other);
            }
            Looked::Failed => return self.failed(),
        };
        if !is_over(&whole.found) {
            return self.out.waiting += 1;
        }
        if !is_still(&whole) || !(self.in_place)() {
            return self.failed();
        }
        match fs::remove_file(&whole.path) {
            Ok(()) => {
                take_the_macs_own(&whole.path, self.in_place);
                self.touch([&whole.path, &whole.path]);
                self.out.gone += 1;
            }
            Err(_) => self.failed(),
        }
    }

    /// What is kept and that nobody needs is set aside.
    fn set_aside_what_nobody_needs(&mut self, here: &[Named]) -> Result<(), Doubt> {
        for named in here {
            if !(self.meddle.keep_going)() {
                break;
            }
            if self.needed.contains(&named.hash) {
                continue;
            }
            self.before_each()?;
            let whole = match look_at(self.top, named, self.out.folder, self.known, self.meddle) {
                Looked::Whole(whole) => whole,
                other @ (Looked::NotItself | Looked::OnlyByName | Looked::NotRead) => {
                    self.out.leave(&other);
                    continue;
                }
                Looked::Failed => {
                    self.failed();
                    continue;
                }
            };
            let (_, to) = belongs(&self.aside, &named.name);
            let ready = make_room(self.top, &self.aside, &named.name, self.in_place)
                && is_still(&whole)
                && begin_its_day(&whole.path, self.now, self.in_place).is_ok()
                && (self.in_place)();
            if !ready {
                self.failed();
                continue;
            }
            match move_to(&whole.path, &to, self.meddle, self.in_place) {
                Moved::Done => {
                    take_the_macs_own(&whole.path, self.in_place);
                    self.touch([&whole.path, &to]);
                    self.out.set_aside += 1;
                }
                // The one that is set aside goes first. Then this one has room there.
                Moved::Taken => self.out.waiting += 1,
                Moved::Failed => self.failed(),
            }
        }
        Ok(())
    }

    /// Waits until the names are on the disk, or a power cut could bring one back.
    fn finish(mut self) -> LetGo {
        for folder in &self.touched {
            if !(self.in_place)() {
                self.out.stopped_by(Doubt::Moved.into());
                return self.out;
            }
            if sync_folder(folder).is_err() {
                if !(self.in_place)() {
                    self.out.stopped_by(Doubt::Moved.into());
                    return self.out;
                }
                self.out.failed += 1;
            }
        }
        if !(self.in_place)() {
            self.out.stopped_by(Doubt::Moved.into());
        }
        self.out.say_what_stayed();
        self.out
    }
}

impl Store {
    /// Reads what the copies of the database need of a backup folder, so that it is known
    /// when it is asked for. This changes nothing and decides nothing: whoever lets a file go
    /// asks again, and each copy that is another one by then is read again.
    pub(crate) fn read_ahead(
        &self,
        folder: BackupFolder,
        top: &Path,
        known: &Known,
        meddle: &Meddle,
    ) {
        let more = || self.may_go_on() && (meddle.keep_going)();
        let listing = Meddle {
            keep_going: &more,
            ..*meddle
        };
        let has_files = |place: &Path| {
            listed(place, &listing, false).is_ok_and(|there| !there.named.is_empty())
        };
        // Without a file there is nothing to ask the copies for.
        if (has_files(top) || has_files(&top.join(ASIDE))) && more() {
            let _ = self.needed_in(folder, top, known, meddle);
        }
    }

    /// Looks at the files of one backup folder: sets aside what no copy of the database needs
    /// any more, brings back what one needs again, and takes away for good what has been set
    /// aside for a day. Only for while no backup is written in that folder.
    pub(crate) fn let_go_in(
        &self,
        folder: BackupFolder,
        top: &Path,
        known: &Known,
        meddle: &Meddle,
    ) -> Option<LetGo> {
        let more = || self.may_go_on() && (meddle.keep_going)();
        if !more() || self.is_going_back() {
            return None;
        }
        let mut out = LetGo::of(folder);
        // A folder that isn't there, as on a disk that isn't connected, is left alone and
        // tried again after the next backup.
        let Some(this) = fs::symlink_metadata(top).ok().filter(Metadata::is_dir) else {
            return more().then_some(out);
        };
        if !more() {
            return None;
        }
        let in_place = || {
            if !self.may_go_on() {
                return false;
            }
            let still = fs::symlink_metadata(top);
            self.may_go_on() && still.is_ok_and(|now| now.is_dir() && number(&now) == number(&this))
        };
        if !in_place() {
            out.stopped_by(Doubt::Moved.into());
            return more().then_some(out);
        }
        // A disk can disappear during a read. That says nothing about the backup
        // we were reading, and an empty replacement says nothing about its files.
        let finished = |why: Option<InTheWay>| {
            if !more() {
                return None;
            }
            let mut out = LetGo::of(folder);
            if !in_place() {
                out.stopped_by(Doubt::Moved.into());
            } else if let Some(why) = why {
                out.stopped_by(why);
            }
            more().then_some(out)
        };
        if meddle.is_only_by_name(top, &this) {
            return finished(Some(Doubt::OnlyByName(CopyOf::Backup).into()));
        }
        let aside = top.join(ASIDE);
        let listing = Meddle {
            keep_going: &more,
            ..*meddle
        };
        let all = listed(top, &listing, false)
            .and_then(|here| Ok((here, listed(&aside, &listing, false)?)));
        let (here, there) = match all {
            Ok(all) => all,
            Err(why) => return finished(Some(why)),
        };
        // Without a file there is nothing to ask the copies for, and that takes long.
        if here.named.is_empty() && there.named.is_empty() {
            return finished(None);
        }
        if !more() {
            return None;
        }
        let needed = match self.needed_in(folder, top, known, meddle) {
            Ok(needed) => needed?,
            Err(why) => return finished(Some(why)),
        };
        (meddle.before)(folder, LetGoStep::Known);
        out.left_alone = here.others + there.others;
        let mut round = Round {
            top,
            aside,
            now: self.now(),
            needed,
            known,
            meddle: &listing,
            in_place: &in_place,
            touched: BTreeSet::new(),
            out,
        };
        let done = round
            .look_at_what_is_aside(&there.named)
            .and_then(|()| round.set_aside_what_nobody_needs(&here.named));
        if let Err(doubt) = done {
            round.out.stopped_by(doubt.into());
        }
        let mut out = round.finish();
        // Log what moved before the pause, but keep the last warning in the trash.
        out.complete = more();
        (out.complete || out.moved() > 0).then_some(out)
    }
}

/// Brings one file back from what is set aside in a backup folder, for a backup that needs it
/// and can't get it anywhere else. Only if it is whole, and never over another. Only for while
/// no other backup is written in that folder.
pub(crate) fn take_back(
    top: &Path,
    sha: &str,
    known: &Known,
    keep_going: &dyn Fn() -> bool,
) -> bool {
    let Some(hash) = hash_named(sha) else {
        return false;
    };
    let named = Named {
        hash,
        name: sha.to_owned(),
    };
    let aside = top.join(ASIDE);
    if !keep_going() || !crate::backup_opened::is_real_folder(&aside) {
        return false;
    }
    let meddle = Meddle {
        keep_going,
        ..Meddle::NOT
    };
    let Looked::Whole(whole) = look_at(&aside, &named, BackupFolder::First, known, &meddle) else {
        return false;
    };
    let (folder, to) = belongs(top, sha);
    if !make_room(top, top, sha, keep_going) || !is_still(&whole) || !keep_going() {
        return false;
    }
    let moved = matches!(
        move_to(&whole.path, &to, &Meddle::NOT, keep_going),
        Moved::Done
    );
    if moved && keep_going() {
        take_the_macs_own(&whole.path, keep_going);
        let _ = sync_folder(&folder);
        let _ = whole.path.parent().map(sync_folder);
    }
    moved
}

#[cfg(test)]
#[path = "backup_let_go_tests.rs"]
mod backup_let_go_tests;
