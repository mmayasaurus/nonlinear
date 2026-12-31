//! The HTML of a screen. An agent wrote it, so nothing in it may run, ask another address for
//! something or lead anywhere. The frame that shows it allows none of that either: this is the
//! first of the locks, and `web/src/screens/canvas/clean.ts` does the same once more.
//!
//! A real parser reads it, as a browser would. What it can't mean to a browser isn't kept.
use std::borrow::Cow;
use std::collections::BTreeMap;
use std::sync::LazyLock;

use dom_query::{Document, NodeRef};
use nonlinear_wire::{PartTo, ScreenPart, counted, name_key};
use regex::{Captures, Regex};

use crate::CoreError;
use crate::search::cut;

/// More parts than this nobody points at, and each is a line in a list.
const PARTS: usize = 400;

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

/// A word in CSS, however it is written: every letter can also stand there by its number.
fn word(word: &str) -> String {
    let letter = |c: char| {
        let (small, big) = (c as u32, c.to_ascii_uppercase() as u32);
        format!(r"(?:\\?{c}|\\0{{0,4}}(?:{small:x}|{big:x})\s?)")
    };
    word.chars().map(letter).collect()
}

static IMPORT: LazyLock<Regex> = LazyLock::new(|| made(&format!("@{}[^;]*;?", word("import"))));
static URL: LazyLock<Regex> = LazyLock::new(|| {
    made(&format!(
        r#"{}\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)?"#,
        word("url")
    ))
});
/// These take an address as a plain text.
static OTHERS: LazyLock<Regex> = LazyLock::new(|| {
    made(&format!(
        r"(?:{}|\b{})\((?:[^()]|\([^()]*\))*\)?",
        word("image-set"),
        word("src")
    ))
});

/// Each of these is written above, and a test runs them all.
fn made(pattern: &str) -> Regex {
    #[allow(clippy::unwrap_used)]
    Regex::new(&format!("(?is){pattern}")).unwrap()
}

/// Whether an address is in the file itself.
fn is_inside(address: &str) -> bool {
    let address: String = address
        .chars()
        .filter(|c| !c.is_whitespace() && !c.is_control())
        .collect::<String>()
        .to_ascii_lowercase();
    address.starts_with('#')
        || address.starts_with("data:image/")
        || address.starts_with("data:font/")
        || address.starts_with("data:application/font")
        || address.starts_with("data:application/x-font")
}

fn clean_css<'a>(css: &'a str, elsewhere: &mut usize) -> Cow<'a, str> {
    let mut count = 0;
    let css = IMPORT.replace_all(css, |_: &Captures| {
        count += 1;
        ""
    });
    let css = URL
        .replace_all(&css, |found: &Captures| {
            let address = (1..=3)
                .find_map(|n| found.get(n))
                .map_or("", |one| one.as_str());
            if is_inside(address) {
                found[0].to_owned()
            } else {
                count += 1;
                "none".to_owned()
            }
        })
        .into_owned();
    let css = OTHERS.replace_all(&css, |_: &Captures| {
        count += 1;
        "none"
    });
    *elsewhere += count;
    Cow::Owned(css.into_owned())
}

/// The document as it is kept, and in words what was left out.
fn clean(doc: &Document) -> Vec<String> {
    let mut out: BTreeMap<&str, usize> = BTreeMap::new();
    let mut elsewhere = 0;
    for node in doc.root().descendants() {
        if node.is_comment() {
            node.remove_from_parent();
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
            continue;
        }
        if tag == "style" {
            let css = node.text();
            let fine = clean_css(&css, &mut elsewhere);
            if *fine != *css {
                node.set_text(&*fine);
            }
        }
        for attr in node.attrs() {
            let name = attr.name.local.to_ascii_lowercase();
            if name.starts_with("on") || LEADS.contains(&&*name) {
                node.remove_attr(&attr.name.local);
            } else if LOADS.contains(&&*name) {
                if !is_inside(&attr.value) {
                    // A link that leads nowhere still looks like one to the reader of the parts.
                    elsewhere += usize::from(tag != "a");
                    node.remove_attr(&attr.name.local);
                }
            } else if STYLES.contains(&&*name) {
                let fine = clean_css(&attr.value, &mut elsewhere);
                if *fine != *attr.value {
                    node.set_attr(&attr.name.local, &fine);
                }
            }
        }
    }
    if elsewhere > 0 {
        *out.entry("address outside of the file").or_default() += elsewhere;
    }
    out.into_iter()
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
        .collect()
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
        return Err(invalid("The file is empty. Give the HTML of a screen."));
    }
    finished(&Document::from(html), Vec::new())
}

