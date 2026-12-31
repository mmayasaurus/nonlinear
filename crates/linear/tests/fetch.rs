//! Every page, including those inside another page.
#![allow(clippy::unwrap_used)]

use std::collections::BTreeSet;
use std::fs;
use std::sync::{Arc, Mutex};

use nonlinear_linear::stand_in::{Reply, Request, Server, Workspace, inspect};
use nonlinear_linear::{Error, Fetched, Kind, Linear, Mark, Memory, Stop};
use rand::{RngExt, SeedableRng, rngs::StdRng};
use serde_json::{Value, json};

fn copy(linear: &Linear, raw: &Memory) -> Result<Fetched, Error> {
    linear.fetch(&["TST".into()], raw, &|_| {}, &Stop::default())
}

fn queries() -> BTreeSet<String> {
    fs::read_dir(concat!(env!("CARGO_MANIFEST_DIR"), "/src/queries"))
        .unwrap()
        .map(|entry| entry.unwrap().path())
        .filter(|path| {
            !path
                .file_name()
                .unwrap()
                .as_encoded_bytes()
                .starts_with(b".")
        })
        .map(|path| {
            assert_eq!(path.extension().unwrap(), "graphql");
            fs::read_to_string(path).unwrap()
        })
        .collect()
}

#[test]
fn nothing_but_queries_is_ever_sent() {
    for text in [
        "mutation M { write }",
        "subscription S { events }",
        "{ viewer { id } }",
        "query Q { x } mutation M { write }",
        "query Q { x } subscription S { events }",
        "query Q { x } query R { y }",
        "query Q { x } garbage",
        "# query Q { x }\nmutation M { write }",
        "\u{feff}, mutation query { x }",
        "mutation query { query: write(input: \"query\") }",
        "fragment F on Query { id }",
        "query {",
        "QUERY Q { x }",
        "",
        "query Q { x } # ok\n, mutation { write }",
    ] {
        assert!(inspect(text, &json!({})).is_none(), "{text}");
    }
    let files = queries();
    assert!(!files.is_empty());
    let sent = Arc::new(Mutex::new(BTreeSet::new()));
    let seen = sent.clone();
    let server = Server::new(move |r| {
        seen.lock().unwrap().insert(r.query.clone());
        assert!(r.points <= 8000, "{} costs {}", r.name, r.points);
        r.sample(1, 300, 300)
    })
    .unwrap();
    let raw = Memory::default();
    let linear = server.linear();
    linear.check_key().unwrap();
    let fetched = copy(&linear, &raw).unwrap();
    let b = nonlinear_core::testing::Bench::empty();
    let translated =
        nonlinear_linear::translate(&raw, &Default::default(), &b.store, &|_| {}).unwrap();
    nonlinear_linear::report::compare(
        &linear,
        &raw,
        &b.store,
        &fetched,
        &translated,
        &Stop::default(),
    )
    .unwrap();
    assert_eq!(
        raw.records
            .borrow()
            .keys()
            .map(|k| k.0)
            .collect::<BTreeSet<_>>()
            .len(),
        29
    );
    assert_eq!(*sent.lock().unwrap(), files);
    for text in files {
        assert!(
            inspect(
                &text,
                &json!({"first": 5, "teams":["TST"], "team":"TST", "id":"1", "details":true})
            )
            .is_some()
        );
    }
}

#[test]
fn every_page_is_followed_by_its_marker() {
    for count in [1, 250, 251, 1000] {
        let server = Server::new(move |r| r.sample(1, 0, count)).unwrap();
        let raw = Memory::default();
        copy(&server.linear(), &raw).unwrap();
        assert_eq!(raw.count(Kind::Comment), count);
        assert!(
            raw.records
                .borrow()
                .values()
                .any(|v| v["reactionData"] == json!({"whole":[1, null]}))
        );
    }
}

#[test]
fn archived_records_are_asked_for() {
    for text in queries() {
        let request = inspect(
            &text,
            &json!({"first": 5, "teams":["TST"], "team":"TST", "id":"1", "details":true}),
        )
        .unwrap();
        for list in request.lists {
            assert!(list.archived, "{}", list.name);
            if list.name == "users" {
                assert!(list.disabled);
            }
        }
    }
}

#[test]
fn every_list_says_how_many() {
    let server = Server::new(|r| {
        assert!(r.points <= 8000, "{} costs {}", r.name, r.points);
        for list in &r.lists {
            assert!((1..=250).contains(&list.first));
        }
        r.sample(1, 300, 1)
    })
    .unwrap();
    copy(&server.linear(), &Memory::default()).unwrap();
    assert!(inspect("query Bad { issues { nodes { id } } }", &json!({})).is_none());
}

#[test]
fn an_issue_with_300_of_everything_has_300() {
    let server = Server::new(|r| r.sample(1, 300, 300)).unwrap();
    let raw = Memory::default();
    copy(&server.linear(), &raw).unwrap();
    for kind in [Kind::Link, Kind::History, Kind::Comment] {
        assert_eq!(raw.count(kind), 300);
    }
    assert_eq!(raw.count(Kind::Relation), 600);
    let records = raw.records.borrow();
    let project = records
        .iter()
        .find(|((k, _), _)| *k == Kind::Project)
        .unwrap()
        .1;
    assert_eq!(project["teams"]["nodes"].as_array().unwrap().len(), 300);
    let issue = records
        .iter()
        .find(|((k, _), _)| *k == Kind::Issue)
        .unwrap()
        .1;
    assert_eq!(issue["relations"]["nodes"].as_array().unwrap().len(), 10);
}

