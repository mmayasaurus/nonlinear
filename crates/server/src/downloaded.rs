//! Marks a file as one that comes from elsewhere. Then the Mac asks the owner before it runs
//! something in it, as with whatever a browser has saved.

use std::fs::File;
use std::io;
use std::time::{SystemTime, UNIX_EPOCH};

use rustix::fs::{XattrFlags, fsetxattr};

/// Under which name the Mac keeps that about a file.
const MARK: &str = "com.apple.quarantine";

/// Marks a file as downloaded by Nonlinear. It has to be done while the file may still be
/// written into: the Mac refuses it for one that can only be read. A file whose mark fails
/// must not be given to anybody.
///
/// The documented way is `NSURLQuarantinePropertiesKey`. From Rust that takes unsafe code,
/// which this workspace forbids. So this writes what the Mac keeps there itself, which isn't
/// documented: that it was downloaded, when, and by whom. A test asks the Mac in the
/// documented way what it makes of it.
pub fn mark_as_downloaded(file: &File) -> io::Result<()> {
    let now = SystemTime::now().duration_since(UNIX_EPOCH);
    let seconds = now.map_or(0, |now| now.as_secs());
    let mark = format!("0081;{seconds:08x};Nonlinear;");
    fsetxattr(file, MARK, mark.as_bytes(), XattrFlags::empty())?;
    Ok(())
}
