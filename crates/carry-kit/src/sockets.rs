//! Checks at the WebSocket door, including things our client never sends.
use crate::{Kit, Opened, Seen, Stop, lines::at, not_looked_at, same, wrong};
use nonlinear_wire::carry::{
    CARRY_HEADER, CarrierPart, May, News, PlaceId, PlaceKind, Say, Way, bundle, unbundle,
};
use std::net::{TcpStream, ToSocketAddrs};
use std::time::Duration;
use tungstenite::protocol::frame::{
    Frame, FrameHeader,
    coding::{CloseCode, Data, OpCode},
};
use tungstenite::{Message, WebSocket};

type Socket = WebSocket<TcpStream>;

fn failed<T>(_: T) -> Stop {
    Stop::Wrong("The line ended unexpectedly.".into())
}

// Keep both hops small when the kit puts a relay in front of the carrier.
// Setting the buffers before connecting stops Linux growing them as we go.
pub(crate) fn small_stream(host: impl ToSocketAddrs) -> Option<TcpStream> {
    use socket2::{Domain, Socket, Type};
    host.to_socket_addrs().ok()?.find_map(|at| {
        let socket = Socket::new(Domain::for_address(at), Type::STREAM, None).ok()?;
        socket.set_recv_buffer_size(32 * 1024).ok()?;
        socket.set_send_buffer_size(32 * 1024).ok()?;
        socket
            .connect_timeout(&at.into(), Duration::from_secs(3))
            .ok()?;
        Some(socket.into())
    })
}

fn connect(kit: &Kit) -> Result<Socket, Stop> {
    let about = kit.carrier.about(&kit.home)?;
    if !about.parts.contains(&CarrierPart::Line) {
        return not_looked_at("it has no lines");
    }
    let web = kit.web()?;
    let at = web.target().ok_or_else(|| failed(()))?;
    let stream = small_stream(at).ok_or_else(|| failed(()))?;
    stream
        .set_read_timeout(Some(Duration::from_secs(3)))
        .map_err(failed)?;
    stream
        .set_write_timeout(Some(Duration::from_secs(3)))
        .map_err(failed)?;
    let (socket, reply) =
        tungstenite::client(format!("ws://{}/v1/line", web.host), stream).map_err(failed)?;
    let versions: Option<Vec<&str>> = reply
        .headers()
        .get_all(CARRY_HEADER)
        .iter()
        .map(|h| h.to_str().ok())
        .collect();
    if !versions.is_some_and(|v| crate::raw::speaks_carry(v.into_iter()))
        || reply
            .headers()
            .get("cache-control")
            .is_none_or(|h| h != "no-store")
    {
        return wrong("the upgrade is missing the carrier headers");
    }
    let mut times = reply
        .headers()
        .get_all(nonlinear_wire::carry::MESSAGE_HEADER)
        .iter();
    if times
        .next()
        .and_then(|h| h.to_str().ok())
        .and_then(nonlinear_wire::carry::message_time)
        .is_none()
        || times.next().is_some()
    {
        return wrong("the upgrade needs one message time in seconds or none");
    }
    let piece = about
        .limits
        .piece
        .unwrap_or(nonlinear_wire::carry::ANSWER_MOST);
    let mut sizes = reply
        .headers()
        .get_all(nonlinear_wire::carry::PIECE_HEADER)
        .iter();
    if sizes
        .next()
        .and_then(|h| h.to_str().ok())
        .and_then(|s| s.parse().ok())
        != Some(piece)
        || sizes.next().is_some()
    {
        return wrong("the upgrade needs the largest piece in bytes");
    }
    Ok(socket)
}

fn list(door: &Opened) -> Result<String, Stop> {
    serde_json::to_string(&[crate::lines::at(door)]).map_err(failed)
}

fn opened(kit: &Kit, door: &Opened) -> Result<Socket, Stop> {
    let mut socket = connect(kit)?;
    socket.send(Message::text(list(door)?)).map_err(failed)?;
    if socket.read().map_err(failed)? != Message::binary(bundle(&News::Open, &[]).map_err(failed)?)
    {
        return wrong("the carrier didn't open the line");
    }
    Ok(socket)
}

