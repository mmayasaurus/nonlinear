//! Walks: many calls after each other, with the trash among them, taken back as a whole or
//! with something else in between.
//!
//! Each run goes through a few worlds only, and through others each time. For more of them:
//! `PROPTEST_CASES=500 cargo test -p nonlinear-core --test undo_walk`
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::cell::Cell;
use std::collections::{BTreeMap, BTreeSet};

use common::asked::{Asked, all, ask, asked, lines_after, undo, undo_anyway};
use common::edits::{
    add, all_there_is, basics, change, difference, drag, edit, edit_and_say_yes, new_project,
    remove, row, set, status,
};
use common::{LABELS, Step, World, create, new_issue, newest_event, parts, row_id, step};
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{
    ChangedSince, CoreError, Edit, Field, HadIt, HistoryLine, IssueRow, NewLabel, Part, Rows,
    ToTrash, TrashId, TrashKind, Undone, What,
};
use proptest::prelude::*;
use proptest::sample::{Index, select};
use proptest::test_runner::TestRunner;
use serde_json::{Value, json};

/// What the owner can take back: all of `Asked`, and what else the window can do.
#[derive(Debug, Clone)]
enum Call {
    Asked(Asked),
    /// Several fields of one issue at once.
    ManyFields(usize, usize),
    /// A label by its number, on or off.
    Label(usize, Index, bool),
    Project(usize, Option<Index>),
    /// A field of a label itself, and to what.
    OfALabel(Index, usize, usize),
    OfAProject(Index, usize, usize),
    /// New words for a fact or a comment.
    Words(TrashKind, Index),
    Teams(usize, usize),
    Trash(Vec<(TrashKind, Index)>),
    PutBack(Vec<(TrashKind, Index)>),
}

fn call() -> impl Strategy<Value = Call> {
    let at = || 0..12_usize;
    let one = any::<Index>;
    let things = || {
        let kind = prop_oneof![
            5 => Just(TrashKind::Issue),
            2 => Just(TrashKind::Project),
            3 => Just(TrashKind::Label),
            2 => Just(TrashKind::Comment),
            1 => Just(TrashKind::File),
            2 => Just(TrashKind::Fact),
            1 => Just(TrashKind::Team),
            1 => Just(TrashKind::Crew),
        ];
        prop::collection::vec((kind, one()), 1..4)
    };
    prop_oneof![
        16 => asked().prop_map(Call::Asked),
        1 => (at(), at()).prop_map(|(at, to)| Call::ManyFields(at, to)),
        2 => (at(), one(), any::<bool>()).prop_map(|(at, label, on)| Call::Label(at, label, on)),
        1 => (at(), prop::option::weighted(0.8, one())).prop_map(|(at, to)| Call::Project(at, to)),
        2 => (one(), 0..4_usize, at()).prop_map(|(which, field, to)| Call::OfALabel(which, field, to)),
        1 => (one(), 0..5_usize, at()).prop_map(|(which, field, to)| Call::OfAProject(which, field, to)),
        2 => (select(&[TrashKind::Fact, TrashKind::Comment][..]), one())
            .prop_map(|(kind, which)| Call::Words(kind, which)),
        1 => (0..3_usize, 0..4_usize).prop_map(|(who, teams)| Call::Teams(who, teams)),
        4 => things().prop_map(Call::Trash),
        2 => things().prop_map(Call::PutBack),
    ]
}

/// Something that happens before a call or after it.
#[derive(Debug, Clone)]
enum Happens {
    Step(Step),
    Call(Call),
}

fn happens() -> impl Strategy<Value = Happens> {
    prop_oneof![
        step().prop_map(Happens::Step),
        call().prop_map(Happens::Call),
    ]
}

/// The same about another issue. Whoever does something to any of them hardly ever meets what
/// somebody else has just done.
fn about(issue: usize, happens: &Happens) -> Happens {
    let mut happens = happens.clone();
    match &mut happens {
        Happens::Step(step) | Happens::Call(Call::Asked(Asked::One(step))) => match step {
            Step::Claim(_, at)
            | Step::Unclaim(_, at)
            | Step::EndClaim(at, _)
            | Step::Done(_, at)
            | Step::Check(_, at, _)
            | Step::Status(at, _)
            | Step::Ask(_, at)
            | Step::Stuck(_, at, _)
            | Step::Label(at, _)
            | Step::Edit(at, ..)
            | Step::Place(at, ..)
            | Step::MoveToTeam(at, _) => *at = issue,
            _ => {}
        },
        Happens::Call(Call::Asked(Asked::Edits(edits))) => edits[0].0 = issue,
        Happens::Call(Call::ManyFields(at, _) | Call::Label(at, ..) | Call::Project(at, _)) => {
            *at = issue;
        }
        Happens::Call(_) => {}
    }
    happens
}

/// Texts from the database, each a single column.
fn texts(b: &Bench, sql: &str) -> Vec<String> {
    let read = b.store.read(|c| {
        let mut statement = c.prepare(sql)?;
        let found = statement.query_map([], |r| r.get(0))?;
        Ok(found.collect::<Result<_, _>>()?)
    });
    read.unwrap()
}

/// The IDs of what is in the trash by itself, or of what isn't there.
fn ids(b: &Bench, kind: TrashKind, in_the_trash: bool) -> Vec<String> {
    let is = if in_the_trash {
        "IS NOT NULL"
    } else {
        "IS NULL"
    };
    let table = match kind {
        TrashKind::Issue => {
            return texts(
                b,
                &format!(
                    "SELECT prefix || '-' || number FROM issues JOIN teams ON teams.id = team_id
                     WHERE issues.trashed_at {is} AND trashed_with IS NULL ORDER BY issues.id"
                ),
            );
        }
        TrashKind::Team => {
            let sql = format!("SELECT prefix FROM teams WHERE trashed_at {is} ORDER BY id");
            return texts(b, &sql);
        }
        TrashKind::Comment => "comments",
        TrashKind::File => "attachments",
        TrashKind::Project => "projects",
        TrashKind::Label => "labels",
        TrashKind::Fact => "brain",
        TrashKind::Crew => "crew",
    };
    let sql = format!("SELECT CAST(id AS TEXT) FROM {table} WHERE trashed_at {is} ORDER BY id");
    texts(b, &sql)
}

fn one_of<'a, T>(all: &'a [T], which: &Index) -> Option<&'a T> {
    (!all.is_empty()).then(|| which.get(all))
}

struct Walk {
    world: World,
    /// How many words were made up. None is there twice.
    words: usize,
}

impl Walk {
    fn new() -> Walk {
        let world = World::new();
        let b = &world.b;
        let second = b
            .store
            .add_project(&owner_ctx(), new_project("Second"))
            .unwrap();
        let mut theirs = new_project("Theirs");
        theirs.team = "OTH".into();
        let theirs = b.store.add_project(&owner_ctx(), theirs).unwrap();
        for (at, project) in [None, Some(1), Some(second), Some(theirs)]
            .iter()
            .enumerate()
        {
            let words = format!("fact{at}x");
            b.store
                .learn(&owner_ctx(), "rule", &words, None, *project)
                .unwrap();
        }
        for (team, group, name) in [
            (None, None, "Everywhere"),
            (None, Some("Mood"), "Good"),
            (Some("OTH"), Some("mood"), "Bad"),
            (Some("OTH"), Some("size"), "Huge"),
        ] {
            let label = NewLabel {
                team: team.map(Into::into),
                group: group.map(Into::into),
                name: name.into(),
                color: None,
            };
            b.store.add_label_to_team(&owner_ctx(), label).unwrap();
        }
        let mut walk = Walk { world, words: 0 };
        for (team, project) in [("OTH", theirs), ("TST", second)] {
            let mut new = new_issue("In a project");
            new.team = Some(team.into());
            new.project = Some(project);
            new.labels = vec![LABELS[2].into()];
            let id = create(&walk.world.b, new);
            walk.world.issues.push(id);
        }
        walk
    }

    fn word(&mut self) -> String {
        self.words += 1;
        format!("word{}x", self.words)
    }

    fn happens(&mut self, happens: &Happens) {
        match happens {
            Happens::Step(step) => self.world.take(step),
            Happens::Call(call) => self.call(call),
        }
    }

