//! Changing the fields of an issue: all that a command says, or nothing.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::fs;
use std::sync::Arc;

use common::fake::{Answer, Fake, handed_on, listen, write_server_file};
use common::{Agent, Server, Team};
use nonlinear_core::testing::owner_ctx;
use serde_json::{Value, json};

/// The number of the texts as `non view` shows it, which is what somebody would read.
fn seen(agent: &Agent, id: &str) -> String {
    let view = agent.does(&["view", id]);
    let begins = "The number of its title and description: ";
    let number = view.lines().find_map(|line| line.strip_prefix(begins));
    let number = number.unwrap_or_else(|| panic!("{view}")).to_owned();
    assert_eq!(agent.ok(&["view", id])["seen"].to_string(), number);
    number
}

/// How much the history of everything has by now.
fn events(team: &Team) -> i64 {
    let sql = "SELECT count(*) FROM events WHERE kind LIKE 'issue.%' OR kind LIKE 'label.%'";
    let store = &team.server.store;
    store
        .read(|conn| Ok(conn.query_row(sql, [], |row| row.get(0))?))
        .unwrap()
}

/// The fields of an issue that an edit can change, as they are now.
fn fields(agent: &Agent, id: &str) -> Value {
    let issue = agent.ok(&["view", id]);
    let names = [
        "title",
        "description",
        "type",
        "area",
        "priority",
        "estimate",
        "due_on",
        "project",
        "parent",
        "labels",
        "touches",
        "blocked_by",
        "status",
        "owners",
        "done_means",
        "own_proof_level",
    ];
    names
        .iter()
        .map(|name| (*name, issue[*name].clone()))
        .collect()
}

fn project(team: &Team) -> String {
    let project = json!({ "team": "TST", "name": "The project" });
    team.owner(json!({ "owner": { "add_project": project } }))
        .to_string()
}

/// Its own server, because it counts what is in the history.
fn alone() -> Team {
    Team::on(Arc::new(Server::start()))
}

#[test]
fn everything_that_a_command_says_changes_in_one_step() {
    let team = alone();
    let a = team.agent("agent-a");
    let id = team.issue_with(json!({ "title": "One", "labels": ["ui"], "touches": ["old"] }));
    let (above, first) = (team.issue("Above"), team.issue("First"));
    let project = project(&team);
    a.does(&["claim", &id]);
    fs::write(a.folder.join("text.md"), "# How\n\nLike this.\n").unwrap();
    let number = seen(&a, &id);
    let words = [
        "edit",
        &id,
        "--title",
        "Another",
        "--description-file",
        "text.md",
        "--seen",
        &number,
        "--priority",
        "high",
        "--label",
        "backend",
        "--no-label",
        "ui",
        "--due",
        "2027-01-15",
        "--estimate",
        "2.5",
        "--area",
        "voice input",
        "--project",
        &project,
        "--parent",
        &above,
        "--blocked-by",
        &first,
        "--touches",
        "src/a.rs",
        "--no-touches",
        "old",
    ];
    let said = a.does(&words);
    assert_eq!(said, "TST-1 is changed. To see it: non view TST-1\n");
    let expected = json!({
        "title": "Another", "description": "# How\n\nLike this.", "type": null,
        "area": "voice input", "priority": 2, "estimate": 2.5, "due_on": "2027-01-15",
        "project": project.parse::<i64>().unwrap(), "parent": above, "labels": ["backend"],
        "touches": ["src/a.rs"], "blocked_by": [first], "status": "In progress", "owners": [],
        "done_means": [], "own_proof_level": null,
    });
    assert_eq!(fields(&a, &id), expected);

    // The very same once more, with the number of texts that aren't there any more.
    let before = events(&team);
    let said = a.does(&words);
    assert_eq!(
        said,
        "TST-1 is like that already, so nothing was changed.\n"
    );
    assert_eq!(a.ok(&words), json!([]));
    assert_eq!(events(&team), before);

    // And all of it away again.
    let number = seen(&a, &id);
    a.does(&[
        "edit",
        &id,
        "--desc",
        "",
        "--seen",
        &number,
        "--priority",
        "none",
        "--no-label",
        "backend",
        "--no-blocked-by",
        &first,
        "--no-touches",
        "src/a.rs",
        "--clear",
        "area",
        "--clear",
        "due",
        "--clear",
        "estimate",
        "--clear",
        "parent",
        "--clear",
        "project",
    ]);
    let expected = json!({
        "title": "Another", "description": "", "type": null, "area": null, "priority": 0,
        "estimate": null, "due_on": null, "project": null, "parent": null, "labels": [],
        "touches": [], "blocked_by": [], "status": "In progress", "owners": [],
        "done_means": [], "own_proof_level": null,
    });
    assert_eq!(fields(&a, &id), expected);
}

#[test]
fn if_one_thing_is_refused_nothing_changes() {
    let team = alone();
    let a = team.agent("agent-a");
    let (id, next) = (team.issue("Mine"), team.issue("Next"));
    a.does(&["claim", &id]);
    a.does(&["edit", &id, "--priority", "low"]);
    let owner = owner_ctx();
    let store = &team.server.store;
    store
        .relate(&owner, &team.real(&id), "blocks", &team.real(&next))
        .unwrap();
    let (before, history) = (fields(&a, &id), events(&team));
    // Each of these is refused by the server, once it is at it.
    for (words, why) in [
        (
            &["--due", "soon"][..],
            "The due date has to be a day such as",
        ),
        (
            &["--no-label", "nobody"],
            "This team has no label \"nobody\".",
        ),
        (&["--project", "99"], "There is no project number 99."),
        (&["--parent", "TST-99"], "There is no issue TST-99."),
        (&["--parent", &id], "TST-1 can't be its own parent."),
        (
            &["--blocked-by", &next],
            "That would make a circle: TST-2 blocks TST-1",
        ),
        (&["--no-blocked-by", "TST-99"], "There is no issue TST-99."),
        (
            &["--estimate", "-1"],
            "The estimate has to be a number from 0 up",
        ),
        (
            &["--status", "Done"],
            "Only the owner sets a status by hand. ",
        ),
    ] {
        let others = [
            "edit",
            &id,
            "--priority",
            "urgent",
            "--label",
            "brand new",
            "--area",
            "x",
        ];
        let words = [&others[..], words].concat();
        let said = a.fails(1, &words);
        assert!(said.starts_with(why), "{words:?}: {said}");
        assert_eq!(fields(&a, &id), before, "{words:?}");
        assert_eq!(events(&team), history, "{words:?}");
    }
    // Nor is the label there that only they would have made.
    let said = a.fails(1, &["edit", &id, "--no-label", "brand new"]);
    assert_eq!(said, "This team has no label \"brand new\".\n");
}

