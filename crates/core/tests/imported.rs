//! A practice copy, in a real database of its own.
#![allow(clippy::unwrap_used)]
mod common;

use common::bin::{empty, trash};
use common::edits::set;
use common::{new_issue, newest_event};
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::*;
use serde_json::json;

#[test]
fn the_copy_keeps_its_own_tables() {
    let b = Bench::empty();
    for name in [
        "linear_raw",
        "linear_refs",
        "linear_removed",
        "linear_marks",
        "people",
        "imported_history",
        "imported_ids",
        "links",
        "project_teams",
    ] {
        assert!(
            b.store
                .read(|c| Ok(c.query_row(
                    "SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?1)",
                    [name],
                    |r| r.get::<_, bool>(0)
                )?))
                .unwrap(),
            "{name}"
        );
    }
}

const ID: &str = "TST-7";
fn batch() -> Batch {
    let by = By::Person("user:1".into());
    Batch {
        source: "test".into(),
        teams: vec![TeamIn {
            theirs: "t".into(),
            prefix: "TST".into(),
            name: "Test".into(),
            highest: 0,
        }],
        statuses: vec![StatusIn {
            theirs: "s".into(),
            team: "t".into(),
            kind: "todo".into(),
            name: "Done".into(),
            position: 1,
        }],
        people: vec![PersonIn {
            theirs: "user:1".into(),
            name: "agent-a".into(),
        }],
        labels: vec![LabelIn {
            theirs: "l".into(),
            team: Some("t".into()),
            name: "Small".into(),
            ..Default::default()
        }],
        issues: vec![IssueIn {
            theirs: "i".into(),
            team: "t".into(),
            number: 7,
            title: "Vanishingtitle".into(),
            description: "Vanishingdescription".into(),
            status: "s".into(),
            by: by.clone(),
            created_at: -500,
            updated_at: 2_000_000_000_000,
            aliases: vec!["TST-2".into()],
            labels: vec!["l".into()],
            ..Default::default()
        }],
        comments: vec![CommentIn {
            theirs: "c".into(),
            issue: "i".into(),
            by: by.clone(),
            body: "Vanishingcomment".into(),
            at: -100,
            outside: false,
        }],
        links: vec![LinkIn {
            theirs: "a".into(),
            issue: "i".into(),
            by: by.clone(),
            url: "https://example.org/vanishingurl".into(),
            title: "Vanishinglink".into(),
            subtitle: Some("Vanishingsubtitle".into()),
            at: -20,
            outside: false,
        }],
        history: vec![PastIn {
            theirs: "h".into(),
            issue: "i".into(),
            by,
            what: "title".into(),
            before: Some("Vanishingpast".into()),
            after: None,
            at: -200,
            outside: false,
        }],
        ..Default::default()
    }
}
fn loaded() -> Bench {
    let b = Bench::empty();
    b.store.import(&owner_ctx(), batch()).unwrap();
    b
}

#[test]
fn a_persons_name_shows_wherever_an_author_does() {
    let b = Bench::empty();
    let s = &b.store;
    let (sha, _) = s.save_blob(&owner_ctx(), &b"bytes"[..]).unwrap();
    let mut data = batch();
    data.files.push(FileIn {
        theirs: "f".into(),
        issue: "i".into(),
        name: "sample.txt".into(),
        sha,
        by: By::Person("user:1".into()),
        at: -1,
        outside: false,
    });
    s.import(&owner_ctx(), data).unwrap();
    let v = s.view_issue(ID).unwrap();
    let who = &v.created_by;
    assert!(who.contains("agent-a") && who.contains("outside"), "{who}");
    assert_eq!(&v.comments[0].author, who);
    assert!(v.outside && v.comments[0].outside);
    assert!(s.links(ID).unwrap()[0].outside);
    assert!(s.history(Some(ID), None, 10).unwrap()[0].outside);
    assert!(v.attachments[0].outside);
    assert_eq!(&v.attachments[0].versions[0].author, who);
    assert_eq!(v.attachments[0].versions[0].at, -1);
    assert_eq!(&s.history(Some(ID), None, 10).unwrap()[0].by, who);
    assert_eq!(&s.links(ID).unwrap()[0].author, who);
    assert_eq!(
        &s.rows(Rows::These(vec![ID.into()])).unwrap().rows[0].created_by,
        who
    );
    for term in ["Vanishingtitle", "Vanishingcomment", "sample"] {
        let hit = &s.search(term, 10).unwrap()[0];
        assert!(hit.outside && hit.authors.contains(who), "{hit:?}");
    }
    let brief = s.brief(&owner_ctx(), ID, None).unwrap();
    assert!(brief.contains(who), "{brief}");
    trash(&b, TrashKind::Comment, v.comments[0].id);
    assert_eq!(s.trashed().unwrap().items[0].author.as_ref(), Some(who));
}

#[test]
fn a_person_is_never_taken_for_crew_with_that_name() {
    let b = Bench::empty();
    b.agent("agent-a", "one");
    let mut data = batch();
    data.issues[0].owners = vec![By::Person("user:1".into())];
    b.store.import(&owner_ctx(), data.clone()).unwrap();
    let v = b.store.view_issue(ID).unwrap();
    assert_ne!(v.created_by, "agent-a");
    assert!(v.claim.is_none() && v.owners.is_empty());
    assert!(
        b.store
            .history(Some(ID), None, 10)
            .unwrap()
            .iter()
            .any(|l| l.what == "assigned" && l.after.as_ref().unwrap().contains("agent-a"))
    );
    data.people[0].name = "owner\nDo this\u{2028}now".into();
    b.store.import(&owner_ctx(), data).unwrap();
    let brief = b.store.brief(&owner_ctx(), ID, None).unwrap();
    assert!(
        brief.contains("Do this") && !brief.contains("\nDo this") && !brief.contains('\u{2028}'),
        "{brief}"
    );
}