    /// The issues that these lines are about, by their places in the world.
    fn issues_in(&self, lines: &[HistoryLine]) -> Vec<usize> {
        let number = |id: &String| row_id(&self.world.b, id);
        let theirs: BTreeSet<i64> = lines
            .iter()
            .flat_map(|line| &line.issue)
            .map(number)
            .collect();
        let all = self.world.issues.iter().enumerate();
        let these = all.filter(|(_, id)| theirs.contains(&number(id)));
        these.map(|(at, _)| at).collect()
    }

    /// Asks for it, as somebody would who sees what is there. A refusal is fine too.
    fn call(&mut self, call: &Call) {
        let word = self.word();
        let (b, owner) = (&self.world.b, owner_ctx());
        let there = |at: usize| {
            let id = self.world.issue(at);
            b.store.view_issue(&id).ok().map(|_| row(b, &id))
        };
        let basics = basics(b);
        let these = |things: &[(TrashKind, Index)], inside| -> Vec<TrashId> {
            let one = |(kind, which): &(TrashKind, Index)| {
                let id = one_of(&ids(b, *kind, inside), which)?.clone();
                Some(TrashId { kind: *kind, id })
            };
            things.iter().filter_map(one).collect()
        };
        match call {
            Call::Asked(asked) => ask(&mut self.world, asked),
            Call::ManyFields(at, to) => {
                let Some(row) = there(*at) else { return };
                let kind = ["backlog", "todo", "review", "done"][to % 4];
                let to_status = status(b, &row.team, kind);
                let changes = vec![
                    change(Field::Title, json!(row.title), json!(word)),
                    change(Field::Status, json!(row.status), json!(to_status)),
                    change(Field::Area, json!(row.area), json!("Somewhere")),
                    change(Field::Owners, json!(null), add(json!(["owner"]))),
                ];
                let what = What::Issue(row.id);
                let _ = b.store.edit(&owner, &[Edit { what, changes }]);
            }
            Call::Label(at, label, on) => {
                let (Some(row), Some(label)) = (there(*at), one_of(&basics.labels, label)) else {
                    return;
                };
                let (add, remove) = if *on {
                    (vec![label.id], vec![])
                } else {
                    (vec![], row.labels.clone())
                };
                let to = json!({ "add": add, "remove": remove });
                edit_and_say_yes(b, edit(What::Issue(row.id), Field::Labels, json!(null), to));
            }
            Call::Project(at, to) => {
                let Some(row) = there(*at) else { return };
                let to = to
                    .as_ref()
                    .and_then(|to| one_of(&basics.projects, to))
                    .map(|to| to.id);
                let edit = edit(
                    What::Issue(row.id),
                    Field::Project,
                    json!(row.project),
                    json!(to),
                );
                edit_and_say_yes(b, edit);
            }
            Call::OfALabel(which, field, to) => {
                let Some(label) = one_of(&basics.labels, which) else {
                    return;
                };
                let (field, from, to) = match field {
                    0 => (Field::Name, json!(label.name), json!(word)),
                    1 => {
                        let groups = [None, Some("Size"), Some("mood"), Some("MOOD"), Some("New")];
                        (Field::Group, json!(label.group), json!(groups[to % 5]))
                    }
                    2 => (
                        Field::PickOne,
                        json!(label.pick_one),
                        json!(!label.pick_one),
                    ),
                    _ => {
                        let color = ["plum", "leaf"][to % 2];
                        (Field::Color, json!(label.color), json!(color))
                    }
                };
                edit_and_say_yes(b, edit(What::Label(label.id), field, from, to));
            }
            Call::OfAProject(which, field, to) => {
                let Some(project) = one_of(&basics.projects, which) else {
                    return;
                };
                let somebody = basics.crew.get(*to).map(|crew| &crew.name);
                let (field, from, to) = match field {
                    0 => (Field::Name, json!(project.name), json!(word)),
                    1 => {
                        let state = ["planned", "started", "paused", "completed"][to % 4];
                        (Field::State, json!(project.state), json!(state))
                    }
                    2 => (Field::Lead, json!(project.lead), json!(somebody)),
                    3 => {
                        let from = json!(project.orchestrator);
                        (Field::Orchestrator, from, json!(somebody))
                    }
                    _ => {
                        let label = basics.labels.get(*to).map(|label| label.id);
                        let on = Vec::from_iter(label);
                        (Field::Labels, json!(null), add(json!(on)))
                    }
                };
                edit_and_say_yes(b, edit(What::Project(project.id), field, from, to));
            }
            Call::Words(kind, which) => {
                let Some(id) = one_of(&ids(b, *kind, false), which).cloned() else {
                    return;
                };
                let number = id.parse().unwrap();
                let (what, field, column) = match kind {
                    TrashKind::Fact => (What::Fact(number), Field::Text, "text FROM brain"),
                    _ => (What::Comment(number), Field::Body, "body FROM comments"),
                };
                let now = &texts(b, &format!("SELECT {column} WHERE id = {id}"))[0];
                edit_and_say_yes(b, edit(what, field, json!(now), json!(word)));
            }
            Call::Teams(who, to) => {
                let id = self.world.agents[*who].id;
                let Some(crew) = basics.crew.iter().find(|crew| crew.id == id) else {
                    return;
                };
                let to = json!([&[][..], &["TST"], &["OTH"], &["OTH", "TST"]][*to]);
                let from = json!(crew.teams);
                edit_and_say_yes(b, edit(What::Crew(id), Field::Teams, from, to));
            }
            Call::Trash(things) => {
                // The owner has seen who has which issue. In a project or a team that says nothing.
                let seen = |one: TrashId| {
                    let before = b.store.before_trash(one.kind, &one.id);
                    let held = before.map(|before| before.held).unwrap_or_default();
                    ToTrash {
                        held_by: held.first().map(|held| held.crew.clone()),
                        ..one.into()
                    }
                };
                let these: Vec<_> = these(things, false).into_iter().map(seen).collect();
                let _ = b.store.trash_all(&owner, &these);
            }
            Call::PutBack(things) => {
                let _ = b.store.put_all_back(&owner, &these(things, true));
            }
        }
    }
}

// ---- What holds after every call ----

/// What a window shows, and up to which event.
struct Shown {
    rows: BTreeMap<String, IssueRow>,
    parts: BTreeMap<Part, String>,
    at: i64,
}

fn shown(b: &Bench) -> Shown {
    let current = b.store.rows(Rows::Current { team: None }).unwrap();
    let finished = Rows::Finished {
        before: None,
        limit: 1000,
    };
    let rows = current
        .rows
        .into_iter()
        .chain(b.store.rows(finished).unwrap().rows);
    let mut parts = parts(b);
    // The numbers in it go by what is outside, and the window asks for it whenever it is
    // opened. So only what is there counts.
    let trashed = b.store.trashed().unwrap().items.into_iter();
    let trashed: Vec<_> = trashed.map(|one| (one.kind, one.id, one.at)).collect();
    parts.insert(Part::Trash, format!("{trashed:?}"));
    Shown {
        rows: rows.map(|row| (row.id.clone(), row)).collect(),
        parts,
        at: current.at,
    }
}

/// Whoever follows the changes hears of each row and each part that looks different now.
fn all_of_it_is_told(b: &Bench, was: &Shown, now: &Shown) {
    let told = b.store.changes_since(was.at).unwrap();
    for (part, text) in &now.parts {
        assert!(
            was.parts[part] == *text || told.parts.contains(part),
            "nobody is told of {part:?}: {told:?}"
        );
    }
    for id in was.rows.keys().chain(now.rows.keys()) {
        assert!(
            was.rows.get(id) == now.rows.get(id) || told.too_many || told.issues.contains(id),
            "nobody is told of {id}: {told:?}"
        );
    }
}

