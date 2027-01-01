use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Arc, Mutex};

use nonlinear_core::GoingBack;
use nonlinear_server::{Desk, Opened, Told};
use nonlinear_wire::InboxKind;
use nonlinear_wire::{AiProgram, MacShows, SignInTo};
use tempfile::TempDir;

use super::{Front, Mac};
use crate::notices::notices_tests;
use crate::outside::Outside;
use crate::quit::{Answer, Question};
use crate::saved::is_marked;
use crate::words::words_tests::notice;

/// Writes down what would have been done.
#[derive(Default)]
struct Noted {
    did: Mutex<Vec<String>>,
    chosen: Option<PathBuf>,
    /// What the owner presses in a dialog of the Mac.
    answers: Mutex<Option<Answer>>,
    /// What Terminal was given.
    ran: Mutex<Vec<PathBuf>>,
}

impl Noted {
    fn note(&self, what: impl Into<String>) {
        self.did.lock().unwrap().push(what.into());
    }
}

impl Outside for Noted {
    fn open_link(&self, url: &str) -> Result<(), String> {
        self.note(format!("link {url}"));
        Ok(())
    }
    fn open_file(&self, path: &Path) -> Result<(), String> {
        self.note(format!("open {}", path.display()));
        Ok(())
    }
    fn show_in_finder(&self, path: &Path) -> Result<(), String> {
        self.note(format!("show {}", path.display()));
        Ok(())
    }
    fn show_inside(&self, folder: &Path) -> Result<(), String> {
        self.note(format!("inside {}", folder.display()));
        Ok(())
    }
    fn to_the_trash(&self, folder: &Path) -> Result<(), String> {
        self.note(format!("trash {}", folder.display()));
        Ok(())
    }
    fn open_notice_settings(&self) -> Result<(), String> {
        self.note("notice settings");
        Ok(())
    }
    fn run_in_terminal(&self, program: &Path) -> Result<(), String> {
        let mode = fs::metadata(program).unwrap().permissions().mode() & 0o777;
        let text = fs::read_to_string(program).unwrap();
        let name = program.file_name().unwrap().to_str().unwrap();
        self.note(format!("terminal {name} {mode:o}\n{text}"));
        self.ran.lock().unwrap().push(program.to_owned());
        Ok(())
    }
    fn choose_folder(&self, why: &str) -> Option<PathBuf> {
        self.note(format!("folder {why}"));
        self.chosen.clone()
    }
    fn choose_file(&self, why: &str) -> Option<PathBuf> {
        self.note(format!("file {why}"));
        self.chosen.clone()
    }
    fn choose_place(&self, name: &str) -> Option<PathBuf> {
        self.note(format!("place {name}"));
        self.chosen.clone()
    }
    fn at_login(&self, on: Option<bool>) -> Result<bool, String> {
        self.note(format!("login {on:?}"));
        Ok(on.unwrap_or(false))
    }
    fn ask(&self, _: &Question) -> Option<Answer> {
        None
    }
}

impl Front for Noted {
    fn quick(&self, _: nonlinear_wire::Quick) -> Result<nonlinear_wire::QuickReply, String> {
        unreachable!()
    }

    fn new_window(&self, address: &str) -> Result<(), String> {
        self.note(format!("window {address}"));
        Ok(())
    }
    fn waiting(&self, waiting: u32) {
        self.note(format!("waiting {waiting}"));
    }
    fn quit(&self) {
        self.note("quit");
    }
    fn asks(&self, question: Question) -> Option<Answer> {
        let buttons = [Some(question.first.as_str()), question.second];
        self.note(format!("asks {} {buttons:?}", question.text));
        *self.answers.lock().unwrap()
    }
    fn look_inside(&self, copy: Opened) -> Result<(), String> {
        self.note(format!("look inside {} {}", copy.port, copy.of));
        Ok(())
    }
    fn before_closing_practice(&self, _: u16) -> Result<(), String> {
        Ok(())
    }

