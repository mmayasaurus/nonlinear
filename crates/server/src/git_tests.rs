//! Git as it really answers, and programs in its place that don't.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs;
use std::os::unix::fs::symlink;

use nonlinear_core::testing::stand_in;
use tempfile::TempDir;

use super::*;

const LONG: Duration = Duration::from_secs(60);

struct Bench {
    dir: TempDir,
}

/// The files and the folders that git ignores.
type Said = (Vec<String>, Vec<String>);

impl Bench {
    /// A worktree with nothing in it but rules.
    fn new() -> Bench {
        Bench::in_folder(TempDir::new().unwrap())
    }

    fn in_folder(dir: TempDir) -> Bench {
        let bench = Bench { dir };
        fs::create_dir(bench.tree()).unwrap();
        fs::write(bench.tree().join(".gitignore"), "/out/\n*.log\n").unwrap();
        bench.git(&["init", "-q"]);
        bench
    }

    fn tree(&self) -> PathBuf {
        self.dir.path().join("tree")
    }

    fn git(&self, args: &[&str]) {
        let mut command = Command::new("git");
        command.arg("-C").arg(self.tree()).args(args);
        command.env("GIT_CONFIG_GLOBAL", "/dev/null");
        command.env("GIT_CONFIG_SYSTEM", "/dev/null");
        let done = command.output().unwrap();
        assert!(done.status.success(), "{done:?}");
    }

    fn script(&self, name: &str, lines: &str) -> PathBuf {
        let path = self.dir.path().join(name);
        stand_in(&path, lines);
        path
    }

    fn ask(
        &self,
        program: &Path,
        by: By,
        patience: Duration,
        files: &[&str],
        folders: &[&str],
    ) -> Result<Said, NoAnswer> {
        let tree = self.tree();
        let git = Git {
            program,
            patience,
            worktree: &tree,
        };
        let files: Vec<PathBuf> = files.iter().map(Into::into).collect();
        let folders = folders.iter().map(Into::into).collect();
        let ignored = git.ignored(by, &files, &folders)?;
        let text = |path: PathBuf| path.to_str().unwrap().to_owned();
        let mut files: Vec<String> = ignored.files.into_iter().map(text).collect();
        files.sort_unstable();
        let mut folders: Vec<String> = ignored.folders.into_iter().map(text).collect();
        folders.sort_unstable();
        Ok((files, folders))
    }

    fn asks(&self, files: &[&str], folders: &[&str]) -> Said {
        self.ask(Path::new("git"), By::RulesAndIndex, LONG, files, folders)
            .unwrap()
    }

    fn asks_by_rules(&self, files: &[&str], folders: &[&str]) -> Said {
        self.ask(Path::new("git"), By::Rules, LONG, files, folders)
            .unwrap()
    }
}

fn said(files: &[&str], folders: &[&str]) -> Said {
    let own = |names: &[&str]| names.iter().map(|name| (*name).to_owned()).collect();
    (own(files), own(folders))
}

#[test]
fn git_says_what_it_ignores_whatever_it_is_called() {
    let b = Bench::new();
    let mut odd = [
        "*.log",
        "-x.log",
        ":!x.log",
        ":(top)x.log",
        "a\nb.log",
        "é 😀.log",
        "\"q\".log",
    ];
    odd.sort_unstable();
    assert_eq!(b.asks(&odd, &[]), said(&odd, &[]));
    assert_eq!(b.asks_by_rules(&odd, &[]), said(&odd, &[]));
    let plain = [":!x", "-x", ":(top)x", "out", "log", "a\nb"];
    assert_eq!(b.asks(&plain, &[]), said(&[], &[]));
    // Folders that aren't there any more, with rules that are for folders only.
    assert_eq!(
        b.asks(&["out/deep/x", "src/x"], &["out", "out/deep", "src"]),
        said(&["out/deep/x"], &["out", "out/deep"])
    );
    // A folder with something in it that git keeps all the same can't be left out.
    fs::create_dir_all(b.tree().join("out/deep")).unwrap();
    fs::write(b.tree().join("out/deep/kept"), "").unwrap();
    b.git(&["add", "-f", "out/deep/kept"]);
    assert_eq!(
        b.asks(
            &["out/deep/kept", "out/deep/x"],
            &["out", "out/deep", "out/other"]
        ),
        said(&["out/deep/x"], &["out/other"])
    );
    // The rules alone don't know that.
    assert_eq!(
        b.asks_by_rules(&["out/deep/kept", "src/x"], &["out", "src"]),
        said(&["out/deep/kept"], &["out"])
    );
}

