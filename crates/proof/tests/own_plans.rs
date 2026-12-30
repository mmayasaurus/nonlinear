//! `scripts/bring-plans.py` brings the plans of Nonlinear into a real server, by the real `non`.
//! The projects are made as the owner makes them, and the script works as an agent on its shift.
//!
//! Two small projects are enough for each pull request. All of them, which is hundreds of issues:
//!
//! ```sh
//! cargo test -p nonlinear-proof --locked --test own_plans -- --ignored --nocapture
//! ```
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Instant;

use serde_json::{Value, json};

use common::running::{Place, Running};
use common::{Agent, Said, non_program};

const REPOSITORY: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../..");
/// It has questions for the owner, and nothing of it waits for the other one.
const WINDOWS: &str = "Nonlinear on Windows";
/// A task of it waits for one of the window.
const COPY: &str = "Practice, with a copy from Linear";
const WINDOW: &str = "The window";
const WINDOWS_PLAN: &str = "2026-12-29-stage-15-windows.md";

/// A server, an agent on its shift, and a copy of the plans that can be changed.
struct Board {
    server: Running,
    agent: Agent,
    plans: PathBuf,
    /// Its folder goes when this goes.
    place: Place,
}

impl Board {
    fn new() -> Board {
        let place = Place::new();
        let server = Running::start(&place.top);
        assert_eq!(server.add_team("TST").0, 200);
        let agent = Agent::new(&server, &place, "agent-a");
        agent.ok(&["sign-on"]);
        let plans = place.top.join("plans");
        fs::create_dir(&plans).unwrap();
        let theirs = Path::new(REPOSITORY).join("docs/superpowers/plans");
        for file in fs::read_dir(theirs).unwrap() {
            let file = file.unwrap();
            if file.path().extension().is_some_and(|kind| kind == "md") {
                fs::copy(file.path(), plans.join(file.file_name())).unwrap();
            }
        }
        Board {
            server,
            agent,
            plans,
            place,
        }
    }

    fn owner(&self, op: Value) -> Value {
        let (status, answer) = self.server.ask(op.clone());
        assert_eq!(status, 200, "{op}: {answer}");
        answer["ok"].clone()
    }

    fn adds_project(&self, name: &str, goal: &str) {
        self.adds_project_to("TST", name, goal);
    }

    fn adds_project_to(&self, team: &str, name: &str, goal: &str) {
        let project = json!({ "team": team, "name": name, "goal": goal });
        self.owner(json!({ "owner": { "add_project": project } }));
    }

    fn runs(&self, words: &[&str]) -> Said {
        self.runs_from(&Path::new(REPOSITORY).join("scripts/bring-plans.py"), words)
    }

    /// The same with a copy of the script, for what stands in the script itself.
    fn runs_from(&self, script: &Path, words: &[&str]) -> Said {
        let mut command = self.agent.command_of("python3", &[]);
        let output = command
            .env("PATH", std::env::var_os("PATH").unwrap())
            .arg(script)
            .arg("--plans")
            .arg(&self.plans)
            .args(["--non", non_program()])
            .args(words)
            .output()
            .unwrap();
        Said {
            code: output.status.code(),
            out: String::from_utf8(output.stdout).unwrap(),
            err: String::from_utf8(output.stderr).unwrap(),
        }
    }

    /// Runs it for these projects, and gives back what it said. It has to work.
    fn brings(&self, projects: &[&str]) -> String {
        let only = projects.iter().flat_map(|name| ["--only", *name]);
        let words: Vec<&str> = ["--do"].into_iter().chain(only).collect();
        let said = self.runs(&words);
        assert_eq!(said.code, Some(0), "{said:?}");
        said.out
    }

    /// Puts another line in the place of the first one that begins so, in the copy of the plans.
    /// By its beginning, because the plans themselves change all the time.
    fn changes(&self, file: &str, begins: &str, to: &str) {
        self.changes_after(file, "", begins, to);
    }

    /// The same for the first one behind a heading.
    fn changes_after(&self, file: &str, heading: &str, begins: &str, to: &str) {
        let path = self.plans.join(file);
        let text = fs::read_to_string(&path).unwrap();
        let mut lines: Vec<&str> = text.split('\n').collect();
        let from = lines.iter().position(|line| line.starts_with(heading));
        let from = from.unwrap_or_else(|| panic!("{file} has no line {heading}"));
        let place = lines[from..]
            .iter()
            .position(|line| line.starts_with(begins));
        let place = place.unwrap_or_else(|| panic!("{file} has no line that begins: {begins}"));
        lines[from + place] = to;
        fs::write(path, lines.join("\n")).unwrap();
    }

