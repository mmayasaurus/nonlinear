//! The CSS of a screen, without anything that asks another address for something. It is taken apart as
//! a browser does it: a letter can stand there by its number, and a text can look like an address and
//! the other way round. What stays is copied as it was written.
use cssparser::{ParseError, Parser, Token};

use crate::CoreError;

/// Whether an address is in the file itself.
pub(super) fn is_inside(address: &str) -> bool {
    let address: String = address
        .chars()
        .filter(|c| !c.is_whitespace() && !c.is_control())
        .collect::<String>()
        .to_ascii_lowercase();
    [
        "#",
        "data:image/",
        "data:font/",
        "data:application/font",
        "data:application/x-font",
    ]
    .iter()
    .any(|start| address.starts_with(start))
}

#[derive(Default)]
struct Copy<'a> {
    details: Option<&'a mut Vec<String>>,
    css: String,
    /// How many addresses were left out.
    out: usize,
}

impl Copy<'_> {
    fn leave_out(&mut self, instead: &str, what: &str) {
        if let Some(list) = &mut self.details {
            list.push(what.to_owned());
        }
        self.css.push_str(instead);
        self.out += 1;
    }
}

/// The CSS as it is kept, and how many addresses were left out of it.
#[cfg(test)]
pub(super) fn clean(css: &str) -> Result<(String, usize), CoreError> {
    clean_reporting(css, None)
}

pub(super) fn clean_reporting(
    css: &str,
    details: Option<&mut Vec<String>>,
) -> Result<(String, usize), CoreError> {
    let mut copy = Copy {
        details,
        ..Copy::default()
    };
    match read(&mut Parser::new(css), &mut copy) {
        Ok(()) => Ok((copy.css, copy.out)),
        // The reader stops by itself there, before it runs out of room.
        Err(_) => Err(CoreError::Invalid(
            "The CSS exceeds 75 levels of nesting. Use fewer levels.".into(),
        )),
    }
}

fn read(input: &mut Parser, copy: &mut Copy<'_>) -> Result<(), ParseError<()>> {
    loop {
        let start = input.position();
        let Ok(token) = input.next_including_whitespace_and_comments() else {
            return Ok(());
        };
        let end = match token.clone() {
            Token::AtKeyword(name) if name.eq_ignore_ascii_case("import") => {
                while !matches!(input.next(), Ok(Token::Semicolon) | Err(_)) {}
                // A space, or what stands on both sides could become one word.
                copy.leave_out(" ", input.slice_from(start));
                continue;
            }
            Token::UnquotedUrl(address) if !is_inside(&address) => {
                copy.leave_out("none", input.slice_from(start));
                continue;
            }
            Token::BadUrl(_) => {
                copy.leave_out("none", input.slice_from(start));
                continue;
            }
            Token::Function(name)
                if ["url", "src", "image", "image-set", "-webkit-image-set"]
                    .iter()
                    .any(|one| name.eq_ignore_ascii_case(one)) =>
            {
                let is_one = input.parse_nested_block(|inside| {
                    Ok::<_, ParseError<()>>(
                        matches!(inside.next(), Ok(Token::QuotedString(text)) if is_inside(text)),
                    )
                });
                // The others can also get their address by a variable.
                if name.eq_ignore_ascii_case("url") && matches!(is_one, Ok(true)) {
                    copy.css.push_str(input.slice_from(start));
                } else {
                    copy.leave_out("none", input.slice_from(start));
                }
                continue;
            }
            Token::Function(_) | Token::ParenthesisBlock => ')',
            Token::SquareBracketBlock => ']',
            Token::CurlyBracketBlock => '}',
            _ => {
                copy.css.push_str(input.slice_from(start));
                continue;
            }
        };
        copy.css.push_str(input.slice_from(start));
        input.parse_nested_block(|inside| read(inside, copy))?;
        copy.css.push(end);
    }
}

