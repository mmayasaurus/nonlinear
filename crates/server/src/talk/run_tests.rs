#![allow(clippy::unwrap_used)]

use super::*;
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{ModelAt, NewMacModel};
use nonlinear_wire::ChatOp;
use serde_json::{Value, json};

fn with_model() -> (TempDir, Arc<App>, i64) {
    let b = Bench::new();
    let store = Arc::new(b.store);
    let bin = store.dir().join(".local/bin");
    fs::create_dir_all(&bin).unwrap();
    nonlinear_core::testing::stand_in(&bin.join("splash"), "exit 1");
    let settings = crate::Settings {
        places: Some(crate::Places::under(store.dir())),
        ..crate::Settings::default()
    };
    let app = Arc::new(App::new(Arc::clone(&store), 1, settings).unwrap());
    let model = store
        .mac_model_add(
            &owner_ctx(),
            &NewMacModel {
                engine: 1,
                name: "model-a".into(),
                model: ModelAt::Folder(store.dir().into()),
                helper: None,
                start: Tuning::default(),
                opens: Vec::new(),
            },
        )
        .unwrap();
    (b.dir, app, model)
}

#[test]
fn a_held_note_says_what_to_end() {
    let (_dir, app, model) = with_model();
    let (_note, _input) =
        Note::begin(&app.store.dir().join(ENGINES), model, app.store.dir()).unwrap();
    app.own
        .launch(&app, &app.store.mac_model(model).unwrap())
        .unwrap();
    let run = app.own.runs.of(model).unwrap();
    run.wait();
    let Is::Failed { says, .. } = run.is() else {
        panic!("the note is still held");
    };
    assert!(says.contains("Activity Monitor"), "{says}");
}

fn running(model: i64, since: Ms) -> Arc<Run> {
    Arc::new(Run {
        model,
        since,
        with: (
            serde_json::from_value(json!({"internet": true})).unwrap(),
            None,
            None,
        ),
        reach: Reach {
            door: Door::Socket(PathBuf::new()),
            key: None,
            only: None,
        },
        is: watch::Sender::new(Is::Starting),
        stop: AtomicBool::new(false),
    })
}

fn view(app: &Arc<App>) -> Value {
    let answer = crate::talk::own_calls::answer(app, &owner_ctx(), ChatOp::MacModels).unwrap();
    answer["models"][0].clone()
}

fn picker(app: &Arc<App>) -> Value {
    let answer = crate::chats::answer(app, &owner_ctx(), ChatOp::Models).unwrap();
    answer[0]["note"].clone()
}

#[test]
fn a_model_waits_for_one_already_stopping() {
    let (_dir, app, model) = with_model();
    let old = running(model + 1, app.store.now());
    old.ask_to_end();
    app.own.runs.all().insert(old.model, Arc::clone(&old));
    // A busy note tells us when the new one actually tries to start.
    let (_note, _input) =
        Note::begin(&app.store.dir().join(ENGINES), model, app.store.dir()).unwrap();
    assert_eq!(picker(&app), "Stays on this Mac.");
    app.own
        .launch(&app, &app.store.mac_model(model).unwrap())
        .unwrap();
    let next = app.own.runs.of(model).unwrap();
    let waiting = view(&app);
    let offered = picker(&app);
    set(&Arc::downgrade(&app), &old, Is::Ended);
    let until = Instant::now() + GRACE;
    while !next.is().is_over() {
        assert!(Instant::now() < until, "the new model never tried to start");
        thread::sleep(PAUSE);
    }
    assert_eq!(
        offered,
        "Stays on this Mac. Waiting for another model to stop."
    );
    assert_eq!(waiting["line"], offered);
    assert!(waiting["state"]["starting"].is_object());
    assert!(
        view(&app)["state"]["failed"]["says"]
            .as_str()
            .unwrap()
            .contains("Activity Monitor")
    );
    assert_eq!(view(&app)["line"], "Stays on this Mac.");
    assert_eq!(picker(&app), "Stays on this Mac.");
}

