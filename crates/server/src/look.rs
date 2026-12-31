//! How the page looks before anything of it runs: what the owner chose. The page asks for that
//! itself too, but until then it would show the usual colors.
//!
//! What has a name of ours stands in the page's first tag. Own colors and the font of a part
//! have none, and the page's policy refuses styles inside of the page, so they come as a file of
//! their own, `/assets/look.css`. The page takes that file out again as soon as it wears the look
//! by itself.

use nonlinear_core::{Store, is_a_color};
use nonlinear_wire::{FontJob, FontRef, LookColors, LookMode, RowHeight};

/// The names that the page knows, the usual one first, as in `web/src/theme/palettes.ts` and
/// `fonts.ts`. A test there compares them. Nothing else gets into the page.
const THEMES: [&str; 6] = [
    "fleece",
    "black-sheep",
    "indigo",
    "madder",
    "marigold",
    "sea-glass",
];
const FONTS: [&str; 7] = [
    "atkinson",
    "inter",
    "lexend",
    "nunito",
    "literata",
    "shantell-sans",
    "mac",
];
/// For code. Any other part can have one of these too.
const CODE_FONTS: [&str; 2] = ["jetbrains-mono", "atkinson-mono"];
const ICONS: [&str; 3] = ["pencil", "stamp", "yarn"];
/// `mac`: as the Mac is. Only the page can find that out, see `web/public/assets/first-look.js`.
const MODES: [&str; 3] = ["mac", "light", "dark"];

/// What `web/index.html` says: light on a light Mac, dark on a dark one.
const BY_THE_MAC: &str = "light dark";

/// The page's own line for the file with colors and fonts, see `web/index.html`.
const SHEET: &str = r#"<link id="look" rel="stylesheet" href="/assets/look.css" />"#;

/// The tag that says what the browser paints before any of our colors.
fn scheme(content: &str) -> String {
    format!(r#"<meta name="color-scheme" content="{content}""#)
}

#[derive(Default)]
pub(crate) struct Look(Option<nonlinear_wire::Look>);

/// One of ours, or the usual one.
fn known(name: &str, ours: &[&'static str]) -> &'static str {
    let found = ours.iter().find(|one| **one == name);
    found.copied().unwrap_or(ours[0])
}

impl Look {
    /// What the owner chose. What isn't known here, or can't be read, is the usual one: the
    /// page has to come in any case, and says itself what is wrong with the database.
    pub(crate) fn chosen(store: &Store) -> Look {
        Look(store.look().ok().flatten())
    }

    fn theme(&self) -> &'static str {
        let name = self.0.as_ref().map_or("", |look| &look.theme);
        known(name, &THEMES)
    }

    /// The page with its look in the first tag. And with what the browser paints before our
    /// colors are there: by the Mac only if that is the choice. Else a page that is to be
    /// dark would be white for a moment on a light Mac.
    pub(crate) fn put_on(&self, page: &str) -> String {
        let look = self.0.as_ref();
        let mode = MODES[match look.map(|look| look.mode) {
            None | Some(LookMode::Mac) => 0,
            Some(LookMode::Light) => 1,
            Some(LookMode::Dark) => 2,
        }];
        let font = match look.and_then(|look| look.fonts.get(&FontJob::App)) {
            Some(FontRef::Built(name)) => known(name, &FONTS),
            _ => FONTS[0],
        };
        let (theme, side) = (self.theme(), if mode == "dark" { "dark" } else { "light" });
        let mut tag =
            format!(r#"<html data-theme="{theme}-{side}" data-mode="{mode}" data-font="{font}""#);
        // The usual ones have no word of their own.
        let icons = known(look.map_or("", |look| &look.icons), &ICONS);
        if icons != ICONS[0] {
            tag.push_str(&format!(r#" data-icons="{icons}""#));
        }
        if look.is_some_and(|look| look.rows == RowHeight::Compact) {
            tag.push_str(r#" data-rows="compact""#);
        }
        let ground = match mode {
            "mac" => BY_THE_MAC,
            one => one,
        };
        let page =
            page.replacen("<html", &tag, 1)
                .replacen(&scheme(BY_THE_MAC), &scheme(ground), 1);
        // Mostly there is nothing in that file. A page takes few files at its start, because it has
        // no key then: see `STRANGE` in `listen.rs`.
        match self.sheet().is_empty() {
            true => page.replacen(SHEET, "", 1),
            false => page,
        }
    }

    /// The colors and fonts that have no name of ours. Only for the page itself: a small picture
    /// of a theme in it has colors of its own. Only names from our lists stand in here, and
    /// colors that are `#` and six digits.
    pub(crate) fn sheet(&self) -> String {
        let mut sheet = String::new();
        let Some(look) = &self.0 else {
            return sheet;
        };
        let theme = self.theme();
        // They were worked out from the theme that was on. If this version doesn't have that one,
        // they belong to no other.
        if theme == look.theme {
            // Both, because only the page can find out whether the Mac is dark.
            for (side, colors) in [("light", &look.paint.light), ("dark", &look.paint.dark)] {
                let colors = lines(colors);
                if !colors.is_empty() {
                    sheet.push_str(&format!(
                        "html[data-theme='{theme}-{side}'] {{{colors} }}\n"
                    ));
                }
            }
            if !sheet.is_empty() {
                // As themes.css has it for every theme.
                sheet.push_str(
                    "@media (prefers-contrast: more) { html[data-theme] { --line: var(--mut); } }\n",
                );
            }
        }
        let mut fonts = String::new();
        for (job, font) in &look.fonts {
            // The first one stands in the page's tag. One of the owner's own isn't here yet.
            if let (false, FontRef::Built(name)) = (*job == FontJob::App, font)
                && let Some(name) = FONTS.iter().chain(&CODE_FONTS).find(|one| *one == name)
            {
                fonts.push_str(&format!(" --font-{}: var(--stack-{name});", word(job)));
            }
        }
        if !fonts.is_empty() {
            sheet.push_str(&format!("html[data-theme] {{{fonts} }}\n"));
        }
        sheet
    }
}

fn lines(colors: &LookColors) -> String {
    let good = colors.iter().filter(|(_, color)| is_a_color(color));
    good.map(|(name, color)| format!(" --{}: {color};", word(name)))
        .collect()
}

/// The word that a value of a fixed list is written with everywhere.
fn word(one: &impl serde::Serialize) -> String {
    let word = serde_json::to_value(one).ok();
    word.and_then(|word| word.as_str().map(str::to_owned))
        .unwrap_or_default()
}
