//! Replace only the links we recognise. Rendering the Markdown again would
//! change spelling, indentation, escaping, and even line endings.
use crate::{Kind, Translated};
use comrak::{Arena, Options, nodes::NodeValue, parse_document};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Default)]
pub(crate) struct Links {
    pub issues: BTreeMap<String, String>,
    pub workspaces: BTreeSet<String>,
    pub profiles: BTreeMap<String, String>,
    pub files: BTreeMap<String, BTreeMap<String, i64>>,
}

fn markdown<'a>(arena: &'a Arena<'a>, text: &str) -> comrak::Node<'a> {
    let mut options = Options::default();
    options.extension.autolink = true;
    options.extension.table = true;
    parse_document(arena, text, &options)
}

pub(crate) fn uploads(text: &str) -> BTreeSet<String> {
    let arena = Arena::new();
    markdown(&arena, text)
        .descendants()
        .filter_map(|node| {
            let data = node.data();
            let (NodeValue::Link(link) | NodeValue::Image(link)) = &data.value else {
                return None;
            };
            link.url
                .starts_with("https://uploads.linear.app/")
                .then(|| link.url.clone())
        })
        .collect()
}

impl Links {
    pub fn rewrite(
        &self,
        text: &str,
        kind: Kind,
        id: &str,
        issue: &str,
        report: &mut Translated,
    ) -> String {
        if !text.contains("linear.app/") {
            return text.to_owned();
        }
        let mut lines = vec![0];
        for (i, c) in text.bytes().enumerate() {
            if c == b'\n' || (c == b'\r' && text.as_bytes().get(i + 1) != Some(&b'\n')) {
                lines.push(i + 1);
            }
        }
        let arena = Arena::new();
        let page = markdown(&arena, text);
        let mut result = String::new();
        let mut at = 0;
        for node in page.descendants() {
            let data = node.data();
            let (NodeValue::Link(link) | NodeValue::Image(link)) = &data.value else {
                continue;
            };
            let url = link.url.as_str();
            let file = url.starts_with("https://uploads.linear.app/");
            let path = url.strip_prefix("https://linear.app/");
            if !file && path.is_none() {
                continue;
            }
            let pos = data.sourcepos;
            let range = lines
                .get(pos.start.line.wrapping_sub(1))
                .zip(lines.get(pos.end.line.wrapping_sub(1)))
                .and_then(|(a, b)| {
                    let start = a.checked_add(pos.start.column.checked_sub(1)?)?;
                    let end = b.checked_add(pos.end.column)?;
                    (start >= at).then_some((start, end, text.get(start..end)?))
                });
            // The parser can give an approximate position, e.g. after a tab.
            // Never cut a character or consume neighbouring words on its say-so.
            let Some((start, end, source)) = range.filter(|(_, _, s)| {
                *s == url
                    || (s.starts_with('<')
                        && s.ends_with('>')
                        && s.get(1..s.len() - 1) == Some(url))
                    || ((s.starts_with('[') || s.starts_with("!["))
                        && s.ends_with(')')
                        && s.contains(url))
            }) else {
                report.note(
                    kind,
                    id,
                    "link",
                    "The link could not be located exactly. Check the original text.",
                );
                continue;
            };
            let label = source
                .trim_start_matches('!')
                .strip_prefix('[')
                .and_then(|s| s.rsplit_once("]("))
                .map(|(s, _)| s)
                .unwrap_or("");
            let replacement = if file {
                if let Some(number) = self.files.get(issue).and_then(|m| m.get(url))
                    && let Some(name) = self.issues.get(issue)
                {
                    let to = format!("/issue/{name}/file/{number}");
                    if source == url || source.starts_with('<') {
                        format!("[File]({to})")
                    } else {
                        // The label can itself be the address.
                        let Some((label, destination)) = source.rsplit_once("](") else {
                            report.note(
                                kind,
                                id,
                                "file",
                                "Check the file link in the original text.",
                            );
                            continue;
                        };
                        format!("{label}]({}", destination.replacen(url, &to, 1))
                    }
                } else {
                    report.note(
                        kind,
                        id,
                        "file",
                        "The file is missing. Check its link in the original text.",
                    );
                    format!("{source} (file missing)")
                }
            } else {
                let plain = url
                    .split(['?', '#'])
                    .next()
                    .unwrap_or(url)
                    .trim_end_matches('/');
                let mut parts = path.unwrap_or_default().split(['/', '?', '#']);
                let workspace = parts.next().unwrap_or_default();
                let section = parts.next().unwrap_or_default();
                let target = parts.next().unwrap_or_default();
                match section {
                    "profiles" | "profile" | "user" => {
                        let Some(person) = self.profiles.get(plain) else {
                            report.note(
                                kind,
                                id,
                                "mention",
                                "The person was not copied. The original link stays.",
                            );
                            continue;
                        };
                        format!("@{person}")
                    }
                    "issue" => {
                        let here =
                            self.workspaces.is_empty() || self.workspaces.contains(workspace);
                        let Some(name) = self.issues.get(target).filter(|_| here) else {
                            report.note(
                                kind,
                                id,
                                "issue link",
                                &format!("Issue {target} was not copied. The original link stays."),
                            );
                            continue;
                        };
                        if label.is_empty() || label == target || label == url || label == name {
                            name.clone()
                        } else {
                            format!("{label} ({name})")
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
            result.push_str(&text[at..start]);
            result.push_str(&replacement);
            at = end;
        }
        result.push_str(&text[at..]);
        result
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use proptest::prelude::*;
    proptest! {
        #[test]
        fn no_text_is_changed_but_links_and_mentions(left: String, right: String) {
            let mut links = Links::default();
            links.issues.insert("TST-1".into(),"TST-1".into());
            let original = format!("{left}\r\n\n[Read](https://example.org) `https://linear.app/test/issue/TST-1`\n\n{right}");
            let mut report = Translated::default();
            let left_alone = links.rewrite(&original,Kind::Comment,"a","i",&mut report);
            prop_assert_eq!(left_alone,original);
            let text = format!("🌊{left:?}\r\n\n[TST-1](https://linear.app/test/issue/TST-1/test)\r\n\n{right}");
            let changed = links.rewrite(&text,Kind::Comment,"a","i",&mut report);
            let expected = format!("🌊{left:?}\r\n\nTST-1\r\n\n{right}");
            prop_assert_eq!(changed,expected);
        }
    }
}