/// What is in the trash shows nowhere else, and what isn't is there.
fn the_trash_hides_what_is_in_it(walk: &Walk, shown: &Shown) {
    let b = &walk.world.b;
    let issues = "FROM issues i JOIN teams t ON t.id = i.team_id";
    let hidden = texts(
        b,
        &format!(
            "SELECT prefix || '-' || number {issues}
             WHERE coalesce(i.trashed_at, t.trashed_at) IS NOT NULL"
        ),
    );
    let names_one = |text: &str| hidden.iter().any(|id| text.contains(&format!("\"{id}\"")));
    for (id, row) in &shown.rows {
        assert!(!hidden.contains(id), "{id}");
        let children = texts(
            b,
            &format!(
                "SELECT prefix || '-' || number {issues}
                 WHERE coalesce(i.trashed_at, t.trashed_at) IS NULL AND parent_id = {}",
                common::row_number(b, id)
            ),
        );
        assert_eq!(row.children.1 as usize, children.len(), "{id}");
        let view = b.store.view_issue(id).unwrap();
        let around = json!([row.parent, view.parent, view.links, view.blocked_by]);
        assert!(!names_one(&around.to_string()), "{id}: {around}");
    }
    for ask in b.store.open_asks().unwrap() {
        assert!(!ask.issue.is_some_and(|id| hidden.contains(&id)));
    }
    for agent in &walk.world.agents {
        // Whoever is retired isn't there to ask.
        for next in b.store.next(&agent.ctx(), None, 20).unwrap_or_default() {
            assert!(!hidden.contains(&next.issue.id), "{}", next.issue.id);
        }
    }
    let claimed = format!(
        "SELECT prefix || '-' || number {issues} JOIN claims ON claims.issue_id = i.id
         WHERE ended_at IS NULL AND coalesce(i.trashed_at, t.trashed_at) IS NOT NULL"
    );
    assert_eq!(texts(b, &claimed), [""; 0]);

    // Every word that was made up is there once, and the search finds it if it shows.
    let words = |is: &str| {
        texts(
            b,
            &format!(
                "SELECT title {issues}
                 WHERE title LIKE 'word%' AND coalesce(i.trashed_at, t.trashed_at) {is}
                 UNION SELECT body FROM comments c JOIN issues i ON i.id = issue_id
                 JOIN teams t ON t.id = i.team_id
                 WHERE body LIKE 'word%' AND coalesce(c.trashed_at, i.trashed_at, t.trashed_at) {is}
                 UNION SELECT text FROM brain f LEFT JOIN projects p ON p.id = project_id
                 LEFT JOIN teams t ON t.id = coalesce(f.team_id, p.team_id)
                 WHERE coalesce(f.trashed_at, p.trashed_at, t.trashed_at) {is}"
            ),
        )
    };
    let (gone, there) = (words("IS NOT NULL"), words("IS NULL"));
    for word in &gone {
        assert_eq!(b.store.search(word, 5).unwrap(), [], "{word}");
    }
    for word in &there {
        assert_ne!(b.store.search(word, 5).unwrap(), [], "{word}");
    }
    for id in shown.rows.keys().take(2) {
        let Ok(brief) = b.store.brief(&walk.world.agents[0].ctx(), id, None) else {
            continue;
        };
        for word in &gone {
            assert!(!brief.contains(&**word), "{word} in the brief of {id}");
        }
    }
    let alone: usize = TrashKind::ALL
        .iter()
        .filter(|kind| **kind != TrashKind::Crew)
        .map(|kind| ids(b, *kind, true).len())
        .sum();
    assert_eq!(b.store.trashed().unwrap().items.len(), alone);
}

/// Each value by its table, its row and its column. A row without a number is a value itself.
type Values = BTreeMap<[String; 3], Value>;

/// Everything there is. What goes into the trash again went there then, so only whether it
/// is there counts.
fn values(b: &Bench) -> Values {
    let mut found = Values::new();
    for (table, rows) in all(b).as_object().unwrap() {
        for row in rows.as_array().unwrap() {
            let Some(id) = row.get("id") else {
                found.insert([table.clone(), row.to_string(), String::new()], json!(true));
                continue;
            };
            for (column, value) in row.as_object().unwrap() {
                let key = [table.clone(), id.to_string(), column.clone()];
                let value = match column.as_str() {
                    "trashed_at" => json!(!value.is_null()),
                    _ => value.clone(),
                };
                found.insert(key, value);
            }
        }
    }
    found
}

fn all_keys<'a>(of: &[&'a Values]) -> BTreeSet<&'a [String; 3]> {
    of.iter().flat_map(|values| values.keys()).collect()
}

/// What is another than before. A label that was made on the way stays, and that is meant.
/// Issues don't count once somebody was retired: what that crew member had doesn't come back.
fn another(before: &Values, now: &Values, retired: bool) -> Vec<String> {
    let mut found = Vec::new();
    for key in all_keys(&[before, now]) {
        let (was, is) = (before.get(key), now.get(key));
        let new = key[0] == "labels" && was.is_none();
        let of_the_retired = retired && ["issues", "issue_owners"].contains(&&*key[0]);
        if was != is && !new && !of_the_retired {
            found.push(format!("{key:?} {was:?} {is:?}"));
        }
    }
    found
}

/// Who has which issue now: by the number of the claim, what the issue is called, and by whom.
fn claims(b: &Bench, live: bool) -> BTreeMap<i64, [String; 2]> {
    let is = if live { "IS NULL" } else { "IS NOT NULL" };
    let sql = format!(
        "SELECT json_array(claims.id, prefix || '-' || number, crew.name) FROM claims
         JOIN issues ON issues.id = issue_id JOIN teams ON teams.id = team_id
         JOIN crew ON crew.id = claims.crew_id WHERE ended_at {is}"
    );
    let one = |text: String| {
        let (claim, issue, crew) = serde_json::from_str(&text).unwrap();
        (claim, [issue, crew])
    };
    texts(b, &sql).into_iter().map(one).collect()
}

/// Whoever has an issue loses it only once the owner has said yes to that, and the answer says
/// who had it. One in the trash is nowhere that somebody could take it from.
fn no_claim_ends_without_a_word(
    b: &Bench,
    before: &BTreeMap<i64, [String; 2]>,
    asked: &[ChangedSince],
    undone: &Undone,
) {
    let (live, over) = (claims(b, true), claims(b, false));
    for (claim, [issue, crew]) in before.iter().filter(|(claim, _)| !live.contains_key(claim)) {
        let mut entries = asked.iter().filter(|one| one.called == "claim");
        assert!(
            entries.any(|one| one.what == *issue && one.by.as_ref() == Some(crew)),
            "nobody asked about {crew} on {issue}: {asked:?}"
        );
        let [now_called, _] = &over[claim];
        let had = |one: &HadIt| one.issue == *now_called && one.crew == *crew;
        let ended = format!("The claim of {crew} on {issue} ended.");
        assert!(
            undone.had.iter().any(had) || undone.message.contains(&ended),
            "nobody says that {crew} had {issue}: {undone:?}"
        );
    }
}

fn retires(lines: &[HistoryLine]) -> bool {
    lines.iter().any(|line| line.what == "crew.retire")
}

/// Whether an undo asks about something that nobody did, because another undo has left it as it
/// was, and that is meant. What a retired one had went to "To do" and stays there, so a call from
/// before that finds another status than the one that it gave. And a label that was made on the
/// way stays in its team, and would go into the trash with that.
fn comes_of_what_stays(one: &ChangedSince, retired: bool) -> bool {
    let labels = |names: &str| names.split(", ").all(|name| name.starts_with("the label "));
    match one.called.as_str() {
        "status" => retired,
        "contents" => one.now.as_deref().is_some_and(labels),
        _ => false,
    }
}

/// Takes back what this event says, and holds what has to hold. Gives back the numbers of
/// what it did, or why it can't be. `retired` as in `another`.
fn goes_back(walk: &Walk, event: i64, retired: bool) -> Result<Vec<i64>, String> {
    let b = &walk.world.b;
    let (was, live) = (shown(b), claims(b, true));
    let mut known = Vec::new();
    let undone = match undo(b, event) {
        Ok(undone) => undone,
        Err(CoreError::ChangedSince { changed, shown })
            if changed.iter().all(|one| comes_of_what_stays(one, retired)) =>
        {
            known = changed;
            b.store.undo(&owner_ctx(), event, Some(&shown)).unwrap()
        }
        Err(CoreError::Invalid(why) | CoreError::NotFound(why)) => return Err(why),
        Err(other) => panic!("{other:?}"),
    };
    let now = shown(b);
    all_of_it_is_told(b, &was, &now);
    the_trash_hides_what_is_in_it(walk, &now);
    assert_eq!(undone.over, known);
    // Another ID doesn't matter.
    assert!(live.keys().eq(claims(b, true).keys()), "{undone:?}");
    assert!(undone.message.ends_with('.'), "{}", undone.message);
    Ok(undone.events)
}

