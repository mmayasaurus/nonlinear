use std::ffi::OsString;
use std::path::PathBuf;

use nonlinear_wire::CopyKind;

use super::{Data, Given, PORT};

fn read(home: Option<&str>, port: Option<&str>) -> Result<Given, String> {
    let given = |value: Option<&str>| value.map(OsString::from);
    Given::read(given(home), given(port)).map_err(|error| error.to_string())
}

#[test]
fn a_folder_that_is_named_is_for_tests() {
    let given = read(Some("/somewhere/data"), None).unwrap();
    assert_eq!(given.data, Data::Test(PathBuf::from("/somewhere/data")));
    assert_eq!(given.data.kind(), CopyKind::Test);
    // Such a copy never gets near the owner's AI programs.
    assert!(given.data.places().is_none());
    assert_eq!(given.port, None);
}

/// Without a folder, only the app that the owner uses has one of its own.
#[test]
fn a_build_for_tests_has_no_folder_of_its_own() {
    for home in [None, Some("")] {
        let read = read(home, None);
        #[cfg(feature = "everyday")]
        assert_eq!(read.unwrap().data, Data::Everyday);
        #[cfg(not(feature = "everyday"))]
        assert!(read.unwrap_err().contains("NONLINEAR_HOME"));
    }
}

#[test]
fn a_port_is_a_whole_number() {
    let port = |text| read(Some("/data"), Some(text)).map(|given| given.port);
    assert_eq!(port("47400"), Ok(Some(47400)));
    assert_eq!(port("0"), Ok(Some(0)));
    assert_eq!(port(""), Ok(None));
    for bad in ["-1", "+5", "65536", "4 7", "0x10", "port"] {
        let refused = port(bad).unwrap_err();
        assert!(refused.contains("NONLINEAR_PORT"), "{bad}: {refused}");
    }
    assert_eq!(PORT, 47321);
}

/// Never for the owner's own folder, whatever the copy was told.
#[test]
fn a_copy_for_tests_may_not_open_every_folder() {
    let is_allowed = |path: String| Data::Test(path.into()).is_allowed();
    assert!(is_allowed("/a/data".into()));
    assert!(!is_allowed(
        "/a/Library/Application Support/Nonlinear".into()
    ));
    assert!(!is_allowed(format!("/a/{}", "long/".repeat(1000))));
}

/// Two copies on two folders run beside each other, and beside the everyday one.
#[test]
fn each_folder_is_an_app_of_its_own() {
    let name = |data: Data| data.identifier("org.example.app");
    let test = |path: &str| name(Data::Test(path.into()));
    assert_eq!(test("/a/data"), test("/a/data"));
    assert_eq!(test("/a/data"), test("/a/./data/"));
    assert_ne!(test("/a/data"), test("/b/data"));
    assert!(test("/a/data").starts_with("org.example.app.test-"));
    assert!(test("/a/data").len() < 60);
    #[cfg(feature = "everyday")]
    assert_eq!(name(Data::Everyday), "org.example.app");
}

/// The Mac keeps the notices of all copies in one list. It stands in front of a number there.
#[test]
fn each_folder_has_a_sign_of_its_own() {
    let test = |path: &str| Data::Test(path.into()).sign();
    assert_eq!(test("/a/data"), test("/a/./data/"));
    assert_ne!(test("/a/data"), test("/b/data"));
    assert!(test("/a/data").bytes().all(|b| b.is_ascii_hexdigit()));
    let name = Data::Test("/a/data".into()).identifier("org.example.app");
    assert!(name.ends_with(&test("/a/data")), "{name}");
    #[cfg(feature = "everyday")]
    assert_eq!(Data::Everyday.sign(), "everyday");
}
