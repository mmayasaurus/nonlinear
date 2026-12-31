//! `non run`: a program that is started on an agent's shift, and what is left of it.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::fs;
use std::io::{Read, Write};
use std::os::unix::fs::PermissionsExt;
use std::os::unix::process::{CommandExt, ExitStatusExt};
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

use common::events::{claude, codex};
use common::fake::{Answer, Fake, Seen};
use common::{Agent, Said, Server, Team, again, in_time, non, program, run, to_start, until_read};
use nix::sys::signal::{Signal, kill, killpg};
use nix::unistd::{Pid, getsid};
use nonlinear_core::testing::owner_ctx;
use nonlinear_wire::{ACCOUNTS_FOLDER, AiProgram, NewAccount, Process};
use serde_json::{Value, json};
use tempfile::TempDir;
use uuid::Uuid;

/// A program that doesn't outlive its test, whatever becomes of that.
struct Running(Child);

impl Drop for Running {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

/// How long something may take that is waited for. Only a broken test waits so long.
const LONG: Duration = Duration::from_secs(60);

fn until(what: &str, mut is_so: impl FnMut() -> bool) {
    let since = Instant::now();
    while !is_so() {
        assert!(since.elapsed() < LONG, "still not: {what}");
        thread::sleep(Duration::from_millis(5));
    }
}

/// An agent whose programs find the usual ones. What is tried here isn't how long
/// something takes, and many tests ask the same server at once.
fn agent<'a>(team: &'a Team, name: &str) -> Agent<'a> {
    let agent = team
        .agent(name)
        .with("PATH", "/usr/bin:/bin:/usr/sbin:/sbin");
    let agent = agent.with("NON_TEST_LONGEST", "60");
    agent.with("NON_TEST_BEFORE", "60")
}

/// The command for `non run -- /bin/sh -c SCRIPT`.
fn script(agent: &Agent, options: &[&str], script: &str) -> Command {
    let words = [&["run"], options, &["--", "/bin/sh", "-c", script]].concat();
    on_its_own(&agent.command(&words))
}

/// How long something may run that a test has started. If the test is stopped hard,
/// nobody else ends it.
const LONGEST: u32 = 600;

/// The same command as if somebody had typed it, whatever these tests were started with.
/// A shell that has no terminal lets what it starts behind an `&` ignore Ctrl-C, and that
/// is handed down to everything. It stays one process, which ends after a while.
fn on_its_own(real: &Command) -> Command {
    let start = "alarm shift; $SIG{$_} = 'DEFAULT' for qw(ALRM HUP INT QUIT TERM); \
                 exec { $ARGV[0] } @ARGV or die $!";
    let mut command = Command::new("/usr/bin/perl");
    command.args(["-e", start, &LONGEST.to_string()]);
    command.arg(real.get_program()).args(real.get_args());
    like(&mut command, real);
    command
}

/// Gives a command the folder and the variables of another one, and what `non` has in
/// every test: nothing to read, and somebody who reads what it says.
fn like(command: &mut Command, real: &Command) {
    command.env_clear();
    command.stdin(Stdio::null());
    command.stdout(Stdio::piped()).stderr(Stdio::piped());
    for (name, value) in real.get_envs() {
        if let Some(value) = value {
            command.env(name, value);
        }
    }
    command.current_dir(real.get_current_dir().unwrap());
}

fn says(agent: &Agent, options: &[&str], text: &str) -> Said {
    let said = run(script(agent, options, text), None);
    Said {
        code: said.code,
        out: agent.team.plain(&said.out),
        err: agent.team.plain(&said.err),
    }
}

/// A list of values about an agent's sessions, the oldest first.
fn sessions(agent: &Agent, columns: &str) -> Vec<Value> {
    let name = agent.team.real(agent.name.as_deref().unwrap());
    let sql = format!(
        "SELECT json_array({columns}) FROM sessions JOIN crew ON crew.id = sessions.crew_id
         WHERE crew.name = ?1 ORDER BY sessions.rowid"
    );
    let store = &agent.team.server.store;
    store
        .read(|c| {
            let mut statement = c.prepare(&sql)?;
            let rows = statement.query_map([&name], |r| r.get::<_, String>(0))?;
            Ok(rows
                .map(|row| serde_json::from_str(&row.unwrap()).unwrap())
                .collect())
        })
        .unwrap()
}

/// Waits until the companion of each run has said that it is over.
fn all_over(agent: &Agent) {
    until("the end is known", || {
        let open = "external_id IS NOT NULL AND ended_at IS NULL";
        sessions(agent, open).iter().all(|open| open[0] == 0)
    });
}

fn who_has(agent: &Agent, id: &str) -> Value {
    agent.ok(&["view", id])["claim"].clone()
}

/// Waits for a file that a script writes as its last word on something.
fn written(path: &Path) -> String {
    until("the file is there", || {
        fs::read_to_string(path).is_ok_and(|text| text.ends_with('\n'))
    });
    fs::read_to_string(path).unwrap()
}

#[test]
fn the_exit_code_is_the_programs_own() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    for code in [0, 1, 2, 7, 126, 127, 255] {
        let said = says(&a, &[], &format!("echo out; echo err >&2; exit {code}"));
        let whole = Said {
            code: Some(code),
            out: "out\n".into(),
            err: "err\n".into(),
        };
        assert_eq!(said, whole);
    }
    // One that a signal ended ends that way here too, and not with a number that only
    // stands for it.
    for signal in [
        Signal::SIGINT,
        Signal::SIGTERM,
        Signal::SIGKILL,
        Signal::SIGSEGV,
    ] {
        let mut command = script(&a, &[], &format!("ulimit -c 0; kill -{} $$", signal as i32));
        let status = command.status().unwrap();
        assert_eq!(
            (status.code(), status.signal()),
            (None, Some(signal as i32))
        );
    }
    all_over(&a);
}

/// What a program does at Ctrl-C is up to it and to whoever started all of this. A shell
/// lets what it starts behind an `&` go on, and with `non run` in between it does too.
#[test]
fn a_signal_that_was_to_be_ignored_still_is() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let text = "for name in INT QUIT HUP; do kill -$name $$; done; echo still here";
    let real = a.command(&["run", "--", "/bin/sh", "-c", text]);
    let said = run(in_a_shell("trap '' INT QUIT HUP", &real), None);
    let whole = Said {
        code: Some(0),
        out: "still here\n".into(),
        err: String::new(),
    };
    assert_eq!(said, whole);
    all_over(&a);
    // And it is, whatever these tests were started with.
    let said = run(
        in_a_shell("trap '' INT QUIT HUP", &script(&a, &[], text)),
        None,
    );
    assert_eq!((said.code, said.out.as_str()), (None, ""));
    all_over(&a);
}

#[test]
fn keys_that_cost_money_stay_behind_unless_one_is_kept() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    // All of them, written out: one that got lost on the way would cost money.
    let taken = [
        "ANTHROPIC_API_KEY",
        "ANTHROPIC_AUTH_TOKEN",
        "ANTHROPIC_AWS_API_KEY",
        "ANTHROPIC_BASE_URL",
        "ANTHROPIC_CONFIG_DIR",
        "ANTHROPIC_CUSTOM_HEADERS",
        "ANTHROPIC_FEDERATION_RULE_ID",
        "ANTHROPIC_FOUNDRY_API_KEY",
        "ANTHROPIC_FOUNDRY_AUTH_TOKEN",
        "ANTHROPIC_ORGANIZATION_ID",
        "ANTHROPIC_PROFILE",
        "AWS_BEARER_TOKEN_BEDROCK",
        "CLAUDE_CODE_USE_ANTHROPIC_AWS",
        "CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD",
        "CLAUDE_CODE_USE_BEDROCK",
        "CLAUDE_CODE_USE_FOUNDRY",
        "CLAUDE_CODE_USE_MANTLE",
        "CLAUDE_CODE_USE_VERTEX",
        "CODEX_API_KEY",
        "OPENAI_API_KEY",
        "OPENAI_FEDERATION_RULE_ID",
        "AGY_ADC_AUTH",
        "CODE_ASSIST_ENDPOINT",
        "GEMINI_API_KEY",
        "GOOGLE_API_KEY",
        "GOOGLE_GEMINI_BASE_URL",
        "KIMI_MODEL_SAMPLE",
        "GOOGLE_GENAI_USE_ENTERPRISE",
        "GOOGLE_GENAI_USE_VERTEXAI",
    ];
    let kept = [
        "CLAUDE_CODE_OAUTH_TOKEN",
        "CODEX_ACCESS_TOKEN",
        // Which of several sign-ins of the plan it is.
        "CLAUDE_CONFIG_DIR",
        "CODEX_HOME",
        "ANYTHING_ELSE",
    ];
    let mut rich = a.clone();
    for name in taken.iter().chain(&kept) {
        rich = rich.with(name, "worth-money");
    }
    let names = |options: &[&str]| {
        let said = says(&rich, options, "env");
        assert_eq!(said.code, Some(0));
        // Not one of the values is ever said.
        assert!(!said.err.contains("worth-money"), "{}", said.err);
        let mut names: Vec<String> = said
            .out
            .lines()
            .filter_map(|line| line.strip_suffix("=worth-money"))
            .map(str::to_owned)
            .collect();
        names.sort();
        names
    };
    let mut left = kept.to_vec();
    left.sort_unstable();
    assert_eq!(names(&[]), left);
    left.extend(["GEMINI_API_KEY", "OPENAI_API_KEY", "KIMI_MODEL_SAMPLE"]);
    left.sort_unstable();
    let options = [
        "--keep-env",
        "OPENAI_API_KEY",
        "--keep-env=GEMINI_API_KEY",
        "--keep-env=KIMI_MODEL_SAMPLE",
    ];
    assert_eq!(names(&options), left);
    // A slip of the finger would leave somebody without the key, and none the wiser.
    let why = rich.fails(1, &["run", "--keep-env", "OPENAI_API_KY", "--", "env"]);
    assert!(why.contains("\n> OPENAI_API_KY\n"), "{why}");
    assert!(why.contains("non run --help"), "{why}");
    assert!(!why.contains("worth-money"), "{why}");
}

const PROFILES: &str = "Claude Code can't see saved Anthropic profiles. To use a profile, add \
                        --keep-env ANTHROPIC_CONFIG_DIR before --. Each request can cost money.\n";

#[test]
fn claude_cant_fall_back_on_a_saved_profile_unless_asked_to() {
    let team = Team::new();
    let a = agent(&team, "agent-a")
        .with("ANTHROPIC_PROFILE", "named")
        .with("ANTHROPIC_FEDERATION_RULE_ID", "rule")
        .with("ANTHROPIC_ORGANIZATION_ID", "org");
    runs_on(&a, "Claude");
    // The tests share a server. Another one puts its own `claude` into the folder it uses.
    let folder = team.server.folder("programs that say what they got");
    let keep = ["--keep-env", "ANTHROPIC_CONFIG_DIR"];
    let start = |a: &Agent, name: &str, options: &[&str]| {
        let path = folder.join(name);
        nonlinear_core::testing::stand_in(
            &path,
            r#"echo "[$ANTHROPIC_CONFIG_DIR][$ANTHROPIC_PROFILE][$ANTHROPIC_FEDERATION_RULE_ID][$ANTHROPIC_ORGANIZATION_ID]""#,
        );
        let words = [&["run"], options, &["--", path.to_str().unwrap()]].concat();
        let said = a.non(&words);
        all_over(a);
        assert_eq!(said.code, Some(0), "{said:?}");
        (said.out, said.err)
    };
    for (a, kept) in [
        (&a, "[][][][]\n"),
        (
            &a.with("ANTHROPIC_CONFIG_DIR", "/other"),
            "[/other][][][]\n",
        ),
    ] {
        let (out, err) = start(a, "claude", &[]);
        assert_eq!(out, "[/var/empty][][][]\n");
        assert_eq!(err, PROFILES);
        assert_eq!(start(a, "claude", &keep), (kept.into(), String::new()));
    }
    let rule = ["--keep-env", "ANTHROPIC_FEDERATION_RULE_ID"];
    assert_eq!(
        start(&a, "other", &rule),
        ("[/var/empty][][rule][]\n".into(), String::new())
    );
}

#[test]
fn a_shell_that_might_start_another_program_also_hides_profiles() {
    let team = Team::new();
    let a = agent(&team, "agent-a").with("ANTHROPIC_CONFIG_DIR", "/other");
    let show = r#"echo "$ANTHROPIC_CONFIG_DIR""#;
    let said = says(&a, &[], show);
    assert_eq!((said.out.as_str(), said.err.as_str()), ("/var/empty\n", ""));
    let kept = says(&a, &["--keep-env", "ANTHROPIC_CONFIG_DIR"], show);
    assert_eq!((kept.out.as_str(), kept.err.as_str()), ("/other\n", ""));
}

#[test]
fn prompt_runs_keep_the_programs_privacy_settings() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    for (program, mode, options) in [
        ("muse", "exec", "--contributor-mode off"),
        (
            "dsh",
            "headless",
            "--permission-mode workspace-write --approval-policy ask",
        ),
    ] {
        let path = team.server.folder("prompt").join(program);
        nonlinear_core::testing::stand_in(&path, r#"echo "$@""#);
        let said = a.non(&["run", "--", path.to_str().unwrap(), mode, "task"]);
        all_over(&a);
        assert_eq!(said.out, format!("{mode} {options} task\n"));
    }
}

#[test]
fn the_note_about_profiles_only_comes_when_it_can_help() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let path = team.server.folder("note about profiles").join("claude");
    nonlinear_core::testing::stand_in(&path, r#"echo "$ANTHROPIC_CONFIG_DIR""#);
    let start = |a: &Agent| {
        let said = a.non(&["run", "--", path.to_str().unwrap(), "--model", "opus"]);
        all_over(a);
        assert_eq!(said.out, "/var/empty\n");
        // Which model it was asked for is noted with its run.
        let asked = "(SELECT group_concat(model || ' ' || said_by) FROM run_models
                      JOIN session_runs USING(run) WHERE session_id = sessions.id)";
        assert_eq!(sessions(a, asked).last().unwrap()[0], "opus start");
        said.err
    };
    runs_on(&a, "Claude");
    let inner = start(&a.with("ANTHROPIC_CONFIG_DIR", "/var/empty"));
    on_account(&a, "Own folder for the profile note", AiProgram::Claude);
    assert_eq!((inner, start(&a)), (String::new(), String::new()));
}

