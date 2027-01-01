//! The AI accounts as the window gets them, asked with small programs of our own. The real
//! ones are never looked for: a server knows only the folder that a test gives it.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::fs::{self, Permissions};
use std::io::Write;
use std::os::unix::fs::PermissionsExt;
use std::path::PathBuf;
use std::time::{Duration, Instant};

use common::ai::{EMAIL, PLAN, accounts, add, is_gone, places, program, program_with};
use common::open::{Open, files_in, holds, open, until};
use nonlinear_core::testing::owner_ctx;
use nonlinear_server::{AskedOfMac, Places};
use nonlinear_wire::{AiProgram, CopyKind, SignInTo, SignedIn};
use serde_json::{Value, json};
use tempfile::TempDir;

/// A server that looks for programs in a folder of its own.
fn server(change: impl FnOnce(&mut Places)) -> Open {
    let dir = TempDir::new().unwrap();
    let mut places = places(dir.path());
    fs::create_dir_all(&places.search[0]).unwrap();
    change(&mut places);
    Open::on(dir, CopyKind::Test, |settings| {
        settings.places = Some(places)
    })
}

const LINK: &str = "A link replaced this account's folder. Nonlinear won't follow it. Restore the \
                    original folder.";

/// How the account with this name is signed in.
fn signed_in(s: &Open, label: &str) -> SignedIn {
    let all = accounts(s).accounts.into_iter();
    all.into_iter()
        .find(|one| one.label == label)
        .unwrap()
        .signed_in
}

#[test]
fn each_program_says_itself_how_it_is_signed_in() {
    let s = server(|_| ());
    // Nothing is on this Mac yet.
    for one in accounts(&s).accounts {
        assert!(!one.installed, "{one:?}");
        assert!(matches!(one.signed_in, SignedIn::Unknown(_)), "{one:?}");
        assert_eq!((one.id, one.own_folder), (None, false));
    }
    program(
        &s,
        "claude",
        &format!("[ \"$*\" = 'auth status' ] && {PLAN}"),
    );
    program(
        &s,
        "codex",
        "[ \"$*\" = 'login status' ] && echo 'API key configured - sk-***' >&2",
    );
    program(&s, "agy", "[ \"$*\" = 'login --status' ] && exit 1");
    for name in ["kimi", "grok", "muse", "dsh"] {
        program(&s, name, "exit 0");
    }
    let answer = accounts(&s);
    assert_eq!(
        answer.found,
        AiProgram::ALL
            .into_iter()
            .filter(|program| !program.facts().command.is_empty())
            .collect::<Vec<_>>()
    );
    let all = answer.accounts;
    let told: Vec<_> = all
        .iter()
        .map(|one| {
            (
                one.label.as_str(),
                one.family.as_str(),
                one.signed_in.clone(),
            )
        })
        .collect();
    let expected = [
        ("Claude", "Claude", SignedIn::Plan),
        ("Codex", "Codex", SignedIn::PaidKey),
        ("Antigravity", "Gemini", SignedIn::No),
    ];
    assert_eq!(told, expected);
    for one in &all {
        assert!(one.installed);
        assert_eq!(one.version.as_deref(), Some("1.2.3"));
    }
    program(
        &s,
        "claude",
        r#"echo '{"loggedIn": false, "authMethod": "none"}'; exit 1"#,
    );
    assert_eq!(signed_in(&s, "Claude"), SignedIn::No);
}

#[test]
fn what_nobody_can_tell_is_said_in_words_and_is_never_a_plan() {
    let s = server(|_| ());
    let why = |script: &str| {
        program(&s, "claude", script);
        match signed_in(&s, "Claude") {
            SignedIn::Unknown(why) => why,
            other => panic!("{script}: {other:?}"),
        }
    };
    let odd = why(&format!("echo 'You are {EMAIL}'"));
    assert!(odd.contains("couldn't read the response"), "{odd}");
    assert!(why("exit 7").contains("couldn't read the response"));
    assert!(why("kill -9 $$").contains("couldn't read the response"));
    // An answer that never comes to an end isn't kept whole.
    assert!(why("yes | head -c 3000000").contains("couldn't read the response"));
    // It is there, and the system can't start it.
    let path = s.dir.path().join("home/.local/bin/codex");
    fs::write(&path, "#!/nowhere/at/all\n").unwrap();
    fs::set_permissions(&path, Permissions::from_mode(0o755)).unwrap();
    let SignedIn::Unknown(why) = signed_in(&s, "Codex") else {
        panic!("started");
    };
    assert!(why.contains("couldn't start it"), "{why}");
}

