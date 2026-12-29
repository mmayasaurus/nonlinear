//! Where words are found, and which hits get a place in each list.
#![allow(clippy::unwrap_used, clippy::print_stdout)]

use std::time::{Duration, Instant};

use nonlinear_core::find::{
    Counted, Found, Kind, Passage, Ref, Size, Why, WordHit, by_words, for_numbers, join, passages,
};
use rand::{RngExt, SeedableRng, rngs::StdRng};
use sha2::{Digest, Sha256};

#[path = "../src/pages/samples.rs"]
mod samples;

fn cut(text: &str, words: usize) -> Vec<Passage> {
    passages(Kind::Page, 4, 2, "Book", text, words)
}

fn whole(text: &str, words: usize) {
    if text.trim().is_empty() {
        assert!(cut(text, words).is_empty());
        return;
    }
    let mut end = 0;
    for p in cut(text, words) {
        assert_eq!(p.at.from as usize, end);
        end = p.at.to as usize;
        assert!(!p.text.trim().is_empty());
        assert_eq!(p.text, text[p.at.from as usize..end]);
        let mut hash = Sha256::new();
        hash.update(Sha256::digest("Book"));
        for title in p.heading.iter() {
            hash.update(Sha256::digest(title.as_bytes()));
        }
        hash.update(Sha256::digest(&p.text));
        assert_eq!(p.print[..], hash.finalize()[..]);
    }
    assert_eq!(end, text.len());
}

#[test]
fn a_passage_ends_at_a_heading() {
    let text = "Start\n\n# One\ntext\n## Two ###\nmore\n# Three\nend";
    let p = cut(text, 300);
    assert_eq!(p.len(), 4);
    assert_eq!(p[0].text, "Start\n\n");
    assert_eq!(p[2].heading.as_ref(), ["One".into(), "Two".into()]);
    assert_eq!(p[3].heading.as_ref(), ["Three".into()]);
    assert_eq!(
        cut("Name\n====\n\nbody", 300)[0].heading.as_ref(),
        ["Name".into()]
    );
    let table = "| a | b |\n|---|---|\n| one two three | four five |\n";
    let code = "```\none two three\n# not a heading\n```\n";
    let p = cut(&format!("{table}\n{code}"), 2);
    for part in ["| one two three | four five |", code] {
        assert!(p.iter().any(|p| p.text.contains(part)));
    }
    assert!(p.iter().all(|p| p.heading.is_empty()));
}

#[test]
fn a_paragraph_stays_whole_up_to_300_words() {
    let full = "one ".repeat(300);
    let p = cut(&format!("before\n\n{full}\n\nafter"), 300);
    assert_eq!(p.len(), 3);
    assert_eq!(p[1].text.trim(), full.trim());
    let p = cut("One two. Three four five. Six.", 4);
    assert_eq!(
        p.iter().map(|p| p.text.trim()).collect::<Vec<_>>(),
        ["One two.", "Three four five. Six."]
    );
    let p = cut(&"one ".repeat(1_000), 300);
    assert_eq!(p.len(), 4);
    assert_eq!(p[3].text.split_whitespace().count(), 100);
    let p = cut(&"文字".repeat(1_000), 300);
    assert_eq!(p.len(), 4);
    assert_eq!(p[0].text.chars().count(), 600);
    assert_eq!(cut("一二。三四五六。", 2)[0].text, "一二。");
}

#[test]
fn all_passages_together_are_the_text() {
    let mut dice = StdRng::seed_from_u64(42);
    for &text in samples::SAMPLES {
        whole(text, 3);
    }
    for _ in 0..1_000 {
        let mut text = String::new();
        for _ in 0..dice.random_range(1..15) {
            let sample = samples::SAMPLES[dice.random_range(0..samples::SAMPLES.len())];
            text.extend(sample.chars().take(dice.random_range(0..100)));
        }
        whole(&text, dice.random_range(0..20));
    }
}

