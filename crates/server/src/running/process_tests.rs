use super::*;
use nonlinear_wire::{ChildProcess, Process};

#[test]
fn only_a_child_seen_in_this_run_can_be_stopped_even_after_its_parent_leaves() {
    let child = |pid, parent, at: &str| ChildProcess {
        process: Process {
            pid,
            began: at.into(),
        },
        parent,
        name: "test".into(),
    };
    let root = child(100, 1, "a");
    let mut run = Run::new(Shift {
        agent: 1,
        session: "shift".into(),
        outer: "run".into(),
        inner: None,
        program: None,
        account: None,
    });
    let own = child(200, 100, "b");
    let other = child(300, 1, "c");
    let nested = child(400, 200, "d");
    // A second run started from this one belongs only to its own agent.
    let second = child(600, 100, "s");
    let mut bridge = child(800, 100, "bridge");
    bridge.name = "non".into();
    let first = [
        root.clone(),
        own,
        other.clone(),
        nested.clone(),
        second.clone(),
        child(700, 600, "t"),
        bridge,
        child(900, 800, "hook"),
    ];
    run.root = Some(root.process);
    let roots = [second.process];
    let hidden = processes::protected(&first);
    run.left_by(&first, &roots, &hidden, 1);
    run.left_by(&first, &roots, &hidden, 5_000);
    assert!(run.lines.is_empty());
    run.left_by(&first, &roots, &hidden, 5_001);
    assert_eq!(run.lines.len(), 2);
    let left = [child(400, 1, "d"), child(200, 1, "e"), other];
    run.left_by(&left, &[], &processes::protected(&left), 5_002);
    let mut live = run.lines.values().filter(|l| l.shown.stops == Stops::Here);
    assert_eq!(live.next().unwrap().process.as_ref(), Some(&nested.process));
    assert!(live.next().is_none());
    let reused = [child(400, 1, "new"), child(500, 400, "f")];
    run.left_by(&reused, &[], &processes::protected(&reused), 5_003);
    assert!(run.lines.values().all(|l| l.shown.stops != Stops::Here));
    assert!(prune(&mut vec![run], &[], KEEP + 5_004));
}
