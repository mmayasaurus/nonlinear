//! An agent wants to see a canvas, and only an open window can lay one out. So its call waits here
//! while every window hears that there is a question. The first answer counts, and the others find
//! nothing to answer. What the owner has selected is here too. All of it is only in memory: a
//! picture is in no file and in no table. One that was overtaken while it was made says so.

use std::collections::BTreeMap;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use axum::http::StatusCode;
use nonlinear_core::{Actor, CanvasTarget, Part};
use nonlinear_wire::{
    Area, CanvasAnswer, CanvasAsk, CanvasChecked, CanvasShown, CanvasWants, Measured, On, Op,
    PointAt, ProjectLook, ShotOf,
};
use serde_json::{Value, json};
use tokio::sync::watch;
use tokio::time::{Instant, timeout, timeout_at};
use uuid::Uuid;

use crate::door::{App, blocking};
use crate::listen::Link;
use crate::live::Live;
use crate::refusal::Refusal;

/// How long a window may take. Codex gives a tool a minute, and `non mcp` gives it 50 seconds.
const PATIENCE: Duration = Duration::from_secs(25);
/// A window that lost its connection is back by then.
const COMES_BACK: Duration = Duration::from_secs(1);
/// So many findings are told at once.
const AT_ONCE: usize = 20;
/// So many questions wait at once. Each answer can be some megabytes.
const MOST: usize = 12;
/// What was selected this long ago isn't what the owner means by "this".
const SELECTED: Duration = Duration::from_secs(10 * 60);

const CLOSED: &str = "Ask the owner to open a Nonlinear window, then try again.";

/// Nothing until there is an answer.
type Answers = watch::Sender<Option<Arc<CanvasAnswer>>>;

/// Which window said what is selected, and when.
type Pointed = (Uuid, Instant, Vec<On>);

#[derive(Default)]
pub(crate) struct CanvasAsks {
    open: Mutex<Vec<(CanvasAsk, Answers)>>,
    /// By the canvas.
    points: Mutex<BTreeMap<i64, Pointed>>,
    /// The windows that are open, each with the word that it goes by, if it said one.
    windows: Arc<watch::Sender<Vec<Option<Uuid>>>>,
}

/// An open window, for as long as it follows the changes.
pub(crate) struct AWindow {
    windows: Arc<watch::Sender<Vec<Option<Uuid>>>>,
    word: Option<Uuid>,
}

impl Drop for AWindow {
    fn drop(&mut self) {
        self.windows.send_modify(|open| {
            // It can have two for a moment, when it has lost the first one and the server hasn't.
            if let Some(at) = open.iter().position(|one| *one == self.word) {
                open.swap_remove(at);
            }
        });
    }
}

fn held<T>(what: &Mutex<T>) -> MutexGuard<'_, T> {
    what.lock().unwrap_or_else(PoisonError::into_inner)
}

impl CanvasAsks {
    pub(crate) fn a_window(&self, word: Option<Uuid>) -> AWindow {
        self.windows.send_modify(|open| open.push(word));
        AWindow {
            windows: Arc::clone(&self.windows),
            word,
        }
    }

    /// Ends once no window is open, and none has come back.
    async fn closed(&self) {
        let mut open = self.windows.subscribe();
        loop {
            // The sender lives as long as this does.
            let _ = open.wait_for(Vec::is_empty).await;
            if timeout(COMES_BACK, open.wait_for(|open| !open.is_empty()))
                .await
                .is_err()
            {
                return;
            }
        }
    }

    /// What the windows are asked right now.
    pub(crate) fn open(&self) -> Vec<CanvasAsk> {
        held(&self.open)
            .iter()
            .map(|(ask, _)| ask.clone())
            .collect()
    }

    /// Whether this was the first answer.
    pub(crate) fn answer(&self, id: Uuid, answer: CanvasAnswer) -> bool {
        let mut open = held(&self.open);
        let Some(at) = open.iter().position(|(ask, _)| ask.id == id) else {
            return false;
        };
        let (_, answers) = open.remove(at);
        answers.send(Some(Arc::new(answer))).is_ok()
    }

