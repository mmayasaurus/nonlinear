//! What goes when something is removed from the trash for good, and what stays: exactly what
//! was chosen, and every copy that Nonlinear made of it.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::bin::{empty, trash};
use common::edits::{change_it, events_after, row, set, status};
use common::{create, new_issue, newest_event, row_number};
use nonlinear_core::testing::{Agent, Bench, owner_ctx};
use nonlinear_core::{DoneMeans, Field, NewHandoff, TrashKind, What};
use serde_json::{Value, json};

/// The same words again and again, as agents write them.
const SAID: &str = "It works.";
const NEXT: &str = "Run the tests";

fn by_hand(works: &str, next: &str) -> NewHandoff {
    NewHandoff {
        tried: "Read the parser".into(),
        works: works.into(),
        next: next.into(),
        branch: None,
    }
}

/// What each handoff of an issue says, the oldest first: what was tried, what works, what
/// comes next, and why the agent let go.
fn handoffs(b: &Bench, id: &str) -> Vec<[String; 4]> {
    let sql = "SELECT tried, works, next, coalesce(reason, '-') FROM handoffs
               WHERE issue_id = ?1 ORDER BY id";
    let read = b.store.read(|conn| {
        let mut statement = conn.prepare(sql)?;
        let found = statement.query_map([row_number(b, id)], |r| {
            Ok([r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?])
        })?;
        Ok(found.collect::<Result<_, _>>()?)
    });
    read.unwrap()
}

/// The owner finds that an agent's work on an issue isn't done, in these words. Gives back the
/// number of the comment that says them.
fn fails(b: &Bench, worker: &Agent, id: &str, words: &str) -> i64 {
    b.store.claim(&worker.ctx(), id, false, &[]).unwrap();
    b.store.done(&worker.ctx(), id, "Done.").unwrap();
    b.store.check(&owner_ctx(), id, false, words).unwrap();
    let comments = b.store.view_issue(id).unwrap().comments;
    comments.iter().rfind(|one| one.body == words).unwrap().id
}

/// Whoever wrote it, and whatever a comment that goes says.
#[test]
fn only_what_nonlinear_copied_itself_goes_out_of_a_handoff() {
    let b = Bench::quick();
    let (a, c) = (b.agent("agent-a", "one"), b.agent("agent-c", "two"));
    let id = b.issue("An issue");
    let next = format!("{NEXT}\nThen look at the log");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store
        .handoff(&a.ctx(), &id, by_hand(SAID, &next))
        .unwrap();
    b.store.unclaim(&a.ctx(), &id, Some(SAID)).unwrap();
    // This one writes none, so Nonlinear quotes what it said last. Why it stops it says itself.
    b.store.claim(&c.ctx(), &id, false, &[]).unwrap();
    let say = |words: &str| b.store.comment(&c.ctx(), &id, words).unwrap();
    let longer = format!("First.\n{SAID}\nLast.");
    let [one, stays, _] = [SAID, SAID, &*longer].map(say);
    b.store.unclaim(&c.ctx(), &id, Some(SAID)).unwrap();
    let before = handoffs(&b, &id);
    assert_eq!(before[1][0], format!("{SAID}\n{SAID}\n{longer}"));

    trash(&b, TrashKind::Comment, one);
    empty(&b, &[(TrashKind::Comment, &one)]);
    let mut wanted = before.clone();
    wanted[1][0] = format!("{SAID}\n{longer}");
    assert_eq!(handoffs(&b, &id), wanted);

    trash(&b, TrashKind::Comment, stays);
    empty(&b, &[(TrashKind::Comment, &stays)]);
    wanted[1][0] = longer;
    assert_eq!(handoffs(&b, &id), wanted);
}

