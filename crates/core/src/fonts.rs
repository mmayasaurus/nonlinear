//! The owner's own fonts. Their files are kept as every other file, so they are in the backups and
//! are looked after in the same way. Here is what a file of one has to be, and which files belong
//! together.

use std::fs::File;
use std::io::Read;
use std::path::Path;

use nonlinear_wire::{FontFile, OwnFont, name_key};
use rusqlite::{Connection, params};
use serde_json::{Value, json};
use skrifa::raw::{FileRef, TableProvider};
use skrifa::string::StringId;
use skrifa::{MetadataProvider, Tag};

use crate::crew::readable_name;
use crate::files::{cant_look, whole_file};
use crate::looks::{may_change, rename};
use crate::sent::{is_attached, is_named_from_now};
use crate::store::newest_event;
use crate::undo_rules::events_of_step;
use crate::{CoreError, Ctx, Store, TrashKind};

/// What the file of a font says about itself.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ReadFont {
    /// Nothing if it says no name that can be shown.
    pub family: Option<String>,
    /// From the lightest to the boldest. A file with one weight has the same twice.
    pub weight: (u16, u16),
    pub italic: bool,
}

const FOR_WEBSITES: &str = "This font is made for websites. Nonlinear takes fonts that end in \
                            .ttf or .otf. The place you got it from often has one of those too.";
const SEVERAL: &str = "This file has several fonts in it. Nonlinear takes them one by one, in \
                       files that end in .ttf or .otf.";
const NO_FONT: &str = "This file isn't a font, or it is damaged. Nonlinear takes fonts that end \
                       in .ttf or .otf.";
const DAMAGED: &str = "This font is damaged: a part of it is missing. Download it again, then \
                       add it.";

/// Reads what a font is called and which weights it has. Refuses whatever isn't a whole TTF or
/// OTF font, in words that the page shows as they are.
pub fn read_font(bytes: &[u8]) -> Result<ReadFont, CoreError> {
    let refuse = |why: &str| CoreError::Invalid(why.into());
    if bytes.is_empty() {
        return Err(refuse("This file is empty. Download the font again."));
    }
    if bytes.starts_with(b"wOF2") || bytes.starts_with(b"wOFF") {
        return Err(refuse(FOR_WEBSITES));
    }
    let font = match FileRef::new(bytes) {
        Ok(FileRef::Font(font)) => font,
        Ok(FileRef::Collection(_)) => return Err(refuse(SEVERAL)),
        Err(_) => return Err(refuse(NO_FONT)),
    };
    // A list of parts can be whole while the file ends in the middle of one of them.
    let records = font.table_directory().table_records();
    let ends_inside = records.iter().all(|part| {
        let end = u64::from(part.offset()) + u64::from(part.length());
        end <= bytes.len() as u64
    });
    let draws = [b"glyf", b"CFF ", b"CFF2"].map(|tag| font.table_data(Tag::new(tag)).is_some());
    let has_letters = font.charmap().mappings().next().is_some();
    if !ends_inside || font.head().is_err() || font.maxp().is_err() {
        return Err(refuse(DAMAGED));
    }
    if !draws.contains(&true) || !has_letters {
        return Err(refuse(
            "This font has no letters that Nonlinear can show. Choose another one.",
        ));
    }
    // A family with many weights names itself in a field of its own. The older field has "Inter
    // Light" there, and the files of one font would become several.
    let family = [StringId::TYPOGRAPHIC_FAMILY_NAME, StringId::FAMILY_NAME]
        .into_iter()
        .filter_map(|id| font.localized_strings(id).english_or_first())
        .find_map(|name| readable_name(&name.chars().collect::<String>()).ok());
    // What CSS takes for a weight goes from 1 to 1,000. The number of a damaged one can be any.
    #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
    let weight = |weight: f32| weight.clamp(1.0, 1000.0) as u16;
    let its = font.attributes();
    let axis = font.axes().get_by_tag(Tag::new(b"wght"));
    let weight = match axis {
        Some(axis) if axis.min_value() <= axis.max_value() => {
            (weight(axis.min_value()), weight(axis.max_value()))
        }
        _ => (weight(its.weight.value()), weight(its.weight.value())),
    };
    Ok(ReadFont {
        family,
        weight,
        italic: its.style != skrifa::attribute::Style::Normal,
    })
}

