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
//!
//! Codex remembers what the owner has approved by the place that a hook has in its list
//! (`hook_key` in `codex-rs/hooks/src/lib.rs`), and one that has moved doesn't run any more,
//! without a word. So ours go in behind all others, and old ones of ours are written over
//! where they are.

use std::ops::Range;

use nonlinear_wire::{AiProgram, hook_groups, is_hook_command};
use serde_json::{Value, json};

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
    /// How many hooks of somebody else have another place in their list then.
    pub moves: u32,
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
    /// Whether adding can write the new ones over all of those, each where it is.
    pub fits: bool,
}

type Groups = [(&'static str, Value)];

/// Looks which hooks of a Nonlinear are in a file.
pub(crate) fn look(text: &str, program: AiProgram, groups: &Groups) -> Result<There, Odd> {
    let root = read(text, program)?;
    let (mut outdated, mut fits) = (0, true);
    let mut found = vec![false; groups.len()];
    for event in events(&root)? {
        let mut ours = 0;
        for group in list(event)? {
            if let Some(nth) = which(text, group, &event.name, groups) {
                found[nth] = true;
                ours += 1;
                continue;
            }
            let old = commands(text, group, &event.name, program)?.len();
            if old > 0 {
                outdated += 1;
                ours += 1;
                // One new group takes the place of one old one, and of nothing else in it.
                fits &= old == handlers(group)?.len();
            }
        }
        let new = groups.iter().filter(|(name, _)| *name == event.name);
        fits &= ours == 0 || ours == new.count();
    }
    let there = There {
        some: found.contains(&true),
        missing: found.iter().filter(|found| !**found).count(),
        outdated,
        fits,
    };
    Ok(there)
}

/// Adds what isn't there yet, and writes over what is there of another Nonlinear: see
/// `There::fits`. Without a text there is no file.
pub(crate) fn add(text: Option<&str>, program: AiProgram, groups: &Groups) -> Result<Changed, Odd> {
    let member = |(event, group): &(&str, Value)| format!("\"{event}\": [ {group} ]");
    let block = |groups: &[&(&'static str, Value)]| {
        let members: Vec<String> = groups.iter().map(|one| member(one)).collect();
        format!("\"hooks\": {{\n    {}\n  }}", members.join(",\n    "))
    };
    let all: Vec<_> = groups.iter().collect();
    let Some(text) = text else {
        let schema = if program == AiProgram::Muse {
            "\"schema_version\": 1,\n  "
        } else {
            ""
        };
        let text = format!("{{\n  {schema}{}\n}}\n", block(&all));
        let lines = text.lines().map(str::to_owned).collect();
        let moves = 0;
        return Ok(Changed { text, lines, moves });
    };
    let root = read(text, program)?;
    let mut goes_in: Vec<(Range<usize>, String)> = Vec::new();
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
            let mut old = None;
            for one in list {
                if !commands(text, one, event, program)?.is_empty() {
                    old = Some(one);
                    break;
                }
            }
            goes_in.push(match (old, list.last()) {
                (Some(old), _) => (old.start..old.end, group.to_string()),
                (None, Some(last)) => (last.end..last.end, format!(",\n      {group}")),
                (None, None) => at(there.value.start + 1, group.to_string()),
            });
        }
        if !new.is_empty() {
            let words = match events.is_empty() {
                true => new.join(",\n    "),
                false => new.iter().map(|one| format!("\n    {one},")).collect(),
            };
            goes_in.push(at(hooks.value.start + 1, words));
        }
    } else if program == AiProgram::Muse {
        // Muse reads its version before any other setting.
        let last = members(&root)?
            .last()
            .ok_or_else(|| Odd("Check the Muse settings first.".into()))?;
        goes_in.push(at(last.value.end, format!(",\n  {}", block(&all))));
    } else {
        let words = match members(&root)?.is_empty() {
            true => block(&all),
            false => format!("\n  {},", block(&all)),
        };
        goes_in.push(at(root.start + 1, words));
    }
    goes_in.sort_by_key(|(place, _)| place.start);
    // Lines end here as they do in the rest of the file.
    if text.find('\n').is_some_and(|at| text[..at].ends_with('\r')) {
        for (_, words) in &mut goes_in {
            *words = words.replace('\n', "\r\n");
        }
    }
    let mut changed = String::with_capacity(text.len());
    let mut from = 0;
    for (place, words) in &goes_in {
        changed.push_str(&text[from..place.start]);
        changed.push_str(words);
        from = place.end;
    }
    changed.push_str(&text[from..]);
    let lines = goes_in.iter().flat_map(|(_, words)| lines_of(words));
    Ok(Changed {
        lines: lines.collect(),
        moves: moves(text, &changed, program)?,
        text: changed,
    })
}

/// Something that goes in without taking anything out.
fn at(place: usize, words: String) -> (Range<usize>, String) {
    (place..place, words)
}

/// How many hooks of somebody else have another place in their list than before. If they
/// aren't even the same ones, that is a mistake here, and nothing may be written.
fn moves(before: &str, after: &str, program: AiProgram) -> Result<u32, Odd> {
    let rest = |text: &str| {
        let mut all: Value = serde_json::from_str(text).unwrap_or_default();
        all.as_object_mut().and_then(|all| all.remove("hooks"));
        all
    };
    let same_rest = rest(before) == rest(after);
    let (before, after) = (others(before, program)?, others(after, program)?);
    let same = |(a, b): (&Other, &Other)| a.event == b.event && a.what == b.what;
    if !same_rest || before.len() != after.len() || !before.iter().zip(&after).all(same) {
        return odd("Nonlinear couldn't work out how to change it and leave the rest as it is.");
    }
    let moved = before.iter().zip(&after);
    let moved = moved.filter(|(a, b)| a.is_hook && a.place != b.place);
    Ok(u32::try_from(moved.count()).unwrap_or(u32::MAX))
}

/// Something of somebody else's in the list of an event.
struct Other {
    event: String,
    /// With the group that it is in, but for our own in there.
    what: Value,
    /// Which group, and which one in it.
    place: (usize, usize),
    /// Or else a group without any.
    is_hook: bool,
}

fn others(text: &str, program: AiProgram) -> Result<Vec<Other>, Odd> {
    let root = read(text, program)?;
    let mut others = Vec::new();
    for event in events(&root)? {
        for (nth, group) in list(event)?.iter().enumerate() {
            let ours = commands(text, group, &event.name, program)?;
            let mut around: Value = part(text, group);
            let hooks = match around.get_mut("hooks").map(Value::take) {
                Some(Value::Array(hooks)) if !hooks.is_empty() => hooks,
                hooks => vec![json!({ "no hooks": hooks })],
            };
            for (at, hook) in hooks.into_iter().enumerate() {
                if !ours.contains(&at) {
                    others.push(Other {
                        event: event.name.clone(),
                        is_hook: hook.get("no hooks").is_none(),
                        what: json!([around, hook]),
                        place: (nth, at),
                    });
                }
            }
        }
    }
    Ok(others)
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
    let moves = moves(text, &left, program)?;
    Ok(Changed {
        text: left,
        lines,
        moves,
    })
}

/// The lines of a piece of text. The comma behind what was there, and the end of its line,
/// are none of ours.
fn lines_of(piece: &str) -> impl Iterator<Item = String> {
    let piece = piece.strip_prefix(',').unwrap_or(piece);
    let lines = piece.lines().filter(|line| !line.trim().is_empty());
    lines.map(str::to_owned)
}

// ---- Finding ours ----

/// The next piece to take out, or nothing if none is left.
fn next_to_cut(text: &str, program: AiProgram) -> Result<Option<Range<usize>>, Odd> {
    let root = read(text, program)?;
    let Some(hooks) = member_of(&root, "hooks")? else {
        return Ok(None);
    };
    let events = members(&hooks.value)?;
    // The last one first: then the first one is still right behind its bracket, if it was put
    // there, when it is its turn.
    for (nth, event) in events.iter().enumerate().rev() {
        let groups = list(event)?;
        for (at, group) in groups.iter().enumerate().rev() {
            let ours = commands(text, group, &event.name, program)?;
            let Some(first) = ours.first() else {
                continue;
            };
            let handlers = handlers(group)?;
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

fn handlers(group: &Node) -> Result<&[Node], Odd> {
    member_of(group, "hooks")?.map_or(Ok(&[]), list)
}

/// Which handlers of a group run a hook of a Nonlinear.
fn commands(text: &str, group: &Node, event: &str, program: AiProgram) -> Result<Vec<usize>, Odd> {
    let mut one: Value = part(text, group);
    let Some(Value::Array(list)) = one.get_mut("hooks").map(Value::take) else {
        return Ok(Vec::new());
    };
    let is_ours = |handler: &Value| {
        let command = handler["command"].as_str();
        command.is_some_and(|command| is_hook_command(program, command))
    };
    let mut ours = Vec::new();
    for (nth, handler) in list
        .iter()
        .enumerate()
        .filter(|(_, handler)| is_ours(handler))
    {
        // Only a name we supplied may leave the settings file.
        let shapes = hook_groups(program, "non", None);
        let known_event = shapes.iter().any(|(at, _)| *at == event);
        let changed = || {
            let which = if known_event {
                event
            } else {
                "an unknown event"
            };
            Odd(format!(
                "The Nonlinear hook for {which} has changed. Put it back as `non hooks show` prints it, or take it out."
            ))
        };
        // Compare one at a time. Another command in the list can stay, but there
        // is nowhere to leave a field beside ours when the command goes.
        // A second field with the same name disappears when read as a Value.
        if members(group)?.len() != one.as_object().map_or(0, |fields| fields.len())
            || members(&handlers(group)?[nth])?.len()
                != handler.as_object().map_or(0, |fields| fields.len())
        {
            return Err(changed());
        }
        one["hooks"] = json!([handler]);
        let command = &handler["command"];
        let old = json!({"hooks":[{"command": command}]});
        // An event that has gone away can still have an old hook.
        let known = shapes.into_iter().any(|(at, mut shape)| {
            shape["hooks"][0]["command"] = command.clone();
            (!known_event || at == event) && shape == one
        });
        if !known && one != old {
            return Err(changed());
        }
        ours.push(nth);
    }
    Ok(ours)
}

/// Which one of those that belong in the list of this event a group is.
fn which(text: &str, group: &Node, event: &str, groups: &Groups) -> Option<usize> {
    let value: Value = part(text, group);
    let is_it = |(at, one): &(&str, Value)| *at == event && *one == value;
    groups.iter().position(is_it)
}

/// Where one thing in brackets is, with the comma that goes with it.
fn cut(text: &str, brackets: &Node, things: &[(usize, usize)], nth: usize) -> Range<usize> {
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
fn read(text: &str, program: AiProgram) -> Result<Node, Odd> {
    if text.starts_with('\u{feff}') {
        return odd(
            "It begins with an invisible mark (a byte order mark), which doesn't belong in JSON. \
             Save it as UTF-8 without that mark, then look again.",
        );
    }
    if let Err(why) = serde_json::from_str::<Value>(text) {
        // Only where: its own words could name something that is in there.
        return Err(Odd(format!(
            "It isn't valid JSON. It goes wrong in line {}. Correct that, then look again.",
            why.line()
        )));
    }
    let root = Reader { text, at: 0 }.node();
    if program == AiProgram::Muse {
        let first = members(&root)?.first();
        let schema = member_of(&root, "schema_version")?;
        if !first.is_some_and(|one| one.name == "schema_version")
            || !schema.is_some_and(|one| part(text, &one.value) == 1)
        {
            return odd(
                "Muse settings must start with schema_version set to 1. Check the file in Muse first.",
            );
        }
    }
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
