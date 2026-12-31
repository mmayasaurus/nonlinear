//! How the window looks, and the owner's own fonts: who may change it, the way back, and that the
//! file of a font is as safe as every other file.
#![allow(clippy::unwrap_used)]

mod common;

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use common::bin::{empty, put_back, trash};
use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{CoreError, Ctx, TrashKind, restore_into};
use nonlinear_wire::{ColorName, FontRef, InboxFilter, Look, Sides};

fn plain(theme: &str) -> Look {
    Look {
        theme: theme.into(),
        ..common::plain_look()
    }
}

fn with_accent(color: &str) -> Look {
    let mut look = plain("fleece");
    let light = BTreeMap::from([(ColorName::Acc, color.to_owned())]);
    let sides = Sides {
        light,
        ..Sides::default()
    };
    look.own.insert("fleece".into(), sides);
    look
}

#[test]
fn a_look_is_checked_first_and_every_change_of_it_can_be_taken_back() {
    let b = Bench::new();
    let agent = b.agent("agent-a", "one");
    let mine = with_accent("#123456");
    for refused in [
        b.store.set_look(&agent.ctx(), &mine).err(),
        b.store.save_look(&agent.ctx(), "Mine", &mine).err(),
        b.store.add_font(&agent.ctx(), "00", "a.ttf").err(),
    ] {
        assert!(matches!(refused, Some(CoreError::Forbidden(_))));
    }
    for bad in ["red", "#12345", "#12345g", "#123456; }"] {
        assert!(
            b.store.set_look(&owner_ctx(), &with_accent(bad)).is_err(),
            "{bad}"
        );
    }
    let in_its_place = b
        .store
        .set_pref(&owner_ctx(), "look", serde_json::json!({}));
    assert!(in_its_place.is_err(), "nobody writes past the check");
    assert_eq!(b.store.look().unwrap(), None);

    // A name from a newer version stays, and a look that is there already is no change.
    let first = b
        .store
        .set_look(&owner_ctx(), &plain("a-later-one"))
        .unwrap();
    let second = b.store.set_look(&owner_ctx(), &mine).unwrap();
    assert!(b.store.set_look(&owner_ctx(), &mine).unwrap().is_empty());
    let back = b.store.undo(&owner_ctx(), second[0], None).unwrap();
    assert_eq!(b.store.look().unwrap(), Some(plain("a-later-one")));
    b.store.undo(&owner_ctx(), back.events[0], None).unwrap();
    assert_eq!(b.store.look().unwrap(), Some(mine.clone()));
    // An older step asks first, because another look would go.
    let asks = b.store.undo(&owner_ctx(), first[0], None).err();
    let Some(CoreError::ChangedSince { shown, .. }) = asks else {
        panic!("{asks:?}");
    };
    b.store.undo(&owner_ctx(), first[0], Some(&shown)).unwrap();
    assert_eq!(b.store.look().unwrap(), None);

    let id = b
        .store
        .save_look(&owner_ctx(), "Rainy Sunday", &mine)
        .unwrap();
    let twice = b
        .store
        .save_look(&owner_ctx(), "rainy sunday", &plain("fleece"));
    assert!(twice.is_err());
    let renamed = b.store.rename_look(&owner_ctx(), id, "Monday").unwrap();
    b.store.undo(&owner_ctx(), renamed[0], None).unwrap();
    trash(&b, TrashKind::Look, id);
    assert!(b.store.looks().unwrap().saved.is_empty());
    let event = common::bin::trashed(&b)[0].event;
    let other = b
        .store
        .save_look(&owner_ctx(), "rainy sunday", &mine)
        .unwrap();
    assert!(matches!(
        b.store
            .put_back(&owner_ctx(), TrashKind::Look, &id.to_string()),
        Err(CoreError::Invalid(_))
    ));
    assert!(matches!(
        b.store.undo(&owner_ctx(), event, None),
        Err(CoreError::Invalid(_))
    ));
    b.store.rename_look(&owner_ctx(), other, "Monday").unwrap();
    put_back(&b, TrashKind::Look, id);
    let saved = b.store.looks().unwrap().saved;
    assert_eq!(
        (saved[0].name.as_str(), &saved[0].look),
        ("Rainy Sunday", &mine)
    );
    trash(&b, TrashKind::Look, id);
    empty(&b, &[(TrashKind::Look, &id)]);
    assert!(
        b.store
            .put_back(&owner_ctx(), TrashKind::Look, &id.to_string())
            .is_err()
    );
}

fn kept(top: &Path, sha: &str) -> PathBuf {
    top.join("files").join(&sha[..2]).join(sha)
}

