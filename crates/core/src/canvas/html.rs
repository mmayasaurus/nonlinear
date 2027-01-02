//! The HTML of a screen. An agent wrote it, so nothing in it may run, ask another address for
//! something or lead anywhere. The frame that shows it allows none of that either: this is the
//! first of the locks, and the only place where anything is taken out: the window shows what is
//! kept here as it is.
//!
//! A real parser reads it, as a browser would. What it can't mean to a browser isn't kept.
use std::collections::{BTreeMap, BTreeSet};

use dom_query::{Document, NodeRef};
use nonlinear_wire::{ArrangePart, PartEdit, PartTo, ScreenPart, counted, name_key};

use super::css::{self, is_inside};
use crate::CoreError;
use crate::search::cut;
use crate::sizes::{WHOLE, at_most};

/// More parts than this nobody points at, and each is a line in a list.
const PARTS: usize = 400;
/// So many elements a page can have, and so many inside one another. A big table has some thousands,
/// and a page that somebody can read is never that deep. Without an end, a small file could take all
/// of the memory.
const ELEMENTS: usize = 10_000;
const DEEP: usize = 200;
/// How often a page is read until it stays the same.
const READS: usize = 4;

/// What can run, load, send or lead somewhere, by what it is called in words.
const NEVER: &[(&str, &str)] = &[
    ("script", "script"),
    ("noscript", "script"),
    ("iframe", "embedded page"),
    ("frame", "embedded page"),
    ("frameset", "embedded page"),
    ("object", "embedded page"),
    ("embed", "embedded page"),
    ("applet", "embedded page"),
    ("portal", "embedded page"),
    ("link", "link to another file"),
    ("base", "link to another file"),
    ("meta", ""),
    ("template", "template"),
    ("set", "animation of an attribute"),
    ("animate", "animation of an attribute"),
    ("animatetransform", "animation of an attribute"),
    ("animatemotion", "animation of an attribute"),
];
/// Attributes that lead somewhere, whatever they say.
const LEADS: &[&str] = &[
    "action",
    "autofocus",
    "cite",
    "contenteditable",
    "download",
    "formaction",
    "longdesc",
    "manifest",
    "nonce",
    "ping",
    "srcdoc",
    "srcset",
    "target",
];
/// Attributes that may only hold what is in the file itself.
const LOADS: &[&str] = &["background", "data", "href", "poster", "src"];
/// Attributes that hold CSS. SVG has several.
const STYLES: &[&str] = &[
    "clip-path",
    "cursor",
    "fill",
    "filter",
    "marker",
    "marker-end",
    "marker-mid",
    "marker-start",
    "mask",
    "stroke",
    "style",
];

/// What was taken out of a document.
#[derive(Default)]
struct Left {
    /// In words, for whoever sent it.
    out: Vec<String>,
    /// Whether anything was, also what nobody needs to hear of.
    is_any: bool,
}

/// A destination is a name, never an address or a path. Never shorten a name
/// to make it fit: that might name a different screen.
fn destination(name: &str) -> bool {
    !name.is_empty()
        && name == name.trim()
        && !name.starts_with(['#', '?', '/'])
        && !name.contains(['/', '\\'])
        && !name.split_once(':').is_some_and(|(scheme, rest)| {
            !rest.starts_with(' ')
                && scheme
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, '+' | '-' | '.'))
        })
        && name.chars().count() <= crate::sizes::NAME
        && nonlinear_wire::is_readable_line(name)
}

/// Leaves in a document only what a screen may have.
fn clean(doc: &Document) -> Result<Left, CoreError> {
    clean_reporting(doc, false)
}

fn clean_reporting(doc: &Document, report: bool) -> Result<Left, CoreError> {
    let mut details = Vec::new();
    let mut out: BTreeMap<&str, usize> = BTreeMap::new();
    let (mut elsewhere, mut is_any) = (0, false);
    for node in doc.root().descendants() {
        if node.is_comment() {
            if report {
                details.push(node.html().to_string());
            }
            node.remove_from_parent();
            is_any = true;
            continue;
        }
        let Some(tag) = node.node_name() else {
            continue;
        };
        let tag = tag.to_ascii_lowercase();
        if let Some((_, called)) = NEVER.iter().find(|(never, _)| *never == tag) {
            if report {
                let source = node.attr("src").or_else(|| node.attr("href"));
                details.push(source.map_or_else(|| format!("<{tag}>"), |s| format!("<{tag}> {s}")));
            } else if !called.is_empty() {
                *out.entry(called).or_default() += 1;
            }
            node.remove_from_parent();
            is_any = true;
            continue;
        }
        if tag == "style" {
            let (fine, left) = css::clean_reporting(&node.text(), report.then_some(&mut details))?;
            if left > 0 {
                elsewhere += left;
                node.set_text(fine);
            }
        }
        for attr in node.attrs() {
            let name = attr.name.local.to_ascii_lowercase();
            if &*name == "data-go" && !attr.value.is_empty() && !destination(&attr.value) {
                // Explicitly disconnected. A revision must not inherit an old link here.
                if report {
                    details.push(format!("data-go: {}", attr.value));
                }
                node.set_attr("data-go", "");
                *out.entry("invalid screen link").or_default() += 1;
                is_any = true;
            } else if name.starts_with("on") || LEADS.contains(&&*name) {
                if report {
                    details.push(format!("<{tag}> {name}: {}", attr.value));
                }
                node.remove_attr(&attr.name.local);
                is_any = true;
            } else if LOADS.contains(&&*name) {
                if !is_inside(&attr.value) {
                    // A link that leads nowhere still looks like one to the reader of the parts.
                    if report {
                        details.push(format!("<{tag}> {name}: {}", attr.value));
                    }
                    elsewhere += usize::from(tag != "a");
                    node.remove_attr(&attr.name.local);
                    is_any = true;
                }
            } else if STYLES.contains(&&*name) {
                let (fine, left) =
                    css::clean_reporting(&attr.value, report.then_some(&mut details))?;
                if left > 0 {
                    elsewhere += left;
                    node.set_attr(&attr.name.local, &fine);
                }
            }
        }
    }
    if elsewhere > 0 {
        is_any = true;
        *out.entry("address outside of the file").or_default() += elsewhere;
    }
    let out = out
        .into_iter()
        .map(|(what, count)| match what {
            "address outside of the file" if count != 1 => {
                format!("{count} addresses outside of the file")
            }
            "link to another file" if count != 1 => format!("{count} links to other files"),
            "animation of an attribute" if count != 1 => {
                format!("{count} animations of attributes")
            }
            _ => counted(count, what),
        })
        .collect();
    Ok(Left {
        out: if report { details } else { out },
        is_any,
    })
}

