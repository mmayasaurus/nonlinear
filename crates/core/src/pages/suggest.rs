//! Changes that somebody suggests for a page. Each is a thread beside the page, as a note is, with
//! a text of its own in the page's history that never becomes the page by itself. Accepting one is
//! the join that saving a page uses. Nothing of it is ever taken away: what was declined, withdrawn
//! or changed stays in the thread and in the history.
use std::collections::{BTreeMap, BTreeSet};
use std::ops::Range;

use comrak::nodes::{NodeLinkReferenceDefinition, NodeValue};
use comrak::{Arena, parse_document};
use nonlinear_wire::{
    AnswerSuggestions, NoteReply, PageAccess, PageConflict, PageHow, PageLine, PageMark,
    PageSuggestions, SuggestedMark, SuggestedPlace, SuggestionAnswer, SuggestionDecided,
    SuggestionEnd, SuggestionSkipped, SuggestionStays, SuggestionView, SuggestionsAnswered,
    SuggestionsOf, WritePage, Wrote,
};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use super::compare::{Fate, Names, Origin, Side, compare};
use super::pieces::{cut, options};
use super::write::{self, Version, conflicts, follows, line_at, version};
use super::{files, join, pieces, side_by_side::stretches, tree::find, words::words_of};
use crate::{Actor, CoreError, Ctx, InboxKind, Store, Tx, views::shown};

/// How its text stands in the history. `tree.rs` leaves these out of Versions and of who wrote last.
pub(super) const SUGGESTED: &str = "suggested";

/// What makes a note of a page a suggestion.
pub(crate) const IS_ONE: &str = "pin_kind='page' AND pin ->> '$.suggestion' IS NOT NULL";

/// From so many pieces on, a change of more than half the page is shown beside it as a whole.
const BIG: usize = 4;

/// Two texts of more words than this aren't searched for a word that was replaced in both.
const LONG: usize = 2000;

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Ended {
    how: SuggestionEnd,
    by: String,
    at: i64,
    why: Option<String>,
    version: Option<u32>,
}

/// What stands in the `pin` of its note, under `suggestion`.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct Pin {
    /// The version that it changes, and the one with its text.
    base: u32,
    text: u32,
    /// The files that its writers could open. Accepting it opens no others.
    files: Vec<i64>,
    /// Who changed its words besides its author, and the shifts of all of them.
    helped: Vec<String>,
    sessions: Vec<String>,
    /// A write that would have left out too much.
    refused: bool,
    ended: Option<Ended>,
}

struct Kept {
    id: i64,
    page: i64,
    author: String,
    at: i64,
    why: String,
    pin: Pin,
}

fn missing() -> CoreError {
    CoreError::NotFound("Suggestion not found. Check its number and try again.".into())
}

const COLUMNS: &str = "SELECT id,pin_ref,author,at,body,pin -> '$.suggestion' FROM notes";

fn kept(r: &rusqlite::Row) -> Result<Kept, CoreError> {
    Ok(Kept {
        id: r.get(0)?,
        page: r.get(1)?,
        author: r.get(2)?,
        at: r.get(3)?,
        why: r.get(4)?,
        pin: serde_json::from_str(&r.get::<_, String>(5)?)?,
    })
}

fn one(c: &Connection, id: i64) -> Result<Kept, CoreError> {
    let sql = format!("{COLUMNS} WHERE id=?1 AND trashed_at IS NULL AND {IS_ONE}");
    let mut statement = c.prepare_cached(&sql)?;
    let mut rows = statement.query([id])?;
    kept(rows.next()?.ok_or_else(missing)?)
}

fn waiting(c: &Connection, page: i64) -> Result<Vec<Kept>, CoreError> {
    let sql = format!(
        "{COLUMNS} WHERE {IS_ONE} AND pin_ref=?1 AND state='open' AND trashed_at IS NULL ORDER BY id"
    );
    let mut statement = c.prepare_cached(&sql)?;
    let mut rows = statement.query([page])?;
    let mut all = Vec::new();
    while let Some(row) = rows.next()? {
        all.push(kept(row)?);
    }
    Ok(all)
}

pub(super) fn how_many(c: &Connection, page: i64) -> Result<u32, CoreError> {
    let sql = format!(
        "SELECT count(*) FROM notes WHERE {IS_ONE} AND pin_ref=?1 AND state='open' AND trashed_at IS NULL"
    );
    Ok(c.prepare_cached(&sql)?.query_row([page], |r| r.get(0))?)
}

fn pinned(pin: &Pin) -> Result<String, CoreError> {
    Ok(json!({ "suggestion": serde_json::to_value(pin)? }).to_string())
}

// ---- Rights. Everything asks here, for each answer anew. ----

pub(crate) fn suggest_key(page: i64) -> String {
    format!("page.suggest.{page}")
}

fn decide_key(page: i64) -> String {
    format!("page.decide.{page}")
}

pub(super) fn setting(c: &Connection, key: &str) -> Result<Option<String>, CoreError> {
    Ok(c.prepare_cached("SELECT value FROM settings WHERE key=?1")?
        .query_row([key], |r| r.get(0))
        .optional()?)
}

pub(super) fn set(c: &Connection, key: &str, value: Option<&str>) -> Result<(), CoreError> {
    match value {
        Some(value) => c.execute(
            "INSERT OR REPLACE INTO settings(key,value) VALUES(?1,?2)",
            [key, value],
        )?,
        None => c.execute("DELETE FROM settings WHERE key=?1", [key])?,
    };
    Ok(())
}

pub(super) fn let_decide(c: &Connection, page: i64, crew: &[i64]) -> Result<(), CoreError> {
    let value = serde_json::to_string(crew)?;
    set(
        c,
        &decide_key(page),
        (!crew.is_empty()).then_some(value.as_str()),
    )
}

/// The numbers of the agents that the owner lets decide here.
pub(super) fn deciders(c: &Connection, page: i64) -> Result<Vec<i64>, CoreError> {
    let Some(kept) = setting(c, &decide_key(page))? else {
        return Ok(Vec::new());
    };
    Ok(serde_json::from_str(&kept)?)
}

/// Who sees the page, if only some do. The page itself says "none" then.
pub(super) fn let_only(
    c: &Connection,
    page: i64,
    only: &[(i64, PageAccess)],
) -> Result<(), CoreError> {
    let value = serde_json::to_string(&only.iter().copied().collect::<BTreeMap<_, _>>())?;
    set(
        c,
        &format!("page.only.{page}"),
        (!only.is_empty()).then_some(value.as_str()),
    )
}

pub(super) fn only(c: &Connection, page: i64) -> Result<Vec<(i64, PageAccess)>, CoreError> {
    let Some(kept) = setting(c, &format!("page.only.{page}"))? else {
        return Ok(Vec::new());
    };
    let kept: BTreeMap<i64, PageAccess> = serde_json::from_str(&kept)?;
    Ok(kept.into_iter().collect())
}

