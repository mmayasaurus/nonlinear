//! Accounts that get another name or go, through the real server: what the program of an
//! account hears, what becomes of its folder, and what the next start goes on with. The
//! programs are small ones of the test, and so is the Trash.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use common::ai::{EMAIL, PLAN, accounts, add, is_gone, places, program};
use common::open::{Open, crew, open, until};
use nonlinear_core::NewAccount;
use nonlinear_core::testing::owner_ctx;
use nonlinear_server::{Answers, AskedOfMac, Places, StandIn};
use nonlinear_wire::{ACCOUNTS_FOLDER, AccountMove, AiProgram, CopyKind, CrewMember, WhichAccount};
use serde_json::{Value, json};
use tempfile::TempDir;

const CLAUDE: WhichAccount = WhichAccount {
    program: AiProgram::Claude,
    id: None,
};

fn claude(id: i64) -> WhichAccount {
    WhichAccount {
        id: Some(id),
        ..CLAUDE
    }
}

/// A server on this folder, on a Mac with a Trash of its own, or with none.
fn on(dir: TempDir, copy: CopyKind, trash: bool, change: impl FnOnce(&mut Places)) -> Open {
    let mut places = places(dir.path());
    fs::create_dir_all(&places.search[0]).unwrap();
    change(&mut places);
    let desk = Arc::new(StandIn::default());
    desk.prepare(Answers {
        trash: trash.then(|| dir.path().join("Trash")),
        ..Answers::default()
    });
    Open::at(dir, "data", copy, desk.clone(), desk, |settings| {
        settings.places = Some(places)
    })
}

fn with_trash() -> Open {
    on(TempDir::new().unwrap(), CopyKind::Test, true, |_| ())
}

/// Stops it, and starts another one on the same folder.
fn again(s: Open, trash: bool) -> Open {
    on(s.leave(), CopyKind::Test, trash, |_| ())
}

/// A `claude` that is signed in wherever there is a file `signed-in`. It writes down each time
/// that it is to sign out, where, where it would look for other sign-ins, and how many things
/// are in the folder. `logout` is what it does then. With a file `odd` it answers in a way that
/// nobody knows.
fn signs_out(s: &Open, logout: &str) {
    let notes = s.dir.path().join("logouts");
    let script = format!(
        r#"own="$CLAUDE_CONFIG_DIR"
case "$*" in
"auth status")
  if [ -e "$own/odd" ]; then echo '{EMAIL}'; exit 0; fi
  if [ -e "$own/signed-in" ]; then {PLAN}; else echo '{{"loggedIn": false}}'; exit 1; fi;;
"auth logout")
  echo "$own $ANTHROPIC_CONFIG_DIR" $(ls "$own" | wc -l) >> '{}'
  {logout};;
*) exit 7;;
esac"#,
        notes.display()
    );
    program(s, "claude", &script);
}

const WORKS: &str = r#"mv "$own/signed-in" "$own/signed-out""#;

fn logouts(s: &Open) -> Vec<String> {
    let notes = fs::read_to_string(s.dir.path().join("logouts")).unwrap_or_default();
    notes.lines().map(str::to_owned).collect()
}

/// Adds an account that is signed in and has an old conversation. Gives back its folder too.
fn add_used(s: &Open, label: &str) -> (WhichAccount, PathBuf) {
    let id = add(s, label, "claude", false);
    let all = s.store.accounts().unwrap();
    let account = all.into_iter().find(|one| one.id == Some(id)).unwrap();
    let folder = places(s.dir.path()).accounts.join(account.folder.unwrap());
    fs::write(folder.join("signed-in"), "").unwrap();
    fs::create_dir(folder.join("projects")).unwrap();
    fs::write(folder.join("projects/one.jsonl"), "What was said.").unwrap();
    (claude(id), folder)
}

/// All of it is in the Trash, and nothing where it was.
fn is_in_the_trash(s: &Open, folder: &Path) -> bool {
    let there = s.dir.path().join("Trash").join(folder.file_name().unwrap());
    let said = fs::read_to_string(there.join("projects/one.jsonl"));
    !folder.exists() && said.is_ok_and(|said| said == "What was said.")
}

/// How often the Mac was asked for it.
fn asked_the_mac(s: &Open) -> usize {
    let asked = s.desk.asked().into_iter();
    let trash = asked.filter(|one| matches!(one, AskedOfMac::ToTheTrash { .. }));
    trash.count()
}

fn remove(account: WhichAccount, moves: &[AccountMove]) -> Value {
    json!({ "remove_account": { "account": account, "moves": moves } })
}

/// Removes one that nobody runs on, and gives back what is left of it.
fn left_of(s: &Open, account: WhichAccount) -> Option<String> {
    let answer = s.asks(&remove(account, &[])).ok();
    answer["left"].as_str().map(str::to_owned)
}

fn labels(s: &Open) -> Vec<String> {
    let all = s.store.accounts().unwrap().into_iter();
    all.map(|one| one.label).collect()
}

fn nothing_is_left(s: &Open) -> bool {
    let all = s.store.removed_accounts().unwrap();
    all.iter().all(|one| one.left.is_none())
}

