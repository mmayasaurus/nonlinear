//! Filing an issue with its status, its owners, its day and its files, in one step: all of
//! it is there, or nothing.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::asked::{lines_after, undo};
use common::bin::{attach, trashed};
use common::edits::{agent_in, basics, edit, events_after, invalid, row, status};
use common::{create, new_issue, newest_event, question, seed};
use nonlinear_core::testing::{Agent, Bench, owner_ctx};
use nonlinear_core::{CoreError, Ctx, Field, IssueView, NewFile, NewIssue, TrashKind, What};
use serde_json::json;

fn view(b: &Bench, id: &str) -> IssueView {
    b.store.view_issue(id).unwrap()
}

/// Sends a file, as whoever files an issue with it does first.
fn sent(b: &Bench, ctx: &Ctx, name: &str, content: &[u8]) -> NewFile {
    let (sha, _) = b.store.save_blob(ctx, content).unwrap();
    NewFile {
        name: name.into(),
        sha,
    }
}

/// How many of each there are: issues, files on them, events, and the number that the next
/// issue of the team gets.
fn counts(b: &Bench) -> [i64; 4] {
    let count = |sql: &str| {
        let read = b.store.read(|c| Ok(c.query_row(sql, [], |r| r.get(0))?));
        read.unwrap()
    };
    [
        count("SELECT count(*) FROM issues"),
        count("SELECT count(*) FROM attachments"),
        count("SELECT count(*) FROM events"),
        count("SELECT next_number FROM teams WHERE prefix = 'TST'"),
    ]
}

/// The files that were sent and that nothing has yet, by their hashes.
fn waiting(b: &Bench) -> Vec<String> {
    let sql = "SELECT sha FROM sent_files ORDER BY sha";
    let read = b.store.read(|c| {
        let mut statement = c.prepare(sql)?;
        let all = statement.query_map([], |r| r.get(0))?;
        Ok(all.collect::<Result<Vec<String>, _>>()?)
    });
    read.unwrap()
}

/// An issue with everything that the window lets somebody choose for a new one.
fn with_everything(b: &Bench, a: &Agent) -> NewIssue {
    let _ = a;
    NewIssue {
        status: Some(status(b, "TST", "review")),
        owners: vec!["agent-a".into(), "owner".into()],
        due_on: Some("2027-01-31".into()),
        files: vec![
            sent(b, &owner_ctx(), "plan.md", b"A plan."),
            sent(b, &owner_ctx(), "sketch.png", b"A sketch."),
        ],
        ..new_issue("All at once")
    }
}

#[test]
fn a_filed_report_and_its_file_keep_the_warning_when_put_back() {
    let b = Bench::quick();
    let mut new = new_issue("From a report");
    new.description = "Pelican".into();
    new.outside = true;
    new.files
        .push(sent(&b, &owner_ctx(), "report.txt", b"Pelican"));
    let filed = b.store.file(&owner_ctx(), new, false, &[]).unwrap();
    let check = || {
        let issue = view(&b, &filed.id);
        assert!(issue.outside && issue.attachments[0].outside);
        assert_eq!(issue.created_by, "owner");
        let hits = b.store.search("Pelican", 0).unwrap();
        assert_eq!(hits.len(), 1);
        assert!(hits[0].outside);
        let history = b.store.history(Some(&filed.id), None, 10).unwrap();
        for kind in ["issue.create", "attachment.add"] {
            assert!(history.iter().any(|line| line.what == kind && line.outside));
        }
    };
    check();
    let back = undo(&b, filed.events[0]).unwrap();
    assert!(b.store.search("Pelican", 0).unwrap().is_empty());
    undo(&b, back.events[0]).unwrap();
    check();
}

