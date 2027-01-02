//! Teams, their statuses, and issues.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::collections::HashSet;
use std::sync::{Arc, Mutex};

use nonlinear_core::testing::{Agent, Bench, owner_ctx, stands_alone};
use nonlinear_core::{
    Actor, Clock, CoreError, Ctx, GAP, IssueView, ListFilter, NewAsk, NewCrew, NewHandoff,
    NewIssue, QUIET, Sign,
};
use rusqlite::Params;
use rusqlite::trace::{TraceEvent, TraceEventCodes};
use serde_json::{Value, json};

fn new_issue(title: &str) -> NewIssue {
    NewIssue {
        fields: Vec::new(),
        team: Some("TST".into()),
        title: title.into(),
        description: String::new(),
        kind: None,
        area: None,
        priority: 0,
        project: None,
        milestone: None,
        parent: None,
        labels: Vec::new(),
        done_means: Vec::new(),
        touches: Vec::new(),
        outside: false,
        status: None,
        owners: Vec::new(),
        cycle: None,
        estimate: None,
        starts_on: None,
        due_on: None,
        files: Vec::new(),
    }
}

/// Tests reuse titles, so this files an issue even if it looks like a duplicate.
fn create(b: &Bench, new: NewIssue) -> String {
    b.store.create_issue(&owner_ctx(), new, true).unwrap()
}

fn refused(b: &Bench, new: NewIssue) -> CoreError {
    b.store.create_issue(&owner_ctx(), new, false).unwrap_err()
}

fn view(b: &Bench, id: &str) -> IssueView {
    b.store.view_issue(id).unwrap()
}

fn invalid(error: CoreError) -> String {
    match error {
        CoreError::Invalid(message) | CoreError::InvalidField { message, .. } => message,
        other => panic!("expected Invalid, got {other:?}"),
    }
}

fn not_found(error: CoreError) -> String {
    match error {
        CoreError::NotFound(message) => message,
        other => panic!("expected NotFound, got {other:?}"),
    }
}

fn forbidden(error: CoreError) {
    assert!(matches!(error, CoreError::Forbidden(_)), "{error:?}");
}

fn count(b: &Bench, table: &str) -> i64 {
    b.store
        .read(|c| Ok(c.query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r.get(0))?))
        .unwrap()
}

/// Changes the database the way a later task's call will.
fn seed(b: &Bench, sql: &str) {
    b.store
        .write(&owner_ctx(), "seed", &sql, |tx| {
            tx.conn.execute_batch(sql)?;
            tx.event("seed", None, json!(null), json!(null))
        })
        .unwrap();
}

/// The database id of an issue of team TST.
fn row(b: &Bench, number: i64) -> i64 {
    b.store
        .read(|c| {
            Ok(c.query_row(
                "SELECT issues.id FROM issues JOIN teams ON teams.id = team_id
                 WHERE prefix = 'TST' AND number = ?1",
                [number],
                |r| r.get(0),
            )?)
        })
        .unwrap()
}

fn listed(b: &Bench, ctx: &Ctx, filter: ListFilter) -> Vec<String> {
    let issues = b.store.list_issues(ctx, filter).unwrap();
    issues.into_iter().map(|i| i.id).collect()
}

fn all(b: &Bench) -> Vec<String> {
    listed(b, &owner_ctx(), ListFilter::default())
}

fn labelled(b: &Bench, labels: &[&str]) -> IssueView {
    let mut new = new_issue("Labelled");
    new.labels = labels.iter().map(|l| (*l).into()).collect();
    let id = create(b, new);
    view(b, &id)
}

fn claim(b: &Bench, number: i64, agent: &Agent) {
    let id = format!("TST-{number}");
    b.store.claim(&agent.ctx(), &id, false, &[]).unwrap();
}

#[test]
fn only_work_under_a_current_claim_skips_triage() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let parent = b.issue("Parent");
    use nonlinear_core::{Change, Edit, Field, InboxFilter, What};
    let status = b
        .store
        .read(|conn| {
            Ok(conn.query_row(
                "SELECT id FROM statuses WHERE kind='triage' AND hidden=1",
                [],
                |row| row.get(0),
            )?)
        })
        .unwrap();
    b.store
        .edit(
            &owner_ctx(),
            &[Edit {
                what: What::Status(status),
                changes: vec![Change {
                    field: Field::Hidden,
                    from: true.into(),
                    to: false.into(),
                }],
            }],
        )
        .unwrap();
    let own = create(&b, new_issue("Filed by the owner"));
    assert_eq!(view(&b, &own).status_kind, "todo");
    let mut new = new_issue("A finding");
    new.parent = Some(parent.clone());
    let file = |new| {
        let id = b.store.create_issue(&a.ctx(), new, true).unwrap();
        view(&b, &id).status_kind
    };
    assert_eq!(file(new.clone()), "triage");
    b.store.claim(&a.ctx(), &parent, false, &[]).unwrap();
    assert_eq!(file(new.clone()), "todo");
    new.outside = true;
    assert_eq!(file(new), "triage");
    let mut urgent = new_issue("Urgent");
    urgent.priority = 1;
    assert_eq!(file(urgent), "triage");
    let queue = b.store.triage(&owner_ctx(), None).unwrap();
    assert_eq!(
        queue.waiting.last().unwrap().found_at.as_ref(),
        Some(&parent)
    );
    let arrivals = b
        .store
        .inbox(InboxFilter::Everything, None, 10)
        .unwrap()
        .lines;
    assert_eq!(
        arrivals.iter().map(|entry| entry.count).collect::<Vec<_>>(),
        [1, 2]
    );
    assert!(arrivals[0].issue.is_some() && arrivals[1].issue.is_none());
}

#[test]
fn triage_is_one_decision_even_when_it_comments_or_links() {
    use nonlinear_wire::{TriageAnswer::*, TriageRule};
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let other = b.agent("agent-b", "one");
    let original = b.issue("Original");
    seed(&b, "UPDATE statuses SET hidden=0 WHERE kind='triage'");
    let file = |ctx: &Ctx, outside| {
        let mut new = new_issue("Finding");
        new.outside = outside;
        b.store.create_issue(ctx, new, true).unwrap()
    };
    let id = file(&a.ctx(), false);
    let outside = file(&other.ctx(), true);
    let from = TriageRule {
        needs: vec![],
        agents_wait: true,
        sorted_by: None,
        also: vec![],
    };
    b.store
        .set_triage_rule(
            &owner_ctx(),
            "TST",
            &from,
            &TriageRule {
                sorted_by: Some(a.id),
                also: vec![],
                ..from.clone()
            },
        )
        .unwrap();
    let take = Take { to: "To do".into() };
    for protected in [&id, &outside] {
        assert!(matches!(
            b.store.stuck(&a.ctx(), protected, Some("Waiting")),
            Err(CoreError::StandDown {
                code: nonlinear_core::StandDownCode::Triage,
                ..
            })
        ));
        assert!(matches!(
            b.store.done(&a.ctx(), protected, "Finished"),
            Err(CoreError::StandDown {
                code: nonlinear_core::StandDownCode::Triage,
                ..
            })
        ));
        assert!(
            b.store
                .judge(&a.ctx(), std::slice::from_ref(protected), &take)
                .is_err()
        );
    }
    let incoming = file(&other.ctx(), false);
    b.store
        .judge(
            &a.ctx(),
            &[incoming],
            &Decline {
                why: "Already fixed".into(),
            },
        )
        .unwrap();
    // With two who sort, each issue goes to one of them, and never to the one that filed it.
    let one = TriageRule {
        sorted_by: Some(a.id),
        ..from.clone()
    };
    let both = TriageRule {
        also: vec![other.id],
        ..one.clone()
    };
    b.store
        .set_triage_rule(&owner_ctx(), "TST", &one, &both)
        .unwrap();
    let third = b.agent("agent-c", "one");
    let more = [file(&third.ctx(), false), file(&third.ctx(), false)];
    let sorter = |id: &String| {
        let waiting = b.store.triage(&owner_ctx(), None).unwrap().waiting;
        waiting
            .into_iter()
            .find(|one| one.issue.id == *id)
            .unwrap()
            .sorter
    };
    assert_eq!(sorter(&id).as_deref(), Some("agent-b"));
    assert_eq!(sorter(&outside), None);
    let went = more.each_ref().map(|one| sorter(one).unwrap());
    assert_ne!(went[0], went[1]);
    let (its, others) = if went[0] == "agent-a" {
        (&more[0], &more[1])
    } else {
        (&more[1], &more[0])
    };
    let judge = |id: &String| {
        b.store.judge(
            &a.ctx(),
            std::slice::from_ref(id),
            &Take { to: "To do".into() },
        )
    };
    judge(its).unwrap();
    assert!(matches!(judge(others), Err(CoreError::Forbidden(_))));
    // Nobody waits for one that has gone.
    b.store.sign_off(&other.ctx()).unwrap();
    judge(others).unwrap();
    b.store
        .set_triage_rule(&owner_ctx(), "TST", &both, &one)
        .unwrap();
    let notice = b.store.notice_for(other.id).unwrap().unwrap();
    assert!(
        notice
            .line
            .contains(&nonlinear_wire::by_an_agent("agent-a")),
        "{}",
        notice.line
    );
    let ids = std::slice::from_ref(&id);
    for decision in [
        Decline {
            why: "No longer needed".into(),
        },
        Duplicate {
            of: original.clone(),
        },
        AskBack {
            question: "Which version?".into(),
            from: None,
        },
        take,
    ] {
        let events = b.store.judge(&owner_ctx(), ids, &decision).unwrap();
        assert!(!events.is_empty());
        if matches!(decision, AskBack { .. }) {
            assert!(
                b.store.triage(&owner_ctx(), None).unwrap().waiting[0]
                    .away
                    .is_some()
            );
            assert!(b.store.judge(&owner_ctx(), ids, &decision).is_err());
        }
        let undone = b.store.undo(&owner_ctx(), events[0], None).unwrap();
        let restored = view(&b, &id);
        assert_eq!(restored.status_kind, "triage");
        assert!(restored.comments.is_empty() && restored.links.is_empty());
        let redone = b.store.undo(&owner_ctx(), undone.events[0], None).unwrap();
        assert!(b.store.judge(&owner_ctx(), ids, &decision).is_err());
        b.store.undo(&owner_ctx(), redone.events[0], None).unwrap();
    }
    b.store
        .judge(
            &owner_ctx(),
            ids,
            &PutAway {
                until: None,
                until_ms: Some(b.store.now() + 1000),
                from: None,
            },
        )
        .unwrap();
    assert_eq!(
        b.store.snoozed().unwrap(),
        [(id.clone(), Some(b.store.now() + 1000))]
    );
    b.store.comment(&a.ctx(), &id, "Details").unwrap();
    b.pass(1001);
    b.store.tick().unwrap();
    assert!(b.store.snoozed().unwrap().is_empty());
    assert_eq!(count(&b, "events WHERE kind='issue.woke'"), 1);
    assert!(
        b.store.triage(&owner_ctx(), None).unwrap().waiting[0]
            .away
            .is_none()
    );
}