#[test]
fn a_break_goes_on_where_it_stopped() {
    let mut w = Workspace::with(2000, 5000, 20000);
    // Give four issues 400 entries each without changing the total.
    for start in [0, 480, 960, 1440] {
        let rows = w.data["issues"].as_array_mut().unwrap();
        let id = rows[start]["id"].clone();
        let mut lines = Vec::new();
        for row in &mut rows[start..start + 40] {
            lines.append(row["history"].as_array_mut().unwrap());
        }
        for line in &mut lines {
            line["issue"]["id"] = id.clone();
        }
        rows[start]["history"] = Value::Array(lines);
    }
    let w = Arc::new(w);
    let original = w.clone();
    let server = Server::new(move |r| original.answer(r)).unwrap();
    let whole = Memory::default();
    // Both copies begin together, including the time saved for the report.
    let mut first = server.linear();
    first.record_waits(1_000_000, Default::default());
    copy(&first, &whole).unwrap();
    assert_eq!(whole.count(Kind::Issue), 2000);
    assert_eq!(whole.count(Kind::Comment), 5000);
    assert_eq!(whole.count(Kind::History), 20000);
    let requests = server.requests();
    assert_eq!(requests.iter().filter(|r| r.name == "History").count(), 16);
    let mut dice = StdRng::seed_from_u64(61);
    let mut breaks = BTreeSet::from([requests.iter().position(|r| r.name == "History").unwrap()]);
    while breaks.len() < 30 {
        breaks.insert(dice.random_range(0..requests.len()));
    }
    let mut next = 0;
    let mut retry = false;
    let broken = Server::new(move |r| {
        if breaks.remove(&next) {
            retry = true;
            return Reply::Disconnect;
        }
        next += 1;
        if std::mem::take(&mut retry) {
            return Reply::Disconnect;
        }
        w.answer(r)
    })
    .unwrap();
    let raw = Memory::default();
    let mut client = broken.linear();
    client.record_waits(1_000_000, Default::default());
    for _ in 0..30 {
        assert!(matches!(copy(&client, &raw), Err(Error::Connection)));
    }
    copy(&client, &raw).unwrap();
    assert!(raw == whole);
    for calls in [requests, broken.requests()] {
        let points: usize = calls.iter().map(|r| r.points).sum();
        println!("{} requests, {points} points", calls.len());
    }
    let before = broken.calls();
    copy(&client, &raw).unwrap();
    assert_eq!(broken.calls() - before, 1);
}

#[test]
fn an_answer_that_is_half_an_error_isnt_kept() {
    let server = Server::new(|r| {
        if r.name == "Comments" {
            Reply::json(
                200,
                json!({"data":{"comments":{"nodes":[{"id":"half"}],
              "pageInfo":{"hasNextPage":false}}},"errors":[{"message":"private-words"}]}),
            )
        } else {
            r.sample(1, 0, 1)
        }
    })
    .unwrap();
    let raw = Memory::default();
    assert!(copy(&server.linear(), &raw).is_err());
    assert_eq!(raw.count(Kind::Comment), 0);
    assert!(!raw.marks.borrow().keys().any(|k| k.0 == Kind::Comment));
}

#[test]
fn a_query_that_is_too_big_is_halved() {
    let attempts = Arc::new(Mutex::new(Vec::new()));
    let seen = attempts.clone();
    let server = Server::new(move |r: &Request| {
        if r.name == "Issues" {
            seen.lock().unwrap().push(r.first);
            if r.first * 2000 > 10000 {
                return Reply::json(400, json!({"errors":[{"message":"too much"}]}));
            }
        }
        r.sample(6, 0, 0)
    })
    .unwrap();
    let raw = Memory::default();
    copy(&server.linear(), &raw).unwrap();
    assert_eq!(*attempts.lock().unwrap(), [44, 22, 11, 5, 5]);
    assert_eq!(raw.count(Kind::Issue), 6);
}

#[test]
fn a_list_that_the_key_cant_read_is_named() {
    let server = Server::new(|r| {
        if r.name == "Documents" {
            Reply::error(403, "FORBIDDEN")
        } else {
            r.sample(1, 0, 1)
        }
    })
    .unwrap();
    let raw = Memory::default();
    let result = copy(&server.linear(), &raw).unwrap();
    assert_eq!(result.hidden[0].kind, Kind::Document);
    assert_eq!(result.hidden[0].reason, Error::Hidden);
    assert!(!raw.marks.borrow().keys().any(|k| k.0 == Kind::Document));
    assert_eq!(raw.count(Kind::Issue), 1);
}

#[test]
fn a_malformed_followup_is_an_error_and_doesnt_advance_the_parent() {
    for (operation, data) in [
        ("Relations", json!({"issue":"private-words"})),
        ("ProjectTeams", json!({"project":{"teams":{"nodes":[]}}})),
    ] {
        let server = Server::new(move |r| {
            if r.name == operation {
                Reply::json(200, json!({"data":data}))
            } else {
                r.sample(1, 21, 0)
            }
        })
        .unwrap();
        let raw = Memory::default();
        let result = copy(&server.linear(), &raw).unwrap();
        let kind = if operation == "Relations" {
            Kind::Issue
        } else {
            Kind::Project
        };
        assert_eq!(result.hidden.len(), 1);
        assert_eq!(result.hidden[0].reason, Error::Answer);
        assert_eq!(result.hidden[0].kind, kind);
        assert_eq!(raw.count(kind), 0);
        assert!(!raw.marks.borrow()[&(kind, "TST".into())].done);
    }
}

#[test]
fn a_marker_is_a_variable_even_if_it_looks_like_a_second_operation() {
    const AFTER: &str = "\") { id } } mutation M { write } #";
    let server = Server::new(|r| {
        assert!(!r.query.contains(AFTER));
        if r.name == "Comments" {
            if r.variables["after"].is_null() {
                return Reply::json(
                    200,
                    json!({"data":{"comments":{"nodes":[],
                    "pageInfo":{"hasNextPage":true,"endCursor":AFTER}}}}),
                );
            }
            assert_eq!(r.variables["after"], AFTER);
            return Reply::json(
                200,
                json!({"data":{"comments":{"nodes":[{"id":"last"}],
                "pageInfo":{"hasNextPage":false,"endCursor":null}}}}),
            );
        }
        r.sample(0, 0, 0)
    })
    .unwrap();
    let raw = Memory::default();
    copy(&server.linear(), &raw).unwrap();
    assert_eq!(raw.count(Kind::Comment), 1);
}