fn accounts_of_the_crew(s: &Open) -> Vec<Option<String>> {
    let crew: Vec<CrewMember> = serde_json::from_value(s.asks(&json!("crew")).ok()).unwrap();
    crew.into_iter().map(|one| one.crew.account).collect()
}

// ---- All goes well ----

#[test]
fn the_first_start_after_going_back_leaves_removed_folders_alone() {
    let s = with_trash();
    signs_out(&s, "exit 1");
    let (second, folder) = add_used(&s, "Second");
    assert!(left_of(&s, second).is_some());
    let tried = logouts(&s);
    let backup = s.store.back_up().unwrap();
    signs_out(&s, WORKS);
    let ready = s.store.get_ready_to_go_back(&backup.dir).unwrap();
    let dir = s.leave();
    let home = nonlinear_core::Home::open(&dir.path().join("data")).unwrap();
    nonlinear_core::go_back(ready, home).unwrap();
    let s = on(dir, CopyKind::Test, true, |_| ());
    until("no unfinished removal", || nothing_is_left(&s));
    assert_eq!(logouts(&s), tried);
    assert_eq!(asked_the_mac(&s), 0);
    assert!(folder.join("signed-in").is_file());
    assert!(folder.join("projects/one.jsonl").is_file());
}

#[test]
fn a_repeated_add_never_makes_an_account_folder_again() {
    let s = with_trash();
    let backup = s.store.back_up().unwrap();
    let change = json!({"add_account":{"program":"claude","label":"Second","own_key":false}});
    let body = s.call_as_json(&json!({"window":change}));
    let send = || s.page_sends("POST /v1/call", &body);
    let first = send().ok();
    let accounts = places(s.dir.path()).accounts;
    fs::rename(&accounts, s.dir.path().join("elsewhere")).unwrap();

    let ready = s.store.get_ready_to_go_back(&backup.dir).unwrap();
    assert_eq!(send().ok(), first);
    assert!(!accounts.exists());
    assert_eq!(s.asks(&change).status, 503);
    let mut other: Value = serde_json::from_slice(&body).unwrap();
    other["op"]["window"]["add_account"]["label"] = json!("Third");
    s.page_sends("POST /v1/call", &serde_json::to_vec(&other).unwrap())
        .refused(400);
    assert!(!accounts.exists());
    ready.give_up();
    assert_eq!(send().ok(), first);
    assert!(!accounts.exists());
}

#[test]
fn a_repeated_rename_gets_its_saved_reply_during_the_pause() {
    repeat_during_pause(
        json!({"rename_account":{"account":CLAUDE,"from":"Claude","label":"First"}}),
    );
}

#[test]
fn a_repeated_move_gets_its_saved_reply_during_the_pause() {
    repeat_during_pause(json!({"move_crew":{"crew":[1],"account":CLAUDE}}));
}

fn repeat_during_pause(change: Value) {
    let s = with_trash();
    let backup = s.store.back_up().unwrap();
    let body = s.call_as_json(&json!({"window":change}));
    let send = || s.page_sends("POST /v1/call", &body);
    let first = send().ok();
    let ready = s.store.get_ready_to_go_back(&backup.dir).unwrap();
    assert_eq!(send().ok(), first);
    assert_eq!(s.asks(&change).status, 503);
    ready.give_up();
}

#[test]
fn going_back_restores_the_list_but_doesnt_swap_account_folders() {
    let s = with_trash();
    signs_out(&s, WORKS);
    let (first, folder) = add_used(&s, "Second");
    s.store.move_crew(&owner_ctx(), &[1], first).unwrap();
    let backup = s.store.back_up().unwrap();
    let moved = AccountMove {
        crew: 1,
        account: CLAUDE,
    };
    s.asks(&remove(first, &[moved])).ok();
    let (later, other) = add_used(&s, "Second");
    assert_ne!(first, later);
    assert_ne!(folder, other);

    let ready = s.store.get_ready_to_go_back(&backup.dir).unwrap();
    let dir = s.leave();
    let home = nonlinear_core::Home::open(&dir.path().join("data")).unwrap();
    nonlinear_core::go_back(ready, home).unwrap();
    let s = on(dir, CopyKind::Test, true, |_| ());
    assert_eq!(s.store.account_of(1).unwrap().1.unwrap().which(), first);
    assert!(
        !s.store
            .accounts()
            .unwrap()
            .iter()
            .any(|a| a.which() == later)
    );
    let why = s.call(&s.crew_key(), &json!("runs_on")).refused(400);
    assert!(why.contains("choose another account"), "{why}");
    assert!(is_in_the_trash(&s, &folder));
    assert!(other.join("signed-in").is_file());
    assert_eq!(logouts(&s).len(), 1);
    let told = s.store.open_asks().unwrap();
    assert!(
        told.iter()
            .any(|ask| ask.question.contains("sign-ins or account folders")),
        "{told:?}"
    );
}