/// Whoever is retired decides nowhere any more, and back in the crew only once the owner says so.
pub(crate) fn decides_no_more(c: &Connection, crew: i64) -> Result<(), CoreError> {
    c.execute(
        "UPDATE settings SET value=(SELECT json_group_array(one.value) FROM json_each(settings.value) one WHERE one.value<>?1)
         WHERE key GLOB 'page.decide.*' AND ?1 IN (SELECT one.value FROM json_each(settings.value) one)",
        [crew],
    )?;
    // The page stays one for some, also once nobody of them is left: never for all.
    c.execute(
        "UPDATE settings SET value=json_remove(value,'$.\"'||?1||'\"') WHERE key GLOB 'page.only.*'",
        [crew],
    )?;
    Ok(())
}

fn may_suggest(line: &PageLine, actor: Actor) -> bool {
    match actor {
        Actor::Owner => true,
        Actor::Crew(_) => line.suggests || !line.only_owner_writes,
        Actor::System | Actor::ReadOnly => false,
    }
}

/// Whether this write becomes a suggestion. Refuses whoever may not even suggest.
pub(super) fn suggests(line: &PageLine, ctx: &Ctx, w: &WritePage) -> Result<bool, CoreError> {
    if !may_suggest(line, ctx.actor) {
        return Err(super::tree::only_the_owner_writes(line));
    }
    Ok(w.suggest == Some(true) || (ctx.actor != Actor::Owner && line.suggests))
}

/// A reply in the thread of a suggestion is for whoever can suggest here, and about the words that
/// they have read: `read` is its `revision`.
pub(crate) fn may_reply(
    c: &Connection,
    ctx: &Ctx,
    id: i64,
    read: Option<&str>,
    now: i64,
) -> Result<(), CoreError> {
    let of = one(c, id)?;
    let line = find(c, ctx, of.page, now, false)?;
    if !may_suggest(&line, ctx.actor) {
        return Err(super::tree::only_the_owner_writes(&line));
    }
    match read {
        Some(read) if read == of.pin.text.to_string() => Ok(()),
        Some(_) => Err(CoreError::Invalid(
            "This suggestion was edited meanwhile. Read it again, then send your reply.".into(),
        )),
        None => Err(CoreError::Invalid(
            "Say which revision of the suggestion you read.".into(),
        )),
    }
}

/// Why this one may not decide on a suggestion. Nothing if they may.
fn no_say(
    c: &Connection,
    ctx: &Ctx,
    line: &PageLine,
    of: &Kept,
) -> Result<Option<&'static str>, CoreError> {
    let crew = match ctx.actor {
        Actor::Owner => return Ok(None),
        Actor::Crew(crew) => crew,
        Actor::System | Actor::ReadOnly => return Ok(Some("You can’t answer this.")),
    };
    if !may_suggest(line, ctx.actor) || !deciders(c, line.id)?.contains(&crew) {
        return Ok(Some(
            "You can’t decide on suggestions for this page. The owner chooses who can.",
        ));
    }
    let me = ctx.actor.author()?;
    if of.author == me || of.pin.helped.contains(&me) {
        return Ok(Some(
            "You wrote this suggestion or helped with it, so somebody else has to decide.",
        ));
    }
    let Some(session) = &ctx.session else {
        return Ok(Some("Sign on first, then decide."));
    };
    // Another name in the same run is the same agent.
    let same_run = c
        .prepare_cached(
            "SELECT 1 FROM session_runs mine JOIN session_runs theirs USING(run)
             WHERE mine.session_id=?1 AND theirs.session_id IN (SELECT value FROM json_each(?2))",
        )?
        .exists(params![session, serde_json::to_string(&of.pin.sessions)?])?;
    Ok(same_run.then_some(
        "This suggestion is from the same run as yours, so somebody else has to decide.",
    ))
}

// ---- What changed between two texts ----

/// Bytes of the older text, and what stands there in the newer one.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct Hunk {
    pub was: Range<usize>,
    pub now: Range<usize>,
}

/// The passages that differ, each as large as it has to be, and how many pieces of the older text
/// are in them. All of them put into the older text give the newer one, byte for byte.
pub(super) fn hunks(old: &str, new: &str) -> (Vec<Hunk>, usize, usize) {
    let cuts = [pieces(old), pieces(new)];
    let sides = [
        Side::from_pieces(old, &cuts[0]),
        Side::from_pieces(new, &cuts[1]),
    ];
    let at = |side: usize, part: usize| {
        let part = &sides[side].parts[part];
        let from = cuts[side][part.piece as usize].from;
        from..from + part.words.len()
    };
    let mut names = Names::default();
    let keys = [names.of(&sides[0]), names.of(&sides[1])];
    let diff = compare(&sides[0], &keys[0], &sides[1], &keys[1]);
    let mut found = Vec::new();
    let (mut from, mut stayed) = ((0, 0), 0);
    let mut last = None;
    let mut between = |from: (usize, usize), to: (usize, usize)| {
        let (a, b) = (&old[from.0..to.0], &new[from.1..to.1]);
        if a == b {
            return;
        }
        // Blank lines that both have around it belong to neither.
        let blank = |text: &str| text.len() - text.trim_start_matches(['\n', '\r']).len();
        let mut start = a
            .bytes()
            .zip(b.bytes())
            .take_while(|(x, y)| x == y)
            .count()
            .min(blank(a));
        while !(a.is_char_boundary(start) && b.is_char_boundary(start)) {
            start -= 1;
        }
        let (a, b) = (&a[start..], &b[start..]);
        let blank = |text: &str| text.len() - text.trim_end_matches(['\n', '\r']).len();
        let end = a
            .bytes()
            .rev()
            .zip(b.bytes().rev())
            .take_while(|(x, y)| x == y)
            .count()
            .min(blank(a))
            .min(blank(b));
        found.push(Hunk {
            was: from.0 + start..to.0 - end,
            now: from.1 + start..to.1 - end,
        });
    };
    for (i, fate) in diff.fates.iter().enumerate() {
        let j = match *fate {
            Fate::Same(j) => j,
            // One piece for another is a passage by itself, also right beside a new one.
            Fate::Changed(n) if diff.changes[n].is_one_for_one() => diff.changes[n].now[0],
            _ => continue,
        };
        let (was, now) = (at(0, i), at(1, j));
        let is_same = old[was.clone()] == new[now.clone()];
        // The number of a point can differ, and then it isn't the same here.
        if last.is_some_and(|last| j <= last) || (!is_same && matches!(fate, Fate::Same(_))) {
            continue;
        }
        between(from, (was.start, now.start));
        from = (was.end, now.end);
        last = Some(j);
        if is_same {
            stayed += 1;
        } else {
            between((was.start, now.start), from);
        }
    }
    between(from, (old.len(), new.len()));
    let all = sides[0].parts.len();
    (found, all - stayed, all)
}

