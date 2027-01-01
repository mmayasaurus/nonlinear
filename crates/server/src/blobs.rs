//! Files on their way in and out. Neither way holds a whole file in memory, or
//! keeps the database waiting.

use std::collections::BTreeMap;
use std::fs::File;
use std::io::{self, Read};
use std::path::Path;
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use axum::body::{Body, Bytes};
use axum::http::header::{
    CACHE_CONTROL, CONTENT_DISPOSITION, CONTENT_LENGTH, CONTENT_SECURITY_POLICY, CONTENT_TYPE,
    X_CONTENT_TYPE_OPTIONS,
};
use axum::http::{HeaderMap, HeaderName, HeaderValue, StatusCode};
use axum::response::Response;
use futures_util::stream;
use http_body_util::BodyExt;
use nonlinear_core::{CoreError, Ctx, Store};
use nonlinear_wire::{PLACE_HEADER, Place, Saved};
use tokio::sync::{AcquireError, OwnedSemaphorePermit, Semaphore, SemaphorePermit, mpsc};
use tokio::task;
use tokio::time::timeout;

use crate::auth::{Caller, only};
use crate::call::{Needs, visit, visitor};
use crate::door::{App, Good, blocking, length};
use crate::refusal::Refusal;

/// How many pieces of a file wait in memory at most.
const WAITING: usize = 4;
/// How many files may be on their way in at once. Each one keeps a thread busy,
/// and calls need threads too.
const AT_ONCE: usize = 16;
/// So many of these places are for windows alone.
const FOR_WINDOWS: usize = 4;
/// How many of them one agent can have.
const EACH: usize = 4;
/// How long a file waits for its place.
const MOMENT: Duration = Duration::from_secs(2);
/// How much of a file is read at once on its way out.
const PIECE: usize = 64 * 1024;

/// The places for files on their way in.
pub(crate) struct Places {
    all: Semaphore,
    /// For everybody but the windows.
    shared: Semaphore,
    /// Only numbers of crew members whose key was good get here, as with `Turns`.
    crew: Mutex<BTreeMap<i64, Arc<Semaphore>>>,
}

impl Default for Places {
    fn default() -> Self {
        Places {
            all: Semaphore::new(AT_ONCE),
            shared: Semaphore::new(AT_ONCE - FOR_WINDOWS),
            crew: Mutex::default(),
        }
    }
}

/// A place is taken for as long as this is there.
struct Taken<'a> {
    _all: SemaphorePermit<'a>,
    _shared: Option<SemaphorePermit<'a>>,
    _own: Option<OwnedSemaphorePermit>,
}

impl Places {
    /// Waits for a place. An agent's own comes first, so that nobody who waits for one of
    /// those keeps a place from the others.
    async fn wait_for(&self, caller: Caller) -> Result<Taken<'_>, AcquireError> {
        let own = if let Caller::Crew(crew) = caller {
            let own = {
                let mut all = self.crew.lock().unwrap_or_else(PoisonError::into_inner);
                let new = || Arc::new(Semaphore::new(EACH));
                Arc::clone(all.entry(crew).or_insert_with(new))
            };
            Some(own.acquire_owned().await?)
        } else {
            None
        };
        let shared = if caller.is_a_window() {
            None
        } else {
            Some(self.shared.acquire().await?)
        };
        Ok(Taken {
            _all: self.all.acquire().await?,
            _shared: shared,
            _own: own,
        })
    }
}

