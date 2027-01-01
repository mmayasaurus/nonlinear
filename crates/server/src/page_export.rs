//! The page chooses a number. Only the Mac's dialog chooses a destination.
use std::collections::{HashMap, HashSet};
use std::io::{self, Write};
use std::path::{Path, PathBuf};

use nonlinear_core::{Actor, FileIn, PageForExport, Store, file_addresses};
use nonlinear_wire::name_key;
use serde_json::{Value, json};

use crate::{Desk, copies::plain_name, downloaded::mark_as_downloaded};

/// Where each file of these pages is kept, by its number. Looked up before the dialog, which can
/// stay open for as long as somebody likes and holds nothing of the data folder. Nothing if it is
/// missing or damaged.
type Kept = HashMap<i64, Option<PathBuf>>;

pub(super) fn find(store: &Store, pages: Vec<PageForExport>) -> (Vec<PageForExport>, Kept) {
    let files = pages.iter().flat_map(|page| &page.files);
    let kept = files
        .map(|file| {
            let found = store.blob_for(Actor::Owner, &file.sha, false);
            (file.id, found.ok().map(|kept| kept.path))
        })
        .collect();
    (pages, kept)
}

pub(super) fn save(
    desk: &dyn Desk,
    (pages, kept): (Vec<PageForExport>, Kept),
) -> Result<Value, String> {
    if pages.is_empty() {
        return Err(
            "No shared pages to export. To export a private page, open it and choose Export."
                .into(),
        );
    }
    let Some(folder) = desk.pick_folder("Choose where to save the Markdown files") else {
        return Ok(Value::Null);
    };
    write(&folder, pages, &kept)
        .map(|path| json!(path))
        .map_err(|e| format!("Couldn’t export the pages. Choose another folder and try again. {e}"))
}

fn write(folder: &Path, pages: Vec<PageForExport>, kept: &Kept) -> io::Result<PathBuf> {
    let time = jiff::Timestamp::now().strftime("%Y-%m-%dT%H-%M-%SZ");
    let root = tempfile::Builder::new()
        .prefix(&format!("Pages {time} "))
        .tempdir_in(folder)?
        .keep();
    let mut paths = HashMap::new();
    let mut made = HashSet::new();
    let mut used = HashSet::new();
    let files = copy_files(kept, &root, &pages)?;
    // Taken, so that no page and no folder for its children lands on them.
    used.insert(root.join(name_key("files")));
    for page in pages {
        let parent = page.parent.and_then(|id| paths.get(&id)).unwrap_or(&root);
        if parent != &root && made.insert(parent.clone()) {
            std::fs::create_dir(parent)?;
        }
        // Leave room for a suffix. Both the file and a folder for children need a free name.
        let mut name = plain_name(&page.name);
        while name.len() > 220 {
            name.pop();
        }
        let mut stem = name.clone();
        let mut number = 1;
        while used.contains(&parent.join(name_key(&stem)))
            || used.contains(&parent.join(name_key(&format!("{stem}.md"))))
        {
            number += 1;
            stem = format!("{name} {number}");
        }
        used.insert(parent.join(name_key(&stem)));
        used.insert(parent.join(name_key(&format!("{stem}.md"))));
        let mut file = tempfile::NamedTempFile::new_in(parent)?;
        // The folder of the files stands beside the first pages, and this one can be further in.
        let steps = parent
            .strip_prefix(&root)
            .map_or(0, |inside| inside.components().count());
        file.write_all(with_files(&page.text, &files, steps).as_bytes())?;
        file.flush()?;
        mark_as_downloaded(file.as_file())?;
        file.persist_noclobber(parent.join(format!("{stem}.md")))
            .map_err(|e| e.error)?;
        paths.insert(page.id, parent.join(stem));
    }
    Ok(root)
}

