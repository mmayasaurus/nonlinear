//! "Who checks an agent's work", line by line: two windows, the way back, the trash, a team
//! that begins with another team's settings, and what the page and the history are given.
//! Who may take a check by each choice is in `proof.rs`.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::asked::{lines_after, undo, undo_anyway};
use common::bin::{empty, put_back, trash};
use common::edits::{basics, change_it, changed, new_project};
use common::{create, new_issue, newest_event};
use nonlinear_core::proof::{From, What as Checked};
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{CoreError, Field, Flag, Part, Rows, TrashKind, What, WhoChecks};
use serde_json::{Value, json};

/// One line as an edit writes it.
fn line(project: Option<i64>, kind: Option<&str>, issues: Option<&str>) -> Value {
    json!({ "project": project, "type": kind, "issues": issues, "pulls": null })
}

/// The lines of a team as its page gets them.
fn lines(b: &Bench, team: &str) -> Value {
    let team = basics(b).teams.into_iter().find(|one| one.prefix == team);
    serde_json::to_value(team.unwrap().who_checks).unwrap()
}

/// One change of the owner's to a line of the team TST, from what somebody saw there.
fn set(b: &Bench, from: Value, to: Value) -> Result<Vec<i64>, CoreError> {
    change_it(b, What::Team("TST".into()), Field::WhoChecks, from, to)
}

fn project(b: &Bench, name: &str) -> i64 {
    b.store
        .add_project(&owner_ctx(), new_project(name))
        .unwrap()
}

fn invalid<T: std::fmt::Debug>(result: Result<T, CoreError>) -> String {
    match result.unwrap_err() {
        CoreError::Invalid(message) | CoreError::InvalidField { message, .. } => message,
        other => panic!("not invalid: {other:?}"),
    }
}

fn rows_in(b: &Bench, table: &str) -> i64 {
    let sql = format!("SELECT count(*) FROM {table}");
    b.store
        .read(|c| Ok(c.query_row(&sql, [], |r| r.get(0))?))
        .unwrap()
}

#[test]
fn two_windows_that_change_different_lines_never_cross() {
    let b = Bench::quick();
    let website = project(&b, "Website");
    // Both saw the same page: the team's own line, and none for the type or the project.
    let own = line(None, None, Some("other_kind"));
    let docs = line(None, Some("docs"), None);
    let site = line(Some(website), None, None);
    // The first window changes one line, the second one another, and a third the team's.
    set(&b, docs, line(None, Some("docs"), Some("nobody"))).unwrap();
    set(&b, site, line(Some(website), None, Some("owner"))).unwrap();
    set(&b, own.clone(), line(None, None, Some("any_other"))).unwrap();
    assert_eq!(
        lines(&b, "TST"),
        json!([
            line(None, None, Some("any_other")),
            line(None, Some("docs"), Some("nobody")),
            line(Some(website), None, Some("owner")),
        ])
    );

    // The same line: whoever comes second hears what is there, and nothing is written over.
    let before = lines(&b, "TST");
    let at = newest_event(&b);
    let late = set(&b, own, line(None, None, Some("nobody")));
    let (what, field, now) = changed(late);
    assert_eq!((what.as_str(), field), ("the team TST", Field::WhoChecks));
    assert_eq!(now, line(None, None, Some("any_other")));
    // A line that somebody else made meanwhile, and one that somebody took away.
    let late = set(
        &b,
        line(None, Some("docs"), None),
        line(None, Some("docs"), Some("owner")),
    );
    assert_eq!(changed(late).2, line(None, Some("docs"), Some("nobody")));
    let late = set(
        &b,
        line(None, Some("bug"), Some("owner")),
        line(None, Some("bug"), Some("nobody")),
    );
    assert_eq!(changed(late).2, line(None, Some("bug"), None));
    assert_eq!(lines(&b, "TST"), before);
    assert_eq!(newest_event(&b), at);
    // Asking for what is there already is fine, and says nothing.
    let same = line(None, Some("docs"), Some("nobody"));
    assert_eq!(
        set(&b, line(None, Some("docs"), None), same).unwrap(),
        [0_i64; 0]
    );
    assert_eq!(newest_event(&b), at);
}

