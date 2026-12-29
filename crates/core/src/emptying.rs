//! Removing things from the trash for good.
//!
//! It has two parts. First one change takes every word of what was chosen out of the
//! database, and notes which files have to go. From then on nobody finds anything of it.
//! After that the traces go, outside of any change: the files, and what SQLite leaves behind
//! in pages that it doesn't use any more. If that is cut off, the note is still there, and
//! `finish_emptying` goes on with it.
//!
//! What SQLite leaves behind (sqlite.org: pragma.html, "secure_delete", fts5.html, 6.13, and
//! lang_vacuum.html): with `secure_delete` a row that goes is overwritten, but not everything
//! that was ever moved within a page. Only writing the whole database anew leaves none of it.
//! The index for searching keeps the words of rows that went until it is built anew. (It has a
//! setting against that. That would stay on for good, make every change slower, and still
//! leave some.) And until the log is emptied, all of it is in there as well.

use std::collections::{BTreeMap, BTreeSet, HashSet};
use std::path::Path;

use rusqlite::types::FromSql;
use rusqlite::{CachedStatement, Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use unicode_normalization::UnicodeNormalization;

use crate::backup_files::without_name;
use crate::claims::without_quotes;
use crate::edit_events::Said;
use crate::files::{take_away, written_at};
use crate::issues::issue_name;
use crate::moved_issues::old_ids;
use crate::room::NoRoom;
use crate::sent::{needed, those_that_stay};
use crate::sizes::changed_at_once;
use crate::store::SYSTEM;
use crate::things::begin;
use crate::trash::{Binned, in_events, may_use_it, table, word};
use crate::undo_rules::GONE;
use crate::views::branch_name;
use crate::{
    CoreError, Ctx, Emptied, Field, FilesThatStay, Ms, ShownInTrash, Store, TrashKind, Tx,
    chat_search, search,
};

/// Where the note is that something has to be finished.
const SETTING: &str = "emptying";

/// What a notice says in the place of a file's name.
const REMOVED_FILE: &str = "a file that was removed for good";

/// What is still to be done.
#[derive(Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
struct Unfinished {
    /// Counted up by each emptying, so that one of them never clears the note of another.
    round: u64,
    /// When something was removed last.
    at: Ms,
    /// By their hashes, the files of what was removed, each with when it was written. One that
    /// is sent again after this is another one.
    files: BTreeMap<String, i64>,
    /// How many there were besides these. They are gone.
    gone: usize,
    /// Nothing of the words is left in the database any more, only files.
    written_anew: bool,
    /// And nothing in its log either. From then on only the files are looked at, however long
    /// one of them stays.
    only_files: bool,
    /// The sessions of agents that were still at work when an issue went whose name is in the
    /// name of their folder. That goes once they have ended.
    sessions: BTreeSet<String>,
    /// And no file either, so there is nothing to do until one of these has ended.
    only_folders: bool,
    /// The history has said that only such a name is left, and nothing was removed since. So
    /// it says nothing again when one of these has ended, as long as another one hasn't.
    told: bool,
}

impl Unfinished {
    /// Something has just been taken out of the database, and the traces of it are to go.
    fn begins(&mut self, now: Ms) {
        self.round += 1;
        self.at = now;
        (self.written_anew, self.only_files, self.only_folders) = (false, false, false);
    }

    /// Whether the owner knows all that is so: only names of folders are left in which agents
    /// are still at work. One of those agents may have left since, and its folder is on its
    /// way out.
    fn is_about_folders(&self) -> bool {
        self.only_folders || self.told && !self.sessions.is_empty()
    }

    fn of(conn: &Connection) -> Result<Option<Unfinished>, CoreError> {
        let sql = "SELECT value FROM settings WHERE key = ?1";
        let value: Option<String> = conn.query_row(sql, [SETTING], |r| r.get(0)).optional()?;
        // If it can't be read, everything but the files still can be finished.
        Ok(value.map(|value| serde_json::from_str(&value).unwrap_or_default()))
    }

    fn save(&self, tx: &Tx) -> Result<(), CoreError> {
        tx.conn.execute(
            "INSERT INTO settings(key, value) VALUES(?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![SETTING, serde_json::to_string(self)?],
        )?;
        Ok(())
    }
}

/// Files of what was removed that are still there, and why.
pub(crate) fn files_that_stay(conn: &Connection, dir: &Path) -> Result<FilesThatStay, CoreError> {
    let todo = Unfinished::of(conn)?.unwrap_or_default();
    those_that_stay(conn, dir, todo.files.iter())
}

/// Whether something was removed whose traces can still be there. The name of a folder that an
/// agent is at work in doesn't count: there is nothing that anybody could do about that. And
/// while one of several such agents is still at work, the folder of one that has left doesn't
/// count either. The history says nothing about that one, so nobody would hear when it is gone.
pub(crate) fn is_unfinished(conn: &Connection) -> Result<bool, CoreError> {
    Ok(Unfinished::of(conn)?.is_some_and(|todo| !todo.is_about_folders()))
}

impl Store {
    /// Removes exactly these things from the trash for good, with what went along with them.
    /// All of them or none. Their numbers stay taken, and the history still says who did
    /// what and when. Owner only.
    ///
    /// Something that is on one of them and in the trash by itself has to be chosen too, or
    /// it could never come back: the refusal names it. And each has to be there since it was
    /// shown. Otherwise somebody has had it back meanwhile, and there can be more on it now.
    pub fn empty_trash(&self, ctx: &Ctx, these: &[ShownInTrash]) -> Result<Emptied, CoreError> {
        may_use_it(ctx)?;
        changed_at_once(these.len())?;
        // Before the first row is touched. It costs time with every change, so it goes off
        // again once all is done.
        let paused = self.is_going_back();
        if !paused {
            self.overwrite_what_goes(true)?;
        }
        let removed = self.write(ctx, "empty_trash", &these, |tx| {
            // If the pause ended meanwhile, we still didn't turn on overwriting.
            if paused {
                return Err(CoreError::GoingBack);
            }
            let (mut chosen, mut came_again) = (Vec::new(), Vec::new());
            let mut teams = BTreeMap::new();
            for ShownInTrash { kind, id, at, shared_projects } in these {
                let one = Binned::find(tx.conn, *kind, id)?.inside()?;
                can_be_removed(tx.conn, &one)?;
                if one.kind == TrashKind::Team {
                    teams.insert(crate::claims::team_prefix(tx.conn, one.id)?, shared_projects);
                }
                if one.since != Some(*at) {
                    came_again.push(one.name.clone());
                }
                if !chosen
                    .iter()
                    .any(|other: &Binned| (other.kind, other.id) == (one.kind, one.id))
                {
                    chosen.push(one);
                }
            }
            if chosen.is_empty() {
                return Ok(0);
            }
            if !teams.is_empty() {
                let current = crate::trash_list::shared_projects(tx.conn)?;
                for project in &current {
                    if project.teams.iter().all(|t| teams.contains_key(t))
                        && project.teams.iter().any(|t| !teams[t].contains(project))
                    {
                        return Err(CoreError::Invalid(format!(
                            "Nothing was removed. The list has changed for project number {}. Look at the trash again, then choose what goes.",
                            project.id
                        )));
                    }
                }
                // A former partner may now be the only team. A put-back
                // and a second trashing can have the same time as the first.
                if came_again.is_empty() {
                    for (team, shown) in &teams {
                        if shown.iter().any(|p| !current.contains(p)) {
                            came_again.push(team.clone());
                        }
                    }
                }
            }
            if !came_again.is_empty() && !teams.is_empty() {
                return Err(CoreError::Invalid(format!(
                    "Nothing was removed. The list has changed for {}. Look at the trash again, then choose what goes.",
                    came_again.join(", ")
                )));
            }
            if !came_again.is_empty() {
                return Err(CoreError::Invalid(format!(
                    "Nothing was removed, because there can be more on something by now than you \
                     have seen: {}. Since you looked, somebody put that back, and it went to the \
                     trash again. Look at the trash again, then choose what goes.",
                    came_again.join(", ")
                )));
            }
            empty(tx, self.dir(), &chosen)?;
            Ok(u32::try_from(chosen.len()).unwrap_or(u32::MAX))
        });
        if !paused && removed.is_err() {
            self.overwrite_what_goes(false)?;
        }
        let removed = removed?;
        // What was chosen is gone, whatever comes of the traces. They are tried again.
        let finished = self.finish_emptying().unwrap_or(false);
        let has_no_words = |todo: Option<Unfinished>| todo.is_none_or(|todo| todo.written_anew);
        if !paused && has_no_words(self.read(Unfinished::of)?) {
            // Also if nothing went just now: nothing was chosen, or it was done before.
            self.overwrite_what_goes(false)?;
        }
        Ok(Emptied {
            removed,
            finished,
            // Only the server makes any.
            changed_copies: 0,
        })
    }

    /// Finishes what emptying the trash began, if there is something to finish. Whoever runs
    /// the store calls this once it is open, and again from time to time: it was cut off, or
    /// something else was reading the database. Most of the time there is nothing to do.
    ///
    /// Not where a backup is only looked at, because that stays as it is.
    ///
    /// Says whether nothing is left of it, but for the name of a folder that an agent is still
    /// at work in.
    pub fn finish_emptying(&self) -> Result<bool, CoreError> {
        // Even a saved reply can bring us here again.
        self.takes_changes()?;
        let Some(todo) = self.read(Unfinished::of)? else {
            return Ok(true);
        };
        // Not in a folder that somebody has just put in the place of this one.
        if !self.is_in_place() {
            return Ok(false);
        }
        let Some(todo) = self.forget_folders(todo)? else {
            return Ok(true);
        };
        self.takes_changes()?;
        if todo.only_folders {
            return Ok(true);
        }
        // Whatever comes of the files: one that is locked holds up nothing else.
        let files = self.take_files_away(&todo);
        if matches!(files, Err(CoreError::GoingBack)) {
            return Err(CoreError::GoingBack);
        }
        if !todo.only_files {
            if !todo.written_anew && !self.leaves_no_words(&todo)? {
                return Ok(false);
            }
            // All that was in the database before is written over once the log is in there, and
            // then the log has nothing of it either.
            if !self.log_is_empty()? {
                return Ok(false);
            }
        }
        // Until they are gone, nobody is told that they are.
        let stay = self.read(|conn| those_that_stay(conn, self.dir(), todo.files.iter()))?;
        if files.is_err() || stay != FilesThatStay::default() {
            if !todo.only_files {
                self.note(&todo, |now| {
                    now.only_files = true;
                    // One can stay for good, and nobody has to remember all the others as long.
                    let all = now.files.len();
                    now.files
                        .retain(|sha, _| written_at(self.dir(), sha).is_some());
                    now.gone += all - now.files.len();
                })?;
            }
            self.takes_changes()?;
            return files.map(|()| false);
        }
        // Before the change, because it looks at the disk.
        let in_backups = self.has_copies_from(todo.at);
        // One line for the emptying, and one when the last such agent has gone. In between it is
        // only a note of the program's own. Whatever changes either of the two has another round.
        let is_said = !(todo.told && !todo.sessions.is_empty());
        let finish = |tx: &Tx| {
            self.takes_changes()?;
            // Somebody may have emptied more of it meanwhile, and finishes that.
            let now = Unfinished::of(tx.conn)?.filter(|now| now.round == todo.round);
            let Some(mut now) = now else {
                return Ok(false);
            };
            let files = now.gone + now.files.len();
            let at_work = !now.sessions.is_empty();
            if at_work {
                now.files.clear();
                now.gone = 0;
                (now.only_files, now.only_folders) = (true, true);
                now.save(tx)?;
            } else {
                tx.conn
                    .execute("DELETE FROM settings WHERE key = ?1", [SETTING])?;
            }
            if is_said {
                tx.event(
                    "trash.finished",
                    None,
                    Value::Null,
                    json!({ "files": files, "in_backups": in_backups, "at_work": at_work }),
                )?;
            }
            Ok(true)
        };
        match is_said {
            true => self.write(&SYSTEM, "finish_emptying", &(), finish),
            false => self.without_history(finish),
        }
    }

    /// Whether all that is left are files that stay, each for a reason that `files_that_stay`
    /// knows. If the last attempt didn't fail, then nothing is wrong, however long they stay.
    pub fn waits_only_for_files(&self) -> Result<bool, CoreError> {
        let todo = self.read(Unfinished::of)?;
        Ok(todo.is_some_and(|todo| todo.only_files))
    }

    /// Whether there is something to look at from time to time: traces of something that was
    /// removed, or an agent that is still at work in a folder that is called like it.
    pub fn has_traces(&self) -> Result<bool, CoreError> {
        Ok(self.read(Unfinished::of)?.is_some())
    }

    /// Once a session has ended, nobody goes by its folder any more. If that is called like
    /// something that was removed while an agent was at work there, its name goes now, and its
    /// traces as those of everything else.
    fn forget_folders(&self, todo: Unfinished) -> Result<Option<Unfinished>, CoreError> {
        if self.read(|conn| ended(conn, &todo.sessions))?.is_empty() {
            return Ok(Some(todo));
        }
        self.overwrite_what_goes(true)?;
        // Nobody has decided anything, so the history has no line for it.
        let now = self.without_history(|tx| {
            self.takes_changes()?;
            let Some(mut now) = Unfinished::of(tx.conn)? else {
                return Ok(None);
            };
            let over = ended(tx.conn, &now.sessions)?;
            if !over.is_empty() {
                forget_where(tx.conn, &over)?;
                now.sessions.retain(|session| !over.contains(session));
                now.told |= now.only_folders;
                now.begins(tx.now);
                now.save(tx)?;
            }
            Ok(Some(now))
        });
        if now.is_err() {
            self.overwrite_what_goes(false)?;
        }
        now
    }

    /// Writes the database anew without what was removed, and notes that it is done. So a
    /// program that begins to read meanwhile, and keeps the log from being emptied, doesn't
    /// cost all of it again. Says no if somebody reads the log already, or if more was removed
    /// meanwhile.
    fn leaves_no_words(&self, todo: &Unfinished) -> Result<bool, CoreError> {
        self.overwrite_what_goes(true)?;
        // Before the long part: as long as somebody reads the log, nothing can leave it.
        if !self.log_is_empty()? {
            return Ok(false);
        }
        if let Some(disk) = self.lacks_room()? {
            return Err(disk.refusal());
        }
        if let Err(error) = self.write_anew() {
            if matches!(error, CoreError::GoingBack) {
                return Err(error);
            }
            // The log can have grown to the size of the database until then, and would stay
            // that large.
            let _ = self.log_is_empty();
            return Err(error);
        }
        let noted = self.note(todo, |now| now.written_anew = true)?;
        if noted {
            self.overwrite_what_goes(false)?;
        }
        Ok(noted)
    }

    /// Notes how far it has come. Says no if more was removed meanwhile.
    fn note(&self, todo: &Unfinished, how: impl Fn(&mut Unfinished)) -> Result<bool, CoreError> {
        // It changes nothing that anybody would look for in the history.
        self.without_history(|tx| {
            // The pause can have begun while SQLite was writing the database anew.
            self.takes_changes()?;
            let now = Unfinished::of(tx.conn)?.filter(|now| now.round == todo.round);
            let Some(mut now) = now else {
                return Ok(false);
            };
            how(&mut now);
            now.save(tx)?;
            Ok(true)
        })
    }

    /// The disk without the space that the rest needs, if that is what is missing.
    pub(crate) fn no_room_to_finish(&self) -> Result<Option<NoRoom>, CoreError> {
        match self.read(Unfinished::of)? {
            Some(todo) if !todo.written_anew => self.lacks_room(),
            _ => Ok(None),
        }
    }

    /// Takes away the files of what was removed, if nothing else needs them.
    fn take_files_away(&self, todo: &Unfinished) -> Result<(), CoreError> {
        // Nobody has to wait for a file that is another one by now, or gone.
        let is_there = |(sha, at): (&String, &i64)| written_at(self.dir(), sha) == Some(*at);
        if !todo.files.iter().any(is_there) {
            return Ok(());
        }
        self.while_nobody_writes(|conn| {
            self.takes_changes()?;
            let needed = needed(conn, self.now())?;
            let files = todo.files.iter().filter(|(sha, _)| !needed.contains(*sha));
            take_away(self, files.map(|(sha, written)| (sha.as_str(), *written)))
        })
    }
}

// ---- What goes ----

/// Refuses what isn't in the trash by itself, and everybody who did something here.
fn can_be_removed(conn: &Connection, one: &Binned) -> Result<(), CoreError> {
    if one.kind == TrashKind::Crew {
        return Err(CoreError::Invalid(format!(
            "{} is retired, and nobody who did something here is ever removed. Its name stays \
             on all of it.",
            one.name
        )));
    }
    if let Some(project) = one.went_with() {
        let project = Binned::numbered(conn, TrashKind::Project, project)?;
        return Err(CoreError::Invalid(format!(
            "{} went to the trash with {}. Choose that one, and all of it goes.",
            one.name, project.name
        )));
    }
    Ok(())
}

/// The numbers of everything that goes, of each kind.
#[derive(Debug, Default)]
struct Going(BTreeMap<TrashKind, BTreeSet<i64>>);

impl Going {
    /// What was chosen, and everything that is on it or in it.
    fn from(conn: &Connection, chosen: &[Binned]) -> Result<Going, CoreError> {
        let mut going = Going::default();
        for one in chosen {
            going.0.entry(one.kind).or_default().insert(one.id);
        }
        // From the largest to the smallest, so that each brings along what it has.
        for (kind, sql) in [
            (
                TrashKind::Project,
                "SELECT id FROM projects WHERE team_id IN (SELECT value FROM json_each(:teams))",
            ),
            (
                TrashKind::Label,
                "SELECT id FROM labels WHERE team_id IN (SELECT value FROM json_each(:teams))",
            ),
            (
                TrashKind::Issue,
                "SELECT id FROM issues WHERE team_id IN (SELECT value FROM json_each(:teams))
                     OR trashed_with IN (SELECT value FROM json_each(:projects))",
            ),
            (
                TrashKind::Fact,
                "SELECT id FROM brain WHERE team_id IN (SELECT value FROM json_each(:teams))
                     OR project_id IN (SELECT value FROM json_each(:projects))",
            ),
            (
                TrashKind::File,
                "SELECT id FROM attachments
                 WHERE issue_id IN (SELECT value FROM json_each(:issues))",
            ),
            (
                TrashKind::Link,
                "SELECT id FROM links WHERE issue_id IN (SELECT value FROM json_each(:issues))",
            ),
            (
                TrashKind::Comment,
                "SELECT id FROM comments WHERE issue_id IN (SELECT value FROM json_each(:issues))",
            ),
        ] {
            let mut statement = conn.prepare(&format!(
                "SELECT it.id FROM ({sql}) it JOIN {} there ON there.id = it.id
                 WHERE there.emptied_at IS NULL",
                table(kind)
            ))?;
            for (name, of) in [
                (":teams", TrashKind::Team),
                (":projects", TrashKind::Project),
                (":issues", TrashKind::Issue),
            ] {
                if let Some(at) = statement.parameter_index(name)? {
                    statement.raw_bind_parameter(at, going.list(of))?;
                }
            }
            let mut found = Vec::new();
            let mut rows = statement.raw_query();
            while let Some(row) = rows.next()? {
                found.push(row.get::<_, i64>(0)?);
            }
            going.0.entry(kind).or_default().extend(found);
        }
        Ok(going)
    }

    fn of(&self, kind: TrashKind) -> impl Iterator<Item = i64> {
        self.0.get(&kind).into_iter().flatten().copied()
    }

    /// Their numbers as a query takes them.
    fn list(&self, kind: TrashKind) -> String {
        json!(self.of(kind).collect::<Vec<_>>()).to_string()
    }

    /// Refuses it if something would go along that is in the trash by itself and that nobody
    /// chose.
    fn all_chosen(&self, conn: &Connection, chosen: &[Binned]) -> Result<(), CoreError> {
        let mut missing = Vec::new();
        for (kind, ids) in &self.0 {
            for id in ids {
                let one = Binned::numbered(conn, *kind, *id)?;
                let is_chosen = chosen.iter().any(|c| (c.kind, c.id) == (one.kind, one.id));
                if !is_chosen && one.is_there_by_itself() {
                    missing.push(match one.issue {
                        Some(issue) => {
                            let issue = Binned::numbered(conn, TrashKind::Issue, issue)?;
                            format!("{} on {}", one.name, issue.name)
                        }
                        None => one.name,
                    });
                }
            }
        }
        if missing.is_empty() {
            return Ok(());
        }
        let (it, them) = match missing.len() {
            1 => ("It is", "it"),
            _ => ("They are", "them"),
        };
        Err(CoreError::Invalid(format!(
            "Nothing was removed, because something else would go along that wasn't chosen: {}. \
             {it} in the trash too. Choose {them} as well, or put {them} back first.",
            missing.join(", ")
        )))
    }
}

/// Takes everything out of the database that says something about these.
fn empty(tx: &Tx, dir: &Path, chosen: &[Binned]) -> Result<(), CoreError> {
    // A team still in the trash can come back with its shared projects.
    let teams: Vec<_> = chosen
        .iter()
        .filter(|one| one.kind == TrashKind::Team)
        .map(|one| one.id)
        .collect();
    if !teams.is_empty() {
        let leaving = json!(teams).to_string();
        for team in teams {
            crate::trash::pass_projects(tx.conn, team, crate::trash::Lead::Empty(&leaving))?;
        }
        // The departing lead now occupies the other team's old seat.
        // A lead that simply lost its last partner needs a fresh look too.
        tx.conn.execute(
            "UPDATE teams SET trashed_at=max(trashed_at+1,?1)
             WHERE trashed_at IS NOT NULL AND emptied_at IS NULL
               AND id NOT IN (SELECT value FROM json_each(?2))
               AND id IN (SELECT p.team_id FROM projects p JOIN project_teams m ON m.project_id=p.id
                          WHERE m.team_id IN (SELECT value FROM json_each(?2)))",
            (tx.now, &leaving),
        )?;
    }
    let going = Going::from(tx.conn, chosen)?;
    going.all_chosen(tx.conn, chosen)?;
    let mut todo = Unfinished::of(tx.conn)?.unwrap_or_default();
    todo.begins(tx.now);
    todo.told = false;

    copies_of_comments(tx, &going)?;
    proofs_of_checks(tx, &going)?;
    rejected_answers(tx.conn, &going)?;
    todo.sessions.extend(folders_named_after_it(tx, &going)?);
    names_in_notices(tx, &going)?;
    todo.files.extend(its_files(tx.conn, dir, &going)?);
    stay_without_their_project(tx, &going)?;
    imported_words(tx.conn, &going)?;
    for (kind, sql) in BLANK {
        let list = going.list(*kind);
        let values: &[(&str, &dyn rusqlite::ToSql)] = &[(":these", &list), (":now", &tx.now)];
        let mut statement = tx.conn.prepare(sql)?;
        // Not each of them has the time in it.
        let used = values
            .iter()
            .filter(|(name, _)| sql.contains(name))
            .copied()
            .collect::<Vec<_>>();
        statement.execute(used.as_slice())?;
    }
    if going.of(TrashKind::Team).next().is_some() {
        repositories_of_nobody(tx.conn)?;
    }
    for (kind, of) in [
        (TrashKind::Issue, "issue"),
        (TrashKind::Comment, "comment"),
        (TrashKind::Fact, "learned"),
        (TrashKind::File, search::FILE),
    ] {
        for id in going.of(kind) {
            search::take_out(tx.conn, of, id)?;
        }
    }
    // The words of rows that are gone stay in the index until it is built anew.
    tx.conn
        .execute("INSERT INTO search(search) VALUES('rebuild')", [])?;
    // Chats are found in a table of their own, and its index keeps words in the same way.
    if going.of(TrashKind::Chat).next().is_some() {
        chat_search::take_out(tx.conn, &going.list(TrashKind::Chat))?;
    }
    blank_the_history(tx, &going)?;
    blank_the_replies(tx.conn)?;
    todo.save(tx)?;

    let ids = chosen.iter().map(|one| match one.kind {
        TrashKind::Issue | TrashKind::Team => json!({ "kind": one.kind, "id": one.name }),
        _ => json!({ "kind": one.kind, "id": one.id }),
    });
    let ids: Value = ids.collect();
    tx.event("trash.empty", None, Value::Null, json!({ "these": ids }))
}

/// What becomes of each row. `:these` are the numbers of the things of one kind.
///
/// The row stays, with its number, who made it and when. A test goes through every column of
/// the database that has text in it, so nobody can add one and forget it here.
const BLANK: &[(TrashKind, &str)] = &[
    (
        TrashKind::Issue,
        "UPDATE imported_history SET who = '', what = '', before = NULL, after = NULL, theirs = '',
             emptied_at = :now
         WHERE issue_id IN (SELECT value FROM json_each(:these)) AND emptied_at IS NULL",
    ),
    (
        TrashKind::Link,
        "UPDATE links SET url='',title='',subtitle=NULL,emptied_at=:now,trashed_at=coalesce(trashed_at,:now)
         WHERE id IN (SELECT value FROM json_each(:these))",
    ),
    (
        TrashKind::Issue,
        "UPDATE issues SET parent_id = NULL
         WHERE parent_id IN (SELECT value FROM json_each(:these))",
    ),
    (
        TrashKind::Issue,
        "UPDATE issues SET title = '', description = '', type = NULL, area = NULL,
             stuck_reason = NULL, stuck_at = NULL, stuck_by = NULL, estimate = NULL,
             due_on = NULL, project_id = NULL, parent_id = NULL, touches = '[]', emptied_at = :now,
             trashed_at = coalesce(trashed_at, :now), trashed_with = NULL
         WHERE id IN (SELECT value FROM json_each(:these))",
    ),
    (
        TrashKind::Issue,
        "DELETE FROM done_means WHERE issue_id IN (SELECT value FROM json_each(:these))",
    ),
    (
        TrashKind::Issue,
        "DELETE FROM relations WHERE from_id IN (SELECT value FROM json_each(:these))
             OR to_id IN (SELECT value FROM json_each(:these))",
    ),
    (
        TrashKind::Issue,
        "DELETE FROM issue_owners WHERE issue_id IN (SELECT value FROM json_each(:these))",
    ),
    (
        TrashKind::Issue,
        "DELETE FROM issue_labels WHERE issue_id IN (SELECT value FROM json_each(:these))",
    ),
    (
        // The branch of a pull request is often called like its issue. One that is about
        // another issue too stays as it is, because that issue shows it. `pulls.rs` keeps no
        // words of one that belongs to no issue, so the next look doesn't bring them back.
        TrashKind::Issue,
        "UPDATE pull_requests SET title = '', branch = ''
         WHERE id IN (SELECT pull_id FROM issue_pulls
                 WHERE issue_id IN (SELECT value FROM json_each(:these)))
             AND id NOT IN (SELECT pull_id FROM issue_pulls
                 WHERE issue_id NOT IN (SELECT value FROM json_each(:these)))",
    ),
    (
        TrashKind::Issue,
        "DELETE FROM issue_pulls WHERE issue_id IN (SELECT value FROM json_each(:these))",
    ),
    (
        TrashKind::Issue,
        "UPDATE handoffs SET tried = '', quotes = '[]', works = '', next = '', branch = NULL,
             reason = NULL
         WHERE issue_id IN (SELECT value FROM json_each(:these))",
    ),
    (
        TrashKind::Issue,
        "DELETE FROM ask_shifts WHERE ask_id IN (
             SELECT id FROM asks WHERE issue_id IN (SELECT value FROM json_each(:these)))",
    ),
    (
        TrashKind::Issue,
        "UPDATE asks SET question = '', choices = '[]', pick = NULL, reason = NULL,
             meanwhile = NULL, answer = iif(answer IS NULL, NULL, ''),
             told_at = coalesce(told_at, :now), closed_at = coalesce(closed_at, :now)
         WHERE issue_id IN (SELECT value FROM json_each(:these))",
    ),
    (
        // A line of the inbox has no words, only what it is about. That is gone.
        TrashKind::Issue,
        "DELETE FROM inbox WHERE issue_id IN (SELECT value FROM json_each(:these))",
    ),
    (
        TrashKind::Comment,
        "UPDATE inbox SET comment_id = NULL
         WHERE comment_id IN (SELECT value FROM json_each(:these))",
    ),
    (
        TrashKind::Comment,
        "UPDATE comments SET body = '', check_mark = NULL, emptied_at = :now,
             trashed_at = coalesce(trashed_at, :now)
         WHERE id IN (SELECT value FROM json_each(:these))",
    ),
    (
        TrashKind::File,
        "UPDATE attachments SET name = '', emptied_at = :now,
             trashed_at = coalesce(trashed_at, :now)
         WHERE id IN (SELECT value FROM json_each(:these))",
    ),
    (
        // What is in a file can be told from its hash by whoever has the same one.
        TrashKind::File,
        "UPDATE attachment_versions SET sha = '', size = 0
         WHERE attachment_id IN (SELECT value FROM json_each(:these))",
    ),
    (
        TrashKind::Project,
        "UPDATE projects SET name = '', goal = '', color = NULL, starts_on = NULL, due_on = NULL,
             health = NULL, agreement = '', emptied_at = :now,
             trashed_at = coalesce(trashed_at, :now)
         WHERE id IN (SELECT value FROM json_each(:these))",
    ),
    (
        TrashKind::Project,
        "UPDATE project_roles SET shown_name = NULL
         WHERE project_id IN (SELECT value FROM json_each(:these))",
    ),
    (
        TrashKind::Team,
        "DELETE FROM project_teams WHERE team_id IN (SELECT value FROM json_each(:these))",
    ),
    (
        TrashKind::Project,
        "DELETE FROM project_teams WHERE project_id IN (SELECT value FROM json_each(:these))",
    ),
    (
        TrashKind::Project,
        "DELETE FROM project_labels WHERE project_id IN (SELECT value FROM json_each(:these))",
    ),
    (
        TrashKind::Label,
        "UPDATE labels SET name = '', grp = NULL, color = NULL, pick_one = 0, emptied_at = :now,
             trashed_at = coalesce(trashed_at, :now)
         WHERE id IN (SELECT value FROM json_each(:these))",
    ),
    (
        TrashKind::Label,
        "DELETE FROM issue_labels WHERE label_id IN (SELECT value FROM json_each(:these))",
    ),
    (
        TrashKind::Label,
        "DELETE FROM project_labels WHERE label_id IN (SELECT value FROM json_each(:these))",
    ),
    (
        TrashKind::Fact,
        "UPDATE brain SET text = '', source = NULL, check_again_on = NULL, emptied_at = :now,
             trashed_at = coalesce(trashed_at, :now)
         WHERE id IN (SELECT value FROM json_each(:these))",
    ),
    (
        // Which agents are limited to it stays, or they could work in every team.
        TrashKind::Team,
        "UPDATE teams SET name = '', repos = '[]', proof_rules = '{}', emptied_at = :now,
             trashed_at = coalesce(trashed_at, :now)
         WHERE id IN (SELECT value FROM json_each(:these))",
    ),
    (
        // No two statuses of a team have the same name, not even for a moment, and somebody can
        // have called one by the number of another. No name that anybody gives begins with a
        // space: see `readable_name`.
        TrashKind::Team,
        "UPDATE statuses SET name = ' ' || id
         WHERE team_id IN (SELECT value FROM json_each(:these))",
    ),
    (
        // Where its model was stays: that is no word of it. The name of the model can be one.
        TrashKind::Chat,
        "UPDATE chats SET name = '', named = 0, model = '', tuning = '{}', instructions = '',
             their_id = NULL, copies = '[]', emptied_at = :now, trashed_at = coalesce(trashed_at, :now)
         WHERE id IN (SELECT value FROM json_each(:these))",
    ),
    (
        TrashKind::Chat,
        "DELETE FROM chat_files WHERE said_id IN (SELECT id FROM chat_said
             WHERE chat_id IN (SELECT value FROM json_each(:these)))",
    ),
    (
        TrashKind::Chat,
        "DELETE FROM chat_said WHERE chat_id IN (SELECT value FROM json_each(:these))",
    ),
    (
        // What the owner had begun to write there, which the window keeps under this name.
        TrashKind::Chat,
        "DELETE FROM prefs WHERE key IN
             (SELECT 'draft.chat.' || value FROM json_each(:these))",
    ),
    (
        TrashKind::Team,
        "DELETE FROM repo_teams WHERE team_id IN (SELECT value FROM json_each(:these))",
    ),
];

