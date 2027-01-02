//! What goes when something is removed from the trash for good, and what stays: exactly what
//! was chosen, and every copy that Nonlinear made of it.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::env;
use std::fs::{self, File, Permissions};
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::SystemTime;

use common::bin::{
    attach, copy_folder, empty, files, open, put_back, reads_on, these, trash, trashed,
};
use common::edits::{
    agent_in, basics, change_it, edit, events_after, new_project, nothing_changes, row, set, status,
};
use common::{DAY, create, new_issue, newest_event, question, row_number};
use nonlinear_core::testing::{Agent, Bench, TestClock, owner_ctx, shown};
use nonlinear_core::{
    CoreError, Ctx, DecisionStays, DoneMeans, Field, FilesThatStay, Home, Limits, NameCounts,
    NewHandoff, NewLabel, Report, ShownInTrash, SignOn, Spot, Start, Store, ToTrash, TrashId,
    TrashKind, Trouble, What,
};
use nonlinear_wire::Place;
use rusqlite::Connection;
use rusqlite::trace::{TraceEvent, TraceEventCodes};
use serde_json::{Value, json};
use tempfile::TempDir;
use uuid::Uuid;

/// Somebody confirms a list that is older than what is in the trash now.
#[test]
fn what_went_there_again_since_it_was_shown_is_looked_at_again() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let ids = ["One", "Two", "Three"].map(|title| b.issue(title));
    ids.iter().for_each(|id| trash(&b, TrashKind::Issue, id));
    let all = ids
        .each_ref()
        .map(|id| (TrashKind::Issue, id as &dyn ToString));
    let seen = shown(&b.store, &these(&all));
    for id in &ids[..2] {
        put_back(&b, TrashKind::Issue, id);
        b.clock.advance(1000);
        b.store.claim(&a.ctx(), id, false, &[]).unwrap();
        b.store.comment(&a.ctx(), id, "An hour of work.").unwrap();
        b.store.unclaim(&a.ctx(), id, None).unwrap();
        trash(&b, TrashKind::Issue, id);
    }
    let e = nothing_changes(&b, &owner_ctx(), |ctx| b.store.empty_trash(ctx, &seen));
    assert_eq!(
        e.to_string(),
        "Nothing was removed, because there can be more on something by now than you have seen: \
         TST-1, TST-2. Since you looked, somebody put that back, and it went to the trash again. \
         Review Trash again and choose what to remove."
    );
    // The one that was there all the time, and what the list says now.
    b.store.empty_trash(&owner_ctx(), &seen[2..]).unwrap();
    empty(&b, &all[..2]);
}

/// So the time at which it went there says all: whoever has seen it since then has seen all
/// that is on it.
#[test]
fn nothing_comes_to_what_is_in_the_trash() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let project = b.store.add_project(&owner_ctx(), new_project("P")).unwrap();
    let (id, other) = (b.issue("One"), b.issue("Other"));
    let a = b.agent("agent-a", "one");
    let limited = agent_in(&b, "agent-t", &["TST"]);
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let ask = asks(&b, &a, &id, "Which one?");
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    let (sha, _) = b.store.save_blob(&owner_ctx(), &b"1"[..]).unwrap();
    let own = owner_ctx;
    let to_a_project = |ctx: &Ctx| {
        let mut new = new_issue("Another one");
        new.project = Some(project);
        let into = edit(
            What::Issue(other.clone()),
            Field::Project,
            json!(null),
            json!(project),
        );
        [
            b.store
                .learn(ctx, "rule", "Be kind.", None, Some(project))
                .err(),
            b.store.create_issue(ctx, new, true).err(),
            b.store.edit(ctx, &[into]).err(),
        ]
    };
    let to_an_issue = |ctx: &Ctx| {
        let mut new = new_issue("Below it");
        new.parent = Some(id.clone());
        [
            b.store.comment(ctx, &id, "More.").err(),
            b.store.attach(ctx, &id, "a.csv", &sha).err(),
            b.store.answer(ctx, ask, "Blue").err(),
            b.store
                .report_answer(&a.ctx(), &ask.to_string(), Some("Blue"))
                .err(),
            b.store.resolve(ctx, &id, "So.").err(),
            b.store.stuck(ctx, &id, Some("Why")).err(),
            b.store.add_label(ctx, &id, "Red").err(),
            b.store.create_issue(ctx, new, true).err(),
            b.store.done(ctx, &id, "Done.").err(),
            b.store.set_status(ctx, &id, "done").err(),
        ]
    };
    let to_a_team = |ctx: &Ctx| {
        let label = NewLabel {
            team: Some("TST".into()),
            group: None,
            name: "Red".into(),
            color: None,
        };
        [
            b.store
                .create_issue(ctx, new_issue("Another one"), true)
                .err(),
            b.store.add_project(ctx, new_project("Q")).err(),
            b.store.add_label_to_team(ctx, label).err(),
            b.store.add_status(ctx, "TST", "Soon", "todo").err(),
            // This agent works nowhere else, so what it learns would be the team's.
            b.store
                .learn(&limited.ctx(), "learned", "It is slow.", None, None)
                .err(),
        ]
    };
    let refused = |what: &[Option<CoreError>]| {
        for (at, one) in what.iter().enumerate() {
            assert!(one.is_some(), "number {at} went");
        }
    };
    trash(&b, TrashKind::Issue, &id);
    refused(&to_an_issue(&own()));
    trash(&b, TrashKind::Project, project);
    refused(&to_a_project(&own()));
    put_back(&b, TrashKind::Issue, &id);
    trash(&b, TrashKind::Team, "TST");
    refused(&to_an_issue(&own()));
    refused(&to_a_project(&own()));
    refused(&to_a_team(&own()));
    let learned = b
        .store
        .learn(&limited.ctx(), "learned", "It is slow.", None, None);
    assert_eq!(
        learned.unwrap_err().to_string(),
        "Your team is in Trash. Nothing can be saved for it. Ask the owner where to work."
    );
}

/// The same words again and again, as agents write them.
const SAID: &str = "It works.";
const NEXT: &str = "Run the tests";

fn by_hand(works: &str, next: &str) -> NewHandoff {
    NewHandoff {
        tried: "Read the parser".into(),
        works: works.into(),
        next: next.into(),
        branch: None,
    }
}

/// What each handoff of an issue says, the oldest first: what was tried, what works, what
/// comes next, and why the agent let go.
fn handoffs(b: &Bench, id: &str) -> Vec<[String; 4]> {
    let sql = "SELECT tried, works, next, coalesce(reason, '-') FROM handoffs
               WHERE issue_id = ?1 ORDER BY id";
    let read = b.store.read(|conn| {
        let mut statement = conn.prepare(sql)?;
        let found = statement.query_map([row_number(b, id)], |r| {
            Ok([r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?])
        })?;
        Ok(found.collect::<Result<_, _>>()?)
    });
    read.unwrap()
}

/// The owner finds that an agent's work on an issue isn't done, in these words. Gives back the
/// number of the comment that says them.
fn fails(b: &Bench, worker: &Agent, id: &str, words: &str) -> i64 {
    b.store.claim(&worker.ctx(), id, false, &[]).unwrap();
    b.store.done(&worker.ctx(), id, "Done.").unwrap();
    b.store.check(&owner_ctx(), id, false, words).unwrap();
    let comments = b.store.view_issue(id).unwrap().comments;
    comments.iter().rfind(|one| one.body == words).unwrap().id
}

/// Whoever wrote it, and whatever a comment that goes says.
#[test]
fn only_what_nonlinear_copied_itself_goes_out_of_a_handoff() {
    let b = Bench::quick();
    let (a, c) = (b.agent("agent-a", "one"), b.agent("agent-c", "two"));
    let id = b.issue("An issue");
    let next = format!("{NEXT}\nThen look at the log");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store
        .handoff(&a.ctx(), &id, by_hand(SAID, &next))
        .unwrap();
    b.store.unclaim(&a.ctx(), &id, Some(SAID)).unwrap();
    // This one writes none, so Nonlinear quotes what it said last. Why it stops it says itself.
    b.store.claim(&c.ctx(), &id, false, &[]).unwrap();
    let say = |words: &str| b.store.comment(&c.ctx(), &id, words).unwrap();
    let longer = format!("First.\n{SAID}\nLast.");
    let [one, stays, _] = [SAID, SAID, &*longer].map(say);
    b.store.unclaim(&c.ctx(), &id, Some(SAID)).unwrap();
    let before = handoffs(&b, &id);
    assert_eq!(before[1][0], format!("{SAID}\n{SAID}\n{longer}"));

    trash(&b, TrashKind::Comment, one);
    empty(&b, &[(TrashKind::Comment, &one)]);
    let mut wanted = before.clone();
    wanted[1][0] = format!("{SAID}\n{longer}");
    assert_eq!(handoffs(&b, &id), wanted);

    trash(&b, TrashKind::Comment, stays);
    empty(&b, &[(TrashKind::Comment, &stays)]);
    wanted[1][0] = longer;
    assert_eq!(handoffs(&b, &id), wanted);
}

/// The handoff of a check that failed says the same as its comment, and that is all it says.
#[test]
fn the_words_of_a_check_that_failed_go_with_its_comment_only() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let ids = [b.issue("One"), b.issue("Two")];
    let comments = [0, 1].map(|at| fails(&b, &a, &ids[at], NEXT));
    // The next one writes the same by hand.
    b.store.claim(&a.ctx(), &ids[0], false, &[]).unwrap();
    b.store
        .handoff(&a.ctx(), &ids[0], by_hand(SAID, NEXT))
        .unwrap();
    b.store.unclaim(&a.ctx(), &ids[0], None).unwrap();
    let before = ids.each_ref().map(|id| handoffs(&b, id));
    let its = before[0].iter().position(|one| one[2] == NEXT).unwrap();

    // Also if it says something else by now.
    let what = What::Comment(comments[0]);
    change_it(&b, what, Field::Body, json!(NEXT), json!("Hm.")).unwrap();
    trash(&b, TrashKind::Comment, comments[0]);
    empty(&b, &[(TrashKind::Comment, &comments[0])]);
    let mut wanted = before.clone();
    wanted[0][its][2] = String::new();
    assert_eq!(ids.each_ref().map(|id| handoffs(&b, id)), wanted);
}

/// A check that passed puts its words under each line that wasn't met. They go with the
/// comment, and so do the copies of them in the history. What somebody proved in the same
/// words stays.
#[test]
fn the_words_of_a_check_that_passed_go_from_the_lines_too() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let make = |title: &str| {
        let mut new = new_issue(title);
        new.done_means = ["One", "Two", "Three", "Four"].map(Into::into).into();
        let id = create(&b, new);
        b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
        b.store.prove(&a.ctx(), &id, Some(2), SAID, None).unwrap();
        b.store.done(&a.ctx(), &id, "Done.").unwrap();
        b.store.check(&owner_ctx(), &id, true, SAID).unwrap();
        id
    };
    let ids = ["An issue", "Another"].map(make);
    let proofs = |id: &str| -> Vec<Option<String>> {
        let lines = b.store.view_issue(id).unwrap().done_means;
        assert!(lines.iter().all(|line| line.met_at.is_some()));
        lines.into_iter().map(|line| line.proof).collect()
    };
    let said = || Some(SAID.to_owned());
    assert_eq!(proofs(&ids[0]), [said(), said(), said(), said()]);
    let id = &ids[0];
    let comment = |id: &str| {
        let comments = b.store.view_issue(id).unwrap().comments;
        comments.iter().find(|one| one.body == SAID).unwrap().id
    };
    let comment = comment(id);

    // The first line is taken away, so only the history has it. The third one is proven anew,
    // and its event has what was there before. So is the fourth one, by the same person and
    // with the same words, later. Those are no copy, and neither is the second one.
    let lines = b.store.view_issue(id).unwrap().done_means;
    let given = |lines: &[DoneMeans]| -> Value {
        lines.iter().map(|line| json!({ "id": line.id })).collect()
    };
    let todo = status(&b, "TST", "todo");
    set(
        &b,
        id,
        Field::Status,
        json!(row(&b, id).status),
        json!(todo),
    )
    .unwrap();
    let away = newest_event(&b);
    set(&b, id, Field::DoneMeans, given(&lines), given(&lines[1..])).unwrap();
    b.store
        .prove(&owner_ctx(), id, Some(2), "Look again.", None)
        .unwrap();
    b.clock.advance(1);
    b.store
        .prove(&owner_ctx(), id, Some(3), SAID, None)
        .unwrap();
    let moved = given(&[lines[2].clone(), lines[1].clone(), lines[3].clone()]);
    set(&b, id, Field::DoneMeans, given(&lines[1..]), moved).unwrap();
    // And it says something else by now.
    let what = What::Comment(comment);
    change_it(&b, what, Field::Body, json!(SAID), json!("Hm.")).unwrap();
    let before = events_after(&b, 0);
    let other = proofs(&ids[1]);

    trash(&b, TrashKind::Comment, comment);
    empty(&b, &[(TrashKind::Comment, &comment)]);
    assert_eq!(proofs(id), [Some("Look again.".into()), said(), said()]);
    assert_eq!(proofs(&ids[1]), other);
    let after = events_after(&b, 0);
    let mut changed: Vec<_> = before
        .iter()
        .zip(&after)
        .filter(|(before, after)| before.before != after.before || before.after != after.after)
        .map(|(before, after)| {
            let is_blank = after.before == json!({ "removed": true });
            (&*before.kind, before.id > away, is_blank)
        })
        .collect();
    changed.sort_unstable();
    let gone = [
        ("check.pass", false, true),
        ("comment.add", false, true),
        ("comment.body", true, true),
        // The one that took the first line away. The one that only moved two says nothing of
        // what is under them. It is about the line too, so only the proof goes.
        ("issue.done_means", true, false),
        // Both have what was under their line before, and what is there since.
        ("proof.add", true, false),
        ("proof.add", true, false),
    ];
    assert_eq!(changed, gone);
    let of = |kind: &'static str| {
        let since = after.iter().filter(move |one| one.id > away);
        since.filter(move |one| one.kind == kind)
    };
    let line = &of("issue.done_means").next().unwrap().before["fields"]["done_means"][0];
    assert_eq!(
        (&line["text"], &line["met"]["proof"]),
        (&json!("One"), &json!(null))
    );
    let proofs: Vec<_> = of("proof.add")
        .map(|one| [&one.before["proof"], &one.after["proof"]])
        .collect();
    let nothing = json!(null);
    assert_eq!(
        proofs,
        [[&nothing, &json!("Look again.")], [&nothing, &json!(SAID)]]
    );
}

/// Everything that is left of a word in the database: the table, the column and the text. For
/// an event it is the kind and the side.
fn left_of(b: &Bench, word: &str) -> Vec<String> {
    let read = b.store.read(|conn| {
        let mut statement = conn.prepare(
            "SELECT t.name, c.name FROM sqlite_schema t, pragma_table_info(t.name) c
             WHERE t.type = 'table' AND t.name NOT LIKE 'search%' AND c.type = 'TEXT'",
        )?;
        let columns = statement
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<Result<Vec<(String, String)>, _>>()?;
        let mut left = Vec::new();
        for (table, column) in columns {
            let of = match &*table {
                "events" => "events.kind".into(),
                _ => format!("'{table}'"),
            };
            let sql = format!(
                "SELECT {of} || '.{column}' FROM {table} WHERE instr(lower({column}), lower(?1))"
            );
            let mut statement = conn.prepare(&sql)?;
            let found = statement.query_map([word], |r| r.get(0))?;
            left.extend(found.collect::<Result<Vec<String>, _>>()?);
        }
        Ok(left)
    });
    let mut left = read.unwrap();
    left.sort_unstable();
    left
}