#[test]
fn a_new_issue_has_its_status_its_owners_its_day_and_its_files_at_once() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let new = with_everything(&b, &a);
    let hashes: Vec<String> = new.files.iter().map(|file| file.sha.clone()).collect();
    assert_eq!(waiting(&b).len(), 2);
    let at = newest_event(&b);
    let id = b.store.create_issue(&owner_ctx(), new, false).unwrap();
    let issue = view(&b, &id);
    assert_eq!(
        (issue.status.as_str(), issue.status_kind.as_str()),
        ("In review", "review")
    );
    assert_eq!(issue.owners, ["owner", "agent-a"]);
    assert_eq!(issue.due_on.as_deref(), Some("2027-01-31"));
    let names: Vec<_> = issue
        .attachments
        .iter()
        .map(|file| file.name.as_str())
        .collect();
    assert_eq!(names, ["plan.md", "sketch.png"]);
    let found = b.store.search("sketch", 10).unwrap();
    assert_eq!(found.len(), 1);
    assert_eq!(found[0].id, id);
    assert_eq!(found[0].file, Some(issue.attachments[1].id));
    for (file, sha) in issue.attachments.iter().zip(&hashes) {
        let [version] = &file.versions[..] else {
            panic!("{file:?}")
        };
        assert_eq!((&version.sha, version.author.as_str()), (sha, "owner"));
    }
    // They belong to the issue now, so nothing waits to be taken away.
    assert_eq!(waiting(&b), [""; 0]);
    // One step, and the history says each part of it in words.
    let lines = lines_after(&b, at);
    let said: Vec<_> = lines
        .iter()
        .map(|line| {
            (
                line.what.as_str(),
                line.after.as_deref().unwrap_or_default(),
            )
        })
        .collect();
    assert_eq!(
        said,
        [
            ("issue.create", "All at once"),
            ("issue.status", "In review"),
            ("issue.due_on", "2027-01-31"),
            ("issue.owners", "agent-a, owner"),
            ("attachment.add", "plan.md"),
            ("attachment.add", "sketch.png"),
        ]
    );
    let step = lines[0].step;
    assert!(step.is_some() && lines.iter().all(|line| line.step == step));
    assert!(lines.iter().all(|line| line.issue.as_deref() == Some(&*id)));
    // Whoever shows issues is told of this one.
    let changes = b.store.changes_since(at).unwrap();
    assert_eq!(changes.issues, std::slice::from_ref(&id));
    assert_eq!(row(&b, &id).files, 2);
}

/// Whatever the status is, the issue is in it as if somebody had put it there by hand.
#[test]
fn a_new_issue_can_begin_in_any_status_that_shows() {
    let b = Bench::quick();
    let statuses = basics(&b).teams[0].statuses.clone();
    assert!(statuses.len() >= 9, "{statuses:?}");
    for one in &statuses {
        let new = NewIssue {
            status: Some(one.id),
            ..new_issue(&format!("Into {}", one.name))
        };
        let before = counts(&b);
        let filed = b.store.create_issue(&owner_ctx(), new, true);
        if one.hidden {
            assert_eq!(
                invalid(filed),
                format!(
                    "The status \"{}\" is hidden, so an issue can't be moved to it. Show it \
                     again first.",
                    one.name
                )
            );
            assert_eq!(counts(&b), before, "{}", one.name);
            continue;
        }
        let issue = view(&b, &filed.unwrap());
        assert_eq!(issue.status_kind, one.kind);
        assert_eq!(b.store.in_statuses(&issue.id).unwrap(), [(one.id, 0)]);
        let finished = ["done", "canceled", "duplicate"].contains(&&*one.kind);
        assert_eq!(issue.finished_at.is_some(), finished, "{}", one.name);
        // At the top of its column, as every issue that comes into one.
        let column = common::edits::column(&b, one.id);
        assert_eq!(column.first(), Some(&issue.id), "{}", one.name);
    }
    // A hidden one that is shown again can be chosen.
    seed(&b, "seed", "UPDATE statuses SET hidden = 0");
    for one in statuses.iter().filter(|one| one.hidden) {
        let new = NewIssue {
            status: Some(one.id),
            ..new_issue(&format!("Into {} after all", one.name))
        };
        let id = b.store.create_issue(&owner_ctx(), new, true).unwrap();
        assert_eq!(view(&b, &id).status_kind, one.kind);
    }
}

