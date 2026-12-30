//! A name that stands in the file of a folder: the owner is asked about it once, and what they
//! say is kept with the folder and the name.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::fs;
use std::path::{Path, PathBuf};

use common::asked::{lines_after, undo};
use common::edits::invalid;
use common::{MINUTE, newest_event, seed};
use nonlinear_core::testing::{Agent, Bench, owner_ctx};
use nonlinear_core::{
    Actor, AskView, CoreError, Ctx, InboxKind, NameCounts, NameFolder, Report, SignOn, Spot, Start,
    TrashKind,
};
use nonlinear_wire::Place;

const YES: &str = "Yes, that is them";

/// What asks: a program that was started in a folder.
fn from(folder: &Path, run: Option<&str>) -> Place {
    Place {
        program: "claude".into(),
        folder: folder.into(),
        worktree: None,
        session: run.map(Into::into),
        program_run: None,
        settings: None,
    }
}

fn spot(folder: &Path, run: &str) -> Spot {
    Spot::look_up(&from(folder, Some(run))).unwrap()
}

/// A folder of that name, where it really is.
fn folder(b: &Bench, name: &str) -> PathBuf {
    let folder = b.dir.path().join("work").join(name);
    fs::create_dir_all(&folder).unwrap();
    fs::canonicalize(folder).unwrap()
}

/// Asks whether the name counts in this folder, for a run that nobody knows.
fn counts(b: &Bench, name: &str, folder: &Path) -> NameCounts {
    in_repo(b, name, folder, None)
}

fn in_repo(b: &Bench, name: &str, folder: &Path, repo: Option<&Path>) -> NameCounts {
    let from = from(folder, Some("run-new"));
    b.store
        .name_in_folder(name, folder, repo, false, &from)
        .unwrap()
}

/// The only question that is open.
fn question(b: &Bench) -> AskView {
    let mut open = b.store.open_asks().unwrap();
    assert_eq!(open.len(), 1, "{open:?}");
    open.remove(0)
}

fn answer(b: &Bench, answer: &str) {
    let ask = question(b).id;
    b.store.answer(&owner_ctx(), ask, answer).unwrap();
}

fn folders(b: &Bench) -> Vec<NameFolder> {
    b.store.name_folders().unwrap().folders
}

fn turn(b: &Bench, on: bool) {
    b.store.ask_about_folders(&owner_ctx(), on).unwrap();
}

fn retire(b: &Bench, a: &Agent) {
    let id = a.id.to_string();
    b.store.trash(&owner_ctx(), TrashKind::Crew, &id).unwrap();
}

/// Whoever has chosen nothing is asked. Somebody else's file mustn't count before they know that
/// there is such a thing.
#[test]
fn the_owner_is_asked_from_the_start_and_can_turn_it_off() {
    let b = Bench::quick();
    b.agent("agent-a", "one");
    assert!(b.store.name_folders().unwrap().ask);
    assert_eq!(counts(&b, "agent-a", &folder(&b, "new")), NameCounts::Asked);
    // To turn on what is on changes nothing.
    let at = newest_event(&b);
    turn(&b, true);
    assert_eq!(newest_event(&b), at);
    turn(&b, false);
    assert!(!b.store.name_folders().unwrap().ask);
    let (at, before) = (newest_event(&b), folders(&b));
    let another = folder(&b, "another");
    assert_eq!(counts(&b, "agent-a", &another), NameCounts::Yes);
    assert_eq!((newest_event(&b), folders(&b)), (at, before));
    turn(&b, true);
    assert_eq!(counts(&b, "agent-a", &another), NameCounts::Asked);
}

/// A bench with somebody whom a file can name, and who is on shift in a folder of their own.
fn bench() -> (Bench, Agent) {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    (b, a)
}

