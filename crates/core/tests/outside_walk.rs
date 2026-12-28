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
    Undo(usize),
}

fn walk(b: &Bench, steps: &[Step]) -> IssueView {
    let id = b.issue("Own title");
    let mut events = Vec::new();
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
        let made = match *step {
            Own(field) => edit(field, false, format!("Own {n}")),
            Outside(field) => edit(field, true, format!("OUT {n}")),
            Mark => edit(Title, true, issue.title.clone()),
            Undo(which) => {
                let event = events[which % events.len()];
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
        events.extend(made.first().copied());
        issue = b.store.view_issue(&id).unwrap();
        if issue.title.starts_with("OUT ") || issue.description.starts_with("OUT ") {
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
        [Outside(Title), Outside(Description), Undo(1), Undo(0)],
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
