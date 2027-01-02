//! What agents have to follow, in the owner's own words: the one store of it, whom each rule
//! counts for, and the text in which an agent hears it.
//!
//! An agent hears its rules with the reply that begins its shift, in the brief of its issue,
//! and in full with `non rules`. `house_rules_heard` notes which version of each a shift has
//! heard, so a rule that is new or changed is told once more, and only that one.
use std::collections::{BTreeMap, BTreeSet};

use nonlinear_wire::{
    HouseRule, HouseRuleVersion, HouseRules, RuleFor, RuleTold, RulesTold, SavedHouseRule,
    name_key, quoted,
};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use crate::sizes::{LONG, NAME, SHORTER, at_most};
use crate::store::newest_event;
use crate::trash::Binned;
use crate::{Actor, CoreError, Ctx, Store, TrashKind, Tx, is_a_models_name};

/// How many characters of rules go along with one reply. The hooks of some programs take 10,000
/// for all that is said at a start.
const AT_ONCE: usize = 8000;

impl Store {
    pub fn house_rules(&self) -> Result<HouseRules, CoreError> {
        self.read(|conn| {
            let rules: Vec<_> = live(conn)?.into_iter().map(|(rule, _)| rule).collect();
            let mut statement = conn.prepare(
                "SELECT model FROM run_models WHERE model IS NOT NULL
                 GROUP BY model ORDER BY max(id) DESC",
            )?;
            let mut models: Vec<String> = statement
                .query_map([], |r| r.get(0))?
                .collect::<Result<_, _>>()?;
            for named in rules.iter().flat_map(|rule| &rule.is_for) {
                if let RuleFor::Model(name) = named
                    && !models.iter().any(|one| one.eq_ignore_ascii_case(name))
                {
                    models.push(name.clone());
                }
            }
            Ok(HouseRules { rules, models })
        })
    }

    /// The newest first.
    pub fn house_rule_versions(&self, id: i64) -> Result<Vec<HouseRuleVersion>, CoreError> {
        self.read(|conn| {
            let mut statement = conn.prepare(
                "SELECT v.version, v.body, v.at FROM house_rule_versions v
                 JOIN house_rules r ON r.id = v.rule_id
                 WHERE r.id = ?1 AND r.emptied_at IS NULL ORDER BY v.version DESC",
            )?;
            let mut rows = statement.query([id])?;
            let mut all = Vec::new();
            while let Some(row) = rows.next()? {
                all.push(HouseRuleVersion {
                    version: row.get(0)?,
                    rule: read(id, &row.get::<_, String>(1)?)?,
                    at: row.get(2)?,
                });
            }
            Ok(all)
        })
    }

    /// Only the owner writes a rule. If something in it looks like a key, nothing is saved, and
    /// the answer says what it looked like: a rule goes to every AI company whose agents it is for.
    pub fn save_house_rule(
        &self,
        ctx: &Ctx,
        from: Option<&HouseRule>,
        to: &HouseRule,
        not_a_key: bool,
    ) -> Result<SavedHouseRule, CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can change the rules.".into(),
            ));
        }
        if !not_a_key
            && from.is_none_or(|from| from.words != to.words)
            && let Some(found) = crate::look_through::keys_only(&to.words).first()
        {
            return Ok(SavedHouseRule {
                id: to.id,
                events: Vec::new(),
                looks_like: Some(found.why.clone()),
            });
        }
        self.write(ctx, "save_house_rule", &(from, to), |tx| {
            let at = newest_event(tx.conn)?;
            let id = save(tx, from, to)?;
            Ok(SavedHouseRule {
                id,
                events: crate::undo_rules::events_of_step(tx.conn, at)?,
                looks_like: None,
            })
        })
    }

    /// What counts for whoever asks.
    pub fn rules_for(&self, ctx: &Ctx) -> Result<RulesTold, CoreError> {
        self.read(|conn| {
            let who = match ctx.actor {
                Actor::Crew(crew) => WhoGets::at_work(conn, crew, ctx.session.as_deref())?,
                _ => WhoGets::default(),
            };
            all_of(conn, &who)
        })
    }

    /// The same for the owner, who looks at what an agent gets: at work in this project, or on
    /// what it has now.
    pub fn rules_of(&self, crew: i64, project: Option<i64>) -> Result<RulesTold, CoreError> {
        self.read(|conn| {
            let who = if let Some(project) = project {
                let team: i64 = conn
                    .query_row(
                        "SELECT team_id FROM projects WHERE id = ?1 AND emptied_at IS NULL",
                        [project],
                        |r| r.get(0),
                    )
                    .optional()?
                    .ok_or_else(|| CoreError::NotFound("That project is gone.".into()))?;
                let mut who = WhoGets::agent(conn, crew, None)?;
                who.projects.insert(project);
                who.teams.insert(team);
                who
            } else {
                WhoGets::at_work(conn, crew, None)?
            };
            all_of(conn, &who)
        })
    }
}

