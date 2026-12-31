//! Accounts get another name, or go, and the crew that runs on them goes along.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::path::PathBuf;

use common::asked::{lines_after, undo, undo_anyway};
use common::bin::{not_found, put_back, trash};
use common::edits::{events_after, invalid, kinds, nothing_changes};
use common::{MINUTE, newest_event, seed};
use nonlinear_core::testing::{Agent, Bench, owner_ctx};
use nonlinear_core::{
    AccountMove, AiProgram, Change, CoreError, Edit, Field, LeftFolder, NewAccount, NewCrew, Part,
    RemovedAccount, Report, SignOn, Spot, TrashKind, What, WhichAccount,
};
use nonlinear_wire::{ACCOUNTS_FOLDER, SettingsOf};
use serde_json::{Value, json};

const CLAUDE: WhichAccount = usual(AiProgram::Claude);
const CODEX: WhichAccount = usual(AiProgram::Codex);
const GEMINI: WhichAccount = usual(AiProgram::Antigravity);

const fn usual(program: AiProgram) -> WhichAccount {
    WhichAccount { program, id: None }
}

fn new(label: &str, program: AiProgram, own_key: bool) -> NewAccount {
    NewAccount {
        label: label.into(),
        program,
        own_key,
        usual: false,
    }
}

/// Adds one for Claude, with a folder that is called like it.
fn add(b: &Bench, label: &str) -> WhichAccount {
    let new = new(label, AiProgram::Claude, false);
    let id = b.store.add_account(&owner_ctx(), &new, label).unwrap();
    assert!(id.is_some());
    WhichAccount { id, ..CLAUDE }
}

fn rename(b: &Bench, which: WhichAccount, label: &str) -> Result<Vec<i64>, CoreError> {
    let from = b
        .store
        .accounts()
        .unwrap()
        .into_iter()
        .find(|one| one.which() == which)
        .map(|one| one.label)
        .unwrap_or_default();
    b.store.rename_account(&owner_ctx(), which, &from, label)
}

fn move_to(b: &Bench, crew: &[&Agent], account: WhichAccount) -> Result<Vec<i64>, CoreError> {
    let crew: Vec<i64> = crew.iter().map(|one| one.id).collect();
    b.store.move_crew(&owner_ctx(), &crew, account)
}

fn remove(
    b: &Bench,
    which: WhichAccount,
    moves: &[(&Agent, WhichAccount)],
) -> Result<(), CoreError> {
    let moves: Vec<AccountMove> = moves
        .iter()
        .map(|(one, account)| AccountMove {
            crew: one.id,
            account: *account,
        })
        .collect();
    b.store.remove_account(&owner_ctx(), which, &moves)
}

/// What stands beside somebody of the crew, retired or not.
fn has(b: &Bench, agent: &Agent) -> (Option<String>, String) {
    let sql = "SELECT account_label, family FROM crew WHERE id = ?1";
    let read = |c: &rusqlite::Connection| {
        Ok(c.query_row(sql, [agent.id], |r| Ok((r.get(0)?, r.get(1)?)))?)
    };
    b.store.read(read).unwrap()
}

fn is_on(b: &Bench, agent: &Agent, label: &str) {
    assert_eq!(has(b, agent).0.as_deref(), Some(label));
}

fn by_hand(b: &Bench, agent: &Agent, label: &str) {
    let sql = format!(
        "UPDATE crew SET account_label = '{label}' WHERE id = {}",
        agent.id
    );
    seed(b, "seed", &sql);
}

fn labels(b: &Bench) -> Vec<(Option<i64>, String)> {
    let all = b.store.accounts().unwrap().into_iter();
    all.map(|one| (one.id, one.label)).collect()
}

/// Nobody is at work any more.
fn all_sign_off(b: &Bench, agents: &[&Agent]) {
    for one in agents {
        b.store.sign_off(&one.ctx()).unwrap();
    }
}

fn agents(b: &Bench) -> [Agent; 3] {
    ["agent-a", "agent-b", "agent-c"].map(|name| b.agent(name, "one"))
}

// ---- Another name ----

/// Those who are retired are renamed along too, and so is whoever has the name in other letters.
#[test]
fn everybody_who_runs_on_it_goes_along_with_a_new_name() {
    let b = Bench::quick();
    let [one, two, three] = agents(&b);
    let second = add(&b, "Second");
    move_to(&b, &[&one, &two], second).unwrap();
    by_hand(&b, &two, "sECOND");
    move_to(&b, &[&three], CODEX).unwrap();
    trash(&b, TrashKind::Crew, one.id);

    let at = newest_event(&b);
    let events = rename(&b, second, "  For the long jobs ").unwrap();
    let made = events_after(&b, at);
    assert_eq!(kinds(&made), ["account.rename"]);
    assert_eq!(events.len(), 1);
    assert_eq!(b.store.changes_since(at).unwrap().parts, [Part::Crew]);
    is_on(&b, &one, "For the long jobs");
    is_on(&b, &two, "For the long jobs");
    is_on(&b, &three, "Codex");
    put_back(&b, TrashKind::Crew, one.id);
    let its = b.store.account_of(one.id).unwrap().1.unwrap();
    assert_eq!(
        (its.which(), its.folder.as_deref()),
        (second, Some("Second"))
    );

    let undone = undo(&b, events[0]).unwrap();
    assert_eq!(
        undone.message,
        "The account \"For the long jobs\" is called \"Second\" again."
    );
    is_on(&b, &one, "Second");
    is_on(&b, &two, "Second");
    // And there again.
    undo(&b, undone.events[0]).unwrap();
    is_on(&b, &two, "For the long jobs");
}

#[test]
fn a_usual_sign_in_gets_another_name_too() {
    let b = Bench::quick();
    let [one, ..] = agents(&b);
    move_to(&b, &[&one], CLAUDE).unwrap();
    rename(&b, CLAUDE, "Mine").unwrap();
    rename(&b, CLAUDE, "Ours").unwrap();
    is_on(&b, &one, "Ours");
    let there = [(None, "Ours"), (None, "Codex"), (None, "Antigravity")];
    assert_eq!(labels(&b), there.map(|(id, label)| (id, label.to_owned())));
    // Whoever takes the first one back hears who gave it the other one.
    let first = rename(&b, CODEX, "One").unwrap()[0];
    rename(&b, CODEX, "Two").unwrap();
    let when = b.store.now();
    b.pass(MINUTE);
    let other = new("Other", AiProgram::Codex, false);
    let id = b.store.add_account(&owner_ctx(), &other, "other").unwrap();
    rename(&b, WhichAccount { id, ..CODEX }, "Another").unwrap();
    let Err(CoreError::ChangedSince { changed, .. }) = undo(&b, first) else {
        panic!("not asked");
    };
    assert_eq!(changed[0].by.as_deref(), Some("owner"));
    assert_eq!(changed[0].at, Some(when));
    rename(&b, CODEX, "Codex").unwrap();
    // Its old name is free.
    assert_eq!(add(&b, "Claude").id, Some(2));
    assert!(invalid(rename(&b, CLAUDE, "claude")).contains("\"Claude\" already"));
}

