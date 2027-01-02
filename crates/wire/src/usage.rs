//! What the page "Usage and stats" shows: how full the AI plans are, the tokens that were
//! counted, and the work that was done.
//!
//! Nothing here ranks anybody. Whoever is in the crew stands in the crew's order.

use serde::{Deserialize, Serialize};

use crate::{AiProgram, Ms};

/// Somebody of the crew, as much as a face and a name need.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Agent {
    pub id: i64,
    pub name: String,
    pub portrait: Option<String>,
}

// Amounts use the same millionths as the reported balance. Never exchange currencies.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct Money {
    pub currency: String,
    pub micros: u64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum TellAt {
    Used {
        percent: u8,
        allowance: Option<String>,
    },
    Left {
        amount: Money,
    },
    LeftCredits {
        credits: f64,
    },
    Spent {
        amount: Money,
    },
    OfLimit {
        percent: u8,
    },
    FullAgain,
    MuchLeft {
        percent: u8,
        before: Ms,
    },
}

// ---- AI plans ----

/// One limit of a plan as its program says it, such as "This week, all models".
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Limit {
    pub name: String,
    /// In percent. Can be more than 100.
    pub used: f64,
    /// How long it goes on for, in minutes. `null` if the program didn't say.
    pub window: Option<u32>,
    /// When it begins again. `null` if the program didn't say.
    pub full_again: Option<Ms>,
}

/// The same, with what follows from how fast it was used.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct LimitView {
    pub name: String,
    /// In percent. Can be more than 100.
    pub used: f64,
    /// When it begins again. `null` if the program didn't say.
    pub full_again: Option<Ms>,
    /// When it is used up if it goes on as in the last hours. Only if that can be told, and
    /// only if it is before `full_again`.
    pub runs_out: Option<Ms>,
}

/// What an account's program said last about its limits.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct KnownLimits {
    /// When it said so.
    pub at: Ms,
    /// In the order of their names.
    pub limits: Vec<LimitView>,
}

