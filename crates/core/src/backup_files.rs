//! The attachments among the backups. Each backup folder keeps every one of them
//! once, for all its snapshots. One that went bad there is mended, and one that
//! can't be is told by name.

use std::collections::BTreeSet;
use std::path::Path;

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::asks::add_notice;
use crate::backup_make::{Made, Order};
use crate::backup_notices::{NOT_COPIED, NOT_PUT_BACK, over, raise, works_again};
use crate::brief::shown_safely;
use crate::files::{StoredFile, checked_copy, copy_kept, file_of_chat, is_kept, is_whole};
use crate::issues::{quoted, quoted_from};
use crate::views::file_is_outside;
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
    mend: &mut BTreeSet<String>,
) -> Result<BTreeSet<String>, CoreError> {
    let mut seen = BTreeSet::new();
    let mut missing = BTreeSet::new();
    for file in files {
        if !seen.insert(file.sha.clone()) {
            continue;
        }
        let read = order.doubted.contains(&file.sha) || is_due(&file.sha, order.now);
        let has = |top: &Path, read| {
            is_kept(top, &file.sha, file.size) && (!read || is_whole(top, &file.sha))
        };
        let bad = order.live.is_some_and(|dir| !has(dir, read));
        if !has(order.top, read || bad) && !(order.fetch)(&file.sha)? {
            missing.insert(file.sha);
        } else if bad {
            mend.insert(file.sha);
        }
    }
    Ok(missing)
}

/// Each hour has two of the 256 beginnings, so all have a turn within a week.
/// Stepping by 23 each day reaches them all even on a Mac used at the same hour each day.
fn is_due(sha: &str, now: Ms) -> bool {
    let turn = (now.div_euclid(HOUR) - now.div_euclid(DAY)).rem_euclid(128);
    sha.starts_with(&format!("{turn:02x}")) || sha.starts_with(&format!("{:02x}", turn + 128))
}

/// The hashes of the attachments that the last copies lack. It is kept from one
/// backup to the next, because a file that went bad isn't read every hour, and
/// would seem whole again in the hours between.
#[derive(Debug, Default, PartialEq, Serialize, Deserialize)]
pub(crate) struct Lacking {
    first: BTreeSet<String>,
    /// A good backup exists, but the live file could not be put back.
    #[serde(default, skip_serializing_if = "BTreeSet::is_empty")]
    live: BTreeSet<String>,
    /// In the second folder, when it could last be reached.
    second: BTreeSet<String>,
    /// Those of them that the owner was last told of.
    told: BTreeSet<String>,
    /// The second copy from just before going back, until its result is saved.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) pending: Option<(Ms, u32)>,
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
        self.first
            .union(&self.second)
            .chain(&self.live)
            .cloned()
            .collect()
    }

    /// The names of those to tell of, each with the issue it is on, and whether it is
    /// from outside.
    fn names(
        hashes: &BTreeSet<String>,
        conn: &Connection,
    ) -> Result<Vec<(String, bool)>, CoreError> {
        let mut found = conn.prepare(&format!(
            "SELECT DISTINCT a.id, a.name, t.prefix || '-' || i.number, {}
             FROM json_each(?1) lacking
             JOIN attachment_versions v ON v.sha = lacking.value
             JOIN attachments a ON a.id = v.attachment_id
             LEFT JOIN issues i ON i.id = a.issue_id
             LEFT JOIN teams t ON t.id = i.team_id
             ORDER BY a.id",
            file_is_outside("a")
        ))?;
        let rows = found.query_map([serde_json::to_string(hashes)?], |r| {
            let name: String = r.get(1)?;
            let named = match r.get::<_, Option<String>>(2)? {
                Some(issue) => format!("{name} ({issue})"),
                None => name,
            };
            Ok((named, r.get(3)?))
        })?;
        let mut names: Vec<(String, bool)> = rows.collect::<Result<_, _>>()?;
        // A file of a chat is told of by its chat and never by its name: that is the owner's
        // own, and a notice is read by others too.
        let mut found = conn.prepare(
            "SELECT DISTINCT s.chat_id FROM json_each(?1) lacking
             JOIN chat_files f ON f.sha = lacking.value
             JOIN chat_said s ON s.id = f.said_id ORDER BY s.chat_id",
        )?;
        let chats = found.query_map([serde_json::to_string(hashes)?], |r| r.get(0))?;
        for chat in chats {
            names.push((file_of_chat(chat?), false));
        }
        Ok(names)
    }

    pub(crate) fn set_pending(tx: &Tx, pending: Option<(Ms, u32)>) -> Result<(), CoreError> {
        let mut lacking = Self::of(tx.conn)?;
        if lacking.pending != pending {
            lacking.pending = pending;
            lacking.keep(tx)?;
        }
        Ok(())
    }

    fn keep(&self, tx: &Tx) -> Result<(), CoreError> {
        tx.conn.execute(
            "INSERT INTO settings(key, value) VALUES(?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![SETTING, serde_json::to_string(self)?],
        )?;
        Ok(())
    }

    fn save(&self, tx: &Tx, before: &Lacking) -> Result<(), CoreError> {
        self.keep(tx)?;
        // How many is enough here. There can be thousands, and the history keeps
        // everything.
        let many = |it: &Lacking| {
            let (first, second, told) = (it.first.len(), it.second.len(), it.told.len());
            json!({ "first": first, "second": second, "told": told })
        };
        tx.event("backup.not_copied", None, many(before), many(self))
    }
}

