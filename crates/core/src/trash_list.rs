//! What is in the trash, and what somebody should know before something goes there.

use std::collections::{BTreeMap, HashMap};

use rusqlite::{Connection, OptionalExtension, Row};

use crate::backup_keep::{all_gone_by, snapshots_in};
use crate::backup_let_go::ASIDE_FOR;
use crate::before_start::how_many;
use crate::chats::copy_with;
use crate::claims::{holding, team_prefix};
use crate::crew_settings::teams;
use crate::disk_look::ask_disk;
use crate::emptying::{files_that_stay, is_unfinished};
use crate::issues::issue_name;
use crate::label_names::in_group;
use crate::search::{cut, one_line};
use crate::store::how_many_aside;
use crate::teams::open_condition;
use crate::trash::{Binned, Lead, in_events, table};
use crate::views::shown;
use crate::{
    BeforeTrash, CoreError, DecisionStays, Holds, Ms, SharedProject, Store, Trash, TrashItem,
    TrashKind,
};

/// Backups are made each hour.
const HOUR: Ms = 60 * 60_000;
/// How much is shown of a text that has no title.
const BEGINNING: usize = 120;

/// Goes after "Files may stay longer:", as what the backups say about their files.
const SILENT: &str = "the second backup folder can't be looked at now, because its disk doesn't \
                      answer or doesn't let Nonlinear read it. What is there stays until it \
                      does. Take the disk off the Mac and connect it again.";

/// The backups that there are.
#[derive(Default)]
struct BackupsMade {
    times: Vec<Ms>,
    /// The first folder could not be read.
    first_unreadable: bool,
    /// The disk with the second folder doesn't say which are there.
    is_silent: bool,
    /// It isn't connected, and had some when it was.
    is_away: bool,
}

impl Store {
    /// Everything that is in the trash by itself, the newest first. What only went along with
    /// something is counted there. Those who are retired are in `basics`.
    pub fn trashed(&self) -> Result<Trash, CoreError> {
        // Before the look, because it looks at the disk.
        let made = self.backups_made()?;
        let in_backups_until = self.gone_from_backups(&made.times);
        let other_copies = self.other_copies();
        let mut files_may_stay_longer = self.files_may_stay_longer();
        if made.is_silent {
            files_may_stay_longer.push(SILENT.into());
        }
        self.read(|conn| {
            let by = who_put_it_there(conn)?;
            let mut items = Vec::new();
            for kind in TrashKind::ALL {
                if kind != TrashKind::Crew {
                    items.extend(of_kind(conn, kind, &by)?);
                }
            }
            // Those from the same moment by what they are, so that they always stand alike.
            items.sort_by(|one, other| {
                let key = |item: &TrashItem| (item.kind, item.id.len(), item.id.clone());
                (other.at.cmp(&one.at)).then_with(|| key(one).cmp(&key(other)))
            });
            Ok(Trash {
                items,
                in_backups_until,
                backup_folder_unreadable: made.first_unreadable || made.is_silent || made.is_away,
                other_copies: u32::try_from(other_copies).unwrap_or(u32::MAX),
                unfinished: is_unfinished(conn)?,
                files_that_stay: files_that_stay(conn, self.dir())?,
                files_may_stay_longer,
            })
        })
    }

    /// How many copies of the database there are from before a start or an upgrade.
    fn other_copies(&self) -> usize {
        how_many(self.dir()) + how_many_aside(self.dir())
    }

    /// Whether there is a backup, or another copy of the database, that can still have what was
    /// there until this moment. Also if nobody can tell.
    pub(crate) fn has_copies_from(&self, at: Ms) -> bool {
        let may_have = |made: BackupsMade| {
            made.first_unreadable
                || made.is_silent
                || made.is_away
                || made.times.iter().any(|made| *made <= at)
        };
        self.other_copies() > 0 || self.backups_made().map_or(true, may_have)
    }

