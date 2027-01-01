use std::ffi::{OsStr, OsString};
use std::os::unix::ffi::OsStrExt;

use clap::CommandFactory;

use super::{Asks, Cli, Command, NotRead, Read, read, wants_json};

fn given(words: &[&str]) -> Vec<OsString> {
    words.iter().map(OsString::from).collect()
}

fn reads(words: &[&str]) -> Read {
    match read(&given(words)) {
        Ok(read) => read,
        Err(why) => panic!("{words:?}: {why:?}"),
    }
}

fn wrong(words: &[&str]) -> String {
    match read(&given(words)) {
        Err(NotRead::Wrong(why)) => why,
        other => panic!("{words:?} should be wrong: {other:?}"),
    }
}

fn shown(words: &[&str]) -> String {
    match read(&given(words)) {
        Err(NotRead::Shown(text)) => text,
        other => panic!("{words:?} should show something: {other:?}"),
    }
}

/// The ID and the text of one of the six commands whose text comes after an ID.
fn text_of(words: &[&str]) -> (String, String, bool) {
    let read = reads(words);
    let (id, text) = match read.cli.command {
        Command::Comment { id, text, .. }
        | Command::Resolve { id, text }
        | Command::Done { id, text } => (id, text),
        Command::Unclaim { id, reason } => (id, reason),
        Command::Stuck { id, why, clear } => {
            assert!(!clear, "{words:?}");
            (id, why)
        }
        Command::Ask {
            what: Some(Asks::Answered { which, answer }),
            ..
        } => (which, answer),
        other => panic!("{words:?}: {other:?}"),
    };
    (id, text.join(" "), read.dash_is_text)
}

/// The six, each as it is typed up to the ID.
const SIX: [&[&str]; 6] = [
    &["comment"],
    &["resolve"],
    &["done"],
    &["unclaim"],
    &["stuck"],
    &["ask", "answered"],
];

#[test]
fn the_definition_is_sound() {
    Cli::command().debug_assert();
}

#[test]
fn everything_after_the_id_is_text() {
    for six in SIX {
        for (words, text) in [
            (&["plain", "words"][..], "plain words"),
            (&["-x"], "-x"),
            (&["--nocapture", "helped"], "--nocapture helped"),
            (&["--color=never"], "--color=never"),
            (&["- a list\n- of two"], "- a list\n- of two"),
            (&["say --json here"], "say --json here"),
            (&["list", "answered"], "list answered"),
            (&["a", "", "b"], "a  b"),
            (&["a", "-", "b"], "a - b"),
            // It says so itself: after `--` everything is text.
            (&["--", "--json"], "--json"),
            (
                &["--", "--agent", "x", "--help", "-h"],
                "--agent x --help -h",
            ),
            (&["--", "-x", "--", "y"], "-x -- y"),
            // Once the text has begun, it is a part of it.
            (&["cargo", "test", "--", "--json"], "cargo test -- --json"),
        ] {
            let all = [six, &["TST-1"], words].concat();
            let (id, read, _) = text_of(&all);
            assert_eq!((id.as_str(), read.as_str()), ("TST-1", text), "{all:?}");
        }
        let none = [six, &["TST-1"]].concat();
        assert_eq!(text_of(&none), ("TST-1".into(), "".into(), false));
    }
}

#[test]
fn a_word_that_could_be_an_option_is_never_guessed() {
    for six in SIX {
        for word in [
            "--json",
            "--agent",
            "--agent=agent-a",
            "--anyway",
            "--help",
            "-h",
            "-help",
            "--version",
            "-V",
        ] {
            for text in [&[word][..], &["some", word], &[word, "some"]] {
                let why = wrong(&[six, &["TST-1"], text].concat());
                assert!(why.contains(word.split('=').next().unwrap()), "{why}");
                assert!(why.contains("Nothing was done"), "{why}");
            }
        }
    }
    // On its own it asks for the help, as elsewhere. Among other words it is one.
    for six in SIX {
        let why = wrong(&[six, &["TST-1", "help"]].concat());
        let ask = format!("non {} --help", six.join(" "));
        assert!(why.contains(&ask), "{why}");
        assert!(why.contains("Nothing was done"), "{why}");
        for words in [&["--", "help"][..], &["help", "me"], &["Help"]] {
            let (_, text, _) = text_of(&[six, &["TST-1"], words].concat());
            let expected = words.join(" ");
            assert_eq!(text, expected.trim_start_matches("-- "));
        }
    }
    let why = wrong(&["comment", "TST-1", "--outside", "words"]);
    assert!(why.contains("--outside"), "{why}");
    let why = wrong(&["stuck", "TST-1", "--clear", "now"]);
    assert!(why.contains("--clear"), "{why}");
    wrong(&["stuck", "TST-1", "now", "--clear"]);
}