impl Store {
    /// Adds the file of a font that was sent before. Another file of the same family goes to the
    /// font that is there already: regular, bold and italic are one font. Gives back the number
    /// of the font. Owner only.
    pub fn add_font(&self, ctx: &Ctx, sha: &str, file_name: &str) -> Result<i64, CoreError> {
        may_change(ctx)?;
        // Before the change, which makes everyone else wait.
        let read = self.blob_path(sha).and_then(|path| {
            let bytes = beginning_or_all(&path).map_err(|_| cant_look(self.dir()))?;
            Ok((read_font(&bytes)?, bytes.len() as u64))
        });
        let sha = sha.to_ascii_lowercase();
        let asked = (&sha, file_name);
        let id = self.write_naming(ctx, "add_font", &asked, &[&sha], |tx| {
            let (font, size) = read?;
            // Nobody named the file until now, so it can have been cleared away since.
            whole_file(tx.conn, self.dir(), &sha, Ok(Some(size)))?;
            let family = match font.family {
                Some(family) => family,
                None => {
                    let stem = Path::new(file_name).file_stem().unwrap_or_default();
                    readable_name(&stem.to_string_lossy())?
                }
            };
            let there = of_family(tx.conn, &family)?;
            if let Some(id) = there {
                let sql = "SELECT EXISTS(SELECT 1 FROM font_files WHERE font_id = ?1 AND sha = ?2)";
                if tx.conn.query_row(sql, params![id, sha], |r| r.get(0))? {
                    return Ok(id);
                }
            }
            is_named_from_now(tx, self.dir(), &sha)?;
            let id = match there {
                Some(id) => id,
                None => {
                    tx.conn.execute(
                        "INSERT INTO fonts(name, family, added_at) VALUES(?1, ?1, ?2)",
                        params![family, tx.now],
                    )?;
                    tx.conn.last_insert_rowid()
                }
            };
            let (from, to) = font.weight;
            tx.conn.execute(
                "INSERT INTO font_files(font_id, sha, size, weight_from, weight_to, italic)
                 VALUES(?1, ?2, ?3, ?4, ?5, ?6)",
                params![
                    id,
                    sha,
                    i64::try_from(size).unwrap_or(i64::MAX),
                    from,
                    to,
                    font.italic
                ],
            )?;
            let after = json!({ "font": id, "name": family });
            tx.event("font.add", None, Value::Null, after)?;
            Ok(id)
        })?;
        // As in `attach`: whoever sends the same file again changes nothing, but has sent it.
        let _ = self.without_history(|tx| is_attached(tx, &sha));
        Ok(id)
    }

    /// Gives a font another name. Gives back the numbers of the events that can be taken back.
    pub fn rename_font(&self, ctx: &Ctx, id: i64, name: &str) -> Result<Vec<i64>, CoreError> {
        may_change(ctx)?;
        let checked = readable_name(name);
        self.write(ctx, "rename_font", &(id, name), |tx| {
            let since = newest_event(tx.conn)?;
            rename(tx, TrashKind::Font, id, &checked?)?;
            events_of_step(tx.conn, since)
        })
    }
}

/// The whole file if it begins as a font does. Of anything else only the beginning, which is enough
/// to say what is wrong with it: a film can be sent here too.
fn beginning_or_all(path: &Path) -> std::io::Result<Vec<u8>> {
    let mut file = File::open(path)?;
    let mut bytes = Vec::new();
    Read::by_ref(&mut file).take(4).read_to_end(&mut bytes)?;
    if matches!(bytes.as_slice(), [0, 1, 0, 0] | b"OTTO" | b"true" | b"ttcf") {
        file.read_to_end(&mut bytes)?;
    }
    Ok(bytes)
}

