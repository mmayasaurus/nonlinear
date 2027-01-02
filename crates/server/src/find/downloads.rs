//! The only two downloads. No credentials, argument from the window, or
//! workspace text goes into a request. A partial file is never executable.
use std::fs::{self, DirBuilder, File, OpenOptions};
use std::io::{Read, Write};
use std::os::unix::fs::{DirBuilderExt, MetadataExt, OpenOptionsExt};
use std::path::{Path, PathBuf};
use std::sync::Weak;
use std::sync::atomic::{AtomicBool, Ordering};

use nonlinear_wire::{FindingFile, hex};
use sha2::{Digest, Sha256};
use tempfile::NamedTempFile;

use crate::App;

pub const MODEL: &str = "embeddinggemma-2-Q8_0.gguf";
pub const ARCHIVE: &str = "llama-b13852-bin-macos-arm64.tar.gz";
pub const WRONG: &str = "The search files don’t match the published copies. Choose Repair downloads in Settings > Search or check the models folder.";
pub const MISSING: &str = "The search files are missing. Download them again in Settings > Search.";
const DISK: &str =
    "Nonlinear couldn’t save the search files. Check the models folder and try again.";
const CONNECTION: &str = "The download stopped. Check your connection and try again.";
const STOPPED: &str = "The download stopped. Choose Download search files to try again.";

struct Download {
    name: &'static str,
    file: &'static str,
    url: &'static str,
    sha: &'static str,
    size: &'static str,
    license: &'static str,
    bytes: u64,
}

const FILES: [Download; 2] = [
    Download {
        name: "EmbeddingGemma 2",
        file: MODEL,
        url: "https://huggingface.co/ggml-org/embeddinggemma-2-GGUF/resolve/bfcd298762cc34d0357ece5ebdd31791a3a374d8/embeddinggemma-2-Q8_0.gguf",
        sha: "2188ac1deca4b77dffefd603c2776a9d76d9d74ec01841392982ebb840b09135",
        size: "310 MB",
        license: "Apache 2.0",
        bytes: 309_855_456,
    },
    Download {
        name: "llama.cpp b13852",
        file: ARCHIVE,
        url: "https://github.com/ggml-org/llama.cpp/releases/download/b13852/llama-b13852-bin-macos-arm64.tar.gz",
        sha: "4c99ede323ea8b9ffcb6a87f809e2f9e343154f82f41163d0eeebd4b9b29337a",
        size: "17.2 MB",
        license: "MIT",
        // The release page rounds to a tenth of a megabyte. Check the hash in full.
        bytes: 18 * 1024 * 1024,
    },
];

pub fn details() -> Vec<FindingFile> {
    FILES
        .iter()
        .map(|f| FindingFile {
            name: f.name.into(),
            size: f.size.into(),
            license: f.license.into(),
            source: f.url.split('/').nth(2).unwrap_or_default().into(),
        })
        .collect()
}

pub fn supported(app: &App) -> bool {
    cfg!(all(target_os = "macos", target_arch = "aarch64"))
        && app.store.is_everyday()
        && app.settings.window.is_some()
}

fn folder(app: &App, create: bool) -> Result<PathBuf, &'static str> {
    let dir = app.store.dir().join("models");
    if create
        && let Err(e) = DirBuilder::new().mode(0o700).create(&dir)
        && e.kind() != std::io::ErrorKind::AlreadyExists
    {
        return Err(DISK);
    }
    if !create
        && dir
            .symlink_metadata()
            .is_err_and(|e| e.kind() == std::io::ErrorKind::NotFound)
    {
        return Err(MISSING);
    }
    if !dir.symlink_metadata().is_ok_and(|m| m.is_dir()) {
        return Err(DISK);
    }
    Ok(dir)
}

pub fn present(app: &App) -> bool {
    folder(app, false).is_ok_and(|dir| {
        FILES.iter().all(|f| {
            dir.join(f.file)
                .symlink_metadata()
                .is_ok_and(|m| m.is_file())
        })
    })
}

