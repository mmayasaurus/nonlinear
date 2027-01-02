//! How a program finds the server of a data folder, and makes sure that it is
//! that one before it sends a key. Both sides need this, and it has to be the same
//! on both.

use std::ffi::OsStr;
use std::fmt;
use std::fs;
use std::io::{self, ErrorKind};
use std::os::unix::fs::MetadataExt;
use std::path::{Path, PathBuf};

use rand::TryRng;
use rand::rngs::SysRng;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

/// The header of a health check that asks for a proof. Its value is 32 random
/// bytes, new each time, as 64 characters from 0 to 9 and a to f.
pub const CHALLENGE_HEADER: &str = "nonlinear-challenge";

/// The file in a data folder that says where its server listens.
pub const SERVER_FILE: &str = "server.json";

/// The stop file stays in place. Only this short line means work is allowed.
/// A hook checks this line to know when to ask sooner, never to grant permission.
pub const STOP_FILE: &str = "stopped";
pub const WORK_ALLOWED: &[u8] = b"open\n";

/// The file there with the keys of the agents.
pub const CREW_FILE: &str = "keys.json";

/// In the same file, entries from crew numbers to the names above their keys.
/// A name is always in capitals, so it can never begin with this.
pub const CREW_NUMBER: &str = "crew:";

/// In the same file, the highest crew number ever given out in this folder when no active
/// crew member still holds it (for instance after retiring the highest-numbered agent or
/// putting a backup back by hand). Kept so putting a backup back by hand never reuses a
/// number that a running program may still know.
pub const CREW_HIGHEST: &str = "crew:highest";

/// The file there with the key that can only read.
pub const READ_FILE: &str = "read.key";

/// The file there with the owner's key.
pub const OWNER_FILE: &str = "owner.key";

/// The file there with the addresses that were open lately.
pub const LATELY_FILE: &str = "lately.json";
/// The open pages of each window.
pub const TABS_FILE: &str = "tabs.json";
/// The arrangement of those pages. Older readers reject unknown fields in tabs.json.
pub const PANES_FILE: &str = "tab-panes.json";

/// Where the everyday data folder is in a person's home.
#[cfg(target_os = "macos")]
pub const EVERYDAY_FOLDER: [&str; 3] = ["Library", "Application Support", "Nonlinear"];
/// Where the everyday data folder is in a person's home when `XDG_DATA_HOME` isn't set.
#[cfg(not(target_os = "macos"))]
pub const EVERYDAY_FOLDER: [&str; 3] = [".local", "share", "nonlinear"];

/// Where the folders of the AI accounts are in a person's home, each with a random name.
/// Programs may keep sign-ins there, so it is outside the data folder and every backup.
#[cfg(target_os = "macos")]
pub const ACCOUNTS_FOLDER: [&str; 3] = ["Library", "Application Support", "Nonlinear Accounts"];
/// Where the folders of the AI accounts are in a person's home, each with a random name.
/// Programs may keep sign-ins there, so it is outside the data folder and every backup.
#[cfg(not(target_os = "macos"))]
pub const ACCOUNTS_FOLDER: [&str; 3] = [".local", "share", "nonlinear-accounts"];

/// Where the everyday data folder is on this computer. On Linux `XDG_DATA_HOME` comes first
/// if it is a whole path.
pub fn everyday_folder() -> Option<PathBuf> {
    let home = std::env::home_dir();
    let xdg = std::env::var_os("XDG_DATA_HOME");
    everyday_folder_in(home.as_deref(), xdg.as_deref(), cfg!(target_os = "macos"))
}

fn everyday_folder_in(home: Option<&Path>, xdg: Option<&OsStr>, is_mac: bool) -> Option<PathBuf> {
    if is_mac {
        return Some(home?.join(PathBuf::from_iter([
            "Library",
            "Application Support",
            "Nonlinear",
        ])));
    }
    if let Some(xdg) = xdg.map(Path::new).filter(|path| path.is_absolute()) {
        return Some(xdg.join("nonlinear"));
    }
    Some(home?.join(PathBuf::from_iter([".local", "share", "nonlinear"])))
}

