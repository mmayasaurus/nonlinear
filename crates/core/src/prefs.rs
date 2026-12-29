//! What the owner chose in the window, such as what a list shows, and what they have
//! written there but not sent yet.

use std::collections::BTreeMap;

use nonlinear_wire::is_readable_line;
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use crate::sizes::{ATTACH, PREF, PREF_KEY, WHOLE, at_most, at_once};
use crate::{Actor, CoreError, Ctx, DraftView, Store, TrashKind, Tx};

/// What the name of a draft begins with.
const DRAFT: &str = "draft.";
/// The names of all drafts and nothing else, in a way that finds them by the index: `/` is
/// the sign that comes after `.`.
const DRAFTS: &str = "key >= 'draft.' AND key < 'draft/'";

impl Store {
    /// Keeps what the owner chose. `null` is nothing, so it takes away what was there. Owner
    /// only. Not a draft: see `set_draft`.
    pub fn set_pref(&self, ctx: &Ctx, key: &str, value: Value) -> Result<(), CoreError> {
        if key.starts_with(DRAFT) {
            return Err(CoreError::Invalid(
                "A draft is kept with `set_draft`, which says what its window believes is \
                 there."
                    .into(),
            ));
        }
        self.keep(ctx, key, None, value, None)
    }

    /// Keeps a draft of the owner's, or with `null` puts it away. `there` is the text of the
    /// draft that whoever asks believes is kept under that name, or nothing if none. Two
    /// windows can show the same draft: if another text is there by now, nothing is saved,
    /// and `CoreError::OtherDraft` says what is there. So no window writes over what another
    /// one wrote without knowing of it. A value that is there already is no change, whatever
    /// anybody believes. Owner only.
    pub fn set_draft(
        &self,
        ctx: &Ctx,
        key: &str,
        there: Option<&str>,
        value: Value,
        copied_to: Option<&(String, String)>,
    ) -> Result<(), CoreError> {
        if !key.starts_with(DRAFT) {
            return Err(CoreError::Invalid(
                "The name of a draft begins with `draft.`. Anything else is kept with \
                 `set_pref`."
                    .into(),
            ));
        }
        if let Some((copy, _)) = copied_to
            && (!value.is_null() || copy == key || !copy.starts_with(DRAFT))
        {
            return Err(CoreError::Invalid(
                "Only put a draft away after copying it to another draft.".into(),
            ));
        }
        self.keep(ctx, key, Some(there), value, copied_to)
    }

