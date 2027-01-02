//! How the messages look as JSON, which is what other programs depend on.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use nonlinear_wire::{
    AccountView, AiProgram, BY_ITSELF, Became, BeforeTrash, Call, ChatFind, ChatList, ChatPage,
    ChatPlace, ChatState, CopyKind, CrewMember, DraftView, Emptied, ErrorBody, Flag, FolderId,
    GhState, GitHubNow, GoneFile, Health, HistoryLine, HookChange, HookPlace, IssueRow, NewChat,
    NewChatFile, NextKind, Op, Outcome, OwnerOp, Part, Place, PullKind, PullState, PullView, Reply,
    RepoChoice, Rows, ServerFile, ShownInTrash, Sign, SignedIn, ToTrash, Trash, TrashId, TrashKind,
    Tuning, Undone, WindowOp, hook_command, is_hook_command,
};
use serde::Serialize;
use serde::de::DeserializeOwned;
use serde_json::{Value, from_value, json, to_value};

fn call(op: Value) -> Value {
    json!({
        "request_id": "6f2b1c1e-0b6c-4a53-9f0e-0a4d3c1b2a19",
        "place": { "program": "non", "folder": "/work", "worktree": null, "session": null },
        "is_read": true,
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
        json!({ "name_in_folder": { "name": "agent-a", "folder": "/work/new" } }),
        json!({ "name_in_folder": {
            "name": "agent-a", "folder": "/work/new", "repo_unknown": true,
        } }),
        json!({ "name_in_folder": {
            "name": "agent-a", "folder": "/work/new", "repo": "/work/repo/.git",
        } }),
        json!({ "window": "ask_linear_key" }),
        json!({ "window": "linear_key" }),
        json!({"window":"practice_teams"}),
        json!({"window":{"practice_start":{"since":null,"teams":["TST"]}}}),
        json!({"window":{"practice_choose":{"me":null,"crew":{},"started":{},"type_group":null,"area_group":null}}}),
        json!({"window":"practice_progress"}),
        json!({"window":"practice_stop"}),
        json!({"window":"practice_report"}),
        json!({ "window": "practice_look" }),
        json!({ "window": "practice_open" }),
        json!({ "window": {"practice_throw_away":{"since":1}} }),
        json!({ "window": {"practice_agents":{"since":1,"on":true}} }),
        json!({ "window": "practice_discard" }),
        json!({ "window": {"practice_save_report":{"since":1}} }),
        json!({ "window": {"practice_issue_url":{"id":"TST-1"}} }),
        json!({ "window": "forget_linear_key" }),
        json!({ "window": "name_folders" }),
        json!({ "window": "waiting_on_you" }),
        json!({ "owner": { "set_waits_for_me": { "limit": 0 } } }),
        json!({ "owner": { "set_waits_for_me": { "limit": null } } }),
        json!({ "window": { "ask_about_folders": { "on": false } } }),
        json!({ "window": { "answer_name_folder": { "id": 3, "counts": true } } }),
        json!({ "window": { "answer_name_folder": { "id": 3, "counts": false, "seen": 1_700_000_000_000_i64 } } }),
        json!({ "window": "drafts" }),
        json!({ "window": "lately" }),
        json!({ "window": { "keep_lately": { "address": "/issue/TST-1" } } }),
        json!({ "window": { "drafts_named": { "keys": ["draft.TST-1.comment"] } } }),
        json!({ "window": { "set_draft": {
            "key": "draft.TST-1.comment", "there": "Half", "value": { "from": "", "text": "Half a" },
        } } }),
        json!({ "window": { "set_draft": { "key": "draft.TST-1.comment", "there": null, "value": null } } }),
        json!({ "owner": { "add_team": { "prefix": "TST", "name": "Test" } } }),
        json!({ "owner": { "add_team_like": { "prefix": "TSU", "name": "Next", "like": "TST" } } }),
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
        json!({ "owner": { "call_owner": { "name": "Skipper", "from": null } } }),
        json!({ "owner": { "call_owner": { "name": null, "from": "Skipper" } } }),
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
    let folders: Vec<nonlinear_wire::DocsPlace> = from_value(json!([{
        "id":1, "revision":0, "name":"Notes", "agents":true, "hidden":false
    }]))
    .unwrap();
    assert!(!folders[0].write && !folders[0].agent_write);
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
        json!({ "owner": { "add_team": { "prefix": "TSU", "name": "Next", "like": "TST" } } }),
        json!({ "owner": { "add_team_like": {
            "prefix": "TSU", "name": "Next", "like": "TST", "repos": ["a/b"]
        } } }),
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
        json!({ "owner": { "empty_trash": [{ "kind": "everything", "id": "", "event": 1 }] } }),
        json!({ "owner": { "empty_trash": { "these": [], "anyway": "yes", "force": true } } }),
        json!({ "window": { "keep_lately": { "address": "/waiting", "extra": true } } }),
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
        pid: Some(there.pid),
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
            json!({ "owner": { "set_second_backup_folder": { "from": null } } }),
            "folder",
        ),
        (
            json!({ "owner": { "set_second_backup_folder": { "folder": null } } }),
            "from",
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
        (json!({ "owner": { "set_waits_for_me": {} } }), "limit"),
    ] {
        let error = serde_json::from_value::<Op>(call.clone()).unwrap_err();
        let missing = format!("missing field `{field}`");
        assert!(error.to_string().contains(&missing), "{error}");
        // Saying nothing in so many words is fine.
        let mut said = call;
        let mut inner = &mut said;
        while inner
            .as_object()
            .is_some_and(|o| o.len() == 1 && o.values().all(Value::is_object))
        {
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
                   "running_quiet": false, "ends_at": 3 },
        "flags": [ "stuck", "waiting_on_you", "needs_your_check", "needs_owner", "running_quiet",
                   { "blocked": { "by": ["TST-2"] } }, { "same_files": { "with": ["TST-3"] } },
                   "flagged" ],
        "done_means": [1, 3], "children": [0, 2], "files": 1, "comments": 4,
        "pulls": [{ "repo": "somebody/something", "number": 7, "state": "draft",
                    "from_outside": false }],
        "starts_on": null, "began_at": 1, "blocked_by": ["TST-2"],
        "pulls_in_all": 12, "due_on": "2026-12-31", "order": -1.5, "outside": false, "created_at": 1,
        "updated_at": 2, "status_since": 1, "finished_at": null,
        "created_by": "agent-a",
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
        "event": 9, "step": 8, "at": 1, "by": "agent-a", "by_person": false, "issue": "TST-1", "what": "issue.status",
        "before": "To do", "after": null, "imported": false, "can_undo": false, "undone": true, "outside": true,
        "together": 2, "undone_by": "owner",
        "why_not": "This was taken back already, so nothing changed.",
    });
    let read: HistoryLine = from_value(line.clone()).unwrap();
    // Only an undo says what it takes back.
    assert_eq!(read.undoes, None);
    assert_eq!(to_value(&read).unwrap(), line);
    let mut undo = line;
    undo["undoes"] = json!(8);
    let read: HistoryLine = from_value(undo.clone()).unwrap();
    assert_eq!(to_value(&read).unwrap(), undo);

    let draft = json!({
        "key": "draft.TST-1.comment", "value": { "from": "", "text": "Half a" }, "at": 1,
    });
    let read: DraftView = from_value(draft.clone()).unwrap();
    assert_eq!(to_value(&read).unwrap(), draft);

    let copies = [
        CopyKind::Everyday,
        CopyKind::Test,
        CopyKind::Backup { of: 1 },
        CopyKind::Practice {
            since: 2,
            filled: nonlinear_wire::PracticeFrom::Linear,
        },
    ];
    assert_eq!(
        to_value(copies).unwrap(),
        json!(["everyday", "test", { "backup": { "of": 1 } }, { "practice": { "since": 2, "filled":"linear" } }])
    );
    assert_eq!(
        to_value(Part::ALL).unwrap(),
        json!([
            "canvases",
            "notes",
            "teams",
            "projects",
            "labels",
            "crew",
            "names",
            "brain",
            "pages",
            "asks",
            "inbox",
            "backups",
            "prefs",
            "drafts",
            "trash",
            "usage",
            "chats",
            "views",
            "fields",
            "snooze",
            "rooms",
            "lately",
            "running",
            "looks",
            "pulls",
            "rules",
            "canvas_asks"
        ])
    );
}

