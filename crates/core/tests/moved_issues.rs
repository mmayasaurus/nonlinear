//! Moving issues to another team: what comes along, what stays behind, and that the old
//! ID goes on meaning the same issue.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::edits::{
    agent_in, all_there_is, basics, change_it, edit, events_after, id_of, invalid, left,
    new_project, nothing_changes, row, set, status,
};
use common::{create, new_issue, newest_event, question, row_id, seed};
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{
    CoreError, Field, Flag, IssueView, ListFilter, MovedIssue, NewLabel, Part, Rows, StandDownCode,
    What,
};
use serde_json::json;

/// A bench with a second team.
fn two_teams() -> Bench {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    b
}

fn move_to(b: &Bench, ids: &[&str], team: &str) -> Result<Vec<MovedIssue>, CoreError> {
    let ids: Vec<String> = ids.iter().map(|id| (*id).into()).collect();
    let moved = b
        .store
        .move_to_team(&owner_ctx(), &ids, team, &b.shown_all(&ids))?;
    Ok(moved.issues)
}

/// Moves one and gives back its new ID.
fn moved(b: &Bench, id: &str, team: &str) -> String {
    let [moved] = &move_to(b, &[id], team).unwrap()[..] else {
        panic!("one was moved")
    };
    moved.to.clone()
}

fn view(b: &Bench, id: &str) -> IssueView {
    b.store.view_issue(id).unwrap()
}

#[test]
fn an_issue_in_another_team_answers_to_both_ids() {
    let b = two_teams();
    let a = b.agent("agent-a", "one");
    b.issue("The first");
    let theirs = create(&b, {
        let mut new = new_issue("Theirs");
        new.team = Some("OTH".into());
        new
    });
    let id = b.issue("Elephants");
    let mut below = new_issue("Below it");
    below.parent = Some(id.clone());
    let below = create(&b, below);
    b.store
        .relate(&owner_ctx(), &id, "blocks", "TST-1")
        .unwrap();
    let decision = {
        let ask = b.store.ask(&a.ctx(), question(&id)).unwrap();
        b.store.answer(&owner_ctx(), ask, "Giraffes.").unwrap();
        "Giraffes."
    };
    let at = newest_event(&b);
    let done = move_to(&b, &[" tst-2 "], "oth").unwrap();
    assert_eq!(
        serde_json::to_value(&done).unwrap(),
        json!([{ "from": "TST-2", "to": "OTH-2", "left_project": null, "left_labels": [],
                 "hidden_status": null }])
    );
    let (old, new) = (id.as_str(), "OTH-2");
    assert_eq!(theirs, "OTH-1");

    // Whatever takes an ID takes both, and says the one of today.
    for id in [old, new, "tst-2"] {
        assert_eq!(view(&b, id).id, new, "{id}");
        let found = b.store.search(id, 0).unwrap();
        assert_eq!(
            (found[0].id.as_str(), found[0].title.as_str()),
            (new, "Elephants"),
            "{id}"
        );
        let page = b.store.rows(Rows::These(vec![id.into()])).unwrap();
        assert_eq!(
            (page.rows[0].id.as_str(), page.gone.len()),
            (new, 0),
            "{id}"
        );
        assert_eq!(
            b.store.history(Some(id), None, 1).unwrap()[0]
                .issue
                .as_deref(),
            Some(new)
        );
        b.store.comment(&owner_ctx(), id, "Hm.").unwrap();
        let brief = b.store.brief(&a.ctx(), id, None).unwrap();
        assert!(brief.contains(decision), "{id}: {brief}");
    }
    assert_eq!(view(&b, new).comments.len(), 3);
    b.store.claim(&a.ctx(), old, false, &[]).unwrap();
    b.store.done(&a.ctx(), old, "Did it.").unwrap();
    assert_eq!(view(&b, new).status_kind, "needs_check");
    // Where others name it, too.
    assert_eq!(row(&b, &below).parent.as_deref(), Some(new));
    let blocked = Flag::Blocked {
        by: vec![new.into()],
    };
    assert!(row(&b, "TST-1").flags.contains(&blocked));

    // A window that has the old one has to take it off, and those that name it.
    let changes = b.store.changes_since(at).unwrap();
    for id in [old, new, "TST-1", &below] {
        assert!(
            changes.issues.iter().any(|changed| changed == id),
            "{id}: {changes:?}"
        );
    }
    assert!(changes.parts.contains(&Part::Asks));

    // Nobody else ever gets the old number, in whatever way one is given.
    assert_eq!(b.issue("The next"), "TST-4");
    let again = moved(&b, &theirs, "TST");
    assert_eq!(again, "TST-5");
    assert_eq!(view(&b, old).title, "Elephants");
    // It gets its own old one, so that it doesn't collect them.
    assert_eq!(moved(&b, new, "TST"), old);
    assert_eq!(
        (view(&b, new).id, view(&b, old).id),
        (old.into(), old.into())
    );
    assert_eq!(moved(&b, old, "OTH"), new);
    assert_eq!(view(&b, old).id, new);

    // One in the trash is in the trash under both.
    seed(
        &b,
        "seed",
        "UPDATE issues SET trashed_at = 1 WHERE title = 'Elephants'",
    );
    for id in [old, new] {
        let error = b.store.view_issue(id).unwrap_err().to_string();
        assert_eq!(error, "OTH-2 is in Trash.");
    }
}

