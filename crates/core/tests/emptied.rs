//! What goes when something is removed from the trash for good, and what stays: exactly what
//! was chosen, and every copy that Nonlinear made of it.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::bin::{empty, trash};
use common::edits::change_it;
use common::row_number;
use nonlinear_core::testing::{Agent, Bench, owner_ctx};
use nonlinear_core::{Field, NewHandoff, TrashKind, What};
use serde_json::json;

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