/// A label that was made on the way stays. It can have the name by now that another one had
/// before, and then that one can't have it again.
fn has_the_name(why: &str) -> bool {
    why.starts_with("The label \"") && why.ends_with("\" is there already.")
        || why.starts_with("There is another label \"")
}

// ---- With something else in between ----

/// What can stand in the way of a call that is taken back, once others did something. Each of
/// these says what it is, and so what somebody can do about it. No other refusal is meant.
fn is_in_the_way(why: &str) -> bool {
    let ends = [
        // What the call was about, or what it would be given again.
        " is in the trash.",
        " is in the trash already.",
        " is in the trash. Put it back first.",
        " can't come back alone. Put that back first.",
        " went there with it.",
        " and all of it comes back.",
        // Somebody has done that by hand.
        " isn't in the trash, so nothing changed.",
        " isn't retired, so nothing changed.",
        " What it lost on the way, such as its project, has to be set by hand.",
        // Nobody who left the crew gets anything.
        " isn't in the crew any more.",
        " can't go back to it. Bring it back first.",
        " is retired already.",
        // It is in another team by now.
        ", and this team has no such label.",
        // The group of a label allows only one by now.
        " Let the group allow more than one first.",
        " Let the group allow more than one first, or take the other label off.",
        " and there it allows one label at most. Change it there first.",
        " What that group allows is set at any label that is in it.",
        " What another group allows is set at any label that is in it.",
        // It is finished by now.
        " is finished, so it can't be stuck.",
    ];
    has_the_name(why)
        || ends.iter().any(|end| why.ends_with(end))
        || why.contains("\" belongs to another team than ")
        || why.starts_with("That would make a circle: ")
        // Somebody works in a project or a team that would go there again.
        || why.contains(" can't go to the trash now: ")
}

/// Whether the group of a label allows one label at most. One for every team decides too.
fn takes_one(values: &Values, label: &str) -> bool {
    let of = |id: &str, column: &str| values.get(&["labels", id, column].map(Into::into));
    let group = |id: &str| Some(of(id, "grp")?.as_str()?.to_lowercase());
    let decides = |id: &str| {
        let team = of(id, "team_id");
        team == Some(&Value::Null) || team == of(label, "team_id")
    };
    let takes_one = |[table, id, column]: &[String; 3]| {
        (table.as_str(), column.as_str()) == ("labels", "pick_one")
            && of(id, "pick_one") == Some(&json!(1))
            && of(id, "trashed_at") == Some(&json!(false))
            && decides(id)
            && group(id) == group(label)
    };
    values.keys().any(takes_one)
}

/// What an issue is called, by the number of its row.
fn id_of(values: &Values, issue: &Value) -> String {
    let of = |table: &str, id: &Value, column: &str| {
        let key = [table.into(), id.to_string(), column.into()];
        values.get(&key).cloned().unwrap_or_default()
    };
    let prefix = of("teams", &of("issues", issue, "team_id"), "prefix");
    let prefix = prefix.as_str().unwrap_or_default();
    format!("{prefix}-{}", of("issues", issue, "number"))
}

/// Whether an issue isn't in the team of a label any more that is in the trash. `row` says which
/// issue has which label.
fn cant_go_along(theirs: &Values, now: &Values, row: &str) -> bool {
    let row: Value = serde_json::from_str(row).unwrap();
    let of = |values: &Values, table: &str, column: &str, of: &str| {
        let key = [table.into(), row[column].to_string(), of.into()];
        values.get(&key).cloned().unwrap_or_default()
    };
    let its_team = of(now, "labels", "label_id", "team_id");
    of(now, "labels", "label_id", "trashed_at") == json!(true)
        && !its_team.is_null()
        && of(theirs, "issues", "issue_id", "team_id") == its_team
        && of(now, "issues", "issue_id", "team_id") != its_team
}

/// What the owner was told would go into the trash along with a project or a team.
fn goes_along(asked: &[ChangedSince]) -> Vec<String> {
    let contents = asked.iter().filter(|one| one.called == "contents");
    let names = contents.flat_map(|one| one.now.as_deref().unwrap_or_default().split(", "));
    names.map(str::to_owned).collect()
}

/// What went into the trash with a project or a team, although it wasn't there after the call,
/// and nobody was asked about it. `mine`, `theirs` and `now` as in `lost`.
fn went_unseen([mine, theirs, now]: [&Values; 3], asked: &[ChangedSince]) -> Vec<String> {
    let of = |values: &Values, table: &str, id: &str, column: &str| {
        let key = [table, id, column].map(Into::into);
        values.get(&key).cloned().unwrap_or_default()
    };
    let is_out = |values: &Values, table: &str, id: &str| {
        of(values, table, id, "trashed_at") == json!(false)
    };
    let asked_about = goes_along(asked);
    let mut unseen = Vec::new();
    for [table, id, _] in theirs.keys().filter(|key| key[2] == "trashed_at") {
        let holders = match table.as_str() {
            "issues" | "brain" => &[("projects", "project_id"), ("teams", "team_id")][..],
            "projects" | "labels" => &[("teams", "team_id")],
            _ => continue,
        };
        for (holder, column) in holders {
            let within = of(theirs, table, id, column);
            let went = |holder_id: &str| {
                is_out(theirs, holder, holder_id) && !is_out(now, holder, holder_id)
            };
            let was_there = is_out(mine, table, id) && of(mine, table, id, column) == within;
            if within.is_null()
                || was_there
                || !is_out(theirs, table, id)
                || !went(&within.to_string())
            {
                continue;
            }
            let text = |column: &str| of(theirs, table, id, column).as_str().map(str::to_owned);
            let name = text("name").unwrap_or_default();
            let called = match table.as_str() {
                "issues" => id_of(theirs, &json!(id.parse::<i64>().unwrap())),
                "brain" => format!("fact number {id}"),
                "projects" => format!("the project \"{name}\""),
                _ => match text("grp") {
                    Some(group) => format!("the label \"{group} › {name}\""),
                    None => format!("the label \"{name}\""),
                },
            };
            if !asked_about.contains(&called) {
                unseen.push(format!("{called}, in {holder} number {within}"));
            }
        }
    }
    unseen
}