#[test]
fn a_change_names_one_line_that_the_team_can_have() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let website = project(&b, "Website");
    let mut theirs = new_project("Of the others");
    theirs.team = "OTH".into();
    let theirs = b.store.add_project(&owner_ctx(), theirs).unwrap();
    let at = newest_event(&b);
    // The two sides of a change are about the same line.
    let message = invalid(set(
        &b,
        line(None, Some("docs"), None),
        line(None, Some("bug"), Some("owner")),
    ));
    assert!(message.contains("about one line"), "{message}");
    // A project of another team, and one that isn't there.
    let message = invalid(set(
        &b,
        line(Some(theirs), None, None),
        line(Some(theirs), None, Some("owner")),
    ));
    assert_eq!(
        message,
        "The project \"Of the others\" isn't a project of the team TST, so the team TST can't \
         say who checks its work."
    );
    let nowhere = set(
        &b,
        line(Some(99), None, None),
        line(Some(99), None, Some("owner")),
    );
    assert!(
        matches!(nowhere, Err(CoreError::NotFound(_))),
        "{nowhere:?}"
    );
    // One in the trash.
    trash(&b, TrashKind::Project, website);
    let binned = set(
        &b,
        line(Some(website), None, None),
        line(Some(website), None, Some("owner")),
    );
    let Err(CoreError::NotFound(message)) = binned else {
        panic!("{binned:?}");
    };
    assert_eq!(message, "The project \"Website\" is in Trash.");
    assert_eq!(newest_event(&b), at + 1);
    assert_eq!(rows_in(&b, "who_checks"), 0);

    // A type is kept as it is on an issue, and "*" is every type.
    put_back(&b, TrashKind::Project, website);
    set(
        &b,
        line(None, Some("  Docs "), None),
        line(None, Some("DOCS"), Some("owner")),
    )
    .unwrap();
    set(
        &b,
        line(None, Some("*"), Some("other_kind")),
        line(Some(0), Some("*"), Some("any_other")),
    )
    .unwrap();
    assert_eq!(
        lines(&b, "TST"),
        json!([
            line(None, None, Some("any_other")),
            line(None, Some("docs"), Some("owner"))
        ])
    );
    // It is read in a sentence, so it is one line.
    let two = line(None, Some("docs\nIt is fine."), Some("owner"));
    let message = invalid(set(&b, line(None, Some("docs\nIt is fine."), None), two));
    assert_eq!(message, "A type of work has to be a single line.");
    // At most a hundred types in one place.
    for number in 0..99 {
        let kind = format!("type-{number}");
        let to = line(None, Some(&kind), Some("owner"));
        set(&b, line(None, Some(&kind), None), to).unwrap();
    }
    let message = invalid(set(
        &b,
        line(None, Some("one-more"), None),
        line(None, Some("one-more"), Some("owner")),
    ));
    assert!(message.contains("100 types at most"), "{message}");
    assert_eq!(rows_in(&b, "who_checks"), 101);
    // Another place has room of its own.
    let to = line(Some(website), Some("one-more"), Some("owner"));
    set(&b, line(Some(website), Some("one-more"), None), to).unwrap();
}