/// The older text with these passages changed. They are in order.
pub(super) fn with<'t>(
    old: &str,
    changes: impl Iterator<Item = (&'t Range<usize>, &'t str)>,
) -> String {
    let mut text = String::new();
    let mut from = 0;
    for (was, now) in changes {
        text.push_str(&old[from..was.start]);
        text.push_str(now);
        from = was.end;
    }
    text.push_str(&old[from..]);
    text
}

/// Short words that were put in the place of others, such as a new name, and labels of footnotes
/// that came or went: what makes two changes one.
fn ties(was: &str, now: &str) -> BTreeSet<String> {
    let (a, b): (Vec<&str>, Vec<&str>) = (words_of(was).collect(), words_of(now).collect());
    let mut found = BTreeSet::new();
    for (text, other) in [(now, was), (was, now)] {
        found.extend(
            text.split("[^")
                .skip(1)
                .filter_map(|rest| rest.split_once(']'))
                .map(|(label, _)| format!("[^{label}]"))
                .filter(|label| !other.contains(label.as_str())),
        );
    }
    if a.is_empty() || b.is_empty() || a.len().max(b.len()) > LONG {
        return found;
    }
    let mut same = vec![vec![0u16; b.len() + 1]; a.len() + 1];
    for i in (0..a.len()).rev() {
        for j in (0..b.len()).rev() {
            same[i][j] = if a[i] == b[j] {
                same[i + 1][j + 1] + 1
            } else {
                same[i + 1][j].max(same[i][j + 1])
            };
        }
    }
    let (mut i, mut j) = (0, 0);
    while i < a.len() || j < b.len() {
        let (i0, j0) = (i, j);
        while (i < a.len() || j < b.len()) && (i == a.len() || j == b.len() || a[i] != b[j]) {
            if j == b.len() || (i < a.len() && same[i + 1][j] >= same[i][j + 1]) {
                i += 1;
            } else {
                j += 1;
            }
        }
        // A whole sentence written anew isn't a name.
        if i > i0 && j > j0 && i - i0 + j - j0 <= 8 {
            let (old, new) = (a[i0..i].join(" "), b[j0..j].join(" "));
            found.insert(format!("{old} > {new}").to_lowercase());
        }
        (i, j) = (i + 1, j + 1);
    }
    found
}

/// What each label stands for, for links such as `[text][label]`, by the label as Markdown compares
/// it. Of two the first one counts. And where the properties at the top of the page end.
fn definitions(text: &str) -> (BTreeMap<String, NodeLinkReferenceDefinition>, usize) {
    let (arena, mut found, mut head) = (Arena::new(), BTreeMap::new(), 0);
    for node in parse_document(&arena, text, &options()).descendants() {
        match &node.data().value {
            NodeValue::LinkReferenceDefinition(one) => {
                found
                    .entry(one.normalized_label.clone())
                    .or_insert_with(|| (**one).clone());
            }
            NodeValue::FrontMatter(words) if text.starts_with(words.as_str()) => head = words.len(),
            _ => (),
        }
    }
    (found, head)
}

/// Where these labels are defined in a text, and where links or pictures go by them. Code isn't read
/// as a link. A link doesn't say by which label it found its address, so each label gets an address
/// of its own here, from a definition before all others.
fn labeled(
    text: &str,
    head: usize,
    labels: &[&NodeLinkReferenceDefinition],
) -> Vec<(Range<usize>, String)> {
    const OURS: &str = "nonlinear-label:";
    let (before, after) = text.split_at(head);
    let ours: String = (labels.iter().enumerate())
        .map(|(i, one)| format!("[{}]: {OURS}{i}\n", one.label))
        .collect();
    let text = format!("{before}{ours}\n{after}");
    let (arena, mut found) = (Arena::new(), Vec::new());
    let page = parse_document(&arena, &text, &options());
    let pieces = cut(&text, page, |piece, node| match &node.data().value {
        NodeValue::LinkReferenceDefinition(one) => {
            found.push((piece, one.normalized_label.clone()));
        }
        NodeValue::Paragraph | NodeValue::Heading(_) | NodeValue::TableRow(_) => {
            for inner in node.descendants() {
                if let NodeValue::Link(link) | NodeValue::Image(link) = &inner.data().value
                    && let Some(number) = link.url.strip_prefix(OURS)
                    && let Some(one) = number.parse().ok().and_then(|n: usize| labels.get(n))
                {
                    found.push((piece, one.normalized_label.clone()));
                }
            }
        }
        _ => (),
    });
    let added = ours.len() + 1;
    (found.into_iter())
        .filter(|(piece, _)| pieces[*piece].from >= head + added)
        .map(|(piece, label)| (pieces[piece].from - added..pieces[piece].to - added, label))
        .collect()
}

/// For each change the labels in it that stand for something else afterwards, came or went.
fn labels_in(base: &str, sent: &str, all: &[Hunk]) -> Vec<BTreeSet<String>> {
    let mut found = vec![BTreeSet::new(); all.len()];
    let ((was, was_head), (now, now_head)) = (definitions(base), definitions(sent));
    let says = |one: Option<&NodeLinkReferenceDefinition>| {
        one.map(|one| (one.url.clone(), one.title.clone()))
    };
    let other: BTreeMap<_, _> = (was.iter().chain(&now))
        .filter(|(label, _)| says(was.get(*label)) != says(now.get(*label)))
        .collect();
    if other.is_empty() {
        return found;
    }
    let labels: Vec<_> = other.values().copied().collect();
    let places = [
        labeled(base, was_head, &labels),
        labeled(sent, now_head, &labels),
    ];
    for (hunk, found) in all.iter().zip(&mut found) {
        for (range, places) in [&hunk.was, &hunk.now].into_iter().zip(&places) {
            let its = (places.iter()).filter(|(at, label)| {
                other.contains_key(label) && at.start < range.end && range.start < at.end
            });
            found.extend(its.map(|(_, label)| format!("[{label}]")));
        }
    }
    found
}