/// Copies the files that the pages show into one folder, each under a name of its own. Gives back
/// that name by the number of the file. One that can't be copied doesn't keep the pages from being
/// written: a list beside the others says which it is.
fn copy_files(
    kept: &Kept,
    root: &Path,
    pages: &[PageForExport],
) -> io::Result<HashMap<i64, String>> {
    let mut names = HashMap::new();
    let mut used = HashSet::new();
    let mut missing = Vec::new();
    let folder = root.join("files");
    for file in pages.iter().flat_map(|page| &page.files) {
        if names.contains_key(&file.id) {
            continue;
        }
        if names.is_empty() && missing.is_empty() {
            std::fs::create_dir(&folder)?;
        }
        let whole = plain_name(&file.name);
        let (stem, ending) = match whole.rsplit_once('.') {
            Some((stem, ending)) if !stem.is_empty() => (stem, format!(".{ending}")),
            _ => (whole.as_str(), String::new()),
        };
        let mut name = whole.clone();
        let mut number = 1;
        while !used.insert(name_key(&name)) {
            number += 1;
            name = format!("{stem} {number}{ending}");
            // The original can already be as long as the disk takes.
            if nonlinear_core::file_name(&name).is_err() {
                name = FileIn::numbered_name(&whole, number);
            }
        }
        let copied = kept
            .get(&file.id)
            .and_then(Option::as_ref)
            .ok_or_else(|| io::Error::from(io::ErrorKind::NotFound))
            .and_then(|path| {
                let mut copy = tempfile::NamedTempFile::new_in(&folder)?;
                io::copy(&mut std::fs::File::open(path)?, &mut copy)?;
                mark_as_downloaded(copy.as_file())?;
                copy.persist_noclobber(folder.join(&name))
                    .map_err(|e| e.error)?;
                Ok(())
            });
        match copied {
            Ok(()) => {
                names.insert(file.id, name);
            }
            Err(_) => missing.push(format!("{} (file {})", file.name, file.id)),
        }
    }
    if !missing.is_empty() {
        missing.sort_unstable();
        missing.dedup();
        let mut name = String::from("Missing files.txt");
        while !used.insert(name_key(&name)) {
            name.insert_str(0, "0 ");
        }
        std::fs::write(
            folder.join(name),
            format!("These files couldn’t be copied:\n{}\n", missing.join("\n")),
        )?;
    }
    Ok(names)
}

/// The text with the addresses that its files have in the export, `steps` folders further in.
fn with_files(text: &str, files: &HashMap<i64, String>, steps: usize) -> String {
    let mut out = String::with_capacity(text.len());
    let mut done = 0;
    for (at, id) in file_addresses(text) {
        let Some(name) = files.get(&id) else { continue };
        out.push_str(&text[done..at.start]);
        out.push_str(&"../".repeat(steps));
        out.push_str("files/");
        // A blank or a bracket would end the address.
        for byte in name.bytes() {
            if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.') {
                out.push(char::from(byte));
            } else {
                out.push_str(&format!("%{byte:02X}"));
            }
        }
        done = at.end;
    }
    out.push_str(&text[done..]);
    out
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;

    /// The Mac takes "Files" and "files" for the same folder.
    #[test]
    fn a_page_named_files_and_the_files_of_the_pages_both_get_out() {
        let top = tempfile::tempdir().unwrap();
        let blob = top.path().join("blob");
        std::fs::write(&blob, "one").unwrap();
        let page = |id, parent, name: &str, file: i64| PageForExport {
            id,
            parent,
            name: name.into(),
            text: format!("![](/file/{file}#width=50)"),
            files: vec![nonlinear_core::FileForExport {
                id: file,
                name: "a b.png".into(),
                sha: String::new(),
            }],
        };
        let pages = vec![page(1, None, "Files", 1), page(2, Some(1), "Inside", 2)];
        let kept = Kept::from([(1, Some(blob.clone())), (2, Some(blob))]);
        let root = write(top.path(), pages, &kept).unwrap();
        let read = |path: &str| std::fs::read_to_string(root.join(path)).unwrap();
        assert_eq!(read("Files 2.md"), "![](files/a%20b.png#width=50)");
        assert_eq!(
            read("Files 2/Inside.md"),
            "![](../files/a%20b%202.png#width=50)"
        );
        assert_eq!(read("files/a b.png") + &read("files/a b 2.png"), "oneone");

        let long = format!("{}.png", "a".repeat(251));
        let mut pages = vec![page(1, None, "One", 1), page(2, None, "Two", 2)];
        for one in &mut pages {
            one.files[0].name = long.clone();
        }
        let root = write(top.path(), pages, &kept).unwrap();
        let second = FileIn::numbered_name(&long, 2);
        assert_eq!(
            std::fs::read_to_string(root.join("Two.md")).unwrap(),
            format!("![](files/{second}#width=50)")
        );
        assert!(root.join("files").join(second).is_file());
    }
}
