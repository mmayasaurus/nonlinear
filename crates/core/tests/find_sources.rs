//! What goes into a search is decided before words are counted.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::bin::{attach, code_note, put_back, trash};
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{Actor, Ctx, TrashKind};
use nonlinear_wire::{AiProgram, ChatPlace, Checked, FindHit, How, NewChat, NewPage, PageAction};

fn hits(b: &Bench, ctx: &Ctx, words: &str) -> Vec<FindHit> {
    b.store.find(ctx, words, 0, How::Words, true).unwrap().hits
}

#[test]
fn a_private_parent_takes_its_pages_and_files_out_of_every_count() {
    let b = Bench::quick();
    let s = &b.store;
    let agent = b.agent("agent-a", "one").ctx();
    let answer =
        || serde_json::to_value(s.find(&agent, "receipts", 0, How::Words, true).unwrap()).unwrap();
    b.issue("Receipts");
    s.learn(&owner_ctx(), "decision", "Keep receipts.", None, None)
        .unwrap();
    let before = answer();
    let parent = s
        .new_page(
            &owner_ctx(),
            &NewPage {
                name: "Orders".into(),
                private: true,
                ..Default::default()
            },
        )
        .unwrap();
    let page = s
        .new_page(
            &owner_ctx(),
            &NewPage {
                parent: Some(parent),
                name: "Copies".into(),
                text: "# Returns\n\nReceipts in duplicate.\n\n# Exchanges\n\nKeep the original."
                    .into(),
                ..Default::default()
            },
        )
        .unwrap();
    s.check_page(&owner_ctx(), page, Some("2000-01-01"), "")
        .unwrap();
    let (sha, _) = s.save_blob(&owner_ctx(), &b"Receipts,amount"[..]).unwrap();
    let file = s
        .attach_to_page(&owner_ctx(), page, "totals.csv", &sha, None, None)
        .unwrap();
    let (sha, _) = s.save_blob(&owner_ctx(), &b"%PDF-content"[..]).unwrap();
    let pdf = s
        .attach_to_page(&owner_ctx(), page, "copy.pdf", &sha, None, None)
        .unwrap();
    assert_eq!(answer(), before);
    // The reader gets the attachment, never the name or a path to open.
    use std::sync::atomic::{AtomicUsize, Ordering};
    static READS: AtomicUsize = AtomicUsize::new(0);
    s.use_pdf_reader(|file, _| {
        READS.fetch_add(1, Ordering::Relaxed);
        assert_eq!(std::io::read_to_string(file).unwrap(), "%PDF-content");
        Some(Some("Machinery receipts".into()))
    });
    let access = |private| {
        s.change_page(
            &owner_ctx(),
            parent,
            &PageAction::Access {
                private,
                only_owner_writes: false,
                suggests: false,
                from: None,
            },
        )
        .unwrap()
    };
    access(false);
    assert_eq!(hits(&b, &agent, "copies").len(), 1);
    let visible = hits(&b, &agent, "receipts");
    let section = visible.iter().find(|v| v.hit.kind == "page").unwrap();
    assert_eq!(section.at.id, page);
    assert_eq!(section.at.version, 1);
    assert!(matches!(&section.checked, Some(Checked::Due(day)) if day == "2000-01-01"));
    let found = visible
        .iter()
        .find(|v| v.hit.file == Some(file.id))
        .unwrap();
    assert_eq!(found.hit.id, page.to_string());
    assert_eq!(found.hit.place, "page_file");
    let until = std::time::Instant::now() + std::time::Duration::from_secs(3);
    while s
        .find(&agent, "machinery", 0, How::Words, false)
        .unwrap()
        .reading_pdfs
        == Some(true)
    {
        assert!(std::time::Instant::now() < until);
        std::thread::sleep(std::time::Duration::from_millis(10));
    }
    assert_eq!(hits(&b, &agent, "machinery")[0].hit.file, Some(pdf.id));
    assert_eq!(READS.load(Ordering::Relaxed), 1);
    access(true);
    assert!(hits(&b, &agent, "machinery").is_empty());
    assert_eq!(answer(), before);
    assert_eq!(hits(&b, &owner_ctx(), "amount")[0].hit.file, Some(file.id));
}

