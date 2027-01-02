//! GitHub's own program `gh`, which has the owner's sign-in. Nonlinear never sees that: it
//! starts the program with a question, and reads what it prints.
//!
//! `gh` can do far more than Nonlinear wants, writing included. So every question goes through
//! `Question`. Each endpoint and GraphQL document is fixed here.
//!
//! **Nobody ends a `gh` that hangs.** It can be renewing the sign-in, and by its manual
//! (`gh auth login`) that can be lost if it is ended then. So after a while nobody waits for it
//! any more, and until it has ended no other one starts. Only after ten minutes it is asked to
//! end. When Nonlinear stops, it is left alone. What it prints goes into a file that has no
//! name, so it never waits for a reader either.

use std::fs::File;
use std::io::{Read, Seek, SeekFrom, Write};
use std::os::unix::fs::PermissionsExt;
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, ExitStatus, Stdio};
use std::time::Duration;

use nonlinear_core::{is_repo_name, scratch_folder};
use rustix::process::{Pid, Signal, kill_process};
use tokio::task;
use tokio::time::{Instant, sleep};

/// How often is looked whether it has ended. Nothing tells of the end.
const PAUSE: Duration = Duration::from_millis(20);
/// How much of an answer is read. A page of 50 pull requests with long descriptions has a
/// few megabytes.
const MOST: u64 = 64 << 20;
/// How much of the end of a log is read, however long it is, and how much of what comes before
/// it, where GitHub's headers are.
const LOG_END: u64 = 1 << 20;
const LOG_HEAD: u64 = 64 << 10;
/// What it ends with if nobody is signed in (its manual, `gh help exit-codes`).
const NOT_SIGNED_IN: i32 = 4;
/// What the addresses of other pages begin with.
const HOST: &str = "https://api.github.com/";

use nonlinear_wire::{GH_PUT_IN as PUT_IN, GH_TAKEN_OUT as TAKEN_OUT};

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
    input: Option<String>,
    /// What `gh` makes of the answer.
    pub only: Option<&'static str>,
}

pub(crate) enum ReviewQuery {
    Details,
    Replies,
    File,
    Confirm,
    Reply,
    Resolve,
    Comment,
}

impl Question {
    pub(crate) fn review(query: ReviewQuery, variables: serde_json::Value) -> Self {
        let query = match query {
            ReviewQuery::Details => include_str!("github/questions/details.graphql"),
            ReviewQuery::Replies => include_str!("github/questions/replies.graphql"),
            ReviewQuery::Confirm => include_str!("github/questions/confirm.graphql"),
            ReviewQuery::Reply => include_str!("github/questions/reply.graphql"),
            ReviewQuery::Resolve => include_str!("github/questions/resolve.graphql"),
            ReviewQuery::Comment => include_str!("github/questions/comment.graphql"),
            ReviewQuery::File => include_str!("github/questions/file.graphql"),
        };
        Self::review_graph(query, variables)
    }

    /// Only the numbered copies of the same field vary. Paths and revision
    /// names are always variables, never GraphQL. No file contents here.
    pub(crate) fn originals(owner: &str, name: &str, expressions: &[String]) -> Self {
        use serde_json::json;
        let mut variables = json!({"owner": owner, "name": name});
        let mut query = String::from("query Originals($owner: String!, $name: String!");
        let mut fields = String::new();
        for (n, expression) in expressions.iter().enumerate() {
            variables[format!("file{n}")] = json!(expression);
            query.push_str(&format!(", $file{n}: String!"));
            fields.push_str(&format!(" file{n}: object(expression: $file{n}) {{ oid }}"));
        }
        query.push_str(") { rateLimit { cost limit remaining resetAt } repository(owner: $owner, name: $name) { databaseId");
        query.push_str(&fields);
        query.push_str(" } }");
        Self::review_graph(&query, variables)
    }

    fn review_graph(query: &str, variables: serde_json::Value) -> Self {
        Self {
            address: "graphql".into(),
            input: Some(serde_json::json!({ "query":query, "variables":variables }).to_string()),
            only: None,
        }
    }
    pub(crate) fn review_comparison(repo: &str, base: &str, head: &str) -> Option<Self> {
        let mut question = Self::comparison(repo, base, head)?;
        question.only = Some(
            "{base:.merge_base_commit.sha,files:[.files[] | {filename,previous_filename,status,sha,additions,deletions}]}",
        );
        Some(question)
    }
    pub(crate) fn review_page(repo: &str, number: u32, page: u32) -> Option<Self> {
        let mut question = Self::pull_files(repo, number, Some(page))?;
        question.only = Some("[.[] | {filename,previous_filename,status,sha,additions,deletions}]");
        Some(question)
    }