#[test]
fn a_missing_or_repeated_marker_doesnt_mean_finished() {
    for cursor in [Value::Null, json!("again")] {
        let server = Server::new(move |r| {
            if r.name == "Comments" {
                return Reply::json(
                    200,
                    json!({"data":{"comments":{"nodes":[],
                    "pageInfo":{"hasNextPage":true,"endCursor":cursor}}}}),
                );
            }
            r.sample(0, 0, 0)
        })
        .unwrap();
        let raw = Memory::default();
        assert!(matches!(copy(&server.linear(), &raw), Err(Error::Answer)));
        assert!(
            !raw.marks
                .borrow()
                .get(&(Kind::Comment, "TST".into()))
                .is_some_and(|m| m.done)
        );
    }
}

#[test]
fn a_page_too_large_even_at_five_stops() {
    let server = Server::new(|r| {
        if r.name == "Issues" {
            Reply::json(400, json!({"errors":[{"message":"private-words"}]}))
        } else {
            r.sample(1, 0, 0)
        }
    })
    .unwrap();
    let raw = Memory::default();
    assert!(matches!(
        copy(&server.linear(), &raw),
        Err(Error::List(Kind::Issue))
    ));
    assert_eq!(raw.count(Kind::Issue), 0);
    assert_eq!(
        server
            .requests()
            .iter()
            .filter(|r| r.name == "Issues")
            .count(),
        4
    );
}

#[test]
fn a_dropped_connection_retries_the_same_marker() {
    let mut dropped = false;
    let server = Server::new(move |r| {
        if r.name == "Comments" && r.variables["after"].is_string() && !dropped {
            dropped = true;
            return Reply::Disconnect;
        }
        r.sample(1, 0, 251)
    })
    .unwrap();
    let raw = Memory::default();
    copy(&server.linear(), &raw).unwrap();
    assert_eq!(raw.count(Kind::Comment), 251);
}

#[test]
fn an_expired_marker_starts_only_its_list_again() {
    let raw = Memory::default();
    for (kind, of) in [
        (Kind::Comment, "TST"),
        (Kind::History, "TST-1"),
        (Kind::Link, "TST-1"),
    ] {
        raw.marks.borrow_mut().insert(
            (kind, of.into()),
            Mark {
                cursor: Some("expired".into()),
                done: false,
            },
        );
    }
    let server = Server::new(|r| r.sample(1, 17, 6)).unwrap();
    copy(&server.linear(), &raw).unwrap();
    assert_eq!(raw.count(Kind::Comment), 6);
    assert_eq!(raw.count(Kind::History), 17);
    assert_eq!(raw.count(Kind::Link), 17);
    assert_eq!(
        server
            .requests()
            .iter()
            .filter(|r| r.name == "States")
            .count(),
        1
    );
}

#[test]
fn a_shared_list_that_still_fails_is_reported_and_the_next_one_runs() {
    for partial in [true, false] {
        let server=Server::new(move |r| {
            if r.name=="Customers" {
                return Reply::json(200,json!({"data":if partial {json!({"customers":{"nodes":[{"id":"half"}]}})}else{Value::Null},"errors":[{"message":"private-words"}]}));
            }
            r.sample(1,0,0)
        }).unwrap();
        let raw = Memory::default();
        let result = copy(&server.linear(), &raw).unwrap();
        assert_eq!(result.hidden.len(), 1);
        assert_eq!(result.hidden[0].reason, Error::Refused);
        assert_eq!(raw.count(Kind::Customer), 0);
        assert_eq!(raw.count(Kind::CustomerNeed), 1);
        assert_eq!(
            server
                .requests()
                .iter()
                .rfind(|r| r.name == "Customers")
                .unwrap()
                .first,
            5
        );
    }
}

#[test]
fn a_refused_team_list_names_the_list_and_the_team_problem() {
    let server = Server::new(|r| {
        if r.name == "Issues" {
            Reply::error(403, "FORBIDDEN")
        } else {
            r.sample(1, 0, 0)
        }
    })
    .unwrap();
    let error = copy(&server.linear(), &Memory::default())
        .err()
        .unwrap()
        .to_string();
    assert!(error.contains("can't access the team's") && error.contains("issues"));
}

#[test]
fn refused_details_leave_the_issues_and_all_pages_of_history_in_the_copy() {
    let server = Server::new(|r| match r.name.as_str() {
        "Issues" if r.variables["details"] == true => Reply::json(
            200,
            json!({
                "data":{"issues":{"nodes":[{"id":"half"}],"pageInfo":{"hasNextPage":false}}},
                "errors":[{"path":["issues","nodes",0,"releases"],
                    "extensions":{"type":"feature not accessible"}}]
            }),
        ),
        "Histories" if r.variables["details"] == true => Reply::error(403, "FORBIDDEN"),
        _ => r.sample(1, 16, 0),
    })
    .unwrap();
    let raw = Memory::default();
    let fetched = copy(&server.linear(), &raw).unwrap();
    assert_eq!(raw.count(Kind::Issue), 1);
    assert_eq!(raw.count(Kind::History), 16);
    assert_eq!(raw.count(Kind::Link), 16);
    let rows = raw.records.borrow();
    let issue = &rows[&(Kind::Issue, "TST-1".into())];
    assert_eq!(issue["title"], "Issue 1");
    assert!(issue.get("releases").is_none());
    let last = &rows[&(Kind::History, "h-TST-1-15".into())];
    assert_eq!(last["toTitle"], "Title 15");
    assert!(last.get("customerNeedId").is_none());
    assert_eq!(fetched.hidden.len(), 2);
    for gap in &fetched.hidden {
        assert_eq!(gap.reason, Error::Details);
        assert_eq!(gap.team_key.as_deref(), Some("TST"));
    }
}

