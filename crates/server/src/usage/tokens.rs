//! Reads the session files of the AI programs on this Mac, and counts what their models read and
//! wrote. Counting only returns numbers and the names of models and runs. It never returns
//! a path or conversation text, even in an error. Only a separate request from the window
//! for an open helper reads its words. Neither changes a file.
//!
//! Each time only what is new is read. How far that went is saved together with what was
//! counted, so it doesn't matter when it is cut off.

use std::borrow::Cow;
use std::collections::{HashMap, HashSet};
use std::ffi::OsStr;
use std::fs::{self, DirEntry, File, Metadata};
use std::io::{self, BufRead, BufReader, Read, Seek, SeekFrom};
use std::os::unix::fs::{FileExt, MetadataExt};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use jiff::tz::TimeZone;
use nonlinear_core::{
    Account, AiProgram, Answer, CoreError, FilePart, Mark, Ms, Store, TokenFolder,
};
use sha2::{Digest, Sha256};

use crate::programs::{Places, is_same};

use super::claude::Claude;
use super::codex::Codex;
use super::{Lines, Said, number_of};

/// How much is read before it is saved. Everybody else can save something in between.
const ANSWERS: usize = 1000;
const FILES: usize = 200;
const BYTES: u64 = 64 << 20;

/// The longest line that is looked at. One with an answer is far below that, and what somebody
/// pasted into a conversation can be anything.
pub(crate) const LINE: u64 = 64 << 20;

/// After so much of a longer one it is asked again whether to stop.
const ASK: u64 = 8 << 20;

/// How much is taken from the disk at once.
const AT_ONCE: usize = 1 << 20;

/// So much of a file before the place where it was read to shows that it is still the same.
const TAIL: u64 = 1024;

/// No answer is older than this: 2020 by UTC. An older one, or one from further ahead than a
/// day, comes from a clock that was wrong.
const FIRST: Ms = 1_577_836_800_000;
const AHEAD: Ms = 24 * 60 * 60_000;

/// Once a file hasn't changed for so long, nobody will end its last line any more.
const QUIET: Duration = Duration::from_secs(60 * 60);

/// How deep folders are looked into. The programs' own go down four.
const DEEP: usize = 8;

/// Where a program keeps its settings and its session files.
pub struct Source {
    pub program: AiProgram,
    /// The number of the account whose folder it is, or nothing for the program's usual sign-in.
    pub account: Option<i64>,
    /// Its own folder, such as `.claude` or `.codex` in the owner's home, or what
    /// `CLAUDE_CONFIG_DIR` or `CODEX_HOME` says for another account.
    pub home: PathBuf,
}

impl Source {
    /// Those of all accounts that Nonlinear knows, also of those that work with a key of their own.
    /// Codex can have two for its usual sign-in, because its app always takes the one in the home
    /// folder.
    pub fn all(places: &Places, accounts: &[Account]) -> Vec<Source> {
        let homes = |account: &Account| -> Vec<PathBuf> {
            if let Some(own) = places.folder_of(account) {
                return vec![own];
            }
            let elsewhere = places.usual_folder(account.program).map(Path::to_owned);
            let usual = |name| places.home.join(name);
            match account.program {
                AiProgram::Claude => vec![elsewhere.unwrap_or_else(|| usual(".claude"))],
                AiProgram::Codex => {
                    let usual = usual(".codex");
                    let elsewhere = elsewhere.filter(|folder| !is_same(folder, &usual));
                    elsewhere.into_iter().chain([usual]).collect()
                }
                AiProgram::Antigravity => Vec::new(),
            }
        };
        let of = |account: &Account| {
            let (program, account_id) = (account.program, account.id);
            homes(account).into_iter().map(move |home| Source {
                program,
                account: account_id,
                home,
            })
        };
        accounts.iter().flat_map(of).collect()
    }

    /// The folders that are read, for telling the owner before they turn counting on. None if
    /// Nonlinear doesn't know this program's session files.
    pub fn folders(&self) -> Vec<PathBuf> {
        let folders: &[&str] = match self.program {
            AiProgram::Claude => &["projects"],
            AiProgram::Codex => &["sessions", "archived_sessions"],
            AiProgram::Antigravity => &[],
        };
        folders.iter().map(|name| self.home.join(name)).collect()
    }
}

