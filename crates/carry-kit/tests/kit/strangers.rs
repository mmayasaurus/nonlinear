//! What somebody without a key can hold at our carrier, and that nobody with one ever notices.
use super::sockets::{connect, door, ended, opened, upgraded};
use super::{Ours, over_http};
use nonlinear_carrier::{AppFiles, Settings};
use nonlinear_server::carry::Carrier;
use nonlinear_wire::carry::{AtDoor, News, bundle};
use std::io::{ErrorKind, Read, Write};
use std::net::TcpStream;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};
use tempfile::TempDir;
use tungstenite::protocol::frame::{
    Frame, FrameHeader,
    coding::{CloseCode, Data, OpCode},
};
use tungstenite::{Message, WebSocket};

/// Far more than a busy Mac needs, for what has to happen at some time.
const LONG: Duration = Duration::from_secs(20);
/// More than the system's own buffers take in.
const BIG: usize = 8 * 1024 * 1024;

/// A carrier whose app has a big file.
fn with_big_file(set: impl FnOnce(&mut Settings)) -> Ours {
    let app = TempDir::new().unwrap();
    std::fs::write(app.path().join("index.html"), "x").unwrap();
    std::fs::write(app.path().join("big.js"), vec![b'x'; BIG]).unwrap();
    Ours::with_limits(None, |s| {
        s.app = Some(AppFiles::read(app.path()).unwrap());
        set(s);
    })
}

/// A connection that takes in little by itself, so that a slow reader is one.
fn plain(ours: &Ours) -> TcpStream {
    use socket2::{Domain, Socket, Type};
    let at: std::net::SocketAddr = ours
        .address
        .strip_prefix("http://")
        .unwrap()
        .parse()
        .unwrap();
    let socket = Socket::new(Domain::IPV4, Type::STREAM, None).unwrap();
    socket.set_recv_buffer_size(32 * 1024).unwrap();
    socket.connect(&at.into()).unwrap();
    let stream: TcpStream = socket.into();
    stream.set_read_timeout(Some(LONG)).unwrap();
    stream.set_write_timeout(Some(LONG)).unwrap();
    stream
}

/// Reads one head, and says how long the body after it is.
fn head(stream: &mut TcpStream) -> (String, usize) {
    let mut head = Vec::new();
    while !head.ends_with(b"\r\n\r\n") {
        let mut byte = [0];
        stream.read_exact(&mut byte).unwrap();
        head.extend(byte);
    }
    let head = String::from_utf8(head).unwrap().to_ascii_lowercase();
    let length = head.split("content-length: ").nth(1).map_or(0, |rest| {
        rest.split("\r\n").next().unwrap().parse().unwrap()
    });
    (head, length)
}

/// One whole answer: its first line and its body.
fn answer(stream: &mut TcpStream) -> (String, Vec<u8>) {
    let (head, length) = head(stream);
    let mut body = vec![0; length];
    stream.read_exact(&mut body).unwrap();
    (head.lines().next().unwrap().to_owned(), body)
}

fn ask_about(ours: &Ours, stream: &mut TcpStream) {
    // In one piece, as any client sends it.
    let asks = format!(
        "GET /v1/about HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer {}\r\n\r\n",
        ours.home.as_str()
    );
    stream.write_all(asks.as_bytes()).unwrap();
    assert_eq!(answer(stream).0, "http/1.1 200 ok");
}

/// Waits until the other side has ended it, without reading anything that it sent.
fn ends_unread(stream: &mut TcpStream) -> bool {
    let since = Instant::now();
    while since.elapsed() < LONG {
        if stream.write_all(b"x").is_err() {
            return true;
        }
        std::thread::sleep(Duration::from_millis(20));
    }
    false
}

fn is_over(stream: &mut TcpStream) -> bool {
    match stream.read(&mut [0; 64]) {
        Ok(0) => true,
        Err(e) if e.kind() == ErrorKind::ConnectionReset => true,
        Err(e) if matches!(e.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut) => false,
        other => panic!("nothing was to come: {other:?}"),
    }
}

