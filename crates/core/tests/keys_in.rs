//! The table has instructions for making keys, never the keys themselves.
#![allow(clippy::unwrap_used)]

use nonlinear_core::look_through::{Kind, keys_only};
use nonlinear_core::{AddedLine, keys_in};
use rand::{RngExt, SeedableRng, rngs::StdRng};
use regex::{Captures, Regex};
use std::sync::LazyLock;
use std::time::{Duration, Instant};

fn make(template: &str, dice: &mut StdRng) -> String {
    static RUN: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\{([a-zA-Z])([0-9]+)\}").unwrap());
    RUN.replace_all(template, |run: &Captures| {
        let letters = match &run[1] {
            "A" => "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789",
            "P" => "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^*-_+=?",
            "a" => "abcdefghijklmnopqrstuvwxyz",
            "L" => "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ",
            "U" => "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789",
            "W" => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567",
            "B" => "QPZRY9X8GF2TVDW0S3JN54KHCE6MUA7L",
            "h" => "0123456789abcdef",
            "l" => "abcdefghijklmnopqrstuvwxyz0123456789",
            "d" => "0123456789",
            "o" => "01234567",
            "x" => "A",
            "z" => "x",
            _ => panic!("Unknown alphabet"),
        };
        (0..run[2].parse::<usize>().unwrap())
            .map(|_| letters.as_bytes()[dice.random_range(0..letters.len())] as char)
            .collect::<String>()
    })
    .replace("\\n", "\n")
    .replace("\\x5c", "\\")
    .replace("{+}", "")
    .replace("\\u{200b}", "\u{200b}")
}

#[test]
fn the_table() {
    let mut dice = StdRng::seed_from_u64(42);
    for (i, row) in include_str!("keys_in.txt").lines().enumerate() {
        let (form, template) = row.split_once('\t').unwrap();
        let text = make(template, &mut dice);
        let case = format!("line {}, {form}", i + 1);
        if form == "no" {
            assert!(keys_only(&text).is_empty(), "{case}");
            continue;
        }
        // A YAML block or a fallback expression can contain pipes before the value.
        let (rest, after) = text.rsplit_once('|').unwrap();
        let (before, value) = rest.rsplit_once('|').unwrap();
        let check = |start: &str, value: &str, end: &str| {
            let hits = keys_only(&format!("{start}{before}{value}{after}{end}"));
            let from = start.len() + before.len();
            assert_eq!(hits.len(), 1, "{case}");
            let hit = &hits[0];
            assert_eq!(hit.from..hit.to, from..from + value.len(), "{case}");
            assert_eq!(
                hit.kind,
                if form == "password" {
                    Kind::Password
                } else {
                    Kind::Key
                },
                "{case}"
            );
            assert!(!format!("{hit:?}").contains(value), "{case}");
            if form == "github-pat" {
                assert_eq!(hit.why, "looks like a key of GitHub");
            }
        };
        check("", value, "");
        if !matches!(form, "key" | "password") {
            check("Here it is — ", value, " in a sentence.");
            check("End: ", value, "\n");
            for gap in ["\n", "\u{200b}"] {
                let (left, right) = value.split_at(value.len() / 2);
                check("", &format!("{left}{gap}{right}"), "");
            }
        }
    }
}

#[test]
fn only_added_lines_in_the_same_file_go_together() {
    let line = |path: &str, line, text: &str| AddedLine {
        path: path.into(),
        line,
        text: text.into(),
    };
    let frame = |side: &str| format!("-----{side} PRIVATE KEY-----");
    let key = make("ghp_{A36}", &mut StdRng::seed_from_u64(1));
    // A key with only base64 letters can also occur inside the frame.
    let body = make("AKIA{W16}", &mut StdRng::seed_from_u64(3));
    let added = [
        line("a", 4, &frame("BEGIN")),
        line("a", 5, &body),
        line("a", 6, &frame("END")),
        line("a", 7, &key[..22]),
        // Line 8 only moved. The two pieces aren't neighbours.
        line("a", 9, &key[22..]),
        line("a", 10, &frame("BEGIN EC")),
        line("a", 11, &body),
        line("b", 12, &key),
    ];
    let hits = keys_in(&added);
    assert_eq!(
        hits.iter()
            .map(|h| (h.path.as_str(), h.line))
            .collect::<Vec<_>>(),
        [("a", 4), ("a", 10), ("b", 12)]
    );
    assert!(hits[2].form.contains("GitHub"));
    assert!(!format!("{hits:?}").contains(&key));
}

#[test]
fn random_texts() {
    let mut dice = StdRng::seed_from_u64(2);
    for _ in 0..500 {
        let mut text = String::new();
        for _ in 0..dice.random_range(1..40) {
            match dice.random_range(0..8) {
                0 => text.push_str(&make(" token={A24} ", &mut dice)),
                1 => text.push_str(&make(" ghp_{A14}\n{A22} ", &mut dice)),
                2 => text.push_str("\u{200b}\r\n"),
                _ => text.push(dice.random::<char>()),
            }
        }
        let mut end = 0;
        for hit in keys_only(&text) {
            assert!(end <= hit.from && hit.from < hit.to && text.get(hit.from..hit.to).is_some());
            end = hit.to;
        }
    }
}

#[test]
fn two_hundred_harmless_lines() {
    let lines = include_str!("../src/keys.rs")
        .lines()
        .chain(include_str!("../../../AGENTS.md").lines())
        .filter(|line| !line.trim().is_empty())
        .take(200)
        .collect::<Vec<_>>();
    assert_eq!(lines.len(), 200);
    let count = lines
        .iter()
        .map(|line| keys_only(line).len())
        .sum::<usize>();
    eprintln!("{count} false hits");
    assert!(count <= 4);
}

#[test]
fn time() {
    let mut dice = StdRng::seed_from_u64(3);
    let random = make("{A1048576}", &mut dice);
    let slow = "token = next_token() secret: string ghp_".repeat(26000);
    let lines = (1..=10000)
        .map(|line| AddedLine {
            path: "a".into(),
            line,
            text: "let token = next_token();".into(),
        })
        .collect::<Vec<_>>();
    let mut wraps = String::new();
    while wraps.len() < 1_048_576 {
        wraps.push_str("pypi-AgEIcHlwaS5vcmc");
        wraps.push_str(&"aaaaaaaaaaaaaaa"[..dice.random_range(1..=15)]);
        if dice.random_range(0..5) == 0 {
            wraps.push('\n');
        }
    }
    // The list is compiled once. Measure the searches independently.
    keys_only("");
    // Leave room for other jobs on a busy test machine.
    let limit = Duration::from_secs(if cfg!(debug_assertions) { 5 } else { 1 });
    for (name, text) in [
        ("1 MiB", random),
        ("near misses", slow),
        ("wraps", wraps),
        ("assignments", "pwd=".repeat(250_000)),
        ("call", "token=".repeat(150_000) + "("),
        ("mixed names", "token:pwd:".repeat(100_000)),
    ] {
        let start = Instant::now();
        let hits = keys_only(&text);
        let took = start.elapsed();
        eprintln!("{name}: {took:?}, {} hits", hits.len());
        assert!(took < limit);
    }
    let start = Instant::now();
    assert!(keys_in(&lines).is_empty());
    let took = start.elapsed();
    eprintln!("10,000 lines: {took:?}");
    assert!(took < limit);
}