/// Each limit counts by itself, even when several cover the same model.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Allowance {
    pub name: String,
    pub models: ForModels,
    pub left: AllowanceLeft,
    /// Length in minutes, if the program says.
    pub window: Option<u32>,
    pub starts_anew: Option<Ms>,
    pub holds: AllowanceHolds,
    pub costs_money: bool,
    pub runs_out: Option<Ms>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum AllowanceHolds {
    Together,
    After,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum ForModels {
    All,
    Families(Vec<String>),
    Named(Vec<String>),
    Free,
}

impl ForModels {
    pub fn covers(&self, model: &str, family: &str, free: bool) -> bool {
        match self {
            Self::All => true,
            Self::Families(names) => names.iter().any(|name| name.eq_ignore_ascii_case(family)),
            Self::Named(names) => names.iter().any(|name| name.eq_ignore_ascii_case(model)),
            Self::Free => free,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum AllowanceLeft {
    Percent(f64),
    /// Millionths of a dollar.
    Money {
        left: u64,
        of: Option<u64>,
    },
    /// Some programs count credits without saying how many make a dollar.
    Credits(f64),
    Requests {
        left: u32,
        of: u32,
    },
    NotKnown(NotKnownWhy),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum NotKnownWhy {
    NotTold,
    NoAnswer(String),
    Stale,
    UsedModel,
    PaidKey,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct KnownAllowances {
    pub at: Ms,
    pub allowances: Vec<Allowance>,
}

impl From<Limit> for Allowance {
    fn from(limit: Limit) -> Self {
        Self {
            name: limit.name,
            models: ForModels::All,
            left: AllowanceLeft::Percent(if limit.used > 100.0 && limit.used.is_finite() {
                0.0
            } else {
                100.0 - limit.used
            }),
            window: limit.window,
            starts_anew: limit.full_again,
            holds: AllowanceHolds::Together,
            costs_money: false,
            runs_out: None,
        }
    }
}

impl AllowanceLeft {
    /// No ratio for a balance whose original size isn't known.
    #[allow(clippy::cast_precision_loss)]
    pub fn fraction(&self) -> Option<f64> {
        match *self {
            Self::Percent(left) => Some(left / 100.0),
            Self::Money { left, of: Some(of) } if of > 0 => Some(left as f64 / of as f64),
            Self::Requests { left, of } if of > 0 => Some(f64::from(left) / f64::from(of)),
            Self::Money { left: 0, .. } | Self::Credits(0.0) | Self::Requests { left: 0, .. } => {
                Some(0.0)
            }
            _ => None,
        }
    }

    fn passes(&self, share: u8) -> bool {
        match *self {
            Self::Credits(left) => left > 0.0,
            Self::Money { left, of: None } => left > 0,
            _ => self
                .fraction()
                .is_some_and(|left| left > f64::from(100_u8.saturating_sub(share)) / 100.0),
        }
    }
}

/// Compare windows only after checking the owner's share of each one.
#[allow(clippy::cast_precision_loss)]
pub fn room_for_time_left(one: &Allowance, now: Ms) -> Option<f64> {
    let left = one.starts_anew?.checked_sub(now)?;
    let window = one.window?;
    if left <= 0 || window == 0 {
        return None;
    }
    Some(one.left.fraction()? * f64::from(window) * 60_000.0 / left as f64)
}

#[derive(Debug, Clone, PartialEq)]
pub enum MayBegin {
    Yes {
        tightest: Allowance,
        score: Option<f64>,
        costs_money: bool,
    },
    NoRoom {
        allowance: String,
        left: AllowanceLeft,
        starts_anew: Option<Ms>,
    },
    WouldCost {
        allowance: String,
        starts_anew: Option<Ms>,
    },
    NotTold,
    NoAnswer(String),
}

/// A full window blocks only the models it covers. Credit is a way to go on, never
/// another limit on work included in the plan.
pub fn may_begin(
    allowances: &[Allowance],
    model: &str,
    family: &str,
    free: bool,
    share: u8,
    paid_on: bool,
    now: Ms,
) -> MayBegin {
    let covers = |one: &&Allowance| one.models.covers(model, family, free);
    let together = allowances
        .iter()
        .filter(covers)
        .filter(|one| one.holds == AllowanceHolds::Together);
    let paid = !together.clone().any(|one| !one.costs_money);
    let mut tightest = None;
    let mut score = None;
    let mut not_told = false;
    let mut failed = None;
    let mut no_answer = None;
    for one in together.filter(|one| one.costs_money == paid) {
        if one.starts_anew.is_some_and(|at| at <= now) {
            no_answer.get_or_insert("The allowance reset. Refresh usage.");
            continue;
        }
        if let AllowanceLeft::NotKnown(why) = &one.left {
            let reason = match why {
                NotKnownWhy::NotTold => {
                    not_told = true;
                    continue;
                }
                NotKnownWhy::NoAnswer(why) => why,
                NotKnownWhy::Stale => "Usage data is out of date.",
                NotKnownWhy::UsedModel => {
                    "Checking usage used a model, so Nonlinear stopped checking."
                }
                NotKnownWhy::PaidKey => "This account uses a paid key.",
            };
            no_answer.get_or_insert(reason);
            continue;
        }
        if !one.left.passes(share) {
            failed.get_or_insert(one);
        }
        let room = room_for_time_left(one, now);
        if tightest.is_none() || room.is_some_and(|r| r < score.unwrap_or(f64::INFINITY)) {
            tightest = Some(one);
            score = room;
        }
    }
    let would_cost = |one: &Allowance| MayBegin::WouldCost {
        allowance: one.name.clone(),
        starts_anew: one.starts_anew,
    };
    if let Some(one) = failed {
        let after = allowances.iter().filter(covers).find(|other| {
            other.holds == AllowanceHolds::After
                && other.costs_money
                && other.starts_anew.is_none_or(|at| at > now)
                && other.left.passes(share)
        });
        if !paid && let Some(after) = after {
            if !paid_on {
                return would_cost(one);
            }
            return MayBegin::Yes {
                tightest: after.clone(),
                score: room_for_time_left(after, now),
                costs_money: true,
            };
        }
        return MayBegin::NoRoom {
            allowance: one.name.clone(),
            left: one.left.clone(),
            starts_anew: one.starts_anew,
        };
    }
    // A window known to be full settles it even when another one hasn't answered.
    if let Some(why) = no_answer {
        return MayBegin::NoAnswer(why.into());
    }
    match tightest {
        Some(one) if paid && !paid_on => would_cost(one),
        Some(one) => MayBegin::Yes {
            tightest: one.clone(),
            score,
            costs_money: paid,
        },
        None if not_told => MayBegin::NotTold,
        None => MayBegin::NoAnswer("This model's allowance is unknown.".into()),
    }
}

const MINUTE: Ms = 60_000;
const HOUR: Ms = 60 * MINUTE;
/// How far back the speed is taken from: the last hours, and nothing else. A whole day has long
/// pauses in it. Whatever is too slow to be seen in these few hours hardly runs out within a
/// week.
pub const LOOK_BACK: Ms = 3 * HOUR;
/// With less than this nobody can tell a speed: readings, the time between them, and how much
/// was used meanwhile, in percent. The programs say whole percents, so one more can be next to
/// nothing.
const READINGS: usize = 3;
const APART: Ms = 30 * MINUTE;
const GREW: f64 = 2.0;
/// A newest reading that is older than this says nothing about now.
pub const OLD: Ms = HOUR;
/// So much less used than before isn't a number that was rounded. The limit has begun again.
const FELL: f64 = 1.0;

/// What a program said once about one limit.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Reading {
    /// In percent.
    pub used: f64,
    /// When it begins again, if the program said so.
    pub full_again: Option<Ms>,
    pub at: Ms,
}

/// When a limit is used up, if it goes on being used as fast as in the last three hours. Nothing
/// if it begins again before that, if hardly anything of it was used in these hours, if it is
/// used up already, and whenever there is too little to tell. The readings are those of one
/// limit, in any order.
pub fn runs_out(readings: &[Reading], now: Ms) -> Option<Ms> {
    let known = |one: &&Reading| one.used.is_finite() && one.at <= now;
    let mut readings: Vec<&Reading> = readings.iter().filter(known).collect();
    readings.sort_by_key(|one| one.at);
    let last = *readings.last()?;
    let is_over = last.full_again.is_some_and(|again| again <= now);
    if now - last.at > OLD || last.used >= 100.0 || is_over {
        return None;
    }
    // Only since it began the last time.
    let began = readings
        .windows(2)
        .rposition(|two| began_again(two[0], two[1]))
        .map_or(0, |before| before + 1);
    let since = &readings[began..];
    let from = since.partition_point(|one| one.at < last.at - LOOK_BACK);
    let seen = &since[from..];
    let first = *seen.first()?;
    let (grew, took) = (last.used - first.used, last.at - first.at);
    if seen.len() < READINGS || took < APART || grew < GREW {
        return None;
    }
    #[allow(clippy::cast_precision_loss, clippy::cast_possible_truncation)]
    let left = ((100.0 - last.used) / grew * took as f64) as Ms;
    // By the last reading it can be over already. Nobody has said so yet.
    let at = last.at.saturating_add(left).max(now + MINUTE);
    last.full_again.is_none_or(|again| at < again).then_some(at)
}

fn began_again(before: &Reading, after: &Reading) -> bool {
    after.used < before.used - FELL || before.full_again.is_some_and(|again| again <= after.at)
}

/// How full the plan of an account is, as far as Nonlinear knows.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct AccountLimits {
    /// As in `AccountView.id`: `null` is the program's usual sign-in.
    pub account: Option<i64>,
    /// What a crew member's `account` names.
    pub name: String,
    pub program: AiProgram,
    /// The model family of whoever runs on it, such as "Claude".
    pub family: String,
    /// `null`: its program has never said anything about its limits.
    pub known: Option<KnownAllowances>,
    // The program is here and this copy can ask it.
    pub can_ask: bool,
    pub is_asking: bool,
}

// ---- Tokens ----

/// A folder whose session files are read when tokens are counted.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct SessionFolder {
    /// By the name that people know, such as "Claude".
    pub program: String,
    /// With `~` for the owner's home folder.
    pub folder: String,
}

/// The known part of a group. None means there was nothing we could price.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct TokenPrice {
    pub micros: i64,
    pub partial: bool,
}

/// Charges reported or estimated for chats on keys, in millionths of a dollar.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct KeySpend {
    pub reported: i64,
    pub estimated: i64,
    pub unknown: i64,
}

/// How much was read and written.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Counts {
    /// What was new to the model: also what it was told to keep for the next time.
    pub read: i64,
    pub written: i64,
    /// Text kept from a moment before.
    pub read_again: i64,
    pub sessions: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub would_have_cost: Option<TokenPrice>,
}