/// What came of a look at the session files.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Counted {
    /// How many files had something new in them.
    pub files: u32,
    /// How many bytes were read.
    pub bytes: u64,
    /// How many answers were left out, because they came so late that nobody can be sure whether
    /// they were counted before. Most are copies: something of their run was counted on that day.
    /// If nothing was, the sum of the day isn't known since then.
    pub too_old: usize,
    /// It got to the end. If not, it was told to stop, and the next look goes on from there.
    pub is_done: bool,
}

/// How many session files there are in these folders. It opens none.
pub(crate) fn how_many(sources: &[Source]) -> usize {
    let mut shared = Shared {
        all: Vec::new(),
        seen: HashSet::new(),
    };
    let folders = |source: &Source| source.folders().into_iter().filter(|one| one.is_dir());
    for folder in sources.iter().flat_map(folders) {
        shared.all.extend(folder.canonicalize());
    }
    let mut there = There::default();
    for source in sources {
        for folder in folders(source) {
            if shared.is_new(source.program, &folder) {
                there.look_into(source, &shared.all, &folder, 0);
            }
        }
    }
    there.files.len()
}

/// Counts what is new in these folders, which are all that there are: one that was read before and
/// isn't among them is taken for one that no account has any more. What is in a folder that two
/// accounts share is for the one that comes first.
///
/// It takes as long as it takes, so it belongs in a thread of its own. `stop` is asked all the
/// time, and once it says yes, this ends soon.
///
/// Refused if the owner doesn't want tokens counted. Then no folder is even looked for.
pub fn read_session_files(
    store: &Store,
    sources: &[Source],
    zone: &TimeZone,
    stop: &dyn Fn() -> bool,
) -> Result<Counted, CoreError> {
    if !store.counts_tokens()? {
        return Err(CoreError::Forbidden(
            "Counting tokens is off, so no session file was read. The owner can turn it on.".into(),
        ));
    }
    let mut counted = Counted::default();
    // The usual sign-in can have the same folder as an account that was added.
    let is_first = |(nth, source): &(usize, &Source)| {
        let mut before = sources[..*nth].iter();
        !before.any(|one| one.program == source.program && is_same(&one.home, &source.home))
    };
    let sources: Vec<&Source> = (sources.iter().enumerate())
        .filter(is_first)
        .map(|(_, source)| source)
        .filter(|source| !source.folders().is_empty())
        .collect();
    let folders = sources.iter().flat_map(|source| source.folders());
    let mut shared = Shared {
        all: folders.filter_map(|one| one.canonicalize().ok()).collect(),
        seen: HashSet::new(),
    };
    let mut looks = Vec::new();
    for source in sources {
        let mut look = Look::new(store, source, zone, stop, &mut counted)?;
        let Some(files) = look.at_all(&mut shared)? else {
            return Ok(counted);
        };
        looks.push((look.folder, look.now, look.settles, files));
    }
    // Not before all of them were looked at. Once a folder is read through, the names of its old
    // answers go, and what was copied from one account to another is known only by those.
    for (folder, began, settles, files) in &looks {
        match files {
            Files::Away => store.tokens_are_away(folder)?,
            Files::Read(keys) => store.tokens_are_read(folder, keys, *began, *settles, zone)?,
        }
    }
    let folders: Vec<&TokenFolder> = looks.iter().map(|(folder, ..)| folder).collect();
    store.tokens_are_only_in(&folders)?;
    counted.is_done = true;
    Ok(counted)
}

/// A file that may have something new in it.
struct Found {
    /// What stands for it, see `key_of`.
    key: String,
    path: PathBuf,
    about: Metadata,
}

