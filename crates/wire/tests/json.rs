//! How the messages look as JSON, which is what other programs depend on.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use nonlinear_wire::{
    BeforeTrash, Call, CopyKind, Emptied, ErrorBody, Flag, FolderId, GoneFile, Health, HistoryLine,
    IssueRow, NextKind, Op, Outcome, OwnerOp, Part, Reply, Rows, ServerFile, ShownInTrash, Sign,
    ToTrash, Trash, TrashId, TrashKind, Undone,
};
use serde::Serialize;
use serde::de::DeserializeOwned;
use serde_json::{Value, from_value, json, to_value};

fn call(op: Value) -> Value {
    json!({
        "request_id": "6f2b1c1e-0b6c-4a53-9f0e-0a4d3c1b2a19",
        "place": { "program": "non", "folder": "/work", "worktree": null, "session": null },
        "op": op,
    })
}

#[test]
fn a_call_reads_as_it_is_written() {
    for op in [
        json!("whoami"),
        json!({ "sign_on": { "hooked": true, "wrapped": false, "take_over": false } }),
        json!({ "claim": { "id": "TST-1", "anyway": false, "with": ["TST-2"] } }),
        json!({ "heard": { "sign": "file_change" } }),
        json!({ "owner": "back_up_now" }),
        json!({ "owner": { "add_team": { "prefix": "TST", "name": "Test" } } }),
        json!({ "edit": [
            { "what": { "issue": "TST-1" }, "changes": [
                { "field": "priority", "from": 0, "to": 2 },
                { "field": "due_on", "from": null, "to": "2026-12-31" },
                { "field": "labels", "from": null, "to": { "add": [3], "remove": [] } },
            ] },
            { "what": { "project": 4 }, "changes": [] },
        ] }),
        json!({ "edit_issue": {
            "id": "TST-1",
            "changes": [{ "field": "project", "from": null, "to": 3 }],
            "blocked_by": ["TST-2"],
            "not_blocked_by": [],
        } }),
        json!({ "relate": { "from": "TST-1", "kind": "blocks", "to": "TST-2" } }),
        json!({ "owner": { "place": {
            "id": "TST-1", "from": 2, "status": 3, "after": null, "had": null,
        } } }),
        json!({ "owner": { "place": {
            "id": "TST-1", "from": 2, "status": 3, "after": "TST-2",
            "had": { "crew": "agent-a", "since": 1234 },
        } } }),
        json!({ "owner": { "mark_done": {
            "id": "TST-1", "text": "", "had": { "crew": "agent-a", "since": 1234 },
        } } }),
        json!({ "owner": { "join_labels": { "from": 1, "into": 2, "seen": null } } }),
        json!({ "owner": { "join_labels": {
            "from": 1, "into": 2, "seen": "0123456789abcdef",
        } } }),
        json!({ "owner": { "file_issue": { "anyway": true, "issue": {
            "team": null, "title": "For the window", "description": "", "kind": null,
            "area": null, "priority": 0, "project": null, "parent": null, "labels": [],
            "done_means": [], "touches": [], "outside": false, "status": null,
            "owners": [], "due_on": null, "files": [],
        } } } }),
        json!({ "owner": { "call_owner": { "name": "Skipper" } } }),
        json!({ "owner": { "call_owner": { "name": null } } }),
        json!({ "window": { "before_join": { "from": 1, "into": 2 } } }),
        json!({ "create": { "anyway": false, "issue": {
            "team": "TST", "title": "All at once", "description": "", "kind": null,
            "area": null, "priority": 0, "project": null, "parent": null, "labels": [],
            "done_means": [], "touches": [], "outside": false, "status": 3,
            "owners": ["owner", "agent-a"], "due_on": "2027-01-31",
            "files": [{ "name": "plan.md", "sha": "ab" }],
        } } }),
        json!({ "owner": { "move_to_team": { "ids": ["TST-1"], "team": "OTH", "had": {} } } }),
        json!({ "owner": { "move_to_team": {
            "ids": ["TST-1", "TST-2"], "team": "OTH",
            "had": { "TST-2": { "crew": "agent-a", "since": 1234 } },
        } } }),
        json!({ "owner": { "end_claim": { "id": "TST-1", "move_to": null, "had": null } } }),
        json!({ "owner": { "end_claim": {
            "id": "TST-1", "move_to": 3, "had": { "crew": "agent-a", "since": 1234 },
        } } }),
        json!({ "owner": { "undo": { "event": 5 } } }),
        json!({ "owner": { "undo": { "event": 5, "anyway": "0a1b2c3d4e5f6071" } } }),
    ] {
        let read: Call = from_value(call(op.clone())).unwrap();
        assert_eq!(to_value(&read).unwrap(), call(op));
    }
}

