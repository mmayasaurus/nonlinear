//! Nonlinear's own window: its key, and what it asks for.

use std::fmt;
use std::sync::Arc;

use axum::http::{StatusCode, Uri};
use nonlinear_core::{CoreError, Ctx, new_key};
use nonlinear_wire::{CopyKind, WindowOp, is_readable_line};
use serde_json::{Value, json};
use tokio::task;

use crate::auth::Address;
use crate::copies::{For, plain_name};
use crate::desk::Desk;
use crate::door::{App, blocking};
use crate::listen::Link;
use crate::refusal::Refusal;

/// What the window's key starts with.
pub(crate) const STARTS: &str = "nlw_";

/// How long the line above a dialog can be, in characters.
const WHY: usize = 200;
/// The same for an address, in bytes.
const ADDRESS: usize = 2048;

/// The window, for a server that has one. The key is made at each start and is only ever in
/// memory: whoever holds this gives it to the page, and nobody writes it anywhere.
#[derive(Clone)]
pub struct Window {
    pub key: String,
    pub desk: Arc<dyn Desk>,
    pub copy: CopyKind,
}

impl Window {
    /// With a new key.
    pub fn new(desk: Arc<dyn Desk>, copy: CopyKind) -> Result<Window, CoreError> {
        Ok(Window {
            key: new_key(STARTS)?,
            desk,
            copy,
        })
    }
}

impl fmt::Debug for Window {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.debug_struct("Window")
            .field("copy", &self.copy)
            .finish_non_exhaustive()
    }
}

/// Answers what the window asked for with its own key.
pub(crate) async fn answer(
    app: &Arc<App>,
    window: &Window,
    op: WindowOp,
    ctx: Ctx,
    link: Option<&Link>,
) -> Result<Value, Refusal> {
    let app = Arc::clone(app);
    match op {
        WindowOp::Rows(which) => at_the_store(app, move |app| value(app.store.rows(which))).await,
        WindowOp::Basics => {
            let copy = window.copy;
            at_the_store(app, move |app| value(app.store.basics(copy))).await
        }
        WindowOp::History {
            issue,
            before,
            limit,
        } => {
            at_the_store(app, move |app| {
                value(app.store.history(issue.as_deref(), before, limit))
            })
            .await
        }
        WindowOp::ChangesSince { at } => {
            at_the_store(app, move |app| value(app.live.since(&app.store, at))).await
        }
        WindowOp::SetPref { key, value: to } => {
            at_the_store(app, move |app| value(app.store.set_pref(&ctx, &key, to))).await
        }

        WindowOp::PickFolder { why } => {
            let fits = !why.trim().is_empty() && why.chars().count() <= WHY;
            if !fits || !is_readable_line(&why) {
                return Err(Refusal::invalid(format!(
                    "What the owner reads above the folders has to be one line of 1 to {WHY} \
                     characters, and none of them invisible."
                )));
            }
            takes_its_time(link);
            ask(
                &app,
                window,
                "pick folder",
                nothing_first,
                move |desk, ()| Ok(json!(desk.pick_folder(&why))),
            )
            .await
        }
        WindowOp::SaveAs { id, version } => {
            takes_its_time(link);
            let find = move |app: &App| {
                let file = app.store.attached_file(id, version)?;
                Ok((plain_name(&file.name), app.store.blob_path(&file.sha)?))
            };
            ask(&app, window, "save as", find, |desk, (name, from)| {
                desk.save_as(&name, &from).map(|to| json!(to))
            })
            .await
        }
        WindowOp::OpenLink { url } => {
            may_leave(&url)?;
            ask(&app, window, "open link", nothing_first, move |desk, ()| {
                desk.open_link(&url).map(|()| Value::Null)
            })
            .await
        }
        WindowOp::OpenFile { id, version } => {
            let copy = move |app: &App| app.copies.of(&app.store, id, version, For::Opening);
            ask(&app, window, "open file", copy, |desk, copy| {
                desk.open_file(&copy).map(|()| Value::Null)
            })
            .await
        }
        WindowOp::ShowInFinder { id, version } => {
            let copy = move |app: &App| app.copies.of(&app.store, id, version, For::Showing);
            ask(&app, window, "show in finder", copy, |desk, copy| {
                desk.show_in_finder(&copy).map(|()| Value::Null)
            })
            .await
        }
        WindowOp::NewWindow { address } => {
            is_ours(&address)?;
            ask(
                &app,
                window,
                "new window",
                nothing_first,
                move |desk, ()| desk.new_window(&address).map(|()| Value::Null),
            )
            .await
        }
        WindowOp::SignIn { to } => {
            ask(&app, window, "sign in", nothing_first, move |desk, ()| {
                desk.sign_in(to).map(|()| Value::Null)
            })
            .await
        }
        WindowOp::AtLogin { on } => {
            ask(&app, window, "at login", nothing_first, move |desk, ()| {
                desk.at_login(on).map(|on| json!(on))
            })
            .await
        }
    }
}