    /// When the last of it is gone that the backups have which are there now: the day on
    /// which the last of them goes, and then the time for which a file that no backup needs
    /// any more is set aside, until the backup of the hour after that takes it away.
    fn gone_from_backups(&self, made: &[Ms]) -> Option<Ms> {
        let last = all_gone_by(made, self.now());
        last.map(|gone| gone + ASIDE_FOR + HOUR)
    }

    /// When each backup was made that is there now. Those in a second folder count if its disk
    /// is there. Never waits long for that disk.
    fn backups_made(&self) -> Result<BackupsMade, CoreError> {
        let mut made = BackupsMade::default();
        match self.snapshots() {
            Ok(there) => made.times.extend(there.iter().map(|one| one.at)),
            Err(_) => made.first_unreadable = true,
        }
        let Some(second) = self.second_folder()? else {
            return Ok(made);
        };
        let folder = second.own.clone();
        let there = ask_disk(&second.own, move || {
            crate::files::look(&folder, &folder)?
                .map(|_| snapshots_in(&folder))
                .transpose()
        });
        match there {
            None | Some(Err(_)) => made.is_silent = true,
            // What was copied there is still on that disk, wherever it is.
            Some(Ok(None)) => made.is_away = second.last_copy.is_some(),
            Some(Ok(Some(there))) => made.times.extend(there.iter().map(|one| one.at)),
        }
        Ok(made)
    }

    /// What goes along if something goes into the trash, and who stands in the way.
    pub fn before_trash(&self, kind: TrashKind, id: &str) -> Result<BeforeTrash, CoreError> {
        self.read(|conn| {
            let one = Binned::find(conn, kind, id)?.outside(conn)?;
            Ok(BeforeTrash {
                kind,
                id: shown_id(conn, &one)?,
                title: title(conn, &one)?,
                holds: holds(conn, kind, one.id, false)?,
                held: holding(conn, kind, one.id)?,
                nowhere: match kind {
                    TrashKind::Team => can_work_nowhere(conn, one.id)?,
                    _ => Vec::new(),
                },
                decisions: decisions_that_stay(conn, kind, one.id)?,
                answer_on: match kind {
                    TrashKind::Fact => answered_on(conn, one.id)?,
                    _ => None,
                },
                copy_with: its_copy(conn, kind, one.id)?,
            })
        })
    }
}

/// The AI programs that keep a copy of their own of a chat. Those copies stay whatever happens
/// to the chat here.
fn its_copy(
    conn: &Connection,
    kind: TrashKind,
    id: i64,
) -> Result<Vec<nonlinear_wire::AiProgram>, CoreError> {
    match kind {
        TrashKind::Chat => copy_with(conn, id),
        _ => Ok(Vec::new()),
    }
}

/// Its ID as a call takes it.
fn shown_id(conn: &Connection, one: &Binned) -> Result<String, CoreError> {
    match one.kind {
        TrashKind::Issue => issue_name(conn, one.id),
        TrashKind::Team => team_prefix(conn, one.id),
        _ => Ok(one.id.to_string()),
    }
}

