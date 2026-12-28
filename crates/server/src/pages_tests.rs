//! How the files are handed out, with a few made up ones.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::borrow::Cow;

use axum::body::to_bytes;

use super::{asset_of, page_of};
use crate::look::Look;

fn files(name: &str) -> Option<Cow<'static, [u8]>> {
    let there = [
        "index.html",
        "secret.json",
        ".vite/parts.json",
        "assets/index.js",
        "assets/pdf.worker.mjs",
        "assets/look.css",
        "assets/fonts/plain.woff2",
        "assets/wasm/pictures.wasm",
        "assets/cmaps/Japan1.bcmap",
        "assets/mark.svg",
    ];
    let found = there.iter().find(|there| **there == name)?;
    Some(Cow::Borrowed(found.as_bytes()))
}

#[tokio::test]
async fn a_file_is_what_its_ending_says() {
    for (name, kind) in [
        ("index.js", "text/javascript; charset=utf-8"),
        ("pdf.worker.mjs", "text/javascript; charset=utf-8"),
        ("look.css", "text/css; charset=utf-8"),
        ("fonts/plain.woff2", "font/woff2"),
        ("wasm/pictures.wasm", "application/wasm"),
        ("cmaps/Japan1.bcmap", "application/octet-stream"),
        ("mark.svg", "image/svg+xml"),
    ] {
        let file = asset_of(files, name).unwrap();
        assert_eq!(file.headers()["content-type"], kind, "{name}");
        // A picture with a script in it runs nothing either.
        let policy = file.headers()["content-security-policy"].to_str().unwrap();
        assert!(policy.starts_with("default-src 'none'; script-src 'self'"));
        let bytes = to_bytes(file.into_body(), 1000).await.unwrap();
        assert_eq!(bytes, format!("assets/{name}"));
    }
    assert!(asset_of(files, "nothing.js").is_err());
    let page = page_of(files, Look::default());
    assert_eq!(page.status(), 200);
    assert_eq!(page.headers()["content-type"], "text/html; charset=utf-8");
}

#[tokio::test]
async fn the_page_says_first_how_it_looks() {
    let page = |name: &str| {
        let page: &[u8] = b"<!doctype html>\n<html lang=\"en\">\n<p>&lt;html</p></html>";
        (name == "index.html").then_some(Cow::Borrowed(page))
    };
    let page = page_of(page, Look::default());
    let bytes = to_bytes(page.into_body(), 1000).await.unwrap();
    assert_eq!(
        String::from_utf8(bytes.into()).unwrap(),
        "<!doctype html>\n<html data-theme=\"fleece-light\" data-mode=\"mac\" \
         data-font=\"atkinson\" lang=\"en\">\n<p>&lt;html</p></html>"
    );
}
