//! What came of a command: what is printed of it, where, and the exit code.

use nonlinear_wire::Notice;
use serde_json::{Value, json};

use crate::commands::Ready;
use crate::output::{Printed, To, What, print};

pub(crate) const WORKED: u8 = 0;
pub(crate) const FAILED: u8 = 1;
pub(crate) const STAND_DOWN: u8 = 2;

/// What worked: what it gave back, and the same in words.
pub(crate) struct Done {
    pub ok: Value,
    pub text: String,
    pub notice: Option<Notice>,
    /// The command that shows all of a list, if this isn't all of it.
    pub more: Option<String>,
    pub held: Option<nonlinear_wire::HeldForOwner>,
}

/// What didn't.
#[derive(Default)]
pub(crate) struct Failed {
    pub stand_down: Option<Box<str>>,
    /// The server checked earlier tries of this request too.
    pub nothing_done: bool,
    pub message: String,
    pub detail: Value,
    /// What `non` itself can add to what the server said: which command to type.
    pub hint: Option<String>,
    pub notice: Option<Box<Notice>>,
}

impl Failed {
    pub(crate) fn new(message: impl Into<String>) -> Failed {
        Failed {
            message: message.into(),
            ..Failed::default()
        }
    }

    /// Whether another run of the same agent is where this one wants to be.
    pub(crate) fn is_kept_out(&self) -> bool {
        self.stand_down.as_deref() == Some("name_in_use")
    }

    pub(crate) fn is_retired(&self) -> bool {
        self.stand_down.as_deref() == Some(nonlinear_wire::RETIRED)
    }

    pub(crate) fn code(&self) -> u8 {
        if self.stand_down.is_some() {
            STAND_DOWN
        } else {
            FAILED
        }
    }

    pub(crate) fn json(&self) -> Value {
        json!({
            "stand_down": self.stand_down,
            "message": self.message,
            "detail": self.detail,
        })
    }

    pub(crate) fn text(&self) -> String {
        match &self.hint {
            Some(hint) => format!("{}\n{hint}", self.message),
            None => self.message.clone(),
        }
    }
}

impl From<String> for Failed {
    fn from(message: String) -> Failed {
        Failed::new(message)
    }
}

/// Says a crash in words. What the crash itself says is for whoever reads the
/// source, so only its place is given.
pub(crate) fn crashed(json: bool, at: Option<&str>) -> u8 {
    Ending::new(json, false).end(Err(Failed::new(crash(at))), None)
}

/// The words about a crash.
pub(crate) fn crash(at: Option<&str>) -> String {
    let at = at.map(|at| format!(" For a bug report: {at}"));
    format!(
        "Something went wrong inside `non`, and it isn't known what was done. Look at the issue \
         before you try again.{}",
        at.unwrap_or_default()
    )
}

/// Prints what came of a command, and decides the exit code.
pub(crate) struct Ending {
    pub json: bool,
    pub practice: bool,
    pub markdown: bool,
    pub search: bool,
    /// Something was to be changed. Once it is, trouble with printing is no failure.
    changes: bool,
    /// What couldn't be printed.
    lost: Vec<To>,
    trouble: Option<String>,
}

impl Ending {
    pub(crate) fn new(json: bool, changes: bool) -> Ending {
        Ending {
            json,
            practice: false,
            markdown: false,
            search: false,
            changes,
            lost: Vec::new(),
            trouble: None,
        }
    }

    pub(crate) fn print(&mut self, to: To, what: What) {
        match print(to, what) {
            Printed::Yes => {}
            // As `head` does. That is no trouble.
            Printed::NobodyReads => self.lost.push(to),
            Printed::No(error) => {
                self.lost.push(to);
                self.trouble = Some(error.to_string());
            }
        }
    }

    pub(crate) fn end(mut self, done: Result<Done, Failed>, ready: Option<&Ready>) -> u8 {
        let (code, notice) = match done {
            Ok(done) => {
                if self.json {
                    let mut document = json!({ "ok": done.ok, "notice": done.notice });
                    if self.search {
                        crate::find::as_json(&mut document);
                    }
                    if self.practice {
                        document["practice"] = json!(true);
                    }
                    // Only then, so that nobody has to look what is in it.
                    if let Some(more) = done.more {
                        document["more"] = json!(more);
                    }
                    if let Some(held) = done.held {
                        document["held"] = json!(held);
                    }
                    self.print(To::Output, What::Json(&document));
                } else {
                    if self.practice {
                        self.print(
                            if self.markdown {
                                To::Errors
                            } else {
                                To::Output
                            },
                            What::Text("Practice"),
                        );
                    }
                    self.print(
                        To::Output,
                        if self.markdown {
                            What::Markdown(&done.text)
                        } else {
                            What::Text(&done.text)
                        },
                    );
                }
                (WORKED, done.notice)
            }
            Err(failed) => {
                if self.json {
                    let mut document = json!({ "error": failed.json(), "notice": failed.notice });
                    if self.practice {
                        document["practice"] = json!(true);
                    }
                    self.print(To::Output, What::Json(&document));
                } else {
                    if self.practice && failed.message != crate::client::REAL_BOARD {
                        self.print(To::Errors, What::Text("Practice"));
                    }
                    self.print(To::Errors, What::Text(&failed.text()));
                }
                (failed.code(), failed.notice.map(|notice| *notice))
            }
        };
        self.last_words(code, notice, ready)
    }

    /// The notice as the very last line, where everything else of this kind went,
    /// and then the word that it was read.
    pub(crate) fn last_words(
        mut self,
        code: u8,
        notice: Option<Notice>,
        ready: Option<&Ready>,
    ) -> u8 {
        let to = if self.json || (code == WORKED && !self.markdown) {
            To::Output
        } else {
            To::Errors
        };
        if let Some(notice) = notice {
            // One without words is only marked: the answer above has said it.
            if !self.json && !notice.line.is_empty() {
                self.print(to, What::Text(&format!("\n{}", notice.line)));
            }
            if let Some(ready) = ready
                && !self.lost.contains(&to)
            {
                ready.client.told(&ready.place, &notice);
            }
        }
        let Some(trouble) = self.trouble.take() else {
            return code;
        };
        if !self.json {
            let what = if self.changes && code == WORKED {
                "It was done, but what came of it"
            } else {
                "The answer"
            };
            let why = format!("{what} couldn't be written out. Details: {trouble}");
            print(To::Errors, What::Text(&why));
        }
        if self.changes { code } else { code.max(FAILED) }
    }
}
