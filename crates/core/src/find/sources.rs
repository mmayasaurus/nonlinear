//! Take the texts a reader may see at one moment. No count for ranking comes
//! from the shared index: the index also knows what is hidden and in Trash.

use std::collections::{HashMap, hash_map::Entry};
use std::io::Read;

use nonlinear_wire::{Checked, Hit, MAX_TEXT, Ms};
use rusqlite::{Connection, OptionalExtension, params};

use super::Kind;
use crate::views::{VISIBLE_TEAMS, shown, writings};
use crate::{Actor, CoreError, Ctx, Store, pages, search};

pub(crate) struct Source {
    pub hit: Hit,
    pub kind: Kind,
    pub id: i64,
    pub version: i64,
    pub name: String,
    pub body: String,
    pub checked: Option<Checked>,
}

impl Source {
    fn new(hit: Hit, kind: Kind, id: i64, name: String, body: String) -> Self {
        Self {
            version: hit.at,
            hit,
            kind,
            id,
            name,
            body,
            checked: None,
        }
    }
}

fn hit(
    kind: &str,
    id: String,
    title: String,
    by: String,
    at: Ms,
    project: Option<i64>,
    outside: bool,
) -> Hit {
    Hit {
        by_person: by.starts_with("person:"),
        kind: kind.into(),
        id,
        title,
        snippet: String::new(),
        outside,
        authors: vec![by.clone()],
        by,
        reported: false,
        at,
        place: kind.into(),
        project,
        comment: None,
        file: None,
        versions: None,
    }
}

pub(crate) fn page_sources(
    conn: &Connection,
    ctx: &Ctx,
    now: Ms,
) -> Result<Vec<Source>, CoreError> {
    let mut pages = Vec::new();
    pages::visit(conn, ctx, now, |line, version, text, outside| {
        let hit = hit(
            "page",
            line.id.to_string(),
            line.name.clone(),
            line.writer,
            line.at,
            line.project,
            outside,
        );
        pages.push(Source {
            hit,
            kind: Kind::Page,
            id: line.id,
            version,
            name: line.name,
            body: text.to_owned(),
            checked: Some(line.checked),
        });
        Ok(())
    })?;
    Ok(pages)
}

pub(super) fn sources(store: &Store, ctx: &Ctx, private: bool) -> Result<Vec<Source>, CoreError> {
    let (mut all, files) = store.read(|conn| {
        crate::crew::still_here(conn, ctx.actor)?;
        let crew = match ctx.actor {
            Actor::Crew(id) => Some(id),
            _ => None,
        };
        let teams = matches!(ctx.actor, Actor::Owner | Actor::Crew(_));
        let mut all = page_sources(conn, ctx, store.now())?;
        let pages = all.len();
        if teams {
            issues(conn, crew, &mut all)?;
            code_notes(conn, ctx.actor, &mut all)?;
        }
        let files = attachments(conn, &mut all)?;
        facts(conn, teams, crew, &mut all)?;
        // Docs already gives back the names as they are shown. The remaining
        // tables keep the author's stable number, just as in the old search.
        let mut names = HashMap::new();
        for source in &mut all[pages..] {
            let h = &mut source.hit;
            for by in std::iter::once(&mut h.by).chain(&mut h.authors) {
                if by.starts_with("crew:") || by.starts_with("person:") {
                    match names.entry(by.clone()) {
                        Entry::Occupied(name) => by.clone_from(name.get()),
                        Entry::Vacant(name) => {
                            *by = shown(conn, std::mem::take(by))?;
                            name.insert(by.clone());
                        }
                    }
                }
            }
        }
        if private && ctx.actor == Actor::Owner {
            chats(conn, &mut all)?;
        }
        Ok((all, files))
    })?;

    // blob_for can itself need a reader. Never call it inside Store::read.
    for (index, sha) in files {
        let source = &mut all[index];
        if let Some(text) = attached_text(store, ctx.actor, &source.hit.snippet, &sha) {
            source.body = text;
        }
    }
    Ok(all)
}

