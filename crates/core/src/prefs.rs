//! What the owner chose in the window, such as what a list shows, and what they have
//! written there but not sent yet.

use std::collections::BTreeMap;

use nonlinear_wire::{ShownInTrash, hex, is_readable_line};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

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
        if key.starts_with("chat-context.") {
            return Err(CoreError::Invalid(
                "Open Memory and rule files, then choose the setting again.".into(),
            ));
        }
        if crate::chat_points::is_ours(key) {
            return Err(CoreError::Invalid(
                "Open the chat to change its chapters.".into(),
            ));
        }
        if key.starts_with(DRAFT) {
            return Err(CoreError::Invalid(
                "A draft is kept with `set_draft`, which says what its window believes is \
                 there."
                    .into(),
            ));
        }
        if key == crate::looks::LOOK {
            return Err(CoreError::Invalid(
                "Use `set_look` to validate and save your look.".into(),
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
            // Removing the downloads can turn meaning off when it is already off.
            let dismissed = if matches!(key, crate::find::ENABLED_PREF | crate::find::MEANING_PREF)
                && value == false
            {
                tx.conn.execute("DELETE FROM settings WHERE key='finding.after_backup' AND value='off'", [])?
                    + tx.conn.execute("UPDATE settings SET value='silent' WHERE key='finding.after_backup' AND value='retry'", [])?
            } else {
                0
            };
            if dismissed == 0 && is_there == !value.is_null() && there.as_ref().unwrap_or(&Value::Null) == &value {
                return Ok(());
            }
            if let Some(believed) = believed {
                // A window can still have a save on its way when the trash is emptied.
                if !value.is_null() && removed(tx.conn, key)? {
                    return Err(CoreError::Invalid(
                        "The item for this draft was permanently removed. Copy your draft \
                         somewhere else before closing."
                            .into(),
                    ));
                }
                if let Some((_, path)) = key
                    .strip_prefix("draft.folder-")
                    .and_then(|s| s.split_once('.'))
                    && let Some(path) = path.strip_prefix("file ")
                    && let Some(draft) = as_draft(&value)
                    && (crate::code::holds_passwords(path, draft.text.as_bytes())
                        || crate::code::holds_passwords(path, draft.from.as_bytes()))
                {
                    return Err(CoreError::Invalid(
                        "This draft may contain passwords. Copy it somewhere safe before closing."
                            .into(),
                    ));
                }
                // A correction can settle while the last draft save is in flight.
                if let Some(chat) = key.strip_prefix("draft.chat-")
                    .and_then(|s| s.strip_suffix(".handoff correction"))
                    .and_then(|id| id.parse::<i64>().ok())
                    && let Some(draft) = as_draft(&value)
                    && tx.conn.prepare_cached(
                        "SELECT 1 FROM chat_said s, json_each(s.handoff,'$.corrections') edit
                         WHERE s.chat_id=?1 AND s.id=?2 AND edit.value=?3"
                    )?.exists((chat,draft.from,draft.text))?
                {
                    if let Some(before) = believed {
                        put_away_if(tx, key, before)?;
                    }
                    return Ok(());
                }
                // As a window is shown it.
                let now = stored.map(stored_draft);
                let text_now = now.as_ref().and_then(as_draft).map(|draft| draft.text);
                // The issue can have moved back since the window saw the copy.
                // Check both texts in the transaction that puts the old one away.
                let copied = match copied_to {
                    Some((copy, expected)) => {
                        let saved = stored_now(tx.conn, copy)?.map(stored_draft);
                        saved.as_ref().and_then(as_draft).map(|draft| draft.text)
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
                        "You’ve reached the limit of 2,000 drafts. Send or discard some drafts, \
                         then start this one again."
                            .into(),
                    ));
                }
            }
            save_pref(tx.conn, tx.now, key, &text)?;
            if key == crate::find::MEANING_PREF && value == true {
                let retry: bool = tx.conn.query_row(
                    "SELECT EXISTS(SELECT 1 FROM settings WHERE key='finding.after_backup' AND value IN ('retry','silent'))",
                    [], |r| r.get(0),
                )?;
                if retry {
                    crate::find::after_backup(self.dir())?;
                }
                tx.conn
                    .execute("DELETE FROM settings WHERE key='finding.after_backup'", [])?;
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

    /// Apply just one addition or removal to the list as it stands in this transaction.
    pub fn chat_suggestion(
        &self,
        ctx: &Ctx,
        id: &str,
        put: Option<&(String, String)>,
    ) -> Result<(), CoreError> {
        const KEY: &str = nonlinear_wire::CHATS_SUGGESTIONS;
        crate::chats::owner_only(ctx)?;
        self.write(ctx, "set_pref", &(KEY, id, put), |tx| {
            let mut list = pref(tx.conn, KEY)?.unwrap_or_else(|| json!([]));
            let rows = list
                .as_array_mut()
                .ok_or_else(|| CoreError::Invalid("Couldn’t read your suggestions.".into()))?;
            let at = rows.iter().position(|one| one["id"] == id);
            match (at, put) {
                (None, Some((when, words))) => {
                    rows.push(json!({ "id": id, "when": when, "words": words }));
                }
                (Some(i), None) => {
                    rows.remove(i);
                }
                _ => return Ok(()),
            }
            let text = list.to_string();
            fits(KEY, &list, &text)?;
            save_pref(tx.conn, tx.now, KEY, &text)?;
            tx.event("pref.set", None, Value::Null, json!({ "pref": KEY }))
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

/// The files that drafts name, by their hashes. A new issue that isn't filed yet has its files
/// only there. Everybody who asks which files a database needs gets these through
/// `files::files_in_use` or `backup_needs.rs`.
///
/// Whatever looks like the hash of a file counts, wherever it stands in a draft: only the
/// window knows the form of one. But then it can be anything, such as a checksum that somebody
/// has pasted. `true`: it surely is a file, because the window wrote it as one that was put on a
/// new issue (`picksOf` in `web/src/screens/new/kept.ts`). Only of such a one can anybody say
/// that it is missing.
///
/// `prefs`: the table, or how it is to be read.
pub(crate) fn files_in_drafts(
    conn: &Connection,
    prefs: &str,
) -> rusqlite::Result<BTreeMap<String, bool>> {
    let mut files = BTreeMap::new();
    let sql = format!("SELECT key, value FROM {prefs} WHERE {DRAFTS}");
    let mut statement = conn.prepare(&sql)?;
    let mut rows = statement.query([])?;
    while let Some(row) = rows.next()? {
        // One that can't be read as a text is still no reason to have no backup.
        let text =
            |at| Ok::<_, rusqlite::Error>(String::from_utf8_lossy(row.get_ref(at)?.as_bytes()?));
        let (key, stored) = (text(0)?, text(1)?);
        for word in stored.split(|c: char| !c.is_ascii_hexdigit()) {
            if word.len() == 64 {
                files.entry(word.to_ascii_lowercase()).or_default();
            }
        }
        if key.ends_with(PICKS) {
            let draft = stored_draft(stored.into_owned());
            let picks = as_draft(&draft).map_or("", |draft| draft.text);
            for sha in picks.lines().filter_map(file_in) {
                files
                    .entry(sha.to_owned())
                    .and_modify(|is_file| *is_file = true);
            }
        }
    }
    Ok(files)
}

/// How the name of the draft ends that has what was picked for a new issue.
const PICKS: &str = ".picks";

/// The hash in a line such as `file 0a1b… notes.txt`.
fn file_in(line: &str) -> Option<&str> {
    let (sha, _name) = line.trim().strip_prefix("file ")?.split_once(' ')?;
    Some(sha)
}

/// What is kept under a name. Nonlinear only writes JSON there: what isn't is as good as
/// nothing, and `unread` names it.
pub(crate) fn pref(conn: &Connection, key: &str) -> Result<Option<Value>, CoreError> {
    let sql = "SELECT value FROM prefs WHERE key = ?1";
    let text: Option<String> = conn.query_row(sql, [key], |r| r.get(0)).optional()?;
    Ok(text.and_then(|text| serde_json::from_str(&text).ok()))
}

/// Only consume what was submitted. Another window may have typed on.
pub(crate) fn put_away_if(tx: &Tx, key: &str, sent: &str) -> Result<(), CoreError> {
    if pref(tx.conn, key)?
        .as_ref()
        .and_then(as_draft)
        .is_some_and(|d| d.text == sent)
    {
        save_pref(tx.conn, tx.now, key, "null")?;
        tx.event("draft.set", None, Value::Null, json!({ "pref": key }))?;
    }
    Ok(())
}

/// A draft as it is kept. Nonlinear only writes JSON there. What isn't is shown as it is,
/// as the text of the draft: it may be somebody's words, and nothing of them is hidden.
fn stored_draft(stored: String) -> Value {
    serde_json::from_str(&stored).unwrap_or_else(|_| json!({ "from": "", "text": stored }))
}

/// What a draft is: the text that somebody began to write, and the text that stood there
/// before, so that an edit can say later what it expects to find.
struct Draft<'a> {
    from: &'a str,
    text: &'a str,
    /// When it was chosen, for what is picked and not written. Of two choices for one thing the
    /// newer one stays, where two texts are joined.
    chosen: Option<i64>,
}

fn as_draft(value: &Value) -> Option<Draft<'_>> {
    let all = value.as_object()?;
    let (from, text) = (all.get("from")?.as_str()?, all.get("text")?.as_str()?);
    let chosen = match all.get("chosen") {
        Some(at) => Some(at.as_i64()?),
        None => None,
    };
    (all.len() == 2 + usize::from(chosen.is_some())).then_some(Draft { from, text, chosen })
}

fn removed(conn: &Connection, key: &str) -> Result<bool, CoreError> {
    let Subject::Item(kind, id) = draft_of(conn, key)? else {
        return Ok(false);
    };
    let table = crate::trash::table(kind);
    let sql =
        format!("SELECT EXISTS(SELECT 1 FROM {table} WHERE id = ?1 AND emptied_at IS NOT NULL)");
    Ok(conn.query_row(&sql, [id], |r| r.get(0))?)
}

/// A second copy beside a field ends in -2, -3, ... (see free_beside).
fn without_copy_number(mut field: &str) -> &str {
    // A later move can put that copy beside yet another draft. Stop at
    // an issue ID: the number in TST-2 is part of the name itself.
    while let Some((name, n)) = field.rsplit_once('-')
        && n.parse::<u32>().is_ok_and(|n| n >= 2)
        && crate::issues::shown_id(field).as_deref() != Some(field)
    {
        field = name;
    }
    field
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Subject {
    Item(TrashKind, i64),
    // No item here. A window can still have a draft for something an earlier backup doesn't have.
    Absent,
    // Only an unfamiliar name could hide a copy of what goes.
    Unknown,
}

/// draftAbout in the window names the thing before the next dot. Two fields
/// are more specific: edits of comments, and comments to an agent on the phone.
fn draft_of(conn: &Connection, key: &str) -> Result<Subject, CoreError> {
    use Subject::*;
    let Some((about, field)) = key.strip_prefix(DRAFT).and_then(|key| key.split_once('.')) else {
        return Ok(Unknown);
    };
    if about == "opinions" {
        use nonlinear_wire::{OpinionSource, SaidId};
        let Some(place) = without_copy_number(field).strip_prefix("opinion ") else {
            return Ok(Unknown);
        };
        let source = place.strip_suffix(" time").unwrap_or(place);
        return Ok(match serde_json::from_str::<OpinionSource>(source) {
            Ok(OpinionSource::Page { id, .. }) => Item(TrashKind::Page, id),
            Ok(OpinionSource::Chat { chat, .. }) => Item(TrashKind::Chat, chat),
            Ok(OpinionSource::Room { post, .. }) => match post {
                SaidId::Message(id) => Item(TrashKind::Message, id),
                SaidId::Comment(id) => Item(TrashKind::Comment, id),
            },
            Err(_) if source == "idea" => Absent,
            Err(_) => Unknown,
        });
    }
    // No item in the trash can own these, whatever the stored value looks like.
    if about == "initiative-0"
        || about == "sidebar"
        || ["welcome", "add-team"].contains(&about)
        || (about == "tab-layout"
            && (without_copy_number(field) == "name" || field.starts_with("rename ")))
        || (about == "owner"
            && (matches!(
                without_copy_number(field),
                "name" | "waits_for_me" | "chat suggestion"
            ) || field.starts_with("finding.")))
    {
        return Ok(Absent);
    }
    if matches!(
        without_copy_number(field),
        "long chat tokens" | "long chat percent" | "long chat after"
    ) {
        if about == "owner" {
            return Ok(Absent);
        }
        if let Some(crew) = about.strip_prefix("crew-") {
            return Ok(crew.parse().map_or(Unknown, |id| Item(TrashKind::Crew, id)));
        }
    }
    if about == "chat" {
        return Ok(without_copy_number(field)
            .parse()
            .map_or(Unknown, |id| Item(TrashKind::Chat, id)));
    }
    let Some((kind, name)) = about.split_once('-') else {
        return Ok(Unknown);
    };
    // A review belongs to a GitHub pull request. An issue linked to it can
    // disappear without taking the review (or its unsent words) along.
    if kind == "review" && name.parse::<i64>().is_ok_and(|id| id > 0) {
        return Ok(Absent);
    }
    if kind == "initiative" {
        return Ok(name
            .parse()
            .map_or(Unknown, |id| Item(TrashKind::Initiative, id)));
    }
    if kind == "team" {
        let id = conn
            .query_row("SELECT id FROM teams WHERE prefix = ?1", [name], |r| {
                r.get(0)
            })
            .optional()?;
        return Ok(id.map_or(Absent, |id| Item(TrashKind::Team, id)));
    }
    if kind == "room" {
        if let Some(id) = without_copy_number(field)
            .strip_prefix("become m")
            .and_then(|n| n.parse::<i64>().ok())
            && conn.query_row(
                "SELECT EXISTS(SELECT 1 FROM messages WHERE id=?1)",
                [id],
                |r| r.get::<_, bool>(0),
            )?
        {
            return Ok(Item(TrashKind::Message, id));
        }
        // `room-project-2` goes with its project. The room of everyone, `room-one-4` and
        // `room-pair-4-5` go with nothing that the trash can hold. The room of an issue has the
        // issue's own ID. Any other kind is one that nobody knows here yet.
        let is_number = |id: &str| id.parse::<i64>().is_ok();
        return Ok(match name.split_once('-') {
            None if name == "everyone" => Absent,
            Some(("project", id)) => id
                .parse()
                .map_or(Unknown, |id| Item(TrashKind::Project, id)),
            Some(("one", id)) if is_number(id) => Absent,
            Some(("pair", both))
                if both
                    .split_once('-')
                    .is_some_and(|(a, b)| is_number(a) && is_number(b)) =>
            {
                Absent
            }
            _ => Unknown,
        });
    }
    if kind == "rule" {
        // A new one is nothing yet that the trash could hold.
        return Ok(name
            .parse()
            .map_or(Absent, |id| Item(TrashKind::HouseRule, id)));
    }
    if matches!(kind, "template" | "rules") {
        if kind == "template"
            && let Some((_, number)) = name.split_once('-')
            && let Ok(template) = number.parse::<i64>()
            && conn.query_row(
                "SELECT EXISTS(SELECT 1 FROM templates WHERE id=?1)",
                [template],
                |r| r.get::<_, bool>(0),
            )?
        {
            return Ok(Item(TrashKind::Template, template));
        }
        let first = name.split('-').next().unwrap_or_default();
        // A new shared template belongs to no team.
        if kind == "template" && first == "all" {
            return Ok(Absent);
        }
        let Ok(id) = first.parse::<i64>() else {
            return Ok(Unknown);
        };
        // Two windows editing the same rule can leave a separate "other 7 1" draft.
        let mut original = without_copy_number(field);
        while let Some((name, copy)) = original
            .strip_prefix("other ")
            .and_then(|s| s.rsplit_once(' '))
            && copy.parse::<u32>().is_ok()
        {
            original = name;
        }
        if kind == "rules"
            && let Ok(rule) = original.parse::<i64>()
            && conn.query_row(
                "SELECT EXISTS(SELECT 1 FROM automations WHERE id=?1 AND team_id=?2)",
                (rule, id),
                |r| r.get::<_, bool>(0),
            )?
        {
            return Ok(Item(TrashKind::Automation, rule));
        }
        let is_there = conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM teams WHERE id = ?1)",
            [id],
            |r| r.get::<_, bool>(0),
        )?;
        return Ok(if is_there {
            Item(TrashKind::Team, id)
        } else {
            Absent
        });
    }
    let Ok(id) = name.parse::<i64>() else {
        return Ok(Unknown);
    };
    if kind == "project"
        && let Some(milestone) = field.strip_prefix("milestone ")
        && let Some((Ok(milestone), _)) = milestone.split_once(' ').map(|(n, at)| (n.parse(), at))
        && conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM milestones WHERE id = ?1 AND project_id = ?2)",
            [milestone, id],
            |r| r.get(0),
        )?
    {
        return Ok(Item(TrashKind::Milestone, milestone));
    }
    let kind = match kind {
        "crew" => {
            let Some(on) = field.strip_prefix("comment on ") else {
                return Ok(Unknown);
            };
            return issue_draft(conn, without_copy_number(on), "comment");
        }
        "folder" => TrashKind::DocsFolder,
        "page" => TrashKind::Page,
        "chat" => TrashKind::Chat,
        "canvas" => TrashKind::Canvas,
        "note" => TrashKind::Note,
        "comment" => TrashKind::Comment,
        "fact" => TrashKind::Fact,
        "label" => TrashKind::Label,
        "saved" => TrashKind::View,
        "project" => TrashKind::Project,
        "status" => {
            let team = conn
                .query_row("SELECT team_id FROM statuses WHERE id = ?1", [id], |r| {
                    r.get(0)
                })
                .optional()?;
            return Ok(team.map_or(Absent, |id| Item(TrashKind::Team, id)));
        }
        "ask" => {
            let issue = conn
                .query_row("SELECT issue_id FROM asks WHERE id = ?1", [id], |r| {
                    r.get::<_, Option<i64>>(0)
                })
                .optional()?;
            return Ok(issue
                .flatten()
                .map_or(Absent, |id| Item(TrashKind::Issue, id)));
        }
        // Issue IDs are in capitals. A new draft's own name can look like an ID.
        _ if crate::issues::shown_id(about).as_deref() == Some(about) => {
            return issue_draft(conn, about, field);
        }
        _ => return Ok(Unknown),
    };
    Ok(Item(kind, id))
}

fn issue_draft(conn: &Connection, name: &str, field: &str) -> Result<Subject, CoreError> {
    let issue = match crate::issues::known_issue(conn, name) {
        Ok((issue, _)) => issue.id,
        Err(CoreError::NotFound(_)) => return Ok(Subject::Absent),
        Err(CoreError::Invalid(_)) => return Ok(Subject::Unknown),
        Err(e) => return Err(e),
    };
    // A comment that is changed, or that becomes a decision or a fact: both begin with a copy of it.
    let field = without_copy_number(field);
    if let Some(comment) = field
        .strip_prefix("comment ")
        .or_else(|| field.strip_prefix("become c"))
        .and_then(|n| n.parse::<i64>().ok())
    {
        let belongs = conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM comments WHERE id = ?1 AND issue_id = ?2)",
            params![comment, issue],
            |row| row.get::<_, bool>(0),
        )?;
        return Ok(if belongs {
            Subject::Item(TrashKind::Comment, comment)
        } else {
            Subject::Absent
        });
    }
    if let Some(file) = field
        .strip_prefix("file ")
        .and_then(|tail| tail.split_once(' '))
        .and_then(|(n, _)| n.parse::<i64>().ok())
    {
        return Ok(
            if conn.query_row(
                "SELECT EXISTS(SELECT 1 FROM attachments WHERE id = ?1 AND issue_id = ?2)",
                [file, issue],
                |row| row.get(0),
            )? {
                Subject::Item(TrashKind::File, file)
            } else {
                Subject::Absent
            },
        );
    }
    Ok(Subject::Item(TrashKind::Issue, issue))
}