/// Tells the owner which attachments the last copies lack, or closes the notice.
///
/// `first` and `second` are the hashes that each copy lacks. No `second` means
/// that nobody knows. Then only the first copy counts: it looked into every file
/// that was missing, so it knows when the owner has done what the notice asks
/// for.
pub(crate) fn tell_of_files(
    tx: &Tx,
    made: &Made,
    second: Option<&BTreeSet<String>>,
) -> Result<(), CoreError> {
    let before = Lacking::of(tx.conn)?;
    let first = &made.missing;
    let now = Lacking {
        live: made.mend.clone(),
        pending: before.pending,
        first: first.clone(),
        second: second.unwrap_or(&before.second).clone(),
        told: first
            .difference(&made.mend)
            .chain(second.into_iter().flatten())
            .cloned()
            .collect(),
    };
    if now != before {
        now.save(tx, &before)?;
    }
    if now.live.is_empty() {
        works_again(tx, &NOT_PUT_BACK)?;
    } else {
        let names = Lacking::names(&now.live, tx.conn)?;
        raise(tx, &NOT_PUT_BACK, &NOT_PUT_BACK.listing(&lines(&names)))?;
    }
    if now.told != before.told {
        // What the owner has heard of were others.
        over(tx, &NOT_COPIED)?;
    }
    let names = Lacking::names(&now.told, tx.conn)?;
    if names.is_empty() {
        works_again(tx, &NOT_COPIED)
    } else {
        raise(tx, &NOT_COPIED, &text(&names))
    }
}

fn text(names: &[(String, bool)]) -> String {
    NOT_COPIED.listing(&lines(names))
}

fn lines(names: &[(String, bool)]) -> String {
    let mut lines: Vec<String> = names
        .iter()
        .take(NAMED)
        .map(|(name, outside)| quoted_from(&shown_safely(name), *outside))
        .collect();
    if let more @ 1.. = names.len().saturating_sub(NAMED) {
        lines.push(format!("And {more} more."));
    }
    lines.join("\n")
}

/// The words of such a notice with something else in the place of a file's name, wherever
/// that is the whole name of what a line is about.
pub(crate) fn without_name(notice: &str, name: &str, instead: &str) -> String {
    let named = quoted("", &shown_safely(&format!("{name}:")));
    let named = named.trim_end_matches(':');
    // The file, and the issue that it was on.
    let is_whole = |rest: &str| {
        let on = rest.strip_prefix(" (").and_then(|on| on.strip_suffix(')'));
        let on = on.and_then(|on| on.split_once('-'));
        rest.is_empty()
            || on.is_some_and(|(prefix, number)| {
                let digits = !number.is_empty() && number.bytes().all(|b| b.is_ascii_digit());
                digits && prefix.bytes().all(|b| b.is_ascii_alphanumeric())
            })
    };
    let mut left = String::new();
    let mut from = 0;
    for (at, _) in notice.match_indices(named) {
        let rest = notice[at + named.len()..].lines().next().unwrap_or("");
        let begins = at == 0 || notice[..at].ends_with('\n');
        if begins && at >= from && is_whole(rest) {
            left += &notice[from..at];
            left += &quoted("", instead);
            from = at + named.len();
        }
    }
    left + &notice[from..]
}

impl Store {
    /// The first copy has its name by now. Only what it couldn't supply needs
    /// another look on the second disk. Never wait for that disk with a lock held.
    pub(crate) fn mend_files(
        &self,
        first: &mut Made,
        from: &Path,
        second: bool,
    ) -> Result<(), CoreError> {
        let mut gone = BTreeSet::new();
        let mut damaged = BTreeSet::new();
        first.mend.retain(|sha| {
            if first.missing.contains(sha) != second || !self.is_in_place() || self.is_going_back()
            {
                return true;
            }
            let Ok(Some(copy)) = checked_copy(from, self.dir(), sha) else {
                return true;
            };
            let mut still_bad = true;
            let put_back = || {
                if !self.is_in_place() || self.is_going_back() {
                    return;
                }
                if !is_whole(self.dir(), sha) {
                    let Ok(kept) = self.put_file_back(copy, sha) else {
                        return;
                    };
                    if kept {
                        damaged.insert(sha.clone());
                    } else {
                        gone.insert(sha.clone());
                    }
                }
                // Somebody may have put it back while the second disk was busy.
                still_bad = false;
                if second && copy_kept(self.dir(), &self.backups(), sha).unwrap_or(false) {
                    first.missing.remove(sha);
                }
            };
            if second {
                self.while_no_first_copy(put_back);
            } else {
                put_back();
            }
            still_bad
        });
        if gone.is_empty() && damaged.is_empty() {
            return Ok(());
        }
        self.write(&crate::store::SYSTEM, "backup.told", &(), |tx| {
            let mut text = String::from("Nonlinear put back these files from a backup.");
            for (hashes, why) in [(&gone, "missing"), (&damaged, "damaged")] {
                if !hashes.is_empty() {
                    let names = Lacking::names(hashes, tx.conn)?;
                    text.push_str(&format!("\nThese were {why}:\n{}", lines(&names)));
                }
            }
            if !damaged.is_empty() {
                text.push_str(
                    "\nThe old files are in “damaged” inside “files” in the data folder.",
                );
            }
            add_notice(tx, &text)
        })
    }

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