fn issues(conn: &Connection, crew: Option<i64>, all: &mut Vec<Source>) -> Result<(), CoreError> {
    // The shared index keeps the current lines of Done means and any custom
    // fields together. The title and body come straight from the issue.
    let visible = format!(
        "JOIN teams t ON t.id=i.team_id
         WHERE i.trashed_at IS NULL AND t.trashed_at IS NULL AND {VISIBLE_TEAMS}"
    );
    let mut q = conn.prepare(&format!(
        "SELECT i.id,t.prefix || '-' || i.number,i.title,i.created_by,i.updated_at,
                i.project_id,i.outside,i.description,s.lines
         FROM search s JOIN issues i ON i.id=s.ref {visible} AND s.kind='issue' ORDER BY i.id"
    ))?;
    let mut rows = q.query(params![None::<i64>, crew])?;
    while let Some(r) = rows.next()? {
        let mut h = hit(
            "issue",
            r.get(1)?,
            r.get(2)?,
            r.get(3)?,
            r.get(4)?,
            r.get(5)?,
            r.get(6)?,
        );
        let mut body: String = r.get(7)?;
        let lines: String = r.get(8)?;
        if !lines.is_empty() {
            if !body.is_empty() {
                body.push_str("\n\n");
            }
            body.push_str(&lines);
        }
        h.place = "description".into();
        let title = h.title.clone();
        all.push(Source::new(h, Kind::Issue, r.get(0)?, title, body));
    }
    let mut q = conn.prepare(&format!(
        "SELECT c.id,t.prefix || '-' || i.number,i.title,c.author,c.at,i.project_id,
                i.outside OR c.outside,c.kind,c.body
         FROM comments c JOIN issues i ON i.id=c.issue_id {visible}
           AND c.trashed_at IS NULL ORDER BY c.id"
    ))?;
    let mut rows = q.query(params![None::<i64>, crew])?;
    while let Some(r) = rows.next()? {
        let mut h = hit(
            "comment",
            r.get(1)?,
            r.get(2)?,
            r.get(3)?,
            r.get(4)?,
            r.get(5)?,
            r.get(6)?,
        );
        let id = r.get(0)?;
        h.comment = Some(id);
        h.place = r.get(7)?;
        all.push(Source::new(h, Kind::Comment, id, String::new(), r.get(8)?));
    }
    Ok(())
}

fn facts(
    conn: &Connection,
    teams: bool,
    crew: Option<i64>,
    all: &mut Vec<Source>,
) -> Result<(), CoreError> {
    // For a shared project the project itself decides, as for its pages.
    let mut q = conn.prepare(&format!(
        "SELECT i.id,i.kind,i.text,i.author,i.at,i.project_id,i.outside,i.source
         FROM brain i LEFT JOIN teams t ON t.id=i.team_id
         WHERE i.trashed_at IS NULL AND t.trashed_at IS NULL AND
             (i.project_id IS NULL AND (i.team_id IS NULL OR (?1 AND {VISIBLE_TEAMS}))
              OR (?1 AND i.project_id IN ({}))) ORDER BY i.id",
        pages::allowed_projects()
    ))?;
    let mut rows = q.query(params![teams, crew])?;
    while let Some(r) = rows.next()? {
        let id: i64 = r.get(0)?;
        let kind: String = r.get(1)?;
        let text: String = r.get(2)?;
        let mut h = hit(
            &kind,
            id.to_string(),
            search::title_of(&text),
            r.get(3)?,
            r.get(4)?,
            r.get(5)?,
            r.get(6)?,
        );
        h.place = "fact".into();
        let kind = if kind == "decision" {
            h.reported = h.by != "owner";
            Kind::Decision
        } else {
            Kind::Fact
        };
        let body = search::fact_body(&text, r.get::<_, Option<String>>(7)?.as_deref());
        all.push(Source::new(h, kind, id, String::new(), body));
    }
    Ok(())
}

