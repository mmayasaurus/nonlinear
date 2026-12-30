//! What only the inside of `backup_make.rs` can reach.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::collections::BTreeSet;

use tempfile::TempDir;

use super::{Order, make};

/// The disk is taken out right after someone looked whether it was there.
#[test]
fn a_backup_folder_that_is_gone_is_never_made() {
    let disk = TempDir::new().unwrap();
    let top = disk.path().join("disk/nonlinear-backup-0123abcd");
    let order = Order {
        top: &top,
        live: None,
        is_usable: true,
        now: 0,
        version: 1,
        fetch: &|_| panic!("nothing to copy into"),
        forget: &|_| (),
        doubted: &BTreeSet::new(),
        read_parts: &[None; 256],
        within_budget: &|| true,
        may_count: &|| Ok(()),
    };
    let made = make(
        &order,
        |_| panic!("nothing to write into"),
        &|_| (),
        &|| true,
    );
    assert!(made.is_err());
    assert_eq!(disk.path().read_dir().unwrap().count(), 0);
}

#[test]
fn after_cleanup_stops_no_name_is_looked_up() {
    let disk = TempDir::new().unwrap();
    let top = disk.path().join("unavailable");
    std::fs::write(&top, "").unwrap();
    let first = std::cell::Cell::new(true);
    let order = Order {
        top: &top,
        live: None,
        is_usable: true,
        now: 0,
        version: 1,
        fetch: &|_| unreachable!(),
        forget: &|_| (),
        doubted: &BTreeSet::new(),
        read_parts: &[None; 256],
        within_budget: &|| true,
        may_count: &|| {
            first
                .replace(false)
                .then_some(())
                .ok_or(crate::CoreError::Stopping)
        },
    };
    let result = make(&order, |_| unreachable!(), &|_| (), &|| false);
    assert!(matches!(result, Err(crate::CoreError::Stopping)));
}
