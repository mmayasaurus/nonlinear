//! A count has to find the right records even when the totals match.
#![allow(clippy::unwrap_used)]

use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_linear::{
    Error, Kind, Memory, Stop,
    report::compare,
    stand_in::{Reply, Server, Workspace},
    suggest, translate_with_files,
};
use serde_json::json;
use std::sync::{Arc, Mutex};
use std::time::Duration;

#[test]
fn the_copy_and_what_linear_says_afterwards() {
    let mut team = Workspace::with(3, 165, 3);
    team.data["issues"][0]["description"] = json!(
        "Private words [link](https://linear.app/test/issue/private-part) ![here](https://uploads.linear.app/one) ![gone](https://uploads.linear.app/two)"
    );
    team.data["issues"][1]["archivedAt"] = json!("2026-01-02T00:00:00Z");
    team.data["issues"][2]["trashed"] = json!(true);
    let team = Arc::new(Mutex::new(team));
    let remote = team.clone();
    let server = Server::new(move |r| {
        let mut w = remote.lock().unwrap();
        if r.name == "Comments" {
            // The flat list omits one that the issue still has.
            let last = w.data["comments"].as_array_mut().unwrap().pop().unwrap();
            let answer = w.answer(r);
            w.data["comments"].as_array_mut().unwrap().push(last);
            answer
        } else {
            w.answer(r)
        }
    })
    .unwrap();
    let mut linear = server.linear();
    linear.record_waits(1_767_312_000_000, Default::default());
    let raw = Memory::default();
    let stop = Stop::default();
    let fetched = linear.fetch(&["TST".into()], &raw, &|_| {}, &stop).unwrap();
    assert!(fetched.hidden.is_empty());
    {
        let mut rows = raw.records.borrow_mut();
        rows.remove(&(Kind::Comment, "comment-162".into())).unwrap();
        for id in ["comment-0", "comment-1"] {
            rows.get_mut(&(Kind::Comment, id.into())).unwrap()["body"] =
                json!("x".repeat(nonlinear_wire::MAX_TEXT + 1));
        }
    }
    let b = Bench::empty();
    let store = &b.store;
    let translated = translate_with_files(&raw, &suggest(&raw).unwrap(), store, &|_| {}, &|url| {
        Ok(url
            .ends_with("/one")
            .then(|| store.save_blob(&owner_ctx(), &b"abc"[..]).unwrap().0))
    })
    .unwrap();
    {
        let mut w = team.lock().unwrap();
        let comments = w.data["comments"].as_array_mut().unwrap();
        comments[3]["updatedAt"] = json!("2026-01-04T00:00:00Z");
        comments.remove(4);
        comments.push(
            json!({"id":"new","issueId":"TST-1","createdAt":"2026-01-04T00:00:00Z",
                             "updatedAt":"2026-01-04T00:00:00Z"}),
        );
    }
    let count = || {
        let mut report = compare(&linear, &raw, store, &fetched, &translated, &stop).unwrap();
        report.took = Duration::ZERO;
        report
    };
    let before = server.calls();
    let report = count();
    for r in &server.requests()[before..] {
        assert!(
            !r.query.contains("body")
                && !r.query.contains("title")
                && !r.query.contains("description")
        );
        assert!(r.points <= 8000);
    }
    let line = |kind| report.lines.iter().find(|l| l.kind == kind).unwrap();
    let issues = line(Kind::Issue);
    assert_eq!(
        (issues.linear, issues.fetched, issues.here, issues.kept_only),
        (2, 2, 2, 0)
    );
    assert_eq!(report.trash[&Kind::Issue], 1);
    let comments = line(Kind::Comment);
    assert_eq!(
        (
            comments.linear,
            comments.fetched,
            comments.here,
            comments.kept_only
        ),
        (165, 163, 107, 54)
    );
    assert_eq!(line(Kind::Cycle).kept_only, 1);
    assert_eq!(report.files, (1, 3));
    assert_eq!(report.missing.len(), 5, "{:?}", report.missing);
    for id in ["comment-0", "comment-1", "comment-162", "comment-164"] {
        let item = report.missing.iter().find(|m| m.id == id).unwrap();
        assert_eq!(item.kind, Kind::Comment);
        assert!(item.name.contains("TST-"), "{item:?}");
        assert_eq!(
            item.why.contains("characters"),
            matches!(id, "comment-0" | "comment-1")
        );
    }
    assert!(
        report
            .missing
            .iter()
            .any(|m| m.kind == Kind::File && m.name == "two")
    );
    assert_eq!(
        report.changed_meanwhile.len(),
        3,
        "{:?}",
        report.changed_meanwhile
    );
    for id in ["comment-3", "comment-4", "new"] {
        assert!(report.changed_meanwhile.iter().any(|s| s.contains(id)));
    }
    let markdown = report.markdown();
    assert!(markdown.contains("comment-162") && markdown.contains("comment-1"));
    for private in [
        "Private words",
        "private-part",
        "Comment 3",
        "Issue 1",
        "uploads.linear.app",
    ] {
        assert!(!format!("{report:?}{markdown}").contains(private));
    }
    let again = count();
    assert_eq!(report, again);
    assert_eq!(markdown, again.markdown());
    team.lock().unwrap().data["teams"][0]["issueCount"] = json!(4);
    assert_eq!(
        compare(&linear, &raw, store, &fetched, &translated, &stop),
        Err(Error::Answer)
    );
    {
        let mut w = team.lock().unwrap();
        w.data["teams"][0]["issueCount"] = json!(3);
        // Nobody can tell whether an unseen comment with no time is new.
        let new = w.data["comments"]
            .as_array_mut()
            .unwrap()
            .last_mut()
            .unwrap();
        new["createdAt"] = json!(null);
        new["updatedAt"] = json!(null);
    }
    assert_eq!(
        compare(&linear, &raw, store, &fetched, &translated, &stop),
        Err(Error::Answer)
    );
    for (status, error) in [
        (401, Error::Key),
        (0, Error::Connection),
        (429, Error::Stopped),
    ] {
        let stop = Stop::default();
        let signal = stop.clone();
        let broken = Server::new(move |r| {
            if r.name != "CountCycles" {
                return r.sample(3, 0, 0);
            }
            match status {
                401 => Reply::error(status, "UNAUTHENTICATED"),
                0 => Reply::Disconnect,
                _ => {
                    signal.stop();
                    Reply::error(status, "RATELIMITED")
                }
            }
        })
        .unwrap();
        assert_eq!(
            compare(&broken.linear(), &raw, store, &fetched, &translated, &stop),
            Err(error)
        );
    }
}