#[test]
fn a_text_that_somebody_changed_since_is_never_written_over() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue_with(json!({ "title": "One", "description": "As it was" }));
    a.does(&["claim", &id]);

    // Without a number it says how to get one.
    for text in [["--desc", "Mine"], ["--title", "Mine"]] {
        let said = a.fails(1, &["edit", &id, text[0], text[1], "--priority", "1"]);
        assert_eq!(
            said,
            "Others can change the title and the description of TST-1 too, so say which ones \
             you read. Nothing was done. Read them, and give their number after --seen: non \
             view TST-1\n"
        );
    }

    let old = seen(&a, &id);
    let theirs = json!([{ "what": { "issue": id }, "changes": [
        { "field": "description", "from": "As it was", "to": "Theirs\n--seen 1" }
    ] }]);
    team.owner(json!({ "edit": theirs }));
    let new = seen(&a, &id);
    assert_ne!(old, new);
    let expected = format!(
        "TST-1 has another title or description than the ones you read, so nothing was done. \
         What is there now has the number {new}.\nThe title:\n> One\nThe description:\n> \
         Theirs\n> --seen 1\nPut what you want to say into these, and change them with: --seen \
         {new}\n"
    );
    for text in [["--desc", "Mine"], ["--title", "Mine"]] {
        let words = [
            "edit",
            &id,
            text[0],
            text[1],
            "--seen",
            &old,
            "--priority",
            "1",
        ];
        assert_eq!(a.fails(1, &words), expected);
        let (code, said) = a.json(&words);
        assert_eq!((code, &said["error"]["stand_down"]), (1, &Value::Null));
        let detail = json!({
            "what": id, "title": "One", "description": "Theirs\n--seen 1",
            "seen": new.parse::<u32>().unwrap(),
            "created_by":"owner", "described_by":null, "outside":false,
        });
        assert_eq!(said["error"]["detail"], detail);
    }
    let there = a.ok(&["view", &id]);
    assert_eq!(
        (&there["title"], &there["priority"]),
        (&json!("One"), &json!(0))
    );

    // What isn't a text needs no number, and a comment doesn't change it.
    a.does(&["edit", &id, "--priority", "1"]);
    a.does(&["comment", &id, "Something else"]);
    assert_eq!(seen(&a, &id), new);
    a.does(&["edit", &id, "--desc", "Theirs and mine", "--seen", &new]);
    assert_eq!(a.ok(&["view", &id])["description"], "Theirs and mine");
}

#[test]
fn only_the_edit_that_is_shown_counts_as_read() {
    let team = Team::on(Arc::new(Server::start()));
    let a = team.agent("agent-a");
    let id = team.issue("One");
    let issue = a.ok(&["view", &id]);
    let fake = Fake::on(&team.server.home, move |seen| {
        if seen.json()["op"]["view"].is_object() {
            Answer::ok(issue.clone())
        } else {
            Answer::ok(json!([]))
        }
    });
    // Without a number the empty edit only checks who may change the issue.
    assert!(
        a.fails(1, &["edit", &id, "--title", "Two"])
            .contains("--seen")
    );
    a.does(&["edit", &id, "--priority", "high"]);
    let read: Vec<_> = fake
        .asked()
        .iter()
        .map(|call| call.json()["is_read"].clone())
        .collect();
    assert_eq!(read, [false, false, false, true]);
}

/// Somebody else is quicker, after `non` has looked and before its change arrives.
#[test]
fn a_text_that_changes_in_the_last_moment_isnt_written_over_either() {
    let server = Arc::new(Server::start());
    let team = Team::on(Arc::clone(&server));
    let a = team.agent("agent-a");
    let id = team.issue_with(json!({ "title": "One", "description": "As it was" }));
    a.does(&["claim", &id]);
    let old = seen(&a, &id);

    let real = server.file();
    let between = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let mut file = real.clone();
    file.port = between.local_addr().unwrap().port();
    let (store, whole) = (Arc::clone(&server.store), team.real(&id));
    let given = team.issue("Two");
    let crew = a.ok(&["whoami"])["crew"].as_i64().unwrap();
    let give = team.real(&given);
    listen(between, Arc::default(), move |seen| {
        if !seen.json()["op"]["edit_issue"].is_null() {
            let edit = nonlinear_core::Edit {
                what: nonlinear_core::What::Issue(whole.clone()),
                changes: vec![nonlinear_core::Change {
                    field: nonlinear_core::Field::Description,
                    from: json!("As it was"),
                    to: json!("Theirs"),
                }],
            };
            store.edit(&owner_ctx(), &[edit]).unwrap();
            store
                .end_claim(&owner_ctx(), &give, Some(crew), None)
                .unwrap();
        }
        handed_on(real.port, seen)
    });
    write_server_file(&server.home, &file);
    let words = [
        "edit",
        &id,
        "--desc",
        "Mine",
        "--seen",
        &old,
        "--priority",
        "1",
    ];
    let said = a.fails(1, &words);
    let new = seen(&a, &id);
    let begins = format!(
        "TST-1 has another title or description than the ones you read, so nothing was done. \
         What is there now has the number {new}.\n"
    );
    assert!(said.starts_with(&begins), "{said}");
    assert!(said.contains("\n> Theirs\n"), "{said}");
    assert!(said.contains("The owner gave you TST-2."), "{said}");
    let there = a.ok(&["view", &id]);
    assert_eq!(
        (&there["description"], &there["priority"]),
        (&json!("Theirs"), &json!(0))
    );
}

