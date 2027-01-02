//! One stream for all chats in a window. A slow reader keeps only positions.
//! After a gap the window gets the rest, including the unsaved end.

use std::collections::BTreeSet;
use std::convert::Infallible;
use std::sync::Arc;

use crate::door::{App, blocking};
use crate::listen::Link;
use crate::live;
use crate::refusal::Refusal;
use axum::response::{Response, sse::Event};
use futures_util::stream;
use nonlinear_wire::{ChatNews, ChatState, Reply};
use tokio::sync::watch;

#[derive(Default)]
pub(crate) struct Seen {
    pub(crate) chat: i64,
    pub(crate) state: Option<ChatState>,
    pub(crate) said: i64,
    piece: u32,
    pub(crate) version: u32,
    pub(crate) bytes: usize,
}

struct Following {
    app: Arc<App>,
    news: watch::Receiver<()>,
    seen: Vec<Seen>,
    at: usize,
    _place: live::Place,
}

pub(crate) fn follow(
    app: &Arc<App>,
    query: Option<&str>,
    link: Option<&Link>,
) -> Result<Response, Refusal> {
    let invalid = || Refusal::invalid("List each chat ID once, as in /v1/words?chats=12,15.");
    let mut ids = BTreeSet::new();
    for number in query
        .and_then(|q| q.strip_prefix("chats="))
        .ok_or_else(invalid)?
        .split(',')
    {
        let id = number.parse::<i64>().map_err(|_| invalid())?;
        if id <= 0 || id.to_string() != number || !ids.insert(id) {
            return Err(invalid());
        }
    }
    let following = Following {
        app: Arc::clone(app),
        news: app.talks.news.subscribe(),
        seen: ids
            .into_iter()
            .map(|chat| Seen {
                chat,
                ..Seen::default()
            })
            .collect(),
        at: 0,
        _place: live::place(&app.live, link)?,
    };
    let messages = stream::unfold(following, |mut f| async move {
        loop {
            f.news.borrow_and_update();
            let app = Arc::clone(&f.app);
            let failed = || {
                app.settings
                    .log
                    .line("telling the window the chat words failed")
            };
            let result = blocking(move || {
                f.app.in_place()?;
                let mut next = None;
                for _ in 0..f.seen.len() {
                    let at = f.at;
                    f.at = (at + 1) % f.seen.len();
                    if let Some(one) = f.app.talks.next(&f.app.store, &mut f.seen[at])? {
                        next = Some(one);
                        break;
                    }
                }
                Ok::<_, Refusal>((f, next))
            })
            .await;
            let Ok(Ok((following, message))) = result else {
                failed();
                return None;
            };
            f = following;
            if let Some(message) = message {
                let reply = Reply {
                    filed: None,
                    undo_event: None,
                    nearly: false,
                    held: None,
                    ok: serde_json::to_value(message).map_err(|_| failed()).ok()?,
                    life: Some(f.app.live.life.clone()),
                    notice: None,
                    newest: None,
                };
                let event = Event::default()
                    .data(serde_json::to_string(&reply).map_err(|_| failed()).ok()?);
                return Some((Ok::<_, Infallible>(event), f));
            }
            tokio::select! {
                result = f.news.changed() => result.ok()?,
                () = f.app.live.over() => return None,
            }
        }
    });
    live::response(app, messages)
}

impl Seen {
    pub(crate) fn words(&mut self, said: i64, piece: u32, all: &str) -> ChatNews {
        self.version = piece;
        if self.said != said {
            self.piece = 0;
        }
        let rest = all.get(self.bytes..).filter(|_| self.piece != 0);
        let whole = rest.is_none();
        let words = rest.unwrap_or(all);
        self.said = said;
        self.piece += 1;
        let piece = self.piece;
        self.bytes = all.len();
        ChatNews::Words {
            chat: self.chat,
            said,
            piece,
            words: words.into(),
            whole,
        }
    }
}