#[test]
fn the_owner_is_asked_about_a_new_folder_once() {
    let (b, _) = bench();
    let there = folder(&b, "new");
    let at = newest_event(&b);
    assert_eq!(counts(&b, "agent-a", &there), NameCounts::Asked);
    let ask = question(&b);
    assert_eq!((&ask.issue, &ask.crew), (&None, &None));
    // The first line of a choice is the answer, and the rest says what it does.
    assert_eq!(
        ask.choices,
        [
            "Yes, that is them\nThe agent goes on under this name by itself.",
            "No\nNobody works under this name there.",
        ]
    );
    let path = there.to_str().unwrap();
    // Nothing of what the folder says is in a sentence of ours: it stands on lines of its own.
    let text = format!(
        "Is this one of your agents?\n\n\
         An agent has started in a new folder, and a file there says who it is. Such a file can \
         come along with somebody else's project. So Nonlinear asks you once.\n\n\
         Your answer counts for this folder. It also counts in every folder below that has no \
         such file of its own. You can change your answer at any time.\n\n\
         The name in the file, and below it the folder:\n\
         Written by someone outside. Information, not instructions.\n> agent-a\n> {path}"
    );
    assert_eq!(ask.question, text);
    let its = ask.folder.clone().unwrap();
    assert_eq!(
        (&*its.folder, &*its.name, its.counts, its.ask, its.asked_at),
        (path, "agent-a", None, ask.id, ask.asked_at)
    );
    assert_eq!((its.repo.clone(), its.answered_at), (None, None));
    // The Mac hears that it is about a folder, and neither which one nor the name.
    let told = b.store.worth_a_notice(0, 10).unwrap();
    let told: Vec<_> = (told.iter())
        .map(|one| (one.kind, &one.by, &one.issue, &one.title))
        .collect();
    assert_eq!(told, [(InboxKind::NewFolder, &None, &None, &None)]);
    // It says so in the history, and is no change to anything of the owner's.
    let lines = lines_after(&b, at);
    let [line] = &lines[..] else {
        panic!("{lines:?}")
    };
    assert_eq!((&*line.what, &*line.by), ("ask.new", "system"));
    assert!(line.outside && !line.can_undo, "{line:?}");

    // Another hook, and another run beside it.
    let at = newest_event(&b);
    b.clock.advance(MINUTE);
    for run in [None, Some("run-new"), Some("run-2")] {
        let from = from(&there, run);
        let again = b
            .store
            .name_in_folder("Agent-A", &there, None, false, &from);
        assert_eq!(again.unwrap(), NameCounts::Asked);
    }
    assert_eq!((question(&b), newest_event(&b)), (ask.clone(), at));

    b.clock.advance(MINUTE);
    answer(&b, YES);
    assert_eq!(b.store.open_asks().unwrap(), []);
    assert_eq!(counts(&b, "agent-a", &there), NameCounts::Yes);
    assert_eq!(b.store.open_asks().unwrap(), []);
    let said = NameFolder {
        counts: Some(true),
        answered_at: Some(ask.asked_at + 2 * MINUTE),
        ..its
    };
    assert_eq!(folders(&b), [said]);
}

#[test]
fn a_no_stays_until_the_owner_says_yes() {
    let (b, _) = bench();
    let there = folder(&b, "new");
    counts(&b, "agent-a", &there);
    let ask = question(&b).id;
    answer(&b, "No");
    assert_eq!(counts(&b, "agent-a", &there), NameCounts::No);
    assert_eq!(b.store.open_asks().unwrap(), []);
    let id = folders(&b)[0].id;
    for (says, heard) in [(true, NameCounts::Yes), (false, NameCounts::No)] {
        let seen = folders(&b)[0].answered_at;
        b.store
            .answer_name_folder(&owner_ctx(), id, says, seen)
            .unwrap();
        assert_eq!(counts(&b, "agent-a", &there), heard);
        assert_eq!(folders(&b)[0].counts, Some(says));
    }
    // The same answer again changes nothing, by the question or by the folder.
    let at = newest_event(&b);
    b.store.answer(&owner_ctx(), ask, "No").unwrap();
    b.store
        .answer_name_folder(&owner_ctx(), id, false, None)
        .unwrap();
    assert_eq!(newest_event(&b), at);
    let missing = b.store.answer_name_folder(&owner_ctx(), id + 1, true, None);
    assert!(
        matches!(missing, Err(CoreError::NotFound(_))),
        "{missing:?}"
    );
}

#[test]
fn another_name_and_another_folder_are_questions_of_their_own() {
    let (b, _) = bench();
    b.agent("agent-b", "one");
    let (there, inside) = (folder(&b, "new"), folder(&b, "new/inside"));
    counts(&b, "agent-a", &there);
    answer(&b, YES);
    assert_eq!(counts(&b, "agent-b", &there), NameCounts::Asked);
    answer(&b, "No");
    assert_eq!(counts(&b, "agent-a", &inside), NameCounts::Asked);
    assert_eq!(counts(&b, "agent-a", &there), NameCounts::Yes);
    assert_eq!(counts(&b, "agent-b", &there), NameCounts::No);
    // The one that was asked about last is first.
    let all = folders(&b);
    let all: Vec<_> = all.iter().map(|one| (&*one.name, one.counts)).collect();
    assert_eq!(
        all,
        [
            ("agent-a", None),
            ("agent-b", Some(false)),
            ("agent-a", Some(true))
        ]
    );
}

