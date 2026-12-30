#![allow(clippy::unwrap_used)]
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_linear::{Kind, Page, Raw, RawRead};
use serde_json::json;

#[test]
fn a_page_and_its_place_are_kept_together() {
    let b = Bench::empty();
    let ctx = owner_ctx();
    let s = nonlinear_linear::Pages {
        store: &b.store,
        ctx: &ctx,
    };
    let mut page = Page {
        kind: Kind::InitiativeUpdate,
        of: Some("p".into()),
        cursor: Some("here".into()),
        done: false,
        records: vec![
            ("a".into(), json!({"id":"a","number":5})),
            ("b".into(), json!({"id":"b","number":1})),
        ],
    };
    s.keep(&page).unwrap();
    assert_eq!(s.records(page.kind).unwrap()[0].0, "b");
    page.records[0].1["number"] = json!(3);
    page.records[1].1["id"] = json!("wrong");
    page.done = true;
    // A malformed record is skipped. Its previous copy stays as it was.
    page.records[1].1["number"] = json!(10);
    s.keep(&page).unwrap();
    assert_eq!(s.get(page.kind, "b").unwrap().unwrap()["number"], 1);
    assert!(s.get(page.kind, "wrong").unwrap().is_none());
    assert!(s.marks().unwrap()[&(page.kind, "p".into())].done);
    page.records.pop();
    s.keep(&page).unwrap();
    assert_eq!(s.records(page.kind).unwrap().len(), 2);
    assert_eq!(s.get(page.kind, "a").unwrap().unwrap()["number"], 3);
    assert!(s.marks().unwrap()[&(page.kind, "p".into())].done);
}

#[test]
fn the_new_lists_resume_at_their_own_marks() {
    let b = Bench::empty();
    let ctx = owner_ctx();
    let pages = nonlinear_linear::Pages {
        store: &b.store,
        ctx: &ctx,
    };
    for (kind, of) in [
        (Kind::Emoji, None),
        (Kind::TeamMembership, Some("t".to_owned())),
    ] {
        pages
            .keep(&Page {
                kind,
                of: of.clone(),
                cursor: Some("next".into()),
                done: false,
                records: vec![],
            })
            .unwrap();
        assert_eq!(
            pages.marks().unwrap()[&(kind, of.unwrap_or_default())]
                .cursor
                .as_deref(),
            Some("next")
        );
    }
}
