//! Changing one issue together with what it waits for: all of it in one step, or nothing.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::edits::{
    all_there_is, change, change_it, difference, kinds, left, new_project, nothing_changes,
};
use common::{new_issue, seed};
use nonlinear_core::testing::{Agent, Bench, owner_ctx};
use nonlinear_core::{Change, CoreError, Ctx, Edit, Field, IssueView, What};
use serde_json::json;

fn view(b: &Bench, id: &str) -> IssueView {
    b.store.view_issue(id).unwrap()
}

fn claim(b: &Bench, agent: &Agent, id: &str) {
    b.store.claim(&agent.ctx(), id, false, &[]).unwrap();
}

/// Says what `id` waits for from now on, and what not any more.
fn waits(
    b: &Bench,
    ctx: &Ctx,
    id: &str,
    changes: &[Change],
    [on, off]: [&[&str]; 2],
) -> Result<Vec<i64>, CoreError> {
    let ids = |ids: &[&str]| ids.iter().map(|id| (*id).to_owned()).collect::<Vec<_>>();
    b.store.edit_issue(
        ctx,
        id,
        changes,
        [(&ids(on), &ids(off)), (&[], &[]), (&[], &[])],
        false,
    )
}

fn urgent() -> [Change; 1] {
    [change(Field::Priority, json!(0), json!(1))]
}

#[test]
fn an_edit_after_the_owner_trashed_the_claimed_issue_says_why_it_ended() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("One");
    claim(&b, &a, &id);
    common::bin::trash(&b, nonlinear_core::TrashKind::Issue, &id);
    let error = waits(&b, &a.ctx(), &id, &urgent(), [&[], &[]]).unwrap_err();
    let CoreError::StandDown { code, detail, .. } = error else {
        panic!("{error:?}");
    };
    assert_eq!(code, nonlinear_core::StandDownCode::ClaimEnded);
    assert_eq!(detail["in_the_trash"], true);
}

#[test]
fn fields_and_what_blocks_it_change_in_one_step() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let (mine, one, two) = (b.issue("Mine"), b.issue("One"), b.issue("Two"));
    claim(&b, &a, &mine);
    let edit = |on: &[&str], off: &[&str]| {
        left(&b, || {
            waits(&b, &a.ctx(), &mine, &urgent(), [on, off]).unwrap()
        })
    };
    let (said, events) = edit(&[&one, &two], &[]);
    assert_eq!(
        kinds(&events),
        [
            "issue.priority",
            "issue.relate",
            "issue.relate",
            "issue.relate",
            "issue.relate"
        ]
    );
    // Only what is in this issue's own history. The other ends have theirs.
    assert_eq!(said, [events[0].id, events[2].id, events[4].id]);
    let issue = view(&b, &mine);
    assert_eq!(issue.priority, 1);
    assert_eq!(issue.blocked_by, [one.as_str(), two.as_str()]);

    // Once more, and it is so already.
    let (said, events) = edit(&[&one, &two], &[]);
    assert_eq!((said.len(), events.len()), (0, 0));

    let (said, events) = edit(&[], &[&one]);
    assert_eq!(kinds(&events), ["issue.unrelate", "issue.unrelate"]);
    assert_eq!(said.len(), 1);
    assert_eq!(view(&b, &mine).blocked_by, [two.as_str()]);
    let (said, events) = edit(&[], &[&one]);
    assert_eq!((said.len(), events.len()), (0, 0));
}

