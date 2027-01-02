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
        "import_raw",
        "import_refs",
        "import_removed",
        "import_marks",
        "people",
        "imported_history",
        "import_issues",
        "imported_ids",
        "import_waiting",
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
        source: LINEAR.into(),
        teams: vec![TeamIn {
            theirs: "t".into(),
            prefix: "TST".into(),
            name: "Test".into(),
            highest: 0,
            estimates: None,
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
    let history = s.history(Some(ID), None, 10).unwrap();
    let past = history.iter().find(|line| line.imported).unwrap();
    assert!(past.outside);
    assert!(past.by_person);
    assert!(
        history
            .iter()
            .filter(|line| !line.imported)
            .all(|line| !line.by_person)
    );
    assert!(v.attachments[0].outside);
    assert_eq!(&v.attachments[0].versions[0].author, who);
    assert_eq!(v.attachments[0].versions[0].at, -1);
    assert_eq!(&past.by, who);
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
fn imported_work_doesnt_fill_the_inbox() {
    let b = Bench::empty();
    let mut data = batch();
    data.statuses[0].kind = "done".into();
    data.issues[0].status_since = Some(42);
    for number in 8..=20 {
        data.issues.push(IssueIn {
            theirs: number.to_string(),
            number,
            team: "t".into(),
            title: "Done elsewhere".into(),
            status: "s".into(),
            ..Default::default()
        });
    }
    b.store.import(&owner_ctx(), data).unwrap();
    assert_eq!(b.store.view_issue("TST-20").unwrap().status_kind, "done");
    assert_eq!(common::edits::row(&b, ID).status_since, 42);
    assert!(
        b.store
            .inbox(InboxFilter::Everything, None, 20)
            .unwrap()
            .lines
            .is_empty()
    );
    assert!(b.store.worth_a_notice(0, 20).unwrap().is_empty());
    // The status alone can come again as another kind. Its work goes along.
    for (kind, is_done) in [("todo", false), ("done", true)] {
        let mut data = batch();
        data.issues.clear();
        data.statuses[0].kind = kind.into();
        b.store.import(&owner_ctx(), data).unwrap();
        let issue = b.store.view_issue("TST-20").unwrap();
        assert_eq!(issue.finished_at.is_some(), is_done, "{kind}");
        assert_eq!(common::edits::row(&b, ID).status_since, 42);
    }
}

#[test]
fn a_later_batch_supplies_the_issue_named_in_an_earlier_one() {
    let b = Bench::empty();
    let mut first = batch();
    first.issues[0].description = "TST-8".into();
    first.comments[0].body = "tst-4".into();
    b.store.import(&owner_ctx(), first.clone()).unwrap();
    let later = Batch {
        source: LINEAR.into(),
        issues: vec![
            IssueIn {
                theirs: "later".into(),
                number: 8,
                aliases: vec!["TST-4".into()],
                ..batch().issues[0].clone()
            },
            IssueIn {
                theirs: "newer".into(),
                number: 9,
                aliases: vec![],
                description: "TST-8".into(),
                updated_at: 2_000_000_000_001,
                ..batch().issues[0].clone()
            },
        ],
        ..Default::default()
    };
    b.store.import(&owner_ctx(), later).unwrap();
    assert_eq!(b.store.import(&owner_ctx(), first).unwrap().changed, 0);
    let view = b.store.view_issue("TST-8").unwrap();
    assert_eq!(view.named_in.len(), 2);
    assert_eq!(view.named_in[0].id, "TST-9");
    assert_eq!(view.named_in[1].times, 2);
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
    data.issues[0].updated_at += 100;
    data.comments[0].body = "Reworded".into();
    data.links[0].title = "Changed".into();
    b.store.import(&owner_ctx(), data).unwrap();
    let v = b.store.view_issue(ID).unwrap();
    assert_eq!(v.title, "Replacement");
    assert_eq!(common::edits::row(&b, ID).status_since, old.created_at);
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
fn a_bad_record_is_named_and_the_rest_of_the_batch_is_saved() {
    for title in ["two\nlines", "hide\u{202e}", ""] {
        let b = Bench::empty();
        let mut data = batch();
        let mut bad = data.issues[0].clone();
        bad.theirs = "bad-record".into();
        bad.title = title.into();
        bad.number = 8;
        bad.aliases.clear();
        data.issues.push(bad);
        let r = b.store.import(&owner_ctx(), data).unwrap();
        assert!(r.warnings.iter().any(|w| w.contains("bad-record")), "{r:?}");
        assert_eq!(b.store.view_issue(ID).unwrap().title, "Vanishingtitle");
        assert!(b.store.view_issue("TST-8").is_err());
        assert_eq!(newest_event(&b), 1);
    }
}
#[test]
fn history_from_before_stands_at_its_own_time_and_has_no_undo() {
    let b = loaded();
    let s = &b.store;
    s.comment(&owner_ctx(), ID, "Here").unwrap();
    let lines = s.history(Some(ID), None, 10).unwrap();
    assert_eq!(lines.len(), 3);
    assert_eq!(lines[1].what, "import.batch");
    let past = &lines[2];
    assert!(
        past.imported && past.outside && past.event < 0 && past.step.is_none() && !past.can_undo
    );
    assert_eq!(past.at, -200);
    assert_eq!(past.before.as_deref(), Some("Vanishingpast"));
    assert_eq!(
        s.history(Some(ID), Some(lines[0].event), 2).unwrap(),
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
        estimates: None,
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
    let line = |issues: Option<&str>| json!({"project": project, "type": null, "issues": issues, "pulls": null});
    let change = |from, to| {
        common::edits::change_it(
            &b,
            What::Team("TST2".into()),
            Field::WhoChecks,
            line(from),
            line(to),
        )
    };
    change(None, Some("owner")).unwrap();
    let view = b.store.view_issue(&id).unwrap();
    assert!(view.owner_accepts);
    let history = b.store.history(None, None, 10).unwrap();
    let rule = history
        .iter()
        .find(|line| line.what == "team.who_checks")
        .unwrap();
    assert_eq!(
        (view.who_checks.set_for, rule.outside),
        (format!("the project number {project}"), true)
    );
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
    // The old issue stays in the project. The owner can still take the line away.
    change(Some("owner"), None).unwrap();
    assert!(!b.store.view_issue(&id).unwrap().owner_accepts);
}
#[test]
fn links_can_be_added_and_trashed() {
    let b = loaded();
    let s = &b.store;
    let url = "https://example.org";
    let link = s.add_link(&owner_ctx(), ID, url, "Read").unwrap();
    assert!(
        s.add_link(&owner_ctx(), ID, url, "Again")
            .unwrap_err()
            .to_string()
            .contains("already on")
    );
    assert!(
        s.add_link(&owner_ctx(), ID, "javascript:bad", "Bad")
            .is_err()
    );
    assert_eq!(s.links(ID).unwrap().len(), 2);
    trash(&b, TrashKind::Link, link);
    assert_eq!(s.links(ID).unwrap().len(), 1);
    assert_eq!(s.trashed().unwrap().items[0].title, "Read");
    let nonlinear_core::CoreError::LinkInTrash { id, event, title } =
        s.add_link(&owner_ctx(), ID, url, "Again").unwrap_err()
    else {
        panic!("expected the link in Trash")
    };
    assert_eq!(
        (id, event, title.as_str()),
        (link, newest_event(&b), "Read")
    );
    let shown = [nonlinear_wire::ShownInTrash {
        kind: TrashKind::Link,
        id: id.to_string(),
        event,
        shared_projects: vec![],
    }];
    let back = s.restore_shown(&owner_ctx(), &shown).unwrap();
    s.undo(&owner_ctx(), back.events[0], None).unwrap();
    assert!(s.restore_shown(&owner_ctx(), &shown).is_err());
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
        source: LINEAR.into(),
        kind: kind.into(),
        of: None,
        records: records.into_iter().map(|(id, v)| (id.into(), v)).collect(),
        cursor: Some("next".into()),
        done: false,
    }
}
#[test]
fn two_sources_can_use_the_same_history_id_on_one_issue() {
    let b = loaded();
    let s = &b.store;
    // Both imports point to this local issue.
    s.write(&owner_ctx(), "seed", &0, |tx| {
        tx.conn.execute(
            "INSERT INTO imported_ids SELECT 'other',kind,theirs,team_id,ours,hash,event
             FROM imported_ids WHERE kind='issue'",
            [],
        )?;
        tx.event("import.batch", None, json!(null), json!({"count":1}))
    })
    .unwrap();
    let mut other = Batch {
        source: "other".into(),
        history: batch().history,
        ..Default::default()
    };
    other.history[0].by = By::System;
    other.history[0].before = Some("Earlier".into());
    assert_eq!(s.import(&owner_ctx(), other).unwrap().changed, 1);
    for (source, expected) in [(LINEAR, "Vanishingpast"), ("other", "Earlier")] {
        let before = s
            .read(|c| {
                Ok(c.query_row(
                    "SELECT before FROM imported_history WHERE source=?1 AND theirs='h'",
                    [source],
                    |r| r.get::<_, String>(0),
                )?)
            })
            .unwrap();
        assert_eq!(before, expected);
    }
}

#[test]
fn raw_lookups_use_the_source_and_kind_index() {
    let b = Bench::empty();
    let heard = common::listen_to_reading(&b);
    b.store.raw(LINEAR, "issues").unwrap();
    b.store.raw_record(LINEAR, "issues", "i").unwrap();
    let queries = std::mem::take(&mut *heard.lock().unwrap());
    let plans: Vec<_> = queries
        .iter()
        .filter(|q| q.contains("FROM import_raw"))
        .flat_map(|q| common::plan(&b, q, Some(1)))
        .collect();
    assert_eq!(
        plans
            .iter()
            .filter(|p| p.starts_with("SEARCH import_raw") && p.contains("source=? AND kind=?"))
            .count(),
        2,
        "{plans:?}"
    );
    assert!(plans.iter().any(|p| p.contains("AND id=?")), "{plans:?}");
}

#[test]
fn the_same_record_and_cursor_can_come_from_two_sources() {
    let b = Bench::empty();
    let s = &b.store;
    let first = page("issues", vec![("i", json!({"id":"i","number":1}))]);
    let mut other = page("issues", vec![("i", json!({"id":"i","number":2}))]);
    other.source = "other".into();
    other.cursor = Some("later".into());
    s.keep_raw(&owner_ctx(), &first).unwrap();
    s.keep_raw(&owner_ctx(), &other).unwrap();
    assert_eq!(s.raw(LINEAR, "issues").unwrap(), first.records);
    assert_eq!(s.raw_marks(LINEAR).unwrap()[0].cursor, first.cursor);
    let again = page("issues", vec![("i", json!({"id":"i","number":3}))]);
    s.keep_raw(&owner_ctx(), &again).unwrap();
    assert_eq!(s.raw(LINEAR, "issues").unwrap(), again.records);
    assert_eq!(
        s.raw_record("other", "issues", "i").unwrap().unwrap()["number"],
        2
    );
    assert_eq!(s.raw_marks("other").unwrap()[0].cursor, other.cursor);
}

#[test]
fn emptying_one_source_leaves_the_other_sources_records_and_references() {
    let b = loaded();
    let s = &b.store;
    let issues = page("issues", vec![("i", json!({"id":"i"}))]);
    let comments = page(
        "comments",
        vec![("reply", json!({"id":"reply","issueId":"i"}))],
    );
    let history = page("history", vec![("h", json!({"id":"h"}))]);
    let mut pages = [issues, comments, history];
    for p in &mut pages {
        s.keep_raw(&owner_ctx(), p).unwrap();
        p.source = "other".into();
        s.keep_raw(&owner_ctx(), p).unwrap();
    }
    trash(&b, TrashKind::Issue, ID);
    empty(&b, &[(TrashKind::Issue, &ID)]);
    let still_linked = s.read(|c| Ok(c.query_row(
        "SELECT EXISTS(SELECT 1 FROM import_refs WHERE source=?1 AND kind='comments' AND id='reply' AND parent='i')",
        ["other"], |r| r.get::<_, bool>(0)
    )?)).unwrap();
    assert!(still_linked);
    for p in &mut pages {
        assert!(s.raw(LINEAR, &p.kind).unwrap().is_empty());
        assert_eq!(s.raw("other", &p.kind).unwrap(), p.records);
        assert_eq!(s.keep_raw(&owner_ctx(), p).unwrap(), 0);
        p.source = LINEAR.into();
        assert_eq!(s.keep_raw(&owner_ctx(), p).unwrap(), 1);
    }
}

#[test]
fn an_emptied_issue_does_not_stop_another_source_using_its_id() {
    let b = loaded();
    trash(&b, TrashKind::Issue, ID);
    empty(&b, &[(TrashKind::Issue, &ID)]);
    let mut other = batch();
    other.source = "other".into();
    other.teams[0].prefix = "TST2".into();
    other.issues[0].aliases.clear();
    b.store.import(&owner_ctx(), other).unwrap();
    assert!(b.store.view_issue("TST2-7").is_ok());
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
    assert_eq!(s.raw(LINEAR, "issues").unwrap()[0].1["title"], "Kept");
    assert!(s.raw(LINEAR, "comments").unwrap().is_empty());
    assert!(s.raw(LINEAR, "history").unwrap().is_empty());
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
    assert_eq!(s.raw_marks(LINEAR).unwrap()[0].cursor, p.cursor);
    assert_eq!(s.raw(LINEAR, "cycles").unwrap(), p.records);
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
            source: LINEAR.into(),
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
            assert_eq!(b.store.raw(LINEAR, "comments").unwrap().len(), 20000);
            assert_eq!(b.store.raw(LINEAR, "issues").unwrap().len(), 5000);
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
        source: LINEAR.into(),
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
fn two_labels_in_a_group_and_an_unknown_parent_leave_no_partial_edit() {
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
    let r = b.store.import(&owner_ctx(), data.clone()).unwrap();
    assert!(r.warnings.iter().any(|w| w.contains("one label")));
    assert!(b.store.view_issue(ID).is_err());
    data.issues[0].labels.pop();
    data.parents.push(ParentIn {
        child: data.issues[0].theirs.clone(),
        parent: Some("unknown".into()),
    });
    let r = b.store.import(&owner_ctx(), data).unwrap();
    assert!(r.warnings.iter().any(|w| w.contains("missing issue")));
    assert!(b.store.view_issue(ID).unwrap().parent.is_none());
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
    let r = b.store.import(&owner_ctx(), data).unwrap();
    assert!(
        r.warnings
            .iter()
            .any(|w| w.contains("circle") && w.contains(ID) && w.contains("TST-8"))
    );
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
    assert_eq!(numbers, [-2, -1, 1, 2]);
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
        s.raw(LINEAR, "issues").unwrap()[0].1["attachments"]["nodes"],
        json!([{"id":"other","title":"Keep"}])
    );
    assert!(s.raw(LINEAR, "links").unwrap().is_empty());
}

#[test]
fn an_imported_comment_is_never_a_handoff_on_a_local_claim() {
    let b = loaded();
    let a = b.agent("agent-a", "one");
    b.store.claim(&a.ctx(), ID, false, &[]).unwrap();
    let mut data = Batch {
        source: LINEAR.into(),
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
    let at = newest_event(&b);
    let r = b.store.import(&owner_ctx(), data).unwrap();
    assert_eq!(newest_event(&b), at);
    assert!(r.warnings.iter().any(|w| w.contains("later")));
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
    assert!(again.warnings.is_empty(), "{again:?}");
    let mut data = batch();
    data.issues[0].estimate = Some(3.0);
    data.comments[0].theirs = "new".into();
    data.links[0].theirs = "new".into();
    data.history[0].theirs = "new".into();
    let done = s.import(&owner_ctx(), data).unwrap();
    assert!(done.changed == 0 && done.warnings.len() == 4, "{done:?}");
    assert!(
        done.warnings
            .iter()
            .any(|w| w.contains("issue \"i\"") && w.contains("removed")),
        "{done:?}"
    );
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
    assert_eq!(s.raw(LINEAR, "issues").unwrap().len(), 1);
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
fn reversed_project_dates_keep_the_project_and_its_issues() {
    let b = Bench::empty();
    let mut data = with_project();
    data.projects[0].starts_on = Some("2027-02-10".into());
    data.projects[0].due_on = Some("2027-02-01".into());
    let report = b.store.import(&owner_ctx(), data).unwrap();
    let project = &b.store.basics(CopyKind::Test).unwrap().projects[0];
    assert_eq!(b.store.view_issue(ID).unwrap().project, Some(project.id));
    assert_eq!(project.starts_on, None);
    assert_eq!(project.due_on.as_deref(), Some("2027-02-01"));
    assert!(!report.warnings.is_empty());
}

#[test]
fn an_imported_pass_is_only_history_and_a_local_pass_still_counts() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = batch();
    d.issues[0].kind = Some("feature".into());
    d.statuses[0].kind = "needs_check".into();
    d.history[0].what = "check.pass".into();
    s.import(&owner_ctx(), d.clone()).unwrap();
    let v = s.view_issue(ID).unwrap();
    assert!(!v.owner_accepts && v.waiting_check_by.is_none());
    assert!(v.comments[0].author_is_person && v.comments[0].check_mark.is_none());
    // The same name in the history from outside says nothing about work here.
    let checker = b.agent("agent-a", "two");
    let claim = s.claim(&checker.ctx(), ID, false, &[]).unwrap();
    assert!(!claim.pass_waits);
    assert_eq!(
        s.check(&checker.ctx(), ID, true, "Seen.").unwrap(),
        Outcome::Done
    );
    d.issues[0].title = "Changed".into();
    let r = s.import(&owner_ctx(), d).unwrap();
    assert!(r.warnings.iter().any(|w| w.contains(ID)), "{r:?}");
    assert_eq!(s.view_issue(ID).unwrap().status_kind, "done");
}

#[test]
fn a_part_finished_by_an_import_isnt_unchecked_work_here() {
    let b = Bench::empty();
    let mut d = batch();
    d.issues.push(IssueIn {
        theirs: "part".into(),
        number: 8,
        aliases: vec![],
        ..d.issues[0].clone()
    });
    d.parents.push(ParentIn {
        child: "part".into(),
        parent: Some("i".into()),
    });
    let s = &b.store;
    s.import(&owner_ctx(), d.clone()).unwrap();
    let a = b.agent("agent-a", "one");
    // A local note counts as work, but nobody here finished this part.
    s.resolve(&a.ctx(), "TST-8", "Built.").unwrap();
    d.statuses.push(StatusIn {
        theirs: "finished".into(),
        team: "t".into(),
        kind: "done".into(),
        name: "Finished".into(),
        position: 2,
    });
    d.issues[1].status = "finished".into();
    s.import(&owner_ctx(), d).unwrap();
    assert_eq!(s.view_issue("TST-8").unwrap().status_kind, "done");
    s.set_status(&owner_ctx(), ID, "needs_check").unwrap();
    s.claim(&a.ctx(), ID, false, &[]).unwrap();
}

#[test]
fn an_import_that_finishes_and_reopens_work_never_decides_a_waiting_check() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = batch();
    d.issues[0].kind = Some("feature".into());
    for (kind, position) in [("needs_check", 2), ("done", 3)] {
        d.statuses.push(StatusIn {
            theirs: kind.into(),
            team: "t".into(),
            kind: kind.into(),
            name: kind.into(),
            position,
        });
    }
    s.import(&owner_ctx(), d.clone()).unwrap();
    let a = b.agent("agent-a", "one");
    let z = b.agent("agent-b", "two");
    common::seed(&b, "seed", "UPDATE sessions SET external_id = 'shared'");
    // The work left no local status change, so the source can still move the issue.
    s.resolve(&a.ctx(), ID, "Built.").unwrap();
    d.issues[0].status = "needs_check".into();
    s.import(&owner_ctx(), d.clone()).unwrap();
    assert!(s.claim(&z.ctx(), ID, false, &[]).unwrap().pass_waits);
    s.check(&z.ctx(), ID, true, "Seen.").unwrap();
    let pass = newest_event(&b);
    let line = || {
        let page = s.inbox(InboxFilter::Everything, None, 10).unwrap();
        assert_eq!(page.lines.len(), 1);
        page.lines[0].clone()
    };
    let first = line();
    d.history[0].what = "check.pass".into();
    for kind in ["done", "needs_check"] {
        d.issues[0].status = kind.into();
        s.import(&owner_ctx(), d.clone()).unwrap();
        let v = s.view_issue(ID).unwrap();
        assert_eq!(v.status_kind, kind);
        assert_eq!(v.own_proof_level, None);
        assert_eq!(v.owner_accepts, kind == "needs_check");
        let after = line();
        assert_eq!(after.id, first.id);
        assert_eq!(after.done_at.is_none(), v.owner_accepts);
        assert_eq!(
            s.worth_a_notice(0, 10).unwrap().len(),
            usize::from(v.owner_accepts)
        );
        assert_eq!(
            v.waiting_check_by.as_deref(),
            (kind == "needs_check").then_some("agent-b")
        );
    }
    let back = s.undo(&owner_ctx(), pass, None).unwrap();
    assert!(!s.view_issue(ID).unwrap().owner_accepts);
    s.undo(&owner_ctx(), back.events[0], None).unwrap();
    assert!(s.view_issue(ID).unwrap().owner_accepts);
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
    // The same when only the status that it stands in is a finished one there.
    let doing = |kind: &str| {
        let mut d = batch();
        d.statuses.push(StatusIn {
            theirs: "doing".into(),
            team: "t".into(),
            kind: kind.into(),
            name: "Doing there".into(),
            position: 5,
        });
        d
    };
    let b = Bench::empty();
    b.store.import(&owner_ctx(), doing("progress")).unwrap();
    let a = b.agent("agent-a", "one");
    b.store.claim(&a.ctx(), ID, false, &[]).unwrap();
    assert_eq!(b.store.view_issue(ID).unwrap().status, "Doing there");
    let r = b.store.import(&owner_ctx(), doing("done")).unwrap();
    assert_eq!(r.notes[0].effect, ImportEffect::KeptHere);
    let v = b.store.view_issue(ID).unwrap();
    assert!(
        v.finished_at.is_none()
            && v.status_kind == "progress"
            && r.warnings.iter().any(|w| w.contains(ID)),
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
        quiet_copy(&b, &with_project());
        assert_eq!(s.raw(LINEAR, "cycles").unwrap().len(), 1);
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
    .filter(|k| !s.raw(LINEAR, k).unwrap().is_empty())
    .collect();
    assert_eq!(left, ["custom emoji"]);
}

#[test]
fn a_shared_project_outlives_the_first_team() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = shared();
    s.import(&owner_ctx(), d.clone()).unwrap();
    let p = s.view_issue(ID).unwrap().project;
    let mut n = new_issue("Second");
    n.team = Some("TST2".into());
    n.project = p;
    let other = s.create_issue(&owner_ctx(), n, true).unwrap();
    s.learn(&owner_ctx(), "learned", "Keepsake", None, p)
        .unwrap();
    let room = RoomId::Project(p.unwrap());
    let post = s
        .say(
            &owner_ctx(),
            &Say {
                room: room.clone(),
                text: "Choose".into(),
                answers: None,
                names: vec![],
                files: vec![],
            },
        )
        .unwrap();
    let decision = s
        .decide_from(&owner_ctx(), &room, post.id, "Wait until Friday", p)
        .unwrap();
    assert_eq!(
        s.before_trash(TrashKind::Team, "TST")
            .unwrap()
            .holds
            .messages,
        0
    );
    trash(&b, TrashKind::Team, "TST");
    assert_eq!(s.search("Keepsake", 10).unwrap().len(), 1);
    assert_eq!(s.basics(CopyKind::Test).unwrap().projects.len(), 1);
    let item = &s.trashed().unwrap().items[0];
    assert!(json!(item).to_string().contains("TST2"), "{item:?}");
    d.projects[0].goal = "A later goal".into();
    let copied = s.import(&owner_ctx(), d).unwrap();
    assert_eq!(s.projects(&owner_ctx()).unwrap()[0].team, "TST2");
    empty(&b, &[(TrashKind::Team, &"TST")]);
    assert_eq!(s.view_issue(&other).unwrap().project, p);
    assert_eq!(s.search("Keepsake", 10).unwrap().len(), 1);
    assert_eq!(
        s.room(&owner_ctx(), &room, None, 20).unwrap().decisions,
        [(post.id, decision)]
    );
    assert!(copied.warnings.iter().any(|w| w.contains("project")));
    assert_eq!(s.projects(&owner_ctx()).unwrap()[0].team, "TST2");
}

#[test]
fn a_team_can_be_found_before_its_number_is_known() {
    let b = loaded();
    assert_eq!(b.store.ours(LINEAR, "team", "t", 0).unwrap(), Some(1));
}

#[test]
fn the_old_prefix_still_finds_its_issues() {
    let b = loaded();
    let other = b.issue("Another");
    b.store.comment(&owner_ctx(), &other, ID).unwrap();
    let high = b.issue("Removed");
    trash(&b, TrashKind::Issue, &high);
    empty(&b, &[(TrashKind::Issue, &high)]);
    let mut d = batch();
    d.teams[0].prefix = "TST2".into();
    b.store.import(&owner_ctx(), d).unwrap();
    assert_eq!(b.store.view_issue(ID).unwrap().id, "TST2-7");
    b.store.comment(&owner_ctx(), &other, ID).unwrap();
    let view = b.store.view_issue(ID).unwrap();
    assert_eq!(view.named_in[0].times, 2);
    assert!(view.named_in[0].id.starts_with("TST2-"));
    // A later team may have that prefix, but none of its old numbers.
    let check = |b: &Bench| {
        for n in 1..=7 {
            b.issue(&format!("New issue {n}"));
        }
        let comment = b.store.comment(&owner_ctx(), ID, "Still here").unwrap();
        let original = b.store.view_issue("TST2-7").unwrap();
        (
            b.store.view_issue(ID).unwrap().id,
            original.comments.iter().any(|c| c.id == comment),
        )
    };
    b.store.add_team(&owner_ctx(), "TST", "Other").unwrap();
    let first = b.issue("After removal");
    let manual = check(&b);
    let imported = Bench::empty();
    let mut d = batch();
    d.teams[0].highest = 37;
    imported.store.import(&owner_ctx(), d.clone()).unwrap();
    d.teams[0].prefix = "TST2".into();
    imported.store.import(&owner_ctx(), d).unwrap();
    let mut d = Batch {
        source: LINEAR.into(),
        ..Default::default()
    };
    d.teams.push(TeamIn {
        theirs: "other".into(),
        prefix: "TST".into(),
        name: "Other".into(),
        highest: 0,
        estimates: None,
    });
    imported.store.import(&owner_ctx(), d).unwrap();
    assert_eq!(
        [first, imported.issue("After import")],
        ["TST-10", "TST-38"]
    );
    assert_eq!(
        [manual, check(&imported)],
        [("TST2-7".into(), true), ("TST2-7".into(), true)]
    );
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
    let r = b.store.import(&owner_ctx(), d.clone()).unwrap();
    quiet_copy(&b, &d);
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
    assert_eq!(r.notes[0].effect, ImportEffect::Notice);
}

#[test]
fn a_history_heading_cannot_break_a_line() {
    let mut d = batch();
    d.history[0].what = "two\nlines".into();
    let b = Bench::empty();
    let r = b.store.import(&owner_ctx(), d).unwrap();
    assert!(r.warnings.iter().any(|w| w.contains("history")));
    assert!(
        !b.store
            .history(Some(ID), None, 10)
            .unwrap()
            .iter()
            .any(|h| h.imported)
    );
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
        let b = Bench::empty();
        let r = b.store.import(&owner_ctx(), d).unwrap();
        assert!(r.warnings.iter().any(|w| w.contains("color")));
        assert!(
            b.store
                .ours(
                    LINEAR,
                    if project { "project" } else { "label" },
                    if project { "p" } else { "l" },
                    1
                )
                .unwrap()
                .is_none()
        );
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
        source: LINEAR.into(),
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
    let b = Bench::empty();
    let r = b.store.import(&owner_ctx(), d).unwrap();
    assert!(
        r.warnings
            .iter()
            .any(|w| w.contains(ID) && w.contains("TST-8"))
    );
    assert_eq!(b.store.view_issue("TST-8").unwrap().blocked_by, [ID]);
    assert!(b.store.view_issue(ID).unwrap().blocked_by.is_empty());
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
fn the_label_warning_follows_the_labels_on_an_outside_issue() {
    let b = loaded();
    let s = &b.store;
    let mut n = new_issue("From outside");
    n.outside = true;
    let id = s.create_issue(&owner_ctx(), n, true).unwrap();
    for (name, marked) in [("Here", false), ("Small", true)] {
        s.add_label(&owner_ctx(), &id, name).unwrap();
        let v = s.view_issue(&id).unwrap();
        assert!(v.outside);
        assert_eq!(v.labels_outside.contains(&true), marked);
        let labels = format!(
            "Labels:\n{}",
            nonlinear_wire::quoted_from(&v.labels.join("\n"), marked)
        );
        for text in [
            nonlinear_wire::Show::new(None).view(&v),
            s.brief(&owner_ctx(), &id, None).unwrap(),
        ] {
            assert!(text.contains(&labels), "{text}");
        }
    }
}

#[test]
fn a_local_outside_warning_survives_a_changed_copy() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = batch();
    d.issues[0].by = By::Owner;
    s.import(&owner_ctx(), d.clone()).unwrap();
    let title = json!(d.issues[0].title);
    let mark = common::edits::change(Field::Title, title.clone(), title);
    s.edit_issue(&owner_ctx(), ID, &[mark], Default::default(), true)
        .unwrap();
    assert!(s.view_issue(ID).unwrap().outside);
    d.issues[0].title.push('!');
    s.import(&owner_ctx(), d).unwrap();
    let v = s.view_issue(ID).unwrap();
    assert!(v.outside);
    assert_eq!(v.title, "Vanishingtitle");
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
    let hits = s.search("test", 10).unwrap();
    let file = hits
        .iter()
        .find(|hit| hit.file == Some(v.attachments[0].id))
        .unwrap();
    assert!(file.outside);
    assert_eq!(
        [
            v.outside,
            v.attachments[0].outside,
            link.outside,
            history.iter().find(|line| line.imported).unwrap().outside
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
        .filter(|q| q.contains("FROM import_raw"))
        .flat_map(|q| common::plan(&b, q, Some(1)))
        .collect();
    let blank = queries
        .iter()
        .filter(|q| q.contains("UPDATE events") && q.contains("kind LIKE 'link.%'"))
        .count();
    assert!(
        !raw.is_empty()
            && raw.iter().any(
                |step| step.contains("raw_by_parent") && step.contains("source=? AND parent=?")
            )
            && raw.iter().any(|step| step.starts_with("SEARCH import_raw"))
            && !raw.iter().any(|step| step.starts_with("SCAN import_"))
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
    let d = shared();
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
    let r = s.import(&owner_ctx(), d.clone()).unwrap();
    quiet_copy(&b, &d);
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

fn two_issues() -> Batch {
    let mut d = batch();
    d.issues.push(IssueIn {
        theirs: "j".into(),
        number: 8,
        aliases: vec![],
        ..d.issues[0].clone()
    });
    d
}

fn ties() -> Batch {
    Batch {
        source: LINEAR.into(),
        parents: vec![ParentIn {
            child: "i".into(),
            parent: Some("j".into()),
        }],
        relations: vec![RelationIn {
            theirs: "tie".into(),
            from: "i".into(),
            to: "j".into(),
            kind: "blocks".into(),
        }],
        ..Default::default()
    }
}

#[test]
fn a_trashed_label_and_project_are_tried_again_after_put_back() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = with_project();
    d.issues[0].project = None;
    d.issues[0].labels.clear();
    s.import(&owner_ctx(), d.clone()).unwrap();
    let x = s.basics(CopyKind::Test).unwrap();
    let (l, p) = (x.labels[0].id, x.projects[0].id);
    trash(&b, TrashKind::Label, l);
    trash(&b, TrashKind::Project, p);
    d.issues[0].title = "New words".into();
    d.issues[0].labels.push("l".into());
    d.issues[0].project = Some("p".into());
    d.comments[0].body = "Later".into();
    let r = s.import(&owner_ctx(), d.clone()).unwrap();
    for kind in ["label", "project"] {
        assert!(
            r.warnings
                .iter()
                .any(|w| w.contains(kind) && w.contains("Trash")),
            "{r:?}"
        );
    }
    let v = s.view_issue(ID).unwrap();
    assert_eq!(v.title, "New words");
    assert_eq!(v.comments[0].body, "Later");
    assert!(v.labels.is_empty() && v.project.is_none());
    assert_eq!(s.import(&owner_ctx(), d.clone()).unwrap().changed, 0);
    common::bin::put_back(&b, TrashKind::Label, l);
    common::bin::put_back(&b, TrashKind::Project, p);
    s.import(&owner_ctx(), d.clone()).unwrap();
    let v = s.view_issue(ID).unwrap();
    assert_eq!(v.labels, ["Small"]);
    assert_eq!(v.project, Some(p));
    assert_eq!(s.import(&owner_ctx(), d).unwrap().changed, 0);
}

#[test]
fn a_project_retries_a_trashed_label() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = with_project();
    d.issues[0].labels.clear();
    s.import(&owner_ctx(), d.clone()).unwrap();
    let id = s.basics(CopyKind::Test).unwrap().labels[0].id;
    trash(&b, TrashKind::Label, id);
    d.projects[0].labels = vec!["l".into()];
    d.projects[0].goal = "More".into();
    let r = s.import(&owner_ctx(), d.clone()).unwrap();
    assert_eq!(r.changed, 1);
    assert!(r.warnings.iter().any(|w| w.contains("label")));
    common::bin::put_back(&b, TrashKind::Label, id);
    assert_eq!(s.import(&owner_ctx(), d).unwrap().changed, 1);
    assert_eq!(
        s.read(
            |c| Ok(c.query_row("SELECT count(*) FROM project_labels", [], |r| r
                .get::<_, i64>(0))?)
        )
        .unwrap(),
        1
    );
}

#[test]
fn a_trashed_endpoint_waits_for_both_ties() {
    let b = Bench::empty();
    let s = &b.store;
    s.import(&owner_ctx(), two_issues()).unwrap();
    trash(&b, TrashKind::Issue, "TST-8");
    let r = s.import(&owner_ctx(), ties()).unwrap();
    assert_eq!((r.changed, r.warnings.len()), (0, 2), "{r:?}");
    assert!(r.warnings.iter().all(|w| w.contains("Trash")));
    common::bin::put_back(&b, TrashKind::Issue, "TST-8");
    assert_eq!(s.import(&owner_ctx(), ties()).unwrap().changed, 2);
    assert_eq!(s.view_issue(ID).unwrap().parent.as_deref(), Some("TST-8"));
    assert_eq!(s.view_issue("TST-8").unwrap().blocked_by, [ID]);
}

#[test]
fn a_waiting_relation_warns_once_even_if_its_end_goes_for_good() {
    let b = Bench::empty();
    let s = &b.store;
    s.import(&owner_ctx(), two_issues()).unwrap();
    let mut d = ties();
    d.parents.clear();
    trash(&b, TrashKind::Issue, "TST-8");
    let r = s.import(&owner_ctx(), d.clone()).unwrap();
    assert_eq!((r.changed, r.warnings.len()), (0, 1));
    empty(&b, &[(TrashKind::Issue, &"TST-8")]);
    quiet_copy(&b, &d);
}

#[test]
fn local_circles_name_both_ends_and_leave_the_rest() {
    for kind in ["blocks", "duplicate"] {
        let b = Bench::empty();
        let s = &b.store;
        s.import(&owner_ctx(), two_issues()).unwrap();
        set(&b, "TST-8", Field::Parent, json!(null), json!(ID)).unwrap();
        s.relate(&owner_ctx(), "TST-8", kind, ID).unwrap();
        let mut d = ties();
        d.relations[0].kind = kind.into();
        d.comments = batch().comments;
        d.comments[0].body = "More".into();
        let r = s.import(&owner_ctx(), d.clone()).unwrap();
        assert_eq!((r.changed, r.warnings.len()), (1, 2), "{r:?}");
        assert!(
            r.warnings
                .iter()
                .all(|w| w.contains(ID) && w.contains("TST-8")),
            "{r:?}"
        );
        assert_eq!(s.view_issue(ID).unwrap().comments[0].body, "More");
        let mut relation = d.clone();
        relation.parents.clear();
        quiet_copy(&b, &relation);
        set(&b, "TST-8", Field::Parent, json!(ID), json!(null)).unwrap();
        s.unrelate(&owner_ctx(), "TST-8", kind, ID).unwrap();
        assert_eq!(s.import(&owner_ctx(), d).unwrap().changed, 2);
    }
}

#[test]
fn a_trashed_team_keeps_its_issues_and_children_as_they_were() {
    let b = loaded();
    let s = &b.store;
    trash(&b, TrashKind::Team, "TST");
    let mut d = batch();
    d.issues[0].title = "Later".into();
    d.comments[0].body = "New".into();
    d.history[0].what = "More".into();
    let r = s.import(&owner_ctx(), d.clone()).unwrap();
    assert_eq!(r.changed, 0, "{r:?}");
    common::bin::put_back(&b, TrashKind::Team, "TST");
    assert_eq!(s.view_issue(ID).unwrap().title, "Vanishingtitle");
    assert_eq!(s.import(&owner_ctx(), d).unwrap().changed, 3);
}

#[test]
fn added_and_renamed_statuses_are_never_taken_over() {
    for added in [true, false] {
        let b = loaded();
        let s = &b.store;
        let id = if added {
            s.add_status(&owner_ctx(), "TST", "Ours", "todo").unwrap()
        } else {
            let team = &s.basics(CopyKind::Test).unwrap().teams[0];
            let old = team.statuses.iter().find(|x| x.kind == "review").unwrap();
            common::edits::change_it(
                &b,
                What::Status(old.id),
                Field::Name,
                json!(old.name),
                json!("Ours"),
            )
            .unwrap();
            old.id
        };
        let mut d = batch();
        d.statuses.push(StatusIn {
            theirs: "later".into(),
            team: "t".into(),
            kind: if added { "todo" } else { "review" }.into(),
            name: "Ours".into(),
            position: 55,
        });
        let r = s.import(&owner_ctx(), d.clone()).unwrap();
        let team = &s.basics(CopyKind::Test).unwrap().teams[0];
        let other = s.ours(LINEAR, "status", "later", team.id).unwrap().unwrap();
        assert_ne!(id, other);
        assert!(team.statuses.iter().any(|x| x.id == id && x.name == "Ours"));
        assert!(
            team.statuses
                .iter()
                .any(|x| x.id == other && x.name == "Ours 2")
        );
        assert!(r.warnings.iter().any(|w| w.contains("later")), "{r:?}");
        assert_eq!(s.import(&owner_ctx(), d).unwrap().changed, 0);
    }
}

#[test]
fn a_matching_name_does_not_rename_a_local_status_of_another_kind() {
    let b = loaded();
    let s = &b.store;
    let id = s.add_status(&owner_ctx(), "TST", "Local", "todo").unwrap();
    let mut d = batch();
    d.statuses.push(StatusIn {
        theirs: "later".into(),
        team: "t".into(),
        kind: "review".into(),
        name: "Local".into(),
        position: 10,
    });
    let r = s.import(&owner_ctx(), d).unwrap();
    let team = &s.basics(CopyKind::Test).unwrap().teams[0];
    assert!(
        team.statuses
            .iter()
            .any(|x| x.id == id && x.name == "Local")
    );
    assert!(r.warnings.iter().any(|w| w.contains("later")));
}

#[test]
fn the_raw_copy_remembers_an_emptied_teams_new_records() {
    let b = loaded();
    let s = &b.store;
    trash(&b, TrashKind::Team, "TST");
    empty(&b, &[(TrashKind::Team, &"TST")]);
    let keep = |kind, id, v| {
        s.keep_raw(&owner_ctx(), &page(kind, vec![(id, v)]))
            .unwrap()
    };
    assert_eq!(keep("issues", "j", json!({"id":"j","team":{"id":"t"}})), 1);
    assert_eq!(
        keep(
            "projects",
            "p",
            json!({"id":"p","teams":{"nodes":[{"id":"t"}]}})
        ),
        1
    );
    assert_eq!(
        keep("comments", "later", json!({"id":"later","issueId":"j"})),
        1
    );
    assert_eq!(
        keep("project updates", "u", json!({"id":"u","projectId":"p"})),
        1
    );
    assert_eq!(
        keep(
            "projects",
            "shared",
            json!({"id":"shared","teams":{"nodes":[{"id":"t"},{"id":"live"}]}})
        ),
        0
    );
}

#[test]
fn later_batches_remember_an_issue_of_an_emptied_team() {
    let b = loaded();
    let s = &b.store;
    trash(&b, TrashKind::Team, "TST");
    empty(&b, &[(TrashKind::Team, &"TST")]);
    let mut d = two_issues();
    d.issues.remove(0);
    d.comments.clear();
    d.history.clear();
    s.import(&owner_ctx(), d).unwrap();
    let mut d = batch();
    d.teams.clear();
    d.statuses.clear();
    d.labels.clear();
    d.issues.clear();
    d.links.clear();
    d.people[0].name = "agent-b".into();
    d.comments[0].issue = "j".into();
    d.history[0].issue = "j".into();
    let r = s.import(&owner_ctx(), d).unwrap();
    assert_eq!((r.changed, r.warnings.len()), (1, 2), "{r:?}");
    assert!(r.warnings.iter().all(|w| w.contains("removed")), "{r:?}");
}

#[test]
fn local_only_fields_do_not_stop_source_updates() {
    let b = loaded();
    common::edits::change_it(
        &b,
        What::Team("TST".into()),
        Field::Repos,
        json!([]),
        json!(["somebody/something"]),
    )
    .unwrap();
    set(&b, ID, Field::Touches, json!([]), json!(["src/a.rs"])).unwrap();
    let mut d = batch();
    d.teams[0].name = "Later".into();
    d.issues[0].title = "More".into();
    let r = b.store.import(&owner_ctx(), d).unwrap();
    assert_eq!((r.changed, r.warnings.len()), (2, 0), "{r:?}");
    assert_eq!(b.store.view_issue(ID).unwrap().title, "More");
    assert_eq!(
        b.store.basics(CopyKind::Test).unwrap().teams[0].name,
        "Later"
    );
}

#[test]
fn protected_records_find_their_newest_edit_by_index() {
    use rusqlite::trace::{TraceEvent, TraceEventCodes};
    use std::sync::{Arc, Mutex};
    let b = loaded();
    let s = &b.store;
    common::edits::change_it(
        &b,
        What::Team("TST".into()),
        Field::Name,
        json!("Test"),
        json!("Here"),
    )
    .unwrap();
    s.comment(&owner_ctx(), ID, "Later").unwrap();
    let heard = Arc::new(Mutex::new(Vec::new()));
    let out = Arc::clone(&heard);
    s.with_writer(|c| {
        Ok(c.trace_v2(
            TraceEventCodes::SQLITE_TRACE_STMT,
            Some(move |e: TraceEvent<'_>| {
                if let TraceEvent::Stmt(stmt, _) = e {
                    let sql = stmt.sql();
                    if sql.contains("FROM events") && sql.contains("team.name") {
                        out.lock().unwrap().push(sql.into_owned());
                    }
                }
            }),
        )?)
    })
    .unwrap();
    let mut d = batch();
    d.teams[0].name = "There".into();
    let r = s.import(&owner_ctx(), d).unwrap();
    let plans: Vec<_> = heard
        .lock()
        .unwrap()
        .iter()
        .flat_map(|q| common::plan(&b, q, Some(1)))
        .collect();
    assert!(
        plans.iter().any(|p| p.contains("edits_of_team")),
        "{plans:?}"
    );
    assert_eq!(r.warnings.len(), 1);
    assert_eq!(s.basics(CopyKind::Test).unwrap().teams[0].name, "Here");
}

#[test]
fn a_returning_team_takes_the_lead_before_emptying() {
    let b = Bench::empty();
    let s = &b.store;
    let d = shared();
    s.import(&owner_ctx(), d).unwrap();
    let p = s.view_issue(ID).unwrap().project;
    trash(&b, TrashKind::Team, "TST2");
    trash(&b, TrashKind::Team, "TST");
    common::bin::put_back(&b, TrashKind::Team, "TST2");
    empty(&b, &[(TrashKind::Team, &"TST")]);
    assert_eq!(s.projects(&owner_ctx()).unwrap()[0].team, "TST2");
    assert_eq!(s.projects(&owner_ctx()).unwrap()[0].id, p.unwrap());
}

#[test]
fn comments_follow_updates_and_document_contents_through_emptying() {
    let b = Bench::empty();
    let s = &b.store;
    s.import(&owner_ctx(), with_project()).unwrap();
    let p = s.view_issue(ID).unwrap().project.unwrap();
    let comments = page(
        "comments",
        vec![
            ("c1", json!({"id":"c1","projectUpdateId":"u"})),
            ("c2", json!({"id":"c2","documentContentId":"content"})),
        ],
    );
    s.keep_raw(&owner_ctx(), &comments).unwrap();
    s.keep_raw(
        &owner_ctx(),
        &page(
            "project updates",
            vec![("u", json!({"id":"u","project":{"id":"p"}}))],
        ),
    )
    .unwrap();
    s.keep_raw(
        &owner_ctx(),
        &page(
            "documents",
            vec![(
                "doc",
                json!({"id":"doc","documentContentId":"content","issue":{"id":"i"}}),
            )],
        ),
    )
    .unwrap();
    trash(&b, TrashKind::Project, p);
    empty(&b, &[(TrashKind::Project, &p)]);
    assert!(s.raw(LINEAR, "comments").unwrap().is_empty());
    assert_eq!(s.keep_raw(&owner_ctx(), &comments).unwrap(), 2);
}

#[test]
fn one_bad_record_of_each_kind_leaves_the_good_ones() {
    for what in [
        "team", "status", "label", "person", "project", "issue", "comment", "history", "file",
        "parent", "relation",
    ] {
        let b = Bench::empty();
        let s = &b.store;
        let mut d = with_project();
        match what {
            "team" => d.teams.push(TeamIn {
                theirs: "bad".into(),
                prefix: "!".into(),
                ..d.teams[0].clone()
            }),
            "status" => d.statuses.push(StatusIn {
                theirs: "bad".into(),
                kind: "unknown".into(),
                ..d.statuses[0].clone()
            }),
            "label" => d.labels.push(LabelIn {
                theirs: "bad".into(),
                name: "".into(),
                ..d.labels[0].clone()
            }),
            "person" => d.people.push(PersonIn {
                theirs: "bad".into(),
                name: "a".repeat(1001),
            }),
            "project" => d.projects.push(ProjectIn {
                theirs: "bad".into(),
                ..Default::default()
            }),
            "issue" => d.issues.push(IssueIn {
                theirs: "bad".into(),
                number: 8,
                aliases: vec![],
                owners: vec![By::System],
                ..d.issues[0].clone()
            }),
            "comment" => d.comments.push(CommentIn {
                theirs: "bad".into(),
                by: By::Crew(777),
                ..d.comments[0].clone()
            }),
            "history" => d.history.push(PastIn {
                theirs: "bad".into(),
                what: "bad\nline".into(),
                ..d.history[0].clone()
            }),
            "file" => d.files.push(FileIn {
                theirs: "bad".into(),
                issue: "i".into(),
                name: "file".into(),
                sha: "0".repeat(64),
                by: By::Owner,
                at: 1,
                outside: false,
            }),
            "parent" => d.parents.push(ParentIn {
                child: "bad".into(),
                parent: Some("i".into()),
            }),
            _ => d.relations.push(RelationIn {
                theirs: "bad".into(),
                from: "i".into(),
                to: "i".into(),
                kind: "blocks".into(),
            }),
        }
        let r = s.import(&owner_ctx(), d).unwrap();
        assert!(r.warnings.iter().any(|w| w.contains("bad")), "{what} {r:?}");
        assert_eq!(s.view_issue(ID).unwrap().comments.len(), 1);
        assert!(s.view_issue("TST-8").is_err());
        assert_eq!(newest_event(&b), 1);
    }
}

#[test]
fn a_refused_replacement_rolls_back_only_that_record() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = two_issues();
    d.relations = ties().relations;
    s.import(&owner_ctx(), d.clone()).unwrap();
    d.issues[0].title = "Partial".into();
    d.issues[0].owners.push(By::Crew(777));
    d.relations[0].kind = "unknown".into();
    d.comments[0].body = "Later".into();
    let r = s.import(&owner_ctx(), d.clone()).unwrap();
    assert_eq!((r.changed, r.warnings.len()), (1, 2), "{r:?}");
    let v = s.view_issue(ID).unwrap();
    assert_eq!(v.title, "Vanishingtitle");
    assert_eq!(v.comments[0].body, "Later");
    assert!(s.search("Partial", 5).unwrap().is_empty());
    assert_eq!(s.view_issue("TST-8").unwrap().blocked_by, [ID]);
    d.issues[0].owners.clear();
    d.relations[0].kind = "related".into();
    assert_eq!(s.import(&owner_ctx(), d).unwrap().changed, 2);
}

#[test]
fn a_trashed_file_waits_for_put_back() {
    let b = loaded();
    let s = &b.store;
    let (sha, _) = s.save_blob(&owner_ctx(), &b"first"[..]).unwrap();
    let mut d = batch();
    d.files.push(FileIn {
        theirs: "f".into(),
        issue: "i".into(),
        name: "file".into(),
        sha,
        by: By::Owner,
        at: 1,
        outside: false,
    });
    s.import(&owner_ctx(), d.clone()).unwrap();
    let id = s.view_issue(ID).unwrap().attachments[0].id;
    trash(&b, TrashKind::File, id);
    d.files[0].name = "new".into();
    let r = s.import(&owner_ctx(), d.clone()).unwrap();
    assert_eq!(r.changed, 0);
    assert!(r.warnings.iter().any(|w| w.contains("Trash")));
    common::bin::put_back(&b, TrashKind::File, id);
    assert_eq!(s.view_issue(ID).unwrap().attachments[0].name, "file");
    assert_eq!(s.import(&owner_ctx(), d).unwrap().changed, 1);
}

#[test]
fn a_wrong_raw_id_is_counted_and_never_saved_under_either_id() {
    let b = Bench::empty();
    let s = &b.store;
    let p = page(
        "comments",
        vec![("bad", json!({"id":"other"})), ("ok", json!({"id":"ok"}))],
    );
    assert_eq!(s.keep_raw(&owner_ctx(), &p).unwrap(), 1);
    assert_eq!(s.raw(LINEAR, "comments").unwrap(), [p.records[1].clone()]);
}

#[test]
fn a_lost_transaction_stops_the_whole_import() {
    let b = Bench::empty();
    let s = &b.store;
    use rusqlite::trace::{TraceEvent, TraceEventCodes};
    use std::sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    };
    s.write(&owner_ctx(), "test", &0, |tx| {
        tx.conn.execute_batch(
            "CREATE TEMP TRIGGER stop_copy BEFORE INSERT ON labels
         BEGIN SELECT raise(ROLLBACK, 'test'); END",
        )?;
        tx.event("test", None, json!(null), json!(null))
    })
    .unwrap();
    let later = Arc::new(AtomicBool::new(false));
    let saw = Arc::clone(&later);
    s.with_writer(|c| {
        Ok(c.trace_v2(
            TraceEventCodes::SQLITE_TRACE_STMT,
            Some(move |e: TraceEvent<'_>| {
                if let TraceEvent::Stmt(stmt, _) = e
                    && stmt.sql().contains("INSERT INTO people")
                {
                    saw.store(true, Ordering::Relaxed);
                }
            }),
        )?)
    })
    .unwrap();
    let why = s.import(&owner_ctx(), batch()).unwrap_err().to_string();
    assert!(
        !why.contains("savepoint") && why.contains("nothing was saved"),
        "{why}"
    );
    assert_eq!(
        s.read(|c| Ok(c.query_row("SELECT count(*) FROM people", [], |r| r.get::<_, i64>(0))?))
            .unwrap(),
        0
    );
    assert_eq!(newest_event(&b), 1);
    assert!(!later.load(Ordering::Relaxed));
}

#[test]
fn a_project_skipped_with_its_team_leaves_a_later_issue_unassigned() {
    let b = loaded();
    let s = &b.store;
    trash(&b, TrashKind::Team, "TST");
    empty(&b, &[(TrashKind::Team, &"TST")]);
    let mut d = with_project();
    s.import(&owner_ctx(), d.clone()).unwrap();
    d.projects.clear();
    d.teams[0].theirs = "live".into();
    d.teams[0].prefix = "TST2".into();
    d.statuses[0].team = "live".into();
    d.labels.clear();
    d.issues[0].theirs = "other".into();
    d.issues[0].team = "live".into();
    d.issues[0].aliases.clear();
    d.issues[0].labels.clear();
    let r = s.import(&owner_ctx(), d).unwrap();
    assert!(
        r.warnings
            .iter()
            .any(|w| w.contains("project") && w.contains("removed")),
        "{r:?}"
    );
    assert_eq!(s.view_issue("TST2-7").unwrap().project, None);
}

#[test]
fn a_skipped_raw_parent_also_removes_comments_that_came_first() {
    let b = loaded();
    let s = &b.store;
    trash(&b, TrashKind::Team, "TST");
    empty(&b, &[(TrashKind::Team, &"TST")]);
    let comments = page(
        "comments",
        vec![("early", json!({"id":"early","issueId":"late"}))],
    );
    s.keep_raw(&owner_ctx(), &comments).unwrap();
    assert_eq!(
        s.keep_raw(
            &owner_ctx(),
            &page("issues", vec![("late", json!({"id":"late","teamId":"t"}))])
        )
        .unwrap(),
        1
    );
    assert!(s.raw(LINEAR, "comments").unwrap().is_empty());
    assert_eq!(s.keep_raw(&owner_ctx(), &comments).unwrap(), 1);
}

#[test]
fn an_id_skipped_for_good_stays_away_under_another_team_too() {
    let b = loaded();
    let s = &b.store;
    trash(&b, TrashKind::Team, "TST");
    empty(&b, &[(TrashKind::Team, &"TST")]);
    let mut d = with_project();
    d.issues[0].theirs = "new".into();
    d.issues[0].aliases.clear();
    d.issues[0].labels.clear();
    d.labels.clear();
    s.import(&owner_ctx(), d.clone()).unwrap();
    d.teams[0].theirs = "live".into();
    d.teams[0].prefix = "TST2".into();
    d.statuses[0].team = "live".into();
    d.projects[0].teams = vec!["live".into()];
    d.issues[0].team = "live".into();
    s.import(&owner_ctx(), d).unwrap();
    assert!(s.projects(&owner_ctx()).unwrap().is_empty());
    assert!(s.view_issue("TST2-7").is_err());
}

fn quiet_copy(b: &Bench, d: &Batch) -> Imported {
    let before = newest_event(b);
    let r = b.store.import(&owner_ctx(), d.clone()).unwrap();
    assert_eq!(r.changed, 0, "{r:?}");
    assert!(r.warnings.is_empty(), "{r:?}");
    assert_eq!(newest_event(b), before);
    r
}

#[test]
fn a_label_in_the_trash_stays_on_its_issue_and_project() {
    for state in ["unchanged", "edited", "claimed"] {
        let b = Bench::empty();
        let s = &b.store;
        let mut d = with_project();
        d.projects[0].labels.push("l".into());
        s.import(&owner_ctx(), d.clone()).unwrap();
        let x = s.basics(CopyKind::Test).unwrap();
        let label = x.labels[0].id;
        if state == "edited" {
            set(&b, ID, Field::Title, json!("Vanishingtitle"), json!("Here")).unwrap();
            common::edits::change_it(
                &b,
                What::Project(x.projects[0].id),
                Field::Name,
                json!("Shared"),
                json!("Here"),
            )
            .unwrap();
        } else if state == "claimed" {
            let a = b.agent("agent-a", "one");
            s.claim(&a.ctx(), ID, false, &[]).unwrap();
        }
        trash(&b, TrashKind::Label, label);
        quiet_copy(&b, &d);
        if state == "unchanged" {
            d.issues[0].title = "New".into();
            d.projects[0].goal = "More".into();
            let r = s.import(&owner_ctx(), d.clone()).unwrap();
            assert_eq!((r.changed, r.warnings.len()), (2, 0), "{r:?}");
            quiet_copy(&b, &d);
        }
        let kept = s
            .read(|c| {
                Ok(c.query_row(
                    "SELECT (SELECT count(*) FROM issue_labels WHERE label_id=?1),
                    (SELECT count(*) FROM project_labels WHERE label_id=?1)",
                    [label],
                    |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?)),
                )?)
            })
            .unwrap();
        assert_eq!(kept, (1, 1));
        common::bin::put_back(&b, TrashKind::Label, label);
        assert_eq!(s.view_issue(ID).unwrap().labels, ["Small"]);
        assert_eq!(
            s.basics(CopyKind::Test).unwrap().projects[0].labels,
            [label]
        );
        quiet_copy(&b, &d);
    }
}