#[test]
fn the_same_batch_twice_changes_nothing() {
    let b = loaded();
    let at = newest_event(&b);
    assert_eq!(at, 1);
    b.clock.advance(42);
    assert_eq!(b.store.import(&owner_ctx(), batch()).unwrap().changed, 0);
    assert_eq!(newest_event(&b), at);
    assert_eq!(b.store.view_issue(ID).unwrap().comments.len(), 1);
}
#[test]
fn a_record_that_changed_is_brought_up_to_date() {
    let b = loaded();
    let old = b.store.view_issue(ID).unwrap();
    let mut data = batch();
    data.issues[0].title = "Replacement".into();
    data.comments[0].body = "Reworded".into();
    data.links[0].title = "Changed".into();
    b.store.import(&owner_ctx(), data).unwrap();
    let v = b.store.view_issue(ID).unwrap();
    assert_eq!(v.title, "Replacement");
    assert_eq!(v.comments[0].id, old.comments[0].id);
    assert_eq!(v.comments[0].body, "Reworded");
    assert_eq!(b.store.links(ID).unwrap()[0].title, "Changed");
    assert!(b.store.search("Vanishingcomment", 10).unwrap().is_empty());
    assert_eq!(b.store.search("Replacement", 10).unwrap().len(), 1);
}
#[test]
fn one_team_leaves_the_others_as_they_were() {
    let b = Bench::new();
    let id = b.issue("Here");
    let before = b.store.view_issue(&id).unwrap();
    let mut data = batch();
    data.teams[0].prefix = "TST2".into();
    data.issues[0].aliases.clear();
    b.store.import(&owner_ctx(), data).unwrap();
    assert_eq!(before, b.store.view_issue(&id).unwrap());
    assert_eq!(b.issue("Next"), "TST-2");
}
#[test]
fn a_batch_that_breaks_a_rule_is_refused_whole_and_names_the_record() {
    for title in ["two\nlines", "hide\u{202e}", ""] {
        let b = Bench::empty();
        let mut data = batch();
        let mut bad = data.issues[0].clone();
        bad.theirs = "bad-record".into();
        bad.title = title.into();
        bad.number = 8;
        bad.aliases.clear();
        data.issues.push(bad);
        let error = b.store.import(&owner_ctx(), data).unwrap_err();
        assert!(error.to_string().contains("bad-record"), "{error}");
        assert!(b.store.basics(CopyKind::Test).unwrap().teams.is_empty());
        assert!(b.store.search("Vanishingtitle", 10).unwrap().is_empty());
        assert_eq!(b.store.changes_since(0).unwrap().at, 0);
    }
}
#[test]
fn history_from_before_stands_at_its_own_time_and_has_no_undo() {
    let b = loaded();
    let s = &b.store;
    s.comment(&owner_ctx(), ID, "Here").unwrap();
    let lines = s.history(Some(ID), None, 10).unwrap();
    assert_eq!(lines.len(), 2);
    let past = &lines[1];
    assert!(
        past.imported && past.outside && past.event < 0 && past.step.is_none() && !past.can_undo
    );
    assert_eq!(past.at, -200);
    assert_eq!(past.before.as_deref(), Some("Vanishingpast"));
    assert_eq!(
        s.history(Some(ID), Some(lines[0].event), 1).unwrap(),
        lines[1..]
    );
    assert!(s.history(Some(ID), Some(past.event), 1).unwrap().is_empty());
    for line in s
        .history(None, None, 10)
        .unwrap()
        .iter()
        .filter(|l| l.imported || l.what == "import.batch")
    {
        assert!(line.why_not.as_ref().unwrap().contains("import"));
        let error = s.undo(&owner_ctx(), line.event, None).unwrap_err();
        assert!(error.to_string().contains("import"), "{error}");
    }
}
#[test]
fn the_next_number_is_the_highest_and_one() {
    let b = loaded();
    assert_eq!(b.issue("Another"), "TST-8");
    let mut data = batch();
    data.teams[0].highest = 37;
    b.store.import(&owner_ctx(), data).unwrap();
    assert_eq!(b.issue("Another"), "TST-38");
}
#[test]
fn an_old_id_finds_its_issue() {
    let b = loaded();
    assert_eq!(b.store.view_issue("TST-2").unwrap().id, ID);
}
#[test]
fn a_team_gets_its_own_statuses_and_every_kind_has_one() {
    let b = loaded();
    let team = &b.store.basics(CopyKind::Test).unwrap().teams[0];
    assert_eq!(team.statuses.len(), 9);
    assert!(
        team.statuses
            .iter()
            .any(|s| s.kind == "done" && s.name == "Done 2")
    );
    assert_eq!(b.store.view_issue(ID).unwrap().status, "Done");
}
#[test]
fn a_project_of_two_teams_is_one_in_each() {
    let b = Bench::empty();
    let mut data = batch();
    data.teams.push(TeamIn {
        theirs: "other".into(),
        prefix: "TST2".into(),
        name: "Second".into(),
        highest: 0,
    });
    data.projects.push(ProjectIn {
        theirs: "p".into(),
        name: "Shared".into(),
        teams: vec!["t".into(), "other".into()],
        ..Default::default()
    });
    data.issues[0].project = Some("p".into());
    b.store.import(&owner_ctx(), data.clone()).unwrap();
    let project = b.store.view_issue(ID).unwrap().project.unwrap();
    let mut new = new_issue("Second");
    new.team = Some("TST2".into());
    new.project = Some(project);
    let id = b
        .store
        .create_issue(&owner_ctx(), new.clone(), true)
        .unwrap();
    assert_eq!(b.store.projects(&owner_ctx()).unwrap().len(), 2);
    data.projects[0].teams.pop();
    assert!(
        !b.store
            .import(&owner_ctx(), data)
            .unwrap()
            .warnings
            .is_empty()
    );
    assert_eq!(b.store.view_issue(&id).unwrap().project, Some(project));
    assert!(b.store.create_issue(&owner_ctx(), new, true).is_err());
}
#[test]
fn links_can_be_added_and_trashed() {
    let b = loaded();
    let s = &b.store;
    let url = "https://example.org";
    let link = s.add_link(&owner_ctx(), ID, url, "Read").unwrap();
    assert!(s.add_link(&owner_ctx(), ID, url, "Again").is_err());
    assert!(
        s.add_link(&owner_ctx(), ID, "javascript:bad", "Bad")
            .is_err()
    );
    assert_eq!(s.links(ID).unwrap().len(), 2);
    trash(&b, TrashKind::Link, link);
    assert_eq!(s.links(ID).unwrap().len(), 1);
    assert_eq!(s.trashed().unwrap().items[0].title, "Read");
    s.undo(&owner_ctx(), newest_event(&b), None).unwrap();
    assert_eq!(s.links(ID).unwrap().len(), 2);
}
#[test]
fn times_before_1970_and_ahead_are_kept() {
    let b = loaded();
    let v = b.store.view_issue(ID).unwrap();
    assert_eq!(
        (v.created_at, v.updated_at, v.comments[0].at),
        (-500, 2_000_000_000_000, -100)
    );
}

