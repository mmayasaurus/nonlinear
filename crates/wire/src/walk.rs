//! A walk: the guided way to connect one thing, as data. Each one is a JSON file. So putting a
//! step right changes no code.
//!
//! **How its texts are written.** Two things in them are more than words, because the page shows
//! them in another way. The first sentence of what a step does is its name: "Paste the key." And
//! so is the first sentence of what a failure says. What stands between two backticks, such as
//! the name of a program, is shown as it has to be typed. In `gets` and `costs` a new line begins
//! what can be said more quietly.
//!
//! **A name that somebody gave at a company** always comes from [`named_there`]: in what a look
//! found, in why it can't tell, and in what Nonlinear would do. Between its backticks it stands
//! apart from our own words, whatever it says.
//!
//! Nothing here can hold a secret. Where a step asks for one, the app draws the field, and the
//! page only learns whether something was pasted.

use serde::{Deserialize, Serialize};

use crate::text::{Hidden, as_seen, hidden_in, is_hidden};

/// A day as the core keeps it: "2026-12-28".
pub type Date = String;

/// The guided way to connect one thing.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct Walk {
    pub id: String,
    /// What it does, as one would press it: "Set up Example Cloud".
    pub title: String,
    /// The chapter of the setup that it stands in.
    pub chapter: Chapter,
    /// Whose service it is, by the name that people know. None if it is nobody's.
    pub company: Option<String>,
    pub gets: String,
    pub costs: String,
    /// What to have at hand before the first step.
    pub have_ready: Vec<String>,
    /// How long it takes. Only once somebody has measured it.
    pub minutes: Option<u32>,
    /// What has to work before, by walk: one out of each list.
    pub first: Vec<Vec<String>>,
    pub steps: Vec<Step>,
    /// Other walks to the same end.
    pub beside: Vec<String>,
    pub away: Away,
    /// The day on which somebody last went through all of it. None: not tried yet.
    pub went_through: Option<Date>,
}

/// One thing to do.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct Step {
    pub id: String,
    /// Its name as the first sentence, and then what one does.
    pub does: String,
    /// What one should see once it is done.
    pub see: String,
    /// The button that opens exactly the right place.
    pub go: Option<Go>,
    /// What that button says: "Open your keys at Example Cloud". Without it, it says only whose
    /// page it opens.
    pub go_says: Option<String>,
    /// What to do if their page looks different by now: other names, another way there.
    pub different: Option<String>,
    /// The name of a small picture that the page has.
    pub picture: Option<String>,
    pub asks: Vec<Ask>,
    pub check: StepCheck,
    /// The name of what Nonlinear can do here in place of the person.
    pub can_do: Option<String>,
    /// What can go wrong. The last one is "other".
    pub fails: Vec<Fail>,
}

/// Where a button leads.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum Go {
    /// A page on the internet. `https` only.
    Page(String),
    /// The Mac's own settings.
    Mac(MacPane),
    /// A screen of ours, from the first `/` on.
    Here(String),
}

/// A page of the Mac's own settings that the app can open.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum MacPane {
    /// Notifications, at the page of Nonlinear.
    Notices,
}

/// Something that a step has to know from the person.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct Ask {
    /// No two in one walk have the same.
    pub id: String,
    pub name: String,
    pub form: AskForm,
    /// What has to be so about it, in a few words: "Needs Program Scripts, Edit".
    pub needs: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum AskForm {
    Line,
    /// One of these. None at all if only a look can find out which there are.
    Choice(Vec<String>),
    Folder,
    /// The app draws the field for it, and the page never has what is typed.
    Secret,
}

/// How it is known that a step is done.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum StepCheck {
    /// The name of a check in the code.
    Looks(String),
    /// Why nobody but the person can know.
    YouSay(String),
}

/// What it says if a check failed in this way.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct Fail {
    pub kind: String,
    /// What came back, in plain words. The first sentence says it all: "It refused this key."
    pub words: String,
    pub probably: String,
    pub try_first: String,
}

/// How the connection is taken away again.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct Away {
    /// What ends here.
    pub ends: String,
    /// What stays at the company.
    pub stays: String,
    /// Where it can be taken away there, too.
    pub go: Option<Go>,
    /// As in `Step`.
    pub go_says: Option<String>,
    /// What one does there.
    pub does: String,
}

/// A name that somebody gave at a company, to put into a text of ours: between backticks, and with
/// nothing in it that ends them, breaks the line, turns the writing around or hides words.
pub fn named_there(name: &str) -> String {
    let mut words = name.to_owned();
    // Taking one sign out can leave the next beside a different letter. As for chat names,
    // stop after a few tries even if each one takes out just one sign.
    for round in 1..=4 {
        let plain: String = hidden_in(&format!("`{words}"))
            .into_iter()
            .filter_map(|(c, why)| match why {
                Some(Hidden::Control) => Some(' '),
                None if c != '`' && !is_hidden(c) => Some(c),
                _ => None,
            })
            .collect();
        let next = plain.split_whitespace().collect::<Vec<_>>().join(" ");
        if next == words {
            break;
        }
        words = if round == 4 { as_seen(&next) } else { next };
    }
    let shown = if words.is_empty() { "?" } else { &words };
    format!("`{shown}`")
}

/// What a look at a step found.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum CheckSaid {
    /// Really tried, and it works. `found`: what was seen, in our own words. A name of theirs in
    /// it comes from `named_there`.
    Works { found: String },
    /// Nothing is wrong. It hasn't been done yet.
    NotYet,
    Failed {
        /// One of the step's `fails`, or something else: then its "other" counts.
        kind: String,
        /// The company's own words, whole. Outside text.
        theirs: Option<String>,
    },
    /// Why nobody can tell, in our own words. A name of theirs in it comes from `named_there`.
    CantTell(String),
}

/// A part of the setup, of which each walk is in one.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum Chapter {
    You,
    AiAccounts,
    Agents,
    MayDo,
    FirstJob,
    IfWrong,
    Projects,
    OldThings,
    HowWork,
    Tools,
    ModelsHere,
    Tells,
    MacAsks,
    Phone,
    People,
    Saved,
    Backups,
    Leaves,
    Money,
    WhereThings,
    Finding,
}
