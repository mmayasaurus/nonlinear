//! Rules from `AGENTS.md` that hold across the core, server and app, checked directly against
//! the Rust sources (like `crates/app/tests/rules.rs` does for the Mac app).
//!
//! Comments, string literals (where only identifiers matter), test files with stand-ins, and
//! inline `#[cfg(test)]` blocks are skipped where appropriate, so adding comments, tests, or a
//! new file in the right place does not cause false failures.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::{Path, PathBuf};

fn workspace_root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..")
}

/// Every `.rs` file under `crates/`, keyed by forward-slash path relative to the workspace root.
fn all_rust_files() -> BTreeMap<String, String> {
    let root = workspace_root();
    let crates = root.join("crates");
    let mut found = BTreeMap::new();
    let mut stack = vec![crates];
    while let Some(dir) = stack.pop() {
        for entry in fs::read_dir(&dir).unwrap() {
            let path = entry.unwrap().path();
            if path.is_dir() {
                if path.file_name().is_some_and(|name| name == "target") {
                    continue;
                }
                stack.push(path);
            } else if path.extension().is_some_and(|ext| ext == "rs") {
                let rel = path
                    .strip_prefix(&root)
                    .unwrap()
                    .to_str()
                    .unwrap()
                    .replace('\\', "/");
                let text = fs::read_to_string(&path).unwrap();
                found.insert(rel, text);
            }
        }
    }
    assert!(
        found.len() > 50,
        "expected workspace sources, found {}",
        found.len()
    );
    found
}

/// Test suites, stand-in harnesses, and test-only drivers that may spawn stand-in scripts or
/// write fake settings files inside temporary folders.
fn is_test_file(rel: &str) -> bool {
    rel.contains("/tests/")
        || rel.ends_with("_tests.rs")
        || rel.ends_with("/tests.rs")
        || rel == "crates/core/src/testing.rs"
        || rel.starts_with("crates/proof/")
        || rel.starts_with("crates/carry-kit/")
        || rel == "crates/app/src/trial.rs"
}

fn is_ident(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || byte == b'_'
}

fn is_ident_char(ch: Option<char>) -> bool {
    ch.is_some_and(|ch| ch.is_alphanumeric() || ch == '_')
}

/// Strips `//` line comments and nested `/* ... */` block comments while preserving line numbers.
/// When `keep_strings` is `false`, string and raw-string literal contents are also blanked so
/// identifier searches never match error messages or test assertions.
fn strip_comments(src: &str, keep_strings: bool) -> String {
    let bytes = src.as_bytes();
    let mut out = String::with_capacity(src.len());
    let mut i = 0;
    while i < bytes.len() {
        // Line comment `// ...`
        if bytes[i] == b'/' && bytes.get(i + 1) == Some(&b'/') {
            i += 2;
            while i < bytes.len() && bytes[i] != b'\n' {
                i += 1;
            }
            continue;
        }
        // Nested block comment `/* ... */`
        if bytes[i] == b'/' && bytes.get(i + 1) == Some(&b'*') {
            let mut depth = 1usize;
            i += 2;
            out.push(' ');
            while i < bytes.len() && depth > 0 {
                if bytes[i] == b'/' && bytes.get(i + 1) == Some(&b'*') {
                    depth += 1;
                    i += 2;
                } else if bytes[i] == b'*' && bytes.get(i + 1) == Some(&b'/') {
                    depth -= 1;
                    i += 2;
                } else {
                    if bytes[i] == b'\n' {
                        out.push('\n');
                    }
                    i += 1;
                }
            }
            out.push(' ');
            continue;
        }
        // Raw string literal: `r"..."`, `r#"..."#`, `br#"..."#`, `cr#"..."#`
        if let Some((prefix_len, hashes)) = raw_string_start(bytes, i) {
            let start = i;
            i += prefix_len + hashes + 1; // past opening `"`
            while i < bytes.len() {
                if bytes[i] == b'"'
                    && bytes[i + 1..].len() >= hashes
                    && bytes[i + 1..i + 1 + hashes].iter().all(|b| *b == b'#')
                {
                    i += 1 + hashes;
                    break;
                }
                i += 1;
            }
            emit_literal(&src[start..i], keep_strings, &mut out);
            continue;
        }
        // Normal, byte, or C string literal: `"..."`, `b"..."`, `c"..."`
        if let Some(prefix_len) = quoted_string_start(bytes, i) {
            let start = i;
            i += prefix_len + 1; // past opening `"`
            while i < bytes.len() {
                if bytes[i] == b'\\' {
                    i = (i + 2).min(bytes.len());
                } else if bytes[i] == b'"' {
                    i += 1;
                    break;
                } else {
                    i += 1;
                }
            }
            emit_literal(&src[start..i], keep_strings, &mut out);
            continue;
        }
        // Char or byte literal (`'a'`, `'\''`, `'\u{1234}'`, `b'a'`), without confusing lifetimes (`'a`).
        if let Some(end) = char_literal_end(src, i) {
            emit_literal(&src[i..end], keep_strings, &mut out);
            i = end;
            continue;
        }
        let ch = src[i..].chars().next().unwrap();
        out.push(ch);
        i += ch.len_utf8();
    }
    out
}