/// Only says how much text will come.
fn claim(line: &mut WebSocket<TcpStream>, bytes: u64) {
    let head = FrameHeader {
        opcode: OpCode::Data(Data::Text),
        mask: Some([0; 4]),
        ..Default::default()
    };
    head.format(bytes, line.get_mut()).unwrap();
}

/// The first message of a device as it goes over the wire.
fn list(door: &AtDoor) -> Vec<u8> {
    let text = serde_json::to_vec(&[door]).unwrap();
    let mut frame = Vec::new();
    let head = FrameHeader {
        opcode: OpCode::Data(Data::Text),
        mask: Some([0; 4]),
        ..Default::default()
    };
    head.format(text.len() as u64, &mut frame).unwrap();
    frame.extend(text);
    frame
}

fn says_open(line: &mut WebSocket<TcpStream>) {
    line.get_mut().set_read_timeout(Some(LONG)).unwrap();
    assert_eq!(
        line.read().unwrap(),
        Message::binary(bundle(&News::Open, &[]).unwrap())
    );
}

fn is_refused(line: &mut WebSocket<TcpStream>) {
    line.get_mut().set_read_timeout(Some(LONG)).unwrap();
    let said = line.read();
    assert!(
        matches!(&said, Ok(Message::Close(Some(c))) if c.code == CloseCode::Policy && c.reason.is_empty()),
        "{said:?}"
    );
}

/// The carrier has neither said anything nor ended it.
fn still_waits(line: &mut WebSocket<TcpStream>) -> bool {
    waits(line.get_mut())
}

fn waits(stream: &TcpStream) -> bool {
    stream.set_nonblocking(true).unwrap();
    let seen = stream.peek(&mut [0]);
    stream.set_nonblocking(false).unwrap();
    matches!(seen, Err(e) if e.kind() == ErrorKind::WouldBlock)
}

/// Waits until so many of these are refused, and takes them out. They arrive together, so nobody
/// can say which of them go.
fn some_are_refused(lines: &mut Vec<WebSocket<TcpStream>>, many: usize) {
    let since = Instant::now();
    for _ in 0..many {
        let gone = loop {
            if let Some(gone) = lines.iter_mut().position(|line| !still_waits(line)) {
                break gone;
            }
            assert!(since.elapsed() < LONG, "too many of them stayed");
            std::thread::sleep(Duration::from_millis(5));
        };
        is_refused(&mut lines.remove(gone));
    }
}

const ASK_BIG: &[u8] = b"GET /big.js HTTP/1.1\r\nHost: x\r\n\r\n";

#[test]
fn a_file_that_nobody_reads_ends_after_a_while() {
    let ours = with_big_file(|s| s.answer = Some(Duration::from_millis(300)));
    for keyed_before in [false, true] {
        let mut stream = plain(&ours);
        if keyed_before {
            ask_about(&ours, &mut stream);
        }
        stream.write_all(ASK_BIG).unwrap();
        // With a byte more, hyper stops reading, so only the write can notice.
        stream.write_all(b"X").unwrap();
        assert!(ends_unread(&mut stream), "keyed before: {keyed_before}");
    }
}

#[test]
fn a_file_that_nobody_reads_gives_way_to_others() {
    let ours = with_big_file(|s| {
        s.answer = None;
        s.patience = None;
        s.strangers = Some(3);
    });
    let mut unread = plain(&ours);
    unread.write_all(ASK_BIG).unwrap();
    unread.write_all(b"X").unwrap();
    let (first, _) = head(&mut unread);
    assert!(first.starts_with("http/1.1 200 ok"));
    // Reading the head let a little more go out, so the first of these may be older than that.
    let _others: Vec<_> = (0..10).map(|_| connect(&ours)).collect();
    assert!(ends_unread(&mut unread));
}