fn code_notes(conn: &Connection, actor: Actor, all: &mut Vec<Source>) -> Result<(), CoreError> {
    let mut q = conn.prepare(
        "SELECT n.id,i.title,n.author,n.at,i.project_id,i.outside,n.body,n.pin ->> '$.lines.path'
         FROM notes n JOIN issues i ON i.id=n.pin_ref
         WHERE n.pin_kind='lines' AND n.trashed_at IS NULL ORDER BY n.id",
    )?;
    let mut rows = q.query([])?;
    while let Some(r) = rows.next()? {
        let id = r.get(0)?;
        let issue = match crate::notes::place_of(conn, actor, id) {
            Ok(crate::notes::Place::Code(issue)) => issue,
            Ok(_) | Err(CoreError::NotFound(_)) => continue,
            Err(error) => return Err(error),
        };
        let h = hit(
            "code_note",
            issue.name,
            r.get(1)?,
            r.get(2)?,
            r.get(3)?,
            r.get(4)?,
            r.get(5)?,
        );
        let mut source = Source::new(h, Kind::CodeNote, id, r.get(7)?, r.get(6)?);
        let mut replies = conn.prepare_cached(
            "SELECT id,author,body FROM note_replies WHERE note_id=?1 AND trashed_at IS NULL ORDER BY id",
        )?;
        let mut answers = replies.query([id])?;
        while let Some(answer) = answers.next()? {
            let by: String = answer.get(1)?;
            if !source.hit.authors.contains(&by) {
                source.hit.authors.push(by);
            }
            source.version = answer.get(0)?;
            source.body.push_str("\n\n");
            source.body.push_str(&answer.get::<_, String>(2)?);
        }
        all.push(source);
    }
    Ok(())
}

/// A file may belong to several pages. Choose the first visible one, in the
/// same order as pages::readable_with. No private parent supplies a name.
fn attachments(
    conn: &Connection,
    all: &mut Vec<Source>,
) -> Result<Vec<(usize, String)>, CoreError> {
    let parents: HashMap<_, _> = all
        .iter()
        .enumerate()
        .filter(|(_, source)| matches!(source.kind, Kind::Issue | Kind::Page))
        .map(|(i, source)| ((source.kind, source.id), i))
        .collect();
    let mut q = conn.prepare(
        "SELECT a.id,a.issue_id,p.page_id,a.name,a.outside,v.version,v.author,v.at,v.sha,v.size,
                (SELECT author FROM attachment_versions WHERE attachment_id=a.id AND version=1)
         FROM attachments a JOIN attachment_versions v ON v.attachment_id=a.id
         LEFT JOIN page_files p ON p.attachment_id=a.id
         WHERE a.trashed_at IS NULL AND v.version=(
             SELECT max(version) FROM attachment_versions WHERE attachment_id=a.id)
         ORDER BY a.id,p.page_id",
    )?;
    let mut rows = q.query([])?;
    let mut files = Vec::new();
    let mut previous = None;
    while let Some(r) = rows.next()? {
        let id = r.get(0)?;
        if previous == Some(id) {
            continue;
        }
        let key = match (r.get(1)?, r.get(2)?) {
            (Some(issue), _) => (Kind::Issue, issue),
            (None, Some(page)) => (Kind::Page, page),
            _ => continue,
        };
        let Some(&index) = parents.get(&key) else {
            continue;
        };
        previous = Some(id);
        let parent = &all[index].hit;
        let mut h = hit(
            search::FILE,
            parent.id.clone(),
            parent.title.clone(),
            r.get(6)?,
            r.get(7)?,
            parent.project,
            parent.outside || r.get(4)?,
        );
        if key.0 == Kind::Page {
            h.place = "page_file".into();
        }
        h.file = Some(id);
        h.versions = Some(r.get(5)?);
        h.snippet = r.get(3)?;
        h.authors = vec![r.get(10)?];
        let mut name = h.snippet.clone();
        let aliases = search::written_as_one(&name);
        if !aliases.is_empty() {
            name.push(' ');
            name.push_str(&aliases);
        }
        if (r.get::<_, i64>(9)? <= MAX_TEXT as i64 || pdf(&h.snippet))
            && !crate::code::holds_passwords(&h.snippet, &[])
        {
            files.push((all.len(), r.get(8)?));
        }
        let mut source = Source::new(h, Kind::File, id, name, String::new());
        source.version = r.get(5)?;
        all.push(source);
    }
    Ok(files)
}

fn pdf(name: &str) -> bool {
    name.rsplit_once('.')
        .is_some_and(|(_, extension)| extension.eq_ignore_ascii_case("pdf"))
}

/// The name stays searchable if the newest bytes are unavailable or not text.
fn attached_text(store: &Store, actor: Actor, name: &str, sha: &str) -> Option<String> {
    let blob = store.blob_for(actor, sha, false).ok()?;
    let file = std::fs::File::open(blob.path).ok()?;
    if pdf(name) {
        return store.pdfs.read(sha, file);
    }
    let mut bytes = Vec::new();
    file.take(MAX_TEXT as u64 + 1)
        .read_to_end(&mut bytes)
        .ok()?;
    if bytes.len() > MAX_TEXT || bytes.contains(&0) || crate::code::holds_passwords(name, &bytes) {
        return None;
    }
    String::from_utf8(bytes).ok()
}