/// The window's page about the crew, its accounts and hooks is written to these.
#[test]
fn what_the_page_about_the_crew_gets_looks_like_this() {
    let work = json!({
        "has": [], "checks": [], "owns": [], "lately": [],
        "pulls": [{ "repo": "somebody/something", "number": 7, "state": "open", "from_outside": false }],
        "pulls_in_all": 1, "waiting_on_you": 2,
        "held_by": [["TST-1", "a session"]],
    });
    let crew = json!({ "id": 1, "name": "agent-a", "family": "one", "portrait": null,
                       "strengths": "", "account": "Claude", "teams": ["TST"], "teams_in_trash": [],
                       "on_shift": true });
    let member = json!({ "crew": crew, "working": false, "last_heard": 5, "work": work });
    let read: CrewMember = from_value(member.clone()).unwrap();
    assert_eq!(to_value(&read).unwrap(), member);
    let became = [
        Became::Done,
        Became::LetGo,
        Became::Checked,
        Became::SentBack,
    ];
    let words = json!(["done", "let_go", "checked", "sent_back"]);
    assert_eq!(to_value(became).unwrap(), words);

    let signed_in = [
        SignedIn::Plan,
        SignedIn::PaidKey,
        SignedIn::No,
        SignedIn::Unknown("Why.".into()),
    ];
    let words = json!(["plan", "paid_key", "no", { "unknown": "Why." }]);
    assert_eq!(to_value(signed_in).unwrap(), words);
    let account = json!({
        "id": null, "label": "Claude", "program": "claude", "family": "Claude",
        "signed_in": "plan", "installed": true, "version": "2.1.354", "own_folder": false,
        "sign_out_warning": null, "own_key": false, "guide": null, "held": "The program is still open.",
        "at_work": [{ "id": 1, "name": "agent-a", "on_shift": false }],
    });
    let read: AccountView = from_value(account.clone()).unwrap();
    assert_eq!(to_value(&read).unwrap(), account);
    // As the page names them: the usual sign-in, and one with a number.
    let which = json!({ "program": "codex", "id": null });
    let moves = json!([{ "crew": 1, "account": { "program": "claude", "id": 7 } }]);
    for call in [
        json!({ "add_account": { "program": "codex", "label": "", "own_key": false, "usual": true } }),
        json!({ "rename_account": { "account": which, "from": "Codex", "label": "Mine" } }),
        json!({ "remove_account": { "account": which, "moves": moves } }),
        json!({ "move_crew": { "crew": [1, 2], "account": which } }),
    ] {
        let read: WindowOp = from_value(call.clone()).unwrap();
        assert_eq!(to_value(&read).unwrap(), call);
    }

    let place = json!({
        "id": "codex-app", "name": "Codex, the app", "program": "codex", "in": "app",
        "file": "~/.codex/hooks.json", "added": true, "outdated": false, "last_sign": null,
        "trouble": null,
    });
    let read: HookPlace = from_value(place.clone()).unwrap();
    assert_eq!(to_value(&read).unwrap(), place);
    let change = json!({ "file": "~/.codex/hooks.json", "lines": ["x"], "moves": 2, "seen": "y" });
    let read: HookChange = from_value(change.clone()).unwrap();
    assert_eq!(to_value(&read).unwrap(), change);
    let does = json!({ "change_hooks": { "place": "claude", "does": "take_away", "seen": "x" } });
    let read: WindowOp = from_value(does.clone()).unwrap();
    assert_eq!(to_value(&read).unwrap(), does);
}