#[test]
fn the_team_and_workspace_fields_are_kept() {
    let mut w = Workspace::with(2, 1, 1);
    w.data["users"][0]["email"] = json!("mail-one");
    w.data["externalUsers"][0]["email"] = json!("mail-two");
    w.data["issues"][0]["slaType"] = json!("test");
    w.data["issues"][0]["history"][0]["botActor"] =
        json!({"type":"bot","userDisplayName":"Person 1","subType":"test"});
    w.data["issues"][0]["history"][0]["toSlaType"] = json!("test");
    w.data["issues"][0]["labelIds"] = json!(["other"]);
    w.data["projects"][0]["health"] = json!("onTrack");
    w.data["cycles"][0]["progress"] = json!(0.5);
    w.data["initiatives"][0]["startedAt"] = json!("then");
    w.data["projectMilestones"][0]["documentContent"] = json!({"id":"text"});
    let server = w.serve().unwrap();
    let raw = Memory::default();
    copy(&server.linear(), &raw).unwrap();
    let rows = raw.records.borrow();
    for (kind, id, field, value) in [
        (Kind::User, "person-1", "email", json!("mail-one")),
        (
            Kind::ExternalUser,
            "externalUsers",
            "email",
            json!("mail-two"),
        ),
        (Kind::Issue, "TST-1", "slaType", json!("test")),
        (Kind::History, "h-TST-1-0", "toSlaType", json!("test")),
        (Kind::Project, "p", "health", json!("onTrack")),
        (Kind::Cycle, "TST", "progress", json!(0.5)),
        (Kind::Initiative, "initiative", "startedAt", json!("then")),
        (Kind::Team, "TST", "issueCount", json!(2)),
        // Comments on its text name only this.
        (
            Kind::Milestone,
            "projectMilestones",
            "documentContent",
            json!({"id":"text"}),
        ),
    ] {
        assert_eq!(rows[&(kind, id.into())][field], value);
    }
    assert_eq!(
        rows[&(Kind::History, "h-TST-1-0".into())]["botActor"]["userDisplayName"],
        "Person 1"
    );
    assert_eq!(
        rows[&(Kind::Team, "TST".into())]["organization"]["urlKey"],
        "test"
    );
    assert_eq!(raw.count(Kind::Label), 2);
    assert!(server.requests().iter().any(|r| r.name == "Label"));
    assert_eq!(raw.count(Kind::Issue), 2);
}

#[test]
fn shared_comments_documents_subscribers_and_project_lists_are_followed() {
    let mut w = Workspace::with(1, 1, 1);
    let teams = json!([{"id":"TST"}]);
    let project = json!({"accessibleTeams":teams});
    let docs = json!([
        {"id":"cycle","cycle":{"team":{"id":"TST"}},"subscribers":[]},
        {"id":"release","release":{"pipeline":{"teams":teams}},"subscribers":[]},
        {"id":"initiative","initiative":{"teams":teams},"subscribers":[]}
    ]);
    w.data["documents"] = docs;
    for field in ["externalLinks", "relations", "inverseRelations"] {
        w.data["projects"][0][field] = json!(
            (0..115)
                .map(|i| json!({"id":format!("{field}-{i}")}))
                .collect::<Vec<_>>()
        );
    }
    let users = json!(
        (0..118)
            .map(|i| json!({"id":i.to_string(),"active":false}))
            .collect::<Vec<_>>()
    );
    w.data["issues"][0]["subscribers"] = users.clone();
    w.data["documents"][0]["subscribers"] = users;
    for c in [
        json!({"project":project}),
        json!({"projectUpdate":{"project":project}}),
        json!({"initiative":{"id":"initiative"}}),
        json!({"initiativeUpdate":{"id":"update"}}),
        json!({"documentContent":{"document":{"cycle":{"team":{"id":"TST"}}}}}),
    ] {
        let rows = w.data["comments"].as_array_mut().unwrap();
        let mut c = c;
        c["id"] = json!(format!("shared-{}", rows.len()));
        rows.push(c);
    }
    let server = w.serve().unwrap();
    let raw = Memory::default();
    copy(&server.linear(), &raw).unwrap();
    assert_eq!(raw.count(Kind::Document), 3);
    assert_eq!(raw.count(Kind::Comment), 6);
    for (kind, id) in [(Kind::Issue, "TST-1"), (Kind::Document, "cycle")] {
        assert_eq!(
            raw.records.borrow()[&(kind, id.into())]["subscribers"]["nodes"]
                .as_array()
                .unwrap()
                .len(),
            118
        );
    }
    assert_eq!(raw.count(Kind::ProjectLink), 115);
    assert_eq!(raw.count(Kind::ProjectRelation), 230);
    assert_eq!(raw.count(Kind::InitiativeUpdate), 1);
}

#[test]
fn two_teams_share_a_project_and_workspace_lists() {
    let server = Workspace::with(10, 2, 3).serve().unwrap();
    let raw = Memory::default();
    server
        .linear()
        .fetch(
            &["TST".into(), "ABC".into()],
            &raw,
            &|_| {},
            &Stop::default(),
        )
        .unwrap();
    assert_eq!(raw.count(Kind::Issue), 11);
    assert_eq!(raw.count(Kind::State), 2);
    assert_eq!(raw.count(Kind::Project), 1);
    assert_eq!(
        server
            .requests()
            .iter()
            .filter(|r| r.name == "Users")
            .count(),
        1
    );
    assert_eq!(
        server
            .requests()
            .iter()
            .filter(|r| r.name == "Projects")
            .count(),
        2
    );
}

