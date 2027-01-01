//! Prepared turns for the server's tests and for the window built against it.

use std::collections::{BTreeMap, VecDeque};
use std::fmt;
use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

use super::*;
use nonlinear_wire::{AiProgram, ChatPlace, ChatSetting, ChatStep, Tuning};

#[derive(Clone, Default)]
pub struct Prepared(Arc<Mutex<Answers>>);

#[derive(Default)]
struct Answers {
    program: Option<(crate::Places, std::path::PathBuf)>,
    looks: usize,
    #[cfg(test)]
    list: Option<Result<Vec<ModelView>, TalkError>>,
    sign_in: Option<SignedIn>,
    turns: VecDeque<Vec<Heard>>,
    sent: Vec<Said>,
    begun: Vec<i64>,
    ended: Vec<i64>,
    to: BTreeMap<i64, ReplyTo>,
    forgot: bool,
}

impl fmt::Debug for Prepared {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("Prepared")
    }
}

impl Prepared {
    /// A script made with stand_in, by its whole path. Nothing from a page can name it.
    pub fn program(home: &Path, path: &Path) -> Self {
        let prepared = Self::default();
        prepared.answers().program = Some((crate::Places::under(home), path.into()));
        prepared
    }

    fn answers(&self) -> MutexGuard<'_, Answers> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn prepare(&self, turn: Vec<Heard>) {
        self.answers().turns.push_back(turn);
    }
    pub fn forget(&self) {
        self.answers().forgot = true;
    }
    pub fn signed_in(&self, how: SignedIn) {
        self.answers().sign_in = Some(how);
    }
    #[cfg(test)]
    pub(crate) fn list(&self, list: Result<Vec<ModelView>, TalkError>) {
        self.answers().list = Some(list);
    }
    pub fn looks(&self) -> usize {
        self.answers().looks
    }
    pub fn begun(&self) -> Vec<i64> {
        self.answers().begun.clone()
    }
    pub fn ended(&self) -> Vec<i64> {
        self.answers().ended.clone()
    }
    pub fn sent(&self) -> Vec<Said> {
        self.answers().sent.clone()
    }
    /// Nobody can answer before they were asked. The clock of the chats can take a message out
    /// of the queue before the call that brought it does. Then the call is over before the
    /// message gets here, so this waits for it. Without one, nothing is said.
    pub fn reply(&self, chat: i64, heard: Heard) {
        let until = Instant::now() + Duration::from_secs(2);
        loop {
            let to = self.answers().to.get(&chat).cloned();
            if let Some(to) = to {
                to.send(heard);
                return;
            }
            if Instant::now() > until {
                return;
            }
            thread::sleep(Duration::from_millis(5));
        }
    }
}

impl TalkWith for Prepared {
    fn models(&self, account: &Account, _: &AtomicBool) -> Result<Vec<ModelView>, TalkError> {
        if account.program != AiProgram::Claude || account.id.is_some() {
            return Ok(vec![]);
        }
        self.answers().looks += 1;
        #[cfg(test)]
        if let Some(list) = self.answers().list.take() {
            return list;
        }
        Ok((1..=2)
            .map(|id| ModelView {
                can_work: None,
                id,
                name: id.to_string(),
                place: ChatPlace::Account {
                    program: AiProgram::Claude,
                    account: None,
                },
                can: vec![ChatSetting::Steps {
                    name: "effort".into(),
                    label: "Effort".into(),
                    steps: ["low", "high"]
                        .map(|value| ChatStep {
                            value: value.into(),
                            label: value.into(),
                        })
                        .into(),
                    usual: "low".into(),
                }],
                usual: Tuning::default(),
                note: Some("For tests. No message leaves this Mac.".into()),
            })
            .collect())
    }
    fn sign_in(&self, _: &Account, _: &AtomicBool) -> Option<SignedIn> {
        Some(self.answers().sign_in.clone().unwrap_or(SignedIn::Plan))
    }
    fn start(
        &self,
        chat: i64,
        folder: &Path,
        run: &ChatToRun,
        account: Option<&Account>,
        _: &AtomicBool,
    ) -> Result<Box<dyn Talk>, TalkError> {
        let mut answers = self.answers();
        if run.their_id.is_some() && std::mem::take(&mut answers.forgot) {
            return Err(TalkError::Forgotten);
        }
        answers.begun.push(chat);
        if let Some((places, path)) = &answers.program {
            let account = account.ok_or(TalkError::SignIn)?;
            if !path.is_absolute() {
                return Err(TalkError::NoProgram);
            }
            let own = places.folder_of(account);
            let mut command =
                crate::programs::starts(places, path, &[], account.program, own.as_deref());
            command.current_dir(folder);
            return Pipe::start(command);
        }
        Ok(Box::new(Conversation(self.clone(), chat)))
    }
}

struct Conversation(Prepared, i64);

impl Talk for Conversation {
    fn say(&mut self, message: &Said) -> Result<(), TalkError> {
        let mut answers = self.0.answers();
        answers.sent.push(message.clone());
        let to = message.answer.clone();
        answers.to.insert(self.1, to.clone());
        let turn = answers.turns.pop_front().unwrap_or_else(|| {
            vec![
                Heard::Words("Here is ".into()),
                Heard::Words("an answer.".into()),
                Heard::TurnEnded,
            ]
        });
        thread::Builder::new()
            .spawn(move || {
                for one in turn {
                    if !to.send(one) {
                        break;
                    }
                }
            })
            .map_err(|_| TalkError::Failed)?;
        Ok(())
    }

