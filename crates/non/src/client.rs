//! Talking to the server: finding it, being sure that it is the right one, and
//! asking again when a connection breaks.

use std::collections::BTreeMap;
use std::env;
use std::fs::{self, File};
use std::io::{self, Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::thread;
use std::time::{Duration, Instant};

use nonlinear_wire::{
    CHALLENGE_HEADER, Call, ErrorBody, FolderId, NoServer, Notice, Op, PLACE_HEADER, Place, Reply,
    RunsWith, ServerFile, name_key, quoted,
};
use serde::de::DeserializeOwned;
use serde_json::Value;
use ureq::http::Response;
use ureq::{Agent, Body, Error, SendBody};
use uuid::Uuid;

use crate::from_where::Attachable;
use crate::output::ascii;

/// How long is waited for a server that isn't there.
pub(crate) const WAIT: Duration = Duration::from_secs(5);
/// Between two tries.
const PAUSE: Duration = Duration::from_millis(250);
/// How long an answer may take, and how long a file may stand still.
pub(crate) const PATIENCE: Duration = Duration::from_secs(60);
/// How long a server that is there may take to show who it is, for somebody who
/// doesn't wait for one that isn't.
const HURRIED: Duration = Duration::from_secs(1);
/// How long the word that a notice was read may take. Nobody waits for more.
const BRIEFLY: Duration = Duration::from_secs(1);

/// The longest answer. Comments can hold megabytes each, and there is no limit to
/// how many an issue has.
const LONGEST: u64 = 1024 * 1024 * 1024;

const CREW: &str = nonlinear_wire::CREW_FILE;
const READ: &str = nonlinear_wire::READ_FILE;

/// Whose key goes along.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum SignedIn {
    /// Nobody was named, so this can only look.
    Nobody,
    Crew,
    /// The crew has nobody by that name, so this can only look too.
    Unknown,
}

/// Why there is no answer.
#[derive(Debug)]
pub(crate) enum ClientError {
    /// There is no server, and nothing was sent.
    NotRunning,
    /// The same port can now belong to a restored backup.
    FolderChanged,
    /// It was sent, and the connection broke before there was an answer, so it may
    /// or may not have been done.
    Lost {
        /// The server is there all the same.
        running: bool,
    },
    /// It was sent, and there is no answer in all this time.
    Late(Duration),
    /// What else can go wrong before anything is sent, in words.
    Words(String),
    /// It was sent, and what came back doesn't say what was done. In words too.
    Unclear { why: String, status: Option<u16> },
    /// It was sent, that answer got lost, and this came of a later try.
    Later(Box<ClientError>),
    /// The server said no.
    Refused(Box<ErrorBody>),
}

impl ClientError {
    /// What the server said if it said no, also at a later try.
    pub(crate) fn refusal(self) -> Option<ClientError> {
        match self {
            ClientError::Refused(_) => Some(self),
            ClientError::Later(why) => why.refusal(),
            _ => None,
        }
    }

    /// Whether the server couldn't read the call because of a field that it doesn't know.
    fn is_a_field_too_much(&self) -> bool {
        match self {
            ClientError::Refused(body) => {
                let why = body.detail["why"].as_str();
                why.is_some_and(|why| why.contains("unknown field"))
            }
            ClientError::Later(why) => why.is_a_field_too_much(),
            _ => false,
        }
    }

    /// Whether what was asked for may have been done.
    pub(crate) fn is_unsure(&self) -> bool {
        matches!(
            self,
            ClientError::Lost { .. }
                | ClientError::Late(_)
                | ClientError::Unclear { .. }
                | ClientError::Later(_)
        )
    }

    /// The same, of a try that came after another one was sent and its answer lost.
    fn after_a_loss(self) -> ClientError {
        match self {
            // A stand-down can come before the server looks up the first try.
            ClientError::Refused(body) if body.nothing_done || body.detail["done"] == true => {
                ClientError::Refused(body)
            }
            unsure if unsure.is_unsure() => unsure,
            error => ClientError::Later(Box::new(error)),
        }
    }
}

/// A server that has shown who it is, and the key that it gets.
struct Open {
    port: u16,
    key: String,
    signed_in: SignedIn,
}

