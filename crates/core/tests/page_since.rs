//! What changed on a page since the owner read it: never their own words, never lost, and gone only
//! once it was in front of them.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::bin::{empty, reads_on, trash};
use nonlinear_core::testing::{Agent, Bench, owner_ctx};
use nonlinear_core::{CoreError, TrashKind};
use nonlinear_wire::{
    AnswerSuggestions, NewPage, PageAction, PageReading, PageSince, PlaceSince, SuggestionAnswer,
    SuggestionsOf, WritePage, Wrote,
};

const BASE: &str = "# Claims\n\nA claim ends after 30 quiet minutes.\n\nAsk who has it.\n\n\
                    The notes stay.\n\nNobody else touches it.\n\nThe first one gets it.\n\n## When it ends\n\nLast.\n";

struct World {
    b: Bench,
    page: i64,
}

impl World {
    fn new() -> Self {
        let b = Bench::quick();
        let new = NewPage {
            name: "How claims work".into(),
            text: BASE.into(),
            ..Default::default()
        };
        let page = b.store.new_page(&owner_ctx(), &new).unwrap();
        World { b, page }
    }

    fn text(&self) -> String {
        let s = &self.b.store;
        s.page(&owner_ctx(), self.page, None).unwrap().text
    }

    fn agent_writes(&self, agent: &Agent, was: &str, now: &str) {
        let s = &self.b.store;
        let text = s.page(&agent.ctx(), self.page, None).unwrap().text;
        assert!(text.contains(was), "{text}");
        let w = WritePage {
            page: self.page,
            text: text.replace(was, now),
            take_out: true,
            ..Default::default()
        };
        assert!(matches!(
            s.write_page(&agent.ctx(), &w).unwrap(),
            Wrote::Done { .. }
        ));
    }

    /// The owner's window saves `text`, which began as `start`.
    fn owner_writes(&self, start: &str, text: &str) {
        let w = WritePage {
            page: self.page,
            text: text.into(),
            start: Some(start.into()),
            ..Default::default()
        };
        self.b.store.write_page(&owner_ctx(), &w).unwrap();
    }

    fn since(&self, read: Option<&PageReading>) -> PageSince {
        let s = &self.b.store;
        s.page_since(&owner_ctx(), self.page, read).unwrap()
    }

    fn saw(&self, version: u32, places: &[&PlaceSince]) {
        let keys: Vec<_> = places.iter().map(|place| place.key.clone()).collect();
        let s = &self.b.store;
        s.saw_page(&owner_ctx(), self.page, version, &keys).unwrap();
    }
}

fn says(all: &PageSince) -> Vec<(&str, Option<&str>, Option<&str>)> {
    (all.places.iter())
        .flat_map(|place| {
            (place.marks.iter()).map(|mark| {
                (
                    place.by[0].as_str(),
                    mark.was.as_deref(),
                    mark.now.as_deref(),
                )
            })
        })
        .collect()
}

#[test]
fn only_what_others_changed_is_marked_and_only_until_it_was_read() {
    let w = World::new();
    let (a, b) = (w.b.agent("agent-a", "one"), w.b.agent("agent-b", "two"));
    assert!(says(&w.since(None)).is_empty());
    w.agent_writes(&a, "ends after", "expires after");
    w.agent_writes(&b, "Last.", "Last.\n\nOne more.");
    // The owner writes on a text from before both, and their own words are no news to them.
    w.owner_writes(BASE, &BASE.replace("The notes stay.", "All notes stay."));
    let all = w.since(None);
    let claim = "A claim ends after 30 quiet minutes.";
    let expires = "A claim expires after 30 quiet minutes.";
    assert_eq!(
        says(&all),
        [
            ("agent-a", Some(claim), Some(expires)),
            ("agent-b", None, Some("One more."))
        ]
    );
    // Opening it in any way reads nothing.
    w.b.store.page(&owner_ctx(), w.page, None).unwrap();
    assert_eq!(w.since(None).places, all.places);

    // One of them was in front of them. The other one waits, and an open window keeps both.
    w.saw(all.version, &[&all.places[0]]);
    assert_eq!(w.since(None).places, all.places[1..]);
    assert_eq!(w.since(all.read.as_ref()).places, all.places);
    // Somebody changes the seen place again: that is news.
    w.agent_writes(&b, "A claim expires", "Each claim expires");
    let again = w.since(None);
    assert_eq!(says(&again).len(), 2, "{again:?}");
    assert_eq!(again.places[0].by, ["agent-b", "agent-a"]);
    // What came after the page that was shown isn't read with it.
    w.saw(all.version, &[&all.places[1]]);
    let left = w.since(None);
    assert_eq!(
        says(&left),
        [(
            "agent-b",
            Some(expires),
            Some("Each claim expires after 30 quiet minutes.")
        )]
    );
    assert_eq!(left.read.as_ref().unwrap().version, all.version);
    w.saw(left.version, &[&left.places[0]]);
    assert!(w.since(None).places.is_empty());
    // A second window that is behind takes nothing of that back.
    w.saw(all.version, &[]);
    assert_eq!(w.since(None).read.unwrap().version, left.version);

    // Nobody but the owner asks for it, and the page is as plain as before.
    let s = &w.b.store;
    assert!(matches!(
        s.page_since(&a.ctx(), w.page, None),
        Err(CoreError::Forbidden(_))
    ));
    assert!(matches!(
        s.saw_page(&a.ctx(), w.page, 1, &[]),
        Err(CoreError::Forbidden(_))
    ));
    trash(&w.b, TrashKind::Page, w.page);
    empty(&w.b, &[(TrashKind::Page, &w.page)]);
    let key = format!("page.read.{}", w.page);
    let kept = reads_on(&w.b).query_row("SELECT count(*) FROM settings WHERE key=?1", [key], |r| {
        r.get::<_, i64>(0)
    });
    assert_eq!(kept.unwrap(), 0);
}