#[test]
fn a_slow_phone_gets_the_whole_file_and_can_ask_again() {
    let patience = Duration::from_millis(700);
    let ours = with_big_file(|s| {
        s.patience = Some(patience);
        s.answer = Some(LONG);
    });
    let mut phone = plain(&ours);
    phone.write_all(ASK_BIG).unwrap();
    let (first, length) = head(&mut phone);
    assert!(first.starts_with("http/1.1 200 ok"));
    assert_eq!(length, BIG);
    // A little at a time, for far longer than the next request may take.
    let since = Instant::now();
    let mut got = 0;
    let mut some = vec![0; 16 * 1024];
    while since.elapsed() < patience * 4 {
        got += phone.read(&mut some).unwrap();
        std::thread::sleep(Duration::from_millis(20));
    }
    assert!(got < BIG / 2, "it wasn't slow");
    let mut rest = vec![0; BIG - got];
    phone.read_exact(&mut rest).unwrap();
    phone
        .write_all(b"GET / HTTP/1.1\r\nHost: x\r\n\r\n")
        .unwrap();
    assert_eq!(answer(&mut phone), ("http/1.1 200 ok".into(), b"x".into()));
    // And from here on the time for the next one runs.
    assert!(is_over(&mut phone));
}

#[test]
fn requests_that_came_early_are_answered_in_turn() {
    let ours = with_big_file(|_| ());
    let mut stream = plain(&ours);
    let mut all = ASK_BIG.to_vec();
    all.extend(b"GET / HTTP/1.1\r\nHost: x\r\n\r\nGET / HTTP/1.1\n\n");
    stream.write_all(&all).unwrap();
    assert_eq!(answer(&mut stream).1.len(), BIG);
    assert_eq!(answer(&mut stream).1, b"x");
    // That one had bare line ends and no host.
    assert_eq!(answer(&mut stream).1, b"x");
}

#[test]
fn blank_lines_before_a_request_count_like_its_head() {
    let ours = Ours::with_limits(None, |s| s.patience = Some(Duration::from_millis(500)));
    // Two of them do no harm.
    let mut fine = plain(&ours);
    fine.write_all(b"\r\n\r\n").unwrap();
    ask_about(&ours, &mut fine);
    // The time runs.
    let mut half = plain(&ours);
    half.write_all(b"\r\n\r\n").unwrap();
    half.write_all(b"GET / HTTP/1.1\r\nX-Pad: ").unwrap();
    assert!(is_over(&mut half));

    let ours = Ours::with_limits(None, |s| s.patience = None);
    // So does the size.
    let mut large = plain(&ours);
    large.write_all(b"\r\n\r\n").unwrap();
    let _ = write!(large, "GET / HTTP/1.1\r\nX-Pad: {}", "a".repeat(17 * 1024));
    assert!(is_over(&mut large));
    // Nobody needs many.
    for blank in ["\r\n", "\n"] {
        let mut many = plain(&ours);
        many.write_all(blank.repeat(20).as_bytes()).unwrap();
        assert!(is_over(&mut many));
    }
}

#[test]
fn blank_lines_before_a_request_do_not_hide_its_bytes() {
    let ours = Ours::with_limits(None, |s| {
        s.patience = None;
        s.stranger_bytes = Some(16 * 1024);
    });
    let half = |stream: &mut TcpStream| {
        stream.write_all(b"\r\n\r\n").unwrap();
        write!(stream, "GET / HTTP/1.1\r\nX-Pad: {}", "a".repeat(10_000)).unwrap();
    };
    let (mut first, mut second) = (plain(&ours), plain(&ours));
    half(&mut first);
    half(&mut second);
    // Both together are too much, so one of them has to go, whichever came first.
    let since = Instant::now();
    for stream in [&first, &second] {
        stream.set_nonblocking(true).unwrap();
    }
    let gone = |stream: &TcpStream| !matches!(stream.peek(&mut [0]), Err(e) if e.kind() == ErrorKind::WouldBlock);
    while !gone(&first) && !gone(&second) {
        assert!(since.elapsed() < LONG, "both stayed");
        std::thread::sleep(Duration::from_millis(10));
    }
}

