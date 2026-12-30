//! Which snapshots stay, and the only code that takes any away. Whatever is
//! unclear stays.

use std::cmp::Reverse;
use std::fs;
use std::io::{self, ErrorKind};
use std::path::Path;

use jiff::Timestamp;
use jiff::civil::DateTime;
use jiff::fmt::strtime;
use jiff::tz::Offset;

use crate::backup_make::DATABASE;
use crate::files::{cant_look, look, real_folder};
use crate::made_here::MADE_HERE;
use crate::{CoreError, Ms, Snapshot};

/// How a snapshot's folder is named: when it was made, in UTC.
const TIME: &str = "%Y-%m-%dT%H-%M-%SZ";

/// Where the snapshots are in the data folder.
pub(crate) const BACKUPS: &str = "backups";

/// How the name of a snapshot ends until it counts.
pub(crate) const PARTIAL: &str = ".partial";

/// All that may be in an unfinished one: the database, and what SQLite puts
/// beside it while it writes.
const UNFINISHED: [&str; 4] = [
    DATABASE,
    "nonlinear.db-journal",
    "nonlinear.db-wal",
    "nonlinear.db-shm",
];

/// What the Mac itself puts in a folder: how it is shown, and what some disks
/// can't keep in the file it belongs to. None of it is anyone's work. A backup has no log
/// and nothing that says who made it, but a copy from before a start does.
pub const OF_THE_MAC: [&str; 5] = [
    ".DS_Store",
    "._nonlinear.db",
    "._nonlinear.db-wal",
    "._.made-by-nonlinear",
    "._.DS_Store",
];

const HOUR: Ms = 60 * 60_000;
const DAY: Ms = 24 * HOUR;

/// Nothing younger than this is ever taken away. Whoever notices a mistake needs
/// the snapshot from just before it, not the newest one of that hour.
const YOUNG: Ms = 2 * DAY;

/// Two backups that are further apart than this have a gap between them. Nonlinear makes one
/// each hour, and at every start. So the Mac was off for more than a day, or the clock was
/// changed, and nobody can tell which. Then what is before the gap can be younger than it seems.
/// A clock that is ahead by less than a day isn't noticed. Then a part of the day before
/// yesterday can go some hours too early.
const GAP: Ms = DAY;

/// So many gaps are looked behind. A clock that is wrong and set right makes one or two. There
/// has to be an end, or old backups would pile up for somebody who works one day a week.
const GAPS: usize = 8;

/// So far apart are two backups only if none was made for longer than any month has days, or
/// if the clock was wrong.
const JUMP: Ms = 32 * DAY;

/// Which hour, day or month a time is in, as a number that grows with time.
type Part = fn(Ms) -> Option<i64>;

/// How many of each are kept, from the newest back.
const STAGES: [(usize, Part); 3] = [
    (24, |at| Some(at.div_euclid(HOUR))),
    (30, |at| Some(at.div_euclid(DAY))),
    (12, month),
];

/// The name of a snapshot made at this time. The second one of the same second
/// is number 2, and so on.
pub(crate) fn name_of(at: Ms, number: u32) -> Result<String, CoreError> {
    match Timestamp::from_millisecond(at).and_then(|at| strtime::format(TIME, at)) {
        Ok(name) if number == 1 => Ok(name),
        Ok(name) => Ok(format!("{name}-{number}")),
        Err(_) => Err(CoreError::Internal(
            "The computer's clock shows a time that can't be right, so nothing was saved. \
             Set the clock, then try again."
                .into(),
        )),
    }
}

/// The time and the number that a snapshot's name says. Nothing for a name that
/// `name_of` wouldn't give, down to the last character.
pub(crate) fn read_name(name: &str) -> Option<(Ms, u32)> {
    let (time, number) = match name.rsplit_once("Z-") {
        Some((time, number)) => (format!("{time}Z"), number.parse().ok()?),
        None => (name.to_owned(), 1),
    };
    let at = DateTime::strptime(TIME, &time).ok()?;
    let at = Offset::UTC.to_timestamp(at).ok()?.as_millisecond();
    // Reading forgives more than it should: a missing zero, for one.
    let same = number > 0 && name_of(at, number).ok()? == name;
    same.then_some((at, number))
}

