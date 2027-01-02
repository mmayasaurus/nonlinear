//! What of a description counts as said by whoever wrote it: all of it but comments, what is
//! folded away, quotes, code, footnotes, the definitions of links, and where links go with their
//! titles. GitHub's page doesn't show those, or shows them as somebody else's words, such as the
//! notes of a package.
//!
//! This is no reader of Markdown, and it doesn't always know whether a sign means what it looks
//! like: a tag can stand in code, and code in a comment. So it goes by one rule. What begins
//! something hidden counts wherever it stands, unless that is surely code. What ends it counts
//! only where it surely does. If even that can't be told, the rest doesn't count.
//!
//! The words come out one line on a line. The rules are those of CommonMark
//! (<https://spec.commonmark.org/0.31.2/>), and GitHub's own on top of them
//! (<https://github.github.com/gfm/>).

/// The tags around what is folded away, somebody else's, or code.
const HIDING: [&str; 6] = ["details", "blockquote", "pre", "code", "samp", "tt"];
/// Those that are HTML up to the next empty line, if a line begins with one.
const BLOCKS: [&str; 5] = ["details", "summary", "blockquote", "div", "p"];
/// And those that go on until their own end.
const LONG: [&str; 4] = ["pre", "script", "style", "textarea"];
/// Those that can stand in the middle of a word. Any other begins or ends something of its own,
/// is something to look at, or isn't known. So what stands before it and behind it is no
/// sentence.
const IN_WORDS: [&str; 25] = [
    "a", "abbr", "b", "bdi", "bdo", "cite", "data", "del", "dfn", "em", "font", "i", "ins", "kbd",
    "mark", "q", "s", "small", "span", "strike", "strong", "sub", "sup", "u", "var",
];
/// Stands for code that was taken out, so that the words around it are no sentence.
const GAP: &str = "\u{fffd}";
const COMMENT: &str = "<!--";

/// A Markdown link whose label ends in "Preview". The window still has to
/// decide whether its destination is an address that a browser may open.
pub fn preview_links(body: &str) -> Vec<String> {
    use comrak::{Arena, Options, nodes::NodeValue, parse_document};

    let arena = Arena::new();
    let mut options = Options::default();
    options.extension.table = true;
    let page = parse_document(&arena, body, &options);
    let mut links = Vec::new();
    for node in page.descendants() {
        let data = node.data();
        let NodeValue::Link(link) = &data.value else {
            continue;
        };
        let mut label = String::new();
        for part in node.descendants() {
            match &part.data().value {
                NodeValue::Text(text) => label.push_str(text),
                NodeValue::Code(code) => label.push_str(&code.literal),
                _ => {}
            }
        }
        if label.trim_end().ends_with("Preview") {
            links.push(link.url.clone());
        }
    }
    links
}

pub(crate) fn in_sight(body: &str) -> String {
    let body = body.replace("\r\n", "\n").replace('\r', "\n");
    let mut reader = Reader {
        text: &body,
        at: 0,
        shown: String::new(),
        folded: Vec::new(),
        picture: 0,
        html: Html::No,
        long: false,
        in_html: false,
        lost: Lost::No,
        quoted_html: false,
        ticks: false,
        far: false,
        code: false,
        footnote: false,
        list: false,
        after_blank: true,
    };
    while reader.at < body.len() && reader.line().is_some() {}
    reader.shown
}

/// Whether the lines up to the next empty one are HTML. There a sign of code is just a sign.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Html {
    No,
    Maybe,
    Surely,
}

/// What the lines up to the next empty one belong to, if they don't count.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Lost {
    No,
    Quote,
    /// With where it begins.
    Definition(usize),
}

struct Reader<'a> {
    text: &'a str,
    at: usize,
    shown: String,
    /// The tags that are open and hide what is in them, with where each stands.
    folded: Vec<(&'static str, usize)>,
    /// So many brackets are open since the one that begins what a picture is called.
    picture: usize,
    html: Html,
    /// The HTML goes on over empty lines.
    long: bool,
    /// The last comment at the beginning of a line stands in HTML that was there before.
    in_html: bool,
    lost: Lost,
    /// A line of the quote begins with a tag, so there can be HTML in it.
    quoted_html: bool,
    /// A sign of code has no other half on its line. So from there up to the next empty line
    /// nobody can tell what is code.
    ticks: bool,
    /// So many spaces stand before the line that it can be code.
    far: bool,
    /// And it is, as far as anybody can tell.
    code: bool,
    footnote: bool,
    /// The last line without spaces before it was a part of a list.
    list: bool,
    after_blank: bool,
}