    pub(crate) fn point_at(&self, said: PointAt) {
        let mut points = held(&self.points);
        if !said.on.is_empty() {
            points.insert(said.canvas, (said.window, Instant::now(), said.on));
        } else if points
            .get(&said.canvas)
            .is_some_and(|its| its.0 == said.window)
        {
            points.remove(&said.canvas);
        }
    }

    /// What the owner has selected on a canvas. It ends with its window. One that only lost its
    /// connection still has it when it is back.
    pub(crate) fn pointed(&self, canvas: i64) -> Vec<On> {
        let mut points = held(&self.points);
        points.retain(|_, (_, since, _)| since.elapsed() < SELECTED);
        match points.get(&canvas) {
            Some((word, _, on)) if self.windows.borrow().contains(&Some(*word)) => on.clone(),
            _ => Vec::new(),
        }
    }
}

/// One that waits for an answer. The question goes with the last of those who asked it.
struct Waits<'a> {
    live: &'a Live,
    id: Uuid,
    /// Only gone while it is dropped.
    answer: Option<watch::Receiver<Option<Arc<CanvasAnswer>>>>,
}

impl<'a> Waits<'a> {
    fn begin(live: &'a Live, mut ask: CanvasAsk) -> Result<Waits<'a>, Refusal> {
        let (id, answer) = {
            let mut open = held(&live.canvas_asks.open);
            let same = open.iter().find(|(other, _)| {
                (other.canvas, &other.wants, &other.look) == (ask.canvas, &ask.wants, &ask.look)
            });
            match same {
                // Two agents that want the same get one picture.
                Some((other, answers)) => (other.id, answers.subscribe()),
                None if open.len() >= MOST => {
                    return Err(Refusal::new(
                        StatusCode::SERVICE_UNAVAILABLE,
                        "Nonlinear is busy processing other canvas requests. Try again in a moment.",
                    ));
                }
                None => {
                    ask.id = Uuid::new_v4();
                    let (answers, answer) = watch::channel(None);
                    let id = ask.id;
                    open.push((ask, answers));
                    (id, answer)
                }
            }
        };
        live.name(Part::CanvasAsks);
        Ok(Waits {
            live,
            id,
            answer: Some(answer),
        })
    }
}

impl Drop for Waits<'_> {
    fn drop(&mut self) {
        let mut open = held(&self.live.canvas_asks.open);
        // While nobody else can count, or two that leave at once would each wait for the other.
        drop(self.answer.take());
        open.retain(|(ask, answers)| ask.id != self.id || answers.receiver_count() > 0);
        drop(open);
        // The windows have one question less.
        self.live.name(Part::CanvasAsks);
    }
}

/// What a window said, and about what.
#[derive(Clone)]
pub(crate) struct Seen {
    wants: CanvasWants,
    look: Option<ProjectLook>,
    answer: Arc<CanvasAnswer>,
}

/// `then`: what to do about it, from a space on.
fn nothing(why: &str, op: &Op, then: &str) -> String {
    let what = match op {
        Op::CanvasCheck(_) => "No measurements.",
        _ => "No picture.",
    };
    format!("{what} {why}{then}")
}

/// Asks the windows, if this call is about something that only they can see. `None` for every other
/// call. Whoever may not see the canvas is refused before any window hears of it.
pub(crate) async fn ask(
    app: &Arc<App>,
    actor: Actor,
    op: &Op,
    link: Option<&Link>,
) -> Option<Result<Seen, Refusal>> {
    if !matches!(op, Op::CanvasShot(_) | Op::CanvasCheck(_)) {
        return None;
    }
    Some(asked(app, actor, op, link).await)
}

/// What was overtaken while it was made is made once more, and no more often: somebody can go on
/// drawing for hours. Then the agent gets the second one, and hears of it.
async fn asked(
    app: &Arc<App>,
    actor: Actor,
    op: &Op,
    link: Option<&Link>,
) -> Result<Seen, Refusal> {
    let until = Instant::now() + PATIENCE;
    let first = one_answer(app, actor, op, until, link).await?;
    let (by, what, seen) = (Arc::clone(app), op.clone(), first.clone());
    let is_old = move || now(&by, actor, &what, &seen).map(|now| is_outdated(&seen, &now));
    if !blocking(is_old).await?? {
        return Ok(first);
    }
    let mut again = op.clone();
    if let Op::CanvasShot(shot) = &mut again {
        // It was fine when the agent asked, and by now everything is newer than that.
        shot.seen = None;
    }
    let second = one_answer(app, actor, &again, until, link).await;
    Ok(second.unwrap_or(first))
}

