//! Local llama.cpp chats. Only the foreground server is started. See the
//! maker's tools/server/README.md for the socket, sleep and health protocols.
use std::io;
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::time::Duration;

use nonlinear_core::{MacEngine, MacModel, ModelAt};
use nonlinear_wire::{ChatSetting, EngineKind, MacPick, RunsWhere, Tuning};
use serde_json::Value;

use super::engine::{
    Doing, Door, Engine, EngineCan, EngineError, EngineLook, EngineModel, Opens, Reach, Script,
    StartLine, Started,
};
use crate::{Places, programs::can_run};

#[derive(Debug)]
pub struct Llama(Places);

impl Llama {
    pub fn new(places: Places) -> Self {
        Self(places)
    }
}

impl Engine for Llama {
    fn kind(&self) -> EngineKind {
        EngineKind::LlamaCpp
    }
    fn look(&self, row: &MacEngine, _: &AtomicBool) -> EngineLook {
        EngineLook {
            is_there: self.program(row).is_some(),
            version: None,
        }
    }
    fn models(&self, _: &MacEngine) -> Result<Vec<EngineModel>, EngineError> {
        Ok(Vec::new())
    }
    fn reach(&self, _: &MacModel) -> Result<(Reach, Option<u64>), EngineError> {
        Err(EngineError::NotRunning)
    }
    fn runs(&self, _: &MacModel) -> RunsWhere {
        RunsWhere::ThisMac
    }
    fn can(&self, model: &MacModel) -> EngineCan {
        EngineCan {
            chat: Some(true),
            messages: None,
            responses: None,
            at_once: options(&model.start).map_or(1, |opt| opt.parallel),
        }
    }
    fn settings(&self, _: &MacModel) -> Vec<ChatSetting> {
        super::splash::shared_settings()
    }
    fn field(&self, name: &str, value: &Value) -> Option<(String, Value)> {
        super::splash::shared_field(name, value)
    }
    fn size(&self, model: &MacModel) -> Option<u64> {
        let ModelAt::File(file) = &model.model else {
            return None;
        };
        let mut bytes = 0u64;
        for first in std::iter::once(file)
            .chain(&model.helper)
            .chain(&model.projector)
        {
            for (_, size) in model_files(first).ok()? {
                bytes = bytes.saturating_add(size);
            }
        }
        Some(bytes)
    }
    fn ours(&self) -> Option<&dyn Started> {
        Some(self)
    }
}

struct Options {
    context: u32,
    parallel: u32,
    sleep: i32,
    outside: bool,
    port: Option<u16>,
}

fn options(start: &Tuning) -> Result<Options, String> {
    let mut opt = Options {
        context: 0,
        parallel: 1,
        sleep: 600,
        outside: false,
        port: None,
    };
    for (name, value) in &start.0 {
        let integer = || {
            value
                .as_f64()
                .filter(|n| n.fract() == 0.0 && *n >= -1.0 && *n <= f64::from(i32::MAX))
                .map(|n| n as i32)
                .ok_or("Enter a whole number for this setting.")
        };
        match name.as_str() {
            "context" => opt.context = integer()?.try_into().map_err(|_| "Use 0 for the model’s own context length.")?,
            "parallel" if integer()? > 0 => opt.parallel = integer()? as u32,
            "sleep" => opt.sleep = integer()?,
            "outside" => opt.outside = value.as_bool().ok_or("Choose whether to run outside the sandbox.")?,
            "port" if integer()? == 0 => (),
            "port" => opt.port = Some(integer()?.try_into().map_err(|_| "Choose a port from 1 to 65535.")?),
            _ => return Err("Choose one of the listed llama.cpp options. Nonlinear sets the key and connection.".into()),
        }
    }
    Ok(opt)
}

pub(super) fn context_limit(start: &Tuning) -> Option<usize> {
    // llama-server divides its context among the chats that it answers at once.
    let Options {
        context, parallel, ..
    } = options(start).ok()?;
    (context > 0).then_some((context / parallel.max(1)) as usize)
}

