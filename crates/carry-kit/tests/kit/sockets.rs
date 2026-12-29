//! Speak WebSocket at the carrier's door, including things our client never sends.
use super::{Ours, over_http};
use nonlinear_server::carry::{Carrier, CarryError};
use nonlinear_wire::carry::{AtDoor, DoorKey, Mark, News, PlaceId, Say, bundle, unbundle};
use std::net::TcpStream;
use std::time::Duration;
use tungstenite::protocol::frame::{
    Frame,
    coding::{Data, OpCode},
};
use tungstenite::{Message, WebSocket};

pub(super) fn connect(ours: &Ours) -> WebSocket<TcpStream> {
    let host = ours.address.strip_prefix("http://").unwrap();
    let stream = TcpStream::connect(host).unwrap();
    stream
        .set_read_timeout(Some(Duration::from_secs(2)))
        .unwrap();
    upgraded(ours, stream)
}

/// Makes this connection a line.
pub(super) fn upgraded(ours: &Ours, stream: TcpStream) -> WebSocket<TcpStream> {
    let host = ours.address.strip_prefix("http://").unwrap();
    let (socket, reply) = tungstenite::client(format!("ws://{host}/v1/line"), stream).unwrap();
    assert_eq!(reply.headers()["nonlinear"], "1");
    assert_eq!(reply.headers()["cache-control"], "no-store");
    socket
}

pub(super) fn door(ours: &Ours) -> AtDoor {
    let key = DoorKey::random().unwrap();
    let place = PlaceId::random().unwrap();
    let info = serde_json::from_value(
        serde_json::json!({"kind":"box","doors":[{"hash":key.hash(),"may":"take"}]}),
    )
    .unwrap();
    over_http(&ours.address)
        .place(&ours.home, &place, &info)
        .unwrap();
    AtDoor {
        place,
        key,
        after: Mark::default(),
        looking: false,
    }
}

pub(super) fn opened(ours: &Ours) -> (WebSocket<TcpStream>, AtDoor) {
    let door = door(ours);
    let mut socket = connect(ours);
    socket
        .send(Message::text(serde_json::to_string(&[&door]).unwrap()))
        .unwrap();
    assert_eq!(
        socket.read().unwrap(),
        Message::binary(bundle(&News::Open, &[]).unwrap())
    );
    (socket, door)
}

pub(super) fn ended(socket: &mut WebSocket<TcpStream>) {
    match socket.read() {
        Ok(Message::Close(_)) | Err(tungstenite::Error::ConnectionClosed) => (),
        Err(tungstenite::Error::Protocol(
            tungstenite::error::ProtocolError::ResetWithoutClosingHandshake,
        )) => (),
        Err(tungstenite::Error::Io(e)) if e.kind() == std::io::ErrorKind::ConnectionReset => (),
        other => panic!("The line did not end: {other:?}"),
    }
}

#[test]
fn only_the_first_message_has_a_deadline_on_a_quiet_line() {
    let ours = Ours::with_limits(None, |s| s.patience = Some(Duration::from_millis(200)));
    let mut silent = connect(&ours);
    let (mut line, door) = opened(&ours);
    ended(&mut silent);
    line.send(Message::binary(
        bundle(
            &Say::Looking {
                place: door.place,
                yes: true,
            },
            &[],
        )
        .unwrap(),
    ))
    .unwrap();
    let Message::Binary(bytes) = line.read().unwrap() else {
        panic!()
    };
    assert_eq!(unbundle::<News>(&bytes), Some((News::Looking, vec![])));
}

#[test]
fn the_client_gives_up_on_a_silent_upgrade() {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let carrier = nonlinear_server::carry::OverHttp::new(
        &format!("http://{}", listener.local_addr().unwrap()),
        Some(Duration::from_millis(100)),
    )
    .unwrap();
    assert_eq!(carrier.line(&[], None).map(drop), Err(CarryError::NotThere));
}