/// Whoever adds a font throws the download away. So its file is in every backup, also while the
/// font is in the trash, and nothing clears it up for a file that nobody attached.
#[test]
fn the_files_of_a_font_are_as_safe_as_attached_ones() {
    let b = Bench::new();
    let one = common::font_file();
    // Another file of the same family: only what its last byte says is something else.
    let mut other = one.clone();
    other.push(0);
    let send = |bytes: &[u8]| b.store.save_blob(&owner_ctx(), bytes).unwrap().0;
    let shas = [send(&one), send(&other)];
    let font = b
        .store
        .add_font(&owner_ctx(), &shas[0], "Lexend.ttf")
        .unwrap();
    assert_eq!(
        b.store
            .add_font(&owner_ctx(), &shas[1], "Bold.ttf")
            .unwrap(),
        font
    );
    assert_eq!(
        b.store
            .add_font(&owner_ctx(), &shas[1], "Bold.ttf")
            .unwrap(),
        font
    );
    let its = &b.store.looks().unwrap().fonts[0];
    assert_eq!((its.name.as_str(), its.files.len()), ("Lexend", 2));
    let read_only = Ctx {
        actor: nonlinear_core::Actor::ReadOnly,
        session: None,
        request_id: None,
    };
    let kept_away = || b.store.outside_chats(&read_only, &shas[0], false);
    assert!(kept_away().is_err());
    let text = send(b"Not a font at all");
    let refused = b
        .store
        .add_font(&owner_ctx(), &text, "notes.ttf")
        .err()
        .unwrap();
    assert!(refused.to_string().contains("isn't a font"), "{refused}");

    let mut look = plain("fleece");
    let own = FontRef::Own(font);
    look.fonts.insert(nonlinear_wire::FontJob::App, own);
    b.store.set_look(&owner_ctx(), &look).unwrap();
    trash(&b, TrashKind::Font, font);
    b.clock.advance(3 * 24 * 60 * 60_000);
    b.store.forget_unattached().unwrap();
    let there = |top: &Path| shas.each_ref().map(|sha| kept(top, sha).exists());
    assert_eq!(there(b.dir.path()), [true, true]);
    assert!(!kept(b.dir.path(), &text).exists(), "what is no font goes");

    let backup = b.store.back_up().unwrap();
    assert_eq!(there(&b.dir.path().join("backups")), [true, true]);
    let new = tempfile::tempdir().unwrap();
    let folder = new.path().join("data");
    restore_into(&backup.dir, &folder).unwrap();
    assert_eq!(there(&folder), [true, true], "a backup brings them along");
    let again = common::bin::open(&folder);
    again
        .put_back(&owner_ctx(), TrashKind::Font, &font.to_string())
        .unwrap();
    assert_eq!(again.looks().unwrap().fonts[0].files.len(), 2);
    assert_eq!(again.look().unwrap(), Some(look.clone()));

    // One of them is attached to an issue as well. Only the other one goes with the font.
    let issue = b.issue("One");
    common::bin::attach(&b, &owner_ctx(), &issue, "Lexend.ttf", &one);
    kept_away().unwrap();
    empty(&b, &[(TrashKind::Font, &font)]);
    assert_eq!(there(b.dir.path()), [true, false]);
    assert_eq!(
        b.store.look().unwrap(),
        Some(look),
        "it shows the usual one"
    );
}

/// Nobody sees that the file of a font is gone: the window shows the usual font. So the backup has
/// to say it, as it does of every other file.
#[test]
fn a_lost_or_mended_file_of_a_font_is_told_of() {
    let b = Bench::new();
    let font = common::own_font(&b);
    b.store
        .rename_font(&owner_ctx(), font, "Private name")
        .unwrap();
    let sha = b.store.looks().unwrap().fonts[0].files[0].sha.clone();
    let file = kept(b.dir.path(), &sha);
    let said = |b: &Bench| -> String {
        let asks = b.store.open_asks().unwrap().into_iter();
        asks.map(|ask| ask.question).collect()
    };
    let line = format!("\n> a file for font {font}\n");
    let bytes = std::fs::read(&file).unwrap();
    std::fs::remove_file(&file).unwrap();
    b.store.back_up().unwrap();
    assert!(said(&b).contains(&line), "{}", said(&b));
    assert!(!said(&b).contains("Private name"));

    std::fs::write(&file, &bytes).unwrap();
    b.clock.advance(60 * 60_000);
    b.store.back_up().unwrap();
    assert!(!said(&b).contains(&line), "{}", said(&b));
    std::fs::remove_file(&file).unwrap();
    b.clock.advance(60 * 60_000);
    b.store.back_up().unwrap();
    assert!(file.exists(), "it is put back from the backup before");
    let told = format!(
        "{} {:?}",
        said(&b),
        b.store.inbox(InboxFilter::Everything, None, 50).unwrap()
    );
    assert!(told.contains(&format!("a file for font {font}")), "{told}");
    assert!(!told.contains("Private name"));
}
