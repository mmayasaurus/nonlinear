//! Puts hooks into the text of a settings file, and takes them out again, without touching
//! a byte of anything else in it.
//!
//! Reading the JSON and writing it anew would sort and indent the owner's whole file. So
//! `serde_json` only says whether it is JSON, and then this looks where things begin and end.
//! There is no package among ours that changes JSON in place.
//!
//! Taking away is the exact reverse of adding. So that it knows what adding has made, there
//! is one rule: what begins right behind its bracket, with no space or line break, went into
//! brackets that were there and empty.

use nonlinear_wire::{AiProgram, is_hook_command};
use serde_json::Value;

/// Where something is in the text, and what is in it.
struct Node {
    start: usize,
    end: usize,
    kind: Kind,
}

enum Kind {
    Object(Vec<Member>),
    Array(Vec<Node>),
    /// A text, a number or a word.
    Plain,
}

struct Member {
    start: usize,
    name: String,
    value: Node,
}

/// What a text would be after a change, and the lines that go in or out.
#[derive(Debug, PartialEq, Eq)]
pub(crate) struct Changed {
    pub text: String,
    pub lines: Vec<String>,
}

/// Why a file is left alone, in words that say nothing of what is in it.
#[derive(Debug, PartialEq, Eq)]
pub(crate) struct Odd(pub String);

fn odd<T>(why: &str) -> Result<T, Odd> {
    Err(Odd(why.into()))
}

/// The hooks in a file, by whose they are.
#[derive(Debug, Default, PartialEq, Eq)]
pub(crate) struct There {
    /// Whether any of the groups that belong in it is there.
    pub some: bool,
    /// How many of those aren't. One can be there twice, so this is counted by itself.
    pub missing: usize,
    /// Other groups or commands with hooks of a Nonlinear in them.
    pub outdated: usize,
}

