//! `non mcp`: the same actions as MCP tools. Each test starts the real program and speaks
//! to it as an agent program does.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::fs;
use std::sync::Arc;

use common::mcp::Mcp;
use common::{Agent, NOT_RUNNING, Server, Team};
use serde_json::{Value, json};

/// Where an agent says that it works. A program that doesn't say it by itself is asked for
/// it as soon as something is to be changed.
fn here(agent: &Agent) -> Value {
    json!(agent.team.plain(agent.folder.to_str().unwrap()))
}

/// Who has an issue, looked up without a command of anybody.
fn who_has(team: &Team, id: &str) -> Value {
    let issue = team.server.store.view_issue(&team.real(id)).unwrap();
    json!(issue.claim.map(|claim| team.plain(&claim.crew)))
}

/// Exactly these. A new command shows up here by itself, and somebody has to decide
/// whether agents need it as a tool.
const TOOLS: [&str; 25] = [
    "areas",
    "ask",
    "ask_answered",
    "ask_list",
    "brief",
    "check",
    "claim",
    "comment",
    "comments",
    "create",
    "done",
    "handoff",
    "learn",
    "list",
    "mine",
    "next",
    "prove",
    "resolve",
    "search",
    "sign_off",
    "sign_on",
    "stuck",
    "unclaim",
    "view",
    "whoami",
];

#[test]
fn it_offers_exactly_these_tools() {
    let team = Team::new();
    let mut mcp = Mcp::start(&team.nobody());
    let listed = mcp.ask("tools/list", json!({}))["result"].clone();
    let tools = listed["tools"].as_array().unwrap();
    let mut names: Vec<&str> = tools
        .iter()
        .map(|tool| tool["name"].as_str().unwrap())
        .collect();
    names.sort_unstable();
    assert_eq!(names, TOOLS);
    for tool in tools {
        assert_eq!(tool["inputSchema"]["type"], "object", "{tool}");
        assert!(!tool["description"].as_str().unwrap().is_empty(), "{tool}");
        // The owner is asked before a tool that could destroy something. None can.
        assert_eq!(tool["annotations"]["destructiveHint"], false, "{tool}");
        assert_eq!(tool["annotations"]["openWorldHint"], false, "{tool}");
    }
    let looks: Vec<&str> = tools
        .iter()
        .filter(|tool| tool["annotations"]["readOnlyHint"] == true)
        .map(|tool| tool["name"].as_str().unwrap())
        .collect();
    let expected = [
        "whoami", "next", "list", "areas", "mine", "view", "comments", "search", "brief",
        "ask_list",
    ];
    assert_eq!(looks, expected);
}

#[test]
fn an_agent_reads_no_more_of_it_than_it_has_to() {
    let team = Team::new();
    let mut mcp = Mcp::silent(&team.nobody());
    let instructions = mcp.begin("2025-11-25")["instructions"].clone();
    // Codex goes by the first 512 when it decides whether a server is of use.
    let size = instructions.as_str().unwrap().chars().count();
    assert!(size <= 512, "{size}");
    // The hints are for the program, and no agent reads them.
    let listed = mcp.ask("tools/list", json!({}))["result"]["tools"].clone();
    let read = listed.as_array().unwrap().iter().map(|tool| {
        let read = json!([tool["name"], tool["description"], tool["inputSchema"]]);
        read.to_string().chars().count()
    });
    let size: usize = read.sum();
    assert!(size <= 8_500, "{size}");
}

#[test]
fn a_tool_that_isnt_there_says_why() {
    let team = Team::new();
    let mut mcp = Mcp::start(&team.nobody());
    let said = mcp.fails("save", json!({}));
    assert!(said.contains("non save"), "{said}");
    let said = mcp.fails("end_claim", json!({}));
    assert!(said.contains("no tool"), "{said}");
}

#[test]
fn an_agent_works_from_the_first_look_to_the_end() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("The crash");
    let mut mcp = Mcp::start(&a);
    // Work is only offered to somebody who is on shift, and that is said.
    let said = mcp.fails("next", json!({}));
    assert!(said.contains("non sign-on"), "{said}");
    mcp.does("sign_on", json!({ "folder": here(&a) }));
    assert!(mcp.does("next", json!({})).contains(&id));
    let claimed = mcp.does("claim", json!({ "ids": [id], "folder": here(&a) }));
    // Word for word what the command says.
    assert_eq!(claimed, "TST-1 is yours. To read it: non brief TST-1");
    assert_eq!(who_has(&team, &id), "agent-a");
    // A text that a command line could take for something else stays as it is.
    for text in ["-", "--json", "It \"works\"\nin two lines"] {
        mcp.does(
            "comment",
            json!({ "id": id, "text": text, "folder": here(&a) }),
        );
        let comments = mcp.does("comments", json!({ "id": id }));
        let shown = text.replace('\n', "\n> ");
        assert!(comments.contains(&format!("> {shown}")), "{comments}");
    }
    let given = json!({ "id": id, "tried": "-", "next": "Go on", "folder": here(&a) });
    mcp.does("handoff", given);
    let given = json!({ "id": id, "text": "It works", "folder": here(&a) });
    let said = mcp.does("done", given);
    assert!(said.starts_with("Your part of TST-1 is done"), "{said}");
    mcp.does("sign_off", json!({ "folder": here(&a) }));
}