fn shared() -> Batch {
    let mut d = with_project();
    d.teams.push(TeamIn {
        theirs: "o".into(),
        prefix: "TST2".into(),
        name: "Second".into(),
        highest: 0,
        estimates: None,
    });
    d.projects[0].teams.push("o".into());
    d
}

#[test]
fn a_team_still_in_the_trash_keeps_its_shared_project() {
    let b = Bench::empty();
    let s = &b.store;
    s.import(&owner_ctx(), shared()).unwrap();
    let p = s.view_issue(ID).unwrap().project.unwrap();
    let mut n = new_issue("Second");
    n.team = Some("TST2".into());
    n.project = Some(p);
    let other = s.create_issue(&owner_ctx(), n, true).unwrap();
    let rule = s
        .learn(&owner_ctx(), "rule", "Team rule.", None, Some(p))
        .unwrap();
    // As a decision made on the other team's issue is filed.
    common::seed(
        &b,
        "seed",
        "UPDATE brain SET team_id=(SELECT id FROM teams WHERE prefix='TST2')",
    );
    trash(&b, TrashKind::Team, "TST2");
    trash(&b, TrashKind::Team, "TST");
    let shown = s
        .trashed()
        .unwrap()
        .items
        .into_iter()
        .find(|i| i.id == "TST")
        .unwrap()
        .holds;
    assert_eq!(shown.facts, 0);
    empty(&b, &[(TrashKind::Team, &"TST")]);
    common::bin::put_back(&b, TrashKind::Team, "TST2");
    assert_eq!(s.view_issue(&other).unwrap().project, Some(p), "{shown:?}");
    assert!(
        s.read(|c| Ok(c.query_row(
            "SELECT emptied_at IS NULL FROM brain WHERE id=?1",
            [rule],
            |r| r.get::<_, bool>(0)
        )?))
        .unwrap()
    );
    assert_eq!(shown.projects, 0);
    assert_eq!(shown.project_leads, [(p, "TST2".to_owned())]);
    assert_eq!(s.projects(&owner_ctx()).unwrap()[0].team, "TST2");
}

