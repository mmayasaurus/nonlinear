//! `non mcp`: the same actions as MCP tools. Each test starts the real program and speaks
//! to it as an agent program does.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::fs;
use std::io::{Read, Write};
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{TryRecvError, channel};
use std::thread;
use std::time::{Duration, Instant};

use common::events::{Session, claude, codex};
use common::fake::{Answer as Says, Fake, Seen};
use common::mcp::{Answer, Mcp};
use common::{Agent, NOT_RUNNING, Server, Team, run, until_read};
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
const TOOLS: [&str; 68] = [
    "areas",
    "ask",
    "ask_answered",
    "ask_list",
    "automations",
    "brief",
    "canvas",
    "canvas_check",
    "canvas_draw",
    "canvas_html",
    "canvas_list",
    "canvas_look",
    "canvas_new",
    "canvas_release",
    "canvas_screen",
    "canvas_shot",
    "canvas_undo",
    "check",
    "check_log",
    "claim",
    "comment",
    "comments",
    "create",
    "cycles",
    "decide_suggestion",
    "done",
    "edit",
    "edit_folder",
    "fields",
    "folder",
    "folders",
    "handoff",
    "learn",
    "list",
    "map",
    "mine",
    "next",
    "note",
    "note_new",
    "notes",
    "opinion",
    "opinions",
    "page",
    "pages",
    "projects",
    "prove",
    "react",
    "read",
    "resolve",
    "review",
    "roadmap",
    "rooms",
    "rules",
    "say",
    "search",
    "set",
    "sign_off",
    "sign_on",
    "stuck",
    "templates",
    "unclaim",
    "update",
    "view",
    "vote",
    "votes",
    "wait",
    "whoami",
    "write_page",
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
    // And one that the program calls by itself.
    assert_eq!(names[0], "Hook");
    assert_eq!(names[1..], TOOLS);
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
        "whoami",
        "canvas",
        "canvas_list",
        "canvas_html",
        "canvas_shot",
        "canvas_check",
        "canvas_look",
        "notes",
        "wait",
        "next",
        "cycles",
        "roadmap",
        "opinions",
        "votes",
        "automations",
        "templates",
        "rules",
        "list",
        "areas",
        "projects",
        "folders",
        "folder",
        "pages",
        "page",
        "mine",
        "view",
        "comments",
        "rooms",
        "search",
        "map",
        "brief",
        "check_log",
        "fields",
        "ask_list",
        "Hook",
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
    // Keep the existing budget. Tools that few agents use are counted beside it.
    let (mut size, mut rooms, mut extra, mut seeing, mut decides) = (0, 0, 0, 0, 0);
    let (mut review, mut opinions, mut releases, mut logs) = (0, 0, 0, 0);
    for tool in listed.as_array().unwrap() {
        let read = json!([tool["name"], tool["description"], tool["inputSchema"]]);
        let length = read.to_string().chars().count();
        match tool["name"].as_str() {
            Some("opinion" | "opinions") => opinions += length,
            Some("rooms" | "say" | "read") => rooms += length,
            Some("review") => review += length,
            Some("canvas_shot" | "canvas_check") => seeing += length,
            // Only for the agents that the owner lets decide, and for whoever can only suggest.
            Some("decide_suggestion") => decides += length,
            // Only once a check on GitHub has failed.
            Some("check_log") => logs += length,
            // Only for whoever was asked for a screen. It names the request, so a newer one stays.
            Some("canvas_release") => releases += length,
            Some(
                "fields" | "set" | "react" | "templates" | "rules" | "cycles" | "roadmap"
                | "update" | "vote" | "votes",
            ) => extra += length,
            _ => size += length,
        }
    }
    assert!(size <= 13_500, "{size}");
    assert!(opinions <= 650, "{opinions}");
    assert!(rooms <= 900, "{rooms}");
    assert!(review <= 250, "{review}");
    assert!(seeing <= 450, "{seeing}");
    assert!(extra <= 1_930, "{extra}");
    assert!(decides <= 400, "{decides}");
    assert!(releases <= 360, "{releases}");
    assert!(logs <= 360, "{logs}");
}

/// The list of tools has no `after`, so the answer has to name it.
#[test]
fn a_long_plan_comes_in_parts_and_says_how_to_go_on() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let plan = json!({ "weeks": 1, "weekday": 1, "ahead": 120, "carry": true });
    team.owner(json!({ "edit": [{ "what": { "team": "TST" }, "changes": [
        { "field": "cycles", "from": null, "to": plan },
    ] }] }));
    let page = a.ok(&["cycles", "--team", "TST"]);
    let (total, next) = (&page["total"], &page["next"]);
    assert_eq!(page["cycles"].as_array().unwrap().len(), 100);
    assert_eq!(page["cycles"][99]["number"], *next);
    let mut mcp = Mcp::start(&a);
    let first = mcp.does("cycles", json!({ "team": "TST" }));
    assert!(
        first.contains(&format!(
            "\n\nCycles {} to {next} of {total}. Later: ",
            page["cycles"][0]["number"]
        )) && first.contains(&format!("cycles --team TST --after {next}."))
            && !first.contains("From the first"),
        "{first}"
    );
    let rest = mcp.does("cycles", json!({ "team": "TST", "after": next }));
    let number = next.as_i64().unwrap() + 1;
    assert!(
        rest.starts_with(&format!("Upcoming · Cycle {number} · "))
            && rest.contains(&format!("\n\nCycles {number} to "))
            && rest.contains(&format!(" of {total}. From the first: "))
            && rest.contains("cycles --team TST --after 0.")
            && !rest.contains("Later: "),
        "{rest}"
    );
    let none = mcp.does("cycles", json!({ "team": "TST", "after": 9999 }));
    assert!(
        none.starts_with("No later cycles. From the first: "),
        "{none}"
    );
    // All of them at once need no such line.
    let mut short = plan.clone();
    short["ahead"] = json!(2);
    team.owner(json!({ "edit": [{ "what": { "team": "TST" }, "changes": [
        { "field": "cycles", "from": plan, "to": short },
    ] }] }));
    let all = a.ok(&["cycles", "--team", "TST"]);
    assert_eq!((&all["before"], &all["next"]), (&json!(0), &Value::Null));
    let all = a.does(&["cycles", "--team", "TST"]);
    assert!(!all.contains("\n\n"), "{all}");
}

#[test]
fn a_tool_in_a_numbered_run_follows_the_number_until_given_a_name() {
    let team = Team::new();
    let run = team.agent("agent-a").after_rename();
    let mut inherited = Mcp::start(&run);
    let mut named = Mcp::of(&team, run.command(&["--agent", "agent-a", "mcp"]));
    named.begin("2025-11-25");
    for (tool, name) in [(&mut inherited, "agent-b"), (&mut named, "agent-a")] {
        let said = tool.does("whoami", json!({"folder":here(&run)}));
        assert!(said.starts_with(&format!("You are \"{name}\".")), "{said}");
    }
}

#[test]
fn a_tool_in_a_retired_numbered_run_stands_down_after_a_rename() {
    let team = Team::new();
    let run = team.agent("agent-a").after_rename();
    let id = run.ok(&["whoami"])["crew"].to_string();
    let mut tool = Mcp::start(&run);
    team.owner(json!({"owner":{"trash":[{"kind":"crew","id":id}]}}));
    let said = tool.fails("mine", json!({"folder":here(&run)}));
    assert!(said.contains("STAND DOWN: stop working."), "{said}");
}

#[test]
fn the_name_can_come_with_the_command_that_starts_it() {
    let team = Team::new();
    team.agent("agent-a");
    let id = team.issue("One");
    let nobody = team.nobody();
    let mut mcp = Mcp::of(&team, nobody.command(&["--agent", "agent-a", "mcp"]));
    mcp.begin("2025-11-25");
    mcp.does("claim", json!({ "ids": [id], "folder": here(&nobody) }));
    assert_eq!(who_has(&team, &id), "agent-a");
}

/// Without it, whoever types the command would be somebody else, or nobody.
#[test]
fn a_command_to_type_has_the_name_that_came_with_the_start() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("One");
    let nobody = Agent {
        name: None,
        ..a.clone()
    }
    .with("CLAUDE_CODE_SESSION_ID", "run-1");
    let start = |name: &str| {
        let mut mcp = Mcp::of(&team, nobody.command(&["--agent", name, "mcp"]));
        mcp.begin("2025-11-25");
        mcp
    };
    let mut mcp = start("agent-a");
    let said = mcp.fails("claim", json!({ "ids": [id] }));
    let line = "non --agent agent-a claim TST-1";
    assert!(said.contains(&format!("\n{line}\n")), "{said}");
    // It works as it stands there.
    nobody.types(line);
    assert_eq!(who_has(&team, &id), "agent-a");
    let said = mcp.fails("save", json!({}));
    assert!(said.ends_with("non --agent agent-a save"), "{said}");
    // The name is quoted like the rest of the line.
    let said = start("it's $me").fails("mine", json!({}));
    assert!(
        said.contains("\nnon --agent 'it'\\''s $me' mine\n"),
        "{said}"
    );
}

