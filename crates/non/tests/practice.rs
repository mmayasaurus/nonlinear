#![allow(clippy::unwrap_used)]
mod common;
use common::{Server, non, run};
use nonlinear_core::{Home, Store, SystemClock, testing::owner_ctx};
use nonlinear_server::{Log, StandIn, look_into};
use nonlinear_wire::CopyKind;
use std::sync::Arc;

#[test]
fn practice_never_falls_back_to_the_real_board() {
    let s = Server::start();
    let try_it = |args: &[&str]| {
        let mut cmd = non(&s.home, &s.folder("work"));
        cmd.env("NONLINEAR_AGENT", "agent-a")
            .arg("--practice")
            .args(args);
        run(cmd, None)
    };
    assert!(try_it(&["list"]).err.contains("practice copy"));
    let folder = s.home.with_file_name("data Practice");
    {
        let copy = Store::open(Home::open(&folder).unwrap(), Arc::new(SystemClock)).unwrap();
        copy.add_team(&owner_ctx(), "TST", "Test").unwrap();
        copy.add_crew(
            &owner_ctx(),
            nonlinear_core::NewCrew {
                name: "agent-a".into(),
                family: "one".into(),
                portrait: None,
                strengths: String::new(),
                account_label: None,
                teams: vec![],
            },
        )
        .unwrap();
    }
    std::fs::write(
        folder.join("practice.json"),
        r#"{"since":1,"filled":"linear","agents":false,"after":0}"#,
    )
    .unwrap();
    let open = || {
        look_into(
            &folder,
            CopyKind::Practice {
                since: 1,
                filled: nonlinear_wire::PracticeFrom::Linear,
            },
            Arc::new(StandIn::default()),
            &Log::new(|_| ()),
        )
        .unwrap()
    };
    let copy = open();
    let list = try_it(&["list"]);
    assert_eq!(list.code, Some(0), "{}", list.err);
    assert!(list.out.starts_with("Practice"));
    let no = try_it(&["claim", "TST-1"]);
    assert_eq!(no.code, Some(1));
    assert_eq!(
        no.err.trim(),
        "You're using the practice copy. Omit --practice to work on the real board."
    );
    assert!(copy.close());
    assert!(try_it(&["list"]).err.contains("open"));
    std::fs::write(
        folder.join("practice.json"),
        r#"{"since":1,"filled":"linear","agents":true,"after":0}"#,
    )
    .unwrap();
    let copy = open();
    let on = try_it(&["sign-on"]);
    assert_eq!(on.code, Some(0), "{}", on.err);
    assert!(on.out.starts_with("Practice"));
    assert!(on.out.contains("non --practice next"));
    let mut elsewhere = non(&s.home, &s.folder("elsewhere"));
    elsewhere.args(["--agent=agent-a", "--practice", "sign-off"]);
    let off = run(elsewhere, None);
    assert!(
        off.err
            .contains("`non --agent=agent-a --practice sign-on --take-over`")
    );
    let created = try_it(&["create", "Practice issue"]);
    assert_eq!(created.code, Some(0), "{}", created.err);
    assert!(created.out.contains("non --practice claim TST-1"));
    let comments = try_it(&["--agent=agent-a", "comments", "TST-1"]);
    assert!(
        comments
            .out
            .contains("non --agent=agent-a --practice comment TST-1")
    );
    let note = folder.join(nonlinear_wire::PRACTICE_NOTE);
    let refused = try_it(&["attach", "TST-1", note.to_str().unwrap(), "--anyway"]);
    assert!(refused.err.contains("Nonlinear's own data folder"));
    let missing = try_it(&["view", "TST-999"]);
    assert!(missing.err.starts_with("Practice"), "{}", missing.err);
    assert!(copy.close());
    std::fs::write(
        folder.join("practice.json"),
        r#"{"since":1,"filled":"linear","agents":false,"after":0}"#,
    )
    .unwrap();
    let copy = open();
    let viewed = try_it(&["--agent", "agent-a", "view", "TST-1"]);
    assert_eq!(viewed.code, Some(0), "{}", viewed.err);
    assert!(!viewed.out.contains("Give your name"), "{}", viewed.out);
    assert!(copy.close());
}
