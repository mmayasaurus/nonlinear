//! Joining two labels: what has which label afterwards, what is refused, and that one undo
//! gives back exactly what was.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::collections::BTreeSet;

use common::asked::{lines_after, undo, undo_anyway};
use common::bin::{empty, put_back, trash, trashed};
use common::edits::{basics, changed, events_after, invalid, kinds, new_project, row, set};
use common::{newest_event, parts};
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{Actor, Clock, CoreError, Ctx, Field, NewLabel, Part, TrashKind, What};
use serde_json::json;

fn label_of(b: &Bench, team: Option<&str>, group: Option<&str>, name: &str) -> i64 {
    let new = NewLabel {
        team: team.map(str::to_owned),
        group: group.map(str::to_owned),
        name: name.into(),
        color: None,
    };
    b.store.add_label_to_team(&owner_ctx(), new).unwrap()
}

/// A label of the team `TST`, in no group.
fn label(b: &Bench, name: &str) -> i64 {
    label_of(b, Some("TST"), None, name)
}

fn put(b: &Bench, id: &str, labels: &[i64]) {
    set(
        b,
        id,
        Field::Labels,
        json!(null),
        json!({ "add": labels, "remove": [] }),
    )
    .unwrap();
}

/// An issue with these labels.
fn issue(b: &Bench, title: &str, labels: &[i64]) -> String {
    let id = b.issue(title);
    if !labels.is_empty() {
        put(b, &id, labels);
    }
    id
}

/// The labels that an issue has in the database, whether it shows or not.
fn worn(b: &Bench, id: &str) -> BTreeSet<i64> {
    let sql = "SELECT label_id FROM issue_labels JOIN issues ON issues.id = issue_id
               JOIN teams ON teams.id = team_id WHERE prefix || '-' || number = ?1";
    numbers(b, sql, id)
}

fn worn_by_project(b: &Bench, project: i64) -> BTreeSet<i64> {
    let sql = "SELECT label_id FROM project_labels WHERE project_id = ?1";
    numbers(b, sql, &project.to_string())
}

fn numbers(b: &Bench, sql: &str, of: &str) -> BTreeSet<i64> {
    let read = b.store.read(|c| {
        let mut statement = c.prepare(sql)?;
        let all = statement.query_map([of], |r| r.get(0))?;
        Ok(all.collect::<Result<BTreeSet<i64>, _>>()?)
    });
    read.unwrap()
}

/// How often something has a label. Never more than once.
fn rows_with(b: &Bench, label: i64) -> i64 {
    let sql = "SELECT (SELECT count(*) FROM issue_labels WHERE label_id = ?1)
                   + (SELECT count(*) FROM project_labels WHERE label_id = ?1)";
    let read = b
        .store
        .read(|c| Ok(c.query_row(sql, [label], |r| r.get(0))?));
    read.unwrap()
}

fn set_of(labels: &[i64]) -> BTreeSet<i64> {
    labels.iter().copied().collect()
}

fn join(b: &Bench, from: i64, into: i64) -> Result<Vec<i64>, CoreError> {
    b.store.join_labels(&owner_ctx(), from, into, None)
}

fn names(b: &Bench) -> Vec<String> {
    let labels = basics(b).labels;
    labels.into_iter().map(|label| label.name).collect()
}

/// Six things that have the one label, the other, both or neither, and what each of them has
/// in the database.
struct World {
    b: Bench,
    old: i64,
    new: i64,
    other: i64,
    /// Issues: only the old one, only the new one, both, neither, and the old one in the trash.
    ids: [String; 5],
    project: i64,
}

impl World {
    fn new() -> World {
        let b = Bench::quick();
        let (old, new, other) = (label(&b, "Old"), label(&b, "New"), label(&b, "Other"));
        let ids = [
            issue(&b, "Only the old one", &[old, other]),
            issue(&b, "Only the new one", &[new]),
            issue(&b, "Both", &[new, old]),
            issue(&b, "Neither", &[other]),
            issue(&b, "In the trash", &[old]),
        ];
        trash(&b, TrashKind::Issue, &ids[4]);
        let project = b
            .store
            .add_project(&owner_ctx(), new_project("A project"))
            .unwrap();
        let add = json!({ "add": [old], "remove": [] });
        let labels = common::edits::edit(What::Project(project), Field::Labels, json!(null), add);
        b.store.edit(&owner_ctx(), &[labels]).unwrap();
        World {
            b,
            old,
            new,
            other,
            ids,
            project,
        }
    }

    /// What everything has, by the database's own rows.
    fn all(&self) -> Vec<BTreeSet<i64>> {
        let mut all: Vec<_> = self.ids.iter().map(|id| worn(&self.b, id)).collect();
        all.push(worn_by_project(&self.b, self.project));
        all
    }
}

#[test]
fn joining_labels_and_undoing_it_leave_the_owners_check_in_place() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let (old, new) = (label(&b, "Old"), label(&b, "New"));
    let id = issue(&b, "One", &[old]);
    b.store
        .add_label(&owner_ctx(), &id, "I want to see it")
        .unwrap();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.done(&a.ctx(), &id, "Done.").unwrap();
    let waiting = b.store.numbers().unwrap();
    assert_eq!(waiting.waiting, 1);
    let notices = b.store.worth_a_notice(0, 10).unwrap();
    assert_eq!(notices.len(), 1);
    let joined = join(&b, old, new).unwrap();
    assert_eq!(b.store.numbers().unwrap(), waiting);
    assert_eq!(b.store.worth_a_notice(0, 10).unwrap(), notices);
    undo(&b, joined[0]).unwrap();
    assert_eq!(b.store.numbers().unwrap(), waiting);
    assert_eq!(b.store.worth_a_notice(0, 10).unwrap(), notices);
}

#[test]
fn everything_with_the_one_label_has_the_other_afterwards_once() {
    let w = World::new();
    let (b, old, new, other) = (&w.b, w.old, w.new, w.other);
    let before = b.store.before_join(old, new).unwrap();
    // Two issues get it, one of them in the trash. The one with both isn't counted.
    let counted = [
        before.issues,
        before.projects,
        before.lose_issues,
        before.lose_projects,
    ];
    assert_eq!(counted, [2, 1, 0, 0]);
    let at = newest_event(b);
    let events = join(b, old, new).unwrap();
    assert_eq!(
        w.all(),
        [
            set_of(&[new, other]),
            set_of(&[new]),
            set_of(&[new]),
            set_of(&[other]),
            set_of(&[new]),
            set_of(&[new]),
        ]
    );
    // Nothing has the one that went, and nothing has the other one twice.
    assert_eq!((rows_with(b, old), rows_with(b, new)), (0, 5));
    assert_eq!(row(b, &w.ids[2]).labels, [new]);
    // The one in the trash has it when it comes back.
    put_back(b, TrashKind::Issue, &w.ids[4]);
    assert_eq!(row(b, &w.ids[4]).labels, [new]);
    // One step: a line for the two labels, one for each thing that changed, one for the
    // label that went. Whoever takes back one of them takes back all of them.
    let made = events_after(b, at);
    let made = &made[..made.len() - 1];
    assert_eq!(
        kinds(made),
        [
            "label.join",
            "issue.label",
            "issue.label",
            "issue.label",
            "project.labels",
            "label.trash"
        ]
    );
    assert_eq!(
        events,
        made.iter().map(|event| event.id).collect::<Vec<_>>()
    );
    // The label that went is in the trash, with nothing on it.
    let binned = trashed(b);
    let [gone] = &binned[..] else {
        panic!("{binned:?}")
    };
    assert_eq!(
        (gone.kind, gone.id.clone()),
        (TrashKind::Label, old.to_string())
    );
    assert_eq!(names(b), ["New", "Other"]);
}

#[test]
fn the_history_says_which_labels_were_joined_and_on_what() {
    let w = World::new();
    let b = &w.b;
    let at = newest_event(b);
    join(b, w.old, w.new).unwrap();
    let lines = lines_after(b, at);
    let said: Vec<_> = lines
        .iter()
        .map(|line| {
            let (before, after) = (line.before.as_deref(), line.after.as_deref());
            (line.what.as_str(), line.issue.as_deref(), before, after)
        })
        .collect();
    assert_eq!(
        said,
        [
            ("label.join", None, Some("Old"), Some("New")),
            ("issue.label", Some("TST-1"), Some("Old"), Some("New")),
            ("issue.label", Some("TST-3"), Some("Old"), None),
            ("issue.label", Some("TST-5"), Some("Old"), Some("New")),
            ("project.labels", None, Some("Old"), Some("New")),
            ("label.trash", None, Some("Old"), None),
        ]
    );
    assert!(lines.iter().all(|line| line.by == "owner" && line.can_undo));
    let step = lines[0].step;
    assert!(step.is_some() && lines.iter().all(|line| line.step == step));
    // Each issue has its own line in its own history.
    let own = b.store.history(Some("TST-1"), None, 10).unwrap();
    assert_eq!(own[0].what, "issue.label");
    assert_eq!(own[0].together, 2);
    assert_eq!(lines[0].together, 3);
}

