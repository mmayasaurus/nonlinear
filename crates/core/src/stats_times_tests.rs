//! The last stretch of being stuck has to agree with the issue after every step.
#![allow(clippy::unwrap_used)]

use rand::{RngExt, SeedableRng, rngs::StdRng};

use super::stuck_times;
use crate::CoreError;
use crate::issues::find_issue;
use crate::store::newest_event;
use crate::testing::{Bench, owner_ctx};

#[test]
fn stuck_times_follow_the_issue_through_undos_and_redos() {
    let b = Bench::quick();
    for seed in 0..16 {
        let mut dice = StdRng::seed_from_u64(seed);
        let id = b.issue("one");
        let issue = b.store.read(|c| Ok(find_issue(c, &id)?.id)).unwrap();
        let start = b.store.now();
        let mut steps = Vec::new();
        let mut now = b.store.view_issue(&id).unwrap();
        for n in 0..32 {
            let choice = dice.random_range(0..6);
            if now.status_kind == "done" || choice == 0 {
                let kind = if now.status_kind == "done" {
                    "todo"
                } else {
                    "done"
                };
                b.store.set_status(&owner_ctx(), &id, kind).unwrap();
                steps.push(b.store.read(|c| Ok(newest_event(c)?)).unwrap());
            } else if choice < 4 || steps.is_empty() {
                let reason = (now.stuck.is_none() || choice == 1).then(|| n.to_string());
                let events = b.store.stuck(&owner_ctx(), &id, reason.as_deref()).unwrap();
                steps.push(events[0]);
            } else {
                // Taking back the new step in turn is a redo.
                let which = dice.random_range(0..steps.len());
                let undo = |yes| b.store.undo(&owner_ctx(), steps[which], yes);
                let back = match undo(None) {
                    Err(CoreError::ChangedSince { shown, .. }) => undo(Some(&shown)),
                    result => result,
                }
                .unwrap();
                if let Some(&step) = back.events.first() {
                    steps[which] = step;
                }
            }
            // A closed stretch ends before this tick, even if it ended on this step.
            b.clock.advance(1);
            let at = b.store.now();
            now = b.store.view_issue(&id).unwrap();
            let times = b.store.read(|c| stuck_times(c, issue, at)).unwrap();
            let open = times.last().is_some_and(|&(_, end)| end == at);
            assert_eq!(
                open,
                now.stuck.is_some(),
                "seed {seed}, step {n}: {times:?}"
            );
            let mut last = start;
            for (from, to) in times {
                assert!(
                    last <= from && from <= to && to <= at,
                    "seed {seed}, step {n}"
                );
                last = to;
            }
        }
    }
}
