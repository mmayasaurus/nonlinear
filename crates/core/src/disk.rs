//! Waiting for the disk, so that a power cut can't undo what was saved.

use std::fs::File;
use std::io;

#[cfg(feature = "testing")]
static NOTHING_WAITS: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// From here on nothing in the core and no key file waits for the disk. For tests of
/// something else, which a busy disk would only make slow. What was saved is still there
/// when the program is stopped hard: only a power cut could take it away.
///
/// The finished app doesn't have this: it is built without `testing`.
#[cfg(feature = "testing")]
pub fn nothing_waits_for_the_disk() {
    NOTHING_WAITS.store(true, std::sync::atomic::Ordering::SeqCst);
}

/// Whether what is saved waits for the disk. It always does, but for those tests.
pub(crate) fn is_waited_for() -> bool {
    #[cfg(feature = "testing")]
    let waits = !NOTHING_WAITS.load(std::sync::atomic::Ordering::SeqCst);
    #[cfg(not(feature = "testing"))]
    let waits = true;
    waits
}

/// Waits until all of a file, or the names in a folder, are on the disk itself.
pub fn wait_for_the_disk(file: &File) -> io::Result<()> {
    if is_waited_for() {
        file.sync_all()
    } else {
        Ok(())
    }
}

/// Only these Mac file systems let one drive flush cover the earlier
/// writeouts of separate files. An unknown disk gets the usual waits.
pub(crate) fn can_batch(dir: &std::path::Path, copy: &File) -> bool {
    #[cfg(target_os = "macos")]
    if let Ok(disk) = rustix::fs::statfs(dir) {
        use std::os::unix::fs::MetadataExt;
        // A volume mounted inside the data folder needs its own flush.
        let same_disk = dir
            .metadata()
            .and_then(|root| Ok(root.dev() == copy.metadata()?.dev()));
        if !matches!(same_disk, Ok(true)) {
            return false;
        }
        let name = disk.f_fstypename.map(|c| c as u8);
        return name.starts_with(b"apfs\0") || name.starts_with(b"hfs\0");
    }
    #[cfg(not(target_os = "macos"))]
    let _ = (dir, copy);
    false
}

pub(crate) fn flush_state(root: &File, batch: bool) -> io::Result<()> {
    #[cfg(target_os = "macos")]
    if batch && is_waited_for() {
        // A fallback to plain fsync here would leave the whole save in cache.
        rustix::fs::fcntl_fullfsync(root)?;
        return Ok(());
    }
    #[cfg(not(target_os = "macos"))]
    let _ = batch;
    wait_for_the_disk(root)
}