#[test]
fn one_changed_word_changes_one_passage() {
    let text = "one two\n\nthree four\n\nfive six";
    let old = cut(text, 2);
    let new = cut(&text.replace("four", "sixteen"), 2);
    assert_eq!(old.len(), 3);
    assert_eq!(old[0].print, new[0].print);
    assert_ne!(old[1].print, new[1].print);
    assert_eq!(old[2].print, new[2].print);
}

#[test]
fn another_name_or_heading_changes_what_stands_below_it() {
    let text = "# First\ntext\n\nmore\n# Last\nend";
    let a = cut(text, 1);
    let b = cut(&text.replace("First", "Other"), 1);
    let c = passages(Kind::Page, 4, 2, "Other", text, 1);
    assert_eq!(a.len(), 3);
    assert_ne!(a[1].print, b[1].print);
    assert_eq!(a[2].print, b[2].print);
    assert!(a.iter().zip(c).all(|(a, c)| a.print != c.print));
    assert_eq!(
        for_numbers("Book", &a[1]),
        "title: Book First | text: more\n"
    );
}

#[test]
fn two_equal_paragraphs_are_two_places() {
    let p = cut("same\n\nsame\n\n", 1);
    assert_eq!(p.len(), 2);
    assert_ne!(p[0].at, p[1].at);
    assert_eq!(p[0].print, p[1].print);
}

#[test]
fn a_place_of_an_old_version_says_so() {
    let a = cut("text", 1);
    let b = passages(Kind::Page, 4, 3, "Book", "text", 1);
    assert_eq!(a[0].at.version, 2);
    assert_eq!(
        b[0].at,
        Ref {
            version: 3,
            ..a[0].at
        }
    );
    assert_eq!(a[0].print, b[0].print);
}

fn place(id: i64) -> Ref {
    Ref {
        kind: Kind::Page,
        id,
        version: 1,
        from: 0,
        to: 8,
    }
}

fn row(id: i64, times: &[u32]) -> Counted {
    Counted {
        at: place(id),
        length: 10,
        times: times.to_vec(),
        meaning_ready: false,
    }
}

fn hit(id: i64, all: bool, meaning_ready: bool) -> WordHit {
    WordHit {
        at: place(id),
        all,
        meaning_ready,
    }
}

#[test]
fn any_word_is_enough_only_at_or_above_the_share() {
    // With 373 passages, a word in 113 and another in 152, the first
    // one's share rounds to exactly 0.69. Vary only the other word.
    let ask = "Rare rare, usual";
    let mut seen = (0..373)
        .map(|id| {
            row(
                id,
                &[u32::from(id < 113), u32::from((113..264).contains(&id))],
            )
        })
        .collect::<Vec<_>>();
    assert!(by_words(ask, &seen, 0.69).is_empty());
    assert_eq!(by_words(ask, &seen, 0.68).len(), 113);
    seen[264].times[1] = 1;
    let visible = by_words(ask, &seen, 0.69);
    assert_eq!(visible.len(), 113);
    // One hidden row without either word would take all 113 below the share.
    seen.push(row(373, &[0, 0]));
    assert!(by_words(ask, &seen, 0.69).is_empty());
    assert_eq!(by_words(ask, &seen[..373], 0.69), visible);
    seen.pop();
    assert!(by_words(ask, &seen, 0.690001).is_empty());
    seen[265].times[1] = 1;
    assert_eq!(by_words(ask, &seen, 0.690001).len(), 113);
    assert_eq!(by_words(ask, &seen, 0.0).len(), 266);
    assert!(by_words("?! \u{301}", &seen, 0.0).is_empty());
    assert!(by_words(ask, &[], 0.0).is_empty());
    // Some combining marks are also alphabetic. Alone they still form no word.
    assert!(by_words("\u{345}", &seen, 0.0).is_empty());
}

