//! What two writers can rely on, including after taking a change back.
#![allow(clippy::unwrap_used, clippy::expect_used)]
mod common;
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{Actor, CoreError};
use nonlinear_wire::{CanvasOf, Draw, NewCanvas};
use serde_json::{Value, json};

fn drawing(canvas: i64, seen: i64, steps: Value) -> Draw {
    serde_json::from_value(json!({"canvas":canvas,"seen":seen,"steps":steps})).unwrap()
}

#[test]
fn late_steps_are_atomic_and_every_version_can_come_back() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "test");
    let s = &b.store;
    let id = s
        .add_canvas(
            &owner_ctx(),
            NewCanvas {
                of: CanvasOf::Issue(b.issue("Sketch")),
                title: "Drawing".into(),
            },
        )
        .unwrap();
    s.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let away = common::edits::agent_in(&b, "agent-b", &["OTH"]);
    assert!(s.canvas(away.ctx().actor, id, None).is_err());
    assert!(
        s.canvases(away.ctx().actor, CanvasOf::All)
            .unwrap()
            .is_empty()
    );
    let view = |at| s.canvas(Actor::Owner, id, at).unwrap();
    let first = s
        .draw(
            &a.ctx(),
            drawing(
                id,
                0,
                json!([
                    {"add":{"type":"rectangle","name":"Box","x":1,"y":2}},
                    {"add":{"type":"text","name":"Caption","text":"Hello","x":3,"y":4}}
                ]),
            ),
        )
        .unwrap();
    let original = view(None);
    assert!(
        s.draw(
            &a.ctx(),
            drawing(
                id,
                1,
                json!([{"change":{"thing":"Box","to":{"boundElements":"bad"}}}])
            )
        )
        .is_err()
    );
    let moved = |x| json!([{"change":{"thing":"Box","to":{"x":x}}}]);
    s.draw(&a.ctx(), drawing(id, 1, moved(10))).unwrap();
    let second = view(None);
    assert!(
        s.draw(
            &a.ctx(),
            drawing(
                id,
                1,
                json!([
                    {"remove":{"thing":"#2"}},{"change":{"thing":"Box","to":{"x":4}}}
                ])
            )
        )
        .is_err()
    );
    assert_eq!(second, view(None));
    let third = s.draw(&owner_ctx(), drawing(id, 1, moved(20))).unwrap();
    assert_eq!(third.overtook[0].change, 2);
    assert_eq!(original, view(Some(first.change)));
    assert_eq!(second, view(Some(2)));
    assert!(s.canvas_undo(&a.ctx(), id, Some(3), None).is_err());
    s.undo(&owner_ctx(), third.event, None).unwrap();
    assert_eq!(view(None).things[0].body["x"], 10);
    assert!(matches!(
        s.undo(&owner_ctx(), first.event, None),
        Err(CoreError::ChangedSince { .. })
    ));
    assert_eq!(view(None).things.len(), 2);
}