#[test]
fn a_file_and_a_note_keep_their_own_numbers_and_follow_the_issue_into_trash() {
    let b = Bench::quick();
    let agent = b.agent("agent-a", "one");
    let mut new = common::new_issue("Reconcile the ledger");
    new.description = "Confirm totals".into();
    new.done_means.push("Verify subtotals".into());
    let id = common::create(&b, new);
    b.store
        .save_field(
            &owner_ctx(),
            nonlinear_wire::OwnField {
                id: 0,
                revision: 0,
                team: Some("TST".into()),
                name: "Period".into(),
                kind: nonlinear_wire::FieldKind::Text,
                choices: vec![],
                position: 1,
                agents_may_set: true,
            },
        )
        .unwrap();
    b.store
        .set_field(&owner_ctx(), &id, "Period", Some("quarterly"))
        .unwrap();
    let comment = b
        .store
        .comment_from(&agent.ctx(), &id, "Discrepancy", true)
        .unwrap();
    let note = code_note(&b, &id, "rounding");
    let file = attach(&b, &owner_ctx(), &id, "BalanceSheet.md", b"oldest");
    let found = |words: &str| hits(&b, &agent.ctx(), words);
    assert_eq!(found("ledger")[0].hit.place, "title");
    assert_eq!(found("ledger confirm")[0].hit.place, "description");
    assert_eq!(found("confirm")[0].hit.place, "description");
    assert_eq!(found("subtotals")[0].hit.place, "done_means");
    assert_eq!(found("quarterly")[0].hit.id, id);
    b.store
        .set_field(&owner_ctx(), &id, "Period", Some("monthly"))
        .unwrap();
    assert!(found("quarterly").is_empty());
    assert_eq!(found("monthly")[0].hit.id, id);
    let quote = &found("discrepancy")[0].hit;
    assert!(quote.outside);
    assert_eq!(quote.authors, ["agent-a"]);
    assert_eq!(quote.comment, Some(comment));
    assert_eq!(found("rounding")[0].at.id, note);
    assert_eq!(found("sheet")[0].hit.file, Some(file));
    let binary = attach(&b, &owner_ctx(), &id, "picture.bin", b"opaque\0payload");
    assert!(found("opaque").is_empty());
    assert_eq!(found("picture")[0].hit.file, Some(binary));
    assert_eq!(
        attach(&b, &owner_ctx(), &id, "BalanceSheet.md", b"newest"),
        file
    );
    assert!(found("oldest").is_empty());
    let version = &found("newest")[0];
    assert_eq!(version.hit.id, id);
    assert_eq!(version.at.version, 2);
    let unknown = Ctx {
        actor: Actor::ReadOnly,
        session: None,
        request_id: None,
    };
    assert!(hits(&b, &unknown, "ledger").is_empty());
    trash(&b, TrashKind::Issue, &id);
    for words in ["discrepancy", "rounding", "subtotals", "newest"] {
        assert!(found(words).is_empty(), "{words}");
    }
    put_back(&b, TrashKind::Issue, &id);
    assert_eq!(found("newest")[0].hit.file, Some(file));
}

#[test]
fn a_later_criterion_has_its_own_destination() {
    let b = Bench::quick();
    let mut new = common::new_issue("Balance");
    new.done_means = vec!["Check the figures".into(), "Publish the statement".into()];
    let id = common::create(&b, new);
    let line = b
        .store
        .view_issue_for(&owner_ctx(), &id)
        .unwrap()
        .done_means[1]
        .id;
    let hit = &hits(&b, &owner_ctx(), "statement")[0];
    assert_eq!(hit.hit.place, "done_means");
    assert_eq!(serde_json::to_value(hit).unwrap()["at"]["line"], line);
}

#[test]
fn a_pdf_keeps_the_page_of_the_words_even_after_an_empty_page() {
    let b = Bench::quick();
    let id = b.issue("Reports");
    attach(&b, &owner_ctx(), &id, "report.pdf", b"%PDF-report");
    b.store
        .use_pdf_reader(|_, _| Some(Some("Overview\x0c\x0cAppendix".into())));
    let until = std::time::Instant::now() + std::time::Duration::from_secs(3);
    loop {
        if let Some(hit) = hits(&b, &owner_ctx(), "appendix").first() {
            assert_eq!(serde_json::to_value(hit).unwrap()["at"]["pdf_page"], 3);
            assert_eq!(hit.hit.snippet, "Appendix");
            break;
        }
        assert!(std::time::Instant::now() < until);
        std::thread::sleep(std::time::Duration::from_millis(10));
    }
}

