//! Stop the queue under the same lock as a start. Each chat then gets its
//! own Esc in parallel, so a blocked save cannot hold any other program up.
use super::*;
use std::collections::BTreeSet;

impl Book {
    fn active_turns(&self) -> Vec<i64> {
        self.answers
            .keys()
            .chain(self.starting.keys())
            .copied()
            .collect::<BTreeSet<_>>()
            .into_iter()
            .collect()
    }
}

impl App {
    pub(crate) fn work_stop(&self) -> Result<nonlinear_wire::WorkStop, CoreError> {
        let active = self.talks.book().active_turns();
        let mut stop = self.store.work_stop(&active)?;
        if let Some(window) = &self.settings.window {
            stop.commands = window.runs.names();
        }
        Ok(stop)
    }

    pub(crate) fn stop_all(self: &Arc<Self>, ctx: &Ctx, after_step: bool) -> Result<(), Refusal> {
        let _press = lock(&self.talks.presses);
        self.in_place()?;
        if self.store.has_answered(ctx).unwrap_or(false) {
            return Ok(());
        }
        let deadline = Instant::now() + Duration::from_millis(4750);
        let (end, finishing) = {
            let mut book = self.talks.book();
            self.store.block_work(ctx, book.active_turns())?;
            book.cancel_starts();
            for work in book.work.values() {
                work.deny_step();
            }
            let finishing = if after_step {
                book.answers
                    .keys()
                    .copied()
                    .filter(|&id| book.state(id) == ChatState::Writes)
                    .collect::<BTreeSet<_>>()
            } else {
                BTreeSet::new()
            };
            // Clear the queue here. Owner messages stay on disk. Only live
            // programs and answers need a thread and the chat's own lock.
            let queued = book
                .waiting
                .iter()
                .map(|(id, _)| *id)
                .collect::<BTreeSet<_>>();
            for chat in queued {
                cancel(&mut book, chat);
                if !book.answers.contains_key(&chat) {
                    book.set(self, chat, ChatState::Quiet);
                }
            }
            let end = book
                .running
                .keys()
                .chain(book.answers.keys())
                .chain(book.starting.keys())
                .filter(|id| !finishing.contains(id))
                .copied()
                .collect::<BTreeSet<_>>();
            for &chat in &finishing {
                if let Some(run) = book.running.get_mut(&chat) {
                    run.retire = true;
                }
            }
            (end, finishing)
        };
        // Work is blocked by now, and whoever starts a command looks at that under its lock.
        if let Some(window) = &self.settings.window {
            window.runs.stop_all();
        }
        self.live.name(Part::Running);
        self.own.runs.stop_except(|model| {
            self.own
                .chats_with(model)
                .iter()
                .any(|id| finishing.contains(id))
        });
        self.live.name(Part::Crew);
        self.live.name(Part::Chats);
        let (file_saved, saved) = thread::scope(|scope| {
            let marker = thread::Builder::new().spawn_scoped(scope, || self.store.save_stop_file());
            for chat in end {
                let stop_chat = move || {
                    let gate = self.talks.gate(chat);
                    let _one = match try_gate(&gate) {
                        Some(one) => one,
                        None => {
                            // A reader may hold the gate waiting on a locked
                            // database. End its program before waiting to save.
                            let run = self.talks.book().take_program(chat);
                            if let Some(mut run) = run {
                                let _ = run.program.stop_turn();
                                end_program(self, run);
                            }
                            lock(&gate)
                        }
                    };
                    if stop(self, chat, Stop::All(deadline)).is_err() {
                        save_failed(self);
                    }
                };
                if thread::Builder::new()
                    .spawn_scoped(scope, stop_chat)
                    .is_err()
                {
                    stop_chat();
                }
            }
            let saved = self.store.save_stop(ctx);
            // If this fails, the clock tries again, and so does the next start.
            if saved.is_ok() {
                let _ = forget_held(self, None);
            }
            let file_saved = match marker {
                Ok(job) => matches!(job.join(), Ok(Ok(()))),
                Err(_) => self.store.save_stop_file().is_ok(),
            };
            (file_saved, saved)
        });
        // A program whose start was past its last look may have come up since. It gets no
        // message and ends by itself, and "Everything is stopped" waits for that.
        while matches!(
            self.talks.launching.try_write(),
            Err(TryLockError::WouldBlock)
        ) && Instant::now() < deadline
        {
            thread::sleep(Duration::from_millis(2));
        }
        self.live.name(Part::Crew);
        if !file_saved {
            return Err(Refusal::invalid(if saved.is_ok() {
                "Everything is stopped. Nonlinear saved the setting in the database but couldn’t save the extra stop file. Check the data folder and available disk space."
            } else {
                "Everything is stopped. Nonlinear couldn’t save this setting. Free up disk space and choose Try again before quitting."
            }));
        }
        if saved.is_err() {
            self.settings.log.line("Everything is stopped. The database is busy or full. Nonlinear will try again to save this setting.");
        }
        Ok(())
    }

    pub(crate) fn resume_all(&self, ctx: &Ctx, event: i64) -> Result<(), Refusal> {
        let _press = lock(&self.talks.presses);
        self.in_place()?;
        {
            // A program may have ended while its chat is still being put away. Whoever
            // presses "Resume" right then waits for that, and isn't sent away.
            let (book, _) = self
                .talks
                .ended
                .wait_timeout_while(self.talks.book(), Duration::from_secs(10), |book| {
                    !book.answers.is_empty()
                        || !book.starting.is_empty()
                        || !book.stopping.is_empty()
                })
                .unwrap_or_else(PoisonError::into_inner);
            if !book.answers.is_empty() || !book.starting.is_empty() || !book.stopping.is_empty() {
                return Err(Refusal::invalid(
                    "Some chats are still stopping. Try again once they’ve stopped.",
                ));
            }
        }
        if self.store.work_stopped() {
            self.own.runs.wait_for_the_end();
            // While everything is stopped no new one begins.
            let window = self.settings.window.as_ref();
            let left = window.map(|window| window.runs.left_after(Duration::from_secs(10)));
            if let Some(left) = left.filter(|left| !left.is_empty()) {
                return Err(Refusal::invalid(format!(
                    "Waiting for these commands to stop: {}. Try again when they’ve stopped.",
                    left.join(", ")
                )));
            }
        }
        self.store.resume_all(ctx, event)?;
        self.live.name(Part::Crew);
        self.live.name(Part::Chats);
        Ok(())
    }
}