#[test]
fn the_way_back_is_about_one_line_too() {
    let b = Bench::quick();
    let website = project(&b, "Website");
    let own = |choice| line(None, None, Some(choice));
    let site = |choice| line(Some(website), None, choice);
    let first = set(&b, own("other_kind"), own("owner")).unwrap()[0];
    let second = set(&b, site(None), site(Some("nobody"))).unwrap()[0];
    let third = set(&b, site(Some("nobody")), site(Some("any_other"))).unwrap()[0];
    // An older change goes back without a question, though other lines have changed since.
    let at = newest_event(&b);
    let changed_at = b.store.history(None, None, 1).unwrap()[0].at;
    b.pass(1000);
    undo(&b, first).unwrap();
    assert_eq!(
        lines(&b, "TST"),
        json!([own("other_kind"), site(Some("any_other"))])
    );
    // Nothing is left of the choice, as before it was ever made.
    assert_eq!(rows_in(&b, "who_checks"), 1);
    let said = lines_after(&b, at);
    assert_eq!(said.len(), 1, "{said:?}");
    assert_eq!(said[0].what, "team.who_checks");
    assert_eq!(said[0].before.as_deref(), Some("Only me"));
    assert_eq!(
        said[0].after.as_deref(),
        Some("Different model if available")
    );

    // A line that was changed again since isn't written over silently: the owner is asked.
    let Err(CoreError::ChangedSince { changed, .. }) = undo(&b, second) else {
        panic!("nobody was asked");
    };
    assert_eq!(changed[0].at, Some(changed_at));
    assert_eq!(lines(&b, "TST")[1], site(Some("any_other")));
    // The newest change to it goes back, and then the one before it: the line is gone again.
    undo(&b, third).unwrap();
    assert_eq!(lines(&b, "TST")[1], site(Some("nobody")));
    undo(&b, second).unwrap();
    assert_eq!(lines(&b, "TST"), json!([own("other_kind")]));
    assert_eq!(rows_in(&b, "who_checks"), 0);

    // Nor is anybody asked about one type because another type was set since.
    let of = |kind, choice| line(None, Some(kind), choice);
    let docs = set(&b, of("docs", None), of("docs", Some("owner"))).unwrap()[0];
    set(&b, of("bug", None), of("bug", Some("nobody"))).unwrap();
    undo(&b, docs).unwrap();
    assert_eq!(
        lines(&b, "TST"),
        json!([own("other_kind"), of("bug", Some("nobody"))])
    );

    // The owner chose the same again since. That is the newer word, so it is asked about.
    let b = Bench::quick();
    let first = set(&b, own("other_kind"), own("owner")).unwrap()[0];
    set(&b, own("owner"), own("nobody")).unwrap();
    set(&b, own("nobody"), own("owner")).unwrap();
    assert!(matches!(
        undo(&b, first),
        Err(CoreError::ChangedSince { .. })
    ));
    assert_eq!(lines(&b, "TST"), json!([own("owner")]));
    undo_anyway(&b, first).unwrap();
    assert_eq!(lines(&b, "TST"), json!([own("other_kind")]));
}

#[test]
fn a_project_takes_its_lines_into_the_trash_and_brings_them_back() {
    let b = Bench::quick();
    let (website, other) = (project(&b, "Website"), project(&b, "Another one"));
    let site = |kind, choice| line(Some(website), kind, choice);
    set(&b, site(None, None), site(None, Some("owner"))).unwrap();
    set(
        &b,
        site(Some("bug"), None),
        site(Some("bug"), Some("nobody")),
    )
    .unwrap();
    let another = line(Some(other), None, Some("any_other"));
    set(&b, line(Some(other), None, None), another.clone()).unwrap();
    let all = lines(&b, "TST");
    assert_eq!(all.as_array().unwrap().len(), 4);

    // In the trash: the page of the team has none of its lines, and they are all kept.
    let at = newest_event(&b);
    trash(&b, TrashKind::Project, website);
    assert_eq!(
        lines(&b, "TST"),
        json!([line(None, None, Some("other_kind")), another])
    );
    assert_eq!(rows_in(&b, "who_checks"), 3);
    let told = b.store.changes_since(at).unwrap();
    assert!(told.parts.contains(&Part::Teams), "{told:?}");
    // Back from the trash: there again, as they were.
    let at = newest_event(&b);
    put_back(&b, TrashKind::Project, website);
    assert_eq!(lines(&b, "TST"), all);
    let told = b.store.changes_since(at).unwrap();
    assert!(told.parts.contains(&Part::Teams), "{told:?}");

    // Removed for good: its lines go with it, and nobody else's.
    trash(&b, TrashKind::Project, website);
    empty(&b, &[(TrashKind::Project, &website)]);
    assert_eq!(rows_in(&b, "who_checks"), 1);
    assert_eq!(
        lines(&b, "TST"),
        json!([line(None, None, Some("other_kind")), another])
    );
    // The history still reads, without a name that is gone.
    let said = b.store.history(None, None, 1000).unwrap();
    let about: Vec<&str> = said
        .iter()
        .filter(|one| one.what == "team.who_checks")
        .filter_map(|one| one.after.as_deref())
        .collect();
    assert_eq!(
        about,
        [
            "Another one: Any other agent",
            "bug in a project that was permanently removed: No review",
            "a project that was permanently removed: Only me",
        ]
    );
}