/// The folders of all accounts. Some can be the same, or lead to each other.
struct Shared {
    /// Where each of them really is.
    all: Vec<PathBuf>,
    /// Those that were looked into already: for which program, the disk, and the number on it. Two
    /// programs can have the same one, and each reads only its own lines.
    seen: HashSet<(&'static str, u64, u64)>,
}

impl Shared {
    /// Whether nobody has looked into this folder yet. One that isn't there is new too.
    fn is_new(&mut self, program: AiProgram, folder: &Path) -> bool {
        fs::metadata(folder).map_or(true, |about| {
            self.seen.insert((program.word(), about.dev(), about.ino()))
        })
    }
}

/// What a look has found in a program's folder.
enum Files {
    /// It isn't there, or a part of it.
    Away,
    /// Everything was read that can be. These are all files that there are.
    Read(Vec<String>),
}

/// One look at a program's folder.
struct Look<'a> {
    store: &'a Store,
    source: &'a Source,
    zone: &'a TimeZone,
    stop: &'a dyn Fn() -> bool,
    counted: &'a mut Counted,
    folder: TokenFolder,
    /// When it began.
    now: Ms,
    known: HashMap<String, Mark>,
    /// What is read and not saved yet, and how many answers and bytes that were.
    parts: Vec<FilePart>,
    answers: usize,
    bytes: u64,
    /// The answers that came too late, and how many there were in the folders before.
    too_old: HashSet<i64>,
    too_old_before: usize,
    /// Whether every file that can be read at all could be.
    settles: bool,
}

