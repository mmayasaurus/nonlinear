//! Asks git what it keeps and what it ignores. A worktree is an agent's, and so is what is set up
//! in it. So nothing that git would start by itself is started, and nobody waits
//! longer than a while.

use std::collections::{BTreeSet, HashSet};
use std::env;
use std::ffi::OsStr;
use std::fs;
use std::io::{Read, Write};
use std::os::unix::ffi::OsStrExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;
use std::thread;
use std::time::{Duration, Instant};

/// How often is looked whether git has ended, once it has said everything.
const PAUSE: Duration = Duration::from_millis(1);
/// What git says when none of the files it was asked about is ignored.
const NONE: i32 = 1;
/// Apple's git, which only passes everything on to the one in its command line tools.
/// Without those it opens a window that offers to install them.
#[cfg(target_os = "macos")]
const APPLES: &str = "/usr/bin/git";
/// Says where those tools are, and ends with an error if there are none. By its manual
/// only `--install` opens a window.
#[cfg(target_os = "macos")]
const FINDS_TOOLS: &str = "/usr/bin/xcode-select";

pub(crate) struct Git<'a> {
    pub program: &'a Path,
    /// How long one answer may take.
    pub patience: Duration,
    pub worktree: &'a Path,
}

/// The complete set of questions for judging worktrees. No branch name,
/// file name or other text from the repository becomes an option.
#[derive(Clone, Copy)]
pub(crate) enum Inspect<'a> {
    Version,
    Origin,
    Worktrees,
    GitDir,
    Stashes,
    Index,
    Commit(&'a str),
    Ancestor {
        here: &'a str,
        merged: &'a str,
    },
    Ahead {
        here: &'a str,
        merged: &'a str,
    },
    Status {
        common: &'a Path,
        private: &'a Path,
        head: &'a str,
    },
}

impl Inspect<'_> {
    fn args(&self) -> Option<Vec<&str>> {
        let commit = |id: &str| object_id(id.as_bytes()).is_some();
        Some(match self {
            Inspect::Version => vec!["--version"],
            Inspect::Origin => vec!["remote", "get-url", "--all", "origin"],
            Inspect::Worktrees => vec!["worktree", "list", "--porcelain", "-z"],
            Inspect::GitDir => vec!["rev-parse", "--absolute-git-dir"],
            Inspect::Stashes => vec![
                "stash",
                "list",
                "-z",
                "--format=%H %gs",
                "--no-show-signature",
                "--no-notes",
            ],
            Inspect::Index => vec!["ls-files", "--stage", "-v", "-z"],
            Inspect::Commit(id) if commit(id) => vec!["cat-file", "commit", id],
            Inspect::Ancestor { here, merged } if commit(here) && commit(merged) => {
                vec!["merge-base", "--is-ancestor", here, merged]
            }
            Inspect::Ahead { here, merged } if commit(here) && commit(merged) => {
                vec!["rev-list", "--count", here, "--not", merged, "--"]
            }
            Inspect::Status { head, .. } if commit(head) => vec![
                "status",
                "--porcelain=v2",
                "-z",
                "--untracked-files=all",
                "--ignored=matching",
                "--ignore-submodules=none",
                "--no-renames",
            ],
            _ => return None,
        })
    }
}

/// A list of names is useful only if complete. For a preview the beginning is enough.
enum Limit {
    Whole(u64),
    Preview(u64),
}

/// What git goes by.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum By {
    /// The rules alone, which is quick however many names there are.
    Rules,
    /// Also the files that it keeps although a rule ignores them. For each name it goes
    /// through all that it keeps: 5,000 names took it half a minute in a repository of
    /// 500,000 files. So this is for a few.
    RulesAndIndex,
}

/// Why there is no answer.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum NoAnswer {
    /// Git can't be started, or takes too long.
    Silent,
    /// It gave up on the question.
    Refused,
}

/// What git ignores, of what it was asked about.
#[derive(Debug, Default, PartialEq, Eq)]
pub(crate) struct Ignored {
    pub files: HashSet<PathBuf>,
    pub folders: HashSet<PathBuf>,
}