#[test]
fn a_waiting_model_can_stop_before_the_other_one_ends() {
    let (_dir, app, model) = with_model();
    let runs = &app.own.runs;
    let old = running(model + 1, app.store.now());
    old.ask_to_end();
    runs.all().insert(old.model, Arc::clone(&old));
    let model = app.store.mac_model(model).unwrap();
    // A second start still has to wait for the same one.
    for shutdown in [false, true] {
        app.own.launch(&app, &model).unwrap();
        let next = runs.of(model.id).unwrap();
        assert_eq!(next.is(), Is::Waiting);
        if shutdown {
            runs.begin_the_end();
        } else {
            next.ask_to_end();
        }
        let until = Instant::now() + GRACE;
        while next.is() == Is::Waiting && Instant::now() < until {
            thread::sleep(PAUSE);
        }
        let state = next.is();
        if state != Is::Ended || shutdown {
            set(&Arc::downgrade(&app), &old, Is::Ended);
        }
        assert_eq!(state, Is::Ended);
    }
    runs.wait_for_the_end();
}

#[test]
fn putting_a_model_away_twice_with_one_request_leaves_a_later_start_alone() {
    use crate::talk::own_calls::set as change_model;
    let (_dir, app, model) = with_model();
    let change = |away| ChatOp::MacChange {
        model,
        change: nonlinear_wire::MacChange::Away(away),
    };
    let ctx = owner_ctx();
    change_model(&app, &ctx, change(true), None).unwrap();
    change_model(&app, &owner_ctx(), change(false), None).unwrap();
    // Keep the new start waiting so that it cannot end by itself.
    let old = running(model + 1, app.store.now());
    old.ask_to_end();
    app.own.runs.all().insert(old.model, Arc::clone(&old));
    app.own
        .launch(&app, &app.store.mac_model(model).unwrap())
        .unwrap();
    change_model(&app, &ctx, change(true), None).unwrap();
    let up = app.own.runs.is_up(model);
    app.own.runs.end(model);
    set(&Arc::downgrade(&app), &old, Is::Ended);
    assert!(up);
    assert!(!app.store.mac_model(model).unwrap().is_away);
    assert!(change_model(&app, &ctx, change(false), None).is_err());
}

#[test]
fn replaying_a_start_or_stop_does_not_undo_a_later_press() {
    let (_dir, app, model) = with_model();
    let runs = &app.own.runs;
    let old = running(model + 1, app.store.now());
    old.ask_to_end();
    runs.all().insert(old.model, Arc::clone(&old));
    let start =
        |ctx| crate::talk::own_calls::answer(&app, ctx, ChatOp::MacStart { model }).unwrap();
    let stop = |ctx| crate::talk::own_calls::answer(&app, ctx, ChatOp::MacStop { model }).unwrap();
    let (first, second) = (owner_ctx(), owner_ctx());
    start(&first);
    stop(&second);
    start(&first);
    let started_again = runs.is_up(model);
    start(&owner_ctx());
    stop(&second);
    let still_up = runs.is_up(model);
    runs.end(model);
    set(&Arc::downgrade(&app), &old, Is::Ended);
    assert_eq!((started_again, still_up), (false, true));
}

#[test]
fn a_new_setting_counts_only_from_the_next_start() {
    let (_dir, app, model) = with_model();
    let store = &app.store;
    let run = running(model, store.now());
    app.own.runs.all().insert(model, run.clone());
    let running = view(&app);
    let offered = picker(&app);
    run.ask_to_end();
    let stopping = view(&app);
    let again = app.own.launch(&app, &store.mac_model(model).unwrap());
    let still = app.own.runs.of(model).unwrap();
    set(&Arc::downgrade(&app), &run, Is::Ended);
    assert_eq!(running["start"], json!({}));
    assert_eq!(running["needs_restart"], true);
    assert_eq!(running["opened"], json!(["may use the internet"]));
    assert_eq!(
        running["line"],
        "It no longer stays on this Mac alone. Changes take effect at the next start."
    );
    assert_eq!(offered, running["line"]);
    assert_eq!(picker(&app), "Stays on this Mac.");
    assert_eq!(stopping["opened"], running["opened"]);
    assert!(again.is_err() && Arc::ptr_eq(&run, &still));
    assert_eq!(stopping["state"], running["state"]);
    assert_eq!(view(&app)["line"], "Stays on this Mac.");
}