fn raw_string_start(bytes: &[u8], i: usize) -> Option<(usize, usize)> {
    let prev_is_ident = i > 0 && is_ident(bytes[i - 1]);
    if prev_is_ident {
        return None;
    }
    let prefix_len = if bytes[i] == b'r' {
        1
    } else if matches!(bytes[i], b'b' | b'c') && bytes.get(i + 1) == Some(&b'r') {
        2
    } else {
        return None;
    };
    let mut j = i + prefix_len;
    while j < bytes.len() && bytes[j] == b'#' {
        j += 1;
    }
    (bytes.get(j) == Some(&b'"')).then_some((prefix_len, j - (i + prefix_len)))
}

fn quoted_string_start(bytes: &[u8], i: usize) -> Option<usize> {
    if bytes[i] == b'"' {
        return Some(0);
    }
    let prev_is_ident = i > 0 && is_ident(bytes[i - 1]);
    if !prev_is_ident && matches!(bytes[i], b'b' | b'c') && bytes.get(i + 1) == Some(&b'"') {
        return Some(1);
    }
    None
}

fn char_literal_end(src: &str, i: usize) -> Option<usize> {
    let bytes = src.as_bytes();
    let quote = if bytes[i] == b'\'' {
        i
    } else if bytes[i] == b'b'
        && (i == 0 || !is_ident(bytes[i - 1]))
        && bytes.get(i + 1) == Some(&b'\'')
    {
        i + 1
    } else {
        return None;
    };
    let after = quote + 1;
    if after >= bytes.len() {
        return None;
    }
    if bytes[after] == b'\\' {
        // Escaped char literal: `'\''`, `'\n'`, `'\x7f'`, `'\u{...}'`
        let mut j = after + 2;
        while j < bytes.len() && bytes[j] != b'\n' {
            if bytes[j] == b'\'' {
                return Some(j + 1);
            }
            j += 1;
        }
        return None;
    }
    let ch = src[after..].chars().next()?;
    if ch == '\n' || ch == '\'' {
        return None;
    }
    let close = after + ch.len_utf8();
    (bytes.get(close) == Some(&b'\'')).then_some(close + 1)
}

fn emit_literal(slice: &str, keep_strings: bool, out: &mut String) {
    if keep_strings {
        out.push_str(slice);
        return;
    }
    out.push('"');
    for ch in slice.chars() {
        if ch == '\n' {
            out.push('\n');
        }
    }
    out.push('"');
}

