//! A draft and a second writer must never silently cover one another.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::bin::{empty, open, trash};
use nonlinear_core::restore_into;
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_wire::{NewPage, PageAction, WritePage, Wrote};

#[test]
fn two_writers_keep_their_words_and_retries_do_not_write_twice() {
    let b = Bench::new();
    let agent = b.agent("agent-a", "other");
    let s = &b.store;
    let base = "First paragraph.\n\nSecond paragraph.\n";
    let page = s
        .new_page(
            &owner_ctx(),
            &NewPage {
                name: "Notes".into(),
                text: base.into(),
                ..Default::default()
            },
        )
        .unwrap();
    let mut w = WritePage {
        page,
        text: base.replace("First", "My first"),
        ..Default::default()
    };
    assert!(matches!(
        s.write_page(&agent.ctx(), &w).unwrap(),
        Wrote::WhichStart
    ));
    w.start = Some(String::new());
    assert!(s.write_page(&agent.ctx(), &w).is_err());
    s.page(&agent.ctx(), page, None).unwrap();
    w.start = Some(base.into());
    let once = owner_ctx();
    let first = s.write_page(&once, &w).unwrap();
    let other = WritePage {
        page,
        text: base.replace("Second", "Their second"),
        ..Default::default()
    };
    assert!(matches!(
        s.write_page(&agent.ctx(), &other).unwrap(),
        Wrote::Done { .. }
    ));
    assert_eq!(s.write_page(&once, &w).unwrap(), first);
    let now = s.page(&owner_ctx(), page, None).unwrap();
    assert_eq!(now.text, "My first paragraph.\n\nTheir second paragraph.\n");
    // The last save on the page was ours, but the second paragraph is still theirs.
    s.write_page(
        &owner_ctx(),
        &WritePage {
            page,
            text: now.text.replace("My first", "Revised first"),
            start: Some(now.text),
            ..Default::default()
        },
    )
    .unwrap();
    w.text = base.replace("Second", "My second");
    let Wrote::Done { beside, .. } = s.write_page(&owner_ctx(), &w).unwrap() else {
        panic!()
    };
    assert!(!beside.is_empty());
    let now = s.page(&owner_ctx(), page, None).unwrap();
    assert!(now.text.contains("My second"));
    assert_eq!(now.beside[0].author, "agent-a");
    let edited = now.text.replace("My second", "My revised second");
    s.write_page(
        &owner_ctx(),
        &WritePage {
            page,
            start: Some(now.text),
            text: edited,
            ..Default::default()
        },
    )
    .unwrap();
    let now = s.page(&owner_ctx(), page, None).unwrap();
    assert!(
        now.beside[0]
            .place
            .text
            .as_deref()
            .unwrap()
            .contains("Their second")
    );
    s.change_page(
        &owner_ctx(),
        page,
        &PageAction::Settle {
            id: now.beside[0].id,
            how: nonlinear_wire::Settle::Both,
            from: now.sha,
        },
    )
    .unwrap();
    let resolved = s.page(&agent.ctx(), page, None).unwrap();
    assert!(resolved.text.contains("My revised second") && resolved.text.contains("Their second"));
    assert!(s.page(&owner_ctx(), page, None).unwrap().beside.is_empty());
    assert!(matches!(
        s.write_page(
            &agent.ctx(),
            &WritePage {
                page,
                ..Default::default()
            }
        )
        .unwrap(),
        Wrote::LeavesOut { .. }
    ));
    s.change_page(
        &owner_ctx(),
        page,
        &PageAction::Access {
            private: true,
            only_owner_writes: true,
            suggests: false,
            from: None,
        },
    )
    .unwrap();
    assert!(s.page(&agent.ctx(), page, None).is_err());
    assert!(s.pages(&agent.ctx(), None, "paragraph").unwrap().is_empty());
    assert!(s.write_page(&agent.ctx(), &other).is_err());
}