#[test]
fn the_name_of_the_label_that_went_is_found_no_more() {
    let w = World::new();
    let (b, old) = (&w.b, w.old);
    join(b, old, w.new).unwrap();
    assert!(!names(b).contains(&"Old".to_owned()));
    for id in &w.ids[..4] {
        let view = b.store.view_issue(id).unwrap();
        assert!(!view.labels.contains(&"Old".to_owned()), "{id}");
        assert!(!row(b, id).labels.contains(&old), "{id}");
    }
    // By its number it is in the trash, and nobody can put it on anything from there.
    let by_number = set(
        b,
        &w.ids[3],
        Field::Labels,
        json!(null),
        json!({ "add": [old] }),
    );
    assert_eq!(
        invalid(by_number),
        "The label \"Old\" is in the trash. Put it back first."
    );
    // Whoever writes that name gets a new label, not the one that went.
    let by_name = json!({ "add": ["Old"], "remove": [] });
    set(b, &w.ids[3], Field::Labels, json!(null), by_name).unwrap();
    let again = basics(b).labels;
    let again = again.iter().find(|label| label.name == "Old").unwrap();
    assert!(again.id > w.other && again.id != old);
    assert_eq!(rows_with(b, old), 0);
}

#[test]
fn one_undo_gives_back_exactly_what_was_and_one_more_joins_them_again() {
    let w = World::new();
    let (b, old, new) = (&w.b, w.old, w.new);
    let before = w.all();
    let events = join(b, old, new).unwrap();
    let joined = w.all();
    // By any of its lines.
    let undone = undo(b, events[1]).unwrap();
    assert_eq!(w.all(), before);
    assert_eq!(trashed(b).len(), 1, "only the issue that was there before");
    assert_eq!(names(b), ["New", "Old", "Other"]);
    assert_eq!(
        undone.message,
        "The label \"Old\" is back. \"Old\" and \"New\" are two labels again."
    );
    // The issue with both has both again, and the one in the trash only the old one.
    assert_eq!(row(b, &w.ids[2]).labels, [old.min(new), old.max(new)]);
    assert_eq!(worn(b, &w.ids[4]), set_of(&[old]));
    // Taking that back joins them again.
    let again = undo(b, undone.events[0]).unwrap();
    assert_eq!(w.all(), joined);
    assert_eq!(names(b), ["New", "Other"]);
    assert_eq!(
        again.message,
        "\"Old\" is joined into \"New\" again. The label \"Old\" is in the trash again."
    );
    // And so on.
    undo(b, again.events[0]).unwrap();
    assert_eq!(w.all(), before);
}

/// Whatever got the first label while the two were parted gets the second when they are
/// joined again, as a join promises. Whoever joins them again hasn't seen those, and is asked.
#[test]
fn joining_again_takes_along_what_got_the_first_label_since() {
    let w = World::new();
    let (b, old, new, other) = (&w.b, w.old, w.new, w.other);
    let events = join(b, old, new).unwrap();
    let joined = w.all();
    let apart = undo(b, events[0]).unwrap();
    // Since then three more things have the old label, one of them in the trash by now.
    let later = issue(b, "Later", &[old]);
    let gone = issue(b, "Later and gone", &[old, other]);
    trash(b, TrashKind::Issue, &gone);
    put(b, &w.ids[3], &[old]);
    let parted = (w.all(), worn(b, &later), worn(b, &gone));
    let at = newest_event(b);
    let refused = undo(b, apart.events[0]).unwrap_err();
    let CoreError::ChangedSince { changed, .. } = &refused else {
        panic!("{refused:?}")
    };
    let [asked] = &changed[..] else {
        panic!("{changed:?}")
    };
    assert_eq!(
        (asked.what.as_str(), asked.called.as_str(), asked.field),
        ("the label \"Old\"", "contents", None)
    );
    assert_eq!(asked.now.as_deref(), Some("TST-4, TST-6, TST-7"));
    assert_eq!(
        asked.also.as_deref(),
        Some(
            "By now TST-4, TST-6, TST-7 have the label \"Old\" too. They would have \"New\" \
             instead."
        )
    );
    // Nothing happened yet.
    assert_eq!((w.all(), worn(b, &later), worn(b, &gone)), parted);
    assert_eq!(newest_event(b), at);
    let again = undo_anyway(b, apart.events[0]).unwrap();
    assert_eq!(
        again.message,
        "\"Old\" is joined into \"New\" again. TST-4, TST-6, TST-7 got \"Old\" since then, and \
         have \"New\" instead. The label \"Old\" is in the trash again."
    );
    // The old one has nothing on it, as after any join.
    assert_eq!(rows_with(b, old), 0);
    assert_eq!(names(b), ["New", "Other"]);
    assert_eq!(worn(b, &later), set_of(&[new]));
    assert_eq!(worn(b, &gone), set_of(&[new, other]));
    let mut with_those = joined.clone();
    with_those[3] = set_of(&[other, new]);
    assert_eq!(w.all(), with_those);
    // And one undo parts them again, with those that came later.
    undo(b, again.events[0]).unwrap();
    assert_eq!((w.all(), worn(b, &later), worn(b, &gone)), parted);
    assert_eq!(names(b), ["New", "Old", "Other"]);
}

/// Whoever changed labels since isn't written over without a word, and what they did to
/// other labels stays.
#[test]
fn what_somebody_changed_since_stays_or_is_asked_about() {
    let w = World::new();
    let (b, old, new, other) = (&w.b, w.old, w.new, w.other);
    let events = join(b, old, new).unwrap();
    // Somebody takes the new label off the issue that got it, and puts it on another one.
    let off = json!({ "add": [], "remove": [new] });
    set(b, &w.ids[0], Field::Labels, json!({ "add": [new] }), off).unwrap();
    put(b, &w.ids[3], &[new]);
    // And one more label comes onto the issue that had both.
    put(b, &w.ids[2], &[other]);
    undo(b, events[0]).unwrap();
    assert_eq!(
        w.all(),
        [
            // It had the old one and has it again. Nobody put the new one back on it.
            set_of(&[old, other]),
            set_of(&[new]),
            // Both again, and what came since.
            set_of(&[old, new, other]),
            // It never had the old one, so the join did nothing to it, and neither does this.
            set_of(&[other, new]),
            set_of(&[old]),
            set_of(&[old]),
        ]
    );
}

/// A group that allows one label at most still does.
#[test]
fn where_the_other_label_allows_no_second_one_of_its_group_the_owner_is_asked_first() {
    let b = Bench::quick();
    let old = label(&b, "Old");
    let big = label_of(&b, Some("TST"), Some("Size"), "Big");
    let small = label_of(&b, Some("TST"), Some("Size"), "Small");
    let ids = [
        issue(&b, "Old and small", &[old, small]),
        issue(&b, "Only old", &[old]),
        issue(&b, "Old and small, in the trash", &[small, old]),
    ];
    trash(&b, TrashKind::Issue, &ids[2]);
    let all = || ids.clone().map(|id| worn(&b, &id));
    let before = all();
    let seen = b.store.before_join(old, big).unwrap();
    assert_eq!((seen.issues, seen.lose_issues), (3, 2));
    // Without having seen that, nothing happens, and the refusal gives the numbers.
    let at = newest_event(&b);
    let refused = join(&b, old, big);
    assert_eq!(
        refused.as_ref().unwrap_err().to_string(),
        "2 issues have several labels of that group, and would keep only the one that was put \
         on last. So nothing was saved yet. Say that you know it, then try again."
    );
    let (what, field, now) = changed(refused);
    assert_eq!(
        (what.as_str(), field),
        ("the label \"Size › Big\"", Field::Labels)
    );
    // The refusal has the mark too, for whoever asks the owner right then.
    assert_eq!(
        now,
        json!({ "issues": 2, "projects": 0, "mark": seen.mark })
    );
    assert_eq!((all(), newest_event(&b)), (before.clone(), at));
    // Nor with a yes to something else.
    let other = b
        .store
        .join_labels(&owner_ctx(), old, big, Some("0123456789abcdef"));
    assert!(matches!(other, Err(CoreError::Changed { .. })), "{other:?}");
    let events = b
        .store
        .join_labels(&owner_ctx(), old, big, Some(&seen.mark))
        .unwrap();
    assert_eq!(all(), [set_of(&[big]), set_of(&[big]), set_of(&[big])]);
    // The one in the trash comes out with one label of the group, as the group allows.
    put_back(&b, TrashKind::Issue, &ids[2]);
    assert_eq!(row(&b, &ids[2]).labels, [big]);
    trash(&b, TrashKind::Issue, &ids[2]);
    // And the way back gives each of them the label that it lost.
    undo(&b, events[0]).unwrap();
    assert_eq!(all(), before);
}