/// More than fits between two programs at once, in both directions.
#[test]
fn a_long_question_gets_a_whole_answer() {
    let b = Bench::new();
    let names: Vec<String> = (0..20_000)
        .map(|number| format!("a/folder/number-{number}.log"))
        .collect();
    let names: Vec<&str> = names.iter().map(String::as_str).collect();
    assert_eq!(b.asks_by_rules(&names, &[]).0.len(), names.len());
}

#[test]
fn a_question_that_git_refuses_is_told_from_a_git_that_is_silent() {
    let b = Bench::new();
    let git = Path::new("git");
    // Behind a link, or outside. One of them spoils the answer for all.
    symlink("/tmp", b.tree().join("link")).unwrap();
    for odd in ["link/x", "../x"] {
        for by in [By::Rules, By::RulesAndIndex] {
            let asked = b.ask(git, by, LONG, &["x.log", odd], &[]);
            assert_eq!(asked, Err(NoAnswer::Refused), "{odd}");
        }
    }
    let missing = b.dir.path().join("missing");
    let asked = b.ask(&missing, By::Rules, LONG, &["x"], &[]);
    assert_eq!(asked, Err(NoAnswer::Silent));
    // One that reads nothing, one that says nothing, and one that never ends.
    let short = Duration::from_millis(300);
    for (name, lines) in [
        ("silent", "exec sleep 1000"),
        ("reads", "cat > /dev/null; exec sleep 1000"),
        ("talks", "while :; do echo x; done"),
    ] {
        let program = b.script(name, lines);
        let names = vec!["a/long/name"; 20_000];
        let since = Instant::now();
        let asked = b.ask(&program, By::Rules, short, &names, &[]);
        assert_eq!(asked, Err(NoAnswer::Silent), "{name}");
        assert!(since.elapsed() < LONG, "{name}");
    }
}

/// Its answer is whole then, but whether it worked comes only at its end.
#[test]
fn a_git_that_says_all_and_never_ends_is_not_waited_for() {
    let b = Bench::new();
    let pid = b.dir.path().join("pid");
    // It writes its number down once it has closed its output. On a very busy computer it
    // can be ended before that. Then nothing was shown, and it gets longer.
    let number = [5, 20, 60].into_iter().find_map(|seconds| {
        let lines = format!(
            "cat > /dev/null\nexec >&-\necho $$ > '{}'\nexec sleep {}",
            pid.display(),
            seconds + 30
        );
        let program = b.script("closes", &lines);
        let patience = Duration::from_secs(seconds);
        let since = Instant::now();
        let asked = b.ask(&program, By::Rules, patience, &["x"], &[]);
        assert_eq!(asked, Err(NoAnswer::Silent));
        assert!(since.elapsed() >= patience);
        let number = fs::read_to_string(&pid).unwrap_or_default();
        number.ends_with('\n').then_some(number)
    });
    let number = number.expect("it never came to close its output");
    // It isn't left behind either.
    let there = Command::new("/bin/kill")
        .args(["-0", number.trim()])
        .output();
    assert!(!there.unwrap().status.success());
}

/// With what git has for this worktree broken, the one around it would answer.
#[test]
fn only_the_worktrees_own_repository_answers() {
    let outer = Bench::new();
    let inner = Bench {
        dir: TempDir::new_in(outer.tree()).unwrap(),
    };
    fs::create_dir_all(inner.tree().join(".git")).unwrap();
    let asked = inner.ask(Path::new("git"), By::Rules, LONG, &["x.log"], &[]);
    assert_eq!(asked, Err(NoAnswer::Refused));
}

