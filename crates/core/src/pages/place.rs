//! Where a page lies among the others, and the way back from a move.
use std::collections::BTreeMap;

use nonlinear_wire::{ChangedSince, PageAccess, PageLine};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use super::tree::{find, rights_of, word};
use crate::store::newest_event;
use crate::undo_rules::events_of_step;
use crate::{Actor, CoreError, Ctx, Store, Tx};

impl Store {
    pub fn move_page(
        &self,
        ctx: &Ctx,
        page: i64,
        parent: Option<i64>,
        above: Option<i64>,
    ) -> Result<Vec<i64>, CoreError> {
        self.write(ctx, "move_page", &(page, parent, above), |tx| {
            if ctx.actor != Actor::Owner {
                return Err(CoreError::Forbidden(
                    "Ask the owner to move the page.".into(),
                ));
            }
            let since = newest_event(tx.conn)?;
            put(tx, page, parent, above, None)?;
            events_of_step(tx.conn, since)
        })
    }
}

/// `was_at`: the position that the page had before, for the way back, and its access if the move
/// changed that. Neither that nor a move lets anybody read or write more than now.
pub(super) fn put(
    tx: &Tx,
    page: i64,
    parent: Option<i64>,
    above: Option<i64>,
    was_at: Option<(i64, Option<&str>)>,
) -> Result<(), CoreError> {
    let c = tx.conn;
    let was = find(c, tx.ctx, page, tx.now, true)?;
    let each_had = of_each(c, page)?;
    if let Some(id) = parent {
        let new = find(c, tx.ctx, id, tx.now, false)?;
        let inside_itself: bool = c.query_row(
            "WITH RECURSIVE up(id) AS (VALUES(?1) UNION SELECT parent_id FROM pages JOIN up ON pages.id=up.id)
            SELECT EXISTS(SELECT 1 FROM up WHERE id=?2)",
            params![id, page],
            |r| r.get(0),
        )?;
        if inside_itself || new.project != was.project {
            return Err(CoreError::Invalid(
                "Choose another parent in this project.".into(),
            ));
        }
    }
    let (position, access) = here(c, page)?;
    let before = json!({"page":page,"parent":was.parent,"above":next_to(c, page)?,"position":position,"access":access});
    // Those in the trash keep their place too, so that they come back to it.
    let mut others: Vec<(i64, i64)> = c
        .prepare_cached(
            "SELECT position,id FROM pages WHERE parent_id IS ?1 AND id<>?2 AND emptied_at IS NULL
             AND (?1 IS NOT NULL OR project_id IS ?3) ORDER BY position,id",
        )?
        .query_map(params![parent, page, was.project], |r| {
            Ok((r.get(0)?, r.get(1)?))
        })?
        .collect::<Result<_, _>>()?;
    let at = match above {
        None => others.len(),
        Some(id) => others
            .iter()
            .position(|(_, other)| *other == id)
            .ok_or_else(|| {
                CoreError::Invalid(
                    "The page list changed. Review it and try moving the page again.".into(),
                )
            })?,
    };
    let (last, next) = (
        at.checked_sub(1).map(|i| others[i]),
        others.get(at).copied(),
    );
    let fits =
        |to: &i64| last.is_none_or(|l| l < (*to, page)) && next.is_none_or(|n| (*to, page) < n);
    let between = match (last, next) {
        (Some((l, _)), Some((n, _))) => l + (n - l) / 2,
        (Some((l, _)), None) => l + 1,
        (None, Some((n, _))) => n - 1,
        (None, None) => position,
    };
    let mut set = c.prepare_cached("UPDATE pages SET position=?2 WHERE id=?1 AND position<>?2")?;
    if let Some(to) = was_at
        .map(|(to, _)| to)
        .into_iter()
        .chain([between])
        .find(fits)
    {
        set.execute(params![page, to])?;
    } else {
        // There is no number left between the two, so all of them get new ones.
        others.insert(at, (0, page));
        for (i, (_, id)) in others.iter().enumerate() {
            set.execute(params![id, 1000 * i64::try_from(i).unwrap_or(0)])?;
        }
    }
    c.execute(
        "UPDATE pages SET parent_id=?2 WHERE id=?1",
        params![page, parent],
    )?;
    if let Some((_, Some(access))) = was_at {
        has_access(c, page, access)?;
    }
    // A page has never more access than what it lies in. Outside of that it would suddenly have
    // its own, and agents could read what was hidden.
    let now = find(c, tx.ctx, page, tx.now, false)?;
    if each_had.is_empty() {
        if rights(&now) > rights(&was) {
            has_access(c, page, rights(&was))?;
        }
    } else if (each_had.iter().zip(of_each(c, page)?)).any(|((_, had), (_, has))| has > *had) {
        // Somewhere only some agents see pages. Then each of them keeps what it had here, and the
        // others don't get it because the page lies somewhere else.
        let only: Vec<_> = (each_had.into_iter())
            .filter_map(|(crew, had)| Some((crew, named(&had)?)))
            .collect();
        has_access(c, page, "none")?;
        super::suggest::let_only(c, page, &only)?;
    }
    let (position, access) = here(c, page)?;
    let after =
        json!({"page":page,"parent":parent,"above":above,"position":position,"access":access});
    if before != after {
        tx.event("page.move", None, before, after)?;
    }
    Ok(())
}

