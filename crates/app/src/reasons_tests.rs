use std::fs::{self, File, Permissions};
use std::io::{BufRead, BufReader, Write};
use std::os::unix::fs::{FileExt, PermissionsExt, symlink};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::Arc;
use std::sync::mpsc;
use std::thread;
use std::time::Duration;

use nonlinear_core::Lacking::{Empty, Missing};
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{
    CantUse, Clock, CoreError, Home, Odd, Remains, SystemClock, from_when, what_remains,
};
use nonlinear_server::{Desk, Log, StandIn};
use tempfile::TempDir;

use super::{
    Place, When, after_a_refusal, after_it_ran, before_beginning_anew, gone, not_for_tests,
    still_finishing, why, wrongly_started,
};
use crate::given::{Data, Given, Wrong};
use crate::problem::{Problem, WayOut};
use crate::running::{Hold, begin};
use crate::start::{Gone, Start, look};

const DATABASE: &str = "nonlinear.db";
const LOG: &str = "nonlinear.db-wal";
const LONG: Duration = Duration::from_secs(30);

/// A Nonlinear with some work in it, a file and a backup.
fn at_work() -> Bench {
    let bench = Bench::new();
    bench.issue("one");
    bench
        .store
        .save_blob(&owner_ctx(), &mut "some".as_bytes())
        .unwrap();
    bench.store.back_up().unwrap();
    // The backup has this one in no way.
    bench.issue("two");
    bench
}

/// Its folder as a hard stop leaves it, with everything in the log that isn't in the database yet.
fn cut_off() -> (TempDir, PathBuf) {
    let bench = at_work();
    let (dir, folder) = place();
    copy(bench.dir.path(), &folder);
    fs::write(folder.join(nonlinear_wire::SERVER_FILE), "{}").unwrap();
    assert!(fs::metadata(folder.join(LOG)).unwrap().len() > 0);
    (dir, folder)
}

/// The same after it stopped in order.
fn stopped() -> (TempDir, PathBuf) {
    let Bench { store, dir: of, .. } = at_work();
    drop(store);
    let (dir, folder) = place();
    copy(of.path(), &folder);
    assert!(!folder.join(LOG).exists());
    (dir, folder)
}

fn place() -> (TempDir, PathBuf) {
    let dir = TempDir::new().unwrap();
    let folder = dir.path().join("data");
    (dir, folder)
}

fn copy(from: &Path, to: &Path) {
    fs::create_dir_all(to).unwrap();
    for entry in fs::read_dir(from).unwrap().flatten() {
        let to = to.join(entry.file_name());
        if entry.file_type().unwrap().is_dir() {
            copy(&entry.path(), &to);
        } else {
            fs::copy(entry.path(), to).unwrap();
        }
    }
}

fn at<'a>(folder: &'a Path, remains: &'a Remains) -> Place<'a> {
    let is_there = folder.is_dir();
    Place {
        folder,
        is_there,
        where_it_was: folder.parent().filter(|above| !is_there && above.is_dir()),
        remains,
        is_everyday: true,
        now: SystemClock.now(),
        clock_time: |_| "2:10 PM".into(),
    }
}

/// Starts the real server there as the app does it, and gives back what the owner reads then. Every
/// refusal comes from the core itself, so if one of its reasons changes, this notices it.
fn refused(folder: &Path) -> (CoreError, Problem) {
    // The app leaves this one to the core, or a page of its own would come before.
    let start = look(folder, true, false);
    assert!(
        matches!(start, Start::Go | Start::LetTheCoreSay),
        "{start:?}"
    );
    let given = Given {
        data: Data::Test(folder.to_owned()),
        port: Some(0),
    };
    let desk = |_: &Path| -> Arc<dyn Desk> { Arc::new(StandIn::default()) };
    let held = Hold::default().take(LONG).unwrap();
    let begun = begin(&given, held, false, desk, Log::new(|_| ()), |_| ());
    let error = begun.err().expect("a refusal");
    let remains = what_remains(folder);
    let problem = why(&error, &at(folder, &remains), When::AtTheStart);
    (error, problem)
}

/// What every page keeps to, whatever it is about.
#[track_caller]
fn holds(problem: &Problem) {
    let all = problem.all_words();
    // Somebody who never saw a Terminal reads this.
    for word in ["NONLINEAR_", "nonlinear-server", "$ ", "cargo", "`"] {
        assert!(!all.contains(word), "{word}: {all}");
    }
    // The way to an empty one is never a large button, and never the one that has the focus.
    assert!(!problem.ways_out.contains(&WayOut::BeginAnew), "{all}");
    assert!(!problem.ways_out.is_empty(), "{all}");
    // Nothing is ever deleted, and what is moved out is kept.
    for word in ["delete", "Delete", "remove", "empty the Trash"] {
        assert!(!all.contains(word), "{word}: {all}");
    }
    if all.contains(" out of ") {
        assert!(all.contains("keep"), "{all}");
    }
    // As the app writes it everywhere.
    assert!(
        !all.contains('\'') && !all.contains('"') && !all.contains('—'),
        "{all}"
    );
    assert!(!all.contains("  "), "{all}");
    let ends = [&problem.words].into_iter().chain(&problem.steps);
    for text in ends {
        assert!(text.ends_with('.'), "{text}");
    }
}

#[track_caller]
fn says(problem: &Problem, words: &[&str]) {
    let all = problem.all_words();
    for word in words {
        assert!(all.contains(word), "{word}: {all}");
    }
}

