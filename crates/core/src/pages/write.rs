//! A write always names its base. A rejected proposal is never the current version.
use nonlinear_wire::{PageAction, PageBeside, PageConflict, Settle, WritePage, Wrote, hex};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

use super::compare::{Fate, Names, Origin, Side, compare};
use super::{PieceKind, Place, join, keep_spelling, pieces, tree::find};
use crate::{Actor, CoreError, Ctx, Store, Tx, store::newest_event, views::shown};

pub(super) struct Version {
    pub number: u32,
    pub sha: String,
    pub text: String,
    pub writers: Vec<String>,
    pub(super) author: String,
    pub(super) at: i64,
    previous: u32,
}

pub(super) fn version(
    c: &Connection,
    page: i64,
    number: Option<u32>,
) -> Result<Version, CoreError> {
    let mut q = c.prepare_cached(
        "SELECT version,sha,text,writers,author,previous,at FROM page_versions
        JOIN page_texts USING(sha) WHERE page_id=?1 AND version=coalesce(?2,(SELECT current_version FROM pages WHERE id=?1))",
    )?;
    let mut rows = q.query(params![page, number])?;
    let r = rows.next()?.ok_or_else(|| {
        CoreError::NotFound("Version not found. Open Versions and choose another one.".into())
    })?;
    Ok(Version {
        number: r.get(0)?,
        sha: r.get(1)?,
        text: r.get(2)?,
        writers: serde_json::from_str(&r.get::<_, String>(3)?)?,
        author: r.get(4)?,
        previous: r.get(5)?,
        at: r.get(6)?,
    })
}

fn count(n: usize) -> u32 {
    n.try_into().unwrap_or(u32::MAX)
}

fn cuts(text: &str) -> Vec<u32> {
    let mut at = 0;
    pieces(text)
        .into_iter()
        .map(|p| {
            let start = at;
            at += count(
                text[p.from..p.to]
                    .replace("\r\n", "\n")
                    .encode_utf16()
                    .count(),
            );
            start
        })
        .collect()
}

fn omitted(old: &Version, text: &str) -> (Vec<String>, u32, u8) {
    let before = Side::of(&old.text);
    let after = Side::of(text);
    let mut names = Names::default();
    let diff = compare(&before, &names.of(&before), &after, &names.of(&after));
    let mut missing = Vec::new();
    let mut mine = 0;
    for (i, fate) in diff.fates.iter().enumerate() {
        if let Fate::Changed(j) = fate {
            let change = &diff.changes[*j];
            if change.now.len() < change.was.len() {
                missing.push(before.parts[i].words.to_owned());
                if old.writers[i] == "owner" {
                    mine += 1;
                }
            }
        }
    }
    let share = (100 * missing.len() / before.parts.len().max(1))
        .try_into()
        .unwrap_or(100);
    (missing, mine, share)
}

pub(super) fn section(old: &str, name: &str) -> Result<std::ops::Range<usize>, CoreError> {
    let parts = pieces(old);
    let mut found = None;
    for (i, p) in parts.iter().enumerate() {
        if let PieceKind::Heading(level) = p.kind
            && old[p.from..p.to].trim_start_matches('#').trim() == name
        {
            if found.is_some() {
                return Err(CoreError::Invalid(
                    "More than one heading has that name. Write the whole page instead.".into(),
                ));
            }
            let end = parts[i + 1..]
                .iter()
                .find(|q| matches!(q.kind,PieceKind::Heading(n) if n<=level))
                .map_or(old.len(), |q| q.from);
            found = Some((p.to, end));
        }
    }
    let (start, end) = found.ok_or_else(|| {
        CoreError::Invalid("Heading not found. Read the page and try again.".into())
    })?;
    Ok(start..end)
}

fn edit(old: &str, w: &WritePage) -> Result<String, CoreError> {
    let area = match &w.section {
        Some(name) => section(old, name)?,
        None => 0..old.len(),
    };
    let start = if w.append { area.end } else { area.start };
    let end = area.end;
    let text = &w.text;
    let mut result = old[..start].to_owned();
    if !result.is_empty() && !result.ends_with('\n') {
        result.push('\n')
    }
    if w.append && !result.is_empty() && !result.ends_with("\n\n") {
        result.push('\n')
    }
    result.push_str(text);
    if end < old.len() && !result.ends_with('\n') {
        result.push('\n')
    }
    result.push_str(&old[end..]);
    Ok(result)
}

fn starting(tx: &Tx, w: &WritePage) -> Result<Option<Version>, CoreError> {
    let n = match tx.ctx.actor {
        Actor::Crew(_) => tx
            .conn
            .query_row(
                "SELECT version FROM page_reads WHERE session_id=?1 AND page_id=?2",
                params![tx.ctx.session, w.page],
                |r| r.get(0),
            )
            .optional()?,
        _ => tx.conn.query_row(
            "SELECT max(version) FROM page_versions WHERE page_id=?1 AND sha=?2",
            params![w.page, w.from],
            |r| r.get(0),
        )?,
    };
    let Some(n) = n else { return Ok(None) };
    let v = version(tx.conn, w.page, Some(n))?;
    Ok((w.from.as_ref().is_none_or(|s| *s == v.sha)).then_some(v))
}

