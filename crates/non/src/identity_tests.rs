use std::collections::BTreeMap;
use std::ffi::{OsStr, OsString};
use std::fs::{self, Permissions};
use std::os::unix::ffi::OsStrExt;
use std::os::unix::fs::{PermissionsExt, symlink};
use std::os::unix::net::UnixListener;
use std::path::{Path, PathBuf};

use tempfile::TempDir;

use super::{FILE, Named, Source, find_in};

/// A folder in a folder in one that has an empty file with that name, so that no
/// test ever looks further up than its own.
struct Bench {
    dir: TempDir,
    vars: BTreeMap<&'static str, OsString>,
}

impl Bench {
    fn new() -> Bench {
        let dir = TempDir::new().unwrap();
        fs::create_dir_all(dir.path().join("outer/inner")).unwrap();
        fs::write(dir.path().join(FILE), "").unwrap();
        let vars = BTreeMap::new();
        Bench { dir, vars }
    }

    fn at(&self, path: &str) -> PathBuf {
        self.dir.path().join(path)
    }

    fn file(&self, path: &str) -> PathBuf {
        self.at(path).join(FILE)
    }

    fn find(&self, flag: Option<&str>) -> Result<Option<Named>, String> {
        let var = |name: &str| self.vars.get(name).cloned();
        find_in(flag, var, &self.at("outer/inner")).map_err(|error| error.to_string())
    }

    fn found(&self, flag: Option<&str>) -> (String, Source) {
        let named = self.find(flag).unwrap().expect("somebody");
        (named.name, named.source)
    }
}

#[test]
fn the_first_source_that_names_someone_decides() {
    let mut bench = Bench::new();
    assert!(bench.find(None).unwrap().is_none());

    let outer = bench.file("outer");
    fs::write(&outer, "\n  \n  agent-e  \nagent-x\n").unwrap();
    let file = |path: &Path| Source::File(path.into());
    assert_eq!(bench.found(None), ("agent-e".into(), file(&outer)));
    let inner = bench.file("outer/inner");
    fs::write(&inner, "agent-d").unwrap();
    assert_eq!(bench.found(None), ("agent-d".into(), file(&inner)));

    bench.vars.insert("FLEET_AGENT", "agent-c".into());
    let fleet = Source::Variable("FLEET_AGENT");
    assert_eq!(bench.found(None), ("agent-c".into(), fleet.clone()));
    bench.vars.insert("NONLINEAR_AGENT", "agent-b".into());
    let ours = Source::Variable("NONLINEAR_AGENT");
    assert_eq!(bench.found(None), ("agent-b".into(), ours));
    assert_eq!(
        bench.found(Some("agent-a")),
        ("agent-a".into(), Source::Option)
    );

    // Set but empty is not set, also when there is only something nobody sees.
    for empty in ["", "  ", "\u{200b}"] {
        bench.vars.insert("NONLINEAR_AGENT", empty.into());
        assert_eq!(bench.found(Some(empty)), ("agent-c".into(), fleet.clone()));
    }
}

#[test]
fn the_nearest_file_decides_also_when_it_names_nobody() {
    let bench = Bench::new();
    fs::write(bench.file("outer"), "agent-a").unwrap();
    fs::write(bench.file("outer/inner"), "\n \n").unwrap();
    assert!(bench.find(None).unwrap().is_none());
}

#[test]
fn a_file_that_cant_be_read_is_an_error_that_names_it() {
    let bench = Bench::new();
    let path = bench.file("outer");
    let refused = |part: &str| {
        let why = bench.find(None).unwrap_err();
        assert!(why.contains(part), "{why}");
        let last = why.lines().last().unwrap();
        assert_eq!(last, format!("> {}", path.display()), "{why}");
    };
    fs::write(&path, "x".repeat(200)).unwrap();
    assert_eq!(bench.found(None).0.len(), 200);
    fs::write(&path, "é".repeat(201)).unwrap();
    refused("200 characters");
    fs::write(&path, b"caf\xe9").unwrap();
    refused("isn't text");
    fs::write(&path, "agent-a").unwrap();
    fs::set_permissions(&path, Permissions::from_mode(0o000)).unwrap();
    refused("can't be read");
    fs::remove_file(&path).unwrap();

    fs::create_dir(&path).unwrap();
    refused("isn't an ordinary file");
    fs::remove_dir(&path).unwrap();
    symlink("nowhere", &path).unwrap();
    refused("isn't an ordinary file");
    fs::remove_file(&path).unwrap();
    fs::write(bench.at("name"), "agent-a").unwrap();
    symlink(bench.at("name"), &path).unwrap();
    refused("isn't an ordinary file");
    fs::remove_file(&path).unwrap();
    let _socket = UnixListener::bind(&path);
    if path.symlink_metadata().is_ok() {
        refused("isn't an ordinary file");
    }
}

#[test]
fn a_variable_that_isnt_text_is_an_error_that_names_it() {
    let mut bench = Bench::new();
    let odd = OsStr::from_bytes(b"caf\xe9").to_owned();
    bench.vars.insert("FLEET_AGENT", odd);
    let why = bench.find(None).unwrap_err();
    assert!(why.contains("FLEET_AGENT"), "{why}");
    // Nobody looks at it when an earlier one names someone.
    assert_eq!(bench.found(Some("agent-a")).0, "agent-a");
}
