//! A line sleeps between changes. Kept frames wait in their lane, never in
//! another queue per reader. Only a room needs a small outgoing queue.
use std::collections::BTreeMap;
use std::io::{self, ErrorKind::InvalidData};
use std::ops::Bound::Unbounded;
use std::sync::Arc;
use std::time::Duration;

use axum::extract::{
    FromRequestParts,
    ws::{CloseFrame, Message, WebSocket, WebSocketUpgrade, close_code},
};
use axum::http::{
    header::{AUTHORIZATION, ORIGIN},
    request::Parts,
};
use axum::response::Response;
use futures_util::SinkExt;
use nonlinear_wire::{
    Ms,
    carry::{
        ANSWER_MOST, AtDoor, DoorHash, Frame, KeyHash, LiveLimits, Mark, May, NUMBER_MOST, News,
        PlaceId, PlaceKind, PlaceNow, Say, Way, bundle, unbundle,
    },
};
use tokio::sync::{Notify, mpsc, oneshot};
use tokio::time::{Instant, sleep, sleep_until, timeout};

use super::{Boxes, No};
use crate::door::{App, is_own, now};
use crate::logs;

const LIST_MOST: usize = 1024 * 1024;

pub(crate) async fn upgrade(app: &Arc<App>, parts: &mut Parts) -> Option<Response> {
    let headers = &parts.headers;
    if headers.contains_key(AUTHORIZATION) {
        return None;
    }
    let origin = if let Some(origin) = headers.get(ORIGIN) {
        let value = origin.to_str().ok()?;
        if headers.get_all(ORIGIN).iter().count() != 1
            || !value.starts_with("https://") && !value.starts_with("http://")
        {
            return None;
        }
        (!is_own(origin, headers)).then(|| value.to_owned())
    } else {
        None
    };
    let ws = WebSocketUpgrade::from_request_parts(parts, &())
        .await
        .ok()?;
    // Axum sets one ceiling for the whole connection. Check the smaller
    // limit for each kind of message before reading its contents.
    let bundle_most = app
        .settings
        .limits
        .piece
        .map_or(ANSWER_MOST, |n| n.saturating_add(1024)) as usize;
    let most = LIST_MOST.max(bundle_most);
    let app = app.clone();
    Some(
        ws.read_buffer_size(8192)
            .write_buffer_size(0)
            .max_message_size(most)
            .max_frame_size(most)
            .on_upgrade(move |stream| async move {
                let mut stopped = app.stopped.subscribe();
                // A broken connection has no one left to tell.
                tokio::select! {
                    biased;
                    _ = stopped.wait_for(|done| *done) => (),
                    _ = run(&app, stream, origin.as_deref(), bundle_most) => (),
                }
            }),
    )
}

pub(super) struct Access {
    key: KeyHash,
    pub may: May,
    pub looking: bool,
}

pub(super) struct Listener {
    home: KeyHash,
    pub doors: BTreeMap<PlaceId, Access>,
    pub changed: Arc<Notify>,
    out: mpsc::Sender<Message>,
    // Removing this entry interrupts even a write that is stuck.
    _stop: oneshot::Sender<()>,
}

impl Listener {
    pub fn still_fits(&self, name: &PlaceId, old: &PlaceNow, new: &PlaceNow) -> bool {
        let Some(access) = self.doors.get(name) else {
            return true;
        };
        old.app_at == new.app_at
            && old.until == new.until
            && old
                .doors
                .iter()
                .filter(|d| d.hash == access.key)
                .eq(new.doors.iter().filter(|d| d.hash == access.key))
    }
}

struct Joined {
    id: u64,
    until: Option<Ms>,
    cursors: Vec<(PlaceId, Mark)>,
    changed: Arc<Notify>,
    messages: mpsc::Receiver<Message>,
    stop: oneshot::Receiver<()>,
}

fn person(door: &DoorHash) -> Result<PlaceId, No> {
    if let Some(id) = &door.person {
        return Ok(id.clone());
    }
    PlaceId::try_from(door.hash.as_str().to_owned()).map_err(|_| No::Nobody)
}

impl Boxes {
    pub(crate) fn live_today(
        &mut self,
        key: &KeyHash,
        at: Ms,
    ) -> (Option<LiveLimits>, BTreeMap<PlaceId, u64>) {
        self.homes
            .get_mut(key)
            .map(|home| (Some(home.live.limits.clone()), home.live.today(at)))
            .unwrap_or_default()
    }

