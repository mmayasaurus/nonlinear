//! A backup that Nonlinear made by itself is put into a new folder by hand, as the text for
//! people says. A server that is started there has everything, and agents go on working on it.
//!
//! The text is about going back in the same folder. Here the folder is a new one, as on another
//! Mac. So there is nothing to move away first, and nothing there but what the backup has.
//!
//! What is in the trash belongs into `some_of_everything`, once something can be put there. So
//! does the way back out of it, on the restored side.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::Row;
use rusqlite::types::Value as Cell;
use serde_json::{Value, json};

use common::kept::{files_are_whole, fits_together};
use common::running::{DATABASE, Place, Running, copy_folder};
use common::{Agent, Look};

const TEXT: &str = include_str!("../../core/src/before_start_read_me.txt");

/// What is done here has to be in the text, wherever its lines end.
fn says(words: &str) {
    let text = TEXT.split_whitespace().collect::<Vec<_>>().join(" ");
    assert!(text.contains(words), "it no longer says: {words}");
}

fn owner(server: &Running, op: Value) -> Value {
    let (status, answer) = server.ask(op.clone());
    assert_eq!(status, 200, "{op}: {answer}");
    answer["ok"].clone()
}

/// What there is to go back to.
struct Made {
    /// The issue that has everything, and that `agent-a` is working on.
    whole: String,
    /// One that nobody has.
    free: String,
    /// The attached files, by the attachment's number and the version.
    files: BTreeMap<(i64, i64), Vec<u8>>,
}

/// Makes some of everything that Nonlinear keeps.
fn some_of_everything(server: &Running, place: &Place) -> Made {
    assert_eq!(server.add_team("TST").0, 200);
    assert_eq!(server.add_team("OTH").0, 200);
    let project = json!({ "team": "TST", "name": "A project", "goal": "To be there again" });
    let project = owner(server, json!({ "owner": { "add_project": project } }));
    let status = json!({ "team": "TST", "name": "Being tried", "kind": "progress" });
    owner(server, json!({ "owner": { "add_status": status } }));

    let [a, b] = ["agent-a", "agent-b"].map(|name| {
        let new = json!({ "name": name, "family": name, "teams": ["TST", "OTH"] });
        owner(server, json!({ "owner": { "add_crew": new } }));
        let agent = Agent::at(place, Some(name));
        agent.ok(&["sign-on"]);
        agent
    });
    let about = json!([
        { "field": "orchestrator", "from": null, "to": "agent-b" },
        { "field": "labels", "from": null, "to": { "add": ["Kind › Big"], "remove": [] } },
    ]);
    let edit = json!([{ "what": { "project": project }, "changes": about }]);
    owner(server, json!({ "edit": edit }));
    let new = |title: &str, options: &[&str]| {
        let id = a.ok(&[&["create", title], options].concat());
        id.as_str().unwrap().to_owned()
    };
    let title = "A whole issue, with \"quotes\", é and 漢字";
    let about = "The first line\n\n- and a list";
    let [again, nothing] = ["It is there again", "Nothing is missing"];
    #[rustfmt::skip]
    let whole = new(title, &[
        "--team", "TST", "--type", "feature", "--area", "backups", "--priority", "2", "--desc", about,
        "--label", "Size › Big", "--platform", "macOS", "--touches", "src/a.rs",
        "--done-means", again, "--done-means", nothing,
    ]);
    let plain = ["--team", "TST"];
    let to_check = ["--team", "TST", "--type", "feature"];
    let part = new("A part of it", &["--team", "TST", "--parent", &whole]);
    let blocked = new("Blocked by the part", &plain);
    let chore = new("A chore", &["--team", "TST", "--type", "chore"]);
    let checked = new("Work that passes its check", &to_check);
    let sent_back = new("Work that is sent back", &to_check);
    let waits = new("Work that waits for a check", &to_check);
    let stuck = new("Stuck and let go of", &plain);
    let other = new("In another team", &["--team", "OTH"]);
    let moved = new("Moved to another team", &plain);
    let free = new("Nobody has this one", &plain);

    let relate = |from: &str, kind: &str, to: &str| {
        let op = json!({ "relate": { "from": from, "kind": kind, "to": to } });
        owner(server, op);
    };
    relate(&part, "blocks", &blocked);
    relate(&other, "related", &whole);
    let changes = json!([
        { "field": "project", "from": null, "to": project },
        { "field": "due_on", "from": null, "to": "2027-01-31" },
        { "field": "estimate", "from": null, "to": 3 },
        { "field": "flagged", "from": false, "to": true },
        { "field": "owners", "from": null, "to": { "add": ["owner", "agent-b"], "remove": [] } },
    ]);
    let edit = json!([{ "what": { "issue": whole }, "changes": changes }]);
    owner(server, json!({ "edit": edit }));
    let move_it = json!({ "ids": [moved], "team": "OTH" });
    owner(server, json!({ "owner": { "move_to_team": move_it } }));

    // What is in the files: nothing at all, words, and every byte there is, a lot of times.
    let mut files = BTreeMap::new();
    let every_byte: Vec<u8> = (0..=255).cycle().take(3_000_000).collect();
    for (name, bytes) in [
        ("empty.txt", Vec::new()),
        ("notes.txt", b"the first version".to_vec()),
        ("notes.txt", b"the second version".to_vec()),
        ("with every byte é.bin", every_byte),
    ] {
        fs::write(a.folder.join(name), &bytes).unwrap();
        let attached = a.ok(&["attach", &whole, name]);
        let number = |field: &str| attached[field].as_i64().unwrap();
        files.insert((number("id"), number("version")), bytes);
    }
    let (file, _) = *files.keys().next_back().unwrap();

    a.ok(&["ask", &chore, "Was this answered in chat?"]);
    a.ok(&["ask", "answered", &chore, "Yes, in chat"]);
    let project = project.to_string();
    let fact = "A fact that others should know";
    a.ok(&["learn", fact, "--source", &whole, "--project", &project]);

    a.ok(&["claim", &chore]);
    a.ok(&["done", &chore, "It is done"]);
    for (id, verdict) in [(&checked, "--pass"), (&sent_back, "--fail")] {
        a.ok(&["claim", id]);
        a.ok(&["done", id, "It should work"]);
        b.ok(&["claim", id]);
        b.ok(&["check", id, verdict, "This is what was found"]);
    }
    a.ok(&["claim", &waits]);
    a.ok(&["done", &waits, "Somebody has to look at it"]);
    b.ok(&["claim", &stuck]);
    b.ok(&["stuck", &stuck, "Three tries, and nothing helps"]);
    b.ok(&["unclaim", &stuck, "Somebody else has to try"]);
    b.ok(&["resolve", &free, "How it could be done"]);

    // Last, because this one is still being worked on when the backup is made.
    let file = file.to_string();
    #[rustfmt::skip]
    let commands: [&[&str]; 6] = [
        &["claim", &whole],
        &["comment", &whole, "A comment\nof two lines"],
        &["prove", &whole, "It was seen", "--line", "1", "--file", &file],
        &["prove", &whole, "And in a comment too", "--file", &file],
        &["handoff", &whole, "--tried", "One way", "--works", "Another", "--next", "The rest",
          "--branch", "a-branch"],
        &["ask", &whole, "Which one?", "--choice", "This", "--choice", "That", "--pick", "That",
          "--reason", "It is better", "--meanwhile", "Going on"],
    ];
    for command in commands {
        a.ok(command);
    }
    let answered = a.ok(&["ask", &whole, "Is this answered?"]);
    let answer = json!({ "ask": answered, "answer": "Yes, it is" });
    owner(server, json!({ "owner": { "answer": answer } }));
    Made { whole, free, files }
}

