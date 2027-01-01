//! Which pages the owner opened lately, kept in `lately.json` in the data folder.
//!
//! Opening a page isn't work history, so it writes no database event and has no undo. The file
//! is written whole or not at all, like `keys.json` and `server.json`. It isn't part of backups
//! or going back to one, and a backup copy opened to look into never writes it.

use std::collections::{HashMap, HashSet};
use std::fs::{self, File, Permissions};
use std::io::{self, ErrorKind, Write};
use std::os::unix::fs::PermissionsExt;
use std::path::Path;
use std::sync::{Mutex, PoisonError};

use nonlinear_core::{CoreError, Store, wait_for_the_disk};
use nonlinear_wire::{CopyKind, Rows};

use crate::auth::Address;
use crate::refusal::Refusal;

pub(crate) use nonlinear_wire::LATELY_FILE as FILE;

/// How many addresses are kept at most.
const MOST: usize = 50;
/// How long one address may be, in ASCII characters.
const MAX_ADDRESS: usize = 2_000;
/// More than 50 full addresses with formatting could ever take. Keeps a huge broken file from
/// being read into memory.
const MAX_FILE: u64 = 512 * 1024;
/// How the name of an unfinished file begins until it is whole. Matches `keyring::unfinished`.
const UNFINISHED: &str = ".lately.json-";
/// How many random characters stand at the end of an unfinished file. Matches `keyring::RANDOM`.
const RANDOM: usize = 6;

/// Serializes writes to `lately.json` across concurrent requests from different windows.
#[derive(Default)]
pub(crate) struct Lately {
    lock: Mutex<()>,
}

impl Lately {
    /// Puts `address` at the front of `lately.json`, removing any earlier occurrence and capping
    /// the list at 50.
    pub(crate) fn keep(&self, store: &Store, address: &str) -> Result<(), Refusal> {
        valid(address)?;
        let _guard = self.lock.lock().unwrap_or_else(PoisonError::into_inner);
        // Another folder there has a list of its own.
        if let Some(moved) = store.moved() {
            return Err(Refusal::moved(moved));
        }
        let dir = store.dir();
        let mut list = read_file(dir);
        list.retain(|one| one != address);
        list.insert(0, address.to_owned());
        list.truncate(MOST);
        let bytes = serde_json::to_vec_pretty(&list).map_err(CoreError::from)?;
        write_atomic(dir, &bytes)
    }