#[test]
fn resuming_keeps_changes_on_a_repeated_first_page() {
    let server = Server::new(|r| r.sample(1, 2, 0)).unwrap();
    let raw = Memory::default();
    let stop = Stop::default();
    let result = server.linear().fetch(
        &["TST".into()],
        &raw,
        &|p| {
            if p.kind == Kind::Link && p.records == 2 {
                stop.stop();
            }
        },
        &stop,
    );
    assert!(matches!(result, Err(Error::Stopped)));
    assert_eq!(raw.count(Kind::Issue), 0);
    let server = Server::new(|r| r.sample(1, 3, 0)).unwrap();
    copy(&server.linear(), &raw).unwrap();
    assert_eq!(raw.count(Kind::Link), 3);
    assert!(
        raw.marks
            .borrow()
            .contains_key(&(Kind::Relation, "inverse:TST-1".into()))
    );
}

#[test]
fn an_issue_can_come_or_go_between_the_two_walks() {
    let mut w = Workspace::with(1, 0, 1);
    let server = Server::new(move |r| {
        if r.name == "Histories" {
            w.data["issues"][0]["id"] = json!("new");
            w.data["issues"][0]["history"][0]["issue"]["id"] = json!("new");
        }
        w.answer(r)
    })
    .unwrap();
    let raw = Memory::default();
    copy(&server.linear(), &raw).unwrap();
    assert!(
        raw.records
            .borrow()
            .contains_key(&(Kind::Issue, "TST-1".into()))
    );
    assert_eq!(
        raw.records.borrow()[&(Kind::History, "h-TST-1-0".into())]["issue"]["id"],
        "new"
    );
    assert!(
        raw.marks
            .borrow()
            .contains_key(&(Kind::History, "new".into()))
    );
}

#[test]
fn a_refused_parent_gets_one_fresh_page_then_only_that_parent_is_named() {
    for (list, field, query, kind) in [
        ("issues", "attachments", "Links", Kind::Issue),
        ("projects", "members", "ProjectMembers", Kind::Project),
        ("initiatives", "links", "InitiativeLinks", Kind::Initiative),
        (
            "documents",
            "subscribers",
            "DocumentSubscribers",
            Kind::Document,
        ),
    ] {
        for gone in [true, false] {
            let mut w = Workspace::with(1, 0, 0);
            w.missing_code = "INPUT_ERROR";
            let mut first = w.data[list][0].clone();
            first["id"] = json!("missing");
            first[field] = json!(
                (0..15)
                    .map(|i| json!({"id":i.to_string()}))
                    .collect::<Vec<_>>()
            );
            w.data[list].as_array_mut().unwrap().insert(0, first);
            let server = Server::new(move |r| {
                if r.name == query {
                    if !gone {
                        return Reply::error(400, "INPUT_ERROR");
                    }
                    w.data[list].as_array_mut().unwrap().remove(0);
                }
                w.answer(r)
            })
            .unwrap();
            let raw = Memory::default();
            let result = copy(&server.linear(), &raw).unwrap();
            assert_eq!(raw.count(kind), 1, "{query}");
            assert_eq!(result.hidden.len(), 1);
            assert_eq!(result.hidden[0].kind, kind);
            assert_eq!(result.hidden[0].id.as_deref(), Some("missing"));
            assert_eq!(
                server.requests().iter().filter(|r| r.name == query).count(),
                if gone { 1 } else { 2 }
            );
        }
    }
}

#[test]
fn resuming_requires_the_same_teams() {
    let server = Workspace::with(1, 0, 0).serve().unwrap();
    let raw = Memory::default();
    let client = server.linear();
    copy(&client, &raw).unwrap();
    assert!(
        client
            .fetch(
                &["ABC".into(), "TST".into()],
                &raw,
                &|_| {},
                &Stop::default()
            )
            .is_err()
    );
    assert_eq!(raw.count(Kind::Team), 1);
}

#[test]
fn null_errors_are_empty_and_a_firewall_doesnt_speak_for_linear() {
    let server=Server::new(|r| if r.name=="Comments"{
        Reply::json(200,json!({"data":{"comments":{"nodes":[],"pageInfo":{"hasNextPage":false}}},"errors":null}))
    }else{r.sample(1,0,0)}).unwrap();
    copy(&server.linear(), &Memory::default()).unwrap();
    let server = Server::new(|_| Reply::text(403, "private-words")).unwrap();
    assert!(matches!(
        copy(&server.linear(), &Memory::default()),
        Err(Error::Answer)
    ));
}

#[test]
fn current_fields_replace_the_deprecated_ones() {
    for (query, old) in [
        (include_str!("../src/queries/Issues.graphql"), "boardOrder"),
        (include_str!("../src/queries/History.graphql"), "actors"),
        (include_str!("../src/queries/Histories.graphql"), "actors"),
        (include_str!("../src/queries/Views.graphql"), "filters"),
        (include_str!("../src/queries/Who.graphql"), "private"),
    ] {
        assert!(!query.split_whitespace().any(|s| s == old));
    }
    assert!(include_str!("../src/queries/Who.graphql").contains("visibility"));
}

#[test]
fn a_response_over_the_byte_limit_is_halved() {
    let mut first = true;
    let server = Server::new(move |r| {
        if r.name == "Issues" && first {
            first = false;
            return Reply::text(200, &" ".repeat(64 * 1024 * 1024 + 1));
        }
        r.sample(1, 0, 0)
    })
    .unwrap();
    copy(&server.linear(), &Memory::default()).unwrap();
    assert_eq!(
        server
            .requests()
            .iter()
            .filter(|r| r.name == "Issues")
            .map(|r| r.first)
            .collect::<Vec<_>>(),
        [44, 22]
    );
}

