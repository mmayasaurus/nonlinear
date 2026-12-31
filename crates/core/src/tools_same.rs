//! A look is ephemeral. As with favorites, only the owner's choices are settings.
//! The choice joins two destinations, never two names that may mean something else later.
use std::collections::{HashMap, HashSet};

use nonlinear_wire::{
    SeenKind, SeenOn, SeenWhere, ToolAccount, ToolPair, ToolQuestion, ToolRow, name_key,
};
use rusqlite::{Connection, OptionalExtension};
use serde_json::json;

use crate::{Actor, CoreError, Ctx, Store, Tx, store::newest_event, undo::Event};

#[derive(Clone)]
pub struct Seen {
    pub mark: String,
    /// A package name comes from an argument. Only its hash reaches the core.
    pub package: Option<String>,
    pub kind: SeenKind,
    pub on: SeenOn,
}

// A positive answer also joins what either side was already joined to.
fn groups(answers: &[ToolPair]) -> HashMap<&str, &str> {
    let mut all = HashMap::new();
    for pair in answers.iter().filter(|p| p.same == Some(true)) {
        let a = *all.get(pair.one.as_str()).unwrap_or(&pair.one.as_str());
        let b = *all.get(pair.other.as_str()).unwrap_or(&pair.other.as_str());
        if a != b {
            for mark in all.values_mut() {
                if *mark == b {
                    *mark = a;
                }
            }
            all.insert(pair.one.as_str(), a);
            all.insert(pair.other.as_str(), a);
        }
    }
    all
}

fn ordered<'a>(a: &'a str, b: &'a str) -> (&'a str, &'a str) {
    if a < b { (a, b) } else { (b, a) }
}

fn local(host: &str) -> bool {
    host == "localhost"
        || host
            .trim_matches(['[', ']'])
            .parse::<std::net::IpAddr>()
            .is_ok_and(|addr| addr.is_loopback())
}

/// Different paths, arguments or projects are separate until the owner says otherwise.
/// Use an index for aliases: 200 tools on eight accounts need not be compared pairwise.
pub fn rows(
    seen: &[Seen],
    accounts: &[ToolAccount],
    answers: &[ToolPair],
) -> (Vec<ToolRow>, Vec<ToolQuestion>) {
    let joined = groups(answers);
    let mut index = HashMap::new();
    let mut list: Vec<ToolRow> = Vec::new();
    let mut by_name: HashMap<String, Vec<&Seen>> = HashMap::new();
    let mut questions = Vec::new();
    let mut indexed = HashSet::new();
    let mut asked = HashSet::new();
    let mut separate = HashSet::new();
    for pair in answers.iter().filter(|p| p.same == Some(false)) {
        let a = joined.get(pair.one.as_str()).copied().unwrap_or(&pair.one);
        let b = joined
            .get(pair.other.as_str())
            .copied()
            .unwrap_or(&pair.other);
        separate.insert(ordered(a, b));
    }
    let mut by_mark = HashMap::new();
    for entry in seen {
        let mark = entry.mark.as_str();
        let group = if entry.kind == SeenKind::Tool {
            joined.get(mark).copied().unwrap_or(mark)
        } else {
            mark
        };
        let i = *index.entry((entry.kind, group)).or_insert_with(|| {
            list.push(ToolRow {
                id: group.to_owned(),
                name: entry.on.name.clone(),
                kind: entry.kind,
                on: Vec::new(),
                missing: Vec::new(),
            });
            list.len() - 1
        });
        if !list[i].on.contains(&entry.on) {
            list[i].on.push(entry.on.clone());
        }
        if entry.kind != SeenKind::Tool {
            continue;
        }
        by_mark.entry(mark).or_insert(entry);
        let mut keys = vec![format!("name:{}", name_key(&entry.on.name))];
        if let SeenWhere::Address { host, port } = &entry.on.at {
            keys.push(if local(host) {
                format!("local:{host}:{port}")
            } else {
                format!("host:{host}")
            });
        }
        if let Some(package) = &entry.package {
            keys.push(format!("package:{package}"));
        }
        for key in keys {
            if !indexed.insert((key.clone(), group)) {
                continue;
            }
            let similar = by_name.entry(key).or_default();
            // Ask about one neighbour at a time for each reason to compare.
            // A list of n servers on one host mustn't produce n² copies of their names.
            for &one in similar.iter().rev() {
                if let (
                    SeenWhere::Address { host, port },
                    SeenWhere::Address {
                        host: other,
                        port: there,
                    },
                ) = (&one.on.at, &entry.on.at)
                    && host == other
                    && port != there
                    && local(host)
                {
                    continue;
                }
                let other = joined.get(one.mark.as_str()).copied().unwrap_or(&one.mark);
                let groups = ordered(group, other);
                if separate.contains(&groups) {
                    continue;
                }
                if asked.insert(groups) {
                    let (a, b) = if one.mark < entry.mark {
                        (one, entry)
                    } else {
                        (entry, one)
                    };
                    questions.push(ToolQuestion {
                        pair: ToolPair {
                            one: a.mark.clone(),
                            other: b.mark.clone(),
                            same: None,
                        },
                        first: a.on.clone(),
                        second: b.on.clone(),
                    });
                }
                break;
            }
            similar.push(entry);
        }
    }
    // An answer must remain editable even when it made the question go away.
    for pair in answers {
        if let (Some(first), Some(second)) = (
            by_mark.get(pair.one.as_str()),
            by_mark.get(pair.other.as_str()),
        ) {
            questions.push(ToolQuestion {
                pair: pair.clone(),
                first: first.on.clone(),
                second: second.on.clone(),
            });
        }
    }
    for row in &mut list {
        if row.on.iter().all(|on| on.in_folder) {
            continue;
        }
        for (id, account) in (0u32..).zip(accounts) {
            if !account.unknown.contains(&row.kind)
                && !row.on.iter().any(|on| on.account == id)
                && (row.kind != SeenKind::PlugIn
                    || row
                        .on
                        .iter()
                        .any(|on| accounts[on.account as usize].program == account.program))
            {
                row.missing.push(id);
            }
        }
    }
    (list, questions)
}

