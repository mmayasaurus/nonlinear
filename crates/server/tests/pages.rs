//! The files of the window: what comes with them, and that nothing private is in them.
//! With the feature `pages` these are the real ones, from `web/dist`.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

#[cfg(feature = "pages")]
use std::collections::BTreeSet;

use common::open::{Got, Open, holds, open};
use nonlinear_core::testing::owner_ctx;
use serde_json::json;

const POLICY: &str = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' \
    'sha256-38RhXrc7EdReTKsOm23ZPOCUgniTUUcjky8QOOrQx6o='; img-src 'self' blob: data:; \
    media-src blob:; font-src 'self'; connect-src 'self'; worker-src 'self'; frame-src 'self'; \
    base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

/// A file as a browser asks for it, without a key.
fn get(s: &Open, address: &str) -> Got {
    s.send(
        &format!("GET {address}"),
        &[("Sec-Fetch-Site", "none")],
        b"",
    )
}

/// The addresses under `/assets/` that the page names, if this program has the page.
fn assets(page: &Got) -> Vec<String> {
    let page = String::from_utf8_lossy(&page.body);
    let quoted = page.split('"').filter(|part| part.starts_with("/assets/"));
    let assets: Vec<String> = quoted.map(str::to_owned).collect();
    assert_eq!(!assets.is_empty(), cfg!(feature = "pages"), "{page}");
    assets
}

#[test]
fn pages_say_what_they_may_load() {
    let s = open();
    let page = get(&s, "/");
    let mut all = vec![("/".to_owned(), page.clone())];
    // The empty canvas frame runs and loads nothing. Only the diagram frame runs our script.
    let diagram = get(&s, "/diagram");
    if cfg!(feature = "pages") {
        assert_eq!(diagram.status, 200);
        let policy = &diagram.headers["content-security-policy"];
        assert!(policy.starts_with("default-src 'none'; script-src 'sha256-"));
        assert!(policy.contains("style-src 'unsafe-inline';"));
        assert!(policy.ends_with("frame-ancestors 'self'; sandbox allow-scripts"));
        let html = String::from_utf8_lossy(&diagram.body);
        assert_eq!(html.matches("</script>").count(), 1);
        assert!(!html.contains("givenKey"));
    } else {
        assert_eq!(diagram.status, 404);
    }
    let frame = get(&s, "/frame");
    let policy = &frame.headers["content-security-policy"];
    assert!(policy.contains("default-src 'none'; style-src 'unsafe-inline'"));
    assert!(policy.contains("frame-ancestors 'self'") && !policy.contains("script-src"));
    assert!(
        frame.body.len() < 60,
        "{}",
        String::from_utf8_lossy(&frame.body)
    );
    all.extend(assets(&page).into_iter().map(|asset| {
        let got = get(&s, &asset);
        assert_eq!(got.status, 200, "{asset}");
        (asset, got)
    }));
    for (address, got) in all {
        for (name, value) in [
            ("content-security-policy", POLICY),
            ("x-content-type-options", "nosniff"),
            ("referrer-policy", "no-referrer"),
            ("cross-origin-resource-policy", "same-origin"),
            ("cache-control", "no-store"),
        ] {
            assert_eq!(got.headers[name], value, "{address}");
        }
        let kind = &got.headers["content-type"];
        let expected = match address.rsplit_once('.') {
            Some((_, "js")) => "text/javascript; charset=utf-8",
            Some((_, "css")) => "text/css; charset=utf-8",
            Some(_) => continue,
            None if cfg!(feature = "pages") => "text/html; charset=utf-8",
            None => "text/plain; charset=utf-8",
        };
        assert_eq!(kind, expected, "{address}");
    }
}

#[test]
fn no_private_word_is_in_a_page() {
    let s = open();
    // A word that no page of ours says by itself.
    let id = s.issue("a title with a xylophone");
    let owner = owner_ctx();
    s.store
        .comment(&owner, &id, "a comment with a xylophone")
        .unwrap();
    s.asks(&json!({ "set_pref": { "key": "a choice with a xylophone", "value": 1 } }))
        .ok();
    let folder = s.store.dir().to_str().unwrap().to_owned();
    let life = s.window(&json!("whoami")).json()["life"]
        .as_str()
        .unwrap()
        .to_owned();
    let page = get(&s, "/");
    let mut all = vec![
        page.clone(),
        get(&s, "/issues/TST-1"),
        get(&s, "/issues/TST-9"),
    ];
    all.extend(assets(&page).iter().map(|asset| get(&s, asset)));
    // It is the same page with and without a key.
    all.push(s.page_sends("GET /", b""));
    for got in &all {
        for word in [
            "xylophone",
            "TST",
            "agent-a",
            &s.key,
            &s.owner_key(),
            &s.crew_key(),
            &life,
            &folder,
            env!("CARGO_MANIFEST_DIR"),
        ] {
            assert!(!holds(&got.body, word), "{word}");
            assert!(!format!("{:?}", got.headers).contains(word), "{word}");
        }
    }
    // Whether there is such an issue can't be seen either.
    assert_eq!(all[1].body, all[2].body);
    assert_eq!(all[0].body, *all[1].body);
}