    /// Gives two tasks questions and lines of their own in the copy, whatever the plans have by now.
    fn asks_and_says(&self) {
        let path = self.plans.join("issues.md");
        let text = fs::read_to_string(&path).unwrap();
        let (rows, sections) = text.split_once("\n### ").unwrap();
        let theirs = |section: &&str| !section.starts_with("15/");
        let sections = sections.split("\n### ").filter(theirs);
        let ours = "15/1\n\n- For: Nobody has to guess what it does there.\n\
             - Done: Each question has an answer.\n- Done: What failed is mended.\n\
             - Done: The owner has tried it on their own computer.\n- Question 1: Which kind of computer does it have to run on?\n\
             - Pick: An ordinary one\n- Choice: Every one\n- Because: Most people have it.\n\
             - Question 2: May it be tried for an hour?\n- Pick: Yes\n- Choice: No\n\n\
             ### 15/8\n\n- Done: Every test runs there.\n- Done: It takes no longer.\n\
             - Done: What can't run there is named.\n\n\
             ### 15/6\n\n- Done: A command works there as it does here.\n\
             - Done: The owner has used the board there for an hour.\n\n\
             ### 15/10\n\n- Done: The owner has used all of it there.\n";
        let all: Vec<&str> = [rows, ours].into_iter().chain(sections).collect();
        fs::write(path, all.join("\n### ")).unwrap();
    }

    /// Everything that the script brought, by the task, such as `15 1`.
    fn issues(&self) -> BTreeMap<String, Value> {
        self.issues_of("TST")
    }

    fn issues_of(&self, team: &str) -> BTreeMap<String, Value> {
        let hits = self.agent.ok(&["search", "--limit", "0", "bringplans"]);
        let hits = hits.as_array().unwrap().iter();
        let theirs = |hit: &&Value| hit["id"].as_str().unwrap().starts_with(&format!("{team}-"));
        hits.filter(theirs)
            .map(|hit| {
                let view = self.agent.ok(&["view", hit["id"].as_str().unwrap()]);
                let text = view["description"].as_str().unwrap();
                let mark = text.rsplit("bringplans ").next().unwrap();
                let task: Vec<&str> = mark.split(' ').take(2).collect();
                (task.join(" "), view)
            })
            .collect()
    }
}

fn ends_with(out: &str, says: &str) {
    assert!(out.trim_end().ends_with(says), "{out}");
}

