//! A count has to find the right records even when the totals match.
#![allow(clippy::unwrap_used)]

use nonlinear_core::{
    TrashId, TrashKind,
    testing::{Bench, owner_ctx, shown},
};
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
    team.data["issues"][0]["history"][0]["trashed"] = json!(true);
    team.data["issues"][0]["updatedAt"] = json!("2026-01-02T00:00:00.001Z");
    team.data["projectLabels"][0]["color"] = json!("bad");
    team.data["issues"][1]["archivedAt"] = json!("2026-01-02T00:00:00Z");
    team.data["issues"][2]["trashed"] = json!(true);
    let mut invalid = team.data["issues"][1].clone();
    invalid["id"] = json!("TST-4");
    invalid["identifier"] = json!("TST-4");
    invalid["number"] = json!(0);
    invalid["history"] = json!([]);
    team.data["issues"].as_array_mut().unwrap().push(invalid);
    team.data["teams"][0]["issueCount"] = json!(4);
    team.data["issueLabels"].as_array_mut().unwrap().extend([
        json!({"id":"group","name":"Group","isGroup":true}),
        json!({"id":"child","name":"Child","color":"bad","parent":{"id":"group"}}),
    ]);
    // A shared comment can point to an issue outside the selection.
    team.data["comments"][2]["issueId"] = json!("ABC-1");
    team.data["comments"][2]["issue"] = json!({"id":"ABC-1","team":{"id":"ABC"}});
    team.data["comments"][2]["initiative"] = json!({"id":"initiative"});
    team.data["projects"][0]["externalLinks"] = json!(
        (0..11)
            .map(|i| json!({"id":format!("external-{i}")}))
            .collect::<Vec<_>>()
    );
    let team = Arc::new(Mutex::new(team));
    let remote = team.clone();
    let server = Server::new(move |r| {
        let mut w = remote.lock().unwrap();
        if r.name == "Who" {
            w.answer(r).header("Date", "Fri, 02 Jan 2026 00:00:00 GMT")
        } else if r.name == "Comments" {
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
    // This Mac is ahead of Linear. The new comment must still count as new.
    linear.record_waits(1_800_000_000_000, Default::default());
    let raw = Memory::default();
    let stop = Stop::default();
    let fetched = linear.fetch(&["TST".into()], &raw, &|_| {}, &stop).unwrap();
    assert!(fetched.hidden.is_empty());
    let b = Bench::empty();
    let store = &b.store;
    raw.records
        .borrow_mut()
        .remove(&(Kind::Comment, "comment-162".into()))
        .unwrap();
    // Older versions of the two refused comments are still on the board.
    nonlinear_linear::translate(&raw, &suggest(&raw).unwrap(), store, &|_| {}).unwrap();
    {
        let mut rows = raw.records.borrow_mut();
        for id in ["comment-0", "comment-1"] {
            rows.get_mut(&(Kind::Comment, id.into())).unwrap()["body"] =
                json!("x".repeat(nonlinear_wire::MAX_TEXT + 1));
        }
    }

    let translated = translate_with_files(&raw, &suggest(&raw).unwrap(), store, &|_| {}, &|url| {
        Ok(url
            .ends_with("/one")
            .then(|| store.save_blob(&owner_ctx(), &b"abc"[..]).unwrap().0))
    })
    .unwrap();
    {
        let mut w = team.lock().unwrap();
        let comments = w.data["comments"].as_array_mut().unwrap();
        comments[0]["updatedAt"] = json!("2026-01-04T00:00:00Z");
        comments[3]["updatedAt"] = json!("2026-01-04T00:00:00Z");
        comments.remove(4);
        comments.push(
            json!({"id":"new","issueId":"TST-1","createdAt":"2026-01-04T00:00:00Z",
                             "updatedAt":"2026-01-04T00:00:00Z"}),
        );
    }
    let count_with = |source: &nonlinear_linear::Linear| {
        let mut report = compare(source, &raw, store, &fetched, &translated, &stop).unwrap();
        report.took = Duration::ZERO;
        report
    };
    let count = || count_with(&linear);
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
        (Some(3), 3, 2, 0)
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
        (Some(165), 163, 107, 54)
    );
    assert_eq!(line(Kind::Cycle).kept_only, 1);
    let history = line(Kind::History);
    assert_eq!(
        (history.linear, history.fetched, history.here),
        (Some(3), 3, 2)
    );
    assert_eq!(line(Kind::Label).kept_only, 1);
    assert_eq!(translated.made[&Kind::Label], 1);
    assert!(
        report
            .missing
            .iter()
            .any(|m| m.id == "TST-4" && m.why.contains("number"))
    );
    assert!(report.missing.iter().any(|m| m.id == "child"));
    assert_eq!(report.files, (1, 3));
    assert!(report.missing.iter().any(|m| m.kind == Kind::ProjectLabel));
    assert_eq!(report.missing.len(), 8, "{:?}", report.missing);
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
        4,
        "{:?}",
        report.changed_meanwhile
    );
    for id in ["comment-0", "comment-3", "comment-4", "new"] {
        assert!(report.changed_meanwhile.iter().any(|s| s.contains(id)));
    }
    assert!(!report.all_there());
    let markdown = report.markdown();
    assert!(markdown.contains("8 items are missing"));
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
    // Either convention for Linear's counter can agree with the list.
    team.lock().unwrap().data["teams"][0]["issueCount"] = json!(3);
    assert_eq!(count(), report);
    team.lock().unwrap().data["teams"][0]["issueCount"] = json!(8);
    let mismatch = count();
    assert!(mismatch.odd.iter().any(|o| o.kind == Kind::Issue
        && o.incomplete
        && o.why.contains('8')
        && o.why.contains('4')
        && o.why.contains('3')));
    team.lock().unwrap().data["teams"][0]["issueCount"] = json!(4);
    // Losing a child page says nothing about its parent or the other lists.
    let remote = team.clone();
    let children = Server::new(move |r| match r.name.as_str() {
        "CountComments" if r.variables["id"] == "TST-2" => Reply::error(403, "FORBIDDEN"),
        "CountProjectLinks" => Reply::error(403, "FORBIDDEN"),
        _ => remote.lock().unwrap().answer(r),
    })
    .unwrap();
    let partial = count_with(&children.linear());
    for (kind, id) in [(Kind::Comment, "TST-2"), (Kind::ProjectLink, "p")] {
        assert!(
            partial
                .odd
                .iter()
                .any(|o| o.kind == kind && o.id == id && o.incomplete)
        );
    }
    assert_eq!(
        partial
            .lines
            .iter()
            .filter(|l| l.linear.is_none())
            .map(|l| l.kind)
            .collect::<Vec<_>>(),
        [Kind::ProjectLink, Kind::Comment]
    );
    // Only the change on the unreadable issue is uncertain.
    let mut changes = report.changed_meanwhile.clone();
    changes.retain(|change| !change.contains("comment-4"));
    assert_eq!(partial.changed_meanwhile, changes);
    assert_eq!(partial.missing, report.missing);
    let remote = team.clone();
    let restricted = Server::new(move |r| match r.name.as_str() {
        "CountProjects"
        | "CountProjectLabels"
        | "CountTeamMemberships"
        | "CountCustomers"
        | "CountSharedComments" => Reply::error(403, "FORBIDDEN"),
        _ => remote.lock().unwrap().answer(r),
    })
    .unwrap();
    let limited = count_with(&restricted.linear());
    for kind in [
        Kind::Customer,
        Kind::TeamMembership,
        Kind::Project,
        Kind::ProjectLabel,
        Kind::ProjectLink,
        Kind::ProjectRelation,
        Kind::Comment,
    ] {
        assert_eq!(
            limited
                .lines
                .iter()
                .find(|l| l.kind == kind)
                .unwrap()
                .linear,
            None
        );
    }
    assert_eq!(limited.changed_meanwhile, report.changed_meanwhile);
    assert_eq!(limited.missing, report.missing);
    assert!(limited.markdown().contains("| customers | Not counted |"));
    assert!(!limited.markdown().contains("``"));
    let id = store.view_issue("TST-1").unwrap().attachments[0]
        .id
        .to_string();
    store.trash(&owner_ctx(), TrashKind::File, &id).unwrap();
    assert_eq!(count().files, (1, 3));
    store
        .empty_trash(
            &owner_ctx(),
            &shown(
                store,
                &[TrashId {
                    kind: TrashKind::File,
                    id,
                }],
            ),
        )
        .unwrap();
    let emptied = count();
    assert_eq!(emptied.files, (0, 0));
    assert!(
        emptied
            .missing
            .iter()
            .any(|m| m.kind == Kind::File && m.name == "one")
    );
    {
        let mut w = team.lock().unwrap();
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
