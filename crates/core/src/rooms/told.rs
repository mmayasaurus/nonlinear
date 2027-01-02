//! Delivery is acknowledged separately, like answers to questions. Nothing here
//! needs the words of a message, even to decide whom to tell.
use super::*;
use crate::claims::ON_SHIFT;
use crate::inbox::{self, About};
use crate::store::newest_event;
use crate::{InboxKind, Name, Named, NamedView, NoMore, RoomWait};
use rusqlite::named_params;
use std::collections::HashMap;

const HOUR: Ms = 3_600_000;

fn full(conn: &Connection, crew: i64, now: Ms) -> Result<bool, CoreError> {
    let settings = crate::crew_talk::settings(conn)?;
    if settings.talk == nonlinear_wire::Talk::Off {
        return Ok(true);
    }
    if let Some(max) = settings.numbers.an_hour
        && conn
            .prepare_cached(
                "SELECT count(DISTINCT batch)>=?3 FROM room_names
            WHERE by_crew IS NOT NULL AND crew_id=?1 AND told_at>?2",
            )?
            .query_row((crew, now - HOUR, max), |r| r.get::<_, bool>(0))?
    {
        return Ok(true);
    }
    crate::resting::hears_only_owner(conn, crew, now, settings.numbers.nearly)
}

fn circles(
    tx: &Tx,
    place: &Place,
    from: i64,
    to: i64,
    current: Option<i64>,
) -> Result<Option<bool>, CoreError> {
    let Some(rounds) = crate::crew_talk::settings(tx.conn)?.numbers.rounds else {
        return Ok(None);
    };
    // Count changes of speaker, not messages. A status change, handoff, proof
    // or a word from the owner starts a fresh conversation.
    let since: i64 = match place {
        Place::Issue(i) => tx.conn.query_row(
            "SELECT coalesce(max(id),0) FROM events WHERE issue_id=?1 AND
            (kind IN ('handoff.add','proof.add','issue.status','check.pass','check.fail','claim.start','claim.end')
             OR (kind='comment.add' AND actor='owner'))",
            [i.id],
            |r| r.get(0),
        )?,
        Place::Room(room) => tx.conn.query_row(
            "SELECT coalesce(max(id),0) FROM messages WHERE room_id=?1 AND trashed_at IS NULL AND author='owner'",
            [room],
            |r| r.get(0),
        )?,
    };
    let after = if place.issue().is_some() {
        "event_id"
    } else {
        "message_id"
    };
    // An untold holder follows the claim. A new claim also resets the turns.
    let mut q = tx.conn.prepare_cached(&format!(
        "SELECT by_crew,no_more FROM room_names WHERE room_id IS ?1 AND issue_id IS ?2 AND {after}>?3
        AND who IN ('crew','holder')
        AND ((by_crew=?4 AND coalesce(crew_id,?6)=?5) OR (by_crew=?5 AND coalesce(crew_id,?6)=?4))
        ORDER BY event_id DESC"
    ))?;
    let mut rows = q.query(params![
        place.room(),
        place.issue(),
        since,
        from,
        to,
        current
    ])?;
    let mut next = to;
    let mut turns = 0_u64;
    while let Some(r) = rows.next()? {
        match r.get::<_, Option<String>>(1)?.as_deref() {
            Some("rounds") => return Ok(Some(false)),
            Some("talk_off") => continue,
            _ => {}
        }
        if r.get::<_, i64>(0)? == next {
            turns += 1;
            if turns == 2 * u64::from(rounds) {
                return Ok(Some(true));
            }
            next = if next == to { from } else { to };
        }
    }
    Ok(None)
}