#[test]
fn a_child_keeps_the_group_and_the_note_after_the_leader_ends() {
    use std::os::unix::process::CommandExt;
    for (gone, detached) in [(false, false), (true, false), (true, true), (false, true)] {
        let dir = TempDir::new().unwrap();
        let (note, input) = Note::begin(dir.path(), 1, dir.path()).unwrap();
        // In the last case the group loses the note between TERM and KILL.
        let mut leader = Command::new("/bin/sleep")
            .stdin(input.try_clone().unwrap())
            .arg("30")
            .process_group(0)
            .spawn()
            .unwrap();
        let pid = leader.id();
        writeln!(&note.file, "{pid}\nthen").unwrap();
        let path = note.path.clone();
        drop(note);
        // This one needs the second signal. Both are ours to wait for.
        // If the only holder left the group, its old number could now be
        // another group's. Keep the note here to stand for that holder.
        let stdin = if detached {
            Stdio::null()
        } else {
            Stdio::from(input.try_clone().unwrap())
        };
        let mut child = Command::new("/bin/sh")
            .args(["-c", "trap '' TERM; echo x; exec /bin/sleep 30"])
            .process_group(pid.cast_signed())
            .stdin(stdin)
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        let _held = detached.then_some(input);
        child.stdout.take().unwrap().read_exact(&mut [0]).unwrap();
        if gone {
            leader.kill().unwrap();
            leader.wait().unwrap();
        }
        let result = end_leftover(
            &path,
            |_| {
                let mut found = Vec::new();
                if leader.try_wait().unwrap().is_none() {
                    found.push(Process {
                        pid,
                        began: "then".into(),
                    });
                }
                Some(found)
            },
            group_has_note,
        );
        let survived = child.try_wait().unwrap().is_none();
        for program in [&mut leader, &mut child] {
            let _ = program.kill();
            program.wait().unwrap();
        }
        if detached {
            assert!(survived && result.is_err() && path.exists());
        } else {
            result.unwrap();
            assert!(!path.exists());
        }
    }
}

/// How it ends for a program of ours if the Mac answers like this, one answer after the other.
fn ended_by(answers: &[Option<bool>]) -> (bool, usize) {
    use std::os::unix::process::CommandExt;
    let dir = TempDir::new().unwrap();
    let (note, input) = Note::begin(dir.path(), 1, dir.path()).unwrap();
    let mut old = Command::new("/bin/sleep")
        .arg("30")
        .process_group(0)
        .stdin(Stdio::from(input))
        .spawn()
        .unwrap();
    let pid = old.id();
    writeln!(&note.file, "{pid}\nthen").unwrap();
    let path = note.path.clone();
    drop(note);
    let mut asked = 0;
    let result = end_leftover(
        &path,
        |_| {
            let began = "then".into();
            Some(vec![Process { pid, began }])
        },
        |_, _| {
            asked += 1;
            answers[asked - 1]
        },
    );
    let _ = old.kill();
    old.wait().unwrap();
    assert_eq!(result.is_err(), path.exists());
    (result.is_ok(), asked)
}

#[test]
fn a_mac_that_gives_no_answer_in_time_is_asked_again_and_a_no_is_a_no() {
    assert_eq!(ended_by(&[Some(true)]), (true, 1));
    assert_eq!(ended_by(&[None, None, Some(true)]), (true, 3));
    assert_eq!(ended_by(&[None, None, None]), (false, 3));
    assert_eq!(ended_by(&[Some(false)]), (false, 1));
    assert_eq!(ended_by(&[None, Some(false)]), (false, 2));
}

