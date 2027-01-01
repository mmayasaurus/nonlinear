//! The commands and the tools share their readers and their answers.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::fake::{Answer, Fake};
use common::{Server, Team, mcp::Mcp, non, run};
use nonlinear_core::testing::owner_ctx;
use nonlinear_wire::NewPage;
use serde_json::json;

#[test]
fn an_older_server_gets_the_old_search() {
    let dir = Server::start().stop();
    let home = dir.path().join("data");
    let server = Fake::on(&home, |call| {
        if call.json()["op"].get("find").is_some() {
            return Answer::Json(
                400,
                json!({
                    "stand_down": null,
                    "message": "Nonlinear can't read that call.",
                    "detail": { "why": "unknown variant `find`, expected one of `search`, `view`" },
                    "notice": null,
                }),
            );
        }
        Answer::ok(json!([]))
    });
    let mut command = non(&home, dir.path());
    command.args(["--json", "search", "Receipts", "--words", "--limit", "2"]);
    let said = run(command, None);
    assert_eq!(said.code, Some(0), "{said:?}");
    assert!(
        server.asked().iter().any(|call| {
            call.json()["op"] == json!({"search": {"words": "Receipts", "limit": 3}})
        })
    );
}

#[test]
fn the_same_map_and_passage_by_command_and_by_tool() {
    let team = Team::new();
    let reader = team.agent("agent-a");
    reader.does(&["sign-on"]);
    let mut mcp = Mcp::start(&reader);
    let folder = team.plain(reader.folder.to_str().unwrap());
    let name = "Return policy";
    let page = team
        .server
        .store
        .new_page(
            &owner_ctx(),
            &NewPage {
                name: name.into(),
                text: "# Receipts\n\nKeep the original packaging.".into(),
                ..Default::default()
            },
        )
        .unwrap();
    let map = reader.does(&["map", name, "--all"]);
    assert!(map.contains(&format!("Page {page}")), "{map}");
    assert!(map.contains("Keep the original packaging."), "{map}");
    let tool = mcp.does("map", json!({"name": name, "all": true, "folder": folder}));
    assert_eq!(map.trim(), tool.trim());
    let found = reader.does(&["search", "packaging", "--words", "--limit", "1"]);
    assert!(
        found.contains("Receipts") && found.contains("> Keep the original packaging."),
        "{found}"
    );
    let tool = mcp.does(
        "search",
        json!({"words": "packaging", "words_only": true, "limit": 1, "folder": folder}),
    );
    assert_eq!(found.trim(), tool.trim());
    let hits = reader.ok(&["search", "packaging"]);
    assert_eq!(hits[0]["kind"], "page");
    assert_eq!(hits[0]["heading"], json!(["Receipts"]));
    assert_eq!(hits[0]["at_place"]["id"], page);
}