#[test]
fn a_typed_phrase_and_its_separate_words_are_different_votes() {
    // The third count is for the whole typed piece. It must be together, in order.
    let seen = [row(1, &[1, 1, 0]), row(2, &[1, 1, 1])];
    let hits = by_words("two-part", &seen, 1.0);
    assert_eq!(hits, [hit(1, false, false), hit(2, true, false)]);
}

#[test]
fn all_the_typed_words_can_fit_before_the_last_separate_word() {
    // The old search takes the first 32 words of the phrase. The separate
    // words are just "one" and "two", since repeats count once.
    let asked = format!("{}two", "one-".repeat(32));
    let seen = [row(1, &[32, 0, 1])];
    assert_eq!(by_words(&asked, &seen, 1.0), [hit(1, true, false)]);
}

#[test]
fn empty_passages_count_in_the_average_length() {
    let mut seen = (0..10).map(|id| row(id, &[0])).collect::<Vec<_>>();
    for r in &mut seen {
        r.length = 0;
    }
    seen[1].length = 5;
    seen[1].times[0] = 4;
    seen[2].length = 1;
    seen[2].times[0] = 1;
    assert_eq!(by_words("one", &seen, 0.69)[0].at, place(2));
}

#[test]
fn a_sentence_stop_stays_with_the_words_before_it() {
    let p = cut("一二三四。五六七八。", 2);
    assert_eq!(
        p.iter().map(|p| p.text.as_str()).collect::<Vec<_>>(),
        ["一二三四。", "五六七八。"]
    );
}

#[test]
fn the_order_by_words_knows_only_what_was_given() {
    let mut seen = vec![row(1, &[1, 0]), row(2, &[0, 2]), row(3, &[0, 5])];
    seen.extend((4..=12).map(|id| row(id, &[0, 0])));
    let order = |seen: &[Counted]| {
        by_words("first second", seen, 0.0)
            .into_iter()
            .map(|h| h.at.id)
            .collect::<Vec<_>>()
    };
    // One in a title counts five times. Two more rows can turn the order around.
    let before = order(&seen);
    assert_eq!(before, [3, 1, 2]);
    seen.extend([row(13, &[0, 1]), row(14, &[0, 1])]);
    assert_eq!(order(&seen)[0], 1);
    assert_eq!(order(&seen[..12]), before);
    seen[2].length = 500;
    assert_eq!(order(&seen[..12])[0], 1);
}

fn list(words: &[WordHit], meaning: &[(Ref, f32)], depth: Size) -> Vec<(i64, Why)> {
    join(&[], words, meaning, 0.696330, depth, 60)
        .into_iter()
        .map(|f| (f.at.id, f.why))
        .collect()
}

#[test]
fn all_words_stay_even_below_both_limits() {
    for ready in [false, true] {
        let mut row = row(2, &[1, 1]);
        row.meaning_ready = ready;
        let words = by_words("first second", &[row], 1.0);
        assert_eq!(words, [hit(2, true, ready)]);
        assert_eq!(
            list(&words, &[(place(2), 0.2)], Size::First(0)),
            [(2, Why::Words)]
        );
        assert_eq!(
            join(&[place(2)], &words, &[], 1.0, Size::All, 60),
            [Found {
                at: place(2),
                why: Why::Words
            }]
        );
    }
}

#[test]
fn a_partial_hit_survives_getting_numbers() {
    for ready in [false, true] {
        assert_eq!(
            list(&[hit(638, false, ready)], &[(place(638), 0.674)], Size::All),
            [(638, Why::SomeWords)]
        );
    }
}