impl Open {
    fn at(&self, path: &str) -> String {
        address(self.port, path)
    }

    fn bearer(&self) -> String {
        format!("Bearer {}", self.key)
    }
}

/// Not `localhost`, which can mean another address where something else listens.
fn address(port: u16, path: &str) -> String {
    format!("http://127.0.0.1:{port}{path}")
}

/// The folder, crew number and original name travel together. The same number
/// can mean somebody else in a second data folder.
pub(crate) type RunCrew = (FolderId, i64, String);

pub(crate) const LOST_NUMBER: &str = "The crew member that this run began as isn't there any more. It may have been retired. Ask the owner, and carry on with your work until then.";

pub(crate) struct Client {
    home: PathBuf,
    agent: Agent,
    pub(crate) patience: Duration,
    /// How long the last look for a server may take, or the only one.
    last_look: Duration,
    /// When all of it has to be over, if somebody waits no longer than that.
    until: Option<Instant>,
    /// A tool with an old run name may have to throw even its last answer away.
    pub may_discard: bool,
    /// The name in the form that names are compared in.
    name: Option<String>,
    current: Option<String>,
    /// Only the original name and data folder may use the number of this run.
    pub(crate) crew: Option<RunCrew>,
    /// A run can still check its own retirement if its key is refused mid-command.
    inherited: bool,
    /// For the lifetime of a run, even if somebody else gets the name.
    pub(crate) run_key: Option<String>,
    /// Never repeat a request in the database that replaced this one.
    pub(crate) folder: Option<FolderId>,
    /// With which model the run works that the next call speaks of, if it is said.
    pub(crate) with: Option<RunsWith>,
    /// The server is older than `with` and refuses a call that has it.
    pub(crate) knows_no_with: bool,
    open: Option<Open>,
}

/// The data folder that `NONLINEAR_HOME` names, if it names one.
pub(crate) fn named_home() -> Option<PathBuf> {
    let home = env::var_os("NONLINEAR_HOME")?;
    (!home.is_empty()).then(|| home.into())
}

/// The data folder that `NONLINEAR_HOME` names, or else the usual one, if this copy has one.
pub(crate) fn home() -> Result<PathBuf, String> {
    match named_home() {
        Some(home) => Ok(home),
        None => usual_home(),
    }
}

pub(crate) const REAL_BOARD: &str =
    "This is the practice copy. Work on the real board: leave out --practice.";
pub(crate) const CLOSED: &str =
    "The practice copy isn't open. Open it in Preferences, then try again.";

pub(crate) fn practice_home() -> Result<(PathBuf, bool), String> {
    let data = home()?.canonicalize().map_err(|_| CLOSED)?;
    let folder = nonlinear_wire::practice_folder(&data);
    if !folder.symlink_metadata().is_ok_and(|m| m.is_dir()) {
        return Err("There is no practice copy. Fill it in Preferences, then open it.".into());
    }
    if ServerFile::read(&folder).is_none() {
        return Err(CLOSED.into());
    }
    let path = folder.join(nonlinear_wire::PRACTICE_NOTE);
    if !path.symlink_metadata().is_ok_and(|m| m.is_file()) {
        return Err(CLOSED.into());
    }
    let note = std::fs::read(path).map_err(|_| CLOSED)?;
    let note: nonlinear_wire::PracticeNote = serde_json::from_slice(&note).map_err(|_| CLOSED)?;
    Ok((folder, note.agents))
}

/// Whether `non` needs `NONLINEAR_HOME` to find the data folder.
pub(crate) fn needs_a_named_home() -> bool {
    usual_home().is_err()
}

/// The copy that comes with the app talks to the app.
#[cfg(all(feature = "everyday", not(debug_assertions)))]
fn usual_home() -> Result<PathBuf, String> {
    nonlinear_wire::everyday_folder().ok_or_else(|| {
        "`non` can't find your home folder, so it doesn't know where Nonlinear's data is. Set \
         NONLINEAR_HOME to the data folder, then try again."
            .into()
    })
}

