//! The last stretch of being stuck has to agree with the issue after every step.
#![allow(clippy::unwrap_used)]

use rand::{RngExt, SeedableRng, rngs::StdRng};
use serde_json::json;

use super::stuck_times;
use crate::issues::find_issue;
use crate::store::newest_event;
use crate::testing::{Bench, owner_ctx};
use crate::{Change, CoreError, Edit, Field, What};

#[test]
fn stuck_times_follow_the_issue_through_undos_and_redos() {
    let b = Bench::quick();
    // Seed 43 once left the last stretch closed on a stuck issue.
    for seed in (1..=15).chain([43]) {
        let mut dice = StdRng::seed_from_u64(seed);
        let id = b.issue("one");
        let issue = b.store.read(|c| Ok(find_issue(c, &id)?.id)).unwrap();
        let start = b.store.now();
        let mut steps = Vec::new();
        let mut now = b.store.view_issue(&id).unwrap();
        for n in 0..32 {
            let choice = dice.random_range(0..8);
            if now.status_kind == "done" || choice == 0 {
                let kind = if now.status_kind == "done" {
                    "todo"
                } else {
                    "done"
                };
                b.store.set_status(&owner_ctx(), &id, kind).unwrap();
                let step = b.store.read(|c| Ok(newest_event(c)?)).unwrap();
                steps.push((step, step, true));
            } else if choice == 1 && now.stuck.is_some() {
                let edit = Edit {
                    what: What::Issue(id.clone()),
                    changes: vec![Change {
                        field: Field::NotStuck,
                        from: json!(now.stuck),
                        to: json!({"reason": n.to_string(), "at": b.store.now(), "by": "owner"}),
                    }],
                };
                let step = b.store.edit(&owner_ctx(), &[edit]).unwrap()[0];
                steps.push((step, step, true));
            } else if choice < 4 || steps.is_empty() {
                let reason = (now.stuck.is_none() || choice == 2).then(|| n.to_string());
                let events = b.store.stuck(&owner_ctx(), &id, reason.as_deref()).unwrap();
                steps.push((events[0], events[0], true));
            } else {
                // After a redo the original line can be taken back again too.
                let which = dice.random_range(0..steps.len());
                let (first, latest, holds) = steps[which];
                let target = if holds && dice.random() {
                    first
                } else {
                    latest
                };
                let undo = |yes| b.store.undo(&owner_ctx(), target, yes);
                let back = match undo(None) {
                    Err(CoreError::ChangedSince { shown, .. }) => undo(Some(&shown)),
                    result => result,
                }
                .unwrap();
                if let Some(&step) = back.events.first() {
                    steps[which] = (first, step, !holds);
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
