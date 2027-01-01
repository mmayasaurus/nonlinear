//! Only fixed settings files can be read. Open every component below the supplied
//! home separately, refusing links, special files and cloud placeholders. Neither
//! a project name nor a path in a plug-in manifest is ever opened.
use std::fs::File;
use std::io::{self, Read};
use std::os::unix::fs::MetadataExt;
use std::path::{Component, Path, PathBuf};

use rustix::fs::{AtFlags, Dir, FileType, Mode, OFlags, open, openat, statat};
use zeroize::Zeroizing;

use crate::programs::SETTINGS_BYTES as MOST;

/// Of one folder with skills or plug-ins. Nobody has that many, and a folder that
/// was named by mistake can hold anything.
pub(super) const MANY: usize = 5_000;

const READ: OFlags = OFlags::RDONLY
    .union(OFlags::CLOEXEC)
    .union(OFlags::NOFOLLOW)
    .union(OFlags::NONBLOCK);

pub(super) struct Folder(File, PathBuf);

impl Folder {
    pub(super) fn open(path: &Path) -> io::Result<Self> {
        let original = path;
        // macOS spells its temporary folders both ways. Do not resolve a
        // symlink inside a user or account folder to accommodate that.
        #[cfg(target_os = "macos")]
        let system = ["var", "tmp"].iter().find_map(|name| {
            let rest = path.strip_prefix(Path::new("/").join(name)).ok()?;
            Some(Path::new("/private").join(name).join(rest))
        });
        #[cfg(target_os = "macos")]
        let path = system.as_deref().unwrap_or(path);
        let root = File::from(open("/", READ | OFlags::DIRECTORY, Mode::empty())?);
        let path = path
            .strip_prefix("/")
            .map_err(|_| io::ErrorKind::InvalidInput)?;
        let mut dir = Self(root, PathBuf::new()).below(path)?;
        dir.1 = original.to_owned();
        Ok(dir)
    }

    pub(super) fn below(&self, path: &Path) -> io::Result<Self> {
        let mut dir = self.0.try_clone()?;
        for part in path.components() {
            let Component::Normal(name) = part else {
                return Err(io::ErrorKind::InvalidInput.into());
            };
            #[cfg(target_os = "macos")]
            {
                let info = statat(&dir, name, AtFlags::SYMLINK_NOFOLLOW)?;
                if nonlinear_core::code::dataless(info.st_flags) {
                    return Err(io::ErrorKind::InvalidData.into());
                }
            }
            dir = File::from(openat(dir, name, READ | OFlags::DIRECTORY, Mode::empty())?);
        }
        Ok(Self(dir, self.1.join(path)))
    }

    /// For comparing a discovered file to a program's settings only.
    pub(super) fn path(&self) -> &Path {
        &self.1
    }

    pub(super) fn entries(
        &self,
        hidden: bool,
        limit: usize,
    ) -> io::Result<Vec<(String, FileType)>> {
        let mut found = Vec::new();
        for entry in Dir::read_from(&self.0)? {
            let entry = entry?;
            let name = entry
                .file_name()
                .to_str()
                .map_err(|_| io::ErrorKind::InvalidData)?;
            if matches!(name, "." | "..") || (!hidden && name.starts_with('.')) {
                continue;
            }
            let kind = match statat(&self.0, name, AtFlags::SYMLINK_NOFOLLOW) {
                Ok(info) => FileType::from_raw_mode(info.st_mode),
                Err(rustix::io::Errno::NOENT) => FileType::Unknown,
                Err(e) => return Err(e.into()),
            };
            found.push((name.to_owned(), kind));
            if found.len() == limit {
                break;
            }
        }
        found.sort_by(|a, b| a.0.cmp(&b.0));
        Ok(found)
    }

    pub(super) fn folders(&self) -> io::Result<(Vec<String>, bool)> {
        let entries = self.entries(false, MANY + 1)?;
        let incomplete = entries.len() > MANY
            || entries
                .iter()
                .any(|(_, kind)| kind.is_symlink() || *kind == FileType::Unknown);
        let folders = entries
            .into_iter()
            .take(MANY)
            .filter(|(_, kind)| kind.is_dir())
            .map(|(name, _)| name)
            .collect();
        Ok((folders, incomplete))
    }

    pub(super) fn has_file(&self, name: &str) -> io::Result<bool> {
        let info = match statat(&self.0, name, AtFlags::SYMLINK_NOFOLLOW) {
            Ok(info) => info,
            Err(rustix::io::Errno::NOENT) => return Ok(false),
            Err(e) => return Err(e.into()),
        };
        if !FileType::from_raw_mode(info.st_mode).is_file() || info.st_nlink != 1 {
            return Err(io::ErrorKind::InvalidData.into());
        }
        #[cfg(target_os = "macos")]
        if nonlinear_core::code::dataless(info.st_flags) {
            return Err(io::ErrorKind::InvalidData.into());
        }
        Ok(true)
    }

    pub(super) fn file(&self, name: &str) -> io::Result<Option<File>> {
        if !self.has_file(name)? {
            return Ok(None);
        }
        let file = File::from(openat(&self.0, name, READ, Mode::empty())?);
        let info = file.metadata()?;
        if !info.is_file() || info.nlink() != 1 {
            return Err(io::ErrorKind::InvalidData.into());
        }
        Ok(Some(file))
    }

    pub(super) fn settings(&self, name: &str) -> io::Result<Option<Zeroizing<String>>> {
        let Some(file) = self.file(name)? else {
            return Ok(None);
        };
        if file.metadata()?.len() > MOST {
            return Err(io::ErrorKind::InvalidData.into());
        }
        let mut text = Zeroizing::new(String::new());
        file.take(MOST + 1).read_to_string(&mut text)?;
        if text.len() as u64 > MOST {
            return Err(io::ErrorKind::InvalidData.into());
        }
        Ok(Some(text))
    }
}