#[test]
fn what_is_refused_about_the_one_leaves_the_other_as_it_was() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let (mine, next, last) = (b.issue("Mine"), b.issue("Next"), b.issue("Last"));
    claim(&b, &a, &mine);
    for (from, to) in [(&mine, &next), (&next, &last)] {
        b.store.relate(&owner_ctx(), from, "blocks", to).unwrap();
    }
    let labeled = [
        change(Field::Priority, json!(0), json!(1)),
        change(
            Field::Labels,
            json!(null),
            json!({ "add": ["New one"], "remove": [] }),
        ),
    ];
    for (on, off, why) in [
        (
            &[last.as_str()][..],
            &[][..],
            "That would make a circle: TST-3 blocks TST-1, which blocks TST-2, which blocks TST-3.",
        ),
        (&["TST-99"], &[], "There is no issue TST-99."),
        (&[], &["TST-99"], "There is no issue TST-99."),
        (&[mine.as_str()], &[], "TST-1 can't block itself."),
        (
            &["tst-3"],
            &["TST-3"],
            "This asks for TST-1 to be blocked by TST-3 and not to be. Say one of the two.",
        ),
    ] {
        let error = nothing_changes(&b, &a.ctx(), |ctx| {
            waits(&b, ctx, &mine, &labeled, [on, off])
        });
        assert_eq!(error.to_string(), why);
    }
    for (kind, what) in [
        ("related", "be related to"),
        ("duplicate", "be a duplicate of"),
    ] {
        let itself = |ctx: &Ctx| b.store.relate(ctx, &mine, kind, &mine);
        let error = nothing_changes(&b, &a.ctx(), itself);
        assert_eq!(error.to_string(), format!("TST-1 can't {what} itself."));
    }
    // The other way round: what blocks it is fine, and the field isn't.
    let other = b.issue("Another");
    let stale = [change(Field::Priority, json!(3), json!(1))];
    let error = nothing_changes(&b, &a.ctx(), |ctx| {
        waits(&b, ctx, &mine, &stale, [&[&other], &[]])
    });
    assert!(matches!(error, CoreError::Changed { .. }), "{error:?}");
}

/// Being allowed to change the other one isn't enough here, as it is for a tie by itself.
#[test]
fn an_agent_says_what_blocks_only_an_issue_that_it_may_change() {
    let b = Bench::quick();
    let (a, z) = (b.agent("agent-a", "one"), b.agent("agent-b", "one"));
    let (mine, theirs, nobodys) = (b.issue("Mine"), b.issue("Theirs"), b.issue("Nobody's"));
    claim(&b, &a, &mine);
    claim(&b, &z, &theirs);
    let tries = [
        (&theirs, "\"agent-b\" has TST-2, so only"),
        (&nobodys, "You neither have TST-3 nor filed it"),
    ];
    for (id, why) in tries {
        for ties in [
            [&[mine.as_str()][..], &[][..]],
            [&[], &[mine.as_str()]],
            // Nothing at all is asked for, and it still isn't theirs to change.
            [&[], &[]],
        ] {
            let error = nothing_changes(&b, &a.ctx(), |ctx| waits(&b, ctx, id, &[], ties));
            assert!(error.to_string().starts_with(why), "{error}");
        }
    }
    waits(&b, &a.ctx(), &mine, &[], [&[&theirs, &nobodys], &[]]).unwrap();
    // Taking away what somebody else said is fine on an issue of its own.
    waits(&b, &a.ctx(), &mine, &[], [&[], &[&theirs]]).unwrap();
    assert_eq!(view(&b, &mine).blocked_by, [nobodys.as_str()]);
}

/// Nobody sees such a tie, but it is there again once the issue comes back.
#[test]
fn a_tie_to_an_issue_in_the_trash_can_be_taken_away() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let (mine, gone, other) = (b.issue("Mine"), b.issue("Gone"), b.issue("Another"));
    claim(&b, &a, &mine);
    let tie = |to: &str| {
        b.store.relate(&owner_ctx(), &gone, "blocks", to).unwrap();
    };
    let ties = || row_count(&b);
    let trash = |at: &str| {
        let sql = format!("UPDATE issues SET trashed_at = {at} WHERE title = 'Gone'");
        seed(&b, "trash", &sql);
    };
    tie(&mine);
    trash("1");
    let error = nothing_changes(&b, &a.ctx(), |ctx| {
        waits(&b, ctx, &mine, &[], [&[&gone], &[]])
    });
    assert_eq!(error.to_string(), "TST-2 is in the trash.");
    waits(&b, &a.ctx(), &mine, &urgent(), [&[], &[&gone]]).unwrap();
    assert_eq!((view(&b, &mine).priority, ties()), (1, 0));

    // The same by itself, from either end.
    for (from, kind, to) in [(&gone, "blocks", &mine), (&mine, "duplicate", &gone)] {
        trash("NULL");
        b.store.relate(&owner_ctx(), from, kind, to).unwrap();
        trash("1");
        b.store.unrelate(&a.ctx(), from, kind, to).unwrap();
        assert_eq!(ties(), 0);
    }
    // To have filed the one in the trash gives no say about the other.
    trash("NULL");
    tie(&other);
    trash("1");
    let filed = format!(
        "UPDATE issues SET created_by = 'crew:{}' WHERE title = 'Gone'",
        a.id
    );
    seed(&b, "filed", &filed);
    let error = nothing_changes(&b, &a.ctx(), |ctx| {
        b.store.unrelate(ctx, &gone, "blocks", &other)
    });
    assert!(
        error
            .to_string()
            .starts_with("You neither have TST-3 nor filed it"),
        "{error}"
    );
}

