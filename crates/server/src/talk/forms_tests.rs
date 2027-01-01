#![allow(clippy::unwrap_used)]

use super::*;

fn owner(words: &str) -> Turn {
    Turn {
        is_owner: true,
        words: words.into(),
        pictures: Vec::new(),
    }
}

/// The same answer, as each form writes it.
fn answer(form: Form) -> String {
    let events: Vec<Value> = match form {
        Form::Chat => vec![
            json!({"model":"m","choices":[{"delta":{"role":"assistant","content":""},"finish_reason":null}]}),
            json!({"choices":[{"delta":{"reasoning_content":"hm"},"finish_reason":null}]}),
            json!({"choices":[{"delta":{"content":"Two "},"finish_reason":null}],"new":{"x":1}}),
            json!({"choices":[{"delta":{"content":"words"},"finish_reason":null}]}),
            json!({"choices":[{"delta":{},"finish_reason":"stop"}],"timings":{}}),
            json!({"choices":[],"usage":{"prompt_tokens":7,"completion_tokens":2,"total_tokens":9,"prompt_tokens_details":{"cached_tokens":3}}}),
        ],
        Form::Messages => vec![
            json!({"type":"message_start","message":{"model":"m","usage":{"input_tokens":7,"output_tokens":1}}}),
            json!({"type":"ping"}),
            json!({"type":"content_block_start","index":0,"content_block":{"type":"thinking","thinking":""}}),
            json!({"type":"content_block_start","index":1,"content_block":{"type":"text","text":""}}),
            json!({"type":"content_block_delta","index":1,"delta":{"type":"text_delta","text":"Two "}}),
            json!({"type":"something_new","x":1}),
            json!({"type":"content_block_delta","index":1,"delta":{"type":"text_delta","text":"words"}}),
            json!({"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":2}}),
            json!({"type":"message_stop"}),
        ],
        Form::Responses => vec![
            json!({"type":"response.created","response":{"model":"m"}}),
            json!({"type":"response.output_item.added","item":{"type":"reasoning"}}),
            json!({"type":"response.reasoning_text.delta","delta":"hm"}),
            json!({"type":"response.output_item.added","item":{"type":"message"}}),
            json!({"type":"response.output_text.delta","delta":"Two "}),
            json!({"type":"response.something.new"}),
            json!({"type":"response.output_text.delta","delta":"words"}),
            json!({"type":"response.completed","response":{"usage":{"input_tokens":7,"output_tokens":2}}}),
        ],
    };
    let mut all: String = events
        .iter()
        .map(|event| format!("event: x\ndata: {event}\n\n"))
        .collect();
    all.insert_str(0, ": keepalive\n\n");
    if form == Form::Chat {
        all.push_str("data: [DONE]\n\n");
    }
    all
}

/// Which model, whether it thought, the words, the tokens and the end.
fn heard(pieces: &[Piece]) -> (String, bool, String, [i64; 2], Option<End>) {
    let (mut model, mut thought, mut words) = (String::new(), false, String::new());
    let (mut used, mut end) = ([0, 0], None);
    for piece in pieces {
        match piece {
            Piece::Model(name) => model.clone_from(name),
            Piece::Thinks => thought = true,
            Piece::Words(more) => words.push_str(more),
            Piece::Tokens { input, output } => {
                used = [input.unwrap_or(used[0]), output.unwrap_or(used[1])];
            }
            Piece::End(how) => end = Some(how.clone()),
            Piece::Tool(_) => panic!("a tool"),
        }
    }
    (model, thought, words, used, end)
}