/// Nothing if the rest doesn't count.
type Goes = Option<()>;

impl<'a> Reader<'a> {
    fn rest(&self) -> &'a str {
        &self.text[self.at..]
    }

    /// Reads one line, or as many as something on it goes on for.
    fn line(&mut self) -> Goes {
        let line = first_line(self.rest());
        if is_blank(line) {
            self.at = (self.at + line.len() + 1).min(self.text.len());
            (self.lost, self.ticks, self.after_blank) = (Lost::No, false, true);
            (self.quoted_html, self.picture) = (false, 0);
            if !self.long {
                self.html = Html::No;
            }
            return Some(());
        }
        let after_blank = std::mem::take(&mut self.after_blank);
        let words = behind_markers(line);
        let before = line.len() - words.len();
        let unmarked = line.trim_start_matches(SPACES);
        let spaces = width(&line[..line.len() - unmarked.len()]);
        self.footnote &= !(after_blank && spaces < 4);
        self.far = spaces >= 4 || line[..before].contains("     ") || line[..before].contains('\t');
        self.code = self.far && !self.list && (after_blank || self.code);
        if spaces == 0 && (before > 0 || after_blank) {
            self.list = before > 0;
        }
        if self.html != Html::Surely && is_fence(words) {
            return self.block_of_code(line, words, before);
        }
        let begins = self.at;
        self.at += before;
        self.begins(words, before);
        self.scan()?;
        if self.long && has_an_end(&self.text[begins..self.at]) {
            (self.long, self.html) = (false, Html::Maybe);
        }
        self.shown.push('\n');
        Some(())
    }

    /// What the beginning of a line says about it and the next ones.
    fn begins(&mut self, words: &str, before: usize) {
        if let Some(name) = tag_name(words) {
            let is_long = is_in(name, &LONG) && !words.starts_with("</");
            // In other HTML it is one more tag, and ends with that.
            let was_long = self.long;
            self.long |= is_long && self.html != Html::Surely;
            if is_long || is_in(name, &BLOCKS) {
                self.ends_what_is_above();
                if before == 0 && !was_long && !(is_long && self.html == Html::Maybe) {
                    self.html = Html::Surely;
                }
            }
            self.maybe_html();
        } else if words.starts_with("<!") || words.starts_with("<?") {
            if words.starts_with(COMMENT) {
                self.ends_what_is_above();
                self.in_html = self.html != Html::No;
            }
            self.maybe_html();
        } else if self.html == Html::Surely {
            // A sign there is just a sign.
        } else if words.starts_with('>') {
            self.lost = Lost::Quote;
            self.quoted_html |= behind_all(words).starts_with('<');
        } else if is_definition(self.rest()) {
            if self.lost != Lost::Quote {
                self.lost = Lost::Definition(self.at);
            }
            self.footnote |= words.starts_with("[^");
        } else if let Lost::Definition(begins) = self.lost {
            let above = &self.text[begins..self.at];
            if !goes_on(above, words) {
                self.lost = Lost::No;
            }
        }
    }

    /// Some lines belong to no quote, whatever stands above them.
    fn ends_what_is_above(&mut self) {
        if !self.far {
            self.lost = Lost::No;
        }
    }

    fn maybe_html(&mut self) {
        if self.html == Html::No {
            self.html = Html::Maybe;
        }
    }

    fn say(&mut self, words: &str) {
        let shows = self.lost == Lost::No && !self.footnote && !self.code;
        if shows && self.folded.is_empty() && self.picture == 0 {
            self.shown.push_str(words);
        }
    }

    /// Reads up to the end of a line.
    fn scan(&mut self) -> Goes {
        while let Some(next) = self.rest().chars().next() {
            match next {
                '\n' => {
                    self.at += 1;
                    return Some(());
                }
                '`' if self.html != Html::Surely => self.code_in_a_line()?,
                '\\' => {
                    let behind = self.rest()[1..].chars().next();
                    // Whatever this does to a sign of code: it is safer not to know.
                    self.ticks |= behind == Some('`');
                    // Before anything but a sign it stands there itself, between the letters.
                    if behind.is_some_and(|next| !next.is_ascii_punctuation() && next != '\n') {
                        self.say("\\");
                    }
                    self.at += 1;
                }
                '<' => self.sign()?,
                '[' => {
                    if self.is_behind_a_stroke() {
                        self.say("[");
                    } else if self.picture > 0 || self.text[..self.at].ends_with('!') {
                        // The page shows the picture instead of what it is called.
                        self.say(GAP);
                        self.picture += 1;
                    } else {
                        self.say("[");
                    }
                    self.at += 1;
                }
                ']' => {
                    if !self.is_behind_a_stroke() {
                        self.picture = self.picture.saturating_sub(1);
                    }
                    self.behind_the_words()?;
                }
                _ => {
                    let rest = self.rest();
                    let end = rest[next.len_utf8()..].find(['\n', '`', '\\', '<', '[', ']']);
                    let end = end.map_or(rest.len(), |end| end + next.len_utf8());
                    self.say(&rest[..end]);
                    self.at += end;
                }
            }
        }
        Some(())
    }

    /// Whether a backslash makes just a sign of what comes next. Two of them are one of their own.
    fn is_behind_a_stroke(&self) -> bool {
        let before = &self.text[..self.at];
        (before.len() - before.trim_end_matches('\\').len()) % 2 == 1
    }

    /// Goes behind a block of code.
    fn block_of_code(&mut self, line: &str, words: &str, before: usize) -> Goes {
        let sign = words.chars().next().unwrap_or_default();
        let behind = words.trim_start_matches(sign);
        let fence = &words[..words.len() - behind.len()];
        let is_one = sign != '`' || !behind.contains('`');
        // One in a list ends with the list too, and then the next fence isn't its end.
        let surely = is_one && before == 0 && self.html == Html::No;
        let rest = self.rest();
        let mut end = line.len() + 1;
        while let Some(next) = rest.get(end..).filter(|rest| !rest.is_empty()) {
            let next = first_line(next);
            end += next.len() + 1;
            if ends(next, fence) {
                break;
            }
        }
        let end = end.min(rest.len());
        if !surely && has_signs(&rest[..end]) {
            return None;
        }
        self.at += end;
        (self.lost, self.ticks) = (Lost::No, false);
        Some(())
    }

    fn code_in_a_line(&mut self) -> Goes {
        let rest = self.rest();
        let long = rest.len() - rest.trim_start_matches('`').len();
        let half = match self.ticks {
            true => None,
            false => other_half(&first_line(rest)[long..], long),
        };
        let Some(code) = half else {
            // It stands there itself, so it doesn't join what is around it.
            self.ticks = true;
            self.say(&rest[..long]);
            self.at += long;
            return Some(());
        };
        self.at += long + code.len() + long;
        // Somebody writes a name or an ID like that, and means it.
        match code.contains(char::is_whitespace) {
            true => self.say(GAP),
            false => self.say(code),
        }
        match self.html == Html::No && !self.quoted_html {
            true => Some(()),
            false => self.opens(code),
        }
    }

    /// The words of a link or a picture end here. Where it goes isn't shown, and neither are its
    /// title and the name that it has elsewhere.
    fn behind_the_words(&mut self) -> Goes {
        self.say("]");
        self.at += 1;
        let rest = self.rest();
        let line = first_line(rest);
        let link = end_of_link(rest);
        let end = match rest.chars().next() {
            // Without an end this is no link. But whoever wrote it may have meant one, such as
            // with a space in the name of a file. Then it ends with the bracket.
            Some('(') => link.or_else(|| Some(line.find(')')? + 1))?,
            Some('[') => match line.find(']') {
                Some(end) => end,
                None => return Some(()),
            },
            _ => return Some(()),
        };
        let piece = &rest[..end];
        // The one around an address isn't a tag.
        let inner = piece[1..].trim_start_matches([' ', '\t', '\n']);
        let inner = inner.strip_prefix('<').filter(|_| link.is_some());
        // Code and tags go before links, a line can begin something of its own, and what is no
        // link can have one in it. Then nobody can tell whether this is its end.
        let has_another = link.is_none() && piece.contains("](");
        let is_unsure = has_another || inner.unwrap_or(piece).contains(['`', '<']);
        let mut next = piece.match_indices('\n');
        if is_unsure || next.any(|(at, _)| !goes_on_plainly(first_line(&rest[at + 1..]))) {
            return None;
        }
        self.at += end;
        self.opens(piece)
    }

    /// A tag, a comment, or just a sign.
    fn sign(&mut self) -> Goes {
        let rest = self.rest();
        if let Some(behind) = rest.strip_prefix(COMMENT) {
            return self.comment(behind);
        }
        if let Some(name) = tag_name(rest) {
            return self.tag(name);
        }
        if !is_odd(rest) {
            self.say("<");
            self.at += 1;
            return Some(());
        }
        // A comment too, to a browser, and it ends with the first of these.
        let end = first_line(rest).find('>')?;
        if rest.starts_with("<?") && !rest[..end].ends_with('?') {
            // For Markdown it goes on.
            return None;
        }
        self.at += end + 1;
        self.opens(&rest[1..end])
    }

    fn tag(&mut self, name: &str) -> Goes {
        let rest = self.rest();
        let hides = HIDING.iter().find(|one| name.eq_ignore_ascii_case(one));
        let Some(end) = end_of_tag(up_to_an_empty_line(rest)) else {
            // Half a tag can take the rest with it where HTML is.
            if self.html != Html::No || self.lost == Lost::Quote || hides.is_some() {
                return None;
            }
            self.say("<");
            self.at += 1;
            return Some(());
        };
        let inner = &rest[1..end];
        // The next lines may be something of their own, and then this is no tag.
        let above = self.text[..self.at].rsplit('\n').next().unwrap_or_default();
        let mut more = rest[..=end].lines().skip(1);
        let is_none = match self.lost {
            // What a comment begins at the beginning of a line ends with that line.
            _ if is_odd(behind_all(above)) => more.next().is_some(),
            Lost::Quote => more.next().is_some(),
            // It began in a list, and there the list is over.
            _ if self.list && self.html == Html::Maybe => {
                more.any(|line| !line.starts_with(SPACES) || begins_anew(line))
            }
            _ => self.html != Html::Surely && more.any(begins_anew),
        };
        if is_none {
            return None;
        }
        let is_end = inner.starts_with('/');
        let begins = self.at;
        self.at += end + 1;
        if !is_in(name, &IN_WORDS) {
            self.say("\n");
        }
        match hides {
            // What is folded in a quote ends with that. A quote in it ends instead of it.
            Some(name) if !is_end => {
                let ends_with_it = self.lost == Lost::Quote && self.html == Html::No;
                if !ends_with_it || *name == "blockquote" {
                    self.folded.push((name, begins));
                }
            }
            Some(name) if is_end => {
                if self.lost == Lost::Quote {
                    // It can end the quote itself, and then what comes next isn't in it.
                    self.maybe_html();
                }
                let is_plain = inner[1..].trim_end().len() == name.len();
                let last = self.folded.iter().rposition(|(open, _)| open == name);
                // What a table has too much of on a line is gone, and its tags too. In one
                // cell, either both of them are there or neither.
                let is_whole = last.is_some_and(|last| {
                    !self.text[self.folded[last].1..begins].contains(['|', '\n'])
                });
                let may_be_none = !is_whole && (self.far || above.contains('|'));
                let is_text = self.ticks || above.ends_with('\\') || may_be_none;
                let surely = self.html == Html::Surely || !is_text;
                if let Some(last) = last.filter(|_| is_plain && surely && self.lost == Lost::No) {
                    // Only this one. Who knows what became of those that begin in it.
                    self.folded.remove(last);
                }
            }
            _ => {}
        }
        self.opens(inner)
    }

    /// `behind` is what stands behind the beginning of a comment.
    fn comment(&mut self, behind: &str) -> Goes {
        let before = &self.text[..self.at];
        let is_sure = before.is_empty() || before.ends_with('\n');
        self.at += COMMENT.len();
        // A browser ends these at once.
        for short in [">", "->"] {
            if behind.starts_with(short) {
                self.at += short.len();
                return Some(());
            }
        }
        let end = behind.find("-->")? + "-->".len();
        self.at += end;
        let comment = &behind[..end];
        // That is another end to a browser, and none for Markdown.
        if comment.contains("--!>") {
            return None;
        }
        if is_sure {
            // In other HTML it ends with that for Markdown, and never for a browser.
            let has_gap = comment.split('\n').skip(1).any(is_blank);
            return (!self.in_html || !has_gap).then_some(());
        }
        // In a list or a quote only a part of it can be a comment.
        if comment.contains('\n') {
            return None;
        }
        self.opens(comment)
    }

    /// Whatever begins something hidden in a piece that may have been taken for the wrong thing.
    fn opens(&mut self, piece: &str) -> Goes {
        for (at, _) in piece.match_indices('<') {
            let piece = &piece[at..];
            if is_odd(piece) {
                return None;
            }
            if let Some(name) = tag_name(piece).filter(|_| !piece.starts_with("</")) {
                let hides = HIDING.iter().find(|one| name.eq_ignore_ascii_case(one));
                self.folded.extend(hides.map(|name| (*name, self.at)));
            }
        }
        Some(())
    }
}