/// The time alone can't tell two backups from the same second apart.
pub(crate) fn time_and_number(snapshot: &Snapshot) -> (Ms, u32) {
    snapshot
        .dir
        .file_name()
        .and_then(|name| name.to_str())
        .and_then(read_name)
        .unwrap_or((snapshot.at, 1))
}

/// The times of the snapshots that no longer need to be kept.
///
/// What stays is the newest of each of the 24 newest hours. Of what is older
/// than those hours, the newest of each of the 30 newest days. Of what is older
/// than those days, the newest of each of the 12 newest months. All in UTC. Only
/// hours, days and months that have a snapshot count, so a time in which none
/// was made costs nothing. That is 66 at most.
///
/// Everything younger than two days stays as well, however much there is of it.
/// It is counted like the rest. If the newest backups are from less than two days and there is
/// a gap before them, the two days before the gap stay too: see `young`.
///
/// A time later than `now` comes from a clock that was wrong. It isn't counted,
/// and it stays.
///
/// Nothing goes while the newest backups are more than a month after the ones before and
/// don't cover two days yet: the clock can be the one that is wrong at this moment, and then
/// those before only seem to be old.
pub fn no_longer_needed(all: &[Ms], now: Ms) -> Vec<Ms> {
    if has_just_jumped(all, now) {
        return Vec::new();
    }
    too_many(all, now)
}

/// Whether old backups would go at this moment if the newest ones weren't so far from them.
pub(crate) fn waits_for_the_clock(all: &[Ms], now: Ms) -> bool {
    let old = now.saturating_sub(YOUNG);
    has_just_jumped(all, now) && by_the_stages(all, now).iter().any(|at| *at <= old)
}

fn has_just_jumped(all: &[Ms], now: Ms) -> bool {
    let left = counted(all, now);
    let after = left.windows(2).find(|two| two[0] - two[1] > JUMP);
    after.is_some_and(|two| left[0] - two[0] < YOUNG)
}

/// The times that count, the newest first.
fn counted(all: &[Ms], now: Ms) -> Vec<Ms> {
    // A time that no calendar has is as wrong as a later one.
    let counts = |at: &Ms| *at <= now && month(*at).is_some();
    let mut left: Vec<Ms> = all.iter().copied().filter(counts).collect();
    left.sort_unstable_by_key(|at| Reverse(*at));
    left.dedup();
    left
}

/// What can be younger than two days, by a clock that was right all the time: the last two days
/// before the newest backup, and before each gap, back to where there are two days without one.
fn young(all: &[Ms], now: Ms) -> Vec<Ms> {
    let mut young = Vec::new();
    let mut gaps = 0;
    // The end of the time without a gap that is looked at, and the last one seen in it.
    let mut end = None;
    let mut last = now;
    for at in counted(all, now) {
        let until = end.unwrap_or(at);
        if end.is_some() && last - at > GAP {
            gaps += 1;
            if until - last >= YOUNG || gaps > GAPS {
                break;
            }
            end = Some(at);
        } else {
            end = Some(until);
        }
        if end.is_some_and(|end| end - at < YOUNG) {
            young.push(at);
        }
        last = at;
    }
    young
}

/// What is more than each of the stages keeps, but for what can be young.
fn too_many(all: &[Ms], now: Ms) -> Vec<Ms> {
    let young = young(all, now);
    let mut gone = by_the_stages(all, now);
    gone.retain(|at| *at <= now.saturating_sub(YOUNG) && !young.contains(at));
    gone
}

fn by_the_stages(all: &[Ms], now: Ms) -> Vec<Ms> {
    let mut left = counted(all, now);
    let mut gone = Vec::new();
    for (many, part) in STAGES {
        let mut kept = 0;
        let mut last = None;
        let mut older = Vec::new();
        for at in left {
            let this = part(at);
            if this == last {
                gone.push(at);
            } else if kept < many {
                kept += 1;
                last = this;
            } else {
                older.push(at);
            }
        }
        left = older;
    }
    gone.extend(left);
    gone
}