#[test]
fn a_dash_is_standard_input_unless_it_says_that_it_is_text() {
    for six in SIX {
        let dash = [six, &["TST-1", "-"]].concat();
        assert_eq!(text_of(&dash), ("TST-1".into(), "-".into(), false));
        let text = [six, &["TST-1", "--", "-"]].concat();
        assert_eq!(text_of(&text), ("TST-1".into(), "-".into(), true));
    }
    assert!(!reads(&["prove", "TST-1", "-"]).dash_is_text);
    assert!(reads(&["prove", "TST-1", "--", "-"]).dash_is_text);
    assert!(!reads(&["create", "--desc", "-", "--", "A title"]).dash_is_text);
}

#[test]
fn options_come_before_the_id_there() {
    for six in SIX {
        let first = [&["--json", "--agent", "agent-a"], six, &["TST-1", "x"]].concat();
        let after = [six, &["--json", "--agent=agent-a", "TST-1", "x"]].concat();
        for words in [first, after] {
            let read = reads(&words);
            assert!(read.cli.json, "{words:?}");
            assert_eq!(read.cli.agent.as_deref(), Some("agent-a"), "{words:?}");
        }
        assert!(shown(&[six, &["--help"]].concat()).contains("Example:"));
        assert!(shown(&[six, &["-h", "TST-1"]].concat()).contains("Example:"));
    }
}

#[test]
fn clear_is_an_option_only_where_nothing_else_is() {
    for words in [
        &["stuck", "TST-1", "--clear"],
        &["stuck", "--clear", "TST-1"],
    ] {
        let Command::Stuck { id, why, clear } = reads(words).cli.command else {
            panic!("{words:?}");
        };
        assert_eq!((id.as_str(), why.len(), clear), ("TST-1", 0, true));
    }
    assert_eq!(text_of(&["stuck", "TST-1", "--", "--clear"]).1, "--clear");
    wrong(&["stuck", "--clear", "TST-1", "because"]);
}

#[test]
fn the_other_commands_take_options_anywhere() {
    let page = reads(&[
        "page",
        "--live-list",
        "2",
        "Notes",
        "--live",
        "--live-offset",
        "25",
    ]);
    assert!(matches!(
        page.cli.command,
        Command::Page {
            live_list: Some(2),
            live_offset: Some(25),
            ..
        }
    ));
    wrong(&["page", "Notes", "--live-list", "2"]);
    for words in [
        &[
            "claim", "TST-1", "--json", "TST-2", "--anyway", "--agent", "agent-a",
        ][..],
        &[
            "--agent=agent-a",
            "claim",
            "--anyway",
            "TST-1",
            "TST-2",
            "--json",
        ],
        &[
            "--json", "claim", "--agent", "agent-a", "--anyway", "--", "TST-1", "TST-2",
        ],
    ] {
        let cli = reads(words).cli;
        assert!(cli.json, "{words:?}");
        assert_eq!(cli.agent.as_deref(), Some("agent-a"), "{words:?}");
        let Command::Claim { ids, anyway } = cli.command else {
            panic!("{words:?}");
        };
        assert!(anyway && ids == ["TST-1", "TST-2"], "{words:?}");
    }
}

#[test]
fn a_question_is_never_taken_for_another_command() {
    for (words, text) in [
        (
            &["ask", "TST-1", "list", "or", "table?"][..],
            "list or table?",
        ),
        (
            &["ask", "TST-1", "answered questions?"],
            "answered questions?",
        ),
        (&["ask", "TST-1", "answered", "too?"], "answered too?"),
        (&["ask", "TST-1", "- which one?"], "- which one?"),
        (&["ask", "--pick", "a", "TST-1", "help me"], "help me"),
    ] {
        let Command::Ask {
            what: None,
            id,
            question,
            ..
        } = reads(words).cli.command
        else {
            panic!("{words:?}");
        };
        assert_eq!(id.as_deref(), Some("TST-1"));
        assert_eq!(question.join(" "), text);
    }
    assert!(matches!(
        reads(&["ask", "list"]).cli.command,
        Command::Ask {
            what: Some(Asks::List),
            ..
        }
    ));
    // What many try first.
    for words in [&["ask", "--list"][..], &["ask", "--json", "--list"]] {
        let expected = "`ask` has no option `--list`. Nothing was done. To see the open \
                        questions: non ask list";
        assert_eq!(wrong(words), expected);
    }
    assert!(wants_json(&given(&["ask", "--list", "--json"])));
    let why = wrong(&["ask", "TST-1", "What", "does", "--list", "do?"]);
    assert!(why.ends_with(IN_QUOTES), "{why}");
    wrong(&["ask"]);
    wrong(&["ask", "TST-1"]);
    wrong(&["ask", "list", "TST-1"]);
}

