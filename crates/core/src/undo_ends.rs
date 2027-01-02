//! What came about since a change, and what taking that change back would end: a claim, and that
//! an issue is stuck. Or what would go along: what is in a project or a team by now that is to
//! go into the trash again.
//!
//! None of it is a field that has another value now, so what takes something back doesn't
//! notice by itself. An edit, for example, only finds a status that fits what it was.

use rusqlite::{Connection, OptionalExtension, ToSql};
use serde_json::{Value, json};

use crate::edit_events::name_of;
use crate::search::{cut, one_line};
use crate::stuck::{Stuck, stuck_now};
use crate::things::begin;
use crate::trash::Binned;
use crate::views::shown;
use crate::{Actor, ChangedSince, CoreError, Field, TrashKind, given_back};

/// How much of a line, a proof or a name a question shows.
const SHOWN: usize = 120;

/// What a sentence calls a claim. It has no field.
pub(crate) const CLAIM: &str = "claim";

/// The marks of the issues that a step is about, from before anything of it goes back.
pub(crate) struct Marks(Vec<(i64, Stuck)>);

impl Marks {
    /// Without those that the step has put there itself. Taking them away is what is asked for.
    pub(crate) fn of(conn: &Connection, step: &[i64]) -> Result<Marks, CoreError> {
        let step = json!(step).to_string();
        let mut statement = conn.prepare(
            "SELECT DISTINCT issue_id FROM events
             WHERE id IN (SELECT value FROM json_each(?1)) AND issue_id IS NOT NULL",
        )?;
        let issues = statement
            .query_map([&step], |r| r.get(0))?
            .collect::<Result<Vec<i64>, _>>()?;
        let mut its_own = conn.prepare(
            "SELECT after -> 'fields' -> ?3 FROM events
             WHERE id IN (SELECT value FROM json_each(?1)) AND issue_id = ?2
               AND after -> 'fields' ->> ?3 IS NOT NULL",
        )?;
        let mut marks = Vec::new();
        for issue in issues {
            let Some(stuck) = stuck_now(conn, issue)? else {
                continue;
            };
            let name = name_of(Field::NotStuck);
            let own = its_own
                .query_map((&step, issue, name), |r| r.get::<_, String>(0))?
                .collect::<Result<Vec<_>, _>>()?;
            let is_it =
                |own: &String| serde_json::from_str(own).is_ok_and(|own: Stuck| own == stuck);
            if !own.iter().any(is_it) {
                marks.push((issue, stuck));
            }
        }
        Ok(Marks(marks))
    }

    /// Those that are gone now, each with all that was known of it.
    pub(crate) fn gone(
        self,
        conn: &Connection,
        called: impl Fn(i64) -> Result<String, CoreError>,
    ) -> Result<Vec<(ChangedSince, Value)>, CoreError> {
        let mut gone = Vec::new();
        for (issue, stuck) in self.0 {
            if stuck_now(conn, issue)?.is_some() {
                continue;
            }
            let what = called(issue)?;
            let all = json!([issue, stuck.reason, stuck.by]);
            let one = ChangedSince {
                also: Some(format!("{what} is stuck by now, and wouldn't be any more.")),
                what,
                field: Some(Field::NotStuck),
                called: Field::NotStuck.called().into(),
                now: Some(given_back(&stuck.reason)),
                back: None,
                by: Some(shown(conn, stuck.by)?),
                at: Some(stuck.at),
            };
            gone.push((one, all));
        }
        Ok(gone)
    }
}

/// A claim that has just ended.
pub(crate) struct Ended {
    pub claim: i64,
    pub issue: i64,
    pub crew: i64,
    pub said: ChangedSince,
}

/// The claims that ended after this event.
pub(crate) fn claims_over(
    conn: &Connection,
    after: i64,
    called: impl Fn(i64) -> Result<String, CoreError>,
) -> Result<Vec<Ended>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT claims.issue_id, claims.crew_id, claims.kind = 'check', claims.started_at,
             claims.id
         FROM events JOIN claims ON claims.id = before ->> 'claim'
         WHERE events.id > ?1 AND events.kind = 'claim.end' ORDER BY events.id",
    )?;
    let mut rows = statement.query([after])?;
    let mut over = Vec::new();
    while let Some(row) = rows.next()? {
        let (issue, crew, checks): (i64, i64, bool) = (row.get(0)?, row.get(1)?, row.get(2)?);
        let name = shown(conn, Actor::Crew(crew).author()?)?;
        let what = called(issue)?;
        let (does, now) = match checks {
            true => ("checks", format!("{name}, to check it")),
            false => ("works on", name.clone()),
        };
        over.push(Ended {
            claim: row.get(4)?,
            issue,
            crew,
            said: ChangedSince {
                also: Some(format!("{name} {does} {what} by now, and that would end.")),
                what,
                field: None,
                called: CLAIM.into(),
                now: Some(now),
                back: None,
                by: Some(name),
                at: Some(row.get(3)?),
            },
        });
    }
    Ok(over)
}