#[test]
fn a_rename_waits_if_the_name_changed_while_writing() {
    let b = Bench::quick();
    let second = add(&b, "Second");
    rename(&b, second, "SECOND").unwrap();
    let no = nothing_changes(&b, &owner_ctx(), |ctx| {
        b.store.rename_account(ctx, second, "Second", "Third")
    });
    let CoreError::AccountRenamed(shown) = no else {
        panic!("{no}");
    };
    assert_eq!(shown, "SECOND");
    let events = b
        .store
        .rename_account(&owner_ctx(), second, &shown, "Third")
        .unwrap();
    undo(&b, events[0]).unwrap();
    assert!(labels(&b).contains(&(second.id, "SECOND".into())));
}

#[test]
fn a_new_name_keeps_to_the_rules_of_a_new_account() {
    let b = Bench::quick();
    let second = add(&b, "Second");
    let why = |label: &str| {
        let refused = nothing_changes(&b, &owner_ctx(), |ctx| {
            b.store.rename_account(ctx, second, "Second", label)
        });
        refused.to_string()
    };
    assert!(why("CODEX").contains("\"Codex\" already. Choose another name."));
    assert!(why(" ").contains("empty"));
    assert!(why("a\nb").contains("line breaks"));
    // Its own name in other letters is no other account's.
    assert_eq!(rename(&b, second, "SECOND").unwrap().len(), 1);
    assert_eq!(rename(&b, second, "SECOND").unwrap(), [0; 0]);
    for nobody in [
        WhichAccount {
            id: Some(9),
            ..second
        },
        WhichAccount {
            id: Some(1),
            ..CODEX
        },
    ] {
        assert!(not_found(rename(&b, nobody, "x")).contains("no such account"));
    }
}

/// Whoever takes back an older name is asked, and hears who has given it the newer one.
#[test]
fn a_name_that_was_changed_again_is_asked_about() {
    let b = Bench::quick();
    let [one, ..] = agents(&b);
    let second = add(&b, "Second");
    move_to(&b, &[&one], second).unwrap();
    let first = rename(&b, second, "Third").unwrap()[0];
    rename(&b, second, "Fourth").unwrap();
    let Err(CoreError::ChangedSince { changed, .. }) = undo(&b, first) else {
        panic!("not asked");
    };
    let [asked] = changed.as_slice() else {
        panic!("{changed:?}");
    };
    assert_eq!(asked.what, "the account \"Fourth\"");
    assert_eq!((asked.field, asked.called.as_str()), (None, "name"));
    assert_eq!(asked.now.as_deref(), Some("Fourth"));
    assert_eq!(asked.back.as_deref(), Some("Second"));
    assert_eq!(asked.by.as_deref(), Some("owner"));
    is_on(&b, &one, "Fourth");
    undo_anyway(&b, first).unwrap();
    is_on(&b, &one, "Second");

    // Another account has the old name by now, or the account is gone.
    let again = rename(&b, second, "Fifth").unwrap()[0];
    let other = add(&b, "second");
    assert!(invalid(undo(&b, again)).contains("called \"second\" by now"));
    all_sign_off(&b, &[&one]);
    remove(&b, other, &[]).unwrap();
    remove(&b, second, &[(&one, CLAUDE)]).unwrap();
    assert!(invalid(undo(&b, again)).contains("was removed since then"));
}

/// The history keeps what an account was called. Going back leads to the account, whatever that
/// is called by now, and never to one that isn't there.
#[test]
fn nobody_goes_back_to_a_name_that_is_gone() {
    let b = Bench::quick();
    let [one, two, _] = agents(&b);
    let (second, third) = (add(&b, "Second"), add(&b, "Third"));
    move_to(&b, &[&one, &two], second).unwrap();
    let moved = move_to(&b, &[&one, &two], third).unwrap();
    // A new name on either side is no change to the agents, so nobody is asked.
    rename(&b, second, "Renamed").unwrap();
    rename(&b, third, "Renamed too").unwrap();
    let undone = undo(&b, moved[0]).unwrap();
    is_on(&b, &one, "Renamed");
    is_on(&b, &two, "Renamed");
    undo(&b, undone.events[0]).unwrap();
    is_on(&b, &one, "Renamed too");

    // By an edit of one agent it is the same.
    let back = Edit {
        what: What::Crew(one.id),
        changes: vec![Change {
            field: Field::Account,
            from: json!("Renamed too"),
            to: json!("Codex"),
        }],
    };
    let edited = b.store.edit(&owner_ctx(), &[back]).unwrap();
    all_sign_off(&b, &[&one, &two]);
    remove(&b, third, &[(&two, CODEX)]).unwrap();
    // Another one gets the free name, and it still isn't the one that they had.
    add(&b, "Renamed too");
    let why = invalid(undo(&b, edited[0]));
    assert!(
        why.contains("\"Renamed too\" was removed since then"),
        "{why}"
    );
    is_on(&b, &one, "Codex");
}

#[test]
fn undo_asks_before_leaving_another_account_with_the_same_name() {
    let b = Bench::quick();
    let [one, ..] = agents(&b);
    b.store.sign_off(&one.ctx()).unwrap();
    let (second, third) = (add(&b, "Second"), add(&b, "Third"));
    move_to(&b, &[&one], second).unwrap();
    let moved = move_to(&b, &[&one], third).unwrap()[0];
    remove(&b, third, &[(&one, second)]).unwrap();
    move_to(&b, &[&one], add(&b, "Third")).unwrap();
    let Err(CoreError::ChangedSince { changed, .. }) = undo(&b, moved) else {
        panic!("not asked");
    };
    assert_eq!(changed[0].field, Some(Field::Account));
    is_on(&b, &one, "Third");
    undo_anyway(&b, moved).unwrap();
    is_on(&b, &one, "Second");
}

// ---- Several at once ----

#[test]
fn several_move_in_one_step_and_go_back_in_one() {
    let b = Bench::quick();
    let [one, two, three] = agents(&b);
    let second = add(&b, "Second");
    let glm = new("GLM", AiProgram::Claude, true);
    let glm = b.store.add_account(&owner_ctx(), &glm, "x").unwrap();
    move_to(&b, &[&one, &two], CODEX).unwrap();
    assert_eq!(has(&b, &one), (Some("Codex".into()), "Codex".into()));

    let at = newest_event(&b);
    let events = move_to(&b, &[&one, &two, &three], second).unwrap();
    let made = events_after(&b, at);
    // One for each of them, with the family in it.
    assert_eq!(kinds(&made), ["crew.account"; 3]);
    assert_eq!(events.len(), 3);
    for one in [&one, &two, &three] {
        assert_eq!(has(&b, one), (Some("Second".into()), "Claude".into()));
    }
    let undone = undo(&b, events[1]).unwrap();
    assert_eq!(undone.over, []);
    assert_eq!(has(&b, &one), (Some("Codex".into()), "Codex".into()));
    assert_eq!(has(&b, &three), (None, "one".into()));
    undo(&b, undone.events[0]).unwrap();
    assert_eq!(has(&b, &three), (Some("Second".into()), "Claude".into()));

    let glm = WhichAccount { id: glm, ..CLAUDE };
    move_to(&b, &[&one], glm).unwrap();
    assert_eq!(has(&b, &one).1, "GLM");
    move_to(&b, &[&one, &one], GEMINI).unwrap();
    assert_eq!(has(&b, &one).1, "Gemini");
    // Whoever is there already stays as they are.
    assert_eq!(move_to(&b, &[&one], GEMINI).unwrap(), [0; 0]);
}