fn too_big() -> CoreError {
    CoreError::Invalid(format!(
        "This page is too large to show. Keep it to {ELEMENTS} elements, with no more than {DEEP} \
         inside one another. Draw the part that matters, or make several screens."
    ))
}

/// Elements that a browser opens again in each paragraph, for as long as nobody closes them.
const AGAIN: &[&str] = &[
    "a", "b", "big", "code", "em", "font", "i", "nobr", "s", "small", "strike", "strong", "tt", "u",
];

/// Whether a page can be read at all. Some thousand of these that are never closed can become millions, and
/// that happens while it is read.
fn may_be_read(html: &str) -> bool {
    let (mut count, mut open) = (0, [0_usize; AGAIN.len()]);
    for piece in html.split('<').skip(1) {
        let (closes, rest) = match piece.strip_prefix('/') {
            Some(rest) => (true, rest),
            None => (false, piece),
        };
        let end = rest
            .find(|c: char| !c.is_ascii_alphanumeric())
            .unwrap_or(rest.len());
        let name = &rest[..end];
        count += usize::from(!closes && name.starts_with(|c: char| c.is_ascii_alphabetic()));
        if let Some(at) = AGAIN.iter().position(|one| one.eq_ignore_ascii_case(name)) {
            open[at] = if closes {
                open[at].saturating_sub(1)
            } else {
                open[at] + 1
            };
        }
        if count > ELEMENTS || open.iter().sum::<usize>() > DEEP {
            return false;
        }
    }
    true
}

fn parsed(html: &str, read: fn(&str) -> Document) -> Result<Document, CoreError> {
    if !may_be_read(html) {
        return Err(too_big());
    }
    let doc = read(html);
    // What isn't closed right can become more, and deeper, than what was written.
    let (mut node, mut deep, mut count) = (doc.root(), 0, 0);
    loop {
        count += usize::from(node.is_element());
        if deep > DEEP || count > ELEMENTS {
            return Err(too_big());
        }
        if let Some(child) = node.first_child() {
            (node, deep) = (child, deep + 1);
            continue;
        }
        loop {
            if deep == 0 {
                return Ok(doc);
            }
            if let Some(next) = node.next_sibling() {
                node = next;
                break;
            }
            let Some(parent) = node.parent() else {
                return Ok(doc);
            };
            (node, deep) = (parent, deep - 1);
        }
    }
}

fn page(html: &str) -> Result<Document, CoreError> {
    parsed(html, |html| Document::from(html))
}

pub(super) struct Page {
    pub from_file: bool,
    pub html: String,
    pub parts: Vec<ScreenPart>,
    pub removed: Vec<String>,
    pub missing_links: Vec<String>,
    pub left_out: Vec<String>,
    /// Names that several parts have.
    pub twice: Vec<String>,
}

fn invalid(message: &str) -> CoreError {
    CoreError::Invalid(message.into())
}

pub(super) fn read(html: &str) -> Result<Page, CoreError> {
    read_as(html, false)
}

pub(super) fn read_as(html: &str, report: bool) -> Result<Page, CoreError> {
    if html.trim().is_empty() {
        return Err(invalid(
            "The file is empty. Add the screen’s HTML and try again.",
        ));
    }
    let doc = page(html)?;
    let removed = if report {
        clean_reporting(&doc, true)?.out
    } else {
        Vec::new()
    };
    let mut page = finished(&doc, removed)?;
    page.from_file = report;
    Ok(page)
}

/// What a browser reads can differ from what was taken apart here. So what is kept is read again
/// until it is written as it was read, and each time there must be nothing left to take out. Then
/// whoever reads it finds what was looked at here.
fn settled(mut html: String) -> Result<(String, Document), CoreError> {
    for _ in 0..READS {
        // It can grow beyond what was sent: also by one part after the other.
        at_most(WHOLE, &html, "A screen", "Make the pictures in it smaller.")?;
        let again = page(&html)?;
        if clean(&again)?.is_any {
            break;
        }
        let next = again.html().to_string();
        if next == html {
            return Ok((html, again));
        }
        html = next;
    }
    Err(invalid(
        "This HTML is malformed and can’t be displayed safely. Close every tag \
         and leave out scripts.",
    ))
}

/// Whether a kept screen, or a part of one, may go into a file that a browser opens, without the
/// locks of our own frame. Screens from before were looked at only twice.
pub(super) fn may_be_saved(html: &str) -> Result<(), CoreError> {
    settled(html.into()).map(drop).map_err(|_| {
        invalid(
            "This screen can’t be saved as HTML because a browser might read its code differently. \
             Save it as a picture instead.",
        )
    })
}

fn finished(doc: &Document, mut left_out: Vec<String>) -> Result<Page, CoreError> {
    left_out.extend(clean(doc)?.out);
    let html = doc
        .try_html()
        .ok_or_else(|| invalid("Can’t read the HTML. Check that it contains one complete page."))?;
    let (html, again) = settled(html.to_string())?;
    let parts = parts_of(&again);
    let mut names: Vec<&str> = parts
        .iter()
        .filter_map(|part| part.name.as_deref())
        .collect();
    names.sort_unstable();
    let mut twice: Vec<String> = names
        .windows(2)
        .filter(|two| two[0] == two[1])
        .map(|two| two[0].to_owned())
        .collect();
    twice.dedup();
    Ok(Page {
        from_file: false,
        html,
        parts,
        left_out,
        removed: Vec::new(),
        missing_links: Vec::new(),
        twice,
    })
}

fn words(text: &str) -> String {
    cut(&text.split_whitespace().collect::<Vec<_>>().join(" "), 80)
}

/// The first words in a node. Parts lie in one another, and each would else read all of the same text.
fn first_words(node: &NodeRef) -> String {
    let (mut all, mut count) = (String::new(), 0);
    'all: for one in node.descendants_it().filter(NodeRef::is_text) {
        for c in one.text().chars() {
            if !c.is_whitespace() {
                all.push(c);
            } else if !all.ends_with(' ') {
                all.push(' ');
            }
            count += 1;
            if count > 400 {
                break 'all;
            }
        }
    }
    words(&all)
}

