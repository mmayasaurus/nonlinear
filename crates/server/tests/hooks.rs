//! Hooks in the settings of the AI programs, as the window has them put in and taken away.
//! Every file here is in a folder of the test's own.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::fs::{self, Permissions};
use std::os::unix::fs::{PermissionsExt, symlink};
use std::path::{Path, PathBuf};
use std::sync::mpsc;

use common::open::{LONG, Open, files_in, holds};
use common::window_ops::places;
use nonlinear_core::testing::owner_ctx;
use nonlinear_server::Places;
use nonlinear_wire::{ACCOUNTS_FOLDER, CopyKind, HookChange, HookPlace, HookedPart};
use rusqlite::Connection;
use serde_json::{Value, json};
use tempfile::TempDir;

const MINE: &str = "{\n  \"model\": \"x\",\n  \"env\": { \"TOKEN\": \"nobodys-business\" },\n  \"hooks\": {\n    \"Stop\": [\n      { \"hooks\": [{ \"type\": \"command\", \"command\": \"say hi\" }] }\n    ]\n  }\n}\n";

struct Bench {
    s: Open,
    home: PathBuf,
}

fn bench(copy: CopyKind, change: impl FnOnce(&mut Places)) -> Bench {
    let dir = TempDir::new().unwrap();
    let home = dir.path().join("home");
    let mut places = places(&home);
    change(&mut places);
    let s = Open::on(dir, copy, |settings| settings.places = Some(places));
    Bench { s, home }
}

impl Bench {
    fn settings(&self) -> PathBuf {
        self.home.join(".claude/settings.json")
    }

    fn list(&self) -> Vec<HookPlace> {
        serde_json::from_value(self.s.asks(&json!("hooks")).ok()).unwrap()
    }

    fn place(&self, id: &str) -> HookPlace {
        self.list().into_iter().find(|one| one.id == id).unwrap()
    }

    fn look(&self, place: &str, does: &str) -> HookChange {
        let op = json!({ "hook_change": { "place": place, "does": does } });
        serde_json::from_value(self.s.asks(&op).ok()).unwrap()
    }

    fn yes(&self, place: &str, does: &str, seen: &str) -> common::open::Got {
        let op = json!({ "change_hooks": { "place": place, "does": does, "seen": seen } });
        self.s.asks(&op)
    }

    /// Looks, and says yes.
    fn does(&self, place: &str, does: &str) -> HookChange {
        let change = self.look(place, does);
        self.yes(place, does, &change.seen).ok();
        change
    }

    fn in_folder(&self, folder: &Path) -> Vec<String> {
        let mut names: Vec<String> = fs::read_dir(folder)
            .unwrap()
            .map(|entry| entry.unwrap().file_name().into_string().unwrap())
            .collect();
        names.sort();
        names
    }
}

fn test() -> Bench {
    bench(CopyKind::Test, |_| ())
}

