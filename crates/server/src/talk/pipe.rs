//! Both programs take one JSON object per line. Replies go by request number.
//! Codex also names the thread on each piece of an answer.
use std::collections::BTreeMap;
use std::io::{self, BufRead, BufReader, Read, Write};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{Receiver, SyncSender, TrySendError, sync_channel};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

use serde_json::Value;

use super::TalkError;
use crate::programs::Asked;

pub(super) struct Process {
    child: Asked,
    pub link: Arc<Link>,
}

// Only the chat handles hold the child. Ending the last chat must break a
// blocked write, even when its reader is waiting for the chat lock.
pub(super) struct Link {
    write: SyncSender<Value>,
    next: AtomicU64,
    inbox: Mutex<Inbox>,
}

pub(super) type Event = Result<Value, TalkError>;

#[derive(Default)]
struct Inbox {
    closed: bool,
    replies: BTreeMap<u64, SyncSender<Value>>,
    turns: BTreeMap<String, (i64, SyncSender<Event>)>,
}

impl Process {
    pub fn start(command: Command, codex: bool) -> Result<Self, TalkError> {
        let mut child = Asked::start(command, Stdio::piped(), Stdio::piped())
            .map_err(|_| TalkError::NoProgram)?;
        let mut input = child.program.stdin.take().ok_or(TalkError::Failed)?;
        let output = child.program.stdout.take().ok_or(TalkError::Failed)?;
        let mut err = child.program.stderr.take().ok_or(TalkError::Failed)?;
        let failed = |_: io::Error| TalkError::Failed;
        thread::Builder::new()
            .spawn(move || {
                // It can contain the owner's words or sign-in.
                let _ = io::copy(&mut err, &mut io::sink());
            })
            .map_err(failed)?;
        let (write, writing) = sync_channel(32);
        let link = Arc::new(Link {
            write,
            next: AtomicU64::new(1),
            inbox: Mutex::default(),
        });
        let weak = Arc::downgrade(&link);
        thread::Builder::new()
            .spawn(move || {
                for line in writing {
                    if serde_json::to_writer(&mut input, &line).is_err()
                        || input.write_all(b"\n").is_err()
                    {
                        if let Some(link) = weak.upgrade() {
                            link.close();
                        }
                        break;
                    }
                }
            })
            .map_err(failed)?;
        let reading = link.clone();
        thread::Builder::new()
            .spawn(move || {
                let mut out = BufReader::new(output);
                let mut bytes = Vec::new();
                loop {
                    bytes.clear();
                    if out
                        .by_ref()
                        .take(4 << 20)
                        .read_until(b'\n', &mut bytes)
                        .is_err()
                        || bytes.last() != Some(&b'\n')
                    {
                        break;
                    }
                    // Never pass a parser error on. It can quote a line.
                    let Ok(line) = serde_json::from_slice::<Value>(&bytes) else {
                        // A bad line is a failure even if some words came before it. Whoever
                        // still reads those hears of it after them, and waits alone: nobody
                        // else's answer may hang on a chat that has fallen behind.
                        let turns = std::mem::take(&mut reading.inbox().turns);
                        reading.close();
                        for (_, to) in turns.into_values() {
                            if let Err(TrySendError::Full(last)) =
                                to.try_send(Err(TalkError::Failed))
                            {
                                let _ = thread::Builder::new().spawn(move || to.send(last));
                            }
                        }
                        return;
                    };
                    if !reading.route(line, codex) {
                        break;
                    }
                }
                reading.close();
            })
            .map_err(failed)?;
        Ok(Self { child, link })
    }

    pub fn ended(&self) -> bool {
        self.link.inbox().closed || self.child.has_ended()
    }
}

impl Link {
    fn inbox(&self) -> MutexGuard<'_, Inbox> {
        self.inbox.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub(super) fn closed(&self) -> bool {
        self.inbox().closed
    }

    fn close(&self) {
        *self.inbox() = Inbox {
            closed: true,
            ..Inbox::default()
        };
    }