/// The font whose files call themselves so. One in the trash stays there.
fn of_family(conn: &Connection, family: &str) -> Result<Option<i64>, CoreError> {
    let mut statement =
        conn.prepare("SELECT id, family FROM fonts WHERE trashed_at IS NULL ORDER BY id")?;
    let mut rows = statement.query([])?;
    while let Some(row) = rows.next()? {
        if name_key(&row.get::<_, String>(1)?) == name_key(family) {
            return Ok(Some(row.get(0)?));
        }
    }
    Ok(None)
}

/// Every font that isn't in the trash.
pub(crate) fn all(conn: &Connection) -> Result<Vec<OwnFont>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT f.id, f.name, i.sha, i.size, i.weight_from, i.weight_to, i.italic
         FROM fonts f JOIN font_files i ON i.font_id = f.id
         WHERE f.trashed_at IS NULL ORDER BY f.id, i.italic, i.weight_from, i.id",
    )?;
    let mut rows = statement.query([])?;
    let mut fonts: Vec<OwnFont> = Vec::new();
    while let Some(row) = rows.next()? {
        let id = row.get(0)?;
        let file = FontFile {
            sha: row.get(2)?,
            size: u64::try_from(row.get::<_, i64>(3)?).unwrap_or_default(),
            weight: (row.get(4)?, row.get(5)?),
            italic: row.get(6)?,
        };
        match fonts.last_mut().filter(|font| font.id == id) {
            Some(font) => font.files.push(file),
            None => fonts.push(OwnFont {
                id,
                name: row.get(1)?,
                files: vec![file],
            }),
        }
    }
    Ok(fonts)
}

#[cfg(test)]
#[test]
fn whatever_somebody_adds_is_read_or_refused_and_never_breaks_anything() {
    use rand::{RngExt, SeedableRng, rngs::StdRng};
    let web = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../web/fonts");
    let file = |name: &str| std::fs::read(web.join(name)).unwrap();
    for (name, family, weight) in [
        ("lexend/Lexend.ttf", "Lexend", (100, 900)),
        ("nunito/Nunito.ttf", "Nunito", (200, 1000)),
        (
            "jetbrains-mono/JetBrainsMono.ttf",
            "JetBrains Mono",
            (100, 800),
        ),
    ] {
        let read = read_font(&file(name)).unwrap();
        let family = Some(family.to_owned());
        assert_eq!(
            read,
            ReadFont {
                family,
                weight,
                italic: false
            }
        );
    }
    let font = file("lexend/Lexend.ttf");
    let refused = |bytes: &[u8]| read_font(bytes).unwrap_err().to_string();
    assert_eq!(refused(&file("literata/Literata.woff2")), FOR_WEBSITES);
    assert_eq!(refused(b""), "This file is empty. Download the font again.");
    assert_eq!(refused(b"Just a text."), NO_FONT);
    assert_eq!(refused(&font[..font.len() / 2]), DAMAGED);
    let mut random = StdRng::seed_from_u64(4);
    for _ in 0..1000 {
        let mut broken = font.clone();
        for _ in 0..20 {
            // Most of what says anything about the font stands at its beginning.
            let end = if random.random() { 2000 } else { broken.len() };
            let at = random.random_range(0..end);
            broken[at] = random.random();
        }
        let _ = read_font(&broken);
    }
}

/// The file is read before the change, and cleared away before the change has begun.
#[test]
fn a_font_whose_file_was_cleared_away_meanwhile_is_refused() {
    use crate::testing::{Bench, owner_ctx};
    let b = Bench::quick();
    let font = include_bytes!("../../../web/fonts/lexend/Lexend.ttf");
    let (sha, _) = b.store.save_blob(&owner_ctx(), &font[..]).unwrap();
    let path = b.store.blob_path(&sha).unwrap();
    let gate = b.store.naming.lock().unwrap();
    let added = std::thread::scope(|s| {
        let adding = s.spawn(|| b.store.add_font(&owner_ctx(), &sha, "Lexend.ttf"));
        // Until it has read the file and waits. If this is too short, it is refused all the same.
        std::thread::sleep(std::time::Duration::from_millis(500));
        std::fs::remove_file(path).unwrap();
        drop(gate);
        adding.join().unwrap()
    });
    assert!(added.is_err(), "{added:?}");
    assert!(b.store.looks().unwrap().fonts.is_empty());
}
