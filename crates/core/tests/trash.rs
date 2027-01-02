//! The trash: what goes there shows nowhere else, all of it comes back, and what is removed
//! from there is gone from every file of Nonlinear's.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::collections::{BTreeMap, BTreeSet};
use std::fs::{self, File};
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant, SystemTime};

use common::asked::undo_anyway;
use common::bin::{
    attach, copy_folder, empty, files, held, issue, not_found, open, put_back, reads_on, these,
    titles, to_trash, trash, trashed,
};
use common::edits::{
    agent_in, all_there_is, basics, change_it, difference, edit, invalid, new_project,
    nothing_changes, row, set, status,
};
use common::{DAY, MINUTE, create, new_issue, newest_event, question};
use nonlinear_core::testing::{Bench, TestClock, owner_ctx, shown};
use nonlinear_core::{
    Actor, AskView, BeforeTrash, CoreError, Ctx, Field, GoneFile, Had, HeldIssue, Holds, Home,
    ListFilter, NewHandoff, NewLabel, Outcome, ProofFile, PullState, Rows, StandDownCode, Store,
    ToTrash, TrashId, TrashItem, TrashKind, UNKNOWN_KEY, What, restore_into,
};
use rusqlite::trace::{TraceEvent, TraceEventCodes};
use rusqlite::{Connection, OptionalExtension};
use serde_json::{Value, json};
use tempfile::TempDir;
use uuid::Uuid;

fn handoff() -> NewHandoff {
    NewHandoff {
        tried: "This.".into(),
        works: String::new(),
        next: "That.".into(),
        branch: None,
    }
}

// ---- In and out ----

#[test]
fn a_trashed_issue_is_nowhere_but_in_the_trash() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let above = b.issue("Above it");
    let mut new = new_issue("Zebra crossing");
    new.parent = Some(above.clone());
    new.area = Some("Stripes".into());
    new.priority = 1;
    new.touches = vec!["src/zebra.rs".into()];
    let id = create(&b, new);
    let mut new = new_issue("Below it");
    new.parent = Some(id.clone());
    new.touches = vec!["src/zebra.rs".into()];
    let below = create(&b, new);
    let waits = b.issue("Waits for it");
    b.store.relate(&owner_ctx(), &id, "blocks", &waits).unwrap();
    b.store.comment(&owner_ctx(), &id, "A giraffe.").unwrap();
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.ask(&a.ctx(), question(&id)).unwrap();
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    assert_eq!(row(&b, &above).children, (0, 1));
    assert_eq!(row(&b, &below).parent.as_deref(), Some(&*id));
    assert_eq!(b.store.view_issue(&waits).unwrap().blocked_by, [&*id]);

    trash(&b, TrashKind::Issue, &id);
    let page = b.store.rows(Rows::Current { team: None }).unwrap();
    assert!(page.rows.iter().all(|row| row.id != id));
    let page = b.store.rows(Rows::These(vec![id.clone()])).unwrap();
    assert_eq!((page.rows.len(), page.gone), (0, vec![id.clone()]));
    let gone = format!("{id} is in Trash.");
    assert_eq!(not_found(b.store.view_issue(&id)), gone);
    assert_eq!(not_found(b.store.brief(&a.ctx(), &id, None)), gone);
    assert_eq!(not_found(b.store.claim(&a.ctx(), &id, true, &[])), gone);
    assert_eq!(not_found(b.store.comment(&owner_ctx(), &id, "Hm.")), gone);
    assert_eq!(not_found(b.store.history(Some(&id), None, 5)), gone);
    for words in ["zebra", "giraffe", &id] {
        assert_eq!(b.store.search(words, 10).unwrap(), [], "{words}");
    }
    let next = b.store.next(&a.ctx(), None, 10).unwrap();
    assert!(next.iter().all(|item| item.issue.id != id));
    let all = b.store.list_issues(&owner_ctx(), ListFilter::default());
    assert!(all.unwrap().iter().all(|issue| issue.id != id));
    assert_eq!(b.store.areas(None).unwrap(), []);
    assert_eq!(b.store.open_asks().unwrap(), []);
    // Nor on those around it.
    assert_eq!(row(&b, &above).children, (0, 0));
    assert_eq!(row(&b, &below).parent, None);
    assert_eq!(b.store.view_issue(&below).unwrap().parent, None);
    assert_eq!(b.store.view_issue(&waits).unwrap().blocked_by, [""; 0]);
    for id in [&above, &below, &waits] {
        assert_eq!(b.store.view_issue(id).unwrap().links, [], "{id}");
        let brief = b.store.brief(&a.ctx(), id, None).unwrap();
        assert!(!brief.contains("Zebra"), "{brief}");
    }
    let claimed = b.store.claim(&a.ctx(), &below, false, &[]).unwrap();
    assert_eq!(claimed.overlaps, []);
    assert_eq!(titles(&b), ["Zebra crossing"]);
}

#[test]
fn the_trash_says_what_a_person_wants_to_know() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let at = b.store.now();
    let mut new = new_issue("A second layout");
    new.outside = true;
    let id = create(&b, new);
    for content in [&b"one"[..], b"two"] {
        attach(&b, &owner_ctx(), &id, "a.csv", content);
    }
    attach(&b, &owner_ctx(), &id, "b.csv", b"three");
    for text in ["One.", "Two.", "Three."] {
        b.store.comment(&owner_ctx(), &id, text).unwrap();
    }
    let gone_before = b.store.comment(&owner_ctx(), &id, "Four.").unwrap();
    trash(&b, TrashKind::Comment, gone_before);

    let other = b.issue("Another");
    let file = attach(&b, &owner_ctx(), &other, "old.csv", b"1");
    attach(&b, &owner_ctx(), &other, "old.csv", b"2");
    let said = "Never mind, I found it.\n\nIt was in the other folder.";
    let comment = b.store.comment(&a.ctx(), &other, said).unwrap();
    let project = b
        .store
        .add_project(&owner_ctx(), new_project("Browser"))
        .unwrap();
    let done = b.issue("In the project, done");
    for id in [&b.issue("In the project"), &done] {
        set(&b, id, Field::Project, json!(null), json!(project)).unwrap();
        b.store.add_label(&owner_ctx(), id, "Size › Maybe").unwrap();
    }
    b.store.set_status(&owner_ctx(), &done, "done").unwrap();
    let label = basics(&b).labels[0].id;
    let learn = |project| {
        let words = "It needs last year's tools.";
        b.store
            .learn(&a.ctx(), "learned", words, None, project)
            .unwrap()
    };
    let (fact, in_project) = (learn(None), learn(Some(project)));

    let mut wanted = Vec::new();
    let mut put = |kind, id: String, title: &str, fill: &dyn Fn(&mut TrashItem)| {
        b.clock.advance(1000);
        let before = newest_event(&b);
        b.store.trash(&owner_ctx(), kind, &id).unwrap();
        let mut item = TrashItem {
            restore_with: None,
            kind,
            id,
            title: title.into(),
            by: "owner".into(),
            at: b.store.now(),
            // What went along has its lines after that.
            event: before + 1,
            holds: Holds::default(),
            shared_projects: vec![],
            on: None,
            author: None,
            fact: None,
            project: None,
            outside: false,
            copy_with: Vec::new(),
        };
        fill(&mut item);
        wanted.insert(0, item);
    };
    put(TrashKind::Issue, id.clone(), "A second layout", &|item| {
        item.author = Some("owner".into());
        item.holds.files = 2;
        item.holds.comments = 3;
        item.outside = true;
    });
    put(TrashKind::File, file.to_string(), "old.csv", &|item| {
        item.author = Some("owner".into());
        item.holds.versions = 2;
        item.on = Some(other.clone());
    });
    let shown = "Never mind, I found it. It was in the other folder.";
    put(TrashKind::Comment, comment.to_string(), shown, &|item| {
        item.on = Some(other.clone());
        item.author = Some("agent-a".into());
    });
    put(
        TrashKind::Label,
        label.to_string(),
        "Size › Maybe",
        &|item| {
            // Those that show: the project goes there with its issues below.
            item.holds.open_issues = 0;
        },
    );
    let words = "It needs last year's tools.";
    put(TrashKind::Fact, fact.to_string(), words, &|item| {
        item.author = Some("agent-a".into());
        item.fact = Some("learned".into());
    });
    put(TrashKind::Fact, in_project.to_string(), words, &|item| {
        item.author = Some("agent-a".into());
        item.fact = Some("learned".into());
        item.project = Some("Browser".into());
    });
    put(
        TrashKind::Project,
        project.to_string(),
        "Browser",
        &|item| {
            item.holds.open_issues = 1;
            item.holds.finished_issues = 1;
        },
    );
    let items = trashed(&b);
    // The one that went first is on an issue that is there too, and keeps its own row.
    let first = items.last().unwrap();
    assert_eq!((&*first.title, first.at), ("Four.", at));
    assert_eq!(first.on.as_deref(), Some(&*id));
    assert_eq!(items[..items.len() - 1], wanted[..]);

    // A label counts what it is on, as long as that shows.
    put_back(&b, TrashKind::Project, project);
    let label = trashed(&b)
        .into_iter()
        .find(|one| one.kind == TrashKind::Label);
    let holds = label.unwrap().holds;
    assert_eq!((holds.open_issues, holds.finished_issues), (1, 1));
}

fn template(b: &Bench, name: &str) -> i64 {
    b.store
        .save_template(
            &owner_ctx(),
            None,
            &nonlinear_wire::IssueTemplate {
                team: Some("TST".into()),
                name: name.into(),
                ..Default::default()
            },
        )
        .unwrap()
        .id
}

fn initiative(b: &Bench, project: i64) -> i64 {
    b.store
        .save_initiative(
            &owner_ctx(),
            None,
            &nonlinear_wire::Initiative {
                id: 0,
                name: "Goal".into(),
                goal: String::new(),
                parent: None,
                projects: vec![project],
            },
        )
        .unwrap();
    b.store
        .roadmap(nonlinear_core::Actor::Owner)
        .unwrap()
        .initiatives[0]
        .id
}

#[test]
fn putting_back_restores_every_link() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let a = b.agent("agent-a", "one");
    let project = b
        .store
        .add_project(&owner_ctx(), new_project("Win"))
        .unwrap();
    let (above, waits) = (b.issue("Above it"), b.issue("Waits for it"));
    let mut new = new_issue("An issue");
    new.parent = Some(above.clone());
    new.project = Some(project);
    new.labels = vec!["Size › Big".into(), "Red".into()];
    new.done_means = vec!["It works.".into()];
    let id = create(&b, new);
    let mut new = new_issue("Below it");
    new.parent = Some(id.clone());
    create(&b, new);
    for (from, how, to) in [
        (&id, "blocks", &waits),
        (&above, "related", &id),
        (&id, "duplicate", &above),
    ] {
        b.store.relate(&owner_ctx(), from, how, to).unwrap();
    }
    let file = attach(&b, &owner_ctx(), &id, "a.csv", b"1");
    let proof = ProofFile {
        id: file,
        version: Some(1),
    };
    b.store
        .prove(&owner_ctx(), &id, Some(1), "Look.", Some(proof))
        .unwrap();
    let link = b
        .store
        .add_link(&owner_ctx(), &id, "https://example.org", "More")
        .unwrap();
    let comment = b.store.comment(&owner_ctx(), &id, "Hm.").unwrap();
    set(
        &b,
        &id,
        Field::Owners,
        json!(null),
        json!({ "add": ["agent-a", "owner"] }),
    )
    .unwrap();
    let fact = b
        .store
        .learn(&owner_ctx(), "rule", "Be kind.", None, Some(project))
        .unwrap();
    let label = basics(&b).labels[0].id;
    // A chat with a model is in no team, and goes and comes back like the rest.
    let chat = b.store.chat_new(&owner_ctx(), &a_chat()).unwrap();
    let (canvas, note) = common::bin::annotated(&b, &id);
    b.store.chat_say(&owner_ctx(), chat, "Hello?", &[]).unwrap();
    let message = common::bin::room_message(&b, "Hello?");
    let page = b
        .store
        .new_page(
            &owner_ctx(),
            &nonlinear_wire::NewPage {
                project: Some(project),
                name: "Overview".into(),
                ..Default::default()
            },
        )
        .unwrap();
    b.store
        .new_page(
            &owner_ctx(),
            &nonlinear_wire::NewPage {
                parent: Some(page),
                name: "Details".into(),
                text: "See [[Overview]]".into(),
                ..Default::default()
            },
        )
        .unwrap();
    let plain = common::plain_look();
    let look = b.store.save_look(&owner_ctx(), "Mine", &plain).unwrap();
    let font = common::own_font(&b);
    let (_dir, folder) = common::bin::pick_docs_folder(&b);
    let docs = b
        .store
        .add_docs_folder(&owner_ctx(), &folder, Some(project), false, false)
        .unwrap();
    let form = template(&b, "Bug");
    let initiative = initiative(&b, project);
    let milestone = nonlinear_wire::MilestoneForm {
        project,
        name: "Doors open".into(),
        ..Default::default()
    };
    let milestone = b
        .store
        .save_milestone(&owner_ctx(), None, &milestone, None)
        .unwrap();
    let rule = b
        .store
        .save_automation(
            &owner_ctx(),
            None,
            &common::edited::automation("Alert"),
            None,
        )
        .unwrap();
    let follow = common::edited::house_rule(&b, "Say what you didn’t test").id;
    let (saved, field) = view_and_field(&b);
    let there = |b: &Bench| {
        let mut all = all_there_is(b);
        // Which agents are where is in there too.
        all["views"] = json!([&above, &id, &waits].map(|id| b.store.view_issue(id).unwrap()));
        for view in all["views"].as_array_mut().unwrap() {
            view["updated_at"].take();
        }
        all["basics"] = json!(b.store.basics(nonlinear_core::CopyKind::Test).unwrap());
        all["basics"]["at"].take();
        // Whoever comes back out of retirement has to sign on again.
        for one in all["basics"]["crew"].as_array_mut().unwrap() {
            one["on_shift"].take();
        }
        all
    };
    let status = b
        .store
        .add_status(&owner_ctx(), "TST", "Later", "todo")
        .unwrap();
    let before = there(&b);
    let mut kinds = Vec::new();
    for (kind, one) in [
        (TrashKind::Issue, id.clone()),
        (TrashKind::File, file.to_string()),
        (TrashKind::Link, link.to_string()),
        (TrashKind::Comment, comment.to_string()),
        (TrashKind::Fact, fact.to_string()),
        (TrashKind::Status, status.to_string()),
        (TrashKind::Label, label.to_string()),
        (TrashKind::Project, project.to_string()),
        (TrashKind::Team, "TST".into()),
        (TrashKind::Team, "oth".into()),
        (TrashKind::Page, page.to_string()),
        (TrashKind::DocsFolder, docs.to_string()),
        (TrashKind::Chat, chat.to_string()),
        (TrashKind::Message, message),
        (TrashKind::Canvas, canvas.to_string()),
        (TrashKind::Note, note.to_string()),
        (TrashKind::Look, look.to_string()),
        (TrashKind::Font, font.to_string()),
        (TrashKind::Initiative, initiative.to_string()),
        (TrashKind::Template, form.to_string()),
        (TrashKind::Automation, rule.id.to_string()),
        (TrashKind::HouseRule, follow.to_string()),
        (TrashKind::Milestone, milestone.id.to_string()),
        (TrashKind::View, saved.to_string()),
        (TrashKind::OwnField, field.to_string()),
        (TrashKind::Crew, a.id.to_string()),
    ] {
        kinds.push(kind);
        // Nothing of the owner that it is comes back, so that is taken away first.
        if kind == TrashKind::Crew {
            set(
                &b,
                &id,
                Field::Owners,
                json!(null),
                json!({ "remove": ["agent-a"] }),
            )
            .unwrap();
        }
        let before = match kind {
            TrashKind::Crew => there(&b),
            _ => before.clone(),
        };
        if kind == TrashKind::Project || (kind == TrashKind::Team && one == "TST") {
            let folder = b.store.docs_folders(&owner_ctx()).unwrap().remove(0);
            b.store
                .add_docs_folder(&owner_ctx(), &folder, Some(project), true, false)
                .unwrap();
        }
        trash(&b, kind, &one);
        assert_ne!(
            difference(&before, &all_and(&b, &before)),
            [""; 0],
            "{kind:?}"
        );
        put_back(&b, kind, &one);
        assert_eq!(difference(&before, &there(&b)), [""; 0], "{kind:?}");
        // The same by taking it back, and there again.
        b.store.trash(&owner_ctx(), kind, &one).unwrap();
        let event = newest_that_goes_back(&b);
        let undone = b.store.undo(&owner_ctx(), event, None).unwrap();
        assert!(undone.message.ends_with('.'), "{}", undone.message);
        assert_eq!(difference(&before, &there(&b)), [""; 0], "{kind:?}");
        b.store.undo(&owner_ctx(), undone.events[0], None).unwrap();
        put_back(&b, kind, &one);
        assert_eq!(difference(&before, &there(&b)), [""; 0], "{kind:?}");
    }
    assert_eq!(trashed(&b), []);
    assert!(TrashKind::ALL.iter().all(|kind| kinds.contains(kind)));
}

fn view_and_field(b: &Bench) -> (i64, i64) {
    let team = basics(b)
        .teams
        .iter()
        .find(|t| t.prefix == "TST")
        .unwrap()
        .id;
    let (view, _) = b
        .store
        .save_view(
            &owner_ctx(),
            nonlinear_wire::SavedView {
                id: 0,
                revision: 0,
                name: "Open".into(),
                icon: "list".into(),
                view: json!({"v":2,"filter":[]}),
                table: json!({}),
                team: Some(team),
                project: None,
            },
        )
        .unwrap();
    let (field, _) = b
        .store
        .save_field(
            &owner_ctx(),
            nonlinear_wire::OwnField {
                id: 0,
                revision: 0,
                name: "Size".into(),
                kind: nonlinear_wire::FieldKind::Text,
                team: Some("TST".into()),
                agents_may_set: false,
                position: 1,
                choices: vec![],
            },
        )
        .unwrap();
    (view, field)
}

/// Only what is stored, for something that can't be looked at right now.
fn all_and(b: &Bench, before: &Value) -> Value {
    let mut all = all_there_is(b);
    all["views"] = before["views"].clone();
    all["basics"] = before["basics"].clone();
    all
}

/// The number of the newest event that can be taken back.
fn newest_that_goes_back(b: &Bench) -> i64 {
    let lines = b.store.history(None, None, 100).unwrap();
    lines.iter().find(|line| line.can_undo).unwrap().event
}