#[test]
fn a_partial_hit_can_move_up_by_meaning() {
    let words = [hit(1, false, true), hit(2, true, true), hit(3, false, true)];
    let meaning = [(place(4), 0.8), (place(1), 0.696330)];
    let all = list(&words, &meaning, Size::All);
    assert_eq!(
        all,
        [
            (2, Why::Words),
            (4, Why::Meaning),
            (1, Why::Meaning),
            (3, Why::SomeWords)
        ]
    );
    let shallow = list(&words, &meaning, Size::First(1));
    assert_eq!(&shallow[..2], &all[..2]);
    assert_eq!(&shallow[2..], [(1, Why::SomeWords), (3, Why::SomeWords)]);
    // The caller takes a page only after joining. The promoted hit never comes back.
    let mut pages = all.chunks(3);
    assert_eq!(pages.next().unwrap()[2], (1, Why::Meaning));
    assert_eq!(pages.next().unwrap(), [(3, Why::SomeWords)]);
    assert!(pages.next().is_none());
}

#[test]
fn waiting_passages_use_any_word_in_the_same_search() {
    let words = [
        hit(1, false, true),
        hit(2, false, false),
        hit(3, true, true),
    ];
    assert_eq!(
        list(&words, &[(place(3), 0.9)], Size::All),
        [(3, Why::Both), (2, Why::SomeWords), (1, Why::SomeWords)]
    );
}

#[test]
fn no_question_numbers_put_every_passage_on_words_alone() {
    let words = [
        hit(1, false, false),
        hit(2, true, false),
        hit(3, false, false),
    ];
    assert_eq!(
        list(&words, &[], Size::First(1)),
        [(1, Why::SomeWords), (2, Why::Words), (3, Why::SomeWords)]
    );
}

#[test]
fn exact_ones_stand_first_whatever_meaning_says() {
    let words = [hit(1, true, true), hit(2, false, true)];
    let hits = join(
        &[place(2), place(2), place(3)],
        &words,
        &[(place(1), 1.0), (place(2), 0.9)],
        0.5,
        Size::All,
        60,
    );
    // The second one means nearly the same, too. The third one doesn't.
    let hits = hits.iter().map(|f| (f.at.id, f.why)).collect::<Vec<_>>();
    assert_eq!(hits, [(2, Why::Both), (3, Why::Words), (1, Why::Both)]);
}

#[test]
fn places_are_joined_as_the_formula_says() {
    let words = (1..=51).map(|id| hit(id, true, true)).collect::<Vec<_>>();
    let meaning = [(place(52), 1.0), (place(2), 0.9), (place(51), 0.8)];
    let first = list(&words, &meaning, Size::First(50));
    assert_eq!(
        &first[..5],
        [
            (2, Why::Both),
            (1, Why::Words),
            (52, Why::Meaning),
            (3, Why::Words),
            (51, Why::Both)
        ]
    );
    assert_eq!(first.len(), 52);
    let more = list(&words, &meaning, Size::First(51));
    assert_eq!(more[1], (51, Why::Both));
    // At zero, two second places tie the first word place.
    assert_eq!(
        join(&[], &words, &meaning, 0.5, Size::All, 0)[0].at,
        place(1)
    );
}

#[test]
fn below_the_bar_only_a_word_hit_stays() {
    let meaning = [(place(2), 0.6), (place(1), 0.5)];
    assert_eq!(
        list(&[hit(1, true, true)], &meaning, Size::All),
        [(1, Why::Words)]
    );
    assert!(list(&[], &meaning, Size::All).is_empty());
    assert_eq!(join(&[], &[], &meaning, 0.5, Size::All, 60).len(), 2);
}

#[test]
fn two_equal_ones_keep_their_order() {
    let seen = [row(2, &[1]), row(1, &[1])];
    let words = by_words("one", &seen, 0.69);
    assert_eq!(words, [hit(1, true, false), hit(2, true, false)]);
    for _ in 0..10 {
        assert_eq!(
            list(&words, &[(place(2), 1.0), (place(1), 0.9)], Size::All),
            [(1, Why::Both), (2, Why::Both)]
        );
    }
}