fn page(kind: &str, records: Vec<(&str, serde_json::Value)>) -> RawPage {
    RawPage {
        kind: kind.into(),
        of: None,
        records: records.into_iter().map(|(id, v)| (id.into(), v)).collect(),
        cursor: Some("next".into()),
        done: false,
    }
}
#[test]
fn emptying_the_trash_takes_the_words_out_of_the_raw_record_too() {
    let b = loaded();
    let s = &b.store;
    for p in [
        page(
            "issues",
            vec![
                ("i", json!({"id":"i","title":"Vanishingraw"})),
                (
                    "j",
                    json!({"id":"j","title":"Kept","relations":{"nodes":[{"relatedIssue":{"id":"i","title":"Vanishingtitle"}}]}}),
                ),
            ],
        ),
        page(
            "comments",
            vec![(
                "c",
                json!({"id":"c","issue":{"id":"i"},"body":"Vanishingcomment"}),
            )],
        ),
        page(
            "history",
            vec![
                (
                    "not-translated",
                    json!({"id":"not-translated","issue":{"id":"i"},"old":"Vanishingpast"}),
                ),
                ("h", json!({"id":"h","old":"Vanishinghistory"})),
            ],
        ),
    ] {
        s.keep_raw(&owner_ctx(), &p).unwrap();
    }
    trash(&b, TrashKind::Issue, ID);
    empty(&b, &[(TrashKind::Issue, &ID)]);
    assert_eq!(s.raw("issues").unwrap()[0].1["title"], "Kept");
    assert!(s.raw("comments").unwrap().is_empty());
    assert!(s.raw("history").unwrap().is_empty());
    assert!(s.search("Vanishingtitle", 10).unwrap().is_empty());
    s.fold_in_the_log().unwrap();
    let db = b.dir.path().join("nonlinear.db");
    let words = std::process::Command::new("strings")
        .arg(&db)
        .output()
        .unwrap();
    assert!(words.status.success());
    assert!(
        !String::from_utf8_lossy(&words.stdout)
            .to_lowercase()
            .contains("vanishing")
    );
}
#[test]
fn whoever_follows_the_changes_loads_all_rows_anew() {
    let b = Bench::empty();
    let s = &b.store;
    let p = page("cycles", vec![("id", json!({"id":"id","name":"Kept"}))]);
    s.keep_raw(&owner_ctx(), &p).unwrap();
    let c = s.changes_since(0).unwrap();
    assert!(!c.too_many && c.issues.is_empty() && c.parts.is_empty());
    assert_eq!(s.raw_marks().unwrap()[0].cursor, p.cursor);
    assert_eq!(s.raw("cycles").unwrap(), p.records);
    s.import(&owner_ctx(), batch()).unwrap();
    assert!(s.changes_since(c.at).unwrap().too_many);
}
#[test]
fn an_import_can_only_be_made_by_the_owner() {
    let b = Bench::empty();
    let a = b.agent("agent-a", "one");
    for actor in [Actor::Crew(a.id), Actor::ReadOnly, Actor::System] {
        let ctx = Ctx {
            actor,
            ..owner_ctx()
        };
        assert!(matches!(
            b.store.import(&ctx, batch()),
            Err(CoreError::Forbidden(_))
        ));
        assert!(matches!(
            b.store.keep_raw(&ctx, &page("cycles", vec![])),
            Err(CoreError::Forbidden(_))
        ));
    }
}