#[test]
fn a_slow_pdf_does_not_hold_up_unrelated_words() {
    use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
    use std::time::{Duration, Instant};
    static RELEASE: AtomicBool = AtomicBool::new(false);
    static READS: AtomicUsize = AtomicUsize::new(0);
    let b = Bench::quick();
    let id = b.issue("Reports");
    b.issue("Invoices");
    attach(&b, &owner_ctx(), &id, "report.pdf", b"%PDF-report");
    b.store.use_pdf_reader(|_, stop| {
        READS.fetch_add(1, Ordering::SeqCst);
        let until = Instant::now() + Duration::from_secs(2);
        while !RELEASE.load(Ordering::SeqCst)
            && !stop.load(Ordering::Acquire)
            && Instant::now() < until
        {
            std::thread::sleep(Duration::from_millis(5));
        }
        None
    });
    let start = Instant::now();
    let found = hits(&b, &owner_ctx(), "invoices");
    RELEASE.store(true, Ordering::SeqCst);
    assert!(start.elapsed() < Duration::from_secs(1));
    assert_eq!(found.len(), 1);
    let until = Instant::now() + Duration::from_secs(2);
    while READS.load(Ordering::SeqCst) == 0 && Instant::now() < until {
        std::thread::sleep(Duration::from_millis(5));
    }
    for _ in 0..3 {
        assert_eq!(hits(&b, &owner_ctx(), "invoices").len(), 1);
    }
    assert_eq!(READS.load(Ordering::SeqCst), 1);
}

#[test]
fn only_an_owner_asking_for_chats_finds_the_message() {
    let b = Bench::quick();
    let agent = b.agent("agent-a", "one");
    let s = &b.store;
    let chat = s
        .chat_new(
            &owner_ctx(),
            &NewChat {
                place: ChatPlace::Account {
                    program: AiProgram::Codex,
                    account: None,
                },
                model: "model-a".into(),
            },
        )
        .unwrap();
    let words = "unpublished";
    let said = s.chat_say(&owner_ctx(), chat, words, &[]).unwrap();
    let private = hits(&b, &owner_ctx(), words);
    assert_eq!(private.len(), 1);
    assert_eq!(private[0].hit.id, chat.to_string());
    assert_eq!(private[0].at.id, said);
    assert!(hits(&b, &agent.ctx(), words).is_empty());
    assert!(
        s.find(&owner_ctx(), words, 0, How::Words, false)
            .unwrap()
            .hits
            .is_empty()
    );
    trash(&b, TrashKind::Chat, chat);
    assert!(hits(&b, &owner_ctx(), words).is_empty());

    let copy = nonlinear_wire::OldTalk {
        source: nonlinear_wire::BroughtFrom::File,
        their_id: "one".into(),
        name: "Imported".into(),
        begun: None,
        said: vec![nonlinear_wire::OldLine {
            owner: true,
            words: words.into(),
            at: None,
        }],
    };
    let id = s
        .bring_in(&owner_ctx(), "one", &[0], false, [Ok(copy)])
        .unwrap()
        .added[0];
    let private = hits(&b, &owner_ctx(), words);
    assert_eq!(private[0].hit.id, id.to_string());
    assert!(hits(&b, &agent.ctx(), words).is_empty());
    assert!(
        s.find(&owner_ctx(), words, 0, How::Words, false)
            .unwrap()
            .hits
            .is_empty()
    );
    assert!(private[0].hit.outside);
}

