//! Tells the owner on the Mac what waits in the inbox, and puts the number of what waits on the
//! app's icon.
//!
//! The core says which lines are worth a notice, by the kinds that the owner chose. Each line is
//! told once, also over a restart, unless it was over in between and is so again. What was read,
//! answered or put in the trash takes its notice along, and so does an issue that goes on. The app
//! decides how one is shown: on the Mac, in the page if that is in front, or together with others.
//!
//! The Mac can take many seconds, or hang. So whatever asks it holds neither the store nor the
//! server: a server that stops doesn't wait for it.

use std::collections::BTreeSet;
use std::sync::Arc;
use std::time::Duration;

use nonlinear_core::{CoreError, InboxKind, Store};
use nonlinear_wire::{CopyKind, WorthNotice};
use tokio::sync::Notify;
use tokio::task;
use tokio::time::sleep;

use crate::desk::{self, Desk};
use crate::door::App;
use crate::log::Log;

/// So many lines are read at once. All of them are gone through.
const AT_ONCE: u32 = 500;

/// How long is waited after a change before anybody looks. An agent can change many things in a
/// row, and one look is enough for them.
const GATHERING: Duration = Duration::from_millis(300);

/// What is so at one moment.
struct Now {
    /// The kinds that the owner wants to hear of.
    kinds: BTreeSet<InboxKind>,
    /// Every open line of these kinds, the oldest first.
    open: Vec<WorthNotice>,
    waiting: u32,
    /// The owner is still answering the first questions.
    is_setting_up: bool,
    /// The last line that was told, also before this run.
    told: i64,
    pending: BTreeSet<i64>,
}

/// What the owner has been told.
#[derive(Default)]
struct Told {
    /// Empty until the first look: then nothing is known of what still stands from before.
    kinds: Option<BTreeSet<InboxKind>>,
    lines: BTreeSet<i64>,
    /// The last of them, for after a restart.
    last: i64,
    /// Tried in this run, but still owed if the app stops before they are shown.
    pending: BTreeSet<i64>,
    /// The number on the icon. An app that has just started has none.
    waiting: u32,
}

/// Follows the inbox for as long as the server runs. A window that looks into a backup tells
/// nobody anything: its lines are from another day.
pub(crate) async fn follow(app: Arc<App>) {
    let Some(window) = &app.settings.window else {
        return;
    };
    if matches!(
        window.copy,
        CopyKind::Backup { .. } | CopyKind::Practice { .. }
    ) {
        return;
    }
    let desk = Arc::clone(&window.desk);
    let (shown, mut together) = tokio::sync::mpsc::unbounded_channel();
    desk.when_shown_together(shown);
    let wake = Arc::new(Notify::new());
    let changed = Arc::clone(&wake);
    app.store
        .when_changed(Box::new(move |_| changed.notify_one()));
    let mut told = Told::default();
    let mut has_failed = false;
    loop {
        let store = Arc::clone(&app.store);
        let looked = task::spawn_blocking(move || look(&store)).await;
        let looked = looked.unwrap_or_else(|error| Err(CoreError::Internal(error.to_string())));
        match looked {
            Ok(Some(now)) => {
                has_failed = false;
                let (desk, log) = (Arc::clone(&desk), app.settings.log.clone());
                let telling = task::spawn_blocking(move || {
                    told.goes_by(&now, &*desk, &log);
                    let changed = told.last != now.told || told.pending != now.pending;
                    (told, changed)
                });
                // After a crash it is as after a start: what stands there is asked for anew.
                let (next, changed) = telling.await.unwrap_or_default();
                told = next;
                if changed {
                    let store = Arc::clone(&app.store);
                    let (last, pending) = (told.last, told.pending.clone());
                    let note = move || store.note_told_on_the_mac(last, &pending);
                    if !matches!(task::spawn_blocking(note).await, Ok(Ok(()))) {
                        let log = &app.settings.log;
                        log.line("couldn't note what the Mac was told, so it may be told again");
                    }
                }
            }
            // Nonlinear is going back to a backup. Whatever stands there is looked at after that.
            Ok(None) => {}
            Err(error) if !has_failed => {
                has_failed = true;
                let log = &app.settings.log;
                log.line(format!("couldn't look what is worth a notice: {error}"));
            }
            Err(_) => {}
        }
        tokio::select! {
            () = wake.notified() => sleep(GATHERING).await,
            Some(lines) = together.recv() => {
                for line in lines {
                    if told.pending.remove(&line) {
                        told.last = told.last.max(line);
                    }
                }
            }
        }
    }
}

