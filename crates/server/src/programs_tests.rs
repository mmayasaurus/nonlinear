use std::ffi::{OsStr, OsString};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::AtomicBool;
use std::time::Duration;

use nonlinear_wire::{AiProgram, SignedIn, paid};

use super::{NoAnswer, Places, Said, ask, starts, understood, version_in};

fn said(code: i32, out: &str, err: &str) -> Said {
    Said {
        code: Some(code),
        out: out.into(),
        err: err.into(),
    }
}

/// In one word, without the reason why nobody can tell.
fn word(answer: Option<SignedIn>) -> &'static str {
    match answer {
        Some(SignedIn::Plan) => "plan",
        Some(SignedIn::PaidKey) => "paid",
        Some(SignedIn::No) => "no",
        Some(SignedIn::Unknown(_)) => "unknown",
        None => "not an answer",
    }
}

#[test]
fn only_what_says_so_is_a_plan() {
    let claude = |code, out: &str| word(understood(AiProgram::Claude, &said(code, out, "")));
    let method = |method: &str| {
        let out = format!(r#"{{"loggedIn": true, "authMethod": "{method}", "email": "a@b.c"}}"#);
        claude(0, &out)
    };
    // Every method that the documentation names.
    assert_eq!(method("claude.ai"), "plan");
    assert_eq!(method("oauth_token"), "unknown");
    assert_eq!(method("api_key"), "paid");
    assert_eq!(method("api_key_helper"), "paid");
    assert_eq!(method("third_party"), "paid");
    assert_eq!(method("none"), "not an answer");
    assert_eq!(method("something new"), "not an answer");
    for (code, out, expected) in [
        (1, r#"{"loggedIn": false, "authMethod": "none"}"#, "no"),
        // Signed in with a plan, and a key is used all the same.
        (
            0,
            r#"{"loggedIn": true, "authMethod": "claude.ai", "apiKeySource": "/login managed key"}"#,
            "paid",
        ),
        (
            0,
            r#"{"loggedIn": true, "authMethod": "claude.ai", "apiProvider": "bedrock"}"#,
            "paid",
        ),
        (
            0,
            r#"{"loggedIn": true, "authMethod": "claude.ai", "apiKeySource": "none", "apiProvider": "firstParty"}"#,
            "plan",
        ),
        (
            0,
            r#"{"loggedIn": true, "authMethod": "claude.ai", "apiKeySource": null}"#,
            "plan",
        ),
        // What it says and how it ends don't go together.
        (
            1,
            r#"{"loggedIn": true, "authMethod": "claude.ai"}"#,
            "not an answer",
        ),
        (0, r#"{"loggedIn": false}"#, "not an answer"),
        (
            0,
            r#"{"loggedIn": "yes", "authMethod": "claude.ai"}"#,
            "not an answer",
        ),
        (0, r#"{"loggedIn": true}"#, "not an answer"),
        (0, "Signed in with your plan", "not an answer"),
        (1, "", "not an answer"),
    ] {
        assert_eq!(claude(code, out), expected, "{code} {out}");
    }

    let codex = |code, err: &str| word(understood(AiProgram::Codex, &said(code, "", err)));
    for (code, err, expected) in [
        (0, "Logged in using ChatGPT\n", "plan"),
        (0, "WARNING: something\nLogged in using ChatGPT\n", "plan"),
        (0, "Logged in using an API key - sk-proj-***ABCDE\n", "paid"),
        (
            0,
            "API key configured - sk-proj-***ABCDE\nAuthentication is checked later.\n",
            "paid",
        ),
        (0, "Logged in using Amazon Bedrock API key\n", "paid"),
        (
            0,
            "Logged in using ChatGPT\nAPI key configured - ***\n",
            "paid",
        ),
        (0, "Logged in using access token\n", "unknown"),
        (0, "Logged in using ChatGPT and something else\n", "unknown"),
        (1, "Not logged in\n", "no"),
        (1, "Error checking login status: a@b.c\n", "not an answer"),
        (0, "Not logged in\n", "not an answer"),
        (0, "", "not an answer"),
    ] {
        assert_eq!(codex(code, err), expected, "{code} {err}");
    }
    // Whichever of the two it writes to.
    let out = said(0, "Logged in using ChatGPT\n", "");
    assert_eq!(word(understood(AiProgram::Codex, &out)), "plan");

    let agy = |code| word(understood(AiProgram::Antigravity, &said(code, "a@b.c", "")));
    assert_eq!([agy(0), agy(1), agy(2)], ["unknown", "no", "not an answer"]);
    // Something else has ended it.
    for program in AiProgram::ALL {
        assert_eq!(understood(program, &Said::default()), None);
    }
}

/// Whoever has such a key in their shell would hear that the agents pay, who don't have it.
/// What this changes is looked at, and not what a program sees: most who run the tests have
/// no key that could be missing there.
#[test]
fn a_program_is_started_without_paid_keys_and_with_its_own_folder() {
    let folder = Path::new("/accounts/one");
    let (claude, codex) = ("CLAUDE_CONFIG_DIR", "CODEX_HOME");
    let of_claude = ["CLAUDE_CODE_OAUTH_TOKEN", "CLAUDE_CODE_OAUTH_REFRESH_TOKEN"];
    let of_codex = ["CODEX_ACCESS_TOKEN"];
    let all = [&of_claude[..], &of_codex].concat();
    // As the owner's own shell has it, where only Claude's settings are somewhere else.
    let theirs = Places {
        folders: vec![(AiProgram::Claude, "/theirs".into())],
        tokens: true,
        ..Places::under(Path::new("/h"))
    };
    let for_tests = Places::under(Path::new("/tests"));
    type Case<'a> = (
        &'a Places,
        AiProgram,
        Option<&'a Path>,
        &'a [(&'static str, &'static str)],
        Vec<&'static str>,
    );
    let usual = [(claude, "/theirs"), ("HOME", "/h")];
    let cases: [Case; 9] = [
        (&theirs, AiProgram::Claude, None, &usual, vec![codex]),
        (&theirs, AiProgram::Codex, None, &usual, vec![codex]),
        (&theirs, AiProgram::Antigravity, None, &usual, vec![codex]),
        (
            &theirs,
            AiProgram::Claude,
            Some(folder),
            &[(claude, "/accounts/one"), ("HOME", "/h")],
            [&[codex], &of_claude[..]].concat(),
        ),
        (
            &theirs,
            AiProgram::Codex,
            Some(folder),
            &[
                (claude, "/theirs"),
                (codex, "/accounts/one"),
                ("HOME", "/h"),
            ],
            of_codex.to_vec(),
        ),
        // It has no variable for such a folder.
        (
            &theirs,
            AiProgram::Antigravity,
            Some(folder),
            &usual,
            vec![codex],
        ),
        // A home folder for tests is all that there is.
        (
            &for_tests,
            AiProgram::Claude,
            None,
            &[("HOME", "/tests")],
            [&[claude, codex], &all[..]].concat(),
        ),
        (
            &for_tests,
            AiProgram::Antigravity,
            None,
            &[("HOME", "/tests")],
            [&[claude, codex], &all[..]].concat(),
        ),
        (
            &for_tests,
            AiProgram::Codex,
            Some(folder),
            &[(codex, "/accounts/one"), ("HOME", "/tests")],
            [&[claude], &all[..]].concat(),
        ),
    ];
    for (places, program, given, sets, more) in cases {
        let command = starts(places, Path::new("/x"), &["a", "b"], program, given);
        let text = |word: &OsStr| word.to_str().unwrap().to_owned();
        let (set, taken): (Vec<_>, Vec<_>) = command.get_envs().partition(|(_, to)| to.is_some());
        let mut set: Vec<(String, String)> = set
            .into_iter()
            .map(|(name, to)| (text(name), text(to.unwrap())))
            .collect();
        set.sort_unstable();
        let mut expected = sets.to_vec();
        let mut taken: Vec<String> = taken.iter().map(|(name, _)| text(name)).collect();
        let mut keys = more;
        for other in AiProgram::ALL.into_iter().filter(|one| !one.facts().usual) {
            keys.extend(other.folder_variable());
            if !places.tokens {
                keys.extend(other.facts().before);
            }
        }
        keys.extend(paid());
        expected.push(("ANTHROPIC_CONFIG_DIR", "/var/empty"));
        expected.sort_unstable();
        keys.retain(|name| *name != "ANTHROPIC_CONFIG_DIR");
        for name in [
            "ANTHROPIC_PROFILE",
            "ANTHROPIC_FEDERATION_RULE_ID",
            "ANTHROPIC_ORGANIZATION_ID",
        ] {
            assert!(taken.iter().any(|key| key == name), "{name}");
        }
        let expected = expected
            .iter()
            .map(|(name, to)| ((*name).into(), (*to).into()));
        assert_eq!(set, expected.collect::<Vec<_>>(), "{program:?} {given:?}");
        taken.retain(|name| !nonlinear_wire::strip_by_prefix(name.as_bytes()));
        taken.sort_unstable();
        keys.sort_unstable();
        assert_eq!(taken, keys, "{program:?} {given:?}");
        assert_eq!(command.get_current_dir(), Some(Path::new("/")));
    }
}

/// One that asks something would wait for an answer that nobody gives.
#[test]
fn a_program_gets_nothing_on_its_input() {
    let dir = tempfile::TempDir::new().unwrap();
    let typed = dir.path().join("typed");
    std::fs::write(&typed, "yes\n").unwrap();
    let mut command = Command::new("/bin/cat");
    command.stdin(std::fs::File::open(typed).unwrap());
    let said = ask(command, Duration::from_secs(60), &AtomicBool::new(false)).unwrap();
    assert_eq!((said.code, said.out.as_str()), (Some(0), ""));
}

/// Some programs go on after nobody hears them any more, and end as if all was well. What
/// comes later could take back what they said first.
#[test]
fn one_that_talks_on_has_said_nothing_that_is_known() {
    let says = |lines: usize| {
        let script = format!(
            "trap '' PIPE; echo 'Logged in using ChatGPT'; i=0; while [ $i -lt {lines} ]; do \
             printf '%01000d\\n' 0 2>/dev/null; i=$((i+1)); done; exit 0"
        );
        let mut command = Command::new("/bin/sh");
        command.args(["-c", &script]);
        let said = ask(command, Duration::from_secs(60), &AtomicBool::new(false)).unwrap();
        word(understood(AiProgram::Codex, &said))
    };
    assert_eq!(says(10), "plan");
    assert_eq!(says(200), "not an answer");
}

/// With the server at its end, nobody even tries to start one: this one can't be, and nobody
/// finds that out.
#[test]
fn nothing_is_started_once_it_is_over() {
    let asks = |over: bool| {
        let command = Command::new("/nowhere/at/all");
        ask(command, Duration::from_secs(60), &AtomicBool::new(over)).unwrap_err()
    };
    assert_eq!(asks(false), NoAnswer::NotStarted);
    assert_eq!(asks(true), NoAnswer::Silent);
}

#[test]
fn a_version_is_a_version_and_nothing_else() {
    for (text, version) in [
        ("2.1.354 (Claude Code)", Some("2.1.354")),
        ("codex-cli 0.180.0-alpha.3\n", Some("0.180.0-alpha.3")),
        ("agy v1.6.2", Some("1.6.2")),
        ("somebody@example.com", None),
        ("1.2@example.com", None),
        ("version 7", None),
        ("", None),
    ] {
        assert_eq!(version_in(text).as_deref(), version, "{text}");
    }
    assert_eq!(version_in(&format!("1.{}", "0".repeat(60))), None);
}

/// Only the paths. Nothing is looked for there, and nothing started.
#[test]
fn the_real_places_are_made_from_the_environment() {
    let found = |set: &[(&str, &str)]| {
        let set = set.iter().map(|(name, to)| (*name, OsString::from(to)));
        let set: Vec<(&str, OsString)> = set.collect();
        let variable = |name: &str| {
            let found = set.iter().find(|(one, _)| *one == name);
            found.map(|(_, to)| to.clone())
        };
        let this = Path::new("/Apps/Nonlinear.app/Contents/MacOS/Nonlinear");
        Places::found(variable, Some(this), Some(Path::new("/h")))
    };
    // As the Finder starts an app.
    let places = found(&[("HOME", "/h"), ("PATH", "/usr/bin:/bin")]).unwrap();
    let search = [
        "/usr/bin",
        "/bin",
        "/h/.local/bin",
        "/opt/homebrew/bin",
        "/usr/local/bin",
    ];
    assert_eq!(places.search, search.map(PathBuf::from));
    assert_eq!(
        places.gh(),
        search.map(|folder| Path::new(folder).join("gh"))
    );
    assert_eq!(places.home, Path::new("/h"));
    let accounts = Path::new("/h").join(PathBuf::from_iter(nonlinear_wire::ACCOUNTS_FOLDER));
    assert_eq!(places.accounts, accounts);
    let non = "/Apps/Nonlinear.app/Contents/MacOS/non";
    assert_eq!(places.non.as_deref(), Some(Path::new(non)));
    assert!(places.folders.is_empty());
    assert!(places.tokens);

    // As a terminal does. What isn't a whole path could be anywhere, and nothing comes twice.
    let places = found(&[
        ("HOME", "/h"),
        ("PATH", ".:bin:/usr/local/bin:/h/.local/bin:/usr/local/bin"),
        ("CLAUDE_CONFIG_DIR", "/c"),
        ("CODEX_HOME", "x"),
    ])
    .unwrap();
    let search = ["/usr/local/bin", "/h/.local/bin", "/opt/homebrew/bin"];
    assert_eq!(places.search, search.map(PathBuf::from));
    assert_eq!(
        places.usual_folder(AiProgram::Claude),
        Some(Path::new("/c"))
    );
    assert_eq!(places.usual_folder(AiProgram::Codex), None);

    // A finished app that is tried out with another home folder looks nowhere else.
    let places = found(&[
        ("HOME", "/tried"),
        ("PATH", "/opt/homebrew/bin"),
        ("CLAUDE_CONFIG_DIR", "/c"),
    ])
    .unwrap();
    assert_eq!(places.search, [PathBuf::from("/tried/.local/bin")]);
    assert_eq!(places.gh(), [PathBuf::from("/tried/.local/bin/gh")]);
    assert_eq!(places.usual_folder(AiProgram::Claude), None);
    assert!(!places.tokens);
    assert_eq!(places.non.as_deref(), Some(Path::new(non)));

    assert!(found(&[("PATH", "/bin")]).is_none());
    assert!(found(&[("HOME", "")]).is_none());
}

/// What is told to sign out there and goes to the Trash is never anything else.
#[test]
fn only_a_folder_that_nonlinear_has_named_can_go() {
    let places = Places::under(Path::new("/h"));
    let name = format!("claude-{}", "0123456789abcdef".repeat(2));
    assert_eq!(places.own_folder(&name), Some(places.accounts.join(&name)));
    let (above, inside) = (format!("{name}/.."), format!("x/{name}"));
    let (capitals, more) = (name.to_uppercase(), format!("{name} "));
    let plain = [
        "",
        ".",
        "..",
        "/",
        "claude",
        "claude-",
        "claude-..",
        "../claude-x",
        "other-1",
    ];
    let made = [above.as_str(), &inside, &capitals, &more];
    for odd in plain.into_iter().chain(made) {
        assert_eq!(places.own_folder(odd), None, "{odd}");
    }
}

#[test]
fn nobody_signs_out_without_the_account_folder() {
    let dir = tempfile::TempDir::new().unwrap();
    let places = Places::under(dir.path());
    let folder = dir.path().join("missing");
    let stop = AtomicBool::new(false);
    let why = super::sign_out(&places, AiProgram::Claude, &folder, &stop).unwrap_err();
    assert!(why.contains("folder isn't there"), "{why}");
    assert!(!folder.exists());
}