impl Store {
    pub fn write_page(&self, ctx: &Ctx, w: &WritePage) -> Result<Wrote, CoreError> {
        self.write(ctx, "write_page", w, |tx| {
            let page = w.page;
            find(tx.conn, ctx, page, tx.now, true)?;
            let owner = ctx.actor == Actor::Owner;
            if w.start.is_some() && (!owner || w.from.is_some()) {
                return Err(CoreError::Invalid("Only the owner's window can send a starting text, without a hash. Read the page and try again.".into()));
            }
            let old = version(tx.conn, page, None)?;
            let source = if w.start.is_none() { starting(tx, w)? } else { None };
            let Some(base) = w.start.as_deref().or_else(|| source.as_ref().map(|v| v.text.as_str())) else { return Ok(Wrote::WhichStart) };
            let mut sent = edit(base, w)?;
            if sent == base {
                let differs = old.text != w.text;
                return Ok(Wrote::Done {
                    at: newest_event(tx.conn)?,
                    version: None,
                    sha: old.sha,
                    cuts: (w.cuts && differs).then(|| [cuts(&w.text), cuts(&old.text)]),
                    text: differs.then_some(old.text),
                    beside: Vec::new(),
                });
            }
            let mut left = 0;
            if !owner && let Some(start) = &source {
                sent = keep_spelling(base, &sent);
                let (pieces, of_the_owner, share) = omitted(start, &sent);
                left = of_the_owner;
                if !w.take_out && (of_the_owner > 0 || share >= 33) {
                    save(tx, page, Some(&old), &sent, "not_taken", left)?;
                    return Ok(Wrote::LeavesOut { pieces, of_the_owner, share });
                }
            }
            let joined = if owner { join(base, &sent, &old.text) } else { join(base, &old.text, &sent) };
            let places = conflicts(&joined.text, joined.places);
            if !owner && !places.is_empty() && !w.beside {
                let version = save(tx, page, Some(&old), &sent, "not_taken", left)?;
                return Ok(Wrote::Moved { version, places });
            }
            let text = joined.text;
            let mut number = None;
            let mut beside = Vec::new();
            if text != old.text || !places.is_empty() {
                let how = if base == old.text { "written" } else { "joined" };
                let v = save(tx, page, Some(&old), &text, how, left)?;
                number = Some(v);
                let other = if owner { old.author.clone() } else { ctx.actor.author()? };
                for place in places {
                    tx.conn
                        .execute("INSERT INTO page_beside(page_id,version,place,author,at) VALUES(?1,?2,?3,?4,?5)", params![page, v, serde_json::to_string(&place)?, other, tx.now])?;
                    beside.push(tx.conn.last_insert_rowid());
                }
            }
            let differs = text != w.text;
            Ok(Wrote::Done {
                at: newest_event(tx.conn)?,
                version: number,
                sha: hex(&Sha256::digest(text.as_bytes())),
                cuts: (w.cuts && differs).then(|| [cuts(&w.text), cuts(&text)]),
                text: differs.then_some(text),
                beside,
            })
        })
    }
}

fn conflicts(text: &str, places: Vec<Place>) -> Vec<PageConflict> {
    if places.is_empty() {
        return Vec::new();
    }
    let all = pieces(text);
    places
        .into_iter()
        .map(|p| {
            let at = p
                .piece
                .and_then(|n| all.get(n as usize))
                .map_or(text.len(), |p| p.from);
            PageConflict {
                line: count(text[..at].bytes().filter(|b| *b == b'\n').count()),
                was: p.was,
                now: p.first,
                text: p.second,
            }
        })
        .collect()
}

pub(super) fn save(
    tx: &Tx,
    page: i64,
    old: Option<&Version>,
    text: &str,
    how: &str,
    left: u32,
) -> Result<u32, CoreError> {
    let c = tx.conn;
    let author = tx.ctx.actor.author()?;
    let sha = hex(&Sha256::digest(text.as_bytes()));
    let before = Side::of(old.map_or("", |v| v.text.as_str()));
    let after = Side::of(text);
    let mut names = Names::default();
    let diff = compare(&before, &names.of(&before), &after, &names.of(&after));
    let writers: Vec<_> = diff
        .origins
        .iter()
        .map(|o| match (o, old) {
            (Origin::Same(i) | Origin::Moved(i), Some(v)) => &v.writers[*i],
            _ => &author,
        })
        .collect();
    let changes = diff.changes.len()
        + diff
            .origins
            .iter()
            .filter(|o| matches!(o, Origin::New))
            .count();
    c.execute(
        "INSERT OR IGNORE INTO page_texts(sha,text) VALUES(?1,?2)",
        params![sha, text],
    )?;
    let n: u32 = c.query_row(
        "SELECT coalesce(max(version),0)+1 FROM page_versions WHERE page_id=?1",
        [page],
        |r| r.get(0),
    )?;
    let previous = old.map_or(0, |v| v.number);
    c.execute(
        "INSERT INTO page_versions(page_id,version,sha,writers,author,at,session_id,how,previous,places,left_out)
        VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)",
        params![page, n, sha, serde_json::to_string(&writers)?, author, tx.now, tx.ctx.session, how, previous, count(changes), left],
    )?;
    if how != "not_taken" {
        c.execute("UPDATE pages SET current_version=?2,changed_by=CASE WHEN checked_by<>?3 THEN ?3 ELSE changed_by END WHERE id=?1", params![page, n, author])?;
        links(c, page, text)?;
    }
    tx.event(
        if old.is_none() {
            "page.new"
        } else {
            "page.version"
        },
        None,
        json!({"page":page,"version":previous}),
        json!({"page":page,"version":n,"how":how}),
    )?;
    Ok(n)
}