#[test]
fn an_option_gets_the_text_it_is_given() {
    let words = [
        "handoff",
        "TST-1",
        "--tried",
        "- one\n- two",
        "--works",
        "-x",
        "--next",
        "--nocapture",
        "--branch=--odd",
    ];
    let Command::Handoff {
        tried,
        works,
        next,
        branch,
        ..
    } = reads(&words).cli.command
    else {
        panic!("a handoff");
    };
    assert_eq!(tried.as_deref(), Some("- one\n- two"));
    assert_eq!(works.as_deref(), Some("-x"));
    assert_eq!(next.as_deref(), Some("--nocapture"));
    assert_eq!(branch.as_deref(), Some("--odd"));

    // Its text was forgotten, or it is that very word. Nobody can tell.
    let why = wrong(&["handoff", "TST-1", "--tried", "--works", "x"]);
    assert!(why.contains("--tried") && why.contains("--works"), "{why}");
    wrong(&["check", "TST-1", "--pass", "--json"]);
    wrong(&["check", "TST-1", "--pass", "--"]);
    let Command::Check { verdict, .. } = reads(&["check", "TST-1", "--pass=--json"]).cli.command
    else {
        panic!("a check");
    };
    assert_eq!(verdict.pass.as_deref(), Some("--json"));
}

#[test]
fn a_wrong_command_line_says_what_is_wrong() {
    for (words, part) in [
        (&["clam", "TST-1"][..], "clam"),
        (&["claim"], "<ID>"),
        (&["claim", "TST-1", "--anywya"], "--anywya"),
        (&["claim", "TST-1", "-x"], "-x"),
        (&["check", "TST-1"], "--pass"),
        (&["check", "TST-1", "--pass", "a", "--fail", "b"], "--fail"),
        (&["save", "x", "--to", "y"], "x"),
        (&["prove", "TST-1", "--version", "1", "text"], "--file"),
        (&["list", "--limit"], "--limit"),
        (&["learn", "a fact"], "--source"),
        (&["view", "TST-1", "TST-2"], "TST-2"),
    ] {
        let why = wrong(words);
        assert!(why.contains(part), "{words:?}: {why}");
        assert!(!why.contains('\u{1b}'), "{why}");
    }
    let odd = [
        OsString::from("comment"),
        OsString::from("TST-1"),
        OsStr::from_bytes(b"caf\xe9").to_owned(),
    ];
    let Err(NotRead::Wrong(why)) = read(&odd) else {
        panic!("it can't be read");
    };
    assert!(
        why.contains("UTF-8") && why.contains("Nothing was done"),
        "{why}"
    );
}

#[test]
fn json_is_known_before_the_rest_can_be_read() {
    for words in [
        &["--json", "clam"][..],
        &["claim", "--anywya", "--json"],
        &["claim", "--json", "TST-1"],
        &["comment", "--json", "TST-1", "x"],
        &["ask", "list", "--json"],
        // These are refused before they are read to the end.
        &["--json", "done", "TST-1", "--help"],
        &["handoff", "--json", "TST-1", "--tried", "--works"],
        &["handoff", "TST-1", "--tried", "--works", "x", "--json"],
    ] {
        assert!(wants_json(&given(words)), "{words:?}");
    }
    for words in [
        &["comment", "TST-1", "--json"][..],
        &["comment", "TST-1", "--", "--json"],
        &["ask", "answered", "TST-1", "--json"],
        &["handoff", "TST-1", "--tried", "--json"],
        &["--agent", "--json", "list"],
        &["list", "--", "--json"],
    ] {
        assert!(!wants_json(&given(words)), "{words:?}");
    }
}

