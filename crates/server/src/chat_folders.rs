//! A chat keeps this folder even in the trash. Look and work through open
//! folders, so a link left by a program can't lead outside one.
use nonlinear_core::Store;
use nonlinear_wire::{ChatFolder, Trash, TrashKind};
use rustix::fd::OwnedFd;
use rustix::fs::{
    AtFlags, Dir, FileType, Mode, OFlags, fchmod, fstat, open, openat, statat, unlinkat,
};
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
    // Keep names on the heap. A deep cache must fit both a small thread stack
    // and the Mac's limit on open files. Check each parent on the way back.
    let root = fstat(parent)?;
    let mut dir = openat(parent, name, flags(), Mode::empty())?;
    let mut name = name.to_owned();
    let mut parents = Vec::new();
    loop {
        let mut here = fstat(&dir)?;
        if here.st_dev != root.st_dev {
            return Err(Errno::XDEV);
        }
        let mode = Mode::from_raw_mode(here.st_mode);
        if empty && !mode.contains(Mode::RWXU) {
            fchmod(&dir, mode | Mode::RWXU)?;
        }
        let mut children = Vec::new();
        for entry in Dir::read_from(&dir)? {
            let entry = entry?;
            let file = entry.file_name();
            if matches!(file.to_bytes(), b"." | b"..") {
                continue;
            }
            let info = statat(&dir, file, AtFlags::SYMLINK_NOFOLLOW)?;
            if FileType::from_raw_mode(info.st_mode) == FileType::Directory {
                children.push(file.to_owned());
            } else if empty {
                unlinkat(&dir, file, AtFlags::empty())?;
            } else {
                count.files = count.files.saturating_add(1);
                count.bytes = count.bytes.saturating_add(info.st_size.max(0) as u64);
            }
        }
        loop {
            if let Some(child) = children.pop() {
                parents.push((name, here.st_ino, children));
                dir = openat(&dir, &child, flags(), Mode::empty())?;
                name = child;
                break;
            }
            let above = openat(&dir, "..", flags(), Mode::empty())?;
            let parent = fstat(&above)?;
            let expected = parents.last().map_or(root.st_ino, |p| p.1);
            if (parent.st_dev, parent.st_ino) != (root.st_dev, expected) {
                return Err(Errno::BUSY);
            }
            if empty {
                let now = statat(&above, &name, AtFlags::SYMLINK_NOFOLLOW)?;
                if (now.st_dev, now.st_ino) != (here.st_dev, here.st_ino) {
                    return Err(Errno::BUSY);
                }
                unlinkat(&above, &name, AtFlags::REMOVEDIR)?;
            }
            let Some((previous, _, rest)) = parents.pop() else {
                return Ok(());
            };
            name = previous;
            children = rest;
            here = parent;
            dir = above;
        }
    }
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

pub(crate) fn clear_folders(store: &Store, log: &crate::Log, free: impl Fn(i64) -> bool) -> bool {
    let done = match root(store) {
        Err(Errno::NOENT) => true,
        Ok(root) => clear(store, &root, free).is_ok(),
        Err(_) => false,
    };
    if !done {
        log.line(
            "A chat folder couldn't be taken away. Nonlinear will try again at the next start.",
        );
    }
    done
}

fn clear(store: &Store, root: &OwnedFd, free: impl Fn(i64) -> bool) -> Result<()> {
    let mut result = Ok(());
    for entry in Dir::read_from(root)? {
        let entry = entry?;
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
        let taken = match gone {
            Ok(Some(true) | None) if !free(id) => Err(Errno::BUSY),
            Ok(Some(true)) => contents(root, entry.file_name(), true, &mut ChatFolder::default()),
            // A folder with no record might belong to another copy of the database.
            Ok(None) => match unlinkat(root, name, AtFlags::REMOVEDIR) {
                Err(Errno::NOTEMPTY | Errno::NOTDIR) => continue,
                other => other,
            },
            Ok(Some(false)) => continue,
            Err(_) => Err(Errno::IO),
        };
        if let Err(why) = taken {
            result = Err(why);
        }
    }
    result
}

pub(crate) fn instructions(store: &Store, chat: i64) -> Result<Option<&'static str>> {
    let dir = openat(root(store)?, chat.to_string(), flags(), Mode::empty())?;
    let kind = |dir: &OwnedFd, name: &str| match statat(dir, name, AtFlags::SYMLINK_NOFOLLOW) {
        Ok(info) => Ok(Some(FileType::from_raw_mode(info.st_mode))),
        Err(Errno::NOENT) => Ok(None),
        Err(e) => Err(e),
    };
    for name in [
        "CLAUDE.md",
        "CLAUDE.local.md",
        "AGENTS.md",
        "AGENTS.override.md",
        "GEMINI.md",
        ".mcp.json",
    ] {
        if kind(&dir, name)?.is_some() {
            return Ok(Some(name));
        }
    }
    match kind(&dir, ".claude")? {
        Some(FileType::Directory) => {
            let folder = openat(&dir, ".claude", flags(), Mode::empty())?;
            if kind(&folder, "CLAUDE.md")?.is_some() {
                return Ok(Some(".claude/CLAUDE.md"));
            }
            match kind(&folder, "rules")? {
                Some(FileType::Directory) => {
                    let rules = openat(&folder, "rules", flags(), Mode::empty())?;
                    for entry in Dir::read_from(&rules)? {
                        if !matches!(entry?.file_name().to_bytes(), b"." | b"..") {
                            return Ok(Some(".claude/rules"));
                        }
                    }
                    Ok(None)
                }
                Some(FileType::Symlink) => Ok(Some(".claude/rules")),
                _ => Ok(None),
            }
        }
        // The program could follow the link. We must not look through it.
        Some(FileType::Symlink) => Ok(Some(".claude")),
        _ => Ok(None),
    }
}
