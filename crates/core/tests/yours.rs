//! Owner choices that could silently replace work from another window.
#![allow(clippy::unwrap_used)]

mod common;

use common::bin::{empty, trash, trashed};
use nonlinear_core::TrashKind;
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_wire::SavedView;
use serde_json::json;

#[test]
fn a_stale_view_cannot_replace_a_newer_one_and_trash_keeps_the_columns() {
    let b = Bench::quick();
    let table = json!({"columns":["in_status","own 2","due"],"widths":{"due":120,"own 2":96},"sort":{"by":"own 2","isDown":true}});
    let view = SavedView {
        id: 0,
        revision: 0,
        name: "By day".into(),
        icon: "list".into(),
        team: None,
        project: None,
        view: json!({"v":2,"filter":[],"layout":"table"}),
        table: table.clone(),
    };
    let mut missing = view.clone();
    missing.team = Some(999);
    assert!(matches!(
        b.store.save_view(&owner_ctx(), missing),
        Err(nonlinear_core::CoreError::NotFound(_))
    ));
    let agent = b.agent("agent-a", "one");
    let mut scoped = view.clone();
    scoped.view["filter"] = json!([{"by":"owner","is":false,"any":["agent-a"]}]);
    scoped.team = Some(1);
    let (id, events) = b.store.save_view(&owner_ctx(), scoped).unwrap();
    trash(&b, TrashKind::Team, "TST");
    assert!(b.store.saved_views().unwrap().is_empty());
    assert!(b.store.undo(&owner_ctx(), events[0], None).is_err());
    let (replacement, _) = b.store.save_view(&owner_ctx(), view.clone()).unwrap();
    assert!(
        b.store
            .put_back(&owner_ctx(), TrashKind::Team, "TST")
            .is_err()
    );
    trash(&b, TrashKind::View, replacement);
    b.store
        .put_back(&owner_ctx(), TrashKind::Team, "TST")
        .unwrap();
    empty(&b, &[(TrashKind::View, &replacement)]);
    let issue = b.issue("First issue");
    b.store
        .rename_crew(&owner_ctx(), agent.id, "agent-b")
        .unwrap();
    assert_eq!(
        b.store.saved_views().unwrap()[0].view["filter"][0]["any"][0],
        "agent-b"
    );
    let list = || {
        b.store
            .list_issues(
                &agent.ctx(),
                nonlinear_core::ListFilter {
                    view: Some("by day".into()),
                    ..Default::default()
                },
            )
            .unwrap()
    };
    assert_eq!(list()[0].id, issue);
    b.store
        .snooze(
            &owner_ctx(),
            nonlinear_wire::Snooze {
                ids: vec![issue.clone()],
                until: None,
                wake: false,
            },
        )
        .unwrap();
    assert!(list().is_empty());
    let mut old = b.store.saved_views().unwrap().remove(0);
    old.view["snoozed"] = json!("only");
    let (_, events) = b.store.save_view(&owner_ctx(), old.clone()).unwrap();
    assert_eq!(list()[0].id, issue);
    assert!(b.store.save_view(&owner_ctx(), old).is_err());
    b.store.undo(&owner_ctx(), events[0], None).unwrap();
    let kind = TrashKind::View;
    trash(&b, kind, id.to_string());
    assert!(b.store.saved_views().unwrap().is_empty());
    let item = trashed(&b).remove(0);
    assert_eq!(item.title, "By day");
    b.store.undo(&owner_ctx(), item.event, None).unwrap();
    assert_eq!(b.store.saved_views().unwrap()[0].table, table);
    trash(&b, kind, id.to_string());
    empty(&b, &[(kind, &id)]);
    let team = b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let away = common::edits::agent_in(&b, "agent-c", &["TST"]);
    b.store
        .save_view(
            &owner_ctx(),
            SavedView {
                team: Some(team),
                ..view
            },
        )
        .unwrap();
    let lookup = |name: &str| {
        b.store
            .list_issues(
                &away.ctx(),
                nonlinear_core::ListFilter {
                    view: Some(name.into()),
                    ..Default::default()
                },
            )
            .unwrap_err()
            .to_string()
    };
    assert_eq!(lookup("By day"), lookup("Unknown"));
    assert!(
        b.store
            .put_back(&owner_ctx(), kind, &id.to_string())
            .is_err()
    );
}

