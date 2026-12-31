//! Only the engine makes numbers. It gets no tools, file paths from a
//! request, provider settings or account credentials.
use std::io::Write;
use std::net::{Ipv4Addr, SocketAddr};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use axum::http::Method;
use nonlinear_core::{
    ENGINES, ModelAt,
    find::{Numbers, WIDTH},
    new_key,
};
use serde::Deserialize;
use serde_json::json;
use tempfile::TempDir;

use super::downloads;
use crate::programs::{Asked, ask};
use crate::talk::engine::{Begun, Door, Reach};
use crate::talk::{reach, run};
use crate::{App, Secret};

const START: &str = "The search model couldn’t start in isolation. Try again in Finding.";
pub(super) const CHOOSE: &str = "Start the selected local model or choose another one in Finding.";
const WRONG: &str =
    "The model didn’t return the expected numbers. Check the model in Finding and try again.";
const PATIENCE: Duration = Duration::from_secs(60);

pub struct Engine {
    reach: Reach,
    name: String,
    _started: Option<Started>,
}

// Drop the program and its group before giving up the lock and the files.
struct Started {
    _program: Asked,
    _note: run::Note,
    _files: TempDir,
}

impl Engine {
    /// Only a program we started can be stopped for using too much memory.
    #[cfg(target_os = "macos")]
    pub(super) fn over_budget(&self, mb: u64) -> bool {
        mb != 0
            && self
                ._started
                .as_ref()
                .and_then(|ours| nonlinear_wire::Process::resident_bytes(&ours._program.program))
                .is_some_and(|bytes| bytes > mb.saturating_mul(1024 * 1024))
    }

