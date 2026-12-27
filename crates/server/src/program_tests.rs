use std::os::unix::fs::symlink;

use tempfile::TempDir;

use super::pretended;

#[test]
fn the_real_home_never_stands_for_itself() {
    let dir = TempDir::new().unwrap();
    let dir = dir.path().canonicalize().unwrap();
    let (real, other, link) = (dir.join("real"), dir.join("other"), dir.join("link"));
    for folder in [&real, &other] {
        std::fs::create_dir(folder).unwrap();
    }
    symlink(&real, &link).unwrap();
    let to = |folder: &std::path::Path| pretended(Some(folder.into()), Some(real.clone().into()));
    let places = to(&other).unwrap().unwrap();
    assert_eq!(places.home, other);
    assert_eq!(places.search, [other.join(".local/bin")]);
    assert!(places.accounts.starts_with(&other));
    for folder in [&real, &link, &dir.join("gone")] {
        assert!(to(folder).is_err(), "{}", folder.display());
    }
    for none in [None, Some("".into())] {
        assert!(
            pretended(none, Some(real.clone().into()))
                .unwrap()
                .is_none()
        );
    }
}
