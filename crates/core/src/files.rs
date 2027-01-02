//! Attachments. What is in a file is kept once, under the hash of it, and an
//! issue's attachments are names for such files, with their versions.

mod text;
pub(crate) use text::folder_text;

use std::collections::{BTreeSet, HashMap};
use std::fs::{self, DirBuilder, File, Metadata, Permissions};
use std::io::{self, ErrorKind, Read, Seek, Write};
use std::os::unix::fs::{DirBuilderExt, MetadataExt, PermissionsExt};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};
use std::time::SystemTime;

use nonlinear_wire::{MAX_FILE, is_hidden, name_key};
use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tempfile::{Builder, NamedTempFile};
use unicode_normalization::UnicodeNormalization;

use crate::access::find_to_change;
use crate::disk::wait_for_the_disk;
use crate::error::{about_path, disk_words};
use crate::file_states::{Kept, SaveLimit, StateLeftOut, StateSave};
use crate::issues::{Found, find_issue, issue_name, one_line, touch};
use crate::prefs::files_in_drafts;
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
/// Folder inside `files/` where replaced damaged files are kept.
const DAMAGED_FOLDER: &str = "damaged";

/// Where a kept file is on disk, along with the hash of what is actually in it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BlobAt {
    pub path: PathBuf,
    pub sha: String,
    pub damaged: bool,
}

/// What happened when a backup tried to put a live file back.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum PutBack {
    /// Somebody else put it back while the backup was waiting.
    Whole,
    /// The live database no longer names this file (e.g. removed for good).
    Unneeded,
    /// Replaced a damaged live file after setting it aside in `files/damaged`.
    Replaced,
    /// Restored a missing live file.
    Restored,
}

/// Why a live file couldn't be put back from a backup.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum PutBackWhy {
    Link,
    NotAFolder,
    NotAFile,
    DiskFull,
    SecondUnavailable,
    FirstUnavailable,
    Note,
    CantWrite,
    Stopped,
}

impl PutBackWhy {
    pub(crate) fn from_core_error(error: &CoreError) -> PutBackWhy {
        match error {
            CoreError::Stopping | CoreError::GoingBack => PutBackWhy::Stopped,
            CoreError::NotFolder { link: true, .. } => PutBackWhy::Link,
            CoreError::NotFolder { link: false, .. } => PutBackWhy::NotAFolder,
            CoreError::Internal(message) if message == crate::error::DISK_FULL => {
                PutBackWhy::DiskFull
            }
            _ => PutBackWhy::CantWrite,
        }
    }

