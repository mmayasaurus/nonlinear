//! Where work on an issue took place, and what can be read there.

use std::fs::File;
use std::io;
use std::os::unix::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use nonlinear_wire::{CodeFolder, Ms, name_key};
use rustix::fs::{Mode, OFlags, open, openat};
use sha2::{Digest, Sha256};
use unicode_normalization::{UnicodeNormalization, char::is_combining_mark};

use crate::{CoreError, Store, issues::find_issue};

mod find;
mod lines;
mod saves;
pub use find::CodePattern;
pub use lines::{find_lines, may_be_quoted, quote, side};
pub use saves::{CodeSave, PendingCode, join_code};

impl Store {
    /// Where an issue was worked on, the newest work first.
    pub fn code_folders(&self, id: &str) -> Result<Vec<CodeFolder>, CoreError> {
        self.read(|conn| {
            let issue = find_issue(conn, id)?;
            // A session can move to another project. For a past claim, use the worktree
            // recorded with that folder before the claim ended. Never guess a parent.
            let mut places = conn.prepare(
                "SELECT CASE
                   WHEN c.folder IS NOT NULL AND p.folder = c.folder THEN c.folder
                   WHEN c.id IS NOT NULL AND c.ended_at IS NULL AND c.folder IS NULL THEN coalesce(s.worktree, s.folder)
                   WHEN p.folder IS NULL THEN NULL
                   WHEN c.folder IS NULL AND c.quiet_worktree IS NOT NULL THEN c.quiet_worktree
                   WHEN p.folder = s.folder THEN coalesce(s.worktree, s.folder)
                   ELSE coalesce((SELECT after ->> 'worktree' FROM events
                                  WHERE id <= c.ended_event AND kind IN ('session.start', 'session.continue')
                                    AND after ->> 'session' = s.id AND after ->> 'folder' = p.folder
                                  ORDER BY id DESC LIMIT 1), p.folder)
                 END, a.name
                 FROM work_places p JOIN sessions s ON s.id = p.session_id
                 JOIN crew a ON a.id = s.crew_id LEFT JOIN claims c ON c.id = p.claim_id
                 WHERE p.issue_id = ?1
                 ORDER BY c.ended_at IS NULL AND c.id IS NOT NULL DESC,
                          c.ended_at IS NULL AND c.folder IS NOT NULL AND p.folder = c.folder DESC, p.id DESC",
            )?;
            let mut rows = places.query([issue.id])?;
            let mut folders: Vec<CodeFolder> = Vec::new();
            while let Some(row) = rows.next()? {
                let Some(path) = row.get::<_, Option<String>>(0)? else {
                    continue;
                };
                if !Path::new(&path).is_absolute() {
                    continue;
                }
                let who = row.get::<_, String>(1)?;
                if let Some(folder) = folders.iter_mut().find(|f| f.path == path) {
                    if !folder.crew.contains(&who) {
                        folder.crew.push(who)
                    }
                } else {
                    let n = folder_id(&path);
                    folders.push(CodeFolder {
                        n,
                        path,
                        crew: vec![who],
                    });
                }
            }
            Ok(folders)
        })
    }

    /// Whether two IDs mean the same issue, also if one is from before it went to another team.
    pub fn is_one_issue(&self, one: &str, other: &str) -> Result<bool, CoreError> {
        self.read(|conn| crate::issues::same_issue(conn, one, other))
    }

    pub fn code_root(&self, id: &str, n: &str) -> Result<CodeRoot, CoreError> {
        let folder = self
            .code_folders(id)?
            .into_iter()
            .find(|f| f.n == n)
            .ok_or_else(|| CoreError::Invalid("Choose a work folder for this issue.".into()))?;
        Ok(CodeRoot(PathBuf::from(folder.path)))
    }
}

/// The editor and worktree checks use the same key, including after a claim ends.
pub fn folder_id(path: &str) -> String {
    nonlinear_wire::hex(&Sha256::digest(path.as_bytes()))
}

/// The database is already free by the time we ask the disk.
pub struct CodeRoot(PathBuf);

/// A work folder that is held open. Every file in it is read through this, and nothing else is.
pub struct Fenced {
    path: PathBuf,
    dir: File,
    repository: bool,
}

const READ: OFlags = OFlags::RDONLY
    .union(OFlags::NOFOLLOW)
    .union(OFlags::NONBLOCK)
    .union(OFlags::CLOEXEC);

impl CodeRoot {
    /// A worktree of a repository the owner added. Apply the same checks as for
    /// a work folder that was found by its issue.
    pub fn for_worktree(path: PathBuf) -> Self {
        CodeRoot(path)
    }

