//! Words for a shell.

/// A word as a shell has to get it, so that it stays one word and nothing else.
pub fn for_a_shell(word: &str) -> String {
    let plain = |c: char| c.is_alphanumeric() || "-_./:@".contains(c);
    if !word.is_empty() && word.chars().all(plain) {
        word.into()
    } else {
        format!("'{}'", word.replace('\'', r"'\''"))
    }
}

/// The word that `for_a_shell` has written as this. None for whatever else a shell would read,
/// also if it came to the same: with a `;` or a `$(…)` in it, it could be a second command.
pub(crate) fn from_a_shell(written: &str) -> Option<String> {
    let inside = written.strip_prefix('\'');
    let inside = inside.and_then(|rest| rest.strip_suffix('\''));
    let word = inside.map_or_else(|| written.into(), |inside| inside.replace(r"'\''", "'"));
    (for_a_shell(&word) == written).then_some(word)
}