#[test]
fn a_hidden_parent_hides_its_children_and_a_restore_keeps_the_links() {
    use nonlinear_wire::TrashKind;
    let b = Bench::new();
    let s = &b.store;
    let agent = b.agent("agent-a", "other");
    let parent = s
        .new_page(
            &owner_ctx(),
            &NewPage {
                name: "Plans".into(),
                ..Default::default()
            },
        )
        .unwrap();
    let child = s
        .new_page(
            &owner_ctx(),
            &NewPage {
                name: "Schedule".into(),
                parent: Some(parent),
                text: "See [[Plans]]".into(),
                ..Default::default()
            },
        )
        .unwrap();
    assert!(
        s.move_page(&owner_ctx(), parent, Some(child), None)
            .is_err()
    );
    assert_eq!(
        s.pages(&agent.ctx(), None, "schedule plans").unwrap().len(),
        1
    );
    assert_eq!(
        s.search_for(&agent.ctx(), "schedule plans", 10).unwrap()[0].id,
        child.to_string()
    );
    s.change_page(
        &owner_ctx(),
        parent,
        &PageAction::Access {
            private: true,
            only_owner_writes: true,
            suggests: false,
            from: None,
        },
    )
    .unwrap();
    assert!(s.page(&agent.ctx(), child, None).is_err());
    assert!(s.page_versions(&agent.ctx(), child).is_err());
    // Only the owner compares versions, whatever an agent may read.
    assert!(s.page_compare(&agent.ctx(), child, 1).is_err());
    let share = PageAction::Access {
        private: false,
        only_owner_writes: false,
        suggests: false,
        from: None,
    };
    assert!(s.change_page(&owner_ctx(), child, &share).is_err());
    let inside = s
        .new_page(
            &owner_ctx(),
            &NewPage {
                name: "Details".into(),
                parent: Some(child),
                ..Default::default()
            },
        )
        .unwrap();
    assert!(s.pages_for_export(&owner_ctx(), None).unwrap().is_empty());
    let exported = s.pages_for_export(&owner_ctx(), Some(parent)).unwrap();
    assert_eq!(
        exported.iter().map(|p| p.id).collect::<Vec<_>>(),
        [parent, child, inside]
    );
    assert_eq!(
        s.before_trash(TrashKind::Page, &parent.to_string())
            .unwrap()
            .holds
            .pages,
        2
    );
    assert!(
        s.search_for(&agent.ctx(), "Schedule", 10)
            .unwrap()
            .is_empty()
    );
    let pages = [parent, child].map(|id| nonlinear_wire::TrashId {
        kind: TrashKind::Page,
        id: id.to_string(),
    });
    let events = s
        .trash_all(&owner_ctx(), &pages.clone().map(Into::into))
        .unwrap();
    s.undo(&owner_ctx(), events[0], None).unwrap();
    s.trash(&owner_ctx(), TrashKind::Page, &child.to_string())
        .unwrap();
    s.trash(&owner_ctx(), TrashKind::Page, &parent.to_string())
        .unwrap();
    assert!(s.page(&owner_ctx(), child, None).is_err());
    let late = b.issue("Late link");
    s.comment(&owner_ctx(), &late, "See [[Schedule]]").unwrap();
    let [parent_id, child_id] = pages;
    s.put_all_back(&owner_ctx(), &[child_id, parent_id])
        .unwrap();
    s.change_page(
        &owner_ctx(),
        parent,
        &PageAction::Rename {
            from: "Plans".into(),
            name: "Plan".into(),
        },
    )
    .unwrap();
    assert_eq!(
        s.page(&owner_ctx(), parent, None).unwrap().links,
        vec![child]
    );
    s.change_page(&owner_ctx(), parent, &share).unwrap();
    assert!(s.page(&agent.ctx(), inside, None).is_ok());
    let issue = b.issue("Follows the plan");
    let comment = s
        .comment(&owner_ctx(), &issue, "See [[Plan#Dates|the dates]].")
        .unwrap();
    assert_eq!(s.page_named_in(&owner_ctx(), parent).unwrap().len(), 1);
    assert_eq!(s.page_named_in(&owner_ctx(), child).unwrap().len(), 1);
    s.change_page(
        &owner_ctx(),
        parent,
        &PageAction::Rename {
            from: "Plan".into(),
            name: "Dates".into(),
        },
    )
    .unwrap();
    assert_eq!(s.page_named_in(&owner_ctx(), parent).unwrap().len(), 1);
    let replacement = s
        .new_page(
            &owner_ctx(),
            &NewPage {
                name: "Plan".into(),
                ..Default::default()
            },
        )
        .unwrap();
    let newer = s.comment(&owner_ctx(), &issue, "[[Plan]]").unwrap();
    let mut targets = s.issue_page_links(&owner_ctx(), &issue).unwrap();
    targets.sort();
    assert_eq!(
        targets,
        [
            (Some(comment), "Plan".into(), parent),
            (Some(newer), "Plan".into(), replacement)
        ]
    );
    assert!(s.issue_page_links(&agent.ctx(), &issue).is_err());
    let linked = s.page(&owner_ctx(), child, None).unwrap();
    assert_eq!(linked.text, "See [[Plans]]");
    assert_eq!(linked.targets, vec![("Plans".to_string(), parent)]);
}

#[test]
fn a_second_write_can_revert_the_first_even_after_reading_history() {
    let b = Bench::new();
    let agent = b.agent("agent-a", "other");
    let s = &b.store;
    let page = s
        .new_page(
            &agent.ctx(),
            &NewPage {
                name: "Notes".into(),
                text: "A\n\nB".into(),
                ..Default::default()
            },
        )
        .unwrap();
    // Both writers make the same first edit. The next one starts from there.
    let first = WritePage {
        page,
        text: "A1\n\nB".into(),
        ..Default::default()
    };
    s.write_page(
        &owner_ctx(),
        &WritePage {
            start: Some("A\n\nB".into()),
            ..first.clone()
        },
    )
    .unwrap();
    let at = s.newest().unwrap();
    assert!(matches!(
        s.write_page(&agent.ctx(), &first).unwrap(),
        Wrote::Done { version: None, .. }
    ));
    assert_eq!(s.newest().unwrap(), at);
    assert_eq!(s.page_versions(&owner_ctx(), page).unwrap().len(), 2);
    for text in ["A\n\nB1", "A1\n\nB"] {
        let w = WritePage {
            page,
            text: text.into(),
            ..Default::default()
        };
        assert!(matches!(
            s.write_page(&agent.ctx(), &w).unwrap(),
            Wrote::Done { .. }
        ));
        assert_eq!(s.page(&owner_ctx(), page, None).unwrap().text, text);
        s.page(&agent.ctx(), page, Some(1)).unwrap();
    }
}