const SPACES: [char; 2] = [' ', '\t'];

fn first_line(text: &str) -> &str {
    text.split('\n').next().unwrap_or_default()
}

/// Other characters that nobody sees make no empty line.
fn is_blank(line: &str) -> bool {
    line.trim_matches(SPACES).is_empty()
}

/// How far spaces and tabs go.
fn width(spaces: &str) -> usize {
    let step = |at, c| if c == '\t' { at / 4 * 4 + 4 } else { at + 1 };
    spaces.chars().fold(0, step)
}

fn up_to_an_empty_line(text: &str) -> &str {
    let mut end = 0;
    for line in text.split_inclusive('\n') {
        if is_blank(line.trim_end_matches('\n')) {
            break;
        }
        end += line.len();
    }
    &text[..end]
}

/// Without the signs that make a line a part of a list, and the spaces around them.
fn behind_markers(line: &str) -> &str {
    let mut words = line.trim_start_matches(SPACES);
    loop {
        let number = words.trim_start_matches(|c: char| c.is_ascii_digit());
        let behind = match number.len() < words.len() {
            true => number.strip_prefix(['.', ')']),
            false => words.strip_prefix(['-', '*', '+']),
        };
        match behind.filter(|behind| behind.starts_with(SPACES)) {
            Some(behind) => words = behind.trim_start_matches(SPACES),
            None => return words,
        }
    }
}