/// Keeps a file that is sent, and answers with its hash and size.
pub(crate) async fn save(
    app: &Arc<App>,
    caller: Caller,
    headers: &HeaderMap,
    body: &mut Body,
) -> Result<Good, Refusal> {
    seen_at(app, caller, Needs::Works, headers).await?;
    let max = app.settings.max_file;
    if length(headers).is_some_and(|length| length > max) {
        return Err(too_large(max));
    }
    let Ok(Ok(_one_of_a_few)) = timeout(MOMENT, app.files.wait_for(caller)).await else {
        return Err(Refusal::new(
            StatusCode::SERVICE_UNAVAILABLE,
            "Too many files are being sent at once. Send this one again in a moment.",
        ));
    };
    let (pieces, arriving) = mpsc::channel(WAITING);
    let from = Arriving {
        pieces: arriving,
        now: Bytes::new(),
        whole: false,
        store: Arc::clone(&app.store),
    };
    let store = Arc::clone(&app.store);
    let ctx = Ctx {
        actor: caller.actor(),
        session: None,
        request_id: None,
    };
    let saving = task::spawn_blocking(move || {
        if caller == Caller::Window {
            store.save_blob(&ctx, from)
        } else {
            store.save_for_issue(&ctx, from)
        }
    });
    let passed_on = pass_on(app, body, pieces).await;
    // Waited for in any case: whatever was written of a file that didn't arrive
    // whole is gone by the time the sender hears of it.
    let saved = saving.await.map_err(|_| Refusal::crashed())?;
    if saved.is_err() {
        let app = Arc::clone(app);
        blocking(move || app.in_place()).await??;
    }
    passed_on?;
    let (sha, size) = saved?;
    // It may have taken long, and the agent was there all the time. The file is
    // kept, whatever comes of saying so.
    let _ = seen_at(app, caller, Needs::Works, headers).await;
    let saved = serde_json::to_value(Saved { sha, size }).map_err(CoreError::from)?;
    Ok(Good::Answer((saved, false, None, None)))
}

/// Passes on what arrives, piece by piece, and says when that was all. Without
/// that last word the file doesn't count.
async fn pass_on(app: &App, body: &mut Body, to: mpsc::Sender<Piece>) -> Result<(), Refusal> {
    let mut left = app.settings.max_file;
    loop {
        let piece = match timeout(app.settings.patience, body.frame()).await {
            Err(_) => return Err(Refusal::too_slow()),
            Ok(Some(Err(_))) => return Err(Refusal::cut_off()),
            Ok(Some(Ok(frame))) => match frame.into_data() {
                Ok(data) => Piece::Data(data),
                // Only what comes after a body, such as a checksum.
                Err(_) => continue,
            },
            Ok(None) => Piece::Last,
        };
        if let Piece::Data(data) = &piece {
            left = left
                .checked_sub(data.len() as u64)
                .ok_or_else(|| too_large(app.settings.max_file))?;
        }
        let last = matches!(piece, Piece::Last);
        // Nobody takes it any more when saving failed, which says why itself.
        if to.send(piece).await.is_err() || last {
            return Ok(());
        }
    }
}

fn too_large(max: u64) -> Refusal {
    Refusal::too_large(format!(
        "The file exceeds the {} limit. Nothing was saved. Reduce its size or attach only the part \
         you need.",
        nonlinear_wire::size_down(max)
    ))
}

enum Piece {
    Data(Bytes),
    /// The file is whole.
    Last,
}

/// The pieces as the core reads them.
struct Arriving {
    pieces: mpsc::Receiver<Piece>,
    now: Bytes,
    whole: bool,
    store: Arc<Store>,
}

impl Read for Arriving {
    fn read(&mut self, into: &mut [u8]) -> io::Result<usize> {
        while self.now.is_empty() && !self.whole {
            match self.pieces.blocking_recv() {
                Some(Piece::Data(data)) => self.now = data,
                // It may have taken long, and what comes next is putting it with
                // the others.
                Some(Piece::Last) if !self.store.is_in_place() => {
                    return Err(io::Error::other("the data folder was moved"));
                }
                Some(Piece::Last) => self.whole = true,
                // The sender went away in the middle.
                None => return Err(io::ErrorKind::UnexpectedEof.into()),
            }
        }
        let size = self.now.len().min(into.len());
        into[..size].copy_from_slice(&self.now.split_to(size));
        Ok(size)
    }
}