#[test]
fn every_screen_has_an_address_and_a_file_that_isnt_there_has_none() {
    let s = open();
    let page = get(&s, "/");
    for address in [
        "/issues/TST-1",
        "/board/TST",
        "/issues/TST-1/",
        "/?team=TST",
        "/search?words=a.b/../c",
        "/a/%C3%A4%20b",
        "/assets",
        "/v2/call",
    ] {
        let got = get(&s, address);
        assert_eq!(
            (got.status, &got.body),
            (page.status, &page.body),
            "{address}"
        );
    }
    for address in [
        "/favicon.ico",
        "/index.html",
        "/a.b",
        "/.",
        "/..",
        "/../../etc/passwd",
        "/a/../b",
        "/a/./b",
        "/%2e%2e/%2E%2E/etc/passwd",
        "/a%2fb",
        "/a%5cb",
        "/a%00b",
        "/a%0d%0ab",
        "/a%zz",
        "/a%2",
        "/a%",
        "/a%252e",
        "//example.com",
        "/a//b",
        "/\\example.com",
        "/a;b",
        "/assets/",
        "/assets/nothing.js",
        "/assets/../index.html",
        "/assets/..%2findex.html",
        "/assets/.vite/parts.json",
        "/assets/./index.js",
        "/assets//index.js",
        "/assets/%69ndex.js",
        "/.vite/parts.json",
        "/Cargo.toml",
        "/nonlinear.db",
        "/owner.key",
        &format!("/{}", nonlinear_wire::SERVER_FILE),
    ] {
        let got = get(&s, address);
        let why = got.refused(404);
        assert_eq!(
            why,
            "Nonlinear has no page at that address. Go back to the start, at the address \"/\".",
            "{address}"
        );
    }
    for line in [
        "POST /",
        "HEAD /",
        "PUT /assets/index.js",
        "DELETE /issues/TST-1",
    ] {
        let status = s.send(line, &[], b"").status;
        assert!([404, 405].contains(&status), "{line}: {status}");
    }
}

#[test]
fn a_program_without_its_page_says_how_to_get_it() {
    if cfg!(feature = "pages") {
        return;
    }
    let got = get(&open(), "/");
    assert_eq!(got.status, 503);
    let words = String::from_utf8(got.body).unwrap();
    assert!(words.contains("npm run build"), "{words}");
    assert!(words.contains("--features pages"), "{words}");
}

