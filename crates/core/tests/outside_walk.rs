//! Try edits, take them back in any order, and take back those steps too.
//! PROPTEST_CASES sets how many histories to try.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use Field::{Description, Title};
use Step::*;
use common::asked::undo;
use common::edits::change;
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{CoreError, Field, IssueView};
use proptest::prelude::*;
use proptest::test_runner::TestRunner;
use serde_json::json;

#[derive(Clone, Copy, Debug)]
enum Step {
    Outside(Field),
    Own(Field),
    Mark,
    MarkAndLabel,
    Undo(usize),
}

fn walk(b: &Bench, steps: &[Step]) -> IssueView {
    let mut new = common::new_issue("Own title");
    new.description = "Own description".into();
    let id = common::create(b, new);
    if steps.iter().any(|s| matches!(s, MarkAndLabel)) {
        b.store
            .add_label(&owner_ctx(), &b.issue("Other"), "bug")
            .unwrap();
    }
    let mut events = Vec::new();
    let mut taken_back_by = vec![None; steps.len()];
    let mut issue = b.store.view_issue(&id).unwrap();
    for (n, step) in steps.iter().enumerate() {
        let edit = |field, outside, to: String| {
            let from = if field == Title {
                &issue.title
            } else {
                &issue.description
            };
            let edit = change(field, json!(from), json!(to));
            b.store
                .edit_issue(&owner_ctx(), &id, &[edit], Default::default(), outside)
                .unwrap()
        };
        let mut taking_back = None;
        let made = match *step {
            Own(field) => edit(field, false, format!("Own {n}")),
            Outside(field) => edit(field, true, format!("OUT {n}")),
            Mark => edit(Title, true, issue.title.clone()),
            MarkAndLabel => {
                let same = json!(issue.description);
                let labels = if issue.labels.is_empty() {
                    json!({"add":["bug"], "remove":[]})
                } else {
                    json!({"add":[], "remove":["bug"]})
                };
                let changes = [
                    change(Description, same.clone(), same),
                    change(Field::Labels, json!(null), labels),
                ];
                b.store
                    .edit_issue(&owner_ctx(), &id, &changes, Default::default(), true)
                    .unwrap()
            }
            Undo(which) => {
                let (event, index) = events[which % events.len()];
                taking_back = Some(index);
                match undo(b, event) {
                    Ok(done) => done,
                    Err(CoreError::ChangedSince { shown, .. }) => {
                        b.store.undo(&owner_ctx(), event, Some(&shown)).unwrap()
                    }
                    // It may already have been taken back.
                    Err(CoreError::Invalid(why))
                        if why.starts_with("This was taken back already") =>
                    {
                        continue;
                    }
                    Err(other) => panic!("{other:?}"),
                }
                .events
            }
        };
        if let Some(&event) = made.first() {
            events.push((event, n));
            if let Some(index) = taking_back {
                taken_back_by[index] = Some(n);
            }
        }
        // Count from the end, so that we know which undos still stand.
        let mut stands = vec![true; n + 1];
        for i in (0..n).rev() {
            if let Some(by) = taken_back_by[i] {
                stands[i] = !stands[by];
            }
        }
        let outside = steps
            .iter()
            .zip(stands)
            .any(|(step, stands)| stands && matches!(step, Outside(_) | Mark | MarkAndLabel));
        issue = b.store.view_issue(&id).unwrap();
        if outside || issue.title.starts_with("OUT ") || issue.description.starts_with("OUT ") {
            assert!(
                issue.outside,
                "{:?} left {} / {} unmarked",
                &steps[..=n],
                issue.title,
                issue.description
            );
        }
    }
    issue
}

#[test]
fn a_redone_label_still_marks_the_unchanged_description() {
    let issue = walk(
        &Bench::quick(),
        &[MarkAndLabel, Undo(0), Outside(Title), Undo(1), Undo(2)],
    );
    assert_eq!(issue.labels, ["bug"]);
    assert_eq!(issue.description, "Own description");
    assert_eq!(issue.title, "Own title");
    assert!(issue.outside);
}

#[test]
fn redoing_the_label_alone_restores_its_warning() {
    let issue = walk(
        &Bench::quick(),
        &[MarkAndLabel, Outside(Title), Undo(0), Undo(1), Undo(2)],
    );
    assert_eq!(issue.labels, ["bug"]);
    assert!(issue.outside);
}

#[test]
fn undoing_a_hand_edit_restores_the_warning() {
    let issue = walk(
        &Bench::quick(),
        &[Outside(Description), Own(Description), Undo(0), Undo(1)],
    );
    assert_eq!(issue.description, "OUT 0");
}

#[test]
fn a_later_title_doesnt_hide_the_warning_on_a_description() {
    let b = Bench::quick();
    for first in [Outside(Description), Mark] {
        let issue = walk(&b, &[first, Undo(0), Outside(Title), Undo(2), Undo(1)]);
        assert!(issue.outside);
    }
}

#[test]
fn the_first_undo_can_be_undone_again() {
    let issue = walk(
        &Bench::quick(),
        &[Outside(Title), Undo(0), Undo(1), Undo(2), Undo(1)],
    );
    assert_eq!(issue.title, "OUT 0");
}

#[test]
fn undoing_all_the_outside_edits_clears_the_warning() {
    let b = Bench::quick();
    for steps in [
        [Outside(Title), Undo(0), Undo(1), Undo(0)],
        [Mark, Undo(0), Undo(1), Undo(2)],
        [MarkAndLabel, Outside(Title), Undo(1), Undo(0)],
        [Outside(Title), Outside(Description), Undo(1), Undo(0)],
        [Outside(Title), Outside(Description), Undo(0), Undo(1)],
    ] {
        let issue = walk(&b, &steps);
        assert!(!issue.outside, "{steps:?}");
    }
}

#[test]
fn the_third_outside_edit_is_remembered_too() {
    let issue = walk(
        &Bench::quick(),
        &[
            Outside(Title),
            Outside(Title),
            Outside(Title),
            Own(Title),
            Undo(2),
            Undo(1),
            Undo(0),
            Undo(3),
        ],
    );
    assert_eq!(issue.title, "OUT 2");
}

#[test]
fn outside_words_always_have_the_warning() {
    let mut config = ProptestConfig {
        failure_persistence: None,
        ..ProptestConfig::default()
    };
    if std::env::var_os("PROPTEST_CASES").is_none() {
        config.cases = 64;
    }
    let edit = prop::sample::select(vec![
        Outside(Title),
        Outside(Description),
        Own(Title),
        Own(Description),
        Mark,
        MarkAndLabel,
    ]);
    let steps = prop::collection::vec(
        prop_oneof![4 => edit.clone(), 5 => (0..6usize).prop_map(Undo)],
        1..=5,
    );
    // Opening a database costs more than a walk. Give each its own issue instead.
    let b = Bench::quick();
    TestRunner::new(config)
        .run(&(edit, steps), |(first, mut steps)| {
            steps.insert(0, first);
            walk(&b, &steps);
            Ok(())
        })
        .unwrap();
}
