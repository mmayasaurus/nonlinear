//! What a browser gets: the phone's app, and what a page from another address may do. These are
//! the requests that a browser sends, without a browser.

use std::fs;
use std::path::Path;

use nonlinear_wire::carry::{APP_HEADERS, CarrierPart, May};

use crate::raw::Answer;
use crate::{Kit, Seen, Stop, as_it_is, not_looked_at, same, wrong};

pub(crate) fn the_app_comes_byte_for_byte_with_the_right_headers(kit: &Kit) -> Seen {
    if !kit.has(CarrierPart::App)? {
        return not_looked_at("it doesn't name the part `app`");
    }
    let Some(app) = &kit.app else {
        return not_looked_at("the kit wasn't told where the files of the app are");
    };
    let web = kit.web()?;
    let unread = |error| Stop::Wrong(format!("The kit can't read the app's files: {error}"));
    let mut folders = vec![(app.clone(), String::new())];
    let mut files = 0;
    while let Some((folder, at)) = folders.pop() {
        for entry in fs::read_dir(folder).map_err(unread)? {
            let entry = entry.map_err(unread)?;
            let path = format!("{at}/{}", entry.file_name().to_string_lossy());
            let kind = entry.file_type().map_err(unread)?;
            if entry.file_name().to_string_lossy().starts_with('.') || kind.is_symlink() {
                let got = web.send("GET", &path, &[], b"")?;
                same("a hidden file or link", &got.status, &404)?;
                continue;
            }
            if kind.is_dir() {
                folders.push((entry.path(), path));
                continue;
            }
            let bytes = fs::read(entry.path()).map_err(unread)?;
            files += 1;
            let paths = if path == "/index.html" {
                vec!["/", &path]
            } else {
                vec![&*path]
            };
            for path in paths {
                let got = web.send("GET", path, &[], b"")?;
                same(&format!("the status of {path}"), &got.status, &200)?;
                same(&format!("the bytes of {path}"), &got.body, &bytes)?;
                for (name, value) in APP_HEADERS {
                    let what = format!("the header {name} of {path}");
                    same(&what, &got.header(name), &Some(value))?;
                }
                let kind = got.header("content-type").unwrap_or("none");
                if !kind.starts_with(kind_of(Path::new(path))) {
                    return wrong(format!("{path} comes as {kind}"));
                }
            }
        }
    }
    same("whether there was a file at all", &(files > 0), &true)?;
    let nobody = web.send("GET", "/v1/nothing", &[], b"")?;
    // A service that hands out the files by itself may say 405, or point to the file's own path.
    for (method, path) in [
        ("POST", "/"),
        ("PUT", "/index.html"),
        ("DELETE", "/"),
        ("OPTIONS", "/"),
    ] {
        let got = web.send(method, path, &[], b"")?;
        if got != nobody && got.status != 405 {
            return wrong(format!(
                "{method} {path} got {}, and not 404 or 405",
                got.status
            ));
        }
    }
    for path in ["/index%2Ehtml", "//index.html"] {
        let got = web.send("GET", path, &[], b"")?;
        let to_the_file = matches!(got.status, 301 | 302 | 307 | 308)
            && got.header("location") == Some("/index.html");
        if got != nobody && !to_the_file {
            return wrong(format!(
                "GET {path} got {}, and neither 404 nor the way to /index.html",
                got.status
            ));
        }
    }
    Ok(())
}

/// How the kind of a file has to begin. Empty: any.
fn kind_of(path: &Path) -> &'static str {
    match path.extension().and_then(|ending| ending.to_str()) {
        None if path == Path::new("/") => "text/html",
        Some("html") => "text/html",
        Some("js") => "text/javascript",
        Some("css") => "text/css",
        Some("svg") => "image/svg+xml",
        Some("png") => "image/png",
        Some("woff2") => "font/woff2",
        Some("wasm") => "application/wasm",
        Some("webmanifest") => "application/manifest+json",
        _ => "",
    }
}