/// The lines of a project went into the trash with it, so they count for nothing until it is
/// back. No issue can be asked about meanwhile: none comes back without its project.
#[test]
fn a_line_of_a_project_in_the_trash_counts_for_nothing() {
    let b = Bench::quick();
    let website = project(&b, "Website");
    let site = line(Some(website), None, Some("owner"));
    set(&b, line(Some(website), None, None), site).unwrap();
    let mut new = new_issue("An issue");
    new.project = Some(website);
    let id = create(&b, new);
    b.store
        .set_status(&owner_ctx(), &id, "needs_check")
        .unwrap();
    let checks = || {
        let view = b.store.view_issue(&id).unwrap();
        let rows = b.store.rows(Rows::Current { team: None }).unwrap();
        let row = rows.rows.iter().find(|row| row.id == id).unwrap();
        let flagged = row.flags.contains(&Flag::NeedsYourCheck);
        (view.who_checks.who, view.who_checks.from, flagged)
    };
    let asked = || {
        let what = Checked::Issue;
        b.store
            .who_checks("TST", Some(website), None, what)
            .unwrap()
    };
    assert_eq!(checks(), (WhoChecks::Owner, From::Project, true));
    // By itself first, and then its project: so it has a place of its own in the trash.
    trash(&b, TrashKind::Issue, &id);
    trash(&b, TrashKind::Project, website);
    assert_eq!(asked(), (WhoChecks::OtherKind, From::Team));
    let alone = b.store.put_back(&owner_ctx(), TrashKind::Issue, &id);
    assert!(invalid(alone).contains("Restore it before restoring"));
    put_back(&b, TrashKind::Project, website);
    assert_eq!(asked(), (WhoChecks::Owner, From::Project));
    put_back(&b, TrashKind::Issue, &id);
    assert_eq!(checks(), (WhoChecks::Owner, From::Project, true));
    assert_eq!(asked(), (WhoChecks::Owner, From::Project));
}

#[test]
fn a_team_goes_with_all_of_its_lines() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let website = project(&b, "Website");
    let docs = line(None, Some("docs"), Some("owner"));
    set(&b, line(None, Some("docs"), None), docs).unwrap();
    let site = line(Some(website), None, Some("nobody"));
    set(&b, line(Some(website), None, None), site).unwrap();
    let theirs = line(None, None, Some("owner"));
    let other = What::Team("OTH".into());
    let first = line(None, None, Some("other_kind"));
    change_it(&b, other, Field::WhoChecks, first, theirs.clone()).unwrap();
    trash(&b, TrashKind::Team, "TST");
    assert_eq!(rows_in(&b, "who_checks"), 3);
    put_back(&b, TrashKind::Team, "TST");
    assert_eq!(lines(&b, "TST").as_array().unwrap().len(), 3);
    trash(&b, TrashKind::Team, "TST");
    empty(&b, &[(TrashKind::Team, &"TST")]);
    assert_eq!(rows_in(&b, "who_checks"), 1);
    assert_eq!(lines(&b, "OTH"), json!([theirs]));
}

#[test]
fn a_team_that_begins_like_another_gets_the_lines_for_types_alone() {
    let b = Bench::quick();
    let website = project(&b, "Website");
    let own = line(None, None, Some("nobody"));
    set(&b, line(None, None, Some("other_kind")), own).unwrap();
    for (kind, choice) in [("docs", "owner"), ("bug", "any_other")] {
        let to = json!({ "project": null, "type": kind, "issues": choice, "pulls": "nobody" });
        set(&b, line(None, Some(kind), None), to).unwrap();
    }
    let site = line(Some(website), Some("docs"), Some("nobody"));
    set(&b, line(Some(website), Some("docs"), None), site).unwrap();
    let at = newest_event(&b);
    let made = b
        .store
        .add_team_like(&owner_ctx(), "TSU", "Next", "TST")
        .unwrap();
    assert_eq!(
        made.took,
        ["Statuses", "Review rules", "Who checks, by type of work"]
    );
    assert_eq!(made.left, ["Repositories", "People", "Permissions"]);
    // Who checks the team's work is the new team's own to say, and it has no projects yet.
    assert_eq!(
        lines(&b, "TSU"),
        json!([
            line(None, None, Some("other_kind")),
            { "project": null, "type": "bug", "issues": "any_other", "pulls": "nobody" },
            { "project": null, "type": "docs", "issues": "owner", "pulls": "nobody" },
        ])
    );
    let asked = |kind| {
        b.store
            .who_checks("TSU", None, kind, Checked::Issue)
            .unwrap()
    };
    assert_eq!(asked(Some("docs")), (WhoChecks::Owner, From::Type));
    assert_eq!(asked(Some("chore")), (WhoChecks::OtherKind, From::Team));
    // Taking the new team back takes its lines along, and leaves the first team's.
    let before = lines(&b, "TST");
    let add = lines_after(&b, at);
    undo(&b, add[0].event).unwrap();
    assert_eq!(lines(&b, "TST"), before);

    // A team without lines for types says nothing about them.
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let made = b
        .store
        .add_team_like(&owner_ctx(), "TSV", "Third", "OTH")
        .unwrap();
    assert_eq!(made.took, ["Statuses", "Review rules"]);
}

