//! Follow the labels of issues and projects through several joins. A label can
//! stand for two others by now. Taking one join back mustn't lose the other.

use super::{claims, ids, worlds};
use crate::common::asked::undo;
use crate::common::bin::{empty, trashed};
use crate::common::edits::{add, change_it, edit, edit_and_say_yes, new_project, remove};
use crate::common::newest_event;
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{ChangedSince, CoreError, Field, NewLabel, TrashKind, What};
use proptest::prelude::*;
use serde_json::json;
use std::collections::BTreeSet;

#[derive(Clone, Debug)]
enum Act {
    Join(usize, usize),
    // Which join, which line of it, and whether to say yes.
    Undo(usize, usize, bool),
    Wear(usize, usize, bool),
    Near(usize, usize, bool, bool),
    Trash(usize, bool),
    BinLabel(usize, bool),
    Empty(usize),
    Rename(usize, usize),
    Group(usize, usize),
    Claim(usize, bool),
}

fn act() -> impl Strategy<Value = Act> {
    use Act::*;
    let label = 0..8usize;
    let thing = 0..6usize;
    let yes = any::<bool>();
    prop_oneof![
        22 => (label.clone(), label.clone()).prop_map(|(a,b)| Join(a,b)),
        31 => (0..12usize, 0..16usize, yes).prop_map(|(j,k,y)| Undo(j,k,y)),
        10 => (0..3usize, thing.clone(), yes, yes).prop_map(|(j,n,s,y)| Near(j,n,s,y)),
        12 => (thing.clone(), label.clone(), yes).prop_map(|(n,l,y)| Wear(n,l,y)),
        6 => (thing, yes).prop_map(|(n,y)| Trash(n,y)),
        7 => (label.clone(), yes).prop_map(|(l,y)| BinLabel(l,y)),
        4 => label.clone().prop_map(Empty),
        2 => (label.clone(), 0..100usize).prop_map(|(l,n)| Rename(l,n)),
        3 => (label, 0..3usize).prop_map(|(l,n)| Group(l,n)),
        4 => (0..4usize, yes).prop_map(|(n,y)| Claim(n,y)),
    ]
}

#[derive(Debug)]
struct Join {
    from: i64,
    into: i64,
    at: i64,
    holds: bool,
    lines: Vec<i64>,
    last: i64,
    removed: BTreeSet<i64>,
}

// Read the links themselves. The page hides some of them in the trash.
fn worn(b: &Bench) -> BTreeSet<(String, i64)> {
    b.store.read(|conn| {
        let mut s = conn.prepare(
            "SELECT prefix || '-' || number, label_id FROM issue_labels
             JOIN issues ON issues.id = issue_id JOIN teams ON teams.id = team_id
             UNION ALL SELECT name, label_id FROM project_labels JOIN projects ON projects.id = project_id"
        )?;
        let mut all = BTreeSet::new();
        for pair in s.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))? {
            assert!(all.insert(pair?), "a label is on twice");
        }
        Ok(all)
    }).unwrap()
}

/// Whether a question says that something is in the trash, and the database says so too: it is
/// there, and `before` it had two labels of one group.
fn no_longer_fits(b: &Bench, before: &BTreeSet<(String, i64)>, one: &ChangedSince) -> bool {
    let says_so = format!("{} is in the trash. ", one.what);
    if !(one.also.as_ref()).is_some_and(|also| also.starts_with(&says_so)) {
        return false;
    }
    let is_it = |on: &str| one.what == on || one.what == format!("The project \"{on}\"");
    let its: Vec<_> = before.iter().filter(|(on, _)| is_it(on)).collect();
    let Some((name, _)) = its.first() else {
        return false;
    };
    let labels = json!(its.iter().map(|(_, label)| label).collect::<Vec<_>>()).to_string();
    let sql = "SELECT EXISTS(SELECT 1 FROM issues JOIN teams ON teams.id = team_id
                             WHERE prefix || '-' || number = ?1 AND issues.trashed_at IS NOT NULL
                             UNION ALL SELECT 1 FROM projects
                             WHERE name = ?1 AND trashed_at IS NOT NULL)
               AND EXISTS(SELECT 1 FROM labels WHERE id IN (SELECT value FROM json_each(?2))
                          GROUP BY grp HAVING grp IS NOT NULL AND count(*) > 1)";
    let read = |conn: &rusqlite::Connection| {
        Ok(conn.query_row(sql, [name, &labels], |r| r.get::<_, bool>(0))?)
    };
    b.store.read(read).unwrap()
}

