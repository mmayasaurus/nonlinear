//! Accounts get another name, or go, and the crew that runs on them goes along.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::asked::{lines_after, undo, undo_anyway};
use common::bin::{not_found, put_back, trash};
use common::edits::{events_after, invalid, kinds, nothing_changes};
use common::{MINUTE, newest_event, seed};
use nonlinear_core::testing::{Agent, Bench, owner_ctx};
use nonlinear_core::{
    AccountMove, AiProgram, Change, CoreError, Edit, Field, LeftFolder, NewAccount, Part, Report,
    SignOn, Spot, TrashKind, What, WhichAccount,
};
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
    b.store.rename_account(&owner_ctx(), which, label)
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
    // Its old name is free.
    assert_eq!(add(&b, "Claude").id, Some(1));
    assert!(invalid(rename(&b, CLAUDE, "claude")).contains("\"Claude\" already"));
}

#[test]
fn a_new_name_keeps_to_the_rules_of_a_new_account() {
    let b = Bench::quick();
    let second = add(&b, "Second");
    let why = |label: &str| {
        let refused = nothing_changes(&b, &owner_ctx(), |ctx| {
            b.store.rename_account(ctx, second, label)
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
        assert!(invalid(undo(&b, line.event)).contains("Mac's Trash"));
    }

    // Its folder is noted in the same step, for whoever takes it away.
    let gone = b.store.removed_accounts().unwrap();
    let [gone] = gone.as_slice() else {
        panic!("{gone:?}");
    };
    let left = LeftFolder {
        folder: "Second".into(),
        signed_in: true,
        tried: false,
    };
    assert_eq!((gone.id, gone.program), (1, AiProgram::Claude));
    assert_eq!(gone.left.as_ref(), Some(&left));
    let at = newest_event(&b);
    b.store.note_what_is_left(1, None).unwrap();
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
    remove(&b, GEMINI, &[]).unwrap();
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
    let left = b.store.removed_accounts().unwrap().remove(0).left.unwrap();
    assert!(!left.signed_in);
}

// ---- Whoever is at work on it ----

fn at_work_on(b: &Bench) -> Vec<(WhichAccount, String)> {
    let all = b.store.at_work_on().unwrap().into_iter();
    all.map(|(on, who)| (on, who.name)).collect()
}

/// Signs somebody on in their folder, as `non run` does.
fn run(b: &Bench, agent: &Agent, name: &str) -> (Agent, Spot) {
    let folder = b.dir.path().join(format!("crew-{}", agent.id));
    let on = SignOn {
        program: "claude".into(),
        folder: folder.clone(),
        worktree: None,
        external_id: Some(name.into()),
        hooked: false,
        wrapped: true,
        take_over: false,
    };
    let ctx = nonlinear_core::Ctx {
        session: None,
        ..agent.ctx()
    };
    let session = b.store.sign_on(&ctx, on).unwrap();
    let place = nonlinear_wire::Place {
        program: "claude".into(),
        folder,
        worktree: None,
        session: Some(name.into()),
        program_run: None,
        settings: None,
    };
    let run = Agent {
        session,
        ..agent.clone()
    };
    (run, Spot::look_up(&place).unwrap())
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
        b.store.rename_account(&ctx, second, "x").map(drop),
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
    twice(&|ctx| json!(b.store.rename_account(ctx, second, "Third").unwrap()));
    let moves = [AccountMove {
        crew: one.id,
        account: CLAUDE,
    }];
    twice(&|ctx| json!(b.store.remove_account(ctx, second, &moves).unwrap()));
    assert_eq!(b.store.removed_accounts().unwrap().len(), 1);
}
