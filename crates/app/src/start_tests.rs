use std::fs::{self, File, Permissions};
use std::os::unix::fs::{PermissionsExt, symlink};
use std::path::{Path, PathBuf};

use nonlinear_core::Lacking::{Empty, Missing};
use nonlinear_core::testing::Bench;
use nonlinear_core::{Home, Store, SystemClock};
use tempfile::TempDir;

use super::{Found, Gone, Start, find, isnt_there, look, missing_disk, where_it_was};

/// A place for a data folder. Nothing is there yet.
fn place() -> (TempDir, PathBuf) {
    let dir = TempDir::new().unwrap();
    let folder = dir.path().join("data");
    (dir, folder)
}

/// The folder of a Nonlinear that ran, and stopped in order.
fn used() -> (TempDir, PathBuf) {
    let bench = Bench::new();
    bench.issue("one");
    let (dir, folder) = place();
    let Bench { store, dir: of, .. } = bench;
    drop(store);
    fs::rename(of.keep(), &folder).unwrap();
    (dir, folder)
}

/// All that is there, so that a test sees whether looking changed something.
fn all_in(folder: &Path) -> Vec<(PathBuf, u64)> {
    let mut found = Vec::new();
    for entry in fs::read_dir(folder).into_iter().flatten().flatten() {
        let path = entry.path();
        let long = fs::symlink_metadata(&path).map_or(0, |there| there.len());
        found.extend(all_in(&path));
        found.push((path, long));
    }
    found.sort();
    found
}

/// What each start may do: whoever never had a database, whoever had one, and whoever had one and
/// wants to begin anew all the same.
#[track_caller]
fn may(folder: &Path, expected: [Start; 3]) {
    let before = (folder.exists(), all_in(folder));
    let found = [(false, false), (true, false), (true, true)]
        .map(|(had_one, anew)| look(folder, had_one, anew));
    assert_eq!(found, expected);
    assert_eq!((folder.exists(), all_in(folder)), before);
}

#[test]
fn a_first_start_begins_and_nobody_who_had_a_database_does() {
    let (_dir, folder) = place();
    may(&folder, [Start::New, Start::Gone(Gone::Folder), Start::New]);
    fs::create_dir(&folder).unwrap();
    let everything = |lacking| Start::Gone(Gone::Everything(lacking));
    may(&folder, [Start::New, everything(Missing), Start::New]);
    // What the Finder leaves, and a start that was refused after it had the folder.
    fs::write(folder.join(".DS_Store"), "of the Mac").unwrap();
    drop(Home::open(&folder).unwrap());
    may(&folder, [Start::New, everything(Missing), Start::New]);
    // As big as nothing. That is how a first start begins, and also what a copy leaves that broke
    // off.
    File::create(folder.join("nonlinear.db")).unwrap();
    may(&folder, [Start::New, everything(Empty), Start::New]);
    // A first start that was cut off in the middle.
    fs::write(folder.join("nonlinear.db-journal"), "some").unwrap();
    may(&folder, [Start::New, everything(Empty), Start::New]);
}

#[test]
fn a_database_that_is_there_is_opened_whatever_anybody_says() {
    let (_dir, folder) = used();
    may(&folder, [Start::Go, Start::Go, Start::Go]);
    // Also after a hard stop.
    fs::write(folder.join("nonlinear.db-wal"), "some").unwrap();
    fs::write(folder.join(nonlinear_wire::SERVER_FILE), "{}").unwrap();
    may(&folder, [Start::Go, Start::Go, Start::Go]);
}

/// Not even whoever has never seen this folder begins anew then, and nobody can ask for it: the old
/// backups would be thinned out like those of the new database.
#[test]
fn whatever_is_left_of_an_old_one_keeps_a_new_one_from_beginning() {
    for file in [
        "backups/a/nonlinear.db",
        "files/ab/some",
        "before-start/1/nonlinear.db",
        "finding.db",
        "finding.db-journal",
        "models/partial",
        "models/model.gguf",
        "models/engine.tar.gz",
    ] {
        for lacking in [Missing, Empty] {
            let (_dir, folder) = place();
            let file = folder.join(file);
            fs::create_dir_all(file.parent().unwrap()).unwrap();
            fs::write(&file, "some").unwrap();
            if lacking == Empty {
                File::create(folder.join("nonlinear.db")).unwrap();
            }
            for (had_one, anew) in [(false, false), (true, false), (false, true), (true, true)] {
                let found = look(&folder, had_one, anew);
                assert!(
                    matches!(&found, Start::Gone(Gone::Database(which, there))
                        if *which == lacking && there.is_something),
                    "{file:?}: {found:?}"
                );
            }
        }
    }
}

/// The core refuses these and says why. The newest work can be in what lies beside the database.
#[test]
fn what_only_the_core_can_judge_is_left_to_it() {
    let (dir, folder) = place();
    fs::create_dir(&folder).unwrap();
    let database = folder.join("nonlinear.db");
    let log = folder.join("nonlinear.db-wal");
    let journal = folder.join("nonlinear.db-journal");
    let is_left = |what: &str| {
        for (had_one, anew) in [(false, false), (true, false), (true, true)] {
            assert_eq!(look(&folder, had_one, anew), Start::LetTheCoreSay, "{what}");
        }
        assert_eq!(find(&folder), Found::CantTell, "{what}");
        let opened =
            Home::open(&folder).map(|home| Store::open(home, std::sync::Arc::new(SystemClock)));
        assert!(!matches!(opened, Ok(Ok(_))), "{what}");
    };
    fs::write(&log, "some").unwrap();
    is_left("a log without its database");
    File::create(&database).unwrap();
    is_left("a log beside an empty database");
    fs::remove_file(&log).unwrap();
    fs::remove_file(&database).unwrap();
    fs::write(&journal, "some").unwrap();
    is_left("a journal without its database");
    fs::remove_file(&journal).unwrap();
    symlink(dir.path().join("nothing"), &database).unwrap();
    is_left("a link in the place of the database");
    fs::remove_file(&database).unwrap();
    fs::create_dir(&database).unwrap();
    is_left("a folder in the place of the database");
    fs::remove_dir(&database).unwrap();
    fs::set_permissions(&folder, Permissions::from_mode(0o000)).unwrap();
    is_left("a folder that nobody may look into");
    // Or another check of the core would only see the right to open it.
    fs::set_permissions(&folder, Permissions::from_mode(0o700)).unwrap();
}