/// Does something with the store, as one of the calls that are worked on.
async fn at_the_store(
    app: Arc<App>,
    work: impl FnOnce(&App) -> Result<Value, Refusal> + Send + 'static,
) -> Result<Value, Refusal> {
    let place = Arc::clone(&app.at_once).acquire_owned().await.ok();
    blocking(move || {
        app.in_place()?;
        let answer = work(&app);
        drop(place);
        answer
    })
    .await?
}

/// The owner may take as long as they like, and the connection stays for that.
fn takes_its_time(link: Option<&Link>) {
    if let Some(link) = link {
        link.takes_its_time();
    }
}

fn nothing_first(_: &App) -> Result<(), Refusal> {
    Ok(())
}

/// Asks the Mac for something, once `first` has what is needed for that. This takes no place
/// among the calls that are worked on, and whatever hangs holds nothing of the server's: not
/// the data folder, and not the end.
async fn ask<T: Send + 'static>(
    app: &Arc<App>,
    window: &Window,
    kind: &'static str,
    first: impl FnOnce(&App) -> Result<T, Refusal> + Send + 'static,
    then: impl FnOnce(&dyn Desk, T) -> Result<Value, String> + Send + 'static,
) -> Result<Value, Refusal> {
    let at_it = app.busy.with(kind)?;
    let known = {
        let app = Arc::clone(app);
        blocking(move || {
            app.in_place()?;
            first(&app)
        })
        .await??
    };
    let desk = Arc::clone(&window.desk);
    let asked = task::spawn_blocking(move || {
        let answer = then(&*desk, known);
        // Not before it is done, whether or not anybody still waits for it.
        drop(at_it);
        answer
    });
    tokio::select! {
        answer = asked => match answer {
            Ok(Ok(answer)) => Ok(answer),
            // In words of the app's, which may name a file. So the log doesn't get them.
            Ok(Err(why)) => Err(Refusal::new(StatusCode::BAD_GATEWAY, why)),
            Err(_) => Err(Refusal::crashed()),
        },
        () = app.live.over() => Err(CoreError::Stopping.into()),
    }
}

/// Refuses whatever isn't an address on the web. The Mac opens other addresses with other
/// programs, and some of those do what the address says.
fn may_leave(url: &str) -> Result<(), Refusal> {
    // A browser gives an address in plain ASCII, without spaces. Anything else could be read
    // differently by whoever gets it next.
    let plain = url.len() <= ADDRESS
        && url
            .bytes()
            .all(|b| b.is_ascii_graphic() && !matches!(b, b'"' | b'\\' | b'<' | b'>' | b'`'));
    let read: Option<Uri> = plain.then(|| url.parse().ok()).flatten();
    let fine = read.is_some_and(|url| {
        let web = matches!(url.scheme_str(), Some("http" | "https"));
        // A name before the host is there to look like another host.
        let host = url
            .authority()
            .is_some_and(|at| !at.host().is_empty() && !at.as_str().contains('@'));
        web && host
    });
    if fine {
        return Ok(());
    }
    Err(Refusal::invalid(
        "Nonlinear opens only addresses on the web, which begin with http:// or https://. This \
         one is something else, so nothing was opened.",
    ))
}

/// Refuses whatever isn't an address in our own page.
fn is_ours(address: &str) -> Result<(), Refusal> {
    let path = address.split(['?', '#']).next().unwrap_or_default();
    let plain = address.len() <= ADDRESS && address.bytes().all(|b| b.is_ascii_graphic());
    if plain && !address.contains('\\') && Address::of(path, true) == Address::Page {
        return Ok(());
    }
    Err(Refusal::invalid(
        "A new window can only show a page of Nonlinear's own, such as \"/issues/ABC-12\". So no \
         window was opened.",
    ))
}

fn value<T: serde::Serialize>(result: Result<T, CoreError>) -> Result<Value, Refusal> {
    let value = serde_json::to_value(result?).map_err(CoreError::from)?;
    Ok(value)
}

#[cfg(test)]
#[path = "window_tests.rs"]
mod window_tests;