    fn join(
        &mut self,
        asked: Vec<AtDoor>,
        origin: Option<&str>,
        app: &App,
        day: &mut (u64, Ms),
    ) -> Result<Joined, No> {
        let mut doors = BTreeMap::new();
        let mut owner = None;
        let mut until = None;
        let mut cursors = Vec::new();
        let at = now();
        for ask in asked {
            let key = ask.key.hash();
            let place = self.places.get(&ask.place).ok_or(No::Nobody)?;
            let list = &place.now;
            if place.closed.is_some()
                || place.is_over(at)
                || origin.is_some_and(|s| list.app_at.as_deref() != Some(s))
                || owner.get_or_insert_with(|| place.home.clone()) != &place.home
                || ask.after.series < 0
                || ask.after.series as u64 > NUMBER_MOST
                || ask.after.n > NUMBER_MOST
            {
                return Err(No::Nobody);
            }
            let take = place.may(&key, May::take);
            let put = place.may(&key, May::put) && list.kind != PlaceKind::Log;
            let may = match (take, put) {
                (true, true) => May::Both,
                (true, false) => May::Take,
                (false, true) => May::Put,
                _ => return Err(No::Nobody),
            };
            if ask.looking && !take {
                return Err(No::Nobody);
            }
            if list.kind == PlaceKind::Room {
                let door = list
                    .doors
                    .iter()
                    .find(|d| d.hash == key)
                    .ok_or(No::Nobody)?;
                let home = self.homes.get_mut(&place.home).ok_or(No::Nobody)?;
                if !home.live.admits(&person(door)?, at) {
                    return Err(No::Nobody);
                }
            } else if take {
                cursors.push((ask.place.clone(), ask.after));
            }
            if let Some(end) = list.until {
                until = Some(end.min(until.unwrap_or(end)));
            }
            if doors
                .insert(
                    ask.place,
                    Access {
                        key,
                        may,
                        looking: ask.looking,
                    },
                )
                .is_some()
            {
                return Err(No::Nobody);
            }
        }
        let home = owner.ok_or(No::Nobody)?;
        if self
            .limits
            .lines
            .is_some_and(|n| self.lines.values().filter(|l| l.home == home).count() as u64 >= n)
        {
            return Err(No::Full);
        }
        charge(day, app)?;
        for (place, access) in &doors {
            self.count(&access.key, Some(place), day.1);
        }
        let (out, messages) = mpsc::channel(app.settings.queue);
        let (close, stop) = oneshot::channel();
        let changed = Arc::new(Notify::new());
        let id = self.next_line;
        self.next_line += 1;
        self.lines.insert(
            id,
            Listener {
                home,
                doors,
                changed: changed.clone(),
                out,
                _stop: close,
            },
        );
        Ok(Joined {
            id,
            until,
            cursors,
            changed,
            messages,
            stop,
        })
    }

    fn step(&self, id: u64, cursors: &mut [(PlaceId, Mark)]) -> Option<Frame> {
        let line = self.lines.get(&id)?;
        for (i, (name, after)) in cursors.iter_mut().enumerate() {
            let place = self.places.get(name)?;
            let start = logs::start(&place.now, &line.doors.get(name)?.key, *after);
            if let Some((mark, (_, frame))) = place.down.frames.range((start, Unbounded)).next() {
                // A later step must not advance a live cursor past a missing one.
                // A grant or a complete replacement can start partway through.
                if place.now.kind == PlaceKind::Log
                    && *mark != place.down.from
                    && !matches!(start,std::ops::Bound::Included(first) if first==*mark)
                    && mark.n
                        != if mark.series == after.series {
                            after.n + 1
                        } else {
                            1
                        }
                {
                    continue;
                }
                *after = *mark;
                cursors.rotate_left(i + 1);
                return Some(frame.clone());
            }
        }
        None
    }