/// A quote, a footnote or a part of a list begins with this line, whatever stands above it.
fn begins_anew(line: &str) -> bool {
    let words = line.trim_start_matches(SPACES);
    words.starts_with('>') || words.starts_with("[^") || behind_markers(words).len() < words.len()
}

/// Whether HTML that goes on over empty lines ends in it.
fn has_an_end(text: &str) -> bool {
    text.split("</")
        .skip(1)
        .any(|behind| is_in(name_at(behind), &LONG))
}

/// The same, and without the signs of a quote.
fn behind_all(line: &str) -> &str {
    let mut words = behind_markers(line);
    while let Some(behind) = words.strip_prefix('>') {
        words = behind_markers(behind);
    }
    words
}

fn is_fence(words: &str) -> bool {
    words.starts_with("```") || words.starts_with("~~~")
}

fn ends(line: &str, fence: &str) -> bool {
    let words = line.trim_start_matches(SPACES);
    let sign = fence.chars().next().unwrap_or_default();
    let behind = words.strip_prefix(fence);
    behind.is_some_and(|behind| is_blank(behind.trim_start_matches(sign)))
}

/// Something in it could begin or end what is hidden.
fn has_signs(text: &str) -> bool {
    text.split('<').skip(1).any(|behind| {
        let name = name_at(behind.strip_prefix('/').unwrap_or(behind));
        behind.starts_with(['!', '?']) || is_in(name, &HIDING) || is_in(name, &LONG)
    })
}

