//! What counts as the first start of a newly built program.
#![allow(clippy::unwrap_used)]

use std::panic::catch_unwind;

use nonlinear_core::testing::{built, stand_in};

#[test]
fn only_the_expected_answer_counts_as_a_first_start() {
    let dir = tempfile::tempdir().unwrap();
    for (name, wrong, right) in [
        ("non", "exit 1", "exit 0"),
        ("proof-server", "exit 2", "exit 1"),
    ] {
        let program = dir.path().join(name);
        // Like the path from Cargo, this name stays in the set for the whole test program.
        let path: &str = program.to_str().unwrap().to_owned().leak();
        stand_in(&program, wrong);
        for _ in 0..2 {
            assert!(catch_unwind(|| built(path)).is_err(), "{name}");
        }
        stand_in(&program, right);
        assert_eq!(built(path), path);
    }
}