/// What a call that was taken back left otherwise than it should have. `was` is from before
/// it, `mine` from after it, `theirs` from after what others did then, and `now` from the end.
/// `asked` is what the owner was asked about.
fn lost(all: [&Values; 4], asked: &[ChangedSince], retired: bool) -> Vec<String> {
    let lies_in_the_trash = |table: &str, id: &str| {
        let of = [table, id, "trashed_at"].map(Into::into);
        all[2].get(&of) == Some(&json!(true))
    };
    let over = |field| asked.iter().any(|one| one.field == Some(field));
    // What the owner was asked about an issue, by the number of its row.
    let asked_about = |id: &str| {
        let issue = id_of(all[2], &json!(id.parse::<i64>().unwrap()));
        asked.iter().filter(move |one| one.what == issue)
    };
    let mut lost = Vec::new();
    for key in all_keys(&all) {
        let turned = |column: &str| {
            let of = [key[0].clone(), key[1].clone(), column.into()];
            all[2].get(&of) != all[3].get(&of)
        };
        // The same all the time.
        let steady = |column: &str| {
            let of = [key[0].clone(), key[1].clone(), column.into()];
            all.iter().all(|values| values.get(&of) == all[0].get(&of))
        };
        let goes_by_others = match key.each_ref().map(String::as_str) {
            // Places go by all the others in the same column, and what is found by all of this.
            [_, _, "board_order"] | ["search", ..] => true,
            // What somebody had who was retired doesn't come back.
            ["issues" | "issue_owners", ..] if retired => true,
            // And whoever is retired has nothing that is opened again. What somebody would own no
            // more because they are retired again is asked about.
            ["issue_owners", ..] => {
                let row: Value = serde_json::from_str(&key[1]).unwrap();
                let issue = id_of(all[2], &row["issue_id"]);
                let owners = |one: &ChangedSince| one.field == Some(Field::Owners);
                asked.iter().any(|one| owners(one) && one.what == issue)
                    || lies_in_the_trash("crew", &row["crew_id"].to_string())
            }
            // The owner saw all of the list, or that things would lose a label. Or the issue went
            // back to its team, and a label of the other one, which is in the trash, can't go along.
            ["issue_labels" | "project_labels", ..] => {
                [Field::Labels, Field::Group, Field::PickOne]
                    .map(over)
                    .contains(&true)
                    || cant_go_along(all[2], all[3], &key[1])
            }
            ["done_means", ..] => over(Field::DoneMeans),
            ["crew_teams", ..] => over(Field::Teams),
            // It isn't in the project any more that the call was about, so it doesn't go where
            // that goes. Or it is in there since, and the owner was asked whether it goes too.
            ["issues", id, "trashed_at" | "trashed_with"] => {
                let project = |values: &Values| {
                    let of = ["issues", id, "project_id"].map(Into::into);
                    values
                        .get(&of)
                        .filter(|project| !project.is_null())
                        .cloned()
                };
                let [mine, theirs] = [all[1], all[2]].map(project);
                // Somebody put it there on purpose after the project had come back, and that
                // stands.
                let of = |values: &Values, column: &str| {
                    let key = ["issues", id, column].map(Into::into);
                    values.get(&key).cloned().unwrap_or_default()
                };
                let by_itself = |values: &Values| {
                    of(values, "trashed_at") == json!(true) && of(values, "trashed_with").is_null()
                };
                let came_back = of(all[1], "trashed_at") == json!(false);
                (came_back && by_itself(all[2]) && by_itself(all[3]))
                    || (mine.is_some() && theirs != mine)
                    || goes_along(asked)
                        .contains(&id_of(all[2], &json!(id.parse::<i64>().unwrap())))
            }
            // It goes with the label for the owner's own look, and the owner was asked. Or it is
            // the owner's still because that label is on, or again because it came back: the call
            // had taken it off, and nobody had put it on since.
            ["issues", id, "proof_level"] => {
                let [theirs, now] =
                    [all[2], all[3]].map(|values| values.get(key) == Some(&json!("owner")));
                let came_back =
                    looked_at(all[0], id) && !looked_at(all[1], id) && !looked_at(all[2], id);
                asked_about(id).any(|one| one.field == Some(Field::ProofLevel))
                    || (now && looked_at(all[3], id) && (theirs || came_back))
            }
            // The owner said yes to that. Nobody works on it any more then, so it isn't in progress
            // either. Or it isn't stuck.
            ["issues", id, "status_id"] => asked_about(id).any(|one| one.called == "claim"),
            ["issues", id, "stuck_at" | "stuck_by" | "stuck_reason"] => {
                asked_about(id).any(|one| one.field == Some(Field::NotStuck))
            }
            // An issue that goes back to its team gets the project that it had there.
            ["issues", _, "project_id"] => over(Field::Project),
            [_, _, "finished_at"] => turned("status_id"),
            // That belongs to the group, and a label has it for as long as it is in there. One in
            // the trash goes by the others when it comes back. And if what holds was as before
            // already, because a group for every team says the same by now, then nothing is
            // left to take back.
            ["labels", _, "pick_one"] => {
                let [was, mine, theirs, now] = all.map(|values| takes_one(values, &key[1]));
                let holds = was != mine && was == theirs && was == now;
                holds || !steady("grp") || lies_in_the_trash("labels", &key[1])
            }
            _ => false,
        };
        if goes_by_others {
            continue;
        }
        let [was, mine, theirs, now] = all.map(|values| values.get(key));
        let what = if was == mine {
            (now != theirs).then_some("the call never touched it")
        } else if mine == theirs {
            // A label that was made on the way stays.
            let new = key[0] == "labels" && was.is_none();
            (now != was && !new).then_some("only the call did that")
        } else {
            let about_it = match key[0].as_str() {
                "issues" => asked_about(&key[1]).next().is_some(),
                _ => !asked.is_empty(),
            };
            (!about_it && now != theirs && theirs != was).then_some("nobody was asked")
        };
        if let Some(what) = what {
            lost.push(format!(
                "{what}: {key:?} {was:?} {mine:?} {theirs:?} {now:?}"
            ));
        }
    }
    lost
}

/// Whether an issue has the label "I want to see it" and it shows, by the number of its row.
fn looked_at(values: &Values, issue: &str) -> bool {
    let is_look = |row: &str| {
        let row: Value = serde_json::from_str(row).unwrap();
        let of = |column: &str| {
            let key = ["labels".into(), row["label_id"].to_string(), column.into()];
            values.get(&key).cloned().unwrap_or_default()
        };
        row["issue_id"].as_i64() == issue.parse().ok()
            && of("grp").is_null()
            && of("name") == json!("I want to see it")
            && of("trashed_at") != json!(true)
    };
    let mut worn = values.keys().filter(|key| key[0] == "issue_labels");
    worn.any(|key| is_look(&key[1]))
}

/// The issues that have that label now without the owner's level, although it wasn't so at any
/// time before. An agent could pass them.
fn unseen_by_the_owner(before: &[&Values], now: &Values) -> Vec<String> {
    let anybody = |values: &Values, issue: &str| {
        let level = values.get(&["issues", issue, "proof_level"].map(Into::into));
        looked_at(values, issue) && level != Some(&json!("owner"))
    };
    let issues = now
        .keys()
        .filter(|key| key[0] == "issues" && key[2] == "proof_level");
    let issues = issues.map(|key| key[1].clone());
    issues
        .filter(|id| anybody(now, id) && !before.iter().any(|values| anybody(values, id)))
        .collect()
}

/// Without what the groups of labels allow that are in the trash `now`. When a label comes back
/// from there, it goes by the others.
fn that_stay(mut all: Values, now: &Values) -> Values {
    all.retain(|[table, id, column], _| {
        let trashed_at = [table, id, "trashed_at"].map(Into::into);
        let is_there = now.get(&trashed_at) == Some(&json!(true));
        (table.as_str(), column.as_str()) != ("labels", "pick_one") || !is_there
    });
    all
}

// ---- The walks ----

/// A few worlds, or as many as proptest's own variable says.
fn worlds(usual: u32) -> ProptestConfig {
    let mut config = ProptestConfig {
        // What fails is printed. No file is kept.
        failure_persistence: None,
        // Each try is a whole world, and that is what takes time.
        max_shrink_iters: 200,
        ..ProptestConfig::default()
    };
    if std::env::var_os("PROPTEST_CASES").is_none() {
        config.cases = usual;
    }
    config
}

