//! Notices on the Mac: whether one comes, when several become one, and when they go away again.
//!
//! Nothing here speaks with the Mac or with a window. Both are behind a trait, and so is the
//! time. What a notice says is in `words.rs`, and the Mac's own interface in
//! `notice_center.rs`.
//!
//! The Mac takes a notice without an error although the owner has turned them off. So it is
//! asked each time before one is shown. And a no isn't the last word: whoever clicks the
//! Mac's question itself, and not "Allow", has said no, and the switch in the Mac's settings
//! that opens then can still be turned on. So it is looked at again.
//!
//! Only `the_app_ends` may be called on the main thread. All else waits for the Mac and for the page.

use std::sync::{Arc, Mutex, MutexGuard, PoisonError, TryLockError};
use std::time::Duration;

use nonlinear_server::{Log, MacNotice, Told};
use nonlinear_wire::{MacShows, ToldInPage};
use serde_json::{Value, json};

use crate::note::Note;
use crate::outside::Outside;
use crate::words::{Card, NAME, clean, destination};

/// What comes within this time after a notice becomes one with it.
const TOGETHER: Duration = Duration::from_secs(30);
/// The same after the first one, the second one, and all that follow. Each one alerts anew, so
/// they come slower as long as nobody looks. It begins from the front when the owner has clicked
/// a notice, or comes to a window of ours.
const WAITS: [Duration; 3] = [
    TOGETHER,
    Duration::from_secs(2 * 60),
    Duration::from_secs(10 * 60),
];
/// Whoever used no key and no mouse for this long isn't there. If they only read, they get a
/// banner in the place of a toast.
const STILL_THERE: Duration = Duration::from_secs(2 * 60);
/// How often what waits is tried, if the Mac doesn't take it.
const TRIES: u32 = 10;
/// How often the Mac is looked at after a no, and how many times: for two minutes.
const AGAIN: Duration = Duration::from_secs(3);
const TIMES: u32 = 40;

/// What the note says to whoever finds it.
const OFFERED_ONCE: &str = "\
Nonlinear has asked once whether the Mac should tell you when an agent needs you.
As long as this file is here, it doesn't ask again by itself. You can turn on
notifications in Settings > Notifications.
";

// The events that the page hears. Each is a `CustomEvent` with something in `detail`.

/// What the Mac says about notices has changed: a `MacShows`. For every window.
pub const CHANGED: &str = "nonlinear:notices";
/// Something happened while this window was in front: a `ToldInPage`. The page shows a toast, and
/// says that it does with `preventDefault`. **If it doesn't, the Mac shows a notice,** so without
/// that every toast comes with a banner.
pub const TOLD: &str = "nonlinear:told";
/// The first thing happened that would have been worth a notice, and the Mac hasn't asked the
/// owner yet: `{ what, by, at }`. The page asks whether the Mac should, and says that it does
/// with `preventDefault`. After that this never comes again.
pub const OFFER: &str = "nonlinear:offer-notices";

/// The part of the Mac that shows notices. Each of these waits until the Mac has answered,
/// but only `ask` waits for the owner. An error is what the Mac said.
pub trait Center: Send + Sync {
    fn says(&self) -> Result<MacShows, String>;
    /// Has the Mac ask the owner. What they said is in `says` after that.
    fn ask(&self) -> Result<(), String>;
    fn show(&self, card: &Card) -> Result<(), String>;
    /// All notices that stand in Notification Center.
    fn there(&self) -> Result<Vec<Standing>, String>;
    fn take_away(&self, names: &[String]);
}

/// A notice that stands in Notification Center.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Standing {
    pub name: String,
    pub lines: Vec<i64>,
}

/// In the place of the Mac's, for a build that can't have notices.
#[cfg(not(feature = "trial"))]
pub struct NoCenter;