/// What a part is, in the words that the list beside the canvas uses.
fn role_of(node: &NodeRef, tag: &str) -> String {
    if let Some(role) = node.attr("role")
        && (1..=30).contains(&role.len())
        && role.chars().all(|c| c.is_ascii_alphabetic())
    {
        return match &*role.to_ascii_lowercase() {
            "img" => "picture".into(),
            "textbox" | "searchbox" | "combobox" => "field".into(),
            other => other.into(),
        };
    }
    let kind = node.attr("type");
    let kind = kind.as_deref().unwrap_or_default();
    match tag {
        "a" => "link",
        "button" | "summary" => "button",
        "h1" | "h2" | "h3" | "h4" | "h5" | "h6" => "heading",
        "img" | "svg" | "picture" | "canvas" | "video" => "picture",
        "input" => match kind {
            "checkbox" | "radio" => "checkbox",
            "button" | "submit" | "reset" => "button",
            _ => "field",
        },
        "textarea" | "select" => "field",
        "ul" | "ol" | "dl" => "list",
        "li" => "item",
        "nav" => "navigation",
        "header" | "footer" | "main" | "section" | "article" | "aside" | "form" | "table"
        | "dialog" | "figure" => tag,
        _ if node
            .children()
            .iter()
            .any(|one| one.is_text() && !one.text().trim().is_empty()) =>
        {
            "text"
        }
        _ => "box",
    }
    .into()
}

fn part_of(node: &NodeRef, path: &str) -> Option<ScreenPart> {
    let tag = node.node_name()?.to_ascii_lowercase();
    if matches!(&*tag, "style" | "br" | "hr" | "title" | "option" | "source") {
        return None;
    }
    let given = |name: &str| {
        node.attr(name)
            .map(|value| words(&value))
            .filter(|value| !value.is_empty())
    };
    let name = given("data-name");
    let id = given("id");
    let role = role_of(node, &tag);
    if role == "box" && name.is_none() && id.is_none() && !node.has_attr("data-go") {
        return None;
    }
    let holds_others = matches!(
        &*role,
        "box"
            | "section"
            | "header"
            | "footer"
            | "main"
            | "article"
            | "aside"
            | "form"
            | "table"
            | "dialog"
            | "figure"
            | "list"
            | "navigation"
            | "picture"
    );
    let text = given("aria-label")
        .or_else(|| given("alt"))
        .or_else(|| given("placeholder"))
        .or_else(|| (tag == "input").then(|| given("value")).flatten())
        .unwrap_or_else(|| {
            if holds_others {
                String::new()
            } else {
                first_words(node)
            }
        });
    let mut part = ScreenPart::named("");
    part.name = name;
    part.id = id;
    part.role = role;
    part.text = text;
    part.path = path.into();
    part.hidden = node.has_attr("data-hidden");
    Some(part)
}

/// Whether the list of parts ends before the screen does. Only a full list can, so nearly never
/// anything is read again for it.
pub(super) fn has_more_parts(html: &str, listed: usize) -> bool {
    listed >= PARTS && parts_up_to(&Document::from(html), PARTS + 1).len() > PARTS
}

fn parts_of(doc: &Document) -> Vec<ScreenPart> {
    parts_up_to(doc, PARTS)
}

fn parts_up_to(doc: &Document, most: usize) -> Vec<ScreenPart> {
    let mut parts = Vec::new();
    let Some(body) = doc.body() else {
        return parts;
    };
    // As they are read: a part comes before what is in it.
    let mut stack = vec![(body, String::new())];
    while let Some((node, path)) = stack.pop() {
        if !path.is_empty() {
            parts.extend(part_of(&node, &path));
            if parts.len() >= most {
                break;
            }
            if node.has_name("svg") {
                continue;
            }
        }
        let children = node.element_children();
        for (i, child) in children.into_iter().enumerate().rev() {
            let slash = if path.is_empty() { "" } else { "/" };
            stack.push((child, format!("{path}{slash}{i}")));
        }
    }
    parts
}

/// The one part that somebody means: by its path, its name, its ID or its text.
pub(super) fn meant<'a>(parts: &'a [ScreenPart], said: &str) -> Result<&'a ScreenPart, CoreError> {
    if let Some(part) = parts.iter().find(|part| part.path == said) {
        return Ok(part);
    }
    let key = name_key(said);
    let by: [fn(&ScreenPart) -> Option<&str>; 3] = [
        |part| part.name.as_deref(),
        |part| part.id.as_deref(),
        |part| Some(&*part.text),
    ];
    for of in by {
        let mut all = parts
            .iter()
            .filter(|part| of(part).is_some_and(|name| !key.is_empty() && name_key(name) == key));
        if let Some(part) = all.next() {
            if all.next().is_none() {
                return Ok(part);
            }
            return Err(invalid(
                "Several parts share this name. Give each a unique data-name.",
            ));
        }
    }
    // The saved screen shows the names with their author and any outside warning.
    Err(invalid(
        "Part not found. Check its name or path in the saved HTML.",
    ))
}

fn at<'a>(doc: &'a Document, path: &str) -> Result<NodeRef<'a>, CoreError> {
    let mut node = doc.body();
    for step in path.split('/') {
        node = node.and_then(|node| {
            let place = step.parse::<usize>().ok()?;
            node.element_children().into_iter().nth(place)
        });
    }
    node.ok_or_else(|| invalid("That part isn’t on this screen anymore."))
}

/// The HTML of one part.
pub(super) fn of_part(html: &str, path: &str) -> Result<String, CoreError> {
    let doc = page(html)?;
    Ok(at(&doc, path)?.html().to_string())
}

/// Keep a reusable part as a fragment, without the page wrapper.
pub(super) fn read_part(html: &str) -> Result<(String, Vec<String>), CoreError> {
    let fresh = parsed(html, |html| Document::fragment(html))?;
    let left = clean_reporting(&fresh, true)?.out;
    let inside = fresh.html_root().inner_html().to_string();
    may_be_saved(&inside)?;
    Ok((inside, left))
}

/// The screen with another piece of HTML in the place of one part.
pub(super) fn with_part(html: &str, path: &str, new: &str) -> Result<Page, CoreError> {
    let doc = page(html)?;
    let fresh = parsed(new, |html| Document::fragment(html))?;
    let left_out = clean(&fresh)?.out;
    let inside = fresh.html_root().inner_html();
    if inside.trim().is_empty() {
        return Err(invalid(
            "The file is empty. Add HTML for this part or hide it.",
        ));
    }
    at(&doc, path)?.replace_with_html(inside);
    finished(&doc, left_out)
}

