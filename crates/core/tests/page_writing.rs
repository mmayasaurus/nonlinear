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
    // Only the owner compares versions, whatever an agent may read.
    assert!(s.page_compare(&agent.ctx(), child, 1).is_err());
    let share = PageAction::Access {
        private: false,
        only_owner_writes: false,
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
    for text in ["A1\n\nB", "A\n\nB1"] {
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