#[cfg(test)]
#[test]
fn what_the_window_and_phone_keep_each_draft_with() -> Result<(), CoreError> {
    use crate::testing::{Bench, owner_ctx};
    use Subject::*;
    use TrashKind::*;
    let b = Bench::quick();
    // store/ops.ts (draftAbout, draftsOf), issue/props.ts, parts/question and verdict,
    // brain, project, crew, inbox, waiting, preferences, welcome, docs, the gallery
    // and phone/screens/crew/drafts.ts. See also web/scripts/drafts.test.ts.
    let forms: &[(Subject, &[&str])] = &[
        (
            Item(Issue, 1),
            &[
                "draft.TST-1.title",
                "draft.TST-1.description",
                "draft.TST-1.touches",
                "draft.TST-1.done_means",
                "draft.TST-1.line 3",
                "draft.TST-1.new line",
                "draft.TST-1.new line 2",
                "draft.TST-1.tick 3",
                "draft.TST-1.comment",
                "draft.TST-1.room file",
                "draft.TST-1.code quotes",
                "draft.TST-1.comment-2",
                "draft.TST-1.output comment",
                "draft.TST-1.answer 3",
                "draft.TST-1.check 30",
                "draft.TST-1.send back 30",
                "draft.TST-1.prove",
                "draft.TST-1.check",
                "draft.TST-1.prove.text",
                "draft.TST-1.area",
                "draft.TST-1.attach.name",
                "draft.crew-4.comment on TST-1",
                "draft.crew-4.comment on TST-1-2",
            ],
        ),
        (
            Item(Comment, 1),
            &[
                "draft.TST-1.comment 1",
                "draft.TST-1.comment 1-2",
                "draft.TST-1.comment 1-2-2",
                "draft.comment-1.body",
                "draft.TST-1.become c1",
                "draft.TST-1.become c1-2",
            ],
        ),
        (
            Item(Team, 1),
            &[
                "draft.team-TST.new-field",
                "draft.team-TST.view-name",
                "draft.team-TST.name",
                "draft.team-TST.shown_name",
                "draft.team-TST.new project name",
                "draft.team-TST.new project goal",
                "draft.team-TST.new project mark",
                "draft.team-TST.new project lead",
                "draft.status-1.name",
                "draft.template-1-new.Title",
                "draft.template-1-new.Text",
                "draft.template-1-new.Done means",
                "draft.template-1-new.Sub-issues",
                "draft.template-1-new.Name",
                "draft.template-1-7.Text",
                "draft.rules-1.new",
                "draft.rules-1.7",
                "draft.rules-1.other 7",
                "draft.rules-1.hand on",
                "draft.rules-1-schedule.new",
                "draft.rules-1-schedule.7",
            ],
        ),
        (
            Item(Project, 2),
            &[
                "draft.project-2.long chat percent",
                "draft.project-2.long chat tokens",
                "draft.project-2.view-name",
                "draft.project-2.name",
                "draft.project-2.goal",
                "draft.project-2.shown_name",
                "draft.project-2.lead kind",
                "draft.project-2.lead name",
                "draft.project-2.lead who",
                "draft.project-2.lead face",
                "draft.project-2.lead place",
                "draft.project-2.lead model",
                "draft.project-2.lead effort",
                "draft.project-2.lead notes",
                "draft.project-2.note 4 title 0",
                "draft.project-2.note 4 tick 0",
                "draft.project-2.agreement",
                "draft.project-2.new rule",
                "draft.project-2.new decision",
                "draft.project-2.new learned",
                "draft.project-2.update",
                "draft.project-2.update health",
                "draft.project-2.new milestone name",
                "draft.project-2.new milestone note",
                "draft.project-2.new milestone due_on",
                "draft.project-2.new milestone due_by",
                "draft.project-2.milestone 3 name",
                "draft.project-2.milestone 3 note",
                "draft.project-2.milestone 3 due_on",
                "draft.project-2.milestone 3 due_by",
                "draft.room-project-2.comment",
                "draft.room-project-2.code quotes",
                "draft.room-project-2.comment names",
                "draft.room-project-2.become m41",
            ],
        ),
        (
            Item(Crew, 4),
            &[
                "draft.crew-4.long chat percent",
                "draft.crew-4.long chat tokens",
            ],
        ),
        (Item(View, 2), &["draft.saved-2.view-name"]),
        (Item(Fact, 3), &["draft.fact-3.text", "draft.fact-3.text.2"]),
        (Item(Label, 4), &["draft.label-4.name"]),
        (
            Item(Chat, 5),
            &[
                "draft.chat.5",
                "draft.chat.5-2",
                "draft.chat-5.long chat percent",
                "draft.chat-5.long chat tokens",
                "draft.chat-5.words",
                "draft.chat-5.about",
                "draft.chat-5.answer 3",
                "draft.chat-5.picks",
                "draft.chat-5.code quotes",
                "draft.chat-5.name",
                "draft.chat-5.instructions",
                "draft.chat-5.line stop",
                "draft.chat-5.chapter 3",
            ],
        ),
        (
            Item(Canvas, 99),
            &[
                "draft.canvas-99.note",
                "draft.canvas-99.note place",
                "draft.canvas-99.note for",
            ],
        ),
        (Item(Note, 99), &["draft.note-99.answer"]),
        (
            Item(HouseRule, 7),
            &["draft.rule-7.words", "draft.rule-7.whom"],
        ),
        (
            Item(Initiative, 3),
            &[
                "draft.initiative-3.name",
                "draft.initiative-3.goal",
                "draft.initiative-3.parent",
                "draft.initiative-3.projects",
            ],
        ),
        (
            Absent,
            &[
                "draft.TST-1.comment 99",
                "draft.TST-1.become c99",
                "draft.ask-8.answer 8",
                "draft.owner.long chat percent",
                "draft.owner.long chat tokens",
                "draft.sidebar.new",
                "draft.review-7.review",
                "draft.review-7.reply thread-1",
                "draft.review-7.resolve thread-1",
                "draft.review-7.leave out reply thread-1",
                "draft.review-7.leave out resolve thread-1",
                "draft.review-7.leave out review",
                "draft.owner.name",
                "draft.owner.name-2",
                "draft.owner.name-2-3",
                "draft.owner.waits_for_me",
                "draft.opinions.opinion idea",
                "draft.opinions.opinion idea time",
                "draft.tab-layout.name",
                "draft.tab-layout.rename 12345678-1234-1234-1234-123456789abc",
                "draft.welcome.team",
                "draft.welcome.team-2",
                "draft.welcome.prefix",
                "draft.welcome.folder",
                "draft.welcome.agent",
                "draft.owner.chat suggestion",
                "draft.template-99-new.Title",
                "draft.rules-99.new",
                "draft.rule-new.words",
                "draft.rule-new.whom",
                "draft.initiative-0.name",
                "draft.initiative-0.goal",
                "draft.initiative-0.parent",
                "draft.initiative-0.projects",
                "draft.room-everyone.comment",
                "draft.room-everyone.code quotes",
                "draft.room-everyone.comment names",
                "draft.room-everyone.become m41",
                "draft.room-one-4.comment",
                "draft.room-one-4.code quotes",
                "draft.room-one-4.comment names",
                "draft.room-one-4.become m41",
                "draft.room-pair-4-5.comment",
                "draft.room-pair-4-5.code quotes",
                "draft.add-team.like",
                "draft.add-team.name",
                "draft.add-team.name-2",
                "draft.add-team.prefix",
            ],
        ),
        (
            Item(Page, 100),
            &[
                "draft.page-100.name",
                "draft.page-100.text",
                "draft.page-100.text-7",
                "draft.page-100.how",
                "draft.page-100.wrong",
                "draft.page-100.page note 2 3 4",
                "draft.page-100.page note 2 3 4 for",
            ],
        ),
        (
            Item(DocsFolder, 5),
            &[
                "draft.folder-5.file path/one.md",
                "draft.folder-5.create path",
                "draft.folder-5.rename path/one.md",
            ],
        ),
        // New items and draftsOf's fallback for a new call.
        (
            Unknown,
            &[
                "draft.d1",
                "draft.new.7",
                "draft.new.title",
                "draft.new-1c3d.title",
                "draft.new-1c3d.description",
                "draft.new-1c3d.done_means",
                "draft.new-1c3d.picks",
                "draft.new.one",
                "draft.new.two",
                "draft.new.three",
                "draft.new.four",
                "draft.new.five",
                "draft.new.six",
                "draft.made-up.note",
                "draft.create.create.title",
                "draft.call_owner.call_owner",
                "draft.file_issue.file_issue.title",
                "draft.file_issue.file_issue.description",
                "draft.file_issue.file_issue.area",
                "draft.file_issue.file_issue.labels",
                "draft.file_issue.file_issue.done_means",
                "draft.file_issue.file_issue.touches",
                "draft.file_issue.file_issue.name",
                "draft.crew-4.strengths",
                "draft.crew-4.name",
                "draft.crew-4.account",
                "draft.crew-4.family",
                "draft.crew.agent 4 name",
                "draft.crew.agent 4 strengths",
                "draft.crew.agent 4 portrait",
                "draft.crew.agent 4 teams",
                "draft.crew.agent 4 account",
                "draft.crew.new name",
                "draft.crew.new strengths",
                "draft.crew.new teams",
                "draft.crew.new account",
                "draft.crew.new portrait",
                "draft.crew.model 4",
                "draft.crew.account kind",
                "draft.crew.account name",
            ],
        ),
    ];
    // A copied idea and its deadline share the source, including a draft kept beside another.
    b.store.read(|conn| {
        for (source, expected) in [
            (json!({"page":{"id":100,"project":null}}), Item(Page, 100)),
            (json!({"chat":{"chat":5,"said":3}}), Item(Chat, 5)),
            (
                json!({"room":{"room":"everyone","post":{"message":41}}}),
                Item(Message, 41),
            ),
            (
                json!({"room":{"room":{"issue":"TST-1"},"post":{"comment":1}}}),
                Item(Comment, 1),
            ),
        ] {
            for suffix in ["", " time-2"] {
                let key = format!("draft.opinions.opinion {source}{suffix}");
                assert_eq!(draft_of(conn, &key)?, expected, "{key}");
            }
        }
        // A kind of room that nobody knows yet could keep a copy of anything.
        for name in [
            "draft.room-later-1.comment",
            "draft.room-everyone-2.comment",
            "draft.room-one-x.comment",
            "draft.room-pair-4.comment",
            "draft.room-project-x.comment",
        ] {
            assert_eq!(draft_of(conn, name)?, Unknown, "{name}");
        }
        Ok(())
    })?;
    // Before the issue and comment existed, and with a missing team and status,
    // none of those names should be mistaken for an unfamiliar format.
    b.store.read(|conn| {
        for (expected, names) in forms {
            for name in *names {
                let missing = name
                    .replace("team-TST.", "team-OTH.")
                    .replace("status-1.", "status-99.");
                let subject = draft_of(conn, &missing)?;
                assert_eq!(subject == Unknown, *expected == Unknown, "{missing}");
            }
        }
        Ok(())
    })?;
    let issue = b.issue("One");
    b.store.comment(&owner_ctx(), &issue, "A comment")?;
    b.store.read(|conn| {
        for (expected, names) in forms {
            for name in *names {
                assert_eq!(draft_of(conn, name)?, *expected, "{name}");
                if *expected == Unknown {
                    assert!(independent(&name[DRAFT.len()..], ""), "{name}");
                }
            }
        }
        Ok(())
    })
}

