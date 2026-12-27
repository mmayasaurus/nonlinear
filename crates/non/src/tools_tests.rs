use serde_json::{Map, Value, json};

use std::any::TypeId;
use std::path::PathBuf;

use super::{NONE, Tool, all, leaves};
use crate::args::{Cli, Command};
use clap::CommandFactory;

fn tool(name: &str) -> Tool {
    all().into_iter().find(|tool| tool.name == name).unwrap()
}

fn given(value: Value) -> Map<String, Value> {
    value.as_object().unwrap().clone()
}

/// Whoever adds a command has to decide: `tests/mcp.rs` names every tool, and this wants a
/// reason for every command that is none.
#[test]
fn every_command_is_a_tool_or_says_why_not() {
    let mut cli = Cli::command();
    cli.build();
    let mut commands = Vec::new();
    leaves(&cli, &[], &mut commands);
    let commands: Vec<String> = commands.iter().map(|tool| tool.path.join(" ")).collect();
    let tools: Vec<String> = all().iter().map(|tool| tool.path.join(" ")).collect();
    for command in &commands {
        let none = NONE.iter().any(|(name, _)| name == command);
        assert_ne!(none, tools.contains(command), "{command}");
    }
    for (name, why) in NONE {
        assert!(commands.contains(&name.to_owned()), "{name} is no command");
        assert!(why.len() > 20 && !why.ends_with('.'), "{name}: {why}");
    }
}

/// It would be opened with the rights of `non mcp`, and not with the agent's.
#[test]
fn no_tool_takes_a_path() {
    let mut cli = Cli::command();
    cli.build();
    let takes_a_path = |path: &[String]| {
        let command = path
            .iter()
            .fold(&cli, |command, name| command.find_subcommand(name).unwrap());
        let mut all = command.get_arguments();
        all.any(|arg| arg.get_value_parser().type_id() == TypeId::of::<PathBuf>())
    };
    for command in ["attach", "save"] {
        assert!(takes_a_path(&[command.to_owned()]), "{command}");
    }
    for tool in all() {
        assert!(!takes_a_path(&tool.path), "{}", tool.name);
    }
}

#[test]
fn a_text_is_never_taken_for_an_option() {
    for text in ["--json", "-", "--", "help", "--clear", "-h", ""] {
        let typed = tool("comment").typed(given(json!({ "id": "TST-1", "text": text })), None);
        match typed.unwrap().command {
            Command::Comment { id, text: words } => {
                assert_eq!((id.as_str(), words.join(" ").as_str()), ("TST-1", text));
            }
            other => panic!("{other:?}"),
        }
        let typed = tool("create").typed(given(json!({ "title": "One", "desc": text })), None);
        match typed.unwrap().command {
            Command::Create { desc, .. } => assert_eq!(desc.as_deref(), Some(text)),
            other => panic!("{other:?}"),
        }
    }
}

#[test]
fn the_line_is_what_a_shell_would_need() {
    let typed = tool("ask").typed(
        given(json!({
            "id": "TST-1", "question": "What's next?", "choice": ["A b", "C"], "pick": "C",
        })),
        None,
    );
    assert_eq!(
        typed.unwrap().line,
        "non ask '--choice=A b' '--choice=C' '--pick=C' TST-1 'What'\\''s next?'"
    );
}

#[test]
fn a_text_that_looks_like_an_option_goes_behind_dashes_in_the_line() {
    let typed = tool("comment").typed(given(json!({ "id": "TST-1", "text": "--json" })), None);
    assert_eq!(typed.unwrap().line, "non comment -- TST-1 --json");
}

#[test]
fn what_doesnt_fit_is_said_in_words() {
    for (name, value, said) in [
        ("claim", json!({}), "`claim` needs `ids`: "),
        (
            "claim",
            json!({ "ids": "TST-1" }),
            "`ids` has to be a list of texts",
        ),
        (
            "next",
            json!({ "limit": "3" }),
            "`limit` has to be a whole number",
        ),
        (
            "next",
            json!({ "limit": 3.5 }),
            "`limit` has to be a whole number",
        ),
        ("next", json!({ "limit": -3 }), "can't be used like that"),
        (
            "view",
            json!({ "id": "TST-1", "all": true }),
            "`view` takes no `all`",
        ),
        ("check", json!({ "id": "TST-1" }), "can't be used like that"),
    ] {
        let Err(why) = tool(name).typed(given(value), None) else {
            panic!("{name} works");
        };
        assert!(
            why.contains(said) && why.ends_with("Nothing was done."),
            "{why}"
        );
        assert!(!why.contains("Usage"), "{why}");
    }
}
