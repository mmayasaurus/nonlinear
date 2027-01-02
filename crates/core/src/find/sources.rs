//! Take the texts a reader may see at one moment. No count for ranking comes
//! from the shared index: the index also knows what is hidden and in Trash.

use super::cache::FileKey;
use std::collections::{HashMap, hash_map::Entry};
use std::io::Read;
use std::sync::atomic::{AtomicBool, Ordering};

use nonlinear_wire::{Checked, Hit, MAX_TEXT, Ms};
use rusqlite::{Connection, params};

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
    writers: String,
    pub file_hash: Option<String>,
    pub pdf_breaks: Option<Vec<usize>>,
    pub reading_pdf: bool,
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
            file_hash: None,
            pdf_breaks: None,
            reading_pdf: false,
            writers: String::new(),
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
    pages::visit(
        conn,
        ctx,
        now,
        |line, version, text, outside, person, writers, _| {
            let mut hit = hit(
                "page",
                line.id.to_string(),
                line.name.clone(),
                line.writer,
                line.at,
                line.project,
                outside,
            );
            hit.by_person = person;
            pages.push(Source {
                file_hash: None,
                pdf_breaks: None,
                reading_pdf: false,
                writers: writers.into(),
                hit,
                kind: Kind::Page,
                id: line.id,
                version,
                name: line.name,
                body: text.to_owned(),
                checked: Some(line.checked),
            });
            Ok(())
        },
    )?;
    Ok(pages)
}