/// Removes inline `#[cfg(test)]` items (such as `#[cfg(test)] mod tests { ... }`) from
/// comment-stripped Rust code, preserving line numbers.
fn strip_cfg_test(code: &str) -> String {
    let bytes = code.as_bytes();
    let mut out = String::with_capacity(code.len());
    let mut i = 0;
    while i < bytes.len() {
        if let Some((prefix_len, hashes)) = raw_string_start(bytes, i) {
            let start = i;
            i += prefix_len + hashes + 1;
            while i < bytes.len() {
                if bytes[i] == b'"'
                    && bytes[i + 1..].len() >= hashes
                    && bytes[i + 1..i + 1 + hashes].iter().all(|b| *b == b'#')
                {
                    i += 1 + hashes;
                    break;
                }
                i += 1;
            }
            out.push_str(&code[start..i]);
            continue;
        }
        if let Some(prefix_len) = quoted_string_start(bytes, i) {
            let start = i;
            i += prefix_len + 1;
            while i < bytes.len() {
                if bytes[i] == b'\\' {
                    i = (i + 2).min(bytes.len());
                } else if bytes[i] == b'"' {
                    i += 1;
                    break;
                } else {
                    i += 1;
                }
            }
            out.push_str(&code[start..i]);
            continue;
        }
        if bytes[i] == b'#'
            && bytes.get(i + 1) == Some(&b'[')
            && let Some(attr_end) = matching_bracket(bytes, i + 1)
            && is_cfg_test_attr(&code[i + 2..attr_end])
        {
            let skip_to = skip_attached_item(code, attr_end + 1);
            for ch in code[i..skip_to].chars() {
                if ch == '\n' {
                    out.push('\n');
                }
            }
            i = skip_to;
            continue;
        }
        let ch = code[i..].chars().next().unwrap();
        out.push(ch);
        i += ch.len_utf8();
    }
    out
}

fn matching_bracket(bytes: &[u8], open: usize) -> Option<usize> {
    let mut depth = 0usize;
    let mut i = open;
    while i < bytes.len() {
        match bytes[i] {
            b'[' => depth += 1,
            b']' => {
                depth -= 1;
                if depth == 0 {
                    return Some(i);
                }
            }
            _ => {}
        }
        i += 1;
    }
    None
}

fn is_cfg_test_attr(inside: &str) -> bool {
    let compact: String = inside.chars().filter(|ch| !ch.is_whitespace()).collect();
    let Some(args) = compact
        .strip_prefix("cfg(")
        .and_then(|rest| rest.strip_suffix(')'))
    else {
        return false;
    };
    args == "test"
        || args
            .strip_prefix("all(")
            .and_then(|rest| rest.strip_suffix(')'))
            .is_some_and(|parts| parts.split(',').any(|part| part == "test"))
}

fn skip_attached_item(code: &str, mut i: usize) -> usize {
    let bytes = code.as_bytes();
    let mut brace_depth = 0usize;
    while i < bytes.len() {
        if let Some((prefix_len, hashes)) = raw_string_start(bytes, i) {
            i += prefix_len + hashes + 1;
            while i < bytes.len() {
                if bytes[i] == b'"'
                    && bytes[i + 1..].len() >= hashes
                    && bytes[i + 1..i + 1 + hashes].iter().all(|b| *b == b'#')
                {
                    i += 1 + hashes;
                    break;
                }
                i += 1;
            }
            continue;
        }
        if let Some(prefix_len) = quoted_string_start(bytes, i) {
            i += prefix_len + 1;
            while i < bytes.len() {
                if bytes[i] == b'\\' {
                    i = (i + 2).min(bytes.len());
                } else if bytes[i] == b'"' {
                    i += 1;
                    break;
                } else {
                    i += 1;
                }
            }
            continue;
        }
        match bytes[i] {
            b'{' => {
                brace_depth += 1;
                i += 1;
            }
            b'}' => {
                if brace_depth > 0 {
                    brace_depth -= 1;
                    i += 1;
                    if brace_depth == 0 {
                        return i;
                    }
                } else {
                    return i;
                }
            }
            b';' if brace_depth == 0 => return i + 1,
            _ => i += 1,
        }
    }
    bytes.len()
}

