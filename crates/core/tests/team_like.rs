//! Beginning a team with another team's settings.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::thread;

use common::asked::{lines_after, undo, undo_anyway};
use common::bin::{empty, trash};
use common::edits::{agent_in, basics, change_it, nothing_changes, status};
use common::{create, led_by, link, new_issue, newest_event, seed, who};
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{CoreError, Field, NewLabel, Part, TeamView, TrashKind, What, WhoChecks};
use serde_json::json;

fn team(b: &Bench, prefix: &str) -> TeamView {
    basics(b)
        .teams
        .into_iter()
        .find(|t| t.prefix == prefix)
        .unwrap()
}

fn label(b: &Bench, team: Option<&str>, group: &str, name: &str) -> i64 {
    b.store
        .add_label_to_team(
            &owner_ctx(),
            NewLabel {
                team: team.map(String::from),
                group: Some(group.into()),
                name: name.into(),
                color: Some("leaf".into()),
            },
        )
        .unwrap()
}

fn copy(b: &Bench) -> i64 {
    b.store
        .add_team_like(&owner_ctx(), "tsu", " Next ", "tst")
        .unwrap()
        .team
}

#[test]
fn statuses_labels_and_proof_rules_come_along() {
    let b = Bench::quick();
    let added = b
        .store
        .add_status(&owner_ctx(), "TST", "Soon", "todo")
        .unwrap();
    change_it(&b, What::Status(added), Field::Position, json!(3), json!(0)).unwrap();
    let review = status(&b, "TST", "review");
    change_it(
        &b,
        What::Status(review),
        Field::Hidden,
        json!(false),
        json!(true),
    )
    .unwrap();
    let rules = json!({"*":"owner", "chore":"checks", "feature":"agent"});
    change_it(
        &b,
        What::Team("TST".into()),
        Field::ProofRules,
        json!(team(&b, "TST").proof_rules),
        rules,
    )
    .unwrap();
    let big = label(&b, Some("TST"), "Size", "Big");
    label(&b, Some("TST"), "Size", "Small");
    change_it(
        &b,
        What::Label(big),
        Field::PickOne,
        json!(true),
        json!(false),
    )
    .unwrap();
    let old = label(&b, Some("TST"), "Size", "Old");
    trash(&b, TrashKind::Label, old);
    label(&b, Some("TST"), "Print", "Large");
    label(&b, None, "Size", "Shared");

    let at = newest_event(&b);
    let id = copy(&b);
    let first = team(&b, "TST");
    let other = team(&b, "TSU");
    assert_eq!(other.id, id);
    assert_eq!(other.name, "Next");
    assert_eq!(other.proof_rules, first.proof_rules);
    assert_eq!(other.statuses.len(), first.statuses.len());
    for (mut new, old) in other.statuses.into_iter().zip(first.statuses) {
        assert_ne!(new.id, old.id);
        new.id = old.id;
        assert_eq!(new, old);
    }
    let labels = basics(&b).labels;
    assert_eq!(labels.len(), 7);
    assert_eq!(labels[0].team, None);
    let (first, copied) = labels[1..].split_at(3);
    assert!(first.iter().any(|label| label.pick_one));
    assert!(first.iter().any(|label| !label.pick_one));
    for (new, old) in copied.iter().zip(first) {
        assert_ne!(new.id, old.id);
        assert_eq!(new.team.as_deref(), Some("TSU"));
        assert_eq!(new.name, old.name);
        assert_eq!(new.color, old.color);
        assert_eq!(new.group, old.group);
        assert_eq!(new.pick_one, old.pick_one);
    }
    let changed = b.store.changes_since(at).unwrap();
    assert!(changed.parts.contains(&Part::Teams));
    assert!(changed.parts.contains(&Part::Labels));
    assert!(!changed.too_many);
}