#[test]
fn hooks_go_in_beside_others_and_out_again_to_the_same_bytes() {
    let b = test();
    fs::write(b.settings(), MINE).unwrap();
    fs::set_permissions(b.settings(), Permissions::from_mode(0o640)).unwrap();
    assert!(!b.place("claude").added);
    let change = b.look("claude", "add");
    assert_eq!(change.file, "~/.claude/settings.json");
    // Only to look changes nothing.
    assert_eq!(fs::read_to_string(b.settings()).unwrap(), MINE);
    assert_eq!(b.in_folder(&b.home.join(".claude")), ["settings.json"]);

    b.yes("claude", "add", &change.seen).ok();
    let now = fs::read_to_string(b.settings()).unwrap();
    for line in &change.lines {
        assert!(now.contains(line.as_str()), "{line}");
    }
    let value: Value = serde_json::from_str(&now).unwrap();
    let stop = value["hooks"]["Stop"].as_array().unwrap();
    assert_eq!(stop.len(), 2);
    assert_eq!(stop[0]["hooks"][0]["command"], "say hi");
    // The whole path of `non`, and the data folder, because this isn't the usual one.
    let command = stop[1]["hooks"][0]["command"].as_str().unwrap();
    let data = b.s.store.dir().display().to_string();
    assert!(
        command.starts_with(&format!(
            "NONLINEAR_HOME={data} {}/bin/non hook",
            b.home.display()
        )),
        "{command}"
    );
    let place = b.place("claude");
    assert!(place.added && !place.outdated && place.last_sign.is_none());

    // The one before is kept beside it, for the same people as before.
    let files = b.in_folder(&b.home.join(".claude"));
    assert_eq!(files.len(), 2, "{files:?}");
    assert!(
        files[1].starts_with("settings.json.before-nonlinear-"),
        "{files:?}"
    );
    let copy = b.home.join(".claude").join(&files[1]);
    assert_eq!(fs::read_to_string(&copy).unwrap(), MINE);
    for file in [&copy, &b.settings()] {
        let mode = fs::metadata(file).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode, 0o640, "{}", file.display());
    }
    // A second time there is nothing to do, and nothing is written.
    assert!(b.does("claude", "add").lines.is_empty());
    assert_eq!(b.in_folder(&b.home.join(".claude")).len(), 2);

    let out = b.does("claude", "take_away");
    assert_eq!(out.lines, change.lines);
    assert_eq!(fs::read_to_string(b.settings()).unwrap(), MINE);
    assert!(!b.place("claude").added);
    let what = "SELECT group_concat(kind, ' ') FROM events WHERE kind LIKE 'hooks.%'";
    let told: String = common::one(&b.s.store, what);
    assert_eq!(told, "hooks.add hooks.take_away");
}

/// Every hook of somebody else, by the event and the two numbers that Codex remembers an
/// approval by.
fn approved(file: &Path) -> Vec<(String, usize, usize, String)> {
    let text = fs::read_to_string(file).unwrap();
    let value: Value = serde_json::from_str(&text).unwrap();
    let mut all = Vec::new();
    for (event, groups) in value["hooks"].as_object().into_iter().flatten() {
        for (nth, group) in groups.as_array().unwrap().iter().enumerate() {
            for (at, hook) in group["hooks"].as_array().unwrap().iter().enumerate() {
                let command = hook["command"].as_str().unwrap();
                if !command.contains(" hook --program ") {
                    all.push((event.clone(), nth, at, command.to_owned()));
                }
            }
        }
    }
    all
}

/// Codex quietly stops running a hook that has moved, and the owner may count on theirs.
#[test]
fn the_hooks_of_others_keep_their_places() {
    let b = bench(CopyKind::Test, |places| {
        fs::create_dir(places.home.join(".codex")).unwrap();
    });
    let file = b.home.join(".codex/hooks.json");
    let theirs = |command: &str| json!({ "hooks": [{ "type": "command", "command": command }] });
    let two = json!([theirs("./check.sh"), theirs("say hi")]);
    let before = format!("{:#}\n", json!({ "hooks": { "PreToolUse": two } }));
    fs::write(&file, &before).unwrap();
    let was = approved(&file);
    assert_eq!(was.len(), 2);

    assert_eq!(b.does("codex", "add").moves, 0);
    assert_eq!(approved(&file), was);
    // Hooks of a Nonlinear that was somewhere else are written over where they are, also if
    // somebody has put one of theirs behind them since.
    let mut value: Value = serde_json::from_slice(&fs::read(&file).unwrap()).unwrap();
    let list = value["hooks"]["PreToolUse"].as_array_mut().unwrap();
    list.push(theirs("say bye"));
    let text = format!("{value:#}\n").replace("/bin/non ", "/old/non ");
    fs::write(&file, &text).unwrap();
    let was = approved(&file);
    assert_eq!(was.len(), 3);
    let place = b.place("codex");
    assert!(place.outdated && !place.added, "{place:?}");
    assert_eq!(b.does("codex", "add").moves, 0);
    let place = b.place("codex");
    assert!(place.added && !place.outdated, "{place:?}");
    assert_eq!(approved(&file), was);

    // Taking ours away moves only the one behind them, and says so before.
    let out = b.look("codex", "take_away");
    assert_eq!(out.moves, 1);
    for line in &out.lines {
        assert!(!line.contains("say") && line.trim() != ",", "{line}");
    }
    b.yes("codex", "take_away", &out.seen).ok();
    let now = approved(&file);
    assert_eq!(now[..2], was[..2]);
    assert_eq!((now[2].1, was[2].1), (2, 3));
}