fn is_in(name: &str, names: &[&str]) -> bool {
    names.iter().any(|one| name.eq_ignore_ascii_case(one))
}

/// To a browser this begins a comment, whatever stands in it.
fn is_odd(text: &str) -> bool {
    let has = |sign: &str| text.starts_with(sign);
    has("<!") || has("<?") || (has("</") && tag_name(text).is_none())
}

/// The name of the tag that a text begins with, if that is what it looks like.
fn tag_name(text: &str) -> Option<&str> {
    let behind = text.strip_prefix('<')?;
    let name = name_at(behind.strip_prefix('/').unwrap_or(behind));
    (!name.is_empty()).then_some(name)
}

fn name_at(text: &str) -> &str {
    if !text.starts_with(|c: char| c.is_ascii_alphabetic()) {
        return "";
    }
    let end = text.find(|c: char| !c.is_ascii_alphanumeric() && c != '-');
    &text[..end.unwrap_or(text.len())]
}

/// Where the sign is that ends a tag. One in quotes doesn't.
fn end_of_tag(text: &str) -> Option<usize> {
    let mut quote = None;
    let mut last = ' ';
    for (at, c) in text.char_indices() {
        match quote {
            Some(open) if open == c => quote = None,
            Some(_) => {}
            None if c == '>' => return Some(at),
            None if last == '=' && matches!(c, '"' | '\'') => quote = Some(c),
            None => {}
        }
        if !c.is_whitespace() {
            last = c;
        }
    }
    None
}