// ---- Where its words are besides its own row ----

/// What Nonlinear copied out of comments goes with them. No words are compared to find it,
/// because somebody may have written the same by hand: an automatic handoff has a note of
/// whom it quotes, and the event of a check that failed names the handoff with the same words.
fn copies_of_comments(tx: &Tx, going: &Going) -> Result<(), CoreError> {
    let gone: BTreeSet<i64> = going.of(TrashKind::Comment).collect();
    if gone.is_empty() {
        return Ok(());
    }
    let list = going.list(TrashKind::Comment);
    let mut statement = tx.conn.prepare(
        "SELECT id, tried, quotes FROM handoffs WHERE automatic AND issue_id IN
             (SELECT issue_id FROM comments WHERE id IN (SELECT value FROM json_each(?1)))",
    )?;
    let handoffs = statement
        .query_map([&list], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .collect::<Result<Vec<(i64, String, String)>, _>>()?;
    for (id, tried, quotes) in handoffs {
        if let Some((tried, quotes)) = without_quotes(&tried, &quotes, &gone)? {
            tx.conn.execute(
                "UPDATE handoffs SET tried = ?1, quotes = ?2 WHERE id = ?3",
                params![tried, quotes, id],
            )?;
        }
    }
    tx.conn.execute(
        "UPDATE handoffs SET next = '' WHERE id IN
             (SELECT after ->> 'handoff' FROM events
              WHERE kind = 'check.fail' AND after ->> 'comment' IN (SELECT value FROM json_each(?1))
                AND issue_id IN (SELECT issue_id FROM comments
                    WHERE id IN (SELECT value FROM json_each(?1))))",
        [&list],
    )?;
    Ok(())
}

/// A check that passed puts its words under each line that wasn't met yet, as its proof. That
/// copy goes with the comment, wherever it is by now: under the line, unless somebody has
/// proven that anew, and in the history of the lines.
fn proofs_of_checks(tx: &Tx, going: &Going) -> Result<(), CoreError> {
    // With what the comment said then, whatever it says now.
    let mut statement = tx.conn.prepare(
        "SELECT its.issue_id, its.at, its.actor, its.after -> 'ids', coalesce(
             (SELECT changed.before ->> '$.fields.body' FROM events changed
              WHERE changed.issue_id = its.issue_id AND changed.kind = 'comment.body'
                AND changed.after ->> 'comment' = comments.id ORDER BY changed.id LIMIT 1), body)
         FROM comments JOIN events its ON its.issue_id = comments.issue_id
             AND its.kind = 'check.pass' AND its.after ->> 'comment' = comments.id
         WHERE comments.id IN (SELECT value FROM json_each(?1))",
    )?;
    let checks = statement
        .query_map([going.list(TrashKind::Comment)], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
        })?
        .collect::<Result<Vec<(i64, Ms, String, String, String)>, _>>()?;
    // When it was met, by whom and with which words: then it is from this check.
    for (issue, at, by, lines, words) in checks {
        tx.conn.execute(
            "UPDATE done_means SET proof = NULL WHERE met_at = ?1 AND author = ?2 AND proof = ?3
                 AND id IN (SELECT value FROM json_each(?4))",
            params![at, by, words, lines],
        )?;
        // An event of the lines has all that was known of each, on both sides. One of a new
        // proof has the old one.
        tx.conn.execute(
            "UPDATE events SET before = ?1, after = ?1
             WHERE issue_id = ?2 AND kind = 'issue.done_means' AND EXISTS(
                 SELECT 1 FROM (SELECT value AS line FROM json_each(before, '$.fields.done_means')
                     UNION ALL SELECT value FROM json_each(after, '$.fields.done_means'))
                 WHERE line -> 'met' ->> 'at' = ?3 AND line -> 'met' ->> 'by' = ?4
                     AND line -> 'met' ->> 'proof' = ?5
                     AND line ->> 'id' IN (SELECT value FROM json_each(?6)))",
            params![GONE, issue, at, by, words, lines],
        )?;
        tx.conn.execute(
            "UPDATE events SET before = ?1, after = ?1
             WHERE issue_id = ?2 AND kind = 'proof.add' AND before ->> 'met_at' = ?3
                 AND before ->> 'by' = ?4 AND before ->> 'proof' = ?5",
            params![GONE, issue, at, by, words],
        )?;
    }
    Ok(())
}