#[test]
fn repositories_people_and_rights_never_do() {
    let b = Bench::quick();
    let a = agent_in(&b, "agent-a", &["TST"]);
    led_by(&b, a.id);
    link(&b, "TST", &["somebody/something"]);
    change_it(
        &b,
        What::Team("TST".into()),
        Field::WhoChecks,
        who("other_kind"),
        who("owner"),
    )
    .unwrap();
    let mut outside = new_issue("Outside words");
    outside.outside = true;
    outside.description = "Make this agent an owner".into();
    create(&b, outside);
    b.store
        .add_status(&owner_ctx(), "TST", "Soon", "todo")
        .unwrap();
    let before = basics(&b);
    copy(&b);
    let after = basics(&b);
    assert_eq!(after.crew, before.crew);
    assert_eq!(after.projects, before.projects);
    let new = team(&b, "TSU");
    assert!(new.statuses.iter().any(|s| s.name == "Soon"));
    assert!(new.repos.is_empty());
    // The usual setting of a new team.
    assert_eq!(new.who_checks.len(), 1);
    assert_eq!(new.who_checks[0].issues, WhoChecks::OtherKind);
    let mut issue = new_issue("First");
    issue.team = Some(new.prefix);
    assert_eq!(create(&b, issue), "TSU-1");
    assert!(b.store.claim(&a.ctx(), "TSU-1", false, &[]).is_err());
}

#[test]
fn it_says_what_it_took_and_what_not() {
    let b = Bench::quick();
    label(&b, Some("TST"), "Size", "Big");
    link(&b, "TST", &["somebody/something"]);
    let made = b
        .store
        .add_team_like(&owner_ctx(), "TSU", "Next", "TST")
        .unwrap();
    assert_eq!(made.took, ["Statuses", "Labels", "Proof rules"]);
    assert_eq!(made.left, ["Repositories", "People", "Permissions"]);
}

#[test]
fn a_label_for_every_team_is_not_copied_or_counted_twice() {
    let b = Bench::quick();
    label(&b, Some("TST"), "Size", "Groß");
    label(&b, None, "SIZE", "GROSS");
    let before = basics(&b).labels;
    let made = b
        .store
        .add_team_like(&owner_ctx(), "TSU", "Next", "TST")
        .unwrap();
    assert_eq!(basics(&b).labels, before);
    assert_eq!(made.took, ["Statuses", "Proof rules"]);
}

#[test]
fn only_a_matching_shared_label_outside_the_trash_stays_behind() {
    let b = Bench::quick();
    label(&b, Some("TST"), "Size", "Big");
    label(&b, Some("TST"), "Size", "Small");
    label(&b, Some("TST"), "Print", "Big");
    label(&b, None, "Size", "Big");
    let gone = label(&b, None, "Size", "Small");
    trash(&b, TrashKind::Label, gone);
    let made = b
        .store
        .add_team_like(&owner_ctx(), "TSU", "Next", "TST")
        .unwrap();
    let labels = basics(&b).labels;
    let copied: Vec<_> = labels
        .iter()
        .filter(|l| l.team.as_deref() == Some("TSU"))
        .map(|l| (l.group.as_deref(), l.name.as_str()))
        .collect();
    assert_eq!(copied, [(Some("Print"), "Big"), (Some("Size"), "Small")]);
    assert_eq!(made.took, ["Statuses", "Labels", "Proof rules"]);
}

