//! What must stay true of this crate however it grows. These tests read its files, because
//! what they hold can't be seen from outside: a page that can call the Mac looks like any other.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::PathBuf;
use std::process::Command;

use serde_json::{Value, json};

fn here() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
}

/// Every Rust file of the app by its path in `src`, without comments. By its path, or a second
/// file of the same name in a folder would hide the first. Not the tests: they name what is
/// forbidden.
fn sources() -> BTreeMap<String, String> {
    let mut found = BTreeMap::new();
    let top = here().join("src");
    let mut folders = vec![top.clone()];
    while let Some(folder) = folders.pop() {
        for entry in fs::read_dir(folder).unwrap() {
            let path = entry.unwrap().path();
            let name = path.strip_prefix(&top).unwrap().to_str().unwrap();
            if path.is_dir() {
                folders.push(path);
            } else if name.ends_with(".rs") && !name.ends_with("_tests.rs") {
                let name = name.to_owned();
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

/// The same for a whole word. `exit` isn't in `prevent_exit`, but it is in `use x::exit as y`.
fn with_word(word: &str) -> BTreeMap<String, usize> {
    let of_a_name = |one: Option<char>| one.is_some_and(|one| one.is_alphanumeric() || one == '_');
    let count = |text: &String| {
        let found = text.match_indices(word);
        found
            .filter(|(at, _)| {
                let (before, after) = (&text[..*at], &text[at + word.len()..]);
                !of_a_name(before.chars().next_back()) && !of_a_name(after.chars().next())
            })
            .count()
    };
    let all = sources()
        .into_iter()
        .map(|(name, text)| (name, count(&text)));
    all.filter(|(_, count)| *count > 0).collect()
}

/// A word stands in these files, so often, and in no other.
#[track_caller]
fn only_in(word: &str, expected: &[(&str, usize)]) {
    let expected = expected
        .iter()
        .map(|(name, count)| ((*name).to_owned(), *count));
    assert_eq!(with_word(word), expected.collect(), "{word}");
}

/// The lines about something in every manifest of this workspace, without comments.
fn in_the_manifests(about: &str) -> Vec<(String, String)> {
    let top = here().join("../..");
    let crates = fs::read_dir(top.join("crates")).unwrap();
    let mut folders: Vec<_> = crates.map(|entry| entry.unwrap().path()).collect();
    folders.push(top);
    let mut found = Vec::new();
    for folder in folders {
        let text = fs::read_to_string(folder.join("Cargo.toml")).unwrap_or_default();
        let name = folder.file_name().map_or("the workspace".into(), |name| {
            name.to_string_lossy().into_owned()
        });
        let lines = text.lines().filter(|line| !line.starts_with('#'));
        found.extend(
            lines
                .filter(|line| line.contains(about))
                .map(|line| (name.clone(), line.to_owned())),
        );
    }
    found.sort();
    found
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
    // Also under another name: this is that one and the line that brings it in.
    only_in("WebviewWindowBuilder", &[("windows.rs", 2)]);
    only_in("WebviewBuilder", &[]);
    only_in("WindowBuilder", &[]);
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
        assert_eq!(with(other), BTreeMap::new(), "{other}");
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

/// A try can leave out a wall, to see what another one holds alone. In every other app all of them
/// stand, and no try would notice if they didn't.
#[test]
fn only_a_try_leaves_out_a_wall() {
    let always = "
pub fn stands(_wall: &str) -> bool {
    #[cfg(feature = \"trial\")]
    return crate::trial::has(_wall);
    #[cfg(not(feature = \"trial\"))]
    true
}
";
    assert!(sources()["mac.rs"].contains(always));
    assert_eq!(with("trial::has").values().sum::<usize>(), 1);
    // The script, and in mac.rs the list and the switches.
    let asked = [("mac.rs".to_owned(), 2), ("windows.rs".to_owned(), 1)];
    assert_eq!(with("stands(\""), BTreeMap::from(asked));
}

/// The script above does the same as the last of these, and a later macOS may keep only one. The
/// try `a_page_cant_call_another_computer` looks at each of them alone.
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
    let list = r#"const LIST: &str = r#"[
  { "trigger": { "url-filter": "^https?://" }, "action": { "type": "block" } },
  { "trigger": { "url-filter": "^wss?://" }, "action": { "type": "block" } },
  { "trigger": { "url-filter": "^http://127\\.0\\.0\\.1:[0-9]+/" }, "action": { "type": "ignore-previous-rules" } }
]""#;
    assert!(sources()["mac.rs"].contains(list));
    assert_eq!(with("controller.addContentRuleList(&list)")["mac.rs"], 1);
    // Each window gets it when it is made, and once more when the list comes later than that.
    assert_eq!(with("        give_the_list(&controller);")["mac.rs"], 2);
    assert_eq!(with("mac::add_the_list(&window)")["app.rs"], 1);
    assert_eq!(with("in switch_off(&preferences)")["mac.rs"], 1);
    assert_eq!(with("_setEnabled: false")["mac.rs"], 1);
    // The entrance that wry puts into every page, and windows that a page opens without a click.
    let entrance = r#"controller.removeScriptMessageHandlerForName(&NSString::from_str("ipc"));"#;
    let windows = "preferences.setJavaScriptCanOpenWindowsAutomatically(false);";
    for line in [entrance, windows] {
        assert_eq!(with(line), BTreeMap::from([("mac.rs".to_owned(), 1)]));
    }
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
    // The web view itself is only needed to close more of it: when it is made, and when the list
    // of what a page may load comes later than that.
    let mut found = with("with_webview");
    found.remove("trial.rs");
    assert_eq!(found, BTreeMap::from([("mac.rs".to_owned(), 2)]));
    // A plugin brings calls and scripts of its own. These three have no script, and nobody
    // has a right to their calls.
    only_in("plugin", &[("app.rs", 3)]);
    assert_eq!(with(".plugin(")["app.rs"], 3);
    only_in("plugin_boxed", &[]);
    for plugin in ["single_instance", "autostart", "window_state"] {
        let used = with(&format!("tauri_plugin_{plugin}::"));
        assert!(used.contains_key("app.rs"), "{plugin}");
    }
    // And this is what Tauri made of all files that it looks for rights in: none.
    let rights = fs::read_to_string(concat!(env!("OUT_DIR"), "/capabilities.json")).unwrap();
    assert_eq!(rights, "{}");
}

/// Tauri takes more files than the two with settings that are there, by itself and without a
/// word: `tauri.macos.conf.json`, `Tauri.toml`, and all rights in `capabilities` and
/// `permissions`. So whatever is new in the app's folder has to be looked at.
#[test]
fn nothing_lies_in_the_folder_that_nobody_expects() {
    let names = |folder: &str, made: &[&str]| -> Vec<String> {
        let folder = here().join(folder);
        let all = fs::read_dir(&folder).unwrap();
        let all = all.map(|entry| entry.unwrap().file_name().into_string().unwrap());
        // Tools leave empty hidden folders. CI gives Tauri an empty folder to watch.
        // A folder with settings must still count.
        let empty = |name: &String| {
            (name.starts_with('.')
                || (folder == here() && name == "capabilities" && !folder.join(name).is_symlink()))
                && fs::read_dir(folder.join(name)).is_ok_and(|mut dir| dir.next().is_none())
        };
        let all =
            all.filter(|name| name != ".DS_Store" && !empty(name) && !made.contains(&&**name));
        all.collect::<BTreeSet<_>>().into_iter().collect()
    };
    assert_eq!(
        // What a build makes.
        names("", &["binaries", "gen"]),
        [
            "Cargo.toml",
            "build.rs",
            "bundle.conf.json",
            "icons",
            "licenses",
            "pages",
            "src",
            "tauri.conf.json",
            "tests",
            "whole.rs",
        ]
    );
    let pages = names("pages", &["licenses.html"]);
    assert_eq!(pages, ["page.css", "problem.html", "problem.js"]);
}

/// The app says that it runs from macOS 14.0 on, and the WebKit there doesn't know `light-dark()`,
/// which came with Safari 17.5. A page would have no colors there at all.
#[test]
fn the_oldest_mac_knows_the_colors_of_our_pages() {
    let style = fs::read_to_string(here().join("pages/page.css")).unwrap();
    assert!(!style.contains("light-dark("));
    let names = |part: &str| -> Vec<String> {
        let lines = part
            .lines()
            .filter_map(|line| line.trim().split_once(": #"));
        lines.map(|(name, _)| name.to_owned()).collect()
    };
    let (light, dark) = style
        .split_once("@media (prefers-color-scheme: dark)")
        .unwrap();
    assert_eq!(names(light).len(), 8);
    assert_eq!(names(light), names(dark));
}

/// Rights could come in here too, from a folder of any name, and so could other settings.
#[test]
fn what_runs_before_the_build_is_this_and_no_more() {
    let text = fs::read_to_string(here().join("build.rs")).unwrap();
    assert_eq!(text, BUILD, "Look at each new line, then put it here too.");
    let text = fs::read_to_string(here().join("whole.rs")).unwrap();
    assert_eq!(text, WHOLE, "Look at each new line, then put it here too.");
}

/// A web inspector, for one, would be in every app with one more word here.
#[test]
fn tauri_is_built_with_what_it_needs_and_no_more() {
    let expected = [
        ("app", "tauri = { workspace = true }"),
        ("app", "tauri-build = { workspace = true }"),
        ("app", "tauri-plugin-autostart = { workspace = true }"),
        ("app", "tauri-plugin-opener = { workspace = true }"),
        ("app", "tauri-plugin-single-instance = { workspace = true }"),
        ("app", "tauri-plugin-window-state = { workspace = true }"),
        (
            "the workspace",
            "tauri = { version = \"2.13\", features = [\"custom-protocol\", \"tray-icon\"] }",
        ),
        ("the workspace", "tauri-build = \"2.8\""),
        ("the workspace", "tauri-plugin-autostart = \"2.7\""),
        ("the workspace", "tauri-plugin-opener = \"2.7\""),
        ("the workspace", "tauri-plugin-single-instance = \"2.5\""),
        ("the workspace", "tauri-plugin-window-state = \"2.5\""),
    ];
    let expected = expected.map(|(name, line)| (name.to_owned(), line.to_owned()));
    assert_eq!(in_the_manifests("tauri"), expected);
    assert_eq!(in_the_manifests("wry"), []);
}

/// `outside.rs` is behind a trait, and a try sees only what goes through that.
#[test]
fn only_one_file_reaches_other_programs() {
    only_in("tauri_plugin_opener", &[("outside.rs", 1)]);
    only_in("rfd", &[("outside.rs", 3)]);
    // The key on the keyboard may have that name, but nothing that starts a program.
    let key = with("NSEventModifierFlags::Command");
    assert_eq!(with_word("Command"), key, "Command");
    only_in("NSWorkspace", &[("outside.rs", 3)]);
    for other in ["NSTask", "posix_spawn", "execv", "execve"] {
        only_in(other, &[]);
    }
    // No try gets as far as this, because it would open something on the screen.
    let outside = &sources()["outside.rs"];
    let (_, the_mac) = outside.split_once("impl Outside for TheMac {").unwrap();
    assert!(the_mac.contains("NSWorkspace::sharedWorkspace().frontmostApplication()"));
    for (what, how) in [
        ("open_link", "open_url(url, None::<&str>)"),
        ("open_file", "open_path(path, None::<&str>)"),
        ("show_in_finder", "reveal_item_in_dir(path)"),
        (
            "open_notice_settings",
            "open_url(bundle::notice_settings(), None::<&str>)",
        ),
        ("to_the_trash", "mac::to_the_trash(folder).map(drop)"),
        ("run_in_terminal", "open_path(program, Some(\"Terminal\"))"),
        ("at_login", "login::at_login(&self.app, on)"),
        ("ask", "mac::ask(question)"),
    ] {
        let (_, after) = the_mac.split_once(&format!("fn {what}(")).unwrap();
        let (_, body) = after.split_once(" {\n").unwrap();
        let (body, _) = body.split_once("\n    }").unwrap();
        let expected = match what {
            "ask" | "at_login" | "to_the_trash" => how.to_owned(),
            _ => format!("{how}.map_err(|error| error.to_string())"),
        };
        assert_eq!(body.trim(), expected, "{what}");
    }
}

/// Three of the files have the window's key in their hands: one starts the server, one passes it
/// on, and one puts it into the page. None of them writes anything to the disk.
#[test]
fn whoever_has_the_key_writes_no_file() {
    let sources = sources();
    // Not `.keys()`, for one.
    let has_it = |text: &String| {
        let mut after = text.split(".key").skip(1);
        after.any(|after| !after.starts_with(|next: char| next.is_alphanumeric() || next == '_'))
    };
    for (name, text) in &sources {
        if !has_it(text) {
            continue;
        }
        assert!(
            ["app.rs", "running.rs", "windows.rs"].contains(&&**name),
            "{name}"
        );
        for other in ["File", "OpenOptions", "write", "tempfile"] {
            assert!(!with_word(other).contains_key(name), "{name}: {other}");
        }
        let all = text.matches("fs::").count();
        assert_eq!(all, text.matches("fs::metadata(").count(), "{name}");
    }
}

#[test]
fn the_configuration_opens_nothing() {
    let config = config("tauri.conf.json");
    // No address of ours, or Tauri would count our page as one that came with the app.
    assert_eq!(config["build"], json!({ "frontendDist": "pages" }));
    let policy = "default-src 'none'; script-src 'self'; style-src 'self'; base-uri 'none'; \
                  form-action 'none'; frame-ancestors 'none'";
    assert_eq!(
        config["app"],
        json!({
            "windows": [], "withGlobalTauri": false, "security": { "csp": policy },
        })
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
    // A link that led into an app of this name was ours.
    let app = config("tauri.conf.json")["productName"].clone();
    let inside = format!("\"{}.app/Contents/MacOS/non\"", app.as_str().unwrap());
    assert_eq!(with(&inside), BTreeMap::from([("link.rs".to_owned(), 1)]));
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
fn only_four_files_talk_to_the_mac_itself() {
    let allowed = ["cut_out.rs", "mac.rs", "notice_center.rs", "trial.rs"];
    for token in ["unsafe", "unsafe_code"] {
        let found = with_word(token);
        let names: Vec<&str> = found.keys().map(String::as_str).collect();
        assert_eq!(names, allowed, "{token}");
    }
}

/// A test or a try that got there would ask whoever sits at that Mac, and what they answer stays.
#[test]
fn apples_notices_are_in_one_file_that_no_try_has() {
    let names: Vec<String> = with("objc2_user_notifications").into_keys().collect();
    assert_eq!(names, ["notice_center.rs"]);
    only_in("currentNotificationCenter", &[("notice_center.rs", 1)]);
    let main = &sources()["main.rs"];
    let left_out = "#[cfg(any(test, not(feature = \"trial\")))]\nmod notice_center;";
    assert!(main.contains(left_out), "{main}");
    // Whoever starts it looks first whether this is an app, or the Mac ends the program.
    let center = &sources()["notice_center.rs"];
    let (_, new) = center.split_once("pub fn new(").unwrap();
    let (first, _) = new.split_once("guarded(").unwrap();
    assert!(first.contains("may_ask_apple()?;"), "{first}");
    let (_, look) = center.split_once("fn may_ask_apple(").unwrap();
    let (look, _) = look.split_once("impl NoticeCenter").unwrap();
    assert!(look.contains("bundle::identifier().ok_or("), "{look}");
    assert!(look.contains("NSBundle::mainBundle().bundleIdentifier()"));
}

/// There is one way out that asks nobody, and it is for when nobody is there.
#[test]
fn nothing_ends_the_app_without_asking() {
    // Those in `desk.rs` are words for the shell in a Terminal window. None of them is a call.
    only_in("exit", &[("app.rs", 1), ("desk.rs", 4)]);
    assert!(!sources()["desk.rs"].contains("exit("));
    assert_eq!(with("app.exit(0)")["app.rs"], 1);
    for other in ["abort", "request_restart", "cleanup_before_exit"] {
        only_in(other, &[]);
    }
    // The owner may have to do that with the Mac.
    only_in("restart", &[("reasons.rs", 1)]);
    assert_eq!(with("restart the Mac.").len(), 1);
    let calls = with(".terminate(");
    let names: Vec<&str> = calls.keys().map(String::as_str).collect();
    assert_eq!(names, ["mac.rs"]);
}

/// Whoever only let go of the store could leave a file behind that makes the next start say that
/// work is missing.
#[test]
fn the_store_is_closed_in_the_way_of_the_server() {
    let running = &sources()["running.rs"];
    let words = running.split_whitespace().collect::<Vec<_>>().join(" ");
    let closes = "close_last(mine, |store| { if was_up { \
                  nonlinear_server::close(store, &at_the_end); } });";
    assert_eq!(words.matches(closes).count(), 1);
}

/// The text beside the copies of the database says how to quit the app before its files are moved.
/// Whoever can't find those words in the menu moves them while the database is in use.
#[test]
fn the_text_about_the_copies_has_the_words_of_the_menu() {
    let text = here().join("../core/src/before_start_read_me.txt");
    let text = fs::read_to_string(text).unwrap();
    let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let all = sources();
    let first = |text: &str, before: &str| -> String {
        let (_, after) = text.split_once(before).unwrap();
        after.split_once('"').unwrap().0.to_owned()
    };
    let (_, icon) = all["menu.rs"].split_once("impl Bar {").unwrap();
    let quit = first(icon, ".quit_with_text(\"");
    let yes = first(&all["quit.rs"], "second: Some(\"");
    // Each in its own place: the word of one could be in the place of the other.
    for words in [
        format!("Click its icon in the menu bar, which looks like an N, and choose \"{quit}\"."),
        format!("If it asks first, choose \"{yes}\"."),
    ] {
        assert!(text.contains(&words), "it doesn't say: {words}");
    }
}

/// The owner reads what the core and the server say, in the app's window and on its page about a
/// problem. Nobody who has never seen a Terminal can set anything there.
#[test]
fn what_gets_into_the_window_names_no_setting_for_a_terminal() {
    let mut found = BTreeMap::new();
    for part in ["core", "server"] {
        for entry in fs::read_dir(here().join("..").join(part).join("src")).unwrap() {
            let path = entry.unwrap().path();
            let name = path.file_name().unwrap().to_str().unwrap().to_owned();
            if !name.ends_with(".rs") || name.ends_with("_tests.rs") || path.is_dir() {
                continue;
            }
            let text = fs::read_to_string(&path).unwrap();
            let code = text.lines().map(str::trim_start);
            let lines = code.filter(|line| !line.starts_with("//"));
            let many: usize = lines
                .map(|line| line.matches("NONLINEAR_HOME").count())
                .sum();
            if many > 0 {
                found.insert(format!("{part}/{name}"), many);
            }
        }
    }
    // The first two are about reasons that have a page of their own: see `not_for_tests` and
    // `CantUse::FolderMoved` in src/reasons.rs. The others are only in the program for a Terminal.
    let expected = [
        ("core/home.rs", 1),
        ("server/keyring.rs", 1),
        ("server/owner.rs", 1),
        ("server/program.rs", 2),
    ];
    let expected = expected.map(|(name, many)| (name.to_owned(), many));
    assert_eq!(found, BTreeMap::from(expected));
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

/// The tries know a build that takes orders by its words, and never start another one: its windows
/// would stay on the screen of whoever sits there.
#[test]
fn the_tries_start_only_a_build_that_is_for_them() {
    let tries = fs::read_to_string(here().join("tests/tries.rs")).unwrap();
    let words = "const FOR_TRIES: &str = \"This copy of Nonlinear takes orders from tries.\";";
    assert_eq!(with(words), BTreeMap::from([("trial.rs".to_owned(), 1)]));
    assert_eq!(tries.matches(words).count(), 1);
    assert_eq!(with("takes orders from tries").len(), 1);
    // What is said is in the program, whatever a compiler leaves out.
    assert_eq!(with("say(&json!({ \"told\": FOR_TRIES }));")["trial.rs"], 1);
    // One place names the program, and it looks first.
    assert_eq!(tries.matches("CARGO_BIN_EXE").count(), 1);
    let looks = "let program = Path::new(env!(\"CARGO_BIN_EXE_nonlinear-app\"));
    assert!(
        is_for_tries(program),";
    assert!(tries.contains(looks));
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
        // Other jobs keep other things, so only the lines of this one count.
        let (_, job) = ci.split_once("\n  app:\n").unwrap();
        let job = job
            .lines()
            .take_while(|line| line.is_empty() || line.starts_with("   "));
        let mut keys = job.filter(|line| line.trim().starts_with("key: "));
        let key = keys.next().unwrap();
        assert!(key.contains(&tool), "{key}");
        // It is kept under the same one.
        let kept = "key: ${{ steps.tools.outputs.cache-primary-key }}";
        assert_eq!(keys.map(str::trim).collect::<Vec<_>>(), [kept]);
    }
}

/// CI opens windows for these. With `--exact` a name that no try has runs nothing, and nobody
/// hears of it.
#[test]
fn ci_runs_the_tries_about_what_a_page_can_reach() {
    let ci = fs::read_to_string(here().join("../../.github/workflows/ci.yml")).unwrap();
    let tries = fs::read_to_string(here().join("tests/tries.rs")).unwrap();
    let mut named = Vec::new();
    for part in ci.split("--exact").skip(1) {
        let words = part.split_whitespace().filter(|word| *word != "\\");
        named.extend(words.take_while(|word| word.contains('_') && !word.contains(':')));
    }
    for name in &named {
        let test = format!("#[test]\nfn {name}() {{");
        assert!(tries.contains(&test), "{name}");
    }
    assert_eq!(
        named,
        [
            "a_window_opens_here",
            "a_list_that_comes_late_reaches_the_window_that_is_there",
            "a_page_can_call_nothing_of_the_app",
            "a_page_cant_call_another_computer",
            "a_page_cant_send_anything_out_in_a_name",
            "a_page_has_no_entrance_to_the_app",
            "a_page_opens_no_window_by_itself",
            "a_window_goes_to_no_other_address_whoever_wants_it",
            "beginning_anew_takes_a_second_yes",
            "data_that_has_gone_since_the_last_start_is_never_begun_anew",
            "no_frame_gets_the_key",
            "the_first_window_waits_for_the_list_and_not_for_ever",
            "the_list_alone_keeps_a_page_from_calling_over_a_web_socket",
            "the_list_alone_keeps_a_page_from_connecting_ahead",
            "the_page_about_a_problem_can_call_nothing_either",
            "the_page_gets_the_key_once_for_each_load_and_it_works",
            "the_page_gets_the_region_as_it_gets_the_key",
            "the_page_offers_notices_and_hears_when_the_mac_allows_them",
            "trying_again_while_the_data_is_away_begins_nothing_new",
            "what_the_page_in_front_doesnt_take_comes_as_a_notice",
            "while_a_window_is_in_front_the_page_says_it",
            "without_the_list_a_window_comes_all_the_same",
        ]
    );
}

/// The everyday folder has one key, and one crate that has it.
#[test]
fn only_the_app_can_open_the_everyday_folder() {
    let expected = [
        ("app", "everyday = [\"nonlinear-core/everyday\", \"pages\"]"),
        ("core", "everyday = []"),
        ("non", "everyday = []"),
    ];
    let expected = expected.map(|(name, line)| (name.to_owned(), line.to_owned()));
    assert_eq!(in_the_manifests("everyday"), expected);
    // Nothing is on by itself.
    assert_eq!(in_the_manifests("default = "), []);
}

/// What `build.rs` is, word for word.
const BUILD: &str = r#"use std::env;
use std::path::Path;

mod whole;

fn main() {
    // Nobody may be given an app that isn't whole.
    if env::var_os("CARGO_FEATURE_EVERYDAY").is_some()
        && let Some(what) = what_is_missing()
    {
        println!(
            "cargo::error={what} Build the app with scripts/build-app.sh, which puts everything \
             together."
        );
        return;
    }
    // Makes what `tauri::generate_context!` reads. It fails with words of its own.
    tauri_build::build();
}

fn what_is_missing() -> Option<&'static str> {
    let target = env::var("TARGET").unwrap_or_default();
    let non = format!("{}-{target}", whole::NON);
    for file in [whole::LICENSES, whole::PAGE, &non] {
        println!("cargo::rerun-if-changed={file}");
    }
    // Tauri's own program sets the first one for each app that it makes, and cargo doesn't. The
    // second one has the settings that were named to it.
    for name in ["MACOSX_DEPLOYMENT_TARGET", "TAURI_CONFIG"] {
        println!("cargo::rerun-if-env-changed={name}");
    }
    let settings = env::var_os("MACOSX_DEPLOYMENT_TARGET")
        .map(|_| env::var("TAURI_CONFIG").unwrap_or_default());
    whole::missing(Path::new("."), &target, settings.as_deref())
}
"#;

/// And what it asks.
const WHOLE: &str = r#"//! What has to be inside before the app that the owner uses may be built. `build.rs` asks this,
//! and `tests/whole.rs` tries it out.

use std::fs;
use std::path::Path;

/// The words of everybody whose work is inside.
pub const LICENSES: &str = "pages/licenses.html";
/// The page of the window.
pub const PAGE: &str = "../../web/dist/index.html";
/// The command for agents, without the name of the computer that it is for.
pub const NON: &str = "binaries/non";

/// Says what is missing, if anything is. `app` is the folder of this crate, and `target` the kind
/// of computer. `settings` are those that Tauri's own program adds while it makes an app, and
/// nothing if a mere program is built.
pub fn missing(app: &Path, target: &str, settings: Option<&str>) -> Option<&'static str> {
    let licenses = fs::read_to_string(app.join(LICENSES)).unwrap_or_default();
    if !licenses.contains("<details") {
        return Some("The licenses of what is inside are missing.");
    }
    if !app.join(PAGE).is_file() {
        return Some("The page of the window is missing.");
    }
    let has_non =
        fs::metadata(app.join(format!("{NON}-{target}"))).is_ok_and(|file| file.len() > 0);
    if !has_non || settings.is_some_and(|settings| !settings.contains(NON)) {
        return Some("The command `non` is missing.");
    }
    None
}
"#;