/// Only a hook says which settings its program read. An older `non` says nothing about it.
#[test]
fn a_place_says_which_settings_a_hook_is_from() {
    let mut place =
        json!({ "program": "claude", "folder": "/x", "worktree": null, "session": null });
    let read: Place = from_value(place.clone()).unwrap();
    assert_eq!(read.settings, None);
    assert_eq!(to_value(&read).unwrap(), place);
    for settings in [json!("usual"), json!({ "folder": "/y" })] {
        place["settings"] = settings;
        let read: Place = from_value(place.clone()).unwrap();
        assert_eq!(to_value(&read).unwrap(), place);
    }
}

/// Whatever `non` and data folder they are of. Nobody else's command may pass for one: it
/// would be taken out of the owner's settings.
#[test]
fn a_hook_of_nonlinear_is_known_by_its_command() {
    let claude = AiProgram::Claude;
    let odd = "/a;b/$(c) 'd' && e/non";
    for non in ["non", "/a/non", "/a folder/it's/non", "/ü/non", odd] {
        for home in [
            None,
            Some("/data"),
            Some("/some data"),
            Some("/it's; /non hook"),
        ] {
            let command = hook_command(claude, non, home);
            assert!(is_hook_command(claude, &command), "{command}");
            assert!(!is_hook_command(AiProgram::Codex, &command), "{command}");
        }
    }
    for other in [
        "",
        "non hook --program claude",
        "/a/canon hook --program claude 2>/dev/null || true",
        "echo hook --program claude 2>/dev/null || true",
        "echo non hook --program claude 2>/dev/null || true",
        "say hi; /a/non hook --program claude 2>/dev/null || true",
        "NONLINEAR_HOME=/data echo /a/non hook --program claude 2>/dev/null || true",
        "/a/non run --program claude 2>/dev/null || true",
        "/a/non hook --program claude 2>/dev/null || true; say hi",
        // A shell needs no space before the next command.
        "./audit.sh;/a/non hook --program claude 2>/dev/null || true",
        "./audit.sh&&/a/non hook --program claude 2>/dev/null || true",
        "./audit.sh|/a/non hook --program claude 2>/dev/null || true",
        "./audit.sh&/a/non hook --program claude 2>/dev/null || true",
        "./audit.sh\n/a/non hook --program claude 2>/dev/null || true",
        "'./audit.sh';'/a/non' hook --program claude 2>/dev/null || true",
        "$(./audit.sh)/non hook --program claude 2>/dev/null || true",
        "`./audit.sh`/non hook --program claude 2>/dev/null || true",
        ">/a/non hook --program claude 2>/dev/null || true",
        "NONLINEAR_HOME=/data;./audit.sh /a/non hook --program claude 2>/dev/null || true",
        "NONLINEAR_HOME=$(./audit.sh) /a/non hook --program claude 2>/dev/null || true",
        "NONLINEAR_HOME= /a/non hook --program claude 2>/dev/null || true",
    ] {
        assert!(!is_hook_command(claude, other), "{other}");
    }
}