/// Every other copy is for tests, and has to be told.
#[cfg(not(all(feature = "everyday", not(debug_assertions))))]
fn usual_home() -> Result<PathBuf, String> {
    Err(
        "NONLINEAR_HOME isn't set, so `non` doesn't know which Nonlinear to talk to. Set it to \
         the data folder that the server was started with. If you don't know which that is, ask \
         the owner."
            .into(),
    )
}

impl Client {
    pub(crate) fn new(home: PathBuf) -> Client {
        let agent = Agent::config_builder()
            // The key is for this Mac. No proxy gets to see it, whatever the
            // environment says, and it is never sent on to another address.
            .proxy(None)
            .max_redirects(0)
            .http_status_as_error(false)
            .build()
            .into();
        Client {
            home,
            agent,
            patience: PATIENCE,
            last_look: PAUSE,
            until: None,
            may_discard: false,
            name: None,
            current: None,
            crew: None,
            inherited: false,
            run_key: None,
            folder: None,
            with: None,
            knows_no_with: false,
            open: None,
        }
    }

    /// One that waits for an answer no longer than this. It is for a program that asks
    /// by itself, while nobody waits for it, or somebody waits for something else.
    pub(crate) fn hurried(home: PathBuf, patience: Duration) -> Client {
        Client {
            patience,
            last_look: HURRIED.min(patience),
            ..Client::new(home)
        }
    }

    /// The same one, for somebody who waits until then for all that it does together.
    pub(crate) fn until(self, until: Instant) -> Client {
        Client {
            until: Some(until),
            ..self
        }
    }

    /// A quiet wait still needs time to bring back its answer.
    pub(crate) fn allow_for_wait(&mut self, duration: Duration) {
        if let Some(until) = &mut self.until {
            *until = (*until).max(Instant::now() + duration + WAIT);
        }
    }

    /// Whether whoever waits has no time left for anything new.
    pub(crate) fn is_out_of_time(&self) -> bool {
        self.until.is_some_and(|until| until <= Instant::now())
    }

    /// When a server that isn't there has been waited for long enough.
    fn after(&self, wait: Duration) -> Instant {
        let until = Instant::now() + wait;
        self.until.map_or(until, |all| all.min(until))
    }