    /// Nothing if this is an address that Nonlinear has no business at.
    pub(crate) fn to(address: impl Into<String>) -> Option<Question> {
        let address = address.into();
        is_known(&address).then_some(Question {
            address,
            input: None,
            only: None,
        })
    }

    /// Only values go into the variables. Neither a repository nor a cursor can supply
    /// any part of the question itself.
    pub(crate) fn look(repo: &str, open: Option<&str>, closed: Option<&str>) -> Option<Self> {
        if !is_repo_name(repo) {
            return None;
        }
        let (owner, name) = repo.split_once('/')?;
        let input = serde_json::json!({
            "query": include_str!("github/questions/look.graphql"),
            "variables": { "owner": owner, "name": name, "open": open, "closed": closed },
        });
        Some(Self {
            address: "graphql".into(),
            input: Some(input.to_string()),
            only: None,
        })
    }

    /// GitHub's permission for one account. The caller also checks the stable ID.
    pub(crate) fn permission(repo: &str, login: &str) -> Option<Self> {
        if !is_repo_name(repo)
            || login.is_empty()
            || !login
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))
        {
            return None;
        }
        Some(Self {
            address: format!("repos/{repo}/collaborators/{login}/permission"),
            input: None,
            only: Some("{id:.user.node_id,permission}"),
        })
    }

    /// Two full object IDs from the same observation. Nothing from a branch
    /// name, a filename or a pagination link can become part of this address.
    pub(crate) fn comparison(repo: &str, base: &str, head: &str) -> Option<Self> {
        let oid = |s: &str| s.len() == 40 && s.bytes().all(|b| b.is_ascii_hexdigit());
        if !is_repo_name(repo) || !oid(base) || !oid(head) {
            return None;
        }
        Some(Self {
            address: format!("repos/{repo}/compare/{base}...{head}?per_page=1"),
            input: None,
            only: Some("[.files[] | {filename,previous_filename,status}]"),
        })
    }

    /// Larger comparisons omit files. Read the pull request a page at a
    /// time and verify the two commits again after the last page.
    pub(crate) fn pull_files(repo: &str, number: u32, page: Option<u32>) -> Option<Self> {
        if !is_repo_name(repo) || number == 0 || page == Some(0) {
            return None;
        }
        let mut address = format!("repos/{repo}/pulls/{number}");
        let only = if let Some(page) = page {
            address.push_str(&format!("/files?per_page=100&page={page}"));
            "[.[] | {filename,previous_filename,status}]"
        } else {
            "{base:.base.sha,base_ref:.base.ref,default_branch:.base.repo.default_branch,head:.head.sha,repo:.base.repo.id,total:.changed_files,number,merged,merge_commit_sha,branch:.head.ref,source:.head.repo.id}"
        };
        Some(Self {
            address,
            input: None,
            only: Some(only),
        })
    }

    pub(crate) fn job_log(repo: &str, job: &str) -> Option<Self> {
        if !is_repo_name(repo)
            || !job
                .parse::<u64>()
                .is_ok_and(|id| id > 0 && id.to_string() == job)
        {
            return None;
        }
        Some(Self {
            address: format!("repos/{repo}/actions/jobs/{job}/logs"),
            input: None,
            only: None,
        })
    }

    /// GitHub answers this one with a link to where it stores files. `gh` follows that, without
    /// the sign-in, so the headers are those of another computer.
    pub(crate) fn is_log(&self) -> bool {
        self.address.ends_with("/logs")
    }

    pub(crate) fn is_graphql(&self) -> bool {
        self.input.is_some()
    }

    pub(crate) fn is_about_one(&self) -> bool {
        self.is_graphql() || self.address.starts_with("repos/")
    }

    fn words(&self) -> Vec<String> {
        let method = if self.is_graphql() { "POST" } else { "GET" };
        let mut words: Vec<String> = ["api", "-i", "--method", method, "--hostname", "github.com"]
            .map(Into::into)
            .into();
        words.push(self.address.clone());
        if self.is_graphql() {
            words.extend(["--input".into(), "-".into()]);
        }
        if let Some(only) = self.only {
            words.extend(["--jq".into(), only.into()]);
        }
        words
    }
}