impl Started for Llama {
    fn program(&self, engine: &MacEngine) -> Option<PathBuf> {
        let file = match &engine.address {
            Some(path) => PathBuf::from(path),
            None => self.0.find("llama-server")?,
        };
        (file.file_name()? == "llama-server" && can_run(&file)).then_some(file)
    }
    fn picks(&self) -> &'static [MacPick] {
        &[MacPick::File, MacPick::Engine]
    }
    fn can_start(&self) -> Vec<ChatSetting> {
        let number = |name: &str, label: &str, says: &str, from, to, usual| ChatSetting::Number {
            name: name.into(),
            label: label.into(),
            says: says.into(),
            from,
            to,
            usual,
        };
        let max = f64::from(i32::MAX);
        vec![
            number(
                "context",
                "Context length",
                "In tokens, divided among the chats at once. Use 0 for the model’s own length.",
                0.,
                max,
                0.,
            ),
            number(
                "parallel",
                "Chats at once",
                "Each chat uses memory.",
                1.,
                max,
                1.,
            ),
            number(
                "sleep",
                "Sleep after",
                "In seconds. Use -1 to keep it awake.",
                -1.,
                max,
                600.,
            ),
            number(
                "port",
                "Port for other programs",
                "Use 0 for a private connection.",
                0.,
                65535.,
                0.,
            ),
            ChatSetting::Switch {
                name: "outside".into(),
                label: "Run outside the sandbox".into(),
                says: "The program can read your files and use the internet.".into(),
                on: false,
            },
        ]
    }
    fn opens(&self, start: &Tuning) -> Result<Vec<Opens>, String> {
        let opt = options(start)?;
        let mut opens = Vec::new();
        if opt.outside {
            opens.push(Opens {
                words: "can read your files and use the internet outside the sandbox".into(),
                with: None,
                is_unknown: false,
            });
        }
        if let Some(port) = opt.port {
            opens.push(Opens {
                words: "accepts connections from other programs on this Mac".into(),
                with: Some(format!("127.0.0.1:{port}")),
                is_unknown: false,
            });
        }
        Ok(opens)
    }
    fn line(&self, model: &MacModel, socket: &Path, _: u16) -> Result<StartLine, String> {
        let program = self
            .program(&model.engine)
            .ok_or("Choose llama-server on this Mac, then try again.")?;
        let ModelAt::File(file) = &model.model else {
            return Err("Choose a model file (.gguf) on this Mac.".into());
        };
        if std::iter::once(file)
            .chain(&model.helper)
            .chain(&model.projector)
            .any(|first| model_files(first).is_err())
        {
            return Err("A model file is missing or a later part is a link. Choose the complete model again.".into());
        }
        let opt = options(&model.start)?;
        let mut args: Vec<std::ffi::OsString> =
            vec!["--model".into(), file.into(), "--host".into()];
        let door = if let Some(port) = opt.port {
            args.extend(["127.0.0.1".into(), "--port".into(), port.to_string().into()]);
            Door::Here((std::net::Ipv4Addr::LOCALHOST, port).into())
        } else {
            args.push(socket.into());
            Door::Socket(socket.into())
        };
        args.extend(
            ["--offline", "--no-ui", "--no-slots", "--jinja"].map(std::ffi::OsString::from),
        );
        for (option, value) in [
            ("--ctx-size", opt.context.to_string()),
            ("--parallel", opt.parallel.to_string()),
            ("--sleep-idle-seconds", opt.sleep.to_string()),
        ] {
            args.extend([option.into(), value.into()]);
        }
        if let Some(projector) = &model.projector {
            args.extend(["--mmproj".into(), projector.into()]);
        }
        if let Some(helper) = &model.helper {
            args.extend(["--spec-draft-model".into(), helper.into()]);
        }
        Ok(StartLine {
            program,
            args,
            door,
            key_name: "LLAMA_API_KEY",
            ends_in: Duration::from_secs(5),
        })
    }
    fn ready(&self) -> &'static str {
        "/health"
    }
    fn status(&self) -> &'static str {
        "/props"
    }
    fn doing(&self, status: &Value) -> Doing {
        Doing {
            is_asleep: status["is_sleeping"].as_bool(),
            memory: status["memory"].as_u64(),
        }
    }
    fn why(&self, lines: &[String]) -> String {
        let text = lines.join(" ").to_ascii_lowercase();
        if text.contains("alloc") || text.contains("out of memory") {
            "There wasn’t enough memory. Close another model or choose a smaller one."
        } else if text.contains("gguf") || text.contains("load model") {
            "llama.cpp couldn’t read the model. Choose a complete model file (.gguf)."
        } else if text.contains("unknown argument") || text.contains("invalid argument") {
            "This llama-server doesn’t know a startup option. Check its version and settings."
        } else {
            "llama-server stopped before it could answer. Check the model and its settings."
        }
        .into()
    }
    fn read_script(&self, _: &str) -> Result<Script, String> {
        Err("Choose a downloaded model file (.gguf) for llama.cpp.".into())
    }
}

