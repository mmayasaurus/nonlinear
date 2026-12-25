//! What goes to the server and what comes back.
//!
//! A call goes to `POST /v1/call` with the caller's key in the header
//! `Authorization: Bearer …`. What is in a call is refused if the server doesn't
//! know it. What is in a reply is not, so that a newer server can say more.

use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use crate::{ListFilter, NewAsk, NewCrew, NewHandoff, NewIssue, Notice, ProofFile, Sign, Snapshot};

/// The largest call, in bytes.
pub const MAX_CALL: usize = 5 * 1024 * 1024;

/// The largest file that can be kept, in bytes.
pub const MAX_FILE: u64 = 500 * 1024 * 1024;

/// The header in which sending or fetching a file says where the agent is: a
/// `Place` as JSON, with every character outside plain ASCII written as `\u`
/// escapes. It may be left out. Then the file still moves, but it is no sign
/// that the agent is there.
pub const PLACE_HEADER: &str = "nonlinear-place";

/// One request.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Call<O = Op> {
    /// Repeating a call with the same id gets the first answer again, and does
    /// nothing new.
    pub request_id: Uuid,
    pub place: Place,
    pub op: O,
}

/// Where a call comes from.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Place {
    /// The agent program.
    pub program: String,
    /// The whole path of the folder it is in.
    pub folder: PathBuf,
    /// The top of the git worktree that the folder is in, if it is in one.
    #[serde(default)]
    pub worktree: Option<PathBuf>,
    /// The agent program's own name for this run, if it has one.
    #[serde(default)]
    pub session: Option<String>,
}

/// What is asked for. The fields are those of the `Store` method of the same
/// name, and the answer is what that gives back.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum Op {
    /// Answers `Me`.
    Whoami,
    /// Starts a session in the call's place, or carries on the one there.
    /// Answers its id.
    SignOn {
        #[serde(default)]
        hooked: bool,
        #[serde(default)]
        wrapped: bool,
        #[serde(default)]
        take_over: bool,
    },
    /// Also fine for an agent that is off shift already.
    SignOff,
    /// Answers a list of `NextItem`. A limit of 0 is none, here and below.
    Next {
        area: Option<String>,
        limit: usize,
    },
    /// Answers a list of `IssueView`.
    List(ListFilter),
    /// Answers a list of areas, each with its number of open issues.
    Areas {
        team: Option<String>,
    },
    /// What the caller has claimed or owns, in any team, as `IssueView`.
    Mine,
    /// Answers an `IssueView`.
    View {
        id: String,
    },
    /// Answers a list of `CommentView`, oldest first.
    Comments {
        id: String,
    },
    /// Answers a list of `Hit`.
    Search {
        words: String,
        limit: usize,
    },
    /// Answers the brief as Markdown.
    Brief {
        id: String,
        part: Option<String>,
    },
    /// Answers a `ClaimReply`. `with` names the other issues of the same command.
    Claim {
        id: String,
        #[serde(default)]
        anyway: bool,
        #[serde(default)]
        with: Vec<String>,
    },
    Unclaim {
        id: String,
        reason: Option<String>,
    },
    /// Answers the comment's number.
    Comment {
        id: String,
        body: String,
    },
    Handoff {
        id: String,
        handoff: NewHandoff,
    },
    /// Puts a file that was sent before on an issue. Answers `Attached`.
    Attach {
        issue: String,
        name: String,
        sha: String,
    },
    Prove {
        id: String,
        line: Option<u32>,
        text: String,
        attachment: Option<ProofFile>,
    },
    /// Answers an `Outcome`.
    Check {
        id: String,
        pass: bool,
        text: String,
    },
    /// Answers the question's number.
    Ask(NewAsk),
    /// Answers a list of `AskView`.
    AskList,
    /// Passes on an answer that the owner gave in chat. `issue` is the question's
    /// number or its issue's ID. Answers the `AskView`.
    AskAnswered {
        issue: String,
        answer: Option<String>,
    },
    /// Without `why`, the issue isn't stuck any more.
    Stuck {
        id: String,
        why: Option<String>,
    },
    /// Answers the issue's ID.
    Create {
        issue: NewIssue,
        #[serde(default)]
        anyway: bool,
    },
    Resolve {
        id: String,
        text: String,
    },
    /// Answers an `Outcome`.
    Done {
        id: String,
        text: String,
    },
    /// Answers the fact's number.
    Learn {
        kind: String,
        text: String,
        source: Option<String>,
        project: Option<i64>,
    },
    /// Only a sign of life. Refused if there is no session to keep going.
    Heard {
        sign: Sign,
    },
    /// The agent has got to see this notice.
    Told {
        notice: Notice,
    },
    Owner(OwnerOp),
}

/// What only the owner may ask for.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum OwnerOp {
    /// Answers the team's number.
    AddTeam {
        prefix: String,
        name: String,
    },
    /// Answers the crew member's number. Its key is only ever in the file.
    AddCrew(NewCrew),
    RenameCrew {
        id: i64,
        name: String,
    },
    Answer {
        ask: i64,
        answer: String,
    },
    RejectReport {
        ask: i64,
    },
    /// Ends the claim on an issue, or moves it to the crew member `move_to`.
    EndClaim {
        id: String,
        move_to: Option<i64>,
    },
    /// Answers an `Outcome`.
    MarkDone {
        id: String,
        text: String,
    },
    SetSecondBackupFolder {
        folder: Option<PathBuf>,
    },
    /// Answers `BackedUp`.
    BackUpNow,
}

/// What came of a backup that was asked for.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum BackedUp {
    Made(Snapshot),
    /// It takes long. If it fails, the owner is told in a notice.
    StillRunning,
}

/// A file that was sent to `PUT /v1/blobs` and is kept now.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Saved {
    /// What `Op::Attach` and `GET /v1/blobs/{sha}` take.
    pub sha: String,
    pub size: u64,
}

/// The answer to a call that worked.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Reply {
    pub ok: Value,
    /// What the agent hasn't heard yet about its questions.
    pub notice: Option<Notice>,
}

/// The answer to one that didn't.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ErrorBody {
    /// Why an agent has to stand down, such as `claimed`. Empty for everything
    /// else that can go wrong.
    pub stand_down: Option<String>,
    pub message: String,
    pub detail: Value,
    pub notice: Option<Notice>,
}

/// What `GET /v1/health` says, to anybody who asks.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Health {
    /// Always `nonlinear`.
    pub name: String,
    pub version: String,
    /// The server's process number, to compare with `ServerFile`.
    pub pid: u32,
}

/// What is in `server.json` in the data folder while the server runs.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ServerFile {
    pub port: u16,
    pub pid: u32,
}