#[test]
fn a_connection_that_is_used_again_belongs_to_whoever_uses_it() {
    let ours = with_big_file(|s| {
        s.patience = None;
        s.strangers = Some(2);
        s.stranger_bytes = Some(100_000);
    });
    // A stranger's line after a good call is a stranger's.
    let mut again = plain(&ours);
    ask_about(&ours, &mut again);
    let mut stranger = upgraded(&ours, again);
    claim(&mut stranger, 900_000);
    is_refused(&mut stranger);

    // A good line after a good call takes nobody's place.
    let doors: Vec<_> = (0..4).map(|_| list(&door(&ours))).collect();
    let mut waiting = connect(&ours);
    let mut lines = Vec::new();
    for list in &doors {
        let mut again = plain(&ours);
        ask_about(&ours, &mut again);
        let mut line = upgraded(&ours, again);
        line.get_mut().write_all(list).unwrap();
        says_open(&mut line);
        lines.push(line);
    }
    assert!(still_waits(&mut waiting), "the good lines took its place");
    for line in &mut lines {
        line.send(Message::text("here")).unwrap();
        assert_eq!(line.read().unwrap(), Message::text("here"));
    }
}

#[test]
fn a_connection_with_a_good_key_may_be_quiet_between_two_calls() {
    let ours = Ours::with_limits(None, |s| {
        s.patience = Some(Duration::from_millis(100));
        s.strangers = Some(1);
    });
    let mut stream = plain(&ours);
    ask_about(&ours, &mut stream);
    // Strangers come and go meanwhile.
    for _ in 0..5 {
        assert!(is_over(&mut plain(&ours)));
    }
    ask_about(&ours, &mut stream);
}

#[test]
fn claims_go_before_a_phone_whose_list_is_on_its_way() {
    let ours = Ours::with_limits(None, |s| s.patience = None);
    let door = door(&ours);
    let list = list(&door);
    let mut phone = connect(&ours);
    phone.get_mut().write_all(&list[..60]).unwrap();
    // Together they claim more than strangers may hold.
    let mut claims: Vec<_> = (0..5).map(|_| connect(&ours)).collect();
    for line in &mut claims {
        claim(line, 1024 * 1024 - 100);
    }
    some_are_refused(&mut claims, 1);
    phone.get_mut().write_all(&list[60..]).unwrap();
    says_open(&mut phone);
}

#[test]
fn whoever_has_asked_for_a_line_stays_before_those_who_say_nothing() {
    let ours = Ours::with_limits(None, |s| {
        s.patience = None;
        s.strangers = Some(4);
    });
    let list = list(&door(&ours));
    let mut phone = connect(&ours);
    let mut silent: Vec<_> = (0..20).map(|_| plain(&ours)).collect();
    // The last but four is gone, so all of them have been let in.
    assert!(is_over(&mut silent[15]));
    phone.get_mut().write_all(&list).unwrap();
    says_open(&mut phone);
}

#[test]
fn whoever_has_sent_more_than_half_of_the_list_stays() {
    let ours = Ours::with_limits(None, |s| {
        s.patience = None;
        s.strangers = Some(4);
    });
    let list = list(&door(&ours));
    let mut phone = connect(&ours);
    phone
        .get_mut()
        .write_all(&list[..list.len() * 2 / 3])
        .unwrap();
    // These have sent some of theirs too, later, but not half.
    let mut others = Vec::new();
    for _ in 0..12 {
        let mut other = connect(&ours);
        other.get_mut().write_all(&list[..list.len() / 3]).unwrap();
        others.push(other);
    }
    is_refused(&mut others[0]);
    phone
        .get_mut()
        .write_all(&list[list.len() * 2 / 3..])
        .unwrap();
    says_open(&mut phone);
}

/// Neither whoever is refused, nor a good key that has nothing coming: only a piece of mail is
/// worth the long wait for a slow phone.
#[test]
fn a_line_full_of_pongs_does_not_stay() {
    for (lines, good) in [(None, false), (Some(0), true), (None, true)] {
        let ours = Ours::with_limits(None, |s| {
            s.patience = Some(Duration::from_secs(3));
            s.slow = None;
            s.limits.lines = lines;
        });
        let list = good.then(|| door(&ours));
        let list = serde_json::to_string(&Vec::from_iter(&list)).unwrap();
        let mut line = upgraded(&ours, plain(&ours));
        let bytes = |mut frame: Frame| {
            let mut bytes = Vec::new();
            frame.header_mut().mask = Some([0; 4]);
            frame.format(&mut bytes).unwrap();
            bytes
        };
        let ping = bytes(Frame::ping(vec![b'p'; 125]));
        let list = bytes(Frame::message(list, OpCode::Data(Data::Text), true));
        let stream = line.get_mut();
        stream
            .write_all(&ping.repeat(2_000_000 / ping.len()))
            .unwrap();
        stream.write_all(&list).unwrap();
        // It goes on saying that it is there, and never reads.
        let since = Instant::now();
        while stream.write_all(&ping).is_ok() {
            assert!(since.elapsed() < LONG, "lines: {lines:?}, good key: {good}");
            std::thread::sleep(Duration::from_millis(20));
        }
    }
}

