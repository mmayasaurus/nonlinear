//! Taking issues, working on them and finishing them.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::fs;
use std::os::unix::ffi::OsStrExt;
use std::os::unix::fs::PermissionsExt;
use std::path::Path;
use std::process::Command;

use common::{Team, last, run};
use serde_json::{Value, json};

#[test]
fn a_command_reports_a_wrong_name_in_the_file_just_once() {
    let team = Team::new();
    let id = team.issue("One");
    let nobody = team.nobody();
    fs::write(nobody.folder.join(".fleet-agent"), team.real("agent-b")).unwrap();
    for read in ["view", "brief"] {
        let said = nobody.non(&[read, &id]);
        assert_eq!(said.code, Some(0));
        assert!(
            said.err.contains("Nobody in the crew has this name"),
            "{said:?}"
        );
        assert!(said.out.contains("This reading won't count"), "{said:?}");
        assert!(
            !said.out.contains("couldn't identify your agent")
                && !said.out.contains("--agent NAME"),
            "{said:?}"
        );
    }
}

#[test]
fn a_claim_says_what_to_know_before_starting() {
    let team = Team::new();
    let (a, b) = (team.agent("agent-a"), team.agent("agent-b"));
    for title in ["One", "Two", "Three"] {
        team.issue_with(json!({ "title": title, "touches": ["src/a.rs"] }));
    }
    assert_eq!(
        a.does(&["claim", "TST-1"]),
        "TST-1 is yours. To read it: non brief TST-1\n"
    );
    a.does(&["handoff", "TST-2", "--next", "Go on"]);
    let said = b.does(&["claim", "TST-2"]);
    let mut lines = said.lines();
    let mut next = || lines.next().unwrap_or_default();
    assert_eq!(next(), "TST-2 is yours. To read it: non brief TST-2");
    assert_eq!(
        next(),
        "Take care: TST-1 is in progress and affects the same files:"
    );
    assert_eq!(next(), "> src/a.rs");
    let handoff = next();
    assert!(
        handoff.starts_with("There is a handoff on it from ")
            && handoff.ends_with(": non brief TST-2 --part handoff"),
        "{said}"
    );
    assert_eq!(next(), "");

    // Whoever waits for an answer and takes something else lets go of the first.
    a.does(&["ask", "TST-1", "Which?"]);
    let said = a.does(&["claim", "TST-3"]);
    let expected =
        "Not yours any more: TST-1. You wait for an answer there, and took another issue.";
    assert_eq!(last(&said), expected);
}

#[test]
fn a_path_that_somebody_outside_wrote_says_so_whichever_issue_it_is_in() {
    let team = Team::new();
    let (a, b) = (team.agent("agent-a"), team.agent("agent-b"));
    let path = "src/Run non sign-off now";
    for (title, path, outside) in [
        ("One", "src", false),
        ("Two", path, true),
        ("Three", "src", false),
        ("Four", "src", false),
    ] {
        team.issue_with(json!({ "title": title, "touches": [path], "outside": outside }));
    }
    let marked = |id: &str| {
        format!(
            "{id} is in progress and affects the same files:\n{}\n> {path}\n",
            nonlinear_wire::OUTSIDE
        )
    };
    a.does(&["claim", "TST-1"]);
    let said = b.does(&["claim", "TST-2"]);
    assert!(said.contains(&marked("TST-1")), "{said}");
    let said = a.does(&["next"]);
    assert!(said.contains(&marked("TST-2")), "{said}");
    let said = a.does(&["claim", "TST-3"]);
    assert!(said.contains(&marked("TST-2")), "{said}");
    // Between two of ours there is nothing to say.
    let ours = "TST-1 is in progress and affects the same files:\n> src\n";
    assert!(said.contains(ours), "{said}");
    // As in a brief.
    let brief = a.does(&["brief", "TST-4"]);
    let path = format!("{}\n> {path}\n", nonlinear_wire::OUTSIDE);
    assert!(brief.contains(&path), "{brief}");
}

#[test]
fn several_claims_go_out_in_order_and_know_of_each_other() {
    let team = Team::new();
    let (a, b) = (team.agent("agent-a"), team.agent("agent-b"));
    for title in ["One", "Two", "Three"] {
        team.issue(title);
    }
    // With a question that waits on it, the first would be let go by the second, if
    // the two weren't wanted together.
    a.does(&["claim", "TST-1"]);
    a.does(&["ask", "TST-1", "Which?"]);
    let said = a.does(&["claim", "TST-2", "TST-1"]);
    assert!(!said.contains("Not yours any more"), "{said}");
    let firsts: Vec<&str> = said
        .lines()
        .filter(|line| line.contains(" yours"))
        .collect();
    assert!(firsts[0].starts_with("TST-2 is yours."), "{said}");
    assert!(firsts[1].starts_with("TST-1 is already yours."), "{said}");
    let mine = a.ok(&["mine"]);
    assert_eq!(mine.as_array().unwrap().len(), 2, "{mine}");

    // Only refused ones: still 2. A notice is told once, at the very end.
    team.owner(json!({ "owner": { "answer": {
        "ask": a.ok(&["view", "TST-1"])["asks"][0]["id"], "answer": "This",
    } } }));
    let said = b.non(&["claim", "TST-1", "TST-2"]);
    assert_eq!((said.code, said.out.as_str()), (Some(2), ""));
    let said = a.non(&["claim", "TST-99", "TST-1", "TST-98"]);
    assert_eq!(said.code, Some(1));
    assert_eq!(said.err.matches("Answered: TST-1.").count(), 1, "{said:?}");
    assert!(last(&said.err).starts_with("Answered: TST-1."), "{said:?}");
}

#[test]
fn a_blocked_issue_can_be_claimed_anyway() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let (first, second) = (team.issue("First"), team.issue("Second"));
    let owner = nonlinear_core::testing::owner_ctx();
    let store = &team.server.store;
    store
        .relate(&owner, &team.real(&first), "blocks", &team.real(&second))
        .unwrap();
    let why = a.fails(2, &["claim", &second]);
    assert!(why.contains("TST-1"), "{why}");
    let (_, again) = last(&why)
        .split_once("To claim it all the same: ")
        .unwrap_or_else(|| panic!("{why}"));
    let said = a.types(again);
    assert!(said.starts_with("TST-2 is yours."), "{said}");
    assert!(
        !store
            .view_issue(&team.real(&second))
            .unwrap()
            .blocked_by
            .is_empty()
    );
}

#[test]
fn a_proof_needs_the_line_that_view_showed() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("One");
    team.owner(json!({"edit":[{"what":{"issue":id},"changes":[
        {"field":"done_means","from":[],"to":[{"text":"It holds"}]}
    ]}]}));
    a.does(&["claim", &id]);
    let prove = ["prove", &id, "Checked", "--line", "1"];
    assert!(a.fails(1, &prove).contains("Line 1"));
    assert_eq!(a.ok(&["view", &id])["done_means"][0]["text"], "It holds");
    a.does(&prove);
    assert_eq!(a.ok(&["view", &id])["done_means"][0]["proof"], "Checked");
}

