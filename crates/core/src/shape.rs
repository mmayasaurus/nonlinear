//! The shape of a database: its tables, its indexes and its guards.
//!
//! The number in a database says how many table files it has had. It doesn't say that they were
//! the same files as here: before 2026-12-30 they were changed in place. So a start
//! compares two things before it writes anything. All that the files make has to be in the
//! database, as they make it. And the database has a note of what the files made that built it,
//! a short mark. What somebody else put in there as well is theirs, and no reason to refuse it.
//!
//! Each file has its line in `FROZEN`. A test fails if one of them is changed: every change is a
//! new numbered file.

use std::collections::BTreeMap;
use std::sync::OnceLock;

use nonlinear_wire::hex;
use rusqlite::{Connection, OptionalExtension, params};
use rusqlite_migration::Migrations;
use sha2::{Digest, Sha256};

use crate::CoreError;
use crate::store::MIGRATIONS;
use crate::table_files::TableFile;

/// Where a database keeps the mark of the files that built it.
const MARK: &str = "shape";

/// For each released step in order, the SHA-256 of the SQL file (including starting data)
/// and the mark of the shape after all steps through this one (including their Rust parts).
/// For a new file, append ("7a5ebe342c968a10fc4f43f21946f8bede222ba4e800fcaaaab5889d41776917", "03b2e94406cb24dd8ce62e6bf0377473298710e0d8e6e5fa8d9fc4083824b7fd"), run `cargo test -p nonlinear-core --lib
/// a_frozen_table_file_never_changes` and copy the pair on the left into that line.
#[cfg(test)]
const FROZEN: &[(&str, &str)] = &[
    (
        "7a5ebe342c968a10fc4f43f21946f8bede222ba4e800fcaaaab5889d41776917",
        "03b2e94406cb24dd8ce62e6bf0377473298710e0d8e6e5fa8d9fc4083824b7fd",
    ),
    (
        "80faef027ea5dceb00039839503ee1578b48fc6a500701cfd27273dedfd1a61e",
        "00345cc3f4f6e36dc359a5e3959b21a9a0e852f4d6caff77baf4e49fe846f114",
    ),
    (
        "73d51be04086ef90315586934dcf49b3b188b8e1c303220cfb63b6fc0bd55a48",
        "94909f29cd60335be1b3cdb2e4ff29a8dfed483f326afd70ef06762cd5b36ee0",
    ),
    (
        "46e7bf547a18db81aadef63c01c443653ec3ae67b571050c34e74db247372545",
        "967d3e4d021dcdc94b54545f7c1ad4e48a26e77faf2b3e7f91b60af9cf3ae776",
    ),
    (
        "2d04d4a618e863bbd2d6c940ee38dde3318302166adb554cd036c9d9372ee58d",
        "267885c9c76e1e6e80aa933288b14bf10b3da2e5a401bb81ae82d7eab08b1722",
    ),
    (
        "db76489adde58ab9d19d0aa6f9c1506155fd7d9bd4adcc1d80ab7be3cd01ecef",
        "b4cad79423abc6e2ccadaac39a9fd316c16f97cef2b25589b6c12e67515e4498",
    ),
    (
        "7fc8dcead6ff3d7164b2c0b4b81b382927b7f4c22f525e7958ef0651ce5df96d",
        "36c40df219c1580bb30a781d9d1c2769fcb26bf640b08b96565c608642b3a2ab",
    ),
    (
        "2446f249937740453174b83010df852f4a651e826c97bc9ac84b6e0206a46e83",
        "0d0a91a09a49b725653036393d2b3e21b78262d0c1b4f294ef8fb61c141813a7",
    ),
    (
        "7def15cfc996294bfb4cd6cff5d9fd5900ce1340ce0377ac1e342d029a1d6140",
        "2252d5331bfb38731b224beabaa206bacd9ab70659bfab143315bc573d5da553",
    ),
    (
        "224432b3f5ede15898426743cbfa88ad13aa050d7b42989ef4b6d6faeba0d542",
        "48f57df1d2b293140ec692895a963e79dddfe0e669276682254a03a169ff2ec0",
    ),
    (
        "55e422bda07cd7af9bf68371952c934f253f9b9aa8a354f111f62735e677a4bf",
        "baeebc3f2d876d71dc05c658ba07b136959e50831e9bd7d745abe94640b8cfec",
    ),
    (
        "e6340f76613c1ab17e189ce91f67008a0daa69897db5db06bbab6ee731ce65a1",
        "66966460c209858f875f57cbadaae468c543767d6b50eeda8395739b652dad6e",
    ),
    (
        "d2401ef129146b8b8e45815662bb1c9796d7025b3997dcb0f6b9b26d6aec53df",
        "640f8dbf36f612753d696df4181141c658dc6c5aa8a95e99df6bbc341c917c0b",
    ),
    (
        "bc882dbf001c5ba2ab3540f7b164b76de0c303ab2d98bd96124ca6e14f603c09",
        "d3988dfc8160bed7d62524f7aea279c88eceada2f4eff7da336bdff50efec395",
    ),
    (
        "c381de62da1e6db19187ac7e19a05447d0822ac6e51ec639931d5d039ff27a5b",
        "9757f3057d8bee6bf57addcd582b4398bdf643951f7a028593d589d0fe2d6c80",
    ),
];

/// Everything in a database by its kind and its name, with the words that made it.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Shape(BTreeMap<(String, String), String>);