    pub(crate) fn advice(self) -> &'static str {
        match self {
            PutBackWhy::Link => {
                "Keep the backup. Something in \"files\" is a link, and Nonlinear doesn't replace \
                 or follow links. Move the real folder or file back into place, then back up again."
            }
            PutBackWhy::NotAFolder => {
                "Keep the backup. A folder inside \"files\" isn't a folder. Move what is in its \
                 place somewhere else, then back up again."
            }
            PutBackWhy::NotAFile => {
                "Keep the backup. Something that isn't an ordinary file is in \"files\" where an \
                 attached file belongs. Move it out of the way, then back up again."
            }
            PutBackWhy::DiskFull => {
                "Keep the backup. Free up some space on the disk, then back up again."
            }
            PutBackWhy::SecondUnavailable => {
                "Keep the backup. Connect the disk with your second backups, then back up again."
            }
            PutBackWhy::FirstUnavailable => {
                "Keep the backup. Check that you're allowed to read the folder \"backups\", then \
                 back up again."
            }
            PutBackWhy::Note => {
                "Keep the backup. Nonlinear couldn't save a note in the database. Check that \
                 there's room on the disk, then back up again."
            }
            PutBackWhy::CantWrite | PutBackWhy::Stopped => {
                crate::backup_notices::NOT_PUT_BACK.advice
            }
        }
    }
}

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
        let named = file_name(name);
        if let Ok(name_on_disk) = &named
            && matches!(ctx.actor, Actor::Crew(_))
            && !self.has_answered(ctx)?
            && let Some((file, version)) = self.last_file_read(ctx, issue, name_on_disk)?
        {
            return self.attach_after_read(ctx, (issue, name, sha, from), file, version);
        }
        self.attach_as(
            ctx,
            "attach",
            &(issue, name, sha, from),
            (issue, sha, from),
            None,
            |tx, on| under_name(tx, on.id, named?),
        )
    }

    /// The same as the newest version of one file, by its number: another one on the issue can
    /// have the same name. If that file is in the trash or gone, this is refused, and nothing
    /// new comes of it.
    pub fn attach_to(
        &self,
        ctx: &Ctx,
        issue: &str,
        file: i64,
        sha: &str,
        from: Option<&str>,
    ) -> Result<Attached, CoreError> {
        self.attach_as(
            ctx,
            "attach",
            &(issue, file, sha, from),
            (issue, sha, from),
            None,
            |tx, on| by_number(tx, on, file),
        )
    }

    /// `asked` is all that was asked for, by which a repeated request is known. `under` finds
    /// where it goes.
    fn attach_as(
        &self,
        ctx: &Ctx,
        call: &str,
        asked: &impl Serialize,
        (issue, sha, from): (&str, &str, Option<&str>),
        joined_with: Option<u32>,
        under: impl FnOnce(&Tx, &Found) -> Result<Under, CoreError>,
    ) -> Result<Attached, CoreError> {
        may_attach(ctx)?;
        let fits = at_most_if_any(PATH, from, "The path of a file", "Move it somewhere else.");
        // Before the change, which makes everyone else wait.
        let checked = self.checked(sha);
        let attached = self.write_naming(ctx, call, asked, &[sha], |tx| {
            fits?;
            let issue = find_to_change(tx, issue)?;
            let under = under(tx, &issue)?;
            let saved = whole(tx.conn, self.dir(), sha, checked)?;
            let mut added = add_version(tx, self.dir(), On::Issue(issue.id), under, &saved, from)?;
            added.joined_with = joined_with;
            Ok(added)
        })?;
        // Whoever attaches the newest version once more changes nothing, but has sent it again. It
        // is attached whatever comes of this. A note that stays goes a day later.
        let _ = self.without_history(|tx| is_attached(tx, sha));
        Ok(attached)
    }

    /// Puts what a program printed on an issue: a file marked as from outside, and the owner's own
    /// words beside it, in one change. The words of the program are in the file alone, because a
    /// comment of the owner's counts as theirs.
    pub fn attach_printed(
        &self,
        ctx: &Ctx,
        issue: &str,
        name: &str,
        printed: &str,
        say: &str,
    ) -> Result<i64, CoreError> {
        if ctx.actor != crate::Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can send command output to an issue.".into(),
            ));
        }
        let (sha, _) = self.save_for_issue(ctx, printed.as_bytes())?;
        let checked = self.checked(&sha);
        let name = file_name(name)?;
        let asked = (issue, &name, &sha, say);
        let comment = self.write_naming(ctx, "attach_printed", &asked, &[&sha], |tx| {
            let issue = find_to_change(tx, issue)?;
            let saved = whole(tx.conn, self.dir(), &sha, checked)?;
            let under = under_name(tx, issue.id, name.clone())?;
            let added = add_version(tx, self.dir(), On::Issue(issue.id), under, &saved, None)?;
            tx.conn.execute(
                "UPDATE attachments SET outside = 1 WHERE id = ?1",
                [added.id],
            )?;
            crate::issues::said_in_comment(tx, &issue, say)
        })?;
        let _ = self.without_history(|tx| is_attached(tx, &sha));
        Ok(comment)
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
        let checked = saved.checked_size(self.dir())?;
        if checked.is_none() {
            self.note_doubted(&saved.sha);
        }
        Ok(checked)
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
        let owner = Ctx {
            actor: Actor::Owner,
            session: None,
            request_id: None,
        };
        self.attached_file_for(&owner, id, version)
    }

    /// The same for this caller: a file of a page only with a page that they may read.
    pub fn attached_file_for(
        &self,
        ctx: &Ctx,
        id: i64,
        version: Option<u32>,
    ) -> Result<AttachedFile, CoreError> {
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
            let (issue, page) = match issue {
                Some(issue) => {
                    let issue = issue_name(conn, issue)?;
                    // Refuses an issue in the trash in its own words.
                    find_issue(conn, &issue)?;
                    (issue, None)
                }
                None => {
                    let page = crate::pages::readable_with(conn, ctx, id, self.now())?;
                    (String::new(), Some(page.ok_or_else(unknown)?))
                }
            };
            if removed {
                return Err(CoreError::NotFound(format!(
                    "File number {id} was permanently removed."
                )));
            }
            if trashed {
                return Err(CoreError::NotFound(format!(
                    "File number {id} is in Trash."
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
                page,
                name,
                version,
                newest,
                size: size.unsigned_abs(),
                sha,
            })
        })
    }

    /// Outside the window a file needs a live issue the caller can see, or
    /// a receipt for an issue upload. The window never gets such receipts.
    /// A file of a page needs a page that shows it and that the caller can read.
    pub fn outside_chats(&self, ctx: &Ctx, sha: &str, attaching: bool) -> Result<(), CoreError> {
        check_hash(sha)?;
        let sha = sha.to_ascii_lowercase();
        let actor = ctx.actor;
        let crew = match actor {
            Actor::Crew(id) => Some(id),
            _ => None,
        };
        let sender = match actor {
            Actor::ReadOnly if !attaching => None,
            _ => Some(actor.author()?),
        };
        let since = self.now() - crate::sent::UNATTACHED;
        self.read(|conn| {
            // A chat may have taken the same bytes since the upload. The
            // sender can still attach them even after the pending note goes.
            let sql = format!(
                "SELECT EXISTS(
                SELECT 1 FROM attachment_versions v JOIN attachments a ON a.id=v.attachment_id
                JOIN issues i ON i.id=a.issue_id JOIN teams t ON t.id=i.team_id
                WHERE v.sha=?1 AND a.trashed_at IS NULL AND i.trashed_at IS NULL AND t.trashed_at IS NULL
                  AND ({} OR EXISTS(SELECT 1 FROM claims c WHERE c.issue_id=i.id
                       AND c.crew_id=?2 AND c.ended_at IS NULL)))
                OR (EXISTS(SELECT 1 FROM file_senders WHERE sha=?1 AND (sender=?3 OR ?3 IS NULL) AND at>?4)
                    AND (?5 OR EXISTS(SELECT 1 FROM sent_files WHERE sha=?1)))",
                crate::views::VISIBLE_TEAMS,
            );
            let allowed: bool = conn.query_row(
                &sql,
                params![sha, crew, sender, since, attaching],
                |r| r.get(0),
            )?;
            if !allowed && !crate::pages::readable_by_hash(conn, ctx, &sha, self.now())? {
                return Err(missing_file());
            }
            Ok(())
        })
    }

    /// Where the saved file with this hash is.
    pub fn blob_path(&self, sha: &str) -> Result<PathBuf, CoreError> {
        self.blob_for(Actor::System, sha, false)
            .map(|blob| blob.path)
    }

    /// Where the saved file with this hash is, for this caller. A damaged file is noted so the
    /// next backup reads it whole; the owner may ask for it `as_it_is`, while agents only hear
    /// that it is damaged.
    pub fn blob_for(&self, actor: Actor, sha: &str, as_it_is: bool) -> Result<BlobAt, CoreError> {
        match saved(self.dir(), sha) {
            Ok(saved) => {
                let seen = stamp(&saved.found);
                let known = self.checked_downloads().get(&saved.sha) == Some(&seen);
                let actual = if known {
                    saved.sha.clone()
                } else {
                    let (actual, _) = saved.actual_sha(self.dir(), &|| Ok(()))?;
                    // Don't remember a check against a name that changed during the read.
                    if actual == saved.sha
                        && look(self.dir(), &saved.path)?.is_some_and(|now| stamp(&now) == seen)
                    {
                        self.checked_downloads().insert(saved.sha.clone(), seen);
                    }
                    actual
                };
                if actual == saved.sha {
                    return Ok(BlobAt {
                        path: saved.path,
                        sha: actual,
                        damaged: false,
                    });
                }
                self.note_doubted(&saved.sha);
                if actor == Actor::Owner && as_it_is {
                    Ok(BlobAt {
                        path: saved.path,
                        sha: actual,
                        damaged: true,
                    })
                } else if actor == Actor::Owner {
                    Err(CoreError::DamagedFile(
                        "This file is damaged. The next backup will look for a good copy. \
                         On the file’s page, you can save a copy as it is or show it in Finder."
                            .into(),
                    ))
                } else {
                    Err(CoreError::Invalid(
                        "This file is damaged. The next backup will look for a good copy. \
                         Tell the owner if the file is still damaged then."
                            .into(),
                    ))
                }
            }
            Err(CoreError::NotFound(_))
                if self
                    .read(|conn| Ok(crate::sent::is_named(conn, &sha.to_ascii_lowercase())?))? =>
            {
                let message = if actor == Actor::Owner {
                    "This file is missing from the data folder. The next backup will look for a \
                     good copy."
                } else {
                    "This file is missing from the data folder. The next backup will look for a \
                     good copy. Tell the owner if the file is still missing then."
                };
                Err(CoreError::NotFound(message.into()))
            }
            Err(error) => Err(error),
        }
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
        let under = under_name(tx, issue, name)?;
        add_version(tx, &self.dir, On::Issue(issue), under, &saved, None).map(drop)
    }
}

/// Refuses whoever may not put files in, whether by saving or attaching.
pub(crate) fn may_attach(ctx: &Ctx) -> Result<(), CoreError> {
    if ctx.actor == Actor::System {
        return Err(CoreError::Forbidden(
            "Only the owner or an agent can save or attach a file. Leave it for one of them."
                .into(),
        ));
    }
    // Refuses anyone who may only look.
    ctx.actor.author().map(drop)
}

/// Size, time of the last write and file number on this disk.
pub(crate) type Stamp = (u64, i64, u64);

fn stamp(found: &Metadata) -> Stamp {
    (found.len(), written(found), found.ino())
}

/// A file that is kept.
pub(crate) struct Saved {
    /// In lowercase, as it is stored.
    sha: String,
    found: Metadata,
    path: PathBuf,
}

impl Saved {
    fn actual_sha(&self, dir: &Path, check: BeforePause<'_>) -> Result<(String, u64), CoreError> {
        let file = File::open(&self.path).map_err(|_| cant_look(dir))?;
        copy_and_hash(dir, file, &mut io::sink(), u64::MAX, check)
    }

    fn checked_size(&self, dir: &Path) -> Result<Option<u64>, CoreError> {
        let (sha, size) = self.actual_sha(dir, &|| Ok(()))?;
        Ok((sha == self.sha).then_some(size))
    }

    fn is_whole(&self, dir: &Path) -> bool {
        self.checked_size(dir).is_ok_and(|size| size.is_some())
    }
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

fn check_hash(sha: &str) -> Result<(), CoreError> {
    if sha.len() != 64 || !sha.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(CoreError::Invalid(
            "That isn't a file's hash. A hash is the 64 characters, 0 to 9 and a to f, that \
             saving the file gave back."
                .into(),
        ));
    }
    Ok(())
}

