//! What somebody suggests is never lost, never becomes the page by itself, and nobody decides who may not.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::bin::{empty, put_back, trash};
use nonlinear_core::testing::{Agent, Bench, owner_ctx};
use nonlinear_core::{CoreError, Ctx, InboxFilter, ReadLines, SignOn, TrashKind};
use nonlinear_wire::{
    AnswerSuggestions, NewPage, PageAccess, PageAction, PageFor, PageHow, PageSuggestions,
    SuggestionAnswer as Answer, SuggestionEnd, SuggestionStays as Stays, SuggestionsAnswered,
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

    fn change(&self, action: PageAction) {
        let s = &self.b.store;
        s.change_page(&owner_ctx(), self.page, &action).unwrap();
    }

    /// Whether agents can write, and if not, whether they can suggest.
    fn access(&self, writes: bool, suggests: bool) {
        self.change(PageAction::Access {
            private: false,
            only_owner_writes: !writes,
            suggests,
            from: None,
        });
    }

    fn text(&self) -> String {
        let s = &self.b.store;
        s.page(&owner_ctx(), self.page, None).unwrap().text
    }

    fn all(&self, ctx: &Ctx) -> PageSuggestions {
        let of = SuggestionsOf::Page(self.page);
        self.b.store.suggestions(ctx, &of, 50).unwrap()
    }

    fn write(&self, ctx: &Ctx, text: &str, why: &str) -> Result<Wrote, CoreError> {
        let w = WritePage {
            page: self.page,
            text: text.into(),
            why: Some(why.into()),
            ..Default::default()
        };
        self.b.store.write_page(ctx, &w)
    }

    /// An agent reads the page and suggests it with these words changed.
    fn suggest(&self, agent: &Agent, was: &str, now: &str) -> i64 {
        let s = &self.b.store;
        let text = s.page(&agent.ctx(), self.page, None).unwrap().text;
        let done = self.write(&agent.ctx(), &text.replace(was, now), "Clearer.");
        match done.unwrap() {
            Wrote::Suggested { ids, no_why: false } if ids.len() == 1 => ids[0],
            other => panic!("{other:?}"),
        }
    }

    fn owner_writes(&self, was: &str, now: &str) {
        let text = self.text();
        let w = WritePage {
            page: self.page,
            text: text.replace(was, now),
            start: Some(text),
            ..Default::default()
        };
        self.b.store.write_page(&owner_ctx(), &w).unwrap();
    }

    fn answer(
        &self,
        ctx: &Ctx,
        ids: &[i64],
        answer: Answer,
        why: Option<&str>,
    ) -> Result<SuggestionsAnswered, CoreError> {
        let a = self.seen(ids, answer, why);
        self.b.store.answer_suggestions(ctx, &a)
    }

    /// An answer by what stands there now.
    fn seen(&self, ids: &[i64], answer: Answer, why: Option<&str>) -> AnswerSuggestions {
        AnswerSuggestions {
            ids: ids.into(),
            answer,
            why: why.map(Into::into),
            version: Some(self.all(&owner_ctx()).version),
            revisions: ids.iter().map(|&id| self.revision(id)).collect(),
        }
    }

    fn revision(&self, id: i64) -> u32 {
        let of = SuggestionsOf::One(id);
        let all = self.b.store.suggestions(&owner_ctx(), &of, 50).unwrap();
        all.waiting.iter().chain(&all.past).next().unwrap().revision
    }

    fn notice(&self, agent: &Agent) -> Option<String> {
        let notice = self.b.store.notice_for(agent.id).unwrap()?;
        self.b.store.told(agent.id, &notice).unwrap();
        Some(notice.line)
    }
}

#[test]
fn with_can_suggest_a_write_becomes_a_text_beside_the_page() {
    let w = World::new();
    let a = w.b.agent("agent-a", "one");
    let s = &w.b.store;
    let edited = BASE.replace("ends after", "expires after");
    // It is a choice for one page and not how things begin.
    s.page(&a.ctx(), w.page, None).unwrap();
    assert!(!s.page(&a.ctx(), w.page, None).unwrap().line.suggests);
    w.access(false, false);
    assert!(matches!(
        w.write(&a.ctx(), &edited, "Why"),
        Err(CoreError::Forbidden(_))
    ));
    let asks = WritePage {
        page: w.page,
        text: edited.clone(),
        suggest: Some(true),
        ..Default::default()
    };
    assert!(matches!(
        s.write_page(&a.ctx(), &asks),
        Err(CoreError::Forbidden(_))
    ));

    w.access(false, true);
    let Wrote::Suggested { ids, no_why } = w.write(&a.ctx(), &edited, "").unwrap() else {
        panic!()
    };
    assert!(no_why && ids.len() == 1);
    // The same again with a reason is still the one suggestion.
    let Wrote::Suggested { ids: again, no_why } = w
        .write(&a.ctx(), &edited, "It is the word in the app.")
        .unwrap()
    else {
        panic!()
    };
    assert_eq!((&again, no_why), (&ids, false));
    assert_eq!(w.all(&a.ctx()).waiting[0].why, "It is the word in the app.");
    // Pending words stay out of the page, its versions and search.
    let page = s.page(&a.ctx(), w.page, None).unwrap();
    assert_eq!(
        (page.text.as_str(), page.version, page.suggestions),
        (BASE, 1, 1)
    );
    assert_eq!(s.page_versions(&owner_ctx(), w.page).unwrap().len(), 1);
    assert!(s.page(&a.ctx(), w.page, Some(2)).is_err());
    assert!(
        s.search_for(&owner_ctx(), "expires", 10)
            .unwrap()
            .is_empty()
    );
    assert_eq!(s.search_for(&owner_ctx(), "quiet", 10).unwrap().len(), 1);
    let find = |words| {
        let found = s.find(&owner_ctx(), words, 0, nonlinear_wire::How::Words, false);
        found.unwrap().hits.len()
    };
    assert_eq!((find("quiet"), find("expires"), find("word")), (1, 0, 0));
    // A writer can choose to suggest, and so can the owner.
    w.access(true, false);
    let b = w.b.agent("agent-b", "two");
    s.page(&b.ctx(), w.page, None).unwrap();
    for (ctx, from) in [(b.ctx(), None), (owner_ctx(), Some(page.sha))] {
        let one = WritePage {
            from,
            text: BASE.replace("Last.", "The end."),
            ..asks.clone()
        };
        assert!(matches!(
            s.write_page(&ctx, &one).unwrap(),
            Wrote::Suggested { .. }
        ));
    }
    assert_eq!(w.all(&owner_ctx()).waiting.len(), 3);
    assert_eq!(w.text(), BASE);
}