#[test]
fn only_a_team_that_is_staying_can_take_the_lead() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = shared();
    d.teams.push(TeamIn {
        theirs: "third".into(),
        prefix: "TST3".into(),
        name: "Third".into(),
        highest: 0,
        estimates: None,
    });
    d.projects[0].teams.push("third".into());
    s.import(&owner_ctx(), d.clone()).unwrap();
    let p = s.view_issue(ID).unwrap().project.unwrap();
    for team in ["TST3", "TST2", "TST"] {
        trash(&b, TrashKind::Team, team);
    }
    empty(&b, &[(TrashKind::Team, &"TST2"), (TrashKind::Team, &"TST")]);
    quiet_copy(&b, &d);
    common::bin::put_back(&b, TrashKind::Team, "TST3");
    let projects = s.projects(&owner_ctx()).unwrap();
    assert_eq!((projects[0].id, projects[0].team.as_str()), (p, "TST3"));
}

#[test]
fn comments_follow_the_content_of_issues_and_projects() {
    let b = Bench::empty();
    let s = &b.store;
    s.import(&owner_ctx(), with_project()).unwrap();
    let p = s.view_issue(ID).unwrap().project.unwrap();
    let comments = page(
        "comments",
        vec![
            ("ci", json!({"id":"ci","documentContentId":"ic"})),
            ("cp", json!({"id":"cp","documentContentId":"pc"})),
        ],
    );
    s.keep_raw(&owner_ctx(), &comments).unwrap();
    for (kind, id, content) in [("issues", "i", "ic"), ("projects", "p", "pc")] {
        let record = json!({"id":id,"documentContent":{"id":content}});
        s.keep_raw(&owner_ctx(), &page(kind, vec![(id, record)]))
            .unwrap();
    }
    trash(&b, TrashKind::Issue, ID);
    empty(&b, &[(TrashKind::Issue, &ID)]);
    assert_eq!(s.raw(LINEAR, "comments").unwrap().len(), 1);
    assert_eq!(s.keep_raw(&owner_ctx(), &comments).unwrap(), 1);
    trash(&b, TrashKind::Project, p);
    empty(&b, &[(TrashKind::Project, &p)]);
    assert!(s.raw(LINEAR, "comments").unwrap().is_empty());
    assert_eq!(s.keep_raw(&owner_ctx(), &comments).unwrap(), 2);
}

#[test]
fn a_move_to_an_emptied_team_does_not_remove_a_live_issue_or_project() {
    for raw_first in [false, true] {
        let b = Bench::empty();
        let s = &b.store;
        let mut d = shared();
        s.import(&owner_ctx(), d.clone()).unwrap();
        trash(&b, TrashKind::Team, "TST2");
        empty(&b, &[(TrashKind::Team, &"TST2")]);
        let moved = [
            page("issues", vec![("i", json!({"id":"i","team":{"id":"o"}}))]),
            page(
                "projects",
                vec![("p", json!({"id":"p","teams":{"nodes":[{"id":"o"}]}}))],
            ),
        ];
        if raw_first {
            for record in &moved {
                assert_eq!(s.keep_raw(&owner_ctx(), record).unwrap(), 1);
            }
        }
        d.issues[0].team = "o".into();
        d.projects[0].teams = vec!["o".into()];
        d.teams.clear();
        let r = s.import(&owner_ctx(), d.clone()).unwrap();
        assert_eq!(r.changed, 0);
        for kind in ["issue", "project"] {
            assert!(r.warnings.iter().any(|w| w.contains(kind)), "{r:?}");
        }
        let listed = s
            .read(|c| {
                Ok(c.query_row(
                    "SELECT count(*) FROM import_removed WHERE source=?1 AND kind IN ('issue','project')",
                    [LINEAR],
                    |r| r.get::<_, i64>(0),
                )?)
            })
            .unwrap();
        assert_eq!(listed, 0, "{r:?}");
        d.issues[0].team = "t".into();
        d.issues[0].title = "Updated".into();
        d.projects[0].teams = vec!["t".into()];
        d.projects[0].goal = "New goal".into();
        d.comments[0].body = "Later".into();
        assert_eq!(s.import(&owner_ctx(), d).unwrap().changed, 3);
        assert_eq!(s.view_issue(ID).unwrap().title, "Updated");
    }
}

#[test]
fn choosing_one_label_changes_its_sibling_too() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = with_project();
    d.labels[0].group = Some("Size".into());
    d.labels.push(LabelIn {
        theirs: "big".into(),
        name: "Big".into(),
        ..d.labels[0].clone()
    });
    d.issues[0].labels.push("big".into());
    d.projects[0].labels = d.issues[0].labels.clone();
    s.import(&owner_ctx(), d.clone()).unwrap();
    let big = s
        .basics(CopyKind::Test)
        .unwrap()
        .labels
        .into_iter()
        .find(|l| l.name == "Big")
        .unwrap()
        .id;
    // The question carries a mark of what it was asked about. That goes back with the yes.
    let choose =
        |from| common::edits::change_it(&b, What::Label(big), Field::PickOne, from, json!(true));
    let asked = choose(json!({"pick_one":false,"issues":1,"projects":1}));
    let Err(CoreError::Changed { now, .. }) = asked else {
        panic!("{asked:?}");
    };
    assert_eq!((&now["issues"], &now["projects"]), (&json!(1), &json!(1)));
    choose(now).unwrap();
    quiet_copy(&b, &d);
    assert_eq!(s.basics(CopyKind::Test).unwrap().projects[0].labels, [big]);
    assert_eq!(s.view_issue(ID).unwrap().labels.len(), 1);
    d.labels[0].name = "Little".into();
    let r = s.import(&owner_ctx(), d).unwrap();
    assert_eq!((r.changed, r.warnings.len()), (0, 1), "{r:?}");
    assert!(r.warnings[0].contains("label"));
    assert_eq!(
        s.read(|c| Ok(
            c.query_row("SELECT count(*) FROM labels WHERE pick_one", [], |r| r
                .get::<_, i64>(0))?
        ))
        .unwrap(),
        2
    );
}

#[test]
fn an_unchanged_parent_is_quiet_after_a_local_edit() {
    let b = Bench::empty();
    b.store.import(&owner_ctx(), two_issues()).unwrap();
    b.store.import(&owner_ctx(), ties()).unwrap();
    set(&b, ID, Field::Parent, json!("TST-8"), json!(null)).unwrap();
    quiet_copy(&b, &ties());
    assert!(b.store.view_issue(ID).unwrap().parent.is_none());
    let mut changed = ties();
    changed.parents[0].parent = None;
    assert_eq!(
        b.store
            .import(&owner_ctx(), changed)
            .unwrap()
            .warnings
            .len(),
        1
    );
}

#[test]
fn every_kind_is_quiet_on_replay() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = two_issues();
    d.projects = with_project().projects;
    d.projects[0].labels.push("l".into());
    d.issues[0].project = Some("p".into());
    d.parents = ties().parents;
    d.relations = ties().relations;
    let (sha, _) = s.save_blob(&owner_ctx(), &b"version one"[..]).unwrap();
    d.files.push(FileIn {
        theirs: "f".into(),
        issue: "i".into(),
        name: "file".into(),
        sha,
        by: By::Owner,
        at: 1,
        outside: false,
    });
    let first = s.import(&owner_ctx(), d.clone()).unwrap();
    assert_eq!((first.changed, first.warnings.len()), (13, 0), "{first:?}");
    quiet_copy(&b, &d);
    quiet_copy(&b, &d);

    let issue = s.view_issue(ID).unwrap();
    let mut things = [
        (TrashKind::Team, "TST".to_owned()),
        (TrashKind::Project, issue.project.unwrap().to_string()),
        (
            TrashKind::Label,
            s.basics(CopyKind::Test).unwrap().labels[0].id.to_string(),
        ),
        (TrashKind::Issue, "TST-8".to_owned()),
        (TrashKind::File, issue.attachments[0].id.to_string()),
        (TrashKind::Link, s.links(ID).unwrap()[0].id.to_string()),
        (TrashKind::Comment, issue.comments[0].id.to_string()),
    ];
    // Try every kind, varying which changes have already happened.
    let order = random_bytes().unwrap();
    things.sort_by_key(|(kind, _)| order[*kind as usize]);
    for (kind, id) in things {
        trash(&b, kind, &id);
        quiet_copy(&b, &d);
        common::bin::put_back(&b, kind, id);
        quiet_copy(&b, &d);
    }
    let back = s.view_issue(ID).unwrap();
    assert_eq!(back.project, issue.project);
    assert_eq!(back.parent, issue.parent);
    assert_eq!(back.status, issue.status);
    assert_eq!(back.attachments, issue.attachments);
    assert_eq!(s.view_issue("TST-8").unwrap().blocked_by, [ID]);
    set(&b, ID, Field::Title, json!(issue.title), json!("Here")).unwrap();
    let edit = newest_event(&b);
    quiet_copy(&b, &d);
    s.undo(&owner_ctx(), edit, None).unwrap();
    quiet_copy(&b, &d);
    let a = b.agent("agent-a", "one");
    s.claim(&a.ctx(), ID, false, &[]).unwrap();
    quiet_copy(&b, &d);
    s.unclaim(&a.ctx(), ID, None).unwrap();
    trash(&b, TrashKind::Issue, "TST-8");
    empty(&b, &[(TrashKind::Issue, &"TST-8")]);
    quiet_copy(&b, &d);
    assert!(s.view_issue(ID).unwrap().parent.is_none());
    trash(&b, TrashKind::Team, "TST");
    empty(&b, &[(TrashKind::Team, &"TST")]);
    quiet_copy(&b, &d);
    quiet_copy(&b, &d);
}