#[test]
fn the_client_answers_a_close_from_the_carrier() {
    use tungstenite::handshake::server::{Request, Response};
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let carrier = over_http(&format!("http://{}", listener.local_addr().unwrap()));
    let server = std::thread::spawn(move || {
        let (stream, _) = listener.accept().unwrap();
        stream
            .set_read_timeout(Some(Duration::from_secs(2)))
            .unwrap();
        let mut socket = tungstenite::accept_hdr(stream, |req: &Request, mut reply: Response| {
            assert_eq!(req.uri(), "/v1/line");
            assert!(!req.headers().contains_key("authorization"));
            reply
                .headers_mut()
                .insert("nonlinear", "1".parse().unwrap());
            Ok(reply)
        })
        .unwrap();
        assert!(matches!(socket.read(), Ok(Message::Text(_))));
        socket
            .send(Message::binary(bundle(&News::Open, &[]).unwrap()))
            .unwrap();
        socket.close(None).unwrap();
        assert_eq!(socket.read().unwrap(), Message::Close(None));
    });
    let mut line = carrier.line(&[], None).unwrap();
    assert_eq!(
        line.receive(Duration::from_secs(2)),
        Err(CarryError::NotThere)
    );
    server.join().unwrap();
}

#[test]
fn a_large_door_list_does_not_allow_larger_bundles() {
    let ours = Ours::with_limits(None, |s| s.limits.piece = Some(512));
    let door = door(&ours);
    let mut socket = connect(&ours);
    let mut list = serde_json::to_string(&[&door]).unwrap();
    list.push_str(&" ".repeat(1024 * 1024 - list.len()));
    socket.send(Message::text(list)).unwrap();
    assert_eq!(
        socket.read().unwrap(),
        Message::binary(bundle(&News::Open, &[]).unwrap())
    );

    // Still a valid request if the smaller limit was forgotten after admission.
    let large =
        serde_json::json!({"looking":{"place":door.place,"yes":true,"extra":" ".repeat(1536)}});
    socket
        .send(Message::binary(bundle(&large, &[]).unwrap()))
        .unwrap();
    ended(&mut socket);
}

#[test]
fn an_admitted_line_cannot_hold_a_half_message() {
    let ours = Ours::with_limits(None, |s| s.patience = Some(Duration::from_millis(200)));
    let (mut line, _) = opened(&ours);
    line.send(Message::Frame(Frame::message(
        vec![1; 500],
        OpCode::Data(Data::Binary),
        false,
    )))
    .unwrap();
    ended(&mut line);
}

#[test]
fn a_malformed_known_message_is_not_a_new_kind() {
    let ours = Ours::new();
    let (mut line, door) = opened(&ours);
    let bad = serde_json::json!({"looking":{"place":door.place,"yes":"sometimes"}});
    line.send(Message::binary(bundle(&bad, &[]).unwrap()))
        .unwrap();
    ended(&mut line);
}

#[test]
fn a_slow_message_keeps_the_carrier_listening() {
    let ours = Ours::with_limits(None, |s| s.quiet = Some(Duration::from_millis(300)));
    let (mut line, door) = opened(&ours);
    let bytes = bundle(
        &Say::Looking {
            place: door.place,
            yes: true,
        },
        &[],
    )
    .unwrap();
    let parts = bytes.chunks(bytes.len().div_ceil(6));
    let count = parts.len();
    for (i, part) in parts.enumerate() {
        if i != 0 {
            std::thread::sleep(Duration::from_millis(100));
        }
        let kind = if i == 0 { Data::Binary } else { Data::Continue };
        line.send(Message::Frame(Frame::message(
            part.to_vec(),
            OpCode::Data(kind),
            i + 1 == count,
        )))
        .unwrap();
    }
    assert_eq!(
        line.read().unwrap(),
        Message::binary(bundle(&News::Looking, &[]).unwrap())
    );
}

#[test]
fn a_trickle_cannot_keep_an_unfinished_message_forever() {
    let ours = Ours::with_limits(None, |s| {
        s.quiet = Some(Duration::from_secs(2));
        s.message = Some(Duration::from_millis(450));
        s.patience = Some(Duration::from_millis(300));
    });
    let (mut line, _) = opened(&ours);
    for n in 0..8 {
        let kind = if n == 0 { Data::Binary } else { Data::Continue };
        if line
            .send(Message::Frame(Frame::message(
                vec![1],
                OpCode::Data(kind),
                false,
            )))
            .is_err()
        {
            assert!(n >= 4);
            return;
        }
        std::thread::sleep(Duration::from_millis(80));
    }
    // With no absolute deadline the last byte bought another 300 ms.
    line.get_mut()
        .set_read_timeout(Some(Duration::from_millis(100)))
        .unwrap();
    ended(&mut line);
}

#[test]
fn a_ping_on_its_own_leaves_no_message_open() {
    let ours = Ours::with_limits(None, |s| s.message = Some(Duration::from_millis(350)));
    let (mut line, _) = opened(&ours);
    for n in 0..5 {
        let body = vec![n; 17];
        line.send(Message::Ping(body.clone().into())).unwrap();
        assert_eq!(line.read().unwrap(), Message::Pong(body.into()));
        std::thread::sleep(Duration::from_millis(120));
    }
    line.send(Message::text("here")).unwrap();
    assert_eq!(line.read().unwrap(), Message::text("here"));
}

