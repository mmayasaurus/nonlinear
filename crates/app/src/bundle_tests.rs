use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use tempfile::TempDir;

use super::{at, identifier, of};

const INFO: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>org.example.one</string>
<key>CFBundleExecutable</key><string>one</string>
<key>CFBundlePackageType</key><string>APPL</string>
</dict></plist>
"#;

/// An app with a program in it that nobody starts. Gives back where that is.
fn app(folder: &Path, info: &str) -> PathBuf {
    let programs = folder.join("One.app/Contents/MacOS");
    fs::create_dir_all(&programs).unwrap();
    fs::write(folder.join("One.app/Contents/Info.plist"), info).unwrap();
    let program = programs.join("one");
    fs::copy("/usr/bin/true", &program).unwrap();
    program.canonicalize().unwrap()
}

/// Without an account, as `scripts/build-app.sh` does it.
fn sign(what: &Path) {
    let mut sign = Command::new("/usr/bin/codesign");
    let signed = sign.args(["--force", "--sign", "-"]).arg(what).output();
    let signed = signed.unwrap();
    assert!(signed.status.success(), "{signed:?}");
}

#[test]
fn only_an_app_that_is_signed_as_a_whole_has_an_identifier() {
    let dir = TempDir::new().unwrap();
    let program = app(dir.path(), INFO);
    // `true` has a signature of its own, as each program of a linker's has.
    assert_eq!(of(&program), None);
    sign(&dir.path().join("One.app"));
    assert_eq!(of(&program).as_deref(), Some("org.example.one"));
    // `non` lies there too.
    let other = program.with_file_name("non");
    fs::copy("/usr/bin/true", &other).unwrap();
    assert_eq!(of(&other), None);
}

#[test]
fn an_identifier_that_isnt_plain_gets_into_no_address() {
    let dir = TempDir::new().unwrap();
    let odd = INFO.replace("org.example.one", "org.example&amp;x=1");
    let program = app(dir.path(), &odd);
    let sealed = dir.path().join("One.app/Contents/_CodeSignature");
    fs::create_dir(&sealed).unwrap();
    fs::write(sealed.join("CodeResources"), "").unwrap();
    assert_eq!(of(&program), None);
    fs::write(dir.path().join("One.app/Contents/Info.plist"), INFO).unwrap();
    assert_eq!(of(&program).as_deref(), Some("org.example.one"));
}

/// This is what `cargo` makes, and so are the tries.
#[test]
fn a_program_of_cargos_has_none() {
    assert_eq!(identifier(), None);
}

#[test]
fn the_settings_open_at_the_page_of_the_app() {
    let all = "x-apple.systempreferences:com.apple.Notifications-Settings.extension";
    assert_eq!(at(None), all);
    assert_eq!(
        at(Some("org.example.one")),
        format!("{all}?id=org.example.one")
    );
}

/// The Mac takes the folder two above for the app, and only if it is called one.
#[test]
fn a_program_that_lies_elsewhere_belongs_to_no_app() {
    let dir = TempDir::new().unwrap();
    let program = app(dir.path(), INFO);
    let sealed = dir.path().join("One.app/Contents/_CodeSignature");
    fs::create_dir(&sealed).unwrap();
    fs::write(sealed.join("CodeResources"), "").unwrap();
    assert!(of(&program).is_some());
    let whole = program.ancestors().nth(3).unwrap();
    for (from, to, moved) in [
        // In the app, and not where its program is.
        (
            whole.join("Contents/MacOS"),
            whole.join("Contents/Helpers"),
            "one",
        ),
        (
            whole.to_owned(),
            whole.with_extension("folder"),
            "Contents/MacOS/one",
        ),
    ] {
        fs::rename(&from, &to).unwrap();
        let moved = to.join(moved);
        assert!(moved.is_file());
        assert_eq!(of(&moved), None, "{}", moved.display());
        fs::rename(to, from).unwrap();
    }
    assert!(of(&program).is_some());
}