/// The owner was asked about folders that agents work in, and those can be called like an issue
/// too. What they said for the whole repository stays.
#[test]
fn a_folder_that_was_asked_about_goes_with_the_issue_that_it_is_called_like() {
    let b = Bench::quick();
    b.store.ask_about_folders(&owner_ctx(), true).unwrap();
    agent_in(&b, "agent-a", &[]);
    let id = b.issue(&format!("Find the {WORD}"));
    let branch = b.store.view_issue(&id).unwrap().branch_name;
    let ask = |folder: &str, repo: Option<&str>| {
        let folder = PathBuf::from(folder.replace('*', &branch));
        let repo = repo.map(|repo| PathBuf::from(repo.replace('*', &branch)));
        let from = said(&b, "elsewhere");
        b.store
            .name_in_folder("agent-a", &folder, repo.as_deref(), false, &from)
            .unwrap()
    };
    let folders = || b.store.name_folders().unwrap().folders;
    let answer = |counts| {
        let its = folders().remove(0);
        b.store
            .answer_name_folder(&owner_ctx(), its.id, counts, its.answered_at)
            .unwrap();
        b.clock.advance(1000);
    };
    // One of a repository, one of none, one that is the repository, and one that nobody has
    // answered. Then two that are called something else.
    assert_eq!(ask("/work/*", Some("/work/repo/.git")), NameCounts::Asked);
    answer(true);
    assert_eq!(ask("/work/*/inside", None), NameCounts::Asked);
    answer(false);
    assert_eq!(ask("/work/tree", Some("/work/*/.git")), NameCounts::Asked);
    answer(true);
    assert_eq!(ask("/work/open/*", None), NameCounts::Asked);
    b.clock.advance(1000);
    assert_eq!(ask("/work/stays", None), NameCounts::Asked);
    answer(true);
    assert_eq!(ask("/work/waits", None), NameCounts::Asked);
    trash(&b, TrashKind::Issue, &id);
    empty(&b, &[(TrashKind::Issue, &id)]);
    assert_eq!(left_of(&b, WORD), [""; 0]);

    let left: Vec<_> = folders()
        .into_iter()
        .map(|one| (one.folder, one.repo, one.counts))
        .collect();
    let repo = "/work/repo/.git".to_owned();
    assert_eq!(
        left,
        [
            ("/work/waits".into(), None, None),
            ("/work/stays".into(), None, Some(true)),
            ("/work/tree".into(), None, Some(true)),
            (repo.clone(), Some(repo), Some(true)),
        ]
    );
    let open: Vec<_> = b.store.open_asks().unwrap();
    assert_eq!(open.len(), 1, "{open:?}");
    assert_eq!(open[0].folder.as_ref().unwrap().folder, "/work/waits");
    // The question says what is left of it, and one that is about nothing any more says that.
    let texts = b.store.read(|c| {
        let sql = "SELECT question FROM asks WHERE id IN
                       (SELECT ask_id FROM name_folders WHERE folder = repo)
                   UNION ALL SELECT question FROM asks WHERE choices = '[]'";
        let mut statement = c.prepare(sql)?;
        let texts = statement.query_map([], |r| r.get::<_, String>(0))?;
        Ok(texts.collect::<Result<Vec<_>, _>>()?)
    });
    let [of_the_repo, gone, closed] = &texts.unwrap()[..] else {
        panic!("not three of them")
    };
    let end = "\n> agent-a\n> /work/repo/.git";
    assert!(of_the_repo.ends_with(end), "{of_the_repo}");
    let nothing = "This was about a folder whose name was permanently removed.";
    assert_eq!([gone, closed], [nothing; 2]);
    // What was said for the repository still goes for its other worktrees.
    assert_eq!(ask("/work/two", Some("/work/repo/.git")), NameCounts::Yes);
    // And whoever starts in such a folder once more is asked about once more.
    assert_eq!(ask("/work/*/inside", None), NameCounts::Asked);
}

/// A notice of Nonlinear can name files, and loses their names. The name in a question about a
/// folder is somebody's of the crew, whatever a file was called.
#[test]
fn a_question_about_a_folder_keeps_its_name_when_a_file_is_removed_that_was_called_so() {
    let b = Bench::quick();
    b.store.ask_about_folders(&owner_ctx(), true).unwrap();
    let a = agent_in(&b, "agent-a", &[]);
    let id = b.issue("An issue");
    attach(&b, &a.ctx(), &id, "agent-a", b"1");
    let asked = b.store.name_in_folder(
        "agent-a",
        Path::new("/work/there"),
        None,
        false,
        &said(&b, "elsewhere"),
    );
    assert_eq!(asked.unwrap(), NameCounts::Asked);
    let before = b.store.open_asks().unwrap();
    let file = b.store.view_issue(&id).unwrap().attachments[0].id;
    trash(&b, TrashKind::File, file);
    empty(&b, &[(TrashKind::File, &file)]);
    assert_eq!(b.store.open_asks().unwrap(), before);
}

const WORD: &str = "zyrkonflux";

#[test]
fn removing_a_comment_takes_its_edits_but_leaves_the_new_comment() {
    let b = Bench::quick();
    let id = b.issue("One");
    let comment = b.store.comment(&owner_ctx(), &id, WORD).unwrap();
    let keys = [
        format!("draft.{id}.comment {comment}"),
        format!("draft.{id}.comment {comment}-2"),
    ];
    let draft = json!({"from": WORD, "text": ""});
    for key in &keys {
        common::keep(&b, key, draft.clone()).unwrap();
    }
    let new = format!("draft.{id}.comment");
    common::keep(&b, &new, json!({"from": "", "text": "Keep this."})).unwrap();
    common::keep(&b, &keys[0], json!({"from":WORD, "text":"A change."})).unwrap();
    trash(&b, TrashKind::Comment, comment);
    let these = shown(&b.store, &these(&[(TrashKind::Comment, &comment)]));
    let CoreError::Unsent { message, shown } =
        b.store.empty_trash(&owner_ctx(), &these).unwrap_err()
    else {
        panic!("nobody was asked about the edit");
    };
    assert!(
        message.contains("You had begun to change a comment on TST-1."),
        "{message}"
    );
    b.store
        .empty_trash_as_shown(
            &owner_ctx(),
            &nonlinear_wire::EmptyTrash::Confirmed {
                these,
                anyway: shown,
            },
        )
        .unwrap();
    assert_eq!(left_of(&b, WORD), [""; 0]);
    assert!(!has_the_word(&b));
    assert_eq!(b.store.drafts().unwrap().len(), 1);
    assert_eq!(b.store.drafts().unwrap()[0].key, new);
    for key in &keys {
        assert!(common::keep(&b, key, draft.clone()).is_err());
    }
}

#[test]
fn an_unused_status_gives_up_its_name_only_when_emptied() {
    let b = Bench::quick();
    let add = || {
        b.store
            .add_status(&owner_ctx(), "TST", "Second review", "review")
    };
    let status = add().unwrap();
    trash(&b, TrashKind::Status, status);
    assert!(add().is_err());
    empty(&b, &[(TrashKind::Status, &status)]);
    assert_eq!(left_of(&b, "Second review"), Vec::<String>::new());
    assert_ne!(status, add().unwrap());
}

/// The words of a milestone are kept among the drafts of its project, which stays.
#[test]
fn removing_a_milestone_takes_its_edits_but_leaves_those_of_its_project() {
    let b = Bench::quick();
    let project = common::edits::new_project("Shop");
    let project = b.store.add_project(&owner_ctx(), project).unwrap();
    let form = nonlinear_wire::MilestoneForm {
        project,
        name: WORD.into(),
        ..Default::default()
    };
    let saved = b.store.save_milestone(&owner_ctx(), None, &form, None);
    let id = saved.unwrap().id;
    let key = format!("draft.project-{project}.milestone {id} name");
    let draft = json!({"from": WORD, "text": "A change."});
    common::keep(&b, &key, draft.clone()).unwrap();
    let goal = format!("draft.project-{project}.goal");
    common::keep(&b, &goal, json!({"from": "", "text": "Keep this."})).unwrap();
    trash(&b, TrashKind::Milestone, id);
    let these = shown(&b.store, &these(&[(TrashKind::Milestone, &id)]));
    let CoreError::Unsent { message, shown } =
        b.store.empty_trash(&owner_ctx(), &these).unwrap_err()
    else {
        panic!("nobody was asked about the edit");
    };
    assert!(message.contains("change the milestone"), "{message}");
    let yes = nonlinear_wire::EmptyTrash::Confirmed {
        these,
        anyway: shown,
    };
    b.store.empty_trash_as_shown(&owner_ctx(), &yes).unwrap();
    assert!(!has_the_word(&b));
    assert_eq!(b.store.drafts().unwrap()[0].key, goal);
    assert!(common::keep(&b, &key, draft).is_err());
}

/// In the room of an issue a comment can become a decision or a fact. What is written for that
/// begins with a copy of the comment.
#[test]
fn removing_a_comment_takes_along_what_was_to_become_of_it() {
    let b = Bench::quick();
    let id = b.issue("One");
    let comment = b.store.comment(&owner_ctx(), &id, WORD).unwrap();
    let key = format!("draft.{id}.become c{comment}");
    let draft = json!({"from": "", "text": format!("{WORD}, always.")});
    common::keep(&b, &key, draft.clone()).unwrap();
    trash(&b, TrashKind::Comment, comment);
    let these = shown(&b.store, &these(&[(TrashKind::Comment, &comment)]));
    let CoreError::Unsent { message, shown } =
        b.store.empty_trash(&owner_ctx(), &these).unwrap_err()
    else {
        panic!("nobody was asked about the words");
    };
    assert!(
        message.contains("You had begun to make something of a comment on TST-1."),
        "{message}"
    );
    b.store
        .empty_trash_as_shown(
            &owner_ctx(),
            &nonlinear_wire::EmptyTrash::Confirmed {
                these,
                anyway: shown,
            },
        )
        .unwrap();
    assert!(!has_the_word(&b));
    assert!(common::keep(&b, &key, draft).is_err());
}

#[test]
fn the_phone_keeps_a_comment_with_the_agent_but_it_goes_with_the_issue() {
    let b = Bench::quick();
    let id = b.issue("One");
    let key = format!("draft.crew-1.comment on {id}");
    let draft = json!({"from": WORD, "text": ""});
    common::keep(&b, &key, draft.clone()).unwrap();
    trash(&b, TrashKind::Issue, &id);
    empty(&b, &[(TrashKind::Issue, &id)]);
    assert_eq!(left_of(&b, WORD), [""; 0]);
    assert!(common::keep(&b, &key, draft).is_err());
}

#[test]
fn the_owners_name_and_the_welcome_steps_never_go_with_the_trash() {
    let b = Bench::quick();
    let draft = json!({"from": "Before", "text": "Keep this."});
    let keys = [
        "draft.owner.name",
        "draft.owner.name-2",
        "draft.owner.name-2-3",
        "draft.welcome.team",
        "draft.welcome.team-2",
        "draft.welcome.prefix",
        "draft.welcome.folder",
        "draft.welcome.agent",
    ];
    for key in keys {
        common::keep(&b, key, draft.clone()).unwrap();
    }
    let id = b.issue("One");
    trash(&b, TrashKind::Issue, &id);
    empty(&b, &[(TrashKind::Issue, &id)]);
    for key in keys {
        assert_eq!(b.store.pref(key).unwrap().as_ref(), Some(&draft), "{key}");
    }
}

#[test]
fn drafts_for_missing_things_are_never_part_of_the_question() {
    let b = Bench::quick();
    let id = b.issue("One");
    let other = b.issue("Two");
    let comment = b
        .store
        .comment(&owner_ctx(), &other, "On the other issue")
        .unwrap();
    let wrong_issue = format!("draft.{id}.comment {comment}");
    // A window can put these back after going back to an earlier backup.
    let stays = [
        "draft.TST-99.title",
        "draft.TST-99.comment 1",
        "draft.crew-1.comment on TST-99-2",
        "draft.team-OTH.new project name",
        "draft.status-99.name",
        "draft.ask-99.answer 99",
        "draft.project-99.goal",
        "draft.fact-99.text",
        "draft.label-99.name",
        "draft.comment-99.body",
        "draft.chat.99-2",
        "draft.TST-1.comment 99-2",
        &wrong_issue,
        "draft.TST-2.description",
        "draft.crew-1.comment on TST-2",
        "draft.team-TST.name",
        "draft.status-1.name",
        "draft.owner.name",
        "draft.welcome.team",
    ];
    let draft = json!({"from": "Before", "text": "Keep this."});
    for key in stays {
        common::keep(&b, key, draft.clone()).unwrap();
    }
    trash(&b, TrashKind::Issue, &id);
    let seen = shown(&b.store, &these(&[(TrashKind::Issue, &id)]));
    let goes = format!("draft.{id}.comment");
    common::keep(&b, &goes, json!({"from": "", "text": "Only this."})).unwrap();
    let CoreError::Unsent { message, shown } =
        b.store.empty_trash(&owner_ctx(), &seen).unwrap_err()
    else {
        panic!("nobody was asked about the new comment");
    };
    assert_eq!(message.lines().count(), 3, "{message}");
    assert!(message.contains("write a comment on TST-1."), "{message}");
    // A later edit elsewhere doesn't change the question either.
    common::keep(&b, stays[0], json!({"from": "Before", "text": "More."})).unwrap();
    b.store
        .empty_trash_as_shown(
            &owner_ctx(),
            &nonlinear_wire::EmptyTrash::Confirmed {
                these: seen,
                anyway: shown,
            },
        )
        .unwrap();
    assert!(b.store.pref(&goes).unwrap().is_none());
    for key in stays {
        let kept = b.store.pref(key).unwrap().unwrap();
        assert_eq!(
            kept["text"],
            if key == stays[0] {
                "More."
            } else {
                "Keep this."
            },
            "{key}"
        );
    }
}

#[test]
fn copies_of_single_word_fields_are_named_in_the_question() {
    let b = Bench::quick();
    let id = b.issue("One");
    for field in [
        "title-2",
        "description-2-3",
        "comment-3",
        "touches-2",
        "area-2",
        "prove-2",
        "check-2",
    ] {
        common::keep(
            &b,
            &format!("draft.{id}.{field}"),
            json!({"from": "", "text": "More."}),
        )
        .unwrap();
    }
    trash(&b, TrashKind::Issue, &id);
    let seen = shown(&b.store, &these(&[(TrashKind::Issue, &id)]));
    let message = b
        .store
        .empty_trash(&owner_ctx(), &seen)
        .unwrap_err()
        .to_string();
    for what in [
        "change the title of",
        "change the description of",
        "write a comment on",
        "change the list of files on",
        "change the area of",
        "write a proof for",
        "write a check on",
    ] {
        assert!(message.contains(&format!("{what} TST-1.")), "{message}");
    }
}

