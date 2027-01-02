//! How names are compared, and which characters can't be taken for what they
//! look like. Both sides need these, so they are here and nowhere else.

use unicode_normalization::{UnicodeNormalization, char::is_combining_mark};

/// The form names, labels and areas are compared in.
pub fn name_key(name: &str) -> String {
    // Lowercasing alone has two Greek sigmas, by place in the word, so capitals
    // follow.
    as_seen(&name.nfc().collect::<String>().to_lowercase().to_uppercase())
}

/// What a reader can tell apart, capitals included: no invisible characters,
/// one space for each run of them and none at the ends.
pub fn as_seen(name: &str) -> String {
    let visible: String = name.chars().filter(|c| !is_invisible(*c)).collect();
    let spaced = visible.split_whitespace().collect::<Vec<_>>().join(" ");
    // Changing case and leaving characters out can put letters and accents side
    // by side that have a joined form, so this comes last.
    spaced.nfc().collect()
}

/// The characters that show as nothing: Unicode 18.0.0's property
/// Default_Ignorable_Code_Point, from
/// <https://www.unicode.org/Public/UCD/latest/ucd/DerivedCoreProperties.txt>,
/// with ranges that touch joined up. 4174 characters in all.
const INVISIBLE: [(char, char); 17] = [
    ('\u{ad}', '\u{ad}'),
    ('\u{34f}', '\u{34f}'),
    ('\u{61c}', '\u{61c}'),
    ('\u{115f}', '\u{1160}'),
    ('\u{17b4}', '\u{17b5}'),
    ('\u{180b}', '\u{180f}'),
    ('\u{200b}', '\u{200f}'),
    ('\u{202a}', '\u{202e}'),
    ('\u{2060}', '\u{206f}'),
    ('\u{3164}', '\u{3164}'),
    ('\u{fe00}', '\u{fe0f}'),
    ('\u{feff}', '\u{feff}'),
    ('\u{ffa0}', '\u{ffa0}'),
    ('\u{fff0}', '\u{fff8}'),
    ('\u{1bca0}', '\u{1bca3}'),
    ('\u{1d173}', '\u{1d17a}'),
    ('\u{e0000}', '\u{e0fff}'),
];

/// Whether a character shows as nothing.
pub fn is_invisible(c: char) -> bool {
    INVISIBLE
        .iter()
        .any(|(first, last)| (*first..=*last).contains(&c))
}

/// An invisible character that a name has no use for.
pub fn is_hidden(c: char) -> bool {
    is_invisible(c) && !may_be_kept(c)
}

/// The invisible characters that real words and emoji need, so that a name may
/// hold them: the joiners, the variation selectors and the tags of flag emoji.
/// `hidden_in` sees to it that tags are only ever in a flag.
fn may_be_kept(c: char) -> bool {
    matches!(
        c,
        '\u{200c}' | '\u{200d}' | '\u{180b}'..='\u{180d}' | '\u{180f}'
            | '\u{fe00}'..='\u{fe0f}' | '\u{e0100}'..='\u{e01ef}' | '\u{e0020}'..='\u{e007f}'
    )
}

/// Why a character can't be taken for what it looks like.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Hidden {
    /// A control character, tabs and line breaks among them.
    Control,
    /// One that changes which way the text around it reads.
    Turns,
    /// An invisible tag character outside a flag. Tags mirror the letters,
    /// digits and signs of plain English, so they can spell words that only a
    /// program reads.
    Tag,
    /// A variation selector or a joiner where no emoji or name needs one. In a
    /// row they can spell words too.
    Unseen,
}

/// The flags that are written with tags: England, Scotland and Wales.
const TAGGED_FLAGS: [&str; 3] = ["gbeng", "gbsct", "gbwls"];