/// A big model often comes in several files, such as `name-00001-of-00003.gguf`. llama.cpp is
/// given the first one and opens the others by itself.
fn parts(first: &Path) -> Vec<std::path::PathBuf> {
    let all = || {
        let name = first.file_name()?.to_str()?.strip_suffix(".gguf")?;
        let (name, count) = name.rsplit_once("-of-")?;
        let name = name.strip_suffix("-00001")?;
        let many = count.parse::<usize>().ok()?;
        (count.len() == 5 && (2..=999).contains(&many)).then(|| {
            (1..=many)
                .map(|n| first.with_file_name(format!("{name}-{n:05}-of-{count}.gguf")))
                .collect()
        })
    };
    all().unwrap_or_else(|| vec![first.to_path_buf()])
}

/// Only the first file was picked. Pin the directory once and never resolve a
/// later part through a link, even between checking it and building the profile.
fn model_files(first: &Path) -> io::Result<Vec<(PathBuf, u64)>> {
    let folder = first
        .parent()
        .ok_or(io::ErrorKind::InvalidInput)?
        .canonicalize()?;
    let mut files = Vec::new();
    for (index, part) in parts(first).into_iter().enumerate() {
        let file = if index == 0 {
            part.canonicalize()?
        } else {
            folder.join(part.file_name().ok_or(io::ErrorKind::InvalidInput)?)
        };
        let info = file.symlink_metadata()?;
        if !info.is_file() {
            return Err(io::ErrorKind::InvalidInput.into());
        }
        files.push((file, info.len()));
    }
    Ok(files)
}