    fn close_copy(&self, port: u16) {
        self.note(format!("close copy {port}"));
    }
    fn before_going_back(&self) -> Result<Vec<String>, String> {
        self.note("ask the pages");
        Ok(vec!["more-0".into()])
    }
    fn go_back(&self, ready: GoingBack, _: Vec<String>) -> Result<(), String> {
        self.note(format!("go back {}", ready.to));
        ready.give_up();
        Ok(())
    }
}

struct Bench {
    dir: TempDir,
    noted: Arc<Noted>,
    notices: notices_tests::Bench,
    mac: Mac,
}

fn bench(everyday: bool, chosen: Option<&str>) -> Bench {
    let dir = TempDir::new().unwrap();
    fs::create_dir(dir.path().join("data")).unwrap();
    let noted = Arc::new(Noted {
        chosen: chosen.map(|name| dir.path().join(name)),
        ..Noted::default()
    });
    let notices = notices_tests::bench();
    let mac = Mac {
        notices: Arc::clone(&notices.notices),
        outside: Arc::clone(&noted) as Arc<dyn Outside>,
        front: Arc::clone(&noted) as Arc<dyn Front>,
        everyday,
        data: dir.path().join("data"),
    };
    Bench {
        dir,
        noted,
        notices,
        mac,
    }
}

impl Bench {
    /// A copy of an attachment as the server hands it over.
    fn copy(&self, name: &str) -> PathBuf {
        let path = self.dir.path().join(name);
        fs::write(&path, "from somebody").unwrap();
        fs::set_permissions(&path, fs::Permissions::from_mode(0o400)).unwrap();
        path
    }

    fn did(&self) -> Vec<String> {
        self.noted.did.lock().unwrap().clone()
    }
}

/// The server has marked it by then, and looks later whether anybody changed it.
#[test]
fn a_file_to_open_or_show_is_handed_on_as_it_is() {
    let b = bench(false, None);
    let (open, show) = (b.copy("a.txt"), b.copy("b.command"));
    b.mac.open_file(&open).unwrap();
    b.mac.show_in_finder(&show).unwrap();
    assert_eq!(
        b.did(),
        [
            format!("open {}", open.display()),
            format!("show {}", show.display()),
        ]
    );
    assert!(!is_marked(&open).unwrap() && !is_marked(&show).unwrap());
}

#[test]
fn a_copy_is_saved_where_the_owner_says_and_is_marked_too() {
    let b = bench(false, Some("Report.command"));
    let from = b.copy("kept");
    let saved = b.mac.save_as("Report.command", &from).unwrap().unwrap();
    assert_eq!(saved, b.dir.path().join("Report.command"));
    assert_eq!(fs::read_to_string(&saved).unwrap(), "from somebody");
    assert!(is_marked(&saved).unwrap());
    assert_eq!(b.did(), ["place Report.command"]);
}

#[test]
fn a_dialog_that_is_closed_again_saves_nothing() {
    let b = bench(false, None);
    let from = b.copy("kept");
    assert_eq!(b.mac.save_as("a.txt", &from), Ok(None));
    assert_eq!(b.mac.pick_folder("Which folder?"), None);
    assert_eq!(b.did(), ["place a.txt", "folder Which folder?"]);
}

/// A file with the right name there would be the end of the database.
#[test]
fn nothing_is_saved_into_the_data_folder() {
    for place in [
        "data/nonlinear.db",
        "data/files/a.txt",
        "DATA/new.txt",
        "data Practice/nonlinear.db",
        "data Practice, unfinished/run.json",
    ] {
        let b = bench(false, Some(place));
        if place.starts_with("data Practice") {
            fs::create_dir(b.dir.path().join(place).parent().unwrap()).unwrap();
        }
        fs::create_dir(b.dir.path().join("data/files")).unwrap();
        fs::write(b.dir.path().join("data/nonlinear.db"), "work").unwrap();
        let from = b.copy("kept");
        let refused = b.mac.save_as("a.txt", &from).unwrap_err();
        assert!(refused.contains("Nonlinear’s data folder"), "{refused}");
        let db = fs::read_to_string(b.dir.path().join("data/nonlinear.db")).unwrap();
        assert_eq!(db, "work");
        assert_eq!(fs::read_dir(b.dir.path().join("data")).unwrap().count(), 2);
    }
}