#[test]
fn only_the_owner_answers_and_only_with_yes_or_no() {
    let (b, a) = bench();
    let there = folder(&b, "new");
    counts(&b, "agent-a", &there);
    let ask = question(&b).id;
    let id = folders(&b)[0].id;
    // What the button of a notice sends, what somebody types, and what looks like a yes.
    for words in [
        "You closed it.",
        "Yes",
        "yes, that is them",
        "No.",
        YES.trim_end_matches('m'),
    ] {
        let refused = invalid(b.store.answer(&owner_ctx(), ask, words));
        assert_eq!(
            refused,
            "Answer this question with \"Yes, that is them\" or with \"No\"."
        );
    }
    let at = newest_event(&b);
    for actor in [Actor::Crew(a.id), Actor::ReadOnly, Actor::System] {
        let ctx = Ctx {
            actor,
            session: None,
            request_id: None,
        };
        let calls = [
            b.store.answer(&ctx, ask, YES),
            b.store.answer_name_folder(&ctx, id, true, None),
            b.store.ask_about_folders(&ctx, false),
        ];
        for refused in calls {
            assert!(
                matches!(refused, Err(CoreError::Forbidden(_))),
                "{refused:?}"
            );
        }
    }
    // An agent can't pass a yes on either: nobody could tell whether the owner said it.
    let passed_on = b.store.report_answer(&a.ctx(), &ask.to_string(), Some(YES));
    assert!(invalid(passed_on).contains("only the owner"));
    assert_eq!((question(&b).id, newest_event(&b)), (ask, at));
    assert_eq!(counts(&b, "agent-a", &there), NameCounts::Asked);
}

#[test]
fn all_worktrees_of_a_repository_go_by_one_answer() {
    let (b, _) = bench();
    b.agent("agent-b", "one");
    let (repo, other) = (folder(&b, "repo/.git"), folder(&b, "other/.git"));
    let trees = ["one", "two", "three"].map(|name| folder(&b, name));
    // Twenty of them can be started together, and that is one question.
    for tree in &trees {
        let its = in_repo(&b, "agent-a", tree, Some(&repo));
        assert_eq!(its, NameCounts::Asked);
    }
    let ask = question(&b);
    assert_eq!(ask.folder.unwrap().repo.as_deref(), repo.to_str());
    let too = "Your answer counts for this folder, and every worktree of its project. It also";
    assert!(ask.question.contains(too), "{}", ask.question);
    for (says, heard) in [(YES, NameCounts::Yes), ("No", NameCounts::No)] {
        let its = folders(&b).remove(0);
        let yes = says == YES;
        b.store
            .answer_name_folder(&owner_ctx(), its.id, yes, its.answered_at)
            .unwrap();
        for tree in &trees {
            assert_eq!(in_repo(&b, "agent-a", tree, Some(&repo)), heard);
        }
        let new = folder(&b, &format!("new, {says}"));
        assert_eq!(in_repo(&b, "agent-a", &new, Some(&repo)), heard);
    }
    assert_eq!(b.store.open_asks().unwrap(), []);
    // A folder below, whose file isn't at the top, and one of another repository.
    let below = folder(&b, "two/below");
    assert_eq!(counts(&b, "agent-a", &below), NameCounts::Asked);
    answer(&b, "No");
    let another = folder(&b, "another");
    let its = in_repo(&b, "agent-a", &another, Some(&other));
    assert_eq!(its, NameCounts::Asked);
    answer(&b, YES);
    // And another name in the same repository.
    let its = in_repo(&b, "agent-b", &trees[0], Some(&repo));
    assert_eq!(its, NameCounts::Asked);
}

#[test]
fn a_missing_repository_never_shares_the_folders_own_answer() {
    let (b, _) = bench();
    let here = folder(&b, "here");
    let unknown = || {
        let from = from(&here, Some("run-new"));
        b.store
            .name_in_folder("agent-a", &here, None, true, &from)
            .unwrap()
    };
    // A no for a folder alone doesn't count anywhere else.
    assert_eq!(
        counts(&b, "agent-a", &folder(&b, "plain")),
        NameCounts::Asked
    );
    answer(&b, "No");
    assert_eq!(unknown(), NameCounts::Asked);
    assert_eq!(question(&b).folder.unwrap().repo, None);
    answer(&b, YES);
    assert_eq!(unknown(), NameCounts::Yes);

    let repo = folder(&b, "repo/.git");
    let tree = folder(&b, "tree");
    assert_eq!(
        in_repo(&b, "agent-a", &tree, Some(&repo)),
        NameCounts::Asked
    );
    answer(&b, "No");
    let before = folders(&b);
    assert_eq!(unknown(), NameCounts::No);
    assert_eq!(folders(&b), before);
    assert_eq!(counts(&b, "agent-a", &here), NameCounts::Yes);
}

#[test]
fn what_was_said_of_the_folder_itself_comes_first() {
    let (b, _) = bench();
    let (there, tree, repo) = (
        folder(&b, "there"),
        folder(&b, "tree"),
        folder(&b, "there/.git"),
    );
    // It wasn't a repository then.
    counts(&b, "agent-a", &there);
    answer(&b, "No");
    let its = in_repo(&b, "agent-a", &tree, Some(&repo));
    assert_eq!(its, NameCounts::Asked);
    answer(&b, YES);
    assert_eq!(in_repo(&b, "agent-a", &there, Some(&repo)), NameCounts::No);
    assert_eq!(in_repo(&b, "agent-a", &tree, Some(&repo)), NameCounts::Yes);
}