fn checked_copy(
    f: &Download,
    mut from: impl Read,
    mut to: impl Write,
    stop: &AtomicBool,
) -> Result<(), &'static str> {
    let mut hash = Sha256::new();
    let mut block = [0; 65536];
    let mut total = 0;
    loop {
        if stop.load(Ordering::Acquire) {
            return Err(STOPPED);
        }
        let n = from.read(&mut block).map_err(|_| CONNECTION)?;
        if n == 0 {
            break;
        }
        total += n as u64;
        if total > f.bytes {
            return Err(WRONG);
        }
        hash.update(&block[..n]);
        to.write_all(&block[..n]).map_err(|_| DISK)?;
    }
    if hex(&hash.finalize()) != f.sha {
        return Err(WRONG);
    }
    Ok(())
}

fn open(path: &Path) -> Result<File, &'static str> {
    if !path.symlink_metadata().is_ok_and(|m| m.is_file()) {
        return Err(WRONG);
    }
    OpenOptions::new()
        .read(true)
        .custom_flags(rustix::fs::OFlags::NOFOLLOW.bits().cast_signed())
        .open(path)
        .map_err(|_| WRONG)
}

struct Staged {
    path: PathBuf,
    part: NamedTempFile,
    replace: Option<fs::Metadata>,
}

impl Staged {
    fn install(self) -> Result<(), &'static str> {
        use rustix::fs::{CWD, RenameFlags, renameat_with};
        let Some(old) = self.replace else {
            self.part.persist_noclobber(self.path).map_err(|_| DISK)?;
            return Ok(());
        };
        let same = |path: &Path| {
            path.symlink_metadata().is_ok_and(|now| {
                now.is_file()
                    && now.nlink() == 1
                    && now.dev() == old.dev()
                    && now.ino() == old.ino()
                    && now.len() == old.len()
                    && now.mtime() == old.mtime()
                    && now.mtime_nsec() == old.mtime_nsec()
            })
        };
        if !same(&self.path) {
            return Err(WRONG);
        }
        // Keep the damaged copy beside the good one. A file exchanged
        // behind our back must never be deleted with the temporary file.
        let (_, beside) = self.part.keep().map_err(|_| DISK)?;
        let swap = || {
            renameat_with(CWD, &beside, CWD, &self.path, RenameFlags::EXCHANGE).map_err(|_| DISK)
        };
        swap()?;
        if !same(&beside) {
            swap()?;
            return Err(WRONG);
        }
        Ok(())
    }
}

fn stage<R: Read>(
    dir: &Path,
    f: &Download,
    stop: &AtomicBool,
    fetch: impl FnOnce() -> Result<R, &'static str>,
) -> Result<Option<Staged>, &'static str> {
    let path = dir.join(f.file);
    let replace = if path.try_exists().map_err(|_| DISK)? {
        let file = open(&path)?;
        let before = file.metadata().map_err(|_| DISK)?;
        match checked_copy(f, file, std::io::sink(), stop) {
            Ok(()) => return Ok(None),
            Err(WRONG) if before.nlink() == 1 => Some(before),
            Err(error) => return Err(error),
        }
    } else {
        None
    };
    let mut part = tempfile::Builder::new()
        .prefix("finding-copy-")
        .tempfile_in(dir)
        .map_err(|_| DISK)?;
    checked_copy(f, fetch()?, &mut part, stop)?;
    part.as_file().sync_all().map_err(|_| DISK)?;
    Ok(Some(Staged {
        path,
        part,
        replace,
    }))
}