#[test]
fn emptying_reads_all_the_drafts_in_one_query() {
    let b = Bench::quick();
    let id = b.issue("One");
    for name in ["TST-1.title", "TST-1.comment", "new.7", "crew.new name"] {
        common::keep(
            &b,
            &format!("draft.{name}"),
            json!({"from": "", "text": "Some words."}),
        )
        .unwrap();
    }
    trash(&b, TrashKind::Issue, &id);
    let seen = shown(&b.store, &these(&[(TrashKind::Issue, &id)]));
    let heard = common::listen_to_writing(&b);
    assert!(matches!(
        b.store.empty_trash(&owner_ctx(), &seen),
        Err(CoreError::Unsent { .. })
    ));
    let queries = heard.lock().unwrap();
    let reads: Vec<_> = queries
        .iter()
        .filter(|s| s.starts_with("SELECT") && s.contains("FROM prefs") && s.contains("draft."))
        .collect();
    assert_eq!(reads.len(), 1, "{reads:?}");
}

#[test]
fn a_copy_under_an_unknown_name_never_goes_unnoticed() {
    let b = Bench::quick();
    let id = b.issue(WORD);
    common::keep(
        &b,
        "draft.unknown-4.other",
        json!({"from": WORD, "text": ""}),
    )
    .unwrap();
    common::keep(
        &b,
        "draft.unfamiliar.place",
        json!({"from": "", "text": WORD}),
    )
    .unwrap();
    common::keep(&b, "draft.new.7", json!({"from": "", "text": "Keep this."})).unwrap();
    common::keep(
        &b,
        "draft.d1",
        json!({"from": "", "text": "Another new issue."}),
    )
    .unwrap();
    trash(&b, TrashKind::Issue, &id);
    let seen = shown(&b.store, &these(&[(TrashKind::Issue, &id)]));
    let CoreError::Unsent { message, shown } =
        b.store.empty_trash(&owner_ctx(), &seen).unwrap_err()
    else {
        panic!("nobody was asked about the unknown drafts");
    };
    assert_eq!(message.matches("couldn't identify").count(), 2, "{message}");
    assert!(!message.contains("draft."), "{message}");
    b.store
        .empty_trash_as_shown(
            &owner_ctx(),
            &nonlinear_wire::EmptyTrash::Confirmed {
                these: seen,
                anyway: shown,
            },
        )
        .unwrap();
    assert_eq!(left_of(&b, WORD), [""; 0]);
    let kept = b.store.drafts().unwrap();
    assert_eq!(kept.len(), 2);
    assert!(kept.iter().any(|draft| draft.key == "draft.new.7"));
    assert!(kept.iter().any(|draft| draft.key == "draft.d1"));
}

#[test]
fn drafts_go_only_with_their_own_issue() {
    let b = Bench::quick();
    let id = b.issue("One");
    let other = b.issue("Another");
    set(&b, &id, Field::Description, json!(""), json!(WORD)).unwrap();
    let key = format!("draft.{id}.description");
    let draft = json!({"from": WORD, "text": WORD});
    common::keep(&b, &key, draft.clone()).unwrap();
    let stays = format!("draft.{other}.comment");
    common::keep(&b, &stays, json!({"from": "", "text": "Mine."})).unwrap();
    trash(&b, TrashKind::Issue, &id);
    empty(&b, &[(TrashKind::Issue, &id)]);
    assert_eq!(left_of(&b, WORD), [""; 0]);
    let drafts = b.store.drafts().unwrap();
    assert_eq!(drafts.len(), 1);
    assert_eq!(drafts[0].key, stays);
    assert!(common::keep(&b, &key, draft).is_err());
    assert!(!has_the_word(&b));
    let later = b.store.back_up().unwrap();
    let bytes = fs::read(later.dir.join("nonlinear.db")).unwrap();
    assert!(!bytes.windows(WORD.len()).any(|s| s == WORD.as_bytes()));
}

#[test]
fn a_project_color_and_spaces_are_no_words_to_lose() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    for (field, text) in [("new project name", " \n "), ("new project mark", "rev")] {
        common::keep(
            &b,
            &format!("draft.team-OTH.{field}"),
            json!({"from":"","text":text}),
        )
        .unwrap();
    }
    trash(&b, TrashKind::Team, "OTH");
    empty(&b, &[(TrashKind::Team, &"OTH")]);
    assert!(b.store.drafts().unwrap().is_empty());
}

#[test]
fn an_unpublished_update_needs_the_owners_answer_too() {
    for by_owner in [true, false] {
        let b = Bench::quick();
        let agent = b.agent("agent-a", "one");
        let writer = if by_owner { owner_ctx() } else { agent.ctx() };
        let project = b
            .store
            .add_project(&owner_ctx(), new_project("Progress"))
            .unwrap();
        b.store
            .draft_update(
                &writer,
                &project.to_string(),
                None,
                nonlinear_wire::ProjectHealth::OnTrack,
                "Only copy",
            )
            .unwrap();
        trash(&b, TrashKind::Project, project);
        let seen = shown(&b.store, &these(&[(TrashKind::Project, &project)]));
        let err = b.store.empty_trash(&owner_ctx(), &seen).unwrap_err();
        assert!(
            matches!(err, CoreError::Unsent { ref message, .. } if message.contains("Progress")),
            "{err:?}"
        );
    }
}

#[test]
fn a_late_draft_needs_another_look_before_removing_it() {
    let b = Bench::quick();
    let id = b.issue("One");
    trash(&b, TrashKind::Issue, &id);
    let one = [(TrashKind::Issue, &id as &dyn ToString)];
    let seen = shown(&b.store, &these(&one));
    let key = format!("draft.{id}.comment");
    let draft = json!({"from": "", "text": "My only copy."});
    common::keep(&b, &key, draft.clone()).unwrap();
    let err = b.store.empty_trash(&owner_ctx(), &seen).unwrap_err();
    assert!(err.to_string().contains("draft"), "{err}");
    assert_eq!(b.store.pref(&key).unwrap(), Some(draft));
    assert_eq!(trashed(&b).len(), 1);
    common::keep(&b, &key, Value::Null).unwrap();
    empty(&b, &one);
}

#[test]
fn drafts_under_old_names_and_on_things_that_go_along() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let id = b.issue("One");
    let comment = b.store.comment(&owner_ctx(), &id, "First").unwrap();
    let moved = b
        .store
        .move_to_team(
            &owner_ctx(),
            std::slice::from_ref(&id),
            "OTH",
            &b.shown_all(std::slice::from_ref(&id)),
        )
        .unwrap();
    let team = basics(&b)
        .teams
        .into_iter()
        .find(|t| t.prefix == "OTH")
        .unwrap();
    let mut new = new_project("Project");
    new.team = team.prefix.clone();
    let project = b.store.add_project(&owner_ctx(), new).unwrap();
    let fact = b
        .store
        .learn(&owner_ctx(), "learned", "One fact.", None, Some(project))
        .unwrap();
    let label = b
        .store
        .add_label_to_team(
            &owner_ctx(),
            NewLabel {
                team: Some(team.prefix.clone()),
                name: "Red".into(),
                group: None,
                color: None,
            },
        )
        .unwrap();
    let keys = [
        format!("draft.{id}.description-2"),
        format!("draft.{}.title", moved.issues[0].to),
        format!("draft.comment-{comment}.body"),
        format!("draft.status-{}.name", team.statuses[0].id),
        format!("draft.project-{project}.agreement"),
        format!("draft.fact-{fact}.text"),
        format!("draft.label-{label}.name"),
        "draft.team-OTH.name".into(),
    ];
    let draft = json!({"from": WORD, "text": ""});
    for key in &keys {
        common::keep(&b, key, draft.clone()).unwrap();
    }
    for other in [
        "draft.new.7",
        "draft.OTH-10.comment",
        "draft.team-TST.new project name",
    ] {
        common::keep(&b, other, json!({"from": "", "text": "Keep."})).unwrap();
    }
    trash(&b, TrashKind::Team, "OTH");
    empty(&b, &[(TrashKind::Team, &"OTH")]);
    assert_eq!(left_of(&b, WORD), [""; 0]);
    assert_eq!(b.store.drafts().unwrap().len(), 3);
    for key in &keys {
        assert!(common::keep(&b, key, draft.clone()).is_err(), "{key}");
    }
}

/// The question that an agent asks on an issue, and what it is given as the answer.
fn asks(b: &Bench, a: &Agent, id: &str, words: &str) -> i64 {
    let mut ask = question(id);
    ask.question = words.into();
    b.store.ask(&a.ctx(), ask).unwrap()
}

/// "I never said that." So it isn't kept as something that was said.
#[test]
fn an_answer_that_the_owner_rejected_goes_with_its_decision() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let ids = [b.issue("One"), b.issue("Two")];
    let questions = ids.each_ref().map(|id| {
        b.store.claim(&a.ctx(), id, false, &[]).unwrap();
        let ask = asks(&b, &a, id, "Which one?");
        b.store.report_answer(&a.ctx(), id, Some(WORD)).unwrap();
        ask
    });
    b.store.reject_report(&owner_ctx(), questions[0]).unwrap();
    // The decision goes to the trash by itself then.
    let decision = b.store.trashed().unwrap().items.remove(0).id;
    let all = left_of(&b, WORD);
    let its = |what: &str| all.iter().filter(|one| *one == what).count();
    assert_eq!((its("ask.report.after"), its("ask.reopen.before")), (2, 1));

    empty(&b, &[(TrashKind::Fact, &decision)]);
    // What was said about the other one, and accepted, is still there.
    assert_eq!(
        left_of(&b, WORD),
        ["ask.report.after", "asks.answer", "brain.text"]
    );
    let other = b.store.view_issue(&ids[1]).unwrap().asks.remove(0);
    assert_eq!(other.answer.as_deref(), Some(WORD));
}

/// Two things have the same words, and each of them can go without the other. Whoever puts
/// one in the trash is told that the other stays.
#[test]
fn a_decision_and_the_question_it_was_made_on_are_told_of_each_other() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let project = b.store.add_project(&owner_ctx(), new_project("P")).unwrap();
    let made = |title: &str, project: Option<i64>, answer: &str| {
        let mut new = new_issue(title);
        new.project = project;
        let id = create(&b, new);
        b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
        let ask = asks(&b, &a, &id, "Which one?");
        b.store.answer(&owner_ctx(), ask, answer).unwrap();
        b.store.unclaim(&a.ctx(), &id, None).unwrap();
        id
    };
    let (alone, inside) = (
        made("Alone", None, "Blue"),
        made("Inside", Some(project), "Red"),
    );
    // This one came into the project later, so its decision isn't the project's.
    let later = made("Later", None, WORD);
    set(&b, &later, Field::Project, json!(null), json!(project)).unwrap();
    let before = |kind, id: &dyn ToString| b.store.before_trash(kind, &id.to_string()).unwrap();
    let stays = |id: i64, answer: &str| DecisionStays {
        id,
        text: format!("{answer} The question was: > Which one?"),
    };
    let issue = |id: &str| before(TrashKind::Issue, &id).decisions;
    assert_eq!(issue(&alone), [stays(1, "Blue")]);
    assert_eq!(issue(&inside), [stays(2, "Red")]);
    let of_the_project = before(TrashKind::Project, &project);
    assert_eq!(of_the_project.decisions, [stays(3, WORD)]);
    // All of them are the team's.
    assert_eq!(before(TrashKind::Team, &"TST").decisions, []);
    for (decision, id) in [(1, &alone), (2, &inside), (3, &later)] {
        let fact = before(TrashKind::Fact, &decision);
        assert_eq!(
            (fact.answer_on.as_ref(), fact.decisions.len()),
            (Some(id), 0)
        );
    }
    let rule = b
        .store
        .learn(&owner_ctx(), "rule", "Be kind.", None, None)
        .unwrap();
    assert_eq!(before(TrashKind::Fact, &rule).answer_on, None);

    // And so it is.
    trash(&b, TrashKind::Project, project);
    empty(&b, &[(TrashKind::Project, &project)]);
    assert_eq!(left_of(&b, WORD), ["brain.text"]);
    assert_eq!(before(TrashKind::Fact, &3).answer_on, None);
    trash(&b, TrashKind::Fact, 1);
    empty(&b, &[(TrashKind::Fact, &1)]);
    assert_eq!(left_of(&b, "Blue"), ["ask.answer.after", "asks.answer"]);
}

/// Where agents work, in a test.
fn at_work(b: &Bench, folder: &str) -> PathBuf {
    let folder = b.dir.path().join("work").join(folder);
    fs::create_dir_all(&folder).unwrap();
    folder
}

/// Nobody has signed on yet, or the hooks speak.
fn nowhere(agent: &Agent) -> Ctx {
    Ctx {
        session: None,
        ..agent.ctx()
    }
}

/// Signs on in this folder, or goes there.
fn signs_on_in(b: &Bench, agent: Agent, folder: &str, worktree: Option<&str>) -> Agent {
    let on = SignOn {
        program: "test".into(),
        folder: at_work(b, folder),
        worktree: worktree.map(|worktree| at_work(b, worktree)),
        external_id: Some("run-1".into()),
        hooked: true,
        wrapped: false,
        take_over: false,
    };
    let session = b.store.sign_on(&nowhere(&agent), on).unwrap();
    Agent { session, ..agent }
}

/// A new agent that is at work in this folder and nowhere else.
fn works_in(b: &Bench, name: &str, folder: &str, worktree: Option<&str>) -> Agent {
    let agent = agent_in(b, name, &[]);
    b.store.sign_off(&agent.ctx()).unwrap();
    signs_on_in(b, agent, folder, worktree)
}

/// From where the hooks of that agent speak.
fn place(b: &Bench, folder: &str) -> Spot {
    Spot::look_up(&said(b, folder)).unwrap()
}

fn said(b: &Bench, folder: &str) -> Place {
    Place {
        folder: at_work(b, folder),
        session: Some("run-1".into()),
        program: "test".into(),
        worktree: None,
        program_run: None,
        settings: None,
    }
}

/// An unnamed shift working on another issue in this issue's folder.
fn unnamed_claim_in(b: &Bench, id: &str, other: &str, tree: bool) -> Agent {
    let mut a = b.agent("agent-a", "one");
    b.store.sign_off(&a.ctx()).unwrap();
    let folder = at_work(b, &b.store.view_issue(id).unwrap().branch_name);
    let on = SignOn {
        program: "test".into(),
        worktree: tree.then(|| folder.clone()),
        folder,
        external_id: None,
        hooked: false,
        wrapped: false,
        take_over: false,
    };
    a.session = b.store.sign_on(&nowhere(&a), on).unwrap();
    b.store.claim(&a.ctx(), other, false, &[]).unwrap();
    a
}

#[test]
fn an_expired_claim_for_another_issue_forgets_the_branch_that_went() {
    for tree in [false, true] {
        let b = Bench::quick();
        let id = b.issue(WORD);
        let a = unnamed_claim_in(&b, &id, &b.issue("Another"), tree);
        b.pass(3 * 60 * 60_000);
        let column = if tree {
            "claims.quiet_worktree"
        } else {
            "claims.quiet_folder"
        };
        assert!(left_of(&b, WORD).iter().any(|name| name == column));
        if !tree {
            b.store.sign_off(&a.ctx()).unwrap();
        }
        trash(&b, TrashKind::Issue, &id);
        empty(&b, &[(TrashKind::Issue, &id)]);
        if tree {
            assert!(left_of(&b, WORD).iter().any(|name| name == column));
            b.store.sign_off(&a.ctx()).unwrap();
            assert!(b.store.finish_emptying().unwrap());
        }
        assert_eq!(left_of(&b, WORD), Vec::<String>::new());
    }
}