/// Nothing while Nonlinear goes back to a backup.
fn look(store: &Store) -> Result<Option<Now>, CoreError> {
    let kinds = store.mac_notice_kinds()?.into_iter().collect();
    let mut open: Vec<WorthNotice> = Vec::new();
    loop {
        let after = open.last().map_or(0, |last| last.line);
        let some = store.worth_a_notice(after, AT_ONCE)?;
        let is_all = some.len() < AT_ONCE as usize;
        open.extend(some);
        if is_all {
            break;
        }
    }
    let waiting = store.numbers()?.waiting;
    let is_setting_up = store.is_being_set_up()?;
    let (told, pending) = store.told_on_the_mac()?;
    // Asked last: then nothing of the above was left out because of it.
    Ok((!store.is_going_back()).then_some(Now {
        kinds,
        open,
        waiting,
        is_setting_up,
        told,
        pending,
    }))
}

impl Told {
    fn goes_by(&mut self, now: &Now, desk: &dyn Desk, log: &Log) {
        let open: BTreeSet<i64> = now.open.iter().map(|one| one.line).collect();
        let before = self.kinds.replace(now.kinds.clone());
        self.last = self.last.max(now.told);
        // At first also what stands there from before the start. Later only if something that
        // was told is over: this asks the Mac.
        if before.is_none() || !self.lines.is_subset(&open) {
            let there: BTreeSet<i64> = desk.notices_there().into_iter().collect();
            let over: Vec<i64> = there.difference(&open).copied().collect();
            if !over.is_empty() {
                desk.notices_over(&over);
            }
            if before.is_none() {
                // A notice can still stand there if the app stopped just after showing it.
                self.lines = there;
                self.lines.extend(
                    open.range(..=now.told)
                        .filter(|line| !now.pending.contains(*line)),
                );
                if let Some(&line) = self.lines.intersection(&open).last() {
                    self.last = self.last.max(line);
                }
            }
            self.lines.retain(|line| open.contains(line));
            self.pending.retain(|line| open.contains(line));
        }
        for one in &now.open {
            if !self.lines.insert(one.line) {
                continue;
            }
            // Whoever wants to hear of another kind from now on means what comes, and not all
            // that is there already.
            let is_new_kind = |kinds: &BTreeSet<InboxKind>| {
                !one.chosen && now.kinds.contains(&one.kind) && !kinds.contains(&one.kind)
            };
            // While the owner is setting Nonlinear up, all that can come is about Nonlinear itself,
            // such as that there is no second backup folder yet. The next question there asks for
            // one, and it waits under "Waiting on you" in any case.
            if now.is_setting_up || before.as_ref().is_some_and(is_new_kind) {
                self.last = self.last.max(one.line);
                continue;
            }
            // A later notice can come first. Keep the gap until the app says it showed this one.
            match desk.tell(&one.clone().into()) {
                Ok(desk::Told::Unasked | desk::Told::WithOthers) => {
                    self.pending.insert(one.line);
                }
                Ok(_) => self.last = self.last.max(one.line),
                Err(_) => {
                    self.pending.insert(one.line);
                    log.line("a notice wasn't shown");
                }
            }
        }
        // The same for the number on the icon. It comes once the last question is answered or left.
        let waiting = if now.is_setting_up { 0 } else { now.waiting };
        if self.waiting != waiting {
            self.waiting = waiting;
            desk.badge(waiting);
        }
    }
}

#[test]
#[allow(clippy::unwrap_used)]
fn a_completion_already_chosen_is_not_old_news() {
    use nonlinear_core::testing::{Bench, owner_ctx};
    use nonlinear_wire::{Bell, BellTarget};
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let z = b.agent("agent-b", "two");
    let id = b.issue("One");
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.store.done(&a.ctx(), &id, "Done.").unwrap();
    b.store.claim(&z.ctx(), &id, false, &[]).unwrap();
    b.store
        .set_bell(
            &owner_ctx(),
            &BellTarget::Issue(id.clone()),
            Bell::Everything,
        )
        .unwrap();
    let mut told = Told::default();
    let desk = desk::StandIn::default();
    let log = Log::new(|_| {});
    told.goes_by(&look(&b.store).unwrap().unwrap(), &desk, &log);
    b.store.check(&z.ctx(), &id, true, "Checked.").unwrap();
    b.store
        .set_pref(
            &owner_ctx(),
            "mac_notices.finished",
            serde_json::json!(true),
        )
        .unwrap();
    let now = look(&b.store).unwrap().unwrap();
    assert!(!now.is_setting_up);
    told.goes_by(&now, &desk, &log);
    assert!(
        desk.told()
            .iter()
            .any(|ask| matches!(ask, desk::AskedOfMac::Tell(n) if n.kind == InboxKind::Finished))
    );
}