/// What was read and written on one day.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct TokenDay {
    /// Such as `2026-12-27`, where the Mac was when it was counted.
    pub day: String,
    /// Read and written, without what was read again. `null`: nobody knows how much it was or
    /// whether there was anything at all on that day, which isn't the same as 0. For today it's
    /// what was found so far, by the last look.
    pub tokens: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub would_have_cost: Option<TokenPrice>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct AgentTokens {
    pub agent: Agent,
    /// The one that read and wrote the most for it, as its program writes the name.
    pub model: Option<String>,
    /// `null`: it was on shift, but nothing that was counted can be told to be its own.
    pub counts: Option<Counts>,
}

/// What a program read and wrote.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ProgramTokens {
    pub program: AiProgram,
    /// Of Claude it is never all. The page has to say so wherever these are shown: "Claude Code
    /// also uses a small model for side jobs. That isn't in these numbers." The program writes
    /// down only how much that was in a whole session, and not on which day.
    pub counts: Counts,
    /// The first day that is known of it, whatever span is asked for. Programs take their
    /// old files away, so before that day there may have been more.
    pub since: Option<String>,
    /// So many lines of its files had a form that Nonlinear doesn't know. They aren't
    /// counted, so its numbers can be too low.
    pub not_understood: i64,
    /// So many of its files and folders couldn't be read, and aren't counted either. A folder on
    /// a disk that isn't connected is one of them.
    pub not_read: i64,
    /// The same by account. Together they read and wrote as much as `counts` says. First every
    /// account of this program that there is now, in the order in which accounts are listed, also
    /// if nothing was read on it. Behind them those that were removed, if there is something of
    /// theirs.
    pub accounts: Vec<AccountTokens>,
}

