//! What the agents call the owner: where it is kept and shown, which names it can be, and
//! that it can be taken back.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::asked::{lines_after, undo, undo_anyway};
use common::edits::{basics, change_it, invalid};
use common::{newest_event, parts};
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{Actor, CoreError, Ctx, Field, NewCrew, Part, Role, TrashKind, What};
use serde_json::json;

/// A name that is nobody's: the tests have no person in them.
const NAME: &str = "Skipper";

fn call(b: &Bench, name: Option<&str>) -> Result<Vec<i64>, CoreError> {
    b.store.call_owner(&owner_ctx(), name, None)
}

fn called(b: &Bench) -> Option<String> {
    b.store.owner_name().unwrap()
}

fn new_crew(name: &str) -> NewCrew {
    NewCrew {
        name: name.into(),
        family: "one".into(),
        portrait: None,
        strengths: String::new(),
        account_label: None,
        teams: Vec::new(),
    }
}

fn as_actor(actor: Actor) -> Ctx {
    Ctx {
        actor,
        session: None,
        request_id: None,
    }
}

#[test]
fn the_name_is_kept_with_the_crew_and_everybody_hears_it() {
    let b = Bench::quick();
    let (id, a) = (b.issue("An issue"), b.agent("agent-a", "one"));
    assert_eq!(called(&b), None);
    assert_eq!(basics(&b).owner_name, None);
    let at = newest_event(&b);
    let events = call(&b, Some(&format!("  {NAME} "))).unwrap();
    assert_eq!(events.len(), 1);
    // As a crew member's name is kept: without the spaces around it.
    assert_eq!(called(&b).as_deref(), Some(NAME));
    assert_eq!(basics(&b).owner_name.as_deref(), Some(NAME));
    for (ctx, role) in [
        (a.ctx(), Role::Crew),
        (owner_ctx(), Role::Owner),
        (as_actor(Actor::ReadOnly), Role::ReadOnly),
    ] {
        let me = b.store.whoami(&ctx).unwrap();
        assert_eq!((me.role, me.owner_name.as_deref()), (role, Some(NAME)));
    }
    let brief = b.store.brief(&a.ctx(), &id, None).unwrap();
    let line = format!("The owner is called \"{NAME}\".");
    assert!(brief.lines().any(|one| one == line), "{brief}");
    // The history says it in words.
    let [said] = &lines_after(&b, at)[..] else {
        panic!("{:?}", lines_after(&b, at))
    };
    assert_eq!(
        (said.what.as_str(), said.by.as_str()),
        ("owner.name", "owner")
    );
    assert_eq!(
        (said.before.as_deref(), said.after.as_deref()),
        (None, Some(NAME))
    );
    assert!(said.can_undo && said.event == events[0]);
    // With nothing they have no name for the owner any more, and nothing says one.
    call(&b, None).unwrap();
    assert_eq!((called(&b), basics(&b).owner_name), (None, None));
    assert_eq!(b.store.whoami(&a.ctx()).unwrap().owner_name, None);
    let brief = b.store.brief(&a.ctx(), &id, None).unwrap();
    assert!(!brief.contains("The owner is called"), "{brief}");
    let said = lines_after(&b, at).pop().unwrap();
    assert_eq!(
        (said.before.as_deref(), said.after.as_deref()),
        (Some(NAME), None)
    );
}

/// Whoever did something is still told apart by the one word that no crew member can have.
#[test]
fn the_owner_is_still_named_owner_wherever_somebody_is_named() {
    let b = Bench::quick();
    call(&b, Some(NAME)).unwrap();
    let id = b.issue("An issue");
    b.store.comment(&owner_ctx(), &id, "Mine.").unwrap();
    let owners = json!({ "add": ["owner"], "remove": [] });
    change_it(
        &b,
        What::Issue(id.clone()),
        Field::Owners,
        json!(null),
        owners,
    )
    .unwrap();
    let view = b.store.view_issue(&id).unwrap();
    assert_eq!(view.created_by, "owner");
    assert_eq!(view.comments[0].author, "owner");
    assert_eq!(view.owners, ["owner"]);
    // Not by the name: that is no way to say who somebody is.
    let by_name = json!({ "add": [NAME], "remove": [] });
    let refused = change_it(&b, What::Issue(id), Field::Owners, json!(null), by_name);
    assert_eq!(
        invalid(refused),
        format!("There's nobody called \"{NAME}\" in the crew.")
    );
}

#[test]
fn the_rules_for_a_crew_members_name_hold() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    for name in [
        "",
        "   ",
        "two\nlines",
        "a\ttab",
        "owner",
        "System",
        &"x".repeat(101),
        "hid\u{200b}den",
    ] {
        let mine = invalid(call(&b, Some(name)));
        let theirs = invalid(b.store.rename_crew(&owner_ctx(), a.id, name));
        assert_eq!(mine, theirs, "{name:?}");
        assert_eq!(called(&b), None, "{name:?}");
    }
    // The longest that a crew member can have.
    call(&b, Some(&"x".repeat(100))).unwrap();
}