#[test]
fn accept_all_skips_changed_passages_and_an_agents_own_suggestions() {
    let w = World::new();
    w.access(false, true);
    let (a, b) = (w.b.agent("agent-a", "one"), w.b.agent("agent-b", "two"));
    let s = &w.b.store;
    let first = w.suggest(&a, "Ask who has it.", "Ask for a handoff.");
    let own = w.suggest(&b, "The notes stay.", "The notes stay with it.");
    let changed = w.suggest(&a, "Last.", "The very last.");
    let ids = [first, own, changed];
    w.owner_writes("Last.", "Last of all.");
    // Nobody but the owner decides until they say so.
    let no = |done: Result<_, _>| matches!(done, Err(CoreError::Forbidden(_)));
    assert!(no(w.answer(&b.ctx(), &[first], Answer::Accept, None)));
    w.change(PageAction::Deciders(vec!["agent-b".into()]));
    assert!(no(w.answer(&a.ctx(), &[own], Answer::Accept, None)));
    assert!(no(w.answer(&b.ctx(), &[own], Answer::Accept, None)));
    // The same run under another name is the same agent.
    let run = |agent: &Agent| {
        s.sign_off(&agent.ctx()).unwrap();
        let on = SignOn {
            program: "test".into(),
            folder: w.b.dir.path().join(format!("crew-{}", agent.id)),
            worktree: None,
            external_id: Some("one run".into()),
            hooked: false,
            wrapped: false,
            take_over: true,
        };
        let session = s.sign_on(&agent.ctx(), on).unwrap();
        Agent {
            session,
            ..agent.clone()
        }
    };
    let twin = run(&a);
    let in_twin = w.suggest(&twin, "Nobody else", "No other agent");
    let posing = run(&b);
    assert!(no(w.answer(
        &posing.ctx(),
        &[in_twin],
        Answer::Accept,
        None
    )));
    w.answer(&owner_ctx(), &[in_twin], Answer::Decline, None)
        .unwrap();

    // By an older version nothing is decided, and the new words are in the answer.
    let old = AnswerSuggestions {
        ids: vec![changed],
        answer: Answer::Accept,
        why: None,
        version: Some(1),
        revisions: vec![w.revision(changed)],
    };
    let stale = s.answer_suggestions(&b.ctx(), &old).unwrap();
    assert_eq!(stale.skipped[0].reason, Stays::Stale);
    assert_eq!(
        stale.skipped[0].places[0].now.as_deref(),
        Some("Last of all.")
    );

    let done = w.answer(&b.ctx(), &ids, Answer::Accept, None).unwrap();
    assert_eq!(done.done, [first]);
    let why: Vec<_> = done
        .skipped
        .iter()
        .map(|one| (one.id, one.reason))
        .collect();
    assert_eq!(why, [(own, Stays::NotYours), (changed, Stays::Changed)]);
    let both = &done.skipped[1].places[0];
    assert_eq!(both.now.as_deref(), Some("Last of all."));
    assert_eq!(both.text.as_deref(), Some("The very last."));
    assert!(w.text().contains("Ask for a handoff.") && w.text().contains("Last of all."));
    // The owner can't either, until somebody has put the two together.
    let still = w
        .answer(&owner_ctx(), &[changed], Answer::Accept, None)
        .unwrap();
    assert!(still.done.is_empty() && w.text().contains("Last of all."));
    let edit = Answer::Edit(vec!["The very last of all.".into()]);
    w.answer(&owner_ctx(), &[changed], edit, None).unwrap();
    let edited = &w.all(&owner_ctx()).waiting[1];
    assert!(edited.changed.is_empty());
    // What it said before is still there to read.
    assert_eq!(edited.replies[0].body, "The very last.");
    w.answer(&owner_ctx(), &[changed], Answer::Accept, None)
        .unwrap();
    assert!(w.text().contains("The very last of all."));
    // The first answer counts.
    let late = w
        .answer(&owner_ctx(), &[first], Answer::Decline, None)
        .unwrap();
    assert_eq!(late.skipped[0].reason, Stays::Answered);
}