/// Verify the open attachment on the reader thread, including a stop between chunks.
pub(crate) fn for_pdf(dir: &Path, sha: &str, check: BeforePause<'_>) -> Option<File> {
    let saved = saved(dir, sha).ok()?;
    let mut file = File::open(&saved.path).ok()?;
    let (actual, _) = copy_and_hash(dir, &file, &mut io::sink(), MAX_FILE, check).ok()?;
    if actual != saved.sha {
        return None;
    }
    file.rewind().ok()?;
    Some(file)
}

fn saved(dir: &Path, sha: &str) -> Result<Saved, CoreError> {
    // Checked before it becomes part of a path.
    check_hash(sha)?;
    let sha = sha.to_ascii_lowercase();
    let (folder, path) = place(dir, &sha);
    // No link is followed, in the file's place or on the way to it: it could
    // lead anywhere.
    for folder in [dir.join("files"), folder] {
        let found = look(dir, &folder)?.ok_or_else(missing_file)?;
        real_folder(dir, &folder, &found)?;
    }
    match look(dir, &path)? {
        Some(found) if found.is_file() => Ok(Saved { sha, found, path }),
        _ => Err(missing_file()),
    }
}

/// The kept file with this hash, refused if it is missing, or damaged. `checked` is what
/// `Store::checked` said about it before the change.
pub(crate) fn whole(
    conn: &Connection,
    dir: &Path,
    sha: &str,
    checked: Result<Option<u64>, CoreError>,
) -> Result<Saved, CoreError> {
    let saved = saved(dir, sha)?;
    // What is written down about a file is never edited, so a wrong size would stay for good.
    if !recorded(conn, &saved)? && checked? != Some(saved.found.len()) {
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
    Ok((saved.sha, saved.found.len()))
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
    Err(CoreError::NotFolder {
        link: found.is_symlink(),
        message: about_path(
            &format!(
                "Nonlinear keeps files only in real folders, and \"{name}\" in the folder below {what}"
            ),
            dir,
        ),
    })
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
    let (copy, sha, size) = unfinished(dir, from, limit, &|| Ok(()))?;
    // A crash in an earlier one left nothing in here to be wrong.
    let _one_at_a_time = naming.lock().unwrap_or_else(PoisonError::into_inner);
    is_later_than_the_one_there(copy.path(), dir, &sha)?;
    let found = copy.as_file().metadata();
    if let Some(time) = note(&sha, written(&found.map_err(|e| write_failed(dir, e))?))? {
        set_time(copy.path(), time).map_err(|e| write_failed(dir, e))?;
    }
    finish(dir, copy, &sha, &|| Ok(()))?;
    Ok((sha, size))
}

/// Copies the kept file with this hash from the files in one folder to those in
/// another. Says no, and keeps nothing, if it is missing or damaged where it
/// comes from. If the folder there can't be looked into, or is a link, that goes
/// for all of its files.
pub(crate) fn copy_kept(from: &Path, to: &Path, sha: &str) -> Result<bool, CoreError> {
    copy_kept_while(from, to, sha, &|| Ok(()))
}

pub(crate) fn copy_kept_while(
    from: &Path,
    to: &Path,
    sha: &str,
    check: BeforePause<'_>,
) -> Result<bool, CoreError> {
    let Some(copy) = checked_copy(from, to, sha, check)? else {
        return Ok(false);
    };
    finish(to, copy, &sha.to_ascii_lowercase(), check)?;
    Ok(true)
}

/// A replacement is checked before anything happens to the old file.
pub(crate) fn checked_copy(
    from: &Path,
    to: &Path,
    sha: &str,
    check: BeforePause<'_>,
) -> Result<Option<NamedTempFile>, CoreError> {
    let Ok(source) = saved(from, sha) else {
        return Ok(None);
    };
    let Ok(file) = File::open(&source.path) else {
        return Ok(None);
    };
    let (mut copy, found, _) = unfinished(to, UntilTrouble(file), u64::MAX, check)?;
    if found != source.sha {
        still_ours(&mut copy, check)?;
        return Ok(None);
    }
    Ok(Some(copy))
}

impl Store {
    /// Keep a damaged file under another name before the good copy takes its place.
    /// If that cannot be done, leave it where it is. Never follow or replace a link,
    /// and never bring back a file the live database no longer names.
    pub(crate) fn put_file_back(
        &self,
        copy: NamedTempFile,
        sha: &str,
        seen: Option<Stamp>,
    ) -> Result<PutBack, PutBackWhy> {
        let dir = self.dir();
        let sha = sha.to_ascii_lowercase();
        let sha = sha.as_str();
        let mut waiting = Some(copy);
        let _alone = self.naming.lock().unwrap_or_else(PoisonError::into_inner);
        // A second upload may have replaced it since the check. Nobody can send
        // another now, and the writer stays free while we read the changed file.
        let whole = self.may_go_on()
            && !self.is_going_back()
            && saved(dir, sha)
                .is_ok_and(|file| Some(stamp(&file.found)) != seen && file.is_whole(dir));
        let outcome = self.while_nobody_writes(|conn| {
            if !self.may_go_on() || self.is_going_back() {
                return Ok(Err(PutBackWhy::Stopped));
            }
            // A new issue that isn't filed yet has its files only in its draft.
            if !crate::sent::is_named(conn, sha)?
                && files_in_drafts(conn, "prefs")?.get(sha) != Some(&true)
            {
                return Ok(Ok(PutBack::Unneeded));
            }
            if whole {
                return Ok(Ok(PutBack::Whole));
            }
            let (folder, path) = place(dir, sha);
            if let Err(error) = make_folder(dir, &folder) {
                return Ok(Err(PutBackWhy::from_core_error(&error)));
            }
            let old = match look(dir, &path) {
                Ok(old) => old,
                Err(error) => return Ok(Err(PutBackWhy::from_core_error(&error))),
            };
            if let Some(found) = &old {
                if found.is_symlink() {
                    return Ok(Err(PutBackWhy::Link));
                }
                if !found.is_file() {
                    return Ok(Err(PutBackWhy::NotAFile));
                }
            }
            if let Some(copy) = waiting.take() {
                let check = &|| self.still_in_place();
                let result = if old.is_some() {
                    replace_damaged(dir, copy, sha, check, &sync_folder)
                        .and_then(|()| sync_name(dir, &folder, check))
                } else {
                    finish(dir, copy, sha, check)
                };
                if let Err(error) = result {
                    return Ok(Err(PutBackWhy::from_core_error(&error)));
                }
            }
            Ok(Ok(if old.is_some() {
                PutBack::Replaced
            } else {
                PutBack::Restored
            }))
        });
        // Either lock could have kept us waiting until the folder changed hands.
        if let Some(mut copy) = waiting {
            copy.disable_cleanup(!self.may_go_on());
        }
        match outcome {
            Ok(result) => result,
            Err(error) => Err(PutBackWhy::from_core_error(&error)),
        }
    }
}

/// Keep the old bytes even if the replacement itself turns out to be damaged.
fn replace_damaged(
    dir: &Path,
    mut copy: NamedTempFile,
    sha: &str,
    check: BeforePause<'_>,
    sync: &dyn Fn(&Path) -> io::Result<()>,
) -> Result<(), CoreError> {
    let (folder, path) = place(dir, sha);
    let aside = dir.join("files").join(DAMAGED_FOLDER);
    let dest = aside.join(format!("{sha}-{}", crate::backup_make::random_ending()?));
    still_ours(&mut copy, check)?;
    let made = make_folder(dir, &aside);
    still_ours(&mut copy, check)?;
    made?;
    let saved = set_aside_with(dir, &path, &aside, &dest, sync, |from, to| {
        fs::hard_link(from, to)
    });
    still_ours(&mut copy, check)?;
    saved?;
    let result = give_name(dir, copy, sha, check);
    if result.is_err() && check().is_ok() {
        back_from_aside(&path, &dest);
        let _ = sync(&folder);
        let _ = sync(&aside);
    }
    result
}

/// Takes back that a damaged file was set aside, because the good one didn't get its name.
/// Otherwise each backup would leave one more copy. If the good one has the name after all, and
/// only what came after that went wrong, the old copy is the last one and stays.
fn back_from_aside(path: &Path, dest: &Path) {
    let found = |path: &Path| fs::symlink_metadata(path).map(|found| (found.dev(), found.ino()));
    match (found(path), found(dest)) {
        // Two names of one file.
        (Ok(here), Ok(there)) if here == there => {
            let _ = fs::remove_file(dest);
        }
        (Err(error), Ok(_)) if error.kind() == ErrorKind::NotFound => {
            let _ = fs::rename(dest, path);
        }
        _ => {}
    }
}

/// Moves or links a damaged file into `files/damaged`. Uses a hard link where supported so the
/// old file stays in place until the new one replaces it atomically, and falls back to renaming
/// on disks without hard links (such as ExFAT). Returns `true` if it renamed.
fn set_aside_with(
    dir: &Path,
    path: &Path,
    aside: &Path,
    dest: &Path,
    sync_folder: &dyn Fn(&Path) -> io::Result<()>,
    link: impl FnOnce(&Path, &Path) -> io::Result<()>,
) -> Result<bool, CoreError> {
    let failed = |error| write_failed(dir, error);
    let renamed = match link(path, dest) {
        Ok(()) => false,
        Err(error) if error.kind() == ErrorKind::Unsupported => {
            if look(dir, dest)?.is_some() {
                return Err(failed(ErrorKind::AlreadyExists.into()));
            }
            fs::rename(path, dest).map_err(failed)?;
            true
        }
        Err(error) => return Err(failed(error)),
    };
    let sync = || {
        if renamed && let Some(parent) = path.parent() {
            sync_folder(parent)?;
        }
        sync_folder(aside)?;
        sync_folder(&dir.join("files"))
    };
    if let Err(error) = sync() {
        back_from_aside(path, dest);
        return Err(failed(error));
    }
    Ok(renamed)
}

/// The hash in the name of an old copy in `files/damaged`, if it is one.
fn damaged_name(name: &std::ffi::OsStr) -> Option<&str> {
    let (sha, ending) = name.to_str()?.split_once('-')?;
    let is_hex = |text: &str| text.bytes().all(|b| b.is_ascii_hexdigit());
    (sha.len() == 64 && is_hex(sha) && ending.len() == 8 && is_hex(ending)).then_some(sha)
}

/// The hashes of all that `files/damaged` holds old copies of. Fails if the folder is a link or
/// can't be read, so emptying never reports finished while a copy may remain.
pub(crate) fn damaged_copies(dir: &Path) -> Result<BTreeSet<String>, CoreError> {
    let files = dir.join("files");
    let aside = files.join(DAMAGED_FOLDER);
    for folder in [&files, &aside] {
        let Some(found) = look(dir, folder)? else {
            return Ok(BTreeSet::new());
        };
        real_folder(dir, folder, &found)?;
    }
    let mut all = BTreeSet::new();
    for entry in fs::read_dir(&aside).map_err(|_| cant_look(dir))? {
        let entry = entry.map_err(|_| cant_look(dir))?;
        if entry.file_type().map_err(|_| cant_look(dir))?.is_file()
            && let Some(sha) = damaged_name(&entry.file_name())
        {
            all.insert(sha.to_owned());
        }
    }
    Ok(all)
}

/// Whether the folder of the attached files can be looked into. One that isn't there at all is
/// made again, so nothing is wrong with that.
pub(crate) fn can_be_looked_into(dir: &Path) -> bool {
    let files = dir.join("files");
    match look(dir, &files) {
        Ok(None) => true,
        Ok(Some(found)) => real_folder(dir, &files, &found).is_ok() && fs::read_dir(&files).is_ok(),
        Err(_) => false,
    }
}

/// Takes away the set-aside copies in `files/damaged` for these hashes, and only those.
/// Only for while nobody writes.
pub(crate) fn take_away_damaged<'a>(
    store: &Store,
    shas: impl Iterator<Item = &'a str>,
    check: BeforePause<'_>,
) -> Result<(), CoreError> {
    let shas: BTreeSet<String> = shas.map(str::to_ascii_lowercase).collect();
    if shas.is_empty() {
        return Ok(());
    }
    let dir = store.dir();
    let failed = |error| write_failed(dir, error);
    let files = dir.join("files");
    let aside = files.join(DAMAGED_FOLDER);
    for folder in [&files, &aside] {
        let Some(found) = look(dir, folder)? else {
            return Ok(());
        };
        real_folder(dir, folder, &found)?;
    }
    let entries = fs::read_dir(&aside).map_err(|_| cant_look(dir))?;
    let mut removed = false;
    let mut done = Ok(());
    for entry in entries {
        let entry = match entry {
            Ok(entry) => entry,
            Err(_) => {
                done = done.and(Err(cant_look(dir)));
                continue;
            }
        };
        if !store.is_in_place() {
            break;
        }
        let name = entry.file_name();
        let matches = damaged_name(&name).is_some_and(|sha| shas.contains(sha));
        if matches && entry.file_type().is_ok_and(|kind| kind.is_file()) {
            if let Err(why) = check() {
                done = done.and(Err(why));
                break;
            }
            match fs::remove_file(entry.path()) {
                Ok(()) => {
                    removed = true;
                    crate::backup_let_go::take_the_macs_own(&entry.path(), &|| store.may_go_on());
                }
                Err(error) => done = done.and(Err(failed(error))),
            }
        }
    }
    if removed {
        done = done.and(sync_folder(&aside).map_err(failed));
    }
    done
}