pub(super) fn sources(
    store: &Store,
    ctx: &Ctx,
    private: bool,
    stop: &AtomicBool,
) -> Result<Vec<Source>, CoreError> {
    let texts = store.pdfs.snapshot();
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
        }
        notes(conn, crew, teams, &mut all)?;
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
    if ctx.actor == Actor::Owner {
        texts.retain(&files);
    }
    for (index, key) in files {
        if stop.load(Ordering::Acquire) {
            return Err(CoreError::Stopping);
        }
        let source = &mut all[index];
        let (text, pending) = texts.read(store, &key, pdf(&key.name), || {
            attached_text(store, ctx.actor, &key)
        });
        source.reading_pdf = pending;
        if let Some(text) = text {
            if pdf(&key.name) {
                source.pdf_breaks = Some(text.match_indices('\x0c').map(|(i, _)| i).collect());
            }
            source.body = text;
            source.file_hash = Some(key.sha);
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

fn notes(
    conn: &Connection,
    crew: Option<i64>,
    teams: bool,
    all: &mut Vec<Source>,
) -> Result<(), CoreError> {
    // Reuse the visible page tree, including restrictions inherited from parents.
    let pages: Vec<_> = all
        .iter()
        .filter(|s| s.kind == Kind::Page)
        .map(|s| s.id)
        .collect();
    // What is only suggested for a page is no note on it, and isn't found.
    // As in notes::place_of, a claim still gives access after a change of teams.
    let mut q = conn.prepare(&format!(
        "SELECT n.id,i.title,n.author,n.at,i.project_id,i.outside,n.body,n.pin ->> '$.lines.path',
                t.prefix || '-' || i.number,r.id,r.author,r.body,0
         FROM notes n JOIN issues i ON i.id=n.pin_ref JOIN teams t ON t.id=i.team_id
         LEFT JOIN note_replies r ON r.note_id=n.id AND r.trashed_at IS NULL
         WHERE ?3 AND n.pin_kind='lines' AND n.trashed_at IS NULL
           AND i.trashed_at IS NULL AND t.trashed_at IS NULL
           AND ({VISIBLE_TEAMS} OR EXISTS (SELECT 1 FROM claims c
                WHERE c.issue_id=i.id AND c.ended_at IS NULL AND c.crew_id=?2))
         UNION ALL
         SELECT n.id,p.name,n.author,n.at,p.project_id,1,n.body,'',cast(p.id AS TEXT),r.id,r.author,r.body,1
         FROM notes n JOIN pages p ON p.id=n.pin_ref
         LEFT JOIN note_replies r ON r.note_id=n.id AND r.trashed_at IS NULL
         WHERE n.pin_kind='page' AND n.pin ->> '$.suggestion' IS NULL AND n.trashed_at IS NULL
           AND p.id IN (SELECT value FROM json_each(?1))
         ORDER BY 1,10"
    ))?;
    let mut rows = q.query(params![serde_json::to_string(&pages)?, crew, teams])?;
    let mut previous = None;
    while let Some(r) = rows.next()? {
        let id = r.get(0)?;
        if previous != Some(id) {
            let page: bool = r.get(12)?;
            let h = hit(
                if page { "page_note" } else { "code_note" },
                r.get(8)?,
                r.get(1)?,
                r.get(2)?,
                r.get(3)?,
                r.get(4)?,
                r.get(5)?,
            );
            all.push(Source::new(
                h,
                if page { Kind::Note } else { Kind::CodeNote },
                id,
                r.get(7)?,
                r.get(6)?,
            ));
            previous = Some(id);
        }
        if let Some(reply) = r.get::<_, Option<i64>>(9)?
            && let Some(source) = all.last_mut()
        {
            let by: String = r.get(10)?;
            if !source.hit.authors.contains(&by) {
                source.hit.authors.push(by);
            }
            source.version = reply;
            source.body.push_str("\n\n");
            source.body.push_str(&r.get::<_, String>(11)?);
        }
    }
    Ok(())
}

/// A file may belong to several pages. Choose the first visible one, in the
/// same order as pages::readable_with. No private parent supplies a name.
fn attachments(
    conn: &Connection,
    all: &mut Vec<Source>,
) -> Result<Vec<(usize, FileKey)>, CoreError> {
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
            files.push((
                all.len(),
                FileKey {
                    id,
                    sha: r.get(8)?,
                    size: r.get(9)?,
                    name: h.snippet.clone(),
                },
            ));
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
fn attached_text(store: &Store, actor: Actor, key: &FileKey) -> Option<Option<String>> {
    let blob = store.blob_for(actor, &key.sha, false).ok()?;
    let file = std::fs::File::open(blob.path).ok()?;
    let mut bytes = Vec::new();
    file.take(MAX_TEXT as u64 + 1)
        .read_to_end(&mut bytes)
        .ok()?;
    if bytes.len() > MAX_TEXT
        || bytes.contains(&0)
        || crate::code::holds_passwords(&key.name, &bytes)
    {
        return Some(None);
    }
    Some(String::from_utf8(bytes).ok())
}

/// The same messages as chat search: the owner's words and answers after
/// they finish. A chat with a name but no messages has no message number.
fn chats(conn: &Connection, all: &mut Vec<Source>) -> Result<(), CoreError> {
    let mut q = conn.prepare(
        "SELECT c.id,c.name,s.id,coalesce(s.model,s.said_by,'owner'),coalesce(s.at,c.used_at),
                coalesce(s.words,''),c.named,c.program IS 'brought'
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
            r.get(7)?,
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

/// The body and writers come from the same version. Gaps have no writer.
/// Use the heading positions from the cut, including headings inside quotes.
pub(crate) fn page_writers(
    conn: &Connection,
    body: &str,
    json: &str,
    range: std::ops::Range<usize>,
    headings: &[usize],
) -> Result<Vec<String>, CoreError> {
    if range.is_empty() && headings.is_empty() {
        return Ok(Vec::new());
    }
    let writers: Vec<String> = serde_json::from_str(json)?;
    if let Some(by) = writers.first()
        && writers.iter().all(|other| by == other)
    {
        return Ok(vec![shown(conn, by.clone())?]);
    }
    let mut authors = Vec::new();
    for (part, by) in pages::pieces(body)
        .into_iter()
        .filter(|p| p.kind != pages::PieceKind::Gap)
        .zip(writers)
    {
        if ((!range.is_empty() && part.from < range.end && part.to > range.start)
            || headings.contains(&part.from))
            && !authors.contains(&by)
        {
            authors.push(by);
        }
    }
    authors.into_iter().map(|by| shown(conn, by)).collect()
}

/// Only look up writers for excerpts that will actually be shown.
pub(super) fn authors(
    conn: &Connection,
    source: &Source,
    found: &mut nonlinear_wire::FindHit,
    typed: &[String],
    headings: &[usize],
) -> Result<(), CoreError> {
    let hit = &mut found.hit;
    match source.kind {
        Kind::File => {
            // The first writer supplied the name, the last one the current text.
            if hit.snippet != source.hit.snippet && !hit.authors.contains(&hit.by) {
                hit.authors.push(hit.by.clone());
            }
            return Ok(());
        }
        Kind::Issue => {
            let crate::views::Writings { parts, lines } = writings(conn, source.id)?;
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
                // The index joins the visible criteria in order, then any custom fields.
                let body = &source.body;
                let range = found.at.from as usize..found.at.to as usize;
                let description = parts[0].0.len();
                let mut offset = if description == 0 { 0 } else { description + 2 };
                let mut best = count(
                    body.get(range.start..range.end.min(description))
                        .unwrap_or_default(),
                );
                for (id, (text, _)) in lines.into_iter().zip(&parts[1..]) {
                    let text = search::visible(text);
                    let end = offset + text.len();
                    if offset >= range.end || body.get(offset..end) != Some(text.as_str()) {
                        break;
                    }
                    let start = offset.max(range.start);
                    if let Some(part) = body
                        .get(start..end.min(range.end))
                        .filter(|s| !s.is_empty())
                    {
                        if range.start >= description {
                            hit.place = "done_means".into();
                        }
                        let score = count(part);
                        if score > best || (range.start >= offset && range.end <= end) {
                            hit.place = "done_means".into();
                            found.at.line = Some(id);
                            best = score;
                        }
                    }
                    offset = end + 1;
                }
            }
            hit.authors = search::authors_of(parts, hit);
        }
        Kind::Decision => {
            search::decision_excerpt(conn, source.id, hit, typed, Some(&source.body))?;
        }
        Kind::Page => {
            let range = if hit.snippet.is_empty() {
                0..0
            } else {
                found.at.from as usize..found.at.to as usize
            };
            hit.authors = page_writers(conn, &source.body, &source.writers, range, headings)?;
            return Ok(());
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