#[test]
fn what_stays_behind_in_a_move_is_named() {
    let b = two_teams();
    let label = |team: Option<&str>, group: Option<&str>, name: &str| {
        let new = NewLabel {
            team: team.map(Into::into),
            group: group.map(Into::into),
            name: name.into(),
            color: None,
        };
        b.store.add_label_to_team(&owner_ctx(), new).unwrap()
    };
    let everywhere = label(None, None, "Everywhere");
    let red = label(Some("TST"), None, "Red");
    let big = label(Some("TST"), Some("Size"), "Big");
    let old = label(Some("TST"), None, "Old");
    label(Some("OTH"), None, "Old");
    // Written in other capitals it is still like it.
    let their_red = label(Some("OTH"), None, "RED");
    let project = b
        .store
        .add_project(&owner_ctx(), new_project("A project"))
        .unwrap();
    let id = b.issue("An issue");
    for label in [red, big, everywhere, old] {
        set(
            &b,
            &id,
            Field::Labels,
            json!(null),
            json!({ "add": [label] }),
        )
        .unwrap();
    }
    set(&b, &id, Field::Project, json!(null), json!(project)).unwrap();
    // What doesn't show was not there for anybody to miss.
    seed(
        &b,
        "seed",
        &format!("UPDATE labels SET trashed_at = 1 WHERE id = {old}"),
    );
    let plain = b.issue("Another issue");
    let whole = view(&b, &id);
    b.pass(60_000);

    let (done, events) = left(&b, || move_to(&b, &[&id, &plain], "OTH").unwrap());
    assert_eq!(
        serde_json::to_value(done).unwrap(),
        json!([
            { "from": "TST-1", "to": "OTH-1", "left_project": "A project",
              "left_labels": ["Size › Big"], "hidden_status": null },
            { "from": "TST-2", "to": "OTH-2", "left_project": null, "left_labels": [],
              "hidden_status": null },
        ])
    );
    let now = row(&b, "OTH-1");
    assert_eq!((now.team.as_str(), now.project), ("OTH", None));
    assert_eq!(now.labels, [everywhere, their_red]);
    assert_eq!(
        (now.status, now.status_kind.as_str()),
        (status(&b, "OTH", "todo"), "todo")
    );
    // The history has all of it, so that it can be put back.
    let [event, _] = &events[..] else {
        panic!("{events:?}")
    };
    assert_eq!(event.kind, "issue.team");
    assert_eq!(event.before["issue"], "TST-1");
    assert_eq!(event.before["project"], json!(project));
    assert_eq!(event.before["labels"], json!([red, big, everywhere, old]));
    assert_eq!(event.before["status"], json!(status(&b, "TST", "todo")));
    assert_eq!(event.after["labels"], json!([their_red, everywhere]));
    // Everything else came along.
    let then = view(&b, "OTH-1");
    assert_eq!(
        (then.title, then.created_at),
        (whole.title, whole.created_at)
    );
    assert_eq!(then.updated_at, whole.updated_at + 60_000);
    let line = &b.store.history(Some("OTH-1"), None, 1).unwrap()[0];
    assert_eq!(
        (line.before.as_deref(), line.after.as_deref()),
        (Some("TST-1"), Some("OTH-1"))
    );

    // Of a group with one label at most it keeps the one that was put on last.
    let small = label(Some("OTH"), Some("Size"), "Small");
    label(Some("OTH"), Some("size"), "big");
    let id = b.issue("Two of one group");
    let theirs = label(Some("TST"), Some("Size"), "Small");
    let any = |to: bool| {
        change_it(&b, What::Label(big), Field::PickOne, json!(!to), json!(to)).unwrap();
    };
    any(false);
    for label in [big, theirs] {
        set(
            &b,
            &id,
            Field::Labels,
            json!(null),
            json!({ "add": [label] }),
        )
        .unwrap();
    }
    let done = move_to(&b, &[&id], "OTH").unwrap();
    assert_eq!(row(&b, &done[0].to).labels, [small]);
    assert_eq!(done[0].left_labels, ["Size › Big"]);
}

/// A status is matched by its kind, and the issue goes to the top there.
#[test]
fn a_moved_issue_has_a_status_of_the_same_kind() {
    let b = two_teams();
    let mut names = Vec::new();
    for status in basics(&b).teams[0].statuses.clone() {
        let name = format!("Their {}", status.name);
        change_it(
            &b,
            What::Status(status.id),
            Field::Name,
            json!(status.name),
            json!(name),
        )
        .unwrap();
        names.push((status.kind, status.id, status.hidden));
    }
    assert_eq!(names.len(), 9);
    for (kind, theirs, hidden) in names {
        let id = b.issue("An issue");
        if hidden {
            let there = format!(
                "UPDATE issues SET status_id = (SELECT id FROM statuses WHERE kind = '{kind}'
                     AND team_id = issues.team_id) WHERE id = {}",
                row_id(&b, &id)
            );
            seed(&b, "seed", &there);
        } else {
            b.store.set_status(&owner_ctx(), &id, &kind).unwrap();
        }
        let before = row(&b, &id);
        b.clock.advance(10);
        let first = moved(&b, &id, "OTH");
        let after = row(&b, &first);
        assert_eq!(
            (after.status, after.status_kind.as_str()),
            (theirs, kind.as_str())
        );
        assert_eq!(after.finished_at, before.finished_at, "{kind}");
        assert_eq!(after.status_since, before.status_since, "{kind}");
        let second = b.issue("Another issue");
        b.store
            .set_status(&owner_ctx(), &second, "backlog")
            .unwrap();
        if kind == "backlog" {
            let second = moved(&b, &second, "OTH");
            assert!(row(&b, &second).order < after.order);
        }
    }
}