fn finished(doc: &Document, mut left_out: Vec<String>) -> Result<Page, CoreError> {
    // What a browser reads can differ from what was taken apart here, so what is kept is read
    // once more. The second time there must be nothing left to take out.
    left_out.extend(clean(doc));
    let html = doc
        .try_html()
        .ok_or_else(|| invalid("This HTML can’t be read. Check that it is one whole page."))?;
    let again = Document::from(html.clone());
    if !clean(&again).is_empty() {
        return Err(invalid(
            "This HTML isn’t put together right, so it can’t be made safe to show. Close every tag \
             and leave out scripts.",
        ));
    }
    let html = again.html().to_string();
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
                words(&node.text())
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
                "Several parts of this screen are called that. Give each a data-name of its own.",
            ));
        }
    }
    let names: Vec<_> = parts
        .iter()
        .filter_map(|part| part.name.as_deref())
        .take(20)
        .collect();
    Err(CoreError::Invalid(format!(
        "This screen has no part like that. Its named parts\n{}",
        nonlinear_wire::quoted(
            "",
            &if names.is_empty() {
                "none".to_owned()
            } else {
                names.join(", ")
            }
        )
    )))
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
    let doc = Document::from(html);
    Ok(at(&doc, path)?.html().to_string())
}

/// The screen with another piece of HTML in the place of one part.
pub(super) fn with_part(html: &str, path: &str, new: &str) -> Result<Page, CoreError> {
    let doc = Document::from(html);
    let fresh = Document::fragment(new);
    let left_out = clean(&fresh);
    let inside = fresh.html_root().inner_html();
    if inside.trim().is_empty() {
        return Err(invalid(
            "The file is empty. Give the HTML of that part, or hide it instead.",
        ));
    }
    at(&doc, path)?.replace_with_html(inside);
    finished(&doc, left_out)
}

/// Sets one line of an element's own CSS, or takes it out.
fn style(node: &NodeRef, property: &str, value: Option<&str>) {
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
            (')', None) => deep -= 1,
            _ => (),
        }
        line.push(c);
    }
    lines.push(line);
    let is_it = |line: &String| {
        line.split_once(':')
            .is_some_and(|(name, _)| name.trim().eq_ignore_ascii_case(property))
    };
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
    let doc = Document::from(html);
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
                [] if node.element_children().is_empty() => node.set_text(&**text),
                _ => {
                    return Err(invalid(
                        "This part has more than one text in it. Choose the text itself.",
                    ));
                }
            }
        }
        PartTo::TextColor(to) => style(&node, "color", color(to)?.as_deref()),
        PartTo::Background(to) => style(&node, "background", color(to)?.as_deref()),
        PartTo::Hidden(true) => {
            node.set_attr("data-hidden", "");
            style(&node, "display", Some("none !important"));
        }
        PartTo::Hidden(false) => {
            node.remove_attr("data-hidden");
            style(&node, "display", None);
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
            "<math><mtext><table><mglyph><style><!--</style><img title=\"--&gt;&lt;img src=1 onerror=no()&gt;\">",
        ] {
            let page = read(&format!("<p>Here</p>{bad}")).unwrap();
            let html = page.html.to_ascii_lowercase();
            for never in [
                "//no.example",
                "<script",
                "onclick=",
                "<iframe",
                "javascript:",
            ] {
                assert!(!html.contains(never), "{bad} became {html}");
            }
            assert!(
                !html.contains("<img src=1") && html.contains("here"),
                "{html}"
            );
        }
        let fine = "<!DOCTYPE html><html class=\"a\"><head><style>:root{--a:#fff}p{background:url(\"data:image/png;base64,AA==\")}\
            </style></head><body><p style=\"color:var(--a)\">Hi</p><svg><use href=\"#a\"></use></svg></body></html>";
        let page = read(fine).unwrap();
        assert_eq!((page.html.as_str(), page.left_out.len()), (fine, 0));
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