#[test]
fn trashing_an_issue_somebody_has_is_refused_until_the_claim_ends() {
    let b = Bench::quick();
    let (a, c) = (b.agent("agent-a", "one"), b.agent("agent-c", "two"));
    let ids = [b.issue("One"), b.issue("Two"), b.issue("Free")];
    b.store.claim(&a.ctx(), &ids[0], false, &[]).unwrap();
    b.store
        .set_status(&owner_ctx(), &ids[1], "needs_check")
        .unwrap();
    b.store.claim(&c.ctx(), &ids[1], false, &[]).unwrap();
    let has = |id: &str, title: &str, crew: &str, check| HeldIssue {
        id: id.into(),
        title: title.into(),
        outside: false,
        crew: crew.into(),
        check,
        since: b.shown(id).unwrap().since,
    };
    let e = nothing_changes(&b, &owner_ctx(), |ctx| {
        b.store.trash(ctx, TrashKind::Issue, &ids[0])
    });
    let (words, held_by) = held::<()>(Err(e));
    assert_eq!(
        words,
        "TST-1 can't be moved to Trash right now: agent-a has TST-1. Wait until the work is done, \
         or end \
         that claim first. Nothing was changed."
    );
    assert_eq!(held_by, [has("TST-1", "One", "agent-a", false)]);
    // Several at once: all or none, and everybody is named.
    let all: Vec<TrashId> = ids
        .iter()
        .map(|id| TrashId {
            kind: TrashKind::Issue,
            id: id.clone(),
        })
        .collect();
    let e = nothing_changes(&b, &owner_ctx(), |ctx| {
        b.store.trash_all(ctx, &to_trash(&all))
    });
    let (words, held_by) = held::<()>(Err(e));
    assert_eq!(
        words,
        "TST-1, TST-2 can't be moved to Trash right now: agent-a has TST-1, agent-c checks TST-2. Wait \
         until they are done, or end their claims first. Nothing was changed."
    );
    let both = [
        has("TST-1", "One", "agent-a", false),
        has("TST-2", "Two", "agent-c", true),
    ];
    assert_eq!(held_by, both);
    // The question before it says the same.
    let before = b.store.before_trash(TrashKind::Issue, "tst-1").unwrap();
    assert_eq!((&*before.id, before.held), ("TST-1", both[..1].to_vec()));

    b.store
        .end_claim(&owner_ctx(), &ids[0], None, b.shown(&ids[0]).as_ref())
        .unwrap();
    b.store.unclaim(&c.ctx(), &ids[1], None).unwrap();
    let events = b.store.trash_all(&owner_ctx(), &to_trash(&all)).unwrap();
    assert_eq!((events.len(), trashed(&b).len()), (3, 3));
    // And all of them come back as one.
    let undone = b.store.undo(&owner_ctx(), events[1], None).unwrap();
    assert_eq!(
        undone.message,
        "TST-3 is back. TST-2 is back. TST-1 is back."
    );
    assert_eq!(trashed(&b), []);
}

/// A name isn't enough. The same agent can have let go and taken the issue again since the
/// question was shown, and that is a claim that the owner never saw.
#[test]
fn the_trash_ends_only_the_claim_that_was_shown() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("One");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    // What the question shows is what the card shows.
    let before = b.store.before_trash(TrashKind::Issue, &id).unwrap();
    let who = |held: &[HeldIssue]| Had {
        crew: held[0].crew.clone(),
        since: held[0].since,
    };
    let shown = who(&before.held);
    assert_eq!(b.shown(&id), Some(shown.clone()));
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    b.clock.advance(1000);
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let with = |had: &Had| {
        [ToTrash {
            kind: TrashKind::Issue,
            id: id.clone(),
            had: Default::default(),
            held_by: Some(had.clone()),
        }]
    };
    let these = with(&shown);
    let e = nothing_changes(&b, &owner_ctx(), |ctx| b.store.trash_all(ctx, &these));
    let (_, held) = held::<()>(Err(e));
    let now = who(&held);
    assert_eq!(
        (now.crew.as_str(), b.shown(&id)),
        ("agent-a", Some(now.clone()))
    );
    assert_ne!(now.since, shown.since);
    // With the claim that is there now, as the refusal shows it, the issue goes.
    b.store.trash_all(&owner_ctx(), &with(&now)).unwrap();
    assert_eq!(trashed(&b).len(), 1);
}

/// The owner was shown who has which of them, and said yes to exactly that.
#[test]
fn issues_that_somebody_has_go_once_the_owner_knows_who() {
    let b = Bench::quick();
    let (a, c) = (b.agent("agent-a", "one"), b.agent("agent-c", "two"));
    let ids = [b.issue("One"), b.issue("Two"), b.issue("Free")];
    b.store.claim(&a.ctx(), &ids[0], false, &[]).unwrap();
    b.store.comment(&a.ctx(), &ids[0], "Half of it.").unwrap();
    // Nobody speaks of this one.
    let stays = b.issue("It stays");
    b.store.claim(&a.ctx(), &stays, false, &[]).unwrap();
    let to_check = || b.store.set_status(&owner_ctx(), &ids[1], "needs_check");
    to_check().unwrap();
    b.store.claim(&c.ctx(), &ids[1], false, &[]).unwrap();
    let with = |names: [Option<&str>; 3]| -> Vec<ToTrash> {
        // By the name that is given, and from when on somebody has it.
        let one = |(id, name): (&String, &Option<&str>)| ToTrash {
            kind: TrashKind::Issue,
            id: id.clone(),
            had: Default::default(),
            held_by: name.map(|name| Had {
                crew: name.into(),
                since: b.shown(id).map_or(0, |had| had.since),
            }),
        };
        ids.iter().zip(&names).map(one).collect()
    };
    let refused = |names| {
        let these = with(names);
        let e = nothing_changes(&b, &owner_ctx(), |ctx| b.store.trash_all(ctx, &these));
        let (words, held) = held::<()>(Err(e));
        let who: Vec<_> = held
            .iter()
            .map(|one| format!("{}: {}", one.id, one.crew))
            .collect();
        (words, who.join(", "))
    };
    // One name is missing, or somebody else has it by now.
    let (words, who) = refused([Some("agent-a"), None, None]);
    assert_eq!(who, "TST-2: agent-c");
    assert_eq!(
        words,
        "TST-2 can't be moved to Trash right now: agent-c checks TST-2. Wait until the work is done, or \
         end that claim first. Nothing was changed."
    );
    let (_, who) = refused([Some("agent-c"), Some("agent-c"), None]);
    assert_eq!(who, "TST-1: agent-a");
    let (_, who) = refused([None, None, Some("agent-a")]);
    assert_eq!(who, "TST-1: agent-a, TST-2: agent-c");

    let before = all_there_is(&b);
    // Nobody has the third one any more, and that is fine.
    let names = [Some("agent-a"), Some("agent-c"), Some("agent-a")];
    let events = b.store.trash_all(&owner_ctx(), &with(names)).unwrap();
    assert_eq!(trashed(&b).len(), 3);
    // They hear of it at the next step, whatever that is.
    let stands_down = |result: Result<i64, CoreError>, why: &str| match result {
        Err(CoreError::StandDown {
            code: StandDownCode::ClaimEnded,
            message,
            ..
        }) => {
            assert_eq!(message, why);
        }
        other => panic!("{other:?}"),
    };
    let ended = |id: &str| {
        format!(
            "Your claim on {id} ended less than a minute ago: the owner moved it to Trash. Stop \
             working on it."
        )
    };
    stands_down(
        b.store.comment(&a.ctx(), &ids[0], "The rest."),
        &ended("TST-1"),
    );
    stands_down(
        b.store.comment(&c.ctx(), &ids[1], "Looks good."),
        &ended("TST-2"),
    );
    // Somebody who never had it only hears where it is.
    let other = b.store.comment(&c.ctx(), &ids[0], "Hm.").unwrap_err();
    assert_eq!(other.to_string(), "TST-1 is in Trash.");

    // The issues come back as they were, and nobody has them.
    let undone = b.store.undo(&owner_ctx(), events[0], None).unwrap();
    assert_eq!(
        undone.message,
        "TST-3 is back. TST-1 is back in In progress. Nobody is working on it now: agent-a had \
         it before. TST-2 is back in Needs a check. Nobody is working on it now: agent-c had it \
         before."
    );
    let had: Vec<_> = undone
        .had
        .iter()
        .map(|had| (&*had.issue, &*had.crew))
        .collect();
    assert_eq!(had, [("TST-1", "agent-a"), ("TST-2", "agent-c")]);
    assert_eq!(difference(&before, &all_there_is(&b)), Vec::<String>::new());
    // Exactly these claims ended, and each left a handoff. A check has no work to hand on.
    assert_eq!(
        b.store.view_issue(&stays).unwrap().claim.unwrap().crew,
        "agent-a"
    );
    assert_eq!(b.store.view_issue(&stays).unwrap().handoffs, []);
    for (id, tried) in [(&ids[0], "Half of it."), (&ids[1], "")] {
        let handoffs = b.store.view_issue(id).unwrap().handoffs;
        let [handoff] = handoffs.as_slice() else {
            panic!("{handoffs:?}")
        };
        assert_eq!((&*handoff.tried, handoff.automatic), (tried, true));
        let why = "The owner moved it to Trash.";
        assert_eq!(handoff.reason.as_deref(), Some(why));
    }
    stands_down(
        b.store.done(&a.ctx(), &ids[0], "Done.").map(|_| 0),
        "Your claim on TST-1 ended less than a minute ago: the owner moved it to Trash. The issue \
         is unclaimed. If \
         you're still working on it, claim it again first.",
    );

    // Taking that back again needs no names. Somebody who has one of them by now stands in
    // the question.
    b.store.claim(&c.ctx(), &ids[0], false, &[]).unwrap();
    let back = undone.events[0];
    let e = nothing_changes(&b, &owner_ctx(), |ctx| b.store.undo(ctx, back, None));
    let also = "agent-c works on TST-1 by now, and that would end.";
    assert!(e.to_string().contains(also), "{e}");
    let undone = undo_anyway(&b, back).unwrap();
    assert_eq!(undone.had, []);
    assert_eq!(
        undone.message,
        "TST-1 is in Trash again. TST-2 is in Trash again. TST-3 is in Trash again. \
         The claim of agent-c on TST-1 ended."
    );
    assert_eq!(trashed(&b).len(), 3);
    stands_down(b.store.comment(&c.ctx(), &ids[0], "More."), &ended("TST-1"));
}

/// Whatever it does next, it hears that the issue isn't its own any more, and why.
#[test]
fn an_agent_hears_at_its_next_step_that_its_issue_went_into_the_trash() {
    let b = Bench::quick();
    let (a, z) = (b.agent("agent-a", "one"), b.agent("agent-z", "two"));
    let (id, free) = (b.issue("Its own"), b.issue("Another one"));
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.ask(&a.ctx(), question(&id)).unwrap();
    let (sha, _) = b.store.save_blob(&a.ctx(), &b"A picture"[..]).unwrap();
    let old = ToTrash {
        kind: TrashKind::Issue,
        id: id.clone(),
        had: Default::default(),
        held_by: b.shown(&id),
    };
    // It has another name than the one that the owner was shown.
    b.store.rename_crew(&owner_ctx(), a.id, "agent-b").unwrap();
    let e = nothing_changes(&b, &owner_ctx(), |ctx| {
        b.store.trash_all(ctx, std::slice::from_ref(&old))
    });
    assert_eq!(held::<()>(Err(e)).1[0].crew, "agent-b");
    trash(&b, TrashKind::Issue, &id);
    let lines = b.store.history(None, None, 9).unwrap();
    let why = Some("The issue moved to Trash".to_owned());
    assert!(lines.iter().any(|line| line.after == why), "{lines:?}");

    b.clock.advance(3 * MINUTE);
    let ctx = &a.ctx();
    let title = edit(
        What::Issue(id.clone()),
        Field::Title,
        json!("Its own"),
        json!("New"),
    );
    let refused = [
        ("comment", b.store.comment(ctx, &id, "Hm.").map(drop)),
        ("claim", b.store.claim(ctx, &id, false, &[]).map(drop)),
        ("unclaim", b.store.unclaim(ctx, &id, None)),
        ("ask", b.store.ask(ctx, question(&id)).map(drop)),
        (
            "report_answer",
            b.store.report_answer(ctx, &id, Some("Yes.")).map(drop),
        ),
        (
            "its number",
            b.store.report_answer(ctx, "1", Some("Yes.")).map(drop),
        ),
        ("resolve", b.store.resolve(ctx, &id, "Done.").map(drop)),
        ("prove", b.store.prove(ctx, &id, None, "It works.", None)),
        ("handoff", b.store.handoff(ctx, &id, handoff())),
        ("stuck", b.store.stuck(ctx, &id, Some("Hm.")).map(drop)),
        ("done", b.store.done(ctx, &id, "Done.").map(drop)),
        ("check", b.store.check(ctx, &id, true, "Good.").map(drop)),
        ("attach", b.store.attach(ctx, &id, "a.png", &sha).map(drop)),
        ("add_label", b.store.add_label(ctx, &id, "bug")),
        (
            "relate",
            b.store.relate(ctx, &free, "blocks", &id).map(drop),
        ),
        ("edit", b.store.edit(ctx, &[title]).map(drop)),
    ];
    for (call, refused) in refused {
        match refused {
            Err(CoreError::StandDown {
                code,
                message,
                detail,
            }) => {
                assert_eq!(code, StandDownCode::ClaimEnded, "{call}");
                assert_eq!(
                    message,
                    "Your claim on TST-1 ended 3 minutes ago: the owner moved it to Trash. Stop \
                     working on it.",
                    "{call}"
                );
                assert_eq!(detail["reason"], "trash", "{call}");
            }
            other => panic!("{call}: {other:?}"),
        }
    }
    let e = b.store.comment(&z.ctx(), &id, "Hm.").unwrap_err();
    assert_eq!(e.to_string(), "TST-1 is in Trash.");
}

/// Both at once: the issue goes, and so does who had it.
#[test]
fn an_issue_goes_together_with_whoever_has_it() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let (id, other) = (b.issue("It goes"), b.issue("It stays"));
    for id in [&id, &other] {
        b.store.claim(&a.ctx(), id, false, &[]).unwrap();
    }
    let both = [
        ToTrash {
            kind: TrashKind::Issue,
            id: id.clone(),
            had: Default::default(),
            held_by: b.shown(&id),
        },
        common::bin::seen(
            &b,
            TrashId {
                kind: TrashKind::Crew,
                id: a.id.to_string(),
            },
        ),
    ];
    let events = b.store.trash_all(&owner_ctx(), &both).unwrap();
    let undone = b.store.undo(&owner_ctx(), events[0], None).unwrap();
    assert_eq!(
        undone.message,
        "\"agent-a\" is back in the crew. Its key is a new one, and what it had stays where it \
         went. TST-1 is back in In progress. Nobody is working on it now: agent-a had it before."
    );
    let is = |id: &str| b.store.view_issue(id).unwrap().status;
    assert_eq!([is(&id), is(&other)], ["In progress", "To do"]);
}

/// Whoever retires somebody has read which of their work ends by that. What came since stops it.
#[test]
fn whoever_took_another_issue_since_isnt_retired() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let (first, second) = (b.issue("Was shown"), b.issue("Came since"));
    b.store.claim(&a.ctx(), &first, false, &[]).unwrap();
    let shown = common::bin::seen(
        &b,
        TrashId {
            kind: TrashKind::Crew,
            id: a.id.to_string(),
        },
    );
    b.store.claim(&a.ctx(), &second, false, &[]).unwrap();
    let e = nothing_changes(&b, &owner_ctx(), |ctx| {
        b.store.trash_all(ctx, std::slice::from_ref(&shown))
    });
    let (message, held) = held::<()>(Err(e));
    assert_eq!(
        message,
        "\"agent-a\" wasn't retired, because its work has changed since you looked. It has TST-2 \
         now. Look at what it has, then retire it."
    );
    assert_eq!(held[0].id, second);
}

/// A stale window must not end even the same agent's next claim.
#[test]
fn a_project_or_a_team_takes_only_the_claims_the_owner_saw() {
    let mut b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let project = b
        .store
        .add_project(&owner_ctx(), new_project("Win"))
        .unwrap();
    let mut new = new_issue("In it");
    new.project = Some(project);
    let id = create(&b, new);
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    for (kind, it) in [
        (TrashKind::Project, project.to_string()),
        (TrashKind::Team, "TST".into()),
    ] {
        let one = |kind, id: &str| ToTrash {
            kind,
            id: id.into(),
            had: Default::default(),
            held_by: b.shown(id),
        };
        for these in [
            vec![one(kind, &it)],
            vec![one(kind, &it), one(TrashKind::Issue, &id)],
        ] {
            let e = nothing_changes(&b, &owner_ctx(), |ctx| b.store.trash_all(ctx, &these));
            assert_eq!(held::<()>(Err(e)).1[0].id, id);
        }
        let shown = || {
            common::bin::seen(
                &b,
                TrashId {
                    kind,
                    id: it.clone(),
                },
            )
        };
        let stale = shown();
        b.store.unclaim(&a.ctx(), &id, None).unwrap();
        b.clock.advance(1000);
        b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
        assert!(b.store.trash_all(&owner_ctx(), &[stale]).is_err());
        assert!(b.shown(&id).is_some());
        let events = b.store.trash_all(&owner_ctx(), &[shown()]).unwrap();
        b = common::bin::restart(b);
        let back = b.store.undo(&owner_ctx(), events[0], None).unwrap();
        let again = b.store.undo(&owner_ctx(), back.events[0], None).unwrap();
        assert!(b.store.view_issue(&id).is_err());
        b.store.undo(&owner_ctx(), again.events[0], None).unwrap();
        assert!(b.shown(&id).is_none());
        assert_eq!(b.store.view_issue(&id).unwrap().status, "In progress");
        b.store.set_status(&owner_ctx(), &id, "todo").unwrap();
        b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
        b.store.unclaim(&a.ctx(), &id, None).unwrap();
        trash(&b, kind, &it);
        let back = b.store.put_all_back(&owner_ctx(), &these(&[(kind, &it)]));
        let back = back.unwrap().events[0];
        b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
        // Nobody saw a claim before this undo, so it says whose it is.
        let (words, _) = held(b.store.undo(&owner_ctx(), back, None));
        assert!(words.contains("agent-a has "), "{words}");
    }
}

/// Else an open window goes on warning of files that nobody else works on any more.
#[test]
fn whoever_shared_files_with_a_project_hears_that_it_went() {
    let b = Bench::quick();
    let project = b
        .store
        .add_project(&owner_ctx(), new_project("Win"))
        .unwrap();
    let claimed = |agent: &str, project| {
        let mut new = new_issue(agent);
        (new.project, new.touches) = (project, vec!["src/a.rs".into()]);
        let id = create(&b, new);
        let agent = b.agent(agent, "one");
        b.store.claim(&agent.ctx(), &id, false, &[]).unwrap();
        id
    };
    claimed("agent-a", Some(project));
    let stays = claimed("agent-b", None);
    let at = newest_event(&b);
    let one = TrashId {
        kind: TrashKind::Project,
        id: project.to_string(),
    };
    let seen = common::bin::seen(&b, one);
    b.store.trash_all(&owner_ctx(), &[seen]).unwrap();
    let told = b.store.changes_since(at).unwrap();
    assert!(told.issues.contains(&stays), "{told:?}");
}