/// Where the files in a folder have the one with this hash, if they do. No link
/// is followed to it, and whatever isn't a hash is never made into a path.
pub(crate) fn kept_at(dir: &Path, sha: &str) -> Option<PathBuf> {
    kept_of_size(dir, sha, None)
}

/// Whether the files in a folder have one with this hash, of the size it should
/// be, if that is known. Reading all of them each time would take too long.
pub(crate) fn is_kept(dir: &Path, sha: &str, size: Option<u64>) -> bool {
    kept_of_size(dir, sha, size).is_some()
}

pub(crate) fn kept_of_size(dir: &Path, sha: &str, size: Option<u64>) -> Option<PathBuf> {
    let file = saved(dir, sha).ok()?;
    size.is_none_or(|n| n == file.found.len())
        .then_some(file.path)
}

/// Count the copies here and return only the names still needed elsewhere.
/// At 50,000 files, looking up both folders anew for each name took too long.
pub(crate) fn missing_from<'a>(
    dir: &Path,
    files: impl Iterator<Item = (&'a str, u64)>,
    bytes: &mut u64,
    limit: SaveLimit<'_>,
) -> Result<Vec<(&'a str, u64)>, CoreError> {
    use rustix::fs::{AtFlags, FileType, Mode, OFlags, open, openat, statat};
    let flags = OFlags::RDONLY | OFlags::DIRECTORY | OFlags::NOFOLLOW | OFlags::CLOEXEC;
    let top = open(dir, flags, Mode::empty())
        .and_then(|root| openat(root, "files", flags, Mode::empty()));
    let mut parts = HashMap::new();
    let mut missing = Vec::new();
    for (sha, size) in files {
        limit.check()?;
        if top.is_err() || crate::backup_needs::hash_named(sha).is_none() {
            missing.push((sha, size));
            continue;
        }
        parts
            .entry(&sha[..2])
            .or_insert_with(Vec::new)
            .push((sha, size));
    }
    let Ok(top) = top else { return Ok(missing) };
    for (name, part) in parts {
        limit.check()?;
        let Ok(folder) = openat(&top, name, flags, Mode::empty()) else {
            missing.extend(part);
            continue;
        };
        for (sha, size) in part {
            limit.check()?;
            if statat(&folder, sha, AtFlags::SYMLINK_NOFOLLOW).is_ok_and(|info| {
                FileType::from_raw_mode(info.st_mode) == FileType::RegularFile
                    && info.st_size as u64 == size
            }) {
                *bytes = bytes.saturating_add(size);
            } else {
                missing.push((sha, size));
            }
        }
    }
    Ok(missing)
}