    /// Only for a folder chosen in a native dialog. The same checks as an issue’s folder.
    pub fn picked(path: PathBuf) -> Self {
        Self(path)
    }

    pub fn open(self, user: Option<&Path>) -> io::Result<Fenced> {
        let path = self.0;
        let user = user.map(|home| home.canonicalize().unwrap_or_else(|_| home.into()));
        if path.parent().is_none()
            || user.is_some_and(|home| home.starts_with(&path))
            || path.canonicalize()? != path
            || path
                .components()
                .any(|c| c.as_os_str().eq_ignore_ascii_case(".git"))
        {
            return Err(io::ErrorKind::PermissionDenied.into());
        }
        let dir = File::from(open(&path, READ | OFlags::DIRECTORY, Mode::empty())?);
        let root = Fenced {
            path,
            dir,
            repository: true,
        };
        root.check()?;
        Ok(root)
    }
}

// The device number can change each time the Mac mounts a volume.
#[cfg(target_os = "macos")]
pub fn volume(path: &Path) -> Option<String> {
    use objc2_foundation::{NSArray, NSString, NSURL};
    let url = NSURL::fileURLWithPath_isDirectory(&NSString::from_str(path.to_str()?), true);
    let key = NSString::from_str("NSURLVolumeUUIDStringKey");
    let values = url
        .resourceValuesForKeys_error(&NSArray::from_slice(&[&*key]))
        .ok()?;
    let value = values.objectForKey(&key)?;
    let id = uuid::Uuid::parse_str(&value.downcast_ref::<NSString>()?.to_string()).ok()?;
    (!id.is_nil()).then(|| id.to_string())
}

#[cfg(not(target_os = "macos"))]
pub fn volume(_: &Path) -> Option<String> {
    None
}

impl Fenced {
    fn profile(profile: &Path) -> io::Result<Self> {
        let info = profile.symlink_metadata()?;
        Self::docs(profile, crate::home::number(&info), None)
    }

    /// Rules reported at startup must already exist under the account, without links. The
    /// account's own folder may be reached through one: people keep their settings elsewhere.
    pub fn profile_file(profile: &Path, relative: &str) -> bool {
        profile
            .canonicalize()
            .and_then(|profile| Self::profile(&profile))
            .and_then(|root| root.file(relative))
            .is_ok()
    }

    /// A program's memory is outside git. Walk the profile and the target
    /// with the same checks as a document, without reading any contents.
    pub fn memory_target(profile: &Path, relative: &str) -> bool {
        let Ok(root) = Self::profile(profile) else {
            return false;
        };
        if !inside(relative) {
            return false;
        }
        // Check the spelling of each existing parent even when the file is new.
        for (at, _) in relative.match_indices('/') {
            let parent = &relative[..at];
            match root.directory(parent) {
                Ok(_) => (),
                Err(e) => {
                    return e.kind() == io::ErrorKind::NotFound
                        && profile
                            .join(parent)
                            .symlink_metadata()
                            .is_err_and(|e| e.kind() == io::ErrorKind::NotFound);
                }
            }
        }
        match root.file(relative) {
            Ok(_) => true,
            Err(e) => {
                e.kind() == io::ErrorKind::NotFound
                    && profile
                        .join(relative)
                        .symlink_metadata()
                        .is_err_and(|e| e.kind() == io::ErrorKind::NotFound)
            }
        }
    }

    /// Reopen only a directory recorded at save time, without following links.
    /// An absent name counts as gone only while its disk is still there.
    pub fn recorded_directory(
        path: &Path,
        identity: (u64, u64),
        saved_volume: Option<&str>,
    ) -> io::Result<Option<File>> {
        match Self::docs(path, identity, saved_volume) {
            Ok(root) => Ok(Some(root.dir)),
            Err(why) if why.kind() == io::ErrorKind::NotFound => {
                for parent in path.ancestors().skip(1) {
                    match parent.symlink_metadata() {
                        Ok(info) if info.is_dir() => {
                            let same = match saved_volume {
                                Some(id) => volume(parent).as_deref() == Some(id),
                                None => !cfg!(target_os = "macos") && info.dev() == identity.0,
                            };
                            if same {
                                return Ok(None);
                            }
                            break;
                        }
                        Err(err) if err.kind() == io::ErrorKind::NotFound => continue,
                        _ => break,
                    }
                }
                Err(why)
            }
            Err(why) => Err(why),
        }
    }