#[test]
fn a_raw_move_cannot_remove_the_local_copy() {
    for before_emptying in [false, true] {
        let b = Bench::empty();
        let s = &b.store;
        s.import(&owner_ctx(), shared()).unwrap();
        let moved = page("issues", vec![("i", json!({"id":"i","team":{"id":"o"}}))]);
        if before_emptying {
            s.keep_raw(&owner_ctx(), &moved).unwrap();
        }
        trash(&b, TrashKind::Team, "TST2");
        empty(&b, &[(TrashKind::Team, &"TST2")]);
        assert_eq!(s.keep_raw(&owner_ctx(), &moved).unwrap(), 1);
        let comment = page(
            "comments",
            vec![("reply", json!({"id":"reply","issueId":"i"}))],
        );
        assert_eq!(s.keep_raw(&owner_ctx(), &comment).unwrap(), 0);
    }
}

#[test]
fn only_the_same_history_lines_are_quiet_after_emptying() {
    let b = Bench::empty();
    let mut d = batch();
    d.history.push(PastIn {
        what: "description".into(),
        after: Some("The description. ".repeat(30)),
        ..d.history[0].clone()
    });
    b.store.import(&owner_ctx(), d.clone()).unwrap();
    quiet_copy(&b, &d);
    let history = b.store.history(Some(ID), None, 10).unwrap();
    let event = history.iter().find(|line| line.more_text).unwrap().event;
    let read = || b.store.history_texts(&owner_ctx(), event);
    assert_eq!(read().unwrap().after, d.history[1].after);
    trash(&b, TrashKind::Issue, ID);
    empty(&b, &[(TrashKind::Issue, &ID)]);
    assert!(matches!(read(), Err(CoreError::NotFound(_))));
    quiet_copy(&b, &d);
    d.history[1].after = Some("Changed".into());
    let r = b.store.import(&owner_ctx(), d).unwrap();
    assert_eq!((r.changed, r.warnings.len()), (0, 1), "{r:?}");
    assert!(r.warnings[0].contains("history"));
}

#[test]
fn a_shortened_history_heading_still_names_one_line() {
    let b = Bench::empty();
    let mut d = batch();
    d.history[0].what = "a".repeat(nonlinear_wire::MAX_TEXT);
    b.store.import(&owner_ctx(), d.clone()).unwrap();
    let mut next = d.clone();
    next.history[0].what.push('b');
    next.history[0].after = Some("Changed".into());
    assert_eq!(b.store.import(&owner_ctx(), next).unwrap().changed, 1);
    assert_eq!(b.store.import(&owner_ctx(), d.clone()).unwrap().changed, 1);
    quiet_copy(&b, &d);
}

fn shown_teams(b: &Bench, teams: &[&str]) -> Vec<ShownInTrash> {
    let ids: Vec<_> = teams
        .iter()
        .map(|team| TrashId {
            kind: TrashKind::Team,
            id: team.to_string(),
        })
        .collect();
    nonlinear_core::testing::shown(&b.store, &ids)
}

#[test]
fn a_handover_invalidates_the_old_trash_list() {
    for (leaves, stays, advance) in [("TST", "TST2", 0), ("TST", "TST2", 500), ("TST2", "TST", 0)] {
        let b = Bench::empty();
        let s = &b.store;
        s.import(&owner_ctx(), shared()).unwrap();
        trash(&b, TrashKind::Team, "TST2");
        trash(&b, TrashKind::Team, "TST");
        let old = shown_teams(&b, &[stays]);
        b.clock.advance(advance);
        empty(&b, &[(TrashKind::Team, &leaves)]);
        let time = newest_event(&b);
        let why = s.empty_trash(&owner_ctx(), &old).unwrap_err().to_string();
        assert!(why.contains("Review Trash again"), "{why}");
        assert_eq!(why.matches(stays).count(), 1, "{why}");
        assert_eq!(newest_event(&b), time);
        let now = &s.trashed().unwrap().items[0];
        assert_eq!(now.holds.projects, 1);
        empty(&b, &[(TrashKind::Team, &stays)]);
    }
}

#[test]
fn every_team_shows_what_goes_if_all_are_emptied() {
    let b = Bench::empty();
    let s = &b.store;
    s.import(&owner_ctx(), shared()).unwrap();
    let p = s.view_issue(ID).unwrap().project.unwrap();
    trash(&b, TrashKind::Team, "TST");
    trash(&b, TrashKind::Team, "TST2");
    let list = s.trashed().unwrap().items;
    assert_eq!(list.len(), 2);
    for item in list {
        assert_eq!(item.holds.projects, 0);
        assert_eq!(
            json!(item)["shared_projects"],
            json!([{"id":p,"title":"Shared","teams":["TST","TST2"]}])
        );
    }
    empty(&b, &[(TrashKind::Team, &"TST"), (TrashKind::Team, &"TST2")]);
    assert!(
        s.read(|c| Ok(c.query_row(
            "SELECT emptied_at IS NOT NULL FROM projects WHERE id=?1",
            [p],
            |r| r.get::<_, bool>(0)
        )?))
        .unwrap()
    );
}

#[test]
fn a_shared_project_missing_from_the_list_stops_emptying() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = shared();
    d.projects.clear();
    d.issues[0].project = None;
    s.import(&owner_ctx(), d).unwrap();
    let teams = ["TST2", "TST"];
    for team in teams {
        trash(&b, TrashKind::Team, team);
    }
    let old = shown_teams(&b, &teams);
    // The clock can stand still across a put-back and another trip to the trash.
    for team in teams {
        common::bin::put_back(&b, TrashKind::Team, team);
    }
    s.import(&owner_ctx(), shared()).unwrap();
    for team in teams {
        trash(&b, TrashKind::Team, team);
    }
    let before = newest_event(&b);
    let why = s.empty_trash(&owner_ctx(), &old).unwrap_err().to_string();
    assert!(
        why.contains("project number 1")
            && !why.contains("Shared")
            && why.contains("Review Trash again"),
        "{why}"
    );
    assert_eq!(before, newest_event(&b));
    empty(&b, &[(TrashKind::Team, &"TST"), (TrashKind::Team, &"TST2")]);
}

#[test]
fn removed_labels_are_reported_once_on_issues_and_projects() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = with_project();
    d.labels[0].group = Some("Size".into());
    d.labels.push(LabelIn {
        theirs: "other".into(),
        name: "Tiny".into(),
        ..d.labels[0].clone()
    });
    s.import(&owner_ctx(), d.clone()).unwrap();
    let label = s
        .basics(CopyKind::Test)
        .unwrap()
        .labels
        .into_iter()
        .find(|l| l.name == "Small")
        .unwrap()
        .id;
    trash(&b, TrashKind::Label, label);
    empty(&b, &[(TrashKind::Label, &label)]);
    let left = s.basics(CopyKind::Test).unwrap().labels;
    assert_eq!(left.len(), 1);
    assert_eq!(left[0].group.as_deref(), Some("Size"));
    d.projects[0].labels = vec!["l".into()];
    d.projects[0].goal = "Later".into();
    d.issues[0].title = "Later".into();
    let r = s.import(&owner_ctx(), d.clone()).unwrap();
    assert_eq!((r.changed, r.warnings.len()), (2, 2), "{r:?}");
    assert!(s.view_issue(ID).unwrap().labels.is_empty());
    assert!(
        s.basics(CopyKind::Test).unwrap().projects[0]
            .labels
            .is_empty()
    );
    assert_eq!(s.import(&owner_ctx(), d.clone()).unwrap().notes.len(), 2);
    quiet_copy(&b, &d);
}

#[test]
fn a_claim_keeps_the_parent_until_the_work_ends() {
    let b = Bench::empty();
    let s = &b.store;
    s.import(&owner_ctx(), two_issues()).unwrap();
    let mut d = ties();
    d.relations.clear();
    let a = b.agent("agent-a", "one");
    for parent in [Some("j".to_owned()), None] {
        d.parents[0].parent = parent;
        s.claim(&a.ctx(), ID, false, &[]).unwrap();
        let before = s.view_issue(ID).unwrap().parent;
        let r = s.import(&owner_ctx(), d.clone()).unwrap();
        assert_eq!(r.changed, 0, "{r:?}");
        assert!(
            r.warnings
                .iter()
                .any(|w| w.contains(ID) && w.contains("claim")),
            "{r:?}"
        );
        assert_eq!(r.notes[0].effect, ImportEffect::KeptHere);
        assert_eq!(s.view_issue(ID).unwrap().parent, before);
        s.unclaim(&a.ctx(), ID, None).unwrap();
        assert_eq!(s.import(&owner_ctx(), d.clone()).unwrap().changed, 1);
        quiet_copy(&b, &d);
    }
}

#[test]
fn adding_or_restoring_a_team_requires_new_permission_for_folders() {
    let b = Bench::empty();
    let s = &b.store;
    s.import(&owner_ctx(), with_project()).unwrap();
    let project = s.view_issue(ID).unwrap().project;
    let (_dir, folder) = common::bin::pick_docs_folder(&b);
    let grant = |folder| {
        s.add_docs_folder(&owner_ctx(), folder, project, true, false)
            .unwrap()
    };
    let current = || s.docs_folders(&owner_ctx()).unwrap().remove(0);
    grant(&folder);
    let notices = s.open_asks().unwrap().len();
    s.import(&owner_ctx(), shared()).unwrap();
    assert!(!current().agents);
    assert_eq!(s.open_asks().unwrap().len(), notices + 1);
    trash(&b, TrashKind::Team, "TST");
    grant(&current());
    let at = common::newest_event(&b);
    common::bin::put_back(&b, TrashKind::Team, "TST");
    assert!(!current().agents);
    s.undo(&owner_ctx(), at + 1, None).unwrap();
}

#[test]
fn each_project_team_counts_once() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = shared();
    d.projects[0].teams = vec!["t".into(), "t".into(), "o".into(), "o".into()];
    let first = s.import(&owner_ctx(), d).unwrap();
    assert!(first.warnings.is_empty(), "{first:?}");
    quiet_copy(&b, &shared());
    assert_eq!(s.projects(&owner_ctx()).unwrap().len(), 2);
    trash(&b, TrashKind::Team, "TST");
    assert_eq!(s.projects(&owner_ctx()).unwrap()[0].team, "TST2");
    empty(&b, &[(TrashKind::Team, &"TST")]);
    assert_eq!(s.projects(&owner_ctx()).unwrap().len(), 1);
}

#[test]
fn undoing_a_team_return_keeps_the_project_with_a_remaining_team() {
    let b = Bench::empty();
    let s = &b.store;
    s.import(&owner_ctx(), shared()).unwrap();
    let p = s.view_issue(ID).unwrap().project.unwrap();
    trash(&b, TrashKind::Team, "TST2");
    trash(&b, TrashKind::Team, "TST");
    common::bin::put_back(&b, TrashKind::Team, "TST2");
    let answer = s.undo(&owner_ctx(), newest_event(&b), None).unwrap();
    assert!(!answer.message.contains("Shared"), "{answer:?}");
    let list = s.trashed().unwrap().items;
    let first = list.iter().find(|i| i.id == "TST").unwrap();
    assert_eq!(first.holds.project_leads, [(p, "TST2".into())]);
    empty(&b, &[(TrashKind::Team, &"TST2")]);
    common::bin::put_back(&b, TrashKind::Team, "TST");
    assert_eq!(s.view_issue(ID).unwrap().project, Some(p));
}

#[test]
fn the_lead_is_never_its_own_successor() {
    let b = Bench::empty();
    b.store.import(&owner_ctx(), with_project()).unwrap();
    // An earlier copy could store the lead twice.
    common::seed(
        &b,
        "import.batch",
        "INSERT INTO project_teams(project_id,team_id) SELECT id,team_id FROM projects",
    );
    trash(&b, TrashKind::Team, "TST");
    let item = &b.store.trashed().unwrap().items[0];
    assert_eq!(item.holds.projects, 1);
    assert!(item.holds.project_leads.is_empty());
}

#[test]
fn shared_projects_survive_until_every_team_is_chosen_from_a_fresh_list() {
    let order = random_bytes().unwrap();
    for count in [2, 3] {
        let b = Bench::empty();
        let s = &b.store;
        let mut d = shared();
        if count == 3 {
            d.teams.push(TeamIn {
                theirs: "third".into(),
                prefix: "TST3".into(),
                name: "Third".into(),
                highest: 0,
                estimates: None,
            });
            d.projects[0].teams.push("third".into());
        }
        d.projects.push(ProjectIn {
            theirs: "second".into(),
            name: "Another".into(),
            ..d.projects[0].clone()
        });
        s.import(&owner_ctx(), d.clone()).unwrap();
        let mut teams: Vec<_> = d.teams.iter().map(|t| t.prefix.as_str()).collect();
        for (i, &choice) in order.iter().enumerate().take(count).skip(1) {
            teams.swap(i, usize::from(choice) % (i + 1));
        }
        for team in &teams {
            trash(&b, TrashKind::Team, team);
            quiet_copy(&b, &d);
        }
        common::bin::put_back(&b, TrashKind::Team, teams[0]);
        quiet_copy(&b, &d);
        assert_eq!(s.projects(&owner_ctx()).unwrap().len(), 2);
        trash(&b, TrashKind::Team, teams[0]);
        let one = teams.remove(usize::from(order[count]) % count);
        let stale = shown_teams(&b, &teams);
        empty(&b, &[(TrashKind::Team, &one)]);
        quiet_copy(&b, &d);
        assert!(s.empty_trash(&owner_ctx(), &stale).is_err());
        let fresh = shown_teams(&b, &teams);
        assert_eq!(
            s.empty_trash(&owner_ctx(), &fresh).unwrap().removed as usize,
            teams.len()
        );
        quiet_copy(&b, &d);
        assert!(s.trashed().unwrap().items.is_empty());
    }
}

#[test]
fn a_duplicate_lead_from_an_earlier_copy_can_hand_on_a_project() {
    let b = Bench::empty();
    b.store.import(&owner_ctx(), shared()).unwrap();
    common::seed(
        &b,
        "import.batch",
        "INSERT INTO project_teams(project_id,team_id) SELECT id,team_id FROM projects",
    );
    trash(&b, TrashKind::Team, "TST");
    assert_eq!(b.store.projects(&owner_ctx()).unwrap()[0].team, "TST2");
}

#[test]
fn a_put_back_cannot_make_a_pre_handover_list_current_again() {
    let b = Bench::empty();
    let s = &b.store;
    s.import(&owner_ctx(), shared()).unwrap();
    trash(&b, TrashKind::Team, "TST2");
    trash(&b, TrashKind::Team, "TST");
    let old = shown_teams(&b, &["TST2"]);
    empty(&b, &[(TrashKind::Team, &"TST")]);
    common::bin::put_back(&b, TrashKind::Team, "TST2");
    trash(&b, TrashKind::Team, "TST2");
    assert!(s.empty_trash(&owner_ctx(), &old).is_err());
    empty(&b, &[(TrashKind::Team, &"TST2")]);
}

#[test]
fn a_removed_label_warns_once_while_a_project_waits_for_put_back() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = with_project();
    d.issues[0].project = None;
    d.issues[0].labels.clear();
    s.import(&owner_ctx(), d.clone()).unwrap();
    let x = s.basics(CopyKind::Test).unwrap();
    let (l, p) = (x.labels[0].id, x.projects[0].id);
    trash(&b, TrashKind::Label, l);
    empty(&b, &[(TrashKind::Label, &l)]);
    trash(&b, TrashKind::Project, p);
    let d = with_project();
    let r = s.import(&owner_ctx(), d.clone()).unwrap();
    assert_eq!(r.warnings.len(), 2, "{r:?}");
    quiet_copy(&b, &d);
    common::bin::put_back(&b, TrashKind::Project, p);
    // Refuse the project after the copy has already noted the removed label.
    common::seed(
        &b,
        "test",
        "CREATE TEMP TRIGGER refuse_project BEFORE UPDATE OF project_id ON issues
         BEGIN SELECT RAISE(ABORT, 'refused'); END;",
    );
    let failed = s.import(&owner_ctx(), d.clone()).unwrap();
    assert_eq!(failed.notes.len(), 1, "{failed:?}");
    assert!(failed.notes[0].left_out);
    common::seed(&b, "test", "DROP TRIGGER refuse_project");
    let r = s.import(&owner_ctx(), d.clone()).unwrap();
    assert!(r.warnings.is_empty(), "{r:?}");
    assert_eq!(s.view_issue(ID).unwrap().project, Some(p));
    quiet_copy(&b, &d);
}

#[test]
fn emptying_a_waiting_reference_does_not_change_the_copy() {
    for kind in [TrashKind::Label, TrashKind::Project] {
        for edited in [false, true] {
            for claimed in [false, true] {
                let b = Bench::empty();
                let s = &b.store;
                let mut d = with_project();
                d.issues[0].labels.clear();
                d.issues[0].project = None;
                s.import(&owner_ctx(), d.clone()).unwrap();
                let x = s.basics(CopyKind::Test).unwrap();
                let project = x.projects[0].id;
                let id = if kind == TrashKind::Label {
                    d.issues[0].labels.push("l".into());
                    d.projects[0].labels.push("l".into());
                    x.labels[0].id
                } else {
                    d.issues[0].project = Some("p".into());
                    project
                };
                trash(&b, kind, id);
                let first = s.import(&owner_ctx(), d.clone()).unwrap();
                assert!(
                    first.warnings.iter().any(|w| w.contains("Trash")),
                    "{first:?}"
                );
                if edited {
                    set(&b, ID, Field::Title, json!("Vanishingtitle"), json!("Here")).unwrap();
                    if kind == TrashKind::Label {
                        common::edits::change_it(
                            &b,
                            What::Project(project),
                            Field::Name,
                            json!("Shared"),
                            json!("Here"),
                        )
                        .unwrap();
                    }
                }
                if claimed {
                    let a = b.agent("agent-a", "one");
                    s.claim(&a.ctx(), ID, false, &[]).unwrap();
                }
                empty(&b, &[(kind, &id)]);
                assert!(waiting(&b, "issue").is_empty() && waiting(&b, "project").is_empty());
                quiet_copy(&b, &d);
                quiet_copy(&b, &d);
                let view = s.view_issue(ID).unwrap();
                assert_eq!(view.claim.is_some(), claimed);
                if edited {
                    assert_eq!(view.title, "Here");
                }
            }
        }
    }
}

#[test]
fn a_join_keeps_its_labels_through_a_copy_and_can_still_be_undone() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = two_issues();
    d.labels.push(LabelIn {
        theirs: "other".into(),
        name: "Tiny".into(),
        ..d.labels[0].clone()
    });
    d.issues[1].labels.push("other".into());
    s.import(&owner_ctx(), d.clone()).unwrap();
    let labels = s.basics(CopyKind::Test).unwrap().labels;
    let id = |name| labels.iter().find(|l| l.name == name).unwrap().id;
    let joined = s
        .join_labels(&owner_ctx(), id("Small"), id("Tiny"), None)
        .unwrap();
    quiet_copy(&b, &d);
    for issue in &mut d.issues {
        issue.title.push('!');
    }
    let answer = s.import(&owner_ctx(), d).unwrap();
    assert_eq!(answer.changed, 0, "{answer:?}");
    for issue in [ID, "TST-8"] {
        assert_eq!(s.view_issue(issue).unwrap().labels, ["Tiny"]);
        assert!(
            answer
                .warnings
                .iter()
                .any(|why| why.contains(issue) && why.contains("changed here")),
            "{answer:?}"
        );
    }
    let undone = common::asked::undo(&b, joined[0]).unwrap();
    assert!(
        !undone.message.contains("Small") && !undone.message.contains("Tiny"),
        "{undone:?}"
    );
    assert_eq!(s.view_issue(ID).unwrap().labels, ["Small"]);
    assert_eq!(s.view_issue("TST-8").unwrap().labels, ["Small", "Tiny"]);
}

#[test]
fn old_issues_are_not_work_done_today() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = batch();
    let mut issue = d.issues.remove(0);
    issue.aliases.clear();
    issue.created_at = s.now() - 30 * common::DAY;
    issue.updated_at = issue.created_at + 1000;
    d.links.clear();
    d.history.clear();
    d.comments.clear();
    d.statuses[0].kind = "done".into();
    for page in 0..40 {
        d.issues = (1..=50)
            .map(|offset| {
                let number = 50 * page + offset;
                IssueIn {
                    number,
                    theirs: format!("i{number}"),
                    ..issue.clone()
                }
            })
            .collect();
        let result = s.import(&owner_ctx(), d.clone()).unwrap();
        assert!(result.warnings.is_empty(), "{result:?}");
    }
    let now = s.now();
    let today = s.work_stats(now - common::DAY, now, None).unwrap();
    assert_eq!((today.opened.count, today.finished.count), (0, 0));
    assert!(today.agents.is_empty() && today.took.is_none() && today.waited.is_none());
    let all = s.work_stats(now - 31 * common::DAY, now, None).unwrap();
    assert_eq!((all.opened.count, all.finished.count), (2000, 2000));
    assert_eq!(
        s.read(
            |c| Ok(c.query_row("SELECT count(*) FROM token_answers", [], |r| r
                .get::<_, i64>(0))?)
        )
        .unwrap(),
        0
    );
}