    /// Only the name passed down by the wrapper goes with its number. A name
    /// given again can belong to somebody else now.
    pub(crate) fn inherit_number(
        &mut self,
        named: &crate::identity::Named,
    ) -> Result<(), &'static str> {
        if named.source == crate::identity::Source::Variable("NONLINEAR_AGENT")
            && let Some(value) = env::var_os(crate::place::RUN_CREW)
        {
            let crew: RunCrew = serde_json::from_slice(value.as_encoded_bytes()).map_err(|_| {
                "Nonlinear can't read this run's crew number. Ask the owner to start a new run."
            })?;
            if crew.2 == name_key(&named.name) {
                self.bind(crew);
            }
        }
        Ok(())
    }

    pub(crate) fn bind(&mut self, crew: RunCrew) {
        self.inherited = true;
        self.crew = Some(crew);
    }

    /// Finds the server and the key of whoever this is. `wait` is how long to wait
    /// for a server that isn't there.
    pub(crate) fn sign_in(
        &mut self,
        name: Option<&str>,
        wait: Duration,
    ) -> Result<SignedIn, ClientError> {
        self.name = name.map(name_key);
        self.open = None;
        self.again(wait, |_, open, _| Ok(Some(open.signed_in)))
    }

    /// Nonlinear's data folder.
    pub(crate) fn home(&self) -> &Path {
        &self.home
    }

    /// The name under which this run found its key after a rename.
    pub(crate) fn current_name(&self, given: String) -> String {
        self.current
            .as_ref()
            .filter(|name| **name != name_key(&given))
            .cloned()
            .unwrap_or(given)
    }

    /// Even while the server is away the agent can still have a key here.
    pub(crate) fn local_crew_key(&mut self, name: &str) -> Result<Option<String>, ClientError> {
        self.name = Some(name_key(name));
        self.crew_key()
    }

    /// The companion keeps the very key that signed this run on.
    pub(crate) fn signed_key(&self) -> Option<String> {
        self.open
            .as_ref()
            .filter(|open| open.signed_in == SignedIn::Crew)
            .map(|open| open.key.clone())
    }

    /// Asks for something. If the connection breaks before there is an answer, it is
    /// sent again as the same request, which never does it twice.
    pub(crate) fn call(
        &mut self,
        place: &Place,
        op: Op,
        wait: Duration,
    ) -> Result<Reply, ClientError> {
        self.call_with_notice(place, op, wait, true)
    }

    /// A lookup, hook or wrapper may throw the answer away.
    pub(crate) fn call_with_notice(
        &mut self,
        place: &Place,
        op: Op,
        wait: Duration,
        is_read: bool,
    ) -> Result<Reply, ClientError> {
        let starting = matches!(op, Op::RunsOn | Op::SignOn { wrapped: true, .. });
        let mut can_retry = starting;
        let mut lost = false;
        let is_read = is_read && !self.may_discard;
        let with = self.with.take().filter(|_| !self.knows_no_with);
        let mut without = with.is_some().then(|| op.clone());
        let mut call = written(place, op, is_read, with)?;
        loop {
            let mut rejected = false;
            let mut result = self.again(wait, |agent, open, patience| {
                let answer = agent
                    .post(open.at("/v1/call"))
                    .config()
                    .timeout_global(Some(patience))
                    .build()
                    .header("Authorization", open.bearer())
                    .header("Content-Type", "application/json")
                    .send(&call[..]);
                let unauthorized = answer
                    .as_ref()
                    .is_ok_and(|response| response.status() == 401);
                let result = reply(answer, patience);
                rejected = unauthorized && matches!(result, Err(ClientError::Refused(_)));
                result
            });
            // Reopening with a new key can't settle a request sent with the old one.
            if lost {
                result = result.map_err(ClientError::after_a_loss);
            }
            lost = result.as_ref().is_err_and(ClientError::is_unsure);
            // Nothing was done then, and what matters is the call itself.
            if result.as_ref().is_err_and(ClientError::is_a_field_too_much)
                && let Some(op) = without.take()
            {
                self.knows_no_with = true;
                call = written(place, op, is_read, None)?;
                continue;
            }
            let after = |error: ClientError| if lost { error.after_a_loss() } else { error };
            if !rejected || (!can_retry && self.crew.is_none()) {
                // Even a reply from the old server can arrive after a restore.
                if starting || rejected {
                    self.checked_folder().map_err(after)?;
                }
                return result;
            }
            // The owner could have retired this member between our look at
            // the file and the call. Even a command we never repeat should say so.
            let (key, who) = self.key().map_err(after)?;
            let same_key = self.open.as_ref().is_some_and(|open| open.key == key);
            if who != SignedIn::Crew || (self.crew.is_some() && same_key) {
                // Keep Later: the first request may have gone through.
                let error = match &mut result {
                    Err(ClientError::Later(error)) => error.as_mut(),
                    Err(error) => error,
                    Ok(_) => return result,
                };
                if let ClientError::Refused(body) = error {
                    // Check with the read key. Never repeat the rejected change.
                    if self.inherited
                        && self
                            .open
                            .as_ref()
                            .is_some_and(|open| open.signed_in == SignedIn::Crew)
                        && let Some((_, _, name)) = &self.crew
                    {
                        let mut reader = Client::hurried(self.home.clone(), self.patience);
                        reader.until = self.until;
                        reader.folder = self.folder;
                        reader.crew.clone_from(&self.crew);
                        let retired = reader.retired(place, name);
                        self.checked_folder().map_err(after)?;
                        if let Some(retired) = retired {
                            body.message = nonlinear_wire::retired(&retired);
                            body.stand_down = Some(nonlinear_wire::RETIRED.into());
                            return result;
                        }
                    }
                    // The refusal can arrive before the new key file.
                    body.message = if who == SignedIn::Crew {
                        "Nonlinear didn't accept this run's key. The crew member may have been \
                         retired. Ask the owner, and carry on with your work until then."
                    } else {
                        LOST_NUMBER
                    }
                    .into();
                    body.detail = serde_json::json!({"crew_gone":true});
                }
                return result;
            }
            if !can_retry || same_key {
                return result;
            }
            can_retry = false;
            self.open = None;
        }
    }

    /// What somebody has to hear whose name the crew doesn't have, if that is because
    /// Nonlinear went back to a backup from before they were added. Nothing otherwise, and
    /// nothing if it can't be asked: then the usual words are right enough.
    pub(crate) fn left_out(&mut self, place: &Place, name: &str) -> Option<String> {
        let op = Op::LeftOut { name: name.into() };
        let reply = self
            .call_with_notice(place, op, Duration::ZERO, false)
            .ok()?;
        reply.ok.as_str().map(str::to_owned)
    }

    /// The retired member's current name. A run can still know the number
    /// after the owner has given its old name to somebody else.
    pub(crate) fn retired(&mut self, place: &Place, name: &str) -> Option<String> {
        let op = Op::Retired {
            name: name.into(),
            crew: self.crew.as_ref().map(|(_, id, _)| *id),
        };
        let reply = self
            .call_with_notice(place, op, Duration::ZERO, false)
            .ok()?;
        shaped::<Option<String>>(&reply.ok)?
    }

    /// Says that a notice was read. It is tried once and briefly, and whatever comes
    /// of it stays here: the notice only comes again.
    pub(crate) fn told(&self, place: &Place, notice: &Notice) {
        let op = Op::Told {
            notice: notice.clone(),
        };
        let (Some(open), Ok(call)) = (&self.open, written(place, op, false, None)) else {
            return;
        };
        let _ = self
            .agent
            .post(open.at("/v1/call"))
            .config()
            .timeout_global(Some(BRIEFLY))
            .build()
            .header("Authorization", open.bearer())
            .header("Content-Type", "application/json")
            .send(&call[..]);
    }

    /// Sends what is in a file that was judged, for as long as it moves. Its path is only for
    /// words.
    /// The server keeps it by what it holds, so sending it again changes nothing.
    pub(crate) fn send_file(
        &mut self,
        place: &Place,
        given: &Attachable,
        wait: Duration,
    ) -> Result<Reply, ClientError> {
        let place = header(place)?;
        let path = &given.path;
        let sent = self.again(wait, |agent, open, patience| {
            let mut file = Sending::begin(given.file())
                .map_err(|_| about(path, "The file below can't be read, so nothing was sent."))?;
            let answer = agent
                .put(open.at("/v1/blobs"))
                .config()
                .timeout_per_read(Some(patience))
                .timeout_per_write(Some(patience))
                .timeout_await_100(Some(patience))
                .build()
                .header("Authorization", open.bearer())
                .header("Content-Type", "application/octet-stream")
                .header("Content-Length", file.left)
                // A server that doesn't take it says so before all of it was sent.
                .header("Expect", "100-continue")
                .header(PLACE_HEADER, &place)
                .send(SendBody::from_reader(&mut file));
            match file.trouble {
                Some(why) => Err(about(path, why)),
                None => reply(answer, patience),
            }
        });
        // However often it was sent, it isn't on any issue yet.
        sent.map_err(|error| match error {
            ClientError::Later(error) => *error,
            error => error,
        })
    }

    /// Fetches a kept file by its hash and gives it to `keep`, from the start each
    /// time that the connection breaks. `keep` gives back nothing if it couldn't read
    /// to the end, and words if anything else went wrong.
    pub(crate) fn fetch<T>(
        &mut self,
        place: &Place,
        sha: &str,
        wait: Duration,
        mut keep: impl FnMut(&mut dyn Read) -> Result<Option<T>, String>,
    ) -> Result<T, ClientError> {
        let place = header(place)?;
        self.again(wait, |agent, open, patience| {
            let answer = agent
                .get(open.at(&format!("/v1/blobs/{sha}")))
                .config()
                .timeout_per_read(Some(patience))
                .timeout_per_write(Some(patience))
                .build()
                .header("Authorization", open.bearer())
                .header(PLACE_HEADER, &place)
                .call();
            match answer {
                Ok(answer) if answer.status() == 200 => {
                    keep(&mut answer.into_body().into_reader()).map_err(ClientError::Words)
                }
                // It says why in the same way as to a call.
                other => match reply(other, patience)? {
                    None => Ok(None),
                    Some(_) => Err(unreadable(Some(200))),
                },
            }
        })
    }

    /// Does something with a server that has shown who it is. When there is none, or
    /// the connection breaks, which `go` says by giving back nothing, it starts over:
    /// another server may be there by then.
    fn again<T>(
        &mut self,
        wait: Duration,
        mut go: impl FnMut(&Agent, &Open, Duration) -> Result<Option<T>, ClientError>,
    ) -> Result<T, ClientError> {
        // A clone is the same agent, with the same connections.
        let agent = self.agent.clone();
        let (patience, all) = (self.patience, self.until);
        let mut until = self.after(wait);
        let mut sent_as = None;
        let mut same_key = true;
        let told = |error: ClientError, sent| if sent { error.after_a_loss() } else { error };
        loop {
            let sent = sent_as.is_some();
            let running = match self.open(until).map_err(|error| told(error, sent))? {
                None => false,
                Some(open) => {
                    let mut done = go(&agent, open, shortened(patience, all));
                    // The server checks only this agent's tries. The same name can
                    // belong to somebody else by the time the key is read again.
                    if let Some(key) = &sent_as {
                        same_key &= key == &open.key;
                    }
                    if !same_key && let Err(ClientError::Refused(body)) = &mut done {
                        body.nothing_done = false;
                    }
                    if let Some(done) = done.map_err(|error| told(error, sent))? {
                        return Ok(done);
                    }
                    sent_as = self.open.take().map(|open| open.key);
                    // The first try may have taken long, and a server that was there
                    // gets the whole time to come back. But only once.
                    if !sent {
                        until = self.after(wait);
                    }
                    true
                }
            };
            let left = until.saturating_duration_since(Instant::now());
            if left.is_zero() {
                return Err(match sent_as.is_some() {
                    true => ClientError::Lost { running },
                    false => ClientError::NotRunning,
                });
            }
            thread::sleep(PAUSE.min(left));
        }
    }

    /// The server, if one can be found right now. One that has shown who it is stays
    /// known until a connection to it breaks.
    fn open(&mut self, until: Instant) -> Result<Option<&Open>, ClientError> {
        if self.open.is_some() {
            self.checked_folder()?;
            return Ok(self.open.as_ref());
        }
        let agent = self.agent.clone();
        let last = self.last_look;
        self.open_with(|port, challenge| {
            let left = until.saturating_duration_since(Instant::now());
            agent
                .get(address(port, "/v1/health"))
                .config()
                .timeout_global(Some(left.max(last)))
                .build()
                .header(CHALLENGE_HEADER, challenge)
                .call()
        })
    }

    fn open_with(
        &mut self,
        health: impl FnOnce(u16, &str) -> Result<Response<Body>, Error>,
    ) -> Result<Option<&Open>, ClientError> {
        let mut why = None;
        let ask = |port, challenge: &str| match health(port, challenge)
            .and_then(|mut answer| answer.body_mut().read_to_string())
        {
            Ok(text) => Some(text),
            Err(error) => {
                why = match error {
                    Error::Timeout(_) => Some(crate::words::NO_ANSWER),
                    _ if denied(&error) => Some(SANDBOX),
                    _ => None,
                };
                None
            }
        };
        let there = match ServerFile::find(&self.home, ask) {
            Ok(there) => there,
            Err(NoServer::NotRunning) => {
                // A stop leaves the lock in place. A new folder may have no server yet.
                if self.folder.is_some() {
                    self.checked_folder()?;
                }
                return match why {
                    Some(why) => Err(ClientError::Words(why.into())),
                    None => Ok(None),
                };
            }
            Err(NoServer::Unclear(why)) => return Err(ClientError::Words(why)),
        };
        if self.folder.is_some_and(|folder| folder != there.folder) {
            return Err(ClientError::FolderChanged);
        }
        self.folder = Some(there.folder);
        // Only now, and each time: another server may have made new ones.
        let (key, signed_in) = self.key()?;
        self.open = Some(Open {
            port: there.port,
            key,
            signed_in,
        });
        Ok(self.open.as_ref())
    }

    fn checked_folder(&self) -> Result<Option<FolderId>, ClientError> {
        let folder = FolderId::of(&self.home).ok();
        if self.folder.is_some_and(|was| Some(was) != folder) {
            return Err(ClientError::FolderChanged);
        }
        Ok(folder)
    }

    /// The key to use, and whose it is.
    fn key(&mut self) -> Result<(String, SignedIn), ClientError> {
        if let Some(key) = self.crew_key()? {
            return Ok((key, SignedIn::Crew));
        }
        let signed_in = if self.name.is_some() {
            SignedIn::Unknown
        } else {
            SignedIn::Nobody
        };
        let key = self.read_key_file(READ).ok_or_else(|| no_key(READ))?;
        Ok((key.trim_end().into(), signed_in))
    }

    fn read_key_file(&self, file: &str) -> Option<String> {
        let path = self.home.join(file);
        // A link could lead to somebody else's.
        let there = path.symlink_metadata().is_ok_and(|found| found.is_file());
        there.then(|| fs::read_to_string(path).ok()).flatten()
    }

    // Only a readable list can tell us that a crew number is gone.
    fn crew_key(&mut self) -> Result<Option<String>, ClientError> {
        self.folder = self.checked_folder()?;
        if let Some(key) = &self.run_key {
            return Ok(Some(key.clone()));
        }
        self.current = None;
        if let Some(name) = &self.name {
            let folder = self.folder;
            if self.crew.is_some() && folder.is_none() {
                return Err(ClientError::NotRunning);
            }
            if let Some((original, _, started)) = &self.crew
                && (Some(*original) != folder || started != name)
            {
                self.crew = None;
                self.inherited = false;
            }
            let mut keys: BTreeMap<String, String> = self
                .read_key_file(CREW)
                .and_then(|text| serde_json::from_str(&text).ok())
                .ok_or_else(|| no_key(CREW))?;
            let prefix = nonlinear_wire::CREW_NUMBER;
            // A server from before runs had numbers wrote names alone.
            if !self.inherited && !keys.keys().any(|key| key.starts_with(prefix)) {
                if let Some(key) = keys.remove(name) {
                    return Ok(Some(key));
                }
            } else if let Some((_, crew, _)) = &self.crew {
                // Never fall back to the old name. It may be somebody else's now.
                if let Some(current) = keys.remove(&format!("{prefix}{crew}")) {
                    self.current = Some(current.clone());
                    return keys
                        .remove(&name_key(&current))
                        .map(Some)
                        .ok_or_else(|| no_key(CREW));
                }
            } else if let Some(key) = keys.remove(name) {
                self.crew = keys.iter().find_map(|(number, current)| {
                    let id = number.strip_prefix(prefix)?;
                    if name_key(current) != *name {
                        return None;
                    }
                    Some((folder?, id.parse().ok()?, name.clone()))
                });
                return Ok(Some(key));
            }
        }
        Ok(None)
    }
}

