//! GitHub's own program `gh`, which has the owner's sign-in. Nonlinear never sees that: it
//! starts the program with a question, and reads what it prints.
//!
//! `gh` can do far more than Nonlinear wants, writing included. So every question goes through
//! `Question::to`, and that knows three addresses, all of them only for looking.
//!
//! **Nobody ends a `gh` that hangs.** It can be renewing the sign-in, and by its manual
//! (`gh auth login`) that can be lost if it is ended then. So after a while nobody waits for it
//! any more, and until it has ended no other one starts. Only after ten minutes it is asked to
//! end. When Nonlinear stops, it is left alone. What it prints goes into a file that has no
//! name, so it never waits for a reader either.

use std::env;
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::os::unix::fs::PermissionsExt;
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, ExitStatus, Stdio};
use std::time::Duration;

use nonlinear_core::is_repo_name;
use rustix::process::{Pid, Signal, kill_process};
use tokio::task;
use tokio::time::{Instant, sleep};

/// How often is looked whether it has ended. Nothing tells of the end.
const PAUSE: Duration = Duration::from_millis(20);
/// How much of an answer is read. A page of 50 pull requests with long descriptions has a
/// few megabytes.
const MOST: u64 = 64 << 20;
/// What it ends with if nobody is signed in (its manual, `gh help exit-codes`).
const NOT_SIGNED_IN: i32 = 4;
/// What the addresses of other pages begin with.
const HOST: &str = "https://api.github.com/";

/// What could lead `gh` to another key, another computer or another repository, or make it
/// print more than the answer.
const TAKEN_OUT: [&str; 11] = [
    "GH_TOKEN",
    "GITHUB_TOKEN",
    "GH_ENTERPRISE_TOKEN",
    "GITHUB_ENTERPRISE_TOKEN",
    "GH_HOST",
    "GH_REPO",
    "GH_DEBUG",
    "DEBUG",
    "GH_FORCE_TTY",
    "CLICOLOR_FORCE",
    "GH_REFRESH_LOG_PATH",
];

/// It asks nothing back, looks for no newer version of itself, and tells nobody what it did.
const PUT_IN: [(&str, &str); 4] = [
    ("GH_PROMPT_DISABLED", "1"),
    ("GH_NO_UPDATE_NOTIFIER", "1"),
    ("GH_TELEMETRY", "false"),
    ("NO_COLOR", "1"),
];

/// Where `gh` can be on this Mac: where the owner's programs are, and where Homebrew and
/// GitHub's own installer put it. An app that was opened from the Dock doesn't have the
/// owner's `PATH`.
///
/// Only the finished app may ask for this, because the real one has the owner's sign-in. It is
/// small so that it can give way to whatever finds the other programs.
pub fn gh_on_this_mac() -> Vec<PathBuf> {
    let path = env::var_os("PATH").unwrap_or_default();
    let own = env::home_dir().map(|home| home.join(".local/bin"));
    let usual = ["/opt/homebrew/bin", "/usr/local/bin"].map(PathBuf::from);
    let mut all: Vec<PathBuf> = Vec::new();
    for folder in env::split_paths(&path).chain(own).chain(usual) {
        let program = folder.join("gh");
        if folder.is_absolute() && !all.contains(&program) {
            all.push(program);
        }
    }
    all
}

/// The first of these that can be started.
pub(crate) fn find(places: &[PathBuf]) -> Option<&Path> {
    let can_run = |file: &&PathBuf| {
        let about = file.metadata();
        about.is_ok_and(|about| about.is_file() && about.permissions().mode() & 0o111 != 0)
    };
    places.iter().find(can_run).map(PathBuf::as_path)
}

// ---- A question ----

/// Something that GitHub may be asked.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Question {
    address: String,
    /// The answer is only wanted if it isn't this one any more.
    pub unless: Option<String>,
    /// What `gh` makes of the answer.
    pub only: Option<&'static str>,
}

impl Question {
    /// Nothing if this is an address that Nonlinear has no business at.
    pub(crate) fn to(address: impl Into<String>) -> Option<Question> {
        let address = address.into();
        is_known(&address).then_some(Question {
            address,
            unless: None,
            only: None,
        })
    }

