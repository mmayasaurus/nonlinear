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
    let history = lines_after(&b, before);
    let redone = history
        .iter()
        .find(|line| line.event == again.events[0])
        .unwrap();
    assert!(!redone.can_undo, "{redone:?}");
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
fn an_agents_list_is_filled_as_its_issues_are_one_by_one() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let add = |name| {
        b.store
            .add_project(&owner_ctx(), new_project(name))
            .unwrap()
    };
    let (usual, other) = (add("Usual"), add("Other"));
    let form = nonlinear_wire::IssueTemplate {
        team: Some("TST".into()),
        name: "Bug".into(),
        shape: nonlinear_wire::IssueShape {
            title: "Fallback".into(),
            priority: 2,
            project: Some(usual),
            default_for: nonlinear_wire::DefaultFor::Agents,
            ..Default::default()
        },
        ..Default::default()
    };
    b.store.save_template(&owner_ctx(), None, &form).unwrap();
    let whole = NewIssue {
        priority: 1,
        project: Some(other),
        ..new_issue("Whole")
    };
    let list = vec![whole, new_issue("Part"), new_issue("Bare")];
    let outside = NewIssue {
        outside: true,
        ..new_issue("Heard")
    };
    let look = |id: &str| {
        let issue = b.store.view_issue(id).unwrap();
        (issue.title, issue.priority, issue.project)
    };
    // A part that no template fills takes what its parent has in the end.
    let mut alone: Vec<_> = list
        .iter()
        .map(|new| look(&b.store.create_issue(&a.ctx(), new.clone(), true).unwrap()))
        .collect();
    alone.push(("Heard".into(), 2, Some(usual)));
    let (all, under) = (
        [list, vec![outside]].concat(),
        vec![None, Some(0), None, Some(2)],
    );
    let ids = b.store.create_many(&a.ctx(), all, under, true).unwrap();
    let listed: Vec<_> = ids.iter().map(|id| look(id)).collect();
    assert_eq!(listed, alone);

    let untitled = |anyway| {
        b.store
            .create_many(&a.ctx(), vec![new_issue(" ")], vec![None], anyway)
    };
    assert_eq!(look(&untitled(false).unwrap()[0]).0, "Fallback");
    assert!(matches!(untitled(false), Err(CoreError::StandDown { .. })));
}