    fn route(&self, line: Value, codex: bool) -> bool {
        let mut inbox = self.inbox();
        if inbox.closed || !line.is_object() {
            return false;
        }
        let id = if codex {
            if line.get("method").is_none() {
                line["id"].as_u64()
            } else {
                None
            }
        } else if line["type"] == "control_response" {
            line["response"]["request_id"]
                .as_str()
                .and_then(|s| s.parse().ok())
        } else {
            None
        };
        if let Some(id) = id {
            if let Some(to) = inbox.replies.remove(&id) {
                let _ = to.try_send(line);
            }
            return true;
        }
        let key = if codex {
            let method = line["method"].as_str();
            let signed_out =
                method == Some("account/updated") && line["params"]["authMode"] != "chatgpt";
            if signed_out || method == Some("account/rateLimits/updated") {
                inbox
                    .turns
                    .retain(|_, (_, to)| to.try_send(Ok(line.clone())).is_ok());
                return !signed_out;
            }
            if method == Some("mcpServer/startupStatus/updated") {
                return false;
            }
            let Some(thread) = line["params"]["threadId"].as_str() else {
                // Never answer a request for approval, even an unfamiliar one.
                return line.get("id").is_none() && line["params"].get("item").is_none();
            };
            thread.to_owned()
        } else {
            if line["type"] == "keep_alive" {
                return true;
            }
            String::new()
        };
        match inbox.turns.get(&key) {
            Some((_, to)) if !codex => {
                // Only this chat uses the pipe. Let the reader catch up without
                // holding the lock that Stop needs to close the connection.
                let to = to.clone();
                drop(inbox);
                to.send(Ok(line)).is_ok()
            }
            Some((_, to)) => {
                // A stalled chat must not break the other chats of this account.
                if to.try_send(Ok(line)).is_err() {
                    inbox.turns.remove(&key);
                }
                true
            }
            // Codex can still report old turns when resuming. Claude has
            // just one turn and must not begin it before our message.
            None => codex,
        }
    }

    // Even requests whose replies we ignore need distinct numbers.
    pub fn interrupt(&self, mut line: Value) -> Result<(), TalkError> {
        line["id"] = self.next.fetch_add(1, Ordering::Relaxed).into();
        self.send(line)
    }

    pub fn send(&self, line: Value) -> Result<(), TalkError> {
        if self.inbox().closed {
            return Err(TalkError::Failed);
        }
        self.write.try_send(line).map_err(|_| TalkError::Failed)
    }

    pub fn ask(&self, mut line: Value, stop: &AtomicBool) -> Result<Value, TalkError> {
        if stop.load(Ordering::Relaxed) {
            return Err(TalkError::Failed);
        }
        let id = self.next.fetch_add(1, Ordering::Relaxed);
        if line["type"] == "control_request" {
            line["request_id"] = id.to_string().into();
        } else {
            line["id"] = id.into();
        }
        let (to, reply) = sync_channel(1);
        self.inbox().replies.insert(id, to);
        let since = Instant::now();
        let result = self.send(line).and_then(|()| {
            loop {
                if stop.load(Ordering::Relaxed) || since.elapsed() >= Duration::from_secs(12) {
                    break Err(TalkError::Failed);
                }
                match reply.recv_timeout(Duration::from_millis(50)) {
                    Ok(message) => break Ok(message),
                    Err(std::sync::mpsc::RecvTimeoutError::Timeout) => (),
                    Err(_) => break Err(TalkError::Failed),
                }
            }
        });
        self.inbox().replies.remove(&id);
        result
    }

    pub fn listen(&self, thread: &str, said: i64) -> Result<Receiver<Event>, TalkError> {
        // Codex shares its reader across chats. Allow a burst of deltas
        // while one chat is saving, but keep a bound for a stalled reader.
        let (to, events) = sync_channel(if thread.is_empty() { 256 } else { 8192 });
        let mut inbox = self.inbox();
        if inbox.closed || inbox.turns.contains_key(thread) {
            return Err(TalkError::Failed);
        }
        inbox.turns.insert(thread.into(), (said, to));
        Ok(events)
    }

    pub fn leave(&self, thread: &str, said: i64) {
        // A late reply to Stop must not unregister the next answer.
        let mut inbox = self.inbox();
        if inbox
            .turns
            .get(thread)
            .is_some_and(|(current, _)| *current == said)
        {
            inbox.turns.remove(thread);
        }
    }
}