#[test]
fn a_project_takes_what_is_in_it_along() {
    let b = Bench::quick();
    let (a, c) = (b.agent("agent-a", "one"), b.agent("agent-c", "one"));
    let project = b
        .store
        .add_project(&owner_ctx(), new_project("Look and feel"))
        .unwrap();
    let ids: Vec<String> = (0..3).map(|n| b.issue(&format!("Issue {n}"))).collect();
    let outside = b.issue("Not in it");
    for id in &ids {
        set(&b, id, Field::Project, json!(null), json!(project)).unwrap();
    }
    attach(&b, &owner_ctx(), &ids[0], "a.csv", b"1");
    b.store.comment(&owner_ctx(), &ids[0], "Umbrella.").unwrap();
    b.store.set_status(&owner_ctx(), &ids[2], "done").unwrap();
    for (kind, text) in [("decision", "Blue umbrella."), ("rule", "No umbrella.")] {
        b.store
            .learn(&owner_ctx(), kind, text, None, Some(project))
            .unwrap();
    }
    // This one is there already, and stays by itself.
    let mut before_it = new_issue("Went before");
    before_it.project = Some(project);
    let before_it = create(&b, before_it);
    trash(&b, TrashKind::Issue, &before_it);
    b.clock.advance(1000);

    b.store.claim(&a.ctx(), &ids[0], false, &[]).unwrap();
    b.store.claim(&c.ctx(), &ids[1], false, &[]).unwrap();
    let e = nothing_changes(&b, &owner_ctx(), |ctx| {
        b.store.trash(ctx, TrashKind::Project, &project.to_string())
    });
    let (words, who) = held::<()>(Err(e));
    assert_eq!(
        words,
        "The claims have changed. Review who is working on each issue and try again."
    );
    let before = b
        .store
        .before_trash(TrashKind::Project, &project.to_string())
        .unwrap();
    assert_eq!(
        before,
        BeforeTrash {
            kind: TrashKind::Project,
            id: project.to_string(),
            title: "Look and feel".into(),
            holds: Holds {
                open_issues: 2,
                finished_issues: 1,
                files: 1,
                comments: 1,
                facts: 2,
                ..Holds::default()
            },
            held: who,
            nowhere: Vec::new(),
            decisions: Vec::new(),
            answer_on: None,
            copy_with: Vec::new(),
        }
    );
    for agent in [&a, &c] {
        b.store.sign_off(&agent.ctx()).unwrap();
    }
    let there = all_there_is(&b);
    let at = newest_event(&b);
    trash(&b, TrashKind::Project, project);
    // One change, whatever was in it.
    let lines = b.store.history(None, None, 100).unwrap();
    let new = lines.iter().filter(|line| line.event > at);
    let new: Vec<_> = new.map(|line| (&*line.what, line.can_undo)).collect();
    let went = ("issue.trash", false);
    assert_eq!(new, [went, went, went, ("project.trash", true)]);
    assert_eq!(titles(&b), ["Look and feel", "Went before"]);
    assert_eq!(trashed(&b)[0].holds, before.holds);
    assert_eq!(basics(&b).projects, []);
    assert_eq!(b.store.search("umbrella", 10).unwrap(), []);
    let page = b.store.rows(Rows::Current { team: None }).unwrap();
    let left: Vec<_> = page.rows.iter().map(|row| &*row.id).collect();
    assert_eq!(left, [&*outside]);

    // One of its issues can't come back alone, and neither can the one that went before.
    let alone = |id: &str| invalid(b.store.put_back(&owner_ctx(), TrashKind::Issue, id));
    assert_eq!(
        alone(&ids[0]),
        "TST-1 moved to Trash with the project \"Look and feel\". Restore that item to restore \
         everything that went with it."
    );
    assert_eq!(
        alone(&before_it),
        "The project \"Look and feel\" is in Trash. Restore it before restoring TST-5."
    );
    put_back(&b, TrashKind::Project, project);
    assert_eq!(difference(&there, &all_there_is(&b)), [""; 0]);
    assert_eq!(titles(&b), ["Went before"]);
    assert_eq!(b.store.search("umbrella", 10).unwrap().len(), 3);
    let restored = newest_that_goes_back(&b);
    b.store
        .new_page(
            &owner_ctx(),
            &nonlinear_wire::NewPage {
                project: Some(project),
                name: "Later".into(),
                ..Default::default()
            },
        )
        .unwrap();
    assert!(matches!(
        b.store.undo(&owner_ctx(), restored, None),
        Err(CoreError::ChangedSince { .. })
    ));
}

#[test]
fn a_team_takes_everything_in_it_along() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let only = agent_in(&b, "agent-only", &["OTH"]);
    agent_in(&b, "agent-both", &["OTH", "TST"]);
    b.agent("agent-any", "one");
    let mut new = new_issue("Theirs");
    new.team = Some("OTH".into());
    new.labels = vec!["Red".into()];
    let theirs = create(&b, new);
    let ours = b.issue("Ours");
    let mut project = new_project("Their project");
    project.team = "OTH".into();
    let project = b.store.add_project(&owner_ctx(), project).unwrap();
    b.store
        .learn(&owner_ctx(), "rule", "Be kind.", None, Some(project))
        .unwrap();
    b.store.claim(&only.ctx(), &theirs, false, &[]).unwrap();
    let before = b.store.before_trash(TrashKind::Team, "oth").unwrap();
    assert_eq!((&*before.id, &*before.title), ("OTH", "Other"));
    assert_eq!(before.nowhere, ["agent-only"]);
    assert_eq!(before.held.len(), 1);
    let holds = Holds {
        open_issues: 1,
        projects: 1,
        labels: 1,
        facts: 1,
        ..Holds::default()
    };
    assert_eq!(before.holds, holds);
    let (_, who) = held(b.store.trash(&owner_ctx(), TrashKind::Team, "OTH"));
    assert_eq!(who, before.held);
    b.store.unclaim(&only.ctx(), &theirs, None).unwrap();
    let there = all_there_is(&b);
    trash(&b, TrashKind::Team, "OTH");
    let now = basics(&b);
    let teams: Vec<_> = now.teams.iter().map(|team| &*team.prefix).collect();
    assert_eq!(
        (teams, now.projects.len(), now.labels.len()),
        (vec!["TST"], 0, 0)
    );
    assert_eq!(not_found(b.store.view_issue(&theirs)), "OTH-1 is in Trash.");
    assert_eq!(trashed(&b)[0].holds, holds);
    // Whoever is limited to it can work nowhere, and that isn't the same as everywhere.
    let member = |name: &str| {
        let crew = basics(&b).crew;
        let one = crew.into_iter().find(|one| one.name == name).unwrap();
        (one.teams, one.teams_in_trash)
    };
    assert_eq!(member("agent-only"), (vec![], vec!["OTH".into()]));
    assert_eq!(
        member("agent-both"),
        (vec!["TST".into()], vec!["OTH".into()])
    );
    assert_eq!(member("agent-any"), (vec![], vec![]));
    let me = b.store.whoami(&only.ctx()).unwrap();
    assert_eq!((me.teams.len(), me.teams_in_trash), (0, vec!["OTH".into()]));
    assert_eq!(b.store.next(&only.ctx(), None, 5).unwrap(), []);
    let everywhere =
        |b: &Bench| change_it(b, What::Crew(only.id), Field::Teams, json!([]), json!([])).unwrap();
    let chosen = everywhere(&b);
    assert_eq!(member("agent-only"), (vec![], vec![]));
    assert_eq!(
        b.store.next(&only.ctx(), None, 5).unwrap()[0].issue.id,
        ours
    );
    b.store.undo(&owner_ctx(), chosen[0], None).unwrap();

    let refused = invalid(b.store.put_back(&owner_ctx(), TrashKind::Team, "TST"));
    assert_eq!(refused, "The team TST isn't in Trash, so nothing changed.");
    put_back(&b, TrashKind::Team, "OTH");
    assert_eq!(difference(&there, &all_there_is(&b)), [""; 0]);
}

/// A group can allow only one label by the time something comes back that has two of it.
/// Nobody loses one without a word: it stays in the trash, and the refusal says what to do.
#[test]
fn nothing_loses_a_label_because_something_came_back() {
    let b = Bench::quick();
    let ids = [b.issue("One"), b.issue("Two"), b.issue("Three")];
    let put_on = |id: &str, label: &str| {
        b.store.add_label(&owner_ctx(), id, label).unwrap();
    };
    let label = |name: &str| {
        let mut labels = basics(&b).labels.into_iter();
        labels.find(|label| label.name == name).unwrap().id
    };
    let refused = |kind, id: &dyn ToString| {
        let one = these(&[(kind, id)]);
        nothing_changes(&b, &owner_ctx(), |ctx| b.store.put_all_back(ctx, &one)).to_string()
    };
    put_on(&ids[0], "Size › Big");
    let big = label("Big");
    let allow_one = |one: bool, from: Value| {
        change_it(&b, What::Label(big), Field::PickOne, from, json!(one)).unwrap();
    };
    allow_one(false, json!(true));
    put_on(&ids[0], "Size › Small");
    let small = label("Small");
    trash(&b, TrashKind::Issue, &ids[0]);
    let went = newest_that_goes_back(&b);
    allow_one(true, json!(false));
    let expected = "TST-1 has more than one label of the group \"Size\", and by now that allows \
                    only one, so nothing was restored. Let the group allow more than one first.";
    assert_eq!(refused(TrashKind::Issue, &ids[0]), expected);
    // Taking that back is the same.
    let undone = nothing_changes(&b, &owner_ctx(), |ctx| b.store.undo(ctx, went, Some("yes")));
    assert_eq!(undone.to_string(), expected);
    allow_one(false, json!(true));
    put_back(&b, TrashKind::Issue, &ids[0]);
    assert_eq!(row(&b, &ids[0]).labels, [big, small]);
    trash(&b, TrashKind::Issue, &ids[0]);
    allow_one(true, json!(false));

    // A label that comes back to something that has another one of its group by now.
    allow_one(false, json!(true));
    for id in &ids[1..] {
        put_on(id, "Size › Big");
    }
    trash(&b, TrashKind::Label, big);
    let went = newest_that_goes_back(&b);
    let allow_one = |one: bool| {
        change_it(
            &b,
            What::Label(small),
            Field::PickOne,
            json!(!one),
            json!(one),
        )
        .unwrap();
    };
    let expected = |who: &str| {
        format!(
            "{who} of the group \"Size\" by now, and that allows only one, so nothing was \
             restored. Let the group allow more than one first, or take the other label off."
        )
    };
    let who = [
        "TST-2 has another label",
        "TST-2 and 1 more have another label",
    ];
    for (id, who) in ids[1..].iter().zip(who) {
        put_on(id, "Size › Small");
        allow_one(true);
        assert_eq!(refused(TrashKind::Label, &big), expected(who));
        let undone = nothing_changes(&b, &owner_ctx(), |ctx| b.store.undo(ctx, went, Some("yes")));
        assert_eq!(undone.to_string(), expected(who));
        allow_one(false);
    }
    put_back(&b, TrashKind::Label, big);
    for id in &ids[1..] {
        assert_eq!(row(&b, id).labels, [big, small]);
    }

    // Unless there is one like it by then.
    trash(&b, TrashKind::Label, big);
    put_on(&ids[1], "size › big");
    assert_eq!(
        refused(TrashKind::Label, &big),
        "Another label now uses the name \"Size › Big\". To restore this label, rename the other \
         one or move it to Trash first."
    );
}

/// Taking off a label that somebody else has just taken off is no mistake, also if it is gone
/// for good since.
#[test]
fn the_number_of_a_label_that_was_removed_is_still_known() {
    let b = Bench::quick();
    let id = b.issue("One");
    b.store.add_label(&owner_ctx(), &id, "Big").unwrap();
    let label = basics(&b).labels[0].id;
    trash(&b, TrashKind::Label, label);
    empty(&b, &[(TrashKind::Label, &label)]);
    let off = json!({ "add": [], "remove": [label] });
    let seen = json!({ "add": [label], "remove": [] });
    change_it(&b, issue(&id), Field::Labels, seen, off).unwrap();
    let on = json!({ "add": [label], "remove": [] });
    let e = change_it(&b, issue(&id), Field::Labels, json!(null), on).unwrap_err();
    assert_eq!(
        e.to_string(),
        format!("The labels name number {label}, and this team has no such label.")
    );
    let there: i64 = b
        .store
        .read(|conn| {
            let sql = "SELECT count(*) FROM labels WHERE id = ?1";
            Ok(conn.query_row(sql, [label], |r| r.get(0))?)
        })
        .unwrap();
    assert_eq!(there, 1);
}

/// The window offers to put it back where the proof is shown.
#[test]
fn a_proof_says_that_its_file_is_in_the_trash() {
    let b = Bench::quick();
    let mut new = new_issue("An issue");
    new.done_means = vec!["It works.".into()];
    let id = create(&b, new);
    let file = attach(&b, &owner_ctx(), &id, "a.csv", b"1");
    let proof = || {
        Some(ProofFile {
            id: file,
            version: Some(1),
        })
    };
    b.store
        .prove(&owner_ctx(), &id, Some(1), "", proof())
        .unwrap();
    b.store.prove(&owner_ctx(), &id, None, "", proof()).unwrap();
    let gone = || {
        let view = b.store.view_issue(&id).unwrap();
        let (line, comment) = (&view.done_means[0], &view.comments[0]);
        assert_eq!(line.attachment, comment.attachment);
        assert_eq!(line.gone_file, comment.gone_file);
        let brief = b.store.brief(&owner_ctx(), &id, None).unwrap();
        assert!(
            brief.contains("1. Met. Proved by the owner. It says"),
            "{brief}"
        );
        let said = line.gone_file.as_ref().map(ToString::to_string);
        assert!(said.is_none_or(|said| brief.contains(&said)), "{brief}");
        (line.attachment.is_some(), line.gone_file.clone())
    };
    let gone_file = |removed| Some(GoneFile { id: file, removed });
    assert_eq!(gone(), (true, None));
    trash(&b, TrashKind::File, file);
    assert_eq!(gone(), (false, gone_file(false)));
    put_back(&b, TrashKind::File, file);
    assert_eq!(gone(), (true, None));
    trash(&b, TrashKind::File, file);
    empty(&b, &[(TrashKind::File, &file)]);
    assert_eq!(gone(), (false, gone_file(true)));
}

#[test]
fn only_the_owner_uses_the_trash() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("An issue");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let own = b.store.comment(&a.ctx(), &id, "Hm.").unwrap().to_string();
    let words = "Only the owner can use Trash. Leave a comment to request removal or restoration.";
    let looks = Ctx {
        actor: Actor::ReadOnly,
        ..owner_ctx()
    };
    let one = [TrashId {
        kind: TrashKind::Comment,
        id: own.clone(),
    }];
    for ctx in [a.ctx(), looks] {
        type Call<'a> = &'a dyn Fn(&Ctx) -> Result<(), CoreError>;
        let calls: [Call; 3] = [
            &|ctx| b.store.trash(ctx, TrashKind::Comment, &own),
            &|ctx| b.store.put_back(ctx, TrashKind::Comment, &own),
            &|ctx| b.store.empty_trash(ctx, &shown(&b.store, &one)).map(drop),
        ];
        for call in calls {
            let e = nothing_changes(&b, &ctx, call);
            assert!(matches!(e, CoreError::Forbidden(_)), "{e:?}");
            assert_eq!(e.to_string(), words);
        }
    }
}

/// The window can send an empty list, if somebody unticks the last one.
#[test]
fn nothing_at_all_is_no_mistake() {
    let b = Bench::quick();
    let at = newest_event(&b);
    assert_eq!(b.store.trash_all(&owner_ctx(), &[]).unwrap(), [0; 0]);
    assert_eq!(
        b.store.put_all_back(&owner_ctx(), &[]).unwrap().events,
        [0; 0]
    );
    let emptied = b.store.empty_trash(&owner_ctx(), &[]).unwrap();
    assert_eq!((emptied.removed, emptied.finished), (0, true));
    assert_eq!(newest_event(&b), at);
}

#[test]
fn what_makes_no_sense_is_refused() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    let owner = owner_ctx;
    let put = |kind, id: &str| b.store.trash(&owner(), kind, id).unwrap_err().to_string();
    let back = |kind, id: &str| {
        b.store
            .put_back(&owner(), kind, id)
            .unwrap_err()
            .to_string()
    };
    assert_eq!(put(TrashKind::Issue, "TST-9"), "There is no issue TST-9.");
    assert_eq!(
        put(TrashKind::Comment, "9"),
        "There is no comment number 9."
    );
    assert_eq!(
        put(TrashKind::Fact, "x"),
        "\"x\" isn't the number of a fact."
    );
    assert_eq!(
        put(TrashKind::Team, "NO"),
        "There is no team with the prefix \"NO\"."
    );
    assert_eq!(
        back(TrashKind::Issue, &id),
        "TST-1 isn't in Trash, so nothing changed."
    );
    trash(&b, TrashKind::Issue, &id);
    assert_eq!(put(TrashKind::Issue, &id), "TST-1 is already in Trash.");
    empty(&b, &[(TrashKind::Issue, &id)]);
    for says in [put(TrashKind::Issue, &id), back(TrashKind::Issue, &id)] {
        assert_eq!(says, "TST-1 was permanently removed.");
    }
    assert_eq!(
        not_found(b.store.view_issue(&id)),
        "TST-1 was permanently removed."
    );
}

// ---- Retiring ----

/// Its key was good when it asked, and then it had to wait for its turn. The owner's change
/// came first, and it is as if it had never asked.
#[test]
fn what_an_agent_asked_for_before_it_was_retired_isnt_done_after() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let (id, its) = (b.issue("An issue"), b.issue("It had this one"));
    b.store.claim(&a.ctx(), &its, false, &[]).unwrap();
    b.store.ask(&a.ctx(), question(&its)).unwrap();
    let once = Ctx {
        request_id: Some(Uuid::new_v4()),
        ..a.ctx()
    };
    b.store.comment(&once, &id, "Hm.").unwrap();
    trash(&b, TrashKind::Crew, a.id);

    let before = all_there_is(&b);
    let without = Ctx {
        session: None,
        ..a.ctx()
    };
    for ctx in [&a.ctx(), &without] {
        let refused = [
            b.store.comment(ctx, &id, "Still here.").map(|_| ()),
            b.store.claim(ctx, &id, false, &[]).map(|_| ()),
            b.store.learn(ctx, "learned", "A.", None, None).map(|_| ()),
            b.store.ask(ctx, question(&id)).map(|_| ()),
            b.store.report_answer(ctx, &its, Some("Yes.")).map(|_| ()),
            b.store.resolve(ctx, &its, "Done.").map(|_| ()),
            b.store.prove(ctx, &its, None, "It works.", None),
            b.store.handoff(ctx, &its, handoff()),
            b.store.stuck(ctx, &its, Some("Hm.")).map(|_| ()),
            b.store
                .create_issue(ctx, new_issue("One"), true)
                .map(|_| ()),
            b.store.relate(ctx, &id, "blocks", &its).map(|_| ()),
            b.store.save_blob(ctx, &b"Sent late"[..]).map(|_| ()),
            b.store.sign_off(ctx),
        ];
        for (n, refused) in refused.into_iter().enumerate() {
            let error = refused.expect_err(&format!("call {n}"));
            assert_eq!(stands_down(error), RETIRED, "call {n}");
        }
    }
    // Nor is it given what it was told the first time.
    let again = b.store.comment(&once, &id, "Hm.").unwrap_err();
    assert_eq!(stands_down(again), RETIRED);
    assert_eq!(all_there_is(&b), before);
    assert!(!b.dir.path().join("files").exists() || files(b.dir.path()).is_empty());

    // It is back, and so it can go on.
    put_back(&b, TrashKind::Crew, a.id);
    b.store.comment(&without, &id, "Here again.").unwrap();
}

/// What "agent-a" hears once the owner has retired it.
const RETIRED: &str = "\"agent-a\" was retired by the owner. STAND DOWN: stop working. If that \
                       is a mistake, tell the owner; they can bring \"agent-a\" back.";

/// The words of a refusal that tells an agent to stop because it was retired.
fn stands_down(error: CoreError) -> String {
    match error {
        CoreError::StandDown { code, message, .. } => {
            assert_eq!(code.name(), "retired", "{message}");
            message
        }
        other => panic!("no stand down: {other:?}"),
    }
}