/// An answer from before the last update can still be asked for again.
#[test]
fn the_answer_of_an_older_version_is_read_again() {
    let b = Bench::quick();
    let ctx = owner_ctx();
    let make = || {
        b.store
            .create_many(&ctx, vec![new_issue("First")], vec![None], false)
    };
    let ids = make().unwrap();
    let old = "UPDATE requests SET reply = json_array('TST-1') WHERE op = 'create_many'";
    common::seed(&b, "seed", old);
    assert_eq!(make().unwrap(), ids);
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
    // None of it is filed yet, so it mustn't say so.
    assert!(
        why.starts_with("Some of these lines say the same, "),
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
fn the_number_of_a_list_is_used_once_and_still_names_its_issues() {
    use nonlinear_core::{MadeNow, TrashKind};
    let b = Bench::quick();
    let ctx = owner_ctx();
    let list = |titles: &[&str]| {
        let issues: Vec<_> = titles.iter().map(|title| new_issue(title)).collect();
        let under = vec![None; issues.len()];
        b.store.create_many(&ctx, issues, under, false)
    };
    // Among others, of which nothing was made.
    let numbers = [ctx.request_id.unwrap(), uuid::Uuid::nil()];
    let made = || -> Vec<(String, MadeNow)> {
        let made = b.store.made_by(&numbers).unwrap();
        made.into_iter().map(|one| (one.id, one.now)).collect()
    };
    // A no uses nothing up.
    assert!(list(&["One", "One"]).is_err());
    assert_eq!(made(), []);
    let make = || list(&["One", "Two"]);
    let ids = make().unwrap();
    let other = b.issue("Another");
    common::bin::trash(&b, TrashKind::Issue, &other);
    common::bin::empty(&b, &[(TrashKind::Issue, &other)]);
    assert_eq!(make().unwrap(), ids);

    // Another choice of lines under the same number is refused, before and after the answer
    // is forgotten.
    assert!(matches!(list(&["One"]), Err(CoreError::Invalid(_))));
    let step = b.store.made_by(&numbers).unwrap()[1].event;
    undo(&b, step).unwrap();
    assert!(made().iter().all(|(_, now)| *now == MadeNow::InTrash));
    common::bin::put_back(&b, TrashKind::Issue, &ids[1]);
    common::bin::empty(&b, &[(TrashKind::Issue, &ids[0])]);
    b.clock.advance(8 * 24 * 60 * 60_000);
    b.store.forget_old_replies().unwrap();
    for titles in [&["One", "Two"][..], &["One"]] {
        assert!(matches!(list(titles), Err(CoreError::AlreadyDone(_))));
    }
    let now = [MadeNow::Removed, MadeNow::There];
    assert_eq!(made(), ids.into_iter().zip(now).collect::<Vec<_>>());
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
    assert!(
        why.starts_with("This looks like it is filed already, "),
        "{why}"
    );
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

#[test]
fn copied_lines_make_readable_titles() {
    let b = Bench::quick();
    let lines = read(
        "\u{feff}- First\tword\u{200b}\r\n\u{200b}\r- Second\u{b}Third\u{c}Fourth\u{85}Fifth\u{2028}Sixth\u{2029}Seventh\n- [ ](https://example.org)\n- \u{200b}\n- A\u{0}B\u{202e}C\n\u{200d}",
    );
    let titles: Vec<_> = lines.iter().map(|l| l.title.as_str()).collect();
    assert_eq!(
        titles,
        [
            "First word",
            "Second",
            "Third",
            "Fourth",
            "Fifth",
            "Sixth",
            "Seventh",
            "Link",
            "ABC"
        ]
    );
    assert_eq!(lines[7].text, "https://example.org");
    b.store
        .create_many(
            &owner_ctx(),
            titles.iter().map(|s| new_issue(s)).collect(),
            vec![None; titles.len()],
            true,
        )
        .unwrap();
}

#[test]
fn the_rest_of_a_title_starts_with_a_whole_letter_or_emoji() {
    let b = Bench::quick();
    let prefix = "a".repeat(499);
    for cluster in [
        "🏴\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}",
        "a\u{301}",
        "👩‍💻",
        "🇦🇹",
        "♥️",
    ] {
        let list = read(&format!("{prefix}{cluster}"));
        assert_eq!(list[0].title, prefix);
        assert_eq!(list[0].text, cluster);
        b.store
            .create_many(
                &owner_ctx(),
                vec![new_issue(&list[0].title)],
                vec![None],
                true,
            )
            .unwrap();
    }
    let long = format!("e{}", "\u{301}".repeat(510));
    let list = read(&long);
    assert_eq!(list[0].text, long);
    assert!(!list[0].title.is_empty());
}

#[test]
fn a_heading_goes_with_the_first_line_that_will_be_filed() {
    let lines = read("## Work\n- [x] Done\n- Open");
    assert_eq!(lines[1].text, "## Work");
    assert!(lines[0].text.is_empty());
    assert_eq!(read("## Work\n- [x] Done")[0].text, "## Work");
}

#[test]
fn a_box_alone_is_no_issue() {
    for mark in ["[ ]", "[x]", "[X]", "☐", "☑"] {
        assert!(
            read(&format!("{mark}\n- {mark} \n1. {mark}")).is_empty(),
            "{mark}"
        );
    }
    assert_eq!(read("[x]ray")[0].title, "[x]ray");
}

#[test]
fn inline_code_leaves_the_following_lines_alone() {
    let code = "```non create``` fails";
    for first in [code.to_owned(), format!("- Try\n  {code}")] {
        let lines = read(&format!("{first}\n- Next"));
        assert_eq!(lines.len(), 2);
        assert!(lines[0].title == code || lines[0].text == code);
    }
}

#[test]
fn a_fence_counts_even_above_a_table_or_without_an_end() {
    for block in [
        "```a | b\n--- | ---\n- Code\n```",
        "```text\n- Code\n\nMore",
    ] {
        let lines = read(&format!("- Example\n{block}"));
        assert_eq!(lines.len(), 1);
        assert_eq!(lines[0].text, block);
    }
}

#[test]
fn explicit_choices_survive_both_kinds_of_parent() {
    let b = Bench::quick();
    let first = b
        .store
        .add_project(&owner_ctx(), new_project("First"))
        .unwrap();
    let second = b
        .store
        .add_project(&owner_ctx(), new_project("Second"))
        .unwrap();
    let parent = create(
        &b,
        NewIssue {
            project: Some(first),
            priority: 3,
            ..new_issue("Whole")
        },
    );
    let issues = vec![
        NewIssue {
            parent: Some(parent),
            project: Some(second),
            priority: 1,
            ..new_issue("Part")
        },
        NewIssue {
            project: Some(first),
            priority: 2,
            ..new_issue("Smaller")
        },
        new_issue("Last"),
    ];
    let ids = b
        .store
        .create_many(&owner_ctx(), issues, vec![None, Some(0), Some(1)], false)
        .unwrap();
    for (id, expected) in ids.iter().zip([(second, 1), (first, 2), (first, 2)]) {
        let issue = b.store.view_issue(id).unwrap();
        assert_eq!((issue.project.unwrap(), issue.priority), expected);
    }
}

#[test]
fn a_parent_does_not_hide_an_unknown_or_incompatible_choice() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let mut project = new_project("Other");
    project.team = "OTH".into();
    let other = b.store.add_project(&owner_ctx(), project).unwrap();
    let parent = b.issue("Whole");
    let before = newest_event(&b);
    for (team, project, why) in [
        ("BAD", None, "no team"),
        ("OTH", None, "different team"),
        ("TST", Some(999), "project"),
        ("TST", Some(other), "another team"),
    ] {
        for inside in [false, true] {
            let child = NewIssue {
                team: Some(team.into()),
                project,
                parent: (!inside).then(|| parent.clone()),
                ..new_issue("Part")
            };
            let error = b
                .store
                .create_many(
                    &owner_ctx(),
                    vec![new_issue("First"), child],
                    vec![None, inside.then_some(0)],
                    true,
                )
                .unwrap_err()
                .to_string();
            assert!(error.to_lowercase().contains(why), "{error}");
        }
    }
    assert_eq!(newest_event(&b), before);
}

#[test]
fn history_checks_the_whole_list_once_and_explains_why_undo_stopped() {
    use nonlinear_core::{Field, TrashKind, What};
    use serde_json::json;
    for change in ["comment", "claim", "title", "part", "trash"] {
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
        let heard = common::listen_to_reading(&b);
        let history = lines_after(&b, before);
        assert!(history.iter().all(|l| l.can_undo));
        let id = &ids[1];
        match change {
            "comment" => {
                b.store.comment(&owner_ctx(), id, "Words").unwrap();
            }
            "claim" => {
                b.store
                    .claim(&b.agent("agent-a", "one").ctx(), id, false, &[])
                    .unwrap();
            }
            "title" => {
                b.store
                    .edit(
                        &owner_ctx(),
                        &[common::edits::edit(
                            What::Issue(id.clone()),
                            Field::Title,
                            json!("Part"),
                            json!("Changed"),
                        )],
                    )
                    .unwrap();
            }
            "part" => {
                create(
                    &b,
                    NewIssue {
                        parent: Some(id.clone()),
                        ..new_issue("Later")
                    },
                );
            }
            _ => common::bin::trash(&b, TrashKind::Issue, id),
        }
        let step = history[0].step;
        for line in lines_after(&b, before).iter().filter(|l| l.step == step) {
            assert!(
                !line.can_undo
                    && line.why_not.as_deref()
                        == Some("To remove these issues, move them to Trash."),
                "{change} {line:?}"
            );
        }
        assert!(undo(&b, history[0].event).is_err());
        let reads = heard.lock().unwrap();
        assert_eq!(
            reads
                .iter()
                .filter(|s| s.contains("back_and_forth"))
                .count(),
            2
        );
    }
}

#[test]
fn preview_and_filing_have_the_usual_bulk_limits() {
    let b = Bench::quick();
    let before = newest_event(&b);
    let preview = b.store.read_list("TST", &"- Work\n".repeat(1001));
    let many = b.store.create_many(
        &owner_ctx(),
        vec![new_issue("Work"); 1001],
        vec![None; 1001],
        true,
    );
    let long = b
        .store
        .read_list("TST", &" ".repeat(nonlinear_wire::MAX_TEXT + 1));
    assert!(matches!(preview, Err(CoreError::Invalid(_))));
    assert!(matches!(many, Err(CoreError::Invalid(_))));
    assert!(matches!(long, Err(CoreError::Invalid(_))));
    assert_eq!(newest_event(&b), before);
}

#[test]
fn a_list_looks_for_existing_titles_together_and_already_has_their_ids() {
    let b = Bench::quick();
    b.issue("Repair gate");
    let reads = common::listen_to_reading(&b);
    let preview = b
        .store
        .read_list("TST", "Repair gate\nRepair hinge")
        .unwrap();
    assert_eq!(preview[0].duplicates, ["TST-1"]);
    let filing = common::listen_to_reading(&b);
    b.store
        .create_many(
            &owner_ctx(),
            vec![new_issue("Repair gate"), new_issue("Repair hinge")],
            vec![None; 2],
            false,
        )
        .unwrap_err();
    for heard in [reads, filing] {
        let queries = heard.lock().unwrap();
        assert_eq!(
            queries
                .iter()
                .filter(|s| s.contains("search MATCH"))
                .count(),
            1
        );
        assert!(
            !queries
                .iter()
                .any(|s| s.contains("teams.prefix || '-' || issues.number"))
        );
    }
}

#[test]
fn a_shared_parent_and_team_are_looked_up_once() {
    let b = Bench::quick();
    let project = b
        .store
        .add_project(&owner_ctx(), new_project("Work"))
        .unwrap();
    let parent = create(
        &b,
        NewIssue {
            project: Some(project),
            ..new_issue("Whole")
        },
    );
    let part = |name| NewIssue {
        parent: Some(parent.clone()),
        ..new_issue(name)
    };
    let heard = common::listen_to_reading(&b);
    let written = common::listen_to_writing(&b);
    b.store
        .create_many(
            &owner_ctx(),
            vec![part("Part"), part("Other")],
            vec![None; 2],
            false,
        )
        .unwrap();
    let sql = heard.lock().unwrap();
    let writes = written.lock().unwrap();
    assert_eq!(
        sql.iter()
            .chain(writes.iter())
            .filter(
                |s| s.contains("FROM projects JOIN teams") && s.contains("WHERE projects.id = ?1")
            )
            .count(),
        1
    );
    assert_eq!(
        sql.iter()
            .filter(|s| s.contains("SELECT project_id, priority FROM issues"))
            .count(),
        1
    );
    assert_eq!(
        sql.iter()
            .filter(|s| s.contains("FROM teams") && s.contains("WHERE prefix = ?1"))
            .count(),
        1
    );
}

#[test]
fn only_repeats_in_the_same_team_count() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let here = new_issue("Paint");
    let there = NewIssue {
        team: Some("OTH".into()),
        ..new_issue("Paint")
    };
    let why = b
        .store
        .create_many(
            &owner_ctx(),
            vec![here.clone(), there.clone(), there.clone()],
            vec![None; 3],
            false,
        )
        .unwrap_err()
        .to_string();
    assert!(why.contains("Lines 2 and 3"), "{why}");
    assert_eq!(
        b.store
            .create_many(&owner_ctx(), vec![here, there], vec![None; 2], false)
            .unwrap(),
        ["TST-1", "OTH-1"]
    );
}

#[test]
fn comparing_many_similar_saved_titles_does_not_hold_the_writer() {
    let b = Bench::quick();
    let issues: Vec<_> = (0..20)
        .map(|i| new_issue(&format!("Repair gate {i}")))
        .collect();
    b.store
        .create_many(&owner_ctx(), issues.clone(), vec![None; 20], true)
        .unwrap();
    let writes = common::listen_to_writing(&b);
    let error = b
        .store
        .create_many(&owner_ctx(), issues, vec![None; 20], false)
        .unwrap_err();
    assert!(matches!(
        error,
        CoreError::StandDown {
            code: StandDownCode::LikelyDuplicate,
            ..
        }
    ));
    let queries = writes.lock().unwrap();
    assert!(!queries.iter().any(|s| s.contains("search MATCH")));
}

#[test]
fn removing_a_control_or_cutting_a_title_does_not_leave_a_hidden_word() {
    let b = Bench::quick();
    let joined = format!("{}a\u{200d}پ", "a".repeat(498));
    for title in ["A\u{202e}\u{fe0f}B", &joined, "é\u{200d}"] {
        let list = read(title);
        assert!(!list[0].title.ends_with('\u{200d}'));
        b.store
            .create_many(
                &owner_ctx(),
                vec![new_issue(&list[0].title)],
                vec![None],
                true,
            )
            .unwrap();
    }
}

#[test]
fn a_busy_history_causes_just_one_recheck_inside_the_writer() {
    use rusqlite::trace::{TraceEvent, TraceEventCodes};
    use std::sync::Arc;

    let b = Arc::new(Bench::quick());
    let writes = common::listen_to_writing(&b);
    let other = Arc::downgrade(&b);
    let mut edits = 0;
    let meanwhile = move |event: TraceEvent<'_>| {
        // Stop after three changes so even an unbounded retry finishes the test.
        if let TraceEvent::Stmt(statement, _) = event
            && statement.sql().contains("search MATCH")
            && edits < 3
        {
            edits += 1;
            other
                .upgrade()
                .unwrap()
                .store
                .set_pref(&owner_ctx(), "times", serde_json::json!(edits))
                .unwrap();
        }
    };
    b.store
        .with_reader(|c| Ok(c.trace_v2(TraceEventCodes::SQLITE_TRACE_STMT, Some(meanwhile))?))
        .unwrap();
    let ids = b
        .store
        .create_many(
            &owner_ctx(),
            vec![new_issue("First"), new_issue("Part")],
            vec![None, Some(0)],
            false,
        )
        .unwrap();
    assert_eq!(ids, ["TST-1", "TST-2"]);
    assert_eq!(
        b.store
            .basics(nonlinear_core::CopyKind::Test)
            .unwrap()
            .prefs["times"],
        1
    );
    assert_eq!(
        writes
            .lock()
            .unwrap()
            .iter()
            .filter(|s| s.contains("search MATCH"))
            .count(),
        1
    );
}

