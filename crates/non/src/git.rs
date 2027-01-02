//! Git runs in the agent's terminal. Only this worktree's commits can go out.

use std::path::{Path, PathBuf};
use std::process::{Command, Output, Stdio};

use nonlinear_wire::{
    GH_TAKEN_OUT, Place, WorktreeEntry, github_origin, object_id, repository_at, worktree_entries,
};

use crate::ending::Failed;

pub(crate) struct Git {
    pub top: PathBuf,
    pub main: PathBuf,
    pub repo: String,
}

const NO_REPO: &str =
    "Run this command inside a Git worktree with one GitHub repository named origin.";
const CHANGED: &str =
    "The Git repository or branch changed. Check where you’re working and try again.";

impl Git {
    pub fn here(place: &Place) -> Result<Self, Failed> {
        let top = place.worktree.clone().ok_or_else(|| Failed::new(NO_REPO))?;
        let git = repository_at(&top).ok_or_else(|| Failed::new(NO_REPO))?;
        let main = git
            .parent()
            .filter(|main| main.join(".git") == git)
            .ok_or_else(|| Failed::new(NO_REPO))?
            .to_owned();
        let repo = origin(&top, false)?;
        Ok(Self { top, main, repo })
    }

    pub fn branch(&self) -> Result<String, Failed> {
        let said = run(&self.top, &["symbolic-ref", "--quiet", "HEAD"])?;
        let branch = str::from_utf8(&said.stdout)
            .ok()
            .and_then(|line| line.strip_suffix('\n'))
            .and_then(|line| line.strip_prefix("refs/heads/"))
            .filter(|name| said.status.success() && !name.is_empty() && !name.contains('\n'));
        branch.map(str::to_owned).ok_or_else(|| {
            Failed::new("This worktree has no branch. Go to the issue’s worktree first.")
        })
    }

    pub fn commit(&self) -> Result<String, Failed> {
        let said = run(&self.top, &["rev-parse", "--verify", "HEAD^{commit}"])?;
        said.stdout
            .strip_suffix(b"\n")
            .and_then(object_id)
            .filter(|_| said.status.success())
            .map(str::to_owned)
            .ok_or_else(|| {
                Failed::new(
                    "Git couldn’t confirm the current commit. Check the branch before pushing.",
                )
            })
    }

    /// Read committed text only. Never run a repository’s diff driver or
    /// conversion program, or fetch missing objects from a partial clone.
    pub fn review_patch(&self, base: &str, commit: &str, previous: bool) -> Result<String, Failed> {
        self.check_origin(false)?;
        nonlinear_wire::review_patch(base, commit, previous, |args| self.review_read(args))
            .map_err(Failed::new)
    }

    pub fn review_base(
        &self,
        branch: &str,
        head: &str,
    ) -> Result<nonlinear_wire::ReviewBase, Failed> {
        self.check_origin(false)?;
        nonlinear_wire::review_base(branch, head, |args| self.review_read(args))
            .map_err(Failed::new)
    }

    /// A tip missing locally can still be checked by GitHub after the push.
    pub fn merge_base_if_here(&self, tip: &str, head: &str) -> Result<Option<String>, Failed> {
        self.check_origin(false)?;
        let here = self
            .review_read(&[
                "rev-parse",
                "--verify",
                "--quiet",
                &format!("{tip}^{{commit}}"),
            ])
            .map_err(Failed::new)?;
        if here.is_empty() {
            return Ok(None);
        }
        nonlinear_wire::review_merge_base(tip, head, |args| self.review_read(args))
            .map(Some)
            .map_err(Failed::new)
    }