/// The yes is to the list that was shown: which things lose which labels. If it is as long
/// by the time of the join and has something else in it, nobody has said yes to that.
#[test]
fn a_yes_counts_for_what_was_shown_and_for_nothing_else() {
    let b = Bench::quick();
    let old = label(&b, "Old");
    let big = label_of(&b, Some("TST"), Some("Size"), "Big");
    let small = label_of(&b, Some("TST"), Some("Size"), "Small");
    let tiny = label_of(&b, Some("TST"), Some("Size"), "Tiny");
    let (one, two) = (
        issue(&b, "Loses Small", &[old, small]),
        issue(&b, "Loses nothing", &[old]),
    );
    let with = |name: &str, labels: &[i64]| {
        let project = b.store.add_project(&owner_ctx(), new_project(name));
        let project = project.unwrap();
        let add = json!({ "add": labels, "remove": [] });
        let on = common::edits::edit(What::Project(project), Field::Labels, json!(null), add);
        b.store.edit(&owner_ctx(), &[on]).unwrap();
        project
    };
    let (first, second) = (with("First", &[old, small]), with("Second", &[old]));
    let shown = b.store.before_join(old, big).unwrap();
    assert_eq!((shown.lose_issues, shown.lose_projects), (1, 1));
    assert_eq!(shown.mark.len(), 16);
    // Asked again, it is the same mark as long as nothing changed.
    assert_eq!(b.store.before_join(old, big).unwrap(), shown);
    let swap = |from: i64, to: i64| json!({ "add": [to], "remove": [from] });
    let on_project = |project: i64, labels: serde_json::Value| {
        let what = What::Project(project);
        let labels = common::edits::edit(what, Field::Labels, json!(null), labels);
        b.store.edit(&owner_ctx(), &[labels]).unwrap();
    };
    type Change<'a> = &'a dyn Fn();
    let changes: [(&str, Change); 4] = [
        // As many as before, and another one of them.
        ("another issue", &|| {
            let off = json!({ "add": [], "remove": [small] });
            set(&b, &one, Field::Labels, json!(null), off).unwrap();
            put(&b, &two, &[small]);
        }),
        // The same issue, and another label.
        ("another label", &|| {
            set(&b, &two, Field::Labels, json!(null), swap(small, tiny)).unwrap();
        }),
        ("another project", &|| {
            on_project(first, json!({ "add": [], "remove": [small] }));
            on_project(second, json!({ "add": [small], "remove": [] }));
        }),
        ("another label of a project", &|| {
            on_project(second, swap(small, tiny));
        }),
    ];
    let mut shown = shown;
    for (what, change) in changes {
        change();
        let (before, at) = (worn(&b, &one), newest_event(&b));
        let refused = b
            .store
            .join_labels(&owner_ctx(), old, big, Some(&shown.mark));
        let (_, _, now) = changed(refused);
        let again = b.store.before_join(old, big).unwrap();
        assert_ne!(again.mark, shown.mark, "{what}");
        assert_eq!(
            now,
            json!({ "issues": 1, "projects": 1, "mark": again.mark }),
            "{what}"
        );
        assert_eq!((worn(&b, &one), newest_event(&b)), (before, at), "{what}");
        shown = again;
    }
    b.store
        .join_labels(&owner_ctx(), old, big, Some(&shown.mark))
        .unwrap();
    assert_eq!(worn(&b, &two), set_of(&[big]));
    assert_eq!(worn_by_project(&b, second), set_of(&[big]));
}

/// Two labels of one group that allows one: nothing can have both, so one takes the place
/// of the other and nothing is lost.
#[test]
fn two_labels_of_one_group_change_places() {
    let b = Bench::quick();
    let big = label_of(&b, Some("TST"), Some("Size"), "Big");
    let huge = label_of(&b, Some("TST"), Some("Size"), "Huge");
    let id = issue(&b, "Huge", &[huge]);
    assert_eq!(b.store.before_join(huge, big).unwrap().lose_issues, 0);
    let events = join(&b, huge, big).unwrap();
    assert_eq!(worn(&b, &id), set_of(&[big]));
    undo(&b, events[0]).unwrap();
    assert_eq!(worn(&b, &id), set_of(&[huge]));
}

/// Where the group allows several, nothing loses anything and nobody is asked.
#[test]
fn a_group_that_allows_several_keeps_them_all() {
    let b = Bench::quick();
    let old = label(&b, "Old");
    let red = label_of(&b, Some("TST"), Some("Color"), "Red");
    let blue = label_of(&b, Some("TST"), Some("Color"), "Blue");
    let group = common::edits::edit(What::Label(red), Field::PickOne, json!(true), json!(false));
    b.store.edit(&owner_ctx(), &[group]).unwrap();
    let id = issue(&b, "Old and blue", &[old, blue]);
    join(&b, old, red).unwrap();
    assert_eq!(worn(&b, &id), set_of(&[red, blue]));
}

#[test]
fn joining_and_parting_other_labels_leave_a_waiting_check_alone() {
    let b = Bench::quick();
    let (old, new) = (label(&b, "Old"), label(&b, "New"));
    let id = issue(&b, "To look at", &[old]);
    let a = b.agent("agent-a", "one");
    let z = b.agent("agent-b", "two");
    common::seed(&b, "seed", "UPDATE sessions SET external_id = 'shared'");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.done(&a.ctx(), &id, "Built.").unwrap();
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.store.check(&z.ctx(), &id, true, "Seen.").unwrap();
    let joined = join(&b, old, new).unwrap();
    let waiting = || {
        let issue = b.store.view_issue(&id).unwrap();
        assert_eq!(issue.own_proof_level, None);
        assert_eq!(issue.waiting_check_by.as_deref(), Some("agent-b"));
        assert!(issue.owner_accepts);
    };
    waiting();
    undo(&b, joined[0]).unwrap();
    waiting();
    b.store.check(&owner_ctx(), &id, true, "Accepted.").unwrap();
    let issue = b.store.view_issue(&id).unwrap();
    assert_eq!(issue.own_proof_level, None);
    assert_eq!(issue.waiting_check_by, None);
}

#[test]
fn what_cant_be_joined_is_refused_and_says_why() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let (old, new) = (label(&b, "Old"), label(&b, "New"));
    let theirs = label_of(&b, Some("OTH"), None, "Theirs");
    let everywhere = label_of(&b, None, None, "Everywhere");
    let gone = label(&b, "Gone");
    trash(&b, TrashKind::Label, gone);
    // The label that says that the owner checks the work in person.
    let id = issue(&b, "To look at", &[old]);
    let look = json!({ "add": ["I want to see it"], "remove": [] });
    set(&b, &id, Field::Labels, json!(null), look).unwrap();
    let own_look = *row(&b, &id).labels.iter().max().unwrap();
    let at = newest_event(&b);
    let own = "The label \"I want to see it\" means that you check the work in person, so it \
               can't be joined with another one.";
    for (from, into, why) in [
        (
            old,
            old,
            "A label can't be joined with itself. Name two labels.",
        ),
        (old, 999, "There is no label number 999."),
        (999, new, "There is no label number 999."),
        (gone, new, "The label \"Gone\" is in the trash."),
        (old, gone, "The label \"Gone\" is in the trash."),
        (own_look, new, own),
        (old, own_look, own),
        (
            old,
            theirs,
            "\"Old\" and \"Theirs\" are labels of two teams, so no issue can have both. Nothing \
             was joined.",
        ),
        (
            everywhere,
            new,
            "\"Everywhere\" is a label for every team, and \"New\" is one team's own, so not \
             every issue with the first can have the second. Join \"New\" into \"Everywhere\" \
             instead.",
        ),
    ] {
        let refused = join(&b, from, into).unwrap_err();
        assert!(
            matches!(refused, CoreError::Invalid(_) | CoreError::NotFound(_)),
            "{refused:?}"
        );
        assert_eq!(refused.to_string(), why);
        assert!(b.store.before_join(from, into).is_err());
    }
    assert_eq!(newest_event(&b), at);
    // One team's own goes into one for every team.
    join(&b, old, everywhere).unwrap();
    assert_eq!(worn(&b, &id), set_of(&[own_look, everywhere]));
}

