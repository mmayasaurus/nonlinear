use super::{A_COPY, AtWork, before_quitting};

#[test]
fn nobody_at_work_means_no_question() {
    assert_eq!(before_quitting(AtWork::Agents(0), &[], true), None);
}

#[test]
fn agents_at_work_are_named_and_staying_is_the_first_choice() {
    let asked = |agents| before_quitting(AtWork::Agents(agents), &[], true).unwrap();
    assert_eq!(asked(7).title, "Quit Nonlinear?");
    assert_eq!(
        asked(7).text,
        "7 agents are working. They can keep working but won’t hear back from Nonlinear until you \
         reopen the app."
    );
    assert_eq!(
        asked(1).text,
        "1 agent is working. It can keep working but won’t hear back from Nonlinear until you \
         reopen the app."
    );
    assert_eq!(
        (asked(7).first.as_str(), asked(7).second),
        ("Keep open", Some("Quit"))
    );
}

/// If the disk doesn't say, somebody may be at work.
#[test]
fn not_knowing_is_a_reason_to_ask() {
    let asked = before_quitting(AtWork::Unknown, &[], true).unwrap();
    assert!(asked.text.contains("can’t tell"), "{}", asked.text);
    assert_eq!(
        (asked.first.as_str(), asked.second),
        ("Keep open", Some("Quit"))
    );
}

#[test]
fn a_copy_for_tests_says_first_what_it_is() {
    for at_work in [AtWork::Agents(1), AtWork::Unknown] {
        let theirs = before_quitting(at_work, &[], true).unwrap();
        let copy = before_quitting(at_work, &[], false).unwrap();
        assert_eq!(copy.text, format!("{A_COPY} {}", theirs.text));
    }
}

/// A command of Run or Test ends with the app, so nobody quits without hearing of it.
#[test]
fn what_runs_is_named_also_without_an_agent() {
    let runs = ["npm run dev".to_owned()];
    let asked = before_quitting(AtWork::Agents(0), &runs, true).unwrap();
    assert_eq!(
        asked.text,
        "This command is running and will stop:\nnpm run dev"
    );
}
