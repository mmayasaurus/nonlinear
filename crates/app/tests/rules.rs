//! What must stay true of this crate however it grows. These tests read its files, because
//! what they hold can't be seen from outside: a page that can call the Mac looks like any other.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::process::Command;

use serde_json::{Value, json};

fn here() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
}

/// Every Rust file of the app by its name, without comments. Not the tests: they name what is
/// forbidden.
fn sources() -> BTreeMap<String, String> {
    let mut found = BTreeMap::new();
    let mut folders = vec![here().join("src")];
    while let Some(folder) = folders.pop() {
        for entry in fs::read_dir(folder).unwrap() {
            let path = entry.unwrap().path();
            let name = path.file_name().unwrap().to_str().unwrap().to_owned();
            if path.is_dir() {
                folders.push(path);
            } else if name.ends_with(".rs") && !name.ends_with("_tests.rs") {
                let text = fs::read_to_string(&path).unwrap();
                let code = text
                    .lines()
                    .filter(|line| !line.trim_start().starts_with("//"));
                found.insert(name, code.collect::<Vec<_>>().join("\n"));
            }
        }
    }
    assert!(found.len() > 10, "{:?}", found.keys());
    found
}

/// The files that have a word in them, and how often.
fn with(word: &str) -> BTreeMap<String, usize> {
    let count = |text: &String| text.matches(word).count();
    let all = sources()
        .into_iter()
        .map(|(name, text)| (name, count(&text)));
    all.filter(|(_, count)| *count > 0).collect()
}

fn config(name: &str) -> Value {
    serde_json::from_str(&fs::read_to_string(here().join(name)).unwrap()).unwrap()
}

#[test]
fn windows_are_made_in_one_place_and_each_has_what_it_needs() {
    let only = |word: &str, count| {
        let expected = BTreeMap::from([("windows.rs".to_owned(), count)]);
        assert_eq!(with(word), expected, "{word}");
    };
    only("WebviewWindowBuilder::new", 1);
    for setting in [
        ".incognito(true)",
        ".background_throttling(BackgroundThrottlingPolicy::Disabled)",
        ".disable_drag_drop_handler()",
        ".initialization_script(",
        ".on_new_window(|_, _| NewWindowResponse::Deny)",
        ".on_permission_request(|_, _| PermissionResponse::Deny)",
        ".on_download(|_, _| false)",
        ".on_navigation(",
    ] {
        only(setting, 1);
    }
    for other in [
        "WebviewBuilder",
        "WindowBuilder::",
        "WebviewWindow::builder",
        "from_config",
        "add_child",
        "NewWindowResponse::Allow",
        "NewWindowResponse::Create",
        "PermissionResponse::Allow",
        "PermissionResponse::Default",
        // Tauri loads a page again by itself when its process died, but only without this.
        "on_web_content_process_terminate",
    ] {
        let mut found = with(other);
        if other == "WindowBuilder::" {
            // As a part of the longer name.
            found.remove("windows.rs");
        }
        assert_eq!(found, BTreeMap::new(), "{other}");
    }
    only("mac::close_off(&window, ", 1);
}

/// A frame would get the key too, if it stood in such a script. So there is one, and this is all
/// of it.
#[test]
fn the_script_that_runs_in_every_frame_knows_nothing() {
    let windows = &sources()["windows.rs"];
    let expected = BTreeMap::from([("windows.rs".to_owned(), 1)]);
    assert_eq!(with("for_all_frames"), expected);
    assert!(windows.contains(".initialization_script_for_all_frames(NO_CALLS_ELSEWHERE)"));
    let script = "const NO_CALLS_ELSEWHERE: &str = \"\\
for (const name of ['RTCPeerConnection', 'webkitRTCPeerConnection']) delete window[name]\";
";
    assert!(windows.contains(script), "{windows}");
}

/// The script above does the same as the last of these, so no try would notice if one of the two
/// went. A later macOS may keep only one.
#[test]
fn what_could_carry_something_out_is_off() {
    let list = "const SWITCHED_OFF: [&str; 4] = [
    \"LinkPreconnect\",
    \"LinkPreconnectEarlyHintsEnabled\",
    \"LinkDNSPrefetchEnabled\",
    \"PeerConnectionEnabled\",
];
";
    assert!(sources()["mac.rs"].contains(list));
    assert_eq!(with("in switch_off(&preferences)")["mac.rs"], 1);
    assert_eq!(with("_setEnabled: false")["mac.rs"], 1);
}