#[test]
fn a_marked_place_goes_back_without_anything_else() {
    let w = World::new();
    let a = w.b.agent("agent-a", "one");
    w.agent_writes(&a, "Ask who has it.\n\n", "");
    w.agent_writes(&a, "ends after", "expires after");
    let text = w.text();
    w.owner_writes(&text, &text.replace("Last.", "The end."));
    let all = w.since(None);
    assert_eq!(all.places.len(), 2, "{all:?}");
    // The owner wrote what is gone, and hears that apart from the rest.
    assert_eq!(
        (all.places[0].took_out, all.places[1].took_out),
        (false, true)
    );
    let back = |keys: &[&PlaceSince], from: &str| {
        let action = PageAction::TakeBackSince {
            since: all.read.as_ref().unwrap().version,
            places: keys.iter().map(|place| place.key.clone()).collect(),
            from: from.into(),
        };
        w.b.store.change_page(&owner_ctx(), w.page, &action)
    };
    back(&[&all.places[1]], &all.sha).unwrap();
    let now = w.text();
    assert_eq!(
        now,
        BASE.replace("ends after", "expires after")
            .replace("Last.", "The end.")
    );
    // By a page that isn't there any more nothing is changed.
    assert!(back(&[&all.places[0]], &all.sha).is_err());
    assert_eq!(w.text(), now);
    assert_eq!(w.since(None).places.len(), 1);
}

#[test]
fn what_the_owner_accepted_is_no_news() {
    let w = World::new();
    let a = w.b.agent("agent-a", "one");
    let s = &w.b.store;
    s.page(&a.ctx(), w.page, None).unwrap();
    let write = WritePage {
        page: w.page,
        text: BASE.replace("Last.", "The end."),
        suggest: Some(true),
        why: Some("Clearer.".into()),
        ..Default::default()
    };
    s.write_page(&a.ctx(), &write).unwrap();
    assert!(w.since(None).places.is_empty());
    let of = SuggestionsOf::Page(w.page);
    let all = s.suggestions(&owner_ctx(), &of, 0).unwrap();
    let answer = AnswerSuggestions {
        ids: vec![all.waiting[0].id],
        answer: SuggestionAnswer::Accept,
        why: None,
        version: Some(all.version),
        revisions: vec![all.waiting[0].revision],
    };
    s.answer_suggestions(&owner_ctx(), &answer).unwrap();
    assert!(w.text().contains("The end."));
    assert!(w.since(None).places.is_empty());
}

/// The owner wrote in a paragraph that somebody else had changed before.
#[test]
fn what_the_owner_writes_beside_a_change_doesnt_hide_it() {
    let w = World::new();
    let a = w.b.agent("agent-a", "one");
    w.agent_writes(&a, "A claim ends", "Each claim ends");
    let text = w.text();
    w.owner_writes(
        &text,
        &text.replace("30 quiet minutes.", "30 quiet minutes. Mine."),
    );
    let all = w.since(None);
    assert_eq!(
        says(&all),
        [(
            "agent-a",
            Some("A claim ends after 30 quiet minutes. Mine."),
            Some("Each claim ends after 30 quiet minutes. Mine.")
        )]
    );
    // In the very words that are new: nobody can tell them apart, so all of it is marked.
    w.agent_writes(&a, "The notes stay.", "The notes are gone.");
    let text = w.text();
    w.owner_writes(&text, &text.replace("are gone.", "are kept."));
    let all = w.since(None);
    assert_eq!(says(&all).len(), 2, "{all:?}");
}

