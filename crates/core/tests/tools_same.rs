//! Only fingerprints and the owner's answer survive a look at the accounts.
#![allow(clippy::unwrap_used)]
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::tools_same::{Seen, rows};
use nonlinear_wire::{AiProgram, SeenKind, SeenOn, SeenState, SeenWhere, ToolAccount, ToolPair};

fn account(program: AiProgram) -> ToolAccount {
    ToolAccount {
        label: program.word().into(),
        program,
        agents: vec![],
        unknown: vec![],
    }
}

fn tool(account: u32, name: &str, mark: char) -> Seen {
    Seen {
        mark: mark.to_string().repeat(64),
        package: None,
        kind: SeenKind::Tool,
        on: SeenOn {
            account,
            name: name.into(),
            at: SeenWhere::Address {
                host: "localhost".into(),
                port: 3000,
            },
            state: SeenState::On,
            from: None,
            plugin: None,
            in_folder: false,
            has_secret: false,
            version: None,
        },
    }
}

#[test]
fn only_the_owner_can_join_two_destinations_and_undo_restores_the_question() {
    let bench = Bench::new();
    let store = &bench.store;
    let mut accounts = [
        account(AiProgram::Codex),
        account(AiProgram::Claude),
        account(AiProgram::Muse),
    ];
    accounts[2].unknown.push(SeenKind::Tool);
    let seen = vec![
        tool(0, "first", 'a'),
        tool(1, "alias", 'a'),
        tool(0, "alias", 'b'),
    ];
    let (list, pairs) = rows(&seen, &accounts, &[]);
    assert_eq!(list.len(), 2);
    assert_eq!(list[0].on.len(), 2);
    assert!(list[0].missing.is_empty());
    assert_eq!(pairs.len(), 1);
    let pair = &pairs[0].pair;
    let change = ToolPair {
        one: pair.one.clone(),
        other: pair.other.clone(),
        same: None,
    };
    let agent = bench.agent("agent-a", "Codex");
    assert!(store.same_tool(&agent.ctx(), &change, Some(true)).is_err());
    let events = store.same_tool(&owner_ctx(), &change, Some(true)).unwrap();
    assert!(store.same_tool(&owner_ctx(), &change, Some(false)).is_err());
    let answers = store.tool_answers().unwrap();
    assert_eq!(rows(&seen, &accounts, &answers).0.len(), 1);
    store.undo(&owner_ctx(), events[0], None).unwrap();
    assert!(store.tool_answers().unwrap().is_empty());
    store.same_tool(&owner_ctx(), &change, Some(false)).unwrap();
    let (list, pairs) = rows(&seen, &accounts, &store.tool_answers().unwrap());
    assert_eq!(list.len(), 2);
    assert_eq!(pairs[0].pair.same, Some(false));
    let (_, saved) = rows(&seen[..2], &accounts, &store.tool_answers().unwrap());
    assert!(saved[0].second.is_none());
    let cleared = store.same_tool(&owner_ctx(), &saved[0].pair, None).unwrap();
    assert!(store.tool_answers().unwrap().is_empty());
    store.undo(&owner_ctx(), cleared[0], None).unwrap();
    assert_eq!(store.tool_answers().unwrap(), [saved[0].pair.clone()]);
    // By way of a third tool, two are the same. Nobody can say then that they aren't.
    let pair = |one: char, other: char| ToolPair {
        one: one.to_string().repeat(64),
        other: other.to_string().repeat(64),
        same: None,
    };
    for (one, other) in [('c', 'd'), ('d', 'e')] {
        store
            .same_tool(&owner_ctx(), &pair(one, other), Some(true))
            .unwrap();
    }
    assert!(
        store
            .same_tool(&owner_ctx(), &pair('c', 'e'), Some(false))
            .is_err()
    );
}

#[test]
fn a_folders_tool_is_never_missing_elsewhere_and_local_ports_stay_apart() {
    let accounts = [account(AiProgram::Codex), account(AiProgram::Claude)];
    let mut folder = tool(0, "example", 'a');
    folder.on.in_folder = true;
    let mut other = tool(1, "example", 'b');
    other.on.at = SeenWhere::Address {
        host: "localhost".into(),
        port: 4000,
    };
    let (list, pairs) = rows(&[folder, other], &accounts, &[]);
    assert!(pairs.is_empty());
    assert_eq!(list.len(), 2);
    assert!(list[0].missing.is_empty());
}