#[test]
fn an_account_that_is_removed_signs_out_first_and_then_goes_to_the_trash() {
    let s = with_trash();
    signs_out(&s, WORKS);
    let (second, folder) = add_used(&s, "Second");
    let (_, other) = add_used(&s, "Third");
    let agent = AccountMove {
        crew: 1,
        account: CLAUDE,
    };
    let to = json!({ "move_crew": { "crew": [1], "account": second } });
    assert_eq!(s.asks(&to).ok().as_array().unwrap().len(), 1);

    let why = s.asks(&remove(second, &[])).refused(400);
    assert!(why.starts_with("agent-a runs on this account too"), "{why}");
    assert!(folder.is_dir() && logouts(&s).is_empty());

    let removed = s.asks(&remove(second, &[agent])).ok();
    assert_eq!(removed, json!({ "left": null, "sign_out_warning": null }));
    assert!(is_in_the_trash(&s, &folder));
    // All of it was still in its place when its program signed out, and that looked for no
    // sign-in outside of it.
    let own = folder.display();
    assert_eq!(logouts(&s), [format!("{own} /var/empty 2")]);
    assert!(nothing_is_left(&s));
    assert_eq!(labels(&s), ["Claude", "Codex", "Antigravity", "Third"]);
    assert_eq!(accounts_of_the_crew(&s), [Some("Claude".into())]);
    // Nobody else's folder was touched.
    assert!(other.join("signed-in").exists());
    // And its number stays its own.
    assert_eq!(add(&s, "Second", "claude", false), 3);
}

/// Codex has other words for it, and what works with a key has nothing to sign out of.
#[test]
fn each_account_signs_out_in_its_own_way() {
    let s = with_trash();
    signs_out(&s, WORKS);
    let note = s.dir.path().join("codex");
    let script = format!(
        r#"case "$*" in
"login status") [ -e '{0}' ] || exit 0; echo 'Not logged in' >&2; exit 1;;
"logout") echo "$CODEX_HOME" > '{0}';;
esac"#,
        note.display()
    );
    program(&s, "codex", &script);
    let codex = WhichAccount {
        program: AiProgram::Codex,
        id: Some(add(&s, "Codex 2", "codex", false)),
    };
    assert_eq!(left_of(&s, codex), None);
    let folder = PathBuf::from(fs::read_to_string(note).unwrap().trim());
    assert!(folder.starts_with(places(s.dir.path()).accounts) && !folder.exists());

    let glm = claude(add(&s, "GLM", "claude", true));
    assert_eq!(left_of(&s, glm), None);
    assert_eq!(logouts(&s), [""; 0]);
    assert_eq!(asked_the_mac(&s), 2);
    let trash = fs::read_dir(s.dir.path().join("Trash")).unwrap();
    assert_eq!(trash.count(), 2);

    let kimi = WhichAccount {
        program: AiProgram::Kimi,
        id: Some(add(&s, "Second", "kimi", false)),
    };
    assert_eq!(left_of(&s, kimi), None);
    assert_eq!(asked_the_mac(&s), 3);
    let glm = WhichAccount {
        program: AiProgram::Codex,
        id: Some(add(&s, "Other GLM", "codex", true)),
    };
    let answer = s.asks(&remove(glm, &[])).ok();
    assert!(answer["sign_out_warning"].is_null());
}

#[test]
fn a_shared_codex_sign_in_is_explained_before_and_after_removal() {
    let s = with_trash();
    program(
        &s,
        "codex",
        r#"if [ "$1" = login ]; then echo 'Not logged in' >&2; exit 1; fi"#,
    );
    let id = add(&s, "Second", "codex", false);
    let account = WhichAccount {
        program: AiProgram::Codex,
        id: Some(id),
    };
    let folder = s.store.accounts().unwrap().pop().unwrap().folder.unwrap();
    let usual = s.dir.path().join("usual");
    fs::write(&usual, "a test sign-in").unwrap();
    std::os::unix::fs::symlink(
        &usual,
        places(s.dir.path()).accounts.join(folder).join("auth.json"),
    )
    .unwrap();
    let before = s.asks(&json!("accounts")).ok();
    let after = s.asks(&remove(account, &[])).ok();
    let all = before["accounts"].as_array().unwrap();
    for one in all.iter().filter(|one| one["id"].is_null()) {
        assert!(one["sign_out_warning"].is_null());
    }
    for answer in [all.last().unwrap(), &after] {
        let warning = answer["sign_out_warning"].as_str().unwrap_or_default();
        assert!(
            warning.contains("OpenAI")
                && warning.contains("auth.json")
                && warning.contains("usual sign-in"),
            "{warning}"
        );
    }
    assert_eq!(fs::read_to_string(usual).unwrap(), "a test sign-in");
}

