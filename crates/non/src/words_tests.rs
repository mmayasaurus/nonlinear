use std::time::Duration;

use nonlinear_wire::{CRASHED, ErrorBody, Me, Role, for_a_shell};
use serde_json::Value;

use super::{attach_line, failed, hint, not_saved, retired, summed_up, whoami, with_option};
use crate::args::{Cli, Command};
use crate::client::{ClientError, PATIENCE};
use clap::Parser;
use nonlinear_wire::Show;

#[test]
fn a_word_stays_one_word_in_a_shell() {
    for (word, written) in [
        ("voice", "voice"),
        ("src/a.rs", "src/a.rs"),
        ("café", "café"),
        ("voice input", "'voice input'"),
        ("$(date)", "'$(date)'"),
        ("it's", r"'it'\''s'"),
        ("", "''"),
    ] {
        assert_eq!(for_a_shell(word), written);
    }
}

#[test]
fn a_proposed_option_value_beginning_with_a_dash_still_parses() {
    let mut options = String::new();
    with_option(&mut options, "--name", Some("--anyway"));
    let line = attach_line(
        "non",
        "TST-1",
        std::path::Path::new("plain.txt"),
        &(options + " --anyway"),
    );
    assert_eq!(line, "non attach TST-1 plain.txt --name=--anyway --anyway");
    let words: Vec<&str> = line.split_whitespace().collect();
    let parsed = Cli::try_parse_from(words).expect("proposed command should parse");
    match parsed.command {
        Command::Attach { name, anyway, .. } => {
            assert_eq!(name.as_deref(), Some("--anyway"));
            assert!(anyway);
        }
        other => panic!("{other:?}"),
    }
}

#[test]
fn none_is_only_said_if_it_is_known() {
    for (got, unsure, untried, expected) in [
        (
            &[][..],
            &[][..],
            &["A-1", "A-2"][..],
            "You didn't claim any issues. Not attempted: A-1, A-2.",
        ),
        (
            &[],
            &["A-1"],
            &["A-2"],
            "Claim status unknown for A-1. Not attempted: A-2.",
        ),
        (
            &["A-1", "A-2"],
            &["A-3"],
            &[],
            "You claimed A-1, A-2. Claim status unknown for A-3.",
        ),
        (
            &["A-1"],
            &[],
            &["A-2"],
            "You claimed A-1. Not attempted: A-2.",
        ),
    ] {
        assert_eq!(summed_up(got, unsure, untried), expected);
    }
}

#[test]
fn an_answer_that_never_comes_says_how_to_find_out() {
    let comment = Command::Comment {
        outside: false,
        edit: None,
        id: "TST-1".into(),
        text: vec!["Hello".into()],
    };
    assert_eq!(
        failed(ClientError::Late(PATIENCE), &comment).message,
        "Nonlinear hasn't answered for 60 seconds.\nThe outcome is unknown. Before retrying, check \
         the result using non view TST-1"
    );
    let view = Command::View { id: "TST-1".into() };
    let briefly = ClientError::Late(Duration::from_millis(1_200));
    let said = failed(briefly, &view).message;
    assert!(
        said.starts_with("Nonlinear hasn't answered for 1 second.\n"),
        "{said}"
    );
    assert_eq!(
        failed(ClientError::Late(PATIENCE), &view).message,
        "Nonlinear hasn't answered for 60 seconds.\nThis was a read-only request. Nothing changed. \
         Try again in a moment."
    );
}

/// Whoever asks who they are hears what to call the owner, if the owner has said so.
#[test]
fn an_agent_hears_what_the_owner_is_called() {
    let said = |owner_name: Option<&str>| {
        let me = Me {
            role: Role::Crew,
            crew: Some(1),
            name: Some("agent-a".into()),
            family: None,
            teams: Vec::new(),
            teams_in_trash: Vec::new(),
            session: None,
            owner_name: owner_name.map(str::to_owned),
        };
        whoami(&Show::new(None), me)
    };
    assert_eq!(
        said(Some("Skipper")),
        "You are \"agent-a\".\nYou can work in every team.\nThe owner is called:\n> Skipper\nYou \
         aren't on shift. To start: non sign-on"
    );
    assert!(!said(None).contains("The owner is called"));
}

