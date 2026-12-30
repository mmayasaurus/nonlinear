//! What a copy from before a start says about itself: its number, and what it held when it
//! was made. Only a copy that is still like that counts as one and is ever taken away. With
//! anything else in it, it is somebody's own work, and may be all that they have left.

use std::fs::{self, File};
use std::io::{self, ErrorKind, Read, Write};
use std::path::Path;

use nonlinear_wire::hex;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::backup_keep::holds_only;
use crate::disk::wait_for_the_disk;

/// The file in each copy that says it. It is hidden, because nobody who uses a copy needs it.
pub(crate) const MADE_HERE: &str = ".made-by-nonlinear";
/// More than there ever is in one. Somebody else's isn't read, however long it is.
const LONGEST: u64 = 4096;
/// How much of a file is read at once.
const PIECE: usize = 64 * 1024;

/// Whoever copies one by hand and gives it another number has one of their own.
#[derive(Serialize, Deserialize)]
struct Made {
    number: u64,
    files: Vec<Held>,
}

/// One of the files in it. The time of the last change isn't noted: it is another one once
/// somebody has copied the whole data folder. And the beginning of a database isn't enough.
/// SQLite doesn't have to count each change there while there is a log (sqlite.org:
/// fileformat2.html, 1.3.6), so another one that is as long can begin with the same bytes.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub(crate) struct Held {
    name: String,
    bytes: u64,
    sha256: String,
}

impl Held {
    pub(crate) fn read(folder: &Path, name: &str) -> io::Result<Self> {
        let (bytes, sha256) = length_and_hash(&folder.join(name))?;
        Ok(Self {
            name: name.into(),
            bytes,
            sha256,
        })
    }

    pub(crate) fn matches(&self, folder: &Path, name: &str) -> bool {
        let path = folder.join(name);
        self.name == name
            && fs::symlink_metadata(&path).is_ok_and(|m| m.is_file() && m.len() == self.bytes)
            && length_and_hash(&path).is_ok_and(|(_, hash)| hash == self.sha256)
    }
}

/// Writes down what a new copy holds, which is these files.
pub(crate) fn note_what_it_holds(copy: &Path, number: u64, names: &[&str]) -> io::Result<()> {
    let files = names
        .iter()
        .map(|name| Held::read(copy, name))
        .collect::<Result<_, _>>()?;
    let made = serde_json::to_vec(&Made { number, files })?;
    let mut file = File::create_new(copy.join(MADE_HERE))?;
    file.write_all(&made)?;
    wait_for_the_disk(&file)
}

/// Whether this is a copy with this number that still has all it had. There can be something
/// else in it by now.
pub(crate) fn has_all_it_had(copy: &Path, number: u64) -> bool {
    Made::by(copy, number).is_some_and(|made| made.is_all_there(copy))
}

/// Whether there is nothing else in it either. Goes by the names and by how long the files
/// are, because a start looks at every copy.
pub(crate) fn is_only_ours(copy: &Path, number: u64) -> bool {
    Made::by(copy, number).is_some_and(|made| made.is_all_there(copy) && made.is_all(copy))
}

/// The same, and to the last byte. This reads all of it, so it is for right before a copy goes.
pub(crate) fn is_untouched(copy: &Path, number: u64) -> bool {
    Made::by(copy, number).is_some_and(|made| made.is_all(copy) && made.is_still_the_same(copy))
}

impl Made {
    /// What a copy says, if it can be read and has this number. No link is followed.
    fn by(copy: &Path, number: u64) -> Option<Made> {
        let file = copy.join(MADE_HERE);
        let found = fs::symlink_metadata(&file).ok()?;
        if !found.is_file() || found.len() > LONGEST {
            return None;
        }
        let made: Made = serde_json::from_slice(&fs::read(file).ok()?).ok()?;
        (made.number == number).then_some(made)
    }

    fn is_all_there(&self, copy: &Path) -> bool {
        self.files.iter().all(|held| {
            fs::symlink_metadata(copy.join(&held.name))
                .is_ok_and(|found| found.is_file() && found.len() == held.bytes)
        })
    }

    fn is_all(&self, copy: &Path) -> bool {
        let names = self.files.iter().map(|held| held.name.as_str());
        let names: Vec<_> = names.chain([MADE_HERE]).collect();
        holds_only(copy, &names, &|| true).unwrap_or(false)
    }

    fn is_still_the_same(&self, copy: &Path) -> bool {
        self.files.iter().all(|held| held.matches(copy, &held.name))
    }
}

fn length_and_hash(path: &Path) -> io::Result<(u64, String)> {
    let mut file = File::open(path)?;
    let (mut hash, mut long) = (Sha256::new(), 0);
    let mut piece = vec![0; PIECE];
    loop {
        match file.read(&mut piece) {
            Ok(0) => return Ok((long, hex(&hash.finalize()))),
            Ok(read) => {
                hash.update(&piece[..read]);
                long += read as u64;
            }
            Err(error) if error.kind() == ErrorKind::Interrupted => {}
            Err(error) => return Err(error),
        }
    }
}