/// What was read and written on an account.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct AccountTokens {
    /// As in `AccountView.id`: `null` is the program's usual sign-in.
    pub account: Option<i64>,
    /// What it is called now. `null`: the owner has removed it, and what was counted stays.
    pub name: Option<String>,
    /// A session that went on in the folder of another account counts for both. So the sessions
    /// of all accounts together can be more than those of the program.
    pub counts: Counts,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ProjectTokens {
    pub id: Option<i64>,
    pub name: Option<String>,
    pub counts: Counts,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ModelTokens {
    /// As the program writes it. `null`: it didn't say, or not in a way that can be shown.
    pub name: Option<String>,
    pub counts: Counts,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct IssueTokens {
    pub id: String,
    pub title: String,
    pub status_kind: String,
    /// Who had it while that was read and written, in the crew's order.
    pub agents: Vec<Agent>,
    /// Read and written, without what was read again.
    pub tokens: i64,
    pub sessions: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub would_have_cost: Option<TokenPrice>,
}

/// The issues that aren't listed one by one.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct OtherTokens {
    /// How many issues that are.
    pub issues: i64,
    // How many more can be shown by name. The rest are in the trash.
    pub more: i64,
    pub tokens: i64,
    pub sessions: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub would_have_cost: Option<TokenPrice>,
}

/// What was read and written while nobody had claimed anything in that session.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct NoIssueTokens {
    pub tokens: i64,
    pub sessions: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub would_have_cost: Option<TokenPrice>,
}

/// What tokens would have cost, as far as their price is known.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct WouldCost {
    /// In millionths of a dollar. None if every price is missing.
    pub micros: Option<i64>,
    /// The models of which some isn't in that, because its price isn't known. `null` is one
    /// whose name nobody said.
    pub without: Vec<Option<String>>,
    pub partial: bool,
}

/// How far the first look at the old session files has got.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct FilesRead {
    pub read: i64,
    /// How many there are.
    pub of: i64,
}

/// What was read and written on some days. By day, by program and by model it
/// comes to the same sum, and so it does by agent together with `no_agent`, and by issue
/// together with `other_issues` and `no_issue`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Tokens {
    /// Whether the owner has turned counting on. What was counted before stays.
    pub is_counting: bool,
    /// What this is about: from when to when. Each day counts as a whole, the last one until
    /// now if it is today.
    pub from: Ms,
    pub to: Ms,
    /// The oldest first, and none left out.
    pub days: Vec<TokenDay>,
    /// In the crew's order. Behind them those who are retired, if there is something of theirs.
    pub agents: Vec<AgentTokens>,
    /// What nobody of the crew read and wrote, or nobody that can be told: the owner's own
    /// sessions are among it.
    pub no_agent: Option<Counts>,
    pub programs: Vec<ProgramTokens>,
    /// Whose files are read, by the names that people know: "Claude" and "Codex".
    pub counted_programs: Vec<String>,
    /// The ones with the most first.
    pub models: Vec<ModelTokens>,
    /// The ones with the most, those first.
    pub issues: Vec<IssueTokens>,
    /// All others, and those in the trash.
    pub other_issues: Option<OtherTokens>,
    pub no_issue: Option<NoIssueTokens>,
    /// The same number of calendar days immediately before these.
    pub previous: Vec<TokenDay>,
    pub spent: KeySpend,
    /// Company, page, effective day and (for a public list) model.
    pub sources: Vec<(String, String, String, Option<String>)>,
    /// None if nothing was counted.
    pub would_have_cost: Option<WouldCost>,
    /// Old files are still being read, so the numbers grow.
    pub is_reading: bool,
    /// How far that is. `null` if nothing old is being read, or if nobody has looked yet how
    /// many files there are.
    pub files: Option<FilesRead>,
    pub projects: Vec<ProjectTokens>,
    // First prices applied to usage before their list was checked.
    pub earlier_prices: Vec<String>,
}