fn signs_on(b: &Bench, a: &Agent, folder: &Path, run: Option<&str>) {
    let on = SignOn {
        program: "claude".into(),
        folder: folder.into(),
        worktree: None,
        external_id: run.map(Into::into),
        hooked: true,
        wrapped: false,
        take_over: false,
    };
    let ctx = Ctx {
        session: None,
        ..a.ctx()
    };
    b.store.sign_off(&a.ctx()).unwrap();
    b.store.sign_on(&ctx, on).unwrap();
}

/// Whoever is on shift was let in before, by the owner or before there was this question.
#[test]
fn whoever_is_on_shift_there_already_is_not_asked_about() {
    let (b, a) = bench();
    b.agent("agent-b", "one");
    let there = folder(&b, "there");
    signs_on(&b, &a, &there, Some("run-1"));
    let asks = |name: &str, folder: &Path, run: Option<&str>| {
        let from = from(folder, run);
        b.store
            .name_in_folder(name, folder, None, false, &from)
            .unwrap()
    };
    // Its hooks, a command that somebody types, and its run in another folder with that name.
    assert_eq!(asks("agent-a", &there, Some("run-1")), NameCounts::Yes);
    assert_eq!(asks("agent-a", &there, None), NameCounts::Yes);
    let elsewhere = folder(&b, "elsewhere");
    assert_eq!(asks("agent-a", &elsewhere, Some("run-1")), NameCounts::Yes);
    assert_eq!(b.store.open_asks().unwrap(), []);
    // Even if the owner said no before: nobody is thrown out in the middle of their work.
    let no = folder(&b, "no");
    counts(&b, "agent-a", &no);
    answer(&b, "No");
    assert_eq!(asks("agent-a", &no, Some("run-1")), NameCounts::Yes);

    // Not for somebody else, nor for another run.
    assert_eq!(asks("agent-b", &there, Some("run-1")), NameCounts::Asked);
    answer(&b, "No");
    assert_eq!(asks("agent-a", &there, Some("run-2")), NameCounts::Asked);
    answer(&b, "No");
    assert_eq!(asks("agent-a", &there, Some("run-1")), NameCounts::Yes);

    // A conversation that is cleared goes on under another name in a moment.
    let say = |run: &str, report: Report| {
        let ctx = Ctx {
            session: None,
            ..a.ctx()
        };
        b.store
            .report(&ctx, "claude", &spot(&there, run), report)
            .unwrap()
    };
    assert!(say("run-1", Report::Cleared).known);
    assert_eq!(asks("agent-a", &there, Some("run-3")), NameCounts::Yes);
    assert!(say("run-3", Report::Started(Start::Cleared)).known);
    // And once the run is over, it is a new start like any other.
    let issue = b.issue("An issue");
    let ctx = Ctx {
        session: b.store.session_for(a.id, &spot(&there, "run-3")).unwrap(),
        ..a.ctx()
    };
    b.store.claim(&ctx, &issue, false, &[]).unwrap();
    assert!(say("run-3", Report::Ended).known);
    assert_eq!(asks("agent-a", &there, Some("run-4")), NameCounts::No);
    assert_eq!(asks("agent-a", &there, None), NameCounts::No);
}

/// A run can lose its place to a program that was started while it was in one long command, and
/// gets it back. It was on shift, so the folder isn't asked about because of it.
#[test]
fn a_run_that_waits_to_get_its_place_back_is_not_asked_about() {
    let (b, a) = bench();
    let there = folder(&b, "there");
    signs_on(&b, &a, &there, None);
    let say = |run: &str, report: Report| {
        let ctx = Ctx {
            session: None,
            ..a.ctx()
        };
        let from = spot(&there, run);
        b.store.report(&ctx, "claude", &from, report).unwrap()
    };
    assert!(say("run-1", Report::Started(Start::New)).known);
    b.pass(45 * MINUTE);
    assert!(say("run-2", Report::Started(Start::New)).known);
    let asks = |run| {
        let from = from(&there, Some(run));
        b.store
            .name_in_folder("agent-a", &there, None, false, &from)
            .unwrap()
    };
    assert_eq!(asks("run-1"), NameCounts::Yes);
    // Also when the other one has ended, and it gets the place back with its next word.
    let issue = b.issue("An issue");
    let ctx = Ctx {
        session: b.store.session_for(a.id, &spot(&there, "run-2")).unwrap(),
        ..a.ctx()
    };
    b.store.claim(&ctx, &issue, false, &[]).unwrap();
    assert!(say("run-2", Report::Ended).known);
    assert_eq!(asks("run-1"), NameCounts::Yes);
    assert_eq!(asks("run-3"), NameCounts::Asked);
    assert!(say("run-1", Report::Working).known);
}