#[test]
fn undo_restores_the_passage_and_its_suggestion() {
    let w = World::new();
    w.access(false, true);
    let (a, b) = (w.b.agent("agent-a", "one"), w.b.agent("agent-b", "two"));
    let s = &w.b.store;
    w.change(PageAction::Deciders(vec!["agent-b".into()]));
    let id = w.suggest(&a, "Ask who has it.", "Ask for a handoff.");
    w.owner_writes("The first one", "The first agent");
    w.answer(&owner_ctx(), &[id], Answer::Accept, None).unwrap();
    // The version names both, and the words are their writer's.
    let version = &s.page_versions(&owner_ctx(), w.page).unwrap()[0];
    assert_eq!(version.author, "agent-a");
    assert!(
        matches!(&version.how, PageHow::Accepted { by, suggestion } if by == "owner" && *suggestion == id)
    );
    let page = s.page(&owner_ctx(), w.page, None).unwrap();
    assert_eq!(
        (page.line.writer.as_str(), page.suggestions),
        ("agent-a", 0)
    );
    // What the owner decided only the owner takes back.
    let undone = w.answer(&b.ctx(), &[id], Answer::Undo, None);
    assert!(matches!(undone, Err(CoreError::Forbidden(_))));
    w.owner_writes("The notes stay.", "The notes stay there.");
    w.answer(&owner_ctx(), &[id], Answer::Undo, None).unwrap();
    assert!(w.text().contains("Ask who has it.") && w.text().contains("first agent"));
    assert!(w.text().contains("stay there"));
    assert_eq!(w.all(&owner_ctx()).waiting[0].id, id);

    // An agent undoes its own answer, as long as it may still decide.
    w.answer(&b.ctx(), &[id], Answer::Accept, None).unwrap();
    w.change(PageAction::Deciders(vec![]));
    let undone = w.answer(&b.ctx(), &[id], Answer::Undo, None);
    assert!(matches!(undone, Err(CoreError::Forbidden(_))));
    // Somebody wrote there since: nothing is undone, and nothing is lost.
    w.owner_writes("for a handoff", "nicely for a handoff");
    assert!(w.answer(&owner_ctx(), &[id], Answer::Undo, None).is_err());
    assert!(w.text().contains("nicely for a handoff"));
    assert_eq!(w.all(&owner_ctx()).past[0].id, id);

    let id = w.suggest(&a, "Last.", "The end.");
    w.answer(&owner_ctx(), &[id], Answer::Decline, Some("Too short."))
        .unwrap();
    let past = &w.all(&a.ctx()).past[0];
    let decided = past.decided.as_ref().unwrap();
    assert_eq!(
        (decided.how, decided.why.as_deref()),
        (SuggestionEnd::Declined, Some("Too short."))
    );
    assert_eq!(past.places[0].now, "The end.");
    w.answer(&owner_ctx(), &[id], Answer::Undo, None).unwrap();
    assert_eq!(w.all(&owner_ctx()).waiting.len(), 1);
}

#[test]
fn a_refused_big_rewrite_waits_there_too() {
    let w = World::new();
    let a = w.b.agent("agent-a", "one");
    let s = &w.b.store;
    s.page(&a.ctx(), w.page, None).unwrap();
    let mut rewrite = WritePage {
        page: w.page,
        text: "# Claims\n\nAsk for a handoff.\n\nRead the notes.\n".into(),
        ..Default::default()
    };
    let Wrote::LeavesOut { suggestion, .. } = s.write_page(&a.ctx(), &rewrite).unwrap() else {
        panic!()
    };
    let all = w.all(&owner_ctx());
    assert_eq!(all.waiting.len(), 1);
    assert!(all.waiting[0].refused && !all.waiting[0].sections.is_empty());
    assert!(all.marks.is_empty());
    assert_eq!(w.text(), BASE);
    // Whoever writes the page after all has let go of it, and its text stays.
    rewrite.text = BASE.replace("Ask who has it.", "Ask for a handoff.");
    assert!(matches!(
        s.write_page(&a.ctx(), &rewrite).unwrap(),
        Wrote::Done { .. }
    ));
    let all = w.all(&owner_ctx());
    assert!(all.waiting.is_empty());
    assert_eq!(all.past[0].id, suggestion);
    assert_eq!(
        all.past[0].decided.as_ref().unwrap().how,
        SuggestionEnd::Withdrawn
    );
}

/// What an agent can't open doesn't open because the owner accepts its words.
#[test]
fn accepting_opens_no_file_that_its_author_could_not_see() {
    let w = World::new();
    let a = w.b.agent("agent-a", "one");
    let s = &w.b.store;
    let hidden = NewPage {
        name: "Private".into(),
        private: true,
        ..Default::default()
    };
    let hidden = s.new_page(&owner_ctx(), &hidden).unwrap();
    let (sha, _) = s.save_blob(&owner_ctx(), &b"secret"[..]).unwrap();
    let file = s
        .attach_to_page(&owner_ctx(), hidden, "plan.txt", &sha, None, None)
        .unwrap()
        .id;
    w.access(false, true);
    let id = w.suggest(&a, "Last.", &format!("[plan](/file/{file})"));
    w.answer(&owner_ctx(), &[id], Answer::Accept, None).unwrap();
    assert!(w.text().contains("/file/"));
    assert!(s.page(&a.ctx(), w.page, None).unwrap().files.is_empty());
}

