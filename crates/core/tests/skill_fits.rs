//! Choice of a guide never grants access to a different project's guides.
#![allow(clippy::unwrap_used)]
use nonlinear_core::skill_fits::{FitFacts, FitWhy, Pattern, SkillFacts, SkillFor, fits};
use nonlinear_wire::WhenGiven;

fn guide(id: i64, when: WhenGiven) -> SkillFacts {
    SkillFacts {
        id,
        when,
        for_work: Vec::new(),
        patterns: Vec::new(),
        description: "Reading a long document".into(),
    }
}

#[test]
fn a_good_match_never_overrides_the_owners_choice_or_a_project_boundary() {
    use WhenGiven::*;
    let facts = FitFacts {
        project: Some(1),
        job: Some(3),
        words: "Reading the document".into(),
        files: vec!["src/one.rs".into()],
        ..FitFacts::default()
    };
    let mut all = vec![
        guide(1, OnlyWhenISaySo),
        guide(2, ProgramsOwnCopy),
        guide(3, Always),
        guide(4, WhenItFits),
    ];
    for skill in &mut all {
        skill.patterns.push(Pattern::new("**/*.rs").unwrap());
    }
    all[2].for_work.push(SkillFor {
        project: Some(2),
        job: None,
    });
    all[3].for_work.push(SkillFor {
        project: Some(1),
        job: Some(4),
    });
    let hits = [(1, -9.), (2, -8.), (3, -7.), (4, -6.)];
    assert!(fits(&facts, &all, &hits, None).is_empty());
    assert!(all.iter().all(|skill| !skill.may_find(&facts)));
    let right_job = FitFacts {
        job: Some(4),
        ..facts
    };
    assert_eq!(
        fits(&right_job, &all, &hits, Some(8)),
        [(4, FitWhy::ForThisWork)]
    );
}

#[test]
fn the_limit_keeps_every_always_and_all_keeps_only_matches_in_a_stable_order() {
    use WhenGiven::*;
    let mut all: Vec<_> = (1..=9).map(|i| guide(i, Always)).collect();
    let mut project = guide(11, WhenItFits);
    project.for_work.push(SkillFor {
        project: Some(7),
        job: None,
    });
    let mut file = guide(12, WhenItFits);
    file.patterns.push(Pattern::new("src/**/*.rs").unwrap());
    let mut common = guide(13, WhenItFits);
    // One word in common, and "a", which every sentence has.
    common.description = "Writing a page".into();
    all.extend([file, guide(10, WhenItFits), common, project]);
    let facts = FitFacts {
        project: Some(7),
        files: vec!["src/a/b.rs".into()],
        words: "Reading a page".into(),
        labels: vec!["Document".into()],
        ..FitFacts::default()
    };
    let hits = [(10, -4.), (13, -5.)];
    let limited = fits(&facts, &all, &hits, Some(8));
    assert_eq!(limited.len(), 9);
    assert!(limited.iter().all(|(_, why)| *why == FitWhy::Always));
    let full = fits(&facts, &all, &hits, None);
    assert_eq!(
        full.iter().map(|(id, _)| *id).collect::<Vec<_>>(),
        [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 10]
    );
    all.reverse();
    assert_eq!(fits(&facts, &all, &hits, None), full);
    assert!(Pattern::new("../*.rs").is_err());
    assert!(fits(&FitFacts::default(), &[guide(10, WhenItFits)], &hits, None).is_empty());
}