/// New writing that belongs elsewhere. A new call without an issue goes by
/// the name of the call twice (draftsOf).
fn independent(name: &str, from: &str) -> bool {
    let Some((about, field)) = name.split_once('.') else {
        // screens/new/draft.ts keeps a new issue under its own ID alone.
        return !name.is_empty() && from.is_empty();
    };
    matches!(about, "new" | "crew" | "made-up")
        || (about.starts_with("crew-")
            && matches!(field, "name" | "strengths" | "account" | "family"))
        // screens/new/kept.ts keeps a new issue in parts, under a name of its own.
        || (about.starts_with("new-")
            && matches!(field, "title" | "description" | "done_means" | "picks"))
        || (from.is_empty() && !about.is_empty() && field.split('.').next() == Some(about))
}

/// A draft carries a copy of the old words. If it also has words of its own, the
/// owner must first decide what happens to them, even on a save that came in late.
pub(crate) fn remove_drafts(
    conn: &Connection,
    these: &[ShownInTrash],
    anyway: Option<&str>,
    goes: impl Fn(TrashKind, i64) -> bool,
) -> Result<(), CoreError> {
    let mut mark = Sha256::new();
    mark.update(serde_json::to_vec(these)?);
    let mut keys = Vec::new();
    let mut words = Vec::new();
    let mut count = 0;
    let mut statement = conn.prepare(&format!(
        "SELECT key, value FROM prefs WHERE {DRAFTS} ORDER BY key"
    ))?;
    let mut rows = statement.query([])?;
    while let Some(row) = rows.next()? {
        let key: String = row.get(0)?;
        let subject = draft_of(conn, &key)?;
        match subject {
            Subject::Absent => continue,
            Subject::Item(kind, id) if !goes(kind, id) => continue,
            _ => {}
        }
        let name = &key[DRAFT.len()..];
        let field = name
            .split_once('.')
            .map_or("", |(_, field)| without_copy_number(field));
        let draft = stored_draft(row.get(1)?);
        let pair = as_draft(&draft).map(|draft| (draft.from, draft.text));
        // An unknown format can have copied words in either half.
        if subject == Subject::Unknown
            && pair.is_some_and(|(from, text)| {
                independent(name, from) || (from.trim().is_empty() && text.trim().is_empty())
            })
        {
            continue;
        }
        mark.update(serde_json::to_vec(&(&key, &draft))?);
        let mark_choice =
            matches!(subject, Subject::Item(TrashKind::Team, _)) && field == "new project mark";
        let room_choice = matches!(
            subject,
            Subject::Item(TrashKind::Issue | TrashKind::Project, _)
        ) && matches!(field, "room reply" | "room file" | "comment names");
        if subject == Subject::Unknown
            || pair.is_none_or(|(from, text)| {
                !text.trim().is_empty()
                    && text != from
                    && !room_choice
                    && !(mark_choice
                        && matches!(text, "prog" | "rev" | "check" | "done" | "stuck" | "mut"))
            })
        {
            count += 1;
            if count <= 10 {
                words.push(about_draft(conn, subject, field)?);
            }
        }
        keys.push(key);
    }
    let mut code =
        conn.prepare("SELECT issue_id, key, revision, draft FROM code_drafts ORDER BY key")?;
    let mut rows = code.query([])?;
    while let Some(row) = rows.next()? {
        let issue: i64 = row.get(0)?;
        if !goes(TrashKind::Issue, issue) {
            continue;
        }
        let key: String = row.get(1)?;
        let revision: String = row.get(2)?;
        let draft: String = row.get(3)?;
        mark.update(serde_json::to_vec(&("code", issue, key, revision, &draft))?);
        count += 1;
        if count <= 10 {
            let name = crate::issues::issue_name(conn, issue)?;
            // The folder is an opaque identifier. Show the same path as the Code tab.
            let mut line = format!("You had begun to edit a file on {name}.");
            if let Ok(draft) = serde_json::from_str::<nonlinear_wire::CodeDraft>(&draft) {
                line.push('\n');
                line.push_str(&nonlinear_wire::line_shown(&draft.path));
            }
            words.push(line);
        }
    }
    let mut updates = conn.prepare(
        "SELECT project_id, id, upto FROM updates
         WHERE state='draft' AND trashed_at IS NULL ORDER BY id",
    )?;
    let mut rows = updates.query([])?;
    while let Some(row) = rows.next()? {
        let project: i64 = row.get(0)?;
        if goes(TrashKind::Project, project) {
            // Each revision has its own event number, even when the row stays.
            mark.update(serde_json::to_vec(&(
                "update",
                project,
                row.get::<_, i64>(1)?,
                row.get::<_, i64>(2)?,
            ))?);
            count += 1;
            if count <= 10 {
                let item = crate::trash::Binned::numbered(conn, TrashKind::Project, project)?;
                words.push(format!("There's an unpublished update for {}.", item.name));
            }
        }
    }
    if count > 0 {
        let shown = hex(&mark.finalize()[..8]);
        if anyway != Some(&shown) {
            if count > 10 {
                words.push(format!("… and {} more.", count - 10));
            }
            let message = format!(
                "Nothing was removed. These drafts may be the only copies.\n{}\nRemove them for good too?",
                words.join("\n")
            );
            return Err(CoreError::Unsent { message, shown });
        }
    }
    for key in keys {
        conn.execute("DELETE FROM prefs WHERE key = ?1", [key])?;
    }
    Ok(())
}