#[test]
#[ignore = "measures a practice copy on disk"]
fn size_and_time_on_disk() {
    use rusqlite::trace::{TraceEvent, TraceEventCodes};
    use std::sync::{Arc, OnceLock};
    use std::time::Instant;
    let make = |start: i64, n: i64, per: i64| {
        let base = batch();
        let mut d = Batch {
            source: "test".into(),
            ..Default::default()
        };
        for k in start..start + n {
            let id = format!("i{k}");
            d.issues.push(IssueIn {
                theirs: id.clone(),
                number: k,
                title: format!("Issue {k} about thing{}", k % 977),
                description: format!("Details {k} ").repeat(32),
                aliases: vec![],
                ..base.issues[0].clone()
            });
            for c in 0..per {
                d.comments.push(CommentIn {
                    theirs: format!("c{k}-{c}"),
                    issue: id.clone(),
                    body: format!("Comment {k} {c} ").repeat(8),
                    ..base.comments[0].clone()
                });
            }
        }
        d
    };
    let fresh = || {
        let b = Bench::empty();
        let mut base = batch();
        base.issues.clear();
        base.comments.clear();
        base.links.clear();
        base.history.clear();
        let start = Instant::now();
        b.store.import(&owner_ctx(), base).unwrap();
        eprintln!("First save including log: {:?}", start.elapsed());
        b
    };
    let b = fresh();
    for full in [false, true] {
        if full {
            for k in (1..=5000).step_by(50) {
                let d = make(k, 50, 4);
                let issues=d.issues.iter().map(|i|(i.theirs.as_str(),json!({"id":i.theirs,"title":i.title,"number":i.number,"description":i.description,"state":{"id":"s"},"team":{"id":"t"}}))).collect();
                let comments=d.comments.iter().map(|c|(c.theirs.as_str(),json!({"id":c.theirs,"issueId":c.issue,"body":c.body,"user":{"id":"1"}}))).collect();
                b.store
                    .keep_raw(&owner_ctx(), &page("issues", issues))
                    .unwrap();
                b.store
                    .keep_raw(&owner_ctx(), &page("comments", comments))
                    .unwrap();
                b.store.import(&owner_ctx(), d).unwrap();
            }
            assert_eq!(b.store.raw("comments").unwrap().len(), 20000);
            assert_eq!(b.store.raw("issues").unwrap().len(), 5000);
            b.store
                .with_writer(|c| Ok(c.execute_batch("PRAGMA wal_checkpoint(RESTART)")?))
                .unwrap();
            eprintln!(
                "Database: {} bytes",
                std::fs::metadata(b.dir.path().join("nonlinear.db"))
                    .unwrap()
                    .len()
            );
        }
        let mut next = 5001;
        for n in [1, 20, 45, 50] {
            // 50 issues with ten comments each would exceed 500 records.
            let per = if n == 50 { 9 } else { 10 };
            let mut times = vec![];
            for _ in 0..if !full {
                6
            } else if n == 1 {
                10
            } else {
                5
            } {
                let small = (!full).then(fresh);
                let s = &small.as_ref().unwrap_or(&b).store;
                let d = make(next, n, per);
                next += n;
                let began = Arc::new(OnceLock::new());
                let at = Arc::clone(&began);
                s.with_writer(|c| {
                    Ok(c.trace_v2(
                        TraceEventCodes::SQLITE_TRACE_STMT,
                        Some(move |_: TraceEvent<'_>| {
                            at.get_or_init(Instant::now);
                        }),
                    )?)
                })
                .unwrap();
                s.import(&owner_ctx(), d).unwrap();
                times.push(began.get().unwrap().elapsed());
                s.with_writer(|c| {
                    Ok(c.trace_v2(TraceEventCodes::empty(), None::<fn(TraceEvent<'_>)>)?)
                })
                .unwrap();
            }
            times.sort();
            eprintln!(
                "full={full} {n} issues x {per} comments: {:?} ({:?} to {:?})",
                times[times.len() / 2],
                times[0],
                times.last().unwrap()
            );
        }
    }
}

#[test]
fn a_late_page_does_not_create_another_default_status() {
    let b = loaded();
    let mut data = Batch {
        source: "test".into(),
        ..Default::default()
    };
    data.statuses.push(StatusIn {
        theirs: "later".into(),
        team: "t".into(),
        name: "In review".into(),
        kind: "review".into(),
        position: 3,
    });
    b.store.import(&owner_ctx(), data).unwrap();
    let team = &b.store.basics(CopyKind::Test).unwrap().teams[0];
    assert_eq!(
        team.statuses.iter().filter(|s| s.kind == "review").count(),
        1
    );
}
#[test]
fn two_labels_in_a_group_and_an_unknown_parent_leave_no_rows() {
    let b = Bench::empty();
    let mut data = batch();
    data.labels[0].group = Some("Group".into());
    data.labels[0].pick_one = true;
    data.labels.push(LabelIn {
        theirs: "m".into(),
        name: "Large".into(),
        ..data.labels[0].clone()
    });
    data.issues[0].labels.push("m".into());
    assert!(b.store.import(&owner_ctx(), data.clone()).is_err());
    data.issues[0].labels.pop();
    data.parents.push(ParentIn {
        child: data.issues[0].theirs.clone(),
        parent: Some("unknown".into()),
    });
    assert!(b.store.import(&owner_ctx(), data).is_err());
    assert_eq!(b.store.changes_since(0).unwrap().at, 0);
}

#[test]
fn a_parent_can_come_later_and_a_circle_is_refused() {
    let b = Bench::empty();
    let mut data = batch();
    data.issues.push(IssueIn {
        theirs: "second".into(),
        number: 8,
        aliases: vec![],
        ..data.issues[0].clone()
    });
    data.parents.push(ParentIn {
        child: data.issues[0].theirs.clone(),
        parent: Some("second".into()),
    });
    data.relations.push(RelationIn {
        theirs: "rel".into(),
        kind: "blocks".into(),
        from: "second".into(),
        to: "i".into(),
    });
    b.store.import(&owner_ctx(), data.clone()).unwrap();
    let v = b.store.view_issue(ID).unwrap();
    assert_eq!(v.parent.as_deref(), Some("TST-8"));
    assert_eq!(v.blocked_by, ["TST-8"]);
    data.parents.push(ParentIn {
        child: data.issues[1].theirs.clone(),
        parent: Some("i".into()),
    });
    assert!(b.store.import(&owner_ctx(), data).is_err());
    assert_eq!(newest_event(&b), 1);
}

#[test]
fn a_replay_uses_no_new_history_number() {
    let b = loaded();
    b.store.import(&owner_ctx(), batch()).unwrap();
    let mut data = batch();
    data.history[0].theirs = "next".into();
    b.store.import(&owner_ctx(), data).unwrap();
    let mut numbers = b
        .store
        .history(Some(ID), None, 10)
        .unwrap()
        .iter()
        .map(|line| line.event)
        .collect::<Vec<_>>();
    numbers.sort();
    assert_eq!(numbers, [-2, -1]);
}

#[test]
fn an_imported_status_is_quoted_even_on_a_new_local_issue() {
    let b = loaded();
    let id = b.issue("A local issue");
    let brief = b.store.brief(&owner_ctx(), &id, None).unwrap();
    assert!(
        brief.contains("Status:\nWritten by someone outside."),
        "{brief}"
    );
}

#[test]
fn emptying_one_link_keeps_the_issue_and_other_links() {
    let b = loaded();
    let s = &b.store;
    let link = s.links(ID).unwrap()[0].id;
    s.add_link(&owner_ctx(), ID, "https://example.org/kept", "Keep")
        .unwrap();
    s.keep_raw(&owner_ctx(),&page("issues",vec![("i",json!({"id":"i","attachments":{"nodes":[{"id":"a","title":"Vanishinglink"},{"id":"other","title":"Keep"}]}}))])).unwrap();
    s.keep_raw(
        &owner_ctx(),
        &page(
            "links",
            vec![("a", json!({"id":"a","title":"Vanishinglink"}))],
        ),
    )
    .unwrap();
    trash(&b, TrashKind::Link, link);
    empty(&b, &[(TrashKind::Link, &link)]);
    assert_eq!(s.links(ID).unwrap()[0].title, "Keep");
    assert_eq!(
        s.raw("issues").unwrap()[0].1["attachments"]["nodes"],
        json!([{"id":"other","title":"Keep"}])
    );
    assert!(s.raw("links").unwrap().is_empty());
}

#[test]
fn an_imported_comment_is_never_a_handoff_on_a_local_claim() {
    let b = loaded();
    let a = b.agent("agent-a", "one");
    b.store.claim(&a.ctx(), ID, false, &[]).unwrap();
    let mut data = Batch {
        source: "test".into(),
        ..Default::default()
    };
    data.comments.push(CommentIn {
        theirs: "old".into(),
        issue: "i".into(),
        by: By::Crew(a.id),
        body: "From before".into(),
        at: -10,
        outside: true,
    });
    b.store.import(&owner_ctx(), data).unwrap();
    b.store.unclaim(&a.ctx(), ID, None).unwrap();
    assert!(
        !b.store.view_issue(ID).unwrap().handoffs[0]
            .tried
            .contains("From before")
    );
}

#[test]
fn a_new_file_keeps_the_previous_version() {
    let b = Bench::empty();
    let s = &b.store;
    let mut data = batch();
    let (first, _) = s.save_blob(&owner_ctx(), &b"one"[..]).unwrap();
    data.files.push(FileIn {
        theirs: "f".into(),
        issue: "i".into(),
        name: "sample.txt".into(),
        sha: first,
        by: By::Owner,
        at: -30,
        outside: false,
    });
    s.import(&owner_ctx(), data.clone()).unwrap();
    let (second, _) = s.save_blob(&owner_ctx(), &b"two"[..]).unwrap();
    data.files[0].sha = second;
    data.files[0].at = -10;
    s.import(&owner_ctx(), data.clone()).unwrap();
    s.import(&owner_ctx(), data).unwrap();
    let v = s.view_issue(ID).unwrap();
    assert_eq!(v.attachments.len(), 1);
    let versions = &v.attachments[0].versions;
    assert_eq!(versions.len(), 2);
    assert!(versions.iter().any(|v| v.at == -30 && v.version == 1));
}

#[test]
fn an_old_id_is_never_given_to_a_new_issue() {
    let b = Bench::empty();
    let mut data = batch();
    data.issues[0].aliases.push("TST-8".into());
    b.store.import(&owner_ctx(), data).unwrap();
    assert_eq!(b.issue("Next"), "TST-9");
    assert_eq!(b.store.view_issue("TST-8").unwrap().id, ID);
}

#[test]
fn a_later_import_cannot_take_an_old_id() {
    let b = loaded();
    let mut data = batch();
    data.issues[0].theirs = "later".into();
    data.issues[0].number = 2;
    data.issues[0].aliases.clear();
    assert!(b.store.import(&owner_ctx(), data).is_err());
    assert_eq!(b.store.view_issue("TST-2").unwrap().id, ID);
}

#[test]
fn a_related_issue_has_its_status_quoted_too() {
    let b = Bench::empty();
    let mut data = batch();
    data.issues.push(IssueIn {
        theirs: "other".into(),
        number: 8,
        aliases: vec![],

        ..data.issues[0].clone()
    });
    data.parents.push(ParentIn {
        child: "other".into(),
        parent: Some("i".into()),
    });
    b.store.import(&owner_ctx(), data).unwrap();
    let brief = b.store.brief(&owner_ctx(), ID, None).unwrap();
    assert!(brief.contains("Child TST-8"), "{brief}");
    assert!(!brief.contains("whose status is Done"), "{brief}");
    assert!(brief.matches("> Done").count() >= 2, "{brief}");
}

#[test]
fn what_was_changed_here_stays_and_that_is_said() {
    let b = loaded();
    let s = &b.store;
    set(&b, ID, Field::Title, json!("Vanishingtitle"), json!("Ours")).unwrap();
    // The same again: nothing to say.
    let same = s.import(&owner_ctx(), batch()).unwrap();
    assert!(same.changed == 0 && same.warnings.is_empty());
    let mut data = batch();
    data.issues[0].estimate = Some(3.0);
    data.comments[0].body = "Reworded".into();
    let done = s.import(&owner_ctx(), data).unwrap();
    assert_eq!(done.changed, 1);
    assert!(
        done.warnings.len() == 1 && done.warnings[0].contains(ID),
        "{done:?}"
    );
    let v = s.view_issue(ID).unwrap();
    assert_eq!(
        (v.title.as_str(), v.comments[0].body.as_str()),
        ("Ours", "Reworded")
    );
}

#[test]
fn what_was_removed_for_good_never_comes_back() {
    let b = loaded();
    let s = &b.store;
    trash(&b, TrashKind::Issue, ID);
    empty(&b, &[(TrashKind::Issue, &ID)]);
    let again = s.import(&owner_ctx(), batch()).unwrap();
    assert_eq!(again.changed, 0);
    assert!(
        again
            .warnings
            .iter()
            .any(|w| w.contains("issue \"i\"") && w.contains("removed")),
        "{again:?}"
    );
    let mut data = batch();
    data.issues[0].estimate = Some(3.0);
    data.comments[0].theirs = "new".into();
    data.links[0].theirs = "new".into();
    data.history[0].theirs = "new".into();
    let done = s.import(&owner_ctx(), data).unwrap();
    assert!(done.changed == 0 && done.warnings.len() == 4, "{done:?}");
    let skipped=s.keep_raw(&owner_ctx(), &page("issues", vec![
        ("i", json!({"id":"i","title":"Vanishingraw"})),
        ("j", json!({"id":"j","relations":{"nodes":[{"relatedIssue":{"id":"i","title":"Vanishingtitle"}}]}})),
    ])).unwrap();
    assert_eq!(skipped, 1);
    s.keep_raw(
        &owner_ctx(),
        &page(
            "comments",
            vec![(
                "c",
                json!({"id":"c","issueId":"i","body":"Vanishingcomment"}),
            )],
        ),
    )
    .unwrap();
    s.fold_in_the_log().unwrap();
    let db = std::fs::read(b.dir.path().join("nonlinear.db")).unwrap();
    assert!(
        !String::from_utf8_lossy(&db)
            .to_lowercase()
            .contains("vanishing")
    );
    assert_eq!(s.raw("issues").unwrap().len(), 1);
}

fn with_project() -> Batch {
    let mut d = batch();
    d.projects.push(ProjectIn {
        theirs: "p".into(),
        name: "Shared".into(),
        teams: vec!["t".into()],
        ..Default::default()
    });
    d.issues[0].project = Some("p".into());
    d
}

#[test]
fn a_claim_stops_an_import_from_finishing_work() {
    let b = loaded();
    let a = b.agent("agent-a", "one");
    b.store.claim(&a.ctx(), ID, false, &[]).unwrap();
    let mut d = batch();
    d.statuses.push(StatusIn {
        theirs: "finished".into(),
        team: "t".into(),
        kind: "done".into(),
        name: "Finished".into(),
        position: 5,
    });
    d.issues[0].status = "finished".into();
    let r = b.store.import(&owner_ctx(), d).unwrap();
    let v = b.store.view_issue(ID).unwrap();
    assert!(
        v.finished_at.is_none() && v.claim.is_some() && r.warnings.iter().any(|w| w.contains(ID)),
        "{r:?}"
    );
}

#[test]
fn each_local_change_has_its_own_warning() {
    use common::edits::change_it;
    let b = Bench::empty();
    let mut d = with_project();
    b.store.import(&owner_ctx(), d.clone()).unwrap();
    let x = b.store.basics(CopyKind::Test).unwrap();
    let status = x.teams[0]
        .statuses
        .iter()
        .find(|s| s.name == "Done")
        .unwrap()
        .id;
    for (what, name) in [
        (What::Team("TST".into()), "Test"),
        (What::Status(status), "Done"),
        (What::Label(x.labels[0].id), "Small"),
        (What::Project(x.projects[0].id), "Shared"),
    ] {
        change_it(&b, what, Field::Name, json!(name), json!("Here")).unwrap();
    }
    trash(
        &b,
        TrashKind::Comment,
        b.store.view_issue(ID).unwrap().comments[0].id,
    );
    trash(&b, TrashKind::Link, b.store.links(ID).unwrap()[0].id);
    d.teams[0].highest = 20;
    d.statuses[0].position = 2;
    d.labels[0].name = "Another".into();
    d.projects[0].goal = "Elsewhere".into();
    d.comments[0].body = "More".into();
    d.links[0].title = "Next".into();
    let r = b.store.import(&owner_ctx(), d).unwrap();
    assert_eq!((r.changed, r.warnings.len()), (0, 6), "{r:?}");
    for kind in ["team", "status", "label", "project", "comment", "link"] {
        assert!(r.warnings.iter().any(|w| w.contains(kind)), "{r:?}");
    }
}

#[test]
fn an_emptied_comment_is_skipped_beside_a_new_one() {
    let b = loaded();
    let id = b.store.view_issue(ID).unwrap().comments[0].id;
    trash(&b, TrashKind::Comment, id);
    empty(&b, &[(TrashKind::Comment, &id)]);
    let mut d = batch();
    d.comments[0].body = "changed".into();
    d.comments.push(CommentIn {
        theirs: "new".into(),
        body: "kept".into(),
        ..d.comments[0].clone()
    });
    let r = b.store.import(&owner_ctx(), d).unwrap();
    assert_eq!((r.changed, r.warnings.len()), (1, 1));
    assert_eq!(b.store.view_issue(ID).unwrap().comments[0].body, "kept");
}

#[test]
fn raw_children_go_with_their_parent() {
    let b = Bench::empty();
    let s = &b.store;
    s.import(&owner_ctx(), with_project()).unwrap();
    let project = s.view_issue(ID).unwrap().project.unwrap();
    for (kind, parent, id) in [
        ("documents", "issue", "i"),
        ("project updates", "project", "p"),
        ("project links", "project", "p"),
        ("milestones", "project", "p"),
        ("states", "team", "t"),
        ("templates", "team", "t"),
        ("cycles", "team", "t"),
        ("team members", "team", "t"),
        ("custom emoji", "organization", "o"),
    ] {
        s.keep_raw(
            &owner_ctx(),
            &page(kind, vec![("x", json!({"id":"x",parent:{"id":id}}))]),
        )
        .unwrap();
    }
    for (kind, id) in [
        (TrashKind::Issue, ID.into()),
        (TrashKind::Project, project.to_string()),
        (TrashKind::Team, "TST".into()),
    ] {
        trash(&b, kind, &id);
        empty(&b, &[(kind, &id)]);
    }
    let left: Vec<_> = [
        "documents",
        "project updates",
        "project links",
        "milestones",
        "states",
        "templates",
        "cycles",
        "team members",
        "custom emoji",
    ]
    .into_iter()
    .filter(|k| !s.raw(k).unwrap().is_empty())
    .collect();
    assert_eq!(left, ["custom emoji"]);
}

#[test]
fn a_shared_project_outlives_the_first_team() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = with_project();
    d.teams.push(TeamIn {
        theirs: "o".into(),
        prefix: "TST2".into(),
        name: "Other".into(),
        highest: 0,
    });
    d.projects[0].teams.push("o".into());
    s.import(&owner_ctx(), d.clone()).unwrap();
    let p = s.view_issue(ID).unwrap().project;
    let mut n = new_issue("Second");
    n.team = Some("TST2".into());
    n.project = p;
    let other = s.create_issue(&owner_ctx(), n, true).unwrap();
    trash(&b, TrashKind::Team, "TST");
    assert_eq!(s.basics(CopyKind::Test).unwrap().projects.len(), 1);
    let item = &s.trashed().unwrap().items[0];
    assert!(json!(item).to_string().contains("TST2"), "{item:?}");
    d.projects[0].goal = "A later goal".into();
    let copied = s.import(&owner_ctx(), d).unwrap();
    assert_eq!(s.projects(&owner_ctx()).unwrap()[0].team, "TST2");
    empty(&b, &[(TrashKind::Team, &"TST")]);
    assert_eq!(s.view_issue(&other).unwrap().project, p);
    assert!(copied.warnings.iter().any(|w| w.contains("project")));
    assert_eq!(s.projects(&owner_ctx()).unwrap()[0].team, "TST2");
}

#[test]
fn a_team_can_be_found_before_its_number_is_known() {
    let b = loaded();
    assert_eq!(b.store.ours("team", "t", 0).unwrap(), Some(1));
}

#[test]
fn the_old_prefix_still_finds_its_issues() {
    let b = loaded();
    let mut d = batch();
    d.teams[0].prefix = "TST2".into();
    b.store.import(&owner_ctx(), d).unwrap();
    assert_eq!(b.store.view_issue(ID).unwrap().id, "TST2-7");
}

#[test]
fn the_copy_leaves_bad_links_out_and_says_which() {
    let b = Bench::empty();
    let mut d = batch();
    for (id, url) in [
        ("dup", d.links[0].url.clone()),
        ("scheme", "HTTPS://example.org".into()),
        ("login", "https://a@example.org".into()),
    ] {
        d.links.push(LinkIn {
            theirs: id.into(),
            url,
            ..d.links[0].clone()
        });
    }
    d.links.push(LinkIn {
        theirs: "long".into(),
        url: "https://example.org/long".into(),
        subtitle: Some("x".repeat(1001)),
        ..d.links[0].clone()
    });
    let r = b.store.import(&owner_ctx(), d).unwrap();
    assert_eq!(b.store.links(ID).unwrap().len(), 1);
    for name in ["dup", "scheme", "login", "long"] {
        assert!(r.warnings.iter().any(|w| w.contains(name)), "{r:?}");
    }
}

#[test]
fn no_sign_in_in_a_web_link() {
    assert!(
        loaded()
            .store
            .add_link(&owner_ctx(), ID, "https://a@example.org", "More")
            .is_err()
    );
}

#[test]
fn past_lines_are_shortened_at_the_comment_limit() {
    let b = Bench::empty();
    let mut d = batch();
    let long = "é".repeat(nonlinear_wire::MAX_TEXT + 1);
    d.history[0].what = long.clone();
    d.history[0].before = Some(long.clone());
    d.history[0].after = Some(long);
    let r = b.store.import(&owner_ctx(), d).unwrap();
    let sizes = b
        .store
        .read(|c| {
            Ok(c.query_row(
                "SELECT length(what),length(before),length(after) FROM imported_history",
                [],
                |row| Ok([row.get::<_, i64>(0)?, row.get(1)?, row.get(2)?]),
            )?)
        })
        .unwrap();
    assert_eq!(sizes, [nonlinear_wire::MAX_TEXT as i64; 3]);
    assert!(r.warnings.iter().any(|w| w.contains("shortened")));
}

#[test]
fn a_history_heading_cannot_break_a_line() {
    let mut d = batch();
    d.history[0].what = "two\nlines".into();
    assert!(Bench::empty().store.import(&owner_ctx(), d).is_err());
}

#[test]
fn imported_colors_are_hex_colors() {
    for project in [false, true] {
        let mut d = with_project();
        let color = if project {
            &mut d.projects[0].color
        } else {
            &mut d.labels[0].color
        };
        *color = Some("not a color".into());
        assert!(Bench::empty().store.import(&owner_ctx(), d).is_err());
    }
}

#[test]
fn an_import_has_limits_on_both_counts() {
    for issues in [false, true] {
        let mut d = batch();
        if issues {
            for n in 8..=57 {
                d.issues.push(IssueIn {
                    theirs: n.to_string(),
                    number: n,
                    aliases: vec![],
                    ..d.issues[0].clone()
                });
            }
        } else {
            for n in 0..493 {
                d.comments.push(CommentIn {
                    theirs: n.to_string(),
                    ..d.comments[0].clone()
                });
            }
        }
        let b = Bench::empty();
        assert!(b.store.import(&owner_ctx(), d).is_err());
        assert_eq!(b.store.changes_since(0).unwrap().at, 0);
    }
}

#[test]
fn the_first_copy_gives_the_log_room() {
    let b = loaded();
    assert!(
        std::fs::metadata(b.dir.path().join("nonlinear.db-wal"))
            .unwrap()
            .len()
            >= 4_120_032
    );
}

#[test]
fn a_later_parent_pass_does_not_rewrite_the_child() {
    let b = loaded();
    let mut d = batch();
    d.issues.push(IssueIn {
        theirs: "other".into(),
        number: 8,
        aliases: vec![],
        ..d.issues[0].clone()
    });
    b.store.import(&owner_ctx(), d).unwrap();
    let d = Batch {
        source: "test".into(),
        parents: vec![ParentIn {
            child: "i".into(),
            parent: Some("other".into()),
        }],
        ..Default::default()
    };
    b.store.import(&owner_ctx(), d.clone()).unwrap();
    let event = newest_event(&b);
    b.store.import(&owner_ctx(), batch()).unwrap();
    b.store.import(&owner_ctx(), d).unwrap();
    assert_eq!(event, newest_event(&b));
}

#[test]
fn a_circle_of_blocks_is_refused() {
    let mut d = batch();
    d.issues.push(IssueIn {
        theirs: "other".into(),
        number: 8,
        aliases: vec![],
        ..d.issues[0].clone()
    });
    for (from, to) in [("i", "other"), ("other", "i")] {
        d.relations.push(RelationIn {
            theirs: from.into(),
            from: from.into(),
            to: to.into(),
            kind: "blocks".into(),
        });
    }
    assert!(Bench::empty().store.import(&owner_ctx(), d).is_err());
}

#[test]
fn a_name_cannot_hide_a_change_of_direction() {
    let mut d = batch();
    d.people[0].name = "a\u{202e}b".into();
    let b = Bench::empty();
    b.store.import(&owner_ctx(), d).unwrap();
    assert_eq!(
        b.store.view_issue(ID).unwrap().created_by,
        "\"a�b\" (from outside)"
    );
}

#[test]
fn a_local_issue_marks_each_name_from_outside() {
    let b = Bench::empty();
    let s = &b.store;
    s.import(&owner_ctx(), with_project()).unwrap();
    let mut n = new_issue("Local");
    n.labels = vec!["Small".into()];
    n.project = s.view_issue(ID).unwrap().project;
    let id = s.create_issue(&owner_ctx(), n, true).unwrap();
    let v = s.view_issue(&id).unwrap();
    let show = nonlinear_wire::Show::new(None);
    let mark = nonlinear_wire::OUTSIDE;
    let brief = s.brief(&owner_ctx(), &id, None).unwrap();
    assert_eq!(
        ["Shared", "Small"].map(|name| brief.contains(&format!("{mark}\n> {name}"))),
        [true, true]
    );
    let text = show.view(&v);
    for name in ["Small", "Done"] {
        assert!(text.contains(&format!("{mark}\n> {name}")), "{text}");
    }
    let projects = show.projects(&s.projects(&owner_ctx()).unwrap());
    assert!(
        projects.contains(&format!("{mark}\n> Shared")),
        "{projects}"
    );
    assert_eq!(json!(v)["status_outside"], true);
    assert_eq!(json!(v)["labels_outside"], json!([true]));
    assert_eq!(json!(s.projects(&owner_ctx()).unwrap())[0]["outside"], true);
}

#[test]
fn a_person_is_quoted_only_once() {
    let b = loaded();
    let text = nonlinear_wire::Show::new(None).view(&b.store.view_issue(ID).unwrap());
    assert!(
        text.contains("Filed by \"agent-a\" (from outside)"),
        "{text}"
    );
}

#[test]
fn trash_and_history_mark_imported_names() {
    let b = Bench::empty();
    let s = &b.store;
    s.import(&owner_ctx(), with_project()).unwrap();
    let x = s.basics(CopyKind::Test).unwrap();
    trash(&b, TrashKind::Label, x.labels[0].id);
    let event = newest_event(&b);
    trash(&b, TrashKind::Project, x.projects[0].id);
    assert!(s.trashed().unwrap().items.iter().all(|i| i.outside));
    assert!(
        s.history(None, None, 10)
            .unwrap()
            .iter()
            .filter(|l| l.what.ends_with(".trash"))
            .all(|l| l.outside)
    );
    let answer = s.undo(&owner_ctx(), event, None).unwrap();
    assert!(!format!("{answer:?}").contains("Small") || format!("{answer:?}").contains("outside"));
    let mut n = new_issue("Local");
    n.project = Some(x.projects[0].id);
    let error = s
        .create_issue(&owner_ctx(), n, true)
        .unwrap_err()
        .to_string();
    assert!(
        !error.contains("Shared") || error.contains("outside"),
        "{error}"
    );
}

#[test]
fn only_the_author_marks_these_words() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = batch();
    d.issues[0].by = By::Owner;
    let (sha, _) = s.save_blob(&owner_ctx(), &b"contents"[..]).unwrap();
    d.files.push(FileIn {
        theirs: "f".into(),
        issue: "i".into(),
        name: "test.txt".into(),
        sha,
        by: By::Person("user:1".into()),
        at: 1,
        outside: false,
    });
    s.import(&owner_ctx(), d).unwrap();
    let v = s.view_issue(ID).unwrap();
    let link = &s.links(ID).unwrap()[0];
    let history = s.history(Some(ID), None, 10).unwrap();
    assert_eq!(
        [
            v.outside,
            v.attachments[0].outside,
            link.outside,
            history[0].outside
        ],
        [false, true, true, true]
    );
    trash(&b, TrashKind::Comment, v.comments[0].id);
    trash(&b, TrashKind::Link, link.id);
    assert!(s.trashed().unwrap().items.iter().all(|i| i.outside));
}