fn is(error: &CoreError, expected: &CantUse) -> bool {
    matches!(error, CoreError::CantUse { why, .. } if why == expected)
}

/// The program for databases that comes with every Mac. It reads no settings of the owner's.
fn sqlite(folder: &Path) -> Command {
    let mut sqlite = Command::new("/usr/bin/sqlite3");
    sqlite
        .env_clear()
        .env("HOME", folder)
        .arg(folder.join(DATABASE));
    sqlite
}

/// Another program that has the database open until this is dropped.
struct Other {
    child: Child,
    to: Option<ChildStdin>,
}

impl Other {
    fn on(folder: &Path) -> Other {
        let mut child = sqlite(folder)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        let mut to = child.stdin.take().unwrap();
        let from = child.stdout.take().unwrap();
        to.write_all(b"SELECT count(*) FROM issues;\n").unwrap();
        let (say, said) = mpsc::channel();
        thread::spawn(move || {
            let mut line = String::new();
            let read = BufReader::new(from).read_line(&mut line);
            let _ = say.send(read.map(|_| line));
        });
        let other = Other {
            child,
            to: Some(to),
        };
        // If it doesn't answer, it ends with this.
        assert!(said.recv_timeout(LONG).unwrap().is_ok());
        other
    }
}

impl Drop for Other {
    fn drop(&mut self) {
        drop(self.to.take());
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

#[test]
fn another_nonlinear_has_it_open() {
    let (_dir, folder) = stopped();
    let _other = Home::open(&folder).unwrap();
    let (error, problem) = refused(&folder);
    assert!(is(&error, &CantUse::AlreadyOpen), "{error:?}");
    assert_eq!(problem.title, "Nonlinear is already open");
    holds(&problem);
    // Nobody finds anything there that could be mended.
    assert_eq!(problem.ways_out, [WayOut::TryAgain, WayOut::Quit]);
    // For a copy for tests it can really be a program in a Terminal.
    let remains = Remains::default();
    let copy = Place {
        is_everyday: false,
        ..at(&folder, &remains)
    };
    says(
        &why(&error, &copy, When::AtTheStart),
        &["nonlinear-server", "Control-C"],
    );
}

#[test]
fn something_else_has_the_name_of_a_file() {
    let odd = |make: &dyn Fn(&Path, &Path)| {
        let (dir, folder) = stopped();
        make(&folder.join(DATABASE), dir.path());
        let (error, problem) = refused(&folder);
        assert_eq!(problem.title, "Nonlinear can’t start");
        says(
            &problem,
            &["nonlinear.db in Nonlinear’s folder", "changed nothing"],
        );
        assert!(problem.offers(WayOut::ShowFolder));
        holds(&problem);
        let CoreError::CantUse {
            why: CantUse::OddFile { name, is },
            ..
        } = error
        else {
            panic!("{error:?}")
        };
        assert_eq!(name, DATABASE);
        (is, problem)
    };
    let (is, problem) = odd(&|database, dir| {
        fs::rename(database, dir.join("moved")).unwrap();
        symlink(dir.join("moved"), database).unwrap();
    });
    assert_eq!(is, Odd::Link);
    says(&problem, &["is a link"]);
    let (is, problem) = odd(&|database, dir| {
        fs::rename(database, dir.join("moved")).unwrap();
        fs::create_dir(database).unwrap();
    });
    assert_eq!(is, Odd::NoFile);
    says(&problem, &["isn’t a file"]);
    let (is, problem) = odd(&|database, dir| {
        fs::hard_link(database, dir.join("second")).unwrap();
    });
    assert_eq!(is, Odd::SecondName);
    says(
        &problem,
        &["same file as one in another place", "Duplicate"],
    );
}

/// The newest work is in the log, and the database that it belongs to is away.
#[test]
fn the_database_is_gone_and_its_log_isnt() {
    for lacking in [Missing, Empty] {
        let (_dir, folder) = cut_off();
        fs::remove_file(folder.join(DATABASE)).unwrap();
        if lacking == Empty {
            File::create(folder.join(DATABASE)).unwrap();
        }
        let log = fs::read(folder.join(LOG)).unwrap();
        let (error, problem) = refused(&folder);
        assert!(is(&error, &CantUse::NoDatabase(lacking)), "{error:?}");
        assert_eq!(problem.title, "Your issues aren’t where they were");
        says(
            &problem,
            &[
                "has 1 file and 1 backup, but",
                "still has some of your newest work",
                "Only if it is gone for good, move ",
                "Then try again.",
                "changed nothing",
                "put it back and try again",
                // Only the old one is moved out, and what is in the log with it.
                "nonlinear.db-wal out of Nonlinear’s folder, and keep them. Then copy",
            ],
        );
        // Nobody can begin anew from here.
        assert!(!problem.offers(WayOut::BeginAnew));
        holds(&problem);
        assert!(fs::read(folder.join(LOG)).unwrap() == log);
    }
}

#[test]
fn the_log_is_gone_and_had_the_newest_work() {
    for lacking in [Missing, Empty] {
        let (_dir, folder) = cut_off();
        fs::remove_file(folder.join(LOG)).unwrap();
        if lacking == Empty {
            File::create(folder.join(LOG)).unwrap();
        }
        let (error, problem) = refused(&folder);
        assert!(is(&error, &CantUse::NoLog(lacking)), "{error:?}");
        assert_eq!(problem.title, "Some of your newest work is missing");
        says(
            &problem,
            &[
                "If nonlinear.db is still the one that you had, put nonlinear.db-wal back",
                // Beside a backup it would be the log of another database.
                "If you have put a backup or another nonlinear.db there, leave nonlinear.db-wal out",
                "Move nonlinear.db-shm out",
            ],
        );
        holds(&problem);
    }
}

#[test]
fn another_program_goes_by_a_log_that_is_gone() {
    let (_dir, folder) = cut_off();
    // It puts everything into the database, so nothing is missing, and it has it open all the same.
    let other = Other::on(&folder);
    let mut fold = sqlite(&folder);
    let fold = fold.arg("PRAGMA wal_checkpoint(PASSIVE)");
    assert!(fold.output().unwrap().status.success());
    fs::remove_file(folder.join(LOG)).unwrap();
    let (error, problem) = refused(&folder);
    drop(other);
    assert!(is(&error, &CantUse::OpenElsewhere), "{error:?}");
    assert_eq!(problem.title, "Another program has your database open");
    holds(&problem);
}

/// It overwrites some of what is in the middle of the file.
fn damage(folder: &Path) {
    let file = File::options()
        .write(true)
        .open(folder.join(DATABASE))
        .unwrap();
    let long = file.metadata().unwrap().len();
    for page in 1..long / 4096 {
        file.write_all_at(&[0x5a; 512], page * 4096).unwrap();
    }
}

#[test]
fn the_database_is_damaged() {
    // Noticed by the look before a start, and by the start itself if there was no reason to look.
    for with_a_log in [true, false] {
        let (_dir, folder) = if with_a_log { cut_off() } else { stopped() };
        damage(&folder);
        if !with_a_log {
            let file = File::options()
                .write(true)
                .open(folder.join(DATABASE))
                .unwrap();
            file.write_all_at(&[0x5a; 100], 0).unwrap();
        }
        let (error, problem) = refused(&folder);
        assert!(error.is_damage(), "{error:?}");
        assert_eq!(is(&error, &CantUse::Damaged), with_a_log);
        assert_eq!(problem.title, "The database with your issues is damaged");
        let name = fs::read_dir(folder.join("backups"))
            .unwrap()
            .next()
            .unwrap()
            .unwrap();
        says(
            &problem,
            &[
                "put back what was there",
                "The newest backup is from ",
                "If you didn’t, or if that file is gone for good, move nonlinear.db",
                " out of Nonlinear’s folder, and keep ",
                ". Then copy nonlinear.db from the newest backup",
                name.file_name().to_str().unwrap(),
            ],
        );
        // It says so only where that is sure.
        assert_eq!(problem.words.contains("changed nothing"), with_a_log);
        holds(&problem);
        if !with_a_log {
            let remains = what_remains(&folder);
            let warned = why(
                &error.with_missing_log(),
                &at(&folder, &remains),
                When::AtTheStart,
            );
            assert_eq!(warned.title, problem.title);
            assert!(warned.words.contains("Your latest changes may be missing"));
            assert_eq!(warned.steps, problem.steps);
        }
    }
}

/// What is left of the old database would take the new one for its own.
#[test]
fn whatever_belongs_to_the_old_database_is_moved_out_by_its_name() {
    let (_dir, folder) = cut_off();
    let page = || {
        let Start::Gone(what) = look(&folder, true, false) else {
            panic!("it would have begun")
        };
        let remains = what_remains(&folder);
        let problem = gone(&what, &at(&folder, &remains), When::AtTheStart);
        holds(&problem);
        problem.all_words()
    };
    for name in [DATABASE, LOG] {
        fs::remove_file(folder.join(name)).unwrap();
    }
    let all = page();
    let first = "If it is gone for good, move nonlinear.db-shm out of Nonlinear’s folder, and keep \
                 it. Then copy nonlinear.db from the newest backup";
    assert!(all.contains(first), "{all}");
    File::create(folder.join(LOG)).unwrap();
    assert!(page().contains("move nonlinear.db-shm and nonlinear.db-wal out of Nonlinear’s"));
    File::create(folder.join(DATABASE)).unwrap();
    assert!(page().contains("move nonlinear.db, nonlinear.db-shm and nonlinear.db-wal out"));
    // Nobody is sent to look for a file that isn't there.
    for entry in fs::read_dir(&folder).unwrap() {
        let path = entry.unwrap().path();
        if path.is_file() {
            fs::remove_file(path).unwrap();
        }
    }
    let all = page();
    assert!(
        all.contains("gone for good, copy nonlinear.db from"),
        "{all}"
    );
}

/// The database that comes back needs its attached files, and they may be gone from their own place.
#[test]
fn whoever_goes_back_to_a_backup_is_told_where_the_attached_files_are() {
    let folder = Path::new("/data");
    let page = |remains: &Remains| {
        let what = Gone::Database(Missing, remains.clone());
        let page = gone(&what, &at(folder, remains), When::AtTheStart);
        holds(&page);
        page.all_words()
    };
    let bench = at_work();
    let backup = what_remains(bench.dir.path()).newest_backup;
    let all_there = Remains {
        backups: 1,
        newest_backup: backup,
        files: 3,
        something_is_called_files: true,
        is_something: true,
        ..Remains::default()
    };
    assert!(!page(&all_there).contains("“files”"));
    let gone_too = Remains {
        files: 0,
        something_is_called_files: false,
        only_in_backups: 3,
        ..all_there.clone()
    };
    let copy = "Copy the folder “files” from “backups” into Nonlinear’s folder too";
    assert!(page(&gone_too).contains(copy), "{}", page(&gone_too));
    // The Finder would replace the one that is there, with everything in it.
    let out = "attached files are only in “backups” now. So move “files” out of Nonlinear’s folder \
               too, keep it";
    let into = ", and copy the folder “files” from “backups” into its place.";
    let newer = " (what you attached after that backup is only in there)";
    for (files, begins, why) in [(2, "Some of your ", newer), (0, " Your ", "")] {
        let some = Remains {
            files,
            only_in_backups: 1,
            ..all_there.clone()
        };
        let all = page(&some);
        assert!(all.contains(&format!("{begins}{out}{why}{into}")), "{all}");
    }
    // The same for whoever goes back to something else.
    for explained in [true, false] {
        let copies = Remains {
            has_a_copy: true,
            is_explained: explained,
            ..gone_too.clone()
        };
        assert!(page(&copies).contains(copy), "{}", page(&copies));
    }
    // But any of those can be newer than every backup, and so can the files that are there. No page
    // takes those away.
    let missing =
        "If an attached file is missing once Nonlinear runs again, “backups” may have it. ";
    let text = "READ ME.txt says what to do then.";
    let stay = "Leave the folder “files” where it is all the same: it may have newer ones.";
    let some = Remains {
        files: 2,
        only_in_backups: 1,
        ..all_there.clone()
    };
    assert!(!page(&some).contains(missing));
    let explained = Remains {
        has_a_copy: true,
        is_explained: true,
        ..some.clone()
    };
    let without_a_backup = Remains {
        newest_backup: None,
        ..some.clone()
    };
    let only_a_copy = Remains {
        has_a_copy: true,
        ..without_a_backup.clone()
    };
    let from_an_upgrade = Remains {
        before_upgrade: Some("before-upgrade-1.db".into()),
        ..without_a_backup.clone()
    };
    for (remains, then) in [
        (&explained, text),
        (&only_a_copy, stay),
        (&from_an_upgrade, stay),
    ] {
        let damaged = CantUse::Damaged.because(String::new());
        let beside = CantUse::NoDatabase(Missing).because(String::new());
        let at = at(folder, remains);
        let mut all = vec![page(remains)];
        all.extend([damaged, beside].map(|reason| {
            let page = why(&reason, &at, When::AtTheStart);
            holds(&page);
            page.all_words()
        }));
        for all in all {
            assert!(!all.contains("into its place"), "{all}");
            let (_, for_good) = all.split_once("gone for good").unwrap();
            let (_, after) = for_good.split_once("ry again").unwrap();
            assert!(after.contains(&format!("{missing}{then}")), "{all}");
        }
        // Nobody has to look for a file if all are there.
        let all_there = Remains {
            only_in_backups: 0,
            ..remains.clone()
        };
        assert!(!page(&all_there).contains("attached file"));
    }

    // From here nobody can see what is in a second folder.
    let second = "Look inside for a folder with a name starting with “nonlinear-backup-”";
    let without_backups = Remains {
        backups: 0,
        newest_backup: None,
        ..all_there.clone()
    };
    let all = page(&without_backups);
    assert!(all.contains(second), "{all}");
    // That can only be seen once it runs again. So it comes after "try again".
    let later = "If an attached file is missing once Nonlinear runs again, quit it, move the \
                 folder “files” out of its folder, keep it (what you attached after that backup is \
                 only in there), and copy the one from the second folder into its place.";
    let second_line = all.lines().find(|line| line.contains(second)).unwrap();
    let (_, after) = second_line.split_once("Then try again").unwrap();
    assert!(after.contains(later), "{second_line}");
    let damaged = CantUse::Damaged.because(String::new());
    let gone = CantUse::NoDatabase(Missing).because(String::new());
    for reason in [damaged, gone] {
        let page = why(&reason, &at(folder, &without_backups), When::AtTheStart);
        assert!(!page.steps.iter().any(|step| step.contains(later)));
        let all = page.all_words();
        assert_eq!(all.matches(later).count(), 1, "{all}");
        let (_, after) = all.rsplit_once("ry again").unwrap();
        assert!(after.contains(later), "{all}");
        holds(&page);
    }
    let empty = Remains {
        files: 0,
        ..without_backups.clone()
    };
    let all = page(&empty);
    let first = "First move “files” out of Nonlinear’s folder, and keep it. Then copy \
                 nonlinear.db from the newest backup in there into Nonlinear’s folder, and the \
                 folder “files” too, if there is one";
    assert!(all.contains(first), "{all}");
    // Nobody knows what is in a folder that can't be read, so it isn't called empty.
    let closed = Remains {
        cant_look_into_files: true,
        ..empty.clone()
    };
    let all = page(&closed);
    assert!(!all.contains("your attached files are in it"), "{all}");
    assert!(all.contains(later), "{all}");
    let with_a_backup = Remains {
        newest_backup: all_there.newest_backup.clone(),
        ..closed
    };
    assert!(!page(&with_a_backup).contains("“files”"));
    // And if the database is damaged, and nothing is there to go back to.
    let damaged = CantUse::Damaged.because(String::new());
    let nothing = Remains::default();
    let all = why(&damaged, &at(folder, &nothing), When::AtTheStart).all_words();
    for words in [second, "and the folder “files” too, if there is one"] {
        assert!(all.contains(words), "{words}: {all}");
    }
}

/// No page points to something that isn't there.
#[test]
fn whoever_has_no_database_is_sent_to_what_there_is() {
    let damaged = CantUse::Damaged.because(String::new());
    let folder = Path::new("/data");
    let page = |remains: &Remains| {
        let page = why(&damaged, &at(folder, remains), When::AtTheStart);
        holds(&page);
        page.all_words()
    };
    let bench = at_work();
    let with_backup = what_remains(bench.dir.path());
    let all = page(&with_backup);
    assert!(
        all.contains("in “backups”") && !all.contains("before-start"),
        "{all}"
    );
    let mut with_a_copy = with_backup.clone();
    (with_a_copy.has_a_copy, with_a_copy.is_explained) = (true, true);
    let all = page(&with_a_copy);
    assert!(all.contains("READ ME.txt in “before-start”"), "{all}");
    assert!(all.contains("created last"), "{all}");
    let only_a_copy = Remains {
        has_a_copy: true,
        ..Remains::default()
    };
    let all = page(&only_a_copy);
    assert!(!all.contains("READ ME") && !all.contains("backup"), "{all}");
    assert!(all.contains("newest folder in “before-start”"), "{all}");
    // A whole database, and older than any backup. So it is named only if there is none.
    let before_upgrade = Some("before-upgrade-3-2.db".to_owned());
    let mut also = with_backup.clone();
    also.before_upgrade = before_upgrade.clone();
    assert!(!page(&also).contains("before-upgrade"));
    let only_from_an_upgrade = Remains {
        before_upgrade,
        ..Remains::default()
    };
    let all = page(&only_from_an_upgrade);
    for word in [
        "“before-upgrade-3-2.db”",
        "before Nonlinear was updated",
        "nonlinear.db",
    ] {
        assert!(all.contains(word), "{word}: {all}");
    }
    let all = page(&Remains::default());
    assert!(all.contains("Keep every file in its folder"), "{all}");
    assert!(
        !all.contains("READ ME") && !all.contains("before-start"),
        "{all}"
    );
}

#[test]
fn a_newer_version_saved_it() {
    let (_dir, folder) = stopped();
    let mut newer = sqlite(&folder);
    let newer = newer.arg("PRAGMA user_version = 9999");
    assert!(newer.output().unwrap().status.success());
    let (error, problem) = refused(&folder);
    assert!(is(&error, &CantUse::Newer), "{error:?}");
    assert_eq!(
        problem.title,
        "Your issues require a newer version of Nonlinear"
    );
    // This version can try as often as it likes.
    assert_eq!(problem.ways_out, [WayOut::Quit]);
    assert!(!problem.offers(WayOut::TryAgain));
    holds(&problem);
}

/// Its number is right, and it isn't built as this version builds it. The release build opens the
/// everyday folder, so nothing is ever saved in one from an early build.
#[test]
fn a_database_of_another_shape_is_left_alone() {
    let (_dir, folder) = stopped();
    let mut other = sqlite(&folder);
    let other = other.arg("ALTER TABLE issues ADD COLUMN more TEXT");
    assert!(other.output().unwrap().status.success());
    let (error, problem) = refused(&folder);
    assert!(is(&error, &CantUse::OtherShape), "{error:?}");
    says(&problem, &["format doesn’t match", "has changed nothing"]);
    assert!(problem.offers(WayOut::TryAgain));
    holds(&problem);
}

/// It is a database, in order, and nothing of the owner's was ever in it. As when some program made
/// one in the place of theirs. A new Nonlinear would begin inside of that one, and beside the old
/// backups. So nobody can begin anew before it is moved out.
#[test]
fn an_empty_database_is_in_the_place_of_theirs() {
    let (_dir, folder) = stopped();
    fs::remove_file(folder.join(DATABASE)).unwrap();
    let made = sqlite(&folder).arg("CREATE TABLE notes(text)").output();
    assert!(made.unwrap().status.success());
    let before = fs::read(folder.join(DATABASE)).unwrap();
    let (error, problem) = refused(&folder);
    assert!(is(&error, &CantUse::NothingThere), "{error:?}");
    assert_eq!(problem.title, "Your issues aren’t where they were");
    says(
        &problem,
        &[
            "has 1 file and 1 backup, but the database with your issues is empty",
            "move nonlinear.db out of Nonlinear’s folder, and keep it. Then copy nonlinear.db from \
             the newest backup",
            "First move everything out of that folder, and keep it. Then try again.",
            // It may be something of another program's, with something in it.
            "Another nonlinear.db is in that location. Move it out first and keep it",
        ],
    );
    let nothing_left = Remains::default();
    let alone = why(&error, &at(&folder, &nothing_left), When::AtTheStart);
    for problem in [&problem, &alone] {
        assert!(!problem.offers(WayOut::BeginAnew));
        assert!(problem.offers(WayOut::TryAgain));
        holds(problem);
    }
    assert!(fs::read(folder.join(DATABASE)).unwrap() == before);
}

#[test]
fn an_update_without_room_says_how_much_and_keeps_the_warning() {
    let remains = Remains::default();
    for missing_log in [true, false] {
        let reason = CantUse::UpgradeSpace {
            needed: "200 MB".into(),
            missing_log,
        };
        let problem = why(
            &reason.because(String::new()),
            &at(Path::new("/data"), &remains),
            When::AtTheStart,
        );
        says(&problem, &["200 MB", "Free up space", "Try again"]);
        assert_eq!(
            problem
                .all_words()
                .contains("latest changes may be missing"),
            missing_log
        );
        holds(&problem);
    }
}

/// The ones that a test can't cause, or that come from a server that runs. `tests/tries.rs` has the
/// real ones of those.
#[test]
fn every_other_reason_has_words_of_its_own() {
    let remains = Remains::default();
    let folder = Path::new("/data");
    let mut titles = Vec::new();
    for (reason, words) in [
        (CantUse::UnsafeDisk, "network drives"),
        (
            CantUse::LeadsNowhere("/else/where".into()),
            "\n/else/where\n",
        ),
        (CantUse::FolderMoved, "moved or replaced while"),
        (
            CantUse::LogMoved { all_is_saved: true },
            "saved everything into the database",
        ),
        (
            CantUse::LogMoved {
                all_is_saved: false,
            },
            "Put the old file back",
        ),
    ] {
        for when in [When::AtTheStart, When::WhileItRan] {
            let because = reason.clone().because("the core’s own words".into());
            let problem = why(&because, &at(folder, &remains), when);
            says(&problem, &[words]);
            assert!(!problem.all_words().contains("the core’s own words"));
            assert_eq!(problem.ways_out[0], WayOut::TryAgain);
            holds(&problem);
            titles.push((problem.title, when));
        }
    }
    let expected = |when| match when {
        When::AtTheStart => "Nonlinear can’t start",
        When::WhileItRan => "Nonlinear has stopped",
    };
    assert!(titles.iter().all(|(title, when)| *title == expected(*when)));
    // It has stopped already, so nobody has to quit it first.
    let moved = CantUse::FolderMoved.because(String::new());
    let moved = why(&moved, &at(folder, &remains), When::WhileItRan);
    says(&moved, &["Next time, quit Nonlinear before"]);
    // The step names the button that leads there, whichever of the two the page has.
    let (dir, there) = place();
    fs::create_dir(&there).unwrap();
    let moved = CantUse::FolderMoved.because(String::new());
    for (folder, button) in [
        (&there, "press “Show folder in Finder”, and put back"),
        (
            &dir.path().join("away"),
            "press “Show previous location in Finder”, and move it into the folder that opens. Its \
             name has to be “away”",
        ),
    ] {
        let page = why(&moved, &at(folder, &remains), When::WhileItRan);
        assert!(page.steps[1].contains(button), "{:?}", page.steps);
        assert!(
            page.steps[0].contains("Look in the Trash"),
            "{:?}",
            page.steps
        );
        holds(&page);
    }
    // Whoever is told that everything is saved must not put an old log back.
    let saved = CantUse::LogMoved { all_is_saved: true }.because(String::new());
    let saved = why(&saved, &at(folder, &remains), When::WhileItRan).all_words();
    assert!(!saved.contains("back"), "{saved}");
}

/// Whatever else goes wrong keeps the words that it has.
#[test]
fn anything_else_is_said_as_it_is() {
    let (_dir, folder) = stopped();
    fs::set_permissions(&folder, Permissions::from_mode(0o500)).unwrap();
    let (error, problem) = refused(&folder);
    fs::set_permissions(&folder, Permissions::from_mode(0o700)).unwrap();
    assert_eq!(problem.words, error.to_string());
    says(
        &problem,
        &["Check that you're allowed", folder.to_str().unwrap()],
    );
    assert_eq!(
        problem.ways_out,
        [WayOut::TryAgain, WayOut::ShowFolder, WayOut::Quit]
    );
    let remains = Remains::default();
    // Nobody can show a folder that isn't there.
    let away = at(Path::new("/nowhere"), &remains);
    let problem = why(&error, &away, When::WhileItRan);
    assert_eq!(problem.title, "Nonlinear has stopped");
    assert_eq!(problem.ways_out, [WayOut::TryAgain, WayOut::Quit]);
}

/// As in the drawing `StoppedMissing`.
#[test]
fn a_folder_without_its_database_says_what_is_left() {
    let (_dir, folder) = stopped();
    fs::remove_file(folder.join(DATABASE)).unwrap();
    let Start::Gone(what) = look(&folder, false, false) else {
        panic!("it would have begun")
    };
    let remains = what_remains(&folder);
    let place = at(&folder, &remains);
    let problem = gone(&what, &place, When::AtTheStart);
    assert_eq!(problem.title, "Your issues aren’t where they were");
    assert_eq!(
        problem.words,
        "Nonlinear’s folder has 1 file and 1 backup, but the database with your issues is \
         missing. Nonlinear has changed nothing."
    );
    assert_eq!(problem.ways_out, [WayOut::ShowFolder]);
    assert!(problem.offers(WayOut::TryAgain));
    let newest = remains.newest_backup.as_ref().unwrap();
    says(
        &problem,
        &[
            &format!(
                "The newest backup is from {}. If you moved the database yourself, put it back \
                 and try again.",
                from_when(newest.at, place.now)
                    .rsplit_once(" at ")
                    .map(|(day, _)| format!("{day} at 2:10 PM"))
                    .unwrap()
            ),
            "copy nonlinear.db from the newest backup",
            newest.dir.file_name().unwrap().to_str().unwrap(),
        ],
    );
    // The old backups would be thinned out like those of the new one. So it takes an empty folder.
    assert!(!problem.offers(WayOut::BeginAnew));
    says(
        &problem,
        &[
            "First move everything out of that folder, and keep it. Then try again.",
            // The Finder would move it, and that backup would be empty.
            "”. Hold Option while dragging",
        ],
    );
    holds(&problem);
    let many = Remains {
        files: 214,
        backups: 78,
        ..remains.clone()
    };
    let words = gone(&Gone::Database(Missing, many), &place, When::AtTheStart).words;
    assert!(words.starts_with("Nonlinear’s folder has 214 files and 78 backups, but"));
    let none = Remains {
        is_something: true,
        ..Remains::default()
    };
    let nothing_to_count = gone(&Gone::Database(Missing, none), &place, When::AtTheStart);
    says(
        &nothing_to_count,
        &["Did you choose a second backup folder?"],
    );
    // Whoever has backups here is sent to those.
    assert!(!problem.all_words().contains("second folder"));
    assert!(
        nothing_to_count
            .words
            .starts_with("Nonlinear’s folder is there, but")
    );
    holds(&nothing_to_count);
}

/// Only here somebody can begin anew, and only by a small button that stands last.
#[test]
fn whoever_has_nothing_left_can_begin_anew() {
    let (dir, folder) = place();
    let remains = Remains::default();
    fs::create_dir(&folder).unwrap();
    for lacking in [Missing, Empty] {
        let problem = gone(
            &Gone::Everything(lacking),
            &at(&folder, &remains),
            When::AtTheStart,
        );
        assert_eq!(problem.ways_out, [WayOut::ShowFolder]);
        assert!(problem.offers(WayOut::BeginAnew) && problem.offers(WayOut::TryAgain));
        says(
            &problem,
            &[
                "put it back and try again",
                "Look in the Trash",
                // It is outside of this folder, so nothing here can say whether there is one.
                "Did you choose a second backup folder? Look inside for a folder with a name \
                 starting with “nonlinear-backup-”. Copy nonlinear.db from the newest backup in \
                 there into Nonlinear’s folder, and the folder “files” too, if there is one",
                "Then try again. This copy won’t include later changes.",
            ],
        );
        holds(&problem);
    }
    // As a copy leaves it that broke off, or a start that was cut off after somebody started over.
    File::create(folder.join(DATABASE)).unwrap();
    let empty = what_remains(&folder);
    let problem = gone(
        &Gone::Everything(Empty),
        &at(&folder, &empty),
        When::AtTheStart,
    );
    says(
        &problem,
        &["Another nonlinear.db is in that location. Move it out first and keep it"],
    );
    holds(&problem);
    let away = dir.path().join("away");
    let problem = gone(&Gone::Folder, &at(&away, &remains), When::AtTheStart);
    // The Finder hides the place, so a button leads there, and else the Finder's own menu.
    let ways = [WayOut::TryAgain, WayOut::ShowPlace, WayOut::Quit];
    assert_eq!(problem.ways_out, ways);
    says(
        &problem,
        &[
            "choose File > Put Back",
            "press “Show previous location in Finder”",
            "Its name has to be “away”",
            "choose Go > Go to Folder, and type this:\n/",
            "Did you choose a second backup folder? Look inside for a folder with a name starting \
             with “nonlinear-backup-”",
            // There is no folder that anything could be copied into.
            "make a new folder there with the name “away”. Then copy nonlinear.db from the newest \
             backup into the folder “away”, and the folder “files” too, if there is one",
        ],
    );
    assert!(problem.offers(WayOut::BeginAnew));
    says(
        &problem,
        &[&format!("\n{}\n", away.display()), "changed nothing"],
    );
    holds(&problem);
    let last = problem.small.last().unwrap();
    assert!(format!("{last:?}").contains("BeginAnew"));
    // The folder above is gone too, so what opens is not the one that it was in.
    let deeper = dir.path().join("gone/data");
    let place = Place {
        where_it_was: Some(dir.path()),
        ..at(&deeper, &remains)
    };
    let problem = gone(&Gone::Folder, &place, When::AtTheStart);
    says(
        &problem,
        &[
            "Its place in there is “gone/data”: make the folders that are missing first",
            "make the folders “gone/data” there, one inside of the other. Then copy nonlinear.db \
             from the newest backup into the folder “data”",
        ],
    );
    holds(&problem);
    // The data may be on that disk, and nothing can begin there anyway.
    for when in [When::AtTheStart, When::WhileItRan] {
        for what in [
            Gone::Disk("Work".into()),
            Gone::LeadsNowhere("/else".into()),
        ] {
            let problem = gone(&what, &at(&away, &remains), when);
            assert!(!problem.offers(WayOut::BeginAnew));
            // Nobody can show what is on a disk that isn't there.
            let is_a_link = matches!(what, Gone::LeadsNowhere(_));
            assert_eq!(problem.offers(WayOut::ShowPlace), is_a_link);
            holds(&problem);
        }
    }
    let disk = gone(
        &Gone::Disk("Work".into()),
        &at(&away, &remains),
        When::WhileItRan,
    );
    assert_eq!(disk.title, "Nonlinear has stopped");
    assert_eq!(disk.steps, ["Connect the disk “Work”.", "Press Try again."]);
    says(&disk, &["the disk “Work” is unavailable"]);
}

/// The core only knows that nothing is there. What is seen after that says more.
#[test]
fn a_folder_that_goes_away_during_the_start_is_said_to_be_gone() {
    let (_dir, folder) = place();
    let remains = Remains::default();
    let nothing = CantUse::NothingThere.because("the core’s words".into());
    let page = |had_one| after_a_refusal(&nothing, &at(&folder, &remains), had_one, false);
    assert!(
        page(true)
            .words
            .starts_with("The folder with your issues isn’t there any more")
    );
    // Whoever never had one hears what the core has to say.
    let other = CoreError::Internal("Something else.".into());
    let first = after_a_refusal(&other, &at(&folder, &remains), false, false);
    assert_eq!(first.words, "Something else.");
}

#[test]
fn a_disk_that_is_pulled_out_is_named() {
    let folder = Path::new("/Volumes/No disk of this name/data");
    let remains = Remains::default();
    let moved = CantUse::FolderMoved.because(String::new());
    let page = after_it_ran(&moved, &at(folder, &remains));
    says(
        &page,
        &[
            "the disk “No disk of this name” is unavailable",
            "All previously saved data is on that disk.",
        ],
    );
    // Whatever else it ended for is said, and not the disk.
    let other = CoreError::Internal("Something else.".into());
    let page = after_it_ran(&other, &at(folder, &remains));
    assert_eq!(page.words, "Something else.");
}

/// The Finder makes a file if somebody asks it for an alias. Nobody has to know that word.
#[test]
fn a_file_is_in_the_place_of_the_folder() {
    let (_dir, folder) = place();
    fs::write(&folder, "an alias").unwrap();
    let remains = Remains::default();
    let problem = gone(&Gone::AFile, &at(&folder, &remains), When::AtTheStart);
    assert_eq!(problem.title, "Your issues aren’t where they were");
    says(
        &problem,
        &[
            "There is a file in the place of the folder with your issues",
            "It is probably an alias",
            &format!("\n{}\n", folder.display()),
            "changed nothing",
            "press “Show previous location in Finder”",
            "Move that file out of the folder that opens, and keep it",
            "Its name has to be “data”",
        ],
    );
    let ways = [WayOut::TryAgain, WayOut::ShowPlace, WayOut::Quit];
    assert_eq!(problem.ways_out, ways);
    assert!(!problem.offers(WayOut::BeginAnew));
    holds(&problem);
}

/// What the keys do then is in `tests/tries.rs`.
#[test]
fn the_question_before_beginning_anew_is_answered_with_no_by_itself() {
    let theirs = before_beginning_anew(true);
    assert_eq!(theirs.first, "Cancel");
    assert_eq!(theirs.second, Some("Start over"));
    assert!(theirs.text.contains("no issues and no agents"));
    assert!(theirs.text.contains("look there first"));
    let copy = before_beginning_anew(false);
    assert_eq!(
        copy.text,
        format!("This is a test copy of Nonlinear. {}", theirs.text)
    );
}

/// Nothing in the window could put these right, so nobody can try again.
#[test]
fn whoever_started_it_in_the_wrong_way_can_only_quit() {
    let folder = Path::new("/a/Library/Application Support/Nonlinear");
    let of_tests = [
        #[cfg(not(feature = "everyday"))]
        wrongly_started(&Wrong::NoFolder),
        not_for_tests(folder),
    ];
    for problem in &of_tests {
        assert_eq!(problem.title, "This copy of Nonlinear is for tests");
        assert_eq!(problem.ways_out, [WayOut::Quit]);
        says(
            problem,
            &[
                "Open the Nonlinear that you use every day.",
                "changed nothing",
            ],
        );
        holds(problem);
    }
    says(
        &not_for_tests(folder),
        &["\n/a/Library/Application Support/Nonlinear\n"],
    );
    // Only a Terminal can name a port.
    let port = wrongly_started(&Wrong::Port);
    assert_eq!(port.words, Wrong::Port.to_string());
    assert_eq!(port.ways_out, [WayOut::Quit]);
}

#[test]
fn one_that_isnt_ready_is_no_other_copy() {
    let problem = still_finishing();
    says(&problem, &["waiting for the disk"]);
    assert!(!problem.all_words().contains("already open"));
    assert_eq!(problem.ways_out, [WayOut::TryAgain, WayOut::Quit]);
    holds(&problem);
}

#[test]
fn a_refused_restart_names_the_folder_from_before() {
    let (_dir, folder) = stopped();
    let store = Arc::new(
        nonlinear_core::Store::open(Home::open(&folder).unwrap(), Arc::new(SystemClock)).unwrap(),
    );
    store.start_worked().unwrap();
    let snap = store.back_up().unwrap();
    let ready = store.get_ready_to_go_back(&snap.dir).unwrap();
    drop(store);
    let went = nonlinear_core::go_back(ready, Home::open(&folder).unwrap()).unwrap();
    let name = went.kept_as.file_name().unwrap().to_str().unwrap();
    let error = CantUse::Damaged.because(String::new());
    let problem = after_a_refusal(&error, &at(&folder, &what_remains(&folder)), true, false);
    let words = problem.all_words();
    assert!(
        words.contains("just restored a backup") && words.contains(name),
        "{words}"
    );
    holds(&problem);
    let unrelated = CoreError::Internal("Can’t read the file “just restored a backup”.".into());
    let problem = after_a_refusal(
        &unrelated,
        &at(&folder, &what_remains(&folder)),
        true,
        false,
    );
    assert!(problem.all_words().contains(name));
    let reported = CoreError::InternalAfterRestore(format!("Your previous data is in {name}."));
    let problem = after_a_refusal(&reported, &at(&folder, &what_remains(&folder)), true, false);
    assert_eq!(problem.all_words().matches(name).count(), 1);
    fs::rename(&went.kept_as, folder.with_file_name("moved")).unwrap();
    fs::create_dir(&went.kept_as).unwrap();
    let problem = after_a_refusal(&error, &at(&folder, &what_remains(&folder)), true, false);
    let words = problem.all_words();
    assert!(
        words.contains("just restored a backup") && words.contains("isn’t where it was"),
        "{words}"
    );
    assert!(!words.contains(name));
    holds(&problem);
}

#[test]
fn only_a_working_restart_says_it_started_again() {
    assert!(!super::after_failed_exchange(false).contains("started again"));
    assert!(super::after_failed_exchange(true).contains("started again as it was"));
}