/// Whatever needs the Mac goes through the server, which looks at it first.
#[test]
fn no_page_can_call_the_app() {
    for way_in in [
        "tauri::command",
        "#[command",
        "generate_handler",
        "invoke_handler",
        "invoke_system",
        "Channel",
        "ipc::",
        "apability",
        "uri_scheme_protocol",
        "js_init_script",
    ] {
        let mut found = with(way_in);
        // The driver for tries looks at a window. It is in no app that anybody uses.
        found.remove("trial.rs");
        assert_eq!(found, BTreeMap::new(), "{way_in}");
    }
    // The web view itself is only needed to close more of it.
    let mut found = with("with_webview");
    found.remove("trial.rs");
    assert_eq!(found, BTreeMap::from([("mac.rs".to_owned(), 1)]));
    // A plugin brings calls and scripts of its own. These three have no script, and nobody
    // has a right to their calls.
    let plugins = with(".plugin(");
    assert_eq!(plugins, BTreeMap::from([("app.rs".to_owned(), 3)]));
    for plugin in ["single_instance", "autostart", "window_state"] {
        let used = with(&format!("tauri_plugin_{plugin}::"));
        assert!(used.contains_key("app.rs"), "{plugin}");
    }
    // This one is only used for what it can do, and never put in.
    let opener = with("tauri_plugin_opener::");
    assert_eq!(opener, BTreeMap::from([("outside.rs".to_owned(), 1)]));
    // Tauri gives rights by the files in these folders too.
    for folder in ["capabilities", "permissions"] {
        assert!(!here().join(folder).exists(), "{folder}");
    }
}

#[test]
fn the_configuration_opens_nothing() {
    let config = config("tauri.conf.json");
    // No address of ours, or Tauri would count our page as one that came with the app.
    assert_eq!(config["build"], json!({ "frontendDist": "pages" }));
    let app = &config["app"];
    assert_eq!(app["windows"], json!([]));
    assert_eq!(app["withGlobalTauri"], json!(false));
    assert_eq!(app["security"]["capabilities"], json!([]));
    let policy = app["security"]["csp"].as_str().unwrap();
    assert!(policy.starts_with("default-src 'none'; "), "{policy}");
    assert!(
        !policy.contains("unsafe") && !policy.contains("http"),
        "{policy}"
    );
    // A window that is out of sight stands still before that.
    let least = &config["bundle"]["macOS"]["minimumSystemVersion"];
    assert_eq!(least, &json!("14.0"));
    assert_eq!(config.as_object().unwrap().get("plugins"), None);
}

/// The Mac remembers by it what the owner allowed, and where the windows were. With another one
/// it would be a new app.
#[test]
fn the_name_that_the_mac_knows_the_app_by_stays() {
    const NAME: &str = "io.github.mmayasaurus.nonlinear";
    assert_eq!(config("tauri.conf.json")["identifier"], NAME);
    let script = fs::read_to_string(here().join("../../scripts/build-app.sh")).unwrap();
    assert!(script.contains(&format!("\"identifier\":\"{NAME}.trial-app\"")));
}

/// A size that is missing is made from another one, and at 16 and 32 pixels that is a blur.
/// The names are those of Apple's format: 16, 32, 128, 256 and 512, each also twice as sharp.
#[test]
fn the_icon_has_every_size_that_the_mac_asks_for() {
    let icon = fs::read(here().join("icons/icon.icns")).unwrap();
    assert_eq!(&icon[..4], b"icns");
    let (mut at, mut found) = (8, BTreeSet::new());
    while at < icon.len() {
        let long = u32::from_be_bytes(icon[at + 4..at + 8].try_into().unwrap());
        found.insert(String::from_utf8_lossy(&icon[at..at + 4]).into_owned());
        at += usize::try_from(long).unwrap();
    }
    for size in [
        "ic04", "ic11", "ic05", "ic12", "ic07", "ic13", "ic08", "ic14", "ic09", "ic10",
    ] {
        assert!(found.contains(size), "{size}: {found:?}");
    }
}

/// From macOS 26 on, the Mac puts the two smallest pictures of an `.icns` into a gray tile, and
/// makes them smaller for it. It doesn't do that with those of an asset catalog.
#[test]
fn the_icon_is_there_as_an_asset_catalog_too() {
    let icons = &config("tauri.conf.json")["bundle"]["icon"];
    assert!(
        icons
            .as_array()
            .unwrap()
            .contains(&json!("icons/Assets.car"))
    );
    let output = Command::new("/usr/bin/assetutil")
        .arg("--info")
        .arg(here().join("icons/Assets.car"))
        .output()
        .unwrap();
    let all: Vec<Value> = serde_json::from_slice(&output.stdout).unwrap();
    let pictures = all.iter().filter(|one| one["AssetType"] == "Icon Image");
    let found: BTreeSet<_> = pictures
        .map(|one| (one["PixelWidth"].as_u64(), one["Scale"].as_u64()))
        .collect();
    let sizes = [16, 32, 128, 256, 512];
    let all = sizes
        .iter()
        .flat_map(|size| [(Some(*size), Some(1)), (Some(2 * size), Some(2))]);
    assert_eq!(found, all.collect());
}

