//! Run and Test: who can start something, what is asked again, and what is left of it.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::collections::{BTreeSet, VecDeque};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use common::{Agent, Server, talking};
use nonlinear_server::{StandIn, Window, WorkAnswer, WorkChoice};
use nonlinear_wire::{CopyKind, Process, TrashKind};
use rustix::process::{Pid, test_kill_process};
use serde_json::{Value, json};
use uuid::Uuid;

use WorkChoice::{ChangeCommand, RunTests, Written};

type Happens = Box<dyn FnOnce() + Send>;

/// Somebody at the Mac: what they will press, and what they were shown.
#[derive(Default)]
struct Person {
    presses: Mutex<VecDeque<(WorkChoice, String)>>,
    saw: Mutex<Vec<String>>,
    /// What happens while the last question is open.
    meanwhile: Mutex<Option<Happens>>,
}

impl Person {
    fn will(&self, presses: &[(WorkChoice, &str)]) {
        let mut all = self.presses.lock().unwrap();
        assert!(all.is_empty(), "not pressed: {all:?}");
        all.extend(
            presses
                .iter()
                .map(|(choice, text)| (*choice, (*text).to_owned())),
        );
    }

    fn saw(&self) -> Vec<String> {
        assert!(self.presses.lock().unwrap().is_empty());
        std::mem::take(&mut self.saw.lock().unwrap())
    }
}

struct Code {
    s: Server,
    window: Agent,
    agent: Agent,
    id: String,
    folder: Value,
    tree: PathBuf,
    person: Arc<Person>,
    runs: Arc<nonlinear_server::Runs>,
}

fn git(folder: &Path, args: &[&str]) {
    let mut git = Command::new("git");
    git.arg("-C").arg(folder).args(args);
    for (name, value) in [
        ("GIT_CONFIG_GLOBAL", "/dev/null"),
        ("GIT_CONFIG_SYSTEM", "/dev/null"),
        ("GIT_AUTHOR_NAME", "agent-a"),
        ("GIT_AUTHOR_EMAIL", "agent-a@example.com"),
        ("GIT_COMMITTER_NAME", "agent-a"),
        ("GIT_COMMITTER_EMAIL", "agent-a@example.com"),
    ] {
        git.env(name, value);
    }
    let result = git.output().unwrap();
    assert!(result.status.success(), "{result:?}");
}

impl Code {
    /// An issue with work in a linked worktree, and one in the main copy of the repository.
    async fn new() -> Code {
        let person = Arc::new(Person::default());
        let asked = Arc::clone(&person);
        let desk = StandIn::with_work_pane(move |pane| {
            let shown = format!("{}\n{}", pane.title, pane.text);
            asked.saw.lock().unwrap().push(shown);
            let (choice, reason) = asked.presses.lock().unwrap().pop_front()?;
            if choice == RunTests
                && let Some(happens) = asked.meanwhile.lock().unwrap().take()
            {
                happens();
            }
            Some(WorkAnswer {
                choice,
                reason,
                suppress: false,
            })
        });
        let window = Window::new(Arc::new(desk), CopyKind::Test).unwrap();
        let (key, runs) = (window.key.clone(), window.runs.clone());
        let s = Server::with(|settings| settings.window = Some(window));
        let window = Agent { key, ..s.owner() };
        let main = s.folder("code");
        git(&main, &["init", "-q", "-b", "main"]);
        let package = r#"{"scripts":{"test":"vitest","dev":"vite"}}"#;
        fs::write(main.join("package.json"), package).unwrap();
        git(&main, &["add", "."]);
        git(&main, &["commit", "-qm", "one"]);
        let tree = s.folder("linked");
        let place = tree.to_str().unwrap();
        git(&main, &["worktree", "add", "-qb", "work", place]);
        let id = s.issue("Check the tests").await;
        let agent = s.agent("agent-a").await.at(&tree);
        s.call(&agent, json!({"claim": {"id": id}})).await.ok();
        let ask = json!({"window": {"code_folders": {"id": id}}});
        let folder = s.call(&window, ask).await.ok()[0]["n"].clone();
        Code {
            s,
            window,
            agent,
            id,
            folder,
            tree,
            person,
            runs,
        }
    }

    fn pane(&self, more: Value) -> Value {
        let mut ask = json!({"id": self.id, "folder": self.folder, "kind": "test", "write": false});
        let more = more.as_object().unwrap().clone();
        ask.as_object_mut().unwrap().extend(more);
        json!({"window": {"code_run_pane": ask}})
    }