/// Accepted by one agent, with words that another one gave it.
#[test]
fn what_an_agent_made_of_the_owners_suggestion_is_marked() {
    let w = World::new();
    let s = &w.b.store;
    let (a, b) = (w.b.agent("agent-a", "one"), w.b.agent("agent-b", "two"));
    let deciders = PageAction::Deciders(vec!["agent-a".into(), "agent-b".into()]);
    s.change_page(&owner_ctx(), w.page, &deciders).unwrap();
    let write = WritePage {
        page: w.page,
        text: BASE
            .replace("Ask who has it.", "Ask the crew.")
            .replace("Last.", "The end."),
        start: Some(BASE.into()),
        suggest: Some(true),
        ..Default::default()
    };
    s.write_page(&owner_ctx(), &write).unwrap();
    let answer = |agent: &Agent, i: usize, answer: SuggestionAnswer| {
        let all = s
            .suggestions(&agent.ctx(), &SuggestionsOf::Page(w.page), 0)
            .unwrap();
        let answer = AnswerSuggestions {
            ids: vec![all.waiting[i].id],
            answer,
            why: None,
            version: Some(all.version),
            revisions: vec![all.waiting[i].revision],
        };
        let done = s.answer_suggestions(&agent.ctx(), &answer).unwrap();
        assert_eq!(done.done.len(), 1, "{done:?}");
    };
    answer(&a, 0, SuggestionAnswer::Edit(vec!["Ask nobody.".into()]));
    answer(&b, 0, SuggestionAnswer::Accept);
    answer(&b, 0, SuggestionAnswer::Accept);
    assert!(w.text().contains("Ask nobody.") && w.text().contains("The end."));
    // The other one is as the owner wrote it.
    assert_eq!(
        says(&w.since(None)),
        [("agent-a", Some("Ask who has it."), Some("Ask nobody."))]
    );
}

/// Two changes that say the same.
#[test]
fn reading_one_of_two_equal_changes_reads_only_that_one() {
    let w = World::new();
    let a = w.b.agent("agent-a", "one");
    let rows = "| What | State |\n|---|---|\n| One | Pending |\n| One | Pending |\n\nBetween.\n\nPending\n\nBetween.\n\nPending\n";
    w.owner_writes(BASE, rows);
    w.agent_writes(&a, "Pending", "Done");
    let all = w.since(None);
    assert_eq!(all.places.len(), 4, "{all:?}");
    w.saw(all.version, &[&all.places[0], &all.places[2]]);
    // Both rows could be the one that was read.
    w.agent_writes(
        &a,
        "|---|---|\n| One | Done |",
        "|---|---|\n| One | Pending |",
    );
    w.agent_writes(
        &a,
        "Between.\n\nDone\n\nBetween.",
        "Between.\n\nPending\n\nBetween.",
    );
    assert_eq!(w.since(None).places.len(), 2, "{:?}", w.since(None));
}

/// What two agents put side by side, and what both wrote in.
#[test]
fn everybody_who_wrote_stands_at_their_own_place() {
    let w = World::new();
    let (a, b) = (w.b.agent("agent-a", "one"), w.b.agent("agent-b", "two"));
    w.agent_writes(&a, "Last.\n", "Last.\n\nFrom a.\n");
    w.agent_writes(&b, "From a.\n", "From a.\n\nFrom b.\n");
    w.agent_writes(&a, "The notes stay.", "The notes go.");
    w.agent_writes(&b, "The notes go.", "The notes go away.");
    let all = w.since(None);
    let who: Vec<_> = (all.places.iter())
        .map(|place| place.by.iter().map(String::as_str).collect::<Vec<_>>())
        .collect();
    assert_eq!(
        who,
        [vec!["agent-b", "agent-a"], vec!["agent-a"], vec!["agent-b"]]
    );
    // Each goes without the other, and both together leave nothing behind.
    let now = w.text();
    for (these, left) in [
        (&[1][..], now.replace("From a.\n\n", "")),
        (&[2], now.replace("\n\nFrom b.", "")),
        (&[1, 2], now.replace("\nFrom a.\n\nFrom b.\n", "")),
    ] {
        let all = w.since(all.read.as_ref());
        let action = PageAction::TakeBackSince {
            since: all.read.as_ref().unwrap().version,
            places: these.iter().map(|&i| all.places[i].key.clone()).collect(),
            from: all.sha.clone(),
        };
        w.b.store
            .change_page(&owner_ctx(), w.page, &action)
            .unwrap();
        assert_eq!(w.text(), left);
        // And back again, as an agent, for the next round.
        w.b.store.page(&b.ctx(), w.page, None).unwrap();
        let undo = PageAction::PutBack {
            version: all.version,
            from: w.since(None).sha,
        };
        w.b.store.change_page(&owner_ctx(), w.page, &undo).unwrap();
    }
}

/// The same words also stand inside of another sentence.
#[test]
fn what_was_taken_out_is_offered_again_although_its_words_stand_elsewhere() {
    let w = World::new();
    let a = w.b.agent("agent-a", "one");
    w.owner_writes(
        BASE,
        &BASE.replace("Last.\n", "Ask who has it. Then wait.\n"),
    );
    w.agent_writes(&a, "Ask who has it.\n\n", "");
    let all = w.since(None);
    assert_eq!(
        (all.places.len(), all.places[0].took_out),
        (1, true),
        "{all:?}"
    );
    // What was only carried to another place isn't gone.
    w.agent_writes(&a, "The first one gets it.\n\n", "");
    w.agent_writes(&a, "Then wait.\n", "Then wait.\n\nThe first one gets it.\n");
    let all = w.since(None);
    let out = all.places.iter().filter(|place| place.took_out).count();
    assert_eq!(out, 1, "{all:?}");
}