#[cfg(feature = "pages")]
#[test]
fn the_page_is_what_was_built() {
    use std::fs;
    use std::path::Path;

    let s = open();
    let dist = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../web/dist");
    let page = get(&s, "/");
    // Only how it looks is written into it.
    let built = fs::read_to_string(dist.join("index.html")).unwrap();
    let look = r#"<html data-theme="fleece-light" data-mode="mac" data-font="atkinson" lang="en">"#;
    let sheet = r#"<link id="look" rel="stylesheet" href="/assets/look.css" />"#;
    assert!(built.contains(sheet), "the server looks for exactly this");
    let worn = built
        .replacen(r#"<html lang="en">"#, look, 1)
        .replacen(sheet, "", 1);
    assert_ne!(worn, built);
    assert_eq!(page.body, worn.as_bytes());
    let mut count = 0;
    for (path, bytes) in common::open::files_in(&dist.join("assets")) {
        let name = path.strip_prefix(&dist).unwrap().to_str().unwrap();
        // The owner's look stands in its place.
        if name == "assets/look.css" {
            continue;
        }
        assert_eq!(get(&s, &format!("/{name}")).body, bytes, "{name}");
        count += 1;
    }
    assert!(count > 0);
}

/// Or the usual colors would flash up before the page has asked for the owner's.
#[cfg(feature = "pages")]
#[test]
fn the_page_wears_what_the_owner_chose() {
    let s = open();
    let worn = || {
        let page = String::from_utf8(get(&s, "/issues/TST-1").body).unwrap();
        let (_, rest) = page.split_once("<html ").unwrap();
        rest.split_once(" lang=").unwrap().0.to_owned()
    };
    let choose = |look: serde_json::Value| s.window(&json!({ "owner": { "set_look": look } }));
    let look = |theme: &str, mode: &str, font: &str| {
        json!({ "v": 1, "theme": theme, "mode": mode, "rows": "roomy", "icons": "pencil",
            "fonts": { "app": { "built": font } } })
    };
    // What the browser paints before our colors are there: by the choice, not by the Mac,
    // unless the choice is to go by the Mac.
    let ground = || {
        let page = String::from_utf8(get(&s, "/issues/TST-1").body).unwrap();
        let (_, rest) = page
            .split_once(r#"<meta name="color-scheme" content=""#)
            .unwrap();
        rest.split_once('"').unwrap().0.to_owned()
    };
    choose(look("black-sheep", "mac", "lexend")).ok();
    assert_eq!(
        worn(),
        r#"data-theme="black-sheep-light" data-mode="mac" data-font="lexend""#
    );
    assert_eq!(ground(), "light dark");
    choose(look("black-sheep", "light", "lexend")).ok();
    assert_eq!(ground(), "light");
    // One's own colors and the font of a part have no name, so they come in a file beside it.
    let mut own = look("black-sheep", "dark", "lexend");
    own["icons"] = json!("yarn");
    own["rows"] = json!("compact");
    own["fonts"]["code"] = json!({ "built": "atkinson-mono" });
    own["fonts"]["docs"] = json!({ "own": 4 });
    own["paint"] = json!({ "light": { "acc": "#123456" }, "dark": { "panel": "#000000" } });
    choose(own).ok();
    assert_eq!(
        worn(),
        "data-theme=\"black-sheep-dark\" data-mode=\"dark\" data-font=\"lexend\" \
         data-icons=\"yarn\" data-rows=\"compact\""
    );
    assert_eq!(ground(), "dark");
    let page = String::from_utf8(get(&s, "/").body).unwrap();
    assert!(page.contains("/assets/look.css"));
    let sheet = get(&s, "/assets/look.css");
    assert_eq!(
        String::from_utf8(sheet.body).unwrap(),
        "html[data-theme='black-sheep-light'] { --acc: #123456; }\n\
         html[data-theme='black-sheep-dark'] { --panel: #000000; }\n\
         @media (prefers-contrast: more) { html[data-theme] { --line: var(--mut); } }\n\
         html[data-theme] { --font-code: var(--stack-atkinson-mono); }\n"
    );
    // A name from a newer version is kept, and the usual look shows for it.
    choose(look("indigo-dark", "mac", "comic")).ok();
    let usual = r#"data-theme="fleece-light" data-mode="mac" data-font="atkinson""#;
    assert_eq!(worn(), usual);
    // Whatever could end a line of the page or of the style sheet is never kept.
    let mut bad = look("fleece", "mac", "inter");
    bad["paint"] = json!({ "light": { "acc": "red; } html { display: none" } });
    for odd in [
        look("\"><script>", "mac", "inter"),
        look("fleece", "mac", "a b"),
        bad,
    ] {
        assert!(choose(odd.clone()).status >= 400, "{odd}");
        assert_eq!(worn(), usual, "{odd}");
    }
}

/// What it takes before it shows its key: itself, what it names, and what its styles name. A
/// browser takes a font only once a word needs it, so it may be fewer. Whatever the script asks
/// for by itself isn't counted.
///
/// This can't see an address that a browser asks for by itself either, such as `/favicon.ico`.
/// Chromium asked for one that isn't there. With it the 11 of now are 12, and that just fits.
#[cfg(feature = "pages")]
#[test]
fn the_page_starts_with_no_more_files_than_a_connection_gets_without_a_key() {
    let s = open();
    let page = get(&s, "/");
    let mut files: BTreeSet<String> = assets(&page).into_iter().collect();
    let is_style = |name: &&String| name.ends_with(".css");
    let styles: Vec<String> = files.iter().filter(is_style).cloned().collect();
    assert!(!styles.is_empty(), "{files:?}");
    for style in styles {
        let style = String::from_utf8(get(&s, &style).body).unwrap();
        for rest in style.split("url(").skip(1) {
            let name = rest.split(')').next().unwrap().trim_matches(['"', '\'']);
            if !name.starts_with("data:") {
                files.insert(name.to_owned());
            }
        }
    }
    let count = 1 + files.len();
    assert!(
        count <= usize::try_from(nonlinear_server::STRANGE).unwrap(),
        "The page takes {count} files at its start, itself included, and a connection is sure of \
         only {} answers without a key in its first second. So some of them can get lost while \
         many agents crowd in. \
         Let the page take fewer at its start, for example by putting files together. Or raise \
         STRANGE in crates/server/src/listen.rs, and measure again how long an agent waits \
         during a flood without a key. With 12 it was at most 0.93 seconds in the floods of 130 \
         connections that were tried. It was 1.0 to 2.7 seconds with 200 to 400 connections that \
         asked for the largest file many times and read steadily. The files: {files:?}",
        nonlinear_server::STRANGE
    );
}