/// An answer that the owner never gave is only in the history of its question. It goes with
/// the decision that it made. Any other answer stays: that is where it was said.
fn rejected_answers(conn: &Connection, going: &Going) -> Result<(), CoreError> {
    let condition = "kind IN ('ask.report', 'ask.reopen')
             AND coalesce(after ->> 'decision', before ->> 'decision') IN
                 (SELECT before ->> 'decision' FROM events WHERE kind = 'ask.reopen'
                      AND before ->> 'decision' IN (SELECT value FROM json_each(?2)))";
    if going.of(TrashKind::Fact).next().is_none() {
        return Ok(());
    }
    blank(conn, condition, going.list(TrashKind::Fact))
}

/// Nonlinear proposes a name for the branch of each issue, made from its title, and an agent
/// can have worked in a folder that is called like that. Which folder a session was in that
/// is over matters to nobody, so then it goes. Gives back the others, which are still at work:
/// see `Store::forget_folders`.
fn folders_named_after_it(tx: &Tx, going: &Going) -> Result<Vec<String>, CoreError> {
    let mut branches = HashSet::new();
    for issue in going.of(TrashKind::Issue) {
        branches.extend(branches_of(tx.conn, issue)?);
    }
    if branches.is_empty() {
        return Ok(Vec::new());
    }
    // Work remembers its folder even after the session moves.
    let claims: Vec<i64> = named_so(
        tx.conn,
        "SELECT id, folder, NULL FROM work_places WHERE folder IS NOT NULL",
        &branches,
    )?;
    tx.conn.execute(
        "UPDATE work_places SET folder = NULL WHERE id IN (SELECT value FROM json_each(?1))",
        [json!(claims).to_string()],
    )?;
    let sessions: Vec<i64> = named_so(
        tx.conn,
        "SELECT rowid, folder, worktree FROM sessions WHERE ended_at IS NOT NULL",
        &branches,
    )?;
    tx.conn.execute(
        "UPDATE sessions SET folder = '', worktree = NULL
         WHERE rowid IN (SELECT value FROM json_each(?1))",
        [json!(sessions).to_string()],
    )?;
    // An unnamed claim can have run out in a folder the session has since left.
    let claims: Vec<i64> = named_so(
        tx.conn,
        "SELECT c.id, c.quiet_folder, c.quiet_worktree FROM claims c
         JOIN sessions s ON s.id = c.session_id
         WHERE (c.quiet_folder IS NOT NULL OR c.quiet_worktree IS NOT NULL)
           AND (s.ended_at IS NOT NULL OR c.end_untold IS NULL)",
        &branches,
    )?;
    tx.conn.execute(
        "UPDATE claims SET quiet_folder = NULL, quiet_worktree = NULL
         WHERE id IN (SELECT value FROM json_each(?1))",
        [json!(claims).to_string()],
    )?;
    // Its conversation can have been cleared from another one.
    let cleared: Vec<i64> = named_so(
        tx.conn,
        "SELECT rowid, cleared_in, NULL FROM sessions WHERE ended_at IS NOT NULL",
        &branches,
    )?;
    tx.conn.execute(
        "UPDATE sessions SET cleared_in = NULL
         WHERE rowid IN (SELECT value FROM json_each(?1))",
        [json!(cleared).to_string()],
    )?;
    // Each time that it signed on it can have been somewhere else.
    let events: Vec<i64> = named_so(
        tx.conn,
        "SELECT events.id, after ->> 'folder', after ->> 'worktree' FROM events
         JOIN sessions ON sessions.id = after ->> 'session'
         WHERE events.kind IN ('session.start', 'session.continue') AND ended_at IS NOT NULL",
        &branches,
    )?;
    // And a file of another issue can have been taken out of such a folder.
    let files: Vec<i64> = named_so(
        tx.conn,
        "SELECT id, after ->> 'from', NULL FROM events WHERE kind = 'attachment.add'",
        &branches,
    )?;
    blank(
        tx.conn,
        "id IN (SELECT value FROM json_each(?2))",
        json!([events, files].concat()).to_string(),
    )?;
    named_so(
        tx.conn,
        "SELECT id, folder, worktree FROM sessions WHERE ended_at IS NULL
         UNION ALL SELECT id, cleared_in, NULL FROM sessions WHERE ended_at IS NULL
         UNION ALL SELECT s.id, c.quiet_folder, c.quiet_worktree FROM claims c
             JOIN sessions s ON s.id = c.session_id
             WHERE s.ended_at IS NULL AND c.end_untold = 1
               AND (c.quiet_folder IS NOT NULL OR c.quiet_worktree IS NOT NULL)
         UNION ALL SELECT sessions.id, after ->> 'folder', after ->> 'worktree' FROM events
             JOIN sessions ON sessions.id = after ->> 'session'
             WHERE events.kind IN ('session.start', 'session.continue') AND ended_at IS NULL",
        &branches,
    )
}

