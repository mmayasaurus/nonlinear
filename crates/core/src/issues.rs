//! Issues and their comments. Their labels are in `labels.rs`, and how they are tied to
//! each other is in `relations.rs`.

use std::collections::hash_map::Entry;
use std::collections::{HashMap, HashSet};
use std::path::Path;

use nonlinear_wire::pasted::TITLE_LIMIT;
use nonlinear_wire::{Hidden, IssueTemplate, NoteLine, PickedAs, hidden_in, name_key, plain};
pub(crate) use nonlinear_wire::{OUTSIDE, breaks_line, quoted, quoted_from};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use crate::access::{find_to_change, may_change};
use crate::board::{by_hand, top_of};
use crate::duplicates::{alike, refuse_copy};
use crate::edit::edit_new;
use crate::files::Brought;
use crate::label_names::{Label, parse_label, parse_labels};
use crate::labels::{Labels, On};
use crate::moved_issues::once_called;
use crate::projects::in_this_team;
use crate::proof::looser_choice;
use crate::relations::set_relations;
use crate::search;
use crate::sizes::{
    ATTACH, DONE_MEANS, FILES, NAME, SHORTER, TOUCHES, WHOLE, at_most, at_most_if_any,
    changed_at_once,
};
use crate::store::newest_event;
use crate::teams::{Way, first_status, only_team, shows, starting_status, team_id};
use crate::{Actor, Change, CoreError, Ctx, Edit, Field, Filed, NewIssue, Store, Tx, What};

/// An issue that was looked up by its ID.
#[derive(Clone)]
pub(crate) struct Found {
    pub id: i64,
    pub team: i64,
    /// The ID as it is shown, such as `ABC-12`.
    pub name: String,
}

/// What an issue is made of.
#[derive(serde::Serialize)]
enum MadeOf {
    Note(i64),
    /// What the owner saw of the pick, and the notes that became lines of "done means".
    Build {
        canvas: i64,
        thing: u32,
        kept: Option<PickedAs>,
        notes: Vec<i64>,
    },
    Pull(i64, String),
}

/// The note or the design names its issue, and the issue shows the canvas. Both in the step that
/// files it, so they go and come back with the issue.
fn made_of(tx: &Tx, from: &MadeOf, issue: &Found) -> Result<(), CoreError> {
    use crate::canvas::{becomes, filed};
    match from {
        MadeOf::Note(note) => {
            crate::notes::becomes(tx, *note, issue.id)?;
            match filed::of_note(tx.conn, tx.ctx.actor, *note)? {
                Some((canvas, on)) => filed::link(tx, canvas, on, issue),
                None => Ok(()),
            }
        }
        MadeOf::Build {
            canvas,
            thing,
            kept,
            notes,
        } => {
            filed::is_still(tx, *canvas, *thing, kept.as_ref())?;
            becomes(tx, *canvas, *thing, issue.id)?;
            for note in notes {
                filed::still_counts(tx, *note, *canvas, Some(*thing))?;
                crate::notes::becomes(tx, *note, issue.id)?;
            }
            said_by_agents(tx, notes, issue)?;
            filed::link(tx, *canvas, Some(*thing), issue)
        }
        // Whoever files it links the pull request.
        MadeOf::Pull(..) => Ok(()),
    }
}

/// The last lines of "done means" are those of the notes, one each. Whoever builds it has to know
/// which of them an agent wrote: the owner only said yes to them.
fn said_by_agents(tx: &Tx, notes: &[i64], issue: &Found) -> Result<(), CoreError> {
    let mut statement = tx.conn.prepare_cached(
        "SELECT d.id,n.id,n.author FROM json_each(?2) its JOIN notes n ON n.id=its.value
         JOIN (SELECT id,row_number() OVER (ORDER BY position)-1 AS at,count(*) OVER () AS lines
             FROM done_means WHERE issue_id=?1) d ON d.at=d.lines-json_array_length(?2)+its.key
         WHERE n.author LIKE 'crew:%' ORDER BY its.key",
    )?;
    let mut rows = statement.query(params![issue.id, json!(notes).to_string()])?;
    while let Some(row) = rows.next()? {
        let (line, note, by): (i64, i64, String) = (row.get(0)?, row.get(1)?, row.get(2)?);
        let about = json!({"note": note, "line": line, "by": by});
        tx.event("note.line", Some(issue.id), Value::Null, about)?;
    }
    Ok(())
}

impl Store {
    /// Creates an issue and gives back its ID. One that looks like a duplicate
    /// is refused, unless `anyway`.
    pub fn create_issue(
        &self,
        ctx: &Ctx,
        new: NewIssue,
        anyway: bool,
    ) -> Result<String, CoreError> {
        self.file_issue(ctx, new, anyway, &[])
    }

    /// The same for one that waits for others from the start, in one step.
    pub fn file_issue(
        &self,
        ctx: &Ctx,
        new: NewIssue,
        anyway: bool,
        blocked_by: &[String],
    ) -> Result<String, CoreError> {
        self.file(ctx, new, anyway, blocked_by)
            .map(|filed| filed.id)
    }

    /// The same for whoever may want to take it back at once: with the number of the event
    /// that says so. The same request once more hears the same.
    pub fn file(
        &self,
        ctx: &Ctx,
        new: NewIssue,
        anyway: bool,
        blocked_by: &[String],
    ) -> Result<Filed, CoreError> {
        self.file_with_template(ctx, new, anyway, blocked_by, None, None)
    }

    pub fn file_with_template(
        &self,
        ctx: &Ctx,
        new: NewIssue,
        anyway: bool,
        blocked_by: &[String],
        template: Option<&str>,
        applied: Option<i64>,
    ) -> Result<Filed, CoreError> {
        self.file_from(ctx, new, anyway, blocked_by, (template, applied), None)
    }

    /// The same for a note on a canvas. The note stays, and names the issue.
    pub fn note_to_issue(
        &self,
        ctx: &Ctx,
        note: i64,
        new: NewIssue,
        anyway: bool,
    ) -> Result<Filed, CoreError> {
        self.file_from(
            ctx,
            new,
            anyway,
            &[],
            (None, None),
            Some(MadeOf::Note(note)),
        )
    }

