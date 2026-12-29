//! Marks a file as one that comes from elsewhere. Then the Mac asks the owner before it runs
//! something in it, as with whatever a browser has saved.

use std::fs::File;
use std::io;
use std::time::{SystemTime, UNIX_EPOCH};

use rustix::fs::{XattrFlags, fsetxattr};

/// Under which name this system keeps that about a file. Linux asks for a namespace such as
/// `user.`; it has no system check like the Mac's Gatekeeper, so this only marks the file.
const MARK: &str = mark_name(cfg!(target_os = "macos"));

const fn mark_name(is_mac: bool) -> &'static str {
    if is_mac {
        "com.apple.quarantine"
    } else {
        "user.nonlinear.downloaded"
    }
}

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

#[cfg(test)]
mod tests {
    use std::fs::{File, Permissions};
    use std::os::unix::fs::PermissionsExt;

    use rustix::fs::fgetxattr;
    use tempfile::TempDir;

    use super::{MARK, mark_as_downloaded, mark_name};

    #[test]
    fn a_file_is_marked_and_read_only_files_are_refused() {
        assert_eq!(mark_name(true), "com.apple.quarantine");
        assert!(mark_name(false).starts_with("user."));
        assert_eq!(mark_name(cfg!(target_os = "macos")), MARK);

        let dir = TempDir::new().unwrap();
        let path = dir.path().join("note.txt");
        let file = File::create(&path).unwrap();
        mark_as_downloaded(&file).unwrap();
        let mut buf = vec![0u8; 128];
        let read = fgetxattr(&file, MARK, &mut buf).unwrap();
        let value = std::str::from_utf8(&buf[..read]).unwrap();
        assert!(
            value.starts_with("0081;") && value.ends_with(";Nonlinear;"),
            "{value}"
        );

        let locked = dir.path().join("locked.txt");
        let file = File::create(&locked).unwrap();
        file.set_permissions(Permissions::from_mode(0o400)).unwrap();
        assert!(mark_as_downloaded(&file).is_err());
    }
}
