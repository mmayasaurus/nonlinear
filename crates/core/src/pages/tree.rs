//! All paths to a page, including a particular version, use the same visibility check.
use jiff::tz::TimeZone;
use nonlinear_wire::{Checked, NewPage, PageAction, PageLine, PageVersion, PageView, name_key};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use super::write::{self, version};
use crate::views::shown;
use crate::{
    Actor, CoreError, Ctx, Store, Tx, claims, days, issues::clean_title, store::newest_event,
};

fn missing() -> CoreError {
    CoreError::NotFound("Page not found. Check the page number and try again.".into())
}

fn project_ok(c: &Connection, actor: Actor, project: Option<i64>) -> Result<bool, CoreError> {
    let Some(id) = project else { return Ok(true) };
    let mut teams = c.prepare_cached(
        "SELECT t.id FROM teams t JOIN projects p ON p.id=?1
        WHERE t.trashed_at IS NULL AND p.trashed_at IS NULL AND (t.id=p.team_id OR
        t.id IN (SELECT team_id FROM project_teams WHERE project_id=p.id))",
    )?;
    for team in teams.query_map([id], |r| r.get::<_, i64>(0))? {
        let team = team?;
        if let Actor::Crew(who) = actor
            && !claims::may_work_in(c, who, team)?
        {
            continue;
        }
        return Ok(true);
    }
    Ok(false)
}

// Rights sort from none through read to write. The lesser of the two wins.
// Hiding a parent hides its descendants. Each keeps its own access and trash date.
pub(super) const LIVE: &str = "WITH RECURSIVE visible(id,rights) AS (
    SELECT p.id,p.access FROM pages p LEFT JOIN projects j ON j.id=p.project_id LEFT JOIN teams t ON t.id=j.team_id
    WHERE p.parent_id IS NULL AND p.trashed_at IS NULL AND j.trashed_at IS NULL AND t.trashed_at IS NULL
    UNION ALL
    SELECT p.id,min(p.access,v.rights) FROM pages p JOIN visible v ON p.parent_id=v.id WHERE p.trashed_at IS NULL
  ), live_pages AS (SELECT p.*,v.rights FROM pages p JOIN visible v ON p.id=v.id)";

const LINES: &str = "SELECT p.id,p.project_id,p.parent_id,p.name,p.owner,p.rights,p.checked_by,
    p.checked_until,p.changed_by,p.wrong_words,p.wrong_by,p.wrong_at,v.author,v.at
    FROM live_pages p JOIN page_versions v ON v.page_id=p.id AND v.version=p.current_version";