/// Each character of a text, and why it is hidden if it is. The one place that
/// decides this, both for what is refused and for what a brief shows as
/// unreadable.
pub fn hidden_in(text: &str) -> Vec<(char, Option<Hidden>)> {
    let mut marked: Vec<(char, Option<Hidden>)> = text
        .chars()
        .map(|c| {
            let why = match c {
                '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}' => Some(Hidden::Turns),
                '\u{e0000}'..='\u{e007f}' => Some(Hidden::Tag),
                _ => c.is_control().then_some(Hidden::Control),
            };
            (c, why)
        })
        .collect();
    let han = |c| {
        matches!(c, '\u{3400}'..='\u{4dbf}' | '\u{4e00}'..='\u{9fff}' | '\u{f900}'..='\u{faff}'
            | '\u{20000}'..='\u{3ffff}')
    };
    let selector = |c| {
        matches!(c, '\u{180b}'..='\u{180d}' | '\u{180f}' | '\u{fe00}'..='\u{fe0f}'
            | '\u{e0100}'..='\u{e01ef}')
    };
    let joiner = |c| matches!(c, '\u{200c}' | '\u{200d}');
    for at in 1..=marked.len() {
        let (c, before) = (marked[at - 1].0, at.checked_sub(2).map(|i| marked[i].0));
        // A selector of the second set picks a form of a Chinese or Japanese
        // character, and means nothing anywhere else.
        let astray = matches!(c, '\u{e0100}'..='\u{e01ef}') && !before.is_some_and(han);
        let after_another =
            selector(c) && before.is_some_and(selector) || joiner(c) && before.is_some_and(joiner);
        // After a plain character none of them means anything, so one after
        // each letter could spell words too. Only a keycap begins that way.
        let after_plain = (selector(c) || joiner(c))
            && before.is_some_and(|before| {
                before.is_ascii() && !(c == '\u{fe0f}' && matches!(before, '0'..='9' | '#' | '*'))
            });
        // Persian joins its endings to words such as "PDF", so a joiner right
        // before a letter of that kind is meant.
        let joins = joiner(c)
            && marked.get(at).is_some_and(|&(next, _)| {
                next.is_alphabetic() && !next.is_ascii() && !is_hidden(next)
            });
        if astray || after_another || (after_plain && !joins) {
            marked[at - 1].1 = Some(Hidden::Unseen);
        }
    }
    for start in 0..marked.len() {
        if marked[start].0 != '\u{1f3f4}' {
            continue;
        }
        // A flag is the black flag, its code in tags, and the tag that ends it.
        // Any other code could be a word.
        for code in TAGGED_FLAGS {
            // Each letter's tag is 0xE0000 further on.
            let spelled = code
                .chars()
                .filter_map(|c| char::from_u32(0xe0000 + u32::from(c)))
                .chain(['\u{e007f}']);
            let end = start + 1 + code.len() + 1;
            let tags = marked.get(start + 1..end);
            if tags.is_some_and(|tags| tags.iter().map(|(c, _)| *c).eq(spelled)) {
                for (_, why) in &mut marked[start + 1..end] {
                    *why = None;
                }
            }
        }
    }
    marked
}

pub fn folded(part: &str) -> String {
    name_key(part)
        .nfd()
        .filter(|c| !is_combining_mark(*c))
        .collect()
}

/// Whether a file may hold passwords, by its name and by how it begins.
pub fn holds_passwords(path: &str, bytes: &[u8]) -> bool {
    let mut parts = path.split('/').map(folded);
    let name = parts.next_back().unwrap_or_default();
    let s = name.as_str();
    parts.any(|part| matches!(part.as_str(), ".SSH" | ".AWS" | ".GNUPG"))
        || matches!(
            s,
            ".ENV"
                | ".NPMRC"
                | ".NETRC"
                | ".PYPIRC"
                | ".PGPASS"
                | ".HTPASSWD"
                | "HTPASSWD"
                | ".GIT-CREDENTIALS"
                | "CREDENTIALS"
                | "CREDENTIALS.JSON"
        )
        || s.strip_prefix(".ENV.")
            .is_some_and(|of| !matches!(of, "EXAMPLE" | "SAMPLE" | "TEMPLATE"))
        || ["ID_RSA", "ID_DSA", "ID_ECDSA", "ID_ED25519", "SECRETS."]
            .iter()
            .any(|prefix| s.starts_with(prefix))
        || (s.starts_with("SERVICE-ACCOUNT") && s.ends_with(".JSON"))
        || s.contains(".TFSTATE")
        || [
            ".ENV",
            ".PEM",
            ".KEY",
            ".P12",
            ".PFX",
            ".JKS",
            ".KEYSTORE",
            ".KDBX",
        ]
        .iter()
        .any(|end| s.ends_with(end))
        || bytes[..bytes.len().min(4096)]
            .windows(b"PRIVATE KEY-----".len())
            .any(|w| w == b"PRIVATE KEY-----")
}

#[cfg(test)]
mod tests {
    use super::name_key;

    #[test]
    fn every_letter_and_its_capitals_get_one_key() {
        let mut split = Vec::new();
        for c in '\0'..=char::MAX {
            let upper: String = c.to_uppercase().collect();
            let lower: String = c.to_lowercase().collect();
            let own = c.to_string();
            if upper == own && lower == own {
                continue;
            }
            let keys = [name_key(&own), name_key(&upper), name_key(&lower)];
            if keys[0] != keys[1] || keys[0] != keys[2] {
                split.push(format!("U+{:04X} {c}: {keys:?}", u32::from(c)));
            }
        }
        assert!(split.is_empty(), "{}", split.join("\n"));
    }
}
