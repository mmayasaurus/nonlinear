//! Hooks in the settings of the AI programs, as the window has them put in and taken away.
//! Every file here is in a folder of the test's own.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::fs::{self, Permissions};
use std::os::unix::fs::{PermissionsExt, symlink};
use std::path::{Path, PathBuf};

use common::open::Open;
use common::window_ops::places;
use nonlinear_core::testing::owner_ctx;
use nonlinear_server::Places;
use nonlinear_wire::{CopyKind, HookChange, HookPlace, HookedPart};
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
        places.codex = Some(own);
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
    assert!(
        list[3]
            .file
            .starts_with("~/Library/Application Support/Nonlinear Accounts/claude-")
    );
    for one in &list {
        assert_eq!((one.added, &one.trouble), (false, &None), "{one:?}");
    }
    b.does("account-2", "add");
    let added: Vec<bool> = b.list().iter().map(|one| one.added).collect();
    assert_eq!(added, [false, false, false, false, true]);
    b.s.asks(&json!({ "hook_change": { "place": "/etc/hosts", "does": "add" } }))
        .refused(404);
}

/// A hook has just spoken in a session of a crew member who runs on this account.
fn speaks(b: &Bench, program: &str, account: Option<&str>) {
    let whose = format!("on {}", account.unwrap_or("none"));
    let crew = "INSERT OR IGNORE INTO crew(name, name_key, family, account_label)
                VALUES(?1, ?1, 'one', ?2)";
    let sign = "INSERT INTO sessions(id, crew_id, program, folder, hooked, started_at, last_heard,
                    last_moved, expires_at)
                VALUES(hex(randomblob(8)), (SELECT id FROM crew WHERE name = ?1), ?2, '/x', 1, ?3,
                    ?3, ?3, ?3)";
    b.s.store
        .write(&owner_ctx(), "speaks", &(), |tx| {
            tx.conn.execute(crew, rusqlite::params![whose, account])?;
            tx.conn
                .execute(sign, rusqlite::params![whose, program, tx.now])?;
            tx.event("seed", None, Value::Null, Value::Null)
        })
        .unwrap();
}

#[test]
fn a_sign_counts_for_its_own_place_and_from_when_the_hooks_went_in() {
    let b = bench(CopyKind::Test, |places| {
        fs::create_dir(places.home.join(".codex")).unwrap();
    });
    let new = json!({ "label": "Second", "program": "claude", "own_key": false });
    b.s.asks(&json!({ "add_account": new })).ok();
    let signs = || -> Vec<bool> {
        let list = b.list().into_iter();
        list.map(|one| one.last_sign.is_some()).collect()
    };
    speaks(&b, "claude", None);
    b.s.clock.advance(1000);
    for place in ["claude", "codex", "account-1"] {
        b.does(place, "add");
    }
    // What was heard before says nothing about these: Codex may have to approve them again.
    assert_eq!(signs(), [false; 3]);
    b.s.clock.advance(1000);
    speaks(&b, "claude", Some("SECOND"));
    assert_eq!(signs(), [false, false, true]);
    speaks(&b, "codex", Some("Codex"));
    assert_eq!(signs(), [false, true, true]);
    // Whoever has no account runs on the usual sign-in.
    speaks(&b, "claude", None);
    assert_eq!(signs(), [true; 3]);
}

#[test]
fn of_two_places_for_the_same_nobody_can_tell_which_one_spoke() {
    let b = bench(CopyKind::Test, |places| {
        let own = places.home.join("my-codex");
        fs::create_dir(&own).unwrap();
        fs::create_dir(places.home.join(".codex")).unwrap();
        places.codex = Some(own);
    });
    b.does("codex", "add");
    speaks(&b, "codex", None);
    assert!(b.place("codex").last_sign.is_some());
    assert!(b.place("codex-app").last_sign.is_none());
    b.does("codex-app", "add");
    b.s.clock.advance(1000);
    speaks(&b, "codex", None);
    assert!(b.place("codex").last_sign.is_none());
    assert!(b.place("codex-app").last_sign.is_none());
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