#[test]
fn boxes_with_a_presentation_selector_work_alone_and_after_a_bullet() {
    for selector in ['\u{fe0e}', '\u{fe0f}'] {
        for bullet in ["", "- "] {
            let text = format!(
                "## Work\n{bullet}☑{selector} Done\n{bullet}☐{selector} Open\n{bullet}☑{selector}\n{bullet}☐{selector}"
            );
            let lines = read(&text);
            assert_eq!(lines.len(), 2, "{lines:?}");
            assert!(lines[0].ticked && !lines[1].ticked);
            assert_eq!(lines[0].title, "Done");
            assert_eq!(lines[1].title, "Open");
            assert_eq!(lines[1].text, "## Work");
        }
        let word = format!("☑{selector}word");
        assert_eq!(read(&word)[0].title, word);
    }
}

#[test]
fn a_heading_without_any_readable_items_stays_an_issue() {
    for title in ["## Work", "Work:", "Work"] {
        let list = read(&format!("{title}\n- [ ]\n-\n1.\n[x]"));
        assert_eq!(list.len(), 1, "{title}");
        assert_eq!(list[0].title, title);
    }
    let lines = read("## Work\n- [ ]\nPlain text");
    assert_eq!(lines.len(), 2);
    assert_eq!(lines[0].title, "## Work");
    assert_eq!(lines[1].title, "Plain text");
}

