//! Copy the extended attributes of a file being replaced by an editor.
use std::ffi::OsStr;
use std::fs::File;
use std::os::unix::ffi::OsStrExt;

use rustix::fs::{XattrFlags, fgetxattr, fgetxattr_query, flistxattr, flistxattr_query, fsetxattr};
use rustix::io::{Errno, Result};

// An attribute or the list itself can grow between the two calls.
fn read(
    size: impl Fn() -> Result<usize>,
    fill: impl Fn(&mut [u8]) -> Result<usize>,
) -> Result<Vec<u8>> {
    loop {
        let mut bytes = vec![0; size()?.max(1)];
        match fill(&mut bytes) {
            Err(Errno::RANGE) => continue,
            used => bytes.truncate(used?),
        }
        return Ok(bytes);
    }
}

pub fn copy(old: &File, next: &File) -> Result<()> {
    let names = match read(|| flistxattr_query(old), |buf| flistxattr(old, buf)) {
        Err(Errno::NOTSUP) => return Ok(()),
        names => names?,
    };
    for name in names.split(|c| *c == 0) {
        // Access grants and provenance belong to macOS. Other volumes
        // may also decline individual attributes they don't support.
        if matches!(name, b"" | b"com.apple.macl" | b"com.apple.provenance") {
            continue;
        }
        let name = OsStr::from_bytes(name);
        let value = read(
            || fgetxattr_query(old, name),
            |buf| fgetxattr(old, name, buf),
        )?;
        match fsetxattr(next, name, &value, XattrFlags::empty()) {
            Ok(()) | Err(Errno::PERM | Errno::INVAL | Errno::NOTSUP) => {}
            Err(why) => return Err(why),
        }
    }
    Ok(())
}