/// What is added while the app is packed changes nothing about what it may do.
#[test]
fn packing_adds_only_what_goes_along() {
    let config = config("bundle.conf.json");
    let keys = |value: &Value| {
        value
            .as_object()
            .unwrap()
            .keys()
            .cloned()
            .collect::<Vec<_>>()
    };
    assert_eq!(keys(&config), ["$schema", "bundle"]);
    assert_eq!(keys(&config["bundle"]), ["externalBin"]);
}

#[test]
fn only_two_files_talk_to_the_mac_itself() {
    let unsafe_code = with("unsafe ");
    let names: Vec<&str> = unsafe_code.keys().map(String::as_str).collect();
    assert_eq!(names, ["mac.rs", "trial.rs"]);
}

/// There is one way out that asks nobody, and it is for when nobody is there.
#[test]
fn nothing_ends_the_app_without_asking() {
    let app = BTreeMap::from([("app.rs".to_owned(), 1)]);
    assert_eq!(with("app.exit("), app);
    assert_eq!(with(".exit("), app);
    for other in [
        "process::exit",
        "process::abort",
        ".restart(",
        "request_restart",
    ] {
        assert_eq!(with(other), BTreeMap::new(), "{other}");
    }
    let calls = with(".terminate(");
    let names: Vec<&str> = calls.keys().map(String::as_str).collect();
    assert_eq!(names, ["mac.rs"]);
}

/// The driver takes orders from whoever started the app.
#[test]
fn the_driver_for_tries_is_in_no_app_that_anybody_uses() {
    let main = &sources()["main.rs"];
    assert!(
        main.contains("#[cfg(feature = \"trial\")]\nmod trial;"),
        "{main}"
    );
    assert!(main.contains("compile_error!"));
    for (name, text) in sources() {
        if name == "trial.rs" {
            continue;
        }
        let lines: Vec<&str> = text.lines().collect();
        for (at, line) in lines.iter().enumerate() {
            if line.contains("trial::") || line.contains("mod trial") {
                let before = lines[at.saturating_sub(1)];
                assert!(
                    before.contains("feature = \"trial\""),
                    "{name}: {line}\nafter: {before}"
                );
            }
        }
    }
}

/// What the script says to install when a tool is missing is what CI installs, word for word.
/// Without `cli`, `cargo install cargo-about` ends well and installs nothing.
#[test]
fn ci_installs_the_tools_that_the_script_asks_for() {
    let folder = tempfile::tempdir().unwrap();
    let cargo = folder.path().join("cargo");
    let ci = fs::read_to_string(here().join("../../.github/workflows/ci.yml")).unwrap();
    // A cargo that has the first tool, or none.
    for (has, install) in [
        ("", "cargo install tauri-cli@2.13.1 --locked"),
        (
            "tauri-cli 2.13.1",
            "cargo install cargo-about@0.9.3 --locked --features cli",
        ),
    ] {
        let answer = format!("#!/bin/sh\n[ \"$1\" = tauri ] && echo '{has}'\n");
        fs::write(&cargo, answer).unwrap();
        fs::set_permissions(&cargo, fs::Permissions::from_mode(0o755)).unwrap();
        let output = Command::new(here().join("../../scripts/build-app.sh"))
            .env("PATH", format!("{}:/usr/bin:/bin", folder.path().display()))
            .output()
            .unwrap();
        let said = String::from_utf8_lossy(&output.stderr).into_owned();
        assert_eq!(output.status.code(), Some(2), "{said}");
        assert!(said.ends_with(&format!(" Run: {install}\n")), "{said}");
        assert!(ci.contains(&format!("          {install}\n")), "{install}");
        // Else the cache would go on giving out the old one.
        let (_, tool) = install.split_once("install ").unwrap();
        let tool = tool.split(' ').next().unwrap().replace('@', "-");
        let key = ci.lines().find(|line| line.trim().starts_with("key: "));
        assert!(key.is_some_and(|key| key.contains(&tool)), "{key:?}");
    }
}

/// The everyday folder has one key, and one crate that has it.
#[test]
fn only_the_app_can_open_the_everyday_folder() {
    let mut found = Vec::new();
    for entry in fs::read_dir(here().parent().unwrap()).unwrap() {
        let manifest = entry.unwrap().path().join("Cargo.toml");
        let text = fs::read_to_string(&manifest).unwrap_or_default();
        if text.contains("nonlinear-core/everyday") || text.contains("features = [\"everyday\"]") {
            found.push(manifest.parent().unwrap().to_owned());
        }
    }
    assert_eq!(found, [here()]);
    let manifest = fs::read_to_string(here().join("Cargo.toml")).unwrap();
    assert!(!manifest.contains("default = "), "nothing is on by itself");
    let scripts = here().join("../../.github/workflows/ci.yml");
    assert!(Path::new(&scripts).exists());
}