#[test]
fn a_draft_keeps_its_starting_text_when_a_copy_changes_the_issue() {
    let b = loaded();
    let s = &b.store;
    let key = "draft.TST-7.title";
    let draft = json!({"from":"Vanishingtitle","text":"Mine"});
    common::keep(&b, key, draft.clone()).unwrap();
    let mut d = batch();
    d.issues[0].title = "There".into();
    let before = newest_event(&b);
    assert_eq!(s.import(&owner_ctx(), d).unwrap().changed, 1);
    assert!(
        s.changes_since(before)
            .unwrap()
            .parts
            .contains(&Part::Drafts)
    );
    assert_eq!(s.drafts().unwrap()[0].value, draft);
    assert!(
        set(
            &b,
            ID,
            Field::Title,
            draft["from"].clone(),
            draft["text"].clone()
        )
        .is_err()
    );
    assert_eq!(s.view_issue(ID).unwrap().title, "There");
}

#[test]
fn a_restart_finds_the_last_local_event_even_with_imported_history() {
    let b = loaded();
    let s = &b.store;
    let seen = newest_event(&b);
    let check = || {
        s.history_by(None, Some(seen + 1), 1, HistoryBy::Local)
            .unwrap()
    };
    assert_eq!(check().first().map(|l| l.event), Some(seen));
    b.clock.advance(-1000);
    s.comment(&owner_ctx(), ID, "Later").unwrap();
    assert_eq!(check()[0].event, seen);
}

#[test]
fn a_chat_mention_does_not_belong_to_the_imported_issue() {
    let b = loaded();
    let s = &b.store;
    let chat = s
        .chat_new(
            &owner_ctx(),
            &NewChat {
                place: ChatPlace::Account {
                    program: AiProgram::ALL[0],
                    account: None,
                },
                model: "model-a".into(),
            },
        )
        .unwrap();
    s.chat_say(&owner_ctx(), chat, ID, &[]).unwrap();
    let before = s.chat(chat, None).unwrap();
    trash(&b, TrashKind::Issue, ID);
    empty(&b, &[(TrashKind::Issue, &ID)]);
    assert_eq!(s.chat(chat, None).unwrap().said, before.said);
}

#[test]
fn waiting_for_an_answer_is_separate_from_work_on_an_imported_issue() {
    let b = loaded();
    let s = &b.store;
    let a = b.agent("agent-a", "one");
    let start = s.now();
    let ask = s.ask(&a.ctx(), common::question(ID)).unwrap();
    b.pass(3 * common::MINUTE);
    let mut d = batch();
    d.issues[0].title = "Updated".into();
    assert_eq!(s.import(&owner_ctx(), d).unwrap().changed, 1);
    assert!(s.view_issue(ID).unwrap().waiting);
    b.pass(2 * common::MINUTE);
    s.answer(&owner_ctx(), ask, "Yes").unwrap();
    b.pass(1);
    assert_eq!(
        s.work_stats(start, s.now(), None)
            .unwrap()
            .waited
            .unwrap()
            .half,
        5 * common::MINUTE
    );
    assert_eq!(
        s.spent(ID).unwrap(),
        Spent {
            ms: 0,
            counting: false
        }
    );
}

#[test]
fn joining_into_an_imported_label_marks_both_history_lines() {
    let b = loaded();
    let s = &b.store;
    let old = s
        .add_label_to_team(
            &owner_ctx(),
            NewLabel {
                team: Some("TST".into()),
                group: None,
                name: "Local".into(),
                color: None,
            },
        )
        .unwrap();
    let into = s
        .basics(CopyKind::Test)
        .unwrap()
        .labels
        .into_iter()
        .find(|l| l.name == "Small")
        .unwrap()
        .id;
    let events = s.join_labels(&owner_ctx(), old, into, None).unwrap();
    trash(&b, TrashKind::Label, into);
    let why = common::asked::undo(&b, events[0]).unwrap_err().to_string();
    common::bin::put_back(&b, TrashKind::Label, into);
    let undone = common::asked::undo(&b, events[0]).unwrap();
    let lines: Vec<_> = s
        .history(None, None, 20)
        .unwrap()
        .into_iter()
        .filter(|l| matches!(l.what.as_str(), "label.join" | "label.unjoin"))
        .collect();
    assert_eq!(lines.len(), 2);
    assert!(!why.contains("Small") && why.contains("Trash"), "{why}");
    assert!(lines.iter().all(|l| l.outside), "{lines:?}");
    assert!(!undone.message.contains("Small"), "{undone:?}");
}

#[test]
fn another_teams_imported_label_is_named_by_number_in_a_refusal() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = shared();
    d.labels.push(LabelIn {
        theirs: "other".into(),
        team: Some("o".into()),
        name: "Tiny".into(),
        ..Default::default()
    });
    s.import(&owner_ctx(), d).unwrap();
    let labels = s.basics(CopyKind::Test).unwrap().labels;
    let number = |name| labels.iter().find(|l| l.name == name).unwrap().id;
    let id = number("Tiny");
    let why = set(
        &b,
        ID,
        Field::Labels,
        json!(null),
        json!({"add":[id],"remove":[]}),
    )
    .unwrap_err()
    .to_string();
    let join = s.before_join(number("Small"), id).unwrap_err().to_string();
    assert!(
        !why.contains("Tiny")
            && why.contains("TST2")
            && !join.contains("Tiny")
            && !join.contains("Small"),
        "{why} {join}"
    );
    let target = s
        .add_label_to_team(
            &owner_ctx(),
            NewLabel {
                team: None,
                group: None,
                name: "Local".into(),
                color: None,
            },
        )
        .unwrap();
    let joined = s
        .join_labels(&owner_ctx(), number("Small"), target, None)
        .unwrap();
    let away = [ID.to_owned()];
    s.move_to_team(&owner_ctx(), &away, "TST2", &b.shown_all(&away))
        .unwrap();
    let why = common::asked::undo(&b, joined[0]).unwrap_err().to_string();
    assert!(
        why.contains("Move the issue back") && !why.contains("Small"),
        "{why}"
    );
}

#[test]
fn a_new_issue_can_retry_a_joined_label_after_undo() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = batch();
    d.labels.push(LabelIn {
        theirs: "new".into(),
        name: "Tiny".into(),
        ..d.labels[0].clone()
    });
    s.import(&owner_ctx(), d.clone()).unwrap();
    let labels = s.basics(CopyKind::Test).unwrap().labels;
    let number = |name| labels.iter().find(|l| l.name == name).unwrap().id;
    let step = s
        .join_labels(&owner_ctx(), number("Small"), number("Tiny"), None)
        .unwrap();
    let mut next = two_issues();
    next.issues.remove(0);
    next.issues.push(IssueIn {
        theirs: "k".into(),
        number: 9,
        ..next.issues[0].clone()
    });
    next.issues[0].labels.push("new".into());
    let answer = s.import(&owner_ctx(), next.clone()).unwrap();
    assert!(!answer.warnings.is_empty(), "{answer:?}");
    assert_eq!(s.view_issue("TST-8").unwrap().labels, ["Tiny"]);
    assert!(s.view_issue("TST-9").unwrap().labels.is_empty());
    quiet_copy(&b, &next);
    common::asked::undo(&b, step[0]).unwrap();
    assert_eq!(s.import(&owner_ctx(), next.clone()).unwrap().changed, 2);
    assert_eq!(s.view_issue("TST-8").unwrap().labels, ["Small", "Tiny"]);
    assert_eq!(s.view_issue("TST-9").unwrap().labels, ["Small"]);
    quiet_copy(&b, &next);
}

#[test]
fn a_copy_keeps_the_proof_choice_when_a_label_comes_back_by_undo() {
    let b = loaded();
    let s = &b.store;
    let name = "I want to see it";
    set(
        &b,
        ID,
        Field::Labels,
        json!(null),
        json!({"add":[name],"remove":[]}),
    )
    .unwrap();
    let label = s
        .basics(CopyKind::Test)
        .unwrap()
        .labels
        .into_iter()
        .find(|l| l.name == name)
        .unwrap();
    trash(&b, TrashKind::Label, label.id);
    let gone = newest_event(&b);
    set(&b, ID, Field::ProofLevel, json!("owner"), json!("agent")).unwrap();
    quiet_copy(&b, &batch());
    assert!(common::asked::undo(&b, gone).is_err());
    common::asked::undo_anyway(&b, gone).unwrap();
    quiet_copy(&b, &batch());
    let issue = s.view_issue(ID).unwrap();
    assert!(issue.labels.iter().any(|l| l == name));
    assert_eq!(issue.own_proof_level.as_deref(), Some("owner"));
}

#[test]
fn one_batch_names_the_other_issues_without_offering_undo() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = batch();
    for n in 8..57 {
        d.issues.push(IssueIn {
            theirs: format!("i{n}"),
            number: n,
            aliases: vec![],
            ..d.issues[0].clone()
        });
    }
    let result = s.import(&owner_ctx(), d.clone()).unwrap();
    assert!(result.warnings.is_empty(), "{result:?}");
    let event = newest_event(&b);
    assert_eq!(event, 1);
    for issue in [ID, "TST-56"] {
        let page = s.history(Some(issue), None, 1).unwrap();
        assert_eq!(page.len(), 1, "{issue}");
        let line = &page[0];
        assert_eq!(line.what, "import.batch");
        assert_eq!(line.event, event);
        assert_eq!(line.issue.as_deref(), Some(issue));
        assert_eq!(line.together, 49);
        assert_eq!(
            line.after,
            Some(format!("Imported {} records", result.changed))
        );
        assert!(!line.can_undo && !line.undone && !line.imported);
        assert_eq!(line.undone_by, None);
        let why = s
            .undo(&owner_ctx(), line.event, None)
            .unwrap_err()
            .to_string();
        assert_eq!(line.why_not.as_deref(), Some(why.as_str()));
        assert_eq!(
            s.history_by(Some(issue), None, 1, HistoryBy::Owner)
                .unwrap(),
            page
        );
        assert!(
            s.history_by(Some(issue), None, 1, HistoryBy::Agents)
                .unwrap()
                .is_empty()
        );
    }
    let all = s.history(None, None, 100).unwrap();
    assert_eq!(all.len(), 2);
    assert_eq!(all[0].together, 50);
    assert_eq!(all[1].together, 0);
    assert_eq!(all[1].undone_by, None);
    quiet_copy(&b, &d);
    d.issues[0].title = "Changed".into();
    d.issues[1].title = "two\nlines".into();
    s.import(&owner_ctx(), d).unwrap();
    let page = s.history(Some(ID), None, 5).unwrap();
    assert_eq!(page[0].together, 0);
    assert_eq!(page[1].together, 49);
    assert_eq!(s.history(Some("TST-8"), None, 5).unwrap().len(), 1);
}

#[test]
fn undo_on_an_imported_issue_names_who_took_a_local_change_back() {
    let b = loaded();
    let s = &b.store;
    let event = set(&b, ID, Field::Title, json!("Vanishingtitle"), json!("Here")).unwrap()[0];
    let line = || {
        s.history(Some(ID), None, 10)
            .unwrap()
            .into_iter()
            .find(|l| l.event == event)
            .unwrap()
    };
    assert!(line().can_undo);
    let back = common::asked::undo(&b, event).unwrap();
    assert_eq!(line().undone_by.as_deref(), Some("owner"));
    assert!(line().undone && !line().can_undo);
    common::asked::undo(&b, back.events[0]).unwrap();
    assert_eq!(line().undone_by, None);
    assert!(!line().undone);
}

#[test]
fn history_counts_each_affected_issue_once_even_without_past_lines() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = two_issues();
    d.history.clear();
    s.import(&owner_ctx(), d.clone()).unwrap();
    let first = newest_event(&b);
    let mut later = ties();
    later.comments = d.comments;
    later.comments[0].body = "Changed".into();
    s.import(&owner_ctx(), later.clone()).unwrap();
    let last = newest_event(&b);
    assert_eq!(last, first + 1);
    for issue in [ID, "TST-8"] {
        let page = s.history(Some(issue), None, 1).unwrap();
        assert_eq!(page.len(), 1);
        assert_eq!((page[0].event, page[0].together), (last, 1));
        assert_eq!(
            s.history(Some(issue), Some(last), 1).unwrap()[0].event,
            first
        );
    }
    quiet_copy(&b, &later);
    later.comments[0].body = "Again".into();
    s.import(&owner_ctx(), later).unwrap();
    assert_eq!(s.history(Some(ID), None, 1).unwrap()[0].together, 0);
    assert_eq!(s.history(Some("TST-8"), None, 1).unwrap()[0].event, last);
}

#[test]
fn the_history_names_one_record_and_the_imported_link() {
    let b = loaded();
    let s = &b.store;
    let raw = page("cycles", vec![("one", json!({"id":"one"}))]);
    s.keep_raw(&owner_ctx(), &raw).unwrap();
    let mut d = batch();
    d.links[0].title = "Changed".into();
    assert_eq!(s.import(&owner_ctx(), d).unwrap().changed, 1);
    let lines = s.history(None, None, 2).unwrap();
    assert_eq!(
        [lines[0].after.as_deref(), lines[1].after.as_deref()],
        [Some("Imported 1 record"), Some("Kept 1 record of cycles")]
    );

    trash(&b, TrashKind::Link, s.links(ID).unwrap()[0].id);
    s.undo(&owner_ctx(), newest_event(&b), None).unwrap();
    let lines = s.history(Some(ID), None, 2).unwrap();
    assert_eq!(lines[0].after.as_deref(), Some("Changed"));
    assert_eq!(lines[1].before.as_deref(), Some("Changed"));
    assert!(lines.iter().all(|line| line.outside));
    assert_eq!(lines[1].undone_by.as_deref(), Some("owner"));
}

#[test]
fn a_stuck_issue_is_not_finished_by_a_later_copy() {
    let b = loaded();
    let s = &b.store;
    s.stuck(&owner_ctx(), ID, Some("Waiting for help")).unwrap();
    let mut d = batch();
    d.statuses.push(StatusIn {
        theirs: "finished".into(),
        team: "t".into(),
        kind: "done".into(),
        name: "Finished".into(),
        position: 5,
    });
    d.issues[0].status = "finished".into();
    let r = s.import(&owner_ctx(), d).unwrap();
    let v = s.view_issue(ID).unwrap();
    assert!(
        v.finished_at.is_none() && r.warnings.iter().any(|w| w.contains(ID)),
        "{r:?}"
    );
    assert_eq!(v.stuck.as_deref(), Some("Waiting for help"));
    s.stuck(&owner_ctx(), ID, None).unwrap();
}

#[test]
fn a_relation_taken_away_here_stays_away() {
    let b = Bench::empty();
    let s = &b.store;
    s.import(&owner_ctx(), two_issues()).unwrap();
    let mut d = ties();
    d.parents.clear();
    s.import(&owner_ctx(), d.clone()).unwrap();
    s.unrelate(&owner_ctx(), ID, "blocks", "TST-8").unwrap();
    quiet_copy(&b, &d);
    d.relations[0].kind = "related".into();
    let r = s.import(&owner_ctx(), d).unwrap();
    assert!(s.view_issue(ID).unwrap().links.is_empty(), "{r:?}");
    assert_eq!(r.changed, 0);
    assert!(r.warnings.iter().any(|w| w.contains("relation")));
}

#[test]
fn a_proof_refusal_quotes_the_person_only_once() {
    let b = loaded();
    let s = &b.store;
    let (sha, _) = s.save_blob(&owner_ctx(), &b"contents"[..]).unwrap();
    let mut d = batch();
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
    let id = s.view_issue(ID).unwrap().attachments[0].id;
    let why = s
        .prove(
            &owner_ctx(),
            ID,
            None,
            "",
            Some(ProofFile { id, version: None }),
        )
        .unwrap_err()
        .to_string();
    assert!(
        why.ends_with("version 1 by \"agent-a\" (from outside)."),
        "{why}"
    );
}

#[test]
fn outside_areas_use_only_the_teams_own_spelling() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = batch();
    d.issues[0].area = Some("Outside".into());
    let r = s.import(&owner_ctx(), d.clone()).unwrap();
    assert!(s.areas(None).unwrap().is_empty(), "{r:?}");
    assert!(r.warnings.iter().any(|w| w.contains("area")));
    quiet_copy(&b, &d);
    let mut n = new_issue("Local");
    n.area = Some("Here".into());
    s.create_issue(&owner_ctx(), n, true).unwrap();
    d.issues[0].area = Some("HERE".into());
    s.import(&owner_ctx(), d).unwrap();
    assert_eq!(s.view_issue(ID).unwrap().area.as_deref(), Some("Here"));
}

#[test]
fn a_paused_project_keeps_its_mark_on_a_claim() {
    let b = Bench::empty();
    let mut d = with_project();
    d.projects[0].state = Some("paused".into());
    b.store.import(&owner_ctx(), d).unwrap();
    let a = b.agent("agent-a", "one");
    let reply = b.store.claim(&a.ctx(), ID, false, &[]).unwrap();
    assert_eq!(reply.paused_project.as_deref(), Some("Shared"));
    assert_eq!(json!(reply)["paused_project_outside"], true);
}

#[test]
fn a_moved_issue_is_found_under_its_source_and_keeps_its_team() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = shared();
    s.import(&owner_ctx(), d.clone()).unwrap();
    let away = [ID.to_owned()];
    s.move_to_team(&owner_ctx(), &away, "TST2", &b.shown_all(&away))
        .unwrap();
    assert_eq!(s.ours(LINEAR, "issue", "i", 2).unwrap(), Some(1));
    assert_eq!(s.ours("another", "issue", "i", 2).unwrap(), None);
    assert_eq!(s.ours(LINEAR, "status", "s", 2).unwrap(), None);
    d.issues[0].title = "Changed".into();
    let r = s.import(&owner_ctx(), d).unwrap();
    assert_eq!(s.view_issue(ID).unwrap().id, "TST2-1");
    assert!(r.warnings.iter().any(|w| w.contains("TST2-1")), "{r:?}");
}

#[test]
fn a_local_move_or_check_stays_when_the_issue_changes_there() {
    for check in [false, true] {
        let b = Bench::empty();
        let s = &b.store;
        let mut d = batch();
        d.issues[0].kind = Some("feature".into());
        s.import(&owner_ctx(), d.clone()).unwrap();
        if check {
            let a = b.agent("agent-a", "one");
            s.claim(&a.ctx(), ID, false, &[]).unwrap();
            s.done(&a.ctx(), ID, "Built it.").unwrap();
        } else {
            s.set_status(&owner_ctx(), ID, "progress").unwrap();
        }
        d.issues[0].title = "Changed".into();
        let r = s.import(&owner_ctx(), d).unwrap();
        let v = s.view_issue(ID).unwrap();
        assert_eq!(
            v.status_kind,
            if check { "needs_check" } else { "progress" }
        );
        assert!(
            v.claim.is_none() && r.warnings.iter().any(|w| w.contains(ID)),
            "{r:?}"
        );
    }
}

#[test]
fn an_undone_edit_still_counts_as_work_here() {
    let b = loaded();
    let event = set(&b, ID, Field::Title, json!("Vanishingtitle"), json!("Here")).unwrap()[0];
    common::asked::undo(&b, event).unwrap();
    let mut d = batch();
    d.issues[0].title = "There".into();
    let r = b.store.import(&owner_ctx(), d).unwrap();
    assert_eq!(b.store.view_issue(ID).unwrap().title, "Vanishingtitle");
    assert!(r.warnings.iter().any(|w| w.contains(ID)), "{r:?}");
}

#[test]
fn a_local_comment_edit_protects_only_the_comment() {
    let b = Bench::empty();
    let mut d = batch();
    d.comments[0].by = By::Owner;
    b.store.import(&owner_ctx(), d.clone()).unwrap();
    let s = &b.store;
    let id = s.view_issue(ID).unwrap().comments[0].id;
    common::edits::change_it(
        &b,
        What::Comment(id),
        Field::Body,
        json!("Vanishingcomment"),
        json!("Here"),
    )
    .unwrap();
    d.issues[0].title = "Updated".into();
    d.comments[0].body = "There".into();
    let r = s.import(&owner_ctx(), d).unwrap();
    let v = s.view_issue(ID).unwrap();
    assert_eq!(v.title, "Updated");
    assert_eq!(r.notes[0].effect, ImportEffect::KeptHere);
    assert_eq!(v.comments[0].body, "Here");
    assert!(r.warnings.iter().any(|w| w.contains("comment")), "{r:?}");
}

#[test]
fn a_comment_refusal_quotes_the_person_only_once() {
    let b = loaded();
    let id = b.store.view_issue(ID).unwrap().comments[0].id;
    let why = common::edits::change_it(
        &b,
        What::Comment(id),
        Field::Body,
        json!("Vanishingcomment"),
        json!("Here"),
    )
    .unwrap_err()
    .to_string();
    assert!(
        why.starts_with("\"agent-a\" (from outside) wrote that comment"),
        "{why}"
    );
}

#[test]
fn the_source_lookup_uses_the_import_index() {
    let b = loaded();
    let heard = common::listen_to_reading(&b);
    b.store.ours(LINEAR, "issue", "i", 1).unwrap();
    let queries = heard.lock().unwrap().clone();
    let steps: Vec<_> = queries
        .iter()
        .flat_map(|q| common::plan(&b, q, None))
        .collect();
    assert!(
        steps
            .iter()
            .any(|p| p.contains("imported_once") && p.contains("theirs=?"))
            && !steps.iter().any(|p| p.contains("TEMP B-TREE")),
        "{steps:?}"
    );
}

#[test]
fn a_changed_issue_waits_in_the_trash_until_put_back() {
    let b = loaded();
    let s = &b.store;
    trash(&b, TrashKind::Issue, ID);
    let mut d = batch();
    d.issues[0].title = "Changed".into();
    let r = s.import(&owner_ctx(), d.clone()).unwrap();
    assert_eq!(r.changed, 0);
    assert!(r.warnings.iter().any(|w| w.contains("Trash")), "{r:?}");
    common::bin::put_back(&b, TrashKind::Issue, ID);
    assert_eq!(s.view_issue(ID).unwrap().title, "Vanishingtitle");
    assert_eq!(s.import(&owner_ctx(), d).unwrap().changed, 1);
    assert_eq!(s.view_issue(ID).unwrap().title, "Changed");
}

