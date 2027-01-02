//! A write always names its base. A rejected proposal is never the current version.
use nonlinear_wire::{PageAction, PageBeside, PageConflict, Settle, WritePage, Wrote, hex};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

use super::compare::{Compared, Fate, Names, Origin, Side, compare, only_line_end};
use super::{PieceKind, Place, join, keep_spelling, pieces, pieces::heading_words, tree::find};
use crate::{Actor, CoreError, Ctx, Store, Tx, store::newest_event, views::shown};

pub(super) struct Version {
    pub number: u32,
    pub sha: String,
    pub text: String,
    pub writers: Vec<String>,
    pub(super) how: String,
    pub(super) author: String,
    pub(super) at: i64,
    pub previous: u32,
}

pub(super) fn version(
    c: &Connection,
    page: i64,
    number: Option<u32>,
) -> Result<Version, CoreError> {
    let mut q = c.prepare_cached(
        "SELECT version,sha,text,writers,author,previous,at,how FROM page_versions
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
        how: r.get(7)?,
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

fn omitted(old: &Version, text: &str) -> (Vec<(String, String)>, u32, u8) {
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
                missing.push((before.parts[i].words.to_owned(), old.writers[i].clone()));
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
        let piece = &old[p.from..p.to];
        // As it is written, or as it reads.
        if let PieceKind::Heading(level) = p.kind
            && (piece.trim_start_matches('#').trim() == name || heading_words(piece) == name)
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

/// The version that a suggestion of the owner's window began from. What the window had can also be a
/// text that never was the page, such as their own words of a moment ago, or one from after a backup.
/// Then it is kept beside the page, as the suggestion itself is, so that nothing of it is lost.
fn began_from(tx: &Tx, page: i64, old: &Version, start: &str) -> Result<Version, CoreError> {
    let sha = hex(&Sha256::digest(start.as_bytes()));
    let known: Option<u32> = tx.conn.query_row(
        "SELECT max(version) FROM page_versions WHERE page_id=?1 AND sha=?2",
        params![page, sha],
        |r| r.get(0),
    )?;
    let number = match known {
        Some(number) => number,
        None => {
            let how = (super::suggest::SUGGESTED, &*tx.ctx.actor.author()?);
            record(tx, page, Some(old), start, how, 0)?
        }
    };
    version(tx.conn, page, Some(number))
}

impl Store {
    pub fn write_page(&self, ctx: &Ctx, w: &WritePage) -> Result<Wrote, CoreError> {
        self.write(ctx, "write_page", w, |tx| {
            let page = w.page;
            let suggests = super::suggest::suggests(&find(tx.conn, ctx, page, tx.now, false)?, ctx, w)?;
            let owner = ctx.actor == Actor::Owner;
            if w.start.is_some() && (!owner || w.from.is_some()) {
                return Err(CoreError::Invalid("Only the owner’s window can send the original text without a hash. Read the page and try again.".into()));
            }
            let old = version(tx.conn, page, None)?;
            let source = match &w.start {
                None => starting(tx, w)?,
                Some(start) if suggests => Some(began_from(tx, page, &old, start)?),
                Some(_) => None,
            };
            let Some(base) = w.start.as_deref().or_else(|| source.as_ref().map(|v| v.text.as_str())) else { return Ok(Wrote::WhichStart) };
            let mut sent = edit(base, w)?;
            if suggests {
                let Some(source) = &source else {
                    return Err(CoreError::Invalid("Read the page again, then suggest the change.".into()));
                };
                if !owner {
                    sent = keep_spelling(base, &sent);
                }
                return super::suggest::add(tx, page, source, &sent, w.why.as_deref());
            }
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
                    let suggestion = super::suggest::add_refused(tx, page, start, &sent, w.why.as_deref())?;
                    let (pieces, writers): (Vec<_>, Vec<_>) = pieces.into_iter().unzip();
                    let writers = writers.into_iter().map(|by| shown(tx.conn, by)).collect::<Result<_, _>>()?;
                    return Ok(Wrote::LeavesOut { pieces, writers, of_the_owner, share, suggestion });
                }
            }
            let joined = if owner { join(base, &sent, &old.text) } else { join(base, &old.text, &sent) };
            if !owner && !joined.places.is_empty() && !w.beside {
                // The first side is the current page. Its last editor may not have written these passages.
                let writers = joined.places.iter().map(|place| {
                    let mut by: Vec<_> = place.parts[0].iter().map(|i| &old.writers[*i]).collect();
                    by.sort_unstable();
                    by.dedup();
                    by.into_iter().map(|name| shown(tx.conn, name.clone())).collect::<Result<Vec<_>, _>>()
                }).collect::<Result<_, _>>()?;
                let places = conflicts(&joined.text, joined.places, &sent);
                let version = save(tx, page, Some(&old), &sent, "not_taken", left)?;
                return Ok(Wrote::Moved { version, places, writers });
            }
            let authors = joined.places.iter().map(|place| {
                if owner {
                    Ok(place.parts[1].first().and_then(|i| old.writers.get(*i)).unwrap_or(&old.author).clone())
                } else {
                    ctx.actor.author()
                }
            }).collect::<Result<Vec<_>, CoreError>>()?;
            let places = conflicts(&joined.text, joined.places, if owner { &old.text } else { &sent });
            let text = joined.text;
            let mut number = None;
            let mut beside = Vec::new();
            if text != old.text || !places.is_empty() {
                let how = if base == old.text { "written" } else { "joined" };
                let v = save(tx, page, Some(&old), &text, how, left)?;
                number = Some(v);
                // An owner's alternative is the previous page, which already has its files.
                // For an agent, remember permission now, before anyone settles the question.
                for (place, other) in places.into_iter().zip(authors) {
                    // Even a number in the starting text may never have belonged to this page.
                    let files = if owner {
                        Vec::new()
                    } else {
                        super::files::may_bring(tx, "", place.text.as_deref().unwrap_or_default())?
                    };
                    let mut place = serde_json::to_value(place)?;
                    place["files"] = json!(files);
                    tx.conn
                        .execute("INSERT INTO page_beside(page_id,version,place,author,at) VALUES(?1,?2,?3,?4,?5)", params![page, v, serde_json::to_string(&place)?, other, tx.now])?;
                    beside.push(tx.conn.last_insert_rowid());
                }
            }
            if !owner {
                super::suggest::went_on(tx, page)?;
            }
            if text == sent && beside.is_empty() {
                super::tree::remember(tx, ctx, page, number.unwrap_or(old.number))?;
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

pub(super) fn line_at(text: &str, at: usize) -> u32 {
    if at == text.len() {
        return count(text.lines().count());
    }
    count(text[..at].bytes().filter(|b| *b == b'\n').count())
}

pub(super) fn line_start(text: &str, line: u32) -> usize {
    if line == 0 {
        return 0;
    }
    text.match_indices('\n')
        .nth(line as usize - 1)
        .map_or(text.len(), |(i, _)| i + 1)
}

// Follow the next surviving piece when a writer deleted the disputed one.
pub(super) fn follows(diff: &Compared, from: usize) -> Option<usize> {
    diff.fates.iter().skip(from).find_map(|fate| match fate {
        Fate::Same(i) | Fate::Moved(i) => Some(*i),
        Fate::Changed(i) => diff.changes[*i].now.first().copied(),
    })
}

pub(super) fn conflicts(text: &str, places: Vec<Place>, second: &str) -> Vec<PageConflict> {
    if places.is_empty() {
        return Vec::new();
    }
    let all = pieces(text);
    let deleted = places.iter().any(|p| p.piece.is_none()).then(|| {
        let before = Side::of(second);
        let after = Side::from_pieces(text, &all);
        let mut names = Names::default();
        (
            compare(&before, &names.of(&before), &after, &names.of(&after)),
            after,
        )
    });
    places
        .into_iter()
        .map(|p| {
            let at = p
                .piece
                .and_then(|n| all.get(n as usize))
                .or_else(|| {
                    let (diff, after) = deleted.as_ref()?;
                    let i = follows(diff, p.parts[1].last()? + 1)?;
                    all.get(after.parts[i].piece as usize)
                })
                .map_or(text.len(), |p| p.from);
            PageConflict {
                line: line_at(text, at),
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
    let author = tx.ctx.actor.author()?;
    let n = record(tx, page, old, text, (how, &author), left)?;
    if how != "not_taken" {
        becomes_current(tx, page, n, text, &author)?;
        // What somebody wrote just now. An older text that comes back opens nothing new.
        if how != "put_back" {
            let before = old.map_or("", |v| v.text.as_str());
            let files = super::files::may_bring(tx, before, text)?;
            super::files::keep(tx.conn, page, &files)?;
        }
    }
    told(tx, page, old, n, how)?;
    Ok(n)
}

pub(super) fn told(
    tx: &Tx,
    page: i64,
    old: Option<&Version>,
    n: u32,
    how: &str,
) -> Result<(), CoreError> {
    let previous = old.map_or(0, |v| v.number);
    tx.event(
        if old.is_none() {
            "page.new"
        } else {
            "page.version"
        },
        None,
        json!({"page":page,"version":previous}),
        json!({"page":page,"version":n,"how":how}),
    )
}

pub(super) fn becomes_current(
    tx: &Tx,
    page: i64,
    n: u32,
    text: &str,
    author: &str,
) -> Result<(), CoreError> {
    super::since::keep_reading(tx, page)?;
    tx.conn.execute("UPDATE pages SET current_version=?2,changed_by=CASE WHEN checked_by<>?3 THEN ?3 ELSE changed_by END WHERE id=?1", params![page, n, author])?;
    links(tx.conn, page, text)
}

/// Keeps a text in the history of its page, without making it the page. `author` can be somebody
/// else than whoever is at it now.
pub(super) fn record(
    tx: &Tx,
    page: i64,
    old: Option<&Version>,
    text: &str,
    (how, author): (&str, &str),
    left: u32,
) -> Result<u32, CoreError> {
    let c = tx.conn;
    let author = author.to_owned();
    let sha = hex(&Sha256::digest(text.as_bytes()));
    let previous = old.map_or("", |v| v.text.as_str());
    let previous_cut = pieces(previous);
    let before = Side::from_pieces(previous, &previous_cut);
    let cut = pieces(text);
    let after = Side::from_pieces(text, &cut);
    let mut names = Names::default();
    let diff = compare(&before, &names.of(&before), &after, &names.of(&after));
    if !matches!(how, "not_taken" | super::suggest::SUGGESTED)
        && let Some(old) = old
    {
        // Keep the question and its answer on the same passage as the page changes.
        for b in beside(c, page)? {
            let mut place = b.place;
            let at = line_start(&old.text, place.line);
            let was = before
                .parts
                .partition_point(|p| previous_cut[p.piece as usize].from < at);
            let now = follows(&diff, was);
            let start = now.map_or(text.len(), |i| cut[after.parts[i].piece as usize].from);
            place.line = line_at(text, start);
            if let Some(mine) = &place.now {
                let end = (at + mine.len()).min(old.text.len());
                let last = before
                    .parts
                    .partition_point(|p| previous_cut[p.piece as usize].from < end);
                let mut mapped = Vec::new();
                for i in was..last {
                    match diff.fates[i] {
                        Fate::Same(j) | Fate::Moved(j) => mapped.push(j),
                        Fate::Changed(j) => {
                            let change = &diff.changes[j];
                            // Never replace a neighboring paragraph that became part of this one.
                            if change.was.first() == Some(&i)
                                && change.was.iter().all(|k| (was..last).contains(k))
                            {
                                mapped.extend_from_slice(&change.now);
                            }
                        }
                    }
                }
                mapped.sort_unstable();
                place.now = match (mapped.first(), mapped.last()) {
                    (Some(&first), Some(&last)) if last - first + 1 == mapped.len() => {
                        let from = cut[after.parts[first].piece as usize].from;
                        let to = cut[after.parts[last].piece as usize].from
                            + after.parts[last].words.len();
                        place.line = line_at(text, from);
                        Some(text[from..to].to_owned())
                    }
                    _ => None,
                };
            }
            c.execute(
                "UPDATE page_beside SET place=json_set(place,'$.line',?2,'$.now',?3) WHERE id=?1",
                params![b.id, place.line, place.now],
            )?;
        }
    }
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
    Ok(n)
}

/// The titles that a text links to.
pub fn linked_names(text: &str) -> Vec<&str> {
    let mut names = Vec::new();
    for rest in text.split("[[").skip(1) {
        let Some((name, _)) = rest.split_once("]]") else {
            continue;
        };
        // The preview also accepts [[Title#Heading|label]].
        let name = name.split(['#', '|']).next().unwrap_or_default().trim();
        if !name.is_empty() && !name.contains('\n') {
            names.push(name);
        }
    }
    names
}

fn links(c: &Connection, page: i64, text: &str) -> Result<(), CoreError> {
    // Keep a resolved number when a target is renamed.
    let names = linked_names(text);
    for name in &names {
        c.execute(
            "INSERT OR IGNORE INTO page_links(page_id,name) VALUES(?1,?2)",
            params![page, name],
        )?;
    }
    c.execute(
        "DELETE FROM page_links WHERE page_id=?1 AND name NOT IN (SELECT value FROM json_each(?2))",
        params![page, serde_json::to_string(&names)?],
    )?;
    resolve_links(c, page, None)
}

// Either end can be written first. A link that already has a target follows it through renames.
// Restoring a parent can bring back many pages. Leave unrelated ambiguous titles alone.
pub(crate) fn resolve_links(
    c: &Connection,
    id: i64,
    restored: Option<crate::TrashKind>,
) -> Result<(), CoreError> {
    use crate::TrashKind;
    let targets = match restored {
        None => "SELECT id,name FROM pages WHERE id=?1",
        Some(TrashKind::Page) => {
            "SELECT id,name FROM live_pages WHERE id=?1
            UNION ALL SELECT p.id,p.name FROM live_pages p JOIN targets t ON p.parent_id=t.id"
        }
        Some(TrashKind::Project) => "SELECT id,name FROM live_pages WHERE project_id=?1",
        Some(TrashKind::Team) => {
            "SELECT id,name FROM live_pages WHERE project_id IN
            (SELECT id FROM projects WHERE team_id=?1)"
        }
        _ => return Ok(()),
    };
    let live = format!("{}, targets(id,name) AS ({targets})", super::tree::LIVE);
    c.execute(
        &format!(
            "{live} UPDATE page_links SET to_page=(
                SELECT CASE WHEN count(*)=1 THEN min(id) END FROM live_pages p
                WHERE p.name=page_links.name AND p.id<>page_links.page_id)
            WHERE to_page IS NULL AND (page_id IN (SELECT id FROM targets) OR name IN (SELECT name FROM targets))"
        ),
        [id],
    )?;
    c.execute(
        &format!(
            "{live} UPDATE text_page_links SET to_page=(
                SELECT CASE WHEN count(*)=1 THEN min(id) END FROM live_pages p
                WHERE p.name=text_page_links.name)
             WHERE to_page IS NULL AND name IN (SELECT name FROM targets)"
        ),
        [id],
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

/// The page without what version `n` did. Nothing if somebody wrote there since.
pub(super) fn taken_back(
    c: &Connection,
    page: i64,
    now: &Version,
    n: u32,
) -> Result<Option<String>, CoreError> {
    let v = version(c, page, Some(n))?;
    let previous = version(c, page, Some(v.previous))?;
    let joined = join(&v.text, &now.text, &previous.text);
    Ok(joined.places.is_empty().then_some(joined.text))
}

/// Puts `other` in the place of `mine` on this line, or there if nothing of it is left. `false` if
/// something else stands there.
pub(super) fn put_in(text: &mut String, line: u32, mine: &str, other: &str) -> bool {
    let at = line_start(text, line);
    if mine.is_empty() {
        if !other.is_empty() {
            let gap = only_line_end(text).unwrap_or("\n").repeat(2);
            if at < text.len() {
                text.insert_str(at, &format!("{other}{gap}"));
            } else {
                if !text.is_empty() {
                    text.push_str(&gap);
                }
                text.push_str(other);
            }
        }
        true
    } else if text[at..].starts_with(mine) {
        text.replace_range(at..at + mine.len(), other);
        true
    } else {
        false
    }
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
            taken_back(tx.conn, page, &old, *n)?.ok_or_else(stale)?
        }
        PageAction::TakeBackSince {
            since,
            places,
            from,
        } if *from == old.sha => {
            super::since::without(tx.conn, page, &old, *since, places)?.ok_or_else(stale)?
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
            // Older alternatives without a record of permission open nothing new.
            let files: String = tx.conn.query_row(
                "SELECT coalesce(place -> 'files','[]') FROM page_beside WHERE id=?1",
                [id],
                |row| row.get(0),
            )?;
            super::files::keep(tx.conn, page, &serde_json::from_str::<Vec<i64>>(&files)?)?;
            let mut text = old.text.clone();
            let mine = b.place.now.unwrap_or_default();
            let mut other = b.place.text.unwrap_or_default();
            if matches!(how, Settle::Both) && !mine.is_empty() {
                let gap = only_line_end(&text).unwrap_or("\n").repeat(2);
                other = if other.is_empty() {
                    mine.clone()
                } else {
                    format!("{mine}{gap}{other}")
                };
            }
            if !put_in(&mut text, b.place.line, &mine, &other) {
                return Err(stale());
            }
            text
        }
        _ => return Err(stale()),
    };
    if text != old.text {
        save(tx, page, Some(&old), &text, "put_back", 0)?;
    }
    Ok(())
}