    /// It is about one repository, so an error says nothing about the others.
    pub(crate) fn is_about_one(&self) -> bool {
        self.address.starts_with("repos/") || self.address.starts_with("repositories/")
    }

    fn words(&self) -> Vec<String> {
        let mut words: Vec<String> = ["api", "-i", "--method", "GET", "--hostname", "github.com"]
            .map(Into::into)
            .into();
        words.push(self.address.clone());
        if let Some(tag) = &self.unless {
            words.extend(["-H".into(), format!("If-None-Match: {tag}")]);
        }
        if let Some(only) = self.only {
            words.extend(["--jq".into(), only.into()]);
        }
        words
    }
}

/// The three addresses, and the next pages of two of them. GitHub names those by the number of
/// the repository.
fn is_known(address: &str) -> bool {
    // `gh` fills in what stands in such brackets by the folder it is in.
    let plain = address
        .bytes()
        .all(|b| b.is_ascii_graphic() && !matches!(b, b'{' | b'}' | b'\\' | b'#'));
    let path = address.split('?').next().unwrap_or_default();
    let of_a_repository = |path: &str| {
        let Some(path) = path.strip_suffix("/pulls") else {
            return false;
        };
        let number = path.strip_prefix("repositories/");
        number.is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()))
            || path.strip_prefix("repos/").is_some_and(is_repo_name)
    };
    plain && (address == "rate_limit" || path == "user/repos" || of_a_repository(path))
}

// ---- An answer ----

/// What GitHub said.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Answer {
    pub status: u16,
    /// By their names in small letters.
    headers: Vec<(String, String)>,
    pub body: String,
}

impl Answer {
    /// Goes by what `gh` printed alone. How it ended says little: it ends with an error also if
    /// nothing has changed, and then its words are about JSON.
    pub(crate) fn read(printed: &[u8]) -> Option<Answer> {
        let printed = String::from_utf8_lossy(printed);
        let mut rest = printed.as_ref();
        let mut line = || {
            let (line, after) = rest.split_once('\n')?;
            rest = after;
            Some(line.trim_end_matches('\r'))
        };
        let first = line()?;
        let status = first.strip_prefix("HTTP/")?.split(' ').nth(1)?;
        let status = status.parse().ok()?;
        let mut headers = Vec::new();
        while let Some(header) = line().filter(|line| !line.is_empty()) {
            if let Some((name, value)) = header.split_once(':') {
                headers.push((name.trim().to_ascii_lowercase(), value.trim().into()));
            }
        }
        Some(Answer {
            status,
            headers,
            body: rest.into(),
        })
    }

    pub(crate) fn header(&self, name: &str) -> Option<&str> {
        let mut headers = self.headers.iter();
        headers
            .find(|(there, _)| there == name)
            .map(|(_, value)| value.as_str())
    }

    pub(crate) fn number(&self, name: &str) -> Option<i64> {
        self.header(name)?.parse().ok()
    }

    /// The next page, as GitHub names it. Nothing if there is none, or if that is somewhere
    /// that Nonlinear doesn't go.
    pub(crate) fn next(&self) -> Option<Question> {
        let link = self.header("link")?.split(',').find(|one| {
            let mut about = one.split(';').skip(1);
            about.any(|about| about.trim() == "rel=\"next\"")
        })?;
        let address = link.split(';').next()?.trim();
        let address = address.strip_prefix('<')?.strip_suffix('>')?;
        Question::to(address.strip_prefix(HOST)?)
    }
}

/// Why there is no answer of GitHub's.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum NoAnswer {
    /// The program isn't there.
    NoProgram,
    NotSignedIn,
    /// GitHub can't be reached, or `gh` takes too long or fails.
    Silent,
    /// An answer about one repository isn't there as a whole.
    Half,
}

// ---- The program ----

/// How long whoever asks is patient.
#[derive(Debug, Clone, Copy)]
pub(crate) struct Patience {
    /// Until it counts as no answer.
    pub waits: Duration,
    /// Until one that hangs is asked to end.
    pub gives_up: Duration,
}