#[test]
fn what_a_repeat_can_fill_in() {
    use common::bin::put_back;
    let mut failures = Vec::new();
    for missing in ["nothing", "area", "label", "project", "relation"] {
        for here in ["nothing", "trash", "put back", "join", "edit", "claim"] {
            for changed in [false, true] {
                let b = Bench::empty();
                let s = &b.store;
                let mut seed = two_issues();
                seed.projects = with_project().projects;
                for name in ["Extra", "Joined"] {
                    seed.labels.push(LabelIn {
                        theirs: name.into(),
                        name: name.into(),
                        ..seed.labels[0].clone()
                    });
                }
                s.import(&owner_ctx(), seed).unwrap();
                let basics = s.basics(CopyKind::Test).unwrap();
                let label = |name| basics.labels.iter().find(|l| l.name == name).unwrap().id;
                let project = basics.projects[0].id;
                let mut d = Batch {
                    source: LINEAR.into(),
                    issues: with_project().issues,
                    ..Default::default()
                };
                let area = || {
                    let mut n = new_issue("Local");
                    n.area = Some("Here".into());
                    s.create_issue(&owner_ctx(), n, true).unwrap()
                };
                let mut local = None;
                match missing {
                    "nothing" | "area" => {
                        d.issues[0].area = Some("HERE".into());
                        if missing == "nothing" {
                            local = Some(area());
                        }
                    }
                    "label" => {
                        trash(&b, TrashKind::Label, label("Extra"));
                        d.issues[0].labels.push("Extra".into());
                    }
                    "project" => trash(&b, TrashKind::Project, project),
                    _ => {
                        trash(&b, TrashKind::Issue, "TST-8");
                        d.relations = ties().relations;
                    }
                }
                let first = s.import(&owner_ctx(), d.clone()).unwrap();
                assert_eq!(
                    (first.changed, first.warnings.len()),
                    (1, usize::from(missing != "nothing")),
                    "{missing}: {first:?}"
                );
                match here {
                    "trash" => {
                        if let Some(id) = local {
                            trash(&b, TrashKind::Issue, id);
                        } else if missing == "area" {
                            // Isolate the link. Trashing a whole project normally hides its issues too.
                            common::seed(&b, "seed", "UPDATE projects SET trashed_at=1");
                        } else {
                            trash(&b, TrashKind::Label, label("Small"));
                        }
                    }
                    "put back" => match missing {
                        "area" => {
                            area();
                        }
                        "label" => put_back(&b, TrashKind::Label, label("Extra")),
                        "project" => put_back(&b, TrashKind::Project, project),
                        "relation" => put_back(&b, TrashKind::Issue, "TST-8"),
                        _ => {
                            trash(&b, TrashKind::Project, project);
                            put_back(&b, TrashKind::Project, project);
                        }
                    },
                    "join" => {
                        s.join_labels(&owner_ctx(), label("Small"), label("Joined"), None)
                            .unwrap();
                    }
                    "edit" => {
                        set(&b, ID, Field::Title, json!("Vanishingtitle"), json!("Here")).unwrap();
                    }
                    "claim" => {
                        let a = b.agent("agent-a", "one");
                        s.claim(&a.ctx(), ID, false, &[]).unwrap();
                    }
                    _ => {}
                }
                if changed {
                    d.issues[0].title = "There".into();
                }
                let before = newest_event(&b);
                let result = s.import(&owner_ctx(), d).unwrap();
                let v = s.view_issue(ID).unwrap();
                let kept = matches!(here, "edit" | "claim" | "join");
                let update = changed && !kept;
                let back = here == "put back";
                let filled = back && missing != "nothing";
                let changes = usize::from(update || filled)
                    + usize::from(update && back && missing == "relation");
                let warning = if !changed {
                    None
                } else if here == "claim" {
                    Some("claim")
                } else if kept {
                    Some("changed here")
                } else if missing == "nothing" && here == "trash" {
                    Some("area")
                } else if !back && matches!(missing, "area" | "label" | "project") {
                    Some(missing)
                } else {
                    None
                };
                let title = if update {
                    "There"
                } else if here == "edit" {
                    "Here"
                } else {
                    "Vanishingtitle"
                };
                let area = (missing == "nothing" && !(update && here == "trash")
                    || missing == "area" && back)
                    .then_some("Here");
                let mut labels = vec![if here == "join" { "Joined" } else { "Small" }];
                if missing == "label" && back {
                    labels.insert(0, "Extra");
                }
                if matches!(missing, "label" | "project" | "relation") && here == "trash" {
                    labels.clear();
                }
                if result.changed != changes
                    || result.warnings.len() != usize::from(warning.is_some())
                    || warning.is_some_and(|w| !result.warnings.iter().any(|line| line.contains(w)))
                    || (before == newest_event(&b)) != (changes == 0)
                    || v.title != title
                    || v.area.as_deref() != area
                    || v.labels != labels
                    || v.project != (missing != "project" || back).then_some(project)
                    || v.claim.is_some() != (here == "claim")
                    || v.links.iter().any(|link| link.kind == "blocks")
                        != (missing == "relation" && back)
                {
                    failures.push(format!(
                        "{missing}/{here}/{changed}: {result:?}, {:?}, {:?}, {:?}, {:?}",
                        v.title, v.area, v.labels, v.project
                    ));
                }
            }
        }
    }
    assert!(failures.is_empty(), "{}", failures.join("\n"));
}

#[test]
fn filling_a_gap_leaves_the_rest_of_the_record_alone() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = with_project();
    d.issues[0].owners.push(By::Person("user:1".into()));
    d.issues[0].area = Some("HERE".into());
    s.import(&owner_ctx(), d.clone()).unwrap();
    let mut n = new_issue("Local");
    n.area = Some("Here".into());
    s.create_issue(&owner_ctx(), n, true).unwrap();
    let project = s.view_issue(ID).unwrap().project.unwrap();
    trash(&b, TrashKind::Project, project);
    quiet_copy(&b, &d);
    common::bin::put_back(&b, TrashKind::Project, project);
    let result = s.import(&owner_ctx(), d.clone()).unwrap();
    assert_eq!((result.changed, result.warnings.len()), (1, 0));
    let v = s.view_issue(ID).unwrap();
    assert_eq!(v.project, Some(project));
    assert_eq!(v.area.as_deref(), Some("Here"));
    quiet_copy(&b, &d);
}

#[test]
fn an_area_retry_does_not_rewrite_an_assignment() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = batch();
    d.issues[0].owners.push(By::Person("user:1".into()));
    d.issues[0].area = Some("HERE".into());
    s.import(&owner_ctx(), d.clone()).unwrap();
    assert_eq!(
        s.read(|c| Ok(c.query_row(
            "SELECT length(hash) FROM imported_ids WHERE kind='issue'",
            [],
            |r| r.get::<_, i64>(0)
        )?))
        .unwrap(),
        32
    );
    let assignment = || {
        s.history(Some(ID), None, 20)
            .unwrap()
            .into_iter()
            .find(|l| l.what == "assigned")
            .unwrap()
            .event
    };
    let before = assignment();
    let mut n = new_issue("Local");
    n.area = Some("Here".into());
    s.create_issue(&owner_ctx(), n, true).unwrap();
    assert_eq!(s.import(&owner_ctx(), d).unwrap().changed, 1);
    assert_eq!(assignment(), before);
}

fn waiting(b: &Bench, kind: &str) -> Vec<serde_json::Value> {
    b.store
        .read(|c| {
            let mut q =
                c.prepare("SELECT parts FROM import_waiting WHERE kind=?1 ORDER BY theirs")?;
            let rows = q.query_map([kind], |r| r.get::<_, String>(0))?;
            rows.map(|row| Ok(serde_json::from_str(&row?)?)).collect()
        })
        .unwrap()
}

fn waiting_labels(b: &Bench, pick_one: bool) -> (Batch, i64, i64) {
    let mut d = with_project();
    d.issues[0].labels.clear();
    d.labels[0].group = Some("Size".into());
    d.labels[0].pick_one = pick_one;
    d.labels.push(LabelIn {
        theirs: "m".into(),
        name: "Large".into(),
        ..d.labels[0].clone()
    });
    b.store.import(&owner_ctx(), d.clone()).unwrap();
    let labels = b.store.basics(CopyKind::Test).unwrap().labels;
    let number = |name| labels.iter().find(|l| l.name == name).unwrap().id;
    let (small, large) = (number("Small"), number("Large"));
    trash(b, TrashKind::Label, small);
    d.issues[0].labels = vec!["l".into(), "m".into()];
    d.projects[0].labels = d.issues[0].labels.clone();
    let r = b.store.import(&owner_ctx(), d.clone()).unwrap();
    assert_eq!((r.changed, r.warnings.len()), (2, 2), "{r:?}");
    common::bin::put_back(b, TrashKind::Label, small);
    (d, small, large)
}

#[test]
fn a_returned_label_gets_one_try_when_the_group_is_full() {
    let b = Bench::empty();
    let (d, _, large) = waiting_labels(&b, true);
    let r = b.store.import(&owner_ctx(), d.clone()).unwrap();
    assert_eq!((r.changed, r.warnings.len()), (0, 2), "{r:?}");
    for said in &r.warnings {
        assert!(said.contains("another label of its group"), "{said}");
    }
    assert!(waiting(&b, "issue").is_empty() && waiting(&b, "project").is_empty());
    trash(&b, TrashKind::Label, large);
    quiet_copy(&b, &d);
    common::bin::put_back(&b, TrashKind::Label, large);
}

#[test]
fn a_returned_label_leaves_room_for_one_still_in_the_trash() {
    let b = Bench::empty();
    let (d, _, large) = waiting_labels(&b, true);
    trash(&b, TrashKind::Label, large);
    let r = b.store.import(&owner_ctx(), d.clone()).unwrap();
    assert_eq!((r.changed, r.warnings.len()), (0, 2), "{r:?}");
    common::bin::put_back(&b, TrashKind::Label, large);
    assert_eq!(
        b.store.basics(CopyKind::Test).unwrap().projects[0].labels,
        [large]
    );
    assert_eq!(b.store.view_issue(ID).unwrap().labels.len(), 1);
    quiet_copy(&b, &d);
}

#[test]
fn an_import_cannot_take_a_trashed_labels_place_on_a_changed_copy() {
    for pick_one in [true, false] {
        let b = Bench::empty();
        let (mut d, small, large) = waiting_labels(&b, pick_one);
        trash(&b, TrashKind::Label, large);
        if !pick_one {
            common::edits::change_it(
                &b,
                What::Label(small),
                Field::PickOne,
                json!(false),
                json!(true),
            )
            .unwrap();
        }
        d.issues[0].title = "Later".into();
        d.projects[0].goal = "Later".into();
        d.projects[0].labels.reverse();
        let r = b.store.import(&owner_ctx(), d.clone()).unwrap();
        common::bin::put_back(&b, TrashKind::Label, large);
        assert!(waiting(&b, "issue").is_empty() && waiting(&b, "project").is_empty());
        assert_eq!((r.changed, r.warnings.len()), (2, 2), "{r:?}");
        assert_eq!(b.store.view_issue(ID).unwrap().title, "Later");
        quiet_copy(&b, &d);
    }
}

#[test]
fn a_returned_project_that_left_the_team_stops_waiting() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = shared();
    d.issues[0].project = None;
    s.import(&owner_ctx(), d.clone()).unwrap();
    let p = s.basics(CopyKind::Test).unwrap().projects[0].id;
    trash(&b, TrashKind::Project, p);
    d.issues[0].project = Some("p".into());
    assert_eq!(s.import(&owner_ctx(), d.clone()).unwrap().warnings.len(), 1);
    common::bin::put_back(&b, TrashKind::Project, p);
    d.projects[0].teams = vec!["o".into()];
    let r = s.import(&owner_ctx(), d.clone()).unwrap();
    assert_eq!((r.changed, r.warnings.len()), (1, 1), "{r:?}");
    assert!(r.warnings[0].contains("isn't a project of that team"));
    assert!(waiting(&b, "issue").is_empty());
    d.projects[0].teams.push("t".into());
    assert_eq!(s.import(&owner_ctx(), d).unwrap().changed, 1);
    assert_eq!(s.view_issue(ID).unwrap().project, None);
}

#[test]
fn emptying_prunes_only_the_missing_parts_that_went() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = with_project();
    d.issues[0].labels.clear();
    d.issues[0].project = None;
    s.import(&owner_ctx(), d).unwrap();
    let x = s.basics(CopyKind::Test).unwrap();
    let (l, p) = (x.labels[0].id, x.projects[0].id);
    trash(&b, TrashKind::Label, l);
    trash(&b, TrashKind::Project, p);
    let mut d = with_project();
    d.issues[0].area = Some("Unknown".into());
    s.import(&owner_ctx(), d).unwrap();
    assert_eq!(
        waiting(&b, "issue"),
        [json!({"area":true,"labels":[l],"project":p})]
    );
    empty(&b, &[(TrashKind::Label, &l)]);
    assert_eq!(
        waiting(&b, "issue"),
        [json!({"area":true,"labels":[],"project":p})]
    );
    empty(&b, &[(TrashKind::Project, &p)]);
    assert_eq!(
        waiting(&b, "issue"),
        [json!({"area":true,"labels":[],"project":null})]
    );
    trash(&b, TrashKind::Issue, ID);
    empty(&b, &[(TrashKind::Issue, &ID)]);
    assert!(waiting(&b, "issue").is_empty());
}

#[test]
fn emptying_forgets_waiting_issues_and_projects_with_their_team() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = with_project();
    d.issues[0].labels.clear();
    s.import(&owner_ctx(), d.clone()).unwrap();
    let l = s.basics(CopyKind::Test).unwrap().labels[0].id;
    trash(&b, TrashKind::Label, l);
    d.projects[0].labels = vec!["l".into()];
    d.issues[0].area = Some("Unknown".into());
    s.import(&owner_ctx(), d).unwrap();
    common::bin::put_back(&b, TrashKind::Label, l);
    assert_eq!(
        (waiting(&b, "issue").len(), waiting(&b, "project").len()),
        (1, 1)
    );
    trash(&b, TrashKind::Team, "TST");
    empty(&b, &[(TrashKind::Team, &"TST")]);
    assert!(waiting(&b, "issue").is_empty() && waiting(&b, "project").is_empty());
}

#[test]
fn each_refused_copy_gives_one_reason_and_keeps_the_local_edit() {
    let b = loaded();
    set(&b, ID, Field::Title, json!("Vanishingtitle"), json!("Here")).unwrap();
    let mut d = batch();
    let before = newest_event(&b);
    for title in ["First", "First", "Second"] {
        d.issues[0].title = title.into();
        let r = b.store.import(&owner_ctx(), d.clone()).unwrap();
        assert_eq!((r.changed, r.warnings.len()), (0, 1));
        assert!(r.warnings[0].contains("changed here"));
        assert_eq!(newest_event(&b), before);
        assert_eq!(b.store.view_issue(ID).unwrap().title, "Here");
    }
}

/// An issue that waits for a label and a project from the trash, with both back again. What is
/// done in between comes first.
fn both_are_back(b: &Bench, mut meanwhile: impl FnMut(&Batch)) -> (Batch, i64, i64) {
    let s = &b.store;
    let mut d = with_project();
    d.issues[0].labels.clear();
    d.issues[0].project = None;
    s.import(&owner_ctx(), d).unwrap();
    let x = s.basics(CopyKind::Test).unwrap();
    let (label, project) = (x.labels[0].id, x.projects[0].id);
    trash(b, TrashKind::Label, label);
    trash(b, TrashKind::Project, project);
    let d = with_project();
    s.import(&owner_ctx(), d.clone()).unwrap();
    meanwhile(&d);
    common::bin::put_back(b, TrashKind::Label, label);
    common::bin::put_back(b, TrashKind::Project, project);
    (d, label, project)
}

#[test]
fn what_comes_back_while_an_agent_has_the_issue_waits_until_the_issue_is_free() {
    // What the agent did with it: only let it go, or worked on it, which changes more.
    for how in ["let go", "edited", "done"] {
        let b = Bench::empty();
        let s = &b.store;
        let a = b.agent("agent-a", "one");
        let (d, label, project) = both_are_back(&b, |_| {
            s.claim(&a.ctx(), ID, false, &[]).unwrap();
        });
        let both = [json!({"area":false,"labels":[label],"project":project})];
        for _ in 0..2 {
            assert_eq!(quiet_copy(&b, &d).notes[0].effect, ImportEffect::KeptHere);
            assert_eq!(waiting(&b, "issue"), both);
        }
        assert!(s.view_issue(ID).unwrap().labels.is_empty());
        if how == "edited" {
            let new_title = nonlinear_core::Change {
                field: Field::Title,
                from: json!("Vanishingtitle"),
                to: json!("What it is about"),
            };
            let edit = nonlinear_core::Edit {
                what: What::Issue(ID.into()),
                changes: vec![new_title],
            };
            s.edit(&a.ctx(), &[edit]).unwrap();
        }
        if how != "done" {
            s.unclaim(&a.ctx(), ID, None).unwrap();
        } else {
            s.done(&a.ctx(), ID, "Built it.").unwrap();
        }
        let r = s.import(&owner_ctx(), d.clone()).unwrap();
        assert_eq!((r.changed, r.warnings.len()), (1, 0), "{how}: {r:?}");
        let v = s.view_issue(ID).unwrap();
        assert_eq!((v.labels.len(), v.project), (1, Some(project)), "{how}");
        assert!(waiting(&b, "issue").is_empty());
        quiet_copy(&b, &d);
    }
}

#[test]
fn what_comes_back_is_left_out_with_a_word_if_somebody_has_decided_it_here() {
    // What was changed here and by whom, and whether the label and the project come.
    for (what, by_agent, comes) in [
        ("title", false, [false, false]),
        ("status", false, [true, true]),
        ("labels", true, [false, true]),
        ("project", true, [true, false]),
        ("labels", false, [false, false]),
    ] {
        let b = Bench::empty();
        let s = &b.store;
        let mut other = None;
        let a = b.agent("agent-a", "one");
        let who = || if by_agent { a.ctx() } else { owner_ctx() };
        let (d, label, project) = both_are_back(&b, |_| {
            if by_agent {
                s.claim(&who(), ID, false, &[]).unwrap();
            }
            match what {
                "title" => {
                    set(&b, ID, Field::Title, json!("Vanishingtitle"), json!("Here")).unwrap();
                }
                "status" => s.set_status(&who(), ID, "backlog").unwrap(),
                "labels" => {
                    s.add_label(&who(), ID, "Another").unwrap();
                }
                _ => {
                    let new = common::edits::new_project("Another");
                    let new = s.add_project(&owner_ctx(), new).unwrap();
                    let into = nonlinear_core::Change {
                        field: Field::Project,
                        from: json!(null),
                        to: json!(new),
                    };
                    let edit = nonlinear_core::Edit {
                        what: What::Issue(ID.into()),
                        changes: vec![into],
                    };
                    s.edit(&who(), &[edit]).unwrap();
                    other = Some(new);
                }
            }
            if by_agent {
                s.unclaim(&who(), ID, None).unwrap();
            }
        });
        let r = s.import(&owner_ctx(), d.clone()).unwrap();
        let out = comes.iter().filter(|comes| !**comes).count();
        assert_eq!(r.warnings.len(), out, "{what}: {r:?}");
        for (thing, comes) in [
            (format!("Label number {label}"), comes[0]),
            (format!("Project number {project}"), comes[1]),
        ] {
            let said = r.warnings.iter().find(|w| w.starts_with(&thing));
            assert_eq!(said.is_none(), comes, "{what}: {r:?}");
            assert!(
                said.is_none_or(|said| said.contains(ID)
                    && said.contains("changed here")
                    && said.contains("Add it manually")),
                "{said:?}"
            );
        }
        let v = s.view_issue(ID).unwrap();
        assert_eq!(v.labels.contains(&"Small".to_owned()), comes[0], "{what}");
        assert_eq!(v.project, if comes[1] { Some(project) } else { other });
        // Said once.
        assert!(waiting(&b, "issue").is_empty());
        quiet_copy(&b, &d);
    }
}

#[test]
fn nothing_is_said_of_what_the_owner_has_put_there_meanwhile() {
    let b = Bench::empty();
    let s = &b.store;
    let (d, _, project) = both_are_back(&b, |_| {});
    s.add_label(&owner_ctx(), ID, "Small").unwrap();
    set(&b, ID, Field::Project, json!(null), json!(project)).unwrap();
    let r = s.import(&owner_ctx(), d.clone()).unwrap();
    assert_eq!((r.changed, r.warnings.len()), (0, 0), "{r:?}");
    quiet_copy(&b, &d);
    assert!(waiting(&b, "issue").is_empty());
    let v = s.view_issue(ID).unwrap();
    assert_eq!((v.labels.len(), v.project), (1, Some(project)));
}

#[test]
fn a_group_rule_on_an_unworn_label_applies_to_the_first_import() {
    for team in [None, Some("t".to_owned())] {
        let b = Bench::empty();
        let mut d = with_project();
        d.labels[0].group = Some("Size".into());
        d.labels.push(LabelIn {
            theirs: "m".into(),
            name: "Large".into(),
            ..d.labels[0].clone()
        });
        d.labels.push(LabelIn {
            theirs: "other".into(),
            name: "Other".into(),
            group: Some("SIZE".into()),
            team,
            pick_one: true,
            ..Default::default()
        });
        d.issues[0].project = None;
        d.issues[0].labels.push("m".into());
        d.projects[0].labels = d.issues[0].labels.clone();
        let r = b.store.import(&owner_ctx(), d).unwrap();
        assert_eq!(
            r.warnings
                .iter()
                .filter(|w| w.contains("one label"))
                .count(),
            2,
            "{r:?}"
        );
        assert!(b.store.view_issue(ID).is_err());
        assert!(b.store.basics(CopyKind::Test).unwrap().projects.is_empty());
    }
}

#[test]
fn a_group_rule_for_every_team_keeps_a_hidden_labels_place() {
    let b = Bench::empty();
    let (mut d, _, large) = waiting_labels(&b, false);
    trash(&b, TrashKind::Label, large);
    let all = b
        .store
        .add_label_to_team(
            &owner_ctx(),
            NewLabel {
                team: None,
                group: Some("Size".into()),
                name: "Other".into(),
                color: None,
            },
        )
        .unwrap();
    common::edits::change_it(
        &b,
        What::Label(all),
        Field::PickOne,
        json!(false),
        json!(true),
    )
    .unwrap();
    d.issues[0].title = "Later".into();
    d.projects[0].goal = "Later".into();
    d.projects[0].labels.reverse();
    let r = b.store.import(&owner_ctx(), d.clone()).unwrap();
    common::bin::put_back(&b, TrashKind::Label, large);
    assert_eq!((r.changed, r.warnings.len()), (2, 2), "{r:?}");
    assert_eq!(b.store.view_issue(ID).unwrap().labels.len(), 1);
    assert_eq!(
        b.store.basics(CopyKind::Test).unwrap().projects[0].labels,
        [large]
    );
    quiet_copy(&b, &d);
}