/// SQLite takes back what a cut-off first start had only begun, and this isn't a database yet.
#[test]
fn a_database_with_a_journal_may_be_nothing_yet() {
    let (_dir, folder) = place();
    fs::create_dir(&folder).unwrap();
    fs::write(folder.join("nonlinear.db"), "some").unwrap();
    assert_eq!(find(&folder), Found::Database);
    fs::write(folder.join("nonlinear.db-journal"), "some").unwrap();
    assert_eq!(find(&folder), Found::CantTell);
}

#[test]
fn a_link_that_leads_nowhere_never_begins_anything() {
    let (dir, folder) = place();
    let to = dir.path().join("away");
    // Also one that is written as seen from where it is.
    for link in [to.clone(), "away".into()] {
        symlink(&link, &folder).unwrap();
        let nowhere = || Start::Gone(Gone::LeadsNowhere(to.clone()));
        may(&folder, [nowhere(), nowhere(), nowhere()]);
        assert!(!to.exists());
        fs::remove_file(&folder).unwrap();
    }
    symlink("/Volumes/No disk of this name/data", &folder).unwrap();
    let disk = || Start::Gone(Gone::Disk("No disk of this name".into()));
    may(&folder, [disk(), disk(), disk()]);
}

/// A folder in a place where nobody may look can be there, with everything in it.
#[test]
fn what_nobody_may_look_at_isnt_missing() {
    let dir = TempDir::new().unwrap();
    let closed = dir.path().join("closed");
    let folder = closed.join("data");
    fs::create_dir_all(&folder).unwrap();
    fs::set_permissions(&closed, Permissions::from_mode(0o000)).unwrap();
    let (found, missing) = (find(&folder), isnt_there(&folder));
    fs::set_permissions(&closed, Permissions::from_mode(0o700)).unwrap();
    assert_eq!(found, Found::CantTell);
    assert!(!missing);
    assert!(isnt_there(&closed.join("nothing")));
}

#[test]
fn a_disk_that_isnt_there_is_called_by_its_name() {
    let place = Path::new("/Volumes/No disk of this name/a folder/data");
    let disk = || Start::Gone(Gone::Disk("No disk of this name".into()));
    may(place, [disk(), disk(), disk()]);
    // The Mac's own one is always there, and what isn't in there is on it.
    for other in [
        "/Volumes",
        "/",
        "/nowhere/data",
        "Volumes/No disk of this name",
        "/Users/Volumes/x",
    ] {
        assert_eq!(missing_disk(Path::new(other)), None, "{other}");
    }
    let here = fs::read_dir("/Volumes").unwrap().flatten().next().unwrap();
    assert_eq!(missing_disk(&here.path().join("nothing/data")), None);
}

/// A look at the files can't tell everything, so the core is told too whether anything may begin.
#[test]
fn nobody_who_had_a_database_gets_a_new_one_by_opening_the_old() {
    let (_dir, folder) = place();
    fs::create_dir(&folder).unwrap();
    let may = |start: Start| [false, true].map(|had_one| start.may_begin(&folder, had_one));
    assert_eq!(may(Start::New), [true, true]);
    // If nothing of ours is in it, some program made it in the place of the owner's.
    assert_eq!(may(Start::Go), [false, false]);
    assert_eq!(may(Start::LetTheCoreSay), [true, false]);
    assert_eq!(may(Start::Gone(Gone::Folder)), [false, false]);
    // The note may be lost, and what is left still says that there was one.
    fs::create_dir_all(folder.join("backups/2026-12-24T10-12-00Z")).unwrap();
    assert_eq!(may(Start::LetTheCoreSay), [false, false]);
}

/// Whoever moves the folder to another disk with the Finder, and leaves an alias, has a file there.
#[test]
fn a_file_in_the_place_of_the_folder_never_begins_anything() {
    let (dir, folder) = place();
    fs::write(&folder, "an alias").unwrap();
    let file = || Start::Gone(Gone::AFile);
    may(&folder, [file(), file(), file()]);
    assert_eq!(where_it_was(&folder).as_deref(), Some(dir.path()));
    assert_eq!(fs::read(&folder).unwrap(), b"an alias");
}

#[test]
fn the_nearest_folder_that_is_there_is_where_it_was() {
    let (dir, folder) = place();
    let top = dir.path();
    assert_eq!(where_it_was(&folder).as_deref(), Some(top));
    assert_eq!(where_it_was(&folder.join("a/b")).as_deref(), Some(top));
    // Where a link leads to, and not where the link is.
    fs::create_dir(top.join("other")).unwrap();
    symlink(top.join("other/away/data"), &folder).unwrap();
    assert_eq!(where_it_was(&folder), Some(top.join("other")));
    let on_a_disk = Path::new("/Volumes/No disk of this name/a folder/data");
    assert_eq!(where_it_was(on_a_disk), None);
}