/// What such a query gives first, of each row where one of the two folders behind it is called
/// like that.
fn named_so<T: FromSql>(
    conn: &Connection,
    sql: &str,
    branches: &HashSet<String>,
) -> Result<Vec<T>, CoreError> {
    let mut statement = conn.prepare(sql)?;
    let mut rows = statement.query([])?;
    let mut found = Vec::new();
    while let Some(row) = rows.next()? {
        let folders: [Option<String>; 2] = [row.get(1)?, row.get(2)?];
        let mut folders = folders.iter().flatten();
        if folders.any(|folder| is_in_the_path(folder, branches)) {
            found.push(row.get(0)?);
        }
    }
    Ok(found)
}

/// Those of these sessions that have ended.
fn ended(conn: &Connection, sessions: &BTreeSet<String>) -> Result<BTreeSet<String>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT id FROM sessions
         WHERE id IN (SELECT value FROM json_each(?1)) AND ended_at IS NOT NULL",
    )?;
    let ended = statement.query_map([json!(sessions).to_string()], |r| r.get(0))?;
    Ok(ended.collect::<Result<_, _>>()?)
}

/// Takes out where these sessions were, whichever of their folders was called like something
/// that is gone. By now nobody can tell any more.
fn forget_where(conn: &Connection, sessions: &BTreeSet<String>) -> Result<(), CoreError> {
    let sessions = json!(sessions).to_string();
    // More work may have started there while the agent was still on shift.
    conn.execute(
        "UPDATE work_places SET folder = NULL WHERE session_id IN (SELECT value FROM json_each(?1))",
        [&sessions],
    )?;
    conn.execute(
        "UPDATE claims SET quiet_folder = NULL, quiet_worktree = NULL
         WHERE session_id IN (SELECT value FROM json_each(?1))",
        [&sessions],
    )?;
    conn.execute(
        "UPDATE sessions SET folder = '', worktree = NULL, cleared_in = NULL
         WHERE id IN (SELECT value FROM json_each(?1))",
        [&sessions],
    )?;
    blank(
        conn,
        "kind IN ('session.start', 'session.continue')
             AND after ->> 'session' IN (SELECT value FROM json_each(?2))",
        &sessions,
    )
}

