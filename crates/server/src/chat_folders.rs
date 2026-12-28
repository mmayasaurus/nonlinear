//! A chat keeps this folder even in the trash. Look and work through open
//! folders, so a link left by a program can't lead outside one.
use nonlinear_core::Store;
use nonlinear_wire::{ChatFolder, Trash, TrashKind};
use rustix::fd::OwnedFd;
use rustix::fs::{AtFlags, Dir, FileType, Mode, OFlags, fstat, open, openat, statat, unlinkat};
use rustix::io::{Errno, Result};

fn flags() -> OFlags {
    OFlags::DIRECTORY | OFlags::NOFOLLOW | OFlags::CLOEXEC
}

fn root(store: &Store) -> Result<OwnedFd> {
    open(store.dir().join("chats"), flags(), Mode::empty())
}

fn contents(
    parent: &OwnedFd,
    name: &std::ffi::CStr,
    empty: bool,
    count: &mut ChatFolder,
) -> Result<()> {
    let dir = openat(parent, name, flags(), Mode::empty())?;
    let opened = fstat(&dir)?;
    if opened.st_dev != fstat(parent)?.st_dev {
        return Err(Errno::XDEV);
    }
    for entry in Dir::read_from(&dir)? {
        let entry = entry?;
        let file = entry.file_name();
        if matches!(file.to_bytes(), b"." | b"..") {
            continue;
        }
        let info = statat(&dir, file, AtFlags::SYMLINK_NOFOLLOW)?;
        if FileType::from_raw_mode(info.st_mode) == FileType::Directory {
            contents(&dir, file, empty, count)?;
        } else {
            count.files = count.files.saturating_add(1);
            count.bytes = count.bytes.saturating_add(info.st_size.max(0) as u64);
            if empty {
                unlinkat(&dir, file, AtFlags::empty())?;
            }
        }
    }
    if empty {
        let now = statat(parent, name, AtFlags::SYMLINK_NOFOLLOW)?;
        if (now.st_dev, now.st_ino) != (opened.st_dev, opened.st_ino) {
            return Err(Errno::BUSY);
        }
        unlinkat(parent, name, AtFlags::REMOVEDIR)?;
    }
    Ok(())
}

pub(crate) fn count(app: &crate::App, trash: &mut Trash) {
    let Ok(root) = root(&app.store) else { return };
    for item in &mut trash.items {
        if item.kind != TrashKind::Chat {
            continue;
        }
        let Ok(id) = item.id.parse::<i64>() else {
            continue;
        };
        let Ok(name) = std::ffi::CString::new(id.to_string()) else {
            continue;
        };
        let mut count = ChatFolder::default();
        match contents(&root, &name, false, &mut count) {
            Ok(()) if count.files > 0 => item.holds.folder = Some(count),
            Ok(()) | Err(Errno::NOENT) => {}
            Err(_) => app.settings.log.line(
                "Couldn't count the files in a chat folder. Look there before emptying the trash.",
            ),
        }
    }
}

pub(crate) fn clear_folders(store: &Store, log: &crate::Log) {
    let Ok(root) = root(store) else { return };
    let Ok(entries) = Dir::read_from(&root) else {
        return;
    };
    for entry in entries.flatten() {
        let Ok(name) = entry.file_name().to_str() else {
            continue;
        };
        let Ok(id) = name.parse::<i64>() else {
            continue;
        };
        if id <= 0 || id.to_string() != name {
            continue;
        }
        let gone = store.read(|conn| {
            Ok(conn.query_row(
                "SELECT (SELECT emptied_at IS NOT NULL FROM chats WHERE id=?1)",
                [id],
                |r| r.get::<_, Option<bool>>(0),
            )?)
        });
        let result = match gone {
            Ok(Some(true)) => contents(&root, entry.file_name(), true, &mut ChatFolder::default()),
            // A folder with no record might belong to another copy of the database.
            Ok(None) => unlinkat(&root, name, AtFlags::REMOVEDIR),
            _ => continue,
        };
        if let Err(why) = result
            && !matches!(why, Errno::NOENT | Errno::NOTEMPTY | Errno::NOTDIR)
        {
            log.line(
                "A chat folder couldn't be taken away. Nonlinear will try again at the next start.",
            );
        }
    }
}