#[test]
fn a_good_key_is_never_stopped_by_what_bounds_strangers() {
    let ours = Ours::with_limits(None, |s| {
        s.patience = Some(Duration::from_secs(2));
        s.strangers = Some(1);
        s.stranger_bytes = Some(16 * 1024);
    });
    // With one place, the first call has to come before the others do.
    let mut mac = plain(&ours);
    ask_about(&ours, &mut mac);
    let stop = AtomicBool::new(false);
    std::thread::scope(|scope| {
        scope.spawn(|| {
            // At most 1,500, one after the other, or the system runs out of ports.
            for _ in 0..1500 {
                if stop.load(Ordering::Relaxed) {
                    break;
                }
                let _ = plain(&ours).write_all(b"GET /v1/line HTTP/1.1\r\nX-Pad: ");
                std::thread::sleep(Duration::from_millis(2));
            }
        });
        let done = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            let info = bundle(&serde_json::json!({}), &[]).unwrap();
            // Longer than any stranger may hold, and cut off for being no bundle.
            let long = vec![b' '; 300_000];
            for n in 0..150 {
                ask_about(&ours, &mut mac);
                let (body, wait, status) = if n % 5 == 0 {
                    (
                        &long,
                        "Expect: 100-continue\r\n",
                        "http/1.1 400 bad request",
                    )
                } else {
                    (&info, "", "http/1.1 200 ok")
                };
                let asks = format!(
                    "POST /v1/exchange HTTP/1.1\r\nHost: x\r\n{wait}Content-Length: {}\r\n\
                     Authorization: Bearer {}\r\n\r\n",
                    body.len(),
                    ours.home.as_str()
                );
                mac.write_all(asks.as_bytes()).unwrap();
                if !wait.is_empty() {
                    assert!(head(&mut mac).0.starts_with("http/1.1 100"));
                }
                mac.write_all(body).unwrap();
                assert_eq!(answer(&mut mac).0, status);
            }
        }));
        stop.store(true, Ordering::Relaxed);
        done.unwrap();
    });
}

/// Devices and strangers at once, with room for two. A device may have to come again. Once it
/// has heard "open", nobody sends it away.
#[test]
fn every_device_that_heard_open_stays_while_strangers_come_and_go() {
    let ours = Ours::with_limits(None, |s| {
        s.strangers = Some(2);
        s.limits.door_lines = None;
    });
    let door = door(&ours);
    let list = list(&door);
    let stop = AtomicBool::new(false);
    let lines = std::thread::scope(|scope| {
        for _ in 0..2 {
            scope.spawn(|| {
                for _ in 0..750 {
                    if stop.load(Ordering::Relaxed) {
                        break;
                    }
                    let mut stranger = plain(&ours);
                    let _ = stranger.write_all(b"GET /");
                    std::thread::sleep(Duration::from_millis(4));
                }
            });
        }
        let devices: Vec<_> = (0..5)
            .map(|_| {
                scope.spawn(|| {
                    let mut lines = Vec::new();
                    let since = Instant::now();
                    while lines.len() < 21 {
                        assert!(since.elapsed() < 3 * LONG, "only {} got in", lines.len());
                        let host = ours.address.strip_prefix("http://").unwrap();
                        let stream = TcpStream::connect(host).unwrap();
                        stream.set_read_timeout(Some(LONG)).unwrap();
                        let Ok((mut line, _)) =
                            tungstenite::client(format!("ws://{host}/v1/line"), stream)
                        else {
                            continue;
                        };
                        if line.get_mut().write_all(&list).is_ok()
                            && matches!(line.read(), Ok(Message::Binary(_)))
                        {
                            lines.push(line);
                        }
                    }
                    lines
                })
            })
            .collect();
        let lines: Vec<_> = devices.into_iter().map(|d| d.join()).collect();
        stop.store(true, Ordering::Relaxed);
        lines
    });
    let mut lines: Vec<_> = lines.into_iter().flat_map(|l| l.unwrap()).collect();
    assert_eq!(lines.len(), 105);
    for line in &mut lines {
        line.send(Message::text("here")).unwrap();
        assert_eq!(line.read().unwrap(), Message::text("here"));
    }
}