#[test]
fn an_agent_that_says_a_status_or_owners_hears_who_can() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let before = counts(&b);
    for (new, who_can) in [
        (
            NewIssue {
                status: Some(status(&b, "TST", "progress")),
                ..new_issue("Mine")
            },
            "Only the owner sets a status by hand. It changes by itself when you claim an issue, \
             let it go, say that it is done or check it.",
        ),
        (
            NewIssue {
                owners: vec!["agent-a".into()],
                ..new_issue("Mine")
            },
            "Only the owner or the project’s orchestrator can change who owns an issue. \
             Leave a comment if it should be somebody else.",
        ),
    ] {
        let refused = b.store.create_issue(&a.ctx(), new, false);
        let Err(CoreError::Forbidden(why)) = refused else {
            panic!("{refused:?}")
        };
        assert_eq!(why, who_can);
        assert_eq!(counts(&b), before);
    }
    // A day and files are for everybody who may file an issue.
    let new = NewIssue {
        due_on: Some("2027-01-31".into()),
        files: vec![sent(&b, &a.ctx(), "notes.txt", b"Notes.")],
        ..new_issue("Mine")
    };
    let id = b.store.create_issue(&a.ctx(), new, false).unwrap();
    let issue = view(&b, &id);
    assert_eq!(
        (issue.id.as_str(), issue.status_kind.as_str()),
        ("TST-1", "todo")
    );
    assert_eq!(issue.due_on.as_deref(), Some("2027-01-31"));
    assert_eq!(issue.attachments[0].versions[0].author, "agent-a");
}

/// Whoever may file an issue for another team may say its day, as they may say its title.
#[test]
fn an_agent_gives_a_day_to_an_issue_that_it_files_for_another_team() {
    let b = Bench::quick();
    seed_team(&b);
    let a = agent_in(&b, "agent-a", &["TST"]);
    let new = NewIssue {
        team: Some("OTH".into()),
        due_on: Some("2027-01-31".into()),
        files: vec![sent(&b, &a.ctx(), "notes.txt", b"Notes.")],
        ..new_issue("For the others")
    };
    let id = b.store.create_issue(&a.ctx(), new, false).unwrap();
    let issue = view(&b, &id);
    assert_eq!(
        (issue.id.as_str(), issue.due_on.as_deref()),
        ("OTH-1", Some("2027-01-31"))
    );
    assert_eq!(issue.attachments.len(), 1);
    // Once it is filed, it is an issue of a team where the agent doesn't work, as before.
    let what = What::Issue(id.clone());
    let later = edit(what, Field::DueOn, json!("2027-01-31"), json!("2027-02-28"));
    let refused = b.store.edit(&a.ctx(), &[later]).unwrap_err().to_string();
    assert!(
        refused.starts_with("You don't work in the team OTH, so you can't change OTH-1"),
        "{refused}"
    );
    // And who owns it is still the owner's to say.
    let new = NewIssue {
        team: Some("OTH".into()),
        owners: vec!["agent-a".into()],
        ..new_issue("Mine there")
    };
    let refused = b.store.create_issue(&a.ctx(), new, false);
    assert!(
        matches!(refused, Err(CoreError::Forbidden(_))),
        "{refused:?}"
    );
}

/// Each of these is refused at another moment of the one step. None leaves anything.
#[test]
fn a_break_in_the_middle_leaves_nothing() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let other = seed_team(&b);
    let never_sent = NewFile {
        name: "gone.txt".into(),
        sha: "ab".repeat(32),
    };
    type Breaks = fn(&mut NewIssue, &NewFile, i64);
    let breaks: [(&str, Breaks); 8] = [
        ("the last file was never sent", |new, never_sent, _| {
            new.files.push(never_sent.clone());
        }),
        ("the last file has no name", |new, _, _| {
            new.files[1].name = "..".into();
        }),
        ("a hash that is none", |new, _, _| {
            new.files[1].sha = "nothing".into();
        }),
        ("an owner that nobody knows", |new, _, _| {
            new.owners.push("agent-z".into());
        }),
        ("a status that no team has", |new, _, _| {
            new.status = Some(9_999);
        }),
        ("a status of another team", |new, _, other| {
            new.status = Some(other);
        }),
        ("a day that is none", |new, _, _| {
            new.due_on = Some("2027-02-31".into());
        }),
        ("a label that can't be", |new, _, _| {
            new.labels = vec!["a › b › c".into()];
        }),
    ];
    for (what, broken) in breaks {
        let mut new = with_everything(&b, &a);
        let good: Vec<String> = new.files.iter().map(|file| file.sha.clone()).collect();
        broken(&mut new, &never_sent, other);
        let before = counts(&b);
        let refused = b.store.create_issue(&owner_ctx(), new, false);
        assert!(refused.is_err(), "{what}: {refused:?}");
        // No issue, no file on anything, no line in the history, and no number used up.
        assert_eq!(counts(&b), before, "{what}");
        assert_eq!(b.store.attached_names().unwrap(), [], "{what}");
        // The files that were sent are still there, and still noted as sent: so the day
        // comes when they are taken away, if nobody files the issue after all.
        let mut still = waiting(&b);
        still.retain(|sha| good.contains(sha));
        assert_eq!(still.len(), 2, "{what}");
        for sha in &good {
            assert!(b.store.blob_path(sha).unwrap().is_file(), "{what}");
        }
    }
    // Filed once more without the mistake, it gets the number that nobody used.
    let id = b
        .store
        .create_issue(&owner_ctx(), with_everything(&b, &a), false);
    assert_eq!(id.unwrap(), "TST-1");
    assert_eq!(waiting(&b), [""; 0]);
}