#[test]
fn a_file_that_changed_meanwhile_isnt_written() {
    let b = test();
    fs::write(b.settings(), MINE).unwrap();
    let change = b.look("claude", "add");
    let since = MINE.replace("\"x\"", "\"y\"");
    fs::write(b.settings(), &since).unwrap();
    let why = b.yes("claude", "add", &change.seen).refused(409);
    assert!(why.contains("has changed since"), "{why}");
    assert_eq!(fs::read_to_string(b.settings()).unwrap(), since);
    assert_eq!(b.in_folder(&b.home.join(".claude")), ["settings.json"]);
    // One that has come or gone meanwhile is another one too.
    fs::remove_file(b.settings()).unwrap();
    b.yes("claude", "add", &change.seen).refused(409);
    let none = b.look("claude", "add");
    fs::write(b.settings(), "{}").unwrap();
    b.yes("claude", "add", &none.seen).refused(409);
    assert_eq!(fs::read_to_string(b.settings()).unwrap(), "{}");
}

/// `non hooks show` also has a hook for the tools of `non mcp`, which the owner can put in by
/// hand. The app never adds it: an older Codex that finds this kind runs none in that file. And
/// where it is, it stays.
#[test]
fn the_hook_for_the_tools_is_left_to_the_owner() {
    let b = bench(CopyKind::Test, |places| {
        fs::create_dir(places.home.join(".codex")).unwrap();
    });
    let file = b.home.join(".codex/hooks.json");
    for place in ["claude", "codex"] {
        let lines = b.look(place, "add").lines.join("\n");
        assert!(!lines.contains("mcp_tool"), "{lines}");
    }
    b.does("codex", "add");
    let mut value: Value = serde_json::from_slice(&fs::read(&file).unwrap()).unwrap();
    let theirs = json!({
        "matcher": "mcp__nonlinear__[a-z].*",
        "hooks": [{ "type": "mcp_tool", "server": "nonlinear", "tool": "Hook", "timeout": 5 }],
    });
    let list = value["hooks"]["PreToolUse"].as_array_mut().unwrap();
    list.push(theirs.clone());
    fs::write(&file, format!("{value:#}\n")).unwrap();
    let place = b.place("codex");
    assert!(place.added && !place.outdated, "{place:?}");
    // It moves up, and Codex asks for its approval again as for any other.
    assert_eq!(b.does("codex", "take_away").moves, 1);
    let left: Value = serde_json::from_slice(&fs::read(&file).unwrap()).unwrap();
    assert_eq!(left, json!({ "hooks": { "PreToolUse": [theirs] } }));
}

/// Taking the right to write away, or locking it in the Finder, is how somebody says no.
#[test]
fn a_file_that_may_not_be_changed_stays_and_leaves_no_copy() {
    let b = test();
    fs::write(b.settings(), MINE).unwrap();
    let change = b.look("claude", "add");
    fs::set_permissions(b.settings(), Permissions::from_mode(0o444)).unwrap();
    let look = json!({ "hook_change": { "place": "claude", "does": "add" } });
    for got in [b.s.asks(&look), b.yes("claude", "add", &change.seen)] {
        let why = got.refused(409);
        assert!(why.contains("aren't allowed to change"), "{why}");
    }
    assert_eq!(fs::read_to_string(b.settings()).unwrap(), MINE);
    assert_eq!(b.in_folder(&b.home.join(".claude")), ["settings.json"]);
    // It can still be read, so it is still known how it is with it.
    let place = b.place("claude");
    assert_eq!((place.added, place.trouble), (false, None));
}