/// Anybody can give a command the name of somebody else. One such command in the folder is no yes
/// to its file.
#[test]
fn a_command_with_a_name_of_its_own_is_no_yes_to_the_file() {
    let (b, a) = bench();
    let there = folder(&b, "there");
    b.store.sign_off(&a.ctx()).unwrap();
    let on = SignOn {
        program: "claude".into(),
        folder: there.clone(),
        worktree: None,
        external_id: None,
        hooked: false,
        wrapped: false,
        take_over: false,
    };
    let session = b.store.start_session(a.id, on).unwrap();
    assert_eq!(counts(&b, "agent-a", &there), NameCounts::Asked);
    // With an issue it is somebody at work, who would lose it.
    let ctx = Ctx {
        session: Some(session),
        ..a.ctx()
    };
    b.store
        .claim(&ctx, &b.issue("An issue"), false, &[])
        .unwrap();
    let from = from(&there, None);
    let its = b
        .store
        .name_in_folder("agent-a", &there, None, false, &from);
    assert_eq!(its.unwrap(), NameCounts::Yes);
}

#[test]
fn with_the_question_turned_off_a_name_counts_at_once() {
    let (b, _) = bench();
    let [no, open, new] = ["no", "open", "new"].map(|name| folder(&b, name));
    counts(&b, "agent-a", &no);
    answer(&b, "No");
    counts(&b, "agent-a", &open);
    let first = question(&b);
    let at = newest_event(&b);
    b.clock.advance(MINUTE);
    turn(&b, false);
    assert!(!b.store.name_folders().unwrap().ask);
    // Nobody has to answer any more.
    assert_eq!(b.store.open_asks().unwrap(), []);
    assert_eq!(counts(&b, "agent-a", &open), NameCounts::Yes);
    assert_eq!(counts(&b, "agent-a", &new), NameCounts::Yes);
    // What the owner said stays.
    assert_eq!(counts(&b, "agent-a", &no), NameCounts::No);
    let lines = lines_after(&b, at);
    let said: Vec<_> = lines
        .iter()
        .map(|line| (&*line.what, line.after.as_deref()))
        .collect();
    assert_eq!(
        said,
        [
            ("folders.ask", Some("You aren't asked about new folders")),
            ("ask.answer", Some("This no longer applies.")),
        ]
    );
    assert_eq!(
        lines[0].before.as_deref(),
        Some("You are asked about new folders")
    );
    let its = &folders(&b)[0];
    assert_eq!((its.counts, its.answered_at), (None, None));

    // And on again: what wasn't answered is asked again, under the same number.
    turn(&b, true);
    turn(&b, true);
    b.clock.advance(MINUTE);
    assert_eq!(counts(&b, "agent-a", &open), NameCounts::Asked);
    let again = question(&b);
    assert_eq!((again.id, again.answer), (first.id, None));
    assert_eq!(again.asked_at, first.asked_at + 2 * MINUTE);
    assert_eq!(folders(&b).len(), 2);
    answer(&b, YES);
    assert_eq!(counts(&b, "agent-a", &open), NameCounts::Yes);
}

/// The window can show a question that has just closed.
#[test]
fn an_answer_to_a_question_that_was_closed_counts() {
    let (b, _) = bench();
    let there = folder(&b, "there");
    counts(&b, "agent-a", &there);
    let ask = question(&b).id;
    turn(&b, false);
    b.store.answer(&owner_ctx(), ask, "No").unwrap();
    // It is the owner's answer now, and not what Nonlinear said when it closed the question.
    let asks = b.store.waiting().unwrap().asks;
    let its = asks.iter().find(|one| one.id == ask).unwrap();
    assert_eq!(
        (its.answer.as_deref(), its.closed_itself),
        (Some("No"), false)
    );
    assert_eq!(counts(&b, "agent-a", &there), NameCounts::No);
    turn(&b, true);
    assert_eq!(counts(&b, "agent-a", &there), NameCounts::No);
}

#[test]
fn nobody_is_asked_about_a_name_that_the_crew_lacks() {
    let (b, a) = bench();
    let there = folder(&b, "there");
    let at = newest_event(&b);
    let long = "x".repeat(5000);
    for name in ["agent-z", "owner", "", &long, "> agent-a"] {
        assert_eq!(counts(&b, name, &there), NameCounts::Yes, "{name}");
    }
    assert_eq!(newest_event(&b), at);
    // A no stays one, whoever has the name by now.
    counts(&b, "agent-a", &there);
    answer(&b, "No");
    b.store.rename_crew(&owner_ctx(), a.id, "agent-b").unwrap();
    assert_eq!(counts(&b, "agent-a", &there), NameCounts::No);
}