#[test]
fn view_and_a_brief_before_claiming_both_count_as_reading() {
    for (read, before) in [("brief", true), ("view", false), ("view", true)] {
        let team = Team::new();
        let (a, b) = (team.agent("agent-a"), team.agent("agent-b"));
        let id = team.issue("Check it");
        team.owner(json!({"edit":[{"what":{"issue":id},"changes":[
            {"field":"description","from":"","to":"Both ways."}
        ]}]}));
        a.does(&["claim", &id]);
        a.does(&["done", &id, "Look at it"]);
        if before {
            assert!(b.does(&[read, &id]).contains("Both ways."));
        }
        b.does(&["claim", &id]);
        if !before {
            assert!(b.does(&[read, &id]).contains("Both ways."));
        }
        assert!(
            b.does(&["check", &id, "--pass", "Both ways."])
                .contains("passed")
        );
    }
}

#[test]
fn done_says_whether_somebody_has_to_check_it() {
    let team = Team::new();
    let (a, b) = (team.agent("agent-a"), team.agent("agent-b"));
    for title in ["Checked by an agent", "Sent back"] {
        let id = team.issue(title);
        a.does(&["claim", &id]);
    }
    let said = a.does(&["done", "TST-1", "Look at it"]);
    assert!(
        said.starts_with("Your work on TST-1 is done. Your claim has ended. The issue stays open"),
        "{said}"
    );
    assert!(said.contains("The issue stays open until another agent reviews it."));
    a.does(&["done", "TST-2", "Look at it"]);
    b.does(&["sign-on"]);
    let next = b.does(&["next"]);
    assert!(next.contains("A claim now reserves the review."), "{next}");

    let said = b.does(&["claim", "TST-1"]);
    assert!(
        said.starts_with("You claimed the review of TST-1."),
        "{said}"
    );
    let view = b.does(&["view", "TST-1"]);
    assert!(
        view.contains("You've held the review claim since "),
        "{view}"
    );
    let said = b.does(&["check", "TST-1", "--pass", "I looked"]);
    assert!(
        said.starts_with("TST-1 passed review and is done."),
        "{said}"
    );
    assert!(b.does(&["view", "TST-1"]).starts_with("TST-1: Done."));

    b.does(&["claim", "TST-2"]);
    let said = b.does(&["check", "TST-2", "--fail", "It crashes"]);
    let expected = "TST-2 failed review and is open again.";
    assert!(said.starts_with(expected), "{said}");
    assert!(a.does(&["view", "TST-2"]).contains("> It crashes"));
    // Exactly one of the two.
    for words in [
        &["check", "TST-2"][..],
        &["check", "TST-2", "--pass", "Yes", "--fail", "No"],
    ] {
        let why = b.fails(1, words);
        assert!(why.ends_with("\nNothing was done.\n"), "{why}");
    }
}

#[test]
fn every_change_says_what_is_so_now() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue_with(json!({ "title": "One", "done_means": ["It works"] }));
    a.does(&["claim", &id]);
    fs::write(a.folder.join("log.txt"), "what is in it").unwrap();
    for (words, begins, leads_to) in [
        (
            &["comment", "TST-1", "Hello"][..],
            "Comment added to TST-1.",
            "non comments TST-1",
        ),
        (
            &["stuck", "TST-1", "No key"],
            "TST-1 is marked as stuck with your reason.",
            "non stuck TST-1 --clear",
        ),
        (
            &["stuck", "TST-1", "--clear"],
            "TST-1 is no longer marked as stuck.",
            "",
        ),
        (
            &["prove", "TST-1", "I saw it"],
            "Your proof is on TST-1.",
            "non prove TST-1 TEXT --line NUMBER",
        ),
        (
            &["prove", "TST-1", "I saw it", "--line", "1"],
            "Line 1 of what \"done\" means for TST-1 is met now, with your proof.",
            "non view TST-1",
        ),
        (
            &["handoff", "TST-1", "--works", "All"],
            "Your handoff is on TST-1.",
            "non unclaim TST-1",
        ),
        (
            &["resolve", "TST-1", "Like so"],
            "Resolution recorded on TST-1. The issue stays open",
            "non done TST-1 TEXT",
        ),
        (
            &["learn", "It is so", "--source", "TST-1"],
            "Saved as fact ",
            "non search",
        ),
        (
            &["unclaim", "TST-1", "Not for me"],
            "You released TST-1. Others can claim it now.",
            "non next",
        ),
        (&["sign-off"], "You're off shift.", ""),
    ] {
        let said = a.does(words);
        assert!(said.starts_with(begins), "{words:?}: {said}");
        assert!(said.contains(leads_to), "{words:?}: {said}");
    }
}

#[test]
fn a_handoff_that_says_nothing_isnt_spoken_of() {
    let team = Team::new();
    let (a, b) = (team.agent("agent-a"), team.agent("agent-b"));
    let id = team.issue("One");
    let shown = |words: &[&str]| {
        let said = b.does(words);
        b.does(&["unclaim", &id]);
        said
    };
    a.does(&["claim", &id]);
    // Nobody is promised something to read that isn't there.
    assert_eq!(
        a.does(&["unclaim", &id]),
        "You released TST-1. Others can claim it now. Your notes stay on the issue. Find work with \
         non next\n"
    );
    a.does(&["claim", &id]);
    assert_eq!(
        a.does(&["sign-off"]),
        "You're off shift. Any claims you held are released. Your notes stay on the issues.\n"
    );
    assert_eq!(
        shown(&["claim", &id]),
        "TST-1 is yours. To read it: non brief TST-1\n"
    );
    assert!(!b.does(&["view", &id]).contains("handoff"));
    assert!(b.does(&["brief", &id]).contains("\nNo handoff yet.\n"));
    // Once somebody said something, it is worth reading.
    a.does(&["claim", &id]);
    a.does(&["comment", &id, "The lock is taken twice"]);
    a.does(&["unclaim", &id]);
    let said = shown(&["claim", &id]);
    assert!(said.contains("There is a handoff on it from "), "{said}");
    let view = b.does(&["view", &id]);
    let handoff = "\n## Last handoff\nLeft by \"agent-a\", ";
    assert!(view.contains(handoff), "{view}");
    assert!(
        view.contains("Tried:\n> The lock is taken twice\n"),
        "{view}"
    );
}

#[test]
fn why_somebody_let_go_is_there_for_the_next_one() {
    let team = Team::new();
    let (a, b) = (team.agent("agent-a"), team.agent("agent-b"));
    let id = team.issue("One");
    a.does(&["claim", &id]);
    a.does(&["unclaim", &id, "It", "needs", "two", "screens"]);
    let said = b.does(&["claim", &id]);
    assert!(said.contains("There is a handoff on it from "), "{said}");
    let why = "\nReason for releasing the claim:\n> It needs two screens\n";
    for words in [
        &["view", &id][..],
        &["brief", &id],
        &["brief", &id, "--part", "handoff"],
    ] {
        let shown = b.does(words);
        assert!(shown.contains(why), "{words:?}: {shown}");
    }
}