    /// And for the design that was picked on one, by its number there. `kept` is what the owner looked
    /// at. Each of these notes adds its line to "done means". All of it or nothing.
    pub fn build_pick(
        &self,
        ctx: &Ctx,
        (canvas, thing, kept): (i64, u32, Option<PickedAs>),
        notes: &[NoteLine],
        mut new: NewIssue,
        anyway: bool,
    ) -> Result<Filed, CoreError> {
        new.done_means
            .extend(notes.iter().map(|one| one.line.clone()));
        self.file_from(
            ctx,
            new,
            anyway,
            &[],
            (None, None),
            Some(MadeOf::Build {
                canvas,
                thing,
                kept,
                notes: notes.iter().map(|one| one.note).collect(),
            }),
        )
    }

    /// Keep the issue and its GitHub link in one change, including on retry and Undo.
    pub fn issue_for_pull(
        &self,
        ctx: &Ctx,
        new: NewIssue,
        pull: i64,
        head: String,
        anyway: bool,
    ) -> Result<Filed, CoreError> {
        self.file_from(
            ctx,
            new,
            anyway,
            &[],
            (None, None),
            Some(MadeOf::Pull(pull, head)),
        )
    }

    fn file_from(
        &self,
        ctx: &Ctx,
        new: NewIssue,
        anyway: bool,
        blocked_by: &[String],
        (template, applied): (Option<&str>, Option<i64>),
        from: Option<MadeOf>,
    ) -> Result<Filed, CoreError> {
        if from.is_some() && ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can turn a note, design or pull request into an issue.".into(),
            ));
        }
        // Repeated labels and paths can take a long time to check. Do that before
        // anyone waits for the writer. A template only supplies missing labels.
        let checked = parse_labels(&new.labels).and_then(|labels| {
            DONE_MEANS.check_count(new.done_means.len())?;
            Ok((labels, clean_touches(&new.touches)?))
        });
        // An agent's request counts as a sign of life even when it's refused.
        if ctx.actor == Actor::Owner
            && let Err(why) = checked
        {
            return Err(why);
        }
        let draft = new.clone();
        let files: Vec<&str> = new.files.iter().map(|file| file.sha.as_str()).collect();
        let brought = if files.len() <= FILES {
            self.brought(ctx, &new.files)
        } else {
            Vec::new()
        };
        let input = (&new, anyway, blocked_by);
        let file = |tx: &Tx| {
            let (mut labels, touches) = checked?;
            let mut new = draft;
            // Notes and their replies share the canvas's outside mark.
            new.outside |= match &from {
                Some(MadeOf::Note(note)) => {
                    crate::notes::place_of(tx.conn, ctx.actor, *note)?.outside(tx.conn)?
                }
                Some(MadeOf::Build { canvas, .. }) => {
                    crate::canvas::get(tx.conn, ctx.actor, *canvas)?.row.outside
                }
                Some(MadeOf::Pull(..)) => true,
                None => false,
            };
            let (chosen, incomplete_template) = crate::templates::fill(tx, &mut new, template)?;
            if labels.is_empty() && !new.labels.is_empty() {
                labels = parse_labels(&new.labels)?;
            }
            let given = Given::read(&new, labels, touches)?.with(brought);
            let place = Destination::of(tx, &new)?;
            // The window has already copied the template and the owner may have
            // edited every field since. Remember only where the draft started.
            let applied = if let Some(id) = applied {
                if tx.ctx.actor != Actor::Owner || new.outside || template.is_some() {
                    return Err(CoreError::Invalid("Choose a template in New issue.".into()));
                }
                tx.conn.query_row(
                    "SELECT id FROM templates WHERE id=?1 AND (team_id=?2 OR team_id IS NULL) AND emptied_at IS NULL",
                    (id, place.team), |row| row.get::<_, i64>(0),
                ).optional()?
            } else {
                None
            };
            let (issue, event) = insert_issue(tx, &new, given, place, anyway)?;
            crate::own_fields::file(tx, &issue, &new.fields)?;
            let used = chosen.as_ref().map(|one| one.id).or(applied);
            if let Some(id) = used {
                from_template(tx, &issue, id)?;
            }
            if let Some(one) = &chosen {
                crate::templates::set_owner(tx, &issue, one, &new)?;
            }
            crate::named_in::issue(tx.conn, issue.id)?;
            set_relations(tx, &issue, "blocks", blocked_by, &[])?;
            match &from {
                Some(MadeOf::Pull(pull, head)) => {
                    self.link_new_pull(tx, &issue, *pull, head, &new.title)?;
                }
                Some(from) => made_of(tx, from, &issue)?,
                None => (),
            }
            // Keep the whole answer with the request. The issue may be in the trash
            // by the time the window hears it.
            let events = if ctx.actor == Actor::Owner {
                vec![event]
            } else {
                Vec::new()
            };
            Ok(Filed {
                template: used,
                incomplete_template,
                in_triage: crate::claims::status_kind(tx.conn, issue.id)? == "triage",
                id: issue.name,
                events,
            })
        };
        if from.is_some() {
            self.write_naming(
                ctx,
                "create_issue",
                &(&new, anyway, blocked_by, &from),
                &files,
                file,
            )
        } else if template.is_some() || applied.is_some() {
            self.write_naming(
                ctx,
                "create_issue",
                &(input, template, applied),
                &files,
                file,
            )
        } else {
            self.write_naming(ctx, "create_issue", &input, &files, file)
        }
    }

    /// File the chosen lines together. Parents in the list must precede their parts.
    pub fn create_many(
        &self,
        ctx: &Ctx,
        issues: Vec<NewIssue>,
        under: Vec<Option<usize>>,
        anyway: bool,
    ) -> Result<Vec<String>, CoreError> {
        let filed = self.file_list(ctx, issues, under, anyway)?;
        Ok(filed.into_iter().map(|one| one.id).collect())
    }

    /// The same, and each of them answers what it does when it is filed alone.
    pub fn file_list(
        &self,
        ctx: &Ctx,
        issues: Vec<NewIssue>,
        under: Vec<Option<usize>>,
        anyway: bool,
    ) -> Result<Vec<Filed>, CoreError> {
        let prepare = || {
            changed_at_once(issues.len())?;
            if issues.is_empty() {
                return Err(CoreError::Invalid(
                    "Choose at least one issue to file.".into(),
                ));
            }
            if issues.len() != under.len() {
                return Err(CoreError::Invalid(
                    "Give each issue a parent or leave its place empty.".into(),
                ));
            }
            issues
                .iter()
                .map(|new| {
                    let labels = parse_labels(&new.labels)?;
                    let touches = clean_touches(&new.touches)?;
                    fits_files(new)?;
                    Ok((labels, touches, self.brought(ctx, &new.files)))
                })
                .collect::<Result<Vec<_>, CoreError>>()
        };
        let check = |conn: &Connection| -> Result<_, CoreError> {
            let lines = destinations(conn, ctx, &issues, &under)?;
            let titles = lines
                .iter()
                .map(|line| {
                    Ok((
                        line.place.team,
                        clean_title(&line.new.title)?,
                        line.place.parent,
                    ))
                })
                .collect::<Result<Vec<_>, CoreError>>()?;
            if !anyway {
                crate::duplicates::check_list(conn, self.now(), &titles, &under)?;
            }
            Ok(lines)
        };
        // A busy history could outrun every look. Check once outside the writer,
        // then replace even a refusal inside it if the snapshot is out of date.
        let checked = prepare()
            .and_then(|early| self.read(|conn| Ok((newest_event(conn)?, check(conn), early))));
        let files: Vec<&str> = issues
            .iter()
            .flat_map(|new| new.files.iter().map(|file| file.sha.as_str()))
            .collect();
        let input = (&issues, &under, anyway);
        let kept = self.write_naming(ctx, "create_many", &input, &files, |tx| {
            let (at, lines, early) = checked?;
            let lines = if newest_event(tx.conn)? == at {
                lines?
            } else {
                check(tx.conn)?
            };
            let given = lines
                .iter()
                .zip(early)
                .map(|(Line { new, .. }, (mut labels, touches, files))| {
                    if labels.is_empty() {
                        labels = parse_labels(&new.labels)?;
                    }
                    Ok(Given::read(new, labels, touches)?.with(files))
                })
                .collect::<Result<_, CoreError>>()?;
            let filed = file_many(tx, &lines, &under, given)?;
            Ok(filed.into_iter().map(Kept::Filed).collect::<Vec<_>>())
        })?;
        Ok(kept.into_iter().map(Filed::from).collect())
    }

    /// Adds a comment, kept exactly as written, and gives back its id.
    pub fn comment(&self, ctx: &Ctx, id: &str, body: &str) -> Result<i64, CoreError> {
        self.comment_from(ctx, id, body, false)
    }

    /// A comment can quote somebody outside the crew, also on an issue of our own.
    pub fn comment_from(
        &self,
        ctx: &Ctx,
        id: &str,
        body: &str,
        outside: bool,
    ) -> Result<i64, CoreError> {
        self.write(ctx, "comment", &(id, body, outside), |tx| {
            let issue = find_to_change(tx, id)?;
            let comment = said_in_comment(tx, &issue, body)?;
            if outside {
                tx.conn
                    .execute("UPDATE comments SET outside = 1 WHERE id = ?1", [comment])?;
            }
            Ok(comment)
        })
    }

    /// Puts a label on an issue, making the label if its team has none like it. An agent
    /// may on an issue that it may change.
    pub fn add_label(&self, ctx: &Ctx, id: &str, label: &str) -> Result<(), CoreError> {
        self.write(ctx, "add_label", &(id, label), |tx| {
            let issue = find_to_change(tx, id)?;
            if !crate::access::may_organize(tx, &issue)? {
                may_change(tx, &issue)?;
            }
            let label = parse_label(label)?;
            let mut labels = Labels::on(tx.conn, On::Issue(issue.id), issue.team)?;
            if labels.put(tx, &issue, label)? {
                touch(tx, issue.id)?;
            }
            Ok(())
        })
    }

    /// Moves an issue to its team's first status of this kind.
    pub fn set_status(&self, ctx: &Ctx, id: &str, kind: &str) -> Result<(), CoreError> {
        // Checked here because a repeated request never reaches the change.
        if !matches!(ctx.actor, Actor::Owner | Actor::System) {
            return Err(CoreError::Forbidden(
                "Only the owner can set an issue's status.".into(),
            ));
        }
        self.write(ctx, "set_status", &(id, kind), |tx| {
            status_by_hand(tx, id, kind)
        })
    }
}

