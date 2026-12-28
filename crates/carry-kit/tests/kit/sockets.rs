//! Speak WebSocket at the carrier's door, including things our client never sends.
use super::{Ours, over_http};
use nonlinear_server::carry::{Carrier, CarryError};
use nonlinear_wire::carry::{AtDoor, DoorKey, Mark, News, PlaceId, Say, bundle, unbundle};
use std::net::TcpStream;
use std::time::Duration;
use tungstenite::protocol::frame::{
    Frame, FrameHeader,
    coding::{CloseCode, Data, OpCode},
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
fn a_ping_can_come_between_two_pieces_of_the_door_list() {
    let ours = Ours::new();
    let mut socket = connect(&ours);
    let bytes = serde_json::to_vec(&[door(&ours)]).unwrap();
    socket
        .send(Message::Frame(Frame::message(
            vec![bytes[0]],
            OpCode::Data(Data::Text),
            false,
        )))
        .unwrap();
    socket.send(Message::Ping(vec![7].into())).unwrap();
    assert_eq!(socket.read().unwrap(), Message::Pong(vec![7].into()));
    socket
        .send(Message::Frame(Frame::message(
            bytes[1..].to_vec(),
            OpCode::Data(Data::Continue),
            true,
        )))
        .unwrap();
    assert_eq!(
        socket.read().unwrap(),
        Message::binary(bundle(&News::Open, &[]).unwrap())
    );
}

#[test]
fn the_door_stops_at_a_large_header_without_waiting_for_the_body() {
    let ours = Ours::new();
    let mut socket = connect(&ours);
    FrameHeader {
        opcode: OpCode::Data(Data::Text),
        mask: Some([1; 4]),
        ..Default::default()
    }
    .format(1024 * 1024 + 1, socket.get_mut())
    .unwrap();
    ended(&mut socket);
}

#[test]
fn splitting_a_message_does_not_raise_the_limit() {
    let ours = Ours::new();
    let (mut socket, _) = opened(&ours);
    for kind in [Data::Binary, Data::Continue] {
        socket
            .send(Message::Frame(Frame::message(
                vec![0; 530_000],
                OpCode::Data(kind),
                false,
            )))
            .unwrap();
    }
    // Neither fragment is too big. No final fragment is coming.
    ended(&mut socket);
}

#[test]
fn the_door_refuses_unmasked_messages() {
    let ours = Ours::new();
    let mut socket = connect(&ours);
    Frame::message(
        serde_json::to_vec(&[door(&ours)]).unwrap(),
        OpCode::Data(Data::Text),
        true,
    )
    .format(socket.get_mut())
    .unwrap();
    ended(&mut socket);
}

#[test]
fn after_the_door_list_even_a_valid_bundle_must_be_binary() {
    let ours = Ours::new();
    let (mut socket, door) = opened(&ours);
    let bytes = bundle(
        &Say::Looking {
            place: door.place,
            yes: true,
        },
        &[],
    )
    .unwrap();
    socket
        .send(Message::text(String::from_utf8(bytes).unwrap()))
        .unwrap();
    ended(&mut socket);
}

#[test]
fn a_client_can_close_and_the_carrier_answers() {
    let ours = Ours::new();
    let (mut socket, _) = opened(&ours);
    socket.close(None).unwrap();
    assert_eq!(socket.read().unwrap(), Message::Close(None));
}

#[test]
fn the_carrier_closes_a_refused_line_without_a_reason() {
    let ours = Ours::new();
    let mut socket = connect(&ours);
    socket.send(Message::text("[]")).unwrap();
    let Message::Close(Some(close)) = socket.read().unwrap() else {
        panic!()
    };
    assert_eq!(close.code, CloseCode::Policy);
    assert!(close.reason.is_empty());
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