/// 1-indexed line numbers where `word` appears as a whole identifier.
fn word_lines(code: &str, word: &str) -> Vec<usize> {
    let mut lines = Vec::new();
    for (idx, line) in code.lines().enumerate() {
        for (at, _) in line.match_indices(word) {
            let before = line[..at].chars().next_back();
            let after = line[at + word.len()..].chars().next();
            if !is_ident_char(before) && !is_ident_char(after) {
                lines.push(idx + 1);
            }
        }
    }
    lines
}

/// 1-indexed line numbers where `needle` appears (literal substring, e.g. `Command::new`).
fn match_lines(code: &str, needle: &str) -> Vec<usize> {
    let mut lines = Vec::new();
    for (idx, line) in code.lines().enumerate() {
        if line.contains(needle) {
            lines.push(idx + 1);
        }
    }
    lines
}

/// Finds every occurrence of any whole identifier in `targets` inside comment- and string-stripped
/// Rust code, paired with its 1-indexed line number and outermost enclosing `fn` name.
fn calls_with_enclosing_fn(code: &str, targets: &[&str]) -> Vec<(usize, String, String)> {
    let bytes = code.as_bytes();
    let mut results = Vec::new();
    let mut fns: Vec<(String, usize)> = Vec::new();
    let mut pending_fn: Option<String> = None;
    let mut depth = 0usize;
    let mut line = 1usize;
    let mut i = 0usize;

    while i < bytes.len() {
        match bytes[i] {
            b'\n' => {
                line += 1;
                i += 1;
            }
            b'{' => {
                depth += 1;
                if let Some(name) = pending_fn.take() {
                    fns.push((name, depth));
                }
                i += 1;
            }
            b'}' => {
                while fns.last().is_some_and(|(_, d)| *d == depth) {
                    fns.pop();
                }
                depth = depth.saturating_sub(1);
                i += 1;
            }
            b';' => {
                // Trait or extern `fn foo(...);` without a body.
                pending_fn = None;
                i += 1;
            }
            b if is_ident(b) => {
                let start = i;
                while i < bytes.len() && is_ident(bytes[i]) {
                    i += 1;
                }
                let word = &code[start..i];
                if word == "fn" {
                    // Look ahead for the function's name (skipping whitespace).
                    let mut j = i;
                    while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                        j += 1;
                    }
                    let name_start = j;
                    while j < bytes.len() && is_ident(bytes[j]) {
                        j += 1;
                    }
                    if j > name_start {
                        pending_fn = Some(code[name_start..j].to_owned());
                    }
                } else if targets.contains(&word) {
                    // Skip the `fn <target>` definition identifier itself.
                    let is_def = pending_fn.as_deref() == Some(word) && fns.is_empty();
                    if !is_def {
                        let enclosing = fns
                            .first()
                            .map(|(name, _)| name.clone())
                            .or_else(|| pending_fn.clone())
                            .unwrap_or_else(|| "<top-level>".to_owned());
                        results.push((line, enclosing, word.to_owned()));
                    }
                }
            }
            _ => i += 1,
        }
    }
    results
}

/// Finds every literal pattern in `needles` paired with its enclosing `fn` name.
fn patterns_with_enclosing_fn(code: &str, needles: &[&str]) -> Vec<(usize, String, String)> {
    let bytes = code.as_bytes();
    let mut results = Vec::new();
    let mut fns: Vec<(String, usize)> = Vec::new();
    let mut pending_fn: Option<String> = None;
    let mut depth = 0usize;
    let mut line = 1usize;
    let mut i = 0usize;

    while i < bytes.len() {
        for &needle in needles {
            if code[i..].starts_with(needle) {
                let enclosing = fns
                    .first()
                    .map(|(name, _)| name.clone())
                    .or_else(|| pending_fn.clone())
                    .unwrap_or_else(|| "<top-level>".to_owned());
                results.push((line, enclosing, needle.to_owned()));
            }
        }
        match bytes[i] {
            b'\n' => {
                line += 1;
                i += 1;
            }
            b'{' => {
                depth += 1;
                if let Some(name) = pending_fn.take() {
                    fns.push((name, depth));
                }
                i += 1;
            }
            b'}' => {
                while fns.last().is_some_and(|(_, d)| *d == depth) {
                    fns.pop();
                }
                depth = depth.saturating_sub(1);
                i += 1;
            }
            b';' => {
                pending_fn = None;
                i += 1;
            }
            b if is_ident(b) => {
                let start = i;
                while i < bytes.len() && is_ident(bytes[i]) {
                    i += 1;
                }
                if &code[start..i] == "fn" {
                    let mut j = i;
                    while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                        j += 1;
                    }
                    let name_start = j;
                    while j < bytes.len() && is_ident(bytes[j]) {
                        j += 1;
                    }
                    if j > name_start {
                        pending_fn = Some(code[name_start..j].to_owned());
                    }
                }
            }
            _ => i += 1,
        }
    }
    results
}