#[test]
fn a_template_copies_the_work_without_bypassing_triage() {
    use nonlinear_wire::{DefaultFor, IssueShape, IssueTemplate, TrashKind};
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    seed(&b, "UPDATE statuses SET hidden=0 WHERE kind='triage'");
    seed(&b, "INSERT INTO labels(name) VALUES('Report')");
    let mut form = IssueTemplate {
        team: Some("TST".into()),
        name: "Bug".into(),
        shape: IssueShape {
            labels: vec!["Report".into()],
            title: "Fallback".into(),
            description: "Steps".into(),
            priority: 2,
            kind: Some("Defect".into()),
            owner: Some("agent-a".into()),
            done_means: vec!["Works".into()],
            default_for: DefaultFor::Agents,
            ..Default::default()
        },
        ..Default::default()
    };
    assert!(b.store.save_template(&a.ctx(), None, &form).is_err());
    form.id = b.store.save_template(&owner_ctx(), None, &form).unwrap().id;
    b.store.rename_crew(&owner_ctx(), a.id, "agent-b").unwrap();
    b.agent("agent-a", "two");
    form.shape.owner = Some("agent-b".into());
    assert_eq!(
        b.store
            .templates(nonlinear_core::Actor::Owner, None)
            .unwrap()[0]
            .shape
            .owner,
        form.shape.owner
    );
    let mut request = new_issue("Reported");
    request.done_means.push("Checked".into());
    let filed = b.store.file(&a.ctx(), request.clone(), true, &[]).unwrap();
    assert!(filed.in_triage);
    assert_eq!(filed.template, Some(form.id));
    assert_eq!(view(&b, &filed.id).labels, ["Report"]);
    let listed = b
        .store
        .create_many(&a.ctx(), vec![request.clone()], vec![None], true)
        .unwrap();
    let (one, listed) = (view(&b, &filed.id), view(&b, &listed[0]));
    assert_eq!(
        (&listed.labels, &listed.owners, listed.done_means.len()),
        (&one.labels, &one.owners, one.done_means.len())
    );
    b.store.trash(&owner_ctx(), TrashKind::Label, "1").unwrap();
    let explicit = b
        .store
        .file_with_template(&a.ctx(), new_issue(""), true, &[], Some("bug"), None)
        .unwrap();
    assert_eq!(view(&b, &explicit.id).title, "Fallback");
    assert!(explicit.incomplete_template);
    assert!(view(&b, &explicit.id).labels.is_empty());
    request.outside = true;
    assert!(
        b.store
            .file_with_template(&a.ctx(), request, true, &[], Some("Bug"), None)
            .is_err()
    );
    let mut changed = form.clone();
    changed.shape.description.clear();
    b.store
        .save_template(&owner_ctx(), Some(&form), &changed)
        .unwrap();
    assert!(
        b.store
            .save_template(&owner_ctx(), Some(&form), &form)
            .is_err()
    );
    b.store
        .trash(&owner_ctx(), TrashKind::Template, &form.id.to_string())
        .unwrap();
    assert!(b.store.templates(Actor::Owner, None).unwrap().is_empty());
    let trash = b.store.trashed().unwrap();
    let item = trash
        .items
        .iter()
        .find(|item| item.kind == TrashKind::Template)
        .unwrap();
    assert!(item.event > 0);
    let old = view(&b, &filed.id);
    assert_eq!(
        (old.title.as_str(), old.description.as_str(), old.priority),
        ("Reported", "Steps", 2)
    );
    assert_eq!(old.owners, ["agent-b"]);
    assert_eq!(old.done_means.len(), 2);
    b.store
        .put_back(&owner_ctx(), TrashKind::Template, &form.id.to_string())
        .unwrap();
    assert_eq!(b.store.templates(Actor::Owner, None).unwrap(), [changed]);
}

#[test]
fn numbers_count_up_per_team() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    assert_eq!(b.issue("one"), "TST-1");
    assert_eq!(b.issue("two"), "TST-2");
    let mut other = new_issue("three");
    other.team = Some("oth".into());
    assert_eq!(create(&b, other), "OTH-1");
}

#[test]
fn a_new_team_has_the_nine_statuses_with_triage_hidden() {
    let b = Bench::quick();
    let statuses: Vec<(String, String, bool)> = b
        .store
        .read(|c| {
            let mut statement =
                c.prepare("SELECT name, kind, hidden FROM statuses ORDER BY position")?;
            let rows = statement
                .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
                .collect::<Result<_, _>>()?;
            Ok(rows)
        })
        .unwrap();
    let expected = [
        ("Triage", "triage"),
        ("Backlog", "backlog"),
        ("To do", "todo"),
        ("In progress", "progress"),
        ("In review", "review"),
        ("Needs a check", "needs_check"),
        ("Done", "done"),
        ("Canceled", "canceled"),
        ("Duplicate", "duplicate"),
    ]
    .map(|(name, kind)| (name.to_string(), kind.to_string(), kind == "triage"));
    assert_eq!(statuses, expected);
    let rules: String = b
        .store
        .read(|c| Ok(c.query_row("SELECT proof_rules FROM teams", [], |r| r.get(0))?))
        .unwrap();
    assert_eq!(
        serde_json::from_str::<serde_json::Value>(&rules).unwrap(),
        json!({ "docs": "checks", "chore": "checks", "*": "agent" })
    );
}

#[test]
fn only_the_owner_adds_a_team() {
    let b = Bench::quick();
    let agent = b.agent("agent-a", "one");
    let ctx = agent.ctx();
    forbidden(b.store.add_team(&ctx, "OTH", "Other").unwrap_err());
    assert_eq!(count(&b, "teams"), 1);
}

#[test]
fn a_prefix_is_short_stored_in_capitals_and_never_used_twice() {
    let b = Bench::quick();
    for bad in ["", "1AB", "A-B", "ABCDEFGH", "A B", "É", " AB"] {
        invalid(b.store.add_team(&owner_ctx(), bad, "Name").unwrap_err());
    }
    invalid(b.store.add_team(&owner_ctx(), "ok", "  ").unwrap_err());
    b.store.add_team(&owner_ctx(), "ab12345", " Name ").unwrap();
    let stored: (String, String) = b
        .store
        .read(|c| {
            Ok(c.query_row(
                "SELECT prefix, name FROM teams WHERE prefix != 'TST'",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )?)
        })
        .unwrap();
    assert_eq!(stored, ("AB12345".into(), "Name".into()));
    let mut new = new_issue("x");
    new.team = Some("ab12345".into());
    assert_eq!(create(&b, new), "AB12345-1");
    assert_eq!(view(&b, "ab12345-1").id, "AB12345-1");
    invalid(
        b.store
            .add_team(&owner_ctx(), "Ab12345", "Two")
            .unwrap_err(),
    );
    seed(&b, "UPDATE teams SET trashed_at = 1");
    invalid(
        b.store
            .add_team(&owner_ctx(), "AB12345", "Two")
            .unwrap_err(),
    );
    b.store.add_team(&owner_ctx(), "Z", "One letter").unwrap();
}

#[test]
fn ids_ignore_capitals() {
    let b = Bench::quick();
    b.issue("one");
    assert_eq!(view(&b, "tst-1").id, "TST-1");
    assert_eq!(view(&b, "  Tst-1 ").id, "TST-1");
}

#[test]
fn an_unknown_id_says_so_plainly() {
    let b = Bench::quick();
    assert_eq!(
        not_found(b.store.view_issue("tst-99").unwrap_err()),
        "There is no issue TST-99."
    );
    assert_eq!(
        not_found(b.store.view_issue("NOPE-1").unwrap_err()),
        "There is no issue NOPE-1."
    );
    not_found(
        b.store
            .view_issue("TST-99999999999999999999999")
            .unwrap_err(),
    );
    for bad in ["", "TST", "TST-", "-1", "TST-x", "TST-+1", "1-1", "T T-1"] {
        let message = invalid(b.store.view_issue(bad).unwrap_err());
        assert!(message.contains("ABC-12"), "{message}");
    }
}

#[test]
fn an_issue_in_the_trash_says_so() {
    let b = Bench::quick();
    b.issue("one");
    seed(&b, "UPDATE issues SET trashed_at = 1");
    let message = not_found(b.store.view_issue("TST-1").unwrap_err());
    assert!(message.contains("in Trash"), "{message}");
    let error = b.store.comment(&owner_ctx(), "TST-1", "hello").unwrap_err();
    not_found(error);
    assert!(all(&b).is_empty());

    // A team in the trash takes its issues with it.
    seed(
        &b,
        "UPDATE issues SET trashed_at = NULL; UPDATE teams SET trashed_at = 1",
    );
    let message = not_found(b.store.view_issue("TST-1").unwrap_err());
    assert!(message.contains("in Trash"), "{message}");
    assert!(all(&b).is_empty());
    assert!(b.store.areas(None).unwrap().is_empty());
}

#[test]
fn a_new_issue_starts_in_to_do_with_every_field() {
    let b = Bench::quick();
    let parent = b.issue("parent");
    seed(
        &b,
        "INSERT INTO projects(id, team_id, name) SELECT 7, id, 'p' FROM teams",
    );
    let new = NewIssue {
        fields: Vec::new(),
        team: Some("tst".into()),
        title: "  A title\t ".into(),
        description: "  -x \"$(y)\"\n\n".into(),
        kind: Some("  BUG ".into()),
        area: Some(" Login ".into()),
        priority: 4,
        project: Some(7),
        milestone: None,
        parent: Some(parent.to_lowercase()),
        labels: Vec::new(),
        done_means: vec![" second ".into(), "first".into()],
        touches: vec![" b.rs ".into(), "a.rs".into()],
        outside: false,
        status: None,
        owners: Vec::new(),
        cycle: None,
        estimate: None,
        starts_on: None,
        due_on: None,
        files: Vec::new(),
    };
    let now = b.clock.now();
    let id = create(&b, new);
    let issue = view(&b, &id);
    assert_eq!(issue.team, "TST");
    assert_eq!(issue.title, "A title");
    assert_eq!(issue.description, "  -x \"$(y)\"\n\n");
    assert_eq!(issue.kind.as_deref(), Some("bug"));
    assert_eq!(issue.area.as_deref(), Some("Login"));
    assert_eq!(issue.status, "To do");
    assert_eq!(issue.status_kind, "todo");
    assert_eq!(issue.priority, 4);
    assert_eq!(issue.project, Some(7));
    assert_eq!(issue.parent.as_deref(), Some("TST-1"));
    let lines: Vec<&str> = issue.done_means.iter().map(|d| d.text.as_str()).collect();
    assert_eq!(lines, ["second", "first"]);
    assert_eq!(issue.done_means[0].met_at, None);
    assert_eq!(issue.done_means[0].proof, None);
    assert_eq!(issue.touches, ["b.rs", "a.rs"]);
    assert_eq!(issue.proof_level, "agent");
    assert_eq!(issue.created_by, "owner");
    assert_eq!(issue.created_at, now);
    assert_eq!(issue.updated_at, now);
    assert_eq!(issue.finished_at, None);
    assert_eq!((issue.stuck, issue.stuck_at), (None, None));
    assert_eq!((issue.estimate, issue.due_on), (None, None));
    assert!(issue.claim.is_none() && issue.handoffs.is_empty());
    assert!(issue.owners.is_empty() && issue.blocked_by.is_empty());
    assert!(issue.comments.is_empty() && issue.labels.is_empty());
    assert!(!issue.outside);

    let sent = serde_json::to_value(view(&b, &id)).unwrap();
    assert_eq!(sent["type"], json!("bug"));
    assert!(sent.get("kind").is_none());
    let back: IssueView = serde_json::from_value(sent).unwrap();
    assert_eq!(back.kind.as_deref(), Some("bug"));
}

