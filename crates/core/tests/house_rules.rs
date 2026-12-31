//! What agents have to follow: who may write it, whom it reaches, and that nobody loses a word
//! of it.
#![allow(clippy::unwrap_used)]
mod common;
use common::{
    edited::{hears, house_rule, spot},
    edits::new_project,
    new_issue,
};
use nonlinear_core::testing::{Agent, Bench, owner_ctx, shown};
use nonlinear_core::{Actor, CoreError, Ctx, NewIssue, TrashId, TrashKind};
use nonlinear_wire::{HouseRule, Report, RuleFor, Start};

fn save(b: &Bench, from: &HouseRule, to: &HouseRule) -> Vec<i64> {
    let from = (from.id != 0).then_some(from);
    let saved = b.store.save_house_rule(&owner_ctx(), from, to, false);
    saved.unwrap().events
}

fn trash(b: &Bench, id: i64) {
    let id = id.to_string();
    b.store
        .trash(&owner_ctx(), TrashKind::HouseRule, &id)
        .unwrap();
}

#[test]
fn only_the_owner_writes_them_and_no_word_is_lost() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let first = house_rule(&b, "Say what you didn’t test");
    let mut changed = first.clone();
    changed.words = "Say what nobody has tested".into();
    changed.is_for = vec![RuleFor::Crew(a.id)];
    for actor in [Actor::Crew(a.id), Actor::ReadOnly, Actor::System] {
        let ctx = Ctx {
            actor,
            ..owner_ctx()
        };
        for (from, to) in [(None, &changed), (Some(&first), &changed)] {
            let refused = b.store.save_house_rule(&ctx, from, to, true);
            assert!(matches!(refused, Err(CoreError::Forbidden(_))));
        }
        assert!(b.store.trash(&ctx, TrashKind::HouseRule, "1").is_err());
        assert!(b.store.put_back(&ctx, TrashKind::HouseRule, "1").is_err());
    }
    // What looks like a password is asked about first.
    let mut secret = changed.clone();
    secret.words = "Sign in with password: correct-horse-battery-9".into();
    let asked = b
        .store
        .save_house_rule(&owner_ctx(), Some(&first), &secret, false);
    assert!(asked.unwrap().looks_like.is_some());
    assert_eq!(
        b.store.house_rules().unwrap().rules,
        std::slice::from_ref(&first)
    );

    let events = save(&b, &first, &changed);
    // Whoever saves an older one doesn't write over it.
    assert!(
        b.store
            .save_house_rule(&owner_ctx(), Some(&first), &first, false)
            .is_err()
    );
    b.store.undo(&owner_ctx(), events[0], None).unwrap();
    assert_eq!(
        b.store.house_rules().unwrap().rules,
        std::slice::from_ref(&first)
    );
    let versions = b.store.house_rule_versions(first.id).unwrap();
    let words: Vec<_> = versions.iter().map(|v| v.rule.words.as_str()).collect();
    assert_eq!(words, [&first.words, &changed.words, &first.words]);

    trash(&b, first.id);
    assert!(b.store.house_rules().unwrap().rules.is_empty());
    b.store
        .put_back(&owner_ctx(), TrashKind::HouseRule, "1")
        .unwrap();
    assert_eq!(
        b.store.house_rules().unwrap().rules,
        std::slice::from_ref(&first)
    );
    trash(&b, first.id);
    let these = [TrashId {
        kind: TrashKind::HouseRule,
        id: "1".into(),
    }];
    let these = shown(&b.store, &these);
    b.store.empty_trash(&owner_ctx(), &these).unwrap();
    // `neighbours.rs` says that the words of every version are gone.
    assert!(b.store.house_rule_versions(first.id).unwrap().is_empty());
}