pub(crate) use nonlinear_wire::object_id;

impl Git<'_> {
    /// Whether git answers at all for this worktree.
    pub(crate) fn answers(&self) -> bool {
        self.ask(By::RulesAndIndex, b"./a\0".to_vec(), None).is_ok()
    }

    pub(crate) fn can_start(&self) -> bool {
        #[cfg(target_os = "macos")]
        {
            self.can_start_with(Path::new(FINDS_TOOLS))
        }
        #[cfg(not(target_os = "macos"))]
        {
            true
        }
    }

    #[cfg(target_os = "macos")]
    fn can_start_with(&self, finds_tools: &Path) -> bool {
        let path = env::var_os("PATH").unwrap_or_default();
        can_be_started(self.program, &path, finds_tools)
    }

    /// Which of these files and folders git ignores. All are named from the top of the
    /// worktree. By its index, a folder isn't ignored if git keeps anything in it.
    pub(crate) fn ignored(
        &self,
        by: By,
        files: &[PathBuf],
        folders: &BTreeSet<PathBuf>,
    ) -> Result<Ignored, NoAnswer> {
        self.ignored_while(by, files, folders, None)
    }

    pub(crate) fn ignored_while(
        &self,
        by: By,
        files: &[PathBuf],
        folders: &BTreeSet<PathBuf>,
        stop: Option<&AtomicBool>,
    ) -> Result<Ignored, NoAnswer> {
        let mut question = Vec::new();
        let mut add = |path: &Path, end: &[u8]| {
            // With this in front, no name passes for one of git's own signs.
            question.extend_from_slice(b"./");
            question.extend_from_slice(path.as_os_str().as_bytes());
            question.extend_from_slice(end);
        };
        for file in files {
            add(file, b"\0");
        }
        for folder in folders {
            // A rule can be for folders only, and this one may be gone by now.
            add(folder, b"/\0");
        }
        let mut ignored = Ignored::default();
        for name in self.ask(by, question, stop)?.split(|byte| *byte == 0) {
            let name = name.strip_prefix(b"./").unwrap_or(name);
            match name.strip_suffix(b"/") {
                Some(folder) => ignored.folders.insert(OsStr::from_bytes(folder).into()),
                None if name.is_empty() => continue,
                None => ignored.files.insert(OsStr::from_bytes(name).into()),
            };
        }
        Ok(ignored)
    }

    fn guarded(&self) -> Command {
        let mut command = Command::new(self.program);
        // They could lead git to another repository, or have it write somewhere.
        for (name, _) in env::vars_os() {
            if name.as_bytes().starts_with(b"GIT_") {
                command.env_remove(name);
            }
        }
        command
            .arg("-C")
            .arg(self.worktree)
            // A repository can name a program here that git runs whenever it looks for
            // changes. Empty means none in every version of git.
            .args(["-c", "core.fsmonitor=", "-c", "core.hooksPath=/dev/null"])
            // Nor does it fetch anything, which would start a program too. Some versions
            // before 2.45 don't know the first of these. The second one names what git may
            // fetch by, and nothing is called that.
            .env("GIT_NO_LAZY_FETCH", "1")
            .env("GIT_ALLOW_PROTOCOL", "none")
            // And it doesn't keep the agent's own git waiting.
            .env("GIT_OPTIONAL_LOCKS", "0")
            .env("GIT_TERMINAL_PROMPT", "0")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            // What it says there has paths in it.
            .stderr(Stdio::null());
        // If this one is broken, git would go by the repository around it.
        if let Some(above) = self.worktree.parent() {
            command.env("GIT_CEILING_DIRECTORIES", above);
        }
        command
    }

    fn command(&self, by: By) -> Command {
        let mut command = self.guarded();
        command.args(["check-ignore", "-z", "--stdin"]);
        if by == By::Rules {
            command.arg("--no-index");
        }
        command
    }

    /// Ask for every value so hooks stay disabled even for this question.
    /// The last value is our own override from guarded().
    pub(crate) fn in_hooks(&self, target: &Path, until: Instant) -> Option<bool> {
        let mut command = self.guarded();
        command.args([
            "--no-pager",
            "config",
            "--null",
            "--path",
            "--get-all",
            "core.hooksPath",
        ]);
        let values = self
            .run(command, None, Limit::Whole(65536), until, None)
            .ok()?;
        let configured = values.strip_suffix(b"/dev/null\0")?;
        if configured.is_empty() {
            return Some(false);
        }
        let last = configured.strip_suffix(b"\0")?.rsplit(|b| *b == 0).next()?;
        let hooks = self.worktree.join(OsStr::from_bytes(last));
        if target.starts_with(&hooks) {
            return Some(true);
        }
        // The configured directory may itself be a link, or use another spelling.
        nonlinear_core::ask_disk(&hooks.clone(), move || hooks.canonicalize()).and_then(|result| {
            match result {
                Ok(dir) => Some(target.starts_with(dir)),
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => Some(false),
                Err(_) => None,
            }
        })
    }

    fn reading(&self) -> Command {
        let mut command = self.guarded();
        command
            .env("GIT_CONFIG_GLOBAL", "/dev/null")
            .env("GIT_CONFIG_SYSTEM", "/dev/null")
            .args(["--no-pager", "--no-replace-objects"]);
        command
    }

    fn scratch(&self, format: &str, until: Instant) -> Option<tempfile::TempDir> {
        let scratch = tempfile::tempdir().ok()?;
        let made = Git {
            worktree: scratch.path(),
            ..*self
        };
        let format = format!("--object-format={format}");
        made.read(
            &["init", "-q", "--bare", "--template=", &format],
            4096,
            until,
        )?;
        Some(scratch)
    }

    pub(crate) fn inspect(&self, what: Inspect<'_>, until: Instant) -> Option<Vec<u8>> {
        let args = what.args()?;
        let mut command = self.reading();
        let scratch;
        if let Inspect::Status {
            common,
            private,
            head,
        } = what
        {
            // Even 'status' can start a program named in a clean filter. As in
            // unstaged(), give it a repository of our own. It sees the same
            // commit, index and exclude rules, never the original config.
            let format = if head.len() == 40 { "sha1" } else { "sha256" };
            scratch = self.scratch(format, until)?;
            fs::write(scratch.path().join("HEAD"), format!("{head}\n")).ok()?;
            command
                .env("GIT_DIR", scratch.path())
                .env("GIT_WORK_TREE", self.worktree)
                .env("GIT_INDEX_FILE", private.join("index"))
                .env("GIT_OBJECT_DIRECTORY", common.join("objects"))
                .args(["-c", "core.bare=false", "-c", "core.untrackedCache=false"])
                .arg("-c")
                .arg(format!(
                    "core.excludesFile={}",
                    common.join("info/exclude").to_str()?
                ));
        }
        command.args(args);
        self.run(command, None, Limit::Whole(64 * 1024 * 1024), until, None)
            .ok()
    }

    /// Only built-in questions about a commit, with no filters or replacement objects.
    pub(crate) fn read(&self, args: &[&str], limit: u64, until: Instant) -> Option<Vec<u8>> {
        let mut command = self.reading();
        command.env("LC_ALL", "C").args(args);
        self.run(command, None, Limit::Whole(limit), until, None)
            .ok()
    }

    /// Like a read from disk, keep one extra byte to tell whether the file was cut short.
    pub(crate) fn blob(&self, id: &str, limit: u64, until: Instant) -> Option<Vec<u8>> {
        let mut command = self.reading();
        command.args(["cat-file", "blob", id]);
        self.run(command, None, Limit::Preview(limit), until, None)
            .ok()
    }

    /// Names of files, by the rules for what git ignores. The owner has some of those in settings of
    /// their own, so these are read too. This question starts no program that they name.
    pub(crate) fn names(&self, args: &[&str], limit: u64, until: Instant) -> Option<Vec<u8>> {
        let mut command = self.guarded();
        command
            .args([
                "--no-pager",
                "--literal-pathspecs",
                "ls-files",
                "-z",
                "--exclude-standard",
            ])
            .args(args);
        self.run(command, None, Limit::Whole(limit), until, None)
            .ok()
    }

    /// Makes an empty repository for `unstaged`, in a folder that nobody else can write to: git starts
    /// the programs that its settings name.
    pub(crate) fn make_empty(&self, folder: &Path, format: &str, until: Instant) -> Option<()> {
        let made = Git {
            worktree: folder,
            ..*self
        };
        let format = format!("--object-format={format}");
        // `scratch.rs` in the core knows the files of this kind, and git can have another usual one.
        let files = "init.defaultRefFormat=files";
        let init = ["-c", files, "init", "-q", "--bare", "--template=", &format];
        made.read(&init, 4096, until).map(drop)
    }

    /// Which files on the disk differ from the index. Even a list of names can run a clean
    /// filter, if a file is as new as the index. So git gets the index in a repository of its own
    /// that knows of no filter, and never the settings of this one. `made` is what `make_empty` made.
    /// With `of` it is only about these files, and a file that somebody only touched counts then too.
    pub(crate) fn unstaged(
        &self,
        made: &Path,
        index: &Path,
        of: &[&str],
        limit: u64,
        until: Instant,
    ) -> Option<Vec<u8>> {
        let ask = |index: &Path, args: &[&str]| {
            let mut command = self.reading();
            command
                .env("GIT_DIR", made)
                .env("GIT_WORK_TREE", self.worktree)
                .env("GIT_INDEX_FILE", index)
                .arg("--literal-pathspecs")
                .args(args);
            self.run(command, None, Limit::Whole(limit), until, None)
                .ok()
        };
        let mut list = vec![
            "diff-files",
            "--name-status",
            "--no-renames",
            "--no-ext-diff",
            "--no-textconv",
            "--ignore-submodules=all",
            "-z",
            "--",
        ];
        list.extend(of);
        // Git goes by the time of a file, and an agent often writes one anew as it was. So all that
        // look changed are compared once, in a copy: the agent's own index stays as it is.
        if of.is_empty() {
            let copy = made.join("index");
            let refresh = [
                "update-index",
                "-q",
                "--unmerged",
                "--ignore-missing",
                "--refresh",
            ];
            if fs::copy(index, &copy).is_ok() {
                // A split index needs its other half beside the copy to refresh timestamps.
                let copy_shared = || {
                    let shared = self.read(&["rev-parse", "--shared-index-path"], 8192, until)?;
                    let name = Path::new(OsStr::from_bytes(shared.trim_ascii_end())).file_name()?;
                    object_id(name.as_bytes().strip_prefix(b"sharedindex.")?)?;
                    fs::copy(index.with_file_name(name), made.join(name)).ok()
                };
                if (ask(&copy, &refresh).is_some()
                    || (copy_shared().is_some() && ask(&copy, &refresh).is_some()))
                    && let Some(found) = ask(&copy, &list)
                {
                    return Some(found);
                }
            }
        }
        ask(index, &list)
    }

    /// Gives git a list of names, each with a zero behind it, and gives back those that
    /// it ignores.
    fn ask(
        &self,
        by: By,
        question: Vec<u8>,
        stop: Option<&AtomicBool>,
    ) -> Result<Vec<u8>, NoAnswer> {
        self.ask_with(
            by,
            question,
            stop,
            #[cfg(target_os = "macos")]
            Path::new(FINDS_TOOLS),
        )
    }

    fn ask_with(
        &self,
        by: By,
        question: Vec<u8>,
        stop: Option<&AtomicBool>,
        #[cfg(target_os = "macos")] finds_tools: &Path,
    ) -> Result<Vec<u8>, NoAnswer> {
        #[cfg(target_os = "macos")]
        if !self.can_start_with(finds_tools) {
            return Err(NoAnswer::Silent);
        }
        self.run(
            self.command(by),
            Some(question),
            Limit::Whole(u64::MAX),
            Instant::now() + self.patience,
            stop,
        )
    }

    fn run(
        &self,
        mut command: Command,
        question: Option<Vec<u8>>,
        limit: Limit,
        until: Instant,
        stop: Option<&AtomicBool>,
    ) -> Result<Vec<u8>, NoAnswer> {
        let silent = |_| NoAnswer::Silent;
        let ended = || Instant::now() >= until || stop.is_some_and(|s| s.load(Ordering::SeqCst));
        if ended() {
            return Err(NoAnswer::Silent);
        }
        let mut git = Running(command.spawn().map_err(silent)?);
        let (Some(mut to), Some(from)) = (git.0.stdin.take(), git.0.stdout.take()) else {
            return Err(NoAnswer::Silent);
        };
        // In threads of their own: git may answer before it has read everything, or
        // never. When it ends, so do they.
        let named = || thread::Builder::new().name("git".into());
        let check_ignore = question.is_some();
        if let Some(question) = question {
            named()
                .spawn(move || drop(to.write_all(&question)))
                .map_err(silent)?;
        } else {
            drop(to);
        }
        let (said, answer) = mpsc::channel();
        let (Limit::Whole(max) | Limit::Preview(max)) = limit;
        let take = move || {
            let mut all = Vec::new();
            let mut from = from.take(max.saturating_add(1));
            let _ = said.send(from.read_to_end(&mut all).map(|_| all));
        };
        named().spawn(take).map_err(silent)?;
        let answer = loop {
            if ended() {
                return Err(NoAnswer::Silent);
            }
            let wait = until.saturating_duration_since(Instant::now());
            let wait = if stop.is_some() {
                wait.min(Duration::from_millis(100))
            } else {
                wait
            };
            match answer.recv_timeout(wait) {
                Ok(Ok(bytes)) => break bytes,
                Err(mpsc::RecvTimeoutError::Timeout) => continue,
                _ => return Err(NoAnswer::Silent),
            }
        };
        if answer.len() as u64 > max {
            return match limit {
                Limit::Preview(_) => Ok(answer),
                Limit::Whole(_) => Err(NoAnswer::Refused),
            };
        }
        // Real git ends together with its answer. Nothing tells of the end alone.
        let ended = loop {
            if let Some(ended) = git.0.try_wait().map_err(silent)? {
                break ended;
            }
            if ended() {
                return Err(NoAnswer::Silent);
            }
            thread::sleep(PAUSE);
        };
        if ended.success() || (check_ignore && ended.code() == Some(NONE)) {
            Ok(answer)
        } else {
            Err(NoAnswer::Refused)
        }
    }
}

/// Whether nobody is bothered if this program is started. It is looked for as the system
/// does, in the folders of `path`.
#[cfg(target_os = "macos")]
fn can_be_started(program: &Path, path: &OsStr, finds_tools: &Path) -> bool {
    let mut files = env::split_paths(path).map(|folder| folder.join(program));
    let first = files.find(|file| file.is_file());
    // By where it really is: a folder in between can lead to Apple's.
    let real = first.and_then(|file| file.canonicalize().ok());
    if real.is_some_and(|file| file != Path::new(APPLES)) {
        return true;
    }
    let mut command = Command::new(finds_tools);
    let said = command.arg("-p").stderr(Stdio::null()).output();
    said.is_ok_and(|said| {
        let tools = Path::new(OsStr::from_bytes(said.stdout.trim_ascii_end()));
        said.status.success() && tools.join("usr/bin/git").is_file()
    })
}

/// Git at work, for as long as somebody waits for it. Only when the whole server ends
/// meanwhile, nobody ends it. Then it comes to the end of its question, and to its own.
struct Running(Child);

impl Drop for Running {
    fn drop(&mut self) {
        // If it has ended already, neither does anything.
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

#[cfg(test)]
#[path = "git_tests.rs"]
mod git_tests;