fn about_draft(conn: &Connection, subject: Subject, field: &str) -> Result<String, CoreError> {
    let Subject::Item(kind, id) = subject else {
        return Ok("There is a draft whose subject Nonlinear couldn't identify. It may contain a copy of the removed words.".into());
    };
    let item = crate::trash::Binned::numbered(conn, kind, id)?;
    let what = match kind {
        TrashKind::Issue => {
            let doing = match field.split_whitespace().next() {
                Some("comment") => "write a comment on",
                Some("answer") => "answer a question on",
                Some("check" | "send") => "write a check on",
                Some("line" | "new" | "done_means") => "change what counts as done on",
                Some("tick" | "prove") => "write a proof for",
                Some("title") => "change the title of",
                Some("description") => "change the description of",
                Some("touches") => "change the list of files on",
                Some("area") => "change the area of",
                _ => "write about",
            };
            format!("{doing} {}", item.name)
        }
        TrashKind::Comment => match item.issue {
            Some(issue) => format!(
                "{} {}",
                if field.starts_with("become ") {
                    "make something of a comment on"
                } else {
                    "change a comment on"
                },
                crate::issues::issue_name(conn, issue)?
            ),
            None => format!("change {}", item.name),
        },
        TrashKind::Team if field.starts_with("new project ") => {
            format!("write about a new project for {}", item.name)
        }
        TrashKind::Fact => "change something in the shared brain".into(),
        TrashKind::Milestone => format!("change {}", item.name),
        TrashKind::View => format!("edit {}", item.name),
        TrashKind::OwnField => format!("edit {}", item.name),
        TrashKind::Chat => format!("write a message in {}", item.name),
        _ => format!("write about {}", item.name),
    };
    Ok(format!("You had begun to {what}."))
}