    /// `believed`: only of a draft, what is said to be there.
    fn keep(
        &self,
        ctx: &Ctx,
        key: &str,
        believed: Option<Option<&str>>,
        value: Value,
        copied_to: Option<&(String, String)>,
    ) -> Result<(), CoreError> {
        // Checked here because a repeated request never reaches the change.
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can change how the window looks and works.".into(),
            ));
        }
        let text = value.to_string();
        let fits = fits(key, &value, &text);
        let op = if believed.is_some() {
            "set_draft"
        } else {
            "set_pref"
        };
        // A choice is remembered as it was before drafts said what is there.
        let asked = match believed {
            Some(there) if copied_to.is_some() => json!([key, there, value, copied_to]),
            Some(there) => json!([key, there, value]),
            None => json!([key, value]),
        };
        self.write(ctx, op, &asked, |tx| {
            fits?;
            let sql = "SELECT value FROM prefs WHERE key = ?1";
            let stored: Option<String> = tx.conn.query_row(sql, [key], |r| r.get(0)).optional()?;
            let is_there = stored.is_some();
            // What is there and can't be read is another value than any.
            let there = stored
                .as_deref()
                .and_then(|stored| serde_json::from_str::<Value>(stored).ok());
            if is_there == !value.is_null() && there.as_ref().unwrap_or(&Value::Null) == &value {
                return Ok(());
            }
            if let Some(believed) = believed {
                // A window can still have a save on its way when the trash is emptied.
                if !value.is_null() && removed(tx.conn, key)? {
                    return Err(CoreError::Invalid(
                        "This draft's place was removed for good. Copy your words somewhere \
                         else before closing."
                            .into(),
                    ));
                }
                // As a window is shown it.
                let now = stored.map(stored_draft);
                let text_now = now.as_ref().and_then(as_draft).map(|(_, text)| text);
                // The issue can have moved back since the window saw the copy.
                // Check both texts in the transaction that puts the old one away.
                let copied = match copied_to {
                    Some((copy, expected)) => {
                        let saved = stored_now(tx.conn, copy)?.map(stored_draft);
                        saved.as_ref().and_then(as_draft).map(|(_, text)| text)
                            == Some(expected.as_str())
                    }
                    None => true,
                };
                if text_now != believed || !copied {
                    return Err(CoreError::OtherDraft {
                        key: key.to_owned(),
                        now: now.unwrap_or(Value::Null),
                    });
                }
            }
            if !is_there && key.starts_with(DRAFT) {
                let count = format!("SELECT count(*) FROM prefs WHERE {DRAFTS}");
                let drafts: i64 = tx.conn.query_row(&count, [], |r| r.get(0))?;
                if drafts >= DRAFTS_AT_MOST {
                    return Err(CoreError::Invalid(
                        "There are 2,000 drafts already. Send some of them or throw them away, \
                         and then begin this one again."
                            .into(),
                    ));
                }
            }
            if value.is_null() {
                tx.conn.execute("DELETE FROM prefs WHERE key = ?1", [key])?;
            } else {
                tx.conn.execute(
                    "INSERT INTO prefs(key, value, updated_at) VALUES(?1, ?2, ?3)
                     ON CONFLICT(key) DO UPDATE SET value = excluded.value,
                         updated_at = excluded.updated_at",
                    params![key, text, tx.now],
                )?;
            }
            // Only which one. A text that somebody is writing is saved again and again,
            // and the history would keep every one of them for good.
            let kind = if key.starts_with(DRAFT) {
                "draft.set"
            } else {
                "pref.set"
            };
            tx.event(kind, None, Value::Null, json!({ "pref": key }))
        })
    }

    /// One of the things that the owner chose, if they did.
    pub fn pref(&self, key: &str) -> Result<Option<Value>, CoreError> {
        self.read(|conn| pref(conn, key))
    }

    /// What the owner has begun to write and not sent, the one that was saved last first.
    pub fn drafts(&self) -> Result<Vec<DraftView>, CoreError> {
        self.read(|conn| {
            let mut statement = conn.prepare(&format!(
                "SELECT key, value, updated_at FROM prefs WHERE {DRAFTS}
                 ORDER BY updated_at DESC, key"
            ))?;
            let mut rows = statement.query([])?;
            let mut drafts = Vec::new();
            while let Some(row) = rows.next()? {
                drafts.push(DraftView {
                    key: row.get(0)?,
                    value: stored_draft(row.get(1)?),
                    at: row.get(2)?,
                });
            }
            Ok(drafts)
        })
    }

    /// The drafts with these names, as many of them as there are. What isn't a draft doesn't
    /// come from here, whatever it is called.
    pub fn drafts_named(&self, keys: &[String]) -> Result<Vec<DraftView>, CoreError> {
        at_once(keys.len(), "drafts")?;
        let keys = serde_json::to_string(keys)?;
        self.read(|conn| {
            let mut statement = conn.prepare(&format!(
                "SELECT key, value, updated_at FROM prefs
                 WHERE {DRAFTS} AND key IN (SELECT value FROM json_each(?1))
                 ORDER BY updated_at DESC, key"
            ))?;
            let mut rows = statement.query([&keys])?;
            let mut drafts = Vec::new();
            while let Some(row) = rows.next()? {
                drafts.push(DraftView {
                    key: row.get(0)?,
                    value: stored_draft(row.get(1)?),
                    at: row.get(2)?,
                });
            }
            Ok(drafts)
        })
    }
}

/// What is kept under a name. Nonlinear only writes JSON there: what isn't is as good as
/// nothing, and `unread` names it.
fn pref(conn: &Connection, key: &str) -> Result<Option<Value>, CoreError> {
    let sql = "SELECT value FROM prefs WHERE key = ?1";
    let text: Option<String> = conn.query_row(sql, [key], |r| r.get(0)).optional()?;
    Ok(text.and_then(|text| serde_json::from_str(&text).ok()))
}