    fn stop_turn(&mut self) -> Result<(), TalkError> {
        self.0.reply(self.1, Heard::TurnEnded);
        Ok(())
    }

    fn end(self: Box<Self>) {
        let mut answers = self.0.answers();
        answers.to.remove(&self.1);
        answers.ended.push(self.1);
    }
}

// The script takes one JSON string on each line. It answers with lines that
// begin with "words ", then "end". Nothing else is shown, even on failure.
struct Pipe {
    gone: Arc<AtomicBool>,
    stop: std::sync::mpsc::SyncSender<()>,
    stopped: thread::JoinHandle<()>,
    input: std::sync::mpsc::SyncSender<Said>,
}

impl Pipe {
    fn start(command: std::process::Command) -> Result<Box<dyn Talk>, TalkError> {
        use crate::programs::{Asked, LAST_WORDS, never_waits};
        use std::io::{self, Read, Write};
        use std::process::Stdio;
        use std::sync::mpsc::{RecvTimeoutError, sync_channel};
        let mut child = Asked::start(command, Stdio::piped(), Stdio::piped())
            .map_err(|_| TalkError::NoProgram)?;
        let mut input = child.program.stdin.take().ok_or(TalkError::Failed)?;
        let mut output = child.program.stdout.take().ok_or(TalkError::Failed)?;
        let mut err = child.program.stderr.take().ok_or(TalkError::Failed)?;
        never_waits(&output)
            .and_then(|()| never_waits(&err))
            .map_err(|_| TalkError::Failed)?;
        let (send, requests) = sync_channel::<Said>(1);
        let (write, writing) = sync_channel::<Said>(1);
        let failed = |_: io::Error| TalkError::Failed;
        thread::Builder::new()
            .spawn(move || {
                for said in writing {
                    if serde_json::to_writer(&mut input, &said.words).is_err()
                        || input.write_all(b"\n").is_err()
                    {
                        said.answer.send(Heard::Ended(None));
                        break;
                    }
                }
            })
            .map_err(failed)?;
        let gone = Arc::new(AtomicBool::new(false));
        let ended = gone.clone();
        // Drain even between turns. Only hand a new question to the writer
        // after the pipe has run dry, so a late line can't start its answer.
        thread::Builder::new()
            .spawn(move || {
                let mut answer: Option<ReplyTo> = None;
                let mut line = Vec::new();
                let mut piece = [0; 16384];
                let mut since = None;
                loop {
                    if ended.load(Ordering::SeqCst)
                        && since.get_or_insert_with(Instant::now).elapsed() >= LAST_WORDS
                    {
                        break;
                    }
                    let drained = matches!(err.read(&mut piece), Ok(1..));
                    match output.read(&mut piece) {
                        Ok(0) => break,
                        Ok(n) => {
                            for &byte in &piece[..n] {
                                if byte != b'\n' {
                                    if answer.is_some() && line.len() <= 4 << 20 {
                                        line.push(byte);
                                    }
                                    continue;
                                }
                                if let Some(to) = &answer
                                    && line.len() <= 4 << 20
                                    && let Ok(text) = std::str::from_utf8(&line)
                                {
                                    if text == "end" {
                                        to.send(Heard::TurnEnded);
                                        answer = None;
                                    } else if let Some(words) = text.strip_prefix("words ")
                                        && !to.send(Heard::Words(words.into()))
                                    {
                                        answer = None;
                                    }
                                }
                                line.clear();
                            }
                        }
                        Err(e) if e.kind() == io::ErrorKind::WouldBlock => {
                            if answer.is_none()
                                && let Ok(said) = requests.try_recv()
                            {
                                answer = Some(said.answer.clone());
                                if write.try_send(said).is_err() {
                                    break;
                                }
                            } else if !drained {
                                thread::sleep(Duration::from_millis(5));
                            }
                        }
                        Err(e) if e.kind() == io::ErrorKind::Interrupted => {}
                        Err(_) => break,
                    }
                }
                ended.store(true, Ordering::SeqCst);
                if let Some(to) = answer.or_else(|| requests.try_recv().ok().map(|s| s.answer)) {
                    to.send(Heard::Ended(None));
                }
            })
            .map_err(failed)?;
        let (stop, stopping) = sync_channel(1);
        let ended = gone.clone();
        let stopped = thread::Builder::new()
            .spawn(move || {
                let pause = Duration::from_millis(5);
                while !child.has_ended()
                    && stopping.recv_timeout(pause) == Err(RecvTimeoutError::Timeout)
                {
                }
                ended.store(true, Ordering::SeqCst);
            })
            .map_err(failed)?;
        Ok(Box::new(Self {
            stop,
            stopped,
            input: send,
            gone,
        }))
    }
}

impl Talk for Pipe {
    fn say(&mut self, words: &Said) -> Result<(), TalkError> {
        self.input
            .try_send(words.clone())
            .map_err(|_| TalkError::Failed)
    }
    fn has_ended(&self) -> bool {
        self.gone.load(Ordering::SeqCst)
    }
    fn stop_turn(&mut self) -> Result<(), TalkError> {
        // This line protocol has no interrupt command.
        Err(TalkError::Failed)
    }
    fn end(self: Box<Self>) {
        // It may already have ended. The guard ends the group even on a panic.
        let _ = self.stop.send(());
        let _ = self.stopped.join();
    }
}