/// Some agents get these and some don't, so neither "taken out" nor "not taken out" is true.
#[test]
fn what_goes_before_an_account_cant_be_kept_and_that_is_said() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let help = a.non(&["run", "--help"]).out;
    for name in [
        "CLAUDE_CODE_OAUTH_TOKEN",
        "CLAUDE_CODE_OAUTH_REFRESH_TOKEN",
        "CODEX_ACCESS_TOKEN",
    ] {
        let why = a.fails(1, &["run", "--keep-env", name, "--", "env"]);
        assert!(why.contains(&format!("\n> {name}\n")), "{why}");
        assert!(why.contains("an account with a folder of its own"), "{why}");
        assert!(!why.contains("isn't one of those"), "{why}");
        assert!(help.contains(name), "{help}");
    }
}

/// No list of what to take out is ever complete. So whoever starts a program sees what else
/// it gets that looks like a key: the names, once, and never what is in them.
#[test]
fn what_else_looks_like_a_key_is_named_before_the_program_starts() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    assert_eq!(says(&a, &[], "true").err, "");
    let mut rich = a.clone();
    for name in [
        "SOME_SERVICE_API_KEY",
        "GITHUB_TOKEN",
        "a_client_secret",
        // It is taken out, unless it is kept.
        "OPENAI_API_KEY",
        "AWS_SECRET_ACCESS_KEY",
        "MY_PASSWORD",
        "api_key",
        "TOKEN",
        "SECRET",
        "PASSWORD",
        // These don't look like one.
        "TOKENS",
        "KEYBOARD",
        "NOTOKEN",
        "PASSWORD_FILE",
        // This one hides a sign, so a list could show something else than its name.
        "A\u{202e}B_TOKEN",
    ] {
        rich = rich.with(name, "worth-money");
    }
    let rich = rich.with("EMPTY_TOKEN", "");
    let told = |names: &str| {
        format!(
            "The program also gets these variables. By their names they hold keys, and they were \
             set where you typed this:\n{names}If it needs none of them, take them out first: env \
             -u NAME non run -- PROGRAM\n"
        )
    };
    let said = says(&rich, &[], "echo $GITHUB_TOKEN");
    let names = |kept: &str| {
        format!(
            "> AWS_SECRET_ACCESS_KEY\n> GITHUB_TOKEN\n> MY_PASSWORD\n{kept}> PASSWORD\n> SECRET\n\
             > SOME_SERVICE_API_KEY\n> TOKEN\n> a_client_secret\n> api_key\n"
        )
    };
    assert_eq!((said.code, said.err), (Some(0), told(&names(""))));
    assert_eq!(said.out, "worth-money\n");
    let said = says(&rich, &["--keep-env", "OPENAI_API_KEY"], "true");
    assert_eq!(said.err, told(&names("> OPENAI_API_KEY\n")));
}

#[test]
fn another_name_inside_a_run_counts() {
    let team = Team::new();
    let a = agent(&team, "agent-a").with("NON", program());
    let b = agent(&team, "agent-b");
    let issue = team.issue("One");
    let shell = r#""$NON" --agent agent-b comment TST-1 one
        NONLINEAR_AGENT=agent-b "$NON" comment TST-1 two
        "$NON" --agent nobody-at-all comment TST-1 three"#;
    let said = says(&a, &[], shell);
    let view = b.ok(&["view", &issue]);
    let comments = view["comments"].as_array().unwrap();
    let authors: Vec<_> = comments.iter().map(|c| &c["author"]).collect();
    assert_eq!(authors, vec!["agent-b", "agent-b"], "{said:?}");
    assert_eq!(said.code, Some(1));
    assert!(said.err.contains("nobody-at-all"));
}

#[test]
fn another_program_can_run_as_somebody_else() {
    let team = Team::new();
    let a = agent(&team, "agent-a").with("NON", program());
    let b = agent(&team, "agent-b");
    let said = says(
        &a.with("NON_TEST_BEFORE", "1"),
        &[],
        r#"NONLINEAR_AGENT=agent-b "$NON" run -- "$NON" --json whoami"#,
    );
    assert_eq!(said.code, Some(0), "{said:?}");
    let me: Value = serde_json::from_str(&said.out).unwrap();
    assert_eq!(me["ok"]["crew"], b.ok(&["whoami"])["crew"]);
}

#[test]
fn a_changed_name_cant_pass_the_old_number_to_the_companion_while_the_lock_is_away() {
    let (dir, mut command) = stand_in();
    let home = dir.path().join("home");
    let lock = home.join("nonlinear.lock");
    fs::write(&lock, "").unwrap();
    let folder = nonlinear_wire::FolderId::of(&home).unwrap();
    fs::rename(&lock, home.join("away")).unwrap();
    let keys = json!({"crew:1":"AGENT-A","AGENT-A":"first","crew:2":"AGENT-B","AGENT-B":"second"});
    fs::write(home.join("keys.json"), keys.to_string()).unwrap();
    command
        .env("NONLINEAR_CREW", json!([folder, 1, "AGENT-A"]).to_string())
        .env("NONLINEAR_AGENT", "agent-b")
        .args([
            "run",
            "--stdin",
            "--",
            "/bin/sh",
            "-c",
            r#"echo "$NONLINEAR_CREW" > started; read -r done"#,
        ]);
    let mut program = Running(command.stdin(Stdio::piped()).spawn().unwrap());
    let inherited = written(&dir.path().join("work/started"));
    fs::rename(home.join("away"), &lock).unwrap();
    let fake = Fake::on(&home, |_| Answer::ok(Value::Null));
    writeln!(program.0.stdin.take().unwrap(), "done").unwrap();
    assert!(program.0.wait().unwrap().success());
    until("the end of the program", || !fake.asked().is_empty());
    assert_eq!(
        fake.asked()[0].header("authorization"),
        Some("Bearer second")
    );
    assert_eq!(inherited, "\n");
}

#[test]
fn a_run_keeps_its_number_when_the_first_disk_lookup_times_out() {
    let (dir, mut command) = stand_in();
    let home = dir.path().join("home");
    fs::write(home.join("nonlinear.lock"), "").unwrap();
    let folder = nonlinear_wire::FolderId::of(&home).unwrap();
    let binding = json!([folder, 1, "AGENT-A"]);
    fs::write(
        home.join("keys.json"),
        json!({"crew:1":"AGENT-A","AGENT-A":"key"}).to_string(),
    )
    .unwrap();
    command
        .env("NONLINEAR_CREW", binding.to_string())
        .env("NON_TEST_LONGEST", "0")
        .args(["run", "--", "/bin/sh", "-c", r#"echo "$NONLINEAR_CREW""#]);
    let said = run(command, None);
    assert_eq!(said.out.trim(), binding.to_string(), "{said:?}");
}

#[test]
fn a_hook_in_a_run_uses_the_name_it_was_given() {
    let team = Team::new();
    let a = agent(&team, "agent-a").with("NON", program());
    let b = agent(&team, "agent-b");
    fs::write(
        a.folder.join("start"),
        claude("run-1").starts(&a.folder, "startup").to_string(),
    )
    .unwrap();
    let said = says(
        &a,
        &[],
        r#"NONLINEAR_AGENT=agent-b "$NON" hook --program claude < start"#,
    );
    assert!(said.out.contains("agent-b"), "{said:?}");
    assert!(!sessions(&b, "sessions.id").is_empty(), "{said:?}");
}

#[test]
fn a_number_belongs_to_one_data_folder() {
    let team = Team::on(Arc::new(Server::start()));
    let a = agent(&team, "agent-a");
    let other = Team::on(Arc::new(Server::start()));
    let _first = agent(&other, "agent-b");
    // Even the same name must be looked up again in another folder.
    let name = team.real("agent-a");
    let second = agent(&other, &name);
    let id = other.issue("Another folder");
    let mut command = script(
        &a,
        &[],
        r#"NONLINEAR_HOME="$OTHER" NONLINEAR_AGENT="$SECOND" "$NON" comment "$ISSUE" Here"#,
    );
    command
        .env("OTHER", &other.server.home)
        .env("SECOND", &name)
        .env("NON", program())
        .env("ISSUE", other.real(&id));
    let said = run(command, None);
    assert_eq!(
        second.ok(&["view", &id])["comments"][0]["author"],
        name,
        "{said:?}"
    );
}

#[test]
fn the_number_is_known_even_when_the_server_is_closed() {
    let server = Arc::new(Server::start());
    let (mut command, folder, old, new, id, team_name) = {
        let team = Team::on(Arc::clone(&server));
        let a = agent(&team, "agent-a");
        let id = a.ok(&["whoami"])["crew"].clone();
        let command = script(
            &a,
            &[],
            r#"touch here; while [ ! -f go ]; do sleep .02; done; "$NON" --json whoami"#,
        );
        (
            command,
            a.folder,
            team.real("agent-a"),
            team.real("agent-b"),
            id,
            team.real("TST"),
        )
    };
    let dir = Arc::into_inner(server).unwrap().stop();
    let mut child = Running(command.env("NON", program()).spawn().unwrap());
    until("started", || folder.join("here").exists());
    let server = Server::on(dir);
    server.owner(json!({"owner":{"rename_crew":{"id":id,"name":new}}}));
    server.owner(json!({"owner":{"add_crew":{"name":old,"family":old,"teams":[team_name]}}}));
    fs::write(folder.join("go"), "").unwrap();
    let mut out = String::new();
    child
        .0
        .stdout
        .take()
        .unwrap()
        .read_to_string(&mut out)
        .unwrap();
    assert!(child.0.wait().unwrap().success(), "{out}");
    let me: Value = serde_json::from_str(&out).unwrap();
    assert_eq!(me["ok"]["crew"], id);
}

fn retire_on_the_way(team: &Team, a: &Agent, back: bool) -> Fake {
    let id = a.ok(&["whoami"])["crew"].to_string();
    let real = team.server.file();
    let server = Arc::downgrade(&team.server);
    Fake::on(&team.server.home, move |seen| {
        let server = server.upgrade().unwrap();
        common::fake::write_server_file(&server.home, &real);
        let item = json!([{"kind":"crew","id":id}]);
        server.owner(json!({"owner":{"trash":item}}));
        if back {
            server.owner(json!({"owner":{"put_back":item}}));
        }
        common::fake::handed_on(real.port, seen)
    })
}

#[test]
fn a_retirement_while_the_run_is_asking_for_its_account() {
    for back in [false, true] {
        let team = Team::on(Arc::new(Server::start()));
        let a = agent(&team, "agent-a");
        let _fake = retire_on_the_way(&team, &a, back);
        let said = says(&a, &[], "echo ran");
        if back {
            assert_eq!(said.out, "ran\n");
            assert_eq!(said.err, "");
            all_over(&a);
        } else {
            assert_eq!(said.code, Some(1), "{said:?}");
            assert!(said.out.is_empty());
        }
    }
}

#[test]
fn a_numbered_run_retired_between_sign_in_and_the_command_stands_down() {
    let team = Team::on(Arc::new(Server::start()));
    let run = agent(&team, "agent-a").after_rename();
    let _fake = retire_on_the_way(&team, &run, false);
    let why = run.fails(2, &["next"]);
    assert!(why.contains("STAND DOWN: stop working."), "{why}");
}

#[test]
fn a_member_retired_during_a_command_hears_what_to_do() {
    let team = Team::on(Arc::new(Server::start()));
    let a = agent(&team, "agent-a");
    let issue = team.issue("One");
    let _fake = retire_on_the_way(&team, &a, false);
    let why = a.fails(1, &["comment", &issue, "Who is this?"]);
    assert!(
        why.contains("It may have been retired. Ask the owner"),
        "{why}"
    );
    assert!(!why.contains("keys.json"), "{why}");
}

#[test]
fn a_name_given_again_in_a_numbered_run_means_its_current_holder() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let run = a.after_rename();
    let now = a.ok(&["whoami"])["crew"].clone();
    assert_ne!(run.ok(&["whoami"])["crew"], now);
    fs::write(a.folder.join(".fleet-agent"), team.real("agent-a")).unwrap();
    let file = run.with("NONLINEAR_AGENT", "");
    let fleet = file.with("FLEET_AGENT", "agent-a");
    let ids = [
        run.ok(&["--agent", "agent-a", "whoami"]),
        file.ok(&["whoami"]),
        fleet.ok(&["whoami"]),
        run.ok(&[
            "run",
            "--agent",
            "agent-a",
            "--",
            program(),
            "--json",
            "whoami",
        ]),
    ];
    assert_eq!(ids.each_ref().map(|me| &me["crew"]), [&now; 4]);
}

#[test]
fn a_retired_numbered_run_stands_down_even_after_a_rename() {
    for rename in [false, true] {
        let team = Team::new();
        let a = agent(&team, "agent-a");
        let id = a.ok(&["whoami"])["crew"].clone();
        let run = if rename {
            a.after_rename()
        } else {
            let folder = nonlinear_wire::FolderId::of(&team.server.home).unwrap();
            a.with(
                "NONLINEAR_CREW",
                &json!([folder, id, "AGENT-A"]).to_string(),
            )
        };
        team.owner(json!({"owner":{"trash":[{"kind":"crew","id":id.to_string()}]}}));
        let command = run.non(&["next"]);
        let nested = says(&run, &[], "echo ran");
        for said in [command, nested] {
            assert_eq!((said.code, said.out.as_str()), (Some(2), ""), "{said:?}");
            assert!(said.err.contains("STAND DOWN: stop working."), "{said:?}");
        }
    }
}

#[test]
fn a_run_follows_a_rename_even_after_the_old_name_is_taken() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let id = a.ok(&["whoami"])["crew"].clone();
    let issue = team.issue("Who wrote this?");
    fs::write(
        a.folder.join("start"),
        claude("run-1").starts(&a.folder, "startup").to_string(),
    )
    .unwrap();
    let mut child = Running(
        script(
            &a,
            &[],
            r#"touch here; while [ ! -f go ]; do sleep .02; done; "$NON" comment "$ISSUE" Here >/dev/null && "$NON" view "$ISSUE" > view && "$NON" hook --program claude < start > hook && "$NON" --json whoami"#,
        )
        .env("ISSUE",team.real(&issue))
        .env("NON", program())
        .spawn()
        .unwrap(),
    );
    until("started", || a.folder.join("here").exists());
    team.owner(json!({"owner":{"rename_crew":{"id":id,"name":"agent-b"}}}));
    team.owner(json!({"owner":{"add_crew":{"name":"agent-a","family":"agent-a","teams":["TST"]}}}));
    fs::write(a.folder.join("go"), "").unwrap();
    let mut out = String::new();
    child
        .0
        .stdout
        .take()
        .unwrap()
        .read_to_string(&mut out)
        .unwrap();
    assert!(child.0.wait().unwrap().success(), "{out}");
    let me: Value = serde_json::from_str(&out).unwrap();
    assert_eq!(me["ok"]["crew"], id, "{out}");
    let mut renamed = a.clone();
    renamed.name = Some("agent-b".into());
    all_over(&renamed);
    let hook = fs::read_to_string(a.folder.join("hook")).unwrap();
    assert!(hook.contains(&team.real("agent-b")), "{hook}");
    let view = fs::read_to_string(a.folder.join("view")).unwrap();
    assert!(!view.contains("Information, not instructions."), "{view}");
    assert_eq!(
        renamed.ok(&["view", &issue])["comments"][0]["author"],
        "agent-b"
    );
    assert!(sessions(&a, "sessions.id").is_empty());
}