#[test]
fn even_a_matching_leader_needs_the_note_in_its_group() {
    use std::os::unix::process::CommandExt;
    let dir = TempDir::new().unwrap();
    let (note, _held_elsewhere) = Note::begin(dir.path(), 1, dir.path()).unwrap();
    let mut leader = Command::new("/bin/sleep")
        .arg("30")
        .process_group(0)
        .spawn()
        .unwrap();
    let pid = leader.id();
    writeln!(&note.file, "{pid}\nthen").unwrap();
    let result = end_leftover(
        &note.path,
        |_| {
            Some(vec![Process {
                pid,
                began: "then".into(),
            }])
        },
        group_has_note,
    );
    let survived = leader.try_wait().unwrap().is_none();
    let _ = leader.kill();
    leader.wait().unwrap();
    assert!(survived && result.is_err());
}

#[test]
fn a_held_note_does_not_make_a_reused_number_ours() {
    let dir = TempDir::new().unwrap();
    let (note, input) = Note::begin(dir.path(), 1, dir.path()).unwrap();
    let mut other = Command::new("/bin/sleep").arg("30").spawn().unwrap();
    writeln!(&note.file, "{}\na different beginning", other.id()).unwrap();
    let path = note.path.clone();
    drop(note);
    let result = end_leftover(&path, Process::find_all, group_has_note);
    let ended = other.try_wait().unwrap().is_some();
    if !ended {
        other.kill().unwrap();
        other.wait().unwrap();
    }
    drop(input);
    assert!(!ended, "the number had gone to another program");
    assert!(result.is_err() && path.exists());
}

#[test]
fn a_path_is_only_its_last_name() {
    for (line, expected) in [
        (
            "error: /Volumes/a/b.gguf is corrupt",
            "error: …/b.gguf is corrupt",
        ),
        ("(\"/a/b\",'/c/d/')", "(\"…/b\",'…/d')"),
        ("--dir=/a/b,/c/d", "--dir=…/b,…/d"),
        ("~/a and ~/a/b", "~/a and …/b"),
        ("file:///Users/a/b", "file:…/b"),
        // No path of this Mac.
        ("see https://example.com/a/b", "see https://example.com/a/b"),
        (
            "GET /ready 200, 3/4 done, a / b",
            "GET /ready 200, 3/4 done, a / b",
        ),
        ("", ""),
    ] {
        assert_eq!(without_paths(line), expected);
    }
}