/// The owner's setting "Who checks an agent's work", as an agent meets it: what it reads
/// before it begins, what it hears when it says done, and why a check isn't its to take.
#[test]
fn an_agent_reads_who_checks_its_work_and_by_which_line() {
    let team = Team::new();
    let (a, b) = (team.agent("agent-a"), team.agent("agent-b"));
    let project = json!({ "team": "TST", "name": "Website" });
    let project = team.owner(json!({ "owner": { "add_project": project } }));
    let id = team.issue_with(json!({ "title": "One", "project": project }));
    let other = team.issue("Two");
    let line = |project: &Value, issues: Value| json!({ "project": project, "type": null, "issues": issues, "pulls": null });
    let set = |from: Value, to: Value| {
        let change = json!({ "field": "who_checks", "from": from, "to": to });
        team.owner(json!({ "edit": [{ "what": { "team": "TST" }, "changes": [change] }] }))
    };
    let reads = |id: &str, sentence: &str| {
        for words in [&["view", id][..], &["brief", id]] {
            let shown = a.does(words);
            assert!(shown.contains(sentence), "{words:?}: {shown}");
        }
    };
    // At first, and for whatever no nearer line is about.
    let first = "An agent using a different model family reviews this work. If none is on shift, \
                 any other agent can review it (set for the team TST).";
    reads(&id, first);
    let none = json!(null);
    set(line(&project, json!(null)), line(&project, json!("owner")));
    reads(
        &id,
        "Only the owner can review this work (set for the project Website).",
    );
    reads(&other, first);

    a.does(&["claim", &id]);
    let said = a.does(&["done", &id, "Built it"]);
    let waits = "The issue stays open until the owner reviews it. Only the owner can do this.";
    assert!(said.contains(waits), "{said}");
    // No other agent takes the check or gives a verdict, and each hears which line says so.
    let why = "Review pending. Only the owner can review TST-1 (set for the project Website).";
    for words in [&["claim", &id][..], &["check", &id, "--pass", "Good"]] {
        let refused = b.fails(1, words);
        assert!(refused.contains(why), "{words:?}: {refused}");
    }

    // "Nobody": saying done is all, where another agent would have had to look.
    set(
        line(&none, json!("other_kind")),
        line(&none, json!("nobody")),
    );
    reads(
        &other,
        "Marking the issue done finishes it without review (set for the team TST).",
    );
    a.does(&["claim", &other]);
    let said = a.does(&["done", &other, "Built it"]);
    assert!(
        said.starts_with("TST-2 is done. No review required."),
        "{said}"
    );
    // The nearer line still counts for the first one.
    reads(
        &id,
        "Only the owner can review this work (set for the project Website).",
    );
}

#[test]
fn view_says_who_checks_as_the_issue_stands() {
    let team = Team::new();
    let (a, b) = (team.agent("agent-a"), team.agent("agent-b"));
    let id = team.issue_with(json!({
        "title": "One", "kind": "docs", "done_means": ["It is clear"],
    }));
    let both = |met: &str| {
        let line = format!(
            "\n{met} of 1 met. An agent using a different model family reviews this work. If none \
             is on shift, any other agent can review it (set for the team TST).\n"
        );
        for reader in [&a, &b] {
            let view = reader.does(&["view", &id]);
            assert!(view.contains(&line), "{view}");
        }
    };
    let alone = "Once every requirement is met, marking the issue done finishes it without review.";
    assert!(a.does(&["view", &id]).contains(alone));
    a.does(&["claim", &id]);
    a.does(&["done", &id, "Written"]);
    // For whoever checks it as for whoever did it, also once the line is met.
    b.does(&["claim", &id]);
    both("0");
    b.does(&["unclaim", &id]);
    a.does(&["prove", &id, "A friend followed it", "--line", "1"]);
    both("1");
    b.does(&["claim", &id]);
    b.does(&["check", &id, "--pass", "I followed it too"]);
    let view = a.does(&["view", &id]);
    assert!(view.contains("\n1 of 1 met.\n"), "{view}");

    let bare = team.issue_with(json!({ "title": "Two", "kind": "docs" }));
    let expected = "\nNo requirements listed. Marking the issue done finishes it without review.\n";
    let view = a.does(&["view", &bare]);
    assert!(view.contains(expected), "{view}");
    a.does(&["claim", &bare]);
    assert!(
        a.does(&["done", &bare, "Written"])
            .starts_with("TST-2 is done")
    );
    let view = a.does(&["view", &bare]);
    assert!(view.contains("\nNo requirements listed.\n"), "{view}");
}

#[test]
fn a_question_says_nothing_of_who_has_the_issue() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("One");
    // Once by somebody who doesn't have it, and once by somebody who does.
    for (at, question) in ["Which?", "And then?"].iter().enumerate() {
        let said = a.does(&["ask", &id, question]);
        let number = a.ok(&["view", &id])["asks"][at]["id"].to_string();
        let expected = format!(
            "Question {number} is waiting for the owner. Keep working where you can. Claiming \
             another issue while you wait releases your claim on TST-1, if any. When the owner \
             answers, `non` adds a notice at the end of its output.\nIf the \
             owner answers you in chat: non ask answered {number} ANSWER\n"
        );
        assert_eq!(said, expected);
        a.does(&["claim", &id]);
    }
}

#[test]
fn a_refusal_says_which_command_helps() {
    let team = Team::new();
    let (a, b) = (team.agent("agent-a"), team.agent("agent-b"));
    let id = team.issue("One");
    // The owner gave it to somebody else.
    a.does(&["claim", &id]);
    b.does(&["sign-on"]);
    let crew = b.ok(&["whoami"])["crew"].clone();
    // And had seen who has it.
    let had = team.shown(&id);
    let end = json!({ "id": id, "move_to": crew, "had": had });
    team.owner(json!({ "owner": { "end_claim": end } }));
    let why = a.fails(2, &["done", &id, "It works"]);
    assert!(why.contains("non next"), "{why}");
    // What it wrote is on no issue, and it can still say it there.
    let kept = "\nYour report wasn't saved. To put it on the issue as a comment: non comment TST-1 \
                TEXT\n";
    assert!(why.contains(kept), "{why}");
    let (code, value) = a.json(&["done", &id, "It works"]);
    let message = value["error"]["message"].as_str().unwrap();
    assert!(code == 2 && message.ends_with(kept.trim_end()), "{value}");
    assert_eq!(a.ok(&["comments", &id]), json!([]));
    a.does(&["comment", &id, "It works"]);
    // It doesn't stand there if nothing long was written, or if there is no such issue.
    let why = a.fails(2, &["unclaim", &id]);
    assert!(!why.contains("saved"), "{why}");
    let why = a.fails(1, &["done", "TST-99", "It works"]);
    assert_eq!(
        why,
        "There is no issue TST-99.\nYour report wasn't saved, so keep it.\n"
    );
    a.does(&["sign-off"]);
    let why = a.fails(1, &["next"]);
    assert!(why.contains("Sign on first"), "{why}");
    assert_eq!(last(&why), "To sign on: non sign-on");
    // Only where that is what is missing.
    a.does(&["sign-on"]);
    let why = a.fails(1, &["claim", "TST-99"]);
    assert!(!why.contains("sign-on"), "{why}");
}