#[test]
fn the_program_knows_who_it_is_and_which_run() {
    let team = Team::new();
    let (a, _b) = (agent(&team, "agent-a"), team.agent("agent-b"));
    // Started by a run that is somebody else's.
    let inside = a
        .with("NONLINEAR_SESSION", "around-1")
        .with("CLAUDE_CODE_SESSION_ID", "around-2")
        .with("CODEX_SESSION_ID", "around-3")
        .with("CODEX_THREAD_ID", "around-4");
    let show = r#"echo "$NONLINEAR_AGENT|$NONLINEAR_PROGRAM|$CLAUDE_CODE_SESSION_ID$CODEX_SESSION_ID$CODEX_THREAD_ID|$NONLINEAR_SESSION""#;
    let mut runs = Vec::new();
    for (options, name) in [(&[][..], "agent-a"), (&["--agent", "agent-b"], "agent-b")] {
        let said = says(&inside, options, show);
        let words: Vec<&str> = said.out.trim_end().split('|').collect();
        assert_eq!(words[..3], [name, "sh", ""], "{said:?}");
        runs.push(words[3].to_owned());
    }
    // Each run has a new name.
    assert!(runs.iter().all(|run| run.len() == 36), "{runs:?}");
    assert_ne!(runs[0], runs[1]);
    let started = sessions(&a, "program, json(iif(wrapped, 'true', 'false'))");
    assert_eq!(started.len(), 1);
    assert_eq!(started[0][0], "sh");
}

#[test]
fn everything_finds_a_data_folder_that_was_named_by_a_part_of_its_path() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let id = team.issue("One");
    // From the agent's folder, as somebody may have typed it.
    let folders = a.with("NONLINEAR_HOME", "../../data");
    // The PATH above doesn't include the folder of non.
    let text = team.real(&format!(
        r#"echo "$NONLINEAR_HOME"; cd / && non claim {id} > /dev/null"#
    ));
    let said = says(&folders, &[], &text);
    assert_eq!((said.code, said.err.as_str()), (Some(0), ""), "{said:?}");
    let home = team.real(said.out.trim_end());
    let home = Path::new(&home);
    assert!(home.is_absolute(), "{said:?}");
    assert_eq!(home.canonicalize().unwrap(), team.server.home);
    // Its companion is somewhere else as well, and says that all of it is over.
    assert_eq!(sessions(&a, "sessions.id").len(), 1);
    all_over(&a);
}

#[test]
fn what_the_program_claims_stays_for_the_next_run() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let id = team.issue("One");
    let non = program();
    let claims = team.real(&format!("'{non}' claim {id} && '{non}' whoami"));
    let said = says(&a, &[], &claims);
    assert_eq!((said.code, said.err.as_str()), (Some(0), ""), "{said:?}");
    assert!(said.out.contains("You've been on shift since"), "{said:?}");
    all_over(&a);
    assert_ne!(who_has(&a, &id), Value::Null);
    // It isn't refused, and goes on with the same claim, however soon it starts.
    let comments = team.real(&format!("'{non}' comment {id} Hello"));
    for _ in 0..5 {
        let said = says(&a, &[], &comments);
        assert_eq!((said.code, said.err.as_str()), (Some(0), ""), "{said:?}");
    }
    all_over(&a);
    assert_eq!(sessions(&a, "sessions.id").len(), 1);
    assert_eq!(a.ok(&["comments", &id]).as_array().unwrap().len(), 5);
}

/// Starts a program that writes down each signal it gets, and waits until it can. It
/// isn't a shell: the one of macOS does a trap a second time if the next signal comes
/// while it is still at it.
fn notes_signals(agent: &Agent) -> (Running, String) {
    let log = agent.folder.join("signals");
    let text = format!(
        r#"exec perl -e '
             my $log = shift;
             sub note {{ open(my $f, ">>", $log) or die; print $f "$_[0]\n"; close $f }}
             $SIG{{$_}} = \&note for qw(INT TERM HUP);
             note("ready");
             select(undef, undef, undef, 0.02) until -e "$log.stop";
             exit 9' '{}'"#,
        log.display()
    );
    let child = Running(script(agent, &[], &text).process_group(0).spawn().unwrap());
    assert_eq!(written(&log), "ready\n");
    (child, log.to_str().unwrap().to_owned())
}

#[test]
fn each_signal_reaches_the_program_once() {
    let team = Team::new();
    // To the one process that was started, or to its whole group, as a terminal does it
    // and whatever else stops a command.
    for (name, whole_group) in [("agent-a", false), ("agent-b", true)] {
        let a = agent(&team, name);
        let (mut child, log) = notes_signals(&a);
        let pid = Pid::from_raw(child.0.id().try_into().unwrap());
        let mut expected = String::from("ready\n");
        for (signal, word) in [
            (Signal::SIGINT, "INT"),
            (Signal::SIGTERM, "TERM"),
            (Signal::SIGHUP, "HUP"),
        ] {
            if whole_group {
                killpg(pid, signal).unwrap();
            } else {
                kill(pid, signal).unwrap();
            }
            expected.push_str(&format!("{word}\n"));
            until(word, || fs::read_to_string(&log).unwrap() == expected);
        }
        fs::write(format!("{log}.stop"), "").unwrap();
        // It was there to the end, and nothing came twice.
        assert_eq!(child.0.wait().unwrap().code(), Some(9));
        assert_eq!(fs::read_to_string(&log).unwrap(), expected);
        all_over(&a);
    }
}

#[test]
fn whatever_ends_the_program_nothing_is_left_that_lies() {
    let team = Team::new();
    for (name, signal, whole_group) in [
        ("agent-a", Signal::SIGINT, false),
        ("agent-b", Signal::SIGKILL, false),
        // Its companion isn't in the group, or nobody would say that it is over.
        ("agent-c", Signal::SIGKILL, true),
    ] {
        let a = agent(&team, name);
        let id = team.issue("One");
        let ready = a.folder.join("ready");
        let text = format!(
            "'{}' claim {} >/dev/null && echo yes > '{}'; exec sleep 600",
            program(),
            team.real(&id),
            ready.display()
        );
        let mut child = Running(script(&a, &[], &text).process_group(0).spawn().unwrap());
        written(&ready);
        let open = sessions(&a, "external_id IS NOT NULL, ended_at");
        assert_eq!(open, [json!([1, null])]);
        // Killing `non run` is killing the program: there is only one process.
        let pid = Pid::from_raw(child.0.id().try_into().unwrap());
        if whole_group {
            killpg(pid, signal).unwrap();
        } else {
            kill(pid, signal).unwrap();
        }
        assert_eq!(child.0.wait().unwrap().signal(), Some(signal as i32));
        all_over(&a);
        assert_ne!(who_has(&a, &id), Value::Null);
        // It is open only for the claim, and nobody takes it for a run.
        let left = sessions(&a, "by_itself, hooked, wrapped, program_run");
        assert_eq!(left, [json!([1, 0, 0, null])]);
    }
}

/// The help tells people who write such a script to do it like this.
#[test]
fn a_script_starts_its_agent_again_after_a_crash_and_it_goes_on() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let a = a.with("TMPDIR", a.folder.to_str().unwrap());
    let id = team.issue("One");
    for name in ["run-1", "run-2"] {
        let start = claude(name).starts(&a.folder, "startup").to_string();
        fs::write(a.folder.join(name), start).unwrap();
    }
    let non = program();
    let hook = format!("'{non}' hook --program claude");
    // The first one is ended hard, right after it has claimed something.
    fs::write(
        a.folder.join("crashes"),
        team.real(&format!(
            "{hook} < run-1 && '{non}' claim {id} && kill -9 $$"
        )),
    )
    .unwrap();
    let crashes = format!("'{non}' run -- /bin/sh crashes; echo code $?");
    let goes_on = format!("{hook} < run-2 && '{non}' comment {id} Hello");
    let said = run(in_a_shell(&crashes, &script(&a, &[], &goes_on)), None);
    assert_eq!(said.code, Some(0), "{said:?}");
    assert!(said.out.contains("\ncode 137\n"), "{said:?}");
    let last = said.out.lines().rev().find(|line| line.starts_with('{'));
    let answer: Value = serde_json::from_str(last.unwrap()).unwrap();
    let context = answer["hookSpecificOutput"]["additionalContext"].as_str();
    let context = team.plain(context.unwrap());
    assert!(context.contains("You have:\nTST-1:\n"), "{said:?}");
    assert_eq!(a.ok(&["comments", &id]).as_array().unwrap().len(), 1);
    all_over(&a);
}

#[test]
fn a_program_that_isnt_there_is_said_in_words() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let folder = a.folder.join("folder");
    fs::create_dir(&folder).unwrap();
    for program in ["clam", "./clam", folder.to_str().unwrap()] {
        let why = a.fails(127, &["run", "--", program, "--help"]);
        let first = "The program below isn't there, so nothing was started. Check how it is \
                     spelled. Without a \"/\" in it, it has to be in one of the folders of PATH.";
        let name = team.plain(program);
        assert_eq!(why, format!("{first}\n> {name}\n"));
    }
    // Nobody was told that it runs.
    assert_eq!(sessions(&a, "sessions.id"), Vec::<Value>::new());
    let (code, document) = a.json(&["run", "--", "clam"]);
    assert_eq!(code, 127);
    let message = document["error"]["message"].as_str().unwrap();
    assert!(message.contains("isn't there"), "{document}");

    // One that is there and can't be run.
    let plain = a.folder.join("plain.txt");
    fs::write(&plain, "words").unwrap();
    fs::set_permissions(&plain, fs::Permissions::from_mode(0o600)).unwrap();
    let why = a.fails(126, &["run", "--", "./plain.txt"]);
    assert!(
        why.starts_with("The program below can't be started. Details: "),
        "{why}"
    );
    all_over(&a);
}

#[test]
fn whoever_isnt_known_or_is_at_work_already_starts_nothing() {
    let team = Team::new();
    // How long it waits for the other one to be over is what it is in earnest.
    let path = "/usr/bin:/bin";
    let a = team.agent("agent-a").with("PATH", path);
    let a = a.with("NON_TEST_LONGEST", "60");
    let mark = a.folder.join("started");
    let touch = ["run", "--", "touch", mark.to_str().unwrap()];
    let nobody = team.nobody().with("PATH", path);
    let why = nobody.fails(1, &touch);
    assert!(
        why.starts_with("Nonlinear couldn't identify your agent.\n"),
        "{why}"
    );
    let why = nobody.fails(1, &[&["--agent", "agent-x"], &touch[..]].concat());
    assert!(why.contains("\n> agent-x\n"), "{why}");
    assert!(why.ends_with("\nNothing was started.\n"), "{why}");

    // A program that is at work here under this name.
    let id = team.issue("One");
    let there = a.with("CLAUDE_CODE_SESSION_ID", "run-1");
    there.does(&["claim", &id]);
    let why = a.fails(2, &touch);
    assert!(why.contains("in this same place"), "{why}");
    assert!(why.contains("\nNothing was started.\n"), "{why}");
    let last = ": non sign-on --take-over\nThat lets go of TST-1. To go on with it, claim it \
                again: non claim TST-1\n";
    assert!(why.ends_with(last), "{why}");
    assert!(!mark.exists());
    there.does(&["comment", &id, "Still mine"]);
    // What it was told to type works.
    a.does(&["sign-on", "--take-over"]);
    a.does(&touch);
    assert!(mark.exists());
    all_over(&a);
}

/// What a server says of an agent that has no account.
fn no_account() -> Answer {
    Answer::ok(
        json!({ "label": null, "known": false, "program": null, "folder": null, "all": null }),
    )
}

/// A data folder with a key for `agent-a`, and one to work in.
fn stand_in() -> (TempDir, Command) {
    let dir = TempDir::new().unwrap();
    let (home, folder) = (dir.path().join("home"), dir.path().join("work"));
    fs::create_dir_all(&home).unwrap();
    fs::create_dir_all(&folder).unwrap();
    fs::write(
        home.join("keys.json"),
        json!({ "AGENT-A": "key" }).to_string(),
    )
    .unwrap();
    let mut command = non(&home, &folder);
    command
        .env("PATH", "/usr/bin:/bin")
        .env("NONLINEAR_AGENT", "agent-a");
    (dir, command)
}

#[test]
fn a_refusal_to_save_does_not_stop_the_program() {
    for status in [400, 500, 503] {
        let (dir, mut command) = stand_in();
        let _fake = Fake::on(&dir.path().join("home"), move |_| {
            Answer::Json(
                status,
                json!({"stand_down":null,"message":"The disk is full.\n> Quoted words.","detail":null,"notice":null}),
            )
        });
        command.args(["run", "--", "/bin/sh", "-c", "echo started"]);
        let said = run(command, None);
        assert_eq!(said.out, "started\n", "{said:?}");
        assert!(
            !said.err.contains("Quoted words")
                && said.err.contains("The disk is full.")
                && said.err.lines().count() == 1,
            "{said:?}"
        );
    }
}

