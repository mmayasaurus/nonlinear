//! The files of the window: one page, and what it is made of. They hold nothing about
//! anybody, so they need no key. Whatever the page shows it asks for afterwards, apart from
//! how it looks: see `look.rs`.

use std::borrow::Cow;

use axum::body::Body;
use axum::http::header::{
    CACHE_CONTROL, CONTENT_SECURITY_POLICY, CONTENT_TYPE, REFERRER_POLICY, X_CONTENT_TYPE_OPTIONS,
};
use axum::http::{HeaderName, HeaderValue, StatusCode};
use axum::response::Response;

use base64::{Engine, engine::general_purpose::STANDARD};
use sha2::{Digest, Sha256};

use crate::look::Look;
use crate::refusal::Refusal;

/// What the page may load, and where from: from here, and nothing else. It goes with every
/// file, because a worker goes by what came with its own.
///
/// The checksum is that of the one small `<style>` that React Aria puts into the page.
/// Pictures, films and sound of an issue are fetched with the key and shown from memory.
const POLICY: &str = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; \
                      style-src 'self' 'sha256-38RhXrc7EdReTKsOm23ZPOCUgniTUUcjky8QOOrQx6o='; \
                      img-src 'self' blob: data:; media-src blob:; font-src 'self'; \
                      connect-src 'self'; worker-src 'self'; frame-src 'self'; \
                      base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

/// Only these pages may stand in a frame.
const DIAGRAM: &str = "/diagram";
pub(crate) const FRAMES: &[&str] = &["/frame", DIAGRAM];

/// What a screen may do there: look like something, with what is in it. The frame itself has a
/// `sandbox` without scripts, and the core cleans the HTML and CSS before saving them.
const FRAME_POLICY: &str = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; \
                            font-src data:; base-uri 'none'; form-action 'none'; \
                            frame-ancestors 'self'";

const NOT_BUILT: &str = "\
Nonlinear is running, but this copy of it was built without its window.

To build it, run this in the folder with Nonlinear's code:

    cd web && npm ci && npm run build && cd ..
    cargo build --package nonlinear-server --features pages
";

/// Gives a file of the page by its name, such as `assets/index.js`.
type Files = fn(&str) -> Option<Cow<'static, [u8]>>;

#[cfg(feature = "pages")]
fn built(name: &str) -> Option<Cow<'static, [u8]>> {
    #[derive(rust_embed::Embed)]
    #[folder = "../../web/dist"]
    struct Built;

    Built::get(name).map(|file| file.data)
}

#[cfg(not(feature = "pages"))]
fn built(_: &str) -> Option<Cow<'static, [u8]>> {
    None
}

/// The page itself, whichever screen it is for.
pub(crate) fn page(look: Look) -> Response {
    page_of(built, look)
}

/// A file that the page is made of, by its name under `/assets/`.
pub(crate) fn asset(name: &str) -> Result<Response, Refusal> {
    asset_of(built, name)
}

/// The window puts a screen into this one, and only there does the policy above count for it: a
/// page that is written into a frame without an address goes by the policy of ours.
pub(crate) fn frame(path: &str) -> Result<Response, Refusal> {
    if path == DIAGRAM {
        // Only this script from the build runs. No other asset can be
        // fetched from this sandbox. Diagram text never goes into the HTML.
        let script = built("diagram.js").ok_or_else(nothing_there)?;
        let hash = STANDARD.encode(Sha256::digest(&script));
        let policy = format!(
            "default-src 'none'; script-src 'sha256-{hash}'; style-src 'unsafe-inline'; base-uri 'none'; \
             form-action 'none'; frame-ancestors 'self'; sandbox allow-scripts"
        );
        let html = [
            b"<!DOCTYPE html><title>Diagram</title><body><script>".as_slice(),
            &script,
            b"</script>",
        ]
        .concat();
        let mut response = file(StatusCode::OK, "text/html; charset=utf-8", html.into());
        response.headers_mut().insert(
            CONTENT_SECURITY_POLICY,
            HeaderValue::from_str(&policy).map_err(|_| nothing_there())?,
        );
        return Ok(response);
    }
    let empty = Cow::Borrowed(&b"<!DOCTYPE html><title>Screen</title>"[..]);
    let mut response = file(StatusCode::OK, "text/html; charset=utf-8", empty);
    let policy = HeaderValue::from_static(FRAME_POLICY);
    response
        .headers_mut()
        .insert(CONTENT_SECURITY_POLICY, policy);
    Ok(response)
}