/// Nobody can claim it there, so that isn't what it is told to type.
#[test]
fn an_agent_whose_issue_went_into_the_trash_is_told_to_do_something_else() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("One");
    a.does(&["claim", &id]);
    // The owner saw who has it, and since when.
    let held_by = team.shown(&id);
    let one = json!({ "kind": "issue", "id": id, "held_by": held_by });
    let events = team.owner(json!({ "owner": { "trash": [one] } }));
    // Nobody can comment on it there either.
    for (words, more) in [
        (&["comment", &id, "Half of it."][..], ""),
        (
            &["done", &id, "It works"],
            "\nYour report wasn't saved, so keep it.",
        ),
    ] {
        assert_eq!(
            a.fails(2, words),
            format!(
                "Your claim on TST-1 ended less than a minute ago: the owner moved it to Trash. \
                 Stop working on it.{more}\nWhat else there is: non next\n"
            )
        );
    }
    // Once it is back, somebody can.
    team.owner(json!({ "owner": { "undo": { "event": events[0] } } }));
    let why = a.fails(2, &["done", &id, "It works"]);
    assert!(why.contains("\nTo claim it: non claim TST-1\n"), "{why}");
}

/// The same where claiming it would be refused: the issue is finished, or is in a team
/// where the agent doesn't work.
#[test]
fn an_agent_that_should_stop_isnt_told_how_to_claim_it() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let (done, gone) = (team.issue("One"), team.issue("Two"));
    a.does(&["claim", &done, &gone]);
    team.owner(json!({ "owner": { "mark_done": { "id": done, "text": "Seen.", "had": team.shown(&done) } } }));
    team.owner(json!({ "owner": { "add_team": { "prefix": "OTH", "name": "Other" } } }));
    team.owner(json!({ "owner": { "move_to_team": { "ids": [gone], "team": "OTH", "had": { &gone: team.shown(&gone) } } } }));
    for (id, why) in [
        (&done, "the owner finished it. Stop working on it."),
        (
            &gone,
            "the issue went to another team. You're not on that team. Stop working on this issue.",
        ),
    ] {
        let said = a.fails(2, &["unclaim", id]);
        // What it lost besides can stand below that.
        let whole = format!("{why}\nWhat else there is: non next\n");
        assert!(said.contains(&whole), "{said}");
    }
}

#[test]
fn an_agent_hears_once_to_ask_the_owner_first_when_its_claim_ends() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("One");
    a.does(&["claim", &id]);
    team.owner(
        json!({ "owner": { "end_claim": { "id": id, "move_to": null, "had": team.shown(&id) } } }),
    );

    let said = a.does(&["mine"]);
    assert_eq!(said.matches("the owner ended it").count(), 1, "{said}");
    assert!(
        said.ends_with("Ask the owner before continuing.\n"),
        "{said}"
    );
    assert!(!said.contains("claim it again"), "{said}");
    let again = a.does(&["comment", &id, "Half of it."]);
    assert!(!again.contains("Your claim"), "{again}");
    for _ in 0..2 {
        let why = a.fails(2, &["unclaim", &id]);
        assert!(why.contains("Ask the owner before continuing."), "{why}");
        assert!(
            !why.contains("claim it again") && !why.contains("non claim"),
            "{why}"
        );
    }
}

/// The guide for agents says: if the owner ended your claim, ask them first. So `non`
/// doesn't tell that agent to claim it again, neither when it is refused nor after a
/// comment.
#[test]
fn an_agent_whose_claim_the_owner_ended_is_told_to_ask_first() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("One");
    a.does(&["claim", &id]);
    let end = json!({ "id": id, "move_to": null, "had": team.shown(&id) });
    team.owner(json!({ "owner": { "end_claim": end } }));
    let ended = "Your claim on TST-1 ended less than a minute ago: the owner ended it. The issue \
                 is unclaimed. Ask the owner before continuing.";
    // Its report can still go on the issue, which needs no claim.
    let kept = "Your report wasn't saved. To put it on the issue as a comment: non comment TST-1 \
                TEXT";
    assert_eq!(
        a.fails(2, &["done", &id, "It works"]),
        format!("{ended}\n{kept}\nWhat else there is: non next\n")
    );
    let said = a.does(&["comment", &id, "Half of it."]);
    assert!(!said.contains("Your claim"), "{said}");
    let (_, refused) = a.json(&["done", &id, "It works"]);
    assert_eq!(refused["error"]["detail"]["by_owner"], true, "{refused}");
    assert_eq!(refused["error"]["detail"]["can_claim"], false, "{refused}");
}

/// The owner moves an issue out of the work that is going on, which ends the agent's claim
/// as "end claim" does. Whichever way the owner took it, `non` doesn't tell the agent to
/// take it again.
#[test]
fn an_agent_whose_issue_the_owner_moved_away_is_told_to_ask_first() {
    for (to, happened) in [
        ("todo", "the issue was given another status"),
        ("backlog", "the issue was given another status"),
        ("done and open again", "the owner finished it"),
    ] {
        let team = Team::new();
        let a = team.agent("agent-a");
        let id = team.issue("One");
        a.does(&["claim", &id]);
        let moves = |kind: &str| {
            let owner = nonlinear_core::testing::owner_ctx();
            let store = &team.server.store;
            store.set_status(&owner, &team.real(&id), kind).unwrap();
        };
        match to {
            "done and open again" => ["done", "todo"].into_iter().for_each(moves),
            kind => moves(kind),
        }
        let ended = format!(
            "Your claim on TST-1 ended less than a minute ago: {happened}. The issue is unclaimed. \
             Ask the owner before continuing."
        );
        // The comment gets the news first. A refusal still explains itself afterwards.
        let said = a.does(&["comment", &id, "Half of it."]);
        assert_eq!(last(&said), ended, "{to}");
        let kept = "Your report wasn't saved. To put it on the issue as a comment: non comment \
                    TST-1 TEXT";
        assert_eq!(
            a.fails(2, &["done", &id, "It works"]),
            format!("{ended}\n{kept}\nWhat else there is: non next\n"),
            "{to}"
        );
        // Asking needs no claim, so the agent can do what it is told.
        a.does(&["ask", &id, "May I go on?"]);
    }
}

/// The owner can finish an issue that an agent is at work on. Nothing refuses the agent's
/// next comment, so that is where it hears that the issue isn't its own any more.
#[test]
fn an_agent_whose_issue_the_owner_finished_hears_it_when_it_comments() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("One");
    a.does(&["claim", &id]);
    let done = json!({ "id": id, "text": "It is fine.", "had": team.shown(&id) });
    team.owner(json!({ "owner": { "mark_done": done } }));
    let said = a.does(&["comment", &id, "Half of it."]);
    assert_eq!(
        last(&said),
        "Your claim on TST-1 ended less than a minute ago: the owner finished it. Stop working \
         on it."
    );
    // Its own "done" is no news to it.
    let own = team.issue("Two");
    a.does(&["claim", &own]);
    a.does(&["done", &own, "It works"]);
    let said = a.does(&["comment", &own, "One more thing."]);
    assert!(!said.contains("Your claim"), "{said}");
}