/// An issue's title, a name, or how a text begins.
fn title(conn: &Connection, one: &Binned) -> Result<String, CoreError> {
    let sql = match one.kind {
        TrashKind::Issue => "SELECT NULL, title FROM issues WHERE id = ?1",
        // One that only came with a file says nothing by itself.
        TrashKind::Comment => {
            "SELECT NULL, coalesce(check_mark || ': ', '') || iif(trim(body) = '', coalesce((SELECT iif(emptied_at IS NULL, name,
                 'a file that was permanently removed') FROM attachments
                 WHERE id = attachment_id), ''), body) FROM comments WHERE id = ?1"
        }
        TrashKind::Link => "SELECT NULL, title FROM links WHERE id = ?1",
        TrashKind::File => "SELECT NULL, name FROM attachments WHERE id = ?1",
        TrashKind::Project => "SELECT NULL, name FROM projects WHERE id = ?1",
        TrashKind::Initiative => "SELECT NULL, name FROM initiatives WHERE id = ?1",
        TrashKind::Automation => "SELECT NULL, name FROM automations WHERE id = ?1",
        TrashKind::HouseRule => "SELECT NULL, coalesce(body ->> 'words', '') FROM house_rules WHERE id = ?1",
        TrashKind::Milestone => "SELECT NULL, name FROM milestones WHERE id = ?1",
        TrashKind::Template => "SELECT NULL, name FROM templates WHERE id = ?1",
        TrashKind::Status => "SELECT NULL, name FROM statuses WHERE id = ?1",
        TrashKind::Label => "SELECT grp, name FROM labels WHERE id = ?1",
        TrashKind::Fact => "SELECT NULL, text FROM brain WHERE id = ?1",
        TrashKind::Crew => "SELECT NULL, name FROM crew WHERE id = ?1",
        TrashKind::Team => "SELECT NULL, name FROM teams WHERE id = ?1",
        TrashKind::View => "SELECT NULL, name FROM saved_views WHERE id = ?1",
        TrashKind::OwnField => "SELECT NULL, name FROM own_fields WHERE id = ?1",
        TrashKind::Message => "SELECT NULL, body FROM messages WHERE id = ?1",
        TrashKind::DocsFolder => "SELECT NULL, name FROM docs_folders WHERE id=?1",
        TrashKind::Page => "SELECT NULL, name FROM pages WHERE id = ?1",
        TrashKind::Canvas => "SELECT NULL, title FROM canvases WHERE id = ?1",
        TrashKind::Note => "SELECT NULL, body FROM notes WHERE id = ?1",
        TrashKind::Chat => "SELECT NULL, name FROM chats WHERE id = ?1",
        TrashKind::Look => "SELECT NULL, name FROM looks WHERE id = ?1",
        TrashKind::Font => "SELECT NULL, name FROM fonts WHERE id = ?1",
    };
    let (group, name): (Option<String>, String) =
        conn.query_row(sql, [one.id], |r| Ok((r.get(0)?, r.get(1)?)))?;
    let whole = in_group(group.as_deref(), &name);
    Ok(match one.kind {
        TrashKind::Note
        | TrashKind::Comment
        | TrashKind::Message
        | TrashKind::Fact
        | TrashKind::HouseRule => cut(&one_line(&whole), BEGINNING),
        _ => whole,
    })
}

/// Each thing's last way into the trash, by its kind and the number of its row: the number of
/// its line in the history, and who did it.
pub(crate) type WentThere = HashMap<(TrashKind, i64), (i64, String)>;

pub(crate) fn who_put_it_there(conn: &Connection) -> Result<WentThere, CoreError> {
    // As the index `trashings` has it, so that no other event is read.
    let mut statement = conn.prepare(
        "SELECT kind, issue_id, before, actor, id FROM events
         WHERE kind IN ('attachment.trash', 'brain.trash', 'canvas.trash', 'chat.trash', 'comment.trash',
             'font.trash', 'issue.trash', 'label.trash', 'link.trash', 'look.trash', 'message.trash',
             'note.trash', 'docs_folder.trash', 'page.trash', 'project.trash', 'team.trash', 'template.trash', 'automation.trash', 'initiative.trash', 'view.trash', 'own_field.trash')
         UNION ALL SELECT kind, issue_id, before, actor, id FROM events WHERE kind = 'house_rule.trash'
         UNION ALL SELECT kind, issue_id, before, actor, id FROM events WHERE kind = 'milestone.trash'
         UNION ALL SELECT kind, issue_id, before, actor, id FROM events WHERE kind = 'status.trash'
         ORDER BY id",
    )?;
    let mut rows = statement.query([])?;
    let mut by = WentThere::new();
    while let Some(row) = rows.next()? {
        let of: String = row.get(0)?;
        let of = of.trim_end_matches(".trash");
        let Some(kind) = TrashKind::ALL
            .into_iter()
            .find(|kind| in_events(*kind) == of)
        else {
            continue;
        };
        let id = match kind {
            TrashKind::Issue => row.get(1)?,
            _ => {
                let before: serde_json::Value = serde_json::from_str(&row.get::<_, String>(2)?)?;
                before[of].as_i64()
            }
        };
        if let Some(id) = id {
            by.insert((kind, id), (row.get(4)?, row.get(3)?));
        }
    }
    Ok(by)
}