// A carrier may stop reading, end the line, or replace pending pongs.
// Leave room for an eight MiB write queue and the TCP buffers on both sides.
fn pongs(kit: &Kit, mut socket: Socket) -> Seen {
    let ping = Message::Ping(vec![0; 125].into());
    let count = 131072;
    for _ in 0..count {
        if socket.write(ping.clone()).is_err() {
            return Ok(());
        }
    }
    // A close follows the pings, so a bounded carrier can finish without waiting for a timeout.
    if socket.close(None).is_err() {
        return Ok(());
    }
    for _ in 0..count {
        if !matches!(socket.read(), Ok(Message::Pong(_))) {
            return Ok(());
        }
    }
    if kit
        .carrier
        .about(&kit.home)?
        .limits
        .piece
        .is_none_or(|n| n > 4 * 1024 * 1024)
    {
        return not_looked_at("try pongs with a piece limit up to four MiB");
    }
    wrong("all 131072 pongs waited for this reader")
}

pub(crate) fn pongs_do_not_pile_up_before_admission(kit: &Kit) -> Seen {
    pongs(kit, connect(kit)?)
}

pub(crate) fn pongs_do_not_pile_up_after_admission(kit: &Kit) -> Seen {
    let door = kit.open(May::Take)?;
    pongs(kit, opened(kit, &door)?)
}

fn ended(socket: &mut Socket) -> Seen {
    match socket.read() {
        Ok(Message::Close(_))
        | Err(
            tungstenite::Error::ConnectionClosed
            | tungstenite::Error::Protocol(
                tungstenite::error::ProtocolError::ResetWithoutClosingHandshake,
            ),
        ) => Ok(()),
        Err(tungstenite::Error::Io(e)) if e.kind() == std::io::ErrorKind::ConnectionReset => Ok(()),
        _ => wrong("the line didn't end"),
    }
}

pub(crate) fn a_ping_can_come_between_two_pieces_of_the_door_list(kit: &Kit) -> Seen {
    let door = kit.open(May::Take)?;
    let mut socket = connect(kit)?;
    let bytes = list(&door)?.into_bytes();
    socket
        .send(Message::Frame(Frame::message(
            vec![bytes[0]],
            OpCode::Data(Data::Text),
            false,
        )))
        .map_err(failed)?;
    socket.send(Message::Ping(vec![7].into())).map_err(failed)?;
    same(
        "the pong",
        &socket.read().map_err(failed)?,
        &Message::Pong(vec![7].into()),
    )?;
    socket
        .send(Message::Frame(Frame::message(
            bytes[1..].to_vec(),
            OpCode::Data(Data::Continue),
            true,
        )))
        .map_err(failed)?;
    same(
        "the opening",
        &socket.read().map_err(failed)?,
        &Message::binary(bundle(&News::Open, &[]).map_err(failed)?),
    )
}

pub(crate) fn a_long_message_stops_at_the_header_or_the_next_piece(kit: &Kit) -> Seen {
    let Some(piece) = kit
        .carrier
        .about(&kit.home)?
        .limits
        .piece
        .filter(|n| *n <= 4194304)
    else {
        return not_looked_at("set a piece limit up to four MiB");
    };
    let most = (piece as usize + 1024).max(1024 * 1024);
    let mut socket = connect(kit)?;
    FrameHeader {
        opcode: OpCode::Data(Data::Text),
        mask: Some([1; 4]),
        ..Default::default()
    }
    .format((most + 1) as u64, socket.get_mut())
    .map_err(failed)?;
    ended(&mut socket)?;
    let door = kit.open(May::Take)?;
    let mut socket = opened(kit, &door)?;
    for kind in [Data::Binary, Data::Continue] {
        socket
            .send(Message::Frame(Frame::message(
                vec![0; most / 2 + 1],
                OpCode::Data(kind),
                false,
            )))
            .map_err(failed)?;
    }
    ended(&mut socket)
}

pub(crate) fn client_messages_need_a_mask_and_bundles_need_bytes(kit: &Kit) -> Seen {
    let door = kit.open(May::Take)?;
    let mut socket = connect(kit)?;
    Frame::message(list(&door)?.into_bytes(), OpCode::Data(Data::Text), true)
        .format(socket.get_mut())
        .map_err(failed)?;
    ended(&mut socket)?;
    let mut socket = opened(kit, &door)?;
    let data = bundle(
        &Say::Looking {
            place: door.name.clone(),
            yes: true,
        },
        &[],
    )
    .map_err(failed)?;
    socket
        .send(Message::text(String::from_utf8(data).map_err(failed)?))
        .map_err(failed)?;
    ended(&mut socket)
}