#[test]
fn git_starts_nothing_that_the_repository_names() {
    let b = Bench::new();
    let ran = b.dir.path().join("ran");
    let monitor = b.script("monitor", &format!("echo ran > '{}'", ran.display()));
    b.git(&["add", "."]);
    b.git(&["config", "core.fsmonitor", monitor.to_str().unwrap()]);
    b.asks(&["x.log"], &["out"]);
    assert!(!ran.exists());
    // Asked in the usual way, it does.
    let mut plain = Command::new("git");
    plain.arg("-C").arg(b.tree()).args(["check-ignore", "x"]);
    plain.output().unwrap();
    assert!(ran.exists());
}

/// Something that is missing in a partial clone is fetched when git needs it, by a
/// program that the repository names.
#[test]
fn git_fetches_nothing_with_a_program_that_the_repository_names() {
    let b = Bench::new();
    let (tree, ran) = (b.tree(), b.dir.path().join("ran"));
    b.git(&["add", "."]);
    b.git(&["update-index", "--skip-worktree", ".gitignore"]);
    // The rules are only in the index now, and what they say is nowhere.
    let kept = tree.join(".git/objects");
    let mut objects = fs::read_dir(&kept).unwrap().map(|entry| entry.unwrap());
    let object = objects.find(|entry| entry.file_name().len() == 2).unwrap();
    fs::remove_dir_all(object.path()).unwrap();
    fs::remove_file(tree.join(".gitignore")).unwrap();
    let fetch = format!("touch '{}'; git-upload-pack", ran.display());
    for (name, value) in [
        ("core.repositoryFormatVersion", "1"),
        ("extensions.partialClone", "origin"),
        ("remote.origin.promisor", "true"),
        ("remote.origin.url", tree.to_str().unwrap()),
        ("remote.origin.uploadpack", &fetch),
        ("protocol.file.allow", "always"),
    ] {
        b.git(&["config", name, value]);
    }
    let git = Git {
        program: Path::new("git"),
        patience: LONG,
        worktree: &tree,
    };
    let starts_it = |without: &[&str]| {
        let mut command = git.command(By::RulesAndIndex);
        for name in without {
            command.env_remove(name);
        }
        let mut asked = command.spawn().unwrap();
        asked.stdin.take().unwrap().write_all(b"./x\0").unwrap();
        asked.wait_with_output().unwrap();
        fs::remove_file(&ran).is_ok()
    };
    let (new, old) = ("GIT_NO_LAZY_FETCH", "GIT_ALLOW_PROTOCOL");
    assert!(!starts_it(&[]));
    // As with a git that doesn't know the first one.
    assert!(!starts_it(&[new]));
    assert!(!starts_it(&[old]));
    assert!(starts_it(&[new, old]), "this shows nothing");
}

