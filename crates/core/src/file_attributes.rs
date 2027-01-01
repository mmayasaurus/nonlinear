//! Copy the extended attributes of a file being replaced by an editor.
use std::ffi::OsStr;
use std::fs::File;
use std::os::unix::ffi::OsStrExt;
use std::os::unix::fs::MetadataExt;

use rustix::fs::{XattrFlags, fgetxattr, fgetxattr_query, flistxattr, flistxattr_query, fsetxattr};
use rustix::io::{Errno, Result};

// An attribute or the list itself can grow between the two calls.
fn read(
    size: impl Fn() -> Result<usize>,
    fill: impl Fn(&mut [u8]) -> Result<usize>,
) -> Result<Vec<u8>> {
    for _ in 0..8 {
        let mut bytes = vec![0; size()?.max(1)];
        match fill(&mut bytes) {
            Err(Errno::RANGE) => continue,
            used => bytes.truncate(used?),
        }
        return Ok(bytes);
    }
    Err(Errno::RANGE)
}

pub fn writable(info: &std::fs::Metadata) -> bool {
    info.uid() == rustix::process::geteuid().as_raw()
        && info.mode() & 0o200 != 0
        && info.mode() & 0o7000 == 0
}

pub fn copy(old: &File, next: &File) -> Result<()> {
    copy_attributes(old, next, false)
}

// Docs refuses a replacement if any user attribute would be lost.
pub(crate) fn copy_attributes(old: &File, next: &File, strict: bool) -> Result<()> {
    let names = match read(|| flistxattr_query(old), |buf| flistxattr(old, buf)) {
        Err(Errno::NOTSUP) if !strict => return Ok(()),
        names => names?,
    };
    for name in names.split(|c| *c == 0) {
        // Access grants and provenance belong to macOS. Other volumes
        // may also decline individual attributes they don't support.
        if name.is_empty()
            || ((cfg!(target_os = "macos") || !strict)
                && matches!(name, b"com.apple.macl" | b"com.apple.provenance"))
            || (cfg!(target_os = "macos")
                && matches!(name, b"com.apple.decmpfs" | b"com.apple.rootless"))
        {
            continue;
        }
        let name = OsStr::from_bytes(name);
        let value = match read(
            || fgetxattr_query(old, name),
            |buf| fgetxattr(old, name, buf),
        ) {
            #[cfg(target_os = "macos")]
            Err(Errno::NOATTR) if !strict => continue,
            Err(Errno::NODATA) if !strict => continue,
            value => value?,
        };
        match fsetxattr(next, name, &value, XattrFlags::empty()) {
            Ok(()) => {}
            Err(Errno::PERM | Errno::ACCESS | Errno::INVAL | Errno::NOTSUP) if !strict => {}
            Err(why) => return Err(why),
        }
    }
    Ok(())
}