/// Sets one line of an element's own CSS, or takes it out. Answers what stood there.
fn style(node: &NodeRef, property: &str, value: Option<&str>) -> Result<Option<String>, CoreError> {
    let now = node.attr("style").unwrap_or_default();
    let mut next = now.to_string();
    let mut lines = css::declarations(&now, property);
    // A component must follow its shorthand. A normal value cannot override
    // an important shorthand, and removing it would reset unrelated components.
    let append = lines
        .last()
        .is_some_and(|line| !css::covers(property, &line.name));
    if property != "display"
        && value.is_some()
        && lines.iter().any(|line| {
            !css::covers(property, &line.name) && css::important(&now[line.value.clone()])
        })
    {
        return Err(invalid(
            "This style is marked !important. Ask the designer to change it.",
        ));
    }
    lines.retain(|line| css::covers(property, &line.name));
    let was = lines
        .iter()
        .rev()
        .find(|line| css::important(&now[line.value.clone()]))
        .or_else(|| lines.last())
        .map(|line| now[line.value.clone()].to_owned());
    let mut set = value;
    for line in lines.into_iter().rev() {
        if !append && let Some(value) = set.take() {
            if line.name == property {
                next.replace_range(line.value, value);
            } else {
                next.replace_range(
                    line.line.start..line.value.end,
                    &format!("{property}:{value}"),
                );
            }
        } else {
            next.replace_range(line.line, "");
        }
    }
    // A separator can still belong to the preceding match until all ranges are removed.
    if value.is_none() && !now.ends_with(';') && next.ends_with(';') {
        next.pop();
    }
    if let Some(value) = set {
        if !next.is_empty() && !next.trim_end().ends_with(';') {
            next.push(';');
        }
        next.push_str(&format!("{property}:{value}"));
    }
    if next.trim().is_empty() {
        node.remove_attr("style");
    } else {
        node.set_attr("style", &next);
    }
    Ok(was)
}

pub(super) fn is_a_picture(data: &str) -> bool {
    data.split_once(',').is_some_and(|(kind, bytes)| {
        matches!(
            kind,
            "data:image/png;base64"
                | "data:image/jpeg;base64"
                | "data:image/gif;base64"
                | "data:image/webp;base64"
        ) && !bytes.is_empty()
            && bytes
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'+' | b'/' | b'='))
    })
}

pub(super) fn is_a_color(color: &str) -> bool {
    let digits = color.strip_prefix('#');
    digits.is_some_and(|digits| {
        matches!(digits.len(), 3 | 4 | 6 | 8) && digits.chars().all(|c| c.is_ascii_hexdigit())
    }) || color
        .strip_prefix("var(--")
        .and_then(|rest| rest.strip_suffix(')'))
        .is_some_and(crate::canvas::look::is_a_name)
}

#[cfg(test)]
fn changed(html: &str, path: &str, to: &PartTo) -> Result<Page, CoreError> {
    let doc = page(html)?;
    apply(&at(&doc, path)?, to)?;
    finished(&doc, Vec::new())
}

fn apply(node: &NodeRef, to: &PartTo) -> Result<(), CoreError> {
    let color = |color: &Option<String>| match color.as_deref() {
        Some(color) if !is_a_color(color) => Err(invalid(
            "Choose a color from the look, or write one like #2c4a86.",
        )),
        color => Ok(color.map(str::to_owned)),
    };
    match to {
        PartTo::Go(Some(name)) if destination(name) => {
            node.set_attr("data-go", name);
        }
        PartTo::Go(Some(_)) => return Err(invalid("Choose a screen on this canvas.")),
        PartTo::Go(None) => {
            node.remove_attr("data-go");
        }
        PartTo::Arrange(how) => {
            let edge = || invalid("This part can’t move any farther. Choose another position.");
            match how {
                ArrangePart::Up => node
                    .prev_element_sibling()
                    .ok_or_else(edge)?
                    .insert_before(node),
                ArrangePart::Down => node
                    .next_element_sibling()
                    .ok_or_else(edge)?
                    .insert_after(node),
                ArrangePart::Remove => node.remove_from_parent(),
                ArrangePart::Copy => {
                    if node.has_attr("id")
                        || node
                            .descendants_it()
                            .any(|n| n.has_attr("id") || n.has_attr("data-name"))
                    {
                        return Err(invalid(
                            "Duplicating this part would reuse a name or ID. Select a smaller part.",
                        ));
                    }
                    let name = format!("{}-copy", node.attr("data-name").unwrap_or_default());
                    let html = node.html();
                    node.after_html(html.clone());
                    let copy = node
                        .next_element_sibling()
                        .filter(|n| n.html() == html)
                        .ok_or_else(|| {
                            invalid(
                                "This part can’t be duplicated on its own. Select the enclosing part.",
                            )
                        })?;
                    copy.set_attr("data-name", &name);
                }
            }
        }
        PartTo::Style { property, value } => {
            let valid = match property.as_str() {
                "font-family" => value
                    .strip_prefix("var(--font-")
                    .and_then(|rest| rest.strip_suffix(')'))
                    .is_some_and(super::look::is_a_suffix),
                "font-weight" => value.parse::<u16>().is_ok_and(|n| (1..=1000).contains(&n)),
                "border" => matches!(&**value, "none" | "1px solid" | "2px solid" | "1px dashed"),
                "padding" | "gap" | "margin" | "font-size" | "border-radius" | "width"
                | "height" => {
                    let prefix = if property == "border-radius" {
                        "var(--corner-"
                    } else {
                        "var(--size-"
                    };
                    super::look::is_a_length(value)
                        || (matches!(property.as_str(), "padding" | "gap" | "margin")
                            && value
                                .strip_prefix("var(--space-")
                                .and_then(|rest| rest.strip_suffix(')'))
                                .is_some_and(super::look::is_a_suffix))
                        || value
                            .strip_prefix(prefix)
                            .and_then(|rest| rest.strip_suffix(')'))
                            .is_some_and(super::look::is_a_suffix)
                }
                _ => false,
            };
            if !valid {
                return Err(invalid(
                    "Choose a style from the list or enter a size like 12px.",
                ));
            }
            style(node, property, Some(value))?;
        }
        PartTo::Picture(data) => {
            if !node.has_name("img") || !is_a_picture(data) {
                return Err(invalid(
                    "Select an image and choose a PNG, JPEG, GIF or WebP file.",
                ));
            }
            node.set_attr("src", data);
        }
        PartTo::Text(text) => {
            // An icon in a button stays. Its words are the one text in there.
            let all: Vec<_> = node
                .descendants()
                .into_iter()
                .filter(|one| one.is_text() && !one.text().trim().is_empty())
                .collect();
            match &*all {
                [one] if node.children().iter().any(|child| child.id == one.id) => {
                    one.set_text(&**text)
                }
                [] if node.has_attr("placeholder") => node.set_attr("placeholder", text),
                [] if node.has_attr("value") => node.set_attr("value", text),
                [] if node.has_name("input") => node.set_attr("placeholder", text),
                [] if node.has_name("img") => node.set_attr("alt", text),
                // A text can't stand in any of these. A browser would put it beside them.
                [] if ["svg", "br", "hr", "picture", "video", "canvas"]
                    .iter()
                    .any(|name| node.has_name(name)) =>
                {
                    return Err(invalid("This part has no text to change."));
                }
                [] if node.element_children().is_empty() => node.set_text(&**text),
                _ => {
                    return Err(invalid(
                        "Select the label itself. This part contains other text.",
                    ));
                }
            }
        }
        PartTo::TextColor(to) => {
            style(node, "color", color(to)?.as_deref())?;
        }
        PartTo::Background(to) => {
            style(node, "background", color(to)?.as_deref())?;
        }
        PartTo::Hidden(hidden) if *hidden == node.has_attr("data-hidden") => (),
        PartTo::Hidden(true) => {
            // How it was laid out stands there until it shows again.
            let was = style(node, "display", Some("none !important"))?;
            node.set_attr("data-hidden", &was.unwrap_or_default());
        }
        PartTo::Hidden(false) => {
            let was = node.attr("data-hidden").unwrap_or_default();
            node.remove_attr("data-hidden");
            style(
                node,
                "display",
                Some(&*was).filter(|was| !was.trim().is_empty()),
            )?;
        }
    }
    Ok(())
}