#[test]
fn a_forgotten_folder_matches_no_unnamed_caller() {
    let b = Bench::quick();
    let id = b.issue(WORD);
    let other = b.issue("Another");
    let a = unnamed_claim_in(&b, &id, &other, false);
    b.store
        .end_claim(&owner_ctx(), &other, None, b.shown(&other).as_ref())
        .unwrap();
    b.store.sign_off(&a.ctx()).unwrap();
    let elsewhere = Spot::look_up(&Place {
        folder: at_work(&b, "elsewhere"),
        session: None,
        program: "test".into(),
        worktree: None,
        program_run: None,
        settings: None,
    })
    .unwrap();
    let news = || b.store.notice_after(a.id, Some(&elsewhere), None).unwrap();
    assert!(news().is_none());
    trash(&b, TrashKind::Issue, &id);
    empty(&b, &[(TrashKind::Issue, &id)]);
    assert!(b.store.notice_for(a.id).unwrap().is_some());
    assert!(news().is_none());
}

/// Nonlinear proposes a name for the branch, and that has the title in it. Agents call the
/// folder of their work like that.
#[test]
fn a_folder_that_is_called_like_the_branch_goes_once_nobody_is_there() {
    let b = Bench::quick();
    let id = b.issue("Find the zyrkonflux");
    let branch = |id: &str| b.store.view_issue(id).unwrap().branch_name;
    let first = branch(&id);
    assert_eq!(first, "tst-1-find-the-zyrkonflux");
    let title = |from: &str, to: &str| {
        set(&b, &id, Field::Title, json!(from), json!(to)).unwrap();
    };
    title("Find the zyrkonflux", "Mend the zyrkonflux");
    let second = branch(&id);
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    b.store
        .move_to_team(
            &owner_ctx(),
            std::slice::from_ref(&id),
            "OTH",
            &b.shown_all(std::slice::from_ref(&id)),
        )
        .unwrap();
    let third = branch("OTH-1");
    assert_eq!(third, "oth-1-mend-the-zyrkonflux");
    let other = b.issue("Another zyrkonflux");
    let its = branch(&other);

    let signs_on =
        |name: &str, folder: &str, worktree: Option<&str>| works_in(&b, name, folder, worktree);
    let goes = [
        (&*first, None),
        (&*format!("repo.{second}/src"), None),
        (&*format!("{}/crates", third.to_uppercase()), Some(&*third)),
    ];
    let stays = [
        // Another issue's, also if it only begins the same, and only a part of a name.
        (&*its, None),
        (&*format!("x{first}"), None),
        (&*format!("{first}es"), None),
        ("zyrkonflux", None),
    ];
    for (at, (folder, worktree)) in goes.iter().chain(&stays).enumerate() {
        let agent = signs_on(&format!("agent-{at}"), folder, *worktree);
        b.store.sign_off(&agent.ctx()).unwrap();
    }
    // Two worked elsewhere, and their conversations were cleared there. One of them is still at
    // work, and goes by that when it goes on.
    let clears_there = |name: &str| {
        let moved = signs_on(name, "elsewhere", None);
        let said = b.store.report(
            &nowhere(&moved),
            "test",
            &place(&b, &first),
            Report::Cleared,
        );
        assert!(said.unwrap().known);
        moved
    };
    b.store.sign_off(&clears_there("agent-c").ctx()).unwrap();
    clears_there("agent-d");
    let cleared_there = || -> i64 {
        let sql = "SELECT count(*) FROM sessions WHERE cleared_in LIKE '%zyrkonflux%'";
        let read = b.store.read(|c| Ok(c.query_row(sql, [], |r| r.get(0))?));
        read.unwrap()
    };
    assert_eq!(cleared_there(), 2);
    // Somebody is still there, so that one stays.
    signs_on("agent-x", &first, None);

    let folders = || -> Vec<(String, Option<String>, String)> {
        let read = b.store.read(|conn| {
            let sql = "SELECT folder, worktree, after FROM sessions JOIN events
                       ON kind = 'session.start' AND after ->> 'session' = sessions.id
                       WHERE folder LIKE '%/work/%' ORDER BY events.id";
            let mut statement = conn.prepare(sql)?;
            let found = statement.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
            Ok(found.collect::<Result<_, _>>()?)
        });
        read.unwrap()
    };
    let before = folders();
    assert_eq!(before.len(), goes.len() + stays.len() + 3);
    trash(&b, TrashKind::Issue, "OTH-1");
    empty(&b, &[(TrashKind::Issue, &"OTH-1")]);
    assert_eq!(folders(), before[goes.len()..]);
    assert_eq!(cleared_there(), 1);
    let lines = b.store.history(None, None, 1000).unwrap();
    let ended = lines.iter().filter(|line| line.what == "session.end");
    let words = "test in a folder whose name was removed";
    let nameless = ended.filter(|line| line.before.as_deref() == Some(words));
    assert_eq!(nameless.count(), goes.len());
    let gone: i64 = b
        .store
        .read(|conn| {
            let sql =
                "SELECT (SELECT count(*) FROM sessions WHERE folder = '' AND worktree IS NULL)
                           * 10 + (SELECT count(*) FROM events WHERE kind = 'session.start'
                               AND after = '{\"removed\":true}')";
            Ok(conn.query_row(sql, [], |r| r.get(0))?)
        })
        .unwrap();
    assert_eq!(gone, 33);
}

/// The history keeps where a file was that somebody took from elsewhere. That can be the
/// folder of another issue, and is called like it.
#[test]
fn where_a_file_was_goes_with_the_issue_that_the_folder_is_called_like() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let gone = b.issue("Find the zyrkonflux");
    let stays = b.issue("Another one");
    let branch = b.store.view_issue(&gone).unwrap().branch_name;
    for (name, folder) in [("a.png", &*branch), ("b.png", "elsewhere")] {
        let (sha, _) = b.store.save_blob(&a.ctx(), name.as_bytes()).unwrap();
        let from = format!("/work/{folder}/{name}");
        let from = Some(&*from);
        b.store
            .attach_from(&a.ctx(), &stays, name, &sha, from)
            .unwrap();
    }
    let said = || -> Vec<Option<String>> {
        let lines = b
            .store
            .history(Some(&stays), None, 100)
            .unwrap()
            .into_iter();
        let lines = lines.filter(|line| line.what == "attachment.add");
        lines.map(|line| line.after).collect()
    };
    let other = Some("b.png (from /work/elsewhere/b.png)".to_owned());
    let its = Some(format!("a.png (from /work/{branch}/a.png)"));
    assert_eq!(said(), [other.clone(), its]);
    trash(&b, TrashKind::Issue, &gone);
    empty(&b, &[(TrashKind::Issue, &gone)]);
    // Who added something and when is still there, and so are both files.
    assert_eq!(said(), [other, None]);
    assert_eq!(b.store.view_issue(&stays).unwrap().attachments.len(), 2);
}

/// The owner was told "for good". An agent can be at work in a folder that is called like the
/// issue, and what it says next is about that folder. So the name stays until that agent has
/// signed off, and goes then, although nobody empties anything any more.
#[test]
fn the_name_of_a_folder_goes_once_its_agent_has_signed_off() {
    let ways = [
        "it signed on there",
        "it signed on there, and nothing stays",
        "its hooks said so",
        "it went elsewhere",
        "its conversation was cleared there",
    ];
    for way in ways {
        let b = Bench::quick();
        let id = b.issue(&format!("Find the {WORD}"));
        let folder = b.store.view_issue(&id).unwrap().branch_name;
        let agent = match way {
            "its hooks said so" => {
                let agent = agent_in(&b, "agent-a", &[]);
                b.store.sign_off(&agent.ctx()).unwrap();
                let started = Report::Started(Start::New);
                let who = nowhere(&agent);
                b.store
                    .report(&who, "test", &place(&b, &folder), started)
                    .unwrap();
                let sql = "SELECT id FROM sessions WHERE ended_at IS NULL";
                let read = b.store.read(|c| Ok(c.query_row(sql, [], |r| r.get(0))?));
                Agent {
                    session: read.unwrap(),
                    ..agent
                }
            }
            "it went elsewhere" => {
                let agent = works_in(&b, "agent-a", &folder, Some(&folder));
                signs_on_in(&b, agent, "elsewhere", None)
            }
            "its conversation was cleared there" => {
                let agent = works_in(&b, "agent-a", "elsewhere", None);
                let there = place(&b, &folder);
                let said = b
                    .store
                    .report(&nowhere(&agent), "test", &there, Report::Cleared);
                assert!(said.unwrap().known);
                agent
            }
            _ => works_in(&b, "agent-a", &folder, Some(&folder)),
        };
        b.store.claim(&agent.ctx(), &id, false, &[]).unwrap();
        let goes = ToTrash {
            kind: TrashKind::Issue,
            id: id.clone(),
            had: Default::default(),
            held_by: b.shown(&id),
        };
        b.store.trash_all(&owner_ctx(), &[goes]).unwrap();
        let heard = written_anew(&b, || ());
        // There is nothing that the owner could still do.
        empty(&b, &[(TrashKind::Issue, &id)]);
        assert!(!b.store.trashed().unwrap().unfinished, "{way}");
        let last_line = || {
            let mut lines = b.store.history(None, None, 1000).unwrap().into_iter();
            let line = lines.find(|line| line.what == "trash.finished");
            line.unwrap().after.unwrap()
        };
        let still = "Nothing of it is left but in the name of a folder where an agent is still \
                     at work";
        assert_eq!(last_line(), still, "{way}");
        let left = left_of(&b, WORD);
        let of_it = |place: &String| place.starts_with("session");
        assert!(
            !left.is_empty() && left.iter().all(of_it),
            "{way}: {left:?}"
        );

        // Only that is looked at from time to time, and it costs nothing.
        let at = newest_event(&b);
        for _ in 0..3 {
            assert!(b.store.has_traces().unwrap(), "{way}");
            assert!(b.store.finish_emptying().unwrap(), "{way}");
        }
        assert_eq!((newest_event(&b), heard.load(Ordering::SeqCst)), (at, 1));
        // Another emptying in between forgets nothing of it.
        let other = b.issue("Another one");
        trash(&b, TrashKind::Issue, &other);
        empty(&b, &[(TrashKind::Issue, &other)]);
        assert_eq!(left_of(&b, WORD), left, "{way}");

        // A file that stays has nothing to do with it.
        if way == "it signed on there" {
            let other = b.issue("One more");
            let file = attach(&b, &owner_ctx(), &other, "a.csv", b"Stays");
            b.store.save_blob(&owner_ctx(), &b"Stays"[..]).unwrap();
            trash(&b, TrashKind::File, file);
            let one = shown(&b.store, &these(&[(TrashKind::File, &file)]));
            assert!(!b.store.empty_trash(&owner_ctx(), &one).unwrap().finished);
            b.store.sign_off(&agent.ctx()).unwrap();
            assert!(!b.store.finish_emptying().unwrap());
            assert_eq!((left_of(&b, WORD), has_the_word(&b)), (vec![], false));
            continue;
        }
        b.store.sign_off(&agent.ctx()).unwrap();
        // It goes from the files as well, and that waits as always.
        let reader = reads_on(&b);
        assert!(!b.store.finish_emptying().unwrap(), "{way}");
        assert_eq!(left_of(&b, WORD), [""; 0], "{way}");
        assert!(b.store.trashed().unwrap().unfinished, "{way}");
        drop(reader);
        assert!(b.store.finish_emptying().unwrap(), "{way}");
        assert!(!has_the_word(&b), "{way}");
        assert!(!b.store.has_traces().unwrap(), "{way}");
        assert_eq!(last_line(), "Nothing of it is left", "{way}");
        let mut lines = b.store.history(None, None, 1000).unwrap().into_iter();
        let ended = lines.find(|line| line.what == "session.end").unwrap();
        let nameless = "test in a folder whose name was removed";
        assert_eq!(ended.before.as_deref(), Some(nameless), "{way}");
    }
}

/// Several agents can be at work in folders that are called like the issue. The history says
/// once that such a name is left, and once more when the last of them has gone. When one of
/// them leaves before that, nothing is different for the owner, so nothing is said again.
#[test]
fn the_history_says_once_that_agents_are_still_at_work_in_such_folders() {
    let b = Bench::quick();
    let id = b.issue(&format!("Find the {WORD}"));
    let folder = b.store.view_issue(&id).unwrap().branch_name;
    let [a, c, d, e] = ["agent-a", "agent-c", "agent-d", "agent-e"].map(|name| {
        let there = format!("{name}/{folder}");
        works_in(&b, name, &there, Some(&there))
    });
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let goes = ToTrash {
        kind: TrashKind::Issue,
        id: id.clone(),
        had: Default::default(),
        held_by: b.shown(&id),
    };
    b.store.trash_all(&owner_ctx(), &[goes]).unwrap();
    empty(&b, &[(TrashKind::Issue, &id)]);
    let said = || {
        let lines = b.store.history(None, None, 1000).unwrap().into_iter();
        let about_it = lines.filter(|line| line.what == "trash.finished");
        let mut said: Vec<String> = about_it.filter_map(|line| line.after).collect();
        said.reverse();
        said
    };
    let still = "Nothing of it is left but in the name of a folder where an agent is still at \
                 work";
    assert_eq!(said(), [still]);
    let unfinished = || b.store.trashed().unwrap().unfinished;
    let of_whom = || {
        let sql = "SELECT count(*) FROM sessions WHERE instr(lower(folder), ?1)";
        let read = b
            .store
            .read(|c| Ok(c.query_row(sql, [WORD], |r| r.get(0))?));
        read.unwrap()
    };
    assert_eq!((of_whom(), unfinished()), (4, false));

    // One of them leaves, then another, and one more before that is cleared away. Their folders
    // go from the rows and from the files, as always. The owner was told what is so, and it
    // still is.
    for (leaves, left) in [(&a, 3), (&c, 2), (&d, 1)] {
        b.store.sign_off(&leaves.ctx()).unwrap();
        let at = newest_event(&b);
        let reader = reads_on(&b);
        assert!(!b.store.finish_emptying().unwrap());
        assert_eq!((of_whom(), unfinished()), (left, false));
        if left == 3 {
            drop(reader);
            assert!(b.store.finish_emptying().unwrap());
            assert!(b.store.finish_emptying().unwrap());
        }
        assert_eq!((said(), newest_event(&b)), (vec![still.to_owned()], at));
        assert_eq!((unfinished(), b.store.has_traces().unwrap()), (false, true));
    }
    assert!(b.store.finish_emptying().unwrap());
    assert_eq!(said(), [still]);

    // Something else that is removed meanwhile is an emptying of its own, with its own line.
    let other = b.issue("Another one");
    trash(&b, TrashKind::Issue, &other);
    empty(&b, &[(TrashKind::Issue, &other)]);
    assert_eq!((said(), unfinished()), (vec![still.to_owned(); 2], false));

    // The last one leaves. Now there is something to finish, and something to say.
    b.store.sign_off(&e.ctx()).unwrap();
    let reader = reads_on(&b);
    assert!(!b.store.finish_emptying().unwrap());
    assert_eq!((of_whom(), unfinished()), (0, true));
    drop(reader);
    assert!(b.store.finish_emptying().unwrap());
    assert_eq!(said(), [still, still, "Nothing of it is left"]);
    assert!(!has_the_word(&b));
    assert_eq!(
        (unfinished(), b.store.has_traces().unwrap()),
        (false, false)
    );
}