/// The suggestions in one write: changes that only make sense together stay together.
fn split(base: &str, sent: &str) -> Vec<String> {
    let (all, changed, pieces) = hunks(base, sent);
    if all.len() < 2 || is_big(changed, pieces) {
        return vec![sent.to_owned()];
    }
    let texts: Vec<[&str; 2]> = all
        .iter()
        .map(|h| [base[h.was.clone()].trim(), sent[h.now.clone()].trim()])
        .collect();
    let ties: Vec<_> = (texts.iter().zip(labels_in(base, sent, &all)))
        .map(|([was, now], labels)| &ties(was, now) | &labels)
        .collect();
    let mut group: Vec<usize> = (0..all.len()).collect();
    for i in 0..all.len() {
        for j in 0..i {
            let ([was, now], [was_there, now_there]) = (texts[i], texts[j]);
            // Carried to another place, or nothing but blank lines beside the one before.
            let moved = (!was.is_empty() && now_there.contains(was))
                || (!was_there.is_empty() && now.contains(was_there));
            let blank = j + 1 == i
                && ((was.is_empty() && now.is_empty())
                    || (was_there.is_empty() && now_there.is_empty()));
            if moved || blank || !ties[i].is_disjoint(&ties[j]) {
                let (from, to) = (group[i], group[j]);
                group
                    .iter_mut()
                    .filter(|g| **g == from)
                    .for_each(|g| *g = to);
            }
        }
    }
    let mut seen = Vec::new();
    for &g in &group {
        if !seen.contains(&g) {
            seen.push(g);
        }
    }
    seen.iter()
        .map(|g| {
            let its = all.iter().zip(&group).filter(|(_, of)| *of == g);
            with(base, its.map(|(h, _)| (&h.was, &sent[h.now.clone()])))
        })
        .collect()
}

fn is_big(changed: usize, pieces: usize) -> bool {
    changed >= BIG && changed * 2 > pieces
}

// ---- Against the page as it is now ----

/// The page with a suggestion in it, by the join of every save. At `places` the page says something
/// else since, and has its own words in `text`.
struct Merged {
    text: String,
    places: Vec<PageConflict>,
}

fn merge(base: &str, now: &str, suggested: &str) -> Merged {
    let joined = join(base, now, suggested);
    let places = conflicts(&joined.text, joined.places, suggested);
    Merged {
        text: joined.text,
        places,
    }
}

fn merged(c: &Connection, of: &Kept, now: &Version) -> Result<Merged, CoreError> {
    let base = version(c, of.page, Some(of.pin.base))?;
    let text = version(c, of.page, Some(of.pin.text))?;
    Ok(merge(&base.text, &now.text, &text.text))
}

/// Keeps what a write would change beside the page, and says under which numbers.
pub(super) fn add(
    tx: &Tx,
    page: i64,
    base: &Version,
    sent: &str,
    why: Option<&str>,
) -> Result<Wrote, CoreError> {
    let why = said(why)?;
    if sent == base.text {
        return Ok(Wrote::Suggested {
            ids: vec![],
            no_why: false,
        });
    }
    let (ids, no_why) = keep(tx, page, base, split(&base.text, sent), why, false)?;
    Ok(Wrote::Suggested { ids, no_why })
}

/// A write that left out too much waits here too, as one, until its writer goes on with it.
pub(super) fn add_refused(
    tx: &Tx,
    page: i64,
    base: &Version,
    sent: &str,
    why: Option<&str>,
) -> Result<i64, CoreError> {
    let why = said(why)?;
    let (ids, _) = keep(tx, page, base, vec![sent.to_owned()], why, true)?;
    Ok(ids.first().copied().unwrap_or(0))
}

/// Its writer has now written the page after all.
pub(super) fn went_on(tx: &Tx, page: i64) -> Result<(), CoreError> {
    let_go_of_refused(tx, page, "Its author saved the page after all.")
}

fn let_go_of_refused(tx: &Tx, page: i64, why: &str) -> Result<(), CoreError> {
    let me = tx.ctx.actor.author()?;
    for one in waiting(tx.conn, page)? {
        if one.pin.refused && one.author == me {
            end(tx, one, SuggestionEnd::Withdrawn, Some(why), None)?;
        }
    }
    Ok(())
}

fn said(why: Option<&str>) -> Result<&str, CoreError> {
    let why = why.unwrap_or_default().trim();
    crate::sizes::at_most(
        crate::sizes::WHOLE,
        why,
        "The reason",
        "Say why in one line.",
    )?;
    Ok(why)
}

fn keep(
    tx: &Tx,
    page: i64,
    base: &Version,
    texts: Vec<String>,
    why: &str,
    refused: bool,
) -> Result<(Vec<i64>, bool), CoreError> {
    let c = tx.conn;
    let author = tx.ctx.actor.author()?;
    let now = version(c, page, None)?;
    // Whoever writes on and sends the page again sends what waits already along.
    let mut mine = Vec::new();
    for one in waiting(c, page)? {
        if one.author == author {
            let it = merged(c, &one, &now)?;
            mine.push((one, it));
        }
    }
    let (mut ids, mut is_new, mut no_why) = (Vec::new(), false, false);
    for text in texts {
        let it = merge(&base.text, &now.text, &text);
        if it.places.is_empty() && it.text == now.text {
            continue;
        }
        let same = |(one, there): &&(Kept, Merged)| {
            there.text == it.text
                && there.places.len() == it.places.len()
                && (it.places.iter().zip(&there.places))
                    .all(|(a, b)| a.text == b.text && a.line == b.line)
                && one.pin.refused == refused
        };
        if let Some((one, _)) = mine.iter().find(same) {
            if !why.is_empty() && one.why.is_empty() {
                c.execute("UPDATE notes SET body=?2 WHERE id=?1", params![one.id, why])?;
                is_new = true;
            } else if !why.is_empty() && one.why != why {
                trail(tx, one.id, why, None)?;
                is_new = true;
            }
            no_why |= why.is_empty() && one.why.is_empty();
            ids.push(one.id);
            continue;
        }
        if refused {
            // Only the newest of these says what its writer wants now.
            let_go_of_refused(tx, page, "Its author wrote another one.")?;
        }
        let n = write::record(tx, page, Some(base), &text, (SUGGESTED, &author), 0)?;
        let pin = Pin {
            base: base.number,
            text: n,
            files: files::may_bring(tx, &base.text, &text)?,
            helped: vec![],
            sessions: tx.ctx.session.iter().cloned().collect(),
            refused,
            ended: None,
        };
        c.execute(
            "INSERT INTO notes(project_id,pin_kind,pin_ref,pin,body,author,state,at)
             SELECT project_id,'page',?1,?2,?3,?4,'open',?5 FROM pages WHERE id=?1",
            params![page, pinned(&pin)?, why, author, tx.now],
        )?;
        let id = c.last_insert_rowid();
        super::link_text(c, nonlinear_wire::PageSource::Note(id), why)?;
        tx.event(
            "page.suggest",
            None,
            Value::Null,
            json!({"page":page,"note":id}),
        )?;
        crate::notes::tell_on_page(tx, InboxKind::PageSuggested, page)?;
        no_why |= why.is_empty();
        ids.push(id);
    }
    if is_new && let Some(id) = ids.first() {
        tx.event(
            "page.suggest_why",
            None,
            Value::Null,
            json!({"page":page,"note":id}),
        )?;
    }
    Ok((ids, no_why))
}

