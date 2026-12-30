//! Attachments. What is in a file is kept once, under the hash of it, and an
//! issue's attachments are names for such files, with their versions.

use std::collections::{BTreeSet, HashMap};
use std::fs::{self, DirBuilder, File, Metadata, Permissions};
use std::io::{self, ErrorKind, Read, Seek, Write};
use std::os::unix::fs::{DirBuilderExt, MetadataExt, PermissionsExt};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};
use std::time::{Instant, SystemTime};

use nonlinear_wire::{MAX_FILE, is_hidden, name_key};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tempfile::{Builder, NamedTempFile};
use unicode_normalization::UnicodeNormalization;

use crate::access::find_to_change;
use crate::disk::wait_for_the_disk;
use crate::error::{about_path, disk_words};
use crate::file_states::{Kept, StateLeftOut, in_time};
use crate::issues::{find_issue, issue_name, one_line, touch};
use crate::sent::{is_attached, is_later_than_the_one_there, is_named_from_now, set_time};
use crate::sizes::{PATH, at_most_if_any};
use crate::store::{BeforePause, sync_folder};
use crate::{Actor, Attached, AttachedFile, CoreError, Ctx, NewFile, Store, Tx, search};

/// In bytes, which is what disks count in.
const NAME_LIMIT: usize = 255;
/// How much of a file is held at once while it is copied.
const PIECE: usize = 64 * 1024;
/// How the name of a copy starts until it is whole.
const UNFINISHED: &str = "save-";

impl Store {
    /// Keeps a copy of what `from` gives, and gives back its hash and size. The
    /// database isn't held meanwhile, so a large file holds nobody up. It only
    /// notes at the end that the file was sent. Only those who may attach may save.
    pub fn save_blob(&self, ctx: &Ctx, from: impl Read) -> Result<(String, u64), CoreError> {
        self.save_upload(ctx, from, false)
    }

    /// A caller outside the window can only be sending a file for an issue.
    /// The window and the owner's other key share an actor, so keep them apart.
    pub fn save_for_issue(&self, ctx: &Ctx, from: impl Read) -> Result<(String, u64), CoreError> {
        self.save_upload(ctx, from, true)
    }

    fn save_upload(
        &self,
        ctx: &Ctx,
        from: impl Read,
        for_issue: bool,
    ) -> Result<(String, u64), CoreError> {
        // Here, before anything is written: there is no change to refuse it.
        may_attach(ctx)?;
        // It would be in the folder from before alone.
        self.takes_changes()?;
        let note = |sha: &str, written| {
            // The pause may have begun while the body arrived. The naming lock
            // holds off its backup until both the note and the file are there.
            self.takes_changes()?;
            self.note_sent(ctx, sha, written, for_issue)
        };
        save(self.dir(), from, MAX_FILE, &self.naming, note)
    }

    /// Puts a saved file on an issue under a name. A name the issue already
    /// has gets a new version.
    pub fn attach(
        &self,
        ctx: &Ctx,
        issue: &str,
        name: &str,
        sha: &str,
    ) -> Result<Attached, CoreError> {
        self.attach_from(ctx, issue, name, sha, None)
    }

    /// The same for one that was somewhere else than where the agent works. The history keeps
    /// that path, or the owner would only see the name, which can say anything.
    pub fn attach_from(
        &self,
        ctx: &Ctx,
        issue: &str,
        name: &str,
        sha: &str,
        from: Option<&str>,
    ) -> Result<Attached, CoreError> {
        may_attach(ctx)?;
        let fits = at_most_if_any(PATH, from, "The path of a file", "Move it somewhere else.");
        // Before the change, which makes everyone else wait.
        let checked = self.checked(sha);
        let named = file_name(name);
        let input = (issue, name, sha, from);
        let attached = self.write_naming(ctx, "attach", &input, &[sha], |tx| {
            fits?;
            let issue = find_to_change(tx, issue)?;
            let name = named?;
            let saved = whole(tx.conn, self.dir(), sha, checked)?;
            add_version(tx, self.dir(), issue.id, &name, &saved, from)
        })?;
        // Whoever attaches the newest version once more changes nothing, but has sent it again. It
        // is attached whatever comes of this. A note that stays goes a day later.
        let _ = self.without_history(|tx| is_attached(tx, sha));
        Ok(attached)
    }

    /// Looks at the files that a new issue is to get, before the change that makes everyone
    /// else wait. Whatever is wrong with one of them is said in that change.
    pub(crate) fn brought(&self, ctx: &Ctx, files: &[NewFile]) -> Vec<Brought> {
        let may = || match files {
            [] => Ok(()),
            _ => may_attach(ctx),
        };
        let one = |(file, checked): (&NewFile, _)| Brought {
            name: may().and_then(|()| file_name(&file.name)),
            sha: file.sha.clone(),
            checked,
            dir: self.dir().to_owned(),
        };
        let checked = each_read_once(files, |sha| self.checked(sha));
        files.iter().zip(checked).map(one).collect()
    }

    /// Unless what was written down before already bears out a stored file's
    /// size, reads all of it and compares it with its hash. Gives back its size
    /// if it was read and is whole.
    pub(crate) fn checked(&self, sha: &str) -> Result<Option<u64>, CoreError> {
        // Whatever is wrong with the hash or the file, the change says so.
        let Ok(saved) = saved(self.dir(), sha) else {
            return Ok(None);
        };
        if self.read(|conn| recorded(conn, &saved))? {
            return Ok(None);
        }
        let file = File::open(&saved.path).map_err(|_| cant_look(self.dir()))?;
        let (sha, size) = copy_and_hash(self.dir(), file, &mut io::sink(), u64::MAX, None)?;
        Ok((sha == saved.sha).then_some(size))
    }