/// A second team, and the number of one of its statuses.
fn seed_team(b: &Bench) -> i64 {
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    status(b, "OTH", "todo")
}

/// A file of which the disk has something else than was sent.
#[test]
fn a_file_that_is_damaged_leaves_nothing_either() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let mut new = with_everything(&b, &a);
    let damaged = sent(&b, &owner_ctx(), "last.txt", b"As it was sent.");
    let path = b.store.blob_path(&damaged.sha).unwrap();
    let mut permissions = std::fs::metadata(&path).unwrap().permissions();
    #[allow(clippy::permissions_set_readonly_false)]
    permissions.set_readonly(false);
    std::fs::set_permissions(&path, permissions).unwrap();
    std::fs::write(&path, b"Something else.").unwrap();
    new.files.push(damaged);
    let before = counts(&b);
    let refused = b.store.create_issue(&owner_ctx(), new, false);
    assert_eq!(
        invalid(refused),
        "The stored file with that hash is damaged: what is in it no longer matches the hash. \
         Save the file again, then attach it."
    );
    assert_eq!(counts(&b), before);
}

#[test]
fn sent_twice_with_the_same_request_it_is_there_once() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let new = with_everything(&b, &a);
    let ctx = owner_ctx();
    let first = b.store.create_issue(&ctx, new.clone(), false).unwrap();
    let after = counts(&b);
    let again = b.store.create_issue(&ctx, new.clone(), false).unwrap();
    assert_eq!((again.as_str(), counts(&b)), (first.as_str(), after));
    assert_eq!(view(&b, &first).attachments.len(), 2);
    // Another request with the same words is another issue, which is why it looks like a copy.
    let copy = b.store.create_issue(&owner_ctx(), new, false).unwrap_err();
    assert!(matches!(copy, CoreError::StandDown { .. }), "{copy:?}");
    assert_eq!(counts(&b), after);
}

/// The history offers no Undo beside a filing: the trash is for that, and there it is shown
/// first what goes along.
#[test]
fn the_history_shows_no_undo_beside_a_filing() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let at = newest_event(&b);
    let new = with_everything(&b, &a);
    b.store.create_issue(&owner_ctx(), new, false).unwrap();
    b.store
        .create_issue(&a.ctx(), new_issue("By an agent"), false)
        .unwrap();
    let lines = lines_after(&b, at);
    assert_eq!(lines.len(), 7);
    assert_eq!(lines[0].what, "issue.create");
    assert!(lines.iter().all(|line| !line.can_undo), "{lines:?}");
    // What came along with it says the same: the filing itself has no Undo here to point to.
    let (of_the_owner, of_the_agent) = lines.split_at(6);
    for line in of_the_owner {
        assert_eq!(
            line.why_not.as_deref(),
            Some("To remove this issue, move it to Trash."),
            "{line:?}"
        );
    }
    assert!(of_the_agent.iter().all(|line| line.why_not.is_some()));
}

const HAPPENED: &str = "You can’t undo creating TST-1 because it’s changed. Move it to Trash instead. \
                        You’ll see what else will move before you confirm.";