// ---- Names that have to be the only one ----

/// What is removed gives its name away, one row after the other. Somebody can have called one
/// thing by the number of another: a status "11" beside the one with the number 11. Neither on
/// the way nor in the end may a new name meet one that is there.
#[test]
fn whatever_is_called_by_the_number_of_another_can_be_removed() {
    // Things of one kind, by their numbers, and how each gets the name that it is called by.
    type Rename<'a> = &'a dyn Fn(&Bench, i64, &str);
    let renamed = |what: fn(i64) -> What| {
        move |b: &Bench, id: i64, to: &str| {
            let was = match what(id) {
                What::Status(_) => {
                    let teams = basics(b).teams.into_iter();
                    let mut all = teams.flat_map(|team| team.statuses);
                    all.find(|status| status.id == id).unwrap().name
                }
                _ => format!("Number {id}"),
            };
            change_it(b, what(id), Field::Name, json!(was), json!(to)).unwrap();
        }
    };
    let (status, label, project) = (
        renamed(What::Status),
        renamed(What::Label),
        renamed(What::Project),
    );
    let label_of = |b: &Bench, team: &str, group: Option<&str>, name: &str| {
        let new = NewLabel {
            team: Some(team.into()),
            group: group.map(Into::into),
            name: name.into(),
            color: None,
        };
        b.store.add_label_to_team(&owner_ctx(), new)
    };
    let project_of = |b: &Bench, name: &str| {
        let mut new = new_project(name);
        new.team = "OTH".into();
        b.store.add_project(&owner_ctx(), new).unwrap()
    };
    let name_of = |b: &Bench, table: &str, id: i64| -> String {
        let sql = format!("SELECT name FROM {table} WHERE id = ?1");
        let read = b.store.read(|c| Ok(c.query_row(&sql, [id], |r| r.get(0))?));
        read.unwrap()
    };
    // Once with the team that they are in, and once by themselves, as far as they can go so.
    for with_the_team in [true, false] {
        for (kind, table, rename) in [
            (TrashKind::Team, "statuses", &status as Rename),
            (TrashKind::Label, "labels", &label),
            (TrashKind::Project, "projects", &project),
        ] {
            if kind == TrashKind::Team && !with_the_team {
                continue;
            }
            let b = Bench::quick();
            b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
            let ids: Vec<i64> = match kind {
                TrashKind::Team => {
                    let teams = basics(&b).teams;
                    let team = teams.into_iter().find(|team| team.prefix == "OTH");
                    let all = team.unwrap().statuses.into_iter();
                    all.map(|status| status.id).collect()
                }
                TrashKind::Label => (1..=3)
                    .map(|n| {
                        let name = format!("Number {n}");
                        let id = label_of(&b, "OTH", Some("7"), &name).unwrap();
                        assert_eq!(id, n);
                        id
                    })
                    .collect(),
                _ => (1..=3)
                    .map(|n| {
                        let id = project_of(&b, &format!("Number {n}"));
                        assert_eq!(id, n);
                        id
                    })
                    .collect(),
            };
            // The first by the number of the last, and all others by that of the one before.
            let last = ids.last().unwrap();
            let before = [last].into_iter().chain(&ids);
            for (id, other) in ids.iter().zip(before) {
                rename(&b, *id, &other.to_string());
            }
            let goes: Vec<(TrashKind, &dyn ToString)> = if with_the_team {
                vec![(TrashKind::Team, &"OTH")]
            } else {
                ids.iter().map(|id| (kind, id as &dyn ToString)).collect()
            };
            for (kind, id) in &goes {
                trash(&b, *kind, id.to_string());
            }
            empty(&b, &goes);
            // By now each has a name that nobody can give: a name has something in it that can
            // be read, and no space before that.
            for id in &ids {
                let name = name_of(&b, table, *id);
                assert!(
                    name.is_empty() || name == format!(" {id}"),
                    "{table}: {name:?}"
                );
            }
            if !with_the_team {
                // And whoever wants one of the old names can have it.
                for id in &ids {
                    match kind {
                        TrashKind::Label => {
                            let new = label_of(&b, "OTH", Some("7"), &id.to_string());
                            assert!(new.is_ok(), "{new:?}");
                        }
                        _ => assert!(project_of(&b, &id.to_string()) > *last),
                    }
                }
            }
        }
    }

    // A team by the number of another. Its prefix stays taken for good, and its name doesn't.
    let b = Bench::quick();
    for (prefix, name) in [("AAA", "3"), ("BBB", "2")] {
        b.store.add_team(&owner_ctx(), prefix, name).unwrap();
    }
    let both: [(TrashKind, &dyn ToString); 2] =
        [(TrashKind::Team, &"AAA"), (TrashKind::Team, &"BBB")];
    both.iter()
        .for_each(|(_, team)| trash(&b, TrashKind::Team, team.to_string()));
    empty(&b, &both);
    b.store.add_team(&owner_ctx(), "CCC", "3").unwrap();
}

// ---- Files ----

/// An agent has sent a file and is about to attach it. The owner removes one with the same
/// content in between.
#[test]
fn a_file_that_was_just_sent_stays_when_the_same_one_is_removed() {
    let b = Bench::quick();
    let (one, two) = (b.issue("One"), b.issue("Two"));
    let removed = attach(&b, &owner_ctx(), &one, "a.csv", b"The same");
    trash(&b, TrashKind::File, removed);
    let (sha, _) = b.store.save_blob(&owner_ctx(), &b"The same"[..]).unwrap();
    // What is in it is still there, so it isn't gone yet.
    let removes = |file: i64| {
        let one = shown(&b.store, &these(&[(TrashKind::File, &file)]));
        assert!(!b.store.empty_trash(&owner_ctx(), &one).unwrap().finished);
    };
    removes(removed);
    let stay = b.store.trashed().unwrap().files_that_stay;
    assert_eq!((stay.sent_again, stay.maybe_of_a_newer_copy), (1, 0));
    b.store.attach(&owner_ctx(), &two, "b.csv", &sha).unwrap();
    assert!(b.store.finish_emptying().unwrap());
    // It is attached now, so it is no longer one that was only sent.
    b.clock.advance(3 * DAY);
    b.store.forget_unattached().unwrap();
    assert_eq!(files(b.dir.path()), ["The same"]);

    // The other way round it goes a day later, although nobody empties anything then.
    let removed = attach(&b, &owner_ctx(), &one, "c.csv", b"Another");
    trash(&b, TrashKind::File, removed);
    b.store.save_blob(&owner_ctx(), &b"Another"[..]).unwrap();
    removes(removed);
    b.clock.advance(DAY - 1);
    b.store.forget_unattached().unwrap();
    assert_eq!(files(b.dir.path()), ["Another", "The same"]);
    assert!(!b.store.finish_emptying().unwrap());
    b.clock.advance(1);
    b.store.forget_unattached().unwrap();
    assert_eq!(files(b.dir.path()), ["The same"]);
    assert!(b.store.finish_emptying().unwrap());
}

#[test]
fn when_a_resend_expires_its_old_damaged_copy_goes_too() {
    let b = Bench::quick();
    let id = b.issue("One");
    let file = attach(&b, &owner_ctx(), &id, "gone.txt", b"right");
    let sha = file_of(&b, file);
    let live = b.store.blob_path(&sha).unwrap();
    b.store.back_up().unwrap();
    fs::write(&live, "bad").unwrap();
    b.store.back_up().unwrap();
    let aside = b.dir.path().join("files/damaged");
    // Only the damaged copy is there when emptying lists what has to go.
    fs::remove_file(&live).unwrap();
    trash(&b, TrashKind::File, file);
    let one = shown(&b.store, &these(&[(TrashKind::File, &file)]));
    let send_again = || {
        b.store.save_blob(&owner_ctx(), &b"right"[..]).unwrap();
        true
    };
    let asked = nonlinear_wire::EmptyTrash::These(one);
    let emptied = b
        .store
        .empty_trash_with(&owner_ctx(), &asked, send_again)
        .unwrap();
    assert!(emptied.finished);
    b.clock.advance(DAY - 1);
    b.store.forget_unattached().unwrap();
    assert!(live.exists());
    assert_eq!(fs::read_dir(&aside).unwrap().count(), 1);
    b.clock.advance(1);
    // If the old copy can't go yet, the next clearing must still know about it.
    fs::set_permissions(&aside, Permissions::from_mode(0o500)).unwrap();
    assert!(b.store.forget_unattached().is_err());
    fs::set_permissions(&aside, Permissions::from_mode(0o700)).unwrap();
    b.store.forget_unattached().unwrap();
    assert!(!live.exists());
    assert_eq!(fs::read_dir(&aside).unwrap().count(), 0);
}

/// One can stay for good. Nothing else of what was removed is remembered for as long, and no
/// change takes longer because of it.
#[test]
fn a_file_that_stays_costs_nothing_but_a_look() {
    let b = Bench::quick();
    let remove = |ctx: &Ctx, title: &str, all: &[&str]| {
        let id = b.issue(title);
        for words in all {
            attach(&b, &owner_ctx(), &id, "a.csv", words.as_bytes());
        }
        // Somebody sends this one again, and hasn't attached it yet.
        let (stays, _) = b.store.save_blob(&owner_ctx(), &b"Stays"[..]).unwrap();
        trash(&b, TrashKind::Issue, &id);
        let one = shown(&b.store, &these(&[(TrashKind::Issue, &id)]));
        let emptied = b.store.empty_trash(ctx, &one).unwrap();
        assert!(!emptied.finished);
        (one, stays)
    };
    // While it does, SQLite writes over whatever goes with any change.
    let overwrites = || {
        let pragma = |conn: &mut Connection| {
            Ok(conn.query_row("PRAGMA secure_delete", [], |r| r.get::<_, i64>(0))?)
        };
        b.store.with_writer(pragma).unwrap()
    };
    let noted = || -> Vec<String> {
        let sql = "SELECT file.key FROM settings, json_each(settings.value, '$.files') file
                   WHERE settings.key = 'emptying'";
        let read = b.store.read(|conn| {
            let mut statement = conn.prepare(sql)?;
            let found = statement.query_map([], |r| r.get(0))?;
            Ok(found.collect::<Result<_, _>>()?)
        });
        read.unwrap()
    };
    let request = Ctx {
        request_id: Some(Uuid::new_v4()),
        ..owner_ctx()
    };
    let (first, stays) = remove(&request, "One", &["1", "2", "Stays"]);
    assert_eq!((overwrites(), noted()), (0, vec![stays.clone()]));
    remove(&owner_ctx(), "Two", &["3"]);
    assert_eq!((overwrites(), noted()), (0, vec![stays.clone()]));
    // Nothing goes with either of these: nobody chose anything, or it was done before.
    b.store.empty_trash(&owner_ctx(), &[]).unwrap();
    assert_eq!(overwrites(), 0);
    let again = b.store.empty_trash(&request, &first).unwrap();
    assert_eq!((again.removed, overwrites()), (1, 0));

    // Once it goes too, the history says how many there were.
    b.clock.advance(2 * DAY);
    b.store.forget_unattached().unwrap();
    assert!(b.store.finish_emptying().unwrap());
    let sql = "SELECT after ->> 'files' FROM events WHERE kind = 'trash.finished'";
    let files: i64 = b
        .store
        .read(|conn| Ok(conn.query_row(sql, [], |r| r.get(0))?))
        .unwrap();
    assert_eq!((files, noted()), (4, vec![]));
}

/// Backups and older copies of the database keep the words for as long as they are there.
#[test]
fn the_history_says_whether_backups_still_have_what_was_removed() {
    let b = Bench::quick();
    let removes = |title: &str, meanwhile: &dyn Fn()| {
        let id = b.issue(title);
        trash(&b, TrashKind::Issue, &id);
        let one = shown(&b.store, &these(&[(TrashKind::Issue, &id)]));
        let reader = reads_on(&b);
        assert!(!b.store.empty_trash(&owner_ctx(), &one).unwrap().finished);
        b.clock.advance(1000);
        meanwhile();
        drop(reader);
        assert!(b.store.finish_emptying().unwrap());
        let lines = b.store.history(None, None, 10).unwrap();
        let line = lines.into_iter().find(|line| line.what == "trash.finished");
        line.unwrap().after.unwrap()
    };
    let nothing = "Nothing of it is left";
    assert_eq!(removes("One", &|| ()), nothing);
    // One that is made after that has nothing of it.
    let back_up = || drop(b.store.back_up().unwrap());
    assert_eq!(removes("Two", &back_up), nothing);
    // The next one was there when that backup was made.
    let backed_up = "Nothing of it is left but in backups";
    assert_eq!(removes("Three", &|| ()), backed_up);

    fs::remove_dir_all(b.dir.path().join("backups")).unwrap();
    assert_eq!(removes("Four", &|| ()), nothing);
    fs::write(b.dir.path().join("before-upgrade-1.db"), "").unwrap();
    assert_eq!(removes("Five", &|| ()), backed_up);
}

/// The folder was copied by something that gives each file a new time, while an emptying
/// waited. Or a newer copy of the data has the same file, and its database isn't here just now.
/// Nobody can tell those two apart, so it stays, and the owner is told why.
#[test]
fn a_file_with_another_time_stays_and_that_is_said() {
    let b = Bench::quick();
    let id = b.issue(WORD);
    let file = attach(&b, &owner_ctx(), &id, "a.csv", b"The file");
    let path = b.store.blob_path(&file_of(&b, file)).unwrap();
    let folder = path.parent().unwrap();
    let lock = |mode| fs::set_permissions(folder, Permissions::from_mode(mode)).unwrap();
    trash(&b, TrashKind::Issue, &id);
    let one = shown(&b.store, &these(&[(TrashKind::Issue, &id)]));
    let nothing = FilesThatStay::default();
    let stays = |store: &Store| {
        let trash = store.trashed().unwrap();
        assert!(trash.unfinished);
        trash.files_that_stay
    };
    lock(0o500);
    assert!(!b.store.empty_trash(&owner_ctx(), &one).unwrap().finished);
    // This one goes as soon as it can, and a notice tells of it.
    assert_eq!(stays(&b.store), nothing);
    lock(0o700);
    let copied = File::options().write(true).open(&path).unwrap();
    copied.set_modified(SystemTime::UNIX_EPOCH).unwrap();

    // From here on only the files are looked at, however often. The words are gone.
    let maybe_newer = FilesThatStay {
        maybe_of_a_newer_copy: 1,
        ..nothing
    };
    let looks_at_the_file_only = |store: &Store, clock: &TestClock| {
        let heard = heard_by_the_writer(store);
        for _ in 0..3 {
            clock.advance(DAY);
            store.forget_unattached().unwrap();
            assert!(!store.finish_emptying().unwrap());
        }
        assert_eq!(stays(store), maybe_newer);
        assert_eq!(files(store.dir()), ["The file"]);
        let heard = heard.lock().unwrap();
        let long = ["VACUUM", "wal_checkpoint", "secure_delete"];
        let long = |sql: &&String| long.iter().any(|word| sql.contains(word));
        assert_eq!(heard.iter().filter(long).count(), 0, "{heard:?}");
    };
    looks_at_the_file_only(&b.store, &b.clock);
    assert!(!has_the_word(&b));
    let Bench {
        store, dir, clock, ..
    } = b;
    drop(store);
    // At the next start too.
    let store = open(dir.path());
    looks_at_the_file_only(&store, &clock);

    // Something else is removed. That is done from the beginning, and the file still stays.
    let mut new = new_issue("Another");
    new.team = Some("TST".into());
    let id = store.create_issue(&owner_ctx(), new, true).unwrap();
    store.trash(&owner_ctx(), TrashKind::Issue, &id).unwrap();
    let one = shown(&store, &these(&[(TrashKind::Issue, &id)]));
    let heard = heard_by_the_writer(&store);
    assert!(!store.empty_trash(&owner_ctx(), &one).unwrap().finished);
    let anew = heard
        .lock()
        .unwrap()
        .iter()
        .filter(|sql| *sql == "VACUUM")
        .count();
    assert_eq!((anew, stays(&store)), (1, maybe_newer));

    // Whoever takes it away by hand, or attaches it, has all of it finished.
    fs::remove_file(&path).unwrap();
    assert!(store.finish_emptying().unwrap());
    let trash = store.trashed().unwrap();
    assert_eq!((trash.unfinished, trash.files_that_stay), (false, nothing));
}