#[test]
fn a_move_cannot_put_an_issue_back_into_a_status_of_another_type() {
    let b = two_teams();
    let id = b.issue("One");
    let first = row(&b, &id).status;
    let waiting = b
        .store
        .add_status(&owner_ctx(), "TST", "Waiting", "todo")
        .unwrap();
    let other = moved(&b, &id, "OTH");
    let movement = newest_event(&b);
    change_it(
        &b,
        What::Status(first),
        Field::Type,
        json!("todo"),
        json!("done"),
    )
    .unwrap();
    let changed = newest_event(&b);
    let b = common::bin::restart(b);
    let error = b.store.undo(&owner_ctx(), movement, None).unwrap_err();
    assert!(
        error.to_string().contains("status type has changed"),
        "{error}"
    );
    assert_eq!(row(&b, &other).status_kind, "todo");
    b.store.undo(&owner_ctx(), changed, None).unwrap();
    b.store.undo(&owner_ctx(), movement, None).unwrap();
    assert_eq!(row(&b, &id).status, first);

    // The same for a move within the team. In another team, the type isn't the reason.
    let moves = set(&b, &id, Field::Status, json!(first), json!(waiting)).unwrap();
    change_it(
        &b,
        What::Status(first),
        Field::Type,
        json!("todo"),
        json!("done"),
    )
    .unwrap();
    let why = || {
        let error = b.store.undo(&owner_ctx(), moves[0], None).unwrap_err();
        error.to_string()
    };
    assert!(why().contains("status type has changed"), "{}", why());
    moved(&b, &id, "OTH");
    assert!(why().contains("belongs to another team"), "{}", why());
}

/// Whoever may work in the new team keeps it, and for anybody else it is over.
#[test]
fn a_claim_goes_along_if_its_agent_may_work_there() {
    let b = two_teams();
    let both = agent_in(&b, "agent-a", &["TST", "OTH"]);
    let one = agent_in(&b, "agent-b", &["TST"]);
    let ids = [b.issue("Goes along"), b.issue("Stays behind")];
    b.store.claim(&both.ctx(), &ids[0], false, &[]).unwrap();
    b.store.claim(&one.ctx(), &ids[1], false, &[]).unwrap();
    b.store
        .comment(&one.ctx(), &ids[1], "I tried this.")
        .unwrap();
    let at = newest_event(&b);
    move_to(&b, &[&ids[0], &ids[1]], "OTH").unwrap();

    let kept = view(&b, "OTH-1");
    assert_eq!(kept.claim.unwrap().crew, "agent-a");
    assert_eq!(
        (kept.status_kind.as_str(), kept.handoffs.len()),
        ("progress", 0)
    );
    // It hears of the new number once, with the answer to whatever it asks for next. By
    // the old one it can go on.
    let due = || b.store.notice_for(both.id).unwrap();
    let notice = due().unwrap();
    assert_eq!(notice.line, "TST-1 is OTH-1 now.");
    // The other one lost its issue, and hears that instead.
    let lost = b.store.notice_for(one.id).unwrap().unwrap();
    assert_eq!(
        (lost.moves.len(), &*lost.line),
        (
            0,
            "Your claim on OTH-2 ended less than a minute ago: the issue went to another team. \
             You're not on that team. Stop working on this issue."
        )
    );
    // Somebody else's mark is none.
    b.store.told(one.id, &notice).unwrap();
    assert_eq!(due().unwrap(), notice);
    b.store.told(both.id, &notice).unwrap();
    assert_eq!(due(), None);
    let ask = b.store.ask(&both.ctx(), question(&ids[0])).unwrap();
    b.store.answer(&owner_ctx(), ask, "Yes.").unwrap();
    let back = moved(&b, "OTH-1", "TST");
    let both_at_once = due().unwrap();
    assert_eq!(
        both_at_once.line,
        format!("OTH-1 is {back} now. Answered: {back}. Run `non view {back}`.")
    );
    // There and back again before it heard of it: nothing is another than it knows.
    assert_eq!(moved(&b, &back, "OTH"), "OTH-1");
    assert_eq!(due().unwrap().moves, []);
    b.store.told(both.id, &due().unwrap()).unwrap();
    // Whoever hears it late knows it by the ID that they heard.
    b.store.told(both.id, &both_at_once).unwrap();
    assert_eq!(due().unwrap().line, format!("{back} is OTH-1 now."));
    b.store.told(both.id, &due().unwrap()).unwrap();
    assert_eq!(due(), None);
    b.store
        .comment(&both.ctx(), &ids[0], "Still at it.")
        .unwrap();
    let mine = ListFilter {
        mine: true,
        ..ListFilter::default()
    };
    let mine = b.store.list_issues(&both.ctx(), mine).unwrap();
    assert_eq!(mine[0].id, "OTH-1");

    let ended = view(&b, "OTH-2");
    assert_eq!((ended.claim, ended.status_kind.as_str()), (None, "todo"));
    let handoff = &ended.handoffs[0];
    assert_eq!(
        handoff.reason.as_deref(),
        Some("The owner moved it to the team OTH, where it is OTH-2 now.")
    );
    assert_eq!(handoff.tried, "I tried this.");
    let refused = b.store.comment(&one.ctx(), &ids[1], "Hm.").map(drop);
    // A comment is always fine. Going on isn't.
    refused.unwrap();
    let Err(CoreError::StandDown { code, message, .. }) =
        b.store.done(&one.ctx(), &ids[1], "Did it.")
    else {
        panic!("it isn't its own any more")
    };
    assert_eq!(code, StandDownCode::WrongTeam);
    assert!(
        message.contains("You don't work in the team OTH") && message.contains("OTH-2"),
        "{message}"
    );
    let words: Vec<String> = events_after(&b, at)
        .iter()
        .filter(|event| event.kind == "claim.end")
        .map(|event| id_of(&b, event.issue.unwrap()))
        .collect();
    assert_eq!(words, ["OTH-2"]);
    let lines = b.store.history(Some("OTH-2"), None, 10).unwrap();
    let line = lines.iter().find(|line| line.what == "claim.end").unwrap();
    assert_eq!(
        line.after.as_deref(),
        Some("The issue moved to another team")
    );
}

