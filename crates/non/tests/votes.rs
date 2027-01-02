//! Private estimates and opinions stay sealed until the round ends.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::io::{BufRead, BufReader};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use common::{Agent, Server, Team};
use nonlinear_core::testing::owner_ctx;
use nonlinear_core::{Home, Store, SystemClock};
use nonlinear_server::{StandIn, Window};
use nonlinear_wire::CopyKind;
use serde_json::{Value, json};

/// What nobody would write by chance, as a number and as a reason.
const SAID: [&str; 2] = ["271828.25", "zyrkonfluxes"];
const OWNER_SAID: [&str; 2] = ["314159.5", "quizzaciously"];

fn post(server: &Server, key: &str, op: Value) -> String {
    let call = json!({
        "request_id": uuid::Uuid::new_v4(),
        "place": { "program": "test", "folder": server.home },
        "op": op,
    });
    let at = format!("http://127.0.0.1:{}/v1/call", server.file().port);
    let mut answer = ureq::post(at)
        .header("Authorization", format!("Bearer {key}"))
        .send(call.to_string())
        .unwrap_or_else(|why| panic!("{op}: {why}"));
    answer.body_mut().read_to_string().unwrap()
}

/// Everything that the live stream says, for as long as somebody keeps what this gives back.
/// A server waits for an open stream before it ends.
fn stream(server: &Server, key: &str) -> Arc<Mutex<String>> {
    let at = format!("http://127.0.0.1:{}/v1/changes?at=0", server.file().port);
    let answer = ureq::get(at)
        .header("Authorization", format!("Bearer {key}"))
        .call()
        .unwrap();
    let heard = Arc::new(Mutex::new(String::new()));
    let here = Arc::downgrade(&heard);
    thread::spawn(move || {
        let lines = BufReader::new(answer.into_body().into_reader()).lines();
        for line in lines.map_while(Result::ok) {
            let Some(here) = here.upgrade() else { break };
            here.lock().unwrap().push_str(&(line + "\n"));
        }
    });
    heard
}

fn wait_for_stream(server: &Server, streamed: &Mutex<String>) {
    let newest = server.store.newest().unwrap().event;
    let since = Instant::now();
    // Several changes at once are told as one, by the number of the last. So one that came
    // after this moment can be the first that is named.
    while !streamed
        .lock()
        .unwrap()
        .split("\"ok\":{\"at\":")
        .skip(1)
        .any(|told| {
            let number = told.split(',').next().unwrap_or_default();
            number.parse().is_ok_and(|at: i64| at >= newest)
        })
    {
        assert!(since.elapsed() < Duration::from_secs(20), "{streamed:?}");
        thread::sleep(Duration::from_millis(50));
    }
}

/// Every word and every number in a database, but for the one table that is to have them.
fn all_tables(store: &Store) -> Vec<(String, String)> {
    let all = store.read(|conn| {
        let mut found = Vec::new();
        let mut columns = conn.prepare(
            "SELECT t.name, c.name FROM pragma_table_list t JOIN pragma_table_info(t.name) c
             WHERE t.schema = 'main' AND t.type IN ('table', 'shadow') AND t.name <> 'vote_said'",
        )?;
        let mut columns = columns.query([])?;
        while let Some(r) = columns.next()? {
            let (table, column): (String, String) = (r.get(0)?, r.get(1)?);
            let sql = format!(
                "SELECT CAST(group_concat(CAST(\"{column}\" AS TEXT), ' ') AS BLOB) FROM \"{table}\""
            );
            let text: Option<Vec<u8>> = conn.query_row(&sql, [], |r| r.get(0))?;
            let text = String::from_utf8_lossy(&text.unwrap_or_default()).into_owned();
            found.push((format!("{table}.{column}"), text));
        }
        Ok(found)
    });
    all.unwrap()
}