/// Nobody has to put an issue back first, to take back what was said of another one.
#[test]
fn a_tie_goes_back_also_if_the_other_issue_is_in_the_trash() {
    let b = Bench::quick();
    let (one, two) = (b.issue("One"), b.issue("Two"));
    let trash = |id: &str, at: &str| {
        let number = id.trim_start_matches("TST-");
        let sql = format!("UPDATE issues SET trashed_at = {at} WHERE number = {number}");
        seed(&b, "trash", &sql);
    };
    let undo = |event: i64| b.store.undo(&owner_ctx(), event, None);
    for kind in ["blocks", "related", "duplicate"] {
        for gone in [&one, &two] {
            let put = b.store.relate(&owner_ctx(), &one, kind, &two).unwrap();
            trash(gone, "1");
            let undone = undo(put[0]).unwrap();
            assert_eq!(row_count(&b), 0, "{kind}, {gone}");
            // And there again, which is the other direction.
            let again = undo(undone.events[0]).unwrap();
            let wait = format!("until {gone} is out of the trash");
            assert!(again.message.contains(&wait), "{}", again.message);
            assert!(!undone.message.contains(&wait));
            assert_eq!(row_count(&b), 1, "{kind}, {gone}");
            trash(gone, "NULL");

            let off = b.store.unrelate(&owner_ctx(), &one, kind, &two).unwrap();
            trash(gone, "1");
            let again = undo(off[0]).unwrap();
            assert!(again.message.contains(&wait), "{}", again.message);
            trash(gone, "NULL");
            let links = view(&b, &one).links;
            assert_eq!(links.len(), 1, "{kind}, {gone}");
            assert_eq!(links[0].issue, two);
            assert_eq!(view(&b, &two).links[0].issue, one);

            // Nobody would see anything of it.
            let off = b.store.unrelate(&owner_ctx(), &one, kind, &two).unwrap();
            for id in [&one, &two] {
                trash(id, "1");
            }
            let error = nothing_changes(&b, &owner_ctx(), |ctx| b.store.undo(ctx, off[0], None));
            assert_eq!(error.to_string(), "TST-1 is in the trash.");
            for id in [&one, &two] {
                trash(id, "NULL");
            }
        }
    }
    // It holds up the other one again once it is back, so a circle is refused as always.
    let off = b.store.relate(&owner_ctx(), &one, "blocks", &two).unwrap();
    let undone = undo(off[0]).unwrap();
    b.store.relate(&owner_ctx(), &two, "blocks", &one).unwrap();
    trash(&two, "1");
    let error = nothing_changes(&b, &owner_ctx(), |ctx| {
        b.store.undo(ctx, undone.events[0], None)
    });
    assert!(
        error.to_string().starts_with("That would make a circle: "),
        "{error}"
    );
}

fn row_count(b: &Bench) -> i64 {
    let sql = "SELECT count(*) FROM relations";
    b.store
        .read(|c| Ok(c.query_row(sql, [], |r| r.get(0))?))
        .unwrap()
}