#[test]
fn too_few_bytes_for_one_request_are_refused_at_the_start() {
    let folder = TempDir::new().unwrap();
    let home = nonlinear_wire::carry::DoorKey::random().unwrap();
    std::fs::write(folder.path().join("homes"), String::from(home.hash())).unwrap();
    for few in ["1", "16383"] {
        let mut child = std::process::Command::new(env!("CARGO_BIN_EXE_kit-carrier"))
            .env_clear()
            .env("CARRIER_HOMES", folder.path().join("homes"))
            .env("CARRIER_STRANGER_BYTES", few)
            .stderr(std::process::Stdio::piped())
            .spawn()
            .unwrap();
        let mut said = String::new();
        let mut lines = std::io::BufReader::new(child.stderr.take().unwrap());
        std::io::BufRead::read_line(&mut lines, &mut said).unwrap();
        // If it did start, it would never end by itself.
        let _ = child.kill();
        assert!(!child.wait().unwrap().success());
        assert!(said.contains("at least 16384"), "{few}: {said}");
    }
    // The smallest value that is let through is enough for somebody with a key.
    let ours = Ours::with_limits(None, |s| s.stranger_bytes = Some(16 * 1024));
    over_http(&ours.address).about(&ours.home).unwrap();
    let (mut line, _) = opened(&ours);
    line.close(None).unwrap();
    ended(&mut line);
}

#[test]
fn pieces_without_an_end_go_before_a_phone_that_has_said_little() {
    let ours = Ours::with_limits(None, |s| s.patience = None);
    let list = list(&door(&ours));
    let mut phone = connect(&ours);
    phone.get_mut().write_all(&list[..40]).unwrap();
    let half = Message::Frame(Frame::message(
        vec![b' '; 512 * 1024],
        OpCode::Data(Data::Text),
        false,
    ));
    let mut others: Vec<_> = (0..12)
        .map(|_| {
            let mut other = connect(&ours);
            let _ = other.send(half.clone());
            other
        })
        .collect();
    is_refused(&mut others[0]);
    phone.get_mut().write_all(&list[40..]).unwrap();
    says_open(&mut phone);
}

/// The body of a request is part of it, also if nobody needs it. What comes after it is the next.
#[test]
fn a_body_that_nobody_needs_does_not_stop_the_next_request() {
    let ours = Ours::new();
    let chunked = "Transfer-Encoding: chunked\r\n";
    let bodies = [
        (chunked, vec!["0\r\n\r\n"]),
        ("Content-Length: 5\r\n", vec!["a\r\n\r\n"]),
        (
            chunked,
            vec!["2\r\na\n\r", "\n3\r\n\n\r\n\r\n0\r\n", "\r\n"],
        ),
        ("Content-Length: 6\r\n", vec!["a", "\r\n\r", "\nb"]),
    ];
    let door = door(&ours);
    let after = format!("/v1/place/{}/after/0/0", door.place.as_str());
    let requests = [
        ("/", None),
        ("/v1/about", Some(ours.home.as_str())),
        (after.as_str(), Some(door.key.as_str())),
    ];
    for (path, key) in requests {
        for (kind, body) in &bodies {
            for used in [false, true] {
                let mut stream = plain(&ours);
                stream.set_nodelay(true).unwrap();
                if used {
                    ask_about(&ours, &mut stream);
                }
                let key = key.map_or(String::new(), |k| format!("Authorization: Bearer {k}\r\n"));
                let head = format!("GET {path} HTTP/1.1\r\nHost: x\r\n{key}{kind}\r\n");
                stream.write_all((head + body[0]).as_bytes()).unwrap();
                for piece in &body[1..] {
                    std::thread::sleep(Duration::from_millis(30));
                    stream.write_all(piece.as_bytes()).unwrap();
                }
                assert_eq!(answer(&mut stream).0, "http/1.1 200 ok", "{path} {body:?}");
                ask_about(&ours, &mut stream);
                ask_about(&ours, &mut stream);
            }
        }
    }
}