/// The values compared across versions are read from the HTML itself. Part
/// captions are abbreviated, and a path only means anything in one version.
fn value(node: &NodeRef, property: &str) -> Option<String> {
    match property {
        "text" => Some(
            node.children()
                .into_iter()
                .filter(NodeRef::is_text)
                .map(|n| n.text().to_string())
                .collect::<String>(),
        )
        .filter(|s| !s.trim().is_empty())
        .or_else(|| {
            ["placeholder", "value", "alt"]
                .into_iter()
                .find_map(|attr| node.attr(attr).map(|s| s.to_string()))
        }),
        "destination" => node
            .attr("data-go")
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string()),
        "picture" => node.attr("src").map(|s| s.to_string()),
        _ => {
            let style = node.attr("style").unwrap_or_default();
            let lines = css::declarations(&style, property);
            // Include property names and order. A later longhand can override a shorthand.
            Some(
                lines
                    .into_iter()
                    .map(|line| format!("{}:{};", line.name, &style[line.value]))
                    .collect(),
            )
        }
    }
}

fn field(to: &PartTo) -> &str {
    match to {
        PartTo::Text(_) => "text",
        PartTo::TextColor(_) => "color",
        PartTo::Background(_) => "background",
        PartTo::Hidden(_) => "display",
        PartTo::Arrange(_) => "position",
        PartTo::Picture(_) => "picture",
        PartTo::Go(_) => "destination",
        PartTo::Style { property, .. } => property,
    }
}

pub(super) fn description(edit: &PartEdit) -> String {
    let to = match &edit.to {
        PartTo::Text(s) => format!("“{}”", words(s)),
        PartTo::TextColor(c) | PartTo::Background(c) => {
            c.clone().unwrap_or_else(|| "original".into())
        }
        PartTo::Hidden(true) => "hidden".into(),
        PartTo::Hidden(false) => "shown".into(),
        PartTo::Arrange(how) => match how {
            ArrangePart::Up => "moved up",
            ArrangePart::Down => "moved down",
            ArrangePart::Copy => "duplicated",
            ArrangePart::Remove => "deleted",
        }
        .into(),
        PartTo::Picture(_) => "replaced".into(),
        PartTo::Go(name) => name.clone().unwrap_or_else(|| "cleared".into()),
        PartTo::Style { value, .. } => value.clone(),
    };
    format!("{} · {} {to}", edit.name, field(&edit.to))
}

/// Count the whole document, including nodes outside the list of 400 parts.
/// A truncated or normalized name is never used as an address.
struct Named<'a> {
    doc: &'a Document,
    parts: &'a [ScreenPart],
    names: BTreeMap<String, usize>,
}

impl<'a> Named<'a> {
    fn new(doc: &'a Document, parts: &'a [ScreenPart]) -> Self {
        let mut names = BTreeMap::new();
        for node in doc.root().descendants_it() {
            if let Some(name) = node.attr("data-name") {
                *names.entry(words(&name)).or_default() += 1;
            }
        }
        Self { doc, parts, names }
    }

    fn one(&self, name: &str) -> Result<(NodeRef<'a>, &ScreenPart), CoreError> {
        let no = || {
            invalid(
                "This part needs a unique data-name. Ask the designer to name it and try again.",
            )
        };
        if self.names.get(name) != Some(&1) {
            return Err(no());
        }
        let part = self
            .parts
            .iter()
            .find(|part| part.name.as_deref() == Some(name))
            .ok_or_else(no)?;
        let node = at(self.doc, &part.path)?;
        if node.attr("data-name").as_deref() != Some(name) {
            return Err(no());
        }
        Ok((node, part))
    }

    fn unchanged(&self, other: &Self, name: &str, property: &str) -> bool {
        let (Ok((a, before)), Ok((b, after))) = (self.one(name), other.one(name)) else {
            return false;
        };
        a.node_name() == b.node_name()
            && before.role == after.role
            && (property != "position" || same_position(&a, &b))
            && (property != "text" || a.text() == b.text())
            && value(&a, property) == value(&b, property)
    }
}

/// Keep only links whose source can still be identified without using a path
/// from another version. Explicit data-go (including an empty value) wins for
/// an agent's own links. An agent may not overwrite a hand edit.
fn keep_links(
    before: &Named,
    after: &Named,
    missing_links: &[String],
    inherit: bool,
) -> (Vec<String>, bool) {
    let mut missing: Vec<_> = missing_links
        .iter()
        // An absent attribute means “keep”. An empty one explicitly clears the link.
        .filter(|name| {
            !after
                .one(name)
                .is_ok_and(|(node, _)| node.has_attr("data-go"))
        })
        .cloned()
        .collect();
    let mut changed = false;
    for part in before.parts {
        let Some(name) = &part.name else { continue };
        let Ok((node, _)) = before.one(name) else {
            continue;
        };
        let Some(go) = value(&node, "destination").filter(|go| destination(go)) else {
            continue;
        };
        let Ok((next, _)) = after.one(name) else {
            missing.push(name.clone());
            continue;
        };
        if inherit && !next.has_attr("data-go") {
            next.set_attr("data-go", &go);
            changed = true;
        }
    }
    (missing, changed)
}