#[test]
fn only_the_owner_joins_labels() {
    let w = World::new();
    let b = &w.b;
    let a = b.agent("agent-a", "one");
    let (before, at) = (w.all(), newest_event(b));
    let others = [Actor::ReadOnly, Actor::System].map(|actor| Ctx {
        actor,
        session: None,
        request_id: None,
    });
    for ctx in [a.ctx()].iter().chain(&others) {
        let refused = b.store.join_labels(ctx, w.old, w.new, None);
        let Err(CoreError::Forbidden(why)) = refused else {
            panic!("{refused:?}")
        };
        assert_eq!(
            why,
            "Only the owner joins labels. Leave a comment on an issue if two of them mean the \
             same."
        );
    }
    assert_eq!((w.all(), newest_event(b)), (before, at));
}

#[test]
fn everything_that_looks_different_is_told() {
    let w = World::new();
    let b = &w.b;
    let (at, before) = (newest_event(b), parts(b));
    let events = join(b, w.old, w.new).unwrap();
    for (at, before) in [(at, before), (newest_event(b), parts(b))] {
        if at == newest_event(b) {
            undo(b, events[0]).unwrap();
        }
        let changes = b.store.changes_since(at).unwrap();
        // Each issue whose labels changed, the one in the trash too.
        assert_eq!(changes.issues, ["TST-1", "TST-3", "TST-5"]);
        let now = parts(b);
        let differ = Part::ALL
            .into_iter()
            .filter(|part| before[part] != now[part]);
        let differ: Vec<Part> = differ.collect();
        assert_eq!(differ, [Part::Projects, Part::Labels, Part::Trash]);
        for part in differ {
            assert!(
                changes.parts.contains(&part),
                "{part:?}: {:?}",
                changes.parts
            );
        }
    }
}

#[test]
fn the_same_request_once_more_joins_nothing_again() {
    let w = World::new();
    let b = &w.b;
    let ctx = owner_ctx();
    let first = b.store.join_labels(&ctx, w.old, w.new, None).unwrap();
    let at = newest_event(b);
    assert_eq!(
        b.store.join_labels(&ctx, w.old, w.new, None).unwrap(),
        first
    );
    assert_eq!(newest_event(b), at);
    // Another request finds the label in the trash.
    assert_eq!(
        join(b, w.old, w.new).unwrap_err().to_string(),
        "The label \"Old\" is in the trash."
    );
}

/// What the way back can't do without losing something, it asks about.
#[test]
fn a_way_back_that_would_take_another_label_off_asks_first() {
    let b = Bench::quick();
    let old = label_of(&b, Some("TST"), Some("Size"), "Old");
    let new = label(&b, "New");
    let id = issue(&b, "Old", &[old]);
    let events = join(&b, old, new).unwrap();
    // Since then the issue got another label of the group that the old one is in.
    let small = label_of(&b, Some("TST"), Some("Size"), "Small");
    put(&b, &id, &[small]);
    let refused = undo(&b, events[0]).unwrap_err();
    assert!(
        matches!(refused, CoreError::ChangedSince { .. }),
        "{refused:?}"
    );
    assert_eq!(worn(&b, &id), set_of(&[new, small]));
    assert_eq!(names(&b), ["New", "Small"]);
    undo_anyway(&b, events[0]).unwrap();
    assert_eq!(worn(&b, &id), set_of(&[old]));
}

/// The same for an issue that lies in the trash by then. No edit reaches it there, and still
/// the way back goes by the rules of an edit: it comes out with what its groups allow.
#[test]
fn the_way_back_for_something_in_the_trash_goes_by_the_groups_rules_too() {
    let b = Bench::quick();
    let old = label_of(&b, Some("TST"), Some("Size"), "Old");
    let new = label(&b, "New");
    let id = issue(&b, "Old", &[old]);
    let events = join(&b, old, new).unwrap();
    // Since then the issue got another label of the group that the old one is in, and went
    // into the trash after that.
    let small = label_of(&b, Some("TST"), Some("Size"), "Small");
    put(&b, &id, &[small]);
    trash(&b, TrashKind::Issue, &id);
    let at = newest_event(&b);
    let refused = undo(&b, events[0]).unwrap_err();
    let CoreError::ChangedSince { changed, .. } = &refused else {
        panic!("{refused:?}")
    };
    let [asked] = &changed[..] else {
        panic!("{changed:?}")
    };
    assert_eq!(
        (asked.what.as_str(), asked.field),
        ("TST-1", Some(Field::Labels))
    );
    assert_eq!(
        (asked.now.as_deref(), asked.back.as_deref()),
        (Some("New, Size › Small"), Some("Size › Old"))
    );
    assert_eq!(
        asked.also.as_deref(),
        Some(
            "TST-1 is in the trash. It would lose another label, because a group allows only one."
        )
    );
    assert_eq!(worn(&b, &id), set_of(&[new, small]));
    assert_eq!(newest_event(&b), at);
    undo_anyway(&b, events[0]).unwrap();
    assert_eq!(worn(&b, &id), set_of(&[old]));
    // So it can come out again.
    put_back(&b, TrashKind::Issue, &id);
    assert_eq!(row(&b, &id).labels, [old]);
}

/// And by the rule that an issue has only labels that its team knows.
#[test]
fn something_in_the_trash_gets_no_label_of_another_team_on_the_way_back() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let (old, new) = (label(&b, "Old"), label(&b, "New"));
    let id = issue(&b, "Old", &[old]);
    let events = join(&b, old, new).unwrap();
    let moved = b
        .store
        .move_to_team(&owner_ctx(), &[id], "OTH", &Default::default())
        .unwrap();
    let there = moved.issues[0].to.clone();
    let outside = invalid(undo(&b, events[0]));
    trash(&b, TrashKind::Issue, &there);
    let before = (worn(&b, &there), newest_event(&b));
    // In the trash it is refused as it is outside.
    let inside = invalid(undo(&b, events[0]));
    assert_eq!(inside, outside);
    assert!(inside.contains("can't have the label \"Old\""), "{inside}");
    assert_eq!((worn(&b, &there), newest_event(&b)), before);
}

/// Two joins in a row go back the last one first. The other way round, an issue that only had
/// the first label would end up with two of them, and nobody would have been asked.
#[test]
fn a_join_isnt_taken_back_while_its_second_label_is_joined_on() {
    let b = Bench::quick();
    let (first, second, third) = (label(&b, "A"), label(&b, "B"), label(&b, "C"));
    let ids = [
        issue(&b, "Has A", &[first]),
        issue(&b, "Has B", &[second]),
        issue(&b, "Has A and B", &[first, second]),
    ];
    let all = || ids.clone().map(|id| worn(&b, &id));
    let before = all();
    let one = join(&b, first, second).unwrap();
    let two = join(&b, second, third).unwrap();
    let joined = (all(), newest_event(&b));
    assert_eq!(
        invalid(undo(&b, one[0])),
        "The label \"B\" was joined into \"C\" since then. Take that back first, then this."
    );
    assert_eq!((all(), newest_event(&b)), joined);
    // In the right order all is as it was.
    undo(&b, two[0]).unwrap();
    undo(&b, one[0]).unwrap();
    assert_eq!(all(), before);
}

/// The same while the second label is in the trash for another reason.
#[test]
fn a_join_isnt_taken_back_while_its_second_label_is_in_the_trash() {
    let b = Bench::quick();
    let (old, new) = (label(&b, "Old"), label(&b, "New"));
    let id = issue(&b, "Old", &[old]);
    let events = join(&b, old, new).unwrap();
    trash(&b, TrashKind::Label, new);
    let there = (worn(&b, &id), newest_event(&b));
    assert_eq!(
        invalid(undo(&b, events[0])),
        "The label \"New\" is in the trash. Put it back first, then take this back."
    );
    assert_eq!((worn(&b, &id), newest_event(&b)), there);
    put_back(&b, TrashKind::Label, new);
    let apart = undo(&b, events[0]).unwrap();
    assert_eq!(worn(&b, &id), set_of(&[old]));
    // And they aren't joined again while one of them is in the trash.
    trash(&b, TrashKind::Label, new);
    let there = (worn(&b, &id), newest_event(&b));
    let again = undo(&b, apart.events[0]).unwrap_err();
    assert!(matches!(again, CoreError::NotFound(_)), "{again:?}");
    assert_eq!(again.to_string(), "The label \"New\" is in the trash.");
    assert_eq!((worn(&b, &id), newest_event(&b)), there);
}