/// The file in a data folder that carries the lock.
const LOCK: &str = "nonlinear.lock";

/// Which data folder this is, by the file in it that carries the lock. A real copy
/// of a folder has another one.
///
/// Never for the window: these numbers can be too big for JavaScript.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct FolderId {
    pub device: u64,
    pub inode: u64,
}

impl FolderId {
    /// That of a data folder, or an error in words that say what to do. A lock
    /// with a second name is in two folders, as in a copy made with hard links. So
    /// it says of neither which one it is, and a call for one would change the
    /// other.
    pub fn of(data_folder: &Path) -> io::Result<FolderId> {
        let lock = data_folder.join(LOCK).symlink_metadata();
        let lock = lock.map_err(|error| {
            let why = match error.kind() {
                ErrorKind::NotFound => {
                    "The data folder has no nonlinear.lock file. Start Nonlinear with that folder \
                     and try again."
                }
                _ => {
                    "Can't access nonlinear.lock in the data folder. Check your read permissions \
                     and try again."
                }
            };
            io::Error::new(error.kind(), why)
        })?;
        if !lock.is_file() {
            return Err(io::Error::other(
                "Can't identify the data folder because nonlinear.lock isn't a regular file. Move \
                 that file elsewhere, start Nonlinear with this folder and try again.",
            ));
        }
        if lock.nlink() > 1 {
            return Err(io::Error::other(
                "The nonlinear.lock file is shared by multiple folders, so Nonlinear can't \
                 identify the data folder. Copy the folder again without hard links and try again.",
            ));
        }
        Ok(FolderId {
            device: lock.dev(),
            inode: lock.ino(),
        })
    }
}

/// What `GET /v1/health` says, to anybody who asks.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Health {
    /// Always `nonlinear`.
    pub name: String,
    pub version: String,
    /// The server's process number. Only there if a challenge came with the question, which
    /// anybody can send, so it is no secret and proves nothing.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pid: Option<u32>,
    /// Only there with a challenge too.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub proof: Option<String>,
}

/// What is in `server.json` in the data folder while the server runs. Before a
/// key is sent, `is_about` and then `is_from` both have to say yes, which is what
/// `find` sees to.
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ServerFile {
    pub port: u16,
    pub pid: u32,
    /// The data folder that the server runs on.
    pub folder: FolderId,
    /// 32 random bytes, new at each start, written as a challenge is. It never
    /// leaves the file: not in a message, a log or an address.
    pub secret: String,
}

/// Why there is no server that a key may be sent to.
#[derive(Debug)]
pub enum NoServer {
    /// None runs on this data folder, as far as anybody can see from here.
    NotRunning,
    /// Nobody can tell. In words that say what to do.
    Unclear(String),
}

impl ServerFile {
    /// Finds the server of a data folder. Whoever comes back from this has shown
    /// that it is that one, so a key may go there, over the same connection or
    /// right after. When a connection has broken, it has to be done again: another
    /// server may have started.
    ///
    /// `ask` sends `GET /v1/health` to a port of 127.0.0.1, with no key, no proxy and
    /// this challenge in `CHALLENGE_HEADER`, and gives back what came.
    pub fn find(
        data_folder: &Path,
        ask: impl FnOnce(u16, &str) -> Option<String>,
    ) -> Result<ServerFile, NoServer> {
        let there = ServerFile::read(data_folder).ok_or(NoServer::NotRunning)?;
        // In a copy of a data folder the file is about the original, which a call
        // for the copy isn't for.
        match there.is_about(data_folder) {
            Ok(true) => {}
            Ok(false) => return Err(NoServer::NotRunning),
            Err(error) => return Err(NoServer::Unclear(error.to_string())),
        }
        // It may be left from a server that crashed, and something else may listen
        // there by now.
        let mut random = [0; 32];
        SysRng.try_fill_bytes(&mut random).map_err(|error| {
            NoServer::Unclear(format!(
                "The computer couldn't make a random number, so nothing was sent. Try again. \
                 Details: {error}"
            ))
        })?;
        let challenge = hex(&random);
        let health: Option<Health> =
            ask(there.port, &challenge).and_then(|text| serde_json::from_str(&text).ok());
        match health {
            Some(health) if there.is_from(&health, &challenge) => Ok(there),
            _ => Err(NoServer::NotRunning),
        }
    }

