//! The attachments among the backups. Each backup folder keeps every one of them
//! once, for all its snapshots. One that went bad there is mended, and one that
//! can't be is told by name.

use std::collections::BTreeSet;
use std::path::Path;

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::backup_make::{Order, StoredFile};
use crate::backup_notices::{NOT_COPIED, over, raise, works_again};
use crate::brief::shown_safely;
use crate::files::{copy_kept, is_kept, is_whole};
use crate::issues::quoted;
use crate::{CoreError, Ms, Store, Tx};

const HOUR: Ms = 60 * 60_000;
const DAY: Ms = 24 * HOUR;
const SETTING: &str = "backup.not_copied";
/// How many files a notice names.
const NAMED: usize = 10;

/// Brings the attachments of a snapshot into the files of its backup folder, but
/// for those that are there already. Gives back the hashes of the ones that are
/// neither there nor to be had.
pub(crate) fn copy_files(
    files: Vec<StoredFile>,
    order: &Order,
) -> Result<BTreeSet<String>, CoreError> {
    let mut seen = BTreeSet::new();
    let mut missing = BTreeSet::new();
    for file in files {
        if seen.insert(file.sha.clone()) && !has(order, &file) && !(order.fetch)(&file.sha)? {
            missing.insert(file.sha);
        }
    }
    Ok(missing)
}

/// Whether a file is there already. Reading all of them each time would take too
/// long, so mostly its size has to do.
fn has(order: &Order, file: &StoredFile) -> bool {
    let read = order.doubted.contains(&file.sha) || is_due(&file.sha, order.now);
    is_kept(order.top, &file.sha, file.size) && (!read || is_whole(order.top, &file.sha))
}

/// Whether it is a file's turn to be read again. Each hour has the hashes that
/// begin with its own two digits, so that on a Mac that is always on all have had
/// theirs after 12 days.
///
/// The days are taken off for a Mac that is on for a few hours each day. The
/// hours alone go up by 24 from one day to the next, which divides too well into
/// 256: some files would never have a turn. By 23 a day, all of them do.
fn is_due(sha: &str, now: Ms) -> bool {
    let turn = (now.div_euclid(HOUR) - now.div_euclid(DAY)).rem_euclid(256);
    sha.starts_with(&format!("{turn:02x}"))
}

/// The hashes of the attachments that the last copies lack. It is kept from one
/// backup to the next, because a file that went bad isn't read every hour, and
/// would seem whole again in the hours between.
#[derive(Debug, Default, PartialEq, Serialize, Deserialize)]
pub(crate) struct Lacking {
    first: BTreeSet<String>,
    /// In the second folder, when it could last be reached.
    second: BTreeSet<String>,
    /// Those of them that the owner was last told of.
    told: BTreeSet<String>,
}

impl Lacking {
    pub(crate) fn of(conn: &Connection) -> Result<Lacking, CoreError> {
        let value: Option<String> = conn
            .query_row(
                "SELECT value FROM settings WHERE key = ?1",
                [SETTING],
                |r| r.get(0),
            )
            .optional()?;
        // Not worth failing a backup for.
        Ok(value
            .and_then(|value| serde_json::from_str(&value).ok())
            .unwrap_or_default())
    }

    /// All that are known, to be looked into next time.
    pub(crate) fn all(&self) -> BTreeSet<String> {
        self.first.union(&self.second).cloned().collect()
    }

    /// The names of those to tell of, each with the issue it is on.
    fn names(&self, conn: &Connection) -> Result<Vec<String>, CoreError> {
        let mut found = conn.prepare(
            "SELECT DISTINCT a.id, a.name, t.prefix || '-' || i.number
             FROM json_each(?1) lacking
             JOIN attachment_versions v ON v.sha = lacking.value
             JOIN attachments a ON a.id = v.attachment_id
             LEFT JOIN issues i ON i.id = a.issue_id
             LEFT JOIN teams t ON t.id = i.team_id
             ORDER BY a.id",
        )?;
        let rows = found.query_map([serde_json::to_string(&self.told)?], |r| {
            let name: String = r.get(1)?;
            Ok(match r.get::<_, Option<String>>(2)? {
                Some(issue) => format!("{name} ({issue})"),
                None => name,
            })
        })?;
        Ok(rows.collect::<Result<_, _>>()?)
    }
}

/// What there is to tell about the attachments after a backup.
pub(crate) struct FilesNews {
    before: Lacking,
    now: Lacking,
    /// The notice, if any are missing.
    pub text: Option<String>,
}

impl FilesNews {
    /// `first` and `second` are the hashes that each copy lacks. No `second`
    /// means that nobody knows. Then only the first copy counts: it looked into
    /// every file that was missing, so it knows when the owner has done what the
    /// notice asks for.
    pub(crate) fn of(
        conn: &Connection,
        first: &BTreeSet<String>,
        second: Option<&BTreeSet<String>>,
    ) -> Result<FilesNews, CoreError> {
        let before = Lacking::of(conn)?;
        let now = Lacking {
            first: first.clone(),
            second: second.unwrap_or(&before.second).clone(),
            told: first
                .iter()
                .chain(second.into_iter().flatten())
                .cloned()
                .collect(),
        };
        let names = now.names(conn)?;
        Ok(FilesNews {
            before,
            now,
            text: (!names.is_empty()).then(|| text(&names)),
        })
    }

    pub(crate) fn tell(&self, tx: &Tx) -> Result<(), CoreError> {
        if self.now != self.before {
            self.save(tx)?;
        }
        if self.now.told != self.before.told {
            // What the owner has heard of were others.
            over(tx, &NOT_COPIED)?;
        }
        match &self.text {
            Some(text) => raise(tx, &NOT_COPIED, text),
            None => works_again(tx, &NOT_COPIED),
        }
    }

    fn save(&self, tx: &Tx) -> Result<(), CoreError> {
        tx.conn.execute(
            "INSERT INTO settings(key, value) VALUES(?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![SETTING, serde_json::to_string(&self.now)?],
        )?;
        // How many is enough here. There can be thousands, and the history keeps
        // everything.
        let many = |it: &Lacking| {
            let (first, second, told) = (it.first.len(), it.second.len(), it.told.len());
            json!({ "first": first, "second": second, "told": told })
        };
        tx.event(
            "backup.not_copied",
            None,
            many(&self.before),
            many(&self.now),
        )
    }
}

fn text(names: &[String]) -> String {
    let mut lines: Vec<String> = names
        .iter()
        .take(NAMED)
        .map(|name| quoted("", &shown_safely(name)))
        .collect();
    if let more @ 1.. = names.len().saturating_sub(NAMED) {
        lines.push(format!("And {more} more."));
    }
    NOT_COPIED.listing(&lines.join("\n"))
}

impl Store {
    /// Brings one file to the second backup folder, from the first one, or from
    /// the live files if it went bad there. These mend the first one too.
    pub(crate) fn fetch_for_second(&self, top: &Path, sha: &str) -> Result<bool, CoreError> {
        let backups = self.backups();
        if copy_kept(&backups, top, sha)? {
            return Ok(true);
        }
        self.while_no_first_copy(|| {
            // The first folder's own trouble is found and told by the next backup.
            let _ = copy_kept(self.dir(), &backups, sha);
        });
        copy_kept(self.dir(), top, sha)
    }
}

#[cfg(test)]
#[path = "backup_files_tests.rs"]
mod backup_files_tests;