#[test]
fn all_move_or_nobody_does() {
    let b = Bench::quick();
    let [one, two, _] = agents(&b);
    trash(&b, TrashKind::Crew, two.id);
    let refused = |crew: &[i64], account| {
        let why = nothing_changes(&b, &owner_ctx(), |ctx| {
            b.store.move_crew(ctx, crew, account)
        });
        why.to_string()
    };
    let retired = refused(&[one.id, two.id], CODEX);
    assert_eq!(retired, "\"agent-b\" isn't in the crew any more.");
    assert!(refused(&[one.id, 99], CODEX).contains("99"));
    let nowhere = WhichAccount {
        id: Some(1),
        ..CLAUDE
    };
    assert!(refused(&[one.id], nowhere).contains("no such account"));
}

// ---- Taking one out ----

#[test]
fn an_account_that_goes_leaves_nobody_behind() {
    let b = Bench::quick();
    let [one, two, three] = agents(&b);
    let second = add(&b, "Second");
    move_to(&b, &[&one, &two, &three], second).unwrap();
    by_hand(&b, &two, "second");
    trash(&b, TrashKind::Crew, three.id);
    all_sign_off(&b, &[&one, &two]);

    let at = newest_event(&b);
    remove(&b, second, &[(&one, CLAUDE), (&two, GEMINI)]).unwrap();
    assert_eq!(has(&b, &one), (Some("Claude".into()), "Claude".into()));
    assert_eq!(has(&b, &two), (Some("Antigravity".into()), "Gemini".into()));
    // Whoever brings them back has to choose.
    assert_eq!(has(&b, &three).0, None);
    put_back(&b, TrashKind::Crew, three.id);
    assert_eq!(b.store.account_of(three.id).unwrap(), (None, None));
    assert_eq!(labels(&b).len(), 3);

    let lines = lines_after(&b, at);
    let end = lines.iter().find(|line| line.what == "account.remove");
    let end = end.unwrap();
    assert_eq!((end.before.as_deref(), &end.after), (Some("Second"), &None));
    for line in lines.iter().filter(|line| line.what != "crew.bring_back") {
        assert!(!line.can_undo, "{line:?}");
        assert!(invalid(undo(&b, line.event)).contains("Removing an account can't"));
    }

    // Its folder is noted in the same step, for whoever takes it away.
    let gone = b.store.removed_accounts().unwrap();
    let [gone] = gone.as_slice() else {
        panic!("{gone:?}");
    };
    let left = LeftFolder {
        folder: "Second".into(),
        tried: false,
    };
    assert_eq!((gone.id, gone.program), (1, AiProgram::Claude));
    assert!(gone.signed_in && !gone.in_the_trash);
    assert_eq!(gone.left.as_ref(), Some(&left));
    let at = newest_event(&b);
    let gone = RemovedAccount {
        left: None,
        in_the_trash: true,
        signed_in: false,
        ..gone.clone()
    };
    b.store.note_what_became(&gone).unwrap();
    assert_eq!(newest_event(&b), at);

    // Its name is free and its number never comes again.
    assert_eq!(add(&b, "Second").id, Some(2));
    assert_eq!(add(&b, "Another").id, Some(3));
    let gone = b.store.removed_accounts().unwrap();
    assert_eq!((gone.len(), &gone[0].left), (1, &None));
}

#[test]
fn whoever_is_forgotten_or_wrong_is_named_and_nothing_changes() {
    let b = Bench::quick();
    let [one, two, three] = agents(&b);
    let second = add(&b, "Second");
    move_to(&b, &[&one, &two], second).unwrap();
    all_sign_off(&b, &[&one, &two, &three]);
    let gone = WhichAccount {
        id: Some(9),
        ..second
    };
    let why = |moves: &[(&Agent, WhichAccount)]| {
        let moves: Vec<AccountMove> = moves
            .iter()
            .map(|(one, account)| AccountMove {
                crew: one.id,
                account: *account,
            })
            .collect();
        let refused = nothing_changes(&b, &owner_ctx(), |ctx| {
            b.store.remove_account(ctx, second, &moves)
        });
        refused.to_string()
    };
    assert!(why(&[]).starts_with("agent-a and agent-b run on this account too"));
    assert!(why(&[(&one, CLAUDE)]).starts_with("agent-b runs on this account too"));
    let all = [(&one, CLAUDE), (&two, CODEX)];
    assert!(why(&[all[0], all[1], (&three, CLAUDE)]).starts_with("\"agent-c\" doesn't run on"));
    assert!(why(&[all[0], all[1], all[1]]).contains("\"agent-b\" an account twice"));
    assert!(why(&[all[0], (&two, second)]).contains("\"agent-b\" can't go to the account"));
    assert!(why(&[all[0], (&two, gone)]).contains("no such account"));
    trash(&b, TrashKind::Crew, two.id);
    assert_eq!(why(&all), "\"agent-b\" isn't in the crew any more.");
    // Whoever is retired isn't asked about.
    remove(&b, second, &all[..1]).unwrap();
    assert!(not_found(remove(&b, second, &[])).contains("no such account"));
}

/// The usual sign-in has no number and no folder of ours. It comes back when somebody adds one
/// for a program that the list has nothing of.
#[test]
fn the_usual_sign_in_goes_out_of_the_list_and_comes_back() {
    let b = Bench::quick();
    let add_new = |label, program, own_key| {
        let new = new(label, program, own_key);
        b.store.add_account(&owner_ctx(), &new, "x")
    };
    let label = b
        .store
        .accounts()
        .unwrap()
        .into_iter()
        .find(|a| a.which() == GEMINI)
        .unwrap()
        .label;
    b.store
        .pause(
            &owner_ctx(),
            &nonlinear_wire::PauseWhat::Account(label),
            None,
        )
        .unwrap();
    let paused = newest_event(&b);
    remove(&b, GEMINI, &[]).unwrap();
    assert_eq!(
        kinds(&events_after(&b, paused)),
        ["owner.pause", "account.remove"]
    );
    remove(&b, CLAUDE, &[]).unwrap();
    assert_eq!(b.store.removed_accounts().unwrap(), []);
    assert_eq!(labels(&b), [(None, "Codex".into())]);
    assert!(not_found(rename(&b, GEMINI, "x")).contains("no such account"));

    // A key needs a folder of its own, and there is nothing for it in Google's program.
    assert!(invalid(add_new("A key", AiProgram::Antigravity, true)).contains("whole Mac"));
    let at = newest_event(&b);
    assert_eq!(
        add_new("Google's", AiProgram::Antigravity, false).unwrap(),
        None
    );
    assert_eq!(kinds(&events_after(&b, at)), ["account.add"]);
    assert!(b.store.pauses().unwrap().is_empty());
    assert!(invalid(add_new("Two", AiProgram::Antigravity, false)).contains("whole Mac"));
    assert_eq!(add_new("GLM", AiProgram::Claude, true).unwrap(), Some(1));
    // The list has one of that program again, so the next one is a new one.
    assert_eq!(
        add_new("Claude", AiProgram::Claude, false).unwrap(),
        Some(2)
    );
    let there = [
        (None, "Codex"),
        (None, "Google's"),
        (Some(1), "GLM"),
        (Some(2), "Claude"),
    ];
    assert_eq!(labels(&b), there.map(|(id, label)| (id, label.to_owned())));
    // What worked with a key never signed in.
    remove(
        &b,
        WhichAccount {
            id: Some(1),
            ..CLAUDE
        },
        &[],
    )
    .unwrap();
    assert!(!b.store.removed_accounts().unwrap()[0].signed_in);
}

