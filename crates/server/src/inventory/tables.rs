//! The tables we can recognize in Codex and Grok user settings. Ignore
//! unrelated values. Never interpret the contents of multiline strings as
//! tables, or a key under a headers table as a tool.
use super::{
    List,
    target::{Address, Command, Target, mark},
};
use std::path::Path;
use zeroize::Zeroizing;

#[derive(Default)]
pub(super) struct Options {
    pub skip_claude_skills: bool,
    pub skip_claude_tools: bool,
    pub skip_cursor_skills: bool,
    pub skip_cursor_tools: bool,
    off_skills: Vec<String>,
    switches: Vec<SkillSwitch>,
    pub off_plugins: Vec<String>,
    pub other_skills: bool,
    pub other_plugins: bool,
}

// Codex applies the last matching name or absolute path. The path is
// compared as a fingerprint, never followed or passed to the window.
#[derive(Default)]
struct SkillSwitch {
    which: Option<String>,
    enabled: Option<bool>,
}

impl Options {
    pub fn skill_enabled(&self, name: &str, path: &Path) -> bool {
        if self.switches.is_empty() {
            return !self.off_skills.iter().any(|n| n == name);
        }
        let name = mark(&["name", name]);
        let path = path.to_str().map(|s| mark(&["path", s]));
        self.switches
            .iter()
            .rev()
            .find(|s| s.which.as_ref() == Some(&name) || s.which == path)
            .and_then(|s| s.enabled)
            .unwrap_or(true)
    }
}

pub(super) fn read(text: &str) -> Option<(List, Options)> {
    let mut options = Options::default();
    let mut list = List::default();
    let mut table = Vec::new();
    let mut skill = false;
    let mut lines = text.lines();
    while let Some(line) = lines.next() {
        let line = uncomment(line)?.trim();
        if line.is_empty() {
            continue;
        }
        if line.starts_with('[') {
            skill = false;
            let section = line.strip_prefix('[')?.strip_suffix(']')?;
            if section.starts_with('[') {
                table = parts(section.strip_prefix('[')?.strip_suffix(']')?)?;
                skill = table == ["skills", "config"];
                if !skill && relevant(&table) {
                    return None;
                }
                if skill {
                    options.switches.push(SkillSwitch::default());
                }
                continue;
            }
            table = parts(section)?;
            register(&table, &mut list);
            continue;
        }
        let (key, value) = line.split_once('=')?;
        let mut value = Zeroizing::new(value.trim().to_owned());
        if value.is_empty() {
            return None;
        }
        if value.starts_with('[') {
            while !value.ends_with(']') {
                let part = uncomment(lines.next()?)?.trim();
                if part.starts_with('[') {
                    return None;
                }
                value.push_str(part);
            }
        }
        // A dotted key selects the same table as a header. Parse quoted
        // components first: a dot inside a quoted name belongs to that name.
        let mut parts = parts(key)?;
        let field = parts.pop()?;
        let key = field.as_str();
        let full;
        let table = if parts.is_empty() {
            &table
        } else {
            if skill {
                return None;
            }
            full = [table.as_slice(), &parts].concat();
            register(&full, &mut list);
            &full
        };
        if skill {
            let current = options.switches.last_mut()?;
            match key {
                "name" | "path" if current.which.is_none() => {
                    current.which = Some(mark(&[key, &Zeroizing::new(string(&value)?)]));
                }
                "enabled" if current.enabled.is_none() => {
                    current.enabled = Some(value.parse().ok()?)
                }
                "name" | "path" | "enabled" => return None,
                _ => {}
            }
            continue;
        }
        if let [group] = table.as_slice() {
            match (group.as_str(), key) {
                ("skills", "disabled") => array(&value, |s| options.off_skills.push(s.to_owned()))?,
                ("plugins", "disabled") => {
                    array(&value, |s| options.off_plugins.push(s.to_owned()))?
                }
                ("skills", "paths") => options.other_skills = true,
                ("plugins", "paths") => options.other_plugins = true,
                ("mcp_servers" | "compat", _) | ("skills", "config") => return None,
                ("plugins", _) if value.starts_with('{') => return None,
                _ => {}
            }
        }
        if let [group, name, part] = table.as_slice()
            && group == "mcp_servers"
            && part == "env"
        {
            let value = Zeroizing::new(string(&value)?);
            list.mcp_servers.get_mut(name)?.env.push(key, &value);
            continue;
        }
        let [group, name] = table.as_slice() else {
            if table.is_empty() && matches!(key, "mcp_servers" | "plugins" | "compat" | "skills") {
                return None;
            }
            continue;
        };
        if group == "compat" {
            let skip = || value.parse::<bool>().ok().map(|on| !on);
            match (name.as_str(), key) {
                ("claude", "mcps") => options.skip_claude_tools = skip()?,
                ("claude", "skills") => options.skip_claude_skills = skip()?,
                ("cursor", "mcps") => options.skip_cursor_tools = skip()?,
                ("cursor", "skills") => options.skip_cursor_skills = skip()?,
                _ => {}
            }
        }
        if group == "plugins" && key == "enabled" {
            list.enabled_plugins
                .insert(name.clone(), value.parse().ok()?);
        }
        if group != "mcp_servers" {
            continue;
        }
        let tool = list.mcp_servers.get_mut(name)?;
        match key {
            "enabled" => tool.enabled = Some(value.parse().ok()?),
            "disabled" => tool.disabled = value.parse().ok()?,
            "url" => tool.url = Some(Address(Target::address(&Zeroizing::new(string(&value)?)))),
            "command" => tool.command = Some(Command::new(&Zeroizing::new(string(&value)?))),
            "args" => array(&value, |arg| tool.args.push(arg))?,
            "cwd" => tool.cwd = Some(string(&value)?),
            "env" => {
                let mut rest = value.strip_prefix('{')?.strip_suffix('}')?.trim();
                while !rest.is_empty() {
                    let (name, tail) = rest.split_once('=')?;
                    let name = self::parts(name)?;
                    let [name] = name.as_slice() else {
                        return None;
                    };
                    let (one, tail) = quoted(tail.trim())?;
                    tool.env.push(name, &Zeroizing::new(string(one)?));
                    rest = tail.trim();
                    if !rest.is_empty() {
                        rest = rest.strip_prefix(',')?.trim();
                    }
                }
            }
            "env_vars"
            | "bearer_token_env_var"
            | "http_headers"
            | "env_http_headers"
            | "headers" => {
                tool.secret |= value
                    .chars()
                    .any(|c| !c.is_whitespace() && !"{}[]\"'".contains(c));
            }
            _ => {}
        }
    }
    if options
        .switches
        .iter()
        .any(|s| s.which.is_none() || s.enabled.is_none())
    {
        return None;
    }
    Some((list, options))
}

