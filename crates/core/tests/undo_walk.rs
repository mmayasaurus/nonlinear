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
    remove, row, set, status, status_from,
};
use common::{LABELS, Step, World, create, new_issue, newest_event, parts, row_id, step, who};
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{
    ChangedSince, ChatPlace, CoreError, Edit, Field, HadIt, HistoryLine, IssueRow, LabelView,
    NewChat, NewFile, NewIssue, NewLabel, Part, Rows, ToTrash, TrashId, TrashKind, Undone, What,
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
    /// A new issue with a status, an owner, a day and so many files, in one step.
    File(Index, bool, Option<usize>, bool, usize),
    /// Two labels become one.
    Join(Index, Index),
    /// What the agents call the owner.
    OwnerNamed(usize),
    WaitsForMe(Option<u32>),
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
            1 => Just(TrashKind::Link),
            2 => Just(TrashKind::Fact),
            1 => Just(TrashKind::Team),
            1 => Just(TrashKind::Crew),
            1 => Just(TrashKind::Chat),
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
        2 => (one(), prop::bool::weighted(0.25), prop::option::of(0..4_usize), any::<bool>(), 0..3_usize)
            .prop_map(|(status, other, owner, day, files)| Call::File(status, other, owner, day, files)),
        2 => (one(), one()).prop_map(|(from, into)| Call::Join(from, into)),
        1 => (0..3_usize).prop_map(Call::OwnerNamed),
        1 => prop::option::of(0..7_u32).prop_map(Call::WaitsForMe),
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
        TrashKind::Link => "links",
        TrashKind::Project => "projects",
        TrashKind::Status => "statuses",
        TrashKind::Label => "labels",
        TrashKind::Fact => "brain",
        TrashKind::Crew => "crew",
        TrashKind::OwnField => "own_fields",
        TrashKind::View => "saved_views",
        TrashKind::Chat => "chats",
        TrashKind::Message => "messages",
        TrashKind::Page => "pages",
        TrashKind::DocsFolder => "docs_folders",
        TrashKind::Canvas => "canvases",
        TrashKind::Note => "notes",
        TrashKind::Look => "looks",
        TrashKind::Font => "fonts",
        TrashKind::Template => "templates",
        TrashKind::Automation => "automations",
        TrashKind::Initiative => "initiatives",
        TrashKind::HouseRule => "house_rules",
        TrashKind::Milestone => "milestones",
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
    /// The events that the last call answered and that the history offers no way back from:
    /// those of a filing.
    answered: Vec<i64>,
}

impl Walk {
    fn new(waiting: bool) -> Walk {
        let world = World::new();
        let b = &world.b;
        // Two agents of different families share a run. Start with a check that
        // can meet a change of the rule before its verdict.
        common::seed(
            b,
            "seed",
            "UPDATE sessions SET external_id = 'one' WHERE crew_id IN (1, 3)",
        );
        let worker = world.agents[0].ctx();
        let id = &world.issues[0];
        b.store.claim(&worker, id, false, &[]).unwrap();
        b.store.done(&world.agents[0].ctx(), id, "Built.").unwrap();
        b.store
            .claim(&world.agents[2].ctx(), id, false, &[])
            .unwrap();
        if waiting {
            // Leave a verdict in the history for the walk to meet, even when
            // none of its later steps happens to check this issue.
            b.store
                .check(&world.agents[2].ctx(), id, true, "Seen.")
                .unwrap();
            let issue = || b.store.view_issue(id).unwrap();
            let waits = issue();
            assert_eq!(waits.status_kind, "needs_check");
            assert_eq!(waits.proof_level, "owner");
            let back = undo(b, newest_event(b)).unwrap();
            assert_eq!(issue().comments.len() + 1, waits.comments.len());
            assert_ne!(issue().proof_level, "owner");
            undo(b, back.events[0]).unwrap();
            assert_eq!(issue().comments, waits.comments);
            assert_eq!(issue().proof_level, "owner");
        }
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
        // Two chats with a model, which nothing else here has anything to do with.
        for words in ["chat0x", "chat1x"] {
            let new = NewChat {
                place: ChatPlace::Mac { model: 1 },
                model: "model-a".into(),
            };
            common::seed(
                b,
                "seed",
                "INSERT OR IGNORE INTO mac_models(id, name, folder, added_at)
                 VALUES(1, 'model-a', '/models/a', 1)",
            );
            let chat = b.store.chat_new(&owner_ctx(), &new).unwrap();
            b.store.chat_say(&owner_ctx(), chat, words, &[]).unwrap();
        }
        let mut walk = Walk {
            world,
            words: 0,
            answered: Vec::new(),
        };
        for (team, project) in [("OTH", theirs), ("TST", second)] {
            let mut new = new_issue("In a project");
            new.team = Some(team.into());
            new.project = Some(project);
            new.labels = vec![LABELS[2].into()];
            let id = create(&walk.world.b, new);
            walk.world
                .b
                .store
                .add_link(&owner_ctx(), &id, "https://example.org", "More")
                .unwrap();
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

    /// The events of the last call that can be taken back: the lines that the history offers,
    /// and what a filing answered.
    fn can(&self, lines: &[HistoryLine]) -> Vec<i64> {
        let offered = lines.iter().filter(|line| line.can_undo);
        let mut can: Vec<i64> = offered.map(|line| line.event).collect();
        for &event in &self.answered {
            assert!(
                !can.contains(&event),
                "The history offered Undo for filing {event}."
            );
            can.push(event);
        }
        can
    }

    /// Asks for it, as somebody would who sees what is there. A refusal is fine too.
    fn call(&mut self, call: &Call) {
        self.answered.clear();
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
                    // As somebody who sees who has it.
                    change(Field::Status, status_from(&row), json!(to_status)),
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
                let seen = |one| common::bin::seen(b, one);
                let these: Vec<_> = these(things, false).into_iter().map(seen).collect();
                let _ = b.store.trash_all(&owner, &these);
            }
            Call::PutBack(things) => {
                let _ = b.store.put_all_back(&owner, &these(things, true));
            }
            Call::File(which, other, somebody, day, files) => {
                let issue = new_issue(&word);
                // One time in four, try a status the issue can't have.
                let statuses: Vec<_> = basics
                    .teams
                    .iter()
                    .filter(|team| (Some(&team.prefix) != issue.team.as_ref()) == *other)
                    .flat_map(|team| &team.statuses)
                    .filter(|status| !status.hidden)
                    .collect();
                let Some(status) = one_of(&statuses, which) else {
                    return;
                };
                let owners = match somebody.map(|at| basics.crew.get(at)) {
                    None => Vec::new(),
                    Some(None) => vec!["owner".to_owned()],
                    Some(Some(crew)) => vec![crew.name.clone()],
                };
                let file = |at: usize| {
                    let (sha, _) = b.store.save_blob(&owner, &[9, at as u8][..]).unwrap();
                    let name = format!("new{at}.txt");
                    NewFile { name, sha }
                };
                let new = NewIssue {
                    status: Some(status.id),
                    owners,
                    due_on: day.then(|| "2027-01-31".into()),
                    files: (0..*files).map(file).collect(),
                    ..issue
                };
                // As the window files it: with the event to take back.
                if let Ok(filed) = b.store.file(&owner, new, false, &[]) {
                    self.answered = filed.events;
                    self.world.issues.push(filed.id);
                }
            }
            Call::Join(from, into) => {
                let labels = (one_of(&basics.labels, from), one_of(&basics.labels, into));
                let (Some(from), Some(into)) = labels else {
                    return;
                };
                // The owner has seen what it does.
                let seen = b.store.before_join(from.id, into.id).ok();
                let seen = seen.as_ref().map(|seen| seen.mark.as_str());
                let _ = b.store.join_labels(&owner, from.id, into.id, seen);
            }
            Call::WaitsForMe(limit) => {
                b.store.set_waits_for_me(&owner, *limit).unwrap();
            }
            Call::OwnerNamed(name) => {
                let name = [None, Some("Skipper"), Some("Captain")][*name];
                let _ = b.store.call_owner(&owner, name, None);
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
    // What the agents call the owner is in no table of its own.
    let called = ["owner", "1", "name"].map(Into::into);
    found.insert(called, json!(b.store.owner_name().unwrap()));
    let limit = ["owner", "1", "waits_for_me"].map(Into::into);
    found.insert(limit, json!(b.store.waiting_on_you().unwrap().waits_for_me));
    found
}

fn all_keys<'a>(of: &[&'a Values]) -> BTreeSet<&'a [String; 3]> {
    of.iter().flat_map(|values| values.keys()).collect()
}

