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

// Timestamp arrival, not consumption. The reader can be waiting on the Mac.
pub(super) type Event = Result<(Instant, Value), TalkError>;

#[derive(Clone, Copy)]
pub(super) enum Protocol {
    Claude,
    Codex { works: bool },
}

#[derive(Default)]
struct Inbox {
    closed: bool,
    dedicated: Option<String>,
    replies: BTreeMap<u64, Option<SyncSender<Value>>>,
    turns: BTreeMap<String, (i64, SyncSender<Event>)>,
}

impl Process {
    pub fn start(command: Command, protocol: Protocol) -> Result<Self, TalkError> {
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
                    let read = out.by_ref().take(4 << 20).read_until(b'\n', &mut bytes);
                    if matches!(read, Ok(0)) {
                        reading.close();
                        return;
                    }
                    // An incomplete or oversized line and a rejected envelope are
                    // failures even after words. Never pass on a parser diagnostic.
                    let at = Instant::now();
                    if read.is_err()
                        || bytes.last() != Some(&b'\n')
                        || !serde_json::from_slice(&bytes)
                            .is_ok_and(|line| reading.route(line, protocol, at))
                    {
                        reading.fail();
                        return;
                    }
                }
            })
            .map_err(failed)?;
        Ok(Self { child, link })
    }

    pub fn pid(&self) -> u32 {
        self.child.program.id()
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

    fn fail(&self) {
        let turns = {
            let mut inbox = self.inbox();
            inbox.closed = true;
            inbox.replies.clear();
            std::mem::take(&mut inbox.turns)
        };
        for (_, to) in turns.into_values() {
            Self::failed(to);
        }
    }

    fn failed(to: SyncSender<Event>) {
        // Queue behind the words already sent. A full chat cannot hold up another.
        if let Err(TrySendError::Full(last)) = to.try_send(Err(TalkError::Failed)) {
            let _ = thread::Builder::new().spawn(move || to.send(last));
        }
    }

    fn route(&self, line: Value, protocol: Protocol, at: Instant) -> bool {
        use super::codex::{self, Scope};
        let codex = matches!(protocol, Protocol::Codex { .. });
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
            if codex
                && (line.get("params").is_some()
                    || (line.get("result").is_some() == line.get("error").is_some()))
            {
                return false;
            }
            let Some(to) = inbox.replies.remove(&id) else {
                return false;
            };
            if let Some(to) = to {
                let _ = to.try_send(line);
            }
            return true;
        }
        let key = if let Protocol::Codex { works } = protocol {
            let p = &line["params"];
            let thread = p["threadId"]
                .as_str()
                .or_else(|| p["thread"]["id"].as_str());
            if let Some(thread) = thread
                && inbox.turns.contains_key(thread)
            {
                thread.to_owned()
            } else {
                // The same allowlist also guards notifications outside a turn.
                return match codex::scope(&line, works) {
                    Some(Scope::Account) => {
                        let signed_out =
                            line["method"] == "account/updated" && p["authMode"] != "chatgpt";
                        inbox.turns.retain(|_, (_, to)| {
                            if to.try_send(Ok((at, line.clone()))).is_ok() {
                                true
                            } else {
                                Self::failed(to.clone());
                                false
                            }
                        });
                        !signed_out
                    }
                    Some(Scope::Service) => true,
                    Some(Scope::Thread) if works => thread.is_some_and(|thread| {
                        // thread/started can precede the reply to thread/start.
                        inbox.dedicated.get_or_insert_with(|| thread.to_owned()) == thread
                            && inbox.turns.is_empty()
                            && p.get("turnId").is_none()
                    }),
                    // Only already checked, tool-free notifications can arrive late.
                    Some(_) if !works => true,
                    _ => false,
                };
            }
        } else {
            if line["type"] == "keep_alive" && inbox.turns.is_empty() {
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
                to.send(Ok((at, line))).is_ok()
            }
            Some((_, to)) => {
                // A stalled chat must not break the other chats of this account.
                if to.try_send(Ok((at, line))).is_err() {
                    Self::failed(to.clone());
                    inbox.turns.remove(&key);
                }
                true
            }
            None => false,
        }
    }

    // Even requests whose replies we ignore need distinct numbers.
    pub fn interrupt(&self, mut line: Value) -> Result<(), TalkError> {
        let id = self.next.fetch_add(1, Ordering::Relaxed);
        line["id"] = id.into();
        self.inbox().replies.insert(id, None);
        self.send(line).inspect_err(|_| {
            self.inbox().replies.remove(&id);
        })
    }

    pub fn send(&self, line: Value) -> Result<(), TalkError> {
        if self.inbox().closed {
            return Err(TalkError::Failed);
        }
        self.write.try_send(line).map_err(|_| TalkError::Failed)
    }

    pub fn ask(&self, line: Value, stop: &AtomicBool) -> Result<Value, TalkError> {
        self.ask_for(line, stop, Duration::from_secs(12))
    }

    pub fn ask_for(
        &self,
        mut line: Value,
        stop: &AtomicBool,
        wait: Duration,
    ) -> Result<Value, TalkError> {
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
        self.inbox().replies.insert(id, Some(to));
        self.send(line).inspect_err(|_| {
            self.inbox().replies.remove(&id);
        })?;
        let since = Instant::now();
        let result = loop {
            if stop.load(Ordering::Relaxed) || since.elapsed() >= wait {
                break Err(TalkError::Failed);
            }
            match reply.recv_timeout(Duration::from_millis(50)) {
                Ok(message) => break Ok(message),
                Err(std::sync::mpsc::RecvTimeoutError::Timeout) => (),
                Err(_) => break Err(TalkError::Failed),
            }
        };
        // One reply may still arrive after Stop or timeout on a shared pipe.
        if let Some(slot) = self.inbox().replies.get_mut(&id) {
            *slot = None;
        }
        result
    }

    pub fn listen(&self, thread: &str, said: i64) -> Result<Receiver<Event>, TalkError> {
        // Codex shares its reader across chats. Allow a burst of deltas
        // while one chat is saving, but keep a bound for a stalled reader.
        let (to, events) = sync_channel(if thread.is_empty() { 256 } else { 8192 });
        let mut inbox = self.inbox();
        if inbox.closed
            || inbox.turns.contains_key(thread)
            || inbox.dedicated.as_deref().is_some_and(|id| id != thread)
        {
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

#[test]
fn a_late_reply_to_a_stopped_request_belongs_to_that_request_alone() {
    let (write, requests) = sync_channel(1);
    let link = Link {
        write,
        next: AtomicU64::new(1),
        inbox: Mutex::default(),
    };
    let stop = AtomicBool::new(false);
    let protocol = Protocol::Codex { works: false };
    let _other = link.listen("other", 1).unwrap();
    thread::scope(|s| {
        let asking = s.spawn(|| link.ask(serde_json::json!({"method":"config/read"}), &stop));
        let request = requests.recv().unwrap();
        stop.store(true, Ordering::SeqCst);
        assert!(asking.join().unwrap().is_err());
        let reply = serde_json::json!({"id":request["id"],"result":{}});
        assert!(link.route(reply.clone(), protocol, Instant::now()));
        assert!(!link.route(reply, protocol, Instant::now()));
    });
}