// ---- For whom ----

/// Whoever is told, and what they are at work on.
#[derive(Default)]
pub(crate) struct WhoGets {
    crew: Option<i64>,
    /// As `name_key` writes it.
    family: Option<String>,
    model: Option<String>,
    /// No program at work has said the model. It is the one of the last conversation.
    is_last_model: bool,
    /// Those that the agent belongs to, and those of its issues.
    teams: BTreeSet<i64>,
    projects: BTreeSet<i64>,
}

impl WhoGets {
    /// An agent with all the issues that it has now. Without a session its latest one says with
    /// which model it works.
    fn at_work(conn: &Connection, crew: i64, session: Option<&str>) -> Result<Self, CoreError> {
        let mut who = Self::agent(conn, crew, session)?;
        let mut statement = conn.prepare_cached(
            "SELECT i.team_id, i.project_id FROM claims c JOIN issues i ON i.id = c.issue_id
             WHERE c.crew_id = ?1 AND c.ended_at IS NULL AND (?2 IS NULL OR c.session_id = ?2)",
        )?;
        let mut rows = statement.query(params![crew, session])?;
        while let Some(row) = rows.next()? {
            who.teams.insert(row.get(0)?);
            who.projects.extend(row.get::<_, Option<i64>>(1)?);
        }
        Ok(who)
    }

    /// Whoever reads the brief of an issue.
    pub(crate) fn on_issue(
        conn: &Connection,
        ctx: &Ctx,
        team: i64,
        project: Option<i64>,
    ) -> Result<Self, CoreError> {
        let mut who = match ctx.actor {
            Actor::Crew(crew) => Self::agent(conn, crew, ctx.session.as_deref())?,
            _ => Self::default(),
        };
        who.teams.insert(team);
        who.projects.extend(project);
        Ok(who)
    }

    /// A model reads the issue under the system actor, without an agent session.
    pub(crate) fn reviewing_with(
        &mut self,
        conn: &Connection,
        model: &crate::NewChat,
    ) -> Result<(), CoreError> {
        self.model = Some(model.model.clone());
        if let crate::ChatPlace::Account { program, account } = model.place {
            self.family = crate::accounts::with_number(
                conn,
                nonlinear_wire::WhichAccount {
                    program,
                    id: account,
                },
            )?
            .map(|a| name_key(a.family()));
        }
        Ok(())
    }