/// What an agent hears of an issue in a team where it can't work never says to claim it
/// again, because that is refused. Not to a checker either, and not if the issue went
/// there after the claim had ended.
#[test]
fn an_agent_isnt_told_to_claim_an_issue_where_it_doesnt_work() {
    let b = two_teams();
    let worker = b.agent("agent-a", "one");
    let here = agent_in(&b, "agent-b", &["TST"]);
    let ids = [b.issue("In a check"), b.issue("Left before")];
    let heard = || b.store.notice_for(here.id).unwrap().unwrap();

    b.store.claim(&worker.ctx(), &ids[0], false, &[]).unwrap();
    b.store.done(&worker.ctx(), &ids[0], "Built.").unwrap();
    b.store.claim(&here.ctx(), &ids[0], false, &[]).unwrap();
    let there = moved(&b, &ids[0], "OTH");
    let notice = heard();
    assert_eq!(
        notice.line,
        format!(
            "Your claim on {there} ended less than a minute ago: the issue went to another team. \
             You're not on that team. Stop working on this issue."
        )
    );
    assert!(b.store.claim(&here.ctx(), &there, false, &[]).is_err());
    b.store.told(here.id, &notice).unwrap();

    b.store.claim(&here.ctx(), &ids[1], false, &[]).unwrap();
    b.store
        .end_claim(&owner_ctx(), &ids[1], None, b.shown(&ids[1]).as_ref())
        .unwrap();
    let there = moved(&b, &ids[1], "OTH");
    assert_eq!(
        heard().line,
        format!(
            "Your claim on {there} ended less than a minute ago: the owner ended it. This issue is \
             now on team OTH. You don't work on that team. Stop working on this issue."
        )
    );
    // Back in its own team it can work there, but the owner still has to agree.
    let back = moved(&b, &there, "TST");
    let line = heard().line;
    assert!(
        line.starts_with(&format!("Your claim on {back} ended"))
            && line.ends_with("Ask the owner before continuing."),
        "{line}"
    );
}

/// The branch is the one that the agent made when it began.
#[test]
fn a_handoff_names_the_branch_of_the_id_and_title_from_when_it_began() {
    let b = two_teams();
    let a = b.agent("agent-a", "one");
    let id = b.issue("Count the sheep");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    set(
        &b,
        &id,
        Field::Title,
        json!("Count the sheep"),
        json!("Count the goats"),
    )
    .unwrap();
    let id = moved(&b, &id, "OTH");
    set(
        &b,
        &id,
        Field::Title,
        json!("Count the goats"),
        json!("Count the cows"),
    )
    .unwrap();
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    assert_eq!(
        view(&b, &id).handoffs[0].branch.as_deref(),
        Some("tst-1-count-the-sheep")
    );
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    assert_eq!(
        view(&b, &id).handoffs[0].branch.as_deref(),
        Some("oth-1-count-the-cows")
    );
}

/// A claim that names its other issues by old IDs lets go of none of them.
/// Whoever saw an issue under its old ID saw that issue.
#[test]
fn an_edit_goes_by_the_issue_and_not_by_its_id() {
    let b = two_teams();
    let (parent, id) = (b.issue("Parent"), b.issue("Child"));
    set(&b, &id, Field::Parent, json!(null), json!(parent)).unwrap();
    let new = moved(&b, &parent, "OTH");
    let title = |id: &str| {
        let what = What::Issue(id.into());
        edit(what, Field::Title, json!("Parent"), json!("Two"))
    };
    // Named by both of its IDs it is named twice.
    let twice = b.store.edit(&owner_ctx(), &[title(&parent), title(&new)]);
    assert_eq!(
        invalid(twice),
        "This asks twice for OTH-1 to have another title. Say once what it should be."
    );
    set(&b, &id, Field::Parent, json!(parent), json!(null)).unwrap();
    assert_eq!(row(&b, &id).parent, None);
}

