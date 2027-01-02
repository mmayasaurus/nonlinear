//! All paths to a page, including a particular version, use the same visibility check.
use jiff::tz::TimeZone;
use nonlinear_wire::{
    Checked, NewPage, PageAccess, PageAction, PageFor, PageHow, PageLine, PageVersion, PageView,
    name_key,
};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use super::place::{all_rights, here};
use super::write::{self, version};
use crate::views::{VISIBLE_TEAMS, shown};
use crate::{Actor, CoreError, Ctx, Store, Tx, days, issues::clean_title, store::newest_event};

fn missing() -> CoreError {
    CoreError::NotFound("Page not found. Check the page number and try again.".into())
}

fn crew(actor: Actor) -> Option<i64> {
    if let Actor::Crew(id) = actor {
        Some(id)
    } else {
        None
    }
}

// A project can belong to several teams. Any one of them is enough.
pub(crate) fn allowed_projects() -> String {
    format!("SELECT i.project_id FROM (
        SELECT id AS project_id,team_id FROM projects UNION ALL SELECT project_id,team_id FROM project_teams
    ) i JOIN teams t ON t.id=i.team_id JOIN projects j ON j.id=i.project_id
    WHERE t.trashed_at IS NULL AND j.trashed_at IS NULL AND {VISIBLE_TEAMS}")
}

// Rights sort from none through read to write. The lesser of the two wins.
// Hiding a parent hides its descendants. Each keeps its own access and trash date.
// "suggest" comes between the last two. It is kept as "read" with a setting beside it, so that whoever
// doesn't know of it lets an agent do less and never more.
// Only some agents can see a page: that is kept as "none" with their rights beside it, for the same
// reason. So each of them has rights of its own, and for the owner this has the most that one of them has.
// In `for_some` are those, and all that lie in them: who can open such a page is in `all_rights`.
macro_rules! live {
    ($is_owner:literal, $crew:literal) => {
        concat!(
            "WITH RECURSIVE own(id,rights) AS NOT MATERIALIZED (
    SELECT id,CASE WHEN access='read' AND EXISTS(SELECT 1 FROM settings WHERE key='page.suggest.'||pages.id)
        THEN 'suggest'
      WHEN access='none' THEN coalesce((SELECT max(CASE WHEN ",
            $is_owner,
            " OR one.key=CAST(",
            $crew,
            " AS TEXT) THEN one.value END)
        FROM settings s, json_each(s.value) one WHERE s.key='page.only.'||pages.id),'none')
      ELSE access END FROM pages
  ), visible(id,rights,for_some) AS (
    SELECT p.id,(SELECT rights FROM own WHERE own.id=p.id),
      p.access='none' AND EXISTS(SELECT 1 FROM settings WHERE key='page.only.'||p.id) FROM pages p LEFT JOIN projects j ON j.id=p.project_id LEFT JOIN teams t ON t.id=j.team_id
    WHERE p.parent_id IS NULL AND p.trashed_at IS NULL AND j.trashed_at IS NULL AND t.trashed_at IS NULL
    UNION ALL
    SELECT p.id,min((SELECT rights FROM own WHERE own.id=p.id),v.rights),
      v.for_some OR (p.access='none' AND EXISTS(SELECT 1 FROM settings WHERE key='page.only.'||p.id)) FROM pages p JOIN visible v ON p.parent_id=v.id WHERE p.trashed_at IS NULL
  ), live_pages AS (SELECT p.*,v.rights,v.for_some FROM pages p JOIN visible v ON p.id=v.id)"
        )
    };
}
/// For whatever asks as the owner, or only whether a page is there.
pub(crate) const LIVE: &str = live!("1", "NULL");
/// For `lines`: with whoever asks as `?2`, and whether that is the owner as `?3`.
const LIVE_FOR: &str = live!("?3", "?2");