impl<'a> Look<'a> {
    fn new(
        store: &'a Store,
        source: &'a Source,
        zone: &'a TimeZone,
        stop: &'a dyn Fn() -> bool,
        counted: &'a mut Counted,
    ) -> Result<Look<'a>, CoreError> {
        let folder = TokenFolder {
            program: source.program,
            account: source.account,
            key: hash(source.program.word(), &source.home),
        };
        Ok(Look {
            known: store.token_marks(&folder.key)?,
            too_old: HashSet::new(),
            too_old_before: counted.too_old,
            store,
            source,
            zone,
            stop,
            counted,
            folder,
            now: store.now(),
            parts: Vec::new(),
            answers: 0,
            bytes: 0,
            settles: false,
        })
    }

    /// Gives back what it has found, or nothing if it was told to stop before the end.
    fn at_all(&mut self, shared: &mut Shared) -> Result<Option<Files>, CoreError> {
        let mut there = There::default();
        let folders = self.source.folders();
        self.settles = folders.iter().any(|folder| folder.is_dir());
        // A link that leads nowhere, or nothing where something was before: that can be on a disk
        // that isn't connected.
        let leads_nowhere = |path: &PathBuf| path.is_symlink() && !path.exists();
        let had_files = |folder: &PathBuf| {
            let within = format!("{}/", part_of(self.source, folder));
            self.known.keys().any(|key| key.starts_with(&within))
        };
        let is_away = leads_nowhere(&self.source.home)
            || folders.iter().any(leads_nowhere)
            || (folders.iter()).any(|folder| !folder.is_dir() && had_files(folder));
        for folder in folders {
            // What two accounts share was read for the first one.
            if shared.is_new(self.source.program, &folder) {
                there.look_into(self.source, &shared.all, &folder, 0);
            }
        }
        // The first one first: what was copied from another session is in a newer file, so the
        // answers in it are found where they were given.
        there
            .files
            .sort_by_key(|file| (file.about.created().ok(), file.key.clone()));
        let mut keys: Vec<String> = there.files.iter().map(|file| file.key.clone()).collect();
        for file in &there.files {
            if !self.read(file)? {
                return Ok(None);
            }
            // Only once a file is read to its end. So a cut in between never leaves one out.
            if self.parts.len() >= FILES && !self.save()? {
                return Ok(None);
            }
        }
        for key in there.closed {
            self.settles = false;
            let known = self.known.get(&key).cloned().unwrap_or_default();
            self.not_read(&key, known, self.now);
            keys.push(key);
        }
        for Packed { packed, unpacked } in there.packed {
            // Keep our place in case it comes back. More may have been written before packing.
            let read = self.known.get(&unpacked);
            if read.is_some_and(|mark| mark.unread_to.is_none() && mark.skipped.is_none()) {
                keys.push(unpacked);
            }
            there.passed_by.push((packed, "The file is packed."));
        }
        // Count each one beside its folder, but no day waits for what we never read.
        for (key, why) in there.passed_by {
            let known = self.known.get(&key).cloned().unwrap_or_default();
            if known.skipped.as_deref() != Some(why) {
                self.part(
                    &key,
                    Mark {
                        unread_to: None,
                        skipped: Some(why.to_owned()),
                        ..known
                    },
                );
            }
            keys.push(key);
        }
        // Whoever wants it to stop waits for this much. Otherwise a look that is always stopped
        // here would never get to the next program.
        self.save()?;
        // What is known of the files of one that is away stays, for when it comes back.
        Ok(Some(match is_away {
            true => Files::Away,
            false => Files::Read(keys),
        }))
    }

    /// Notes that a file couldn't be read, which can have something in it up to this moment. What
    /// is known of it stays, and what was counted in it, and the next look tries again from there.
    fn not_read(&mut self, key: &str, known: Mark, until: Ms) {
        // Nothing can be from later than now.
        let unread_to = Some(until.min(self.now));
        if known.unread_to != unread_to {
            self.part(
                key,
                Mark {
                    unread_to,
                    skipped: None,
                    ..known
                },
            );
        }
    }

    fn part(&mut self, file: &str, mark: Mark) -> &mut FilePart {
        self.parts.push(FilePart {
            file: file.to_owned(),
            mark,
            answers: Vec::new(),
            thinks: Vec::new(),
            odd: Vec::new(),
        });
        let last = self.parts.len() - 1;
        &mut self.parts[last]
    }

    /// Saves what was read. Gives back whether to go on.
    fn save(&mut self) -> Result<bool, CoreError> {
        if !self.parts.is_empty() {
            let too_old = (self.store).save_tokens(&self.folder, &self.parts, self.zone)?;
            self.too_old.extend(too_old);
            self.counted.too_old = self.too_old_before + self.too_old.len();
            self.parts.clear();
        }
        (self.answers, self.bytes) = (0, 0);
        Ok(!(self.stop)())
    }

    /// Reads what is new in a file. Gives back whether to go on.
    fn read(&mut self, file: &Found) -> Result<bool, CoreError> {
        let changed_at = changed_at(&file.about);
        let known = self.known.get(&file.key);
        // There is a last line without its end, and by now it won't get one.
        let has_more = |mark: &Mark| {
            let is_all = u64::try_from(mark.read_to).is_ok_and(|to| to >= file.about.len());
            !is_all && self.is_quiet(&file.about)
        };
        let is_known = |mark: &Mark| {
            mark.changed_at == changed_at && mark.unread_to.is_none() && mark.skipped.is_none()
        };
        if known.is_some_and(|mark| is_known(mark) && !has_more(mark)) {
            return Ok(true);
        }
        let known = known.cloned().unwrap_or_default();
        let Ok((mut from, mark, mut lines)) = self.open(file, &known) else {
            self.settles = false;
            self.not_read(&file.key, known, written_until(&file.about));
            return Ok(true);
        };
        // Everything from before then was read.
        let read_until = if mark.read_to > 0 {
            known.changed_at
        } else {
            0
        };
        self.part(&file.key, mark);
        let mut is_new = false;
        let mut line = Vec::new();
        loop {
            let next = match next_line(&mut from, &mut line, self.stop) {
                Ok(next) if !next.is_whole() && !self.is_quiet_now(&from) => Ok(Next::End),
                next => next,
            };
            if !is_new
                && matches!(
                    next,
                    Ok(Next::Line(_) | Next::Rest(_) | Next::TooLong { .. })
                )
            {
                is_new = true;
                self.counted.files += 1;
            }
            let last = self.parts.len() - 1;
            let part = &mut self.parts[last];
            match next {
                Ok(Next::Line(long) | Next::Rest(long)) => {
                    let Said {
                        answers,
                        thinks,
                        is_odd,
                    } = lines.read(&line);
                    let times = FIRST..=self.now + AHEAD;
                    let can_be = |one: &Answer| times.contains(&one.at);
                    let is_odd = is_odd || !answers.iter().all(can_be);
                    let answers: Vec<Answer> = answers.into_iter().filter(can_be).collect();
                    part.thinks
                        .extend(thinks.filter(|one| times.contains(&one.at)));
                    self.answers += answers.len();
                    part.answers.extend(answers);
                    if is_odd {
                        part.odd.push(number_of(&line));
                    }
                    self.goes_on(long);
                }
                Ok(Next::TooLong {
                    long, stands_for, ..
                }) => {
                    part.odd.push(stands_for);
                    self.goes_on(long);
                }
                // The next look begins this line anew.
                Ok(Next::Stopped) => {
                    read_so_far(&mut part.mark, &*lines, &from);
                    self.save()?;
                    return Ok(false);
                }
                Ok(Next::End) => {
                    read_so_far(&mut part.mark, &*lines, &from);
                    part.mark.changed_at = changed_at;
                    return Ok(true);
                }
                Err(_) => {
                    read_so_far(&mut part.mark, &*lines, &from);
                    part.mark.changed_at = read_until;
                    part.mark.unread_to = Some(written_until(&file.about).min(self.now));
                    self.settles = false;
                    return Ok(true);
                }
            }
            let is_much = self.bytes >= BYTES || self.answers >= ANSWERS;
            if is_much || (self.stop)() {
                let mark = {
                    let part = &mut self.parts[last];
                    read_so_far(&mut part.mark, &*lines, &from);
                    part.mark.clone()
                };
                if !self.save()? {
                    return Ok(false);
                }
                self.part(&file.key, mark);
            }
        }
    }

    /// Whether nobody has written to a file for a long time.
    fn is_quiet(&self, about: &Metadata) -> bool {
        let now = UNIX_EPOCH + Duration::from_millis(u64::try_from(self.now).unwrap_or(0));
        let since = about
            .modified()
            .ok()
            .and_then(|at| now.duration_since(at).ok());
        since.is_some_and(|since| since >= QUIET)
    }

    /// The same at the end of a file, where somebody can have begun a line just now.
    fn is_quiet_now(&self, from: &BufReader<File>) -> bool {
        let about = from.get_ref().metadata();
        about.is_ok_and(|about| self.is_quiet(&about))
    }

    fn goes_on(&mut self, long: u64) {
        self.bytes += long;
        self.counted.bytes += long;
        if let Some(part) = self.parts.last_mut() {
            part.mark.read_to += i64::try_from(long).unwrap_or(0);
        }
    }

    /// Opens a file where it was read to the last time, or at its beginning if it isn't the
    /// same any more. The time of the last change isn't noted before all of it is read.
    fn open(
        &self,
        file: &Found,
        known: &Mark,
    ) -> io::Result<(BufReader<File>, Mark, Box<dyn Lines>)> {
        let mut from = File::open(&file.path)?;
        let lines = |state: &str| -> Option<Box<dyn Lines>> {
            Some(match self.source.program {
                AiProgram::Codex => Box::new(Codex::from_state(state)?),
                _ => Box::new(Claude),
            })
        };
        let read_to = u64::try_from(known.read_to).unwrap_or(0);
        if read_to > 0
            && tail(&from, read_to).is_ok_and(|tail| tail == known.tail)
            && let Some(lines) = lines(&known.state)
        {
            from.seek(SeekFrom::Start(read_to))?;
            let mark = Mark {
                changed_at: 0,
                unread_to: None,
                skipped: None,
                ..known.clone()
            };
            return Ok((BufReader::with_capacity(AT_ONCE, from), mark, lines));
        }
        from.seek(SeekFrom::Start(0))?;
        let lines: Box<dyn Lines> = match self.source.program {
            AiProgram::Codex => Box::new(Codex::default()),
            _ => Box::new(Claude),
        };
        Ok((
            BufReader::with_capacity(AT_ONCE, from),
            Mark::default(),
            lines,
        ))
    }
}