/// Everything after the first line of a choice explains it, so a line break in one has to
/// arrive as it was typed. And the help says how.
#[test]
fn a_choice_keeps_its_explanation_and_the_help_shows_one() {
    let explained = "Bell\n  It is heard two rooms away.";
    let read = reads(&["ask", "TST-1", "Which sound?", "--choice", explained]);
    let Command::Ask { choices, .. } = read.cli.command else {
        panic!("not a question");
    };
    assert_eq!(choices, [explained]);
    let help = shown(&["help", "ask"]);
    let says = "A choice can have an explanation: everything after its first line. The owner \
                answers\nwith the first line, and `--pick` names a choice by it:\n  non ask ABC-12 \
                \"Which sound?\" --choice \"Bell\n  It is heard two rooms away.\" --choice Drum\n";
    assert!(help.contains(says), "{help}");
    assert!(
        help.contains("Repeat --choice for each answer. Use extra lines to explain it."),
        "{help}"
    );
}

#[test]
fn help_is_there_for_each_command() {
    let top = shown(&["--help"]);
    assert_eq!(top, shown(&["-h"]));
    assert_eq!(top, shown(&[]));
    assert_eq!(top, shown(&["help"]));
    // One line for each command, and what an agent needs before it starts.
    assert!(top.lines().count() <= 80, "{} lines", top.lines().count());
    let first = "Find, claim and finish issues in Nonlinear, an issue tracker and workspace for\n\
                 agentic AI work.\n";
    assert!(top.starts_with(first), "{top}");
    let shift = "  1. non sign-on           Start your shift in the folder you'll work in.\n";
    assert!(top.contains(shift), "{top}");
    // Which of the two makes the commits is the first thing that somebody wonders.
    let git = "\n`non` never touches git. Commit and branch yourself, as your project does it.\n";
    assert!(top.contains(git), "{top}");
    assert!(shown(&["--version"]).contains(env!("CARGO_PKG_VERSION")));
    let mut all = Cli::command();
    all.build();
    let mut looked_at = 0;
    let listed = |c: &&clap::Command| c.get_name() != "help" && !c.is_hide_set();
    for command in all.get_subcommands().filter(listed) {
        let name = command.get_name();
        // Each has a line of its own there, which begins with it.
        let line = |line: &str| {
            let mut words = line.trim_start().split([' ', ',']);
            line.starts_with("  ") && words.next() == Some(name)
        };
        assert!(top.lines().any(line), "{name} isn't in the help");
        let own = shown(&[name, "--help"]);
        assert_eq!(own, shown(&["help", name]), "{name}");
        // One real example, which has to be right.
        let (_, example) = own.split_once("Example:\n").expect(name);
        let example = example.trim();
        assert_eq!(example.lines().count(), 1, "{name}: {example}");
        let words = split(example);
        assert_eq!(words[0], "non");
        let words: Vec<&str> = words[1..].iter().map(String::as_str).collect();
        assert_eq!(words[0], name);
        reads(&words);
        looked_at += 1;
    }
    assert_eq!(looked_at, 56);
}

#[test]
fn a_program_and_its_options_come_after_two_dashes() {
    let run = |words: &[&str]| match reads(words).cli {
        Cli {
            practice: false,
            agent,
            json,
            command:
                Command::Run {
                    stdin,
                    keep_env,
                    command,
                },
        } => (agent, json, stdin, keep_env, command),
        other => panic!("{other:?}"),
    };
    let words = |words: &[&str]| -> Vec<String> { words.iter().map(|&w| w.to_owned()).collect() };
    let program = &["claude", "-p", "--json", "--agent", "x", "--", "-"];
    assert_eq!(
        run(&[&["run", "--"], &program[..]].concat()),
        (None, false, false, vec![], words(program))
    );
    let options = [
        "--agent",
        "agent-a",
        "run",
        "--stdin",
        "--keep-env",
        "A",
        "--keep-env=B",
    ];
    let agent = Some("agent-a".to_owned());
    assert_eq!(
        run(&[&options[..], &["--json", "--", "codex"]].concat()),
        (agent, true, true, words(&["A", "B"]), words(&["codex"]))
    );
    for given in [
        &["run", "claude"][..],
        &["run", "claude", "-p", "Hello"],
        &["run", "codex", "--", "exec"],
        &["run", "--stdin", "codex", "exec", "--json"],
    ] {
        let why = wrong(given);
        assert!(
            why.starts_with("Put `--` before the program"),
            "{given:?}: {why}"
        );
        assert!(why.ends_with("Nothing was done."), "{why}");
    }
    assert!(wrong(&["run"]).contains("PROGRAM"));
    assert!(wrong(&["run", "--"]).contains("PROGRAM"));
    assert!(wrong(&["run", "--clam", "--", "codex"]).contains("--clam"));
    // What is asked for there is the program's help.
    let help = run(&["run", "--", "codex", "--help"]);
    assert_eq!(help.4, words(&["codex", "--help"]));
}

