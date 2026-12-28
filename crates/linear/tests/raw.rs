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
    assert!(s.keep(&page).is_err());
    assert_eq!(s.get(page.kind, "a").unwrap().unwrap()["number"], 5);
    assert!(!s.marks().unwrap()[&(page.kind, "p".into())].done);
    page.records.pop();
    s.keep(&page).unwrap();
    assert_eq!(s.records(page.kind).unwrap().len(), 2);
    assert_eq!(s.get(page.kind, "a").unwrap().unwrap()["number"], 3);
    assert!(s.marks().unwrap()[&(page.kind, "p".into())].done);
}