    fn receive(
        &mut self,
        id: u64,
        say: Say,
        mut frames: Vec<Frame>,
        app: &App,
        day: &mut (u64, Ms),
    ) -> Result<News, No> {
        let line = self.lines.get_mut(&id).ok_or(No::Nobody)?;
        if frames.is_empty()
            && let Say::Looking { place, yes } = say
        {
            let access = line
                .doors
                .get_mut(&place)
                .filter(|a| a.may.take())
                .ok_or(No::Nobody)?;
            charge(day, app)?;
            access.looking = yes;
            let key = access.key.clone();
            self.count(&key, Some(&place), day.1);
            return Ok(News::Looking);
        }
        if frames.len() != 1 {
            return Err(No::Nobody);
        }
        let frame = frames.pop().ok_or(No::Nobody)?;
        let head = frame.head().ok_or(No::Nobody)?;
        let name = PlaceId::try_from(head.mailbox).map_err(|_| No::Nobody)?;
        let access = line.doors.get(&name).ok_or(No::Nobody)?;
        let key = access.key.clone();
        if say == Say::Mail {
            self.may(&key, &name, May::Put)?;
            charge(day, app)?;
            self.count(&key, Some(&name), day.1);
            return self.put(&key, &name, frame).map(News::Posted);
        }
        let look = say == Say::Look;
        if !(look && access.may.take() || say == Say::Live && access.may.put())
            || head.way != Way::ToAll
            || self.is_too_big(&frame).is_some()
        {
            return Err(No::Nobody);
        }
        let place = self
            .places
            .get_mut(&name)
            .filter(|p| p.now.kind == PlaceKind::Room)
            .ok_or(No::Nobody)?;
        let door = place
            .now
            .doors
            .iter()
            .find(|d| d.hash == key)
            .ok_or(No::Nobody)?;
        let home = self.homes.get_mut(&place.home).ok_or(No::Nobody)?;
        let rate = if look {
            Some(door.most.unwrap_or(1.0).min(1.0))
        } else {
            door.most
        };
        let result = home.live.send(&person(door)?, rate, now());
        if matches!(result, News::Pace { accepted: true, .. }) {
            if place.number == NUMBER_MOST {
                return Err(No::Full);
            }
            place.number += 1;
            let message = News::Live {
                number: Some(place.number),
                look,
            };
            let data = encoded(&message, &[frame]).map_err(|_| No::Nobody)?;
            // No await between assigning the number and offering it to every
            // listener. A full queue ends only that listener's line.
            self.lines.retain(|_, l| {
                !l.doors.get(&name).is_some_and(|a| a.may.take())
                    || l.out.try_send(data.clone()).is_ok()
            });
        }
        Ok(result)
    }
}

fn charge(day: &mut (u64, Ms), app: &App) -> Result<(), No> {
    if app.settings.requests_a_day.is_some_and(|max| day.0 >= max) {
        return Err(No::UsedUp(day.1));
    }
    day.0 += 1;
    Ok(())
}

fn encoded(news: &News, frames: &[Frame]) -> io::Result<Message> {
    Ok(Message::binary(bundle(news, frames)?))
}

async fn write(
    stream: &mut WebSocket,
    message: Message,
    patience: Option<Duration>,
) -> io::Result<()> {
    let write = stream.send(message);
    match patience {
        Some(d) => timeout(d, write).await.map_err(io::Error::other)?,
        None => write.await,
    }
    .map_err(io::Error::other)
}

async fn read(stream: &mut WebSocket) -> io::Result<Message> {
    loop {
        match stream.recv().await {
            Some(Ok(Message::Ping(_) | Message::Pong(_))) => continue,
            Some(Ok(Message::Close(_))) => {
                // Reading the close queued the reply. Send it before dropping the socket.
                stream.flush().await.map_err(io::Error::other)?;
                return Err(io::ErrorKind::UnexpectedEof.into());
            }
            Some(Ok(message)) => return Ok(message),
            Some(Err(error)) => return Err(io::Error::other(error)),
            None => return Err(io::ErrorKind::UnexpectedEof.into()),
        }
    }
}

