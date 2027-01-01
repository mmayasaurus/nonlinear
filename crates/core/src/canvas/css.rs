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
struct Copy {
    css: String,
    /// How many addresses were left out.
    out: usize,
}

impl Copy {
    fn leave_out(&mut self, instead: &str) {
        self.css.push_str(instead);
        self.out += 1;
    }
}

/// The CSS as it is kept, and how many addresses were left out of it.
pub(super) fn clean(css: &str) -> Result<(String, usize), CoreError> {
    let mut copy = Copy::default();
    match read(&mut Parser::new(css), &mut copy) {
        Ok(()) => Ok((copy.css, copy.out)),
        // The reader stops by itself there, before it runs out of room.
        Err(_) => Err(CoreError::Invalid(
            "The CSS exceeds 75 levels of nesting. Use fewer levels.".into(),
        )),
    }
}

fn read(input: &mut Parser, copy: &mut Copy) -> Result<(), ParseError<()>> {
    loop {
        let start = input.position();
        let Ok(token) = input.next_including_whitespace_and_comments() else {
            return Ok(());
        };
        let end = match token.clone() {
            Token::AtKeyword(name) if name.eq_ignore_ascii_case("import") => {
                while !matches!(input.next(), Ok(Token::Semicolon) | Err(_)) {}
                // A space, or what stands on both sides could become one word.
                copy.leave_out(" ");
                continue;
            }
            Token::UnquotedUrl(address) if !is_inside(&address) => {
                copy.leave_out("none");
                continue;
            }
            Token::BadUrl(_) => {
                copy.leave_out("none");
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
                    copy.leave_out("none");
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

/// The byte ranges of a declaration and its value. Only top-level semicolons
/// separate declarations. A quoted string, comment or image can contain its own.
pub(super) fn declaration(
    css: &str,
    property: &str,
) -> Option<(std::ops::Range<usize>, std::ops::Range<usize>)> {
    let mut input = Parser::new(css);
    let mut from = 0;
    let mut last = None;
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
        if read.expect_ident_matching(property).is_ok() && read.expect_colon().is_ok() {
            read.skip_whitespace();
            let first = from + read.position().byte_index();
            let to = first.max(from + line.trim_end().len());
            last = Some((start..end, first..to));
        }
        if done {
            return last;
        }
        from = end;
    }
}