#[test]
fn the_plans_come_in_once_and_what_changes_in_them_later_is_told_apart() {
    let board = Board::new();
    // Whatever is finished of these by now, here nothing is.
    let done = fs::read_to_string(board.plans.join("done.md")).unwrap();
    let ours = |line: &&str| {
        !["| 15/", "| 1c/", "| 1b/17 "]
            .iter()
            .any(|one| line.starts_with(one))
    };
    let mut finished = done.lines().filter(ours).collect::<Vec<_>>().join("\n");
    fs::write(board.plans.join("done.md"), &finished).unwrap();
    board.asks_and_says();
    let keys = "| 15/7 | The keys and words of Windows |";
    board.changes("issues.md", "| 15/7 |", &format!("{keys} 15/1 |"));
    board.changes(
        "issues.md",
        "| 1c/5 |",
        "| 1c/5 | A place of its own | 1c/4, 1b/17 |",
    );

    // Without a project nothing is added.
    let said = board.runs(&["--do", "--only", WINDOWS]);
    assert_eq!(said.code, Some(1), "{said:?}");
    assert!(said.err.contains(WINDOWS), "{said:?}");
    assert!(board.issues().is_empty());

    for name in [WINDOWS, COPY, WINDOW] {
        board.adds_project(name, "");
    }
    let looked = board.runs(&["--look", "--only", WINDOWS]);
    assert_eq!(looked.code, Some(0), "{looked:?}");
    assert!(board.issues().is_empty(), "a look changes nothing");

    // Questions can wait for a later run. So one that was cut off before its questions asks them, too.
    let said = board.runs(&["--do", "--no-questions", "--only", WINDOWS, "--only", COPY]);
    assert_eq!(said.code, Some(0), "{said:?}");
    let issues = board.issues();
    let of_plan = |plan: &str| issues.keys().filter(|task| task.starts_with(plan)).count();
    assert!(of_plan("15 ") >= 8 && of_plan("1c ") >= 5, "{said:?}");
    let ids: BTreeMap<String, Value> = issues
        .iter()
        .map(|(task, issue)| (task.clone(), issue["id"].clone()))
        .collect();
    let id = |task: &str| ids[task].clone();
    let trials = &issues["15 1"];
    assert_eq!(trials["created_by"], "agent-a");
    assert_eq!(trials["asks"], json!([]));
    assert!((3..=8).contains(&trials["done_means"].as_array().unwrap().len()));
    assert_eq!(issues["15 2"]["blocked_by"], json!([id("15 1")]));

    let asked = board.brings(&[WINDOWS, COPY]);
    let two = "0 issues were added, 0 changed, 2 questions asked.";
    assert!(asked.contains(two), "{asked}");
    let issues = board.issues();
    let trials = &issues["15 1"];
    assert_eq!(trials["asks"][0]["pick"], trials["asks"][0]["choices"][0]);

    // Once more adds nothing, also after a question was answered and an issue was finished.
    let nothing = "0 issues were added, 0 changed, 0 questions asked.";
    let again = board.brings(&[WINDOWS, COPY]);
    assert!(again.trim().starts_with(nothing), "{again}");
    let answer = json!({ "ask": trials["asks"][0]["id"], "answer": "Yes" });
    board.owner(json!({ "owner": { "answer": answer } }));
    let tried = json!({ "id": id("15 1"), "text": "Tried on a real PC" });
    board.owner(json!({ "owner": { "mark_done": tried } }));
    let again = board.brings(&[WINDOWS, COPY]);
    assert!(again.contains(nothing), "{again}");
    // The agent hears of the answer only once, and that was here.
    assert!(again.contains("for agent-a: "), "{again}");

    // A question that is only worded better isn't asked again.
    let was = trials["asks"][0]["question"].as_str().unwrap();
    let better = format!("- Question 1: Tell me: {was}");
    board.changes("issues.md", &format!("- Question 1: {was}"), &better);
    assert!(board.brings(&[WINDOWS]).contains(nothing));

    // One line more at the top of the plan moves every task in it, and changes no issue.
    board.changes(WINDOWS_PLAN, "", "# A plan\n\nOne more line.\n");
    let again = board.brings(&[WINDOWS, COPY]);
    assert!(again.trim().starts_with(nothing), "{again}");

    // Another heading of one task changes the text of that issue, and of no other.
    let heading = "### Task 4:";
    board.changes(WINDOWS_PLAN, heading, "### Task 4: Programs and worktrees");
    let changed = board.brings(&[WINDOWS, COPY]);
    ends_with(&changed, "were there before.");
    assert!(
        changed.contains("0 issues were added, 1 changed, 0 questions asked."),
        "{changed}"
    );
    let now = board.issues();
    let text = |issues: &BTreeMap<String, Value>, task: &str| issues[task]["description"].clone();
    assert!(
        text(&now, "15 4")
            .as_str()
            .unwrap()
            .contains("(\"Programs and worktrees\")")
    );
    for task in now.keys().filter(|task| *task != "15 4") {
        assert_eq!(text(&now, task), text(&issues, task), "{task}");
    }

    // A text that somebody else wrote stays, and it is said each time.
    let theirs = json!([{ "what": { "issue": id("15 4") }, "changes": [
        { "field": "title", "from": now["15 4"]["title"], "to": "The owner's own title" },
    ] }]);
    board.owner(json!({ "edit": theirs }));
    board.changes(WINDOWS_PLAN, heading, "### Task 4: Programs");
    for _ in 0..2 {
        let left = board.brings(&[WINDOWS, COPY]);
        assert!(left.contains("was changed by somebody"), "{left}");
        assert!(left.contains(nothing), "{left}");
    }
    let now = board.issues();
    assert_eq!(now["15 4"]["title"], "The owner's own title");
    assert!(
        text(&now, "15 4")
            .as_str()
            .unwrap()
            .contains("(\"Programs and worktrees\")")
    );

    // One more wait is added. One less is only said, because somebody may have put it there.
    board.changes("issues.md", keys, &format!("{keys} 15/1, 15/2 |"));
    let more = board.brings(&[WINDOWS]);
    assert!(
        more.contains("0 issues were added, 1 changed, 0 questions asked."),
        "{more}"
    );
    let waits = board.issues()["15 7"]["blocked_by"].clone();
    assert_eq!(waits, json!([id("15 2")]), "the other one is finished");
    board.changes("issues.md", keys, &format!("{keys} 15/1 |"));
    // It is said as long as it is so.
    for _ in 0..2 {
        let less = board.brings(&[WINDOWS]);
        assert!(less.contains("the plan doesn't say so any more"), "{less}");
    }
    assert_eq!(board.issues()["15 7"]["blocked_by"], waits);

    // Only the owner can change what "done" means, so that is said.
    let line = "- Done: A pull request waits an hour at most.";
    board.changes_after("issues.md", "### 15/8", "- Done:", line);
    for _ in 0..2 {
        let said = board.brings(&[WINDOWS]);
        assert!(said.contains("Only the owner can change them"), "{said}");
        assert!(
            said.contains("A pull request waits an hour at most."),
            "{said}"
        );
    }

    // What an older issue waits for can come later. One that is finished stays as it is.
    assert_eq!(now["1c 5"]["blocked_by"], json!([id("1c 4")]));
    board.brings(&[WINDOWS, COPY, WINDOW]);
    let now = board.issues();
    let waits = now["1c 5"]["blocked_by"].as_array().unwrap();
    assert!(
        waits.contains(&now["1b 17"]["id"]) && waits.len() == 2,
        "{waits:?}"
    );

    // A task that is finished meanwhile, or gone from the plan, leaves its issue alone.
    finished.push_str("\n| 1c/3 | finished | #1 | |\n");
    fs::write(board.plans.join("done.md"), &finished).unwrap();
    let before = board.issues();
    let left = board.brings(&[WINDOWS, COPY, WINDOW]);
    assert!(left.contains(nothing), "{left}");
    assert_eq!(board.issues().len(), before.len());

    // What the owner threw away stays away once the list says so. `non` doesn't show the trash.
    let thrown = json!({ "trash": [{ "kind": "issue", "id": id("15 8") }] });
    board.owner(json!({ "owner": thrown }));
    let looked = board.runs(&["--look", "--only", WINDOWS]);
    assert!(looked.out.contains("new      15/8 "), "{looked:?}");
    finished.push_str("| 15/8 | left out | | Not wanted. |\n");
    fs::write(board.plans.join("done.md"), &finished).unwrap();
    let left = board.brings(&[WINDOWS]);
    assert!(left.contains("0 issues were added,"), "{left}");
}