pub(super) fn address(tx: &Tx, place: &Place, id: SaidId, say: &Say) -> Result<(), CoreError> {
    let from = actor_crew(tx.ctx.actor)?;
    let settings = crate::crew_talk::settings(tx.conn)?;
    if from.is_some()
        && let Some(max) = settings.numbers.names
        && say.names.len() > max as usize
    {
        return Err(CoreError::Invalid(format!(
            "Choose at most {max} recipients per message."
        )));
    }
    let mut names = say.names.clone();
    match say.room {
        RoomId::One(c) => names.push(if from.is_some() {
            Name::Owner
        } else {
            Name::Crew(c)
        }),
        RoomId::Pair(a, b) => {
            for c in [a, b] {
                if Some(c) != from {
                    names.push(Name::Crew(c));
                }
            }
        }
        RoomId::Issue(_) if from.is_none() && names.is_empty() => names.push(Name::Holder),
        _ => {}
    }
    let mut recipients = Vec::new();
    for name in names {
        match name {
            Name::Everybody if from.is_none() || settings.everybody => {
                let mut stmt = tx.conn.prepare(&format!(
                    "SELECT DISTINCT crew_id FROM sessions WHERE {ON_SHIFT}"
                ))?;
                for row in stmt.query_map(named_params! {":now":tx.now}, |r| r.get(0))? {
                    let c = row?;
                    match Place::find(tx.conn, Actor::Crew(c), &say.room, false) {
                        Ok(_) if Some(c) != from => recipients.push((Name::Crew(c), Some(c))),
                        Ok(_) => continue,
                        Err(CoreError::NotFound(_)) => continue,
                        Err(e) => return Err(e),
                    }
                }
            }
            Name::Everybody => {
                return Err(CoreError::Forbidden(
                    "Only the owner can notify everyone. Choose individual recipients.".into(),
                ));
            }
            Name::Holder if place.issue().is_none() => {
                return Err(CoreError::Invalid(
                    "Use holder only in an issue room.".into(),
                ));
            }
            Name::Holder | Name::Owner => recipients.push((name, None)),
            Name::Crew(c) => {
                agent_name(tx.conn, c)?;
                Place::find(tx.conn, Actor::Crew(c), &say.room, false)?;
                if Some(c) != from {
                    recipients.push((name, Some(c)));
                }
            }
        }
    }
    let event = newest_event(tx.conn)?;
    // Resolve the holder for delivery limits only. The recipient isn't
    // fixed until the notice arrives.
    let current = match (from, place.issue()) {
        (Some(_), Some(i)) => holder(tx.conn, i)?.map(|h| h.crew),
        _ => None,
    };
    let mut added = Vec::new();
    for (name, to) in recipients {
        if added.contains(&name) {
            continue;
        }
        added.push(name);
        let who = match name {
            Name::Owner => "owner",
            Name::Holder => "holder",
            Name::Crew(_) => "crew",
            Name::Everybody => continue,
        };
        let recipient = if name == Name::Holder { current } else { to };
        let off =
            from.is_some() && name != Name::Owner && settings.talk == nonlinear_wire::Talk::Off;
        let circle = match (from, recipient) {
            (Some(a), Some(b)) if a == b => continue,
            (Some(a), Some(b)) if !off => circles(tx, place, a, b, current)?,
            _ => None,
        };
        let skipped = if off {
            Some("talk_off")
        } else {
            circle.map(|_| "rounds")
        };
        let (comment, message) = parts(id);
        tx.conn.execute(
            "INSERT INTO room_names(comment_id,message_id,who,crew_id,by_crew,issue_id,room_id,event_id,no_more)
            VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9)",
            params![comment, message, who, to, from, place.issue(), place.room(), event, skipped],
        )?;
        let about = place
            .issue()
            .map(About::issue)
            .unwrap_or_default()
            .comment(comment);
        let about = match say.room {
            crate::RoomId::Project(id) => about.project(id),
            _ => about,
        };
        if name == Name::Owner {
            inbox::tell_about(tx, InboxKind::NamedYou, about, event)?;
        }
        if circle == Some(true) {
            inbox::tell_about(tx, InboxKind::WentInCircles, about, event)?;
        }
    }
    Ok(())
}

fn parts(id: SaidId) -> (Option<i64>, Option<i64>) {
    match id {
        SaidId::Comment(n) => (Some(n), None),
        SaidId::Message(n) => (None, Some(n)),
    }
}