#[test]
fn a_ping_between_fragments_does_not_restart_the_message_clock() {
    let ours = Ours::with_limits(None, |s| s.message = Some(Duration::from_millis(600)));
    let (mut line, _) = opened(&ours);
    line.send(Message::Frame(Frame::message(
        vec![1],
        OpCode::Data(Data::Binary),
        false,
    )))
    .unwrap();
    std::thread::sleep(Duration::from_millis(300));
    line.send(Message::Ping(vec![7].into())).unwrap();
    assert_eq!(line.read().unwrap(), Message::Pong(vec![7].into()));
    line.send(Message::Frame(Frame::message(
        vec![2],
        OpCode::Data(Data::Continue),
        false,
    )))
    .unwrap();
    // A restarted clock would let the line live another 300 ms.
    line.get_mut()
        .set_read_timeout(Some(Duration::from_millis(480)))
        .unwrap();
    ended(&mut line);
}

#[test]
fn a_line_names_the_message_time_even_without_a_limit() {
    for (seconds, expected) in [(Some(3600), "3600"), (Some(124), "124"), (None, "none")] {
        let ours = Ours::with_limits(None, |s| s.message = seconds.map(Duration::from_secs));
        let host = ours.address.strip_prefix("http://").unwrap();
        let stream = TcpStream::connect(host).unwrap();
        let (_, reply) = tungstenite::client(format!("ws://{host}/v1/line"), stream).unwrap();
        assert_eq!(
            reply
                .headers()
                .get("nonlinear-message")
                .and_then(|v| v.to_str().ok()),
            Some(expected)
        );
    }
}

#[test]
fn the_upgrade_names_the_largest_piece_for_the_mail_clock() {
    for piece in [Some(4096), None] {
        let ours = Ours::with_limits(None, |s| s.limits.piece = piece);
        let host = ours.address.strip_prefix("http://").unwrap();
        let stream = TcpStream::connect(host).unwrap();
        let (_, reply) = tungstenite::client(format!("ws://{host}/v1/line"), stream).unwrap();
        assert_eq!(
            reply
                .headers()
                .get("nonlinear-piece")
                .and_then(|h| h.to_str().ok())
                .and_then(|n| n.parse().ok()),
            Some(piece.unwrap_or(nonlinear_wire::carry::ANSWER_MOST))
        );
    }
}

#[test]
fn a_finished_three_piece_message_with_a_ping_does_not_end_the_line() {
    let ours = Ours::with_limits(None, |s| {
        s.message = Some(Duration::from_millis(250));
        s.patience = Some(Duration::from_millis(250));
    });
    let (mut line, door) = opened(&ours);
    let bytes = bundle(
        &Say::Looking {
            place: door.place,
            yes: true,
        },
        &[],
    )
    .unwrap();
    let third = bytes.len() / 3;
    line.send(Message::Frame(Frame::message(
        bytes[..third].to_vec(),
        OpCode::Data(Data::Binary),
        false,
    )))
    .unwrap();
    line.send(Message::Ping(vec![9].into())).unwrap();
    assert_eq!(line.read().unwrap(), Message::Pong(vec![9].into()));
    line.send(Message::Frame(Frame::message(
        bytes[third..2 * third].to_vec(),
        OpCode::Data(Data::Continue),
        false,
    )))
    .unwrap();
    line.send(Message::Frame(Frame::message(
        bytes[2 * third..].to_vec(),
        OpCode::Data(Data::Continue),
        true,
    )))
    .unwrap();
    assert_eq!(
        line.read().unwrap(),
        Message::binary(bundle(&News::Looking, &[]).unwrap())
    );
    std::thread::sleep(Duration::from_millis(350));
    line.send(Message::text("here")).unwrap();
    assert_eq!(line.read().unwrap(), Message::text("here"));
}