/// Every way to sign in is one fixed file. There is no word of anybody in it.
#[test]
fn signing_in_runs_only_fixed_commands() {
    let ai = |program| SignInTo::Ai {
        program,
        account: None,
    };
    for (to, name, line) in [
        (ai(AiProgram::Claude), "Claude", "claude auth login"),
        (ai(AiProgram::Codex), "Codex", "codex login"),
        (ai(AiProgram::Antigravity), "Antigravity", "agy login"),
        (ai(AiProgram::Muse), "Muse", "muse login"),
        (SignInTo::GitHub, "GitHub", "gh auth login"),
    ] {
        let b = bench(true, None);
        b.mac.sign_in(to, None).unwrap();
        let did = b.did();
        let (first, text) = did[0].split_once('\n').unwrap();
        assert_eq!(first, format!("terminal Sign in to {name}.command 700"));
        // Agents may write into the Mac's temporary folder, and this is run outside of their sandbox.
        let ran = b.noted.ran.lock().unwrap()[0].clone();
        let closed = b.mac.data.join("scratch");
        assert!(ran.starts_with(closed), "{}", ran.display());
        assert!(
            text.starts_with(if to == SignInTo::GitHub {
                "#!/bin/sh\n"
            } else {
                "#!/bin/bash\n"
            }),
            "{text}"
        );
        assert_eq!(
            text.contains("\nexport ANTHROPIC_CONFIG_DIR=/var/empty\n"),
            to == ai(AiProgram::Claude)
        );
        if matches!(to, SignInTo::Ai { .. }) {
            assert_eq!(
                text.lines().nth(1).unwrap(),
                format!(
                    "unset {}",
                    nonlinear_wire::paid().collect::<Vec<_>>().join(" ")
                )
            );
        }
        let last = text.trim_end().lines().last().unwrap();
        assert_eq!(last, format!("exec {line}"));
        assert_eq!(did.len(), 1);
        // Only PATH and HOME are expanded, both inside one quoted assignment.
        let path = r#"export PATH="${PATH:-/usr/bin:/bin}:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin""#;
        assert!(text.contains(path), "{text}");
        assert!(!text.replacen(path, "", 1).contains(['`', '$']), "{text}");
    }
    // If nothing can be written there, it says so and runs nothing from elsewhere.
    let b = bench(true, None);
    fs::write(b.mac.data.join("scratch"), "in the way").unwrap();
    let why = b.mac.sign_in(SignInTo::GitHub, None).unwrap_err();
    assert!(why.contains("data folder") && b.did().is_empty(), "{why}");
}

#[test]
fn a_terminal_sign_in_holds_the_folder_and_never_recreates_it() {
    let dir = TempDir::new().unwrap();
    let folder = dir.path().join("account");
    fs::create_dir(&folder).unwrap();
    let to = SignInTo::Ai {
        program: AiProgram::Codex,
        account: Some(1),
    };
    let words = r#"#!/bin/sh
echo started
/usr/bin/lockf -kns -t 0 "$CODEX_HOME" /usr/bin/true || echo held"#;
    let script = super::in_its_folder(to, words, &folder).unwrap();
    let run = || {
        Command::new("/bin/sh")
            .env_clear()
            .args(["-c", &script])
            .output()
            .unwrap()
    };
    assert_eq!(run().stdout, b"started\nheld\n");
    let removal = fs::File::open(&folder).unwrap();
    removal.try_lock().unwrap();
    assert!(!run().status.success());
    fs::rename(&folder, dir.path().join("elsewhere")).unwrap();
    assert!(!run().status.success());
    assert!(!folder.exists());
}