    /// The hash of every file that is attached somewhere, with each name that it has there.
    /// What is in the trash counts, and what was removed for good doesn't.
    pub fn attached_names(&self) -> Result<Vec<(String, String)>, CoreError> {
        self.read(|conn| {
            let mut statement = conn.prepare(
                "SELECT DISTINCT sha, name FROM attachments
                 JOIN attachment_versions ON attachment_id = attachments.id
                 WHERE emptied_at IS NULL",
            )?;
            let names = statement
                .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
                .collect::<Result<_, _>>()?;
            Ok(names)
        })
    }

    /// Which file a version of an attachment is, by the attachment's number.
    /// Without a version it is the newest one. What is in the trash is as good as
    /// not there, as when an issue is looked at.
    pub fn attached_file(&self, id: i64, version: Option<u32>) -> Result<AttachedFile, CoreError> {
        self.read(|conn| {
            let unknown = || CoreError::NotFound(format!("There is no file number {id}."));
            let (issue, name, trashed, removed): (Option<i64>, String, bool, bool) = conn
                .query_row(
                    "SELECT issue_id, name, trashed_at IS NOT NULL, emptied_at IS NOT NULL
                     FROM attachments WHERE id = ?1",
                    [id],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
                )
                .optional()?
                .ok_or_else(unknown)?;
            let issue = issue_name(conn, issue.ok_or_else(unknown)?)?;
            // Refuses an issue in the trash in its own words.
            find_issue(conn, &issue)?;
            if removed {
                return Err(CoreError::NotFound(format!(
                    "File number {id} was removed for good."
                )));
            }
            if trashed {
                return Err(CoreError::NotFound(format!(
                    "File number {id} is in the trash."
                )));
            }
            let newest: Option<u32> = conn.query_row(
                "SELECT max(version) FROM attachment_versions WHERE attachment_id = ?1",
                [id],
                |r| r.get(0),
            )?;
            let newest = newest.ok_or_else(unknown)?;
            let version = version.unwrap_or(newest);
            let (sha, size): (String, i64) = conn
                .query_row(
                    "SELECT sha, size FROM attachment_versions
                     WHERE attachment_id = ?1 AND version = ?2",
                    params![id, version],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?
                .ok_or_else(|| {
                    CoreError::NotFound(format!(
                        "File number {id} has no version {version}. The newest is version {newest}."
                    ))
                })?;
            Ok(AttachedFile {
                outside: name_from_outside(conn, id)?,
                issue,
                name,
                version,
                newest,
                size: size.unsigned_abs(),
                sha,
            })
        })
    }

    /// Only the window may fetch a file kept just for a chat. A sender may
    /// attach their own upload even when a chat already has those bytes.
    /// Even somebody who knows the hash learns nothing about whether it is here.
    pub fn outside_chats(
        &self,
        sha: &str,
        attaching: Option<crate::Actor>,
    ) -> Result<(), CoreError> {
        let sender = attaching.map(crate::Actor::author).transpose()?;
        let since = self.now() - crate::sent::UNATTACHED;
        self.read(|conn| {
            let sql = "SELECT EXISTS(SELECT 1 FROM chat_files WHERE sha = ?1)
                       AND NOT EXISTS(SELECT 1 FROM attachment_versions WHERE sha = ?1)
                       AND NOT EXISTS(SELECT 1 FROM file_senders WHERE sha=?1 AND sender=?2 AND at>?3)";
            if conn.query_row(sql, params![sha.to_ascii_lowercase(),sender,since], |r| r.get::<_, bool>(0))? {
                return Err(missing_file());
            }
            Ok(())
        })
    }

    /// Where the saved file with this hash is.
    pub fn blob_path(&self, sha: &str) -> Result<PathBuf, CoreError> {
        Ok(saved(self.dir(), sha)?.path)
    }
}

/// What `read` gives for each of these files, in their order. A file that is there under
/// several names is read once, and each of them has what came of it. If it failed, the change
/// ends with the first of them, so the others only have to say nothing.
fn each_read_once<E>(
    files: &[NewFile],
    mut read: impl FnMut(&str) -> Result<Option<u64>, E>,
) -> Vec<Result<Option<u64>, E>> {
    let mut known: HashMap<&str, Option<u64>> = HashMap::new();
    let mut all = Vec::new();
    for file in files {
        if let Some(size) = known.get(file.sha.as_str()) {
            all.push(Ok(*size));
            continue;
        }
        let read = read(&file.sha);
        known.insert(&file.sha, read.as_ref().ok().copied().flatten());
        all.push(read);
    }
    all
}

/// A file that a new issue is to get, as far as it can be looked at before the change.
pub(crate) struct Brought {
    name: Result<String, CoreError>,
    sha: String,
    /// Its size, if it was read and is whole.
    checked: Result<Option<u64>, CoreError>,
    dir: PathBuf,
}

impl Brought {
    /// Puts it on the issue, as `attach` does.
    pub(crate) fn attach(self, tx: &Tx, issue: i64) -> Result<(), CoreError> {
        let name = self.name?;
        let saved = whole(tx.conn, &self.dir, &self.sha, self.checked)?;
        // It was sent by itself, from nowhere that the history would have to name.
        add_version(tx, &self.dir, issue, &name, &saved, None).map(drop)
    }
}

/// Refuses whoever may not put files in, whether by saving or attaching.
fn may_attach(ctx: &Ctx) -> Result<(), CoreError> {
    if ctx.actor == Actor::System {
        return Err(CoreError::Forbidden(
            "Only the owner or an agent can save or attach a file. Leave it for one of them."
                .into(),
        ));
    }
    // Refuses anyone who may only look.
    ctx.actor.author().map(drop)
}

/// A file that is kept.
struct Saved {
    /// In lowercase, as it is stored.
    sha: String,
    size: u64,
    path: PathBuf,
}

/// Where the file with a hash belongs: in a folder for its first two characters,
/// so that no one folder gets too full.
fn place(dir: &Path, sha: &str) -> (PathBuf, PathBuf) {
    let folder = dir.join("files").join(&sha[..2]);
    let path = folder.join(sha);
    (folder, path)
}

fn missing_file() -> CoreError {
    CoreError::NotFound(
        "There is no saved file with that hash. Save the file first, then use the hash \
         that gives back."
            .into(),
    )
}

fn saved(dir: &Path, sha: &str) -> Result<Saved, CoreError> {
    // Checked before it becomes part of a path.
    if sha.len() != 64 || !sha.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(CoreError::Invalid(
            "That isn't a file's hash. A hash is the 64 characters, 0 to 9 and a to f, that \
             saving the file gave back."
                .into(),
        ));
    }
    let sha = sha.to_ascii_lowercase();
    let (folder, path) = place(dir, &sha);
    // No link is followed, in the file's place or on the way to it: it could
    // lead anywhere.
    for folder in [dir.join("files"), folder] {
        let found = look(dir, &folder)?.ok_or_else(missing_file)?;
        real_folder(dir, &folder, &found)?;
    }
    match look(dir, &path)? {
        Some(found) if found.is_file() => Ok(Saved {
            sha,
            size: found.len(),
            path,
        }),
        _ => Err(missing_file()),
    }
}