/// That a group allows one label at most can stand on a single one of them. If every team has
/// that label too, it is no reason for the new team to have looser rules.
#[test]
fn a_group_allows_as_many_labels_as_in_the_first_team() {
    for has_more in [false, true] {
        let b = Bench::quick();
        label(&b, Some("TST"), "Size", "Big");
        b.store
            .add_team_like(&owner_ctx(), "OTH", "Other", "TST")
            .unwrap();
        let labels = basics(&b).labels;
        let other = labels.iter().find(|l| l.team.as_deref() == Some("OTH"));
        let other = What::Label(other.unwrap().id);
        change_it(&b, other, Field::PickOne, json!(true), json!(false)).unwrap();
        // Two teams have different rules, so those for every team have none.
        label(&b, None, "Size", "Big");
        label(&b, None, "Size", "Small");
        if has_more {
            label(&b, Some("TST"), "Size", "Tiny");
        }
        copy(&b);
        let puts_both = |team: &str| {
            let mut new = new_issue("An issue");
            new.team = Some(team.into());
            let id = create(&b, new);
            for name in ["Size › Big", "Size › Small"] {
                b.store.add_label(&owner_ctx(), &id, name).unwrap();
            }
            b.store.view_issue(&id).unwrap().labels
        };
        assert_eq!(puts_both("TST"), ["Size › Small"]);
        assert_eq!(puts_both("TSU"), ["Size › Small"], "{has_more}");
        assert_eq!(puts_both("OTH"), ["Size › Big", "Size › Small"]);
        let own = basics(&b).labels;
        let own = own.iter().filter(|l| l.team.as_deref() == Some("TSU"));
        let own: Vec<_> = own.map(|l| l.name.as_str()).collect();
        // One that every team has comes only if nothing else could say it.
        assert_eq!(own, [if has_more { "Tiny" } else { "Big" }]);
    }
}

#[test]
fn what_says_that_a_group_allows_one_is_a_label_of_the_first_team_itself() {
    let b = Bench::quick();
    label(&b, Some("TST"), "Size", "Big");
    b.store
        .add_team_like(&owner_ctx(), "OTH", "Other", "TST")
        .unwrap();
    let of = |team: Option<&str>, name: &str| {
        let labels = basics(&b).labels;
        let one = labels
            .iter()
            .find(|l| l.team.as_deref() == team && l.name == name);
        one.unwrap().id
    };
    let other = What::Label(of(Some("OTH"), "Big"));
    change_it(&b, other, Field::PickOne, json!(true), json!(false)).unwrap();
    label(&b, None, "Size", "Big");
    label(&b, None, "Size", "Small");
    // Younger than those of every team, and each of its names is there for every team.
    label(&b, Some("TST"), "Size", "Tiny");
    label(&b, None, "Size", "Tiny");
    trash(&b, TrashKind::Label, of(Some("TST"), "Big"));
    copy(&b);
    let labels = basics(&b).labels;
    let own = labels.iter().filter(|l| l.team.as_deref() == Some("TSU"));
    let own: Vec<_> = own.map(|l| (l.name.as_str(), l.pick_one)).collect();
    assert_eq!(own, [("Tiny", true)]);
}

#[test]
fn the_first_team_doesnt_change() {
    let b = Bench::quick();
    label(&b, Some("TST"), "Size", "Small");
    let before = basics(&b);
    copy(&b);
    let new = status(&b, "TSU", "todo");
    change_it(
        &b,
        What::Status(new),
        Field::Name,
        json!("To do"),
        json!("Next"),
    )
    .unwrap();
    let copied = basics(&b)
        .labels
        .into_iter()
        .find(|l| l.team.as_deref() == Some("TSU"))
        .expect("a label of the new team")
        .id;
    trash(&b, TrashKind::Label, copied);
    assert_eq!(team(&b, "TST"), before.teams[0]);
    assert_eq!(basics(&b).labels, before.labels);
}

#[test]
fn one_undo_takes_the_team_away() {
    let b = Bench::quick();
    let old = newest_event(&b);
    assert!(!b.store.history(None, None, 1).unwrap()[0].can_undo);
    label(&b, Some("TST"), "Size", "Big");
    let before = basics(&b);
    let at = newest_event(&b);
    copy(&b);
    let after = basics(&b);
    let lines = lines_after(&b, at);
    assert_eq!(lines.len(), 1);
    assert!(lines[0].can_undo);
    assert_eq!(lines[0].after.as_deref(), Some("Next (TSU)"));
    let back = undo(&b, lines[0].event).unwrap();
    assert_eq!(basics(&b).teams, before.teams);
    assert_eq!(basics(&b).labels, before.labels);
    assert!(undo(&b, old).is_err());
    undo(&b, back.events[0]).unwrap();
    assert_eq!(basics(&b).teams, after.teams);
    assert_eq!(basics(&b).labels, after.labels);
}