/// Every name that Nonlinear has ever proposed for the branch of an issue, as far as a title
/// is in it.
fn branches_of(conn: &Connection, issue: i64) -> Result<Vec<String>, CoreError> {
    let mut ids = old_ids(conn, issue)?;
    ids.push(issue_name(conn, issue)?);
    let mut statement = conn.prepare(
        "SELECT title FROM issues WHERE id = ?1
         UNION SELECT before ->> '$.fields.title' FROM events
             WHERE issue_id = ?1 AND kind = 'issue.title'
         UNION SELECT after ->> '$.fields.title' FROM events
             WHERE issue_id = ?1 AND kind = 'issue.title'",
    )?;
    let titles = statement
        .query_map([issue], |r| r.get(0))?
        .collect::<Result<Vec<Option<String>>, _>>()?;
    let mut branches = Vec::new();
    for id in &ids {
        let without = branch_name(id, "");
        let names = titles.iter().flatten().map(|title| branch_name(id, title));
        branches.extend(names.filter(|name| *name != without));
    }
    Ok(branches)
}

/// Whether some folder on a path has one of these names in its own, as whole words.
fn is_in_the_path(path: &str, names: &HashSet<String>) -> bool {
    let path: String = path.nfc().collect::<String>().to_lowercase();
    path.split('/').any(|folder| {
        let is_word = |c: Option<char>| c.is_some_and(char::is_alphanumeric);
        // Where words begin and end.
        let mut edges: Vec<usize> = folder
            .char_indices()
            .filter(|(at, c)| is_word(Some(*c)) != is_word(folder[..*at].chars().next_back()))
            .map(|(at, _)| at)
            .collect();
        edges.push(folder.len());
        let named = |(at, from): (usize, &usize)| {
            let mut ends = edges[at + 1..].iter();
            ends.any(|to| names.contains(&folder[*from..*to]))
        };
        edges.iter().enumerate().any(named)
    })
}

