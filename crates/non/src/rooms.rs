//! Resolve names against the rooms this key can see. Sending uses the stable
//! numbers from that lookup, so a rename can't redirect a message.
use crate::ending::Failed;
use nonlinear_wire::{
    Name, Named as Delivery, RoomId, RoomView, Said, SaidId, Say, name_key, quoted,
};

pub(crate) fn list(rooms: Vec<RoomView>) -> String {
    rooms
        .into_iter()
        .map(|view| {
            let name = match view.room {
                RoomId::One(_) => "owner".into(),
                RoomId::Pair(..) => format!("agent:{}", view.name),
                RoomId::Project(_) => format!("project:{}", view.name),
                RoomId::Issue(id) => id,
                RoomId::Everyone => "everyone".into(),
            };
            format!("{} new  {}", view.new, quoted("", &name))
        })
        .collect::<Vec<_>>()
        .join("\n")
}

pub(crate) fn find(rooms: &[RoomView], given: &str) -> Result<RoomId, Failed> {
    if given.eq_ignore_ascii_case("everyone") {
        return Ok(RoomId::Everyone);
    }
    if given.eq_ignore_ascii_case("owner")
        && let Some(one) = rooms.iter().find(|r| matches!(r.room, RoomId::One(_)))
    {
        return Ok(one.room.clone());
    }
    let (kind, word) = match given.split_once(':') {
        Some((kind @ ("agent" | "project"), word)) => (Some(kind), word),
        _ => (None, given),
    };
    let key = name_key(word);
    let mut choices = rooms.iter().filter(|r| match r.room {
        RoomId::Project(id) => {
            kind != Some("agent") && (name_key(&r.name) == key || id.to_string() == word)
        }
        RoomId::Pair(..) => kind != Some("project") && name_key(&r.name) == key,
        _ => false,
    });
    let first = choices.next();
    if choices.next().is_some() {
        return Err(Failed::new(
            "Several rooms match that name. Use agent:NAME or project:NUMBER.",
        ));
    }
    match first {
        Some(view) => Ok(view.room.clone()),
        None if kind.is_none()
            && given
                .rsplit_once('-')
                .is_some_and(|(_, n)| n.parse::<u64>().is_ok()) =>
        {
            Ok(RoomId::Issue(given.into()))
        }
        _ => Err(Failed::new(
            "No matching room. Run non rooms to list rooms.",
        )),
    }
}

pub(crate) fn said(given: Option<&str>) -> Result<Option<SaidId>, Failed> {
    given
        .map(|s| {
            let number = |n: &str| n.parse::<i64>().ok().filter(|n| *n > 0);
            s.strip_prefix('c')
                .and_then(number)
                .map(SaidId::Comment)
                .or_else(|| s.strip_prefix('m').and_then(number).map(SaidId::Message))
                .ok_or_else(|| Failed::new("Use a message ID such as c123 or m123."))
        })
        .transpose()
}

pub(crate) fn message(
    rooms: &[RoomView],
    room: &str,
    text: &[String],
    to: &[String],
    answer: Option<&str>,
) -> Result<Say, Failed> {
    let mut names = Vec::new();
    for who in to {
        names.push(match who.as_str() {
            "owner" => Name::Owner,
            "holder" => Name::Holder,
            "everybody" | "everyone" => Name::Everybody,
            _ => {
                let key = name_key(who.strip_prefix("agent:").unwrap_or(who));
                rooms
                    .iter()
                    .find_map(|view| match view.room {
                        RoomId::Pair(_, other) if name_key(&view.name) == key => {
                            Some(Name::Crew(other))
                        }
                        _ => None,
                    })
                    .ok_or_else(|| {
                        Failed::new("Unknown recipient. Run non rooms to find an agent.")
                    })?
            }
        });
    }
    Ok(Say {
        room: find(rooms, room)?,
        text: text.join(" "),
        names,
        answers: said(answer)?,
        files: Vec::new(),
    })
}

pub(crate) fn saved(rooms: &[RoomView], saved: Said, text: &[String], to: &[String]) -> String {
    let mut lines = vec![format!("Sent message {}.", saved.id)];
    for name in saved.names {
        let target = name.to.and_then(|id| {
            rooms
                .iter()
                .find(|r| matches!(r.room, RoomId::Pair(_, c) if c == id))
        });
        let who = match target {
            Some(view) => format!("\"{}\"", view.name),
            None if name.who == Name::Owner => "The owner".into(),
            None => "The agent who claimed the issue".into(),
        };
        lines.push(match name.state {
            Delivery::NotTold(_) => format!("Notifications to {who} stopped after three rounds. Decide how to proceed or run non ask."),
            _ if name.who == Name::Owner => "The owner will see this in the Inbox. For a decision, run non ask.".into(),
            Delivery::Waits(nonlinear_wire::RoomWait::Full) => {
                format!("Notifications to {who} are on hold until the limit resets.")
            }
            _ => format!("{who} will be notified on a later turn."),
        });
    }
    if to.is_empty() && text.iter().any(|s| s.contains('@')) {
        lines.push("Use --to NAME to notify a recipient. An @name alone won’t notify them.".into());
    }
    lines.join("\n")
}