async fn one_answer(
    app: &Arc<App>,
    actor: Actor,
    op: &Op,
    until: Instant,
    link: Option<&Link>,
) -> Result<Seen, Refusal> {
    let (by, what) = (Arc::clone(app), op.clone());
    let ask = blocking(move || meant(&by, actor, &what)).await??;
    let (wants, look) = (ask.wants.clone(), ask.look.clone());
    let live = &app.live;
    let none = |why: &str, then: &str| {
        Refusal::new(StatusCode::SERVICE_UNAVAILABLE, nothing(why, op, then))
    };
    // The window of a backup that is looked into shows another day, and answers nothing.
    if app.is_only_looked_at() {
        return Err(Refusal::new(
            StatusCode::SERVICE_UNAVAILABLE,
            "Canvas pictures and checks aren't available in a backup preview. Try again in the main window.",
        ));
    }
    let mut waits = Waits::begin(live, ask)?;
    let came = async {
        let answer = waits.answer.as_mut()?.wait_for(Option::is_some).await;
        answer.ok()?.clone()
    };
    let left = async {
        match link {
            Some(link) => link.has_gone().await,
            None => std::future::pending().await,
        }
    };
    tokio::select! {
        came = timeout_at(until, came) => match came.ok().flatten() {
            Some(answer) => Ok(Seen { wants, look, answer }),
            None => Err(none(
                "Nonlinear's window didn't respond within 25 seconds.",
                " Try again in a moment. If that doesn't help, ask the \
                 owner to bring the window to the front.",
            )),
        },
        () = live.canvas_asks.closed() => Err(none(CLOSED, "")),
        // The server stops, and its windows with it.
        () = live.over() => Err(none(CLOSED, "")),
        // Nobody reads this.
        () = left => Err(none("Nobody waits for it anymore.", "")),
    }
}

/// What is asked for, if this one may see it.
fn meant(app: &App, actor: Actor, op: &Op) -> Result<CanvasAsk, Refusal> {
    app.in_place()?;
    app.store.still_here(actor)?;
    let store = &app.store;
    let (canvas, seen, said) = match op {
        Op::CanvasCheck(check) => (check.canvas, check.seen, Some(check.thing.clone())),
        Op::CanvasShot(shot) => {
            let said = match &shot.of {
                ShotOf::Thing(said) => Some(said.clone()),
                ShotOf::All | ShotOf::Area(_) | ShotOf::Selected => None,
            };
            (shot.canvas, shot.seen, said)
        }
        _ => return Err(Refusal::crashed()),
    };
    let html = matches!(op, Op::CanvasCheck(_));
    let target = |said: Option<&str>, seen| store.canvas_target(actor, canvas, said, html, seen);
    // What is selected comes first: only that must not have changed since.
    let first = match op {
        Op::CanvasShot(shot) if shot.of == ShotOf::Selected => None,
        _ => seen,
    };
    let mut target_now = target(said.as_deref(), first)?;
    let wants = match op {
        Op::CanvasShot(shot) => {
            let area = match &shot.of {
                ShotOf::Area(area) => Some(fits(area)?),
                ShotOf::Selected => {
                    let on = store.pointed(actor, canvas, app.live.canvas_asks.pointed(canvas))?;
                    let mut all: Vec<u32> = on.iter().map(|on| on.thing).collect();
                    // A selection of several parts of one screen still asks for that one screen.
                    all.sort_unstable();
                    all.dedup();
                    match &all[..] {
                        [] => {
                            return Err(Refusal::invalid(format!(
                                "No selection is available on canvas {canvas}. Specify a screen or \
                                 omit --selected to capture the whole canvas."
                            )));
                        }
                        [one] => {
                            let one = format!("#{one}");
                            target_now = target(Some(&one), seen)?;
                            None
                        }
                        several => {
                            target(None, seen)?;
                            Some(store.around_things(actor, canvas, several)?)
                        }
                    }
                }
                ShotOf::All | ShotOf::Thing(_) => None,
            };
            if let Some(width) = shot.width
                && (!matches!(shot.of, ShotOf::Thing(_))
                    || !target_now.html
                    || !nonlinear_wire::SCREEN_SIDE.contains(&width))
            {
                return Err(Refusal::invalid(
                    "Name one HTML screen and choose a width between 40 and 8,000 pixels.",
                ));
            }
            CanvasWants::Picture {
                width: shot.width,
                thing: target_now.thing,
                area,
                large: shot.large,
            }
        }
        Op::CanvasCheck(check) => CanvasWants::Check {
            thing: target_now.thing.unwrap_or_default(),
            after: check.after,
        },
        _ => return Err(Refusal::crashed()),
    };
    Ok(CanvasAsk {
        id: Uuid::nil(),
        canvas,
        wants,
        look: target_now.look,
    })
}