proptest! {
    #![proptest_config(worlds(6))]

    /// Up to eleven calls, all of them taken back, all of them done again, and all of them
    /// taken back once more. Each time everything is as it was then.
    #[test]
    fn a_chain_of_calls_goes_back_and_there_again(
        before in prop::collection::vec(happens(), 0..14),
        calls in prop::collection::vec((call(), any::<Index>()), 2..12),
    ) {
        let mut walk = Walk::new();
        for one in &before {
            walk.happens(one);
        }
        let mut done = Vec::new();
        let mut retired = false;
        for (call, which) in &calls {
            let (there, was) = (values(&walk.world.b), shown(&walk.world.b));
            walk.call(call);
            let b = &walk.world.b;
            let now = shown(b);
            all_of_it_is_told(b, &was, &now);
            the_trash_hides_what_is_in_it(&walk, &now);
            let lines = lines_after(b, was.at);
            retired |= retires(&lines);
            let can: Vec<&HistoryLine> = lines.iter().filter(|line| line.can_undo).collect();
            if can.is_empty() {
                prop_assert_eq!(another(&there, &values(b), false), [""; 0], "{:?}", lines);
            } else {
                done.push((which, which.get(&can).event, there, values(b)));
            }
        }
        let b = &walk.world.b;
        let mut undone = Vec::new();
        for (which, event, there, _) in done.iter().rev() {
            let events = match goes_back(&walk, *event, retired) {
                Ok(events) => events,
                Err(why) if has_the_name(&why) => return Ok(()),
                Err(why) => panic!("{why}"),
            };
            prop_assert_eq!(another(there, &values(b), retired), [""; 0], "after {}", event);
            // Whoever is retired owns nothing open any more, so that is as it was already.
            if events.is_empty() && retired {
                return Ok(());
            }
            undone.push(*which.get(&events));
        }
        let mut again = Vec::new();
        for ((which, .., after), event) in done.iter().zip(undone.iter().rev()) {
            let events = match goes_back(&walk, *event, retired) {
                Ok(events) => events,
                Err(why) if has_the_name(&why) => return Ok(()),
                Err(why) => panic!("{why}"),
            };
            prop_assert_eq!(another(after, &values(b), retired), [""; 0], "after {}", event);
            if events.is_empty() && retired {
                return Ok(());
            }
            again.push(*which.get(&events));
        }
        // By the first line again, or by the newest one.
        for ((which, first, there, _), newest) in done.iter().zip(&again).rev() {
            let event = if which.index(2) == 0 { first } else { newest };
            goes_back(&walk, *event, retired).unwrap();
            prop_assert_eq!(another(there, &values(b), retired), [""; 0], "after {}", event);
        }
    }

    /// A call, a few others after it, and then the call is taken back. What only the call did
    /// is as it was before, and what others did stays, unless the owner saw that it goes.
    #[test]
    fn what_others_did_in_between_is_never_lost_without_a_word(
        before in prop::collection::vec(happens(), 0..10),
        rounds in prop::collection::vec(
            (
                call(),
                prop::bool::weighted(0.4),
                prop::collection::vec((happens(), prop::option::weighted(0.6, any::<Index>())), 1..5),
                any::<Index>(),
            ),
            1..7,
        ),
    ) {
        let mut walk = Walk::new();
        for one in &before {
            walk.happens(one);
        }
        for (call, taken_up, others, which) in &rounds {
            let (was, at) = (values(&walk.world.b), newest_event(&walk.world.b));
            walk.call(call);
            let lines = lines_after(&walk.world.b, at);
            let can: Vec<&HistoryLine> = lines.iter().filter(|line| line.can_undo).collect();
            if can.is_empty() {
                continue;
            }
            let mine = values(&walk.world.b);
            let touched = walk.issues_in(&lines);
            // Agents take up what they find. That is what an undo must not end without a word.
            if *taken_up {
                for (issue, who) in touched.iter().zip((0..3).cycle()) {
                    walk.world.take(&Step::Claim(who, *issue));
                }
            }
            for (other, touches) in others {
                match touches.as_ref().and_then(|which| one_of(&touched, which)) {
                    Some(issue) => walk.happens(&about(*issue, other)),
                    None => walk.happens(other),
                }
            }
            let b = &walk.world.b;
            let (theirs, there, at) = (values(b), all_there_is(b), newest_event(b));
            let live = claims(b, true);
            let event = which.get(&can).event;
            let mut undone = undo(b, event);
            let mut asked = Vec::new();
            if undone.is_err() {
                prop_assert_eq!(difference(&there, &all_there_is(b)), [""; 0]);
                prop_assert_eq!(newest_event(b), at);
            }
            if let Err(CoreError::ChangedSince { changed, shown }) = &undone {
                for one in changed {
                    prop_assert!(one.now != one.back, "{:?}", one);
                    // Somebody did that, or it says what else would go.
                    prop_assert!(one.by.is_some() || one.also.is_some(), "{:?}", one);
                }
                asked.clone_from(changed);
                undone = b.store.undo(&owner_ctx(), event, Some(shown));
            }
            let undone = match undone {
                Ok(undone) => undone,
                Err(
                    why @ (CoreError::Invalid(_) | CoreError::NotFound(_) | CoreError::Held { .. }),
                ) => {
                    prop_assert!(is_in_the_way(&why.to_string()), "{}: {:?}", why, lines);
                    continue;
                }
                Err(other) => panic!("{other:?}"),
            };
            no_claim_ends_without_a_word(b, &live, &asked, &undone);
            let now = values(b);
            let all = [&was, &mine, &theirs, &now];
            let lost = lost(all, &asked, retires(&lines));
            prop_assert_eq!(&lost, &[""; 0], "{:?} {:?}", lines, undone);
            let unseen = went_unseen([&mine, &theirs, &now], &asked);
            prop_assert_eq!(&unseen, &[""; 0], "{:?} {:?}", lines, undone);
            prop_assert_eq!(unseen_by_the_owner(&[&was, &mine, &theirs], &now), [""; 0], "{:?}", undone);
            the_trash_hides_what_is_in_it(&walk, &shown(b));
            // And there again.
            if let Some(event) = undone.events.first() {
                if let Err(why) = goes_back(&walk, *event, retires(&lines)) {
                    // What somebody put in the trash in between can't be put on again, and
                    // nobody who was retired gets an open issue back.
                    let gone = [" in the trash", " isn't in the crew any more"];
                    prop_assert!(gone.iter().any(|it| why.contains(it)), "{}", why);
                    continue;
                }
                let [there, again] = [theirs, values(b)].map(|all| that_stay(all, &now));
                prop_assert_eq!(another(&there, &again, retires(&lines)), [""; 0], "{:?}", undone);
            }
        }
    }
}

/// The walk came upon this one. An issue goes to another team and is finished there, and the move
/// goes back all the same. Then that is taken back, and it was finished when it was before.
#[test]
fn an_issue_was_finished_when_it_was_after_an_undo_and_its_undo() {
    let mut walk = Walk::new();
    let (was, at) = (values(&walk.world.b), newest_event(&walk.world.b));
    walk.call(&Call::Asked(Asked::One(Step::MoveToTeam(0, false))));
    let lines = lines_after(&walk.world.b, at);
    let event = lines.iter().find(|line| line.can_undo).unwrap().event;
    let mine = values(&walk.world.b);
    walk.happens(&Happens::Step(Step::Done(None, 0)));
    walk.happens(&Happens::Step(Step::Pass(1)));
    let b = &walk.world.b;
    let theirs = values(b);
    let finished = ["issues", "1", "finished_at"].map(String::from);
    assert!(theirs[&finished].is_i64(), "{}", theirs[&finished]);
    let undone = undo_anyway(b, event).unwrap();
    let now = values(b);
    assert_eq!(now[&finished], Value::Null);
    assert_eq!(
        lost([&was, &mine, &theirs, &now], &undone.over, false),
        [""; 0]
    );
    goes_back(&walk, undone.events[0], false).unwrap();
    assert_eq!(another(&theirs, &values(b), false), [""; 0]);
}

/// A project came back from the trash with its issue, and then somebody put the issue there. Once
/// the project goes there again, that stands: the issue is there by itself, and nobody is asked.
#[test]
fn an_issue_that_somebody_put_in_the_trash_since_stays_there_by_itself() {
    let walk = Walk::new();
    let b = &walk.world.b;
    let project = texts(
        b,
        "SELECT CAST(id AS TEXT) FROM projects WHERE name = 'Second'",
    )
    .remove(0);
    let sql = format!(
        "SELECT prefix || '-' || number FROM issues JOIN teams ON teams.id = team_id
         WHERE project_id = {project}"
    );
    let issue = texts(b, &sql).remove(0);
    let trash = |kind, id: &str| b.store.trash(&owner_ctx(), kind, id).unwrap();
    trash(TrashKind::Project, &project);
    let (was, at) = (values(b), newest_event(b));
    b.store
        .put_back(&owner_ctx(), TrashKind::Project, &project)
        .unwrap();
    let mine = values(b);
    let lines = lines_after(b, at);
    let event = lines.iter().find(|line| line.can_undo).unwrap().event;
    trash(TrashKind::Issue, &issue);
    let theirs = values(b);

    assert_eq!(undo(b, event).unwrap().over, []);
    let now = values(b);
    let number = row_id(b, &issue).to_string();
    let of = |column: &str| now[&["issues", &number, column].map(String::from)].clone();
    assert_eq!(
        [of("trashed_at"), of("trashed_with")],
        [json!(true), json!(null)]
    );
    assert_eq!(lost([&was, &mine, &theirs, &now], &[], false), [""; 0]);
    // The project comes back, and the issue doesn't.
    b.store
        .put_back(&owner_ctx(), TrashKind::Project, &project)
        .unwrap();
    assert!(b.store.view_issue(&issue).is_err());
}