    fn agent(conn: &Connection, crew: i64, session: Option<&str>) -> Result<Self, CoreError> {
        let family: String = conn
            .prepare_cached("SELECT family FROM crew WHERE id = ?1")?
            .query_row([crew], |r| r.get(0))
            .optional()?
            .ok_or_else(|| CoreError::NotFound("That agent isn’t in your Crew.".into()))?;
        let model = if session.is_some() {
            // An agent at work may have another model than the last time.
            conn.prepare_cached(
                "SELECT m.model, 0 FROM sessions s
                 JOIN run_models m ON m.run IN (s.external_id, s.program_run)
                 WHERE s.id = ?2 AND s.crew_id = ?1 AND m.model IS NOT NULL
                 ORDER BY m.id DESC LIMIT 1",
            )?
            .query_row(params![crew, session], |r| Ok((r.get(0)?, r.get(1)?)))
            .optional()?
        } else {
            // A shift that is over forgets its run, but `session_runs` still has it.
            conn.prepare_cached(
                "SELECT m.model, s.ended_at IS NOT NULL
                     OR m.run NOT IN (ifnull(s.external_id, ''), ifnull(s.program_run, '')) AS last
                 FROM sessions s JOIN session_runs r ON r.session_id = s.id
                 JOIN run_models m ON m.run = r.run
                 WHERE s.crew_id = ?1 AND m.model IS NOT NULL
                 ORDER BY last, m.id DESC LIMIT 1",
            )?
            .query_row([crew], |r| Ok((r.get(0)?, r.get(1)?)))
            .optional()?
        };
        let (model, is_last_model) = model.map_or((None, false), |(name, last)| (Some(name), last));
        let teams = conn
            .prepare_cached(
                "SELECT team_id FROM crew_teams JOIN teams ON teams.id = team_id
                 WHERE crew_id = ?1 AND trashed_at IS NULL",
            )?
            .query_map([crew], |r| r.get(0))?
            .collect::<Result<_, _>>()?;
        Ok(WhoGets {
            crew: Some(crew),
            family: Some(name_key(&family)),
            model,
            is_last_model,
            teams,
            ..WhoGets::default()
        })
    }

    fn is(&self, whom: &RuleFor) -> bool {
        match whom {
            RuleFor::Everybody => true,
            RuleFor::Family(name) => self.family.as_ref() == Some(&name_key(name)),
            RuleFor::Model(name) => self
                .model
                .as_ref()
                .is_some_and(|model| model.eq_ignore_ascii_case(name)),
            RuleFor::Team(id) => self.teams.contains(id),
            RuleFor::Project(id) => self.projects.contains(id),
            RuleFor::Crew(id) => self.crew == Some(*id),
        }
    }
}

/// The nearest of those that a rule is for and that this is about, if it counts here at all.
/// The one place that decides it.
fn goes_for<'a>(rule: &'a HouseRule, who: &WhoGets) -> Option<&'a RuleFor> {
    let fits = rule.is_for.iter().filter(|whom| who.is(whom));
    fits.max().filter(|_| rule.on)
}

/// All that count, from the widest to the nearest, each once, with its version.
fn those_for(
    conn: &Connection,
    all: &[(HouseRule, i64)],
    who: &WhoGets,
) -> Result<Vec<(RuleTold, i64)>, CoreError> {
    let mut found = Vec::new();
    for (rule, version) in all {
        if let Some(because) = goes_for(rule, who) {
            let told = RuleTold {
                id: rule.id,
                words: rule.words.clone(),
                because: because.clone(),
                whom: in_words(conn, because)?,
            };
            found.push((told, *version));
        }
    }
    // The order of `RuleFor` puts the nearest last. The oldest comes first within each.
    found.sort_by(|(a, _), (b, _)| (&a.because, a.id).cmp(&(&b.because, b.id)));
    Ok(found)
}

/// For whoever is told. A project goes by its number: somebody outside can have named it.
fn in_words(conn: &Connection, whom: &RuleFor) -> Result<String, CoreError> {
    Ok(match whom {
        RuleFor::Everybody => "for every agent".into(),
        RuleFor::Family(name) => format!("for every {name} agent"),
        RuleFor::Model(name) => format!("for agents that use {name}"),
        RuleFor::Team(id) => format!("for the team {}", crate::claims::team_prefix(conn, *id)?),
        RuleFor::Project(id) => format!("for work in project {id}"),
        RuleFor::Crew(_) => "for you alone".into(),
    })
}

// ---- What is said ----

// Statements and no orders: that is what the makers of hooks ask for.
const BEFORE: &str = "These are the owner’s own words. Each rule says when it applies. \
                      If rules conflict, the rule listed last takes priority.";

fn one(rule: &RuleTold) -> String {
    let words = quoted("", &rule.words);
    format!("Rule {}, {}:\n{words}", rule.id, rule.whom)
}