/// The issues that are there now and weren't before, by the numbers of their rows.
fn filed_since(before: &Values, now: &Values) -> BTreeSet<String> {
    let issues = |values: &Values| -> BTreeSet<String> {
        let rows = values.keys().filter(|key| key[0] == "issues");
        rows.map(|key| key[1].clone()).collect()
    };
    issues(now).difference(&issues(before)).cloned().collect()
}

/// Whether a value is of one of these issues: of its own row, or of what is on it.
fn is_of(key: &[String; 3], issues: &BTreeSet<String>, now: &Values) -> bool {
    let of = |table: &str, id: &str, column: &str| {
        let value = now.get(&[table, id, column].map(Into::into));
        value.map(ToString::to_string)
    };
    let row = || serde_json::from_str::<Value>(&key[1]).unwrap_or_default();
    let number = |value: &Value| match value.as_str() {
        Some(text) => text.to_owned(),
        None => value.to_string(),
    };
    let issue = match key[0].as_str() {
        "issues" => Some(key[1].clone()),
        "attachments" | "done_means" | "comments" => of(&key[0], &key[1], "issue_id"),
        "attachment_versions" => of(&key[0], &key[1], "attachment_id")
            .and_then(|file| of("attachments", &file, "issue_id")),
        "issue_owners" | "issue_labels" => Some(number(&row()["issue_id"])),
        "search" => {
            let hit = row();
            let id = number(&hit["ref"]);
            match hit["kind"].as_str() {
                Some("issue") => Some(id),
                Some("file") => of("attachments", &id, "issue_id"),
                _ => None,
            }
        }
        _ => None,
    };
    issue.is_some_and(|issue| issues.contains(&issue))
}

#[test]
fn a_file_in_search_goes_with_the_filing_through_undo_and_redo() {
    let b = Bench::quick();
    b.issue("Earlier"); // The file and the issue have different numbers.
    let owner = owner_ctx();
    let (sha, _) = b.store.save_blob(&owner, &b"A sketch"[..]).unwrap();
    let mut new = new_issue("An issue");
    new.files.push(NewFile {
        name: "sketch.png".into(),
        sha,
    });
    let before = values(&b);
    let filed = b.store.file(&owner, new, false, &[]).unwrap();
    let find = || b.store.search("sketch", 10).unwrap();
    assert_eq!(find()[0].id, filed.id);
    let back = undo(&b, filed.events[0]).unwrap();
    assert!(find().is_empty());
    assert_eq!(another(&before, &values(&b), false), [""; 0]);
    undo(&b, back.events[0]).unwrap();
    assert_eq!(find()[0].id, filed.id);
}

/// Which of these issues aren't in the trash. One that was filed and taken back is there.
fn still_there(issues: &BTreeSet<String>, now: &Values) -> Vec<String> {
    let shows = |id: &&String| {
        let trashed_at = ["issues", id.as_str(), "trashed_at"].map(Into::into);
        now.get(&trashed_at) != Some(&json!(true))
    };
    let these = issues.iter().filter(shows);
    these
        .map(|id| format!("issue number {id} is not in the trash"))
        .collect()
}