/// A comment of whoever asks. One of the owner's is also found by whoever gets the issue later.
pub(crate) fn said_in_comment(tx: &Tx, issue: &Found, body: &str) -> Result<i64, CoreError> {
    if body.trim().is_empty() {
        return Err(CoreError::Invalid("A comment can't be empty.".into()));
    }
    let comment = add_comment(tx, issue.id, "comment", body, None)?;
    if tx.ctx.actor == Actor::Owner {
        // Existing claim notices still announce these. An explicit read
        // can find the same comment even if the issue changed hands.
        tx.conn.execute(
            "INSERT INTO room_names(comment_id,who,issue_id,event_id)
                    VALUES(?1,'comment',?2,?3)",
            (comment, issue.id, newest_event(tx.conn)?),
        )?;
    }
    Ok(comment)
}

pub(crate) fn status_by_hand(tx: &Tx, id: &str, kind: &str) -> Result<(), CoreError> {
    let issue = find_to_change(tx, id)?;
    let to = first_status(tx.conn, issue.team, kind)?;
    shows(&to)?;
    by_hand(
        tx,
        issue.id,
        &to,
        Way {
            by_hand: true,
            ..Way::default()
        },
    )
}

/// The two halves of an issue's ID: the team's prefix in capitals, and the
/// number as it was written.
fn halves(id: &str) -> Option<(String, &str)> {
    id.trim()
        .rsplit_once('-')
        .filter(|(prefix, number)| {
            prefix.starts_with(|c: char| c.is_ascii_alphabetic())
                && prefix.chars().all(|c| c.is_ascii_alphanumeric())
                && !number.is_empty()
                && number.chars().all(|c| c.is_ascii_digit())
        })
        .map(|(prefix, number)| (prefix.to_ascii_uppercase(), number))
}

/// An ID as an issue would show it, however it was written. Nothing if it isn't
/// one that an issue can have.
pub(crate) fn shown_id(id: &str) -> Option<String> {
    let (prefix, number) = halves(id)?;
    let number: i64 = number.parse().ok()?;
    Some(format!("{prefix}-{number}"))
}