/// The kept file with this hash, refused if it is missing, or damaged. `checked` is what
/// `Store::checked` said about it before the change.
fn whole(
    conn: &Connection,
    dir: &Path,
    sha: &str,
    checked: Result<Option<u64>, CoreError>,
) -> Result<Saved, CoreError> {
    let saved = saved(dir, sha)?;
    // What is written down about a file is never edited, so a wrong size would stay for good.
    if !recorded(conn, &saved)? && checked? != Some(saved.size) {
        return Err(CoreError::Invalid(
            "The stored file with that hash is damaged: what is in it no longer \
             matches the hash. Save the file again, then attach it."
                .into(),
        ));
    }
    Ok(saved)
}

/// The same for a file that goes along with a message in a chat: its hash as it is kept, and
/// its size.
pub(crate) fn whole_file(
    conn: &Connection,
    dir: &Path,
    sha: &str,
    checked: Result<Option<u64>, CoreError>,
) -> Result<(String, u64), CoreError> {
    let saved = whole(conn, dir, sha, checked)?;
    Ok((saved.sha, saved.size))
}

/// What is at a path, without following a link there. Nothing if nothing is.
pub(crate) fn look(dir: &Path, path: &Path) -> Result<Option<Metadata>, CoreError> {
    match fs::symlink_metadata(path) {
        Ok(found) => Ok(Some(found)),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        Err(_) => Err(cant_look(dir)),
    }
}

pub(crate) fn cant_look(dir: &Path) -> CoreError {
    CoreError::Internal(about_path(
        "Nonlinear couldn't look at the files in the folder below. Check that you're allowed \
         to read it, then try again.",
        dir,
    ))
}

/// Refuses a link, or anything else, where a folder for files belongs. Nonlinear
/// gave it its name in `dir` itself, so that can stand in the sentence. It has to,
/// because the end of a long path is cut.
pub(crate) fn real_folder(dir: &Path, path: &Path, found: &Metadata) -> Result<(), CoreError> {
    // An empty folder in a link's place would make the files seem lost.
    let what = if found.is_symlink() {
        "is a link. Move the folder it points to back there, so that the files in it are found."
    } else if !found.is_dir() {
        "isn't a folder. Put one in its place."
    } else {
        return Ok(());
    };
    let name = path.strip_prefix(dir).unwrap_or(path).display();
    Err(CoreError::Invalid(about_path(
        &format!(
            "Nonlinear keeps files only in real folders, and \"{name}\" in the folder below {what}"
        ),
        dir,
    )))
}

/// Copies into a new file beside the others, and gives it its final name only
/// once all of it is safely on the disk. Right before that `note` gets its hash and when it
/// was written. If the file is there already and has to keep its time, `note` gives that back.
/// The new copy still takes its place, because the old one can be damaged.
///
/// With `naming`, only one is between the two at a time. Whoever sends the same file at the
/// same moment could note theirs in between otherwise, and then the note would be about a
/// file that isn't there. Nobody waits for the copying of somebody else.
///
/// `naming` comes first, then the store's writer, which `note` takes and lets go of again. So
/// whoever has the writer, as in `while_nobody_writes`, must not save a file.
fn save(
    dir: &Path,
    from: impl Read,
    limit: u64,
    naming: &Mutex<()>,
    note: impl FnOnce(&str, i64) -> Result<Option<SystemTime>, CoreError>,
) -> Result<(String, u64), CoreError> {
    let (copy, sha, size) = unfinished(dir, from, limit, None)?;
    // A crash in an earlier one left nothing in here to be wrong.
    let _one_at_a_time = naming.lock().unwrap_or_else(PoisonError::into_inner);
    is_later_than_the_one_there(copy.path(), dir, &sha)?;
    let found = copy.as_file().metadata();
    if let Some(time) = note(&sha, written(&found.map_err(|e| write_failed(dir, e))?))? {
        set_time(copy.path(), time).map_err(|e| write_failed(dir, e))?;
    }
    finish(dir, copy, &sha)?;
    Ok((sha, size))
}