#[test]
fn an_agent_puts_its_issue_into_a_project_of_its_team() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let project = b
        .store
        .add_project(&owner_ctx(), new_project("Here"))
        .unwrap();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let mut there = new_project("There");
    there.team = "OTH".into();
    let there = b.store.add_project(&owner_ctx(), there).unwrap();
    let id = b.issue("Mine");
    let put =
        |from: Option<i64>, to: Option<i64>| vec![change(Field::Project, json!(from), json!(to))];
    let error = nothing_changes(&b, &a.ctx(), |ctx| {
        waits(&b, ctx, &id, &put(None, Some(project)), [&[], &[]])
    });
    let why = "You neither have TST-1 nor filed it";
    assert!(error.to_string().starts_with(why), "{error}");
    claim(&b, &a, &id);
    for to in [Some(project), None] {
        let from = view(&b, &id).project;
        waits(&b, &a.ctx(), &id, &put(from, to), [&[], &[]]).unwrap();
        assert_eq!(view(&b, &id).project, to);
    }
    nothing_changes(&b, &a.ctx(), |ctx| {
        waits(&b, ctx, &id, &put(None, Some(there)), [&[], &[]])
    });
}

#[test]
fn a_new_issue_says_what_it_waits_for_or_isnt_filed() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let (one, two) = (b.issue("One"), b.issue("Two"));
    let file = |ctx: &Ctx, title: &str, on: &[&String]| {
        let on: Vec<String> = on.iter().map(|id| (*id).clone()).collect();
        b.store.file_issue(ctx, new_issue(title), false, &on)
    };
    let id = file(&a.ctx(), "It waits", &[&one, &two, &one]).unwrap();
    assert_eq!(view(&b, &id).blocked_by, [one.as_str(), two.as_str()]);
    let nobody = "TST-99".to_owned();
    let error = nothing_changes(&b, &a.ctx(), |ctx| {
        file(ctx, "For what isn't there", &[&one, &nobody])
    });
    assert_eq!(error.to_string(), "There is no issue TST-99.");
    // Its number wasn't used up.
    let next = file(&a.ctx(), "The next one", &[]).unwrap();
    assert_eq!(next, "TST-4");
}

/// Whichever line of the history the owner points at, all that the command did goes back.
#[test]
fn a_step_with_fields_and_ties_goes_back_whole_and_there_again() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let (mine, one, two) = (b.issue("Mine"), b.issue("One"), b.issue("Two"));
    claim(&b, &a, &mine);
    b.store.relate(&owner_ctx(), &one, "blocks", &mine).unwrap();
    let before = all_there_is(&b);
    let ties = [&[two.as_str()][..], &[&one]];
    let (said, events) = left(&b, || waits(&b, &a.ctx(), &mine, &urgent(), ties).unwrap());
    assert_eq!(said.len(), 3, "{events:?}");
    let after = all_there_is(&b);
    for event in said {
        let undone = b.store.undo(&owner_ctx(), event, None).unwrap();
        assert_eq!(difference(&before, &all_there_is(&b)), [""; 0]);
        let again = undone.events[0];
        b.store.undo(&owner_ctx(), again, None).unwrap();
        assert_eq!(difference(&after, &all_there_is(&b)), [""; 0]);
    }
}

/// A request that comes again gets its first answer, but only if it is the same one.
#[test]
fn what_blocks_an_issue_belongs_to_the_request() {
    let b = Bench::quick();
    let (mine, one, two) = (b.issue("Mine"), b.issue("One"), b.issue("Two"));
    let again = || Ctx {
        request_id: Some(uuid::Uuid::new_v4()),
        ..owner_ctx()
    };
    let refused = |answer: Result<(), CoreError>| {
        let why = answer.unwrap_err().to_string();
        assert!(why.contains("request"), "{why}");
    };
    let ctx = again();
    let first = waits(&b, &ctx, &mine, &[], [&[&one], &[]]).unwrap();
    assert_eq!(waits(&b, &ctx, &mine, &[], [&[&one], &[]]).unwrap(), first);
    refused(waits(&b, &ctx, &mine, &[], [&[&two], &[]]).map(drop));
    refused(waits(&b, &ctx, &mine, &[], [&[&one], &[&two]]).map(drop));
    assert_eq!(view(&b, &mine).blocked_by, [one.as_str()]);

    let ctx = again();
    let file = |on: &String| {
        let on = std::slice::from_ref(on);
        b.store.file_issue(&ctx, new_issue("New"), false, on)
    };
    let id = file(&one).unwrap();
    assert_eq!(file(&one).unwrap(), id);
    refused(file(&two).map(drop));
}