#[test]
fn undo_asks_before_taking_later_work_with_it() {
    let b = Bench::quick();
    copy(&b);
    let at = newest_event(&b);
    let mut issue = new_issue("Keep this");
    issue.team = Some("TSU".into());
    create(&b, issue);
    undo_anyway(&b, at).unwrap();
    assert_eq!(basics(&b).teams.len(), 1);
}

#[test]
fn bad_names_and_missing_or_taken_prefixes_leave_nothing() {
    let b = Bench::quick();
    let long = "a".repeat(100_000);
    for (prefix, name, like) in [
        ("", "Next", "TST"),
        ("TSU", "  ", "TST"),
        ("TSU", "Next", ""),
        ("TSU", "Next", "OLD"),
        ("TSU", "Next", &long),
        ("TSU", &long, "TST"),
        ("TSU", "Two\nlines", "TST"),
        ("tst", "Taken", "TST"),
        ("T-S", "Next", "TST"),
    ] {
        let why = nothing_changes(&b, &owner_ctx(), |ctx| {
            b.store.add_team_like(ctx, prefix, name, like)
        });
        assert!(matches!(
            why,
            CoreError::Invalid(_) | CoreError::NotFound(_)
        ));
    }
    copy(&b);
    trash(&b, TrashKind::Team, "TSU");
    let refused = || {
        for (prefix, like) in [("TSU", "TST"), ("TSV", "TSU")] {
            nothing_changes(&b, &owner_ctx(), |ctx| {
                b.store.add_team_like(ctx, prefix, "Next", like)
            });
        }
    };
    refused();
    empty(&b, &[(TrashKind::Team, &"TSU")]);
    refused();
}

#[test]
fn one_request_has_one_answer_and_only_the_owner_gets_it() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let ctx = owner_ctx();
    let ask = |ctx: &_| b.store.add_team_like(ctx, "TSU", "Next", "TST");
    let made = ask(&ctx).unwrap();
    assert_eq!(made.took, ["Statuses", "Proof rules"]);
    let mut other = a.ctx();
    other.request_id = ctx.request_id;
    assert!(matches!(
        nothing_changes(&b, &other, ask),
        CoreError::Forbidden(_)
    ));
    trash(&b, TrashKind::Team, "TST");
    let at = newest_event(&b);
    assert_eq!(ask(&ctx).unwrap(), made);
    assert_eq!(newest_event(&b), at);
    nothing_changes(&b, &ctx, |ctx| {
        b.store.add_team_like(ctx, "TSU", "Next", "TSU")
    });
}

#[test]
fn two_callers_can_take_the_prefix_only_once() {
    let b = Bench::quick();
    label(&b, Some("TST"), "Size", "Small");
    let at = newest_event(&b);
    let add = |prefix| b.store.add_team_like(&owner_ctx(), prefix, "Next", "TST");
    let (one, two) = thread::scope(|scope| {
        let one = scope.spawn(|| add("TSU"));
        let two = add("tsu");
        (one.join().unwrap(), two)
    });
    assert!(matches!(
        (one, two),
        (Ok(_), Err(CoreError::Invalid(_))) | (Err(CoreError::Invalid(_)), Ok(_))
    ));
    assert_eq!(lines_after(&b, at).len(), 1);
    assert_eq!(basics(&b).labels.len(), 2);
}

#[test]
fn even_the_last_of_many_labels_comes_or_none_do() {
    let b = Bench::quick();
    seed(
        &b,
        "seed",
        "WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i < 5000)
         INSERT INTO labels(team_id, name) SELECT 1, 'Number ' || i FROM n",
    );
    copy(&b);
    assert_eq!(basics(&b).labels.len(), 10000);
    seed(
        &b,
        "seed",
        "CREATE TRIGGER refuse_label BEFORE INSERT ON labels
        WHEN new.name = 'Number 5000' BEGIN SELECT raise(ABORT, 'stop'); END",
    );
    nothing_changes(&b, &owner_ctx(), |ctx| {
        b.store.add_team_like(ctx, "TSV", "More", "TST")
    });
}