/// When the last of these snapshots goes, by the rule above, if one is made every hour from
/// the start of next month on. Until then none, because a snapshot stays longest if it is the
/// last one of its month, and nobody knows whether there will be another. So this is never
/// too early, apart from months in which none is made at all.
///
/// Nothing if there are none, or if one of them stays for good.
pub(crate) fn all_gone_by(all: &[Ms], now: Ms) -> Option<Ms> {
    let newest = all.iter().copied().max()?.max(now);
    let first = (0..=31).map(|days| (newest.div_euclid(DAY) + days) * DAY);
    let first = first.into_iter().find(|day| month(*day) > month(newest))?;
    // It takes 12 months and 30 days, and more only if a clock was wrong.
    (0..3 * 366).map(|days| first + days * DAY).find(|then| {
        // The last one of each day, and all of the last two days: what the rule leaves of
        // the others makes no difference to it.
        let days = (first / DAY..then / DAY).map(|day| day * DAY + 23 * HOUR);
        let hours = (0..48).map(|hours| then - hours * HOUR);
        let later = days.chain(hours).filter(|at| *at >= first);
        let there: Vec<Ms> = all.iter().copied().chain(later).collect();
        let gone = no_longer_needed(&there, *then);
        all.iter().all(|at| gone.contains(at))
    })
}

/// Counted from the year 0. Nothing for a time that no calendar has.
fn month(at: Ms) -> Option<i64> {
    let at = Offset::UTC.to_datetime(Timestamp::from_millisecond(at).ok()?);
    Some(i64::from(at.year()) * 12 + i64::from(at.month()))
}

/// The snapshots in a backup folder, newest first. Only a real folder that is
/// named as one, with a database in it, is a snapshot. One that can't be looked
/// into is left out, so that it doesn't hide the others.
pub(crate) fn snapshots_in(top: &Path) -> Result<Vec<Snapshot>, CoreError> {
    snapshots_in_while(top, &|| true)
}

pub(crate) fn snapshots_in_while(
    top: &Path,
    keep_going: &dyn Fn() -> bool,
) -> Result<Vec<Snapshot>, CoreError> {
    let Some(found) = look(top, top)? else {
        return Ok(Vec::new());
    };
    real_folder(top.parent().unwrap_or(top), top, &found)?;
    let failed = |_| cant_look(top);
    let mut all = Vec::new();
    for entry in fs::read_dir(top).map_err(failed)? {
        if !keep_going() {
            return Err(CoreError::Stopping);
        }
        let entry = entry.map_err(failed)?;
        let Some((at, number)) = entry.file_name().to_str().and_then(read_name) else {
            continue;
        };
        // Says what the entry itself is, so a link isn't taken for a folder.
        if !entry.file_type().is_ok_and(|kind| kind.is_dir()) {
            continue;
        }
        let dir = entry.path();
        if let Ok(Some(db)) = look(top, &dir.join(DATABASE))
            && db.is_file()
        {
            let bytes = db.len();
            all.push((number, Snapshot { at, dir, bytes }));
        }
    }
    all.sort_by_key(|(number, snapshot)| Reverse((snapshot.at, *number)));
    Ok(all.into_iter().map(|(_, snapshot)| snapshot).collect())
}

/// Takes away the snapshots of these times, but never the newest one or the one
/// just made, whatever the times say. `all` is newest first.
pub(crate) fn take_away_old(
    all: &[Snapshot],
    made: &Path,
    gone: &[Ms],
    keep_going: &dyn Fn() -> bool,
) {
    for snapshot in all.iter().skip(1) {
        if gone.contains(&snapshot.at) && snapshot.dir != made {
            // Nothing to do about a failure but to leave it.
            let _ = take_away(&snapshot.dir, &[DATABASE], keep_going);
        }
    }
}

/// Takes away the folders that a crash left when it came between an old
/// snapshot's file and its folder: named as a snapshot, with nothing in them any
/// more. Never one from the future, or the one just made.
pub(crate) fn take_away_emptied(top: &Path, now: Ms, made: &Path, keep_going: &dyn Fn() -> bool) {
    if !keep_going() {
        return;
    }
    let Ok(entries) = fs::read_dir(top) else {
        return;
    };
    for entry in entries.flatten() {
        if !keep_going() {
            break;
        }
        let named = entry.file_name().to_str().and_then(read_name);
        if named.is_some_and(|(at, _)| at <= now) && entry.path() != made {
            // Nothing to do about a failure but to leave it.
            let _ = take_away(&entry.path(), &[], keep_going);
        }
    }
}