/// A small board of two projects, brought once, with a server of its own.
fn brought() -> (Board, BTreeMap<String, Value>) {
    let board = Board::new();
    let done = fs::read_to_string(board.plans.join("done.md")).unwrap();
    let ours = |line: &&str| !["| 15/", "| 1c/"].iter().any(|one| line.starts_with(one));
    let open = done.lines().filter(ours).collect::<Vec<_>>().join("\n");
    fs::write(board.plans.join("done.md"), open).unwrap();
    board.asks_and_says();
    let row = "| 15/7 | The keys and words of Windows | 15/2 |";
    board.changes("issues.md", "| 15/7 |", row);
    board.adds_project(WINDOWS, "");
    board.adds_project(COPY, "");
    board.brings(&[WINDOWS]);
    let issues = board.issues();
    (board, issues)
}

const NOTHING: &str = "0 issues were added, 0 changed, 0 questions asked.";

#[test]
fn what_the_owner_wrote_below_the_line_stays_when_the_plan_changes() {
    let (board, issues) = brought();
    let edits = |issue: &Value, to: String| {
        let change = json!({ "field": "description", "from": issue["description"], "to": to });
        let edit = json!([{ "what": { "issue": issue["id"] }, "changes": [change] }]);
        board.owner(json!({ "edit": edit }));
    };
    let text = |issue: &Value| issue["description"].as_str().unwrap().to_owned();
    assert!(text(&issues["15 1"]).starts_with("Nobody has to guess what it does there.\n"));

    let note = "\n\nMy own note.\n\nIt has two parts.";
    edits(&issues["15 4"], format!("{}{note}", text(&issues["15 4"])));
    let again = board.brings(&[WINDOWS]);
    assert!(
        again.trim().starts_with(NOTHING),
        "a note is no change: {again}"
    );
    board.changes(
        WINDOWS_PLAN,
        "### Task 4:",
        "### Task 4: Programs, one by one",
    );
    let changed = board.brings(&[WINDOWS]);
    assert!(
        changed.contains("0 issues were added, 1 changed,"),
        "{changed}"
    );
    let now = text(&board.issues()["15 4"]);
    assert!(now.contains("(\"Programs, one by one\")"), "{now}");
    assert!(now.ends_with(note), "{now}");
    let again = board.brings(&[WINDOWS]);
    assert!(again.trim().starts_with(NOTHING), "{again}");

    // The part above was changed, too: then all of it stays, and that is said each time.
    let theirs = now.replace("one by one", "all at once");
    edits(&board.issues()["15 4"], theirs.clone());
    board.changes(WINDOWS_PLAN, "### Task 4:", "### Task 4: Programs and more");
    for _ in 0..2 {
        let left = board.brings(&[WINDOWS]);
        assert!(left.contains("was changed by somebody"), "{left}");
        assert!(left.contains(NOTHING), "{left}");
    }
    assert_eq!(text(&board.issues()["15 4"]), theirs);
}