/// What the writer is asked from now on.
fn heard_by_the_writer(store: &Store) -> Arc<Mutex<Vec<String>>> {
    let heard = Arc::new(Mutex::new(Vec::new()));
    let list = Arc::clone(&heard);
    let listen = move |event: TraceEvent<'_>| {
        if let TraceEvent::Stmt(statement, _) = event {
            list.lock().unwrap().push(statement.sql().into_owned());
        }
    };
    store
        .with_writer(|c| Ok(c.trace_v2(TraceEventCodes::SQLITE_TRACE_STMT, Some(listen))?))
        .unwrap();
    heard
}

/// An agent sends its log again and attaches it under the same name. It is the newest version
/// already, so nothing changes, but it isn't one that was only sent.
#[test]
fn a_file_that_is_attached_twice_goes_with_its_issue() {
    let b = Bench::quick();
    let id = b.issue("One");
    let first = attach(&b, &owner_ctx(), &id, "a.txt", b"The log");
    let again = attach(&b, &owner_ctx(), &id, "a.txt", b"The log");
    assert_eq!(first, again);
    trash(&b, TrashKind::Issue, &id);
    empty(&b, &[(TrashKind::Issue, &id)]);
    assert_eq!(files(b.dir.path()), [""; 0]);

    // Somebody asks again for what was done long ago. That says nothing about a file that
    // was sent since.
    let (id, ctx) = (b.issue("Two"), owner_ctx());
    let (sha, _) = b.store.save_blob(&ctx, &b"The log"[..]).unwrap();
    b.store.attach(&ctx, &id, "a.txt", &sha).unwrap();
    trash(&b, TrashKind::Issue, &id);
    empty(&b, &[(TrashKind::Issue, &id)]);
    b.store.save_blob(&owner_ctx(), &b"The log"[..]).unwrap();
    let _ = b.store.attach(&ctx, &id, "a.txt", &sha);
    b.clock.advance(DAY);
    b.store.forget_unattached().unwrap();
    assert_eq!(files(b.dir.path()), [""; 0]);
}

/// Whoever can't attach it has sent it already, and nothing shows it anywhere.
#[test]
fn a_file_that_couldnt_be_attached_goes_a_day_later() {
    let b = Bench::quick();
    let id = b.issue("One");
    trash(&b, TrashKind::Issue, &id);
    let send = |words: &str| {
        let (sha, _) = b.store.save_blob(&owner_ctx(), words.as_bytes()).unwrap();
        b.store
            .attach(&owner_ctx(), &id, "a.csv", &sha)
            .unwrap_err();
        b.store.blob_path(&sha).unwrap()
    };
    // Somebody takes this one out of the folder, so the next one is another file.
    fs::remove_file(send("One")).unwrap();
    send("One");
    send("Two");
    b.clock.advance(DAY / 2);
    // Sent once more, it has a new day.
    send("Two");
    send("Three");
    let again = b.issue("Another");
    b.clock.advance(DAY / 2);
    assert_eq!(files(b.dir.path()), ["One", "Three", "Two"]);
    b.store.forget_unattached().unwrap();
    assert_eq!(files(b.dir.path()), ["Three", "Two"]);
    attach(&b, &owner_ctx(), &again, "b.csv", b"Two");
    b.clock.advance(DAY);
    b.store.forget_unattached().unwrap();
    assert_eq!(files(b.dir.path()), ["Two"]);
    let left: i64 = b
        .store
        .read(|conn| Ok(conn.query_row("SELECT count(*) FROM sent_files", [], |r| r.get(0))?))
        .unwrap();
    assert_eq!(left, 0);
}

/// Somebody writes a new issue, puts a file on it, and files it weeks later.
#[test]
fn a_file_that_a_draft_names_stays_until_the_draft_goes() {
    let b = Bench::quick();
    let send = |words: &str| b.store.save_blob(&owner_ctx(), words.as_bytes()).unwrap().0;
    let (named, _) = (send("Named"), send("Not named"));
    let key = "draft.new-1.picks";
    let text = format!("file {named} a.csv\nteam TST");
    let draft = json!({ "from": "", "text": text });
    b.store
        .set_draft(&owner_ctx(), key, None, draft, None)
        .unwrap();
    // A choice of the owner's is no draft, whatever it says.
    let other = send("In a choice");
    b.store
        .set_pref(&owner_ctx(), "view.team-1", json!(other))
        .unwrap();
    b.clock.advance(30 * DAY);
    b.store.forget_unattached().unwrap();
    assert_eq!(files(b.dir.path()), ["Named"]);

    // The same if something with the same content is removed for good meanwhile.
    let id = b.issue("One");
    let removed = attach(&b, &owner_ctx(), &id, "b.csv", b"Named");
    trash(&b, TrashKind::File, removed);
    empty(&b, &[(TrashKind::File, &removed)]);
    assert_eq!(files(b.dir.path()), ["Named"]);

    b.store
        .set_draft(&owner_ctx(), key, Some(&text), Value::Null, None)
        .unwrap();
    // Nobody sends it again. The emptying has left a note about it, or it would stay for good.
    b.clock.advance(DAY);
    b.store.forget_unattached().unwrap();
    assert_eq!(files(b.dir.path()), [""; 0]);
}

/// The text beside the copies from before a start tells people to put an older database back,
/// and maybe the newer one again. The older one knows nothing of what was attached since.
#[test]
fn an_older_database_takes_no_file_of_the_newer_one() {
    let b = Bench::quick();
    let (id, goes) = (b.issue("One"), b.issue("Goes"));
    // Half of an emptying is in the older one too, with a file that comes back later.
    attach(&b, &owner_ctx(), &goes, "a.csv", b"Sent once more");
    trash(&b, TrashKind::Issue, &goes);
    b.store.save_blob(&owner_ctx(), &b"Sent twice"[..]).unwrap();
    let reader = reads_on(&b);
    let these = shown(&b.store, &these(&[(TrashKind::Issue, &goes)]));
    let held_up = b.store.empty_trash(&owner_ctx(), &these).unwrap();
    assert!(!held_up.finished);
    drop(reader);
    b.store.fold_in_the_log().unwrap();
    let database = b.dir.path().join("nonlinear.db");
    let older = fs::read(&database).unwrap();

    b.store.finish_emptying().unwrap();
    for (name, words) in [
        ("a.csv", "Sent once more"),
        ("b.csv", "Sent twice"),
        ("c.csv", "New"),
    ] {
        attach(&b, &owner_ctx(), &id, name, words.as_bytes());
    }
    let all = files(b.dir.path());
    assert_eq!(all, ["New", "Sent once more", "Sent twice"]);
    let Bench { store, dir, .. } = b;
    store.fold_in_the_log().unwrap();
    drop(store);
    let newer = fs::read(&database).unwrap();
    let put = |bytes: &[u8]| {
        for beside in ["nonlinear.db-wal", "nonlinear.db-shm"] {
            let _ = fs::remove_file(dir.path().join(beside));
        }
        fs::write(&database, bytes).unwrap();
    };

    // The owner goes back to the older one, works with it for days, and empties the trash.
    put(&older);
    let clock = Arc::new(TestClock::new());
    let store = Store::open(Home::open(dir.path()).unwrap(), clock.clone()).unwrap();
    store.start_worked().unwrap();
    store.trash(&owner_ctx(), TrashKind::Issue, &id).unwrap();
    let one = [TrashId {
        kind: TrashKind::Issue,
        id: id.clone(),
    }];
    let one = shown(&store, &one);
    // The one that was to go stays too. It is another file by now, and the owner is told so.
    assert!(!store.empty_trash(&owner_ctx(), &one).unwrap().finished);
    for _ in 0..3 {
        clock.advance(DAY);
        store.forget_unattached().unwrap();
        assert!(!store.finish_emptying().unwrap());
    }
    let stay = store.trashed().unwrap().files_that_stay;
    assert_eq!((stay.sent_again, stay.maybe_of_a_newer_copy), (0, 1));
    store.fold_in_the_log().unwrap();
    drop(store);
    assert_eq!(files(dir.path()), all);
    put(&newer);
    let store = open(dir.path());
    for file in store.view_issue(&id).unwrap().attachments {
        let sha = store.attached_file(file.id, None).unwrap().sha;
        store.blob_path(&sha).unwrap();
    }
}

fn file_of(b: &Bench, attachment: i64) -> String {
    let sql = "SELECT sha FROM attachment_versions WHERE attachment_id = ?1";
    let sha = b
        .store
        .read(|conn| Ok(conn.query_row(sql, [attachment], |r| r.get(0))?));
    sha.unwrap()
}

fn modified(path: &Path) -> SystemTime {
    fs::metadata(path).unwrap().modified().unwrap()
}

/// Cut off before the files went. By the next start the folder is on another disk, where each
/// file is another one, but as old as it was.
#[test]
fn an_emptying_that_was_cut_off_finds_its_files_on_another_disk() {
    let b = Bench::quick();
    let id = b.issue("One");
    let file = attach(&b, &owner_ctx(), &id, "a.csv", b"These words");
    trash(&b, TrashKind::Issue, &id);
    let at = b.store.blob_path(&file_of(&b, file)).unwrap();
    let (words, written) = (fs::read(&at).unwrap(), modified(&at));
    let place = at.strip_prefix(b.store.dir()).unwrap().to_owned();
    let reader = reads_on(&b);
    let one = shown(&b.store, &these(&[(TrashKind::Issue, &id)]));
    assert!(!b.store.empty_trash(&owner_ctx(), &one).unwrap().finished);
    drop(reader);
    let Bench { store, dir, .. } = b;
    drop(store);
    let elsewhere = TempDir::new().unwrap();
    copy_folder(dir.path(), elsewhere.path());
    let copy = elsewhere.path().join(place);
    fs::write(&copy, words).unwrap();
    let copied = File::options().write(true).open(&copy).unwrap();
    copied.set_modified(written).unwrap();
    let store = open(elsewhere.path());
    assert!(store.finish_emptying().unwrap());
    assert_eq!(files(elsewhere.path()), [""; 0]);
}

/// The rest goes all the same: the other files, and the words in the database.
#[test]
fn a_file_that_cant_be_removed_holds_nothing_else_up() {
    let b = Bench::quick();
    let id = b.issue(WORD);
    let all = ["1", "2", "3", "4"].map(|n| {
        let file = attach(&b, &owner_ctx(), &id, &format!("{n}.csv"), n.as_bytes());
        b.store.blob_path(&file_of(&b, file)).unwrap()
    });
    // Each is in a folder of its own.
    let folder = all[1].parent().unwrap();
    let lock = |mode| fs::set_permissions(folder, Permissions::from_mode(mode)).unwrap();
    trash(&b, TrashKind::Issue, &id);
    let one = shown(&b.store, &these(&[(TrashKind::Issue, &id)]));
    let heard = written_anew(&b, || ());
    lock(0o500);
    let emptied = b.store.empty_trash(&owner_ctx(), &one).unwrap();
    assert_eq!((emptied.removed, emptied.finished), (1, false));
    assert_eq!(files(b.dir.path()), ["2"]);
    b.store.fold_in_the_log().unwrap();
    let raw = fs::read(b.dir.path().join("nonlinear.db")).unwrap();
    let raw = raw.to_ascii_lowercase();
    assert!(!raw.windows(WORD.len()).any(|it| it == WORD.as_bytes()));
    // Only the file is tried again. The rest is done, and it takes long.
    for _ in 0..3 {
        let e = b.store.finish_emptying().unwrap_err();
        assert!(matches!(e, CoreError::Internal(_)), "{e}");
    }
    assert!(b.store.trashed().unwrap().unfinished);
    lock(0o700);
    assert!(b.store.finish_emptying().unwrap());
    assert_eq!(files(b.dir.path()), [""; 0]);
    assert_eq!(heard.load(Ordering::SeqCst), 1);
}

/// Counts how often the store begins to write its database anew. `then` is called each time.
fn written_anew(b: &Bench, then: impl Fn() + Send + 'static) -> Arc<AtomicUsize> {
    let heard = Arc::new(AtomicUsize::new(0));
    let count = Arc::clone(&heard);
    let listen = move |event: TraceEvent<'_>| {
        if let TraceEvent::Stmt(statement, _) = event
            && statement.sql() == "VACUUM"
        {
            count.fetch_add(1, Ordering::SeqCst);
            then();
        }
    };
    b.store
        .with_writer(|c| Ok(c.trace_v2(TraceEventCodes::SQLITE_TRACE_STMT, Some(listen))?))
        .unwrap();
    heard
}

/// How large the log is.
fn log_of(b: &Bench) -> u64 {
    let log = b.dir.path().join("nonlinear.db-wal");
    fs::metadata(log).map_or(0, |log| log.len())
}

/// Whether the word is still in the database or its log.
fn has_the_word(b: &Bench) -> bool {
    ["nonlinear.db", "nonlinear.db-wal"].iter().any(|name| {
        let raw = fs::read(b.dir.path().join(name)).unwrap_or_default();
        let raw = raw.to_ascii_lowercase();
        raw.windows(WORD.len()).any(|it| it == WORD.as_bytes())
    })
}

/// Stops the store and opens it again. This much of the disk has to stay free.
fn again(b: Bench, keep_free: u64) -> Bench {
    let Bench { store, clock, dir } = b;
    drop(store);
    let limits = Limits {
        keep_free,
        ..Limits::default()
    };
    let home = Home::open(dir.path()).unwrap();
    let store = Store::open_with_limits(home, clock.clone(), limits).unwrap();
    store.start_worked().unwrap();
    Bench { store, clock, dir }
}