#[test]
fn meaning_is_only_for_the_visible_version_and_exact_words_still_come_first() {
    use nonlinear_core::find::{Meaning, Numbers, Search, WIDTH};
    use nonlinear_wire::{FindWhy, WritePage};
    use std::sync::Arc;

    let b = Bench::quick();
    let s = &b.store;
    let agent = b.agent("agent-a", "one").ctx();
    let base = "We give money back.\n\nAllow seven days for the transfer.";
    let page = s
        .new_page(
            &owner_ctx(),
            &NewPage {
                name: "Receipts".into(),
                text: base.into(),
                ..Default::default()
            },
        )
        .unwrap();
    s.set_pref(&owner_ctx(), "finding.meaning", true.into())
        .unwrap();
    let question = Numbers::average(&[vec![1.0; WIDTH], vec![0.5; WIDTH]]).unwrap();
    let prepared = s
        .finding_work(300)
        .unwrap()
        .into_iter()
        .map(|item| item.passage)
        .filter(|p| p.at.kind == nonlinear_core::find::Kind::Page && p.at.id == page)
        .map(|p| (p.at, (p.print, Arc::new(question.clone()))))
        .collect();
    let meaning = Meaning {
        question,
        prepared: Arc::new(prepared),
        progress: Default::default(),
    };
    let find = |how| {
        s.find_with(
            &agent,
            Search {
                words: "refunds",
                how,
                private: false,
                limit: None,
                expand: false,
                meaning: Ok(&meaning),
            },
        )
        .unwrap()
    };
    assert!(find(How::Words).hits.is_empty());
    assert_eq!(find(How::Best).hits[0].why, FindWhy::Meaning);
    let both = s
        .find_with(
            &agent,
            Search {
                words: "money",
                how: How::Best,
                private: false,
                limit: None,
                expand: false,
                meaning: Ok(&meaning),
            },
        )
        .unwrap();
    assert_eq!(both.hits[0].why, FindWhy::Both);
    assert_eq!(both.hits[0].at.to as usize, base.len());
    assert!(both.hits[0].hit.snippet.contains("transfer"));
    b.issue("Refunds");
    let found = find(How::Best);
    assert_eq!(found.hits[0].hit.kind, "issue");
    assert_eq!(found.hits[1].at.id, page);
    assert!(found.progress.is_none());
    let access = |private| {
        s.change_page(
            &owner_ctx(),
            page,
            &PageAction::Access {
                private,
                only_owner_writes: false,
                suggests: false,
                from: None,
            },
        )
        .unwrap()
    };
    access(true);
    assert_eq!(find(How::Best).hits.len(), 1);
    access(false);
    s.write_page(
        &owner_ctx(),
        &WritePage {
            page,
            start: Some(base.into()),
            text: "Exchanges only.".into(),
            ..Default::default()
        },
    )
    .unwrap();
    assert_eq!(hits(&b, &agent, "exchanges")[0].at.version, 2);
    assert_eq!(find(How::Best).hits.len(), 1);
}

#[test]
fn a_restart_keeps_finished_passages_and_emptying_rejects_a_late_batch() {
    use nonlinear_core::find::{Numbers, WIDTH};
    use std::os::unix::fs::MetadataExt;
    use std::sync::{Arc, atomic::AtomicBool};

    let b = Bench::new();
    let s = &b.store;
    let stop = AtomicBool::new(false);
    let page = |name: &str| {
        s.new_page(
            &owner_ctx(),
            &NewPage {
                name: name.into(),
                text: "A marker only the page has.".into(),
                ..Default::default()
            },
        )
        .unwrap()
    };
    let first = page("First");
    page("Second");
    let round = s.finding_round();
    let work = s.finding_work(300).unwrap();
    assert!(
        s.prepared_passages(&round, &work, None, false, &stop)
            .unwrap()
            .is_empty()
    );
    let batch: Vec<_> = work
        .iter()
        .map(|w| {
            let w = &w.passage;
            let marker = if w.at.id == first { 112 } else { 71 };
            (w.at, w.print, Arc::new(Numbers([marker; WIDTH])))
        })
        .collect();
    let probe = Numbers([22; WIDTH]);
    assert!(s.same_reader(&round, &probe, &stop).unwrap());
    assert!(s.keep_passages(&round, &batch, &stop).unwrap());
    let next = s.finding_round();
    let path = s.dir().join("finding.db");
    assert_eq!(path.metadata().unwrap().mode() & 0o777, 0o600);
    assert_eq!(
        s.prepared_passages(&next, &work, None, false, &stop)
            .unwrap()
            .len(),
        2
    );
    trash(&b, TrashKind::Page, first);
    common::bin::empty(&b, &[(TrashKind::Page, &first)]);
    assert!(!s.keep_passages(&next, &batch, &stop).unwrap());
    let bytes = std::fs::read(path).unwrap();
    assert!(!bytes.windows(128).any(|w| w == [112; 128]));
    assert!(bytes.windows(128).any(|w| w == [71; 128]));
    assert!(!bytes.windows(8).any(|w| w == b"A marker"));
    let next = s.finding_round();
    let work = s.finding_work(300).unwrap();
    assert_eq!(
        s.prepared_passages(&next, &work, None, false, &stop)
            .unwrap()
            .len(),
        1
    );
    assert!(s.same_reader(&next, &probe, &stop).unwrap());
    assert!(!s.same_reader(&next, &Numbers([33; WIDTH]), &stop).unwrap());
    assert!(
        s.prepared_passages(&next, &work, None, false, &stop)
            .unwrap()
            .is_empty()
    );
    let kept = batch.iter().find(|(at, _, _)| at.id != first).unwrap();
    assert!(
        s.keep_passages(&next, std::slice::from_ref(kept), &stop)
            .unwrap()
    );
    assert!(
        s.prepared_passages(&next, &work, Some(4), false, &stop)
            .unwrap()
            .is_empty()
    );
}

