//! A page hidden from the reader must leave no trace in a count or a brief.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_wire::{NewPage, PageAction, Show};
use serde_json::json;

fn page(b: &Bench, name: &str, parent: Option<i64>, text: &str, private: bool) -> i64 {
    b.store
        .new_page(
            &owner_ctx(),
            &NewPage {
                name: name.into(),
                text: text.into(),
                parent,
                private,
                ..Default::default()
            },
        )
        .unwrap()
}

#[test]
fn a_map_starts_at_the_named_page_and_counts_only_visible_links() {
    let b = Bench::new();
    let reader = b.agent("agent-a", "other").ctx();
    let root = page(
        &b,
        "Returns",
        None,
        "# Start\n\nKeep the receipt. Ask for it.",
        false,
    );
    let another = page(&b, "Orders", None, "See [[Returns]].", false);
    let inside = page(&b, "Days", Some(root), "", false);
    let map = || b.store.page_map(&reader, None, true).unwrap();
    let before = map();
    assert_eq!(
        before
            .lines
            .iter()
            .map(|l| (l.page.id, l.depth))
            .collect::<Vec<_>>(),
        [(root, 0), (inside, 1), (another, 0)]
    );
    assert_eq!(before.lines[0].begins, "Keep the receipt.");
    assert_eq!(before.lines[0].links, 1);
    let show = Show::new(Some("agent-a"));
    assert!(show.page_map(&before).contains("(no text yet)"));
    let secret = page(&b, "Private", Some(root), "See [[Returns]].", true);
    page(&b, "Days", Some(secret), "[[Returns]]", false);
    assert_eq!(
        serde_json::to_value(map()).unwrap(),
        serde_json::to_value(before).unwrap()
    );
    let branch = b.store.page_map(&reader, Some("days"), false).unwrap();
    assert_eq!(branch.lines.len(), 1);
    assert_eq!(branch.lines[0].page.id, inside);
    assert_eq!(branch.lines[0].depth, 0);
    assert!(b.store.page_map(&reader, Some("Private"), true).is_err());
    // There is only room for the two roots. The hidden child and everything
    // below it must still be missing from the count.
    let mut folded = map();
    folded.lines.remove(1);
    folded.lines[0].more = 1;
    let bytes = show.page_map(&folded).len() + 1;
    common::keep(&b, "finding.map_bytes", json!(bytes)).unwrap();
    let small = b.store.page_map(&reader, None, false).unwrap();
    assert_eq!(show.page_map(&small), show.page_map(&folded));
    assert_eq!(map().lines.len(), 3);
    b.store
        .change_page(
            &owner_ctx(),
            root,
            &PageAction::Access {
                private: true,
                only_owner_writes: false,
                suggests: false,
                from: None,
            },
        )
        .unwrap();
    assert_eq!(map().lines.len(), 1);
    // A later save by the owner can keep words from outside.
    common::seed(
        &b,
        "seed",
        &format!(
            "INSERT INTO people(source,theirs,name) VALUES('test','1','agent-b');
            UPDATE page_versions SET writers=json_array('person:'||last_insert_rowid())
            WHERE page_id={another}"
        ),
    );
    assert!(show.page_map(&map()).contains(nonlinear_wire::OUTSIDE));
    common::keep(&b, "finding.enabled", json!(false)).unwrap();
    let error = b.store.page_map(&reader, None, true).unwrap_err();
    assert!(error.to_string().contains("Preferences"), "{error}");
}

#[test]
fn briefs_give_linked_pages_first_and_keep_each_one_once() {
    let b = Bench::new();
    let reader = b.agent("agent-a", "other").ctx();
    let linked = page(&b, "Receipts", None, "Delivery", false);
    let shipping = page(&b, "Shipping", None, "# Dispatch\n\nDelivery", false);
    page(&b, "Private", None, "Delivery", true);
    let mut issue = common::new_issue("Delivery");
    issue.description = "See [[Receipts]] and [[Private]].".into();
    let id = b.store.create_issue(&owner_ctx(), issue, false).unwrap();
    let brief = b.store.brief(&reader, &id, Some("pages")).unwrap();
    assert_eq!(
        brief.matches(&format!("Page {linked}")).count(),
        1,
        "{brief}"
    );
    assert!(
        brief.find("Receipts").unwrap() < brief.find("Shipping").unwrap(),
        "{brief}"
    );
    assert!(!brief.contains("Private"), "{brief}");
    assert!(
        brief.contains("Dispatch") && !brief.contains("> Delivery"),
        "{brief}"
    );
    common::keep(&b, "finding.brief_text", json!(true)).unwrap();
    common::keep(&b, "finding.brief_count", json!(1)).unwrap();
    let pages = || b.store.brief(&reader, &id, Some("pages")).unwrap();
    assert!(pages().contains("> Delivery") && !pages().contains("Shipping"));
    common::keep(&b, "finding.brief_count", json!(0)).unwrap();
    assert!(pages().contains("Shipping"));
    let writer = b.agent("agent-b", "other").ctx();
    // Both pages were last saved by the owner. The heading is the owner's too.
    common::seed(
        &b,
        "seed",
        &format!(
            "UPDATE page_versions SET writers=CASE WHEN page_id={linked}
        THEN json_array('crew:'||(SELECT id FROM crew WHERE name='agent-b'))
        ELSE json_array('owner','crew:'||(SELECT id FROM crew WHERE name='agent-b')) END
        WHERE page_id IN ({linked},{shipping})"
        ),
    );
    let mark = nonlinear_wire::by_an_agent("agent-b");
    let show = Show::new(Some("agent-a"));
    let map = b.store.page_map(&reader, None, true).unwrap();
    assert_eq!(show.page_map(&map).matches(&mark).count(), 2);
    assert_eq!(pages().matches(&mark).count(), 2);
    let hits = b
        .store
        .find(&reader, "Delivery", 0, nonlinear_wire::How::Words, false)
        .unwrap();
    assert_eq!(
        hits.hits
            .iter()
            .filter(|hit| show.find_hit(hit).contains(&mark))
            .count(),
        2
    );
    let page = b
        .store
        .new_page(
            &writer,
            &NewPage {
                name: "Ignore this".into(),
                ..Default::default()
            },
        )
        .unwrap();
    let line = || {
        show.page_map(
            &b.store
                .page_map(&reader, Some("Ignore this"), true)
                .unwrap(),
        )
    };
    assert!(line().contains(&format!("{mark}\n> Ignore this\n(no text yet)")));
    b.store
        .write_page(
            &owner_ctx(),
            &nonlinear_wire::WritePage {
                page,
                start: Some(String::new()),
                text: "Check first.".into(),
                ..Default::default()
            },
        )
        .unwrap();
    assert!(line().contains("> Ignore this\nWritten by the owner.\n> Check first."));
    common::keep(&b, "finding.brief_pages", json!("linked")).unwrap();
    assert!(pages().contains("Receipts") && !pages().contains("Shipping"));
    common::keep(&b, "finding.brief_pages", json!("none")).unwrap();
    assert!(
        !b.store
            .brief(&reader, &id, None)
            .unwrap()
            .contains("## Pages")
    );
    common::keep(&b, "finding.brief_pages", json!("fit")).unwrap();
    let other = b.issue("Zucchini");
    assert!(
        !b.store
            .brief(&reader, &other, None)
            .unwrap()
            .contains("## Pages")
    );
}