fn is_under(rel: &str, file: &str, dir: &str) -> bool {
    rel == file || rel.starts_with(dir)
}

#[test]
fn places_of_this_mac_is_only_called_by_the_finished_app() {
    let mut found: BTreeMap<String, Vec<usize>> = BTreeMap::new();
    let files = all_rust_files();
    for (rel, text) in &files {
        if rel == "crates/server/tests/rules.rs" {
            continue;
        }
        // Scan tests too: AGENTS.md forbids calling `Places::of_this_mac` in any test.
        let code = strip_comments(text, false);
        let lines = word_lines(&code, "of_this_mac");
        if !lines.is_empty() {
            found.insert(rel.clone(), lines);
        }
    }
    let unexpected: Vec<String> = found
        .iter()
        .filter(|(rel, lines)| {
            !(rel.as_str() == "crates/server/src/programs.rs" && lines.len() == 1
                || rel.as_str() == "crates/app/src/given.rs" && lines.len() == 1)
        })
        .map(|(rel, lines)| format!("{rel}:{lines:?}"))
        .collect();
    assert!(
        unexpected.is_empty(),
        "Rule broken: `Places::of_this_mac` finds the owner's real AI programs, so only \
         `crates/app/src/given.rs` may call it (once), and no test may ever call it.\n\
         Where the rule stands: AGENTS.md, under \"The owner's AI programs\".\n\
         Unexpected uses: {unexpected:?}"
    );
    assert!(
        found.contains_key("crates/server/src/programs.rs")
            && found.contains_key("crates/app/src/given.rs"),
        "expected `of_this_mac` in programs.rs and given.rs, found: {found:?}"
    );
    // And in `given.rs` it must stay behind `feature = "everyday"`.
    let given = strip_comments(&files["crates/app/src/given.rs"], true);
    let given_lines: Vec<&str> = given.lines().collect();
    let call_line = found["crates/app/src/given.rs"][0];
    let before = given_lines[call_line.saturating_sub(2)];
    assert!(
        before.contains("feature = \"everyday\""),
        "Rule broken: `Places::of_this_mac` in `crates/app/src/given.rs` must only run in the \
         finished app (`#[cfg(feature = \"everyday\")]`).\n\
         Where the rule stands: AGENTS.md, under \"The owner's AI programs\".\n\
         Line {call_line} was preceded by: {before}"
    );
}