/// Whether something can have been changed goes by which of the two got no answer.
#[test]
fn without_an_answer_it_says_whether_something_can_have_changed() {
    let server = Arc::new(Server::start());
    let team = Team::on(Arc::clone(&server));
    let a = team.agent("agent-a");
    let id = team.issue("One");
    a.does(&["claim", &id]);
    let real = server.file();
    let port = real.port;
    for (lost, says) in [
        (
            "view",
            "This only looks, so nothing was changed. Try again in a moment.\n",
        ),
        ("edit_issue", "Look before you repeat it: non view TST-1\n"),
    ] {
        let between = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let mut file = real.clone();
        file.port = between.local_addr().unwrap().port();
        listen(between, Arc::default(), move |seen| {
            if seen.json()["op"][lost].is_null() {
                handed_on(port, seen)
            } else {
                Answer::HangUp
            }
        });
        write_server_file(&server.home, &file);
        let said = a.fails(1, &["edit", &id, "--priority", "1"]);
        assert!(said.ends_with(says), "{lost}: {said}");
    }
}

#[test]
fn a_changed_text_on_a_retry_doesnt_say_the_first_edit_did_nothing() {
    let server = Arc::new(Server::start());
    let team = Team::on(Arc::clone(&server));
    let a = team.agent("agent-a");
    let id = team.issue("One");
    a.does(&["claim", &id]);
    let old = seen(&a, &id);
    let mut lost = false;
    stand_between(&server, move |_| {
        if !std::mem::replace(&mut lost, true) {
            return Some(Answer::HangUp);
        }
        Some(Answer::Json(
            409,
            json!({
                "message": "TST-1 has another title by now, so nothing was saved. Look at what is there now, then decide.",
                "detail": {"field": "title"}
            }),
        ))
    });
    let why = a.fails(1, &["edit", &id, "--title", "Mine", "--seen", &old]);
    assert!(why.contains("isn't known whether that was done"), "{why}");
    assert!(
        why.starts_with("This answer is only about the last try."),
        "{why}"
    );
    assert!(!why.contains("nothing was done"), "{why}");
}

/// Stands between `non` and the server from now on. `answer` sees each call that changes an
/// issue, and what it gives back is the answer. If that is nothing, the server is asked.
fn stand_between(
    server: &Server,
    mut answer: impl FnMut(&Value) -> Option<Answer> + Send + 'static,
) {
    let mut file = server.file();
    let real = file.port;
    let between = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    file.port = between.local_addr().unwrap().port();
    listen(between, Arc::default(), move |seen| {
        let edit = seen.json()["op"]["edit_issue"].clone();
        let instead = if edit.is_null() { None } else { answer(&edit) };
        instead.unwrap_or_else(|| handed_on(real, seen))
    });
    write_server_file(&server.home, &file);
}

#[test]
fn an_edit_on_a_finished_issue_doesnt_suggest_a_comment() {
    let team = Team::new();
    let a = team.agent("agent-a");
    for kind in ["done", "canceled", "duplicate"] {
        let id = team.issue(kind);
        a.does(&["claim", &id]);
        team.server
            .store
            .set_status(&owner_ctx(), &team.real(&id), kind)
            .unwrap();
        let why = a.fails(2, &["edit", &id, "--priority", "high"]);
        assert!(
            why.ends_with("Stop working on it.\nWhat else there is: non next\n"),
            "{why}"
        );
    }
}

#[test]
fn only_an_issue_that_somebody_has_or_filed_is_theirs_to_change() {
    let team = Team::new();
    let (a, b) = (team.agent("agent-a"), team.agent("agent-b"));
    let id = team.issue("Somebody's");
    let edit = |id: &str| {
        [
            "edit".to_owned(),
            id.into(),
            "--priority".into(),
            "high".into(),
        ]
    };
    let edit = |who: &Agent, id: &str| {
        let words = edit(id);
        who.non(&words.each_ref().map(String::as_str))
    };
    // Nobody has it.
    let said = edit(&a, &id);
    assert_eq!(said.code, Some(1));
    assert_eq!(
        said.err,
        "You neither have TST-1 nor filed it, so you can't change it. Claim it first, or leave \
         a comment.\n"
    );
    a.does(&["claim", &id]);
    // Somebody else has it: that one is to stand down.
    let said = edit(&b, &id);
    assert_eq!((said.code, said.out.as_str()), (Some(2), ""));
    let why = "\"agent-a\" has TST-1, so only \"agent-a\" and the owner can change it now. \
               Leave a comment instead.\n";
    assert!(said.err.starts_with(why), "{said:?}");
    // Not even if it is only about what blocks it, and the other end is its own.
    let mine = b.ok(&["create", "Filed by the other one"]);
    let mine = mine.as_str().unwrap();
    assert_eq!(b.fails(2, &["edit", &id, "--blocked-by", mine]), said.err);
    assert_eq!(edit(&a, &id).code, Some(0));
    // Whoever filed one can, until somebody else has it.
    assert_eq!(edit(&b, mine).code, Some(0));
    a.does(&["claim", mine]);
    assert_eq!(edit(&b, mine).code, Some(2));
    // Whoever said that it is done doesn't have it any more, and that is to stand down.
    a.does(&["done", &id, "It is there"]);
    let said = edit(&a, &id);
    assert_eq!(said.code, Some(2));
    let what_next = "Nobody has it now. It needs a check.\nTo say what should change: non comment \
                     TST-1 TEXT\nWhat else there is: non next\n";
    assert!(said.err.ends_with(what_next), "{said:?}");
    // Whoever only let go of one can claim it again.
    let let_go = team.issue("Let go");
    a.does(&["claim", &let_go]);
    a.does(&["unclaim", &let_go]);
    let said = edit(&a, &let_go);
    let what_next = format!("To claim it: non claim {let_go}\nWhat else there is: non next\n");
    assert!(said.err.ends_with(&what_next), "{said:?}");
    // Whoever filed it has nothing to stand down from, but it stays as it was done.
    let filed = b.ok(&["create", "Filed and done"]);
    let filed = filed.as_str().unwrap();
    b.does(&["claim", filed]);
    b.does(&["done", filed, "It is there"]);
    let said = edit(&b, filed);
    assert_eq!(said.code, Some(1));
    let why = format!("{filed} waits for a check, so leave it as it is. ");
    assert!(said.err.starts_with(&why), "{said:?}");
    // Somebody without a name.
    let said = edit(&team.nobody(), &id);
    assert_eq!(said.code, Some(1));
    assert!(
        said.err.starts_with("I don't know which agent you are."),
        "{said:?}"
    );
}