#[test]
fn chats_look_like_this() {
    fn same<T: Serialize + DeserializeOwned>(all: Value) {
        for one in all.as_array().unwrap() {
            let read: T = from_value(one.clone()).unwrap();
            assert_eq!(&to_value(&read).unwrap(), one);
        }
    }
    let on_an_account = json!({ "account": { "program": "codex", "account": null } });
    let on_this_mac = json!({ "mac": { "model": 3 } });
    same::<ChatPlace>(json!([
        on_an_account,
        { "account": { "program": "claude", "account": 2 } },
        on_this_mac,
    ]));
    // Neither a path nor an option ever comes from a page.
    for more in [
        json!({ "mac": { "model": 3, "folder": "/models" } }),
        json!({ "account": { "program": "codex", "account": null, "option": "--x" } }),
        json!({ "account": { "program": "something-else", "account": null } }),
    ] {
        assert!(from_value::<ChatPlace>(more).is_err());
    }
    same::<NewChat>(json!([{ "place": on_this_mac, "model": "model-a" }]));
    assert!(
        from_value::<NewChat>(json!({ "place": on_this_mac, "model": "m", "folder": "/" }))
            .is_err()
    );
    same::<ChatFind>(json!([{ "words": "green yarn", "limit": 0 }]));
    same::<NewChatFile>(json!([{ "name": "chart.png", "sha": "ab" }]));
    let row = json!({
        "id": 12, "name": "Yarn names", "place": on_an_account, "model": "model-a", "used_at": 5,
        "has_open_ask": false,
        "state": "quiet", "found": null,
    });
    same::<ChatList>(json!([{ "chats": [row], "total": 1, "in_trash": 1 }]));
    same::<ChatState>(json!([
        "quiet", "writes", "starts",
        { "waits": { "limit": { "until": null } } },
        { "waits": { "limit": { "until": 9 } } },
        { "waits": "sign_in" },
        { "waits": "no_program" },
        { "waits": { "problem": "Not enough memory is free." } },
    ]));
    same::<nonlinear_wire::ChatSent>(json!([{"said":5,"waiting":[2,4]}]));
    same::<ChatPage>(json!([{
        "limit": { "name": "5 hours", "used": 12.5, "full_again": 123, "runs_out": null },
        "chat": row, "tuning": { "effort": "high", "fast": false, "stop": ["a"] },
        "instructions": "Be short.",
        "said": [
            {
                "id": 1, "by": "owner", "words": "Hello?", "state": "waits", "model": null, "at": 1,
                "files": [{ "id": 4, "name": "chart.png", "size": 9 }],
            },
            {
                "id": 2, "by": "model", "words": "Hel", "files": [], "state": "coming",
                "model": "model-a", "at": 2,
            },
            {
                "id": 3, "by": "note", "words": "It went on from a copy.", "files": [],
                "state": "whole", "model": null, "at": 3,
            },
            {
                "id": 4, "by": "model", "words": "", "files": [], "model": "model-a", "at": 4,
                "state": { "failed": "The program ended." },
            },
            {
                "id": 5, "by": "model", "words": "", "files": [], "model": "model-a", "at": 4,
                "state": "stopped",
            },
        ],
        "more": true,
    }]));
    assert_eq!(to_value(Tuning::default()).unwrap(), json!({}));
    assert_eq!(BY_ITSELF, "by_itself");
}