/// One issue can hold up the way back of a whole join. Then the refusal says which one.
#[test]
fn a_way_back_that_one_issue_holds_up_names_it() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let (old, new) = (
        label_of(&b, Some("TST"), Some("Size"), "Big"),
        label_of(&b, None, None, "New"),
    );
    let ids = ["One", "Two", "Three"].map(|title| issue(&b, title, &[old]));
    let events = join(&b, old, new).unwrap();
    let away = [ids[1].clone()];
    b.store
        .move_to_team(&owner_ctx(), &away, "OTH", &b.shown_all(&away))
        .unwrap();
    // Another label with the same name won't do.
    label_of(&b, Some("OTH"), Some("Size"), "Big");
    let names_it = "OTH-1 can't have the label \"Size › Big\". Move the issue back to TST first.";
    assert_eq!(invalid(undo(&b, events[0])), names_it);
    // In the trash as well.
    trash(&b, TrashKind::Issue, "OTH-1");
    assert_eq!(invalid(undo(&b, events[0])), names_it);
    assert_eq!(worn(&b, &ids[0]), set_of(&[new]));
}

/// A project that lies in the trash when a join is taken back gets its label back all the
/// same, whether it went there by itself or with its team. No edit reaches it there.
#[test]
fn a_project_in_the_trash_has_its_label_again_after_the_way_back() {
    for with_its_team in [false, true] {
        let b = Bench::quick();
        // For every team, so that the join can be taken back while a team is in the trash.
        let (old, new) = (
            label_of(&b, None, None, "Old"),
            label_of(&b, None, None, "New"),
        );
        let project = b.store.add_project(&owner_ctx(), new_project("A project"));
        let project = project.unwrap();
        let add = json!({ "add": [old], "remove": [] });
        let labels = common::edits::edit(What::Project(project), Field::Labels, json!(null), add);
        b.store.edit(&owner_ctx(), &[labels]).unwrap();
        let events = join(&b, old, new).unwrap();
        assert_eq!(worn_by_project(&b, project), set_of(&[new]));
        if with_its_team {
            trash(&b, TrashKind::Team, "TST");
        } else {
            trash(&b, TrashKind::Project, project);
        }
        undo(&b, events[0]).unwrap();
        assert_eq!(
            worn_by_project(&b, project),
            set_of(&[old]),
            "{with_its_team}"
        );
    }
}

/// An issue that a join gave another label counts as changed then, and so does one that
/// gets its label back, in the trash or not. Lists that show what changed last go by that.
#[test]
fn what_a_join_changes_counts_as_changed_then() {
    let b = Bench::quick();
    let (old, new) = (label(&b, "Old"), label(&b, "New"));
    let (shows, gone, other) = (
        issue(&b, "Shows", &[old]),
        issue(&b, "In the trash", &[old]),
        issue(&b, "Another one", &[new]),
    );
    let changed_at = |id: &str| -> i64 {
        let sql = "SELECT updated_at FROM issues JOIN teams ON teams.id = team_id
                   WHERE prefix || '-' || number = ?1";
        let read = b.store.read(|c| Ok(c.query_row(sql, [id], |r| r.get(0))?));
        read.unwrap()
    };
    let before = changed_at(&other);
    b.clock.advance(60_000);
    let events = join(&b, old, new).unwrap();
    let joined = b.clock.now();
    assert_eq!(changed_at(&shows), joined);
    assert_eq!(changed_at(&gone), joined);
    // What had the second label already wasn't changed.
    assert_eq!(changed_at(&other), before);
    trash(&b, TrashKind::Issue, &gone);
    b.clock.advance(60_000);
    undo(&b, events[0]).unwrap();
    let parted = b.clock.now();
    assert_eq!(changed_at(&shows), parted);
    assert_eq!(changed_at(&gone), parted);
    assert_eq!(changed_at(&other), before);
}

/// A label on a thousand issues is joined in one step, and that step is short.
#[test]
fn a_label_on_a_thousand_issues_is_joined_in_one_step() {
    let b = Bench::quick();
    let agents = b.fill(1000);
    drop(agents);
    let (old, new) = (label(&b, "Old"), label(&b, "New"));
    let sql = format!(
        "INSERT INTO issue_labels(issue_id, label_id) SELECT id, {old} FROM issues;
         INSERT INTO issue_labels(issue_id, label_id) SELECT id, {new} FROM issues WHERE id % 3 = 0"
    );
    common::seed(&b, "seed", &sql);
    let wearers = rows_with(&b, old);
    assert!(wearers >= 1000, "{wearers}");
    let seen = b.store.before_join(old, new).unwrap();
    assert_eq!(seen.issues, (wearers - rows_with(&b, new)) as u64);
    let events = b
        .store
        .join_labels(&owner_ctx(), old, new, Some(&seen.mark))
        .unwrap();
    assert_eq!(events.len() as i64, wearers + 2);
    assert_eq!((rows_with(&b, old), rows_with(&b, new)), (0, wearers));
    undo(&b, events[0]).unwrap();
    assert_eq!(rows_with(&b, old), wearers);
}

#[test]
fn only_the_latest_join_offers_to_take_back_the_issues_it_changed() {
    let b = Bench::quick();
    let (old, new) = (label(&b, "Old"), label(&b, "New"));
    let id = issue(&b, "First", &[old]);
    let first = join(&b, old, new).unwrap()[0];
    let back = undo(&b, first).unwrap().events[0];
    let other = issue(&b, "Second", &[old]);
    let latest = undo_anyway(&b, back).unwrap().events[0];
    let lines = b.store.history(Some(&id), None, 50).unwrap();
    let line = |step| lines.iter().find(|line| line.step == Some(step)).unwrap();
    assert!(line(latest).can_undo);
    assert_eq!(line(latest).together, 1);
    assert!(!line(first).can_undo, "{:?}", line(first));
    // Every line of the older one leads to the newest.
    let all = lines_after(&b, 0);
    for line in all.iter().filter(|line| line.step == Some(first)) {
        assert_eq!(
            line.why_not.as_deref(),
            Some("Use the newest entry for this join."),
            "{line:?}"
        );
    }
    undo(&b, line(latest).event).unwrap();
    assert_eq!(worn(&b, &other), set_of(&[old]));
}

#[test]
fn joining_again_finds_out_who_still_has_both_labels() {
    let w = World::new();
    let (b, old, new) = (&w.b, w.old, w.new);
    let project = What::Project(w.project);
    let change = |what, add: &[i64], remove: &[i64]| {
        let to = json!({"add":add,"remove":remove});
        common::edits::change_it(b, what, Field::Labels, json!(null), to).unwrap();
    };
    change(project.clone(), &[new], &[]);
    let first = join(b, old, new).unwrap()[0];
    let back = undo(b, first).unwrap().events[0];
    change(What::Issue(w.ids[2].clone()), &[], &[new]);
    change(project, &[], &[new]);
    // Somebody else took the first label off altogether. Leave that issue alone.
    change(What::Issue(w.ids[0].clone()), &[], &[old]);
    let before = w.all();
    undo(b, back).unwrap();
    assert_eq!(worn(b, &w.ids[2]), set_of(&[new]));
    assert_eq!(worn_by_project(b, w.project), set_of(&[new]));
    assert_eq!(worn(b, &w.ids[0]), set_of(&[w.other]));
    // Even by the original line, take back what was actually done this time.
    undo(b, first).unwrap();
    assert_eq!(w.all(), before);
}

#[test]
fn joining_again_asks_about_every_label_that_would_go() {
    let b = Bench::quick();
    let a = label(&b, "A");
    let big = label_of(&b, Some("TST"), Some("Size"), "Big");
    let small = label_of(&b, Some("TST"), Some("Size"), "Small");
    let first = join(&b, a, big).unwrap()[0];
    let back = undo(&b, first).unwrap().events[0];
    let id = issue(&b, "Later", &[a]);
    let CoreError::ChangedSince { shown, .. } = undo(&b, back).unwrap_err() else {
        panic!()
    };
    put(&b, &id, &[small]);
    let answer = b.store.undo(&owner_ctx(), back, Some(&shown));
    let CoreError::ChangedSince {
        changed,
        shown: again,
    } = answer.unwrap_err()
    else {
        panic!()
    };
    assert_ne!(again, shown);
    assert!(
        changed.iter().any(|one| one
            .also
            .as_deref()
            .is_some_and(|s| s.contains("Small") && s.contains(&id))),
        "{changed:?}"
    );
    assert_eq!(worn(&b, &id), set_of(&[a, small]));
    let done = b.store.undo(&owner_ctx(), back, Some(&again)).unwrap();
    assert_eq!(worn(&b, &id), set_of(&[big]));
    undo(&b, done.events[0]).unwrap();
    assert_eq!(worn(&b, &id), set_of(&[a, small]));
}