/// How many proofs a question names.
const PROOFS: usize = 5;

/// The proofs and ticks that wouldn't be there any more if the lines went back from what is there `now`,
/// as a sentence. Nobody would see that otherwise: the question has only the words of the
/// lines. Both sides are as an edit takes them.
pub(crate) fn proofs_that_go(
    conn: &Connection,
    now: &Value,
    back: &Value,
) -> Result<Option<String>, CoreError> {
    let lines = |side: &Value| side.as_array().cloned().unwrap_or_default();
    let stays = |line: &Value| {
        let same = |other: &Value| other["id"] == line["id"] && other["met"] == line["met"];
        lines(back).iter().any(same)
    };
    let mut going = lines(now);
    going.retain(|line| !line["met"].is_null() && !stays(line));
    let tick = |line: &Value| line["met"]["proof"].is_null() && line["met"]["attachment"].is_null();
    let short = |text: &str| cut(&one_line(text), SHOWN);
    let mut said = Vec::new();
    for line in going.iter().take(PROOFS) {
        let met = &line["met"];
        let who = match met["by"].as_str() {
            Some(by) => shown(conn, by.into())?,
            None => "somebody".into(),
        };
        let text = short(line["text"].as_str().unwrap_or_default());
        if tick(line) {
            said.push(format!("\"{text}\" was ticked by {who}"));
            continue;
        }
        let words = met["proof"]
            .as_str()
            .map(|words| format!("\"{}\"", short(words)));
        let file = met["attachment"]
            .as_i64()
            .map(|file| {
                conn.query_row(
                    "SELECT name, trashed_at IS NOT NULL, emptied_at IS NOT NULL
                     FROM attachments WHERE id = ?1",
                    [file],
                    |r| {
                        Ok((
                            r.get::<_, String>(0)?,
                            r.get::<_, bool>(1)?,
                            r.get::<_, bool>(2)?,
                        ))
                    },
                )
                .optional()
            })
            .transpose()?
            .flatten()
            .map(|(name, trashed, emptied)| {
                let version = &met["version"];
                if emptied {
                    format!("version {version} of a file that was permanently removed")
                } else if trashed {
                    format!("version {version} of a file that is in Trash")
                } else {
                    format!("version {version} of the file \"{}\"", short(&name))
                }
            });
        let what: Vec<String> = words.into_iter().chain(file).collect();
        said.push(format!(
            "\"{text}\" was proven by {who} with {}",
            what.join(" and ")
        ));
    }
    let (Some(first), more) = (said.first(), going.len().saturating_sub(said.len())) else {
        return Ok(None);
    };
    let what = if going.iter().any(tick) {
        "These ticks and any proof would go"
    } else {
        "These proofs would go"
    };
    Ok(Some(match (going.len(), more) {
        (1, _) if tick(&going[0]) => format!("This tick would go: {first}."),
        (1, _) => format!("This proof would go: {first}."),
        (_, 0) => format!("{what}: {}.", said.join("; ")),
        _ => format!("{what}: {}; and {more} more.", said.join("; ")),
    }))
}

/// Whether that is a claim that ended.
pub(crate) fn is_a_claim(one: &ChangedSince) -> bool {
    one.field.is_none() && one.called == CLAIM
}

