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
    assert!(!tool("write_page").only_looks());
    let mut paths = Vec::new();
    for tool in all() {
        let command = tool
            .path
            .iter()
            .fold(&cli, |command, name| command.find_subcommand(name).unwrap());
        for arg in command.get_arguments() {
            if arg.get_value_parser().type_id() == TypeId::of::<PathBuf>() {
                let name = arg.get_id().as_str();
                assert!(tool.inputs.iter().all(|input| input.name != name), "{name}");
                paths.push((tool.name.clone(), name.to_owned()));
            }
        }
    }
    // Or this test would look at nothing.
    let file = |tool: &str| (tool.to_owned(), "description_file".to_owned());
    assert_eq!(
        paths,
        [
            ("canvas_screen".to_owned(), "file".to_owned()),
            ("canvas_html".to_owned(), "to".to_owned()),
            ("canvas_shot".to_owned(), "to".to_owned()),
            ("review".to_owned(), "file".to_owned()),
            ("write_page".to_owned(), "file".to_owned()),
            ("say".to_owned(), "file".to_owned()),
            file("create"),
            file("edit")
        ]
    );
}

/// Nobody reads of them, but whoever tries one gets to the server, which says who can.
#[test]
fn what_the_help_hides_is_taken_and_not_shown() {
    let edit = tool("edit");
    let shown = edit.takes()["properties"].clone();
    for hidden in ["type", "status", "owner", "done_means", "proof"] {
        assert!(shown.get(hidden).is_none(), "{shown}");
        let typed = edit.typed(given(json!({ "id": "TST-1", hidden: "x" })), None);
        assert!(typed.unwrap().line.unwrap().contains("=x"), "{hidden}");
    }
    let Err(why) = edit.typed(given(json!({ "id": "TST-1", "colour": "red" })), None) else {
        panic!("a colour");
    };
    assert!(
        why.contains("`priority`") && !why.contains("`status`"),
        "{why}"
    );
}

#[test]
fn the_tools_say_what_they_need() {
    for name in ["comment", "resolve", "done"] {
        assert_eq!(
            tool(name).takes()["required"],
            json!(["id", "text"]),
            "{name}"
        );
    }
    for (name, one, other) in [("check", "Pass", "fail"), ("stuck", "why", "clear")] {
        let says = tool(name).says;
        assert!(
            says.contains(one) && says.contains(other) && says.contains(" or "),
            "{says}"
        );
    }
}

#[test]
fn the_tools_can_mark_outside_words() {
    for name in ["create", "edit", "comment"] {
        let words = tool(name).takes()["properties"]["outside"]["description"].to_string();
        assert!(
            words.contains("text") && words.contains("outside the crew"),
            "{words}"
        );
        if name == "edit" {
            assert!(words.contains("whole issue"));
        }
        assert_eq!(
            tool(name).takes()["properties"]["outside"]["type"],
            "boolean",
            "{name}"
        );
    }
}

#[test]
fn a_number_can_have_a_point_where_the_command_takes_one() {
    let edit = tool("edit");
    let shown = edit.takes()["properties"].clone();
    assert_eq!(shown["estimate"]["type"], "number");
    assert_eq!(shown["priority"]["type"], "integer");
    for size in [json!(2.5), json!(3), json!(0)] {
        let typed = edit.typed(given(json!({ "id": "TST-1", "estimate": size })), None);
        match typed.unwrap().command {
            Command::Edit { edits, .. } => assert_eq!(edits.estimate, size.as_f64()),
            other => panic!("{other:?}"),
        }
    }
    for (name, value, kind) in [
        ("estimate", json!("2"), "a number"),
        ("priority", json!(1.5), "a whole number"),
    ] {
        let Err(why) = edit.typed(given(json!({ "id": "TST-1", name: value })), None) else {
            panic!("{name}");
        };
        assert!(
            why.contains(&format!("`{name}` has to be {kind}.")),
            "{why}"
        );
    }
}

#[test]
fn a_text_is_never_taken_for_an_option() {
    for text in [
        "--json",
        "--outside",
        "-",
        "--",
        "help",
        "--clear",
        "-h",
        "",
    ] {
        let typed = tool("comment").typed(given(json!({ "id": "TST-1", "text": text })), None);
        match typed.unwrap().command {
            Command::Comment {
                id, text: words, ..
            } => {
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
        typed.unwrap().line.unwrap(),
        "non ask '--choice=A b' '--choice=C' '--pick=C' TST-1 'What'\\''s next?'"
    );
}

#[test]
fn a_text_that_looks_like_an_option_goes_behind_dashes_in_the_line() {
    for text in ["--json", "help"] {
        let typed = tool("comment").typed(given(json!({ "id": "TST-1", "text": text })), None);
        assert_eq!(
            typed.unwrap().line.unwrap(),
            format!("non comment -- TST-1 {text}")
        );
    }
    let page = tool("page").typed(given(json!({ "page": "new" })), None);
    assert_eq!(page.unwrap().line.unwrap(), "non page -- new");
}

#[test]
fn an_agent_name_beginning_with_a_dash_uses_equals_in_the_line() {
    let typed = tool("mine")
        .typed(given(json!({})), Some("--json"))
        .unwrap();
    assert_eq!(typed.line.unwrap(), "non '--agent=--json' mine");
    assert!(matches!(typed.command, crate::args::Command::Mine));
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

#[test]
fn create_takes_either_a_title_or_a_list() {
    let create = tool("create");
    assert_eq!(create.takes()["properties"]["from"]["type"], "string");
    assert!(create.takes().get("required").is_none());
    assert!(!create.takes().contains_key("oneOf"));
    assert!(create.says.contains("a title or a list"));
    for args in [
        json!({}),
        json!({"title":"One","from":"Two"}),
        json!({"from":"One","desc":"Lost"}),
    ] {
        assert!(create.typed(given(args), None).is_err());
    }
    assert!(
        create
            .typed(given(json!({"from":"- One\n- Two"})), None)
            .is_ok()
    );
}
