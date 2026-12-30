//! Change addresses in the original, never render the Markdown again.
use crate::{Kind, Translated};
use comrak::{
    Arena, Options,
    nodes::{NodeValue, Sourcepos},
    parse_document,
};
use nonlinear_wire::pasted::end_of_address;
use std::{
    collections::{BTreeMap, BTreeSet},
    ops::Range,
};

#[derive(Default)]
pub(crate) struct Links {
    /// Only accepted source IDs have a local number. Several spellings can lead to one ID.
    pub issues: BTreeMap<String, String>,
    pub targets: BTreeMap<String, String>,
    pub workspaces: BTreeSet<String>,
    pub profiles: BTreeMap<String, (String, bool)>,
    pub files: BTreeMap<String, BTreeMap<String, i64>>,
}

const UPLOAD: &str = "https://uploads.linear.app/";
const LINEAR: &str = "https://linear.app/";

#[derive(Default)]
pub(crate) struct Text {
    links: Vec<Link>,
    pub outside: bool,
}

struct Link {
    url: String,
    address: Option<Range<usize>>,
    whole: Range<usize>,
    bare: bool,
    mention: bool,
}

impl Text {
    pub fn uploads(&self) -> impl Iterator<Item = &str> {
        self.links
            .iter()
            .map(|link| link.url.as_str())
            .filter(|url| url.starts_with(UPLOAD))
    }
}

// Comrak's default columns are one-based UTF-8 byte offsets, with an inclusive end.
fn range(lines: &[usize], pos: Sourcepos) -> Option<Range<usize>> {
    let first = *lines.get(pos.start.line.checked_sub(1)?)?;
    let last = *lines.get(pos.end.line.checked_sub(1)?)?;
    Some(first.checked_add(pos.start.column.checked_sub(1)?)?..last.checked_add(pos.end.column)?)
}

// The parser has already resolved escapes and entities. For an address whose
// spelling differs, let the same parser check just that spelling.
fn matches_url(source: &str, url: &str) -> bool {
    if source == url {
        return true;
    }
    if !source.contains(['\\', '&']) {
        return false;
    }
    let arena = Arena::new();
    let doc = parse_document(&arena, &format!("[x](<{source}>)"), &Options::default());
    doc.descendants()
        .any(|n| matches!(&n.data().value, NodeValue::Link(link) if link.url == url))
}

// Start just after the matching label bracket. A title can itself contain
// "](", and an image inside the label has an address of its own.
fn destination(source: &str, url: &str, definition: bool) -> Option<Range<usize>> {
    let label = source
        .strip_prefix('!')
        .unwrap_or(source)
        .strip_prefix('[')?;
    let mut depth = 0;
    let mut chars = label.char_indices();
    let rest = loop {
        let (at, ch) = chars.next()?;
        match ch {
            '\\' => {
                chars.next()?;
            }
            '[' => depth += 1,
            ']' if depth == 0 => break &label[at + 1..],
            ']' => depth -= 1,
            _ => {}
        }
    };
    let rest = rest
        .strip_prefix(if definition { ':' } else { '(' })?
        .trim_start_matches([' ', '\t', '\r', '\n']);
    let (start, raw) = if let Some(inside) = rest.strip_prefix('<') {
        let mut chars = inside.char_indices();
        let end = loop {
            let (at, ch) = chars.next()?;
            if ch == '>' {
                break at;
            }
            if ch == '\\' {
                chars.next()?;
            }
        };
        (source.len() - inside.len(), &inside[..end])
    } else {
        let end = end_of_address(rest, true).unwrap_or(rest.len());
        (source.len() - rest.len(), &rest[..end])
    };
    matches_url(raw, url).then_some(start..start + raw.len())
}

// Escapes and character references can occur even in the host name.
fn escaped(text: &str) -> bool {
    text.contains('[') && text.contains(['\\', '&'])
}

impl Links {
    pub fn may_have_links(text: &str) -> bool {
        text.contains("linear.app/") || escaped(text)
    }

    pub fn outside_mention(&self, text: &str) -> bool {
        !self.profiles.is_empty()
            && (text.contains(LINEAR) || escaped(text))
            && self.parse(text).outside
    }

