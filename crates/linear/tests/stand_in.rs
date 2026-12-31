//! Hold the stand-in to the same rules as the reader.
#![allow(clippy::unwrap_used)]
use nonlinear_linear::stand_in::inspect;
use serde_json::json;

#[test]
fn wrong_fields_arguments_and_variable_types_are_refused() {
    let vars = json!({"after":null,"first":5,"team":"TST","details":true});
    let query = include_str!("../src/queries/Users.graphql");
    assert!(inspect(query, &vars).is_some());
    for bad in [
        query.replace("displayName", "displayNam"),
        query.replace("includeDisabled", "includeDisabld"),
        query.replace("Int!", "String!"),
        query.replace("$first: Int!", "$wrong: Int!"),
        query.replace("active", "active { id }"),
        query.replace("after: $after", "after: $first"),
        query.replace("endCursor", "endCursr"),
        query.replace("name displayName", "dueDate displayName"),
        query.replace("users(", "users(id: \"1\", "),
        include_str!("../src/queries/Issues.graphql").replace("eq:", "equal:"),
        include_str!("../src/queries/Issues.graphql").replace("team: ID!", "team: String!"),
    ] {
        assert!(inspect(&bad, &vars).is_none(), "{bad}");
    }
    assert!(inspect(query, &json!({"first":"5"})).is_none());
}

use nonlinear_linear::stand_in::{KEY, Server, Workspace};
use std::io::{BufRead, BufReader};
use std::process::{Command, Stdio};

#[test]
fn queries_walk_the_records_and_limits_and_headers_are_visible() {
    let mut w = Workspace::with(3, 4, 6);
    w.data["users"][0]["archivedAt"] = json!("2026-12-27");
    w.data["users"][1]["active"] = json!(false);
    let server = Server::new(move |r| w.answer(r)).unwrap();
    let post = |key: &str, query: &str| {
        ureq::Agent::config_builder()
            .proxy(None)
            .http_status_as_error(false)
            .build()
            .new_agent()
            .post(server.url("/graphql"))
            .header("Authorization", key)
            .send(json!({"query":query,"variables":{}}).to_string().as_bytes())
            .unwrap()
    };
    let users = "query People { users(first: 2) { nodes { displayName } pageInfo { hasNextPage endCursor } } }";
    assert_eq!(post("wrong", users).status(), 401);
    assert_eq!(
        post(KEY, &users.replace("displayName", "displayNam")).status(),
        400
    );
    let mut answer = post(KEY, users);
    assert_eq!(answer.headers()["X-Complexity"], "4");
    for header in [
        "X-RateLimit-Requests-Remaining",
        "X-RateLimit-Complexity-Reset",
    ] {
        assert!(answer.headers().contains_key(header));
    }
    let body = |r: &mut ureq::http::Response<ureq::Body>| {
        serde_json::from_slice::<serde_json::Value>(&r.body_mut().read_to_vec().unwrap()).unwrap()
    };
    assert_eq!(body(&mut answer)["data"]["users"]["nodes"], json!([]));
    let mut answer = post(
        KEY,
        &users.replace(
            "first: 2",
            "first: 2, includeArchived:true, includeDisabled:true",
        ),
    );
    assert_eq!(
        body(&mut answer)["data"]["users"]["nodes"],
        json!([{"displayName":"Person 1"},{"displayName":"Person 2"}])
    );
    let too_big = "query Big { issues(first:250) { nodes { history(first:250) { nodes { id } pageInfo { hasNextPage endCursor } } } pageInfo { hasNextPage endCursor } } }";
    assert_eq!(post(KEY, too_big).status(), 400);
    let calls = server.requests();
    assert_eq!(calls.len(), 5);
    assert!(calls[2].headers.contains_key("authorization"));
    assert!(calls[2].headers.values().all(|v| v != KEY));
    assert!(!calls[2].headers.contains_key("public-file-urls-expire-in"));
}

#[test]
fn the_browser_can_start_a_stand_in() {
    let mut child = Command::new(env!("CARGO_BIN_EXE_linear-stand-in"))
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    let mut port = String::new();
    BufReader::new(child.stdout.take().unwrap())
        .read_line(&mut port)
        .unwrap();
    let result = nonlinear_linear::Linear::testing(
        port.trim().parse().unwrap(),
        nonlinear_linear::Secret::new(KEY.into()).unwrap(),
    )
    .who(&nonlinear_linear::Stop::default());
    child.kill().unwrap();
    child.wait().unwrap();
    assert_eq!(result.unwrap().teams.len(), 2);
}