/// The handoff of a check that failed says the same as its comment, and that is all it says.
#[test]
fn the_words_of_a_check_that_failed_go_with_its_comment_only() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let ids = [b.issue("One"), b.issue("Two")];
    let comments = [0, 1].map(|at| fails(&b, &a, &ids[at], NEXT));
    // The next one writes the same by hand.
    b.store.claim(&a.ctx(), &ids[0], false, &[]).unwrap();
    b.store
        .handoff(&a.ctx(), &ids[0], by_hand(SAID, NEXT))
        .unwrap();
    b.store.unclaim(&a.ctx(), &ids[0], None).unwrap();
    let before = ids.each_ref().map(|id| handoffs(&b, id));
    let its = before[0].iter().position(|one| one[2] == NEXT).unwrap();

    // Also if it says something else by now.
    let what = What::Comment(comments[0]);
    change_it(&b, what, Field::Body, json!(NEXT), json!("Hm.")).unwrap();
    trash(&b, TrashKind::Comment, comments[0]);
    empty(&b, &[(TrashKind::Comment, &comments[0])]);
    let mut wanted = before.clone();
    wanted[0][its][2] = String::new();
    assert_eq!(ids.each_ref().map(|id| handoffs(&b, id)), wanted);
}

/// A check that passed puts its words under each line that wasn't met. They go with the
/// comment, and so do the copies of them in the history. What somebody proved in the same
/// words stays.
#[test]
fn the_words_of_a_check_that_passed_go_from_the_lines_too() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let make = |title: &str| {
        let mut new = new_issue(title);
        new.done_means = ["One", "Two", "Three"].map(Into::into).into();
        let id = create(&b, new);
        b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
        b.store.prove(&a.ctx(), &id, Some(2), SAID, None).unwrap();
        b.store.done(&a.ctx(), &id, "Done.").unwrap();
        b.store.check(&owner_ctx(), &id, true, SAID).unwrap();
        id
    };
    let ids = ["An issue", "Another"].map(make);
    let proofs = |id: &str| -> Vec<Option<String>> {
        let lines = b.store.view_issue(id).unwrap().done_means;
        assert!(lines.iter().all(|line| line.met_at.is_some()));
        lines.into_iter().map(|line| line.proof).collect()
    };
    let said = || Some(SAID.to_owned());
    assert_eq!(proofs(&ids[0]), [said(), said(), said()]);
    let id = &ids[0];
    let comment = |id: &str| {
        let comments = b.store.view_issue(id).unwrap().comments;
        comments.iter().find(|one| one.body == SAID).unwrap().id
    };
    let comment = comment(id);

    // The first line is taken away, so only the history has it. The third one is proven anew,
    // and its event has what was there before. The second one is no copy.
    let lines = b.store.view_issue(id).unwrap().done_means;
    let given = |lines: &[DoneMeans]| -> Value {
        lines.iter().map(|line| json!({ "id": line.id })).collect()
    };
    let todo = status(&b, "TST", "todo");
    set(
        &b,
        id,
        Field::Status,
        json!(row(&b, id).status),
        json!(todo),
    )
    .unwrap();
    let away = newest_event(&b);
    set(&b, id, Field::DoneMeans, given(&lines), given(&lines[1..])).unwrap();
    b.store
        .prove(&owner_ctx(), id, Some(2), "Look again.", None)
        .unwrap();
    let moved = given(&[lines[2].clone(), lines[1].clone()]);
    set(&b, id, Field::DoneMeans, given(&lines[1..]), moved).unwrap();
    // And it says something else by now.
    let what = What::Comment(comment);
    change_it(&b, what, Field::Body, json!(SAID), json!("Hm.")).unwrap();
    let before = events_after(&b, 0);
    let other = proofs(&ids[1]);

    trash(&b, TrashKind::Comment, comment);
    empty(&b, &[(TrashKind::Comment, &comment)]);
    assert_eq!(proofs(id), [Some("Look again.".into()), said()]);
    assert_eq!(proofs(&ids[1]), other);
    let after = events_after(&b, 0);
    let mut blank: Vec<_> = before
        .iter()
        .zip(&after)
        .filter(|(before, after)| before.before != after.before || before.after != after.after)
        .map(|(before, after)| {
            assert_eq!(after.before, json!({ "removed": true }));
            (&*before.kind, before.id > away)
        })
        .collect();
    blank.sort_unstable();
    let gone = [
        ("check.pass", false),
        ("comment.add", false),
        ("comment.body", true),
        // The one that took the first line away. The one that only moved two says nothing of
        // what is under them.
        ("issue.done_means", true),
        ("proof.add", true),
    ];
    assert_eq!(blank, gone);
}