/// Copies the kept file with this hash from the files in one folder to those in
/// another. Says no, and keeps nothing, if it is missing or damaged where it
/// comes from. If the folder there can't be looked into, or is a link, that goes
/// for all of its files.
pub(crate) fn copy_kept(from: &Path, to: &Path, sha: &str) -> Result<bool, CoreError> {
    let Ok(source) = saved(from, sha) else {
        return Ok(false);
    };
    let Ok(file) = File::open(&source.path) else {
        return Ok(false);
    };
    let (copy, found, _) = unfinished(to, UntilTrouble(file), u64::MAX, None)?;
    if found != source.sha {
        return Ok(false);
    }
    finish(to, copy, &found)?;
    Ok(true)
}

/// Where the files in a folder have the one with this hash, if they do. No link
/// is followed to it, and whatever isn't a hash is never made into a path.
pub(crate) fn kept_at(dir: &Path, sha: &str) -> Option<PathBuf> {
    saved(dir, sha).ok().map(|saved| saved.path)
}

/// Whether the files in a folder have one with this hash, of the size it should
/// be. Reading all of them each time would take too long.
pub(crate) fn is_kept(dir: &Path, sha: &str, size: u64) -> bool {
    saved(dir, sha).is_ok_and(|saved| saved.size == size)
}

/// As in `is_kept`, but for a whole list. At 50,000 files, looking up
/// both folders anew for every name took longer than the turn could spare.
/// Hold one part open at a time and never follow a link on the way in.
pub(crate) fn all_kept<'a>(
    dir: &Path,
    files: impl Iterator<Item = (&'a str, u64)>,
    until: Option<Instant>,
) -> bool {
    use rustix::fs::{AtFlags, FileType, Mode, OFlags, open, openat, statat};
    let flags = OFlags::RDONLY | OFlags::DIRECTORY | OFlags::NOFOLLOW | OFlags::CLOEXEC;
    let Ok(root) = open(dir, flags, Mode::empty()) else {
        return false;
    };
    let Ok(top) = openat(root, "files", flags, Mode::empty()) else {
        return false;
    };
    let mut parts = HashMap::new();
    for (sha, size) in files {
        if until.is_some_and(|end| Instant::now() >= end) {
            return false;
        }
        if crate::backup_needs::hash_named(sha).is_none() {
            return false;
        }
        parts
            .entry(&sha[..2])
            .or_insert_with(Vec::new)
            .push((sha, size));
    }
    for (name, part) in parts {
        let Ok(folder) = openat(&top, name, flags, Mode::empty()) else {
            return false;
        };
        for (sha, size) in part {
            if until.is_some_and(|end| Instant::now() >= end) {
                return false;
            }
            let Ok(info) = statat(&folder, sha, AtFlags::SYMLINK_NOFOLLOW) else {
                return false;
            };
            if FileType::from_raw_mode(info.st_mode) != FileType::RegularFile
                || info.st_size as u64 != size
            {
                return false;
            }
        }
    }
    true
}

/// Whether the files in a folder have one with this hash, and what is in it still
/// fits. Reads all of it.
pub(crate) fn is_whole(dir: &Path, sha: &str) -> bool {
    let Some(saved) = saved(dir, sha).ok() else {
        return false;
    };
    File::open(&saved.path)
        .ok()
        .and_then(|file| copy_and_hash(dir, file, &mut io::sink(), u64::MAX, None).ok())
        .is_some_and(|(found, _)| found == saved.sha)
}

/// Ends where reading fails. The hash then shows that not all of it came, and
/// what went wrong while writing stays apart from what went wrong here.
struct UntilTrouble<R>(R);

impl<R: Read> Read for UntilTrouble<R> {
    fn read(&mut self, piece: &mut [u8]) -> io::Result<usize> {
        match self.0.read(piece) {
            Err(error) if error.kind() != ErrorKind::Interrupted => Ok(0),
            other => other,
        }
    }
}

fn temporary_folder(dir: &Path) -> Result<PathBuf, CoreError> {
    let files = dir.join("files");
    let tmp = files.join("tmp");
    make_folder(dir, &files)?;
    make_folder(dir, &tmp)?;
    Ok(tmp)
}

/// Copies into a new file beside the others, with its hash and size. It removes
/// itself on every way out, unless `finish` gives it its name.
pub(crate) fn unfinished(
    dir: &Path,
    from: impl Read,
    limit: u64,
    until: Option<Instant>,
) -> Result<(NamedTempFile, String, u64), CoreError> {
    let copy = temporary_file(dir)?;
    write_copy(dir, copy, from, limit, until)
}

fn temporary_file(dir: &Path) -> Result<NamedTempFile, CoreError> {
    let failed = |error| write_failed(dir, error);
    let tmp = temporary_folder(dir)?;
    let copy = Builder::new()
        .prefix(UNFINISHED)
        .tempfile_in(&tmp)
        .map_err(failed)?;
    // Set here because the umask has a say in what a new file gets.
    copy.as_file()
        .set_permissions(Permissions::from_mode(0o600))
        .map_err(failed)?;
    Ok(copy)
}