pub(super) fn names(
    conn: &Connection,
    place: &Place,
    ids: &[i64],
    now: Ms,
) -> Result<HashMap<i64, Vec<NamedView>>, CoreError> {
    let post = place.post_column();
    let mut q = conn.prepare_cached(&format!(
        "SELECT who,crew_id,told_at,read_at,no_more,{post},by_crew FROM room_names
        WHERE {post} IN (SELECT value FROM json_each(?1)) ORDER BY id"
    ))?;
    let mut rows = q.query([serde_json::to_string(ids)?])?;
    let mut all = HashMap::<i64, Vec<NamedView>>::new();
    let mut limits = HashMap::new();
    let mut current = None;
    while let Some(r) = rows.next()? {
        let mut to: Option<i64> = r.get(1)?;
        let who = match r.get::<_, String>(0)?.as_str() {
            "owner" => Name::Owner,
            "holder" | "comment" => {
                if to.is_none() {
                    if current.is_none() {
                        current =
                            Some(holder(conn, place.issue().ok_or_else(missing)?)?.map(|h| h.crew));
                    }
                    to = current.flatten();
                }
                Name::Holder
            }
            _ => Name::Crew(r.get(1)?),
        };
        let state = if let Some(at) = r.get(3)? {
            Named::Read(at)
        } else if let Some(at) = r.get(2)? {
            Named::Told(at)
        } else if let Some(reason) = r.get::<_, Option<String>>(4)? {
            Named::NotTold(if reason == "talk_off" {
                NoMore::TalkOff
            } else {
                NoMore::Rounds
            })
        } else if let Some(c) = to
            && r.get::<_, Option<i64>>(6)?.is_some()
        {
            if let std::collections::hash_map::Entry::Vacant(entry) = limits.entry(c) {
                entry.insert(full(conn, c, now)?);
            }
            Named::Waits(if limits[&c] {
                RoomWait::Full
            } else {
                RoomWait::Working
            })
        } else {
            Named::Waits(RoomWait::Working)
        };
        all.entry(r.get(5)?)
            .or_default()
            .push(NamedView { who, to, state });
    }
    Ok(all)
}

// The same test for a notice, its acknowledgment and an explicit read.
// Once told, a holder's message belongs to that recipient even after a handoff.
const FOR_ME: &str =
    "n.read_at IS NULL AND (n.crew_id=?1 OR (n.crew_id IS NULL AND n.who IN ('holder','comment')
    AND n.issue_id IN (SELECT issue_id FROM claims WHERE crew_id=?1 AND ended_at IS NULL)))";

pub(super) struct Pending {
    pub name: i64,
    pub owner: bool,
    pub room: RoomId,
    pub id: SaidId,
}

pub(super) fn pending(
    conn: &Connection,
    crew: i64,
    now: Ms,
    reading: bool,
) -> Result<Vec<Pending>, CoreError> {
    let mut q = conn.prepare_cached(&format!(
        "SELECT n.id,n.by_crew IS NULL,n.comment_id,n.message_id,
        t.prefix || '-' || i.number,r.project_id,r.crew_a,r.crew_b,n.told_at
        FROM room_names n LEFT JOIN comments c ON c.id=n.comment_id LEFT JOIN messages m ON m.id=n.message_id
        LEFT JOIN issues i ON i.id=n.issue_id LEFT JOIN teams t ON t.id=i.team_id LEFT JOIN rooms r ON r.id=n.room_id
        WHERE {FOR_ME} AND n.who<>'comment' AND n.by_crew IS NOT ?1 AND c.trashed_at IS NULL AND m.trashed_at IS NULL
        AND i.trashed_at IS NULL AND t.trashed_at IS NULL AND (?2 OR
          (n.no_more IS NULL AND (n.told_at IS NULL OR
           (n.by_crew IS NULL AND n.again_at IS NULL AND n.told_at<=?3)))) ORDER BY (NOT ?2 AND n.by_crew IS NOT NULL), n.id"
    ))?;
    let remind = crate::crew_talk::settings(conn)?
        .numbers
        .remind_after
        .map(|m| now - i64::from(m) * 60_000);
    let mut rows = q.query((crew, reading, remind))?;
    let mut all = Vec::new();
    let mut limited = None;
    while let Some(r) = rows.next()? {
        let owner: bool = r.get(1)?;
        if !reading && !owner {
            if limited.is_none() {
                limited = Some(full(conn, crew, now)?);
            }
            if limited == Some(true) {
                continue;
            }
        }
        let (room, id) = if let Some(comment) = r.get(2)? {
            (RoomId::Issue(r.get(4)?), SaidId::Comment(comment))
        } else {
            let room = room_id(r.get(5)?, r.get(6)?, r.get(7)?);
            (room, SaidId::Message(r.get(3)?))
        };
        match Place::find(conn, Actor::Crew(crew), &room, false) {
            Ok(_) => {}
            Err(CoreError::NotFound(_)) => continue,
            Err(e) => return Err(e),
        }
        let n: i64 = r.get(0)?;
        let name = if r.get::<_, Option<i64>>(8)?.is_some() {
            -n
        } else {
            n
        };
        all.push(Pending {
            name,
            owner,
            room,
            id,
        });
        if !reading && all.len() == crate::sizes::NEWS {
            break;
        }
    }
    Ok(all)
}