// A join can leave an alternative beside the page without changing its text.
// Keep the version for that question, but credit the last actual edit.
fn lines(search: bool) -> String {
    let (body, join) = if search {
        (
            ",body.text,p.current_version,
          p.created_by LIKE 'person:%' OR v.author LIKE 'person:%' OR EXISTS (
            SELECT 1 FROM json_each(v.writers) WHERE value LIKE 'person:%'
          ),v.author LIKE 'person:%',v.writers,p.created_by",
            "JOIN page_texts body USING(sha)",
        )
    } else {
        ("", "")
    };
    format!(
        "SELECT p.id,p.project_id,p.parent_id,p.name,p.owner,p.rights,p.checked_by,
    p.checked_until,p.changed_by,p.wrong_words,p.wrong_by,p.wrong_at,v.author,v.at,
    ?3 AND p.for_some{body}
    FROM live_pages p JOIN page_versions v ON v.page_id=p.id AND v.version=(
        SELECT h.version FROM page_versions h
        WHERE h.page_id=p.id AND h.version<=p.current_version AND h.how NOT IN ('not_taken','suggested')
          AND (h.how NOT IN ('joined','put_back') OR h.sha<>(
              SELECT prior.sha FROM page_versions prior WHERE prior.page_id=p.id AND prior.version=h.previous))
        ORDER BY h.version DESC LIMIT 1
    ) {join}
    WHERE (p.project_id IS NULL OR p.project_id IN ({})) AND (?3 OR p.rights<>'none')",
        allowed_projects()
    )
}

fn line(c: &Connection, r: &rusqlite::Row, today: &str) -> Result<PageLine, CoreError> {
    let project = r.get(1)?;
    let mut access: String = r.get(5)?;
    let mut only_some: bool = r.get(14)?;
    if only_some {
        // One can have most on this page and another one on what it lies in.
        let rights = all_rights(c, r.get(0)?)?;
        rights.most().clone_into(&mut access);
        only_some = !rights.only.is_empty();
    }
    let check: Option<String> = r.get(6)?;
    let until: Option<String> = r.get(7)?;
    let checked = if let Some(words) = r.get(9)? {
        Checked::Wrong {
            words,
            by: shown(c, r.get(10)?)?,
            at: r.get(11)?,
        }
    } else if let Some(by) = r.get(8)? {
        Checked::ChangedSince { by: shown(c, by)? }
    } else if check.is_none() {
        Checked::No
    } else if let Some(day) = &until
        && day.as_str() < today
    {
        Checked::Due(day.clone())
    } else {
        Checked::Until(until)
    };
    Ok(PageLine {
        id: r.get(0)?,
        project,
        parent: r.get(2)?,
        name: r.get(3)?,
        owner: r
            .get::<_, Option<String>>(4)?
            .map(|a| shown(c, a))
            .transpose()?,
        checked,
        writer: shown(c, r.get(12)?)?,
        at: r.get(13)?,
        private: access == "none",
        only_owner_writes: access != "write",
        suggests: access == "suggest",
        only_some,
    })
}

fn today(now: i64) -> String {
    days::day_of(now, &TimeZone::system()).map_or_else(String::new, |d| d.to_string())
}

/// Every use of a page, including its notes, observes its current access and its parents.
fn with_page<T>(
    c: &Connection,
    actor: Actor,
    id: i64,
    read: impl FnOnce(&rusqlite::Row) -> Result<T, CoreError>,
) -> Result<T, CoreError> {
    let mut statement = c.prepare_cached(&format!("{LIVE_FOR} {} AND p.id=?1", lines(false)))?;
    let mut rows = statement.query(params![id, crew(actor), actor == Actor::Owner])?;
    read(rows.next()?.ok_or_else(missing)?)
}

/// Check the same access as opening a page, without reading or recording its text.
pub(crate) fn can_read(c: &Connection, actor: Actor, id: i64) -> Result<bool, CoreError> {
    match with_page(c, actor, id, |_| Ok(())) {
        Ok(()) => Ok(true),
        Err(CoreError::NotFound(_)) => Ok(false),
        Err(error) => Err(error),
    }
}

pub(crate) fn for_note(c: &Connection, actor: Actor, id: i64) -> Result<Option<String>, CoreError> {
    with_page(c, actor, id, |row| Ok(row.get(4)?))
}

