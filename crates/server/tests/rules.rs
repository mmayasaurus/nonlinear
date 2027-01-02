//! Rules from `AGENTS.md` for the core, the server and the app, held against the Rust sources, as
//! `crates/app/tests/rules.rs` does it for the Mac app.
//!
//! Comments and tests don't count, and neither do words in quotes unless they are what is looked
//! for. It reads words and doesn't follow what they lead to: a path that one file makes and hands to
//! another one, which writes there, isn't seen.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::collections::BTreeMap;
use std::fs;
use std::path::PathBuf;

fn root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..")
}

/// Every Rust file of ours, by its path from the root.
fn sources() -> BTreeMap<String, String> {
    let mut found = BTreeMap::new();
    let mut folders = vec![root().join("crates")];
    while let Some(folder) = folders.pop() {
        for entry in fs::read_dir(&folder).unwrap() {
            let path = entry.unwrap().path();
            if path.is_dir() {
                if !path.ends_with("target") {
                    folders.push(path);
                }
            } else if path.extension().is_some_and(|end| end == "rs") {
                let name = path.strip_prefix(root()).unwrap().to_str().unwrap();
                found.insert(name.to_owned(), fs::read_to_string(&path).unwrap());
            }
        }
    }
    assert!(found.len() > 50, "only {} files", found.len());
    found
}

/// Tests, and what only tests start. They have programs, and settings, that they made up.
fn is_for_tests(name: &str) -> bool {
    name.contains("/tests/")
        || name.ends_with("_tests.rs")
        || name.ends_with("/tests.rs")
        || name == "crates/core/src/testing.rs"
        || name == "crates/app/src/trial.rs"
        || name.starts_with("crates/proof/")
        || name.starts_with("crates/carry-kit/")
}

/// What is left of each file that isn't for tests: no comments, no words in quotes, no tests.
fn code() -> BTreeMap<String, String> {
    let all = sources().into_iter();
    all.filter(|(name, _)| !is_for_tests(name))
        .map(|(name, text)| (name, without_tests(&strip_comments(&text, false))))
        .collect()
}