#[test]
fn many_strangers_holding_half_a_first_message_are_bounded_and_do_not_block_a_door() {
    use tungstenite::protocol::frame::coding::CloseCode;
    let ours = Ours::new();
    let carrier = over_http(&ours.address);
    let before = carrier
        .exchange(&ours.home, &Default::default())
        .unwrap()
        .strangers;
    // Open 160 strangers, each sending half of a 1 MiB first message (80 MiB total if unbounded).
    let half = vec![b' '; 512 * 1024];
    let mut strangers = Vec::new();
    for _ in 0..160 {
        let mut s = connect(&ours);
        let _ = s.send(Message::Frame(Frame::message(
            half.clone(),
            OpCode::Data(Data::Text),
            false,
        )));
        strangers.push(s);
    }
    // An honest phone must still open a line while strangers fill the places.
    let (mut honest, door) = opened(&ours);
    honest
        .send(Message::binary(
            bundle(
                &Say::Looking {
                    place: door.place,
                    yes: true,
                },
                &[],
            )
            .unwrap(),
        ))
        .unwrap();
    assert_eq!(
        honest.read().unwrap(),
        Message::binary(bundle(&News::Looking, &[]).unwrap())
    );
    // Strangers beyond the bound must have been closed cleanly (1008, no reason) and counted.
    let mut refused = 0;
    let mut got_1008 = 0;
    for s in &mut strangers {
        s.get_mut()
            .set_read_timeout(Some(Duration::from_millis(20)))
            .unwrap();
        match s.read() {
            Ok(Message::Close(Some(close)))
                if close.code == CloseCode::Policy && close.reason.is_empty() =>
            {
                refused += 1;
                got_1008 += 1;
            }
            Ok(Message::Close(_)) => panic!("stranger refusal must be 1008 with no reason"),
            Err(
                tungstenite::Error::ConnectionClosed
                | tungstenite::Error::Protocol(
                    tungstenite::error::ProtocolError::ResetWithoutClosingHandshake,
                ),
            ) => refused += 1,
            Err(tungstenite::Error::Io(e))
                if matches!(
                    e.kind(),
                    std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut
                ) => {}
            Err(tungstenite::Error::Io(e)) if e.kind() == std::io::ErrorKind::ConnectionReset => {
                refused += 1;
            }
            other => panic!("unexpected stranger read: {other:?}"),
        }
    }
    assert!(
        refused >= 140,
        "only {refused} of 160 strangers were refused"
    );
    assert!(
        got_1008 >= 140,
        "only {got_1008} of {refused} closed with 1008"
    );
    let after = carrier
        .exchange(&ours.home, &Default::default())
        .unwrap()
        .strangers;
    assert!(
        after.saturating_sub(before) >= refused as u64,
        "strangers count rose by {} for {refused} refusals",
        after.saturating_sub(before)
    );
}

#[test]
fn a_silent_or_half_http_head_does_not_stay_open_forever() {
    use std::io::{Read, Write};
    let ours = Ours::with_limits(None, |s| s.patience = Some(Duration::from_millis(200)));
    let host = ours.address.strip_prefix("http://").unwrap();
    let mut stream = TcpStream::connect(host).unwrap();
    stream
        .set_read_timeout(Some(Duration::from_millis(600)))
        .unwrap();
    stream
        .write_all(b"GET /v1/nothing HTTP/1.1\r\nX-Pad: incomplete")
        .unwrap();
    let mut buf = [0u8; 16];
    let got = stream.read(&mut buf);
    assert!(
        matches!(got, Ok(0))
            || got
                .as_ref()
                .is_err_and(|e| e.kind() == std::io::ErrorKind::ConnectionReset),
        "incomplete HTTP head stayed open: {got:?}"
    );
}

#[test]
fn stranger_byte_cap_evicts_old_strangers_and_spares_an_honest_door() {
    use tungstenite::protocol::frame::coding::CloseCode;
    let ours = Ours::with_limits(None, |s| {
        s.strangers = Some(10);
        s.stranger_bytes = Some(200_000);
    });
    let carrier = over_http(&ours.address);
    let before = carrier
        .exchange(&ours.home, &Default::default())
        .unwrap()
        .strangers;
    let mut held = Vec::new();
    for _ in 0..4 {
        let mut s = connect(&ours);
        s.send(Message::Frame(Frame::message(
            vec![b' '; 49_950],
            OpCode::Data(Data::Text),
            false,
        )))
        .unwrap();
        held.push(s);
    }
    // Wait briefly so all 4 frames have been read and charged (~199.8 KiB).
    std::thread::sleep(Duration::from_millis(40));
    // An honest phone sending its door list pushes past 200_000, evicting the oldest stranger.
    let (mut honest, door) = opened(&ours);
    honest
        .send(Message::binary(
            bundle(
                &Say::Looking {
                    place: door.place,
                    yes: true,
                },
                &[],
            )
            .unwrap(),
        ))
        .unwrap();
    assert_eq!(
        honest.read().unwrap(),
        Message::binary(bundle(&News::Looking, &[]).unwrap())
    );
    // The oldest stranger received Close(1008, "") and was counted in `strangers`.
    let close = held[0].read().unwrap();
    assert!(
        matches!(close, Message::Close(Some(ref c)) if c.code == CloseCode::Policy && c.reason.is_empty()),
        "got {close:?}"
    );
    let after = carrier
        .exchange(&ours.home, &Default::default())
        .unwrap()
        .strangers;
    assert!(after > before);
}