#[test]
fn what_is_said_about_github_looks_like_this() {
    fn same<T: Serialize + DeserializeOwned>(one: Value) {
        let read: T = from_value(one.clone()).unwrap();
        assert_eq!(to_value(&read).unwrap(), one);
    }
    same::<WindowOp>(json!("github"));
    same::<WindowOp>(json!("repos_to_choose"));
    same::<PullView>(json!({
        "repo": "somebody/something", "number": 7, "state": "open", "from_outside": true,
        "title": "Say hello", "branch": "tst-12",
        "url": "https://github.com/somebody/something/pull/7",
    }));
    for kind in PullKind::ALL {
        same::<PullKind>(json!(kind.word()));
        assert_eq!(to_value(kind).unwrap(), kind.word());
    }
    assert_eq!(
        to_value(PullKind::ALL).unwrap(),
        json!(["finishes", "part", "related", "not"])
    );
    for state in PullState::ALL {
        assert_eq!(to_value(state).unwrap(), state.word());
    }
    let states = [
        GhState::Fine,
        GhState::NotThere,
        GhState::NotSignedIn,
        GhState::Away { since: 1 },
        GhState::Waits { until: 2 },
        GhState::Off,
    ];
    assert_eq!(
        to_value(states).unwrap(),
        json!([
            "fine", "not_there", "not_signed_in", { "away": { "since": 1 } },
            { "waits": { "until": 2 } }, "off"
        ])
    );
    same::<GitHubNow>(json!({
        "gh": "fine",
        "repos": [{ "name": "somebody/something", "looked_at": null, "gone": true, "trouble": null }],
    }));
    same::<RepoChoice>(json!({ "name": "somebody/something", "private": true, "pushed_at": 5 }));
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
            "canvas",
            "note",
            "issue",
            "comment",
            "file",
            "link",
            "project",
            "label",
            "template",
            "automation",
            "initiative",
            "house_rule",
            "milestone",
            "fact",
            "crew",
            "team",
            "view",
            "own_field",
            "chat",
            "message",
            "page",
            "docs_folder",
            "look",
            "font",
            "status"
        ])
    );
    let holds = json!({
        "open_issues": 1, "finished_issues": 2, "projects": 3, "labels": 4, "files": 5,
        "versions": 6, "comments": 7, "facts": 8, "messages": 9, "canvases": 10, "notes": 11, "pages": 12,
        "milestones": 13, "updates": 14,
        "project_leads": [[1, "TST"]],
    });
    same::<Trash>(json!([
        {
            "items": [], "in_backups_until": null, "other_copies": 0, "unfinished": false,
            "backup_folder_unreadable": false,
            "files_that_stay": { "sent_again": 0, "maybe_of_a_newer_copy": 0 },
            "files_may_stay_longer": [],
        },
        {
            "items": [{
                "kind": "comment", "id": "4", "title": "Hm.", "by": "owner", "at": 1, "event": 9,
                "holds": holds, "shared_projects": [], "on": "TST-1", "author": "agent-a", "fact": null,
                "project": null, "outside": true, "copy_with": [],
            }],
            "in_backups_until": 5, "other_copies": 3, "unfinished": true,
            "backup_folder_unreadable": true,
            "files_that_stay": { "sent_again": 1, "maybe_of_a_newer_copy": 2 },
            "files_may_stay_longer": ["there is something in the way: notes.txt."],
        },
    ]));
    same::<BeforeTrash>(json!([{
        "kind": "team", "id": "TST", "title": "Test", "holds": holds,
        "held": [{
            "id": "TST-1", "title": "An issue", "outside": true, "crew": "agent-a", "check": false,
            "since": 1234,
        }],
        "nowhere": ["agent-b"], "decisions": [{ "id": 5, "text": "Blue." }], "answer_on": "TST-2",
        "copy_with": ["codex", "claude"],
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
    let these = json!([
        { "kind": "file", "id": "4", "event": 5 },
        { "kind": "team", "id": "TST", "event": 6, "shared_projects": [
            { "id": 7, "title": "Shared", "teams": ["TST","TST2"] }
        ] }
    ]);
    same::<ShownInTrash>(these.clone());
    same::<OwnerOp>(json!([
        { "empty_trash": these },
        { "empty_trash": { "these": these, "anyway": "ab12" } },
    ]));
    assert!(
        from_value::<OwnerOp>(json!({
            "empty_trash": { "these": these, "anyway": true }
        }))
        .is_err()
    );
    // Whoever doesn't say what they saw removes nothing.
    for unseen in [
        json!({ "kind": "file", "id": "4" }),
        json!({ "kind": "file", "id": "4", "at": 5 }),
    ] {
        assert!(from_value::<ShownInTrash>(unseen).is_err());
    }

    same::<Undone>(json!([{
        "events": [7, 8], "needs_account": [],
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
        "It came with file number 3, which is now in Trash."
    );
    assert_eq!(
        file(true).to_string(),
        "It came with file number 3, which was permanently removed."
    );
}

#[test]
fn a_list_is_a_separate_call_and_old_filings_still_read() {
    for bad in [
        json!({"create":{"issue":{}}}),
        json!({"create":{"issue":{"title":"One"},"from":"Two"}}),
        json!({"create_many":{"issues":[],"under":[],"title":"One"}}),
    ] {
        assert!(from_value::<Op>(bad).is_err());
    }
    let single = json!({"create":{"issue":{"title":"Old"}}});
    assert!(matches!(from_value::<Op>(single), Ok(Op::Create { .. })));
    let many =
        json!({"create_many":{"issues":[{"title":"One"},{"title":"Part"}],"under":[null,0]}});
    let read: Op = from_value(many.clone()).unwrap();
    let written = to_value(read).unwrap();
    assert_eq!(written["create_many"]["anyway"], false);
    assert_eq!(written["create_many"]["under"], json!([null, 0]));
    let mut unknown = many;
    unknown["create_many"]["extra"] = json!(true);
    assert!(from_value::<Op>(unknown).is_err());
    let preview = json!({"window":{"read_list":{"team":"TST","text":"One\nTwo"}}});
    assert_eq!(
        to_value(from_value::<Op>(preview.clone()).unwrap()).unwrap(),
        preview
    );
}