/// Use the same tree and rights as Docs, without recording a read. A caller
/// with no known team gets only pages that belong to no project.
pub(crate) fn visit(
    c: &Connection,
    ctx: &Ctx,
    now: i64,
    each: impl FnMut(PageLine, i64, &str, bool, bool, &str, &str) -> Result<(), CoreError>,
) -> Result<(), CoreError> {
    visit_pages(c, ctx, now, None, each)
}

pub(crate) fn visit_pages(
    c: &Connection,
    ctx: &Ctx,
    now: i64,
    ids: Option<&[i64]>,
    mut each: impl FnMut(PageLine, i64, &str, bool, bool, &str, &str) -> Result<(), CoreError>,
) -> Result<(), CoreError> {
    let day = today(now);
    let mut query = c.prepare_cached(&format!(
        "{LIVE_FOR} {} AND (?4 OR p.project_id IS NULL)
         AND (?1 IS NULL OR p.id IN (SELECT value FROM json_each(?1)))
         ORDER BY p.project_id,p.position,p.id",
        lines(true)
    ))?;
    let mut rows = query.query(params![
        ids.map(serde_json::to_string).transpose()?,
        crew(ctx.actor),
        ctx.actor == Actor::Owner,
        matches!(ctx.actor, Actor::Crew(_) | Actor::Owner),
    ])?;
    while let Some(row) = rows.next()? {
        each(
            line(c, row, &day)?,
            row.get(16)?,
            &row.get::<_, String>(15)?,
            row.get(17)?,
            row.get(18)?,
            &row.get::<_, String>(19)?,
            &row.get::<_, String>(20)?,
        )?;
    }
    Ok(())
}

pub(super) fn find(
    c: &Connection,
    ctx: &Ctx,
    id: i64,
    now: i64,
    writing: bool,
) -> Result<PageLine, CoreError> {
    let page = with_page(c, ctx.actor, id, |row| line(c, row, &today(now)))?;
    if writing
        && ctx.actor != Actor::Owner
        && (page.only_owner_writes || !matches!(ctx.actor, Actor::Crew(_)))
    {
        return Err(only_the_owner_writes(&page));
    }
    Ok(page)
}

pub(super) fn only_the_owner_writes(page: &PageLine) -> CoreError {
    CoreError::Forbidden(if page.suggests {
        "Only the owner can do this here. You can suggest a change to the text.".into()
    } else {
        "Only the owner can change this page. Ask the owner for access.".into()
    })
}

impl Store {
    pub fn pages(
        &self,
        ctx: &Ctx,
        project: Option<i64>,
        words: &str,
    ) -> Result<Vec<PageLine>, CoreError> {
        let day = today(self.now());
        let terms: Vec<_> = words.split_whitespace().map(name_key).collect();
        self.read(|c| {
            let mut statement = c.prepare(&format!("{LIVE_FOR} {} AND (?1 IS NULL OR p.project_id=?1) ORDER BY p.project_id,p.position,p.id", lines(!terms.is_empty())))?;
            let mut rows = statement.query(params![project, crew(ctx.actor), ctx.actor == Actor::Owner])?;
            let mut found = Vec::new();
            while let Some(row) = rows.next()? {
                if !terms.is_empty() {
                    let title = name_key(&row.get::<_, String>(3)?);
                    if !terms.iter().all(|s| title.contains(s)) {
                        let body: String = row.get(15)?;
                        let text = name_key(&body);
                        if !terms.iter().all(|s| title.contains(s) || text.contains(s)) {
                            continue;
                        }
                    }
                }
                found.push(line(c, row, &day)?);
            }
            Ok(found)
        })
    }