fn write_copy(
    dir: &Path,
    mut copy: NamedTempFile,
    from: impl Read,
    limit: u64,
    until: Option<Instant>,
) -> Result<(NamedTempFile, String, u64), CoreError> {
    let (sha, size) = copy_and_hash(dir, from, copy.as_file_mut(), limit, until)?;
    wait_for_the_disk(copy.as_file()).map_err(|e| write_failed(dir, e))?;
    Ok((copy, sha, size))
}

impl Store {
    /// The server opens the source without following any link. Keep using
    /// that handle even if somebody replaces the name during the copy.
    pub fn keep_state_file(
        &self,
        source: &mut File,
        limit: u64,
        copies: Option<u32>,
        until: Option<Instant>,
    ) -> Result<Kept, CoreError> {
        let naming = self.state_naming()?;
        in_time(until)?;
        let dir = self.dir().join("states");
        make_folder(self.dir(), &dir)?;
        #[cfg(target_os = "macos")]
        {
            use rustix::fs::{CWD, CloneFlags, fclonefileat};
            use std::os::macos::fs::MetadataExt as _;
            let tmp = temporary_folder(&dir)?;
            let info = match source.metadata() {
                Ok(m) => m,
                Err(_) => return Ok(unreadable()),
            };
            // A clone needs a name that doesn't exist yet. If the two disks
            // can't do this, compare the bytes of an ordinary copy below.
            // A clone inherits a Finder lock. Even the temporary copy
            // would then be impossible to make private or remove.
            const IMMUTABLE: u32 = 0x0000_0002;
            if info.st_flags() & IMMUTABLE == 0
                && let Ok(clone) = Builder::new().prefix(UNFINISHED).make_in(tmp, |to| {
                    Ok(fclonefileat(&*source, CWD, to, CloneFlags::NOOWNERCOPY)?)
                })
            {
                let mode = info.mode() & 0o7777;
                let path = clone.into_temp_path();
                let failed = |e| write_failed(&dir, e);
                fs::set_permissions(&path, Permissions::from_mode(0o600)).map_err(failed)?;
                let file = File::open(&path).map_err(failed)?;
                let size = file.metadata().map_err(failed)?.len();
                if size > limit {
                    return Ok(Kept::LeftOut(StateLeftOut::TooBig { bytes: size }));
                }
                drop(naming);
                let (sha, size) = copy_and_hash(&dir, &file, &mut io::sink(), limit, until)?;
                wait_for_the_disk(&file).map_err(failed)?;
                let _naming = self.state_naming()?;
                in_time(until)?;
                finish(&dir, NamedTempFile::from_parts(file, path), &sha)?;
                return Ok(Kept::File { mode, size, sha });
            }
        }
        drop(naming);
        copy_still(self, &dir, source, limit, copies, until, || {})
    }
}

fn unreadable() -> Kept {
    Kept::LeftOut(StateLeftOut::CantBeRead(
        "Check that you can read this file and try again.".into(),
    ))
}

fn after_limit(source: &File, limit: u64) -> Option<Kept> {
    Some(match source.metadata() {
        Ok(now) if now.len() > limit => Kept::LeftOut(StateLeftOut::TooBig { bytes: now.len() }),
        Ok(_) => return None, // It shrank again. Try another copy.
        Err(_) => unreadable(),
    })
}

fn copy_still(
    store: &Store,
    dir: &Path,
    source: &mut File,
    limit: u64,
    copies: Option<u32>,
    until: Option<Instant>,
    mut copied: impl FnMut(),
) -> Result<Kept, CoreError> {
    let mut tries = 0u32;
    while copies.is_none_or(|max| tries < max) {
        in_time(until)?;
        tries = tries.saturating_add(1);
        let Ok(before) = source.metadata() else {
            return Ok(unreadable());
        };
        if before.len() > limit {
            return Ok(Kept::LeftOut(StateLeftOut::TooBig {
                bytes: before.len(),
            }));
        }
        if source.rewind().is_err() {
            return Ok(unreadable());
        }
        let copy = {
            let _naming = store.state_naming()?;
            temporary_file(dir)?
        };
        // Stop after the first extra byte. It distinguishes a growing
        // source from an unreadable one and from a bad destination.
        let read = (&mut *source).take(limit.saturating_add(1));
        let (mut copy, sha, size) = match write_copy(dir, copy, read, u64::MAX, until) {
            Ok(done) => done,
            Err(CoreError::Invalid(_)) => {
                in_time(until)?;
                return Ok(unreadable());
            }
            Err(error) => return Err(error),
        };
        if size > limit {
            if let Some(too_big) = after_limit(source, limit) {
                return Ok(too_big);
            }
            continue;
        }
        copied();
        store.takes_changes()?;
        copy.rewind().map_err(|e| write_failed(dir, e))?;
        let (checked, _) = copy_and_hash(dir, &mut copy, &mut io::sink(), limit, until)?;
        if checked != sha {
            return Err(CoreError::Internal(
                "The copy changed. Check the disk and try again.".into(),
            ));
        }
        if source.rewind().is_err() {
            return Ok(unreadable());
        }
        let read = (&mut *source).take(limit.saturating_add(1));
        let Ok((again, length)) = copy_and_hash(dir, read, &mut io::sink(), u64::MAX, until) else {
            in_time(until)?;
            return Ok(unreadable());
        };
        if length > limit {
            if let Some(too_big) = after_limit(source, limit) {
                return Ok(too_big);
            }
            continue;
        }
        if again == checked {
            let _naming = store.state_naming()?;
            in_time(until)?;
            finish(dir, copy, &sha)?;
            return Ok(Kept::File {
                mode: before.mode() & 0o7777,
                size,
                sha,
            });
        }
    }
    Ok(Kept::LeftOut(StateLeftOut::BeingWritten))
}