/// Everything that `non` shows somebody who only looks, by the command.
fn all_that_shows(place: &Place) -> BTreeMap<String, Value> {
    let reader = Agent::at(place, None);
    let list = reader.ok(&["list", "--limit", "0"]);
    let mut all = BTreeMap::new();
    // The finished ones aren't in the list, and an ID from another team still finds its issue.
    for team in ["TST", "OTH"] {
        for number in 1.. {
            let id = format!("{team}-{number}");
            let (code, view) = reader.json(&["view", &id]);
            if code != Some(0) {
                assert_eq!(view["error"]["message"], format!("There is no issue {id}."));
                break;
            }
            all.insert(format!("view {id}"), view["ok"].clone());
            all.insert(format!("comments {id}"), reader.ok(&["comments", &id]));
        }
    }
    all.insert("list".into(), list);
    for command in [
        &["areas"][..],
        &["ask", "list"],
        &["search", "answered"],
        &["search", "fact", "others"],
        &["search", "漢字"],
    ] {
        all.insert(command.join(" "), reader.ok(command));
    }
    all
}

/// By when it was created, because the time in its name is UTC.
fn newest_backup(data: &Path) -> PathBuf {
    let backups = fs::read_dir(data.join("backups")).unwrap();
    let backups = backups.map(|entry| {
        let entry = entry.unwrap();
        (entry.metadata().unwrap().created().unwrap(), entry.path())
    });
    // The attached files of all backups lie beside them.
    let backups = backups.filter(|(_, path)| !path.ends_with("files"));
    backups.max().unwrap().1
}