/// Notes what whoever reads on from here goes by.
fn read_so_far(mark: &mut Mark, lines: &dyn Lines, from: &BufReader<File>) {
    mark.state = lines.state();
    let read_to = u64::try_from(mark.read_to).unwrap_or(0);
    // If these bytes can't be read any more, the next look begins anew.
    mark.tail = tail(from.get_ref(), read_to).unwrap_or(0);
}

/// Stands for the last bytes of a file before this place. It doesn't change where the file is
/// read from.
fn tail(file: &File, to: u64) -> io::Result<i64> {
    let long = to.min(TAIL);
    let mut bytes = vec![0; usize::try_from(long).unwrap_or(0)];
    file.read_exact_at(&mut bytes, to - long)?;
    Ok(number_of(&bytes))
}

enum Next {
    /// A whole line, and how many bytes it has with its end.
    Line(u64),
    /// The last one, without its end: somebody is still writing it, or was stopped just then.
    Rest(u64),
    /// One that is longer than any that is looked at, and what stands for it.
    TooLong {
        long: u64,
        stands_for: i64,
        is_whole: bool,
    },
    End,
    /// It was told to stop in the middle of such a line.
    Stopped,
}

impl Next {
    fn is_whole(&self) -> bool {
        match self {
            Next::Line(_) | Next::End | Next::Stopped => true,
            Next::Rest(_) => false,
            Next::TooLong { is_whole, .. } => *is_whole,
        }
    }
}

