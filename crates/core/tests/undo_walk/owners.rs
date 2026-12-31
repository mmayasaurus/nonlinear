//! Keep a second list of owners as if nobody ever left the crew. A choice made
//! while somebody is away also leaves them out until that choice is taken back.

use super::{
    add, drag, newest_event, remove, row, set, status, status_from, undo, undo_anyway, worlds,
};
use crate::common::bin::{put_back, trash};
use nonlinear_core::{CoreError, Field, TrashKind, testing::Bench};
use proptest::prelude::*;
use serde_json::json;

struct Choice {
    line: i64,
    who: usize,
    added: bool,
    // Who was missing from the list when the owner made this choice.
    omitted: [bool; 4],
    undone: bool,
}

fn walk(order: [usize; 3], leave: usize, finish: bool, turns: &[(usize, usize)]) {
    let b = Bench::quick();
    let id = b.issue("One");
    let names = ["agent-a", "agent-b", "agent-c", "owner"];
    let mut came = [0; 3];
    for who in 0..3 {
        let agent = b.agent(names[who], "one");
        trash(&b, TrashKind::Crew, agent.id);
        put_back(&b, TrashKind::Crew, agent.id);
        came[who] = newest_event(&b);
    }
    let choose = |who: usize, added: bool, omitted| {
        let change = if added { add } else { remove };
        let to = change(json!([names[who]]));
        let line = set(&b, &id, Field::Owners, json!(null), to).unwrap()[0];
        Choice {
            line,
            who,
            added,
            omitted,
            undone: false,
        }
    };
    let mut choices: Vec<_> = (0..4).map(|who| choose(who, true, [false; 4])).collect();
    let mut would_own = [true; 4];
    let mut visible = would_own;
    let mut away = [false; 4];
    let mut done = false;
    let mut returns = Vec::new();
    for &who in &order[..leave] {
        if finish && !returns.is_empty() && !done {
            drag(&b, &id, status(&b, "TST", "done"), None).unwrap();
            done = true;
        }
        let retired = if done {
            undo(&b, came[who])
        } else {
            undo_anyway(&b, came[who])
        };
        returns.push((who, retired.unwrap().events[0], !done));
        away[who] = true;
        visible[who] = done;
    }

    // Let the rest return at the end, even in a short walk.
    let rest = [(8, 0); 3];
    for &(turn, which) in turns.iter().chain(&rest) {
        match turn {
            0..=3 if !away[turn] => {
                choices.push(choose(turn, !visible[turn], away));
                visible[turn] = !visible[turn];
                would_own[turn] = visible[turn];
            }
            4..=6 => {
                let at = which % choices.len();
                let choice = &mut choices[at];
                let who = choice.who;
                let on = !choice.added;
                let result = undo(&b, choice.line);
                if on && away[who] && !done {
                    assert!(
                        matches!(result, Err(CoreError::Invalid(ref why)) if why.ends_with("Reinstate the agent first or choose the owners yourself."))
                    );
                    continue;
                }
                let taken = result.unwrap();
                if visible[who] == on && (!away[who] || on || !would_own[who]) {
                    assert!(taken.events.is_empty());
                    continue;
                }
                assert_eq!(taken.events.len(), 1, "the choice must have a line");
                choice.line = taken.events[0];
                choice.added = on;
                choice.undone = !choice.undone;
                would_own[who] = on;
                visible[who] = on;
            }
            7 => {
                let to = status(&b, "TST", if done { "todo" } else { "done" });
                if which % 2 == 0 {
                    let from = status_from(&row(&b, &id));
                    set(&b, &id, Field::Status, from, json!(to)).unwrap();
                } else {
                    drag(&b, &id, to, None).unwrap();
                }
                done = !done;
                if !done {
                    for who in 0..3 {
                        visible[who] &= !away[who];
                    }
                }
            }
            8 if !returns.is_empty() => {
                let (who, event, lost) = returns.remove(which % returns.len());
                came[who] = undo(&b, event).unwrap().events[0];
                away[who] = false;
                if lost && would_own[who] && !choices.iter().any(|c| c.omitted[who] && !c.undone) {
                    visible[who] = true;
                }
            }
            // Somebody who is here leaves, also for the second time.
            9 if !away[which % 3] => {
                let who = which % 3;
                let retired = match undo(&b, came[who]) {
                    Err(CoreError::ChangedSince { .. }) => undo_anyway(&b, came[who]),
                    other => other,
                };
                returns.push((who, retired.unwrap().events[0], visible[who] && !done));
                choices.iter_mut().for_each(|c| c.omitted[who] = false);
                away[who] = true;
                visible[who] &= done;
            }
            _ => continue,
        }
        let expected: Vec<_> = [3, 0, 1, 2]
            .into_iter()
            .filter(|i| visible[*i])
            .map(|i| names[i])
            .collect();
        assert_eq!(row(&b, &id).owners, expected);
    }
}

#[test]
fn undoing_the_owners_own_choice_leaves_the_agents_share() {
    walk([0, 1, 2], 1, false, &[(4, 3)]);
}

#[test]
fn a_hand_edit_before_leaving_can_make_an_undo_empty() {
    // Take the first agent off, retire it, then undo the original gift.
    walk([1, 0, 2], 1, false, &[(0, 0), (9, 0), (4, 0)]);
}

#[test]
fn an_older_gift_is_done_again_during_a_second_absence() {
    // The first agent comes back. Take the second off, put it back and undo
    // that gift. The first leaves again before the gift is repeated.
    walk(
        [0, 1, 2],
        1,
        false,
        &[(8, 0), (1, 0), (1, 0), (4, 5), (9, 0), (4, 5)],
    );
}

proptest! {
    #![proptest_config(worlds(6))]
    #[test]
    fn who_owns_it_after_several_returns(
        order in Just([0, 1, 2]).prop_shuffle(),
        leave in 1..=3usize, finish in any::<bool>(),
        turns in prop::collection::vec((0..10usize, 0..20usize), 4..24),
    ) {
        walk(order, leave, finish, &turns);
    }
}