#[test]
fn one_that_hangs_is_given_up_on_and_ended_with_all_it_has_started() {
    // On a busy Mac it can be given up on before it has said which processes there are. Then
    // it gets more time.
    for patience in [1, 4, 16, 60] {
        let s = server(|places| places.patience = Duration::from_secs(patience));
        let noted = s.dir.path().join("pids");
        let hangs = format!("sleep 600 & echo $$ $! > '{}'; wait", noted.display());
        program(&s, "claude", &hangs);
        let said = signed_in(&s, "Claude");
        let gave_up = matches!(&said, SignedIn::Unknown(why) if why.contains("didn't answer"));
        assert!(gave_up, "{said:?}");
        let pids = fs::read_to_string(noted).unwrap_or_default();
        let pids: Vec<i32> = pids
            .split(' ')
            .filter_map(|pid| pid.trim().parse().ok())
            .collect();
        if pids.len() < 2 {
            continue;
        }
        pids.into_iter().for_each(is_gone);
        return;
    }
    panic!("it never ran");
}

/// The program ends at once and leaves something behind that holds its output open. That goes
/// too, or there would be one more of them each time.
#[test]
fn something_that_goes_on_holds_no_answer_up_and_doesnt_stay() {
    let s = server(|_| ());
    let noted = s.dir.path().join("pid");
    let leaves = format!(
        "{PLAN}; exec 3>&1; sleep 600 & echo $! >> '{}'",
        noted.display()
    );
    program(&s, "claude", &leaves);
    let since = Instant::now();
    assert_eq!(signed_in(&s, "Claude"), SignedIn::Plan);
    assert!(since.elapsed() < Duration::from_secs(60));
    // The plan's limits are looked at right afterwards, which starts it again.
    let pids = fs::read_to_string(noted).unwrap();
    is_gone(pids.lines().next().unwrap().parse().unwrap());
}

/// Nobody else would end it: it isn't in the group of the server's own processes.
#[test]
fn a_program_that_hangs_ends_with_the_server() {
    let mut s = server(|places| places.patience = Duration::from_secs(3600));
    let noted = s.dir.path().join("pids");
    let whole = noted.with_extension("whole");
    let hangs = format!(
        "sleep 600 & echo $$ $! > '{0}' && mv '{0}' '{1}'; wait",
        noted.display(),
        whole.display()
    );
    program(&s, "claude", &hangs);
    // Whoever asks doesn't hear anything any more, or that the server stops.
    let mut asks = s.connect();
    let body = s.call_as_json(&json!({ "window": "accounts" }));
    let (key, here) = (format!("Bearer {}", s.key), s.here());
    let head = s.head(
        "POST /v1/call",
        &[
            ("Authorization", &key),
            ("Origin", &here),
            ("Sec-Fetch-Site", "same-origin"),
            ("Content-Length", &body.len().to_string()),
        ],
    );
    asks.write_all(&[head.as_bytes(), &body].concat()).unwrap();
    until("it runs", || whole.exists());
    s.stop();
    let pids = fs::read_to_string(whole).unwrap();
    for pid in pids.split_whitespace() {
        is_gone(pid.parse().unwrap());
    }
}

#[test]
fn claude_looks_for_profiles_where_there_are_none() {
    let s = server(|_| ());
    let seen = s.dir.path().join("profiles");
    let note = format!(
        r#"echo "$* [$ANTHROPIC_CONFIG_DIR]" >> '{}'"#,
        seen.display()
    );
    program_with(
        &s,
        "claude",
        &format!("{note}; echo 1.2.3"),
        &format!("{note}; {PLAN}"),
    );
    add(&s, "Second", "claude", false);
    accounts(&s);
    let notes = fs::read_to_string(seen).unwrap();
    // How full the plans are is asked meanwhile, so there can be more starts than these.
    for asked in ["--version [/var/empty]", "auth status [/var/empty]"] {
        assert!(notes.lines().any(|line| line == asked), "{notes}");
    }
    assert!(
        notes.lines().all(|line| line.ends_with(" [/var/empty]")),
        "{notes}"
    );
}