// ---- Whoever is at work on it ----

fn at_work_on(b: &Bench) -> Vec<(WhichAccount, String)> {
    let all = b.store.at_work_on().unwrap().into_iter();
    all.map(|(on, who)| (on, who.name)).collect()
}

/// Signs somebody on in their folder, as `non run` does.
fn run(b: &Bench, agent: &Agent, name: &str) -> (Agent, Spot) {
    launch(b, agent, name, None).unwrap()
}

fn launch(
    b: &Bench,
    agent: &Agent,
    name: &str,
    settings: Option<SettingsOf>,
) -> Result<(Agent, Spot), CoreError> {
    let place = nonlinear_wire::Place {
        program: "claude".into(),
        folder: b.dir.path().join(format!("crew-{}", agent.id)),
        worktree: None,
        session: Some(name.into()),
        program_run: None,
        settings,
    };
    let spot = Spot::look_up(&place).unwrap();
    let on = SignOn {
        program: place.program,
        folder: place.folder,
        worktree: None,
        external_id: place.session,
        hooked: false,
        wrapped: true,
        take_over: false,
    };
    let session = b.store.sign_on_at(&agent.ctx(), &on, &spot)?;
    let run = Agent {
        session,
        ..agent.clone()
    };
    Ok((run, spot))
}

fn accounts_folder(b: &Bench) -> PathBuf {
    b.dir.path().join(PathBuf::from_iter(ACCOUNTS_FOLDER))
}

fn with_folder(b: &Bench, label: &str) -> (WhichAccount, PathBuf) {
    let name = format!("claude-{}", uuid::Uuid::new_v4().simple());
    let new = new(label, AiProgram::Claude, false);
    let id = b.store.add_account(&owner_ctx(), &new, &name).unwrap();
    let folder = accounts_folder(b).join(name);
    (WhichAccount { id, ..CLAUDE }, folder)
}

#[test]
fn a_run_cannot_take_an_accounts_name_from_another_folder() {
    let b = Bench::quick();
    let [one, ..] = agents(&b);
    b.store.sign_off(&one.ctx()).unwrap();
    let (_, folder) = with_folder(&b, "Second");
    let outside = b.dir.path().join(folder.file_name().unwrap());
    let start = launch(&b, &one, "run-1", Some(SettingsOf::Folder(outside)));
    assert!(matches!(start, Err(CoreError::AccountFolderGone(why)) if why.contains("Try again")));
}

#[test]
fn a_run_holds_the_folder_it_was_given_or_doesnt_start() {
    let b = Bench::quick();
    let [one, ..] = agents(&b);
    b.store.sign_off(&one.ctx()).unwrap();
    let (second, folder) = with_folder(&b, "Second");
    move_to(&b, &[&one], second).unwrap();
    let start = |name| launch(&b, &one, name, Some(SettingsOf::Folder(folder.clone())));
    move_to(&b, &[&one], CLAUDE).unwrap();
    let (_, spot) = start("run-1").unwrap();
    assert_eq!(open_on(&b), [(second, true)]);
    assert!(invalid(remove(&b, second, &[])).contains("still at work"));
    says(&b, &one, &spot, Report::Ended);
    remove(&b, second, &[]).unwrap();
    assert!(
        matches!(start("run-2"), Err(CoreError::AccountFolderGone(why)) if why.contains("Try again"))
    );
    assert_eq!(open_on(&b), []);
}

/// A program stays on the account that it was started on, whatever its agent gets meanwhile.
#[test]
fn an_account_stays_for_as_long_as_a_program_runs_on_it() {
    let b = Bench::quick();
    let [one, two, three] = agents(&b);
    let second = add(&b, "Second");
    all_sign_off(&b, &[&one, &two, &three]);
    move_to(&b, &[&one, &two], second).unwrap();
    let why = |moves: &[(&Agent, WhichAccount)]| invalid(remove(&b, second, moves));
    let (run_of_two, spot) = run(&b, &two, "run-1");
    assert_eq!(at_work_on(&b), [(second, "agent-b".into())]);
    // Also if all of them have somewhere to go, and before anything else is said.
    let still = "agent-b is still at work on it. You can remove it when they have finished.";
    assert_eq!(why(&[]), still);
    let (_, spot_of_one) = run(&b, &one, "run-2");
    let both = "agent-a and agent-b are still at work on it. You can remove it when they have \
                finished.";
    assert_eq!(why(&[(&one, CLAUDE), (&two, CLAUDE)]), both);

    move_to(&b, &[&one, &two], CODEX).unwrap();
    rename(&b, second, "Another").unwrap();
    assert_eq!(why(&[]), both);
    // The next run is on the new one, also if it goes on in the same session.
    let id = b.issue("One");
    b.store.claim(&run_of_two.ctx(), &id, false, &[]).unwrap();
    let ends = |agent: &Agent, spot: &Spot| {
        let ctx = nonlinear_core::Ctx {
            session: None,
            ..agent.ctx()
        };
        b.store.report(&ctx, "claude", spot, Report::Ended).unwrap();
    };
    ends(&two, &spot);
    assert_eq!(at_work_on(&b), [(second, "agent-a".into())]);
    let (again, _) = run(&b, &two, "run-3");
    assert_eq!(again.session, run_of_two.session);
    let now = [(second, "agent-a".into()), (CODEX, "agent-b".into())];
    assert_eq!(at_work_on(&b), now);
    ends(&one, &spot_of_one);
    remove(&b, second, &[]).unwrap();
    // The usual ones keep to the same rule.
    assert_eq!(
        invalid(remove(&b, CODEX, &[(&one, CLAUDE), (&two, CLAUDE)])),
        still
    );
}

fn says(b: &Bench, agent: &Agent, spot: &Spot, what: Report) {
    let ctx = nonlinear_core::Ctx {
        session: None,
        ..agent.ctx()
    };
    b.store.report(&ctx, "claude", spot, what).unwrap();
}

/// How it is with whoever is on an account: on shift, or only with a program that is open.
fn open_on(b: &Bench) -> Vec<(WhichAccount, bool)> {
    let all = b.store.at_work_on().unwrap().into_iter();
    all.map(|(on, who)| (on, who.on_shift)).collect()
}