pub(crate) fn a_refusal_gives_no_reason(kit: &Kit) -> Seen {
    let one = kit.open(May::Take)?;
    let mut missing = at(&one);
    missing.place = PlaceId::random()?;
    let mut wrong_key = at(&one);
    wrong_key.key = nonlinear_wire::carry::DoorKey::random()?;
    let before = kit.exchange(Default::default())?.strangers;
    for ask in [vec![], vec![wrong_key], vec![missing]] {
        let mut socket = connect(kit)?;
        socket
            .send(Message::text(serde_json::to_string(&ask).map_err(failed)?))
            .map_err(failed)?;
        if !matches!(socket.read(),Ok(Message::Close(Some(close))) if close.code==CloseCode::Policy && close.reason.is_empty())
        {
            return wrong("a refusal must close with 1008 and no reason");
        }
    }
    if kit
        .exchange(Default::default())?
        .strangers
        .saturating_sub(before)
        < 3
    {
        return wrong("a refused line was missing from strangers");
    }
    Ok(())
}
pub(crate) fn here_and_close_are_answered(kit: &Kit) -> Seen {
    let one = kit.open(May::Take)?;
    let mut socket = opened(kit, &one)?;
    for value in [
        serde_json::json!({"later":true}),
        serde_json::json!({"looking":{"place":one.name,"yes":true,"later":1}}),
    ] {
        socket
            .send(Message::binary(bundle(&value, &[]).map_err(failed)?))
            .map_err(failed)?;
    }
    same(
        "after a new word",
        &socket.read().map_err(failed)?,
        &Message::binary(bundle(&News::Looking, &[]).map_err(failed)?),
    )?;
    socket.send(Message::text("here")).map_err(failed)?;
    same(
        "a sign of life",
        &socket.read().map_err(failed)?,
        &Message::text("here"),
    )?;
    socket.close(None).map_err(failed)?;
    same(
        "the answer to a close",
        &socket.read().map_err(failed)?,
        &Message::Close(None),
    )
}

pub(crate) fn a_pace_only_names_the_interval_and_acceptance(kit: &Kit) -> Seen {
    if !kit.has(CarrierPart::Room)? || !kit.carrier.about(&kit.home)?.measured {
        return not_looked_at("no pace");
    }
    let one = kit.open_kind(PlaceKind::Room, May::Both)?;
    let mut socket = opened(kit, &one)?;
    let f = crate::frame(&one.head(Way::ToAll, 1, 1), 16)?;
    socket
        .send(Message::binary(bundle(&Say::Live, &[f]).map_err(failed)?))
        .map_err(failed)?;
    let data = socket.read().map_err(failed)?.into_data();
    let Some((News::Pace { ms, accepted }, _)) = unbundle(&data) else {
        return wrong("no pace");
    };
    same(
        "no other counts",
        &unbundle::<serde_json::Value>(&data),
        &Some((
            serde_json::json!({"pace":{"ms":ms,"accepted":accepted}}),
            vec![],
        )),
    )
}

pub(crate) fn a_room_refuses_a_bundle_larger_than_a_piece(kit: &Kit) -> Seen {
    if !kit.has(CarrierPart::Room)? {
        return not_looked_at("no room");
    }
    let Some(piece) = kit
        .carrier
        .about(&kit.home)?
        .limits
        .piece
        .filter(|n| *n < 4194304)
    else {
        return not_looked_at("set a small piece limit");
    };
    let one = kit.open_kind(PlaceKind::Room, May::Both)?;
    let mut socket = opened(kit, &one)?;
    let f = crate::limits::of_size(&one.head(Way::ToAll, 1, 1), piece + 1)?;
    socket
        .send(Message::binary(bundle(&Say::Live, &[f]).map_err(failed)?))
        .map_err(failed)?;
    if !matches!(unbundle::<News>(&socket.read().map_err(failed)?.into_data()),Some((News::TooBig{place,most},_)) if place==one.name && most<=piece)
    {
        return wrong("the room took more than a piece");
    }
    Ok(())
}

pub(crate) fn watching(kit: &Kit, one: &Opened) -> Result<Socket, Stop> {
    let mut socket = connect(kit)?;
    let mut door = at(one);
    door.looking = true;
    socket
        .send(Message::text(
            serde_json::to_string(&[door]).map_err(failed)?,
        ))
        .map_err(failed)?;
    if !matches!(
        unbundle::<News>(&socket.read().map_err(failed)?.into_data()),
        Some((News::Open, _))
    ) {
        return wrong("couldn't start looking");
    }
    Ok(socket)
}