/// A next-page link can never select GraphQL or change the method.
fn is_known(address: &str) -> bool {
    let plain = address
        .bytes()
        .all(|b| b.is_ascii_graphic() && !matches!(b, b'{' | b'}' | b'\\' | b'#'));
    plain && (address == "rate_limit" || address.split('?').next() == Some("user/repos"))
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
    pub(crate) fn read(printed: &[u8]) -> Option<Answer> {
        let nonlinear_wire::GhOutput {
            status,
            headers,
            body,
        } = nonlinear_wire::GhOutput::read(printed)?;
        Some(Answer {
            status,
            headers,
            body,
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
    Busy,
    NotStarted,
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
        data: &Path,
        question: &Question,
        patience: Patience,
    ) -> Result<Answer, NoAnswer> {
        // One from before: somebody stopped waiting for it.
        if self.ends(patience).await.is_none() {
            return Err(NoAnswer::Busy);
        }
        let (places, data) = (places.to_vec(), data.to_owned());
        let words = question.words();
        let input = question.input.clone();
        let start = move || {
            let program = find(&places).ok_or(NoAnswer::NoProgram)?;
            start(program, &data, &words, input.as_deref()).map_err(|_| NoAnswer::NotStarted)
        };
        let started = task::spawn_blocking(start).await;
        self.0 = Some(started.map_err(|_| NoAnswer::Silent)??);
        let (ended, printed) = match self.ends(patience).await {
            Some(Some(it)) => it,
            // A long log that is slow to come says nothing about how GitHub is.
            None if question.is_log() => return Err(NoAnswer::Half),
            _ => return Err(NoAnswer::Silent),
        };
        if ended.code() == Some(NOT_SIGNED_IN) {
            return Err(NoAnswer::NotSignedIn);
        }
        let is_log = question.is_log();
        let read = task::spawn_blocking(move || {
            if is_log {
                read_log(printed)
            } else {
                read(printed, MOST)
            }
        })
        .await;
        let answer = match read.map_err(|_| NoAnswer::Silent)? {
            // It failed on the way, and nobody can tell how much is missing.
            // gh exits with an error for GraphQL errors even when HTTP succeeded.
            Ok(answer)
                if answer.status == 200
                    && !ended.success()
                    && !(question.is_graphql()
                        && serde_json::from_str::<serde_json::Value>(&answer.body).is_ok_and(
                            |body| {
                                body["errors"]
                                    .as_array()
                                    .is_some_and(|errors| !errors.is_empty())
                            },
                        )) =>
            {
                Err(NoAnswer::Half)
            }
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

fn start(
    program: &Path,
    data: &Path,
    words: &[String],
    input: Option<&str>,
) -> std::io::Result<Running> {
    // `gh` asks what stands in the one and we go by the other, so nobody else may get at them.
    // Their names go with the folder before it is started, and what is in them once nobody has
    // them open.
    let folder = scratch_folder(data).map_err(std::io::Error::other)?;
    let file = |name| {
        let mut new = File::options();
        new.read(true).write(true).create_new(true);
        new.open(folder.path().join(name))
    };
    let printed = file("answered")?;
    let stdin = if let Some(input) = input {
        let mut file = file("asked")?;
        file.write_all(input.as_bytes())?;
        file.rewind()?;
        Stdio::from(file)
    } else {
        Stdio::null()
    };
    drop(folder);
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
        .stdin(stdin)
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

/// Only the end of a log is shown, so no more of it goes into memory. It begins with a whole line.
fn read_log(mut printed: File) -> Result<Answer, NoAnswer> {
    let length = printed.metadata().map_err(|_| NoAnswer::Silent)?.len();
    if length <= LOG_END {
        return read(printed, MOST);
    }
    let mut part = |from: u64, most: u64| {
        let mut bytes = Vec::new();
        let begins = printed.seek(SeekFrom::Start(from));
        let read = begins.and_then(|_| (&mut printed).take(most).read_to_end(&mut bytes));
        read.map(|_| bytes).map_err(|_| NoAnswer::Silent)
    };
    let mut answer = Answer::read(&part(0, LOG_HEAD)?).ok_or(NoAnswer::Silent)?;
    // With the character before it, which says whether a line begins there.
    let end = part(length - LOG_END - 1, LOG_END + 1)?;
    let end = String::from_utf8_lossy(&end);
    answer.body = end
        .split_once('\n')
        .map_or(&*end, |(_, lines)| lines)
        .to_owned();
    Ok(answer)
}

#[cfg(test)]
#[path = "gh_tests.rs"]
mod gh_tests;
