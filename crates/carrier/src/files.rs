//! The files of the phone's app, read once when it starts. No request ever leads to the disk.

use std::collections::HashMap;
use std::fs;
use std::io::{self, ErrorKind};
use std::path::Path;

use axum::body::Bytes;

#[derive(Default)]
pub struct AppFiles(HashMap<String, (&'static str, Bytes)>);

impl AppFiles {
    /// Everything in this folder. `index.html` has to be there.
    pub fn read(folder: &Path) -> io::Result<AppFiles> {
        let mut files = HashMap::new();
        let mut folders = vec![(folder.to_owned(), String::new())];
        while let Some((folder, at)) = folders.pop() {
            for entry in fs::read_dir(folder)? {
                let entry = entry?;
                let name = entry.file_name().into_string().map_err(|_| {
                    io::Error::new(ErrorKind::InvalidData, "a file has a name that isn't text")
                })?;
                if name.starts_with('.') {
                    continue;
                }
                let at = format!("{at}/{name}");
                // What is only a link could lead anywhere, so it is passed over.
                let kind = entry.file_type()?;
                if kind.is_dir() {
                    folders.push((entry.path(), at));
                } else if kind.is_file() {
                    files.insert(at, (kind_of(&name), fs::read(entry.path())?.into()));
                }
            }
        }
        let page = files.remove("/index.html").ok_or_else(|| {
            io::Error::new(ErrorKind::NotFound, "there is no index.html in that folder")
        })?;
        files.insert("/index.html".into(), page.clone());
        files.insert("/".into(), page);
        Ok(AppFiles(files))
    }

    pub(crate) fn get(&self, path: &str) -> Option<(&'static str, Bytes)> {
        let (kind, bytes) = self.0.get(path)?;
        // Everybody gets the same bytes, not a copy.
        Some((kind, bytes.clone()))
    }
}

fn kind_of(name: &str) -> &'static str {
    match name.rsplit_once('.').map(|(_, ending)| ending) {
        Some("html") => "text/html; charset=utf-8",
        Some("js" | "mjs") => "text/javascript; charset=utf-8",
        Some("css") => "text/css; charset=utf-8",
        Some("json") => "application/json",
        Some("webmanifest") => "application/manifest+json",
        Some("svg") => "image/svg+xml",
        Some("png") => "image/png",
        Some("ico") => "image/x-icon",
        Some("woff2") => "font/woff2",
        Some("wasm") => "application/wasm",
        Some("txt") => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}