impl Shape {
    fn of(conn: &Connection) -> rusqlite::Result<Shape> {
        // Without what SQLite makes for itself. Its version decides how that looks.
        let mut statement = conn.prepare(
            "SELECT type, name, sql FROM sqlite_schema
             WHERE sql IS NOT NULL AND substr(name, 1, 7) <> 'sqlite_'
                 AND name NOT IN (SELECT name FROM pragma_table_list WHERE type = 'shadow')",
        )?;
        let all = statement.query_map([], |r| {
            let sql: String = r.get(2)?;
            Ok(((r.get(0)?, r.get(1)?), without_comments(&sql)))
        })?;
        Ok(Shape(all.collect::<Result<_, _>>()?))
    }

    /// What a database is like after each of these steps. They are made in memory for that, so
    /// a step in Rust may do nothing but use the connection that it is given.
    fn after_each(steps: &[TableFile]) -> Result<Vec<Shape>, CoreError> {
        let mut conn = Connection::open_in_memory()?;
        // A step that rebuilds a table needs the same rules here as on disk.
        conn.pragma_update(None, "foreign_keys", false)?;
        let migrations = Migrations::from_iter(steps.iter().map(TableFile::step));
        let mut shapes = Vec::new();
        for version in 1..=steps.len() {
            migrations.to_version(&mut conn, version)?;
            shapes.push(Shape::of(&conn)?);
        }
        Ok(shapes)
    }

    /// Whether all that belongs into a database of the other shape is in this one, as it is there.
    fn has_all_of(&self, wanted: &Shape) -> bool {
        let mut all = wanted.0.iter();
        all.all(|(what, sql)| self.0.get(what) == Some(sql))
    }

    fn mark(&self) -> String {
        let mut hash = Sha256::new();
        for ((kind, name), sql) in &self.0 {
            for part in [kind, name, sql] {
                hash.update(part);
                hash.update([0]);
            }
        }
        hex(&hash.finalize())
    }
}

/// What a database is like after the first so many of these steps.
fn wanted(version: usize, steps: &[TableFile]) -> Result<Option<Shape>, CoreError> {
    // Making them takes longer than looking at them.
    static OURS: OnceLock<Vec<Shape>> = OnceLock::new();
    let had = &steps[..version.min(steps.len())];
    let ours = had.len() <= MIGRATIONS.len()
        && had
            .iter()
            .zip(MIGRATIONS)
            .all(|(one, our)| one.is_the_same(our));
    if !ours {
        return Ok(Shape::after_each(had)?.pop());
    }
    let ours = match OURS.get() {
        Some(ours) => ours,
        None => {
            let made = Shape::after_each(MIGRATIONS)?;
            OURS.get_or_init(|| made)
        }
    };
    Ok(had.len().checked_sub(1).map(|last| ours[last].clone()))
}

/// The mark that a database has of the files that built it. One from before there was such a
/// mark has none.
fn noted(conn: &Connection) -> rusqlite::Result<Option<String>> {
    let sql = "SELECT value FROM settings WHERE key = ?1";
    conn.query_row(sql, [MARK], |r| r.get(0)).optional()
}

/// Whether the database that `conn` has open is what the first so many of these steps make.
pub(crate) fn is_as_made(
    conn: &Connection,
    version: usize,
    steps: &[TableFile],
) -> Result<bool, CoreError> {
    let Some(wanted) = wanted(version, steps)? else {
        return Ok(Shape::of(conn)?.0.is_empty());
    };
    if !Shape::of(conn)?.has_all_of(&wanted) {
        return Ok(false);
    }
    Ok(noted(conn)?.is_none_or(|mark| mark == wanted.mark()))
}

/// The mark of a database that has had all of these steps. None if there are none.
pub(crate) fn mark_after(steps: &[TableFile]) -> Result<Option<String>, CoreError> {
    Ok(wanted(steps.len(), steps)?.map(|shape| shape.mark()))
}

/// Gives a database this mark. If it has it already, nothing is written.
pub(crate) fn note(conn: &Connection, mark: &Option<String>) -> rusqlite::Result<()> {
    if mark.is_some() && noted(conn)? != *mark {
        conn.execute(
            "INSERT OR REPLACE INTO settings(key, value) VALUES(?1, ?2)",
            params![MARK, mark],
        )?;
    }
    Ok(())
}

/// The words that made something, as SQLite reads them: without comments, and with a space
/// only where two words or two texts would run together. What is in quotes stays as it is.
fn without_comments(sql: &str) -> String {
    let is_word = |c: char| c.is_alphanumeric() || c == '_';
    // Two texts right behind each other are one, with a quote in it.
    let run_together = |before: char, c: char| {
        is_word(before) && is_word(c) || before == c && matches!(c, '\'' | '"' | '`')
    };
    let mut plain = String::new();
    let mut left = sql.chars().peekable();
    // Whether something was left out right before.
    let mut gap = false;
    while let Some(c) = left.next() {
        match (c, left.peek()) {
            ('-', Some('-')) => {
                left.by_ref().find(|c| *c == '\n');
                gap = true;
            }
            ('/', Some('*')) => {
                left.next();
                let mut before = ' ';
                left.by_ref()
                    .find(|c| std::mem::replace(&mut before, *c) == '*' && *c == '/');
                gap = true;
            }
            (c, _) if c.is_whitespace() => gap = true,
            _ => {
                if gap
                    && plain
                        .chars()
                        .next_back()
                        .is_some_and(|before| run_together(before, c))
                {
                    plain.push(' ');
                }
                gap = false;
                plain.push(c);
                let end = match c {
                    '\'' | '"' | '`' => c,
                    '[' => ']',
                    _ => continue,
                };
                // A quote that is doubled ends one text and begins the next.
                for c in left.by_ref() {
                    plain.push(c);
                    if c == end {
                        break;
                    }
                }
            }
        }
    }
    plain
}

#[cfg(test)]
#[path = "shape_tests.rs"]
mod shape_tests;
