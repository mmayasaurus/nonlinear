//! A draft and a second writer must never silently cover one another.
#![allow(clippy::unwrap_used, clippy::expect_used)]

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
    w.text = base.replace("Second", "My second");
    let Wrote::Done { beside, .. } = s.write_page(&owner_ctx(), &w).unwrap() else {
        panic!()
    };
    assert!(!beside.is_empty());
    let now = s.page(&owner_ctx(), page, None).unwrap();
    assert!(now.text.contains("My second"));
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
    assert!(resolved.text.contains("My second") && resolved.text.contains("Their second"));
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
        s.change_page(
            &owner_ctx(),
            parent,
            &PageAction::Move {
                parent: Some(child),
                position: 0
            }
        )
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
        },
    )
    .unwrap();
    assert!(s.page(&agent.ctx(), child, None).is_err());
    assert!(s.page_versions(&agent.ctx(), child).is_err());
    assert!(
        s.search_for(&agent.ctx(), "Schedule", 10)
            .unwrap()
            .is_empty()
    );
    s.trash(&owner_ctx(), TrashKind::Page, &parent.to_string())
        .unwrap();
    assert!(s.page(&owner_ctx(), child, None).is_err());
    s.put_back(&owner_ctx(), TrashKind::Page, &parent.to_string())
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
    let linked = s.page(&owner_ctx(), child, None).unwrap();
    assert_eq!(linked.text, "See [[Plans]]");
    assert_eq!(linked.targets, vec![("Plans".to_string(), parent)]);
}
