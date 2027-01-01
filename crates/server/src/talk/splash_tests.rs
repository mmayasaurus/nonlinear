#![allow(clippy::unwrap_used)]

use nonlinear_core::testing::stand_in;
use tempfile::TempDir;

use super::*;

#[test]
fn it_is_asked_where_it_listens_and_has_the_time_that_it_was_given() {
    let home = TempDir::new().unwrap();
    let bin = home.path().join(".local/bin");
    fs::create_dir_all(&bin).unwrap();
    // It is only looked for here, and never started.
    stand_in(&bin.join("splash"), "exit 1");
    let splash = Splash::new(Places::under(home.path()));
    let line = |start: Value| {
        let model = MacModel {
            id: 1,
            engine: MacEngine {
                id: 1,
                kind: EngineKind::Splash,
                name: "Splash".into(),
                address: None,
                listens: None,
            },
            name: "model-a".into(),
            model: ModelAt::Hub("some/model".into()),
            helper: None,
            projector: None,
            start: serde_json::from_value(start).unwrap(),
            usual: Tuning::default(),
            last_start_secs: None,
            is_away: false,
        };
        let at_once = splash.can(&model).at_once;
        (
            splash.line(&model, Path::new("/a/s.sock"), 7).unwrap(),
            at_once,
        )
    };
    let door = |start: Value| line(start).0.door;
    assert_eq!(door(json!({})), Door::Socket("/a/s.sock".into()));
    for (host, asked) in [
        ("", "127.0.0.1:8010"),
        ("127.0.0.1", "127.0.0.1:8010"),
        // It listens everywhere, so it can be asked inside this Mac.
        ("0.0.0.0", "127.0.0.1:8010"),
        ("192.0.2.7", "192.0.2.7:8010"),
    ] {
        let start = json!({ "port": "8010", "host": host });
        assert_eq!(door(start), Door::Here(asked.parse().unwrap()), "{host}");
    }
    for (more, secs, at_once) in [
        ("", 12, 4),
        ("--shutdown-timeout 15", 22, 4),
        ("--shutdown-timeout off", 7, 4),
        ("--max-concurrent-requests 9", 12, 9),
    ] {
        let (line, count) = line(json!({ "more": more }));
        assert_eq!(
            (line.ends_in, count),
            (Duration::from_secs(secs), at_once),
            "{more}"
        );
    }
}