/// What a query about one kind gives: the number of its row, since when it is there, its
/// issue, its author, the kind of fact, its project and whether it is from outside.
struct Found {
    id: i64,
    at: Ms,
    on: Option<i64>,
    author: Option<String>,
    fact: Option<String>,
    project: Option<String>,
    outside: bool,
}

impl Found {
    fn read(r: &Row) -> rusqlite::Result<Found> {
        Ok(Found {
            id: r.get(0)?,
            at: r.get(1)?,
            on: r.get(2)?,
            author: r.get(3)?,
            fact: r.get(4)?,
            project: r.get(5)?,
            outside: r.get(6)?,
        })
    }
}

// The list and the final check must agree even after a change of lead.
pub(crate) fn shared_projects(conn: &Connection) -> Result<Vec<SharedProject>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT p.id,p.name,t.prefix FROM projects p JOIN teams t
           ON t.id=p.team_id OR t.id IN (SELECT team_id FROM project_teams WHERE project_id=p.id)
         WHERE p.trashed_at IS NULL AND t.emptied_at IS NULL
           AND p.id IN (SELECT project_id FROM project_teams)
         ORDER BY p.id,t.prefix",
    )?;
    let mut projects = BTreeMap::new();
    let mut rows = statement.query([])?;
    while let Some(row) = rows.next()? {
        let id = row.get(0)?;
        let project = projects.entry(id).or_insert(SharedProject {
            id,
            title: row.get(1)?,
            teams: Vec::new(),
        });
        project.teams.push(row.get(2)?);
    }
    Ok(projects
        .into_values()
        .filter(|p| p.teams.len() > 1)
        .collect())
}

fn of_kind(
    conn: &Connection,
    kind: TrashKind,
    by: &WentThere,
) -> Result<Vec<TrashItem>, CoreError> {
    let (columns, more) = match kind {
        TrashKind::Issue => (
            "NULL, it.created_by, NULL, NULL, it.outside",
            "AND trashed_with IS NULL",
        ),
        TrashKind::Message => ("NULL, it.author, NULL, NULL, it.outside", ""),
        TrashKind::Link | TrashKind::Comment => (
            "it.issue_id, it.author, NULL, NULL, it.outside OR
                 (SELECT outside FROM issues WHERE issues.id = it.issue_id)",
            "",
        ),
        TrashKind::File => (
            // A file of a page has no issue, and nothing would be neither.
            "it.issue_id, (SELECT author FROM attachment_versions WHERE attachment_id=it.id AND version=1), NULL, NULL, it.outside OR
                 EXISTS(SELECT 1 FROM issues WHERE issues.id = it.issue_id AND outside)",
            "",
        ),
        TrashKind::Canvas | TrashKind::Note => (
            "it.issue_id, NULL, NULL, NULL,
             EXISTS(SELECT 1 FROM issues WHERE id=it.issue_id AND outside)
             OR EXISTS(SELECT 1 FROM imported_ids WHERE kind='project' AND ours=it.project_id)",
            "",
        ),
        TrashKind::Fact => (
            "NULL, it.author, it.kind,
                 (SELECT name FROM projects WHERE projects.id = it.project_id),
                 it.outside OR EXISTS(SELECT 1 FROM imported_ids WHERE kind='project' AND ours=it.project_id)",
            "",
        ),
        _ => ("NULL, NULL, NULL, NULL, 0", ""),
    };
    let table = table(kind);
    let mut statement = conn.prepare(&format!(
        "SELECT it.id, it.trashed_at, {columns} FROM {table} it
         WHERE it.trashed_at IS NOT NULL AND it.emptied_at IS NULL {more}"
    ))?;
    let found = statement
        .query_map([], Found::read)?
        .collect::<Result<Vec<_>, _>>()?;
    let shared = if kind == TrashKind::Team && !found.is_empty() {
        shared_projects(conn)?
    } else {
        Vec::new()
    };
    let mut items = Vec::new();
    for one in found {
        let binned = Binned::numbered(conn, kind, one.id)?;
        // Nobody can tell for what an older version of Nonlinear put there.
        let (event, who) = by.get(&(kind, one.id)).cloned().unzip();
        let id = shown_id(conn, &binned)?;
        let shared_projects: Vec<SharedProject> = shared
            .iter()
            .filter(|p| p.teams.contains(&id))
            .cloned()
            .collect();
        let mut outside = one.outside
            || (matches!(
                kind,
                TrashKind::Label | TrashKind::Project | TrashKind::Team
            ) && crate::imported::from_outside(conn, crate::trash::word(kind), one.id)?);
        if !outside {
            for project in &shared_projects {
                if crate::imported::from_outside(conn, "project", project.id)? {
                    outside = true;
                    break;
                }
            }
        }
        let restore_with = if matches!(kind, TrashKind::Comment | TrashKind::Page)
            && let Some(above) = binned.lies_in(conn)?
            && matches!(
                (kind, above.kind),
                (TrashKind::Comment, TrashKind::Issue) | (TrashKind::Page, TrashKind::Page)
            )
            && above.is_there_by_itself()
            && above.lies_in(conn)?.is_none()
        {
            Some(nonlinear_wire::TrashId {
                kind: above.kind,
                id: shown_id(conn, &above)?,
            })
        } else {
            None
        };
        items.push(TrashItem {
            restore_with,
            kind,
            id,
            shared_projects,
            title: title(conn, &binned)?,
            by: shown(conn, who.unwrap_or_else(|| "system".into()))?,
            at: one.at,
            event: event.unwrap_or_default(),
            holds: holds(conn, kind, one.id, true)?,
            on: one.on.map(|issue| issue_name(conn, issue)).transpose()?,
            author: one.author.map(|who| shown(conn, who)).transpose()?,
            fact: one.fact,
            project: one.project,
            outside,
            copy_with: its_copy(conn, kind, one.id)?,
        });
    }
    Ok(items)
}