/// That is how an agent finishes: its window is still there. The work goes to others at once, and
/// the account stays until the companion says that the program has ended.
#[test]
fn a_program_that_is_still_open_holds_its_account_after_signing_off() {
    let b = Bench::quick();
    let [one, two, _] = agents(&b);
    let second = add(&b, "Second");
    all_sign_off(&b, &[&one, &two]);
    move_to(&b, &[&one, &two], second).unwrap();
    let (run_of_one, spot) = run(&b, &one, "run-1");
    let id = b.issue("One");
    b.store.claim(&run_of_one.ctx(), &id, false, &[]).unwrap();
    b.store.sign_off(&run_of_one.ctx()).unwrap();
    assert_eq!(open_on(&b), [(second, false)]);
    assert!(!b.store.member_at_work(one.id).unwrap().crew.on_shift);
    let (run_of_two, spot_of_two) = run(&b, &two, "run-2");
    b.store.claim(&run_of_two.ctx(), &id, false, &[]).unwrap();
    let why = || invalid(remove(&b, second, &[(&one, CLAUDE), (&two, CLAUDE)]));
    assert_eq!(
        why(),
        "agent-b is still at work on it. You can remove it when they have finished. agent-a isn't \
         at work any more, but the program is still open on it. Close that, and you can remove it."
    );
    b.store.sign_off(&run_of_two.ctx()).unwrap();
    assert_eq!(
        why(),
        "agent-a and agent-b aren't at work any more, but their programs are still open on it. \
         Close those, and you can remove it."
    );
    says(&b, &two, &spot_of_two, Report::Ended);

    // The companion goes on, for longer than anybody may be silent, and through a night.
    for _ in 0..90 {
        b.pass(MINUTE);
        says(&b, &one, &spot, Report::Running);
    }
    assert_eq!(open_on(&b), [(second, false)]);
    b.sleep(10 * 60 * MINUTE);
    assert_eq!(open_on(&b), [(second, false)]);
    b.store.tick().unwrap();
    assert_eq!(open_on(&b), [(second, false)]);
    // Nor does it bring the agent back, or its issue.
    assert!(!b.store.member_at_work(one.id).unwrap().crew.on_shift);
    says(&b, &one, &spot, Report::Ended);
    assert_eq!(open_on(&b), []);
    remove(&b, second, &[(&one, CLAUDE), (&two, CLAUDE)]).unwrap();
}

/// A companion that was ended itself can't say so.
#[test]
fn a_companion_that_is_silent_for_too_long_holds_nothing() {
    let b = Bench::quick();
    let [one, ..] = agents(&b);
    let second = add(&b, "Second");
    b.store.sign_off(&one.ctx()).unwrap();
    move_to(&b, &[&one], second).unwrap();
    let (first, _) = run(&b, &one, "run-1");
    b.store.sign_off(&first.ctx()).unwrap();
    b.pass(nonlinear_core::QUIET - MINUTE);
    b.sleep(10 * MINUTE);
    b.store.tick().unwrap();
    assert_eq!(open_on(&b), [(second, false)]);
    b.pass(2 * MINUTE);
    assert_eq!(open_on(&b), []);
    // A night doesn't bring an expired companion back.
    b.sleep(10 * 60 * MINUTE);
    b.store.tick().unwrap();
    assert_eq!(open_on(&b), []);
    // Somebody who is retired doesn't close the program with that either.
    run(&b, &one, "run-2");
    trash(&b, TrashKind::Crew, one.id);
    assert_eq!(open_on(&b), [(second, false)]);
    assert!(invalid(remove(&b, second, &[])).starts_with("agent-a isn't at work any more"));
}

#[test]
fn a_run_after_the_quiet_limit_doesnt_take_a_removed_account() {
    let b = Bench::quick();
    let [one, ..] = agents(&b);
    b.store.sign_off(&one.ctx()).unwrap();
    let second = add(&b, "Second");
    move_to(&b, &[&one], second).unwrap();
    let (first, spot) = run(&b, &one, "run-1");
    b.store.sign_off(&first.ctx()).unwrap();
    b.pass(nonlinear_core::QUIET + MINUTE);
    remove(&b, second, &[(&one, CLAUDE)]).unwrap();
    says(&b, &one, &spot, Report::Started(nonlinear_wire::Start::New));
    assert_eq!(open_on(&b), [(CLAUDE, true)]);
}

fn usual_hook(b: &Bench, one: &Agent, name: &str) {
    hook_on(b, one, name, SettingsOf::Usual);
}

/// The first hook of a program that somebody started without `non run`.
fn hook_on(b: &Bench, one: &Agent, name: &str, settings: SettingsOf) {
    let place = nonlinear_wire::Place {
        program: "claude".into(),
        folder: b.dir.path().join(format!("crew-{}", one.id)),
        worktree: None,
        session: Some(name.into()),
        program_run: None,
        settings: Some(settings),
    };
    let spot = Spot::look_up(&place).unwrap();
    says(b, one, &spot, Report::Started(nonlinear_wire::Start::New));
}

#[test]
fn a_hook_can_name_the_usual_sign_in_for_someone_without_an_account() {
    let b = Bench::quick();
    let [one, ..] = agents(&b);
    b.store.sign_off(&one.ctx()).unwrap();
    usual_hook(&b, &one, "run-1");
    assert_eq!(open_on(&b), [(CLAUDE, true)]);
    assert!(invalid(remove(&b, CLAUDE, &[])).contains("still at work"));
}

#[test]
fn a_hook_finds_a_listed_account_even_with_another_kind_of_folder_name() {
    let b = Bench::quick();
    let [one, ..] = agents(&b);
    b.store.sign_off(&one.ctx()).unwrap();
    let second = add(&b, "Second");
    let folder = accounts_folder(&b).join("Second");
    hook_on(&b, &one, "run-1", SettingsOf::Folder(folder));
    assert_eq!(open_on(&b), [(second, true)]);
}

#[test]
fn a_hook_in_an_unknown_account_folder_holds_neither_sign_in() {
    let b = Bench::quick();
    let [one, ..] = agents(&b);
    b.store.sign_off(&one.ctx()).unwrap();
    let second = add(&b, "Second");
    move_to(&b, &[&one], second).unwrap();
    let folder = accounts_folder(&b).join(format!("claude-{}", uuid::Uuid::new_v4().simple()));
    hook_on(&b, &one, "run-1", SettingsOf::Folder(folder));
    assert!(open_on(&b).is_empty(), "{:?}", open_on(&b));
}

#[test]
fn hooks_outside_an_accounts_own_folder_hold_the_usual_sign_in() {
    let b = Bench::quick();
    let agents = agents(&b);
    let (_, folder) = with_folder(&b, "Second");
    let name = |account: WhichAccount| {
        format!(
            "{}-{}",
            account.program.word(),
            uuid::Uuid::new_v4().simple()
        )
    };
    let folders = [
        b.dir.path().join(folder.file_name().unwrap()),
        accounts_folder(&b).join("mine").join(name(CLAUDE)),
        // A program without its own folders has no account folder names.
        accounts_folder(&b).join(name(GEMINI)),
    ];
    for (i, (agent, folder)) in agents.iter().zip(folders).enumerate() {
        b.store.sign_off(&agent.ctx()).unwrap();
        hook_on(&b, agent, &format!("run-{i}"), SettingsOf::Folder(folder));
        assert_eq!(open_on(&b), vec![(CLAUDE, true); i + 1]);
    }
}