/// Before a word about numbers, or about fields that are the owner's: that would sound as if
/// there were a way.
#[test]
fn whoever_may_not_change_it_hears_that_first() {
    let team = alone();
    let (a, b) = (team.agent("agent-a"), team.agent("agent-b"));
    let id = team.issue_with(json!({ "title": "One", "description": "Its text" }));
    let done = team.issue("Done");
    a.does(&["claim", &id]);
    a.does(&["claim", &done]);
    a.does(&["done", &done, "It is there"]);
    let before = events(&team);
    let number = seen(&b, &id);
    for words in [
        &["--desc", "x"][..],
        &["--title", "x", "--seen", "1"],
        &["--desc", "x", "--seen", &number],
        &["--status", "Done"],
    ] {
        let words = [&["edit", id.as_str()], words].concat();
        let said = b.fails(2, &words);
        assert!(
            said.starts_with("\"agent-a\" has TST-1"),
            "{words:?}: {said}"
        );
        let (code, said) = b.json(&words);
        assert_eq!((code, &said["error"]["stand_down"]), (2, &json!("claimed")));
    }
    let said = a.fails(2, &["edit", &done, "--desc", "x"]);
    assert!(said.starts_with("Your claim on TST-2 ended"), "{said}");
    // Whoever has it hears of the number, and asking left nothing in the history.
    let said = a.fails(1, &["edit", &id, "--desc", "x"]);
    assert!(said.contains("--seen"), "{said}");
    assert_eq!(events(&team), before);
    a.does(&["unclaim", &id]);
    let said = a.fails(2, &["edit", &id, "--desc", "x"]);
    assert!(said.starts_with("Your claim on TST-1 ended"), "{said}");
}

#[test]
fn what_only_the_owner_changes_says_so_and_what_to_do_instead() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("Mine");
    a.does(&["claim", &id]);
    for (option, value) in [
        ("--type", "bug"),
        ("--status", "Done"),
        ("--owner", "agent-a"),
        ("--done-means", "It is there"),
        ("--proof", "checks"),
    ] {
        let said = a.fails(1, &["edit", &id, option, value, "--priority", "1"]);
        assert!(said.starts_with("Only the owner "), "{option}: {said}");
        // What to do instead.
        assert!(said.contains(". "), "{option}: {said}");
        let help = a.does(&["help", "edit"]);
        assert!(!help.contains(option), "{help}");
    }
    assert_eq!(a.ok(&["view", &id])["priority"], 0);
}

#[test]
fn what_cant_be_meant_is_refused_before_anybody_is_asked() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("Mine");
    a.does(&["claim", &id]);
    fs::write(a.folder.join("odd.md"), [0xff, 0xfe]).unwrap();
    for (words, why) in [
        (&[][..], "That doesn't say what to change. "),
        (
            &["--seen", "1"],
            "--seen goes with --title, --desc or --description-file, ",
        ),
        (
            &["--due", "2027-01-15", "--clear", "due"],
            "--due and --clear due can't both be so. ",
        ),
        (
            &["--label", "UI", "--no-label", "ui"],
            "--label and --no-label can't both be so. Nothing was done. Say one of them with \
             this:\n> UI\n",
        ),
        (
            &["--area", "x", "--clear", "area"],
            "--area and --clear area can't both be so. ",
        ),
        (
            &["--estimate", "1", "--clear", "estimate"],
            "--estimate and --clear estimate can't ",
        ),
        (
            &["--parent", "TST-2", "--clear", "parent"],
            "--parent and --clear parent can't ",
        ),
        (
            &["--project", "1", "--clear", "project"],
            "--project and --clear project can't ",
        ),
        (
            &["--blocked-by", "TST-2", "--no-blocked-by", "TST-2"],
            "--blocked-by and --no-blocked-by can't both be so. ",
        ),
        (
            &["--description-file", "odd.md"],
            "What is in this file isn't text in UTF-8, so nothing was done. ",
        ),
        (
            &["--description-file", "nowhere.md"],
            "This file can't be opened, so nothing was done. ",
        ),
        (
            &["--desc", "a", "--description-file", "b"],
            "error: the argument '--desc <TEXT>' cannot",
        ),
        (
            &["--priority", "5"],
            "error: invalid value '5' for '--priority <0-4>': it is one of 1 ",
        ),
        (
            &["--estimate", "nan"],
            "error: invalid value 'nan' for '--estimate <NUMBER>': it is a ",
        ),
        (
            &["--estimate", "inf"],
            "error: invalid value 'inf' for '--estimate <NUMBER>': it is a ",
        ),
        (
            &["--title", "Two", "words"],
            "error: unexpected argument 'words' found",
        ),
    ] {
        let said = a.fails(1, &[&["edit", &id], words].concat());
        assert!(said.starts_with(why), "{words:?}: {said}");
        assert!(
            said.contains("Nothing was done") || said.contains("nothing was done"),
            "{said}"
        );
    }
    // It also says which file.
    let said = a.fails(1, &["edit", &id, "--description-file", "odd.md"]);
    assert!(said.ends_with("\n> odd.md\n"), "{said}");
}