#[test]
fn history_explains_a_changed_one_issue_list_in_the_singular() {
    let b = Bench::quick();
    let before = newest_event(&b);
    let ids = b
        .store
        .create_many(&owner_ctx(), vec![new_issue("Only")], vec![None], false)
        .unwrap();
    b.store.comment(&owner_ctx(), &ids[0], "Later").unwrap();
    let history = lines_after(&b, before);
    assert!(!history[0].can_undo);
    assert_eq!(
        history[0].why_not.as_deref(),
        Some("To remove this issue, move it to Trash.")
    );
}

#[test]
fn parentheses_inside_a_link_stay_in_its_address() {
    for url in [
        "https://example.org/one_(two)",
        "https://example.org/(a(b)c)/end",
        r"https://example.org/a\)b",
    ] {
        let lines = read(&format!(
            "- See [notes]({url}) and [more](https://example.org/b)."
        ));
        assert_eq!(lines[0].title, "See notes and more.");
        assert_eq!(lines[0].text, format!("{url}\nhttps://example.org/b"));
    }
    let unfinished = "[notes](https://example.org/a(b)";
    assert_eq!(read(unfinished)[0].title, unfinished);
}

#[test]
fn a_bullet_with_a_pipe_can_follow_a_table_without_a_blank_line() {
    for table in [
        "  | a | b |\n  | - | - |\n  | - abc | def |",
        "| a | b |\n| - | - |",
        "  a | b\n  - | -\n  c | d",
        "a | b\n--- | ---\nc | d",
        "a | b\n- | -\nc | d",
    ] {
        let lines = read(&format!("- Compare\n{table}\n- Support HTTP/2 | HTTP/3"));
        assert_eq!(lines.len(), 2, "{lines:?}");
        assert_eq!(lines[0].text, table);
        assert_eq!(lines[1].title, "Support HTTP/2 | HTTP/3");
        assert_eq!(lines[1].under, None);
    }
}

#[test]
fn the_recheck_also_replaces_a_stale_duplicate_warning() {
    use rusqlite::trace::{TraceEvent, TraceEventCodes};
    use std::sync::Arc;

    let b = Arc::new(Bench::quick());
    let filed = b
        .store
        .file(&owner_ctx(), new_issue("First"), false, &[])
        .unwrap();
    let other = Arc::downgrade(&b);
    let mut remove = Some(filed.events[0]);
    let meanwhile = move |event: TraceEvent<'_>| {
        if let TraceEvent::Stmt(statement, _) = event
            && statement.sql().contains("search MATCH")
            && let Some(id) = remove.take()
        {
            undo(&other.upgrade().unwrap(), id).unwrap();
        }
    };
    b.store
        .with_reader(|c| Ok(c.trace_v2(TraceEventCodes::SQLITE_TRACE_STMT, Some(meanwhile))?))
        .unwrap();
    let made = b
        .store
        .create_many(&owner_ctx(), vec![new_issue("First")], vec![None], false);
    assert!(b.store.view_issue(&filed.id).is_err());
    assert_eq!(made.unwrap(), ["TST-2"]);
}