/// Everything that anybody can get out of Nonlinear about this issue.
fn every_way_out(server: &Server, team: &Team, window: &str, id: &str) -> Vec<(String, String)> {
    let mut all = Vec::new();
    let everybody: Vec<(&str, Agent)> = vec![
        ("the one who voted", known(team, "agent-a")),
        ("another one who was asked", known(team, "agent-b")),
        ("one who wasn't asked", known(team, "agent-c")),
        ("nobody", team.nobody()),
    ];
    for (who, agent) in everybody {
        for words in [
            &["votes", id][..],
            &["opinions", id],
            &["view", id],
            &["brief", id],
            &["comments", id],
            &["list", "--limit", "0"],
            &["search", SAID[1]],
            &["search", SAID[0]],
            &["search", OWNER_SAID[1]],
        ] {
            let what = format!("{who}: non {}", words.join(" "));
            let said = agent.non(words);
            // An answer to a search names what was looked for.
            let names_it = |text: String| match words[0] {
                "search" => text.replace(words[1], ""),
                _ => text,
            };
            all.push((what.clone(), names_it(format!("{}{}", said.out, said.err))));
            let (_, json) = agent.json(words);
            all.push((format!("{what} --json"), names_it(json.to_string())));
        }
    }
    let real = team.real(id);
    for op in [
        json!({ "view": { "id": real } }),
        json!({ "opinions": { "id": real } }),
        json!({ "brief": { "id": real, "part": null } }),
        json!({ "window": "basics" }),
        json!({ "window": { "rows": { "these": [real] } } }),
        json!({ "window": { "history": { "issue": real, "before": null, "limit": 100 } } }),
        json!({ "window": { "history": { "issue": null, "before": null, "limit": 1000 } } }),
        json!({ "window": { "inbox": { "filter": "everything", "before": null, "limit": 100 } } }),
        json!({ "window": { "changes_since": { "at": 0 } } }),
        json!({ "window": { "as_text": { "id": real } } }),
    ] {
        all.push((format!("the window: {op}"), post(server, window, op)));
    }
    // The owner gets back what they said themselves, and nothing of anybody else.
    let votes = post(server, window, json!({ "votes": { "id": real } }));
    let mut votes: Value = serde_json::from_str(&votes).unwrap();
    votes["ok"]["issues"][0]["running"]["mine"].take();
    all.push(("the window: votes".into(), votes.to_string()));
    all.extend(all_tables(&server.store));
    all
}

/// Somebody that the team has already.
fn known<'a>(team: &'a Team, name: &str) -> Agent<'a> {
    let mut agent = team.nobody();
    agent.name = Some(name.into());
    agent.folder = team.server.folder(&team.real(name));
    agent
}

// One additional reader was never invited to either kind of round.
fn private_round() -> (Team, String) {
    let window = Window::new(Arc::new(StandIn::default()), CopyKind::Test).unwrap();
    let key = window.key.clone();
    let server = Arc::new(Server::with(
        tempfile::TempDir::new().unwrap(),
        Some(window),
    ));
    let team = Team::on(server);
    team.agent("agent-c");
    (team, key)
}

