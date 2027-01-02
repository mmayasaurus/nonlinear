//! A program that stands in for one that runs models. It speaks HTTP as such a program does,
//! and what it does is said by small files in a folder of the test's own. It runs in this test
//! program, or as a process of its own, which the server starts as it would start Splash.
//!
//! The files: `asked` gets a line for each request. `loading`: it isn't ready yet. `asleep`: it
//! gave its memory back. `hold`: it stops in the middle of an answer until that is gone.
//! `forms`: the paths that it has, all three without it. `answer`: a status, a line break, and
//! what comes as the body, in place of the usual answer. `slow`: it doesn't listen until that is
//! gone. `gone`: it goes on, and nothing listens at its port meanwhile. `noise`: something that it started prints without end.
//! `lingers`: it takes 5 seconds to end, and then makes a file `finished`.
#![allow(clippy::unwrap_used, clippy::expect_used, dead_code)]

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::thread;
use std::time::Duration;

use axum::Router;
use axum::body::{Body, Bytes};
use axum::extract::{Request, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use futures_util::stream;
use http_body_util::BodyExt;
use nonlinear_core::testing::stand_in;
use nonlinear_server::talk::forms::Form;
use serde_json::{Value, json};

const FOLDER: &str = "STAND_IN_ENGINE";
/// How long one goes on if nobody ends it.
const LIVES: Duration = Duration::from_secs(180);

/// The folder with those files.
#[derive(Clone)]
pub struct Played(pub PathBuf);

impl Played {
    pub fn set(&self, name: &str, text: &str) {
        let new = self.0.join(format!("{name}.new"));
        fs::write(&new, text).unwrap();
        fs::rename(new, self.0.join(name)).unwrap();
    }

    pub fn unset(&self, name: &str) {
        fs::remove_file(self.0.join(name)).unwrap();
    }

    pub fn has(&self, name: &str) -> bool {
        self.0.join(name).exists()
    }

    pub fn read(&self, name: &str) -> String {
        fs::read_to_string(self.0.join(name)).unwrap_or_default()
    }

    /// The messages that it got, each with its `path` and its `body`.
    pub fn asked(&self) -> Vec<Value> {
        let asked = self.read("asked");
        // The last one can still be on its way into the file.
        let whole = asked
            .split_inclusive('\n')
            .filter(|one| one.ends_with('\n'));
        whole
            .map(|line| serde_json::from_str(line).unwrap())
            .collect()
    }

    /// What it was started with, one word on each line.
    pub fn args(&self) -> Vec<String> {
        self.read("args").lines().map(str::to_owned).collect()
    }

    /// What stood behind an option there.
    pub fn after(&self, option: &str) -> String {
        let args = self.args();
        let at = args.iter().position(|one| one == option);
        args[at.expect(option) + 1].clone()
    }

    pub fn pid(&self) -> String {
        self.read("pid").trim().to_owned()
    }

    /// Plays it in this test program, at a port of its own.
    pub fn here(&self) -> u16 {
        let listener = std::net::TcpListener::bind(("127.0.0.1", 0)).unwrap();
        listener.set_nonblocking(true).unwrap();
        let port = listener.local_addr().unwrap().port();
        let played = self.clone();
        thread::spawn(move || {
            runtime().block_on(async {
                let listener = tokio::net::TcpListener::from_std(listener).unwrap();
                axum::serve(listener, router(played, None)).await.unwrap();
            });
        });
        port
    }
}

/// Puts a program called `splash` where such a home folder has its programs. When it is
/// started, it notes how, and then runs this test program again as the engine.
pub fn as_splash(home: &Path) -> Played {
    let dir = home.join("played");
    let bin = home.join(".local/bin");
    fs::create_dir_all(&dir).unwrap();
    fs::create_dir_all(&bin).unwrap();
    let script = format!(
        r#"D='{}'
[ "$1" = --version ] && {{ echo 'Splash 1.9.1'; exit 0; }}
printf '%s\n' "$@" > "$D/args.new"; mv "$D/args.new" "$D/args"
env > "$D/env"
echo $$ > "$D/pid"
echo x >> "$D/starts"
[ -f "$D/prints" ] && cat "$D/prints"
[ -f "$D/tells" ] && echo "key $SPLASH_API_KEY"
[ -f "$D/fails" ] && exit 1
while [ -f "$D/slow" ]; do sleep 0.1; done
[ -f "$D/noise" ] && {{ yes & }}
[ -f "$D/stubborn" ] && trap '' TERM
[ -f "$D/child" ] && {{ sleep 180 & echo $! > "$D/child"; }}
export {FOLDER}="$D"
if [ -f "$D/lingers" ]; then
  trap 'sleep 5; echo x > "$D/finished"; exit' TERM
  '{}' --exact engine::plays_an_engine --ignored --nocapture <&0 &
  wait
fi
exec '{}' --exact engine::plays_an_engine --ignored --nocapture"#,
        dir.display(),
        std::env::current_exe().unwrap().display(),
        std::env::current_exe().unwrap().display(),
    );
    stand_in(&bin.join("splash"), &script);
    Played(dir)
}

fn runtime() -> tokio::runtime::Runtime {
    tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap()
}

/// Not a test: this is the engine, when the script above runs this program.
#[test]
#[ignore = "the engine that other tests start"]
fn plays_an_engine() {
    let Some(dir) = std::env::var_os(FOLDER) else {
        return;
    };
    let played = Played(dir.into());
    let key = std::env::var("SPLASH_API_KEY")
        .or_else(|_| std::env::var("LLAMA_API_KEY"))
        .unwrap();
    let host = played.after("--host");
    let plays = async {
        let app = router(Played(played.0.clone()), Some(key));
        if let Some(path) = host
            .strip_prefix("unix:")
            .or_else(|| host.ends_with(".sock").then_some(host.as_str()))
        {
            let listener = tokio::net::UnixListener::bind(path).unwrap();
            axum::serve(listener, app).await.unwrap();
            return;
        }
        let port: u16 = played.after("--port").parse().unwrap();
        let gone = Played(played.0.clone());
        let is = async |now: bool| {
            while gone.has("gone") != now {
                tokio::time::sleep(Duration::from_millis(5)).await;
            }
        };
        loop {
            let listener = tokio::net::TcpListener::bind((&*host, port)).await.unwrap();
            tokio::select! {
                it = axum::serve(listener, app.clone()) => it.unwrap(),
                () = is(true) => is(false).await,
            }
        }
    };
    // Longer than any test. If one failed and nobody ended it, it goes by itself.
    let _ = runtime().block_on(async { tokio::time::timeout(LIVES, plays).await });
}

type Plays = Arc<(Played, Option<String>)>;

fn router(played: Played, key: Option<String>) -> Router {
    Router::new()
        .fallback(answer)
        .with_state(Arc::new((played, key)))
}

fn error(status: StatusCode, message: &str) -> Response {
    let body = json!({ "error": { "message": message, "type": "x", "code": "y" } });
    (status, body.to_string()).into_response()
}

async fn answer(State(plays): State<Plays>, request: Request) -> Response {
    let (played, key) = &*plays;
    let path = request.uri().path().to_owned();
    if path == "/ready" || path == "/health" {
        let status = match played.has("loading") {
            false => StatusCode::OK,
            true => StatusCode::SERVICE_UNAVAILABLE,
        };
        return (status, "{}").into_response();
    }
    if let Some(key) = key {
        let said = request.headers().get("authorization");
        if said.is_none_or(|said| *said != format!("Bearer {key}")) {
            return error(StatusCode::UNAUTHORIZED, "no key");
        }
    }
    if path == "/api/v1/models" {
        return json!({ "models": [{
            "type": "llm", "key": "model-b", "size_bytes": 600,
            "capabilities": {"vision": false, "trained_for_tool_use": true},
            "loaded_instances": [{"id": "test-instance", "config": {"context_length": 8192}}]
        }]})
        .to_string()
        .into_response();
    }
    if path == "/api/v1/models/unload" {
        let body = request.into_body().collect().await.unwrap().to_bytes();
        let body: Value = serde_json::from_slice(&body).unwrap();
        assert_eq!(body, json!({"instance_id":"test-instance"}));
        played.set("unloaded", "");
        return body.to_string().into_response();
    }
    if path == "/props" {
        return json!({ "is_sleeping": played.has("asleep") })
            .to_string()
            .into_response();
    }
    if path == "/status" {
        let status = json!({ "weights": { "released": played.has("asleep") },
            "memory_actual": { "current_bytes": 1234 } });
        return status.to_string().into_response();
    }
    let has_it = !played.has("forms") || played.read("forms").lines().any(|one| one == path);
    let form = Form::ALL.into_iter().find(|form| form.path() == path);
    if !has_it || form.is_none() && path != "/v1/embeddings" {
        return error(StatusCode::NOT_FOUND, "no such page");
    }
    let body = request.into_body().collect().await.unwrap().to_bytes();
    let body: Value = serde_json::from_slice(&body).unwrap();
    let line = json!({ "path": path, "body": body });
    let mut asked = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(played.0.join("asked"))
        .unwrap();
    asked.write_all(format!("{line}\n").as_bytes()).unwrap();
    if played.has("small") && line["body"].to_string().len() > 1024 {
        let why = json!({"error":{"code":"context_length_exceeded"}});
        return (StatusCode::BAD_REQUEST, why.to_string()).into_response();
    }
    if path == "/v1/embeddings" && played.has("timed") {
        let inputs = body["input"].as_array().unwrap();
        if !inputs[0].as_str().unwrap().starts_with("task:") {
            while !played.has("release-batch") {
                tokio::time::sleep(Duration::from_millis(5)).await;
            }
            tokio::time::sleep(Duration::from_millis(80)).await;
            if inputs
                .iter()
                .any(|text| text.as_str().unwrap().contains("unreadable"))
            {
                return StatusCode::BAD_REQUEST.into_response();
            }
        }
        let data = (0..inputs.len())
            .map(|i| json!({"index":i,"embedding":vec![0.5;768]}))
            .collect::<Vec<_>>();
        return json!({"model":body["model"],"data":data})
            .to_string()
            .into_response();
    }
    if played.has("sequence") {
        let replies: Value = serde_json::from_str(&played.read("sequence")).unwrap();
        if let Some(reply) = replies[played.asked().len().to_string()].as_str() {
            return reply.to_owned().into_response();
        }
    }
    if played.has("answer") {
        let answer = played.read("answer");
        let (status, body) = answer.split_once('\n').unwrap();
        let status = StatusCode::from_u16(status.parse().unwrap()).unwrap();
        return (status, body.to_owned()).into_response();
    }
    let Some(form) = form else {
        return error(StatusCode::NOT_FOUND, "no such model");
    };
    streamed(events(form, &["Here is ", "an answer."]), played.clone())
}

/// Its first words at once, and the rest once nothing holds it up.
fn streamed(events: Vec<String>, played: Played) -> Response {
    let all = events.into_iter().enumerate();
    let body = stream::unfold((all, played), |(mut all, played)| async move {
        let (nth, event) = all.next()?;
        while nth > 2 && played.has("hold") {
            tokio::time::sleep(Duration::from_millis(5)).await;
        }
        Some((Ok::<_, std::io::Error>(Bytes::from(event)), (all, played)))
    });
    Body::from_stream(body).into_response()
}

/// A whole answer of these words in one of the three forms. It thinks first, and says that it
/// took 7 tokens and gave 2.
pub fn events(form: Form, words: &[&str]) -> Vec<String> {
    let mut all = match form {
        Form::Chat => vec![
            json!({"model":"m","choices":[{"delta":{"role":"assistant","content":""}}]}),
            json!({"choices":[{"delta":{"reasoning_content":"hm"}}]}),
        ],
        Form::Messages => vec![
            json!({"type":"message_start","message":{"model":"m","usage":{"input_tokens":7}}}),
            json!({"type":"content_block_start","content_block":{"type":"thinking"}}),
        ],
        Form::Responses => vec![
            json!({"type":"response.created","response":{"model":"m"}}),
            json!({"type":"response.reasoning_text.delta","delta":"hm"}),
        ],
    };
    all.extend(words.iter().map(|word| match form {
        Form::Chat => json!({"choices":[{"delta":{"content":word}}]}),
        Form::Messages => {
            json!({"type":"content_block_delta","delta":{"type":"text_delta","text":word}})
        }
        Form::Responses => json!({"type":"response.output_text.delta","delta":word}),
    }));
    all.extend(match form {
        Form::Chat => vec![
            json!({"choices":[{"delta":{},"finish_reason":"stop"}]}),
            json!({"choices":[],"usage":{"prompt_tokens":7,"completion_tokens":2}}),
        ],
        Form::Messages => vec![json!({"type":"message_delta",
            "delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":2}})],
        Form::Responses => vec![json!({"type":"response.completed",
            "response":{"usage":{"input_tokens":7,"output_tokens":2}}})],
    });
    let mut all: Vec<String> = all.iter().map(|one| format!("data: {one}\n\n")).collect();
    if form == Form::Chat {
        all.push("data: [DONE]\n\n".into());
    }
    all
}
