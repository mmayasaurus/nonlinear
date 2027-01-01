use std::ffi::OsString;

use serde_json::{Value, json};

use super::{ForHooks, Program};

const NON: &str = "/a folder/non";

fn given(words: &[&str]) -> Option<Program> {
    let words: Vec<OsString> = words.iter().map(Into::into).collect();
    crate::hooks::given(&words)
}

#[test]
fn the_program_is_the_one_that_is_named() {
    for program in Program::ALL {
        let found = given(&["--program", program.word()]);
        assert_eq!(found, program.facts().hooks.map(|_| program));
        if let Some(program) = found {
            let shown = program.shown(NON, |_| false);
            assert!(
                shown
                    .text
                    .contains(&format!("hook --program {}", program.word()))
            );
            assert!(shown.file.ends_with(program.facts().hook_file));
            if !program.facts().tried {
                assert!(!shown.text.contains("Codex"));
                assert!(!shown.text.contains("mcp_tool"));
                assert!(!shown.text.contains("Subagent"));
            }
        }
    }
    for words in [
        &["--program", "codex"][..],
        &["--program=codex"],
        &["x", "--program", "codex"],
    ] {
        assert_eq!(given(words), Some(Program::Codex), "{words:?}");
    }
    assert_eq!(given(&["--program", "claude"]), Some(Program::Claude));
    for words in [
        &[][..],
        &["--program"],
        &["codex"],
        &["--program", "Codex"],
        &["--programs", "codex"],
        &["--program", ""],
    ] {
        assert_eq!(given(words), None, "{words:?}");
    }
}

/// Each command in the settings, with its event and how long it may take.
fn commands(settings: &Value) -> Vec<(String, String, u64)> {
    let mut found = Vec::new();
    for (event, groups) in settings["hooks"].as_object().unwrap() {
        for group in groups.as_array().unwrap() {
            if group["hooks"][0]["type"] == "mcp_tool" {
                // What it is to do is tried in `tests/mcp.rs`.
                assert_eq!(event, "PreToolUse");
                continue;
            }
            for hook in group["hooks"].as_array().unwrap() {
                assert_eq!(hook["type"], "command");
                // Before a tool only if that starts a command, which both call this. No
                // command waits for it. Without a name it runs for every tool and every
                // kind of start.
                let (only, waits) = match event.as_str() {
                    "PreToolUse" => (json!("Bash"), json!(true)),
                    _ => (Value::Null, Value::Null),
                };
                assert_eq!(group["matcher"], only, "{event}");
                assert_eq!(hook["async"], waits, "{event}");
                let command = hook["command"].as_str().unwrap().to_owned();
                found.push((event.clone(), command, hook["timeout"].as_u64().unwrap()));
            }
        }
    }
    found.sort();
    found
}

#[test]
fn the_settings_run_the_hook_at_each_moment_that_matters() {
    for (program, events) in [
        (
            Program::Claude,
            &[
                "PostToolUse",
                "PostToolUseFailure",
                "PreToolUse",
                "SessionEnd",
                "SessionStart",
                "Stop",
                "StopFailure",
                "SubagentStart",
                "SubagentStop",
                "UserPromptSubmit",
            ][..],
        ),
        (
            // It doesn't know the second, and runs the first either way.
            Program::Codex,
            &[
                "PostToolUse",
                "PreToolUse",
                "SessionEnd",
                "SessionStart",
                "Stop",
                "SubagentStart",
                "SubagentStop",
                "UserPromptSubmit",
            ],
        ),
    ] {
        let shown = program.shown(NON, |_| false);
        let commands = commands(&shown.settings);
        let found: Vec<&str> = commands.iter().map(|(event, ..)| event.as_str()).collect();
        assert_eq!(found, events);
        for (event, command, timeout) in commands {
            // This `non` and no other, whatever is in PATH where the agent is.
            let name = program.word();
            let expected = format!("'{NON}' hook --program {name} 2>/dev/null || true");
            assert_eq!(command, expected);
            // More than it takes, and no more than Codex allows at the end.
            assert_eq!(timeout, if event == "SessionEnd" { 3 } else { 5 });
        }
        // What is shown to a person is the same, and can be cut out as it is.
        let at = shown.text.find("\n{").unwrap();
        let text: Value = serde_json::from_str(&shown.text[at..]).unwrap();
        assert_eq!(text, shown.settings);
    }
}