/// The one in `/usr/bin` opens a window if there is nothing behind it.
// Only a Mac has Apple's stand-in for git and xcode-select.
#[cfg(target_os = "macos")]
#[test]
fn apples_git_is_only_started_if_its_tools_are_there() {
    let b = Bench::new();
    let git = Path::new("git");
    let folder = |name: &str| b.dir.path().join(name).display().to_string();
    let tools = |name: &str, lines: &str| {
        let finds = b.script(name, lines);
        can_be_started(git, OsStr::new("/usr/bin:/bin"), &finds)
    };
    // It says where they are, whether they are there or not.
    let says = format!("[ \"$1\" = -p ] && echo '{}'", folder("tools"));
    assert!(!tools("moved", &says));
    fs::create_dir_all(b.dir.path().join("tools/usr/bin")).unwrap();
    fs::write(b.dir.path().join("tools/usr/bin/git"), "").unwrap();
    assert!(tools("there", &says));
    assert!(!tools("fails", &format!("{says}; exit 2")));
    assert!(!tools("silent", "exit 0"));
    // Any other git is what it looks like, if it comes first.
    let never = b.script("never", "exit 2");
    b.script("git", "");
    let starts = |path: &str| can_be_started(git, OsStr::new(path), &never);
    let own = folder("");
    assert!(starts(&format!("/nowhere:{own}:/usr/bin")));
    assert!(!starts(&format!("/usr/bin:{own}")));
    assert!(can_be_started(
        &b.dir.path().join("git"),
        OsStr::new(""),
        &never
    ));
    // One that leads to Apple's is Apple's, by a link of its own or a whole folder.
    fs::create_dir(folder("links")).unwrap();
    symlink(APPLES, Path::new(&folder("links")).join("git")).unwrap();
    symlink("/usr/bin", folder("bin")).unwrap();
    assert!(!starts(&folder("links")));
    assert!(!starts(&folder("bin")));
    // Whoever builds this has Apple's tools.
    assert!(can_be_started(
        git,
        OsStr::new("/usr/bin"),
        Path::new(FINDS_TOOLS)
    ));
}

#[test]
fn system_git_answers_for_a_real_repository() {
    let b = Bench::new();
    let git = Git {
        program: Path::new("git"),
        patience: LONG,
        worktree: &b.tree(),
    };
    assert!(git.answers());
}

/// Whatever it is started with, it goes by nothing else.
#[test]
fn git_gets_none_of_its_settings_from_whoever_started_the_server() {
    let git = Git {
        program: Path::new("git"),
        patience: LONG,
        worktree: Path::new("/a/tree"),
    };
    let command = git.command(By::Rules);
    let set = command.get_envs().filter(|(_, value)| value.is_some());
    let names: Vec<&str> = set.map(|(name, _)| name.to_str().unwrap()).collect();
    let expected = [
        "GIT_ALLOW_PROTOCOL",
        "GIT_CEILING_DIRECTORIES",
        "GIT_NO_LAZY_FETCH",
        "GIT_OPTIONAL_LOCKS",
        "GIT_TERMINAL_PROMPT",
    ];
    assert_eq!(names, expected);
    // A program in the worktree could pass for git if it were started from there.
    assert_eq!(command.get_current_dir(), None);
}

#[cfg(target_os = "macos")]
#[test]
fn asking_only_for_ignore_rules_also_checks_for_developer_tools() {
    let b = Bench::new();
    let absent = b.script("missing", "exit 1");
    let git = Git {
        program: Path::new(APPLES),
        worktree: &b.tree(),
        patience: LONG,
    };
    assert!(can_be_started(
        git.program,
        OsStr::new(""),
        Path::new(FINDS_TOOLS)
    ));
    assert_eq!(
        git.ask_with(By::Rules, b"./out/\0".to_vec(), None, &absent),
        Err(NoAnswer::Silent)
    );
}

#[test]
fn judging_only_asks_read_only_questions() {
    use Inspect::*;
    let here = &"a".repeat(40);
    let merged = &"b".repeat(40);
    let dir = Path::new("/copy");
    for what in [
        Version,
        Origin,
        Worktrees,
        GitDir,
        Stashes,
        Index,
        Commit(here),
        Ancestor { here, merged },
        Ahead { here, merged },
        Status {
            common: dir,
            private: dir,
            head: here,
        },
    ] {
        let args = what.args().unwrap();
        match what {
            Version
            | Origin
            | Worktrees
            | GitDir
            | Stashes
            | Index
            | Commit(_)
            | Ancestor { .. }
            | Ahead { .. }
            | Status { .. } => {}
        }
        for word in [
            "--force", "-f", "prune", "gc", "clean", "reset", "branch", "push", "remove",
        ] {
            assert!(!args.contains(&word), "{args:?}");
        }
    }
    assert!(
        Ancestor {
            here,
            merged: "--all"
        }
        .args()
        .is_none()
    );
}