/// A draft as it is kept. Nonlinear only writes JSON there. What isn't is shown as it is,
/// as the text of the draft: it may be somebody's words, and nothing of them is hidden.
fn stored_draft(stored: String) -> Value {
    serde_json::from_str(&stored).unwrap_or_else(|_| json!({ "from": "", "text": stored }))
}

/// What a draft is: the text that somebody began to write, and the text that stood there
/// before, so that an edit can say later what it expects to find.
fn as_draft(value: &Value) -> Option<(&str, &str)> {
    let all = value.as_object()?;
    let (from, text) = (all.get("from")?.as_str()?, all.get("text")?.as_str()?);
    (all.len() == 2).then_some((from, text))
}

fn removed(conn: &Connection, key: &str) -> Result<bool, CoreError> {
    let Some((kind, id)) = draft_of(conn, key)? else {
        return Ok(false);
    };
    let table = crate::trash::table(kind);
    let sql =
        format!("SELECT EXISTS(SELECT 1 FROM {table} WHERE id = ?1 AND emptied_at IS NOT NULL)");
    Ok(conn.query_row(&sql, [id], |r| r.get(0))?)
}

/// Every client must name drafts as the window's draftAbout does. The part before
/// the next dot names the thing, including for drafts kept beside a field.
fn draft_of(conn: &Connection, key: &str) -> Result<Option<(TrashKind, i64)>, CoreError> {
    let Some((about, field)) = key.strip_prefix(DRAFT).and_then(|key| key.split_once('.')) else {
        return Ok(None);
    };
    if about == "chat" {
        return Ok(field.parse().ok().map(|id| (TrashKind::Chat, id)));
    }
    let Some((kind, name)) = about.split_once('-') else {
        return Ok(None);
    };
    if kind == "team" {
        let id = conn
            .query_row("SELECT id FROM teams WHERE prefix = ?1", [name], |r| {
                r.get(0)
            })
            .optional()?;
        return Ok(id.map(|id| (TrashKind::Team, id)));
    }
    let Ok(id) = name.parse::<i64>() else {
        return Ok(None);
    };
    let kind = match kind {
        "comment" => TrashKind::Comment,
        "fact" => TrashKind::Fact,
        "label" => TrashKind::Label,
        "project" => TrashKind::Project,
        "status" => {
            let team = conn
                .query_row("SELECT team_id FROM statuses WHERE id = ?1", [id], |r| {
                    r.get(0)
                })
                .optional()?;
            return Ok(team.map(|id| (TrashKind::Team, id)));
        }
        "ask" => {
            let issue = conn
                .query_row("SELECT issue_id FROM asks WHERE id = ?1", [id], |r| {
                    r.get::<_, Option<i64>>(0)
                })
                .optional()?;
            return Ok(issue.flatten().map(|id| (TrashKind::Issue, id)));
        }
        // Issue IDs are in capitals. A new draft's own name can look like an ID.
        _ if crate::issues::shown_id(about).as_deref() == Some(about) => {
            return match crate::issues::known_issue(conn, about) {
                Ok((issue, _)) => Ok(Some((TrashKind::Issue, issue.id))),
                Err(CoreError::NotFound(_)) => Ok(None),
                Err(e) => Err(e),
            };
        }
        _ => return Ok(None),
    };
    Ok(Some((kind, id)))
}

/// A draft carries a copy of the old words. If it also has words of its own, the
/// owner must first decide what happens to them, even on a save that came in late.
pub(crate) fn remove_drafts(
    conn: &Connection,
    goes: impl Fn(TrashKind, i64) -> bool,
) -> Result<(), CoreError> {
    let mut statement = conn.prepare(&format!("SELECT key FROM prefs WHERE {DRAFTS}"))?;
    let keys = statement
        .query_map([], |r| r.get(0))?
        .collect::<Result<Vec<String>, _>>()?;
    for key in keys {
        if !draft_of(conn, &key)?.is_some_and(|(kind, id)| goes(kind, id)) {
            continue;
        }
        let draft = stored_now(conn, &key)?.map(stored_draft);
        if draft
            .as_ref()
            .and_then(as_draft)
            .is_none_or(|(from, text)| !text.is_empty() && text != from)
        {
            return Err(CoreError::Invalid(format!(
                "Nothing was removed. The draft \"{key}\" may be the only copy of your words. \
                 Save them elsewhere or throw the draft away first."
            )));
        }
        conn.execute("DELETE FROM prefs WHERE key = ?1", [key])?;
    }
    Ok(())
}