pub(crate) fn withdrawal_interrupts_a_blocked_write(kit: &Kit) -> Seen {
    if !kit.has(CarrierPart::Log)? {
        return not_looked_at("no log");
    }
    let limits = kit.carrier.about(&kit.home)?.limits;
    let size = limits.piece.unwrap_or(614400).min(614400);
    if size < 262144 || limits.stored.is_some_and(|n| n < size * 16) {
        return not_looked_at("need space for sixteen large steps");
    }
    let one = kit.open_kind(PlaceKind::Log, May::Take)?;
    let mut socket = watching(kit, &one)?;
    for n in 1..=16 {
        kit.send(vec![crate::limits::of_size(
            &one.head(Way::ToAll, 1, n),
            size,
        )?])?;
    }
    std::thread::sleep(Duration::from_millis(200));
    let mut now = crate::as_it_is(&[]);
    now.kind = PlaceKind::Log;
    kit.carrier.place(&kit.home, &one.name, &now)?;
    std::thread::sleep(Duration::from_millis(1000));
    let whole = bundle(
        &News::Step,
        &[crate::limits::of_size(&one.head(Way::ToAll, 1, 1), size)?],
    )
    .map_err(failed)?
    .len()
        + 10;
    use std::io::Read;
    cut_off(socket.get_mut().take(16 * size + 16384), whole)
}

fn cut_off(mut stream: impl std::io::Read, whole: usize) -> Seen {
    // Only the bytes already in the network may remain. A blocked message
    // must not be completed when the reader starts again.
    let mut rest = Vec::new();
    if let Err(e) = stream.read_to_end(&mut rest)
        && e.kind() != std::io::ErrorKind::ConnectionReset
    {
        return Err(failed(e));
    }
    if rest.len() == 16 * whole {
        return not_looked_at("all sixteen steps fit before the write could block");
    }
    if rest.len() >= whole && rest.len().is_multiple_of(whole) {
        return wrong("the carrier finished a blocked step after withdrawal");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{ErrorKind, Read};

    // On macOS even a fixed receive buffer can grow on loopback.
    #[cfg(target_os = "linux")]
    #[test]
    fn linux_keeps_the_readers_buffers_small() -> std::io::Result<()> {
        let listener = std::net::TcpListener::bind("127.0.0.1:0")?;
        let stream = small_stream(listener.local_addr()?).ok_or(ErrorKind::NotConnected)?;
        let socket = socket2::SockRef::from(&stream);
        // Linux counts twice the requested size for bookkeeping.
        assert!(socket.recv_buffer_size()? <= 64 * 1024);
        assert!(socket.send_buffer_size()? <= 64 * 1024);
        Ok(())
    }

    #[test]
    fn a_reset_can_end_a_blocked_step() {
        struct Reset;
        impl Read for Reset {
            fn read(&mut self, _: &mut [u8]) -> std::io::Result<usize> {
                Err(ErrorKind::ConnectionReset.into())
            }
        }
        assert_eq!(cut_off(b"part".chain(Reset), 10), Ok(()));
        assert!(matches!(
            cut_off(b"whole step".chain(Reset), 10),
            Err(Stop::Wrong(_))
        ));
    }

    #[test]
    fn if_every_step_fit_there_was_no_blocked_write_to_check() {
        assert!(matches!(
            cut_off(&[0; 160][..], 10),
            Err(Stop::NotLookedAt(_))
        ));
    }

    #[test]
    fn portless_hosts_resolve_for_lines() {
        for (host, want) in [
            ("127.0.0.1", "127.0.0.1:80"),
            ("127.0.0.1:8080", "127.0.0.1:8080"),
            ("[::1]", "[::1]:80"),
            ("[::1]:8080", "[::1]:8080"),
        ] {
            let at = crate::raw::Web { host }
                .target()
                .unwrap_or_else(|| panic!("{host}: missing target"));
            let addrs: Vec<_> = at
                .to_socket_addrs()
                .unwrap_or_else(|e| panic!("{host}: {e}"))
                .collect();
            assert_eq!(addrs, vec![want.parse().unwrap()], "{host}");
        }
    }
}