pub fn get(app: &Weak<App>, stop: &AtomicBool) -> Result<(), &'static str> {
    // A slow or stalled download does not own the data folder or delay shutdown.
    let dir = {
        let app = app.upgrade().ok_or(STOPPED)?;
        if !supported(&app) || !app.store.is_in_place() || stop.load(Ordering::Acquire) {
            return Err(STOPPED);
        }
        folder(&app, true)?
    };
    let folder_id = || {
        dir.symlink_metadata()
            .map(|m| (m.dev(), m.ino()))
            .map_err(|_| DISK)
    };
    let original = folder_id()?;
    let client = crate::far_picture::download_agent();
    let mut checked = Vec::new();
    for f in &FILES {
        if stop.load(Ordering::Acquire) {
            return Err(STOPPED);
        }
        if let Some(part) = stage(&dir, f, stop, || {
            let response = client.get(f.url).call().map_err(|_| CONNECTION)?;
            Ok(response.into_body().into_reader())
        })? {
            checked.push(part);
        }
    }
    // Until both pass, Stop or a bad second file leaves no installed first file.
    let app = app.upgrade().ok_or(STOPPED)?;
    let _guard = app.finder.lock();
    let prefs = app.store.finding().map_err(|_| STOPPED)?;
    if stop.load(Ordering::Acquire)
        || !prefs.enabled
        || prefs.engine.is_some()
        || !app.store.is_in_place()
        || folder(&app, false)? != dir
        || folder_id()? != original
    {
        return Err(STOPPED);
    }
    for part in checked {
        part.install()?;
    }
    Ok(())
}

/// Check fresh copies before each start. Nothing extracted by an earlier run,
/// and no subsequent change to either download, can affect this run.
pub fn installed(app: &App) -> Result<PathBuf, &'static str> {
    if !supported(app) {
        return Err(WRONG);
    }
    folder(app, false)
}

pub fn verified(dir: &Path, here: &Path, stop: &AtomicBool) -> Result<(), &'static str> {
    for f in &FILES {
        let to = File::create(here.join(f.file)).map_err(|_| DISK)?;
        checked_copy(f, open(&dir.join(f.file))?, to, stop)?;
    }
    Ok(())
}

pub fn remove(app: &App) -> Result<(), &'static str> {
    if !supported(app) || !app.store.is_in_place() {
        return Err(STOPPED);
    }
    let dir = folder(app, false)?;
    let mut checked = Vec::new();
    for f in &FILES {
        let path = dir.join(f.file);
        if path.try_exists().map_err(|_| DISK)? {
            let file = open(&path)?;
            checked_copy(f, &file, std::io::sink(), &AtomicBool::new(false))?;
            checked.push((path, file));
        }
    }
    for (path, file) in checked {
        let now = path.symlink_metadata().map_err(|_| WRONG)?;
        let before = file.metadata().map_err(|_| WRONG)?;
        if !app.store.is_in_place() || (now.dev(), now.ino()) != (before.dev(), before.ino()) {
            return Err(WRONG);
        }
        fs::remove_file(path).map_err(|_| DISK)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[allow(clippy::unwrap_used)]
    fn a_changed_or_stopped_copy_is_never_used() {
        let file = Download {
            sha: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
            bytes: 3,
            ..FILES[0]
        };
        let copy = |bytes: &[u8], stopped| {
            checked_copy(&file, bytes, std::io::sink(), &AtomicBool::new(stopped))
        };
        assert_eq!(copy(b"abc", false), Ok(()));
        assert_eq!(copy(b"ab", false), Err(WRONG));
        assert_eq!(copy(b"abd", false), Err(WRONG));
        assert_eq!(copy(b"abc", true), Err(STOPPED));
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join(file.file);
        let stop = AtomicBool::new(false);
        fs::write(&path, b"bad").unwrap();
        let get = || {
            stage(dir.path(), &file, &stop, || Ok(&b"abc"[..]))
                .unwrap()
                .unwrap()
        };
        assert!(stage(dir.path(), &file, &stop, || Ok(&b"abcx"[..])).is_err());
        let first = get();
        assert_eq!(fs::read(&path).unwrap(), b"bad");
        fs::rename(&path, dir.path().join("before")).unwrap();
        fs::write(&path, b"changed").unwrap();
        assert!(first.install().is_err());
        assert_eq!(fs::read(&path).unwrap(), b"changed");
        get().install().unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"abc");
    }
}
