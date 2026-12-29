#![allow(clippy::unwrap_used)]

use super::*;
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{ModelAt, NewMacModel};
use nonlinear_wire::ChatOp;
use serde_json::json;

#[test]
fn a_new_setting_counts_only_from_the_next_start() {
    let b = Bench::new();
    let store = Arc::new(b.store);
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
    let run = Arc::new(Run {
        model,
        since: store.now(),
        with: (
            serde_json::from_value(json!({"internet": true})).unwrap(),
            None,
        ),
        reach: Reach {
            door: Door::Socket(PathBuf::new()),
            key: None,
            only: None,
        },
        is: watch::Sender::new(Is::Starting),
        stop: AtomicBool::new(false),
    });
    app.own.runs.all().insert(model, run.clone());
    let view = || {
        let answer = crate::talk::own_calls::answer(&app, &owner_ctx(), ChatOp::MacModels).unwrap();
        answer["models"][0].clone()
    };
    let running = view();
    let picker = || {
        let answer = crate::chats::answer(&app, &owner_ctx(), ChatOp::Models).unwrap();
        answer[0]["note"].clone()
    };
    let offered = picker();
    run.ask_to_end();
    let stopping = view();
    set(&Arc::downgrade(&app), &run, Is::Ended);
    assert_eq!(running["start"], json!({}));
    assert_eq!(running["needs_restart"], true);
    assert_eq!(running["opened"], json!(["may use the internet"]));
    assert_eq!(
        running["line"],
        "It no longer stays on this Mac alone. Changes take effect at the next start."
    );
    assert_eq!(offered, running["line"]);
    assert_eq!(picker(), "Stays on this Mac.");
    assert_eq!(stopping["opened"], running["opened"]);
    assert_eq!(view()["line"], "Stays on this Mac.");
}

#[test]
fn a_held_note_does_not_make_a_reused_number_ours() {
    let dir = TempDir::new().unwrap();
    let (note, input) = Note::begin(dir.path(), 1, dir.path()).unwrap();
    let mut other = Command::new("/bin/sleep").arg("30").spawn().unwrap();
    writeln!(&note.file, "{}\na different beginning", other.id()).unwrap();
    let path = note.path.clone();
    drop(note);
    let result = end_leftover(&path);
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
    end_leftover(&path).unwrap();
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
    end_leftover(&path).unwrap();
    assert!(!marker.exists());
}
