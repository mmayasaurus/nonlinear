//! One stream for all chats in a window. A slow reader keeps only positions.
//! After a gap the next piece replaces the answer, including its unsaved end.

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
    pub(crate) piece: u32,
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
    let invalid = || {
        Refusal::invalid("Give the numbers of the chats once each, as in /v1/words?chats=12,15.")
    };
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
            .await
            .ok()?
            .ok()?;
            f = result.0;
            if let Some(message) = result.1 {
                let reply = Reply {
                    ok: serde_json::to_value(message).ok()?,
                    life: Some(f.app.live.life.clone()),
                    notice: None,
                    newest: None,
                };
                let event = Event::default().data(serde_json::to_string(&reply).ok()?);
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
        let whole = self.piece == 0 || self.said != said || self.piece + 1 != piece;
        let words = if whole { all } else { &all[self.bytes..] };
        self.said = said;
        self.piece = piece;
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