pub(crate) fn notice(conn: &Connection, crew: i64, now: Ms) -> Result<(Vec<i64>, bool), CoreError> {
    let due = pending(conn, crew, now, false)?;
    // Keep the owner's notices separate so a stop can never deliver a peer's.
    let owner = due.iter().any(|n| n.owner);
    Ok((
        due.into_iter()
            .filter(|n| n.owner == owner)
            .map(|n| n.name)
            .collect(),
        owner,
    ))
}

pub(crate) fn heard(tx: &Tx, crew: i64, ids: &[i64]) -> Result<(), CoreError> {
    if ids.is_empty() {
        return Ok(());
    }
    let due = pending(tx.conn, crew, tx.now, false)?;
    let batch = newest_event(tx.conn)? + 1;
    let mut heard = Vec::new();
    for n in due {
        if !ids.contains(&n.name) {
            continue;
        }
        if n.name < 0 {
            tx.conn.execute(
                "UPDATE room_names SET again_at=?1 WHERE id=?2",
                (tx.now, -n.name),
            )?;
        } else {
            tx.conn.execute(
                "UPDATE room_names SET told_at=?1,batch=?2,crew_id=?3 WHERE id=?4",
                (tx.now, batch, crew, n.name),
            )?;
        }
        heard.push(n.name);
    }
    if !heard.is_empty() {
        tx.event(
            "room.told",
            None,
            Value::Null,
            json!({"crew":crew,"names":heard}),
        )?;
    }
    Ok(())
}

/// Gives back the messages for which that is news.
pub(super) fn mark_read(
    tx: &Tx,
    place: &Place,
    n: i64,
    through: bool,
) -> Result<Vec<SaidId>, CoreError> {
    let (who, crew) = match tx.ctx.actor {
        Actor::Owner => ("n.who='owner' AND n.read_at IS NULL", None),
        Actor::Crew(c) => (FOR_ME, Some(c)),
        _ => return Err(missing()),
    };
    let op = if through { "<=" } else { "=" };
    let (table, col, key) = place.posts();
    let post = place.post_column();
    let marked = |sql: &str| -> Result<Vec<SaidId>, CoreError> {
        let mut statement = tx.conn.prepare_cached(sql)?;
        let rows =
            statement.query_map(params![crew, tx.now, key, n], |r| Ok(place.said(r.get(0)?)))?;
        Ok(rows.collect::<Result<_, _>>()?)
    };
    let mut news = marked(&format!(
        "UPDATE room_names AS n SET read_at=?2, crew_id=?1 WHERE {who}
        AND n.{post} IN (SELECT id FROM {table} WHERE {col}=?3 AND id{op}?4 AND trashed_at IS NULL)
        RETURNING {post}"
    ))?;
    if crew.is_none() {
        return Ok(news);
    }
    // A context line in “read new” doesn't count. Only the messages actually
    // requested reach here, and a second read keeps the first time.
    news.extend(marked(&format!(
        "INSERT INTO room_reads({post},crew_id,read_at)
         SELECT id,?1,?2 FROM {table} p WHERE {col}=?3 AND id{op}?4
         AND author='owner' AND outside=0 AND trashed_at IS NULL
         AND NOT EXISTS(SELECT 1 FROM room_names WHERE {post}=p.id AND crew_id=?1 AND read_at IS NOT NULL)
         ON CONFLICT DO NOTHING RETURNING {post}"
    ))?);
    Ok(news)
}