    pub fn new_page(&self, ctx: &Ctx, new: &NewPage) -> Result<i64, CoreError> {
        self.write(ctx, "new_page", new, |tx| {
            if ctx.actor != Actor::Owner && (new.private || !matches!(ctx.actor, Actor::Crew(_))) {
                return Err(CoreError::Forbidden("Only the owner can create a private page.".into()));
            }
            let mut project = new.project;
            if let Some(id) = new.parent {
                let parent = find(tx.conn, ctx, id, tx.now, true)?;
                if project.is_some() && project != parent.project {
                    return Err(missing());
                }
                project = parent.project;
            }
            if let Some(id) = project && !tx.conn.query_row(
                &format!("SELECT ?1 IN ({})", allowed_projects()), params![id, crew(ctx.actor)], |r| r.get::<_, bool>(0)
            )? {
                return Err(missing());
            }
            let author = ctx.actor.author()?;
            let name = clean_title(&new.name)?;
            tx.conn.execute(
                "INSERT INTO pages(project_id,parent_id,name,position,owner,access,created_by,created_at)
                VALUES(?1,?2,?3,?4,?5,?6,?5,?4)",
                params![project, new.parent, name, tx.now, author, if new.private { "none" } else { "write" }],
            )?;
            let id = tx.conn.last_insert_rowid();
            let version = write::save(tx, id, None, &new.text, "written", 0)?;
            remember(tx, ctx, id, version)?;
            Ok(id)
        })
    }

    pub fn page(&self, ctx: &Ctx, page: i64, number: Option<u32>) -> Result<PageView, CoreError> {
        self.page_section(ctx, page, number, None)
    }

    pub fn page_section(
        &self,
        ctx: &Ctx,
        page: i64,
        number: Option<u32>,
        section: Option<&str>,
    ) -> Result<PageView, CoreError> {
        let now = self.now();
        let read = |c: &Connection| {
            let mut line = find(c, ctx, page, now, false)?;
            let mut v = version(c, page, number)?;
            if v.how == super::suggest::SUGGESTED && ctx.actor != Actor::Owner {
                return Err(CoreError::NotFound(
                    "That version is a suggestion and not the page. Read it with the page’s suggestions."
                        .into(),
                ));
            }
            if number.is_some() {
                line.writer = shown(c, v.author)?;
                line.at = v.at;
            }
            if let Some(name) = section {
                v.text = v.text[write::section(&v.text, name)?].to_owned();
            }
            let mut links = Vec::new();
            let mut q = c.prepare("SELECT page_id FROM page_links WHERE to_page=?1")?;
            for id in q.query_map([page], |r| r.get(0))? {
                let id = id?;
                match find(c, ctx, id, now, false) {
                    Ok(_) => links.push(id),
                    Err(CoreError::NotFound(_)) => (),
                    Err(e) => return Err(e),
                }
            }
            let mut readers = Vec::new();
            let mut targets = Vec::new();
            if ctx.actor == Actor::Owner {
                if number.is_none() {
                    let mut resolved = c.prepare_cached(
                        "SELECT name,to_page FROM page_links WHERE page_id=?1 AND to_page IS NOT NULL",
                    )?;
                    targets = resolved
                        .query_map([page], |r| Ok((r.get(0)?, r.get(1)?)))?
                        .collect::<Result<_, _>>()?;
                }
                readers = super::around::readers(c, page, now)?;
            }
            let checked_at =
                c.query_row("SELECT checked_at FROM pages WHERE id=?1", [page], |r| {
                    r.get(0)
                })?;
            let beside = if ctx.actor == Actor::Owner && number.is_none() {
                write::beside(c, page)?
            } else {
                Vec::new()
            };
            let mut deciders = Vec::new();
            if ctx.actor == Actor::Owner {
                for crew in super::suggest::deciders(c, page)? {
                    deciders.push(shown(c, format!("crew:{crew}"))?);
                }
            }
            let (mut only, mut access) = (Vec::new(), None);
            if ctx.actor == Actor::Owner {
                access = Some(here(c, page)?.1);
                for (crew, access) in all_rights(c, page)?.only {
                    let agent = shown(c, format!("crew:{crew}"))?;
                    only.push(PageFor { agent, access });
                }
            }
            let pieces = v.writers.len().try_into().unwrap_or(u32::MAX);
            v.writers.sort_unstable();
            v.writers.dedup();
            Ok(PageView {
                line,
                version: v.number,
                sha: v.sha,
                pieces,
                writers: v
                    .writers
                    .into_iter()
                    .map(|a| shown(c, a))
                    .collect::<Result<_, _>>()?,
                text: v.text,
                at: newest_event(c)?,
                files: super::files::files_of(c, page)?,
                beside,
                links,
                targets,
                checked_at,
                readers,
                suggestions: super::suggest::how_many(c, page)?,
                deciders,
                only,
                access,
            })
        };
        if number.is_none()
            && section.is_none()
            && matches!(ctx.actor, Actor::Crew(_))
            && ctx.session.is_some()
        {
            self.without_history(|tx| {
                let view = read(tx.conn)?;
                remember(tx, ctx, page, view.version)?;
                Ok(view)
            })
        } else {
            self.read(read)
        }
    }