    pub(crate) fn docs(
        path: &Path,
        identity: (u64, u64),
        saved_volume: Option<&str>,
    ) -> io::Result<Self> {
        let flags = READ | OFlags::DIRECTORY;
        let mut dir = File::from(open("/", flags, Mode::empty())?);
        for name in path
            .strip_prefix("/")
            .map_err(|_| io::ErrorKind::PermissionDenied)?
        {
            if name == ".." {
                return Err(io::ErrorKind::PermissionDenied.into());
            }
            dir = File::from(openat(dir, name, flags, Mode::empty())?);
        }
        let (device, inode) = crate::home::number(&dir.metadata()?);
        let same_disk = match saved_volume {
            Some(id) => volume(path).as_deref() == Some(id),
            None => device == identity.0,
        };
        if !same_disk || inode != identity.1 {
            return Err(io::ErrorKind::InvalidData.into());
        }
        let root = Self {
            path: path.into(),
            dir,
            repository: false,
        };
        root.check()?;
        Ok(root)
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    /// Whether the same folder is still at its place.
    pub fn check(&self) -> io::Result<()> {
        let then = self.dir.metadata()?;
        let now = self.path.symlink_metadata()?;
        if (then.dev(), then.ino()) != (now.dev(), now.ino())
            || self.path.canonicalize()? != self.path
            // A linked worktree must also be named by the repository it points to.
            || (self.repository && nonlinear_wire::repository_at(&self.path).is_none())
        {
            return Err(io::ErrorKind::PermissionDenied.into());
        }
        Ok(())
    }

    /// When somebody last wrote it, in milliseconds. Nothing if it isn't there.
    pub fn written(&self, path: &str) -> Option<Ms> {
        let info = self.path.join(path).symlink_metadata().ok()?;
        let since = info.modified().ok()?.duration_since(UNIX_EPOCH).ok()?;
        Ms::try_from(since.as_millis()).ok()
    }

    /// Open each name from the directory we already hold. A link put in
    /// after the list was drawn cannot take the next read elsewhere.
    pub fn file(&self, path: &str) -> io::Result<File> {
        let file = self.file_for_app(path)?;
        if file.metadata()?.nlink() != 1 {
            return Err(io::ErrorKind::TooManyLinks.into());
        }
        Ok(file)
    }

    /// A worktree file with another name can be handed to the app the
    /// owner chooses. Never read its contents into Nonlinear.
    pub fn file_for_app(&self, path: &str) -> io::Result<File> {
        self.below(path, false)
    }

    pub fn directory(&self, path: &str) -> io::Result<File> {
        if path.is_empty() {
            self.check()?;
            return Ok(File::from(openat(
                &self.dir,
                ".",
                READ | OFlags::DIRECTORY,
                Mode::empty(),
            )?));
        }
        self.below(path, true)
    }

    fn below(&self, path: &str, directory: bool) -> io::Result<File> {
        if !inside(path) {
            return Err(io::ErrorKind::PermissionDenied.into());
        }
        let mut dir = self.dir.try_clone()?;
        let mut names = path.split('/').peekable();
        while let Some(name) = names.next() {
            let flags = if directory || names.peek().is_some() {
                if !self.repository && name.starts_with('.') {
                    return Err(io::ErrorKind::PermissionDenied.into());
                }
                READ | OFlags::DIRECTORY
            } else {
                READ
            };
            #[cfg(target_os = "macos")]
            if !self.repository {
                // Opening a cloud placeholder can start a download.
                let stat = rustix::fs::statat(&dir, name, rustix::fs::AtFlags::SYMLINK_NOFOLLOW)?;
                if dataless(stat.st_flags) {
                    return Err(io::ErrorKind::NotFound.into());
                }
            }
            dir = File::from(openat(dir, name, flags, Mode::empty())?);
        }
        let info = dir.metadata()?;
        if (!directory && (!info.is_file() || (!self.repository && info.nlink() != 1)))
            || (!self.repository && info.dev() != self.dir.metadata()?.dev())
        {
            return Err(io::ErrorKind::PermissionDenied.into());
        }
        #[cfg(target_os = "macos")]
        {
            use std::os::unix::ffi::OsStrExt;
            // The disk can write a name with other capitals than git, or an accent as a letter
            // of its own.
            let real = rustix::fs::getpath(&dir)?;
            let real = Path::new(std::ffi::OsStr::from_bytes(real.as_bytes()));
            let real = real.strip_prefix(&self.path).ok().and_then(Path::to_str);
            if !real.is_some_and(|real| {
                inside(real)
                    && if self.repository {
                        name_key(real) == name_key(path)
                    } else {
                        real.nfc().eq(path.nfc())
                    }
            }) {
                return Err(io::ErrorKind::PermissionDenied.into());
            }
        }
        self.check()?;
        Ok(dir)
    }
}

/// Opening a cloud placeholder could start a download.
#[cfg(target_os = "macos")]
pub fn dataless(flags: u32) -> bool {
    flags & 0x4000_0000 != 0
}

pub(crate) fn folded(part: &str) -> String {
    name_key(part)
        .nfd()
        .filter(|c| !is_combining_mark(*c))
        .collect()
}

/// Whether a name stays in the folder, and isn't one of git's own files.
pub fn inside(path: &str) -> bool {
    path.split('/')
        .all(|part| !matches!(part, "" | "." | "..") && folded(part) != ".GIT")
}

/// Original rule text outside Markdown code, with line endings normalized by
/// the caller. Keep raw spelling (including HTML and escaped spaces in paths).
/// If a boundary is uncertain the caller must check the entire source instead.
pub fn rule_prose(text: &str, stopped: &dyn Fn() -> bool) -> Option<String> {
    use comrak::{Arena, Options, nodes::NodeValue, try_parse_document};

    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    let arena = Arena::new();
    let mut options = Options::default();
    // Comrak separates the YAML header before parsing the Markdown beneath it.
    options.extension.front_matter_delimiter = Some("---".into());
    let doc = try_parse_document(&arena, text, &options, stopped).ok()?;
    if text.lines().next().is_some_and(|line| line.trim() == "---")
        && !doc
            .first_child()
            .is_some_and(|n| matches!(n.data().value, NodeValue::FrontMatter(_)))
    {
        return None;
    }
    let starts: Vec<_> = std::iter::once(0)
        .chain(text.match_indices('\n').map(|(i, _)| i + 1))
        .collect();
    let mut prose = String::new();
    let mut at = 0;
    for node in doc.descendants() {
        let data = node.data();
        // Claude Code's memory guide, “Import additional files”, excludes
        // code spans and fenced blocks. Never guess where a broken fence ends.
        let marker = match &data.value {
            NodeValue::FrontMatter(_) => "---".to_owned(),
            NodeValue::Code(span) => "`".repeat(span.num_backticks),
            NodeValue::CodeBlock(block) if block.fenced && block.closed => {
                char::from(block.fence_char)
                    .to_string()
                    .repeat(block.fence_length)
            }
            NodeValue::CodeBlock(_) => return None,
            _ => continue,
        };
        let pos = data.sourcepos;
        let start =
            starts.get(pos.start.line.checked_sub(1)?)? + pos.start.column.checked_sub(1)?;
        let end = starts.get(pos.end.line.checked_sub(1)?)? + pos.end.column;
        let source = text.get(start..end)?;
        if !source.starts_with(&marker) || !source.trim_end().ends_with(&marker) {
            return None;
        }
        prose.push_str(text.get(at..start)?);
        prose.push('\n');
        at = end;
    }
    prose.push_str(text.get(at..)?);
    Some(prose)
}

/// Whether a file may hold passwords, by its name and by how it begins.
pub fn holds_passwords(path: &str, bytes: &[u8]) -> bool {
    let mut parts = path.split('/').map(folded);
    let name = parts.next_back().unwrap_or_default();
    let s = name.as_str();
    parts.any(|part| matches!(part.as_str(), ".SSH" | ".AWS" | ".GNUPG"))
        || matches!(
            s,
            ".ENV"
                | ".NPMRC"
                | ".NETRC"
                | ".PYPIRC"
                | ".PGPASS"
                | ".HTPASSWD"
                | "HTPASSWD"
                | ".GIT-CREDENTIALS"
                | "CREDENTIALS"
                | "CREDENTIALS.JSON"
        )
        || s.strip_prefix(".ENV.")
            .is_some_and(|of| !matches!(of, "EXAMPLE" | "SAMPLE" | "TEMPLATE"))
        || ["ID_RSA", "ID_DSA", "ID_ECDSA", "ID_ED25519", "SECRETS."]
            .iter()
            .any(|prefix| s.starts_with(prefix))
        || (s.starts_with("SERVICE-ACCOUNT") && s.ends_with(".JSON"))
        || s.contains(".TFSTATE")
        || [
            ".ENV",
            ".PEM",
            ".KEY",
            ".P12",
            ".PFX",
            ".JKS",
            ".KEYSTORE",
            ".KDBX",
        ]
        .iter()
        .any(|end| s.ends_with(end))
        || bytes[..bytes.len().min(4096)]
            .windows(b"PRIVATE KEY-----".len())
            .any(|w| w == b"PRIVATE KEY-----")
}