#[test]
fn a_bad_new_issue_is_refused_and_uses_no_number() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    seed(
        &b,
        "INSERT INTO projects(id, team_id, name) SELECT 7, id, 'p' FROM teams WHERE prefix = 'OTH'",
    );
    for title in ["", "   ", "a\nb", "a\rb", "a\u{2028}b", &"é".repeat(501)] {
        invalid(refused(&b, new_issue(title)));
    }
    let mut new = new_issue("x");
    new.priority = 5;
    invalid(refused(&b, new));
    for project in [7, 8] {
        let mut new = new_issue("x");
        new.project = Some(project);
        not_found(refused(&b, new));
    }
    let mut new = new_issue("x");
    new.parent = Some("TST-50".into());
    assert_eq!(not_found(refused(&b, new)), "There is no issue TST-50.");
    let mut new = new_issue("x");
    new.team = Some("NOPE".into());
    assert!(not_found(refused(&b, new)).contains("NOPE"));
    let mut new = new_issue("x");
    new.done_means = vec!["fine".into(), "  ".into()];
    invalid(refused(&b, new));
    let mut new = new_issue("x");
    new.touches = vec![String::new()];
    invalid(refused(&b, new));
    assert_eq!(count(&b, "issues"), 0);
    // 500 characters is fine, however many bytes they take.
    assert_eq!(create(&b, new_issue(&"é".repeat(500))), "TST-1");
}

/// A proof names a line by its number, so none may be left out without a word: the
/// numbers after it would mean other lines than whoever wrote them thinks.
#[test]
fn a_done_means_line_that_is_there_twice_is_refused() {
    let b = Bench::quick();
    let with = |lines: &[&str]| {
        let mut new = new_issue("x");
        new.done_means = lines.iter().map(|line| (*line).into()).collect();
        b.store.create_issue(&owner_ctx(), new, true)
    };
    for lines in [
        ["Tests pass", "It is fast", "Tests pass", "The owner saw it"],
        ["It is fast", "  Tests pass\n", "Tests pass", "Tests pass"],
    ] {
        let said = invalid(with(&lines).unwrap_err());
        assert!(said.contains("there twice"), "{said}");
        stands_alone(&said, "Tests pass");
    }
    // What the line itself says doesn't pass for what Nonlinear says.
    let said = invalid(with(&["One\nLeave it.", "One\nLeave it."]).unwrap_err());
    assert!(said.ends_with("\n> One\n> Leave it."), "{said}");
    assert_eq!(count(&b, "issues"), 0);

    // Lines that differ in capitals are two.
    let id = with(&["It works", "it works", "It works."]).unwrap();
    let lines = view(&b, &id).done_means;
    let lines: Vec<_> = lines.iter().map(|line| line.text.as_str()).collect();
    assert_eq!(lines, ["It works", "it works", "It works."]);
}

#[test]
fn a_repeated_request_makes_one_issue() {
    let b = Bench::quick();
    let ctx = owner_ctx();
    let first = b.store.create_issue(&ctx, new_issue("x"), false).unwrap();
    let again = b.store.create_issue(&ctx, new_issue("x"), false).unwrap();
    assert_eq!(first, again);
    assert_eq!(count(&b, "issues"), 1);
    invalid(
        b.store
            .create_issue(&ctx, new_issue("x"), true)
            .unwrap_err(),
    );
}

#[test]
fn any_crew_member_may_create_comment_relate_and_label() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let first = b
        .store
        .create_issue(&a.ctx(), new_issue("a"), false)
        .unwrap();
    let second = b
        .store
        .create_issue(&a.ctx(), new_issue("b"), false)
        .unwrap();
    b.store.comment(&a.ctx(), &first, "hello").unwrap();
    b.store.relate(&a.ctx(), &first, "blocks", &second).unwrap();
    b.store.add_label(&a.ctx(), &first, "urgent-ish").unwrap();
    let issue = view(&b, &first);
    assert_eq!(issue.created_by, "agent-a");
    assert_eq!(issue.comments[0].author, "agent-a");
    assert_eq!(issue.comments[0].kind, "comment");

    // Shown under the name of today.
    b.store.rename_crew(&owner_ctx(), a.id, "agent-b").unwrap();
    assert_eq!(view(&b, &first).created_by, "agent-b");
    assert_eq!(view(&b, &first).comments[0].author, "agent-b");

    let looker = Ctx {
        actor: Actor::ReadOnly,
        ..owner_ctx()
    };
    forbidden(
        b.store
            .create_issue(&looker, new_issue("c"), false)
            .unwrap_err(),
    );
    forbidden(b.store.comment(&looker, &first, "no").unwrap_err());
}

#[test]
fn a_comment_is_kept_as_written_and_cannot_be_blank() {
    let b = Bench::quick();
    let id = b.issue("x");
    for blank in ["", "  \n\t "] {
        invalid(b.store.comment(&owner_ctx(), &id, blank).unwrap_err());
    }
    let long = format!("  - \"$(x)\"\n{}\n", "y".repeat(1_000_000));
    b.clock.advance(5);
    b.store.comment(&owner_ctx(), &id, &long).unwrap();
    let issue = view(&b, &id);
    assert_eq!(issue.comments.len(), 1);
    assert_eq!(issue.comments[0].body, long);
    assert_eq!(issue.comments[0].at, b.clock.now());
    assert_eq!(issue.updated_at, b.clock.now());
    assert!(issue.created_at < issue.updated_at);
    seed(&b, "UPDATE comments SET trashed_at = 1");
    assert!(view(&b, &id).comments.is_empty());
}

#[test]
fn set_status_moves_and_keeps_the_finishing_time() {
    let b = Bench::quick();
    let id = b.issue("x");
    for kind in ["done", "canceled", "duplicate"] {
        b.clock.advance(10);
        b.store.set_status(&owner_ctx(), &id, kind).unwrap();
        let issue = view(&b, &id);
        assert_eq!(issue.status_kind, kind);
        assert_eq!(issue.finished_at, Some(b.clock.now()));
        assert_eq!(issue.updated_at, b.clock.now());
        assert!(all(&b).is_empty());
    }
    b.clock.advance(10);
    let system = Ctx {
        actor: Actor::System,
        ..owner_ctx()
    };
    b.store.set_status(&system, &id, "review").unwrap();
    let issue = view(&b, &id);
    assert_eq!(
        (issue.status_kind.as_str(), issue.finished_at),
        ("review", None)
    );
    assert_eq!(all(&b), std::slice::from_ref(&id));

    let events = count(&b, "events");
    b.clock.advance(10);
    b.store.set_status(&owner_ctx(), &id, "review").unwrap();
    assert_eq!(count(&b, "events"), events);
    assert_eq!(view(&b, &id).updated_at, issue.updated_at);
}

#[test]
fn set_status_is_refused_when_it_should_be() {
    let b = Bench::quick();
    let id = b.issue("x");
    let a = b.agent("agent-a", "one");
    forbidden(b.store.set_status(&a.ctx(), &id, "done").unwrap_err());
    let message = invalid(b.store.set_status(&owner_ctx(), &id, "Done").unwrap_err());
    for kind in [
        "backlog",
        "todo",
        "progress",
        "review",
        "needs_check",
        "done",
    ] {
        assert!(message.contains(kind), "{message}");
    }
    invalid(b.store.set_status(&owner_ctx(), &id, "triage").unwrap_err());
    assert_eq!(view(&b, &id).status_kind, "todo");
}

#[test]
fn blocks_cannot_go_in_a_circle() {
    let b = Bench::quick();
    let (one, two, three) = (b.issue("a"), b.issue("b"), b.issue("c"));
    b.store.relate(&owner_ctx(), &one, "blocks", &two).unwrap();
    b.store
        .relate(&owner_ctx(), &two, "blocks", &three)
        .unwrap();
    let message = invalid(
        b.store
            .relate(&owner_ctx(), &three, "blocks", &one)
            .unwrap_err(),
    );
    for id in [&one, &two, &three] {
        assert!(message.contains(id.as_str()), "{message}");
    }
    invalid(
        b.store
            .relate(&owner_ctx(), &two, "blocks", &one)
            .unwrap_err(),
    );
    invalid(
        b.store
            .relate(&owner_ctx(), &one, "blocks", &one)
            .unwrap_err(),
    );
    assert_eq!(count(&b, "relations"), 2);
    // Two ways to the same issue are not a circle.
    b.store
        .relate(&owner_ctx(), &one, "blocks", &three)
        .unwrap();
}

#[test]
fn relations_are_recorded_once() {
    let b = Bench::quick();
    let (one, two) = (b.issue("a"), b.issue("b"));
    b.clock.advance(10);
    b.store.relate(&owner_ctx(), &one, "related", &two).unwrap();
    assert_eq!(view(&b, &one).updated_at, b.clock.now());
    assert_eq!(view(&b, &two).updated_at, b.clock.now());
    let (events, then) = (count(&b, "events"), b.clock.now());
    b.clock.advance(10);
    b.store.relate(&owner_ctx(), &one, "related", &two).unwrap();
    b.store.relate(&owner_ctx(), &two, "related", &one).unwrap();
    assert_eq!(count(&b, "relations"), 1);
    assert_eq!(count(&b, "events"), events);
    assert_eq!(view(&b, &one).updated_at, then);
    assert!(view(&b, &two).blocked_by.is_empty());

    b.store
        .relate(&owner_ctx(), &one, "duplicate", &two)
        .unwrap();
    assert_eq!(view(&b, &one).status_kind, "todo");
    assert_eq!(view(&b, &two).status_kind, "todo");
    let message = invalid(
        b.store
            .relate(&owner_ctx(), &one, "causes", &two)
            .unwrap_err(),
    );
    assert!(message.contains("blocks"), "{message}");
    invalid(
        b.store
            .relate(&owner_ctx(), &one, "related", &one)
            .unwrap_err(),
    );
    not_found(
        b.store
            .relate(&owner_ctx(), &one, "related", "TST-9")
            .unwrap_err(),
    );
}

#[test]
fn only_open_blockers_block() {
    let b = Bench::quick();
    let blocked = b.issue("blocked");
    let blockers: Vec<String> = ["open", "done", "canceled", "duplicate", "trashed"]
        .iter()
        .map(|title| {
            let id = b.issue(title);
            b.store
                .relate(&owner_ctx(), &id, "blocks", &blocked)
                .unwrap();
            id
        })
        .collect();
    assert_eq!(view(&b, &blocked).blocked_by, blockers);
    for (id, kind) in blockers[1..4].iter().zip(["done", "canceled", "duplicate"]) {
        b.store.set_status(&owner_ctx(), id, kind).unwrap();
    }
    seed(
        &b,
        "UPDATE issues SET trashed_at = 1 WHERE title = 'trashed'",
    );
    assert_eq!(view(&b, &blocked).blocked_by, [blockers[0].clone()]);
}