#[test]
fn one_notice_per_page_and_author_and_the_first_answer_counts_for_all() {
    let w = World::new();
    w.access(false, true);
    let (a, b) = (w.b.agent("agent-a", "one"), w.b.agent("agent-b", "two"));
    let s = &w.b.store;
    let inbox = || s.inbox(InboxFilter::Suggested, None, 50).unwrap();
    s.set_pref(&owner_ctx(), "mac_notices.page_suggested", true.into())
        .unwrap();
    let notices = |after| s.worth_a_notice(after, 10).unwrap();
    let first = w.suggest(&a, "Ask who has it.", "Ask for a handoff.");
    let heard = notices(0)[0].line;
    let all = ReadLines::All {
        page_at: inbox().at,
    };
    s.mark_read(&owner_ctx(), &all).unwrap();
    assert_eq!(inbox().numbers.unread, 0);
    let second = w.suggest(&a, "Last.", "The end.");
    // The Mac may never have seen the line read in between.
    assert_eq!(notices(heard).len(), 1);
    w.suggest(&b, "The notes stay.", "The notes stay there.");
    let latest = notices(heard).last().unwrap().line;
    // An unread line, even an hour later, needs no second notice.
    w.b.pass(60 * 60_000);
    w.suggest(&b, "The first one gets it.", "The first agent gets it.");
    assert!(notices(latest).is_empty());
    let now = inbox();
    assert_eq!((now.lines.len(), now.numbers.unread), (2, 2));
    assert_eq!(now.numbers.waiting, 0);
    let of = |name: &str| {
        let lines = inbox().lines;
        let line = lines.iter().find(|line| line.by.as_deref() == Some(name));
        line.map(|line| line.page_suggested.clone().unwrap().waiting)
    };
    assert_eq!((of("agent-a"), of("agent-b")), (Some(2), Some(2)));
    assert!(
        s.inbox(InboxFilter::Happened, None, 50)
            .unwrap()
            .lines
            .is_empty()
    );

    // The agent hears all answers in one line with its next turn, and once.
    w.answer(&owner_ctx(), &[first], Answer::Accept, None)
        .unwrap();
    assert_eq!(of("agent-a"), Some(1));
    w.answer(&owner_ctx(), &[second], Answer::Decline, Some("Too short."))
        .unwrap();
    assert_eq!(of("agent-a"), None);
    let told = w.notice(&a).unwrap();
    assert!(told.lines().next().unwrap().contains(&format!("{first} on page {0} was accepted by the owner. Your suggestion {second} on page {0} was declined", w.page)), "{told}");
    assert!(told.contains("Too short."));
    assert!(w.notice(&a).is_none() && w.notice(&b).is_none());
    // Who answers the owner's own words is heard as on a note, also once it is decided, and only then.
    let happened = || {
        let page = s.inbox(InboxFilter::Happened, None, 50).unwrap();
        let of = |line: &nonlinear_wire::InboxLine| {
            let link = line.page_note.clone().unwrap();
            (link.note, link.suggestion, line.text.clone().unwrap())
        };
        page.lines.iter().map(of).collect::<Vec<_>>()
    };
    let reply = |ctx: &Ctx, id: i64, text: &str| {
        let read = w.revision(id).to_string();
        s.answer_note(ctx, id, text, false, Some(&read)).unwrap();
    };
    let third = w.suggest(&a, "Nobody else touches it.", "No other agent touches it.");
    let before = inbox();
    reply(&b.ctx(), first, "Nobody of ours wrote here.");
    reply(&b.ctx(), third, "Nor here.");
    assert!(happened().is_empty());
    reply(&a.ctx(), second, "It is what we say.");
    assert_eq!(
        happened(),
        [(second, true, "It is what we say.".to_owned())]
    );
    reply(&owner_ctx(), third, "Why?");
    reply(&a.ctx(), third, "To be clear.");
    assert_eq!(happened()[0], (third, true, "To be clear.".to_owned()));
    // The line about the suggestions stays one line, and isn't new again.
    let now = inbox();
    assert_eq!(now.lines, before.lines);
    assert_eq!(now.numbers.unread, before.numbers.unread + 2);
    w.answer(&owner_ctx(), &[third], Answer::Decline, None)
        .unwrap();
    while w.notice(&a).is_some() {}
    // An answer that is taken back brings its line back.
    w.answer(&owner_ctx(), &[second], Answer::Undo, None)
        .unwrap();
    assert_eq!(of("agent-a"), Some(1));
    assert!(w.notice(&a).unwrap().contains("reopened"));
}

#[test]
fn the_bell_of_a_project_decides_for_suggestions_too() {
    use nonlinear_wire::{Bell, BellTarget};
    let mut w = World::new();
    let s = &w.b.store;
    let project = s
        .add_project(&owner_ctx(), common::edits::new_project("Manual"))
        .unwrap();
    let new = NewPage {
        name: "Instructions".into(),
        project: Some(project),
        text: BASE.into(),
        ..Default::default()
    };
    w.page = s.new_page(&owner_ctx(), &new).unwrap();
    w.access(false, true);
    let s = &w.b.store;
    let bell = |bell| {
        s.set_bell(&owner_ctx(), &BellTarget::Project(project), bell)
            .unwrap();
    };
    let inbox = || s.inbox(InboxFilter::Suggested, None, 50).unwrap();
    let a = w.b.agent("agent-a", "one");
    bell(Bell::Nothing);
    w.suggest(&a, "Ask who has it.", "Ask for a handoff.");
    assert_eq!((inbox().lines.len(), inbox().numbers.unread), (0, 0));
    bell(Bell::Everything);
    w.suggest(&a, "Last.", "The end.");
    let line = &inbox().lines[0];
    assert_eq!(line.reason.as_deref(), Some("In Manual"));
    assert_eq!(line.page_suggested.as_ref().unwrap().waiting, 2);
}