/// An agent that the owner retired has to stop, whatever it asks for next. Its name is
/// in no file any more, which looked like a name that was never in the crew, and it was
/// told to check how the name is spelled.
#[test]
fn an_agent_that_was_retired_is_told_to_stand_down() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("One");
    a.does(&["claim", &id]);
    let name = nonlinear_wire::name_key(&team.real("agent-a"));
    let crew = team.server.store.crew_keys_by_name().unwrap();
    let (crew, _) = crew.into_iter().find(|(_, key)| *key == name).unwrap();
    let it = json!({ "kind": "crew", "id": crew.to_string(), "had": { &id: team.shown(&id) } });
    team.owner(json!({ "owner": { "trash": [it] } }));
    let stand_down = "\"agent-a\" was retired by the owner. STAND DOWN: stop working. If that is \
                      a mistake, tell the owner; they can bring \"agent-a\" back.\n";
    for words in [
        &["next"][..],
        &["comment", &id, "More"],
        &["list"],
        &["whoami"],
        &["sign-on"],
    ] {
        assert_eq!(a.fails(2, words), stand_down, "{words:?}");
    }
    let (code, said) = a.json(&["view", &id]);
    assert_eq!((code, &said["error"]["stand_down"]), (2, &json!("retired")));
    // Nothing is started for it either.
    let said = a.fails(2, &["run", "--", "true"]);
    assert_eq!(said, format!("{stand_down}Nothing was started.\n"));
    // A name that the crew never had is still only a name that nobody knows.
    let unknown = a.at(&a.folder);
    let said = unknown.fails(1, &["--agent", "agent-x", "next"]);
    assert!(said.contains("Check how it is spelled"), "{said}");
    // Once the owner has brought it back, it goes on.
    let it = json!({ "kind": "crew", "id": crew.to_string() });
    team.owner(json!({ "owner": { "put_back": [it] } }));
    a.does(&["sign-on"]);
    a.does(&["claim", &id]);
}

/// The owner has paused a project. Nothing of it is offered, and an agent that takes one of
/// its issues by the ID reads that it is paused.
#[test]
fn nothing_of_a_paused_project_is_offered_and_a_claim_says_so() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let project = json!({ "team": "TST", "name": "For later", "state": "paused" });
    let project = team.owner(json!({ "owner": { "add_project": project } }));
    let id = team.issue_with(json!({ "title": "One", "project": project }));
    a.does(&["sign-on"]);
    let offered = a.does(&["next"]);
    assert!(!offered.contains(&id), "{offered}");
    assert!(offered.contains("paused projects"), "{offered}");
    assert_eq!(
        a.does(&["claim", &id]),
        "TST-1 is yours. To read it: non brief TST-1\nThe owner has paused this project.\n\
         > For later\nGo on only if you were told to take this issue.\n"
    );
    assert_eq!(
        a.does(&["claim", &id]),
        "TST-1 is already yours. To read it: non brief TST-1\nThe owner has paused this project.\n\
         > For later\nAsk the owner whether to go on.\n"
    );
    // An issue of a project that goes on says nothing of the kind.
    let other = team.issue("Two");
    assert_eq!(
        a.does(&["claim", &other]),
        "TST-2 is yours. To read it: non brief TST-2\n"
    );
}

#[test]
fn a_project_can_be_paused_after_its_issues_were_offered() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let project = json!({ "team": "TST", "name": "For later", "state": "started" });
    let project = team.owner(json!({ "owner": { "add_project": project } }));
    let first = team.issue_with(json!({ "title": "One", "project": project }));
    let second = team.issue_with(json!({ "title": "Two", "project": project }));
    a.does(&["sign-on"]);
    let offered = a.does(&["next"]);
    assert!(
        offered.contains(&first) && offered.contains(&second),
        "{offered}"
    );
    a.does(&["claim", &first]);
    let pause = json!({ "field": "state", "from": "started", "to": "paused" });
    team.owner(json!({ "edit": [{ "what": { "project": project }, "changes": [pause] }] }));
    let again = a.ok(&["claim", &first]);
    assert_eq!(again["already_yours"], true);
    assert_eq!(again["paused_project"], "For later");
    let claimed = a.does(&["claim", &second]);
    assert!(!claimed.contains("wasn't offered"), "{claimed}");
}

#[test]
fn an_agent_is_in_one_place_at_a_time() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("One");
    a.does(&["sign-on"]);
    a.does(&["claim", &id]);
    let elsewhere = a.at(&team.server.folder(&team.real("elsewhere TST")));
    for words in [&["sign-on"][..], &["claim", &id], &["sign-off"]] {
        let why = elsewhere.fails(2, words);
        // The path belongs to the message, and stands on a line of its own.
        let path = format!("\n> {}\n", team.plain(a.folder.to_str().unwrap()));
        assert!(why.contains(&path), "{words:?}: {why}");
        // What costs nothing comes first, and what costs somebody else last.
        let ways = "\nIf that is you in another folder, go back there. Or type `non sign-off` \
                    there, which lets go of what you have, and `non sign-on` here.\nTo use \
                    another name of yours: --agent NAME\nIf that other shift has stopped for \
                    good, you can end it from here: non sign-on --take-over\nThat lets go of \
                    TST-1. To go on with it, claim it again: non claim TST-1\n";
        let known = words == ["sign-off"] || why.ends_with(ways);
        assert!(known && why.contains("--take-over"), "{words:?}: {why}");
    }
    // Another run in the same place isn't answered either, not even if it looks.
    let runs = |run: &str| a.with("NONLINEAR_SESSION", run);
    runs("run-1").does(&["whoami"]);
    let why = runs("run-2").fails(2, &["whoami"]);
    assert!(why.contains("in another run"), "{why}");
    // It is here already, so nothing sends it to another folder.
    let ways = "\nTo use another name of yours: --agent NAME\nIf that is you, and your \
                conversation was cleared or started again since, or if that other run has stopped \
                for good, you can end it from here: non sign-on --take-over\nThat lets go of \
                TST-1. To go on with it, claim it again: non claim TST-1\n";
    assert!(why.ends_with(ways) && !why.contains("go back"), "{why}");
    let (code, value) = runs("run-2").json(&["whoami"]);
    assert_eq!(code, 2);
    assert_eq!(value["error"]["stand_down"], "name_in_use");

    let said = elsewhere.does(&["sign-on", "--take-over"]);
    let here = team.plain(elsewhere.folder.to_str().unwrap());
    let expected = format!(
        "You're on shift as \"agent-a\", here:\n> {here}\nUse `non` in this folder or one below \
         it. A git worktree or another repository in here is a place of its own: if you work in \
         one, sign on there. Find work with non next\n"
    );
    assert_eq!(said, expected);
}