/// Gives a copy the name that its hash makes.
pub(crate) fn finish(dir: &Path, copy: NamedTempFile, sha: &str) -> Result<(), CoreError> {
    let failed = |error| write_failed(dir, error);
    let files = dir.join("files");
    let (folder, path) = place(dir, sha);
    make_folder(dir, &folder)?;
    // Also over a file that is there already: by its hash the content is the
    // same, so this heals one that was damaged or had its mode changed.
    copy.persist(&path).map_err(|error| failed(error.error))?;
    // A new name is only safe from a power cut once its folder is synced, and
    // so is each folder above that may be new.
    for folder in [folder.as_path(), &files, dir] {
        File::open(folder)
            .and_then(|folder| wait_for_the_disk(&folder))
            .map_err(failed)?;
    }
    Ok(())
}

/// Copies piece by piece, stopping at the first byte over the limit.
fn copy_and_hash(
    dir: &Path,
    from: impl Read,
    to: &mut impl Write,
    limit: u64,
    until: Option<Instant>,
) -> Result<(String, u64), CoreError> {
    let mut from = from.take(limit.saturating_add(1));
    let mut piece = vec![0; PIECE];
    let mut hash = Sha256::new();
    let mut size = 0;
    loop {
        in_time(until)?;
        let read = match from.read(&mut piece) {
            Ok(0) => break,
            Ok(read) => read,
            Err(error) if error.kind() == ErrorKind::Interrupted => continue,
            Err(_) => {
                return Err(CoreError::Invalid(
                    "The file couldn't be read to its end, so nothing was saved. Try again.".into(),
                ));
            }
        };
        size += read as u64;
        if size > limit {
            return Err(CoreError::Invalid(format!(
                "That file is too big, so nothing was saved. A file can be {} at most. \
                 Make it smaller, or attach only the part that matters.",
                plain_size(limit)
            )));
        }
        hash.update(&piece[..read]);
        to.write_all(&piece[..read])
            .map_err(|error| write_failed(dir, error))?;
    }
    let sha = hash.finalize().iter().map(|b| format!("{b:02x}")).collect();
    Ok((sha, size))
}

pub(crate) fn write_failed(dir: &Path, error: io::Error) -> CoreError {
    CoreError::Internal(disk_words(dir, &error))
}

/// Makes a folder for the owner alone, whatever the umask says. One that is
/// there already is changed only if others can get into it, and then loses just
/// their access, as the data folder does. Writing its mode back otherwise could
/// undo what another save is just correcting.
pub(crate) fn make_folder(dir: &Path, path: &Path) -> Result<(), CoreError> {
    let failed = |error| write_failed(dir, error);
    let made = match DirBuilder::new().mode(0o700).create(path) {
        Ok(()) => true,
        Err(error) if error.kind() == ErrorKind::AlreadyExists => false,
        Err(error) => return Err(failed(error)),
    };
    let found = fs::symlink_metadata(path).map_err(failed)?;
    real_folder(dir, path, &found)?;
    let mode = found.permissions().mode();
    if made || mode & 0o077 != 0 {
        let mode = if made { 0o700 } else { mode & 0o700 };
        fs::set_permissions(path, Permissions::from_mode(mode)).map_err(failed)?;
    }
    Ok(())
}

/// Opens the database, and removes the copies that a crash left unfinished.
/// Removing them is only tidying, so it never decides whether the store opens.
/// But one of them may be what fills the disk, so after a fault of that kind
/// they go first, and if that took something away, opening is tried once more.
/// Otherwise trying again could only repeat what failed, an upgrade and the copy
/// kept before it included.
///
/// A newer version's database is refused another way, so with room on the disk
/// nothing of that version's is touched. On a full disk its number can't be read
/// first, so its unfinished copies may be cleared. They are never whole.
pub(crate) fn opened_after_clearing<T>(
    dir: &Path,
    mut open: impl FnMut() -> Result<T, CoreError>,
) -> Result<T, CoreError> {
    let mut opened = open();
    if matches!(opened, Err(CoreError::Internal(_))) && remove_unfinished(dir) {
        opened = open();
    }
    let opened = opened?;
    remove_unfinished(dir);
    Ok(opened)
}

/// The unfinished copies are never whole. Only for while nobody is writing one:
/// in the data folder that is while the store is being opened, because of the
/// lock, and in a backup folder while a backup starts, because one runs at a
/// time. What can't be removed stays: a save into a folder that is closed says
/// so itself. Says whether anything was removed.
pub(crate) fn remove_unfinished(dir: &Path) -> bool {
    let real = |path: &Path| fs::symlink_metadata(path).is_ok_and(|found| found.is_dir());
    let clear = |root: &Path| {
        let files = root.join("files");
        let tmp = files.join("tmp");
        real(&files) && real(&tmp) && remove_named(&tmp, UNFINISHED)
    };
    let mut removed = clear(dir);
    let states = dir.join("states");
    removed |= real(&states) && clear(&states);
    removed
}

/// Removes the files in a folder whose names start like this. Says whether anything was
/// removed.
pub(crate) fn remove_named(folder: &Path, start: &str) -> bool {
    let Ok(entries) = fs::read_dir(folder) else {
        return false;
    };
    let mut removed = false;
    for entry in entries.flatten() {
        let ours = entry
            .file_name()
            .as_encoded_bytes()
            .starts_with(start.as_bytes());
        // Says what the entry itself is, so a link isn't taken for a file.
        if ours && entry.file_type().is_ok_and(|kind| kind.is_file()) {
            // Nothing to do about a failure but to leave it.
            removed |= fs::remove_file(entry.path()).is_ok();
        }
    }
    removed
}