/// Its folder isn't Nonlinear's, and neither is its sign-in.
#[test]
fn a_usual_sign_in_only_goes_out_of_the_list() {
    let s = with_trash();
    signs_out(&s, WORKS);
    let usual = s.dir.path().join("home/.claude");
    fs::create_dir_all(&usual).unwrap();
    fs::write(usual.join("signed-in"), "").unwrap();
    assert_eq!(left_of(&s, CLAUDE), None);
    assert_eq!(labels(&s), ["Codex", "Antigravity"]);
    assert_eq!(logouts(&s), [""; 0]);
    assert_eq!(asked_the_mac(&s), 0);
    assert!(usual.join("signed-in").exists());
    // Hooks that are in its settings can still be seen, and taken away.
    let hooks = s.asks(&json!("hooks")).ok();
    assert_eq!(hooks[0]["id"], "claude");

    // It comes back under any name, and has no folder of its own.
    let new = json!({ "label": "Mine", "program": "claude", "own_key": false });
    let added = s.asks(&json!({ "add_account": new })).ok();
    assert_eq!(added, Value::Null);
    assert_eq!(labels(&s), ["Mine", "Codex", "Antigravity"]);
    let folders = fs::read_dir(places(s.dir.path()).accounts).unwrap();
    assert_eq!(folders.count(), 0);
}

// ---- Something doesn't work ----

/// The program finds the sign-in by the place of its folder, so that stays for one more try.
#[test]
fn what_cant_be_signed_out_stays_until_the_next_start() {
    for (logout, why) in [
        ("exit 1", "says that it is still signed in"),
        (
            r#"echo > "$own/odd""#,
            "doesn't say whether it is signed out",
        ),
        (
            "echo 'somebody@example.com' >&2; exec sleep 600",
            "didn't answer in time",
        ),
    ] {
        let dir = TempDir::new().unwrap();
        let s = on(dir, CopyKind::Test, true, |places| {
            if logout.contains("sleep") {
                places.patience = Duration::from_secs(1);
            }
        });
        signs_out(&s, logout);
        let (second, folder) = add_used(&s, "Second");
        let request = s.call_as_json(&json!({ "window": remove(second, &[]) }));
        let ask = |s: &Open| {
            let answer = s.page_sends("POST /v1/call", &request).ok();
            answer["left"].as_str().unwrap().to_owned()
        };
        let left = ask(&s);
        assert!(left.contains(why), "{left}");
        assert!(
            left.contains("sign-in may stay in the Mac's Keychain"),
            "{left}"
        );
        // It says where that is, and nothing that the program said.
        let name = folder.file_name().unwrap().to_str().unwrap();
        let place = format!("/{}/{name}. ", ACCOUNTS_FOLDER[2]);
        assert!(left.contains(&place), "{left}");
        for text in [&left, &s.lines.all().join("\n")] {
            assert!(!text.contains(EMAIL), "{text}");
        }
        assert!(folder.join("projects/one.jsonl").exists());
        assert_eq!(asked_the_mac(&s), 0);
        assert_eq!(labels(&s), ["Claude", "Codex", "Antigravity"]);
        // The answer can get lost. The same request once more only says it again.
        let tried = logouts(&s).len();
        assert!(ask(&s).contains("couldn't be signed out"));
        assert_eq!(logouts(&s).len(), tried);

        // The second time the folder goes in any case, whether or not signing out works.
        if logout.contains("sleep") {
            signs_out(&s, WORKS);
        }
        let s = again(s, true);
        until("the folder to go", || nothing_is_left(&s));
        assert!(is_in_the_trash(&s, &folder));
        assert_eq!(logouts(&s).len(), tried + 1);
    }
}

#[test]
fn without_its_program_an_account_is_removed_all_the_same() {
    let s = with_trash();
    let (second, folder) = add_used(&s, "Second");
    let left = left_of(&s, second).unwrap();
    assert!(
        left.contains("Nonlinear didn't find Claude on this Mac."),
        "{left}"
    );
    assert_eq!(labels(&s).len(), 3);
    assert!(folder.exists());
}

#[test]
fn a_folder_that_cant_go_to_the_trash_is_never_deleted() {
    let s = on(TempDir::new().unwrap(), CopyKind::Test, false, |_| ());
    signs_out(&s, WORKS);
    let (second, folder) = add_used(&s, "Second");
    let left = left_of(&s, second).unwrap();
    let begins = "The account is signed out, but its folder";
    assert!(left.starts_with(begins), "{left}");
    assert!(left.contains("This Mac has no Trash."), "{left}");
    assert!(folder.join("projects/one.jsonl").exists());
    let it = s.store.removed_accounts().unwrap().remove(0);
    assert!(it.left.unwrap().tried && !it.signed_in);
    // Each start tries once more, and doesn't sign out again.
    let s = again(s, false);
    until("it to be tried", || asked_the_mac(&s) == 1);
    let s = again(s, true);
    until("the folder to go", || nothing_is_left(&s));
    assert!(is_in_the_trash(&s, &folder));
    assert_eq!((logouts(&s).len(), asked_the_mac(&s)), (1, 1));
    // And from then on nobody asks for it again.
    let s = again(s, true);
    let (third, _) = add_used(&s, "Third");
    assert_eq!(left_of(&s, third), None);
    assert_eq!(asked_the_mac(&s), 1);
}