/// The answer can get lost on its way, and then the window asks again.
#[test]
fn what_is_done_already_isnt_refused() {
    let b = test();
    let history = || -> String {
        let what = "SELECT group_concat(kind, ' ') FROM events WHERE kind LIKE 'hooks.%'";
        common::one(&b.s.store, what)
    };
    fs::write(b.settings(), MINE).unwrap();
    for (does, lines) in [
        ("add", "hooks.add"),
        ("take_away", "hooks.add hooks.take_away"),
    ] {
        let seen = b.look("claude", does).seen;
        b.yes("claude", does, &seen).ok();
        let text = fs::read_to_string(b.settings()).unwrap();
        let files = b.in_folder(&b.home.join(".claude")).len();
        b.yes("claude", does, &seen).ok();
        assert_eq!(fs::read_to_string(b.settings()).unwrap(), text);
        assert_eq!(b.in_folder(&b.home.join(".claude")).len(), files);
        assert_eq!(history(), lines);
    }
    // They went in the first time, and that couldn't be noted. Then it is now.
    let seen = b.look("claude", "add").seen;
    b.yes("claude", "add", &seen).ok();
    b.s.store
        .write(&owner_ctx(), "seed", &(), |tx| {
            tx.conn
                .execute("UPDATE settings SET value = '{}' WHERE key = 'hooks'", [])?;
            tx.event("seed", None, Value::Null, Value::Null)
        })
        .unwrap();
    b.yes("claude", "add", &seen).ok();
    assert!(b.s.store.hooks_added().unwrap().contains_key("claude"));
}

/// Two windows can say yes at once. Each change is worked out from the file as it is, so the
/// second one waits its turn.
#[test]
fn one_change_is_made_at_a_time() {
    let b = test();
    let b = &b;
    let seen = &b.look("claude", "add").seen;
    std::thread::scope(|scope| {
        // A change is only over once the history has it. While nobody can save anything, the
        // first one goes on for as long as this wants.
        let (holds, is_held) = mpsc::channel();
        let (lets_go, goes) = mpsc::channel::<()>();
        let hold = move |_: &mut Connection| {
            holds.send(()).unwrap();
            // It ends in any case, also if something fails below.
            let _ = goes.recv();
            Ok(())
        };
        scope.spawn(move || b.s.store.with_writer(hold).unwrap());
        is_held.recv_timeout(LONG).unwrap();

        let (says, answers) = mpsc::channel();
        for says in [says.clone(), says] {
            scope.spawn(move || says.send(b.yes("claude", "add", seen)).unwrap());
        }
        let why = answers.recv_timeout(LONG).unwrap().refused(429);
        assert!(why.contains("busy with the last one of these"), "{why}");
        assert!(answers.try_recv().is_err());
        drop(lets_go);
        answers.recv_timeout(LONG).unwrap().ok();
    });
    assert!(b.place("claude").added);
}

#[test]
fn a_file_that_isnt_json_is_left_alone_with_a_word() {
    let b = test();
    for text in [
        "{ \"TOKEN\": nobodys-business }",
        "",
        "[1]",
        "{\"hooks\": 7}",
    ] {
        fs::write(b.settings(), text).unwrap();
        let place = b.place("claude");
        let trouble = place.trouble.unwrap();
        assert!(!trouble.contains("byte order mark"), "{trouble}");
        assert!(!place.added);
        for does in ["add", "take_away"] {
            let op = json!({ "hook_change": { "place": "claude", "does": does } });
            let why = b.s.asks(&op).refused(409);
            assert!(why.starts_with(&trouble), "{why}");
            assert!(why.ends_with("Nothing was changed."), "{why}");
            assert!(!why.contains("nobodys"), "{why}");
        }
        assert_eq!(fs::read_to_string(b.settings()).unwrap(), text);
    }
    assert_eq!(b.in_folder(&b.home.join(".claude")), ["settings.json"]);
    // Nobody sees this one in an editor, so "line 1" would help nobody.
    fs::write(b.settings(), "\u{feff}{}").unwrap();
    let trouble = b.place("claude").trouble.unwrap();
    assert!(trouble.contains("byte order mark"), "{trouble}");
}