/// What the owner has just filed can be taken back by the event that the filing answered, for
/// "TST-1 is filed. Undo". One more brings all of it again.
#[test]
fn what_the_owner_has_just_filed_goes_back_as_a_whole_and_comes_again() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let at = newest_event(&b);
    let mut new = with_everything(&b, &a);
    new.starts_on = Some("2027-01-07".into());
    let filed = b.store.file(&owner_ctx(), new, false, &[]).unwrap();
    let id = filed.id;
    let lines = lines_after(&b, at);
    // The others only came with it.
    let with_it = undo(&b, lines[1].event).unwrap_err().to_string();
    assert_eq!(
        with_it,
        "This was part of another change. Undo that change to undo both."
    );
    let before = common::asked::all(&b);
    let undone = undo(&b, filed.events[0]).unwrap();
    assert_eq!(undone.message, "TST-1 is in Trash.");
    // It shows nowhere, and the trash has it with all that is on it.
    assert!(b.store.view_issue(&id).is_err());
    let [binned] = &trashed(&b)[..] else {
        panic!("{:?}", trashed(&b))
    };
    assert_eq!(
        (binned.kind, binned.id.as_str()),
        (TrashKind::Issue, "TST-1")
    );
    assert_eq!(binned.holds.files, 2);
    // Taking that back brings it again as it was filed.
    let again = undo(&b, undone.events[0]).unwrap();
    assert_eq!(common::asked::all(&b), before);
    let issue = view(&b, &id);
    assert_eq!(issue.status_kind, "review");
    assert_eq!((issue.owners.len(), issue.attachments.len()), (2, 2));
    assert_eq!(issue.starts_on.as_deref(), Some("2027-01-07"));
    assert_eq!(issue.due_on.as_deref(), Some("2027-01-31"));
    // Going back and forth like this isn't something that has happened to it: both ways
    // are still open, by the newest event and by the first.
    undo(&b, again.events[0]).unwrap();
    assert!(b.store.view_issue(&id).is_err());
    let back = newest_event(&b);
    undo(&b, back).unwrap();
    undo(&b, filed.events[0]).unwrap();
    assert!(b.store.view_issue(&id).is_err());
}

/// As soon as something has happened to the issue, the filing isn't taken back any more,
/// and nobody is asked: the trash shows first what goes along.
#[test]
fn once_something_has_happened_to_it_a_filing_isnt_taken_back() {
    type Happens = fn(&Bench, &Agent, &str);
    let cases: [(&str, Happens); 10] = [
        ("a claim", |b, a, id| {
            b.store.claim(&a.ctx(), id, false, &[]).unwrap();
        }),
        ("a claim that is over", |b, a, id| {
            b.store.claim(&a.ctx(), id, false, &[]).unwrap();
            b.store.unclaim(&a.ctx(), id, None).unwrap();
        }),
        ("a comment", |b, a, id| {
            b.store.comment(&a.ctx(), id, "Seen.").unwrap();
        }),
        ("a file", |b, a, id| {
            attach(b, &a.ctx(), id, "notes.txt", b"Notes.");
        }),
        ("a web link", |b, _, id| {
            b.store
                .add_link(&owner_ctx(), id, "https://example.org", "More")
                .unwrap();
        }),
        ("a tie", |b, _, id| {
            let other = create(b, new_issue("Another one"));
            b.store.relate(&owner_ctx(), &other, "blocks", id).unwrap();
        }),
        ("a part", |b, a, id| {
            let part = NewIssue {
                parent: Some(id.into()),
                ..new_issue("A part of it")
            };
            b.store.create_issue(&a.ctx(), part, false).unwrap();
        }),
        ("a question", |b, a, id| {
            b.store.ask(&a.ctx(), question(id)).unwrap();
        }),
        ("another title", |b, _, id| {
            let what = What::Issue(id.into());
            let title = edit(what, Field::Title, json!("Soon changed"), json!("Changed"));
            b.store.edit(&owner_ctx(), &[title]).unwrap();
        }),
        ("the trash and back by hand", |b, _, id| {
            b.store.trash(&owner_ctx(), TrashKind::Issue, id).unwrap();
            b.store
                .put_back(&owner_ctx(), TrashKind::Issue, id)
                .unwrap();
        }),
    ];
    for (what, happens) in cases {
        let b = Bench::quick();
        let a = b.agent("agent-a", "one");
        let new = new_issue("Soon changed");
        let filed = b.store.file(&owner_ctx(), new, false, &[]).unwrap();
        // The newest put-back and the original filing must make the same decision.
        let mut back = filed.events[0];
        for _ in 0..3 {
            let gone = undo(&b, back).unwrap();
            back = undo(&b, gone.events[0]).unwrap().events[0];
        }
        happens(&b, &a, &filed.id);
        let after = (common::asked::all(&b), newest_event(&b));
        for event in [filed.events[0], back] {
            assert_eq!(invalid(undo(&b, event)), HAPPENED, "{what}");
            // And no yes changes that.
            let anyway = b.store.undo(&owner_ctx(), event, Some("yes"));
            assert_eq!(invalid(anyway), HAPPENED, "{what}");
        }
        assert_eq!((common::asked::all(&b), newest_event(&b)), after, "{what}");
    }
    // One that went into the trash by hand is there already, and that is all there is to say.
    let b = Bench::quick();
    let filed = b
        .store
        .file(&owner_ctx(), new_issue("Soon gone"), false, &[]);
    let filed = filed.unwrap();
    b.store
        .trash(&owner_ctx(), TrashKind::Issue, &filed.id)
        .unwrap();
    let there = invalid(undo(&b, filed.events[0]));
    assert_eq!(there, "TST-1 is already in Trash.");
}