/// Looks an issue up by its ID, in any capitals, also by one that it had in another
/// team. One in the trash isn't given.
pub(crate) fn find_issue(conn: &Connection, id: &str) -> Result<Found, CoreError> {
    let (found, shows) = known_issue(conn, id)?;
    if shows {
        return Ok(found);
    }
    Err(CoreError::NotFound(why_hidden(
        conn,
        found.id,
        &found.name,
    )?))
}

pub(crate) fn why_hidden(conn: &Connection, issue: i64, name: &str) -> Result<String, CoreError> {
    let sql = "SELECT emptied_at IS NOT NULL FROM issues WHERE id = ?1";
    let removed: bool = conn.query_row(sql, [issue], |r| r.get(0))?;
    let what = if removed {
        "was permanently removed"
    } else {
        "is in Trash"
    };
    Ok(format!("{name} {what}."))
}

/// The same with those in the trash and those that were removed from there. Says whether it
/// shows.
pub(crate) fn known_issue(conn: &Connection, id: &str) -> Result<(Found, bool), CoreError> {
    at_most(NAME, id, "An issue's ID", "An ID looks like ABC-12.")?;
    let (prefix, number) = halves(id).ok_or_else(|| {
        CoreError::Invalid(format!(
            "\"{id}\" isn't an issue ID. An ID is the team's letters, a dash and a number, \
             like ABC-12."
        ))
    })?;
    let unknown = |shown: &str| CoreError::NotFound(format!("There is no issue {prefix}-{shown}."));
    // A number too big to hold is one that no issue has.
    let number: i64 = number.parse().map_err(|_| unknown(number))?;
    let found: Option<(i64, i64, bool)> = conn
        .query_row(
            "SELECT issues.id, teams.id,
                 issues.trashed_at IS NOT NULL OR teams.trashed_at IS NOT NULL
             FROM issues JOIN teams ON teams.id = issues.team_id
             WHERE teams.prefix = ?1 AND issues.number = ?2",
            params![prefix, number],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?;
    let name = format!("{prefix}-{number}");
    let Some((issue, team, trashed)) = found else {
        // One that it had in another team means the same issue, by its ID of today.
        return match once_called(conn, &name)? {
            Some(issue) => known_issue(conn, &issue_name(conn, issue)?),
            None => Err(unknown(&number.to_string())),
        };
    };
    let found = Found {
        id: issue,
        team,
        name,
    };
    Ok((found, !trashed))
}

/// Whether an issue isn't in the trash, by its number in the database.
pub(crate) fn is_there(conn: &Connection, issue: i64) -> Result<bool, CoreError> {
    Ok(conn.query_row(
        "SELECT issues.trashed_at IS NULL AND teams.trashed_at IS NULL
         FROM issues JOIN teams ON teams.id = team_id WHERE issues.id = ?1",
        [issue],
        |r| r.get(0),
    )?)
}

/// Whether two IDs mean the same issue.
pub(crate) fn same_issue(conn: &Connection, one: &str, other: &str) -> Result<bool, CoreError> {
    let number = |id: &str| match find_issue(conn, id) {
        Ok(found) => Ok(Some(found.id)),
        Err(CoreError::NotFound(_) | CoreError::Invalid(_)) => Ok(None),
        Err(error) => Err(error),
    };
    Ok(one == other || number(one)?.is_some_and(|one| number(other).ok() == Some(Some(one))))
}

/// An issue's ID as it is shown, such as `ABC-12`.
pub(crate) fn issue_name(conn: &Connection, issue: i64) -> Result<String, CoreError> {
    Ok(conn.query_row(
        "SELECT teams.prefix || '-' || issues.number
         FROM issues JOIN teams ON teams.id = issues.team_id
         WHERE issues.id = ?1",
        [issue],
        |r| r.get(0),
    )?)
}

// Only a deciding check or a new submission ends the wait for good.
// A move by hand can be reversed, and emptying can take the comment's words.
pub(crate) const WAITING_PASS: &str = concat!(
    "CASE WHEN s.kind = 'needs_check' THEN (
         SELECT pass.id FROM events pass WHERE pass.issue_id = i.id AND pass.kind = 'check.pass'
           AND pass.step IS NOT NULL AND NOT EXISTS(
               SELECT 1 FROM events moved WHERE moved.issue_id = i.id AND moved.id > pass.id
                 AND moved.kind = 'issue.status' AND (moved.op = 'check'
                   OR (moved.op = 'done' AND moved.actor != 'owner')
                   OR (moved.op = 'saw_pulls' AND moved.after ->> 'kind' IN ('needs_check','done'))))
           AND (NOT EXISTS(SELECT 1 FROM events WHERE undoes = pass.step)
                OR (", crate::undo_rules::about_it!("pass.step"),
    "SELECT holds FROM about_it ORDER BY step DESC LIMIT 1))
         ORDER BY pass.step DESC LIMIT 1) END"
);

pub(crate) fn proof_level(conn: &Connection, issue: i64) -> Result<String, CoreError> {
    Ok(level_and_checker(conn, issue)?.0)
}

pub(crate) fn level_and_checker(
    conn: &Connection,
    issue: i64,
) -> Result<(String, Option<String>), CoreError> {
    read_level(conn, issue, WAITING_PASS)
}

/// What was chosen for the issue or, failing that, for its type on the team.
pub(crate) fn chosen_level(conn: &Connection, issue: i64) -> Result<String, CoreError> {
    Ok(read_level(conn, issue, "NULL")?.0)
}

/// The edit, label or failed check records the change in its own event.
pub(crate) fn write_level(tx: &Tx, issue: i64, level: Option<&str>) -> Result<(), CoreError> {
    tx.conn.execute(
        "UPDATE issues SET proof_level = ?1 WHERE id = ?2",
        params![level, issue],
    )?;
    crate::inbox::rules_changed(tx, None, Some(issue))
}

fn read_level(
    conn: &Connection,
    issue: i64,
    pass: &str,
) -> Result<(String, Option<String>), CoreError> {
    let (own, rules, kind, checker) = conn.query_row(
        &format!(
            "SELECT i.proof_level, t.proof_rules, i.type,
                    (SELECT actor FROM events WHERE id = {pass})
             FROM issues i JOIN teams t ON t.id = i.team_id JOIN statuses s ON s.id = i.status_id
             WHERE i.id = ?1"
        ),
        [issue],
        |r| {
            Ok((
                r.get(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, Option<String>>(2)?,
                r.get::<_, Option<String>>(3)?,
            ))
        },
    )?;
    let level = level_of(own, &rules, kind.as_deref(), checker.is_some())?;
    Ok((level, checker))
}

/// The same for a row in a list, which needs no name for the checker.
pub(crate) fn level_of(
    own: Option<String>,
    rules: &str,
    kind: Option<&str>,
    waits: bool,
) -> Result<String, CoreError> {
    if waits {
        return Ok("owner".into());
    }
    if let Some(level) = own {
        return Ok(level);
    }
    let rules: Value = serde_json::from_str(rules)?;
    let level = kind
        .and_then(|kind| rules.get(kind))
        .or_else(|| rules.get("*"))
        .and_then(Value::as_str);
    // Rules that say nothing for this type get what a new team says.
    Ok(level.unwrap_or("agent").into())
}

/// Trimmed, and nothing at all if that leaves it empty.
pub(crate) fn optional(text: Option<&str>) -> Option<&str> {
    text.map(str::trim).filter(|text| !text.is_empty())
}

/// What a new issue is given, after every check that needs no database.
struct Given<'a> {
    title: &'a str,
    kind: Option<String>,
    area: Option<String>,
    labels: Vec<Label<'a>>,
    done_means: Vec<&'a str>,
    touches: Vec<&'a str>,
    files: Vec<Brought>,
}

impl<'a> Given<'a> {
    fn read(
        new: &'a NewIssue,
        labels: Vec<Label<'a>>,
        touches: Vec<&'a str>,
    ) -> Result<Self, CoreError> {
        let title = clean_title(&new.title)?;
        fits_description(&new.description)?;
        fits_priority(new.priority)?;
        fits_files(new)?;
        Ok(Given {
            title,
            kind: clean_type(new.kind.as_deref())?,
            area: clean_area(new.area.as_deref())?.map(str::to_owned),
            labels,
            done_means: DONE_MEANS.read(&new.done_means, |line| line)?,
            touches,
            files: Vec::new(),
        })
    }

    /// With the files that it is to get.
    fn with(self, files: Vec<Brought>) -> Self {
        Given { files, ..self }
    }
}

/// Before any of them is read.
fn fits_files(new: &NewIssue) -> Result<(), CoreError> {
    if new.files.len() <= FILES {
        return Ok(());
    }
    Err(CoreError::Invalid(format!(
        "Attach up to {FILES} files when creating an issue. Attach the rest afterward."
    )))
}

/// A title as it is stored.
pub(crate) fn clean_title(title: &str) -> Result<&str, CoreError> {
    let title = title.trim();
    at_most(
        TITLE_LIMIT,
        title,
        "A title",
        "Put the rest in the description.",
    )?;
    // Nothing to read, whether or not there are characters in it.
    if name_key(title).is_empty() {
        return Err(CoreError::Invalid("A title can't be empty.".into()));
    }
    one_line(title, "A title")?;
    Ok(title)
}

/// A description is kept as it is given.
pub(crate) fn fits_description(description: &str) -> Result<(), CoreError> {
    at_most(WHOLE, description, "A description", ATTACH)
}

pub(crate) fn fits_priority(priority: u8) -> Result<(), CoreError> {
    if priority <= 4 {
        return Ok(());
    }
    Err(CoreError::Invalid(
        "A priority is 0 to 4: 1 is urgent, 4 is low and 0 is none.".into(),
    ))
}

/// An issue's type as it is stored.
pub(crate) fn clean_type(kind: Option<&str>) -> Result<Option<String>, CoreError> {
    at_most_if_any(NAME, kind, "A type", SHORTER)?;
    Ok(optional(kind).map(str::to_lowercase))
}

/// An area as it is stored. One that shows as nothing is no area.
pub(crate) fn clean_area(area: Option<&str>) -> Result<Option<&str>, CoreError> {
    Ok(area_key(area)?.and(optional(area)))
}

/// The files that an issue changes, as they are stored.
pub(crate) fn clean_touches(paths: &[String]) -> Result<Vec<&str>, CoreError> {
    TOUCHES.read(paths, |path| plain(Path::new(path)))
}

/// An area in the form names are compared in, or none if it shows as nothing.
pub(crate) fn area_key(area: Option<&str>) -> Result<Option<String>, CoreError> {
    at_most_if_any(NAME, area, "An area", SHORTER)?;
    Ok(area.map(name_key).filter(|area| !area.is_empty()))
}

/// Where an issue goes. A part in a pasted list takes these choices from its parent.
#[derive(Clone, Copy)]
struct Destination {
    team: i64,
    project: Option<i64>,
    priority: u8,
    parent: Option<i64>,
}

/// One issue of a list, with what the owner's template for agents adds to it, and where it goes.
struct Line {
    new: NewIssue,
    place: Destination,
    /// Nothing if it was filled from none. With it, whether some of its choices aren't there
    /// any more.
    template: Option<(IssueTemplate, bool)>,
}

/// The template comes first, as for a single issue. What is still empty then comes from the
/// parent, as that one is in the end.
fn destinations(
    conn: &Connection,
    ctx: &Ctx,
    issues: &[NewIssue],
    under: &[Option<usize>],
) -> Result<Vec<Line>, CoreError> {
    // Resolve existing parents before assigning any numbers. A guessed future
    // number must never turn into a parent by accident.
    let mut lines: Vec<Line> = Vec::new();
    let mut templates = HashMap::new();
    let mut parents = HashMap::new();
    let mut teams = HashMap::new();
    let mut projects = HashSet::new();
    for (new, &above) in issues.iter().zip(under) {
        let parent = if let Some(i) = above {
            let Some(above) = lines.get(i).filter(|_| new.parent.is_none()) else {
                return Err(CoreError::Invalid(
                    "Choose one parent from earlier in the list.".into(),
                ));
            };
            Some(Destination {
                parent: None,
                ..above.place
            })
        } else if let Some(id) = &new.parent {
            if let Some(&place) = parents.get(id) {
                Some(place)
            } else {
                let parent = find_issue(conn, id)?;
                let place = conn.query_row(
                    "SELECT project_id, priority FROM issues WHERE id = ?1",
                    [parent.id],
                    |r| {
                        Ok(Destination {
                            team: parent.team,
                            project: r.get(0)?,
                            priority: r.get(1)?,
                            parent: Some(parent.id),
                        })
                    },
                )?;
                parents.insert(id, place);
                Some(place)
            }
        } else {
            None
        };
        let team = if let Some(place) = parent
            && new.team.is_none()
        {
            place.team
        } else if let Some(&team) = teams.get(&new.team) {
            team
        } else {
            let team = team_for(conn, ctx.actor, new)?;
            teams.insert(&new.team, team);
            team
        };
        if parent.is_some_and(|p| p.team != team) {
            return Err(CoreError::NotFound(
                "The parent issue belongs to a different team.".into(),
            ));
        }
        let mut new = new.clone();
        let mut template = None;
        if matches!(ctx.actor, Actor::Crew(_)) && !new.outside {
            if let Entry::Vacant(here) = templates.entry(team) {
                here.insert(crate::templates::choose(conn, team, None)?);
            }
            if let Some(one) = templates[&team].clone() {
                let (one, incomplete) = crate::templates::apply(conn, team, &mut new, one)?;
                template = one.map(|one| (one, incomplete));
            }
        }
        let place = Destination {
            team,
            project: new.project.or_else(|| parent.and_then(|p| p.project)),
            priority: if new.priority != 0 {
                new.priority
            } else {
                parent.map_or(0, |p| p.priority)
            },
            parent: parent.and_then(|p| p.parent),
        };
        if let Some(project) = place.project
            && projects.insert((project, team))
        {
            in_this_team(conn, project, Some(team), "this issue")?;
        }
        lines.push(Line {
            new,
            place,
            template,
        });
    }
    Ok(lines)
}

pub(crate) fn team_for(conn: &Connection, actor: Actor, new: &NewIssue) -> Result<i64, CoreError> {
    match &new.team {
        Some(prefix) => team_id(conn, prefix),
        None => only_team(conn, actor),
    }
}

impl Destination {
    fn of(tx: &Tx, new: &NewIssue) -> Result<Self, CoreError> {
        let team = team_for(tx.conn, tx.ctx.actor, new)?;
        if let Some(project) = new.project {
            in_this_team(tx.conn, project, Some(team), "this issue")?;
        }
        let parent = new
            .parent
            .as_deref()
            .map(|id| find_issue(tx.conn, id))
            .transpose()?;
        Ok(Self {
            team,
            project: new.project,
            priority: new.priority,
            parent: parent.map(|issue| issue.id),
        })
    }
}

/// The owner already saw the likely duplicates. The proposal supplies titles, original
/// sentences and optional estimates, with no files, labels, parents or paths.
pub(crate) fn from_notes(tx: &Tx, issues: &[NewIssue]) -> Result<Vec<String>, CoreError> {
    changed_at_once(issues.len())?;
    let under = vec![None; issues.len()];
    let lines = destinations(tx.conn, tx.ctx, issues, &under)?;
    let given = lines
        .iter()
        .map(|line| Given::read(&line.new, Vec::new(), Vec::new()))
        .collect::<Result<_, _>>()?;
    let filed = file_many(tx, &lines, &under, given)?;
    Ok(filed.into_iter().map(|one| one.id).collect())
}

/// What is kept of each issue of a list for whoever asks again. Before, that was only its ID.
#[derive(serde::Serialize, serde::Deserialize)]
#[serde(untagged)]
enum Kept {
    Id(String),
    Filed(Filed),
}

impl From<Kept> for Filed {
    fn from(kept: Kept) -> Filed {
        match kept {
            Kept::Filed(filed) => filed,
            Kept::Id(id) => Filed {
                template: None,
                incomplete_template: false,
                in_triage: false,
                id,
                events: Vec::new(),
            },
        }
    }
}

fn file_many(
    tx: &Tx,
    lines: &[Line],
    under: &[Option<usize>],
    given: Vec<Given<'_>>,
) -> Result<Vec<Filed>, CoreError> {
    let mut made: Vec<Found> = Vec::new();
    let mut filed = Vec::new();
    for (i, (line, given)) in lines.iter().zip(given).enumerate() {
        let mut place = line.place;
        if let Some(above) = under[i] {
            place.parent = Some(made[above].id);
        }
        let (issue, event) = insert_issue(tx, &line.new, given, place, true)?;
        crate::own_fields::file(tx, &issue, &line.new.fields)?;
        if let Some((one, _)) = &line.template {
            from_template(tx, &issue, one.id)?;
            crate::templates::set_owner(tx, &issue, one, &line.new)?;
        }
        filed.push(Filed {
            template: line.template.as_ref().map(|(one, _)| one.id),
            incomplete_template: line.template.as_ref().is_some_and(|(_, is)| *is),
            in_triage: crate::claims::status_kind(tx.conn, issue.id)? == "triage",
            id: issue.name.clone(),
            events: if tx.ctx.actor == Actor::Owner {
                vec![event]
            } else {
                Vec::new()
            },
        });
        made.push(issue);
    }
    // A line can name one filed later in the same list.
    for issue in &made {
        crate::named_in::issue(tx.conn, issue.id)?;
    }
    Ok(filed)
}

/// Notes which template an issue began with.
fn from_template(tx: &Tx, issue: &Found, template: i64) -> Result<(), CoreError> {
    tx.conn.execute(
        "UPDATE issues SET template_id=?1 WHERE id=?2",
        (template, issue.id),
    )?;
    Ok(())
}

fn insert_issue(
    tx: &Tx,
    new: &NewIssue,
    given: Given,
    place: Destination,
    anyway: bool,
) -> Result<(Found, i64), CoreError> {
    let Given {
        title,
        kind,
        mut area,
        labels,
        done_means,
        touches,
        files,
    } = given;
    let Destination {
        team,
        project,
        priority,
        parent,
    } = place;
    let mut team_labels = if labels.is_empty() {
        Labels::default()
    } else {
        Labels::of_team(tx.conn, team)?
    };
    if new.outside {
        for label in &labels {
            outside_label(&team_labels, label)?;
        }
        if let Some(written) = area {
            area = Some(outside_area(tx.conn, team, &written)?);
        }
    }
    // After every other check, and before a number is used up.
    if !anyway {
        refuse_copy(tx.conn, tx.now, team, title, parent)?;
    }
    let prior = not_filed_around(tx, team, project, kind.as_deref(), title, parent)?;

    let (number, prefix): (i64, String) = tx.conn.query_row(
        "UPDATE teams SET next_number = next_number + 1 WHERE id = ?1
         RETURNING next_number - 1, prefix",
        [team],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    let (waiting, found_at) = crate::triage::arrival(tx, team, parent, new.outside)?;
    let status = match waiting {
        Some(status) => status,
        None => starting_status(tx.conn, team)?,
    };
    tx.conn.execute(
        "INSERT INTO issues(team_id, number, title, description, type, area, status_id, priority,
             project_id, parent_id, touches, outside, created_by, created_at, updated_at,
             board_order, status_since)
         VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?14, ?15, ?14)",
        params![
            team,
            number,
            title,
            new.description,
            kind,
            area,
            status,
            priority,
            project,
            parent,
            serde_json::to_string(&touches)?,
            new.outside,
            tx.ctx.actor.author()?,
            tx.now,
            top_of(tx.conn, status)?
        ],
    )?;
    let issue = Found {
        id: tx.conn.last_insert_rowid(),
        team,
        name: format!("{prefix}-{number}"),
    };
    crate::reviews::keep(tx, issue.id, prior)?;
    if let Some(source) = found_at {
        tx.conn.execute(
            "UPDATE issues SET found_at=?1 WHERE id=?2",
            (source, issue.id),
        )?;
    }
    search::add_issue(tx.conn, issue.id, title, &new.description, &done_means)?;
    for (position, line) in (0_i64..).zip(done_means) {
        tx.conn.execute(
            "INSERT INTO done_means(issue_id, position, text) VALUES(?1, ?2, ?3)",
            params![issue.id, position, line],
        )?;
    }
    tx.event(
        "issue.create",
        Some(issue.id),
        Value::Null,
        json!({ "issue": issue.name, "title": title }),
    )?;
    let event = tx.conn.last_insert_rowid();
    // All that it is to have from the start, in the same step: if any of it is refused,
    // there is no issue, and its number is the next one's.
    if waiting.is_some() {
        // Urgent findings have their own line. The daily count names no issue.
        let about = crate::inbox::About::issue(issue.id).daily(priority != 1);
        crate::inbox::tell(tx, crate::InboxKind::Triage, about)?;
    }
    from_the_start(tx, &issue, new, status, waiting.is_some())?;
    for file in files {
        file.attach(tx, issue.id)?;
    }
    for label in labels {
        team_labels.put(tx, &issue, label)?;
    }
    Ok((issue, event))
}

/// Refuses an agent that files the same work anew where a looser choice of who checks counts:
/// see `proof::looser_choice`. It goes by the titles, as `refuse_copy` does, but `anyway`
/// doesn't let it pass. In another team only the agent's own issues count, those that it has,
/// worked on or filed: the same work is often wanted in two teams.
///
/// A part is often called much like what it is a part of, and that never counts, however far
/// up it is: what is above stays open, has to be done, and is checked by its own choice.
pub(crate) fn not_filed_around(
    tx: &Tx,
    team: i64,
    project: Option<i64>,
    kind: Option<&str>,
    title: &str,
    parent: Option<i64>,
) -> Result<Option<nonlinear_wire::ReviewRule>, CoreError> {
    let Actor::Crew(crew) = tx.ctx.actor else {
        return Ok(None);
    };
    let mut prior = None;
    let mut above = tx.conn.prepare(
        "WITH RECURSIVE above(id) AS (
             VALUES(?1)
             UNION SELECT issues.parent_id FROM above JOIN issues USING(id)
             WHERE issues.parent_id IS NOT NULL)
         SELECT id FROM above WHERE id IS NOT NULL",
    )?;
    let above: Vec<i64> = above
        .query_map([parent], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    let mut teams = tx
        .conn
        .prepare("SELECT id FROM teams WHERE trashed_at IS NULL ORDER BY id")?;
    let teams: Vec<i64> = teams
        .query_map([], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    for its_team in teams {
        for issue in alike(tx.conn, tx.now, its_team, title, parent)? {
            if above.contains(&issue) {
                continue;
            }
            // What is finished was checked, or didn't have to be.
            let counts: bool = tx.conn.query_row(
                "SELECT finished_at IS NULL AND (team_id = ?2 OR created_by = 'crew:' || ?3
                     OR EXISTS(SELECT 1 FROM claims WHERE issue_id = issues.id AND crew_id = ?3))
                 FROM issues WHERE id = ?1",
                [issue, team, crew],
                |r| r.get(0),
            )?;
            if counts {
                prior = crate::reviews::stricter(prior, crate::reviews::effective(tx.conn, issue)?);
            }
            if counts && looser_choice(tx.conn, issue, team, project, kind)? {
                return Err(CoreError::Forbidden(format!(
                    "{} looks like the same work, and the owner chose somebody else there to \
                     check it. So only the owner can do that, and nothing was saved. \
                     Go on with that one, or leave a comment on it.",
                    issue_name(tx.conn, issue)?
                )));
            }
        }
    }
    Ok(prior)
}

/// Gives a new issue the status, the owners and the dates that it was filed with, each as an
/// edit does. So the same rules hold: who may say it, what it has to look like, and that the
/// history says it. `starts_in` is the status that it has.
fn from_the_start(
    tx: &Tx,
    issue: &Found,
    new: &NewIssue,
    starts_in: i64,
    waiting: bool,
) -> Result<(), CoreError> {
    let mut changes = Vec::new();
    let mut change = |field, from: Value, to: Value| changes.push(Change { field, from, to });
    if let Some(status) = new.status
        && (!waiting || tx.ctx.actor != Actor::Owner)
    {
        change(Field::Status, json!(starts_in), json!(status));
    }
    if !new.owners.is_empty() {
        let owners = json!({ "add": new.owners, "remove": [] });
        change(Field::Owners, Value::Null, owners);
    }
    if let Some(id) = new.cycle {
        change(Field::Cycle, Value::Null, json!(id));
    }
    if let Some(milestone) = new.milestone {
        change(Field::Milestone, Value::Null, json!(milestone));
    }
    if let Some(size) = new.estimate {
        change(Field::Estimate, Value::Null, json!(size));
    }
    if let Some(day) = &new.starts_on {
        change(Field::StartsOn, Value::Null, json!(day));
    }
    if let Some(day) = &new.due_on {
        change(Field::DueOn, Value::Null, json!(day));
    }
    if changes.is_empty() {
        return Ok(());
    }
    let what = What::Issue(issue.name.clone());
    edit_new(tx, Edit { what, changes })
}

/// Adds a comment of a kind, by whoever asks, and gives back its id. The text
/// is kept exactly as written.
pub(crate) fn add_comment(
    tx: &Tx,
    issue: i64,
    kind: &str,
    body: &str,
    // The attachment's number and the version of it.
    file: Option<(i64, u32)>,
) -> Result<i64, CoreError> {
    at_most(WHOLE, body, "One text", ATTACH)?;
    tx.conn.execute(
        "INSERT INTO comments(issue_id, author, kind, body, at, attachment_id,
             attachment_version)
         VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            issue,
            tx.ctx.actor.author()?,
            kind,
            body,
            tx.now,
            file.map(|(id, _)| id),
            file.map(|(_, version)| version)
        ],
    )?;
    let comment = tx.conn.last_insert_rowid();
    search::add_row(tx.conn, "comment", comment, "", body)?;
    crate::named_in::comment(tx.conn, issue, comment, body, tx.now)?;
    touch(tx, issue)?;
    tx.event(
        "comment.add",
        Some(issue),
        Value::Null,
        json!({ "comment": comment }),
    )?;
    Ok(comment)
}