#[test]
fn taking_a_disputed_paragraph_keeps_its_neighbors() {
    let b = Bench::new();
    let s = &b.store;
    let agent = b.agent("agent-a", "other");
    let base = "First\n\nMiddle\n\nLast";
    for mine in ["First\n\nLast", "First\n\nFirst\n\nLast"] {
        let page = s
            .new_page(
                &agent.ctx(),
                &NewPage {
                    name: "Notes".into(),
                    text: base.into(),
                    ..Default::default()
                },
            )
            .unwrap();
        s.write_page(
            &agent.ctx(),
            &WritePage {
                page,
                text: base.replace("Middle", "Edited"),
                ..Default::default()
            },
        )
        .unwrap();
        s.write_page(
            &owner_ctx(),
            &WritePage {
                page,
                start: Some(base.into()),
                text: mine.into(),
                ..Default::default()
            },
        )
        .unwrap();
        let now = s.page(&owner_ctx(), page, None).unwrap();
        assert_eq!(now.beside.len(), 1, "{now:?}");
        s.change_page(
            &owner_ctx(),
            page,
            &PageAction::Settle {
                id: now.beside[0].id,
                how: nonlinear_wire::Settle::Take,
                from: now.sha,
            },
        )
        .unwrap();
        assert_eq!(
            s.page(&owner_ctx(), page, None).unwrap().text,
            "First\n\nEdited\n\nLast"
        );
    }
}

