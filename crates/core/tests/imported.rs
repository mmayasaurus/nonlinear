//! A practice copy, in a real database of its own.
#![allow(clippy::unwrap_used)]
mod common;

use common::bin::{empty, trash};
use common::{new_issue, newest_event};
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::*;
use serde_json::json;

#[test]
fn the_copy_keeps_its_own_tables() {
    let b = Bench::empty();
    for name in [
        "linear_raw",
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
            outside: true,
        }],
        history: vec![PastIn {
            theirs: "h".into(),
            issue: "i".into(),
            by,
            what: "title".into(),
            before: Some("Vanishingpast".into()),
            after: None,
            at: -200,
            outside: true,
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
        outside: true,
    });
    s.import(&owner_ctx(), data).unwrap();
    let v = s.view_issue(ID).unwrap();
    let who = &v.created_by;
    assert!(who.contains("agent-a") && who.contains("outside"), "{who}");
    assert_eq!(&v.comments[0].author, who);
    assert!(v.outside && v.comments[0].outside);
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
    let b = Bench::empty();
    let s = &b.store;
    let mut base = batch();
    let issue = base.issues.pop().unwrap();
    let comment = base.comments.pop().unwrap();
    base.history.clear();
    base.links.clear();
    s.import(&owner_ctx(), base).unwrap();
    // The same mix in smaller changes, with a separate database so the
    // measured copy below still has exactly 5,000 issues.
    let mut comments = 0;
    for start in (0..5000).step_by(200) {
        let mut data = Batch {
            source: "test".into(),
            ..Default::default()
        };
        for n in start + 1..=start + 200 {
            let id = format!("i{n}");
            data.issues.push(IssueIn {
                theirs: id.clone(),
                number: n,
                title: format!("Issue {n}"),
                description: "Details ".repeat(32),
                aliases: vec![],
                ..issue.clone()
            });
            let count = if start == 0 {
                10
            } else if start <= 1200 {
                3
            } else {
                4
            };
            for _ in 0..count {
                comments += 1;
                data.comments.push(CommentIn {
                    theirs: format!("c{comments}"),
                    issue: id.clone(),
                    body: "Comment ".repeat(12),
                    ..comment.clone()
                });
            }
        }
        let raw_issues=data.issues.iter().map(|i|(i.theirs.as_str(),json!({"id":i.theirs,"title":i.title,"number":i.number,"description":i.description,"state":{"id":"s"},"team":{"id":"t"}}))).collect();
        let raw_comments = data
            .comments
            .iter()
            .map(|c| {
                (
                    c.theirs.as_str(),
                    json!({"id":c.theirs,"issueId":c.issue,"body":c.body,"user":{"id":"1"}}),
                )
            })
            .collect();
        s.keep_raw(&owner_ctx(), &page("issues", raw_issues))
            .unwrap();
        s.keep_raw(&owner_ctx(), &page("comments", raw_comments))
            .unwrap();
        if start == 0 {
            for n in [1, 2, 5, 20, 50, 200] {
                let smaller = if n < 200 { Some(loaded()) } else { None };
                let s = smaller.as_ref().map_or(s, |b| &b.store);
                let mut part = data.clone();
                part.issues.truncate(n);
                part.comments.truncate(n * 10);
                if n < 200 {
                    for i in &mut part.issues {
                        i.number += 100;
                    }
                }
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
                let before = Instant::now();
                s.import(&owner_ctx(), part).unwrap();
                eprintln!(
                    "{n} issues, {} comments: writer held {:?}, whole call {:?}",
                    n * 10,
                    began.get().unwrap().elapsed(),
                    before.elapsed()
                );
                s.with_writer(|c| {
                    Ok(c.trace_v2(TraceEventCodes::empty(), None::<fn(TraceEvent<'_>)>)?)
                })
                .unwrap();
            }
        } else {
            s.import(&owner_ctx(), data).unwrap();
        }
    }
    assert_eq!(comments, 20000);
    assert_eq!(s.raw("comments").unwrap().len(), 20000);
    assert_eq!(s.raw("issues").unwrap().len(), 5000);
    s.fold_in_the_log().unwrap();
    eprintln!(
        "Database: {} bytes",
        std::fs::metadata(b.dir.path().join("nonlinear.db"))
            .unwrap()
            .len()
    );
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
    data.issues[0].parent = Some("unknown".into());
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
    data.issues[0].parent = Some("second".into());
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
    data.issues[1].parent = Some("i".into());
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
        parent: Some("i".into()),
        ..data.issues[0].clone()
    });
    b.store.import(&owner_ctx(), data).unwrap();
    let brief = b.store.brief(&owner_ctx(), ID, None).unwrap();
    assert!(brief.contains("Child TST-8"), "{brief}");
    assert!(!brief.contains("whose status is Done"), "{brief}");
    assert!(brief.matches("> Done").count() >= 2, "{brief}");
}