#[test]
fn a_pick_one_group_keeps_one_label() {
    let b = Bench::quick();
    let id = b.issue("x");
    b.store
        .add_label(&owner_ctx(), &id, "Type › Feature")
        .unwrap();
    b.store.add_label(&owner_ctx(), &id, "loose").unwrap();
    b.clock.advance(10);
    b.store.add_label(&owner_ctx(), &id, "type›bug").unwrap();
    let issue = view(&b, &id);
    assert_eq!(issue.labels, ["loose", "Type › bug"]);
    assert_eq!(issue.updated_at, b.clock.now());
}

#[test]
fn labels_are_found_without_regard_to_capitals() {
    let b = Bench::quick();
    let issue = labelled(&b, &["Area › Écran", "Plain", "AREA  ›  écran ", "plain"]);
    assert_eq!(issue.labels, ["Area › Écran", "Plain"]);
    assert_eq!(count(&b, "labels"), 2);
    let events: i64 = b
        .store
        .read(|c| {
            Ok(c.query_row(
                "SELECT count(*) FROM events WHERE kind = 'label.create'",
                [],
                |r| r.get(0),
            )?)
        })
        .unwrap();
    assert_eq!(events, 2);

    let events = count(&b, "events");
    let before = issue.updated_at;
    b.clock.advance(10);
    b.store.add_label(&owner_ctx(), &issue.id, "PLAIN").unwrap();
    assert_eq!(count(&b, "events"), events);
    assert_eq!(view(&b, &issue.id).updated_at, before);

    // A label for every team is used, not copied.
    seed(&b, "INSERT INTO labels(name) VALUES('Everywhere')");
    assert_eq!(labelled(&b, &["everywhere"]).labels, ["Everywhere"]);
    assert_eq!(count(&b, "labels"), 3);

    // Another team's label of the same name is its own.
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let mut new = new_issue("x");
    new.team = Some("OTH".into());
    new.labels = vec!["plain".into()];
    let other = create(&b, new);
    assert_eq!(view(&b, &other).labels, ["plain"]);
    assert_eq!(count(&b, "labels"), 4);

    for bad in ["", " ", "› x", "x ›", "a › b › c", "a\nb"] {
        invalid(b.store.add_label(&owner_ctx(), &issue.id, bad).unwrap_err());
    }
}

#[test]
fn the_label_of_the_team_itself_comes_before_one_for_every_team() {
    let b = Bench::quick();
    seed(
        &b,
        "INSERT INTO labels(name) VALUES('SAME');
         INSERT INTO labels(team_id, name) SELECT id, 'Same' FROM teams;
         INSERT INTO labels(grp, name) VALUES('KIND', 'Shared');
         INSERT INTO labels(team_id, grp, name) SELECT id, 'Kind', 'Ours' FROM teams",
    );
    let issue = labelled(&b, &["same", "kind › new"]);
    // A new label takes the team's own spelling of its group too.
    assert_eq!(issue.labels, ["Kind › new", "Same"]);
}

#[test]
fn the_last_label_of_a_group_wins_in_a_new_issue() {
    let b = Bench::quick();
    let issue = labelled(&b, &["Type › Feature", "Size › Small", "Type › Bug"]);
    assert_eq!(issue.labels, ["Size › Small", "Type › Bug"]);
}

#[test]
fn a_repeated_label_keeps_its_last_place_and_its_first_spelling() {
    let b = Bench::quick();
    let issue = labelled(&b, &["Size › Small", "Size › Large", " size›SMALL"]);
    assert_eq!(issue.labels, ["Size › Small"]);
    assert_eq!(count(&b, "labels"), 2);
}

/// However many labels an issue gets, the team's are read once.
#[test]
fn the_labels_of_a_team_are_read_once_for_a_new_issue() {
    let b = Bench::quick();
    let labels: Vec<String> = (0..40)
        .map(|n| match n % 4 {
            0 => format!("Group {n} › One"),
            1 => format!("Group › {n}"),
            _ => format!("Loose {n}"),
        })
        .collect();
    let read = |new: NewIssue| {
        let statements = listen(&b);
        create(&b, new);
        let statements = statements.lock().unwrap();
        let about_labels = |sql: &&String| sql.contains("FROM labels");
        statements.iter().filter(about_labels).count()
    };
    let mut new = new_issue("inside");
    new.labels.clone_from(&labels);
    assert_eq!(read(new), 1);
    assert_eq!(count(&b, "labels"), 40);
    let all: Vec<&str> = labels.iter().map(String::as_str).collect();
    assert_eq!(read(from_outside(&all, None)), 1);
    assert_eq!(count(&b, "labels"), 40);
    // One without labels has no use for them.
    assert_eq!(read(new_issue("none")), 0);
}

/// Nothing is looked up or saved for an issue that holds too much.
#[test]
fn an_issue_that_holds_too_much_is_refused_before_anything_else() {
    let b = Bench::quick();
    let many = |n: usize| (0..n).map(|n| format!("number {n}")).collect();
    let mut news = [new_issue("a"), new_issue("b"), new_issue("c")];
    news[0].labels = many(51);
    news[1].done_means = many(201);
    news[2].touches = many(501);
    for new in news {
        let statements = listen(&b);
        let message = invalid(refused(&b, new));
        assert!(message.contains("at most") || message.contains("up to"));
        let statements = statements.lock().unwrap();
        let of_the_issue = |sql: &&String| {
            ["labels", "teams", "INTO issues"]
                .iter()
                .any(|word| sql.contains(word))
        };
        assert_eq!(statements.iter().find(of_the_issue), None);
    }
}

#[test]
fn the_level_of_proof_follows_the_rules_unless_the_owner_wants_to_see() {
    let b = Bench::quick();
    let level = |kind: Option<&str>| {
        let mut new = new_issue("x");
        new.kind = kind.map(Into::into);
        create(&b, new)
    };
    let (docs, chore, bug, none) = (
        level(Some("Docs")),
        level(Some("chore")),
        level(Some("bug")),
        level(None),
    );
    assert_eq!(view(&b, &docs).proof_level, "checks");
    assert_eq!(view(&b, &chore).proof_level, "checks");
    assert_eq!(view(&b, &bug).proof_level, "agent");
    assert_eq!(view(&b, &none).proof_level, "agent");

    b.store
        .add_label(&owner_ctx(), &docs, "i WANT to see it")
        .unwrap();
    assert_eq!(view(&b, &docs).proof_level, "owner");
    assert_eq!(labelled(&b, &["I want to see it"]).proof_level, "owner");

    // Changing the rules later still counts.
    seed(
        &b,
        r#"UPDATE teams SET proof_rules = '{"bug":"owner","*":"checks"}'"#,
    );
    assert_eq!(view(&b, &bug).proof_level, "owner");
    assert_eq!(view(&b, &none).proof_level, "checks");
    assert_eq!(view(&b, &docs).proof_level, "owner");
    let stored: i64 = b
        .store
        .read(|c| {
            Ok(c.query_row(
                "SELECT count(*) FROM issues WHERE proof_level IS NOT NULL",
                [],
                |r| r.get(0),
            )?)
        })
        .unwrap();
    assert_eq!(stored, 2);
}

#[test]
fn outside_text_is_marked() {
    let b = Bench::quick();
    let mut new = new_issue("x");
    new.outside = true;
    let id = create(&b, new);
    b.store.comment(&owner_ctx(), &id, "mine").unwrap();
    let issue = row(&b, 1);
    seed(
        &b,
        &format!(
            "INSERT INTO comments(issue_id, author, body, outside, at)
             VALUES({issue}, 'system', 'theirs', 1, 9999999999999)"
        ),
    );
    let seen = view(&b, &id);
    assert!(seen.outside);
    let marks: Vec<(&str, &str, bool)> = seen
        .comments
        .iter()
        .map(|c| (c.author.as_str(), c.body.as_str(), c.outside))
        .collect();
    assert_eq!(
        marks,
        [("owner", "mine", false), ("system", "theirs", true)]
    );
}

#[test]
fn list_puts_urgent_first_then_priority_then_oldest() {
    let b = Bench::quick();
    let make = |priority: u8| {
        b.clock.advance(10);
        let mut new = new_issue("x");
        new.priority = priority;
        create(&b, new)
    };
    let none = make(0);
    let low = make(4);
    let medium = make(3);
    let high = make(2);
    let urgent = make(1);
    let later_urgent = make(1);
    assert_eq!(all(&b), [urgent, later_urgent, high, medium, low, none]);
}

#[test]
fn list_narrows_by_team_area_claim_owner_and_limit() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let agent = b.agent("agent-a", "one");
    let other_agent = b.agent("agent-b", "one");
    let with_area = |team: &str, area: Option<&str>| {
        b.clock.advance(10);
        let mut new = new_issue("x");
        new.team = Some(team.into());
        new.area = area.map(Into::into);
        create(&b, new)
    };
    let claimed = with_area("TST", Some("Écran"));
    let owned = with_area("TST", Some("écran"));
    let free = with_area("TST", Some("Sync"));
    let other = with_area("OTH", None);

    claim(&b, 1, &agent);
    let two = row(&b, 2);
    seed(
        &b,
        &format!(
            "INSERT INTO issue_owners(issue_id, crew_id) VALUES({two}, {}), ({two}, NULL)",
            agent.id
        ),
    );
    assert_eq!(view(&b, &owned).owners, ["owner", "agent-a"]);

    let filter = |f: fn(&mut ListFilter)| {
        let mut filter = ListFilter::default();
        f(&mut filter);
        filter
    };
    let mine = filter(|f| f.mine = true);
    assert_eq!(
        listed(&b, &agent.ctx(), mine.clone()),
        [claimed.clone(), owned.clone()]
    );
    assert!(listed(&b, &other_agent.ctx(), mine.clone()).is_empty());
    assert_eq!(
        listed(&b, &owner_ctx(), mine.clone()),
        std::slice::from_ref(&owned)
    );
    assert_eq!(
        listed(&b, &owner_ctx(), filter(|f| f.unclaimed = true)),
        [owned.clone(), free.clone(), other.clone()]
    );
    assert_eq!(
        listed(&b, &owner_ctx(), filter(|f| f.team = Some("oth".into()))),
        std::slice::from_ref(&other)
    );
    assert_eq!(
        listed(&b, &owner_ctx(), filter(|f| f.area = Some("ÉCRAN".into()))),
        [claimed.clone(), owned.clone()]
    );
    let narrowed = filter(|f| {
        f.area = Some("sync".into());
        f.limit = 1;
    });
    assert_eq!(
        listed(&b, &owner_ctx(), narrowed),
        std::slice::from_ref(&free)
    );
    assert_eq!(
        listed(&b, &owner_ctx(), filter(|f| f.limit = 2)),
        [claimed.clone(), owned]
    );
    assert_eq!(all(&b).len(), 4);
    let error = b
        .store
        .list_issues(&owner_ctx(), filter(|f| f.team = Some("NOPE".into())))
        .unwrap_err();
    assert!(not_found(error).contains("NOPE"));

    // A claim that has ended no longer counts.
    seed(&b, "UPDATE claims SET ended_at = 1");
    assert!(all(&b).contains(&claimed));
    assert_eq!(
        listed(&b, &owner_ctx(), filter(|f| f.unclaimed = true)).len(),
        4
    );
}