/// What the owner has begun to write for an issue goes with it when it gets another ID,
/// in the same step, and back with it too. Nothing is written over. Where a draft of that
/// name is there already, the text that comes is added below it, and to a title behind
/// it. Of two choices the newer one stays. Where something is there that is no draft, or can't
/// be read any more, that stays as it is, and the draft that comes is kept beside it under a
/// name of its own: it may be somebody's words all the same. What is no draft by its form
/// stays where it is.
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
        let Some(Draft { text, chosen, .. }) = coming.as_ref().and_then(as_draft) else {
            continue;
        };
        // As it is kept, and not as far as it can be read: what can't be read is there too.
        let kept = stored_now(tx.conn, &there)?;
        let kept: Option<Option<Value>> = kept.map(|kept| serde_json::from_str(&kept).ok());
        let goes_to = match kept.as_ref().map(|kept| kept.as_ref().and_then(as_draft)) {
            None => Some(there),
            // A draft with nothing in it has nothing to lose. It makes room, and so does an
            // older choice for a newer one.
            Some(Some(kept)) if kept.text.trim().is_empty() || chosen > kept.chosen => {
                tx.conn
                    .execute("DELETE FROM prefs WHERE key = ?1", [&there])?;
                Some(there)
            }
            Some(Some(Draft {
                from: before,
                text: kept,
                chosen: there_since,
            })) => {
                if there_since.is_none() && !has_each_line(kept, text) {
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
    crate::account_notices::validate(key, value)?;
    if text.len() > PREF {
        return refuse(format!(
            "What is kept under one name can be {} at most. Make it shorter.",
            nonlinear_wire::size_down(PREF as u64)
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

pub(crate) fn save_pref(
    conn: &Connection,
    now: crate::Ms,
    key: &str,
    text: &str,
) -> rusqlite::Result<()> {
    if text == "null" {
        conn.execute("DELETE FROM prefs WHERE key = ?1", [key])?;
    } else {
        conn.execute(
            "INSERT INTO prefs(key, value, updated_at) VALUES(?1, ?2, ?3)
                     ON CONFLICT(key) DO UPDATE SET value = excluded.value,
                         updated_at = excluded.updated_at",
            params![key, text, now],
        )?;
    }
    Ok(())
}