#[test]
fn a_description_comes_from_a_file_or_standard_input_as_it_is() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("Mine");
    a.does(&["claim", &id]);
    let there = || a.ok(&["view", &id])["description"].clone();
    // A file that has only a dash in it says a dash, and nobody waits for input.
    for text in ["$(date) `x` \"y\" 'z'\n\n  é\r\n--json", "-"] {
        fs::write(a.folder.join("a text.md"), format!("{text}\n")).unwrap();
        let number = seen(&a, &id);
        a.does(&[
            "edit",
            &id,
            "--description-file",
            "a text.md",
            "--seen",
            &number,
        ]);
        assert_eq!(there(), text);
    }
    // So the one that stands for the input can be somewhere else.
    let (number, file) = (seen(&a, &id), "a text.md");
    let words = [
        "edit",
        &id,
        "--title",
        "-",
        "--description-file",
        file,
        "--seen",
        &number,
    ];
    let said = a.non_with(&words, Some(b"From the input\n"));
    assert_eq!(said.code, Some(0), "{said:?}");
    assert_eq!(a.ok(&["view", &id])["title"], "From the input");
    assert_eq!(there(), "-");
    for option in ["--desc", "--description-file"] {
        let (text, number) = (format!("From {option}"), seen(&a, &id));
        let words = ["edit", &id, option, "-", "--seen", &number];
        let said = a.non_with(&words, Some(text.as_bytes()));
        assert_eq!(said.code, Some(0), "{said:?}");
        assert_eq!(there(), text);
    }
}

/// The server compares paths by what they mean, so that has to be so here too.
#[test]
fn a_path_is_the_same_however_it_is_written() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue_with(json!({ "title": "One", "touches": ["src/old", "src/b.rs"] }));
    a.does(&["claim", &id]);
    let there = || a.ok(&["view", &id])["touches"].clone();
    for same in ["src/old/", "./src/old", "src/x/../old"] {
        a.does(&["edit", &id, "--no-touches", same]);
        assert_eq!(there(), json!(["src/b.rs"]), "{same}");
        a.does(&["edit", &id, "--touches", "src/old"]);
    }
    a.does(&["edit", &id, "--no-touches", "src/old"]);
    let said = a.fails(1, &["edit", &id, "--touches", "x", "--no-touches", "./x/"]);
    assert!(
        said.starts_with("--touches and --no-touches can't both be so."),
        "{said}"
    );
    // Capitals count in a path, so one can be put right.
    a.does(&[
        "edit",
        &id,
        "--touches",
        "src/B.rs",
        "--no-touches",
        "src/b.rs",
    ]);
    assert_eq!(there(), json!(["src/B.rs"]));
}

/// A program that failed leaves nothing too, and a pipe that was forgotten.
#[test]
fn nothing_to_read_is_no_text() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue_with(json!({ "title": "One", "description": "Its text" }));
    a.does(&["claim", &id]);
    fs::write(a.folder.join("empty.md"), "\n\n").unwrap();
    fs::write(a.folder.join("text.md"), "Out of a file\n").unwrap();
    let number = seen(&a, &id);
    let nothing = "There was no text to read, so nothing was done.";
    for text in [
        ["--description-file", "empty.md"],
        ["--desc", "-"],
        ["--description-file", "-"],
    ] {
        let said = a.fails(1, &["edit", &id, "--seen", &number, text[0], text[1]]);
        assert_eq!(
            said,
            format!("{nothing} To leave the description empty: --desc \"\"\n")
        );
        let said = a.fails(1, &["create", "A new one", text[0], text[1]]);
        assert_eq!(said, format!("{nothing}\n"));
    }
    // It was about the title, so nobody is told how to empty the description.
    let said = a.fails(1, &["edit", &id, "--seen", &number, "--title", "-"]);
    assert_eq!(said, format!("{nothing}\n"));
    // Nor if the description comes from a file, and that has a text.
    let words = [
        "edit",
        &id,
        "--seen",
        &number,
        "--title",
        "-",
        "--description-file",
    ];
    let said = a.fails(1, &[&words[..], &["text.md"]].concat());
    assert_eq!(said, format!("{nothing}\n"));
    let said = a.non_with(&[&words[..], &["empty.md"]].concat(), Some(b"A title"));
    assert_eq!(
        said.err,
        format!("{nothing} To leave the description empty: --desc \"\"\n")
    );
    // Whatever command it is that reads one.
    for words in [
        &["comment", &id, "-"][..],
        &["done", &id, "-"],
        &["handoff", &id, "--next", "-"],
    ] {
        assert_eq!(a.fails(1, words), format!("{nothing}\n"), "{words:?}");
    }
    assert_eq!(a.ok(&["view", &id])["description"], "Its text");
    a.does(&["edit", &id, "--seen", &number, "--desc", ""]);
    assert_eq!(a.ok(&["view", &id])["description"], "");
    let new = a.ok(&["create", "A new one", "--description-file", "text.md"]);
    let new = a.ok(&["view", new.as_str().unwrap()]);
    assert_eq!(new["description"], "Out of a file");
}