/// The same messages as chat search: the owner's words and answers after
/// they finish. A chat with a name but no messages has no message number.
fn chats(conn: &Connection, all: &mut Vec<Source>) -> Result<(), CoreError> {
    let mut q = conn.prepare(
        "SELECT c.id,c.name,s.id,coalesce(s.model,s.said_by,'owner'),coalesce(s.at,c.used_at),
                coalesce(s.words,''),c.named
         FROM chats c LEFT JOIN chat_said s ON s.chat_id=c.id AND s.said_by<>'note'
              AND s.state<>'coming' AND s.words<>''
         WHERE c.trashed_at IS NULL AND c.emptied_at IS NULL ORDER BY c.id,s.id",
    )?;
    let mut rows = q.query([])?;
    let mut previous = None;
    while let Some(r) = rows.next()? {
        let chat: i64 = r.get(0)?;
        let message = r.get::<_, Option<i64>>(2)?;
        let h = hit(
            "chat",
            chat.to_string(),
            r.get(1)?,
            r.get(3)?,
            r.get(4)?,
            None,
            false,
        );
        // A name made from the first message is already in its body.
        let name = if previous != Some(chat) && (message.is_none() || r.get(6)?) {
            h.title.clone()
        } else {
            String::new()
        };
        previous = Some(chat);
        all.push(Source::new(
            h,
            Kind::Chat,
            message.unwrap_or(-chat),
            name,
            r.get(5)?,
        ));
    }
    Ok(())
}

/// Looking up the writers of individual lines can involve the history of a
/// whole issue. Only do that for excerpts that will actually be shown.
pub(super) fn authors(
    conn: &Connection,
    source: &Source,
    hit: &mut Hit,
    typed: &[String],
) -> Result<(), CoreError> {
    match source.kind {
        Kind::File => {
            // The first writer supplied the name, the last one the current text.
            if hit.snippet != source.hit.snippet && !hit.authors.contains(&hit.by) {
                hit.authors.push(hit.by.clone());
            }
            return Ok(());
        }
        Kind::Issue => {
            let parts = writings(conn, source.id)?;
            if hit.place == "description" && parts.len() > 1 {
                // A short excerpt can contain both the description and the
                // lines below it. Count where the words actually occurred.
                let asked = search::words(&crate::code::folded(&typed.join(" ")));
                let count = |text: &str| {
                    search::words(&crate::code::folded(text))
                        .iter()
                        .filter(|word| asked.contains(word))
                        .count()
                };
                let lines = parts[1..]
                    .iter()
                    .map(|(text, _)| count(text))
                    .sum::<usize>();
                if lines > count(&parts[0].0) {
                    hit.place = "done_means".into();
                }
            }
            hit.authors = search::authors_of(parts, hit);
        }
        Kind::Decision => {
            search::decision_excerpt(conn, source.id, hit, typed, Some(&source.body))?;
        }
        Kind::Page => {
            let json: Option<String> = conn
                .prepare_cached(
                    "SELECT writers FROM page_versions WHERE page_id=?1 AND version=?2",
                )?
                .query_row(params![source.id, source.version], |r| r.get(0))
                .optional()?;
            let Some(json) = json else { return Ok(()) };
            let writers: Vec<String> = serde_json::from_str(&json)?;
            if let Some(by) = writers.first()
                && writers.iter().all(|writer| writer == by)
            {
                hit.authors = vec![shown(conn, by.clone())?];
                return Ok(());
            }
            // As in pages::compare, blank lines have no writer of their own.
            let parts = pages::pieces(&source.body)
                .into_iter()
                .filter(|part| part.kind != pages::PieceKind::Gap)
                .zip(writers)
                .map(|(part, by)| (source.body[part.from..part.to].to_owned(), by))
                .collect();
            hit.authors = search::authors_of(parts, hit);
        }
        _ => return Ok(()),
    }
    for by in &mut hit.authors {
        if *by != hit.by {
            *by = shown(conn, std::mem::take(by))?;
        }
    }
    Ok(())
}