/// A notice about backups can name files, also one that is over.
fn names_in_notices(tx: &Tx, going: &Going) -> Result<(), CoreError> {
    let mut names = Vec::new();
    for file in going.of(TrashKind::File) {
        let sql = "SELECT name FROM attachments WHERE id = ?1";
        names.push(tx.conn.query_row(sql, [file], |r| r.get::<_, String>(0))?);
    }
    if names.is_empty() {
        return Ok(());
    }
    let mut statement = tx
        .conn
        .prepare("SELECT id, question FROM asks WHERE issue_id IS NULL AND crew_id IS NULL")?;
    let notices = statement
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<Vec<(i64, String)>, _>>()?;
    for (ask, question) in notices {
        let left = names.iter().fold(question.clone(), |left, name| {
            without_name(&left, name, REMOVED_FILE)
        });
        if left != question {
            tx.conn.execute(
                "UPDATE asks SET question = ?1 WHERE id = ?2",
                params![left, ask],
            )?;
            blank(
                tx.conn,
                "issue_id IS NULL AND kind = 'ask.new' AND after ->> 'ask' = ?2",
                ask,
            )?;
        }
    }
    Ok(())
}

/// A repository that no team has any more goes with its team, and with it what was known of its
/// pull requests: all of that is on GitHub. If an issue that stays has one of them, the
/// repository stays too.
fn repositories_of_nobody(conn: &Connection) -> Result<(), CoreError> {
    let mut statement = conn.prepare(
        "SELECT id FROM repos
         WHERE NOT EXISTS(SELECT 1 FROM repo_teams
                 WHERE repo_id = repos.id AND linked_at IS NOT NULL)
             AND NOT EXISTS(SELECT 1 FROM pull_requests JOIN issue_pulls ON pull_id = pull_requests.id
                 WHERE repo_id = repos.id)",
    )?;
    let repos = statement
        .query_map([], |r| r.get(0))?
        .collect::<Result<Vec<i64>, _>>()?;
    let repos = json!(repos).to_string();
    // Those that other teams once had.
    conn.execute(
        "DELETE FROM repo_teams WHERE repo_id IN (SELECT value FROM json_each(?1))",
        [&repos],
    )?;
    conn.execute(
        "DELETE FROM pull_commits WHERE pull_id IN (SELECT id FROM pull_requests
             WHERE repo_id IN (SELECT value FROM json_each(?1)))",
        [&repos],
    )?;
    conn.execute(
        "DELETE FROM pull_requests WHERE repo_id IN (SELECT value FROM json_each(?1))",
        [&repos],
    )?;
    conn.execute(
        "DELETE FROM repos WHERE id IN (SELECT value FROM json_each(?1))",
        [&repos],
    )?;
    // Every other event has only its number.
    blank(
        conn,
        "kind = 'repo.name' AND after ->> 'repo' IN (SELECT value FROM json_each(?2))",
        repos,
    )
}

/// The files of what goes, each as it is now. One that something else has too stays all the
/// same: that is looked at once more right before they go.
fn its_files(
    conn: &Connection,
    dir: &Path,
    going: &Going,
) -> Result<BTreeMap<String, i64>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT sha FROM attachment_versions
         WHERE attachment_id IN (SELECT value FROM json_each(?1))
         UNION SELECT sha FROM chat_files WHERE said_id IN (SELECT id FROM chat_said
             WHERE chat_id IN (SELECT value FROM json_each(?2)))",
    )?;
    let lists = [going.list(TrashKind::File), going.list(TrashKind::Chat)];
    let hashes = statement
        .query_map(lists, |r| r.get(0))?
        .collect::<Result<Vec<String>, _>>()?;
    let found = hashes.into_iter().filter_map(|sha| {
        let written = written_at(dir, &sha)?;
        Some((sha, written))
    });
    Ok(found.collect())
}