// The original library is in Git history, which a shallow checkout needn't have.
// Use just the word counter from the trial. Its other half needs a model and NumPy.
#[test]
#[ignore = "needs Git history back to 6f20fc5a and Python with SQLite FTS5"]
fn words_alone_find_19_instead_of_15() {
    let judge = include_str!("../../../docs/notes/finding-trial/judge.py");
    let counter = &judge[judge.find("# ---------- by words").unwrap()
        ..judge.find("# ---------- by meaning").unwrap()];
    let script = [
        "import collections, json, re, sqlite3, cut\n",
        counter,
        r#"
pages = cut.library("../../..")
assert len(pages) == 2517
w = Words(pages, lambda p: " ".join([p["name"], *p["heads"]]))
for q in cut.questions("questions.jsonl"):
    counts = []
    for term in w.typed(q["ask"], False):
        stem, = w.stems(term)
        counts.append({i: sum(5 if c == "title" else 1 for c, _ in places)
                       for i, places in w.at[stem].items()})
    for part in w.typed(q["ask"], True):
        if len(w.stems(part)) > 1:
            counts.append(dict.fromkeys(w.fts(part, True), 1))
    right = [p["id"] for p in pages if any(cut.is_right(p, r) for r in q["right"])]
    rows = [[w.long[i], [c.get(i, 0) for c in counts]] for i in range(w.n)]
    print(json.dumps([q["id"], q["ask"], right, rows]))
"#,
    ]
    .concat();
    let output = std::process::Command::new("python3")
        .current_dir("../../docs/notes/finding-trial")
        .args(["-B", "-c", &script])
        .output()
        .unwrap();
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    let data = String::from_utf8(output.stdout).unwrap();
    assert_eq!(data.lines().count(), 60);
    let (mut all, mut any, mut none) = (0, 0, 0);
    for line in data.lines() {
        let (id, ask, right, counts): (String, String, Vec<i64>, Vec<_>) =
            serde_json::from_str(line).unwrap();
        let seen = counts
            .into_iter()
            .enumerate()
            .map(|(i, (length, times))| Counted {
                at: place(i as i64),
                length,
                times,
                meaning_ready: false,
            })
            .collect::<Vec<_>>();
        let mut hits = by_words(&ask, &seen, 0.69);
        if id == "a14" {
            let passage = hits.iter_mut().find(|h| h.at == place(638)).unwrap();
            assert!(!passage.all);
            passage.meaning_ready = true;
            let joined = list(&hits, &[(place(638), 0.674)], Size::First(50));
            assert_eq!(joined.last(), Some(&(638, Why::SomeWords)));
            assert_eq!(joined.len(), hits.len());
        }
        let good = |h: &WordHit| right.contains(&h.at.id);
        all += usize::from(hits.iter().filter(|h| h.all).take(5).any(good));
        any += usize::from(hits.iter().take(5).any(good));
        none += usize::from(right.is_empty() && hits.is_empty());
    }
    println!("All words {all}, any word {any}, nothing fits {none}");
    assert_eq!((all, any), (15, 19));
    assert_eq!(none, 10);
}

#[test]
fn a_long_text_and_a_long_list_dont_take_a_second() {
    let slower = if cfg!(debug_assertions) { 40 } else { 1 };
    let text = "Here are some words. ".repeat(150_000);
    let start = Instant::now();
    let p = cut(&text, 300);
    let cutting = start.elapsed();
    assert_eq!(p.last().unwrap().at.to as usize, text.len());
    let seen = (0..200_000)
        .map(|i| row(i, &[1, (i % 7) as u32, (i % 5) as u32]))
        .collect::<Vec<_>>();
    let meaning = (0..200_000)
        .rev()
        .map(|i| (place(i), 0.8))
        .collect::<Vec<_>>();
    let start = Instant::now();
    let words = by_words("one two three", &seen, 0.0);
    let ordering = start.elapsed();
    let hits = join(&[], &words, &meaning, 0.696330, Size::First(50), 60);
    let both = start.elapsed();
    println!(
        "{} bytes in {cutting:?}, {} rows in {both:?} including {ordering:?} by words",
        text.len(),
        seen.len()
    );
    assert_eq!(hits.len(), seen.len());
    assert!(cutting < Duration::from_secs(slower));
    assert!(both < Duration::from_secs(slower));
}