#[test]
fn only_settings_file_writes_to_ai_program_settings() {
    const SETTINGS_STRINGS: [&str; 4] = [
        "\"settings.json\"",
        "\"hooks.json\"",
        "\".claude\"",
        "\".codex\"",
    ];
    const SETTINGS_IDENTS: [&str; 1] = ["usual_folder"];
    const SETTINGS_FIELDS: [&str; 5] = [
        "settings_file::",
        "places.claude",
        "places.codex",
        "self.claude",
        "self.codex",
    ];
    const DIRECT_WRITES: [&str; 11] = [
        "fs::write",
        "File::create",
        "File::create_new",
        "OpenOptions",
        "NamedTempFile",
        "write_all",
        ".persist(",
        ".persist_noclobber(",
        "fs::rename",
        "renameat_with",
        "fs::remove_file",
    ];

    let mut direct_write_violations = Vec::new();
    let mut settings_file_callers = Vec::new();

    for (rel, text) in all_rust_files() {
        if is_test_file(&rel) {
            continue;
        }
        let with_strings = strip_cfg_test(&strip_comments(&text, true));
        let no_strings = strip_cfg_test(&strip_comments(&text, false));

        let in_settings_file = is_under(
            &rel,
            "crates/server/src/settings_file.rs",
            "crates/server/src/settings_file/",
        );
        let in_hooks = is_under(
            &rel,
            "crates/server/src/hooks.rs",
            "crates/server/src/hooks/",
        );

        if !in_settings_file
            && !in_hooks
            && rel != "crates/server/src/lib.rs"
            && !word_lines(&no_strings, "settings_file").is_empty()
        {
            settings_file_callers.push(rel.clone());
        }

        if in_settings_file {
            continue;
        }
        let touches_ai_settings = SETTINGS_STRINGS
            .iter()
            .any(|needle| with_strings.contains(needle))
            || SETTINGS_IDENTS
                .iter()
                .any(|word| !word_lines(&no_strings, word).is_empty())
            || SETTINGS_FIELDS
                .iter()
                .any(|field| no_strings.contains(field));
        if !touches_ai_settings {
            continue;
        }
        for write_op in DIRECT_WRITES {
            let lines = match_lines(&no_strings, write_op);
            if !lines.is_empty() {
                direct_write_violations.push(format!("{rel}:{lines:?} uses `{write_op}`"));
            }
        }
    }

    assert!(
        direct_write_violations.is_empty(),
        "Rule broken: Only `crates/server/src/settings_file.rs` may write to AI-program settings \
         files, so concurrent writes from the AI program are never lost.\n\
         Where the rule stands: AGENTS.md, under \"The owner's AI programs\".\n\
         Found direct write(s) in files that touch AI-program settings: \
         {direct_write_violations:?}"
    );
    assert!(
        settings_file_callers.is_empty(),
        "Rule broken: Only `crates/server/src/hooks.rs` may write AI-program settings through \
         `settings_file.rs`, after the owner has seen the lines and said yes.\n\
         Where the rule stands: AGENTS.md, under \"The owner's AI programs\".\n\
         Found unexpected `settings_file` user(s): {settings_file_callers:?}"
    );
}