#[test]
fn withdraw_trash_restore_and_loss_of_rights_in_an_open_inbox() {
    let w = World::new();
    w.access(false, true);
    let (a, b) = (w.b.agent("agent-a", "one"), w.b.agent("agent-b", "two"));
    let s = &w.b.store;
    w.change(PageAction::Deciders(vec!["agent-b".into()]));
    let id = w.suggest(&a, "Ask who has it.", "Ask for a handoff.");
    let gone = w.suggest(&a, "Last.", "The end.");
    let refused = |done: Result<SuggestionsAnswered, CoreError>| done.is_err();
    assert!(refused(w.answer(&b.ctx(), &[gone], Answer::Withdraw, None)));
    w.answer(&a.ctx(), &[gone], Answer::Withdraw, None).unwrap();
    assert!(w.notice(&a).is_none());
    let read = w.revision(id).to_string();
    // A note can't be settled around the rights of a suggestion, and nobody replies who only reads.
    assert!(s.settle_note(&owner_ctx(), id, true).is_err());
    assert!(
        s.answer_note(&a.ctx(), id, "Done.", true, Some(&read))
            .is_err()
    );
    s.answer_note(&b.ctx(), id, "That helps.", false, Some(&read))
        .unwrap();
    assert!(w.notice(&a).unwrap().contains("New reply"));
    assert!(
        s.notes(owner_ctx().actor, nonlinear_wire::NotesOf::Page(w.page))
            .unwrap()
            .is_empty()
    );

    let lines = || {
        s.inbox(InboxFilter::Suggested, None, 50)
            .unwrap()
            .lines
            .len()
    };
    trash(&w.b, TrashKind::Page, w.page);
    let accept = AnswerSuggestions {
        ids: vec![id],
        answer: Answer::Accept,
        why: None,
        version: Some(1),
        revisions: vec![read.parse().unwrap()],
    };
    for ctx in [owner_ctx(), b.ctx()] {
        assert!(refused(s.answer_suggestions(&ctx, &accept)));
    }
    assert_eq!(lines(), 0);
    put_back(&w.b, TrashKind::Page, w.page);
    assert_eq!((lines(), w.all(&owner_ctx()).waiting[0].id), (1, id));

    assert!(w.all(&b.ctx()).waiting[0].may_decide);
    w.access(false, false);
    assert!(!w.all(&b.ctx()).waiting[0].may_decide);
    assert!(refused(w.answer(&b.ctx(), &[id], Answer::Accept, None)));
    assert!(
        s.answer_note(&a.ctx(), id, "And now?", false, Some(&read))
            .is_err()
    );
    w.change(PageAction::Access {
        private: true,
        only_owner_writes: true,
        suggests: true,
        from: None,
    });
    assert!(refused(w.answer(&b.ctx(), &[id], Answer::Accept, None)));
    assert!(s.suggestions(&a.ctx(), &SuggestionsOf::One(id), 0).is_err());
    w.access(false, true);
    w.answer(&b.ctx(), &[id], Answer::Accept, None).unwrap();

    trash(&w.b, TrashKind::Page, w.page);
    empty(&w.b, &[(TrashKind::Page, &w.page)]);
    assert!(
        s.suggestions(&owner_ctx(), &SuggestionsOf::One(id), 0)
            .is_err()
    );
    assert_eq!(lines(), 0);
}

#[test]
fn a_copy_and_a_move_give_nobody_other_rights() {
    let mut w = World::new();
    let original = w.page;
    w.access(false, true);
    let (a, b) = (w.b.agent("agent-a", "one"), w.b.agent("agent-b", "two"));
    w.change(PageAction::Deciders(vec!["agent-b".into()]));
    let s = &w.b.store;
    let parent = original;
    w.page = s.duplicate_page(&owner_ctx(), original).unwrap();
    w.suggest(&a, "Last.", "The end.");
    assert!(w.all(&b.ctx()).waiting[0].may_decide);

    // In a page that is only read its own right to write rests, and where one can suggest, too.
    let s = &w.b.store;
    let new = |name: &str, parent| {
        let new = NewPage {
            name: name.into(),
            text: "Words.\n".into(),
            parent,
            ..Default::default()
        };
        s.new_page(&owner_ctx(), &new).unwrap()
    };
    let read_only = new("Read only", None);
    let access = |page, only_owner_writes, suggests| {
        let change = PageAction::Access {
            private: false,
            only_owner_writes,
            suggests,
            from: None,
        };
        s.change_page(&owner_ctx(), page, &change).unwrap();
    };
    let can = |page| {
        let line = s.page(&a.ctx(), page, None).unwrap().line;
        (line.only_owner_writes, line.suggests)
    };
    for own in [(false, false), (true, true), (true, false)] {
        let child = new(&format!("Child {own:?}"), Some(read_only));
        access(child, own.0, own.1);
        access(read_only, true, false);
        assert_eq!(can(child), (true, false));
        let moved = s
            .move_page(&owner_ctx(), child, Some(parent), None)
            .unwrap();
        assert_eq!(can(child), (true, false), "{own:?}");
        // Taken back, it has its own right again, for when the page around it has more.
        s.undo(&owner_ctx(), moved[0], None).unwrap();
        access(read_only, false, false);
        assert_eq!(can(child), own, "{own:?}");
    }
}

