//! Run and Test: who can start something, what is asked again, and what is left of it.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::collections::VecDeque;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use common::{Agent, Server, talking};
use nonlinear_server::{StandIn, Window, WorkAnswer, WorkChoice};
use nonlinear_wire::{CopyKind, Process};
use rustix::process::{Pid, test_kill_process};
use serde_json::{Value, json};
use uuid::Uuid;

use WorkChoice::{ChangeCommand, RunTests, Written};

/// Somebody at the Mac: what they will press, and what they were shown.
#[derive(Default)]
struct Person {
    presses: Mutex<VecDeque<(WorkChoice, String)>>,
    saw: Mutex<Vec<String>>,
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
            Some(WorkAnswer { choice, reason })
        });
        let window = Window::new(Arc::new(desk), CopyKind::Test).unwrap();
        let key = window.key.clone();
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
    assert!(saw[2].starts_with("Run this command for the first time?"));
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
    assert!(saw[1].contains("A command is one line.") && saw[2].contains("can’t be seen"));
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
        assert!(saw[0].starts_with("The project changed what this command does"));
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
        (Written, "source ./.env; sh check.sh"),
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
            .contains("Your command before\nsource ./.env; sh check.sh")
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
    send(shown["shown"].clone()).await.ok();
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