/// Which issues go along with something, or went along with it: a condition on `i`. What is in
/// the trash by itself doesn't. Nothing for what never has any.
fn along(kind: TrashKind, in_the_trash: bool) -> Option<&'static str> {
    Some(match kind {
        TrashKind::Issue => "i.id = ?1 AND i.emptied_at IS NULL",
        TrashKind::Project if in_the_trash => "i.trashed_with = ?1",
        TrashKind::Project => "i.project_id = ?1 AND i.trashed_at IS NULL",
        TrashKind::Team => {
            "i.team_id = ?1 AND (i.trashed_at IS NULL OR i.trashed_with IS NOT NULL)"
        }
        _ => return None,
    })
}

/// What goes along with something, or went along with it. For a label it is who has it.
fn holds(
    conn: &Connection,
    kind: TrashKind,
    id: i64,
    in_the_trash: bool,
) -> Result<Holds, CoreError> {
    let issues = match (along(kind, in_the_trash), kind) {
        (Some(issues), _) => issues,
        (None, TrashKind::Label) => {
            "i.id IN (SELECT issue_id FROM issue_labels WHERE label_id = ?1)
                 AND i.trashed_at IS NULL
                 AND (SELECT trashed_at FROM teams WHERE teams.id = i.team_id) IS NULL"
        }
        (None, TrashKind::Page) => {
            let sql = "WITH RECURSIVE children(id) AS (
                SELECT id FROM pages WHERE parent_id=?1 AND trashed_at IS NULL
                UNION SELECT p.id FROM pages p JOIN children c ON p.parent_id=c.id WHERE p.trashed_at IS NULL)
                SELECT count(*) FROM children";
            let files = "WITH RECURSIVE those(id) AS (
                SELECT ?1 UNION SELECT p.id FROM pages p JOIN those t ON p.parent_id=t.id WHERE p.trashed_at IS NULL)
                SELECT count(DISTINCT a.id) FROM those JOIN page_files ON page_id=those.id
                JOIN attachments a ON a.id=attachment_id WHERE a.trashed_at IS NULL";
            return Ok(Holds {
                notes: conn.query_row(
                    "WITH RECURSIVE those(id) AS (SELECT ?1 UNION SELECT p.id FROM pages p JOIN those t ON p.parent_id=t.id WHERE p.trashed_at IS NULL)
                     SELECT count(*) FROM notes WHERE pin_kind='page' AND pin_ref IN those AND trashed_at IS NULL",
                    [id], |r| r.get(0),
                )?,
                pages: conn.query_row(sql, [id], |r| r.get(0))?,
                files: conn.query_row(files, [id], |r| r.get(0))?,
                ..Holds::default()
            });
        }
        (None, TrashKind::File) => {
            let sql = "SELECT count(*) FROM attachment_versions WHERE attachment_id = ?1";
            return Ok(Holds {
                versions: conn.query_row(sql, [id], |r| r.get(0))?,
                ..Holds::default()
            });
        }
        (None, TrashKind::Note) => {
            return Ok(Holds {
                files: conn.query_row(
                    "SELECT count(*) FROM canvas_files WHERE note_id=?1",
                    [id],
                    |r| r.get(0),
                )?,
                ..Holds::default()
            });
        }
        (None, TrashKind::Canvas) => {
            let mut holds = Holds::default();
            count_contents(conn, id, "0", "id=?1", "0", &mut holds)?;
            holds.canvases = 0;
            return Ok(holds);
        }
        (None, TrashKind::Chat) => {
            let sql = "SELECT count(*), (SELECT count(*) FROM chat_files WHERE said_id IN
                           (SELECT id FROM chat_said WHERE chat_id = ?1))
                       FROM chat_said WHERE chat_id = ?1";
            return Ok(conn.query_row(sql, [id], |r| {
                Ok(Holds {
                    messages: r.get(0)?,
                    files: r.get(1)?,
                    ..Holds::default()
                })
            })?);
        }
        (None, TrashKind::Font) => {
            let sql = "SELECT count(*) FROM font_files WHERE font_id = ?1";
            return Ok(Holds {
                files: conn.query_row(sql, [id], |r| r.get(0))?,
                ..Holds::default()
            });
        }
        (None, _) => return Ok(Holds::default()),
    };
    let open = open_condition("s.kind");
    let on = |table: &str| {
        format!(
            "(SELECT count(*) FROM {table} WHERE trashed_at IS NULL AND issue_id IN
                 (SELECT i.id FROM issues i WHERE {issues}))"
        )
    };
    let none = || "0".to_owned();
    let (files, comments) = match kind {
        TrashKind::Label => (none(), none()),
        _ => (on("attachments"), on("comments")),
    };
    let rest = match kind {
        TrashKind::Project => [
            none(),
            none(),
            "(SELECT count(*) FROM brain WHERE project_id = ?1 AND trashed_at IS NULL)".into(),
        ],
        TrashKind::Label => [
            "(SELECT count(*) FROM project_labels JOIN projects ON projects.id = project_id
                 JOIN labels ON labels.id = label_id
                 LEFT JOIN teams ON teams.id = projects.team_id
                 WHERE label_id = ?1 AND projects.trashed_at IS NULL
                     AND teams.trashed_at IS NULL
                     AND (labels.team_id IS NULL OR labels.team_id = projects.team_id))"
                .into(),
            none(),
            none(),
        ],
        TrashKind::Team => [
            "(SELECT count(*) FROM projects WHERE team_id = ?1 AND trashed_at IS NULL)".into(),
            "(SELECT count(*) FROM labels WHERE team_id = ?1 AND trashed_at IS NULL)".into(),
            "(SELECT count(*) FROM brain LEFT JOIN projects ON projects.id = project_id
                 WHERE (projects.team_id = ?1 OR project_id IS NULL AND brain.team_id = ?1)
                     AND brain.trashed_at IS NULL)"
                .into(),
        ],
        _ => [none(), none(), none()],
    };
    let [projects, labels, facts] = rest;
    let sql = format!(
        "SELECT count(*) FILTER (WHERE {open}), count(*) FILTER (WHERE NOT ({open})),
             {projects}, {labels}, {files}, {comments}, {facts}
         FROM issues i JOIN statuses s ON s.id = i.status_id WHERE {issues}"
    );
    let mut holds = conn.query_row(&sql, [id], |r| {
        Ok(Holds {
            pages: 0,
            open_issues: r.get(0)?,
            finished_issues: r.get(1)?,
            projects: r.get(2)?,
            project_leads: vec![],
            labels: r.get(3)?,
            files: r.get(4)?,
            versions: 0,
            comments: r.get(5)?,
            facts: r.get(6)?,
            ..Holds::default()
        })
    })?;
    if kind == TrashKind::Issue {
        // It holds no other issue.
        (holds.open_issues, holds.finished_issues) = (0, 0);
    }
    if kind == TrashKind::Team {
        // A project already handed on isn't in this team's counts. One
        // that will pass on at emptying is, along with its shared facts.
        let change = if in_the_trash {
            Lead::Empty("[]")
        } else {
            Lead::Trash
        };
        for (project, _, prefix) in crate::trash::next_leads(conn, id, change)? {
            let (projects, facts): (u32, u32) = conn
                .prepare_cached(
                    "SELECT trashed_at IS NULL, (SELECT count(*) FROM brain WHERE project_id=?1
                    AND trashed_at IS NULL) FROM projects WHERE id=?1",
                )?
                .query_row([project], |r| Ok((r.get(0)?, r.get(1)?)))?;
            holds.projects -= projects;
            holds.facts -= facts;
            holds.project_leads.push((project, prefix));
        }
        if in_the_trash {
            for (project, _, prefix) in crate::trash::next_leads(conn, id, Lead::PutBack)? {
                holds.project_leads.push((project, prefix));
            }
        }
    }
    if kind != TrashKind::Label {
        let projects = match kind {
            TrashKind::Project => "project_id=?1",
            TrashKind::Team => {
                "project_id IN (SELECT id FROM projects WHERE team_id=?1 AND trashed_at IS NULL
                AND id NOT IN (SELECT value FROM json_each(?2)))"
            }
            _ => "0",
        };
        let on_issues = format!("issue_id IN (SELECT i.id FROM issues i WHERE {issues})");
        let drawings = format!("trashed_at IS NULL AND ({projects} OR {on_issues})");
        count_contents(conn, id, projects, &drawings, &on_issues, &mut holds)?;
    }
    Ok(holds)
}

