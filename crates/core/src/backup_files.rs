//! The attachments among the backups. Each backup folder keeps every one of them
//! once, for all its snapshots. One that went bad there is mended, and one that
//! can't be is told by name.

use std::collections::BTreeSet;
use std::path::Path;
use std::time::Duration;

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::asks::add_notice;
use crate::backup_make::{Made, Order};
use crate::backup_notices::{NOT_COPIED, NOT_PUT_BACK, close_covered, over, raise, works_again};
use crate::brief::shown_safely;
use crate::files::{
    PutBack, PutBackWhy, StoredFile, checked_copy, copy_kept, file_of_chat, is_kept, is_whole,
};
use crate::issues::{quoted, quoted_from};
use crate::views::file_is_outside;
use crate::{CoreError, Ms, Store, Tx};

const HOUR: Ms = 60 * 60_000;
const DAY: Ms = 24 * HOUR;
const SIX_DAYS: Ms = 6 * DAY;
const SETTING: &str = "backup.not_copied";
const READ_PARTS_SETTING: &str = "backup.read_parts";
const DOUBTED_SETTING: &str = "backup.doubted";
const PUT_BACK: &str = "Nonlinear put back these files from a backup.";
/// How long one backup spends reading periodic file parts before leaving the rest for the next.
pub(crate) const READ_BUDGET: Duration = Duration::from_secs(60);
/// How many files a notice names.
const NAMED: usize = 10;

/// Brings the attachments of a snapshot into the files of its backup folder, but
/// for those that are there already. Gives back the hashes of the ones that are
/// neither there nor to be had, and the hash-prefix parts read whole.
pub(crate) fn copy_files(
    files: Vec<StoredFile>,
    order: &Order,
    mend: &mut BTreeSet<String>,
) -> Result<(BTreeSet<String>, Vec<u8>), CoreError> {
    let mut seen = BTreeSet::new();
    let mut unique = Vec::new();
    let mut by_part: [Vec<usize>; 256] = std::array::from_fn(|_| Vec::new());
    let mut other = Vec::new();
    for file in files {
        if !seen.insert(file.sha.clone()) {
            continue;
        }
        let idx = unique.len();
        match part_of(&file.sha) {
            Some(part) => by_part[usize::from(part)].push(idx),
            None => other.push(idx),
        }
        unique.push(file);
    }
    let mut missing = BTreeSet::new();
    let mut check = |file: &StoredFile, read: bool| -> Result<(), CoreError> {
        let has = |top: &Path, read| {
            is_kept(top, &file.sha, file.size) && (!read || is_whole(top, &file.sha))
        };
        let bad = order.live.is_some_and(|dir| !has(dir, read));
        if !has(order.top, read || bad) && !(order.fetch)(&file.sha)? {
            missing.insert(file.sha.clone());
        } else if bad {
            mend.insert(file.sha.clone());
        }
        Ok(())
    };
    let mut read_parts = Vec::new();
    let mut checked_part = [false; 256];
    for part in due_parts(order.read_parts, order.now) {
        if !read_parts.is_empty() && !(order.within_budget)() {
            break;
        }
        for &idx in &by_part[usize::from(part)] {
            check(&unique[idx], true)?;
        }
        checked_part[usize::from(part)] = true;
        read_parts.push(part);
    }
    for (part, indices) in by_part.iter().enumerate() {
        if checked_part[part] {
            continue;
        }
        for &idx in indices {
            let file = &unique[idx];
            check(file, order.doubted.contains(&file.sha))?;
        }
    }
    for idx in other {
        let file = &unique[idx];
        check(file, order.doubted.contains(&file.sha))?;
    }
    Ok((missing, read_parts))
}

fn part_of(sha: &str) -> Option<u8> {
    let prefix = sha.get(..2)?;
    u8::from_str_radix(prefix, 16).ok()
}