/// A window takes off what it is told of and then asks for it. So once is enough, also
/// for one that went away and is back.
#[test]
fn an_issue_that_is_back_is_told_once() {
    let b = two_teams();
    let id = b.issue("There and back");
    let at = newest_event(&b);
    let away = moved(&b, &id, "OTH");
    assert_eq!(moved(&b, &away, "TST"), id);
    let mut told = b.store.changes_since(at).unwrap().issues;
    told.sort();
    assert_eq!(told, [away, id]);
}

/// Whoever takes an issue after it moved knows it by the ID of today.
#[test]
fn an_agent_hears_only_of_moves_since_it_has_the_issue() {
    let b = two_teams();
    let a = b.agent("agent-a", "one");
    let id = b.issue("An issue");
    let new = moved(&b, &id, "OTH");
    b.store.claim(&a.ctx(), &new, false, &[]).unwrap();
    assert_eq!(b.store.notice_for(a.id).unwrap(), None);
}

/// The first status of its kind that shows there. If the team hides all of them, nobody
/// sees the issue on its board, so the answer says so.
#[test]
fn an_issue_that_nobody_sees_there_is_named() {
    let b = two_teams();
    let (one, two) = (b.issue("One"), b.issue("Two"));
    let review = status(&b, "TST", "review");
    for id in [&one, &two] {
        let todo = status(&b, "TST", "todo");
        set(&b, id, Field::Status, json!(todo), json!(review)).unwrap();
    }
    b.store
        .add_status(&owner_ctx(), "OTH", "Looking", "review")
        .unwrap();
    let theirs = basics(&b).teams[0].statuses.clone();
    let of_kind: Vec<_> = theirs.iter().filter(|one| one.kind == "review").collect();
    let hide = |at: usize| {
        let what = What::Status(of_kind[at].id);
        change_it(&b, what, Field::Hidden, json!(false), json!(true)).unwrap();
    };
    assert_eq!(of_kind.len(), 2);
    hide(0);
    let done = move_to(&b, &[&one], "OTH").unwrap();
    assert_eq!(
        (row(&b, "OTH-1").status, &done[0].hidden_status),
        (of_kind[1].id, &None)
    );
    hide(1);
    let done = move_to(&b, &[&two], "OTH").unwrap();
    assert_eq!(done[0].hidden_status.as_ref(), Some(&of_kind[0].name));
}

/// Its level comes along, and that says that only the owner accepts the work. Without the
/// label nobody would see why.
#[test]
fn the_label_for_the_owners_own_look_comes_along() {
    let b = two_teams();
    let id = b.issue("An issue");
    b.store
        .add_label(&owner_ctx(), &id, "I want to see it")
        .unwrap();
    let done = move_to(&b, &[&id], "OTH").unwrap();
    assert_eq!(done[0].left_labels, [""; 0]);
    let there = view(&b, "OTH-1");
    assert_eq!(there.labels, ["I want to see it"]);
    assert_eq!(there.proof_level, "owner");
}

/// A check can't go on either where its agent doesn't work.
#[test]
fn a_check_ends_when_the_issue_goes_where_its_agent_doesnt_work() {
    let b = two_teams();
    let (a, z) = (b.agent("agent-a", "one"), agent_in(&b, "agent-b", &["TST"]));
    let id = b.issue("An issue");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.done(&a.ctx(), &id, "Did it.").unwrap();
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    assert_eq!(view(&b, &id).claim.unwrap().crew, "agent-b");
    let new = moved(&b, &id, "OTH");
    let there = view(&b, &new);
    assert_eq!(
        (there.claim, there.status_kind.as_str()),
        (None, "needs_check")
    );
    assert_eq!(
        there.handoffs[0].reason.as_deref(),
        Some("The owner moved it to the team OTH, where it is OTH-1 now.")
    );
}

#[test]
fn an_old_id_beside_a_claim_counts() {
    let b = two_teams();
    let a = b.agent("agent-a", "one");
    let waits = b.issue("Waits for an answer");
    b.store.claim(&a.ctx(), &waits, false, &[]).unwrap();
    b.store.ask(&a.ctx(), question(&waits)).unwrap();
    let new = moved(&b, &waits, "OTH");
    let other = b.issue("Another issue");
    let reply = b
        .store
        .claim(&a.ctx(), &other, false, std::slice::from_ref(&waits))
        .unwrap();
    assert_eq!(reply.let_go, [""; 0]);
    assert!(view(&b, &new).claim.is_some());
}

#[test]
fn all_of_them_move_or_none() {
    let b = two_teams();
    let a = b.agent("agent-a", "one");
    let ids = [b.issue("One"), b.issue("Two"), b.issue("Three")];
    seed(
        &b,
        "seed",
        "UPDATE issues SET trashed_at = 1 WHERE title = 'Three'",
    );
    let all = ids.to_vec();
    let refused = |ids: &[String], team: &str| {
        nothing_changes(&b, &owner_ctx(), |ctx| {
            b.store.move_to_team(ctx, ids, team, &b.shown_all(ids))
        })
        .to_string()
    };
    assert_eq!(refused(&all, "OTH"), "TST-3 is in Trash.");
    assert_eq!(
        refused(&all[..2], "NO"),
        "There is no team with the prefix \"NO\"."
    );
    let mut with_a_slip = all[..2].to_vec();
    with_a_slip.push("TST-99".into());
    assert_eq!(refused(&with_a_slip, "OTH"), "There is no issue TST-99.");
    let error = nothing_changes(&b, &a.ctx(), |ctx| {
        b.store
            .move_to_team(ctx, &all[..2], "OTH", &b.shown_all(&all[..2]))
    });
    assert!(matches!(error, CoreError::Forbidden(_)), "{error:?}");
    let many = vec!["TST-1".to_owned(); 1001];
    let many = b
        .store
        .move_to_team(&owner_ctx(), &many, "OTH", &b.shown_all(&many));
    assert!(invalid(many).starts_with("At most 1,000 things can be changed at once."));

    // One that is there already stays as it is, and one that is named twice moves once.
    let there = moved(&b, &ids[0], "OTH");
    let before = all_there_is(&b);
    assert_eq!(move_to(&b, &[&there, &ids[0]], "OTH").unwrap(), []);
    assert_eq!(before, all_there_is(&b));
    let done = move_to(&b, &[&ids[1], &ids[1], &there], "OTH").unwrap();
    assert_eq!(done.len(), 1);
    assert_eq!(done[0].to, "OTH-2");
}