#[test]
fn the_help_says_which_variables_a_program_doesnt_get() {
    let help = shown(&["run", "--help"]);
    for name in nonlinear_wire::paid() {
        let there = help.lines().any(|line| line.trim() == name);
        assert!(there, "{name}: {help}");
    }
    assert!(help.contains("--keep-env NAME"), "{help}");
}

/// A command line as a shell would split it, as far as the examples go.
fn split(line: &str) -> Vec<String> {
    let mut words = vec![String::new()];
    let mut inside = false;
    for c in line.chars() {
        match c {
            '"' => inside = !inside,
            ' ' if !inside => words.push(String::new()),
            c => words.last_mut().unwrap().push(c),
        }
    }
    words
}

#[test]
fn a_command_that_isnt_there_has_no_help_either() {
    for words in [
        &["clam", "--help"][..],
        &["--help", "clam"],
        &["clam", "--version"],
        &["ask", "TST-1", "--clam", "Which?"],
    ] {
        assert!(wrong(words).contains("clam"), "{words:?}");
    }
}

#[test]
fn everything_that_can_be_given_says_what_it_is() {
    fn silent(command: &clap::Command, found: &mut Vec<String>) {
        for arg in command
            .get_arguments()
            .filter(|arg| arg.get_help().is_none())
        {
            found.push(format!("{} {}", command.get_name(), arg.get_id()));
        }
        for command in command.get_subcommands() {
            silent(command, found);
        }
    }
    let mut found = Vec::new();
    silent(&Cli::command(), &mut found);
    assert!(found.is_empty(), "{found:?}");
}

/// The four that take options and a text without an ID before it, or with one, each
/// up to its text.
const FOUR: [(&[&str], &str); 4] = [
    (&["create"], "--label"),
    (&["ask", "TST-1"], "--pick"),
    (&["learn"], "--source"),
    (&["prove", "TST-1"], "--line"),
];

/// How each refusal of a text that isn't in quotes ends.
const IN_QUOTES: &str = " Nothing was done. Put the text in quotes.";

#[test]
fn an_option_is_never_guessed_in_the_middle_of_a_text() {
    for (start, own) in FOUR {
        for option in [
            &[own, "7"][..],
            &["--json"],
            &["--agent=x"],
            &["--agent", "x"],
            &["--help"],
        ] {
            for (before, after) in [
                (&["Fix", "the"][..], &["flag"][..]),
                (&["Fix"], &["flag"]),
                (&["Fix", "the"], &[]),
                (&["Fix"], &["--", "flag"]),
            ] {
                let words = [start, before, option, after].concat();
                let why = wrong(&words);
                let name = option[0].split('=').next().unwrap();
                assert!(why.starts_with(&format!("`{name}` ")), "{words:?}: {why}");
                assert!(why.ends_with(IN_QUOTES), "{why}");
            }
        }
        // Around one word it is plain what is meant.
        for words in [
            &["Fix the --json flag", own, "7"][..],
            &["--json", "Fix it", own, "7"],
            &[own, "7", "Fix it"],
            &[own, "7", "--", "Fix", "--json", "now"],
        ] {
            reads(&[start, words].concat());
        }
    }
    let update = ["update", "3", "--health", "on-track"];
    reads(&[&update[..], &["Fix", "the", "flag"]].concat());
    let why = wrong(&[&update[..], &["Fix", "--agent=agent-b", "first"]].concat());
    assert!(why.ends_with(IN_QUOTES), "{why}");
    // JSON is asked for all the same, so that is how it is refused.
    assert!(wants_json(&given(&[
        "create", "Fix", "the", "--json", "flag"
    ])));
    // An option that nobody knows is no better.
    let why = wrong(&["create", "Add", "a", "--dark-mode", "switch"]);
    assert!(why.starts_with("`--dark-mode` "), "{why}");
    // Nor one that has no text of its own, which would be the next thing to say.
    for words in [
        &[
            "ask", "TST-1", "Should", "I", "use", "--pick", "--reason", "or?",
        ][..],
        &["ask", "TST-1", "Should", "I", "use", "--pick"],
        &["ask", "TST-1", "Should", "--pick", "--", "be", "there?"],
    ] {
        let why = wrong(words);
        assert!(
            why.starts_with("`--pick` ") && why.ends_with(IN_QUOTES),
            "{why}"
        );
    }
    // After one word it can be that the text was forgotten, so both ways are said.
    let words = ["ask", "TST-1", "Use", "--pick", "--reason", "or?", "--json"];
    let why = wrong(&words);
    assert!(why.contains("write `--pick=--reason`."), "{why}");
    assert!(
        why.ends_with(" If both belong to another text, put that in quotes."),
        "{why}"
    );
    assert!(wants_json(&given(&words)));
    let why = wrong(&["create", "Bigger button", "--desc", "--priority", "2"]);
    assert!(why.starts_with("`--desc` needs its text"), "{why}");
}