/// Records that an issue changed.
pub(crate) fn touch(tx: &Tx, issue: i64) -> Result<(), CoreError> {
    tx.conn.execute(
        "UPDATE issues SET updated_at = ?1 WHERE id = ?2",
        params![tx.now, issue],
    )?;
    Ok(())
}

/// Refuses the characters that can carry words nobody sees. `what` starts the
/// sentence, such as "A title".
pub(crate) fn no_hidden_words(text: &str, what: &'static str) -> Result<(), CoreError> {
    let hidden = hidden_in(text);
    let has = |wanted| hidden.iter().any(|(_, why)| *why == Some(wanted));
    let why = if has(Hidden::Tag) {
        "can't contain invisible tag characters, which can carry hidden words. They belong \
         only in a flag"
    } else if has(Hidden::Unseen) {
        "can't contain invisible characters that can carry hidden words, such as a joiner \
         or variation selector after a plain letter, or right after another one"
    } else {
        return Ok(());
    };
    Err(CoreError::Invalid(format!("{what} {why}.")))
}

/// Checks a single line of text that is shown to people and agents, such as a
/// title. `what` starts each sentence.
pub(crate) fn one_line(text: &str, what: &'static str) -> Result<(), CoreError> {
    let hidden = hidden_in(text);
    let has = |wanted| hidden.iter().any(|(_, why)| *why == Some(wanted));
    let why = if text.chars().any(breaks_line) {
        "has to be a single line"
    } else if has(Hidden::Control) {
        "can't contain tabs or other hidden control characters"
    } else if has(Hidden::Turns) {
        "can't contain hidden characters that change which way text reads"
    } else {
        return no_hidden_words(text, what);
    };
    Err(CoreError::Invalid(format!("{what} {why}.")))
}