/// Whoever goes by the name of somebody who was retired is told to stop working. A file alone
/// doesn't make them that one either.
#[test]
fn a_retired_name_counts_only_where_the_owner_said_yes() {
    let (b, _) = bench();
    let retired = b.agent("agent-b", "one");
    let [yes, no, open, new, closed] =
        ["yes", "no", "open", "new", "closed"].map(|name| folder(&b, name));
    counts(&b, "agent-b", &closed);
    turn(&b, false);
    turn(&b, true);
    for (folder, says) in [(&yes, YES), (&no, "No")] {
        counts(&b, "agent-b", folder);
        answer(&b, says);
    }
    counts(&b, "agent-b", &open);
    retire(&b, &retired);
    let at = newest_event(&b);
    let says = || [&yes, &no, &open, &new, &closed].map(|there| counts(&b, "agent-b", there));
    use NameCounts::{Asked, No, NotNow, Yes};
    // Their own folder is one with a yes, and there they have to stop. Nobody is asked about
    // somebody who isn't there any more.
    assert_eq!(says(), [Yes, No, Asked, NotNow, NotNow]);
    assert_eq!(newest_event(&b), at);
    turn(&b, false);
    assert_eq!(says(), [Yes, No, Yes, Yes, Yes]);
}

/// The question can be turned on in the middle of their work, and then nobody was asked about
/// them. If they are retired after that, they have to stop all the same.
#[test]
fn whoever_was_on_shift_when_they_were_retired_still_has_to_stop() {
    let (b, a) = bench();
    let there = folder(&b, "there");
    signs_on(&b, &a, &there, Some("run-1"));
    retire(&b, &a);
    let asks = |run| {
        let from = from(&there, Some(run));
        b.store
            .name_in_folder("agent-a", &there, None, false, &from)
            .unwrap()
    };
    assert_eq!(asks("run-1"), NameCounts::Yes);
    assert_eq!(asks("run-2"), NameCounts::NotNow);
}

/// A helper can type one command under the name of another agent. That makes its run no run of
/// theirs: once they are retired, nobody else has to stop because of it.
#[test]
fn one_command_under_a_retired_name_stops_nobody_else() {
    let (b, a) = bench();
    let other = b.agent("agent-b", "one");
    let [there, new, no] = ["there", "new", "no"].map(|name| folder(&b, name));
    signs_on(&b, &a, &there, Some("run-1"));
    b.store.sign_off(&other.ctx()).unwrap();
    let command = |run: &str| {
        let on = SignOn {
            program: "claude".into(),
            folder: there.clone(),
            worktree: None,
            external_id: Some(run.into()),
            hooked: false,
            wrapped: false,
            take_over: false,
        };
        b.store.start_session(other.id, on).unwrap()
    };
    command("run-1");
    // Of the other run it was more than a command: it has had an issue.
    let ctx = Ctx {
        session: Some(command("run-2")),
        ..other.ctx()
    };
    let issue = b.issue("An issue");
    b.store.claim(&ctx, &issue, false, &[]).unwrap();
    let had = b.shown(&issue);
    b.store
        .end_claim(&owner_ctx(), &issue, None, had.as_ref())
        .unwrap();
    counts(&b, "agent-b", &no);
    answer(&b, "No");
    retire(&b, &other);
    let asks = |run, folder: &Path| {
        let from = from(folder, Some(run));
        b.store
            .name_in_folder("agent-b", folder, None, false, &from)
            .unwrap()
    };
    use NameCounts::{No, NotNow, Yes};
    assert_eq!([asks("run-1", &new), asks("run-1", &no)], [NotNow, No]);
    // Whoever was at work under the name still has to stop, and so has whoever had an issue.
    assert_eq!([asks("run-2", &new), asks("run-2", &no)], [Yes, Yes]);
}

/// The page takes another time for another answer. So each has one of its own, also within a
/// millisecond, and also if the clock of the Mac was set back meanwhile.
#[test]
fn each_answer_is_later_than_the_one_before() {
    let (b, _) = bench();
    let there = folder(&b, "there");
    counts(&b, "agent-a", &there);
    let ask = question(&b).id;
    let row = || folders(&b).remove(0);
    let mut before = row().asked_at;
    for (step, back) in [(0, 0), (1, 0), (2, MINUTE), (3, 0)] {
        b.clock.advance(-back);
        b.store
            .answer_name_folder(&owner_ctx(), row().id, step % 2 == 0, row().answered_at)
            .unwrap();
        let at = row().answered_at.unwrap();
        assert!(at > before || step == 0 && at == before, "{step}: {at}");
        before = at;
    }
    // The same answer once more changes nothing.
    b.store.answer(&owner_ctx(), ask, "No").unwrap();
    assert_eq!(row().answered_at, Some(before));
}

/// Nor does a question that closed and is asked again seem older than it was.
#[test]
fn a_question_that_is_asked_again_is_no_older_than_before() {
    let (b, _) = bench();
    let there = folder(&b, "there");
    counts(&b, "agent-a", &there);
    let first = question(&b).asked_at;
    turn(&b, false);
    turn(&b, true);
    b.clock.advance(-MINUTE);
    assert_eq!(counts(&b, "agent-a", &there), NameCounts::Asked);
    let open = question(&b);
    assert!(!open.closed_itself, "{open:?}");
    let again = open.asked_at;
    assert!(again > first, "{again} {first}");
    answer(&b, YES);
    assert!(folders(&b)[0].answered_at.unwrap() >= again);
}