fn report_links(new: &mut Page, missing: Vec<String>) {
    if !missing.is_empty() {
        new.left_out.push(format!(
            "{} without a unique part or destination",
            counted(missing.len(), "screen link")
        ));
    }
    new.missing_links = missing;
}

/// Compare the order of siblings that are still there. Inserting a header
/// or another part shifts paths without undoing a move.
fn same_position(a: &NodeRef, b: &NodeRef) -> bool {
    let parent = |node: &NodeRef| node.ancestors_it(None).find_map(|p| p.attr("data-name"));
    if parent(a) != parent(b) {
        return false;
    }
    let sides = |node: &NodeRef| {
        let mut sides = BTreeMap::new();
        let mut before = true;
        if let Some(parent) = node.parent() {
            for child in parent.element_children() {
                if child.id == node.id {
                    before = false;
                    continue;
                }
                let key = child
                    .attr("data-name")
                    .map(|s| format!("name:{s}"))
                    .or_else(|| child.attr("id").map(|s| format!("id:{s}")))
                    .unwrap_or_else(|| child.html().to_string());
                sides.insert(key, before);
            }
        }
        sides
    };
    let (Some(old), Some(new)) = (a.parent(), b.parent()) else {
        return false;
    };
    let same_group = |x: &NodeRef, y: &NodeRef| {
        x.node_name() == y.node_name()
            && ["data-name", "id", "class"]
                .iter()
                .all(|key| x.attr(key) == y.attr(key))
    };
    let before = sides(a);
    let after = sides(b);
    if !same_group(&old, &new) {
        // A wrapper can go around the group, but not around the moved part alone.
        return new.parent().is_some_and(|outer| same_group(&old, &outer))
            && !before.is_empty()
            && before
                .iter()
                .all(|(key, side)| after.get(key) == Some(side));
    }
    let unnamed = !old.has_attr("data-name") && !old.has_attr("id");
    if unnamed
        && !before.keys().any(|key| {
            (key.starts_with("name:") || key.starts_with("id:")) && after.contains_key(key)
        })
    {
        // An identical decoration in both wrappers cannot identify either one.
        for group in [&old, &new] {
            if group.parent().is_some_and(|outer| {
                outer
                    .element_children()
                    .iter()
                    .any(|other| other.id != group.id && same_group(group, other))
            }) {
                return false;
            }
        }
    }
    before.iter().all(|(key, side)| match after.get(key) {
        Some(now) => now == side,
        None => !unnamed || !key.starts_with("name:"),
    })
}

/// A note needs the same proof as a hand edit, even beyond the list of parts.
pub(super) fn unique(html: &str, parts: &[ScreenPart], name: &str) -> Result<bool, CoreError> {
    let doc = page(html)?;
    Ok(Named::new(&doc, parts).one(name).is_ok())
}

/// The owner can change a protected value or restore a removed part.
/// Only those decisions release the corresponding marks.
pub(super) fn keep_hand(
    old: &super::screens::Kept,
    new: &mut Page,
    owner: bool,
) -> Result<(), CoreError> {
    if old.removed.is_empty()
        && !old.parts.iter().any(|p| p.hand.is_some())
        && old.missing_links.is_empty()
        && !old.html.contains("data-go")
    {
        return Ok(());
    }
    let a = page(&old.html)?;
    let b = page(&new.html)?;
    let before = Named::new(&a, &old.parts);
    let after = Named::new(&b, &new.parts);
    let (missing, changed) = keep_links(&before, &after, &old.missing_links, true);
    let mut removed = Vec::new();
    for name in &old.removed {
        if !after.names.contains_key(name) {
            removed.push(name.clone());
        } else if !owner {
            return Err(invalid(
                "The owner removed this part. Leave it out or save a separate screen for the owner to compare.",
            ));
        }
    }
    let mut kept = BTreeMap::new();
    for part in &old.parts {
        let (Some(name), Some(fields)) = (&part.name, &part.hand) else {
            continue;
        };
        let unchanged: Vec<_> = fields
            .iter()
            .filter(|field| before.unchanged(&after, name, field))
            .cloned()
            .collect();
        if !owner && unchanged.len() != fields.len() {
            return Err(invalid(
                "The owner edited this screen directly. Read the current HTML and preserve the named parts and the owner’s edits. Alternatively, save the screen under another name and ask the owner to choose.",
            ));
        }
        if !unchanged.is_empty() {
            kept.insert(name, unchanged);
        }
    }
    if changed {
        *new = finished(&b, std::mem::take(&mut new.left_out))?;
    }
    report_links(new, missing);
    new.removed = removed;
    for part in &mut new.parts {
        part.hand = part.name.as_ref().and_then(|name| kept.remove(name));
    }
    Ok(())
}

pub(super) fn carry(old: &super::screens::Kept, new: &mut Page) {
    new.from_file = old.from_file;
    new.removed.clone_from(&old.removed);
    for part in old.parts.iter().filter(|p| p.hand.is_some()) {
        if let Some(now) = new.parts.iter_mut().find(|p| p.name == part.name)
            && !part
                .name
                .as_ref()
                .is_some_and(|name| new.twice.contains(name))
        {
            now.hand.clone_from(&part.hand);
        }
    }
}