#[test]
fn a_name_that_the_crew_doesnt_have_only_reads_and_hears_so() {
    let team = Team::new();
    let id = team.issue("One");
    let mut mcp = Mcp::start(&team.nobody().with("NONLINEAR_AGENT", "nobody-here"));
    // An input that is there and empty is the same as none.
    let said = mcp.does("view", json!({ "id": id, "folder": null }));
    assert!(said.contains("So this only reads."), "{said}");
    assert!(said.contains("One"), "{said}");
}

#[test]
fn it_ends_without_a_word_if_nobody_ever_speaks_to_it() {
    let team = Team::new();
    let (said, status, errors) = Mcp::silent(&team.nobody()).end();
    assert_eq!((said, errors.as_str()), (Vec::new(), ""));
    assert!(status.success(), "{status}");
}

/// Somebody has typed it to see what it does.
#[test]
fn in_a_terminal_it_says_what_it_is_for() {
    let team = Team::new();
    let real = team.nobody().command(&["mcp"]);
    let mut terminal = Command::new("/usr/bin/script");
    #[cfg(target_os = "macos")]
    {
        terminal.args(["-q", "/dev/null"]).arg(real.get_program());
        terminal.args(real.get_args());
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
    terminal.env_clear();
    terminal.stdout(Stdio::piped()).stderr(Stdio::piped());
    // What ends the input in a terminal.
    let said = run(terminal, Some(b"\x04"));
    let refused = said.err.contains("openpty: Operation not permitted")
        || said.err.contains("failed to create pseudo-terminal");
    assert!(!refused || std::env::var_os("CI").is_none(), "{said:?}");
    if refused {
        eprintln!("SKIPPED: nothing gets a terminal here. Run this outside of the sandbox.");
        return;
    }
    assert!(said.out.contains("non hooks show"), "{said:?}");
}

#[test]
fn the_edit_tool_changes_relations() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let (id, one, two) = (team.issue("One"), team.issue("Two"), team.issue("Three"));
    let mut mcp = Mcp::start(&a);
    let folder = here(&a);
    mcp.does("claim", json!({"folder":folder,"ids":[id]}));
    mcp.does(
        "edit",
        json!({"folder":folder,"id":id,"related":[one],"duplicate":[two]}),
    );
    assert_eq!(a.ok(&["view", &id])["links"].as_array().unwrap().len(), 2);
    mcp.does(
        "edit",
        json!({"folder":folder,"id":id,"no_related":[one],"no_duplicate":[two]}),
    );
    assert_eq!(a.ok(&["view", &id])["links"], json!([]));
}

#[test]
fn the_tools_keep_the_origin_of_text() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let mut mcp = Mcp::start(&a);
    let folder = here(&a);
    mcp.does(
        "create",
        json!({"folder":folder, "title":"From elsewhere", "outside":true}),
    );
    assert_eq!(a.ok(&["view", "TST-1"])["outside"], true);
    let canvas = a.ok(&["canvas", "new", "TST-1", "Sketch"]);
    team.agent("agent-b").does(&[
        "canvas",
        "screen",
        &canvas.to_string(),
        "Start",
        "--html",
        "<button data-name='go'>Go</button>",
    ]);
    let html = mcp.does(
        "canvas_html",
        json!({"folder":folder,"canvas":canvas,"name":"Start"}),
    );
    assert!(
        html.contains("Written by someone outside")
            && html.contains("agent-b")
            && html.contains("go"),
        "{html}"
    );
    let id = team.issue("Mine");
    mcp.does("claim", json!({"folder":folder, "ids":[id]}));
    mcp.does(
        "comment",
        json!({"folder":folder, "id":id, "text":"Another voice", "outside":true}),
    );
    let view = a.ok(&["view", &id]);
    assert_eq!(view["comments"][0]["outside"], true);
    assert_eq!(view["outside"], false);
    mcp.does("edit", json!({"folder":folder,"id":id,"desc":"Someone else's words","outside":true,"seen":view["seen"]}));
    assert_eq!(a.ok(&["view", &id])["outside"], true);

    team.owner(json!({"new_page":{"name":"Notes","text":"First line.\nSecond line."}}));
    let read = json!({"folder":folder, "page":"Notes"});
    let shown = mcp.does("page", read);
    assert!(shown.contains("> First line.\n> Second line."), "{shown}");
    mcp.does(
        "write_page",
        json!({"folder":folder, "page":"Notes", "text":"First line.\nSecond line.\n\nLast line."}),
    );
    let old = mcp.does("page", json!({"folder":folder,"page":"Notes","version":1}));
    assert!(old.contains("\nSaved by the owner."), "{old}");
    assert_eq!(
        a.does(&["page", "Notes", "--raw"]),
        "First line.\nSecond line.\n\nLast line."
    );
}

/// The command and the tool say the same about who may suggest and who may decide.
#[test]
fn an_agent_can_only_suggest_or_decide_as_allowed() {
    let team = Team::new();
    let (a, b) = (team.agent("agent-a"), team.agent("agent-b"));
    for agent in [&a, &b] {
        agent.does(&["sign-on"]);
    }
    let text = "First line.\n\nSecond line.\n";
    let page = team.owner(json!({"new_page":{"name":"Lines","text":text}}));
    let named = page.to_string();
    let change =
        |change: Value| team.owner(json!({"owner":{"change_page":{"page":page,"change":change}}}));
    change(json!({"access":{"private":false,"only_owner_writes":true,"suggests":true}}));
    a.does(&["page", &named]);
    let write = [
        "page",
        "write",
        &named,
        "--text",
        "First line.\n\nLast line.\n",
    ];
    let first = a.ok(&write);
    assert_eq!(first["suggested"]["no_why"], true);
    let number = first["suggested"]["ids"][0].to_string();
    let why = a.does(&[&write[..], &["--why", "It is the last one."]].concat());
    assert!(
        why.contains(&format!("suggestion {number}.")) && !why.contains("--why"),
        "{why}"
    );
    assert_eq!(a.does(&["page", &named, "--raw"]), text);
    assert!(
        a.does(&["page", &named])
            .contains("1 suggestion is waiting.")
    );
    let shown = b.does(&["page", &named, "--suggestions"]);
    assert!(
        shown.contains("> Last line.") && shown.contains("> It is the last one."),
        "{shown}"
    );
    assert!(!shown.contains("To decide"), "{shown}");
    // What was read stands in the command for a reply, and without it nothing is sent.
    let read = shown.split("--change ").nth(1).unwrap().trim();
    assert!(
        b.fails(1, &["note", &number, "Good."])
            .contains("Say which revision")
    );
    b.does(&["note", &number, "Good.", "--change", read]);

    let accept = [
        "suggestion",
        &number,
        "--accept",
        "--version",
        "1",
        "--revision",
        read,
    ];
    b.fails(1, &accept);
    change(json!({"deciders":[team.real("agent-b")]}));
    assert!(a.fails(1, &accept).contains("You can’t decide"));
    let mut mcp = Mcp::start(&b);
    let id: i64 = number.parse().unwrap();
    let revision: u32 = read.parse().unwrap();
    let unread = json!({"folder":here(&b),"id":id,"accept":true,"version":1,"revision":revision-1});
    assert!(
        mcp.fails("decide_suggestion", unread)
            .contains("edited this suggestion meanwhile")
    );
    let old = json!({"folder":here(&b),"id":id,"decline":true,"why":"No.","version":0,"revision":revision});
    assert!(
        mcp.fails("decide_suggestion", old)
            .contains("nothing was decided")
    );
    mcp.does(
        "decide_suggestion",
        json!({"folder":here(&b),"id":id,"accept":true,"version":1,"revision":revision}),
    );
    assert_eq!(
        b.does(&["page", &named, "--raw"]),
        "First line.\n\nLast line.\n"
    );
}