fn no_key(file: &str) -> ClientError {
    ClientError::Words(format!(
        "The file {file} in Nonlinear's data folder can't be read, so there is no key to \
         use. Ask the owner to stop Nonlinear and start it again: it makes a new one."
    ))
}

/// How long an answer may take if all has to be over by then. It is never so short that a
/// server which is there couldn't give one.
fn shortened(patience: Duration, until: Option<Instant>) -> Duration {
    let left = |until: Instant| until.saturating_duration_since(Instant::now());
    until.map_or(patience, |until| left(until).max(BRIEFLY).min(patience))
}

/// A new request as it goes out, however often that is.
fn written(
    place: &Place,
    op: Op,
    is_read: bool,
    with: Option<RunsWith>,
) -> Result<Vec<u8>, ClientError> {
    let call = Call {
        request_id: Uuid::new_v4(),
        place: place.clone(),
        is_read,
        with,
        op,
    };
    serde_json::to_vec(&call).map_err(|error| {
        ClientError::Words(format!(
            "`non` can't write that down as a request, so nothing was sent. Details: {error}"
        ))
    })
}

fn header(place: &Place) -> Result<String, ClientError> {
    ascii(place).map_err(|error| {
        ClientError::Words(format!(
            "`non` can't write down where you are, so nothing was sent. Details: {error}"
        ))
    })
}