#[test]
fn passages_of_difficult_texts_dont_take_long() {
    let slower = if cfg!(debug_assertions) { 40 } else { 1 };
    let nested = format!(
        "{}cell{}",
        "<table><tr><td>".repeat(20_000),
        "</td></tr></table>".repeat(20_000)
    );
    let tables =
        "> | a | b |\n> |---|---|\n> | a | b |\n>\n> > | a | b |\n> > |---|---|\n> > | c | d |\n\n";
    for (what, text) in [
        ("one word", "a".repeat(10 * 1024 * 1024)),
        ("accents", "\u{301}".repeat(1_000_000)),
        ("tables in quotes", tables.repeat(5_000)),
        ("nested tables", nested),
        ("headings", "# h\n".repeat(1_000_000)),
    ] {
        let start = Instant::now();
        let p = cut(&text, 300);
        let time = start.elapsed();
        println!("{what}: {} passages in {time:?}", p.len());
        assert_eq!(p.iter().map(|p| p.text.len()).sum::<usize>(), text.len());
        if what == "headings" {
            assert_eq!(p.len(), 1_000_000);
        }
        assert!(time < Duration::from_secs(10 * slower));
    }
}

#[test]
fn a_long_heading_is_shared_by_every_passage_below_it() {
    // Check sharing before trying a size that would otherwise need hundreds of GB.
    let small = cut("# Long\n## A\none\n## B\ntwo\n", 300);
    assert!(
        small
            .windows(2)
            .all(|pair| pair[0].heading[0].as_ptr() == pair[1].heading[0].as_ptr())
    );
    assert_eq!(small.len(), 2);
    let body = cut("# Long\none two three", 1);
    assert_eq!(body.len(), 3);
    assert!(
        body.windows(2)
            .all(|pair| pair[0].heading.as_ptr() == pair[1].heading.as_ptr())
    );
    let n = 222_222;
    let text = format!("# {}\n{}", "a".repeat(5 * n - 1), "## \n".repeat(n));
    let start = Instant::now();
    let p = cut(&text, 300);
    let time = start.elapsed();
    println!("{} bytes, {} passages in {time:?}", text.len(), p.len());
    assert_eq!(p.len(), n);
    assert_eq!(p.last().unwrap().at.to as usize, text.len());
    assert!(time < Duration::from_secs(if cfg!(debug_assertions) { 40 } else { 1 }));
}

#[test]
fn the_print_uses_each_part_of_the_model_input_once() {
    let p = cut("# One\n## Two\nbody", 300);
    let p = p.last().unwrap();
    let mut hash = Sha256::new();
    for part in ["Book", "One", "Two", &p.text] {
        hash.update(Sha256::digest(part));
    }
    assert_eq!(p.print[..], hash.finalize()[..]);
}

#[test]
fn long_list_points_html_and_properties_are_cut_like_text() {
    let long = "word ".repeat(3_000);
    for text in [
        format!("- {long}"),
        format!("<div> {long}</div>"),
        format!("---\nkey: {long}\n---\n"),
        format!(
            "- one\n\n{}",
            format!("  {}\n\n", "word ".repeat(100)).repeat(100)
        ),
    ] {
        let p = cut(&text, 300);
        assert!(p.len() >= 10, "only {} passages", p.len());
        assert!(p.iter().all(|p| p.text.split_whitespace().count() <= 300));
        whole(&text, 300);
    }
    let p = cut("- one\n\n  two three\n  four five", 4);
    assert_eq!(p[0].text, "- one\n\n");
    let p = cut("- one two\n  three four\n  five six", 4);
    assert_eq!(p[0].text, "- one two\n");
    let code = "  ```\n  one two three four five\n  ```";
    let row = "  | one two three four | five six |";
    let text = format!("- first point\n\n{code}\n\n  | a | b |\n  |---|---|\n{row}\n");
    let p = cut(&text, 2);
    assert!(p.iter().any(|p| p.text.contains(code)));
    assert!(p.iter().any(|p| p.text.contains(row)));
    let header = "- | a b c | d |\n  |---|---|\n";
    let p = cut(&format!("{header}  | one | two |\n"), 2);
    assert!(p[0].text.starts_with(header));
}