// The next start can see that the folder has gone, but can't tell where it went.
fn history_after_the_folder_went(s: Open, folder: &Path) {
    assert!(is_in_the_trash(&s, folder));
    let s = again(s, true);
    until("the missing folder to be noticed", || nothing_is_left(&s));
    let it = s.store.removed_accounts().unwrap().remove(0);
    assert!(!it.signed_in && !it.in_the_trash);
    assert_eq!((logouts(&s).len(), asked_the_mac(&s)), (1, 0));
    let event = s.store.history(None, None, 1).unwrap()[0].event;
    let undo = json!({ "owner": { "undo": { "event": event, "anyway": null } } });
    let why = s.window(&undo).refused(400);
    assert!(why.contains("its folder isn't there any more"), "{why}");
    assert!(!why.contains("Keychain") && !why.contains("Trash"), "{why}");
}

#[test]
fn history_after_the_owner_moved_the_signed_out_folder() {
    let s = on(TempDir::new().unwrap(), CopyKind::Test, false, |_| ());
    signs_out(&s, WORKS);
    let (second, folder) = add_used(&s, "Second");
    let left = left_of(&s, second).unwrap();
    assert!(left.contains("put it into the Trash yourself"), "{left}");
    let trash = s.dir.path().join("Trash");
    fs::create_dir(&trash).unwrap();
    fs::rename(&folder, trash.join(folder.file_name().unwrap())).unwrap();
    history_after_the_folder_went(s, &folder);
}

#[test]
fn history_after_the_mac_moved_the_signed_out_folder_late() {
    let dir = TempDir::new().unwrap();
    let places = places(dir.path());
    fs::create_dir_all(&places.search[0]).unwrap();
    let timed_out = Arc::new(AtomicBool::new(false));
    let wait = Arc::clone(&timed_out);
    let desk = Arc::new(StandIn::heard_by(move |asked| {
        if matches!(asked, AskedOfMac::ToTheTrash { .. }) {
            until("the server to give up waiting", || {
                wait.load(Ordering::Relaxed)
            });
        }
    }));
    desk.prepare(Answers {
        trash: Some(dir.path().join("Trash")),
        ..Answers::default()
    });
    let s = Open::at(
        dir,
        "data",
        CopyKind::Test,
        desk.clone(),
        desk,
        |settings| settings.places = Some(places),
    );
    signs_out(&s, WORKS);
    let (second, folder) = add_used(&s, "Second");
    let left = left_of(&s, second).unwrap();
    assert!(left.contains("The Mac didn't answer in time"), "{left}");
    assert!(folder.join("signed-out").exists());
    timed_out.store(true, Ordering::Relaxed);
    until("the late move", || is_in_the_trash(&s, &folder));
    history_after_the_folder_went(s, &folder);
}

/// A link of the owner's leads to another place. Neither of the two is Nonlinear's to move.
#[test]
fn a_link_in_the_place_of_the_folder_stays() {
    for program_name in [AiProgram::Claude, AiProgram::Codex] {
        let s = with_trash();
        signs_out(&s, WORKS);
        program(
            &s,
            "codex",
            r#"
if [ "$1" = logout ]; then mv "$CODEX_HOME/signed-in" "$CODEX_HOME/signed-out"; fi"#,
        );
        let id = add(&s, "Second", program_name.word(), false);
        let account = WhichAccount {
            program: program_name,
            id: Some(id),
        };
        let name = s.store.accounts().unwrap().pop().unwrap().folder.unwrap();
        let folder = places(s.dir.path()).accounts.join(name);
        let elsewhere = s.dir.path().join("elsewhere");
        fs::rename(&folder, &elsewhere).unwrap();
        fs::write(elsewhere.join("signed-in"), "still here").unwrap();
        std::os::unix::fs::symlink(&elsewhere, &folder).unwrap();
        let left = left_of(&s, account).unwrap();
        assert_eq!(
            fs::read_to_string(elsewhere.join("signed-in")).unwrap(),
            "still here"
        );
        assert!(
            left.contains("nobody was signed out, and nothing was moved"),
            "{left}"
        );
        assert_eq!(asked_the_mac(&s), 0);
        assert!(folder.is_symlink());
        assert!(
            !s.store.removed_accounts().unwrap()[0]
                .left
                .as_ref()
                .unwrap()
                .tried
        );
    }
}

/// The program can leave something else behind before the status check or the Trash.
#[test]
fn a_link_left_by_signing_out_is_never_asked_or_moved() {
    let s = with_trash();
    let (second, folder) = add_used(&s, "Second");
    let elsewhere = s.dir.path().join("elsewhere");
    fs::create_dir(&elsewhere).unwrap();
    let script = format!(
        r#"case "$*" in
"auth logout") mv "$CLAUDE_CONFIG_DIR" "$CLAUDE_CONFIG_DIR.away"
               ln -s '{}' "$CLAUDE_CONFIG_DIR";;
"auth status") echo asked > "$CLAUDE_CONFIG_DIR/asked"; exit 1;;
esac"#,
        elsewhere.display()
    );
    program(&s, "claude", &script);
    let left = left_of(&s, second);
    assert!(!elsewhere.join("asked").exists());
    assert!(folder.is_symlink());
    assert_eq!(asked_the_mac(&s), 0);
    assert!(left.unwrap().contains("nothing was moved"));
}