    pub fn open(
        app: &App,
        model: Option<i64>,
        stop: &AtomicBool,
    ) -> Result<(Self, Numbers), &'static str> {
        let engine = match model {
            None => Self::start(app, stop)?,
            Some(id) => Self::existing(app, id)?,
        };
        let probe = ["task: search result | query: test".to_owned()];
        if engine._started.is_some() {
            let no_key = Reach {
                key: None,
                ..engine.reach.clone()
            };
            if !matches!(engine.request(&no_key, &probe, stop)?.0, 401 | 403) {
                return Err(START);
            }
        }
        let sample = Numbers::average(&engine.numbers(&probe, stop)?).ok_or(WRONG)?;
        Ok((engine, sample))
    }

    fn existing(app: &App, id: i64) -> Result<Self, &'static str> {
        let model = app.store.mac_model(id).map_err(|_| CHOOSE)?;
        if model.is_away {
            return Err(CHOOSE);
        }
        let engine = app.own.engine(&model.engine).ok_or(CHOOSE)?;
        let name = match &model.model {
            ModelAt::Named(name) => name.clone(),
            ModelAt::File(path) | ModelAt::Folder(path) => path
                .file_name()
                .and_then(|s| s.to_str())
                .ok_or(CHOOSE)?
                .to_owned(),
            ModelAt::Hub(_) => return Err(CHOOSE),
        };
        if !name.to_ascii_lowercase().contains("embeddinggemma-2") {
            return Err(CHOOSE);
        }
        let reach = if engine.ours().is_some() {
            let run = app.own.runs.of(id).ok_or(CHOOSE)?;
            if !matches!(run.is(), run::Is::Ready) {
                return Err(CHOOSE);
            }
            run.reach.clone()
        } else {
            engine.reach(&model).map_err(|_| CHOOSE)?
        };
        if let Door::Here(addr) = &reach.door
            && (!addr.ip().is_loopback() || reach.only.is_none())
        {
            return Err(CHOOSE);
        }
        Ok(Self {
            reach,
            name,
            _started: None,
        })
    }

    fn start(app: &App, stop: &AtomicBool) -> Result<Self, &'static str> {
        let files = downloads::verified(app, stop)?;
        let dir = files.path().canonicalize().map_err(|_| START)?;
        let binary = unpack(&dir, stop)?;
        let port = run::a_free_number().map_err(|_| START)?;
        let key = Arc::new(Secret::new(new_key("").map_err(|_| START)?.into_bytes()));
        let only = Arc::new(Begun::default());
        let reach = Reach {
            door: Door::Here(SocketAddr::from((Ipv4Addr::LOCALHOST, port))),
            key: Some(key.clone()),
            only: Some(only.clone()),
        };
        let (note, locked) =
            run::Note::begin(&app.store.dir().join(ENGINES), -1, &dir).map_err(|_| START)?;
        // As in talk/run, do not exec until the process has been recorded.
        // Keep the lock on fd 3 and leave fd 0 for the key. The shell reads
        // only a fixed command. All variable arguments are separate words.
        let mut launch = Command::new("/bin/sh");
        launch
            .env_clear()
            .current_dir(&dir)
            .args([
                "-c",
                r#"read -r go && exec "$@" 3>&1 >/dev/null 2>&1"#,
                "sh",
                "/usr/bin/nice",
                "-n",
                "20",
                "/usr/bin/sandbox-exec",
                "-D",
            ])
            .arg(format!("ROOT={}", dir.display()))
            .arg("-D")
            .arg(format!("PROGRAM={}", binary.display()))
            .arg("-p")
            .arg(profile(port))
            .arg(&binary)
            .args([
                "--offline",
                "--host",
                "127.0.0.1",
                "--port",
                &port.to_string(),
                "--embedding",
                "--model",
            ])
            .arg(dir.join(downloads::MODEL))
            .args([
                "--pooling",
                "mean",
                "--device",
                "none",
                "--gpu-layers",
                "0",
                "--no-op-offload",
                "--no-webui",
                "--api-key-file",
                "/dev/fd/0",
                "--alias",
                "finding",
                "--threads",
                "4",
            ]);
        let mut program =
            Asked::start(launch, Stdio::piped(), Stdio::from(locked)).map_err(|_| START)?;
        note.record(&program).map_err(|_| START)?;
        {
            let mut input = program.program.stdin.take().ok_or(START)?;
            input
                .write_all(b"go\n")
                .and_then(|()| input.write_all(key.open()))
                .and_then(|()| input.write_all(b"\n"))
                .map_err(|_| START)?;
        }
        only.set(program.program.id().cast_signed());
        let began = Instant::now();
        while !stop.load(Ordering::Acquire) && !program.has_ended() && began.elapsed() < PATIENCE {
            let patience = Duration::from_secs(2);
            if reach::ready(&reach, "/health", patience, patience, || {
                stop.load(Ordering::Acquire)
            }) == Ok(true)
            {
                return Ok(Self {
                    reach,
                    name: "finding".into(),
                    _started: Some(Started {
                        _program: program,
                        _note: note,
                        _files: files,
                    }),
                });
            }
            std::thread::sleep(Duration::from_millis(80));
        }
        Err(START)
    }

    fn request(
        &self,
        at: &Reach,
        texts: &[String],
        stop: &AtomicBool,
    ) -> Result<(u16, Vec<u8>), &'static str> {
        let runtime = reach::runtime().map_err(|_| START)?;
        let body = json!({"model":self.name, "input":texts, "encoding_format":"float"});
        let answer = runtime.block_on(async {
            let ask = async {
                let response = reach::send(at, Method::POST, "/v1/embeddings", Some(&body))
                    .await
                    .map_err(|_| WRONG)?;
                Ok((response.status().as_u16(), reach::whole(response).await))
            };
            let stopped = async {
                while !stop.load(Ordering::Acquire) {
                    tokio::time::sleep(Duration::from_millis(50)).await;
                }
            };
            tokio::select! {
                result = ask => result,
                () = stopped => Err(START),
                () = tokio::time::sleep(PATIENCE) => Err(WRONG),
            }
        });
        runtime.shutdown_background();
        answer
    }

    pub fn numbers(
        &self,
        texts: &[String],
        stop: &AtomicBool,
    ) -> Result<Vec<Vec<f32>>, &'static str> {
        let (code, bytes) = self.request(&self.reach, texts, stop)?;
        if code != 200 {
            return Err(WRONG);
        }
        read(&bytes, texts.len(), &self.name).ok_or(WRONG)
    }
}

fn read(bytes: &[u8], length: usize, name: &str) -> Option<Vec<Vec<f32>>> {
    #[derive(Deserialize)]
    struct Reply {
        model: String,
        data: Vec<Row>,
    }
    #[derive(Deserialize)]
    struct Row {
        index: usize,
        embedding: Vec<f32>,
        #[serde(default)]
        truncated: bool,
    }
    let mut reply: Reply = serde_json::from_slice(bytes).ok()?;
    if reply.data.len() != length || reply.model != name {
        return None;
    }
    reply.data.sort_unstable_by_key(|row| row.index);
    reply
        .data
        .into_iter()
        .enumerate()
        .map(|(i, row)| {
            if row.index != i || row.truncated {
                return None;
            }
            if row.embedding.len() != WIDTH
                || !row.embedding.iter().all(|n| n.is_finite())
                || !row.embedding.iter().any(|n| *n != 0.0)
            {
                return None;
            }
            Some(row.embedding)
        })
        .collect()
}