#[test]
fn a_retired_crew_member_signs_nobody_on() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("An issue");
    b.store.comment(&a.ctx(), &id, "Hm.").unwrap();
    assert_eq!(b.store.crew_for_key(&a.key).unwrap(), Some(a.id));
    b.clock.advance(1000);
    trash(&b, TrashKind::Crew, a.id);
    // Its key opens nothing, from this moment on.
    assert_eq!(b.store.crew_for_key(&a.key).unwrap(), None);
    let on = nonlinear_core::SignOn {
        program: "test".into(),
        folder: b.dir.path().into(),
        worktree: None,
        external_id: None,
        hooked: true,
        wrapped: false,
        take_over: true,
    };
    // It is told why, and that it has to stop.
    let e = b.store.sign_on(&a.ctx(), on.clone()).unwrap_err();
    assert_eq!(stands_down(e), RETIRED);
    let e = b.store.start_session(a.id, on).unwrap_err();
    assert_eq!(stands_down(e), RETIRED);
    assert!(b.store.still_here(Actor::Crew(a.id)).is_err());
    // Whoever never was in the crew has a key that opens nothing, and nothing more.
    let nobody = b.store.still_here(Actor::Crew(999)).unwrap_err();
    assert_eq!(nobody.to_string(), UNKNOWN_KEY);
    // It is in the list of those who are retired, and not in the trash.
    let now = basics(&b);
    assert_eq!((now.crew.len(), trashed(&b)), (0, vec![]));
    let retired = &now.retired[0];
    assert_eq!((retired.id, &*retired.name), (a.id, "agent-a"));
    assert_eq!((retired.since, retired.finished), (b.store.now(), 0));
    // Its name stays, on what it did and in the history, and nobody else gets it.
    assert_eq!(
        b.store.view_issue(&id).unwrap().comments[0].author,
        "agent-a"
    );
    let lines = b.store.history(Some(&id), None, 5).unwrap();
    assert_eq!(lines[0].by, "agent-a");
    let again = nonlinear_core::NewCrew {
        name: "Agent-A".into(),
        family: "two".into(),
        portrait: None,
        strengths: String::new(),
        account_label: None,
        teams: Vec::new(),
    };
    assert_eq!(
        invalid(b.store.add_crew(&owner_ctx(), again).map(|(id, _)| id)),
        "The name \"Agent-A\" is already used by \"agent-a\", who is retired. Names are \
         case-insensitive."
    );
    // Nobody can remove it for good.
    let e = b.store.empty_trash(
        &owner_ctx(),
        &shown(&b.store, &these(&[(TrashKind::Crew, &a.id)])),
    );
    assert_eq!(
        invalid(e),
        "\"agent-a\" is retired, and nobody who did something here is ever removed. Its name \
         stays on all of it."
    );
    let put = |b: &Bench| {
        b.store
            .trash(&owner_ctx(), TrashKind::Crew, &a.id.to_string())
    };
    assert_eq!(invalid(put(&b)), "\"agent-a\" is already retired.");
    put_back(&b, TrashKind::Crew, a.id);
    // With a new key, because the old one can be anywhere by now.
    assert_eq!(b.store.crew_for_key(&a.key).unwrap(), None);
    let key = b.store.issue_keys(&[a.id]).unwrap().remove(0).1;
    assert_eq!(b.store.crew_for_key(&key).unwrap(), Some(a.id));
    assert_eq!(basics(&b).retired, []);
}

#[test]
fn retiring_somebody_with_work_ends_its_claims() {
    let b = Bench::quick();
    let (a, c) = (b.agent("agent-a", "one"), b.agent("agent-c", "two"));
    let ids: Vec<String> = (0..4).map(|n| b.issue(&format!("Issue {n}"))).collect();
    for id in &ids {
        let its = json!({ "add": ["agent-a", "owner"] });
        set(&b, id, Field::Owners, json!(null), its).unwrap();
    }
    b.store.claim(&a.ctx(), &ids[0], false, &[]).unwrap();
    b.store.comment(&a.ctx(), &ids[0], "Tried this.").unwrap();
    b.store
        .set_status(&owner_ctx(), &ids[1], "needs_check")
        .unwrap();
    b.store.claim(&a.ctx(), &ids[1], false, &[]).unwrap();
    // This one is finished, and still says whose it was.
    let mut chore = new_issue("A chore");
    chore.kind = Some("docs".into());
    let chore = create(&b, chore);
    b.store.claim(&a.ctx(), &chore, false, &[]).unwrap();
    set(
        &b,
        &chore,
        Field::Owners,
        json!(null),
        json!({ "add": ["agent-a"] }),
    )
    .unwrap();
    let done = b.store.done(&a.ctx(), &chore, "It is written.").unwrap();
    assert_eq!(done, Outcome::Done);
    let before = b
        .store
        .before_trash(TrashKind::Crew, &a.id.to_string())
        .unwrap();
    let has: Vec<_> = before
        .held
        .iter()
        .map(|one| (&*one.id, one.check))
        .collect();
    assert_eq!(has, [("TST-1", false), ("TST-2", true)]);

    let (_, unseen) = held(
        b.store
            .trash(&owner_ctx(), TrashKind::Crew, &a.id.to_string()),
    );
    assert_eq!(unseen, before.held);
    let mut retire = common::bin::seen(
        &b,
        TrashId {
            kind: TrashKind::Crew,
            id: a.id.to_string(),
        },
    );
    retire.had.remove(&ids[1]);
    let (_, unseen) = held(b.store.trash_all(&owner_ctx(), &[retire]));
    assert_eq!(unseen, before.held[1..]);
    let numbers = b.store.numbers().unwrap();
    let event = {
        trash(&b, TrashKind::Crew, a.id);
        newest_that_goes_back(&b)
    };
    assert_eq!(b.store.numbers().unwrap(), numbers);
    let view = b.store.view_issue(&ids[0]).unwrap();
    assert_eq!((&*view.status_kind, view.claim), ("todo", None));
    let handoff = &view.handoffs[0];
    assert_eq!((&*handoff.tried, handoff.automatic), ("Tried this.", true));
    assert_eq!(
        handoff.reason.as_deref(),
        Some("The owner retired its agent.")
    );
    let checked = b.store.view_issue(&ids[1]).unwrap();
    assert_eq!(
        (&*checked.status_kind, checked.claim),
        ("needs_check", None)
    );
    for id in &ids {
        assert_eq!(b.store.view_issue(id).unwrap().owners, ["owner"], "{id}");
    }
    assert_eq!(b.store.view_issue(&chore).unwrap().owners, ["agent-a"]);
    let retired = &basics(&b).retired[0];
    assert_eq!(retired.finished, 1);
    b.sleep(31 * DAY);
    assert_eq!(basics(&b).retired[0].finished, 0);

    // Back in the crew it has nothing of that, whichever way it comes back.
    let undone = b.store.undo(&owner_ctx(), event, None).unwrap();
    assert_eq!(
        undone.message,
        "\"agent-a\" is back in the crew. Its key is a new one, and what it had stays where it \
         went."
    );
    assert_eq!(undone.had, []);
    b.store.undo(&owner_ctx(), undone.events[0], None).unwrap();
    put_back(&b, TrashKind::Crew, a.id);
    for id in &ids {
        let view = b.store.view_issue(id).unwrap();
        assert_eq!(
            (view.claim, view.owners),
            (None, vec!["owner".into()]),
            "{id}"
        );
    }
    assert_eq!(basics(&b).crew.len(), 2);
    drop(c);
}

// ---- Removing for good ----

/// Everything but what was chosen stays, also what looks like it.
#[test]
fn only_what_was_listed_is_emptied() {
    let b = Bench::quick();
    let ids: Vec<String> = (0..3).map(|n| b.issue(&format!("Issue {n}"))).collect();
    let comments: Vec<i64> = (0..3)
        .map(|n| {
            let text = format!("Comment {n}");
            b.store.comment(&owner_ctx(), &ids[2], &text).unwrap()
        })
        .collect();
    trash(&b, TrashKind::Issue, &ids[0]);
    trash(&b, TrashKind::Issue, &ids[1]);
    trash(&b, TrashKind::Comment, comments[0]);
    trash(&b, TrashKind::Comment, comments[1]);
    let left = |b: &Bench| {
        let mut titles = titles(b);
        titles.sort();
        titles
    };
    // Nothing is chosen, and then nothing happens.
    let nothing = b.store.empty_trash(&owner_ctx(), &[]).unwrap();
    assert_eq!((nothing.removed, left(&b).len()), (0, 4));
    // One of them isn't in the trash, so none goes.
    let wrong = these(&[(TrashKind::Issue, &ids[0]), (TrashKind::Issue, &ids[2])]);
    let e = nothing_changes(&b, &owner_ctx(), |ctx| {
        b.store.empty_trash(ctx, &shown(&b.store, &wrong))
    });
    assert_eq!(e.to_string(), "TST-3 isn't in Trash, so nothing changed.");

    empty(
        &b,
        &[
            (TrashKind::Issue, &ids[0]),
            (TrashKind::Comment, &comments[1]),
        ],
    );
    assert_eq!(left(&b), ["Comment 0", "Issue 1"]);
    for (kind, id) in [
        (TrashKind::Issue, ids[1].clone()),
        (TrashKind::Comment, comments[0].to_string()),
    ] {
        put_back(&b, kind, id);
    }
    assert_eq!(row(&b, &ids[1]).title, "Issue 1");
    let view = b.store.view_issue(&ids[2]).unwrap();
    let bodies: Vec<_> = view.comments.iter().map(|one| &*one.body).collect();
    assert_eq!(bodies, ["Comment 0", "Comment 2"]);
    assert_eq!(b.store.search("comment", 10).unwrap().len(), 2);
}

/// Or it would go without anybody having said so, or be there for ever and never come back.
#[test]
fn what_would_go_along_has_to_be_chosen_too() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    let comment = b.store.comment(&owner_ctx(), &id, "Hm.").unwrap();
    trash(&b, TrashKind::Comment, comment);
    trash(&b, TrashKind::Issue, &id);
    let try_it = |all: &[(TrashKind, &dyn ToString)]| {
        let all = these(all);
        nothing_changes(&b, &owner_ctx(), |ctx| {
            b.store.empty_trash(ctx, &shown(&b.store, &all))
        })
        .to_string()
    };
    assert_eq!(
        try_it(&[(TrashKind::Issue, &id)]),
        "Nothing was removed. You didn’t select everything that would be removed: comment \
         number 1 on TST-1. It is also in Trash. Select it too or restore it first."
    );
    assert_eq!(
        invalid(
            b.store
                .put_back(&owner_ctx(), TrashKind::Comment, &comment.to_string())
        ),
        "TST-1 is in Trash. Restore it before restoring comment number 1."
    );
    empty(
        &b,
        &[(TrashKind::Issue, &id), (TrashKind::Comment, &comment)],
    );

    // An issue can be without a project, so that one stays.
    let project = b
        .store
        .add_project(&owner_ctx(), new_project("Win"))
        .unwrap();
    let mut new = new_issue("Went before");
    new.project = Some(project);
    let before = create(&b, new.clone());
    trash(&b, TrashKind::Issue, &before);
    new.title = "Went along".into();
    let along = create(&b, new);
    let fact = b
        .store
        .learn(&owner_ctx(), "rule", "Be kind.", None, Some(project))
        .unwrap();
    let (view, _) = b
        .store
        .save_view(
            &owner_ctx(),
            nonlinear_wire::SavedView {
                id: 0,
                revision: 0,
                name: "By date".into(),
                icon: "list".into(),
                view: json!({"v":2,"filter":[]}),
                table: json!({}),
                team: None,
                project: Some(project),
            },
        )
        .unwrap();
    let draft = format!("draft.saved-{view}.view-name");
    common::keep(&b, &draft, json!({"text":"By week","from":"By date"})).unwrap();
    trash(&b, TrashKind::View, view);
    trash(&b, TrashKind::Fact, fact);
    trash(&b, TrashKind::Project, project);
    assert_eq!(
        try_it(&[(TrashKind::Issue, &along)]),
        "TST-3 moved to Trash with the project \"Win\". Select the project to permanently remove \
         it and everything that went with it."
    );
    assert!(
        try_it(&[(TrashKind::Project, &project), (TrashKind::View, &view)])
            .contains(": fact number 1. It is")
    );
    assert!(
        b.store
            .put_back(&owner_ctx(), TrashKind::View, &view.to_string())
            .is_err()
    );
    let these = shown(
        &b.store,
        &these(&[
            (TrashKind::Project, &project),
            (TrashKind::Fact, &fact),
            (TrashKind::View, &view),
        ]),
    );
    let CoreError::Unsent { shown: anyway, .. } =
        b.store.empty_trash(&owner_ctx(), &these).unwrap_err()
    else {
        panic!("The draft should need confirmation");
    };
    b.store
        .empty_trash_as_shown(
            &owner_ctx(),
            &nonlinear_wire::EmptyTrash::Confirmed { these, anyway },
        )
        .unwrap();
    assert!(b.store.drafts_named(&[draft]).unwrap().is_empty());
    assert_eq!(titles(&b), ["Went before"]);
    put_back(&b, TrashKind::Issue, &before);
    assert_eq!(row(&b, &before).project, None);
    let line = &b.store.history(Some(&before), None, 2).unwrap()[1];
    assert_eq!((&*line.what, line.can_undo), ("issue.project", false));

    let (field, _) = b
        .store
        .save_field(
            &owner_ctx(),
            nonlinear_wire::OwnField {
                id: 0,
                revision: 0,
                team: Some("TST".into()),
                name: "Size".into(),
                kind: nonlinear_wire::FieldKind::Text,
                choices: vec![],
                agents_may_set: false,
                position: 1,
            },
        )
        .unwrap();
    trash(&b, TrashKind::OwnField, field);
    trash(&b, TrashKind::Team, "TST");
    assert!(
        b.store
            .put_back(&owner_ctx(), TrashKind::OwnField, &field.to_string())
            .is_err()
    );
    try_it(&[(TrashKind::Team, &"TST")]);
    empty(
        &b,
        &[(TrashKind::Team, &"TST"), (TrashKind::OwnField, &field)],
    );
}

/// A word that nobody uses, as somebody writes it and as it can be looked for: SQLite's index
/// has it in small letters and without its ending.
const WORD: &str = "Zyrkonfluxes";
const TRACE: &[u8] = b"yrkonflux";

/// Every file in a folder that has the word in it, and how often. Backups are left out: they
/// are there so that nothing is lost, and the owner is told until when.
fn traces(dir: &Path) -> Vec<(PathBuf, usize)> {
    let mut found = Vec::new();
    let mut folders = vec![dir.to_owned()];
    while let Some(folder) = folders.pop() {
        for entry in fs::read_dir(&folder).unwrap() {
            let path = entry.unwrap().path();
            if path.is_dir() {
                if path != dir.join("backups") {
                    folders.push(path);
                }
                continue;
            }
            let bytes = fs::read(&path).unwrap().to_ascii_lowercase();
            let name = path.to_str().unwrap().to_ascii_lowercase();
            let times = bytes.windows(TRACE.len()).filter(|it| *it == TRACE).count();
            let times = times + usize::from(name.as_bytes().windows(9).any(|it| it == TRACE));
            if times > 0 {
                found.push((path, times));
            }
        }
    }
    found
}

/// Something of every kind with the word in every place that a call can put it. Gives back
/// all that has to be chosen so that nothing of it is left.
fn fill_with_the_word(b: &Bench) -> Vec<TrashId> {
    let owner = owner_ctx;
    let word = |n: usize| format!("{WORD} {n}, or {}", WORD.to_uppercase());
    let long = |n: usize| format!("{} {}", word(n), "and so on. ".repeat(40));
    b.store.add_team(&owner(), "OTH", WORD).unwrap();
    let [a, c, d] = ["agent-a", "agent-c", "agent-d"].map(|name| b.agent(name, name));
    let project = b.store.add_project(&owner(), new_project(WORD)).unwrap();
    for (field, from) in [(Field::Goal, json!("")), (Field::Agreement, json!(""))] {
        change_it(b, What::Project(project), field, from, json!(long(1))).unwrap();
    }
    let edit = |id: &str, field, from: Value, to: Value| {
        change_it(b, issue(id), field, from, to).unwrap();
    };
    let written = |team: &str, project: Option<i64>| {
        let mut new = new_issue(&word(0));
        new.team = Some(team.into());
        new.description = long(0);
        new.area = Some(WORD.into());
        new.kind = Some(WORD.into());
        new.project = project;
        new.labels = vec![format!("{WORD} › {WORD}")];
        new.done_means = vec![word(1), word(2)];
        new.touches = vec![format!("src/{WORD}.rs")];
        let id = create(b, new);
        // Many times, so that SQLite moves it around in its pages.
        for n in 1..20 {
            edit(&id, Field::Title, json!(word(n - 1)), json!(word(n)));
            edit(&id, Field::Description, json!(long(n - 1)), json!(long(n)));
        }
        id
    };
    let alone = written("TST", None);
    // These two go along with the project and the team.
    let along = written("TST", Some(project));
    written("OTH", None);
    // What agents say about one, and what Nonlinear quotes of it.
    let said = |id: &str| {
        b.store.claim(&a.ctx(), id, true, &[]).unwrap();
        for n in 0..3 {
            b.store.comment(&a.ctx(), id, &long(n)).unwrap();
        }
        b.store.stuck(&a.ctx(), id, Some(&word(0))).unwrap();
        b.store
            .prove(&a.ctx(), id, Some(1), &word(3), None)
            .unwrap();
        b.store.prove(&a.ctx(), id, None, &word(4), None).unwrap();
        attach(b, &a.ctx(), id, &format!("{WORD}.txt"), long(5).as_bytes());
        let mut ask = question(id);
        ask.question = word(6);
        ask.choices = vec![WORD.into()];
        ask.pick = Some(WORD.into());
        ask.reason = Some(word(7));
        ask.meanwhile = Some(word(8));
        let ask = b.store.ask(&a.ctx(), ask).unwrap();
        b.store.answer(&owner(), ask, &word(9)).unwrap();
        let handoff = NewHandoff {
            tried: word(1),
            works: word(2),
            next: word(3),
            branch: Some(WORD.into()),
        };
        b.store.handoff(&a.ctx(), id, handoff).unwrap();
        b.store.unclaim(&a.ctx(), id, Some(&word(4))).unwrap();
        // The next one hears all of that in an answer that is kept for a while.
        b.store.claim(&c.ctx(), id, true, &[]).unwrap();
        b.store.comment(&c.ctx(), id, &word(5)).unwrap();
        b.store.done(&c.ctx(), id, &word(6)).unwrap();
        b.store.claim(&d.ctx(), id, true, &[]).unwrap();
        b.store.check(&d.ctx(), id, false, &long(7)).unwrap();
    };
    for id in [&alone, &along] {
        said(id);
    }
    // On something that stays, somebody's comments and a file.
    let stays = b.issue("This one stays");
    b.store.claim(&a.ctx(), &stays, false, &[]).unwrap();
    let mut chosen = Vec::new();
    for n in 0..3 {
        let comment = b.store.comment(&a.ctx(), &stays, &long(n)).unwrap();
        chosen.push((TrashKind::Comment, comment.to_string()));
    }
    b.store.unclaim(&a.ctx(), &stays, None).unwrap();
    assert!(
        b.store.view_issue(&stays).unwrap().handoffs[0]
            .tried
            .contains(WORD)
    );
    // One that was changed after a handoff got the same words, so that still has the old ones.
    b.store.claim(&a.ctx(), &stays, false, &[]).unwrap();
    b.store.done(&a.ctx(), &stays, "It works.").unwrap();
    b.store.check(&owner(), &stays, false, &word(9)).unwrap();
    let view = b.store.view_issue(&stays).unwrap();
    let changed = view.comments.iter().find(|one| one.body == word(9));
    let changed = changed.unwrap().id;
    change_it(
        b,
        What::Comment(changed),
        Field::Body,
        json!(word(9)),
        json!("Hm."),
    )
    .unwrap();
    chosen.push((TrashKind::Comment, changed.to_string()));
    let file = attach(
        b,
        &owner(),
        &stays,
        &format!("{WORD}.md"),
        word(8).as_bytes(),
    );
    chosen.push((TrashKind::File, file.to_string()));
    let own = b.store.comment(&owner(), &stays, &word(1)).unwrap();
    change_it(
        b,
        What::Comment(own),
        Field::Body,
        json!(word(1)),
        json!(word(2)),
    )
    .unwrap();
    chosen.push((TrashKind::Comment, own.to_string()));
    let fact = b
        .store
        .learn(&owner(), "rule", &word(1), Some(WORD), None)
        .unwrap();
    change_it(
        b,
        What::Fact(fact),
        Field::Text,
        json!(word(1)),
        json!(word(2)),
    )
    .unwrap();
    chosen.push((TrashKind::Fact, fact.to_string()));
    // What the owner answers is a decision, and that is in the shared brain by itself.
    let decisions: Vec<i64> = b
        .store
        .read(|conn| {
            let sql = "SELECT id FROM brain WHERE kind = 'decision' AND project_id IS NULL";
            let mut statement = conn.prepare(sql)?;
            let ids = statement.query_map([], |r| r.get(0))?;
            Ok(ids.collect::<Result<_, _>>()?)
        })
        .unwrap();
    assert_eq!(decisions.len(), 1);
    chosen.push((TrashKind::Fact, decisions[0].to_string()));
    b.store
        .learn(&owner(), "decision", &word(3), Some(WORD), Some(project))
        .unwrap();
    let label = NewLabel {
        team: None,
        group: Some(WORD.into()),
        name: format!("{WORD} for all"),
        color: None,
    };
    let label = b.store.add_label_to_team(&owner(), label).unwrap();
    chosen.push((TrashKind::Label, label.to_string()));
    // The view stays. Neither it nor an old save may keep a field value or label group.
    let (_, field) = view_and_field(b);
    let mut view = b.store.saved_views().unwrap().remove(0);
    view.view = json!({"v":2, "groupBy":{"labels":WORD}, "filter":[
        {"by":"label","is":true,"any":[label]}, {"by":format!("own {field}"),"is":true,"any":[WORD]}
    ]});
    b.store.save_view(&owner(), view).unwrap();
    chosen.push((TrashKind::OwnField, field.to_string()));
    for label in basics(b).labels {
        if label.team.as_deref() == Some("TST") {
            chosen.push((TrashKind::Label, label.id.to_string()));
        }
    }
    b.store.add_status(&owner(), "OTH", WORD, "todo").unwrap();
    // Nonlinear itself names a file, if a backup lacks it.
    let sha = b.store.view_issue(&alone).unwrap().attachments[0].versions[0]
        .sha
        .clone();
    let at = b.dir.path().join("files").join(&sha[..2]).join(&sha);
    let kept = fs::read(&at).unwrap();
    fs::remove_file(&at).unwrap();
    b.store.back_up().unwrap();
    assert!(b.store.open_asks().unwrap()[0].question.contains(WORD));
    fs::write(&at, kept).unwrap();

    chosen.push((TrashKind::Issue, alone));
    chosen.push((TrashKind::Project, project.to_string()));
    chosen.push((TrashKind::Team, "OTH".into()));
    chosen
        .into_iter()
        .map(|(kind, id)| TrashId { kind, id })
        .collect()
}

