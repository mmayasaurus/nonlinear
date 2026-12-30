//! From the pages that fetching left to the things the owner and crew can read.
#![allow(clippy::unwrap_used)]

use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{CopyKind, Store};
use nonlinear_linear::{
    Kind, Page, Pages, Raw, RawRead, StatusKind, suggest, translate, translate_with_files,
};
use serde_json::{Value, json};

fn keep(raw: &Pages<'_>, kind: Kind, records: Vec<Value>) {
    raw.keep(&Page {
        kind,
        of: None,
        records: records
            .into_iter()
            .map(|mut v| {
                if v.get("createdAt").is_none() {
                    v["createdAt"] = json!("2026-01-01T00:00:00Z");
                }
                if v.get("updatedAt").is_none() {
                    v["updatedAt"] = v["createdAt"].clone();
                }
                (v["id"].as_str().unwrap().into(), v)
            })
            .collect(),
        done: true,
        cursor: None,
    })
    .unwrap();
}

fn team(raw: &Pages<'_>, key: &str) {
    keep(
        raw,
        Kind::Team,
        vec![json!({"id":key,"name":key,"key":key,"organization":{"urlKey":"test"}})],
    );
    keep(
        raw,
        Kind::State,
        vec![json!({"id":format!("s-{key}"),"name":"Done","type":"unstarted","team":{"id":key}})],
    );
}

fn issue(team: &str, n: usize) -> Value {
    json!({"id":format!("i-{team}-{n}"),"number":n,"identifier":format!("{team}-{n}"),
           "title":format!("Issue {n}"),"team":{"id":team},"creator":{"id":"me"},
           "state":{"id":format!("s-{team}")},"project":{"id":"p"},"priority":0})
}

fn project() -> Value {
    json!({"id":"p","name":"Shared","teams":{"nodes":[{"id":"TST"},{"id":"ABC"}]},
           "description":" Goal\n ","content":"Very long","status":{"type":"backlog"},
           "lead":{"id":"a"},"priority":3,"startDate":"2026-01-01","targetDate":"2026-02-01","labelIds":["pl"]})
}

fn number(s: &Store, sql: &str) -> i64 {
    s.read(|c| Ok(c.query_row(sql, [], |r| r.get(0))?)).unwrap()
}

