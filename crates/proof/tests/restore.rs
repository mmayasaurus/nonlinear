//! A backup that Nonlinear made by itself is put into a new folder by hand, as the text for
//! people says. A server that is started there has everything, and agents go on working on it.
//! Nobody has an issue there at first: the claims and the sessions are those of the day of the
//! backup, and the owner is told from when that is.
//!
//! The text is about going back in the same folder. Here the folder is a new one, as on another
//! Mac. So there is nothing to move away first, and nothing there but what the backup has.
//!
//! If this is itself stopped hard, its servers stay and have to be stopped by hand: they are called
//! `proof-server`. So do their folders, in the folder for temporary files, a few MB each with a
//! name that begins with `.tmp`.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use jiff::tz::TimeZone;
use jiff::{SignedDuration, Timestamp};
use nonlinear_core::code::CodeSave;
use nonlinear_core::fill::Report;
use nonlinear_core::testing::owner_ctx;
use nonlinear_core::{
    Actor, AiProgram, ChatFind, ChatPlace, Ctx, Home, Limit, NewChat, NewChatFile, OwnUse,
    SaidState, Store, SystemClock, TrashKind, Tuning,
};
use nonlinear_server::{Source, read_session_files, states};
use nonlinear_wire::{
    BroughtFrom, ChatPurpose, CodeDraft, CodeHow, KeyLimit, KeyLimits, KeySettings, NoteTaken,
    OldLine, OldTalk, PauseWhat, TurnChanged, TurnFile, TurnUse,
};
use rusqlite::types::Value as Cell;
use rusqlite::{Connection, Row};
use std::collections::BTreeMap;
use std::fs;
use std::io::{Read, Write};
use std::net::TcpStream;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Arc;
use std::time::Duration;
use uuid::Uuid;

use serde_json::{Value, json};

use common::kept::{files_are_whole, fits_together};
use common::running::{DATABASE, Place, Running, copy_folder};
use common::timed::Timed;
use common::{Agent, Look};

const TEXT: &str = include_str!("../../core/src/before_start_read_me.txt");
const CHAT_FILE: &str = "The words on the sign are Café and 漢字.";

// Only while the server is away. It has no calls for chats yet.
fn open(place: &Place) -> Store {
    let store = Store::open(Home::open(&place.data).unwrap(), Arc::new(SystemClock)).unwrap();
    store.start_worked().unwrap();
    store
}

/// The answer is whole, and it changed one file more than travel with a reply.
fn changes_many_files(store: &Store, answer: i64) {
    let files = (0..301).map(|number| TurnFile {
        path: format!("file-{number}"),
        how: CodeHow::New,
        lines: Some((1, 0)),
        about: None,
    });
    let report = Report {
        session: None,
        resumed: false,
        skip_refresh: false,
        thread_total: None,
        readings: vec![],
        answered_as: None,
        usage: TurnUse {
            place: ChatPlace::Account {
                program: AiProgram::Claude,
                account: Some(1),
            },
            project: None,
            agent: None,
            requested: "model-a".into(),
            instructions: 0,
            project_text: 0,
            earlier: 0,
            files: 0,
            file_text: 0,
            changed: Some(TurnChanged {
                before: 1,
                after: 2,
                count: 301,
                added: 301,
                removed: 0,
                by_command: false,
                at_least: false,
                about: None,
                files: files.collect(),
            }),
            tokens: None,
        },
    };
    let whole = SaidState::Whole;
    assert!(
        store
            .chat_said_with_report(answer, whole, String::new(), None, Some(&report))
            .unwrap()
    );
}

fn some_chats(place: &Place) {
    let store = open(place);
    // There is no call yet to put a model on this Mac or take it away.
    let sql = "INSERT INTO mac_models(name, folder, added_at, trashed_at)
               VALUES('local-a', '/models/a', ?1 - 1000, ?1)";
    store
        .write(&owner_ctx(), "seed", &sql, |tx| {
            tx.conn.execute(sql, [tx.now])?;
            tx.event("seed", None, Value::Null, Value::Null)
        })
        .unwrap();
    store.own_tokens_add(1, OwnUse::Chat, 10, 5).unwrap();

    let new = NewChat {
        place: ChatPlace::Account {
            program: AiProgram::ALL[0],
            account: None,
        },
        model: "model-a".into(),
    };
    let usual = Tuning(BTreeMap::from([("temperature".into(), json!(0.5))]));
    store
        .set_tuning_usual(&owner_ctx(), &new.place, &new.model, &usual)
        .unwrap();
    let chat = store.chat_new(&owner_ctx(), &new).unwrap();
    let (sha, _) = store.save_blob(&owner_ctx(), CHAT_FILE.as_bytes()).unwrap();
    let file = NewChatFile {
        name: "sign.txt".into(),
        sha,
    };
    let question = store
        .chat_say(&owner_ctx(), chat, "What does the sign say?", &[file])
        .unwrap();
    let answer = store.chat_take(question).unwrap().unwrap();
    let refused = store
        .chat_add(&[(answer, "Café and 漢字.".into())])
        .unwrap();
    assert!(refused.is_empty());
    changes_many_files(&store, answer);

    let copy = OldTalk {
        source: BroughtFrom::File,
        their_id: "one".into(),
        name: "A copy".into(),
        begun: None,
        said: vec![OldLine {
            owner: true,
            words: "An earlier question".into(),
            at: None,
        }],
    };
    store
        .bring_in(&owner_ctx(), "one", &[0], false, [Ok(copy)])
        .unwrap();
    let seen = store.kept_chats(Some(30), false).unwrap();
    store.keep_conversations(&owner_ctx(), &seen).unwrap();

    // Only the name and usage are stored here. No provider or key store is involved.
    let settings = KeySettings {
        name: "Personal".into(),
        company: "service".into(),
        limits: KeyLimits {
            day: KeyLimit::No,
            month: KeyLimit::No,
            month_day: 1,
        },
        hosts: None,
        service: None,
        save_work: None,
        retry_seconds: None,
    };
    let key = store
        .save_company_key(&owner_ctx(), None, &settings, None)
        .unwrap();
    let seen = store.company_key(key).unwrap().row.changed_at;
    store
        .company_key_state(&owner_ctx(), key, seen, false, None, None)
        .unwrap();
    store
        .limit_all_keys(&owner_ctx(), KeyLimit::Cents(100), 0)
        .unwrap();
    store.pick_key_model(&owner_ctx(), key, &new.model).unwrap();
    let other = store
        .chat_new(
            &owner_ctx(),
            &NewChat {
                place: ChatPlace::Key { id: key },
                ..new.clone()
            },
        )
        .unwrap();
    let sent = store.chat_say(&owner_ctx(), other, "A draft", &[]).unwrap();
    let said = store.chat_take(sent).unwrap().unwrap();
    let (hold, _) = store
        .hold(&nonlinear_core::company_keys::Hold {
            key,
            seen: store.company_key(key).unwrap().row.changed_at,
            said,
            model: &new.model,
            likely: Some(100),
        })
        .unwrap();
    store.settle(hold, None).unwrap();
    store.chat_said(said, SaidState::Whole).unwrap();
    store
        .chat_rename(&owner_ctx(), other, "An earlier draft")
        .unwrap();
    store
        .trash(&owner_ctx(), TrashKind::Chat, &other.to_string())
        .unwrap();
}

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
    /// One that is in the trash, and how it looked before that.
    trashed: (String, Value),
    /// The attached files, by the attachment's number and the version.
    files: BTreeMap<(i64, i64), Vec<u8>>,
}