#[test]
fn a_trashed_labels_old_rule_cannot_keep_out_a_second_label() {
    let b = Bench::empty();
    let (mut d, small, large) = waiting_labels(&b, true);
    trash(&b, TrashKind::Label, large);
    common::edits::change_it(
        &b,
        What::Label(small),
        Field::PickOne,
        json!(true),
        json!(false),
    )
    .unwrap();
    d.issues[0].title = "Later".into();
    d.projects[0].goal = "Later".into();
    let r = b.store.import(&owner_ctx(), d.clone()).unwrap();
    assert_eq!((r.changed, r.warnings.len()), (2, 0), "{r:?}");
    common::bin::put_back(&b, TrashKind::Label, large);
    assert_eq!(b.store.view_issue(ID).unwrap().labels.len(), 2);
    assert_eq!(
        b.store.basics(CopyKind::Test).unwrap().projects[0]
            .labels
            .len(),
        2
    );
    quiet_copy(&b, &d);
}

#[test]
fn a_label_waits_for_its_team_to_come_back() {
    let b = Bench::empty();
    let (d, small, large) = waiting_labels(&b, false);
    trash(&b, TrashKind::Team, "TST");
    quiet_copy(&b, &d);
    for kind in ["issue", "project"] {
        assert_eq!(waiting(&b, kind)[0]["labels"], json!([small]));
    }
    common::bin::put_back(&b, TrashKind::Team, "TST");
    let r = b.store.import(&owner_ctx(), d.clone()).unwrap();
    assert_eq!((r.changed, r.warnings.len()), (2, 0), "{r:?}");
    assert_eq!(b.store.view_issue(ID).unwrap().labels.len(), 2);
    let worn = &b.store.basics(CopyKind::Test).unwrap().projects[0].labels;
    assert!(worn.contains(&large) && worn.contains(&small));
    quiet_copy(&b, &d);
}

#[test]
fn a_local_edit_or_move_keeps_a_waiting_area_from_being_applied() {
    for moved in [false, true] {
        let b = Bench::empty();
        let s = &b.store;
        let mut d = shared();
        d.issues[0].area = Some("Here".into());
        s.import(&owner_ctx(), d.clone()).unwrap();
        if moved {
            let away = [ID.to_owned()];
            s.move_to_team(&owner_ctx(), &away, "TST2", &b.shown_all(&away))
                .unwrap();
        } else {
            set(
                &b,
                ID,
                Field::Title,
                json!("Vanishingtitle"),
                json!("Local"),
            )
            .unwrap();
        }
        let mut n = new_issue("Local area");
        n.area = Some("Here".into());
        s.create_issue(&owner_ctx(), n, true).unwrap();
        assert_eq!(quiet_copy(&b, &d).notes[0].effect, ImportEffect::KeptHere);
        assert_eq!(s.view_issue(ID).unwrap().area, None);
        assert_eq!(waiting(&b, "issue")[0]["area"], true);
    }
}

#[test]
fn emptying_clears_cycle_and_nested_documents_project_labels_and_hanging_raw() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = with_project();
    d.labels.push(LabelIn {
        theirs: "pl".into(),
        team: None,
        group: None,
        name: "Plabel".into(),
        color: None,
        pick_one: false,
    });
    s.import(&owner_ctx(), d).unwrap();
    let project_label = s
        .basics(CopyKind::Test)
        .unwrap()
        .labels
        .into_iter()
        .find(|l| l.name == "Plabel")
        .unwrap()
        .id;
    let comment_id = s.view_issue(ID).unwrap().comments[0].id;
    let link_id = s.links(ID).unwrap()[0].id;

    let pl_page = page(
        "project labels",
        vec![("pl", json!({"id":"pl","name":"Plabel"}))],
    );
    let need_comment = page(
        "customer needs",
        vec![(
            "nc",
            json!({"id":"nc","comment":{"id":"c"},"body":"From comment"}),
        )],
    );
    let need_link = page(
        "customer needs",
        vec![(
            "nl",
            json!({"id":"nl","attachment":{"id":"a"},"body":"From link"}),
        )],
    );
    let cycle_page = page(
        "cycles",
        vec![("cyc", json!({"id":"cyc","team":{"id":"t"}}))],
    );
    let docs_page = page(
        "documents",
        vec![
            (
                "doc1",
                json!({"id":"doc1","cycle":{"id":"cyc"},"documentContentId":"dc1"}),
            ),
            (
                "doc2",
                json!({"id":"doc2","parentDocument":{"id":"doc1"},"documentContentId":"dc2"}),
            ),
        ],
    );
    let doc_comments = page(
        "comments",
        vec![
            ("c1", json!({"id":"c1","documentContentId":"dc1"})),
            ("c2", json!({"id":"c2","documentContentId":"dc2"})),
        ],
    );
    let milestone_page = page(
        "milestones",
        vec![("m1", json!({"id":"m1","project":{"id":"p"}}))],
    );
    let prel_page = page(
        "project relations",
        vec![(
            "pr1",
            json!({"id":"pr1","relatedProjectMilestone":{"id":"m1"}}),
        )],
    );
    for p in [
        &pl_page,
        &need_comment,
        &need_link,
        &cycle_page,
        &docs_page,
        &doc_comments,
        &milestone_page,
        &prel_page,
    ] {
        s.keep_raw(&owner_ctx(), p).unwrap();
    }

    // Emptying a workspace project label removes its "project labels" raw row.
    trash(&b, TrashKind::Label, project_label);
    empty(&b, &[(TrashKind::Label, &project_label)]);
    assert!(
        s.raw(LINEAR, "project labels").unwrap().is_empty(),
        "project label stayed in import_raw"
    );
    assert_eq!(s.keep_raw(&owner_ctx(), &pl_page).unwrap(), 1);

    // Emptying a single comment or link takes only what points there out of a customer's request.
    trash(&b, TrashKind::Comment, comment_id);
    trash(&b, TrashKind::Link, link_id);
    empty(
        &b,
        &[
            (TrashKind::Comment, &comment_id),
            (TrashKind::Link, &link_id),
        ],
    );
    let points = |key: &str| {
        let needs = s.raw(LINEAR, "customer needs").unwrap();
        assert_eq!(needs.len(), 2, "a request that somebody typed went");
        needs.iter().any(|(_, need)| need[key]["id"].is_string())
    };
    assert!(!points("comment") && !points("attachment"));
    assert_eq!(s.keep_raw(&owner_ctx(), &need_comment).unwrap(), 0);
    assert_eq!(s.keep_raw(&owner_ctx(), &need_link).unwrap(), 0);
    assert!(!points("comment") && !points("attachment"));

    // Emptying the project drops its milestone and project relations pointing to that milestone.
    let project_id = s.view_issue(ID).unwrap().project.unwrap();
    trash(&b, TrashKind::Project, project_id);
    empty(&b, &[(TrashKind::Project, &project_id)]);
    assert!(
        s.raw(LINEAR, "project relations").unwrap().is_empty(),
        "project relation by milestone stayed"
    );
    assert_eq!(s.keep_raw(&owner_ctx(), &prel_page).unwrap(), 1);

    // Emptying the team drops its cycles, cycle documents, nested documents, and their comments.
    trash(&b, TrashKind::Team, "TST");
    empty(&b, &[(TrashKind::Team, &"TST")]);
    assert!(s.raw(LINEAR, "cycles").unwrap().is_empty());
    assert!(
        s.raw(LINEAR, "documents").unwrap().is_empty(),
        "cycle or nested documents stayed"
    );
    assert!(
        s.raw(LINEAR, "comments").unwrap().is_empty(),
        "document comments stayed"
    );
    assert_eq!(s.keep_raw(&owner_ctx(), &docs_page).unwrap(), 2);
    assert_eq!(s.keep_raw(&owner_ctx(), &doc_comments).unwrap(), 2);
}

#[test]
fn a_file_with_a_local_version_counts_as_changed_here() {
    let b = Bench::empty();
    let s = &b.store;
    let (sha1, _) = s.save_blob(&owner_ctx(), &b"v1"[..]).unwrap();
    let (sha2, _) = s.save_blob(&owner_ctx(), &b"v2"[..]).unwrap();
    let mut d = batch();
    d.files.push(FileIn {
        theirs: "f".into(),
        issue: "i".into(),
        name: "spec.txt".into(),
        sha: sha1.clone(),
        by: By::Owner,
        at: 1,
        outside: false,
    });
    s.import(&owner_ctx(), d.clone()).unwrap();
    // Attach a newer version locally under the same name.
    s.attach(&owner_ctx(), ID, "spec.txt", &sha2).unwrap();
    // Unchanged source import stays quiet.
    quiet_copy(&b, &d);
    // Any source change to the file must not overwrite the local name or revert to sha1.
    d.files[0].name = "renamed.txt".into();
    let r = s.import(&owner_ctx(), d).unwrap();
    assert_eq!(r.changed, 0, "import overwrote locally updated file: {r:?}");
    assert!(
        r.warnings.iter().any(|w| w.contains("changed here")),
        "{r:?}"
    );
    let file = &s.view_issue(ID).unwrap().attachments[0];
    assert_eq!(file.name, "spec.txt");
    assert_eq!(file.versions.len(), 2);
    assert_eq!(file.versions[0].version, 2);
    assert_eq!(file.versions[0].sha, sha2);
}

#[test]
fn waiting_workspace_label_and_shared_project_wait_while_issue_or_team_is_trashed() {
    for trash_team in [true, false] {
        let b = Bench::empty();
        let s = &b.store;
        let mut d = shared();
        // Put TST2 first so TST2 leads the shared project P.
        d.projects[0].teams = vec!["o".into(), "t".into()];
        d.labels.push(LabelIn {
            theirs: "ws".into(),
            team: None,
            group: None,
            name: "Global".into(),
            color: None,
            pick_one: false,
        });
        d.issues[0].project = None;
        d.issues[0].labels.clear();
        s.import(&owner_ctx(), d.clone()).unwrap();
        let x = s.basics(CopyKind::Test).unwrap();
        let ws = x.labels.iter().find(|l| l.name == "Global").unwrap().id;
        let p = x.projects[0].id;
        trash(&b, TrashKind::Label, ws);
        trash(&b, TrashKind::Project, p);
        d.issues[0].project = Some("p".into());
        d.issues[0].labels = vec!["ws".into()];
        let r = s.import(&owner_ctx(), d.clone()).unwrap();
        assert_eq!(r.changed, 1);
        assert_eq!(r.warnings.len(), 2, "{r:?}");

        if trash_team {
            trash(&b, TrashKind::Team, "TST");
        } else {
            trash(&b, TrashKind::Issue, ID);
        }
        common::bin::put_back(&b, TrashKind::Label, ws);
        common::bin::put_back(&b, TrashKind::Project, p);
        // Unchanged replay while TST or issue is in the trash must keep waiting and stay quiet.
        quiet_copy(&b, &d);
        assert_eq!(waiting(&b, "issue")[0]["labels"], json!([ws]));
        assert_eq!(waiting(&b, "issue")[0]["project"], json!(p));

        if trash_team {
            common::bin::put_back(&b, TrashKind::Team, "TST");
        } else {
            common::bin::put_back(&b, TrashKind::Issue, ID);
        }
        let r = s.import(&owner_ctx(), d.clone()).unwrap();
        assert_eq!((r.changed, r.warnings.len()), (1, 0), "{r:?}");
        let v = s.view_issue(ID).unwrap();
        assert_eq!(v.project, Some(p));
        assert_eq!(v.labels, ["Global"]);
        quiet_copy(&b, &d);
    }
}

#[test]
fn returning_to_an_old_issue_id_clears_its_alias_checks_team_rename_and_moves_drafts() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = shared();
    d.statuses.push(StatusIn {
        theirs: "s2".into(),
        team: "o".into(),
        kind: "todo".into(),
        name: "Todo".into(),
        position: 1,
    });
    d.issues[0].aliases.clear();
    d.issues[0].labels.clear();
    d.issues[0].project = None;
    s.import(&owner_ctx(), d.clone()).unwrap();

    // Draft on TST-7 before the import moves it to TST2-2.
    common::keep(
        &b,
        "draft.TST-7.comment",
        json!({"from": "", "text": "Draft one"}),
    )
    .unwrap();

    // Move issue in source to TST2-2 with alias TST-7.
    d.issues[0].team = "o".into();
    d.issues[0].status = "s2".into();
    d.issues[0].number = 2;
    d.issues[0].aliases = vec!["TST-7".into()];
    s.import(&owner_ctx(), d.clone()).unwrap();
    assert_eq!(s.view_issue("TST2-2").unwrap().id, "TST2-2");
    assert!(
        s.pref("draft.TST2-2.comment").unwrap().is_some(),
        "draft did not follow issue move to TST2-2"
    );
    assert!(s.pref("draft.TST-7.comment").unwrap().is_none());

    // Move issue back in source to TST-7 (which is currently in issue_aliases).
    d.issues[0].team = "t".into();
    d.issues[0].status = "s".into();
    d.issues[0].number = 7;
    d.issues[0].aliases = vec!["TST-7".into(), "TST2-2".into()];
    s.import(&owner_ctx(), d.clone()).unwrap();
    assert_eq!(s.view_issue("TST-7").unwrap().id, "TST-7");
    assert!(s.pref("draft.TST-7.comment").unwrap().is_some());
    assert!(s.pref("draft.TST2-2.comment").unwrap().is_none());

    // Moving locally afterwards must not collide with a leftover ('TST-7', id) alias.
    let one = ["TST-7".to_owned()];
    s.move_to_team(&owner_ctx(), &one, "TST2", &b.shown_all(&one))
        .unwrap();

    // Now test team prefix rename: drafts go along, and colliding with another issue's alias is refused.
    let b2 = Bench::empty();
    let s2 = &b2.store;
    let mut d2 = shared();
    d2.statuses.push(StatusIn {
        theirs: "s2".into(),
        team: "o".into(),
        kind: "todo".into(),
        name: "Todo".into(),
        position: 1,
    });
    d2.issues[0].aliases.clear();
    d2.issues[0].labels.clear();
    d2.issues[0].project = None;
    // Second issue in TST2 with alias COLL-7.
    let mut second = d2.issues[0].clone();
    second.theirs = "i2".into();
    second.team = "o".into();
    second.status = "s2".into();
    second.number = 1;
    second.aliases = vec!["COLL-7".into()];
    d2.issues.push(second);
    s2.import(&owner_ctx(), d2.clone()).unwrap();
    common::keep(
        &b2,
        "draft.TST-7.comment",
        json!({"from": "", "text": "Team rename draft"}),
    )
    .unwrap();

    // Renaming TST to COLL collides with i2's alias COLL-7 -> must be refused.
    let mut bad = d2.clone();
    bad.teams[0].prefix = "COLL".into();
    let r = s2.import(&owner_ctx(), bad).unwrap();
    assert_eq!(
        r.changed, 0,
        "team rename collided with another issue's alias: {r:?}"
    );
    assert!(!r.warnings.is_empty(), "{r:?}");

    // Renaming TST to REN succeeds and moves drafts from TST-7 to REN-7.
    d2.teams[0].prefix = "REN".into();
    let r = s2.import(&owner_ctx(), d2).unwrap();
    assert_eq!((r.changed, r.warnings.len()), (1, 0), "{r:?}");
    assert!(s2.pref("draft.REN-7.comment").unwrap().is_some());
    assert!(s2.pref("draft.TST-7.comment").unwrap().is_none());
}

#[test]
fn repeated_source_labels_and_owners_count_once_keeping_the_last() {
    let b = Bench::empty();
    let s = &b.store;
    let a = b.agent("agent-a", "one");
    let crew_id = s
        .basics(CopyKind::Test)
        .unwrap()
        .crew
        .into_iter()
        .find(|c| c.name == "agent-a")
        .unwrap()
        .id;
    let mut d = with_project();
    d.people.push(PersonIn {
        theirs: "user:2".into(),
        name: "Second person".into(),
    });
    d.labels[0].group = Some("Size".into());
    d.labels[0].pick_one = true;
    d.labels.push(LabelIn {
        theirs: "l2".into(),
        team: Some("t".into()),
        group: None,
        name: "Extra".into(),
        color: None,
        pick_one: false,
    });
    // Repeated pick_one label + repeated normal label on both issue and project.
    d.issues[0].labels = vec!["l".into(), "l2".into(), "l".into()];
    d.projects[0].labels = vec!["l".into(), "l2".into(), "l".into()];
    // Repeated Owner, Crew, and external Person owners.
    d.issues[0].owners = vec![
        By::Owner,
        By::Crew(crew_id),
        By::Owner,
        By::Crew(crew_id),
        By::Person("user:1".into()),
        By::Person("user:2".into()),
        By::Person("user:1".into()),
    ];
    let _ = a;
    let r = s.import(&owner_ctx(), d).unwrap();
    assert!(
        r.warnings.is_empty(),
        "duplicates caused warnings/drop: {r:?}"
    );
    let v = s.view_issue(ID).unwrap();
    assert_eq!(v.labels.len(), 2);
    assert_eq!(
        s.basics(CopyKind::Test).unwrap().projects[0].labels.len(),
        2
    );
    // Keep the last occurrence: order in issue_labels should be l2 then l.
    let order: Vec<String> = s
        .read(|c| {
            let mut st = c.prepare(
                "SELECT l.name FROM issue_labels il JOIN labels l ON l.id = il.label_id ORDER BY il.id",
            )?;
            Ok(st.query_map([], |r| r.get(0))?.collect::<Result<_, _>>()?)
        })
        .unwrap();
    assert_eq!(order, ["Extra", "Small"]);
    // Owners deduplicated (one owner row, one crew row), last occurrence kept.
    let owners: Vec<Option<i64>> = s
        .read(|c| {
            let mut st = c.prepare("SELECT crew_id FROM issue_owners ORDER BY rowid")?;
            Ok(st.query_map([], |r| r.get(0))?.collect::<Result<_, _>>()?)
        })
        .unwrap();
    assert_eq!(owners, [None, Some(crew_id)]);
    // External owners deduplicated in imported_history, keeping the last occurrence order.
    let assigned: Vec<String> = s
        .read(|c| {
            let mut st =
                c.prepare("SELECT theirs FROM imported_history WHERE what='assigned' ORDER BY id")?;
            Ok(st.query_map([], |r| r.get(0))?.collect::<Result<_, _>>()?)
        })
        .unwrap();
    assert_eq!(assigned.len(), 2);
    assert!(assigned[1].ends_with(":1"), "{assigned:?}");
}

#[test]
fn a_label_of_a_trashed_team_is_hidden_unworn_and_returns_with_its_team() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = shared();
    d.labels[0].group = Some("Size".into());
    d.labels[0].pick_one = true;
    d.labels.push(LabelIn {
        theirs: "l2".into(),
        team: Some("o".into()),
        group: Some("Size".into()),
        name: "Large".into(),
        color: None,
        pick_one: true,
    });
    d.projects[0].labels = vec!["l".into()];
    s.import(&owner_ctx(), d).unwrap();
    let x = s.basics(CopyKind::Test).unwrap();
    let p = x.projects[0].id;
    let l1 = x.labels.iter().find(|l| l.name == "Small").unwrap().id;
    let l2 = x.labels.iter().find(|l| l.name == "Large").unwrap().id;

    // Trash TST: project passes to TST2, TST's label L1 must disappear from basics().projects.
    trash(&b, TrashKind::Team, "TST");
    let proj_labels = &s.basics(CopyKind::Test).unwrap().projects[0].labels;
    assert!(
        !proj_labels.contains(&l1),
        "trashed team's label still shown on project: {proj_labels:?}"
    );

    // Adding TST2's label L2 in the same pick_one group must NOT strip L1, and undoing it must work.
    let events = common::edits::change_it(
        &b,
        What::Project(p),
        Field::Labels,
        json!({"add": [], "remove": []}),
        json!({"add": [l2], "remove": []}),
    )
    .unwrap();
    assert_eq!(s.basics(CopyKind::Test).unwrap().projects[0].labels, [l2]);
    s.undo(&owner_ctx(), events[0], None).unwrap();
    assert!(
        s.basics(CopyKind::Test).unwrap().projects[0]
            .labels
            .is_empty()
    );

    // Add L2 again, then put TST back: L1 must be back and shown, L2 hidden and not blocking.
    common::edits::change_it(
        &b,
        What::Project(p),
        Field::Labels,
        json!({"add": [], "remove": []}),
        json!({"add": [l2], "remove": []}),
    )
    .unwrap();
    common::bin::put_back(&b, TrashKind::Team, "TST");
    assert_eq!(s.basics(CopyKind::Test).unwrap().projects[0].labels, [l1]);
}

#[test]
fn history_pagination_continues_after_rewriting_assignment_or_emptying_issue() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = two_issues();
    d.issues[0].owners = vec![By::Person("user:1".into())];
    d.issues[0].updated_at = 2000;
    d.history[0].at = 1000;
    d.history.push(PastIn {
        theirs: "h2".into(),
        issue: "j".into(),
        by: By::Person("user:1".into()),
        what: "title".into(),
        before: Some("Old".into()),
        after: Some("New".into()),
        at: 3000,
        outside: false,
    });
    s.import(&owner_ctx(), d.clone()).unwrap();

    // (a) Page 1 of TST-7 stops on the negative-id `assigned` row.
    let all_one = s.history(Some(ID), None, 20).unwrap();
    let assigned = all_one.iter().find(|l| l.what == "assigned").unwrap();
    assert!(assigned.event < 0);
    // Re-import TST-7 with updated title (same external owner) -> cursor still returns h1.
    d.issues[0].title = "Updated title".into();
    s.import(&owner_ctx(), d.clone()).unwrap();
    let page2 = s.history(Some(ID), Some(assigned.event), 10).unwrap();
    assert!(
        page2.iter().any(|l| l.what == "title"),
        "pagination stopped after re-importing issue with external owner: {page2:?}"
    );
    // Re-import TST-7 removing the external owner -> cursor STILL returns h1.
    d.issues[0].owners.clear();
    s.import(&owner_ctx(), d).unwrap();
    let page2_after_remove = s.history(Some(ID), Some(assigned.event), 10).unwrap();
    assert!(
        page2_after_remove.iter().any(|l| l.what == "title"),
        "pagination stopped after removing external owner: {page2_after_remove:?}"
    );

    // (b) Workspace history stops on h2 (belonging to TST-8), then TST-8 is emptied.
    let all_ws = s.history(None, None, 20).unwrap();
    let h2 = all_ws
        .iter()
        .find(|l| l.issue.as_deref() == Some("TST-8") && l.event < 0)
        .unwrap();
    trash(&b, TrashKind::Issue, "TST-8");
    empty(&b, &[(TrashKind::Issue, &"TST-8")]);
    let after_empty = s.history(None, Some(h2.event), 20).unwrap();
    assert!(
        after_empty.iter().any(|l| l.issue.as_deref() == Some(ID)),
        "pagination stopped after emptying cursor's issue: {after_empty:?}"
    );
}