#[test]
fn the_page_gets_the_lines_in_one_order_and_the_history_in_words() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let (zebra, apple) = (project(&b, "zebra"), project(&b, "Apple"));
    // A team that never chose has its own line, with the first choice.
    assert_eq!(
        lines(&b, "OTH"),
        json!([line(None, None, Some("other_kind"))])
    );
    let at = newest_event(&b);
    for (project, kind, choice) in [
        (Some(zebra), Some("docs"), "nobody"),
        (Some(zebra), None, "owner"),
        (None, Some("docs"), "any_other"),
        (Some(apple), Some("bug"), "owner"),
        (None, Some("bug"), "nobody"),
    ] {
        let to = line(project, kind, Some(choice));
        set(&b, line(project, kind, None), to).unwrap();
    }
    let with_pulls = json!({ "project": null, "type": null, "issues": "owner", "pulls": "nobody" });
    set(&b, line(None, None, Some("other_kind")), with_pulls.clone()).unwrap();
    // The team, its types by name, then each project by name with its types.
    assert_eq!(
        lines(&b, "TST"),
        json!([
            with_pulls,
            line(None, Some("bug"), Some("nobody")),
            line(None, Some("docs"), Some("any_other")),
            line(Some(apple), Some("bug"), Some("owner")),
            line(Some(zebra), None, Some("owner")),
            line(Some(zebra), Some("docs"), Some("nobody")),
        ])
    );
    assert_eq!(
        lines(&b, "OTH"),
        json!([line(None, None, Some("other_kind"))])
    );
    let said: Vec<(Option<String>, Option<String>)> = lines_after(&b, at)
        .into_iter()
        .map(|one| (one.before, one.after))
        .collect();
    let to = |words: &str| (None, Some(words.to_owned()));
    assert_eq!(
        said,
        [
            to("docs in zebra: No review"),
            to("zebra: Only me"),
            to("docs: Any other agent"),
            to("bug in Apple: Only me"),
            to("bug: No review"),
            (
                Some("Different model if available".into()),
                Some("Only me, pull requests: No review".into())
            ),
        ]
    );
}

/// The list of issues asks for many at once, in SQL. It has to say what the nearest line says,
/// whichever lines there are, and the same as the page of each issue.
#[test]
fn a_row_goes_by_the_same_line_as_its_issue() {
    let places = [
        (false, None, "any_other"),
        (false, Some("bug"), "owner"),
        (true, None, "nobody"),
        (true, Some("bug"), "owner"),
    ];
    for with in 0..16_u8 {
        let b = Bench::quick();
        let website = project(&b, "Website");
        for (bit, (in_project, kind, choice)) in places.iter().enumerate() {
            if with & (1 << bit) != 0 {
                let project = in_project.then_some(website);
                let to = line(project, *kind, Some(choice));
                // The team's own line is always there.
                let own = (project.is_none() && kind.is_none()).then_some("other_kind");
                set(&b, line(project, *kind, own), to).unwrap();
            }
        }
        // Whether the nearest of the lines that an issue can have says "Only me". The last of
        // those that are there is the nearest.
        let owner = |among: u8| {
            let there = |bit: &usize| with & among & (1 << bit) != 0;
            (0..4).rev().find(there).map(|bit| places[bit].2) == Some("owner")
        };
        let mut ids = Vec::new();
        for (kind, project, among) in [
            (Some("bug"), Some(website), 0b1111),
            (Some("docs"), Some(website), 0b0101),
            (Some("bug"), None, 0b0011),
            (None, None, 0b0001),
        ] {
            let mut new = new_issue("An issue");
            (new.kind, new.project) = (kind.map(Into::into), project);
            let id = create(&b, new);
            b.store
                .set_status(&owner_ctx(), &id, "needs_check")
                .unwrap();
            ids.push((id, owner(among)));
        }
        let rows = b.store.rows(Rows::Current { team: None }).unwrap();
        let waiting = ids.iter().filter(|(_, owner)| *owner).count();
        assert_eq!(
            b.store.numbers().unwrap().waiting as usize,
            waiting,
            "{with:04b}"
        );
        for (id, owner) in ids {
            let view = b.store.view_issue(&id).unwrap();
            let row = rows.rows.iter().find(|row| row.id == id).unwrap();
            let waits_for_the_owner = row.flags.contains(&Flag::NeedsYourCheck);
            assert_eq!(waits_for_the_owner, owner, "{with:04b} {id}");
            assert_eq!(view.owner_accepts, owner, "{with:04b} {id}");
            assert_eq!(
                view.who_checks.who == WhoChecks::Owner,
                owner,
                "{with:04b} {id}"
            );
        }
    }
}