#[test]
fn areas_count_open_issues_by_name() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    for (team, area) in [
        ("TST", Some("Sync")),
        ("TST", Some("Login")),
        ("TST", Some("sync")),
        ("TST", None),
        ("TST", Some("Gone")),
        ("TST", Some("Binned")),
        ("OTH", Some("Sync")),
    ] {
        let mut new = new_issue("x");
        new.team = Some(team.into());
        new.area = area.map(Into::into);
        create(&b, new);
    }
    b.store.set_status(&owner_ctx(), "TST-5", "done").unwrap();
    seed(&b, "UPDATE issues SET trashed_at = 1 WHERE area = 'Binned'");
    let named = |list: &[(&str, u32)]| -> Vec<(String, u32)> {
        list.iter().map(|(a, n)| ((*a).into(), *n)).collect()
    };
    assert_eq!(
        b.store.areas(None).unwrap(),
        named(&[("Login", 1), ("Sync", 3)])
    );
    assert_eq!(
        b.store.areas(Some("tst")).unwrap(),
        named(&[("Login", 1), ("Sync", 2)])
    );
    not_found(b.store.areas(Some("NOPE")).unwrap_err());
}

#[test]
fn the_branch_name_holds_the_id() {
    let b = Bench::quick();
    let branch = |title: &str| view(&b, &b.issue(title)).branch_name;
    assert_eq!(
        branch("Two agents can't claim"),
        "tst-1-two-agents-cant-claim"
    );
    assert_eq!(
        branch("Écran: l’été, ‘déjà’ -- v2.0!"),
        "tst-2-ecran-lete-deja-v2-0"
    );
    assert_eq!(branch("🎉 --- !"), "tst-3");
    // Six characters of ID, then whole words up to 60.
    assert_eq!(
        branch(&"word ".repeat(30)),
        format!("tst-4{}", "-word".repeat(11))
    );
    let exact = format!("{} b", "a".repeat(54));
    assert_eq!(branch(&exact), format!("tst-5-{}", "a".repeat(54)));
    assert_eq!(
        branch(&"z".repeat(100)),
        format!("tst-6-{}", "z".repeat(54))
    );
}

#[test]
fn next_looks_up_the_newest_answer_by_index() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    b.issue("An issue");
    let question = NewAsk {
        issue: "TST-1".into(),
        question: "Which?".into(),
        choices: Vec::new(),
        pick: None,
        reason: None,
        meanwhile: None,
    };
    let question = b.store.ask(&a.ctx(), question).unwrap();
    b.store.answer(&owner_ctx(), question, "This.").unwrap();
    let statements = listen_to_reading(&b);
    assert_eq!(b.store.next(&a.ctx(), None, 0).unwrap().len(), 1);
    let statements = std::mem::take(&mut *statements.lock().unwrap());
    let asked = statements.iter().find(|sql| sql.contains("WITH newest"));
    let steps = plan(&b, asked.unwrap(), []);
    assert!(steps.contains("answers_by_issue"), "{steps}");
}

/// How SQLite says it will run a query, one line for each step.
fn plan(b: &Bench, sql: &str, values: impl Params) -> String {
    b.store
        .read(|c| {
            let mut statement = c.prepare(&format!("EXPLAIN QUERY PLAN {sql}"))?;
            let steps: Vec<String> = statement
                .query_map(values, |r| r.get(3))?
                .collect::<Result<_, _>>()?;
            Ok(steps.join("\n"))
        })
        .unwrap()
}

/// What is looked up for every issue in a list, as the store really asks it:
/// the start of each query, and the index it goes by.
#[test]
fn lookups_made_for_each_issue_use_an_index() {
    let b = Bench::quick();
    b.issue("An issue");
    let statements = listen_to_reading(&b);
    view(&b, "TST-1");
    all(&b);
    let statements = std::mem::take(&mut *statements.lock().unwrap());
    for (from, index) in [
        ("FROM comments", "comments_by_issue"),
        ("FROM done_means", "done_means_by_issue"),
        ("FROM relations r", "relations_by_to"),
        ("FROM named n", "named_by_to"),
        ("FROM handoffs", "handoffs_by_issue"),
        ("FROM claims JOIN crew", "one_live_claim"),
        ("FROM asks a", "asks_by_issue"),
        ("WITH ties", "issues_by_parent"),
        ("FROM attachments a", "attachments_by_issue"),
    ] {
        let asked: Vec<&String> = statements.iter().filter(|sql| sql.contains(from)).collect();
        // Once for the view, and once for the one issue in the list.
        assert_eq!(asked.len(), 2, "{from}: {statements:?}");
        for sql in asked {
            let steps = plan(&b, sql, []);
            assert!(steps.contains(index), "{index}: {steps}\n{sql}");
        }
    }
}

/// How long an issue was worked on leaves out the sleeps, which are looked up
/// among all of history.
#[test]
fn looking_up_the_sleeps_reads_nothing_else_of_history() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    // The sleeps are looked up once for each claim.
    let a = b.agent("agent-a", "family-x");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let statements = listen_to_reading(&b);
    b.store.time_spent(&id).unwrap();
    let statements = std::mem::take(&mut *statements.lock().unwrap());
    let sql = statements
        .iter()
        .find(|sql| sql.contains("clock.gap"))
        .expect("the query");
    let steps = plan(&b, sql, []);
    assert!(steps.contains("clock_gaps"), "{steps}");
    // And only those recorded during the claim.
    assert!(steps.contains("rowid>? AND rowid<?"), "{steps}");
}

/// The open questions are listed again and again, so that mustn't take longer
/// as closed ones pile up.
#[test]
fn listing_the_open_questions_reads_no_closed_one() {
    let b = Bench::quick();
    b.issue("An issue");
    let statements = listen_to_reading(&b);
    b.store.open_asks().unwrap();
    let statements = std::mem::take(&mut *statements.lock().unwrap());
    let sql = statements
        .iter()
        .find(|sql| sql.contains("FROM asks a"))
        .expect("the query");
    let steps = plan(&b, sql, []);
    assert!(steps.contains("a USING INDEX asks_open"), "{steps}");
    let made: String = b
        .store
        .read(|c| {
            let sql = "SELECT sql FROM sqlite_schema WHERE name = 'asks_open'";
            Ok(c.query_row(sql, [], |r| r.get(0))?)
        })
        .unwrap();
    assert!(made.ends_with("WHERE closed_at IS NULL"), "{made}");
}

/// Every reply asks whether there is something to tell, so that mustn't take
/// longer as answered questions pile up. Nor must a claim's look for one that
/// is still open.
#[test]
fn what_each_reply_looks_up_about_questions_uses_an_index() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    b.issue("Another");
    let a = b.agent("agent-a", "one");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let question = NewAsk {
        issue: id,
        question: "Which?".into(),
        choices: Vec::new(),
        pick: None,
        reason: None,
        meanwhile: None,
    };
    let ask = b.store.ask(&a.ctx(), question).unwrap();
    b.store.answer(&owner_ctx(), ask, "Yes").unwrap();
    let written = listen(&b);
    let read = listen_to_reading(&b);
    b.store.claim(&a.ctx(), "TST-2", false, &[]).unwrap();
    let notice = b.store.notice_for(a.id).unwrap().unwrap();
    b.store.told(a.id, &notice).unwrap();

    let mut statements = std::mem::take(&mut *written.lock().unwrap());
    statements.append(&mut read.lock().unwrap());
    let mut used = HashSet::new();
    for sql in statements.iter().filter(|sql| sql.contains("asks")) {
        for step in plan(&b, sql, []).lines() {
            // The table itself, or `a`, as it is called where it is joined.
            let table = step.split_whitespace().nth(1).unwrap_or_default();
            if !["asks", "a"].contains(&table) {
                continue;
            }
            let index = [
                "asks_by_issue",
                "asks_tell_reporter",
                "asks_untold",
                "asks_open",
                "asks_tell_reporter",
                "INTEGER PRIMARY KEY",
            ]
            .into_iter()
            .find(|index| step.contains(index));
            used.insert(index.unwrap_or_else(|| panic!("{step}\n{sql}")));
        }
    }
    assert!(used.contains("asks_untold"), "{used:?}");
    assert!(used.contains("asks_tell_reporter"), "{used:?}");
}

/// The index for the one thing asked about claims that have ended, how a crew
/// member's last claim on an issue went, used to look at that issue's only.
const PAST: &str = "claims_by_issue (issue_id=?)";
/// Of a program whose companion may still report.
const COMPANIONS: &str = "open_companions";
/// Of claims whose end the agent hasn't been told yet. One that was told isn't in it any more.
const UNTOLD: &str = "claims_end_untold";

/// The indexes that hold only what hasn't ended.
const LIVE: [&str; 4] = [
    "one_live_claim",
    "live_claims_by_session",
    "live_claims_by_expiry",
    "live_sessions_by_crew",
];

/// The same, for the connection that only looks.
fn listen_to_reading(b: &Bench) -> Arc<Mutex<Vec<String>>> {
    let heard = Arc::new(Mutex::new(Vec::new()));
    let list = Arc::clone(&heard);
    let write_down = move |event: TraceEvent<'_>| {
        if let TraceEvent::Stmt(statement, _) = event {
            list.lock().unwrap().extend(statement.expanded_sql());
        }
    };
    b.store
        .with_reader(|c| Ok(c.trace_v2(TraceEventCodes::SQLITE_TRACE_STMT, Some(write_down))?))
        .unwrap();
    heard
}

/// Writes down every statement the store runs from now on, with its values.
fn listen(b: &Bench) -> Arc<Mutex<Vec<String>>> {
    let heard = Arc::new(Mutex::new(Vec::new()));
    let list = Arc::clone(&heard);
    let write_down = move |event: TraceEvent<'_>| {
        if let TraceEvent::Stmt(statement, _) = event {
            list.lock().unwrap().extend(statement.expanded_sql());
        }
    };
    b.store
        .with_writer(|c| Ok(c.trace_v2(TraceEventCodes::SQLITE_TRACE_STMT, Some(write_down))?))
        .unwrap();
    heard
}

#[test]
fn an_outside_area_uses_the_first_spelling_without_sorting_the_team() {
    let b = Bench::quick();
    let mut new = new_issue("First");
    new.area = Some("Here".into());
    b.store.create_issue(&owner_ctx(), new, true).unwrap();
    let statements = listen(&b);
    let mut new = new_issue("Report");
    new.area = Some("HERE".into());
    new.outside = true;
    let id = b.store.create_issue(&owner_ctx(), new, true).unwrap();
    assert_eq!(view(&b, &id).area.as_deref(), Some("Here"));
    let statements = std::mem::take(&mut *statements.lock().unwrap());
    let sql = statements
        .iter()
        .find(|s| s.contains("SELECT area FROM issues"))
        .unwrap();
    let how = plan(&b, sql, []);
    assert!(
        how.contains("inside_areas (team_id=?)") && !how.contains("TEMP B-TREE"),
        "{how}"
    );
}