#[test]
fn an_account_with_a_folder_gets_it_and_nothing_that_goes_before_it() {
    let s = server(|_| ());
    let seen = s.dir.path().join("seen");
    fs::create_dir(&seen).unwrap();
    let notes = |name: &str| {
        let to = seen.display();
        // One file for each account, by the folder that it was given. It gets its name when it is
        // whole: the same program can be started again while the test reads.
        format!(
            "folder=\"$CLAUDE_CONFIG_DIR$CODEX_HOME\"; note=\"{to}/{name}-$(basename \
             \"${{folder:-usual}}\")\"; env | cut -d= -f1 | sort > \"$note.$$\"; mv \"$note.$$\" \"$note\"; \
             pwd > \"{to}/$$\"; mv \"{to}/$$\" \"{to}/{name}-pwd\""
        )
    };
    program(&s, "claude", &format!("{}; {PLAN}", notes("claude")));
    program(
        &s,
        "codex",
        &format!("{}; echo 'Logged in using ChatGPT'", notes("codex")),
    );
    add(&s, "Second", "claude", false);
    add(&s, "Codex 2", "codex", false);
    let all = accounts(&s).accounts;
    assert_eq!(all.len(), 5);
    let folders: Vec<String> = fs::read_dir(places(s.dir.path()).accounts)
        .unwrap()
        .map(|entry| entry.unwrap().file_name().into_string().unwrap())
        .collect();
    assert_eq!(folders.len(), 2);
    for (program, variable, is) in [
        ("claude", "CLAUDE_CONFIG_DIR", AiProgram::Claude),
        ("codex", "CODEX_HOME", AiProgram::Codex),
    ] {
        // Whoever runs these tests may have such a token in their shell.
        let before = nonlinear_wire::before_the_folder(is);
        let names = |of: &str| -> Vec<String> {
            let text = fs::read_to_string(seen.join(format!("{program}-{of}"))).unwrap();
            text.lines().map(str::to_owned).collect()
        };
        let folder = folders.iter().find(|one| one.starts_with(program)).unwrap();
        let mut own = names(folder);
        // Whoever runs these tests may have set it for the usual one.
        let is_it = |name: &String| name == variable;
        assert!(own.iter().any(is_it), "{own:?}");
        own.retain(|name| !is_it(name));
        assert!(names("pwd") == ["/"]);
        if let Ok(usual) = fs::read_to_string(seen.join(format!("{program}-usual"))) {
            let usual = usual.lines().filter(|name| !before.contains(name));
            assert_eq!(own, usual.collect::<Vec<_>>());
        }
        assert!(!own.iter().any(|name| before.contains(&name.as_str())));
        // A key of the owner's shell would give another answer than the agent's program.
        for paid in nonlinear_wire::paid() {
            let hidden = paid == "ANTHROPIC_CONFIG_DIR";
            assert_eq!(own.iter().any(|name| name == paid), hidden, "{paid}");
        }
        let about = fs::metadata(places(s.dir.path()).accounts.join(folder)).unwrap();
        assert_eq!(about.permissions().mode() & 0o777, 0o700);
    }
}