#[test]
fn an_open_terminal_sign_in_keeps_its_folder_until_the_next_try() {
    let s = with_trash();
    signs_out(&s, WORKS);
    let (second, folder) = add_used(&s, "Second");
    let login = fs::File::open(&folder).unwrap();
    login.try_lock().unwrap();
    let left = left_of(&s, second);
    assert!(folder.is_dir() && logouts(&s).is_empty());
    assert!(left.unwrap().contains("Terminal"));
    assert!(
        !s.store.removed_accounts().unwrap()[0]
            .left
            .as_ref()
            .unwrap()
            .tried
    );
    drop(login);
    let s = again(s, true);
    until("the sign-out", || nothing_is_left(&s));
    assert!(is_in_the_trash(&s, &folder));
}

#[test]
fn a_link_in_place_of_all_accounts_cant_take_a_copy_to_the_trash() {
    let s = with_trash();
    signs_out(&s, WORKS);
    let (second, folder) = add_used(&s, "Second");
    let accounts = places(s.dir.path()).accounts;
    fs::rename(&accounts, s.dir.path().join("original")).unwrap();
    let elsewhere = s.dir.path().join("elsewhere");
    let copy = elsewhere.join(folder.file_name().unwrap());
    fs::create_dir_all(&copy).unwrap();
    fs::write(copy.join("signed-in"), "still here").unwrap();
    std::os::unix::fs::symlink(&elsewhere, &accounts).unwrap();
    let left = left_of(&s, second);
    assert!(logouts(&s).is_empty() && copy.join("signed-in").is_file());
    assert_eq!(asked_the_mac(&s), 0);
    assert!(left.unwrap().contains("link"));
    assert!(
        !s.store.removed_accounts().unwrap()[0]
            .left
            .as_ref()
            .unwrap()
            .tried
    );
}

#[test]
fn an_absent_disk_is_tried_again_at_the_next_start() {
    let s = with_trash();
    signs_out(&s, WORKS);
    let (second, folder) = add_used(&s, "Second");
    let accounts = places(s.dir.path()).accounts;
    let away = s.dir.path().join("away");
    fs::rename(&accounts, &away).unwrap();
    let left = left_of(&s, second).unwrap();
    assert!(
        left.contains("disk") && left.contains("tries again"),
        "{left}"
    );
    assert!(
        !s.store.removed_accounts().unwrap()[0]
            .left
            .as_ref()
            .unwrap()
            .tried
    );
    assert!(logouts(&s).is_empty());
    fs::rename(away, accounts).unwrap();
    signs_out(&s, "exit 1");
    let s = again(s, true);
    until("the first failed sign-out", || {
        s.store.removed_accounts().unwrap()[0]
            .left
            .as_ref()
            .is_some_and(|left| left.tried)
    });
    assert!(folder.is_dir());
    assert_eq!(asked_the_mac(&s), 0);
    signs_out(&s, WORKS);
    let s = again(s, true);
    until("the second sign-out", || nothing_is_left(&s));
    assert_eq!(logouts(&s).len(), 2);
    assert!(is_in_the_trash(&s, &folder));
}

#[test]
fn a_usual_sign_in_can_come_back_beside_another_without_touching_either_folder() {
    let s = with_trash();
    let (_, other) = add_used(&s, "Second");
    let usual = s.dir.path().join("home/.claude");
    fs::create_dir_all(&usual).unwrap();
    fs::write(usual.join("signed-in"), "here").unwrap();
    assert_eq!(left_of(&s, CLAUDE), None);
    let answer = accounts(&s);
    assert_eq!(answer.usual.len(), AiProgram::ALL.len());
    assert!(!answer.usual[0].is_listed);
    let new = json!({"program":"claude", "label":"", "own_key":false, "usual":true});
    assert_eq!(s.asks(&json!({"add_account":new})).ok(), Value::Null);
    assert!(accounts(&s).usual[0].is_listed);
    assert_eq!(fs::read_to_string(usual.join("signed-in")).unwrap(), "here");
    assert!(other.join("signed-in").exists());
    assert_eq!(
        fs::read_dir(places(s.dir.path()).accounts).unwrap().count(),
        1
    );
}

// ---- It ends in the middle ----

/// It was cut off right after the list had changed.
#[test]
fn a_start_goes_on_with_what_was_cut_off() {
    let s = with_trash();
    signs_out(&s, WORKS);
    let (second, folder) = add_used(&s, "Second");
    let (third, gone) = add_used(&s, "Third");
    for account in [second, third] {
        s.store.remove_account(&owner_ctx(), account, &[]).unwrap();
    }
    // Or the folder had gone already, and only that couldn't be noted.
    fs::rename(&gone, s.dir.path().join("elsewhere")).unwrap();

    // Not where a backup is looked into: that has the same list, and the folders aren't its own.
    let mut s = on(s.leave(), CopyKind::Backup { of: 1 }, true, |_| ());
    accounts(&s);
    s.stop();
    assert!(folder.join("signed-in").exists());
    assert_eq!((logouts(&s).len(), asked_the_mac(&s)), (0, 0));
    assert!(!nothing_is_left(&s));

    let s = again(s, true);
    until("both to be done", || nothing_is_left(&s));
    assert!(is_in_the_trash(&s, &folder));
    assert_eq!(logouts(&s).len(), 1);
    assert!(!gone.exists());
}

