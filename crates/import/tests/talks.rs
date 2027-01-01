#![allow(clippy::unwrap_used)]
use std::io::{Cursor, Write};

use nonlinear_import::talks;
use nonlinear_wire::BroughtFrom;
use zip::{ZipWriter, write::SimpleFileOptions};

#[test]
fn an_archive_is_only_read_and_neither_tools_nor_other_branches_come_along() {
    let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
    let data = r#"[
      {"uuid":"1","chat_messages":[{"sender":"human","text":"question"},
        {"sender":"assistant","content":[{"type":"thinking","text":"private"},{"type":"text","text":"answer"}]}]},
      {"current_node":"2","mapping":{
        "1":{"message":{"author":{"role":"user"},"content":{"parts":["question"]}}},
        "2":{"parent":"1","message":{"author":{"role":"assistant"},"content":{"parts":["answer"]}}},
        "3":{"parent":"1","message":{"author":{"role":"assistant"},"content":{"parts":["other"]}}}}},
      {"header":"Gemini Apps","title":"Prompted question","details":[{"name":"answer"}]}
    ]"#;
    for name in ["../outside.json", "export/conversations.json"] {
        zip.start_file(name, SimpleFileOptions::default()).unwrap();
        zip.write_all(data.as_bytes()).unwrap();
    }
    let archive = zip.finish().unwrap().into_inner();
    let mut overlap = ZipWriter::new(Cursor::new(Vec::new()));
    overlap
        .start_file("one.json", SimpleFileOptions::default())
        .unwrap();
    overlap.write_all(data.as_bytes()).unwrap();
    overlap.shallow_copy_file("one.json", "two.json").unwrap();
    assert!(
        talks::read(
            overlap.finish().unwrap(),
            str::to_owned,
            None,
            |_| true,
            |_| panic!("overlapping entries")
        )
        .is_err()
    );
    assert!(
        talks::read(
            Cursor::new(&archive),
            str::to_owned,
            None,
            |size| {
                assert_eq!(size, data.len() as u64);
                false
            },
            |_| panic!("no consent to expand")
        )
        .is_err()
    );
    let mut copies = vec![];
    let report = talks::read(
        Cursor::new(&archive),
        str::to_owned,
        None,
        |_| true,
        |talk| copies.push(talk),
    )
    .unwrap();
    assert_eq!(report.other_answers, 1);
    assert_eq!(
        copies.iter().map(|t| t.source).collect::<Vec<_>>(),
        [
            BroughtFrom::Claude,
            BroughtFrom::ChatGpt,
            BroughtFrom::Gemini
        ]
    );
    for talk in copies {
        assert_eq!(
            talk.said
                .iter()
                .map(|s| (s.owner, s.words.as_str()))
                .collect::<Vec<_>>(),
            [(true, "question"), (false, "answer")]
        );
    }
}

#[test]
fn sessions_keep_only_the_conversation_even_if_the_last_record_is_cut_short() {
    let lines = r#"{"type":"user","sessionId":"1","message":{"content":"earlier"}}
{"type":"user","sessionId":"1","message":{"content":[{"type":"tool_result","content":"private"}]}}
{"type":"session_meta","payload":{"id":"2","instructions":"private"}}
{"type":"response_item","payload":{"type":"message","role":"developer","content":"private"}}
{"type":"response_item","payload":{"type":"message","role":"user","content":"<environment_context>private"}}
{"type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_text","text":"later"}]}}
{"type":"response_item","payload":{"type":"function_call_output","output":"private"}}
{"type":"response_item""#;
    for input in [lines, "  [ {} ]"] {
        let mut asked = None;
        let refused = talks::read(
            Cursor::new(input),
            str::to_owned,
            None,
            |size| {
                asked = Some(size);
                false
            },
            |_| panic!("read before approval"),
        );
        assert_eq!(asked, Some(input.len() as u64));
        assert!(refused.is_err());
    }
    let mut copies = vec![];
    let report = talks::read(
        Cursor::new(lines),
        str::to_owned,
        None,
        |_| true,
        |talk| copies.push(talk),
    )
    .unwrap();
    assert_eq!(report.unreadable, 1);
    assert_eq!(copies.len(), 2);
    let damaged = r#"[{"messages":[{"role":"user","content":"kept"}]},{"messages":["#;
    let mut whole = vec![];
    let report = talks::read(
        Cursor::new(damaged),
        str::to_owned,
        None,
        |_| true,
        |talk| whole.push(talk),
    )
    .unwrap();
    assert_eq!(report.unreadable, 1);
    assert_eq!(whole[0].said[0].words, "kept");
    assert_eq!(copies[0].source, BroughtFrom::ClaudeCode);
    assert_eq!(copies[1].source, BroughtFrom::Codex);
    assert_eq!(
        copies
            .iter()
            .flat_map(|t| &t.said)
            .map(|s| s.words.as_str())
            .collect::<Vec<_>>(),
        ["earlier", "later"]
    );
}

#[test]
fn a_deepseek_export_follows_the_index_and_selected_branch_only() {
    let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
    let mut selected = 0;
    for (name, text) in [
        (
            "chat_sessions/one.json",
            r#"{"chat_session":{"id":"one","current_message_id":2},"messages":[
          {"id":1,"parent_id":null,"fragments":[{"type":"REQUEST","content":"question"}]},
          {"id":2,"parent_id":1,"fragments":[{"type":"THINK","content":"private"},{"type":"RESPONSE","content":"answer"}]},
          {"id":3,"parent_id":1,"fragments":[{"type":"RESPONSE","content":"other branch"}]}]}"#,
        ),
        (
            "chat_sessions/one_files/other.json",
            r#"{"messages":[{"role":"user","content":"private"}]}"#,
        ),
        ("manifest.json", r#"{"export_format_version":3}"#),
        (
            "chat_session_index.json",
            r#"[{"export_path":"chat_sessions/one.json"},{"export_path":"chat_sessions/missing.json"}]"#,
        ),
    ] {
        if !name.contains("other.json") {
            selected += text.len() as u64;
        }
        zip.start_file(name, SimpleFileOptions::default()).unwrap();
        zip.write_all(text.as_bytes()).unwrap();
    }
    let mut copies = Vec::new();
    let report = talks::read(
        Cursor::new(zip.finish().unwrap().into_inner()),
        str::to_owned,
        None,
        |size| {
            assert_eq!(size, selected);
            true
        },
        |talk| copies.push(talk),
    )
    .unwrap();
    assert_eq!(report.unreadable, 1);
    assert_eq!(report.other_answers, 1);
    assert_eq!(copies.len(), 1);
    assert_eq!(copies[0].source, BroughtFrom::DeepSeek);
    assert_eq!(
        copies[0]
            .said
            .iter()
            .map(|one| &*one.words)
            .collect::<Vec<_>>(),
        ["question", "answer"]
    );
}
