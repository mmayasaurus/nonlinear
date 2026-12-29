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
    Priority { outside: bool },
    Undo(usize),
}

fn text(issue: &IssueView, field: Field) -> &String {
    match field {
        Title => &issue.title,
        Description => &issue.description,
        _ => unreachable!(),
    }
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
    let mut stands = vec![false; steps.len()];
    let mut marks = Vec::new();
    let mut marked_words = vec![None; steps.len()];
    let mut had_outside_words = false;
    let mut issue = b.store.view_issue(&id).unwrap();
    for (n, step) in steps.iter().enumerate() {
        let edit = |field, outside, to: String| {
            let from = text(&issue, field);
            let edit = change(field, json!(from), json!(to));
            b.store
                .edit_issue(&owner_ctx(), &id, &[edit], Default::default(), outside)
                .unwrap()
        };
        let mut decision = (n, true);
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
            Priority { outside } => {
                let mut changes = vec![change(Field::Priority, json!(issue.priority), json!(1))];
                if outside {
                    changes.push(change(Title, json!(issue.title), json!(issue.title)));
                }
                b.store
                    .edit_issue(&owner_ctx(), &id, &changes, Default::default(), outside)
                    .unwrap()
            }
            Undo(which) => {
                let (event, (root, held)) = events[which % events.len()];
                decision = (root, !held);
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
        let before = issue;
        issue = b.store.view_issue(&id).unwrap();
        // A repeat is a new confirmation once the field has changed.
        marks.retain(|&(field, _)| text(&before, field) == text(&issue, field));
        let marked = match *step {
            Mark | Priority { outside: true } => Some(Title),
            MarkAndLabel => Some(Description),
            Outside(field) => Some(field),
            _ => None,
        };
        if let Some(field) = marked
            && (!made.is_empty() || !marks.iter().any(|&(f, at)| f == field && stands[at]))
        {
            // Confirming another field alone gives no event number to take back.
            marks.push((field, n));
            marked_words[n] = Some((field, text(&issue, field).clone(), false));
            stands[n] = true;
        }
        if let Some(&event) = made.first() {
            // Each undo reverses its parent. The latest step on any branch
            // decides whether the original edit stands.
            events.push((event, decision));
            let (root, held) = decision;
            stands[root] = held;
            if let Some((field, words, returns)) = &mut marked_words[root] {
                // Only a mark taken back while other words were there follows its words back.
                *returns = !held && text(&issue, *field) != words;
            }
        }
        // Check this undo even if it wrongly reported that nothing changed.
        let outside = steps.iter().enumerate().any(|(at, step)| {
            let held = if at == decision.0 {
                decision.1
            } else {
                stands[at]
            };
            held && matches!(
                step,
                Outside(_) | Mark | MarkAndLabel | Priority { outside: true }
            )
        });
        let words = issue.title.starts_with("OUT ")
            || issue.description.starts_with("OUT ")
            || marked_words
                .iter()
                .flatten()
                .any(|(field, words, returns)| *returns && text(&issue, *field) == words);
        had_outside_words |= words;
        // Until outside words have appeared, undoing all the marks must clear the warning.
        if outside || words || !had_outside_words {
            assert_eq!(issue.outside, outside || words, "{:?}", &steps[..=n]);
        }
    }
    issue
}

#[test]
fn a_redo_on_an_older_branch_keeps_the_warning() {
    let issue = walk(
        &Bench::quick(),
        &[
            Priority { outside: true },
            Undo(0),
            Undo(1),
            Undo(0),
            Priority { outside: false },
            Undo(2),
            Undo(1),
            Outside(Title),
            Undo(7),
        ],
    );
    assert_eq!(issue.priority, 1);
    assert_eq!(issue.title, "Own title");
    assert!(issue.outside);
}

#[test]
fn an_undo_on_an_older_branch_clears_the_warning() {
    let issue = walk(
        &Bench::quick(),
        &[
            Priority { outside: true },
            Undo(0),
            Undo(1),
            Undo(0),
            Undo(3),
            Undo(2),
        ],
    );
    assert_eq!(issue.priority, 0);
    assert!(!issue.outside);
}

#[test]
fn redoing_the_priority_restores_an_already_cleared_warning() {
    let issue = walk(
        &Bench::quick(),
        &[
            Priority { outside: true },
            Undo(0),
            Undo(1),
            Undo(0),
            Priority { outside: false },
            Undo(2),
            Undo(5),
        ],
    );
    assert_eq!(issue.priority, 1);
    assert!(issue.outside);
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
fn a_mark_taken_back_before_the_words_change_stays_off() {
    let b = Bench::quick();
    for (mark, field) in [(Mark, Title), (MarkAndLabel, Description)] {
        let issue = walk(&b, &[mark, Undo(0), Own(field), Undo(2)]);
        assert!(!issue.outside);
    }
}

#[test]
fn taking_back_a_mark_depends_on_which_words_are_there() {
    let b = Bench::quick();
    for (mark, field) in [(Mark, Title), (MarkAndLabel, Description)] {
        let issue = walk(&b, &[mark, Own(field), Undo(1), Undo(0)]);
        assert!(!issue.outside);
        let issue = walk(&b, &[mark, Own(field), Undo(0), Undo(1)]);
        assert!(issue.outside);
    }
}

#[test]
fn the_last_time_a_mark_was_taken_back_decides() {
    let b = Bench::quick();
    for (mark, field) in [(Mark, Title), (MarkAndLabel, Description)] {
        let issue = walk(&b, &[mark, Own(field), Undo(0), Undo(2), Undo(1), Undo(0)]);
        assert!(!issue.outside);
        let issue = walk(&b, &[mark, Undo(0), Undo(1), Own(field), Undo(0), Undo(3)]);
        assert!(issue.outside);
    }
}

#[test]
fn undoing_another_mark_keeps_the_warning_on_returned_words() {
    let issue = walk(
        &Bench::quick(),
        &[
            Mark,
            Own(Title),
            Undo(0),
            Undo(1),
            Outside(Description),
            Undo(4),
        ],
    );
    assert_eq!(issue.title, "Own title");
    assert!(issue.outside);
}

#[test]
fn undo_only_brings_back_a_mark_on_the_text_that_returns() {
    let b = Bench::quick();
    for field in [Title, Description] {
        let issue = walk(&b, &[MarkAndLabel, Own(field), Undo(0), Undo(1)]);
        assert_eq!(issue.outside, field == Description);
    }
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
        prop_oneof![4 => edit.clone(), 5 => (0..10usize).prop_map(Undo)],
        1..=9,
    );
    let mixed = (edit, steps).prop_map(|(first, mut steps)| {
        steps.insert(0, first);
        steps
    });
    // Open two branches at the same edit, then take back steps on either.
    let branches = (
        prop::sample::select(vec![Mark, MarkAndLabel, Priority { outside: true }]),
        prop::collection::vec(0..10usize, 5..=6),
    )
        .prop_map(|(first, undos)| {
            let mut steps = vec![first, Undo(0), Undo(1), Undo(0)];
            steps.extend(undos.into_iter().map(Undo));
            steps
        });
    // Opening a database costs more than a walk. Give each its own issue instead.
    let b = Bench::quick();
    TestRunner::new(config)
        .run(&prop_oneof![3 => mixed, 1 => branches], |steps| {
            walk(&b, &steps);
            Ok(())
        })
        .unwrap();
}