#[test]
fn deeper_headings_begin_the_passage_below_them() {
    let text = "# A\n\n## B\n### C\nwords\n## D\n## E\n# F\n";
    let p = cut(text, 1);
    assert_eq!(p.len(), 4);
    assert_eq!(p[0].text, "# A\n\n## B\n### C\nwords\n");
    assert_eq!(p[0].heading.len(), 3);
    assert_eq!(p[1].text, "## D\n");
    assert_eq!(p[2].text, "## E\n");
    assert_eq!(p[3].text, "# F\n");
    whole(text, 1);
}

#[test]
fn a_quoted_heading_ends_with_its_quote() {
    let text = "# Outer\nwords\n> # Inner\n> text\n> > # Deep\n> > words\n>\n> back\n\n> another quote\n\nreply";
    let p = cut(text, 300);
    let title = |at: &str| {
        let part = p.iter().find(|p| p.text.contains(at)).unwrap();
        for_numbers("Book", part)
            .split_once(" | text: ")
            .unwrap()
            .0
            .to_owned()
    };
    assert_eq!(title("Deep"), "title: Book Outer Inner Deep");
    assert_eq!(title("back"), "title: Book Outer Inner");
    assert_eq!(title("another quote"), "title: Book Outer");
    assert_eq!(title("reply"), "title: Book Outer");
    let separate = cut("> # First\n> text\n>\n\n> Next quote", 300);
    assert!(separate.last().unwrap().heading.is_empty());
    let under = cut("> > Foo\r\n> > bar\r\n> > ===\r\n> > text", 300);
    assert!(for_numbers("Book", &under[0]).starts_with("title: Book Foo bar |"));
    whole(text, 300);
}

#[test]
fn a_blank_line_after_a_quote_stays_with_it() {
    let quoted = "> # H\n> text\n\n";
    let p = cut(quoted, 300);
    assert_eq!(p.len(), 1);
    assert_eq!(p[0].text, quoted);
    let text = "# Refunds\nfirst\n\n> ## Quoted\n> text\n\n# Next\nx\n";
    let p = cut(text, 300);
    assert_eq!(p.len(), 3);
    assert_eq!(p[1].text, "> ## Quoted\n> text\n\n");
    whole(text, 300);
}

#[test]
fn a_quoted_sentence_keeps_its_marks_when_a_passage_starts() {
    for mark in ["> ", "> > ", ">"] {
        let first = format!("{mark}One sentence.\n");
        let next = format!("{mark}Another follows.\n");
        let text = format!("{first}{next}");
        let p = cut(&text, 3);
        assert_eq!(p.len(), 2);
        assert_eq!(p[0].text, first);
        assert_eq!(p[1].text, next);
    }
}

#[test]
fn a_long_quoted_point_breaks_between_paragraphs() {
    let mut text = String::new();
    for i in 1..=5 {
        if i > 1 {
            text.push_str(">\n");
        }
        for line in 0..8 {
            let mark = if (i, line) == (1, 0) { "> - " } else { ">   " };
            text.push_str(&format!("{mark}{i} {}\n", "word ".repeat(10)));
        }
    }
    let p = cut(&text, 300);
    assert_eq!(p[1].at.from as usize, text.find(">   4 ").unwrap());
    whole(&text, 300);
    let p = cut("> - > > one two", 1);
    assert!(
        p.iter()
            .all(|p| !p.text.trim_matches([' ', '>']).is_empty())
    );
}