#[test]
fn joining_again_checks_the_names_beyond_the_first_ten() {
    let b = Bench::quick();
    let (a, into) = (label(&b, "A"), label(&b, "B"));
    let first = join(&b, a, into).unwrap()[0];
    let back = undo(&b, first).unwrap().events[0];
    let later: Vec<_> = (0..11)
        .map(|n| issue(&b, &format!("Later {n}"), &[a]))
        .collect();
    let CoreError::ChangedSince { shown, .. } = undo(&b, back).unwrap_err() else {
        panic!()
    };
    set(
        &b,
        &later[10],
        Field::Labels,
        json!(null),
        json!({"remove":[a]}),
    )
    .unwrap();
    let other = issue(&b, "Another", &[a]);
    let answer = b.store.undo(&owner_ctx(), back, Some(&shown));
    assert!(
        matches!(answer, Err(CoreError::ChangedSince { .. })),
        "{answer:?}"
    );
    assert_eq!(worn(&b, &other), set_of(&[a]));
}

#[test]
fn parting_in_the_trash_asks_when_two_labels_no_longer_fit() {
    let b = Bench::quick();
    let a = label_of(&b, Some("TST"), Some("Kind"), "A");
    let big = label_of(&b, Some("TST"), Some("Size"), "Big");
    let small = label_of(&b, Some("TST"), Some("Size"), "Small");
    let id = issue(&b, "Both", &[a, small]);
    let yes = b.store.before_join(a, big).unwrap().mark;
    let event = b
        .store
        .join_labels(&owner_ctx(), a, big, Some(&yes))
        .unwrap()[0];
    trash(&b, TrashKind::Issue, &id);
    common::edits::change_it(
        &b,
        What::Label(small),
        Field::Group,
        json!("Size"),
        json!("Kind"),
    )
    .unwrap();
    let CoreError::ChangedSince { changed, .. } = undo(&b, event).unwrap_err() else {
        panic!()
    };
    assert_eq!(changed[0].what, id);
    assert!(changed[0].also.as_deref().unwrap().contains("only one"));
    assert_eq!(worn(&b, &id), set_of(&[big]));
    undo_anyway(&b, event).unwrap();
    assert_eq!(worn(&b, &id), set_of(&[small]));
}

#[test]
fn putting_a_label_back_by_hand_doesnt_take_back_its_join() {
    let b = Bench::quick();
    let (a, middle, c) = (label(&b, "A"), label(&b, "B"), label(&b, "C"));
    let id = issue(&b, "One", &[a]);
    let first = join(&b, a, middle).unwrap()[0];
    let second = join(&b, middle, c).unwrap()[0];
    put_back(&b, TrashKind::Label, middle);
    assert_eq!(
        invalid(undo(&b, first)),
        "The label \"B\" was joined into \"C\" since then. Put \"B\" in the trash again, then take that join back first."
    );
    assert_eq!(
        invalid(undo(&b, second)),
        "Put the label \"B\" in the trash again, then take this join back."
    );
    assert_eq!(worn(&b, &id), set_of(&[c]));
    trash(&b, TrashKind::Label, middle);
    undo(&b, second).unwrap();
    undo(&b, first).unwrap();
    assert_eq!(worn(&b, &id), set_of(&[a]));
}

#[test]
fn joins_replayed_in_order_still_go_back_in_reverse_order() {
    let b = Bench::quick();
    let blue = label(&b, "blue");
    let small = label_of(&b, Some("TST"), Some("Size"), "small");
    let everywhere = label_of(&b, None, None, "Everywhere");
    let id = issue(&b, "One", &[blue]);
    let first = join(&b, blue, small).unwrap()[0];
    let second = join(&b, small, everywhere).unwrap()[0];
    let back = undo(&b, second).unwrap().events[0];
    let earlier = undo(&b, first).unwrap().events[0];
    let first_again = undo(&b, earlier).unwrap().events[0];
    assert_eq!(worn(&b, &id), set_of(&[small]));
    let second_again = undo(&b, back).unwrap().events[0];
    let at = newest_event(&b);
    assert_eq!(
        invalid(undo(&b, first_again)),
        "The label \"Size › small\" was joined into \"Everywhere\" since then. Take that back first, then this."
    );
    assert_eq!(
        (worn(&b, &id), newest_event(&b)),
        (set_of(&[everywhere]), at)
    );
    undo(&b, second_again).unwrap();
    undo(&b, first_again).unwrap();
    assert_eq!(worn(&b, &id), set_of(&[blue]));
}

#[test]
fn rejoining_a_label_keeps_the_new_group_rule_even_when_it_comes_back_again() {
    let b = Bench::quick();
    let everywhere = label_of(&b, None, None, "Everywhere");
    let good = label_of(&b, None, Some("Mood"), "Good");
    let bad = label_of(&b, Some("TST"), Some("Mood"), "Bad");
    let joined = join(&b, bad, everywhere).unwrap()[0];
    common::edits::change_it(
        &b,
        What::Label(good),
        Field::PickOne,
        json!(true),
        json!(false),
    )
    .unwrap();
    let together = common::asked::all(&b);
    let apart = undo(&b, joined).unwrap().events[0];
    let both = basics(&b).labels;
    for id in [good, bad] {
        assert!(both.iter().any(|label| label.id == id && !label.pick_one));
    }
    let again = undo(&b, apart).unwrap().events[0];
    assert_eq!(common::asked::all(&b), together);
    undo(&b, again).unwrap();
    assert_eq!(basics(&b).labels, both);
}

#[test]
fn the_last_join_into_the_same_label_goes_back_first() {
    let b = Bench::quick();
    let (a, into, c) = (label(&b, "A"), label(&b, "B"), label(&b, "C"));
    let id = issue(&b, "One", &[a, c]);
    let first = join(&b, a, into).unwrap()[0];
    let second = join(&b, c, into).unwrap()[0];
    let why = "The label \"C\" was joined into \"B\" since then. Take that back first, then this.";
    assert_eq!(invalid(undo(&b, first)), why);
    assert_eq!(worn(&b, &id), set_of(&[into]));
    let back = undo(&b, second).unwrap().events[0];
    let earlier = undo(&b, first).unwrap().events[0];
    undo(&b, back).unwrap();
    assert_eq!(invalid(undo(&b, earlier)), why);
    assert_eq!(worn(&b, &id), set_of(&[a, into]));
    // What it says works, and then the other one follows.
    let back = undo(&b, second).unwrap().events[0];
    undo(&b, earlier).unwrap();
    undo(&b, back).unwrap();
    assert_eq!(worn(&b, &id), set_of(&[into]));
}

#[test]
fn the_first_line_takes_back_the_latest_join_including_a_project_in_the_trash() {
    let b = Bench::quick();
    let (old, new) = (label(&b, "Old"), label(&b, "New"));
    let first = join(&b, old, new).unwrap()[0];
    let back = undo(&b, first).unwrap().events[0];
    let project = b
        .store
        .add_project(&owner_ctx(), new_project("Later"))
        .unwrap();
    common::edits::change_it(
        &b,
        What::Project(project),
        Field::Labels,
        json!(null),
        json!({"add":[old]}),
    )
    .unwrap();
    trash(&b, TrashKind::Project, project);
    undo_anyway(&b, back).unwrap();
    assert_eq!(worn_by_project(&b, project), set_of(&[new]));
    undo(&b, first).unwrap();
    assert_eq!(worn_by_project(&b, project), set_of(&[old]));
}

#[test]
fn emptying_the_trash_doesnt_undo_a_later_join() {
    let b = Bench::quick();
    let (a, into, c) = (label(&b, "A"), label(&b, "B"), label(&b, "C"));
    let id = issue(&b, "Both", &[a, c]);
    let first = join(&b, a, into).unwrap()[0];
    let second = join(&b, c, into).unwrap()[0];
    empty(&b, &[(TrashKind::Label, &c)]);
    let at = newest_event(&b);
    assert!(invalid(undo(&b, second)).contains("removed for good"));
    assert_eq!(
        invalid(undo(&b, first)),
        "A later join used a label that was removed for good. Neither join can be taken back."
    );
    assert_eq!((worn(&b, &id), newest_event(&b)), (set_of(&[into]), at));
}

#[test]
fn the_history_keeps_both_sides_of_a_join_and_its_undo_after_emptying() {
    let b = Bench::quick();
    let (a, into) = (label(&b, "A"), label(&b, "B"));
    let at = newest_event(&b);
    let first = join(&b, a, into).unwrap()[0];
    undo(&b, first).unwrap();
    trash(&b, TrashKind::Label, a);
    empty(&b, &[(TrashKind::Label, &a)]);
    let lines = lines_after(&b, at);
    for kind in ["label.join", "label.unjoin"] {
        let line = lines.iter().find(|line| line.what == kind).unwrap();
        assert_eq!(
            line.before.as_deref(),
            Some("a label that was removed for good")
        );
        assert_eq!(line.after.as_deref(), Some("B"));
        assert!(!line.can_undo);
    }
}

