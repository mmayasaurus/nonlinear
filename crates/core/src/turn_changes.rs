//! Which files one turn of a chat changed, from how its folder lay before and after. Somebody
//! else can work in the same folder meanwhile. So a file counts only if a step of this turn
//! named it, or if it changed while a command of this turn ran.
use std::collections::{BTreeSet, HashMap};
use std::fs::File;
use std::io::Read;
use std::time::{Duration, Instant};

use nonlinear_wire::{CodeHow, TurnChanged, TurnFile};
use similar::{ChangeTag, TextDiff};

use crate::code::holds_passwords;
use crate::file_states::{Entry, Kept, List};
use crate::{CoreError, Ms, Store};

/// This many names travel with the reply. The others are kept apart.
pub(crate) const LISTED: usize = 300;
/// A bigger file is listed without its lines.
const READ: u64 = 2 * 1024 * 1024;
/// Linux gives a file the time of the last tick, which can be this much behind the clock that says when
/// a command began.
const TICK: Ms = 10;

/// What the program reported of one turn. Paths are relative to the folder.
#[derive(Debug, Default, Clone)]
pub struct TurnSteps {
    pub named: BTreeSet<String>,
    pub recent: HashMap<String, Ms>,
    /// When each command began and ended. One without an end still ran when the turn was over.
    pub commands: Vec<(Ms, Option<Ms>)>,
}

/// One allowance for all the comparisons after a reply.
pub struct TurnBudget {
    pub until: Instant,
    pub bytes: u64,
}

impl Default for TurnBudget {
    fn default() -> Self {
        Self {
            until: Instant::now() + Duration::from_secs(2),
            bytes: 32 * 1024 * 1024,
        }
    }
}

fn changed(
    before: &List,
    after: &List,
    steps: &TurnSteps,
    mut record: impl FnMut(&str, Option<Ms>, bool),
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
            // Recent times belong only to this snapshot.
            // An unnamed deletion has no time that could put it inside a command.
            let at = new
                .filter(|_| how != CodeHow::Gone)
                .and_then(|entry| match &entry.marks {
                    Some(m) => Some(m.changed.0 * 1000 + i64::from(m.changed.1 / 1_000_000)),
                    None => steps.recent.get(path).copied(),
                });
            let by_command = !steps.named.contains(path);
            if by_command
                && !at.is_some_and(|at| {
                    steps
                        .commands
                        .iter()
                        .any(|(from, to)| at + TICK >= *from && to.is_none_or(|to| at <= to))
                })
            {
                record(path, at, false);
                return None;
            }
            record(path, at, true);
            Some((path.clone(), how, by_command))
        })
        .collect()
}

/// How many lines came and went. Nothing if it isn't a text.
fn lines(before: &[u8], after: &[u8], until: Instant) -> Option<(u32, u32, bool)> {
    let (before, after) = (str::from_utf8(before).ok()?, str::from_utf8(after).ok()?);
    if before.contains('\0') || after.contains('\0') {
        return None;
    }
    let (mut added, mut removed) = (0, 0);
    let deadline = until.min(Instant::now() + Duration::from_millis(200));
    let diff = TextDiff::configure()
        .deadline(deadline)
        .diff_lines(before, after);
    let about = Instant::now() >= deadline;
    for change in diff.iter_all_changes() {
        match change.tag() {
            ChangeTag::Insert => added += 1,
            ChangeTag::Delete => removed += 1,
            ChangeTag::Equal => (),
        }
    }
    Some((added, removed, about))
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
        before: i64,
        after: i64,
        steps: &TurnSteps,
        budget: &mut TurnBudget,
        record: impl FnMut(&str, Option<Ms>, bool),
    ) -> Result<Option<TurnChanged>, CoreError> {
        if before == after {
            return Ok(None);
        }
        let (old, new) = (self.state_list(before)?, self.state_list(after)?);
        let all = changed(&old, &new, steps, record);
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
            about: None,
            files: Vec::new(),
        };
        for (path, how, _) in all {
            let sides = [old.paths.get(&path), new.paths.get(&path)];
            let mut counted = None;
            let mut about = None;
            let sizes = sides.map(|side| match side.map(|e| &e.kept) {
                Some(Kept::File { size, .. }) => *size,
                Some(Kept::Link(to)) => to.len() as u64,
                _ => 0,
            });
            if sizes.iter().all(|size| *size <= READ)
                && sizes[0] + sizes[1] <= budget.bytes
                && Instant::now() < budget.until
                && !holds_passwords(&path, &[])
            {
                budget.bytes -= sizes[0] + sizes[1];
                if let [Ok(was), Ok(now)] = sides.map(|side| self.bytes_of(side, READ))
                    && Instant::now() < budget.until
                {
                    if let Some((added, removed, late)) = lines(
                        &was.unwrap_or_default(),
                        &now.unwrap_or_default(),
                        budget.until,
                    ) {
                        turn.added += added;
                        turn.removed += removed;
                        counted = Some((added, removed));
                        if late {
                            about = Some(true);
                            turn.about = about;
                        }
                    }
                } else {
                    turn.at_least = true;
                }
            } else {
                turn.at_least = true;
            }
            turn.files.push(TurnFile {
                path,
                how,
                lines: counted,
                about,
            });
        }
        Ok(Some(turn))
    }

    /// Up to a hundred files starting at the given position.
    pub fn turn_files(&self, chat: i64, said: i64, from: u32) -> Result<Vec<TurnFile>, CoreError> {
        self.read(|c| {
            let turn = turn_changed(c, chat, said)?;
            let mut files: Vec<_> = turn
                .files
                .into_iter()
                .skip(from as usize)
                .take(100)
                .collect();
            if files.len() < 100 && turn.count > LISTED as u32 {
                let mut query = c.prepare(
                    "SELECT file FROM chat_turn_files WHERE said_id=?1 AND position>=?2
                     ORDER BY position LIMIT ?3",
                )?;
                let mut rows = query.query((said, from, 100 - files.len() as i64))?;
                while let Some(row) = rows.next()? {
                    files.push(serde_json::from_str(&row.get::<_, String>(0)?)?);
                }
            }
            Ok(files)
        })
    }

    /// Only a path listed for this reply can open a comparison.
    pub fn turn_file_states(
        &self,
        chat: i64,
        said: i64,
        path: &str,
    ) -> Result<Option<(i64, i64)>, CoreError> {
        self.read(|c| {
            let turn = turn_changed(c, chat, said)?;
            let listed = turn.files.iter().any(|file| file.path == path)
                || turn.count > LISTED as u32 && c.prepare_cached(
                    "SELECT 1 FROM chat_turn_files WHERE said_id=?1 AND json_extract(file,'$.path')=?2",
                )?.exists((said, path))?;
            Ok(listed.then_some((turn.before, turn.after)))
        })
    }

    /// A branch made between the end of a reply and its file list gets the list too.
    pub fn counting_turn(&self, said: i64) -> impl Drop + '_ {
        struct Counting<'a>(&'a Store, i64);
        impl Drop for Counting<'_> {
            fn drop(&mut self) {
                self.0
                    .counting
                    .lock()
                    .unwrap_or_else(std::sync::PoisonError::into_inner)
                    .retain(|_, original| *original != self.1);
            }
        }
        self.counting
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
            .insert(said, said);
        Counting(self, said)
    }

    /// The reply was saved before we counted. Only add its file list, leaving usage alone.
    pub fn save_turn_changes(&self, said: i64, mut changed: TurnChanged) -> Result<(), CoreError> {
        let later = split_files(&mut changed);
        let text = serde_json::to_string(&changed)?;
        let counting = self
            .counting
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let ((), news) = self.without_history_untold(|tx| {
            let saved = tx.conn.execute(
                "UPDATE chat_said SET turn_use=json_set(turn_use,'$.changed',json(?1))
                 WHERE id=?2 AND said_by='model' AND turn_use IS NOT NULL",
                (text, said),
            )?;
            if saved == 0 {
                return Ok(());
            }
            keep_rest(tx.conn, said, &later)?;
            for (&copy, &original) in counting.iter() {
                if original == said && copy != said {
                    let usage: Option<String> = tx.conn.query_row(
                        "SELECT turn_use FROM chat_said WHERE id=?1",
                        [said],
                        |row| row.get(0),
                    )?;
                    let saved = tx.conn.execute(
                        "UPDATE chat_said SET turn_use=?1 WHERE id=?2",
                        (crate::chat_points::files_only(usage.as_deref())?, copy),
                    )?;
                    if saved != 0 && !later.is_empty() {
                        copy_rest(tx.conn, said, copy)?;
                    }
                }
            }
            Ok(())
        })?;
        drop(counting);
        self.news.tell(news);
        Ok(())
    }
}