#[test]
fn an_agent_changes_its_issue_as_with_the_command() {
    let team = Team::new();
    let (a, b) = (team.agent("agent-a"), team.agent("agent-b"));
    let project = json!({ "team": "TST", "name": "The project" });
    let project = team.owner(json!({ "owner": { "add_project": project } }));
    let (id, other) = (team.issue("The crash"), team.issue("Another"));
    b.does(&["claim", &other]);
    let mut mcp = Mcp::start(&a);
    let folder = here(&a);
    mcp.does("claim", json!({ "ids": [id], "folder": folder }));
    let number = project.to_string();
    let draft = a.ok(&["update", &number, "--health", "on-track", "First"]);
    team.owner(json!({"owner":{"publish_update":{"project":project,"draft":draft,"health":"on_track","text":"First"}}}));
    let plan = a.ok(&["projects", &number]);
    let version = &plan["updates"]["updates"][0]["revision"];
    mcp.does("update",json!({"project":number,"correct":version,"health":"at-risk","text":"Corrected","folder":folder}));
    let plan = a.ok(&["projects", &number]);
    let update = &plan["updates"]["updates"][0];
    assert_eq!(update["text"], "Corrected");
    assert_eq!(update["previous"][0]["text"], "First");
    let listed = mcp.does("projects", json!({}));
    assert!(
        listed.starts_with(&format!("Project {project} · TST · ")),
        "{listed}"
    );
    let seen = a.ok(&["view", &id])["seen"].clone();
    let shown = mcp.does("view", json!({ "id": id }));
    assert!(
        shown.contains(&format!("description number: {seen}\n")),
        "{shown}"
    );
    // A dash is a text here, because nobody reads any input.
    let said = mcp.does(
        "edit",
        json!({
            "id": id, "folder": folder, "priority": 2, "estimate": 2.5, "label": ["ui"],
            "project": project, "blocked_by": [other], "desc": "-", "seen": seen,
        }),
    );
    assert!(said.starts_with("Updated TST-1."), "{said}");
    let there = a.ok(&["view", &id]);
    for (field, is) in [
        ("priority", json!(2)),
        ("estimate", json!(2.5)),
        ("labels", json!(["ui"])),
        ("project", project),
        ("blocked_by", json!([other])),
        ("description", json!("-")),
    ] {
        assert_eq!(there[field], is, "{field}");
    }
    for (value, says) in [
        (
            json!({ "desc": "x", "seen": seen }),
            "The title or description of TST-1 changed",
        ),
        (
            json!({ "status": "Done" }),
            "Only the owner sets a status by hand. ",
        ),
        (json!({ "done_means": ["one", "two"] }), "Only the owner "),
        (json!({ "owner": ["agent-a"] }), "Only the owner "),
        (
            json!({ "description_file": "x" }),
            "`edit` takes no `description_file`.",
        ),
        (json!({ "id": other, "priority": 1 }), "STAND DOWN"),
    ] {
        let mut whole = json!({ "id": id, "folder": folder });
        for (name, value) in value.as_object().unwrap() {
            whole[name] = value.clone();
        }
        let said = mcp.fails("edit", whole);
        assert!(said.starts_with(says), "{value}: {said}");
    }
}

#[test]
fn a_tool_that_isnt_there_says_why() {
    let team = Team::new();
    let mut mcp = Mcp::start(&team.nobody());
    let said = mcp.fails("save", json!({}));
    assert!(said.contains("non save"), "{said}");
    let said = mcp.fails("end_claim", json!({}));
    assert!(said.contains("Unknown tool"), "{said}");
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
    assert!(said.starts_with("Your work on TST-1 is done"), "{said}");
    mcp.does("sign_off", json!({ "folder": here(&a) }));
}

/// The sentence for an agent that the owner retired says to stand down itself. A tool says
/// it as a command does, and not a second time above it.
#[test]
fn a_retired_agent_that_uses_a_tool_is_told_once_to_stand_down() {
    let team = Team::new();
    let a = team.agent("agent-a");
    a.does(&["sign-on"]);
    let mut mcp = Mcp::start(&a);
    let name = nonlinear_wire::name_key(&team.real("agent-a"));
    let crew = team.server.store.crew_keys_by_name().unwrap();
    let (crew, _) = crew.into_iter().find(|(_, key)| *key == name).unwrap();
    let it = json!({ "kind": "crew", "id": crew.to_string() });
    team.owner(json!({ "owner": { "trash": [it] } }));
    let as_typed = a.fails(2, &["next"]);
    assert!(as_typed.contains("STAND DOWN: stop working."), "{as_typed}");
    for tool in ["next", "mine"] {
        let said = mcp.fails(tool, json!({ "folder": here(&a) }));
        assert_eq!(said, as_typed.trim_end(), "{tool}");
    }
}

#[test]
fn claiming_a_taken_issue_says_to_stand_down() {
    let team = Team::new();
    let (a, b) = (team.agent("agent-a"), team.agent("agent-b"));
    let issue =
        |title: &str| team.issue_with(json!({ "title": title, "touches": ["STAND DOWN.txt"] }));
    let (id, free) = (issue("One"), issue("Two"));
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
    assert!(said.contains("STAND DOWN.txt"), "{said}");
    assert_eq!(who_has(&team, &free), "agent-a");
    let next = team.issue("Three");
    team.owner(json!({"owner":{"pause":{"what":{"team":"TST"},"until":null}}}));
    let said = mcp.fails("claim", json!({ "ids": [next], "folder": here(&a) }));
    assert_eq!(said.lines().count(), 1, "{said}");
    assert!(said.contains("STAND DOWN") && said.contains("owner paused"));
}

/// Whoever asks, and also if nobody knows who that is. In a test copy the key is in a file
/// beside the others.
#[test]
fn a_tool_never_uses_the_owners_key() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("One");
    let unknown = team.nobody().with("NONLINEAR_AGENT", "nobody-here");
    for agent in [&a, &team.nobody(), &unknown] {
        let (home, fake) = with_fake(agent, |_| Says::ok(json!([])));
        let key = "the-key-of-the-owner";
        fs::write(home.join("owner.key"), key).unwrap();
        let mut command = agent.command(&["mcp"]);
        command.env("NONLINEAR_HOME", home);
        let mut mcp = Mcp::of(&team, command);
        mcp.begin("2025-11-25");
        for (tool, given) in [
            ("view", json!({ "id": id })),
            ("list", json!({})),
            ("claim", json!({ "ids": [id] })),
            ("comment", json!({ "id": id, "text": "Hello" })),
        ] {
            let mut given = given;
            given["folder"] = here(agent);
            // What came isn't what a server says, and doesn't matter here.
            mcp.uses(tool, given);
        }
        let asked = fake.asked();
        assert!(!asked.is_empty());
        for asked in asked {
            let sent = asked.header("authorization").unwrap();
            assert!(!sent.contains(key), "{}", asked.line);
        }
    }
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
    // `non run` has started Claude Code here, so it is known which run asks.
    let run = nobody
        .with("CLAUDE_PROJECT_DIR", project)
        .with("NONLINEAR_SESSION", "wrapper-1");
    let mut mcp = Mcp::start(&run);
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
    assert!(said.contains("full path"), "{said}");
    let gone = a.folder.join("gone");
    let said = mcp.fails("claim", json!({ "ids": [id], "folder": gone }));
    assert!(said.contains("is missing or inaccessible"), "{said}");
    assert_eq!(who_has(&team, &id), json!(null));
    mcp.does("claim", json!({ "ids": [id], "folder": here(&a) }));
}

#[test]
fn without_a_name_it_reads_and_says_how_to_get_one() {
    let team = Team::new();
    let id = team.issue("One");
    let nobody = team.nobody();
    let mut mcp = Mcp::start(&nobody);
    for read in ["view", "brief"] {
        let said = mcp.does(read, json!({ "id": id }));
        assert!(
            said.contains("One") && said.contains("couldn't identify your agent"),
            "{said}"
        );
        let typed = nobody.does(&[read, &id]);
        assert!(typed.contains("couldn't identify your agent"), "{typed}");
    }
    let given = json!({ "id": id, "text": "Hello", "folder": here(&nobody) });
    let said = mcp.fails("comment", given);
    assert!(
        said.starts_with("Nonlinear couldn't identify your agent."),
        "{said}"
    );
    assert!(said.contains(".fleet-agent"), "{said}");
    // Nobody can type an option or set a variable for a tool. So it names what can be
    // done from here: the folder, the command instead, or the owner.
    let asked = mcp.does("whoami", json!({ "folder": here(&nobody) }));
    for said in [&said, &asked] {
        assert!(!said.contains("- the option --agent NAME"), "{said}");
        assert!(!said.contains("environment variable"), "{said}");
        assert!(
            said.contains("- `folder`: the full path to a folder"),
            "{said}"
        );
        assert!(said.contains("with the option --agent NAME"), "{said}");
        assert!(said.contains("non mcp --agent NAME"), "{said}");
    }
    // The command still names all four.
    let typed = nobody.fails(1, &["comment", &id, "Hello"]);
    assert!(typed.contains("- the option --agent NAME"), "{typed}");
    assert!(
        typed.contains("- the environment variable NONLINEAR_AGENT"),
        "{typed}"
    );
}