    /// The kept addresses that still exist right now, newest first, with moved issues rewritten to
    /// their current ID and duplicates removed. Never modifies `lately.json`.
    pub(crate) fn list(&self, store: &Store, copy: CopyKind) -> Result<Vec<String>, CoreError> {
        let raw = {
            let _guard = self.lock.lock().unwrap_or_else(PoisonError::into_inner);
            read_file(store.dir())
        };
        if raw.is_empty() {
            return Ok(Vec::new());
        }
        let basics = store.basics(copy)?;
        let teams_by_lower: HashMap<String, String> = basics
            .teams
            .into_iter()
            .map(|team| (team.prefix.to_ascii_lowercase(), team.prefix))
            .collect();
        let projects: HashSet<i64> = basics
            .projects
            .into_iter()
            .map(|project| project.id)
            .collect();

        let mut issue_ids = Vec::new();
        let mut seen_ids = HashSet::new();
        for address in &raw {
            let (path, _) = split_tail(address);
            let mut parts = path.split('/').skip(1);
            if parts.next() == Some("issue")
                && let Some(id) = parts.next()
                && !id.is_empty()
                && seen_ids.insert(id.to_owned())
            {
                issue_ids.push(id.to_owned());
            }
        }

        let mut resolved_issues = HashMap::new();
        if !issue_ids.is_empty() {
            let page = store.rows(Rows::These(issue_ids.clone()))?;
            let present: HashSet<String> = page.rows.into_iter().map(|row| row.id).collect();
            let gone: HashSet<String> = page.gone.into_iter().collect();
            for id in issue_ids {
                if present.contains(&id) {
                    resolved_issues.insert(id.clone(), id);
                } else if !gone.contains(&id) {
                    // An alias from a team move or different prefix case: resolve to its ID now.
                    if let Some(row) = store
                        .rows(Rows::These(vec![id.clone()]))?
                        .rows
                        .into_iter()
                        .next()
                    {
                        resolved_issues.insert(id, row.id);
                    }
                }
            }
        }

        let mut out = Vec::new();
        let mut seen_out = HashSet::new();
        for address in raw {
            let (path, tail) = split_tail(&address);
            let parts: Vec<&str> = path.split('/').skip(1).collect();
            let resolved = match parts.as_slice() {
                ["issue", id, rest @ ..] if !id.is_empty() => {
                    let Some(current) = resolved_issues.get(*id) else {
                        continue;
                    };
                    if let ["file", file_id] = rest {
                        let Ok(num) = file_id.parse::<i64>() else {
                            continue;
                        };
                        match store.attached_file(num, None) {
                            Ok(attached) if attached.issue == *current => {}
                            Ok(_) | Err(CoreError::NotFound(_) | CoreError::Invalid(_)) => {
                                continue;
                            }
                            Err(error) => return Err(error),
                        }
                    }
                    join_path("/issue/", current, rest, tail)
                }
                ["project", project, rest @ ..] if !project.is_empty() => {
                    let Ok(id) = project.parse::<i64>() else {
                        continue;
                    };
                    if !projects.contains(&id) {
                        continue;
                    }
                    let id = id.to_string();
                    join_path("/project/", &id, rest, tail)
                }
                ["team", prefix, rest @ ..] if !prefix.is_empty() => {
                    let Some(current) = teams_by_lower.get(&prefix.to_ascii_lowercase()) else {
                        continue;
                    };
                    join_path("/team/", current, rest, tail)
                }
                _ => address,
            };
            if seen_out.insert(resolved.clone()) {
                out.push(resolved);
            }
        }
        Ok(out)
    }
}

/// Refuses anything that isn't an address of our own page or is longer than 2,000 characters.
pub(crate) fn valid(address: &str) -> Result<(), Refusal> {
    let (path, _) = split_tail(address);
    let plain = address.len() <= MAX_ADDRESS && address.bytes().all(|b| b.is_ascii_graphic());
    if plain && !address.contains('\\') && Address::of(path, true) == Address::Page {
        return Ok(());
    }
    Err(Refusal::invalid(format!(
        "Nonlinear keeps only addresses of its own pages, of at most {MAX_ADDRESS} characters."
    )))
}

fn split_tail(address: &str) -> (&str, &str) {
    match address.find(['?', '#']) {
        Some(at) => address.split_at(at),
        None => (address, ""),
    }
}

fn join_path(lead: &str, head: &str, rest: &[&str], tail: &str) -> String {
    let mut out = format!("{lead}{head}");
    for segment in rest {
        out.push('/');
        out.push_str(segment);
    }
    out.push_str(tail);
    out
}

/// Reads `lately.json`. Missing, broken, unreadable, oversized, symlinked or unknown files count
/// as an empty list, and are left untouched until the next `keep`.
fn read_file(dir: &Path) -> Vec<String> {
    let path = dir.join(FILE);
    let Ok(meta) = fs::symlink_metadata(&path) else {
        return Vec::new();
    };
    if !meta.is_file() || meta.len() > MAX_FILE {
        return Vec::new();
    }
    let Ok(text) = fs::read_to_string(&path) else {
        return Vec::new();
    };
    let Ok(raw) = serde_json::from_str::<Vec<String>>(&text) else {
        return Vec::new();
    };
    let mut seen = HashSet::new();
    let mut clean = Vec::new();
    for address in raw {
        if valid(&address).is_ok() && seen.insert(address.clone()) {
            clean.push(address);
            if clean.len() == MOST {
                break;
            }
        }
    }
    clean
}

/// Writes `lately.json` beside its place first and renames it in one step, so readers always see
/// the whole old file or the whole new one.
fn write_atomic(dir: &Path, bytes: &[u8]) -> Result<(), Refusal> {
    write_local(dir, FILE, UNFINISHED, bytes).map_err(write_failed)
}