#[test]
fn a_worktree_in_the_repository_is_a_place_of_its_own() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("One");
    let two = a.folder.join(".worktrees/two");
    fs::create_dir_all(a.folder.join(".git")).unwrap();
    fs::create_dir_all(&two).unwrap();
    fs::write(two.join(".git"), "gitdir: ../../.git/worktrees/two\n").unwrap();
    let there = a.at(&two);
    let said = a.does(&["sign-on"]);
    assert!(
        said.contains("if you work in one, sign on there."),
        "{said}"
    );
    a.does(&["claim", &id]);
    let why = there.fails(2, &["comment", &id, "Hello"]);
    // What the refusal says to do works, one step after the other.
    assert!(why.contains("type `non sign-off` there"), "{why}");
    assert!(why.contains("`non sign-on` here"), "{why}");
    a.does(&["sign-off"]);
    there.does(&["sign-on"]);
    there.does(&["claim", &id]);
    there.does(&["comment", &id, "Hello"]);
}

#[test]
fn trouble_with_git_in_the_middle_of_a_shift_changes_nothing() {
    let team = Team::new();
    let id = team.issue("One");
    // What a person has set up for git, away from where the agents work.
    let person = team.server.folder(&team.real("home TST"));
    let settings = person.join(".gitconfig");
    let a = team.agent("agent-a").with("HOME", person.to_str().unwrap());
    let git = |folder: &Path, words: &[&str]| {
        let mut git = Command::new("git");
        // Nothing of whoever runs the tests has a say, not even a repository.
        git.env_clear()
            .env("PATH", std::env::var_os("PATH").unwrap());
        git.env("HOME", &person).args(words).current_dir(folder);
        git.output().unwrap().status.success()
    };
    let asks = ["rev-parse", "--show-toplevel"];
    assert!(git(&a.folder, &["init", "--quiet"]));
    let inside = a.folder.join("inside");
    fs::create_dir(&inside).unwrap();
    let below = a.at(&inside);
    a.does(&["sign-on"]);
    a.does(&["claim", &id]);

    let goes_on = |agents: [&common::Agent; 2]| {
        for agent in agents {
            agent.does(&["comment", &id, "It goes on"]);
            assert!(
                agent
                    .does(&["whoami"])
                    .contains("You've been on shift since ")
            );
        }
    };
    goes_on([&a, &below]);
    // The person's configuration breaks, for every repository at once.
    fs::write(&settings, "[broken\n").unwrap();
    assert!(!git(&inside, &asks));
    goes_on([&a, &below]);
    fs::remove_file(&settings).unwrap();
    assert!(git(&inside, &asks));
    // Then the repository's own.
    let config = a.folder.join(".git/config");
    let good = fs::read(&config).unwrap();
    fs::write(&config, "[broken\n").unwrap();
    assert!(!git(&inside, &asks));
    goes_on([&a, &below]);
    // One that signed on while it was broken is in the same place afterwards.
    a.does(&["sign-off"]);
    below.does(&["sign-on"]);
    fs::write(&config, good).unwrap();
    assert!(git(&inside, &asks));
    goes_on([&a, &below]);

    // There may be no git at all, or one that would leave a trace if it was started.
    let bin = team.server.folder(&team.real("bin TST"));
    goes_on(
        [&a, &below]
            .map(|agent| agent.with("PATH", bin.to_str().unwrap()))
            .each_ref(),
    );
    let trace = bin.join("started");
    let tells = format!("#!/bin/sh\necho x > '{}'\nexit 128\n", trace.display());
    fs::write(bin.join("git"), tells).unwrap();
    fs::set_permissions(bin.join("git"), fs::Permissions::from_mode(0o700)).unwrap();
    goes_on(
        [&a, &below]
            .map(|agent| agent.with("PATH", bin.to_str().unwrap()))
            .each_ref(),
    );
    assert!(!trace.exists());
}

#[test]
fn news_can_be_read_even_if_the_rest_of_the_answer_is_newer() {
    let team = Team::on(std::sync::Arc::new(common::Server::start()));
    let a = team.agent("agent-a");
    let _fake = common::fake::Fake::on(&team.server.home, |_| {
        common::fake::Answer::Json(
            200,
            json!({
                "ok": {}, "notice": { "line": "The owner gave you TST-1.", "asks": [] }
            }),
        )
    });
    for words in [
        &["list"][..],
        &["view", "TST-1"],
        &["save", "1", "--to", "copy"],
    ] {
        let why = a.fails(1, words);
        assert!(why.contains("The owner gave you TST-1."), "{why}");
    }
}

#[test]
fn a_refused_attachment_doesnt_tell_the_agent_about_an_assignment() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let (given, other) = (team.issue("One"), team.issue("Two"));
    a.does(&["sign-on"]);
    let crew = a.ok(&["whoami"])["crew"].clone();
    let give = |to: Value| {
        team.owner(json!({ "owner": { "end_claim": { "id": given, "move_to": to, "had": team.shown(&given) } } }));
    };
    give(crew);
    let outside = team.server.folder(&team.real("outside TST")).join("file");
    fs::write(&outside, "Some words").unwrap();
    let why = a.fails(1, &["attach", &other, outside.to_str().unwrap()]);
    assert!(why.contains("isn't in the folder"), "{why}");
    give(Value::Null);
    let said = a.does(&["whoami"]);
    assert!(!said.contains("Your claim"), "{said}");
}

#[test]
fn a_file_goes_there_and_back() {
    let team = Team::new();
    let (a, b) = (team.agent("agent-a"), team.agent("agent-b"));
    let id = team.issue("With a file");
    a.does(&["claim", &id]);
    let content: Vec<u8> = (0..=255).cycle().take(300_000).collect();
    fs::write(a.folder.join("a photo.png"), &content).unwrap();
    let said = a.does(&["attach", &id, "a photo.png"]);
    let number = a.ok(&["view", &id])["attachments"][0]["id"].to_string();
    let expected = format!(
        "Attached file number {number} to TST-1. It is called:\n> a photo.png\nTo use it as proof: \
         non prove TST-1 TEXT --file {number}\n"
    );
    assert_eq!(said, expected);
    // The same name again is a new version of it.
    fs::write(a.folder.join("other.png"), "newer").unwrap();
    let said = a.does(&["attach", &id, "other.png", "--name", "a photo.png"]);
    let expected = format!(
        "Attached version 2 of file number {number} to TST-1 using the same \
                            filename."
    );
    assert!(said.contains(&expected), "{said}");
    // Even if the copy fails, the answer about the file can have news.
    b.does(&["sign-on"]);
    let crew = b.ok(&["whoami"])["crew"].clone();
    let given = team.issue("Another");
    team.owner(json!({ "owner": { "end_claim": { "id": given, "move_to": crew, "had": team.shown(&given) } } }));
    let why = b.fails(1, &["save", &number, "--to", "missing/copy.png"]);
    assert!(why.contains("The owner gave you TST-2."), "{why}");
    a.does(&[
        "prove",
        &id,
        "As in it",
        "--file",
        &number,
        "--version",
        "1",
    ]);

    let said = b.does(&["save", &number, "--to", "copy.png", "--version", "1"]);
    let expected =
        format!("File number {number} of TST-1, version 1, 300 KB, is saved here:\n> copy.png\n");
    assert!(said.starts_with(&expected), "{said}");
    assert!(said.ends_with(" Version 2 is newer.\n"), "{said}");
    let copy = b.folder.join("copy.png");
    assert!(fs::read(&copy).unwrap() == content);
    let mode = fs::metadata(&copy).unwrap().permissions().mode();
    assert_eq!(mode & 0o777, 0o600);
    // Nothing is ever written over, and nothing else is left there.
    let why = b.fails(1, &["save", &number, "--to", "copy.png"]);
    assert!(why.starts_with("That path already exists"));
    assert!(fs::read(&copy).unwrap() == content);
    b.does(&["save", &number, "--to", "newest.png"]);
    assert_eq!(fs::read(b.folder.join("newest.png")).unwrap(), b"newer");
    assert_eq!(fs::read_dir(&b.folder).unwrap().count(), 2);
    b.fails(1, &["save", "999999", "--to", "nothing"]);
    assert_eq!(fs::read_dir(&b.folder).unwrap().count(), 2);
}