async fn run(
    app: &App,
    mut stream: WebSocket,
    origin: Option<&str>,
    bundle_most: usize,
) -> io::Result<()> {
    let patience = app.settings.patience;
    let first = match patience {
        Some(d) => timeout(d, read(&mut stream))
            .await
            .map_err(io::Error::other)??,
        None => read(&mut stream).await?,
    };
    let asked = match first {
        Message::Text(text) if text.len() <= LIST_MOST => {
            serde_json::from_str::<Vec<AtDoor>>(&text).ok()
        }
        _ => None,
    };
    let refuse_at = Instant::now() + Duration::from_millis(50);
    let joined = asked.ok_or(No::Nobody).and_then(|doors| {
        let mut day = app.day();
        app.boxes().join(doors, origin, app, &mut day)
    });
    let Joined {
        id,
        until,
        mut cursors,
        changed,
        mut messages,
        stop,
    } = match joined {
        Ok(joined) => joined,
        Err(No::UsedUp(until)) => {
            return write(
                &mut stream,
                encoded(&News::UsedUp { until }, &[])?,
                patience,
            )
            .await;
        }
        Err(No::Full) => return write(&mut stream, encoded(&News::Full, &[])?, patience).await,
        Err(_) => {
            sleep_until(refuse_at).await;
            return write(
                &mut stream,
                Message::Close(Some(CloseFrame {
                    code: close_code::POLICY,
                    reason: "".into(),
                })),
                patience,
            )
            .await;
        }
    };
    let end = async {
        if let Some(end) = until {
            sleep(Duration::from_millis(
                end.saturating_sub(now()).max(0) as u64
            ))
            .await;
        } else {
            std::future::pending::<()>().await;
        }
    };
    let work = async {
        write(&mut stream, encoded(&News::Open, &[])?, patience).await?;
        let mut check = true;
        loop {
            tokio::select! {
                msg = messages.recv() => match msg {
                    Some(data) => write(&mut stream, data, patience).await?,
                    None => return Ok(()),
                },
                () = changed.notified() => check = true,
                () = std::future::ready(()), if check => {
                    let step = app.boxes().step(id, &mut cursors);
                    if let Some(frame) = step {
                        write(&mut stream, encoded(&News::Step, &[frame])?, patience).await?;
                    } else {
                        check = false;
                    }
                }
                packet = read(&mut stream) => {
                    let Message::Binary(data) = packet? else {
                        return Err(InvalidData.into());
                    };
                    if data.len() > bundle_most {
                        return Err(InvalidData.into());
                    }
                    let (what, frames) = unbundle::<Say>(&data).ok_or(InvalidData)?;
                    let result = {
                        let mut day = app.day();
                        app.boxes().receive(id, what, frames, app, &mut day)
                    };
                    let reply = match result {
                        Ok(news) => news,
                        Err(No::Full) => News::Full,
                        Err(No::UsedUp(until)) => News::UsedUp { until },
                        Err(_) => return Ok(()),
                    };
                    write(&mut stream, encoded(&reply, &[])?, patience).await?;
                    if matches!(reply, News::Wait { .. } | News::UsedUp { .. }) {
                        return Ok(());
                    }
                }
            }
        }
    };
    let result = tokio::select! {
        biased;
        _ = stop => Ok(()),
        () = end => Ok(()),
        result = work => result,
    };
    app.boxes().lines.remove(&id);
    result
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;
    use crate::Settings;
    use nonlinear_wire::carry::{DoorKey, Head};

    #[test]
    fn a_full_queue_ends_only_its_own_line_and_keeps_no_room_history() {
        let home = DoorKey::random().unwrap().hash();
        let mut settings = Settings::new(vec![home.clone()]);
        settings.queue = 1;
        settings.limits.lines = Some(2);
        let app = App::new(settings);
        let key = DoorKey::random().unwrap();
        let name = PlaceId::random().unwrap();
        let door = AtDoor {
            place: name.clone(),
            key: key.clone(),
            after: Mark::default(),
            looking: false,
        };
        let mut day = app.day();
        let mut boxes = app.boxes();
        let list = PlaceNow {
            kind: PlaceKind::Room,
            doors: vec![DoorHash {
                hash: key.hash(),
                may: May::Both,
                most: None,
                first: None,
                person: None,
            }],
            until: None,
            app_at: None,
        };
        boxes.place(&home, name.clone(), list).unwrap();
        boxes.homes.get_mut(&home).unwrap().live.limits.per_second = None;
        let mut slow = boxes
            .join(vec![door.clone()], None, &app, &mut day)
            .unwrap();
        let mut fast = boxes
            .join(vec![door.clone()], None, &app, &mut day)
            .unwrap();
        assert!(matches!(
            boxes.join(vec![door], None, &app, &mut day),
            Err(No::Full)
        ));
        for n in 1..=100 {
            let piece = Frame::new(
                &Head {
                    v: 1,
                    way: Way::ToAll,
                    mailbox: name.as_str().into(),
                    piece: (1, 1),
                    series: 1,
                    n,
                    fresh: false,
                },
                &[0; 4096],
            )
            .unwrap();
            assert_eq!(
                boxes.receive(fast.id, Say::Live, vec![piece], &app, &mut day),
                Ok(News::Pace {
                    accepted: true,
                    ms: 0
                })
            );
            fast.messages.try_recv().unwrap();
        }
        assert_eq!(slow.messages.len(), 1);
        assert!(matches!(
            slow.stop.try_recv(),
            Err(oneshot::error::TryRecvError::Closed)
        ));
        assert_eq!(boxes.lines.len(), 1);
        assert_eq!(boxes.places[&name].bytes(), 0);
        assert_eq!(boxes.homes[&home].stored, 0);
    }
}