// ---- What the owner began to write ----

fn draft(from: &str, text: &str) -> serde_json::Value {
    json!({ "from": from, "text": text })
}

fn set_draft(b: &Bench, key: &str, value: serde_json::Value) {
    common::keep(b, key, value).unwrap();
}

/// Each draft by its name, in the order of the names.
fn drafts(b: &Bench) -> Vec<(String, serde_json::Value)> {
    let mut all: Vec<_> = b
        .store
        .drafts()
        .unwrap()
        .into_iter()
        .map(|one| (one.key, one.value))
        .collect();
    all.sort_by(|one, other| one.0.cmp(&other.0));
    all
}

/// Taking a move back with undo is a move as well: the drafts are under the old ID again, and
/// a window is told both names.
#[test]
fn what_the_owner_began_to_write_comes_back_with_an_issue_whose_move_is_undone() {
    let b = two_teams();
    b.issue("The first");
    let since = row(&b, "TST-1").status_since;
    b.clock.advance(10);
    set_draft(&b, "draft.TST-1.comment", draft("", "About the first"));
    let ids = ["TST-1".to_owned()];
    let there = b
        .store
        .move_to_team(&owner_ctx(), &ids, "OTH", &b.shown_all(&ids))
        .unwrap();
    let keys = || {
        drafts(&b)
            .into_iter()
            .map(|(key, _)| key)
            .collect::<Vec<_>>()
    };
    assert_eq!(keys(), ["draft.OTH-1.comment"]);
    // Written there since.
    set_draft(&b, "draft.OTH-1.description", draft("", "Begun over there"));
    let at = newest_event(&b);
    b.store.undo(&owner_ctx(), there.events[0], None).unwrap();
    assert_eq!(row(&b, "TST-1").status_since, since);
    assert_eq!(keys(), ["draft.TST-1.comment", "draft.TST-1.description"]);
    let mut named = b.store.changes_since(at).unwrap().drafts;
    named.sort();
    assert_eq!(
        named,
        [
            "draft.OTH-1.comment",
            "draft.OTH-1.description",
            "draft.TST-1.comment",
            "draft.TST-1.description",
        ]
    );
}

#[test]
fn what_the_owner_began_to_write_for_an_issue_goes_with_it_to_its_new_id() {
    let b = two_teams();
    for n in 1..=10 {
        b.issue(&format!("Number {n}"));
    }
    set_draft(&b, "draft.TST-1.comment", draft("", "About the first"));
    set_draft(
        &b,
        "draft.TST-1.description",
        draft("Was there", "Is there"),
    );
    // Not its own: one whose ID only begins the same, a new issue, and a choice.
    set_draft(&b, "draft.TST-10.comment", draft("", "About the tenth"));
    set_draft(&b, "draft.new.1", draft("", "A new one"));
    set_draft(&b, "TST-1", json!("no draft"));
    let at = newest_event(&b);

    let new = moved(&b, "TST-1", "OTH");
    assert_eq!(new, "OTH-1");
    let there = [
        (
            "draft.OTH-1.comment".to_string(),
            draft("", "About the first"),
        ),
        (
            "draft.OTH-1.description".to_string(),
            draft("Was there", "Is there"),
        ),
        (
            "draft.TST-10.comment".to_string(),
            draft("", "About the tenth"),
        ),
        ("draft.new.1".to_string(), draft("", "A new one")),
    ];
    assert_eq!(drafts(&b), there);
    assert_eq!(basics(&b).prefs["TST-1"], json!("no draft"));
    // A window is told both names of each: the one that is gone, and the one that is there.
    let told = b.store.changes_since(at).unwrap();
    assert!(told.parts.contains(&Part::Drafts), "{told:?}");
    let mut named = told.drafts.clone();
    named.sort();
    assert_eq!(
        named,
        [
            "draft.OTH-1.comment",
            "draft.OTH-1.description",
            "draft.TST-1.comment",
            "draft.TST-1.description",
        ]
    );

    // And back with it, when the move is taken back.
    assert_eq!(moved(&b, &new, "TST"), "TST-1");
    let back: Vec<_> = drafts(&b).into_iter().map(|(key, _)| key).collect();
    assert_eq!(
        back,
        [
            "draft.TST-1.comment",
            "draft.TST-1.description",
            "draft.TST-10.comment",
            "draft.new.1",
        ]
    );
    assert_eq!(drafts(&b)[1].1, draft("Was there", "Is there"));

    // An issue without drafts tells of none.
    let at = newest_event(&b);
    moved(&b, "TST-2", "OTH");
    assert_eq!(b.store.changes_since(at).unwrap().drafts, [""; 0]);
}

