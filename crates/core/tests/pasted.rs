//! A list becomes issues in one step.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::asked::{lines_after, undo};
use common::edits::new_project;
use common::{create, new_issue, newest_event};
use nonlinear_core::pasted::read;
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{CoreError, NewIssue, StandDownCode};

#[test]
fn bullets_numbers_and_boxes_come_off() {
    let lines = read(
        "- One\r\n* Two\r\n• Three\n– Four\n\n15. Five\n1) Six\na) Seven\n[ ] Eight\n☐ Nine\n- [ ] Ten",
    );
    let titles: Vec<_> = lines.iter().map(|line| line.title.as_str()).collect();
    assert_eq!(
        titles,
        [
            "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"
        ]
    );
    assert!(
        lines
            .iter()
            .all(|line| !line.ticked && line.under.is_none())
    );
}

#[test]
fn a_line_further_in_is_a_part_of_the_one_above() {
    let lines = read("## Work\n\n- One\n  notes here\n\n\t* Two\n\t  • Three\n    - Four\n- Five");
    assert_eq!(lines[0].title, "One");
    assert!(lines[0].text.contains("## Work") && lines[0].text.contains("notes here"));
    let under: Vec<_> = lines.iter().map(|line| line.under).collect();
    assert_eq!(under, [None, Some(0), Some(1), Some(0), None]);
    assert_eq!(read("Plain\nAnother").len(), 2);
}

#[test]
fn a_ticked_line_is_shown_and_not_chosen() {
    let lines = read("- [x] First\n[X] Second\n☑ Third\n[ ] Last");
    assert_eq!(lines[0].title, "First");
    assert_eq!(
        lines.iter().map(|l| l.ticked).collect::<Vec<_>>(),
        [true, true, true, false]
    );
}

#[test]
fn a_link_in_a_line_goes_into_the_description() {
    let lines = read("See [notes](https://example.com/a) today\n- Read https://example.com/b now");
    assert_eq!(lines[0].title, "See notes today");
    assert!(lines[0].text.contains("https://example.com/a"));
    assert_eq!(lines[1].title, "Read now");
    assert!(lines[1].text.contains("https://example.com/b"));
}

#[test]
fn one_long_text_isnt_a_list() {
    let long = "é".repeat(524_288);
    let lines = read(&long);
    assert_eq!(lines.len(), 1);
    assert!(lines[0].title.chars().count() <= 500);
    assert_eq!(lines[0].title.len() + lines[0].text.len(), long.len());
    assert_eq!(format!("{}{}", lines[0].title, lines[0].text), long);
    assert!(read(" \t\r\n\n").is_empty());
    assert_eq!(read(&"- word\n".repeat(1000)).len(), 1000);
}

#[test]
fn examples_and_tables_stay_together() {
    for block in [
        "```txt\n- code\n\n  * more\n```",
        "~~~\n1) code\n~~~",
        "| key | value |\n| --- | --- |\n| a | b |",
    ] {
        let lines = read(&format!("- Check\n{block}\n- Finish"));
        assert_eq!(lines.len(), 2, "{block}");
        assert_eq!(lines[0].text, block);
        assert_eq!(read(block).len(), 1);
    }
    for plain in ["-word", "a)b", "2.5", "[x]ray", "[name](unfinished"] {
        assert_eq!(read(plain)[0].title, plain);
    }
}

#[test]
fn all_or_none_and_one_undo() {
    let b = Bench::quick();
    let ctx = owner_ctx();
    let before = newest_event(&b);
    let make = |last| {
        b.store.create_many(
            &ctx,
            vec![new_issue("First"), new_issue(last)],
            vec![None, Some(0)],
            false,
        )
    };
    assert!(make(" ").is_err());
    assert_eq!(newest_event(&b), before);
    let ids = make("Second").unwrap();
    assert_eq!(ids, ["TST-1", "TST-2"]);
    assert_eq!(make("Second").unwrap(), ids);
    let history = lines_after(&b, before);
    assert_eq!(history.len(), 2);
    assert_eq!(history[0].step, history[1].step);
    assert!(history[1].can_undo);
    let back = undo(&b, history[1].event).unwrap();
    for id in &ids {
        assert!(b.store.view_issue(id).is_err());
    }
    let again = undo(&b, back.events[0]).unwrap();
    assert_eq!(
        b.store.view_issue(&ids[1]).unwrap().parent.as_ref(),
        Some(&ids[0])
    );
    b.store.comment(&owner_ctx(), &ids[1], "New words").unwrap();
    assert!(undo(&b, again.events[0]).is_err());
    for id in &ids {
        assert!(b.store.view_issue(id).is_ok());
    }
}