#[test]
fn two_tasks_that_trade_their_numbers_change_no_issue() {
    let (board, issues) = brought();
    let plan = board.plans.join(WINDOWS_PLAN);
    let text = fs::read_to_string(&plan).unwrap();
    let traded = text
        .replace("### Task 4:", "### Task FOUR:")
        .replace("### Task 5:", "### Task 4:")
        .replace("### Task FOUR:", "### Task 5:");
    assert_ne!(text, traded);
    fs::write(&plan, traded).unwrap();
    for _ in 0..2 {
        let said = board.brings(&[WINDOWS]);
        for task in ["15 4", "15 5"] {
            let identity = issues[task]["id"].as_str().unwrap();
            assert!(
                said.contains(&format!("look     {identity} was brought for")),
                "{said}"
            );
        }
        assert!(said.contains(NOTHING), "{said}");
    }
    let now = board.issues();
    for task in ["15 4", "15 5"] {
        for field in ["title", "description", "done_means"] {
            assert_eq!(now[task][field], issues[task][field], "{task}");
        }
    }

    // A new task that takes a number, with the old one behind it under the next.
    let text = text.replace("### Task 4:", "### Task 4: Something new\n\n### Task 4x:");
    fs::write(&plan, text.replace("Task 4x:", "Task 4b:")).unwrap();
    let rows = "| 15/4 | Something that nobody has thought of | nothing |\n| 15/4b | Other words for the old one | nothing |";
    board.changes("issues.md", "| 15/4 |", rows);
    let lines = "### 15/4\n\n- Done: It is new.\n\n### 15/4b\n\n- Done: It is there.\n\n### 15/8";
    board.changes("issues.md", "### 15/8", lines);
    let said = board.brings(&[WINDOWS]);
    assert!(said.contains("look     15/4b wasn't added"), "{said}");
    assert!(said.contains(NOTHING), "{said}");
    assert_eq!(board.issues().len(), issues.len());
}

#[test]
fn what_comes_back_from_the_trash_blocks_again_and_never_twice() {
    let (board, issues) = brought();
    let waits = |issues: &BTreeMap<String, Value>| issues["15 7"]["blocked_by"].clone();
    assert_eq!(waits(&issues), json!([issues["15 2"]["id"]]));
    let thrown = json!([{ "kind": "issue", "id": issues["15 2"]["id"] }]);
    board.owner(json!({ "owner": { "trash": thrown } }));
    // The issue comes again as another one, and whoever waited for the first waits for it.
    let said = board.brings(&[WINDOWS]);
    assert!(said.contains("1 issues were added, "), "{said}");
    let now = board.issues();
    assert_ne!(now["15 2"]["id"], issues["15 2"]["id"]);
    let blocked = waits(&now);
    assert!(
        blocked.as_array().unwrap().contains(&now["15 2"]["id"]),
        "{blocked}"
    );
    let again = board.brings(&[WINDOWS]);
    assert!(again.trim().starts_with(NOTHING), "{again}");

    // Taken out of the trash, there are two for one task. The script stops and names both.
    board.owner(json!({ "owner": { "put_back": thrown } }));
    let both = board.runs(&["--do", "--only", WINDOWS]);
    assert_eq!(both.code, Some(1), "{both:?}");
    for one in [&now["15 2"]["id"], &issues["15 2"]["id"]] {
        assert!(both.err.contains(one.as_str().unwrap()), "{both:?}");
    }
    assert!(both.err.contains("left out"), "{both:?}");
}

#[test]
fn a_task_that_belongs_to_another_project_takes_its_issue_along() {
    let (board, issues) = brought();
    // Which project a task is in stands in the script. So this one gets a copy of the script.
    let script = fs::read_to_string(Path::new(REPOSITORY).join("scripts/bring-plans.py")).unwrap();
    let row = "(\"Nonlinear on Windows\", \"15\", \"1-10\", \"10\", \"\")";
    assert_eq!(script.matches(row).count(), 1);
    let split = "(\"Nonlinear on Windows\", \"15\", \"1-8\", \"8\", \"\"), \
                 (\"The app on Windows\", \"15\", \"9-10\", \"10\", \"\")";
    let copy = board.plans.join("bring-plans.py");
    fs::write(&copy, script.replace(row, split)).unwrap();
    board.adds_project("The app on Windows", "");
    let number = |name: &str| {
        let projects = board.agent.ok(&["projects"]);
        let all = projects.as_array().unwrap();
        all.iter().find(|one| one["name"] == name).unwrap()["id"].clone()
    };
    // The owner has moved one of the two to a third project. That stays.
    let elsewhere = json!([{ "what": { "issue": issues["15 10"]["id"] }, "changes": [
        { "field": "project", "from": issues["15 10"]["project"], "to": number(COPY) },
    ] }]);
    board.owner(json!({ "edit": elsewhere }));
    let words = ["--do", "--only", WINDOWS, "--only", "The app on Windows"];
    let said = board.runs_from(&copy, &words);
    assert_eq!(said.code, Some(0), "{said:?}");
    assert!(
        said.out
            .contains("goes to the project \"The app on Windows\""),
        "{said:?}"
    );
    let now = board.issues();
    assert_eq!(now["15 9"]["project"], number("The app on Windows"));
    assert_eq!(now["15 8"]["project"], issues["15 8"]["project"]);
    assert_eq!(now["15 10"]["project"], number(COPY));
    let again = board.runs_from(&copy, &words);
    assert!(again.out.trim().starts_with(NOTHING), "{again:?}");
}