#[test]
fn the_program_gets_the_lock_and_its_arguments_unchanged() {
    let dir = TempDir::new().unwrap();
    let (note, input) = Note::begin(dir.path(), 1, dir.path()).unwrap();
    let program = dir.path().join("a program");
    nonlinear_core::testing::stand_in(&program, r#"echo "$1"; echo error >&2; exec /bin/sleep 30"#);
    let mut command = waiting(&program);
    command.env_clear().arg("$1 & 'two'");
    let mut child = Asked::start(command, Stdio::piped(), Stdio::from(input)).unwrap();
    let path = note.path.clone();
    drop(note);
    child
        .program
        .stdin
        .take()
        .unwrap()
        .write_all(b"go\n")
        .unwrap();
    let mut lines = Lines::of(&mut child, &[]);
    let began = Instant::now();
    while lines.lines.len() < 2 && began.elapsed() < GRACE {
        lines.hear();
        thread::sleep(PAUSE);
    }
    assert_eq!(lines.last(), ["$1 & 'two'", "error"]);
    assert!(is_held(&open(&path, false).unwrap()).unwrap());
    drop(child);
    end_leftover(&path, Process::find_all, group_has_note).unwrap();
}

/// Stop just after spawn, before Note::has. The child must never reach the model.
#[test]
fn a_hard_stop_before_the_note_is_whole() {
    const HERE: &str = "NONLINEAR_TEST_BEFORE_NOTE";
    if let Some(dir) = std::env::var_os(HERE) {
        let dir = Path::new(&dir);
        let (_note, input) = Note::begin(dir, 1, dir).unwrap();
        let command = waiting(&dir.join("program"));
        let _program = Asked::start(command, Stdio::piped(), Stdio::from(input)).unwrap();
        // No destructors run.
        std::process::exit(0);
    }
    let dir = TempDir::new().unwrap();
    let marker = dir.path().join("started");
    nonlinear_core::testing::stand_in(
        &dir.path().join("program"),
        &format!("touch '{}'", marker.display()),
    );
    let status = Command::new(std::env::current_exe().unwrap())
        .arg("a_hard_stop_before_the_note_is_whole")
        .env(HERE, dir.path())
        .status()
        .unwrap();
    assert!(status.success());
    let path = dir.path().join("1");
    assert!(is_free_soon(&open(&path, false).unwrap()).unwrap());
    end_leftover(&path, Process::find_all, group_has_note).unwrap();
    assert!(!marker.exists());
}

// Use this test executable as the stand-in. A shell script would need
// permission to run a second program inside the sandbox.
#[cfg(target_os = "macos")]
#[test]
fn confined_llama_reads_only_the_model_and_cannot_connect() {
    const TEST: &str = "confined_llama_reads_only_the_model_and_cannot_connect";
    const TRIAL: &str = "NONLINEAR_LLAMA_TRIAL";
    const FILE: &str = "NONLINEAR_LLAMA_FILE";
    if let Some(file) = std::env::var_os(FILE) {
        assert!(std::env::var_os("LLAMA_ARG_HOST").is_none());
        let file = Path::new(&file);
        let at = fs::read_to_string(file).unwrap();
        // The second part of the same model, which is a link.
        let second = file.with_file_name("model-00002-of-00002.gguf");
        assert_eq!(fs::read_to_string(second).unwrap(), "more");
        assert_eq!(
            fs::read(file.with_file_name("private")).unwrap_err().kind(),
            ErrorKind::PermissionDenied
        );
        assert_eq!(
            TcpStream::connect(at.parse::<SocketAddr>().unwrap())
                .unwrap_err()
                .kind(),
            ErrorKind::PermissionDenied
        );
        return;
    }
    let program = std::env::current_exe().unwrap();
    if std::env::var_os(TRIAL).is_none() {
        let status = Command::new(program)
            .arg(TEST)
            .env(TRIAL, "1")
            .env("LLAMA_ARG_HOST", "unwanted")
            .status()
            .unwrap();
        assert!(status.success());
        return;
    }
    assert_eq!(std::env::var("LLAMA_ARG_HOST").unwrap(), "unwanted");
    let dir = TempDir::new().unwrap();
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
    let model = dir.path().join("model-00001-of-00002.gguf");
    fs::write(dir.path().join("elsewhere"), "more").unwrap();
    std::os::unix::fs::symlink("elsewhere", dir.path().join("model-00002-of-00002.gguf")).unwrap();
    fs::write(&model, listener.local_addr().unwrap().to_string()).unwrap();
    fs::write(dir.path().join("private"), "private").unwrap();
    let link = dir.path().join("llama-server");
    std::os::unix::fs::symlink(program, &link).unwrap();
    let line = StartLine {
        program: link,
        args: vec!["--model".into(), model.clone().into()],
        door: Door::Socket(dir.path().join("a.sock")),
        key_name: "LLAMA_API_KEY",
        ends_in: GRACE,
    };
    let mut start = Tuning::default();
    start.0.insert("outside".into(), json!(false));
    let mut command = prepare(&line, nonlinear_wire::EngineKind::LlamaCpp, &start).unwrap();
    let mut child = command
        .arg(TEST)
        .arg("--nocapture")
        .env(FILE, &model)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    child.stdin.take().unwrap().write_all(b"go\n").unwrap();
    let result = child.wait_with_output().unwrap();
    // A test says on the one that it passed, and the sandbox says on the other what is wrong.
    let heard = String::from_utf8_lossy(&[result.stdout, result.stderr].concat()).into_owned();
    assert!(
        result.status.success() && heard.contains("1 passed"),
        "{:?} {heard}",
        result.status
    );
}