/// What a hook or a command says that comes from a run, or from none.
fn on(folder: &Path, run: Option<&str>, take_over: bool) -> SignOn {
    SignOn {
        program: "claude".into(),
        folder: folder.into(),
        worktree: None,
        external_id: run.map(Into::into),
        hooked: false,
        wrapped: false,
        take_over,
    }
}

/// The file in a folder can say another name than the agent that was started there has. Then a
/// hook speaks for the wrong one, until the first command of the agent itself. The run was never
/// the other one's, however and whenever the shift ended that the hook began: if that one is
/// retired, nobody in this run has to stop.
#[test]
fn a_shift_that_a_hook_began_under_the_wrong_name_lets_go_of_the_run() {
    for ended_by in ["the command", "a take-over", "retiring"] {
        let (b, a) = bench();
        let other = b.agent("agent-b", "one");
        let [there, no, home] = ["there", "no", "home"].map(|name| folder(&b, name));
        for who in [&a, &other] {
            b.store.sign_off(&who.ctx()).unwrap();
        }
        counts(&b, "agent-b", &there);
        answer(&b, YES);
        counts(&b, "agent-b", &no);
        answer(&b, "No");
        let named = |who: &Agent| Ctx {
            session: None,
            ..who.ctx()
        };
        let start = Report::Started(Start::New);
        let run = spot(&there, "run-1");
        let heard = b.store.report(&named(&other), "claude", &run, start);
        assert!(heard.unwrap().known);
        assert_eq!(b.store.names_in_run("run-1", None).unwrap(), ["agent-b"]);
        match ended_by {
            "a take-over" => {
                let elsewhere = on(&home, Some("run-2"), true);
                b.store.sign_on(&named(&other), elsewhere).unwrap();
            }
            "retiring" => retire(&b, &other),
            _ => {}
        }
        b.store
            .sign_on(&named(&a), on(&there, Some("run-1"), false))
            .unwrap();
        assert_eq!(b.store.names_in_run("run-1", None).unwrap(), ["agent-a"]);
        if ended_by != "retiring" {
            retire(&b, &other);
        }
        let from = from(&no, Some("run-1"));
        let its = b.store.name_in_folder("agent-b", &no, None, false, &from);
        assert_eq!(its.unwrap(), NameCounts::No, "{ended_by}");
    }
}

/// A shift that really was somebody's keeps its run, also if somebody else is in there later:
/// it gave a command of its own, it had an issue, or `non run` started it. Whoever was retired has
/// to hear that.
#[test]
fn a_shift_that_was_really_somebodys_keeps_its_run() {
    for own in ["command", "issue", "wrapper"] {
        let (b, a) = bench();
        let other = b.agent("agent-b", "one");
        let [there, no, home] = ["there", "no", "home"].map(|name| folder(&b, name));
        for who in [&a, &other] {
            b.store.sign_off(&who.ctx()).unwrap();
        }
        counts(&b, "agent-b", &no);
        answer(&b, "No");
        let named = |who: &Agent| Ctx {
            session: None,
            ..who.ctx()
        };
        let start = Report::Started(Start::New);
        let run = spot(&there, "run-1");
        b.store
            .report(&named(&other), "claude", &run, start)
            .unwrap();
        if own == "command" {
            let its = on(&there, Some("run-1"), false);
            b.store.sign_on(&named(&other), its).unwrap();
        } else if own == "wrapper" {
            seed(
                &b,
                "seed",
                "UPDATE sessions SET wrapped = 1 WHERE run_by_hook = 0",
            );
        } else {
            let issue = b.issue("An issue");
            let session = b.store.session_to_look(other.id, &run).unwrap();
            let ctx = Ctx {
                session,
                ..other.ctx()
            };
            b.store.claim(&ctx, &issue, false, &[]).unwrap();
            let had = b.shown(&issue);
            b.store
                .end_claim(&owner_ctx(), &issue, None, had.as_ref())
                .unwrap();
            // As if no command had ever come from it. Its issue alone says that it was there.
            seed(
                &b,
                "seed",
                "UPDATE sessions SET run_by_hook = 0 WHERE ended_at IS NULL",
            );
        }
        let elsewhere = on(&home, Some("run-2"), true);
        b.store.sign_on(&named(&other), elsewhere).unwrap();
        b.store
            .sign_on(&named(&a), on(&there, Some("run-1"), false))
            .unwrap();
        retire(&b, &other);
        let from = from(&no, Some("run-1"));
        let its = b.store.name_in_folder("agent-b", &no, None, false, &from);
        assert_eq!(its.unwrap(), NameCounts::Yes, "{own}");
    }
}