/// A line in its thread. With `step` it says what was done with it, and its author hears of it with
/// the next turn.
fn trail(tx: &Tx, id: i64, text: &str, step: Option<&str>) -> Result<(), CoreError> {
    tx.conn.execute(
        "INSERT INTO note_replies(note_id,author,body,change_ref,at) VALUES(?1,?2,?3,?4,?5)",
        params![id, tx.ctx.actor.author()?, text, step, tx.now],
    )?;
    let reply = tx.conn.last_insert_rowid();
    Ok(super::link_text(
        tx.conn,
        nonlinear_wire::PageSource::Reply(reply),
        text,
    )?)
}

/// Saves what has become of it.
fn becomes(tx: &Tx, of: &Kept, step: &str, why: Option<&str>) -> Result<(), CoreError> {
    let ended = of.pin.ended.is_some();
    tx.conn.execute(
        "UPDATE notes SET pin=?2,state=?3,settled_at=?4 WHERE id=?1",
        params![
            of.id,
            pinned(&of.pin)?,
            if ended { "settled" } else { "open" },
            ended.then_some(tx.now)
        ],
    )?;
    trail(tx, of.id, why.unwrap_or_default(), Some(step))?;
    tx.event(
        "page.suggest_answer",
        None,
        Value::Null,
        json!({"page":of.page,"note":of.id,"how":step}),
    )
}

fn end(
    tx: &Tx,
    mut of: Kept,
    how: SuggestionEnd,
    why: Option<&str>,
    version: Option<u32>,
) -> Result<(), CoreError> {
    of.pin.ended = Some(Ended {
        how,
        by: tx.ctx.actor.author()?,
        at: tx.now,
        why: why.map(str::to_owned),
        version,
    });
    let step = match how {
        SuggestionEnd::Accepted => "accepted",
        SuggestionEnd::Declined => "declined",
        SuggestionEnd::Withdrawn => "withdrawn",
    };
    becomes(tx, &of, step, why)
}

/// What the page says there, beside the suggestion.
fn both(it: &Merged, now: &str) -> Vec<PageConflict> {
    if !it.places.is_empty() {
        return it.places.clone();
    }
    hunks(now, &it.text)
        .0
        .iter()
        .map(|h| PageConflict {
            line: line_at(now, h.was.start),
            was: None,
            now: Some(now[h.was.clone()].trim_end().to_owned()),
            text: Some(it.text[h.now.clone()].trim_end().to_owned()),
        })
        .collect()
}

fn accept(tx: &Tx, of: Kept, why: Option<&str>) -> Result<Option<SuggestionSkipped>, CoreError> {
    let now = version(tx.conn, of.page, None)?;
    let it = merged(tx.conn, &of, &now)?;
    if !it.places.is_empty() {
        return Ok(Some(SuggestionSkipped {
            id: of.id,
            reason: SuggestionStays::Changed,
            places: it.places,
        }));
    }
    let mut number = None;
    if it.text != now.text {
        let how = serde_json::to_string(&PageHow::Accepted {
            by: tx.ctx.actor.author()?,
            suggestion: of.id,
        })?;
        // Its author wrote these words, and whoever accepts them stands beside that.
        let n = write::record(
            tx,
            of.page,
            Some(&now),
            &it.text,
            (how.as_str(), of.author.as_str()),
            0,
        )?;
        credit(tx.conn, &of, &now, n)?;
        write::becomes_current(tx, of.page, n, &it.text, &of.author)?;
        files::keep(tx.conn, of.page, &of.pin.files)?;
        write::told(tx, of.page, Some(&now), n, "accepted")?;
        number = Some(n);
    }
    end(tx, of, SuggestionEnd::Accepted, why, number)?;
    Ok(None)
}

/// Whoever gave a suggestion other words wrote those, and not its author.
fn credit(c: &Connection, of: &Kept, now: &Version, n: u32) -> Result<(), CoreError> {
    if of.pin.helped.is_empty() {
        return Ok(());
    }
    let suggested = version(c, of.page, Some(of.pin.text))?;
    let by: BTreeMap<String, String> = (Side::of(&suggested.text).parts.iter())
        .zip(&suggested.writers)
        .map(|(part, by)| (part.words.to_owned(), by.clone()))
        .collect();
    let there: BTreeSet<String> = (Side::of(&now.text).parts.iter())
        .map(|part| part.words.to_owned())
        .collect();
    let new = version(c, of.page, Some(n))?;
    let writers: Vec<String> = (Side::of(&new.text).parts.iter().zip(new.writers))
        .map(|(part, was)| match by.get(part.words) {
            Some(by) if !there.contains(part.words) => by.clone(),
            _ => was,
        })
        .collect();
    c.execute(
        "UPDATE page_versions SET writers=?3 WHERE page_id=?1 AND version=?2",
        params![of.page, n, serde_json::to_string(&writers)?],
    )?;
    Ok(())
}

/// Everybody who wrote in this suggestion: its author, and whoever gave it other words.
pub(super) fn writers_of(c: &Connection, id: i64) -> Result<Vec<String>, CoreError> {
    let sql = format!("{COLUMNS} WHERE id=?1 AND {IS_ONE}");
    let mut statement = c.prepare_cached(&sql)?;
    let mut rows = statement.query([id])?;
    let Some(row) = rows.next()? else {
        return Ok(Vec::new());
    };
    let of = kept(row)?;
    Ok(std::iter::once(of.author).chain(of.pin.helped).collect())
}

/// The version with its words as they are now.
pub(super) fn text_of(c: &Connection, id: i64) -> Result<u32, CoreError> {
    let sql = format!("SELECT pin ->> '$.suggestion.text' FROM notes WHERE id=?1 AND {IS_ONE}");
    Ok(c.prepare_cached(&sql)?.query_row([id], |r| r.get(0))?)
}

/// Opens it again. What was accepted goes out of the page, if nobody wrote there since.
fn undo(tx: &Tx, mut of: Kept) -> Result<(), CoreError> {
    let Some(ended) = of.pin.ended.take() else {
        return Err(CoreError::Invalid(
            "This suggestion is still waiting.".into(),
        ));
    };
    if let Some(n) = ended.version {
        let now = version(tx.conn, of.page, None)?;
        let text = write::taken_back(tx.conn, of.page, &now, n)?.ok_or_else(|| {
            CoreError::Invalid(
                "This part has changed since it was accepted, so nothing was undone. Edit the page, \
                 or open Versions to restore an earlier one."
                    .into(),
            )
        })?;
        if text != now.text {
            write::save(tx, of.page, Some(&now), &text, "put_back", 0)?;
        }
    }
    becomes(tx, &of, "reopened", None)
}

