//! The page chooses a number. Only the Mac's dialog chooses a destination.
use std::collections::{HashMap, HashSet};
use std::io::{self, Write};
use std::path::{Path, PathBuf};

use nonlinear_core::PageForExport;
use nonlinear_wire::name_key;
use serde_json::{Value, json};

use crate::{Desk, copies::plain_name, downloaded::mark_as_downloaded};

pub(super) fn save(desk: &dyn Desk, pages: Vec<PageForExport>) -> Result<Value, String> {
    if pages.is_empty() {
        return Err(
            "No shared pages to export. To export a private page, open it and choose Export."
                .into(),
        );
    }
    let Some(folder) = desk.pick_folder("Choose where to save the Markdown files") else {
        return Ok(Value::Null);
    };
    write(&folder, pages)
        .map(|path| json!(path))
        .map_err(|e| format!("Couldn’t export the pages. Choose another folder and try again. {e}"))
}

fn write(folder: &Path, pages: Vec<PageForExport>) -> io::Result<PathBuf> {
    let time = jiff::Timestamp::now().strftime("%Y-%m-%dT%H-%M-%SZ");
    let root = tempfile::Builder::new()
        .prefix(&format!("Pages {time} "))
        .tempdir_in(folder)?
        .keep();
    let mut paths = HashMap::new();
    let mut made = HashSet::new();
    let mut used = HashSet::new();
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
        file.write_all(page.text.as_bytes())?;
        file.flush()?;
        mark_as_downloaded(file.as_file())?;
        file.persist_noclobber(parent.join(format!("{stem}.md")))
            .map_err(|e| e.error)?;
        paths.insert(page.id, parent.join(stem));
    }
    Ok(root)
}