#[test]
fn an_emptied_text_is_nowhere_in_the_folder() {
    let b = Bench::quick();
    let chosen = fill_with_the_word(&b);
    let before = traces(b.dir.path());
    assert!(before.len() >= 4, "{before:?}");
    b.store.trash_all(&owner_ctx(), &to_trash(&chosen)).unwrap();
    let there = b.store.search(WORD, 10).unwrap();
    assert_eq!(there, []);
    let emptied = b
        .store
        .empty_trash(&owner_ctx(), &shown(&b.store, &chosen))
        .unwrap();
    assert!(emptied.finished);
    assert_eq!(b.store.saved_views().unwrap()[0].view["filter"], json!([]));
    assert_eq!(traces(b.dir.path()), []);
    // While it is open, and after it was closed and opened again.
    assert!(!b.store.trashed().unwrap().unfinished);
    let Bench { store, dir, .. } = b;
    drop(store);
    assert_eq!(traces(dir.path()), []);
    let store = open(dir.path());
    assert_eq!(store.trashed().unwrap().items, []);
    let stays = store.view_issue("TST-3").unwrap();
    let left: Vec<_> = stays.comments.iter().map(|one| &*one.body).collect();
    assert_eq!((&*stays.title, left), ("This one stays", vec!["It works."]));
    store
        .read(|conn| {
            let sound: String = conn.query_row("PRAGMA integrity_check", [], |r| r.get(0))?;
            let foreign: i64 =
                conn.query_row("SELECT count(*) FROM pragma_foreign_key_check", [], |r| {
                    r.get(0)
                })?;
            assert_eq!((&*sound, foreign), ("ok", 0));
            Ok(())
        })
        .unwrap();
}

fn a_chat() -> nonlinear_core::NewChat {
    nonlinear_core::NewChat {
        place: nonlinear_core::ChatPlace::Account {
            program: nonlinear_core::AiProgram::Codex,
            account: None,
        },
        model: "model-a".into(),
    }
}

/// Fill every text column that can carry the words of something being removed.
/// A new column gets the word too unless it has a reason to keep its own value.
#[test]
fn every_column_with_a_text_is_thought_of() {
    // Who, what and when, and what is about something else.
    const STAYS: &[(&str, &str)] = &[
        ("pauses", "scope"),
        ("snoozed", "whose until"),
        ("reactions", "author"),
        ("own_fields", "kind"),
        ("issue_fields", "author"),
        // A bell keeps only fixed choices, dates, and issue and event numbers.
        ("saved_views", "whose bell bell_day bell_matches"),
        ("ask_shifts", "session_id"),
        ("asks", "session_id withdrawn_by"),
        // The imported issue test checks the raw records, history and links together
        // on disk. People and source IDs are shared, as crew and issue IDs are.
        ("people", "name source theirs"),
        ("imported_ids", "kind source theirs"),
        ("import_waiting", "kind source theirs parts"),
        ("imported_history", "source who what before after theirs"),
        ("links", "title subtitle url author"),
        ("import_raw", "source kind id json"),
        ("import_refs", "source kind id parent"),
        ("import_removed", "source kind id"),
        ("import_marks", "source kind of cursor"),
        // The words of a fact are gone. Who looked at them isn't.
        // Nor who had them in a brief last.
        ("brain", "author checked_by kind last_used_by"),
        // The reasons are Nonlinear's own words. The agent's are in the handoff.
        // A run's name stays with its session, as it does in session_runs.
        (
            "claims",
            "end_reason ended_by kind quiet_run quiet_program session_id",
        ),
        ("comments", "author kind"),
        ("messages", "author"),
        ("room_names", "who no_more"),
        ("room_seen", "who"),
        ("canvas_links", "to_kind"),
        ("canvases", "created_by"),
        ("canvas_screens", "author"),
        // A drawing's history can't be edited. The draw below puts the word in it.
        ("canvas_changes", "say things touched"),
        ("notes", "author for_who pin_kind state"),
        ("note_seen", "who"),
        ("note_replies", "author"),
        // A line of the inbox has no words: which of a few kinds it is, and the numbers of
        // the events that it is about, and who is told. It goes with its issue.
        ("inbox", "events kind whose"),
        ("attachment_versions", "author"),
        ("done_means", "author"),
        // And the numbers of the comments that it quotes.
        ("handoffs", "author quotes"),
        // The IDs that an issue had: they still mean it.
        ("issue_aliases", "old"),
        ("issues", "created_by proof_level bell"),
        // Which of a few known ones it is.
        ("issue_pulls", "by kind"),
        ("pull_requests", "state"),
        ("projects", "state bell"),
        ("project_roles", "role"),
        // How a due date is said, as one of a few known words.
        ("milestones", "due_by"),
        // Two of a few known words each.
        ("updates", "health state"),
        ("relations", "kind"),
        ("statuses", "kind"),
        // Merge rules contain only fixed choices and a number of hours.
        ("teams", "prefix merge_rules also_sort"),
        // The two sides lose their words. That is checked with the history.
        ("events", "actor after before kind op request_id session_id"),
        // The answers lose them. What was asked is there as a hash.
        ("requests", "actor id op reply"),
        // An agent stays. A place named after the issue goes.
        (
            "crew",
            "account_label family name name_key portrait strengths",
        ),
        (
            "sessions",
            "account external_id id program program_run run_before",
        ),
        ("name_folders", "folder name name_key repo"),
        // The owner keeps a folder's states even after a chat is gone.
        ("file_states", "folder why list_sha"),
        // One of four words that Nonlinear knows. The line goes with its team all the same.
        ("who_checks", "issues pulls"),
        ("work_places", "run session_id wrapper"),
        // What somebody said goes, and who voted with it.
        ("vote_said", "who session_id"),
        // What the owner chose, and what Nonlinear keeps for itself.
        ("prefs", "key value"),
        ("settings", "key value"),
        // Until it is attached it is about nothing.
        ("sent_files", "sha"),
        // The receipt goes with the last copy. A separate upload can still
        // need the same bytes for up to a day. See a_sender_receipt_goes_with_the_last_copy_of_the_file.
        ("file_senders", "sha sender"),
        // Who said it and how far it came, and with which program a chat was.
        ("chat_said", "said_by state"),
        // A fixed choice and a receipt with only issue IDs and event numbers.
        // The proposal itself must go with the words of the chat.
        ("chat_offers", "state taken"),
        // The identities of writers and readers, access settings and version keys.
        (
            "pages",
            "owner access checked_by changed_by wrong_by created_by",
        ),
        ("page_reads", "session_id"),
        ("house_rules_heard", "session_id"),
        ("page_versions", "sha writers author session_id how"),
        ("page_texts", "sha"),
        ("page_beside", "author"),
        ("chats", "program"),
        ("other_talks", "source their_id"),
        // What the owner set up for all chats: the models of this Mac, and how new chats begin.
        ("mac_engines", "address kind listens name"),
        (
            "mac_models",
            "file folder helper hub name projector start their_name usual",
        ),
        // Key settings, chosen models and spending history outlive individual chats.
        ("company_keys", "item settings state models ends_in"),
        ("key_picks", "model"),
        ("key_holds", "model"),
        ("price_checks", "day"),
        ("public_prices", "model day"),
        ("own_tokens", "day what"),
        ("tuning_usual", "model program tuning"),
        // Readings: names of programs, limits, models and runs, hashes, and days.
        (
            "limit_readings",
            "account name models left_kind left_note holds",
        ),
        ("session_runs", "began run session_id"),
        // The name of a model, and a word for how hard it thought.
        ("run_models", "effort model run said_by"),
        ("token_days", "account day model program rate run"),
        ("token_files", "file skipped state"),
        ("token_folders", "account key program sure_from"),
        ("token_gaps", "day"),
    ];
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let found: BTreeSet<(String, String)> = b
        .store
        .read(|conn| {
            let sql = "SELECT t.name, c.name FROM sqlite_schema t, pragma_table_info(t.name) c
                       WHERE t.type = 'table' AND t.name NOT LIKE 'search%'
                           AND t.name NOT LIKE 'sqlite_%' AND c.type = 'TEXT'";
            let mut statement = conn.prepare(sql)?;
            let columns = statement
                .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
                .collect::<Result<_, _>>()?;
            Ok(columns)
        })
        .unwrap();
    let each = |table: &str, columns: &str| -> Vec<(String, String)> {
        let columns = columns.split_whitespace();
        columns.map(|name| (table.into(), name.into())).collect()
    };
    let stays: BTreeSet<_> = STAYS
        .iter()
        .flat_map(|(table, columns)| each(table, columns))
        .collect();
    assert!(stays.is_subset(&found));

    // One of everything, in one team.
    template(&b, WORD);
    b.store
        .save_automation(&owner_ctx(), None, &common::edited::automation(WORD), None)
        .unwrap();
    let rule = common::edited::house_rule(&b, WORD).id;
    let (dir, folder) = common::bin::pick_docs_folder(&b);
    let folder = b
        .store
        .save_docs_folder(
            &owner_ctx(),
            &folder,
            nonlinear_core::docs_folders::DocsSettings {
                write: true,
                ..Default::default()
            },
            false,
            &(),
        )
        .unwrap();
    fs::write(dir.path().join("one.txt"), "before").unwrap();
    b.store
        .write_docs_text(
            &owner_ctx(),
            folder,
            0,
            &nonlinear_wire::DocsEdit::Text {
                path: "one.txt".into(),
                base: "before".into(),
                text: "after".into(),
            },
            |_| unreachable!(),
        )
        .unwrap();
    let mut new = new_issue(WORD);
    new.labels = vec!["Red".into()];
    new.done_means = vec!["It works.".into()];
    let id = create(&b, new);
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.comment(&a.ctx(), &id, "Hm.").unwrap();
    attach(&b, &a.ctx(), &id, "a.csv", b"1");
    b.store.ask(&a.ctx(), question(&id)).unwrap();
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    common::led_by(&b, a.id);
    let project = basics(&b).projects[0].id;
    b.store
        .learn(&owner_ctx(), "rule", "Be kind.", None, Some(project))
        .unwrap();
    b.store
        .comment(&owner_ctx(), &id, "See [[Overview]]")
        .unwrap();
    // A project says how it is going, too.
    let milestone = nonlinear_wire::MilestoneForm {
        project,
        name: WORD.into(),
        note: WORD.into(),
        ..Default::default()
    };
    b.store
        .save_milestone(&owner_ctx(), None, &milestone, None)
        .unwrap();
    let fine = nonlinear_wire::ProjectHealth::OnTrack;
    let shop = project.to_string();
    let draft = b
        .store
        .draft_update(&a.ctx(), &shop, None, fine, WORD)
        .unwrap();
    b.store
        .publish_update(&owner_ctx(), project, Some(draft), fine, WORD)
        .unwrap();
    let revision = b
        .store
        .project_plan(&owner_ctx(), &shop)
        .unwrap()
        .updates
        .updates[0]
        .revision;
    b.store
        .edit_update(&a.ctx(), &shop, revision, fine, &format!("{WORD} again"))
        .unwrap();
    b.store
        .draft_update(&a.ctx(), &shop, None, fine, WORD)
        .unwrap();
    // The team also owns a page with a link, several versions and a disputed paragraph.
    let page = b
        .store
        .new_page(
            &owner_ctx(),
            &nonlinear_wire::NewPage {
                project: Some(project),
                name: "Overview".into(),
                text: "First".into(),
                ..Default::default()
            },
        )
        .unwrap();
    for text in ["Second", "See [[Details]]"] {
        b.store
            .write_page(
                &owner_ctx(),
                &nonlinear_wire::WritePage {
                    page,
                    start: Some("First".into()),
                    text: text.into(),
                    ..Default::default()
                },
            )
            .unwrap();
    }
    let message = b
        .store
        .say(
            &owner_ctx(),
            &nonlinear_core::Say {
                room: nonlinear_core::RoomId::Project(project),
                text: format!("{WORD} [[Overview]]"),
                names: vec![],
                answers: None,
                files: vec![],
            },
        )
        .unwrap();
    let (canvas, note) = common::bin::annotated(&b, &id);
    let screen = json!({"canvas":canvas,"name":"Screen","html":format!("<p>{WORD}</p>")});
    b.store
        .put_screen(&owner_ctx(), serde_json::from_value(screen).unwrap())
        .unwrap();
    common::bin::code_note(&b, &id, WORD);
    let single = common::bin::room_message(&b, "See [[Overview]]");
    let reply = b
        .store
        .answer_note(
            &owner_ctx(),
            note,
            &format!("{WORD} [[Overview]]"),
            false,
            None,
        )
        .unwrap();
    let nonlinear_wire::SaidId::Message(message) = message.id else {
        unreachable!()
    };
    b.store
        .change_page(
            &owner_ctx(),
            page,
            &nonlinear_wire::PageAction::Rename {
                from: "Overview".into(),
                name: "Plan".into(),
            },
        )
        .unwrap();
    for source in [
        nonlinear_wire::PageSource::Message(message),
        nonlinear_wire::PageSource::Reply(reply),
    ] {
        assert_eq!(
            b.store.text_page_links(&owner_ctx(), source).unwrap(),
            [("Overview".into(), page)]
        );
    }
    let picture = b.store.save_blob(&owner_ctx(), &b"picture"[..]).unwrap().0;
    let drawing = json!({"canvas":canvas,"seen":0,"say":WORD,
        "steps":[{"whole":{"id":"pic","type":"image","fileId":picture}}]});
    b.store
        .draw(&owner_ctx(), serde_json::from_value(drawing).unwrap())
        .unwrap();
    let draft = nonlinear_wire::CodeDraft {
        key: uuid::Uuid::new_v4(),
        revision: uuid::Uuid::new_v4(),
        folder: "work".into(),
        path: "lines".into(),
        interrupted: false,
        place: 0,
        edit: nonlinear_wire::CodeEdit {
            stamp: "branch".into(),
            from: "before".into(),
            to: "after".into(),
        },
    };
    b.store
        .code_draft(&owner_ctx(), &id, draft.key, None, Some(&draft), None)
        .unwrap();
    let save = nonlinear_core::code::CodeSave {
        id: &id,
        folder: &draft.folder,
        root: "/work",
        path: &draft.path,
        stamp: &draft.edit.stamp,
        kept: "",
        before: &draft.edit.from,
        after: &draft.edit.to,
        recovery: uuid::Uuid::new_v4(),
    };
    let hashes = b
        .store
        .keep_code(&owner_ctx(), save.before, save.after)
        .unwrap();
    b.store.saved_code(&owner_ctx(), save, &hashes).unwrap();
    // And a chat, with a suggestion, a file and an answer that failed.
    let chat = common::edits::lead_chat(&b);
    let proposal = json!({"issues":[{"title":WORD,"sentence":WORD}]});
    common::edits::suggest(&b, chat, WORD, proposal);
    let (sha, _) = b.store.save_blob(&owner_ctx(), &b"2"[..]).unwrap();
    let file = nonlinear_core::NewChatFile {
        name: "b.csv".into(),
        sha,
    };
    let said = b.store.chat_say(&owner_ctx(), chat, WORD, &[file]).unwrap();
    let coming = b.store.chat_take(said).unwrap().unwrap();
    let failed = nonlinear_core::SaidState::Failed("No.".into());
    assert!(b.store.chat_said(coming, failed).unwrap());
    // Trash cancels a pending review, so its text has to be a readable handoff.
    let note = b.store.chat_note(chat, "Writing a handoff…").unwrap();
    let line = json!({"source": said, "text": WORD});
    let review = json!({
        "note": note, "stage": "review", "automatic": false, "preview": true,
        "handoff": {"aim": line, "requests": [line], "decisions": line, "done": line,
                    "open": line, "failed": line, "next": line}
    });
    // It gets the canvas with each message, so its link knows the words that it saw last.
    let link = json!({"add":[{"to":{"chat":chat},"thing":null}]});
    change_it(&b, What::Canvas(canvas), Field::Links, json!(null), link).unwrap();
    // And what makes the window the owner's own.
    let plain = common::plain_look();
    let look = b.store.save_look(&owner_ctx(), "Mine", &plain).unwrap();
    let font = common::own_font(&b);
    common::link(&b, "TST", &["a/b"]);
    common::see_a_pull(&b, "a/b", 1, &id, PullState::Open);
    common::edited::git_choices(&b, "a/b", |change| change());
    let docs = json!({ "project": null, "type": "docs", "issues": "owner", "pulls": "nobody" });
    let none = json!({ "project": null, "type": "docs", "issues": null, "pulls": null });
    change_it(&b, What::Team("TST".into()), Field::WhoChecks, none, docs).unwrap();
    b.store.sign_off(&a.ctx()).unwrap();
    let branch = b.store.view_issue(&id).unwrap().branch_name;
    view_and_field(&b);
    b.store
        .set_field(&owner_ctx(), &id, "Size", Some("small"))
        .unwrap();
    b.store
        .react(
            &owner_ctx(),
            nonlinear_wire::React {
                id: id.clone(),
                comment: None,
                emoji: "👍".into(),
                add: None,
            },
        )
        .unwrap();
    let any = json!({ "scale": "any" });
    let team = What::Team("TST".into());
    change_it(&b, team, Field::Estimates, json!({ "scale": "off" }), any).unwrap();
    let asked = [id.clone()];
    b.store
        .ask_for_vote(&owner_ctx(), &asked, &["agent-a".into()], None)
        .unwrap();
    b.store.vote(&owner_ctx(), &id, Some(3.0), WORD).unwrap();
    let initiative = initiative(&b, project);
    change_it(
        &b,
        What::Team("TST".into()),
        Field::Cycles,
        Value::Null,
        json!({"weeks": 1, "weekday": 1, "ahead": 1, "carry": true}),
    )
    .unwrap();
    for (table, name) in found.difference(&stays) {
        let value = match (table.as_str(), name.as_str()) {
            ("issue_fields", "value") | ("issues", "commit_reviews") => {
                format!("json_quote('{WORD}' || rowid)")
            }
            // Each of these two tables has a single row and no rowid.
            ("clones" | "trusted", _) | ("issues", "title") => format!("'{WORD}'"),
            ("house_rules" | "house_rule_versions", _) => continue,
            ("teams", "proof_rules") => format!("'{{\"{WORD}\":\"agent\"}}'"),
            ("chats", "refresh") => format!("'{review}'"),
            ("chat_turn_files", "file") => {
                format!("json_object('path','{WORD}','how','new','lines',null)")
            }
            ("teams", "repos")
            | ("repos", "disposable" | "lock_files")
            | ("asks", "choices")
            | ("issues", "touches")
            | ("chats", "tuning" | "copies") => format!("'[\"{WORD}\"]'"),
            ("canvases", "picked") => {
                format!("'{{\"thing\":1,\"name\":\"{WORD}\",\"why\":\"{WORD}\"}}'")
            }
            ("claims" | "sessions" | "work_places", _) => format!("'/work/{branch}'"),
            // No two statuses have the same name, and no two versions the same place.
            _ => format!("'{WORD}' || rowid"),
        };
        let sql = if table == "chat_turn_files" {
            format!(
                "INSERT INTO chat_turn_files(said_id, position, file) VALUES({coming}, 300, {value})"
            )
        } else {
            format!("UPDATE {table} SET {name} = {value}")
        };
        b.store
            .write(&owner_ctx(), "seed", &(), |tx| {
                assert!(tx.conn.execute(&sql, [])? > 0, "no row in {table}");
                tx.event("seed", None, Value::Null, Value::Null)
            })
            .unwrap();
    }
    trash(&b, TrashKind::Message, &single);
    empty(&b, &[(TrashKind::Message, &single)]);
    trash(&b, TrashKind::Initiative, initiative);
    empty(&b, &[(TrashKind::Initiative, &initiative)]);
    trash(&b, TrashKind::HouseRule, rule);
    empty(&b, &[(TrashKind::HouseRule, &rule)]);
    trash(&b, TrashKind::DocsFolder, folder);
    empty(&b, &[(TrashKind::DocsFolder, &folder)]);
    trash(&b, TrashKind::Team, "TST");
    let these = shown(&b.store, &these(&[(TrashKind::Team, &"TST")]));
    let CoreError::Unsent { shown: anyway, .. } =
        b.store.empty_trash(&owner_ctx(), &these).unwrap_err()
    else {
        panic!()
    };
    let emptied = b
        .store
        .empty_trash_as_shown(
            &owner_ctx(),
            &nonlinear_wire::EmptyTrash::Confirmed { these, anyway },
        )
        .unwrap();
    assert!(emptied.finished);
    trash(&b, TrashKind::Chat, chat);
    assert!(b.store.refresh_pending(chat).unwrap().is_none());
    assert!(b.store.chat_seed(chat).is_err());
    assert!(b.store.refresh_transcript(chat, None, 0).is_err());
    empty(&b, &[(TrashKind::Chat, &chat)]);
    trash(&b, TrashKind::Look, look);
    trash(&b, TrashKind::Font, font);
    empty(&b, &[(TrashKind::Look, &look), (TrashKind::Font, &font)]);
    let left: Vec<(String, String)> = b
        .store
        .read(|conn| {
            let mut left = Vec::new();
            for (table, name) in &found {
                let sql = format!(
                    "SELECT EXISTS(SELECT 1 FROM {table} WHERE instr(lower(\"{name}\"), ?1))"
                );
                if conn.query_row(&sql, [WORD.to_lowercase()], |r| r.get(0))? {
                    left.push((table.clone(), name.clone()));
                }
            }
            Ok(left)
        })
        .unwrap();
    assert_eq!(left, []);
    // Include the search index and any old pages of the database.
    assert_eq!(traces(b.dir.path()), []);
}