/// Takes away the copies of snapshots in a folder of backups that was brought into a copy of
/// a backup: each folder that is named as a snapshot and holds nothing but its database. For
/// `backups_along.rs`, and never for the backups of a data folder.
pub(crate) fn take_away_brought(top: &Path, made: &crate::backup_opened::Made) {
    let Ok(entries) = fs::read_dir(top) else {
        return;
    };
    for entry in entries.flatten() {
        if entry.file_name().to_str().and_then(read_name).is_some()
            && entry.file_type().is_ok_and(|kind| kind.is_dir())
        {
            let database = entry.path().join(DATABASE);
            if made.unchanged(top, &database)
                && only_these(&entry.path(), &[DATABASE], &|| true)
                    .is_ok_and(|names| names.is_some())
            {
                let _ = take_file(&database);
            }
            // Copying may have failed before the database was made.
            let _ = fs::remove_dir(entry.path());
        }
    }
}

/// Takes away the copies that a crash left unfinished in a backup folder. Only
/// for while nothing is being written there.
pub(crate) fn take_away_unfinished(top: &Path, keep_going: &dyn Fn() -> bool) {
    if !keep_going() {
        return;
    }
    let Ok(entries) = fs::read_dir(top) else {
        return;
    };
    for entry in entries.flatten() {
        if !keep_going() {
            break;
        }
        let name = entry.file_name();
        let of = name.to_str().and_then(|name| name.strip_suffix(PARTIAL));
        if of.and_then(read_name).is_some() {
            // Nothing to do about a failure but to leave it.
            let _ = take_away_partial(&entry.path(), keep_going);
        }
    }
}

/// Takes away one unfinished copy.
pub(crate) fn take_away_partial(dir: &Path, keep_going: &dyn Fn() -> bool) -> io::Result<()> {
    take_away(dir, &UNFINISHED, keep_going)
}

/// The same for a copy from before a start, which also says who made it.
pub(crate) fn take_away_copy(dir: &Path, keep_going: &dyn Fn() -> bool) -> io::Result<()> {
    let names: Vec<_> = UNFINISHED.into_iter().chain([MADE_HERE]).collect();
    take_away(dir, &names, keep_going)
}

/// Whether there is nothing in a folder but plain files with these names, and what the Mac
/// itself put there.
pub(crate) fn holds_only(
    dir: &Path,
    names: &[&str],
    keep_going: &dyn Fn() -> bool,
) -> io::Result<bool> {
    Ok(only_these(dir, &with_the_macs(names), keep_going)?.is_some())
}

/// Takes away a folder that holds nothing but plain files with these names, and
/// what the Mac itself put there. If it is a link, or there is anything else in
/// it, all of it stays. This never removes a folder with whatever is in it:
/// should something arrive meanwhile, the last step fails.
fn take_away(dir: &Path, only: &[&str], keep_going: &dyn Fn() -> bool) -> io::Result<()> {
    // In the order in which they go. What a crash leaves of it is then either
    // whole or counts as empty.
    let names = with_the_macs(only);
    let Some(found) = only_these(dir, &names, keep_going)? else {
        return Ok(());
    };
    for name in names.iter().filter(|name| found.contains(name)) {
        if !keep_going() {
            return Ok(());
        }
        take_file(&dir.join(name))?;
    }
    if keep_going() {
        fs::remove_dir(dir)?;
    }
    Ok(())
}

fn with_the_macs<'a>(names: &[&'a str]) -> Vec<&'a str> {
    names.iter().chain(&OF_THE_MAC).copied().collect()
}

/// Which of these names are in a folder, if there is nothing else in it and all of them are
/// plain files.
fn only_these<'a>(
    dir: &Path,
    names: &[&'a str],
    keep_going: &dyn Fn() -> bool,
) -> io::Result<Option<Vec<&'a str>>> {
    if !keep_going() || !fs::symlink_metadata(dir)?.is_dir() {
        return Ok(None);
    }
    let mut found = Vec::new();
    for entry in fs::read_dir(dir)? {
        if !keep_going() {
            return Ok(None);
        }
        let entry = entry?;
        let name = names.iter().find(|name| entry.file_name() == **name);
        match name {
            Some(name) if entry.file_type()?.is_file() => found.push(*name),
            _ => return Ok(None),
        }
    }
    Ok(Some(found))
}

/// Takes one file away, if it is still there: some disks take a "._" file away
/// with the one it belongs to.
fn take_file(path: &Path) -> io::Result<()> {
    match fs::remove_file(path) {
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(()),
        other => other,
    }
}

#[cfg(test)]
#[path = "backup_keep_tests.rs"]
mod backup_keep_tests;