#[test]
fn one_call_has_a_limit() {
    let b = Bench::quick();
    let id = b.issue("Mine");
    let other = b.issue("Another");
    let limit = "At most 1,000 things can be changed at once. Change them in several steps.";
    let many: Vec<Change> = std::iter::repeat_n(urgent(), 1001).flatten().collect();
    let ids: Vec<&str> = std::iter::repeat_n(other.as_str(), 1001).collect();
    for (changes, ties) in [
        (&many[..], [&[][..], &[]]),
        (&[], [&ids[..], &[]]),
        (&[], [&[], &ids[..]]),
        // All of it together counts.
        (&many[..600], [&ids[..300], &ids[..300]]),
    ] {
        let try_it = |ctx: &Ctx| waits(&b, ctx, &id, changes, ties);
        assert_eq!(nothing_changes(&b, &owner_ctx(), try_it).to_string(), limit);
    }
    waits(&b, &owner_ctx(), &id, &[], [&ids[..1000], &[]]).unwrap();
}

#[test]
fn a_list_of_projects_leaves_out_the_trash() {
    let b = Bench::quick();
    let add = |name: &str| {
        b.store
            .add_project(&owner_ctx(), new_project(name))
            .unwrap()
    };
    let (here, gone) = (add("Here"), add("Gone"));
    for title in ["There", "Trashed"] {
        let mut new = new_issue(title);
        new.project = Some(here);
        b.store.create_issue(&owner_ctx(), new, true).unwrap();
    }
    seed(
        &b,
        "one",
        &format!("UPDATE projects SET trashed_at = 1 WHERE id = {gone}"),
    );
    seed(
        &b,
        "two",
        "UPDATE issues SET trashed_at = 1 WHERE title = 'Trashed'",
    );
    // Nor does a project show whose whole team is there.
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let mut other = new_project("Elsewhere");
    other.team = "OTH".into();
    b.store.add_project(&owner_ctx(), other).unwrap();
    assert_eq!(b.store.projects(&owner_ctx()).unwrap().len(), 2);
    let gone = "UPDATE teams SET trashed_at = 1 WHERE prefix = 'OTH'";
    seed(&b, "three", gone);
    let there = b.store.projects(&owner_ctx()).unwrap();
    let lines: Vec<(i64, u32)> = there.iter().map(|line| (line.id, line.open)).collect();
    assert_eq!(lines, [(here, 1)]);
}

#[test]
fn only_undoing_the_first_outside_edit_can_clear_the_mark() {
    for later in [false, true] {
        let b = Bench::quick();
        let id = b.issue("One");
        let title = change(Field::Title, json!("One"), json!("Another"));
        let events = b
            .store
            .edit_issue(&owner_ctx(), &id, &[title], Default::default(), true)
            .unwrap();
        let desc = change(Field::Description, json!(""), json!("Later"));
        let more = b
            .store
            .edit_issue(&owner_ctx(), &id, &[desc], Default::default(), later)
            .unwrap();
        assert_eq!(more.len(), 1);
        let undo = b.store.undo(&owner_ctx(), events[0], None).unwrap();
        assert_eq!(view(&b, &id).outside, later);
        for line in b.store.history(Some(&id), None, 20).unwrap() {
            if line.before.as_deref() == Some("Another") || line.after.as_deref() == Some("Another")
            {
                assert!(line.outside, "{line:?}");
            }
        }
        b.store.undo(&owner_ctx(), undo.events[0], None).unwrap();
        assert!(view(&b, &id).outside);
    }
}

#[test]
fn linking_to_an_issue_does_not_confirm_its_outside_mark() {
    let b = Bench::quick();
    let id = b.issue("One");
    let other = b.issue("Two");
    let title = change(Field::Title, json!("One"), json!("Another"));
    let first = b
        .store
        .edit_issue(&owner_ctx(), &id, &[title], Default::default(), true)
        .unwrap();
    let desc = change(Field::Description, json!(""), json!("Later"));
    b.store
        .edit_issue(
            &owner_ctx(),
            &other,
            &[desc],
            [(&[], &[]), (std::slice::from_ref(&id), &[]), (&[], &[])],
            true,
        )
        .unwrap();
    b.store.undo(&owner_ctx(), first[0], None).unwrap();
    assert!(!view(&b, &id).outside);
    assert!(view(&b, &other).outside);
}