type Groups = [(&'static str, Value)];

/// Looks which hooks of a Nonlinear are in a file.
pub(crate) fn look(text: &str, program: AiProgram, groups: &Groups) -> Result<There, Odd> {
    let root = read(text)?;
    let mut outdated = 0;
    let mut found = vec![false; groups.len()];
    for event in events(&root)? {
        for group in list(event)? {
            let which = which(text, group, &event.name, groups);
            if let Some(nth) = which {
                found[nth] = true;
            } else if !commands(text, group, program).is_empty() {
                outdated += 1;
            }
        }
    }
    let there = There {
        some: found.contains(&true),
        missing: found.iter().filter(|found| !**found).count(),
        outdated,
    };
    Ok(there)
}

/// Adds what isn't there yet. Without a text there is no file.
pub(crate) fn add(text: Option<&str>, groups: &Groups) -> Result<Changed, Odd> {
    let member = |(event, group): &(&str, Value)| format!("\"{event}\": [ {group} ]");
    let block = |groups: &[&(&'static str, Value)]| {
        let members: Vec<String> = groups.iter().map(|one| member(one)).collect();
        format!("\"hooks\": {{\n    {}\n  }}", members.join(",\n    "))
    };
    let all: Vec<_> = groups.iter().collect();
    let Some(text) = text else {
        let text = format!("{{\n  {}\n}}\n", block(&all));
        let lines = text.lines().map(str::to_owned).collect();
        return Ok(Changed { text, lines });
    };
    let root = read(text)?;
    let mut goes_in: Vec<(usize, String)> = Vec::new();
    let hooks = member_of(&root, "hooks")?;
    if let Some(hooks) = hooks {
        let events = members(&hooks.value)?;
        let mut new = Vec::new();
        for one @ (event, group) in groups {
            let Some(there) = member_of(&hooks.value, event)? else {
                new.push(member(one));
                continue;
            };
            let list = list(there)?;
            if list
                .iter()
                .any(|group| which(text, group, event, groups).is_some())
            {
                continue;
            }
            let words = match list.is_empty() {
                true => group.to_string(),
                false => format!("\n      {group},"),
            };
            goes_in.push((there.value.start + 1, words));
        }
        if !new.is_empty() {
            let words = match events.is_empty() {
                true => new.join(",\n    "),
                false => new.iter().map(|one| format!("\n    {one},")).collect(),
            };
            goes_in.push((hooks.value.start + 1, words));
        }
    } else {
        let words = match members(&root)?.is_empty() {
            true => block(&all),
            false => format!("\n  {},", block(&all)),
        };
        goes_in.push((root.start + 1, words));
    }
    goes_in.sort_by_key(|(at, _)| *at);
    let mut changed = String::with_capacity(text.len());
    let mut from = 0;
    for (at, words) in &goes_in {
        changed.push_str(&text[from..*at]);
        changed.push_str(words);
        from = *at;
    }
    changed.push_str(&text[from..]);
    let lines = goes_in.iter().flat_map(|(_, words)| lines_of(words));
    Ok(Changed {
        lines: lines.collect(),
        text: changed,
    })
}

/// Takes out every hook of a Nonlinear, whichever it is.
pub(crate) fn take_away(text: &str, program: AiProgram) -> Result<Changed, Odd> {
    let mut left = text.to_owned();
    // For each byte that is left, where it was.
    let mut was: Vec<usize> = (0..text.len()).collect();
    while let Some(range) = next_to_cut(&left, program)? {
        left.replace_range(range.clone(), "");
        was.drain(range);
    }
    // What is missing now, one piece after the other.
    let mut lines = Vec::new();
    let mut at = 0;
    for next in was.into_iter().chain([text.len()]) {
        if next > at {
            lines.extend(lines_of(&text[at..next]));
        }
        at = next + 1;
    }
    Ok(Changed { text: left, lines })
}

/// The lines of a piece of text. One that only ends what was there isn't one.
fn lines_of(piece: &str) -> impl Iterator<Item = String> {
    let lines = piece.lines().filter(|line| !line.trim().is_empty());
    lines.map(str::to_owned)
}

// ---- Finding ours ----

/// The next piece to take out, or nothing if none is left.
fn next_to_cut(text: &str, program: AiProgram) -> Result<Option<std::ops::Range<usize>>, Odd> {
    let root = read(text)?;
    let Some(hooks) = member_of(&root, "hooks")? else {
        return Ok(None);
    };
    let events = members(&hooks.value)?;
    // The last one first: then the first one is still right behind its bracket, if it was put
    // there, when it is its turn.
    for (nth, event) in events.iter().enumerate().rev() {
        let groups = list(event)?;
        for (at, group) in groups.iter().enumerate().rev() {
            let ours = commands(text, group, program);
            let Some(first) = ours.first() else {
                continue;
            };
            let handlers = member_of(group, "hooks")?;
            let handlers = handlers.map_or(Ok(&[][..]), list)?;
            if ours.len() < handlers.len() {
                // Somebody has put one of theirs into the same group.
                let one = member_of(group, "hooks")?.map(|hooks| &hooks.value);
                return Ok(one.map(|list| cut(text, list, &spans(handlers), *first)));
            }
            if groups.len() > 1 || was_empty(text, &event.value) {
                return Ok(Some(cut(text, &event.value, &spans(groups), at)));
            }
            if events.len() > 1 || was_empty(text, &hooks.value) {
                return Ok(Some(cut(text, &hooks.value, &whole(events), nth)));
            }
            let all = members(&root)?;
            let at = all.iter().position(|one| one.start == hooks.start);
            return Ok(Some(cut(text, &root, &whole(all), at.unwrap_or_default())));
        }
    }
    Ok(None)
}

/// Which handlers of a group run a hook of a Nonlinear.
fn commands(text: &str, group: &Node, program: AiProgram) -> Vec<usize> {
    let value: Value = part(text, group);
    let handlers = value["hooks"].as_array().into_iter().flatten().enumerate();
    let is_ours = |handler: &Value| {
        let command = handler["command"].as_str();
        command.is_some_and(|command| is_hook_command(program, command))
    };
    let ours = handlers.filter(|(_, handler)| is_ours(handler));
    ours.map(|(nth, _)| nth).collect()
}

/// Which one of those that belong in the list of this event a group is.
fn which(text: &str, group: &Node, event: &str, groups: &Groups) -> Option<usize> {
    let value: Value = part(text, group);
    let is_it = |(at, one): &(&str, Value)| *at == event && *one == value;
    groups.iter().position(is_it)
}

/// Where one thing in brackets is, with the comma that goes with it.
fn cut(
    text: &str,
    brackets: &Node,
    things: &[(usize, usize)],
    nth: usize,
) -> std::ops::Range<usize> {
    let comma = |at: usize| at + text[at..].find(',').unwrap_or_default();
    let (_, end) = things[nth];
    if nth + 1 < things.len() {
        let start = match nth {
            0 => brackets.start + 1,
            _ => comma(things[nth - 1].1) + 1,
        };
        start..comma(end) + 1
    } else if nth > 0 {
        comma(things[nth - 1].1)..end
    } else {
        brackets.start + 1..end
    }
}

/// Whether the brackets were there and empty before something went in: see above.
fn was_empty(text: &str, brackets: &Node) -> bool {
    let next = text.as_bytes().get(brackets.start + 1);
    next.is_some_and(|next| !next.is_ascii_whitespace())
}

fn spans(nodes: &[Node]) -> Vec<(usize, usize)> {
    nodes.iter().map(|node| (node.start, node.end)).collect()
}

fn whole(members: &[Member]) -> Vec<(usize, usize)> {
    let spans = members.iter().map(|one| (one.start, one.value.end));
    spans.collect()
}

fn part(text: &str, node: &Node) -> Value {
    serde_json::from_str(&text[node.start..node.end]).unwrap_or_default()
}

// ---- What there has to be ----

fn members(node: &Node) -> Result<&[Member], Odd> {
    match &node.kind {
        Kind::Object(members) => Ok(members),
        _ => odd("Its hooks aren't written in the way that Nonlinear knows."),
    }
}

fn list(member: &Member) -> Result<&[Node], Odd> {
    match &member.value.kind {
        Kind::Array(all) => Ok(all),
        _ => odd("Its hooks aren't written in the way that Nonlinear knows."),
    }
}

fn member_of<'a>(node: &'a Node, name: &str) -> Result<Option<&'a Member>, Odd> {
    let mut found = members(node)?.iter().filter(|one| one.name == name);
    let first = found.next();
    if found.next().is_some() {
        return odd(
            "Something stands in it twice, so nobody can tell which one its program goes by.",
        );
    }
    Ok(first)
}

fn events(root: &Node) -> Result<&[Member], Odd> {
    match member_of(root, "hooks")? {
        Some(hooks) => members(&hooks.value),
        None => Ok(&[]),
    }
}

// ---- Reading ----

/// Finds out where everything is. Only a whole object of JSON gets that far.
fn read(text: &str) -> Result<Node, Odd> {
    if let Err(why) = serde_json::from_str::<Value>(text) {
        // Only where: its own words could name something that is in there.
        return Err(Odd(format!(
            "It isn't valid JSON. It goes wrong in line {}. Correct that, then look again.",
            why.line()
        )));
    }
    let root = Reader { text, at: 0 }.node();
    match root.kind {
        Kind::Object(_) => Ok(root),
        _ => odd("It is JSON, but not settings: those begin with \"{\"."),
    }
}

/// Goes through text that is JSON for sure. `serde_json` has also seen to it that nothing
/// in it is nested too deep.
struct Reader<'a> {
    text: &'a str,
    at: usize,
}