#[test]
fn a_second_account_signs_in_in_its_own_folder() {
    let folder = Path::new("/a home/it's $(id)/claude-1");
    let to = |program| SignInTo::Ai {
        program,
        account: Some(1),
    };
    for (program, variable, unset, line) in [
        (
            AiProgram::Claude,
            "CLAUDE_CONFIG_DIR",
            "unset CLAUDE_CODE_OAUTH_TOKEN CLAUDE_CODE_OAUTH_REFRESH_TOKEN",
            "claude auth login",
        ),
        (
            AiProgram::Codex,
            "CODEX_HOME",
            "unset CODEX_ACCESS_TOKEN",
            "codex login",
        ),
        (
            AiProgram::Kimi,
            "KIMI_CODE_HOME",
            "unset KIMI_CODE_OAUTH_HOST KIMI_OAUTH_HOST",
            "kimi login",
        ),
        (
            AiProgram::Grok,
            "GROK_HOME",
            "unset GROK_AUTH GROK_AUTH_PATH GROK_AUTH_PROVIDER_COMMAND",
            "grok login",
        ),
    ] {
        let b = bench(true, None);
        b.mac.sign_in(to(program), Some(folder)).unwrap();
        let did = b.did();
        let (_, text) = did[0].split_once('\n').unwrap();
        let lines: Vec<&str> = text.trim_end().lines().collect();
        assert_eq!(lines[0], "#!/bin/bash");
        // A shell takes all of it for one word.
        let export = format!(r"export {variable}='/a home/it'\''s $(id)/claude-1'");
        assert_eq!(lines[1], export);
        // A token of the owner's shell would sign in to the account that it is from.
        assert_eq!(lines[2], unset);
        let paid = nonlinear_wire::paid().collect::<Vec<_>>().join(" ");
        assert!(text.contains(&format!("\nunset {paid}\n")));
        assert_eq!(
            text.contains(&format!(
                "\nunset {paid}\nexport ANTHROPIC_CONFIG_DIR=/var/empty\n"
            )),
            program == AiProgram::Claude
        );
        assert!(text.contains(&format!("\nexec {line}\n")));
        // Whatever is in the path, the shell gives back the same. Only the first two lines
        // are run, and those start nothing.
        let said = Command::new("/bin/sh")
            .args(["-c", &format!("{}\nprintf %s \"${variable}\"", lines[1])])
            .output()
            .unwrap();
        assert_eq!(
            String::from_utf8(said.stdout).unwrap(),
            folder.to_str().unwrap()
        );
    }
    // The command runs inside a second shell while the folder is locked. A model
    // setting from Terminal must not send the sign-in to a different service.
    let dir = TempDir::new().unwrap();
    let b = bench(true, None);
    let bin = dir.path().join(".local/bin");
    fs::create_dir_all(&bin).unwrap();
    nonlinear_core::testing::stand_in(
        &bin.join("kimi"),
        r#"test "$1" = login && test -z "$KIMI_MODEL_SAMPLE" && echo signed-in"#,
    );
    b.mac
        .sign_in(to(AiProgram::Kimi), Some(dir.path()))
        .unwrap();
    let did = b.did();
    let (_, text) = did[0].split_once('\n').unwrap();
    let login = Command::new("/bin/bash")
        .env_clear()
        .env("HOME", dir.path())
        .env("PATH", "/usr/bin:/bin")
        .env("KIMI_MODEL_SAMPLE", "a-model")
        .args(["-c", text])
        .output()
        .unwrap();
    assert_eq!(login.stdout, b"signed-in\n");
    // Google keeps one sign-in for the whole Mac.
    let b = bench(true, None);
    for to in [to(AiProgram::Antigravity), SignInTo::GitHub] {
        assert!(
            b.mac
                .sign_in(to, Some(folder))
                .unwrap_err()
                .contains("only one")
        );
    }
    assert!(b.did().is_empty());
}

/// A copy for tests would start each day, on a folder that may be gone.
#[test]
fn only_the_everyday_app_starts_at_login() {
    let everyday = bench(true, None);
    assert_eq!(everyday.mac.at_login(None), Ok(false));
    assert_eq!(everyday.mac.at_login(Some(true)), Ok(true));
    assert_eq!(everyday.did(), ["login None", "login Some(true)"]);
    let test = bench(false, None);
    assert_eq!(test.mac.at_login(None), Ok(false));
    assert!(test.mac.at_login(Some(true)).unwrap_err().contains("test"));
    assert!(test.mac.non_link(false).is_err());
    assert!(test.mac.non_link(true).is_err());
    assert!(test.did().is_empty());
}