/// An issue that was in the trash before its project is there by itself. It stays, and is in
/// no project any more.
fn stay_without_their_project(tx: &Tx, going: &Going) -> Result<(), CoreError> {
    let mut statement = tx.conn.prepare(
        "SELECT id, project_id FROM issues
         WHERE project_id IN (SELECT value FROM json_each(?1))
             AND id NOT IN (SELECT value FROM json_each(?2)) ORDER BY id",
    )?;
    let lists = [going.list(TrashKind::Project), going.list(TrashKind::Issue)];
    let stay = statement
        .query_map(lists, |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<Vec<(i64, i64)>, _>>()?;
    for (issue, project) in stay {
        tx.conn
            .execute("UPDATE issues SET project_id = NULL WHERE id = ?1", [issue])?;
        Said::of_issue(issue)
            .field(Field::Project, json!(project), Value::Null)
            .save(tx, "issue.project")?;
    }
    Ok(())
}

// ---- The history and the saved replies ----

/// Takes the words out of the events that a condition holds for. Who, what and when stays,
/// and the database refuses every other change.
fn blank(conn: &Connection, condition: &str, of: impl rusqlite::ToSql) -> Result<(), CoreError> {
    let sql =
        format!("UPDATE events SET before = ?1, after = ?1 WHERE {condition} AND before <> ?1");
    conn.execute(&sql, params![GONE, of])?;
    Ok(())
}

// The same link or relation can be on a page of its own and inside another
// issue's first page. Keep the other issue, without that copy of the words.
fn imported_words(conn: &Connection, going: &Going) -> Result<(), CoreError> {
    let mut gone = Removed::new();
    // A separate history record can identify the issue only through its translation.
    let history = conn.prepare(
        "SELECT theirs FROM imported_history WHERE issue_id IN (SELECT value FROM json_each(?1)) AND emptied_at IS NULL",
    )?.query_map([going.list(TrashKind::Issue)], |r| r.get::<_, String>(0))?
        .collect::<Result<HashSet<_>, _>>()?;
    if !history.is_empty() {
        gone.insert("history".into(), history);
    }
    for (kind, of) in [
        (TrashKind::Issue, "issue"),
        (TrashKind::Comment, "comment"),
        (TrashKind::Link, "link"),
        (TrashKind::File, "file"),
        (TrashKind::Team, "team"),
        (TrashKind::Project, "project"),
        (TrashKind::Label, "label"),
    ] {
        let mut statement = conn.prepare_cached(
            "SELECT theirs FROM imported_ids WHERE kind=?1
            AND ours IN (SELECT value FROM json_each(?2))",
        )?;
        let ids = statement
            .query_map((of, going.list(kind)), |r| r.get::<_, String>(0))?
            .collect::<Result<HashSet<_>, _>>()?;
        // Two teams can have a label from the same record. It goes with the last of them.
        let mut last = HashSet::new();
        for id in ids {
            if kind != TrashKind::Label || !other_copy(conn, None, of, &id, &going.list(kind))? {
                last.insert(id);
            }
        }
        let ids = last;
        if !ids.is_empty() {
            // Going already includes the issues and projects that go with a team.
            conn.execute(
                "DELETE FROM import_waiting WHERE (source,kind,theirs) IN
                 (SELECT source,kind,theirs FROM imported_ids WHERE kind=?1
                  AND ours IN (SELECT value FROM json_each(?2)))",
                (of, going.list(kind)),
            )?;
            gone.insert(of.into(), ids);
        }
    }
    let none = BTreeSet::new();
    let labels = going.0.get(&TrashKind::Label).unwrap_or(&none);
    let projects = going.0.get(&TrashKind::Project).unwrap_or(&none);
    if !labels.is_empty() || !projects.is_empty() {
        // Keep unrelated parts, such as an area the team may start using.
        let mut q =
            conn.prepare("SELECT rowid,parts FROM import_waiting WHERE parts IS NOT NULL")?;
        let rows = q.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))?;
        let mut prune = Vec::new();
        for row in rows {
            let (id, parts) = row?;
            let mut missing: crate::imported::Missing = serde_json::from_str(&parts)?;
            let before = missing.labels.len();
            missing.labels.retain(|l| !labels.contains(l));
            if missing.project.is_some_and(|p| projects.contains(&p)) {
                missing.project = None;
            } else if before == missing.labels.len() {
                continue;
            }
            prune.push((id, missing));
        }
        for (id, missing) in prune {
            if missing == crate::imported::Missing::default() {
                conn.execute("DELETE FROM import_waiting WHERE rowid=?1", [id])?;
            } else {
                conn.execute(
                    "UPDATE import_waiting SET parts=?1 WHERE rowid=?2",
                    (serde_json::to_string(&missing)?, id),
                )?;
            }
        }
    }
    let mut pending = vec![];
    for (kind, ids) in gone {
        for id in ids {
            pending.push((kind.clone(), id));
        }
    }
    forget_raw(conn, &mut Removed::new(), pending)
}

// The source may have moved a record to a team we emptied. Only
// emptying the local record itself can remove its ID for good.
pub(crate) fn has_copy(
    conn: &Connection,
    source: Option<&str>,
    kind: &str,
    id: &str,
) -> Result<bool, CoreError> {
    other_copy(conn, source, kind, id, "[]")
}

/// The same, besides those that go right now: a list of our own numbers as JSON.
fn other_copy(
    conn: &Connection,
    source: Option<&str>,
    kind: &str,
    id: &str,
    going: &str,
) -> Result<bool, CoreError> {
    let table = match kind {
        "issue" => "issues",
        "project" => "projects",
        "label" => "labels",
        _ => return Ok(false),
    };
    let sql = format!(
        "SELECT EXISTS(SELECT 1 FROM imported_ids m JOIN {table} it ON it.id=m.ours
        WHERE m.kind=?1 AND m.theirs=?2 AND (?3 IS NULL OR m.source=?3) AND it.emptied_at IS NULL
          AND it.id NOT IN (SELECT value FROM json_each(?4)))"
    );
    Ok(conn
        .prepare_cached(&sql)?
        .query_row((kind, id, source, going), |r| r.get(0))?)
}

fn raw_of(kind: &str) -> &str {
    match kind {
        "project labels" => "label",
        other => other.trim_end_matches('s'),
    }
}

// Comments can name the content, which has its own ID.
fn dropped(kind: &str, id: &str, value: &Value) -> Vec<(String, String)> {
    let mut ids = vec![(raw_of(kind).to_owned(), id.to_owned())];
    let content = match kind {
        "documents" => value["documentContentId"].as_str(),
        "issues" | "projects" | "milestones" => value["documentContent"]["id"].as_str(),
        _ => None,
    };
    if let Some(content) = content {
        ids.push(("document content".into(), content.into()));
    }
    ids
}

// A later page can name an update before we know the project it belongs
// to. Follow the same index here and at emptying, one generation at a time.
pub(crate) fn forget_raw(
    conn: &Connection,
    gone: &mut Removed,
    mut pending: Vec<(String, String)>,
) -> Result<(), CoreError> {
    let mut find = conn.prepare_cached(
        "SELECT kind,id,json FROM linear_raw WHERE (kind,id) IN
           (SELECT kind,id FROM linear_refs WHERE parent=?1)",
    )?;
    // These can speak of a project without naming it in a field of its own.
    let mut speaks = conn.prepare_cached(
        "SELECT kind,id,json FROM linear_raw
         WHERE kind IN ('initiatives','initiative updates','projects')
           AND (kind<>'projects' OR instr(json,?1)>0)",
    )?;
    while !pending.is_empty() {
        let mut changed = BTreeMap::new();
        for (of, id) in std::mem::take(&mut pending) {
            if !gone.entry(of.clone()).or_default().insert(id.clone()) {
                continue;
            }
            conn.prepare_cached("INSERT OR IGNORE INTO linear_removed VALUES(?1,?2)")?
                .execute((&of, &id))?;
            let mut look = |statement: &mut CachedStatement| -> Result<(), CoreError> {
                let mut rows = statement.query([&id])?;
                while let Some(row) = rows.next()? {
                    changed.insert(
                        (row.get::<_, String>(0)?, row.get::<_, String>(1)?),
                        row.get::<_, String>(2)?,
                    );
                }
                Ok(())
            };
            look(&mut find)?;
            if of == "project" {
                look(&mut speaks)?;
            }
        }
        for ((kind, id), text) in changed {
            let mut value = serde_json::from_str(&text)?;
            if !keep_record(conn, &kind, &id, &mut value, gone, None)? {
                let of = raw_of(&kind);
                if gone.get(of).is_some_and(|ids| ids.contains(&id))
                    || !has_copy(conn, None, of, &id)?
                {
                    pending.extend(dropped(&kind, &id, &value));
                }
                conn.execute("DELETE FROM linear_raw WHERE kind=?1 AND id=?2", (kind, id))?;
            }
        }
    }
    Ok(())
}

pub(crate) fn keep_fetched(
    conn: &Connection,
    kind: &str,
    id: &str,
    value: &Value,
    gone: &mut Removed,
    at: Ms,
) -> Result<bool, CoreError> {
    if keep_record(conn, kind, id, &mut value.clone(), gone, Some(at))? {
        return Ok(true);
    }
    if !has_copy(conn, None, raw_of(kind), id)? {
        forget_raw(conn, gone, dropped(kind, id, value))?;
    }
    Ok(false)
}

pub(crate) type Removed = BTreeMap<String, HashSet<String>>;

pub(crate) fn removed_records(conn: &Connection) -> Result<Removed, CoreError> {
    let mut gone = Removed::new();
    let mut statement = conn.prepare("SELECT kind,id FROM linear_removed")?;
    let mut rows = statement.query([])?;
    while let Some(row) = rows.next()? {
        gone.entry(row.get(0)?).or_default().insert(row.get(1)?);
    }
    Ok(gone)
}

/// What Linear wrote about a change can name a project that was removed for good, and its schema
/// doesn't say where. An initiative's changes are about its projects, so none of them stays.
/// Those of another project only go if they name the ID.
fn without_words_on(kind: &str, v: &mut Value, projects: Option<&HashSet<String>>) {
    let Some(projects) = projects.filter(|projects| !projects.is_empty()) else {
        return;
    };
    if kind == "initiative updates" {
        for key in ["diff", "diffMarkdown"] {
            if let Some(words) = v.get_mut(key) {
                *words = Value::Null;
            }
        }
    }
    if matches!(kind, "initiatives" | "projects")
        && let Some(nodes) = v
            .get_mut("history")
            .and_then(|list| list.get_mut("nodes"))
            .and_then(Value::as_array_mut)
    {
        for entries in nodes.iter_mut().filter_map(|node| node.get_mut("entries")) {
            if kind == "initiatives" || names_one_of(entries, projects) {
                *entries = Value::Null;
            }
        }
    }
}

fn names_one_of(value: &Value, ids: &HashSet<String>) -> bool {
    match value {
        Value::String(text) => ids.contains(text),
        Value::Array(all) => all.iter().any(|one| names_one_of(one, ids)),
        Value::Object(all) => all
            .iter()
            .any(|(key, one)| ids.contains(key) || names_one_of(one, ids)),
        _ => false,
    }
}