/// The one `gh` that is at work, if one is. Whoever has this asks, and the others wait.
#[derive(Default)]
pub(crate) struct Gate(Option<Running>);

struct Running {
    child: Child,
    printed: File,
    since: Instant,
    asked_to_end: bool,
}

impl Gate {
    pub(crate) async fn ask(
        &mut self,
        places: &[PathBuf],
        question: &Question,
        patience: Patience,
    ) -> Result<Answer, NoAnswer> {
        // One from before: somebody stopped waiting for it.
        if self.ends(patience).await.is_none() {
            return Err(NoAnswer::Silent);
        }
        let places = places.to_vec();
        let words = question.words();
        let start = move || {
            let program = find(&places).ok_or(NoAnswer::NoProgram)?;
            start(program, &words).map_err(|_| NoAnswer::Silent)
        };
        let started = task::spawn_blocking(start).await;
        self.0 = Some(started.map_err(|_| NoAnswer::Silent)??);
        let Some(Some((ended, printed))) = self.ends(patience).await else {
            return Err(NoAnswer::Silent);
        };
        if ended.code() == Some(NOT_SIGNED_IN) {
            return Err(NoAnswer::NotSignedIn);
        }
        let read = task::spawn_blocking(move || read(printed, MOST)).await;
        let answer = match read.map_err(|_| NoAnswer::Silent)? {
            // It failed on the way, and nobody can tell how much is missing.
            Ok(answer) if answer.status == 200 && !ended.success() => Err(NoAnswer::Half),
            answer => answer,
        };
        answer.map_err(|why| match why {
            NoAnswer::Half if !question.is_about_one() => NoAnswer::Silent,
            why => why,
        })
    }

    /// Waits until the one at work has ended, as long as that is worth it. Nothing if it
    /// hasn't. If there was none, there is nothing in that.
    async fn ends(&mut self, patience: Patience) -> Option<Option<(ExitStatus, File)>> {
        let Some(running) = &mut self.0 else {
            return Some(None);
        };
        let ended = loop {
            match running.child.try_wait() {
                Ok(Some(ended)) => break Some(ended),
                Ok(None) => {}
                // It isn't there any more, whoever has heard how it ended.
                Err(_) => break None,
            }
            let passed = running.since.elapsed();
            if passed >= patience.gives_up && !running.asked_to_end {
                running.asked_to_end = true;
                // Never in a harder way. If this doesn't help, nobody asks GitHub any more
                // until Nonlinear is started again.
                let _ = kill_process(Pid::from_child(&running.child), Signal::TERM);
            }
            if passed >= patience.waits {
                return None;
            }
            sleep(PAUSE).await;
        };
        let running = self.0.take()?;
        Some(ended.map(|ended| (ended, running.printed)))
    }
}

fn start(program: &Path, words: &[String]) -> std::io::Result<Running> {
    let printed = tempfile::tempfile()?;
    let mut command = Command::new(program);
    for name in TAKEN_OUT {
        command.env_remove(name);
    }
    let child = command
        .args(words)
        .envs(PUT_IN)
        // Not in a repository, or it would take that one for what is meant.
        .current_dir("/")
        // In a group of its own, so that nothing that is sent to Nonlinear's reaches it, such
        // as Ctrl-C in Terminal.
        .process_group(0)
        .stdin(Stdio::null())
        .stdout(printed.try_clone()?)
        // What it says there can name a repository, and nothing goes by it.
        .stderr(Stdio::null())
        .spawn()?;
    Ok(Running {
        child,
        printed,
        since: Instant::now(),
        asked_to_end: false,
    })
}

/// Reads what was printed, if that is less than `most`.
fn read(mut printed: File, most: u64) -> Result<Answer, NoAnswer> {
    let mut all = Vec::new();
    let begins = printed.seek(SeekFrom::Start(0));
    let read = begins.and_then(|_| printed.take(most).read_to_end(&mut all));
    // Half of an answer is none.
    if read.map_err(|_| NoAnswer::Silent)? as u64 == most {
        return Err(NoAnswer::Half);
    }
    Answer::read(&all).ok_or(NoAnswer::Silent)
}

#[cfg(test)]
#[path = "gh_tests.rs"]
mod gh_tests;