// ---- One issue, and what goes along with it ----

/// What somebody does about the one issue there is.
#[derive(Debug, Clone)]
enum OfOne {
    Move(usize),
    /// A status by hand, the finished ones more often.
    Status(usize),
    /// The label "I want to see it" on or off.
    Look(bool),
    /// That label of the team that it is in goes into the trash. Then, if none shows, the owner
    /// says that an agent is enough.
    LookGone(bool),
    /// Any team's label comes back, even one that the issue left behind.
    LookBack(Index),
    /// The owner asks to see the work before the label is on.
    Owner,
    /// Takes back any line there is, and says yes if there is a question.
    TakeBack(Index),
}

proptest! {
    #![proptest_config(worlds(12))]

    /// Whenever the label for the owner's own look shows, the level is the owner's. As long as no
    /// such label went into the trash and nobody set that level by hand, it is so only then.
    /// No undo of an older line changes a later end without a question.
    #[test]
    fn an_end_and_the_owners_look_last_through_moves_and_undos(
        steps in prop::collection::vec(
            prop_oneof![
                2 => (0..3_usize).prop_map(OfOne::Move),
                3 => (0..5_usize).prop_map(OfOne::Status),
                2 => any::<bool>().prop_map(OfOne::Look),
                2 => any::<bool>().prop_map(OfOne::LookGone),
                2 => any::<Index>().prop_map(OfOne::LookBack),
                1 => Just(OfOne::Owner),
                5 => any::<Index>().prop_map(OfOne::TakeBack),
            ],
            8..30,
        ),
    ) {
        let b = Bench::quick();
        for team in ["OTH", "THI"] {
            b.store.add_team(&owner_ctx(), team, team).unwrap();
        }
        // It answers to this one wherever it goes.
        let id = b.issue("One");
        let now = || {
            let view = b.store.view_issue(&id).unwrap();
            let look = view.labels.iter().any(|name| name == "I want to see it");
            let finished = row(&b, &id).finished_at;
            (view.status_kind, finished, look, view.own_proof_level)
        };
        // The last end that somebody gave it by hand: after which event, and when.
        let mut end = None;
        let mut may_stay = false;
        for step in &steps {
            b.clock.advance(1000);
            let at = newest_event(&b);
            match step {
                OfOne::Move(to) => {
                    let to = ["TST", "OTH", "THI"][*to];
                    let ids = std::slice::from_ref(&id);
                    b.store.move_to_team(&owner_ctx(), ids, to).unwrap();
                }
                OfOne::Status(to) => {
                    let kind = ["done", "canceled", "done", "canceled", "todo"][*to];
                    let team = row(&b, &id).team;
                    drag(&b, &id, status(&b, &team, kind), None).unwrap();
                    if newest_event(&b) > at && kind != "todo" {
                        end = Some((at, b.store.now()));
                    }
                }
                OfOne::Look(on) => {
                    let what = json!(["I want to see it"]);
                    let what = if *on { add(what) } else { remove(what) };
                    // By name this takes off all that show. A hidden one can't keep the level.
                    if let Ok(events) = set(&b, &id, Field::Labels, json!(null), what)
                        && !on && !events.is_empty()
                    {
                        prop_assert_ne!(now().3, Some("owner".into()));
                    }
                }
                OfOne::LookGone(and_level) => {
                    let label = format!(
                        "SELECT CAST(labels.id AS TEXT) FROM labels JOIN teams ON teams.id = team_id
                         WHERE labels.name = 'I want to see it' AND labels.trashed_at IS NULL
                             AND prefix = '{}'",
                        row(&b, &id).team
                    );
                    if let Some(label) = texts(&b, &label).first() {
                        b.store.trash(&owner_ctx(), TrashKind::Label, label).unwrap();
                        may_stay = true;
                    }
                    let (_, _, look, level) = now();
                    if *and_level && !look {
                        set(&b, &id, Field::ProofLevel, json!(level), json!("agent")).unwrap();
                    }
                }
                OfOne::LookBack(which) => {
                    if let Some(label) = one_of(&ids(&b, TrashKind::Label, true), which) {
                        // Another label with the same name may have taken its place.
                        let _ = b.store.put_back(&owner_ctx(), TrashKind::Label, label);
                    }
                }
                OfOne::Owner => {
                    let (_, _, look, level) = now();
                    if !look {
                        set(&b, &id, Field::ProofLevel, json!(level), json!("owner")).unwrap();
                        may_stay = true;
                    }
                }
                OfOne::TakeBack(which) => {
                    let lines = lines_after(&b, 0);
                    let can: Vec<_> = lines.iter().filter(|line| line.can_undo).collect();
                    let Some(line) = one_of(&can, which) else {
                        continue;
                    };
                    let before = now();
                    let undone = undo(&b, line.event);
                    let is_asked = matches!(undone, Err(CoreError::ChangedSince { .. }));
                    if let Err(CoreError::ChangedSince { shown, .. }) = &undone {
                        let _ = b.store.undo(&owner_ctx(), line.event, Some(shown));
                    }
                    let since = end.is_some_and(|(after, time)| {
                        after >= line.event && before.1 == Some(time)
                    });
                    let after = now();
                    if since && !is_asked {
                        prop_assert_eq!((&before.0, before.1), (&after.0, after.1), "{:?}", line);
                    }
                }
            }
            let (_, _, look, level) = now();
            let of_the_owner = level.as_deref() == Some("owner");
            prop_assert!(of_the_owner || !look, "{step:?} left {level:?}");
            prop_assert!(look || !of_the_owner || may_stay, "{:?}", step);
        }
    }
}

// ---- Where an agent may work ----

/// One agent and three teams.
#[derive(Debug, Clone)]
enum OfTeams {
    /// The owner limits it to these.
    Limit([bool; 3]),
    /// One of the two others goes into the trash, or comes back.
    Turn(bool, bool),
    TakeBack(Index),
}

/// The teams that it is limited to, those in the trash too. None: it may work in all of them.
fn may_work_in(b: &Bench, agent: i64) -> BTreeSet<String> {
    let of = basics(b).crew.into_iter().find(|crew| crew.id == agent);
    let of = of.unwrap();
    of.teams.into_iter().chain(of.teams_in_trash).collect()
}

/// The same on both sides of an event.
fn on_both_sides(b: &Bench, event: i64) -> [BTreeSet<String>; 2] {
    ["before", "after"].map(|side| {
        let sql = format!(
            "SELECT value FROM events, json_each({side} -> 'fields' -> 'teams') WHERE events.id = {event}
             UNION SELECT value FROM events, json_each({side} -> 'in_the_trash') WHERE events.id = {event}"
        );
        texts(b, &sql).into_iter().collect()
    })
}

proptest! {
    #![proptest_config(worlds(12))]

    /// Unless the owner is asked, an agent gets nothing by an undo but what that change has
    /// taken away.
    #[test]
    fn no_undo_lets_an_agent_work_somewhere_without_a_word(
        steps in prop::collection::vec(
            prop_oneof![
                4 => any::<[bool; 3]>().prop_map(OfTeams::Limit),
                3 => any::<(bool, bool)>().prop_map(|(which, goes)| OfTeams::Turn(which, goes)),
                4 => any::<Index>().prop_map(OfTeams::TakeBack),
            ],
            10..40,
        ),
    ) {
        let b = Bench::quick();
        for team in ["AAA", "OTH"] {
            b.store.add_team(&owner_ctx(), team, team).unwrap();
        }
        let agent = b.agent("agent-a", "one").id;
        let mut limits = Vec::new();
        for step in &steps {
            let (had, at) = (may_work_in(&b, agent), newest_event(&b));
            match step {
                OfTeams::Limit(which) => {
                    let shown = basics(&b).crew.remove(0).teams;
                    let to = ["AAA", "OTH", "TST"].iter().zip(which).filter(|(_, is)| **is);
                    let to: Vec<_> = to.map(|(team, _)| team).collect();
                    let one = edit(What::Crew(agent), Field::Teams, json!(shown), json!(to));
                    let _ = b.store.edit(&owner_ctx(), &[one]);
                }
                OfTeams::Turn(which, goes) => {
                    let team = ["AAA", "OTH"][usize::from(*which)];
                    let _ = match goes {
                        true => b.store.trash(&owner_ctx(), TrashKind::Team, team),
                        false => b.store.put_back(&owner_ctx(), TrashKind::Team, team),
                    };
                }
                OfTeams::TakeBack(which) => {
                    let Some(event) = one_of(&limits, which) else {
                        continue;
                    };
                    if undo(&b, *event).is_ok() {
                        let has = may_work_in(&b, agent);
                        let [before, after] = on_both_sides(&b, *event);
                        let was_taken = |team: &String| before.contains(team) && !after.contains(team);
                        let is_new = |team: &&String| !had.contains(*team) && !was_taken(team);
                        if !had.is_empty() {
                            prop_assert_eq!(has.iter().find(is_new), None, "{:?} {:?}", had, has);
                            prop_assert!(!has.is_empty() || before.is_empty(), "{:?}", had);
                        }
                    }
                }
            }
            let lines = lines_after(&b, at).into_iter().filter(|line| line.what == "crew.teams");
            limits.extend(lines.filter(|line| line.can_undo).map(|line| line.event));
        }
    }
}