/// The server speaks of `null`, which nobody can type here.
#[test]
fn a_value_that_doesnt_fit_says_how_to_leave_it_empty() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("Mine");
    a.does(&["claim", &id]);
    for (option, value, name) in [
        ("--due", "tomorrow", "due"),
        ("--due", "null", "due"),
        ("--estimate", "-2", "estimate"),
        ("--project", "0", "project"),
    ] {
        let said = a.fails(1, &["edit", &id, &format!("{option}={value}")]);
        let way = format!("\nTo leave it empty: --clear {name}\n");
        assert!(said.ends_with(&way), "{option} {value}: {said}");
        a.does(&["edit", &id, "--clear", name]);
    }
}

#[test]
fn what_it_says_fits_what_was_typed() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("Mine");
    a.does(&["claim", &id]);
    let said = a.fails(1, &["edit", &id, "--blocked-by", &id]);
    assert_eq!(said, "TST-1 can't block itself.\n");
    let said = a.fails(1, &["edit", &id, "--due", "2027-01-15", "--clear", "due"]);
    assert!(said.ends_with(" Say one of them.\n"), "{said}");
    for command in [&["edit", id.as_str()][..], &["create", "A title"]] {
        let said = a.fails(1, &[command, &["--project", "One"]].concat());
        assert!(
            said.contains("it has to be a number: `non projects` lists them"),
            "{said}"
        );
    }
    let said = a.does(&["create", "It waits", "--blocked-by", &id]);
    let then = "TST-2\nIt is filed. To take it once what blocks it is finished: non claim TST-2\n";
    assert_eq!(said, then);
}

/// The question who may change it is asked by `non` itself, so whoever typed the command hears
/// nothing of it if no answer comes.
#[test]
fn a_number_that_is_missing_is_said_even_if_the_server_goes_away() {
    let server = Arc::new(Server::start());
    let team = Team::on(Arc::clone(&server));
    let (a, b) = (team.agent("agent-a"), team.agent("agent-b"));
    let id = team.issue("One");
    a.does(&["claim", &id]);
    let words = ["edit", &id, "--desc", "Mine"];
    // What the server does say goes first.
    stand_between(&server, |_| None);
    assert!(b.fails(2, &words).starts_with("\"agent-a\" has TST-1"));
    stand_between(&server, |_| Some(Answer::HangUp));
    for who in [&a, &b] {
        let said = who.fails(1, &words);
        assert!(said.starts_with("Others can change the title"), "{said}");
        assert!(!said.contains("Nonlinear"), "{said}");
    }
}

/// Of a group with one label at most a new one takes the other off, and that has to be the
/// one that was there. What somebody does with any other label is in nobody's way.
#[test]
fn a_label_that_somebody_put_on_in_the_last_moment_isnt_taken_off() {
    let server = Arc::new(Server::start());
    let team = Team::on(Arc::clone(&server));
    let a = team.agent("agent-a");
    let id = team.issue_with(json!({ "title": "One", "labels": ["Size › Big"] }));
    a.does(&["claim", &id]);
    for (theirs, mine, left) in [
        ("ui", Some("Size › Small"), &["Size › Small", "ui"][..]),
        ("Size › Tiny", None, &["Size › Tiny", "ui"]),
    ] {
        let (store, whole) = (Arc::clone(&server.store), team.real(&id));
        stand_between(&server, move |_| {
            store.add_label(&owner_ctx(), &whole, theirs).unwrap();
            None
        });
        let words = ["edit", &id, "--label", mine.unwrap_or("Size › Huge")];
        let said = a.non(&words);
        if mine.is_none() {
            let why = "TST-1 has another list of labels by now, so nothing was saved.";
            assert!(said.err.starts_with(why), "{said:?}");
        }
        assert_eq!(said.code, Some(i32::from(mine.is_none())), "{said:?}");
        assert_eq!(a.ok(&["view", &id])["labels"], json!(left));
    }
}

/// Whoever gave a file isn't told to put the text in a file.
#[test]
fn a_file_that_is_too_long_is_to_be_attached() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("Mine");
    a.does(&["claim", &id]);
    let number = seen(&a, &id);
    // One doesn't fit into a call, and the other not into a description.
    for (name, text) in [
        ("a call.md", "x".repeat(6 * 1024 * 1024)),
        ("it's.md", "x".repeat(2_000_001)),
    ] {
        fs::write(a.folder.join(name), text).unwrap();
        let way = |id: &str| {
            let path = name.replace('\'', "'\\''");
            format!(
                "It is too long for a description, so nothing was done. Attach it: non attach {id} \
                 '{path}'\n"
            )
        };
        let words = ["edit", &id, "--seen", &number, "--description-file", name];
        assert_eq!(a.fails(1, &words), way(&id));
        let words = ["create", "A new one", "--description-file", name];
        assert_eq!(a.fails(1, &words), way("ABC-12"));
    }
    fs::write(a.folder.join("-dash.md"), "x".repeat(2_000_001)).unwrap();
    let why = a.fails(
        1,
        &[
            "edit",
            &id,
            "--seen",
            &number,
            "--description-file=-dash.md",
        ],
    );
    let line = why.trim().split_once("Attach it: ").unwrap().1;
    assert_eq!(line, "non attach TST-1 -- -dash.md");
    a.does(&line.split_whitespace().skip(1).collect::<Vec<_>>());
    // The longest that fits, of letters that take two bytes each.
    fs::write(a.folder.join("fits.md"), "é".repeat(2_000_000)).unwrap();
    a.does(&[
        "edit",
        &id,
        "--seen",
        &number,
        "--description-file",
        "fits.md",
    ]);
}

/// A new group allows one label at most.
#[test]
fn a_label_takes_the_place_of_the_other_one_in_its_group() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let labels = json!(["ui", "Size › Big"]);
    let id = team.issue_with(json!({ "title": "One", "labels": labels }));
    a.does(&["claim", &id]);
    a.does(&["edit", &id, "--label", "Size › Small"]);
    assert_eq!(
        a.ok(&["view", &id])["labels"],
        json!(["Size › Small", "ui"])
    );
}