/// Nothing else of the owner's in there gets into an answer or the log.
#[test]
fn the_rest_of_the_file_never_leaves_it() {
    let b = test();
    fs::write(b.settings(), MINE).unwrap();
    let mut said = vec![b.s.asks(&json!("hooks")).all()];
    for does in ["add", "take_away"] {
        let op = json!({ "hook_change": { "place": "claude", "does": does } });
        said.push(b.s.asks(&op).all());
        b.does("claude", does);
    }
    said.extend(b.s.lines.all());
    for said in said {
        assert!(
            !said.contains("nobodys") && !said.contains("say hi"),
            "{said}"
        );
    }
}

#[test]
fn a_file_that_is_a_link_stays_one() {
    let b = test();
    let real = b.home.join("dotfiles");
    fs::create_dir(&real).unwrap();
    fs::write(real.join("claude.json"), "{}\n").unwrap();
    symlink(real.join("claude.json"), b.settings()).unwrap();
    b.does("claude", "add");
    assert!(b.settings().symlink_metadata().unwrap().is_symlink());
    assert!(
        fs::read_to_string(real.join("claude.json"))
            .unwrap()
            .contains("hook --program")
    );
    b.does("claude", "take_away");
    assert_eq!(
        fs::read_to_string(real.join("claude.json")).unwrap(),
        "{}\n"
    );
    // One that leads nowhere is no file that could be made anew.
    fs::remove_file(b.settings()).unwrap();
    symlink(real.join("gone.json"), b.settings()).unwrap();
    assert!(
        b.place("claude")
            .trouble
            .unwrap()
            .contains("can't be opened")
    );
}

#[test]
fn a_program_without_a_file_gets_one() {
    let b = test();
    let change = b.does("claude", "add");
    let text = fs::read_to_string(b.settings()).unwrap();
    assert_eq!(change.lines.join("\n") + "\n", text);
    let mode = fs::metadata(b.settings()).unwrap().permissions().mode() & 0o777;
    assert_eq!(mode, 0o600);
    // Nothing was there, so there is nothing to keep. And no file is ever taken away.
    assert_eq!(b.in_folder(&b.home.join(".claude")), ["settings.json"]);
    b.does("claude", "take_away");
    let left: Value = serde_json::from_slice(&fs::read(b.settings()).unwrap()).unwrap();
    assert_eq!(left, json!({}));
}

#[test]
fn the_everyday_one_names_no_data_folder() {
    let b = bench(CopyKind::Everyday, |_| ());
    let lines = b.look("claude", "add").lines.join("\n");
    assert!(!lines.contains("NONLINEAR_HOME"), "{lines}");
    // Those of a copy for tests in the same file aren't its own.
    let other = test();
    let change = other.look("claude", "add");
    fs::write(b.settings(), change.lines.join("\n")).unwrap();
    let place = b.place("claude");
    assert!(place.outdated && !place.added, "{place:?}");
    b.does("claude", "add");
    assert!(b.place("claude").added);
    assert!(
        !fs::read_to_string(b.settings())
            .unwrap()
            .contains("NONLINEAR_HOME")
    );
    // One of them is there twice, and then nobody can say which one the new one is for.
    let text = change.lines.join("\n");
    let stop = text.lines().find(|line| line.contains("\"Stop\"")).unwrap();
    let group = &stop[stop.find('[').unwrap() + 1..stop.rfind(']').unwrap()];
    let twice = text.replace(stop, &stop.replace(group, &format!("{group},{group}")));
    fs::write(b.settings(), &twice).unwrap();
    let op = json!({ "hook_change": { "place": "claude", "does": "add" } });
    let why = b.s.asks(&op).refused(409);
    assert!(why.contains("Take those away first"), "{why}");
    assert_eq!(fs::read_to_string(b.settings()).unwrap(), twice);
    b.does("claude", "take_away");
    b.does("claude", "add");
    assert!(b.place("claude").added);
}