/// The part of the look that can't stand in the page itself.
pub(crate) fn look(look: &Look) -> Response {
    let sheet = look.sheet().into_bytes();
    file(StatusCode::OK, "text/css; charset=utf-8", sheet.into())
}

fn page_of(files: Files, look: Look) -> Response {
    match files("index.html") {
        Some(page) => {
            let worn = look.put_on(&String::from_utf8_lossy(&page)).into_bytes();
            file(StatusCode::OK, "text/html; charset=utf-8", worn.into())
        }
        None => {
            let words = Cow::Borrowed(NOT_BUILT.as_bytes());
            let status = StatusCode::SERVICE_UNAVAILABLE;
            file(status, "text/plain; charset=utf-8", words)
        }
    }
}

fn asset_of(files: Files, name: &str) -> Result<Response, Refusal> {
    let found = files(&format!("assets/{name}")).ok_or_else(nothing_there)?;
    Ok(file(StatusCode::OK, kind(name), found))
}

pub(crate) fn nothing_there() -> Refusal {
    Refusal::new(
        StatusCode::NOT_FOUND,
        "Nonlinear has no page at that address. Go back to the start, at the address \"/\".",
    )
}

fn file(status: StatusCode, kind: &'static str, bytes: Cow<'static, [u8]>) -> Response {
    let mut response = Response::new(match bytes {
        Cow::Borrowed(bytes) => Body::from(bytes),
        Cow::Owned(bytes) => Body::from(bytes),
    });
    *response.status_mut() = status;
    let headers = response.headers_mut();
    for (name, value) in [
        (CONTENT_TYPE, kind),
        (CONTENT_SECURITY_POLICY, POLICY),
        (X_CONTENT_TYPE_OPTIONS, "nosniff"),
        (REFERRER_POLICY, "no-referrer"),
        // No other page may show any of it, whatever it is loaded as.
        (
            HeaderName::from_static("cross-origin-resource-policy"),
            "same-origin",
        ),
        // The next version is at the same addresses, and nothing is kept on the disk.
        (CACHE_CONTROL, "no-store"),
    ] {
        headers.insert(name, HeaderValue::from_static(value));
    }
    response
}

/// What a file is, by its ending. With `nosniff` a browser takes our word for it.
fn kind(name: &str) -> &'static str {
    let ending = name.rsplit_once('.').map_or("", |(_, ending)| ending);
    match ending {
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" => "application/json",
        "wasm" => "application/wasm",
        "woff2" => "font/woff2",
        "ttf" => "font/ttf",
        "otf" => "font/otf",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" => "image/jpeg",
        "webp" => "image/webp",
        "txt" => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

/// Whether this can be the name of a file under `/assets/`: folders with plain names, and
/// none that begins with a dot.
pub(crate) fn is_a_file(name: &str) -> bool {
    name.split('/').all(|part| {
        let plain = |b: u8| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.');
        !part.is_empty() && !part.starts_with('.') && part.bytes().all(plain)
    })
}

/// Whether this can be the address of a screen, such as `/issues/ABC-12`. One with a dot is
/// meant for a file. What stands for a dot or a slash in another way is refused as well,
/// and so is a second slash at the start, which begins another computer's name.
pub(crate) fn is_a_screen(path: &str) -> bool {
    let Some(rest) = path.strip_prefix('/') else {
        return false;
    };
    if rest.starts_with('/') || rest.contains("//") {
        return false;
    }
    let mut bytes = rest.bytes();
    while let Some(byte) = bytes.next() {
        let fine = match byte {
            b'%' => {
                let mut digit = || char::from(bytes.next()?).to_digit(16);
                let both = digit().and_then(|first| Some(first * 16 + digit()?));
                both.is_some_and(|b| b == 0x20 || b >= 0x80)
            }
            _ => byte.is_ascii_alphanumeric() || matches!(byte, b'/' | b'-' | b'_' | b'~'),
        };
        if !fine {
            return false;
        }
    }
    true
}

#[cfg(test)]
#[path = "pages_tests.rs"]
mod pages_tests;