/// Whether the files in a folder have one with this hash, and what is in it still
/// fits. Reads all of it.
pub(crate) fn is_whole(dir: &Path, sha: &str) -> bool {
    check_kept(dir, sha).is_ok()
}

/// On a failed check, remember which file we looked at, if there was one.
pub(crate) fn check_kept(dir: &Path, sha: &str) -> Result<(), Option<Stamp>> {
    let file = saved(dir, sha).map_err(|_| None)?;
    if file.is_whole(dir) {
        Ok(())
    } else {
        Err(Some(stamp(&file.found)))
    }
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

fn temporary_folder(dir: &Path, check: BeforePause<'_>) -> Result<PathBuf, CoreError> {
    let files = dir.join("files");
    let tmp = files.join("tmp");
    check()?;
    make_folder(dir, &files)?;
    check()?;
    make_folder(dir, &tmp)?;
    check()?;
    Ok(tmp)
}

/// Copies into a new file beside the others, with its hash and size.
/// Only remove an unfinished copy while the folder is still ours.
pub(crate) fn unfinished(
    dir: &Path,
    from: impl Read,
    limit: u64,
    check: BeforePause<'_>,
) -> Result<(NamedTempFile, String, u64), CoreError> {
    let (mut copy, sha, size) = unflushed(dir, from, limit, check)?;
    let waited = wait_for_the_disk(copy.as_file());
    still_ours(&mut copy, check)?;
    waited.map_err(|e| write_failed(dir, e))?;
    Ok((copy, sha, size))
}

fn unflushed(
    dir: &Path,
    from: impl Read,
    limit: u64,
    check: BeforePause<'_>,
) -> Result<(NamedTempFile, String, u64), CoreError> {
    let copy = temporary_file(dir, check)?;
    write_copy(dir, copy, from, limit, check)
}

fn temporary_file(dir: &Path, check: BeforePause<'_>) -> Result<NamedTempFile, CoreError> {
    let failed = |error| write_failed(dir, error);
    let tmp = temporary_folder(dir, check)?;
    let mut copy = Builder::new()
        .prefix(UNFINISHED)
        .tempfile_in(&tmp)
        .map_err(failed)?;
    still_ours(&mut copy, check)?;
    // Set here because the umask has a say in what a new file gets.
    let permissions = copy
        .as_file()
        .set_permissions(Permissions::from_mode(0o600));
    still_ours(&mut copy, check)?;
    permissions.map_err(failed)?;
    Ok(copy)
}

fn write_copy(
    dir: &Path,
    mut copy: NamedTempFile,
    from: impl Read,
    limit: u64,
    check: BeforePause<'_>,
) -> Result<(NamedTempFile, String, u64), CoreError> {
    let copied = copy_and_hash(dir, from, copy.as_file_mut(), limit, check);
    still_ours(&mut copy, check)?;
    let (sha, size) = copied?;
    Ok((copy, sha, size))
}

impl StateSave<'_> {
    /// The server opens the source without following any link. Keep using
    /// that handle even if somebody replaces the name during the copy.
    pub fn keep_file(
        &mut self,
        source: &mut File,
        limit: u64,
        copies: Option<u32>,
    ) -> Result<Kept, CoreError> {
        let check = &self.check;
        let naming = self.store.state_naming();
        check()?;
        let dir = self.store.dir().join("states");
        make_folder(self.store.dir(), &dir)?;
        #[cfg(target_os = "macos")]
        {
            use rustix::fs::{CWD, CloneFlags, fclonefileat};
            use std::os::macos::fs::MetadataExt as _;
            let tmp = temporary_folder(&dir, check)?;
            let info = match source.metadata() {
                Ok(m) => m,
                Err(_) => return Ok(unreadable()),
            };
            // A clone needs a name that doesn't exist yet. If the two disks
            // can't do this, compare the bytes of an ordinary copy below.
            // A clone inherits immutable, append-only and no-unlink flags.
            // We may then be unable to make the copy private or remove it.
            const LOCKED: u32 = 0x0016_0006;
            check()?;
            if info.st_flags() & LOCKED == 0
                && let Ok(mut clone) = Builder::new().prefix(UNFINISHED).make_in(tmp, |to| {
                    Ok(fclonefileat(&*source, CWD, to, CloneFlags::NOOWNERCOPY)?)
                })
            {
                let mode = info.mode() & 0o7777;
                let failed = |e| write_failed(&dir, e);
                still_ours(&mut clone, check)?;
                let permissions = fs::set_permissions(clone.path(), Permissions::from_mode(0o600));
                still_ours(&mut clone, check)?;
                permissions.map_err(failed)?;
                let opened =
                    File::open(clone.path()).and_then(|file| Ok((file.metadata()?.len(), file)));
                still_ours(&mut clone, check)?;
                let (size, file) = opened.map_err(failed)?;
                if size > limit {
                    return Ok(Kept::LeftOut(StateLeftOut::TooBig { bytes: size }));
                }
                drop(naming);
                let hashed = copy_and_hash(&dir, &file, &mut io::sink(), limit, check);
                still_ours(&mut clone, check)?;
                let (sha, size) = hashed?;
                let _naming = self.store.state_naming();
                let copy = NamedTempFile::from_parts(file, clone.into_temp_path());
                self.finish_state(&dir, copy, &sha)?;
                return Ok(Kept::File { mode, size, sha });
            }
        }
        drop(naming);
        copy_still(self, &dir, source, limit, copies, || {})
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
    save: &mut StateSave<'_>,
    dir: &Path,
    source: &mut File,
    limit: u64,
    copies: Option<u32>,
    mut copied: impl FnMut(),
) -> Result<Kept, CoreError> {
    let store = save.store;
    let check = &save.check;
    let mut tries = 0u32;
    while copies.is_none_or(|max| tries < max) {
        check()?;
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
            let _naming = store.state_naming();
            temporary_file(dir, check)?
        };
        // Stop after the first extra byte. It distinguishes a growing
        // source from an unreadable one and from a bad destination.
        let read = (&mut *source).take(limit.saturating_add(1));
        let (mut copy, sha, size) = match write_copy(dir, copy, read, u64::MAX, check) {
            Ok(done) => done,
            Err(CoreError::Invalid(_)) => {
                check()?;
                return Ok(unreadable());
            }
            Err(error) => return Err(error),
        };
        if size > limit {
            drop(copy);
            if let Some(too_big) = after_limit(source, limit) {
                return Ok(too_big);
            }
            continue;
        }
        copied();
        still_ours(&mut copy, check)?;
        let checked = copy
            .rewind()
            .map_err(|e| write_failed(dir, e))
            .and_then(|()| copy_and_hash(dir, &mut copy, &mut io::sink(), limit, check));
        still_ours(&mut copy, check)?;
        let (checked, _) = checked?;
        if checked != sha {
            return Err(CoreError::Internal(
                "The copy changed. Check the disk and try again.".into(),
            ));
        }
        let rewound = source.rewind();
        still_ours(&mut copy, check)?;
        if rewound.is_err() {
            return Ok(unreadable());
        }
        let read = (&mut *source).take(limit.saturating_add(1));
        let again = copy_and_hash(dir, read, &mut io::sink(), u64::MAX, check);
        still_ours(&mut copy, check)?;
        let Ok((again, length)) = again else {
            return Ok(unreadable());
        };
        if length > limit {
            drop(copy);
            if let Some(too_big) = after_limit(source, limit) {
                return Ok(too_big);
            }
            continue;
        }
        if again == checked {
            let _naming = store.state_naming();
            save.finish_state(dir, copy, &sha)?;
            return Ok(Kept::File {
                mode: before.mode() & 0o7777,
                size,
                sha,
            });
        }
    }
    Ok(Kept::LeftOut(StateLeftOut::BeingWritten))
}