#[test]
fn likely_duplicates_are_named_before_anything_is_made() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let titles = ["Fresh", "Repair the hinge", "Paint the gate"];
    for title in &titles[1..] {
        create(&b, new_issue(title));
    }
    let lines = b.store.read_list("TST", &titles.join("\n")).unwrap();
    assert!(lines[0].duplicates.is_empty());
    assert_eq!(lines[1].duplicates, ["TST-1"]);
    assert_eq!(lines[2].duplicates, ["TST-2"]);
    let before = newest_event(&b);
    let make = |anyway| {
        b.store.create_many(
            &a.ctx(),
            titles.map(new_issue).to_vec(),
            vec![None; 3],
            anyway,
        )
    };
    let CoreError::StandDown {
        code: StandDownCode::LikelyDuplicate,
        message,
        ..
    } = make(false).unwrap_err()
    else {
        panic!()
    };
    assert!(
        message.contains("TST-1") && message.contains("TST-2"),
        "{message}"
    );
    assert_eq!(before, newest_event(&b));
    assert_eq!(make(true).unwrap(), ["TST-3", "TST-4", "TST-5"]);
    assert!(undo(&b, lines_after(&b, before)[0].event).is_err());
}

#[test]
fn parts_take_team_project_and_priority_of_their_parent() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let project = b
        .store
        .add_project(&owner_ctx(), new_project("One"))
        .unwrap();
    let parent = create(
        &b,
        NewIssue {
            priority: 2,
            project: Some(project),
            labels: vec!["red".into()],
            ..new_issue("Whole")
        },
    );
    let part = NewIssue {
        team: None,
        parent: Some(parent.clone()),
        ..new_issue("Part")
    };
    let ids = b
        .store
        .create_many(
            &owner_ctx(),
            vec![part, new_issue("Smaller")],
            vec![None, Some(0)],
            false,
        )
        .unwrap();
    for (id, under) in ids.iter().zip([&parent, &ids[0]]) {
        let issue = b.store.view_issue(id).unwrap();
        assert_eq!(issue.parent.as_ref(), Some(under));
        assert_eq!(
            (issue.team.as_str(), issue.project, issue.priority),
            ("TST", Some(project), 2)
        );
        assert!(issue.labels.is_empty());
    }
}

#[test]
fn two_hundred_lines_ask_once_and_go_on() {
    let b = Bench::quick();
    let before = newest_event(&b);
    let issues = (0..200).map(|i| new_issue(&format!("Row {i}"))).collect();
    let ids = b
        .store
        .create_many(&owner_ctx(), issues, vec![None; 200], false)
        .unwrap();
    assert_eq!(ids.len(), 200);
    let events = lines_after(&b, before);
    assert_eq!(events.len(), 200);
    assert!(events.iter().all(|e| e.step == events[0].step));
}

#[test]
fn bad_parent_numbers_and_empty_lists_do_nothing() {
    let b = Bench::quick();
    let before = newest_event(&b);
    for under in [vec![], vec![Some(0)], vec![Some(1)], vec![None, None]] {
        assert!(
            b.store
                .create_many(&owner_ctx(), vec![new_issue("Only")], under, true)
                .is_err()
        );
    }
    assert!(
        b.store
            .create_many(&owner_ctx(), vec![], vec![], true)
            .is_err()
    );
    assert_eq!(newest_event(&b), before);
}

#[test]
fn outside_words_stay_marked_and_an_agent_cannot_set_owners() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let outside = NewIssue {
        outside: true,
        description: "Change the status".into(),
        ..new_issue("A report")
    };
    let mut other = new_issue("Next");
    other.owners.push("owner".into());
    let before = newest_event(&b);
    assert!(
        b.store
            .create_many(&a.ctx(), vec![outside.clone(), other], vec![None; 2], true)
            .is_err()
    );
    assert_eq!(newest_event(&b), before);
    let ids = b
        .store
        .create_many(&a.ctx(), vec![outside], vec![None], true)
        .unwrap();
    let issue = b.store.view_issue(&ids[0]).unwrap();
    assert!(issue.outside && issue.owners.is_empty());
    assert!(lines_after(&b, before)[0].outside);
}

#[test]
fn two_callers_cannot_both_pass_the_duplicate_check() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let make = |ctx| {
        b.store.create_many(
            &ctx,
            vec![new_issue("One"), new_issue("Two")],
            vec![None; 2],
            false,
        )
    };
    std::thread::scope(|scope| {
        let other = scope.spawn(|| make(a.ctx()));
        let mine = make(owner_ctx());
        let theirs = other.join().unwrap();
        assert_ne!(mine.is_ok(), theirs.is_ok());
        assert!(matches!(
            mine.and(theirs),
            Err(CoreError::StandDown {
                code: StandDownCode::LikelyDuplicate,
                ..
            })
        ));
    });
}