#[test]
fn the_same_answer_comes_out_the_same_in_every_form_and_in_pieces_of_any_size() {
    for form in Form::ALL {
        let text = answer(form);
        for size in [1, 2, 7, 64, text.len()] {
            let mut reader = form.reader();
            let mut count = crate::keys::count::Count::default();
            let pieces: Vec<Piece> = text
                .as_bytes()
                .chunks(size)
                .flat_map(|piece| {
                    reader.read_with_usage(piece, |usage| {
                        count.hear(form, usage);
                    })
                })
                .collect();
            let tokens = count.tokens(form).unwrap();
            assert_eq!((tokens.total, tokens.output), (9, Some(2)));
            assert_eq!(tokens.reread, (form == Form::Chat).then_some(3));
            assert_eq!(
                heard(&pieces),
                (
                    "m".into(),
                    true,
                    "Two words".into(),
                    [7, 2],
                    Some(End::Whole)
                ),
                "{form:?} {size}"
            );
        }
        // With the line ends of the other kind too.
        let pieces = form.reader().read(text.replace('\n', "\r\n").as_bytes());
        assert_eq!(heard(&pieces).2, "Two words");
    }
}

#[test]
fn an_answer_cut_off_anywhere_before_its_end_is_never_whole() {
    for form in Form::ALL {
        let text = answer(form);
        let mark = match form {
            Form::Chat => "\"finish_reason\":\"stop\"",
            Form::Messages => "\"end_turn\"",
            Form::Responses => "response.completed",
        };
        let end = text.find(mark).unwrap();
        for at in 0..=end {
            let pieces = form.reader().read(&text.as_bytes()[..at]);
            assert_eq!(heard(&pieces).4, None, "{form:?} {at}");
        }
        // Only the mark that nothing more comes.
        let pieces = form.reader().read(b"data: [DONE]\n\n");
        assert_eq!(pieces, []);
    }
}

#[test]
fn an_error_in_the_middle_ends_it_whatever_comes_after() {
    let errors = [
        (
            Form::Chat,
            json!({"error":{"message":"no room","code":"x"}}),
        ),
        (
            Form::Messages,
            json!({"type":"error","error":{"message":"no room"}}),
        ),
        (Form::Responses, json!({"type":"error","message":"no room"})),
        (
            Form::Responses,
            json!({"type":"response.failed","response":{"error":{"message":"no room"}}}),
        ),
    ];
    for (form, error) in errors {
        let mut reader = form.reader();
        reader.read(format!("data: {error}\n\n").as_bytes());
        assert_eq!(reader.read(answer(form).as_bytes()), []);
        let pieces = form.reader().read(format!("data: {error}\n\n").as_bytes());
        let broken = End::Broken(Some("no room".into()));
        assert_eq!(pieces, [Piece::End(broken)], "{form:?}");
    }
    for form in Form::ALL {
        for bad in ["data: {\"half\":\n\n", "data: \u{1}\n\n"] {
            let pieces = form.reader().read(bad.as_bytes());
            assert_eq!(pieces, [Piece::End(End::Broken(None))]);
        }
        let pieces = form.reader().read(b"data: \"\xff\xfe\"\n\n");
        assert_eq!(pieces, [Piece::End(End::Broken(None))]);
        let long = vec![b'x'; LONGEST + 1];
        let pieces = form.reader().read(&long);
        assert_eq!(pieces, [Piece::End(End::Broken(None))]);
    }
}

#[test]
fn an_answer_that_is_as_long_as_it_may_be_says_so() {
    for (form, event) in [
        (
            Form::Chat,
            json!({"choices":[{"delta":{},"finish_reason":"length"}]}),
        ),
        (
            Form::Messages,
            json!({"type":"message_delta","delta":{"stop_reason":"max_tokens"}}),
        ),
        (
            Form::Responses,
            json!({"type":"response.incomplete","response":{"incomplete_details":{"reason":"max_output_tokens"}}}),
        ),
    ] {
        let pieces = form.reader().read(format!("data: {event}\n\n").as_bytes());
        assert_eq!(pieces, [Piece::End(End::Longest)]);
    }
}

