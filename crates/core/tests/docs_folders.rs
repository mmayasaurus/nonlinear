#![allow(clippy::unwrap_used)]
use nonlinear_core::testing::{Bench, owner_ctx};
use std::fs;
use std::os::unix::fs::symlink;
use tempfile::Builder;

#[test]
fn only_the_chosen_directory_and_never_a_link() {
    let b = Bench::quick();
    let temp = Builder::new().prefix("test-").tempdir_in("/tmp").unwrap();
    let home = temp.path();
    let notes = home.join("notes");
    fs::create_dir_all(notes.join("inside")).unwrap();
    fs::write(notes.join("inside/été.md"), "yes").unwrap();
    fs::write(home.join("outside"), "no").unwrap();
    symlink(b.store.dir(), home.join("alias")).unwrap();
    let pick = |path: &std::path::Path| b.store.pick_docs_folder(path, Some(home));
    assert!(pick(home).is_err());
    assert!(pick(&home.join("alias")).is_err());
    let folder = pick(&notes).unwrap();
    let id = b
        .store
        .add_docs_folder(&owner_ctx(), &folder, None, false, false)
        .unwrap();
    assert!(pick(&notes.join("inside")).is_err());
    let agent = b.agent("agent-a", "test");
    assert!(b.store.docs_folders(&agent.ctx()).unwrap().is_empty());
    b.store
        .trash(
            &owner_ctx(),
            nonlinear_wire::TrashKind::DocsFolder,
            &id.to_string(),
        )
        .unwrap();
    assert!(b.store.docs_folders(&owner_ctx()).unwrap().is_empty());
    let trash = b.store.trashed().unwrap();
    let item = trash
        .items
        .iter()
        .find(|item| item.kind == nonlinear_wire::TrashKind::DocsFolder)
        .unwrap();
    assert_eq!(item.id, id.to_string());
    b.store.undo(&owner_ctx(), item.event, None).unwrap();
    let root = folder.open().unwrap();
    assert!(root.file("inside/été.md").is_ok());
    for path in [
        "../outside",
        "/outside",
        "inside/../../outside",
        "./outside",
    ] {
        assert!(root.file(path).is_err());
    }
    fs::rename(notes.join("inside"), notes.join("old")).unwrap();
    symlink(home, notes.join("inside")).unwrap();
    assert!(root.file("inside/outside").is_err());
    assert!(root.directory("inside").is_err());
    fs::rename(&notes, home.join("moved")).unwrap();
    fs::create_dir(&notes).unwrap();
    assert!(matches!(folder.open(), Err(e) if e.kind() == std::io::ErrorKind::InvalidData));
    assert_eq!(b.store.docs_folders(&owner_ctx()).unwrap()[0].id, id);
}