/// `stop` is asked while the end of a line is looked for that is too long.
fn next_line(
    from: &mut impl BufRead,
    line: &mut Vec<u8>,
    stop: &dyn Fn() -> bool,
) -> io::Result<Next> {
    line.clear();
    let long = from.by_ref().take(LINE).read_until(b'\n', line)?;
    let mut long = u64::try_from(long).unwrap_or(LINE);
    if line.last() == Some(&b'\n') {
        return Ok(Next::Line(long));
    }
    if long == 0 {
        return Ok(Next::End);
    }
    if long < LINE {
        return Ok(Next::Rest(long));
    }
    let stands_for = number_of(line);
    line.clear();
    let mut asked_at = long;
    loop {
        if long - asked_at >= ASK {
            if stop() {
                return Ok(Next::Stopped);
            }
            asked_at = long;
        }
        let more = from.fill_buf()?;
        let is_over = more.is_empty();
        let end = more.iter().position(|b| *b == b'\n');
        let used = end.map_or(more.len(), |at| at + 1);
        from.consume(used);
        long += u64::try_from(used).unwrap_or(0);
        if end.is_some() || is_over {
            return Ok(Next::TooLong {
                long,
                stands_for,
                is_whole: !is_over,
            });
        }
    }
}

/// Until the file opens we have only its date. A copy can keep an older one.
fn written_until(about: &Metadata) -> Ms {
    changed_at(about) / 1_000_000
}

/// When a file was changed the last time, in nanoseconds.
fn changed_at(about: &Metadata) -> i64 {
    let at = about.modified().unwrap_or(SystemTime::UNIX_EPOCH);
    let since = at.duration_since(UNIX_EPOCH).unwrap_or_default();
    i64::try_from(since.as_nanos()).unwrap_or(i64::MAX)
}

// ---- Which files there are ----

/// A file that was packed (`.jsonl.zst`), under its name and under the one that it had before.
/// Nonlinear can't unpack it. Whoever changes that has to let its old answers in: by then the
/// folder counts as settled.
struct Packed {
    packed: String,
    unpacked: String,
}

#[derive(Default)]
struct There {
    files: Vec<Found>,
    /// Files and folders that couldn't be looked at. Nobody knows how new they are.
    closed: Vec<String>,
    /// What can have sessions in it and isn't looked at: links to somewhere else, folders that
    /// are too deep, and names that aren't text. No program makes the last two by itself.
    passed_by: Vec<(String, &'static str)>,
    packed: Vec<Packed>,
}

impl There {
    /// Looks for session files in a folder and those below. If that folder itself is a link, it
    /// is followed: somebody keeps all of it on another disk. Links in it aren't, because they
    /// can go in a circle, or anywhere. A folder that isn't there has nothing in it.
    fn look_into(&mut self, source: &Source, all: &[PathBuf], folder: &Path, deep: usize) {
        let entries = match fs::read_dir(folder) {
            Ok(entries) => entries,
            Err(why) if why.kind() == io::ErrorKind::NotFound => return,
            Err(_) => return self.closed.push(key_of(source, folder)),
        };
        self.take_in(source, all, folder, deep, entries);
    }