#[cfg(not(feature = "trial"))]
impl Center for NoCenter {
    fn says(&self) -> Result<MacShows, String> {
        Ok(MacShows::Unable)
    }
    fn ask(&self) -> Result<(), String> {
        Ok(())
    }
    fn show(&self, _: &Card) -> Result<(), String> {
        Ok(())
    }
    fn there(&self) -> Result<Vec<Standing>, String> {
        Ok(Vec::new())
    }
    fn take_away(&self, _: &[String]) {}
}

/// Our own windows, as far as they have to do with notices.
pub trait Page: Send + Sync {
    /// Whether the owner has one of them in front, with our page in it.
    fn is_in_front(&self) -> bool;
    /// Says something to the page in front. True if it took it.
    fn tell_the_front(&self, event: &str, detail: &Value) -> bool;
    /// Says something to all of them, and doesn't wait.
    fn tell_all(&self, event: &str, detail: &Value);
}

/// Does something after a while, on a thread of its own.
pub type Later = Box<dyn Fn(Duration, Box<dyn FnOnce() + Send>) + Send + Sync>;

pub struct Notices {
    pub center: Arc<dyn Center>,
    pub page: Arc<dyn Page>,
    pub outside: Arc<dyn Outside>,
    pub later: Later,
    /// How long ago somebody used a key or the mouse of this Mac.
    pub last_input: Box<dyn Fn() -> Duration + Send + Sync>,
    /// The owner was asked once whether the Mac should show notices.
    pub offered: Note,
    pub log: Log,
    /// Stands for the data folder in the name of each notice. The Mac has one list for all copies
    /// of the app, and the lines of each begin at 1.
    pub sign: String,
    /// What a copy for tests says of itself in each notice.
    pub above: Option<&'static str>,
    /// Held while something is done with notices on the Mac, so that one thing comes after the
    /// other. Never while the owner is waited for.
    pub coming: Mutex<Vec<Coming>>,
    /// Only held for a moment.
    pub known: Mutex<Known>,
    /// Held while the Mac is asked how it is, or an old answer could come last.
    pub looking: Mutex<()>,
}

/// A notice that was shown a moment ago, and what came since.
pub struct Coming {
    destination: String,
    name: String,
    shown: Vec<MacNotice>,
    since: Vec<MacNotice>,
    /// How often the Mac didn't take the next one.
    failed: u32,
    /// How long what comes is kept, and the number of that time. Only the newest one counts.
    wait: Duration,
    turn: u64,
}

#[derive(Default)]
pub struct Known {
    shown: Option<tokio::sync::mpsc::UnboundedSender<Vec<i64>>>,
    /// What the Mac said last.
    says: Option<MacShows>,
    /// The first thing that nobody was told, because the Mac hasn't asked yet.
    missed: Option<MacNotice>,
    /// Of the two minutes that count. New ones end the ones before.
    round: u64,
    /// How many notices came since the owner looked, as far as that counts for `WAITS`.
    unseen: usize,
    /// How often something was kept for a while.
    turns: u64,
}

impl Notices {
    pub fn when_shown_together(&self, shown: tokio::sync::mpsc::UnboundedSender<Vec<i64>>) {
        self.known().shown = Some(shown);
    }

    fn shown_together(&self, notices: &[MacNotice]) {
        if let Some(shown) = &self.known().shown {
            // A closed channel means the server has stopped.
            let _ = shown.send(notices.iter().map(|one| one.line).collect());
        }
    }

    /// Tells the owner, on the Mac or in the page.
    pub fn tell(self: &Arc<Self>, notice: &MacNotice) -> Result<Told, String> {
        if self.somebody_sees_us() && self.say_in_the_page(std::slice::from_ref(notice)) {
            // It is told now, so it waits for no notice any more.
            for coming in self.coming().iter_mut() {
                coming.since.retain(|one| one.line != notice.line);
            }
            self.somebody_looks();
            return Ok(Told::InThePage);
        }
        let mut coming = self.coming();
        match self.look()? {
            MacShows::Allowed => {}
            MacShows::Unasked => {
                let mut known = self.known();
                known.missed.get_or_insert_with(|| notice.clone());
                return Ok(Told::Unasked);
            }
            MacShows::Off => return Ok(Told::Off),
            MacShows::Unable => return Ok(Told::Unable),
        }
        let to = destination(notice);
        if let Some(coming) = coming.iter_mut().find(|one| one.destination == to) {
            let has_it = coming.shown.iter().any(|one| one.line == notice.line);
            if has_it && coming.since.is_empty() {
                let there = self.standing(std::slice::from_ref(coming));
                if there.iter().any(|one| one.name == coming.name) {
                    return Ok(Told::Shown);
                }
            }
            coming.since.retain(|one| one.line != notice.line);
            coming.since.push(notice.clone());
            return Ok(Told::WithOthers);
        }
        coming.push(self.show(vec![notice.clone()])?);
        Ok(Told::Shown)
    }