#[test]
fn a_tool_that_cannot_tell_who_reads_gives_a_command_that_works() {
    let team = Team::new();
    let id = team.issue("One");
    let a = team.agent("agent-a");
    fs::write(a.folder.join(".fleet-agent"), team.real("agent-a")).unwrap();
    let reader = team
        .nobody()
        .at(&a.folder)
        .with("CLAUDE_CODE_SESSION_ID", "run-1");
    let mut mcp = Mcp::start(&reader);
    for read in ["view", "brief"] {
        let said = mcp.does(read, json!({ "id": id, "folder": here(&reader) }));
        let line = format!("non {read} {id}");
        assert!(said.contains("This reading won't count"), "{said}");
        assert!(said.lines().any(|word| word == line), "{said}");
        assert!(
            !said.contains(".fleet-agent") && !said.contains("in `folder`"),
            "{said}"
        );
        let answer = reader.types(&line);
        assert!(
            answer.contains("One") && !answer.contains("won't count"),
            "{answer}"
        );
    }
}

#[test]
fn a_tool_reports_a_wrong_name_in_the_file_just_once() {
    let team = Team::new();
    let id = team.issue("One");
    let nobody = team.nobody();
    fs::write(nobody.folder.join(".fleet-agent"), team.real("agent-b")).unwrap();
    let mut mcp = Mcp::start(&nobody);
    for read in ["view", "brief"] {
        let said = mcp.does(read, json!({ "id": id, "folder": here(&nobody) }));
        assert!(said.contains("Nobody in the crew has this name"), "{said}");
        assert!(said.contains("This reading won't count"), "{said}");
        assert_eq!(said.matches(".fleet-agent").count(), 1, "{said}");
        assert!(
            !said.contains("couldn't identify your agent") && !said.contains("in `folder`"),
            "{said}"
        );
    }
}

#[test]
fn in_claude_code_nothing_is_changed_without_a_word_about_the_conversation() {
    let team = Team::new();
    let id = team.issue("One");
    let a = team.agent("agent-a");
    let claude = a.with("CLAUDE_CODE_SESSION_ID", "run-1");
    // It is known by either of its two variables.
    let folder = a.folder.to_str().unwrap();
    for one in [&claude, &a.with("CLAUDE_PROJECT_DIR", folder)] {
        let mut mcp = Mcp::start(one);
        let said = mcp.fails("claim", json!({ "ids": [id], "folder": here(&a) }));
        assert!(said.contains("which conversation"), "{said}");
    }
    let project = claude.with("CLAUDE_PROJECT_DIR", folder);
    let mut mcp = Mcp::start(&project);
    // The name that it was started with may be an old one by now.
    let said = mcp.fails("claim", json!({ "ids": [id], "folder": here(&claude) }));
    assert!(said.contains("which conversation"), "{said}");
    assert!(said.contains("\nnon claim TST-1\n"), "{said}");
    assert!(said.contains("non hooks show --program claude"), "{said}");
    // Claude Code can have started a Codex, which has settings of its own.
    assert!(said.contains("non hooks show --program codex"), "{said}");
    assert!(said.contains("called \"nonlinear\""), "{said}");
    assert_eq!(who_has(&team, &id), json!(null));
    assert!(mcp.does("list", json!({})).contains(&id));
    // So what the agent types is never taken for another run's.
    claude
        .with("CLAUDE_CODE_SESSION_ID", "run-2")
        .does(&["claim", &id]);
}

#[test]
fn a_dash_in_an_option_is_never_offered_as_a_command_to_type() {
    let team = Team::new();
    let a = team
        .agent("agent-a")
        .with("CLAUDE_CODE_SESSION_ID", "run-1");
    let mut mcp = Mcp::start(&a);
    for (name, given) in [
        ("edit", json!({"id": "TST-1", "desc": "-", "seen": 1})),
        ("edit", json!({"id": "TST-1", "title": "-", "seen": 1})),
        ("create", json!({"title": "One", "desc": "-"})),
    ] {
        let said = mcp.fails(name, given);
        assert!(
            !said.contains("=-") && said.contains("Only the tool can send this text."),
            "{said}"
        );
    }
    let said = mcp.fails("comment", json!({"id": "TST-1", "text": "-"}));
    assert!(said.contains("non comment -- TST-1 -"), "{said}");
}

/// The other window works on, and what is meant for it isn't used up.
#[test]
fn a_look_without_a_word_counts_for_nobody() {
    let team = Team::new();
    let id = team.issue("One");
    let run = claude("run-1");
    let a = with_hooks(&team, "agent-a", run);
    hook(&a, run, &run.starts(&a.folder, "startup"));
    a.does(&["claim", &id]);
    let ask = a.ok(&["ask", &id, "Which?"]);
    team.owner(json!({ "owner": { "answer": { "ask": ask, "answer": "This" } } }));
    let line = "Answered: TST-1. Run `non view TST-1`.";
    let heard = || {
        let issue = team.server.store.view_issue(&team.real(&id)).unwrap();
        issue.claim.unwrap().last_heard
    };
    let before = heard();
    // The second window in this folder. No hook speaks to its tools.
    let mut second = Mcp::start(&a.with("CLAUDE_CODE_SESSION_ID", "run-2"));
    for (tool, given, typed) in [
        ("mine", json!({}), "non mine"),
        ("whoami", json!({}), "non whoami"),
        ("next", json!({ "limit": 3 }), "non next '--limit=3'"),
        ("list", json!({ "mine": true }), "non list --mine"),
    ] {
        let said = second.fails(tool, given);
        assert!(said.contains("which conversation"), "{tool}: {said}");
        assert!(said.contains(&format!("\n{typed}\n")), "{tool}: {said}");
        assert!(!said.contains(line), "{tool}: {said}");
    }
    // What is the same for everybody is shown, as to somebody without a name.
    for (tool, given) in [
        ("list", json!({})),
        ("view", json!({ "id": id })),
        ("ask_list", json!({})),
    ] {
        let said = second.does(tool, given);
        assert!(!said.contains(line), "{tool}: {said}");
        assert!(!said.contains("You've held the claim"), "{tool}: {said}");
        // An agent would take its own issue for somebody else's.
        let why = "The tool couldn't identify you. These results are for an unnamed agent.";
        assert!(said.starts_with(why), "{tool}: {said}");
    }
    // It is no sign either that the first window is still at work.
    assert_eq!(heard(), before);
    assert!(a.does(&["mine"]).contains(line));
}

#[test]
fn looks_from_two_places_at_once_never_get_what_is_for_the_other() {
    let team = Team::new();
    let id = team.issue("One");
    let run = claude("run-1");
    let (a, b) = (with_hooks(&team, "agent-a", run), team.agent("agent-b"));
    a.does(&["claim", &id]);
    let ask = a.ok(&["ask", &id, "Which?"]);
    team.owner(json!({ "owner": { "answer": { "ask": ask, "answer": "This" } } }));
    for agent in [&a, &b] {
        let name = team.real(agent.name.as_deref().unwrap());
        fs::write(agent.folder.join(".fleet-agent"), name).unwrap();
    }
    let a = Agent { name: None, ..a };
    let there = a.at(&b.folder);
    let mut mcp = Mcp::start(&a);
    says_first(&mut mcp, &a, run, "c1", "mine");
    says_first(&mut mcp, &there, run, "c2", "mine");
    // Whose call comes first, nobody can tell.
    let said = mcp.fails("mine", json!({}));
    assert!(said.contains("one after the other"), "{said}");
    assert!(!said.contains(&id), "{said}");
    says_first(&mut mcp, &a, run, "c3", "mine");
    let said = mcp.does("mine", json!({}));
    assert!(said.contains("Answered: TST-1."), "{said}");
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
    until_read(|| mcp.does("mine", json!({})).contains(line));
}

/// The owner ended its claim, and nothing told it. A refusal that says so is the telling:
/// nothing is put after it, and once that was read, an answer says nothing more of it.
#[test]
fn a_refusal_that_tells_of_a_lost_claim_says_it_once() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("One");
    a.does(&["claim", &id]);
    team.owner(
        json!({ "owner": { "end_claim": { "id": id, "move_to": null, "had": team.shown(&id) } } }),
    );
    let mut mcp = Mcp::start(&a);
    let given = json!({ "id": id, "text": "It works", "folder": here(&a) });
    let refused = mcp.fails("done", given);
    let told = "Your claim on TST-1 ended";
    assert_eq!(refused.matches(told).count(), 1, "{refused}");
    assert_eq!(refused, refused.trim_end(), "nothing stands after it");
    until_read(|| mcp.does("mine", json!({})).contains(told));
}