fn links(c: &Connection, page: i64, text: &str) -> Result<(), CoreError> {
    // Keep a resolved number when a target is renamed.
    let mut names = Vec::new();
    for rest in text.split("[[").skip(1) {
        let Some((name, _)) = rest.split_once("]]") else {
            continue;
        };
        // The preview also accepts [[Title#Heading|label]].
        let name = name.split(['#', '|']).next().unwrap_or_default().trim();
        if name.is_empty() || name.contains('\n') {
            continue;
        }
        names.push(name);
        c.execute(
            &format!(
                "{} INSERT OR IGNORE INTO page_links(page_id,name,to_page) VALUES(?1,?2,
            (SELECT CASE WHEN count(*)=1 THEN min(id) END FROM live_pages WHERE name=?2 AND id<>?1))",
                super::tree::LIVE
            ),
            params![page, name],
        )?;
    }
    c.execute(
        "DELETE FROM page_links WHERE page_id=?1 AND name NOT IN (SELECT value FROM json_each(?2))",
        params![page, serde_json::to_string(&names)?],
    )?;
    Ok(())
}

pub(super) fn beside(c: &Connection, page: i64) -> Result<Vec<PageBeside>, CoreError> {
    let mut q = c.prepare("SELECT id,place,author,at FROM page_beside WHERE page_id=?1 AND settled IS NULL ORDER BY id")?;
    let mut rows = q.query([page])?;
    let mut out = Vec::new();
    while let Some(r) = rows.next()? {
        out.push(PageBeside {
            id: r.get(0)?,
            place: serde_json::from_str(&r.get::<_, String>(1)?)?,
            author: shown(c, r.get(2)?)?,
            at: r.get(3)?,
        });
    }
    Ok(out)
}

pub(super) fn change(tx: &Tx, page: i64, action: &PageAction) -> Result<(), CoreError> {
    let old = version(tx.conn, page, None)?;
    let stale =
        || CoreError::Invalid("The page changed. Review the latest version and try again.".into());
    let text = match action {
        PageAction::PutBack { version: n, from } if *from == old.sha => {
            version(tx.conn, page, Some(*n))?.text
        }
        PageAction::TakeBack { version: n } => {
            let v = version(tx.conn, page, Some(*n))?;
            let previous = version(tx.conn, page, Some(v.previous))?;
            let joined = join(&v.text, &old.text, &previous.text);
            if !joined.places.is_empty() {
                return Err(stale());
            }
            joined.text
        }
        PageAction::Settle { id, how, from } if *from == old.sha => {
            let b = beside(tx.conn, page)?
                .into_iter()
                .find(|b| b.id == *id)
                .ok_or_else(stale)?;
            tx.conn.execute(
                "UPDATE page_beside SET settled=?2 WHERE id=?1",
                params![id, tx.now],
            )?;
            tx.event(
                "page.settle",
                None,
                Value::Null,
                json!({"page":page,"id":id,"how":how}),
            )?;
            if matches!(how, Settle::Leave) {
                return Ok(());
            }
            let mut text = old.text.clone();
            let mine = b.place.now.unwrap_or_default();
            let other = b.place.text.unwrap_or_default();
            let replacement =
                if matches!(how, Settle::Both) && !mine.is_empty() && !other.is_empty() {
                    format!("{mine}\n\n{other}")
                } else if matches!(how, Settle::Both) && other.is_empty() {
                    mine.clone()
                } else {
                    other
                };
            if mine.is_empty() {
                if !text.is_empty() {
                    text.push_str("\n\n")
                }
                text.push_str(&replacement);
            } else {
                let mut hits = text.match_indices(&mine).filter(|(i, _)| {
                    (*i == 0 || text[..*i].ends_with('\n'))
                        && (i + mine.len() == text.len()
                            || text[i + mine.len()..].starts_with(['\r', '\n']))
                });
                let (at, _) = hits.next().ok_or_else(stale)?;
                if hits.next().is_some() {
                    return Err(stale());
                }
                text.replace_range(at..at + mine.len(), &replacement);
            }
            text
        }
        _ => return Err(stale()),
    };
    save(tx, page, Some(&old), &text, "put_back", 0)?;
    Ok(())
}