    fn show(self: &Arc<Self>, all: Vec<MacNotice>) -> Result<Coming, String> {
        let card = Card::of(&all, &self.sign, self.above);
        if let Err(why) = self.center.show(&card) {
            // It may have taken it, and only said so too late.
            let there = self.center.there().unwrap_or_default();
            let is_it = |one: &Standing| one.name == card.name && one.lines == card.lines;
            if !there.iter().any(is_it) {
                return Err(why);
            }
        }
        let wait = {
            let mut known = self.known();
            let wait = WAITS[known.unseen];
            known.unseen = (known.unseen + 1).min(WAITS.len() - 1);
            wait
        };
        Ok(Coming {
            destination: destination(&all[0]),
            name: card.name,
            shown: all,
            since: Vec::new(),
            failed: 0,
            wait,
            turn: self.keep_for(wait),
        })
    }

    /// Puts together what is there after this time.
    fn keep_for(self: &Arc<Self>, wait: Duration) -> u64 {
        let turn = {
            let mut known = self.known();
            known.turns += 1;
            known.turns
        };
        let me = Arc::clone(self);
        (self.later)(wait, Box::new(move || me.put_together(turn)));
        turn
    }

    /// The owner has clicked a notice, or is at a window of ours.
    fn somebody_looks(self: &Arc<Self>) {
        let mut coming = self.coming();
        self.known().unseen = usize::from(!coming.is_empty());
        for coming in coming.iter_mut().filter(|coming| coming.wait > TOGETHER) {
            coming.wait = TOGETHER;
            coming.turn = self.keep_for(TOGETHER);
        }
    }

    /// The owner has clicked a notice. Where that leads is up to `app.rs`.
    pub fn was_clicked(self: &Arc<Self>) {
        self.somebody_looks();
    }

    /// One notice takes the place of the last one, and stands for what came since too. If the
    /// owner has clicked the last one or thrown it away, it isn't in it any more.
    fn put_together(self: &Arc<Self>, turn: u64) {
        let mut coming = self.coming();
        let Some(index) = coming.iter().position(|coming| coming.turn == turn) else {
            return;
        };
        let last = coming.swap_remove(index);
        if last.since.is_empty() {
            return;
        }
        if self.somebody_sees_us() && self.say_in_the_page(&last.since) {
            self.shown_together(&last.since);
            return;
        }
        match self.look() {
            Ok(MacShows::Allowed) => {}
            // Turned off meanwhile. Then nobody would see it.
            Ok(_) => {
                return self.log.line(format!(
                    "notices were turned off meanwhile, so {} only in Nonlinear itself",
                    stand(last.since.len())
                ));
            }
            Err(why) => return self.once_more(&mut coming, last, &why),
        }
        let there = self.standing(std::slice::from_ref(&last));
        let is_there = there.iter().any(|one| one.name == last.name);
        let mut all = Vec::new();
        if is_there {
            all.clone_from(&last.shown);
        }
        all.retain(|one| last.since.iter().all(|new| new.line != one.line));
        all.extend(last.since.iter().cloned());
        match self.show(all) {
            Ok(shown) => {
                self.shown_together(&last.since);
                // After that, so that there is never none of them. One with the same name has
                // taken its place already.
                if is_there && shown.name != last.name {
                    self.center.take_away(&[last.name]);
                }
                coming.push(shown);
            }
            Err(why) => self.once_more(&mut coming, last, &why),
        }
    }