#[test]
fn a_file_asked_for_with_a_body_comes_whole() {
    let ours = with_big_file(|_| ());
    for (kind, body) in [
        ("Content-Length: 2", "ab"),
        ("Transfer-Encoding: chunked", "0\r\n\r\n"),
    ] {
        let mut stream = plain(&ours);
        write!(
            stream,
            "GET /big.js HTTP/1.1\r\nHost: x\r\n{kind}\r\n\r\n{body}"
        )
        .unwrap();
        // Slowly enough that the carrier has to wait with the rest.
        std::thread::sleep(Duration::from_millis(200));
        assert_eq!(answer(&mut stream).1.len(), BIG);
        ask_about(&ours, &mut stream);
    }
}

#[test]
fn a_body_that_never_ends_ends_the_connection() {
    let ours = Ours::with_limits(None, |s| s.patience = Some(Duration::from_millis(300)));
    for used in [false, true] {
        let mut stream = plain(&ours);
        if used {
            ask_about(&ours, &mut stream);
        }
        stream
            .write_all(b"GET / HTTP/1.1\r\nHost: x\r\nContent-Length: 9\r\n\r\na")
            .unwrap();
        let (first, length) = head(&mut stream);
        assert!(first.contains("connection: close"), "{first}");
        stream.read_exact(&mut vec![0; length]).unwrap();
        assert!(is_over(&mut stream));
    }
}

#[test]
fn an_upgrade_that_brings_a_body_is_refused() {
    let ours = Ours::new();
    for used in [false, true] {
        for (kind, body) in [
            ("Transfer-Encoding: chunked", "0\r\n\r\n"),
            ("Content-Length: 2", "ab"),
        ] {
            let mut stream = plain(&ours);
            if used {
                ask_about(&ours, &mut stream);
            }
            write!(
                stream,
                "GET /v1/line HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\
                 Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: AAAAAAAAAAAAAAAAAAAAAA==\r\n\
                 {kind}\r\n\r\n{body}"
            )
            .unwrap();
            assert!(head(&mut stream).0.starts_with("http/1.1 404"), "{kind}");
            assert!(is_over(&mut stream));
        }
    }
}

/// Two bytes of three are more than half.
fn looks_far(ours: &Ours) -> WebSocket<TcpStream> {
    let mut line = connect(ours);
    claim(&mut line, 3);
    line.get_mut().write_all(b"ab").unwrap();
    line
}

#[test]
fn many_that_only_look_far_do_not_keep_a_phone_out() {
    let ours = Ours::with_limits(None, |s| {
        s.patience = None;
        s.strangers = Some(10);
    });
    let list = list(&door(&ours));
    let mut others: Vec<_> = (0..12).map(|_| looks_far(&ours)).collect();
    some_are_refused(&mut others, 2);
    let mut phone = connect(&ours);
    // The phone waits a moment before it sends its list, and more of them come.
    for _ in 0..5 {
        others.push(looks_far(&ours));
    }
    some_are_refused(&mut others, 6);
    phone.get_mut().write_all(&list).unwrap();
    says_open(&mut phone);
}

#[test]
fn many_that_only_look_far_do_not_cut_off_half_a_head() {
    let ours = Ours::with_limits(None, |s| {
        s.patience = None;
        s.strangers = Some(10);
    });
    let mut others: Vec<_> = (0..12).map(|_| looks_far(&ours)).collect();
    some_are_refused(&mut others, 2);
    // One that is new, and one that has shown its key before.
    let (mut new, mut used) = (plain(&ours), plain(&ours));
    ask_about(&ours, &mut used);
    let head = format!(
        "GET /v1/about HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer {}\r\n\r\n",
        ours.home.as_str()
    );
    for stream in [&mut new, &mut used] {
        stream.write_all(&head.as_bytes()[..30]).unwrap();
    }
    for _ in 0..5 {
        others.push(looks_far(&ours));
    }
    some_are_refused(&mut others, 6);
    for stream in [&mut new, &mut used] {
        stream.write_all(&head.as_bytes()[30..]).unwrap();
        assert_eq!(answer(stream).0, "http/1.1 200 ok");
    }
}