/// Whatever a program prints, and however that is understood, no word of it goes anywhere.
#[test]
fn nothing_that_a_program_prints_gets_out() {
    const SECRETS: [&str; 3] = ["example.com", "sk-ant-nobodys", "Welcome back"];
    let says = format!("{EMAIL} sk-ant-nobodys-business Welcome back, somebody");
    let says = format!("echo '{says}'; echo '{says}' >&2");
    let is_clean = |s: &Open, what: &str| {
        let answer = s.asks(&json!("accounts")).all();
        let log = s.lines.all().join("\n");
        for secret in SECRETS {
            assert!(!answer.contains(secret), "{what}: {answer}");
            assert!(!log.contains(secret), "{what}: {log}");
            for (path, bytes) in files_in(&s.dir.path().join("data")) {
                assert!(!holds(&bytes, secret), "{what}: {}", path.display());
            }
        }
        accounts(s).accounts.into_iter().map(|one| one.signed_in)
    };
    let s = server(|_| ());
    let status = |more: &str| {
        let line = PLAN.replace("\"authMethod\"", &format!("{more}\"authMethod\""));
        format!("echo '{EMAIL} sk-ant-nobodys-business Welcome back' >&2; {line}")
    };
    type Is = fn(&SignedIn) -> bool;
    let (plan, paid, no): (Is, Is, Is) = (
        |it| *it == SignedIn::Plan,
        |it| *it == SignedIn::PaidKey,
        |it| *it == SignedIn::No,
    );
    let new: Is =
        |it| matches!(it, SignedIn::Unknown(why) if why.contains("couldn't read the response"));
    let some: Is = |it| matches!(it, SignedIn::Unknown(why) if why.contains("is signed in"));
    // What Claude, Codex and Antigravity say each time, and how that is understood.
    let forms: [(&str, [String; 3], [Is; 3]); 5] = [
        (
            "understood",
            [
                status(""),
                format!("{says}; echo 'Logged in using ChatGPT'"),
                says.clone(),
            ],
            [plan, plan, some],
        ),
        (
            "a key",
            [
                status("\"apiKeySource\": \"sk-ant-nobodys-business\", "),
                format!("{says}; echo 'Logged in using an API key - sk-ant-nobodys-business'"),
                format!("{says}; exit 1"),
            ],
            [paid, paid, no],
        ),
        (
            "new words",
            [&says, &says, &says].map(Clone::clone),
            [new, new, some],
        ),
        (
            "another code",
            [&says, &says, &says].map(|says| format!("{says}; exit 7")),
            [new; 3],
        ),
        (
            "stopped",
            [&says, &says, &says].map(|says| format!("{says}; kill -9 $$")),
            [new; 3],
        ),
    ];
    for (what, scripts, are) in forms {
        for (name, script) in ["claude", "codex", "agy"].into_iter().zip(&scripts) {
            // The version too: only a number is taken out of that.
            program_with(&s, name, &format!("{says}; echo 1.2.3"), script);
        }
        // They were heard to the end each time.
        for (signed_in, is) in is_clean(&s, what).zip(are) {
            assert!(is(&signed_in), "{what}: {signed_in:?}");
        }
    }
    // One that hangs, and one that can't be started.
    let s = server(|places| places.patience = Duration::from_secs(2));
    program(&s, "claude", &format!("{says}; sleep 600"));
    let odd = format!("#!/nowhere/{EMAIL}\n");
    let path = program(&s, "codex", "");
    fs::write(&path, odd).unwrap();
    let mut signed_in = is_clean(&s, "no answer");
    for why in ["didn't answer in time", "couldn't start it"] {
        let one = signed_in.next().unwrap();
        assert!(
            matches!(&one, SignedIn::Unknown(it) if it.contains(why)),
            "{one:?}"
        );
    }
}

/// With a copy of the database, or in a test, the owner's programs are nobody's business.
#[test]
fn without_places_nothing_is_started_and_nothing_added() {
    let s = open();
    for one in accounts(&s).accounts {
        assert!(matches!(&one.signed_in, SignedIn::Unknown(why) if why.contains("This copy")));
        assert!(!one.installed);
    }
    assert_eq!(s.asks(&json!("hooks")).ok(), json!([]));
    let new = json!({ "label": "Two", "program": "claude", "own_key": false });
    let why = s.asks(&json!({ "add_account": new })).refused(400);
    assert!(why.contains("This copy"), "{why}");
}

// ---- Adding one, and signing in ----

#[test]
fn an_account_that_is_refused_leaves_no_folder() {
    let s = server(|_| ());
    let folders = || {
        let all = fs::read_dir(places(s.dir.path()).accounts);
        all.map_or(0, Iterator::count)
    };
    add(&s, "Second", "claude", false);
    assert_eq!(folders(), 1);
    for (label, program) in [("second", "claude"), ("Two", "antigravity"), (" ", "codex")] {
        let new = json!({ "label": label, "program": program, "own_key": false });
        s.asks(&json!({ "add_account": new })).refused(400);
        assert_eq!(folders(), 1, "{label}");
    }
}