/// Whoever asked is gone before the whole answer went out, so nobody has read it.
#[test]
fn what_is_new_isnt_marked_as_read_before_the_answer_went_out() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("One");
    a.does(&["claim", &id]);
    // More than a pipe holds.
    let long = "word ".repeat(100_000);
    let comment = a.non_with(&["comment", &id, "-"], Some(long.as_bytes()));
    assert_eq!(comment.code, Some(0), "{comment:?}");
    let ask = a.ok(&["ask", &id, "Which?"]);
    team.owner(json!({ "owner": { "answer": { "ask": ask, "answer": "This" } } }));
    let mut child = a.command(&["mcp"]).stdin(Stdio::piped()).spawn().unwrap();
    let (mut input, mut output) = (child.stdin.take().unwrap(), child.stdout.take().unwrap());
    // Nothing here waits for ever. It is stopped after a minute, or if this fails before.
    let (goes_on, waits) = channel::<()>();
    let ended = thread::spawn(move || {
        let since = Instant::now();
        while child.try_wait().unwrap().is_none() {
            let has_failed = waits.try_recv() == Err(TryRecvError::Disconnected);
            if has_failed || since.elapsed() > Duration::from_secs(60) {
                child.kill().unwrap();
                child.wait().unwrap();
                return false;
            }
            thread::sleep(Duration::from_millis(5));
        }
        true
    });
    let begin = json!({
        "protocolVersion": "2025-11-25", "capabilities": {},
        "clientInfo": { "name": "test", "version": "1" },
    });
    let call = json!({ "name": "comments", "arguments": { "id": id } });
    for message in [
        json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize", "params": begin }),
        json!({ "jsonrpc": "2.0", "method": "notifications/initialized" }),
        json!({ "jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": call }),
    ] {
        writeln!(input, "{}", team.real(&message.to_string())).unwrap();
    }
    // All of the first answer, and the beginning of the second.
    let mut byte = [0];
    while byte != *b"\n" {
        output.read_exact(&mut byte).unwrap();
    }
    output.read_exact(&mut byte).unwrap();
    // The rest is stuck. If it had been said already that it was read, that would arrive
    // before all of these are through, each of which starts a program and asks more.
    for _ in 0..10 {
        team.nobody().does(&["list"]);
    }
    drop((input, output));
    assert!(ended.join().unwrap(), "it doesn't end");
    drop(goes_on);
    assert!(a.does(&["mine"]).contains("Answered: TST-1."));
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

/// A line with half of an emoji in it, as JavaScript writes one that it has cut, or with
/// bytes that aren't UTF-8. Whoever asked would wait for ever.
#[test]
fn a_text_that_was_cut_in_the_middle_of_a_character_gets_an_answer() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("One");
    let mut mcp = Mcp::start(&a);
    let given = json!({ "id": id, "text": "Half: HERE", "folder": here(&a) });
    let params = json!({ "name": "comment", "arguments": given });
    let line = json!({ "jsonrpc": "2.0", "id": 77, "method": "tools/call", "params": params });
    let line = team.real(&line.to_string());
    let (before, after) = line.split_once("HERE").unwrap();
    for half in [&br"\ud83d"[..], br"\uDE00", b"\xf0\x9f"] {
        mcp.write_bytes(&[before.as_bytes(), half, after.as_bytes(), b"\n"].concat());
        let answer = mcp.read();
        assert_eq!(answer["id"], 77, "{answer}");
        assert!(!Answer::of(&answer).error, "{answer}");
    }
    let said = mcp.does("comments", json!({ "id": id }));
    assert_eq!(said.matches("> Half: \u{fffd}").count(), 3, "{said}");
    // Nothing else is lost, however long it is.
    let long = "Größe \u{1f600} \\ud83d \\ ".repeat(3_000);
    let given = json!({ "id": id, "text": long, "folder": here(&a) });
    mcp.does("comment", given);
    assert!(
        mcp.does("comments", json!({ "id": id }))
            .contains(long.trim_end())
    );
}

/// More than anybody sends. The next call works all the same.
#[test]
fn a_line_that_is_far_too_long_ends_nothing() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("One");
    let mut mcp = Mcp::start(&a);
    let text = "\u{e9}".repeat(9 * 1024 * 1024);
    let given = json!({ "id": id, "text": text, "folder": here(&a) });
    let answer = mcp.ask(
        "tools/call",
        json!({ "name": "comment", "arguments": given }),
    );
    assert!(answer["error"].is_object(), "{answer}");
    assert!(mcp.does("view", json!({ "id": id })).contains("One"));
}

#[test]
fn it_ends_when_its_input_ends_even_while_it_waits() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let (home, fake) = hanging(&a);
    let mut command = a.command(&["mcp"]);
    command.env("NONLINEAR_HOME", home);
    let mut mcp = Mcp::of(&team, command);
    mcp.begin("2025-11-25");
    mcp.send("tools/call", json!({ "name": "mine", "arguments": {} }));
    let since = Instant::now();
    while fake.asked().is_empty() {
        assert!(since.elapsed() < Duration::from_secs(60), "it doesn't ask");
        thread::sleep(Duration::from_millis(5));
    }
    // The call would hang for 40 seconds: 20, and once more.
    let since = Instant::now();
    let (_, status, errors) = mcp.end();
    assert!(status.success(), "{status}: {errors}");
    assert!(since.elapsed() < Duration::from_secs(25));
}

/// A data folder with the keys of the real one, in which something listens that shows who it
/// is and then does this.
fn with_fake(agent: &Agent, answer: impl FnMut(&Seen) -> Says + Send + 'static) -> (PathBuf, Fake) {
    let home = agent
        .team
        .server
        .folder("hanging")
        .join(agent.folder.file_name().unwrap());
    fs::create_dir_all(&home).unwrap();
    for file in ["keys.json", "read.key"] {
        fs::copy(agent.team.server.home.join(file), home.join(file)).unwrap();
    }
    let fake = Fake::on(&home, answer);
    (home, fake)
}

/// The same, and it never says anything.
fn hanging(agent: &Agent) -> (PathBuf, Fake) {
    with_fake(agent, |_| Says::Silence)
}

/// Each answer comes in time, and all of them together don't.
#[test]
fn many_claims_at_a_slow_server_end_in_time_too() {
    let team = Team::new();
    let a = team.agent("agent-a").with("NON_TEST_A_TOOL", "3");
    let (home, fake) = with_fake(&a, |_| {
        thread::sleep(Duration::from_millis(500));
        Says::Json(400, json!({ "message": "Not now.", "detail": null }))
    });
    let mut command = a.command(&["mcp"]);
    command.env("NONLINEAR_HOME", home);
    let mut mcp = Mcp::of(&team, command);
    mcp.begin("2025-11-25");
    let ids: Vec<String> = (1..=20).map(|number| format!("TST-{number}")).collect();
    let said = mcp.fails("claim", json!({ "ids": ids, "folder": here(&a) }));
    assert!(said.contains("Not attempted: "), "{said}");
    assert!(said.contains("TST-20"), "{said}");
    assert!(fake.asked().len() < ids.len(), "{said}");
}

/// Some of them worked, and that isn't all that was asked for.
#[test]
fn claims_that_werent_tried_are_no_success() {
    let team = Team::new();
    let a = team.agent("agent-a").with("NON_TEST_A_TOOL", "3");
    let (home, _fake) = with_fake(&a, |_| {
        thread::sleep(Duration::from_millis(500));
        // Whatever it says, it is a yes.
        Says::ok(json!({}))
    });
    let mut command = a.command(&["mcp"]);
    command.env("NONLINEAR_HOME", home);
    let mut mcp = Mcp::of(&team, command);
    mcp.begin("2025-11-25");
    let ids: Vec<String> = (1..=20).map(|number| format!("TST-{number}")).collect();
    let said = mcp.fails("claim", json!({ "ids": ids, "folder": here(&a) }));
    assert!(said.contains("TST-1 is yours."), "{said}");
    assert!(said.contains("Not attempted: "), "{said}");
}

/// The program would stop waiting by itself, and its agent would only read that a tool took
/// too long.
#[test]
fn a_tool_gives_up_by_itself_and_says_what_isnt_known() {
    let team = Team::new();
    let a = team.agent("agent-a").with("NON_TEST_A_TOOL", "15");
    let (first, second) = (team.issue("One"), team.issue("Two"));
    let (home, fake) = hanging(&a);
    let mut command = a.command(&["mcp"]);
    command.env("NONLINEAR_HOME", home);
    let mut mcp = Mcp::of(&team, command);
    mcp.begin("2025-11-25");
    let given = json!({ "ids": [first, second], "folder": here(&a) });
    let said = mcp.fails("claim", given);
    assert!(said.contains("Nonlinear hasn't answered for "), "{said}");
    assert!(said.contains("Claim status unknown for TST-1."), "{said}");
    assert!(said.contains("Not attempted: TST-2."), "{said}");
    // Not a second time, and not for the second one.
    assert_eq!(fake.asked().len(), 1);
}

