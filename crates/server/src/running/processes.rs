//! The server sees the launcher on the connection before it becomes the agent.
//! It must also be the process the companion identified after the start.

use std::collections::HashSet;
use std::net::SocketAddr;

use nonlinear_wire::ChildProcess;
use rustix::process::{Pid, Signal, kill_process};

use super::*;
use crate::{still_runs, talk::who};

pub(crate) fn launcher((ours, theirs): (SocketAddr, SocketAddr)) -> Option<Process> {
    let owners = who::has_the_other_end(ours, theirs)?;
    let [one] = owners.as_slice() else {
        return None;
    };
    let pid = u32::try_from(one.pid).ok()?;
    let peer = Process::tree()?
        .into_iter()
        .find(|p| p.process.pid == pid)?;
    (peer.name == "non" && pid > 1 && pid != std::process::id()).then_some(peer.process)
}

pub(crate) fn signed_on(app: &App, crew: i64, outer: &str, session: &str, process: Process) {
    let mut all = app.running.lock();
    if all.iter().any(|run| run.root.as_ref() == Some(&process)) {
        return;
    }
    let Ok(here) = shifts(&app.store) else { return };
    let Some(shift) = here
        .into_iter()
        .find(|s| s.agent == crew && s.outer == outer && s.session == session)
    else {
        return;
    };
    let mut run = Run::new(shift);
    run.root = Some(process);
    all.push(run);
}

/// The server itself started this program, so nothing has to confirm which one it is. Gives no
/// news: nothing is listed before it has run for a while.
pub(crate) fn chat_began(app: &App, chat: i64, program: AiProgram, root: Process) {
    let mut run = Run::new(Shift {
        agent: 0,
        session: String::new(),
        outer: String::new(),
        inner: None,
        program: Some(program),
        account: None,
    });
    run.chat = Some(chat);
    run.root = Some(root);
    run.confirmed = true;
    app.running.lock().push(run);
}

/// A replacement can belong to the same chat. Only let go of this program's commands.
pub(crate) fn chat_ended(app: &App, chat: i64, root: &Process) {
    let mut all = app.running.lock();
    let before = all.len();
    all.retain(|run| run.chat != Some(chat) || run.root.as_ref() != Some(root));
    if all.len() != before {
        drop(all);
        app.live.name(Part::Running);
    }
}

pub(crate) fn confirmed(app: &App, crew: i64, outer: &str, process: &Process) {
    for run in &mut *app.running.lock() {
        if run.shift.agent == crew && run.shift.outer == outer && run.root.as_ref() == Some(process)
        {
            run.confirmed = true;
        }
    }
}

pub(super) fn look(app: &App) -> Result<(), CoreError> {
    if !current(app)?.0.iter().any(|r| r.confirmed) {
        return Ok(());
    }
    // No lock while the system answers. Silence isn't an empty list.
    let Some(tree) = still_runs::in_time(Process::tree).flatten() else {
        return Ok(());
    };
    let hidden = protected(&tree);
    let mut all = app.running.lock();
    let mut seen = false;
    // A second launcher can itself be a child. Its branch belongs to its own run.
    let roots: Vec<_> = all.iter().filter_map(|r| r.root.clone()).collect();
    all.retain_mut(|run| {
        if !run.confirmed {
            return true;
        }
        seen |= run.left_by(&tree, &roots, &hidden, app.store.now());
        // A chat may have switched programs since this snapshot. Its end releases the root.
        run.chat.is_some()
            || !run.lines.is_empty()
            || tree.iter().any(|p| Some(&p.process) == run.root.as_ref())
    });
    if seen {
        changed(app);
    }
    Ok(())
}

// A shell can be keeping a hook or the MCP connection alive. Protect its
// parents too, even if the shell was already on the list before it started non.
pub(super) fn protected(tree: &[ChildProcess]) -> HashSet<u32> {
    let parents: BTreeMap<_, _> = tree.iter().map(|p| (p.process.pid, p.parent)).collect();
    let mut protected = HashSet::new();
    for child in tree
        .iter()
        .filter(|p| p.name == "non" || p.process.pid == std::process::id())
    {
        let mut pid = child.process.pid;
        while protected.insert(pid) {
            let Some(parent) = parents.get(&pid) else {
                break;
            };
            pid = *parent;
        }
    }
    protected
}

impl Run {
    pub(super) fn left_by(
        &mut self,
        tree: &[ChildProcess],
        roots: &[Process],
        hidden: &HashSet<u32>,
        now: Ms,
    ) -> bool {
        let before = self.lines.len();
        self.lines.retain(|_, line| {
            !line
                .process
                .as_ref()
                .is_some_and(|p| hidden.contains(&p.pid))
        });
        let mut changed = before != self.lines.len();
        let mut family = HashSet::new();
        let present = |p: &Process| tree.iter().any(|row| &row.process == p);
        if let Some(root) = &self.root
            && present(root)
        {
            family.insert(root.pid);
        }
        // An orphan counts only if we saw the same child before its parent left.
        for line in self.lines.values_mut().filter(|l| l.ended.is_none()) {
            let Some(process) = &line.process else {
                continue;
            };
            if present(process) && !roots.contains(process) {
                family.insert(process.pid);
            } else {
                let state = if line.stopping {
                    RunningState::Stopped
                } else {
                    RunningState::Done
                };
                line.finish(now, state);
                changed = true;
            }
        }
        let mut waiting = BTreeMap::new();
        loop {
            let before = family.len();
            for child in tree {
                let pid = child.process.pid;
                if pid <= 1
                    || hidden.contains(&pid)
                    || !family.contains(&child.parent)
                    || roots.contains(&child.process)
                    || !family.insert(pid)
                {
                    continue;
                }
                let since = self
                    .waiting
                    .get(&pid)
                    .filter(|(process, _)| process == &child.process)
                    .map_or(now, |(_, since)| *since);
                if now.saturating_sub(since) < 5_000 {
                    waiting.insert(pid, (child.process.clone(), since));
                    continue;
                }
                let id = uuid::Uuid::new_v4().to_string();
                let mut line = Line::new(
                    id.clone(),
                    RunningKind::Command,
                    short(&child.name),
                    RunningBy::Process,
                    since,
                );
                line.process = Some(child.process.clone());
                line.shown.stops = Stops::Here;
                self.lines.insert(id, line);
                changed = true;
            }
            if before == family.len() {
                break;
            }
        }
        self.waiting = waiting;
        changed
    }
}

pub(super) fn stop(app: &App, process: &Process) -> Result<(), Refusal> {
    let pid = i32::try_from(process.pid)
        .ok()
        .and_then(Pid::from_raw)
        .ok_or_else(gone)?;
    let tree = still_runs::in_time(Process::tree)
        .flatten()
        .ok_or_else(gone)?;
    if process.pid <= 1
        || protected(&tree).contains(&process.pid)
        || !still_runs::is_there(app.settings.what_runs, process.clone())
    {
        return Err(gone());
    }
    let mut all = app.running.lock();
    if all.iter().any(|r| r.root.as_ref() == Some(process)) {
        return Err(gone());
    }
    let line = all
        .iter_mut()
        .flat_map(|r| r.lines.values_mut())
        .find(|l| l.process.as_ref() == Some(process) && l.ended.is_none())
        .ok_or_else(gone)?;
    // One child only. Its process group can include the agent itself.
    if !line.stopping {
        kill_process(pid, Signal::TERM).map_err(|_| {
            Refusal::invalid("Couldn’t stop this command. Check whether it’s still running.")
        })?;
        line.stopping = true;
    }
    Ok(())
}