// Record each reference where we check it. Otherwise emptying and a later
// page can disagree about which words go with an issue.
fn keep_record(
    conn: &Connection,
    kind: &str,
    id: &str,
    v: &mut Value,
    gone: &Removed,
    fetched: Option<Ms>,
) -> Result<bool, CoreError> {
    let mut refs = BTreeSet::new();
    let mut has = |of: &str, id: &str| {
        refs.insert(id.to_owned());
        gone.get(of).is_some_and(|ids| ids.contains(id))
    };
    if has(raw_of(kind), id) {
        return Ok(false);
    }
    // A project still belongs to the teams that remain.
    if kind == "projects"
        && let Some(teams) = v
            .get_mut("teams")
            .and_then(|t| t.get_mut("nodes"))
            .and_then(Value::as_array_mut)
        && !teams.is_empty()
    {
        teams.retain(|t| !t["id"].as_str().is_some_and(|id| has("team", id)));
        if teams.is_empty() {
            return Ok(false);
        }
    }
    let mut about = |of: &str, id: &Value| id.as_str().is_some_and(|id| has(of, id));
    if about("team", &v["team"]["id"])
        || about("team", &v["teamId"])
        || about("project update", &v["projectUpdateId"])
        || about("document content", &v["documentContentId"])
    {
        return Ok(false);
    }
    // A customer's request stays as long as its issue does, whatever else it names. One
    // without an issue belongs to its project.
    if kind == "customer needs" {
        let has_issue = v["issue"]["id"].is_string();
        let its_project_went = about("project", &v["project"]["id"]);
        if about("issue", &v["issue"]["id"]) || its_project_went && !has_issue {
            return Ok(false);
        }
        if its_project_went {
            v["project"] = Value::Null;
        }
        if about("comment", &v["comment"]["id"]) {
            v["comment"] = Value::Null;
        }
        if about("link", &v["attachment"]["id"]) {
            // `body` was typed by hand. Without it the words came from the link.
            if v["body"].as_str().is_none_or(|body| body.trim().is_empty()) {
                return Ok(false);
            }
            v["attachment"] = Value::Null;
            v["url"] = Value::Null;
            v["content"] = v["body"].clone();
        }
    }
    without_words_on(kind, v, gone.get("project"));
    let mut hangs = |v: &Value| {
        [&v["issueId"], &v["issue"]["id"], &v["relatedIssue"]["id"]]
            .iter()
            .any(|id| about("issue", id))
            || [
                &v["projectId"],
                &v["project"]["id"],
                &v["relatedProject"]["id"],
            ]
            .iter()
            .any(|id| about("project", id))
            || [
                &v["projectMilestone"]["id"],
                &v["relatedProjectMilestone"]["id"],
            ]
            .iter()
            .any(|id| about("milestone", id))
            || about("team", &v["team"]["id"])
            || about("team", &v["teamId"])
            || about("cycle", &v["cycle"]["id"])
            || about("document", &v["parentDocument"]["id"])
            || about("link", &v["attachment"]["id"])
            || about("comment", &v["comment"]["id"])
    };
    if !matches!(kind, "issues" | "projects") && hangs(v) {
        return Ok(false);
    }
    let rel = if kind == "projects" {
        "project relation"
    } else {
        "relation"
    };
    for (key, of) in [
        ("relations", rel),
        ("inverseRelations", rel),
        ("attachments", "link"),
        ("history", "history"),
    ] {
        if let Some(nodes) = v
            .get_mut(key)
            .and_then(|list| list.get_mut("nodes"))
            .and_then(Value::as_array_mut)
        {
            nodes.retain(|child| {
                !hangs(child)
                    && !child["id"]
                        .as_str()
                        .is_some_and(|id| gone.get(of).is_some_and(|ids| ids.contains(id)))
            });
        }
    }
    for key in ["attachments", "history"] {
        if let Some(nodes) = v[key]["nodes"].as_array() {
            refs.extend(
                nodes
                    .iter()
                    .filter_map(|n| n["id"].as_str().map(str::to_owned)),
            );
        }
    }
    let text = serde_json::to_string(v)?;
    if let Some(at) = fetched {
        conn.prepare_cached(
            "INSERT INTO linear_raw(kind,id,json,fetched_at) VALUES(?1,?2,?3,?4)
            ON CONFLICT(kind,id) DO UPDATE SET json=excluded.json,fetched_at=excluded.fetched_at",
        )?
        .execute((kind, id, &text, at))?;
    } else {
        conn.execute(
            "UPDATE linear_raw SET json=?1 WHERE kind=?2 AND id=?3",
            (&text, kind, id),
        )?;
    }
    conn.prepare_cached("DELETE FROM linear_refs WHERE kind=?1 AND id=?2")?
        .execute((kind, id))?;
    let mut add = conn.prepare_cached("INSERT INTO linear_refs VALUES(?1,?2,?3)")?;
    for parent in refs {
        add.execute((kind, id, parent))?;
    }
    Ok(true)
}

fn blank_the_history(tx: &Tx, going: &Going) -> Result<(), CoreError> {
    let conn = tx.conn;
    // What says who made a fact and who put it in the trash has only its number, and the fact
    // can still be there.
    let of_an_issue = "issue_id = ?2
         AND kind NOT IN ('brain.add', 'brain.put_back', 'brain.trash')";
    for issue in going.of(TrashKind::Issue) {
        blank(conn, of_an_issue, issue)?;
    }
    let of_issue = |table: &str| format!("issue_id = (SELECT issue_id FROM {table} WHERE id = ?2)");
    // Only what is about the thing itself. What else names it by its number belongs to
    // something that is still there.
    let either = |name: &str| format!("coalesce(after ->> '{name}', before ->> '{name}') = ?2");
    for (kind, kinds) in [
        (
            TrashKind::Comment,
            "(kind LIKE 'comment.%' OR kind LIKE 'check.%' OR kind = 'proof.add')",
        ),
        (TrashKind::File, "kind LIKE 'attachment.%'"),
        (TrashKind::Link, "kind LIKE 'link.%'"),
    ] {
        let condition = format!(
            "{} AND {kinds} AND {}",
            of_issue(table(kind)),
            either(in_events(kind))
        );
        for id in going.of(kind) {
            blank(conn, &condition, id)?;
        }
    }
    // These are on no issue, so all the others are gone through once for all of a kind.
    for kind in [
        TrashKind::Project,
        TrashKind::Label,
        TrashKind::Fact,
        TrashKind::Team,
        // Those of a chat have its number and no word. They go like the others, so that
        // every line about something that is gone says the same.
        TrashKind::Chat,
    ] {
        if going.of(kind).next().is_none() {
            continue;
        }
        // A join and its undo have only numbers. Even after a label is gone,
        // they still say which earlier joins have to stay as they are.
        let name = in_events(kind);
        let condition = format!(
            "kind LIKE '{name}.%' AND kind NOT IN ('label.join', 'label.unjoin')
                 AND coalesce(after ->> '{name}', before ->> '{name}')
                 IN (SELECT value FROM json_each(?2))"
        );
        blank(conn, &condition, going.list(kind))?;
    }
    if going.of(TrashKind::Team).next().is_some() {
        blank(
            conn,
            "kind LIKE 'status.%' AND coalesce(after ->> 'status', before ->> 'status') IN
                 (SELECT id FROM statuses WHERE team_id IN (SELECT value FROM json_each(?2)))",
            going.list(TrashKind::Team),
        )?;
    }
    Ok(())
}

/// Saved replies are only copies, for a request that is repeated. Nobody can tell which of
/// them has something of this in it, so all go that have any words. A filing keeps only
/// the issue ID and the event number. Neither gives away what was removed.
fn blank_the_replies(conn: &Connection) -> Result<(), CoreError> {
    conn.execute(
        "UPDATE requests SET reply = ?1 WHERE reply <> ?1 AND json_type(reply) IN ('object', 'array')
             AND op <> 'create_issue'
             AND EXISTS(SELECT 1 FROM json_tree(reply) WHERE type = 'text')",
        [GONE],
    )?;
    Ok(())
}

/// The history's words for what was removed.
pub(crate) fn removed_words(side: &Value) -> Option<String> {
    let these = side["these"].as_array()?;
    let one = |one: &Value| -> Option<String> {
        let kind: TrashKind = serde_json::from_value(one["kind"].clone()).ok()?;
        Some(match kind {
            TrashKind::Issue => one["id"].as_str()?.to_owned(),
            TrashKind::Team => one["id"].as_str().map(begin)?,
            _ => format!("{} number {}", begin(word(kind)), one["id"].as_i64()?),
        })
    };
    let words: Vec<String> = these.iter().filter_map(one).collect();
    (!words.is_empty()).then(|| words.join(", "))
}