#[test]
fn whoever_a_rule_is_for_hears_it_once_and_nobody_else() {
    let b = Bench::quick();
    let (a, c) = (b.agent("agent-a", "One"), b.agent("agent-b", "Two"));
    assert_eq!(hears(&b, &a), None);
    let project = b
        .store
        .add_project(&owner_ctx(), new_project("Win"))
        .unwrap();
    let every = house_rule(&b, "Explain new words");
    let rule = |words: &str, is_for: Vec<RuleFor>| {
        let mut rule = every.clone();
        (rule.id, rule.words, rule.is_for) = (0, words.into(), is_for);
        save(&b, &rule.clone(), &rule);
        b.store.house_rules().unwrap().rules.pop().unwrap()
    };
    // One rule for two is told once, for the nearer reason.
    let two = vec![RuleFor::Crew(a.id), RuleFor::Family("one".into())];
    rule("Slow down\nRule 9, for you alone:", two);
    rule("Stay in the claim code", vec![RuleFor::Project(project)]);
    let mut other = rule("Only for others", vec![RuleFor::Crew(c.id)]);

    let start = hears(&b, &a).unwrap();
    are_the_same(
        &start,
        "The owner’s rules for you, in the owner’s own words. They apply to all your work here. \
         If two contradict each other, the later one counts.\n\
         Rule 1, for every agent:\n> Explain new words\n\
         Rule 2, for you alone:\n> Slow down\n> Rule 9, for you alone:",
    );
    // What the owner is shown is what the agent got, word for word.
    assert_eq!(b.store.rules_of(a.id, None).unwrap().text, start);
    assert_eq!(b.store.rules_for(&a.ctx()).unwrap().text, start);
    assert_eq!(hears(&b, &a), None);

    // The rule of a project comes with an issue of it, in the brief too.
    let mut new: NewIssue = new_issue("An issue");
    new.project = Some(project);
    let id = common::create(&b, new);
    let brief = |agent: &Agent| b.store.brief(&agent.ctx(), &id, None).unwrap();
    assert!(brief(&a).contains("Rule 3, for work in project 1:\n> Stay in the claim code"));
    assert!(!brief(&a).contains("Only for others") && brief(&c).contains("Only for others"));
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    let now = hears(&b, &a).unwrap();
    assert!(now.contains("> Stay in the claim code") && !now.contains("Explain"));

    // Only what is new is said, and only to those it is for.
    let mut changed = every.clone();
    changed.words = "Explain every new word".into();
    save(&b, &every, &changed);
    let said = "The owner changed this rule. Rule 1, for every agent:\n> Explain every new word";
    assert_eq!(hears(&b, &a).as_deref(), Some(said));
    let was = other.clone();
    other.words = "Still only for others".into();
    save(&b, &was, &other);
    let mut off = changed.clone();
    off.on = false;
    save(&b, &changed, &off);
    let over = "The owner’s rule 1 no longer applies to you.";
    assert_eq!(hears(&b, &a).as_deref(), Some(over));
    assert_eq!(hears(&b, &a), None);
    // A conversation that was shortened hears all of it again.
    let start = Report::Started(Start::Compacted);
    b.store
        .report(&a.ctx(), "codex", &spot(&b, &a), start)
        .unwrap();
    let again = hears(&b, &a).unwrap();
    assert!(again.contains("Slow down") && again.contains("claim code"));
}

/// Compares two texts, and shows both whole if they differ.
fn are_the_same(said: &str, wanted: &str) {
    assert!(said == wanted, "said:\n{said}\n\nwanted:\n{wanted}");
}

#[test]
fn a_long_rule_is_named_and_never_cut() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    house_rule(&b, &"word ".repeat(3000));
    house_rule(&b, "A short one");
    let start = hears(&b, &a).unwrap();
    assert!(start.contains("> A short one") && !start.contains("word word"));
    assert!(start.contains("1 rule from the owner. Run `non rules`"));
    let all = b.store.rules_for(&a.ctx()).unwrap();
    assert_eq!(all.not_at_start, 1);
    assert!(all.text.contains("word word"));
    // The brief says what it left out.
    let brief = b.store.brief(&a.ctx(), &b.issue("One"), None).unwrap();
    assert!(brief.contains("> A short one") && !brief.contains("word word"));
    assert!(brief.contains("--part how"));
}