const SANDBOX: &str = "Nonlinear seems to be running, but this sandbox lets nothing through to it. \
    Carry on with your work. The tools of `non mcp` may get through, or the owner can allow the network.";

fn denied(error: &Error) -> bool {
    matches!(error, Error::Io(why) if why.kind() == io::ErrorKind::PermissionDenied)
}

/// Reads an answer to its end. Nothing if the connection broke before that.
fn reply(
    answer: Result<Response<Body>, Error>,
    patience: Duration,
) -> Result<Option<Reply>, ClientError> {
    if let Err(error) = &answer
        && denied(error)
    {
        return Err(ClientError::Words(SANDBOX.into()));
    }
    let status = answer.as_ref().ok().map(|a| a.status().as_u16());
    let read =
        answer.and_then(|mut answer| answer.body_mut().with_config().limit(LONGEST).read_to_vec());
    let text = match read {
        Ok(text) => text,
        Err(Error::Timeout(_)) => return Err(ClientError::Late(patience)),
        Err(Error::BodyExceedsLimit(_)) => {
            return Err(ClientError::Unclear {
                status,
                why: format!(
                    "The answer is longer than {}, and that is more than `non` reads. Ask for \
                     less, for example with a smaller --limit.",
                    nonlinear_wire::size_down(LONGEST)
                ),
            });
        }
        Err(Error::Io(_) | Error::ConnectionFailed | Error::Protocol(_)) => return Ok(None),
        Err(error) => {
            return Err(ClientError::Unclear {
                status,
                why: format!("`non` can't talk to Nonlinear. Details: {error}"),
            });
        }
    };
    if status == Some(200) {
        return serde_json::from_slice(&text)
            .map(Some)
            .map_err(|_| unreadable(status));
    }
    let body = serde_json::from_slice(&text).map_err(|_| unreadable(status))?;
    Err(ClientError::Refused(body))
}