/// When a file was written, in nanoseconds. It tells a file from a later one with the same
/// content, also after the folder was copied to another disk.
fn written(found: &Metadata) -> i64 {
    const SECOND: i64 = 1_000_000_000;
    found.mtime() * SECOND + found.mtime_nsec()
}

/// The same of the file that is kept in a folder with this hash, if there is one.
pub(crate) fn written_at(dir: &Path, sha: &str) -> Option<i64> {
    let found = fs::symlink_metadata(kept_at(dir, sha)?).ok()?;
    Some(written(&found))
}

/// Takes these files away, each only if it is still the one that was written then. Only for
/// while nobody can attach one. If one of them can't go, the others go all the same, and the
/// error comes at the end.
pub(crate) fn take_away<'a>(
    store: &Store,
    files: impl Iterator<Item = (&'a str, i64)>,
    check: BeforePause<'_>,
) -> Result<(), CoreError> {
    let dir = store.dir();
    let failed = |error| write_failed(dir, error);
    let mut folders = BTreeSet::new();
    let mut done = Ok(());
    let mut paused = Ok(());
    for (sha, written) in files {
        // Asked before each: somebody may have just put another folder in the place of this
        // one, and its files are of a database that isn't open here.
        if written_at(dir, sha) != Some(written) || !store.is_in_place() {
            continue;
        }
        let Some(path) = kept_at(dir, sha) else {
            continue;
        };
        if let Err(why) = check() {
            paused = Err(why);
            break;
        }
        match fs::remove_file(&path) {
            Ok(()) => folders.extend(path.parent().map(Path::to_owned)),
            Err(error) => done = done.and(Err(failed(error))),
        }
    }
    // Or a power cut could bring one back.
    for folder in folders {
        done = done.and(sync_folder(&folder).map_err(failed));
    }
    done.and(paused)
}

/// What a kept file belongs to: an attachment, or a chat.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Of {
    Attachment(i64),
    Chat(i64),
}

/// One version of an attachment, or one file that went along in a chat, as a database has
/// it.
pub(crate) struct StoredFile {
    pub of: Of,
    /// An attachment's name. For a file of a chat it is only which chat: its name is the
    /// owner's own, and this one goes into notices.
    pub name: String,
    pub sha: String,
    pub size: u64,
}

/// Each place a database can name a file it keeps. Backups need the rows. To decide
/// what can go we ask for every hash, even one whose owner can't be found.
#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum FileTable {
    Versions,
    Chats,
}

impl FileTable {
    pub(crate) fn names(self) -> (&'static str, &'static str) {
        match self {
            Self::Versions => ("attachment_versions", "versions_by_sha"),
            Self::Chats => ("chat_files", "chat_files_by_sha"),
        }
    }
}

pub(crate) const FILE_TABLES: &[FileTable] = &[FileTable::Versions, FileTable::Chats];

/// Only the first version had no chats. If the table is there, read it even if
/// the version says otherwise. A wrong version must never hide a file.
pub(crate) fn file_tables(
    conn: &Connection,
    version: i64,
) -> rusqlite::Result<&'static [FileTable]> {
    if version == 1 {
        let has_chats: bool = conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE name = ?1)",
            [FileTable::Chats.names().0],
            |row| row.get(0),
        )?;
        if !has_chats {
            return Ok(&[FileTable::Versions]);
        }
    }
    Ok(FILE_TABLES)
}

/// Every version of every attachment and every file of a chat, in the trash or not. A backup
/// needs exactly these. For what may go there is `sent::needed`.
pub(crate) fn files_in_use(conn: &Connection) -> rusqlite::Result<Vec<StoredFile>> {
    let version = conn.query_row("PRAGMA user_version", [], |row| row.get(0))?;
    let mut files = Vec::new();
    for &source in file_tables(conn, version)? {
        let (table, _) = source.names();
        let sql = match source {
            FileTable::Versions => format!(
                "SELECT a.id, v.sha, v.size, a.name
                 FROM {table} v JOIN attachments a ON a.id = v.attachment_id
                 WHERE a.emptied_at IS NULL ORDER BY a.id, v.version"
            ),
            FileTable::Chats => format!(
                "SELECT s.chat_id, f.sha, f.size FROM {table} f JOIN chat_said s ON s.id = f.said_id
                 ORDER BY s.chat_id, f.id"
            ),
        };
        let mut rows = conn.prepare(&sql)?;
        let mut rows = rows.query([])?;
        while let Some(row) = rows.next()? {
            let id = row.get(0)?;
            let (of, name) = match source {
                FileTable::Versions => (Of::Attachment(id), row.get(3)?),
                FileTable::Chats => (Of::Chat(id), file_of_chat(id)),
            };
            files.push(StoredFile {
                of,
                name,
                sha: row.get(1)?,
                // No file has a size below nothing, so this fits none.
                size: u64::try_from(row.get::<_, i64>(2)?).unwrap_or(u64::MAX),
            });
        }
    }
    Ok(files)
}

/// What a file that went along in a chat is called where others than the owner may read.
pub(crate) fn file_of_chat(chat: i64) -> String {
    format!("a file of chat number {chat}")
}

