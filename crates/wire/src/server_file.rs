//! How a program finds the server of a data folder, and makes sure that it is
//! that one before it sends a key. Both sides need this, and it has to be the same
//! on both.

use std::fmt;
use std::io::{self, ErrorKind};
use std::os::unix::fs::MetadataExt;
use std::path::Path;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

/// The header of a health check that asks for a proof. Its value is 32 random
/// bytes, new each time, as 64 characters from 0 to 9 and a to f.
pub const CHALLENGE_HEADER: &str = "nonlinear-challenge";

/// The file in a data folder that carries the lock.
const LOCK: &str = "nonlinear.lock";

/// Which data folder this is, by the file in it that carries the lock. A real copy
/// of a folder has another one.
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
                    "There is no file nonlinear.lock in that data folder, so Nonlinear doesn't \
                     run on it. Start Nonlinear on it, then try again."
                }
                _ => {
                    "The file nonlinear.lock in the data folder can't be looked at. Check that \
                     you're allowed to read what is in there, then try again."
                }
            };
            io::Error::new(error.kind(), why)
        })?;
        if !lock.is_file() {
            return Err(io::Error::other(
                "The file nonlinear.lock in the data folder isn't an ordinary file, so nobody can \
                 tell which folder that is. Move it somewhere else, start Nonlinear on the \
                 folder, then try again.",
            ));
        }
        if lock.nlink() > 1 {
            return Err(io::Error::other(
                "The file nonlinear.lock in the data folder is in another folder too, as after \
                 a copy with hard links, so nobody can tell which of the two is meant. Make that \
                 copy again with files of its own, then try again.",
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
    /// The server's process number. It proves nothing: anybody can ask for it.
    pub pid: u32,
    /// Only there if a challenge came with the question.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub proof: Option<String>,
}

/// What is in `server.json` in the data folder while the server runs. Before a
/// key is sent, `is_about` and then `is_from` both have to say yes.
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

impl ServerFile {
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
    for (byte, pair) in all.iter_mut().zip(text.as_bytes().chunks_exact(2)) {
        *byte = digit(pair[0])? << 4 | digit(pair[1])?;
    }
    Some(all)
}
