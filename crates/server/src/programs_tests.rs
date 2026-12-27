use std::ffi::OsString;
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
fn a_program_is_started_without_paid_keys_and_with_one_folder_at_most() {
    let folder = Path::new("/accounts/one");
    let none: &[&str] = &[];
    let of_claude = ["CLAUDE_CODE_OAUTH_TOKEN", "CLAUDE_CODE_OAUTH_REFRESH_TOKEN"];
    for (program, given, sets, more) in [
        (AiProgram::Claude, None, None, none),
        (AiProgram::Codex, None, None, none),
        (
            AiProgram::Claude,
            Some(folder),
            Some("CLAUDE_CONFIG_DIR"),
            &of_claude,
        ),
        (
            AiProgram::Codex,
            Some(folder),
            Some("CODEX_HOME"),
            &["CODEX_ACCESS_TOKEN"],
        ),
        (AiProgram::Antigravity, Some(folder), None, none),
    ] {
        let command = starts(Path::new("/x"), &["a", "b"], program, given);
        let (set, taken): (Vec<_>, Vec<_>) = command.get_envs().partition(|(_, to)| to.is_some());
        let set: Vec<_> = set
            .into_iter()
            .map(|(name, to)| (name.to_str(), to))
            .collect();
        let expected = sets.map(|name| (Some(name), Some(folder.as_os_str())));
        assert_eq!(set, Vec::from_iter(expected), "{program:?}");
        let mut taken: Vec<&str> = taken.iter().filter_map(|(name, _)| name.to_str()).collect();
        let mut keys: Vec<&str> = paid().chain(more.iter().copied()).collect();
        taken.sort_unstable();
        keys.sort_unstable();
        assert_eq!(taken, keys);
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
    assert_eq!(places.home, Path::new("/h"));
    let accounts = "/h/Library/Application Support/Nonlinear Accounts";
    assert_eq!(places.accounts, Path::new(accounts));
    let non = "/Apps/Nonlinear.app/Contents/MacOS/non";
    assert_eq!(places.non.as_deref(), Some(Path::new(non)));
    assert_eq!((places.claude, places.codex), (None, None));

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
    assert_eq!(places.claude.as_deref(), Some(Path::new("/c")));
    assert_eq!(places.codex, None);

    // A finished app that is tried out with another home folder looks nowhere else.
    let places = found(&[
        ("HOME", "/tried"),
        ("PATH", "/opt/homebrew/bin"),
        ("CLAUDE_CONFIG_DIR", "/c"),
    ])
    .unwrap();
    assert_eq!(places.search, [PathBuf::from("/tried/.local/bin")]);
    assert_eq!(places.claude, None);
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