impl StateSave<'_> {
    pub(crate) fn save_list(&mut self, dir: &Path, bytes: &[u8]) -> Result<String, CoreError> {
        let (mut copy, sha, _) = unflushed(dir, bytes, u64::MAX, &self.check)?;
        // If the list shares a folder with a file, wait for both names together.
        self.parts.remove(&place(dir, &sha).0);
        let waited = self.flush_parts();
        still_ours(&mut copy, &self.check)?;
        waited?;
        self.finish_state(dir, copy, &sha)?;
        Ok(sha)
    }

    fn finish_state(
        &mut self,
        dir: &Path,
        mut copy: NamedTempFile,
        sha: &str,
    ) -> Result<(), CoreError> {
        let check = &self.check;
        still_ours(&mut copy, check)?;
        let old = saved(dir, sha);
        still_ours(&mut copy, check)?;
        // Even a good file may have been named by a save that stopped
        // before it wrote out the folder, or one still running beside us.
        self.batch
            .get_or_insert_with(|| crate::disk::can_batch(self.store.dir(), copy.as_file()));
        self.parts.insert(place(dir, sha).0);
        let damaged = match old {
            Ok(old) => {
                let whole = old
                    .actual_sha(dir, check)
                    .is_ok_and(|(actual, _)| actual == sha);
                still_ours(&mut copy, check)?;
                if whole && old.found.mode() & 0o7777 == 0o600 {
                    return Ok(());
                }
                !whole
            }
            Err(CoreError::NotFound(_)) => false,
            Err(error) => return Err(error),
        };
        let waited = self.write_out(copy.as_file());
        still_ours(&mut copy, check)?;
        waited.map_err(|e| write_failed(dir, e))?;
        if damaged {
            replace_damaged(dir, copy, sha, check, &|path| self.write_out_folder(path))
        } else {
            give_name(dir, copy, sha, check)
        }
    }
}

/// Leave cleanup for the next backup or start. Dropping this one by name could
/// remove a file in another folder now.
pub(crate) fn still_ours<F, E>(
    copy: &mut NamedTempFile<F>,
    check: &dyn Fn() -> Result<(), E>,
) -> Result<(), E> {
    let result = check();
    copy.disable_cleanup(result.is_err());
    result
}

/// A failed rename gives the temporary file back, possibly after a long wait.
pub(crate) fn persist_while(
    copy: NamedTempFile,
    path: &Path,
    keep_going: &dyn Fn() -> bool,
) -> io::Result<()> {
    copy.persist(path).map(|_| ()).map_err(|mut error| {
        error.file.disable_cleanup(!keep_going());
        error.error
    })
}

/// Gives a copy the name that its hash makes.
pub(crate) fn finish(
    dir: &Path,
    copy: NamedTempFile,
    sha: &str,
    check: BeforePause<'_>,
) -> Result<(), CoreError> {
    give_name(dir, copy, sha, check)?;
    sync_name(dir, &place(dir, sha).0, check)
}

fn give_name(
    dir: &Path,
    mut copy: NamedTempFile,
    sha: &str,
    check: BeforePause<'_>,
) -> Result<(), CoreError> {
    let failed = |error| write_failed(dir, error);
    let (folder, path) = place(dir, sha);
    still_ours(&mut copy, check)?;
    let made = make_folder(dir, &folder);
    still_ours(&mut copy, check)?;
    made?;
    // Also over a file that is there already: by its hash the content is the
    // same, so this heals one that was damaged or had its mode changed.
    persist_while(copy, &path, &|| check().is_ok()).map_err(failed)
}

fn sync_name(dir: &Path, folder: &Path, check: BeforePause<'_>) -> Result<(), CoreError> {
    let failed = |error| write_failed(dir, error);
    let files = dir.join("files");
    // A new name is only safe from a power cut once its folder is synced, and
    // so is each folder above that may be new.
    for folder in [folder, &files, dir] {
        check()?;
        sync_folder(folder).map_err(failed)?;
    }
    Ok(())
}

/// Copies piece by piece, stopping at the first byte over the limit.
fn copy_and_hash(
    dir: &Path,
    from: impl Read,
    to: &mut impl Write,
    limit: u64,
    check: BeforePause<'_>,
) -> Result<(String, u64), CoreError> {
    let mut from = from.take(limit.saturating_add(1));
    let mut piece = vec![0; PIECE];
    let mut hash = Sha256::new();
    let mut size = 0;
    loop {
        check()?;
        let read = match from.read(&mut piece) {
            Ok(0) => break,
            Ok(read) => read,
            Err(error) if error.kind() == ErrorKind::Interrupted => continue,
            Err(_) => {
                return Err(CoreError::Invalid(
                    "Couldn't read the entire file. Nothing was saved. Try again.".into(),
                ));
            }
        };
        size += read as u64;
        if size > limit {
            return Err(CoreError::Invalid(format!(
                "That file is too big, so nothing was saved. A file can be {} at most. \
                 Make it smaller, or attach only the part that matters.",
                nonlinear_wire::size_down(limit)
            )));
        }
        hash.update(&piece[..read]);
        check()?;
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
    let clear = || {
        let mut removed = remove_unfinished(dir, &|| true);
        // Only the data folder has saved work folders. A backup may have
        // an unrelated folder with that name.
        let states = dir.join("states");
        if crate::backup_opened::is_real_folder(&states) {
            removed |= remove_unfinished(&states, &|| true);
        }
        removed |= crate::before_start::take_away_unfinished(dir, false, &|| true);
        removed
    };
    let mut opened = open();
    if matches!(
        opened,
        Err(CoreError::Internal(_)
            | CoreError::CantUse {
                why: crate::CantUse::UpgradeSpace { .. },
                ..
            })
    ) && clear()
    {
        opened = open();
    }
    let opened = opened?;
    clear();
    Ok(opened)
}

/// The unfinished copies are never whole. Only for while nobody is writing one:
/// in the data folder that is while the store is being opened, because of the
/// lock, and in a backup folder while a backup starts, because one runs at a
/// time. What can't be removed stays: a save into a folder that is closed says
/// so itself. Says whether anything was removed.
pub(crate) fn remove_unfinished(dir: &Path, keep_going: &dyn Fn() -> bool) -> bool {
    if !keep_going() {
        return false;
    }
    let files = dir.join("files");
    let tmp = files.join("tmp");
    // A link isn't followed.
    let real = |path: &Path| fs::symlink_metadata(path).is_ok_and(|found| found.is_dir());
    real(&files) && real(&tmp) && remove_named(&tmp, UNFINISHED, keep_going)
}

/// Removes the files in a folder whose names start like this. Says whether anything was
/// removed.
pub(crate) fn remove_named(folder: &Path, start: &str, keep_going: &dyn Fn() -> bool) -> bool {
    if !keep_going() {
        return false;
    }
    let Ok(entries) = fs::read_dir(folder) else {
        return false;
    };
    let mut removed = false;
    for entry in entries.flatten() {
        if !keep_going() {
            break;
        }
        let ours = entry
            .file_name()
            .as_encoded_bytes()
            .starts_with(start.as_bytes());
        // Says what the entry itself is, so a link isn't taken for a file.
        if ours && entry.file_type().is_ok_and(|kind| kind.is_file()) {
            // Nothing to do about a failure but to leave it.
            if !keep_going() {
                break;
            }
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

/// What a kept file belongs to: an attachment, a chat, or a new issue that isn't filed yet.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Of {
    Attachment(i64),
    Chat(i64),
    Canvas(i64),
    Font(i64),
    Code(i64),
    Draft,
    /// Something in a draft that looks like the hash of a file. If there is no such file,
    /// nothing is missing: it was something else.
    MaybeDraft,
}

/// One version of an attachment, one file that went along in a chat, or one that a draft
/// names, as a database has it.
pub(crate) struct StoredFile {
    pub of: Of,
    /// An attachment's name. For a file of a chat it is only which chat, and for one of a draft
    /// only that: its name is the owner's own, and this one goes into notices.
    pub name: String,
    pub sha: String,
    /// Nothing if the database doesn't say it, as with a draft.
    pub size: Option<u64>,
}

/// Each place a database can name a file it keeps. Backups need the rows. To decide
/// what can go we ask for every hash, even one whose owner can't be found.
#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum FileTable {
    Versions,
    Chats,
    Canvases,
    Fonts,
    Code,
}

/// The first version of the database that has fonts: the number of the table file that makes them.
pub(crate) const FONTS_SINCE: i64 = 6;
/// The same for versions of code. Whoever gives that table file another number changes this too.
const CODE_SINCE: i64 = 31;

impl FileTable {
    pub(crate) fn names(self) -> (&'static str, &'static str) {
        match self {
            Self::Versions => ("attachment_versions", "versions_by_sha"),
            Self::Canvases => ("canvas_files", "canvas_files_by_sha"),
            Self::Chats => ("chat_files", "chat_files_by_sha"),
            Self::Code => ("code_versions", "code_versions_by_sha"),
            Self::Fonts => ("font_files", "fonts_by_sha"),
        }
    }
}

pub(crate) const FILE_TABLES: &[FileTable] = &[
    FileTable::Versions,
    FileTable::Chats,
    FileTable::Canvases,
    FileTable::Fonts,
    FileTable::Code,
];

/// Read a table even if the version says it shouldn't be there. A wrong version must never hide a file.
pub(crate) fn file_tables(
    conn: &Connection,
    version: i64,
) -> rusqlite::Result<&'static [FileTable]> {
    let has = |table: FileTable| {
        conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE name = ?1)",
            [table.names().0],
            |row| row.get::<_, bool>(0),
        )
    };
    if version >= CODE_SINCE || has(FileTable::Code)? {
        return Ok(FILE_TABLES);
    }
    if version >= FONTS_SINCE || has(FileTable::Fonts)? {
        return Ok(&FILE_TABLES[..4]);
    }
    if version >= 4 || has(FileTable::Canvases)? {
        return Ok(&FILE_TABLES[..3]);
    }
    if version >= 2 || has(FileTable::Chats)? {
        return Ok(&FILE_TABLES[..2]);
    }
    Ok(&FILE_TABLES[..1])
}