/// Which of the 256 hash-prefix parts are due to be read whole at `now`: every part
/// older than six days (or never read, or stamped in the future), oldest first, and
/// otherwise always the single oldest part.
pub(crate) fn due_parts(last: &[Option<Ms>; 256], now: Ms) -> Vec<u8> {
    let stale = |at: Option<Ms>| match at {
        None => true,
        Some(at) => at > now || now.saturating_sub(at) >= SIX_DAYS,
    };
    let mut due: Vec<(Option<Ms>, u8)> = last
        .iter()
        .enumerate()
        .filter(|(_, at)| stale(**at))
        .map(|(part, at)| (*at, part as u8))
        .collect();
    if !due.is_empty() {
        due.sort_unstable();
        return due.into_iter().map(|(_, part)| part).collect();
    }
    let oldest = last
        .iter()
        .enumerate()
        .min_by_key(|(part, at)| (**at, *part))
        .map_or(0, |(part, _)| part as u8);
    vec![oldest]
}

fn empty_parts() -> Vec<Option<Ms>> {
    vec![None; 256]
}

fn as_parts(values: &[Option<Ms>]) -> [Option<Ms>; 256] {
    let mut out = [None; 256];
    for (slot, value) in out.iter_mut().zip(values.iter().copied()) {
        *slot = value;
    }
    out
}

/// When each of the 256 hash-prefix parts was last read whole, for each backup folder.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub(crate) struct ReadParts {
    #[serde(default = "empty_parts")]
    first: Vec<Option<Ms>>,
    #[serde(default = "empty_parts")]
    second: Vec<Option<Ms>>,
}

impl Default for ReadParts {
    fn default() -> Self {
        ReadParts {
            first: empty_parts(),
            second: empty_parts(),
        }
    }
}

impl ReadParts {
    pub(crate) fn of(conn: &Connection) -> ReadParts {
        let value: Option<String> = conn
            .query_row(
                "SELECT value FROM settings WHERE key = ?1",
                [READ_PARTS_SETTING],
                |r| r.get(0),
            )
            .optional()
            .ok()
            .flatten();
        value
            .and_then(|value| serde_json::from_str(&value).ok())
            .unwrap_or_default()
    }

    pub(crate) fn first(&self) -> [Option<Ms>; 256] {
        as_parts(&self.first)
    }

    pub(crate) fn second(&self) -> [Option<Ms>; 256] {
        as_parts(&self.second)
    }

    pub(crate) fn record(tx: &Tx, second: bool, parts: &[u8], now: Ms) -> Result<(), CoreError> {
        if parts.is_empty() {
            return Ok(());
        }
        let mut all = Self::of(tx.conn);
        let target = if second {
            &mut all.second
        } else {
            &mut all.first
        };
        if target.len() < 256 {
            target.resize(256, None);
        }
        for &part in parts {
            target[usize::from(part)] = Some(now);
        }
        all.keep(tx)
    }

    /// They say when the files of that day were read, and others can be there now.
    pub(crate) fn forget(tx: &Tx) -> Result<(), CoreError> {
        tx.conn
            .execute("DELETE FROM settings WHERE key = ?1", [READ_PARTS_SETTING])?;
        Ok(())
    }

    pub(crate) fn clear_second(tx: &Tx) -> Result<(), CoreError> {
        let mut all = Self::of(tx.conn);
        if all.second.iter().any(Option::is_some) {
            all.second = empty_parts();
            all.keep(tx)?;
        }
        Ok(())
    }

    fn keep(&self, tx: &Tx) -> Result<(), CoreError> {
        tx.conn.execute(
            "INSERT INTO settings(key, value) VALUES(?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![READ_PARTS_SETTING, serde_json::to_string(self)?],
        )?;
        Ok(())
    }
}