/// Outside text can use the team's own labels and spelling, never add its own.
pub(crate) fn outside_label(team_labels: &Labels, label: &Label<'_>) -> Result<(), CoreError> {
    if !team_labels.known.contains_key(&label.key) {
        return Err(CoreError::Invalid(format!(
            "This issue holds text from outside, so it can only have labels the team \
             already has. The team has no label \"{}\".",
            label.written
        )));
    }
    Ok(())
}

pub(crate) fn outside_area(
    conn: &Connection,
    team: i64,
    written: &str,
) -> Result<String, CoreError> {
    inside_spelling(conn, team, written)?.ok_or_else(|| {
        CoreError::Invalid(format!(
            "This issue holds text from outside, so it can only be in an area the team \
             already uses. The area \"{written}\" isn't on any of the team's issues, \
             excluding issues from outside or in Trash."
        ))
    })
}

/// How the team spells this area: as the oldest of its issues that is in it
/// does, leaving out those from outside or in the trash. Nothing if none is.
pub(crate) fn inside_spelling(
    conn: &Connection,
    team: i64,
    area: &str,
) -> Result<Option<String>, CoreError> {
    let wanted = name_key(area);
    let mut statement = conn.prepare(
        "SELECT area FROM issues
         WHERE team_id = ?1 AND area IS NOT NULL AND NOT outside AND trashed_at IS NULL
         ORDER BY created_at, id",
    )?;
    for used in statement.query_map([team], |r| r.get::<_, String>(0))? {
        let used = used?;
        if name_key(&used) == wanted {
            return Ok(Some(used));
        }
    }
    Ok(None)
}