fn relevant(table: &[String]) -> bool {
    matches!(
        table.first().map(String::as_str),
        Some("mcp_servers" | "plugins" | "compat" | "skills")
    )
}

fn register(table: &[String], list: &mut List) {
    if let [group, name, ..] = table {
        match group.as_str() {
            "mcp_servers" => {
                let tool = list.mcp_servers.entry(name.clone()).or_default();
                if table.len() > 2 {
                    tool.secret = true;
                }
            }
            "plugins" => {
                list.enabled_plugins.entry(name.clone()).or_insert(true);
            }
            _ => {}
        }
    }
}

fn array(value: &str, mut each: impl FnMut(&str)) -> Option<()> {
    let mut rest = value.strip_prefix('[')?.strip_suffix(']')?.trim();
    while !rest.is_empty() {
        let (arg, tail) = quoted(rest)?;
        each(&Zeroizing::new(string(arg)?));
        rest = tail.trim();
        if !rest.is_empty() {
            rest = rest.strip_prefix(',')?.trim();
        }
    }
    Some(())
}

fn parts(mut text: &str) -> Option<Vec<String>> {
    let mut names = Vec::new();
    loop {
        text = text.trim();
        if text.starts_with(['"', '\'']) {
            let (name, tail) = quoted(text)?;
            names.push(string(name)?);
            text = tail.trim();
        } else {
            let end = text.find('.').unwrap_or(text.len());
            let name = text[..end].trim();
            if name.is_empty()
                || !name
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b"-_".contains(&b))
            {
                return None;
            }
            names.push(name.into());
            text = &text[end..];
        }
        if text.is_empty() {
            return Some(names);
        }
        text = text.strip_prefix('.')?;
    }
}

fn string(text: &str) -> Option<String> {
    if let Some(inner) = text.strip_prefix('\'') {
        let inner = inner.strip_suffix('\'')?;
        return (!inner.contains('\'')).then(|| inner.to_owned());
    }
    serde_json::from_str(text).ok()
}

fn uncomment(line: &str) -> Option<&str> {
    let mut rest = line;
    while let Some(at) = rest.find(['#', '"', '\'']) {
        rest = &rest[at..];
        if rest.starts_with('#') {
            return Some(&line[..line.len() - rest.len()]);
        }
        rest = quoted(rest)?.1;
    }
    Some(line)
}

fn quoted(text: &str) -> Option<(&str, &str)> {
    let mut chars = text.char_indices();
    let (_, quote @ ('"' | '\'')) = chars.next()? else {
        return None;
    };
    if text.starts_with("\"\"\"") || text.starts_with("'''") {
        return None;
    }
    while let Some((i, ch)) = chars.next() {
        if ch == quote {
            return Some(text.split_at(i + 1));
        }
        if quote == '"' && ch == '\\' {
            chars.next()?;
        }
    }
    None
}