#[test]
fn half_a_head_after_a_good_key_only_has_its_clock() {
    let patience = Duration::from_millis(1500);
    let ours = Ours::with_limits(None, |s| {
        s.patience = Some(patience);
        s.strangers = Some(1);
    });
    let head = format!(
        "GET /v1/about HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer {}\r\n\r\n",
        ours.home.as_str()
    );
    let mut used = plain(&ours);
    ask_about(&ours, &mut used);
    // A stranger's request in between, as behind a proxy, changes nothing.
    used.write_all(b"GET / HTTP/1.1\r\nHost: x\r\n\r\n")
        .unwrap();
    assert_eq!(answer(&mut used).0, "http/1.1 200 ok");
    used.write_all(&head.as_bytes()[..30]).unwrap();
    // There is one place. Each of these takes it from the one before.
    let mut others: Vec<_> = (0..4).map(|_| connect(&ours)).collect();
    is_refused(&mut others[2]);
    used.write_all(&head.as_bytes()[30..]).unwrap();
    assert_eq!(answer(&mut used).0, "http/1.1 200 ok");
    // The clock does run.
    used.write_all(&head.as_bytes()[..30]).unwrap();
    assert!(is_over(&mut used));
}

#[test]
fn whoever_has_begun_a_head_stays_before_those_who_say_nothing() {
    let ours = Ours::with_limits(None, |s| {
        s.patience = None;
        s.strangers = Some(6);
    });
    // On a busy computer the others can be there before the carrier has read that a head has begun,
    // and then it can't know. So it only has to be so once.
    for _ in 0..10 {
        let mut begun = plain(&ours);
        begun.write_all(b"GET / HTTP/1.1\r\n").unwrap();
        let silent: Vec<_> = (0..20).map(|_| plain(&ours)).collect();
        let since = Instant::now();
        while silent
            .iter()
            .chain([&begun])
            .filter(|one| waits(one))
            .count()
            > 6
        {
            assert!(since.elapsed() < LONG, "too many of them stayed");
            std::thread::sleep(Duration::from_millis(5));
        }
        if waits(&begun) {
            begun.write_all(b"Host: x\r\n\r\n").unwrap();
            assert_eq!(answer(&mut begun).0, "http/1.1 200 ok");
            return;
        }
    }
    panic!("each time it went before those who say nothing");
}

/// The system takes hundreds of kilobytes at a time. A phone with 1 KB a second is silent for
/// minutes in between, although it never stops reading.
#[test]
fn a_slow_reader_has_ten_minutes_for_each_step_and_the_page_says_so() {
    let Settings { answer, slow, .. } = Settings::new(vec![]);
    assert_eq!([answer, slow], [Some(Duration::from_secs(600)); 2]);
    let page = concat!(env!("CARGO_MANIFEST_DIR"), "/../../docs/carrier.md");
    let page = std::fs::read_to_string(page).unwrap();
    assert!(page.contains("\n| `CARRIER_ANSWER` | 600 |"));
    assert!(page.contains("\n| `CARRIER_SLOW` | 600 |"));
}

/// With a body, hyper may already hold what comes after it. Then it reads no more, and only the
/// write that is stuck can notice that the place was taken away.
#[test]
fn an_unread_file_gives_way_also_if_more_came_with_its_body() {
    let ours = with_big_file(|s| {
        s.answer = None;
        s.patience = None;
        s.strangers = Some(3);
    });
    let mut unread = plain(&ours);
    unread
        .write_all(
            b"GET /big.js HTTP/1.1\r\nHost: x\r\nContent-Length: 1\r\n\r\naGET / HTTP/1.1\r\n",
        )
        .unwrap();
    assert!(head(&mut unread).0.starts_with("http/1.1 200 ok"));
    // Reading the head let a little more go out, so the first of these may be older than that.
    let _others: Vec<_> = (0..10).map(|_| connect(&ours)).collect();
    assert!(ends_unread(&mut unread));
}