/// It takes more than twice as much as the database has. Other programs would find the disk
/// full on the way.
#[test]
fn without_enough_room_nothing_is_begun() {
    let b = Bench::quick();
    let id = b.issue(WORD);
    trash(&b, TrashKind::Issue, &id);
    // No disk has as much as this.
    let b = again(b, 3_000_000_000_000_000);
    let heard = written_anew(&b, || ());
    let one = shown(&b.store, &these(&[(TrashKind::Issue, &id)]));
    let emptied = b.store.empty_trash(&owner_ctx(), &one).unwrap();
    assert_eq!((emptied.removed, emptied.finished), (1, false));
    let e = b.store.finish_emptying().unwrap_err().to_string();
    let needs = "To write its database anew, Nonlinear needs about 4000 TB of free space on the \
                 disk with Nonlinear's data folder, and there is only ";
    assert!(e.starts_with(needs), "{e}");
    assert_eq!((heard.load(Ordering::SeqCst), log_of(&b)), (0, 0));
    assert!(b.store.has_traces().unwrap());

    b.store.tell_trouble(Trouble::Emptying, true).unwrap();
    let told = b.store.open_asks().unwrap().remove(0);
    assert_eq!(
        told.question,
        "What you removed from the trash is gone for everybody, but Nonlinear couldn't clear \
         away all traces of it on the disk yet. Free up space on the disk with Nonlinear's data \
         folder, until about 4000 TB there is free. Nonlinear retries automatically at least once \
         an hour."
    );

    let b = again(b, 0);
    assert!(b.store.finish_emptying().unwrap());
    assert!(!b.store.has_traces().unwrap() && !has_the_word(&b));
}

/// Set when a test runs itself again, in a process where no file may get as large as the log
/// would have to be. As on a full disk, most of it is written by then.
const SMALL_FILES: &str = "NONLINEAR_TEST_SMALL_FILES";
const SMALL_FILES_LIMIT: &str = "NONLINEAR_TEST_SMALL_FILES_LIMIT";

#[test]
fn an_attempt_that_fails_on_the_way_leaves_nothing_large_behind() {
    if let Some(folder) = env::var_os(SMALL_FILES) {
        let limit: u64 = env::var(SMALL_FILES_LIMIT).unwrap().parse().unwrap();
        let current = rustix::process::getrlimit(rustix::process::Resource::Fsize);
        rustix::process::setrlimit(
            rustix::process::Resource::Fsize,
            rustix::process::Rlimit {
                current: Some(limit),
                maximum: current.maximum,
            },
        )
        .unwrap();
        return fails_on_the_way(Path::new(&folder));
    }
    let b = Bench::quick();
    // Written anew once, so that nothing in it is free.
    let ids = [WORD; 3].map(|title| b.issue(title));
    ids.iter().for_each(|id| trash(&b, TrashKind::Issue, id));
    empty(&b, &[(TrashKind::Issue, &ids[0])]);
    b.store.fold_in_the_log().unwrap();
    let Bench { store, dir, .. } = b;
    drop(store);
    // The new database itself fits. In the log each page of it has a few bytes more.
    // Set in bytes via setrlimit in the child because `ulimit -f` block sizes differ across shells.
    let size = fs::metadata(dir.path().join("nonlinear.db")).unwrap().len();
    let limit = (size / 1024 + 1) * 1024;
    let run = Command::new("/bin/sh")
        .args(["-c", "trap '' XFSZ; exec \"$@\"", "sh"])
        .arg(env::current_exe().unwrap())
        .args([
            "--exact",
            "an_attempt_that_fails_on_the_way_leaves_nothing_large_behind",
        ])
        .env(SMALL_FILES, dir.path())
        .env(SMALL_FILES_LIMIT, limit.to_string())
        .output()
        .unwrap();
    let said = String::from_utf8_lossy(&run.stdout);
    assert!(run.status.success(), "{said}");

    // Nothing is lost, and with more room it is done.
    let store = open(dir.path());
    assert!(store.finish_emptying().unwrap());
    assert!(!store.has_traces().unwrap());
}

fn fails_on_the_way(folder: &Path) {
    let store = open(folder);
    let clock = Arc::new(TestClock::new());
    let b = Bench {
        store,
        clock,
        dir: TempDir::new().unwrap(),
    };
    let log = || fs::metadata(folder.join("nonlinear.db-wal")).unwrap().len();
    let size = fs::metadata(folder.join("nonlinear.db")).unwrap().len();
    let heard = written_anew(&b, || ());
    let one = &b.store.trashed().unwrap().items[0];
    let one = [ShownInTrash {
        kind: one.kind,
        id: one.id.clone(),
        event: one.event,
        shared_projects: one.shared_projects.clone(),
    }];
    assert!(!b.store.empty_trash(&owner_ctx(), &one).unwrap().finished);
    assert_eq!((heard.load(Ordering::SeqCst), log()), (1, 0));
    let e = b.store.finish_emptying().unwrap_err();
    assert!(matches!(e, CoreError::Internal(_)), "{e}");
    assert_eq!((heard.load(Ordering::SeqCst), log()), (2, 0));
    assert_eq!(
        fs::metadata(folder.join("nonlinear.db")).unwrap().len(),
        size
    );
    // Temporary things are in memory again (sqlite.org: pragma.html, temp_store).
    let pragma = |c: &mut Connection| Ok(c.query_row("PRAGMA temp_store", [], |r| r.get(0))?);
    assert_eq!(b.store.with_writer::<i64>(pragma).unwrap(), 2);
    // Everything else still works.
    let new = b.issue("One more");
    b.store.comment(&owner_ctx(), &new, "Hm.").unwrap();
}

/// It keeps the words in the log for as long as it reads. The database is written already.
#[test]
fn a_program_that_begins_to_read_meanwhile_doesnt_cost_all_of_it_again() {
    let b = Bench::quick();
    let id = b.issue(WORD);
    trash(&b, TrashKind::Issue, &id);
    let reader = Arc::new(Mutex::new(None));
    let (begun, path) = (Arc::clone(&reader), b.dir.path().join("nonlinear.db"));
    let heard = written_anew(&b, move || {
        let other = Connection::open(&path).unwrap();
        other.execute_batch("BEGIN; SELECT * FROM teams;").unwrap();
        *begun.lock().unwrap() = Some(other);
    });
    let one = shown(&b.store, &these(&[(TrashKind::Issue, &id)]));
    assert!(!b.store.empty_trash(&owner_ctx(), &one).unwrap().finished);
    for _ in 0..3 {
        assert!(!b.store.finish_emptying().unwrap());
        assert!(b.store.has_traces().unwrap());
    }
    drop(reader.lock().unwrap().take());
    assert!(b.store.finish_emptying().unwrap());
    assert!(!has_the_word(&b));
    assert_eq!(heard.load(Ordering::SeqCst), 1);
}

/// A rejected answer is a fact in the trash. Its question goes with the issue, the fact stays.
#[test]
fn who_put_a_fact_in_the_trash_is_still_known_without_its_issue() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("asked");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let asked = b.store.ask(&a.ctx(), question(&id)).unwrap();
    b.store
        .report_answer(&a.ctx(), &id, Some("Keep it."))
        .unwrap();
    b.store.reject_report(&owner_ctx(), asked).unwrap();
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    let by = || trashed(&b)[0].by.clone();
    let before = by();
    assert!(!before.is_empty());
    trash(&b, TrashKind::Issue, &id);
    empty(&b, &[(TrashKind::Issue, &id)]);
    assert_eq!(trashed(&b).len(), 1);
    assert_eq!(by(), before);
}

#[test]
fn a_verdict_in_the_trash_keeps_its_mark_until_it_is_emptied() {
    let b = Bench::quick();
    let id = b.issue("One");
    let a = works_in(&b, "agent-a", "one", None);
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.done(&a.ctx(), &id, "Built.").unwrap();
    let z = works_in(&b, "agent-b", "two", None);
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.store.check(&z.ctx(), &id, false, "Try again.").unwrap();
    let v = b.store.view_issue(&id).unwrap();
    let comment = v.comments.last().unwrap().id;
    trash(&b, TrashKind::Comment, comment);
    let mark = "from the same run as the work";
    assert!(trashed(&b)[0].title.contains(mark));
    let lines = b.store.history(Some(&id), None, 20).unwrap();
    assert!(
        lines
            .iter()
            .find(|l| l.what == "check.fail")
            .unwrap()
            .after
            .is_none()
    );
    put_back(&b, TrashKind::Comment, comment);
    let v = b.store.view_issue(&id).unwrap();
    assert_eq!(json!(v.comments.last().unwrap())["check_mark"], mark);
    trash(&b, TrashKind::Comment, comment);
    empty(&b, &[(TrashKind::Comment, &comment)]);
    assert!(left_of(&b, mark).is_empty());
}

#[test]
fn the_folder_of_a_claim_goes_with_the_name_of_a_branch() {
    let b = Bench::quick();
    let id = b.issue("Find the zyrkonflux");
    let branch = b.store.view_issue(&id).unwrap().branch_name;
    let other = b.issue("Other");
    let a = works_in(&b, "agent-a", &branch, None);
    b.store.claim(&a.ctx(), &other, false, &[]).unwrap();
    b.store.done(&a.ctx(), &other, "Built.").unwrap();
    b.store.sign_off(&a.ctx()).unwrap();
    trash(&b, TrashKind::Issue, &id);
    empty(&b, &[(TrashKind::Issue, &id)]);
    assert_eq!(left_of(&b, WORD), [""; 0]);
}

#[test]
fn undo_names_the_check_even_when_its_comment_is_already_in_the_trash() {
    let b = Bench::quick();
    let id = b.issue("One");
    let a = works_in(&b, "agent-a", "one", None);
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.done(&a.ctx(), &id, "Built.").unwrap();
    let z = works_in(&b, "agent-b", "two", None);
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.store.check(&z.ctx(), &id, true, "Seen.").unwrap();
    let pass = newest_event(&b);
    let issue = b.store.view_issue(&id).unwrap();
    trash(&b, TrashKind::Comment, issue.comments.last().unwrap().id);
    let back = b.store.undo(&owner_ctx(), pass, None).unwrap();
    assert_eq!(
        back.message,
        "Took back agent-b's check of TST-1. It waits for a check as before."
    );
    assert!(!b.store.view_issue(&id).unwrap().owner_accepts);
    b.store.undo(&owner_ctx(), back.events[0], None).unwrap();
    let again = b.store.view_issue(&id).unwrap();
    assert!(again.owner_accepts);
    assert_eq!(again.comments.len() + 1, issue.comments.len());
}

#[test]
fn a_claim_made_after_emptying_forgets_the_folder_when_the_agent_leaves() {
    let b = Bench::quick();
    let id = b.issue("Find the zyrkonflux");
    let branch = b.store.view_issue(&id).unwrap().branch_name;
    let other = b.issue("Other");
    let a = works_in(&b, "agent-a", &branch, None);
    trash(&b, TrashKind::Issue, &id);
    empty(&b, &[(TrashKind::Issue, &id)]);
    assert!(b.store.has_traces().unwrap());
    b.store.claim(&a.ctx(), &other, false, &[]).unwrap();
    b.store.done(&a.ctx(), &other, "Built.").unwrap();
    b.store.sign_off(&a.ctx()).unwrap();
    b.store.finish_emptying().unwrap();
    assert!(!b.store.has_traces().unwrap());
    assert!(left_of(&b, WORD).is_empty(), "{:?}", left_of(&b, WORD));
}

#[test]
fn neither_a_repeat_nor_a_round_finishes_emptying_during_the_pause() {
    let b = Bench::quick();
    let id = b.issue("One");
    let backup = b.store.back_up().unwrap();
    trash(&b, TrashKind::Issue, &id);
    let one = shown(&b.store, &these(&[(TrashKind::Issue, &id)]));
    let ctx = owner_ctx();
    let reader = reads_on(&b);
    assert!(!b.store.empty_trash(&ctx, &one).unwrap().finished);
    drop(reader);
    let store = Arc::new(b.store);
    let ready = store.get_ready_to_go_back(&backup.dir).unwrap();
    let heard = heard_by_the_writer(&store);
    let repeated = store.empty_trash(&ctx, &one).unwrap();
    assert_eq!(repeated.removed, 1);
    assert!(!repeated.finished);
    assert!(matches!(store.finish_emptying(), Err(CoreError::GoingBack)));
    assert!(store.has_traces().unwrap());
    assert!(
        !heard
            .lock()
            .unwrap()
            .iter()
            .any(|sql| sql.contains("secure_delete") || sql.contains("VACUUM"))
    );
    ready.give_up();
    assert!(store.finish_emptying().unwrap());
    assert!(!store.has_traces().unwrap());
}

#[test]
fn a_pause_during_the_rewrite_leaves_the_finish_for_later() {
    let b = Bench::quick();
    let id = b.issue("One");
    let backup = b.store.back_up().unwrap();
    trash(&b, TrashKind::Issue, &id);
    let one = shown(&b.store, &these(&[(TrashKind::Issue, &id)]));
    let (tell, wait) = std::sync::mpsc::channel();
    let store = Arc::new(b.store);
    let weak = Arc::downgrade(&store);
    let listen = move |event: TraceEvent<'_>| {
        if let TraceEvent::Stmt(statement, _) = event
            && statement.sql() == "VACUUM"
        {
            let store = weak.upgrade().unwrap();
            tell.send(()).unwrap();
            let since = std::time::Instant::now();
            while !store.is_going_back() && since.elapsed().as_secs() < 10 {
                std::thread::yield_now();
            }
        }
    };
    store
        .with_writer(|c| Ok(c.trace_v2(TraceEventCodes::SQLITE_TRACE_STMT, Some(listen))?))
        .unwrap();
    let other = store.clone();
    let empty = std::thread::spawn(move || other.empty_trash(&owner_ctx(), &one));
    wait.recv_timeout(std::time::Duration::from_secs(60))
        .unwrap();
    let ready = store.get_ready_to_go_back(&backup.dir).unwrap();
    assert!(!empty.join().unwrap().unwrap().finished);
    assert!(store.has_traces().unwrap());
    ready.give_up();
}

#[test]
fn daily_cleanup_rechecks_the_pause_before_removing_a_file() {
    let b = Bench::quick();
    let backup = b.store.back_up().unwrap();
    let (sha, _) = b.store.save_blob(&owner_ctx(), &b"Mine"[..]).unwrap();
    let path = b.store.blob_path(&sha).unwrap();
    b.clock.advance(DAY);
    let store = Arc::new(b.store);
    let ready = store.get_ready_to_go_back(&backup.dir).unwrap();
    store.forget_unattached().unwrap();
    assert!(path.exists());
    ready.give_up();
    store.forget_unattached().unwrap();
    assert!(!path.exists());
}

fn pause_after_reading_what_is_left(b: Bench, backup: &Path) {
    let (tell, wait) = std::sync::mpsc::channel();
    let store = Arc::new(b.store);
    let weak = Arc::downgrade(&store);
    let listen = move |event: TraceEvent<'_>| {
        if let TraceEvent::Stmt(statement, _) = event
            && statement.sql() == "SELECT value FROM settings WHERE key = ?1"
        {
            let store = weak.upgrade().unwrap();
            if store.is_going_back() || tell.send(()).is_err() {
                return;
            }
            let since = std::time::Instant::now();
            while !store.is_going_back() && since.elapsed().as_secs() < 10 {
                std::thread::yield_now();
            }
        }
    };
    store
        .with_reader(|c| Ok(c.trace_v2(TraceEventCodes::SQLITE_TRACE_STMT, Some(listen))?))
        .unwrap();
    let other = store.clone();
    let finish = std::thread::spawn(move || other.finish_emptying());
    wait.recv_timeout(std::time::Duration::from_secs(30))
        .unwrap();
    let ready = store.get_ready_to_go_back(backup).unwrap();
    let result = finish.join().unwrap();
    assert!(matches!(result, Err(CoreError::GoingBack)), "{result:?}");
    assert!(store.has_traces().unwrap());
    ready.give_up();
    drop(wait);
    assert!(store.finish_emptying().unwrap());
}

