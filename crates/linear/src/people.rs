//! A name is for reading. Only the owner's choices connect IDs to the crew.
use crate::{Choices, Error, Kind, Odd, Translated, text::Links};
use nonlinear_core::{By, PersonIn, Store};
use nonlinear_wire::{name_key, stripped};
use serde_json::Value;
use std::collections::BTreeMap;

fn shown<'a>(row: &'a Value, other: &str) -> Option<&'a str> {
    ["name", other]
        .into_iter()
        .find_map(|key| row[key].as_str().filter(|s| !name_key(s).is_empty()))
}

#[derive(Default)]
pub(crate) struct People {
    chosen: BTreeMap<String, (By, String)>,
    names: BTreeMap<String, String>,
    pub pending: Vec<PersonIn>,
}

impl People {
    pub fn new(store: &Store, choices: &Choices, report: &mut Translated) -> Result<Self, Error> {
        let mut people = Self::default();
        let crew = store.crew_keys_by_name().map_err(|_| Error::Save)?;
        if let Some(me) = &choices.me {
            people
                .chosen
                .insert(me.clone(), (By::Owner, "owner".into()));
        }
        for (id, name) in &choices.crew {
            let key = name_key(name);
            if let Some((n, _)) = crew.iter().find(|(_, k)| *k == key)
                && choices.me.as_ref() != Some(id)
            {
                people
                    .chosen
                    .insert(id.clone(), (By::Crew(*n), name.clone()));
            } else {
                report.note(
                    Kind::User,
                    id,
                    "crew",
                    "That crew choice could not be used. Check the people in the copy.",
                );
            }
        }
        Ok(people)
    }

    fn add(&mut self, theirs: String, name: &str) -> By {
        if !self.names.contains_key(&theirs) {
            self.names.insert(theirs.clone(), name.into());
            self.pending.push(PersonIn {
                theirs: theirs.clone(),
                name: name.into(),
            });
        }
        By::Person(theirs)
    }

    pub fn register(
        &mut self,
        kind: Kind,
        id: &str,
        row: &Value,
        links: &mut Links,
        report: &mut Translated,
    ) {
        let name = shown(row, "displayName").unwrap_or_else(|| {
            report.note(
                kind,
                id,
                "name",
                "Linear gave no name. Check the original record.",
            );
            "Unknown person"
        });
        let mut name = report.line(kind, id, "name", name);
        if name_key(&name).is_empty() {
            name = "Unknown person".into();
        }
        if kind == Kind::User {
            if let Some(url) = row["url"].as_str() {
                links.profiles.insert(
                    url.trim_end_matches('/').into(),
                    (
                        stripped(&name, false),
                        !matches!(self.chosen.get(id), Some((By::Owner, _))),
                    ),
                );
            }
            self.add(format!("user:{id}"), &name);
        } else {
            self.add(format!("external:{id}"), &name);
        }
    }

    pub fn user(&mut self, id: &str, report: &mut Translated) -> By {
        if let Some((by, _)) = self.chosen.get(id) {
            return by.clone();
        }
        self.other("user", id, report)
    }

    fn other(&mut self, prefix: &str, id: &str, report: &mut Translated) -> By {
        let key = format!("{prefix}:{id}");
        if !self.names.contains_key(&key) {
            // A deleted person may still be named on many records.
            report.odd.push(Odd {
                kind: if prefix == "user" {
                    Kind::User
                } else {
                    Kind::ExternalUser
                },
                id: id.into(),
                what: "person".into(),
                why: "This ID was not in the list of people. Check the original record.".into(),
                count: 1,
                incomplete: false,
            });
        }
        self.add(key, "Unknown person")
    }

    pub fn author(&mut self, kind: Kind, id: &str, row: &Value, report: &mut Translated) -> By {
        let bot = &row["botActor"];
        if !bot.is_null() {
            let name = shown(bot, "userDisplayName").unwrap_or("Unknown program");
            let key = match bot["id"].as_str() {
                Some(id) => format!("bot:{id}"),
                None => format!("bot:{}:{name}", bot["type"].as_str().unwrap_or_default()),
            };
            let name = report.line(kind, id, "bot name", name);
            return self.add(
                key,
                if name_key(&name).is_empty() {
                    "Unknown program"
                } else {
                    &name
                },
            );
        }
        if let Some(id) = row["externalUserCreator"]["id"]
            .as_str()
            .or_else(|| row["externalUser"]["id"].as_str())
        {
            return self.other("external", id, report);
        }
        if let Some(user) = row["creator"]["id"]
            .as_str()
            .or_else(|| row["user"]["id"].as_str())
            .or_else(|| row["actorId"].as_str())
        {
            return self.user(user, report);
        }
        report.note(
            kind,
            id,
            "author",
            "Linear gave no author. Check the original record.",
        );
        self.add("unknown".into(), "Unknown author")
    }

    pub fn name(&self, by: &By) -> &str {
        match by {
            By::Owner => "owner",
            By::Crew(n) => self
                .chosen
                .values()
                .find(|(by, _)| matches!(by,By::Crew(m) if m==n))
                .map_or("a crew member", |(_, name)| name),
            By::Person(key) => self.names.get(key).map_or("Unknown author", String::as_str),
            By::System => "Unknown author",
        }
    }
}