/// What an agent filed isn't the owner's to take back like this. The trash is for that.
#[test]
fn what_an_agent_filed_cant_be_taken_back() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let at = newest_event(&b);
    let new = NewIssue {
        files: vec![sent(&b, &a.ctx(), "notes.txt", b"Notes.")],
        ..new_issue("By an agent")
    };
    let filed = b.store.file(&a.ctx(), new, false, &[]).unwrap();
    assert_eq!((filed.id.as_str(), filed.events.len()), ("TST-1", 0));
    let made = events_after(&b, at);
    assert_eq!(made[0].kind, "issue.create");
    let refused = b.store.undo(&a.ctx(), made[0].id, None);
    assert!(
        matches!(refused, Err(CoreError::Forbidden(_))),
        "{refused:?}"
    );
    assert_eq!(
        invalid(undo(&b, made[0].id)),
        "You can't undo creating an item. Move it to Trash instead."
    );
    assert_eq!(view(&b, &filed.id).attachments.len(), 1);
    assert!(trashed(&b).is_empty());
}

/// The window says "TST-1 is filed. Undo", so it has to hear which event that is.
#[test]
fn whoever_files_for_the_window_hears_the_event_too() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let new = with_everything(&b, &a);
    let at = newest_event(&b);
    let ctx = owner_ctx();
    let filed = b.store.file(&ctx, new.clone(), false, &[]).unwrap();
    let made = events_after(&b, at);
    assert_eq!(made[0].kind, "issue.create");
    assert_eq!(
        (filed.id.as_str(), &filed.events[..]),
        ("TST-1", &[made[0].id][..])
    );
    // The same request once more hears the same, and nothing is there twice.
    let after = counts(&b);
    let again = b.store.file(&ctx, new.clone(), false, &[]).unwrap();
    assert_eq!((again, counts(&b)), (filed.clone(), after));
    // Whoever only asks for the ID gets the same issue for the same request.
    assert_eq!(
        b.store.create_issue(&ctx, new.clone(), false).unwrap(),
        filed.id
    );
    assert_eq!(counts(&b), after);
    // Even if the issue went into the trash before the window heard the answer.
    undo(&b, filed.events[0]).unwrap();
    let at = newest_event(&b);
    assert_eq!(b.store.file(&ctx, new, false, &[]).unwrap(), filed);
    assert_eq!(newest_event(&b), at);
    assert!(b.store.view_issue(&filed.id).is_err());
}

/// A new issue comes with so many files and no more, as every list has its end.
#[test]
fn a_new_issue_comes_with_fifty_files_at_most() {
    let b = Bench::quick();
    let one = sent(&b, &owner_ctx(), "one.txt", b"The same in all of them.");
    let files = |count: usize| -> Vec<NewFile> {
        let named = |at: usize| NewFile {
            name: format!("file-{at}.txt"),
            sha: one.sha.clone(),
        };
        (0..count).map(named).collect()
    };
    let before = counts(&b);
    let too_many = NewIssue {
        files: files(51),
        ..new_issue("Too many")
    };
    assert_eq!(
        invalid(b.store.create_issue(&owner_ctx(), too_many, false)),
        "Attach up to 50 files when creating an issue. Attach the rest afterward."
    );
    assert_eq!((counts(&b), waiting(&b).len()), (before, 1));
    let enough = NewIssue {
        files: files(50),
        ..new_issue("Just enough")
    };
    let id = b.store.create_issue(&owner_ctx(), enough, false).unwrap();
    assert_eq!(view(&b, &id).attachments.len(), 50);
}