#[test]
fn claiming_a_taken_issue_says_to_stand_down() {
    let team = Team::new();
    let (a, b) = (team.agent("agent-a"), team.agent("agent-b"));
    let (id, free) = (team.issue("One"), team.issue("Two"));
    b.does(&["claim", &id]);
    let mut mcp = Mcp::start(&a);
    let said = mcp.fails("claim", json!({ "ids": [id], "folder": here(&a) }));
    let as_typed = a.fails(2, &["claim", &id]);
    assert_eq!(said, format!("STAND DOWN\n{}", as_typed.trim_end()));
    assert_eq!(who_has(&team, &id), "agent-b");
    // Of several it says what came of each.
    let said = mcp.fails("claim", json!({ "ids": [id, free], "folder": here(&a) }));
    assert!(said.starts_with("STAND DOWN\n"), "{said}");
    assert!(said.contains("TST-2 is yours"), "{said}");
    assert_eq!(who_has(&team, &free), "agent-a");
}

#[test]
fn what_only_the_owner_does_isnt_offered() {
    let team = Team::new();
    let mut mcp = Mcp::start(&team.agent("agent-a"));
    let listed = mcp.ask("tools/list", json!({}))["result"].to_string();
    for word in [
        "add_crew",
        "end_claim",
        "mark_done",
        "back_up",
        "trash",
        "take_over",
    ] {
        assert!(!listed.contains(word), "{word}: {listed}");
    }
    // Taking over lets go of what another run has.
    let said = mcp.fails("sign_on", json!({ "take_over": true }));
    assert!(said.contains("takes no `take_over`"), "{said}");
}

#[test]
fn it_looks_from_the_project_and_else_from_the_current_folder() {
    let team = Team::new();
    let (a, b) = (team.agent("agent-a"), team.agent("agent-b"));
    for agent in [&a, &b] {
        let name = team.real(agent.name.as_deref().unwrap());
        fs::write(agent.folder.join(".fleet-agent"), name).unwrap();
    }
    let nobody = team.nobody().at(&a.folder);
    let mut mcp = Mcp::start(&nobody);
    let said = mcp.does("whoami", json!({}));
    assert!(said.starts_with("You are \"agent-a\"."), "{said}");
    let project = b.folder.to_str().unwrap();
    let mut mcp = Mcp::start(&nobody.with("CLAUDE_PROJECT_DIR", project));
    let said = mcp.does("whoami", json!({}));
    assert!(said.starts_with("You are \"agent-b\"."), "{said}");
    // What the agent says itself goes before both.
    let said = mcp.does("whoami", json!({ "folder": here(&a) }));
    assert!(said.starts_with("You are \"agent-a\"."), "{said}");
}

#[test]
fn nothing_is_changed_for_a_folder_that_nobody_named() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("One");
    let mut mcp = Mcp::start(&a);
    let said = mcp.fails("claim", json!({ "ids": [id] }));
    assert!(said.contains("`folder`"), "{said}");
    assert_eq!(who_has(&team, &id), json!(null));
    let said = mcp.fails("claim", json!({ "ids": [id], "folder": "work" }));
    assert!(said.contains("whole path"), "{said}");
    let gone = a.folder.join("gone");
    let said = mcp.fails("claim", json!({ "ids": [id], "folder": gone }));
    assert!(said.contains("may not exist"), "{said}");
    assert_eq!(who_has(&team, &id), json!(null));
    mcp.does("claim", json!({ "ids": [id], "folder": here(&a) }));
}

#[test]
fn without_a_name_it_reads_and_says_how_to_get_one() {
    let team = Team::new();
    let id = team.issue("One");
    let nobody = team.nobody();
    let mut mcp = Mcp::start(&nobody);
    assert!(mcp.does("view", json!({ "id": id })).contains("One"));
    let given = json!({ "id": id, "text": "Hello", "folder": here(&nobody) });
    let said = mcp.fails("comment", given);
    assert!(
        said.starts_with("I don't know which agent you are."),
        "{said}"
    );
    assert!(said.contains(".fleet-agent"), "{said}");
}