#[test]
fn a_join_into_a_label_removed_for_good_cant_go_back() {
    let b = Bench::quick();
    let (a, middle, c) = (label(&b, "A"), label(&b, "B"), label(&b, "C"));
    let first = join(&b, a, middle).unwrap()[0];
    let second = join(&b, middle, c).unwrap()[0];
    trash(&b, TrashKind::Label, c);
    empty(&b, &[(TrashKind::Label, &c)]);
    assert_eq!(
        invalid(undo(&b, second)),
        "The second label was removed for good. This join can't be taken back."
    );
    assert!(invalid(undo(&b, first)).contains("removed for good"));
    let lines = lines_after(&b, second - 1);
    assert_eq!(
        lines[0].after.as_deref(),
        Some("a label that was removed for good")
    );
}

#[test]
fn a_later_join_that_took_off_the_second_label_goes_back_first() {
    let b = Bench::quick();
    let (a, x) = (label(&b, "A"), label(&b, "X"));
    let big = label_of(&b, Some("TST"), Some("Size"), "Big");
    let small = label_of(&b, Some("TST"), Some("Size"), "Small");
    let id = issue(&b, "Both", &[a, x]);
    let first = join(&b, a, big).unwrap()[0];
    let seen = b.store.before_join(x, small).unwrap();
    let second = b
        .store
        .join_labels(&owner_ctx(), x, small, Some(&seen.mark))
        .unwrap()[0];
    let at = newest_event(&b);
    assert_eq!(
        invalid(undo(&b, first)),
        "The label \"X\" was joined into \"Size › Small\" since then. Take that back first, then this."
    );
    assert_eq!((worn(&b, &id), newest_event(&b)), (set_of(&[small]), at));
    undo(&b, second).unwrap();
    undo(&b, first).unwrap();
    assert_eq!(worn(&b, &id), set_of(&[a, x]));
}

#[test]
fn a_repeated_join_that_took_off_a_newer_joins_label_goes_back_first() {
    let b = Bench::quick();
    let (a, x) = (label(&b, "A"), label(&b, "X"));
    let big = label_of(&b, Some("TST"), Some("Size"), "Big");
    let small = label_of(&b, Some("TST"), Some("Size"), "Small");
    let id = issue(&b, "Both", &[a, x]);
    let first = join(&b, a, big).unwrap()[0];
    let back = undo(&b, first).unwrap().events[0];
    let second = join(&b, x, small).unwrap()[0];
    undo_anyway(&b, back).unwrap();
    let at = newest_event(&b);
    assert_eq!(
        invalid(undo(&b, second)),
        "The label \"A\" was joined into \"Size › Big\" since then. Take that back first, then this."
    );
    assert_eq!((worn(&b, &id), newest_event(&b)), (set_of(&[big]), at));
    undo(&b, first).unwrap();
    assert_eq!(worn(&b, &id), set_of(&[a, small]));
    undo(&b, second).unwrap();
    assert_eq!(worn(&b, &id), set_of(&[a, x]));
}

#[test]
fn only_the_latest_step_of_a_repeated_join_says_what_it_took_off() {
    let b = Bench::quick();
    let (a, x) = (label(&b, "A"), label(&b, "X"));
    let big = label_of(&b, Some("TST"), Some("Size"), "Big");
    let small = label_of(&b, Some("TST"), Some("Size"), "Small");
    let project = b
        .store
        .add_project(&owner_ctx(), new_project("One"))
        .unwrap();
    let add = |label| {
        common::edits::change_it(
            &b,
            What::Project(project),
            Field::Labels,
            json!(null),
            json!({"add": [label]}),
        )
        .unwrap()
    };
    add(a);
    let first = join(&b, a, big).unwrap()[0];
    let second = join(&b, x, small).unwrap()[0];
    let apart = undo(&b, second).unwrap().events[0];
    add(x);
    undo_anyway(&b, apart).unwrap();
    assert!(invalid(undo(&b, first)).contains("Size › Small"));
    assert_eq!(worn_by_project(&b, project), set_of(&[small]));
    undo(&b, second).unwrap();
    undo(&b, first).unwrap();
    assert_eq!(worn_by_project(&b, project), set_of(&[a, x]));
}

// ---- Several joins, taken back and done again ----

/// The walk came upon this one. Two labels were joined into the same third one, first "Red" and
/// then "Huge". Both joins are taken back, the last one first, and done again in the order in
/// which they were made. That the first is done again by then is no reason to refuse the second.
#[test]
fn two_joins_into_one_label_are_done_again_one_after_the_other() {
    let b = Bench::quick();
    let red = label(&b, "Red");
    let huge = label_of(&b, Some("TST"), Some("Size"), "Huge");
    let good = label_of(&b, None, Some("Mood"), "Good");
    let id = issue(&b, "Has Red", &[red]);
    let first = join(&b, red, good).unwrap()[0];
    let second = join(&b, huge, good).unwrap()[0];
    let second_back = undo(&b, second).unwrap().events[0];
    let first_back = undo(&b, first).unwrap().events[0];
    assert_eq!(worn(&b, &id), set_of(&[red]));
    undo(&b, first_back).unwrap();
    assert_eq!(worn(&b, &id), set_of(&[good]));
    undo(&b, second_back).unwrap();
    assert_eq!(names(&b), ["Good"]);
    // And back once more, by the lines of the first time.
    undo(&b, second).unwrap();
    undo(&b, first).unwrap();
    assert_eq!(worn(&b, &id), set_of(&[red]));
    assert_eq!(names(&b).len(), 3);
}

/// Takes back what an event says, with a yes to whatever is asked. Gives back the first line of
/// what that did.
fn back(b: &Bench, event: i64) -> i64 {
    let undone = match undo(b, event) {
        Err(CoreError::ChangedSince { shown, .. }) => {
            b.store.undo(&owner_ctx(), event, Some(&shown))
        }
        other => other,
    };
    undone.unwrap().events[0]
}

/// However several joins hang together: all go back, all are done again, and all go back once
/// more. After each step everything has the labels that it had there the first time.
#[test]
fn joins_that_hang_together_go_back_and_there_again() {
    const A: usize = 0;
    const B: usize = 1;
    const C: usize = 2;
    const D: usize = 3;
    const BIG: usize = 4;
    const SMALL: usize = 5;
    let all_ways: &[&[(usize, usize)]] = &[
        // Into the same one.
        &[(A, B), (C, B)],
        &[(A, D), (B, D), (C, D)],
        // A label that others were joined into is joined on.
        &[(A, B), (B, C)],
        &[(A, B), (B, C), (C, D)],
        &[(A, C), (B, C), (C, D)],
        &[(A, B), (C, D), (B, D)],
        // In a group that allows one label, the second join takes off what the first put on.
        &[(A, BIG), (B, SMALL)],
        &[(A, BIG), (C, SMALL), (B, BIG)],
        // The first takes off what the second is about.
        &[(A, BIG), (SMALL, C)],
        &[(A, BIG), (BIG, SMALL), (SMALL, D)],
    ];
    for joins in all_ways {
        let b = Bench::quick();
        let labels = [
            label(&b, "A"),
            label(&b, "B"),
            label(&b, "C"),
            label(&b, "D"),
            label_of(&b, Some("TST"), Some("Size"), "Big"),
            label_of(&b, Some("TST"), Some("Size"), "Small"),
        ];
        let [a, second, c, d, _, small] = labels;
        let ids = [
            issue(&b, "A", &[a]),
            issue(&b, "B and C", &[second, c]),
            issue(&b, "A, B, C and D", &[a, second, c, d]),
            issue(&b, "A and Small", &[a, small]),
            issue(&b, "In the trash", &[a, second, small]),
        ];
        trash(&b, TrashKind::Issue, &ids[4]);
        let project = b
            .store
            .add_project(&owner_ctx(), new_project("A project"))
            .unwrap();
        let add = json!({ "add": [a, c, small], "remove": [] });
        common::edits::change_it(&b, What::Project(project), Field::Labels, json!(null), add)
            .unwrap();
        let all = || {
            let mut all: Vec<_> = ids.iter().map(|id| worn(&b, id)).collect();
            all.push(worn_by_project(&b, project));
            (all, names(&b))
        };
        // What was there before each of them, and after the last one.
        let mut there = vec![all()];
        let mut lines = Vec::new();
        for &(from, into) in *joins {
            let (from, into) = (labels[from], labels[into]);
            let seen = b.store.before_join(from, into).unwrap().mark;
            let made = b.store.join_labels(&owner_ctx(), from, into, Some(&seen));
            lines.push(made.unwrap()[0]);
            there.push(all());
        }
        for round in 0..3 {
            for at in (0..joins.len()).rev() {
                lines[at] = back(&b, lines[at]);
                assert_eq!(all(), there[at], "{joins:?}, back to {at}, round {round}");
            }
            for at in 0..joins.len() {
                lines[at] = back(&b, lines[at]);
                assert_eq!(all(), there[at + 1], "{joins:?}, {at} again, round {round}");
            }
        }
    }
}