/// How full the plans are, and what was read and written, counted from made-up session files. And
/// that the owner is asked about new folders, which only the window can turn on. Nothing here asks
/// for any of this, so it is put there without a server.
fn what_nobody_asks_for_yet(place: &Place) {
    let home = Home::open(&place.data).unwrap();
    let store = Store::open(home, Arc::new(SystemClock)).unwrap();
    let limit = Limit {
        name: "This week".into(),
        used: 40.0,
        window: None,
        full_again: None,
    };
    store
        .save_allowances(AiProgram::Claude, None, &[limit.into()])
        .unwrap();

    let owner = Ctx {
        actor: Actor::Owner,
        session: None,
        request_id: None,
    };
    store.ask_about_folders(&owner, true).unwrap();
    store.count_tokens(&owner, true).unwrap();
    let day = store.begin_price_check().unwrap().unwrap();
    store
        .keep_public_prices(
            &day,
            &[nonlinear_core::prices::PublicRate {
                model: "model-a".into(),
                rate: nonlinear_wire::ModelPrice {
                    input: 1,
                    output: 2,
                },
                cached: None,
                long: vec![],
            }],
        )
        .unwrap();
    let programs = place.top.join("sessions of the programs");
    let sources = [Source {
        program: AiProgram::Claude,
        account: None,
        home: programs.clone(),
    }];
    let counts = || read_session_files(&store, &sources, &TimeZone::UTC, &|| false).unwrap();
    let project = programs.join("projects/one");
    fs::create_dir_all(&project).unwrap();
    let answer = |days_ago: i64| {
        let at = Timestamp::now() - SignedDuration::from_hours(24 * days_ago);
        json!({
            "type": "assistant", "sessionId": format!("run-{days_ago}"), "timestamp": at.to_string(),
            "message": {
                "id": format!("msg_{days_ago}"), "model": "claude-opus-5-6",
                "usage": { "input_tokens": 5, "output_tokens": 7 }
            }
        })
    };
    // One that counts, and one that nobody understands.
    let odd = json!({ "type": "assistant", "message": { "usage": { "output_tokens": "7" } } });
    let lines = format!("{}\n{odd}\n", answer(0));
    fs::write(project.join("new.jsonl"), lines).unwrap();
    assert_eq!(counts().too_old, 0);
    // One that came too late, so the sum of its day isn't known.
    fs::write(project.join("old.jsonl"), format!("{}\n", answer(20))).unwrap();
    assert_eq!(counts().too_old, 1);
}

/// Somebody in a folder with a file that says they are this agent.
fn named_by_a_file(place: &Place, name: &str) -> Agent {
    let mut there = Agent::at(place, None);
    there.folder = place.top.join("work/with a file");
    fs::create_dir_all(&there.folder).unwrap();
    fs::write(there.folder.join(".fleet-agent"), name).unwrap();
    there
}

/// The owner is asked whether the name in the file of a new folder counts, and says yes.
fn a_folder_that_was_asked_about(server: &Running, place: &Place) {
    let there = named_by_a_file(place, "agent-b");
    let (code, refused) = there.json(&["mine"]);
    assert_eq!(code, Some(1), "{refused}");
    let asked = there.ok(&["ask", "list"]);
    let asked = asked.as_array().unwrap();
    let asked = asked.iter().find(|ask| ask["folder"]["name"] == "agent-b");
    let answer = json!({ "ask": asked.unwrap()["id"], "answer": "Yes, that is them" });
    owner(server, json!({ "owner": { "answer": answer } }));
    there.ok(&["mine"]);
}

/// Sends a file and attaches it nowhere, as an agent whose `non` is stopped in between.
fn sends_a_file(server: &Running, content: &str) {
    let mut stream = TcpStream::connect(("127.0.0.1", server.port)).unwrap();
    write!(
        stream,
        "PUT /v1/blobs HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nConnection: close\r\n\
         Authorization: Bearer {}\r\nNonlinear-Place: {{\"program\":\"test\",\"folder\":\"/\"}}\r\n\
         Content-Length: {}\r\n\r\n{content}",
        server.port,
        server.key,
        content.len()
    )
    .unwrap();
    let mut answer = String::new();
    stream.read_to_string(&mut answer).unwrap();
    assert!(answer.starts_with("HTTP/1.1 200 "), "{answer}");
}