#[test]
fn what_can_be_left_out_means_no() {
    let short = json!({ "claim": { "id": "TST-1" } });
    let Op::Claim { anyway, with, .. } = from_value(short).unwrap() else {
        panic!("a claim");
    };
    assert!(!anyway && with.is_empty());
    let create = json!({ "create": { "issue": { "title": "Only a title" } } });
    let Op::Create {
        issue,
        anyway,
        blocked_by,
    } = from_value(create).unwrap()
    else {
        panic!("an issue");
    };
    assert!(!anyway && !issue.outside && issue.team.is_none() && blocked_by.is_empty());
    // It begins where every issue begins, with no owner, no day and no file.
    assert!(issue.status.is_none() && issue.owners.is_empty());
    assert!(issue.due_on.is_none() && issue.files.is_empty());
    // Whoever doesn't say who had an issue saw nobody on its card. That ends no claim.
    for moved in [
        json!({ "place": { "id": "TST-1", "from": 2, "status": 3, "after": null } }),
        json!({ "mark_done": { "id": "TST-1", "text": "" } }),
        json!({ "end_claim": { "id": "TST-1", "move_to": null } }),
    ] {
        let read = from_value(moved).unwrap();
        let (OwnerOp::Place { had, .. }
        | OwnerOp::MarkDone { had, .. }
        | OwnerOp::EndClaim { had, .. }) = read
        else {
            panic!("{read:?}");
        };
        assert_eq!(had, None);
    }
    let to_team = json!({ "move_to_team": { "ids": ["TST-1"], "team": "OTH" } });
    let OwnerOp::MoveToTeam { had, .. } = from_value(to_team).unwrap() else {
        panic!("not a move");
    };
    assert!(had.is_empty());
    // And whoever has seen nothing of a join can only ask for one that loses nothing.
    let join = from_value(json!({ "join_labels": { "from": 1, "into": 2 } })).unwrap();
    assert!(matches!(join, OwnerOp::JoinLabels { seen: None, .. }));
    let crew = json!({ "add_crew": { "name": "agent-a", "family": "one" } });
    assert!(from_value::<OwnerOp>(crew).is_ok());
    // A yes that doesn't say to what is no yes. Then the owner is asked, as if there were none.
    for undo in [
        json!({ "event": 5 }),
        json!({ "event": 5, "anyway": null }),
        json!({ "event": 5, "anyway": false }),
        json!({ "event": 5, "anyway": true }),
    ] {
        let read = from_value(json!({ "undo": undo })).unwrap();
        assert!(matches!(
            read,
            OwnerOp::Undo {
                event: 5,
                anyway: None
            }
        ));
    }
    assert!(from_value::<OwnerOp>(json!({ "undo": { "event": 5, "anyway": 1 } })).is_err());
    // How much to give back is never guessed.
    assert!(from_value::<Op>(json!({ "search": { "words": "x" } })).is_err());
}