    pub fn page_versions(&self, ctx: &Ctx, page: i64) -> Result<Vec<PageVersion>, CoreError> {
        self.read(|c| {
            find(c, ctx, page, self.now(), false)?;
            let mut q = c.prepare(
                "SELECT version,author,at,how,places,left_out,
                CASE WHEN checked_version=version THEN checked_by END FROM page_versions v JOIN pages p ON p.id=v.page_id
                WHERE page_id=?1 AND how<>'suggested' ORDER BY version=current_version DESC,version DESC",
            )?;
            let mut rows = q.query([page])?;
            let mut out = Vec::new();
            while let Some(r) = rows.next()? {
                out.push(PageVersion {
                    version: r.get(0)?,
                    author: shown(c, r.get(1)?)?,
                    at: r.get(2)?,
                    how: {
                        // The original, unit variants are stored as bare words.
                        let how: String = r.get(3)?;
                        if how.starts_with('{') {
                            match serde_json::from_str(&how)? {
                                PageHow::Accepted { by, suggestion } => {
                                    PageHow::Accepted { by: shown(c, by)?, suggestion }
                                }
                                how => how,
                            }
                        } else {
                            serde_json::from_value(Value::String(how))?
                        }
                    },
                    places: r.get(4)?,
                    left_out: r.get(5)?,
                    checked_by: r.get::<_, Option<String>>(6)?.map(|a| shown(c, a)).transpose()?,
                });
            }
            Ok(out)
        })
    }

    pub fn check_page(
        &self,
        ctx: &Ctx,
        page: i64,
        until: Option<&str>,
        how: &str,
    ) -> Result<(), CoreError> {
        self.write(ctx, "check_page", &(page, until, how), |tx| {
            check_right(tx, page)?;
            if ctx.actor != Actor::Owner && how.trim().is_empty() {
                return Err(CoreError::Invalid("Explain how you checked this page.".into()));
            }
            if until.is_some_and(|s| !crate::edit_forms::is_day(&json!(s))) {
                return Err(CoreError::Invalid("Choose a date in the form 2027-03-01.".into()));
            }
            tx.conn.execute(
                "UPDATE pages SET checked_by=?2,checked_until=?3,checked_how=?4,checked_at=?5,
                checked_version=current_version,changed_by=NULL,wrong_words=NULL,wrong_at=NULL,wrong_by=NULL WHERE id=?1",
                params![page, ctx.actor.author()?, until, how, tx.now],
            )?;
            tx.event("page.check", None, Value::Null, json!({"page":page,"until":until,"how":how}))
        })
    }

    pub fn page_wrong(&self, ctx: &Ctx, page: i64, words: &str) -> Result<(), CoreError> {
        self.write(ctx, "page_wrong", &(page, words), |tx| {
            check_right(tx, page)?;
            if words.trim().is_empty() {
                return Err(CoreError::Invalid("Describe what needs to change.".into()));
            }
            tx.conn.execute(
                "UPDATE pages SET wrong_words=?2,wrong_by=?3,wrong_at=?4 WHERE id=?1",
                params![page, words, ctx.actor.author()?, tx.now],
            )?;
            tx.event(
                "page.wrong",
                None,
                Value::Null,
                json!({"page":page,"words":words}),
            )
        })
    }