#[test]
fn nothing_is_brought_as_long_as_a_line_says_too_little() {
    let board = Board::new();
    board.adds_project(WINDOWS, "");
    board.asks_and_says();
    let line = "- Done: It goes only with decision 5.";
    board.changes_after("issues.md", "### 15/8", "- Done:", line);
    let said = board.runs(&["--do", "--only", WINDOWS]);
    assert_eq!(said.code, Some(1), "{said:?}");
    assert!(said.err.contains("decision 5"), "{said:?}");
    assert!(board.issues().is_empty());
}

/// The owner writes this at the end of an issue's description.
fn writes_below(board: &Board, issue: &Value, words: &str) {
    let to = format!("{}\n\n{words}", issue["description"].as_str().unwrap());
    let change = json!({ "field": "description", "from": issue["description"], "to": to });
    let edit = json!([{ "what": { "issue": issue["id"] }, "changes": [change] }]);
    board.owner(json!({ "edit": edit }));
}

#[test]
fn a_team_never_gets_the_issues_of_another_one() {
    let (board, issues) = brought();
    assert_eq!(board.server.add_team("OTH").0, 200);
    board.adds_project_to("OTH", WINDOWS, "");
    // Nobody can tell which one is meant, also where only something that waits for it is brought.
    for project in [WINDOWS, COPY] {
        let said = board.runs(&["--do", "--only", project]);
        assert_eq!(said.code, Some(1), "{said:?}");
        assert!(said.err.contains("--team"), "{said:?}");
    }
    let brings = |team: &str| {
        let said = board.runs(&["--do", "--only", WINDOWS, "--team", team]);
        assert_eq!(said.code, Some(0), "{said:?}");
        said.out
    };
    let added = brings("OTH");
    let all = format!("{} issues were added, 0 changed,", issues.len());
    assert!(added.contains(&all), "{added}");
    let theirs = board.issues_of("OTH");
    assert_eq!(theirs["15 2"]["blocked_by"], json!([theirs["15 1"]["id"]]));
    assert_eq!(board.issues(), issues);
    assert!(brings("OTH").trim().starts_with(NOTHING));
    assert!(brings("TST").trim().starts_with(NOTHING));

    board.changes(WINDOWS_PLAN, "### Task 4:", "### Task 4: Programs");
    assert!(brings("OTH").contains("0 issues were added, 1 changed,"));
    assert_eq!(board.issues(), issues, "a change goes to that team alone");
}

#[test]
fn what_waits_for_something_filed_by_hand_is_held_back_until_that_is_settled() {
    let (board, issues) = brought();
    let title = issues["15 2"]["title"].as_str().unwrap();
    let thrown = json!([{ "kind": "issue", "id": issues["15 2"]["id"] }, { "kind": "issue", "id": issues["15 7"]["id"] }]);
    board.owner(json!({ "owner": { "trash": thrown } }));
    // Another agent files the same work, and Nonlinear refuses a second one.
    let other = Agent::new(&board.server, &board.place, "agent-b");
    other.ok(&["sign-on"]);
    let by_hand = other.ok(&["create", "--team", "TST", "--desc", "By hand.", title]);
    let by_hand = by_hand.as_str().unwrap();
    // One that is there already waits for it, too.
    board.changes("issues.md", "| 15/8 |", "| 15/8 | | 15/6, 15/2 |");
    let mut mark = String::new();
    for _ in 0..2 {
        let said = board.brings(&[WINDOWS]);
        assert!(said.contains("look     15/2 wasn't added. "), "{said}");
        assert!(said.contains(by_hand), "{said}");
        assert!(
            said.contains("look     15/7 wasn't added, because it waits for 15/2, "),
            "{said}"
        );
        let older = issues["15 8"]["id"].as_str().unwrap();
        assert!(
            said.contains(&format!("look     {older} waits for 15/2 too")),
            "{said}"
        );
        assert!(
            said.contains("couldn't be added yet: 15/2, 15/7."),
            "{said}"
        );
        let now = board.issues();
        assert!(!now.contains_key("15 7"), "nobody is offered it as free");
        // Its mark doesn't say that all is as in the plans.
        assert_eq!(now["15 8"]["description"], issues["15 8"]["description"]);
        let line = said
            .lines()
            .find(|line| line.contains("of its description: "));
        let line = line.unwrap().split("of its description: ").nth(1).unwrap();
        line.clone_into(&mut mark);
    }

    // The owner says that it is the same work. From then on it stands for the task.
    let view = board.agent.ok(&["view", by_hand]);
    writes_below(&board, &view, &mark);
    // Whoever files for the script may not change an issue of somebody else. So that is said, and
    // is a failure until the owner has added the link.
    let first = &issues["15 1"]["id"];
    let missing = format!("By the plan it waits for {} now.", first.as_str().unwrap());
    let refused = format!("Nonlinear refused to change {by_hand}, ");
    for added in ["1 issues were added, ", "0 issues were added, "] {
        let said = board.runs(&["--do", "--only", WINDOWS]);
        assert_eq!(said.code, Some(1), "{said:?}");
        assert!(said.out.contains(added), "{said:?}");
        assert!(said.out.contains(&missing), "{said:?}");
        assert!(said.err.contains(&refused), "{said:?}");
    }
    let now = board.issues();
    assert_eq!(now["15 2"]["id"], by_hand);
    assert_eq!(now["15 7"]["blocked_by"], json!([by_hand]));
    let waits = now["15 8"]["blocked_by"].as_array().unwrap();
    assert!(waits.contains(&json!(by_hand)), "{waits:?}");
    let link = json!({ "from": first, "kind": "blocks", "to": by_hand });
    board.owner(json!({ "relate": link }));
    assert!(board.brings(&[WINDOWS]).contains(NOTHING));
}