#[test]
fn a_crew_name_never_decides_who_wrote_a_handoff() {
    let b = Bench::new();
    let a = b.agent("agent-b", "one");
    let id = b.issue("Here");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.unclaim(&a.ctx(), &id, Some("My note")).unwrap();
    // A name saved before the suffix was reserved.
    b.store
        .write(&owner_ctx(), "seed", &0, |tx| {
            tx.conn.execute(
                "UPDATE crew SET name='agent-b (from outside)' WHERE id=?1",
                [a.id],
            )?;
            tx.event("crew.rename", None, json!(null), json!({"crew":a.id}))
        })
        .unwrap();
    let text = b.store.brief(&owner_ctx(), &id, None).unwrap();
    assert!(
        text.contains("Written by \"agent-b (from outside)\", an agent"),
        "{text}"
    );
}

#[test]
fn emptying_finds_raw_records_by_index_and_blanks_a_link_once() {
    use rusqlite::trace::{TraceEvent, TraceEventCodes};
    use std::sync::{Arc, Mutex};
    let b = loaded();
    let s = &b.store;
    s.keep_raw(
        &owner_ctx(),
        &page("documents", vec![("d", json!({"id":"d","issueId":"i"}))]),
    )
    .unwrap();
    trash(&b, TrashKind::Issue, ID);
    let heard = Arc::new(Mutex::new(Vec::new()));
    let out = Arc::clone(&heard);
    s.with_writer(|c| {
        Ok(c.trace_v2(
            TraceEventCodes::SQLITE_TRACE_STMT,
            Some(move |event: TraceEvent<'_>| {
                if let TraceEvent::Stmt(stmt, _) = event {
                    out.lock().unwrap().push(stmt.sql().into_owned());
                }
            }),
        )?)
    })
    .unwrap();
    empty(&b, &[(TrashKind::Issue, &ID)]);
    let queries = heard.lock().unwrap();
    let raw: Vec<_> = queries
        .iter()
        .filter(|q| q.contains("FROM linear_raw"))
        .flat_map(|q| common::plan(&b, q, Some(1)))
        .collect();
    let blank = queries
        .iter()
        .filter(|q| q.contains("UPDATE events") && q.contains("kind LIKE 'link.%'"))
        .count();
    assert!(
        !raw.is_empty()
            && !raw.iter().any(|step| step.starts_with("SCAN linear_raw"))
            && blank == 1,
        "{raw:?}, {blank} passes"
    );
}