fn unreadable(status: Option<u16>) -> ClientError {
    ClientError::Unclear {
        status,
        why:
            "Nonlinear gave an answer that `non` can't read. The two may be of different versions. \
         Ask the owner to look at that."
                .into(),
    }
}

/// Words about a file of the agent's. Its path goes below them.
fn about(path: &Path, why: &str) -> ClientError {
    let path = quoted("", &path.to_string_lossy());
    ClientError::Words(format!("{why}\n{path}"))
}

/// A file on its way: as much of it as there was when this try began.
struct Sending<'a> {
    file: &'a File,
    left: u64,
    /// Why it can't be read to its end. That isn't the connection's fault.
    trouble: Option<&'static str>,
}

impl Sending<'_> {
    /// From its start, whatever an earlier try has read of it.
    fn begin(mut file: &File) -> io::Result<Sending<'_>> {
        file.seek(SeekFrom::Start(0))?;
        Ok(Sending {
            left: file.metadata()?.len(),
            file,
            trouble: None,
        })
    }
}

impl Read for Sending<'_> {
    fn read(&mut self, into: &mut [u8]) -> io::Result<usize> {
        let most = usize::try_from(self.left).map_or(into.len(), |left| left.min(into.len()));
        if most == 0 {
            return Ok(0);
        }
        let read = loop {
            match self.file.read(&mut into[..most]) {
                Err(error) if error.kind() == io::ErrorKind::Interrupted => {}
                read => break read,
            }
        };
        let read = match read {
            Ok(0) => {
                self.trouble = Some(
                    "The file below got shorter while it was being sent, so nothing was attached. \
                     Try again when nothing changes it any more.",
                );
                return Err(io::ErrorKind::UnexpectedEof.into());
            }
            Err(error) => {
                self.trouble = Some(
                    "The file below couldn't be read to its end, so nothing was attached. Try \
                     again.",
                );
                return Err(error);
            }
            Ok(read) => read,
        };
        self.left -= read as u64;
        Ok(read)
    }
}

/// What an answer holds, in the shape that the command expects.
pub(crate) fn shaped<T: DeserializeOwned>(value: &Value) -> Option<T> {
    T::deserialize(value).ok()
}

#[cfg(test)]
#[path = "client_tests.rs"]
mod client_tests;