/// A pull request of an issue, with a commit that came later. The finished server asks nobody
/// about any yet, so this is written beside it, as it would write it.
fn a_pull_request(server: &Running, place: &Place, id: &str) {
    let link = json!({ "field": "repos", "from": [], "to": ["somebody/something"] });
    let edit = json!([{ "what": { "team": "TST" }, "changes": [link] }]);
    owner(server, json!({ "edit": edit }));
    let conn = Connection::open(place.data.join(DATABASE)).unwrap();
    conn.busy_timeout(Duration::from_secs(60)).unwrap();
    let rows = "
        BEGIN IMMEDIATE;
        INSERT INTO repos(id, github_id, name, default_branch)
            VALUES(1, 5, 'somebody/something', 'main');
        INSERT INTO repo_teams(team_id, repo_id, linked_at)
            SELECT id, 1, 1000 FROM teams WHERE prefix = 'TST';
        INSERT INTO pull_requests(id, repo_id, number, title, branch, state, into_default, stacked,
                commit_id, updated_at, ready_at)
            VALUES(1, 1, 7, 'Say hello', 'a-branch', 'open', 1, 1, '1234567', 3000, 2000);
        INSERT INTO pull_commits(pull_id, after, seen_at) VALUES(1, 2000, 3000);
        INSERT INTO trusted(repo_id, github_id, login) VALUES(1, '9', 'somebody');
        INSERT INTO clones(repo_id, folder) VALUES(1, '/work');
        COMMIT;";
    conn.execute_batch(rows).unwrap();
    let tie = "INSERT INTO issue_pulls(issue_id, pull_id)
               SELECT issues.id, 1 FROM issues JOIN teams ON teams.id = team_id
               WHERE prefix || '-' || number = ?1";
    assert_eq!(conn.execute(tie, [id]).unwrap(), 1);
}