/// A join whose label was removed for good never goes back. So it can't be asked to go first, or
/// nobody could ever do the one before it again.
#[test]
fn a_join_is_done_again_beside_a_later_one_that_cant_go_back() {
    let b = Bench::quick();
    let (a, into, c) = (label(&b, "A"), label(&b, "B"), label(&b, "C"));
    let id = issue(&b, "Both", &[a, c]);
    let first = join(&b, a, into).unwrap()[0];
    let first_back = back(&b, first);
    // Somebody joins another label into the same one, and removes that for good.
    join(&b, c, into).unwrap();
    empty(&b, &[(TrashKind::Label, &c)]);
    assert_eq!(worn(&b, &id), set_of(&[a, into]));
    back(&b, first_back);
    assert_eq!(worn(&b, &id), set_of(&[into]));
    // It is the last one now, so it goes back.
    back(&b, first);
    assert_eq!(names(&b), ["A", "B"]);
}

/// While another join has taken one of the two labels away, it does stand in the way. What the
/// refusal says to do works, whichever of the two labels it is.
#[test]
fn a_join_isnt_done_again_while_another_one_has_taken_its_label() {
    for second_too in [false, true] {
        let b = Bench::quick();
        let (a, into, c) = (label(&b, "A"), label(&b, "B"), label(&b, "C"));
        let id = issue(&b, "Has A", &[a]);
        let first = join(&b, a, into).unwrap()[0];
        let first_back = back(&b, first);
        let (gone, name) = if second_too { (into, "B") } else { (a, "A") };
        let other = join(&b, gone, c).unwrap()[0];
        let there = (worn(&b, &id), newest_event(&b));
        assert_eq!(
            invalid(undo(&b, first_back)),
            format!(
                "The label \"{name}\" was joined into \"C\" since then. Take that back first, then this."
            )
        );
        assert_eq!((worn(&b, &id), newest_event(&b)), there);
        let other_back = back(&b, other);
        back(&b, first_back);
        assert_eq!(worn(&b, &id), set_of(&[into]));
        if second_too {
            // The other one can follow, because "B" is there.
            back(&b, other_back);
            assert_eq!(worn(&b, &id), set_of(&[c]));
        } else {
            // "A" is joined into "B" now, so it can't be joined into "C" too.
            assert_eq!(
                invalid(undo(&b, other_back)),
                "The label \"A\" was joined into \"B\" since then. Take that back first, then this."
            );
            back(&b, first);
            back(&b, other_back);
            assert_eq!(worn(&b, &id), set_of(&[c]));
        }
    }
}

/// The label that another join took away can come back by hand where that join can't go back any
/// more, because its own label was removed for good. The refusal leads there.
#[test]
fn a_join_is_done_again_once_its_label_is_back_from_a_join_that_stays() {
    let b = Bench::quick();
    let (a, into, c) = (label(&b, "A"), label(&b, "B"), label(&b, "C"));
    let id = issue(&b, "Has A", &[a]);
    let first = join(&b, a, into).unwrap()[0];
    let first_back = back(&b, first);
    join(&b, into, c).unwrap();
    trash(&b, TrashKind::Label, c);
    empty(&b, &[(TrashKind::Label, &c)]);
    let there = (worn(&b, &id), newest_event(&b));
    let why = undo(&b, first_back).unwrap_err();
    assert_eq!(why.to_string(), "The label \"B\" is in the trash.");
    assert_eq!((worn(&b, &id), newest_event(&b)), there);
    put_back(&b, TrashKind::Label, into);
    back(&b, first_back);
    assert_eq!(worn(&b, &id), set_of(&[into]));
    // Without its second label there is nothing to join it into.
    let first_back = back(&b, first);
    trash(&b, TrashKind::Label, into);
    empty(&b, &[(TrashKind::Label, &into)]);
    let why = undo(&b, first_back).unwrap_err();
    assert_eq!(why.to_string(), "Label number 2 was removed for good.");
}

/// While "B" and "C" are apart, "A" is joined into "B". That only puts more into "B", so "B" can
/// be joined into "C" again. The owner is asked, because more things have "B" by now.
#[test]
fn a_join_is_done_again_after_its_first_label_got_another_one() {
    let b = Bench::quick();
    let (a, middle, c) = (label(&b, "A"), label(&b, "B"), label(&b, "C"));
    let ids = [issue(&b, "Has A", &[a]), issue(&b, "Has B", &[middle])];
    let all = || ids.clone().map(|id| worn(&b, &id));
    let later = join(&b, middle, c).unwrap()[0];
    let later_back = back(&b, later);
    let first = join(&b, a, middle).unwrap()[0];
    let CoreError::ChangedSince { changed, .. } = undo(&b, later_back).unwrap_err() else {
        panic!("not asked");
    };
    assert_eq!(
        changed[0].also.as_deref(),
        Some("By now TST-1 has the label \"B\" too. It would have \"C\" instead.")
    );
    back(&b, later_back);
    assert_eq!(all(), [set_of(&[c]), set_of(&[c])]);
    // It was done last, so it goes back first. What each refusal says works.
    assert_eq!(
        invalid(undo(&b, first)),
        "The label \"B\" was joined into \"C\" since then. Take that back first, then this."
    );
    let later_back = back(&b, later);
    let first_back = back(&b, first);
    assert_eq!(all(), [set_of(&[a]), set_of(&[middle])]);
    // With "B" gone into "C", "A" can't be joined into it.
    back(&b, later_back);
    assert_eq!(
        invalid(undo(&b, first_back)),
        "The label \"B\" was joined into \"C\" since then. Take that back first, then this."
    );
    let later_back = back(&b, later);
    back(&b, first_back);
    back(&b, later_back);
    assert_eq!(all(), [set_of(&[c]), set_of(&[c])]);
}

/// An older join that was done again has taken a label of the newer one. That is in the way until
/// the label is back by hand, whichever of the two it is.
#[test]
fn a_join_is_done_again_once_its_taken_label_is_back_by_hand() {
    for as_its_second in [false, true] {
        let b = Bench::quick();
        let (a, into, c) = (label(&b, "A"), label(&b, "B"), label(&b, "C"));
        let ids = [issue(&b, "Has A", &[a]), issue(&b, "Has C", &[c])];
        let all = || ids.clone().map(|id| worn(&b, &id));
        let older = join(&b, a, into).unwrap()[0];
        let older_back = back(&b, older);
        let (from, to) = if as_its_second { (c, a) } else { (a, c) };
        let newer = join(&b, from, to).unwrap()[0];
        let newer_back = back(&b, newer);
        back(&b, older_back);
        assert_eq!(
            invalid(undo(&b, newer_back)),
            "The label \"A\" was joined into \"B\" since then. Take that back first, then this."
        );
        put_back(&b, TrashKind::Label, a);
        back(&b, newer_back);
        let second = if as_its_second { a } else { c };
        assert_eq!(all(), [set_of(&[into]), set_of(&[second])]);
        // And all the way back.
        back(&b, newer);
        trash(&b, TrashKind::Label, a);
        back(&b, older);
        assert_eq!(all(), [set_of(&[a]), set_of(&[c])]);
    }
}

/// Two labels that were joined the other way round since. That one has taken the second label, so
/// it does stand in the way, although it also put more into the first.
#[test]
fn a_join_isnt_done_again_while_the_opposite_one_holds() {
    let b = Bench::quick();
    let (a, other) = (label(&b, "A"), label(&b, "B"));
    let id = issue(&b, "Has B", &[other]);
    let first = join(&b, a, other).unwrap()[0];
    let first_back = back(&b, first);
    let opposite = join(&b, other, a).unwrap()[0];
    assert_eq!(
        invalid(undo(&b, first_back)),
        "The label \"B\" was joined into \"A\" since then. Take that back first, then this."
    );
    back(&b, opposite);
    back(&b, first_back);
    assert_eq!(worn(&b, &id), set_of(&[other]));
    assert_eq!(names(&b), ["B"]);
}