    pub fn parse(&self, text: &str) -> Text {
        let mut found = Text::default();
        if !Self::may_have_links(text) {
            return found;
        }
        let mut lines = vec![0];
        for (i, c) in text.bytes().enumerate() {
            if c == b'\n' || (c == b'\r' && text.as_bytes().get(i + 1) != Some(&b'\n')) {
                lines.push(i + 1);
            }
        }
        let arena = Arena::new();
        let mut options = Options::default();
        options.extension.autolink = true;
        options.extension.table = true;
        options.parse.leave_link_reference_definitions = true;
        let page = parse_document(&arena, text, &options);
        let mut definitions = BTreeMap::new();
        for node in page.descendants() {
            let data = node.data();
            if let NodeValue::LinkReferenceDefinition(d) = &data.value {
                definitions
                    .entry(d.normalized_label.clone())
                    .or_insert(data.sourcepos);
            }
        }
        let mut used = BTreeSet::new();
        for node in page.descendants() {
            let data = node.data();
            let (NodeValue::Link(link) | NodeValue::Image(link)) = &data.value else {
                continue;
            };
            let url = &link.url;
            if !url.starts_with(UPLOAD) && !url.starts_with(LINEAR) {
                continue;
            }
            let pos = if let Some(key) = &link.reference {
                if !used.insert(key.clone()) {
                    continue;
                }
                definitions.get(key).copied().unwrap_or_default()
            } else {
                data.sourcepos
            };
            let span = range(&lines, pos).unwrap_or_default();
            let source = text.get(span.clone()).unwrap_or_default();
            let bare = source == url;
            let address = if bare {
                Some(span.clone())
            } else {
                destination(source, url, link.reference.is_some())
                    .map(|r| span.start + r.start..span.start + r.end)
            };
            let mention = bare
                || (link.title.is_empty()
                    && link.reference.is_none()
                    && source.starts_with('[')
                    && !source.contains("![")
                    && source.ends_with(')'));
            if let Some((_, outside)) = self.profiles.get(plain(url)) {
                found.outside |= *outside;
            }
            // A missing-file notice belongs beside the image, never in its definition.
            let whole = range(&lines, data.sourcepos)
                .filter(|r| text.get(r.clone()).is_some())
                .unwrap_or_default();
            found.links.push(Link {
                url: url.clone(),
                address,
                whole,
                bare,
                mention,
            });
        }
        found
    }

    pub fn rewrite(
        &self,
        text: &str,
        parsed: &Text,
        kind: Kind,
        id: &str,
        issue: &str,
        report: &mut Translated,
    ) -> String {
        let mut edits = Vec::new();
        for link in &parsed.links {
            let url = &link.url;
            let Some(mut at) = link.address.clone() else {
                // An autolink in angle brackets needs an absolute address.
                if text
                    .get(link.whole.clone())
                    .is_some_and(|s| s.starts_with('<'))
                {
                    report.note(
                        kind,
                        id,
                        "autolink",
                        "This link needs a full web address. The original link stays.",
                    );
                    continue;
                }
                report.note(
                    kind,
                    id,
                    "link position",
                    "The address could not be located exactly. Check the original text.",
                );
                continue;
            };
            let replacement = if url.starts_with(UPLOAD) {
                if let Some(number) = self.files.get(issue).and_then(|m| m.get(url))
                    && let Some(name) = self.issues.get(issue)
                {
                    format!("/issue/{name}/file/{number}")
                } else {
                    report.note(
                        kind,
                        id,
                        "file",
                        "The file is missing. Check its link in the original text.",
                    );
                    if link.whole.is_empty() {
                        continue;
                    }
                    at = link.whole.end..link.whole.end;
                    " (file missing)".into()
                }
            } else {
                let mut parts = url[LINEAR.len()..].split(['/', '?', '#']);
                let workspace = parts.next().unwrap_or_default();
                let section = parts.next().unwrap_or_default();
                let target = parts.next().unwrap_or_default();
                match section {
                    "profiles" | "profile" | "user" => {
                        let Some((person, _)) =
                            self.profiles.get(plain(url)).filter(|_| link.mention)
                        else {
                            report.note(
                                kind,
                                id,
                                "mention",
                                "The mention could not be replaced safely. The original link stays.",
                            );
                            continue;
                        };
                        at = link.whole.clone();
                        format!("@{person}")
                    }
                    "issue" => {
                        let here =
                            self.workspaces.is_empty() || self.workspaces.contains(workspace);
                        let name = self.issues.get(target).or_else(|| {
                            self.targets.get(target).and_then(|id| self.issues.get(id))
                        });
                        let Some(name) = name.filter(|_| here) else {
                            // A path in somebody's text can hold more than an issue ID.
                            let issue = nonlinear_core::import_alias(target).map_or_else(
                                || "A linked issue".into(),
                                |id| format!("Issue {id}"),
                            );
                            report.note(
                                kind,
                                id,
                                "issue link",
                                &format!("{issue} was not copied. The original link stays."),
                            );
                            continue;
                        };
                        if link.bare {
                            name.clone()
                        } else {
                            format!("/issue/{name}")
                        }
                    }
                    _ => {
                        report.note(
                            kind,
                            id,
                            "link",
                            "There is no local page for this link. The original link stays.",
                        );
                        continue;
                    }
                }
            };
            edits.push((at, replacement));
        }
        edits.sort_by_key(|(at, _)| at.start);
        let mut result = String::new();
        let mut start = 0;
        for (at, replacement) in edits {
            if start > at.start {
                report.note(
                    kind,
                    id,
                    "link position",
                    "The addresses overlap. Check the original text.",
                );
                return text.into();
            }
            result.push_str(&text[start..at.start]);
            result.push_str(&replacement);
            start = at.end;
        }
        result.push_str(&text[start..]);
        if result.len() > nonlinear_wire::MAX_TEXT
            && result.chars().count() > nonlinear_wire::MAX_TEXT
        {
            report.note(
                kind,
                id,
                "text length",
                "The new links would make this text too long. The original text stays.",
            );
            return text.into();
        }
        result
    }
}