#[test]
fn memory_reads_by_id_and_in_number_order() {
    use nonlinear_linear::RawRead;
    let raw = Memory::default();
    let server = Workspace::with(12, 0, 0).serve().unwrap();
    server
        .linear()
        .fetch(&["TST".into()], &raw, &|_| {}, &Stop::default())
        .unwrap();
    let read: &dyn RawRead = &raw;
    assert_eq!(read.records(Kind::Issue).unwrap()[1].0, "TST-2");
    assert_eq!(
        read.get(Kind::Issue, "TST-10").unwrap().unwrap()["number"],
        10
    );
    assert!(read.get(Kind::Team, "unknown").unwrap().is_none());
}

#[test]
fn linked_records_stay_with_their_parent_across_pages() {
    let server = Server::new(|r| r.sample(1, 111, 0)).unwrap();
    let raw = Memory::default();
    copy(&server.linear(), &raw).unwrap();
    let rows = raw.records.borrow();
    for (kind, id, name) in [
        (Kind::Issue, "TST-1", "releases"),
        (Kind::Project, "p", "members"),
        (Kind::Project, "p", "attachments"),
        (Kind::Project, "p", "history"),
        (Kind::Initiative, "initiative", "links"),
        (Kind::Initiative, "initiative", "history"),
    ] {
        let list = &rows[&(kind, id.into())][name];
        assert_eq!(
            list["nodes"].as_array().map(Vec::len),
            Some(111),
            "{kind} {name}"
        );
        assert_eq!(list["pageInfo"]["hasNextPage"], false);
    }
}

#[test]
fn a_missing_label_is_named_and_the_issue_is_kept() {
    for code in ["ENTITY_NOT_FOUND", "FORBIDDEN", "absent", "null", "once"] {
        let mut w = Workspace::with(1, 3, 1);
        w.data["issues"][0]["labelIds"] = json!(["far"]);
        let mut first = true;
        if code == "once" {
            w.data["issueLabels"][1]["id"] = json!("far");
            w.data["issueLabels"][1]["parent"] = json!({"id":"group"});
            w.data["issueLabels"]
                .as_array_mut()
                .unwrap()
                .push(json!({"id":"group","team":{"id":"ABC"},"name":"Group","isGroup":true}));
            // Linear can leave the author blank or name someone no longer listed.
            w.data["issues"][0]["history"][0]["actorId"] = json!(null);
            w.data["comments"][0]["archivedAt"] = json!("2026-01-01T00:00:00Z");
            w.data["comments"][1]["parentId"] = json!("comment-0");
            for i in [1, 2] {
                w.data["comments"][i]["user"]["id"] = json!("former");
            }
            w.data["workflowStates"][0]["type"] = json!("started");
            w.data["projects"][0]["trashed"] = json!(true);
        }
        let server = Server::new(move |r| {
            if r.name == "Label" && code == "once" {
                if std::mem::take(&mut first) {
                    return Reply::error(400, "ENTITY_NOT_FOUND");
                }
                return w.answer(r);
            }
            if matches!(r.name.as_str(), "Label" | "CountLabel") && code == "null" {
                return Reply::json(200, json!({"data":{"issueLabel":null}}));
            }
            if matches!(r.name.as_str(), "Label" | "CountLabel")
                && !matches!(code, "absent" | "once")
            {
                return Reply::error(if code == "FORBIDDEN" { 403 } else { 400 }, code);
            }
            let answer = w.answer(r);
            if r.name == "CountTeam" {
                // On a second count only the team's own total differs.
                w.data["teams"][0]["issueCount"] = if w.data["teams"][0]["issueCount"] == 1 {
                    json!(2)
                } else {
                    json!(1)
                };
            }
            answer
        })
        .unwrap();
        let raw = Memory::default();
        let result = copy(&server.linear(), &raw).unwrap();
        assert_eq!(raw.count(Kind::Issue), 1);
        assert_eq!(result.hidden.len(), 1, "{code}");
        assert_eq!(result.hidden[0].kind, Kind::Label);
        assert_eq!(result.hidden[0].id.as_deref(), Some("far"));
        let resumed = copy(&server.linear(), &raw).unwrap();
        {
            let b = nonlinear_core::testing::Bench::empty();
            let translated =
                nonlinear_linear::translate(&raw, &Default::default(), &b.store, &|_| {}).unwrap();
            let compare = |translation| {
                nonlinear_linear::report::compare(
                    &server.linear(),
                    &raw,
                    &b.store,
                    &resumed,
                    translation,
                    &Stop::default(),
                )
                .unwrap()
            };
            let report = compare(&translated);
            let counted = code == "once";
            if counted {
                assert_eq!(raw.count(Kind::Label), 3);
                assert_eq!(report.odd.iter().filter(|o| o.id == "former").count(), 1);
                let mismatch = compare(&translated);
                assert_eq!(mismatch.lines, report.lines);
                assert!(mismatch.missing.is_empty());
                assert!(!mismatch.all_there());

                // A claim holds the status. Both sides still have the same IDs.
                let a = b.agent("agent-a", "one");
                b.store.claim(&a.ctx(), "TST-1", false, &[]).unwrap();
                raw.records
                    .borrow_mut()
                    .get_mut(&(Kind::State, "state-TST".into()))
                    .unwrap()["name"] = json!("Working");
                let again =
                    nonlinear_linear::translate(&raw, &Default::default(), &b.store, &|_| {})
                        .unwrap();
                let held = compare(&again);
                assert_eq!(held.kept_here, 1);
                assert!(
                    held.markdown()
                        .lines()
                        .nth(2)
                        .unwrap()
                        .contains("1 local record")
                );
                assert_eq!(held.lines, report.lines);
                assert!(!held.all_there());
            }
            assert_eq!(report.all_there(), counted, "{}", report.markdown());
            assert_eq!(
                report.markdown().contains("All items were copied."),
                counted
            );
            let labels = report.lines.iter().find(|l| l.kind == Kind::Label).unwrap();
            assert_eq!(labels.linear.is_some(), counted);
            assert_eq!(
                report
                    .odd
                    .iter()
                    .filter(|o| o.kind == Kind::Label && o.id == "far" && o.incomplete)
                    .count(),
                usize::from(!counted)
            );
        }
        if code == "once" {
            assert!(resumed.hidden.is_empty());
            assert!(
                raw.records
                    .borrow()
                    .contains_key(&(Kind::Label, "far".into()))
            );
            continue;
        }
        assert_eq!(resumed.hidden.len(), 1);
        assert!(
            !raw.marks
                .borrow()
                .contains_key(&(Kind::Label, "label:far".into()))
        );
    }
}