/// Reapply disjoint edits by name, otherwise make a version of the original.
/// Never apply even one step to an uncertain target in the intervening version.
pub(super) fn edited(
    base: &super::screens::Kept,
    current: &super::screens::Kept,
    edits: &[PartEdit],
) -> Result<Option<(Page, bool)>, CoreError> {
    let initial = page(&base.html)?;
    let before = Named::new(&initial, &base.parts);
    for edit in edits {
        if before.one(&edit.name)?.1.path != edit.path {
            return Err(invalid(
                "This name and position identify different parts. Select the part again.",
            ));
        }
    }
    let latest = if base.id == current.id {
        None
    } else {
        Some(page(&current.html)?)
    };
    let now = latest.as_ref().map(|doc| Named::new(doc, &current.parts));
    let separate = now.as_ref().is_some_and(|now| {
        edits.iter().any(|e| {
            matches!(e.to, PartTo::Arrange(_)) || !before.unchanged(now, &e.name, field(&e.to))
        })
    });
    let target = now.as_ref().filter(|_| !separate).unwrap_or(&before);
    // Bind all the nodes before the first move changes any path.
    let nodes = edits
        .iter()
        .map(|e| target.one(&e.name).map(|(node, _)| node))
        .collect::<Result<Vec<_>, _>>()?;
    let mut removed = BTreeSet::new();
    for (node, edit) in nodes.iter().zip(edits) {
        if matches!(edit.to, PartTo::Arrange(ArrangePart::Remove)) {
            removed.insert(edit.name.clone());
            removed.extend(
                node.descendants_it()
                    .filter_map(|child| child.attr("data-name").map(|name| words(&name))),
            );
        }
        apply(node, &edit.to)?;
    }
    let mut done = finished(target.doc, Vec::new())?;
    let source = if separate { base } else { current };
    // A hand can remove a whole container of linked parts. Never put a
    // destination back after the owner explicitly cleared it.
    let mut missing = if edits
        .iter()
        .any(|edit| matches!(edit.to, PartTo::Arrange(ArrangePart::Remove)))
    {
        let original = page(&source.html)?;
        let (missing, _) = keep_links(
            &Named::new(&original, &source.parts),
            &Named::new(target.doc, &done.parts),
            &source.missing_links,
            false,
        );
        missing
    } else {
        source.missing_links.clone()
    };
    // Clearing a missing link changes the warning even when there was no attribute to remove.
    missing.retain(|name| {
        removed.contains(name)
            || !edits
                .iter()
                .any(|e| &e.name == name && matches!(e.to, PartTo::Go(_)))
    });
    if done.html == source.html && missing == source.missing_links {
        return Ok(None);
    }
    report_links(&mut done, missing);
    carry(source, &mut done);
    for edit in edits {
        if matches!(edit.to, PartTo::Arrange(ArrangePart::Remove)) {
            continue;
        }
        let name = if matches!(edit.to, PartTo::Arrange(ArrangePart::Copy)) {
            let name = format!("{}-copy", edit.name);
            if target.names.contains_key(&name)
                || done.twice.contains(&name)
                || done.removed.contains(&name)
            {
                return Err(invalid(
                    "The copy’s name is already in use. Give the part another name first.",
                ));
            }
            name
        } else {
            edit.name.clone()
        };
        let Some(part) = done
            .parts
            .iter_mut()
            .find(|part| part.name.as_ref() == Some(&name))
        else {
            if removed.contains(&name) {
                continue;
            }
            return Err(invalid(
                "The edited part couldn’t be found. Check its name.",
            ));
        };
        let fields = part.hand.get_or_insert_default();
        let key = field(&edit.to).to_owned();
        if !fields.contains(&key) {
            fields.push(key);
        }
    }
    done.removed.extend(removed);
    Ok(Some((done, separate)))
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;

    /// Whatever could run, load or lead somewhere is gone, and what a screen needs is still there.
    #[test]
    fn nothing_that_an_agent_wrote_can_run_or_reach_out() {
        for bad in [
            "<script>no()</script>",
            "<SCRIPT src=//no.example></SCRIPT>",
            "<svg><script>no()</script></svg>",
            "<svg><script href=\"data:text/javascript,no\"/></svg>",
            "<img src=x onerror=no()>",
            "<div ONCLICK='no()'>",
            "<a href=\"javascript:no()\">",
            "<a href=\" java\nscript:no()\">",
            "<a href=https://no.example>",
            "<svg><a xlink:href=\"https://no.example\"></a></svg>",
            "<svg><use href=\"https://no.example/a.svg#b\"/></svg>",
            "<svg><set attributeName=href to=\"https://no.example\"/></svg>",
            "<iframe src=https://no.example></iframe>",
            "<iframe srcdoc=\"<script>no()</script>\"></iframe>",
            "<object data=https://no.example></object>",
            "<embed src=https://no.example>",
            "<form action=https://no.example><button formaction=//no.example>",
            "<meta http-equiv=refresh content='0;url=https://no.example'>",
            "<base href=https://no.example/>",
            "<link rel=stylesheet href=https://no.example/a.css>",
            "<img srcset='https://no.example 2x'>",
            "<video poster=https://no.example></video>",
            "<body background=https://no.example>",
            "<template><script>no()</script></template>",
            "<noscript><p title=\"</noscript><script>no()</script>\"></noscript>",
            "<style>@import 'https://no.example';</style>",
            "<style>@\\69mport url(https://no.example);</style>",
            "<style>a{background:url(https://no.example)}</style>",
            "<style>a{background:URL( 'https://no.example' )}</style>",
            "<style>a{background:u\\72l(https://no.example)}</style>",
            "<style>a{background:\\000075 rl(//no.example)}</style>",
            "<style>a{background:image-set('https://no.example' 1x)}</style>",
            "<style>a{background:url(https://no.example</style>",
            "<p style=\"background:url(//no.example)\">",
            "<svg><rect fill=\"url(https://no.example#a)\"/></svg>",
            "<!-- https://no.example -->",
            "<style>a{content:\"url('data:image/png\";background:url(https://no.example);content:\"')\"}</style>",
            "<p style=\"background:\\75&#13;&#10;rl(https://no.example)\">",
            "<style>a{background:u\\rl(https://no.example)}</style>",
            "<style>@\\import \"https://no.example\";</style>",
            "<style>a{background::\\73rc(\"https://no.example\")}</style>",
            "<style>a{background:src(var(--a));--a:url(https://no.example)}</style>",
            "<style>a{background:url(data:image/png,https://no.example b)}</style>",
        ] {
            let page = read(&format!("<p>Here</p>{bad}"));
            let page = page.unwrap_or_else(|why| panic!("{bad}: {why}"));
            let html = page.html.to_ascii_lowercase();
            for never in ["//no.example", "<script", "<iframe", "javascript:"] {
                assert!(!html.contains(never), "{bad} became {html}");
            }
            for node in Document::from(&*page.html).root().descendants() {
                for attr in node.attrs() {
                    let name = attr.name.local.to_ascii_lowercase();
                    assert!(
                        !name.starts_with("on") && &*name != "src",
                        "{bad} became {html}"
                    );
                }
            }
            assert!(html.contains("here"), "{html}");
        }
        // This one is something else each time that it is read.
        let math = "<math><mtext><table><mglyph><style><!--</style><img title=\"--&gt;&lt;img src=1 onerror=no()&gt;\">";
        assert!(read(math).is_err());
        // And this one only shows itself when it is read for the third time.
        let late = "<p>Here</p><math><mtext><table><mglyph><style><table><malignmark><xmp><meta http-equiv=refresh content=\"0;url=https://no.example/\"></style>x";
        assert!(read(late).is_err());
        // One that was kept before that was looked at is refused once it is saved as a file.
        let kept = "<html><head></head><body><p>Here</p><math><mtext><mglyph><style></style></mglyph><malignmark><xmp><meta http-equiv=refresh content=\"0;url=https://no.example/\"></style>x</mglyph><table></table></mtext></math></body></html></xmp></malignmark><table></table></mtext></math></body></html>";
        assert!(may_be_saved(kept).is_err());
        // What stood on both sides of it doesn't become one word.
        assert_eq!(css::clean("u@import 'x';rl(y)").unwrap().0, "u rl(y)");
        // One picture in the brackets, and nothing beside it.
        for more in ["x", "url(https://a.example/b)", "'https://a.example/b'"] {
            let css = format!("a{{b:url('data:image/png;base64,AA' {more})}}");
            assert_eq!(css::clean(&css).unwrap().0, "a{b:none}", "{css}");
        }
        let fine = "<!DOCTYPE html><html class=\"a\"><head><style>:root{--a:#fff}p{background:url(\"data:image/png;base64,AA==\")}\
            /* a:b */ a::before{content:\"\\201C url(x)\"}@media (width>9px){a{color:red}}\
            </style></head><body><p style=\"color:var(--a)\">Hi</p><svg><use href=\"#a\"></use></svg></body></html>";
        let page = read(fine).unwrap();
        assert_eq!((page.html.as_str(), page.left_out.len()), (fine, 0));
        assert!(may_be_saved(fine).is_ok());
    }

    /// A small file can stand for a page that takes all of the memory.
    #[test]
    fn a_page_without_end_is_refused_at_once() {
        let began = std::time::Instant::now();
        let odd: String = (0..4_000).map(|n| format!("<b a={n}>")).collect();
        for bomb in [
            "<div>".repeat(400_000),
            "<div>".repeat(DEEP + 1),
            "<p>x".repeat(ELEMENTS + 1),
            // Each new paragraph would open all of these again.
            format!("<p>{odd}{}", "<p>x".repeat(4_000)),
            format!("<style>{}</style>", "a{".repeat(100_000)),
        ] {
            assert!(read(&bomb).is_err(), "{}", &bomb[..40]);
        }
        let fine = format!("{}<p>x</p>", "<i>x</i>".repeat(5_000));
        assert_eq!(read(&fine).unwrap().parts.len(), PARTS);
        let took = began.elapsed();
        assert!(took.as_secs() < 5, "it took {took:?}");
    }

    #[test]
    fn an_important_font_cannot_silently_override_an_edit() {
        for (property, value) in [
            ("font-size", "20px"),
            ("font-weight", "700"),
            ("font-family", "var(--font-text)"),
        ] {
            let to = PartTo::Style {
                property: property.into(),
                value: value.into(),
            };
            for important in ["!important", "! /**/ IMPORTANT"] {
                let html = format!("<p style='font:14px sans-serif {important}'>Hi</p>");
                assert!(changed(&html, "0", &to).is_err());
            }
            let html = format!("<p style='{property}:initial;font:14px serif'>Hi</p>");
            let saved = changed(&html, "0", &to).unwrap();
            assert!(
                saved
                    .html
                    .contains(&format!("font:14px serif;{property}:{value}"))
            );
        }
    }

    #[test]
    fn a_fallback_cannot_win_after_setting_or_resetting_a_color() {
        let repeated = "<p style='width:10px;COLOR:#fff !important;color:#000'>Hi</p>";
        for color in [Some("#abc"), None] {
            let saved =
                changed(repeated, "0", &PartTo::TextColor(color.map(String::from))).unwrap();
            let end = color.map_or_else(String::new, |c| format!(";color:{c}"));
            assert!(
                saved.html.contains(&format!("style=\"width:10px{end}\"")),
                "{}",
                saved.html
            );
        }
    }

    #[test]
    fn a_part_can_be_named_found_and_changed_alone() {
        let html = "<main><h1>Hi</h1><button data-name=keep style=\"background:url('data:image/png;base64,A;B');color:red\">\
            <svg></svg>Keep them</button><div><p>One</p><p>Two</p></div></main>";
        let page = read(html).unwrap();
        let keep = meant(&page.parts, "Keep").unwrap();
        assert_eq!((&*keep.path, &*keep.called()), ("0/1", "button \"keep\""));
        assert_eq!(meant(&page.parts, "two").unwrap().path, "0/2/1");
        let to = |to| changed(&page.html, "0/1", &to).unwrap().html;
        assert!(to(PartTo::Text("A <b>".into())).contains("<svg></svg>A &lt;b&gt;</button>"));
        let odd = changed(
            "<main><p style='color:red);width:20px'>Hi</p></main>",
            "0/0",
            &PartTo::TextColor(Some("#2c4a86".into())),
        )
        .unwrap();
        assert!(odd.html.contains("width:20px"), "{}", odd.html);
        let color = to(PartTo::TextColor(Some("var(--accent)".into())));
        assert!(
            color.contains("A;B') ;color:var(--accent)")
                || color.contains("A;B');color:var(--accent)"),
            "{color}"
        );
        assert!(
            changed(
                &page.html,
                "0/1",
                &PartTo::Background(Some("url(x)".into()))
            )
            .is_err()
        );
        assert!(changed(&page.html, "0/2", &PartTo::Text("x".into())).is_err());
        let hidden = to(PartTo::Hidden(true));
        assert!(read(&hidden).unwrap().parts.iter().any(|part| part.hidden));
        assert_eq!(
            changed(&hidden, "0/1", &PartTo::Hidden(false))
                .unwrap()
                .html,
            page.html
        );
        let flex = read("<p style=\"display:flex\">Hi</p><hr>").unwrap().html;
        assert_eq!(
            changed(&flex, "0", &PartTo::Hidden(false)).unwrap().html,
            flex
        );
        let hidden = changed(&flex, "0", &PartTo::Hidden(true)).unwrap().html;
        assert!(hidden.contains("display:none") && !hidden.contains("display:flex"));
        let shown = changed(&hidden, "0", &PartTo::Hidden(false)).unwrap().html;
        assert_eq!(shown, flex);
        let important = flex.replace("display:flex", "display:flex!IMPORTANT");
        let hidden = changed(&important, "0", &PartTo::Hidden(true))
            .unwrap()
            .html;
        assert_eq!(
            changed(&hidden, "0", &PartTo::Hidden(false)).unwrap().html,
            important
        );
        assert!(changed(&flex, "1", &PartTo::Text("x".into())).is_err());
        let new = with_part(
            &page.html,
            "0/1",
            "<button data-name=keep>No</button><script>x</script>",
        )
        .unwrap();
        assert!(
            new.html
                .contains("<h1>Hi</h1><button data-name=\"keep\">No</button><div>"),
            "{}",
            new.html
        );
        assert_eq!(new.left_out, ["1 script"]);
    }
}