/// The name a file gets: the last part of what was given, so that it can never
/// say where to put anything.
pub(crate) fn file_name(given: &str) -> Result<String, CoreError> {
    let refuse = |why: &str| Err(CoreError::Invalid(why.into()));
    let last = given.rsplit(['/', '\\']).next().unwrap_or(given);
    let name: String = last.trim().nfc().collect();
    // By what shows, so that hidden characters don't make ".." another name.
    if matches!(name_key(&name).as_str(), "" | "." | "..") {
        return refuse("A file needs a name, and \".\" and \"..\" aren't names.");
    }
    if name.len() > NAME_LIMIT {
        return refuse("A file name can be 255 bytes at most. Give the file a shorter one.");
    }
    one_line(&name, "A file name")?;
    if name.chars().any(is_hidden) {
        return refuse(
            "A file name can't contain invisible characters, such as a zero-width space.",
        );
    }
    Ok(name)
}

/// The issue's attachment of this name, leaving out the trash: its number and
/// how it was first spelled.
fn attachment_named(tx: &Tx, issue: i64, name: &str) -> Result<Option<(i64, String)>, CoreError> {
    let wanted = name_key(name);
    let mut statement = tx.conn.prepare(
        "SELECT id, name FROM attachments
         WHERE issue_id = ?1 AND trashed_at IS NULL ORDER BY id",
    )?;
    for row in statement.query_map([issue], |r| Ok((r.get(0)?, r.get::<_, String>(1)?)))? {
        let (id, name) = row?;
        if name_key(&name) == wanted {
            return Ok(Some((id, name)));
        }
    }
    Ok(None)
}

/// Whether this hash has been written down, and always with the size that the
/// file has now.
fn recorded(conn: &Connection, saved: &Saved) -> Result<bool, CoreError> {
    let size = size_column(saved.size);
    Ok(conn.query_row(
        "SELECT coalesce(min(size) = ?2 AND max(size) = ?2, 0)
         FROM (SELECT size FROM attachment_versions WHERE sha = ?1
               UNION ALL SELECT size FROM chat_files WHERE sha = ?1)",
        params![saved.sha, size],
        |r| r.get(0),
    )?)
}

/// A size as the database holds it.
fn size_column(size: u64) -> i64 {
    // No file is near too big for this.
    i64::try_from(size).unwrap_or(i64::MAX)
}

/// Adds the file as the newest version under this name. If the newest version
/// holds this already, nothing changes.
fn add_version(
    tx: &Tx,
    dir: &Path,
    issue: i64,
    name: &str,
    saved: &Saved,
    from: Option<&str>,
) -> Result<Attached, CoreError> {
    let (id, name, version) = match attachment_named(tx, issue, name)? {
        Some((id, first)) => {
            let newest: Option<(u32, String)> = tx
                .conn
                .query_row(
                    "SELECT version, sha FROM attachment_versions
                     WHERE attachment_id = ?1 ORDER BY version DESC LIMIT 1",
                    [id],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?;
            if let Some((version, sha)) = &newest
                && *sha == saved.sha
            {
                let (version, name) = (*version, first);
                return Ok(Attached {
                    id,
                    version,
                    name,
                    outside: name_from_outside(tx.conn, id)?,
                });
            }
            (id, first, newest.map_or(1, |(version, _)| version + 1))
        }
        None => {
            tx.conn.execute(
                "INSERT INTO attachments(issue_id, name) VALUES(?1, ?2)",
                params![issue, name],
            )?;
            let id = tx.conn.last_insert_rowid();
            // A file is found by its name, which stays as it was first spelled.
            search::add_file(tx.conn, id, name)?;
            (id, name.to_owned(), 1)
        }
    };
    is_named_from_now(tx, dir, &saved.sha)?;
    let size = size_column(saved.size);
    tx.conn.execute(
        "INSERT INTO attachment_versions(attachment_id, version, sha, size, author, at)
         VALUES(?1, ?2, ?3, ?4, ?5, ?6)",
        params![id, version, saved.sha, size, tx.ctx.actor.author()?, tx.now],
    )?;
    touch(tx, issue)?;
    let mut after = json!({ "attachment": id, "name": name, "version": version, "sha": saved.sha });
    if let Some(from) = from {
        after["from"] = json!(from);
    }
    tx.event("attachment.add", Some(issue), Value::Null, after)?;
    Ok(Attached {
        id,
        version,
        name,
        outside: name_from_outside(tx.conn, id)?,
    })
}

// Even a new version keeps the name that came with the first one.
fn name_from_outside(conn: &Connection, id: i64) -> Result<bool, CoreError> {
    let sql = format!(
        "SELECT {} FROM attachments WHERE id = ?1",
        crate::views::file_is_outside("attachments")
    );
    Ok(conn.prepare_cached(&sql)?.query_row([id], |r| r.get(0))?)
}

/// A size as a person says it, to one decimal at most.
pub fn plain_size(bytes: u64) -> String {
    if bytes < 1024 {
        let s = if bytes == 1 { "" } else { "s" };
        return format!("{bytes} byte{s}");
    }
    let mut unit = 1024;
    let mut name = "KB";
    let tenths = |unit: u64| bytes.saturating_mul(10).saturating_add(unit / 2) / unit;
    for larger in ["MB", "GB"] {
        // What would round to 1024 is one of the next unit up.
        if tenths(unit) < 10_240 {
            break;
        }
        unit *= 1024;
        name = larger;
    }
    let (whole, tenth) = (tenths(unit) / 10, tenths(unit) % 10);
    if tenth == 0 {
        format!("{whole} {name}")
    } else {
        format!("{whole}.{tenth} {name}")
    }
}

#[cfg(test)]
#[path = "files_tests.rs"]
mod files_tests;
