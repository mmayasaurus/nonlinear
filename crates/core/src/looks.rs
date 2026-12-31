//! How the window looks. The look that is on is one value, the preference `look`, so that every
//! window hears of a change as of any other. What was saved under a name are rows: a preference
//! that is written over is gone.

use nonlinear_wire::{FontRef, Look, LookMode, Looks, OwnFont, SavedLook, Sides, name_key};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use crate::crew::readable_name;
use crate::prefs::pref;
use crate::store::newest_event;
use crate::trash::{Binned, table, word};
use crate::undo::Event;
use crate::undo_rules::events_of_step;
use crate::{Actor, ChangedSince, CoreError, Ctx, Store, TrashKind, Tx};

/// The preference with the look that is on. `set_pref` refuses this name.
pub(crate) const LOOK: &str = "look";

/// More themes than anybody can try, and more letters than a name of ours has. A look is kept in
/// the history with each change.
const THEMES_AT_MOST: usize = 100;
const LONGEST_NAME: usize = 64;

impl Store {
    /// The look that is on. Nothing if nobody has chosen one, or if it can't be read: then the
    /// usual one counts.
    pub fn look(&self) -> Result<Option<Look>, CoreError> {
        self.read(look)
    }

    /// Puts a look on every window. Gives back the numbers of the events that can be taken back,
    /// none if it was so already. Owner only, as everything here.
    pub fn set_look(&self, ctx: &Ctx, look: &Look) -> Result<Vec<i64>, CoreError> {
        may_change(ctx)?;
        let checked = check(look);
        self.write(ctx, "set_look", look, |tx| {
            checked?;
            let since = newest_event(tx.conn)?;
            set(tx, Some(look))?;
            events_of_step(tx.conn, since)
        })
    }

    /// Keeps a look under a name that no other one has. Gives back its number.
    pub fn save_look(&self, ctx: &Ctx, name: &str, look: &Look) -> Result<i64, CoreError> {
        may_change(ctx)?;
        let checked = check(look).and_then(|()| readable_name(name));
        self.write(ctx, "save_look", &(name, look), |tx| {
            let name = checked?;
            not_taken(tx.conn, &name, None)?;
            // Both are about the window that shows it, and not about the look itself.
            let look = Look {
                on: None,
                paint: Sides::default(),
                ..look.clone()
            };
            tx.conn.execute(
                "INSERT INTO looks(name, look, saved_at) VALUES(?1, ?2, ?3)",
                params![name, serde_json::to_string(&look)?, tx.now],
            )?;
            let id = tx.conn.last_insert_rowid();
            let after = json!({ "look": id, "name": name });
            tx.event("look.add", None, Value::Null, after)?;
            Ok(id)
        })
    }

    /// Gives a saved look another name. Gives back what `set_look` does.
    pub fn rename_look(&self, ctx: &Ctx, id: i64, name: &str) -> Result<Vec<i64>, CoreError> {
        may_change(ctx)?;
        let checked = readable_name(name);
        self.write(ctx, "rename_look", &(id, name), |tx| {
            let name = checked?;
            not_taken(tx.conn, &name, Some(id))?;
            let since = newest_event(tx.conn)?;
            rename(tx, TrashKind::Look, id, &name)?;
            events_of_step(tx.conn, since)
        })
    }

    /// The looks that were saved, and the owner's own fonts.
    pub fn looks(&self) -> Result<Looks, CoreError> {
        self.read(|conn| {
            let mut statement = conn
                .prepare("SELECT id, name, look FROM looks WHERE trashed_at IS NULL ORDER BY id")?;
            let mut rows = statement.query([])?;
            let mut saved = Vec::new();
            while let Some(row) = rows.next()? {
                // One from a newer version can be of another form. It stays in the database, and
                // the others and the fonts are there all the same.
                let Ok(look) = serde_json::from_str(&row.get::<_, String>(2)?) else {
                    continue;
                };
                saved.push(SavedLook {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    look,
                });
            }
            let fonts: Vec<OwnFont> = crate::fonts::all(conn)?;
            Ok(Looks { saved, fonts })
        })
    }
}

pub(crate) fn may_change(ctx: &Ctx) -> Result<(), CoreError> {
    // Checked here because a repeated request never reaches the change.
    if ctx.actor == Actor::Owner {
        return Ok(());
    }
    Err(CoreError::Forbidden(
        "Only the owner can change how the window looks and works.".into(),
    ))
}