#[test]
fn a_hook_on_the_usual_sign_in_holds_it_even_with_another_account_assigned() {
    let b = Bench::quick();
    let [one, ..] = agents(&b);
    b.store.sign_off(&one.ctx()).unwrap();
    let second = add(&b, "Second");
    move_to(&b, &[&one], second).unwrap();
    usual_hook(&b, &one, "run-1");
    assert_eq!(open_on(&b), [(CLAUDE, true)]);
    assert!(invalid(remove(&b, CLAUDE, &[])).contains("still at work"));
    remove(&b, second, &[(&one, CLAUDE)]).unwrap();
}

/// Whoever starts a program in the folder of an account runs on that one, whatever the owner has
/// chosen for the agent. A folder of no account is where the owner has the usual sign-in.
#[test]
fn a_hook_in_an_accounts_folder_holds_that_account_and_not_the_agents_own() {
    let b = Bench::quick();
    let [one, two, ..] = agents(&b);
    let (second, in_second) = with_folder(&b, "Second");
    let (third, in_third) = with_folder(&b, "Third");
    for agent in [&one, &two] {
        b.store.sign_off(&agent.ctx()).unwrap();
    }
    move_to(&b, &[&one], second).unwrap();
    hook_on(&b, &one, "run-1", SettingsOf::Folder(in_third));
    assert_eq!(open_on(&b), [(third, true)]);
    assert!(invalid(remove(&b, third, &[])).contains("still at work"));
    // The same run stays on it, whatever a later hook says.
    hook_on(&b, &one, "run-1", SettingsOf::Folder(in_second));
    assert_eq!(open_on(&b), [(third, true)]);
    let at_home = SettingsOf::Folder(b.dir.path().join("settings of my own"));
    hook_on(&b, &two, "run-2", at_home);
    assert!(
        at_work_on(&b)
            .iter()
            .any(|(on, who)| *on == CLAUDE && who == "agent-b")
    );
    remove(&b, second, &[(&one, CLAUDE)]).unwrap();
}

#[test]
fn a_hook_keeps_a_live_runs_account_but_can_start_the_next_on_the_usual_one() {
    let b = Bench::quick();
    let [one, ..] = agents(&b);
    b.store.sign_off(&one.ctx()).unwrap();
    let second = add(&b, "Second");
    move_to(&b, &[&one], second).unwrap();
    let (first, spot) = run(&b, &one, "run-1");
    b.store.sign_off(&first.ctx()).unwrap();
    usual_hook(&b, &one, "run-1");
    assert_eq!(open_on(&b), [(second, true)]);
    let session = b.store.session_for(one.id, &spot).unwrap();
    let ctx = nonlinear_core::Ctx {
        session,
        ..one.ctx()
    };
    b.store.claim(&ctx, &b.issue("One"), false, &[]).unwrap();
    says(&b, &one, &spot, Report::Ended);
    usual_hook(&b, &one, "run-2");
    assert_eq!(open_on(&b), [(CLAUDE, true)]);
}

#[test]
fn a_run_without_an_account_holds_the_programs_usual_sign_in() {
    let b = Bench::quick();
    let [one, ..] = agents(&b);
    b.store.sign_off(&one.ctx()).unwrap();
    run(&b, &one, "run-1");
    assert_eq!(open_on(&b), [(CLAUDE, true)]);
    assert!(invalid(remove(&b, CLAUDE, &[])).contains("still at work"));
}

/// Without a companion a conversation can start again under the same name, days later.
#[test]
fn an_old_conversation_starts_on_the_account_of_today() {
    let b = Bench::quick();
    let [one, ..] = agents(&b);
    let second = add(&b, "Second");
    b.store.sign_off(&one.ctx()).unwrap();
    move_to(&b, &[&one], second).unwrap();
    let on = SignOn {
        program: "claude".into(),
        folder: b.dir.path().join(format!("crew-{}", one.id)),
        worktree: None,
        external_id: Some("run-1".into()),
        hooked: true,
        wrapped: false,
        take_over: false,
    };
    let ctx = || nonlinear_core::Ctx {
        session: None,
        ..one.ctx()
    };
    let session = b.store.sign_on(&ctx(), on.clone()).unwrap();
    b.store
        .sign_off(&nonlinear_core::Ctx {
            session: Some(session),
            ..one.ctx()
        })
        .unwrap();
    move_to(&b, &[&one], CODEX).unwrap();
    b.store.sign_on(&ctx(), on).unwrap();
    assert_eq!(open_on(&b), [(CODEX, true)]);
    remove(&b, second, &[]).unwrap();
}

/// Its variables were set when it was started, whatever its agent has been given since.
#[test]
fn whoever_signs_on_again_in_the_same_program_is_on_the_account_of_that() {
    let b = Bench::quick();
    let [one, ..] = agents(&b);
    let second = add(&b, "Second");
    b.store.sign_off(&one.ctx()).unwrap();
    move_to(&b, &[&one], second).unwrap();
    let (first, spot) = run(&b, &one, "run-1");
    move_to(&b, &[&one], CODEX).unwrap();
    b.store.sign_off(&first.ctx()).unwrap();
    // By hand now, as an agent does it.
    let on = SignOn {
        program: "claude".into(),
        folder: b.dir.path().join(format!("crew-{}", one.id)),
        worktree: None,
        external_id: Some("run-1".into()),
        hooked: false,
        wrapped: false,
        take_over: false,
    };
    let ctx = nonlinear_core::Ctx {
        session: None,
        ..one.ctx()
    };
    let session = b.store.sign_on(&ctx, on).unwrap();
    assert_ne!(session, first.session);
    assert_eq!(open_on(&b), [(second, true)]);
    remove(&b, GEMINI, &[]).unwrap();
    assert!(remove(&b, second, &[]).is_err());
    // It is open for as long as the companion says so, and then both of its sessions are over.
    says(&b, &one, &spot, Report::Ended);
    assert_eq!(open_on(&b), []);
    // The next one is on what the agent has by then.
    run(&b, &one, "run-2");
    assert_eq!(open_on(&b), [(CODEX, true)]);
}

/// A hook can say that the inner program ended before the companion says so.
#[test]
fn the_end_of_a_program_after_signing_on_again_leaves_no_hold() {
    let b = Bench::quick();
    let [one, ..] = agents(&b);
    b.store.sign_off(&one.ctx()).unwrap();
    move_to(&b, &[&one], CODEX).unwrap();
    let (first, spot) = run(&b, &one, "run-1");
    b.store.sign_off(&first.ctx()).unwrap();
    let inner = Spot::look_up(&nonlinear_wire::Place {
        program: "claude".into(),
        folder: b.dir.path().join(format!("crew-{}", one.id)),
        worktree: None,
        session: Some("run-1".into()),
        program_run: Some("inner".into()),
        settings: None,
    })
    .unwrap();
    says(
        &b,
        &one,
        &inner,
        Report::Started(nonlinear_wire::Start::New),
    );
    assert_eq!(open_on(&b), [(CODEX, true)]);
    says(&b, &one, &inner, Report::Ended);
    assert_eq!(open_on(&b), [(CODEX, false)]);
    says(&b, &one, &spot, Report::Ended);
    assert_eq!(open_on(&b), []);
}