/// An issue that goes to another team leaves its project, and goes by that team's lines.
#[test]
fn an_issue_in_another_team_goes_by_that_team() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let website = project(&b, "Website");
    let site = line(Some(website), None, Some("owner"));
    set(&b, line(Some(website), None, None), site).unwrap();
    let mut new = new_issue("An issue");
    new.project = Some(website);
    let id = create(&b, new);
    let checks = b.store.view_issue(&id).unwrap().who_checks;
    assert_eq!((checks.who, checks.from), (WhoChecks::Owner, From::Project));
    let moved = b
        .store
        .move_to_team(
            &owner_ctx(),
            std::slice::from_ref(&id),
            "OTH",
            &Default::default(),
        )
        .unwrap();
    let there = &moved.issues[0].to;
    let checks = b.store.view_issue(there).unwrap().who_checks;
    assert_eq!(
        (checks.who, checks.from),
        (WhoChecks::OtherKind, From::Team)
    );
    assert_eq!(checks.set_for, "the team OTH");
}

/// Who checks its work isn't an agent's to choose. So no way that an agent has leads its issue
/// to another choice, and all of them stay open where the choice is the same.
#[test]
fn no_way_of_an_agent_leads_to_another_choice() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let (strict, same) = (project(&b, "Strict"), project(&b, "Same"));
    let (loose, pulls) = (project(&b, "Loose"), project(&b, "Loose for pull requests"));
    for (project, choice, of_pulls) in [
        (strict, "owner", None),
        (same, "owner", None),
        (loose, "nobody", None),
        (pulls, "owner", Some("nobody")),
    ] {
        let mut to = line(Some(project), None, Some(choice));
        to["pulls"] = json!(of_pulls);
        set(&b, line(Some(project), None, None), to).unwrap();
    }
    let a = b.agent("agent-a", "one");
    let forbidden = |result: Result<(), CoreError>, why: &str| match result {
        Err(CoreError::Forbidden(message)) => assert!(message.contains(why), "{message}"),
        other => panic!("not forbidden: {other:?}"),
    };
    let new = |title: &str, project: Option<i64>, kind: &str| {
        let mut new = new_issue(title);
        (new.project, new.kind) = (project, Some(kind.into()));
        new
    };
    let id = create(&b, new("Dye the wool", Some(strict), "feature"));
    let above = create(&b, new("All of the wool", Some(loose), "docs"));
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let to = |id: &str, field, from: Value, to: Value| nonlinear_core::Edit {
        what: What::Issue(id.into()),
        changes: vec![nonlinear_core::Change { field, from, to }],
    };
    let edits = |edits: &[nonlinear_core::Edit]| b.store.edit(&a.ctx(), edits).map(drop);
    let moves = |project: Option<i64>| to(&id, Field::Project, json!(strict), json!(project));
    let checks = || b.store.view_issue(&id).unwrap().who_checks.who;

    // To another project, or out of every one: alone, among other edits, and by "non edit".
    let owner_can = "so only the owner can move TST-1 there";
    for project in [Some(loose), Some(pulls), None] {
        forbidden(edits(&[moves(project)]), owner_can);
        let title = to(&id, Field::Title, json!("Dye the wool"), json!("Dye it"));
        forbidden(edits(&[title, moves(project)]), owner_can);
        let none = [(&[][..], &[][..]); 3];
        let one = b
            .store
            .edit_issue(&a.ctx(), &id, &moves(project).changes, none, false);
        forbidden(one.map(drop), owner_can);
    }
    // One that it filed itself and that nobody has.
    let filed = b
        .store
        .create_issue(
            &a.ctx(),
            new("Card the fleece", Some(strict), "feature"),
            false,
        )
        .unwrap();
    let mine = to(&filed, Field::Project, json!(strict), json!(loose));
    forbidden(edits(&[mine]), "so only the owner can move TST-3 there");
    // The type and the team are the owner's to change.
    let kind = to(&id, Field::Type, json!("feature"), json!("docs"));
    forbidden(edits(&[kind]), "Only the owner changes the type");
    let had = Default::default();
    let team = b
        .store
        .move_to_team(&a.ctx(), std::slice::from_ref(&id), "OTH", &had);
    forbidden(team.map(drop), "Only the owner moves an issue");
    // A parent brings nothing along.
    edits(&[to(&id, Field::Parent, json!(null), json!(above))]).unwrap();
    assert_eq!(checks(), WhoChecks::Owner);
    edits(&[to(&id, Field::Parent, json!(above), json!(null))]).unwrap();

    // Filing the same work anew where a looser choice counts, also with a yes to the copy,
    // below another issue, with another type, and in another team.
    let docs = line(Some(strict), Some("docs"), Some("nobody"));
    set(&b, line(Some(strict), Some("docs"), None), docs).unwrap();
    let mut part = new("Dye the wool", Some(loose), "feature");
    part.parent = Some(id.clone());
    let mut below = part.clone();
    below.parent = Some(above.clone());
    let mut elsewhere = new("Dye the wool", None, "feature");
    elsewhere.team = Some("OTH".into());
    let looks = "TST-1 looks like the same work";
    for again in [
        new("Dye the wool", Some(loose), "feature"),
        new("Dye the wool", Some(pulls), "feature"),
        new("Dye the wool", None, "feature"),
        new("Dye the wool", Some(strict), "docs"),
        below,
        elsewhere.clone(),
    ] {
        let list = [new("Something else", None, "bug"), again.clone()];
        let made = b.store.create_issue(&a.ctx(), again, true);
        forbidden(made.map(drop), looks);
        let made = b
            .store
            .create_many(&a.ctx(), list.into(), vec![None, None], true);
        forbidden(made.map(drop), looks);
    }
    assert_eq!(checks(), WhoChecks::Owner);

    // The project inherited from the parent counts, even when both are new.
    set(
        &b,
        line(None, None, Some("other_kind")),
        line(None, None, Some("owner")),
    )
    .unwrap();
    let mut copy = new("Dye the wool", None, "feature");
    let list = vec![new("A new parent", Some(loose), "feature"), copy.clone()];
    forbidden(
        b.store
            .create_many(&a.ctx(), list, vec![None, Some(0)], true)
            .map(drop),
        looks,
    );
    copy.parent = Some(above.clone());
    forbidden(
        b.store
            .create_many(&a.ctx(), vec![copy], vec![None], true)
            .map(drop),
        looks,
    );

    // A part may be called like what is above it, also where nobody checks it, and in a list.
    let part = b.store.create_issue(&a.ctx(), part, false).unwrap();
    // It has to stay a part of that work unless the owner says otherwise.
    let parent = |next| to(&part, Field::Parent, json!(id), next);
    forbidden(edits(&[parent(json!(above))]), looks);
    forbidden(edits(&[parent(json!(null))]), looks);
    b.store.edit(&owner_ctx(), &[parent(json!(null))]).unwrap();
    let list = ["feature", "docs", "docs"].map(|kind| new("Spin the yarn", Some(strict), kind));
    b.store
        .create_many(&a.ctx(), list.into(), vec![None, Some(0), Some(1)], true)
        .unwrap();
    // A stricter place is no way around a check.
    let docs = new("Wind the skeins", Some(strict), "docs");
    b.store.create_issue(&a.ctx(), docs, false).unwrap();
    let stricter = new("Wind the skeins", Some(strict), "feature");
    b.store.create_issue(&a.ctx(), stricter, true).unwrap();

    // The same choice: it moves, and it files a copy that it says is other work.
    edits(&[moves(Some(same))]).unwrap();
    let copy = new("Dye the wool", Some(strict), "feature");
    b.store.create_issue(&a.ctx(), copy, true).unwrap();
    // Another agent that has nothing to do with it files its own work in another team. And
    // the owner may do all of it.
    let z = b.agent("agent-b", "two");
    b.store.create_issue(&z.ctx(), elsewhere, false).unwrap();
    let back = to(&id, Field::Project, json!(same), json!(loose));
    b.store.edit(&owner_ctx(), &[back]).unwrap();
    assert_eq!(checks(), WhoChecks::Nobody);
}
