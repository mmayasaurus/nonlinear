//! What somebody asks for that can be taken back, and taking it back.
#![allow(clippy::unwrap_used, clippy::expect_used, dead_code)]

use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{CoreError, Edit, HistoryLine, Undone};
use proptest::prelude::*;
use serde_json::{Value, json};

use super::edits::all_there_is;
use super::{EDITS, Step, World, an_edit};

pub fn undo(b: &Bench, event: i64) -> Result<Undone, CoreError> {
    b.store.undo(&owner_ctx(), event, None)
}

/// Takes it back although something has changed since then: with a yes to what the owner is
/// asked about it.
pub fn undo_anyway(b: &Bench, event: i64) -> Result<Undone, CoreError> {
    let CoreError::ChangedSince { shown, .. } = undo(b, event).unwrap_err() else {
        panic!("nobody was asked");
    };
    b.store.undo(&owner_ctx(), event, Some(&shown))
}

/// The lines of the history after an event, oldest first.
pub fn lines_after(b: &Bench, at: i64) -> Vec<HistoryLine> {
    let mut lines = b.store.history(None, None, 1000).unwrap();
    lines.retain(|line| line.event > at);
    lines.reverse();
    lines
}

/// Everything there is, without the number that the next issue gets: one that was given
/// out is never given out again. And each issue has its place in its column there, and not
/// the number that stands for it, because a column can be numbered anew.
pub fn all(b: &Bench) -> Value {
    let mut all = all_there_is(b);
    // Taking back a new draft keeps its row for Redo.
    all["updates"]
        .as_array_mut()
        .unwrap()
        .retain(|one| one["trashed_at"].is_null());
    for team in all["teams"].as_array_mut().unwrap() {
        team["next_number"].take();
    }
    let issues = all["issues"].as_array_mut().unwrap();
    let place = |issue: &Value| {
        let number = |name: &str| issue[name].as_f64().unwrap();
        (number("status_id"), number("board_order"), number("id"))
    };
    let mut places: Vec<_> = issues.iter().map(place).collect();
    places.sort_by(|a, b| a.partial_cmp(b).unwrap());
    for issue in issues {
        let mine = place(issue);
        let above = places.iter().filter(|one| one.0 == mine.0 && **one < mine);
        issue["board_order"] = json!(above.count());
        // Nobody can review: done again, the owner is told again. Another number, the same notice.
        if let Some(record) = issue["commit_reviews"].as_str() {
            let mut record: Value = serde_json::from_str(record).unwrap();
            if record["notice"].is_array() {
                record["notice"][0].take();
            }
            issue["commit_reviews"] = json!(record.to_string());
        }
    }
    all
}

/// One request that can be taken back.
#[derive(Debug, Clone)]
pub enum Asked {
    /// Several edits at once, each as in `Step::Edit`.
    Edits(Vec<(usize, usize, usize)>),
    One(Step),
}

pub fn asked() -> impl Strategy<Value = Asked> {
    let issue = || 0..12_usize;
    let one = |step: Step| Asked::One(step);
    prop_oneof![
        6 => prop::collection::vec((issue(), 0..EDITS, issue()), 1..5).prop_map(Asked::Edits),
        2 => (issue(), 0..18_usize, prop::option::of(issue()))
            .prop_map(move |(at, status, after)| one(Step::Place(at, status, after))),
        1 => (issue(), 0..9_usize).prop_map(move |(at, kind)| one(Step::Status(at, kind))),
        1 => (issue(), 0..6_usize).prop_map(move |(at, label)| one(Step::Label(at, label))),
        1 => (issue(), 0..3_usize, issue()).prop_map(move |(a, how, b)| one(Step::Relate(a, how, b))),
        1 => (issue(), issue()).prop_map(move |(a, b)| one(Step::Unrelate(a, b))),
        2 => (issue(), any::<bool>()).prop_map(move |(at, team)| one(Step::MoveToTeam(at, team))),
        1 => (issue(), any::<bool>()).prop_map(move |(at, is)| one(Step::Stuck(None, at, is))),
        1 => (0..3_usize).prop_map(move |who| one(Step::Rename(who))),
    ]
}

/// Asks for it, as somebody would who sees what is there. A refusal is fine too.
pub fn ask(world: &mut World, asked: &Asked) {
    let edits = match asked {
        Asked::One(step) => return world.take(step),
        Asked::Edits(edits) => edits,
    };
    let b = &world.b;
    let edits = edits
        .iter()
        .filter_map(|(at, what, to)| an_edit(b, &world.issue(*at), *what, *to, &world.issue(*to)));
    let edits: Vec<Edit> = edits.collect();
    let _ = b.store.edit(&owner_ctx(), &edits);
}