/// The agent has read the answer, and its program ends. Otherwise the next one that starts
/// would tell the same again.
#[test]
fn what_was_read_last_is_still_marked_as_read() {
    let team = Team::new();
    let a = team.agent("agent-a");
    // The word that it was read has to be on its way, and heard to its end. That is given a
    // second. On a busy Mac that can be too little, so it is tried again then.
    let heard = (0..5).any(|_| {
        let heard = Arc::new(AtomicBool::new(false));
        let hears = Arc::clone(&heard);
        let (home, _fake) = with_fake(&a, move |seen| {
            if seen.json()["op"]["told"].is_object() {
                thread::sleep(Duration::from_millis(200));
                hears.store(true, Ordering::SeqCst);
                return Says::ok(json!(null));
            }
            let notice = json!({ "line": "Answered: TST-1.", "asks": [] });
            Says::Json(200, json!({ "ok": [], "notice": notice }))
        });
        let mut command = a.command(&["mcp"]);
        command.env("NONLINEAR_HOME", home);
        let mut mcp = Mcp::of(&team, command);
        mcp.begin("2025-11-25");
        let said = mcp.does("mine", json!({}));
        assert!(said.ends_with("Answered: TST-1."), "{said}");
        let (_, status, errors) = mcp.end();
        assert!(status.success(), "{status}: {errors}");
        heard.load(Ordering::SeqCst)
    });
    assert!(heard, "it ends before that was heard");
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

/// An agent whose program runs the hooks that `non hooks show` prints.
fn with_hooks<'a>(team: &'a Team, name: &str, session: Session) -> Agent<'a> {
    let agent = team.agent(name).with("NON_TEST_LONGEST", "60");
    let temporary = team.server.folder(&team.real(&format!("temporary {name}")));
    let agent = agent.with("TMPDIR", temporary.to_str().unwrap());
    match session.program {
        // Claude Code gives `non mcp` the name that it starts with, and nothing later.
        "claude" => {
            let project = agent.folder.to_str().unwrap().to_owned();
            let agent = agent.with("CLAUDE_PROJECT_DIR", &project);
            agent.with("CLAUDE_CODE_SESSION_ID", session.name)
        }
        _ => agent,
    }
}

fn hook(agent: &Agent, session: Session, event: &Value) {
    let words = ["hook", "--program", session.program];
    let said = agent.non_with(&words, Some(event.to_string().as_bytes()));
    assert_eq!((said.code, said.err.as_str()), (Some(0), ""), "{event}");
}

/// What the program does before it uses a tool, by the settings that `non hooks show`
/// prints and by what its documentation says of them.
fn says_first(mcp: &mut Mcp, agent: &Agent, session: Session, call: &str, tool: &str) {
    let show = ["hooks", "show", "--program", session.program];
    let settings = agent.ok(&show)["settings"].clone();
    let group = &settings["hooks"]["PreToolUse"][1];
    // A pattern that no name with a capital fits.
    assert_eq!(group["matcher"], "mcp__nonlinear__[a-z].*");
    let hook = &group["hooks"][0];
    assert_eq!(
        (&hook["type"], &hook["server"]),
        (&json!("mcp_tool"), &json!("nonlinear"))
    );
    let event = json!({
        "session_id": agent.team.run(session.name),
        "cwd": agent.folder,
        "hook_event_name": "PreToolUse",
        "tool_name": format!("mcp__nonlinear__{tool}"),
        "tool_input": {},
        "tool_use_id": call,
    });
    let mut given = hook["input"].clone();
    for value in given.as_object_mut().unwrap().values_mut() {
        let text = value.as_str().unwrap();
        if let Some(name) = text
            .strip_prefix("${")
            .and_then(|text| text.strip_suffix('}'))
        {
            *value = event[name].clone();
        }
    }
    assert_eq!(mcp.does(hook["tool"].as_str().unwrap(), given), "{}");
}

#[test]
fn a_cleared_conversation_goes_on_with_its_issue_through_the_tools() {
    for (first, second) in [
        (claude("run-1"), claude("run-2")),
        (codex("run-1"), codex("run-2")),
    ] {
        let team = Team::new();
        let id = team.issue("One");
        let a = with_hooks(&team, "agent-a", first);
        hook(&a, first, &first.starts(&a.folder, "startup"));
        let mut mcp = Mcp::start(&a);
        says_first(&mut mcp, &a, first, "c1", "claim");
        mcp.does("claim", json!({ "ids": [id] }));
        // The name that the program gave it at its start stays the old one.
        hook(&a, first, &first.ends(&a.folder, "clear"));
        hook(&a, second, &second.starts(&a.folder, "clear"));
        // The old name is never said, also not to look.
        if second.program == "claude" {
            let said = mcp.fails("mine", json!({}));
            assert!(said.contains("which conversation"), "{said}");
        }
        says_first(&mut mcp, &a, second, "c2", "mine");
        let said = mcp.does("mine", json!({}));
        assert!(said.contains(&id), "{said}");
        says_first(&mut mcp, &a, second, "c3", "comment");
        mcp.does("comment", json!({ "id": id, "text": "Still here" }));
        // It is the same run as the agent's own commands and hooks are, so nobody is
        // kept out.
        let commands = a.with("CLAUDE_CODE_SESSION_ID", second.name);
        if second.program == "claude" {
            commands.does(&["comment", &id, "And here"]);
        }
        assert_eq!(who_has(&team, &id), "agent-a");
    }
}

#[test]
fn a_second_window_never_works_for_the_first_one() {
    for (first, second) in [
        (claude("run-1"), claude("run-2")),
        (codex("run-1"), codex("run-2")),
    ] {
        let team = Team::new();
        let id = team.issue("One");
        let a = with_hooks(&team, "agent-a", first);
        hook(&a, first, &first.starts(&a.folder, "startup"));
        let (mut one, mut two) = (Mcp::start(&a), Mcp::start(&a));
        says_first(&mut one, &a, first, "c1", "claim");
        one.does("claim", json!({ "ids": [id] }));
        says_first(&mut two, &a, second, "d1", "unclaim");
        let said = two.fails("unclaim", json!({ "id": id }));
        assert!(said.starts_with("STAND DOWN\n"), "{said}");
        assert_eq!(who_has(&team, &id), "agent-a");
    }
}

/// Claude Code hands its own names on to a Codex that it has started.
#[test]
fn a_codex_inside_claude_code_is_one_run_for_its_hooks_and_its_tools() {
    let team = Team::new();
    let id = team.issue("One");
    let run = codex("run-2");
    let a = with_hooks(&team, "agent-a", run).with("CLAUDE_CODE_SESSION_ID", "run-1");
    hook(&a, run, &run.starts(&a.folder, "startup"));
    let mut mcp = Mcp::start(&a);
    says_first(&mut mcp, &a, run, "c1", "claim");
    mcp.does("claim", json!({ "ids": [id] }));
    assert_eq!(who_has(&team, &id), "agent-a");
}

#[test]
fn a_word_counts_for_one_call() {
    let team = Team::new();
    let (first, second) = (team.issue("One"), team.issue("Two"));
    let run = claude("run-1");
    let a = with_hooks(&team, "agent-a", run);
    let mut mcp = Mcp::start(&a);
    says_first(&mut mcp, &a, run, "c1", "claim");
    mcp.does("claim", json!({ "ids": [first] }));
    let said = mcp.fails("claim", json!({ "ids": [second] }));
    assert!(said.contains("which conversation"), "{said}");
    assert_eq!(who_has(&team, &second), json!(null));
}

#[test]
fn helpers_in_two_folders_at_once_each_get_their_own_or_nothing() {
    let team = Team::new();
    let (first, second) = (team.issue("One"), team.issue("Two"));
    let run = claude("run-1");
    let (a, b) = (with_hooks(&team, "agent-a", run), team.agent("agent-b"));
    // Each folder says who works there, as worktrees do.
    for agent in [&a, &b] {
        let name = team.real(agent.name.as_deref().unwrap());
        fs::write(agent.folder.join(".fleet-agent"), name).unwrap();
    }
    let a = Agent { name: None, ..a };
    let there = a.at(&b.folder);
    let mut mcp = Mcp::start(&a);
    says_first(&mut mcp, &a, run, "c1", "claim");
    says_first(&mut mcp, &there, run, "c2", "claim");
    let said = mcp.fails("claim", json!({ "ids": [second] }));
    assert!(said.contains("one after the other"), "{said}");
    assert_eq!(who_has(&team, &second), json!(null));
    // Again, now each for itself.
    says_first(&mut mcp, &there, run, "c3", "claim");
    mcp.does("claim", json!({ "ids": [second] }));
    assert_eq!(who_has(&team, &second), "agent-b");
    // If the program names each call, nothing has to be done again.
    let third = team.issue("Three");
    says_first(&mut mcp, &a, run, "c4", "claim");
    says_first(&mut mcp, &there, run, "c5", "claim");
    for (id, call, who) in [(&third, "c5", "agent-b"), (&first, "c4", "agent-a")] {
        let answer = mcp.ask(
            "tools/call",
            json!({ "name": "claim", "arguments": { "ids": [id] }, "_meta": { "a/name": call } }),
        );
        let answer = Answer::of(&answer);
        assert!(!answer.error, "{answer:?}");
        assert_eq!(who_has(&team, id), who);
    }
}