    pub fn change_page(&self, ctx: &Ctx, page: i64, change: &PageAction) -> Result<(), CoreError> {
        self.write(ctx, "change_page", &(page, change), |tx| {
            if ctx.actor != Actor::Owner {
                return Err(CoreError::Forbidden("Ask the owner to change the page.".into()));
            }
            let p = find(tx.conn, ctx, page, tx.now, true)?;
            let c = tx.conn;
            // Restoring a rename checks the name the window saw, not the text hash.
            // In particular it must never restore the text from the time of the rename.
            let rename;
            let change = if let PageAction::PutBack { version, from } = change
                && let Some(how) = c.query_row(
                    "SELECT how FROM page_versions WHERE page_id=?1 AND version=?2 AND how LIKE '{%'",
                    params![page, version], |r| r.get::<_, String>(0),
                ).optional()?
                && let PageHow::Renamed { from: name, .. } = serde_json::from_str(&how)?
            {
                rename = PageAction::Rename { from: from.clone(), name };
                &rename
            } else {
                change
            };
            match change {
                PageAction::Rename { from, name } => {
                    if *from != p.name {
                        return Err(CoreError::Changed {
                            what: "this page".into(), field: nonlinear_wire::Field::Name,
                            now: json!(p.name), asked: None,
                        });
                    }
                    let name = clean_title(name)?;
                    if name == from {
                        return Ok(());
                    }
                    // A rename keeps the exact same text, passage writers and check.
                    // It gets a place in Versions even if two changes share a millisecond.
                    let how = PageHow::Renamed { from: from.clone(), name: name.into() };
                    c.execute(
                        "INSERT INTO page_versions(page_id,version,sha,writers,author,at,session_id,how,previous,places,left_out)
                         SELECT page_id,(SELECT max(version)+1 FROM page_versions WHERE page_id=?1),
                                sha,writers,?2,?3,?4,?5,version,0,0 FROM page_versions
                         WHERE page_id=?1 AND version=(SELECT current_version FROM pages WHERE id=?1)",
                        params![page, ctx.actor.author()?, tx.now, ctx.session, serde_json::to_string(&how)?],
                    )?;
                    c.execute("UPDATE pages SET name=?2,current_version=(SELECT max(version) FROM page_versions WHERE page_id=?1) WHERE id=?1", params![page, name])?;
                    write::resolve_links(c, page, None)?;
                }
                PageAction::Access { private, only_owner_writes, suggests, from } => {
                    let had = all_rights(c, page)?;
                    let is_old = from.as_ref().is_some_and(|from| here(c, page).is_ok_and(|(_, now)| now != *from));
                    // Whoever writes can suggest, and who sees nothing can't.
                    let suggests = *suggests && *only_owner_writes && !private;
                    let access = if *private {
                        "none"
                    } else if *only_owner_writes {
                        "read"
                    } else {
                        "write"
                    };
                    if !private && let Some(id) = p.parent {
                        let parent = find(c, ctx, id, tx.now, false)?;
                        if parent.private || parent.only_some || (!only_owner_writes && parent.only_owner_writes)
                            || (suggests && parent.only_owner_writes && !parent.suggests) {
                            return Err(CoreError::Invalid(format!("Change access to “{}” first. A subpage can’t give agents more access than its parent.", parent.name)));
                        }
                    }
                    c.execute("UPDATE pages SET access=?2 WHERE id=?1", params![page, access])?;
                    super::suggest::set(c, &super::suggest::suggest_key(page), suggests.then_some("1"))?;
                    super::suggest::let_only(c, page, &[])?;
                    if is_old && all_rights(c, page)?.exceed(&had) {
                        return Err(chosen_since());
                    }
                }
                PageAction::AccessFor { agents, from } => {
                    let had = all_rights(c, page)?;
                    let is_old = here(c, page)?.1 != *from;
                    let mut only = Vec::new();
                    for PageFor { agent, access } in agents {
                        let Some(crew) = active(c, agent)? else { continue };
                        if let Some(id) = p.parent && all_rights(c, id)?.of(crew) < word(*access) {
                            let parent = find(c, ctx, id, tx.now, false)?;
                            return Err(CoreError::Invalid(format!("Change access to “{}” first. A subpage can’t give agents more access than its parent.", parent.name)));
                        }
                        only.push((crew, *access));
                    }
                    if only.is_empty() {
                        return Err(CoreError::Invalid("Give at least one agent access. To hide the page from everyone else, choose “Can’t see it” under “Your agents”.".into()));
                    }
                    c.execute("UPDATE pages SET access='none' WHERE id=?1", [page])?;
                    super::suggest::set(c, &super::suggest::suggest_key(page), None)?;
                    super::suggest::let_only(c, page, &only)?;
                    if is_old && all_rights(c, page)?.exceed(&had) {
                        return Err(chosen_since());
                    }
                }
                PageAction::Deciders(names) => {
                    let mut crew = Vec::new();
                    for name in names {
                        // A window can still name one that was retired meanwhile. The others count all the same.
                        crew.extend(active(c, name)?);
                    }
                    super::suggest::let_decide(c, page, &crew)?;
                }
                PageAction::Owner(name) => {
                    let owner = match name.as_deref() {
                        None => None,
                        Some("owner") => Some("owner".to_string()),
                        Some(name) => Some(
                            c.query_row("SELECT 'crew:'||id FROM crew WHERE name_key=?1 AND trashed_at IS NULL", [name_key(name)], |r| r.get(0))
                                .optional()?
                                .ok_or_else(|| CoreError::Invalid("Choose an active agent.".into()))?,
                        ),
                    };
                    c.execute("UPDATE pages SET owner=?2 WHERE id=?1", params![page, owner])?;
                }
                _ => return write::change(tx, page, change),
            }
            tx.event(
                "page.change",
                None,
                json!({"page":page,"name":p.name,"parent":p.parent,"owner":p.owner,
                "private":p.private,"only_owner_writes":p.only_owner_writes,"suggests":p.suggests,"only_some":p.only_some}),
                json!({"page":page,"change":change}),
            )
        })
    }
}