/// What somebody puts on a page is kept like an attachment. Only who may read the page gets at it,
/// however they ask, and a passage that moves to another page takes its picture along.
#[test]
fn a_file_of_a_page_is_as_safe_and_as_private_as_the_page() {
    use nonlinear_wire::TrashKind;
    let b = Bench::new();
    let s = &b.store;
    let agent = b.agent("agent-a", "other");
    let new = |name: &str, private| NewPage {
        name: name.into(),
        private,
        ..Default::default()
    };
    let mine = s.new_page(&owner_ctx(), &new("Mine", true)).unwrap();
    let ours = s.new_page(&owner_ctx(), &new("Ours", false)).unwrap();
    let (sha, _) = s.save_blob(&owner_ctx(), &b"a cup"[..]).unwrap();
    let cup = s
        .attach_to_page(&owner_ctx(), mine, "image.png", &sha, None, None)
        .unwrap();
    let added = common::newest_event(&b);
    let back = s.undo(&owner_ctx(), added, None).unwrap();
    assert!(s.page_file(&owner_ctx(), cup.id).is_err());
    let restored = s.undo(&owner_ctx(), back.events[0], None).unwrap();
    // The next pasted picture has the same name and is another one.
    let (other, _) = s.save_blob(&owner_ctx(), &b"a pot"[..]).unwrap();
    let pot = s
        .attach_to_page(&owner_ctx(), mine, "image.png", &other, None, None)
        .unwrap();
    assert_ne!(cup.id, pot.id);
    let shown = format!("![A cup](/file/{}#width=50)\n", cup.id);
    let write = |ctx: &nonlinear_core::Ctx, page, from: &str, text: &str| {
        let done = s.write_page(
            ctx,
            &WritePage {
                page,
                start: (ctx.actor == nonlinear_core::Actor::Owner).then(|| from.into()),
                text: text.into(),
                ..Default::default()
            },
        );
        assert!(matches!(done.unwrap(), Wrote::Done { .. }));
    };
    write(&owner_ctx(), mine, "", &shown);
    assert!(s.undo(&owner_ctx(), restored.events[0], None).is_err());

    // The number can be guessed, and written down. Neither shows an agent what is private, and
    // neither does it when the owner changes something else on that page.
    let can_see = || {
        [
            s.attached_file_for(&agent.ctx(), cup.id, None).is_ok(),
            s.outside_chats(&agent.ctx(), &sha, false).is_ok(),
        ]
    };
    assert_eq!(can_see(), [false; 2]);
    s.page(&agent.ctx(), ours, None).unwrap();
    write(&agent.ctx(), ours, "", &shown);
    write(&owner_ctx(), ours, &shown, &format!("{shown}\nMore.\n"));
    assert_eq!(can_see(), [false; 2]);
    assert!(
        s.attach_to_page(&agent.ctx(), mine, "a.png", &sha, None, None)
            .is_err()
    );
    // This other page also names the cup before the agent can read it.
    let page = s
        .new_page(&owner_ctx(), &new("Destination", false))
        .unwrap();
    s.page(&agent.ctx(), page, None).unwrap();
    let base = format!("First paragraph with [cup](/file/{}).", cup.id);
    write(&agent.ctx(), page, "", &base);

    // The owner moves the passage over.
    write(&owner_ctx(), ours, &format!("{shown}\nMore.\n"), "More.\n");
    write(&owner_ctx(), ours, "More.\n", &format!("More.\n\n{shown}"));
    assert_eq!(can_see(), [true; 2]);

    // An alternative may bring only the pictures its writer could read.
    let source = s.new_page(&owner_ctx(), &new("Source", false)).unwrap();
    let (image, _) = s.save_blob(&owner_ctx(), &b"diagram"[..]).unwrap();
    let diagram = s
        .attach_to_page(&owner_ctx(), source, "diagram.png", &image, None, None)
        .unwrap();
    write(&owner_ctx(), page, &base, "My paragraph.");
    let before = s.page(&owner_ctx(), page, None).unwrap().line;
    b.clock.advance(1000);
    let alternative = format!(
        "Their paragraph with [cup](/file/{}), [diagram](/file/{}) and [guess](/file/{}).",
        cup.id, diagram.id, pot.id
    );
    s.write_page(
        &agent.ctx(),
        &WritePage {
            page,
            text: alternative.clone(),
            beside: true,
            take_out: true,
            ..Default::default()
        },
    )
    .unwrap();
    let now = s.page(&owner_ctx(), page, None).unwrap();
    assert!(now.files.is_empty());
    // Leaving another version beside the text hasn't edited the text itself.
    assert_eq!((now.line.writer, now.line.at), (before.writer, before.at));
    trash(&b, TrashKind::Page, source);
    empty(&b, &[(TrashKind::Page, &source)]);
    assert!(s.page_file(&agent.ctx(), diagram.id).is_err());
    write(
        &owner_ctx(),
        page,
        &now.text,
        &format!("{}\n\nMore.", now.text),
    );
    let now = s.page(&owner_ctx(), page, None).unwrap();
    s.change_page(
        &owner_ctx(),
        page,
        &PageAction::Settle {
            id: now.beside[0].id,
            how: nonlinear_wire::Settle::Both,
            from: now.sha,
        },
    )
    .unwrap();
    let settled = s.page(&agent.ctx(), page, None).unwrap();
    assert!(settled.text.contains(&alternative));
    assert_eq!(
        settled.files.iter().map(|f| f.id).collect::<Vec<_>>(),
        [cup.id, diagram.id]
    );
    let export = s.pages_for_export(&owner_ctx(), Some(page)).unwrap();
    assert_eq!(
        export[0].files.iter().map(|f| f.id).collect::<Vec<_>>(),
        [cup.id, diagram.id]
    );
    assert!(s.page_file(&agent.ctx(), diagram.id).is_ok());
    assert!(s.page_file(&agent.ctx(), pot.id).is_err());

    // Everybody can read a notice, so it doesn't say what a file of a page is called.
    let whole = s.blob_path(&other).unwrap();
    std::fs::remove_file(&whole).unwrap();
    s.back_up().unwrap();
    let notices = s.open_asks().unwrap();
    let says = notices.iter().find(|ask| ask.question.contains("Missing"));
    let says = &says.unwrap().question;
    let number = format!("a file of a page (file {})", pot.id);
    assert!(
        says.contains(&number) && !says.contains("image.png"),
        "{says}"
    );
    s.save_blob(&owner_ctx(), &b"a pot"[..]).unwrap();

    // Nobody attached it to an issue, and it stays all the same, in backups too.
    b.clock.advance(3 * 24 * 60 * 60_000);
    s.forget_unattached().unwrap();
    let backup = s.back_up().unwrap();
    let new = tempfile::tempdir().unwrap();
    let folder = new.path().join("data");
    restore_into(&backup.dir, &folder).unwrap();
    let again = open(&folder);
    let file = again.attached_file(pot.id, None).unwrap();
    assert!(again.blob_path(&file.sha).is_ok());
    // What a backup lacks is said in a notice, too.
    let kept = backup.dir.parent().unwrap().join("files");
    std::fs::remove_file(kept.join(&other[..2]).join(&other)).unwrap();
    let lacks = restore_into(&backup.dir, &new.path().join("other")).unwrap();
    assert_eq!(lacks.missing, [number]);

    // One of them alone.
    let id = pot.id.to_string();
    s.trash(&owner_ctx(), TrashKind::File, &id).unwrap();
    assert_eq!(s.trashed().unwrap().items.len(), 1);
    trash(&b, TrashKind::Page, mine);
    assert!(s.put_back(&owner_ctx(), TrashKind::File, &id).is_err());
    s.put_back(&owner_ctx(), TrashKind::Page, &mine.to_string())
        .unwrap();
    s.put_back(&owner_ctx(), TrashKind::File, &id).unwrap();

    trash(&b, TrashKind::Page, mine);
    assert!(s.trash(&owner_ctx(), TrashKind::File, &id).is_err());
    assert_eq!(s.trashed().unwrap().items[0].holds.files, 2);
    assert!(s.attached_file(pot.id, None).is_err());
    assert!(s.attached_file(cup.id, None).is_ok());
    empty(&b, &[(TrashKind::Page, &mine)]);
    assert!(s.blob_path(&other).is_err(), "nothing else has the pot");
    assert!(s.blob_path(&sha).is_ok(), "the cup is on another page");
    assert_eq!(can_see(), [true; 2]);
}