impl Store {
    pub fn tool_answers(&self) -> Result<Vec<ToolPair>, CoreError> {
        self.read(read)
    }

    pub fn same_tool(&self, ctx: &Ctx, pair: &ToolPair, same: bool) -> Result<Vec<i64>, CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can group tools.".into(),
            ));
        }
        self.write(ctx, "same_tool", &(pair, same), |tx| {
            if pair.same == Some(same) {
                return Ok(Vec::new());
            }
            set(tx, pair, Some(same))?;
            Ok(vec![newest_event(tx.conn)?])
        })
    }
}

fn read(conn: &Connection) -> Result<Vec<ToolPair>, CoreError> {
    let raw: Option<String> = conn
        .query_row(
            "SELECT value FROM settings WHERE key='tools.same'",
            [],
            |row| row.get(0),
        )
        .optional()?;
    Ok(serde_json::from_str(raw.as_deref().unwrap_or("[]"))?)
}

fn set(tx: &Tx, pair: &ToolPair, same: Option<bool>) -> Result<(), CoreError> {
    let valid = |s: &str| {
        s.len() == 64
            && s.bytes()
                .all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
    };
    if !valid(&pair.one) || !valid(&pair.other) || pair.one >= pair.other {
        return Err(CoreError::Invalid(
            "Refresh Tools and skills and choose the two tools again.".into(),
        ));
    }
    let mut all = read(tx.conn)?;
    let current = all
        .iter()
        .position(|p| p.one == pair.one && p.other == pair.other);
    if current.and_then(|i| all[i].same) != pair.same {
        return Err(CoreError::Invalid(
            "Your answer changed in another window. Check the tools again.".into(),
        ));
    }
    if let Some(i) = current {
        all.remove(i);
    }
    let after = ToolPair {
        same,
        ..pair.clone()
    };
    if same.is_some() {
        all.push(after.clone());
    }
    let joined = groups(&all);
    if all.iter().any(|p| {
        p.same == Some(false)
            && joined.contains_key(p.one.as_str())
            && joined.get(p.one.as_str()) == joined.get(p.other.as_str())
    }) {
        return Err(CoreError::Invalid("Another answer groups these tools differently. Review your answers under More options.".into()));
    }
    tx.conn.execute(
        "INSERT INTO settings(key,value) VALUES('tools.same',?1)
        ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        [serde_json::to_string(&all)?],
    )?;
    tx.event("owner.tools", None, json!(pair), json!(after))
}

pub(crate) fn take_back(tx: &Tx, event: &Event) -> Result<String, CoreError> {
    let before: ToolPair = serde_json::from_value(event.before.clone())?;
    let after: ToolPair = serde_json::from_value(event.after.clone())?;
    set(tx, &after, before.same)?;
    Ok("Restored your previous answer about these tools.".into())
}