    /// The same with what the Mac says is in that folder. It can also say, in the middle, that it
    /// can't go on.
    fn take_in(
        &mut self,
        source: &Source,
        all: &[PathBuf],
        folder: &Path,
        deep: usize,
        entries: impl Iterator<Item = io::Result<DirEntry>>,
    ) {
        let key = |path: &Path| key_of(source, path);
        for entry in entries {
            let Ok(entry) = entry else {
                self.closed.push(key(folder));
                break;
            };
            let (path, plain) = (entry.path(), entry.file_name());
            let (is_text, name) = (plain.to_str().is_some(), plain.to_string_lossy());
            let name = &*name;
            let not_text = "The name can't be read as text.";
            let Ok(kind) = entry.file_type() else {
                self.closed.push(key(&path));
                continue;
            };
            if kind.is_symlink() {
                if leads_to_sessions(source, all, deep, name, &path) {
                    self.passed_by
                        .push((key(&path), "The link leads outside the session folders."));
                }
            } else if kind.is_dir() {
                if !may_have_sessions(source.program, deep, name, &path) {
                    continue;
                }
                if deep < DEEP && is_text {
                    self.look_into(source, all, &path, deep + 1);
                } else {
                    let why = if is_text {
                        "The folder is too deep."
                    } else {
                        not_text
                    };
                    self.passed_by.push((key(&path), why));
                }
            } else if !kind.is_file() {
                continue;
            } else if is_no_text_but_a_session(&plain) {
                self.passed_by.push((key(&path), not_text));
            } else if let Some(unpacked) = name.strip_suffix(".zst") {
                if is_a_session(unpacked) {
                    self.packed.push(Packed {
                        unpacked: key(&path.with_file_name(unpacked)),
                        packed: key(&path),
                    });
                }
            } else if is_a_session(name) {
                match entry.metadata() {
                    Ok(about) => self.files.push(Found {
                        key: key(&path),
                        path,
                        about,
                    }),
                    // It has just gone.
                    Err(why) if why.kind() == io::ErrorKind::NotFound => {}
                    Err(_) => self.closed.push(key(&path)),
                }
            }
        }
        // Also if it broke off.
        let there: HashSet<&str> = self.files.iter().map(|file| &*file.key).collect();
        self.packed.retain(|one| !there.contains(&*one.unpacked));
    }
}

/// Also one that Claude Code has set aside, because another took its place.
fn is_a_session(name: &str) -> bool {
    name.ends_with(".jsonl") || name.contains(".jsonl.superseded-")
}

/// The same of a name that isn't text, packed or not. APFS refuses to make one, so no test finds
/// one in a folder.
fn is_no_text_but_a_session(name: &OsStr) -> bool {
    let shown = name.to_string_lossy();
    let shown = shown.strip_suffix(".zst").unwrap_or(&shown);
    name.to_str().is_none() && is_a_session(shown)
}

/// Whether a folder can have session files in it. Below a project, Claude Code also keeps what
/// tools have written, and that can be any kind of file. Only what its helpers did counts.
fn may_have_sessions(program: AiProgram, deep: usize, name: &str, path: &Path) -> bool {
    match (program, deep) {
        (AiProgram::Claude, 1) => path.join("subagents").is_dir(),
        (AiProgram::Claude, 2) => name == "subagents",
        _ => true,
    }
}

/// Whether there can be sessions behind a link that aren't read without it. `all`: the folders of
/// every account, because those can lead to each other.
fn leads_to_sessions(
    source: &Source,
    all: &[PathBuf],
    deep: usize,
    name: &str,
    link: &Path,
) -> bool {
    let Ok(about) = fs::metadata(link) else {
        // Nothing is there.
        return false;
    };
    let may_have = match about.is_dir() {
        true => deep < DEEP && may_have_sessions(source.program, deep, name, link),
        false => about.is_file() && is_a_session(name),
    };
    let is_read = |to: PathBuf| all.iter().any(|folder| to.starts_with(folder));
    may_have && !link.canonicalize().is_ok_and(is_read)
}

/// The name of the program's folder that this is, or that it is in, such as `sessions`.
fn part_of<'a>(source: &Source, path: &'a Path) -> Cow<'a, str> {
    let place = path.strip_prefix(&source.home).unwrap_or(path);
    let first = place.components().next();
    first.map_or(Cow::Borrowed(""), |first| {
        first.as_os_str().to_string_lossy()
    })
}