fn full_text(said: &[String]) -> String {
    if said.is_empty() {
        String::new()
    } else {
        crate::brief::shown_safely(&format!("{BEFORE}\n{}", said.join("\n")))
    }
}

fn all_of(conn: &Connection, who: &WhoGets) -> Result<RulesTold, CoreError> {
    let rules: Vec<_> = those_for(conn, &live(conn)?, who)?
        .into_iter()
        .map(|(told, _)| told)
        .collect();
    let said: Vec<_> = rules.iter().map(one).collect();
    let not_at_start =
        u32::try_from(fitting(&said).iter().filter(|goes| !**goes).count()).unwrap_or(u32::MAX);
    Ok(RulesTold {
        rules,
        text: full_text(&said),
        not_at_start,
        last_model: who.model.clone().filter(|_| who.is_last_model),
    })
}

/// Which go along with one reply. A short one still goes when a long one before it didn't.
fn fitting(said: &[String]) -> Vec<bool> {
    let mut left = AT_ONCE;
    let goes = said.iter().map(|text| {
        let rest = left.checked_sub(text.chars().count());
        left = rest.unwrap_or(left);
        rest.is_some()
    });
    goes.collect()
}

/// For the brief of an issue: each rule that counts there, for its part "How to work here".
pub(crate) fn in_the_brief(conn: &Connection, who: &WhoGets) -> Result<Vec<String>, CoreError> {
    let rules = those_for(conn, &live(conn)?, who)?;
    Ok(rules
        .iter()
        .map(|(rule, _)| format!("From the owner. {}", one(rule)))
        .collect())
}

/// What a shift hasn't heard: each rule with its version, or 0 if it is over, and the words.
#[derive(Default)]
pub(crate) struct Unheard {
    pub rules: Vec<(i64, i64)>,
    pub line: String,
}