#[test]
fn a_text_is_never_put_together_with_the_end_of_another() {
    for (words, name) in [
        (
            &[
                "ask", "TST-1", "--reason", "it", "is", "quicker", "Which", "one?",
            ][..],
            "--reason",
        ),
        (
            &["ask", "TST-1", "--reason=it", "is", "quicker", "Which one?"],
            "--reason",
        ),
        (
            &["ask", "--meanwhile", "I", "wait", "TST-1", "Which one?"],
            "--meanwhile",
        ),
        (
            &[
                "ask", "TST-1", "--choice", "Bell", "--choice", "Big", "drum", "Which?",
            ],
            "--choice",
        ),
        (
            &["ask", "TST-1", "--pick", "Bell", "Which", "one?"],
            "--pick",
        ),
        (
            &["create", "--desc", "Too", "small", "Bigger button"],
            "--desc",
        ),
        (
            &["create", "--done-means", "It", "opens", "Bigger button"],
            "--done-means",
        ),
        (
            &["create", "--area", "voice", "input", "Bigger button"],
            "--area",
        ),
        (
            &["create", "--label", "Needs", "design", "Bigger button"],
            "--label",
        ),
        (
            &["create", "--touches", "My", "file.txt", "Bigger button"],
            "--touches",
        ),
        (
            &["learn", "--source", "the", "manual", "It is so"],
            "--source",
        ),
        // Even if what is in quotes is whole, the rule is the same.
        (
            &["ask", "TST-1", "--reason", "It is quicker", "Which", "one?"],
            "--reason",
        ),
        // The end of a text can't be behind `--`, but it can be before it.
        (
            &["ask", "TST-1", "--reason", "it", "is", "--", "Which one?"],
            "--reason",
        ),
    ] {
        let why = wrong(words);
        let begins = format!("`{name}` takes a text");
        assert!(why.starts_with(&begins), "{words:?}: {why}");
        let ends = " Nothing was done. Put each text in quotes.";
        assert!(why.ends_with(ends), "{words:?}: {why}");
    }
    assert!(wants_json(&given(&[
        "--json", "create", "--desc", "a", "b", "c"
    ])));
    // What takes a number, an ID or nothing at all has no end that could be missing.
    for words in [
        &["create", "--priority", "2", "Bigger", "button"][..],
        &[
            "create", "--team", "TST", "--parent", "TST-1", "--anyway", "Bigger", "button",
        ],
        &["create", "--json", "--agent", "agent-a", "Bigger", "button"],
        &[
            "prove",
            "TST-1",
            "--line",
            "1",
            "--file",
            "3",
            "--version",
            "2",
            "I",
            "saw",
            "it",
        ],
        &["ask", "TST-1", "--reason", "quicker", "--", "Which", "one?"],
        &["create", "Bigger", "button", "-", "now"],
    ] {
        reads(words);
    }
}

/// It speaks a protocol, so there is no document to choose.
#[test]
fn the_help_of_mcp_offers_no_json() {
    assert!(shown(&["view", "--help"]).contains("--json"));
    let mcp = shown(&["mcp", "--help"]);
    assert!(!mcp.contains("--json"), "{mcp}");
    assert!(mcp.contains("--agent"), "{mcp}");
    // Whoever has it in the settings already still gets the tools.
    assert!(matches!(
        reads(&["mcp", "--json"]).cli.command,
        Command::Mcp
    ));
}