/// What stands for a file or a folder: that name, and a hash of its place. So it can be told
/// which files were in a folder that is gone.
fn key_of(source: &Source, path: &Path) -> String {
    let place = path.strip_prefix(&source.home).unwrap_or(path);
    format!("{}/{}", part_of(source, path), hash("file", place))
}

/// Stands for a path in the database, so that no name in it gets there.
fn hash(of: &str, path: &Path) -> String {
    let mut hash = Sha256::new();
    hash.update(of);
    hash.update([0]);
    hash.update(path.as_os_str().as_encoded_bytes());
    let hash = hash.finalize();
    nonlinear_wire::hex(&hash[..16])
}

#[cfg(test)]
#[path = "tokens_tests.rs"]
mod tokens_tests;

/// Only for an open line in the window. Look in the same account and session folders
/// as counting does. Compare names from the directory, never open a path from a hook.
pub(crate) fn helper_text(
    places: &Places,
    accounts: &[Account],
    account: Option<&str>,
    run: &str,
    helper: &str,
    limit: usize,
) -> Option<(String, bool)> {
    use rustix::fs::{Dir, Mode, OFlags, open, openat};
    if !nonlinear_core::is_a_runs_name(run) || !nonlinear_core::is_a_runs_name(helper) {
        return None;
    }
    let program = AiProgram::Claude;
    let usual = program.word();
    let account = match account {
        None => None,
        Some(key) if key == usual => None,
        Some(key) => Some(key.strip_prefix(usual)?.strip_prefix('/')?.parse().ok()?),
    };
    let source = Source::all(places, accounts)
        .into_iter()
        .find(|s| s.program == program && s.account == account)?;
    let wanted = format!("agent-{helper}.jsonl");
    let folder = OFlags::DIRECTORY | OFlags::NOFOLLOW | OFlags::CLOEXEC;
    let read = OFlags::RDONLY | OFlags::NOFOLLOW | OFlags::CLOEXEC | OFlags::NONBLOCK;
    let mut found = None;
    for path in source.folders() {
        let root = open(path, folder, Mode::empty()).ok()?;
        for project in Dir::read_from(&root).ok()?.flatten() {
            let name = project.file_name();
            if matches!(name.to_bytes(), b"." | b"..") {
                continue;
            }
            let Ok(dir) = openat(&root, name, folder, Mode::empty()) else {
                continue;
            };
            let Some(session) = Dir::read_from(&dir)
                .ok()?
                .flatten()
                .find(|e| e.file_name().to_bytes() == run.as_bytes())
            else {
                continue;
            };
            let Ok(dir) = openat(dir, session.file_name(), folder, Mode::empty()) else {
                continue;
            };
            let Ok(dir) = openat(dir, "subagents", folder, Mode::empty()) else {
                continue;
            };
            for entry in Dir::read_from(&dir).ok()?.flatten() {
                let name = entry.file_name();
                if name.to_bytes() != wanted.as_bytes() {
                    continue;
                }
                let file = File::from(openat(&dir, name, read, Mode::empty()).ok()?);
                let about = file.metadata().ok()?;
                if !about.is_file() || about.nlink() != 1 || found.is_some() {
                    return None;
                }
                found = Some(file);
            }
        }
    }
    // A single answer can be longer than the window keeps. Start at the end and
    // look further back if it began before that, up to the usage reader’s limit.
    let file = found?;
    let length = file.metadata().ok()?.len();
    let mut most = u64::try_from(limit).ok()? * 2;
    loop {
        let from = length.saturating_sub(most);
        let mut bytes = vec![0; usize::try_from(length - from).ok()?];
        file.read_exact_at(&mut bytes, from).ok()?;
        let answer = super::claude::helper_words(&bytes, from > 0);
        if from == 0
            || most == LINE
            || answer
                .as_ref()
                .is_some_and(|(words, _)| words.len() >= limit)
        {
            return answer;
        }
        most = (most * 4).min(LINE);
    }
}