#[test]
fn the_owner_and_a_crew_member_never_have_the_same_name() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let gone = b.agent("agent-b", "one");
    b.store
        .trash(&owner_ctx(), TrashKind::Crew, &gone.id.to_string())
        .unwrap();
    assert_eq!(
        invalid(call(&b, Some("Agent-A"))),
        "The name \"Agent-A\" is already used by \"agent-a\". Capital letters don't make a name \
         different."
    );
    // Somebody who is retired keeps their name.
    assert_eq!(
        invalid(call(&b, Some("agent-b"))),
        "The name \"agent-b\" is already used by \"agent-b\", who is retired."
    );
    assert_eq!(called(&b), None);
    // And nobody of the crew gets the owner's.
    call(&b, Some(NAME)).unwrap();
    let taken = format!("The name \"{NAME}\" is what your agents call you. Choose another.");
    let added = b.store.add_crew(&owner_ctx(), new_crew(NAME));
    assert_eq!(invalid(added), taken);
    let renamed = b.store.rename_crew(&owner_ctx(), a.id, NAME);
    assert_eq!(invalid(renamed), taken);
    let edited = change_it(
        &b,
        What::Crew(a.id),
        Field::Name,
        json!("agent-a"),
        json!(NAME),
    );
    assert_eq!(invalid(edited), taken);
    let other = NAME.to_uppercase();
    let added = b.store.add_crew(&owner_ctx(), new_crew(&other));
    assert_eq!(
        invalid(added),
        format!(
            "The name \"{other}\" is what your agents call you. Choose another. Capital letters \
             don't make a name different."
        )
    );
    assert_eq!(basics(&b).crew.len(), 1);
    // Once the owner has another name, that one is free.
    call(&b, Some("Captain")).unwrap();
    b.store.rename_crew(&owner_ctx(), a.id, NAME).unwrap();
}

#[test]
fn only_the_owner_says_what_they_are_called() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    for ctx in [a.ctx(), as_actor(Actor::ReadOnly), as_actor(Actor::System)] {
        let refused = b.store.call_owner(&ctx, Some(NAME), None);
        let Err(CoreError::Forbidden(why)) = refused else {
            panic!("{refused:?}")
        };
        assert_eq!(
            why,
            "Only the owner says what they are called. Leave a comment if you need a name for \
             them."
        );
    }
    assert_eq!(called(&b), None);
}

#[test]
fn a_new_name_is_told_as_a_change_to_the_crew() {
    let b = Bench::quick();
    b.issue("An issue");
    for name in [Some(NAME), Some("Captain"), None] {
        let (at, before) = (newest_event(&b), parts(&b));
        call(&b, name).unwrap();
        let changes = b.store.changes_since(at).unwrap();
        assert_eq!(
            (changes.parts.as_slice(), changes.issues.len()),
            (&[Part::Crew][..], 0)
        );
        // And that is all that looks different.
        let now = parts(&b);
        let differ: Vec<_> = Part::ALL
            .into_iter()
            .filter(|part| before[part] != now[part])
            .collect();
        assert_eq!(differ, [Part::Crew], "{name:?}");
    }
}

#[test]
fn what_is_so_already_changes_nothing_and_a_repeated_request_neither() {
    let b = Bench::quick();
    let ctx = owner_ctx();
    let first = b.store.call_owner(&ctx, Some(NAME), None).unwrap();
    assert_eq!(call(&b, Some(NAME)).unwrap(), [0; 0]);
    call(&b, Some("Captain")).unwrap();
    let at = newest_event(&b);
    // The same request once more gets its first answer, and does nothing.
    assert_eq!(b.store.call_owner(&ctx, Some(NAME), None).unwrap(), first);
    assert_eq!(
        (called(&b).as_deref(), newest_event(&b)),
        (Some("Captain"), at)
    );
    assert_eq!(call(&b, None).unwrap().len(), 1);
    assert_eq!(call(&b, None).unwrap(), [0; 0]);
}

/// Whoever says which name they saw doesn't write over another one.
#[test]
fn a_name_that_was_changed_since_it_was_shown_is_not_written_over() {
    let b = Bench::quick();
    let from = |name, shown| b.store.call_owner(&owner_ctx(), name, Some(shown));
    // There was none, and that is what was shown.
    from(Some(NAME), None).unwrap();
    for (shown, name) in [(None, Some("Captain")), (Some("Mate"), None)] {
        let at = newest_event(&b);
        let refused = from(name, shown).unwrap_err();
        assert_eq!(
            refused.to_string(),
            "The owner has another name by now, so nothing was saved. Look at what is there now, \
             then decide."
        );
        let CoreError::Changed { field, now, .. } = refused else {
            panic!("{refused:?}")
        };
        assert_eq!((field, now), (Field::Name, json!(NAME)));
        assert_eq!((called(&b).as_deref(), newest_event(&b)), (Some(NAME), at));
    }
    // It is what they want already, whoever did it.
    assert_eq!(from(Some(NAME), Some("Mate")).unwrap(), [0; 0]);
    from(Some("Captain"), Some(NAME)).unwrap();
    from(None, Some("Captain")).unwrap();
    assert_eq!(called(&b), None);
}