#[test]
fn a_refused_saved_place_restarts_only_that_list() {
    for (status, code) in [
        (400, "ENTITY_NOT_FOUND"),
        (403, "FEATURE_NOT_ACCESSIBLE"),
        (404, ""),
        (200, ""),
    ] {
        let raw = Memory::default();
        for (kind, of) in [
            (Kind::Comment, "TST"),
            (Kind::Link, "TST-1"),
            (Kind::History, "TST-1"),
            (Kind::Relation, "inverse:TST-1"),
            (Kind::ProjectLink, "p"),
            (Kind::User, ""),
            (Kind::Issue, "TST"),
            (Kind::Project, "TST"),
            (Kind::Initiative, ""),
        ] {
            raw.marks.borrow_mut().insert(
                (kind, of.into()),
                Mark {
                    cursor: Some("old".into()),
                    done: false,
                },
            );
        }
        for (kind, id) in [
            (Kind::Link, "attachments-0-0"),
            (Kind::History, "h-TST-1-0"),
            (Kind::Relation, "inverseRelations-0-0"),
            (Kind::ProjectLink, "externalLinks-0"),
        ] {
            raw.records
                .borrow_mut()
                .insert((kind, id.into()), json!({"id":id}));
        }
        let server = Server::new(move |r| {
            if r.variables["after"] == "old" {
                if code.is_empty() {
                    return Reply::json(status, json!({"data":{}}));
                }
                return Reply::error(status, code);
            }
            r.sample(1, 21, 1)
        })
        .unwrap();
        let result = copy(&server.linear(), &raw).unwrap();
        assert!(result.hidden.is_empty(), "{:?}", result.hidden);
        assert_eq!(
            server
                .requests()
                .iter()
                .filter(|r| r.variables["after"] == "old")
                .count(),
            9
        );
        assert_eq!(raw.count(Kind::Link), 21);
        assert_eq!(raw.count(Kind::History), 21);
        assert_eq!(raw.count(Kind::Relation), 42);
        assert_eq!(raw.count(Kind::ProjectLink), 21);
        assert!(raw.marks.borrow().values().all(|m| m.done));
    }
}

#[test]
fn one_unreadable_shared_list_never_hides_the_next_one() {
    for (status, code, reason) in [
        (403, "FEATURE_NOT_ACCESSIBLE", Error::Hidden),
        (400, "FEATURE_NOT_ACCESSIBLE", Error::Hidden),
        (200, "FORBIDDEN", Error::Hidden),
        (400, "ENTITY_NOT_FOUND", Error::Refused),
        (404, "", Error::Refused),
        (200, "", Error::Answer),
        (500, "", Error::Server),
    ] {
        let w = Workspace::with(1, 0, 0);
        let server = Server::new(move |r| {
            if r.name == "Customers" {
                if code.is_empty() {
                    return Reply::json(status, json!({"data":{}}));
                }
                return Reply::error(status, code);
            }
            w.answer(r)
        })
        .unwrap();
        let raw = Memory::default();
        let mut client = server.linear();
        client.record_waits(0, Default::default());
        let result = copy(&client, &raw).unwrap();
        assert_eq!(result.hidden.len(), 1);
        assert_eq!(result.hidden[0].kind, Kind::Customer);
        assert_eq!(result.hidden[0].reason, reason);
        assert_eq!(raw.count(Kind::CustomerNeed), 1);
        assert!(
            !raw.marks
                .borrow()
                .contains_key(&(Kind::Customer, String::new()))
        );
        if status == 500 || reason == Error::Hidden {
            assert_eq!(
                server
                    .requests()
                    .iter()
                    .filter(|r| r.name == "Customers")
                    .count(),
                if status == 500 { 3 } else { 1 }
            );
        }
    }
}

#[test]
fn refused_projects_and_shared_comments_say_what_is_missing() {
    let mut w = Workspace::with(1, 1, 0);
    w.data["teams"][1]["key"] = json!("TST2");
    let server = Server::new(move |r| match r.name.as_str() {
        "Projects" | "SharedComments" => Reply::error(403, "FORBIDDEN"),
        _ => w.answer(r),
    })
    .unwrap();
    let raw = Memory::default();
    let result = server
        .linear()
        .fetch(
            &["TST".into(), "ABC".into()],
            &raw,
            &|_| {},
            &Stop::default(),
        )
        .unwrap();
    assert_eq!(raw.count(Kind::Comment), 1);
    assert_eq!(result.hidden.len(), 3);
    for (item, (team, key)) in result.hidden.iter().zip([("ABC", "TST2"), ("TST", "TST")]) {
        assert_eq!(item.kind, Kind::Project);
        assert_eq!(item.team.as_deref(), Some(team));
        assert!(item.to_string().contains("links and relations"));
        assert!(item.to_string().contains(&format!("for team {key}.")));
    }
    assert_eq!(result.hidden[2].kind, Kind::Comment);
    assert!(result.hidden[2].to_string().contains("shared"));
}