/// A page can be moved without a look at who sees it. So it never becomes readable that way, and
/// ⌘Z puts all of it back.
#[test]
fn a_moved_page_shows_nobody_more_and_goes_back_to_its_place() {
    let b = Bench::new();
    let s = &b.store;
    let agent = b.agent("agent-a", "other");
    let new = |name: &str, parent, private| {
        let new = NewPage {
            name: name.into(),
            parent,
            private,
            ..Default::default()
        };
        s.new_page(&owner_ctx(), &new).unwrap()
    };
    let secret = new("Secret", None, true);
    let inside = new("Inside", Some(secret), false);
    let deep = new("Deep", Some(inside), false);
    let [one, two, three] = ["One", "Two", "Three"].map(|name| new(name, None, false));
    let order = |of| {
        let all = s.pages(&owner_ctx(), None, "").unwrap();
        let its = all.into_iter().filter(|page| page.parent == of);
        its.map(|page| page.id).collect::<Vec<_>>()
    };
    let go = |page, parent, above| s.move_page(&owner_ctx(), page, parent, above);
    assert_eq!(order(None), [secret, one, two, three]);
    go(three, None, Some(one)).unwrap();
    assert_eq!(order(None), [secret, three, one, two]);
    assert!(go(secret, Some(deep), None).is_err());
    assert!(s.move_page(&agent.ctx(), two, None, Some(one)).is_err());

    let reads = |page| s.page(&agent.ctx(), page, None).is_ok();
    let events = go(inside, None, Some(two)).unwrap();
    assert_eq!(order(None), [secret, three, one, inside, two]);
    assert_eq!([reads(inside), reads(deep)], [false, false]);
    // Whoever takes that back finds the page as it was, and not marked as private by itself.
    s.undo(&owner_ctx(), events[0], None).unwrap();
    assert_eq!(order(Some(secret)), [inside]);
    // A copy comes with the pages in it, below its original, and shows nobody more either.
    let ctx = owner_ctx();
    let copy = s.duplicate_page(&ctx, secret).unwrap();
    let copied = s.owner_event(ctx.request_id.unwrap()).unwrap().unwrap();
    assert_eq!(order(None), [secret, copy, three, one, two]);
    let twin = order(Some(copy))[0];
    assert_eq!(order(Some(twin)).len(), 1);
    assert_eq!([reads(copy), reads(twin)], [false, false]);
    let removed = s.undo(&owner_ctx(), copied, None).unwrap();
    assert!(!order(None).contains(&copy));
    assert!(s.page(&owner_ctx(), twin, None).is_err());
    s.undo(&owner_ctx(), removed.events[0], None).unwrap();
    assert_eq!(order(Some(copy)), [twin]);
    let open = PageAction::Access {
        private: false,
        only_owner_writes: false,
        suggests: false,
        from: None,
    };
    s.change_page(&owner_ctx(), secret, &open).unwrap();
    assert_eq!([reads(inside), reads(deep)], [true, true]);
    assert!(go(inside, None, None).unwrap().len() == 1 && reads(inside));

    // Nor does the way back, whatever has become of the pages since.
    let hidden = PageAction::Access {
        private: true,
        only_owner_writes: false,
        suggests: false,
        from: None,
    };
    let undone = |events: Vec<i64>| s.undo(&owner_ctx(), events[0], None).unwrap().message;
    let out = go(deep, None, None).unwrap();
    s.change_page(&owner_ctx(), deep, &hidden).unwrap();
    let says = undone(out);
    assert_eq!((order(Some(inside)), reads(deep)), (vec![deep], false));
    assert!(says.contains("Who can see it stays as it is now"), "{says}");

    s.change_page(&owner_ctx(), secret, &hidden).unwrap();
    let child = new("Child", Some(secret), false);
    let out = go(child, None, None).unwrap();
    s.change_page(&owner_ctx(), secret, &open).unwrap();
    undone(out);
    assert!(order(Some(secret)).contains(&child) && !reads(child));

    // Two that differ only in their capitals would be one for a link.
    s.new_page(
        &owner_ctx(),
        &NewPage {
            name: "ONE COPY".into(),
            ..Default::default()
        },
    )
    .unwrap();
    let named = |id| s.page(&owner_ctx(), id, None).unwrap().line.name;
    assert_eq!(
        named(s.duplicate_page(&owner_ctx(), one).unwrap()),
        "One copy 2"
    );
    let long = new(&"é".repeat(500), None, false);
    let copy = named(s.duplicate_page(&owner_ctx(), long).unwrap());
    assert!(copy.ends_with("é copy") && copy.chars().count() == 500);

    // A link leads where the original's leads, also after that page got another name.
    let see = NewPage {
        name: "Links".into(),
        text: "See [[Three]]".into(),
        ..Default::default()
    };
    let see = s.new_page(&owner_ctx(), &see).unwrap();
    let rename = PageAction::Rename {
        from: "Three".into(),
        name: "Third".into(),
    };
    s.change_page(&owner_ctx(), three, &rename).unwrap();
    new("Three", None, false);
    let copy = s.duplicate_page(&owner_ctx(), see).unwrap();
    let leads = |id| s.page(&owner_ctx(), id, None).unwrap().targets;
    assert_eq!(leads(copy), leads(see));
}