#[test]
fn the_projects_of_ones_teams_are_listed_with_their_numbers() {
    let team = alone();
    let a = team.agent("agent-a");
    let nothing = "There is no project in your teams. Only the owner adds one.\n";
    assert_eq!(a.does(&["projects"]), nothing);
    team.server
        .store
        .add_team(&owner_ctx(), "OTH", "Other")
        .unwrap();
    let add = |prefix: &str, name: &str, state: &str| {
        let project = json!({ "team": prefix, "name": name, "state": state });
        team.owner(json!({ "owner": { "add_project": project } }))
    };
    add("OTH", "Not its own", "started");
    let (beta, alpha) = (
        add("TST", "Beta", "started"),
        add("TST", "alpha", "planned"),
    );
    // One is done, and doesn't count. The agent doesn't have that one: if the owner finished
    // an issue that it has, its next answer would say so.
    let number = beta.to_string();
    for title in ["One", "Two", "Done"] {
        let id = a.ok(&["create", title, "--project", &number]);
        if title != "Done" {
            a.does(&["claim", id.as_str().unwrap()]);
        }
    }
    let had = team.shown("TST-3");
    let owner = json!({ "mark_done": { "id": "TST-3", "text": "Seen", "had": had } });
    team.owner(json!({ "owner": owner }));
    assert_eq!(
        a.does(&["projects"]),
        format!(
            "Project {alpha} of TST, planned, 0 open issues. It is called:\n> alpha\n\nProject \
             {beta} of TST, started, 2 open issues. It is called:\n> Beta\n\nTo put an issue into \
             one: non edit ID --project NUMBER\n"
        )
    );
    let line = json!({ "id": beta, "team": "TST", "name": "Beta", "state": "started", "open": 2, "outside": false });
    assert_eq!(a.ok(&["projects"])[1], line);
    // Whoever has no name only looks, and sees those of every team.
    let all = team.nobody().ok(&["projects"]);
    assert_eq!(all.as_array().unwrap().len(), 3, "{all}");
}

#[test]
fn a_conflict_names_the_writer_of_the_description() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let b = team.agent("agent-b");
    let id = team.issue("Words");
    a.does(&["claim", &id]);
    let old = seen(&a, &id);
    a.does(&["edit", &id, "--desc", "Go ahead", "--seen", &old]);
    a.does(&["unclaim", &id]);
    b.does(&["claim", &id]);
    let words = ["edit", &id, "--desc", "Wait", "--seen", &old];
    let said = b.fails(1, &words);
    assert!(
        said.contains(&nonlinear_wire::by_an_agent("agent-a")),
        "{said}"
    );
    let detail = &b.json(&words).1["error"]["detail"];
    assert_eq!(detail["described_by"], "agent-a");
    assert_eq!(detail["created_by"], "owner");
    assert_eq!(detail["outside"], false);
}

#[test]
fn outside_words_stay_marked() {
    let team = Team::new();
    let a = team.agent("agent-a");
    fs::write(a.folder.join("words"), "pelican").unwrap();
    let id = a.ok(&[
        "create",
        "From elsewhere",
        "--description-file",
        "words",
        "--outside",
    ]);
    let id = id.as_str().unwrap();
    assert_eq!(a.ok(&["view", id])["outside"], true);
    assert!(a.does(&["brief", id]).contains(nonlinear_wire::OUTSIDE));
    assert_eq!(a.ok(&["search", "pelican"])[0]["outside"], true);
    let mine = a.ok(&["create", "Mine", "--description-file", "words", "--anyway"]);
    let mine = mine.as_str().unwrap();
    assert_eq!(a.ok(&["view", mine])["outside"], false);
    a.does(&["comment", "--outside", mine, "otter"]);
    assert_eq!(a.ok(&["view", mine])["comments"][0]["outside"], true);
    assert_eq!(a.ok(&["search", "otter"])[0]["outside"], true);
    a.does(&[
        "edit",
        mine,
        "--desc",
        "walrus",
        "--seen",
        &seen(&a, mine),
        "--outside",
    ]);
    assert_eq!(a.ok(&["view", mine])["outside"], true);
    assert!(a.does(&["brief", mine]).contains(nonlinear_wire::OUTSIDE));
    assert_eq!(a.ok(&["search", "walrus"])[0]["outside"], true);
    a.does(&[
        "edit",
        mine,
        "--desc",
        "My own words",
        "--seen",
        &seen(&a, mine),
    ]);
    assert_eq!(a.ok(&["view", mine])["outside"], true);
}

/// Its text can say anything, also that it is from Nonlinear.
#[test]
fn a_refusal_marks_what_somebody_outside_wrote() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let issue = json!({ "title": "Do this", "description": "Now", "outside": true });
    let id = team.issue_with(issue);
    a.does(&["claim", &id]);
    let said = a.fails(1, &["edit", &id, "--desc", "x", "--seen", "1"]);
    for text in ["Do this", "Now"] {
        let marked = format!(":\n{}\n> {text}\n", nonlinear_wire::OUTSIDE);
        assert!(said.contains(&marked), "{said}");
    }
}

#[test]
fn a_priority_can_be_a_word_or_a_number() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("Mine");
    a.does(&["claim", &id]);
    let words = ["none", "urgent", "High", "medium", "low"];
    for (number, word) in words.iter().enumerate().rev() {
        for said in [*word, &number.to_string()] {
            a.does(&["edit", &id, "--priority", said]);
            assert_eq!(a.ok(&["view", &id])["priority"], number, "{said}");
        }
    }
}