/// Hashes of damaged files noticed when somebody tried to read or attach them, waiting for
/// the next backup to read them whole regardless of their turn.
pub(crate) fn load_doubted(conn: &Connection) -> BTreeSet<String> {
    let value: Option<String> = conn
        .query_row(
            "SELECT value FROM settings WHERE key = ?1",
            [DOUBTED_SETTING],
            |r| r.get(0),
        )
        .optional()
        .ok()
        .flatten();
    value
        .and_then(|value| serde_json::from_str(&value).ok())
        .unwrap_or_default()
}

pub(crate) fn add_doubted(tx: &Tx, sha: &str) -> Result<(), CoreError> {
    let mut doubted = load_doubted(tx.conn);
    if doubted.insert(sha.to_owned()) {
        tx.conn.execute(
            "INSERT INTO settings(key, value) VALUES(?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![DOUBTED_SETTING, serde_json::to_string(&doubted)?],
        )?;
    }
    Ok(())
}

pub(crate) fn forget_doubted(tx: &Tx, checked: &BTreeSet<String>) -> Result<(), CoreError> {
    if checked.is_empty() {
        return Ok(());
    }
    let mut doubted = load_doubted(tx.conn);
    let before = doubted.len();
    doubted.retain(|sha| !checked.contains(sha));
    if doubted.len() == before {
        return Ok(());
    }
    if doubted.is_empty() {
        tx.conn
            .execute("DELETE FROM settings WHERE key = ?1", [DOUBTED_SETTING])?;
    } else {
        tx.conn.execute(
            "INSERT INTO settings(key, value) VALUES(?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![DOUBTED_SETTING, serde_json::to_string(&doubted)?],
        )?;
    }
    Ok(())
}

/// Files that a backup already put back on disk, kept until a notice about them is saved.
#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub(crate) struct Mended {
    pub(crate) gone: BTreeSet<String>,
    pub(crate) damaged: BTreeSet<String>,
}

impl Mended {
    pub(crate) fn is_empty(&self) -> bool {
        self.gone.is_empty() && self.damaged.is_empty()
    }

    pub(crate) fn extend(&mut self, gone: BTreeSet<String>, damaged: BTreeSet<String>) {
        self.gone.extend(gone);
        self.damaged.extend(damaged);
    }

    pub(crate) fn remove(&mut self, told: &Mended) {
        for sha in &told.gone {
            self.gone.remove(sha);
        }
        for sha in &told.damaged {
            self.damaged.remove(sha);
        }
    }
}