    fn review_read(&self, args: &[&str]) -> Result<Vec<u8>, &'static str> {
        const FAILED: &str = "Git couldn’t read the change. Check the base branch and both commits in this worktree.";
        // As in the server, deny every transport even on Git before 2.45.
        let mut child = command(&self.top)
            .env("GIT_NO_LAZY_FETCH", "1")
            .env("GIT_ALLOW_PROTOCOL", "none")
            .env("GIT_CONFIG_GLOBAL", "/dev/null")
            .env("GIT_CONFIG_SYSTEM", "/dev/null")
            .env("LC_ALL", "C")
            .args(["--no-replace-objects", "-c", "core.hooksPath=/dev/null"])
            .args(args)
            .stdout(Stdio::piped())
            .spawn()
            .map_err(|_| FAILED)?;
        let mut preview = false;
        let read = child.stdout.take().ok_or(FAILED).and_then(|out| {
            if let ["cat-file", "blob", _] = args {
                use std::io::Read;
                let mut bytes = Vec::new();
                out.take(nonlinear_wire::BINARY_PREFIX as u64)
                    .read_to_end(&mut bytes)
                    .map_err(|_| FAILED)?;
                preview = bytes.len() == nonlinear_wire::BINARY_PREFIX;
                return Ok(bytes);
            }
            crate::input::all_of(out, "Git’s answer")
                .map_err(|_| FAILED)?
                .ok_or(nonlinear_wire::REVIEW_TOO_LARGE)
        });
        if preview || read.is_err() {
            // The reader stopped before EOF. Git may still be writing.
            let _ = child.kill();
        }
        let ended = child.wait().map_err(|_| FAILED)?;
        let bytes = read?;
        if matches!(args, ["rev-parse", "--verify", "--quiet", _]) && ended.code() == Some(1) {
            return Ok(Vec::new());
        }
        if !preview && !ended.success() {
            return Err(FAILED);
        }
        Ok(bytes)
    }

    fn check_origin(&self, pushing: bool) -> Result<(), Failed> {
        if !origin(&self.top, false)?.eq_ignore_ascii_case(&self.repo)
            || (pushing && !origin(&self.top, true)?.eq_ignore_ascii_case(&self.repo))
            || repository_at(&self.top) != Some(self.main.join(".git"))
        {
            return Err(Failed::new(CHANGED));
        }
        Ok(())
    }

    pub fn worktrees(&self) -> Result<Vec<WorktreeEntry>, Failed> {
        let out = run(&self.top, &["worktree", "list", "--porcelain", "-z"])?;
        worktree_entries(&out.stdout)
            .filter(|list| out.status.success() && list.first().is_some_and(|e| e.folder == self.main))
            .ok_or_else(|| Failed::new("Git couldn’t list the worktrees. Check that Git 2.36 or later can open this repository."))
    }

    pub fn ignores_worktrees(&self) -> Result<bool, Failed> {
        match run(
            &self.main,
            &["check-ignore", "--quiet", "--", ".worktrees/"],
        )?
        .status
        .code()
        {
            Some(0) => Ok(true),
            Some(1) => Ok(false),
            _ => Err(Failed::new(
                "Git couldn’t check whether it ignores the worktree folder.",
            )),
        }
    }

    pub fn has(&self, name: &str) -> Result<bool, Failed> {
        match run(&self.top, &["show-ref", "--quiet", "--verify", name])?
            .status
            .code()
        {
            Some(0) => Ok(true),
            Some(1) => Ok(false),
            _ => Err(Failed::new("Git couldn’t check which branches are here.")),
        }
    }

    /// A configured refspec must never update a local branch.
    pub fn fetch(&self, branch: &str) -> Result<bool, Failed> {
        self.check_origin(false)?;
        let reference = format!("refs/heads/{branch}:refs/remotes/origin/{branch}");
        Ok(run(
            &self.top,
            &[
                "fetch",
                "--no-auto-maintenance",
                "--no-write-fetch-head",
                "--no-prune",
                "--no-tags",
                "--no-recurse-submodules",
                "--refmap=",
                "origin",
                &reference,
            ],
        )?
        .status
        .success())
    }

    pub fn add(&self, folder: &Path, branch: &str, from: Option<&str>) -> Result<(), Failed> {
        let path = folder
            .to_str()
            .ok_or_else(|| Failed::new("Git’s worktree path isn’t valid UTF-8."))?;
        let said = match from {
            Some(base) => run(
                &self.top,
                &[
                    "worktree",
                    "add",
                    "--no-track",
                    "-b",
                    branch,
                    "--",
                    path,
                    base,
                ],
            )?,
            None => run(&self.top, &["worktree", "add", "--", path, branch])?,
        };
        if !said.status.success() {
            return Err(Failed::new(
                "Git couldn’t add the worktree. Check the branch and folder with `git worktree list` before trying again.",
            ));
        }
        Ok(())
    }

    pub fn uncommitted(&self) -> Result<Vec<String>, Failed> {
        let out = run(
            &self.top,
            &[
                "status",
                "--porcelain=v1",
                "-z",
                "--untracked-files=all",
                "--no-renames",
                "--ignore-submodules=none",
            ],
        )?;
        if !out.status.success() {
            return Err(Failed::new(
                "Git couldn’t check for uncommitted files. Nothing was pushed.",
            ));
        }
        Ok(out
            .stdout
            .split(|&byte| byte == 0)
            .filter_map(|line| line.get(3..))
            .map(|name| String::from_utf8_lossy(name).into_owned())
            .collect())
    }

    pub fn push(&self, branch: &str, commit: &str) -> Result<(), Failed> {
        self.check_origin(true)?;
        if self.branch()? != branch || self.commit()? != commit {
            return Err(Failed::new(CHANGED));
        }
        // A commit or branch switch after this check must not change what goes out.
        let heads = format!("{commit}:refs/heads/{branch}");
        if !run(
            &self.top,
            &[
                "push",
                "--no-follow-tags",
                "--recurse-submodules=no",
                "origin",
                &heads,
            ],
        )?
        .status
        .success()
        {
            return Err(Failed::new(
                "Git couldn’t push the branch. Check the remote branch and your access before trying again. No pull request was opened.",
            ));
        }
        Ok(())
    }
}

fn origin(folder: &Path, pushing: bool) -> Result<String, Failed> {
    let out = if pushing {
        run(folder, &["remote", "get-url", "--push", "--all", "origin"])?
    } else {
        run(folder, &["remote", "get-url", "--all", "origin"])?
    };
    str::from_utf8(&out.stdout)
        .ok()
        .filter(|_| out.status.success())
        .and_then(github_origin)
        .map(str::to_owned)
        .ok_or_else(|| Failed::new(NO_REPO))
}

/// No raw output from Git reaches the terminal. It can contain a private remote URL.
fn command(folder: &Path) -> Command {
    let mut git = Command::new("git");
    for name in GH_TAKEN_OUT {
        git.env_remove(name);
    }
    for (name, _) in
        std::env::vars_os().filter(|(key, _)| key.as_encoded_bytes().starts_with(b"GIT_"))
    {
        git.env_remove(name);
    }
    git.env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_OPTIONAL_LOCKS", "0")
        .args(["-c", "core.fsmonitor=", "-c", "remote.origin.mirror=false"])
        .current_dir(folder)
        .stdin(Stdio::null())
        .stderr(Stdio::null());
    git
}

fn run(folder: &Path, args: &[&str]) -> Result<Output, Failed> {
    command(folder).args(args).output().map_err(|_| {
        Failed::new(
            "Git couldn’t run here. Check that Git is installed and this folder still exists.",
        )
    })
}