#[test]
fn every_folder_of_settings_has_a_line_of_its_own() {
    let b = bench(CopyKind::Test, |places| {
        let own = places.home.join("my-codex");
        for folder in [&own, &places.home.join(".codex")] {
            fs::create_dir(folder).unwrap();
        }
        places.folders.push((nonlinear_wire::AiProgram::Codex, own));
    });
    for (label, program) in [("Second", "claude"), ("Codex 2", "codex")] {
        let new = json!({ "label": label, "program": program, "own_key": false });
        b.s.asks(&json!({ "add_account": new })).ok();
    }
    let list = b.list();
    let told: Vec<_> = list
        .iter()
        .map(|one| (one.id.as_str(), one.name.as_str(), one.part))
        .collect();
    let (app, terminal) = (HookedPart::App, HookedPart::Terminal);
    let expected = [
        ("claude", "Claude", terminal),
        ("codex-app", "Codex, the app", app),
        ("codex", "Codex, in Terminal", terminal),
        ("account-1", "Second", terminal),
        ("account-2", "Codex 2", terminal),
    ];
    assert_eq!(told, expected);
    assert_eq!(list[1].file, "~/.codex/hooks.json");
    assert_eq!(list[2].file, "~/my-codex/hooks.json");
    let accounts_prefix = format!("~/{}/claude-", ACCOUNTS_FOLDER.join("/"));
    assert!(
        list[3].file.starts_with(&accounts_prefix),
        "{}",
        list[3].file
    );
    for one in &list {
        assert_eq!((one.added, &one.trouble), (false, &None), "{one:?}");
    }
    b.does("account-2", "add");
    let added: Vec<bool> = b.list().iter().map(|one| one.added).collect();
    assert_eq!(added, [false, false, false, false, true]);
    b.s.asks(&json!({ "hook_change": { "place": "/etc/hosts", "does": "add" } }))
        .refused(404);
    // Starting the program once wouldn't bring this one back.
    let all = b.home.join(PathBuf::from_iter(ACCOUNTS_FOLDER));
    let name = b.s.store.accounts().unwrap()[3].folder.clone().unwrap();
    let folder = all.join(name);
    let other = b.home.join("other");
    fs::rename(&folder, &other).unwrap();
    std::os::unix::fs::symlink(&other, &folder).unwrap();
    assert!(b.place("account-1").trouble.unwrap().contains("link"));
    fs::rename(&all, b.home.join("away")).unwrap();
    let trouble = b.place("account-1").trouble.unwrap();
    assert!(trouble.contains("Put it back"), "{trouble}");
}

/// Says something about a run of `agent-a`, as `non` does.
fn says(b: &Bench, program: &str, settings: Option<Value>, report: Value) {
    let mut place = json!({ "program": program, "folder": b.home, "session": "run-1" });
    if let Some(settings) = settings {
        place["settings"] = settings;
    }
    let op = json!({ "run": report });
    let call = json!({ "request_id": uuid::Uuid::new_v4(), "place": place, "op": op });
    let key = format!("Bearer {}", b.s.crew_key());
    let headers = [("Authorization", key.as_str())];
    b.s.send("POST /v1/call", &headers, call.to_string().as_bytes())
        .ok();
}

/// A hook has just spoken in a program that was given this folder of settings, or none.
fn speaks(b: &Bench, program: &str, folder: Option<&Path>) {
    let settings = folder.map_or(json!("usual"), |folder| json!({ "folder": folder }));
    says(b, program, Some(settings), json!("working"));
}