#[test]
fn who_is_retired_decides_no_more_and_keeps_nobody_from_being_chosen() {
    let w = World::new();
    w.access(false, true);
    let agents = ["agent-a", "agent-b"].map(|name| w.b.agent(name, name));
    let both = || PageAction::Deciders(vec!["agent-a".into(), "agent-b".into()]);
    let decide = || {
        let s = &w.b.store;
        s.page(&owner_ctx(), w.page, None).unwrap().deciders
    };
    w.change(both());
    trash(&w.b, TrashKind::Crew, agents[1].id);
    assert_eq!(decide(), ["agent-a"]);
    // A window that hasn't heard of it still names that one.
    w.change(both());
    assert_eq!(decide(), ["agent-a"]);
    let unknown = PageAction::Deciders(vec!["agent-c".into()]);
    let s = &w.b.store;
    assert!(s.change_page(&owner_ctx(), w.page, &unknown).is_err());
    // Back in the crew, it decides again only once the owner says so.
    put_back(&w.b, TrashKind::Crew, agents[1].id);
    assert_eq!(decide(), ["agent-a"]);
    w.change(both());
    assert_eq!(decide(), ["agent-a", "agent-b"]);
}

#[test]
fn a_line_of_two_suggestions_stays_until_both_are_gone() {
    let w = World::new();
    w.access(false, true);
    let a = w.b.agent("agent-a", "one");
    let first = w.suggest(&a, "Ask who has it.", "Ask for a handoff.");
    let second = w.suggest(&a, "Last.", "The end.");
    let waiting = || {
        let page = w.b.store.inbox(InboxFilter::Suggested, None, 50).unwrap();
        let its = |line: &nonlinear_wire::InboxLine| line.page_suggested.as_ref().unwrap().waiting;
        page.lines.iter().map(its).collect::<Vec<_>>()
    };
    for (id, left) in [(second, vec![1]), (first, vec![])] {
        trash(&w.b, TrashKind::Note, id);
        empty(&w.b, &[(TrashKind::Note, &id)]);
        assert_eq!(waiting(), left);
    }
}

#[test]
fn the_page_with_the_newest_suggestion_stands_first_in_every_part() {
    let mut w = World::new();
    w.access(false, true);
    let a = w.b.agent("agent-a", "one");
    let old = w.page;
    w.suggest(&a, "Last.", "The end.");
    for name in ["Second", "Third"] {
        w.b.pass(1000);
        let new = NewPage {
            name: name.into(),
            text: BASE.into(),
            ..Default::default()
        };
        w.page = w.b.store.new_page(&owner_ctx(), &new).unwrap();
        w.access(false, true);
        w.suggest(&a, "Last.", "The end.");
    }
    w.b.pass(1000);
    w.page = old;
    w.suggest(&a, "Ask who has it.", "Ask for a handoff.");
    let mut names = Vec::new();
    let mut before = None;
    for total in [Some(3), None, None] {
        let part = w.b.store.inbox(InboxFilter::Suggested, before, 1).unwrap();
        assert_eq!(part.total, total);
        before = Some(part.lines[0].id);
        names.push(part.lines[0].page_suggested.clone().unwrap().name);
    }
    assert_eq!(names, ["How claims work", "Third", "Second"]);
}

/// Whoever answers has read certain words, and only those are decided.
#[test]
fn nothing_is_decided_about_words_that_nobody_has_read() {
    let w = World::new();
    w.access(false, true);
    let a = w.b.agent("agent-a", "one");
    let s = &w.b.store;
    let other = w.suggest(&a, "The notes stay.", "All notes stay.");
    let id = w.suggest(&a, "Last.", "The end.");
    let edit = |text: &str| Answer::Edit(vec![text.into()]);
    for answer in [Answer::Accept, Answer::Decline, edit("The owner's.")] {
        let read = w.seen(&[id], answer.clone(), None);
        let text = format!("Meanwhile, before {answer:?}.");
        let meanwhile = w.answer(&a.ctx(), &[id], edit(&text), None).unwrap();
        assert_eq!(meanwhile.done, [id]);
        let said = s.answer_suggestions(&owner_ctx(), &read).unwrap();
        assert!(said.done.is_empty(), "{answer:?}");
        let (stays, place) = (said.skipped[0].reason, &said.skipped[0].places[0]);
        assert_eq!(stays, Stays::Edited);
        assert_eq!(place.text.as_deref(), Some(text.as_str()));
        assert_eq!(w.text(), BASE);
        // A reply to the words before would stand below the new ones.
        let before = read.revisions[0].to_string();
        for read in [None, Some(before.as_str())] {
            assert!(
                s.answer_note(&owner_ctx(), id, "Yes.", false, read)
                    .is_err()
            );
        }
    }
    let now = w.revision(id).to_string();
    s.answer_note(&owner_ctx(), id, "Yes.", false, Some(&now))
        .unwrap();
    // No step, or the author would hear that something was decided.
    let all = w.all(&owner_ctx());
    assert_eq!(all.waiting[1].replies.last().unwrap().change_ref, None);

    // Of several only the others are decided, and nobody can leave out what they read.
    let both = w.seen(&[id, other], Answer::Accept, None);
    w.answer(&a.ctx(), &[id], edit("Once more."), None).unwrap();
    let blind = AnswerSuggestions {
        revisions: vec![],
        ..both.clone()
    };
    assert!(s.answer_suggestions(&owner_ctx(), &blind).is_err());
    let said = s.answer_suggestions(&owner_ctx(), &both).unwrap();
    assert_eq!((said.done, said.skipped.len()), (vec![other], 1));
}

