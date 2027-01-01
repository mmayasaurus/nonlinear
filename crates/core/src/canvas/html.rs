//! The HTML of a screen. An agent wrote it, so nothing in it may run, ask another address for
//! something or lead anywhere. The frame that shows it allows none of that either: this is the
//! first of the locks, and the only place where anything is taken out: the window shows what is
//! kept here as it is.
//!
//! A real parser reads it, as a browser would. What it can't mean to a browser isn't kept.
use std::collections::BTreeMap;

use dom_query::{Document, NodeRef};
use nonlinear_wire::{PartTo, ScreenPart, counted, name_key};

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

/// Leaves in a document only what a screen may have.
fn clean(doc: &Document) -> Result<Left, CoreError> {
    let mut out: BTreeMap<&str, usize> = BTreeMap::new();
    let (mut elsewhere, mut is_any) = (0, false);
    for node in doc.root().descendants() {
        if node.is_comment() {
            node.remove_from_parent();
            is_any = true;
            continue;
        }
        let Some(tag) = node.node_name() else {
            continue;
        };
        let tag = tag.to_ascii_lowercase();
        if let Some((_, called)) = NEVER.iter().find(|(never, _)| *never == tag) {
            if !called.is_empty() {
                *out.entry(called).or_default() += 1;
            }
            node.remove_from_parent();
            is_any = true;
            continue;
        }
        if tag == "style" {
            let (fine, left) = css::clean(&node.text())?;
            if left > 0 {
                elsewhere += left;
                node.set_text(fine);
            }
        }
        for attr in node.attrs() {
            let name = attr.name.local.to_ascii_lowercase();
            if name.starts_with("on") || LEADS.contains(&&*name) {
                node.remove_attr(&attr.name.local);
                is_any = true;
            } else if LOADS.contains(&&*name) {
                if !is_inside(&attr.value) {
                    // A link that leads nowhere still looks like one to the reader of the parts.
                    elsewhere += usize::from(tag != "a");
                    node.remove_attr(&attr.name.local);
                    is_any = true;
                }
            } else if STYLES.contains(&&*name) {
                let (fine, left) = css::clean(&attr.value)?;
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
    Ok(Left { out, is_any })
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
    pub html: String,
    pub parts: Vec<ScreenPart>,
    pub left_out: Vec<String>,
    /// Names that several parts have.
    pub twice: Vec<String>,
}

fn invalid(message: &str) -> CoreError {
    CoreError::Invalid(message.into())
}

pub(super) fn read(html: &str) -> Result<Page, CoreError> {
    if html.trim().is_empty() {
        return Err(invalid(
            "The file is empty. Add the screen’s HTML and try again.",
        ));
    }
    finished(&page(html)?, Vec::new())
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

/// A kept screen for a file that a browser opens, without the locks of our own frame. Screens from
/// before were looked at only twice.
pub(super) fn to_save(html: &str) -> Result<String, CoreError> {
    let settled = settled(html.into());
    settled.map(|(html, _)| html).map_err(|_| {
        invalid(
            "This screen can’t be saved as HTML because a browser might read its code differently. \
             Save it as PNG or SVG instead.",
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
        html,
        parts,
        left_out,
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
    if role == "box" && name.is_none() && id.is_none() {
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

fn parts_of(doc: &Document) -> Vec<ScreenPart> {
    let mut parts = Vec::new();
    let Some(body) = doc.body() else {
        return parts;
    };
    // As they are read: a part comes before what is in it.
    let mut stack = vec![(body, String::new())];
    while let Some((node, path)) = stack.pop() {
        if !path.is_empty() {
            parts.extend(part_of(&node, &path));
            if parts.len() >= PARTS {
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
fn style(node: &NodeRef, property: &str, value: Option<&str>) -> Option<String> {
    let now = node.attr("style").unwrap_or_default();
    // A picture in it has a semicolon of its own, in brackets or quotes.
    let (mut lines, mut line, mut deep, mut quote) = (vec![], String::new(), 0_i32, None);
    for c in now.chars() {
        match (c, quote) {
            (';', None) if deep == 0 => {
                lines.push(std::mem::take(&mut line));
                continue;
            }
            ('"' | '\'', None) => quote = Some(c),
            (c, Some(q)) if c == q => quote = None,
            ('(', None) => deep += 1,
            (')', None) if deep > 0 => deep -= 1,
            _ => (),
        }
        line.push(c);
    }
    lines.push(line);
    let is_it = |line: &String| {
        line.split_once(':')
            .is_some_and(|(name, _)| name.trim().eq_ignore_ascii_case(property))
    };
    let was = lines
        .iter()
        .rfind(|line| is_it(line))
        .and_then(|line| line.split_once(':'))
        .map(|(_, value)| value.trim().to_owned());
    let mut lines: Vec<String> = lines
        .into_iter()
        .filter(|line| !line.trim().is_empty() && !is_it(line))
        .map(|line| line.trim().to_owned())
        .collect();
    if let Some(value) = value {
        lines.push(format!("{property}:{value}"));
    }
    if lines.is_empty() {
        node.remove_attr("style");
    } else {
        node.set_attr("style", &lines.join(";"));
    }
    was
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

/// A small change by hand.
pub(super) fn changed(html: &str, path: &str, to: &PartTo) -> Result<Page, CoreError> {
    let doc = page(html)?;
    let node = at(&doc, path)?;
    let color = |color: &Option<String>| match color.as_deref() {
        Some(color) if !is_a_color(color) => Err(invalid(
            "Choose a color from the look, or write one like #2c4a86.",
        )),
        color => Ok(color.map(str::to_owned)),
    };
    match to {
        PartTo::Text(text) => {
            // An icon in a button stays. Its words are the one text in there.
            let all: Vec<_> = node
                .descendants()
                .into_iter()
                .filter(|one| one.is_text() && !one.text().trim().is_empty())
                .collect();
            match &*all {
                [one] => one.set_text(&**text),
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
                        "This part contains several text nodes. Select the text to edit.",
                    ));
                }
            }
        }
        PartTo::TextColor(to) => {
            style(&node, "color", color(to)?.as_deref());
        }
        PartTo::Background(to) => {
            style(&node, "background", color(to)?.as_deref());
        }
        PartTo::Hidden(true) if node.has_attr("data-hidden") => (),
        PartTo::Hidden(true) => {
            // How it was laid out stands there until it shows again.
            let was = style(&node, "display", Some("none !important"));
            node.set_attr("data-hidden", &was.unwrap_or_default());
        }
        PartTo::Hidden(false) => {
            let was = node.attr("data-hidden").unwrap_or_default();
            node.remove_attr("data-hidden");
            style(
                &node,
                "display",
                Some(&*was).filter(|was| !was.trim().is_empty()),
            );
        }
    }
    finished(&doc, Vec::new())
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
        assert!(to_save(kept).is_err());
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
        assert_eq!(to_save(fine).unwrap(), fine);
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
        let hidden = changed(&flex, "0", &PartTo::Hidden(true)).unwrap().html;
        assert!(hidden.contains("display:none") && !hidden.contains("display:flex"));
        let shown = changed(&hidden, "0", &PartTo::Hidden(false)).unwrap().html;
        assert_eq!(shown, flex);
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