#[test]
fn pins_follow_the_drawing_and_an_old_receipt_cannot_hide_a_reply() {
    use nonlinear_wire::{CanvasMark, Found, NoteState, NotesOf, PinnedTo};
    let b = Bench::quick();
    let a = b.agent("agent-a", "test");
    let s = &b.store;
    let id = s
        .add_canvas(
            &owner_ctx(),
            NewCanvas {
                of: CanvasOf::Issue(b.issue("Sketch")),
                title: "Sketch".into(),
            },
        )
        .unwrap();
    s.draw(
        &a.ctx(),
        drawing(
            id,
            0,
            json!([{"add":{"type":"rectangle","x":0,"y":0,"width":10,"height":10}}]),
        ),
    )
    .unwrap();
    let pin = json!({"canvas":{"canvas":id,"spot":{
        "change":1, "mark":{"point":{"x":5,"y":5}},
        "on":[{"thing":1,"within":{"x":0.5,"y":0.5,"w":0,"h":0}}]
    }}});
    let note = s
        .add_note(
            &owner_ctx(),
            serde_json::from_value(json!({"pin":pin,"body":"Keep this."})).unwrap(),
        )
        .unwrap();
    let due = || s.notice_for(a.id).unwrap();
    let receipt = due().unwrap();
    s.answer_note(&owner_ctx(), note, "And this.", false, None)
        .unwrap();
    s.told(a.id, &receipt).unwrap();
    s.told(a.id, &due().unwrap()).unwrap();
    assert!(due().is_none());
    let thread = || {
        s.notes(Actor::Owner, NotesOf::Canvas(id))
            .unwrap()
            .remove(0)
    };
    s.draw(
        &a.ctx(),
        drawing(id, 1, json!([{"change":{"thing":"#1","to":{"x":40}}}])),
    )
    .unwrap();
    let PinnedTo::Canvas { spot, .. } = thread().pin;
    assert_eq!(spot.mark, CanvasMark::Point { x: 45., y: 5. });
    s.answer_note(&a.ctx(), note, "Done.", true, Some("2"))
        .unwrap();
    assert_eq!(thread().state, NoteState::Did);
    assert!(s.settle_note(&a.ctx(), note, true).is_err());
    s.draw(&a.ctx(), drawing(id, 2, json!([{"remove":{"thing":"#1"}}])))
        .unwrap();
    assert_eq!(thread().found, Found::Lost);
    let PinnedTo::Canvas { spot, .. } = thread().pin;
    assert_eq!(spot.mark, CanvasMark::Point { x: 45., y: 5. });
    s.canvas_undo(&a.ctx(), id, None, None).unwrap();
    assert_eq!(thread().found, Found::Sure);
}

#[test]
fn the_last_copy_of_a_picture_can_be_in_a_removed_shape_or_a_note() {
    use nonlinear_core::{Home, Store, restore_into, testing::shown};
    use nonlinear_wire::{NotesOf, TrashId, TrashKind};
    let b = Bench::quick();
    let s = &b.store;
    let issue = b.issue("Sketch");
    let id = s
        .add_canvas(
            &owner_ctx(),
            NewCanvas {
                of: CanvasOf::Issue(issue.clone()),
                title: "Sketch".into(),
            },
        )
        .unwrap();
    let image = s.save_blob(&owner_ctx(), &b"drawing"[..]).unwrap().0;
    let picture = s.save_blob(&owner_ctx(), &b"spot"[..]).unwrap().0;
    s.draw(
        &owner_ctx(),
        drawing(
            id,
            0,
            json!([{"whole":{"id":"pic","type":"image","fileId":image}}]),
        ),
    )
    .unwrap();
    s.draw(
        &owner_ctx(),
        drawing(id, 1, json!([{"remove":{"thing":"pic"}}])),
    )
    .unwrap();
    s.add_note(&owner_ctx(),serde_json::from_value(json!({"pin":{"canvas":{"canvas":id,"spot":{"change":2,"mark":{"point":{"x":1,"y":2}},"on":[]}}},"body":"A note","picture":picture})).unwrap()).unwrap();
    b.pass(2 * 86400000);
    s.forget_unattached().unwrap();
    s.trash(&owner_ctx(), TrashKind::Canvas, &id.to_string())
        .unwrap();
    assert!(s.notes(Actor::Owner, NotesOf::All).unwrap().is_empty());
    let canvas = &s.trashed().unwrap().items[0];
    assert_eq!(canvas.on.as_ref(), Some(&issue));
    assert_eq!((canvas.holds.notes, canvas.holds.files), (1, 2));
    let snapshot = s.back_up().unwrap();
    let dir = tempfile::tempdir().unwrap();
    let home = dir.path().join("restored");
    assert!(
        restore_into(&snapshot.dir, &home)
            .unwrap()
            .missing
            .is_empty()
    );
    let copy = Store::open(Home::open(&home).unwrap(), b.clock.clone()).unwrap();
    copy.put_back(&owner_ctx(), TrashKind::Canvas, &id.to_string())
        .unwrap();
    assert_eq!(copy.notes(Actor::Owner, NotesOf::All).unwrap().len(), 1);
    for sha in [&image, &picture] {
        assert!(copy.blob_path(sha).unwrap().is_file());
    }
    s.put_back(&owner_ctx(), TrashKind::Canvas, &id.to_string())
        .unwrap();
    s.trash(&owner_ctx(), TrashKind::Issue, &issue).unwrap();
    let holds = &s.trashed().unwrap().items[0].holds;
    assert_eq!((holds.canvases, holds.notes, holds.files), (1, 1, 2));
    s.empty_trash(
        &owner_ctx(),
        &shown(
            s,
            &[TrashId {
                kind: TrashKind::Issue,
                id: issue,
            }],
        ),
    )
    .unwrap();
    for sha in [&image, &picture] {
        assert!(s.blob_path(sha).is_err());
    }
    s.read(|conn| {
        for table in [
            "canvas_files",
            "canvas_changes",
            "canvas_things",
            "note_replies",
        ] {
            assert_eq!(
                conn.query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r
                    .get::<_, i64>(0))?,
                0
            );
        }
        Ok(())
    })
    .unwrap();
}