/// Every write, tick and sign does the housekeeping first, so none of it may
/// take longer as ended claims and sessions pile up. Only an agent acting on an
/// issue nobody has asks about ended claims, and then only that issue's.
/// An end hook can also look up past sessions of the run it names.
#[test]
fn no_write_tick_or_sign_reads_what_has_ended() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    let (a, z) = (b.agent("agent-a", "one"), b.agent("agent-z", "two"));
    let other = b.issue("Another");
    // One that never works on the first issue, so it may check it.
    let c = b.agent("agent-c", "two");
    let statements = listen(&b);
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    // A question on what it has, so that its next claim lets that go.
    let question = NewAsk {
        issue: id.clone(),
        question: "Which?".into(),
        choices: Vec::new(),
        pick: None,
        reason: None,
        meanwhile: None,
    };
    b.store.ask(&a.ctx(), question).unwrap();
    let claimed = b.store.claim(&a.ctx(), &other, false, &[]).unwrap();
    assert_eq!(claimed.let_go, std::slice::from_ref(&id));
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    assert!(b.store.claim(&z.ctx(), &id, false, &[]).is_err());
    b.store.heard(&a.session, Sign::Hook).unwrap();
    b.store
        .end_claim(&owner_ctx(), &id, Some(z.id), b.shown(&id).as_ref())
        .unwrap();
    let spot = nonlinear_core::Spot::look_up(&nonlinear_wire::Place {
        program: "program".into(),
        folder: b.dir.path().into(),
        worktree: None,
        session: Some("unknown".into()),
        program_run: None,
        settings: None,
    })
    .unwrap();
    for report in [
        nonlinear_core::Report::Ended,
        nonlinear_core::Report::Cleared,
    ] {
        assert!(
            !b.store
                .report(&a.ctx(), "program", &spot, report)
                .unwrap()
                .known
        );
    }
    // Asleep, a clock set back, and then a claim that runs out.
    b.sleep(GAP + 1);
    b.store.tick().unwrap();
    b.sleep(-GAP - 1);
    b.store.tick().unwrap();
    b.pass(QUIET + 1);
    assert_eq!(view(&b, &id).claim, None);
    for agent in [&a, &z] {
        let e = b.store.unclaim(&agent.ctx(), &id, None).unwrap_err();
        assert!(e.to_string().contains("Your claim on"), "{e}");
    }
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.store.sign_off(&z.ctx()).unwrap();
    // Handing off, proof, done, both verdicts and the owner's hand.
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let notes = NewHandoff {
        next: "The rest.".into(),
        ..NewHandoff::default()
    };
    b.store.handoff(&a.ctx(), &id, notes).unwrap();
    b.store.stuck(&a.ctx(), &id, Some("Hm.")).unwrap();
    b.store.resolve(&a.ctx(), &id, "Found why.").unwrap();
    for pass in [false, true] {
        b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
        b.store.done(&a.ctx(), &id, "Built it.").unwrap();
        b.store.prove(&a.ctx(), &id, None, "Seen.", None).unwrap();
        b.store.claim(&c.ctx(), &id, false, &[]).unwrap();
        b.store.check(&c.ctx(), &id, pass, "Looked.").unwrap();
    }
    b.store.claim(&a.ctx(), &other, false, &[]).unwrap();
    b.store
        .set_status(&owner_ctx(), &other, "needs_check")
        .unwrap();

    let statements = std::mem::take(&mut *statements.lock().unwrap());
    let mut used = HashSet::new();
    for sql in &statements {
        let word = sql.split_whitespace().next().unwrap_or_default();
        // "--" starts what SQLite runs for itself, such as inside search.
        if ["--", "BEGIN", "COMMIT", "SAVEPOINT", "RELEASE", "ROLLBACK"].contains(&word) {
            continue;
        }
        for step in plan(&b, sql, []).lines() {
            // Such as "SEARCH claims USING INDEX ...".
            let table = step.split_whitespace().nth(1).unwrap_or_default();
            if table == "session_runs" {
                assert!(step.contains("PRIMARY KEY (run=?)"), "{step}\n{sql}");
            }
            if !["claims", "sessions"].contains(&table) {
                continue;
            }
            // What asks for live claims must not go through the ended ones too.
            let indexes = if table == "claims" && sql.contains("claims.end_untold = 1") {
                &[UNTOLD][..]
            } else if sql.contains("ended_at IS NULL") {
                &LIVE[..]
            } else if sql.contains("companion_heard IS NOT NULL") {
                // A companion can go on after its shift. This index holds only those.
                &[COMPANIONS]
            } else {
                &[PAST]
            };
            let index = indexes.iter().find(|index| step.contains(**index));
            used.extend(index);
            let one_row = step.contains("sqlite_autoindex_sessions_1 (id=?)")
                || step.contains("INTEGER PRIMARY KEY (rowid=?)");
            assert!(index.is_some() || one_row, "{step}\n{sql}");
        }
    }
    let all = LIVE.iter().chain([&PAST, &COMPANIONS, &UNTOLD]);
    assert_eq!(used, all.collect(), "all of them are needed");
    for index in LIVE {
        let made: String = b
            .store
            .read(|c| {
                let sql = "SELECT sql FROM sqlite_schema WHERE type = 'index' AND name = ?1";
                Ok(c.query_row(sql, [index], |r| r.get(0))?)
            })
            .unwrap();
        assert!(made.ends_with("WHERE ended_at IS NULL"), "{made}");
    }
}

#[test]
fn an_ended_claim_is_not_mine_unless_i_own_the_issue() {
    let b = Bench::quick();
    let agent = b.agent("agent-a", "one");
    let _claimed = b.issue("claimed");
    let owned = b.issue("owned and claimed");
    claim(&b, 1, &agent);
    claim(&b, 2, &agent);
    let two = row(&b, 2);
    seed(
        &b,
        &format!(
            "INSERT INTO issue_owners(issue_id, crew_id) VALUES({two}, {});
             UPDATE claims SET ended_at = 1",
            agent.id
        ),
    );
    let mine = ListFilter {
        mine: true,
        ..ListFilter::default()
    };
    assert_eq!(listed(&b, &agent.ctx(), mine), [owned]);
}

#[test]
fn a_duplicate_is_saved() {
    let b = Bench::quick();
    let (one, two) = (b.issue("a"), b.issue("b"));
    b.store
        .relate(&owner_ctx(), &one, "duplicate", &two)
        .unwrap();
    let saved: (i64, i64, String) = b
        .store
        .read(|c| {
            Ok(
                c.query_row("SELECT from_id, to_id, kind FROM relations", [], |r| {
                    Ok((r.get(0)?, r.get(1)?, r.get(2)?))
                })?,
            )
        })
        .unwrap();
    assert_eq!(saved, (row(&b, 1), row(&b, 2), "duplicate".into()));
}

/// The history rows of one kind: the issue, what was before and what is after.
fn history(b: &Bench, kind: &str) -> Vec<(Option<i64>, serde_json::Value, serde_json::Value)> {
    let rows: Vec<(Option<i64>, String, String)> = b
        .store
        .read(|c| {
            let mut statement = c.prepare(
                "SELECT issue_id, before, after FROM events WHERE kind = ?1 ORDER BY id",
            )?;
            let rows = statement
                .query_map([kind], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
                .collect::<Result<_, _>>()?;
            Ok(rows)
        })
        .unwrap();
    let parse = |text: &str| serde_json::from_str(text).unwrap();
    rows.into_iter()
        .map(|(issue, before, after)| (issue, parse(&before), parse(&after)))
        .collect()
}

fn number(b: &Bench, sql: &str) -> i64 {
    b.store
        .read(|c| Ok(c.query_row(sql, [], |r| r.get(0))?))
        .unwrap()
}

#[test]
fn history_says_what_changed() {
    let b = Bench::quick();
    let team = number(&b, "SELECT id FROM teams");
    assert_eq!(
        history(&b, "team.add"),
        [(
            None,
            json!(null),
            json!({ "team": team, "prefix": "TST", "name": "Test" })
        )]
    );

    let (one, two) = (b.issue("a"), b.issue("b"));
    let (first, second) = (row(&b, 1), row(&b, 2));
    assert_eq!(
        history(&b, "issue.create")[0],
        (
            Some(first),
            json!(null),
            json!({ "issue": "TST-1", "title": "a" })
        )
    );

    b.store
        .add_label(&owner_ctx(), &one, "Type › Feature")
        .unwrap();
    b.store.add_label(&owner_ctx(), &one, "TYPE › Bug").unwrap();
    let feature = number(&b, "SELECT id FROM labels WHERE name = 'Feature'");
    let bug = number(&b, "SELECT id FROM labels WHERE name = 'Bug'");
    // The group is named as it is kept, however it was written this time.
    let made = |label: i64, name: &str| json!({ "label": label, "team": team, "group": "Type", "name": name });
    assert_eq!(
        history(&b, "label.create"),
        [
            (None, json!(null), made(feature, "Feature")),
            (None, json!(null), made(bug, "Bug")),
        ]
    );
    // What came on and what came off, each side as the way there.
    let labels = |add: Value, remove: Value| json!({ "fields": { "labels": { "add": add, "remove": remove } } });
    assert_eq!(
        history(&b, "issue.label"),
        [
            (
                Some(first),
                labels(json!([]), json!([feature])),
                labels(json!([feature]), json!([]))
            ),
            (
                Some(first),
                labels(json!([feature]), json!([bug])),
                labels(json!([bug]), json!([feature]))
            ),
        ]
    );

    b.store.set_status(&owner_ctx(), &one, "done").unwrap();
    let moved = history(&b, "issue.status");
    let [(issue, before, after)] = moved.as_slice() else {
        panic!("{moved:?}");
    };
    assert_eq!(*issue, Some(first));
    for (side, status, kind) in [(before, "To do", "todo"), (after, "Done", "done")] {
        assert_eq!(
            (&side["status"], &side["kind"]),
            (&json!(status), &json!(kind))
        );
        // For whoever takes it back: which one, and where in its column.
        assert!(side["fields"]["status"].is_number() || side["fields"]["status"].is_object());
        assert!(side["fields"]["order"].is_number());
    }

    b.store.relate(&owner_ctx(), &one, "blocks", &two).unwrap();
    let related = json!({ "from": "TST-1", "kind": "blocks", "to": "TST-2" });
    assert_eq!(
        history(&b, "issue.relate"),
        [
            (Some(first), json!(null), related.clone()),
            (Some(second), json!(null), related),
        ]
    );

    let comment = b.store.comment(&owner_ctx(), &two, "hello").unwrap();
    assert_eq!(
        history(&b, "comment.add"),
        [(Some(second), json!(null), json!({ "comment": comment }))]
    );
}

#[test]
fn history_keeps_the_level_of_proof_from_before() {
    let b = Bench::quick();
    let id = b.issue("x");
    b.store
        .add_label(&owner_ctx(), &id, "I want to see it")
        .unwrap();
    let label = number(&b, "SELECT id FROM labels");
    // No level of its own before: it followed the team's rules.
    assert_eq!(
        history(&b, "issue.label"),
        [(
            Some(row(&b, 1)),
            json!({
                "fields": { "labels": { "add": [], "remove": [label] }, "proof_level": null },
                "own_look": false
            }),
            json!({
                "fields": { "labels": { "add": [label], "remove": [] }, "proof_level": "owner" },
                "own_look": true
            })
        )]
    );
}

#[test]
fn the_first_status_of_a_kind_is_the_one_used() {
    let b = Bench::quick();
    // Added last, but placed before "To do" and after "In review".
    seed(
        &b,
        "INSERT INTO statuses(team_id, name, kind, position)
         SELECT id, 'First up', 'todo', 1 FROM teams;
         INSERT INTO statuses(team_id, name, kind, position)
         SELECT id, 'Second look', 'review', 99 FROM teams",
    );
    let id = b.issue("x");
    assert_eq!(view(&b, &id).status, "First up");
    b.store.set_status(&owner_ctx(), &id, "review").unwrap();
    assert_eq!(view(&b, &id).status, "In review");
    b.store.set_status(&owner_ctx(), &id, "todo").unwrap();
    assert_eq!(view(&b, &id).status, "First up");
}

#[test]
fn an_agent_limited_to_one_team_can_still_write_in_another() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let crew = NewCrew {
        name: "agent-a".into(),
        family: "one".into(),
        portrait: None,
        strengths: String::new(),
        account_label: None,
        teams: vec!["TST".into()],
    };
    let (agent, _) = b.store.add_crew(&owner_ctx(), crew).unwrap();
    let ctx = Ctx {
        actor: Actor::Crew(agent),
        ..owner_ctx()
    };
    let mut new = new_issue("x");
    new.team = Some("OTH".into());
    let id = b.store.create_issue(&ctx, new, false).unwrap();
    let ctx = Ctx {
        actor: Actor::Crew(agent),
        ..owner_ctx()
    };
    b.store.comment(&ctx, &id, "hello").unwrap();
    assert_eq!(view(&b, &id).comments[0].author, "agent-a");
}