/// What stands before the next so many signs of code.
fn other_half(text: &str, long: usize) -> Option<&str> {
    let mut at = 0;
    while let Some(found) = text[at..].find('`') {
        at += found;
        let count = text[at..].len() - text[at..].trim_start_matches('`').len();
        if count == long {
            return Some(&text[..at]);
        }
        at += count;
    }
    None
}

/// Where a link ends that begins with this bracket: behind an address, which can have others
/// around it, and a title. Between them there can be spaces and the end of a line.
fn end_of_link(text: &str) -> Option<usize> {
    let inner = text.strip_prefix('(')?;
    let mut at = 1 + gap(inner);
    at += match text[at..].strip_prefix('<') {
        Some(inner) => {
            let end = unescaped(inner, &['<', '>', '\n'])?;
            inner[end..].starts_with('>').then_some(end + 2)?
        }
        None => nonlinear_wire::pasted::end_of_address(&text[at..], true)?,
    };
    at += gap(&text[at..]);
    let end = match text[at..].chars().next() {
        Some('"') => Some('"'),
        Some('\'') => Some('\''),
        Some('(') => Some(')'),
        _ => None,
    };
    if let Some(end) = end {
        at += 1 + unescaped(&text[at + 1..], &[end])? + 1;
        at += gap(&text[at..]);
    }
    text[at..].starts_with(')').then_some(at + 1)
}

/// How far spaces go, with the end of one line among them.
fn gap(text: &str) -> usize {
    let rest = text.trim_start_matches(SPACES);
    let next = rest.strip_prefix('\n');
    text.len()
        - next
            .map_or(rest, |next| next.trim_start_matches(SPACES))
            .len()
}

/// Where the first of these signs is that has no stroke before it.
fn unescaped(text: &str, signs: &[char]) -> Option<usize> {
    let mut is_escaped = false;
    text.char_indices().find_map(|(at, c)| {
        let is_it = !is_escaped && signs.contains(&c);
        is_escaped = !is_escaped && c == '\\';
        is_it.then_some(at)
    })
}

/// Whether a line surely belongs to the words above it.
fn goes_on_plainly(line: &str) -> bool {
    let words = line.trim_start_matches(SPACES);
    let is_plain = |c: char| c.is_alphanumeric() || matches!(c, '"' | '\'' | '(' | ')' | '/' | '.');
    words.starts_with(is_plain) && behind_markers(words).len() == words.len()
}

/// A definition of a link or a footnote begins here: a name in brackets, and a colon.
fn is_definition(text: &str) -> bool {
    // It has fewer than 1000 characters.
    let end = text.char_indices().nth(1002).map(|(at, _)| at);
    let near = &text[..end.unwrap_or(text.len())];
    let Some(name) = up_to_an_empty_line(near).strip_prefix('[') else {
        return false;
    };
    let mut is_escaped = false;
    for (at, c) in name.char_indices() {
        match c {
            _ if is_escaped => is_escaped = false,
            '\\' => is_escaped = true,
            '[' => return false,
            ']' => return name[at + 1..].starts_with(':'),
            _ => {}
        }
    }
    false
}

/// Whether a line can still belong to the definition above it: its name, address or title.
fn goes_on(above: &str, line: &str) -> bool {
    let signs = ['"', '\'', '('];
    let is_open = !above.contains("]:") || above.trim_end().ends_with(':');
    let last = above.trim_end().rsplit('\n').next().unwrap_or_default();
    let has_title = last.ends_with('"') && last.matches('"').count() == 2;
    let is_title = above.contains(signs) && !(has_title && !last.contains(['\'', '(']));
    is_open || is_title || line.starts_with(signs)
}