#[test]
fn a_single_stranger_over_the_byte_cap_is_refused_without_evicting_others() {
    use tungstenite::protocol::frame::coding::CloseCode;
    let ours = Ours::with_limits(None, |s| {
        s.strangers = Some(4);
        s.stranger_bytes = Some(100_000);
    });
    let carrier = over_http(&ours.address);
    let before = carrier
        .exchange(&ours.home, &Default::default())
        .unwrap()
        .strangers;
    let door = door(&ours);
    // Honest phone upgrades first and hasn't finished sending its door list yet.
    let mut honest = connect(&ours);
    // Stranger declares a 200_000-byte frame (exceeding the whole 100_000 cap by itself).
    let mut attacker = connect(&ours);
    tungstenite::protocol::frame::FrameHeader {
        opcode: OpCode::Data(Data::Text),
        mask: Some([1, 2, 3, 4]),
        ..Default::default()
    }
    .format(200_000, attacker.get_mut())
    .unwrap();
    let close = attacker.read().unwrap();
    assert!(
        matches!(close, Message::Close(Some(ref c)) if c.code == CloseCode::Policy && c.reason.is_empty()),
        "got {close:?}"
    );
    // The honest phone waiting alongside was NOT evicted.
    honest
        .send(Message::text(serde_json::to_string(&[&door]).unwrap()))
        .unwrap();
    assert_eq!(
        honest.read().unwrap(),
        Message::binary(bundle(&News::Open, &[]).unwrap())
    );
    let after = carrier
        .exchange(&ours.home, &Default::default())
        .unwrap()
        .strangers;
    assert_eq!(after, before + 1);
}

#[test]
fn admitted_lines_do_not_count_as_strangers() {
    let ours = Ours::with_limits(None, |s| {
        s.strangers = Some(2);
        s.stranger_bytes = Some(64 * 1024);
    });
    // Open 5 admitted lines — well above `strangers = 2`.
    let mut lines: Vec<_> = (0..5).map(|_| opened(&ours)).collect();
    // Flood with strangers; none of the 5 admitted lines may be affected.
    let _strangers: Vec<_> = (0..10).map(|_| connect(&ours)).collect();
    for (line, door) in &mut lines {
        line.send(Message::binary(
            bundle(
                &Say::Looking {
                    place: door.place.clone(),
                    yes: true,
                },
                &[],
            )
            .unwrap(),
        ))
        .unwrap();
        assert_eq!(
            line.read().unwrap(),
            Message::binary(bundle(&News::Looking, &[]).unwrap())
        );
    }
}

#[test]
fn a_stalled_404_http_body_is_evicted_when_strangers_fill_the_limit() {
    use std::io::{Read, Write};
    let ours = Ours::with_limits(None, |s| {
        s.strangers = Some(4);
        s.patience = Some(Duration::from_secs(10));
    });
    let host = ours.address.strip_prefix("http://").unwrap();
    let mut stalled = Vec::new();
    for _ in 0..4 {
        let mut s = TcpStream::connect(host).unwrap();
        s.write_all(b"POST /v1/nothing HTTP/1.1\r\nHost: x\r\nContent-Length: 1000000\r\n\r\n")
            .unwrap();
        stalled.push(s);
    }
    std::thread::sleep(Duration::from_millis(50));
    // An honest home call still gets through immediately by evicting the oldest stalled 404.
    let carrier = over_http(&ours.address);
    carrier.about(&ours.home).unwrap();
    stalled[0]
        .set_read_timeout(Some(Duration::from_millis(300)))
        .unwrap();
    let mut got = Vec::new();
    let ended = stalled[0].read_to_end(&mut got);
    assert!(
        ended.is_ok()
            || ended
                .as_ref()
                .is_err_and(|e| e.kind() == std::io::ErrorKind::ConnectionReset),
        "oldest stalled 404 stayed open past eviction: {ended:?}"
    );
}