fn walk(start: [u8; 6], acts: &[Act]) {
    use Act::*;
    let b = Bench::quick();
    let agent = b.agent("agent-a", "one");
    let labels = ["A", "B", "C", "D", "Everywhere", "Big", "Small", "Huge"].map(|name| {
        let new = NewLabel {
            team: (!matches!(name, "Everywhere" | "Huge")).then(|| "TST".into()),
            group: matches!(name, "Big" | "Small" | "Huge").then(|| "Size".into()),
            name: name.into(),
            color: None,
        };
        b.store.add_label_to_team(&owner_ctx(), new).unwrap()
    });
    let things = ["One", "Two", "Three", "Four", "P0", "P1"].map(|title| {
        if title.starts_with('P') {
            What::Project(
                b.store
                    .add_project(&owner_ctx(), new_project(title))
                    .unwrap(),
            )
        } else {
            What::Issue(b.issue(title))
        }
    });
    let wear = |n: usize, label: i64, on: bool| {
        let to = if on {
            add(json!([label]))
        } else {
            remove(json!([label]))
        };
        let _ = change_it(&b, things[n].clone(), Field::Labels, json!(null), to);
    };
    for (thing, mask) in things.iter().zip(start) {
        let mut initial = Vec::new();
        for (bit, label) in labels.iter().enumerate() {
            if mask & (1 << bit) != 0 {
                initial.push(*label);
            }
        }
        if !initial.is_empty() {
            change_it(
                &b,
                thing.clone(),
                Field::Labels,
                json!(null),
                add(json!(initial)),
            )
            .unwrap();
        }
    }
    // Whether one of the two labels was removed for good.
    let is_gone = |join: &self::Join| {
        let sql = "SELECT count(*) > 0 FROM labels WHERE id IN (?1, ?2) AND emptied_at IS NOT NULL";
        let ids = [join.from, join.into];
        let read = b
            .store
            .read(|conn| Ok(conn.query_row(sql, ids, |r| r.get::<_, bool>(0))?));
        read.unwrap()
    };
    let mut joins: Vec<self::Join> = Vec::new();
    // Keep each origin separately, even when two have become the same label.
    let mut origins: Vec<_> = worn(&b).into_iter().map(|(on, l)| (on, l, 0)).collect();
    for (turn, act) in acts.iter().enumerate() {
        b.clock.advance(7);
        let before = worn(&b);
        let at = newest_event(&b);
        let held = claims(&b, true);
        let binned = ids(&b, TrashKind::Issue, true);
        let unchanged = || assert_eq!((worn(&b), newest_event(&b)), (before.clone(), at));
        let mut agreed = BTreeSet::new();
        let mut exchange = None;
        let bin = |kind, id: &str, out| {
            if out {
                let _ = b.store.put_back(&owner_ctx(), kind, id);
            } else {
                let _ = b.store.trash(&owner_ctx(), kind, id);
            }
        };
        match *act {
            Join(f, i) => {
                let (from, into) = (labels[f], labels[i]);
                let mut result = b.store.join_labels(&owner_ctx(), from, into, None);
                let mut loses = false;
                if let Err(CoreError::Changed { now, .. }) = &result {
                    unchanged();
                    loses = true;
                    result = b
                        .store
                        .join_labels(&owner_ctx(), from, into, now["mark"].as_str());
                }
                let lines = match result {
                    Ok(lines) => lines,
                    Err(CoreError::Invalid(_) | CoreError::NotFound(_)) => {
                        unchanged();
                        continue;
                    }
                    Err(why) => panic!("{why:?}"),
                };
                let after = worn(&b);
                let mut join = self::Join {
                    from,
                    into,
                    at: lines[0],
                    holds: true,
                    last: lines[0],
                    lines,
                    removed: before.difference(&after).map(|(_, l)| *l).collect(),
                };
                if loses {
                    for (on, l) in before.difference(&after) {
                        if *l != from {
                            agreed.insert(on.clone());
                        }
                    }
                }
                // Try both directions at once too. A changed group in the trash
                // can mean that what was there before no longer fits.
                if turn % 2 == 0 {
                    let joined_at = newest_event(&b);
                    match undo(&b, join.last) {
                        Ok(back) => {
                            assert_eq!(worn(&b), before);
                            let event = back.events[0];
                            let again = match undo(&b, event) {
                                Err(CoreError::ChangedSince { shown, .. }) if loses => {
                                    assert_eq!(worn(&b), before);
                                    b.store.undo(&owner_ctx(), event, Some(&shown)).unwrap()
                                }
                                other => other.unwrap(),
                            };
                            assert_eq!(worn(&b), after);
                            join.last = again.events[0];
                            join.lines.extend(back.events);
                            join.lines.extend(again.events);
                        }
                        // Something in the trash can have two labels whose group allows only one
                        // by now. Joining costs no third label, but parting can cost it the
                        // second. Then the owner is asked, and nothing has changed yet.
                        Err(CoreError::ChangedSince { changed, .. })
                            if loses
                                || changed.iter().all(|one| no_longer_fits(&b, &before, one)) =>
                        {
                            if !loses {
                                assert!(!changed.is_empty());
                                for one in changed {
                                    assert_eq!(one.field, Some(Field::Labels));
                                    assert_ne!(one.now, one.back);
                                }
                            }
                            assert_eq!((worn(&b), newest_event(&b)), (after, joined_at));
                        }
                        Err(why) => panic!("{why:?}"),
                    }
                }
                joins.push(join);
            }
            Undo(n, line, yes) => {
                if joins.is_empty() {
                    continue;
                }
                let index = joins.len() - 1 - n % joins.len();
                let j = &joins[index];
                let event = match line % 4 {
                    0 if j.holds => j.lines[0],
                    3 => j.lines[line / 4 % j.lines.len()],
                    _ => j.last,
                };
                let mut result = undo(&b, event);
                if let Err(CoreError::ChangedSince { shown, changed }) = &result {
                    unchanged();
                    if !yes {
                        continue;
                    }
                    for one in changed {
                        for words in [Some(&one.what), one.also.as_ref(), one.now.as_ref()]
                            .into_iter()
                            .flatten()
                        {
                            agreed.extend(
                                words
                                    .split(|c: char| !(c.is_alphanumeric() || c == '-'))
                                    .map(str::to_owned),
                            );
                        }
                    }
                    result = b.store.undo(&owner_ctx(), event, Some(shown));
                }
                let done = match result {
                    Ok(done) => done,
                    Err(why @ (CoreError::Invalid(_) | CoreError::NotFound(_))) => {
                        unchanged();
                        // If a new join would do, only one that was made later can stand in
                        // the way of doing this one again, and not by putting more into the
                        // label that goes.
                        let anew = b.store.before_join(j.from, j.into);
                        let mut later = joins[index + 1..].iter();
                        let later = later.any(|later| later.holds && later.into != j.from);
                        assert!(
                            j.holds || event != j.last || anew.is_err() || later,
                            "{why} at {act:?}: {joins:?}"
                        );
                        continue;
                    }
                    Err(why) => panic!("{why:?}"),
                };
                // Even when a loss was agreed, bringing an extra label back
                // later would be wrong. The join that took it off goes first.
                // Doing one again brings none back. So those that were made before
                // it stay, and so does one that can never go back, or that put
                // more into the label that goes.
                for (n, later) in joins.iter().enumerate() {
                    let made_later = n > index && later.into != j.from;
                    let counts = j.holds || made_later && !is_gone(later);
                    if counts && later.holds && later.last > j.last {
                        assert!(
                            !later.removed.contains(&j.from) && !later.removed.contains(&j.into),
                            "out of order: {joins:?}"
                        );
                    }
                }
                let j = &mut joins[index];
                j.holds = !j.holds;
                j.at = done.events[0];
                j.last = j.at;
                j.lines.extend(done.events);
                if j.holds {
                    j.removed = before.difference(&worn(&b)).map(|(_, l)| *l).collect();
                } else {
                    exchange = Some((j.from, j.into));
                }
            }
            Near(k, n, second, on) => {
                if joins.is_empty() {
                    continue;
                }
                let j = &joins[joins.len() - 1 - k % joins.len()];
                wear(n, if second { j.into } else { j.from }, on);
            }
            Wear(n, l, on) => wear(n, labels[l], on),
            Trash(n, out) => match &things[n] {
                What::Issue(id) => {
                    if b.shown(id).is_none() {
                        bin(TrashKind::Issue, id, out);
                    }
                }
                What::Project(id) => bin(TrashKind::Project, &id.to_string(), out),
                _ => unreachable!(),
            },
            BinLabel(l, out) => bin(TrashKind::Label, &labels[l].to_string(), out),
            Empty(l) => {
                let id = if l % 2 == 0 && !joins.is_empty() {
                    joins[l / 2 % joins.len()].from
                } else {
                    labels[l]
                };
                if trashed(&b)
                    .iter()
                    .any(|i| i.kind == TrashKind::Label && i.id == id.to_string())
                {
                    empty(&b, &[(TrashKind::Label, &id)]);
                }
            }
            Rename(l, to) => {
                let _ = change_it(
                    &b,
                    What::Label(labels[l]),
                    Field::Name,
                    json!(null),
                    json!(format!("N{to}")),
                );
            }
            Group(l, to) => {
                let group = [json!(null), json!("Size"), json!("Kind")][to].clone();
                edit_and_say_yes(
                    &b,
                    edit(What::Label(labels[l]), Field::Group, json!(null), group),
                );
            }
            Claim(n, take) => {
                let What::Issue(id) = &things[n] else {
                    unreachable!()
                };
                if take {
                    let _ = b.store.claim(&agent.ctx(), id, true, &[]);
                } else {
                    let _ = b.store.unclaim(&agent.ctx(), id, None);
                }
                continue;
            }
        }
        assert_eq!(claims(&b, true), held);
        if !matches!(act, Trash(..)) {
            assert_eq!(ids(&b, TrashKind::Issue, true), binned);
        }
        let after = worn(&b);
        let mut active: Vec<_> = joins.iter().filter(|j| j.holds).collect();
        active.sort_by_key(|j| j.at);
        let mut known = BTreeSet::new();
        origins.retain(|(on, label, since)| {
            let mut expected = *label;
            for j in &active {
                if j.at > *since && j.from == expected {
                    expected = j.into;
                }
            }
            let pair = (on.clone(), expected);
            if after.contains(&pair) {
                known.insert(pair);
                return true;
            }
            // A hand edit can remove a label. Undo also exchanges its own
            // destination for its source, even if put on again by hand.
            let swapped = exchange.is_some_and(|(from, into)| {
                let back = (on.clone(), from);
                *label == into
                    && expected == into
                    && after.contains(&back)
                    && !before.contains(&back)
            });
            assert!(
                !matches!(act, Join(..) | Undo(..)) || agreed.contains(on) || swapped,
                "lost {label} on {on} (now {expected}) at {act:?}: {joins:?}"
            );
            false
        });
        let now = newest_event(&b);
        origins.extend(
            after
                .difference(&known)
                .map(|(on, l)| (on.clone(), *l, now)),
        );
    }
}