#[test]
fn the_first_look_during_removal_says_which_programs_are_installed() {
    let s = with_trash();
    let (second, _) = add_used(&s, "Second");
    s.store.remove_account(&owner_ctx(), second, &[]).unwrap();
    signs_out(&s, "exec sleep 600");
    let mut s = again(s, true);
    until("sign-out to begin", || !logouts(&s).is_empty());
    let during = accounts(&s);
    s.stop();
    assert_eq!(during.going, Some(second));
    for one in during.accounts {
        assert_eq!(one.installed, one.program == AiProgram::Claude);
        assert_eq!(one.version, None);
        assert!(matches!(
            one.signed_in,
            nonlinear_wire::SignedIn::Unknown(_)
        ));
    }
}

/// A program that hangs doesn't outlive the server, and the next start begins anew.
#[test]
fn a_server_that_stops_meanwhile_leaves_it_to_the_next_start() {
    let dir = TempDir::new().unwrap();
    let mut s = on(dir, CopyKind::Test, true, |places| {
        places.patience = Duration::from_secs(3600);
    });
    let pid = s.dir.path().join("pid");
    let hangs = format!(
        "echo $$ > '{0}.new'; mv '{0}.new' '{0}'; exec sleep 600",
        pid.display()
    );
    signs_out(&s, &hangs);
    let (second, folder) = add_used(&s, "Second");
    let before = accounts(&s);
    let body = s.call_as_json(&json!({ "window": remove(second, &[]) }));
    let (key, here) = (format!("Bearer {}", s.key), s.here());
    let length = body.len().to_string();
    let headers = [
        ("Authorization", key.as_str()),
        ("Origin", &here),
        ("Sec-Fetch-Site", "same-origin"),
        ("Content-Length", &length),
    ];
    let head = s.head("POST /v1/call", &headers);
    let mut asks = s.connect();
    asks.write_all(&[head.as_bytes(), &body].concat()).unwrap();
    until("it runs", || pid.exists());
    let during = accounts(&s);
    assert_eq!(during.going, Some(second));
    assert_eq!(during.asked_at, before.asked_at);
    assert_eq!(during.accounts[0].signed_in, before.accounts[0].signed_in);
    s.stop();
    is_gone(fs::read_to_string(&pid).unwrap().trim().parse().unwrap());
    let it = s.store.removed_accounts().unwrap().remove(0);
    assert!(it.signed_in && !it.left.unwrap().tried);
    assert!(folder.join("signed-in").exists());
    signs_out(&s, WORKS);
    let s = again(s, true);
    until("the folder to go", || nothing_is_left(&s));
    assert!(is_in_the_trash(&s, &folder));
}

// ---- What the page hears, and who may ----

/// Whoever is at work on an account keeps it from being removed, also after they were given
/// another one.
#[test]
fn the_page_hears_who_is_at_work_on_an_account() {
    let s = with_trash();
    signs_out(&s, WORKS);
    let (second, folder) = add_used(&s, "Second");
    let (b, _) = s.store.add_crew(&owner_ctx(), crew("agent-b")).unwrap();
    let to = |crew: &[i64], account| json!({ "move_crew": { "crew": crew, "account": account } });
    s.asks(&to(&[1, b], second)).ok();
    let on = json!({ "sign_on": { "hooked": false, "wrapped": true, "take_over": false } });
    s.call(&s.crew_key(), &on).ok();
    let at_work = |s: &Open| -> Vec<(String, Vec<String>)> {
        let all = accounts(s).accounts.into_iter();
        let named = all.map(|one| {
            let names = one.at_work.into_iter().map(|who| who.name);
            (one.label, names.collect())
        });
        named
            .filter(|(_, names): &(_, Vec<_>)| !names.is_empty())
            .collect()
    };
    let here = [("Second".to_owned(), vec!["agent-a".to_owned()])];
    assert_eq!(at_work(&s), here);
    let events = s.asks(&to(&[1, b], CLAUDE)).ok();
    assert_eq!(events.as_array().unwrap().len(), 2);
    assert_eq!(at_work(&s), here);
    let why = s.asks(&remove(second, &[])).refused(400);
    let still = "agent-a is still at work on it. You can remove it when they have finished.";
    assert_eq!(why, still);
    assert!(folder.exists() && logouts(&s).is_empty());
    // One undo for both of them.
    let undo = json!({ "owner": { "undo": { "event": events[0], "anyway": null } } });
    s.window(&undo).ok();
    assert_eq!(
        accounts_of_the_crew(&s),
        [Some("Second".into()), Some("Second".into())]
    );

    // A new name goes along to whoever starts next.
    let name =
        json!({ "rename_account": { "account": second, "from": "Second", "label": "Long jobs" } });
    s.asks(&name).ok();
    let runs_on = s.call(&s.crew_key(), &json!("runs_on")).ok();
    let known = (&runs_on["label"], &runs_on["known"]);
    assert_eq!(known, (&json!("Long jobs"), &json!(true)));
    assert_eq!(Path::new(runs_on["folder"].as_str().unwrap()), folder);
    s.call(&s.crew_key(), &json!("sign_off")).ok();
    assert_eq!(at_work(&s), [("Long jobs".into(), vec!["agent-a".into()])]);
    let held = accounts(&s).accounts.pop().unwrap();
    assert!(!held.at_work[0].on_shift);
    assert!(held.held.unwrap().contains("program is still open"));
}