#[test]
fn only_the_button_that_says_yes_is_a_yes() {
    let b = bench(true, Some("chosen"));
    for (answer, yes) in [
        (None, false),
        (Some(Answer::First), false),
        (Some(Answer::Second), true),
    ] {
        *b.noted.answers.lock().unwrap() = answer;
        assert_eq!(b.mac.yes("It opens something.", "Allow"), yes);
    }
    // Return presses the first one.
    let asked = r#"asks It opens something. [Some("Cancel"), Some("Allow")]"#;
    assert_eq!(b.did(), [asked, asked, asked]);
    let test = bench(false, None);
    assert!(!test.mac.yes("It opens something.", "Allow"));
    assert!(test.did()[0].contains("a test copy of Nonlinear"));
}

#[test]
fn a_file_is_chosen_in_the_macs_own_window() {
    let b = bench(true, Some("chosen"));
    let chosen = b.mac.pick_file("Which file?").unwrap();
    assert_eq!(chosen, b.dir.path().join("chosen"));
    assert_eq!(bench(true, None).mac.pick_file("Which file?"), None);
    assert_eq!(b.did(), ["file Which file?"]);
}

#[test]
fn what_belongs_to_the_app_goes_to_the_app() {
    let b = bench(false, Some("chosen"));
    b.mac.new_window("/issues/TST-1").unwrap();
    b.mac.badge(3);
    b.mac.quit();
    assert_eq!(b.mac.before_going_back().unwrap(), ["more-0"]);
    b.mac.open_link("https://example.com/").unwrap();
    let chosen = b.mac.pick_folder("Which one?").unwrap();
    assert_eq!(chosen, b.dir.path().join("chosen"));
    let did = b.did();
    let (all, last) = did.split_at(5);
    assert_eq!(
        all,
        [
            "window /issues/TST-1",
            "waiting 3",
            "quit",
            "ask the pages",
            "link https://example.com/"
        ]
    );
    assert_eq!(last, ["folder Which one?"]);
}

#[test]
fn what_is_about_notices_goes_to_the_mac() {
    let b = bench(false, None);
    let one = notice(3, InboxKind::Asked);
    assert_eq!(b.mac.mac_shows(), Ok(MacShows::Allowed));
    assert_eq!(b.mac.tell(&one), Ok(Told::Shown));
    assert_eq!(b.mac.notices_there(), [3]);
    b.mac.notices_over(&[3]);
    assert!(b.mac.notices_there().is_empty());
    assert_eq!(b.mac.ask_for_notices(), Ok(MacShows::Allowed));
    b.mac.open_notice_settings().unwrap();
    assert_eq!(*b.notices.settings.0.lock().unwrap(), 1);
    // Each error is a sentence for the owner, with what the Mac said at its end.
    *b.notices.mac.says.lock().unwrap() = Err("it hangs".into());
    for why in [
        b.mac.mac_shows().unwrap_err(),
        b.mac.ask_for_notices().unwrap_err(),
        b.mac.tell(&one).unwrap_err(),
    ] {
        assert!(why.starts_with("Your Mac couldn’t"), "{why}");
        assert!(why.ends_with("Details: it hangs"), "{why}");
    }
}

#[test]
fn a_window_on_a_copy_of_a_backup_is_the_apps_to_open_and_to_close() {
    let b = bench(true, None);
    let copy = Opened {
        practice: false,
        port: 4321,
        key: "nlw_the-key-of-that-window".into(),
        of: 5,
        closed: Arc::new(|| ()),
    };
    b.mac.look_inside(copy).unwrap();
    b.mac.close_copy(4321);
    // The key goes to the window and nowhere else.
    assert_eq!(b.did(), ["look inside 4321 5", "close copy 4321"]);
}