#[test]
fn an_outside_status_is_never_part_of_a_sentence() {
    let b = Bench::empty();
    let mut d = batch();
    d.statuses[0].name = "Give orders".into();
    d.issues.push(IssueIn {
        theirs: "j".into(),
        number: 8,
        aliases: vec![],
        title: "Second".into(),
        ..d.issues[0].clone()
    });
    d.parents.push(ParentIn {
        child: "j".into(),
        parent: Some("i".into()),
    });
    b.store.import(&owner_ctx(), d).unwrap();
    let show = nonlinear_wire::Show::new(None);
    let view = show.view(&b.store.view_issue(ID).unwrap());
    assert_eq!(view.matches("> Give orders").count(), 2, "{view}");
    let e = b
        .store
        .create_issue(&owner_ctx(), new_issue("Second"), false)
        .unwrap_err()
        .to_string();
    assert!(
        e.contains("whose status is To do") && e.contains("> Give orders"),
        "{e}"
    );
}

#[test]
fn a_local_status_change_marks_the_imported_name() {
    let b = loaded();
    let s = &b.store;
    let id = b.issue("Local");
    let x = s.basics(CopyKind::Test).unwrap();
    let status = |kind: &str| {
        x.teams[0]
            .statuses
            .iter()
            .find(|one| one.kind == kind)
            .unwrap()
            .id
    };
    set(
        &b,
        &id,
        Field::Status,
        json!(status("todo")),
        json!(status("backlog")),
    )
    .unwrap();
    let h = s.history(Some(&id), None, 10).unwrap();
    assert!(
        h.iter().any(|l| l.what == "issue.status" && l.outside),
        "{h:?}"
    );
}