/// Somebody typed the lines, or an agent did. What nobody understands is said and stays, and what
/// is gone lists nothing instead of everything.
#[test]
fn a_live_list_shows_an_agent_only_its_issues_and_keeps_every_line() {
    let b = Bench::new();
    let s = &b.store;
    let ours = b.issue("Ours");
    s.add_team(&owner_ctx(), "SEC", "Secret").unwrap();
    let mut new = common::new_issue("Theirs");
    new.team = Some("SEC".into());
    let theirs = s.file_issue(&owner_ctx(), new, true, &[]).unwrap();
    let agent = b.agent("agent-a", "other");
    let ids = |ctx: &nonlinear_core::Ctx, text: &str| {
        let block = s.issues_block(ctx, text).unwrap();
        let ids: Vec<_> = block.rows.into_iter().map(|row| row.id).collect();
        (ids, block.unknown)
    };
    assert_eq!(ids(&owner_ctx(), ""), (vec![ours.clone(), theirs], vec![]));
    assert_eq!(
        ids(&owner_ctx(), "team: tst\nmood: good"),
        (vec![ours.clone()], vec!["mood: good".into()])
    );
    assert_eq!(
        ids(&owner_ctx(), "label: gone"),
        (vec![], vec!["label: gone".into()])
    );
    for odd in ["none", "soon"] {
        let line = format!("in status for more than: {odd}");
        assert_eq!(ids(&owner_ctx(), &line), (vec![], vec![line]));
    }
    let crew = nonlinear_core::What::Crew(agent.id);
    let one = serde_json::json!(["TST"]);
    common::edits::change_it(
        &b,
        crew,
        nonlinear_core::Field::Teams,
        serde_json::json!([]),
        one,
    )
    .unwrap();
    assert_eq!(ids(&agent.ctx(), "").0, [ours]);

    let text = "mood: good\npriority:  urgent,high\nlabel: gone\nstatus not: To do";
    let block = s.issues_block(&owner_ctx(), text).unwrap();
    let write = |filter: &[serde_json::Value]| s.issues_lines(text, None, None, filter).unwrap();
    assert_eq!(write(&block.filter), text);
    let low = serde_json::json!({"by":"priority","is":true,"any":[4]});
    assert_eq!(
        write(std::slice::from_ref(&low)),
        "mood: good\npriority: low"
    );
    // A label with another name by now lists nothing. A change beside it doesn't widen the list.
    let gone = block.filter.iter().find(|one| one["by"] == "label");
    assert_eq!(
        write(&[low, gone.unwrap().clone()]),
        "mood: good\npriority: low\nlabel: gone"
    );
    // Neither does one beside a team or a view that is gone, unless another one is chosen.
    let text = "team: OLD\nview: Gone";
    assert_eq!(s.issues_lines(text, None, None, &[]).unwrap(), text);
    let other = s.issues_lines(text, Some("TST"), None, &[]).unwrap();
    assert_eq!(other, "team: TST\nview: Gone");

    for name in ["A \"B\"", "\"A\", B", "\"A\""] {
        let project = b
            .store
            .add_project(&owner_ctx(), common::edits::new_project(name))
            .unwrap();
        let of = serde_json::json!({"by":"project","is":true,"any":[project]});
        let text = s.issues_lines("", None, None, &[of]).unwrap();
        let block = s.issues_block(&owner_ctx(), &text).unwrap();
        assert_eq!(
            block.filter[0]["any"],
            serde_json::json!([project]),
            "{text}"
        );
        assert!(block.unknown.is_empty(), "{text}");
    }
    let project = s
        .add_project(&owner_ctx(), common::edits::new_project("Hidden"))
        .unwrap();
    s.save_milestone(
        &owner_ctx(),
        None,
        &nonlinear_wire::MilestoneForm {
            project,
            name: "First".into(),
            ..Default::default()
        },
        None,
    )
    .unwrap();
    let mut new = common::new_issue("To hide");
    new.kind = Some("Task".into());
    new.area = Some("Filing".into());
    new.labels = vec!["Local".into()];
    s.file_issue(&owner_ctx(), new, true, &[]).unwrap();
    let lines = "project: Hidden\nmilestone: First\ntype: Task\narea: Filing\nlabel: Local";
    assert!(ids(&owner_ctx(), lines).1.is_empty());
    common::bin::trash(&b, nonlinear_core::TrashKind::Team, "TST");
    assert_eq!(
        ids(&owner_ctx(), lines).1,
        lines.lines().collect::<Vec<_>>()
    );
}