fn turn_changed(c: &rusqlite::Connection, chat: i64, said: i64) -> Result<TurnChanged, CoreError> {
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
}

pub(crate) fn split_files(turn: &mut TurnChanged) -> Vec<TurnFile> {
    turn.files.split_off(LISTED.min(turn.files.len()))
}

pub(crate) fn keep_rest(
    c: &rusqlite::Connection,
    said: i64,
    files: &[TurnFile],
) -> Result<(), CoreError> {
    if !files.is_empty() {
        let mut insert =
            c.prepare("INSERT INTO chat_turn_files(said_id, position, file) VALUES(?1, ?2, ?3)")?;
        for (i, file) in files.iter().enumerate() {
            insert.execute((said, (LISTED + i) as i64, serde_json::to_string(file)?))?;
        }
    }
    Ok(())
}

pub(crate) fn copy_rest(c: &rusqlite::Connection, was: i64, now: i64) -> Result<(), CoreError> {
    c.execute(
        "INSERT INTO chat_turn_files(said_id, position, file)
         SELECT ?2, position, file FROM chat_turn_files WHERE said_id=?1",
        (was, now),
    )?;
    Ok(())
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
        let mut after = list(&[
            ("made.rs", "e", 20),
            ("mine.rs", "f", 10),
            ("same.rs", "d", 1),
            ("theirs.rs", "g", 15),
        ]);
        let mut steps = TurnSteps::default();
        steps.named.insert("mine.rs".into());
        // Nobody of this turn touched the others, and no command ran that could have.
        assert_eq!(
            changed(&before, &after, &steps, |_, _, _| {}),
            [("mine.rs".to_owned(), CodeHow::Changed, false)]
        );
        // A command ran from second 18 to 21. What was written at 15 is still somebody else's.
        steps.commands.push((18_000, Some(21_000)));
        // The command wrote too recently for reusable marks, beside a named edit.
        if let Some(made) = after.paths.get_mut("made.rs") {
            made.marks = None;
        }
        steps.recent.insert("made.rs".into(), 20_000);
        let mut latest = None;
        assert_eq!(
            changed(&before, &after, &steps, |_, at, _| latest = latest.max(at)),
            [
                ("made.rs".to_owned(), CodeHow::New, true),
                ("mine.rs".to_owned(), CodeHow::Changed, false),
            ]
        );
        assert_eq!(latest, Some(20_000));
        let until = TurnBudget::default().until;
        assert_eq!(
            lines(b"a\nb\nc\n", b"a\nB\nc\nd\n", until),
            Some((2, 1, false))
        );
        assert_eq!(lines(b"old", b"new", Instant::now()), Some((1, 1, true)));
        assert_eq!(lines(b"", b"\0", until), None);
    }
}