#[test]
fn folders_are_named_and_never_spelled_out() {
    for (program, variable, usual, moved) in [
        (
            Program::Claude,
            "CLAUDE_CONFIG_DIR",
            "~/.claude/settings.json",
            "$CLAUDE_CONFIG_DIR/settings.json",
        ),
        (
            Program::Codex,
            "CODEX_HOME",
            "~/.codex/hooks.json",
            "$CODEX_HOME/hooks.json",
        ),
    ] {
        assert_eq!(program.shown(NON, |_| false).file, usual);
        let shown = program.shown(NON, |name| name == variable);
        assert_eq!(shown.file, moved);
        let line = format!("\n{moved}\n");
        assert!(shown.text.contains(&line), "{}", shown.text);
        assert!(shown.text.contains("Nothing was changed"), "{}", shown.text);
    }
}

/// Somebody who is new finds both in one place, and the name of the server fits.
#[test]
fn what_starts_the_tools_is_shown_beside_the_hooks() {
    let claude = Program::Claude.shown(NON, |_| false);
    assert_eq!(
        claude.mcp,
        "claude mcp add --scope user --transport stdio nonlinear -- '/a folder/non' mcp"
    );
    let codex = Program::Codex.shown(NON, |name| name == "CODEX_HOME");
    assert!(codex.text.contains("add `NONLINEAR_CREW`"));
    assert!(codex.text.contains("sandbox") && codex.text.contains("whole internet"));
    // Codex hands on nothing that isn't named here, not even where the data is.
    assert_eq!(
        codex.mcp,
        "[mcp_servers.nonlinear]\ncommand = \"/a folder/non\"\nargs = [\"mcp\"]\nenv_vars = \
         [\"NONLINEAR_HOME\",\"NONLINEAR_AGENT\",\"FLEET_AGENT\",\"NONLINEAR_SESSION\",\
         \"NONLINEAR_CREW\",\"NONLINEAR_PROGRAM\",\"CLAUDE_CODE_SESSION_ID\"]"
    );
    assert!(
        codex.text.contains("$CODEX_HOME/config.toml"),
        "{}",
        codex.text
    );
    for shown in [claude, codex] {
        assert!(shown.text.contains(&shown.mcp), "{}", shown.text);
        assert_eq!(
            shown.settings["hooks"]["PreToolUse"][1]["hooks"][0]["server"],
            "nonlinear"
        );
    }
}

/// Somebody who had the hooks before this would have each of them twice.
#[test]
fn it_says_which_hooks_to_replace() {
    for (program, own) in [
        (Program::Claude, "\"hook --program claude\""),
        (Program::Codex, "\"hook --program codex\""),
    ] {
        let shown = program.shown(NON, |_| false);
        assert!(shown.text.contains(own), "{}", shown.text);
        assert!(shown.text.contains("replace those"), "{}", shown.text);
        assert!(shown.text.contains("Leave all others"), "{}", shown.text);
        // Each command that is shown can be known by it.
        let own = own.trim_matches('"');
        for (event, command, _) in commands(&shown.settings) {
            assert!(command.contains(own), "{event}: {command}");
        }
    }
}

#[test]
fn it_says_where_to_type_the_command_and_how_to_see_that_it_worked() {
    let text = Program::Claude.shown(NON, |_| false).text;
    for part in [
        "in a terminal, not in a conversation",
        "/mcp in a new conversation",
        "Without that hook, give `folder` each time you change something",
        "If neither the hook nor `non run` is there",
        "`next`, `mine`, `list --mine` or `whoami`",
    ] {
        assert!(text.contains(part), "{part}: {text}");
    }
}

/// An older one can't read the file with the new kind of hook in it, and drops all of them.
#[test]
fn it_says_which_codex_is_too_old() {
    let text = Program::Codex.shown(NON, |_| false).text;
    assert!(text.contains("Codex 0.148.0 or newer"), "{text}");
    let text = Program::Claude.shown(NON, |_| false).text;
    assert!(!text.contains("0.148.0"), "{text}");
}

#[test]
fn codex_says_where_to_approve_it() {
    let text = Program::Codex.shown(NON, |_| false).text;
    for part in [
        "\"Review hooks\"",
        "Settings > Hooks",
        "in the command with /hooks",
        "says nothing about it",
        "Do it for each",
        "not into a project",
    ] {
        assert!(text.contains(part), "{part}: {text}");
    }
    let text = Program::Claude.shown(NON, |_| false).text;
    assert!(!text.contains("approve"), "{text}");
}

/// What the hooks do for an agent that no folder names is not the same in the two programs,
/// and the owner reads here which it is.
#[test]
fn it_says_whose_hooks_count_where_no_folder_names_an_agent() {
    let claude = Program::Claude.shown(NON, |_| false).text;
    let codex = Program::Codex.shown(NON, |_| false).text;
    let nobody = "Where nobody has said which agent works in a folder, the hooks do nothing";
    assert!(
        claude.contains(&format!(
            "{nobody} until an agent has signed on from inside its conversation, with this \
             command: non sign-on --agent NAME\n"
        )),
        "{claude}"
    );
    assert!(codex.contains(&format!("{nobody}.\n")), "{codex}");
}