#[test]
fn a_backup_that_is_put_into_a_new_folder_has_everything() {
    let old = Place::new();
    let mut server = Running::start(&old.top);
    server.is_quiet();
    let Made { whole, free, files } = some_of_everything(&server, &old);
    server.stops();
    // Nonlinear makes the next one by itself after an hour, or at a start if there is none.
    old.takes_away("backups");
    let mut server = Running::start(&old.top);
    server.is_quiet();

    // On the new side there is nothing yet but an empty folder.
    let new = Place::new();
    fs::create_dir(&new.data).unwrap();
    says("Take nonlinear.db from the newest backup");
    says("Copy what belongs together into the data folder.");
    let backup = newest_backup(&old.data);
    fs::copy(backup.join(DATABASE), new.data.join(DATABASE)).unwrap();
    says("look into the folder \"backups\": the folder \"files\" in there has the attached files.");
    says("Copy the one from \"backups\", or from the second folder, into its place");
    copy_folder(&old.data.join("backups/files"), &new.data.join("files"));
    says("Start Nonlinear.");
    let restored = Running::start(&new.top);

    // Both run now, and somebody who only looks sees the same in both.
    let (was, is) = (all_that_shows(&old), all_that_shows(&new));
    assert_eq!(
        was.keys().collect::<Vec<_>>(),
        is.keys().collect::<Vec<_>>()
    );
    for (command, was) in &was {
        assert_eq!(was, &is[command], "non {command}");
    }
    let reader = Agent::at(&new, None);
    for ((file, version), bytes) in &files {
        let [file, version] = [file, version].map(i64::to_string);
        let to = reader.folder.join(format!("{file}, version {version}"));
        let words = [
            "save",
            &file,
            "--version",
            &version,
            "--to",
            to.to_str().unwrap(),
        ];
        reader.ok(&words);
        let saved = fs::read(&to).unwrap();
        assert!(saved == *bytes, "file {file}, version {version}");
    }
    server.stops();
    restored.stops();
    is_the_same(&Look::at(&backup), &Look::at(&new.data));

    // The agents are where they were, and only Nonlinear's data folder is another one.
    let restored = Running::start(&new.top);
    let [a, b] = ["agent-a", "agent-b"].map(|name| Agent::at(&old, Some(name)).with_data_in(&new));
    assert_eq!(is[&format!("view {whole}")]["claim"]["crew"], "agent-a");
    let mine = a.ok(&["mine"]);
    assert_eq!(mine[0]["id"], whole, "{mine}");
    a.ok(&["comment", &whole, "Going on where the backup was made"]);
    b.ok(&["sign-on"]);
    let said = b.says(&["claim", &whole]);
    assert_eq!(said.code, Some(2), "{said:?}");
    assert!(
        said.err.starts_with(&format!("\"agent-a\" has {whole}, ")),
        "{said:?}"
    );
    let claim = b.ok(&["claim", &free]);
    assert_eq!(claim["already_yours"], false);
    // No number is given out a second time, also not the one of the issue that was moved away.
    let next = b.ok(&["create", "The next one", "--team", "TST"]);
    let there = is.keys().filter(|command| command.starts_with("view TST-"));
    assert_eq!(next, format!("TST-{}", there.count() + 1));
    restored.stops();
    let look = Look::at(&new.data);
    fits_together(&look);
    files_are_whole(&look);
}

/// Every row of the backup is there, also of what `non` doesn't show, and nothing else but what
/// a start in a new folder makes: new keys for the agents, because no backup has the old ones.
fn is_the_same(backup: &Look, new: &Look) {
    let rows = |look: &Look, table: &str| {
        let sql = match table {
            // The old key of each agent has ended, and it has a new one.
            "crew_keys" => "SELECT id, crew_id, hash, created_at FROM crew_keys ORDER BY id",
            // When Nonlinear was last there.
            "settings" => "SELECT * FROM settings WHERE key <> 'last_tick'",
            table => &format!("SELECT * FROM {table} ORDER BY 1, 2"),
        };
        let mut statement = look.conn.prepare(sql).unwrap();
        let columns = statement.column_count();
        let row = |row: &Row| (0..columns).map(|at| row.get::<_, Cell>(at)).collect();
        let rows = statement.query_map([], row).unwrap();
        rows.collect::<Result<Vec<Vec<Cell>>, _>>().unwrap()
    };
    let tables = "SELECT name FROM sqlite_schema
                  WHERE type = 'table' AND name NOT LIKE 'search_%' AND name NOT LIKE 'sqlite_%'";
    for table in backup.texts(tables) {
        let (was, is) = (rows(backup, &table), rows(new, &table));
        // The settings of the window can only be made in it.
        let is_empty = was.is_empty() && !["prefs", "settings"].contains(&&*table);
        assert!(
            !is_empty,
            "nothing is in {table}: put something there in `some_of_everything`"
        );
        let more = match &*table {
            "crew_keys" | "events" => 2,
            _ => 0,
        };
        assert_eq!(is.len(), was.len() + more, "{table}");
        assert_eq!(is[..was.len()], was, "{table}");
    }
    let last = new.texts("SELECT kind FROM events ORDER BY id DESC LIMIT 2");
    assert_eq!(last, ["crew.key", "crew.key"]);
}
