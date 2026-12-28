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

fn connect(ours: &Ours) -> WebSocket<TcpStream> {
    let host = ours.address.strip_prefix("http://").unwrap();
    let stream = TcpStream::connect(host).unwrap();
    stream
        .set_read_timeout(Some(Duration::from_secs(2)))
        .unwrap();
    let (socket, reply) = tungstenite::client(format!("ws://{host}/v1/line"), stream).unwrap();
    assert_eq!(reply.headers()["nonlinear"], "1");
    assert_eq!(reply.headers()["cache-control"], "no-store");
    socket
}

fn door(ours: &Ours) -> AtDoor {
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

fn opened(ours: &Ours) -> (WebSocket<TcpStream>, AtDoor) {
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

fn ended(socket: &mut WebSocket<TcpStream>) {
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