#[test]
fn what_the_server_does_not_know_is_never_ignored() {
    for op in [
        json!("launch"),
        json!({ "claim": { "id": "TST-1", "force": true } }),
        json!({ "list": { "limit": 5, "colour": "red" } }),
        json!({ "create": { "issue": { "title": "x", "secret": true } } }),
        json!({ "handoff": { "id": "TST-1", "handoff": { "nxet": "x" } } }),
        json!({ "ask": { "issue": "TST-1", "question": "x", "chioces": [] } }),
        json!({ "prove": { "id": "TST-1", "text": "", "attachment": { "id": 1, "v": 2 } } }),
        json!({ "owner": { "add_crew": { "name": "a", "family": "b", "role": "owner" } } }),
        json!({ "owner": { "end_claim": { "id": "TST-1", "move_to": 3, "to": 3 } } }),
        json!({ "edit": [{ "what": { "issue": "TST-1" }, "changes": [], "anyway": true }] }),
        json!({ "edit": [{ "what": { "nobody": 1 }, "changes": [] }] }),
        json!({ "edit_issue": { "id": "TST-1", "changes": [], "blocks": ["TST-2"] } }),
        json!({ "edit": [{ "what": { "issue": "TST-1" }, "changes": [
            { "field": "colour", "from": null, "to": null }
        ] }] }),
        json!({ "owner": { "add_project": { "team": "TST", "name": "x", "due": "x" } } }),
        json!({ "owner": { "undo": { "event": 5, "force": true } } }),
        json!({ "owner": { "trash": [{ "kind": "issue", "id": "TST-1", "anyway": true }] } }),
        json!({ "owner": { "empty_trash": [{ "kind": "everything", "id": "", "at": 1 }] } }),
    ] {
        let error = from_value::<Call>(call(op.clone())).unwrap_err();
        // For that reason, and not because something is missing.
        assert!(error.to_string().starts_with("unknown "), "{op}: {error}");
    }
    let mut as_owner = call(json!("whoami"));
    as_owner["actor"] = json!("system");
    assert!(from_value::<Call>(as_owner).is_err());
    let mut place = call(json!("whoami"));
    place["place"]["crew"] = json!(1);
    assert!(from_value::<Call>(place).is_err());
}

#[test]
fn a_newer_server_may_say_more() {
    let reply = json!({ "ok": 1, "notice": null, "more": true });
    assert!(from_value::<Reply>(reply).is_ok());
    let error = json!({ "stand_down": "something_new", "message": "m", "detail": null,
                        "notice": { "line": "l", "asks": [], "more": 1 } });
    let error: ErrorBody = from_value(error).unwrap();
    assert_eq!(error.stand_down.as_deref(), Some("something_new"));
}

#[test]
fn a_proof_is_a_hash_over_the_secret_and_the_challenge() {
    let hex = |from: u8| -> String { (from..from + 32).map(|b| format!("{b:02x}")).collect() };
    let there = ServerFile {
        port: 1,
        pid: 2,
        folder: FolderId {
            device: 3,
            inode: u64::MAX,
        },
        secret: hex(0),
    };
    // What `shasum -a 256` says about the bytes 0 to 63.
    let proof = "fdeab9acf3710362bd2658cdc9a29e8f9c757fcf9811603a8c447cd1d9151108";
    assert_eq!(there.proof(&hex(32)).as_deref(), Some(proof));
    for odd in ["", "0a", &hex(32)[1..], &hex(32).replace('a', "z")] {
        assert_eq!(there.proof(odd), None, "{odd}");
    }
    let text = serde_json::to_string(&there).unwrap();
    assert_eq!(serde_json::from_str::<ServerFile>(&text).unwrap(), there);

    // Nothing is no proof, also when there is nothing to compare it with.
    let health = |proof: Option<&str>| Health {
        name: "nonlinear".into(),
        version: "0.1.0".into(),
        pid: there.pid,
        proof: proof.map(str::to_owned),
    };
    assert!(there.is_from(&health(Some(proof)), &hex(32)));
    assert!(!there.is_from(&health(Some(proof)), &hex(33)));
    let broken = ServerFile {
        secret: "0a".into(),
        ..there.clone()
    };
    for (file, challenge) in [(&there, hex(32)), (&there, "0a".into()), (&broken, hex(32))] {
        assert!(!file.is_from(&health(None), &challenge));
    }
}