/// What is another than before. A label that was made on the way stays, and that is meant.
/// So does an issue that was filed: taking that back puts it into the trash, with all that it
/// was filed with. Issues don't count once somebody was retired: what that crew member had
/// doesn't come back.
fn another(before: &Values, now: &Values, retired: bool) -> Vec<String> {
    let filed = filed_since(before, now);
    let mut found = still_there(&filed, now);
    // A place is how many cards stand above in the column. One that lies in the trash since it
    // was filed stands there too, and wasn't there before.
    let of = |id: &str, column: &str| now.get(&["issues", id, column].map(Into::into));
    let place = |id: &str| of(id, "board_order").and_then(Value::as_i64);
    let without_the_filed = |id: &str| {
        let above = |other: &&String| {
            of(other, "status_id") == of(id, "status_id") && place(other) < place(id)
        };
        let above = filed.iter().filter(above).count();
        place(id).map(|place| json!(place - i64::try_from(above).unwrap()))
    };
    for key in all_keys(&[before, now]) {
        let (was, is) = (before.get(key), now.get(key));
        let new = was.is_none() && (key[0] == "labels" || is_of(key, &filed, now));
        let of_the_retired = retired && ["issues", "issue_owners"].contains(&&*key[0]);
        let is = match key.each_ref().map(String::as_str) {
            ["issues", id, "board_order"] if !new => without_the_filed(id),
            _ => is.cloned(),
        };
        if was != is.as_ref() && !new && !of_the_retired {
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
        // Repeating a join asks again about every other label that would go.
        _ if one.field == Some(Field::Labels) => one
            .also
            .as_deref()
            .is_some_and(|why| why.contains("would lose ") && why.contains("only one label")),
        // What got the first of two labels before they were joined again.
        "contents" if one.what.starts_with("the label \"") => true,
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
        || why.starts_with("Another label now uses the name \"")
}

/// A filing isn't taken back once something has happened to the issue, whoever did it.
/// Neither is an issue that came back together with its comment.
fn has_happened(why: &str) -> bool {
    why == "Someone changed a restored item. Review it before moving it to Trash."
        || why.starts_with("You can’t undo adding ") && why.contains("since changed or used it")
        || why.starts_with("You can’t undo creating ")
            && why.ends_with(
                " Move it to Trash instead. You’ll see what else will move before you confirm.",
            )
}

/// The first label might have been brought back by hand since the later join.
fn a_later_join(why: &str) -> bool {
    why.starts_with("The label \"")
        && why.contains("\" was merged into \"")
        && (why.ends_with("\" since then. Undo that merge first, then this one.")
            || why.ends_with("\" to Trash again, then undo that merge first."))
}

// ---- With something else in between ----

/// What can stand in the way of a call that is taken back, once others did something. Each of
/// these says what it is, and so what somebody can do about it. No other refusal is meant.
fn is_in_the_way(b: &Bench, event: i64, why: &str) -> bool {
    if why.contains("\". Move the issue back to ") {
        // Undo visits the step backwards. Which issue would get another team's label?
        let sql = format!(
            r#"SELECT now.prefix || '-' || i.number || ' can''t have the label "' ||
                      coalesce(l.grp || ' › ', '') || l.name || '". Move the issue back to ' ||
                      former.prefix || ' first.'
               FROM events e JOIN issues i ON i.id = e.issue_id
               JOIN teams now ON now.id = i.team_id
               JOIN json_each(e.before, '$.fields.labels.add') added
               JOIN labels l ON l.id = added.value JOIN teams former ON former.id = l.team_id
               WHERE e.step = (SELECT step FROM events WHERE id = {event}) AND e.kind = 'issue.label'
                 AND l.team_id <> i.team_id AND l.emptied_at IS NULL
               ORDER BY e.id DESC, l.id LIMIT 1"#
        );
        return texts(b, &sql)
            .first()
            .is_some_and(|expected| expected == why);
    }
    let ends = [
        // What the call was about, or what it would be given again.
        " is in Trash.",
        " is already in Trash.",
        " is in Trash. Restore it first.",
        " went there with it.",
        " Restore that item to restore everything that went with it.",
        // Somebody has done that by hand.
        " isn't in Trash, so nothing changed.",
        " isn't retired, so nothing changed.",
        " What it lost on the way, such as its project, has to be set by hand.",
        // Nobody who left the crew gets anything.
        " isn't in the crew any more.",
        " can't be reassigned to that agent. Nothing changed. Reinstate the agent first or choose \
         the owners yourself.",
        " is already retired.",
        // It is in another team by now.
        ", and this team has no such label.",
        " of another team can't have it.",
        // The group of a label allows only one by now.
        " Let the group allow more than one first.",
        " Let the group allow more than one first, or take the other label off.",
        " and there it allows one label at most. Change it there first.",
        " What that group allows is set at any label that is in it.",
        " What another group allows is set at any label that is in it.",
        // It is finished by now.
        " is finished, so it can't be stuck.",
        // Two labels were joined, and the second one went on since.
        " to Trash again, then undo this merge.",
        " Restore it first, then undo this change.",
    ];
    has_the_name(why)
        || has_happened(why)
        || a_later_join(why)
        || why.contains(" is in Trash. Restore it before restoring ")
        || ends.iter().any(|end| why.ends_with(end))
        || why.contains("\" belongs to another team than ")
        || why.starts_with("That would make a circle: ")
        // Somebody works in a project or a team that would go there again.
        || why.contains(" can't be moved to Trash right now: ")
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
    // An issue that the call filed is in the trash, with all that it was filed with.
    let filed = filed_since(all[0], all[1]);
    let mut lost = still_there(&filed, all[3]);
    for key in all_keys(&all) {
        if is_of(key, &filed, all[2]) || is_of(key, &filed, all[3]) {
            continue;
        }
        let turned = |column: &str, from: &Values, to: &Values| {
            let of = [key[0].clone(), key[1].clone(), column.into()];
            from.get(&of) != to.get(&of)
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
            ["who_checks", ..] => over(Field::WhoChecks),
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
            [_, _, "finished_at" | "status_since"] => turned("status_id", all[2], all[3]),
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
        // Someone already moved it back. That visit keeps its start, even if both
        // moves happened in the same millisecond.
        let what = if key[2] == "status_since" && turned("status_id", all[1], all[2]) {
            (now != theirs).then_some("the later visit lost its start")
        } else if was == mine {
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
    ProptestConfig {
        // Each try is a whole world, and that is what takes time.
        max_shrink_iters: 200,
        ..common::proptest_cases(usual)
    }
}

proptest! {
    #![proptest_config(worlds(6))]

    /// Take back up to eleven calls, stopping at the first refusal. Do those that went back
    /// again, then take them back once more. Each time everything is as it was then.
    #[test]
    fn a_chain_of_calls_goes_back_and_there_again(
        before in prop::collection::vec(happens(), 0..14),
        calls in prop::collection::vec((call(), any::<Index>()), 2..12),
    ) {
        let mut walk = Walk::new(true);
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
            let can = walk.can(&lines);
            if can.is_empty() {
                prop_assert_eq!(another(&there, &values(b), false), [""; 0], "{:?}", lines);
            } else {
                done.push((which, *which.get(&can), there, values(b)));
            }
        }
        let b = &walk.world.b;
        let mut undone = Vec::new();
        for (which, event, there, _) in done.iter().rev() {
            let events = match goes_back(&walk, *event, retired) {
                Ok(events) => events,
                Err(why) if has_the_name(&why) || has_happened(&why) => break,
                Err(why) => panic!("{why}"),
            };
            prop_assert_eq!(another(there, &values(b), retired), [""; 0], "after {}", event);
            // Whoever is retired owns nothing open any more, so that is as it was already.
            if events.is_empty() && retired {
                return Ok(());
            }
            undone.push(*which.get(&events));
        }
        // A refusal leaves the earlier calls in place. Replay only what went back.
        let done = &done[done.len() - undone.len()..];
        let mut again = Vec::new();
        for ((which, _, there, after), event) in done.iter().zip(undone.iter().rev()) {
            let at = newest_event(b);
            let events = match goes_back(&walk, *event, retired) {
                Ok(events) => events,
                // Replaying the first join makes it newer than the undo of the second.
                Err(why) if a_later_join(&why) => {
                    prop_assert_eq!(newest_event(b), at);
                    prop_assert_eq!(another(there, &values(b), retired), [""; 0]);
                    break;
                }
                Err(why) if has_the_name(&why) || has_happened(&why) => break,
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
        let mut walk = Walk::new(false);
        for one in &before {
            walk.happens(one);
        }
        for (call, taken_up, others, which) in &rounds {
            let (was, at) = (values(&walk.world.b), newest_event(&walk.world.b));
            walk.call(call);
            let lines = lines_after(&walk.world.b, at);
            let can = walk.can(&lines);
            if can.is_empty() {
                continue;
            }
            let mine = values(&walk.world.b);
            // The issue that the call filed, if it did that, and where the history stood then.
            let filed = walk.world.issues.last().filter(|_| !walk.answered.is_empty());
            let filed = filed.map(|id| (row_id(&walk.world.b, id), newest_event(&walk.world.b)));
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
            let event = *which.get(&can);
            // A filing isn't taken back once anything has happened to the issue.
            let happened_to_it = filed.is_some_and(|(issue, then)| {
                let since = format!(
                    "SELECT kind FROM events WHERE issue_id = {issue} AND id > {then} LIMIT 1"
                );
                !texts(b, &since).is_empty()
            });
            let mut undone = undo(b, event);
            if happened_to_it {
                let why = undone.as_ref().map_err(ToString::to_string);
                let refused = |why: &String| {
                    has_happened(why)
                        || why.ends_with(" is already in Trash.")
                        || (why.contains(" is in Trash, and ") && why.ends_with(" went there with it."))
                };
                prop_assert!(why.as_ref().is_err_and(refused), "{:?}", why);
            }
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
                    prop_assert!(is_in_the_way(b, event, &why.to_string()), "{}: {:?}", why, lines);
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
                // After a later change, a repeat join must give exactly what a fresh
                // join gives. A label the owner agreed to give up when parting the
                // two, for example, isn't on the issue to be joined again.
                let expected = if matches!(call, Call::Join(..)) {
                    let made = common::edits::events_after(b, at);
                    let apart = made.iter().find(|e| e.kind == "label.unjoin").unwrap();
                    let from = apart.before["label"].as_i64().unwrap();
                    let into = apart.after["into"].as_i64().unwrap();
                    let seen = b.store.before_join(from, into).unwrap();
                    let fresh = b.store.join_labels(&owner_ctx(), from, into, Some(&seen.mark)).unwrap();
                    let mut expected = values(b);
                    // A fresh join takes today's rule into the trash. Undoing the
                    // return puts back the rule the label had there before.
                    let rule = ["labels".into(), from.to_string(), "pick_one".into()];
                    expected.insert(rule.clone(), theirs[&rule].clone());
                    undo(b, fresh[0]).unwrap();
                    prop_assert_eq!(another(&now, &values(b), false), [""; 0]);
                    expected
                } else {
                    theirs
                };
                if let Err(why) = goes_back(&walk, *event, retires(&lines)) {
                    // What somebody put in the trash in between can't be put on again, and
                    // nobody who was retired gets an open issue back.
                    let gone = [" in Trash", " isn't in the crew any more"];
                    prop_assert!(gone.iter().any(|it| why.contains(it)), "{}", why);
                    continue;
                }
                let [there, again] = [expected, values(b)].map(|all| that_stay(all, &now));
                prop_assert_eq!(another(&there, &again, retires(&lines)), [""; 0], "{:?}", undone);
            }
        }
    }
}

/// The walk came upon this one. An issue goes to another team and is finished there, and the move
/// goes back all the same. Then that is taken back, and it was finished when it was before.
#[test]
fn an_issue_was_finished_when_it_was_after_an_undo_and_its_undo() {
    let mut walk = Walk::new(false);
    let (was, at) = (values(&walk.world.b), newest_event(&walk.world.b));
    walk.call(&Call::Asked(Asked::One(Step::MoveToTeam(0, false))));
    let lines = lines_after(&walk.world.b, at);
    let event = lines.iter().find(|line| line.can_undo).unwrap().event;
    let mine = values(&walk.world.b);
    walk.happens(&Happens::Step(Step::Pass(1)));
    walk.happens(&Happens::Step(Step::Done(None, 0)));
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
    let walk = Walk::new(false);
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
        // Keep the three destinations of the walk. Team creation now has Undo too.
        let setup = newest_event(&b);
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
                    b.store
                        .move_to_team(&owner_ctx(), ids, to, &b.shown_all(ids))
                        .unwrap();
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
                    let lines = lines_after(&b, setup);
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

// ---- Two labels, joined and parted again and again ----

/// The labels that a join has put into the trash and that something still has. A join
/// promises that the first label has nothing on it afterwards, also when the two were parted
/// in between and joined again.
fn left_on_a_joined_label(b: &Bench) -> Vec<String> {
    texts(
        b,
        "SELECT 'label ' || labels.id FROM labels
         WHERE trashed_at IS NOT NULL
           AND (EXISTS(SELECT 1 FROM issue_labels WHERE label_id = labels.id)
                OR EXISTS(SELECT 1 FROM project_labels WHERE label_id = labels.id))
           AND (SELECT step FROM events WHERE kind = 'label.trash' AND before ->> 'label' = labels.id
                ORDER BY id DESC LIMIT 1)
               IN (SELECT step FROM events
                   WHERE kind = 'label.join' AND before ->> 'label' = labels.id)",
    )
}

/// What has labels that it can't have, in the trash or not: two that show of a group which
/// allows one, or one of another team than its own. No way back may make more of these.
fn against_the_rules(b: &Bench) -> BTreeSet<String> {
    let worn = "SELECT 'issue' AS kind, issue_id AS it, issues.team_id AS team, label_id
                FROM issue_labels JOIN issues ON issues.id = issue_id
                UNION ALL
                SELECT 'project', project_id, projects.team_id, label_id
                FROM project_labels JOIN projects ON projects.id = project_id";
    let two_of_one_group = format!(
        "SELECT kind || ' ' || it || ' has several of the group ' || labels.grp
         FROM ({worn}) JOIN labels ON labels.id = label_id
         WHERE labels.trashed_at IS NULL AND labels.grp IS NOT NULL
           AND EXISTS(SELECT 1 FROM labels same
                      WHERE same.grp = labels.grp AND same.pick_one AND same.trashed_at IS NULL
                        AND (same.team_id IS NULL OR same.team_id = team))
         GROUP BY kind, it, labels.grp HAVING count(*) > 1"
    );
    let of_another_team = format!(
        "SELECT kind || ' ' || it || ' has label ' || label_id || ' of another team'
         FROM ({worn}) JOIN labels ON labels.id = label_id
         WHERE labels.team_id IS NOT NULL AND labels.team_id != team"
    );
    let mut all = texts(b, &two_of_one_group);
    all.extend(texts(b, &of_another_team));
    all.into_iter().collect()
}

/// What somebody does between two ways back of a join. Chance alone hardly ever meets the two
/// labels, so most of these are aimed at them and at what the join changed.
#[derive(Debug, Clone)]
enum Between {
    /// Anything, perhaps about one of the issues that the join changed.
    Any(Happens, Option<Index>),
    /// An issue gets a label or loses it: the first of the two, the second, another one of
    /// the first one's group, or any.
    Wear(Aimed, usize, Index, bool),
    /// An issue goes into the trash, with a yes to who has it, or comes back.
    Bin(Aimed, bool),
    /// An issue moves to the other team.
    Move(Aimed),
    /// An issue gets another label of the first one's group and goes into the trash after
    /// that. There the way back has to get right what no edit reaches.
    MateThenBin(Aimed, Index),
}

/// One of the issues that the join changed, or any issue if it is `None` or there is none.
type Aimed = (Option<Index>, usize);

fn between() -> impl Strategy<Value = Between> {
    let aimed = || (prop::option::weighted(0.7, any::<Index>()), 0..12_usize);
    let touches = prop::option::weighted(0.7, any::<Index>());
    prop_oneof![
        2 => (happens(), touches).prop_map(|(any, touches)| Between::Any(any, touches)),
        5 => (aimed(), 0..4_usize, any::<Index>(), prop::bool::weighted(0.8))
            .prop_map(|(at, which, label, on)| Between::Wear(at, which, label, on)),
        2 => (aimed(), prop::bool::weighted(0.7)).prop_map(|(at, goes)| Between::Bin(at, goes)),
        1 => aimed().prop_map(Between::Move),
        2 => (aimed(), any::<Index>()).prop_map(|(at, mate)| Between::MateThenBin(at, mate)),
    ]
}

impl Walk {
    /// Does it. `joined` has the numbers of the two labels, and `touched` the issues that the
    /// join changed. A refusal is fine.
    fn between(&mut self, one: &Between, joined: (i64, i64), touched: &[usize]) {
        let issue = |(which, at): &Aimed| -> String {
            let touched = which.as_ref().and_then(|which| one_of(touched, which));
            self.world.issue(*touched.unwrap_or(at))
        };
        match one {
            Between::Any(other, touches) => {
                match touches.as_ref().and_then(|which| one_of(touched, which)) {
                    Some(issue) => self.happens(&about(*issue, other)),
                    None => self.happens(other),
                }
            }
            Between::Wear(at, which, any, on) => {
                let b = &self.world.b;
                let labels = basics(b).labels;
                let first = labels.iter().find(|label| label.id == joined.0);
                let group = first.and_then(|first| first.group.clone());
                let mates: Vec<i64> = labels
                    .iter()
                    .filter(|label| label.group.is_some() && label.group == group)
                    .filter(|label| label.id != joined.0)
                    .map(|label| label.id)
                    .collect();
                let label = match which {
                    0 => Some(joined.0),
                    1 => Some(joined.1),
                    2 => one_of(&mates, any).copied(),
                    _ => one_of(&labels, any).map(|label| label.id),
                };
                let Some(label) = label else { return };
                let to = match on {
                    true => json!({ "add": [label], "remove": [] }),
                    false => json!({ "add": [], "remove": [label] }),
                };
                let what = What::Issue(issue(at));
                edit_and_say_yes(b, edit(what, Field::Labels, json!(null), to));
            }
            Between::Bin(at, goes) => {
                let (b, id) = (&self.world.b, issue(at));
                let _ = match goes {
                    true => {
                        let one = ToTrash {
                            kind: TrashKind::Issue,
                            had: Default::default(),
                            held_by: b.shown(&id),
                            id,
                        };
                        b.store.trash_all(&owner_ctx(), &[one])
                    }
                    false => {
                        let one = TrashId {
                            kind: TrashKind::Issue,
                            id,
                        };
                        b.store
                            .put_all_back(&owner_ctx(), &[one])
                            .map(|back| back.events)
                    }
                };
            }
            Between::MateThenBin(at, mate) => {
                self.between(&Between::Wear(*at, 2, *mate, true), joined, touched);
                self.between(&Between::Bin(*at, true), joined, touched);
            }
            Between::Move(at) => {
                let (b, ids) = (&self.world.b, [issue(at)]);
                let team = match ids[0].starts_with("TST") {
                    true => "OTH",
                    false => "TST",
                };
                let had = b.shown_all(&ids);
                let _ = b.store.move_to_team(&owner_ctx(), &ids, team, &had);
            }
        }
    }
}

proptest! {
    #![proptest_config(worlds(8))]

    /// Two labels are joined. Then that is taken back, and that again, a few times, and each
    /// time others do something in between: put the two labels and others on and off, move
    /// issues to another team, put them into the trash. Whenever the two are joined, the
    /// first has nothing on it. And no way back leaves anything with labels that its team or
    /// its groups don't allow, in the trash or not.
    #[test]
    fn two_labels_joined_and_parted_again_leave_nothing_behind(
        before in prop::collection::vec(happens(), 0..8),
        labels in (any::<Index>(), any::<Index>()),
        wearers in prop::collection::vec(0..12_usize, 0..4),
        turns in prop::collection::vec(prop::collection::vec(between(), 0..5), 1..5),
    ) {
        let mut walk = Walk::new(false);
        for one in &before {
            walk.happens(one);
        }
        let b = &walk.world.b;
        let all = basics(b).labels;
        let Some(from) = one_of(&all, &labels.0) else {
            return Ok(());
        };
        // One that the first can be joined into, as far as that is easy to tell.
        let fits = |into: &&LabelView| {
            into.id != from.id && (into.team.is_none() || into.team == from.team)
        };
        let others: Vec<&LabelView> = all.iter().filter(fits).collect();
        let Some(into) = one_of(&others, &labels.1) else {
            return Ok(());
        };
        let joined = (from.id, into.id);
        // Something has the first label, so that the join has something to change.
        for at in &wearers {
            let what = What::Issue(walk.world.issue(*at));
            let on = json!({ "add": [joined.0], "remove": [] });
            edit_and_say_yes(b, edit(what, Field::Labels, json!(null), on));
        }
        let at = newest_event(b);
        // The owner has seen what it does.
        let seen = b.store.before_join(joined.0, joined.1).ok();
        let seen = seen.as_ref().map(|seen| seen.mark.as_str());
        let Ok(events) = b.store.join_labels(&owner_ctx(), joined.0, joined.1, seen) else {
            return Ok(());
        };
        let lines = lines_after(b, at);
        prop_assert_eq!(left_on_a_joined_label(b), [""; 0], "{:?}", lines);
        let mut event = events[0];
        let touched = walk.issues_in(&lines);
        for others in &turns {
            for other in others {
                walk.between(other, joined, &touched);
            }
            let b = &walk.world.b;
            let (there, at) = (all_there_is(b), newest_event(b));
            let broken = against_the_rules(b);
            let mut undone = undo(b, event);
            if let Err(CoreError::ChangedSince { changed, shown }) = &undone {
                for one in changed {
                    prop_assert!(one.now != one.back, "{:?}", one);
                    prop_assert!(one.by.is_some() || one.also.is_some(), "{:?}", one);
                }
                prop_assert_eq!(difference(&there, &all_there_is(b)), [""; 0]);
                undone = b.store.undo(&owner_ctx(), event, Some(shown));
            }
            let undone = match undone {
                Ok(undone) => undone,
                Err(
                    why @ (CoreError::Invalid(_) | CoreError::NotFound(_) | CoreError::Held { .. }),
                ) => {
                    prop_assert!(is_in_the_way(b, event, &why.to_string()), "{}", why);
                    prop_assert_eq!(difference(&there, &all_there_is(b)), [""; 0]);
                    prop_assert_eq!(newest_event(b), at);
                    return Ok(());
                }
                Err(other) => panic!("{other:?}"),
            };
            prop_assert_eq!(left_on_a_joined_label(b), [""; 0], "{:?}", undone);
            let more: Vec<String> = against_the_rules(b).difference(&broken).cloned().collect();
            prop_assert_eq!(more, [""; 0], "{:?}", undone);
            let Some(next) = undone.events.first() else {
                return Ok(());
            };
            event = *next;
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
                let check = vec![who("other_kind"), who("owner")];
                [
                    of(Field::WhoChecks, check, true),
                    if about == 2 {
                        of(Field::Name, names.into(), false)
                    } else {
                        of(
                            Field::ProofRules,
                            vec![
                                json!({"*":"agent","chore":"checks","docs":"checks"}),
                                json!({"*":"owner"}),
                            ],
                            true,
                        )
                    },
                ]
            }
        };
        questions_about(&b, &settings, &steps)
    };
    let mut runner = TestRunner::new(worlds(100));
    let found = runner.run(&(0..4_usize, steps), walk);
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

// ---- Several joins that have a label in common ----

#[derive(Clone, Debug)]
enum Turn {
    Undo(usize, bool),
    Restore(usize),
    Wear(bool),
}

/// Follow each original label through the joins that still hold. Check after every turn:
/// the last undo can hide a loss in the middle.
fn joined_walk(b: &Bench, chain: bool, three: bool, turns: &[Turn]) {
    let start = newest_event(b);
    let [a, middle, c, d] = ["A", "B", "C", "D"].map(|name| {
        let new = NewLabel {
            team: Some("TST".into()),
            group: None,
            name: format!("{name} {start}"),
            color: None,
        };
        b.store.add_label_to_team(&owner_ctx(), new).unwrap()
    });
    let mut joins = vec![(a, middle), if chain { (middle, c) } else { (c, middle) }];
    if three {
        joins.push((d, joins[1].1));
    }
    let untouched = [
        (b.issue("One"), vec![a]),
        (b.issue("Several"), vec![a, c, d]),
    ];
    let both = b.issue("Both");
    for (id, labels) in &untouched {
        common::edits::set(b, id, Field::Labels, json!(null), add(json!(labels))).unwrap();
    }
    common::edits::set(
        b,
        &both,
        Field::Labels,
        json!(null),
        add(json!([a, middle])),
    )
    .unwrap();
    let first: Vec<_> = joins
        .iter()
        .map(|&(from, into)| b.store.join_labels(&owner_ctx(), from, into, None).unwrap()[0])
        .collect();
    let mut next = first.clone();
    let mut holds = vec![true; joins.len()];
    let check = |holds: &[bool], when: &str| {
        let became = |mut label| {
            for (&(from, into), &active) in joins.iter().zip(holds) {
                if active && label == from {
                    label = into;
                }
            }
            label
        };
        for (id, labels) in &untouched {
            let expected: BTreeSet<_> = labels.iter().copied().map(became).collect();
            let actual: BTreeSet<_> = row(b, id).labels.into_iter().collect();
            assert_eq!(actual, expected, "{id} {when}, {holds:?}");
        }
        assert!(
            row(b, &both).labels.contains(&became(a)),
            "lost A {when}, {holds:?}"
        );
    };
    for turn in turns {
        match *turn {
            Turn::Restore(n) => {
                let n = n % joins.len();
                if !holds[n] {
                    continue;
                }
                let from = joins[n].0;
                if !basics(b).labels.iter().any(|label| label.id == from) {
                    common::bin::put_back(b, TrashKind::Label, from);
                } else {
                    common::bin::trash(b, TrashKind::Label, from);
                }
            }
            Turn::Wear(on) => {
                // Only B is changed by hand. A must still be there or have a successor.
                if holds[0] || (chain && holds[1]) {
                    continue;
                }
                let to = if on {
                    add(json!([middle]))
                } else {
                    common::edits::remove(json!([middle]))
                };
                common::edits::set(b, &both, Field::Labels, json!(null), to).unwrap();
            }
            Turn::Undo(n, original) => {
                let n = n % joins.len();
                let event = if original && holds[n] {
                    first[n]
                } else {
                    next[n]
                };
                let mut answer = undo(b, event);
                if let Err(CoreError::ChangedSince { shown, .. }) = &answer {
                    answer = b.store.undo(&owner_ctx(), event, Some(shown));
                }
                match answer {
                    Ok(done) => {
                        next[n] = done.events[0];
                        holds[n] = !holds[n];
                    }
                    Err(why) => {
                        assert!(is_in_the_way(b, event, &why.to_string()), "{why}");
                        // If a new join would do, only one that was made later can stand in
                        // the way of doing this one again.
                        let (from, into) = joins[n];
                        let anew = b.store.before_join(from, into);
                        let later = holds[n + 1..].contains(&true);
                        assert!(holds[n] || anew.is_err() || later, "{why}");
                    }
                }
            }
        }
        check(&holds, &format!("after {turn:?}"));
    }
    // Wherever that ended: all of it goes back, is done again in the order in which it was made,
    // and goes back once more. Nothing else stands in the way of that.
    for (&(from, _), &active) in joins.iter().zip(&holds) {
        if active && basics(b).labels.iter().any(|label| label.id == from) {
            common::bin::trash(b, TrashKind::Label, from);
        }
    }
    let turn_around = |event: i64| match undo(b, event) {
        Err(CoreError::ChangedSince { shown, .. }) => {
            b.store.undo(&owner_ctx(), event, Some(&shown))
        }
        other => other,
    };
    while holds.contains(&true) {
        // The last one that was done goes first.
        let (n, _) = (next.iter().enumerate())
            .filter(|(n, _)| holds[*n])
            .max_by_key(|(_, event)| **event)
            .unwrap();
        next[n] = turn_around(next[n]).unwrap().events[0];
        holds[n] = false;
        check(&holds, "on the way back");
    }
    for n in (0..joins.len()).chain((0..joins.len()).rev()) {
        next[n] = turn_around(next[n]).unwrap().events[0];
        holds[n] = !holds[n];
        check(&holds, "at the end");
    }
}

#[test]
fn undoing_joins_after_hand_edits_and_restores() {
    use Turn::*;
    let b = Bench::quick();
    let cases: &[(bool, &[Turn])] = &[
        (
            false,
            &[Undo(1, false), Undo(0, false), Wear(false), Undo(0, false)],
        ),
        (true, &[Restore(1), Restore(1), Restore(1), Undo(0, false)]),
        (false, &[Undo(0, false)]),
    ];
    for &(chain, turns) in cases {
        joined_walk(&b, chain, false, turns);
    }
}

proptest! {
    #![proptest_config(worlds(12))]
    #[test]
    fn joined_walk_in_any_order(
        chain in any::<bool>(), three in any::<bool>(),
        turns in prop::collection::vec(prop_oneof![
            6 => (0..3usize,any::<bool>()).prop_map(|(n,old)| Turn::Undo(n,old)),
            2 => (0..3usize).prop_map(Turn::Restore),
            2 => any::<bool>().prop_map(Turn::Wear),
        ], 5..20),
    ) {
        joined_walk(&Bench::quick(), chain, three, &turns);
    }
}

#[path = "undo_walk/owners.rs"]
mod owners;

#[path = "undo_walk/joins.rs"]
mod joins;

#[test]
fn a_waiting_verdict_and_the_owners_choice_are_independent() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let verify = |id: &str, held, needs_check, chosen: Option<&str>| {
        let issue = b.store.view_issue(id).unwrap();
        let owner = chosen == Some("owner") || needs_check && held;
        assert_eq!(issue.status_kind == "needs_check", needs_check);
        assert_eq!(issue.own_proof_level.as_deref(), chosen);
        assert_eq!(
            issue.proof_level,
            if owner {
                "owner"
            } else {
                chosen.unwrap_or("agent")
            }
        );
        assert_eq!(
            issue.owner_accepts, owner,
            "{id} {held} {needs_check} {chosen:?}"
        );
        assert_eq!(
            row(&b, id)
                .flags
                .contains(&nonlinear_core::Flag::NeedsYourCheck),
            needs_check && owner
        );
    };
    let a = b.agent("agent-a", "one");
    let z = b.agent("agent-b", "two");
    common::seed(&b, "seed", "UPDATE sessions SET external_id = 'shared'");
    // In the last walk the verdict is still undone when its comment is emptied.
    for mut seed in [7_u64, 31, 101, 103] {
        let mut id = b.issue(&format!("Issue {seed}"));
        b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
        b.store.done(&a.ctx(), &id, "Built.").unwrap();
        b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
        b.store.check(&z.ctx(), &id, true, "Seen.").unwrap();
        let mut verdict = newest_event(&b);
        let comment = b.store.view_issue(&id).unwrap().comments.last().unwrap().id;
        verify(&id, true, true, None);
        let (mut held, mut needs_check, mut chosen) = (true, true, false);
        let (mut moved, mut choice) = (None, None);
        // Take the three decisions back and put them back in different orders.
        let mut next = || {
            seed = seed.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1);
            (seed >> 32) as usize
        };
        for _ in 0..12 {
            match next() % 3 {
                0 => {
                    verdict = undo(&b, verdict).unwrap().events[0];
                    held = !held;
                }
                1 => {
                    moved = Some(match moved {
                        Some(event) => undo(&b, event).unwrap().events[0],
                        None => drag(&b, &id, status(&b, "TST", "todo"), None).unwrap()[0],
                    });
                    needs_check = !needs_check;
                }
                _ => {
                    choice = Some(match choice {
                        Some(event) => undo(&b, event).unwrap().events[0],
                        None => {
                            let from = b.store.view_issue(&id).unwrap().own_proof_level;
                            set(&b, &id, Field::ProofLevel, json!(from), json!("owner")).unwrap()[0]
                        }
                    });
                    chosen = !chosen;
                }
            }
            verify(&id, held, needs_check, chosen.then_some("owner"));
        }

        // Fresh moves get no help from the history of the previous move.
        let mut level = chosen.then_some("owner");
        for action in [
            "todo",
            "needs_check",
            "finish",
            "needs_check",
            "OTH",
            "TST",
            "trash",
            "empty",
            "todo",
            "needs_check",
        ] {
            match action {
                "OTH" | "TST" => {
                    let ids = std::slice::from_ref(&id);
                    let moved = b
                        .store
                        .move_to_team(&owner_ctx(), ids, action, &b.shown_all(ids))
                        .unwrap();
                    id = moved.issues[0].to.clone();
                }
                "trash" if !held => continue, // Undo already put it there.
                "trash" => common::bin::trash(&b, TrashKind::Comment, comment),
                "empty" => common::bin::empty(&b, &[(TrashKind::Comment, &comment)]),
                "finish" => {
                    b.store
                        .mark_done(&owner_ctx(), &id, "Finished.", None)
                        .unwrap();
                    needs_check = false;
                }
                kind => {
                    b.store.set_status(&owner_ctx(), &id, kind).unwrap();
                    needs_check = kind == "needs_check";
                    if !needs_check && level == Some("checks") {
                        level = Some("agent");
                    }
                }
            }
            verify(&id, held, needs_check, level);
            let to = [None, Some("agent"), Some("owner"), Some("checks")][next() % 4];
            set(&b, &id, Field::ProofLevel, json!(level), json!(to)).unwrap();
            level = to;
            verify(&id, held, needs_check, level);
        }
    }
}

#[test]
fn the_walk_sees_the_limit_change_and_go_back() {
    let mut walk = Walk::new(false);
    let before = shown(&walk.world.b);
    let old = values(&walk.world.b);
    walk.call(&Call::WaitsForMe(Some(6)));
    let b = &walk.world.b;
    let event = walk.can(&lines_after(b, before.at))[0];
    let now = shown(b);
    assert!(!another(&old, &values(b), false).is_empty());
    assert_ne!(before.parts[&Part::Asks], now.parts[&Part::Asks]);
    all_of_it_is_told(b, &before, &now);
    undo(b, event).unwrap();
    assert!(another(&old, &values(b), false).is_empty());
    assert_eq!(before.parts[&Part::Asks], shown(b).parts[&Part::Asks]);
}