/// A vote is worth something only if nobody can follow another. So this writes a number and a
/// word that stand nowhere else, and looks for them in every answer, in every table but one, in
/// the notices and in a backup that is opened to look inside. At the end it has to find them, or
/// it would have looked in the wrong places.
#[test]
fn no_number_gets_out_before_the_vote_is_over() {
    let (team, key) = private_round();
    let server = Arc::clone(&team.server);
    let (a, b) = (team.agent("agent-a"), team.agent("agent-b"));
    let id = team.issue("How big is this?");
    let scale = |scale: &str| json!({ "scale": scale });
    team.owner(json!({ "edit": [{ "what": { "team": "TST" }, "changes": [
        { "field": "estimates", "from": scale("off"), "to": scale("any") },
    ] }] }));
    let ask = json!({ "ids": [id], "who": ["agent-a", "agent-b"], "until": null });
    let vote = team.owner(json!({ "owner": { "ask_for_vote": ask } }))[0].clone();

    // They hear of it once, with what they can say, and whoever votes reads no number.
    let heard = a.non(&["next"]);
    assert!(
        heard
            .err
            .contains("Estimate TST-1. Choose a number from 0 up."),
        "{heard:?}"
    );
    assert!(
        !a.non(&["next"]).err.contains("Estimate TST-1."),
        "it was told twice"
    );
    let streamed = stream(&server, &key);
    let said = a.does(&["vote", &id, SAID[0], "--why", SAID[1]]);
    assert!(
        said.starts_with("You voted on TST-1. 1 of 2 agents have responded."),
        "{said}"
    );
    team.owner(json!({ "vote": { "id": id, "size": 314159.5, "why": OWNER_SAID[1] } }));
    let told = b.non(&["next"]);
    let refused = known(&team, "agent-c").fails(1, &["vote", &id, "3"]);
    assert!(
        refused.contains("You weren’t asked to vote on TST-1."),
        "{refused}"
    );

    let has = |all: &[(String, String)]| -> Vec<String> {
        let all = all.iter().filter(|(_, text)| {
            let text = text.to_lowercase();
            SAID.iter()
                .chain(&OWNER_SAID)
                .any(|said| text.contains(said))
        });
        all.map(|(place, _)| place.clone()).collect()
    };
    // The stream has told of this change, so it has told of the votes before it.
    wait_for_stream(&server, &streamed);
    let mut all = every_way_out(&server, &team, &key, &id);
    all.push(("the live stream".into(), streamed.lock().unwrap().clone()));
    drop(streamed);
    all.push(("what the one who voted was told".into(), said));
    all.push(("what the next one heard".into(), format!("{told:?}")));
    assert_eq!(has(&all), [""; 0]);
    let shown = team.real(&a.does(&["view", &id]));
    assert!(
        team.plain(&shown).contains("1 of 2 agents have responded."),
        "{shown}"
    );

    // A backup of that moment, opened to look inside.
    let backup = server.store.back_up().unwrap();
    let inside = tempfile::TempDir::new().unwrap();
    let inside = inside.path().canonicalize().unwrap().join("copy");
    nonlinear_core::restore_into(&backup.dir, &inside).unwrap();
    let copy = Store::open(Home::open(&inside).unwrap(), Arc::new(SystemClock)).unwrap();
    let real = team.real(&id);
    let mut in_it = all_tables(&copy);
    for who in [
        nonlinear_core::Actor::Crew(1),
        nonlinear_core::Actor::ReadOnly,
    ] {
        let votes = copy.votes(who, Some(&real), None, None).unwrap();
        in_it.push((format!("votes for {who:?}"), json!(votes).to_string()));
    }
    in_it.push((
        "view".into(),
        json!(copy.view_issue(&real).unwrap()).to_string(),
    ));
    assert_eq!(has(&in_it), [""; 0]);

    // Once it is over, everybody reads all of it.
    team.owner(json!({ "owner": { "end_vote": { "vote": vote } } }));
    let over = b.does(&["votes", &id]);
    assert!(over.contains("The estimates differ."), "{over}");
    let after = every_way_out(&server, &team, &key, &id);
    let after = has(&after);
    assert!(
        after.iter().any(|place| place.ends_with("non votes TST-1")),
        "{after:?}"
    );
    assert!(
        after.iter().any(|place| place == "the window: votes"),
        "{after:?}"
    );
    // And still nowhere else: no history or notice has kept it.
    assert!(
        after.iter().all(|place| place.contains("votes")),
        "{after:?}"
    );
    let sizes = b.ok(&["votes", &id]);
    assert_eq!(
        sizes["issues"][0]["ended"][0]["result"]["apart"]["low"]["size"],
        271828.25
    );

    // A long list comes in parts, and each part but the last says how to go on.
    let many: Vec<String> = (0..21).map(|_| team.issue("One of many")).collect();
    let ask = json!({ "ids": many, "who": ["agent-b"], "until": null });
    let votes = team.owner(json!({ "owner": { "ask_for_vote": ask } }));
    let first = b.does(&["votes"]);
    let on = format!("See more with non votes --after {}", votes[19]);
    assert!(
        first.contains(&format!("These are 20 of 21 issues. {on}")),
        "{first}"
    );
    let rest = b.does(&["votes", "--after", &votes[19].to_string()]);
    assert!(
        rest.starts_with(&format!("{}:", many[20])) && !rest.contains("See more"),
        "{rest}"
    );
}

