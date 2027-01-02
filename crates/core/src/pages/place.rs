//! Where a page lies among the others, and the way back from a move.
use std::collections::BTreeMap;

use nonlinear_wire::{ChangedSince, PageAccess};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use super::tree::{find, word};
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
    let had = all_rights(c, page)?;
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
    if all_rights(c, page)?.exceed(&had) {
        has_access(c, page, &had.as_access()?)?;
    }
    let (position, access) = here(c, page)?;
    let after =
        json!({"page":page,"parent":parent,"above":above,"position":position,"access":access});
    if before != after {
        tx.event("page.move", None, before, after)?;
    }
    Ok(())
}

/// What agents can do with a page where it is, by what it says itself and everything that it lies in.
/// It names nobody who just has no access to the project now: they can get that later.
pub(super) struct Rights {
    /// Everybody who isn't in `only`, also whoever joins the crew next month. In this order they can
    /// do more and more, as in `LIVE`.
    all: String,
    pub(super) only: BTreeMap<i64, PageAccess>,
}

impl Rights {
    /// The most that one of them can do.
    pub(super) fn most(&self) -> &str {
        (self.only.values().map(|one| word(*one))).fold(&self.all, Ord::max)
    }

    pub(super) fn of(&self, crew: i64) -> &str {
        self.only.get(&crew).map_or(&self.all, |one| word(*one))
    }

    pub(super) fn exceed(&self, had: &Rights) -> bool {
        self.all > had.all
            || (self.only.keys().chain(had.only.keys())).any(|&one| self.of(one) > had.of(one))
    }

    /// As a page of its own says it.
    fn as_access(&self) -> Result<String, CoreError> {
        Ok(if self.only.is_empty() {
            self.all.clone()
        } else {
            format!("{ONLY}{}", serde_json::to_string(&self.only)?)
        })
    }
}

pub(super) fn all_rights(c: &Connection, page: i64) -> Result<Rights, CoreError> {
    let mut rights = Rights {
        all: "write".into(),
        only: BTreeMap::new(),
    };
    let up: Vec<i64> = c
        .prepare_cached(
            "WITH RECURSIVE up(id) AS (VALUES(?1) UNION SELECT parent_id FROM pages JOIN up ON pages.id=up.id
               WHERE parent_id IS NOT NULL)
             SELECT id FROM up",
        )?
        .query_map([page], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    for id in up {
        let (_, own) = here(c, id)?;
        if let Some(only) = own.strip_prefix(ONLY) {
            let only: BTreeMap<i64, PageAccess> = serde_json::from_str(only)?;
            rights.only = (only.into_iter())
                .filter_map(|(crew, one)| Some((crew, one.min(named(rights.of(crew))?))))
                .collect();
            rights.all = "none".into();
        } else {
            let most = named(&own);
            rights.only = (rights.only.into_iter())
                .filter_map(|(crew, one)| Some((crew, one.min(most?))))
                .collect();
            rights.all = rights.all.min(own);
        }
    }
    Ok(rights)
}

fn named(access: &str) -> Option<PageAccess> {
    [PageAccess::Read, PageAccess::Suggest, PageAccess::Write]
        .into_iter()
        .find(|one| word(*one) == access)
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
pub(super) fn here(c: &Connection, page: i64) -> Result<(i64, String), CoreError> {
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