impl Reader<'_> {
    fn peek(&self) -> u8 {
        self.text.as_bytes().get(self.at).copied().unwrap_or(b'}')
    }

    fn skip_space(&mut self) {
        while self.at < self.text.len() && self.peek().is_ascii_whitespace() {
            self.at += 1;
        }
    }

    fn node(&mut self) -> Node {
        self.skip_space();
        let start = self.at;
        let kind = match self.peek() {
            b'{' => {
                let mut members = Vec::new();
                let mut more = self.opens(b'}');
                while more {
                    members.push(self.member());
                    more = self.goes_on_inside();
                }
                Kind::Object(members)
            }
            b'[' => {
                let mut nodes = Vec::new();
                let mut more = self.opens(b']');
                while more {
                    nodes.push(self.node());
                    more = self.goes_on_inside();
                }
                Kind::Array(nodes)
            }
            b'"' => {
                self.string();
                Kind::Plain
            }
            _ => {
                let ends = |b: u8| b.is_ascii_whitespace() || b",]}".contains(&b);
                while self.at < self.text.len() && !ends(self.peek()) {
                    self.at += 1;
                }
                Kind::Plain
            }
        };
        Node {
            start,
            end: self.at,
            kind,
        }
    }

    /// Goes past an opening bracket, and past the closing one if there is nothing between.
    fn opens(&mut self, closes: u8) -> bool {
        self.at += 1;
        self.skip_space();
        let is_empty = self.peek() == closes;
        self.at += usize::from(is_empty);
        !is_empty
    }

    /// After one thing in brackets: past the comma, or past the closing bracket.
    fn goes_on_inside(&mut self) -> bool {
        self.skip_space();
        let comma = self.peek() == b',';
        self.at += 1;
        if comma {
            self.skip_space();
        }
        comma
    }

    fn member(&mut self) -> Member {
        let start = self.at;
        self.string();
        let name = serde_json::from_str(&self.text[start..self.at]).unwrap_or_default();
        self.skip_space();
        // The colon.
        self.at += 1;
        Member {
            start,
            name,
            value: self.node(),
        }
    }

    fn string(&mut self) {
        self.at += 1;
        while self.at < self.text.len() && self.peek() != b'"' {
            // Whatever comes after this belongs to it.
            self.at += if self.peek() == b'\\' { 2 } else { 1 };
        }
        self.at += 1;
    }
}

#[cfg(test)]
#[path = "splice_tests.rs"]
mod splice_tests;