#[test]
fn nobody_sees_an_opinion_before_it_is_over() {
    let (team, key) = private_round();
    let server = Arc::clone(&team.server);
    let (a, b) = (team.agent("agent-a"), team.agent("agent-b"));
    let id = team.issue("What do you think?");
    let round = team.owner(json!({"owner": {"request_opinions": {
        "id": id, "who": ["agent-a", "agent-b"], "until": null,
        "options": {"code": true, "docs": true, "brain": true, "second": false}
    }}}));
    let streamed = stream(&server, &key);
    let payload = json!({
        "advice": "do_it", "why": SAID[1], "steps": ["Compare versions"],
        "risk": "A lost edit", "size": 271828.25, "read": []
    });
    let command = [
        "opinion",
        &id,
        &round.to_string(),
        "--answer",
        &payload.to_string(),
    ];
    let first = a.does(&command);
    wait_for_stream(&server, &streamed);
    let mut all = every_way_out(&server, &team, &key, &id);
    all.push(("reply".into(), first));
    all.push(("stream".into(), streamed.lock().unwrap().clone()));
    drop(streamed);
    let real = team.real(&id);
    let kind = nonlinear_core::TrashKind::Issue;
    server.store.trash(&owner_ctx(), kind, &real).unwrap();
    all.push((
        "Trash".into(),
        json!(server.store.trashed().unwrap()).to_string(),
    ));
    server.store.put_back(&owner_ctx(), kind, &real).unwrap();
    for (place, text) in all {
        assert!(SAID.iter().all(|s| !text.contains(s)), "{place}");
    }
    assert!(b.does(&["opinions", &id]).contains("1 of 2 answered"));
    b.does(&command);
    let over = a.does(&["opinions", &id]);
    assert!(SAID.iter().all(|s| over.contains(s)), "{over}");
    team.owner(json!({"owner": {"request_opinions": {
        "id": id, "who": ["agent-a"], "until": null,
        "options": {"code": true, "docs": true, "brain": true, "second": false}
    }}}));
    let newest = a.does(&["opinions", &id, "--limit", "1"]);
    assert!(newest.contains("1 of 2 requests") && newest.contains("--live-offset 1"));
    assert!(!newest.contains(SAID[1]));
    let earlier = a.does(&["opinions", &id, "--limit", "1", "--live-offset", "1"]);
    assert!(earlier.contains(SAID[1]) && !earlier.contains("--live-offset"));
}

#[test]
fn an_opinion_points_to_the_page_only_while_the_agent_can_read_it() {
    let (team, _) = private_round();
    let agent = team.agent("agent-a");
    let page = team.owner(json!({"new_page": {"name":"Notes","text":"Read this paragraph."}}));
    let id = team.issue("Review the notes");
    team.owner(json!({"owner": {"request_opinions": {
        "id": id, "who": ["agent-a"], "until": null,
        "options": {"code":false,"docs":true,"brain":false,"second":false,
            "source":{"page":{"id":page,"project":null}}}
    }}}));
    let read = || agent.does(&["opinions", &id]);
    let command = format!("non page {page}");
    assert!(read().contains(&command));
    assert!(
        agent
            .does(&["page", &page.to_string()])
            .contains("Read this paragraph.")
    );
    team.server
        .store
        .change_page(
            &owner_ctx(),
            page.as_i64().unwrap(),
            &nonlinear_wire::PageAction::Access {
                private: true,
                only_owner_writes: true,
                suggests: false,
                from: None,
            },
        )
        .unwrap();
    let denied = read();
    assert!(
        denied.contains("You can’t read the original page") && !denied.contains(&command),
        "{denied}"
    );
    agent.fails(1, &["page", &page.to_string()]);
}