#[test]
fn in_claude_code_nothing_is_changed_without_a_word_about_the_conversation() {
    let team = Team::new();
    let id = team.issue("One");
    let claude = team
        .agent("agent-a")
        .with("CLAUDE_CODE_SESSION_ID", "run-1");
    let project = claude.with("CLAUDE_PROJECT_DIR", claude.folder.to_str().unwrap());
    let mut mcp = Mcp::start(&project);
    // The name that it was started with may be an old one by now.
    let said = mcp.fails("claim", json!({ "ids": [id], "folder": here(&claude) }));
    assert!(said.contains("which conversation"), "{said}");
    assert!(said.contains("\nnon claim TST-1\n"), "{said}");
    assert!(said.contains("non hooks show --program claude"), "{said}");
    assert_eq!(who_has(&team, &id), json!(null));
    assert!(mcp.does("list", json!({})).contains(&id));
    // So what the agent types is never taken for another run's.
    claude
        .with("CLAUDE_CODE_SESSION_ID", "run-2")
        .does(&["claim", &id]);
}

#[test]
fn a_closed_server_is_said_and_the_next_call_works() {
    let team = Team::on(Arc::new(Server::start()));
    let a = team.agent("agent-a");
    let id = team.issue("One");
    let nowhere = team.server.folder("no server here");
    let mut command = a.command(&["mcp"]);
    let link = team.server.folder("links").join("home");
    std::os::unix::fs::symlink(&nowhere, &link).unwrap();
    command.env("NONLINEAR_HOME", &link);
    // It starts all the same.
    let mut mcp = Mcp::of(&team, command);
    mcp.begin("2025-11-25");
    let given = json!({ "ids": [id], "folder": here(&a) });
    let said = mcp.fails("claim", given.clone());
    assert_eq!(said, NOT_RUNNING.trim_end());
    fs::remove_file(&link).unwrap();
    std::os::unix::fs::symlink(&team.server.home, &link).unwrap();
    mcp.does("claim", given);
}

#[test]
fn what_is_new_is_told_once() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("One");
    a.does(&["claim", &id]);
    let ask = a.ok(&["ask", &id, "Which?"]);
    team.owner(json!({ "owner": { "answer": { "ask": ask, "answer": "This" } } }));
    let mut mcp = Mcp::start(&a);
    let line = "Answered: TST-1. Run `non view TST-1`.";
    let said = mcp.does("mine", json!({}));
    assert!(said.ends_with(&format!("\n\n{line}")), "{said}");
    // That it was read is said right after the answer went out.
    let since = std::time::Instant::now();
    while mcp.does("mine", json!({})).contains(line) {
        assert!(since.elapsed().as_secs() < 30, "it is told again and again");
    }
}

#[test]
fn what_others_wrote_hides_nothing_and_never_goes_to_the_errors() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("One");
    let mut mcp = Mcp::start(&a);
    let odd = "Private \u{1b}[31mred\u{202e}back";
    mcp.does(
        "comment",
        json!({ "id": id, "text": odd, "folder": here(&a) }),
    );
    let said = mcp.does("comments", json!({ "id": id }));
    // Exactly what the command shows.
    assert_eq!(format!("{said}\n"), a.does(&["comments", &id]));
    assert!(
        said.contains("> Private \u{fffd}[31mred\u{fffd}back"),
        "{said}"
    );
    mcp.fails("view", json!({ "id": "TST-99" }));
    mcp.fails("view", json!({ "it": id }));
    let (left, status, errors) = mcp.end();
    assert_eq!((left, errors.as_str()), (Vec::new(), ""));
    assert!(status.success(), "{status}");
}

#[test]
fn it_ends_when_its_input_ends_even_while_it_waits() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let mut command = a.command(&["mcp"]);
    // Nothing is there, so the call waits for some seconds.
    command.env("NONLINEAR_HOME", a.folder.join("nothing"));
    let mut mcp = Mcp::of(&team, command);
    mcp.begin("2025-11-25");
    mcp.send("tools/call", json!({ "name": "mine", "arguments": {} }));
    let (_, status, errors) = mcp.end();
    assert!(status.success(), "{status}: {errors}");
}

#[test]
fn it_speaks_the_protocol_in_which_each_conversation_has_its_own_program() {
    let team = Team::new();
    let mut mcp = Mcp::silent(&team.nobody());
    // Both programs ask this first, and take an error for a server from before.
    let meta = json!({
        "io.modelcontextprotocol/protocolVersion": "2026-07-28",
        "io.modelcontextprotocol/clientInfo": { "name": "test", "version": "1" },
        "io.modelcontextprotocol/clientCapabilities": {},
    });
    let answer = mcp.ask("server/discover", json!({ "_meta": meta }));
    assert!(answer["error"].is_object(), "{answer}");
    assert_eq!(mcp.begin("2026-07-28")["protocolVersion"], "2025-11-25");
    assert!(mcp.ask("tools/list", json!({}))["result"]["tools"].is_array());
}