#[test]
fn a_repeated_name_or_caption_cannot_move_a_pin_with_certainty() {
    use nonlinear_core::find_again;
    use nonlinear_wire::{Area, Found, ScreenPart};
    let part = |path: &str| ScreenPart {
        name: Some("save".into()),
        id: None,
        role: "button".into(),
        text: "Save".into(),
        path: path.into(),
        at: Area {
            x: 0.,
            y: 0.,
            w: 1.,
            h: 1.,
        },
    };
    let old = part("form/footer/1");
    let parts = [
        part("form/header/1"),
        part("form/footer/2"),
        part("form/footer/3"),
    ];
    assert_eq!(find_again(&old, &parts[..1]), (Some(0), Found::Sure));
    assert_eq!(find_again(&old, &parts[..2]), (Some(1), Found::Guess));
    assert_eq!(find_again(&old, &parts[1..]), (None, Found::Lost));
}

#[test]
fn a_pick_is_the_owners_and_reaches_whoever_builds_it() {
    use nonlinear_wire::{Change, Edit, Field, What};
    let b = Bench::quick();
    let a = b.agent("agent-a", "test");
    let s = &b.store;
    let issue = b.issue("Sketch");
    let of = CanvasOf::Issue(issue.clone());
    let title = "Lock screen".into();
    let id = s.add_canvas(
        &owner_ctx(),
        NewCanvas {
            of: of.clone(),
            title,
        },
    );
    let id = id.unwrap();
    let frame = json!([{"add":{"type":"frame","name":"Two buttons","x":0,"y":0}}]);
    s.draw(&a.ctx(), drawing(id, 0, frame)).unwrap();
    let pick = json!({"thing":1,"name":"Two buttons","why":"Easy to hit."});
    let set = |ctx, from: &Value, to: &Value| {
        let (field, from, to) = (Field::Picked, from.clone(), to.clone());
        let changes = vec![Change { field, from, to }];
        let what = What::Canvas(id);
        s.edit(ctx, &[Edit { what, changes }])
    };
    let none = Value::Null;
    let (agent, owner) = (a.ctx(), owner_ctx());
    assert!(set(&agent, &none, &pick).is_err());
    let gone = json!({"thing":9,"name":"Nothing","why":""});
    assert!(set(&owner, &none, &gone).is_err());
    let newest = s.newest().unwrap().event;
    let events = set(&owner, &none, &pick).unwrap();
    let news = s.canvas_news(a.ctx().actor, Some(id), Some(newest));
    assert_eq!(news.unwrap().canvas, Some(id));
    let row = || s.canvases(Actor::Owner, of.clone()).unwrap().remove(0);
    assert_eq!(row().picked.unwrap().thing, 1);
    assert_eq!(row().who, ["agent-a", "owner"]);
    let brief = s.brief(&a.ctx(), &issue, None).unwrap();
    assert!(brief.contains("Two buttons") && brief.contains("Easy to hit."));
    // It can go back even if the design was deleted since.
    s.draw(&a.ctx(), drawing(id, 1, json!([{"remove":{"thing":"#1"}}])))
        .unwrap();
    let back = s.undo(&owner_ctx(), events[0], None).unwrap();
    assert_eq!(row().picked, None);
    s.undo(&owner_ctx(), back.events[0], None).unwrap();
    assert_eq!(row().picked.unwrap().why, "Easy to hit.");
    // It becomes one issue, and still knows which one after it was picked anew.
    let new = || serde_json::from_value(json!({"title":"Build it","team":"TST"})).unwrap();
    // An unknown field must stop the whole filing, leaving the design available.
    let mut invalid: nonlinear_wire::NewIssue = new();
    invalid.fields.push("Missing=yes".into());
    assert!(s.pick_to_issue(&owner_ctx(), id, 1, invalid, true).is_err());
    assert_eq!(row().picked_issue, None);
    let filed = s.pick_to_issue(&owner_ctx(), id, 1, new(), true).unwrap();
    let back = s.undo(&owner_ctx(), events[0], None).unwrap();
    assert_eq!(row().picked_issue, None);
    s.undo(&owner_ctx(), back.events[0], None).unwrap();
    assert_eq!(row().picked_issue, Some(filed.id));
    assert!(s.pick_to_issue(&owner_ctx(), id, 1, new(), true).is_err());
    // An agent that was retired while it waited isn't there anymore.
    let Actor::Crew(crew) = a.ctx().actor else {
        panic!("An agent is one of the crew.")
    };
    let sees = || s.who_of_these_sees(id, &[crew]).unwrap();
    assert_eq!(sees(), ["agent-a"]);
    common::bin::trash(&b, nonlinear_wire::TrashKind::Crew, crew);
    assert_eq!(sees(), [""; 0]);
}