#[test]
fn a_tool_is_heard_in_every_form_and_nothing_after_it() {
    for (form, event) in [
        (
            Form::Chat,
            json!({"choices":[{"delta":{"tool_calls":[{"function":{"name":"run"}}]}}]}),
        ),
        (
            Form::Messages,
            json!({"type":"content_block_start","content_block":{"type":"tool_use","name":"run"}}),
        ),
        (
            Form::Messages,
            json!({"type":"content_block_start","content_block":{"type":"server_tool_use","name":"run"}}),
        ),
        (
            Form::Responses,
            json!({"type":"response.output_item.added","item":{"type":"function_call","name":"run"}}),
        ),
    ] {
        let mut reader = form.reader();
        let pieces = reader.read(format!("data: {event}\n\n").as_bytes());
        assert_eq!(pieces, [Piece::Tool("run".into())]);
        assert_eq!(reader.read(answer(form).as_bytes()), []);
    }
}

#[test]
fn what_is_sent_has_everything_and_no_tool() {
    let mut fields = Map::new();
    fields.insert("max_tokens".into(), json!(50));
    fields.insert("stop".into(), json!(["END"]));
    let question = Question {
        model: Some("m".into()),
        instructions: "Be short.".into(),
        turns: vec![
            owner("one"),
            owner("two"),
            Turn {
                is_owner: false,
                ..owner("three")
            },
            Turn {
                pictures: vec![Picture {
                    kind: "image/png",
                    base64: "AAAA".into(),
                }],
                ..owner("four")
            },
        ],
        fields,
    };
    let url = "data:image/png;base64,AAAA";
    assert_eq!(
        Form::Chat.body(&question),
        json!({"model":"m","stream":true,"stream_options":{"include_usage":true},
            "max_tokens":50,"stop":["END"],"messages":[
                {"role":"system","content":"Be short."},
                {"role":"user","content":"one\n\ntwo"},
                {"role":"assistant","content":"three"},
                {"role":"user","content":[{"type":"image_url","image_url":{"url":url}},
                    {"type":"text","text":"four"}]}]})
    );
    assert_eq!(
        Form::Messages.body(&question),
        json!({"model":"m","stream":true,"system":"Be short.","max_tokens":50,
            "stop_sequences":["END"],"messages":[
                {"role":"user","content":"one\n\ntwo"},
                {"role":"assistant","content":"three"},
                {"role":"user","content":[{"type":"image","source":{"type":"base64",
                    "media_type":"image/png","data":"AAAA"}},{"type":"text","text":"four"}]}]})
    );
    assert_eq!(
        Form::Responses.body(&question),
        json!({"model":"m","stream":true,"store":false,"instructions":"Be short.",
            "max_output_tokens":50,"stop":["END"],"input":[
                {"role":"user","content":[{"type":"input_text","text":"one\n\ntwo"}]},
                {"role":"assistant","content":[{"type":"output_text","text":"three"}]},
                {"role":"user","content":[{"type":"input_image","image_url":url},
                    {"type":"input_text","text":"four"}]}]})
    );
    // Without any of it.
    let bare = Question {
        turns: vec![owner("one")],
        ..Question::default()
    };
    let body = Form::Chat.body(&bare);
    assert_eq!(body["messages"], json!([{"role":"user","content":"one"}]));
    assert!(body.get("model").is_none() && body.get("tools").is_none());
    assert_eq!(
        Form::Messages.body(&bare)["max_tokens"],
        json!(MESSAGES_MOST)
    );
}

#[test]
fn the_free_line_takes_what_nobody_knows_and_never_a_tool() {
    let typed = "top_a = 0.5\n\n mode=fast \nlist = [1, 2]\nflag=true";
    assert_eq!(
        Value::Object(free_fields(typed).unwrap()),
        json!({"top_a":0.5,"mode":"fast","list":[1,2],"flag":true})
    );
    for refused in [
        "tools = []",
        "Tool_Choice = auto",
        "functions = []",
        "mcp_servers = []",
        "web_search_options = {}",
        "plugins = []",
        "messages = []",
        "MODEL = x",
        "stream = false",
        "no value",
        "a b = 1",
        "= 1",
    ] {
        assert!(free_fields(refused).is_err(), "{refused}");
    }
    assert!(free_fields("").unwrap().is_empty());
}