#[test]
fn a_greater_than_sign_in_code_does_not_continue_a_quote() {
    let p = cut("> # Q\n    > code here\n", 300);
    assert_eq!(p.len(), 2);
    assert_eq!(p[1].text, "    > code here\n");
    assert!(p[1].heading.is_empty());
}

#[test]
fn an_underlined_heading_keeps_a_mark_that_makes_no_heading() {
    for (text, heading) in [
        ("#topic\n======\n\nbody", "#topic"),
        ("#topic #\n===\n\nbody", "#topic #"),
        ("####### seven\n---\n\nbody", "####### seven"),
        ("> #topic\n> ===\n>\n> body", "#topic"),
        ("#\ttopic ##\n\nbody", "topic"),
    ] {
        assert_eq!(
            cut(text, 300)[0].heading.as_ref(),
            [heading.into()],
            "{text}"
        );
    }
}

#[test]
fn an_underlined_heading_keeps_a_literal_greater_than_sign() {
    let p = cut("> words\n>     > sign\n> ===\n> body", 300);
    assert_eq!(p[0].heading.as_ref(), ["words > sign".into()]);
}

#[test]
fn a_letter_and_its_marks_are_never_parted() {
    for first in [
        "あか\u{3099}",
        "一字\u{e0100}",
        "一字\u{301}",
        "一字\u{200d}",
    ] {
        let text = format!("{first}三四");
        let p = cut(&text, 1);
        assert_eq!(p[0].text, first);
        assert_eq!(p[1].text, "三四");
    }
}

#[test]
fn all_words_beyond_the_depth_still_explain_a_meaning_hit() {
    let words = (1..=60).map(|id| hit(id, true, true)).collect::<Vec<_>>();
    let hits = list(&words, &[(place(60), 1.0)], Size::First(50));
    assert_eq!(&hits[..2], [(1, Why::Words), (60, Why::Both)]);
    assert_eq!(hits.len(), 60);
}

#[test]
fn two_second_places_beat_one_first_when_one_is_added() {
    let words = [hit(1, true, true), hit(2, true, true)];
    let meaning = [(place(3), 1.0), (place(2), 0.9)];
    assert_eq!(
        join(&[], &words, &meaning, 0.5, Size::All, 1)[0].at,
        place(2)
    );
}

#[test]
fn the_word_place_breaks_a_tie_before_the_library_place() {
    let words = [hit(2, true, true), hit(1, true, true)];
    let meaning = [(place(1), 1.0), (place(2), 0.9)];
    assert_eq!(
        list(&words, &meaning, Size::All),
        [(2, Why::Both), (1, Why::Both)]
    );
}

#[test]
fn zero_words_leaves_the_passage_unlimited() {
    let text = "word ".repeat(1_000);
    let p = cut(&text, 0);
    assert_eq!(p.len(), 1);
    assert_eq!(p[0].text, text);
}

#[test]
fn an_issue_with_only_a_title_has_a_place() {
    let p = passages(Kind::Issue, 1, 2, "Giving money back", "", 300);
    assert_eq!(p.len(), 1);
    assert_eq!((p[0].at.from, p[0].at.to), (0, 0));
    assert_eq!(
        for_numbers("Giving money back", &p[0]),
        "title: Giving money back | text: "
    );
    assert!(cut("", 300).is_empty());
    for blank in [" ", " \n", "\n\n\t\n"] {
        assert!(cut(blank, 300).is_empty(), "{blank:?}");
        // An issue without words is still found by its name.
        let one = passages(Kind::Issue, 1, 2, "A name", blank, 300);
        assert_eq!((one.len(), &*one[0].text), (1, ""), "{blank:?}");
        assert_eq!((one[0].at.from, one[0].at.to), (0, 0));
    }
    assert!(passages(Kind::Issue, 1, 2, "", "", 300).is_empty());
}
