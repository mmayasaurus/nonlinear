//! Before a window closes, and before the app ends, each page is asked whether it may go. A page
//! can't call the app, so the app asks with an event and reads the answer from what it gave.
//! `leave` in web/src/store/store.ts answers it.
//!
//! What was looked up for this, in tao 0.38, Tauri 2.13 and Apple's pages:
//!
//! - **A window.** At the red button and ⌘W, tao always says no to AppKit (`windowShouldClose:`)
//!   and tells Tauri. Tauri throws the window away at once, with its page, unless the close is
//!   prevented in that same call. A page gets no moment of its own. So the app prevents it, asks,
//!   and closes the window itself when the page is done.
//! - **The app.** AppKit asks `applicationShouldTerminate:` at ⌘Q, at "Quit" in the Dock, and
//!   when the owner logs out or shuts the Mac down. "No" ends the logout too. The Mac gives up
//!   on a logout by itself if an app says nothing for 45 seconds.
//! - **The answer.** The web view gives back what a script says at once, and waits for no
//!   promise. Of a page that hasn't loaded, nothing ever comes back. So the app asks again until
//!   the page is done.

use std::collections::BTreeMap;
use std::time::{Duration, Instant};

use serde_json::json;
use tokio::task::JoinSet;

/// A function of the page that asks, and gives back what was answered.
const ASKS: &str = include_str!("leaving.js");

/// How long a page has to get everything saved. After that its window stays.
pub const LONGEST: Duration = Duration::from_secs(2);
/// How long is waited before a page is asked again.
pub const AGAIN: Duration = Duration::from_millis(50);
/// How long the drafts have to get there when the app ends all the same.
pub const LAST: Duration = Duration::from_secs(1);
/// How soon a second Quit or close goes through.
pub const RIGHT_AFTER: Duration = Duration::from_secs(60);

/// What a page is told.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum How {
    /// Somebody wants to close it. It saves what it can.
    Begin,
    /// Is it done by now?
    Ask,
    /// It took too long, and the window stays.
    Stayed,
    /// The app ends all the same. Every text that isn't saved goes into its draft.
    Last,
}

/// What a page answers.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Said {
    /// Nothing in it is unsaved.
    Done,
    /// Something is on its way.
    Saving,
    /// Something wasn't saved, or can't be now.
    NeedsYou,
}

/// What became of asking a page whether its window may go.
pub enum Left {
    Done,
    NeedsYou,
    /// Something was on its way for too long.
    TooLong,
    /// The page said nothing.
    Silent,
}

impl Left {
    /// A backup has nothing to save. Give a slow count time to finish, but let a second
    /// close through if it is still counting. An open question always needs an answer.
    pub fn close_copy(
        &self,
        held: &mut BTreeMap<String, HeldUp>,
        label: &str,
        now: Instant,
    ) -> bool {
        let twice = silent_twice(held, label, matches!(self, Self::TooLong), now);
        match self {
            Self::Done | Self::Silent => true,
            Self::TooLong => twice,
            Self::NeedsYou => false,
        }
    }
}

/// Only a window of the stopped server is held from its last answer until it closes.
pub fn script(how: How, closing: bool) -> String {
    let how = match how {
        How::Begin => "begin",
        How::Ask => "ask",
        How::Stayed => "stayed",
        How::Last => "last",
    };
    format!("({})({}, {closing})", ASKS.trim_end(), json!(how))
}

/// A backup has its own question. Its store would always say it has nothing to save.
pub fn copy_script(how: How) -> String {
    let begin = how == How::Begin;
    format!(
        "(() => {{
        const detail = {{ begin: {begin} }}
        window.dispatchEvent(new CustomEvent('nonlinear:close-copy', {{ detail }}))
        return detail.state
    }})()"
    )
}

/// What a page said, from the JSON that the web view gives. Nothing if it can't be read.
pub fn said(answer: &str) -> Option<Said> {
    // A page without a store, such as the licenses, can close.
    match answer {
        "\"none\"" => Some(Said::Done),
        _ => from_store(answer),
    }
}

/// Going back asks only our working pages. One without a listener may still be loading.
pub fn from_store(answer: &str) -> Option<Said> {
    match answer {
        "\"done\"" => Some(Said::Done),
        "\"saving\"" => Some(Said::Saving),
        "\"needs_you\"" => Some(Said::NeedsYou),
        _ => None,
    }
}

/// What all pages say together.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum All {
    Done,
    NotYet,
    NeedsYou,
}

pub fn all(answers: impl IntoIterator<Item = Option<Said>>) -> All {
    let mut together = All::Done;
    for answer in answers {
        match answer {
            Some(Said::NeedsYou) => return All::NeedsYou,
            Some(Said::Done) => {}
            Some(Said::Saving) | None => together = All::NotYet,
        }
    }
    together
}

/// Waits for what each page says, and lets `ends` decide about its window as soon as that is there.
/// None waits for the page of another one: whoever was done could write something meanwhile, and
/// nobody would ask again.
pub async fn each_by_itself<W, A: Send + 'static>(
    asked: Vec<(W, impl Future<Output = A> + Send + 'static)>,
    ends: impl Fn(W, A) + Clone + Send + 'static,
) where
    W: Send + 'static,
{
    let mut all = JoinSet::new();
    for (window, answer) in asked {
        let ends = ends.clone();
        all.spawn(async move {
            let answer = answer.await;
            ends(window, answer);
        });
    }
    while all.join_next().await.is_some() {}
}

/// Which pages may stay silent when we ask again after preparing the backup.
pub fn before_going_back(
    said: &BTreeMap<String, Option<Said>>,
    silent: &mut BTreeMap<String, HeldUp>,
    allowed: &[String],
    now: Instant,
) -> Result<Vec<String>, String> {
    // A page that needs somebody ends the wait early. Only a full wait counts.
    let waited = all(said.values().copied()) != All::NeedsYou;
    let mut quiet = Vec::new();
    let mut unanswered = false;
    let mut unsaved = false;
    for (label, answer) in said {
        match answer {
            Some(answer) => {
                silent.remove(label);
                unsaved |= *answer != Said::Done;
            }
            None if !waited => {}
            None if allowed.contains(label) || silent_twice(silent, label, true, now) => {
                quiet.push(label.clone());
            }
            None => unanswered = true,
        }
    }
    if unsaved {
        return Err(
            "Something in a window isn't saved yet. Check that window and try again.".into(),
        );
    }
    if unanswered {
        return Err(
            "A window didn’t respond. Check it before retrying. If you try again within a minute, \
             Nonlinear can restore the backup without that window’s response."
                .into(),
        );
    }
    Ok(quiet)
}

/// A reply from the page ends a run of silences.
pub fn silent_twice(
    silent: &mut BTreeMap<String, HeldUp>,
    label: &str,
    quiet: bool,
    now: Instant,
) -> bool {
    let mut before = silent.remove(label).unwrap_or_default();
    if !quiet {
        return false;
    }
    if before.was_right_before(now) {
        return true;
    }
    before.note(now);
    silent.insert(label.to_owned(), before);
    false
}

/// When a Quit or a close was last held up.
#[derive(Debug, Default)]
pub struct HeldUp(Option<Instant>);

impl HeldUp {
    pub fn note(&mut self, now: Instant) {
        self.0 = Some(now);
    }

    /// Whether they did so a moment ago. It counts once.
    pub fn was_right_before(&mut self, now: Instant) -> bool {
        self.0
            .take()
            .is_some_and(|then| now.saturating_duration_since(then) <= RIGHT_AFTER)
    }
}

#[cfg(test)]
#[path = "leaving_tests.rs"]
mod leaving_tests;