fn plain(url: &str) -> &str {
    url.split(['?', '#'])
        .next()
        .unwrap_or(url)
        .trim_end_matches('/')
}

#[cfg(test)]
mod tests {
    use super::*;
    use proptest::prelude::*;
    proptest! {
        #[test]
        fn no_text_is_changed_but_links_and_mentions(
            left: String, right: String, label in "[a-zA-Z0-9 日本語]{1,16}", form in 0..6u8
        ) {
            let mut links = Links::default();
            links.issues.insert("i".into(), "TST-1".into());
            links.targets.insert("TST-1".into(), "i".into());
            let url = "https://linear.app/test/issue/TST-1/test";
            let upload = "https://uploads.linear.app/a/my_file.png";
            let spaced = "https://uploads.linear.app/a/my file.png";
            let files = links.files.entry("i".into()).or_default();
            files.insert(upload.into(), 8);
            files.insert(spaced.into(), 8);
            let mut report = Translated::default();
            let original = format!("{left}\r\n\n[Read](https://example.org) `{url}`\n\n{right}");
            let rewrite = |text: &str, report: &mut Translated| {
                links.rewrite(text, &links.parse(text), Kind::Comment, "a", "i", report)
            };
            prop_assert_eq!(rewrite(&original, &mut report), original);
            let picture = "/issue/TST-1/file/8";
            let here = "/issue/TST-1";
            let (before, after) = match form {
                0 => (format!("[{label}]({url} \"a ]( b\")"), format!("[{label}]({here} \"a ]( b\")")),
                1 => (format!("[![{label}]({upload})]({url})"), format!("[![{label}]({picture})]({here})")),
                2 => (format!("![{label}]( <{spaced}> )"), format!("![{label}]( <{picture}> )")),
                3 => (format!("![{label}][p]\n\n[p]: {upload}"), format!("![{label}][p]\n\n[p]: {picture}")),
                4 => (format!("[{label}]({url}?a=1&amp;b=2)"), format!("[{label}]({here})")),
                _ => (format!("![{label}]({})", upload.replace('_', "\\_").replace('.', "\\.")), format!("![{label}]({picture})")),
            };
            let surround = |part: &str| format!("🌊{left:?}\r\n\n日本語{part}\r\n\n{right}");
            prop_assert_eq!(rewrite(&surround(&before), &mut report), surround(&after));
        }
    }
}