#[test]
fn what_would_undo_something_is_never_only_left_out() {
    // Each of these takes something away without its field, so a slip in the
    // field's name or a command that is older must not come to the same.
    for (call, field) in [
        (json!({ "stuck": { "id": "TST-1" } }), "why"),
        (
            json!({ "owner": { "set_second_backup_folder": {} } }),
            "folder",
        ),
        (
            json!({ "owner": { "end_claim": { "id": "TST-1" } } }),
            "move_to",
        ),
        (
            json!({ "owner": { "place": { "id": "TST-1", "from": 2, "status": 3 } } }),
            "after",
        ),
        (json!({ "owner": { "call_owner": {} } }), "name"),
    ] {
        let error = serde_json::from_value::<Op>(call.clone()).unwrap_err();
        let missing = format!("missing field `{field}`");
        assert!(error.to_string().contains(&missing), "{error}");
        // Saying nothing in so many words is fine.
        let mut said = call;
        let mut inner = &mut said;
        while inner.as_object().is_some_and(|o| o.len() == 1) && inner.get("id").is_none() {
            inner = inner.as_object_mut().unwrap().values_mut().next().unwrap();
        }
        inner[field] = Value::Null;
        serde_json::from_value::<Op>(said).unwrap();
    }
    // What a change expects to find is never left out, and neither is what it leaves.
    for field in ["from", "to"] {
        let mut change = json!({ "field": "due_on", "from": null, "to": null });
        change.as_object_mut().unwrap().remove(field);
        let edit = json!({ "edit": [{ "what": { "issue": "TST-1" }, "changes": [change] }] });
        let error = serde_json::from_value::<Op>(edit).unwrap_err();
        let missing = format!("missing field `{field}`");
        assert!(error.to_string().contains(&missing), "{error}");
    }
}

#[test]
fn every_name_is_written_the_same_way() {
    assert_eq!(to_value(Outcome::SentBack).unwrap(), "sent_back");
    let level = "agent".to_owned();
    let needs = json!({ "needs_check": { "level": "agent" } });
    assert_eq!(to_value(Outcome::NeedsCheck { level }).unwrap(), needs);
    assert_eq!(to_value(NextKind::Answered).unwrap(), "answered");
    assert_eq!(to_value(Sign::Running).unwrap(), "running");
}

/// The window is written in another language, and goes by these.
#[test]
fn rows_and_what_they_come_with_look_like_this() {
    let row = json!({
        "id": "TST-1", "team": "TST", "title": "An issue", "status": 4, "status_kind": "progress",
        "priority": 1, "type": "bug", "area": null, "project": 2, "parent": "TST-7",
        "labels": [3, 5], "owners": ["owner", "agent-a"],
        "claim": { "crew": "agent-a", "kind": "work", "since": 1, "last_heard": 2,
                   "running_quiet": false },
        "flags": [ "stuck", "waiting_on_you", "needs_your_check", "needs_owner", "running_quiet",
                   { "blocked": { "by": ["TST-2"] } }, { "same_files": { "with": ["TST-3"] } },
                   "flagged" ],
        "done_means": [1, 3], "children": [0, 2], "files": 1, "comments": 4,
        "due_on": "2026-12-31", "order": -1.5, "outside": false, "created_at": 1,
        "updated_at": 2, "finished_at": null,
    });
    let read: IssueRow = from_value(row.clone()).unwrap();
    // In the order in which they are shown.
    assert!(read.flags.is_sorted());
    assert_eq!(read.flags.last(), Some(&Flag::Flagged));
    assert_eq!(to_value(&read).unwrap(), row);

    for asked in [
        json!({ "current": { "team": null } }),
        json!({ "these": ["TST-1"] }),
        json!({ "finished": { "before": 5, "limit": 100 } }),
    ] {
        let read: Rows = from_value(asked.clone()).unwrap();
        assert_eq!(to_value(&read).unwrap(), asked);
    }
    let unknown = json!({ "current": { "team": null, "area": "x" } });
    assert!(from_value::<Rows>(unknown).is_err());

    let line = json!({
        "event": 9, "step": 8, "at": 1, "by": "agent-a", "issue": "TST-1", "what": "issue.status",
        "before": "To do", "after": null, "can_undo": false, "undone": true, "outside": true,
    });
    let read: HistoryLine = from_value(line.clone()).unwrap();
    assert_eq!(to_value(&read).unwrap(), line);

    let copies = [
        CopyKind::Everyday,
        CopyKind::Test,
        CopyKind::Backup { of: 1 },
        CopyKind::Practice { since: 2 },
    ];
    assert_eq!(
        to_value(copies).unwrap(),
        json!(["everyday", "test", { "backup": { "of": 1 } }, { "practice": { "since": 2 } }])
    );
    assert_eq!(
        to_value(Part::ALL).unwrap(),
        json!([
            "teams", "projects", "labels", "crew", "brain", "asks", "inbox", "backups", "prefs",
            "trash"
        ])
    );
}