fn line(
    c: &Connection,
    ctx: &Ctx,
    r: &rusqlite::Row,
    today: &str,
) -> Result<Option<PageLine>, CoreError> {
    let project = r.get(1)?;
    let access: String = r.get(5)?;
    if ctx.actor != Actor::Owner && (access == "none" || !project_ok(c, ctx.actor, project)?) {
        return Ok(None);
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
    Ok(Some(PageLine {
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
    }))
}

fn today(now: i64) -> String {
    days::day_of(now, &TimeZone::system()).map_or_else(String::new, |d| d.to_string())
}

pub(super) fn find(
    c: &Connection,
    ctx: &Ctx,
    id: i64,
    now: i64,
    writing: bool,
) -> Result<PageLine, CoreError> {
    let mut statement = c.prepare_cached(&format!("{LIVE} {LINES} WHERE p.id=?1"))?;
    let mut rows = statement.query([id])?;
    let page = line(c, ctx, rows.next()?.ok_or_else(missing)?, &today(now))?.ok_or_else(missing)?;
    if writing
        && ctx.actor != Actor::Owner
        && (page.only_owner_writes || !matches!(ctx.actor, Actor::Crew(_)))
    {
        return Err(CoreError::Forbidden(
            "Only the owner can change this page. Ask the owner for access.".into(),
        ));
    }
    Ok(page)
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
            let mut statement = c.prepare(&format!("{LIVE} {LINES} WHERE (?1 IS NULL OR p.project_id=?1) ORDER BY p.project_id,p.position,p.id"))?;
            let mut rows = statement.query([project])?;
            let mut found = Vec::new();
            while let Some(row) = rows.next()? {
                let Some(page) = line(c, ctx, row, &day)? else { continue };
                if !terms.is_empty() {
                    let title = name_key(&page.name);
                    if !terms.iter().all(|s| title.contains(s)) {
                        let body: String = c
                            .prepare_cached(
                                "SELECT text FROM pages p JOIN page_versions v ON v.page_id=p.id
                            AND v.version=p.current_version JOIN page_texts USING(sha) WHERE p.id=?1",
                            )?
                            .query_row([page.id], |r| r.get(0))?;
                        let text = name_key(&body);
                        if !terms.iter().all(|s| title.contains(s) || text.contains(s)) {
                            continue;
                        }
                    }
                }
                found.push(page);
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
            let mut private = new.private;
            if let Some(id) = new.parent {
                let parent = find(tx.conn, ctx, id, tx.now, true)?;
                if project.is_some() && project != parent.project {
                    return Err(missing());
                }
                project = parent.project;
                private |= parent.private;
            }
            if !project_ok(tx.conn, ctx.actor, project)? {
                return Err(missing());
            }
            let author = ctx.actor.author()?;
            let name = clean_title(&new.name)?;
            tx.conn.execute(
                "INSERT INTO pages(project_id,parent_id,name,position,owner,access,created_by,created_at)
                VALUES(?1,?2,?3,?4,?5,?6,?5,?4)",
                params![project, new.parent, name, tx.now, author, if private { "none" } else { "write" }],
            )?;
            let id = tx.conn.last_insert_rowid();
            write::save(tx, id, None, &new.text, "written", 0)?;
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
                let mut q = c.prepare(
                    "SELECT DISTINCT crew.name FROM page_reads r JOIN sessions s ON s.id=r.session_id
                    JOIN crew ON crew.id=s.crew_id WHERE r.page_id=?1 AND r.at>=?2 AND s.ended_at IS NULL",
                )?;
                readers = q
                    .query_map(params![page, now - 600_000], |r| r.get(0))?
                    .collect::<Result<_, _>>()?;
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
            Ok(PageView {
                line,
                version: v.number,
                sha: v.sha,
                pieces: v.writers.len().try_into().unwrap_or(u32::MAX),
                text: v.text,
                at: newest_event(c)?,
                beside,
                links,
                targets,
                checked_at,
                readers,
            })
        };
        if let (Actor::Crew(_), Some(session)) = (ctx.actor, &ctx.session) {
            // Remember exactly the snapshot this session saw, in the same transaction.
            self.without_history(|tx| {
                let view = read(tx.conn)?;
                tx.conn.execute(
                    "INSERT INTO page_reads(session_id,page_id,version,at) VALUES(?1,?2,?3,?4)
                    ON CONFLICT(session_id,page_id) DO UPDATE SET version=excluded.version,at=excluded.at",
                    params![session, page, view.version, now],
                )?;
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
                WHERE page_id=?1 ORDER BY version=current_version DESC,version DESC",
            )?;
            let mut rows = q.query([page])?;
            let mut out = Vec::new();
            while let Some(r) = rows.next()? {
                out.push(PageVersion {
                    version: r.get(0)?,
                    author: shown(c, r.get(1)?)?,
                    at: r.get(2)?,
                    how: serde_json::from_value(Value::String(r.get(3)?))?,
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
            match change {
                PageAction::Rename { from, name } => {
                    if *from != p.name {
                        return Err(CoreError::Invalid("The page name changed. Check the new name and try again.".into()));
                    }
                    c.execute("UPDATE pages SET name=?2 WHERE id=?1", params![page, clean_title(name)?])?;
                }
                PageAction::Access { private, only_owner_writes } => {
                    let access = if *private {
                        "none"
                    } else if *only_owner_writes {
                        "read"
                    } else {
                        "write"
                    };
                    c.execute("UPDATE pages SET access=?2 WHERE id=?1", params![page, access])?;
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
                PageAction::Move { parent, position } => {
                    if let Some(id) = parent {
                        let above = find(c, ctx, *id, tx.now, false)?;
                        let cycle: bool = c.query_row(
                            "WITH RECURSIVE up(id) AS (VALUES(?1) UNION SELECT parent_id FROM pages JOIN up ON pages.id=up.id)
                            SELECT EXISTS(SELECT 1 FROM up WHERE id=?2)",
                            params![id, page],
                            |r| r.get(0),
                        )?;
                        if cycle || above.project != p.project {
                            return Err(CoreError::Invalid("Choose another parent in this project.".into()));
                        }
                    }
                    c.execute("UPDATE pages SET parent_id=?2,position=?3 WHERE id=?1", params![page, parent, position])?;
                }
                _ => return write::change(tx, page, change),
            }
            tx.event(
                "page.change",
                None,
                json!({"page":page,"name":p.name,"parent":p.parent,"owner":p.owner,
                "private":p.private,"only_owner_writes":p.only_owner_writes}),
                json!({"page":page,"change":change}),
            )
        })
    }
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