/// What agents can do with it where it is. In this order they can do more and more, as in `LIVE`.
fn rights(line: &PageLine) -> &'static str {
    match (line.private, line.only_owner_writes, line.suggests) {
        (true, ..) => "none",
        (_, false, _) => "write",
        (_, _, true) => "suggest",
        _ => "read",
    }
}

fn named(access: &str) -> Option<PageAccess> {
    [PageAccess::Read, PageAccess::Suggest, PageAccess::Write]
        .into_iter()
        .find(|one| word(*one) == access)
}

/// What each agent can do with it where it is. Nothing as long as no page is only for some: what
/// all of them can do says it then.
fn of_each(c: &Connection, page: i64) -> Result<Vec<(i64, String)>, CoreError> {
    let is_for_some = "SELECT EXISTS(SELECT 1 FROM settings WHERE key GLOB 'page.only.*')";
    if !c.query_row(is_for_some, [], |r| r.get::<_, bool>(0))? {
        return Ok(Vec::new());
    }
    let crew: Vec<i64> = c
        .prepare_cached("SELECT id FROM crew WHERE trashed_at IS NULL ORDER BY id")?
        .query_map([], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    (crew.into_iter())
        .map(|crew| Ok((crew, rights_of(c, crew, page)?)))
        .collect()
}

/// How `here` says that only some see a page, before who that is.
const ONLY: &str = "only ";

fn has_access(c: &Connection, page: i64, access: &str) -> Result<(), CoreError> {
    let only: BTreeMap<i64, PageAccess> = match access.strip_prefix(ONLY) {
        Some(only) => serde_json::from_str(only)?,
        None => BTreeMap::new(),
    };
    let access = if only.is_empty() { access } else { "none" };
    super::suggest::let_only(c, page, &only.into_iter().collect::<Vec<_>>())?;
    let suggests = access == "suggest";
    c.execute(
        "UPDATE pages SET access=?2 WHERE id=?1",
        params![page, if suggests { "read" } else { access }],
    )?;
    let key = super::suggest::suggest_key(page);
    super::suggest::set(c, &key, suggests.then_some("1"))
}

/// Its position and its own access.
fn here(c: &Connection, page: i64) -> Result<(i64, String), CoreError> {
    let sql = "SELECT position,CASE WHEN access='read' AND EXISTS(SELECT 1 FROM settings
            WHERE key='page.suggest.'||pages.id) THEN 'suggest' ELSE access END
        FROM pages WHERE id=?1";
    let (position, access): (i64, String) =
        c.query_row(sql, [page], |r| Ok((r.get(0)?, r.get(1)?)))?;
    let only: BTreeMap<_, _> = super::suggest::only(c, page)?.into_iter().collect();
    if access == "none" && !only.is_empty() {
        return Ok((position, format!("{ONLY}{}", serde_json::to_string(&only)?)));
    }
    Ok((position, access))
}

/// The page that stands below it in the same list. Nothing if it is the last one.
pub(super) fn next_to(c: &Connection, page: i64) -> Result<Option<i64>, CoreError> {
    Ok(c.query_row(
        "SELECT o.id FROM pages p JOIN pages o ON o.parent_id IS p.parent_id AND o.id<>p.id AND o.emptied_at IS NULL
           AND (p.parent_id IS NOT NULL OR o.project_id IS p.project_id)
           AND (o.position,o.id)>(p.position,p.id)
         WHERE p.id=?1 ORDER BY o.position,o.id LIMIT 1",
        [page],
        |r| r.get(0),
    )
    .optional()?)
}

/// Puts a page back to where it was before a move. What the move did to its access goes back too,
/// unless somebody chose another one since, or more could see or change it than now. A page beside
/// it can have gone since, and then it goes below the others.
pub(crate) fn moved_back(
    tx: &Tx,
    before: &Value,
    after: &Value,
) -> Result<(String, Option<ChangedSince>), CoreError> {
    let page = before["page"].as_i64().unwrap_or_default();
    let parent = before["parent"].as_i64();
    let above = before["above"].as_i64().filter(|id| {
        let still = "SELECT parent_id IS ?2 AND emptied_at IS NULL FROM pages WHERE id=?1";
        tx.conn
            .query_row(still, params![id, parent], |r| r.get(0))
            .unwrap_or(false)
    });
    let (_, access) = here(tx.conn, page)?;
    let was = before["access"].as_str();
    let is_ours = before["access"] != after["access"] && after["access"] == access.as_str();
    let position = before["position"].as_i64();
    put(
        tx,
        page,
        parent,
        above,
        position.map(|at| (at, was.filter(|_| is_ours))),
    )?;
    let name = find(tx.conn, tx.ctx, page, tx.now, false)?.name;
    let kept = if was == Some(here(tx.conn, page)?.1.as_str()) {
        ""
    } else {
        " Who can see it stays as it is now."
    };
    Ok((format!("Moved the page \"{name}\" back.{kept}"), None))
}