#[test]
fn a_note_names_its_issue_only_to_those_who_may_see_it() {
    use nonlinear_wire::{NotesOf, TrashKind};
    let b = Bench::quick();
    let a = common::edits::agent_in(&b, "agent-a", &["TST"]);
    let s = &b.store;
    s.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let (canvas, note) = common::bin::annotated(&b, &b.issue("Sketch"));
    let new = |title: &str, team: &str| {
        serde_json::from_value(json!({"title":title,"team":team})).unwrap()
    };
    let named = |actor| {
        s.notes(actor, NotesOf::Canvas(canvas)).unwrap()[0]
            .issue
            .clone()
    };
    common::seed(
        &b,
        "seed",
        "UPDATE statuses SET hidden=0 WHERE kind='triage'",
    );
    let mut outside: nonlinear_wire::NewIssue = new("Elsewhere", "OTH");
    outside.outside = true;
    let made = s.note_to_issue(&owner_ctx(), note, outside, true).unwrap();
    assert!(made.in_triage);
    assert_eq!(named(Actor::Owner), Some(made.id));
    assert!(s.triage(&a.ctx(), None).unwrap().waiting.is_empty());
    assert_eq!(named(a.ctx().actor), None);
    // With its team in the trash there is no such issue, and the note can become another one.
    s.trash(&owner_ctx(), TrashKind::Team, "OTH").unwrap();
    assert_eq!(named(Actor::Owner), None);
    let again = s.note_to_issue(&owner_ctx(), note, new("Here", "TST"), true);
    assert_eq!(named(a.ctx().actor), Some(again.unwrap().id));
}