fn look(conn: &Connection) -> Result<Option<Look>, CoreError> {
    Ok(pref(conn, LOOK)?.and_then(|kept| serde_json::from_value(kept).ok()))
}

/// Refuses what could never have come from the page. A name that isn't known here is no reason:
/// a newer version may have chosen it, and the usual one shows for it.
fn check(look: &Look) -> Result<(), CoreError> {
    let refuse = |why: String| Err(CoreError::Invalid(why));
    let built = look.fonts.values().filter_map(|font| match font {
        FontRef::Built(name) => Some(name),
        FontRef::Own(_) => None,
    });
    let names = [&look.theme, &look.icons];
    let mut names = names.into_iter().chain(built).chain(look.own.keys());
    let is_a_name = |name: &String| {
        let plain = |b: u8| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-';
        !name.is_empty() && name.len() <= LONGEST_NAME && name.bytes().all(plain)
    };
    if names.any(|name| !is_a_name(name)) || look.own.len() > THEMES_AT_MOST {
        return refuse(
            "This look names something that Nonlinear doesn't have. Choose a theme, icons and \
             fonts on the page \"Appearance\"."
                .into(),
        );
    }
    let colors = look.own.values().chain([&look.paint]);
    for color in colors.flat_map(|sides| sides.light.values().chain(sides.dark.values())) {
        if !is_a_color(color) {
            return refuse(format!(
                "\"{}\" isn't a color. Use the form #2e4a86.",
                crate::given_back(color)
            ));
        }
    }
    Ok(())
}

/// `#` and six hexadecimal digits. The server writes these into a style sheet, so nothing else
/// may ever get through.
pub fn is_a_color(color: &str) -> bool {
    color
        .strip_prefix('#')
        .is_some_and(|digits| digits.len() == 6 && digits.bytes().all(|b| b.is_ascii_hexdigit()))
}

/// Keeps the look and says so in the history, with all of it on both sides: only so can it be
/// taken back. Nothing if it is so already.
fn set(tx: &Tx, to: Option<&Look>) -> Result<(), CoreError> {
    let before = look(tx.conn)?;
    if before.as_ref() == to {
        return Ok(());
    }
    match to {
        Some(to) => tx.conn.execute(
            "INSERT INTO prefs(key, value, updated_at) VALUES(?1, ?2, ?3)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value,
                 updated_at = excluded.updated_at",
            params![LOOK, serde_json::to_string(to)?, tx.now],
        )?,
        None => tx
            .conn
            .execute("DELETE FROM prefs WHERE key = ?1", [LOOK])?,
    };
    tx.event(
        "look.wear",
        None,
        json!({ "worn": before }),
        json!({ "worn": to }),
    )
}

/// What a line of the history says of a look: "Black Sheep, dark, with your own colors".
pub(crate) fn words(side: &Value) -> Option<String> {
    let Ok(Some(look)) = serde_json::from_value::<Option<Look>>(side["worn"].clone()) else {
        return side.get("worn").map(|_| "Nonlinear’s own look".into());
    };
    let theme: Vec<String> = look.theme.split('-').map(crate::things::begin).collect();
    let mode = match look.mode {
        LookMode::Light => "light",
        LookMode::Dark => "dark",
        LookMode::Mac => "matches your Mac",
    };
    let mut words = vec![theme.join(" "), mode.into()];
    let own = look.own.get(&look.theme);
    if own.is_some_and(|sides| !sides.light.is_empty() || !sides.dark.is_empty()) {
        words.push("your own colors".into());
    }
    if !look.fonts.is_empty() {
        words.push("your own choice of fonts".into());
    }
    if look.icons != "pencil" {
        words.push(format!("{} icons", look.icons));
    }
    if look.rows == nonlinear_wire::RowHeight::Compact {
        words.push("tight rows".into());
    }
    Some(words.join(", "))
}

/// Puts the look from before an event on again. If it is another one by now than that event
/// left, also what whoever takes it back has to see first.
pub(crate) fn worn_again(
    tx: &Tx,
    event: &Event,
    last: i64,
) -> Result<(String, Option<ChangedSince>), CoreError> {
    let read = |side: &Value| serde_json::from_value::<Option<Look>>(side["worn"].clone());
    let was = read(&event.before)?;
    // Only to say whether somebody changed it since. What can't be read counts as changed.
    let left = read(&event.after).ok();
    let now = look(tx.conn)?;
    let since = if now == was || Some(&now) == left.as_ref() {
        None
    } else {
        Some(ChangedSince {
            what: "the window".into(),
            field: None,
            called: "look".into(),
            now: words(&json!({ "worn": now })),
            back: words(&event.before),
            by: Some("owner".into()),
            at: when(tx.conn, "kind = 'look.wear'", [event.id, last])?,
            also: None,
        })
    };
    set(tx, was.as_ref())?;
    Ok(("Your window looks as it did before.".into(), since))
}