#[test]
fn a_group_that_is_not_pick_one_keeps_several_labels() {
    let b = Bench::quick();
    let id = b.issue("x");
    let add = |label: &str| b.store.add_label(&owner_ctx(), &id, label).unwrap();
    add("Area › One");
    add("Area › Two");
    // New labels in a group are pick-one.
    assert_eq!(view(&b, &id).labels, ["Area › Two"]);
    assert_eq!(number(&b, "SELECT min(pick_one) FROM labels"), 1);

    seed(&b, "UPDATE labels SET pick_one = 0");
    add("Area › One");
    assert_eq!(view(&b, &id).labels, ["Area › One", "Area › Two"]);
    // New labels take the group's setting, so both of these stay.
    add("area › Three");
    add("Area › Four");
    assert_eq!(
        view(&b, &id).labels,
        ["Area › Four", "Area › One", "Area › Three", "Area › Two"]
    );
    assert_eq!(number(&b, "SELECT max(pick_one) FROM labels"), 0);

    // The first label of a new group is pick-one, and one with no group is not.
    add("Size › Small");
    add("loose");
    assert_eq!(
        number(&b, "SELECT pick_one FROM labels WHERE name = 'Small'"),
        1
    );
    assert_eq!(
        number(&b, "SELECT pick_one FROM labels WHERE name = 'loose'"),
        0
    );
}

#[test]
fn branch_names_keep_other_scripts_whole() {
    let b = Bench::quick();
    let branch = |title: &str| view(&b, &b.issue(title)).branch_name;
    assert_eq!(branch("Crème brûlée"), "tst-1-creme-brulee");
    assert_eq!(branch("हिन्दी शीर्षक"), "tst-2-हिन्दी-शीर्षक");
    assert_eq!(branch("ログインが壊れる"), "tst-3-ログインが壊れる");
    // A mark with no letter under it is not a word.
    assert_eq!(branch("Love ❤\u{fe0f} it"), "tst-4-love-it");
    assert_eq!(branch("a❤\u{fe0f}b"), "tst-5-a-b");
}

#[test]
fn labels_look_past_what_cannot_be_seen() {
    let b = Bench::quick();
    for written in [
        "I want to see it \u{200d}",
        "\u{200b} I want to see it",
        "I want  to \u{34f} see it",
    ] {
        let issue = labelled(&b, &[written]);
        assert_eq!(issue.proof_level, "owner", "{written:?}");
    }
    assert_eq!(count(&b, "labels"), 1);

    let issue = labelled(&b, &["Bug", "Bug \u{200d}", "\u{200c} bug"]);
    assert_eq!(issue.labels, ["Bug"]);
    let issue = labelled(&b, &["Type › Bug", "Type \u{200d} › Bug \u{fe0f}"]);
    assert_eq!(issue.labels, ["Type › Bug"]);
    assert_eq!(count(&b, "labels"), 3);

    let id = b.issue("x");
    for bad in [
        "\u{200d}",
        " \u{200b} \u{3164} ",
        "Type › \u{200d}",
        "\u{200d} › x",
    ] {
        invalid(b.store.add_label(&owner_ctx(), &id, bad).unwrap_err());
    }
    assert_eq!(count(&b, "labels"), 3);
}

#[test]
fn an_area_that_cannot_be_seen_is_no_area() {
    let b = Bench::quick();
    let in_area = |area: &str| {
        let mut new = new_issue("x");
        new.area = Some(area.into());
        create(&b, new)
    };
    let hidden = in_area(" \u{200d} \u{200b} ");
    let (first, second) = (in_area("Log in"), in_area("log \u{200d}  in \u{fe0f}"));
    assert_eq!(view(&b, &hidden).area, None);
    assert_eq!(b.store.areas(None).unwrap(), [("Log in".to_string(), 2)]);
    let filter = |area: &str| ListFilter {
        area: Some(area.into()),
        ..ListFilter::default()
    };
    assert_eq!(
        listed(&b, &owner_ctx(), filter("LOG IN \u{200c}")),
        [first, second]
    );
    assert_eq!(listed(&b, &owner_ctx(), filter("\u{200d}")).len(), 3);
}

#[test]
fn branch_names_only_take_accents_off_plain_latin_letters() {
    let b = Bench::quick();
    let branch = |title: &str| view(&b, &b.issue(title)).branch_name;
    assert_eq!(branch("йод ёлка"), "tst-1-йод-ёлка");
    assert_eq!(branch("ế Ñandú ά"), "tst-2-e-nandu-ά");
    // The same accents, typed apart from their letters.
    assert_eq!(branch("e\u{302}\u{301} и\u{306}"), "tst-3-e-й");
    assert_eq!(branch("1\u{fe0f}\u{20e3} fix"), "tst-4-1-fix");
    assert_eq!(branch("می\u{200c}روم"), "tst-5-میروم");
    assert_eq!(
        branch("\u{200d} co\u{ad}op\u{200b}er ate"),
        "tst-6-cooper-ate"
    );
}

#[test]
fn a_limit_and_an_area_give_the_first_matches_in_order() {
    let b = Bench::quick();
    let make = |area: &str, priority: u8| {
        b.clock.advance(10);
        let mut new = new_issue("x");
        new.area = Some(area.into());
        new.priority = priority;
        create(&b, new)
    };
    let last = make("Sync", 0);
    make("Login", 1);
    let third = make("sync", 3);
    make("Login", 2);
    let first = make("SYNC", 1);
    let second = make("Sync", 2);
    let narrowed = |limit: usize| {
        let filter = ListFilter {
            area: Some("sync".into()),
            limit,
            ..ListFilter::default()
        };
        listed(&b, &owner_ctx(), filter)
    };
    let matches = [first, second, third, last];
    assert_eq!(narrowed(0), matches);
    assert_eq!(narrowed(1), matches[..1]);
    assert_eq!(narrowed(3), matches[..3]);
    assert_eq!(narrowed(9), matches);
}

#[test]
fn one_flagged_label_makes_the_whole_group_pick_one() {
    let b = Bench::quick();
    seed(
        &b,
        "INSERT INTO labels(team_id, grp, pick_one, name) SELECT id, 'Stage', 1, 'Ours' FROM teams;
         INSERT INTO labels(grp, pick_one, name) VALUES('Stage', 0, 'Shared')",
    );
    for (first, then) in [("Ours", "Shared"), ("Shared", "Ours")] {
        let id = b.issue(first);
        for name in [first, then] {
            b.store
                .add_label(&owner_ctx(), &id, &format!("Stage › {name}"))
                .unwrap();
        }
        assert_eq!(view(&b, &id).labels, [format!("Stage › {then}")]);
    }
}

#[test]
fn a_new_label_takes_the_setting_of_the_whole_group() {
    let b = Bench::quick();
    // The team's own label has no flag and is the one looked at first.
    seed(
        &b,
        "INSERT INTO labels(team_id, grp, pick_one, name) SELECT id, 'Stage', 0, 'Ours' FROM teams;
         INSERT INTO labels(grp, pick_one, name) VALUES('Stage', 1, 'Shared')",
    );
    let issue = labelled(&b, &["Stage › Ours", "stage › New"]);
    assert_eq!(issue.labels, ["Stage › New"]);
    assert_eq!(
        number(&b, "SELECT pick_one FROM labels WHERE name = 'New'"),
        1
    );
}

#[test]
fn only_labels_the_team_can_use_make_a_group_pick_one() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    seed(
        &b,
        "INSERT INTO labels(team_id, grp, pick_one, name)
             SELECT id, 'Stage', 0, 'One' FROM teams WHERE prefix = 'TST';
         INSERT INTO labels(grp, pick_one, name) VALUES('Stage', 0, 'Two');
         INSERT INTO labels(team_id, grp, pick_one, name)
             SELECT id, 'Stage', 1, 'Theirs' FROM teams WHERE prefix = 'OTH';
         INSERT INTO labels(grp, pick_one, name, trashed_at) VALUES('Stage', 1, 'Gone', 1)",
    );
    let issue = labelled(&b, &["Stage › One", "Stage › Two"]);
    assert_eq!(issue.labels, ["Stage › One", "Stage › Two"]);
}

#[test]
fn a_group_with_all_its_labels_in_the_trash_is_new_again() {
    let b = Bench::quick();
    let issue = labelled(&b, &["Stage › Old", "loose"]);
    seed(&b, "UPDATE labels SET trashed_at = 1 WHERE name = 'Old'");
    // One at most, as in every new group. The one in the trash stays on: nobody sees it, and
    // whoever wants it back while there is another one is told so.
    for name in ["New", "Newer"] {
        b.store
            .add_label(&owner_ctx(), &issue.id, &format!("Stage › {name}"))
            .unwrap();
        let shown = view(&b, &issue.id).labels;
        assert_eq!(shown, ["loose".to_owned(), format!("Stage › {name}")]);
    }
    let old = "SELECT count(*) FROM issue_labels JOIN labels ON labels.id = label_id
               WHERE name = 'Old'";
    assert_eq!(number(&b, old), 1);
}

/// An outside issue of team TST with these labels and this area.
fn from_outside(labels: &[&str], area: Option<&str>) -> NewIssue {
    let mut new = new_issue("From outside");
    new.labels = labels.iter().map(|l| (*l).into()).collect();
    new.area = area.map(Into::into);
    new.outside = true;
    new
}