/// Other words for it. It goes by the page as it is now from then on.
fn edit(tx: &Tx, mut of: Kept, texts: &[String]) -> Result<(), CoreError> {
    let now = version(tx.conn, of.page, None)?;
    let it = merged(tx.conn, &of, &now)?;
    let other =
        || CoreError::Invalid("This suggestion changed. Open it again, then edit it.".into());
    // What it said before stays in its thread, where everybody can read it.
    let said_before = (both(&it, &now.text)
        .into_iter()
        .filter_map(|place| place.text))
    .collect::<Vec<_>>()
    .join("\n\n");
    let text = if it.places.is_empty() {
        let (places, ..) = hunks(&now.text, &it.text);
        if places.len() != texts.len() {
            return Err(other());
        }
        with(
            &now.text,
            places
                .iter()
                .zip(texts)
                .map(|(h, text)| (&h.was, text.as_str())),
        )
    } else {
        if it.places.len() != texts.len() {
            return Err(other());
        }
        let mut text = it.text;
        // From below, so that the lines above stay right.
        let mut order: Vec<_> = it.places.iter().zip(texts).collect();
        order.sort_by_key(|(place, _)| std::cmp::Reverse(place.line));
        for (place, new) in order {
            let now = place.now.as_deref().unwrap_or_default();
            if !write::put_in(&mut text, place.line, now, new) {
                return Err(other());
            }
        }
        text
    };
    if text == now.text {
        return Err(CoreError::Invalid(
            "That would leave the page as it is. Decline the suggestion instead.".into(),
        ));
    }
    let me = tx.ctx.actor.author()?;
    for file in files::may_bring(tx, &now.text, &text)? {
        if !of.pin.files.contains(&file) {
            of.pin.files.push(file);
        }
    }
    // Beside its words from before, so that whoever wrote the others still stands at them.
    let before = version(tx.conn, of.page, Some(of.pin.text))?;
    of.pin.text = write::record(tx, of.page, Some(&before), &text, (SUGGESTED, &me), 0)?;
    of.pin.base = now.number;
    if me != of.author && !of.pin.helped.contains(&me) {
        of.pin.helped.push(me);
    }
    of.pin.sessions.extend(tx.ctx.session.iter().cloned());
    of.pin.refused = false;
    becomes(tx, &of, "edited", Some(&said_before))
}

impl Store {
    /// Answers suggestions of one page, one after the other. What can't be answered now waits on,
    /// and the answer says why. Only one that stands alone is refused outright.
    pub fn answer_suggestions(
        &self,
        ctx: &Ctx,
        a: &AnswerSuggestions,
    ) -> Result<SuggestionsAnswered, CoreError> {
        self.write(ctx, "answer_suggestions", a, |tx| {
            let why = said(a.why.as_deref())?;
            let why = (!why.is_empty()).then_some(why);
            let (mut done, mut skipped) = (Vec::new(), Vec::new());
            let mut page = None;
            let mut seen = None;
            for (at, &id) in a.ids.iter().enumerate() {
                let of = one(tx.conn, id)?;
                // Looked up each time. An agent can have lost its access since it read this.
                let line =
                    find(tx.conn, ctx, of.page, tx.now, false).map_err(|error| match error {
                        CoreError::NotFound(_) => missing(),
                        other => other,
                    })?;
                if *page.get_or_insert(of.page) != of.page {
                    return Err(CoreError::Invalid(
                        "Answer the suggestions of one page at a time.".into(),
                    ));
                }
                let me = ctx.actor.author()?;
                let no = match &a.answer {
                    SuggestionAnswer::Withdraw if of.author == me => None,
                    SuggestionAnswer::Withdraw => {
                        Some("Only its author can withdraw a suggestion.")
                    }
                    SuggestionAnswer::Undo => match &of.pin.ended {
                        Some(ended)
                            if ended.how == SuggestionEnd::Withdrawn
                                && ended.by == me
                                && may_suggest(&line, ctx.actor) =>
                        {
                            None
                        }
                        // Nobody but the owner takes back what somebody else decided.
                        Some(ended) if ctx.actor != Actor::Owner && ended.by != me => {
                            Some("Only the owner can undo somebody else’s answer.")
                        }
                        _ => no_say(tx.conn, ctx, &line, &of)?,
                    },
                    SuggestionAnswer::Edit(_)
                        if of.author == me && may_suggest(&line, ctx.actor) =>
                    {
                        None
                    }
                    _ => no_say(tx.conn, ctx, &line, &of)?,
                };
                let mut skip = |reason, places| {
                    skipped.push(SuggestionSkipped { id, reason, places });
                };
                if let Some(no) = no {
                    if a.ids.len() == 1 {
                        return Err(CoreError::Forbidden(no.into()));
                    }
                    skip(SuggestionStays::NotYours, vec![]);
                    continue;
                }
                if a.answer == SuggestionAnswer::Undo {
                    undo(tx, of)?;
                    done.push(id);
                    continue;
                }
                if of.pin.ended.is_some() {
                    skip(SuggestionStays::Answered, vec![]);
                    continue;
                }
                if a.answer == SuggestionAnswer::Withdraw {
                    end(tx, of, SuggestionEnd::Withdrawn, why, None)?;
                    done.push(id);
                    continue;
                }
                if a.revisions.len() != a.ids.len() {
                    return Err(CoreError::Invalid(
                        "Say which revision of the suggestion you read.".into(),
                    ));
                }
                // By the page before the first of these, because each one makes a new version.
                let now = version(tx.conn, of.page, None)?;
                let read = *seen.get_or_insert(now.number);
                if a.version.is_none() {
                    return Err(CoreError::Invalid(
                        "Say which version of the page you read.".into(),
                    ));
                }
                let stays = if a.revisions[at] != of.pin.text {
                    Some(SuggestionStays::Edited)
                } else {
                    (a.version != Some(read)).then_some(SuggestionStays::Stale)
                };
                if let Some(stays) = stays {
                    let it = merged(tx.conn, &of, &now)?;
                    skip(stays, both(&it, &now.text));
                    continue;
                }
                match &a.answer {
                    SuggestionAnswer::Accept => {
                        if let Some(stays) = accept(tx, of, why)? {
                            skipped.push(stays);
                            continue;
                        }
                    }
                    SuggestionAnswer::Edit(texts) => edit(tx, of, texts)?,
                    _ => end(tx, of, SuggestionEnd::Declined, why, None)?,
                }
                done.push(id);
            }
            let page = page.ok_or_else(|| CoreError::Invalid("Choose a suggestion.".into()))?;
            Ok(SuggestionsAnswered {
                done,
                skipped,
                version: version(tx.conn, page, None)?.number,
            })
        })
    }