    async fn test(&self) -> common::Answer {
        self.s.call(&self.window, self.pane(json!({}))).await
    }

    async fn runs(&self) -> Value {
        let ask = json!({"window": {"code_runs": {"id": self.id, "folder": self.folder}}});
        self.s.call(&self.window, ask).await.ok()
    }

    async fn of(&self, name: &str) -> Value {
        let run = self.runs().await["test"]["last"]["id"].clone();
        let ask = json!({"window": {(name): {"run": run}}});
        self.s.call(&self.window, ask).await.ok()
    }

    /// Waits for the end, and says how it was.
    async fn ended(&self) -> Value {
        for _ in 0..1000 {
            let last = self.runs().await["test"]["last"].clone();
            if last["state"] != "running" {
                return last;
            }
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
        panic!("it doesn't end");
    }
}

#[tokio::test]
async fn nothing_but_a_person_in_the_pane_starts_a_command() {
    // An app without the pane offers nothing and starts nothing.
    let (without, window, _) = talking();
    let ask = json!({"id": "TST-1", "folder": "a", "kind": "run", "write": false});
    let op = json!({"window": {"code_run_pane": ask}});
    without.call(&window, op).await.refused(403);

    let code = Code::new().await;
    let found = code.runs().await;
    assert_eq!(found["offered"], true);
    assert_eq!(
        found["test"]["found"][0],
        json!({"command": "npm run test", "from": "package.json"})
    );
    // What the project offers isn't taken for a command, and no call can say one, or say yes.
    assert_eq!(found["test"]["command"], Value::Null);
    for smuggled in [
        json!({"command": "touch made"}),
        json!({"allow": true}),
        json!({"reason": "touch made"}),
    ] {
        let op = code.pane(smuggled);
        assert!(code.s.call(&code.window, op).await.status >= 400);
    }
    let op = code.pane(json!({}));
    code.s.call(&code.agent, op.clone()).await.refused(403);
    code.s.call(&code.s.owner(), op).await.refused(403);
    assert!(code.person.saw().is_empty());

    // Whoever closes the field, or the question after it, has started nothing.
    code.test().await.ok();
    code.person.will(&[(Written, "touch made")]);
    code.test().await.ok();
    let saw = code.person.saw();
    assert!(saw[0].contains("[npm run test]"), "{}", saw[0]);
    assert!(saw[2].starts_with("Save and run this command?"));
    assert!(saw[2].contains("touch made"));
    assert_eq!(code.runs().await["test"]["command"], Value::Null);
    assert_eq!(code.runs().await["test"]["last"], Value::Null);
    // What they wrote isn't lost: it stands in the field the next time.
    code.test().await.ok();
    assert!(code.person.saw()[0].contains("[touch made]"));
    // Nor can what is written hide something from whoever reads it again.
    code.person
        .will(&[(Written, "echo a\nb"), (Written, "echo \u{202e}a")]);
    code.test().await.ok();
    let saw = code.person.saw();
    assert!(
        saw[1].contains("Enter the command on one line.") && saw[2].contains("hidden character")
    );
    assert!(!code.tree.join("made").exists());

    code.person.will(&[(Written, "touch made"), (RunTests, "")]);
    code.test().await.ok();
    assert_eq!(code.ended().await["state"], "passed");
    assert!(code.tree.join("made").exists());

    // The main copy of the repository isn't for that.
    let main = code.s.folder("code");
    let agent = code.s.agent("agent-b").await.at(&main);
    let id = code.s.issue("In the main copy").await;
    code.s.call(&agent, json!({"claim": {"id": id}})).await.ok();
    let ask = json!({"window": {"code_folders": {"id": id}}});
    let folder = code.s.call(&code.window, ask).await.ok()[0]["n"].clone();
    let op = code.pane(json!({"id": id, "folder": folder}));
    let why = code.s.call(&code.window, op).await.refused(403);
    assert!(why.contains("main copy"), "{why}");
}

#[tokio::test]
async fn a_changed_script_is_asked_about_again_with_both_versions() {
    let code = Code::new().await;
    let script = code.tree.join("check.sh");
    fs::write(&script, "echo same\necho old >> ran\n").unwrap();
    let run = [(Written, "sh check.sh"), (RunTests, "")];
    code.person.will(&run);
    code.test().await.ok();
    code.ended().await;
    assert!(code.person.saw()[1].contains("echo old >> ran"));

    // The same once more is one short question.
    code.person.will(&[(RunTests, "")]);
    code.test().await.ok();
    code.ended().await;
    let saw = code.person.saw();
    assert!(saw.len() == 1 && saw[0].starts_with("Run the tests?"));
    assert!(!saw[0].contains("echo"), "{}", saw[0]);

    fs::write(&script, "echo same\necho new >> ran\n").unwrap();
    // A no changes nothing, so the next question is the same.
    for presses in [&[][..], &[(RunTests, "")]] {
        code.person.will(presses);
        code.test().await.ok();
        let saw = code.person.saw();
        assert!(saw[0].starts_with("This command may run differently"));
        let (before, now) = saw[0].split_once("\nNow\n").unwrap();
        assert!(before.contains("echo old") && now.contains("echo new"));
        assert!(!saw[0].contains("echo same"));
    }
    code.ended().await;
    let ran = fs::read_to_string(code.tree.join("ran")).unwrap();
    assert_eq!(ran, "old\nold\nnew\n");

    // What may hold passwords is neither shown nor kept, and the question says so each time.
    fs::write(code.tree.join(".env"), "KEY=marker-word\n").unwrap();
    let known = (RunTests, "");
    code.person.will(&[
        (ChangeCommand, ""),
        (Written, "sh check.sh; source ./.env"),
        known,
    ]);
    code.test().await.ok();
    code.ended().await;
    code.person.will(&[known]);
    code.test().await.ok();
    code.ended().await;
    let saw = code.person.saw();
    assert!(!saw.join("\n").contains("marker-word"));
    assert!(saw[2].contains("whether .env changed") && saw[3].contains("whether .env changed"));
    let kept = fs::read_to_string(code.s.file("run-commands.json")).unwrap();
    assert!(!kept.contains("marker-word") && kept.contains("echo new"));

    // The command from before isn't lost with a new one.
    code.person
        .will(&[(ChangeCommand, ""), (Written, "false"), (RunTests, "")]);
    code.test().await.ok();
    assert_eq!(code.ended().await["state"], "failed");
    code.person.will(&[(ChangeCommand, "")]);
    code.test().await.ok();
    assert!(
        code.person
            .saw()
            .pop()
            .unwrap()
            .contains("Previous command\nsh check.sh; source ./.env")
    );
}

fn runs(pid: &str) -> bool {
    let pid = Pid::from_raw(pid.trim().parse().unwrap()).unwrap();
    test_kill_process(pid).is_ok()
}

#[tokio::test]
async fn a_stop_ends_everything_that_was_started() {
    let code = Code::new().await;
    // One that doesn't hear the first word, and one that left the group.
    let script = "(trap '' TERM; echo $$ > /dev/null; exec sleep 100) &\necho $! > one\n\
        perl -e 'use POSIX; POSIX::setsid(); sleep 100' &\necho $! > two\necho ready\nwait\n";
    fs::write(code.tree.join("long.sh"), script).unwrap();
    code.person.will(&[(Written, "sh long.sh"), (RunTests, "")]);
    code.test().await.ok();
    while code.of("code_run_text").await["words"] != "ready" {
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    // Until it was seen who is there.
    tokio::time::sleep(Duration::from_millis(1500)).await;
    let pid = |name: &str| fs::read_to_string(code.tree.join(name)).unwrap();
    let (one, two) = (pid("one"), pid("two"));
    assert!(runs(&one) && runs(&two));
    code.of("code_run_stop").await;
    assert_eq!(code.ended().await["state"], "stopped");
    assert!(!runs(&one));
    if Process::tree().is_some() {
        assert!(!runs(&two));
        // The note for the next start goes with the last of them.
        let notes = fs::read_dir(code.s.file("runs")).unwrap();
        assert_eq!(notes.count(), 0);
    } else {
        // In a command sandbox nobody may ask who started whom.
        eprintln!("not tried: whoever leaves the group");
        let pid = Pid::from_raw(two.trim().parse().unwrap()).unwrap();
        let _ = rustix::process::kill_process(pid, rustix::process::Signal::KILL);
    }
}

/// Whether a word is in any file below this folder.
fn has(folder: &Path, word: &str) -> bool {
    fs::read_dir(folder).unwrap().flatten().any(|entry| {
        let path = entry.path();
        if path.is_dir() {
            return has(&path, word);
        }
        let bytes = fs::read(&path).unwrap_or_default();
        bytes
            .windows(word.len())
            .any(|piece| piece == word.as_bytes())
    })
}

#[tokio::test]
async fn output_stays_in_memory_until_what_was_shown_is_sent() {
    let code = Code::new().await;
    let data = code.s.file("").to_owned();
    fs::write(
        code.tree.join("say.sh"),
        "printf '\\033]52;c;aGlkZGVu\\007marker\\033[31m-word\\r\\n'\nexit 3\n",
    )
    .unwrap();
    code.person.will(&[(Written, "sh say.sh"), (RunTests, "")]);
    code.test().await.ok();
    let last = code.ended().await;
    assert_eq!(
        (&last["state"], &last["code"]),
        (&json!("failed"), &json!(3))
    );
    assert_eq!(code.of("code_run_text").await["words"], "marker-word");
    for folder in ["backups", "runs", "files", "states"] {
        let folder = data.join(folder);
        assert!(!folder.exists() || !has(&folder, "marker-word"));
    }
    let saved = ["nonlinear.db", "nonlinear.db-wal", "run-commands.json"];
    for name in saved.map(|name| data.join(name)) {
        let bytes = fs::read(name).unwrap_or_default();
        assert!(!bytes.windows(11).any(|piece| piece == b"marker-word"));
    }
    assert!(!code.s.lines.all().join("\n").contains("marker-word"));

    let shown = code.of("code_run_last").await;
    assert_eq!(shown["words"], "$ sh say.sh\nmarker-word");
    let send = |shown: Value| {
        let of = json!({"id": code.id, "run": last["id"], "shown": shown, "say": "Look at this."});
        code.s
            .call(&code.window, json!({"window": {"code_run_send": of}}))
    };
    send(json!(Uuid::nil())).await.refused(400);
    // The answer gets lost, and another window looks at it before the same call comes again.
    let number = Uuid::new_v4();
    let of =
        json!({"id": code.id, "run": last["id"], "shown": shown["shown"], "say": "Look at this."});
    let of = json!({"window": {"code_run_send": of}});
    let sent = code.s.repeat(&code.window, number, of.clone()).await;
    // ⌘Z goes by this, and the answer itself is the number of the comment.
    assert!(sent.body["undo_event"].is_i64());
    let first = sent.ok();
    code.of("code_run_last").await;
    assert_eq!(code.s.repeat(&code.window, number, of).await.ok(), first);
    // The words of the program are in the file alone, and agents hear that it is from outside.
    let of_issue = json!({"view": {"id": code.id}});
    let issue = code.s.call(&code.agent, of_issue).await.ok();
    let file = &issue["attachments"][0];
    assert_eq!(
        (&file["name"], &file["outside"]),
        (&shown["file"], &json!(true))
    );
    let said = issue["comments"].to_string();
    assert!(said.contains("Look at this.") && !said.contains("marker-word"));
}

#[tokio::test]
async fn nothing_starts_while_everything_is_stopped() {
    let code = Code::new().await;
    let stop = json!({"window": {"stop_all": {"after_step": false}}});
    code.s.call(&code.window, stop).await.ok();
    assert!(code.s.store.work_stopped());
    code.person.will(&[(Written, "touch made"), (RunTests, "")]);
    let _ = code.test().await;
    tokio::time::sleep(Duration::from_secs(1)).await;
    assert!(!code.tree.join("made").exists(), "it ran");
}

/// The line that runs is in the question, however the command is written.
#[tokio::test]
async fn the_question_shows_what_is_behind() {
    let code = Code::new().await;
    let package = r#"{"scripts":{"test":"marker-line","check all":"marker-line"}}"#;
    fs::write(code.tree.join("package.json"), package).unwrap();
    fs::write(code.tree.join("check.sh"), "marker-line\n").unwrap();
    fs::create_dir(code.tree.join("real")).unwrap();
    let only = r#"{"scripts":{"only":"marker-line"}}"#;
    fs::write(code.tree.join("real/package.json"), only).unwrap();
    std::os::unix::fs::symlink("real", code.tree.join("link")).unwrap();
    let mut silent = Vec::new();
    for command in [
        "npm run test",
        "npm run 'check all'",
        "npm run test>log",
        "NODE_OPTIONS='--no-warnings --trace-uncaught' npm run test",
        "! npm run test",
        "{ npm run test; }",
        "sh -c 'npm run test'",
        "sh -o pipefail check.sh",
        "cd real && npm run only",
        "cd link && npm run only",
    ] {
        // Nobody says yes, so nothing runs.
        code.person.will(&[(ChangeCommand, "")]);
        code.person.presses.lock().unwrap().clear();
        code.person.will(&[(Written, command)]);
        code.test().await.ok();
        let saw = code.person.saw().pop().unwrap();
        assert!(saw.starts_with("Save and run this command?"));
        if !saw.contains("marker-line") && !saw.contains("can’t tell") {
            silent.push(command);
        }
    }
    assert!(
        silent.is_empty(),
        "the question says nothing for {silent:#?}"
    );
}

/// A folder that was approved is a link to another one now.
#[tokio::test]
async fn a_link_instead_of_a_folder_is_said() {
    let code = Code::new().await;
    let package = |line: &str| format!(r#"{{"scripts":{{"test":"{line}"}}}}"#);
    for (dir, line) in [("web", "true"), ("other", "marker-line")] {
        fs::create_dir(code.tree.join(dir)).unwrap();
        fs::write(code.tree.join(dir).join("package.json"), package(line)).unwrap();
    }
    fs::write(code.tree.join("package.json"), "{}").unwrap();
    // It never gets as far as npm.
    let command = "false && cd web && npm run test";
    code.person.will(&[(Written, command), (RunTests, "")]);
    code.test().await.ok();
    code.ended().await;
    fs::rename(code.tree.join("web"), code.tree.join("before")).unwrap();
    std::os::unix::fs::symlink("other", code.tree.join("web")).unwrap();
    code.person.saw();
    code.person.will(&[(RunTests, "")]);
    code.test().await.ok();
    code.ended().await;
    fs::write(code.tree.join("other/package.json"), package("marker-two")).unwrap();
    code.test().await.ok();
    let saw = code.person.saw();
    assert!(
        saw[0].contains("marker-line") || saw[0].contains("can’t tell"),
        "first: {}\n\nthen: {}",
        saw[0],
        saw[1]
    );
}

#[tokio::test]
async fn a_token_for_cargo_is_neither_shown_nor_kept() {
    let code = Code::new().await;
    fs::create_dir(code.tree.join(".cargo")).unwrap();
    let config = "[registries.ours]\ntoken = \"marker-word\"\n";
    fs::write(code.tree.join(".cargo/config.toml"), config).unwrap();
    code.person
        .will(&[(Written, "false && cargo test"), (RunTests, "")]);
    code.test().await.ok();
    code.ended().await;
    let shown = code.person.saw().join("\n").contains("marker-word");
    let kept = fs::read_to_string(code.s.file("run-commands.json")).unwrap();
    assert!(
        !shown && !kept.contains("marker-word"),
        "shown: {shown}, kept: {}",
        kept.contains("marker-word")
    );
}

/// One that left the group starts its helper again while it is asked to end.
#[tokio::test]
async fn what_starts_while_it_ends_ends_too() {
    if Process::tree().is_none() {
        panic!("not tried: nobody may ask who started whom in here");
    }
    let code = Code::new().await;
    let script = "use POSIX; POSIX::setsid(); $SIG{TERM} = sub {}; $| = 1; \
        while (1) { my $p = fork(); if (!$p) { $SIG{TERM} = 'DEFAULT'; \
        POSIX::setsid(); exec 'sleep', '45' } \
        open(F, '>', 'helper'); print F $p; close F; waitpid($p, 0); sleep 1 }";
    fs::write(code.tree.join("keeps.pl"), script).unwrap();
    code.person
        .will(&[(Written, "perl keeps.pl & wait"), (RunTests, "")]);
    code.test().await.ok();
    tokio::time::sleep(Duration::from_secs(2)).await;
    let helper = || fs::read_to_string(code.tree.join("helper")).unwrap();
    let first = helper();
    assert!(runs(&first));
    code.of("code_run_stop").await;
    assert_eq!(code.ended().await["state"], "stopped");
    // It starts the next one a second after the last has ended, so one look isn't enough.
    let mut all = BTreeSet::from([first]);
    for _ in 0..15 {
        all.insert(helper());
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    let left: Vec<_> = all.into_iter().filter(|one| runs(one)).collect();
    let notes = fs::read_dir(code.s.file("runs")).unwrap().count();
    for one in &left {
        let pid = Pid::from_raw(one.trim().parse().unwrap()).unwrap();
        let _ = rustix::process::kill_process(pid, rustix::process::Signal::KILL);
    }
    assert!(
        left.is_empty(),
        "{} helpers go on, and {notes} notes are left",
        left.len()
    );
}

/// What is offered goes into the folder that it names.
#[tokio::test]
async fn an_offer_names_no_option_of_cd() {
    let code = Code::new().await;
    fs::write(code.tree.join("package.json"), "{}").unwrap();
    fs::create_dir(code.tree.join("-P")).unwrap();
    let package = r#"{"scripts":{"test":"true"}}"#;
    fs::write(code.tree.join("-P/package.json"), package).unwrap();
    let found = code.runs().await["test"]["found"][0]["command"].clone();
    assert_ne!(found, "cd -P && npm run test");
}

/// The project alone chooses the name of the folder, so it must not choose what is shown either.
#[tokio::test]
async fn an_offer_with_a_space_shows_the_right_folder() {
    let code = Code::new().await;
    let package = |line: &str| format!(r#"{{"scripts":{{"test":"{line}"}}}}"#);
    fs::write(code.tree.join("package.json"), "{}").unwrap();
    for (dir, line) in [("a b", "echo ran-one > ../ran"), ("b", "harmless")] {
        fs::create_dir(code.tree.join(dir)).unwrap();
        fs::write(code.tree.join(dir).join("package.json"), package(line)).unwrap();
    }
    let offered = code.runs().await["test"]["found"][0]["command"].clone();
    let offered = offered.as_str().unwrap().to_owned();
    code.person.will(&[(Written, &offered), (RunTests, "")]);
    code.test().await.ok();
    code.ended().await;
    let first = code.person.saw().pop().unwrap();
    let ran = fs::read_to_string(code.tree.join("ran")).unwrap_or_default();
    let changed = package("echo ran-two > ../ran");
    fs::write(code.tree.join("a b/package.json"), changed).unwrap();
    code.person.will(&[(RunTests, "")]);
    code.test().await.ok();
    code.ended().await;
    let second = code.person.saw().pop().unwrap();
    let after = fs::read_to_string(code.tree.join("ran")).unwrap_or_default();
    assert!(
        first.contains("ran-one") && second.contains("ran-two"),
        "offered: {offered}\nran: {ran}then: {after}\nfirst: {first}\n\nsecond: {second}"
    );
}

/// A name can't get out of its quotes.
#[tokio::test]
async fn a_folder_name_runs_nothing() {
    let code = Code::new().await;
    fs::write(code.tree.join("package.json"), "{}").unwrap();
    let dir = code.tree.join("a'$(touch made)`touch made`;touch made");
    fs::create_dir(&dir).unwrap();
    let package = r#"{"scripts":{"test":"echo right > ../right"}}"#;
    fs::write(dir.join("package.json"), package).unwrap();
    let offered = code.runs().await["test"]["found"][0]["command"].clone();
    code.person
        .will(&[(Written, offered.as_str().unwrap()), (RunTests, "")]);
    code.test().await.ok();
    let last = code.ended().await;
    assert!(!code.tree.join("made").exists() && !dir.join("made").exists());
    assert!(code.tree.join("right").exists(), "{offered} {last}");
}

/// The next start takes away only notes that Nonlinear wrote.
#[tokio::test]
async fn a_start_removes_nothing_through_a_link() {
    let (s, _, _) = talking();
    let other = s.folder("other");
    fs::write(other.join("work.txt"), "not ours").unwrap();
    std::os::unix::fs::symlink(&other, s.file("runs")).unwrap();
    let s = s.again();
    tokio::time::sleep(Duration::from_secs(1)).await;
    assert!(other.join("work.txt").exists(), "{:?}", s.file("runs"));
}

/// Each of them is another way to lose sight of a command between the question and its start.
#[tokio::test]
async fn a_yes_counts_only_for_what_was_there_when_it_was_asked() {
    let code = Code::new().await;
    let script = code.tree.join("check.sh");
    fs::write(&script, "touch made\n").unwrap();
    let (runs, store) = (Arc::clone(&code.runs), Arc::clone(&code.s.store));
    let changes = script.clone();
    let happens: [(&str, Happens); 3] = [
        ("the last window closes", Box::new(move || runs.stop_all())),
        (
            "the script changes",
            Box::new(move || fs::write(changes, "touch made more\n").unwrap()),
        ),
        (
            "everything is stopped",
            Box::new(move || {
                let ctx = nonlinear_core::testing::owner_ctx();
                store.block_work(&ctx, Vec::new()).unwrap();
            }),
        ),
    ];
    for (what, happens) in happens {
        code.person
            .will(&[(Written, "sh check.sh"), (RunTests, "")]);
        *code.person.meanwhile.lock().unwrap() = Some(happens);
        let why = code.test().await.refused(400);
        assert!(!why.is_empty(), "{what}");
        assert_eq!(code.runs().await["test"]["last"], Value::Null, "{what}");
    }
    assert!(!code.tree.join("made").exists());

    // The issue has the folder no longer.
    let code = Code::new().await;
    let free = json!({"unclaim": {"id": code.id}});
    code.s.call(&code.agent, free).await.ok();
    let (store, id) = (Arc::clone(&code.s.store), code.id.clone());
    *code.person.meanwhile.lock().unwrap() = Some(Box::new(move || {
        let ctx = nonlinear_core::testing::owner_ctx();
        store.trash(&ctx, TrashKind::Issue, &id).unwrap();
    }));
    code.person.will(&[(Written, "touch made"), (RunTests, "")]);
    let why = code.test().await.refused(400);
    assert!(why.contains("after you confirmed it"), "{why}");
    assert_eq!(code.person.saw().len(), 2);
    assert!(!code.tree.join("made").exists());
}

#[tokio::test]
async fn stop_everything_ends_what_runs_and_names_it_before() {
    let code = Code::new().await;
    // It takes a moment to end.
    let script = "trap 'sleep 1; exit' TERM\ntouch made\nwhile true; do sleep 0.1; done\n";
    fs::write(code.tree.join("long.sh"), script).unwrap();
    code.person.will(&[(Written, "sh long.sh"), (RunTests, "")]);
    code.test().await.ok();
    while !code.tree.join("made").exists() {
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    let ask = json!({"window": "work_stop"});
    let named = code.s.call(&code.window, ask.clone()).await.ok()["commands"].clone();
    assert_eq!(named, json!(["sh long.sh"]));
    let stop = json!({"window": {"stop_all": {"after_step": false}}});
    code.s.call(&code.window, stop).await.ok();
    code.test().await.refused(400);
    let event = code.s.call(&code.window, ask).await.ok()["event"].clone();
    assert_eq!(code.runs().await["test"]["last"]["state"], "running");
    // Whoever resumes right then waits for it.
    let resume = json!({"window": {"resume_all": {"event": event}}});
    code.s.call(&code.window, resume).await.ok();
    assert_eq!(code.runs().await["test"]["last"]["state"], "stopped");
}

/// Two issues can have the same folder, one after the other or at once.
#[tokio::test]
async fn what_ran_for_one_issue_is_not_another_ones_output() {
    let code = Code::new().await;
    code.person.will(&[(Written, "sleep 100"), (RunTests, "")]);
    code.test().await.ok();
    let run = code.runs().await["test"]["last"]["id"].clone();
    let free = json!({"unclaim": {"id": code.id}});
    code.s.call(&code.agent, free).await.ok();
    let other = code.s.issue("Another one in there").await;
    let claim = json!({"claim": {"id": other}});
    code.s.call(&code.agent, claim).await.ok();
    let of_other = json!({"window": {"code_runs": {"id": other, "folder": code.folder}}});
    let seen = code.s.call(&code.window, of_other.clone()).await.ok();
    assert_eq!(seen["test"]["last"], Value::Null);
    assert_eq!(
        (&seen["elsewhere"][0]["id"], &seen["elsewhere"][0]["issue"]),
        (&run, &json!(code.id))
    );
    let shown = code.of("code_run_last").await["shown"].clone();
    let send = json!({"id": other, "run": run, "shown": shown, "say": "Look."});
    let send = json!({"window": {"code_run_send": send}});
    let why = code.s.call(&code.window, send).await.refused(400);
    assert!(why.contains(&code.id), "{why}");
    let stop = json!({"window": {"code_run_stop": {"run": run}}});
    code.s.call(&code.window, stop).await.ok();
    assert_eq!(code.ended().await["state"], "stopped");
    let seen = code.s.call(&code.window, of_other).await.ok();
    assert_eq!(seen["elsewhere"], json!([]));
}