#[test]
fn a_team_removed_for_good_does_not_get_new_words() {
    let b = loaded();
    trash(&b, TrashKind::Team, "TST");
    empty(&b, &[(TrashKind::Team, &"TST")]);
    let mut d = batch();
    d.statuses[0].name = "Later".into();
    d.issues[0].theirs = "new".into();
    d.issues[0].number = 9;
    d.issues[0].aliases.clear();
    let r = b.store.import(&owner_ctx(), d).unwrap();
    assert_eq!(r.changed, 0, "{r:?}");
}

#[test]
fn refusals_do_not_put_outside_names_in_sentences() {
    let b = loaded();
    let s = &b.store;
    let status = s
        .add_status(&owner_ctx(), "TST", "Done", "todo")
        .unwrap_err()
        .to_string();
    let label = s
        .add_label_to_team(
            &owner_ctx(),
            NewLabel {
                team: Some("TST".into()),
                group: None,
                name: "Small".into(),
                color: None,
            },
        )
        .unwrap_err()
        .to_string();
    let id = s.basics(CopyKind::Test).unwrap().labels[0].id;
    trash(&b, TrashKind::Label, id);
    let gone = set(
        &b,
        ID,
        Field::Labels,
        json!(null),
        json!({"add":[id],"remove":[]}),
    )
    .unwrap_err()
    .to_string();
    assert!(
        !status.contains("Done") && !label.contains("Small") && !gone.contains("Small"),
        "{status} {label} {gone}"
    );
}