fn signs(b: &Bench) -> Vec<(String, bool)> {
    let list = b.list().into_iter();
    list.map(|one| (one.id, one.last_sign.is_some())).collect()
}

/// It is about the file that the hook stands in, and not about the account that its agent has:
/// only `non run` starts an agent on that one.
#[test]
fn a_sign_counts_for_the_settings_that_the_session_read() {
    let b = bench(CopyKind::Test, |places| {
        fs::create_dir(places.home.join(".codex")).unwrap();
    });
    let new = json!({ "label": "Second", "program": "claude", "own_key": false });
    b.s.asks(&json!({ "add_account": new })).ok();
    let seed = "UPDATE crew SET account_label = 'Second'";
    b.s.store
        .write(&owner_ctx(), "seed", &(), |tx| {
            tx.conn.execute(seed, [])?;
            tx.event("seed", None, Value::Null, Value::Null)
        })
        .unwrap();
    let is = |claude, codex, second| {
        [("claude", claude), ("codex", codex), ("account-1", second)]
            .map(|(id, sign)| (id.to_owned(), sign))
    };
    speaks(&b, "claude", None);
    b.s.clock.advance(1000);
    for place in ["claude", "codex", "account-1"] {
        b.does(place, "add");
    }
    // What was heard before says nothing about these: Codex may have to approve them again.
    assert_eq!(signs(&b), is(false, false, false));
    b.s.clock.advance(1000);
    // Somebody has started it by hand, or an app has.
    speaks(&b, "claude", None);
    assert_eq!(signs(&b), is(true, false, false));
    let folder = nonlinear_core::Store::accounts(&b.s.store).unwrap();
    let folder = folder[3].folder.clone().unwrap();
    let all = b.home.join(PathBuf::from_iter(ACCOUNTS_FOLDER));
    speaks(&b, "claude", Some(&all.join(&folder)));
    assert_eq!(signs(&b), is(true, false, true));
    // The usual folder by its name, through a link, is still the usual one.
    symlink(b.home.join(".codex"), b.home.join("a link")).unwrap();
    speaks(&b, "codex", Some(&b.home.join("a link")));
    assert_eq!(signs(&b), is(true, true, true));
}

/// Its key opens nothing any more, so whatever still runs in its name gives no sign and hears of
/// no account. With its new key everything is as it was.
#[test]
fn a_retired_agent_gives_no_sign_and_comes_back_to_its_folder() {
    let b = test();
    let new = json!({ "label": "Second", "program": "claude", "own_key": false });
    b.s.asks(&json!({ "add_account": new })).ok();
    let crew: i64 = common::one(&b.s.store, "SELECT id FROM crew");
    let owner = |op: Value| b.s.window(&json!({ "owner": op })).ok();
    let to = json!({ "field": "account", "from": null, "to": "Second" });
    let edit = json!([{ "what": { "crew": crew }, "changes": [to] }]);
    b.s.window(&json!({ "edit": edit })).ok();
    for place in ["claude", "account-1"] {
        b.does(place, "add");
    }
    b.s.clock.advance(1000);
    let old = b.s.crew_key();
    let runs_on = |key: &str| b.s.call(key, &json!("runs_on"));
    let before = runs_on(&old).ok();
    let folder = PathBuf::from(before["folder"].as_str().unwrap());
    let hook = |key: &str| {
        let settings = json!({ "folder": folder });
        let place = json!({ "program": "claude", "folder": b.home, "session": "run-1",
                            "settings": settings });
        let op = json!({ "run": "working" });
        let call = json!({ "request_id": uuid::Uuid::new_v4(), "place": place, "op": op });
        let key = format!("Bearer {key}");
        let headers = [("Authorization", key.as_str())];
        b.s.send("POST /v1/call", &headers, call.to_string().as_bytes())
    };

    let it = json!({ "kind": "crew", "id": crew.to_string() });
    owner(json!({ "trash": [it] }));
    assert_eq!((runs_on(&old).status, hook(&old).status), (401, 401));
    let is = |sign| [("claude".to_owned(), false), ("account-1".to_owned(), sign)];
    assert_eq!(signs(&b), is(false));
    // Nobody takes the account or its folder away with it: another one can be on it.
    assert!(folder.is_dir());
    let accounts = b.s.asks(&json!("accounts")).ok();
    assert_eq!(accounts["accounts"].as_array().unwrap().len(), 4);

    owner(json!({ "put_back": [it] }));
    let key = b.s.crew_key();
    assert_ne!(key, old);
    assert_eq!(runs_on(&key).ok(), before);
    hook(&key).ok();
    assert_eq!(signs(&b), is(true));
    assert_eq!((runs_on(&old).status, hook(&old).status), (401, 401));
}