#[test]
fn a_pause_before_forgetting_a_folder_leaves_it_for_later() {
    let b = Bench::quick();
    let backup = b.store.back_up().unwrap();
    let id = b.issue(WORD);
    let folder = b.store.view_issue(&id).unwrap().branch_name;
    let agent = works_in(&b, "agent-a", &folder, Some(&folder));
    b.store.claim(&agent.ctx(), &id, false, &[]).unwrap();
    trash(&b, TrashKind::Issue, &id);
    empty(&b, &[(TrashKind::Issue, &id)]);
    b.store.sign_off(&agent.ctx()).unwrap();
    pause_after_reading_what_is_left(b, &backup.dir);
}

#[test]
fn a_pause_before_taking_a_file_away_leaves_it_for_later() {
    let b = Bench::quick();
    let backup = b.store.back_up().unwrap();
    let id = b.issue(WORD);
    let file = attach(&b, &owner_ctx(), &id, "a.csv", b"Stays");
    let at = b.store.blob_path(&file_of(&b, file)).unwrap();
    let folder = at.parent().unwrap();
    trash(&b, TrashKind::Issue, &id);
    let one = shown(&b.store, &these(&[(TrashKind::Issue, &id)]));
    fs::set_permissions(folder, Permissions::from_mode(0o500)).unwrap();
    let emptied = b.store.empty_trash(&owner_ctx(), &one);
    fs::set_permissions(folder, Permissions::from_mode(0o700)).unwrap();
    assert!(!emptied.unwrap().finished);
    pause_after_reading_what_is_left(b, &backup.dir);
    assert!(!at.exists());
}

#[test]
fn emptying_takes_away_set_aside_damaged_copies_and_only_those() {
    let b = Bench::quick();
    let one = b.issue("One");
    let two = b.issue("Two");
    let gone = attach(&b, &owner_ctx(), &one, "gone.txt", b"secret-one");
    let shared = attach(&b, &owner_ctx(), &one, "shared.txt", b"shared-bytes");
    let keep = attach(&b, &owner_ctx(), &one, "keep.txt", b"stays-here");
    let _also = attach(&b, &owner_ctx(), &two, "still.txt", b"shared-bytes");
    let missing_live = attach(&b, &owner_ctx(), &one, "only_damaged.txt", b"only-damaged");
    let [gone_sha, shared_sha, keep_sha, missing_sha] =
        [gone, shared, keep, missing_live].map(|id| file_of(&b, id));
    b.store.back_up().unwrap();
    for sha in [&gone_sha, &shared_sha, &keep_sha, &missing_sha] {
        let at = b.store.blob_path(sha).unwrap();
        fs::write(&at, b"bad").unwrap();
    }
    b.store.back_up().unwrap();
    let aside = b.dir.path().join("files/damaged");
    fs::write(aside.join("owners-note.txt"), b"mine").unwrap();
    // Remove the live copy of `missing_live` before emptying so only its damaged copy stays.
    fs::remove_file(b.store.blob_path(&missing_sha).unwrap()).unwrap();
    let damaged_names = || -> Vec<String> {
        let mut names: Vec<String> = fs::read_dir(&aside)
            .unwrap()
            .map(|e| e.unwrap().file_name().into_string().unwrap())
            .collect();
        names.sort();
        names
    };
    assert_eq!(damaged_names().len(), 5);

    for file in [gone, shared, missing_live] {
        trash(&b, TrashKind::File, file);
    }
    let chosen = shown(
        &b.store,
        &these(&[
            (TrashKind::File, &gone),
            (TrashKind::File, &shared),
            (TrashKind::File, &missing_live),
        ]),
    );
    let emptied = b.store.empty_trash(&owner_ctx(), &chosen).unwrap();
    assert!(emptied.finished);
    assert!(!b.store.trashed().unwrap().unfinished);
    let left = damaged_names();
    assert!(
        !left.iter().any(|name| name.starts_with(&gone_sha)),
        "damaged copy of removed file stayed: {left:?}"
    );
    assert!(
        !left.iter().any(|name| name.starts_with(&missing_sha)),
        "damaged copy of file without live copy stayed: {left:?}"
    );
    assert!(
        left.iter().any(|name| name.starts_with(&shared_sha)),
        "shared damaged copy was removed: {left:?}"
    );
    assert!(
        left.iter().any(|name| name.starts_with(&keep_sha)),
        "unrelated damaged copy was removed: {left:?}"
    );
    assert!(
        left.iter().any(|name| name == "owners-note.txt"),
        "owner's file was removed: {left:?}"
    );
}

#[test]
fn emptying_cut_off_with_a_set_aside_copy_never_says_finished_until_it_goes() {
    let b = Bench::quick();
    let id = b.issue("One");
    let file = attach(&b, &owner_ctx(), &id, "secret.txt", b"top-secret");
    let sha = file_of(&b, file);
    let live = b.store.blob_path(&sha).unwrap();
    b.store.back_up().unwrap();
    fs::write(&live, b"bad").unwrap();
    b.store.back_up().unwrap();
    let aside = b.dir.path().join("files/damaged");
    assert_eq!(fs::read_dir(&aside).unwrap().count(), 1);

    trash(&b, TrashKind::File, file);
    let one = shown(&b.store, &these(&[(TrashKind::File, &file)]));
    // Live file can go and DB can vacuum, while files/damaged cannot be changed.
    fs::set_permissions(&aside, Permissions::from_mode(0o500)).unwrap();
    let emptied = b.store.empty_trash(&owner_ctx(), &one).unwrap();
    assert!(!emptied.finished, "said finished while damaged copy stays");
    assert!(!live.exists(), "live file should already be gone");
    assert!(b.store.trashed().unwrap().unfinished);
    assert!(b.store.finish_emptying().is_err());

    // Simulate a cut-off and restart in the middle (after live file went and DB vacuumed).
    let dir = b.dir;
    drop(b.store);
    fs::set_permissions(&aside, Permissions::from_mode(0o700)).unwrap();
    let store = open(dir.path());
    assert!(store.trashed().unwrap().unfinished);
    assert!(store.finish_emptying().unwrap());
    assert!(!store.trashed().unwrap().unfinished);
    assert_eq!(fs::read_dir(&aside).unwrap().count(), 0);
}

#[test]
fn the_trash_says_when_the_first_backup_folder_cant_be_read() {
    let b = Bench::quick();
    let backup = b.store.back_up().unwrap();
    let folder = backup.dir.parent().unwrap();
    fs::set_permissions(folder, Permissions::from_mode(0o000)).unwrap();
    let question = b.store.trashed();
    fs::set_permissions(folder, Permissions::from_mode(0o700)).unwrap();
    assert!(question.unwrap().backup_folder_unreadable);
}

/// When the second backup folder is present on disk but unreadable, emptying the trash must
/// still assume backups may hold what was removed, never say "Nothing of it is left".
#[test]
fn an_unreadable_second_backup_folder_still_counts_as_having_backups() {
    struct RestoreMode(PathBuf);
    impl Drop for RestoreMode {
        fn drop(&mut self) {
            let _ = fs::set_permissions(&self.0, Permissions::from_mode(0o700));
        }
    }

    let b = Bench::quick();
    let disk = TempDir::new().unwrap();
    b.store
        .set_second_backup_folder(&owner_ctx(), Some(disk.path()), None)
        .unwrap();
    let second = b.store.second_folder().unwrap().unwrap().own;
    let id = b.issue("In second backup");
    let first = b.store.back_up().unwrap();
    // Remove the first copy so only the second backup folder holds the backup.
    fs::remove_dir_all(&first.dir).unwrap();
    trash(&b, TrashKind::Issue, &id);

    let guard = RestoreMode(second.clone());
    fs::set_permissions(&second, Permissions::from_mode(0o000)).unwrap();
    let question = b.store.trashed().unwrap();
    assert!(question.backup_folder_unreadable);
    assert!(question.in_backups_until.is_none());
    empty(&b, &[(TrashKind::Issue, &id)]);
    drop(guard);
    let again = b.store.trashed().unwrap();
    assert!(!again.backup_folder_unreadable);
    assert!(again.in_backups_until.is_some());

    let lines = b.store.history(None, None, 10).unwrap();
    let line = lines
        .into_iter()
        .find(|line| line.what == "trash.finished")
        .unwrap();
    assert_eq!(
        line.after.as_deref(),
        Some("Nothing of it is left but in backups")
    );
}

/// Stop just after the writer has been taken, before or during the long part.
fn interrupt_emptying(store: &Arc<Store>, at: &'static str, stop: bool) -> Arc<AtomicUsize> {
    let count = Arc::new(AtomicUsize::new(0));
    let heard = count.clone();
    let mut once = Some(Arc::downgrade(store));
    let listen = move |event: TraceEvent<'_>| {
        if let TraceEvent::Stmt(statement, _) = event {
            let sql = statement.sql();
            if sql == "VACUUM" {
                heard.fetch_add(1, Ordering::SeqCst);
            }
            if sql.contains(at)
                && let Some(store) = once.take().and_then(|s| s.upgrade())
            {
                store.pause_removals(stop);
                if !stop {
                    store.allow_removals();
                }
            }
        }
    };
    store
        .with_writer(|c| Ok(c.trace_v2(TraceEventCodes::SQLITE_TRACE_STMT, Some(listen))?))
        .unwrap();
    count
}

#[test]
fn a_pause_while_checking_which_files_are_needed_spares_the_attachment() {
    let b = Bench::quick();
    let id = b.issue(WORD);
    let file = attach(&b, &owner_ctx(), &id, "a.csv", b"Stays");
    let path = b.store.blob_path(&file_of(&b, file)).unwrap();
    trash(&b, TrashKind::Issue, &id);
    let one = shown(&b.store, &these(&[(TrashKind::Issue, &id)]));
    let store = Arc::new(b.store);
    interrupt_emptying(&store, "SELECT sha FROM sent_files WHERE at >", false);
    assert!(!store.empty_trash(&owner_ctx(), &one).unwrap().finished);
    assert!(path.exists());
    assert!(store.finish_emptying().unwrap());
    assert!(!path.exists());
}

#[test]
fn a_pause_while_checking_which_files_are_needed_spares_an_upload() {
    let b = Bench::quick();
    let (sha, _) = b.store.save_blob(&owner_ctx(), &b"Mine"[..]).unwrap();
    let path = b.store.blob_path(&sha).unwrap();
    b.clock.advance(DAY);
    let store = Arc::new(b.store);
    interrupt_emptying(&store, "SELECT sha FROM sent_files WHERE at >", false);
    let taken = store.forget_unattached();
    assert!(path.exists());
    assert!(matches!(taken, Err(CoreError::GoingBack)));
    store.forget_unattached().unwrap();
    assert!(!path.exists());
}

#[test]
fn a_pause_before_rewriting_the_database_leaves_it_alone() {
    for stop in [false, true] {
        let b = Bench::quick();
        let id = b.issue(WORD);
        trash(&b, TrashKind::Issue, &id);
        let one = shown(&b.store, &these(&[(TrashKind::Issue, &id)]));
        let store = Arc::new(b.store);
        let count = interrupt_emptying(&store, "PRAGMA wal_checkpoint", stop);
        let answer = store.empty_trash(&owner_ctx(), &one).unwrap();
        assert_eq!(count.load(Ordering::SeqCst), 0);
        assert!(!answer.finished);
        assert!(store.has_traces().unwrap());
    }
}

#[test]
fn a_pause_during_the_rewrite_keeps_the_note_for_the_next_round() {
    let b = Bench::quick();
    let id = b.issue(WORD);
    trash(&b, TrashKind::Issue, &id);
    let one = shown(&b.store, &these(&[(TrashKind::Issue, &id)]));
    let store = Arc::new(b.store);
    let count = interrupt_emptying(&store, "VACUUM", false);
    assert!(!store.empty_trash(&owner_ctx(), &one).unwrap().finished);
    assert!(store.finish_emptying().unwrap());
    assert_eq!(count.load(Ordering::SeqCst), 2);
}

#[test]
fn a_pause_after_sign_off_keeps_the_folder_name_for_the_next_round() {
    let b = Bench::quick();
    let id = b.issue(WORD);
    let folder = b.store.view_issue(&id).unwrap().branch_name;
    let agent = works_in(&b, "agent-a", &folder, Some(&folder));
    b.store.claim(&agent.ctx(), &id, false, &[]).unwrap();
    trash(&b, TrashKind::Issue, &id);
    empty(&b, &[(TrashKind::Issue, &id)]);
    b.store.sign_off(&agent.ctx()).unwrap();
    let store = Arc::new(b.store);
    interrupt_emptying(&store, "secure_delete", false);
    let result = store.finish_emptying();
    let kept: String = store
        .read(|c| {
            Ok(c.query_row(
                "SELECT folder FROM sessions WHERE id = ?1",
                [&agent.session],
                |r| r.get(0),
            )?)
        })
        .unwrap();
    assert!(!kept.is_empty());
    assert!(matches!(result, Err(CoreError::GoingBack)), "{result:?}");
    assert!(store.finish_emptying().unwrap());
}

#[test]
fn emptying_an_automation_removes_its_draft_notices_and_runs() {
    let b = Bench::quick();
    let mut rule = common::edited::automation(WORD);
    rule.on = true;
    let id = b
        .store
        .save_automation(&owner_ctx(), None, &rule, None)
        .unwrap()
        .id;
    let team: i64 = b
        .store
        .read(|c| Ok(c.query_row("SELECT id FROM teams WHERE prefix='TST'", [], |r| r.get(0))?))
        .unwrap();
    for field in [id.to_string(), format!("other {id} 1")] {
        common::keep(
            &b,
            &format!("draft.rules-{team}.{field}"),
            json!({"from":"","text":WORD}),
        )
        .unwrap();
    }
    b.issue("First");
    b.issue("Second");
    let unread = || {
        b.store
            .inbox(nonlinear_wire::InboxFilter::Happened, None, 20)
            .unwrap()
            .numbers
            .unread
    };
    assert_eq!(unread(), 2);
    trash(&b, TrashKind::Automation, id);
    assert_eq!(unread(), 0);
    let seen = shown(&b.store, &these(&[(TrashKind::Automation, &id)]));
    let CoreError::Unsent { shown, .. } = b.store.empty_trash(&owner_ctx(), &seen).unwrap_err()
    else {
        panic!("missing draft warning")
    };
    b.store
        .empty_trash_as_shown(
            &owner_ctx(),
            &nonlinear_wire::EmptyTrash::Confirmed {
                these: seen,
                anyway: shown,
            },
        )
        .unwrap();
    assert_eq!(left_of(&b, WORD), [""; 0]);
    assert!(b.store.drafts().unwrap().is_empty());
    let count: i64 = b
        .store
        .read(|c| {
            Ok(c.query_row(
                "SELECT (SELECT count(*) FROM automation_runs)
                      + (SELECT count(*) FROM inbox WHERE kind='automation')",
                [],
                |r| r.get(0),
            )?)
        })
        .unwrap();
    assert_eq!(count, 0);
}