#[test]
fn what_comes_in_later_blocks_what_was_waiting_for_it_all_along() {
    let (board, issues) = brought();
    // The seventh waits for something of another project, and that one isn't there yet.
    let row = "| 15/7 | The keys and words of Windows | 15/2, 1c/1 |";
    board.changes("issues.md", "| 15/7 |", row);
    let id = issues["15 7"]["id"].as_str().unwrap();
    board.brings(&[WINDOWS]);
    assert_eq!(
        board.issues()["15 7"]["blocked_by"],
        issues["15 7"]["blocked_by"]
    );
    let said = board.brings(&[COPY]);
    let now = board.issues();
    let first = now["1c 1"]["id"].as_str().unwrap();
    assert!(
        said.contains(&format!("changed  {id}  waits for {first} now")),
        "{said}"
    );
    assert!(said.contains(" added, 1 changed, "), "{said}");
    let blocked = now["15 7"]["blocked_by"].as_array().unwrap();
    assert!(blocked.contains(&now["1c 1"]["id"]), "{blocked:?}");
    // Only the link is new there.
    for what in ["title", "description", "project"] {
        assert_eq!(now["15 7"][what], issues["15 7"][what], "{what}");
    }
    board.brings(&[WINDOWS]);
    let again = board.brings(&[WINDOWS, COPY]);
    assert!(again.trim().starts_with(NOTHING), "{again}");
}

/// The issue of another project can be somebody's just then, and nobody may change it.
#[test]
fn a_link_that_was_refused_is_tried_again_by_the_next_run() {
    let (board, issues) = brought();
    let row = "| 15/1 | Try what Windows does in another way | 1b/20, 1c/1 |";
    board.changes("issues.md", "| 15/1 |", row);
    let id = issues["15 1"]["id"].as_str().unwrap();
    let other = Agent::new(&board.server, &board.place, "agent-b");
    other.ok(&["sign-on"]);
    other.ok(&["claim", id]);
    let stays = format!("look     {id} stays as it is for now.");
    for _ in 0..2 {
        let said = board.brings(&[COPY]);
        assert!(said.contains(&stays), "{said}");
    }
    other.ok(&["unclaim", id, "Somebody else can go on."]);
    let said = board.brings(&[COPY]);
    let now = board.issues();
    let first = now["1c 1"]["id"].as_str().unwrap();
    let waits = format!("changed  {id}  waits for {first} now");
    assert!(said.contains(&waits), "{said}");
    let blocked = now["15 1"]["blocked_by"].as_array().unwrap();
    assert!(blocked.contains(&now["1c 1"]["id"]), "{blocked:?}");
    let again = board.brings(&[COPY]);
    assert!(again.trim().starts_with(NOTHING), "{again}");
}

#[test]
fn an_issue_that_was_moved_to_another_team_is_named_and_not_added_again() {
    let (board, issues) = brought();
    assert_eq!(board.server.add_team("OTH").0, 200);
    let id = issues["15 7"]["id"].as_str().unwrap();
    board.owner(json!({ "owner": { "move_to_team": {
        "ids": [id], "team": "OTH",
    } } }));
    let there = board.issues_of("OTH")["15 7"]["id"].clone();
    let said = board.brings(&[WINDOWS]);
    let names = format!("look     {} is in another team", there.as_str().unwrap());
    assert!(said.contains(&names), "{said}");
    assert!(said.contains("0 issues were added,"), "{said}");
}

#[test]
fn an_edit_that_is_refused_ends_with_a_failure_and_the_rest_is_done() {
    let (board, issues) = brought();
    let id = |task: &str| issues[task]["id"].as_str().unwrap();
    // On the board the third waits for the seventh. The plan says the opposite by now: a circle.
    let linked = board
        .agent
        .says(&["edit", id("15 3"), "--blocked-by", id("15 7")]);
    assert_eq!(linked.code, Some(0), "{linked:?}");
    board.changes(
        "issues.md",
        "| 15/7 |",
        "| 15/7 | The keys and words of Windows | 15/2, 15/3 |",
    );
    board.changes(WINDOWS_PLAN, "### Task 9:", "### Task 9: The app by itself");
    let said = board.runs(&["--do", "--only", WINDOWS]);
    assert_eq!(said.code, Some(1), "{said:?}");
    assert!(
        said.out.contains("0 issues were added, 1 changed, "),
        "{said:?}"
    );
    let refused = format!("Nonlinear refused to change {}, ", id("15 7"));
    assert!(said.err.contains(&refused), "{said:?}");
    let ninth = board.issues()["15 9"]["description"].clone();
    assert!(
        ninth.as_str().unwrap().contains("(\"The app by itself\")"),
        "{ninth}"
    );
}