pub(crate) fn a_page_from_the_named_address_gets_through_and_from_any_other_gets_the_404(
    kit: &Kit,
) -> Seen {
    const APP: &str = "https://app.example";
    crate::marks::room(kit, 2, 0)?;
    let web = kit.web()?;
    let one = kit.open(May::Both)?;
    let mut now = as_it_is(&[(&one.key, May::Both)]);
    let place = format!("/v1/place/{}", one.name.as_str());
    let after = format!("{place}/after/0/0");
    let key = format!("Bearer {}", one.key.as_str());
    let home = format!("Bearer {}", kit.home.as_str());
    let as_json = "application/json";
    let send = |method: &str, path: &str, origin: &str, key: &str, body: &[u8]| {
        let headers = [
            ("origin", origin),
            ("authorization", key),
            ("content-type", as_json),
        ];
        web.send(method, path, &headers, body)
    };
    // The question that a browser asks first. It never has the key.
    let before = |path: &str, origin: &str, method: &str| {
        let headers = [
            ("origin", origin),
            ("access-control-request-method", method),
            (
                "access-control-request-headers",
                "authorization,content-type",
            ),
        ];
        web.send("OPTIONS", path, &headers, b"")
    };
    let nobody = web.send("GET", "/v1/nothing", &[], b"")?;

    // As long as the home has named nobody, no page gets in.
    same(
        "beforehand, with nobody named",
        &before(&after, APP, "GET")?,
        &nobody,
    )?;
    let got = send("GET", &after, APP, &key, b"")?;
    same("a page, with nobody named", &got, &nobody)?;

    now.app_at = Some(APP.into());
    kit.carrier.place(&kit.home, &one.name, &now)?;
    for (path, method) in [(&after, "GET"), (&place, "POST")] {
        let got = before(path, APP, method)?;
        same("the status beforehand", &got.status, &204)?;
        is_open_to(&got, APP)?;
        let methods = got.header("access-control-allow-methods");
        same("the methods", &methods, &Some("GET, POST"))?;
        let headers = got.header("access-control-allow-headers");
        same(
            "the headers",
            &headers,
            &Some("Authorization, Content-Type"),
        )?;
    }
    let calls = [
        ("GET", &after, Vec::new()),
        ("POST", &place, one.mail(1)?.0),
    ];
    for (method, path, body) in &calls {
        let got = send(method, path, APP, &key, body)?;
        same("the status for the app", &got.status, &200)?;
        is_open_to(&got, APP)?;
        let ours = got.header("access-control-expose-headers");
        same("what a page may see of it", &ours, &Some("nonlinear"))?;
        let got = send(method, path, APP, &home, body)?;
        same("the app with a wrong key", &got, &nobody)?;
    }
    let got = send("POST", &place, APP, &key, b"no frame")?;
    same("a mistake of the app", &got.status, &400)?;
    is_open_to(&got, APP)?;

    let own = format!("http://{}", web.host);
    for (method, path, body) in [
        ("GET", &after, Vec::new()),
        ("POST", &place, one.mail(2)?.0),
    ] {
        let got = send(method, path, &own, &key, &body)?;
        same("the carrier's own page", &got.status, &200)?;
    }
    let others = [
        "https://app.example.net",
        "http://app.example",
        "https://app.example:444",
        "https://APP.example",
        "null",
        "*",
    ];
    for origin in others {
        let got = before(&after, origin, "GET")?;
        same(&format!("beforehand, from {origin}"), &got, &nobody)?;
        for (method, path, body) in &calls {
            let got = send(method, path, origin, &key, body)?;
            same(&format!("{method} from {origin}"), &got, &nobody)?;
        }
    }
    let got = before(&place, APP, "DELETE")?;
    same("beforehand, for a call of the home", &got, &nobody)?;
    // What belongs to the home is open to no page, not even with its key.
    let name = nonlinear_wire::carry::PlaceId::random()?;
    let another = format!("/v1/place/{}", name.as_str());
    let now = serde_json::to_vec(&now).unwrap_or_default();
    for origin in [APP, &own] {
        for (method, path, body) in [
            ("GET", "/v1/about", &b""[..]),
            ("POST", "/v1/exchange", &[0, 0, 0, 2, b'{', b'}']),
            ("PUT", &another, &now),
            ("DELETE", &place, b""),
        ] {
            let got = send(method, path, origin, &home, body)?;
            same(&format!("{method} {path} from a page"), &got, &nobody)?;
            let got = before(path, origin, method)?;
            same(&format!("beforehand for {method} {path}"), &got, &nobody)?;
        }
    }
    kit.carrier
        .place(&kit.home, &one.name, &as_it_is(&[(&one.key, May::Both)]))?;
    same(
        "beforehand, after removing the address",
        &before(&after, APP, "GET")?,
        &nobody,
    )?;
    same(
        "a page whose address was removed",
        &send("GET", &after, APP, &key, b"")?,
        &nobody,
    )?;
    same("the mail after all that", &kit.mail(&one.name)?.len(), &2)
}

fn is_open_to(got: &Answer, origin: &str) -> Seen {
    let to = got.header("access-control-allow-origin");
    same("whom it is open to", &to, &Some(origin))?;
    let cookies = got.header("access-control-allow-credentials");
    same("whether it takes cookies", &cookies, &None)
}