#[test]
fn a_section_is_found_by_what_its_heading_says() {
    let b = Bench::new();
    let s = &b.store;
    let text = "## Overview ##\n\nOne.\n\nGoals\n---\n\nTwo.\n\n  ## Next\n\nThree.\n";
    let page = s
        .new_page(
            &owner_ctx(),
            &NewPage {
                name: "Plan".into(),
                text: text.into(),
                ..Default::default()
            },
        )
        .unwrap();
    for (name, says) in [("Overview", "One."), ("Goals", "Two."), ("Next", "Three.")] {
        let part = s
            .page_section(&owner_ctx(), page, None, Some(name))
            .unwrap();
        assert_eq!(part.text.trim(), says, "{name}");
    }
}

#[test]
fn a_reply_between_parts_cannot_hide_a_page_note() {
    use nonlinear_wire::{NewNote, NotesOf, PinnedTo};
    let b = Bench::quick();
    let agent = b.agent("agent-a", "one");
    let s = &b.store;
    let page = s
        .new_page(
            &owner_ctx(),
            &NewPage {
                name: "Plan".into(),
                text: "Here.".into(),
                ..Default::default()
            },
        )
        .unwrap();
    let add = |body: &str| {
        s.add_note(
            &owner_ctx(),
            NewNote {
                pin: PinnedTo::Page {
                    page,
                    version: 1,
                    from: 1,
                    to: 1,
                    quote: Default::default(),
                    seen: None,
                },
                body: body.into(),
                for_who: Some("agent-a".into()),
                picture: None,
                plain: None,
            },
        )
        .unwrap()
    };
    let older = add("First?");
    let newer = add("Second?");
    let part = |before| {
        s.notes_part(
            owner_ctx().actor,
            NotesOf::PagePart {
                page,
                before,
                limit: 1,
                selected: None,
            },
        )
        .unwrap()
    };
    assert_eq!(part(None).lines[0].id, newer);
    s.answer_note(&agent.ctx(), older, "Yes.", false, None)
        .unwrap();
    let next = part(Some(newer));
    assert_eq!(next.lines.first().map(|n| n.id), Some(older));
    assert_eq!(next.attention, [older]);
    assert_eq!(part(None).through, 2);
}

#[test]
fn a_page_note_moves_with_the_lines_and_never_outlives_access() {
    use nonlinear_wire::{Found, NewNote, NotesOf, PinnedTo};
    let b = Bench::quick();
    let agent = b.agent("agent-a", "one");
    let s = &b.store;
    let project = s
        .add_project(&owner_ctx(), common::edits::new_project("Manual"))
        .unwrap();
    s.set_bell(
        &owner_ctx(),
        &nonlinear_wire::BellTarget::Project(project),
        nonlinear_wire::Bell::Everything,
    )
    .unwrap();
    let base = "Beginning.\n\nHere are the words.\n";
    let page = s
        .new_page(
            &owner_ctx(),
            &NewPage {
                name: "Instructions".into(),
                project: Some(project),
                text: base.into(),
                ..Default::default()
            },
        )
        .unwrap();
    let pin = PinnedTo::Page {
        page,
        version: 1,
        from: 3,
        to: 3,
        quote: Default::default(),
        seen: None,
    };
    let id = s
        .add_note(
            &owner_ctx(),
            NewNote {
                pin,
                body: "Is this clear?".into(),
                for_who: Some("agent-a".into()),
                picture: None,
                plain: None,
            },
        )
        .unwrap();
    let actor = agent.ctx().actor;
    let find = |words| {
        s.find(&agent.ctx(), words, 0, nonlinear_wire::How::Words, false)
            .unwrap()
            .hits
    };
    assert_eq!(find("clear")[0].at.id, id);
    assert_eq!(find("Beginning")[0].at.id, page);
    assert_eq!(
        s.pages(&agent.ctx(), None, "Instructions").unwrap()[0].id,
        page
    );
    // A search result is not the full version a shift needs before writing.
    assert!(matches!(
        s.write_page(
            &agent.ctx(),
            &WritePage {
                page,
                text: base.into(),
                ..Default::default()
            }
        )
        .unwrap(),
        Wrote::WhichStart
    ));
    assert_eq!(s.canvas_news(actor, None, None).unwrap().page, Some(page));
    let text = format!("Added above.\n\n{base}");
    s.write_page(
        &owner_ctx(),
        &WritePage {
            page,
            start: Some(base.into()),
            text: text.clone(),
            ..Default::default()
        },
    )
    .unwrap();
    assert_eq!(s.page(&owner_ctx(), page, None).unwrap().text, text);
    let notes = s.notes(actor, NotesOf::Page(page)).unwrap();
    assert_eq!(notes[0].found, Found::Sure);
    assert!(
        matches!(&notes[0].pin, PinnedTo::Page { from: 5, quote, .. } if quote.lines == "Here are the words.")
    );
    assert!(
        s.answer_note(&agent.ctx(), id, "Yes.", true, Some("3"))
            .is_err()
    );
    let messages = || {
        s.inbox(nonlinear_wire::InboxFilter::Happened, None, 50)
            .unwrap()
    };
    assert_eq!(messages().numbers.unread, 0);
    s.answer_note(&agent.ctx(), id, "Yes.", true, Some("2"))
        .unwrap();
    let sent = messages();
    assert_eq!(sent.numbers.unread, 1);
    let line = &sent.lines[0];
    assert_eq!(line.reason.as_deref(), Some("In Manual"));
    let link = line.page_note.as_ref().unwrap();
    assert_eq!((link.id, link.note), (page, id));
    assert_eq!(line.text.as_deref(), Some("Yes."));
    let reply = &find("Yes")[0];
    assert_eq!(reply.hit.kind, "page_note");
    assert!(reply.hit.outside);
    assert_eq!(reply.hit.id, page.to_string());
    assert!(line.outside);
    for (kind, what) in [
        (nonlinear_core::TrashKind::Page, page),
        (nonlinear_core::TrashKind::Note, id),
    ] {
        common::bin::trash(&b, kind, what);
        assert!(messages().lines.is_empty());
        assert_eq!(messages().numbers.unread, 0);
        common::bin::put_back(&b, kind, what);
        assert_eq!(messages().lines, sent.lines);
    }
    s.change_page(
        &owner_ctx(),
        page,
        &PageAction::Access {
            private: true,
            only_owner_writes: true,
            suggests: false,
            from: None,
        },
    )
    .unwrap();
    assert!(s.notes(actor, NotesOf::Page(page)).is_err());
    assert!(find("clear").is_empty());
    assert!(find("Yes").is_empty());
    let part = NotesOf::PagePart {
        page,
        before: Some(id),
        limit: 1,
        selected: None,
    };
    assert!(s.notes_part(actor, part).is_err());
    assert!(s.notes(actor, NotesOf::All).unwrap().is_empty());
    assert!(s.canvas_news(actor, None, None).unwrap().note.is_none());
    assert!(
        s.answer_note(&agent.ctx(), id, "Again.", false, None)
            .is_err()
    );
    common::bin::trash(&b, nonlinear_core::TrashKind::Note, id);
    common::bin::empty(&b, &[(nonlinear_core::TrashKind::Note, &id)]);
    assert!(messages().lines.is_empty());
}

