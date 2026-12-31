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
use nonlinear_core::{
    Actor, CoreError, Ctx, NewCrew, NewIssue, SignOn, Spot, ToldBy, TrashId, TrashKind,
};
use nonlinear_wire::{HouseRule, Place, Report, RuleFor, RunsWith, Start};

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
        "These are the owner’s own words. Each rule says when it applies. \
         If rules conflict, the rule listed last takes priority.\n\
         Rule 1, for every agent:\n> Explain new words\n\
         Rule 2, for you alone:\n> Slow down\n> Rule 9, for you alone:",
    );
    // What the owner is shown is what the agent got, word for word.
    assert_eq!(b.store.rules_of(a.id, None).unwrap().text, start);
    assert_eq!(b.store.rules_for(&a.ctx()).unwrap().text, start);
    assert_eq!(hears(&b, &a), None);

    // The agent begins anew in the same place, with no hook to say so.
    let on = SignOn {
        program: "codex".into(),
        folder: b.dir.path().join(format!("crew-{}", a.id)),
        worktree: None,
        external_id: None,
        hooked: false,
        wrapped: false,
        take_over: false,
    };
    b.store.sign_on(&a.ctx(), on).unwrap();
    assert_eq!(hears(&b, &a), Some(start));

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
fn the_team_of_an_agent_and_its_last_model_count_too() {
    let b = Bench::quick();
    let team = b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let other = b.agent("agent-b", "one");
    let new = NewCrew {
        name: "agent-a".into(),
        family: "one".into(),
        portrait: None,
        strengths: String::new(),
        account_label: None,
        teams: vec!["OTH".into()],
    };
    let (a, _) = b.store.add_crew(&owner_ctx(), new).unwrap();
    for (words, whom) in [
        ("Of the team", RuleFor::Team(team)),
        ("Of the model", RuleFor::Model("Model-1".into())),
    ] {
        let mut rule = house_rule(&b, words);
        rule.is_for = vec![whom];
        let was = HouseRule {
            is_for: vec![RuleFor::Everybody],
            ..rule.clone()
        };
        save(&b, &was, &rule);
    }
    let gets = |crew: i64, project: Option<i64>| {
        let told = b.store.rules_of(crew, project).unwrap();
        let words: Vec<_> = told.rules.into_iter().map(|rule| rule.words).collect();
        (words.join(", "), told.last_model)
    };
    // An agent without a team of its own only hears it with an issue of that team.
    assert_eq!(gets(other.id, None), (String::new(), None));
    assert_eq!(gets(a, None).0, "Of the team");
    let project = b.store.add_project(&owner_ctx(), new_project("Win"));
    assert_eq!(gets(a, project.ok()).0, "Of the team");

    // Its program ends, and the next one hasn't said its model yet.
    let run = |name: &str| {
        let place = Place {
            program: "codex".into(),
            folder: b.dir.path().join(format!("crew-{}", other.id)),
            worktree: None,
            session: Some(name.into()),
            program_run: None,
            settings: None,
        };
        Spot::look_up(&place).unwrap()
    };
    let at = run("run-1");
    let says = |at: &Spot, report| b.store.report(&other.ctx(), "codex", at, report).unwrap();
    b.store.sign_off(&other.ctx()).unwrap();
    says(&at, Report::Started(Start::New));
    let with = RunsWith {
        model: Some("model-1".into()),
        effort: None,
    };
    b.store.runs_with(&at, &with, ToldBy::Hook).unwrap();
    assert_eq!(gets(other.id, None), ("Of the model".into(), None));
    says(&at, Report::Ended);
    let last = ("Of the model".into(), Some("model-1".into()));
    assert_eq!(gets(other.id, None), last);
    says(&run("run-2"), Report::Started(Start::New));
    assert_eq!(gets(other.id, None), last);
}

#[test]
fn rules_that_do_not_fit_come_with_a_later_reply() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    house_rule(&b, &format!("First {}", "word ".repeat(1000)));
    house_rule(&b, &format!("Second {}", "word ".repeat(1000)));
    let start = hears(&b, &a).unwrap();
    assert!(start.contains("> First") && !start.contains("> Second"));
    assert!(start.contains("1 rule from the owner. Run `non rules`"));
    let next = hears(&b, &a).unwrap();
    assert!(next.contains("> Second") && !next.contains("> First"));
    assert_eq!(hears(&b, &a), None);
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
    // The owner can add a rule between the answer to `non rules` and the notice that goes with it.
    house_rule(&b, "Added meanwhile");
    let notice = b
        .store
        .notice_to_send(a.id, Some(&spot(&b, &a)), Some(&all.text))
        .unwrap()
        .unwrap();
    assert!(notice.line.contains("Added meanwhile"));
    // The brief says what it left out.
    let brief = b.store.brief(&a.ctx(), &b.issue("One"), None).unwrap();
    assert!(brief.contains("> A short one") && !brief.contains("word word"));
    assert!(brief.contains("--part how"));
}
