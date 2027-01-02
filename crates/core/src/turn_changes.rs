//! Which files one turn of a chat changed, from how its folder lay before and after. Somebody
//! else can work in the same folder meanwhile. So a file counts only if a step of this turn
//! named it, or if it changed while a command of this turn ran.
use std::collections::BTreeSet;
use std::fs::File;
use std::io::Read;
use std::os::unix::fs::MetadataExt;
use std::path::Path;

use nonlinear_wire::{CodeHow, TurnChanged, TurnFile};
use similar::{ChangeTag, TextDiff};

use crate::code::holds_passwords;
use crate::file_states::{Entry, Kept, List};
use crate::{CoreError, Ms, Store};

/// So many come with a message, and of so many the lines are counted. All of them are kept.
pub(crate) const LISTED: usize = 300;
/// A bigger file is listed without its lines.
const READ: u64 = 2 * 1024 * 1024;

/// What the program reported of one turn. Paths are relative to the folder.
#[derive(Debug, Default, Clone)]
pub struct TurnSteps {
    pub named: BTreeSet<String>,
    /// When each command began and ended. One without an end still ran when the turn was over.
    pub commands: Vec<(Ms, Option<Ms>)>,
}

impl TurnSteps {
    /// Whether it counts, and whether only a command speaks for it. `now` is the disk's own time
    /// of a file whose copy has none: it was written a moment before it was copied.
    fn counts(
        &self,
        path: &str,
        after: Option<&Entry>,
        now: &impl Fn(&str) -> Option<Ms>,
    ) -> Option<bool> {
        if self.named.contains(path) {
            return Some(false);
        }
        // When a file went nobody knows.
        let at = after.and_then(|entry| match &entry.marks {
            Some(m) => Some(m.changed.0 * 1000 + i64::from(m.changed.1 / 1_000_000)),
            None => now(path),
        });
        let during = match at {
            None => !self.commands.is_empty(),
            Some(at) => self
                .commands
                .iter()
                .any(|(from, to)| at >= *from && to.is_none_or(|to| at <= to)),
        };
        during.then_some(true)
    }
}

fn changed(
    before: &List,
    after: &List,
    steps: &TurnSteps,
    now: impl Fn(&str) -> Option<Ms>,
) -> Vec<(String, CodeHow, bool)> {
    let paths: BTreeSet<&String> = before.paths.keys().chain(after.paths.keys()).collect();
    paths
        .into_iter()
        .filter_map(|path| {
            let (old, new) = (before.paths.get(path), after.paths.get(path));
            let real = |entry: Option<&Entry>| {
                entry.is_some_and(|e| matches!(e.kept, Kept::File { .. } | Kept::Link(_)))
            };
            // What was left out of a copy can't be compared.
            if [old, new]
                .into_iter()
                .flatten()
                .any(|e| matches!(e.kept, Kept::LeftOut(_)))
                || old.map(|e| &e.kept) == new.map(|e| &e.kept)
            {
                return None;
            }
            let how = match (real(old), real(new)) {
                (false, true) => CodeHow::New,
                (true, false) => CodeHow::Gone,
                (true, true) => CodeHow::Changed,
                (false, false) => return None,
            };
            Some((path.clone(), how, steps.counts(path, new, &now)?))
        })
        .collect()
}

/// How many lines came and went. Nothing if it isn't a text.
fn lines(before: &[u8], after: &[u8]) -> Option<(u32, u32)> {
    let (before, after) = (str::from_utf8(before).ok()?, str::from_utf8(after).ok()?);
    if before.contains('\0') || after.contains('\0') {
        return None;
    }
    let (mut added, mut removed) = (0, 0);
    let diff = TextDiff::configure()
        .timeout(std::time::Duration::from_millis(200))
        .diff_lines(before, after);
    for change in diff.iter_all_changes() {
        match change.tag() {
            ChangeTag::Insert => added += 1,
            ChangeTag::Delete => removed += 1,
            ChangeTag::Equal => (),
        }
    }
    Some((added, removed))
}

impl Store {
    /// One side of a file as it was kept, `most` bytes of it at most. Nothing if it wasn't there.
    pub fn state_bytes(
        &self,
        state: i64,
        path: &str,
        most: u64,
    ) -> Result<Option<Vec<u8>>, CoreError> {
        let list = self.state_list(state)?;
        self.bytes_of(list.paths.get(path), most)
    }

    fn bytes_of(&self, entry: Option<&Entry>, most: u64) -> Result<Option<Vec<u8>>, CoreError> {
        match entry.map(|e| &e.kept) {
            Some(Kept::File { sha, size, .. }) => {
                let missing =
                    || CoreError::NotFound("The saved copy of this file is missing.".into());
                let file = File::open(self.state_path(sha, Some(*size))?).map_err(|_| missing())?;
                let mut bytes = Vec::new();
                file.take(most)
                    .read_to_end(&mut bytes)
                    .map_err(|_| missing())?;
                Ok(Some(bytes))
            }
            Some(Kept::Link(to)) => Ok(Some(to.clone().into_bytes())),
            _ => Ok(None),
        }
    }