    /// What is in the file of a data folder, if it is there and can be read. Only an
    /// ordinary file counts: a link could lead to another folder's.
    pub fn read(data_folder: &Path) -> Option<ServerFile> {
        let path = data_folder.join(SERVER_FILE);
        if !path.symlink_metadata().ok()?.is_file() {
            return None;
        }
        serde_json::from_slice(&fs::read(path).ok()?).ok()
    }

    /// Whether this is about the data folder that the file was found in. In a
    /// copy of a data folder it is about the original, and a call that was meant
    /// for the copy would change that one. If nobody can tell, the error says what
    /// to do, and no key may be sent then either.
    pub fn is_about(&self, data_folder: &Path) -> io::Result<bool> {
        match FolderId::of(data_folder) {
            Ok(here) => Ok(here == self.folder),
            Err(error) if error.kind() == ErrorKind::NotFound => Ok(false),
            Err(error) => Err(error),
        }
    }

    /// Whether the server that answered a health check with this challenge is the
    /// one that wrote this file. After a crash something else can listen there.
    pub fn is_from(&self, health: &Health, challenge: &str) -> bool {
        health.proof.is_some() && health.proof == self.proof(challenge)
    }

    /// What proves that somebody has the secret: the SHA-256 over it and the
    /// challenge. Nothing if either isn't 32 bytes.
    pub fn proof(&self, challenge: &str) -> Option<String> {
        let mut hash = Sha256::new();
        hash.update(bytes(&self.secret)?);
        hash.update(bytes(challenge)?);
        Some(hex(&hash.finalize()))
    }
}

impl fmt::Debug for ServerFile {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.debug_struct("ServerFile")
            .field("port", &self.port)
            .field("pid", &self.pid)
            .field("folder", &self.folder)
            .finish_non_exhaustive()
    }
}

/// Random bytes as a challenge or a secret is written.
pub fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

/// The 32 bytes that this stands for, if it is written the one way.
fn bytes(text: &str) -> Option<[u8; 32]> {
    let digit = |c: u8| match c {
        b'0'..=b'9' => Some(c - b'0'),
        b'a'..=b'f' => Some(c - b'a' + 10),
        _ => None,
    };
    if text.len() != 64 {
        return None;
    }
    let mut all = [0; 32];
    for (byte, pair) in all.iter_mut().zip(text.as_bytes().as_chunks::<2>().0) {
        *byte = digit(pair[0])? << 4 | digit(pair[1])?;
    }
    Some(all)
}

#[cfg(test)]
mod tests {
    use std::ffi::OsStr;
    use std::path::Path;

    use super::everyday_folder_in;

    #[test]
    fn everyday_folder_uses_xdg_when_it_is_a_whole_path() {
        let home = Path::new("/home/someone");
        let xdg = OsStr::new("/srv/data");
        assert_eq!(
            everyday_folder_in(Some(home), Some(xdg), false),
            Some(Path::new("/srv/data/nonlinear").into())
        );
        assert_eq!(
            everyday_folder_in(None, Some(xdg), false),
            Some(Path::new("/srv/data/nonlinear").into())
        );
        for ignored in [
            None,
            Some(OsStr::new("")),
            Some(OsStr::new("relative/data")),
        ] {
            assert_eq!(
                everyday_folder_in(Some(home), ignored, false),
                Some(Path::new("/home/someone/.local/share/nonlinear").into()),
                "{ignored:?}"
            );
        }
        assert_eq!(everyday_folder_in(None, None, false), None);
        // On a Mac, XDG_DATA_HOME has no say.
        assert_eq!(
            everyday_folder_in(Some(home), Some(xdg), true),
            Some(Path::new("/home/someone/Library/Application Support/Nonlinear").into())
        );
        assert_eq!(everyday_folder_in(None, Some(xdg), true), None);
    }
}