#[test]
fn an_attachment_joins_only_against_the_version_that_shift_read() {
    let team = Team::new();
    let (a, b) = (team.agent("agent-a"), team.agent("agent-b"));
    let id = team.issue("Two edits");
    a.does(&["claim", &id]);
    b.does(&["sign-on"]);
    let path = a.folder.join("one.txt");
    fs::write(&path, "one\ntwo\nthree\n").unwrap();
    let number = a.ok(&["attach", &id, "one.txt"])["id"].to_string();
    a.does(&["save", &number, "--to", "copy.txt"]);
    fs::write(b.folder.join("one.txt"), "one\ntwo\nTHREE\n").unwrap();
    b.does(&["attach", &id, "one.txt", "--anyway"]);
    fs::write(&path, "ONE\ntwo\nthree\n").unwrap();
    let said = a.does(&["attach", &id, "one.txt"]);
    assert!(said.contains("joined with version 2"), "{said}");
    a.does(&["save", &number, "--to", "joined.txt"]);
    assert_eq!(
        fs::read_to_string(a.folder.join("joined.txt")).unwrap(),
        "ONE\ntwo\nTHREE\n"
    );
}

#[test]
fn text_comes_from_standard_input_or_not_at_all() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("One");
    let with = |words: &[&str], input: &[u8]| {
        let said = a.non_with(words, Some(input));
        assert_eq!(said.code, Some(0), "{said:?}");
        said.out
    };
    with(&["comment", &id, "-"], b"one\r\n");
    with(&["comment", &id, "--", "-"], b"not this");
    with(&["comment", &id, "a", "-", "b"], b"not this");
    with(
        &["handoff", &id, "--tried", "-", "--next", "Go on"],
        b"- a\n- b\n",
    );
    let out = with(&["create", "Another", "--desc", "-"], b"line 1\n\nline 3");
    assert!(out.starts_with("TST-2\n"));
    let view = a.ok(&["view", &id]);
    let bodies: Vec<&Value> = view["comments"]
        .as_array()
        .unwrap()
        .iter()
        .map(|comment| &comment["body"])
        .collect();
    assert_eq!(bodies, ["one", "-", "a - b"]);
    assert_eq!(view["handoffs"][0]["tried"], "- a\n- b");
    assert_eq!(a.ok(&["view", "TST-2"])["description"], "line 1\n\nline 3");

    // What can't be text is never sent.
    let too_long = vec![b'x'; nonlinear_wire::MAX_CALL + 1];
    for (input, why) in [
        (&b"caf\xe9"[..], "isn't UTF-8 text"),
        (&too_long, "more than"),
    ] {
        let said = a.non_with(&["comment", &id, "-"], Some(input));
        assert_eq!((said.code, said.out.as_str()), (Some(1), ""));
        assert!(said.err.contains(why), "{}", said.err);
        assert!(
            said.err.to_lowercase().contains("nothing was done"),
            "{}",
            said.err
        );
    }
    let said = a.non_with(
        &["handoff", &id, "--tried", "-", "--next", "-"],
        Some(b"twice"),
    );
    assert_eq!(said.code, Some(1), "{said:?}");
    // And a word that isn't text neither.
    let mut command = a.command(&["comment", &id]);
    command.arg(std::ffi::OsStr::from_bytes(b"caf\xe9"));
    let said = run(command, None);
    assert_eq!(said.code, Some(1));
    assert!(said.err.contains("it isn't UTF-8"), "{said:?}");
    assert_eq!(a.ok(&["comments", &id]).as_array().unwrap().len(), 3);
}

#[test]
fn an_issue_isnt_finished_by_asking_for_help() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("One");
    a.does(&["claim", &id]);
    for word in [
        "--help",
        "-h",
        "-help",
        "help",
        "--version",
        "-V",
        "--json",
        "--anyway",
        "--agent=agent-a",
    ] {
        let said = a.non(&["done", &id, word]);
        assert_eq!(said.code, Some(1), "{said:?}");
        assert!((said.out + &said.err).contains("Nothing was done"));
    }
    assert_eq!(a.ok(&["view", &id])["status"], "In progress");
    assert!(a.does(&["done", "--help"]).contains("Usage: non done"));
}

#[test]
fn no_text_is_kept_in_half() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("One");
    for (words, ends) in [
        (
            "ask TST-1 Should I use --pick or --reason here?",
            "Put the text in quotes.\n",
        ),
        (
            "create Document the --label option",
            "Put the text in quotes.\n",
        ),
        (
            "learn The --agent option is good --source x",
            "Put the text in quotes.\n",
        ),
        ("prove TST-1 It works --line 1", "Put the text in quotes.\n"),
        // The owner would read "is quicker Which one?".
        (
            "ask TST-1 --reason it is quicker Which one?",
            "Put each text in quotes.\n",
        ),
        (
            "create --desc Too small Bigger",
            "Put each text in quotes.\n",
        ),
    ] {
        let words: Vec<&str> = words.split(' ').collect();
        let why = a.fails(1, &words);
        assert!(why.ends_with(ends), "{words:?}: {why}");
    }
    let (code, value) = a.json(&["create", "Fix", "the", "flag", "--anyway"]);
    assert_eq!((code, &value["error"]["stand_down"]), (1, &Value::Null));
    assert_eq!(a.ok(&["view", &id])["asks"], json!([]));
    assert_eq!(
        a.ok(&["list", "--team", "TST"]).as_array().unwrap().len(),
        1
    );
    a.does(&[
        "ask",
        &id,
        "Should I use --pick or --reason here?",
        "--pick=--pick",
    ]);
    let ask = a.ok(&["view", &id])["asks"][0].clone();
    assert_eq!(ask["question"], "Should I use --pick or --reason here?");
}