#[test]
fn a_mark_can_be_taken_back_after_the_title_returns() {
    take_back_mark_after_return(Field::Title);
}

#[test]
fn a_mark_can_be_taken_back_after_the_description_returns() {
    take_back_mark_after_return(Field::Description);
}

fn take_back_mark_after_return(field: Field) {
    let b = Bench::quick();
    let mut new = new_issue("X");
    new.description = "X".into();
    let id = common::create(&b, new);
    let edit = |to, outside| {
        let words = change(field, json!("X"), json!(to));
        b.store
            .edit_issue(&owner_ctx(), &id, &[words], Default::default(), outside)
            .unwrap()[0]
    };
    let mark = edit("X", true);
    let replacement = edit("Y", false);
    b.store.undo(&owner_ctx(), replacement, None).unwrap();
    let issue = view(&b, &id);
    assert_eq!((&*issue.title, &*issue.description), ("X", "X"));
    assert!(issue.outside);
    let undone = b.store.undo(&owner_ctx(), mark, None).unwrap();
    assert!(!undone.events.is_empty(), "{}", undone.message);
    assert!(
        undone
            .message
            .contains("Removed the warning about outside text")
    );
    assert!(!view(&b, &id).outside);
}

#[test]
fn undoing_a_replacement_brings_back_the_warning_on_unchanged_words() {
    for undo_mark in [false, true] {
        let b = Bench::quick();
        let id = b.issue("One");
        let edit = |to, outside| {
            let title = change(Field::Title, json!("One"), json!(to));
            b.store
                .edit_issue(&owner_ctx(), &id, &[title], Default::default(), outside)
                .unwrap()[0]
        };
        let mark = edit("One", true);
        let replacement = edit("My words", false);
        if undo_mark {
            b.store.undo(&owner_ctx(), mark, None).unwrap();
            assert!(!view(&b, &id).outside);
        }
        b.store.undo(&owner_ctx(), replacement, None).unwrap();
        let issue = view(&b, &id);
        assert_eq!(issue.title, "One");
        assert!(issue.outside, "undo_mark = {undo_mark}");
    }
}

#[test]
fn an_unchanged_second_field_keeps_its_warning_without_taking_a_history_line() {
    for (first, second) in [
        (Field::Description, Field::Title),
        (Field::Title, Field::Description),
    ] {
        let b = Bench::quick();
        let id = b.issue("One");
        let edit = |field, to| {
            let from = if field == Field::Title { "One" } else { "" };
            let change = change(field, json!(from), json!(to));
            b.store
                .edit_issue(&owner_ctx(), &id, &[change], Default::default(), true)
                .unwrap()
        };
        let original = edit(first, "From outside");
        let same = if second == Field::Title { "One" } else { "" };
        let before = common::newest_event(&b);
        assert!(edit(second, same).is_empty());
        let confirmation = common::newest_event(&b);
        assert!(confirmation > before);
        assert!(edit(second, same).is_empty());
        assert_eq!(common::newest_event(&b), confirmation);
        for about in [Some(id.as_str()), None] {
            let page = b.store.history(about, None, 1).unwrap();
            assert_eq!(page[0].event, before);
        }
        let why = b.store.undo(&owner_ctx(), confirmation, None).unwrap_err();
        assert!(why.to_string().contains("already marked"), "{why}");
        b.store.undo(&owner_ctx(), original[0], None).unwrap();
        assert!(view(&b, &id).outside);
    }
}