/// Not with any other key, and so with no command and no tool either.
#[test]
fn only_the_window_changes_accounts() {
    let s = with_trash();
    signs_out(&s, WORKS);
    let (second, folder) = add_used(&s, "Second");
    for op in [
        json!({ "rename_account": { "account": second, "from": "Second", "label": "x" } }),
        json!({ "move_crew": { "crew": [1], "account": second } }),
        remove(second, &[]),
    ] {
        for key in [s.crew_key(), s.owner_key(), s.reader_key()] {
            let why = s.call(&key, &json!({ "window": op })).refused(403);
            assert!(why.starts_with("Only Nonlinear's own window"), "{why}");
        }
    }
    assert!(folder.exists() && logouts(&s).is_empty());
    assert_eq!(labels(&s).pop().unwrap(), "Second");
    assert_eq!(accounts_of_the_crew(&s), [None]);
}

/// A copy that isn't the one of every day knows no folders, so it takes nothing out whose
/// folder would stay.
#[test]
fn without_places_only_the_list_can_change() {
    let s = open();
    let new = NewAccount {
        label: "Second".into(),
        program: AiProgram::Claude,
        own_key: false,
        usual: false,
    };
    s.store.add_account(&owner_ctx(), &new, "x").unwrap();
    let why = s.asks(&remove(claude(1), &[])).refused(400);
    assert!(why.starts_with("This copy"), "{why}");
    assert_eq!(labels(&s).len(), 4);
    assert_eq!(left_of(&s, CLAUDE), None);
    let command = WhichAccount {
        program: AiProgram::Other,
        id: Some(add(&s, "mytool", "other", false)),
    };
    assert_eq!(left_of(&s, command), None);
}

/// Whatever a damaged database says: nothing but a folder that Nonlinear made is touched.
#[test]
fn a_folder_with_another_name_is_left_alone() {
    let s = with_trash();
    signs_out(&s, WORKS);
    let precious = s.dir.path().join("home/precious");
    fs::create_dir_all(&precious).unwrap();
    let new = NewAccount {
        label: "Second".into(),
        program: AiProgram::Claude,
        own_key: false,
        usual: false,
    };
    let name = "../../../precious";
    s.store.add_account(&owner_ctx(), &new, name).unwrap();
    let left = left_of(&s, claude(1)).unwrap();
    assert!(left.contains("left it unchanged"), "{left}");
    assert!(precious.is_dir() && logouts(&s).is_empty());
    assert_eq!(asked_the_mac(&s), 0);
}

#[test]
fn a_lost_removal_reply_during_a_pause_can_be_asked_for_again() {
    let s = with_trash();
    signs_out(&s, WORKS);
    let (second, folder) = add_used(&s, "Second");
    let body = s.call_as_json(&json!({"window":remove(second, &[])}));
    let send = || s.page_sends("POST /v1/call", &body);
    let first = send().ok();
    assert!(is_in_the_trash(&s, &folder));
    s.store.pause_removals(false);
    let again = send();
    s.store.allow_removals();
    if again.status != 503 {
        assert_eq!(again.ok(), first);
    }
    assert_eq!(send().ok(), first);
    let mut other: Value = serde_json::from_slice(&body).unwrap();
    other["op"]["window"] = remove(CLAUDE, &[]);
    s.page_sends("POST /v1/call", &serde_json::to_vec(&other).unwrap())
        .refused(400);
    assert_eq!(asked_the_mac(&s), 1);
    assert_eq!(logouts(&s).len(), 1);
}

#[test]
fn a_sign_out_that_succeeds_during_a_pause_is_remembered() {
    let s = with_trash();
    signs_out(
        &s,
        &format!(r#"while [ ! -f "$own/go" ]; do sleep 0.02; done; {WORKS}"#),
    );
    let (second, folder) = add_used(&s, "Second");
    let left = std::thread::scope(|scope| {
        let reply = scope.spawn(|| left_of(&s, second));
        until("sign-out to begin", || !logouts(&s).is_empty());
        s.store.pause_removals(false);
        s.store.allow_removals();
        fs::write(folder.join("go"), "").unwrap();
        reply.join().unwrap().unwrap()
    });
    assert!(folder.join("signed-out").is_file());
    assert!(!left.contains("couldn't be signed out"), "{left}");
    assert!(!s.store.removed_accounts().unwrap()[0].signed_in);
    assert_eq!(asked_the_mac(&s), 0);
    let s = again(s, true);
    until("the folder to go", || nothing_is_left(&s));
    assert!(is_in_the_trash(&s, &folder));
    assert_eq!(logouts(&s).len(), 1);
}