/// Every version of every attachment and every file of a chat, in the trash or not, and every
/// file that a draft names. A backup needs exactly these. For what may go there is
/// `sent::needed`.
pub(crate) fn files_in_use(conn: &Connection) -> rusqlite::Result<Vec<StoredFile>> {
    let version = conn.query_row("PRAGMA user_version", [], |row| row.get(0))?;
    let mut files = Vec::new();
    for &source in file_tables(conn, version)? {
        let (table, _) = source.names();
        let sql = match source {
            FileTable::Versions => format!(
                "SELECT a.id, v.sha, v.size, a.name, a.issue_id IS NULL
                 FROM {table} v JOIN attachments a ON a.id = v.attachment_id
                 WHERE a.emptied_at IS NULL ORDER BY a.id, v.version"
            ),
            FileTable::Canvases => {
                format!("SELECT canvas_id,sha,size FROM {table} ORDER BY canvas_id,note_id,sha")
            }
            FileTable::Chats => format!(
                "SELECT s.chat_id, f.sha, f.size FROM {table} f JOIN chat_said s ON s.id = f.said_id
                 ORDER BY s.chat_id, f.id"
            ),
            FileTable::Code => {
                format!("SELECT event, sha, size FROM {table} ORDER BY event, after_save")
            }
            FileTable::Fonts => {
                format!("SELECT font_id, sha, size FROM {table} ORDER BY font_id, id")
            }
        };
        let mut rows = conn.prepare(&sql)?;
        let mut rows = rows.query([])?;
        while let Some(row) = rows.next()? {
            let id = row.get(0)?;
            let (of, name) = match source {
                FileTable::Versions if row.get(4)? => (Of::Attachment(id), file_of_page(id)),
                FileTable::Versions => (Of::Attachment(id), row.get(3)?),
                FileTable::Canvases => (Of::Canvas(id), file_of_canvas(id)),
                FileTable::Chats => (Of::Chat(id), file_of_chat(id)),
                FileTable::Code => (Of::Code(id), format!("Code version {id}")),
                FileTable::Fonts => (Of::Font(id), file_of_font(id)),
            };
            files.push(StoredFile {
                of,
                name,
                sha: row.get(1)?,
                // No file has a size below nothing, so this fits none.
                size: Some(u64::try_from(row.get::<_, i64>(2)?).unwrap_or(u64::MAX)),
            });
        }
    }
    for (sha, is_file) in files_in_drafts(conn, "prefs")? {
        files.push(StoredFile {
            of: if is_file { Of::Draft } else { Of::MaybeDraft },
            name: FILE_OF_A_DRAFT.into(),
            sha,
            size: None,
        });
    }
    Ok(files)
}

/// What a file that a draft names is called where others than the owner may read.
pub(crate) const FILE_OF_A_DRAFT: &str = "a file in a draft";

pub(crate) fn file_of_canvas(id: i64) -> String {
    format!("a picture on canvas {id}")
}

pub(crate) fn file_of_font(id: i64) -> String {
    format!("a file for font {id}")
}

/// What a file of a page is called where others than the owner may read. The page can be private.
pub(crate) fn file_of_page(id: i64) -> String {
    format!("a file of a page (file {id})")
}

/// What a file that went along in a chat is called where others than the owner may read.
pub(crate) fn file_of_chat(chat: i64) -> String {
    format!("a file of chat number {chat}")
}

/// The name a file gets: the last part of what was given, so that it can never
/// say where to put anything.
pub fn file_name(given: &str) -> Result<String, CoreError> {
    let refuse = |why: &str| Err(CoreError::Invalid(why.into()));
    let last = given.rsplit(['/', '\\']).next().unwrap_or(given);
    let name: String = last.trim().nfc().collect();
    // By what shows, so that hidden characters don't make ".." another name.
    if matches!(name_key(&name).as_str(), "" | "." | "..") {
        return refuse("A file needs a name, and \".\" and \"..\" aren't names.");
    }
    if name.len() > NAME_LIMIT {
        return refuse("Choose a shorter filename. The limit is 255 bytes.");
    }
    one_line(&name, "A file name")?;
    if name.chars().any(is_hidden) {
        return refuse(
            "A file name can't contain invisible characters, such as a zero-width space.",
        );
    }
    Ok(name)
}

/// What a file is attached to.
#[derive(Clone, Copy)]
pub(crate) enum On {
    Issue(i64),
    Page(i64),
}

/// Where a file goes that is attached.
pub(crate) enum Under {
    /// It becomes the newest version of this one, by its number and how it was first spelled.
    File(i64, String),
    /// It is the first one of this name.
    New(String),
}

fn under_name(tx: &Tx, issue: i64, name: String) -> Result<Under, CoreError> {
    let there = attachment_named(tx.conn, issue, &name)?;
    Ok(there.map_or(Under::New(name), |(id, first)| Under::File(id, first)))
}