#[test]
fn the_trash_and_an_undo_look_like_this() {
    fn same<T: Serialize + DeserializeOwned>(all: Value) {
        for one in all.as_array().unwrap() {
            let read: T = from_value(one.clone()).unwrap();
            assert_eq!(&to_value(&read).unwrap(), one);
        }
    }
    assert_eq!(
        to_value(TrashKind::ALL).unwrap(),
        json!([
            "issue", "comment", "file", "project", "label", "fact", "crew", "team"
        ])
    );
    let holds = json!({
        "open_issues": 1, "finished_issues": 2, "projects": 3, "labels": 4, "files": 5,
        "versions": 6, "comments": 7, "facts": 8,
    });
    same::<Trash>(json!([
        {
            "items": [], "in_backups_until": null, "other_copies": 0, "unfinished": false,
            "files_that_stay": { "sent_again": 0, "maybe_of_a_newer_copy": 0 },
        },
        {
            "items": [{
                "kind": "comment", "id": "4", "title": "Hm.", "by": "owner", "at": 1,
                "holds": holds, "on": "TST-1", "author": "agent-a", "fact": null,
                "project": null, "outside": true,
            }],
            "in_backups_until": 5, "other_copies": 3, "unfinished": true,
            "files_that_stay": { "sent_again": 1, "maybe_of_a_newer_copy": 2 },
        },
    ]));
    same::<BeforeTrash>(json!([{
        "kind": "team", "id": "TST", "title": "Test", "holds": holds,
        "held": [{
            "id": "TST-1", "title": "An issue", "outside": true, "crew": "agent-a", "check": false,
            "since": 1234,
        }],
        "nowhere": ["agent-b"], "decisions": [{ "id": 5, "text": "Blue." }], "answer_on": "TST-2",
    }]));
    same::<Emptied>(json!([{ "removed": 3, "finished": true, "changed_copies": 1 }]));
    let unknown = json!({ "kind": "issue", "id": "TST-1", "and": "more" });
    assert!(from_value::<TrashId>(unknown.clone()).is_err());
    // Who has it only stands there if the owner was shown that somebody does.
    same::<ToTrash>(json!([
        { "kind": "issue", "id": "TST-1" },
        { "kind": "issue", "id": "TST-1", "held_by": { "crew": "agent-a", "since": 1234 } },
    ]));
    assert!(from_value::<ToTrash>(unknown).is_err());
    same::<ShownInTrash>(json!([{ "kind": "file", "id": "4", "at": 5 }]));
    // Whoever doesn't say what they saw removes nothing.
    let unseen = json!({ "kind": "file", "id": "4" });
    assert!(from_value::<ShownInTrash>(unseen).is_err());

    same::<Undone>(json!([{
        "events": [7, 8],
        "message": "TST-1 is back in In progress.",
        "over": [{
            "what": "TST-1", "field": "status", "called": "status", "now": "Done",
            "back": "In progress", "by": "agent-a", "at": 1, "also": null,
        }],
        "had": [{ "issue": "TST-1", "status": "In progress", "crew": "agent-a" }],
        "moved": [{ "from": "OTH-1", "to": "TST-1", "left_project": null, "left_labels": [],
                    "hidden_status": null }],
    }]));
    let file = |removed| GoneFile { id: 3, removed };
    assert_eq!(
        file(false).to_string(),
        "It came with file number 3, which is in the trash now."
    );
    assert_eq!(
        file(true).to_string(),
        "It came with file number 3, which was removed for good."
    );
}