/// Somebody signed on by hand and was given another account. What `non run` starts there then is
/// a new program, and goes on in the same session.
#[test]
fn a_new_run_in_a_session_without_a_name_is_on_the_account_of_now() {
    let b = Bench::quick();
    let [one, ..] = agents(&b);
    let second = add(&b, "Second");
    b.store.sign_off(&one.ctx()).unwrap();
    move_to(&b, &[&one], second).unwrap();
    let on = SignOn {
        program: "claude".into(),
        folder: b.dir.path().join(format!("crew-{}", one.id)),
        worktree: None,
        external_id: None,
        hooked: false,
        wrapped: false,
        take_over: false,
    };
    let ctx = nonlinear_core::Ctx {
        session: None,
        ..one.ctx()
    };
    let session = b.store.sign_on(&ctx, on).unwrap();
    assert_eq!(open_on(&b), [(second, true)]);
    move_to(&b, &[&one], CODEX).unwrap();
    assert_eq!(open_on(&b), [(second, true)]);
    let (again, _) = run(&b, &one, "run-1");
    assert_eq!(again.session, session);
    assert_eq!(open_on(&b), [(CODEX, true)]);
}

/// A run has ended and left an issue. A command of the next program goes on with that session
/// before anybody signs on.
#[test]
fn a_command_that_goes_on_where_a_run_has_ended_is_on_the_account_of_now() {
    let b = Bench::quick();
    let [one, ..] = agents(&b);
    let second = add(&b, "Second");
    b.store.sign_off(&one.ctx()).unwrap();
    move_to(&b, &[&one], second).unwrap();
    let (first, spot) = run(&b, &one, "run-1");
    let id = b.issue("One");
    b.store.claim(&first.ctx(), &id, false, &[]).unwrap();
    says(&b, &one, &spot, Report::Ended);
    move_to(&b, &[&one], CODEX).unwrap();
    let place = nonlinear_wire::Place {
        program: "claude".into(),
        folder: b.dir.path().join(format!("crew-{}", one.id)),
        worktree: None,
        session: Some("run-2".into()),
        program_run: None,
        settings: None,
    };
    let next = Spot::look_up(&place).unwrap();
    let session = b.store.session_for(one.id, &next).unwrap();
    assert_eq!(session, Some(first.session));
    assert_eq!(open_on(&b), [(CODEX, true)]);
}

/// A program that was closed without a word doesn't hold it for ever.
#[test]
fn a_program_that_was_silent_for_too_long_holds_nothing() {
    let b = Bench::quick();
    let [one, ..] = agents(&b);
    let second = add(&b, "Second");
    b.store.sign_off(&one.ctx()).unwrap();
    move_to(&b, &[&one], second).unwrap();
    run(&b, &one, "run-1");
    assert!(remove(&b, second, &[(&one, CLAUDE)]).is_err());
    b.pass(3 * 60 * MINUTE);
    assert_eq!(at_work_on(&b), []);
    remove(&b, second, &[(&one, CLAUDE)]).unwrap();
}

// ---- A page that is older than the list ----

/// Two windows: in one an account got another name or went, and the other still offers it.
#[test]
fn nobody_gets_an_account_that_isnt_there_any_more() {
    let b = Bench::quick();
    let [one, ..] = agents(&b);
    let second = add(&b, "Second");
    b.store.sign_off(&one.ctx()).unwrap();
    move_to(&b, &[&one], second).unwrap();
    let edit = |from: Value, to: &str| {
        let changes = vec![Change {
            field: Field::Account,
            from,
            to: json!(to),
        }];
        let what = What::Crew(one.id);
        b.store.edit(&owner_ctx(), &[Edit { what, changes }])
    };
    let new_crew = |name: &str, label: &str| {
        let new = NewCrew {
            name: name.into(),
            family: "one".into(),
            portrait: None,
            strengths: String::new(),
            account_label: Some(label.into()),
            teams: Vec::new(),
        };
        b.store.add_crew(&owner_ctx(), new).map(|(id, _)| id)
    };
    // The names are compared as everywhere, also what somebody has seen. What is saved is the
    // name as the list spells it.
    edit(json!("SECOND"), "codex").unwrap();
    is_on(&b, &one, "Codex");
    let words = "There is no account called \"Second\" any more, so nothing was saved. Look at the \
                 list again, and choose one.";
    rename(&b, second, "Third").unwrap();
    assert_eq!(invalid(edit(json!("codex"), "Second")), words);
    assert_eq!(invalid(new_crew("agent-x", "Second")), words);
    let new = new_crew("agent-x", "third").unwrap();
    let sql = "SELECT account_label FROM crew WHERE id = ?1";
    let read = |conn: &rusqlite::Connection| {
        Ok(conn.query_row(sql, [new], |row| row.get::<_, String>(0))?)
    };
    assert_eq!(b.store.read(read).unwrap(), "Third");
    is_on(&b, &one, "Codex");

    // One from an old list, that nobody has, is no way back either. Not even if there is an
    // account by that name now: that is another one.
    by_hand(&b, &one, "Made up");
    let event = edit(json!("Made up"), "Codex").unwrap()[0];
    let never = "Nonlinear never had an account \"Made up\"";
    assert!(invalid(undo(&b, event)).contains(never));
    add(&b, "Made up");
    assert!(invalid(undo(&b, event)).contains(never));
    is_on(&b, &one, "Codex");
}

/// Whoever comes back is asked about, if the account that they had has gone meanwhile.
#[test]
fn whoever_comes_back_without_an_account_is_named() {
    let b = Bench::quick();
    let [one, two, three] = agents(&b);
    let second = add(&b, "Second");
    move_to(&b, &[&one, &two], second).unwrap();
    move_to(&b, &[&three], CODEX).unwrap();
    let at = newest_event(&b);
    trash(&b, TrashKind::Crew, one.id);
    trash(&b, TrashKind::Crew, two.id);
    trash(&b, TrashKind::Crew, three.id);
    let retired = lines_after(&b, at);
    let retired = retired.iter().filter(|line| line.what == "crew.retire");
    let retired: Vec<i64> = retired.map(|line| line.event).collect();
    remove(&b, second, &[]).unwrap();
    let names = |undone: nonlinear_core::Undone| -> Vec<String> {
        let needs = undone.needs_account.into_iter();
        needs.map(|who| who.name).collect()
    };
    assert_eq!(names(undo(&b, retired[0]).unwrap()), ["agent-a"]);
    assert_eq!(names(undo(&b, retired[2]).unwrap()), [""; 0]);
    let back = nonlinear_core::TrashId {
        kind: TrashKind::Crew,
        id: two.id.to_string(),
    };
    let reply = b.store.put_all_back(&owner_ctx(), &[back]).unwrap();
    assert_eq!(reply.needs_account.len(), 1);
    assert_eq!(reply.needs_account[0].id, two.id);
}