fn by_number(tx: &Tx, issue: &Found, file: i64) -> Result<Under, CoreError> {
    let found: Option<(String, bool, bool)> = tx
        .conn
        .query_row(
            "SELECT name, trashed_at IS NOT NULL, emptied_at IS NOT NULL
             FROM attachments WHERE id = ?1 AND issue_id = ?2",
            [file, issue.id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?;
    Err(CoreError::NotFound(match found {
        Some((name, false, false)) => return Ok(Under::File(file, name)),
        Some((_, _, true)) => {
            format!("File {file} was permanently removed. No new version was added.")
        }
        Some(_) => {
            format!("File {file} is in Trash. No new version was added. Restore the file first.")
        }
        None => format!("There is no file number {file} on {}.", issue.name),
    }))
}

/// The issue's attachment of this name, leaving out the trash: its number and
/// how it was first spelled.
fn attachment_named(
    conn: &Connection,
    issue: i64,
    name: &str,
) -> Result<Option<(i64, String)>, CoreError> {
    let wanted = name_key(name);
    let mut statement = conn.prepare(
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
    let size = size_column(saved.found.len());
    Ok(conn.query_row(
        "SELECT coalesce(min(size) = ?2 AND max(size) = ?2, 0)
         FROM (SELECT size FROM attachment_versions WHERE sha = ?1
               UNION ALL SELECT size FROM chat_files WHERE sha = ?1
               UNION ALL SELECT size FROM canvas_files WHERE sha = ?1
               UNION ALL SELECT size FROM code_versions WHERE sha = ?1
               UNION ALL SELECT size FROM font_files WHERE sha = ?1)",
        params![saved.sha, size],
        |r| r.get(0),
    )?)
}

/// A size as the database holds it.
fn size_column(size: u64) -> i64 {
    // No file is near too big for this.
    i64::try_from(size).unwrap_or(i64::MAX)
}

/// Adds the file as the newest version of what it goes under. If the newest version
/// holds this already, nothing changes.
pub(crate) fn add_version(
    tx: &Tx,
    dir: &Path,
    on: On,
    under: Under,
    saved: &Saved,
    from: Option<&str>,
) -> Result<Attached, CoreError> {
    let (id, name, version) = match under {
        Under::File(id, first) => {
            let newest = newest_version(tx, id)?;
            if let Some((version, sha)) = &newest
                && *sha == saved.sha
            {
                let (version, name) = (*version, first);
                return Ok(Attached {
                    joined_with: None,
                    id,
                    version,
                    name,
                    outside: name_from_outside(tx.conn, id)?,
                });
            }
            (id, first, newest.map_or(1, |(version, _)| version + 1))
        }
        Under::New(name) => {
            let issue = match on {
                On::Issue(issue) => Some(issue),
                On::Page(_) => None,
            };
            tx.conn.execute(
                "INSERT INTO attachments(issue_id, name) VALUES(?1, ?2)",
                params![issue, name],
            )?;
            let id = tx.conn.last_insert_rowid();
            match on {
                // A file is found by its name, which stays as it was first spelled.
                On::Issue(_) => search::add_file(tx.conn, id, &name)?,
                // A page is found by its text, and that search knows who may read the page.
                On::Page(page) => {
                    tx.conn.execute(
                        "INSERT INTO page_files(page_id, attachment_id) VALUES(?1, ?2)",
                        params![page, id],
                    )?;
                }
            }
            (id, name, 1)
        }
    };
    is_named_from_now(tx, dir, &saved.sha)?;
    keep_version(tx, id, version, saved, &tx.ctx.actor.author()?, tx.now)?;
    let mut after = json!({ "attachment": id, "name": name, "version": version, "sha": saved.sha });
    if let Some(from) = from {
        after["from"] = json!(from);
    }
    let issue = match on {
        On::Issue(issue) => {
            touch(tx, issue)?;
            Some(issue)
        }
        On::Page(page) => {
            after["page"] = json!(page);
            None
        }
    };
    tx.event("attachment.add", issue, Value::Null, after)?;
    Ok(Attached {
        joined_with: None,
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

fn newest_version(tx: &Tx, id: i64) -> Result<Option<(u32, String)>, CoreError> {
    let newest: Option<(u32, String)> = tx
        .conn
        .query_row(
            "SELECT version, sha FROM attachment_versions
                     WHERE attachment_id = ?1 ORDER BY version DESC LIMIT 1",
            [id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    Ok(newest)
}

fn keep_version(
    tx: &Tx,
    id: i64,
    version: u32,
    saved: &Saved,
    author: &str,
    at: crate::Ms,
) -> Result<(), CoreError> {
    let size = size_column(saved.found.len());
    tx.conn.execute(
        "INSERT INTO attachment_versions(attachment_id, version, sha, size, author, at)
         VALUES(?1, ?2, ?3, ?4, ?5, ?6)",
        params![id, version, saved.sha, size, author, at],
    )?;
    Ok(())
}

impl crate::FileIn {
    /// Leave room for a number before the extension, even for a long UTF-8 name.
    pub fn numbered_name(given: &str, number: usize) -> String {
        let last = given.rsplit(['/', '\\']).next().unwrap_or(given);
        let cleaned = nonlinear_wire::stripped(last, false);
        let mut clean: String = cleaned.trim().nfc().filter(|&c| !is_hidden(c)).collect();
        if matches!(name_key(&clean).as_str(), "" | "." | "..") {
            clean = "File".into();
        }
        let suffix = if number > 1 {
            format!("-{number}")
        } else {
            String::new()
        };
        let (base, ext) = clean
            .rfind('.')
            .filter(|&at| {
                let room = NAME_LIMIT.saturating_sub(clean.len() - at + suffix.len());
                clean[..at].floor_char_boundary(room) > 0
            })
            .map_or((clean.as_str(), ""), |at| clean.split_at(at));
        let end = base.floor_char_boundary(NAME_LIMIT - suffix.len() - ext.len());
        file_name(&format!("{}{suffix}{ext}", &base[..end]))
            .unwrap_or_else(|_| format!("File{suffix}"))
    }
}

/// The blob was sent as usual. Its name and first version belong to the original
/// author, and importing it must not touch the issue's date or add a local event.
pub(crate) fn import_file(
    tx: &Tx,
    dir: &Path,
    issue: i64,
    old: Option<i64>,
    file: &crate::FileIn,
    author: &str,
    checked: Option<u64>,
) -> Result<i64, CoreError> {
    let name = file_name(&file.name)?;
    let saved = saved(dir, &file.sha)?;
    if !recorded(tx.conn, &saved)? && checked != Some(saved.found.len()) {
        return Err(CoreError::Invalid(
            "The saved file has changed. Save it again.".into(),
        ));
    }
    if attachment_named(tx.conn, issue, &name)?.is_some_and(|(id, _)| Some(id) != old) {
        return Err(CoreError::Invalid(
            "This issue has a file with that name. Choose another name.".into(),
        ));
    }
    let id = tx.conn.query_row(
        "INSERT INTO attachments(id,issue_id,name,outside) VALUES(?1,?2,?3,?4)
        ON CONFLICT(id) DO UPDATE SET issue_id=excluded.issue_id,name=excluded.name,outside=excluded.outside
        WHERE emptied_at IS NULL RETURNING id",
        (old, issue, &name, file.by.outside(file.outside)),
        |r| r.get(0),
    )?;
    if old.is_some() {
        search::take_out(tx.conn, search::FILE, id)?;
    }
    search::add_file(tx.conn, id, &name)?;
    let newest = newest_version(tx, id)?;
    if newest.as_ref().is_none_or(|(_, sha)| *sha != saved.sha) {
        let version = newest.map_or(1, |(version, _)| version + 1);
        is_named_from_now(tx, dir, &saved.sha)?;
        keep_version(tx, id, version, &saved, author, file.at)?;
    }
    is_attached(tx, &saved.sha)?;
    Ok(id)
}

#[cfg(test)]
#[path = "files_tests.rs"]
mod files_tests;