#[test]
fn the_history_still_says_who_did_what_when() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("Secret title");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.clock.advance(1000);
    b.store.comment(&a.ctx(), &id, "Secret words").unwrap();
    b.store
        .unclaim(&a.ctx(), &id, Some("Secret reason"))
        .unwrap();
    let other = b.issue("Another");
    b.store.relate(&owner_ctx(), &id, "blocks", &other).unwrap();
    trash(&b, TrashKind::Issue, &id);
    let read = |b: &Bench| -> Vec<(Vec<rusqlite::types::Value>, [String; 2])> {
        b.store
            .read(|conn| {
                let sql = "SELECT id, at, actor, session_id, request_id, op, step, undoes, kind,
                               issue_id, before, after FROM events ORDER BY id";
                let mut statement = conn.prepare(sql)?;
                let events = statement
                    .query_map([], |r| {
                        let rest = (0..10).map(|at| r.get(at)).collect::<Result<_, _>>()?;
                        Ok((rest, [r.get(10)?, r.get(11)?]))
                    })?
                    .collect::<Result<_, _>>()?;
                Ok(events)
            })
            .unwrap()
    };
    let before = read(&b);
    let lines_before = b.store.history(None, None, 100).unwrap();
    empty(&b, &[(TrashKind::Issue, &id)]);
    let after = read(&b);
    let its = common::row_number(&b, &id);
    for (old, new) in before.iter().zip(&after) {
        assert_eq!(old.0, new.0);
        let is_its = old.0[9] == rusqlite::types::Value::Integer(its);
        let gone = [r#"{"removed":true}"#; 2].map(String::from);
        assert_eq!(new.1, if is_its { gone } else { old.1.clone() }, "{old:?}");
    }
    // What a person reads there: who, what and when, and no words.
    let lines = b.store.history(None, None, 100).unwrap();
    let newer = lines.len() - lines_before.len();
    let new: Vec<_> = lines[..newer].iter().rev().collect();
    // First what stays loses its tie, then the emptying itself, and then that it is finished.
    assert_eq!(new.len(), 3, "{new:?}");
    assert_eq!(new[0].issue.as_deref(), Some(&*other));
    assert_eq!(new[0].before.as_deref(), Some("TST-1 blocks TST-2"));
    assert_eq!(new[1].after.as_deref(), Some("TST-1"));
    for (old, new) in lines_before.iter().zip(&lines[newer..]) {
        assert_eq!(
            (old.event, old.at, &old.by, &old.what, &old.issue),
            (new.event, new.at, &new.by, &new.what, &new.issue)
        );
        if new.issue.as_deref() == Some(&*id) {
            assert_eq!((&new.before, &new.after), (&None, &None), "{new:?}");
            assert!(!new.can_undo, "{new:?}");
            let e = b
                .store
                .undo(&owner_ctx(), new.event, Some("yes"))
                .unwrap_err();
            let words = e.to_string();
            assert!(words.contains("can't be undone"), "{words}");
        }
    }
    // The other one only knows the ID, and that still means nothing else.
    let theirs = b.store.history(Some(&other), None, 5).unwrap();
    assert_eq!(theirs[1].after.as_deref(), Some("TST-1 blocks TST-2"));
}

/// Whatever is tried, on a connection that may write.
#[test]
fn the_history_cant_be_changed_in_any_other_way() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    set(&b, &id, Field::Priority, json!(0), json!(1)).unwrap();
    let gone = r#"before = '{"removed":true}', after = '{"removed":true}'"#;
    let columns: Vec<String> = b
        .store
        .read(|c| {
            let sql = "SELECT name FROM pragma_table_info('events')";
            let mut statement = c.prepare(sql)?;
            let names = statement.query_map([], |r| r.get(0))?;
            Ok(names.collect::<Result<_, _>>()?)
        })
        .unwrap();
    assert!(columns.len() >= 12, "{columns:?}");
    let mut tries = vec![
        // To other words, or only one of the two sides.
        r#"before = 'x', after = 'x'"#.to_owned(),
        r#"before = '{"removed":true}'"#.to_owned(),
        r#"after = '{"removed":true}'"#.to_owned(),
        r#"before = '{"removed":true}', after = '{"removed":false}'"#.to_owned(),
        r#"before = '{"removed": true}', after = '{"removed": true}'"#.to_owned(),
        r#"before = '{"REMOVED":true}', after = '{"REMOVED":true}'"#.to_owned(),
    ];
    // Any of the others, by itself and together with what is allowed.
    for name in &columns {
        if !["before", "after"].contains(&&**name) {
            let other = format!("{name} = coalesce({name}, 0) + 7");
            tries.push(format!("{gone}, {other}"));
            tries.push(other);
            tries.push(format!("{gone}, {name} = NULL"));
        }
    }
    let run = |sql: &str| {
        let refused = b.store.write(&owner_ctx(), "meddle", &sql, |tx| {
            tx.event("test.run", None, Value::Null, Value::Null)?;
            Ok(tx.conn.execute(sql, []).map_err(|e| e.to_string()))
        });
        refused.unwrap()
    };
    // The last one was a change by a call with a request id, so nothing is empty in it.
    let last = newest_event(&b);
    for what in &tries {
        let sql = format!("UPDATE events SET {what} WHERE id = {last}");
        let refused = run(&sql);
        // Emptying something that is empty already changes nothing.
        let is_empty = sql.contains(" = NULL")
            && ["session_id", "undoes"]
                .iter()
                .any(|name| sql.contains(name));
        if is_empty {
            continue;
        }
        let e = refused.expect_err(&sql);
        assert!(
            [
                "history can not be changed",
                "cannot store",
                "datatype mismatch"
            ]
            .iter()
            .any(|why| e.contains(why)),
            "{sql}: {e}"
        );
    }
    let sql = format!("UPDATE events SET {gone} WHERE id = 1");
    assert_eq!(run(&sql), Ok(1));
}

#[test]
fn a_file_that_another_issue_uses_stays() {
    let b = Bench::quick();
    let (one, two) = (b.issue("One"), b.issue("Two"));
    let shared = attach(&b, &owner_ctx(), &one, "a.csv", b"The same");
    attach(&b, &owner_ctx(), &one, "a.csv", b"Only here");
    let theirs = attach(&b, &owner_ctx(), &two, "b.csv", b"The same");
    let kept = attach(&b, &owner_ctx(), &two, "c.csv", b"In the trash");
    let files = || files(b.dir.path());
    // Sent, and not attached yet. How old a file is says nothing about those that are.
    b.store
        .save_blob(&owner_ctx(), &b"Sent long ago"[..])
        .unwrap();
    b.clock.advance(DAY);
    b.store.save_blob(&owner_ctx(), &b"Sent now"[..]).unwrap();
    let all = [
        "In the trash",
        "Only here",
        "Sent long ago",
        "Sent now",
        "The same",
    ];
    assert_eq!(files(), all);

    trash(&b, TrashKind::File, shared);
    trash(&b, TrashKind::File, kept);
    empty(&b, &[(TrashKind::File, &shared)]);
    assert_eq!(
        files(),
        ["In the trash", "Sent long ago", "Sent now", "The same"]
    );
    // In the trash it is still needed.
    b.store.forget_unattached().unwrap();
    assert_eq!(files(), ["In the trash", "Sent now", "The same"]);
    let file = b.store.attached_file(theirs, None).unwrap();
    assert_eq!(
        fs::read(b.store.blob_path(&file.sha).unwrap()).unwrap(),
        b"The same"
    );
    // And it can be attached again.
    trash(&b, TrashKind::File, theirs);
    empty(&b, &[(TrashKind::File, &theirs)]);
    assert_eq!(files(), ["In the trash", "Sent now"]);
    attach(&b, &owner_ctx(), &two, "b.csv", b"The same");
    put_back(&b, TrashKind::File, kept);
    assert_eq!(files(), ["In the trash", "Sent now", "The same"]);
}

/// Its row is still there, and nobody misses the file that it had.
#[test]
fn a_backup_misses_no_file_that_was_removed_for_good() {
    let b = Bench::quick();
    let id = b.issue("One");
    let stays = attach(&b, &owner_ctx(), &id, "a.csv", b"1");
    let file = attach(&b, &owner_ctx(), &id, "b.csv", b"2");
    b.store.back_up().unwrap();
    trash(&b, TrashKind::File, file);
    empty(&b, &[(TrashKind::File, &file)]);
    b.pass(DAY);
    let made = b.store.back_up().unwrap();
    let notices = b.store.open_asks().unwrap();
    let missing = |ask: &AskView| ask.question.contains("copied into the last backup");
    assert!(!notices.iter().any(missing), "{notices:?}");
    let missed = "SELECT count(*) FROM events WHERE kind = 'backup.not_copied'";
    let count = |conn: &Connection| Ok(conn.query_row(missed, [], |r| r.get::<_, i64>(0))?);
    assert_eq!(b.store.read(count).unwrap(), 0);
    let back = TempDir::new().unwrap();
    let home = back.path().join("back");
    assert_eq!(restore_into(&made.dir, &home).unwrap().missing, [""; 0]);
    let store = open(&home);
    let files = store.view_issue(&id).unwrap().attachments;
    assert_eq!(files.iter().map(|f| f.id).collect::<Vec<_>>(), [stays]);
    assert!(store.finish_emptying().unwrap());
}

/// Somebody sends the same content again while the traces are being removed.
#[test]
fn a_file_that_was_sent_again_meanwhile_stays() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    let file = attach(&b, &owner_ctx(), &id, "a.csv", b"The same");
    trash(&b, TrashKind::File, file);
    let reader = Connection::open(b.dir.path().join("nonlinear.db")).unwrap();
    reader.execute_batch("BEGIN").unwrap();
    let _: i64 = reader
        .query_row("SELECT count(*) FROM events", [], |r| r.get(0))
        .unwrap();
    let all = these(&[(TrashKind::File, &file)]);
    let emptied = b
        .store
        .empty_trash(&owner_ctx(), &shown(&b.store, &all))
        .unwrap();
    // Somebody else still reads what was there before.
    assert_eq!((emptied.removed, emptied.finished), (1, false));
    assert!(b.store.trashed().unwrap().unfinished);
    let (sha, _) = b.store.save_blob(&owner_ctx(), &b"The same"[..]).unwrap();
    drop(reader);
    // It is still there, and nobody has attached it yet.
    assert!(!b.store.finish_emptying().unwrap());
    assert!(b.store.trashed().unwrap().unfinished);
    b.store.attach(&owner_ctx(), &id, "a.csv", &sha).unwrap();
    assert!(b.store.finish_emptying().unwrap());
    assert!(!b.store.trashed().unwrap().unfinished);
}

#[test]
fn numbers_are_never_used_again() {
    let b = Bench::quick();
    let id = b.issue("Stays");
    let newest = |b: &Bench| {
        let issue = b.issue("The newest");
        let comment = b.store.comment(&owner_ctx(), &id, "Hm.").unwrap();
        let file = attach(b, &owner_ctx(), &id, "a.csv", b"1");
        let project = b
            .store
            .add_project(&owner_ctx(), new_project("Win"))
            .unwrap();
        let fact = b
            .store
            .learn(&owner_ctx(), "rule", "Be kind.", None, None)
            .unwrap();
        b.store.add_label(&owner_ctx(), &id, "Red").unwrap();
        let label = basics(b).labels[0].id;
        (issue, [comment, file, project, fact, label])
    };
    let kinds = [
        TrashKind::Comment,
        TrashKind::File,
        TrashKind::Project,
        TrashKind::Fact,
        TrashKind::Label,
    ];
    let (issue, numbers) = newest(&b);
    let mut all = these(&[(TrashKind::Issue, &issue)]);
    for (kind, id) in kinds.iter().zip(numbers) {
        all.extend(these(&[(*kind, &id)]));
    }
    b.store.trash_all(&owner_ctx(), &to_trash(&all)).unwrap();
    b.store
        .empty_trash(&owner_ctx(), &shown(&b.store, &all))
        .unwrap();
    let (next, more) = newest(&b);
    assert_eq!((&*issue, &*next), ("TST-2", "TST-3"));
    for ((kind, old), new) in kinds.iter().zip(numbers).zip(more) {
        assert!(new > old, "{kind:?}: {old} and then {new}");
    }
    // And neither is what a team is called by.
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    trash(&b, TrashKind::Team, "OTH");
    empty(&b, &[(TrashKind::Team, &"OTH")]);
    assert_eq!(
        invalid(b.store.add_team(&owner_ctx(), "OTH", "Again")),
        "The prefix \"OTH\" is already used by a team, which was permanently removed."
    );
}

/// A repeated request gets its first answer. If that is gone, it still isn't done twice.
#[test]
fn a_request_whose_answer_was_removed_is_not_done_again() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let ids = [b.issue("One"), b.issue("Two")];
    b.store.claim(&a.ctx(), &ids[0], false, &[]).unwrap();
    b.store.comment(&a.ctx(), &ids[0], "Tried this.").unwrap();
    b.store.unclaim(&a.ctx(), &ids[0], None).unwrap();
    let (claim, comment) = (a.ctx(), a.ctx());
    b.store.claim(&claim, &ids[0], false, &[]).unwrap();
    let number = b.store.comment(&comment, &ids[0], "Hm.").unwrap();
    trash(&b, TrashKind::Issue, &ids[1]);
    empty(&b, &[(TrashKind::Issue, &ids[1])]);
    // This answer is only a number.
    assert_eq!(b.store.comment(&comment, &ids[0], "Hm.").unwrap(), number);
    let at = newest_event(&b);
    // Not a no: a window that heard one would call it "Not saved".
    let CoreError::AlreadyDone(why) = b.store.claim(&claim, &ids[0], false, &[]).unwrap_err()
    else {
        panic!("it says that nothing was done");
    };
    assert_eq!(
        why,
        "That was done already, and it isn't done again. What was said about it then was removed \
         when the trash was emptied, so look at what is there now."
    );
    assert_eq!(newest_event(&b), at);
}