fn fits(area: &Area) -> Result<Area, Refusal> {
    let sides = [area.x, area.y, area.w, area.h];
    let fine = sides
        .iter()
        .all(|side| side.is_finite() && side.abs() <= 1e6);
    if fine && area.w >= 1. && area.h >= 1. {
        return Ok(area.clone());
    }
    Err(Refusal::invalid(nonlinear_wire::BAD_CANVAS_AREA))
}

/// What is there now of what was asked for, if this one may still see it.
fn now(app: &App, actor: Actor, op: &Op, seen: &Seen) -> Result<CanvasTarget, Refusal> {
    let (canvas, thing, last) = match (op, &seen.wants) {
        (Op::CanvasShot(shot), CanvasWants::Picture { thing, .. }) => (shot.canvas, *thing, None),
        // The next findings would follow on those of another version.
        (Op::CanvasCheck(check), CanvasWants::Check { thing, .. }) => {
            (check.canvas, Some(*thing), check.seen)
        }
        _ => return Err(Refusal::crashed()),
    };
    let said = thing.map(|n| format!("#{n}"));
    let html = matches!(op, Op::CanvasCheck(_));
    let store = &app.store;
    Ok(store.canvas_target(actor, canvas, said.as_deref(), html, last)?)
}

/// A picture of one screen has in it what is drawn there too, which changes without the screen. What
/// is measured is the screen alone.
fn is_outdated(seen: &Seen, now: &CanvasTarget) -> bool {
    let is_older = match &*seen.answer {
        CanvasAnswer::Picture { change, .. } => *change < now.newest,
        CanvasAnswer::Check { change, .. } => *change < now.changed,
        CanvasAnswer::No(_) => return false,
    };
    is_older || seen.look != now.look
}

/// Hands on what a window said, if this one may still see it, and says if it was overtaken.
pub(crate) fn give(app: &App, actor: Actor, op: &Op, seen: &Seen) -> Result<Value, Refusal> {
    let now = now(app, actor, op, seen)?;
    let outdated = is_outdated(seen, &now);
    match (op, &*seen.answer, now.thing) {
        (Op::CanvasShot(shot), CanvasAnswer::Picture { change, picture }, thing) => {
            Ok(json!(CanvasShown {
                canvas: shot.canvas,
                change: *change,
                outdated,
                thing,
                html: now.html,
                picture: picture.clone(),
            }))
        }
        (Op::CanvasCheck(check), CanvasAnswer::Check { change, measured }, Some(thing)) => {
            let some = measured.findings.iter().take(AT_ONCE);
            Ok(json!(CanvasChecked {
                canvas: check.canvas,
                change: *change,
                outdated,
                thing,
                after: check.after,
                measured: Measured {
                    findings: some.cloned().collect(),
                    ..measured.clone()
                },
                by: now.by,
                outside: now.outside,
            }))
        }
        (_, CanvasAnswer::No(why), _) => Err(Refusal::invalid(nothing(why, op, ""))),
        _ => Err(Refusal::crashed()),
    }
}

#[cfg(test)]
#[path = "canvas_asks_tests.rs"]
mod canvas_asks_tests;