/// Gives back a file by its hash: always as something to save, never as a page.
pub(crate) async fn fetch(
    app: &Arc<App>,
    caller: Caller,
    headers: &HeaderMap,
    sha: &str,
    query: Option<&str>,
) -> Result<Good, Refusal> {
    let as_it_is = match query {
        None | Some("") => false,
        Some("as_it_is=1" | "as_it_is=true") => true,
        Some(_) => {
            return Err(Refusal::invalid(
                "This address takes only as_it_is=1, or nothing after the hash.",
            ));
        }
    };
    seen_at(app, caller, Needs::Looks, headers).await?;
    let (store, sha) = (Arc::clone(&app.store), sha.to_owned());
    let ctx = Ctx {
        actor: caller.actor(),
        session: None,
        request_id: None,
    };
    let find = move || {
        // It may have waited since its key was looked at.
        store.still_here(caller.actor())?;
        if caller == Caller::Quick {
            if as_it_is
                || !store
                    .looks()?
                    .fonts
                    .iter()
                    .flat_map(|font| &font.files)
                    .any(|file| file.sha == sha)
            {
                return Err(CoreError::Forbidden(
                    "Quick Add can only load your fonts.".into(),
                ));
            }
        } else if caller != Caller::Window && !store.is_on_a_canvas(caller.actor(), &sha)? {
            store.outside_chats(&ctx, &sha, false)?;
        }
        open(&store.blob_for(caller.actor(), &sha, as_it_is)?.path)
    };
    let (file, size) = blocking(find).await??;
    let pieces = stream::try_unfold(file, |mut file| async move {
        let read = move || {
            let mut piece = vec![0; PIECE];
            let size = file.read(&mut piece)?;
            io::Result::Ok((Bytes::from(piece).slice(..size), file))
        };
        let (piece, file) = task::spawn_blocking(read)
            .await
            .map_err(io::Error::other)??;
        io::Result::Ok((!piece.is_empty()).then_some((piece, file)))
    });
    let mut response = Response::new(Body::from_stream(pieces));
    let headers = response.headers_mut();
    for (name, value) in [
        (CONTENT_TYPE, "application/octet-stream"),
        (CONTENT_DISPOSITION, "attachment"),
        (X_CONTENT_TYPE_OPTIONS, "nosniff"),
        (CONTENT_SECURITY_POLICY, "sandbox; default-src 'none'"),
        (CACHE_CONTROL, "no-store"),
    ] {
        headers.insert(name, HeaderValue::from_static(value));
    }
    headers.insert(CONTENT_LENGTH, HeaderValue::from(size));
    Ok(Good::Whole(response))
}

fn open(path: &Path) -> Result<(File, u64), CoreError> {
    let open = || {
        let file = File::open(path)?;
        let size = file.metadata()?.len();
        io::Result::Ok((file, size))
    };
    open().map_err(|_| {
        CoreError::Internal(
            "Nonlinear can't read that file in its data folder. Check that you're allowed to \
             read what is in there, then try again."
                .into(),
        )
    })
}

/// Notes that an agent is there, if it says where it is.
async fn seen_at(
    app: &Arc<App>,
    caller: Caller,
    needs: Needs,
    headers: &HeaderMap,
) -> Result<(), Refusal> {
    let name = HeaderName::from_static(PLACE_HEADER);
    if !headers.contains_key(&name) {
        return Ok(());
    }
    let place: Option<Place> =
        only(headers, name).and_then(|place| serde_json::from_str(place).ok());
    let Some(place) = place else {
        return Err(Refusal::invalid(format!(
            "The header \"{PLACE_HEADER}\" can't be read. Send the place as JSON in plain ASCII, \
             or leave it out."
        )));
    };
    if let Some(who) = visitor(app, caller, &place).await? {
        let app = Arc::clone(app);
        blocking(move || visit(&app.store, needs, &who)).await??;
    }
    Ok(())
}