/// When something was changed last between these two events.
fn when(conn: &Connection, what: &str, between: [i64; 2]) -> Result<Option<i64>, CoreError> {
    let sql = format!(
        "SELECT at FROM events WHERE {what} AND id > ?1 AND id <= ?2 ORDER BY id DESC LIMIT 1"
    );
    Ok(conn.query_row(&sql, between, |r| r.get(0)).optional()?)
}

// ---- The names of looks and fonts ----

/// Refuses the name that another saved look has. `but`: the one that is called so already.
fn not_taken(conn: &Connection, name: &str, but: Option<i64>) -> Result<(), CoreError> {
    match is_taken(conn, name, but)? {
        false => Ok(()),
        true => Err(CoreError::Invalid(format!(
            "You already have a look called \"{name}\". Choose another name."
        ))),
    }
}

fn is_taken(conn: &Connection, name: &str, but: Option<i64>) -> Result<bool, CoreError> {
    let mut statement =
        conn.prepare("SELECT name FROM looks WHERE trashed_at IS NULL AND id IS NOT ?1")?;
    let mut names = statement.query([but])?;
    while let Some(row) = names.next()? {
        if name_key(&row.get::<_, String>(0)?) == name_key(name) {
            return Ok(true);
        }
    }
    Ok(false)
}

/// Refuses to let a look out of the trash if another one took its name meanwhile.
pub(crate) fn comes_back(conn: &Connection, id: i64) -> Result<(), CoreError> {
    let sql = "SELECT name FROM looks WHERE id = ?1";
    let name: String = conn.query_row(sql, [id], |r| r.get(0))?;
    if is_taken(conn, &name, Some(id))? {
        return Err(CoreError::Invalid(format!(
            "There is another look called \"{name}\" by now, so this one can't come back. Give \
             that one another name first, or put it into the trash."
        )));
    }
    Ok(())
}

/// Gives a saved look or a font another name, unless it has it already.
pub(crate) fn rename(tx: &Tx, kind: TrashKind, id: i64, name: &str) -> Result<(), CoreError> {
    let one = Binned::numbered(tx.conn, kind, id)?.outside(tx.conn)?;
    let table = table(kind);
    let sql = format!("SELECT name FROM {table} WHERE id = ?1");
    let old: String = tx.conn.query_row(&sql, [one.id], |r| r.get(0))?;
    if old == name {
        return Ok(());
    }
    let sql = format!("UPDATE {table} SET name = ?1 WHERE id = ?2");
    tx.conn.execute(&sql, params![name, id])?;
    let word = word(kind);
    tx.event(
        &format!("{word}.name"),
        None,
        json!({ word: id, "name": old }),
        json!({ word: id, "name": name }),
    )
}

/// Gives a saved look or a font the name back that it had before an event.
pub(crate) fn named_again(
    tx: &Tx,
    event: &Event,
    last: i64,
) -> Result<(String, Option<ChangedSince>), CoreError> {
    let kind = match event.kind.as_str() {
        "font.name" => TrashKind::Font,
        _ => TrashKind::Look,
    };
    let word = word(kind);
    let id = event.after[word].as_i64().unwrap_or_default();
    let name = |side: &Value| side["name"].as_str().unwrap_or_default().to_owned();
    let (was, left) = (name(&event.before), name(&event.after));
    let sql = format!("SELECT name FROM {} WHERE id = ?1", table(kind));
    let now: Option<String> = tx.conn.query_row(&sql, [id], |r| r.get(0)).optional()?;
    let now = now.unwrap_or_default();
    let since = if now == was || now == left {
        None
    } else {
        let its = format!("kind = '{word}.name' AND after ->> '{word}' = {id}");
        Some(ChangedSince {
            what: format!("{word} number {id}"),
            field: None,
            called: "name".into(),
            now: Some(now),
            back: Some(was.clone()),
            by: Some("owner".into()),
            at: when(tx.conn, &its, [event.id, last])?,
            also: None,
        })
    };
    if kind == TrashKind::Look {
        not_taken(tx.conn, &was, Some(id))?;
    }
    rename(tx, kind, id, &was)?;
    Ok((format!("The {word} is called \"{was}\" again."), since))
}