#[test]
fn ai_programs_are_only_started_through_ask_in_programs() {
    let files = all_rust_files();
    let mut unexpected_commands = Vec::new();
    for (rel, text) in &files {
        if !rel.starts_with("crates/server/src/") || is_test_file(rel) {
            continue;
        }
        let allowed = is_under(
            rel,
            "crates/server/src/programs.rs",
            "crates/server/src/programs/",
        ) || rel == "crates/server/src/git.rs"
            || rel == "crates/server/src/gh.rs";
        if allowed {
            continue;
        }
        let code = strip_cfg_test(&strip_comments(text, false));
        for needle in ["Command::new", "tokio::process"] {
            let lines = match_lines(&code, needle);
            if !lines.is_empty() {
                unexpected_commands.push(format!("{rel}:{lines:?} uses `{needle}`"));
            }
        }
    }
    assert!(
        unexpected_commands.is_empty(),
        "Rule broken: In the server, AI programs may only be started through `starts` and `ask` \
         in `crates/server/src/programs.rs` (only `git.rs` and `gh.rs` run external non-AI tools \
         elsewhere in the server).\n\
         Where the rule stands: AGENTS.md, under \"The owner's AI programs\" (and \"Costs nothing\").\n\
         Found unexpected command(s): {unexpected_commands:?}"
    );

    let programs = strip_cfg_test(&strip_comments(
        &files["crates/server/src/programs.rs"],
        false,
    ));
    let new_calls = patterns_with_enclosing_fn(&programs, &["Command::new"]);
    let bad_new: Vec<_> = new_calls
        .iter()
        .filter(|(_, func, _)| func != "starts")
        .collect();
    assert!(
        !new_calls.is_empty() && bad_new.is_empty(),
        "Rule broken: Every AI-program `Command::new` in `crates/server/src/programs.rs` must \
         live inside `starts`, which removes paid API keys and account-folder overrides from the \
         environment.\n\
         Where the rule stands: AGENTS.md, under \"The owner's AI programs\" (and \"Costs nothing\").\n\
         Found: {new_calls:?}"
    );
    assert!(
        programs.contains("paid()") && programs.contains("before_the_folder("),
        "Rule broken: `crates/server/src/programs.rs` must strip `paid()` and \
         `before_the_folder(...)` from every AI program's environment.\n\
         Where the rule stands: AGENTS.md, under \"The owner's AI programs\" (and \"Costs nothing\")."
    );

    let spawns = patterns_with_enclosing_fn(&programs, &[".spawn(", ".output(", ".status("]);
    let bad_spawns: Vec<_> = spawns
        .iter()
        .filter(|(_, func, kind)| {
            !(kind == ".spawn(" && (func == "ask" || func == "a_few_at_a_time"))
        })
        .collect();
    assert!(
        spawns
            .iter()
            .any(|(_, func, kind)| func == "ask" && kind == ".spawn(")
            && bad_spawns.is_empty(),
        "Rule broken: AI programs in `crates/server/src/programs.rs` may only be spawned through \
         `ask` (so they run in their own process group and cannot outlive the server).\n\
         Where the rule stands: AGENTS.md, under \"The owner's AI programs\".\n\
         Found unexpected process execution: {bad_spawns:?}"
    );
    assert!(
        programs.contains(".process_group(0)"),
        "Rule broken: `ask` in `crates/server/src/programs.rs` must place spawned AI programs \
         in their own process group (`.process_group(0)`).\n\
         Where the rule stands: AGENTS.md, under \"The owner's AI programs\"."
    );
}

#[test]
fn without_history_is_only_used_for_the_five_documented_exceptions() {
    // The five documented non-history exceptions in AGENTS.md ("Every change"):
    // 1. "last heard from" times & signs of life
    // 2. readings of usage (plan limits & tokens by day)
    // 3. when the newest second copy of a backup was made
    // 4. what the program notes for itself (second copy after going back, sent files, trash
    //    emptying progress, left folders, removed accounts, GitHub repo metadata & move floor,
    //    Keychain word for names, chat send pickup & AI program's own chat id)
    // 5. streaming words of a chat answer and lines of Nonlinear's own in a chat
    let allowed: BTreeSet<(&str, &str)> = BTreeSet::from([
        // Definitions in store.rs (and `without_history` delegating to `without_history_untold`)
        ("crates/core/src/store.rs", "without_history"),
        ("crates/core/src/store.rs", "without_history_untold"),
        // 1. "last heard from" times & signs of life
        ("crates/core/src/claims.rs", "heard"),
        ("crates/core/src/claims.rs", "asked_from"),
        ("crates/core/src/claims.rs", "looked_at"),
        ("crates/core/src/claims.rs", "note_change_in"),
        ("crates/core/src/crew.rs", "session_for"),
        ("crates/core/src/crew.rs", "asked_elsewhere"),
        ("crates/core/src/hooks.rs", "note_hook_sign"),
        ("crates/core/src/runs.rs", "report"),
        ("crates/core/src/runs.rs", "report_after_retirement"),
        ("crates/core/src/runs.rs", "is_there"),
        ("crates/core/src/runs.rs", "program_is_closed"),
        // 2. readings of usage (plan limits & tokens by day)
        ("crates/core/src/limits.rs", "save_limits_in"),
        ("crates/core/src/tokens.rs", "save_tokens"),
        ("crates/core/src/tokens.rs", "tokens_are_read"),
        ("crates/core/src/tokens.rs", "tokens_are_away"),
        ("crates/core/src/tokens.rs", "tokens_are_only_in"),
        // 3. when the newest second copy of a backup was made
        ("crates/core/src/backup.rs", "note_second_copy"),
        // 4. what the program notes for itself
        ("crates/core/src/accounts.rs", "note_what_became"),
        ("crates/core/src/chat_says.rs", "chat_take"),
        ("crates/core/src/chat_says.rs", "chat_their_id"),
        ("crates/core/src/emptying.rs", "finish_emptying"),
        ("crates/core/src/emptying.rs", "forget_folders"),
        ("crates/core/src/emptying.rs", "note"),
        ("crates/core/src/files.rs", "attach_from"),
        ("crates/core/src/go_back.rs", "end_claims_in"),
        ("crates/core/src/pulls.rs", "saw_pulls"),
        ("crates/core/src/sent.rs", "note_sent"),
        ("crates/core/src/sent.rs", "forget_unattached"),
        ("crates/core/src/store.rs", "word_for_names"),
        // 5. streaming chat answer words and Nonlinear's own lines in a chat
        ("crates/core/src/chat_says.rs", "save_words"),
        ("crates/core/src/chat_says.rs", "chat_note"),
    ]);

    let mut unexpected = Vec::new();
    let mut seen_count = 0usize;
    for (rel, text) in all_rust_files() {
        if is_test_file(&rel) {
            continue;
        }
        let code = strip_cfg_test(&strip_comments(&text, false));
        for (line, func, which) in
            calls_with_enclosing_fn(&code, &["without_history", "without_history_untold"])
        {
            seen_count += 1;
            if !allowed.contains(&(rel.as_str(), func.as_str())) {
                unexpected.push(format!("{rel}:{line} in `fn {func}` calls `{which}`"));
            }
        }
    }
    assert!(seen_count > 10, "scanner found too few sites: {seen_count}");
    assert!(
        unexpected.is_empty(),
        "Rule broken: Every change must happen in one `BEGIN IMMEDIATE` transaction that also \
         adds an `events` row; `without_history` and `without_history_untold` may only be called \
         for the five documented exceptions.\n\
         Where the rule stands: AGENTS.md, top-level bullet \"Every change\".\n\
         Found unexpected call(s): {unexpected:?}\n\
         If this is a new non-history exception, document it in AGENTS.md and add it to the list \
         in `crates/server/tests/rules.rs`."
    );
}