#[test]
fn a_draft_that_comes_with_an_issue_writes_over_nothing() {
    let b = two_teams();
    b.issue("Elephants");
    // A window that knew the new ID before this one wrote under it already.
    set_draft(
        &b,
        "draft.TST-1.comment",
        draft("", "Written under the old ID"),
    );
    set_draft(
        &b,
        "draft.OTH-1.comment",
        draft("", "Written under the new ID"),
    );
    set_draft(&b, "draft.TST-1.title", draft("Elephants", "Big elephants"));
    set_draft(
        &b,
        "draft.OTH-1.title",
        draft("Elephants now", "Grey elephants"),
    );
    // Where only blanks are, the one that comes is all there is.
    set_draft(&b, "draft.TST-1.description", draft("Was", "About them"));
    set_draft(&b, "draft.OTH-1.description", draft("", "  \n"));
    // What is there already, line for line, isn't said twice.
    set_draft(&b, "draft.TST-1.proof", draft("", "the same words\nmore"));
    set_draft(
        &b,
        "draft.OTH-1.proof",
        draft("", "Here are\nthe same words\nand\nmore"),
    );

    assert_eq!(moved(&b, "TST-1", "OTH"), "OTH-1");
    let there = [
        (
            "draft.OTH-1.comment".to_string(),
            draft("", "Written under the new ID\n\nWritten under the old ID"),
        ),
        (
            "draft.OTH-1.description".to_string(),
            draft("Was", "About them"),
        ),
        (
            "draft.OTH-1.proof".to_string(),
            draft("", "Here are\nthe same words\nand\nmore"),
        ),
        (
            "draft.OTH-1.title".to_string(),
            draft("Elephants now", "Grey elephants Big elephants"),
        ),
    ];
    assert_eq!(drafts(&b), there);
}

/// "cat" stands in "concatenate", and nobody wrote it there.
/// Half of one choice and half of another is no choice: the newer one stays.
#[test]
fn of_two_choices_the_newer_one_stays_when_an_issue_moves() {
    let b = two_teams();
    b.issue("Elephants");
    let chosen =
        |from: &str, text: &str, at: i64| json!({ "from": from, "text": text, "chosen": at });
    // The one that comes is newer, the one that is there is newer, and one is only words.
    for (name, comes, there) in [
        (
            "one",
            chosen("a", "Codex", 2),
            chosen("b", "Codex, account 2", 1),
        ),
        ("two", chosen("a", "Codex", 1), chosen("b", "Claude", 2)),
        ("three", chosen("a", "Codex", 1), draft("b", "Claude")),
    ] {
        set_draft(&b, &format!("draft.TST-1.{name}"), comes);
        set_draft(&b, &format!("draft.OTH-1.{name}"), there);
    }
    let ids = ["TST-1".to_owned()];
    b.store
        .move_to_team(&owner_ctx(), &ids, "OTH", &b.shown_all(&ids))
        .unwrap();
    assert_eq!(
        drafts(&b),
        [
            ("draft.OTH-1.one".to_owned(), chosen("a", "Codex", 2)),
            ("draft.OTH-1.three".to_owned(), chosen("a", "Codex", 1)),
            ("draft.OTH-1.two".to_owned(), chosen("b", "Claude", 2)),
        ]
    );
}

#[test]
fn a_draft_that_comes_is_left_out_only_if_each_of_its_lines_is_there_as_a_whole_line() {
    let b = two_teams();
    b.issue("Words");
    let both = |name: &str, comes: &str, there: &str| {
        set_draft(&b, &format!("draft.TST-1.{name}"), draft("", comes));
        set_draft(&b, &format!("draft.OTH-1.{name}"), draft("", there));
    };
    both("a-word", "cat", "concatenate");
    both(
        "a-piece",
        "the same words",
        "Here are the same words, and more",
    );
    both("one-line", "three", "one\ntwo\nthree, and four");
    both("some-lines", "one\nfour", "one\ntwo");
    both("all-lines", "three\n\none  ", "one\ntwo\nthree\r\n");
    both("twice", "one\none", "one");
    both("nothing", " \n", "Something");
    assert_eq!(moved(&b, "TST-1", "OTH"), "OTH-1");
    let texts: Vec<(String, String)> = drafts(&b)
        .into_iter()
        .map(|(key, value)| (key, value["text"].as_str().unwrap().to_owned()))
        .collect();
    let there = [
        ("all-lines", "one\ntwo\nthree\r\n"),
        (
            "a-piece",
            "Here are the same words, and more\n\nthe same words",
        ),
        ("a-word", "concatenate\n\ncat"),
        ("nothing", "Something"),
        ("one-line", "one\ntwo\nthree, and four\n\nthree"),
        ("some-lines", "one\ntwo\n\none\nfour"),
        ("twice", "one\n\none\none"),
    ];
    let mut there: Vec<(String, String)> = there
        .iter()
        .map(|(name, text)| (format!("draft.OTH-1.{name}"), (*text).to_owned()))
        .collect();
    there.sort();
    assert_eq!(texts, there);
}

