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
    pub known: Option<KnownLimits>,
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
}

/// The issues that aren't listed one by one.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct OtherTokens {
    /// How many issues that are.
    pub issues: i64,
    pub tokens: i64,
    pub sessions: i64,
}

/// What was read and written while nobody had claimed anything in that session.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct NoIssueTokens {
    pub tokens: i64,
    pub sessions: i64,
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
    /// Old files are still being read, so the numbers grow.
    pub is_reading: bool,
    /// How far that is. `null` if nothing old is being read, or if nobody has looked yet how
    /// many files there are.
    pub files: Option<FilesRead>,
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