#[test]
fn a_snooze_hides_the_question_only_for_the_owner_and_leaves_the_claim_alone() {
    use nonlinear_core::{InboxFilter, InboxKind};
    use nonlinear_wire::Snooze;
    let b = Bench::quick();
    let id = b.issue("Review the list");
    let a = b.agent("agent-a", "one");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let mut op = Snooze {
        ids: vec![id.clone(), b.issue("Another list")],
        until: None,
        wake: false,
    };
    let held = b.shown(&id);
    let both = b.store.snooze(&owner_ctx(), op.clone()).unwrap();
    assert_eq!(b.store.snoozed().unwrap().len(), 2);
    b.store.undo(&owner_ctx(), both[0], None).unwrap();
    assert!(b.store.snoozed().unwrap().is_empty());
    op.ids.pop();
    b.store.snooze(&owner_ctx(), op.clone()).unwrap();
    assert_eq!(b.shown(&id), held);
    b.store.ask(&a.ctx(), common::question(&id)).unwrap();
    assert!(b.store.snoozed().unwrap().is_empty());
    assert_eq!(b.store.numbers().unwrap().waiting, 1);
    // Its team and its agent have the same number, and lose it with the page that they lead to.
    let others = || {
        let agent = b.store.work_of(a.id).unwrap().waiting_on_you;
        (b.store.waiting_on_you().unwrap().teams, agent)
    };
    assert_eq!(others(), (vec![("TST".into(), 1)], 1));
    op.until = Some(b.store.now() + 2000);
    b.store.snooze(&owner_ctx(), op).unwrap();
    assert!(b.store.waiting().unwrap().asks.is_empty());
    assert_eq!(b.store.numbers().unwrap().waiting, 0);
    assert_eq!(others(), (vec![], 0));
    assert_eq!(b.store.numbers().unwrap().unread, 0);
    assert!(
        b.store
            .inbox(InboxFilter::Everything, None, 100)
            .unwrap()
            .lines
            .is_empty()
    );
    b.pass(2001);
    b.store.tick().unwrap();
    assert_eq!(b.store.numbers().unwrap().waiting, 1);
    assert!(
        b.store
            .inbox(InboxFilter::Happened, None, 100)
            .unwrap()
            .lines
            .iter()
            .any(|line| line.kind == InboxKind::Woke)
    );

    let mut change = Snooze {
        ids: vec![b.issue("Next task")],
        until: None,
        wake: false,
    };
    b.store.snooze(&owner_ctx(), change.clone()).unwrap();
    change.wake = true;
    let wake = b.store.snooze(&owner_ctx(), change.clone()).unwrap();
    b.store.claim(&a.ctx(), &change.ids[0], false, &[]).unwrap();
    b.store.undo(&owner_ctx(), wake[0], None).unwrap();
    assert!(b.shown(&change.ids[0]).is_some());
}

#[test]
fn reactions_never_replace_another_authors_mark_or_touch_the_issue() {
    let b = Bench::quick();
    let id = b.issue("Check the date");
    let a = b.agent("agent-a", "one");
    let comment = b.store.comment(&owner_ctx(), &id, "What day?").unwrap();
    let mut op = nonlinear_wire::React {
        id: id.clone(),
        comment: Some(comment),
        emoji: "👍".into(),
        add: None,
    };
    assert!(b.store.react(&a.ctx(), op.clone()).is_err());
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let before = b.store.view_issue(&id).unwrap().updated_at;
    b.pass(1000);
    assert!(b.store.react(&a.ctx(), op.clone()).unwrap());
    assert!(b.store.react(&owner_ctx(), op.clone()).unwrap());
    assert!(!b.store.react(&owner_ctx(), op.clone()).unwrap());
    let view = b.store.view_issue(&id).unwrap();
    assert_eq!(view.updated_at, before);
    assert_eq!(view.reactions.unwrap()[0].by, "agent-a");
    assert_eq!(b.store.numbers().unwrap().unread, 0);
    assert_eq!(
        b.store
            .history(Some(&id), None, 50)
            .unwrap()
            .iter()
            .filter(|l| l.what == "issue.reaction")
            .count(),
        2
    );
    op.id = b.issue("Another day");
    assert!(b.store.react(&a.ctx(), op).is_err());
}