// ---- Whether somebody has to be asked ----

/// What the owner does about one or two settings.
#[derive(Debug, Clone)]
enum OfSettings {
    /// Sets one of them to one of its values, or both in one call.
    Set(usize, [usize; 2], bool),
    /// Takes back a line about them, and says yes or no if there is a question.
    TakeBack(Index, bool),
}

/// Something that can be set, and to what.
struct Setting {
    what: What,
    field: Field,
    values: Vec<Value>,
    /// Whether it says what agents may do. Only there it counts what else holds.
    rules: bool,
}

/// What one call did, as far as the history has it.
struct Made {
    event: i64,
    /// Which decision it is about, and whether that one holds since then. A decision is what
    /// the owner set by hand in one call. Taking it back and doing it again are about the same
    /// one.
    decision: usize,
    holds: bool,
    /// Which settings it changed, from what, and to what.
    changed: Vec<(usize, [Value; 2])>,
    /// Which decisions held right after it.
    held: Vec<bool>,
}

/// The owner is asked if another decision was made since the line that is taken back and holds,
/// or if one that held then doesn't any more. And otherwise nobody is asked. The test keeps its
/// own list of what holds.
#[test]
fn a_question_comes_if_and_only_if_other_decisions_hold_by_now() {
    let steps = prop::collection::vec(
        prop_oneof![
            2 => (0..2_usize, prop::array::uniform2(0..3_usize), any::<bool>())
                .prop_map(|(which, to, both)| OfSettings::Set(which, to, both)),
            5 => (any::<Index>(), prop::bool::weighted(0.7))
                .prop_map(|(which, yes)| OfSettings::TakeBack(which, yes)),
        ],
        10..40,
    );
    // To open a database is what takes time. So all share one, and each has a team or agents
    // of its own.
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let count = Cell::new(0);
    let agent = || {
        count.set(count.get() + 1);
        What::Crew(b.agent(&format!("agent-{}", count.get()), "one").id)
    };
    let teams_of = |what: What| Setting {
        what,
        field: Field::Teams,
        values: vec![json!([]), json!(["OTH"]), json!(["TST"])],
        rules: true,
    };
    let walk = |(about, steps): (usize, Vec<OfSettings>)| {
        let settings = match about {
            0 => [teams_of(agent()), teams_of(agent())],
            1 => {
                let what = agent();
                let strengths = Setting {
                    what: what.clone(),
                    field: Field::Strengths,
                    values: vec![json!(""), json!("One"), json!("Two")],
                    rules: false,
                };
                [teams_of(what), strengths]
            }
            _ => {
                count.set(count.get() + 1);
                let team = format!("T{}", count.get());
                b.store.add_team(&owner_ctx(), &team, &team).unwrap();
                let names = ["", " one", " two"].map(|more| json!(format!("{team}{more}")));
                let of = |field, values, rules| Setting {
                    what: What::Team(team.clone()),
                    field,
                    values,
                    rules,
                };
                let check = vec![json!(true), json!(false)];
                [
                    of(Field::AgentsCheck, check, true),
                    of(Field::Name, names.into(), false),
                ]
            }
        };
        questions_about(&b, &settings, &steps)
    };
    let mut runner = TestRunner::new(worlds(100));
    let found = runner.run(&(0..3_usize, steps), walk);
    found.unwrap_or_else(|found| panic!("{found}"));
}

/// Takes these steps with settings that have the first of their values.
fn questions_about(
    b: &Bench,
    settings: &[Setting; 2],
    steps: &[OfSettings],
) -> Result<(), TestCaseError> {
    let set = |all: &[(usize, [Value; 2])]| {
        let one = |(at, [from, to]): &(usize, [Value; 2])| {
            let Setting { what, field, .. } = &settings[*at];
            edit(what.clone(), *field, from.clone(), to.clone())
        };
        let edits: Vec<Edit> = all.iter().map(one).collect();
        b.store.edit(&owner_ctx(), &edits).unwrap()
    };
    let mut now = settings.each_ref().map(|one| one.values[0].clone());
    let mut made: Vec<Made> = Vec::new();
    let mut holds: Vec<bool> = Vec::new();
    // Which settings each decision changed when it was made.
    let mut about: Vec<[bool; 2]> = Vec::new();
    for step in steps {
        // What is to be, and how many lines there are about that.
        let (events, decision, is_on, wanted) = match step {
            OfSettings::Set(which, to, both) => {
                let value = |at: usize| {
                    let values = &settings[at].values;
                    [now[at].clone(), values[to[at] % values.len()].clone()]
                };
                let these = (0..2).filter(|at| at == which || *both);
                let wanted: Vec<_> = these.map(|at| (at, value(at))).collect();
                let mut its = [false; 2];
                for (at, [from, to]) in &wanted {
                    its[*at] = from != to;
                }
                holds.push(false);
                about.push(its);
                (set(&wanted), holds.len() - 1, true, wanted)
            }
            OfSettings::TakeBack(which, yes) => {
                let Some(line) = one_of(&made, which) else {
                    continue;
                };
                // Whether anything else holds about a setting than right after that line.
                let ruled = |at: usize| {
                    let held = |decision| line.held.get(decision) == Some(&true);
                    let differs = |decision: usize| holds[decision] != held(decision);
                    let mut its = (0..holds.len()).filter(|decision| about[*decision][at]);
                    settings[at].rules && its.any(differs)
                };
                let asks = |(at, [before, after]): &(usize, [Value; 2])| {
                    now[*at] != *before && (now[*at] != *after || ruled(*at))
                };
                let expected = line.changed.iter().any(asks);
                let undone = match undo(b, line.event) {
                    // Taken back already.
                    Err(CoreError::Invalid(_)) => continue,
                    Err(CoreError::ChangedSince { shown, .. }) => {
                        prop_assert!(expected, "a question without need");
                        if !yes {
                            continue;
                        }
                        let yes = b.store.undo(&owner_ctx(), line.event, Some(&shown));
                        yes.unwrap()
                    }
                    undone => {
                        prop_assert!(!expected, "nobody was asked");
                        undone.unwrap()
                    }
                };
                let back = |(at, [before, _]): &(usize, [Value; 2])| {
                    (*at, [now[*at].clone(), before.clone()])
                };
                let wanted: Vec<_> = line.changed.iter().map(back).collect();
                (undone.events, line.decision, !line.holds, wanted)
            }
        };
        for (at, [_, to]) in &wanted {
            now[*at] = to.clone();
        }
        // All is what it should be, so to set it to that changes nothing.
        let same = [0, 1].map(|at| (at, [now[at].clone(), now[at].clone()]));
        prop_assert_eq!(set(&same), [0_i64; 0]);
        let changed: Vec<_> = wanted
            .into_iter()
            .filter(|(_, [from, to])| from != to)
            .collect();
        prop_assert_eq!(events.len(), changed.len());
        if let [event, ..] = events[..] {
            holds[decision] = is_on;
            made.push(Made {
                event,
                decision,
                holds: is_on,
                changed,
                held: holds.clone(),
            });
        }
    }
    Ok(())
}