#[test]
fn the_copy_and_a_second_read_of_the_same_pages() {
    let b = Bench::empty();
    b.agent("agent-a", "one");
    b.agent("agent-b", "two");
    let s = &b.store;
    let raw = Pages {
        store: s,
        ctx: &owner_ctx(),
    };
    team(&raw, "TST");
    team(&raw, "ABC");
    keep(
        &raw,
        Kind::State,
        vec![
            json!({"id":"review","team":{"id":"TST"},"type":"started","name":"Look","position":0.25}),
            json!({"id":"other","team":{"id":"TST"},"type":"started","name":"Later","position":0.75}),
            json!({"id":"unusable","team":{"id":"TST"},"type":"started","name":"bad\tname"}),
        ],
    );
    keep(
        &raw,
        Kind::User,
        vec![
            json!({"id":"me","isMe":true,"name":"Captain","url":"https://linear.app/test/profiles/captain"}),
            json!({"id":"a","name":"Same"}),
            json!({"id":"b","name":"Same"}),
            json!({"id":"c","name":"agent-a"}),
        ],
    );
    keep(
        &raw,
        Kind::ExternalUser,
        vec![json!({"id":"me","name":"Guest"})],
    );
    keep(
        &raw,
        Kind::Label,
        vec![
            json!({"id":"g","name":"Type","isGroup":true}),
            json!({"id":"type","name":"Task","parent":{"id":"g"}}),
            json!({"id":"bad","name":"Color","color":"not a color"}),
            json!({"id":"areas","name":"Area","isGroup":true,"groupType":"multiSelect"}),
            json!({"id":"area","name":"Deck","parent":{"id":"areas"},"team":{"id":"parent-team"}}),
        ],
    );
    keep(
        &raw,
        Kind::ProjectLabel,
        vec![json!({"id":"pl","name":"Small"})],
    );
    let mut shared = project();
    shared["description"] = json!(
        " Goal\n [TST-1](https://linear.app/test/issue/TST-1/a) [TST-5](https://linear.app/test/issue/TST-5/a) "
    );
    keep(&raw, Kind::Project, vec![shared]);
    let mut first = issue("TST", 1);
    first.as_object_mut().unwrap().append(json!({
        "title":" Deck\n\t\u{202e}one ","description":"  [@me](https://linear.app/test/profiles/captain)\r\n[TST-2](https://linear.app/test/issue/TST-2/test) https://linear.app/test/issue/XYZ-3 ",
        "number":1,"previousIdentifiers":["OLD-7"],"parent":{"id":"i-TST-2"},
        "assignee":{"id":"a"},"delegate":{"id":"b"},"priority":2,"estimate":2.5,"sortOrder":-4.25,
        "dueDate":"2027-01-01","labelIds":["type","area"],"state":{"id":"review"},"newKey":"only here",
        "createdAt":"1969-12-31T23:59:59.500Z"
    }).as_object_mut().unwrap());
    let mut second = issue("TST", 2);
    second["botActor"] = json!({"type":"app","name":"Helper"});
    second["assignee"] = json!({"id":"c"});
    second["newKey"] = json!(true);
    second["newEmptyKey"] = json!([]);
    second["title"] = json!("Two\u{a0}words");
    second["archivedAt"] = json!("2026-01-02T00:00:00Z");
    let mut other = issue("ABC", 1);
    other["labelIds"] = json!(["area"]);
    other["assignee"] = json!({"id":"b"});
    let mut third = issue("TST", 3);
    third["labelIds"] = json!(["area"]);
    third["parent"] = json!({"id":"i-TST-4"});
    let mut fourth = issue("TST", 4);
    fourth["parent"] = json!({"id":"i-TST-3"});
    fourth["description"] = json!(
        "See [old](https://linear.app/test/issue/OLD-5/a) and [TST-5](https://linear.app/test/issue/TST-5/a)."
    );
    let mut rejected = issue("TST", 5);
    rejected["state"] = json!({"id":"unusable"});
    rejected["previousIdentifiers"] = json!(["OLD-5"]);
    let mut trash = issue("TST", 99);
    trash["trashed"] = json!(true);
    keep(
        &raw,
        Kind::Issue,
        vec![first.clone(), second, third, fourth, rejected, other, trash],
    );
    keep(
        &raw,
        Kind::Comment,
        vec![
            json!({"id":"a","issueId":"i-TST-1","user":{"id":"b"},"body":"  answer\n","parentId":"z","quotedText":"said","createdAt":"2026-01-01T01:00:00Z"}),
            json!({"id":"z","issueId":"i-TST-1","user":{"id":"a"},"body":"said"}),
            json!({"id":"e","issueId":"i-TST-2","user":{"id":"me"},"externalUser":{"id":"me"},"body":"Guest"}),
            json!({"id":"shared","projectId":"p","body":"Keep"}),
        ],
    );
    keep(
        &raw,
        Kind::History,
        vec![
            json!({"id":"changed","issue":{"id":"i-TST-4"},"actorId":"me","descriptionUpdatedBy":{"id":"b"}}),
            json!({"id":"own","issue":{"id":"i-ABC-1"},"actorId":"me","descriptionUpdatedBy":[{"id":"me"}],"updatedDescription":true}),
            json!({"id":"h","issue":{"id":"i-TST-1"},"actorId":"me","descriptionUpdatedBy":[{"id":"me"},{"id":"c"}],"updatedDescription":true,"fromTitle":"Before","toTitle":"After","fromPriority":0,"toPriority":2,"fromStateId":"s-TST","toStateId":"review"}),
        ],
    );
    keep(
        &raw,
        Kind::Relation,
        vec![
            json!({"id":"r","type":"blocks","issue":{"id":"i-TST-2"},"relatedIssue":{"id":"i-TST-1"}}),
            json!({"id":"d","type":"duplicate","issue":{"id":"i-TST-1"},"relatedIssue":{"id":"i-TST-3"}}),
            json!({"id":"s","type":"similar","issue":{"id":"i-TST-1"},"relatedIssue":{"id":"i-TST-4"}}),
            json!({"id":"x","type":"related","issue":{"id":"there","identifier":"XYZ-2","title":"Away","url":"https://example.org/away"},"relatedIssue":{"id":"i-TST-1"}}),
        ],
    );
    keep(
        &raw,
        Kind::Link,
        vec![
            json!({"id":"l","issue":{"id":"i-TST-1"},"url":"https://example.org","title":"Read","subtitle":"Now","creator":{"id":"me"}}),
        ],
    );
    keep(&raw, Kind::Cycle, vec![json!({"id":"cy","number":1})]);

    let mut choices = suggest(&raw).unwrap();
    assert_eq!(choices.me.as_deref(), Some("me"));
    assert!(choices.crew.is_empty());
    assert_eq!(choices.type_group.as_deref(), Some("g"));
    assert_eq!(choices.area_group.as_deref(), Some("areas"));
    choices.crew.insert("a".into(), "agent-a".into());
    choices.crew.insert("b".into(), "agent-b".into());
    choices.started.insert("review".into(), StatusKind::Review);
    let report = translate(&raw, &choices, s, &|_| {}).unwrap();
    assert_eq!(report.made[&Kind::Issue], 5, "{report:?}");
    assert_eq!(report.kept_only[&Kind::Issue], 2);
    assert_eq!(
        s.view_issue("TST-4").unwrap().description,
        "See [old](https://linear.app/test/issue/OLD-5/a) and [TST-5](https://linear.app/test/issue/TST-5/a)."
    );
    assert_eq!(
        report
            .odd
            .iter()
            .filter(|o| o.kind == Kind::Issue && o.what == "issue link")
            .count(),
        1
    );
    assert_eq!(report.kept_only[&Kind::Cycle], 1);
    assert_eq!(report.kept_only[&Kind::Comment], 1);
    assert_eq!(report.kept_only.get(&Kind::Label), Some(&1), "{report:?}");
    assert_eq!(report.kept_only.get(&Kind::State), Some(&1));
    assert!(
        report
            .odd
            .iter()
            .any(|o| o.kind == Kind::State && o.id == "unusable")
    );
    assert_eq!(
        report
            .odd
            .iter()
            .filter(|o| o.kind == Kind::Issue && o.what == "newKey")
            .count(),
        1
    );
    for word in ["title", "parent", "relation", "content", "XYZ-3"] {
        assert!(
            report
                .odd
                .iter()
                .any(|o| o.what == word || o.why.contains(word)),
            "{word} {report:?}"
        );
    }
    let basics = s.basics(CopyKind::Test).unwrap();
    assert_eq!(basics.projects.len(), 1);
    let p = &basics.projects[0];
    assert_eq!(
        (&*p.goal, &*p.state, p.lead.as_deref(), p.priority),
        (
            " Goal\n TST-1 [TST-5](https://linear.app/test/issue/TST-5/a) ",
            "planned",
            Some("agent-a"),
            3
        )
    );
    assert_eq!(
        (p.starts_on.as_deref(), p.due_on.as_deref()),
        (Some("2026-01-01"), Some("2026-02-01"))
    );
    assert!(p.agreement.is_empty() && p.labels.len() == 1);
    assert_eq!(number(s, "SELECT count(*) FROM project_teams"), 1);
    assert_eq!(
        number(s, "SELECT next_number FROM teams WHERE prefix='TST'"),
        100
    );
    assert_eq!(
        number(
            s,
            "SELECT count(*) FROM labels WHERE name='Deck' AND pick_one=0"
        ),
        2
    );
    assert_eq!(
        number(
            s,
            "SELECT count(*) FROM labels WHERE name='Task' AND pick_one=1 AND team_id IS NULL"
        ),
        1
    );
    assert!(
        basics
            .teams
            .iter()
            .all(|t| t.statuses.iter().filter(|x| x.name == "Done").count() == 1)
    );
    let statuses = &basics
        .teams
        .iter()
        .find(|t| t.prefix == "TST")
        .unwrap()
        .statuses;
    assert!(
        statuses.iter().position(|s| s.name == "Look")
            < statuses.iter().position(|s| s.name == "Later")
    );
    let i = s.view_issue("OLD-7").unwrap();
    assert_eq!(
        number(s, "SELECT count(*) FROM issues WHERE board_order=-4.25"),
        1
    );
    assert_eq!(i.area.as_deref(), Some("Deck"));
    assert_eq!(i.id, "TST-1");
    assert_eq!(
        i.title.split_whitespace().collect::<Vec<_>>(),
        ["Deck", "one"]
    );
    assert_eq!(
        i.description,
        "  @Captain\r\nTST-2 https://linear.app/test/issue/XYZ-3 "
    );
    assert_eq!(
        (
            i.kind.as_deref(),
            i.priority,
            i.estimate,
            i.due_on.as_deref()
        ),
        (Some("task"), 2, Some(2.5), Some("2027-01-01"))
    );
    assert_eq!(i.created_at, -500);
    assert_eq!(i.parent.as_deref(), Some("TST-2"));
    assert_eq!(i.status_kind, "review");
    assert_eq!(i.owners, ["agent-a", "agent-b"]);
    assert!(i.claim.is_none() && i.outside && i.labels.len() == 2);
    assert_eq!(i.blocked_by, ["TST-2"]);
    assert!(
        i.links
            .iter()
            .any(|l| l.kind == "duplicate_of" && l.issue == "TST-3")
    );
    assert!(
        i.links
            .iter()
            .any(|l| l.kind == "related" && l.issue == "TST-4")
    );
    assert_eq!(i.comments.len(), 2);
    assert_eq!(i.comments[0].author, "agent-a");
    assert_eq!(i.comments[1].author, "agent-b");
    assert!(
        i.comments[1].body.contains("agent-a")
            && i.comments[1].body.contains("said")
            && i.comments[1].body.ends_with("  answer\n")
    );
    assert!(s.view_issue("TST-4").unwrap().outside);
    let j = s.view_issue("TST-2").unwrap();
    assert_eq!(j.title, "Two\u{a0}words");
    assert!(report.odd.iter().any(|o| o.what == "newEmptyKey"));
    assert!(j.outside && j.created_by.contains("Helper") && j.owners.is_empty());
    assert!(j.comments[0].outside && j.comments[0].author.contains("Guest"));
    let k = s.view_issue("ABC-1").unwrap();
    assert_eq!(k.owners, ["agent-b"]);
    assert_eq!(k.project, i.project);
    assert!(!k.outside && k.area.as_deref() == Some("Deck"));
    assert!(
        s.history(Some("TST-2"), None, 20)
            .unwrap()
            .iter()
            .any(|h| h.what == "assigned" && h.outside)
    );
    let history = s.history(Some("TST-1"), None, 20).unwrap();
    assert!(history.iter().any(|h| h.before.as_deref() == Some("Before")
        && h.after.as_deref() == Some("After")
        && h.outside
        && !h.can_undo));
    assert!(history.iter().any(|h| h.before.as_deref() == Some("Done")
        && h.after.as_deref() == Some("Look")
        && h.outside));
    let links = s.links("TST-1").unwrap();
    assert!(
        links
            .iter()
            .any(|l| l.title.contains("XYZ-2") && l.title.contains("Away") && l.outside)
    );
    assert!(
        links
            .iter()
            .any(|l| l.title == "Read" && l.subtitle.as_deref() == Some("Now"))
    );
    assert_eq!(
        raw.get(Kind::Issue, "i-TST-1").unwrap().unwrap()["title"],
        first["title"]
    );
    s.fold_in_the_log().unwrap();
    let database = s.dir().join("nonlinear.db");
    let bytes = std::fs::read(&database).unwrap();
    let again = translate(&raw, &choices, s, &|_| {}).unwrap();
    s.fold_in_the_log().unwrap();
    assert!(bytes == std::fs::read(&database).unwrap());
    assert_eq!(again, report);
    assert_eq!(s.basics(CopyKind::Test).unwrap(), basics);
    assert_eq!(s.view_issue("TST-1").unwrap(), i);
    assert_eq!(s.history(Some("TST-1"), None, 20).unwrap(), history);
}