#[test]
fn source_scanner_ignores_comments_strings_and_inline_tests() {
    let sample = r###"
// Places::of_this_mac() in a line comment
/* nested /* block comment with without_history */ of_this_mac */
fn harmless<'a>(s: &'a str) -> &'a str {
    let _a = "/* not a comment */ of_this_mac without_history";
    let _b = r#"// not a comment " without_history"#;
    let _c = '\''; // trailing comment: Command::new("claude")
    let _d = '"';
    s
}

#[cfg(test)]
mod tests {
    fn stand_in() {
        let _ = std::fs::File::create("settings.json");
        let _ = std::process::Command::new("sh");
        let _ = self.without_history(|tx| Ok(()));
    }
}

impl Store {
    fn real_violation(&self) {
        self.without_history(|tx| Ok(()));
    }
}
"###;

    let no_strings = strip_cfg_test(&strip_comments(sample, false));
    assert!(word_lines(&no_strings, "of_this_mac").is_empty());
    assert!(match_lines(&no_strings, "Command::new").is_empty());
    assert!(match_lines(&no_strings, "File::create").is_empty());
    let calls = calls_with_enclosing_fn(&no_strings, &["without_history"]);
    assert_eq!(calls.len(), 1, "{calls:?}");
    assert_eq!(calls[0].1, "real_violation");
    assert_eq!(calls[0].2, "without_history");

    // Ensure Path helper stays clean across test and non-test paths.
    assert!(is_test_file("crates/server/tests/programs.rs"));
    assert!(is_test_file("crates/server/src/hooks_tests.rs"));
    assert!(is_test_file("crates/server/src/phone/tests.rs"));
    assert!(!is_test_file("crates/server/src/hooks.rs"));
    assert!(!is_test_file("crates/server/src/brand_new_file.rs"));
    assert!(Path::new(&workspace_root().join("AGENTS.md")).is_file());
}