#[test]
fn refusals_and_trash_never_expose_outside_titles_unguarded() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = shared();
    d.teams[0].name = "SecretTeamName".into();
    d.statuses[0].name = "SecretStatusName".into();
    d.projects[0].name = "SecretProjectTitle".into();
    d.labels[0].group = Some("SecretGroup".into());
    d.labels[0].name = "SecretLabel".into();
    d.labels[0].pick_one = true;
    d.labels.push(LabelIn {
        theirs: "ungrouped".into(),
        team: Some("t".into()),
        group: None,
        name: "SecretUngrouped".into(),
        color: None,
        pick_one: false,
    });
    d.labels.push(LabelIn {
        theirs: "ws-grp".into(),
        team: None,
        group: Some("SecretWsGroup".into()),
        name: "WsOne".into(),
        color: None,
        pick_one: true,
    });
    let (sha, _) = s.save_blob(&owner_ctx(), &b"secret file"[..]).unwrap();
    d.files.push(FileIn {
        theirs: "f1".into(),
        issue: "i".into(),
        name: "SecretFile.txt".into(),
        sha,
        by: By::Person("user:1".into()),
        at: 1,
        outside: true,
    });
    s.import(&owner_ctx(), d).unwrap();
    let x = s.basics(CopyKind::Test).unwrap();
    let status_id = x.teams[0]
        .statuses
        .iter()
        .find(|st| st.name == "SecretStatusName")
        .unwrap()
        .id;
    let ungrouped_id = x
        .labels
        .iter()
        .find(|l| l.name == "SecretUngrouped")
        .unwrap()
        .id;
    let secret_label_id = x
        .labels
        .iter()
        .find(|l| l.name == "SecretLabel")
        .unwrap()
        .id;
    let file_id = s.view_issue(ID).unwrap().attachments[0].id;
    let project_id = x.projects[0].id;

    // 1. can_be_hidden on sole imported status of its kind must not leak status name.
    let err = common::edits::change_it(
        &b,
        What::Status(status_id),
        Field::Hidden,
        json!(false),
        json!(true),
    )
    .unwrap_err()
    .to_string();
    assert!(
        !err.contains("SecretStatusName"),
        "can_be_hidden leaked outside status name: {err}"
    );

    // 2. set_pick_one on ungrouped imported label must not leak label name.
    let err = common::edits::change_it(
        &b,
        What::Label(ungrouped_id),
        Field::PickOne,
        json!(false),
        json!(true),
    )
    .unwrap_err()
    .to_string();
    assert!(
        !err.contains("SecretUngrouped"),
        "set_pick_one leaked outside label name: {err}"
    );

    // 3. set_pick_one(false) blocked by workspace imported group must not leak group name.
    let local_in_ws_group = s
        .add_label_to_team(
            &owner_ctx(),
            NewLabel {
                team: Some("TST".into()),
                group: Some("SecretWsGroup".into()),
                name: "LocalInWs".into(),
                color: None,
            },
        )
        .unwrap();
    let err = common::edits::change_it(
        &b,
        What::Label(local_in_ws_group),
        Field::PickOne,
        json!(true),
        json!(false),
    )
    .unwrap_err()
    .to_string();
    assert!(
        !err.contains("SecretWsGroup"),
        "set_pick_one leaked outside workspace group name: {err}"
    );

    // 4. Trashing already-trashed outside file must not leak file name.
    trash(&b, TrashKind::File, file_id);
    let err = s
        .trash(&owner_ctx(), TrashKind::File, &file_id.to_string())
        .unwrap_err()
        .to_string();
    assert!(
        !err.contains("SecretFile.txt"),
        "Binned::numbered leaked outside file name: {err}"
    );
    common::bin::put_back(&b, TrashKind::File, file_id);

    // 5. comes_back collision and group conflict must not leak outside label/group names.
    trash(&b, TrashKind::Label, secret_label_id);
    let dup = s
        .add_label_to_team(
            &owner_ctx(),
            NewLabel {
                team: Some("TST".into()),
                group: Some("SecretGroup".into()),
                name: "SecretLabel".into(),
                color: None,
            },
        )
        .unwrap();
    let err = s
        .put_back(&owner_ctx(), TrashKind::Label, &secret_label_id.to_string())
        .unwrap_err()
        .to_string();
    assert!(
        !err.contains("SecretLabel") && !err.contains("SecretGroup"),
        "comes_back collision leaked outside name: {err}"
    );
    trash(&b, TrashKind::Label, dup);
    let other_in_group = s
        .add_label_to_team(
            &owner_ctx(),
            NewLabel {
                team: Some("TST".into()),
                group: Some("SecretGroup".into()),
                name: "OtherInGroup".into(),
                color: None,
            },
        )
        .unwrap();
    common::edits::change_it(
        &b,
        What::Issue(ID.into()),
        Field::Labels,
        json!({"add": [], "remove": []}),
        json!({"add": [other_in_group], "remove": []}),
    )
    .unwrap();
    let err = s
        .put_back(&owner_ctx(), TrashKind::Label, &secret_label_id.to_string())
        .unwrap_err()
        .to_string();
    assert!(
        !err.contains("SecretGroup"),
        "comes_back group conflict leaked outside group name: {err}"
    );

    // 6. Trashed imported team and trashed fact on imported project have TrashItem.outside = true,
    // and stale shared_projects refusal in empty_trash must not leak SecretProjectTitle.
    let fact = s
        .learn(&owner_ctx(), "rule", "Local fact", None, Some(project_id))
        .unwrap();
    trash(&b, TrashKind::Fact, fact);
    let fact_item = s
        .trashed()
        .unwrap()
        .items
        .into_iter()
        .find(|it| it.kind == TrashKind::Fact && it.id == fact.to_string())
        .unwrap();
    assert!(
        fact_item.outside,
        "fact on imported project missing outside flag"
    );
    trash(&b, TrashKind::Team, "TST");
    trash(&b, TrashKind::Team, "TST2");
    let team_item = s
        .trashed()
        .unwrap()
        .items
        .into_iter()
        .find(|it| it.kind == TrashKind::Team && it.id == "TST")
        .unwrap();
    assert!(
        team_item.outside,
        "trashed imported team missing outside flag"
    );
    // Pass empty shared_projects for TST and TST2 to trigger stale shared project refusal.
    let stale: Vec<_> = s
        .trashed()
        .unwrap()
        .items
        .into_iter()
        .filter(|it| it.kind == TrashKind::Team)
        .map(|it| ShownInTrash {
            kind: TrashKind::Team,
            id: it.id,
            event: it.event,
            shared_projects: vec![],
        })
        .collect();
    let err = s.empty_trash(&owner_ctx(), &stale).unwrap_err().to_string();
    assert!(
        !err.contains("SecretProjectTitle"),
        "empty_trash leaked outside project title: {err}"
    );
    assert!(err.contains("project number"), "{err}");

    // 7. Local team sharing imported project also gets TrashItem.outside = true.
    let b2 = Bench::empty();
    let s2 = &b2.store;
    let mut d2 = with_project();
    d2.projects[0].name = "SecretSharedProj".into();
    s2.import(&owner_ctx(), d2).unwrap();
    s2.add_team(&owner_ctx(), "LOC", "Local").unwrap();
    let p2 = s2.basics(CopyKind::Test).unwrap().projects[0].id;
    let loc_id: i64 = s2
        .read(|c| Ok(c.query_row("SELECT id FROM teams WHERE prefix='LOC'", [], |r| r.get(0))?))
        .unwrap();
    common::seed(
        &b2,
        "import.batch",
        &format!("INSERT INTO project_teams(project_id,team_id) VALUES({p2},{loc_id})"),
    );
    trash(&b2, TrashKind::Team, "LOC");
    let loc_item = s2
        .trashed()
        .unwrap()
        .items
        .into_iter()
        .find(|it| it.kind == TrashKind::Team && it.id == "LOC")
        .unwrap();
    assert!(
        loc_item.outside,
        "local team carrying imported shared project missing outside flag"
    );

    // 8. is_in_that_group and one_of_each_group must not leak an imported group name.
    let b3 = Bench::empty();
    let s3 = &b3.store;
    let mut d3 = batch();
    d3.labels[0].group = Some("SecretGrp3".into());
    d3.labels[0].name = "One".into();
    d3.labels[0].pick_one = false;
    d3.labels.push(LabelIn {
        theirs: "l2".into(),
        team: Some("t".into()),
        group: Some("SecretGrp3".into()),
        name: "Two".into(),
        color: None,
        pick_one: false,
    });
    d3.issues[0].labels = vec!["l".into(), "l2".into()];
    s3.import(&owner_ctx(), d3).unwrap();
    let ls = s3.basics(CopyKind::Test).unwrap().labels;
    let l1 = ls.iter().find(|l| l.name == "One").unwrap().id;
    // Trash issue while wearing both labels, flip group to pick_one = true, try put_back -> one_of_each_group.
    trash(&b3, TrashKind::Issue, ID);
    let pick_ev = common::edits::change_it(
        &b3,
        What::Label(l1),
        Field::PickOne,
        json!(false),
        json!(true),
    )
    .unwrap();
    let err = s3
        .put_back(&owner_ctx(), TrashKind::Issue, ID)
        .unwrap_err()
        .to_string();
    assert!(
        !err.contains("SecretGrp3"),
        "one_of_each_group leaked outside group name: {err}"
    );
    // Move l1 out of SecretGrp3, then try to undo pick_ev -> is_in_that_group.
    common::edits::change_it(
        &b3,
        What::Label(l1),
        Field::Group,
        json!("SecretGrp3"),
        json!(null),
    )
    .unwrap();
    let err = s3
        .undo(&owner_ctx(), pick_ev[0], None)
        .unwrap_err()
        .to_string();
    assert!(
        !err.contains("SecretGrp3"),
        "is_in_that_group leaked outside group name: {err}"
    );
}

#[test]
fn colliding_imported_labels_disambiguate_and_pick_one_keeps_existing_pairs() {
    let b = Bench::empty();
    let s = &b.store;
    // (a) Two imported labels with the same name in one team disambiguate instead of colliding.
    let mut d = with_project();
    d.labels[0].name = "Dup".into();
    d.labels.push(LabelIn {
        theirs: "l2".into(),
        team: Some("t".into()),
        group: None,
        name: "dup".into(),
        color: None,
        pick_one: false,
    });
    let r = s.import(&owner_ctx(), d).unwrap();
    assert!(
        r.warnings.iter().any(|w| w.contains("l2")),
        "expected disambiguation warning: {r:?}"
    );
    let names: Vec<_> = s
        .basics(CopyKind::Test)
        .unwrap()
        .labels
        .into_iter()
        .map(|l| (l.id, l.name))
        .collect();
    assert_eq!(names.len(), 2);
    assert_ne!(
        nonlinear_wire::name_key(&names[0].1),
        nonlinear_wire::name_key(&names[1].1),
        "duplicate label names were stored: {names:?}"
    );
    // Trashing the first and putting it back succeeds because the second got its own name.
    trash(&b, TrashKind::Label, names[0].0);
    common::bin::put_back(&b, TrashKind::Label, names[0].0);

    // (b) Flipping pick_one to true while an issue and project already wear two labels of the group
    // keeps both labels, keeps the group multi-select, and warns.
    let b2 = Bench::empty();
    let s2 = &b2.store;
    let mut d2 = with_project();
    d2.labels[0].group = Some("Size".into());
    d2.labels[0].pick_one = false;
    d2.labels.push(LabelIn {
        theirs: "m".into(),
        team: Some("t".into()),
        group: Some("Size".into()),
        name: "Large".into(),
        color: None,
        pick_one: false,
    });
    d2.issues[0].labels = vec!["l".into(), "m".into()];
    d2.projects[0].labels = vec!["l".into(), "m".into()];
    s2.import(&owner_ctx(), d2.clone()).unwrap();
    assert_eq!(s2.view_issue(ID).unwrap().labels.len(), 2);

    d2.labels[0].pick_one = true;
    let r2 = s2.import(&owner_ctx(), d2.clone()).unwrap();
    let again = s2.import(&owner_ctx(), d2).unwrap();
    assert!(
        again
            .notes
            .iter()
            .any(|n| n.effect == ImportEffect::Omitted),
        "{again:?}"
    );
    assert!(
        !r2.warnings.is_empty(),
        "expected warning when pick_one conflicts with existing wearers: {r2:?}"
    );
    // Nothing was taken off and the group stays pick_one = false.
    assert_eq!(s2.view_issue(ID).unwrap().labels.len(), 2);
    assert_eq!(
        s2.basics(CopyKind::Test).unwrap().projects[0].labels.len(),
        2
    );
    assert!(
        s2.basics(CopyKind::Test)
            .unwrap()
            .labels
            .iter()
            .all(|l| !l.pick_one),
        "group should stay pick_one = false"
    );
}

#[test]
fn rejected_import_does_not_grow_wal_before_takes_changes() {
    let b = Bench::empty();
    let s = std::sync::Arc::new(b.store);
    let backup = s.back_up().unwrap();
    let _ready = s.get_ready_to_go_back(&backup.dir).unwrap();
    let wal = s.dir().join("nonlinear.db-wal");
    let before = std::fs::metadata(&wal).unwrap().len();
    assert!(matches!(
        s.import(&owner_ctx(), batch()),
        Err(CoreError::GoingBack)
    ));
    let after_import = std::fs::metadata(&wal).unwrap().len();
    assert_eq!(
        after_import, before,
        "GoingBack import mutated WAL from {before} to {after_import} bytes"
    );
    assert!(matches!(
        s.keep_raw(&owner_ctx(), &page("cycles", vec![])),
        Err(CoreError::GoingBack)
    ));
    let after_raw = std::fs::metadata(&wal).unwrap().len();
    assert_eq!(
        after_raw, before,
        "GoingBack keep_raw mutated WAL from {before} to {after_raw} bytes"
    );
}

#[test]
fn comments_on_the_text_of_a_milestone_go_with_its_project() {
    // The comment names only the text, which has an ID of its own.
    let comments = page(
        "comments",
        vec![(
            "mc",
            json!({"id":"mc","documentContentId":"mt","body":"Words","quotedText":"Vanishing"}),
        )],
    );
    let milestones = page(
        "milestones",
        vec![(
            "m",
            json!({"id":"m","project":{"id":"p"},"documentContent":{"id":"mt"}}),
        )],
    );
    // The milestone can also come only after its project has gone.
    for milestone_first in [true, false] {
        let b = Bench::empty();
        let s = &b.store;
        s.import(&owner_ctx(), with_project()).unwrap();
        s.keep_raw(&owner_ctx(), &comments).unwrap();
        if milestone_first {
            s.keep_raw(&owner_ctx(), &milestones).unwrap();
        }
        let p = s.view_issue(ID).unwrap().project.unwrap();
        trash(&b, TrashKind::Project, p);
        empty(&b, &[(TrashKind::Project, &p)]);
        assert_eq!(s.keep_raw(&owner_ctx(), &milestones).unwrap(), 1);
        assert!(s.raw(LINEAR, "milestones").unwrap().is_empty());
        assert!(s.raw(LINEAR, "comments").unwrap().is_empty());
        assert_eq!(s.keep_raw(&owner_ctx(), &comments).unwrap(), 1);
    }
}

#[test]
fn a_customers_request_stays_as_long_as_its_issue() {
    // What goes, whether somebody typed the request, and whether it stays.
    for (what, body, stays) in [
        ("project", json!("Typed"), true),
        ("comment", json!("Typed"), true),
        ("link", json!("Typed"), true),
        ("link", json!(null), false),
        ("link", json!(" "), false),
        ("issue", json!("Typed"), false),
    ] {
        let b = Bench::empty();
        let s = &b.store;
        s.import(&owner_ctx(), with_project()).unwrap();
        let v = s.view_issue(ID).unwrap();
        let need = json!({"id":"n","issue":{"id":"i"},"project":{"id":"p"},"comment":{"id":"c"},
            "attachment":{"id":"a"},"body":body,"content":"Words of the link","url":"https://example.org/link"});
        let p = page("customer needs", vec![("n", need)]);
        s.keep_raw(&owner_ctx(), &p).unwrap();
        match what {
            "project" => {
                let project = v.project.unwrap();
                set(&b, ID, Field::Project, json!(project), json!(null)).unwrap();
                trash(&b, TrashKind::Project, project);
                empty(&b, &[(TrashKind::Project, &project)]);
            }
            "comment" => {
                trash(&b, TrashKind::Comment, v.comments[0].id);
                empty(&b, &[(TrashKind::Comment, &v.comments[0].id)]);
            }
            "link" => {
                let link = s.links(ID).unwrap()[0].id;
                trash(&b, TrashKind::Link, link);
                empty(&b, &[(TrashKind::Link, &link)]);
            }
            _ => {
                trash(&b, TrashKind::Issue, ID);
                empty(&b, &[(TrashKind::Issue, &ID)]);
            }
        }
        // The same when Linear sends it once more.
        for again in [false, true] {
            if again {
                let left = s.keep_raw(&owner_ctx(), &p).unwrap();
                assert_eq!(left, usize::from(!stays), "{what} {body}");
            }
            let kept = s.raw(LINEAR, "customer needs").unwrap();
            assert_eq!(kept.len(), usize::from(stays), "{what} {body}");
            let Some((_, need)) = kept.first() else {
                continue;
            };
            assert_eq!(need["issue"]["id"], "i");
            assert_eq!(need["project"].is_null(), what == "project");
            assert_eq!(need["comment"].is_null(), what == "comment");
            assert_eq!(need["attachment"].is_null(), what == "link");
            assert_eq!(need["url"].is_null(), what == "link");
            let content = if what == "link" {
                "Typed"
            } else {
                "Words of the link"
            };
            assert_eq!(need["content"], content);
        }
    }
    // Without an issue it belongs to its project.
    let b = Bench::empty();
    let s = &b.store;
    s.import(&owner_ctx(), with_project()).unwrap();
    let need = json!({"id":"n","issue":null,"project":{"id":"p"},"body":"Typed"});
    let p = page("customer needs", vec![("n", need)]);
    s.keep_raw(&owner_ctx(), &p).unwrap();
    let project = s.view_issue(ID).unwrap().project.unwrap();
    trash(&b, TrashKind::Project, project);
    empty(&b, &[(TrashKind::Project, &project)]);
    assert!(s.raw(LINEAR, "customer needs").unwrap().is_empty());
}

#[test]
fn what_was_written_about_changes_doesnt_name_a_project_that_went() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = with_project();
    d.projects.push(ProjectIn {
        theirs: "other".into(),
        name: "Other".into(),
        ..d.projects[0].clone()
    });
    s.import(&owner_ctx(), d).unwrap();
    let pages = [
        page(
            "initiative updates",
            vec![(
                "u",
                json!({"id":"u","body":"All is well","initiative":{"id":"n"},
                    "diff":{"p":{"name":"Vanishing"}},"diffMarkdown":"Vanishing started"}),
            )],
        ),
        page(
            "initiatives",
            vec![(
                "n",
                json!({"id":"n","name":"Aim","history":{"nodes":[
                    {"id":"nh","entries":{"added":["Vanishing"]}}]}}),
            )],
        ),
        page(
            "projects",
            vec![(
                "other",
                json!({"id":"other","name":"Other","teams":{"nodes":[{"id":"t"}]},"history":{"nodes":[
                    {"id":"h1","entries":{"tied":{"id":"p","name":"Vanishing"}}},
                    {"id":"h2","entries":{"name":["Old","Other"]}}]}}),
            )],
        ),
    ];
    let words = || {
        let all = ["initiative updates", "initiatives", "projects"]
            .map(|kind| s.raw(LINEAR, kind).unwrap());
        serde_json::to_string(&all).unwrap()
    };
    for p in &pages {
        s.keep_raw(&owner_ctx(), p).unwrap();
    }
    // Nobody took anything out as long as nothing went.
    assert_eq!(words().matches("Vanishing").count(), 4);
    let p = s.view_issue(ID).unwrap().project.unwrap();
    trash(&b, TrashKind::Project, p);
    empty(&b, &[(TrashKind::Project, &p)]);
    for again in [false, true] {
        if again {
            for p in &pages {
                assert_eq!(s.keep_raw(&owner_ctx(), p).unwrap(), 0);
            }
        }
        let words = words();
        assert!(!words.contains("Vanishing"), "{words}");
        // The update, the initiative and the other project's own past stay.
        for stays in ["All is well", "Aim", "Old"] {
            assert!(words.contains(stays), "{stays}: {words}");
        }
    }
}

#[test]
fn a_line_of_the_history_comes_once_when_its_issue_is_copied_again() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = batch();
    d.issues[0].owners = vec![By::Person("user:1".into())];
    d.issues[0].updated_at = 2000;
    d.history = (1..=6)
        .map(|n| PastIn {
            theirs: format!("h{n}"),
            what: "title".into(),
            after: Some(format!("T{n}")),
            at: n * 700,
            ..d.history[0].clone()
        })
        .collect();
    s.import(&owner_ctx(), d.clone()).unwrap();
    let past = |before| -> Vec<(i64, i64)> {
        let lines = s.history(Some(ID), before, 50).unwrap();
        let old = lines.into_iter().filter(|line| line.imported);
        old.map(|line| (line.event, line.at)).collect()
    };
    let all = past(None);
    assert_eq!(all.len(), 7);
    // A page ends with the line about who it was assigned to, and then the issue comes again.
    let end = all.iter().position(|(_, at)| *at == 2000).unwrap();
    d.issues[0].updated_at = 4000;
    d.issues[0].title = "Another title".into();
    assert_eq!(s.import(&owner_ctx(), d).unwrap().changed, 1);
    assert_eq!(past(Some(all[end].0)), all[end + 1..]);
    assert_eq!(past(None), all);
}

#[test]
fn a_label_of_two_teams_keeps_its_record_until_the_last_one_goes() {
    let b = Bench::empty();
    let s = &b.store;
    let mut d = shared();
    d.labels.push(LabelIn {
        team: Some("o".into()),
        ..d.labels[0].clone()
    });
    s.import(&owner_ctx(), d).unwrap();
    let raw = page("labels", vec![("l", json!({"id":"l","name":"Small"}))]);
    s.keep_raw(&owner_ctx(), &raw).unwrap();
    let labels = s.basics(CopyKind::Test).unwrap().labels;
    assert_eq!(labels.len(), 2);
    for (label, left) in labels.iter().zip([1, 0]) {
        trash(&b, TrashKind::Label, label.id);
        empty(&b, &[(TrashKind::Label, &label.id)]);
        assert_eq!(s.raw(LINEAR, "labels").unwrap().len(), left);
        assert_eq!(s.keep_raw(&owner_ctx(), &raw).unwrap(), 1 - left);
    }
}