/// The app closes its store before it ends. What is still to be done isn't forgotten by that, and
/// no log is left that would look like lost work.
#[test]
fn an_emptying_that_waits_while_the_store_is_closed_is_finished_the_next_time() {
    for still_reads in [false, true] {
        let b = Bench::quick();
        let id = b.issue(WORD);
        trash(&b, TrashKind::Issue, &id);
        let reader = reads_on(&b);
        let one = shown(&b.store, &these(&[(TrashKind::Issue, &id)]));
        let emptied = b.store.empty_trash(&owner_ctx(), &one).unwrap();
        assert!(!emptied.finished);
        let reader = still_reads.then_some(reader);
        let Bench { store, dir, .. } = b;
        let closed = store.close();
        // Another program has the log open, so SQLite leaves it, and nobody says it is empty.
        assert_eq!(closed.is_some(), !still_reads);
        drop((closed, reader));

        let store = open(dir.path());
        assert!(store.trashed().unwrap().unfinished, "{still_reads}");
        assert!(store.finish_emptying().unwrap());
        assert_eq!(traces(dir.path()), []);
        // And one that is finished leaves nothing in a log either.
        assert!(store.close().is_some());
        let store = open(dir.path());
        assert!(!store.trashed().unwrap().unfinished);
        assert!(store.view_issue(&id).is_err());
    }
}

/// Whoever finishes the first one must not take the note of the second one for its own: the
/// words of that one are still in the files.
#[test]
fn an_emptying_that_waits_is_told_from_the_next_one() {
    let b = Bench::quick();
    let ids = [b.issue("One"), b.issue("Two")];
    let reader = reads_on(&b);
    let notes = ids.map(|id| {
        trash(&b, TrashKind::Issue, &id);
        let one = these(&[(TrashKind::Issue, &id)]);
        assert!(
            !b.store
                .empty_trash(&owner_ctx(), &shown(&b.store, &one))
                .unwrap()
                .finished
        );
        let note = |conn: &Connection| {
            let sql = "SELECT value FROM settings WHERE key = 'emptying'";
            Ok(conn.query_row(sql, [], |r| r.get::<_, String>(0))?)
        };
        b.store.read(note).unwrap()
    });
    assert_ne!(notes[0], notes[1]);
    assert!(b.store.trashed().unwrap().unfinished);
    // Meanwhile SQLite writes over what goes, in case the database can't be written anew. It
    // costs time with every change, so not for any longer.
    let overwrites = || {
        let pragma = |conn: &mut Connection| {
            Ok(conn.query_row("PRAGMA secure_delete", [], |r| r.get::<_, i64>(0))?)
        };
        b.store.with_writer(pragma).unwrap()
    };
    assert_eq!(overwrites(), 1);
    drop(reader);
    assert!(b.store.finish_emptying().unwrap());
    assert!(!b.store.trashed().unwrap().unfinished);
    assert_eq!(overwrites(), 0);
    let unknown = these(&[(TrashKind::Comment, &7)]);
    not_found(
        b.store
            .empty_trash(&owner_ctx(), &shown(&b.store, &unknown)),
    );
    assert_eq!(overwrites(), 0);
    b.store.empty_trash(&owner_ctx(), &[]).unwrap();
    assert_eq!(overwrites(), 0);
}

/// All of it would be built in memory otherwise, however large it is. Everything else that
/// SQLite needs on the side stays there, so that nobody waits for the disk.
#[test]
fn the_new_database_is_built_in_a_file_and_nothing_else_is() {
    let b = Bench::quick();
    let heard = Arc::new(Mutex::new(Vec::new()));
    let list = Arc::clone(&heard);
    let write_down = move |event: TraceEvent<'_>| {
        if let TraceEvent::Stmt(statement, _) = event {
            let sql = statement.sql().to_uppercase();
            if sql == "VACUUM" || sql.contains("TEMP_STORE") {
                list.lock().unwrap().push(sql.replace(['\'', '"', ' '], ""));
            }
        }
    };
    b.store
        .with_writer(|c| Ok(c.trace_v2(TraceEventCodes::SQLITE_TRACE_STMT, Some(write_down))?))
        .unwrap();
    let in_memory = || {
        let pragma =
            |c: &mut Connection| Ok(c.query_row("PRAGMA temp_store", [], |r| r.get::<_, i64>(0))?);
        // sqlite.org: pragma.html, temp_store.
        b.store.with_writer(pragma).unwrap() == 2
    };
    let around = ["PRAGMATEMP_STORE=FILE", "VACUUM", "PRAGMATEMP_STORE=MEMORY"];

    let id = b.issue("One");
    trash(&b, TrashKind::Issue, &id);
    empty(&b, &[(TrashKind::Issue, &id)]);
    assert_eq!(*heard.lock().unwrap(), around);
    assert!(in_memory());
}

/// The database that is open knows nothing of the files in such a folder, so all of them
/// would seem to be there for nobody.
#[test]
fn in_a_folder_that_was_put_in_the_place_of_this_one_no_file_goes() {
    let b = Bench::quick();
    let id = b.issue("One");
    trash(&b, TrashKind::Issue, &id);
    let reader = reads_on(&b);
    let one = these(&[(TrashKind::Issue, &id)]);
    assert!(
        !b.store
            .empty_trash(&owner_ctx(), &shown(&b.store, &one))
            .unwrap()
            .finished
    );
    drop(reader);
    let apart = TempDir::new_in(b.dir.path().parent().unwrap()).unwrap();
    let away = apart.path().join("away");
    fs::rename(b.dir.path(), &away).unwrap();
    let sha = "ab".repeat(32);
    let theirs = b.dir.path().join("files").join("ab");
    fs::create_dir_all(&theirs).unwrap();
    fs::write(theirs.join(&sha), "Somebody's work").unwrap();
    let file = File::options().write(true).open(theirs.join(&sha)).unwrap();
    let long_ago = SystemTime::now() - Duration::from_secs(90 * 24 * 60 * 60);
    file.set_modified(long_ago).unwrap();
    assert!(!b.store.finish_emptying().unwrap());
    assert!(theirs.join(&sha).exists());
    fs::rename(b.dir.path(), apart.path().join("theirs")).unwrap();
    fs::rename(&away, b.dir.path()).unwrap();
    assert!(b.store.finish_emptying().unwrap());
}

#[test]
fn the_trash_says_until_when_backups_still_have_it() {
    let b = Bench::quick();
    let until = |b: &Bench| b.store.trashed().unwrap().in_backups_until;
    assert_eq!(until(&b), None);
    b.store.back_up().unwrap();
    let days = (until(&b).unwrap() - b.store.now()) / DAY;
    // Twelve months, one that it was made in and one until those count.
    assert!((365..=430).contains(&days), "{days}");
}

/// Those go by how many there are and not by the day, so nobody can say until when.
#[test]
fn the_trash_says_how_many_other_copies_still_have_it() {
    let b = Bench::quick();
    let id = b.issue(WORD);
    let copies = |store: &Store| store.trashed().unwrap().other_copies;
    assert_eq!(copies(&b.store), 0);
    let Bench { store, dir, .. } = b;
    drop(store);
    // Nobody folds in the log, as with a hard stop. So each start after that keeps a copy
    // first.
    let start = || Store::open(Home::open(dir.path()).unwrap(), Arc::new(TestClock::new()));
    for n in 0..=2 {
        let store = start().unwrap();
        assert_eq!(copies(&store), n);
        store.comment(&owner_ctx(), &id, "Hm.").unwrap();
    }
    // One from before an upgrade, and what is none.
    fs::write(dir.path().join("before-upgrade-1.db"), "").unwrap();
    fs::write(dir.path().join("before-upgrade-2-2.db"), "").unwrap();
    fs::write(dir.path().join("before-upgrade.partial"), "").unwrap();
    fs::create_dir(dir.path().join("before-upgrade-3.db")).unwrap();
    fs::create_dir(dir.path().join("before-start").join("9")).unwrap();
    fs::write(dir.path().join("before-start").join("mine.txt"), "").unwrap();
    let store = open(dir.path());
    store.fold_in_the_log().unwrap();
    assert_eq!(copies(&store), 5);

    // Emptying takes none of them away, and says no other number.
    store.trash(&owner_ctx(), TrashKind::Issue, &id).unwrap();
    let one = these(&[(TrashKind::Issue, &id)]);
    assert!(
        store
            .empty_trash(&owner_ctx(), &shown(&store, &one))
            .unwrap()
            .finished
    );
    assert_eq!(copies(&store), 5);
    let start = dir.path().join("before-start");
    assert!(!traces(dir.path()).is_empty());
    assert!(
        traces(dir.path())
            .iter()
            .all(|(path, _)| path.starts_with(&start))
    );
}

// ---- Cut off ----

/// How far an emptying has come, by what a hard stop leaves in the folder.
#[derive(Debug, PartialEq, Eq)]
struct Far {
    /// How many of its files are still there.
    files: usize,
    /// Whether its words are still in the database, and in the log beside it.
    words: [bool; 2],
    has_a_log: bool,
    /// What the note says is done already. Without a note nothing has begun, or all is done.
    note: Option<Vec<String>>,
}

impl Far {
    fn of(folder: &Path) -> Far {
        let raw = |name: &str| fs::read(folder.join(name)).unwrap_or_default();
        let has_it = |raw: &[u8]| {
            let raw = raw.to_ascii_lowercase();
            raw.windows(TRACE.len()).any(|it| it == TRACE)
        };
        let (database, log) = (raw("nonlinear.db"), raw("nonlinear.db-wal"));
        // Whoever opens a database changes it, so that happens to another copy.
        let look = TempDir::new().unwrap();
        copy_folder(folder, look.path());
        let conn = Connection::open(look.path().join("nonlinear.db")).unwrap();
        let sql = "SELECT value FROM settings WHERE key = 'emptying'";
        let note = conn.query_row(sql, [], |r| r.get::<_, String>(0));
        let done = |note: String| {
            let note: BTreeMap<String, Value> = serde_json::from_str(&note).unwrap();
            let done = note.into_iter().filter(|(_, value)| *value == true);
            done.map(|(what, _)| what).collect()
        };
        Far {
            files: files(folder).len(),
            words: [has_it(&database), has_it(&log)],
            has_a_log: !log.is_empty(),
            note: note.optional().unwrap().map(done),
        }
    }
}

/// Copies the data folder before each statement of the connection that saves, if something in
/// it is another than before the last one. A hard stop between two statements leaves nothing
/// else. Another program copies it, because this one has the database open.
fn copied_at_each_step(b: &Bench) -> (TempDir, Arc<Mutex<Vec<PathBuf>>>) {
    fn when_written(folder: &Path, all: &mut BTreeMap<PathBuf, (u64, SystemTime)>) {
        for entry in fs::read_dir(folder).unwrap() {
            let path = entry.unwrap().path();
            let about = fs::metadata(&path).unwrap();
            if about.is_dir() {
                when_written(&path, all);
            } else if !path.ends_with("nonlinear.db-shm") {
                all.insert(path, (about.len(), about.modified().unwrap()));
            }
        }
    }
    let top = TempDir::new().unwrap();
    let copies = Arc::<Mutex<Vec<PathBuf>>>::default();
    let (from, to, list) = (
        b.dir.path().to_owned(),
        top.path().to_owned(),
        copies.clone(),
    );
    let last = Mutex::<BTreeMap<_, _>>::default();
    let copy = move |event: TraceEvent<'_>| {
        if !matches!(event, TraceEvent::Stmt(..)) {
            return;
        }
        let mut now = BTreeMap::new();
        when_written(&from, &mut now);
        let mut last = last.lock().unwrap();
        if *last != now {
            *last = now;
            let mut list = list.lock().unwrap();
            let next = to.join(list.len().to_string());
            copied(&from, &next);
            list.push(next);
            // Linux notes in steps of up to 10 ms when a file was written. The next change has to
            // fall into another step, or it would look like this one.
            thread::sleep(Duration::from_millis(20));
        }
    };
    b.store
        .with_writer(|c| Ok(c.trace_v2(TraceEventCodes::SQLITE_TRACE_STMT, Some(copy))?))
        .unwrap();
    (top, copies)
}

fn copied(from: &Path, to: &Path) {
    let mut copying = Command::new("/bin/cp");
    let ended = copying.arg("-Rp").args([from, to]).status().unwrap();
    assert!(ended.success());
}

/// What the next start finds after a stop.
#[derive(Debug, PartialEq, Eq)]
enum Left {
    /// Everything is still in the trash.
    Nothing,
    /// It is gone, and some traces of it aren't.
    Half,
    All,
}

/// After a stop, all of it is still in the trash and can be put back, or all of it is gone once
/// the next start has finished it. Whoever calls this says `nothing_waits_for_the_disk` first:
/// a hard stop takes nothing away that was written, and there are many of these starts.
fn the_next_start(folder: &Path, there: &[TrashItem], chosen: &[TrashId], what: &str) -> Left {
    let store = open(folder);
    let trash = store.trashed().unwrap();
    if !trash.items.is_empty() {
        assert_eq!(trash.items, there, "{what}");
        assert!(!trash.unfinished, "{what}");
        store.put_all_back(&owner_ctx(), chosen).unwrap();
        assert!(!store.search(WORD, 5).unwrap().is_empty(), "{what}");
        return Left::Nothing;
    }
    assert_eq!(store.search(WORD, 5).unwrap(), [], "{what}");
    assert!(store.finish_emptying().unwrap(), "{what}");
    assert!(!store.has_traces().unwrap(), "{what}");
    // Before it opened anything, this start kept a copy of what the one that was cut off had
    // left. That one stays as it is.
    let kept = folder.join("before-start");
    let mut left = traces(folder);
    left.retain(|(path, _)| !path.starts_with(&kept));
    assert_eq!(left, [], "{what}");
    if trash.unfinished {
        Left::Half
    } else {
        Left::All
    }
}

/// An issue with three files is in the trash, with the word in all of it. Gives back what its
/// branch was to be called, too.
fn with_files(b: &Bench) -> (Vec<TrashId>, String) {
    let id = b.issue(&format!("Find the {WORD}"));
    for n in 0..3 {
        let words = format!("{WORD} {n}");
        attach(b, &owner_ctx(), &id, &format!("{n}.txt"), words.as_bytes());
    }
    let branch = b.store.view_issue(&id).unwrap().branch_name;
    trash(b, TrashKind::Issue, &id);
    (these(&[(TrashKind::Issue, &id)]), branch)
}

/// Whatever step it is stopped at, the next start knows what is still to be done. All of the
/// steps are here, on every run. `emptying_that_is_cut_off_is_finished_at_the_next_start` stops a
/// real program at any moment.
#[test]
fn an_emptying_goes_on_from_each_of_its_steps() {
    nonlinear_core::testing::nothing_waits_for_the_disk();
    let b = Bench::quick();
    let (chosen, _) = with_files(&b);
    b.store.fold_in_the_log().unwrap();
    let there = trashed(&b);
    let one = shown(&b.store, &chosen);
    let (top, copies) = copied_at_each_step(&b);
    assert!(b.store.empty_trash(&owner_ctx(), &one).unwrap().finished);
    let copies = copies.lock().unwrap().clone();

    let far = |files, words, has_a_log, note: Option<&[&str]>| Far {
        files,
        words,
        has_a_log,
        note: note.map(|note| note.iter().map(|&done| done.into()).collect()),
    };
    let anew: Option<&[&str]> = Some(&["written_anew"]);
    let steps = [
        ("nothing", far(3, [true, false], false, None), Left::Nothing),
        (
            "removed",
            far(3, [true, false], true, Some(&[])),
            Left::Half,
        ),
        (
            "files gone",
            far(0, [true, false], true, Some(&[])),
            Left::Half,
        ),
        (
            "log empty",
            far(0, [false; 2], false, Some(&[])),
            Left::Half,
        ),
        (
            "written anew",
            far(0, [false; 2], true, Some(&[])),
            Left::Half,
        ),
        ("noted", far(0, [false; 2], true, anew), Left::Half),
        (
            "log empty again",
            far(0, [false; 2], false, anew),
            Left::Half,
        ),
        ("finished", far(0, [false; 2], true, None), Left::All),
    ];
    // The same steps in the same order, or this no longer tries what an emptying does.
    assert_eq!(copies.len(), steps.len());
    for (copy, (what, expected, _)) in copies.iter().zip(&steps) {
        assert_eq!(Far::of(copy), *expected, "{what}");
    }

    // And what a stop leaves in the middle of one, where many pages or several files go.
    let halfway = |name: &str, from: usize| {
        let folder = top.path().join(name);
        copied(&copies[from], &folder);
        folder
    };
    let some_files = halfway("some files", 1);
    let first = traces(&some_files).into_iter().map(|(path, _)| path);
    let first = first.filter(|path| path.starts_with(some_files.join("files")));
    fs::remove_file(first.min().unwrap()).unwrap();
    assert_eq!(files(&some_files).len(), 2);
    let read = |from: usize, name: &str| fs::read(copies[from].join(name)).unwrap();
    let (database, log) = ("nonlinear.db", "nonlinear.db-wal");
    // Only the first half of the new database got into the log.
    let written = halfway("half written", 3);
    let new = read(4, log);
    assert!(new.len() > read(3, database).len() / 2);
    fs::write(written.join(log), &new[..new.len() / 2]).unwrap();
    // Only the first half of the log got into the database.
    let folded = halfway("half folded in", 5);
    let (mut before, after) = (read(5, database), read(6, database));
    let half = before.len().min(after.len()) / 2;
    assert!(before[..half] != after[..half]);
    before[..half].copy_from_slice(&after[..half]);
    fs::write(folded.join(database), before).unwrap();

    for (copy, (what, _, left)) in copies.iter().zip(&steps) {
        assert_eq!(the_next_start(copy, &there, &chosen, what), *left, "{what}");
    }
    for folder in [some_files, written, folded] {
        let what = folder.display().to_string();
        let left = the_next_start(&folder, &there, &chosen, &what);
        assert_eq!(left, Left::Half, "{what}");
    }
}