/// Time the whole words path, including permissions, ranking and the excerpts.
/// Run alone, in release mode on a quiet Mac. The first search builds the index.
#[test]
#[ignore = "measure 50,000 passages on a quiet Mac in a release build"]
fn ten_searches_a_second_with_50000_passages() {
    use std::fmt::Write;
    use std::time::{Duration, Instant};

    let b = Bench::quick();
    let owner = owner_ctx();
    let agent = b.agent("agent-a", "one").ctx();
    for page in 0..500 {
        let mut body = String::new();
        for part in 0..100 {
            let n = page * 100 + part;
            writeln!(
                body,
                "## Package {n}\n\nCheck the contents against receipt{n} before putting the box on shelf{part}. Keep the original paperwork for returns.\n"
            )
            .unwrap();
        }
        b.store
            .new_page(
                &owner_ctx(),
                &NewPage {
                    name: format!("Delivery {page}"),
                    private: page % 2 == 0,
                    text: body,
                    ..Default::default()
                },
            )
            .unwrap();
    }
    let measure = |who: &Ctx, words: &str| {
        let start = Instant::now();
        let found = b.store.find(who, words, 200, How::Words, true).unwrap();
        let elapsed = start.elapsed();
        assert!(!found.hits.is_empty(), "{words}");
        println!("{words}: {elapsed:?}");
        elapsed
    };
    measure(&owner, "receipt0");
    let mut slowest = Duration::ZERO;
    for (i, words) in [
        "receipt100",
        "shelf45",
        "delivery 7",
        "receipt31281 shelf81",
        "shelf14 returns",
        "receipt30912",
        "package 1334",
        "receipt1234",
        "shelf11",
        "receipt49999",
    ]
    .into_iter()
    .enumerate()
    {
        slowest = slowest.max(measure(if i % 2 == 0 { &agent } else { &owner }, words));
    }
    assert!(slowest <= Duration::from_millis(100), "{slowest:?}");
}

#[test]
#[ignore = "time the vector comparison alone on a quiet Mac in a release build"]
fn compare_two_hundred_thousand_passages() {
    use nonlinear_core::find::Numbers;
    use std::time::{Duration, Instant};

    // Separate rows of signed bytes, without a model or a library of private texts.
    let rows: Vec<_> = (0u32..200_000)
        .map(|n| {
            Numbers(std::array::from_fn(|j| {
                let seed = n.wrapping_mul(31).wrapping_add(j as u32);
                (seed.rotate_right((j % 17) as u32) as u8).cast_signed()
            }))
        })
        .collect();
    let question = &rows[12_345];
    let start = Instant::now();
    let scores: Vec<_> = rows.iter().map(|row| question.likeness(row)).collect();
    let elapsed = start.elapsed();
    println!("{} comparisons in {elapsed:?}", scores.len());
    assert!(scores.iter().all(|score| score.is_finite()));
    assert!((scores[12_345] - 1.0).abs() < 0.00001);
    assert!(elapsed <= Duration::from_millis(50), "{elapsed:?}");
}