    /// The Mac didn't take it. What waits is kept, and tried again after a while.
    fn once_more(self: &Arc<Self>, coming: &mut Vec<Coming>, mut last: Coming, why: &str) {
        last.failed += 1;
        if last.failed == TRIES {
            return self.log.line(format!(
                "the Mac took no notice {TRIES} times, so {} only in Nonlinear itself: {why}",
                stand(last.since.len())
            ));
        }
        if last.failed == 1 {
            self.log.line(format!(
                "a notice couldn't be shown on the Mac, and is tried again: {why}"
            ));
        }
        (last.wait, last.turn) = (TOGETHER, self.keep_for(TOGETHER));
        coming.push(last);
    }

    /// Nothing more is told after this. What waits now never comes on the Mac, and the log says so.
    /// This doesn't wait for the Mac.
    pub fn the_app_ends(&self) {
        let mut coming = match self.coming.try_lock() {
            Ok(coming) => coming,
            Err(TryLockError::Poisoned(coming)) => coming.into_inner(),
            Err(TryLockError::WouldBlock) => {
                return self.log.line(
                    "the app ended while the Mac was asked about notices, so it isn't known \
                     whether something still waited for one",
                );
            }
        };
        // Taken out, so that a timer that is still on its way finds nothing.
        let many = coming
            .iter_mut()
            .map(|one| std::mem::take(&mut one.since).len())
            .sum();
        if many > 0 {
            self.log.line(format!(
                "the app ended before the Mac was told everything, so {} only in Nonlinear itself",
                stand(many)
            ));
        }
    }

    /// Whether our page is in front, and somebody in front of it. A locked screen, or a night with
    /// our window open, leaves it in front of nobody. Then the Mac shows the notice.
    fn somebody_sees_us(&self) -> bool {
        self.page.is_in_front() && (self.last_input)() < STILL_THERE
    }

    /// True if the page took it.
    fn say_in_the_page(&self, all: &[MacNotice]) -> bool {
        let card = Card::of(all, &self.sign, None);
        let words = ToldInPage {
            title: card.title,
            text: card.text,
            address: card.address,
        };
        self.page.tell_the_front(TOLD, &json!(words))
    }

    /// Our own notices in Notification Center. If the Mac doesn't say, the last one that was shown
    /// counts as there: taking away what isn't there does no harm.
    fn standing(&self, last: &[Coming]) -> Vec<Standing> {
        match self.center.there() {
            Ok(mut there) => {
                there.retain(|one| self.is_ours(&one.name));
                there
            }
            Err(why) => {
                self.log.line(format!(
                    "the Mac doesn't say which notices stand there: {why}"
                ));
                let shown = last.iter().map(|last| Standing {
                    name: last.name.clone(),
                    lines: last.shown.iter().map(|one| one.line).collect(),
                });
                shown.collect()
            }
        }
    }

    fn is_ours(&self, name: &str) -> bool {
        let line = name.strip_prefix(&*self.sign);
        let line = line.and_then(|line| line.strip_prefix('-'));
        line.is_some_and(|line| line.split('-').all(|part| part.parse::<i64>().is_ok()))
    }

    /// The lines that a notice stands for now, or will in a moment.
    pub fn there(&self) -> Vec<i64> {
        let coming = self.coming();
        let there = self.standing(&coming);
        let mut lines: Vec<i64> = there.into_iter().flat_map(|one| one.lines).collect();
        for coming in &*coming {
            lines.extend(coming.since.iter().map(|one| one.line));
        }
        lines.sort_unstable();
        lines.dedup();
        lines
    }