#[test]
fn a_break_with_more_new_links_than_fit_on_the_first_page() {
    for new in [5, 40] {
        let workspace = |count| {
            let mut w = Workspace::with(1, 0, 0);
            w.data["issues"][0]["attachments"] = json!(
                (0..count)
                    .rev()
                    .map(|i| json!({"id":i.to_string()}))
                    .collect::<Vec<_>>()
            );
            w
        };
        let server = workspace(120).serve().unwrap();
        let raw = Memory::default();
        let stop = Stop::default();
        let result = server.linear().fetch(
            &["TST".into()],
            &raw,
            &|p| {
                if p.kind == Kind::Link && p.records == 100 {
                    stop.stop();
                }
            },
            &stop,
        );
        assert!(matches!(result, Err(Error::Stopped)));
        assert_eq!(raw.count(Kind::Link), 110);
        let server = workspace(120 + new).serve().unwrap();
        copy(&server.linear(), &raw).unwrap();
        assert_eq!(raw.count(Kind::Link), 120 + new);
        assert_eq!(
            server
                .requests()
                .iter()
                .filter(|r| r.name == "Links")
                .count(),
            if new == 5 { 1 } else { 2 }
        );
    }
}

#[test]
fn going_on_refreshes_the_teams_issue_count() {
    let raw = Memory::default();
    for n in [3, 9] {
        let server = Workspace::with(n, 0, 0).serve().unwrap();
        copy(&server.linear(), &raw).unwrap();
        assert_eq!(
            raw.records.borrow()[&(Kind::Team, "TST".into())]["issueCount"],
            n
        );
    }
}

#[test]
fn comments_on_descriptions_need_no_other_parent() {
    let mut w = Workspace::with(1, 0, 0);
    let project = json!({"accessibleTeams":[{"id":"TST"}]});
    w.data["comments"] = json!([
        {"id":"one","documentContent":{"project":project}},
        {"id":"two","documentContent":{"initiative":{"id":"initiative","teams":[{"id":"TST"}]}}},
        {"id":"three","documentContent":{"projectMilestone":{"project":project}}},
        {"id":"other","documentContent":{"project":{"accessibleTeams":[{"id":"ABC"}]}}}
    ]);
    let raw = Memory::default();
    copy(&w.serve().unwrap().linear(), &raw).unwrap();
    assert_eq!(raw.count(Kind::Comment), 3);
    assert!(
        !raw.records
            .borrow()
            .contains_key(&(Kind::Comment, "other".into()))
    );
}

#[test]
fn custom_emoji_and_members_of_the_selected_team_are_kept() {
    let mut w = Workspace::with(1, 0, 0);
    w.data["emojis"] = json!(
        (0..251)
            .map(|i| json!({"id":i.to_string(),"archivedAt":"then","url":"image"}))
            .collect::<Vec<_>>()
    );
    w.data["teams"][0]["memberships"] = json!(
        (0..251)
            .map(|i| json!({"id":i.to_string(),"archivedAt":"then","user":{"id":"person-1"}}))
            .collect::<Vec<_>>()
    );
    let raw = Memory::default();
    copy(&w.serve().unwrap().linear(), &raw).unwrap();
    assert_eq!(raw.count(Kind::Emoji), 251);
    assert_eq!(raw.count(Kind::TeamMembership), 251);
    let rows = raw.records.borrow();
    assert_eq!(rows[&(Kind::Emoji, "250".into())]["url"], "image");
    assert_eq!(
        rows[&(Kind::TeamMembership, "250".into())]["user"]["id"],
        "person-1"
    );
}

#[test]
fn saved_views_keep_the_order_groups_and_layout() {
    let mut w = Workspace::with(1, 0, 0);
    let settings = json!({
        "layout":"board","issueGrouping":"status","viewOrdering":"priority",
        "projectLayout":"timeline","projectViewOrdering":"name",
        "initiativeGrouping":"owner","fieldAssignee":true
    });
    w.data["customViews"][0]["viewPreferencesValues"] = settings.clone();
    let raw = Memory::default();
    copy(&w.serve().unwrap().linear(), &raw).unwrap();
    for (key, value) in settings.as_object().unwrap() {
        assert_eq!(
            raw.records.borrow()[&(Kind::View, "customViews".into())]["viewPreferencesValues"][key],
            *value,
            "{key}"
        );
    }
}

#[test]
fn an_issue_keeps_its_branch_name() {
    let mut w = Workspace::with(1, 0, 0);
    w.data["issues"][0]["branchName"] = json!("work");
    let raw = Memory::default();
    copy(&w.serve().unwrap().linear(), &raw).unwrap();
    assert_eq!(
        raw.records.borrow()[&(Kind::Issue, "TST-1".into())]["branchName"],
        "work"
    );
}

#[test]
fn a_disabled_project_member_on_the_next_page_is_kept() {
    let mut w = Workspace::with(1, 0, 0);
    w.data["projects"][0]["members"] = json!(
        (0..6)
            .map(|i| json!({"id":i.to_string(),"active":i<5}))
            .collect::<Vec<_>>()
    );
    let raw = Memory::default();
    copy(&w.serve().unwrap().linear(), &raw).unwrap();
    assert_eq!(
        raw.records.borrow()[&(Kind::Project, "p".into())]["members"]["nodes"][5]["id"],
        "5"
    );
}

#[test]
fn two_refused_parents_are_each_named_once() {
    let mut w = Workspace::with(3, 0, 0);
    for index in 0..2 {
        w.data["issues"][index]["subscribers"] = json!(
            (0..6)
                .map(|i| json!({"id":i.to_string()}))
                .collect::<Vec<_>>()
        );
    }
    let server = Server::new(move |r| {
        if r.name == "IssueSubscribers" {
            return Reply::error(403, "FEATURE_NOT_ACCESSIBLE");
        }
        w.answer(r)
    })
    .unwrap();
    let raw = Memory::default();
    let result = copy(&server.linear(), &raw).unwrap();
    assert_eq!(raw.count(Kind::Issue), 1);
    assert_eq!(
        result
            .hidden
            .iter()
            .map(|h| h.id.as_deref())
            .collect::<Vec<_>>(),
        [Some("TST-1"), Some("TST-2")]
    );
    assert_eq!(
        server
            .requests()
            .iter()
            .filter(|r| r.name == "IssueSubscribers")
            .count(),
        4
    );
}