/// What came into a project, team or canvas since this step. `None` if nothing did.
/// It would go into the trash with it, and whoever takes that back can't know. Also gives back
/// a sentence for afterwards.
pub(crate) fn came_in_since(
    conn: &Connection,
    one: &Binned,
    step: &[i64],
) -> Result<Option<(ChangedSince, String)>, CoreError> {
    if one.kind == TrashKind::Canvas {
        // The first picture belongs to the creation step. Count later work so another
        // change while the question is open asks again.
        let count: i64 = conn.query_row(
            "SELECT count(*) FROM events WHERE id > ?1 AND kind IN
                 ('canvas.change','canvas.link','canvas.issue','canvas.pick','canvas.title',
                  'note.add','note.answer','note.settle','note.state','note.issue','canvas.filed')
             AND after ->> 'canvas' = ?2",
            (step.iter().max(), one.id),
            |row| row.get(0),
        )?;
        if count == 0 {
            return Ok(None);
        }
        let changes = if count == 1 { "change" } else { "changes" };
        let since = ChangedSince {
            what: one.name.clone(),
            field: None,
            called: "contents".into(),
            now: None,
            back: None,
            by: None,
            at: None,
            also: Some(format!(
                "Undo will move this canvas and {count} later {changes} to Trash."
            )),
        };
        return Ok(Some((
            since,
            format!(" It includes {count} later {changes}."),
        )));
    }
    let new = "WITH since AS (SELECT * FROM events
                   WHERE id > (SELECT max(value) FROM json_each(:step)))";
    // The first thing that happened to something says whether it was there: one that went into
    // the trash was, and one that came back from there, or that is new, wasn't.
    let new_ones = |which: &str, name: &str, added: &str| {
        // An edit of an existing template, field or view adds nothing. A view can change scope.
        let created = match added {
            "template.save" => " AND (kind!='template.save' OR before ->> 'value' IS NULL)",
            "milestone.save" => " AND (kind!='milestone.save' OR before ->> 'value' IS NULL)",
            "automation.save" => " AND (kind!='automation.save' OR before ->> 'value' IS NULL)",
            "own_field.save" => " AND (kind!='own_field.save' OR before ->> 'saved' IS NULL)",
            "view.save" => " AND (kind!='view.save' OR before ->> '$.saved.team' IS NOT after ->> '$.saved.team'
                         OR before ->> '$.saved.project' IS NOT after ->> '$.saved.project')",
            _ => "",
        };
        format!(
            "SELECT it FROM
                 (SELECT {which} AS it, kind, min(id) FROM since
                  WHERE kind IN ('{added}', '{name}.trash', '{name}.put_back'){created}
                  GROUP BY 1)
             WHERE kind != '{name}.trash'"
        )
    };
    let issues = match one.kind {
        // Those that came back with it are in the step.
        TrashKind::Project => "SELECT id FROM issues
             WHERE project_id = :it AND trashed_at IS NULL AND id NOT IN
                 (SELECT issue_id FROM events
                  WHERE id IN (SELECT value FROM json_each(:step)) AND issue_id IS NOT NULL)"
            .into(),
        TrashKind::Team => format!(
            "SELECT id FROM issues WHERE team_id = :it AND trashed_at IS NULL AND (id IN ({})
                 OR id IN (SELECT issue_id FROM
                     (SELECT issue_id, before ->> 'team' AS team, min(id) FROM since
                      WHERE kind = 'issue.team' GROUP BY 1)
                     WHERE team != :it))",
            new_ones("issue_id", "issue", "issue.create")
        ),
        _ => return Ok(None),
    };
    let of_the_team = one.kind == TrashKind::Team;
    let stay = if of_the_team {
        crate::trash::next_leads(conn, one.id, crate::trash::Lead::Trash)?
            .into_iter()
            .map(|(id, _, _)| id)
            .collect::<Vec<_>>()
    } else {
        Vec::new()
    };
    let stay = json!(stay).to_string();
    let projects = "SELECT id FROM projects WHERE trashed_at IS NULL
        AND iif(:is_team, team_id=:it AND id NOT IN (SELECT value FROM json_each(:stay)), id=:it)";
    let on_issue = "issue_id IN (SELECT id FROM issues WHERE trashed_at IS NULL
        AND iif(:is_team,team_id=:it,project_id=:it))";
    let on_canvas = format!("project_id IN ({projects}) OR {on_issue}");
    let on_note = format!(
        "(pin_kind='canvas' AND pin_ref IN (SELECT id FROM canvases WHERE trashed_at IS NULL AND ({on_canvas})))
         OR (pin_kind='page' AND pin_ref IN (SELECT id FROM pages WHERE trashed_at IS NULL AND project_id IN ({projects})))
         OR (pin_kind='lines' AND {on_issue})"
    );
    let added = |kind, event, within: &str| {
        let name = crate::trash::in_events(kind);
        let table = crate::trash::table(kind);
        // A fact that went into Trash has its number only on the before side.
        let ids = new_ones(
            &format!("coalesce(after ->> '{name}', before ->> '{name}')"),
            name,
            event,
        );
        (
            kind,
            format!(
                "SELECT id FROM {table} WHERE trashed_at IS NULL AND ({within}) AND id IN ({ids})"
            ),
        )
    };
    let team = ":is_team AND team_id=:it";
    let step = json!(step).to_string();
    let mut came = Vec::new();
    for (kind, sql) in [
        (TrashKind::Issue, issues),
        added(
            TrashKind::Page,
            "page.new",
            &format!("project_id IN ({projects})"),
        ),
        added(TrashKind::Canvas, "canvas.new", &on_canvas),
        added(TrashKind::Note, "note.add", &on_note),
        added(
            TrashKind::Message,
            "room.say",
            &format!("room_id IN (SELECT id FROM rooms WHERE project_id IN ({projects}))"),
        ),
        added(
            TrashKind::View,
            "view.save",
            &format!("project_id IN ({projects}) OR (project_id IS NULL AND {team})"),
        ),
        added(TrashKind::Template, "template.save", team),
        added(TrashKind::Automation, "automation.save", team),
        added(
            TrashKind::Milestone,
            "milestone.save",
            &format!("project_id IN ({projects})"),
        ),
        added(
            TrashKind::DocsFolder,
            "docs_folder.add",
            &format!("project_id IN ({projects})"),
        ),
        added(TrashKind::OwnField, "own_field.save", team),
        added(TrashKind::Comment, "comment.add", on_issue),
        added(TrashKind::Link, "link.add", on_issue),
        added(
            TrashKind::File,
            "attachment.add",
            &format!(
                "{on_issue} OR id IN ({})",
                crate::pages::files_only_in(projects)
            ),
        ),
        added(TrashKind::Project, "project.add", team),
        added(TrashKind::Label, "label.create", team),
        added(
            TrashKind::Fact,
            "brain.add",
            &format!("project_id IN ({projects}) OR (project_id IS NULL AND {team})"),
        ),
    ] {
        let mut statement = conn.prepare(&format!("{new} {sql} ORDER BY 1"))?;
        let values: [(&str, &dyn ToSql); 4] = [
            (":step", &step),
            (":stay", &stay),
            (":it", &one.id),
            (":is_team", &of_the_team),
        ];
        // Not each of them asks for whether it is a team.
        for (name, value) in values {
            if let Some(at) = statement.parameter_index(name)? {
                statement.raw_bind_parameter(at, value)?;
            }
        }
        let mut rows = statement.raw_query();
        while let Some(row) = rows.next()? {
            came.push(Binned::numbered(conn, kind, row.get(0)?)?.name);
        }
    }
    // Updates and replies have no line of their own in Trash.
    let mut others = conn.prepare(&format!(
        "{new}
         SELECT iif(state='out','update number ','draft update number ') || id
         FROM updates WHERE trashed_at IS NULL AND project_id IN ({projects})
           AND id IN (SELECT after ->> 'update' FROM since
               WHERE kind IN ('update.publish','update.draft','update.edit'))
         UNION ALL
         SELECT 'reply number ' || id || ' on note number ' || note_id FROM note_replies
         WHERE trashed_at IS NULL AND note_id IN
           (SELECT id FROM notes WHERE trashed_at IS NULL AND ({on_note}))
           AND id IN (SELECT after ->> 'reply' FROM since WHERE kind='note.answer')
         ORDER BY 1"
    ))?;
    let values = rusqlite::named_params! { ":step": step, ":stay": stay, ":it": one.id, ":is_team": of_the_team };
    for name in others.query_map(values, |r| r.get::<_, String>(0))? {
        came.push(name?);
    }
    if came.is_empty() {
        return Ok(None);
    }
    let which = came.join(", ");
    let (things, they) = match came.len() {
        1 => ("thing", "it"),
        _ => ("things", "they"),
    };
    let also = format!(
        "{} has {} more {things} by now, and {they} would go with it: {which}.",
        begin(&one.name),
        came.len()
    );
    let after = format!(" With it went what came in since: {which}.");
    let since = ChangedSince {
        what: one.name.clone(),
        field: None,
        called: "contents".into(),
        now: Some(which),
        back: None,
        // Nobody has changed the thing itself.
        by: None,
        at: None,
        also: Some(also),
    };
    Ok(Some((since, after)))
}
