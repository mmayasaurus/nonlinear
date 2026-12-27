//! A program that speaks MCP to the real `non mcp`, one line of JSON at a time.

use std::io::{BufRead, BufReader, Read, Write};
use std::process::{Child, ChildStdin, Command, ExitStatus, Stdio};
use std::sync::mpsc::{Receiver, channel};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use serde_json::{Value, json};

use super::{Agent, Team, to_start};

/// How long anything may take. Nothing here waits for ever.
const PATIENCE: Duration = Duration::from_secs(60);

pub struct Mcp<'a> {
    team: &'a Team,
    child: Child,
    input: Option<ChildStdin>,
    lines: Receiver<String>,
    errors: Option<JoinHandle<String>>,
    last: u64,
}

/// What a tool answered.
#[derive(Debug, PartialEq, Eq)]
pub struct Answer {
    pub text: String,
    pub error: bool,
}

impl<'a> Mcp<'a> {
    /// Starts it for an agent, and does nothing else yet.
    pub fn silent(agent: &Agent<'a>) -> Mcp<'a> {
        Mcp::of(agent.team, agent.command(&["mcp"]))
    }

    pub fn of(team: &'a Team, mut command: Command) -> Mcp<'a> {
        // The Mac can hold up the first start of a new file for a minute when it is busy.
        // That isn't what is waited for here.
        to_start();
        let mut child = command.stdin(Stdio::piped()).spawn().unwrap();
        let (say, lines) = channel();
        let output = BufReader::new(child.stdout.take().unwrap());
        thread::spawn(move || {
            for line in output.lines() {
                if say.send(line.unwrap()).is_err() {
                    break;
                }
            }
        });
        let mut errors = child.stderr.take().unwrap();
        let errors = thread::spawn(move || {
            let mut all = String::new();
            errors.read_to_string(&mut all).unwrap();
            all
        });
        Mcp {
            team,
            input: child.stdin.take(),
            child,
            lines,
            errors: Some(errors),
            last: 0,
        }
    }

    /// Starts it, and goes through what both sides say first.
    pub fn start(agent: &Agent<'a>) -> Mcp<'a> {
        let mut mcp = Mcp::silent(agent);
        mcp.begin("2025-11-25");
        mcp
    }

    pub fn begin(&mut self, version: &str) -> Value {
        let begun = self.ask(
            "initialize",
            json!({
                "protocolVersion": version,
                "capabilities": {},
                "clientInfo": { "name": "test", "version": "1" },
            }),
        );
        self.write(&json!({ "jsonrpc": "2.0", "method": "notifications/initialized" }));
        begun["result"].clone()
    }

    pub fn write(&mut self, message: &Value) {
        let line = format!("{}\n", self.team.real(&message.to_string()));
        self.write_bytes(line.as_bytes());
    }

    /// Exactly these, whatever they are.
    pub fn write_bytes(&mut self, bytes: &[u8]) {
        let input = self.input.as_mut().unwrap();
        input.write_all(bytes).unwrap();
        input.flush().unwrap();
    }

    /// The next line that it says. All of them have to be messages of the protocol.
    pub fn read(&mut self) -> Value {
        let line = self.lines.recv_timeout(PATIENCE).expect("it says nothing");
        let message = serde_json::from_str(&self.team.plain(&line));
        let message: Value = message.unwrap_or_else(|_| panic!("that is no message: {line}"));
        assert_eq!(message["jsonrpc"], "2.0", "{line}");
        message
    }

    /// Asks for something without waiting, and gives back the number of the request.
    pub fn send(&mut self, method: &str, params: Value) -> u64 {
        self.last += 1;
        let id = self.last;
        self.write(&json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params }));
        id
    }

    pub fn ask(&mut self, method: &str, params: Value) -> Value {
        let id = self.send(method, params);
        let answer = self.read();
        assert_eq!(answer["id"], id, "{answer}");
        answer
    }

    /// Uses a tool, as the program does for its agent.
    pub fn uses(&mut self, tool: &str, given: Value) -> Answer {
        let answer = self.ask("tools/call", json!({ "name": tool, "arguments": given }));
        Answer::of(&answer)
    }

    /// What a tool says that has to work.
    pub fn does(&mut self, tool: &str, given: Value) -> String {
        let answer = self.uses(tool, given);
        assert!(!answer.error, "{tool}: {}", answer.text);
        answer.text
    }

    /// What a tool says that has to fail.
    pub fn fails(&mut self, tool: &str, given: Value) -> String {
        let answer = self.uses(tool, given);
        assert!(answer.error, "{tool}: {}", answer.text);
        answer.text
    }

    /// Ends its input, and waits until it is gone. Gives back what it still said, how it
    /// ended, and everything that went to the errors.
    pub fn end(mut self) -> (Vec<String>, ExitStatus, String) {
        drop(self.input.take());
        let status = self.gone();
        let left = self.lines.iter().collect();
        let errors = self.errors.take().unwrap().join().unwrap();
        (left, status, self.team.plain(&errors))
    }

    fn gone(&mut self) -> ExitStatus {
        let since = Instant::now();
        loop {
            if let Some(status) = self.child.try_wait().unwrap() {
                return status;
            }
            assert!(since.elapsed() < PATIENCE, "it doesn't end");
            thread::sleep(Duration::from_millis(5));
        }
    }
}

impl Answer {
    pub fn of(message: &Value) -> Answer {
        let result = &message["result"];
        let content = result["content"].as_array();
        let content = content.unwrap_or_else(|| panic!("{message}"));
        assert_eq!(content.len(), 1, "{message}");
        assert_eq!(content[0]["type"], "text", "{message}");
        Answer {
            text: content[0]["text"].as_str().unwrap().into(),
            error: result["isError"] == true,
        }
    }
}

impl Drop for Mcp<'_> {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}