/// Nothing is noted of a folder that is none of these, and nobody finds it anywhere.
#[test]
fn a_folder_that_nobody_knows_is_kept_nowhere() {
    let b = test();
    b.does("claude", "add");
    let theirs = b.home.join("nobodys-business");
    fs::create_dir(&theirs).unwrap();
    speaks(&b, "claude", Some(&theirs));
    speaks(&b, "something else", None);
    assert_eq!(signs(&b), [("claude".to_owned(), false)]);
    speaks(&b, "claude", Some(&b.home.join(".claude")));
    assert_eq!(signs(&b), [("claude".to_owned(), true)]);
    assert!(!b.s.lines.all().join("\n").contains("nobodys"));
    for (path, bytes) in files_in(&b.s.dir.path().join("data")) {
        assert!(!holds(&bytes, "nobodys"), "{}", path.display());
    }
}

#[test]
fn of_two_places_for_the_same_each_has_its_own_sign() {
    let b = bench(CopyKind::Test, |places| {
        let own = places.home.join("my-codex");
        fs::create_dir(&own).unwrap();
        fs::create_dir(places.home.join(".codex")).unwrap();
        places.folders.push((nonlinear_wire::AiProgram::Codex, own));
    });
    b.does("codex", "add");
    b.does("codex-app", "add");
    speaks(&b, "codex", None);
    let is = |app, terminal| {
        [("claude", false), ("codex-app", app), ("codex", terminal)]
            .map(|(id, sign)| (id.to_owned(), sign))
    };
    assert_eq!(signs(&b), is(true, false));
    speaks(&b, "codex", Some(&b.home.join("my-codex")));
    assert_eq!(signs(&b), is(true, true));
}

/// The companion of `non run` says every now and then that the program is still there. That is
/// no sign that hooks work.
#[test]
fn the_time_of_a_sign_is_when_a_hook_spoke() {
    let b = test();
    b.does("claude", "add");
    b.s.clock.advance(1000);
    says(&b, "claude", None, json!({ "started": "new" }));
    assert_eq!(b.place("claude").last_sign, None);
    let usual = Some(json!("usual"));
    says(&b, "claude", usual, json!("working"));
    let then = b.place("claude").last_sign.unwrap();
    assert_eq!(then, b.s.store.now());
    b.s.clock.advance(60_000);
    for report in ["running", "ended"] {
        says(&b, "claude", None, json!(report));
    }
    assert_eq!(b.place("claude").last_sign, Some(then));
}

#[test]
fn without_a_non_that_stays_no_hook_goes_in() {
    let b = bench(CopyKind::Test, |places| places.non = None);
    assert!(b.place("claude").trouble.unwrap().contains("`non`"));
    let b = bench(CopyKind::Test, |places| {
        let folder = places.home.join("AppTranslocation/x");
        fs::create_dir_all(&folder).unwrap();
        fs::write(folder.join("non"), "").unwrap();
        places.non = Some(folder.join("non"));
    });
    assert!(b.place("claude").trouble.unwrap().contains("Applications"));
}