    /// Takes away each notice of which all lines are over.
    pub fn over(&self, over: &[i64]) {
        let mut coming = self.coming();
        let mut there = self.standing(&coming);
        // The last one may be on its way: the Mac has taken it, and it doesn't stand there yet.
        for last in &*coming {
            if there.iter().any(|one| one.name == last.name) {
                continue;
            }
            there.push(Standing {
                name: last.name.clone(),
                lines: last.shown.iter().map(|one| one.line).collect(),
            });
        }
        for coming in &mut *coming {
            coming.since.retain(|one| !over.contains(&one.line));
            // What is put together later counts only what still is so.
            coming.shown.retain(|one| !over.contains(&one.line));
        }
        let is_over = |one: &Standing| {
            !one.lines.is_empty() && one.lines.iter().all(|line| over.contains(line))
        };
        let names: Vec<_> = there
            .into_iter()
            .filter(is_over)
            .map(|one| one.name)
            .collect();
        if !names.is_empty() {
            self.center.take_away(&names);
        }
    }

    /// Asks the Mac how it is now, and says so to every page if that is something new.
    pub fn look(&self) -> Result<MacShows, String> {
        let _one = self.looking.lock().unwrap_or_else(PoisonError::into_inner);
        let says = self.center.says()?;
        let last = self.known().says.replace(says);
        if last.is_some_and(|last| last != says) {
            self.page.tell_all(CHANGED, &json!(says));
        }
        Ok(says)
    }

    /// Has the Mac ask the owner, unless it has already.
    pub fn ask(self: &Arc<Self>) -> Result<MacShows, String> {
        match self.look()? {
            MacShows::Unasked => {}
            says => return Ok(says),
        }
        self.has_offered();
        let asked = self.center.ask();
        let says = self.look()?;
        if let (Err(why), MacShows::Unasked) = (asked, says) {
            return Err(why);
        }
        if says != MacShows::Allowed {
            self.look_for_two_minutes();
        }
        Ok(says)
    }

    pub fn open_settings(self: &Arc<Self>) -> Result<(), String> {
        self.outside.open_notice_settings()?;
        self.look_for_two_minutes();
        Ok(())
    }

    fn look_for_two_minutes(self: &Arc<Self>) {
        let round = {
            let mut known = self.known();
            known.round += 1;
            known.round
        };
        self.look_again(round, TIMES);
    }

    fn look_again(self: &Arc<Self>, round: u64, times: u32) {
        if times == 0 {
            return;
        }
        let me = Arc::clone(self);
        let look = move || {
            let counts = me.known().round == round;
            if counts && me.look() != Ok(MacShows::Allowed) {
                me.look_again(round, times - 1);
            }
        };
        (self.later)(AGAIN, Box::new(look));
    }

    /// One of our windows is in front now.
    pub fn came_to_the_front(self: &Arc<Self>) {
        self.somebody_looks();
        if self.look() != Ok(MacShows::Unasked) || self.offered.says_so() {
            return;
        }
        // Taken, so that a second window that comes to the front meanwhile has none.
        let Some(missed) = self.known().missed.take() else {
            return;
        };
        let by = missed.by.as_deref().map(|by| clean(by, NAME));
        let what = json!({ "what": missed.kind, "by": by, "at": missed.at });
        if self.page.tell_the_front(OFFER, &what) {
            self.has_offered();
        } else {
            self.known().missed.get_or_insert(missed);
        }
    }

    /// The owner has been told once that the Mac can do this. After "Not now" it stands in
    /// Settings.
    fn has_offered(&self) {
        self.known().missed = None;
        if let Err(error) = self.offered.keep(OFFERED_ONCE) {
            // Without the error's own words, which may have a path in them.
            self.log.line(format!(
                "couldn't note that notices were offered, so they will be offered once more \
                 ({})",
                error.kind()
            ));
        }
    }

    fn coming(&self) -> MutexGuard<'_, Vec<Coming>> {
        self.coming.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn known(&self) -> MutexGuard<'_, Known> {
        self.known.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

/// So many things, for the log.
fn stand(many: usize) -> String {
    match many {
        1 => "1 thing stands".into(),
        many => format!("{many} things stand"),
    }
}

#[cfg(test)]
#[path = "notices_tests.rs"]
pub mod notices_tests;