/// Beside another account of the same program, only whoever says so gets the usual one back.
#[test]
fn the_usual_sign_in_comes_back_if_that_is_what_is_asked_for() {
    let b = Bench::quick();
    let second = add(&b, "Second");
    rename(&b, CLAUDE, "Mine").unwrap();
    let ask = |label: &str, program, own_key| {
        let new = NewAccount {
            usual: true,
            ..new(label, program, own_key)
        };
        b.store.add_account(&owner_ctx(), &new, "")
    };
    let usual = || b.store.usual_sign_ins().unwrap().remove(0);
    assert!(usual().is_listed);
    let why = invalid(ask("", AiProgram::Claude, false));
    assert!(
        why.contains("in the list already. It is called \"Mine\""),
        "{why}"
    );
    remove(&b, CLAUDE, &[]).unwrap();
    assert_eq!((usual().is_listed, usual().label.as_str()), (false, "Mine"));
    assert!(invalid(ask("", AiProgram::Claude, true)).contains("can't be the usual sign-in"));

    // With its name, with that and a number if somebody has it by now, or with a new one.
    assert_eq!(ask(" ", AiProgram::Claude, false).unwrap(), None);
    assert_eq!(labels(&b)[0], (None, "Mine".into()));
    remove(&b, CLAUDE, &[]).unwrap();
    rename(&b, second, "MINE").unwrap();
    add(&b, "Mine 2");
    assert_eq!(usual().label, "Mine 3");
    ask("", AiProgram::Claude, false).unwrap();
    assert_eq!(labels(&b)[0], (None, "Mine 3".into()));
    remove(&b, CLAUDE, &[]).unwrap();
    assert!(invalid(ask("mine", AiProgram::Claude, false)).contains("\"MINE\" already"));
    ask("Another", AiProgram::Claude, false).unwrap();
    assert_eq!(labels(&b)[0], (None, "Another".into()));
    remove(&b, GEMINI, &[]).unwrap();
    ask("", AiProgram::Antigravity, false).unwrap();
    assert!(labels(&b).contains(&(None, "Antigravity".into())));
}

/// Each case has a sentence of its own, and none says more than what is so.
#[test]
fn the_history_says_what_became_of_an_account_that_went() {
    let b = Bench::quick();
    let second = add(&b, "Second");
    let gone = |which| {
        let at = newest_event(&b);
        remove(&b, which, &[]).unwrap();
        lines_after(&b, at)[0].event
    };
    let usual = gone(CLAUDE);
    let event = gone(second);
    let why = |event| invalid(undo(&b, event));
    assert!(why(usual).contains("only taken out of the list, and nothing else was touched"));
    assert!(!why(usual).contains("Trash"));
    assert!(why(event).contains("still has to sign out"));
    let it = b.store.removed_accounts().unwrap().remove(0);
    b.store
        .note_what_became(&RemovedAccount {
            signed_in: false,
            ..it.clone()
        })
        .unwrap();
    let pending = why(event);
    assert!(
        pending.contains("Trash") && !pending.contains("still has to sign out"),
        "{pending}"
    );
    let became = |signed_in, in_the_trash| {
        let it = RemovedAccount {
            left: None,
            signed_in,
            in_the_trash,
            ..it.clone()
        };
        b.store.note_what_became(&it).unwrap();
        why(event)
    };
    let done = "nobody is signed in to it any more, and its folder is in the Mac's Trash";
    assert!(became(false, true).contains(done));
    assert!(became(true, true).contains("may still be in the Mac's Keychain"));
    let missing = became(true, false);
    assert!(missing.contains("its folder isn't there any more"));
    assert!(
        missing.contains("may still be in the Mac's Keychain"),
        "{missing}"
    );
    let signed_out = became(false, false);
    assert!(signed_out.contains("its folder isn't there any more"));
    assert!(
        !signed_out.contains("Keychain") && !signed_out.contains("Trash"),
        "{signed_out}"
    );
}

/// As for every change of many things at once.
#[test]
fn too_many_at_once_are_refused() {
    let b = Bench::quick();
    let second = add(&b, "Second");
    let many = vec![1; 1001];
    let moves: Vec<AccountMove> = many
        .iter()
        .map(|crew| AccountMove {
            crew: *crew,
            account: CLAUDE,
        })
        .collect();
    let most = "At most 1,000 things can be changed at once";
    let moved = b.store.move_crew(&owner_ctx(), &many, second);
    assert!(invalid(moved).starts_with(most));
    let removed = b.store.remove_account(&owner_ctx(), second, &moves);
    assert!(invalid(removed).starts_with(most));
}

// ---- Who may, and how often ----

#[test]
fn only_the_owner_does_any_of_this() {
    let b = Bench::quick();
    let [one, ..] = agents(&b);
    let second = add(&b, "Second");
    let moves = [AccountMove {
        crew: one.id,
        account: second,
    }];
    let ctx = one.ctx();
    for refused in [
        b.store
            .rename_account(&ctx, second, "Second", "x")
            .map(drop),
        b.store.move_crew(&ctx, &[one.id], second).map(drop),
        b.store.remove_account(&ctx, second, &moves),
    ] {
        assert!(
            matches!(&refused, Err(CoreError::Forbidden(why)) if why.starts_with("Only the owner")),
            "{refused:?}"
        );
    }
}

/// An answer can get lost, and then the same request comes again.
#[test]
fn the_same_request_does_it_once() {
    let b = Bench::quick();
    let [one, ..] = agents(&b);
    let second = add(&b, "Second");
    b.store.sign_off(&one.ctx()).unwrap();
    let twice = |what: &dyn Fn(&nonlinear_core::Ctx) -> Value| {
        let ctx = owner_ctx();
        let first = what(&ctx);
        let at = newest_event(&b);
        assert_eq!(what(&ctx), first);
        assert_eq!(newest_event(&b), at);
    };
    twice(&|ctx| json!(b.store.move_crew(ctx, &[one.id], second).unwrap()));
    twice(&|ctx| {
        json!(
            b.store
                .rename_account(ctx, second, "Second", "Third")
                .unwrap()
        )
    });
    let moves = [AccountMove {
        crew: one.id,
        account: CLAUDE,
    }];
    twice(&|ctx| json!(b.store.remove_account(ctx, second, &moves).unwrap()));
    assert_eq!(b.store.removed_accounts().unwrap().len(), 1);
}

/// An old list could have names that never belonged to any account.
#[test]
fn old_names_cant_put_somebody_on_a_different_account() {
    let b = Bench::quick();
    let [one, two, three] = agents(&b);
    by_hand(&b, &one, "Missing");
    by_hand(&b, &two, "Other");
    by_hand(&b, &three, "Old");
    trash(&b, TrashKind::Crew, one.id);
    put_back(&b, TrashKind::Crew, one.id);
    assert_eq!(has(&b, &one).0, None);
    trash(&b, TrashKind::Crew, two.id);
    let second = add(&b, "OTHER");
    assert_eq!(has(&b, &two).0, None);
    rename(&b, second, "old").unwrap();
    assert_eq!(has(&b, &three).0, None);
}

#[test]
fn the_free_name_of_a_usual_sign_in_still_fits() {
    let b = Bench::quick();
    let full = "x".repeat(100);
    rename(&b, CLAUDE, &full).unwrap();
    remove(&b, CLAUDE, &[]).unwrap();
    rename(&b, CODEX, &full).unwrap();
    let label = b.store.usual_sign_ins().unwrap().remove(0).label;
    let mut back = new(&label, AiProgram::Claude, false);
    back.usual = true;
    assert_eq!(b.store.add_account(&owner_ctx(), &back, "").unwrap(), None);
}