// Separately trashed items have their own lines. Projects that pass to another
// team keep their pages, drawings and messages.
fn count_contents(
    conn: &Connection,
    id: i64,
    projects: &str,
    drawings: &str,
    on_issues: &str,
    holds: &mut Holds,
) -> Result<(), CoreError> {
    let sql = format!(
        "WITH RECURSIVE inside(id) AS (
            SELECT id FROM pages WHERE parent_id IS NULL AND trashed_at IS NULL AND {projects}
            UNION ALL SELECT p.id FROM pages p JOIN inside i ON p.parent_id=i.id WHERE p.trashed_at IS NULL),
         drawings AS (SELECT id FROM canvases WHERE {drawings}),
         pins AS (SELECT id FROM notes WHERE trashed_at IS NULL AND (pin_kind='canvas' AND pin_ref IN drawings
            OR pin_kind='page' AND pin_ref IN inside OR pin_kind='lines' AND {on_issues}))
         SELECT (SELECT count(*) FROM drawings), (SELECT count(*) FROM pins),
            (SELECT count(*) FROM canvas_files WHERE canvas_id IN drawings AND (note_id=0 OR note_id IN pins))
              + (SELECT count(DISTINCT a.id) FROM page_files f JOIN attachments a ON a.id=f.attachment_id
                 WHERE f.page_id IN inside AND a.trashed_at IS NULL),
            (SELECT count(*) FROM inside),
            (SELECT count(*) FROM messages m JOIN rooms r ON r.id=m.room_id WHERE m.trashed_at IS NULL AND {projects}),
            (SELECT count(*) FROM milestones WHERE trashed_at IS NULL AND {projects}),
            (SELECT count(*) FROM updates WHERE state='out' AND {projects})"
    );
    let mut stmt = conn.prepare_cached(&sql)?;
    stmt.raw_bind_parameter(1, id)?;
    if stmt.parameter_count() == 2 {
        let stay: Vec<_> = holds
            .project_leads
            .iter()
            .map(|(project, _)| project)
            .collect();
        stmt.raw_bind_parameter(2, serde_json::to_string(&stay)?)?;
    }
    if let Some(row) = stmt.raw_query().next()? {
        holds.canvases = row.get(0)?;
        holds.notes = row.get(1)?;
        holds.files += row.get::<_, u32>(2)?;
        holds.pages = row.get(3)?;
        holds.messages = row.get(4)?;
        holds.milestones = row.get(5)?;
        holds.updates = row.get(6)?;
    }
    Ok(())
}