#[test]
fn only_a_change_of_text_or_name_changes_who_edited_the_page_and_when() {
    let b = Bench::new();
    let s = &b.store;
    let agent = b.agent("agent-a", "other");
    let new = |name: &str| {
        s.new_page(
            &owner_ctx(),
            &NewPage {
                name: name.into(),
                ..Default::default()
            },
        )
        .unwrap()
    };
    let page = new("First");
    let parent = new("Parent");
    let read = || s.page(&owner_ctx(), page, None).unwrap();
    let start = read().line.at;
    let write = |text: &str| {
        s.page(&agent.ctx(), page, None).unwrap();
        assert!(matches!(
            s.write_page(
                &agent.ctx(),
                &WritePage {
                    page,
                    text: text.into(),
                    ..Default::default()
                }
            )
            .unwrap(),
            Wrote::Done { .. }
        ));
    };
    b.clock.advance(1000);
    write("One");
    let edited = read();
    assert_eq!(
        (edited.line.writer.as_str(), edited.line.at),
        ("agent-a", start + 1000)
    );
    b.clock.advance(1000);
    s.move_page(&owner_ctx(), page, Some(parent), None).unwrap();
    s.change_page(
        &owner_ctx(),
        page,
        &PageAction::Access {
            private: false,
            only_owner_writes: true,
            suggests: false,
            from: None,
        },
    )
    .unwrap();
    s.check_page(&owner_ctx(), page, None, "").unwrap();
    let still = read().line;
    assert_eq!(
        (still.writer, still.at),
        (edited.line.writer, edited.line.at)
    );
    let rename = |from: &str, name: &str| {
        s.change_page(
            &owner_ctx(),
            page,
            &PageAction::Rename {
                from: from.into(),
                name: name.into(),
            },
        )
        .unwrap()
    };
    rename("First", "Second");
    let renamed = read();
    assert_eq!(
        (renamed.line.writer.as_str(), renamed.line.at),
        ("owner", start + 2000)
    );
    assert_eq!(renamed.writers, edited.writers);
    b.clock.advance(1000);
    rename("Second", " Second ");
    assert_eq!(read().line.at, renamed.line.at);
    s.change_page(
        &owner_ctx(),
        page,
        &PageAction::Access {
            private: false,
            only_owner_writes: false,
            suggests: false,
            from: None,
        },
    )
    .unwrap();
    write("One more");
    let versions = s.page_versions(&owner_ctx(), page).unwrap();
    assert!(
        matches!(&versions[1].how, nonlinear_wire::PageHow::Renamed { from, name } if from == "First" && name == "Second")
    );
    let restore = PageAction::PutBack {
        version: renamed.version,
        from: "Second".into(),
    };
    b.clock.advance(1000);
    s.change_page(&owner_ctx(), page, &restore).unwrap();
    let now = read();
    assert_eq!(now.line.name, "First");
    assert_eq!(now.text, "One more");
    assert_eq!(now.line.at, start + 4000);
    assert!(s.change_page(&owner_ctx(), page, &restore).is_err());
}