#[test]
fn a_comment_is_also_on_its_issue() {
    let mut w = Workspace::with(2, 3, 2);
    w.data["comments"][0]["body"] = json!("changed");
    let server = w.serve().unwrap();
    let query = "query Check { issues(first: 2) { nodes { id createdAt updatedAt trashed comments(first: 1) { nodes { id body } pageInfo { hasNextPage endCursor } } } pageInfo { hasNextPage endCursor } } }";
    let mut response = ureq::Agent::config_builder()
        .proxy(None)
        .build()
        .new_agent()
        .post(server.url("/graphql"))
        .header("Authorization", KEY)
        .send(json!({"query":query,"variables":{}}).to_string().as_bytes())
        .unwrap();
    let body: serde_json::Value =
        serde_json::from_slice(&response.body_mut().read_to_vec().unwrap()).unwrap();
    let issue = &body["data"]["issues"]["nodes"][0];
    assert!(issue["createdAt"].is_string() && issue["updatedAt"].is_string());
    assert_eq!(issue["trashed"], false);
    assert_eq!(issue["comments"]["nodes"][0]["body"], "changed");
    assert_eq!(issue["comments"]["pageInfo"]["hasNextPage"], true);
}

#[test]
fn scalar_arguments_dont_accept_empty_objects() {
    for argument in ["includeDisabled", "after"] {
        let text = format!(
            "query Wrong {{ users(first: 1, {argument}: {{}}) {{ nodes {{ id }} pageInfo {{ hasNextPage endCursor }} }} }}"
        );
        assert!(inspect(&text, &json!({})).is_none());
    }
}

// The tests themselves enable testing. Check what a caller can compile without it.
#[test]
fn a_normal_build_has_no_way_to_choose_a_port() {
    // A plain `rustc` can be rustup, which installs what another crate's folder asks for.
    let rustc = std::path::Path::new(env!("CARGO")).with_file_name("rustc");
    let result = Command::new(env!("CARGO"))
        .env("RUSTC", &rustc)
        .args([
            "build",
            "--lib",
            "-p",
            "nonlinear-linear",
            "--locked",
            "-j",
            "4",
            "--no-default-features",
            "--message-format=json",
        ])
        .output()
        .unwrap();
    assert!(
        result.status.success(),
        "{}",
        String::from_utf8_lossy(&result.stderr)
    );
    let mut compiler = Command::new(rustc);
    let mut library = None;
    for artifact in String::from_utf8(result.stdout)
        .unwrap()
        .lines()
        .filter_map(|line| serde_json::from_str::<serde_json::Value>(line).ok())
        .filter(|v| v["reason"] == "compiler-artifact")
    {
        let file = std::path::Path::new(artifact["filenames"][0].as_str().unwrap());
        compiler
            .arg("-L")
            .arg(format!("dependency={}", file.parent().unwrap().display()));
        if artifact["target"]["name"] == "nonlinear_linear" {
            library = Some(file.to_owned());
        }
    }
    let lib = library.unwrap();
    let tmp = tempfile::tempdir().unwrap();
    let main = tmp.path().join("probe.rs");
    std::fs::write(
        &main,
        "fn main() { let _ = nonlinear_linear::Linear::testing; }",
    )
    .unwrap();
    let result = compiler
        .arg(main)
        .args(["--edition=2024", "--emit=metadata", "--out-dir"])
        .arg(tmp.path())
        .arg("--extern")
        .arg(format!("nonlinear_linear={}", lib.display()))
        .output()
        .unwrap();
    let why = String::from_utf8_lossy(&result.stderr);
    assert!(
        !result.status.success() && why.contains("E0599") && why.contains("testing"),
        "{why}"
    );
}

#[test]
fn checking_the_port_doesnt_stop_the_server() {
    let server = Workspace::with(1, 1, 1).serve().unwrap();
    drop(std::net::TcpStream::connect(("127.0.0.1", server.port())).unwrap());
    assert!(
        server
            .linear()
            .who(&nonlinear_linear::Stop::default())
            .is_ok()
    );
}

#[test]
fn a_document_share_has_a_user_and_role_but_no_record_id() {
    let text = "query Check { documents(first: 1) { nodes { sharedWith { user { id } role } } pageInfo { hasNextPage endCursor } } }";
    assert!(inspect(text, &json!({})).is_some());
    assert!(inspect(&text.replace("role", "id"), &json!({})).is_none());
}

#[test]
fn a_missing_record_is_an_error_for_every_required_lookup() {
    use nonlinear_linear::stand_in::Reply;
    let mut w = Workspace::with(1, 0, 0);
    w.missing_code = "INPUT_ERROR";
    for field in [
        "issue",
        "team",
        "project",
        "document",
        "initiative",
        "issueLabel",
    ] {
        let query = format!("query Lookup {{ {field}(id: \"absent\") {{ id }} }}");
        let request = inspect(&query, &json!({})).unwrap();
        let Reply::Send { body, .. } = w.answer(&request) else {
            panic!()
        };
        let reply: serde_json::Value = serde_json::from_str(&body).unwrap();
        assert_eq!(reply.get("data"), Some(&serde_json::Value::Null), "{field}");
        assert_eq!(reply["errors"][0]["extensions"]["code"], "INPUT_ERROR");
    }
}