/// The owner's window sends what it began from, and not which version that was. Whatever happened to
/// the page meanwhile, the page stays as it is and the words wait beside it.
#[test]
fn the_owner_can_suggest_from_whatever_their_window_showed() {
    let w = World::new();
    let a = w.b.agent("agent-a", "one");
    let suggest = |start: &str, text: &str| {
        let write = WritePage {
            page: w.page,
            text: text.into(),
            start: Some(start.into()),
            suggest: Some(true),
            why: Some("Clearer.".into()),
            ..Default::default()
        };
        match w.b.store.write_page(&owner_ctx(), &write).unwrap() {
            Wrote::Suggested { ids, .. } => ids,
            other => panic!("{other:?}"),
        }
    };
    // An agent writes at the same time, somewhere else and in the same place.
    let text = w.b.store.page(&a.ctx(), w.page, None).unwrap().text;
    w.write(&a.ctx(), &text.replace("Ask who has it.", "Ask first."), "")
        .unwrap();
    let now = w.text();
    let mine = BASE.replace("ends after", "expires after");
    let one = suggest(BASE, &mine);
    assert_eq!(one.len(), 1);
    assert_eq!(w.text(), now);
    let all = w.all(&owner_ctx());
    assert_eq!(
        (all.waiting.len(), all.waiting[0].author.as_str()),
        (1, "owner")
    );
    assert!(all.waiting[0].may_decide && all.waiting[0].changed.is_empty());
    let other = suggest(BASE, &BASE.replace("Ask who has it.", "Ask the owner."));
    let all = w.all(&owner_ctx());
    let both = all.waiting.iter().find(|one| one.id == other[0]).unwrap();
    assert_eq!(both.changed[0].text.as_deref(), Some("Ask the owner."));
    // Written on after the first one was sent: only what is new is another suggestion.
    let more = suggest(&mine, &mine.replace("Last.", "The end."));
    assert_eq!(w.all(&owner_ctx()).waiting.len(), 3);
    // A text that never was the page.
    let strange = BASE.replace("The notes stay.", "Notes stay for good.");
    let last = suggest(&strange, &strange.replace("Nobody else", "No one else"));
    assert_eq!((more.len(), last.len()), (1, 1));
    assert_eq!(w.text(), now);
    let versions = w.b.store.page_versions(&owner_ctx(), w.page).unwrap();
    assert_eq!(versions.len(), 2);
    w.answer(&owner_ctx(), &last, Answer::Accept, None).unwrap();
    assert!(w.text().contains("No one else") && w.text().contains("The notes stay."));
}