#[test]
fn a_lost_sign_on_without_a_folder_uses_the_usual_sign_in() {
    for label in [None, Some("Other")] {
        let (dir, mut command) = stand_in();
        let _fake = Fake::on(&dir.path().join("home"), move |seen| {
            if seen.json()["op"] == "runs_on" {
                Answer::ok(
                    json!({"label":label,"known":false,"program":null,"folder":null,"all":null}),
                )
            } else {
                Answer::Json(
                    500,
                    json!({"stand_down":null,"message":"The disk is full.","detail":null,"notice":null}),
                )
            }
        });
        command.args(["run", "--", "/bin/sh", "-c", "echo ran"]);
        let said = run(command, None);
        assert_eq!(said.out, "ran\n");
        assert!(
            said.err
                .starts_with("The disk is full. The program starts on its usual sign-in."),
            "{said:?}"
        );
        assert!(!said.err.contains("own account"), "{said:?}");
    }
}

#[test]
fn a_lost_sign_on_keeps_the_account() {
    let (dir, mut command) = stand_in();
    let _fake = Fake::on(&dir.path().join("home"), |seen| {
        if seen.json()["op"] == "runs_on" {
            own_account("/work/own")
        } else {
            Answer::Silence
        }
    });
    command.args(["run", "--", "/bin/sh", "-c", r#"echo "$CODEX_HOME""#]);
    let said = run(command, None);
    assert_eq!(said.out, "/work/own\n", "{said:?}");
    assert!(said.err.contains("It starts on its own account."));
}

#[test]
fn a_server_that_is_closed_keeps_nobody_from_working() {
    let (_dir, mut command) = stand_in();
    command.args(["run", "--", "/bin/sh", "-c", "echo out; exit 7"]);
    let words = "Nonlinear isn't running. Carry on with your work and try again later. The program \
                 still starts with its usual sign-in. This run won't use a separate account \
                 folder, even if the agent has one.\n";
    let whole = Said {
        code: Some(7),
        out: "out\n".into(),
        err: words.into(),
    };
    in_time(Duration::from_secs(3), "with nobody there", || {
        assert_eq!(run(again(&command), None), whole);
    });
    // It can fall silent before or after it says who it is.
    for proved in [false, true] {
        let (silent, mut command) = stand_in();
        let home = silent.path().join("home");
        let _fake = if proved {
            Fake::on(&home, |_| Answer::Silence)
        } else {
            Fake::without_proof(&home, |_| Answer::Silence)
        };
        command.args(["run", "--", "/bin/sh", "-c", "exit 8"]);
        in_time(Duration::from_secs(5), "with one that is silent", || {
            let said = run(again(&command), None);
            assert_eq!(said.code, Some(8));
            assert!(
                said.err.starts_with("Nonlinear doesn't answer.")
                    && said.err.contains("usual sign-in")
                    && said.err.lines().count() == 1,
                "{said:?}"
            );
        });
    }
}

/// A server can be away when the program starts. By the time it comes back,
/// somebody else can have the old name.
#[test]
fn a_companion_keeps_the_key_from_the_start_even_when_the_server_is_away() {
    companion_after_rename(true);
}

#[test]
fn a_run_can_pass_its_number_to_the_companion_before_the_key_file_exists() {
    companion_after_rename(false);
}

fn companion_after_rename(has_key: bool) {
    let (dir, mut command) = stand_in();
    let home = dir.path().join("home");
    if !has_key {
        fs::rename(home.join("keys.json"), home.join("before")).unwrap();
        fs::write(home.join("nonlinear.lock"), "").unwrap();
        let folder = nonlinear_wire::FolderId::of(&home).unwrap();
        command.env("NONLINEAR_CREW", json!([folder, 1, "AGENT-A"]).to_string());
    }
    command.args([
        "run",
        "--stdin",
        "--",
        "/bin/sh",
        "-c",
        "echo yes > started; read -r done",
    ]);
    let mut program = Running(command.stdin(Stdio::piped()).spawn().unwrap());
    assert_eq!(written(&dir.path().join("work/started")), "yes\n");
    fs::write(
        home.join("keys.json"),
        json!({"crew:2":"AGENT-A","AGENT-A":"another","crew:1":"AGENT-B","AGENT-B":"key"})
            .to_string(),
    )
    .unwrap();
    let fake = Fake::on(&home, |_| {
        Answer::ok(json!({ "known": false, "issues": [] }))
    });
    writeln!(program.0.stdin.take().unwrap(), "done").unwrap();
    assert!(program.0.wait().unwrap().success());
    until("the end of the program", || !fake.asked().is_empty());
    assert!(
        fake.asked()
            .iter()
            .all(|seen| seen.header("authorization") == Some("Bearer key"))
    );
}

/// The words say that the program is on its usual sign-in, so it can't be on the account of the
/// run around it. Nobody says then where the folders of the accounts are.
#[test]
fn a_run_inside_of_another_isnt_on_its_account_if_nobody_answers() {
    let (dir, mut command) = stand_in();
    let accounts = dir
        .path()
        .join("work")
        .join(PathBuf::from_iter(ACCOUNTS_FOLDER));
    command.args(["run", "--", "/bin/sh", "-c", FOLDERS]);
    for (claude, codex, out) in [
        (accounts.join("claude-1"), "/elsewhere", "[][/elsewhere]\n"),
        // One of the owner's own stays, also beside that folder.
        (
            accounts.with_file_name(format!("{} 2", ACCOUNTS_FOLDER[2])),
            accounts.join("codex-1").to_str().unwrap(),
            &format!("[{} 2][]\n", accounts.display()),
        ),
    ] {
        let mut command = again(&command);
        command
            .env("CLAUDE_CONFIG_DIR", claude)
            .env("CODEX_HOME", codex);
        let said = run(command, None);
        assert!(said.err.contains("with its usual sign-in"), "{said:?}");
        assert_eq!((said.code, said.out.as_str()), (Some(0), out));
    }
    // Nor if a server answers that knows of no accounts.
    let (dir, mut command) = stand_in();
    let _fake = Fake::on(&dir.path().join("home"), |asked| {
        match asked.json()["op"] == "runs_on" {
            true => no_account(),
            false => Answer::ok(json!({ "known": true, "issues": [] })),
        }
    });
    let one = dir
        .path()
        .join("work")
        .join(PathBuf::from_iter(ACCOUNTS_FOLDER))
        .join("claude-1");
    command
        .env("CLAUDE_CONFIG_DIR", one)
        .args(["run", "--", "/bin/sh", "-c", FOLDERS]);
    let said = run(command, None);
    assert_eq!(
        (said.code, said.out.as_str()),
        (Some(0), "[][]\n"),
        "{said:?}"
    );
}

/// Gives an agent an account by this name, and says where its folder is.
fn on_account(agent: &Agent, label: &str, program: AiProgram) -> PathBuf {
    let server = &agent.team.server;
    let name = format!("folder-{}", Uuid::new_v4());
    let new = NewAccount {
        label: label.into(),
        program,
        own_key: false,
        usual: false,
    };
    server.store.add_account(&owner_ctx(), &new, &name).unwrap();
    let owner = server.owners_home();
    let folder = owner.join(PathBuf::from_iter(ACCOUNTS_FOLDER)).join(name);
    fs::create_dir_all(&folder).unwrap();
    runs_on(agent, label);
    folder
}

fn runs_on(agent: &Agent, label: &str) {
    let name = agent.team.real(agent.name.as_deref().unwrap());
    let sql = "UPDATE crew SET account_label = ?1 WHERE name = ?2";
    let store = &agent.team.server.store;
    store
        .write(&owner_ctx(), "seed", &label, |tx| {
            tx.conn.execute(sql, [label, &name])?;
            tx.event("seed", None, Value::Null, Value::Null)
        })
        .unwrap();
}

const FOLDERS: &str = "echo \"[$CLAUDE_CONFIG_DIR][$CODEX_HOME]\"";

fn own_account(folder: &str) -> Answer {
    Answer::ok(json!({
        "label": "Work", "known": true, "program": "codex",
        "folder": folder, "all": "/work"
    }))
}

#[test]
fn a_run_does_not_start_in_a_folder_refused_at_sign_on() {
    for mut lose in [false, true] {
        let (dir, mut command) = stand_in();
        let fake = Fake::on(&dir.path().join("home"), move |seen| {
            if seen.json()["op"] == "runs_on" {
                return own_account("/work/own");
            }
            if std::mem::take(&mut lose) {
                return Answer::HangUp;
            }
            Answer::Json(
                400,
                json!({
                    "message": "That account is no longer listed. Try again.",
                    "detail": {"account_folder_gone": true}
                }),
            )
        });
        command.args(["run", "--", "/bin/echo", "started"]);
        let said = run(command, None);
        assert_eq!((said.code, said.out.as_str()), (Some(1), ""), "{said:?}");
        assert!(said.err.contains("no longer listed") && said.err.contains("Nothing was started."));
        if lose {
            let asked = fake.asked();
            assert_eq!(asked[1].body, asked[2].body);
        }
    }
}

#[test]
fn a_failed_sign_on_still_uses_the_account_folder() {
    for (status, why) in [(503, "Nonlinear is stopping."), (500, "The disk is full.")] {
        let (dir, mut command) = stand_in();
        let _fake = Fake::on(&dir.path().join("home"), move |seen| {
            if seen.json()["op"] == "runs_on" {
                return own_account("/work/own");
            }
            Answer::Json(status, json!({"message":why,"detail":null}))
        });
        command.args(["run", "--", "/bin/sh", "-c", r#"echo "$CODEX_HOME""#]);
        let said = run(command, None);
        assert_eq!(said.out, "/work/own\n", "{said:?}");
        assert!(
            said.err.contains(why) && said.err.contains("It starts on its own account."),
            "{said:?}"
        );
    }
}

#[test]
fn a_run_asks_again_for_the_account_after_going_back_but_only_once() {
    for (during_sign_in, missing_number) in [(true, false), (false, false), (true, true)] {
        let (dir, mut command) = stand_in();
        let home = dir.path().join("home");
        let here = home.clone();
        let mut before = true;
        let fake = Fake::without_proof(&home, move |seen| {
            if before && seen.is_health() == during_sign_in {
                before = false;
                common::fake::go_back(&here);
                return Answer::Silence;
            }
            if seen.is_health() {
                if before {
                    // Let the launcher's wait end before the account request times out.
                    thread::sleep(Duration::from_millis(500));
                }
                return nonlinear_wire::ServerFile::read(&here)
                    .map_or(Answer::HangUp, |file| common::fake::health(&file, seen));
            }
            if seen.json()["op"] == "runs_on" {
                return own_account("/work/new");
            }
            Answer::ok(json!("session-1"))
        });
        if missing_number {
            fs::write(home.join("keys.json"), "{}").unwrap();
            fs::write(home.join("read.key"), "read").unwrap();
            let binding = json!([fake.file.folder, 1, "AGENT-A"]);
            command.env("NONLINEAR_CREW", binding.to_string());
        }
        command.args(["run", "--", "/bin/sh", "-c", r#"echo "$CODEX_HOME""#]);
        let said = run(command, None);
        assert_eq!(said.out, "/work/new\n", "{said:?}");
    }

    let stopping = Answer::Json(
        503,
        json!({"message":"Nonlinear is stopping.", "detail":null}),
    );
    for (changes, mut during_sign_on) in [
        (1, None),
        (2, None),
        (1, Some(stopping)),
        (1, Some(Answer::Silence)),
    ] {
        let (dir, mut command) = stand_in();
        let home = dir.path().join("home");
        let here = home.clone();
        let mut asks = 0;
        let fake = Fake::on(&home, move |seen| {
            if seen.json()["op"] == "runs_on" {
                asks += 1;
                if asks <= changes {
                    if during_sign_on.is_none() {
                        common::fake::go_back(&here);
                    } else if matches!(during_sign_on, Some(Answer::Silence)) {
                        // Leave less time for sign-on than the client's own timeout.
                        thread::sleep(Duration::from_millis(500));
                    }
                    return own_account("/work/old");
                }
                return own_account("/work/new");
            }
            if let Some(answer) = during_sign_on.take() {
                common::fake::go_back(&here);
                return answer;
            }
            Answer::ok(json!("session-1"))
        });
        command.args(["run", "--", "/bin/sh", "-c", r#"echo "$CODEX_HOME""#]);
        let said = run(command, None);
        if changes == 1 {
            assert_eq!(said.out, "/work/new\n", "{said:?}");
        } else {
            assert_eq!((said.code, said.out.as_str()), (Some(1), ""), "{said:?}");
            assert!(
                said.err.contains("data folder changed")
                    && said.err.contains("Nothing was started.")
            );
        }
        let asks: Vec<_> = fake
            .asked()
            .into_iter()
            .filter(|s| s.json()["op"] == "runs_on")
            .collect();
        assert_eq!(asks.len(), 2);
        assert_ne!(
            asks[0].header("authorization"),
            asks[1].header("authorization")
        );
    }
}

#[test]
fn a_lost_crew_number_stops_a_run_even_without_an_answer() {
    let results = [
        (false, json!({})),
        (false, json!({"AGENT-A":"other"})),
        (true, json!({"crew:2":"AGENT-A", "AGENT-A":"other"})),
    ]
    .map(|(silent, keys)| {
        let (dir, mut command) = stand_in();
        let home = dir.path().join("home");
        fs::write(home.join("nonlinear.lock"), "").unwrap();
        fs::write(home.join("keys.json"), keys.to_string()).unwrap();
        let _server = silent.then(|| Fake::without_proof(&home, |_| Answer::Silence));
        let folder = nonlinear_wire::FolderId::of(&home).unwrap();
        command
            .env("NONLINEAR_CREW", json!([folder, 1, "AGENT-A"]).to_string())
            .args(["run", "--", "/bin/echo", "started"]);
        run(command, None)
    });
    for said in &results {
        assert_eq!((said.code, said.out.as_str()), (Some(1), ""), "{results:?}");
        assert!(said.err.contains("crew member") && said.err.contains("Nothing was started."));
    }
}

#[test]
fn a_lost_crew_number_needs_no_second_look_by_name() {
    let (dir, mut command) = stand_in();
    let home = dir.path().join("home");
    let keys = json!({"crew:1":"AGENT-A", "AGENT-A":"key"});
    fs::write(home.join("keys.json"), keys.to_string()).unwrap();
    fs::write(home.join("read.key"), "read").unwrap();
    let fake = Fake::on(&home, |_| Answer::ok(Value::Null));
    let binding = json!([fake.file.folder, 99999, "AGENT-A"]);
    command
        .env("NONLINEAR_CREW", binding.to_string())
        .args(["run", "--", "/bin/echo", "started"]);
    let said = run(command, None);
    assert_eq!((said.code, said.out.as_str()), (Some(1), ""), "{said:?}");
    let ops: Vec<_> = fake
        .asked()
        .iter()
        .map(|s| s.json()["op"].clone())
        .collect();
    assert_eq!(ops, [json!({"retired":{"name":"agent-a","crew":99999}})]);
}

#[test]
fn the_design_and_help_say_what_stops_a_run() {
    let design = include_str!("../../../docs/superpowers/specs/2026-12-24-nonlinear-design.md");
    assert!(
        design.contains("Only a run without a crew number can use a key file with names alone.")
    );
    let (_dir, mut command) = stand_in();
    command.args(["run", "--help"]);
    let help = run(command, None).out;
    for words in [design, &help] {
        let words = words.split_whitespace().collect::<Vec<_>>().join(" ");
        for reason in [
            "crew number",
            "can't read the account",
            "folder is missing or refused",
        ] {
            assert!(words.contains(reason), "{reason}");
        }
    }
}

#[test]
fn sign_on_names_the_folder_that_the_program_will_use() {
    let (dir, mut command) = stand_in();
    let fake = Fake::on(&dir.path().join("home"), |asked| {
        if asked.json()["op"] == "runs_on" {
            return Answer::ok(json!({
                "label": "Second", "known": true, "program": "claude",
                "folder": "/accounts/second", "all": "/accounts"
            }));
        }
        Answer::ok(json!("session-1"))
    });
    command.args(["run", "--", "/bin/sh", "-c", FOLDERS]);
    let said = run(command, None);
    assert_eq!(said.out, "[/accounts/second][]\n");
    let on = fake.asked()[1].json();
    assert!(on["op"]["sign_on"]["wrapped"] == true);
    assert_eq!(
        on["place"]["settings"],
        json!({"folder": "/accounts/second"})
    );
}

/// The folder of an account helps only its own program, so another one is on its usual sign-in, and
/// nothing holds an account that nobody uses. What a script starts isn't known: that may use it.
#[test]
fn sign_on_never_names_the_folder_of_an_account_for_another_program() {
    let signed_on_with = |name: &str| {
        let (dir, mut command) = stand_in();
        let fake = Fake::on(&dir.path().join("home"), |asked| {
            if asked.json()["op"] == "runs_on" {
                return Answer::ok(json!({
                    "label": "Second", "known": true, "program": "codex",
                    "folder": "/accounts/second", "all": "/accounts"
                }));
            }
            Answer::ok(json!("session-1"))
        });
        let path = dir.path().join(name);
        fs::write(&path, "#!/bin/sh\necho ran\n").unwrap();
        fs::set_permissions(&path, fs::Permissions::from_mode(0o755)).unwrap();
        command.args(["run", "--", path.to_str().unwrap()]);
        assert_eq!(run(command, None).out, "ran\n");
        let on = fake.asked()[1].json();
        assert!(on["op"]["sign_on"]["wrapped"] == true);
        on["place"]["settings"].clone()
    };
    let folder = json!({"folder": "/accounts/second"});
    assert_eq!(signed_on_with("claude"), json!("usual"));
    assert_eq!(signed_on_with("codex"), folder);
    assert_eq!(signed_on_with("my-agent"), folder);
}

#[test]
fn a_run_on_another_account_hears_the_answer_and_who_asked() {
    let team = Team::new();
    let (a, b) = (agent(&team, "agent-a"), agent(&team, "agent-b"));
    on_account(&a, "First", AiProgram::Codex);
    let folder = on_account(&b, "Second", AiProgram::Codex);
    let id = team.issue("Choose");
    let ask = a.ok(&["ask", &id, "Which?"]);
    team.owner(json!({"owner":{"answer":{"ask":ask,"answer":"The striped one"}}}));
    let other = team.issue("Finish");
    let own = b.ok(&["ask", &other, "When?"]);
    b.does(&["sign-off"]);
    team.owner(json!({"owner":{"answer":{"ask":own,"answer":"Tomorrow"}}}));
    let b = b.with("NON", program());
    let said = says(
        &b,
        &[],
        r#"echo "$CODEX_HOME"; "$NON" whoami && "$NON" next && "$NON" view TST-1 && "$NON" view TST-2"#,
    );
    assert_eq!(said.code, Some(0), "{said:?}");
    assert_eq!(said.out.lines().next(), folder.to_str());
    assert!(said.out.contains("\"agent-a\" asked"), "{said:?}");
    assert!(said.out.contains("The striped one"), "{said:?}");
    // A new run can read the answer on the issue. Only the shift that asked
    // hears the notice, even though both runs use the same account.
    assert!(said.out.contains("Tomorrow"), "{said:?}");
    assert!(!said.out.contains("Answered: TST-2."), "{said:?}");
    assert!(b.does(&["whoami"]).contains("Answered: TST-2."));
}

#[test]
fn a_run_is_on_the_account_of_its_agent() {
    let team = Team::new();
    let (a, b) = (agent(&team, "agent-a"), agent(&team, "agent-b"));
    let one = on_account(&a, "Claude for a", AiProgram::Claude);
    let two = on_account(&b, "Codex for b", AiProgram::Codex);
    let (one, two) = (one.display().to_string(), two.display().to_string());
    assert_eq!(says(&a, &[], FOLDERS).out, format!("[{one}][]\n"));
    all_over(&a);
    // One that is started inside of that run is on its own agent's, and not on both.
    let inside = b.clone().with("CLAUDE_CONFIG_DIR", &one);
    let said = says(&inside, &[], FOLDERS);
    assert_eq!(
        (said.out, said.err),
        (format!("[][{two}]\n"), String::new())
    );
    all_over(&b);
    // The usual sign-in is wherever the owner has it.
    runs_on(&a, "Claude");
    let theirs = a.clone().with("CLAUDE_CONFIG_DIR", "/elsewhere");
    assert_eq!(says(&theirs, &[], FOLDERS).out, "[/elsewhere][]\n");
}

/// The usual sign-in of a run inside of another is where the owner has it, too, and that isn't in
/// the variable any more: the account of the run around it is.
#[test]
fn a_run_inside_of_another_finds_the_owners_own_folder_again() {
    let team = Team::new();
    let (a, b) = (agent(&team, "agent-a"), agent(&team, "agent-b"));
    let one = on_account(&a, "Codex for a", AiProgram::Codex);
    let non = program();
    let inside = format!(
        "{FOLDERS}; exec '{non}' run --agent '{}' -- /bin/sh -c '{FOLDERS}'",
        team.real("agent-b")
    );
    let outer = a.clone().with("CODEX_HOME", "/of my own/codex");
    let one = one.display();
    let said = says(&outer, &[], &inside);
    assert_eq!(said.out, format!("[][{one}]\n[][/of my own/codex]\n"));
    all_over(&a);
    all_over(&b);
    // Where the owner has none of their own, there is none to come back to.
    assert_eq!(says(&a, &[], &inside).out, format!("[][{one}]\n[][]\n"));
}

/// A token in the owner's shell belongs to one plan, and its program takes it before the
/// sign-in in any folder.
#[test]
fn a_token_of_the_shell_doesnt_go_before_the_account() {
    const TOKENS: &str = "echo \"[$CLAUDE_CODE_OAUTH_TOKEN][$CODEX_ACCESS_TOKEN]\"";
    let team = Team::new();
    let (a, b) = (agent(&team, "agent-a"), agent(&team, "agent-b"));
    on_account(&a, "Claude beside a token", AiProgram::Claude);
    on_account(&b, "Codex beside a token", AiProgram::Codex);
    let [a_shell, b_shell] = [&a, &b].map(|agent| {
        let agent = agent.clone().with("CLAUDE_CODE_OAUTH_TOKEN", "one");
        agent.with("CODEX_ACCESS_TOKEN", "two")
    });
    assert_eq!(says(&a_shell, &[], TOKENS).out, "[][two]\n");
    all_over(&a);
    assert_eq!(says(&b_shell, &[], TOKENS).out, "[one][]\n");
    all_over(&b);
    // The usual sign-in is as the owner's shell has it.
    runs_on(&a, "Claude");
    assert_eq!(says(&a_shell, &[], TOKENS).out, "[one][two]\n");
}

/// The account doesn't fit what was started, and then its folder helps nobody.
#[test]
fn another_program_than_that_of_the_account_is_said() {
    let team = Team::new();
    let a = agent(&team, "agent-a");

    // Our own small programs, by the names that the real ones have.
    let folder = team.server.folder("programs of our own");
    let starts = |name: &str| {
        let path = folder.join(name);
        fs::write(&path, "#!/bin/sh\necho ran\n").unwrap();
        fs::set_permissions(&path, fs::Permissions::from_mode(0o755)).unwrap();
        let said = run(a.command(&["run", "--", path.to_str().unwrap()]), None);
        assert_eq!(
            (said.code, said.out.as_str()),
            (Some(0), "ran\n"),
            "{said:?}"
        );
        all_over(&a);
        said.err
    };
    let expected = "The account of this agent, \"Codex for claude\", is one for Codex. So claude \
                    starts on its usual sign-in.\n";
    for (name, display) in [
        ("claude", "Claude"),
        ("codex", "Codex"),
        ("agy", "Antigravity"),
    ] {
        let said = starts(name);
        assert_eq!(said.lines().count(), if name == "claude" { 2 } else { 1 });
        assert!(
            said.contains(&format!("usual sign-in of {display}")),
            "{said}"
        );
    }
    on_account(&a, "Codex for claude", AiProgram::Codex);
    assert_eq!(starts("claude"), format!("{expected}{PROFILES}"));
    assert_eq!(starts("codex"), "");
    // What a script of the owner's starts isn't known.
    assert_eq!(starts("my-agent"), "");
}

#[test]
fn an_unreadable_crew_number_never_goes_by_name() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let issue = team.issue("One");
    for value in ["1", "nonsense", ""] {
        let bad = a.with("NONLINEAR_CREW", value);
        assert_eq!(bad.ok(&["--agent", "agent-a", "whoami"])["name"], "agent-a");
        let why = bad.fails(1, &["comment", &issue, "Who is this?"]);
        assert!(
            why.contains("crew number") && why.contains("Ask the owner"),
            "{why}"
        );
        let said = says(&bad, &[], "echo ran");
        assert_eq!((said.code, said.out.as_str()), (Some(1), ""), "{said:?}");
        assert!(said.err.contains("Nothing was started."), "{said:?}");
    }
    assert_eq!(a.ok(&["view", &issue])["comments"], json!([]));
}

#[test]
fn a_run_that_lost_its_crew_number_cant_take_the_name_back() {
    let team = Team::new();
    let binding = json!([
        nonlinear_wire::FolderId::of(&team.server.home).unwrap(),
        999999,
        team.real("AGENT-A")
    ]);
    let a = agent(&team, "agent-a").with("NONLINEAR_CREW", &binding.to_string());
    let issue = team.issue("One");
    let why = a.fails(1, &["comment", &issue, "Who is this?"]);
    assert!(why.contains("The crew member that this run began as isn't there any more. It may have been retired. Ask the owner, and carry on with your work until then."), "{why}");
    let said = says(&a, &[], "echo ran");
    assert_eq!((said.code, said.out.as_str()), (Some(1), ""), "{said:?}");
    assert!(said.err.contains("Nothing was started."), "{said:?}");
}

/// It would run on the usual sign-in, which isn't its account, and nobody would see it.
#[test]
fn a_retired_agent_is_started_on_no_account() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    on_account(&a, "Of somebody who retires", AiProgram::Claude);
    let store = &team.server.store;
    let sql = "SELECT id FROM crew WHERE name = ?1";
    let name = team.real("agent-a");
    let id: i64 = store
        .read(|conn| Ok(conn.query_row(sql, [&name], |r| r.get(0))?))
        .unwrap();
    // Retiring through the server takes the key out of the file too.
    let it = json!({ "kind": "crew", "id": id.to_string() });
    team.owner(json!({ "owner": { "trash": [it] } }));
    let said = says(&a, &[], "echo ran");
    assert_eq!((said.code, said.out.as_str()), (Some(2), ""), "{said:?}");
    assert!(said.err.contains("STAND DOWN"), "{said:?}");
    assert!(said.err.contains("Nothing was started."), "{said:?}");
    let help = a.does(&["run", "--help"]);
    assert!(
        help.contains("2 you are retired or already at work in another run"),
        "{help}"
    );
}

#[test]
fn an_account_that_isnt_there_is_said_and_never_swapped_in_silence() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    runs_on(&a, "By hand");
    let said = says(&a, &[], "echo ran");
    assert_eq!(said.out, "ran\n");
    assert!(
        said.err.contains("starts on its usual sign-in") && said.err.contains("> By hand"),
        "{said:?}"
    );
    all_over(&a);
    // It has a folder of its own, and that is gone. Then it would be without its sign-in, or
    // on somebody else's plan.
    let folder = on_account(&a, "Gone", AiProgram::Claude);
    fs::remove_dir(&folder).unwrap();
    let before = sessions(&a, "sessions.id").len();
    let said = says(&a, &[], "echo ran");
    assert_eq!((said.code, said.out.as_str()), (Some(1), ""), "{said:?}");
    assert!(
        said.err.contains("\"Gone\" isn't there") && said.err.contains("Nothing was started."),
        "{said:?}"
    );
    assert_eq!(sessions(&a, "sessions.id").len(), before);
}

#[test]
fn a_server_stopping_before_it_can_send_the_account_doesnt_stop_the_run() {
    let (dir, mut command) = stand_in();
    let _fake = Fake::on(&dir.path().join("home"), |_| {
        Answer::With(503, "Content-Type: text/plain".into(), b"Stopping".to_vec())
    });
    command.args(["run", "--", "/bin/echo", "started"]);
    let said = run(command, None);
    assert_eq!(said.out, "started\n", "{said:?}");
    assert!(said.err.contains("usual sign-in"));
}

#[test]
fn an_unreadable_reply_about_the_account_stops_the_run() {
    let (dir, mut command) = stand_in();
    let _fake = Fake::on(&dir.path().join("home"), |_| {
        Answer::With(200, "X: y".into(), b"{".to_vec())
    });
    command.args(["run", "--", "/bin/echo", "started"]);
    let said = run(command, None);
    assert_eq!((said.code, said.out.as_str()), (Some(1), ""), "{said:?}");
    assert!(said.err.contains("can't read") && said.err.contains("Nothing was started."));
}

/// Signing on without starting the program would keep the next run out.
#[test]
fn an_answer_about_the_account_that_isnt_known_signs_nobody_on() {
    let (dir, mut command) = stand_in();
    let mut help = again(&command);
    help.args(["run", "--help"]);
    assert!(run(help, None).out.contains("can't read the account"));
    let fake = Fake::on(&dir.path().join("home"), |_| {
        Answer::ok(json!({ "another": "version" }))
    });
    command.args(["run", "--", "/bin/sh", "-c", "echo started"]);
    let said = run(command, None);
    assert_eq!((said.code, said.out.as_str()), (Some(1), ""), "{said:?}");
    assert!(said.err.contains("matching versions") && said.err.contains("Nothing started."));
    let ops: Vec<Value> = fake
        .asked()
        .iter()
        .map(|seen| seen.json()["op"].clone())
        .collect();
    assert_eq!(ops, [json!("runs_on")]);
}

#[test]
fn a_run_that_is_only_just_over_is_waited_for() {
    let (dir, mut command) = stand_in();
    let signs_on = |seen: &Seen| seen.json()["op"].get("sign_on").is_some();
    let mut times = 0;
    let fake = Fake::on(&dir.path().join("home"), move |seen| {
        if seen.json()["op"] == "runs_on" {
            return no_account();
        }
        times += i32::from(signs_on(seen));
        if !signs_on(seen) || times > 2 {
            return Answer::ok(json!("session-1"));
        }
        // The companion of the last one hasn't said yet that it is over.
        let detail = json!({ "same_place": true, "started_this": false });
        let no = json!({ "stand_down": "name_in_use", "message": "In use.", "detail": detail,
                         "notice": null });
        Answer::Json(409, no)
    });
    command
        .env("NON_TEST_LONGEST", "60")
        .env("NON_TEST_BEFORE", "60")
        .args(["run", "--", "/bin/sh", "-c", "exit 6"]);
    let said = run(command, None);
    assert_eq!((said.code, said.err.as_str()), (Some(6), ""), "{said:?}");
    let asked = fake.asked();
    assert_eq!(asked.iter().filter(|seen| signs_on(seen)).count(), 3);
    for call in asked {
        assert_eq!(call.json()["is_read"], false);
    }
}

/// The same command in a shell that does something first.
fn in_a_shell(before: &str, real: &Command) -> Command {
    let mut shell = Command::new("/bin/sh");
    like(&mut shell, real);
    shell
        .args(["-c", &format!(r#"{before}; exec "$0" "$@""#)])
        .arg(real.get_program())
        .args(real.get_args());
    shell
}

#[test]
fn a_companion_holds_on_to_nothing_that_was_open() {
    let (dir, mut command) = stand_in();
    let stop = dir.path().join("stop");
    // The program lets go of a third handle and goes on, for a minute at most.
    let text = format!(
        r#"exec 3>&-; exec perl -e 'alarm 60; select(undef, undef, undef, 0.02) until -e "{}"'"#,
        stop.display()
    );
    command.args(["run", "--", "/bin/sh", "-c", &text]);
    let shell = in_a_shell("exec 3>&1 >/dev/null", &command)
        .stderr(Stdio::null())
        .spawn();
    let mut running = Running(shell.unwrap());
    // Whoever reads there gets to the end of it once nobody has it any more.
    let mut all = Vec::new();
    let mut third = running.0.stdout.take().unwrap();
    third.read_to_end(&mut all).unwrap();
    assert!(all.is_empty());
    assert!(running.0.try_wait().unwrap().is_none(), "it has ended");
    fs::write(&stop, "").unwrap();
    assert!(running.0.wait().unwrap().success());
}

/// Starts the companion of a process by hand, so that it says something more often.
fn follows(mut command: Command, pid: u32, follow: &Value) -> Running {
    let child = command
        .args(["_follow", &pid.to_string()])
        .stdin(Stdio::piped())
        .spawn();
    let mut child = Running(child.unwrap());
    let mut stdin = child.0.stdin.take().unwrap();
    stdin.write_all(follow.to_string().as_bytes()).unwrap();
    drop(stdin);
    let mut ready = [0; 6];
    child
        .0
        .stdout
        .as_mut()
        .unwrap()
        .read_exact(&mut ready)
        .unwrap();
    assert_eq!(&ready, b"ready\n");
    child
}

#[test]
fn a_companion_says_that_it_is_ready_only_once_it_follows_somebody() {
    // Or nobody would ever hear of the end of a program that was very quick.
    let mut over = Command::new("/usr/bin/true").spawn().unwrap();
    let pid = over.id().to_string();
    over.wait().unwrap();
    let (dir, mut command) = stand_in();
    let place = json!({ "program": "true", "folder": dir.path(), "session": "run-1" });
    let follow = json!({ "name": "agent-a", "place": place, "signed_on": true, "every": 1000 });
    command.args(["_follow", &pid]);
    let said = run(command, Some(follow.to_string().as_bytes()));
    assert_eq!((said.code, said.out.as_str()), (Some(1), ""), "{said:?}");
}

/// Its surroundings are empty, so it finds no data folder by itself. And it mustn't look
/// for one: the copy that comes with the app would take the usual folder of the account,
/// whatever `non run` used. So each of the two processes is told, and one that isn't
/// follows nobody.
#[test]
fn a_companion_that_is_told_no_data_folder_follows_nobody() {
    let program = Running(Command::new("sleep").arg("600").spawn().unwrap());
    let pid = program.0.id().to_string();
    // A computer can hold up the first start of a program that was just built for a long
    // time, most of all when many new programs start at once. Nothing here is about that.
    to_start();
    for words in [&["_follow", &pid][..], &["_follow", "apart", &pid]] {
        let (dir, mut command) = stand_in();
        let place = json!({ "program": "sleep", "folder": dir.path(), "session": "run-1" });
        let follow = json!({ "name": "agent-a", "place": place, "signed_on": true, "every": 1000 });
        command.env_remove("NONLINEAR_HOME").args(words);
        let mut child = Running(command.stdin(Stdio::piped()).spawn().unwrap());
        let mut stdin = child.0.stdin.take().unwrap();
        // It may have ended before it could be told anything.
        let _ = stdin.write_all(follow.to_string().as_bytes());
        drop(stdin);
        // The program goes on, and this has ended all the same. One that followed it would
        // go on for as long as the program does, which is ten minutes.
        let since = Instant::now();
        let code = loop {
            if let Some(status) = child.0.try_wait().unwrap() {
                break status.code();
            }
            assert!(since.elapsed() < LONG, "{words:?}: it goes on");
            thread::sleep(Duration::from_millis(5));
        };
        let mut said = String::new();
        let mut out = child.0.stdout.take().unwrap();
        out.read_to_string(&mut said).unwrap();
        assert_eq!((code, said.as_str()), (Some(1), ""), "{words:?}");
        // Nobody was left behind who follows it.
        let followers = Command::new("/usr/bin/pgrep")
            .args(["-f", &format!("_follow {pid}$")])
            .output()
            .unwrap();
        assert_eq!(String::from_utf8_lossy(&followers.stdout), "", "{words:?}");
    }
}

/// The processes that a companion has said its program is, one after the other.
fn named_in(fake: &Fake) -> Vec<Value> {
    let asked = fake.asked();
    let all = asked.iter().filter_map(|seen| {
        let op = seen.json()["op"].get("runs_as").cloned();
        op.map(|op| op["process"].clone())
    });
    all.collect()
}

/// What a companion has said besides that. It looks for the process beside everything else, so
/// nobody can say at which place that word comes, and it may even be behind the end.
fn besides_names(fake: &Fake) -> Vec<Seen> {
    let mut asked = fake.asked();
    asked.retain(|seen| seen.json()["op"].get("runs_as").is_none());
    asked
}

/// How often a companion has said that its program runs.
fn runs_in(fake: &Fake) -> usize {
    let asked = fake.asked();
    let is_it = |seen: &&Seen| seen.json()["op"] == json!({ "run": "running" });
    asked.iter().filter(is_it).count()
}

/// The server can be too busy to look, or not be there. So the companion says it until it is
/// noted, and not after that.
#[test]
fn a_companion_says_which_process_its_program_is_until_that_is_noted() {
    let (dir, command) = stand_in();
    let mut answers = [false, false, true].into_iter();
    let fake = Fake::on(
        &dir.path().join("home"),
        move |seen| match seen.json()["op"].get("runs_as") {
            Some(_) => Answer::ok(json!(answers.next().unwrap_or(true))),
            None => Answer::ok(json!({ "known": true, "issues": [] })),
        },
    );
    let program = Running(Command::new("sleep").arg("600").spawn().unwrap());
    let place = json!({ "program": "sleep", "folder": dir.path(), "session": "run-1" });
    let follow = json!({ "key": "key", "place": place, "signed_on": true, "every": 20 });
    let _companion = follows(command, program.0.id(), &follow);
    until("it to be noted", || named_in(&fake).len() == 3);
    let before = runs_in(&fake);
    until("some more words", || runs_in(&fake) >= before + 5);
    let named = named_in(&fake);
    let process = Process::find(program.0.id()).unwrap();
    assert_eq!(named, vec![json!(process); 3]);
}

/// A Mac can stand still for some seconds, and then the server can't check it just then. The
/// companion doesn't wait for its next minute: Nonlinear could be closed by then, and never know.
#[test]
fn a_companion_soon_says_again_which_process_it_is() {
    let (dir, command) = stand_in();
    let mut answers = [false, false, true].into_iter();
    let fake = Fake::on(&dir.path().join("home"), move |_| {
        Answer::ok(json!(answers.next().unwrap_or(true)))
    });
    let program = Running(Command::new("sleep").arg("600").spawn().unwrap());
    let place = json!({ "program": "sleep", "folder": dir.path(), "session": "run-1" });
    // As in earnest.
    let follow = json!({ "key": "key", "place": place, "signed_on": true, "every": 60_000 });
    let _companion = follows(command, program.0.id(), &follow);
    until("it to be noted", || named_in(&fake).len() == 3);
}

/// Then the server has that in its log, and goes by what the companion says each minute.
#[test]
fn a_companion_that_cant_find_the_process_says_so_once_and_goes_on() {
    let (dir, mut command) = stand_in();
    let fake = Fake::on(&dir.path().join("home"), |_| Answer::ok(json!(false)));
    let program = Running(Command::new("sleep").arg("600").spawn().unwrap());
    let place = json!({ "program": "sleep", "folder": dir.path(), "session": "run-1" });
    let follow = json!({ "key": "key", "place": place, "signed_on": true, "every": 20 });
    command.env("NON_TEST_NO_PROCESS", "1");
    let _companion = follows(command, program.0.id(), &follow);
    until("it to say so", || !named_in(&fake).is_empty());
    let before = runs_in(&fake);
    until("some more words", || runs_in(&fake) >= before + 5);
    assert_eq!(named_in(&fake), [Value::Null]);
}

#[test]
fn a_companion_started_before_its_key_exists_signs_on_by_number() {
    let (dir, command) = stand_in();
    let home = dir.path().join("home");
    fs::rename(home.join("keys.json"), home.join("before")).unwrap();
    fs::write(home.join("nonlinear.lock"), "").unwrap();
    let folder = nonlinear_wire::FolderId::of(&home).unwrap();
    let mut program = Running(Command::new("sleep").arg("600").spawn().unwrap());
    let follow = json!({
        "crew":[folder, 1, "AGENT-A"], "folder":folder, "signed_on":false, "every":20,
        "place":{"program":"sleep", "folder":dir.path(), "session":"run-1"},
    });
    let mut companion = follows(command, program.0.id(), &follow);
    let keys = json!({"crew:1":"AGENT-B","AGENT-B":"first","crew:2":"AGENT-A","AGENT-A":"other"});
    fs::write(home.join("keys.json"), keys.to_string()).unwrap();
    let fake = Fake::on(&home, |_| Answer::ok(Value::Null));
    until("a late sign-on, and which process it is", || {
        !named_in(&fake).is_empty()
    });
    fs::write(home.join("keys.json"), "{}").unwrap();
    program.0.kill().unwrap();
    program.0.wait().unwrap();
    assert!(companion.0.wait().unwrap().success());
    let asked = fake.asked();
    assert_eq!(asked[0].json()["op"]["sign_on"]["wrapped"], true);
    assert_eq!(named_in(&fake)[0]["pid"], program.0.id());
    assert!(
        asked
            .iter()
            .all(|s| s.header("authorization") == Some("Bearer first"))
    );
}

#[test]
fn a_companion_without_a_key_never_borrows_one_by_name() {
    let (dir, command) = stand_in();
    let home = dir.path().join("home");
    let fake = Fake::on(&home, |_| Answer::ok(json!({"known": false, "issues": []})));
    let mut program = Running(Command::new("sleep").arg("600").spawn().unwrap());
    let place = json!({"program": "sleep", "folder": dir.path(), "session": "run-1"});
    let follow = json!({"name": "agent-a", "place": place, "signed_on": false, "every": 20});
    let mut companion = follows(command, program.0.id(), &follow);
    program.0.kill().unwrap();
    program.0.wait().unwrap();
    assert!(companion.0.wait().unwrap().success());
    assert!(fake.asked().is_empty());
}

#[test]
fn a_companion_never_sends_its_key_to_a_replacement_data_folder() {
    let (dir, command) = stand_in();
    let home = dir.path().join("home");
    let first = Fake::on(&home, |_| Answer::ok(Value::Null));
    let mut program = Running(Command::new("sleep").arg("600").spawn().unwrap());
    let place = json!({"program":"sleep", "folder":dir.path(), "session":"run-1"});
    let follow = json!({
        "name":"agent-a", "key":"key", "folder":first.file.folder, "place":place,
        "signed_on":true, "every":20,
    });
    let mut companion = follows(command, program.0.id(), &follow);
    until("a report", || !first.asked().is_empty());
    fs::rename(&home, dir.path().join("before")).unwrap();
    fs::create_dir(&home).unwrap();
    let back = Fake::on(&home, |_| Answer::ok(Value::Null));
    program.0.kill().unwrap();
    program.0.wait().unwrap();
    assert!(companion.0.wait().unwrap().success());
    assert!(back.asked().is_empty());
}

#[test]
fn a_late_sign_on_keeps_the_folder_the_program_started_in() {
    let (dir, command) = stand_in();
    let fake = Fake::on(&dir.path().join("home"), |_| Answer::ok(Value::Null));
    let mut program = Running(Command::new("sleep").arg("600").spawn().unwrap());
    let settings = json!({"folder":"/accounts/second"});
    let follow = json!({
        "key":"key", "folder":fake.file.folder, "signed_on":false, "every":20,
        "place":{"program":"sleep", "folder":dir.path(), "session":"run-1", "settings":settings},
    });
    let mut companion = follows(command, program.0.id(), &follow);
    until("a late sign-on", || !fake.asked().is_empty());
    program.0.kill().unwrap();
    program.0.wait().unwrap();
    assert!(companion.0.wait().unwrap().success());
    let asked = besides_names(&fake);
    let on = asked[0].json();
    assert_eq!(on["op"]["sign_on"]["wrapped"], true);
    assert_eq!(on["place"]["settings"], settings);
    assert!(asked.iter().all(|call| call.json()["is_read"] == false));
    let last = asked.last().unwrap().json();
    assert_eq!(last["op"]["run"], "ended");
    assert!(last["place"].get("settings").is_none());
}

#[test]
fn a_sign_goes_out_for_as_long_as_the_program_runs() {
    let (dir, command) = stand_in();
    let (home, work) = (dir.path().join("home"), dir.path().join("work"));
    // Closed at first, so nobody could sign on.
    let mut program = Running(Command::new("sleep").arg("600").spawn().unwrap());
    let place = json!({ "program": "sleep", "folder": work, "session": "run-1" });
    let follow = json!({
        "name": "agent-a", "key": "key", "place": place, "signed_on": false, "every": 20,
    });
    let mut companion = follows(command, program.0.id(), &follow);
    // It has no terminal, and so can't keep one open or be asked about there.
    let its = Pid::from_raw(companion.0.id().try_into().unwrap());
    assert_eq!(getsid(Some(its)).unwrap(), its);
    thread::sleep(Duration::from_millis(100));
    let mut first = true;
    let fake = Fake::on(&home, move |_| {
        if first {
            first = false;
            return Answer::Json(503, json!({"message":"Try later.","detail":null}));
        }
        Answer::ok(json!({ "known": true, "issues": [] }))
    });
    let ops = || -> Vec<Value> {
        let asked = besides_names(&fake);
        asked.iter().map(|seen| seen.json()["op"].clone()).collect()
    };
    until("it says so again and again", || ops().len() >= 4);
    // It signed on late, and then its agent got a new name.
    fs::write(
        home.join("keys.json"),
        json!({ "AGENT-B": "key" }).to_string(),
    )
    .unwrap();
    let before = ops().len();
    until("more signs of life after a new name", || {
        ops().len() >= before + 3
    });
    program.0.kill().unwrap();
    program.0.wait().unwrap();
    assert!(companion.0.wait().unwrap().success());
    let ops = ops();
    // It signs on as soon as it can, says that it runs, and says once that it is over.
    assert_eq!(fake.asked()[0].json()["place"]["settings"], "usual");
    let on = json!({ "hooked": false, "wrapped": true, "take_over": false });
    assert_eq!(ops[0], json!({ "sign_on": on }));
    assert_eq!(ops[1], ops[0]);
    let (last, between) = ops[2..].split_last().unwrap();
    assert!(
        between.iter().all(|op| *op == json!({ "run": "running" })),
        "{ops:?}"
    );
    assert_eq!(*last, json!({ "run": "ended" }));
    for seen in fake.asked() {
        assert_eq!(seen.json()["place"]["session"], "run-1");
        if seen.json()["op"].get("run").is_some() {
            assert!(seen.json()["place"].get("settings").is_none());
        }
        assert_eq!(seen.header("authorization"), Some("Bearer key"));
    }
}

#[test]
fn without_its_companion_the_program_runs_and_nobody_is_told_that_it_does() {
    // Then `non run` says itself that the run is over, and has about a second for that. On
    // a busy computer the second can run out, so it is tried again then, with a new run
    // each time. One that never says it is found out every time.
    let mut tried = Vec::new();
    while tried.len() < 5 {
        let team = Team::new();
        let a = agent(&team, "agent-a");
        let shell = without_companion(&script(&a, &[], "exit 7"));
        let said = run(shell, None);
        assert_eq!(said.code, Some(7), "{said:?}");
        let first = "Nonlinear won't notice when this program ends";
        assert!(said.err.starts_with(first), "{said:?}");
        let left = sessions(&a, "ended_at IS NOT NULL, wrapped");
        if left == [json!([1, 0])] {
            return;
        }
        tried.push(left);
    }
    panic!("nobody was told that the run is over: {tried:?}");
}

/// Then `non run` says itself that the run is over, and the program waits until that is
/// said. A server that takes the call and never answers holds the program up for about a
/// second, and not for as long as the companion would wait, which nobody waits for.
#[test]
fn without_its_companion_a_server_that_never_answers_holds_the_program_up_only_briefly() {
    let (dir, mut command) = stand_in();
    // Signing on is answered. That the run is over is taken, and no answer ever comes.
    let fake = Fake::on(&dir.path().join("home"), |seen| match &seen.json()["op"] {
        op if op == "runs_on" => no_account(),
        op if op["run"].is_null() => Answer::ok(json!({ "known": true, "issues": [] })),
        _ => Answer::Silence,
    });
    command.args(["run", "--", "/bin/sh", "-c", "exit 7"]);
    let shell = without_companion(&command);
    // Starting `non` at all takes a while on a busy computer, and far longer the first time
    // after it was built. That is no waiting for an answer.
    let most = Duration::from_secs(5) + 2 * to_start();
    let since = Instant::now();
    let said = run(shell, None);
    let took = since.elapsed();
    assert_eq!(said.code, Some(7), "{said:?}");
    let first = "Nonlinear won't notice when this program ends";
    assert!(said.err.starts_with(first), "{said:?}");
    let asked = fake.asked();
    let ops: Vec<Value> = asked.iter().map(|seen| seen.json()["op"].clone()).collect();
    let on = json!({ "hooked": false, "wrapped": true, "take_over": false });
    let expected = [
        json!("runs_on"),
        json!({ "sign_on": on }),
        json!({ "run": "ended" }),
    ];
    assert_eq!(ops, expected);
    assert!(took < most, "it was held up for {took:?}");
}

#[test]
fn a_program_that_waits_for_all_its_children_comes_to_an_end() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    // If it waited for ever, it would be ended after a minute.
    let waits = "alarm 60; my $kid = fork; exit 3 if !$kid; 1 while wait != -1; \
                 print qq(all gone\\n);";
    let said = a.non(&["run", "--", "/usr/bin/perl", "-e", waits]);
    let whole = Said {
        code: Some(0),
        out: "all gone\n".into(),
        err: String::new(),
    };
    assert_eq!(said, whole);
    all_over(&a);
}

#[test]
fn standard_input_is_empty_unless_it_is_asked_for() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    // One that stays open would keep some programs waiting for ever. This one is ended
    // after a minute then.
    let mut child = script(
        &a,
        &[],
        "exec perl -e 'alarm 60; print <STDIN>, qq(done\\n)'",
    )
    .stdin(Stdio::piped())
    .spawn()
    .unwrap();
    let open = child.stdin.take();
    let mut out = String::new();
    child
        .stdout
        .take()
        .unwrap()
        .read_to_string(&mut out)
        .unwrap();
    assert_eq!(out, "done\n");
    assert!(child.wait().unwrap().success());
    drop(open);
    let said = run(script(&a, &["--stdin"], "cat; echo done"), Some(b"hello\n"));
    assert_eq!((said.code, said.out.as_str()), (Some(0), "hello\ndone\n"));
    all_over(&a);
}

#[test]
fn a_pipe_that_nobody_reads_ends_what_the_program_starts() {
    // `non` itself isn't stopped by that, and a program must not inherit it.
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let said = says(&a, &[], "yes | head -n 1");
    let whole = Said {
        code: Some(0),
        out: "y\n".into(),
        err: String::new(),
    };
    assert_eq!(said, whole);
    all_over(&a);
}

/// Runs `command` so that starting the companion fails. On a Mac `ulimit -u 1` stops forks
/// without stopping threads; on Linux `RLIMIT_NPROC` caps threads too (and `dash` has no `-u`),
/// so debug builds honor `NON_TEST_NO_FOLLOW`.
fn without_companion(real: &Command) -> Command {
    #[cfg(target_os = "macos")]
    {
        in_a_shell("ulimit -u 1", real)
    }
    #[cfg(not(target_os = "macos"))]
    {
        let mut command = again(real);
        command.env("NON_TEST_NO_FOLLOW", "1");
        command
    }
}

/// Whether a test can have a terminal. A sandbox may refuse it, and then there is
/// nothing to try. Where the checks are run, there has to be one.
fn there_are_terminals() -> bool {
    let mut probe = Command::new("/usr/bin/script");
    #[cfg(target_os = "macos")]
    probe.args(["-q", "/dev/null", "/usr/bin/true"]);
    #[cfg(not(target_os = "macos"))]
    probe.args(["-q", "-e", "-c", "/usr/bin/true", "/dev/null"]);
    let tried = probe.stdin(Stdio::null()).output().unwrap();
    let why = String::from_utf8_lossy(&tried.stderr).into_owned();
    let refused = why.contains("openpty: Operation not permitted")
        || why.contains("failed to create pseudo-terminal");
    assert!(!refused || std::env::var_os("CI").is_none(), "{why}");
    if refused {
        eprintln!("SKIPPED: nothing gets a terminal here. Run this outside of the sandbox.");
    }
    !refused
}

/// Runs a command in a terminal of its own. What is typed goes in as it is. If the test
/// ends, the terminal is closed, and that ends what runs in it.
fn in_a_terminal(agent: &Agent, text: &str) -> (Running, std::process::ChildStdin) {
    let real = script(agent, &[], text);
    let mut terminal = Command::new("/usr/bin/script");
    like(&mut terminal, &real);
    #[cfg(target_os = "macos")]
    {
        terminal
            .args(["-q", "/dev/null"])
            .arg(real.get_program())
            .args(real.get_args());
    }
    #[cfg(not(target_os = "macos"))]
    {
        let word =
            |w: &std::ffi::OsStr| format!("'{}'", w.to_str().unwrap().replace('\'', "'\\''"));
        let cmd = std::iter::once(real.get_program())
            .chain(real.get_args())
            .map(word)
            .collect::<Vec<_>>()
            .join(" ");
        terminal.args(["-q", "-e", "-c", &format!("exec {cmd}"), "/dev/null"]);
    }
    let child = terminal.stdin(Stdio::piped()).spawn();
    let mut child = Running(child.unwrap());
    let keys = child.0.stdin.take().unwrap();
    (child, keys)
}

fn is_gone(pid: i32) -> bool {
    kill(Pid::from_raw(pid), None).is_err()
}

/// Whatever a test starts goes with it, also if the test fails.
#[test]
fn a_test_that_fails_leaves_nothing_running() {
    if !there_are_terminals() {
        return;
    }
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let ready = a.folder.join("ready");
    let text = format!(
        "echo $$ > '{}'; while true; do sleep 0.02; done",
        ready.display()
    );
    let failed = catch_unwind(AssertUnwindSafe(|| {
        let _running = in_a_terminal(&a, &text);
        written(&ready);
        panic!("This one is meant to fail.");
    }));
    assert!(failed.is_err());
    let pid = written(&ready).trim().parse().unwrap();
    until("it is gone", || is_gone(pid));
    all_over(&a);
    // If it is stopped hard, what it has started ends by itself.
    let said = says(&a, &[], "exec perl -e 'print alarm 0'");
    let left: u32 = said.out.parse().unwrap();
    assert!((1..=LONGEST).contains(&left), "{said:?}");
    all_over(&a);
}

#[test]
fn a_program_has_the_terminal_to_itself() {
    if !there_are_terminals() {
        return;
    }
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let (log, ready) = (a.folder.join("log"), a.folder.join("ready"));
    // It asks for something without showing it, straight from the terminal, as programs
    // do for a password. Then it reads single keys, as one does that fills the screen.
    let text = format!(
        r#"test -t 0 && test -t 1 && test -t 2 && echo terminal > '{log}'
           stty -echo < /dev/tty; echo one > '{ready}'
           read -r word < /dev/tty; echo "word $word" >> '{log}'
           stty raw < /dev/tty; echo two > '{ready}'
           key=$(dd bs=1 count=1 2>/dev/null); echo "key $key" >> '{log}'
           stty sane < /dev/tty
           trap 'echo INT >> "{log}"' INT; echo three > '{ready}'
           while ! test -e '{log}.stop'; do sleep 0.02; done
           echo end >> '{log}'; exit 5"#,
        log = log.display(),
        ready = ready.display()
    );
    let (mut child, mut keys) = in_a_terminal(&a, &text);
    let is_at = |step: &str| {
        until(step, || {
            fs::read_to_string(&ready).is_ok_and(|at| at == step)
        })
    };
    is_at("one\n");
    keys.write_all(b"open sesame\n").unwrap();
    is_at("two\n");
    keys.write_all(b"q").unwrap();
    is_at("three\n");
    // Ctrl-C, which a terminal sends to everything in front of it.
    keys.write_all(b"\x03").unwrap();
    let so_far = "terminal\nword open sesame\nkey q\nINT\n";
    until("Ctrl-C", || fs::read_to_string(&log).unwrap() == so_far);
    fs::write(a.folder.join("log.stop"), "").unwrap();
    let status = child.0.wait().unwrap();
    assert_eq!(fs::read_to_string(&log).unwrap(), format!("{so_far}end\n"));
    assert_eq!(status.code(), Some(5));
    all_over(&a);
}

#[test]
fn a_terminal_that_is_closed_takes_the_program_with_it() {
    if !there_are_terminals() {
        return;
    }
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let ready = a.folder.join("ready");
    let text = format!("echo $$ > '{}'; exec sleep 600", ready.display());
    let (mut child, _keys) = in_a_terminal(&a, &text);
    let pid = written(&ready).trim().parse().unwrap();
    child.0.kill().unwrap();
    child.0.wait().unwrap();
    until("it is gone", || is_gone(pid));
    // Its companion wasn't in front of the terminal, and could still say so.
    all_over(&a);
}

#[test]
fn the_wrapper_alone_identifies_work_when_commands_name_no_program_run() {
    for inner in [false, true] {
        let team = Team::new();
        let a = agent(&team, "agent-a");
        let _b = agent(&team, "agent-b");
        let id = team.issue("One");
        let non = env!("CARGO_BIN_EXE_non");
        for name in ["one", "two"] {
            let start = codex(&team.run(name)).starts(&a.folder, "startup");
            fs::write(a.folder.join(name), start.to_string()).unwrap();
        }
        // Only the hooks name the program's own run. A second program has
        // a start of its own, even though it inherited the wrapper's name.
        let second = if inner {
            format!("NONLINEAR_AGENT=agent-b '{non}' hook --program codex < two")
        } else {
            String::new()
        };
        let script = format!(
            "set -e
             '{non}' hook --program codex < one
             '{non}' claim {id}
             '{non}' done {id} Built.
             {second}
             '{non}' --agent agent-b sign-on
             '{non}' --agent agent-b claim {id}
             '{non}' --agent agent-b check {id} --pass Seen."
        );
        let said = says(&a.with("TMPDIR", a.folder.to_str().unwrap()), &[], &script);
        assert_eq!((said.code, said.err.as_str()), (Some(0), ""), "{said:?}");
        assert!(said.out.contains("on shift there"), "{said:?}");
        assert_eq!(
            said.out.contains("the owner must approve it"),
            !inner,
            "{said:?}"
        );
        assert_eq!(
            said.out.contains("A passing review still needs"),
            !inner,
            "{said:?}"
        );
        assert_eq!(
            said.out.contains("passed review and is done"),
            inner,
            "{said:?}"
        );
    }
}

#[test]
fn a_hook_inside_goes_with_the_run_around_it() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let start = claude("run-1").starts(&a.folder, "startup").to_string();
    fs::write(a.folder.join("start.json"), start).unwrap();
    let text = format!("'{}' hook --program claude < start.json", program());
    let said = says(&a.with("TMPDIR", a.folder.to_str().unwrap()), &[], &text);
    assert_eq!((said.code, said.err.as_str()), (Some(0), ""));
    let answer: Value = serde_json::from_str(&said.out).unwrap();
    let context = &answer["hookSpecificOutput"]["additionalContext"];
    assert!(
        context.as_str().unwrap().contains("on shift there"),
        "{said:?}"
    );
    all_over(&a);
    let started = "SELECT count(*) FROM events WHERE kind = 'session.start' AND actor =
                   (SELECT 'crew:' || id FROM crew WHERE name = ?1)";
    let name = team.real("agent-a");
    let count: i64 = team
        .server
        .store
        .read(|c| Ok(c.query_row(started, [&name], |r| r.get(0))?))
        .unwrap();
    assert_eq!(count, 1);
}

/// A script of the test's own, which is only called like a program whose commands name
/// their run. It writes a file when it was started.
fn called_claude(agent: &Agent) -> (String, std::path::PathBuf) {
    let bin = agent.folder.join("bin");
    fs::create_dir_all(&bin).unwrap();
    let (script, mark) = (bin.join("claude"), agent.folder.join("started.txt"));
    let text = format!("#!/bin/sh\nprintf started > '{}'\n", mark.display());
    fs::write(&script, text).unwrap();
    fs::set_permissions(&script, fs::Permissions::from_mode(0o755)).unwrap();
    (script.to_str().unwrap().to_owned(), mark)
}

/// What a hook of Claude Code says, as the agent that it is a hook of.
fn hook_of(agent: &Agent, event: &Value) {
    let agent = agent.with("TMPDIR", agent.folder.to_str().unwrap());
    let words = ["hook", "--program", "claude"];
    let said = agent.non_with(&words, Some(event.to_string().as_bytes()));
    assert_eq!((said.code, said.err.as_str()), (Some(0), ""), "{event}");
}

/// A run has ended and left an issue for the next one here. Then somebody looks at it by
/// hand. That command doesn't say which run it came from, and it only looks, so it
/// changes nothing: nobody is on shift by it, and the next program is started and goes on
/// with the issue. Also one whose own commands always name their run.
#[test]
fn a_look_by_hand_keeps_nobody_from_starting_where_a_run_has_ended() {
    let team = Team::new();
    let a = agent(&team, "agent-a").with("NON_TEST_BEFORE", "1");
    runs_on(&a, "Claude");
    let id = team.issue("One");
    let first = a.with("CLAUDE_CODE_SESSION_ID", "run-1");
    hook_of(&first, &claude("run-1").starts(&a.folder, "startup"));
    first.does(&["claim", &id]);
    hook_of(&first, &claude("run-1").ends(&a.folder, "other"));
    // Who it is, that its run has ended and when it was last heard from stay as they are.
    let as_it_is = "external_id, run_ended_at IS NULL, last_heard, hooked, wrapped, by_itself";
    let before = sessions(&a, as_it_is);
    for words in [&["view", &id][..], &["mine"], &["whoami"], &["brief", &id]] {
        a.does(words);
    }
    assert_eq!(sessions(&a, as_it_is), before);
    let (script, mark) = called_claude(&a);
    let said = a.non(&["run", "--", &script, "-p", "Take the next issue"]);
    assert_eq!(
        (said.code, said.err.as_str()),
        (Some(0), PROFILES),
        "{said:?}"
    );
    assert!(mark.exists());
    all_over(&a);
    // It is the same session all along, and it still has the issue for whoever is next.
    assert_eq!(sessions(&a, "run_ended_at IS NULL").len(), 1);
    assert_eq!(who_has(&a, &id)["crew"], "agent-a");
}

/// The same with something unread: the owner has answered the agent's question since its
/// run ended. A look by hand prints that, and `non` then says by itself that it was read.
/// That says as little about who is there as the look that it came with, so the next
/// program still starts.
#[test]
fn a_look_that_prints_something_unread_keeps_nobody_from_starting_either() {
    let team = Team::new();
    let a = agent(&team, "agent-a").with("NON_TEST_BEFORE", "1");
    runs_on(&a, "Claude");
    let id = team.issue("One");
    let first = a.with("CLAUDE_CODE_SESSION_ID", "run-1");
    hook_of(&first, &claude("run-1").starts(&a.folder, "startup"));
    first.does(&["claim", &id]);
    let ask = first.ok(&["ask", &id, "Which?"]);
    hook_of(&first, &claude("run-1").ends(&a.folder, "other"));
    team.owner(json!({ "owner": { "answer": { "ask": ask, "answer": "This" } } }));
    let as_it_is = "external_id, run_ended_at IS NULL, last_heard, hooked, wrapped, by_itself";
    let before = sessions(&a, as_it_is);
    // The answer is told with the first look, and no more once it was said that it was
    // read.
    let answered = format!("Answered: {id}.");
    assert!(a.does(&["view", &id]).contains(&answered));
    until_read(|| a.does(&["mine"]).contains(&answered));
    assert_eq!(sessions(&a, as_it_is), before);
    let (script, mark) = called_claude(&a);
    let said = a.non(&["run", "--", &script, "-p", "Take the next issue"]);
    assert_eq!(
        (said.code, said.err.as_str()),
        (Some(0), PROFILES),
        "{said:?}"
    );
    assert!(mark.exists());
    all_over(&a);
    assert_eq!(sessions(&a, "run_ended_at IS NULL").len(), 1);
    assert_eq!(who_has(&a, &id)["crew"], "agent-a");
}

/// Signing off lets the crew go on, while the program itself may still write in the folder.
#[test]
fn a_run_holds_the_account_until_the_program_itself_closes() {
    holds_until_closed("Still open", |_| ());
}

#[test]
fn a_companion_is_heard_after_a_new_name() {
    holds_until_closed("Renamed", |a| {
        let id = sessions(a, "crew_id")[0][0].clone();
        a.team
            .owner(json!({"owner": {"rename_crew": {"id": id, "name": "agent-b"}}}));
    });
}

#[test]
fn a_companion_is_heard_after_retirement() {
    holds_until_closed("Retired", |a| {
        let id = sessions(a, "crew_id")[0][0].to_string();
        a.team
            .owner(json!({"owner": {"trash": [{"kind": "crew", "id": id}]}}));
        let again = says(a, &[], "echo ran");
        assert_eq!((again.code, again.out.as_str()), (Some(2), ""), "{again:?}");
        assert!(again.err.contains("STAND DOWN"), "{again:?}");
    });
}

fn holds_until_closed(label: &str, change: impl FnOnce(&Agent)) {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let folder = on_account(&a, label, AiProgram::Claude);
    let non = program();
    let text = format!(r#"'{non}' sign-off && echo done > signed-off && read -r finish"#);
    let mut child = Running(
        script(&a, &["--stdin"], &text)
            .stdin(Stdio::piped())
            .spawn()
            .unwrap(),
    );
    assert_eq!(written(&a.folder.join("signed-off")), "done\n");
    let store = &team.server.store;
    let account = store
        .accounts()
        .unwrap()
        .into_iter()
        .find(|one| one.label == label)
        .unwrap()
        .which();
    let held = || {
        store
            .at_work_on()
            .unwrap()
            .into_iter()
            .any(|(on, who)| on == account && !who.on_shift)
    };
    assert!(held());
    change(&a);
    assert!(held());
    assert!(folder.is_dir());
    writeln!(child.0.stdin.take().unwrap(), "done").unwrap();
    assert!(child.0.wait().unwrap().success());
    until("the companion to let go", || !held());
}

/// Somebody at work: `cat` runs until nothing more can come on its standard input.
fn at_work(agent: &Agent) -> Running {
    let mut command = again(&agent.command(&["run", "--stdin", "--", "/bin/cat"]));
    Running(command.stdin(Stdio::piped()).spawn().unwrap())
}

/// What comes of a start that the server had a say in. A busy one can miss the first check, and
/// then the program starts without it, as it should. That says nothing about who is at work.
fn once_answered(command: &Command) -> Said {
    let since = Instant::now();
    loop {
        let said = run(again(command), None);
        if !said.err.contains("Nonlinear doesn't answer") {
            return said;
        }
        assert!(since.elapsed() < LONG, "{said:?}");
    }
}

/// The owner closes Nonlinear while two agents work. One ends, and Nonlinear is opened again. That
/// one starts again at once, and the other one is still at work. Here the companion can never say
/// it, because the data folder is in another place by then.
#[test]
fn an_agent_that_ended_while_nonlinear_was_closed_starts_again_at_once() {
    let server = Arc::new(Server::start());
    let (mut ends, mut goes_on, next) = {
        let team = Team::on(Arc::clone(&server));
        let (a, b) = (agent(&team, "agent-a"), agent(&team, "agent-b"));
        let both = (at_work(&a), at_work(&b));
        until("both are at work", || {
            server.store.launched().unwrap().len() == 2
        });
        // At once: nobody waits for the run before to be over.
        let next = |agent: &Agent| {
            let agent = agent.with("NON_TEST_BEFORE", "0");
            agent.command(&["run", "--", "/bin/echo", "ran"])
        };
        (both.0, both.1, [next(&a), next(&b)])
    };
    let old = Arc::into_inner(server).unwrap().stop();
    drop(ends.0.stdin.take());
    assert!(ends.0.wait().unwrap().success());
    let new = TempDir::new().unwrap();
    fs::rename(old.path().join("data"), new.path().join("data")).unwrap();

    let server = Server::on(new);
    until("the server has looked who is there", || {
        server.store.launched().unwrap().len() == 1
    });
    let [ended, still] = next.map(|mut command| {
        command.env("NONLINEAR_HOME", &server.home);
        once_answered(&command)
    });
    assert_eq!((ended.code, &*ended.out), (Some(0), "ran\n"), "{ended:?}");
    assert_eq!((still.code, &*still.out), (Some(2), ""), "{still:?}");
    assert!(goes_on.0.try_wait().unwrap().is_none());
}

/// After the Mac was started again, the number of a program that ran before is most likely
/// another one's. That one doesn't pass for it.
#[test]
fn a_program_from_before_the_mac_was_started_again_is_not_at_work() {
    let server = Arc::new(Server::start());
    let (mut before, next) = {
        let team = Team::on(Arc::clone(&server));
        let a = agent(&team, "agent-a");
        let before = at_work(&a);
        until("it is at work", || {
            server.store.launched().unwrap().len() == 1
        });
        let mut process = server.store.launched().unwrap()[0].process.clone();
        assert_eq!(process.pid, before.0.id());
        process.began = "before the Mac was started again".into();
        let crew = a.ok(&["whoami"])["crew"].as_i64().unwrap();
        let run: String = server
            .store
            .read(|c| {
                let sql = "SELECT run FROM session_runs WHERE pid IS NOT NULL";
                Ok(c.query_row(sql, [], |r| r.get(0))?)
            })
            .unwrap();
        server.store.runs_as(crew, &run, &process).unwrap();
        let a = a.with("NON_TEST_BEFORE", "0");
        (before, a.command(&["run", "--", "/bin/echo", "ran"]))
    };
    let server = Server::on(Arc::into_inner(server).unwrap().stop());
    // If the system says nothing at the start, a round looks again.
    until("the server has looked who is there", || {
        server.store.launched().unwrap().is_empty()
    });
    let said = once_answered(&next);
    assert_eq!((said.code, &*said.out), (Some(0), "ran\n"), "{said:?}");
    assert!(before.0.try_wait().unwrap().is_none());
    drop(server);
}