#[test]
fn a_project_can_come_alone_and_a_file_can_be_missing() {
    let b = Bench::empty();
    let s = &b.store;
    let raw = Pages {
        store: s,
        ctx: &owner_ctx(),
    };
    team(&raw, "TST");
    keep(&raw, Kind::Project, vec![project()]);
    let mut i = issue("TST", 1);
    i["description"] = json!(
        "![Deck](https://uploads.linear.app/a/one.png)\n![Lost](https://uploads.linear.app/a/lost.png)\n![Second](https://uploads.linear.app/a/two.png)"
    );
    keep(&raw, Kind::Issue, vec![i]);
    let (sha, _) = s.save_blob(raw.ctx, &b"test file"[..]).unwrap();
    keep(
        &raw,
        Kind::Comment,
        vec![
            json!({"id":"c","issueId":"i-TST-1","body":"[https://uploads.linear.app/a/one.png](https://uploads.linear.app/a/one.png)"}),
        ],
    );
    let saved =
        |url: &str| Ok((url != "https://uploads.linear.app/a/lost.png").then(|| sha.clone()));
    let report = translate_with_files(&raw, &Default::default(), s, &|_| {}, &saved).unwrap();
    assert_eq!(report.made[&Kind::File], 2);
    let i = s.view_issue("TST-1").unwrap();
    assert!(i.project.is_some());
    assert_eq!(i.attachments.len(), 2);
    for file in &i.attachments {
        assert_eq!(file.versions[0].sha, sha);
        assert!(
            i.description
                .contains(&format!("/issue/TST-1/file/{}", file.id))
        );
    }
    let first = i
        .attachments
        .iter()
        .find(|file| file.name == "one.png")
        .unwrap();
    assert!(i.description.contains("Lost") && i.description.contains("missing"));
    assert!(
        report
            .odd
            .iter()
            .any(|o| o.kind == Kind::Project && o.why.contains("ABC"))
    );
    assert!(
        report
            .odd
            .iter()
            .any(|o| o.kind == Kind::Project && o.what == "lead")
    );
    assert!(report.odd.iter().any(|o| o.what == "file"));
    let before = s.basics(CopyKind::Test).unwrap();
    assert_eq!(
        i.comments[0].body,
        format!(
            "[https://uploads.linear.app/a/one.png](/issue/TST-1/file/{})",
            first.id
        )
    );
    let again = translate(&raw, &Default::default(), s, &|_| {}).unwrap();
    assert_eq!(again, report);
    assert_eq!(s.basics(CopyKind::Test).unwrap(), before);
    assert_eq!(s.view_issue("TST-1").unwrap(), i);
}