/// The decisions from questions on the issues that go along, apart from those that go along
/// themselves.
fn decisions_that_stay(
    conn: &Connection,
    kind: TrashKind,
    id: i64,
) -> Result<Vec<DecisionStays>, CoreError> {
    let facts = match kind {
        TrashKind::Project => "brain.project_id IS ?1".to_owned(),
        TrashKind::Team => {
            let passes_on: Vec<String> = crate::trash::next_leads(conn, id, Lead::Trash)?
                .iter()
                .map(|(project, _, _)| project.to_string())
                .collect();
            format!(
                "(brain.project_id IS NULL AND brain.team_id IS ?1
                  OR projects.team_id IS ?1 AND brain.project_id NOT IN ({}))",
                passes_on.join(",")
            )
        }
        _ => "0".to_owned(),
    };
    let Some(issues) = along(kind, false) else {
        return Ok(Vec::new());
    };
    let mut statement = conn.prepare(&format!(
        "SELECT brain.id FROM brain LEFT JOIN projects ON projects.id = brain.project_id
         WHERE brain.trashed_at IS NULL AND NOT ({facts}) AND brain.id IN
             (SELECT decision_id FROM asks JOIN issues i ON i.id = issue_id WHERE {issues})
         ORDER BY brain.id"
    ))?;
    let ids = statement
        .query_map([id], |r| r.get(0))?
        .collect::<Result<Vec<i64>, _>>()?;
    let mut stay = Vec::new();
    for id in ids {
        let one = Binned::numbered(conn, TrashKind::Fact, id)?;
        let text = title(conn, &one)?;
        stay.push(DecisionStays { id, text });
    }
    Ok(stay)
}

/// The issue with the question whose answer made this decision.
fn answered_on(conn: &Connection, decision: i64) -> Result<Option<String>, CoreError> {
    let sql = "SELECT issue_id FROM asks JOIN issues ON issues.id = issue_id
               WHERE decision_id = ?1 AND emptied_at IS NULL";
    let issue = conn.query_row(sql, [decision], |r| r.get(0)).optional()?;
    issue.map(|issue| issue_name(conn, issue)).transpose()
}

/// The agents that would have no team left to work in, by name.
fn can_work_nowhere(conn: &Connection, team: i64) -> Result<Vec<String>, CoreError> {
    let prefix = team_prefix(conn, team)?;
    let mut statement = conn.prepare(
        "SELECT crew.id, crew.name FROM crew JOIN crew_teams ON crew_id = crew.id
         WHERE team_id = ?1 AND trashed_at IS NULL ORDER BY name_key",
    )?;
    let limited: Vec<(i64, String)> = statement
        .query_map([team], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?;
    let mut nowhere = Vec::new();
    for (id, name) in limited {
        if teams(conn, id, false)? == [prefix.as_str()] {
            nowhere.push(name);
        }
    }
    Ok(nowhere)
}