pub(crate) fn scheduled(
    tx: &Tx,
    team: &str,
    template: i64,
    owner: Option<&String>,
    due_on: Option<String>,
) -> Result<i64, CoreError> {
    let team_id = crate::teams::team_id(tx.conn, team)?;
    if let Some(name) = owner
        && let Some(crew) = crate::people::person(tx.conn, &json!(name))?
            .can_be_chosen()?
            .crew
        && !crate::claims::may_work_in(tx.conn, crew, team_id)?
    {
        return Err(CoreError::Invalid(
            "Choose an agent who can work on this team.".into(),
        ));
    }
    let mut new = NewIssue {
        owners: owner.cloned().into_iter().collect(),
        due_on,
        team: Some(team.into()),
        ..Default::default()
    };
    let chosen = crate::templates::scheduled(tx, team_id, &mut new, template)?;
    let given = Given::read(
        &new,
        parse_labels(&new.labels)?,
        clean_touches(&new.touches)?,
    )?;
    let place = Destination::of(tx, &new)?;
    let (issue, _) = insert_issue(tx, &new, given, place, true)?;
    tx.conn.execute(
        "UPDATE issues SET template_id=?1 WHERE id=?2",
        (template, issue.id),
    )?;
    crate::templates::set_owner(tx, &issue, &chosen, &new)?;
    crate::named_in::issue(tx.conn, issue.id)?;
    Ok(issue.id)
}