#[test]
fn only_the_owner_can_replace_their_value_and_trashing_a_field_is_reversible() {
    use nonlinear_wire::{FieldKind, OwnField};
    let b = Bench::quick();
    let agent = b.agent("agent-a", "one");
    let id = b.issue("A task");
    let field = OwnField {
        id: 0,
        revision: 0,
        team: Some("TST".into()),
        name: "Size".into(),
        kind: FieldKind::Text,
        choices: vec![],
        position: 1,
        agents_may_set: true,
    };
    let (key, _) = b.store.save_field(&owner_ctx(), field).unwrap();
    assert!(
        b.store
            .set_field(&agent.ctx(), &id, "Size", Some("small"))
            .is_err()
    );
    b.store.claim(&agent.ctx(), &id, false, &[]).unwrap();
    b.store
        .set_field(&agent.ctx(), &id, "Size", Some("small"))
        .unwrap();
    assert_eq!(b.store.search("small", 10).unwrap()[0].authors, ["agent-a"]);
    let preview = || {
        b.store
            .undo_since(&owner_ctx(), agent.id, 0, None, None)
            .unwrap()
    };
    let follow = serde_json::from_value(json!({
        "id":0, "name":"Check", "team":"TST", "when":{"changed":"own"},
        "only_if":[{"by":{"own":key},"is":false,"any":["unmistakable"]}],
        "then":[{"set":{"field":"own","to":{(key.to_string()):"unmistakable"}}}], "on":true
    }))
    .unwrap();
    let rule = b
        .store
        .save_automation(&owner_ctx(), None, &follow, None)
        .unwrap();
    let shown = preview();
    assert!(shown.back.iter().any(|one| one.what == "issue.own"));
    let taken = b
        .store
        .undo_since(&owner_ctx(), agent.id, 0, None, Some((&shown.shown, &[])))
        .unwrap();
    assert!(b.store.automation_runs("TST").unwrap().is_empty());
    assert_eq!(b.store.try_automation(&follow).unwrap().looked_at, 1);
    trash(&b, TrashKind::Automation, rule.id);
    b.store.undo(&owner_ctx(), taken.events[0], None).unwrap();
    let edit = |from: &str, to: &str| {
        serde_json::from_value(json!({"what":{"issue":id},"changes":[{"field":"own","from":{(key.to_string()):from},"to":{(key.to_string()):to}}]})).unwrap()
    };
    let events = b
        .store
        .edit(&owner_ctx(), &[edit("small", "unmistakable")])
        .unwrap();
    assert!(
        b.store
            .edit(&owner_ctx(), &[edit("small", "newer")])
            .is_err()
    );
    assert!(b.store.set_field(&agent.ctx(), &id, "Size", None).is_err());
    assert!(
        b.store
            .brief(&agent.ctx(), &id, Some("issue"))
            .unwrap()
            .contains("unmistakable")
    );
    assert_eq!(b.store.search("unmistakable", 10).unwrap().len(), 1);
    b.store
        .edit(&owner_ctx(), &[edit("unmistakable", "small")])
        .unwrap();
    let again = preview();
    let choice = again.moved_on[0].event;
    let taken = b
        .store
        .undo_since(
            &owner_ctx(),
            agent.id,
            0,
            None,
            Some((&again.shown, &[choice])),
        )
        .unwrap();
    b.store.undo(&owner_ctx(), taken.events[0], None).unwrap();
    assert_eq!(
        b.store.view_issue(&id).unwrap().fields.unwrap()[&key.to_string()].by,
        "owner"
    );
    b.store
        .edit(&owner_ctx(), &[edit("small", "unmistakable")])
        .unwrap();
    let key = key.to_string();
    let kind = TrashKind::OwnField;
    trash(&b, kind, &key);
    assert!(b.store.view_issue(&id).unwrap().fields.is_none());
    assert!(b.store.search("unmistakable", 10).unwrap().is_empty());
    b.store.put_back(&owner_ctx(), kind, &key).unwrap();
    assert_eq!(
        b.store.view_issue(&id).unwrap().fields.unwrap()[&key].value,
        "unmistakable"
    );
    b.store.undo(&owner_ctx(), events[0], None).unwrap();
    assert_eq!(
        b.store.view_issue(&id).unwrap().fields.unwrap()[&key].by,
        "agent-a"
    );
    b.store.set_field(&agent.ctx(), &id, "Size", None).unwrap();
    let mut retry: nonlinear_core::Edit = edit("small", "newer");
    assert!(b.store.edit(&owner_ctx(), &[retry.clone()]).is_err());
    retry.changes[0].from = json!({});
    b.store.edit(&owner_ctx(), &[retry]).unwrap();
    common::bin::put_back(&b, TrashKind::Automation, rule.id);
    trash(&b, kind, &key);
    empty(&b, &[(kind, &key)]);
    assert!(
        !b.store
            .automations(nonlinear_core::Actor::Owner, "TST")
            .unwrap()[0]
            .on
    );
    let remains = b.store.read(|c| Ok(c.query_row(
        "SELECT EXISTS(SELECT 1 FROM automations WHERE body LIKE '%unmistakable%')
          OR EXISTS(SELECT 1 FROM events WHERE kind='automation.save' AND (before LIKE '%unmistakable%' OR after LIKE '%unmistakable%'))",
        [], |r| r.get::<_,bool>(0))?)).unwrap();
    assert!(!remains);
    assert!(b.store.put_back(&owner_ctx(), kind, &key).is_err());
}