    pub fn suggestions(
        &self,
        ctx: &Ctx,
        of: &SuggestionsOf,
        past: u32,
    ) -> Result<PageSuggestions, CoreError> {
        self.read(|c| {
            let (page, only) = match of {
                SuggestionsOf::Page(page) => (*page, None),
                SuggestionsOf::One(id) => (one(c, *id)?.page, Some(*id)),
            };
            let line = find(c, ctx, page, self.now(), false).map_err(|error| match error {
                CoreError::NotFound(_) if only.is_some() => missing(),
                other => other,
            })?;
            let now = version(c, page, None)?;
            let (mut open, mut shown_here) = (Vec::new(), Vec::new());
            for one in waiting(c, page)? {
                if only.is_some_and(|only| only != one.id) {
                    continue;
                }
                let it = merged(c, &one, &now)?;
                let mut view = view(c, ctx, &line, &one)?;
                let (its, changed, pieces) = hunks(&now.text, &it.text);
                if it.places.is_empty() {
                    view.places = places(&now.text, &it.text, &its);
                    if is_big(changed, pieces) {
                        view.sections = stretches(&now.text, &it.text, &[]);
                    } else {
                        shown_here.extend(
                            (its.into_iter()).map(|h| (one.id, h.was, it.text[h.now].to_owned())),
                        );
                    }
                } else {
                    view.changed = it.places;
                }
                open.push(view);
            }
            let (text, marks) = preview(&now.text, shown_here);
            let over = format!("{IS_ONE} AND pin_ref=?1 AND state='settled' AND trashed_at IS NULL");
            let mut old = Vec::new();
            let sql = format!(
                "{COLUMNS} WHERE {over} AND (?3 IS NULL OR id=?3) ORDER BY settled_at DESC,id DESC LIMIT ?2"
            );
            let mut statement = c.prepare_cached(&sql)?;
            let mut rows = statement.query(params![page, past, only])?;
            while let Some(row) = rows.next()? {
                let one = kept(row)?;
                let mut view = view(c, ctx, &line, &one)?;
                let was = version(c, page, Some(one.pin.base))?.text;
                let text = version(c, page, Some(one.pin.text))?.text;
                view.places = places(&was, &text, &hunks(&was, &text).0);
                old.push(view);
            }
            Ok(PageSuggestions {
                page,
                name: line.name,
                version: now.number,
                text,
                marks,
                waiting: open,
                past: old,
                past_total: c
                    .prepare_cached(&format!("SELECT count(*) FROM notes WHERE {over}"))?
                    .query_row([page], |r| r.get(0))?,
            })
        })
    }
}

fn places(was: &str, now: &str, hunks: &[Hunk]) -> Vec<SuggestedPlace> {
    hunks
        .iter()
        .map(|h| SuggestedPlace {
            was: was[h.was.clone()].to_owned(),
            now: now[h.now.clone()].to_owned(),
        })
        .collect()
}

fn view(
    c: &Connection,
    ctx: &Ctx,
    line: &PageLine,
    of: &Kept,
) -> Result<SuggestionView, CoreError> {
    let mut statement = c.prepare_cached(
        "SELECT id,author,body,change_ref,at FROM note_replies WHERE note_id=?1 AND trashed_at IS NULL ORDER BY id",
    )?;
    let mut rows = statement.query([of.id])?;
    let mut replies = Vec::new();
    while let Some(r) = rows.next()? {
        replies.push(NoteReply {
            id: r.get(0)?,
            author: shown(c, r.get(1)?)?,
            body: r.get(2)?,
            change_ref: r.get(3)?,
            at: r.get(4)?,
        });
    }
    let ended = of.pin.ended.as_ref();
    let is_mine = match (ctx.actor, ended) {
        (Actor::Owner, _) | (_, None) => true,
        (_, Some(ended)) => ended.by == ctx.actor.author()?,
    };
    Ok(SuggestionView {
        id: of.id,
        revision: of.pin.text,
        author: shown(c, of.author.clone())?,
        at: of.at,
        why: of.why.clone(),
        places: vec![],
        changed: vec![],
        sections: vec![],
        refused: of.pin.refused,
        helped: (of.pin.helped.iter())
            .map(|who| shown(c, who.clone()))
            .collect::<Result<_, _>>()?,
        replies,
        decided: ended
            .map(|ended| {
                Ok::<_, CoreError>(SuggestionDecided {
                    how: ended.how,
                    by: shown(c, ended.by.clone())?,
                    at: ended.at,
                    why: ended.why.clone(),
                    version: ended.version,
                })
            })
            .transpose()?,
        may_decide: is_mine && no_say(c, ctx, line, of)?.is_none(),
    })
}

/// The page with all of these in it, to be looked at, and which piece is whose. Where two are about
/// the same words only the first one shows. Both have their card.
fn preview(page: &str, mut all: Vec<(i64, Range<usize>, String)>) -> (String, Vec<SuggestedMark>) {
    let mut fit: Vec<(i64, Range<usize>, String)> = Vec::new();
    while !all.is_empty() {
        let (id, ..) = all[0];
        let (its, others): (Vec<_>, Vec<_>) = all.into_iter().partition(|(of, ..)| *of == id);
        all = others;
        let meets =
            |a: &Range<usize>| (fit.iter()).any(|(_, b, _)| a.start <= b.end && b.start <= a.end);
        if !its.iter().any(|(_, was, _)| meets(was)) {
            fit.extend(its);
        }
    }
    fit.sort_by_key(|(_, was, _)| was.start);
    let text = with(page, fit.iter().map(|(_, was, now)| (was, now.as_str())));
    // Where each of them stands in it.
    let (mut from, mut at) = (0, 0);
    let mut spots = Vec::new();
    for (id, was, now) in &fit {
        at += was.start - from;
        spots.push((*id, was.clone(), at..at + now.len()));
        at += now.len();
        from = was.end;
    }
    let of = |at: usize, in_new: bool| {
        let far = |(_, was, now): &&(i64, Range<usize>, Range<usize>)| {
            let range = if in_new { now } else { was };
            // Where one ends the next one can begin.
            let is_in = range.contains(&at);
            (
                !is_in,
                range.start.saturating_sub(at) + at.saturating_sub(range.end),
            )
        };
        spots.iter().min_by_key(far).map(|(id, ..)| *id)
    };
    let marks = marks_between(page, &text, of)
        .into_iter()
        .map(|Marked { of, mark, .. }| SuggestedMark {
            suggestion: of,
            line: mark.line,
            was: mark.was,
            now: mark.now,
        })
        .collect();
    (text, marks)
}

/// A piece that differs between two texts.
pub(super) struct Marked<T> {
    pub of: T,
    pub mark: PageMark,
    /// Which part of the newer text it is, unless it is gone.
    pub part: Option<usize>,
    /// It is gone here and stands in another place.
    pub moved: bool,
}

