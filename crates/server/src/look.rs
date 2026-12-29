//! How the page looks before anything of it runs: the theme and the font that the owner chose.
//! The page asks for that itself too, but until then it would show the usual colors.

use nonlinear_core::Store;
use serde_json::Value;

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
/// `mac`: as the Mac is. Only the page can find that out, see `web/public/assets/first-look.js`.
const MODES: [&str; 3] = ["mac", "light", "dark"];

/// What `web/index.html` says: light on a light Mac, dark on a dark one.
const BY_THE_MAC: &str = "light dark";

/// The tag that says what the browser paints before any of our colors.
fn scheme(content: &str) -> String {
    format!(r#"<meta name="color-scheme" content="{content}""#)
}

pub(crate) struct Look {
    theme: &'static str,
    mode: &'static str,
    font: &'static str,
}

impl Default for Look {
    fn default() -> Look {
        Look {
            theme: THEMES[0],
            mode: MODES[0],
            font: FONTS[0],
        }
    }
}

impl Look {
    /// What the owner chose. What isn't known here, or can't be read, is the usual one: the
    /// page has to come in any case, and says itself what is wrong with the database.
    pub(crate) fn chosen(store: &Store) -> Look {
        let one_of = |key: &str, known: &[&'static str], usual: &'static str| {
            let chosen = store.pref(key).ok().flatten();
            let name = chosen.as_ref().and_then(Value::as_str);
            known
                .iter()
                .find(|known| Some(**known) == name)
                .map_or(usual, |known| *known)
        };
        let usual = Look::default();
        Look {
            theme: one_of("look.theme", &THEMES, usual.theme),
            mode: one_of("look.mode", &MODES, usual.mode),
            font: one_of("look.font", &FONTS, usual.font),
        }
    }

    /// The page with its look in the first tag. And with what the browser paints before our
    /// colors are there: by the Mac only if that is the choice. Else a page that is to be
    /// dark would be white for a moment on a light Mac.
    pub(crate) fn put_on(&self, page: &str) -> String {
        let Look { theme, mode, font } = self;
        let side = if *mode == "dark" { "dark" } else { "light" };
        let tag =
            format!(r#"<html data-theme="{theme}-{side}" data-mode="{mode}" data-font="{font}""#);
        let ground = match *mode {
            "mac" => BY_THE_MAC,
            one => one,
        };
        page.replacen("<html", &tag, 1)
            .replacen(&scheme(BY_THE_MAC), &scheme(ground), 1)
    }
}