#[test]
fn a_shared_label_after_emptying() {
    use Act::*;
    walk(
        [5, 0, 0, 0, 0, 0],
        &[Join(0, 1), Join(2, 1), Empty(2), Undo(1, 0, false)],
    );
}

#[test]
fn a_group_changed_while_the_issue_was_in_the_trash() {
    use Act::*;
    walk(
        [0, 0, 0, (1 << 4) | (1 << 7), 0, 0],
        &[Trash(3, false), Group(4, 1), Join(7, 4)],
    );
}

#[test]
fn a_label_taken_off_by_a_group() {
    use Act::*;
    walk(
        [5, 0, 0, 0, 0, 0],
        &[Join(0, 5), Join(2, 6), Undo(1, 0, false)],
    );
}

#[test]
fn an_older_join_repeated_after_a_newer_one() {
    use Act::*;
    walk(
        [5, 0, 0, 0, 5, 0],
        &[
            Join(0, 5),
            Undo(0, 0, true),
            Join(2, 6),
            Undo(1, 1, true),
            Undo(0, 0, true),
            Undo(1, 0, true),
            Undo(0, 0, true),
        ],
    );
}

#[test]
fn a_join_repeated_after_its_first_label_got_another_one() {
    use Act::*;
    walk(
        [1, 2, 3, 0, 3, 0],
        &[
            Join(1, 2),
            Undo(0, 0, true),
            Join(0, 1),
            Undo(1, 1, true),
            Undo(1, 1, true),
            Undo(0, 0, true),
            Undo(0, 1, true),
            Undo(1, 1, true),
        ],
    );
}

#[test]
fn a_join_repeated_after_one_into_its_first_label_took_off_its_second() {
    use Act::*;
    walk(
        [33, 64, 0, 0, 33, 0],
        &[
            Join(6, 5),
            Undo(0, 0, true),
            Join(0, 6),
            Undo(1, 1, true),
            Undo(1, 1, true),
            Undo(0, 0, true),
        ],
    );
}

#[test]
fn two_labels_in_the_trash_whose_group_allows_one_by_now() {
    use Act::*;
    walk(
        [0, 0, 0, 0, 0, 9],
        &[
            Trash(5, false),
            Group(3, 1),
            Group(0, 1),
            Join(2, 1),
            Join(3, 0),
        ],
    );
}

proptest! {
    #![proptest_config(worlds(2))]
    #[test]
    fn joins_and_hand_edits(start in any::<[u8; 6]>(), acts in prop::collection::vec(act(), 5..26)) {
        walk(start, &acts);
    }
}
