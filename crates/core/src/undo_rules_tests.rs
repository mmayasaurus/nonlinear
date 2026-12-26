//! Every call has to be in the list, or nobody could take back what it did and nobody
//! would hear why.

use super::{CALLS, UNKNOWN};

#[test]
fn no_call_is_there_twice_and_each_refusal_says_something() {
    let mut names: Vec<&str> = CALLS.iter().map(|(name, _)| *name).collect();
    names.sort_unstable();
    let all = names.len();
    names.dedup();
    assert_eq!(names.len(), all);
    for (name, can) in CALLS {
        let says = can.err().unwrap_or("nothing.");
        assert!(says.ends_with('.') && says != UNKNOWN, "{name}: {says}");
    }
}