// ---- Work ----

/// A number, and the issues behind it.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Behind {
    pub count: i64,
    /// By team and number, each once. So there can be fewer than `count`, which counts times
    /// where it says so.
    pub issues: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct WorkDay {
    /// Such as `2026-12-27`, where the Mac is now.
    pub day: String,
    pub finished: Behind,
    pub opened: Behind,
}

/// How long one thing took.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Took {
    pub id: String,
    pub title: String,
    pub took: Ms,
}

/// How long several things took.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct HowLong {
    /// Half of them took no longer than this.
    pub half: Ms,
    /// How many there were, and the issues that they are about.
    pub of: Behind,
    /// The longest first, five at most.
    pub longest: Vec<Took>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct AgentStats {
    pub agent: Agent,
    /// What it had claimed to work on last, and finished.
    pub finished: Behind,
    /// Those that it gave a verdict on.
    pub checked: Behind,
    /// Its own work that a check sent back.
    pub sent_back: Behind,
    /// How long it had an issue, to work on or to check. With several at once that time
    /// counts once. Time in which the Mac slept doesn't count.
    pub at_work: Ms,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ProjectStats {
    pub id: i64,
    pub team: String,
    pub name: String,
    pub color: Option<String>,
    /// Open right now, whatever span is asked for.
    pub open: Behind,
    pub finished: Behind,
    /// Open right now, and due before today.
    pub overdue: Behind,
    /// The time of all agents together that had one of its issues.
    pub at_work: Ms,
}

/// How long an issue was stuck.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Lasted {
    pub id: String,
    pub title: String,
    pub lasted: Ms,
}

/// How often somebody was stuck.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct StuckTimes {
    /// `count` is how many times. An issue can be stuck several times.
    pub times: Behind,
    /// The longest one, until now if it still is.
    pub longest: Option<Lasted>,
}

/// What became of the checks.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Checks {
    /// The first check that they ever had passed.
    pub passed: Behind,
    /// Those that were sent back at least once.
    pub sent_back: Behind,
    /// Those that wait for a check right now, whatever span is asked for.
    pub open: Behind,
}

/// What was done from one moment to another. Nothing that is in the trash counts.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct WorkStats {
    /// What the numbers are about: from this moment on, and up to that one. If everything
    /// was asked for, this is where the first day begins.
    pub from: Ms,
    pub to: Ms,
    /// The oldest first, and none left out.
    pub days: Vec<WorkDay>,
    /// Done then, and still done. One that is canceled or a duplicate isn't finished.
    pub finished: Behind,
    pub opened: Behind,
    /// How many were open at `from` and at `to`, by what their statuses were then. These two say
    /// whether the pile got bigger: what is canceled leaves it too and isn't in `finished`, and
    /// what is opened again comes back to it.
    pub open_before: i64,
    pub open_after: i64,
    /// In the crew's order. Behind them those who are retired, if they did something.
    pub agents: Vec<AgentStats>,
    /// By team and name. Those on which there was nothing to do and nothing is open are left
    /// out.
    pub projects: Vec<ProjectStats>,
    /// How long questions waited until the owner answered. `null`: none was answered in this
    /// time. That doesn't say that none was asked.
    pub waited: Option<HowLong>,
    /// From the first time that somebody claimed an issue until it was done, nights and
    /// pauses included. `null`: none was claimed and finished.
    pub took: Option<HowLong>,
    pub stuck: StuckTimes,
    pub checks: Checks,
}
