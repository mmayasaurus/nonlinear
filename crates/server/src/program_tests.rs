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
    let homes = [Some(real.clone())];
    let to = |folder: &std::path::Path| pretended(Some(folder.into()), &homes);
    let places = to(&other).unwrap().unwrap();
    assert_eq!(places.home, other);
    assert_eq!(places.search, [other.join(".local/bin")]);
    assert!(places.accounts.starts_with(&other));
    for folder in [&real, &link, &dir.join("gone")] {
        assert!(to(folder).is_err(), "{}", folder.display());
    }
    for none in [None, Some("".into())] {
        assert!(pretended(none, &homes).unwrap().is_none());
    }
    // Whoever has changed `HOME` still has the home folder that the Mac knows.
    let homes = [Some(other.clone()), None, Some(real.clone())];
    for folder in [&real, &link, &other] {
        let refused = pretended(Some(folder.into()), &homes);
        assert!(refused.is_err(), "{}", folder.display());
    }
}