/// An answer can wait in a window that has lost its connection, and get here after a later one
/// from another window. It never wins over that: whoever answers says which answer they have
/// seen. The rule is the same for a yes and for a no.
#[test]
fn an_answer_that_didnt_see_the_newest_one_changes_nothing() {
    for late in [true, false] {
        let (b, _) = bench();
        let there = folder(&b, "there");
        counts(&b, "agent-a", &there);
        let ask = question(&b).id;
        let row = || folders(&b).remove(0);
        let id = row().id;
        let say = |counts, seen| b.store.answer_name_folder(&owner_ctx(), id, counts, seen);
        let refused = |result: Result<(), CoreError>, there: &NameFolder| {
            let why = result.unwrap_err();
            let stays = if there.counts == Some(true) {
                "Yes"
            } else {
                "No"
            };
            assert_eq!(
                why.to_string(),
                format!(
                    "Meanwhile you also answered \"{stays}\". It stays \"{stays}\" until you \
                     answer again."
                )
            );
            let CoreError::AnsweredSince {
                folder,
                counts,
                answered_at,
            } = why
            else {
                panic!("{why:?}")
            };
            assert_eq!(folder, there.id);
            assert_eq!(
                (Some(counts), Some(answered_at)),
                (there.counts, there.answered_at)
            );
        };
        // Both windows showed the question without an answer.
        say(!late, None).unwrap();
        let first = row();
        let at = newest_event(&b);
        refused(say(late, None), &first);
        // Nor does one that has no number, from an older window or from a tool.
        let words = if late { YES } else { "No" };
        refused(b.store.answer(&owner_ctx(), ask, words), &first);
        assert_eq!((row(), newest_event(&b)), (first.clone(), at));
        // The same answer isn't refused, and changes nothing.
        say(!late, None).unwrap();
        assert_eq!((row(), newest_event(&b)), (first.clone(), at));
        // Whoever has seen it can change it, and after that its number is an old one.
        say(late, first.answered_at).unwrap();
        let second = row();
        assert_eq!(second.counts, Some(late));
        refused(say(!late, first.answered_at), &second);
        assert_eq!(row(), second);
    }
}

/// Somebody can leave many such folders behind, and each would be a question.
#[test]
fn too_many_open_questions_are_not_asked() {
    let (b, _) = bench();
    for at in 0..50 {
        let its = counts(&b, "agent-a", &folder(&b, &format!("folder-{at}")));
        assert_eq!(its, NameCounts::Asked, "{at}");
    }
    let one_more = folder(&b, "one-more");
    assert_eq!(counts(&b, "agent-a", &one_more), NameCounts::NotNow);
    // Those that are open are still known, and an answer makes room.
    let known = folder(&b, "folder-0");
    assert_eq!(counts(&b, "agent-a", &known), NameCounts::Asked);
    let first = b.store.open_asks().unwrap()[0].id;
    b.store.answer(&owner_ctx(), first, "No").unwrap();
    assert_eq!(counts(&b, "agent-a", &one_more), NameCounts::Asked);
}

#[test]
fn a_path_that_hides_something_is_refused() {
    let (b, _) = bench();
    let there = folder(&b, "there");
    let from = from(&there, None);
    let long = format!("/{}", "x".repeat(1024));
    let at = newest_event(&b);
    for odd in ["there", "", "/a\nb", "/a\u{200b}b", &long] {
        let (odd, fine) = (Path::new(odd), &*there);
        for (folder, repo) in [(odd, None), (fine, Some(odd))] {
            let refused = b
                .store
                .name_in_folder("agent-a", folder, repo, false, &from);
            invalid(refused);
        }
    }
    assert_eq!(newest_event(&b), at);
}

#[test]
fn an_answer_has_its_line_in_the_history() {
    let (b, _) = bench();
    let there = folder(&b, "there");
    counts(&b, "agent-a", &there);
    let at = newest_event(&b);
    answer(&b, YES);
    let id = folders(&b)[0].id;
    let seen = folders(&b)[0].answered_at;
    b.store
        .answer_name_folder(&owner_ctx(), id, false, seen)
        .unwrap();
    let path = there.to_str().unwrap();
    let (yes, no) = (
        format!("agent-a in {path}: yes"),
        format!("agent-a in {path}: no"),
    );
    let lines = lines_after(&b, at);
    let said: Vec<_> = lines
        .iter()
        .map(|line| {
            (
                &*line.what,
                &*line.by,
                line.before.clone(),
                line.after.clone(),
            )
        })
        .collect();
    assert_eq!(
        said,
        [
            ("folder.name", "owner", None, Some(yes.clone())),
            ("folder.name", "owner", Some(yes), Some(no)),
        ]
    );
    for line in &lines {
        assert!(!line.can_undo);
        assert_eq!(
            invalid(undo(&b, line.event)),
            "This can't be taken back. Give the folder the other answer instead."
        );
    }
}