#[test]
fn what_the_agent_says_about_its_folder_goes_first() {
    let team = Team::new();
    let id = team.issue("One");
    let run = claude("run-1");
    let a = with_hooks(&team, "agent-a", run);
    let elsewhere = a.at(&team.server.folder(&team.real("elsewhere agent-a")));
    let mut mcp = Mcp::start(&a);
    says_first(&mut mcp, &a, run, "c1", "claim");
    mcp.does("claim", json!({ "ids": [id], "folder": here(&elsewhere) }));
    let said = elsewhere
        .with("CLAUDE_CODE_SESSION_ID", "run-1")
        .does(&["whoami"]);
    assert!(said.contains("elsewhere agent-a"), "{said}");
}

/// An agent whose folder says who it is, and a folder beside it that is nobody's.
fn beside_nobodys<'a>(team: &'a Team, session: Session) -> (Agent<'a>, Agent<'a>) {
    let a = with_hooks(team, "agent-a", session);
    fs::write(a.folder.join(".fleet-agent"), team.real("agent-a")).unwrap();
    let a = Agent { name: None, ..a };
    let folder = team
        .server
        .folder(&format!("nobody's {}", team.real("TST")));
    let there = a.at(&folder);
    (a, there)
}

#[test]
fn a_folder_that_is_nobodys_counts_for_the_one_where_the_program_started() {
    let team = Team::new();
    let run = claude("run-1");
    let (a, there) = beside_nobodys(&team, run);
    let (first, second) = (team.issue("One"), team.issue("Two"));
    let mut mcp = Mcp::start(&a);
    says_first(&mut mcp, &there, run, "c1", "claim");
    mcp.does("claim", json!({ "ids": [first] }));
    // Whoever says it, it is the same folder.
    says_first(&mut mcp, &there, run, "c2", "claim");
    mcp.does("claim", json!({ "ids": [second], "folder": here(&there) }));
    for id in [&first, &second] {
        assert_eq!(who_has(&team, id), "agent-a");
    }
    // It is the run that the agent's own commands are in.
    a.does(&["comment", &second, "Still here"]);
}

/// Claude Code was started in the folder of agent-a, and a helper works in the one of agent-b.
/// Both folders say who works there.
fn with_a_helper<'a>(team: &'a Team, session: Session) -> (Agent<'a>, Agent<'a>) {
    let (a, b) = (with_hooks(team, "agent-a", session), team.agent("agent-b"));
    for agent in [&a, &b] {
        let name = team.real(agent.name.as_deref().unwrap());
        fs::write(agent.folder.join(".fleet-agent"), name).unwrap();
    }
    let a = Agent { name: None, ..a };
    let helper = a.at(&b.folder);
    (a, helper)
}

/// The program has said where the call comes from. A folder that is nobody's says nothing
/// against that.
#[test]
fn a_helper_that_names_a_folder_that_is_nobodys_stays_who_it_is() {
    let team = Team::new();
    let (first, second) = (team.issue("One"), team.issue("Two"));
    let run = claude("run-1");
    let (a, helper) = with_a_helper(&team, run);
    a.does(&["claim", &first]);
    let ask = a.ok(&["ask", &first, "Which?"]);
    team.owner(json!({ "owner": { "answer": { "ask": ask, "answer": "This" } } }));
    let nobodys = here(&team.nobody());
    let mut mcp = Mcp::start(&a);
    says_first(&mut mcp, &helper, run, "c1", "claim");
    mcp.does("claim", json!({ "ids": [second], "folder": nobodys }));
    assert_eq!(who_has(&team, &second), "agent-b");
    says_first(&mut mcp, &helper, run, "c2", "mine");
    let said = mcp.does("mine", json!({ "folder": nobodys }));
    assert!(said.contains(&second), "{said}");
    assert!(!said.contains(&first), "{said}");
    says_first(&mut mcp, &helper, run, "c3", "done");
    let given = json!({ "id": first, "text": "It works", "folder": nobodys });
    let said = mcp.fails("done", given);
    assert!(said.starts_with("STAND DOWN\n"), "{said}");
    assert_eq!(who_has(&team, &first), "agent-a");
    assert!(a.does(&["mine"]).contains("Answered: TST-1."));
}

/// Its name went with it, and nobody else's takes its place.
#[test]
fn a_helper_whose_folder_is_gone_works_for_nobody_else() {
    let team = Team::new();
    let id = team.issue("One");
    let run = claude("run-1");
    let (a, helper) = with_a_helper(&team, run);
    let mut mcp = Mcp::start(&a);
    says_first(&mut mcp, &helper, run, "c1", "claim");
    fs::rename(&helper.folder, helper.folder.with_extension("away")).unwrap();
    let said = mcp.fails("claim", json!({ "ids": [id] }));
    assert!(said.contains("is gone"), "{said}");
    assert_eq!(who_has(&team, &id), json!(null));
}

/// Two helpers look at the same moment, and the calls carry no names. Both words are thrown
/// away with the first call, so nothing is known about the second one either. What is the same
/// for everybody is shown to both, and nothing that is meant for one of them is used up,
/// whichever program it is and whoever has started it.
#[test]
fn what_is_the_same_for_everybody_is_shown_to_two_at_once() {
    for (run, in_non_run) in [
        (claude("run-1"), false),
        (claude("run-1"), true),
        (codex("run-1"), false),
        (codex("run-1"), true),
    ] {
        let how = format!("{} {in_non_run}", run.program);
        let team = Team::new();
        let id = team.issue("One");
        let (mut a, mut helper) = with_a_helper(&team, run);
        if in_non_run {
            for agent in [&mut a, &mut helper] {
                let named = agent.with("NONLINEAR_SESSION", "wrapper-1");
                *agent = named.with("NONLINEAR_PROGRAM", run.program);
            }
        }
        a.does(&["claim", &id]);
        let ask = a.ok(&["ask", &id, "Which?"]);
        team.owner(json!({ "owner": { "answer": { "ask": ask, "answer": "This" } } }));
        let heard = || {
            let issue = team.server.store.view_issue(&team.real(&id)).unwrap();
            issue.claim.unwrap().last_heard
        };
        let before = heard();
        let mut mcp = Mcp::start(&a);
        let say_both = |mcp: &mut Mcp, tool: &str| {
            says_first(mcp, &a, run, "c1", tool);
            says_first(mcp, &helper, run, "c2", tool);
        };
        say_both(&mut mcp, "view");
        for call in ["first", "second"] {
            let said = mcp.does("view", json!({ "id": id }));
            assert!(said.contains("One"), "{how}, {call}: {said}");
            assert!(!said.contains("Answered: "), "{how}, {call}: {said}");
            assert!(
                !said.contains("You've held the claim"),
                "{how}, {call}: {said}"
            );
        }
        // What is somebody's own isn't, and nothing is changed.
        let comment = json!({ "id": id, "text": "Hello" });
        for (tool, given) in [
            ("mine", json!({})),
            ("whoami", json!({})),
            ("comment", comment),
        ] {
            say_both(&mut mcp, tool);
            let said = mcp.fails(tool, given.clone());
            assert!(said.contains("one after the other"), "{how}: {said}");
            let said = mcp.fails(tool, given);
            // Only in plain Claude Code a folder isn't enough to know who it is.
            let helps = match (run.program, in_non_run) {
                ("claude", false) => "Type it as a command",
                _ => "do the same again with `folder`",
            };
            assert!(said.contains(helps), "{how}, {tool}: {said}");
        }
        assert_eq!(heard(), before, "{how}");
        assert!(a.does(&["mine"]).contains("Answered: TST-1."), "{how}");
        if (run.program, in_non_run) != ("claude", false) {
            let said = mcp.does("mine", json!({ "folder": here(&a) }));
            assert!(said.contains(&id), "{how}: {said}");
        }
    }
}