/// A window that was behind, or away, can only take access away.
fn chosen_since() -> CoreError {
    CoreError::Invalid(
        "Access to this page was changed in another window. Check who has access now, then choose again."
            .into(),
    )
}

/// The number of an agent, and nothing for one that was retired.
fn active(c: &Connection, name: &str) -> Result<Option<i64>, CoreError> {
    let (id, is_retired): (i64, bool) = c
        .query_row(
            "SELECT id,trashed_at IS NOT NULL FROM crew WHERE name_key=?1 ORDER BY 2 LIMIT 1",
            [name_key(name)],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?
        .ok_or_else(|| CoreError::Invalid("Choose an active agent.".into()))?;
    Ok((!is_retired).then_some(id))
}

pub(super) fn word(access: PageAccess) -> &'static str {
    match access {
        PageAccess::Read => "read",
        PageAccess::Suggest => "suggest",
        PageAccess::Write => "write",
    }
}

// A section or a historical version never replaces the full text a writer knows.
pub(super) fn remember(tx: &Tx, ctx: &Ctx, page: i64, version: u32) -> Result<(), CoreError> {
    if let (Actor::Crew(_), Some(session)) = (ctx.actor, &ctx.session) {
        let reads = tx.conn.execute(
            "INSERT INTO page_reads(session_id,page_id,version,at) VALUES(?1,?2,?3,?4)
             ON CONFLICT(session_id,page_id) DO UPDATE SET version=max(version,excluded.version),at=excluded.at",
            params![session, page, version, tx.now],
        )?;
        // A write matching the current text may only advance this reading.
        // Count just the row reported by this statement, never other changes.
        if let Some(call) = tx.call {
            call.without_event
                .set(call.without_event.get() + reads as u64);
        }
    }
    Ok(())
}

fn check_right(tx: &Tx, page: i64) -> Result<(), CoreError> {
    find(tx.conn, tx.ctx, page, tx.now, true)?;
    if tx.ctx.actor != Actor::Owner
        && !tx.conn.query_row(
            "SELECT owner IS ?2 FROM pages WHERE id=?1",
            params![page, tx.ctx.actor.author()?],
            |r| r.get::<_, bool>(0),
        )?
    {
        return Err(CoreError::Forbidden(
            "Ask the agent responsible for this page to check it.".into(),
        ));
    }
    Ok(())
}