/// Local to this Mac. The old file remains in place until the new one is complete.
pub(crate) fn write_local(dir: &Path, name: &str, prefix: &str, bytes: &[u8]) -> io::Result<()> {
    let mut file = tempfile::Builder::new()
        .prefix(prefix)
        .rand_bytes(RANDOM)
        .permissions(Permissions::from_mode(0o600))
        .tempfile_in(dir)?;
    // Said again, because the umask has a say in what a new file gets.
    file.as_file()
        .set_permissions(Permissions::from_mode(0o600))?;
    file.write_all(bytes)?;
    wait_for_the_disk(file.as_file())?;
    file.persist(dir.join(name)).map_err(|error| error.error)?;
    wait_for_the_disk(&File::open(dir)?)?;
    Ok(())
}

fn write_failed(error: io::Error) -> Refusal {
    let advice = match error.kind() {
        ErrorKind::StorageFull | ErrorKind::QuotaExceeded => {
            "The disk is full. Free up some space, then try again."
        }
        _ => "Check that you're allowed to change the data folder and what is in it.",
    };
    CoreError::Internal(format!(
        "Nonlinear couldn't save {FILE} in its data folder. {advice}"
    ))
    .into()
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
mod tests {
    use std::fs;
    use std::os::unix::fs::symlink;

    use nonlinear_core::testing::Bench;
    use nonlinear_wire::CopyKind;

    use super::{FILE, Lately, MAX_ADDRESS, MOST, read_file, valid};

    #[test]
    fn only_our_pages_up_to_the_limit_are_accepted() {
        let exact = format!("/{}", "a".repeat(MAX_ADDRESS - 1));
        let too_long = format!("/{}", "a".repeat(MAX_ADDRESS));
        assert!(valid(&exact).is_ok());
        assert!(valid(&too_long).is_err());
        for good in [
            "/",
            "/waiting",
            "/issue/TST-1",
            "/team/TST/issues?view=list&priority=1",
            "/search?words=wool",
        ] {
            assert!(valid(good).is_ok(), "{good}");
        }
        for bad in [
            "",
            "https://example.com",
            "//example.com",
            "/v1/call",
            "/assets/index.js",
            "/a.html",
            "/a/../b",
            "/a\\b",
            "/a b",
            "/a\nb",
            "/a?b=\u{e4}",
        ] {
            assert!(valid(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn keeps_up_to_fifty_newest_first_without_duplicates() {
        let b = Bench::new();
        let lately = Lately::default();
        for i in 1..=60 {
            lately
                .keep(&b.store, &format!("/preferences/p{i}"))
                .unwrap();
        }
        lately.keep(&b.store, "/preferences/p50").unwrap();
        let found = lately.list(&b.store, CopyKind::Test).unwrap();
        assert_eq!(found.len(), MOST);
        assert_eq!(found[0], "/preferences/p50");
        assert_eq!(found[1], "/preferences/p60");
        let times = found
            .iter()
            .filter(|one| *one == "/preferences/p50")
            .count();
        assert_eq!(times, 1);
    }

    #[test]
    fn broken_unknown_or_linked_file_reads_empty_and_stays_until_next_keep() {
        let b = Bench::new();
        let lately = Lately::default();
        let path = b.dir.path().join(FILE);
        for odd in ["not json", r#"{"v": 99}"#, "[1, 2, 3]"] {
            fs::write(&path, odd).unwrap();
            assert!(lately.list(&b.store, CopyKind::Test).unwrap().is_empty());
            // Still untouched on disk until a page is kept.
            assert_eq!(fs::read_to_string(&path).unwrap(), odd);
        }
        fs::remove_file(&path).unwrap();
        let target = b.dir.path().join("other.json");
        fs::write(&target, r#"["/waiting"]"#).unwrap();
        symlink(&target, &path).unwrap();
        assert_eq!(read_file(b.dir.path()), Vec::<String>::new());
        // Writing replaces the link itself and never writes through it.
        lately.keep(&b.store, "/inbox").unwrap();
        assert_eq!(fs::read_to_string(&target).unwrap(), r#"["/waiting"]"#);
        assert_eq!(lately.list(&b.store, CopyKind::Test).unwrap(), ["/inbox"]);
    }
}