#[test]
fn a_folder_whose_name_ends_in_a_space_is_found() {
    let team = Team::new();
    let id = team.issue("One");
    let run = claude("run-1");
    let (a, _) = with_a_helper(&team, run);
    let odd = team.server.folder(&format!("odd {} ", team.real("TST")));
    fs::write(odd.join(".fleet-agent"), team.real("agent-b")).unwrap();
    let mut mcp = Mcp::start(&a);
    says_first(&mut mcp, &a.at(&odd), run, "c1", "claim");
    mcp.does("claim", json!({ "ids": [id] }));
    assert_eq!(who_has(&team, &id), "agent-b");
}

/// Whoever types a command in there is in the real folder, and so is a tool.
#[test]
fn a_link_into_somebodys_folder_is_that_folder() {
    let team = Team::new();
    let (first, second) = (team.issue("One"), team.issue("Two"));
    let run = claude("run-1");
    let (a, helper) = with_a_helper(&team, run);
    let below = helper.folder.join("below");
    fs::create_dir(&below).unwrap();
    let links = team.server.folder(&format!("links {}", team.real("TST")));
    let (link, nowhere) = (links.join("link"), links.join("nowhere"));
    std::os::unix::fs::symlink(&below, &link).unwrap();
    std::os::unix::fs::symlink(links.join("nothing"), &nowhere).unwrap();
    let mut mcp = Mcp::start(&a);
    says_first(&mut mcp, &a, run, "c1", "claim");
    mcp.does(
        "claim",
        json!({ "ids": [first], "folder": here(&a.at(&link)) }),
    );
    assert_eq!(who_has(&team, &first), "agent-b");
    // One that leads nowhere is no folder.
    says_first(&mut mcp, &a, run, "c2", "claim");
    let given = json!({ "ids": [second], "folder": here(&a.at(&nowhere)) });
    let said = mcp.fails("claim", given);
    assert!(said.contains("is missing or inaccessible"), "{said}");
    assert_eq!(who_has(&team, &second), json!(null));
    // The same if the program says the link.
    says_first(&mut mcp, &a.at(&link), run, "c3", "claim");
    mcp.does("claim", json!({ "ids": [second] }));
    assert_eq!(who_has(&team, &second), "agent-b");
}

#[test]
fn a_folder_that_is_gone_leads_to_saying_one() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("One");
    let run = claude("run-1");
    let gone = |name: &str| {
        let folder = team.server.folder(&format!("{name} {}", team.real("TST")));
        (folder.clone(), move || fs::remove_dir(&folder).unwrap())
    };
    // Where a program was started that says no folder.
    let (folder, goes) = gone("gone");
    let mut mcp = Mcp::start(&a.at(&folder));
    goes();
    // Where Claude Code was started, and where its hook says that the agent is.
    let (folder, goes) = gone("gone too");
    let there = a.at(&folder);
    let mut claude_mcp = Mcp::start(&there.with("CLAUDE_PROJECT_DIR", folder.to_str().unwrap()));
    says_first(&mut claude_mcp, &there, run, "c1", "claim");
    goes();
    let claim = json!({ "ids": [id] });
    for said in [
        mcp.fails("view", json!({ "id": id })),
        claude_mcp.fails("claim", claim),
        claude_mcp.fails("view", json!({ "id": id })),
    ] {
        assert!(said.contains("is gone"), "{said}");
        assert!(said.contains("do the same again with `folder`"), "{said}");
    }
    assert_eq!(who_has(&team, &id), json!(null));
    for mcp in [&mut mcp, &mut claude_mcp] {
        mcp.does("view", json!({ "id": id, "folder": here(&a) }));
    }
    says_first(&mut claude_mcp, &a, run, "c2", "claim");
    claude_mcp.does("claim", json!({ "ids": [id], "folder": here(&a) }));
}

/// The owner says no to a call, and its word stays behind.
#[test]
fn what_is_said_about_two_calls_is_true_for_one_alone() {
    let team = Team::new();
    let id = team.issue("One");
    let (first, second) = (claude("run-1"), claude("run-2"));
    let a = with_hooks(&team, "agent-a", first);
    let mut mcp = Mcp::start(&a);
    says_first(&mut mcp, &a, first, "c1", "comment");
    says_first(&mut mcp, &a, second, "c2", "comment");
    let given = json!({ "id": id, "text": "Hello" });
    let said = mcp.fails("comment", given.clone());
    assert!(
        said.contains("or an earlier one was never carried out"),
        "{said}"
    );
    // The other one of two that did come at once hears this. The hook is there and works.
    let said = mcp.fails("comment", given);
    assert!(said.contains("If this comes each time"), "{said}");
}

#[test]
fn only_the_last_claims_notice_counts_as_read() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let (home, fake) = with_fake(&a, |seen| {
        if seen.json()["op"]["told"].is_object() {
            return Says::ok(Value::Null);
        }
        let call = seen.json();
        let id = call["op"]["claim"]["id"].as_str().unwrap();
        if id.ends_with("-3") {
            return Says::ok(json!({}));
        }
        let notice = json!({ "line": format!("News about {id}."), "asks": [] });
        Says::Json(200, json!({ "ok": {}, "notice": notice }))
    });
    let mut command = a.command(&["mcp"]);
    command.env("NONLINEAR_HOME", home);
    let mut mcp = Mcp::of(&team, command);
    mcp.begin("2025-11-25");
    let said = mcp.does(
        "claim",
        json!({ "ids": ["TST-1", "TST-2"], "folder": here(&a) }),
    );
    assert_eq!(
        said,
        "TST-1 is yours.\nTST-2 is yours.\n\nNews about TST-2."
    );
    // The assignment may have ended between the two replies.
    let said = mcp.does(
        "claim",
        json!({ "ids": ["TST-1", "TST-3"], "folder": here(&a) }),
    );
    assert!(!said.contains("News"), "{said}");
    let asked = fake.asked();
    assert_eq!(asked[0].json()["is_read"], false);
    assert_eq!(asked[1].json()["is_read"], true);
}

#[test]
fn in_non_run_a_name_from_before_clearing_never_leads_to_taking_over() {
    let team = Team::new();
    let id = team.issue("One");
    let (first, second) = (claude("run-1"), claude("run-2"));
    let a = with_hooks(&team, "agent-a", first)
        .with("NONLINEAR_SESSION", "wrapper-1")
        .with("NONLINEAR_PROGRAM", "claude");
    let mut mcp = Mcp::start(&a);
    // `non run` has named the run, so a call is known to be from there.
    mcp.does("claim", json!({ "ids": [id], "folder": here(&a) }));
    hook(&a, first, &first.starts(&a.folder, "startup"));
    hook(&a, first, &first.ends(&a.folder, "clear"));
    hook(&a, second, &second.starts(&a.folder, "clear"));
    let other = team.issue("Two");
    let given = team.issue("Three");
    let current = a.with("CLAUDE_CODE_SESSION_ID", second.name);
    let crew = current.ok(&["whoami"])["crew"].clone();
    team.owner(json!({ "owner": { "end_claim": { "id": given, "move_to": crew, "had": team.shown(&given) } } }));
    for (tool, given) in [
        (
            "comment",
            json!({ "id": id, "text": "Hello", "folder": here(&a) }),
        ),
        ("claim", json!({ "ids": [id, other], "folder": here(&a) })),
    ] {
        let said = mcp.fails(tool, given);
        assert!(said.contains("which conversation"), "{said}");
        assert!(!said.contains("take-over"), "{said}");
    }
    team.owner(json!({ "owner": { "end_claim": { "id": given, "move_to": null, "had": team.shown(&given) } } }));
    let said = current.does(&["whoami"]);
    assert!(!said.contains("Your claim on TST-3"), "{said}");
    assert_eq!(who_has(&team, &other), json!(null));
    assert_eq!(who_has(&team, &id), "agent-a");
}

#[test]
fn create_from_text_uses_the_same_list_and_warning() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let mut mcp = Mcp::start(&a);
    let mut args = json!({"folder":here(&a),"from":"- One\n  - Two\n☑ Skip","outside":true});
    args["start"] = json!("2027-01-10");
    args["due"] = json!("2027-01-09");
    assert!(
        mcp.fails("create", args.clone())
            .contains("before the start date")
    );
    args["due"] = json!("2027-01-15");
    let made = mcp.does("create", args.clone());
    assert!(
        made.contains("TST-1") && made.contains("\n  TST-2\n>   Two") && !made.contains("Skip"),
        "{made}"
    );
    let part = a.ok(&["view", "TST-2"]);
    assert_eq!(part["starts_on"], args["start"]);
    assert_eq!(part["due_on"], args["due"]);
    let why = mcp.fails("create", args.clone());
    assert!(why.contains("TST-1") && why.contains("anyway"), "{why}");
    args["anyway"] = json!(true);
    assert!(mcp.does("create", args).contains("TST-4"));
}