#[test]
fn whoever_can_only_read_hears_what_the_owner_is_called_too() {
    let mut me = Me {
        role: Role::ReadOnly,
        crew: None,
        name: None,
        family: None,
        teams: Vec::new(),
        teams_in_trash: Vec::new(),
        session: None,
        owner_name: None,
    };
    let show = Show::new(None);
    let without = whoami(&show, me.clone());
    assert!(without.contains("Read-only access"));
    assert!(!without.contains("The owner is called"));
    me.owner_name = Some("Skipper".into());
    assert_eq!(
        whoami(&show, me),
        format!("{without}\nThe owner is called:\n> Skipper")
    );
}

#[test]
fn a_report_is_only_said_to_be_lost_if_that_is_known() {
    let done = Command::Done {
        id: "TST-1".into(),
        text: vec!["It works".into()],
    };
    let refused = |message: &str, nothing_done| {
        ClientError::Refused(Box::new(ErrorBody {
            stand_down: None,
            message: message.into(),
            detail: Value::Null,
            notice: None,
            life: None,
            nothing_done,
        }))
    };
    let keep = "Your report wasn't saved, so keep it.";
    assert_eq!(
        not_saved("non", &refused("No.", true), &done).as_deref(),
        Some(keep)
    );
    assert_eq!(not_saved("non", &refused("No.", false), &done), None);
    // It may have been saved before the crash, or by the try whose answer was lost.
    assert_eq!(not_saved("non", &refused(CRASHED, false), &done), None);
    let later = ClientError::Later(Box::new(refused("No.", false)));
    assert_eq!(not_saved("non", &later, &done), None);
    assert_eq!(not_saved("non", &ClientError::Late(PATIENCE), &done), None);
    let view = Command::View { id: "TST-1".into() };
    assert_eq!(not_saved("non", &refused("No.", true), &view), None);
    // Without a word there is nothing to keep.
    let bare = Command::Done {
        id: "TST-1".into(),
        text: vec![" ".into()],
    };
    assert_eq!(
        not_saved("non", &refused("Say what you did.", true), &bare),
        None
    );
}

/// No team at all means every team, so this has to be told apart from it.
#[test]
fn somebody_whose_teams_are_all_in_the_trash_hears_that() {
    let said = |teams: &[&str], gone: &[&str]| {
        let me = Me {
            role: Role::Crew,
            crew: Some(1),
            name: Some("agent-a".into()),
            family: None,
            teams: teams.iter().map(ToString::to_string).collect(),
            teams_in_trash: gone.iter().map(ToString::to_string).collect(),
            session: None,
            owner_name: None,
        };
        let all = whoami(&Show::new(None), me);
        all.lines().nth(1).unwrap().to_owned()
    };
    assert_eq!(said(&[], &[]), "You can work in every team.");
    assert_eq!(said(&["TST"], &["OTH"]), "You can work in: TST.");
    assert_eq!(
        said(&[], &["OTH"]),
        "All your teams are in Trash (OTH). Ask the owner to assign you to an active team before \
         working."
    );
}

#[test]
fn a_checker_isnt_told_to_claim_accepted_work() {
    let mut refusal = crate::ending::Failed {
        stand_down: Some("claim_ended".into()),
        message: "The work was accepted. Nobody has to check it now.".into(),
        detail: serde_json::json!({"can_claim": false}),
        ..Default::default()
    };
    let command = Command::Unclaim {
        id: "TST-1".into(),
        reason: Vec::new(),
    };
    assert_eq!(
        super::hint("non", &refusal, &command).as_deref(),
        Some("What else there is: non next")
    );
    refusal.detail["can_claim"] = true.into();
    assert!(
        super::hint("non", &refusal, &command)
            .unwrap()
            .contains("non claim TST-1")
    );
}

/// The server says the same to a call that was on its way when the owner retired its agent.
/// Nothing is added to that: there is nothing else for it to take.
#[test]
fn somebody_who_was_retired_is_offered_nothing_else() {
    let stand_down = retired("agent-a");
    assert_eq!(stand_down.code(), 2);
    assert_eq!(hint("non", &stand_down, &Command::Mine), None);
    assert_eq!(
        stand_down.text(),
        "\"agent-a\" was retired by the owner. STAND DOWN: stop working. If that is a mistake, \
         tell the owner; they can bring \"agent-a\" back."
    );
}

#[test]
fn a_waiting_verdict_says_who_decides() {
    let outcome = nonlinear_wire::Outcome::NeedsCheck {
        level: "owner".into(),
    };
    let answer = crate::words::checked("non", "TST-1", &outcome);
    assert!(
        answer.contains("Review recorded on TST-1") && answer.contains("the owner must approve it")
    );
}