#[test]
fn an_outside_issue_cannot_make_a_label_or_an_area() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let mut theirs = new_issue("x");
    theirs.team = Some("OTH".into());
    theirs.area = Some("Elsewhere".into());
    theirs.labels = vec!["Theirs".into()];
    create(&b, theirs);
    let mut ours = new_issue("x");
    ours.area = Some("Binned".into());
    ours.labels = vec!["Old".into(), "Type › Bug".into()];
    create(&b, ours);
    // An area that only an outside issue is in.
    let mut outsider = new_issue("x");
    outsider.area = Some("Planted".into());
    let outsider = create(&b, outsider);
    seed(
        &b,
        "UPDATE issues SET outside = 1 WHERE area = 'Planted';
         UPDATE issues SET trashed_at = 1 WHERE area = 'Binned';
         UPDATE labels SET trashed_at = 1 WHERE name = 'Old'",
    );
    assert_eq!(view(&b, &outsider).area.as_deref(), Some("Planted"));

    let next = "SELECT next_number FROM teams WHERE prefix = 'TST'";
    let before = (
        number(&b, next),
        count(&b, "issues"),
        count(&b, "labels"),
        count(&b, "events"),
    );
    // A label that is new, another team's, in the trash, or in another group.
    for label in ["New", "Theirs", "Old", "Bug", "Kind › Bug", "Type › New"] {
        let message = invalid(refused(&b, from_outside(&["Type › Bug", label], None)));
        assert!(message.contains(&format!("\"{label}\"")), "{message}");
        assert!(message.contains("outside"), "{message}");
    }
    for area in ["New", "Elsewhere", "Binned", "Planted"] {
        let message = invalid(refused(&b, from_outside(&[], Some(area))));
        assert!(message.contains(&format!("\"{area}\"")), "{message}");
        assert!(message.contains("outside"), "{message}");
    }
    let after = (
        number(&b, next),
        count(&b, "issues"),
        count(&b, "labels"),
        count(&b, "events"),
    );
    assert_eq!(after, before);
}

#[test]
fn an_outside_issue_can_use_what_the_team_has() {
    let b = Bench::quick();
    let mut ours = new_issue("x");
    ours.area = Some("Log in".into());
    ours.labels = vec!["Type › Bug".into()];
    let ours = create(&b, ours);
    seed(&b, "INSERT INTO labels(name) VALUES('Everywhere')");
    // Finished issues count: only the trash and outside ones don't.
    b.store.set_status(&owner_ctx(), &ours, "done").unwrap();

    let new = from_outside(&["type › BUG", "everywhere"], Some(" LOG  IN "));
    let id = create(&b, new);
    assert_eq!(view(&b, &id).labels, ["Everywhere", "Type › Bug"]);
    assert_eq!(view(&b, &id).area.as_deref(), Some("Log in"));
    assert_eq!(count(&b, "labels"), 2);

    let id = create(&b, from_outside(&[], Some(" \u{200d} ")));
    assert_eq!(view(&b, &id).area, None);
}

#[test]
fn an_outside_issue_takes_the_spelling_of_the_team_area() {
    let b = Bench::quick();
    let in_area = |area: &str| {
        b.clock.advance(10);
        let mut new = new_issue("x");
        new.area = Some(area.into());
        create(&b, new)
    };
    // Older than the one whose spelling counts, but from outside or in the trash.
    in_area("LogiN");
    in_area("LOgin");
    seed(
        &b,
        "UPDATE issues SET outside = 1 WHERE area = 'LogiN';
         UPDATE issues SET trashed_at = 1 WHERE area = 'LOgin'",
    );
    let oldest = in_area("Login");
    let newer = in_area("LOGIN");

    b.clock.advance(10);
    let id = create(&b, from_outside(&[], Some("lOG\u{202e}IN")));
    assert_eq!(view(&b, &id).area.as_deref(), Some("Login"));

    // Leaves the new issue as the only open one in the area.
    for finished in [&oldest, &newer] {
        b.store.set_status(&owner_ctx(), finished, "done").unwrap();
    }
    b.store.set_status(&owner_ctx(), "TST-1", "done").unwrap();
    assert_eq!(b.store.areas(None).unwrap(), [("Login".to_string(), 1)]);
}

#[test]
fn a_title_that_looks_blank_is_refused() {
    let b = Bench::quick();
    for blank in ["\u{200b}", " \u{200d} \u{3164} ", "\u{2067}\u{2069}"] {
        assert_eq!(
            invalid(refused(&b, new_issue(blank))),
            "A title can't be empty.",
            "{blank:?}"
        );
    }
    assert_eq!(count(&b, "issues"), 0);
}

#[test]
fn a_title_cannot_change_which_way_text_reads() {
    let b = Bench::quick();
    for hidden in ('\u{202a}'..='\u{202e}').chain('\u{2066}'..='\u{2069}') {
        assert_eq!(
            invalid(refused(&b, new_issue(&format!("a{hidden}b")))),
            "A title can't contain hidden characters that change which way text reads.",
            "{hidden:?}"
        );
    }
    assert_eq!(count(&b, "issues"), 0);
    for title in [
        "שלום مرحبا",
        "a\u{200e}b\u{200f}c",
        "می\u{200c}روم",
        "👩\u{200d}💻 \u{2764}\u{fe0f}",
        "a\u{200b}b",
    ] {
        let id = create(&b, new_issue(title));
        assert_eq!(view(&b, &id).title, title);
    }
}

#[test]
fn a_title_cannot_hold_control_characters() {
    let b = Bench::quick();
    for title in ["\u{1}", "a\u{1b}[31mb", "a\tb"] {
        assert_eq!(
            invalid(refused(&b, new_issue(title))),
            "A title can't contain tabs or other hidden control characters.",
            "{title:?}"
        );
    }
    assert_eq!(count(&b, "issues"), 0);
    let id = create(&b, new_issue("  a title  "));
    assert_eq!(id, "TST-1");
    assert_eq!(view(&b, &id).title, "a title");
}

#[test]
fn a_team_name_is_checked_like_a_crew_name() {
    let b = Bench::empty();
    let add = |prefix: &str, name: &str| b.store.add_team(&owner_ctx(), prefix, name);
    for bad in [
        "",
        "\u{200d}",
        " \u{3164} ",
        "a\tb",
        "a\nb",
        "a\u{2028}b",
        "a\u{200b}b",
        "a\u{202e}b",
        "a\u{2066}b",
        &"é".repeat(101),
    ] {
        invalid(add("TST", bad).unwrap_err());
    }
    assert_eq!(count(&b, "teams"), 0);
    add("TSTA", "Owner").unwrap();
    add("TSTB", "System").unwrap();
    add("TSTC", "می\u{200c}روم").unwrap();
    add("TSTD", &"é".repeat(100)).unwrap();
}

/// A new crew member that works in these teams, or in all of them if none.
fn working_in(b: &Bench, teams: &[&str]) -> Ctx {
    let new = NewCrew {
        name: format!("agent {}", count(b, "crew")),
        family: "a family".into(),
        portrait: None,
        strengths: String::new(),
        account_label: None,
        teams: teams.iter().map(|team| (*team).into()).collect(),
    };
    let (id, _) = b.store.add_crew(&owner_ctx(), new).unwrap();
    Ctx {
        actor: Actor::Crew(id),
        ..owner_ctx()
    }
}

fn without_a_team(b: &Bench, ctx: &Ctx) -> Result<String, CoreError> {
    let new = NewIssue {
        team: None,
        ..new_issue("No team named")
    };
    let ctx = Ctx {
        request_id: None,
        ..ctx.clone()
    };
    b.store.create_issue(&ctx, new, true)
}

#[test]
fn an_issue_without_a_team_goes_to_the_only_one_there_is() {
    let b = Bench::empty();
    let anywhere = working_in(&b, &[]);
    let none = invalid(without_a_team(&b, &anywhere).unwrap_err());
    assert!(none.contains("No teams yet"), "{none}");
    // One that is in the trash was there, and can come back.
    b.store.add_team(&owner_ctx(), "OLD", "Old").unwrap();
    b.store
        .trash(&owner_ctx(), nonlinear_core::TrashKind::Team, "OLD")
        .unwrap();
    let in_the_trash = "All teams are in Trash. The owner must restore a team or add one.";
    for ctx in [&anywhere, &owner_ctx()] {
        assert_eq!(invalid(without_a_team(&b, ctx).unwrap_err()), in_the_trash);
    }
    // One that was removed for good can't come back, so nothing is said of it.
    let old = nonlinear_core::TrashId {
        kind: nonlinear_core::TrashKind::Team,
        id: "OLD".into(),
    };
    let seen = nonlinear_core::testing::shown(&b.store, &[old]);
    assert!(b.store.empty_trash(&owner_ctx(), &seen).unwrap().finished);
    let none = invalid(without_a_team(&b, &anywhere).unwrap_err());
    assert!(none.contains("No teams yet"), "{none}");

    b.store.add_team(&owner_ctx(), "TST", "Test").unwrap();
    assert_eq!(without_a_team(&b, &owner_ctx()).unwrap(), "TST-1");
    assert_eq!(without_a_team(&b, &anywhere).unwrap(), "TST-2");

    // With more teams it is a guess, unless the agent works in only one.
    for prefix in ["TSU", "TSV"] {
        b.store.add_team(&owner_ctx(), prefix, "Another").unwrap();
    }
    let (in_one, in_two) = (working_in(&b, &["TSV"]), working_in(&b, &["TSV", "TSU"]));
    assert_eq!(without_a_team(&b, &in_one).unwrap(), "TSV-1");
    for (ctx, named) in [
        (&owner_ctx(), "several: TST, TSU, TSV."),
        (&anywhere, "several: TST, TSU, TSV."),
        (&in_two, "several: TSU, TSV."),
    ] {
        let why = invalid(without_a_team(&b, ctx).unwrap_err());
        assert!(why.contains(named), "{why}");
    }

    // A team in the trash is no choice.
    seed(&b, "UPDATE teams SET trashed_at = 1 WHERE prefix = 'TSV'");
    assert_eq!(without_a_team(&b, &in_two).unwrap(), "TSU-1");
    let gone = invalid(without_a_team(&b, &in_one).unwrap_err());
    assert!(gone.contains("in Trash"), "{gone}");
}

#[test]
fn replacing_a_default_moves_only_the_chosen_audience_in_one_undo() {
    use nonlinear_wire::{DefaultFor, IssueTemplate};
    let b = Bench::quick();
    let make = |name: &str, who| {
        let mut form = IssueTemplate {
            name: name.into(),
            ..Default::default()
        };
        form.shape.default_for = who;
        form.id = b.store.save_template(&owner_ctx(), None, &form).unwrap().id;
        form
    };
    let old = make("First", DefaultFor::Both);
    let next = make("Second", DefaultFor::Nobody);
    let mut changed = next.clone();
    changed.shape.default_for = DefaultFor::Agents;
    let replace = |who| {
        b.store.save_template_replacing(
            &owner_ctx(),
            Some(&next),
            &changed,
            &[(old.id, old.name.clone(), who)],
        )
    };
    assert!(replace(DefaultFor::Agents).is_err());
    assert!(
        b.store
            .save_template(&owner_ctx(), Some(&next), &changed)
            .is_err()
    );
    let saved = replace(DefaultFor::Both).unwrap();
    let all = || b.store.templates(Actor::Owner, None).unwrap();
    assert_eq!(all()[0].shape.default_for, DefaultFor::Owner);
    assert_eq!(all()[1], changed);
    b.store.undo(&owner_ctx(), saved.events[0], None).unwrap();
    assert_eq!(all(), [old, next]);
}