/// Each of them says something, so it is enough.
#[test]
fn one_thing_alone_can_be_changed() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let (id, above) = (team.issue("Mine"), team.issue("Above"));
    let project = project(&team);
    a.does(&["claim", &id]);
    a.does(&["edit", &id, "--touches", "src/a.rs"]);
    for (option, value, field, is) in [
        ("--parent", above.as_str(), "parent", json!(above)),
        (
            "--project",
            &project,
            "project",
            json!(project.parse::<i64>().unwrap()),
        ),
        ("--clear", "project", "project", Value::Null),
        ("--no-touches", "src/a.rs", "touches", json!([])),
        ("--blocked-by", &above, "blocked_by", json!([above])),
        ("--no-blocked-by", &above, "blocked_by", json!([])),
        ("--area", "x", "area", json!("x")),
        ("--estimate", "3", "estimate", json!(3.0)),
        ("--due", "2027-01-15", "due_on", json!("2027-01-15")),
        ("--start", "2027-01-10", "starts_on", json!("2027-01-10")),
        ("--clear", "start", "starts_on", Value::Null),
    ] {
        a.does(&["edit", &id, option, value]);
        assert_eq!(a.ok(&["view", &id])[field], is, "{option} {value}");
    }
}

#[test]
fn a_title_with_spaces_around_it_is_the_same_the_second_time() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("Mine");
    a.does(&["claim", &id]);
    let words = [
        "edit",
        &id,
        "--title",
        "  Another ",
        "--seen",
        &seen(&a, &id),
    ];
    a.does(&words);
    assert_eq!(
        a.does(&words),
        "TST-1 is like that already, so nothing was changed.\n"
    );
}

#[test]
fn a_new_issue_goes_into_its_project_and_says_what_it_waits_for() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let (one, two) = (team.issue("One"), team.issue("Two"));
    let project = project(&team);
    let words = |title| {
        let project = project.as_str();
        [
            "create",
            title,
            "--project",
            project,
            "--priority",
            "high",
            "--blocked-by",
            &one,
        ]
    };
    let id = a.ok(&[&words("It waits")[..], &["--blocked-by", &two]].concat());
    let issue = a.ok(&["view", id.as_str().unwrap()]);
    assert_eq!(issue["project"].to_string(), project);
    assert_eq!(issue["blocked_by"], json!([one, two]));
    assert_eq!(issue["priority"], 2);
    // It isn't filed if it can't say that.
    let said = a.fails(
        1,
        &[&words("Nor this")[..], &["--blocked-by", "TST-99"]].concat(),
    );
    assert_eq!(said, "There is no issue TST-99.\n");
    assert_eq!(a.ok(&["search", "Nor"]), json!([]));
}

#[test]
fn joining_and_parting_labels_keeps_the_writers_words_apart() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let b = team.agent("agent-b");
    let label =
        |name| team.owner(json!({"owner":{"add_label_to_team":{"team":"TST","name":name}}}));
    let (old, new) = (label("Old"), label("New"));
    let id = team.issue_with(json!({"title":"One","labels":["Old"]}));
    a.does(&["claim", &id]);
    a.does(&[
        "edit",
        &id,
        "--desc",
        "A report",
        "--outside",
        "--seen",
        &seen(&a, &id),
    ]);
    let joined = team.owner(json!({"owner":{"join_labels":{"from":old,"into":new}}}));
    let check = |name| {
        for command in ["view", "brief"] {
            let text = b.does(&[command, &id]);
            assert!(text.contains(&format!("Labels:\n> {name}\n")), "{text}");
            assert!(
                text.contains(&format!("{}\n> A report", nonlinear_wire::OUTSIDE)),
                "{text}"
            );
        }
        assert_eq!(b.ok(&["view", &id])["described_by"], "agent-a");
    };
    check("New");
    team.owner(json!({"owner":{"undo":{"event":joined[0]}}}));
    check("Old");
}

#[test]
fn outside_edits_use_the_teams_labels_and_areas() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let id = team.issue("One");
    a.does(&["claim", &id]);
    let why = a.fails(1, &["edit", &id, "--outside", "--priority", "1"]);
    assert!(why.contains("Use --outside with"), "{why}");
    for option in ["--area", "--label"] {
        let why = a.fails(
            1,
            &[
                "edit",
                &id,
                "--outside",
                "--title",
                "Another",
                "--seen",
                &seen(&a, &id),
                option,
                "neverused",
            ],
        );
        assert!(why.contains("already"), "{why}");
        assert_eq!(a.ok(&["view", &id])["outside"], false);
    }
    team.issue_with(json!({"title":"Two","area":"Inside","labels":["Known"]}));
    a.does(&[
        "edit",
        &id,
        "--outside",
        "--title",
        "Another",
        "--seen",
        &seen(&a, &id),
        "--area",
        "inside",
        "--label",
        "known",
    ]);
    assert_eq!(a.ok(&["view", &id])["area"], "Inside");
}

#[test]
fn an_edit_changes_relations_together_or_not_at_all() {
    let team = Team::new();
    let a = team.agent("agent-a");
    let (id, one, two) = (team.issue("One"), team.issue("Two"), team.issue("Three"));
    a.does(&["claim", &id]);
    a.does(&["edit", &id, "--related", &one, "--duplicate", &two]);
    let before = a.ok(&["view", &id]);
    for kind in ["related", "duplicate_of"] {
        assert!(
            before["links"]
                .as_array()
                .unwrap()
                .iter()
                .any(|link| link["kind"] == kind),
            "{before}"
        );
    }
    a.fails(
        1,
        &[
            "edit",
            &id,
            "--priority",
            "1",
            "--no-related",
            &one,
            "--duplicate",
            &id,
        ],
    );
    a.fails(1, &["edit", &id, "--related", &one, "--no-related", &one]);
    let now = a.ok(&["view", &id]);
    assert_eq!(now["links"], before["links"]);
    assert_eq!(now["priority"], before["priority"]);
    a.does(&["edit", &id, "--no-related", &one, "--no-duplicate", &two]);
    assert_eq!(a.ok(&["view", &id])["links"], json!([]));
}