#[test]
fn the_own_sign_in_opens_for_the_folder_of_the_account() {
    let s = server(|_| ());
    let id = add(&s, "$(id)", "claude", false);
    let key = add(&s, "GLM", "claude", true);
    let sign_in = |program: &str, account: Value| {
        let to = json!({ "ai": { "program": program, "account": account } });
        s.asks(&json!({ "sign_in": { "to": to } }))
    };
    sign_in("claude", json!(id)).ok();
    sign_in("claude", Value::Null).ok();
    // Not one of another program, not one that isn't there, and not one with a key.
    sign_in("codex", json!(id)).refused(404);
    sign_in("claude", json!(99)).refused(404);
    assert!(
        sign_in("claude", json!(key))
            .refused(400)
            .contains("No sign-in is needed")
    );
    let asked = s.desk.asked();
    let ai = |account| SignInTo::Ai {
        program: AiProgram::Claude,
        account,
    };
    let [AskedOfMac::SignIn { to, folder }, usual] = asked.as_slice() else {
        panic!("{asked:?}");
    };
    assert_eq!(*to, ai(Some(id)));
    let folder = folder.as_deref().unwrap();
    assert!(folder.is_dir() && folder.starts_with(places(s.dir.path()).accounts));
    // Its name is made up, and nothing of what was typed is in it.
    assert!(!folder.display().to_string().contains("id)"));
    let none = AskedOfMac::SignIn {
        to: ai(None),
        folder: None,
    };
    assert_eq!(*usual, none);

    let glm = accounts(&s).accounts.pop().unwrap();
    assert_eq!((glm.family.as_str(), glm.own_key), ("GLM", true));
    assert!(glm.guide.unwrap().starts_with("https://"));
    // Nobody signs in anywhere if the folder is gone, or the program would make a new one.
    fs::rename(folder, folder.with_extension("away")).unwrap();
    sign_in("claude", json!(id)).refused(400);
    program(&s, "claude", PLAN);
    let gone = accounts(&s)
        .accounts
        .into_iter()
        .find(|one| one.id == Some(id))
        .unwrap();
    assert_eq!(gone.folder_problem, Some(true));
    let gone = gone.signed_in;
    assert!(
        matches!(&gone, SignedIn::Unknown(why) if why.contains("folder is missing")),
        "{gone:?}"
    );
    assert!(!folder.exists());
    std::os::unix::fs::symlink(folder.with_extension("away"), folder).unwrap();
    let status = signed_in(&s, "$(id)");
    assert_eq!(status, SignedIn::Unknown(LINK.into()));
    assert_eq!(sign_in("claude", json!(id)).refused(400), LINK);
}

#[test]
fn an_agent_hears_which_account_it_runs_on_and_nothing_of_others() {
    let s = server(|_| ());
    add(&s, "Second", "claude", false);
    let store = &s.store;
    let runs_on = |label: Value| {
        let label = label.to_string();
        store
            .write(&owner_ctx(), "label", &label, |tx| {
                let sql = "UPDATE crew SET account_label = ?1 ->> '$' WHERE id = 1";
                tx.conn.execute(sql, [&label])?;
                tx.event("seed", None, Value::Null, Value::Null)
            })
            .unwrap();
        let keys = fs::read_to_string(store.dir().join("keys.json")).unwrap();
        let keys: Value = serde_json::from_str(&keys).unwrap();
        let key = keys[nonlinear_wire::name_key("agent-a")].as_str().unwrap();
        // An agent that has never been here is on shift nowhere because it asks this.
        s.call(key, &json!("runs_on"))
    };
    let all = places(s.dir.path()).accounts;
    let none = runs_on(Value::Null).ok();
    let expected =
        json!({ "label": null, "known": false, "program": null, "folder": null, "all": all });
    assert_eq!(none, expected);
    let usual = runs_on(json!("Claude")).ok();
    assert_eq!(
        (&usual["known"], &usual["folder"]),
        (&json!(true), &Value::Null)
    );
    let own = runs_on(json!("second")).ok();
    let folder = PathBuf::from(own["folder"].as_str().unwrap());
    assert!(folder.starts_with(&all));
    assert_eq!(own["program"], "claude");
    let by_hand = runs_on(json!("By hand")).ok();
    assert_eq!(
        (&by_hand["known"], &by_hand["label"]),
        (&json!(false), &json!("By hand"))
    );
    // Its folder is gone, and another one would start without the sign-in.
    fs::rename(&folder, folder.with_extension("away")).unwrap();
    let why = runs_on(json!("Second")).refused(400);
    assert!(why.contains("\"Second\" isn't there"), "{why}");
    std::os::unix::fs::symlink(folder.with_extension("away"), &folder).unwrap();
    assert_eq!(runs_on(json!("Second")).refused(400), LINK);
    let sessions: i64 = common::one(store, "SELECT count(*) FROM sessions");
    assert_eq!(sessions, 0);
}