/// A scheduling hint for the background reader, never a condition on a
/// search. An unknown power source must not count as a power adapter.
pub(super) fn can_read(when: &str, stop: &AtomicBool) -> bool {
    if !cfg!(target_os = "macos") || when == "manual" {
        return true;
    }
    let read = |program: &str, args: &[&str]| {
        let mut command = Command::new(program);
        command.env_clear().args(args);
        let said = ask(command, Duration::from_secs(1), stop).ok()?;
        (said.code == Some(0)).then_some(said.out)
    };
    if when == "power" {
        return read("/usr/bin/pmset", &["-g", "batt"]).is_some_and(|text| {
            text.lines()
                .next()
                .is_some_and(|line| line.contains("'AC Power'"))
        });
    }
    let load = read("/usr/sbin/sysctl", &["-n", "vm.loadavg"]).and_then(|s| {
        s.split_whitespace()
            .find_map(|part| part.parse::<f64>().ok())
    });
    load.zip(std::thread::available_parallelism().ok())
        .is_none_or(|(load, cores)| load < cores.get() as f64)
}

fn unpack(dir: &Path, stop: &AtomicBool) -> Result<PathBuf, &'static str> {
    // These bytes were checked against the pinned release before extraction.
    let mut command = Command::new("/usr/bin/tar");
    command
        .env_clear()
        .current_dir(dir)
        .args(["-xzf", downloads::ARCHIVE]);
    let said = ask(command, PATIENCE, stop).map_err(|_| START)?;
    if said.code != Some(0) {
        return Err(START);
    }
    // The release has one build folder. No search of the owner's PATH.
    let mut candidates = vec![dir.join("llama-server")];
    for entry in dir.read_dir().map_err(|_| START)?.flatten() {
        if entry.file_type().is_ok_and(|t| t.is_dir()) {
            candidates.push(entry.path().join("llama-server"));
        }
    }
    candidates
        .into_iter()
        .find(|file| file.symlink_metadata().is_ok_and(|m| m.is_file()))
        .ok_or(START)
}

/// Only the Mac app installs this reader. The child enters its PDF-only
/// mode before any app startup. It receives no file name, home or key.
pub fn read_pdf(file: std::fs::File) -> Option<String> {
    let app = std::env::current_exe().ok()?.canonicalize().ok()?;
    let mut command = Command::new("/usr/bin/sandbox-exec");
    command
        .env_clear()
        .current_dir("/")
        .arg("-D")
        .arg(format!("PROGRAM={}", app.to_str()?))
        .arg("-p")
        .arg(
            r#"(version 1)
(deny default)
(allow process-exec (literal (param "PROGRAM")))
(allow file-read* (literal (param "PROGRAM")) (subpath "/System") (subpath "/usr/lib")
 (literal "/dev/null") (literal "/dev/urandom"))
(allow file-map-executable (literal (param "PROGRAM")) (subpath "/System") (subpath "/usr/lib"))
(allow sysctl-read)"#,
        )
        .arg(app)
        .arg("--read-pdf");
    crate::programs::read_document(command, file)
}

fn profile(port: u16) -> String {
    format!(
        r#"(version 1)
(deny default)
(allow process-exec (literal (param "PROGRAM")))
(allow file-read* (subpath (param "ROOT")) (subpath "/System/Library")
 (subpath "/usr/lib") (literal "/dev/null") (literal "/dev/urandom") (literal "/dev/fd/0"))
(allow file-map-executable (subpath (param "ROOT")) (subpath "/System/Library") (subpath "/usr/lib"))
(allow file-write-data (literal "/dev/null"))
(allow sysctl-read)
(allow network-bind network-inbound (local ip "127.0.0.1:{port}"))"#
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_wrong_model_or_incomplete_batch_gives_no_numbers() {
        let values = vec![0.25; nonlinear_core::find::WIDTH];
        let batch = |i, row: &[f32]| {
            serde_json::to_vec(&json!({
            "model": "example", "data": [{"index":i,"embedding":row},{"index":0,"embedding":values}]
        })).unwrap_or_default()
        };
        assert!(read(&batch(1, &values), 2, "example").is_some());
        assert!(read(&batch(0, &values), 2, "example").is_none());
        assert!(read(&batch(1, &values), 2, "other").is_none());
        assert!(read(&batch(1, &values[1..]), 2, "example").is_none());
        assert!(read(&batch(1, &values), 3, "example").is_none());
    }
}
