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
    use nonlinear_wire::{Change, Edit, Field, NotesOf, TrashId, TrashKind, What};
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
    // It is linked elsewhere, and one from elsewhere is linked to its issue. Both links go with it.
    let other = b.issue("Another one");
    let title = "Icons".into();
    let of = CanvasOf::Issue(other.clone());
    let icons = s.add_canvas(&owner_ctx(), NewCanvas { of, title }).unwrap();
    for (from, to) in [(id, &other), (icons, &issue)] {
        let to = json!({"add":[{"to":{"issue":to},"thing":null}]});
        let (field, from, what) = (Field::Links, json!(null), What::Canvas(from));
        let changes = vec![Change { field, from, to }];
        s.edit(&owner_ctx(), &[Edit { what, changes }]).unwrap();
    }
    let image = s.save_blob(&owner_ctx(), &b"drawing"[..]).unwrap().0;
    let original = s.save_blob(&owner_ctx(), &b"photo"[..]).unwrap().0;
    let picture = s.save_blob(&owner_ctx(), &b"spot"[..]).unwrap().0;
    s.draw(
        &owner_ctx(),
        drawing(
            id,
            0,
            json!([{"whole":{"id":"pic","type":"image","fileId":image,
                "customData":{"touched":{"from":original}}}}]),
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
    assert_eq!((canvas.holds.notes, canvas.holds.files), (1, 3));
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
    for sha in [&image, &original, &picture] {
        assert!(copy.blob_path(sha).unwrap().is_file());
    }
    s.put_back(&owner_ctx(), TrashKind::Canvas, &id.to_string())
        .unwrap();
    s.trash(&owner_ctx(), TrashKind::Issue, &issue).unwrap();
    let holds = &s.trashed().unwrap().items[0].holds;
    assert_eq!((holds.canvases, holds.notes, holds.files), (1, 1, 3));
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
    for sha in [&image, &original, &picture] {
        assert!(s.blob_path(sha).is_err());
    }
    s.read(|conn| {
        for table in [
            "canvas_files",
            "canvas_links",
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
    let events = set(&owner, &none, &pick).unwrap();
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
}

#[test]
fn a_link_leads_only_to_whoever_may_see_the_canvas_and_a_chat_gets_each_change_once() {
    use nonlinear_wire::{Change, Edit, Field, TrashKind, What};
    let b = Bench::quick();
    let a = b.agent("agent-a", "test");
    let s = &b.store;
    s.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let away = common::edits::agent_in(&b, "agent-b", &["OTH"]);
    let new = nonlinear_wire::NewIssue {
        team: Some("OTH".into()),
        ..common::new_issue("Build it")
    };
    let there = common::create(&b, new);
    let title = "Lock screen".into();
    let sketch = CanvasOf::Issue(b.issue("Sketch"));
    let canvas = |of: &CanvasOf, title: String| {
        let of = of.clone();
        s.add_canvas(&owner_ctx(), NewCanvas { of, title }).unwrap()
    };
    let own = canvas(&CanvasOf::Issue(there.clone()), "Its own".into());
    let id = canvas(&sketch, title);
    let frame = json!([{"add":{"type":"frame","name":"Two buttons","x":0,"y":0}}]);
    let mut first = drawing(id, 0, frame);
    first.say = "Added a screen".into();
    s.draw(&a.ctx(), first).unwrap();
    let chat = nonlinear_core::testing::chat_with_file(s, b"photo").0;
    let edit = |id, to| {
        let (field, from) = (Field::Links, json!(null));
        let (what, changes) = (What::Canvas(id), vec![Change { field, from, to }]);
        s.edit(&owner_ctx(), &[Edit { what, changes }]).unwrap()
    };
    let to_chat = |on: Option<u32>| json!({"to":{"chat":chat},"thing":on});
    let to_issue = json!({"to":{"issue":there},"thing":1});
    let made = edit(id, json!({"add":[to_chat(None), to_issue]}));

    let on = |actor| s.canvases(actor, CanvasOf::Issue(there.clone())).unwrap();
    let links = || s.canvas(Actor::Owner, id, None).unwrap().canvas.links;
    assert_eq!(links().len(), 2);
    // Whoever works only over there can read the issue, and hears nothing of the canvas. However
    // many are linked there, they don't take the place of its own.
    for n in 0..4 {
        let more = canvas(&sketch, format!("More {n}"));
        edit(more, json!({"add":[{"to":{"issue":there},"thing":null}]}));
    }
    let seen: Vec<_> = on(away.ctx().actor).iter().map(|one| one.id).collect();
    assert_eq!(seen, [own]);
    let brief = s.brief(&away.ctx(), &there, None).unwrap();
    assert!(brief.contains("Its own") && !brief.contains("Lock screen"));
    assert!(
        s.brief(&a.ctx(), &there, None)
            .unwrap()
            .contains("linked #1")
    );
    // And an agent never hears of a chat.
    let shown = s.canvases(a.ctx().actor, CanvasOf::All).unwrap();
    assert!(shown.iter().all(|one| one.links.is_empty()));

    let new = || s.canvases_of_chat(chat).unwrap().remove(0);
    assert_eq!((new().sent, new().says), (0, vec!["Added a screen".into()]));
    s.canvas_was_sent(chat, id, None, 1).unwrap();
    assert_eq!((new().sent, new().says.len()), (1, 0));
    // One screen of it that is linked there too has still to go along.
    let one = edit(id, json!({"add":[to_chat(Some(1))]}));
    s.canvas_was_sent(chat, id, None, 1).unwrap();
    let sent = s.canvases_of_chat(chat).unwrap();
    assert_eq!(sent.iter().map(|one| one.sent).collect::<Vec<_>>(), [1, 0]);
    s.undo(&owner_ctx(), one[0], None).unwrap();

    // Taking back one link leaves the others alone, also while the issue is in the trash.
    let chat_off = edit(id, json!({"remove":[to_chat(None)]}));
    s.trash(&owner_ctx(), TrashKind::Issue, &there).unwrap();
    assert!(links().is_empty());
    s.undo(&owner_ctx(), chat_off[0], None).unwrap();
    s.put_back(&owner_ctx(), TrashKind::Issue, &there).unwrap();
    assert_eq!(links().len(), 2);
    s.trash(&owner_ctx(), TrashKind::Issue, &there).unwrap();
    s.undo(&owner_ctx(), made[0], None).unwrap();
    s.put_back(&owner_ctx(), TrashKind::Issue, &there).unwrap();
    assert!(links().is_empty() && s.canvases_of_chat(chat).unwrap().is_empty());
}
