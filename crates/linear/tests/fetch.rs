//! Every page, including those inside another page.
#![allow(clippy::unwrap_used)]

use std::cell::RefCell;
use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::sync::{Arc, Mutex};

use nonlinear_linear::stand_in::{Reply, Request, Server, inspect};
use nonlinear_linear::{Error, Fetched, Kind, Linear, Mark, Page, Raw, Stop};
use rand::{RngExt, SeedableRng, rngs::StdRng};
use serde_json::{Value, json};

#[derive(Default, PartialEq)]
struct Copy {
    records: RefCell<BTreeMap<(Kind, String), Value>>,
    marks: RefCell<BTreeMap<(Kind, String), Mark>>,
}

impl Raw for Copy {
    fn keep(&self, page: &Page) -> Result<(), Error> {
        let key = (page.kind, page.of.clone().unwrap_or_default());
        let mut marks = self.marks.borrow_mut();
        assert!(!marks.get(&key).is_some_and(|m| m.done));
        marks.insert(
            key,
            Mark {
                cursor: page.cursor.clone(),
                done: page.done,
            },
        );
        for (id, record) in &page.records {
            assert_eq!(record["id"], *id);
            self.records
                .borrow_mut()
                .insert((page.kind, id.clone()), record.clone());
        }
        Ok(())
    }

    fn marks(&self) -> Result<BTreeMap<(Kind, String), Mark>, Error> {
        Ok(self.marks.borrow().clone())
    }
}

impl Copy {
    fn count(&self, kind: Kind) -> usize {
        self.records
            .borrow()
            .keys()
            .filter(|(k, _)| *k == kind)
            .count()
    }
}

fn copy(linear: &Linear, raw: &Copy) -> Result<Fetched, Error> {
    linear.fetch(&["TST".into()], raw, &|_| {}, &Stop::default())
}

fn queries() -> BTreeSet<String> {
    fs::read_dir("src/queries")
        .unwrap()
        .map(|entry| {
            let path = entry.unwrap().path();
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
        r.sample(1, 300, 1)
    })
    .unwrap();
    let raw = Copy::default();
    copy(&server.linear(), &raw).unwrap();
    assert_eq!(
        raw.records
            .borrow()
            .keys()
            .map(|k| k.0)
            .collect::<BTreeSet<_>>()
            .len(),
        23
    );
    assert_eq!(*sent.lock().unwrap(), files);
    for text in files {
        assert!(inspect(&text, &json!({"first": 5})).is_some());
    }
}

#[test]
fn every_page_is_followed_by_its_marker() {
    for count in [1, 250, 251, 1000] {
        let server = Server::new(move |r| r.sample(1, 0, count)).unwrap();
        let raw = Copy::default();
        copy(&server.linear(), &raw).unwrap();
        assert_eq!(raw.count(Kind::Comment), count);
        assert!(
            raw.records
                .borrow()
                .values()
                .any(|v| v["extra"] == json!({"whole":[1, null]}))
        );
    }
}

#[test]
fn archived_records_are_asked_for() {
    for text in queries() {
        let request = inspect(&text, &json!({"first": 5})).unwrap();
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
    copy(&server.linear(), &Copy::default()).unwrap();
    assert!(inspect("query Bad { issues { nodes { id } } }", &json!({})).is_none());
}

#[test]
fn an_issue_with_300_of_everything_has_300() {
    let server = Server::new(|r| r.sample(1, 300, 300)).unwrap();
    let raw = Copy::default();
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
    let whole = Copy::default();
    let server = Server::new(|r| r.sample(2, 117, 501)).unwrap();
    copy(&server.linear(), &whole).unwrap();
    let mut dice = StdRng::seed_from_u64(61);
    let calls = server.calls();
    for _ in 0..30 {
        let break_at = dice.random_range(0..calls);
        let mut left = break_at;
        let broken = Server::new(move |r| {
            if left == 0 {
                return Reply::Disconnect;
            }
            left -= 1;
            r.sample(2, 117, 501)
        })
        .unwrap();
        let raw = Copy::default();
        assert!(copy(&broken.linear(), &raw).is_err());
        copy(&server.linear(), &raw).unwrap();
        assert!(raw == whole);
        let before = server.calls();
        copy(&server.linear(), &raw).unwrap();
        assert!(server.calls() - before <= 1);
    }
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
    let raw = Copy::default();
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
    let raw = Copy::default();
    copy(&server.linear(), &raw).unwrap();
    assert_eq!(*attempts.lock().unwrap(), [50, 25, 12, 6, 5, 5]);
    assert_eq!(raw.count(Kind::Issue), 6);
}

#[test]
fn an_unreadable_list_is_named_and_left_unfinished() {
    let server = Server::new(|r| {
        if r.name == "Documents" {
            Reply::json(403, json!({}))
        } else {
            r.sample(1, 0, 1)
        }
    })
    .unwrap();
    let raw = Copy::default();
    let result = copy(&server.linear(), &raw).unwrap();
    assert_eq!(result.hidden, [Kind::Document]);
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
                r.sample(1, 11, 0)
            }
        })
        .unwrap();
        let raw = Copy::default();
        assert!(matches!(copy(&server.linear(), &raw), Err(Error::Answer)));
        assert_eq!(
            raw.count(if operation == "Relations" {
                Kind::Issue
            } else {
                Kind::Project
            }),
            0
        );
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
    let raw = Copy::default();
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
        let raw = Copy::default();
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
    let raw = Copy::default();
    assert!(matches!(copy(&server.linear(), &raw), Err(Error::Answer)));
    assert_eq!(raw.count(Kind::Issue), 0);
    assert_eq!(server.calls(), 3 + 5);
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
    let raw = Copy::default();
    copy(&server.linear(), &raw).unwrap();
    assert_eq!(raw.count(Kind::Comment), 251);
}