fn is_ident(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || byte == b'_'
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

/// Takes out what is only there for tests, such as `#[cfg(test)] mod tests { ... }`, and keeps the
/// numbers of the lines. Takes code without comments and without words in quotes. Where such a
/// mark stands before something else than an item, everything stays: better too much than too
/// little.
fn without_tests(code: &str) -> String {
    const ITEMS: [&str; 14] = [
        "async", "const", "enum", "extern", "fn", "impl", "let", "mod", "pub", "static", "struct",
        "type", "unsafe", "use",
    ];
    let mut out = String::with_capacity(code.len());
    let mut rest = code;
    // The last letter before this row of marks.
    let mut ahead = None;
    while let Some(at) = rest.find("#[") {
        let (before, mark) = rest.split_at(at);
        out.push_str(before);
        ahead = before.trim_end().chars().last().or(ahead);
        let end = end_of(mark, b']').unwrap_or(mark.len());
        let mut item = mark[end..].trim_start();
        while item.starts_with("#[") {
            item = item[end_of(item, b']').unwrap_or(item.len())..].trim_start();
        }
        let first = item.split(|c: char| !c.is_alphanumeric()).next();
        // `const` can also stand in `fn f<const N: usize>`, and `pub` before a field.
        let is_item = first.is_some_and(|word| ITEMS.contains(&word))
            && !matches!(ahead, Some('<' | ',' | '('));
        let taken = match end_of(item, b'}') {
            Some(ends) if is_item && is_test_mark(&mark[..end]) => mark.len() - item.len() + ends,
            _ => end,
        };
        if taken == end {
            out.push_str(&mark[..end]);
        } else {
            out.extend(mark[..taken].chars().filter(|one| *one == '\n'));
        }
        rest = &mark[taken..];
    }
    out.push_str(rest);
    out
}

/// Where this ends: behind the bracket `last` that closes the first one of its kind, or behind a
/// `;` that stands in no bracket. Nowhere, if what is around it ends first.
fn end_of(code: &str, last: u8) -> Option<usize> {
    let mut depth = 0_usize;
    for (at, byte) in code.bytes().enumerate() {
        match byte {
            b'(' | b'[' | b'{' => depth += 1,
            b')' | b']' | b'}' => {
                depth = depth.checked_sub(1)?;
                if depth == 0 && byte == last {
                    return Some(at + 1);
                }
            }
            b';' if depth == 0 => return Some(at + 1),
            _ => {}
        }
    }
    None
}

fn is_test_mark(mark: &str) -> bool {
    let mark: String = mark.split_whitespace().collect();
    mark == "#[cfg(test)]" || mark == "#[test]" || mark.starts_with("#[cfg(all(test,")
}

/// Where this stands as whole words, but not where a function of that name is made.
fn places<'a>(code: &'a str, what: &'a str) -> impl Iterator<Item = usize> + 'a {
    let glued = |at: usize| {
        let bytes = code.as_bytes();
        at > 0 && at < bytes.len() && is_ident(bytes[at - 1]) && is_ident(bytes[at])
    };
    code.match_indices(what)
        .map(|(at, _)| at)
        .filter(move |at| !glued(*at) && !glued(at + what.len()))
        .filter(|at| !code[..*at].trim_end().ends_with("fn"))
}

fn line_of(code: &str, at: usize) -> usize {
    code[..at].matches('\n').count() + 1
}

/// The number of the line, and the outermost function around it.
fn uses(code: &str, what: &str) -> Vec<(usize, String)> {
    let found = places(code, what);
    found
        .map(|at| (line_of(code, at), function_at(code, at)))
        .collect()
}

fn function_at(code: &str, at: usize) -> String {
    let mut from = 0;
    while let Some(next) = code[from..at].find("fn ") {
        let start = from + next;
        let name: String = code[start + 3..]
            .chars()
            .take_while(|c| c.is_alphanumeric() || *c == '_')
            .collect();
        let end = end_of(&code[start..], b'}').map_or(code.len(), |ends| start + ends);
        if (start == 0 || !is_ident(code.as_bytes()[start - 1])) && !name.is_empty() {
            if at < end {
                return name;
            }
            from = end;
        } else {
            from = start + 3;
        }
    }
    "no function".into()
}

fn has(code: &str, what: &str) -> bool {
    places(code, what).next().is_some()
}

/// The lines where a function of this name is called, but not one that belongs to a thing:
/// `fs::write(` and `write(`, and not `store.write(`.
fn calls(code: &str, name: &str) -> Vec<usize> {
    let call = format!("{name}(");
    let of_a_thing = |at: usize| code[..at].ends_with('.');
    let found = places(code, &call).filter(|at| !of_a_thing(*at));
    found.map(|at| line_of(code, at)).collect()
}

/// A file with such a name is taken for tests, so it has to be one.
#[test]
fn what_is_called_a_test_is_one() {
    for (name, code) in code() {
        for (line, words) in code.lines().enumerate() {
            let module = words.trim().strip_suffix(';').unwrap_or_default();
            let module = module.rsplit_once("mod ").map_or("", |(_, module)| module);
            assert!(
                module != "tests" && !module.ends_with("_tests"),
                "{name}:{}: `{module}` is no test, because no `#[cfg(test)]` stands before it. Give \
                 it another name, or the rules in crates/server/tests/rules.rs don't look at it.",
                line + 1
            );
        }
    }
}

#[test]
fn only_the_finished_app_finds_the_owners_ai_programs() {
    const THERE: &str = "crates/app/src/given.rs";
    let mut found = Vec::new();
    // Tests too: none may ever call it.
    for (name, text) in sources() {
        let code = strip_comments(&text, false);
        found.extend(
            uses(&code, "of_this_mac")
                .iter()
                .map(|(line, _)| (name.clone(), *line)),
        );
    }
    let [(name, line)] = &found[..] else {
        panic!(
            "`Places::of_this_mac` finds the owner's real AI programs. Only {THERE} may call it, \
             once, and never a test. See \"The owner's AI programs\" in AGENTS.md. Found: \
             {found:?}"
        );
    };
    assert_eq!(name, THERE);
    let text = strip_comments(&sources()[THERE], true);
    let before = text.lines().nth(line - 2).unwrap();
    assert!(
        before.contains("#[cfg(feature = \"everyday\")]"),
        "{THERE}:{line}: only the finished app may call `Places::of_this_mac`, so \
         `#[cfg(feature = \"everyday\")]` stands in the line before it. Found: {before}"
    );
}

/// Whoever knows where the settings of these programs are writes nothing by itself.
#[test]
fn only_settings_file_writes_settings_of_ai_programs() {
    const WRITER: &str = "crates/server/src/settings_file.rs";
    const PLACES: [&str; 4] = [
        "\"settings.json\"",
        "\"hooks.json\"",
        "\".claude\"",
        "\".codex\"",
    ];
    const FIELDS: [&str; 6] = [
        "usual_folder",
        "settings_file::",
        "places.claude",
        "places.codex",
        "self.claude",
        "self.codex",
    ];
    const CALLS: [&str; 10] = [
        "write",
        "rename",
        "copy",
        "hard_link",
        "symlink",
        "remove_file",
        "remove_dir",
        "remove_dir_all",
        "renameat_with",
        "set_permissions",
    ];
    const WAYS: [&str; 8] = [
        "File::create",
        "File::create_new",
        "File::options",
        "OpenOptions",
        "NamedTempFile",
        "write_all",
        "persist",
        "persist_noclobber",
    ];
    let texts = sources();
    let mut wrong = Vec::new();
    for (name, code) in code() {
        if name == WRITER {
            continue;
        }
        if has(&code, "settings_file")
            && !["crates/server/src/lib.rs", "crates/server/src/hooks.rs"].contains(&&*name)
        {
            wrong.push(format!(
                "{name} uses settings_file.rs, and only hooks.rs may"
            ));
        }
        let words = strip_comments(&texts[&name], true);
        if !PLACES.iter().any(|place| words.contains(place))
            && !FIELDS.iter().any(|field| has(&code, field))
        {
            continue;
        }
        for call in CALLS {
            let lines = calls(&code, call);
            wrong.extend(lines.iter().map(|line| format!("{name}:{line} `{call}`")));
        }
        for way in WAYS {
            let lines = uses(&code, way);
            wrong.extend(
                lines
                    .iter()
                    .map(|(line, _)| format!("{name}:{line} `{way}`")),
            );
        }
    }
    assert!(
        wrong.is_empty(),
        "Only {WRITER} writes into the settings of AI programs, and only hooks.rs asks it to, or \
         something that such a program writes at that moment could be lost. See \"The owner's AI \
         programs\" in AGENTS.md. Found: {wrong:#?}"
    );
}

#[test]
fn only_these_files_start_programs() {
    const PROGRAMS: &str = "crates/server/src/programs.rs";
    // An account chat takes its command from `programs::starts` and starts it through `Asked`.
    const ACCOUNTS: &str = "crates/server/src/talk/accounts.rs";
    const PIPE: &str = "crates/server/src/talk/pipe.rs";
    // A made-up program that only a test names. `Asked` in the file above starts it.
    const STAND_IN: &str = "crates/server/src/talk/stand_in.rs";
    // It takes what could cost money out of a start that it is given.
    const PAID: &str = "crates/wire/src/paid.rs";
    let all = code();
    // Whatever `Command` is called there, these two words lead to it. Leave out only
    // the two enum variants that report a command already running.
    let starters: Vec<&str> = all
        .iter()
        .filter(|(_, code)| {
            has(code, "process")
                && has(
                    &code
                        .replace(".heard(session, Sign::Command)", "")
                        .replace("RunningKind::Command", ""),
                    "Command",
                )
        })
        .map(|(name, _)| &**name)
        .collect();
    assert_eq!(
        starters,
        [
            // `non` itself once more, which waits for the server.
            "crates/non/src/follow.rs",
            // Only the agent’s explicit start, pr and merge commands use git or gh.
            "crates/non/src/git.rs",
            "crates/non/src/github.rs",
            // The program that somebody asks `non run` to start.
            "crates/non/src/run.rs",
            // The owner's own commands for Run and Test, each after a yes in the Mac pane. Only its
            // `start` makes one, through `Asked`.
            "crates/server/src/code/runs.rs",
            // The checked search archive, its local server and the PDF reader
            // through sandbox-exec, plus sysctl and pmset before a background batch.
            "crates/server/src/find/engine.rs",
            "crates/server/src/gh.rs",
            "crates/server/src/git.rs",
            // The owner's login shell says whether it finds `non`.
            "crates/server/src/login_shell.rs",
            PROGRAMS,
            ACCOUNTS,
            PIPE,
            // `Asked::start` starts Splash or sandboxed llama-server. vm_stat reports free memory.
            "crates/server/src/talk/run.rs",
            // Splash gives its version through `ask`.
            "crates/server/src/talk/splash.rs",
            STAND_IN,
            // The Mac's `/usr/sbin/lsof` says who has the other end of a connection.
            "crates/server/src/talk/who.rs",
            PAID,
            // The Mac's own /bin/ps, to see which programs still run.
            "crates/wire/src/process.rs",
        ],
        "The server starts AI programs only in {PROGRAMS}. See \"The owner's AI programs\" in \
         AGENTS.md. If this is another program, add its file here and say which one it is."
    );
    for name in [ACCOUNTS, PIPE, STAND_IN, PAID] {
        let code = &all[name];
        let own: Vec<_> = [
            "Command::new",
            "Command as",
            ".output(",
            ".status(",
            ".exec(",
        ]
        .iter()
        .flat_map(|how| uses(code, how))
        .collect();
        assert!(
            // What is left are threads.
            own.is_empty()
                && uses(code, ".spawn(").len() == uses(code, "thread::Builder::new()").len(),
            "{name} only passes on a command that it was given, and starts nothing by itself. \
             That is for {PROGRAMS}. Found: {own:?}"
        );
    }
    let code = &all[PROGRAMS];
    let made = uses(code, "Command::new");
    assert!(
        matches!(&made[..], [(_, function)] if function == "starts")
            && !code.contains("Command as"),
        "Only `starts` in {PROGRAMS} makes the command for an AI program, because it takes out the \
         keys that cost money. See \"The owner's AI programs\" in AGENTS.md. Found: {made:?}"
    );
    // `a_few_at_a_time` starts threads.
    let started: Vec<_> = [".spawn(", ".output(", ".status(", ".exec("]
        .iter()
        .flat_map(|how| uses(code, how))
        .filter(|(_, function)| function != "a_few_at_a_time")
        .collect();
    let grouped = uses(code, ".process_group(0)");
    assert!(
        matches!(&started[..], [(_, function)] if function == "start")
            && matches!(&grouped[..], [(_, function)] if function == "start"),
        "Only `Asked::start` in {PROGRAMS} starts an AI program, in a process group of its own, or \
         it could outlive the server. See \"The owner's AI programs\" in AGENTS.md. Found: \
         {started:?}, {grouped:?}"
    );
}

/// Each of them once for each time that it does so. A new one needs its reason in `AGENTS.md`,
/// under "Every change".
#[test]
fn only_what_nobody_decides_is_saved_without_history() {
    const MAY: [(&str, &str); 40] = [
        // An editor draft and its recovery copy aren't changes to the file.
        ("code/saves.rs", "code_draft released_code_copy"),
        // When somebody was last heard from.
        ("claims.rs", "asked_from heard looked_at note_change_in"),
        ("crew.rs", "asked_elsewhere session_for"),
        ("hooks.rs", "note_hook_sign"),
        // When a brief last held a line of the shared brain.
        ("brief.rs", "brief_with_meaning"),
        // The last full version a shift read is the base for its next edit.
        ("pages/tree.rs", "page_section"),
        // What of a page was in front of the owner. Nobody decides it, and it changes nothing of the page.
        ("pages/since.rs", "saw_page"),
        (
            "runs.rs",
            "is_there program_is_closed report report_after_retirement",
        ),
        // How much of a plan is used, and tokens by day.
        ("limits.rs", "save_allowances_in"),
        ("mac_models.rs", "own_tokens_add"),
        (
            "tokens.rs",
            "save_tokens tokens_are_away tokens_are_only_in tokens_are_read",
        ),
        // When the newest second copy of a backup was made.
        ("backup.rs", "note_second_copy"),
        // What the program notes for itself.
        ("accounts.rs", "note_what_became"),
        ("asks.rs", "ask"),
        (
            "backup.rs",
            "note_doubted note_what_was_read save_doubted tell",
        ),
        ("backup_files.rs", "begin_mending mend_files tell_mended"),
        ("chat_says.rs", "chat_started chat_take"),
        ("canvas/links.rs", "canvas_was_sent"),
        ("canvas/mod.rs", "finish_shapes"),
        (
            "company_keys.rs",
            "cache_key_models company_key_balance hold settle",
        ),
        ("prices.rs", "begin_price_check keep_public_prices"),
        (
            "emptying.rs",
            "clear_chat_folders finish_with forget_folders note",
        ),
        ("files.rs", "attach_as attach_printed"),
        ("pages/files.rs", "attach_to_page"),
        ("fonts.rs", "add_font"),
        ("go_back.rs", "end_claims_in"),
        ("inbox.rs", "note_told_on_the_mac"),
        ("mac_models.rs", "mac_model_started"),
        ("notices.rs", "notice_to_send"),
        // The press has history. Sending its notice and hearing back are receipts.
        ("stop_all.rs", "stop_notice"),
        ("pulls.rs", "saw_pulls"),
        // Which reminder a key gave, and which chats wait for an account to begin again.
        (
            "account_notices.rs",
            "keep_held_chats key_notices_on_time key_reminded let_chats_go",
        ),
        // Which process `non run` started, and when to forget it. The shift's end has history.
        ("runs.rs", "ends_without_a_word runs_as runs_with"),
        ("sent.rs", "forget_unattached note_sent"),
        ("store.rs", "keep_word"),
        // The words of an answer in a chat as they come, and lines of Nonlinear's own there.
        ("chat_says.rs", "chat_note save_words"),
        // Which files a reply changed. It is counted once the reply has ended.
        ("turn_changes.rs", "save_turn_changes"),
        // Progress of the same note. The owner’s choice and the switch each have history.
        (
            "handoff.rs",
            "refresh_when_quiet refresh_written refresh_failed",
        ),
        // One of the two calls the other.
        ("store.rs", "without_history"),
        // Which displaced copies were cleared or left to another writer.
        ("docs_folders/writing.rs", "clear_docs_copies"),
    ];
    let mut may: Vec<String> = MAY
        .iter()
        .flat_map(|(file, functions)| {
            let functions = functions.split_whitespace();
            functions.map(move |function| format!("crates/core/src/{file} {function}"))
        })
        .collect();
    may.sort();
    let mut found = Vec::new();
    for (name, code) in code() {
        for what in [
            "before_housekeeping",
            "try_without_history",
            "without_history",
            "without_history_untold",
        ] {
            let functions = uses(&code, what).into_iter();
            found.extend(functions.map(|(_, function)| format!("{name} {function}")));
        }
    }
    found.sort();
    let new: Vec<_> = found.iter().filter(|one| !may.contains(one)).collect();
    assert_eq!(
        found, may,
        "Every change adds a row to the history, but for the five exceptions under \"Every \
         change\" in AGENTS.md. Not in the list here: {new:?}. If this is one of the five, add it \
         to the list. If not, use `write`."
    );
}

#[test]
fn comments_words_in_quotes_and_tests_are_left_out() {
    let sample = r##"
// Command::new in a comment
/* one /* in */ another: without_history */
fn harmless<'a>(s: &'a str) -> &'a str {
    let _ = "/* no comment */ without_history";
    let _ = r#"// no comment " without_history"#;
    let _ = ('\'', '"', '{');
    s
}
#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    const TWO: [u8; 2] = [1, 2];
    fn made_up() { std::fs::write("settings.json", "{").unwrap(); }
}
#[test]
#[allow(clippy::unwrap_used)]
fn beside_the_others() { std::fs::rename("a", "b").unwrap(); }
#[cfg(test)]
use std::fs::{copy, write};
impl Store {
    fn one(&self, #[cfg(test)] _quick: bool) { self.without_history(|tx| Ok(())); }
    fn without_history(&self) { self.write(1); write(2); }
}
fn sized<#[cfg(test)] const N: usize>() { kept_a(); }
fn sizes<T, #[allow(unused)] #[cfg(test)] const N: usize>() { kept_b(); }
struct Seen { #[cfg(test)] pub looked: u8, pub at: u8 }
fn after() { kept_c(); }
"##;
    let code = without_tests(&strip_comments(sample, false));
    assert_eq!(uses(&code, "without_history"), [(22, "one".to_owned())]);
    for gone in ["Command", "copy", "rename"] {
        assert!(!has(&code, gone), "{code}");
    }
    assert_eq!(calls(&code, "write"), [23]);
    // The mark stands before no item there, so nothing behind it goes.
    for (kept, line) in [("kept_a", 25), ("kept_b", 26), ("kept_c", 28)] {
        assert_eq!(calls(&code, kept), [line], "{code}");
    }
    assert_eq!(code.lines().count(), sample.lines().count());
    assert!(!is_for_tests("crates/server/src/hooks.rs"));
    assert!(is_for_tests("crates/server/src/hooks_tests.rs"));
}

#[test]
fn crates_linear_knows_no_keychain() {
    let result = std::process::Command::new(env!("CARGO"))
        .args(["tree", "--locked", "-p", "nonlinear-linear"])
        .output()
        .unwrap();
    assert!(result.status.success());
    let tree = String::from_utf8(result.stdout).unwrap();
    assert!(tree.contains("nonlinear-linear v"));
    assert!(!tree.contains("keyring"));
    for (name, text) in sources() {
        if name.starts_with("crates/linear/src/") {
            let code = strip_comments(&text, false);
            for word in [
                "Keychain",
                "keyring_core",
                "apple_native_keyring_store",
                "security_framework",
            ] {
                assert!(!has(&code, word), "{name} uses {word}");
            }
        }
    }
}

#[test]
fn only_the_docs_folder_writer_changes_the_disk() {
    let all = code();
    // A new module for reading or navigating a folder cannot introduce
    // a second writer that skips keeping the original and checking the grant.
    let writer = "crates/core/src/docs_folders/writing.rs";
    assert!(has(&all[writer], "renameat_with"));
    let other_parts = all
        .keys()
        .filter(|name| name.contains("/src/docs_folders/") && *name != writer)
        .map(|name| (name.as_str(), "", ""));
    // The Mac also handles unrelated commands that do write, such as Save As.
    for (name, start, end) in [
        ("crates/core/src/code.rs", "", ""),
        ("crates/core/src/docs_folders.rs", "", ""),
        ("crates/server/src/docs_folders.rs", "", ""),
        (
            "crates/server/src/window.rs",
            "WindowOp::ShowDocsItem",
            "WindowOp::ExportPages",
        ),
        ("crates/app/src/desk.rs", "fn open_with(", "fn is_its_own("),
        (
            "crates/app/src/desk.rs",
            "fn show_docs_item(",
            "fn open_file(",
        ),
        (
            "crates/app/src/outside.rs",
            "impl Outside for TheMac {",
            "fn show_in_finder(",
        ),
    ]
    .into_iter()
    .chain(other_parts)
    {
        let mut source = all[name].as_str();
        if !start.is_empty() {
            source = source
                .split_once(start)
                .unwrap()
                .1
                .split_once(end)
                .unwrap()
                .0;
        }
        assert!(!source.trim().is_empty());
        for word in [
            "Command",
            "Write",
            "OpenOptions",
            "WRONLY",
            "RDWR",
            "CREAT",
            "TRUNC",
            "APPEND",
            "write_all",
            "set_len",
            "set_permissions",
            "set_times",
            "pwrite",
            "ftruncate",
            "unlinkat",
            "renameat",
            "renameat_with",
            "linkat",
            "symlinkat",
            "mkdirat",
            "remove_dir",
            "remove_file",
            "remove_dir_all",
            "create_dir",
            "create_dir_all",
            "symlink",
            "hard_link",
        ] {
            assert!(!has(source, word), "{name} uses {word}");
        }
        for function in [
            "write",
            "create",
            "create_new",
            "rename",
            "copy",
            "truncate",
            "unlink",
            "mkdir",
        ] {
            assert!(
                calls(source, function).is_empty(),
                "{name} calls {function}"
            );
        }
    }
}