/// Read the priority as CSS, including comments and escaped letters.
pub(super) fn important(value: &str) -> bool {
    let mut input = Parser::new(value);
    while let Ok(token) = input.next() {
        if matches!(token, Token::Delim('!'))
            && input.expect_ident_matching("important").is_ok()
            && input.expect_exhausted().is_ok()
        {
            return true;
        }
    }
    false
}

pub(super) struct Declaration {
    pub name: String,
    pub line: std::ops::Range<usize>,
    pub value: std::ops::Range<usize>,
}

/// An inline shorthand also writes its components. Border corners and
/// spacing are independent of the border itself.
pub(super) fn covers(property: &str, name: &str) -> bool {
    if property == name || property == "all" {
        return true;
    }
    match property {
        "background" => name.starts_with("background-") && name != "background-blend-mode",
        "padding" | "margin" => name
            .strip_prefix(property)
            .is_some_and(|s| s.starts_with('-')),
        "border" => {
            name.starts_with("border-")
                && !name.ends_with("-radius")
                && !matches!(name, "border-spacing" | "border-collapse")
        }
        "border-radius" => name.starts_with("border-") && name.ends_with("-radius"),
        "gap" => matches!(name, "row-gap" | "column-gap"),
        "font" => matches!(name, "font-weight" | "font-size" | "font-family"),
        _ => false,
    }
}

/// Only top-level semicolons separate declarations. A quoted string, comment
/// or image can contain its own. Preserve the order and every fallback.
pub(super) fn declarations(css: &str, property: &str) -> Vec<Declaration> {
    let mut input = Parser::new(css);
    let mut from = 0;
    let mut matches = Vec::new();
    loop {
        let done = match input.next_including_whitespace_and_comments() {
            Ok(Token::Semicolon) => false,
            Ok(_) => continue,
            Err(_) => true,
        };
        let end = input.position().byte_index();
        let line = &css[from..end - usize::from(!done)];
        let mut read = Parser::new(line);
        read.skip_whitespace();
        let start = from + read.position().byte_index();
        if let Ok(name) = read.expect_ident()
            && let name = name.to_ascii_lowercase()
            && (covers(property, &name) || covers(&name, property))
            && read.expect_colon().is_ok()
        {
            read.skip_whitespace();
            let first = from + read.position().byte_index();
            let to = first.max(from + line.trim_end().len());
            matches.push(Declaration {
                name,
                line: start..end,
                value: first..to,
            });
        }
        if done {
            return matches;
        }
        from = end;
    }
}

/// Read a style sheet as data. Keep repeated names in source order so the owner
/// can choose between them, even when the repeats are in the same file.
pub(super) fn variables(css: &str, out: &mut nonlinear_wire::StylesRead) -> Result<(), CoreError> {
    rules(&mut Parser::new(css), false, out).map_err(|_| {
        CoreError::Invalid("The CSS is nested too deeply. Choose a simpler style sheet.".into())
    })
}

fn skip_block(inside: &mut Parser) -> Result<(), ParseError<()>> {
    while inside.next().is_ok() {}
    Ok(())
}