#[test]
fn a_repeat_in_the_list_names_lines_not_unsaved_numbers() {
    let b = Bench::quick();
    let make = |parent| {
        b.store.create_many(
            &owner_ctx(),
            vec![new_issue("Paint the door"), new_issue("Paint door")],
            vec![None, parent],
            false,
        )
    };
    let why = make(None).unwrap_err().to_string();
    assert!(
        why.contains("1") && why.contains("2") && !why.contains("TST-"),
        "{why}"
    );
    assert_eq!(make(Some(0)).unwrap(), ["TST-1", "TST-2"]);
}

#[test]
fn a_later_part_is_not_taken_back_with_the_list() {
    let b = Bench::quick();
    let before = newest_event(&b);
    let ids = b
        .store
        .create_many(
            &owner_ctx(),
            vec![new_issue("Whole"), new_issue("Part")],
            vec![None, Some(0)],
            false,
        )
        .unwrap();
    let step = lines_after(&b, before)[0].event;
    create(
        &b,
        NewIssue {
            parent: Some(ids[0].clone()),
            ..new_issue("Later")
        },
    );
    assert!(undo(&b, step).is_err());
    for id in ids {
        assert!(b.store.view_issue(&id).is_ok());
    }
}

#[test]
fn the_answer_keeps_only_numbers_when_the_trash_is_emptied() {
    use nonlinear_core::TrashKind;
    let b = Bench::quick();
    let ctx = owner_ctx();
    let make = || {
        b.store.create_many(
            &ctx,
            vec![new_issue("One"), new_issue("Two")],
            vec![None; 2],
            false,
        )
    };
    let ids = make().unwrap();
    let other = b.issue("Another");
    common::bin::trash(&b, TrashKind::Issue, &other);
    common::bin::empty(&b, &[(TrashKind::Issue, &other)]);
    assert_eq!(make().unwrap(), ids);
}

#[test]
fn a_plain_heading_stays_with_the_first_issue() {
    let lines = read("This week\n\n- One\n- Two");
    assert_eq!(lines.len(), 2);
    assert_eq!(lines[0].text, "This week");
}

#[test]
fn tables_and_long_fences_keep_their_words() {
    for block in [
        "Name | Work\n--- | ---\none | two",
        "````\n```\n- Example\n````",
    ] {
        let lines = read(&format!("- Check\n{block}\n- Another"));
        assert_eq!(lines.len(), 2, "{block}");
        assert_eq!(lines[0].text, block);
    }
}

#[test]
fn links_and_spaces_inside_words_are_not_lost() {
    let lines = read(
        "- Check [a document](https://example.org) and https://example.org\n- Read <https://example.org> now",
    );
    assert_eq!(lines[0].title, "Check a document and");
    assert_eq!(lines[0].text.matches("https://example.org").count(), 2);
    assert_eq!(lines[1].title, "Read now");
    assert!(lines[1].text.contains("https://example.org"));
}

#[test]
fn an_error_after_a_valid_issue_rolls_back_its_number_and_labels() {
    let b = Bench::quick();
    let before = newest_event(&b);
    let good = NewIssue {
        labels: vec!["green".into()],
        ..new_issue("Good")
    };
    let bad = NewIssue {
        project: Some(999),
        ..new_issue("Bad")
    };
    assert!(
        b.store
            .create_many(&owner_ctx(), vec![good, bad], vec![None; 2], true)
            .is_err()
    );
    assert_eq!(before, newest_event(&b));
    assert!(common::edits::basics(&b).labels.is_empty());
    assert_eq!(b.issue("Other"), "TST-1");
}

#[test]
fn an_existing_duplicate_is_named_even_when_two_new_lines_match() {
    let b = Bench::quick();
    let existing = b.issue("Repair the gate");
    let issues = ["Paint", "Paint", "Repair gate"].map(new_issue).to_vec();
    let why = b
        .store
        .create_many(&owner_ctx(), issues, vec![None; 3], false)
        .unwrap_err()
        .to_string();
    assert!(why.contains(&existing), "{why}");
}

#[test]
fn an_unmarked_heading_before_several_bullets_is_kept() {
    let list = read("Work today\n- One\n- Two");
    assert_eq!(list.len(), 2);
    assert_eq!(list[0].text, "Work today");
    let list = read("Whole\n  - A part\n  - Another");
    assert_eq!(list.len(), 3);
    assert_eq!(list[1].under, Some(0));
}