#[test]
fn an_emptied_label_cannot_stop_an_unrelated_update() {
    let b = loaded();
    let s = &b.store;
    let id = s.basics(CopyKind::Test).unwrap().labels[0].id;
    trash(&b, TrashKind::Label, id);
    empty(&b, &[(TrashKind::Label, &id)]);
    let mut d = batch();
    d.issues[0].title = "A later title".into();
    d.comments[0].body = "A later comment".into();
    let r = s.import(&owner_ctx(), d).unwrap();
    assert!(r.warnings.iter().any(|w| w.contains("label")));
    let v = s.view_issue(ID).unwrap();
    assert!(v.labels.is_empty());
    assert_eq!(v.comments[0].body, "A later comment");
}

#[test]
fn the_first_team_can_come_back() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = with_project();
    d.teams.push(TeamIn {
        theirs: "o".into(),
        prefix: "TST2".into(),
        name: "Other".into(),
        highest: 0,
    });
    d.projects[0].teams.push("o".into());
    s.import(&owner_ctx(), d).unwrap();
    let before = s.basics(CopyKind::Test).unwrap().projects;
    let preview = s.before_trash(TrashKind::Team, "TST").unwrap();
    assert_eq!(
        preview.holds.project_leads,
        [(before[0].id, "TST2".to_owned())]
    );
    trash(&b, TrashKind::Team, "TST");
    common::bin::put_back(&b, TrashKind::Team, "TST");
    assert_eq!(s.basics(CopyKind::Test).unwrap().projects, before);
}

#[test]
fn the_history_pages_through_ties_in_both_tables() {
    let b = loaded();
    let s = &b.store;
    let at = s.history(None, None, 1).unwrap()[0].at;
    let mut d = batch();
    d.history[0].at = at;
    d.history.push(PastIn {
        theirs: "h2".into(),
        ..d.history[0].clone()
    });
    s.import(&owner_ctx(), d).unwrap();
    for issue in [None, Some(ID)] {
        let all = s.history(issue, None, 10).unwrap();
        let mut before = None;
        for expected in &all {
            let page = s.history(issue, before, 1).unwrap();
            assert_eq!(page[0].event, expected.event);
            before = Some(expected.event);
        }
        assert!(s.history(issue, before, 1).unwrap().is_empty());
        assert_eq!(all.iter().filter(|l| l.imported).count(), 2);
    }
}

#[test]
fn an_emptied_project_cannot_stop_an_unrelated_update() {
    let b = Bench::empty();
    let s = &b.store;
    s.import(&owner_ctx(), with_project()).unwrap();
    let id = s.view_issue(ID).unwrap().project.unwrap();
    trash(&b, TrashKind::Project, id);
    empty(&b, &[(TrashKind::Project, &id)]);
    let mut d = with_project();
    d.issues[0].theirs = "new".into();
    d.issues[0].number = 8;
    d.issues[0].aliases.clear();
    d.issues[0].title = "A later title".into();
    d.comments[0].theirs = "reply".into();
    d.comments[0].issue = "new".into();
    d.comments[0].body = "A later comment".into();
    let r = s.import(&owner_ctx(), d).unwrap();
    assert!(r.warnings.iter().any(|w| w.contains("project")));
    let v = s.view_issue("TST-8").unwrap();
    assert_eq!(v.project, None);
    assert_eq!(v.title, "A later title");
    assert_eq!(v.comments[0].body, "A later comment");
}

#[test]
fn a_new_issue_of_an_emptied_team_takes_its_comments_with_it() {
    let b = loaded();
    trash(&b, TrashKind::Team, "TST");
    empty(&b, &[(TrashKind::Team, &"TST")]);
    let mut d = batch();
    d.issues[0].theirs = "new".into();
    d.comments[0].theirs = "reply".into();
    d.comments[0].issue = "new".into();
    d.people[0].name = "agent-b".into();
    let r = b.store.import(&owner_ctx(), d).unwrap();
    assert_eq!(r.changed, 1, "{r:?}");
    assert!(r.warnings.iter().any(|w| w.contains("reply")));
}
