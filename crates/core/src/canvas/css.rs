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
            "The CSS nests more than 75 blocks inside one another. Use fewer levels.".into(),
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
