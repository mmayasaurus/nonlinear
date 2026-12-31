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
    let project = s
        .add_project(&owner_ctx(), common::edits::new_project("Plans"))
        .unwrap();
    let refused = |number| {
        s.add_canvas(
            &away.ctx(),
            NewCanvas {
                of: CanvasOf::Project(number),
                title: "Sketch".into(),
            },
        )
        .unwrap_err()
        .to_string()
    };
    assert_eq!(refused(project), refused(project + 1));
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

    // Restoring one shape must not invalidate the choice for another.
    b.pass(1000);
    let since = s.now();
    let mut choices = Vec::new();
    for (i, name) in ["Box", "Caption"].into_iter().enumerate() {
        let at = 4 + i as i64 * 2;
        let edit = |x| json!([{"change":{"thing":name,"to":{"x":x}}}]);
        choices.push(s.draw(&a.ctx(), drawing(id, at, edit(50))).unwrap().event);
        s.draw(&owner_ctx(), drawing(id, at + 1, edit(60))).unwrap();
    }
    let preview = s.undo_since(&owner_ctx(), a.id, since, None, None).unwrap();
    let done = s
        .undo_since(
            &owner_ctx(),
            a.id,
            since,
            None,
            Some((&preview.shown, &choices)),
        )
        .unwrap();
    assert_eq!(view(None).things[0].body["x"], 10);
    s.undo(&owner_ctx(), done.events[0], None).unwrap();
    assert!(view(None).things.iter().all(|one| one.body["x"] == 60));

    // Two changes to the same shape can reveal an earlier owner edit.
    b.pass(1000);
    let since = s.now();
    let older = s.draw(&a.ctx(), drawing(id, 12, moved(70))).unwrap();
    s.draw(&owner_ctx(), drawing(id, 13, moved(80))).unwrap();
    let newer = s.draw(&a.ctx(), drawing(id, 14, moved(90))).unwrap();
    s.draw(&owner_ctx(), drawing(id, 15, moved(100))).unwrap();
    let choices = [newer.event, older.event];
    let apply = |shown: &str| {
        s.undo_since(&owner_ctx(), a.id, since, None, Some((shown, &choices)))
            .unwrap()
    };
    let first = s.undo_since(&owner_ctx(), a.id, since, None, None).unwrap();
    let revised = apply(&first.shown);
    assert!(revised.events.is_empty());
    b.pass(1000);
    let back = apply(&revised.shown);
    assert_eq!(view(None).things[0].body["x"], 60);
    s.undo(&owner_ctx(), back.events[0], None).unwrap();
    assert_eq!(view(None).things[0].body["x"], 100);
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
    let news = s.canvas_news(Actor::ReadOnly, Some(id), Some(0)).unwrap();
    assert_eq!(news.canvas, Some(id));
    let pin = json!({"canvas":{"canvas":id,"spot":{
        "change":1, "mark":{"point":{"x":10,"y":5}},
        "on":[{"thing":1,"within":{"x":1,"y":0.5,"w":0,"h":0}}]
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
    // Moved and turned by a quarter. The spot at the right edge is at the lower one now.
    let turned = json!({"x":40,"angle":std::f64::consts::FRAC_PI_2});
    s.draw(
        &a.ctx(),
        drawing(id, 1, json!([{"change":{"thing":"#1","to":turned}}])),
    )
    .unwrap();
    let PinnedTo::Canvas { spot, .. } = thread().pin;
    assert_eq!(spot.mark, CanvasMark::Point { x: 45., y: 10. });
    s.answer_note(&a.ctx(), note, "Done.", true, Some("2"))
        .unwrap();
    assert_eq!(thread().state, NoteState::Did);
    assert!(s.settle_note(&a.ctx(), note, true).is_err());
    s.draw(&a.ctx(), drawing(id, 2, json!([{"remove":{"thing":"#1"}}])))
        .unwrap();
    assert_eq!(thread().found, Found::Lost);
    let PinnedTo::Canvas { spot, .. } = thread().pin;
    assert_eq!(spot.mark, CanvasMark::Point { x: 45., y: 10. });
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