/// Parameters are separate arguments. A file name is never read as sandbox code.
pub(super) fn confine(line: &StartLine) -> io::Result<Vec<std::ffi::OsString>> {
    let program = line.program.canonicalize()?;
    let folder = program
        .parent()
        .filter(|dir| dir.parent().is_some())
        .ok_or(io::ErrorKind::InvalidInput)?;
    let mut args = Vec::new();
    let mut profile = String::from(
        r#"(version 1)
(deny default)
(allow process-exec (literal (param "PROGRAM")))
(allow sysctl-read)
(allow mach-lookup
    (global-name "com.apple.MTLCompilerService")
    (global-name "com.apple.gpumemd.source"))
  (allow iokit-open-service
         (iokit-registry-entry-class "IOAccelerator"
                                     "IOSurfaceRoot"))
;; GPU and accelerator clients
(allow iokit-open
    (iokit-user-client-class "AGXDeviceUserClient")
    (iokit-user-client-class "AGXCommandQueue")
    (iokit-user-client-class "AGXDevice")
    (iokit-user-client-class "AGXSharedUserClient")
    (iokit-user-client-class "IOAccelContext")
    (iokit-user-client-class "IOAccelDevice")
    (iokit-user-client-class "IOAccelSharedUserClient")
    (iokit-user-client-class "IOAccelSubmitter2")
    (iokit-user-client-class "IOAccelContext2")
    (iokit-user-client-class "IOAccelDevice2")
    (iokit-user-client-class "IOAccelSharedUserClient2")
    (iokit-user-client-class "IOSurfaceRootUserClient")
)
;; Without the name of the topmost folder no program starts at all.
(allow file-read* (literal "/"))
;; Names and sizes, never what is in a file: a model is often only a link to where it is.
(allow file-read-metadata)
;; Somebody can keep the program among their own files. Only what it can need is read there.
;; It looks through the folder for its parts, such as the one for the processor.
(allow file-read* (literal (param "PROGRAM_DIR")))
(allow file-read* file-map-executable (literal (param "PROGRAM"))
    (require-all (subpath (param "PROGRAM_DIR")) (regex #"\.(dylib|so|metallib|metal)$")))
(allow file-read* file-map-executable (subpath "/System") (subpath "/usr/lib")
    (literal "/dev/null") (literal "/dev/urandom") (literal "/dev/random"))
"#,
    );
    let mut literal = |name: &str, file: &Path| {
        let mut arg = std::ffi::OsString::from(format!("{name}="));
        arg.push(file);
        args.extend(["-D".into(), arg]);
    };
    let mut parameter = |name: &str, file: &Path| {
        // The socket doesn't exist yet. Resolve its private folder too (e.g. /var on a Mac).
        let path = file
            .canonicalize()
            .ok()
            .or_else(|| Some(file.parent()?.canonicalize().ok()?.join(file.file_name()?)));
        literal(name, path.as_deref().unwrap_or(file));
    };
    parameter("PROGRAM", &program);
    parameter("PROGRAM_DIR", folder);
    // Homebrew keeps the libraries in packages of their own, and nothing of the owner's is among
    // them. Elsewhere they are beside the program, or in "lib" next to its folder.
    if let Some(cellar) = folder.ancestors().find(|dir| dir.ends_with("Cellar")) {
        parameter("LIB", cellar);
        profile.push_str("(allow file-read* file-map-executable (subpath (param \"LIB\")))\n");
    } else {
        parameter("LIB", &folder.with_file_name("lib"));
        profile.push_str(
            r#"(allow file-read* (literal (param "LIB")))
(allow file-read* file-map-executable
    (require-all (subpath (param "LIB")) (regex #"\.(dylib|so|metallib|metal)$")))
"#,
        );
    }
    match &line.door {
        Door::Socket(file) => {
            parameter("SOCKET", file);
            profile.push_str(
                r#"(allow file-write* network-bind network-inbound (literal (param "SOCKET")))"#,
            );
        }
        Door::Here(at) => profile.push_str(&format!(
            r#"(allow network-bind network-inbound (local ip "localhost:{}"))"#,
            at.port()
        )),
    }
    for (index, pair) in line.args.windows(2).enumerate() {
        if pair[0] == "--model" || pair[0] == "--spec-draft-model" || pair[0] == "--mmproj" {
            for (part, (file, _)) in model_files(Path::new(&pair[1]))?.iter().enumerate() {
                let name = format!("FILE{index}_{part}");
                literal(&name, file);
                profile.push_str(&format!(
                    "(allow file-read* (literal (param \"{name}\")))\n"
                ));
            }
        }
    }
    args.extend(["-p".into(), profile.into(), program.into()]);
    Ok(args)
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;
    use nonlinear_core::testing::stand_in;
    use serde_json::json;

    #[test]
    fn a_link_in_place_of_a_later_part_cannot_give_away_another_file() {
        let home = tempfile::tempdir().unwrap();
        let first = home.path().join("main-00001-of-00002.gguf");
        let other = home.path().join("other");
        std::fs::write(&first, [0; 10]).unwrap();
        std::fs::write(&other, [0; 10]).unwrap();
        std::os::unix::fs::symlink(&other, home.path().join("main-00002-of-00002.gguf")).unwrap();
        let line = StartLine {
            program: home.path().join("llama-server"),
            args: vec!["--model".into(), first.into()],
            door: Door::Socket(home.path().join("a.sock")),
            key_name: "LLAMA_API_KEY",
            ends_in: Duration::from_secs(5),
        };
        stand_in(&line.program, "exit 1");
        assert!(confine(&line).is_err());
    }

    #[test]
    fn only_the_picked_file_and_reviewed_switches_reach_the_server() {
        let home = tempfile::tempdir().unwrap();
        let bin = home.path().join(".local/bin");
        std::fs::create_dir_all(&bin).unwrap();
        stand_in(&bin.join("llama-server"), "exit 1");
        let file = home.path().join("a file.gguf");
        std::fs::write(&file, [0; 24]).unwrap();
        let llama = Llama::new(Places::under(home.path()));
        let mut model = MacModel {
            id: 1,
            engine: MacEngine {
                id: 2,
                kind: EngineKind::LlamaCpp,
                name: "llama.cpp".into(),
                address: None,
                listens: None,
            },
            name: "model-a".into(),
            model: ModelAt::File(file.clone()),
            helper: None,
            projector: None,
            start: Tuning::default(),
            usual: Tuning::default(),
            last_start_secs: None,
            is_away: false,
        };
        let socket = home.path().join("a.sock");
        let line = llama.line(&model, &socket, 42).unwrap();
        assert_eq!(line.program, bin.join("llama-server"));
        assert_eq!(line.key_name, "LLAMA_API_KEY");
        assert_eq!(
            line.args,
            [
                "--model",
                file.to_str().unwrap(),
                "--host",
                socket.to_str().unwrap(),
                "--offline",
                "--no-ui",
                "--no-slots",
                "--jinja",
                "--ctx-size",
                "0",
                "--parallel",
                "1",
                "--sleep-idle-seconds",
                "600"
            ]
        );
        assert_eq!(llama.size(&model), Some(24));
        let picture = home.path().join("picture.gguf");
        std::fs::write(&picture, [1; 12]).unwrap();
        model.projector = Some(picture.clone());
        let line = llama.line(&model, &socket, 42).unwrap();
        assert!(
            line.args
                .windows(2)
                .any(|pair| pair[0] == "--mmproj" && pair[1] == picture)
        );
        assert_eq!(llama.size(&model), Some(36));
        model.projector = None;
        let split = home.path().join("main-00001-of-00003.gguf");
        let helper = home.path().join("draft-00001-of-00002.gguf");
        for part in [
            &split,
            &helper,
            &home.path().join("main-00002-of-00003.gguf"),
            &home.path().join("main-00003-of-00003.gguf"),
            &home.path().join("draft-00002-of-00002.gguf"),
        ] {
            std::fs::write(part, [0; 10]).unwrap();
        }
        model.model = ModelAt::File(split);
        model.helper = Some(helper);
        assert_eq!(llama.size(&model), Some(50));
        model.helper = Some(home.path().join("other-00001-of-00002.gguf"));
        std::fs::write(home.path().join("other-00001-of-00002.gguf"), [0; 10]).unwrap();
        assert_eq!(llama.size(&model), None);
        assert!(llama.line(&model, &socket, 42).is_err());
        model.model = ModelAt::File(file);
        model.helper = None;
        model
            .start
            .0
            .insert("more".into(), json!("--hf-repo other --tools all"));
        assert!(llama.line(&model, &socket, 42).is_err());
        model.start = serde_json::from_value(json!({"port":8000,"outside":true})).unwrap();
        assert_eq!(llama.opens(&model.start).unwrap().len(), 2);
    }
}
