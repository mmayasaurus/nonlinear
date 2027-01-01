use std::thread;
use std::time::{Duration, Instant};

use nonlinear_wire::{Report, Start};
use serde_json::{Value, json};

use super::{Event, Said, within};

/// What is made of an event, and whether there is anybody to hear an answer.
fn said(event: &Value) -> Option<(Report, bool)> {
    let event = Event::read(event.to_string().as_bytes()).unwrap();
    event.said().map(|Said { report, heard }| (report, heard))
}

#[test]
fn each_event_is_told_for_what_it_is() {
    let started = Report::Started;
    let event = |name: &str, more: Value| {
        let mut event = json!({
            "hook_event_name": name, "session_id": "run-1", "transcript_path": "/a.jsonl",
        });
        for (field, value) in more.as_object().unwrap() {
            event[field] = value.clone();
        }
        event
    };
    for (event, expected) in [
        (
            event("SessionStart", json!({ "source": "startup" })),
            Some((started(Start::New), true)),
        ),
        (
            event("SessionStart", json!({ "source": "clear" })),
            Some((started(Start::Cleared), true)),
        ),
        (
            event("SessionStart", json!({ "source": "compact" })),
            Some((started(Start::Compacted), true)),
        ),
        // It may be another program that goes on with an old conversation.
        (
            event("SessionStart", json!({ "source": "resume" })),
            Some((started(Start::New), true)),
        ),
        // A copy of a conversation is somebody's work.
        (
            event("SessionStart", json!({ "source": "fork" })),
            Some((started(Start::New), true)),
        ),
        (
            event(
                "SessionStart",
                json!({ "source": "fork", "transcript_path": null }),
            ),
            None,
        ),
        // It says so of itself. A start that only has no transcript doesn't.
        (
            event(
                "SessionStart",
                json!({ "source": "startup", "transcript_path": null }),
            ),
            Some((started(Start::New), true)),
        ),
        (
            event("SessionEnd", json!({ "reason": "clear" })),
            Some((Report::Cleared, false)),
        ),
        (
            event("SessionEnd", json!({ "reason": "resume" })),
            Some((Report::Ended, false)),
        ),
        (
            event("StopFailure", json!({"error":"rate_limit"})),
            Some((Report::OutOfPlan, false)),
        ),
        (
            event("StopFailure", json!({"error":"other"})),
            Some((Report::Working, false)),
        ),
        (event("SessionEnd", json!({})), Some((Report::Ended, false))),
        (
            event("Stop", json!({ "stop_hook_active": false })),
            Some((Report::Stopping, true)),
        ),
        (
            event("Stop", json!({ "stop_hook_active": true })),
            Some((Report::Working, false)),
        ),
        // It only waits for something, and goes on after that.
        (
            event(
                "Stop",
                json!({ "background_tasks": [{ "id": "task-1", "status": "running" }] }),
            ),
            Some((Report::Working, false)),
        ),
        (
            event("Stop", json!({ "background_tasks": [] })),
            Some((Report::Stopping, true)),
        ),
        (
            event("Stop", json!({ "agent_id": "helper-1" })),
            Some((Report::Working, false)),
        ),
        (
            event("PostToolUse", json!({})),
            Some((Report::Working, true)),
        ),
        (
            event("PostToolUseFailure", json!({})),
            Some((Report::Working, true)),
        ),
        (
            event("PostToolUse", json!({ "agent_id": "helper-1" })),
            Some((Report::Working, false)),
        ),
        // Whatever else somebody has put it in for.
        (
            event("UserPromptSubmit", json!({ "prompt": "Go on" })),
            Some((Report::Working, false)),
        ),
        (
            event("PreToolUse", json!({ "tool_name": "Bash" })),
            Some((Report::Working, false)),
        ),
        (json!({}), None),
        (json!({ "hook_event_name": 7 }), None),
    ] {
        assert_eq!(said(&event), expected, "{event}");
    }
}

#[test]
fn only_both_signs_together_show_a_grok_session() {
    let claudes = json!({ "hook_event_name": "Stop", "session_id": "run-1" });
    let mut groks = claudes.clone();
    groks["hookEventName"] = json!("stop");
    let mut about_hooks = claudes.clone();
    about_hooks["tool_input"] = json!({ "hookEventName": "stop" });
    let mut odd = claudes.clone();
    odd["hookEventName"] = Value::Null;
    for (event, set, expected) in [
        (&groks, Some("stop"), true),
        (&groks, Some(""), false),
        (&groks, None, false),
        // It was started in a Grok session.
        (&claudes, Some("stop"), false),
        (&about_hooks, Some("stop"), false),
        (&odd, Some("stop"), false),
        (&claudes, None, false),
    ] {
        let read = Event::read(event.to_string().as_bytes()).unwrap();
        let is_from_grok = read.is_from_grok(|name| {
            assert_eq!(name, "GROK_HOOK_EVENT");
            set.map(Into::into)
        });
        assert_eq!(is_from_grok, expected, "{event} {set:?}");
    }
}

#[test]
fn what_takes_too_long_is_left_behind() {
    let since = Instant::now();
    let never = within(Duration::from_millis(50), || {
        thread::sleep(Duration::from_secs(60));
    });
    assert_eq!(never, None);
    assert!(since.elapsed() < Duration::from_secs(30));
    assert_eq!(within(Duration::from_secs(60), || 7), Some(7));
    // As if it had said nothing.
    let crash = within(Duration::from_secs(60), || -> u8 { panic!("a crash") });
    assert_eq!(crash, None);
}