fn rules(
    input: &mut Parser,
    dark: bool,
    out: &mut nonlinear_wire::StylesRead,
) -> Result<(), ParseError<()>> {
    loop {
        input.skip_whitespace();
        let start = input.position();
        let mut header = String::new();
        loop {
            let pos = input.position();
            let token = input.next_including_whitespace_and_comments().cloned();
            match token {
                Ok(Token::CurlyBracketBlock) => {
                    let selector = header.trim_end_matches(' ').to_ascii_lowercase();
                    // In a list such as ":root, :host" each has to say the same.
                    let mut modes = selector.split(',').map(|one| match one.trim_matches(' ') {
                        ":root" | ":host" | "html" | "body" | "@theme" => Some(dark),
                        ".dark" | "html.dark" | ":root.dark" | "body.dark" => Some(true),
                        ".light" | "html.light" | ":root.light" | "body.light" => Some(false),
                        other => theme(other),
                    });
                    let first = modes.next().flatten();
                    if let Some(night) = first.filter(|_| modes.all(|mode| mode == first)) {
                        input.parse_nested_block(|inside| properties(inside, night, out))?;
                    } else if selector == "@layer" || selector.starts_with("@layer ") {
                        input.parse_nested_block(|inside| rules(inside, dark, out))?;
                    } else if let Some(night) = scheme(&selector) {
                        input.parse_nested_block(|inside| rules(inside, night, out))?;
                    } else {
                        // Let the parser skip the whole unsupported rule, including nested blocks.
                        input.parse_nested_block(skip_block)?;
                        out.left_out.push(input.slice_from(start).trim().to_owned());
                    }
                    break;
                }
                Ok(Token::Semicolon) | Err(_) => {
                    let line = input.slice_from(start).trim();
                    if !line.is_empty() && line != ";" {
                        out.left_out.push(line.to_owned());
                    }
                    if token.is_err() {
                        return Ok(());
                    }
                    break;
                }
                // Whitespace between selector tokens means a descendant. A comment
                // alone doesn't, but it mustn't join two identifiers into one.
                Ok(Token::Comment(_)) => (),
                Ok(Token::WhiteSpace(_)) => header.push(' '),
                Ok(Token::Ident(_)) => {
                    if header.ends_with(|c: char| c.is_ascii_alphanumeric()) {
                        header.push(' ');
                    }
                    header.push_str(input.slice_from(pos));
                }
                Ok(Token::AtKeyword(name)) => {
                    header.push('@');
                    header.push_str(&name);
                }
                Ok(Token::SquareBracketBlock | Token::ParenthesisBlock) => {
                    input.parse_nested_block(skip_block)?;
                    header.push_str(input.slice_from(pos));
                }
                Ok(_) => header.push_str(input.slice_from(pos)),
            }
        }
    }
}

fn scheme(selector: &str) -> Option<bool> {
    let query = selector.strip_prefix("@media")?.trim_start_matches(' ');
    let mut read = Parser::new(query.strip_prefix('(')?.strip_suffix(')')?);
    read.expect_ident_matching("prefers-color-scheme").ok()?;
    read.expect_colon().ok()?;
    let dark = mode(read.expect_ident().ok()?)?;
    read.expect_exhausted().ok()?;
    Some(dark)
}

fn theme(selector: &str) -> Option<bool> {
    let (root, attr) = selector.split_once('[')?;
    if !matches!(root, "" | ":root" | "html" | "body") {
        return None;
    }
    let mut read = Parser::new(attr.strip_suffix(']')?);
    if !matches!(
        read.expect_ident().ok()?.as_ref(),
        "data-mode" | "data-theme" | "data-color-scheme"
    ) {
        return None;
    }
    read.expect_delim('=').ok()?;
    let dark = mode(read.expect_ident_or_string().ok()?)?;
    read.expect_exhausted().ok()?;
    Some(dark)
}

fn mode(value: &str) -> Option<bool> {
    match value {
        "dark" => Some(true),
        "light" => Some(false),
        _ => None,
    }
}