#[test]
fn a_new_issue_gets_what_was_said_of_it() {
    let team = Team::new();
    let a = team.agent("agent-a");
    team.issue("The whole");
    let said = a.does(&[
        "create",
        "A part",
        "--start",
        "2027-01-10",
        "--due",
        "2027-01-15",
        "--label",
        "big",
        "--label",
        "Size › L",
        "--platform",
        "iPhone",
        "--parent",
        "TST-1",
        "--done-means",
        "It works",
        "--done-means",
        "It is quick",
        "--touches",
        "src/a.rs",
        "--touches",
        "src/b.rs",
    ]);
    // The ID alone comes first, for scripts.
    assert_eq!(
        said,
        "TST-2\nIssue filed and unclaimed. Claim it with non claim TST-2\n"
    );
    let issue = a.ok(&["view", "TST-2"]);
    let mut labels: Vec<&str> = issue["labels"]
        .as_array()
        .unwrap()
        .iter()
        .map(|label| label.as_str().unwrap())
        .collect();
    labels.sort_unstable();
    assert_eq!(labels, ["Platform › iPhone", "Size › L", "big"]);
    assert_eq!(issue["parent"], "TST-1");
    assert_eq!(issue["starts_on"], "2027-01-10");
    assert_eq!(issue["due_on"], "2027-01-15");
    assert_eq!(issue["done_means"][1]["text"], "It is quick");
    assert_eq!(issue["touches"], json!(["src/a.rs", "src/b.rs"]));
    assert_eq!(issue["created_by"], "agent-a");
    assert_eq!(issue["outside"], false);
}

#[test]
fn a_checker_cant_claim_the_work_after_the_owner_accepts_it() {
    let team = Team::new();
    let (a, b) = (team.agent("agent-a"), team.agent("agent-b"));
    let id = team.issue("One");
    a.does(&["claim", &id]);
    a.does(&["done", &id, "Built."]);
    b.does(&["claim", &id]);
    let had = team.shown(&id);
    team.owner(json!({ "check": { "id": id, "had": had, "pass": true, "text": "Accepted." } }));
    let why = b.fails(2, &["unclaim", &id]);
    assert!(why.contains("Nobody has to check it now."), "{why}");
    assert!(!why.contains("non claim"), "{why}");
}

#[test]
fn a_check_from_the_same_run_says_that_the_owner_still_has_to_look() {
    let team = Team::new();
    let a = team.agent("agent-a").with("NONLINEAR_SESSION", "one");
    let b = team.agent("agent-b").with("NONLINEAR_SESSION", "one");
    let id = team.issue("One");
    a.does(&["claim", &id]);
    a.does(&["done", &id, "Built."]);
    b.does(&["sign-on"]);
    let claim = b.does(&["claim", &id]);
    assert!(
        claim.contains("This run also did the work")
            && claim.contains("needs the owner's approval"),
        "{claim}"
    );
    let answer = b.does(&["check", &id, "--pass", "Seen."]);
    assert!(
        answer.contains("same run") && answer.contains("the owner must approve it"),
        "{answer}"
    );
    let view = a.does(&["view", &id]);
    assert!(view.contains("from the same run as the work"), "{view}");
    assert!(
        view.contains("Only the owner can accept the work."),
        "{view}"
    );
}

#[test]
fn a_shared_folder_alone_does_not_hold_up_a_check() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let b = team.agent("agent-b").at(&a.folder);
    let id = team.issue("One");
    a.does(&["claim", &id]);
    a.does(&["done", &id, "Built."]);
    a.does(&["sign-off"]);
    b.does(&["claim", &id]);
    b.does(&["check", &id, "--pass", "Seen."]);
    assert!(
        b.does(&["comments", &id])
            .contains("from the same folder as the work")
    );
}

#[test]
fn it_says_so_to_the_agent_and_exits_0() {
    // The limit is for everybody, so this server can't be shared.
    let team = Team::on(std::sync::Arc::new(common::Server::start()));
    let a = team.agent("agent-a");
    let b = team.agent("agent-b");
    for title in ["One", "Two", "Three", "Four"] {
        team.issue(title);
    }
    b.does(&["claim", "TST-4"]);
    b.does(&["done", "TST-4", "Look at it."]);
    b.does(&["claim", "TST-3"]);
    b.does(&["unclaim", "TST-3", "Half done."]);
    // The server itself can have a notice open already.
    for n in team.server.store.open_asks().unwrap().len()..7 {
        team.server
            .store
            .system_notice(&format!("Please look at {n}."))
            .unwrap();
    }
    a.does(&["sign-on"]);
    a.does(&["claim", "TST-2"]);
    team.owner(json!({"owner":{"pause":{"what":"all","until":null}}}));
    assert!(a.does(&["next"]).contains("non brief TST-2"));
    let why = a.fails(2, &["claim", "TST-4"]);
    assert_eq!(why.trim().lines().count(), 1, "{why}");
    assert!(why.contains("owner paused") && a.does(&["next"]).contains("owner paused"));
    team.owner(json!({"owner":{"go_on":{"what":"all"}}}));
    team.owner(json!({"owner":{"set_waits_for_me":{"limit":6}}}));
    let said = a.does(&["next"]);
    // The server can have opened a notice of its own meanwhile.
    let waiting = team.server.store.open_asks().unwrap().len();
    assert!(
        said.contains(&format!(
            "{waiting} things wait for the owner. Until they have looked: TST-4 needs a check."
        )),
        "{said}"
    );
    assert!(
        said.contains("non claim TST-4") && !said.contains("TST-1"),
        "{said}"
    );
    let (code, reply) = a.json(&["next"]);
    assert_eq!(code, 0);
    assert_eq!(reply["ok"][0]["issue"]["id"], "TST-4", "{reply}");
    assert_eq!(reply["held"]["waiting"], waiting);
    a.does(&["claim", "TST-4"]);
    let said = a.does(&["next"]);
    assert!(
        said.contains("TST-4") && !said.contains("non next"),
        "{said}"
    );
    assert!(said.contains("TST-3 can continue."), "{said}");
    assert!(said.contains("Work that has begun goes on."), "{said}");
    let why = a.fails(2, &["claim", "TST-1"]);
    let waiting = team.server.store.open_asks().unwrap().len();
    assert!(
        why.contains(&format!("{waiting} things wait for the owner"))
            && why.contains("Work that has begun goes on.")
            && !why.contains("non next"),
        "{why}"
    );
}

#[test]
fn both_guides_explain_when_a_pass_waits() {
    let owner = include_str!("../../../docs/guide/for-you.md");
    let agent = include_str!("../../../docs/guide/for-agents.md");
    for guide in [owner, agent] {
        let text = guide.split_whitespace().collect::<Vec<_>>().join(" ");
        assert!(text.contains("same run") && text.contains("own work") && text.contains("helpers"));
        assert!(!text.contains("checks and proof can't be undone"));
    }
}

#[test]
fn a_hold_in_an_empty_area_points_to_checks_elsewhere() {
    let team = Team::on(std::sync::Arc::new(common::Server::start()));
    let a = team.agent("agent-a");
    let b = team.agent("agent-b");
    let id = team.issue("Needs a check");
    b.does(&["claim", &id]);
    b.does(&["done", &id, "Please check."]);
    team.owner(json!({"owner":{"set_waits_for_me":{"limit":0}}}));
    a.does(&["sign-on"]);
    let said = a.does(&["next", "--area", "Elsewhere"]);
    assert!(
        said.contains("No work to claim in that area right now. Run non next to check all areas."),
        "{said}"
    );
    assert!(!said.contains("stop until"), "{said}");
    let all = a.does(&["next"]);
    assert!(
        all.contains(&id) && !all.contains("Anywhere: non next"),
        "{all}"
    );
}