/// Puts something under the name of a draft that Nonlinear itself would never write there.
fn put_there(b: &Bench, key: &str, stored: &str) {
    let sql = format!("INSERT INTO prefs(key, value, updated_at) VALUES('{key}', '{stored}', 1)");
    seed(b, "seed", &sql);
}

/// What can't be read any more may be somebody's words all the same.
#[test]
fn a_draft_at_the_new_id_that_cant_be_read_stays_and_the_one_that_comes_stays_too() {
    let b = two_teams();
    b.issue("Words");
    // Not JSON, and JSON that is no draft.
    put_there(&b, "draft.OTH-1.comment", "half a {");
    put_there(&b, "draft.OTH-1.title", r#"{"text":"only a text"}"#);
    // A name that is taken already.
    put_there(&b, "draft.OTH-1.proof", "[1");
    set_draft(&b, "draft.OTH-1.proof-2", draft("", "Of another day"));
    for name in ["comment", "title", "proof"] {
        let key = format!("draft.TST-1.{name}");
        set_draft(&b, &key, draft("Was", &format!("My {name}")));
    }
    let at = newest_event(&b);
    let ids = ["TST-1".to_owned()];
    let there = b
        .store
        .move_to_team(&owner_ctx(), &ids, "OTH", &b.shown_all(&ids))
        .unwrap();
    // As a window is shown them: what can't be read is shown as it is.
    let after = [
        ("draft.OTH-1.comment", draft("", "half a {")),
        ("draft.OTH-1.comment-2", draft("Was", "My comment")),
        ("draft.OTH-1.proof", draft("", "[1")),
        ("draft.OTH-1.proof-2", draft("", "Of another day")),
        ("draft.OTH-1.proof-3", draft("Was", "My proof")),
        ("draft.OTH-1.title", json!({ "text": "only a text" })),
        ("draft.OTH-1.title-2", draft("Was", "My title")),
    ];
    let after: Vec<_> = after
        .into_iter()
        .map(|(key, value)| (key.to_owned(), value))
        .collect();
    assert_eq!(drafts(&b), after);
    // A window hears each name that went and each that came.
    let mut named = b.store.changes_since(at).unwrap().drafts;
    named.sort();
    assert_eq!(
        named,
        [
            "draft.OTH-1.comment-2",
            "draft.OTH-1.proof-3",
            "draft.OTH-1.title-2",
            "draft.TST-1.comment",
            "draft.TST-1.proof",
            "draft.TST-1.title",
        ]
    );
    // And back: what was there before the move is there still, and nothing of the owner's is gone.
    b.store.undo(&owner_ctx(), there.events[0], None).unwrap();
    let back: Vec<(String, serde_json::Value)> = drafts(&b);
    let back: Vec<(&str, &str)> = back
        .iter()
        .map(|(key, value)| (key.as_str(), value["text"].as_str().unwrap()))
        .collect();
    assert_eq!(
        back,
        [
            ("draft.OTH-1.comment", "half a {"),
            ("draft.OTH-1.proof", "[1"),
            ("draft.OTH-1.title", "only a text"),
            ("draft.TST-1.comment-2", "My comment"),
            ("draft.TST-1.proof-2", "Of another day"),
            ("draft.TST-1.proof-3", "My proof"),
            ("draft.TST-1.title-2", "My title"),
        ]
    );
}

#[test]
fn a_label_in_the_trash_keeps_none_that_shows_from_coming_along() {
    for matching in [true, false] {
        let b = two_teams();
        let id = b.issue("Elephants");
        let red = |team: Option<&str>| {
            let new = NewLabel {
                team: team.map(Into::into),
                group: None,
                name: "Red".into(),
                color: None,
            };
            b.store.add_label_to_team(&owner_ctx(), new).unwrap()
        };
        let own = red(Some("TST"));
        if matching {
            red(Some("OTH"));
        }
        let everywhere = red(None);
        for label in [own, everywhere] {
            let to = json!({ "add": [label], "remove": [] });
            set(&b, &id, Field::Labels, json!(null), to).unwrap();
        }
        let label = nonlinear_core::TrashKind::Label;
        b.store
            .trash(&owner_ctx(), label, &everywhere.to_string())
            .unwrap();
        assert_eq!(view(&b, &id).labels, ["Red"]);

        let moved = move_to(&b, &[&id], "OTH").unwrap().remove(0);
        if matching {
            assert_eq!(view(&b, &moved.to).labels, ["Red"]);
            assert!(moved.left_labels.is_empty());
        } else {
            assert_eq!(moved.left_labels, ["Red"]);
        }
    }
}

#[test]
fn moving_back_out_of_a_check_returns_the_lent_level() {
    let b = two_teams();
    let id = moved(&b, &b.issue("One"), "OTH");
    let event = newest_event(&b);
    let a = b.agent("agent-a", "one");
    let z = b.agent("agent-b", "two");
    common::seed(&b, "seed", "UPDATE sessions SET external_id = 'shared'");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.done(&a.ctx(), &id, "Built.").unwrap();
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.store.check(&z.ctx(), &id, true, "Seen.").unwrap();
    assert!(view(&b, &id).owner_accepts);
    common::asked::undo_anyway(&b, event).unwrap();
    let v = view(&b, &id);
    assert_ne!(v.status_kind, "needs_check");
    assert_eq!(v.own_proof_level, None);
}