fn properties(
    input: &mut Parser,
    dark: bool,
    out: &mut nonlinear_wire::StylesRead,
) -> Result<(), ParseError<()>> {
    let mut start = input.position();
    loop {
        let end = match input.next_including_whitespace_and_comments() {
            Ok(Token::Semicolon) => false,
            Ok(_) => continue,
            Err(_) => true,
        };
        let line = input.slice_from(start);
        let mut read = Parser::new(line.strip_suffix(';').unwrap_or(line));
        if let Ok(name) = read.expect_ident_cloned()
            && read.expect_colon().is_ok()
        {
            read.skip_whitespace();
            let from = read.position();
            let mut value = String::new();
            let mut last = from;
            let mut safe = true;
            loop {
                let pos = read.position();
                match read.next_including_whitespace_and_comments() {
                    Ok(
                        Token::Function(_)
                        | Token::ParenthesisBlock
                        | Token::SquareBracketBlock
                        | Token::CurlyBracketBlock,
                    ) => {
                        read.parse_nested_block(skip_block)?;
                    }
                    Ok(Token::Comment(_)) => {
                        value.push_str(read.slice(last..pos));
                        value.push(' ');
                        last = read.position();
                    }
                    Ok(Token::Delim('!')) => {
                        safe = read.expect_ident_matching("important").is_ok()
                            && read.expect_exhausted().is_ok();
                        value.push_str(read.slice(last..pos));
                        break;
                    }
                    Ok(_) => (),
                    Err(_) => {
                        value.push_str(read.slice_from(last));
                        break;
                    }
                }
            }
            let value = value.trim();
            let mut removed = Vec::new();
            clean_reporting(value, Some(&mut removed)).map_err(|_| ParseError::<()>::custom(()))?;
            if !removed.is_empty() {
                out.left_out
                    .extend(removed.into_iter().map(|item| format!("{name}: {item}")));
            } else if safe && !value.is_empty() {
                out.values.push((name.to_string(), value.into(), dark));
            } else {
                out.left_out.push(line.trim().to_owned());
            }
        } else if !Parser::new(line.strip_suffix(';').unwrap_or(line)).is_exhausted() {
            out.left_out.push(line.trim().to_owned());
        }
        if end {
            return Ok(());
        }
        start = input.position();
    }
}

/// A shadow is put directly into a style sheet and into exported HTML. Only
/// lengths and colors can occur here, never strings, escapes or substitutions.
pub(super) fn shadow(value: &str) -> bool {
    if value == "none" {
        return true;
    }
    if value.matches('(').count() != value.matches(')').count()
        || !value.chars().all(|c| {
            c.is_ascii_alphanumeric()
                || matches!(
                    c,
                    ' ' | '\t' | '.' | ',' | '-' | '+' | '#' | '(' | ')' | '%' | '/'
                )
        })
    {
        return false;
    }
    let mut input = Parser::new(value);
    let mut lengths = 0;
    let mut color = false;
    let mut inset = false;
    loop {
        match input.next().cloned() {
            Ok(Token::Number { value: 0., .. }) => lengths += 1,
            Ok(Token::Dimension { value, unit, .. })
                if value.is_finite()
                    && (lengths != 2 || value >= 0.)
                    && matches!(&*unit, "px" | "rem" | "em") =>
            {
                lengths += 1
            }
            Ok(Token::Ident(word)) if !inset && word.eq_ignore_ascii_case("inset") => inset = true,
            Ok(Token::Ident(word))
                if !color
                    && (cssparser::color::parse_named_color(&word).is_ok()
                        || word.eq_ignore_ascii_case("transparent")
                        || word.eq_ignore_ascii_case("currentcolor")) =>
            {
                color = true
            }
            Ok(Token::Hash(hex) | Token::IDHash(hex))
                if !color && super::html::is_a_color(&format!("#{hex}")) =>
            {
                color = true
            }
            Ok(Token::Function(name))
                if !color
                    && matches!(
                        name.to_ascii_lowercase().as_str(),
                        "rgb" | "rgba" | "hsl" | "hsla"
                    ) =>
            {
                let valid = input.parse_nested_block(|inside| {
                    let mut count = 0;
                    while let Ok(token) = inside.next() {
                        match token {
                            Token::Number { .. } | Token::Percentage { .. } => count += 1,
                            Token::Comma | Token::Delim('/') => (),
                            _ => return Ok::<_, ParseError<()>>(false),
                        }
                    }
                    Ok((3..=4).contains(&count))
                });
                if !matches!(valid, Ok(true)) {
                    return false;
                }
                color = true;
            }
            Ok(Token::Comma) if (2..=4).contains(&lengths) => {
                lengths = 0;
                inset = false;
                color = false;
            }
            Err(_) => return (2..=4).contains(&lengths),
            _ => return false,
        }
    }
}