/// Each piece that differs between two texts, in the order of the newer one: whose it is, by the byte
/// at which it stands there, or in the older text if it is gone, and which part of the newer text it is.
pub(super) fn marks_between<T>(
    was: &str,
    text: &str,
    of: impl Fn(usize, bool) -> Option<T>,
) -> Vec<Marked<T>> {
    let cuts = [pieces(was), pieces(text)];
    let (old, new) = (
        Side::from_pieces(was, &cuts[0]),
        Side::from_pieces(text, &cuts[1]),
    );
    let mut names = Names::default();
    let diff = compare(&old, &names.of(&old), &new, &names.of(&new));
    let mut marks = Vec::new();
    let replaced = |n: usize| diff.changes[n].is_one_for_one();
    for (j, origin) in diff.origins.iter().enumerate() {
        let was = match origin {
            Origin::Same(_) => continue,
            Origin::Changed(n) if replaced(*n) => {
                Some(old.parts[diff.changes[*n].was[0]].words.to_owned())
            }
            _ => None,
        };
        let at = cuts[1][new.parts[j].piece as usize].from;
        let mark = PageMark {
            line: line_at(text, at),
            was,
            now: Some(new.parts[j].words.to_owned()),
        };
        marks.extend(of(at, true).map(|of| Marked {
            of,
            mark,
            part: Some(j),
            moved: false,
        }));
    }
    for (i, fate) in diff.fates.iter().enumerate() {
        let stays = match fate {
            Fate::Same(_) => true,
            Fate::Changed(n) => replaced(*n),
            Fate::Moved(_) => false,
        };
        if stays {
            continue;
        }
        let next =
            follows(&diff, i + 1).map_or(text.len(), |j| cuts[1][new.parts[j].piece as usize].from);
        let at = cuts[0][old.parts[i].piece as usize].from;
        let mark = PageMark {
            line: line_at(text, next),
            was: Some(old.parts[i].words.to_owned()),
            now: None,
        };
        marks.extend(of(at, false).map(|of| Marked {
            of,
            mark,
            part: None,
            moved: matches!(fate, Fate::Moved(_)),
        }));
    }
    marks.sort_by_key(|one| one.mark.line);
    marks
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn one_rename_is_one_suggestion_but_unrelated_passages_are_separate() {
        let base = "A claim ends after 30 quiet minutes.\n\nAsk first.\n\n# When it ends\n\n\
                    | When | Then |\n|---|---|\n| Done | It goes to review |\n| Over | The next one reads it |\n\n\
                    1. One\n2. Two\n\nLast words.\n";
        let sent = base
            .replace("claim ends", "claim expires")
            .replace("it ends", "it expires")
            .replace("next one", "next agent")
            .replace("Ask first.", "Ask first.\n\nThen wait.");
        let all = split(base, &sent);
        assert_eq!(all.len(), 3, "{all:#?}");
        assert_eq!(all[0].matches("expires").count(), 2);
        assert!(!all[0].contains("Then wait") && all[1].contains("Ask first.\n\nThen wait.\n\n#"));
        // Joined one after the other they are the text that was sent, whatever comes first.
        for order in [[0, 1, 2], [2, 0, 1]] {
            let end = order.iter().fold(base.to_owned(), |now, &i| {
                let it = merge(base, &now, &all[i]);
                assert!(it.places.is_empty());
                it.text
            });
            assert_eq!(end, sent);
        }
        // A point between two others gives the later ones new numbers, and they belong to it.
        let sent = base.replace("2. Two", "2. Between\n3. Two");
        assert_eq!(split(base, &sent), [sent]);
        // A link by its label is decided together with what the label stands for, however it is written.
        let rest: String = (0..12).map(|n| format!("Line {n} stays.\n\n")).collect();
        let rest = "---\nkey: [the guide]\n---\n".to_owned() + &rest;
        let linked = rest.clone()
            + "See [the Guide][].\n\nBetween.\n\n| A | B |\n|---|---|\n| ![x][the  guide] | b |\n\n\
               `[the guide]` is code.\n\n```\n[the guide]\n```\n\nOne more.\n\n\
               [THE guide]: /one\n\n[other]: /two\n";
        let others = linked
            .replace("Between.", "Between them.")
            .replace("is code.", "is only code.")
            .replace("```\n[the", "```\nsee [the")
            .replace("See [", "First see [")
            .replace("| b |", "| c |");
        let plain = rest + "Read it.\n\nBetween.\n\nAnd more.\n\nStill more.\n\n[other]: /two\n";
        let added = plain
            .replace("Read it.", "Read [this][the Guide].")
            .replace("And more.", "And so on.")
            .replace("[other]", "[THE  guide]: /one\n\n[other]");
        for (base, sent, count) in [
            // What it stands for changes: a paragraph and a row go with that, and no code does.
            (&linked, &others.replace("/one", "/three"), 4),
            // It stays, and then each is for itself.
            (&linked, &others, 5),
            (&plain, &added, 2),
            (&added, &plain, 2),
        ] {
            let all = split(base, sent);
            assert_eq!(all.len(), count, "{all:#?}");
            if count == 2 {
                assert_eq!(all[0].contains("[the Guide]"), all[0].contains("/one"));
            }
        }
        // A footnote and its reference come and go together.
        let footnote = plain.replace("Read it.", "Read it.[^why]") + "\n[^why]: It matters.\n";
        assert_eq!(split(&plain, &footnote), [footnote.as_str()]);
        assert_eq!(split(&footnote, &plain), [plain]);
        // Carried to another place: taken out here without being put in there would lose it.
        let sent = base.replace("Ask first.\n\n", "") + "\nAsk first.\n";
        assert_eq!(split(base, &sent), [sent]);
    }

    /// Nothing that two texts have in common is counted twice, whatever is at their ends.
    #[test]
    fn no_place_ends_before_it_begins() {
        let same = |old: &str, new: &str| {
            let (all, ..) = hunks(old, new);
            assert_eq!(labels_in(old, new, &all).len(), all.len());
            let text = with(old, all.iter().map(|h| (&h.was, &new[h.now.clone()])));
            assert_eq!(text, new, "{old:?}");
            // Two suggestions: this one, and the same again as far as there is room for it.
            let put = all
                .iter()
                .map(|h| (h.was.clone(), new[h.now.clone()].to_owned()));
            let twice: Vec<_> = (put.clone().map(|(was, now)| (1, was, now)))
                .chain(put.rev().map(|(was, now)| (2, was, now)))
                .collect();
            assert_eq!(preview(old, twice).0, new, "{old:?}");
        };
        let ends = [
            "",
            "a",
            "é",
            "è",
            "日",
            "本",
            "\n",
            "\n\n",
            "a\n",
            "\na",
            "\n\u{308}",
            "\r\n\n",
            "👍🏽\n",
            "👍\n",
        ];
        for old in ends {
            for new in ends {
                same(old, new);
                same(&format!("{old}{new}"), &format!("{new}{old}"));
            }
        }
        let mut dice = super::super::random_tests::Dice::new("no_place_ends_before_it_begins");
        for _ in 0..super::super::random_tests::rounds(400) {
            let (old, new) = (dice.scribble(), dice.scribble());
            same(&old, &new);
            same(&old, &format!("{new}{old}"));
            same(&format!("{old}{new}"), &old);
        }
    }
}