#[test]
fn a_new_name_can_be_taken_back_and_that_too() {
    let b = Bench::quick();
    let first = call(&b, Some(NAME)).unwrap();
    let second = call(&b, Some("Captain")).unwrap();
    let undone = undo(&b, second[0]).unwrap();
    assert_eq!(
        undone.message,
        format!("Your agents call you \"{NAME}\" again.")
    );
    assert_eq!(called(&b).as_deref(), Some(NAME));
    // Taking that back does again what was taken back.
    undo(&b, undone.events[0]).unwrap();
    assert_eq!(called(&b).as_deref(), Some("Captain"));
    undo(&b, second[0]).unwrap();
    let undone = undo(&b, first[0]).unwrap();
    assert_eq!(undone.message, "Your agents have no name for you again.");
    assert_eq!(called(&b), None);
    let again = undo(&b, first[0]).unwrap_err().to_string();
    assert_eq!(again, "This was taken back already, so nothing changed.");
}

/// Whoever takes back an older name isn't the one who chose the newest, so they are asked.
#[test]
fn a_name_that_was_changed_again_since_is_only_written_over_with_a_yes() {
    let b = Bench::quick();
    let first = call(&b, Some(NAME)).unwrap();
    call(&b, Some("Captain")).unwrap();
    let refused = undo(&b, first[0]).unwrap_err();
    assert_eq!(
        refused.to_string(),
        "The name of the owner has changed since then, so nothing was saved. Look at what is \
         there now, then decide."
    );
    let CoreError::ChangedSince { changed, .. } = refused else {
        panic!("{refused:?}")
    };
    let [one] = &changed[..] else {
        panic!("{changed:?}")
    };
    assert_eq!(
        (one.what.as_str(), one.field),
        ("the owner", Some(Field::Name))
    );
    assert_eq!(
        (one.now.as_deref(), one.back.as_deref()),
        (Some("Captain"), None)
    );
    assert_eq!(one.by.as_deref(), Some("owner"));
    assert_eq!(called(&b).as_deref(), Some("Captain"));
    let undone = undo_anyway(&b, first[0]).unwrap();
    assert_eq!(called(&b), None);
    assert_eq!(
        undone.message,
        "Your agents have no name for you again. The owner had another name since then, and \
         that was written over. It was: Captain."
    );
}

/// The way back keeps the rule too: no two with one name.
#[test]
fn a_name_that_somebody_of_the_crew_has_by_now_doesnt_come_back() {
    let b = Bench::quick();
    call(&b, Some(NAME)).unwrap();
    let cleared = call(&b, None).unwrap();
    b.agent(NAME, "one");
    let refused = undo(&b, cleared[0]);
    assert_eq!(
        invalid(refused),
        format!("The name \"{NAME}\" is already used by \"{NAME}\".")
    );
    assert_eq!(called(&b), None);
}

/// "They had no name when I wrote this" is another request than "whatever they were called".
#[test]
fn no_name_before_is_another_request_than_whatever_was_before() {
    for (first, then) in [(None, Some(None)), (Some(None), None)] {
        let b = Bench::quick();
        let ctx = owner_ctx();
        let call = |from| b.store.call_owner(&ctx, Some(NAME), from);
        let events = call(first).unwrap();
        // The same once more gets its first answer. The other one isn't the same.
        assert_eq!(call(first).unwrap(), events);
        assert!(
            matches!(call(then), Err(CoreError::Invalid(_))),
            "{first:?} {then:?}"
        );
    }
}

/// A window can go on from what was written there, and that had spaces around it.
#[test]
fn spaces_around_the_name_before_make_it_no_other_name() {
    let b = Bench::quick();
    call(&b, Some(NAME)).unwrap();
    let from = format!(" {NAME}  ");
    let ctx = owner_ctx();
    let changed = b
        .store
        .call_owner(&ctx, Some("Captain"), Some(Some(&from)))
        .unwrap();
    assert_eq!((changed.len(), called(&b).as_deref()), (1, Some("Captain")));
    // Another name before is still another one.
    let refused = b
        .store
        .call_owner(&owner_ctx(), Some(NAME), Some(Some(&from)));
    assert!(
        matches!(refused, Err(CoreError::Changed { .. })),
        "{refused:?}"
    );
}