/// Makes some of everything that Nonlinear keeps.
fn some_of_everything(place: &Place) -> (Running, Made) {
    // Only a window can send a full shape or merge two drafts of a page.
    let store = open(place);
    for team in ["TST", "OTH"] {
        store.add_team(&owner_ctx(), team, team).unwrap();
    }
    store
        .pause(&owner_ctx(), &PauseWhat::Team("OTH".into()), None)
        .unwrap();
    let rule = json!({"id":0,"team":"OTH","name":"Say hello","when":"filed","only_if":[],
        "then":[{"comment":"Welcome."}],"on":true});
    let rule = serde_json::from_value(rule).unwrap();
    store
        .save_automation(&owner_ctx(), None, &rule, None)
        .unwrap();
    let new = json!({"team":"OTH","title":"The rule greets this one"});
    let greeted = store
        .create_issue(&owner_ctx(), serde_json::from_value(new).unwrap(), true)
        .unwrap();
    // A file of its code that was saved, and one that somebody is still writing.
    let draft = json!({"key":Uuid::new_v4(),"revision":Uuid::new_v4(),"folder":"work",
        "path":"door.txt","interrupted":false,"place":0,
        "edit":{"stamp":"branch","from":"shut","to":"open"}});
    let draft: CodeDraft = serde_json::from_value(draft).unwrap();
    store
        .code_draft(&owner_ctx(), &greeted, draft.key, None, Some(&draft), None)
        .unwrap();
    let save = CodeSave {
        id: &greeted,
        folder: "work",
        root: "/work",
        path: "window.txt",
        stamp: "branch",
        kept: "",
        before: "shut",
        after: "open",
        recovery: Uuid::new_v4(),
    };
    let kept = store
        .keep_code(&owner_ctx(), save.before, save.after)
        .unwrap();
    store.saved_code(&owner_ctx(), save, &kept).unwrap();
    let project = json!({ "team": "TST", "name": "A project", "goal": "To be there again" });
    let project = store
        .add_project(&owner_ctx(), serde_json::from_value(project).unwrap())
        .unwrap();
    store
        .set_bell(
            &owner_ctx(),
            &nonlinear_wire::BellTarget::Project(project),
            nonlinear_wire::Bell::Everything,
        )
        .unwrap();
    let next = json!({ "team": "TST", "name": "The next project" });
    let next = store
        .add_project(&owner_ctx(), serde_json::from_value(next).unwrap())
        .unwrap();
    let waits = json!({"what":{"project":next},"changes":[
        {"field":"waits_for","from":null,"to":{"add":[project]}}]});
    store
        .edit(&owner_ctx(), &[serde_json::from_value(waits).unwrap()])
        .unwrap();
    let milestone = nonlinear_wire::MilestoneForm {
        project,
        name: "Doors open".into(),
        ..Default::default()
    };
    store
        .save_milestone(&owner_ctx(), None, &milestone, None)
        .unwrap();
    let cycles = json!({"what":{"team":"TST"},"changes":[{"field":"cycles","from":null,
        "to":{"weeks":1,"weekday":1,"ahead":2,"carry":true}}]});
    store
        .edit(&owner_ctx(), &[serde_json::from_value(cycles).unwrap()])
        .unwrap();
    let goal = nonlinear_wire::Initiative {
        id: 0,
        name: "A goal".into(),
        goal: "To be there again".into(),
        parent: None,
        projects: vec![project],
    };
    store.save_initiative(&owner_ctx(), None, &goal).unwrap();
    let fine = nonlinear_wire::ProjectHealth::OnTrack;
    store
        .publish_update(&owner_ctx(), project, None, fine, "Going well.")
        .unwrap();
    let rule = nonlinear_wire::HouseRule {
        id: 0,
        words: "Say what you didn’t test.".into(),
        is_for: vec![nonlinear_wire::RuleFor::Everybody],
        on: true,
    };
    store
        .save_house_rule(&owner_ctx(), None, &rule, false)
        .unwrap();
    let canvas = store
        .add_canvas(
            &owner_ctx(),
            nonlinear_wire::NewCanvas {
                of: nonlinear_wire::CanvasOf::Project(project),
                title: "Sketch".into(),
            },
        )
        .unwrap();
    let picture = store.save_blob(&owner_ctx(), &b"picture"[..]).unwrap().0;
    let drawing = json!({"canvas":canvas, "seen":0,
        "steps":[{"whole":{"id":"pic","type":"image","fileId":picture}}]});
    store
        .draw(&owner_ctx(), serde_json::from_value(drawing).unwrap())
        .unwrap();
    let screen = |html| {
        let new = json!({"canvas":canvas,"name":"Start","html":html});
        store
            .put_screen(&owner_ctx(), serde_json::from_value(new).unwrap())
            .unwrap()
    };
    screen("<button>Begin</button>");
    let second = screen("<button>Start</button>");
    assert_eq!(second.version, 2);
    let pin =
        json!({"canvas":{"canvas":canvas,"spot":{"change":second.change,"mark":"whole","on":[]}}});
    let note = store
        .add_note(
            &owner_ctx(),
            serde_json::from_value(json!({"pin":pin,"body":"Use the new button."})).unwrap(),
        )
        .unwrap();
    let new = json!({"team":"TST","title":"Add the start button"});
    let issue = store
        .note_to_issue(
            &owner_ctx(),
            note,
            serde_json::from_value(new).unwrap(),
            true,
        )
        .unwrap();
    let edit = json!({"what":{"canvas":canvas},"changes":[
        {"field":"picked","from":null,"to":{"thing":second.thing,"name":"Start","why":"Clearer wording."}},
        {"field":"links","from":null,"to":{"add":[{"to":{"issue":issue.id}}]}}
    ]});
    store
        .edit(&owner_ctx(), &[serde_json::from_value(edit).unwrap()])
        .unwrap();
    let page = store
        .new_page(
            &owner_ctx(),
            &nonlinear_wire::NewPage {
                project: Some(project),
                name: "Overview".into(),
                text: "First".into(),
                ..Default::default()
            },
        )
        .unwrap();
    for text in ["Second", "See [[Details]]"] {
        store
            .write_page(
                &owner_ctx(),
                &nonlinear_wire::WritePage {
                    page,
                    start: Some("First".into()),
                    text: text.into(),
                    ..Default::default()
                },
            )
            .unwrap();
    }
    store
        .attach_to_page(&owner_ctx(), page, "sketch.png", &picture, None, None)
        .unwrap();
    // What lies in a system folder can't be picked.
    let notes = tempfile::Builder::new()
        .prefix("notes-")
        .tempdir_in("/tmp")
        .unwrap();
    let notes = store.pick_docs_folder(notes.path(), None).unwrap();
    store
        .add_docs_folder(&owner_ctx(), &notes, Some(project), false, false)
        .unwrap();
    // A save in there asks the Mac's own window first, which isn't here.
    let saved = "INSERT INTO docs_changes(id, folder_id, device, inode, path, original, replacement, restored)
                 VALUES(last_insert_rowid(), (SELECT id FROM docs_folders), 1, 2, 'a.md', 'shut', 'open', 0)";
    store
        .write(&owner_ctx(), "seed", &saved, |tx| {
            tx.event("seed", None, Value::Null, Value::Null)?;
            tx.conn.execute(saved, [])?;
            Ok(())
        })
        .unwrap();
    let look = json!({"v":1,"theme":"fleece","mode":"mac","rows":"roomy","icons":"pencil"});
    store
        .save_look(
            &owner_ctx(),
            "Reading",
            &serde_json::from_value(look).unwrap(),
        )
        .unwrap();
    let bytes = include_bytes!("../../../web/fonts/lexend/Lexend.ttf");
    let font = store.save_blob(&owner_ctx(), &bytes[..]).unwrap().0;
    store.add_font(&owner_ctx(), &font, "Lexend.ttf").unwrap();
    store
        .save_template(
            &owner_ctx(),
            None,
            &nonlinear_wire::IssueTemplate {
                name: "Problem".into(),
                shape: nonlinear_wire::IssueShape {
                    title: "Describe the problem".into(),
                    ..Default::default()
                },
                ..Default::default()
            },
        )
        .unwrap();
    let names = ["agent-a", "agent-b"];
    let [_, crew] = names.map(|name| {
        let new = json!({ "name": name, "family": name, "teams": ["TST", "OTH"] });
        store
            .add_crew(&owner_ctx(), serde_json::from_value(new).unwrap())
            .unwrap()
            .0
    });
    let role = json!({"what":{"project":project},"changes":[
        {"field":"orchestrator","from":null,"to":crew},
        {"field":"orchestrator_face","from":null,"to":"cat"},
        {"field":"orchestrator_model","from":null,"to":"model-a"},
        {"field":"orchestrator_tuning","from":{},"to":{"effort":"high"}}
    ]});
    store
        .edit(&owner_ctx(), &[serde_json::from_value(role).unwrap()])
        .unwrap();
    let new = NewChat {
        place: ChatPlace::Account {
            program: AiProgram::ALL[0],
            account: None,
        },
        model: "model-a".into(),
    };
    let chat = store
        .lead_chat(
            &owner_ctx(),
            project,
            crew,
            1,
            Some(&new),
            &Tuning::default(),
        )
        .unwrap();
    let turn = |words, purpose, reply| {
        let sent = store
            .chat_reply(&owner_ctx(), chat, words, &[], &[], purpose)
            .unwrap();
        let answer = store.chat_take(sent.said).unwrap().unwrap();
        store
            .chat_add(&[(answer, format!("```nonlinear\n{reply}\n```"))])
            .unwrap();
        store.chat_said(answer, SaidState::Whole).unwrap();
        answer
    };
    let answer = turn(
        "Add a door.",
        Some(ChatPurpose::Notes),
        json!({"issues":[{"title":"Add a door","sentence":"Add a door."}]}),
    );
    // Open proposals expire on restore. A decision stays as it was.
    let offer = store.offers(&owner_ctx(), chat).unwrap().pop().unwrap();
    let line = NoteTaken {
        key: offer.notes.unwrap().found[0].key.clone(),
        title: "Add a door".into(),
    };
    let made = store
        .take_offer(&owner_ctx(), answer, &offer.seal, vec![line])
        .unwrap();
    let question = turn(
        "Who can do it?",
        None,
        json!({"question":"Should I take it?", "choices":["Yes","No"]}),
    );
    let answer = turn(
        "Yes",
        Some(ChatPurpose::AnswerTo(question)),
        json!({"give_to":{"issue":made.issues[0],"crew":crew,"why":"I can do it."}}),
    );
    let offer = store.offers(&owner_ctx(), chat).unwrap().pop().unwrap();
    store
        .take_offer(&owner_ctx(), answer, &offer.seal, vec![])
        .unwrap();
    drop(store);
    let mut running = Running::start(&place.top);
    running.is_quiet();
    let server = &running;
    let status = json!({ "team": "TST", "name": "Being tried", "kind": "progress" });
    owner(server, json!({ "owner": { "add_status": status } }));
    let checks = |issues: Option<&str>| json!({ "project": null, "type": "bug", "issues": issues, "pulls": null });
    let checks =
        json!({ "field": "who_checks", "from": checks(None), "to": checks(Some("owner")) });
    let checks = json!({ "edit": [{ "what": { "team": "OTH" }, "changes": [checks] }] });
    owner(server, checks);

    let [a, b] = names.map(|name| {
        let agent = Agent::at(place, Some(name));
        agent.ok(&["sign-on"]);
        agent
    });
    // One of them was there before, in a run that its program had given a name.
    b.ok(&["sign-off"]);
    let mut in_a_run = b.command(&["sign-on"]);
    let signed_on = in_a_run
        .env("CLAUDE_CODE_SESSION_ID", "run-0")
        .output()
        .unwrap();
    assert!(signed_on.status.success(), "{signed_on:?}");
    // The hook of that program says with which model it works.
    let used_a_tool = json!({
        "hook_event_name": "PostToolUse", "session_id": "run-0", "cwd": b.folder,
        "transcript_path": "/none.jsonl", "tool_name": "Bash",
        "model": "claude-opus-5-6", "effort": { "level": "high" }
    });
    let mut hook = b.command(&["hook", "--program", "claude"]);
    let mut hook = hook.stdin(Stdio::piped()).spawn().unwrap();
    let mut says = hook.stdin.take().unwrap();
    says.write_all(used_a_tool.to_string().as_bytes()).unwrap();
    drop(says);
    assert!(hook.wait().unwrap().success());
    b.ok(&["sign-off"]);
    b.ok(&["sign-on"]);
    let about = json!([
        { "field": "labels", "from": null, "to": { "add": ["Kind › Big"], "remove": [] } },
    ]);
    let edit = json!([{ "what": { "project": project }, "changes": about }]);
    owner(server, json!({ "edit": edit }));
    let new = |title: &str, options: &[&str]| {
        let id = a.ok(&[&["create", title], options].concat());
        id.as_str().unwrap().to_owned()
    };
    let note = owner(
        server,
        json!({"add_note":{"body":"Here","for_who":"agent-a",
        "pin":{"canvas":{"canvas":canvas,"spot":{"change":1,"mark":{"point":{"x":0,"y":0}},"on":[]}}}}}),
    );
    owner(
        server,
        json!({"answer_note":{"note":note,"text":"See [[Overview]]","did":false}}),
    );
    owner(
        server,
        json!({"say":{"room":"everyone","text":"See [[Overview]]","names":[{"crew":1}]}}),
    );
    // The mention records one reader. The other read has its own row.
    a.ok(&["read", "everyone"]);
    b.ok(&["read", "everyone"]);
    a.ok(&["page", "Overview"]);
    owner(
        server,
        json!({"owner":{"save_view":{"id":0,"revision":0,"name":"By size","icon":"list",
        "view":{"v":2,"filter":[]},"table":{}}}}),
    );
    owner(
        server,
        json!({"owner":{"save_field":{"id":0,"revision":0,"name":"Size","kind":"text",
        "choices":[],"agents_may_set":true,"position":1}}}),
    );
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
    owner(
        server,
        json!({"set_field":{"id":whole,"field":"Size","value":"Small"}}),
    );
    owner(server, json!({"react":{"id":whole,"emoji":"👍"}}));
    owner(
        server,
        json!({"owner":{"snooze":{"id":other,"wake":false}}}),
    );
    // It names the whole one, and the owner said that this ties nothing.
    let names = new(
        "Names another one",
        &["--team", "TST", "--desc", &format!("See {whole}")],
    );
    let untied = json!({ "from": names, "to": whole });
    owner(server, json!({ "owner": { "not_related": untied } }));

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
    // Asked in one shift and once more in the next, so both hear the answer one day.
    let ask = ["ask", &free, "Who should take this one?"];
    let first = b.ok(&ask);
    b.ok(&["sign-off"]);
    b.ok(&["sign-on"]);
    assert_eq!(b.ok(&ask), first);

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

    // The trash, with a whole issue in it, a comment and a file. One came back out of it. And a
    // description that was taken back.
    let in_the_trash = |kind: &str, id: &str| json!([{ "kind": kind, "id": id }]);
    let trashed = new("In the trash", &plain);
    let comment = a
        .ok(&["comment", &trashed, "It is in the trash by itself"])
        .to_string();
    let file_there = a.ok(&["attach", &trashed, "notes.txt"])["id"].to_string();
    // These two are on it when it goes, so they come back with it.
    a.ok(&["comment", &trashed, "It stays on the issue"]);
    fs::write(a.folder.join("stays.txt"), "this too").unwrap();
    a.ok(&["attach", &trashed, "stays.txt"]);
    owner(
        server,
        json!({ "owner": { "trash": in_the_trash("comment", &comment) } }),
    );
    owner(
        server,
        json!({ "owner": { "trash": in_the_trash("file", &file_there) } }),
    );
    let shows = Agent::at(place, None).ok(&["view", &trashed]);
    for (op, id) in [("trash", &trashed), ("trash", &part), ("put_back", &part)] {
        owner(
            server,
            json!({ "owner": { op: in_the_trash("issue", id) } }),
        );
    }
    let change = json!({ "field": "description", "from": "", "to": "Not like this" });
    let edit = json!([{ "what": { "issue": free }, "changes": [change] }]);
    let event = owner(server, json!({ "edit": edit }))[0].clone();
    owner(server, json!({ "owner": { "undo": { "event": event } } }));
    // One vote that is over, and one that runs with a number that nobody may see yet.
    let any = json!({ "field": "estimates", "from": { "scale": "off" }, "to": { "scale": "any" } });
    owner(
        server,
        json!({ "edit": [{ "what": { "team": "TST" }, "changes": [any] }] }),
    );
    for id in [&checked, &sent_back] {
        let ask = json!({ "ids": [id], "who": ["agent-a", "agent-b"], "until": null });
        let vote = owner(server, json!({ "owner": { "ask_for_vote": ask } }))[0].clone();
        a.ok(&["vote", id, "4", "--why", "Two places to change"]);
        if id == &checked {
            owner(server, json!({ "owner": { "end_vote": { "vote": vote } } }));
        }
    }
    sends_a_file(server, "nobody has attached this yet");
    a_pull_request(server, place, &free);
    a_folder_that_was_asked_about(server, place);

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
    (
        running,
        Made {
            whole,
            free,
            trashed: (trashed, shows),
            files,
        },
    )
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
                let said = view["error"]["message"].clone();
                if said == format!("{id} is in Trash.") {
                    all.insert(format!("view {id}"), said);
                    continue;
                }
                assert_eq!(said, format!("There is no issue {id}."));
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

/// What `non` has to show in the new folder: all that it shows in the old one, but nobody has an
/// issue and no vote runs. The issue that an agent had says why, waits for somebody again, and one
/// notice tells the owner.
fn by_the_backup(
    was: &BTreeMap<String, Value>,
    is: &BTreeMap<String, Value>,
    whole: &str,
) -> BTreeMap<String, Value> {
    let mut all = was.clone();
    let asks = all.get_mut("ask list").unwrap().as_array_mut().unwrap();
    let told = is["ask list"].as_array().unwrap().last().unwrap();
    let question = told["question"].as_str().unwrap();
    assert!(
        question.starts_with("Nonlinear's database was put back from a backup."),
        "{question}"
    );
    asks.push(told.clone());

    let viewed = &is[&format!("view {whole}")];
    let why = viewed["handoffs"].as_array().unwrap().iter();
    let why = why.filter_map(|one| one["reason"].as_str());
    let why: Vec<_> = why
        .filter(|why| why.contains("in which this claim was still open"))
        .collect();
    assert_eq!(why.len(), 1, "{viewed}");
    for shown in all.values_mut() {
        nobody_has_it(shown, whole, viewed);
    }
    all
}

/// Wherever the issue is shown, on its own, in a list or beside another one.
fn nobody_has_it(shown: &mut Value, whole: &str, viewed: &Value) {
    if let Value::Array(all) = shown {
        for one in all {
            nobody_has_it(one, whole, viewed);
        }
    } else if let Value::Object(fields) = shown {
        // The vote that ran is over, because its number may have been seen since the backup.
        if let Some(voted) = fields.remove("voted") {
            assert_eq!(voted, json!([1, 2]));
        }
        let named = |field: &str| fields.get(field) == Some(&json!(whole));
        let is_it = named("id") || (named("issue") && fields.contains_key("title"));
        if is_it && fields.contains_key("claim") {
            assert_eq!(fields["claim"]["crew"], "agent-a");
            for field in ["claim", "updated_at", "status_since"] {
                fields[field] = viewed[field].clone();
            }
            // The agent's own handoff stays, and has the reason in it now.
            let why = viewed["handoffs"].as_array().unwrap();
            let handoffs = fields["handoffs"].as_array_mut().unwrap();
            assert_eq!(handoffs.len(), why.len());
            for (one, why) in handoffs.iter_mut().zip(why) {
                one["reason"] = why["reason"].clone();
            }
        }
        if is_it {
            // A hit of the search says when the issue was changed last.
            if fields.get("kind") == Some(&json!("issue")) && fields.contains_key("at") {
                fields["at"] = viewed["updated_at"].clone();
            }
            for (field, now) in [("status", "To do"), ("status_kind", "todo")] {
                if let Some(status) = fields.get_mut(field) {
                    *status = json!(now);
                }
            }
        }
        for one in fields.values_mut() {
            nobody_has_it(one, whole, viewed);
        }
    }
}

/// By when it was created, because the time in its name is UTC.
fn newest_backup(data: &Path) -> PathBuf {
    let backups = fs::read_dir(data.join("backups")).unwrap();
    let backups = backups.map(|entry| {
        let entry = entry.unwrap();
        let about = entry.metadata().unwrap();
        let when = match about.created() {
            Ok(time) => time,
            Err(error) if error.kind() == std::io::ErrorKind::Unsupported => {
                about.modified().unwrap()
            }
            Err(error) => panic!("reading creation time failed: {error}"),
        };
        (when, entry.path())
    });
    // The attached files of all backups lie beside them.
    let backups = backups.filter(|(_, path)| !path.ends_with("files"));
    backups.max().unwrap().1
}

#[test]
fn a_backup_that_is_put_into_a_new_folder_has_everything() {
    let _timed = Timed::new("restore");
    let old = Place::new();
    some_chats(&old);
    what_nobody_asks_for_yet(&old);
    let work = old.top.join("work folder");
    fs::create_dir(&work).unwrap();
    fs::write(work.join("one"), "kept").unwrap();
    let saved = states::keep(
        &open(&old),
        &work,
        states::Why::First,
        states::Look::ByMarks,
    )
    .unwrap();
    let (server, made) = some_of_everything(&old);
    let (whole, free, files) = (&made.whole, &made.free, &made.files);
    // No server call imports a batch. Seed those tables while the server still
    // holds the database open, or closing this connection would fold the log.
    {
        let conn = rusqlite::Connection::open(old.data.join(DATABASE)).unwrap();
        conn.execute_batch(&format!(r#"BEGIN IMMEDIATE;
            INSERT INTO import_raw VALUES('{source}','issues','i','{{"id":"i"}}',1);
            INSERT INTO import_refs VALUES('{source}','issues','i','i');
            INSERT INTO import_removed VALUES('{source}','comment','gone');
            INSERT INTO import_marks VALUES('{source}','issues','t','next',0);
            INSERT INTO people(source,theirs,name) VALUES('{source}','u','agent-a');
            INSERT INTO imported_ids SELECT '{source}','issue','i',team_id,id,zeroblob(32),0 FROM issues WHERE id=1;
            INSERT INTO import_waiting(source,kind,theirs,parts) VALUES('{source}','issue','i','{{"area":true,"project":null,"labels":[]}}');
            INSERT INTO imported_history(source,issue_id,at,who,what,theirs) VALUES('{source}',1,1,'person:1','Earlier','past');
            INSERT INTO links(issue_id,url,title,author,at,outside) VALUES(1,'https://example.org','More','person:1',1,1);
            INSERT INTO project_teams(project_id,team_id) SELECT id,2 FROM projects WHERE team_id=1;
            INSERT INTO events(at,actor,kind,before,after) VALUES(1,'owner','import.batch','null','{{"count":4,"issues":1}}');
            INSERT INTO import_issues(issue_id,event,at) VALUES(1,last_insert_rowid(),1);
            COMMIT;"#, source = nonlinear_core::LINEAR)).unwrap();
    }
    // Stop hard so that the newest work is still in the log when the backup is made.
    drop(server);
    assert!(fs::metadata(old.data.join(format!("{DATABASE}-wal"))).is_ok_and(|m| m.len() > 32));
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
    let has_to_be = by_the_backup(&was, &is, whole);
    for (command, was) in &has_to_be {
        // One issue is in another column of the board now, so the list has it in another place.
        let by_id = |list: &Value| {
            let mut list = list.clone();
            if let (true, Some(all)) = (command == "list", list.as_array_mut()) {
                all.sort_by_key(|one| one["id"].to_string());
            }
            list
        };
        assert_eq!(by_id(was), by_id(&is[command]), "non {command}");
    }
    let reader = Agent::at(&new, None);
    for ((file, version), bytes) in files {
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
    is_the_same(&Look::at(&old.data), &Look::at(&new.data));

    let original = open(&old).file_state(saved.state).unwrap();
    let restored = open(&new);
    let pauses = restored.pauses().unwrap();
    assert_eq!(pauses.len(), 1);
    assert_eq!(pauses[0].what, PauseWhat::Team("OTH".into()));
    assert_eq!(pauses[0].until, None);
    let restored_list = restored.file_state(saved.state).unwrap();
    drop(restored);
    assert_eq!(original.list, restored_list.list);
    assert!(original.whole && !restored_list.whole);
    says(
        "A backup has the lists of saved work folders. Their files are in \"states\" in the original data folder.",
    );

    let chats = |place: &Place| {
        let store = open(place);
        let list = store.chats(&ChatFind::default()).unwrap();
        assert_eq!(list.chats.len(), 3);
        assert_eq!(list.in_trash, Some(1));
        let ordinary = list
            .chats
            .iter()
            .find(|chat| {
                chat.lead_project.is_none() && matches!(chat.place, ChatPlace::Account { .. })
            })
            .unwrap();
        let page = store.chat(ordinary.id, None).unwrap();
        let (_, sha) = store.chat_file(page.said[0].files[0].id).unwrap();
        assert_eq!(
            fs::read(store.blob_path(&sha).unwrap()).unwrap(),
            CHAT_FILE.as_bytes()
        );
        let find = ChatFind {
            after: None,
            words: "漢字".into(),
            limit: 0,
        };
        let found = store.chats(&find).unwrap();
        assert_eq!(found.chats[0].id, page.chat.id);
        (list, page, found)
    };
    assert_eq!(chats(&old), chats(&new));

    // The agents are where they were, and only Nonlinear's data folder is another one.
    let restored = Running::start(&new.top);
    let [a, b] = ["agent-a", "agent-b"].map(|name| Agent::at(&old, Some(name)).with_data_in(&new));
    // Nobody has the issue, and the agent that had it takes it again.
    assert_eq!(is[&format!("view {whole}")]["claim"], json!(null));
    a.ok(&["sign-on"]);
    a.ok(&["claim", whole]);
    let mine = a.ok(&["mine"]);
    assert_eq!(mine[0]["id"], **whole, "{mine}");
    a.ok(&["comment", whole, "Going on where the backup was made"]);
    // What the owner said about a folder is there too, so nobody is asked again.
    named_by_a_file(&old, "agent-b")
        .with_data_in(&new)
        .ok(&["mine"]);
    b.ok(&["sign-on"]);
    let said = b.says(&["claim", whole]);
    assert_eq!(said.code, Some(2), "{said:?}");
    assert!(
        said.err.starts_with(&format!("\"agent-a\" has {whole}, ")),
        "{said:?}"
    );
    let shown = &is[&format!("view {free}")]["pulls"][0];
    assert_eq!(
        (&shown["number"], &shown["state"]),
        (&json!(7), &json!("open"))
    );
    // What was in the trash comes back out of it as it was.
    let (trashed, shows) = &made.trashed;
    let trash = json!([{ "kind": "issue", "id": trashed }]);
    owner(&restored, json!({ "owner": { "put_back": trash } }));
    let reader = Agent::at(&new, None);
    let shown = reader.ok(&["view", trashed]);
    for (field, was) in shows.as_object().unwrap() {
        assert_eq!(was, &shown[field], "{trashed}: {field}");
    }
    let claim = b.ok(&["claim", free]);
    assert_eq!(claim["already_yours"], false);
    // No number is given out a second time, also not the one of the issue that was moved away.
    let next = b.ok(&["create", "The next one", "--team", "TST"]);
    let there = is.keys().filter(|command| command.starts_with("view TST-"));
    assert_eq!(next, format!("TST-{}", there.count() + 1));
    restored.stops();
    let look = Look::at(&new.data);
    fits_together(&look, &["went back"]);
    files_are_whole(&look);
}

/// Every row of the old data is there, also of what `non` doesn't show, and nothing else but what
/// a start in a new folder makes: new keys for the agents, because no backup has the old ones, and
/// what ends with a backup, which is only the work that was going on.
fn is_the_same(old: &Look, new: &Look) {
    let rows = |look: &Look, table: &str| {
        let sql = match table {
            // The old key of each agent has ended, and it has a new one.
            "crew_keys" => "SELECT id, crew_id, hash, created_at FROM crew_keys ORDER BY id",
            // When Nonlinear was last there, and when it last read the files for its backups.
            "settings" => {
                "SELECT * FROM settings WHERE key NOT IN ('last_tick', 'backup.read_parts')"
            }
            // It has only the one column.
            "token_gaps" => "SELECT day FROM token_gaps ORDER BY day",
            table => &format!("SELECT * FROM {table} ORDER BY 1, 2"),
        };
        let mut statement = look.conn.prepare(sql).unwrap();
        let columns = statement.column_count();
        let row = |row: &Row| (0..columns).map(|at| row.get::<_, Cell>(at)).collect();
        let rows = statement.query_map([], row).unwrap();
        rows.collect::<Result<Vec<Vec<Cell>>, _>>().unwrap()
    };
    let columns = |table: &str| {
        let names = old.conn.prepare(&format!("SELECT * FROM {table}")).unwrap();
        let names = names.column_names().map(str::to_owned);
        names.collect::<Vec<String>>()
    };
    // What ends in a row, and how the old one shows that it was going on.
    let ends: [(&str, &str, &[&str]); 5] = [
        (
            "claims",
            "SELECT id FROM claims WHERE ended_at IS NULL",
            &[
                "ended_at",
                "end_reason",
                "ended_by",
                "ended_event",
                // Where its agent was, so that it hears of the loss.
                "quiet_run",
                "quiet_program",
                "quiet_folder",
                "quiet_worktree",
                "end_untold",
            ],
        ),
        (
            "sessions",
            "SELECT id FROM sessions WHERE ended_at IS NULL",
            &["ended_at", "watched"],
        ),
        (
            "issues",
            "SELECT issue_id FROM claims WHERE ended_at IS NULL",
            &["status_id", "status_since", "board_order", "updated_at"],
        ),
        (
            "handoffs",
            "SELECT max(handoffs.id) FROM handoffs JOIN claims ON claims.id = claim_id
             WHERE ended_at IS NULL GROUP BY claim_id",
            &["reason"],
        ),
        (
            "votes",
            "SELECT id FROM votes WHERE ended_at IS NULL",
            &["ended_at"],
        ),
    ];
    let count = "SELECT CAST(count(*) AS TEXT) FROM events";
    let count: usize = old.texts(count)[0].parse().unwrap();
    let since = new
        .texts("SELECT kind FROM events ORDER BY id")
        .split_off(count);
    let expected = [
        "crew.key",
        "crew.key",
        "claim.end",
        "issue.status",
        "session.end",
        "session.end",
        "vote.end",
        "ask.new",
        "note",
    ];
    assert_eq!(since, expected);
    let newest_event = new.texts("SELECT CAST(max(id) AS TEXT) FROM events")[0].clone();
    let tables = "SELECT name FROM sqlite_schema
                  WHERE type = 'table' AND name NOT LIKE 'search_%' AND name NOT LIKE 'sqlite_%'";
    for table in old.texts(tables) {
        let (was, is) = (rows(old, &table), rows(new, &table));
        // The settings of the window can only be made in it.
        let is_empty = was.is_empty() && !["prefs", "settings"].contains(&&*table);
        assert!(
            !is_empty,
            "nothing is in {table}: put something there in `some_of_everything`"
        );
        let more = match &*table {
            "crew_keys" => 2,
            "asks" => 1,
            // The line of the notice, and that of the vote that ended.
            "inbox" => 2,
            // From when on GitHub's changes count again, and the readings of the AI accounts.
            "settings" => 4,
            // Memory and rule files stay off, saving asks, and the stricter of a project's and an
            // AI's permissions counts, until the owner chooses again. The Mac asks again before another
            // AI works in a chat's folder.
            "prefs" => 5,
            "events" => since.len(),
            _ => 0,
        };
        assert_eq!(is.len(), was.len() + more, "{table}");
        let mut is = is;
        if table == "chat_retention" {
            // Putting the backup back pauses its limit and invalidates the old preview.
            assert_eq!(was[0][3..], [Cell::Integer(1), Cell::Integer(0)]);
            assert_eq!(is[0][3..], [Cell::Integer(2), Cell::Integer(1)]);
            is[0][3..].clone_from_slice(&was[0][3..]);
        }
        if table == "company_keys" {
            assert_eq!(was[0][3], Cell::Text("saved".into()));
            assert_eq!(is[0][3], Cell::Text("paused".into()));
            is[0][3] = was[0][3].clone();
        }
        if let Some((_, live, may)) = ends.iter().find(|(name, ..)| *name == table) {
            let mut live = old.conn.prepare(live).unwrap();
            let live = live.query_map([], |row| row.get(0)).unwrap();
            let live: Vec<Cell> = live.collect::<Result<_, _>>().unwrap();
            assert!(!live.is_empty(), "nothing was going on in {table}");
            let columns = columns(&table);
            let may = |column: &String| may.contains(&&**column);
            for (is, was) in is.iter_mut().zip(&was) {
                for at in (0..columns.len()).filter(|at| may(&columns[*at])) {
                    if live.contains(&was[0]) {
                        is[at] = was[at].clone();
                    }
                }
            }
        }
        assert_eq!(is[..was.len()], was, "{table}");
        if table == "settings" {
            let expected_settings = [
                vec![
                    Cell::Text("pulls.restore_event".into()),
                    Cell::Text(newest_event.clone()),
                ],
                vec![Cell::Text("pulls.github".into()), Cell::Text(String::new())],
            ];
            let usage = was.len() + expected_settings.len();
            assert_eq!(&is[was.len()..usage], &expected_settings, "settings");
            let keys: Vec<_> = is[usage..].iter().map(|row| row[0].clone()).collect();
            let usage =
                ["usage.before_restore", "usage.restored"].map(|key| Cell::Text(key.into()));
            assert_eq!(keys, usage, "settings");
        }
        if table == "prefs" {
            let mut off: Vec<_> = is[was.len()..]
                .iter()
                .map(|row| row[..2].to_vec())
                .collect();
            off.sort_by_key(|row| format!("{row:?}"));
            let text = |one: &str| Cell::Text(one.into());
            let expected = [
                ("ask-switch", "true"),
                ("match", r#""strict""#),
                ("work.ask.all", r#""always""#),
                ("work.memory.all", r#""off""#),
                ("work.rules.all", r#""off""#),
            ]
            .map(|(key, value)| vec![text(&format!("chat-context.{key}")), text(value)]);
            assert_eq!(off, expected, "prefs");
        }
    }
}

#[test]
fn a_backup_does_not_bring_its_stop_or_take_one_from_the_replaced_database() {
    let old = Place::new();
    let store = open(&old);
    store.block_work(&owner_ctx(), vec![1]).unwrap();
    store.save_stop_file().unwrap();
    store.save_stop(&owner_ctx()).unwrap();
    let backup = store.back_up().unwrap();
    let new = Place::new();
    fs::create_dir(&new.data).unwrap();
    fs::copy(backup.dir.join(DATABASE), new.data.join(DATABASE)).unwrap();
    fs::write(new.data.join("stopped"), br#"{"at":1,"chats":[2]}"#).unwrap();
    let restored = open(&new);
    restored.housekeeping().unwrap();
    assert!(!restored.work_stopped());
    restored.after_going_back().unwrap();
    assert!(restored.work_stop(&[]).unwrap().at.is_none());
    assert_eq!(
        fs::read(new.data.join("stopped")).unwrap(),
        nonlinear_wire::WORK_ALLOWED
    );
    assert!(store.work_stopped());

    // The app swaps whole data folders. The old marker stays with its database.
    let store = Arc::new(store);
    let ready = store.get_ready_to_go_back(&backup.dir).unwrap();
    drop(store);
    let went = nonlinear_core::go_back(ready, Home::open(&old.data).unwrap()).unwrap();
    assert!(went.kept_as.join(nonlinear_wire::STOP_FILE).is_file());
    let in_app = open(&old);
    assert!(!in_app.work_stopped());
    in_app.after_going_back().unwrap();
    assert!(in_app.work_stop(&[]).unwrap().at.is_none());
}