#[test]
fn marking_alone_changes_the_time_and_can_be_undone() {
    let b = Bench::quick();
    let id = b.issue("One");
    let before = view(&b, &id).updated_at;
    b.clock.advance(100);
    let same = change(Field::Title, json!("One"), json!("One"));
    assert!(
        b.store
            .edit_issue(&owner_ctx(), &id, &urgent(), Default::default(), true)
            .is_err()
    );
    let mark = b
        .store
        .edit_issue(
            &owner_ctx(),
            &id,
            std::slice::from_ref(&same),
            Default::default(),
            true,
        )
        .unwrap();
    assert!(view(&b, &id).updated_at > before);
    assert_eq!(mark.len(), 1);
    b.store.undo(&owner_ctx(), mark[0], None).unwrap();
    assert!(!view(&b, &id).outside);
    let again = b
        .store
        .edit_issue(
            &owner_ctx(),
            &id,
            std::slice::from_ref(&same),
            Default::default(),
            true,
        )
        .unwrap();
    let count = b.store.history(Some(&id), None, 20).unwrap().len();
    let last = common::newest_event(&b);
    assert!(
        b.store
            .edit_issue(&owner_ctx(), &id, &[same], Default::default(), true)
            .unwrap()
            .is_empty()
    );
    assert_eq!(b.store.history(Some(&id), None, 20).unwrap().len(), count);
    let after = common::newest_event(&b);
    b.store.undo(&owner_ctx(), again[0], None).unwrap();
    assert_eq!((after, view(&b, &id).outside), (last, false));
}

#[test]
fn stand_down_comes_before_outside_labels_and_areas() {
    let b = Bench::quick();
    let (a, other) = (b.agent("agent-a", "one"), b.agent("agent-b", "one"));
    let id = b.issue("One");
    claim(&b, &a, &id);
    for field in [
        change(Field::Labels, json!([]), json!({"add":["New"]})),
        change(Field::Area, json!(null), json!("New")),
    ] {
        let title = change(Field::Title, json!("One"), json!("Two"));
        let error = nothing_changes(&b, &other.ctx(), |ctx| {
            b.store
                .edit_issue(ctx, &id, &[title, field], Default::default(), true)
        });
        assert!(matches!(error, CoreError::StandDown { .. }), "{error}");
    }
}

#[test]
fn duplicates_cant_form_a_circle_by_either_door() {
    let b = Bench::quick();
    let [a, b2, c] = ["One", "Two", "Three"].map(|name| b.issue(name));
    let tie = |from, to| b.store.relate(&owner_ctx(), from, "duplicate", to).unwrap();
    tie(&a, &b2);
    tie(&b2, &c);
    for edit in [false, true] {
        let error = nothing_changes(&b, &owner_ctx(), |ctx| {
            if edit {
                b.store.edit_issue(
                    ctx,
                    &c,
                    &urgent(),
                    [(&[], &[]), (&[], &[]), (std::slice::from_ref(&a), &[])],
                    false,
                )
            } else {
                b.store.relate(ctx, &c, "duplicate", &a)
            }
        });
        assert_eq!(
            error.to_string(),
            "That would make a circle: TST-3 is a duplicate of TST-1, which is a duplicate of TST-2, which is a duplicate of TST-3."
        );
    }
}

/// A field shows what isn't there as an empty text. Whoever saw that saw what is there.
#[test]
fn whoever_saw_an_empty_field_saw_that_nothing_is_there() {
    let b = Bench::quick();
    b.agent("agent-a", "one");
    let id = b.issue("Mine");
    let area = |from: &str, to: &str| {
        let changes = [change(Field::Area, json!(from), json!(to))];
        waits(&b, &owner_ctx(), &id, &changes, [&[], &[]])
    };
    assert_eq!(view(&b, &id).area, None);
    area("", "the core").unwrap();
    assert_eq!(view(&b, &id).area.as_deref(), Some("the core"));
    // Something is there now. An empty text isn't that.
    let refused = area("", "the page").unwrap_err();
    assert!(
        matches!(&refused, CoreError::Changed { field: Field::Area, now, .. } if now == "the core"),
        "{refused:?}"
    );
    // The same for what a project has: what the one who gives out its work is called there.
    let project = b.store.add_project(&owner_ctx(), new_project("A project"));
    let project = What::Project(project.unwrap());
    let gives_out = change(Field::Orchestrator, json!(null), json!("agent-a"));
    let edit = Edit {
        what: project.clone(),
        changes: vec![gives_out],
    };
    b.store.edit(&owner_ctx(), &[edit]).unwrap();
    let called = |to: &str| {
        let (what, to) = (project.clone(), json!(to));
        change_it(&b, what, Field::ShownName, json!(""), to)
    };
    called("The boss").unwrap();
    let refused = called("The lead").unwrap_err();
    assert!(
        matches!(
            &refused,
            CoreError::Changed {
                field: Field::ShownName,
                ..
            }
        ),
        "{refused:?}"
    );
}