/// The hashes of the attachments that the last copies lack. It is kept from one
/// backup to the next, because a file that went bad isn't read every hour, and
/// would seem whole again in the hours between.
#[derive(Debug, Default, Clone, PartialEq, Serialize, Deserialize)]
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

    /// Updates the stored hashes without touching `pending` or adding a history row.
    pub(crate) fn keep_fields(&self, tx: &Tx) -> Result<(), CoreError> {
        let mut current = Self::of(tx.conn)?;
        current.first = self.first.clone();
        current.live = self.live.clone();
        current.second = self.second.clone();
        current.told = self.told.clone();
        current.keep(tx)
    }

    fn counts(it: &Lacking) -> (usize, usize) {
        (it.first.len(), it.second.len())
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
///
/// Returns `Some(now)` when internal tracking changed without changing the counts shown in
/// the history, so the caller saves it without adding a meaningless history row.
pub(crate) fn tell_of_files(
    tx: &Tx,
    made: &Made,
    second: Option<&BTreeSet<String>>,
) -> Result<Option<Lacking>, CoreError> {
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
    let mut keep_silently = None;
    if now != before {
        if Lacking::counts(&now) != Lacking::counts(&before) {
            now.save(tx, &before)?;
        } else {
            keep_silently = Some(now.clone());
        }
    }
    if now.live.is_empty() {
        works_again(tx, &NOT_PUT_BACK)?;
    } else {
        let names = Lacking::names(&now.live, tx.conn)?;
        if names.is_empty() {
            works_again(tx, &NOT_PUT_BACK)?;
        } else {
            let advice = made
                .mend_why
                .map_or(NOT_PUT_BACK.advice, PutBackWhy::advice);
            raise(
                tx,
                &NOT_PUT_BACK,
                &NOT_PUT_BACK.listing_with(&lines(&names), advice),
            )?;
        }
    }
    if now.told != before.told {
        // What the owner has heard of were others.
        over(tx, &NOT_COPIED)?;
    }
    let names = Lacking::names(&now.told, tx.conn)?;
    if names.is_empty() {
        works_again(tx, &NOT_COPIED)?;
    } else {
        raise(tx, &NOT_COPIED, &text(&names))?;
    }
    Ok(keep_silently)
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
    ///
    /// Trouble saving the notice never fails the backup: what was mended is remembered
    /// until a notice about it is saved.
    pub(crate) fn mend_files(&self, first: &mut Made, from: &Path, second: bool) {
        let mut gone = BTreeSet::new();
        let mut damaged = BTreeSet::new();
        let mut why = None;
        first.mend.retain(|sha| {
            if first.missing.contains(sha) != second || !self.is_in_place() || self.is_going_back()
            {
                return true;
            }
            let copy = match checked_copy(from, self.dir(), sha) {
                Ok(Some(copy)) => copy,
                Ok(None) => {
                    why.get_or_insert(if second {
                        PutBackWhy::SecondUnavailable
                    } else {
                        PutBackWhy::FirstUnavailable
                    });
                    return true;
                }
                Err(error) => {
                    why.get_or_insert(PutBackWhy::from_core_error(&error));
                    return true;
                }
            };
            let mut still_bad = true;
            let put_back = || {
                if !self.is_in_place() || self.is_going_back() {
                    return;
                }
                if !is_whole(self.dir(), sha) {
                    match self.put_file_back(copy, sha) {
                        Ok(PutBack::Replaced) => {
                            damaged.insert(sha.clone());
                        }
                        Ok(PutBack::Restored) => {
                            gone.insert(sha.clone());
                        }
                        Ok(PutBack::Unneeded) => {
                            still_bad = false;
                            first.missing.remove(sha);
                            return;
                        }
                        Err(reason) => {
                            if reason != PutBackWhy::Stopped {
                                why.get_or_insert(reason);
                            }
                            return;
                        }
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
        if let Some(reason) = why {
            first.mend_why.get_or_insert(reason);
        }
        if !gone.is_empty() || !damaged.is_empty() {
            self.remember_mended(gone, damaged);
            let _ = self.tell_mended();
        }
    }

    /// Saves a notice about files that were put back from a backup, closing any older open
    /// notice about the same files. Leaves them queued if the database cannot be written now.
    pub(crate) fn tell_mended(&self) -> Result<(), CoreError> {
        let _telling = self.lock_telling_mended();
        let pending = self.pending_mended();
        if pending.is_empty() {
            return Ok(());
        }
        self.write(&crate::store::SYSTEM, "backup.told", &(), |tx| {
            let gone_names = if pending.gone.is_empty() {
                Vec::new()
            } else {
                Lacking::names(&pending.gone, tx.conn)?
            };
            let damaged_names = if pending.damaged.is_empty() {
                Vec::new()
            } else {
                Lacking::names(&pending.damaged, tx.conn)?
            };
            if gone_names.is_empty() && damaged_names.is_empty() {
                return Ok(());
            }
            let mut text = String::from(PUT_BACK);
            if !gone_names.is_empty() {
                text.push_str(&format!("\nThese were missing:\n{}", lines(&gone_names)));
            }
            if !damaged_names.is_empty() {
                text.push_str(&format!("\nThese were damaged:\n{}", lines(&damaged_names)));
                text.push_str(
                    "\nThe old files are in “damaged” inside “files” in the data folder. Once the \
                     new ones open, you can move the old ones to the Trash.",
                );
            }
            close_covered(tx, PUT_BACK, &text)?;
            add_notice(tx, &text)
        })?;
        self.clear_mended(&pending);
        Ok(())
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