    /// What a turn changed between two kept states of its folder, or nothing if it was nothing.
    pub fn turn_changes(
        &self,
        folder: &Path,
        before: i64,
        after: i64,
        steps: &TurnSteps,
    ) -> Result<Option<TurnChanged>, CoreError> {
        if before == after {
            return Ok(None);
        }
        let (old, new) = (self.state_list(before)?, self.state_list(after)?);
        let all = changed(&old, &new, steps, |path| {
            let info = folder.join(path).symlink_metadata().ok()?;
            Some(info.ctime() * 1000 + info.ctime_nsec() / 1_000_000)
        });
        if all.is_empty() {
            return Ok(None);
        }
        let mut turn = TurnChanged {
            before,
            after,
            count: all.len() as u32,
            added: 0,
            removed: 0,
            by_command: all.iter().any(|(_, _, by)| *by),
            at_least: false,
            files: Vec::new(),
        };
        for (i, (path, how, _)) in all.into_iter().enumerate() {
            let sides = [old.paths.get(&path), new.paths.get(&path)];
            let small = sides
                .iter()
                .flatten()
                .all(|e| !matches!(e.kept, Kept::File { size, .. } if size > READ));
            // A copy that can't be read takes away its numbers, never the whole list. It isn't
            // the same as a file that wasn't there.
            let texts = if i < LISTED && small && !holds_passwords(&path, &[]) {
                let [was, now] = sides.map(|side| self.bytes_of(side, READ));
                was.ok().zip(now.ok())
            } else {
                None
            };
            turn.at_least |= texts.is_none();
            let counted = texts
                .and_then(|(was, now)| lines(&was.unwrap_or_default(), &now.unwrap_or_default()));
            if let Some((added, removed)) = counted {
                turn.added += added;
                turn.removed += removed;
            }
            turn.files.push(TurnFile {
                path,
                how,
                lines: counted,
            });
        }
        Ok(Some(turn))
    }

    /// What an answer changed, as it was counted when its turn ended.
    pub fn turn_changed(&self, chat: i64, said: i64) -> Result<TurnChanged, CoreError> {
        self.read(|c| {
            crate::chats::there(c, chat)?;
            use rusqlite::OptionalExtension;
            let text: Option<Option<String>> = c
                .query_row(
                    "SELECT turn_use FROM chat_said WHERE id=?1 AND chat_id=?2",
                    (said, chat),
                    |r| r.get(0),
                )
                .optional()?;
            text.flatten()
                .and_then(|t| serde_json::from_str::<nonlinear_wire::TurnUse>(&t).ok())
                .and_then(|u| u.changed)
                .ok_or_else(|| CoreError::NotFound("No files were changed by this reply.".into()))
        })
    }
}

impl Store {
    /// The next files of a long list, of which a message brings only the first.
    pub fn turn_files(&self, chat: i64, said: i64, from: u32) -> Result<Vec<TurnFile>, CoreError> {
        let all = self.turn_changed(chat, said)?.files;
        Ok(all.into_iter().skip(from as usize).take(LISTED).collect())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::file_states::Marks;

    #[test]
    fn what_somebody_else_changed_isnt_counted() {
        let file = |sha: &str, at: i64| Entry {
            kept: Kept::File {
                mode: 0o644,
                size: 1,
                sha: sha.into(),
            },
            marks: Some(Marks {
                device: 1,
                number: 1,
                modified: (at, 0),
                changed: (at, 0),
            }),
        };
        let list = |all: &[(&str, &str, i64)]| List {
            paths: all
                .iter()
                .map(|(path, sha, at)| ((*path).to_owned(), file(sha, *at)))
                .collect(),
            git_unanswered: false,
        };
        let before = list(&[
            ("mine.rs", "a", 1),
            ("theirs.rs", "b", 1),
            ("gone.rs", "c", 1),
            ("same.rs", "d", 1),
        ]);
        let after = list(&[
            ("made.rs", "e", 20),
            ("mine.rs", "f", 10),
            ("same.rs", "d", 1),
            ("theirs.rs", "g", 15),
        ]);
        let mut steps = TurnSteps::default();
        steps.named.insert("mine.rs".into());
        // Nobody of this turn touched the others, and no command ran that could have.
        assert_eq!(
            changed(&before, &after, &steps, |_| None),
            [("mine.rs".to_owned(), CodeHow::Changed, false)]
        );
        // A command ran from second 18 to 21. What was written at 15 is still somebody else's.
        steps.commands.push((18_000, Some(21_000)));
        assert_eq!(
            changed(&before, &after, &steps, |_| None),
            [
                ("gone.rs".to_owned(), CodeHow::Gone, true),
                ("made.rs".to_owned(), CodeHow::New, true),
                ("mine.rs".to_owned(), CodeHow::Changed, false),
            ]
        );
        assert_eq!(lines(b"a\nb\nc\n", b"a\nB\nc\nd\n"), Some((2, 1)));
        assert_eq!(lines(b"", b"\0"), None);
    }
}