#[test]
fn an_issue_that_somebody_has_or_checks_is_no_failure() {
    let (board, issues) = brought();
    let id = |task: &str| issues[task]["id"].as_str().unwrap();
    let other = Agent::new(&board.server, &board.place, "agent-b");
    other.ok(&["sign-on"]);
    other.ok(&["claim", id("15 1")]);
    board.changes(WINDOWS_PLAN, "### Task 1:", "### Task 1: The first trials");
    let has = format!("look     {} stays as it is for now.", id("15 1"));
    assert!(board.brings(&[WINDOWS]).contains(&has));
    other.ok(&["done", id("15 1"), "Tried, and all was seen."]);
    let view = board.agent.ok(&["view", id("15 1")]);
    assert_eq!(view["status_kind"], "needs_check", "{view}");
    assert!(board.brings(&[WINDOWS]).contains(&has));
}

#[test]
fn two_questions_that_sound_alike_are_both_asked_and_odd_words_arrive_as_they_are() {
    let board = Board::new();
    let done = fs::read_to_string(board.plans.join("done.md")).unwrap();
    let open: Vec<_> = done
        .lines()
        .filter(|line| !line.starts_with("| 15/"))
        .collect();
    fs::write(board.plans.join("done.md"), open.join("\n")).unwrap();
    board.asks_and_says();
    let odd = r#"Try "it" on $(touch proof) and `touch proof`; 'all' of it"#;
    board.changes(
        "issues.md",
        "| 15/1 |",
        &format!("| 15/1 | {odd} | nothing |"),
    );
    let first = "- Question 1: May agents read the folders that you add?";
    board.changes("issues.md", "- Question 1: Which kind", first);
    let second = "- Question 2: --pick=No is what the trial says. May it?";
    board.changes("issues.md", "- Question 2: May it be tried", second);
    board.adds_project(WINDOWS, "");
    let said = board.brings(&[WINDOWS]);
    assert!(said.contains(" 2 questions asked."), "{said}");
    let issue = &board.issues()["15 1"];
    assert_eq!(issue["title"], odd);
    assert_eq!(issue["asks"][1]["question"], second[14..]);
    assert_eq!(issue["asks"][1]["pick"], "Yes");

    // Another one that differs in one word is another question. In better words it is the same.
    let more = "- Question 3: May agents write in the folders that you add?\n- Pick: No\n- Choice: Yes\n\n### 15/8";
    board.changes("issues.md", "### 15/8", more);
    let better = "- Question 1: Is it fine with you that agents look into folders of yours?";
    board.changes("issues.md", "- Question 1: May agents read", better);
    let said = board.brings(&[WINDOWS]);
    assert!(said.contains("0 changed, 1 questions asked."), "{said}");
    let asks = board.issues()["15 1"]["asks"].clone();
    assert_eq!(asks.as_array().unwrap().len(), 3);
    let third = "May agents write in the folders that you add?";
    assert_eq!(asks[2]["question"], third);
    assert!(board.brings(&[WINDOWS]).contains(NOTHING));
}

/// What the owner sees before the real run. Prints ten issues, and how long it took.
#[test]
#[ignore = "hundreds of issues. Run it by hand"]
fn all_of_the_plans() {
    let board = Board::new();
    let listed = board.runs(&["--projects"]);
    assert_eq!(listed.code, Some(0), "{listed:?}");
    // Each has its name, its goal and how many issues it has, with an empty line behind.
    let mut projects = 0;
    for one in listed.out.trim().split("\n\n") {
        let [name, goal, _] = one.lines().collect::<Vec<_>>()[..] else {
            panic!("a project in another form: {one}");
        };
        board.adds_project(name, goal);
        projects += 1;
    }
    for round in ["the first run", "the second run"] {
        let since = Instant::now();
        let out = board.brings(&[]);
        let last = out.trim_end().lines().last().unwrap();
        println!(
            "{round}: {last} It took {} seconds.",
            since.elapsed().as_secs()
        );
        if round == "the second run" {
            let nothing = "0 issues were added, 0 changed, 0 questions asked.";
            assert!(last.starts_with(nothing), "{out}");
        }
    }
    println!("{projects} projects");
    if let Some(folder) = std::env::var_os("BOARD") {
        let folder = PathBuf::from(folder);
        fs::write(folder.join("board.json"), json!(board.issues()).to_string()).unwrap();
    }
}