/// What a new issue waits for comes with it in the same step. So it is there or not with the
/// issue: a break leaves neither, and one undo takes both back.
#[test]
fn what_a_new_issue_waits_for_comes_and_goes_with_it() {
    let b = Bench::quick();
    let first = b.issue("First");
    let blocks = |id: &str| -> Vec<String> {
        let ties = view(&b, id).links.into_iter();
        let these = ties.filter(|tie| tie.kind == "blocks");
        these.map(|tie| tie.issue).collect()
    };
    // One that it can't wait for: nothing is left, and the number is the next one's.
    let before = counts(&b);
    let nowhere = ["TST-99".to_owned()];
    let refused = b
        .store
        .file(&owner_ctx(), new_issue("Waits"), false, &nowhere);
    assert!(refused.is_err(), "{refused:?}");
    assert_eq!(counts(&b), before);
    let waits_for = [first.clone()];
    let filed = b
        .store
        .file(&owner_ctx(), new_issue("Waits"), false, &waits_for)
        .unwrap();
    assert_eq!((filed.id.as_str(), filed.events.len()), ("TST-2", 1));
    assert_eq!(view(&b, &filed.id).blocked_by, [first.as_str()]);
    assert_eq!(blocks(&first), ["TST-2"]);
    // That it waits from the start isn't something that has happened to it since.
    let undone = undo(&b, filed.events[0]).unwrap();
    assert_eq!(undone.message, "TST-2 is in Trash.");
    assert_eq!(blocks(&first), [""; 0]);
    undo(&b, undone.events[0]).unwrap();
    assert_eq!(view(&b, &filed.id).blocked_by, [first.as_str()]);
    assert_eq!(blocks(&first), ["TST-2"]);
}

/// The same name twice is the same file in two versions, as when files are attached later.
#[test]
fn two_files_with_one_name_are_two_versions() {
    let b = Bench::quick();
    let new = NewIssue {
        files: vec![
            sent(&b, &owner_ctx(), "plan.md", b"First."),
            sent(&b, &owner_ctx(), "Plan.md", b"Second."),
        ],
        ..new_issue("Twice")
    };
    let id = b.store.create_issue(&owner_ctx(), new, false).unwrap();
    let [file] = &view(&b, &id).attachments[..] else {
        panic!("{:?}", view(&b, &id).attachments)
    };
    assert_eq!((file.name.as_str(), file.versions.len()), ("plan.md", 2));
}

#[test]
fn a_filing_keeps_its_answer_after_emptying_the_trash() {
    let b = Bench::quick();
    let agent = b.agent("agent-a", "one").ctx();
    let owner = owner_ctx();
    let create = || b.store.create_issue(&agent, new_issue("One"), true);
    let file = || b.store.file(&owner, new_issue("Two"), true, &[]);
    let id = create().unwrap();
    let filed = file().unwrap();
    let other = b.issue("Another");
    common::bin::trash(&b, TrashKind::Issue, &other);
    common::bin::empty(&b, &[(TrashKind::Issue, &other)]);
    let before = counts(&b);
    let again = (create(), file());
    assert_eq!(again.0.unwrap(), id);
    assert_eq!(again.1.unwrap(), filed);
    assert_eq!(counts(&b), before);
}

#[test]
fn history_stops_offering_undo_after_a_restored_filing_changes() {
    let b = Bench::quick();
    let filed = b
        .store
        .file(&owner_ctx(), new_issue("Only"), false, &[])
        .unwrap();
    let back = undo(&b, filed.events[0]).unwrap();
    let restored = undo(&b, back.events[0]).unwrap();
    let event = restored.events[0];
    assert!(lines_after(&b, event - 1)[0].can_undo);
    b.store.comment(&owner_ctx(), &filed.id, "Later").unwrap();
    assert!(undo(&b, event).is_err());
    let history = lines_after(&b, event - 1);
    assert!(!history[0].can_undo, "{:?}", history[0]);
    assert_eq!(
        history[0].why_not.as_deref(),
        Some("To remove this issue, move it to Trash.")
    );
}