/// The version is the same for all accounts of a program. And whoever has many accounts gets
/// no crowd of programs that all start at once.
#[test]
fn a_few_are_asked_at_a_time_and_each_program_once_for_its_version() {
    let s = server(|_| ());
    let notes = s.dir.path().join("notes");
    for folder in ["now", "over"] {
        fs::create_dir_all(notes.join(folder)).unwrap();
    }
    // Each is there under its own number while it runs, and says how many there are.
    let notes_down = format!(
        "cd '{}'; : > now/$$; ls now | wc -l >> counts; sleep 0.3; mv now/$$ over/$$",
        notes.display()
    );
    let version = format!(
        "{notes_down}; echo \"$CLAUDE_CONFIG_DIR\" >> versions; \
         [ -z \"$CLAUDE_CONFIG_DIR\" ] || mkdir -p \"$CLAUDE_CONFIG_DIR\"; echo 1.2.3"
    );
    program_with(&s, "claude", &version, &format!("{notes_down}; {PLAN}"));
    for nth in 0..9 {
        add(&s, &format!("Claude {nth}"), "claude", false);
    }
    let folders = places(s.dir.path()).accounts;
    let gone = fs::read_dir(&folders).unwrap().next().unwrap().unwrap();
    fs::rename(gone.path(), notes.join("away")).unwrap();
    let all = accounts(&s).accounts;
    let mut of_claude = all.iter().filter(|one| one.program == AiProgram::Claude);
    assert_eq!(of_claude.clone().count(), 10);
    assert!(of_claude.all(|one| one.version.as_deref() == Some("1.2.3")));
    let plans = all.iter().filter(|one| one.signed_in == SignedIn::Plan);
    assert_eq!(plans.count(), 9);
    let versions = fs::read_to_string(notes.join("versions")).unwrap();
    assert_eq!(versions.lines().count(), 1, "{versions}");
    // Asked with the folder of an account, a program could make one anew that is gone, and
    // then it would pass for the account.
    assert!(!versions.contains("Nonlinear Accounts"), "{versions}");
    assert!(!gone.path().exists());
    let counts = fs::read_to_string(notes.join("counts")).unwrap();
    let counts = counts
        .lines()
        .map(|line| line.trim().parse::<u32>().unwrap());
    let most = counts.max().unwrap();
    assert!(most <= 4, "{most}");
}

/// Two windows that ask at once don't each start every program.
#[test]
fn whoever_asks_meanwhile_gets_the_same_answer() {
    let s = server(|_| ());
    let count = s.dir.path().join("count");
    let started = || fs::read_to_string(&count).unwrap_or_default();
    let times = || started().lines().count();
    let slowly = format!("echo \"$*\" >> '{}'; sleep 1; {PLAN}", count.display());
    program(&s, "claude", &slowly);
    // The first look also has the server ask how much of the plan is left, in the background,
    // and check the sign-in once more for that. It asks that again only after ten minutes.
    signed_in(&s, "Claude");
    until("it has asked what is left", || started().contains("/usage"));
    // On a busy Mac the eight can come one after the other. Then they are asked again.
    let shared = (0..5).any(|_| {
        let before = times();
        std::thread::scope(|scope| {
            for _ in 0..8 {
                scope.spawn(|| assert_eq!(signed_in(&s, "Claude"), SignedIn::Plan));
            }
        });
        times() - before < 8
    });
    assert!(shared, "{}", times());
    // And whoever asks afterwards gets a new one.
    let before = times();
    signed_in(&s, "Claude");
    assert_eq!(times(), before + 1);
}