/// It can also have to wait: for a file that somebody has just sent again, and then for an agent
/// that is at work in a folder with that name. Wherever it is stopped until then, the next start
/// waits for the same, and is finished once both are over.
#[test]
fn an_emptying_that_waits_goes_on_from_each_of_its_steps() {
    nonlinear_core::testing::nothing_waits_for_the_disk();
    let b = Bench::quick();
    let (chosen, branch) = with_files(&b);
    let work = TempDir::new().unwrap();
    let folder = work.path().join(branch);
    fs::create_dir(&folder).unwrap();
    let agent = b.agent("agent-a", "one");
    b.store.sign_off(&agent.ctx()).unwrap();
    let nowhere = Ctx {
        session: None,
        ..agent.ctx()
    };
    let on = nonlinear_core::SignOn {
        program: "test".into(),
        folder,
        worktree: None,
        external_id: None,
        hooked: true,
        wrapped: false,
        take_over: false,
    };
    let session = b.store.sign_on(&nowhere, on).unwrap();
    let agent = nonlinear_core::testing::Agent { session, ..agent };
    b.store
        .save_blob(&agent.ctx(), format!("{WORD} 1").as_bytes())
        .unwrap();
    let one = shown(&b.store, &chosen);
    let (_top, copies) = copied_at_each_step(&b);
    assert!(!b.store.empty_trash(&owner_ctx(), &one).unwrap().finished);
    let a_day_later = |store: &Store, clock: &TestClock| {
        clock.advance(DAY);
        store.forget_unattached().unwrap();
        assert!(store.finish_emptying().unwrap());
        // Only for the owner. The name of the folder is still there.
        assert!(store.has_traces().unwrap());
    };
    a_day_later(&b.store, &b.clock);
    b.store.sign_off(&agent.ctx()).unwrap();
    assert!(b.store.finish_emptying().unwrap());
    assert!(!b.store.has_traces().unwrap());

    let copies = copies.lock().unwrap().clone();
    let mut notes: Vec<_> = copies.iter().map(|copy| Far::of(copy).note).collect();
    notes.dedup();
    let expected: [Option<&[&str]>; 7] = [
        None,
        Some(&[]),
        Some(&["written_anew"]),
        Some(&["only_files", "written_anew"]),
        Some(&["only_files", "only_folders", "written_anew"]),
        Some(&["told"]),
        Some(&["told", "written_anew"]),
    ];
    let expected =
        expected.map(|note| note.map(|note| note.iter().map(|it| (*it).into()).collect()));
    assert_eq!(notes, expected);

    for (step, copy) in copies.iter().enumerate().skip(1) {
        let clock = Arc::new(TestClock::new());
        let store = Store::open(Home::open(copy).unwrap(), clock.clone()).unwrap();
        store.start_worked().unwrap();
        let sql = "SELECT count(*) FROM sessions WHERE id = ?1 AND ended_at IS NULL";
        let at_work =
            store.read(|c| Ok(c.query_row(sql, [&agent.session], |r| r.get::<_, i64>(0))?));
        let at_work = at_work.unwrap() > 0;
        assert_eq!(store.search(WORD, 5).unwrap(), [], "step {step}");
        let is_there = !files(copy).is_empty();
        assert_eq!(store.finish_emptying().unwrap(), !is_there, "step {step}");
        assert_eq!(files(copy).len(), usize::from(is_there), "step {step}");
        if at_work {
            a_day_later(&store, &clock);
            store.sign_off(&agent.ctx()).unwrap();
            assert!(store.finish_emptying().unwrap(), "step {step}");
        }
        assert!(!store.has_traces().unwrap(), "step {step}");
        let kept = copy.join("before-start");
        let mut left = traces(copy);
        left.retain(|(path, _)| !path.starts_with(&kept));
        assert_eq!(left, [], "step {step}");
    }
}

/// How many times it is stopped, unless `EMPTY_STOPS` says another number, as at night. And how
/// many of them run at the same time.
const STOPS: usize = 200;
/// On a busy computer too few of them may do that. Then it goes on stopping until enough have,
/// for as long as this. It never needs that long, but for a Mac that hangs.
const LONGEST: Duration = Duration::from_mins(10);
const AT_ONCE: usize = 3;

/// Stopped hard at any moment, all of it is still in the trash, or all of it is gone once
/// the next start has finished it. Runs itself again, because only another program can be
/// stopped like that.
#[test]
fn emptying_that_is_cut_off_is_finished_at_the_next_start() {
    const AGAIN: &str = "NONLINEAR_TEST_EMPTY";
    if let Some(dir) = std::env::var_os(AGAIN) {
        let store = open(Path::new(&dir));
        let chosen = fs::read(Path::new(&dir).join("chosen.json")).unwrap();
        let chosen: Vec<TrashId> = serde_json::from_slice(&chosen).unwrap();
        // Where the other one waits for it.
        eprintln!("ready");
        store
            .empty_trash(&owner_ctx(), &shown(&store, &chosen))
            .unwrap();
        eprintln!("done");
        return;
    }
    // But for the one that is stopped, which takes as long as it does.
    nonlinear_core::testing::nothing_waits_for_the_disk();
    let b = Bench::quick();
    let chosen = fill_with_the_word(&b);
    b.store.trash_all(&owner_ctx(), &to_trash(&chosen)).unwrap();
    let there = b.store.trashed().unwrap().items;
    let Bench { store, dir, .. } = b;
    drop(store);
    let list = serde_json::to_vec(&chosen).unwrap();
    fs::write(dir.path().join("chosen.json"), list).unwrap();
    let run = |stop: Option<Duration>| {
        let copy = TempDir::new().unwrap();
        copy_folder(dir.path(), copy.path());
        let mut child = Command::new(std::env::current_exe().unwrap())
            .args([
                "--exact",
                "--nocapture",
                "emptying_that_is_cut_off_is_finished_at_the_next_start",
            ])
            .env(AGAIN, copy.path())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .spawn()
            .unwrap();
        let mut says = BufReader::new(child.stderr.take().unwrap()).lines();
        assert!(says.any(|line| line.unwrap() == "ready"));
        let since = Instant::now();
        if let Some(stop) = stop {
            thread::sleep(stop);
            // This is `SIGKILL`: nothing of it runs any more.
            child.kill().unwrap();
        } else {
            assert!(says.any(|line| line.unwrap() == "done"));
        }
        let took = since.elapsed();
        child.wait().unwrap();
        (copy, took)
    };
    // The shortest of a few, because one that had to wait for something would let most of the
    // stops come too late. And more than that, because several run at once below.
    let whole = (0..3).map(|_| run(None).1).min().unwrap() * 3 / 2;
    let [nothing, half, all] = [(); 3].map(|()| AtomicUsize::new(0));
    let next = AtomicUsize::new(0);
    // Around when it is in the middle, as far as the stops until now can tell.
    let middle = Mutex::new(whole / 2);
    let many = std::env::var("EMPTY_STOPS").map(|many| many.parse().unwrap());
    let many = many.unwrap_or(STOPS);
    assert!(many > 0, "EMPTY_STOPS must be at least 1");
    // More than this many of the stops have to hit the middle of the emptying.
    let halfway = many / 20;
    let stops = u32::try_from(many).unwrap();
    let began = Instant::now();
    thread::scope(|scope| {
        for _ in 0..AT_ONCE {
            scope.spawn(|| {
                loop {
                    let round = next.fetch_add(1, Ordering::SeqCst);
                    let enough =
                        nothing.load(Ordering::SeqCst) > 0 && half.load(Ordering::SeqCst) > halfway;
                    if round >= many && (enough || began.elapsed() > LONGEST) {
                        return;
                    }
                    let part = u32::try_from(round).unwrap();
                    let stop = if round < many {
                        whole * part / stops
                    } else if half.load(Ordering::SeqCst) > halfway {
                        // Only one that comes before it begins is missing.
                        Duration::ZERO
                    } else {
                        // Up to a fifth before and after it.
                        *middle.lock().unwrap() * (80 + part % 9 * 5) / 100
                    };
                    let (copy, _) = run(Some(stop));
                    let what = format!("round {round}, stopped after {stop:?}");
                    let left = the_next_start(copy.path(), &there, &chosen, &what);
                    let count = match left {
                        Left::Nothing => &nothing,
                        Left::Half => &half,
                        Left::All => &all,
                    };
                    // How long it takes goes by how busy this Mac is just now. So after one that
                    // came too early the next one waits longer, and the other way round.
                    let mut middle = middle.lock().unwrap();
                    match left {
                        _ if stop.is_zero() => {}
                        Left::Half => *middle = stop,
                        _ if round < many => {}
                        Left::Nothing => *middle = *middle * 21 / 20 + Duration::from_micros(100),
                        Left::All => *middle = *middle * 20 / 21,
                    }
                    count.fetch_add(1, Ordering::SeqCst);
                }
            });
        }
    });
    let counts = [nothing, half, all].map(AtomicUsize::into_inner);
    let (stops, took) = (counts.iter().sum::<usize>(), began.elapsed());
    println!("in {whole:?}: nothing, half and all: {counts:?}, after {took:?}");
    // Or this says nothing about what it is for.
    assert!(
        counts[0] > 0 && counts[1] > halfway,
        "in {took:?} it was stopped {stops} times, and too few of them came before it began or in \
         its middle: nothing, half and all were {counts:?}. By itself it took {whole:?} at most, \
         and the last stops were around {:?}",
        middle.into_inner().unwrap()
    );
}

/// A status by its kind, for the drawings' words about where something goes back to.
#[test]
fn an_issue_comes_back_to_its_column() {
    let b = Bench::quick();
    let id = b.issue("An issue");
    let review = status(&b, "TST", "review");
    set(
        &b,
        &id,
        Field::Status,
        json!(status(&b, "TST", "todo")),
        json!(review),
    )
    .unwrap();
    trash(&b, TrashKind::Issue, &id);
    put_back(&b, TrashKind::Issue, &id);
    assert_eq!(row(&b, &id).status, review);
}

#[test]
fn a_sender_receipt_goes_with_the_last_copy_of_the_file() {
    let b = Bench::quick();
    let sent = |bytes: &[u8]| b.store.save_for_issue(&owner_ctx(), bytes).unwrap().0;
    let receipt = |sha: &str| {
        b.store
            .read(|conn| {
                Ok(conn.query_row(
                    "SELECT EXISTS(SELECT 1 FROM file_senders WHERE sha=?1)",
                    [sha],
                    |r| r.get::<_, bool>(0),
                )?)
            })
            .unwrap()
    };
    let issue = b.issue("One");
    let sha = sent(b"Shared");
    let one = attach(&b, &owner_ctx(), &issue, "one", b"Shared");
    let two = attach(&b, &owner_ctx(), &issue, "two", b"Shared");
    let pending = sent(b"Waiting");
    for (file, kept) in [(one, true), (two, false)] {
        trash(&b, TrashKind::File, file);
        empty(&b, &[(TrashKind::File, &file)]);
        assert_eq!(receipt(&sha), kept);
        assert!(receipt(&pending));
    }
    let missing = sent(b"Missing");
    let file = attach(&b, &owner_ctx(), &issue, "three", b"Missing");
    fs::rename(
        b.store.blob_path(&missing).unwrap(),
        b.dir.path().join("aside"),
    )
    .unwrap();
    assert!(receipt(&missing));
    trash(&b, TrashKind::File, file);
    empty(&b, &[(TrashKind::File, &file)]);
    assert!(!receipt(&missing));
    assert!(receipt(&pending));
    b.clock.advance(DAY);
    b.store.forget_unattached().unwrap();
    assert!(!receipt(&pending));
}

#[test]
fn a_sender_receipt_expires_even_when_the_file_stays_attached() {
    let b = Bench::quick();
    let issue = b.issue("One");
    b.store
        .save_for_issue(&owner_ctx(), &b"Shared"[..])
        .unwrap();
    attach(&b, &owner_ctx(), &issue, "one", b"Shared");
    b.clock.advance(DAY);
    b.store.forget_unattached().unwrap();
    assert_eq!(
        b.store
            .read(|conn| Ok(
                conn.query_row("SELECT count(*) FROM file_senders", [], |r| r
                    .get::<_, i64>(0))?
            ))
            .unwrap(),
        0
    );
    assert_eq!(files(b.dir.path()), ["Shared"]);
}

#[test]
fn undo_of_an_addition_follows_the_request_and_protects_later_work() {
    let mut b = Bench::quick();
    let issue = b.issue("First");
    let mut made = Vec::new();
    let ctx = owner_ctx();
    let comment = b.store.comment(&ctx, &issue, "First words").unwrap();
    made.push((TrashKind::Comment, newest_event(&b)));
    b.store
        .add_link(&owner_ctx(), &issue, "https://example.org", "More")
        .unwrap();
    made.push((TrashKind::Link, newest_event(&b)));
    attach(&b, &owner_ctx(), &issue, "first.txt", b"one");
    made.push((TrashKind::File, newest_event(&b)));
    let project = b
        .store
        .add_project(&owner_ctx(), new_project("First"))
        .unwrap();
    made.push((TrashKind::Project, newest_event(&b)));
    b.store.add_team(&owner_ctx(), "TST2", "Second").unwrap();
    made.push((TrashKind::Team, newest_event(&b)));
    let page = b
        .store
        .new_page(
            &owner_ctx(),
            &nonlinear_wire::NewPage {
                name: "First".into(),
                ..Default::default()
            },
        )
        .unwrap();
    made.push((TrashKind::Page, newest_event(&b)));
    let status = b
        .store
        .add_status(&owner_ctx(), "TST", "Later", "todo")
        .unwrap();
    made.push((TrashKind::Status, newest_event(&b)));
    b = common::bin::restart(b);
    assert_eq!(
        b.store.owner_event(ctx.request_id.unwrap()).unwrap(),
        Some(made[0].1)
    );
    let mut again = Vec::new();
    for (kind, event) in made {
        let undone = b.store.undo(&owner_ctx(), event, None).unwrap();
        assert_eq!(trashed(&b)[0].kind, kind);
        assert!(b.store.undo(&owner_ctx(), event, None).is_err());
        let back = b.store.undo(&owner_ctx(), undone.events[0], None).unwrap();
        assert!(trashed(&b).is_empty());
        again.push(back.events[0]);
    }
    // Output sent from Run and Test is a comment and its file. They go and come back together.
    let print = |words: &str| {
        b.store
            .attach_printed(&owner_ctx(), &issue, "output.txt", words, "See the file.")
            .unwrap();
        newest_event(&b)
    };
    let sent = print("red");
    for _ in 0..2 {
        let undone = b.store.undo(&owner_ctx(), sent, None).unwrap();
        assert_eq!(trashed(&b).len(), 2);
        b.store.undo(&owner_ctx(), undone.events[0], None).unwrap();
        assert!(trashed(&b).is_empty());
    }
    let error = b
        .store
        .undo(&owner_ctx(), print("green"), None)
        .unwrap_err();
    assert!(error.to_string().contains("new file version"), "{error}");
    change_it(
        &b,
        What::Comment(comment),
        Field::Body,
        json!("First words"),
        json!("Next words"),
    )
    .unwrap();
    attach(&b, &owner_ctx(), &issue, "first.txt", b"two");
    assert!(!b.store.history(None, None, 1).unwrap()[0].can_undo);
    let mut child = new_issue("In the project");
    child.project = Some(project);
    create(&b, child);
    b.store
        .add_status(&owner_ctx(), "TST2", "Later", "todo")
        .unwrap();
    b.store
        .new_page(
            &owner_ctx(),
            &nonlinear_wire::NewPage {
                name: "Inside".into(),
                parent: Some(page),
                ..Default::default()
            },
        )
        .unwrap();
    change_it(
        &b,
        What::Status(status),
        Field::Type,
        json!("todo"),
        json!("review"),
    )
    .unwrap();
    for i in [0, 2, 3, 4, 5, 6] {
        let error = b
            .store
            .undo(&owner_ctx(), again[i], Some("yes"))
            .unwrap_err();
        assert!(error.to_string().contains("changed or used"), "{error}");
    }
    // Without its status an automation would turn itself off.
    let status = b
        .store
        .add_status(&owner_ctx(), "TST", "Soon", "todo")
        .unwrap();
    let added = newest_event(&b);
    for (when, then) in [
        (json!({"becomes":status}), json!([{"comment":"Hello"}])),
        (
            json!("filed"),
            json!([{"set":{"field":"status","to":status}}]),
        ),
    ] {
        let rule = serde_json::from_value(json!({
            "id":0,"name":"Rule","team":"TST","when":when,"then":then,
            "only_if":[],"on":true,"minute":null,"hour":null
        }))
        .unwrap();
        let saved = b
            .store
            .save_automation(&owner_ctx(), None, &rule, None)
            .unwrap();
        assert!(b.store.undo(&owner_ctx(), added, None).is_err());
        let by_hand = b
            .store
            .trash(&owner_ctx(), TrashKind::Status, &status.to_string())
            .unwrap_err();
        assert!(by_hand.to_string().contains("\"Rule\" uses this status"));
        trash(&b, TrashKind::Automation, saved.id);
    }
    b.store.undo(&owner_ctx(), added, None).unwrap();
}

#[test]
fn restore_both_checks_the_rows_shown_and_takes_both_back_at_once() {
    let mut b = Bench::quick();
    let issue = b.issue("First");
    let comment = b.store.comment(&owner_ctx(), &issue, "Keep this").unwrap();
    let make = |name: &str, parent| {
        b.store
            .new_page(
                &owner_ctx(),
                &nonlinear_wire::NewPage {
                    name: name.into(),
                    parent,
                    ..Default::default()
                },
            )
            .unwrap()
    };
    let page = make("Above", None);
    let sub = make("Below", Some(page));
    // Something else can come back in the same step. The two are protected all the same.
    let (third, fourth) = (b.issue("Third"), b.issue("Fourth"));
    let mut restored = Vec::new();
    for pair in [
        these(&[
            (TrashKind::Comment, &comment),
            (TrashKind::Issue, &issue),
            (TrashKind::Issue, &third),
        ]),
        these(&[
            (TrashKind::Page, &sub),
            (TrashKind::Page, &page),
            (TrashKind::Issue, &fourth),
        ]),
    ] {
        for one in &pair {
            trash(&b, one.kind, &one.id);
        }
        let child = trashed(&b)
            .into_iter()
            .find(|one| one.kind == pair[0].kind && one.id == pair[0].id)
            .unwrap();
        assert_eq!(child.restore_with, Some(pair[1].clone()));
        let old = shown(&b.store, &pair);
        put_back(&b, pair[1].kind, &pair[1].id);
        trash(&b, pair[1].kind, &pair[1].id);
        assert!(b.store.restore_shown(&owner_ctx(), &old).is_err());
        let now = shown(&b.store, &pair);
        let back = b.store.restore_shown(&owner_ctx(), &now).unwrap();
        assert!(b.store.restore_shown(&owner_ctx(), &now).is_err());
        restored.push(back.events[0]);
    }
    b = common::bin::restart(b);
    let mut again = Vec::new();
    for event in restored {
        let undo = b.store.undo(&owner_ctx(), event, None).unwrap();
        assert_eq!(trashed(&b).len(), 3);
        b.store.undo(&owner_ctx(), undo.events[0], None).unwrap();
        // The first line of the history still takes both back after a redo.
        let undo = b.store.undo(&owner_ctx(), event, None).unwrap();
        assert_eq!(trashed(&b).len(), 3);
        again.push(
            b.store
                .undo(&owner_ctx(), undo.events[0], None)
                .unwrap()
                .events[0],
        );
        assert!(trashed(&b).is_empty());
    }
    b.store.comment(&owner_ctx(), &issue, "New work").unwrap();
    b.store
        .new_page(
            &owner_ctx(),
            &nonlinear_wire::NewPage {
                name: "More".into(),
                parent: Some(sub),
                ..Default::default()
            },
        )
        .unwrap();
    for event in again {
        assert!(b.store.undo(&owner_ctx(), event, None).is_err());
    }
    assert!(trashed(&b).is_empty());
    // A move to Trash can be done again after its undo, whatever was done in between.
    let both = these(&[(TrashKind::Comment, &comment), (TrashKind::Issue, &issue)]);
    let went = b.store.trash_all(&owner_ctx(), &to_trash(&both)).unwrap();
    let back = b.store.undo(&owner_ctx(), went[0], None).unwrap();
    set(&b, &issue, Field::Priority, json!(0), json!(2)).unwrap();
    b.store.undo(&owner_ctx(), back.events[0], None).unwrap();
    assert_eq!(trashed(&b).len(), 2);
}