/// Each agent has its own rights, whoever asks and wherever the page lies, and nobody gets more by a move.
#[test]
fn single_agents_read_suggest_or_write_and_the_others_see_nothing() {
    let w = World::new();
    let s = &w.b.store;
    let [a, b, c, d] = ["a", "b", "c", "d"].map(|n| w.b.agent(&format!("agent-{n}"), n));
    let new = |parent| {
        let new = NewPage {
            name: "Inside".into(),
            text: BASE.into(),
            parent,
            ..Default::default()
        };
        s.new_page(&owner_ctx(), &new).unwrap()
    };
    let change = |page, action: PageAction| s.change_page(&owner_ctx(), page, &action);
    let access = |page| s.page(&owner_ctx(), page, None).unwrap().access.unwrap();
    let only_from = |from: String, all: &[(&str, PageAccess)]| PageAction::AccessFor {
        agents: (all.iter())
            .map(|(agent, access)| PageFor {
                agent: (*agent).into(),
                access: *access,
            })
            .collect(),
        from,
    };
    let only = |page, all: &[(&str, PageAccess)]| only_from(access(page), all);
    let child = new(Some(w.page));
    let some = only(
        w.page,
        &[
            ("agent-a", PageAccess::Read),
            ("agent-b", PageAccess::Suggest),
            ("agent-c", PageAccess::Write),
        ],
    );
    change(w.page, some).unwrap();
    let can = |agent: &Agent, page| match s.page(&agent.ctx(), page, None) {
        Err(CoreError::NotFound(_)) => "nothing",
        Err(other) => panic!("{other:?}"),
        Ok(view) => {
            // Nobody hears who else there is.
            assert!(view.only.is_empty() && !view.line.only_some && view.access.is_none());
            match (view.line.only_owner_writes, view.line.suggests) {
                (false, _) => "write",
                (true, true) => "suggest",
                (true, false) => "read",
            }
        }
    };
    let all = |page| [&a, &b, &c, &d].map(|agent| can(agent, page));
    assert_eq!(all(w.page), ["read", "suggest", "write", "nothing"]);
    // What lies in it is no way around that, and neither is a list or a search.
    assert_eq!(all(child), ["read", "suggest", "write", "nothing"]);
    assert_eq!(s.pages(&d.ctx(), None, "claim").unwrap().len(), 0);
    assert_eq!(s.pages(&a.ctx(), None, "claim").unwrap().len(), 2);
    let line = s.page(&owner_ctx(), w.page, None).unwrap();
    assert!(line.line.only_some && !line.line.private);
    assert_eq!(line.only.len(), 3);
    // The page inside says nothing of that itself, and the owner hears who can open it all the same.
    let inside = s.page(&owner_ctx(), child, None).unwrap();
    assert!(inside.line.only_some);
    assert_eq!(inside.only, line.only);
    // Only what somebody chose goes out with all the others.
    assert!(s.pages_for_export(&owner_ctx(), None).unwrap().is_empty());
    let chosen = s.pages_for_export(&owner_ctx(), Some(w.page)).unwrap();
    assert_eq!(chosen.len(), 2);

    // The same write is refused, waits beside the page, or is the page, by who sends it.
    let text = |to: &str| BASE.replace("Ask who has it.", to);
    assert!(matches!(
        w.write(&a.ctx(), &text("A."), ""),
        Err(CoreError::Forbidden(_))
    ));
    assert!(matches!(
        w.write(&d.ctx(), &text("D."), ""),
        Err(CoreError::NotFound(_))
    ));
    let Wrote::Suggested { ids, .. } = w.write(&b.ctx(), &text("B."), "Why").unwrap() else {
        panic!("It waits.");
    };
    assert_eq!(w.text(), BASE);
    // Who decides is chosen apart from that, and only among those who can do something here.
    let deciders = ["agent-a", "agent-b", "agent-c", "agent-d"].map(String::from);
    change(w.page, PageAction::Deciders(deciders.to_vec())).unwrap();
    let now = w.seen(&ids, Answer::Accept, None);
    assert!(matches!(
        s.answer_suggestions(&a.ctx(), &now),
        Err(CoreError::Forbidden(_))
    ));
    assert!(matches!(
        s.answer_suggestions(&b.ctx(), &now),
        Err(CoreError::Forbidden(_))
    ));
    assert!(matches!(
        s.answer_suggestions(&d.ctx(), &now),
        Err(CoreError::NotFound(_))
    ));
    assert_eq!(s.answer_suggestions(&c.ctx(), &now).unwrap().done, ids);
    assert!(w.text().contains("B."));

    // Out of there it would suddenly have its own rights, and those are for everybody.
    let moved = s.move_page(&owner_ctx(), child, None, None).unwrap();
    assert_eq!(all(child), ["read", "suggest", "write", "nothing"]);
    s.undo(&owner_ctx(), moved[0], None).unwrap();
    assert_eq!(all(child), ["read", "suggest", "write", "nothing"]);
    // A page that only one sees goes into another and out again.
    let own = new(None);
    change(own, only(own, &[("agent-d", PageAccess::Write)])).unwrap();
    s.move_page(&owner_ctx(), own, Some(w.page), None).unwrap();
    assert_eq!(all(own), ["nothing"; 4]);
    s.move_page(&owner_ctx(), own, None, None).unwrap();
    assert_eq!(all(own), ["nothing"; 4]);
    // More than what it lies in gives, or nobody at all.
    assert!(change(child, only(child, &[("agent-a", PageAccess::Write)])).is_err());
    assert!(change(child, only(child, &[])).is_err());

    let copy = s.duplicate_page(&owner_ctx(), w.page).unwrap();
    assert_eq!(all(copy), ["read", "suggest", "write", "nothing"]);
    // Whoever is retired loses it, and with the last one the page isn't for everybody.
    change(copy, only(copy, &[("agent-a", PageAccess::Read)])).unwrap();
    trash(&w.b, TrashKind::Crew, a.id);
    assert_eq!([&b, &c, &d].map(|agent| can(agent, copy)), ["nothing"; 3]);
    assert!(s.page(&owner_ctx(), copy, None).unwrap().line.private);
    w.access(true, false);
    assert_eq!([&b, &c, &d].map(|agent| can(agent, w.page)), ["write"; 3]);

    // What a window sends that was behind gives nobody more than they have now, in any order.
    let read = PageAccess::Read;
    change(
        w.page,
        only(w.page, &[("agent-b", read), ("agent-c", read)]),
    )
    .unwrap();
    let old = access(w.page);
    change(w.page, only(w.page, &[("agent-c", read)])).unwrap();
    let all_read = PageAction::Access {
        private: false,
        only_owner_writes: true,
        suggests: false,
        from: Some(old.clone()),
    };
    let late = only_from(
        old.clone(),
        &[("agent-b", read), ("agent-c", read), ("agent-d", read)],
    );
    assert!(change(w.page, late).is_err() && change(w.page, all_read).is_err());
    assert_eq!(
        [&b, &c, &d].map(|agent| can(agent, w.page)),
        ["nothing", "read", "nothing"]
    );
    // To take access away it is never too late.
    let hide = PageAction::Access {
        private: true,
        only_owner_writes: true,
        suggests: false,
        from: Some(old),
    };
    change(w.page, hide).unwrap();
    assert_eq!(can(&c, w.page), "nothing");

    // One can read what this page lies in, and another one this page. So nobody can open it.
    change(
        w.page,
        only(w.page, &[("agent-b", read), ("agent-c", read)]),
    )
    .unwrap();
    let inner = new(Some(w.page));
    change(inner, only(inner, &[("agent-b", read)])).unwrap();
    change(w.page, only(w.page, &[("agent-c", read)])).unwrap();
    let line = s.page(&owner_ctx(), inner, None).unwrap().line;
    assert!(line.private && !line.only_some);
}

/// Whoever gets access to the project later finds the limits that were there before the move.
#[test]
fn a_moved_page_keeps_its_limits_for_agents_that_come_later() {
    let w = World::new();
    let s = &w.b.store;
    w.b.agent("agent-a", "one");
    let inside = NewPage {
        name: "Inside".into(),
        text: BASE.into(),
        parent: Some(w.page),
        ..Default::default()
    };
    let child = s.new_page(&owner_ctx(), &inside).unwrap();
    w.change(PageAction::AccessFor {
        agents: vec![PageFor {
            agent: "agent-a".into(),
            access: PageAccess::Write,
        }],
        from: "write".into(),
    });
    s.move_page(&owner_ctx(), child, None, None).unwrap();
    // As with one of another team: nobody who was there at the move could see less than now.
    let late = w.b.agent("agent-b", "two");
    assert!(matches!(
        s.page(&late.ctx(), child, None),
        Err(CoreError::NotFound(_))
    ));
    let view = s.page(&owner_ctx(), child, None).unwrap();
    assert_eq!((view.line.only_some, view.only.len()), (true, 1));
}
