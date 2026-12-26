//! Copies of attachments, for other programs. Nonlinear keeps a file under its hash, and
//! nobody else may ever write there. So another program gets a copy with the file's own
//! name, which can only be read.

use std::collections::BTreeMap;
use std::fs::{self, DirBuilder, File, Permissions};
use std::io::{self, Read, Write};
use std::os::unix::fs::{DirBuilderExt, MetadataExt, OpenOptionsExt, PermissionsExt};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};

use axum::http::StatusCode;
use nonlinear_core::Store;
use tempfile::TempDir;

use crate::kinds::{START, opens_as};
use crate::refusal::Refusal;

/// What the copy is for.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum For {
    /// A program opens it, so it has to be of a kind that may be opened.
    Opening,
    /// The owner sees it in the Finder.
    Showing,
}

/// A folder of its own for the copies of this run. It goes when the server does.
#[derive(Default)]
pub(crate) struct Copies(Mutex<Made>);

#[derive(Default)]
struct Made {
    folder: Option<TempDir>,
    /// The copy of each file under each name, so that opening one again and again doesn't
    /// fill the disk.
    all: BTreeMap<(String, String), Copy>,
    /// How many folders there are in it. Each copy has one, because names repeat.
    count: u64,
}

struct Copy {
    path: PathBuf,
    /// What the file system said about it when it was whole.
    marks: Marks,
}

type Marks = (u64, u64, i64, i64);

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
                format!("{}.{ending}", plain_name(before))
            }
        };
        // Held while it is copied. Only a page waits for this, and only for the Mac.
        let mut made = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        let key = (file.sha, name);
        if let Some(copy) = made.all.get(&key)
            && marks(&copy.path).is_some_and(|marks| marks == copy.marks)
        {
            return Ok(copy.path.clone());
        }
        // One that somebody has changed stays as it is: that is their work now.
        let copy = made.copy(&kept, &key.1).map_err(|_| {
            Refusal::new(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Nonlinear couldn't make a copy of that file. Look whether the disk is full, then \
                 try again.",
            )
        })?;
        let path = copy.path.clone();
        made.all.insert(key, copy);
        Ok(path)
    }
}

impl Made {
    fn copy(&mut self, from: &Path, name: &str) -> io::Result<Copy> {
        let top = match &self.folder {
            // The Mac clears its temporary folder now and then.
            Some(folder) if folder.path().is_dir() => folder.path().to_owned(),
            _ => {
                let new = tempfile::Builder::new().prefix("nonlinear-").tempdir()?;
                self.folder.insert(new).path().to_owned()
            }
        };
        self.count += 1;
        let folder = top.join(self.count.to_string());
        DirBuilder::new().mode(0o700).create(&folder)?;
        let path = folder.join(name);
        // Only what is in it: what else belongs to a file could say how to open it.
        let mut to = File::options()
            .write(true)
            .create_new(true)
            .mode(0o600)
            .open(&path)?;
        io::copy(&mut File::open(from)?, &mut to)?;
        to.flush()?;
        to.set_permissions(Permissions::from_mode(0o400))?;
        let marks = marks(&path).ok_or(io::ErrorKind::NotFound)?;
        Ok(Copy { path, marks })
    }
}

fn marks(path: &Path) -> Option<Marks> {
    let found = fs::symlink_metadata(path).ok()?;
    let changed = (found.mtime(), found.mtime_nsec());
    Some((found.ino(), found.len(), changed.0, changed.1))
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

/// A name that means nothing special to the Mac. The core has seen to it that it is one line
/// and no path. A dot at the start would hide the file, and the Finder shows `:` as `/`.
pub(crate) fn plain_name(name: &str) -> String {
    let name = name.replace([':', '/', '\0'], "-");
    match name.strip_prefix('.') {
        Some(rest) => format!("_{rest}"),
        None => name,
    }
}
