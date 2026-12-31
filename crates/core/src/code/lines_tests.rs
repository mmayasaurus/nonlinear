use super::*;

/// Each word is a line of its own.
fn text(lines: &str) -> String {
    let full = |line: &str| match line {
        "}" | "." => line.trim_matches('.').to_owned(),
        name => format!("    let {name} = store.take({name}_issue, agent)?;"),
    };
    lines.split(' ').map(|line| full(line) + "\n").collect()
}

#[test]
fn a_note_is_never_sure_of_a_wrong_place() {
    use Found::{Guess, Lost, Sure};
    let start = "one two three four five six seven } eight nine ten eleven } twelve";
    // Which lines were marked, how the file looks since, and where they are then.
    for (marked, now, at, how) in [
        ((4, 5), start, Some((4, 5)), Sure),
        // Moved, by lines above and as a whole.
        (
            (4, 5),
            "zero . one two three four five six seven",
            Some((6, 7)),
            Sure,
        ),
        (
            (4, 5),
            "one two three six seven nine four five",
            Some((7, 8)),
            Sure,
        ),
        // Doubled: the one with the same neighbors, or else nobody can say which one was meant.
        (
            (4, 5),
            "four five } one two three four five six seven }",
            Some((7, 8)),
            Sure,
        ),
        ((4, 5), "four five } } four five", Some((5, 6)), Guess),
        // A bracket that stands alone says nothing of which one it is.
        ((13, 13), start, Some((13, 13)), Sure),
        (
            (13, 13),
            "one two three four five six seven } eight nine",
            Some((8, 8)),
            Guess,
        ),
        // Written anew between the same neighbors.
        (
            (4, 5),
            "one two three hello six seven }",
            Some((4, 4)),
            Guess,
        ),
        // Gone, also if the neighbors have moved together.
        ((4, 5), "one two three six seven }", None, Lost),
        ((4, 5), "", None, Lost),
    ] {
        let of = quote(&text(start), marked.0, marked.1).unwrap();
        assert_eq!(
            find_lines(&of, None, &text(now), marked.0),
            (at, how),
            "{now}"
        );
    }

    // An empty line above counts as one. Of two places that are equally good nobody knows which it is,
    // also if one of them stands where the note was.
    let blank = "one two . } three four . } five";
    let gone = "one two . four five six seven";
    let twice = "one two three } five six seven one two three } five six seven";
    let down = format!("a b c d e f g {twice}");
    for (start, marked, now, at, how) in [
        (blank, 4, blank, Some((4, 4)), Sure),
        (gone, 4, "one two . five six seven", None, Lost),
        (twice, 11, &down, Some((11, 11)), Guess),
    ] {
        let of = quote(&text(start), marked, marked).unwrap();
        assert_eq!(
            find_lines(&of, None, &text(now), marked),
            (at, how),
            "{now}"
        );
    }

    // Reworded a little each time: the right place or a guess, and never another one for sure.
    let first = quote(&text(start), 4, 5).unwrap();
    let mut now = text(start);
    for (one, other) in [
        ("four = store", "four = self.store"),
        ("five_issue", "id"),
        ("agent)?", "agent, now)?"),
    ] {
        now = format!("// new\n{}", now.replace(one, other));
        let (at, how) = find_lines(&first, None, &now, 4);
        let begins = now
            .lines()
            .position(|line| line.contains("let four"))
            .unwrap() as u32
            + 1;
        assert_eq!((at.map(|at| at.0), how), (Some(begins), Guess), "{now}");
        // Once the owner has said that this is it, it is.
        let seen = quote(&now, begins, begins + 1).unwrap();
        assert_eq!(find_lines(&first, Some(&seen), &now, begins), (at, Sure));
    }

    let long = "a line\n".repeat(MOST + 1);
    assert!(quote(&long, 1, MOST as u32).is_ok());
    for (from, to) in [
        (1, MOST as u32 + 1),
        (0, 1),
        (3, 2),
        (MOST as u32, MOST as u32 + 2),
    ] {
        assert!(quote(&long, from, to).is_err(), "{from} to {to}");
    }
}