/// Nothing in it if there is nothing new.
pub(crate) fn unheard(
    conn: &Connection,
    crew: i64,
    session: Option<&str>,
    answer: Option<&str>,
) -> Result<Unheard, CoreError> {
    let Some(session) = session else {
        return Ok(Unheard::default());
    };
    // Every reply asks this, and there may never have been a rule.
    let any: bool = conn
        .prepare_cached("SELECT EXISTS(SELECT 1 FROM house_rules)")?
        .query_row([], |r| r.get(0))?;
    if !any {
        return Ok(Unheard::default());
    }
    let heard: BTreeMap<i64, i64> = conn
        .prepare_cached(
            "SELECT rule_id, version FROM house_rules_heard WHERE session_id = ?1 AND version > 0",
        )?
        .query_map([session], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?;
    let all = live(conn)?;
    let count = those_for(conn, &all, &WhoGets::at_work(conn, crew, Some(session))?)?;
    let (mut rules, mut said) = (Vec::new(), Vec::new());
    for (rule, version) in &count {
        let text = one(rule);
        match heard.get(&rule.id) {
            Some(known) if known == version => continue,
            Some(known) => {
                // Only the owner's words are news: not that it is for somebody else too.
                if words_of(conn, *known)?.as_deref() == Some(rule.words.as_str()) {
                    continue;
                }
                said.push(format!("The owner changed this rule. {text}"));
            }
            None if heard.is_empty() => said.push(text),
            None => said.push(format!(
                "This rule from the owner now applies to you. {text}"
            )),
        }
        rules.push((rule.id, *version));
    }
    let mut over = Vec::new();
    for (&id, &known) in &heard {
        let counts = count.iter().any(|(rule, _)| rule.id == id);
        // One that is as it was only goes with an issue that the agent hasn't got any more.
        let same = |(rule, now): &(HouseRule, i64)| rule.on && rule.id == id && *now == known;
        if !counts && !all.iter().any(same) {
            rules.push((id, 0));
            over.push(id.to_string());
        }
    }
    let mut lines = Vec::new();
    // The owner may have changed a rule since the answer to `non rules` was made.
    let has_all = answer.is_some_and(|text| {
        text.starts_with(BEFORE)
            && text == full_text(&count.iter().map(|(rule, _)| one(rule)).collect::<Vec<_>>())
    });
    if !said.is_empty() && !has_all {
        if heard.is_empty() {
            lines.push(BEFORE.to_owned());
        }
        let goes = fitting(&said);
        let out = goes.iter().filter(|goes| !**goes).count();
        // What is left out stays unheard, so it comes with a later reply. One that is too long
        // for any reply is only in `non rules`, and that has been said then.
        let mut each = said.iter().zip(&goes);
        rules.retain(|_| {
            each.next()
                .is_none_or(|(text, goes)| *goes || text.chars().count() > AT_ONCE)
        });
        lines.extend(
            said.into_iter()
                .zip(goes)
                .filter(|one| one.1)
                .map(|one| one.0),
        );
        if out > 0 {
            let which = nonlinear_wire::counted(out, "rule");
            lines.push(format!(
                "Not enough space here for {which} from the owner. Run `non rules` to read all the rules."
            ));
        }
    }
    match over.as_slice() {
        [] => {}
        [one] => lines.push(format!("The owner’s rule {one} no longer applies to you.")),
        many => lines.push(format!(
            "The owner’s rules {} no longer apply to you.",
            many.join(", ")
        )),
    }
    Ok(Unheard {
        rules,
        line: crate::brief::shown_safely(&lines.join("\n")),
    })
}

/// Notes what a shift has heard, as far as that is still so.
pub(crate) fn heard(
    tx: &Tx,
    crew: i64,
    session: Option<&str>,
    told: &[(i64, i64)],
) -> Result<(), CoreError> {
    let told: BTreeSet<_> = told.iter().collect();
    let mut rules = unheard(tx.conn, crew, session, None)?.rules;
    rules.retain(|one| told.contains(one));
    if rules.is_empty() {
        return Ok(());
    }
    for (rule, version) in &rules {
        tx.conn.execute(
            "INSERT INTO house_rules_heard(session_id, rule_id, version) VALUES(?1, ?2, ?3)
             ON CONFLICT DO UPDATE SET version = excluded.version",
            params![session, rule, version],
        )?;
    }
    tx.event(
        "house_rule.told",
        None,
        Value::Null,
        json!({ "crew": crew, "rules": rules }),
    )?;
    Ok(())
}

/// Its program starts, or has shortened the conversation: it may know nothing of it any more.
pub(crate) fn tell_again(tx: &Tx, session: &str) -> Result<(), CoreError> {
    tx.conn.execute(
        "UPDATE house_rules_heard SET version = 0 WHERE session_id = ?1 AND version > 0",
        [session],
    )?;
    Ok(())
}

// ---- The store ----

fn read(id: i64, body: &str) -> Result<HouseRule, CoreError> {
    let mut rule: HouseRule = serde_json::from_str(body)?;
    rule.id = id;
    Ok(rule)
}

/// Those that aren't in the trash, the oldest first, each with its newest version.
fn live(conn: &Connection) -> Result<Vec<(HouseRule, i64)>, CoreError> {
    let mut statement = conn.prepare_cached(
        "SELECT id, body, version FROM house_rules WHERE trashed_at IS NULL ORDER BY id",
    )?;
    let mut rows = statement.query([])?;
    let mut all = Vec::new();
    while let Some(row) = rows.next()? {
        let rule = read(row.get(0)?, &row.get::<_, String>(1)?)?;
        all.push((rule, row.get(2)?));
    }
    Ok(all)
}

fn words_of(conn: &Connection, version: i64) -> Result<Option<String>, CoreError> {
    Ok(conn
        .prepare_cached("SELECT body ->> 'words' FROM house_rule_versions WHERE version = ?1")?
        .query_row([version], |r| r.get(0))
        .optional()?
        .flatten())
}

fn stale() -> CoreError {
    CoreError::Invalid("This rule changed. Review it and try again.".into())
}

/// Whether there is somebody or something that a rule can be for.
fn can_be_for(conn: &Connection, whom: &RuleFor) -> Result<(), CoreError> {
    let is_there = |sql: &str, id: i64| conn.query_row(sql, [id], |r| r.get::<_, bool>(0));
    let there = match whom {
        RuleFor::Everybody => true,
        RuleFor::Family(name) => {
            at_most(NAME, name, "The name of a model family", SHORTER)?;
            // It stands in a sentence that an agent reads.
            !name.trim().is_empty() && !name.contains(char::is_control)
        }
        RuleFor::Model(name) => is_a_models_name(name),
        RuleFor::Team(id) => is_there(
            "SELECT EXISTS(SELECT 1 FROM teams WHERE id = ?1 AND trashed_at IS NULL)",
            *id,
        )?,
        RuleFor::Project(id) => is_there(
            "SELECT EXISTS(SELECT 1 FROM projects WHERE id = ?1 AND trashed_at IS NULL)",
            *id,
        )?,
        RuleFor::Crew(id) => is_there(
            "SELECT EXISTS(SELECT 1 FROM crew WHERE id = ?1 AND trashed_at IS NULL)",
            *id,
        )?,
    };
    if there {
        return Ok(());
    }
    Err(CoreError::Invalid(
        "A choice under “For” is no longer available. Choose again.".into(),
    ))
}

fn save(tx: &Tx, from: Option<&HouseRule>, to: &HouseRule) -> Result<i64, CoreError> {
    let all = live(tx.conn)?;
    let now = all.iter().map(|(rule, _)| rule).find(|one| one.id == to.id);
    if (to.id == 0) != from.is_none() || now != from {
        return Err(stale());
    }
    let mut to = to.clone();
    to.words = to.words.trim().to_owned();
    if to.words.is_empty() {
        return Err(CoreError::Invalid("Write the rule first.".into()));
    }
    at_most(LONG, &to.words, "A rule", SHORTER)?;
    to.is_for.sort();
    to.is_for.dedup();
    // Every agent is all of them.
    if to.is_for.first() == Some(&RuleFor::Everybody) {
        to.is_for = vec![RuleFor::Everybody];
    }
    if to.is_for.is_empty() {
        return Err(CoreError::Invalid("Choose who the rule is for.".into()));
    }
    // One that has gone since doesn't keep the owner from changing the words.
    for whom in &to.is_for {
        if from.is_none_or(|from| !from.is_for.contains(whom)) {
            can_be_for(tx.conn, whom)?;
        }
    }
    if from == Some(&to) {
        return Ok(to.id);
    }
    if to.id == 0 {
        tx.conn
            .execute("INSERT INTO house_rules(body, version) VALUES('{}', 0)", [])?;
        to.id = tx.conn.last_insert_rowid();
    }
    let body = serde_json::to_string(&to)?;
    tx.conn.execute(
        "INSERT INTO house_rule_versions(rule_id, body, at) VALUES(?1, ?2, ?3)",
        params![to.id, body, tx.now],
    )?;
    tx.conn.execute(
        "UPDATE house_rules SET body = ?2, version = ?3 WHERE id = ?1",
        params![to.id, body, tx.conn.last_insert_rowid()],
    )?;
    let side = |one: &HouseRule| json!({ "house_rule": one.id, "words": one.words, "value": one });
    tx.event(
        "house_rule.save",
        None,
        from.map_or(Value::Null, side),
        side(&to),
    )?;
    Ok(to.id)
}

pub(crate) fn take_back(tx: &Tx, event: &crate::undo::Event) -> Result<String, CoreError> {
    let from: HouseRule = serde_json::from_value(event.after["value"].clone())?;
    if event.before.is_null() {
        if !live(tx.conn)?.iter().any(|(rule, _)| *rule == from) {
            return Err(stale());
        }
        let item = Binned::numbered(tx.conn, TrashKind::HouseRule, from.id)?.outside(tx.conn)?;
        crate::trash::put_in(tx, &item, None)?;
        return Ok("Moved the rule to Trash.".into());
    }
    save(
        tx,
        Some(&from),
        &serde_json::from_value(event.before["value"].clone())?,
    )?;
    Ok("Restored the rule.".into())
}