/// What the owner has begun to write for an issue goes with it when it gets another ID,
/// in the same step, and back with it too. Nothing is written over. Where a draft of that
/// name is there already, the text that comes is added below it, and to a title behind
/// it. Where something is there that is no draft, or can't be read any more, that stays
/// as it is, and the draft that comes is kept beside it under a name of its own: it may be
/// somebody's words all the same. What is no draft by its form stays where it is.
pub(crate) fn take_drafts_along(tx: &Tx, old: &str, new: &str) -> Result<(), CoreError> {
    let (from, end) = (format!("{DRAFT}{old}."), format!("{DRAFT}{old}/"));
    let mut statement = tx
        .conn
        .prepare("SELECT key, value FROM prefs WHERE key >= ?1 AND key < ?2 ORDER BY key")?;
    let comes: Vec<(String, String)> = statement
        .query_map([&from, &end], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?;
    for (key, stored) in comes {
        let name = &key[from.len()..];
        let there = format!("{DRAFT}{new}.{name}");
        let coming: Option<Value> = serde_json::from_str(&stored).ok();
        let Some((_, text)) = coming.as_ref().and_then(as_draft) else {
            continue;
        };
        // As it is kept, and not as far as it can be read: what can't be read is there too.
        let kept = stored_now(tx.conn, &there)?;
        let kept: Option<Option<Value>> = kept.map(|kept| serde_json::from_str(&kept).ok());
        let goes_to = match kept.as_ref().map(|kept| kept.as_ref().and_then(as_draft)) {
            None => Some(there),
            // A draft with nothing in it has nothing to lose. It makes room.
            Some(Some((_, kept))) if kept.trim().is_empty() => {
                tx.conn
                    .execute("DELETE FROM prefs WHERE key = ?1", [&there])?;
                Some(there)
            }
            Some(Some((before, kept))) => {
                if !has_each_line(kept, text) {
                    let both = match name {
                        "title" => format!("{kept} {text}"),
                        _ => format!("{}\n\n{text}", kept.trim_end()),
                    };
                    tx.conn.execute(
                        "UPDATE prefs SET value = ?1, updated_at = ?2 WHERE key = ?3",
                        params![
                            json!({ "from": before, "text": both }).to_string(),
                            tx.now,
                            there
                        ],
                    )?;
                }
                tx.conn
                    .execute("DELETE FROM prefs WHERE key = ?1", [&key])?;
                tx.event("draft.set", None, Value::Null, json!({ "pref": there }))?;
                None
            }
            // Something else is kept under that name. If no name is free beside it, the draft
            // stays where it is: the list of all drafts has it there too.
            Some(None) => match free_beside(tx.conn, &there)? {
                Some(beside) => Some(beside),
                None => continue,
            },
        };
        if let Some(goes_to) = goes_to {
            tx.conn.execute(
                "UPDATE prefs SET key = ?1, updated_at = ?2 WHERE key = ?3",
                params![goes_to, tx.now, key],
            )?;
            tx.event("draft.set", None, Value::Null, json!({ "pref": goes_to }))?;
        }
        // Both names: a window takes the one off and asks for the other.
        tx.event("draft.set", None, Value::Null, json!({ "pref": key }))?;
    }
    Ok(())
}

/// What is kept under a name, as it was written there.
fn stored_now(conn: &Connection, key: &str) -> Result<Option<String>, CoreError> {
    let sql = "SELECT value FROM prefs WHERE key = ?1";
    Ok(conn.query_row(sql, [key], |r| r.get(0)).optional()?)
}

/// Whether each line of `text` that has something in it stands in `kept` as a line of its
/// own. A word that is only a piece of another one there was never written there.
fn has_each_line(kept: &str, text: &str) -> bool {
    let mut there = BTreeMap::<&str, usize>::new();
    for line in kept.lines().map(str::trim) {
        *there.entry(line).or_default() += 1;
    }
    let mut lines = text.lines().map(str::trim).filter(|line| !line.is_empty());
    lines.all(|line| {
        let left = there.entry(line).or_default();
        if *left == 0 {
            return false;
        }
        *left -= 1;
        true
    })
}

/// A name beside one that is taken, for a draft that can't go there: `comment-2`, or the
/// next number that is free. It has no dot in it, so it is still read as one name of a draft
/// of the same thing. Nothing if it would be too long to be kept, or none of them is free.
fn free_beside(conn: &Connection, taken: &str) -> Result<Option<String>, CoreError> {
    for number in 2..=BESIDE_AT_MOST {
        let beside = format!("{taken}-{number}");
        if beside.len() > PREF_KEY {
            break;
        }
        if stored_now(conn, &beside)?.is_none() {
            return Ok(Some(beside));
        }
    }
    Ok(None)
}

/// How many names are tried beside one that is taken.
const BESIDE_AT_MOST: u32 = 50;

/// How many drafts there can be. Each is a text of the owner's, and the window keeps all
/// that it has in its memory.
const DRAFTS_AT_MOST: i64 = 2_000;

fn fits(key: &str, value: &Value, text: &str) -> Result<(), CoreError> {
    let refuse = |why: String| Err(CoreError::Invalid(why));
    if key.trim().is_empty() {
        return refuse("What is chosen needs a name to be kept under.".into());
    }
    if key.len() > PREF_KEY {
        return refuse(format!(
            "The name that something is kept under can be {PREF_KEY} bytes at most."
        ));
    }
    // What is there under any name can be taken away.
    if value.is_null() {
        return Ok(());
    }
    // A name is shown, in the list of drafts and where something isn't saved.
    if !is_readable_line(key) {
        return refuse(
            "The name that something is kept under can’t have a line end in it, or a sign \
             that doesn’t show."
                .into(),
        );
    }
    // A draft can be as long as what it is a draft of, and so can what stood there before.
    if key.starts_with(DRAFT) {
        if as_draft(value).is_none() {
            return refuse(
                "A draft is the text that somebody began to write, with the text that stood \
                 there before."
                    .into(),
            );
        }
        return each_text(value, &|text| {
            at_most(WHOLE, text, "What you began to write", ATTACH)
        });
    }
    if text.len() > PREF {
        return refuse(format!(
            "What is kept under one name can be {} KB at most. Make it shorter.",
            PREF / 1024
        ));
    }
    Ok(())
}

/// Looks at every text in a value, however deep it is in there.
fn each_text(
    value: &Value,
    fits: &impl Fn(&str) -> Result<(), CoreError>,
) -> Result<(), CoreError> {
    match value {
        Value::String(text) => fits(text),
        Value::Array(all) => all.iter().try_for_each(|one| each_text(one, fits)),
        Value::Object(all) => all.values().try_for_each(|one| each_text(one, fits)),
        Value::Null | Value::Bool(_) | Value::Number(_) => Ok(()),
    }
}

/// What the owner chose: all but the drafts, which have a list of their own. And the names
/// of those that can't be read, in the order of the names. Nonlinear only writes JSON
/// there, but one that is broken all the same must not keep the window from opening: it
/// is left out, and the window says so.
pub(crate) type Chosen = (BTreeMap<String, Value>, Vec<String>);

pub(crate) fn all_prefs(conn: &Connection) -> Result<Chosen, CoreError> {
    let mut statement = conn.prepare(&format!(
        "SELECT key, value FROM prefs WHERE NOT ({DRAFTS}) ORDER BY key"
    ))?;
    let mut rows = statement.query([])?;
    let (mut prefs, mut unread) = (BTreeMap::new(), Vec::new());
    while let Some(row) = rows.next()? {
        let key: String = row.get(0)?;
        match serde_json::from_str(&row.get::<_, String>(1)?) {
            Ok(value) => {
                prefs.insert(key, value);
            }
            Err(_) => unread.push(key),
        }
    }
    Ok((prefs, unread))
}
