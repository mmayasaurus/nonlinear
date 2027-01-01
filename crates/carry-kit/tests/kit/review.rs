//! Regressions found with clients on independent connections.
use super::{Ours, over_http};
use nonlinear_server::carry::{Carrier, CarryError, Line, OverHttp};
use nonlinear_wire::carry::*;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::time::{Duration, Instant};
fn frame(place: &PlaceId, way: Way, series: i64, n: u64, size: usize) -> Frame {
    let head = Head {
        v: 1,
        mailbox: place.as_str().into(),
        way,
        series,
        n,
        piece: (1, 1),
        fresh: false,
    };
    Frame::new(&head, &vec![7; size]).unwrap()
}
fn place(c: &OverHttp, home: &DoorKey, kind: PlaceKind, may: May) -> AtDoor {
    let (place, key) = (PlaceId::random().unwrap(), DoorKey::random().unwrap());
    let now = PlaceNow {
        kind,
        doors: vec![DoorHash {
            hash: key.hash(),
            may,
            most: None,
            first: None,
            person: None,
        }],
        until: None,
        app_at: None,
    };
    c.place(home, &place, &now).unwrap();
    AtDoor {
        place,
        key,
        after: Mark::default(),
        looking: false,
    }
}

const HELLO: &str = "HTTP/1.1 101 Switching Protocols\r\nupgrade: websocket\r\nconnection: upgrade\r\nnonlinear: 1\r\n";
fn lying(what: impl FnOnce(TcpStream) + Send + 'static) -> OverHttp {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let at = format!("http://{}", listener.local_addr().unwrap());
    std::thread::spawn(move || what(listener.accept().unwrap().0));
    OverHttp::new(&at, Some(Duration::from_secs(1))).unwrap()
}
fn asked(s: &mut TcpStream) -> String {
    let mut all = Vec::new();
    let mut one = [0];
    while !all.ends_with(b"\r\n\r\n") {
        s.read_exact(&mut one).unwrap();
        all.push(one[0]);
    }
    String::from_utf8(all).unwrap()
}
fn hello(s: &mut TcpStream) -> String {
    let asked = asked(s);
    let key = asked
        .lines()
        .find_map(|l| {
            l.to_lowercase()
                .starts_with("sec-websocket-key:")
                .then(|| l[18..].trim().to_owned())
        })
        .unwrap();
    let accept = tungstenite::handshake::derive_accept_key(key.as_bytes());
    format!("{HELLO}sec-websocket-accept: {accept}\r\n\r\n")
}
fn message(op: u8, len: u64) -> Vec<u8> {
    let mut all = vec![0x80 | op, 127];
    all.extend(len.to_be_bytes());
    all
}
fn say(s: &mut TcpStream, news: &News) {
    let bytes = bundle(news, &[]).unwrap();
    s.write_all(&message(2, bytes.len() as u64)).unwrap();
    s.write_all(&bytes).unwrap();
}

fn next(line: &mut dyn Line) -> (News, Vec<Frame>) {
    line.receive(Duration::from_secs(2)).unwrap().unwrap()
}

#[test]
fn the_ninth_line_replaces_the_oldest() {
    let ours = Ours::with_limits(None, |s| s.limits.lines = Some(8));
    let c = over_http(&ours.address);
    let door = place(&c, &ours.home, PlaceKind::Box, May::Take);
    let mut lines: Vec<_> = (0..9)
        .map(|_| c.line(std::slice::from_ref(&door), None).unwrap())
        .collect();
    assert_eq!(
        lines[0].receive(Duration::from_secs(1)),
        Err(CarryError::NotThere)
    );
    assert_eq!(lines[1].receive(Duration::from_millis(10)), Ok(None));
}

#[test]
fn late_box_steps_are_delivered_once() {
    let ours = Ours::new();
    let c = over_http(&ours.address);
    let door = place(&c, &ours.home, PlaceKind::Box, May::Take);
    let mut line = c.line(std::slice::from_ref(&door), None).unwrap();
    for n in [2, 1, 3] {
        let f = frame(&door.place, Way::ToPhone, 1, n, 10);
        c.exchange(
            &ours.home,
            &Up {
                frames: vec![f.clone(), f.clone()],
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(next(&mut *line), (News::Step, vec![f]));
    }
}

#[test]
fn a_second_device_can_obey_its_own_pace() {
    let ours = Ours::new();
    let c = over_http(&ours.address);
    for ms in [1000, 4000, 16_000] {
        let live = LiveLimits {
            look_ms: Some(ms),
            ..Default::default()
        };
        c.exchange(
            &ours.home,
            &Up {
                live: Some(live),
                ..Default::default()
            },
        )
        .unwrap();
        let door = place(&c, &ours.home, PlaceKind::Room, May::Take);
        let mut a = c.line(std::slice::from_ref(&door), None).unwrap();
        let mut b = c.line(std::slice::from_ref(&door), None).unwrap();
        let look = frame(&door.place, Way::ToAll, 1, 1, 10);
        let start = Instant::now();
        a.send(&Say::Look, Some(&look)).unwrap();
        assert!(matches!(next(&mut *a).0, News::Pace { accepted: true, .. }));
        next(&mut *b);
        b.send(&Say::Look, Some(&look)).unwrap();
        let got = next(&mut *b).0;
        if matches!(got, News::Pace { accepted: true, .. })
            && start.elapsed() >= Duration::from_millis(ms)
        {
            continue;
        }
        assert!(
            matches!(
                got,
                News::Pace {
                    accepted: false,
                    ..
                }
            ),
            "{got:?}"
        );
        return;
    }
    panic!("The second look never came in time to try this.");
}

#[test]
fn the_end_of_a_live_day_leaves_the_box_open() {
    let ours = Ours::new();
    let c = over_http(&ours.address);
    let room = place(&c, &ours.home, PlaceKind::Room, May::Both);
    let inbox = place(&c, &ours.home, PlaceKind::Box, May::Both);
    c.exchange(
        &ours.home,
        &Up {
            live: Some(LiveLimits {
                person_day: Some(1),
                ..Default::default()
            }),
            ..Default::default()
        },
    )
    .unwrap();
    let f = frame(&room.place, Way::ToAll, 1, 1, 10);
    let mut first = c.line(std::slice::from_ref(&room), None).unwrap();
    first.send(&Say::Live, Some(&f)).unwrap();
    next(&mut *first);
    let mut line = c.line(&[room.clone(), inbox.clone()], None).unwrap();
    line.send(&Say::Live, Some(&f)).unwrap();
    let wait = serde_json::to_value(next(&mut *line).0).unwrap();
    assert_eq!(wait["wait"]["place"], room.place.as_str());
    line.send(&Say::Mail, Some(&frame(&inbox.place, Way::ToMac, 0, 1, 30)))
        .unwrap();
    assert_eq!(next(&mut *line).0, News::Posted(Taken::New));
}

#[test]
fn live_pieces_have_a_smaller_limit() {
    let ours = Ours::new();
    let c = over_http(&ours.address);
    let door = place(&c, &ours.home, PlaceKind::Room, May::Both);
    let mut line = c.line(std::slice::from_ref(&door), None).unwrap();
    line.send(
        &Say::Live,
        Some(&frame(&door.place, Way::ToAll, 1, 1, 65536)),
    )
    .unwrap();
    let reply = serde_json::to_value(next(&mut *line).0).unwrap();
    assert_eq!(reply["too_big"]["most"], 65536);
    line.send(&Say::Live, Some(&frame(&door.place, Way::ToAll, 1, 2, 50)))
        .unwrap();
    assert!(matches!(
        next(&mut *line).0,
        News::Pace { accepted: true, .. }
    ));
}

#[test]
fn refused_lines_are_counted() {
    let ours = Ours::new();
    let c = over_http(&ours.address);
    let before = c.exchange(&ours.home, &Up::default()).unwrap().strangers;
    assert_eq!(c.line(&[], None).map(drop), Err(CarryError::NotOurs));
    assert_eq!(
        c.exchange(&ours.home, &Up::default()).unwrap().strangers,
        before + 1
    );
}

#[test]
fn six_letters_beside_sixteen_steps() {
    let ours = Ours::new();
    let c = OverHttp::new(&ours.address, Some(Duration::from_secs(3))).unwrap();
    let door = place(&c, &ours.home, PlaceKind::Box, May::Both);
    let make = |way, n| frame(&door.place, way, 1, n, 600 * 1024 - 400);
    for i in 0..4 {
        c.exchange(
            &ours.home,
            &Up {
                frames: (1..=4).map(|n| make(Way::ToPhone, 4 * i + n)).collect(),
                ..Default::default()
            },
        )
        .unwrap();
    }
    let mut line = c.line(std::slice::from_ref(&door), None).unwrap();
    std::thread::sleep(Duration::from_millis(500));
    let start = Instant::now();
    for i in 1..=6 {
        line.send(&Say::Mail, Some(&make(Way::ToMac, i))).unwrap();
    }
    let (mut steps, mut posted) = (0, 0);
    for _ in 0..22 {
        match next(&mut *line).0 {
            News::Step => steps += 1,
            News::Posted(Taken::New) => posted += 1,
            _ => panic!(),
        }
    }
    assert_eq!((steps, posted), (16, 6));
    eprintln!("16 steps and 6 receipts in {:?}", start.elapsed());
}

#[test]
fn the_same_status_at_both_doors() {
    let mut failures = vec![];
    for answer in [
        "404 Not Found\r\nnonlinear: 1",
        "404 Not Found",
        "503 Service Unavailable",
        "502 Bad Gateway",
        "429 Too Many Requests",
        "301 Moved Permanently",
        "200 OK",
        "503 Service Unavailable\r\nnonlinear: 2",
    ] {
        let server = || {
            lying(move |mut s| {
                asked(&mut s);
                s.write_all(format!("HTTP/1.1 {answer}\r\ncontent-length: 0\r\n\r\n").as_bytes())
                    .unwrap();
            })
        };
        let got = server().line(&[], None).map(drop);
        let want = server().about(&DoorKey::random().unwrap()).map(drop);
        if got != want {
            failures.push((answer, got, want));
        }
    }
    assert!(failures.is_empty(), "{failures:?}");
}

#[test]
fn an_upgrade_has_one_deadline() {
    let c = lying(|mut s| {
        for b in hello(&mut s).bytes() {
            if s.write_all(&[b]).is_err() {
                break;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
    });
    let (send, recv) = std::sync::mpsc::channel();
    std::thread::spawn(move || send.send(c.line(&[], None).map(drop)));
    assert_eq!(
        recv.recv_timeout(Duration::from_millis(1600)),
        Ok(Err(CarryError::NotThere))
    );
}

#[test]
fn receive_has_one_deadline() {
    let c = lying(|mut s| {
        let all = hello(&mut s);
        s.write_all(all.as_bytes()).unwrap();
        say(&mut s, &News::Open);
        s.write_all(&message(2, 5000)).unwrap();
        for _ in 0..20 {
            if s.write_all(&[1]).is_err() {
                break;
            }
            std::thread::sleep(Duration::from_millis(50));
        }
    });
    let mut line = c.line(&[], None).unwrap();
    let began = Instant::now();
    assert_eq!(line.receive(Duration::from_millis(200)), Ok(None));
    assert!(began.elapsed() < Duration::from_millis(600));
}

#[test]
fn zero_wait_takes_what_is_there() {
    let c = lying(|mut s| {
        let all = hello(&mut s);
        s.write_all(all.as_bytes()).unwrap();
        say(&mut s, &News::Open);
        say(&mut s, &News::Looking);
        std::thread::sleep(Duration::from_secs(1));
    });
    let mut line = c.line(&[], None).unwrap();
    std::thread::sleep(Duration::from_millis(100));
    assert_eq!(
        line.receive(Duration::ZERO),
        Ok(Some((News::Looking, vec![])))
    );
}

#[test]
fn try_all_addresses() {
    let ours = Ours::new();
    let c = OverHttp::typed(
        &ours.address.replace("127.0.0.1", "localhost"),
        Some(Duration::from_secs(2)),
    )
    .unwrap();
    let door = place(&c, &ours.home, PlaceKind::Box, May::Take);
    c.line(&[door], None).unwrap();
}

#[test]
fn newer_words_do_not_break_a_line() {
    let c = lying(|mut s| {
        let all = hello(&mut s);
        s.write_all(all.as_bytes()).unwrap();
        say(&mut s, &News::Open);
        for value in [
            serde_json::json!({"new":{"foo":true}}),
            serde_json::json!({"pace":{"ms":20,"accepted":true,"later":1}}),
        ] {
            let bytes = bundle(&value, &[]).unwrap();
            s.write_all(&message(2, bytes.len() as u64)).unwrap();
            s.write_all(&bytes).unwrap();
        }
        std::thread::sleep(Duration::from_millis(200));
    });
    let mut line = c.line(&[], None).unwrap();
    assert_eq!(
        next(&mut *line).0,
        News::Pace {
            ms: 20,
            accepted: true
        }
    );
}

#[test]
fn the_liar_can_repeat_a_step() {
    let ours = Ours::new();
    let c = over_http(&ours.address);
    let door = place(&c, &ours.home, PlaceKind::Box, May::Take);
    let liar = super::Lying {
        carrier: over_http(&ours.address),
        liar: super::Liar::new(&[super::Lie::Repeat], 1.0, 1),
    };
    let mut line = liar.line(std::slice::from_ref(&door), None).unwrap();
    c.exchange(
        &ours.home,
        &Up {
            frames: vec![frame(&door.place, Way::ToPhone, 1, 1, 30)],
            ..Default::default()
        },
    )
    .unwrap();
    let first = next(&mut *line);
    assert_eq!(next(&mut *line), first);
}
/// Reads so many bytes a second. On a busy computer each sleep takes longer than it should, so it
/// goes by what is due since the beginning: else it would get ever slower, and look like one that
/// has stopped.
struct Slow {
    stream: TcpStream,
    speed: u32,
    since: Instant,
    due: Duration,
}
impl Read for Slow {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        let most = buf.len().min(4096);
        let n = self.stream.read(&mut buf[..most])?;
        self.due += Duration::from_secs(1) * n as u32 / self.speed;
        std::thread::sleep(self.due.saturating_sub(self.since.elapsed()));
        Ok(n)
    }
}
impl Write for Slow {
    fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
        self.stream.write(buf)
    }
    fn flush(&mut self) -> std::io::Result<()> {
        self.stream.flush()
    }
}

/// Send buffers as small as another system may have. The reader is slow, and never stops reading.
#[test]
fn a_slow_reader_of_whole_pieces() {
    let home = DoorKey::random().unwrap();
    let runtime = tokio::runtime::Runtime::new().unwrap();
    let small: u32 = 16384;
    let speed: u32 = 384 * 1024;
    let listener = runtime.block_on(async {
        let socket = tokio::net::TcpSocket::new_v4().unwrap();
        socket.set_send_buffer_size(small).unwrap();
        socket.bind("127.0.0.1:0".parse().unwrap()).unwrap();
        socket.listen(64).unwrap()
    });
    let at = listener.local_addr().unwrap();
    let mut settings = nonlinear_carrier::Settings::new(vec![home.hash()]);
    settings.patience = Some(Duration::from_millis(500));
    settings.slow = Some(Duration::from_millis(1400));
    runtime.spawn(nonlinear_carrier::serve(
        listener,
        settings,
        std::future::pending(),
    ));
    let c = OverHttp::new(&format!("http://{at}"), Some(Duration::from_secs(10))).unwrap();
    let door = place(&c, &home, PlaceKind::Log, May::Take);
    let up = Up {
        frames: (1..=3)
            .map(|n| frame(&door.place, Way::ToAll, 1, n, 600 * 1024 - 400))
            .collect(),
        ..Default::default()
    };
    assert!(c.exchange(&home, &up).unwrap().not_taken.is_empty());

    let stream = runtime.block_on(async {
        let socket = tokio::net::TcpSocket::new_v4().unwrap();
        socket.set_recv_buffer_size(32768).unwrap();
        socket.connect(at).await.unwrap().into_std().unwrap()
    });
    stream.set_nonblocking(false).unwrap();
    stream
        .set_read_timeout(Some(Duration::from_secs(3)))
        .unwrap();
    let slow = Slow {
        stream,
        speed,
        since: Instant::now(),
        due: Duration::ZERO,
    };
    let (mut ws, _) = tungstenite::client(format!("ws://{at}/v1/line"), slow).unwrap();
    ws.send(tungstenite::Message::text(
        serde_json::to_string(&[&door]).unwrap(),
    ))
    .unwrap();
    for n in 0..4 {
        let result = ws.read();
        assert!(
            matches!(result, Ok(tungstenite::Message::Binary(_))),
            "{n} {:?}",
            result.err()
        );
    }
}

#[test]
fn a_successful_upgrade_can_speak_another_version() {
    let c = lying(|mut s| {
        let response = hello(&mut s).replace("nonlinear: 1", "nonlinear: 2");
        s.write_all(response.as_bytes()).unwrap();
    });
    assert_eq!(
        c.line(&[], None).map(drop),
        Err(CarryError::OtherVersion(vec![2]))
    );
}

#[test]
fn a_quiet_line_stops_looking() {
    check_quiet_line(None);
}

#[test]
fn a_quiet_line_can_end_before_the_opening_answer() {
    let silent = lying(|mut stream| {
        let reply = hello(&mut stream);
        stream.write_all(reply.as_bytes()).unwrap();
        std::thread::sleep(Duration::from_millis(250));
    });
    check_quiet_line(Some(silent));
}

fn check_quiet_line(mut first: Option<OverHttp>) {
    for ms in [200, 800, 3200] {
        let quiet = Duration::from_millis(ms);
        let ours = Ours::with_limits(None, |s| s.quiet = Some(quiet));
        let c = over_http(&ours.address);
        let mut door = place(&c, &ours.home, PlaceKind::Box, May::Take);
        door.looking = true;
        let start = Instant::now();
        let opening = first.take();
        let carrier = opening.as_ref().unwrap_or(&c);
        let mut line = match carrier.line(std::slice::from_ref(&door), None) {
            Err(CarryError::NotThere) if start.elapsed() >= quiet => continue,
            got => got.unwrap(),
        };
        let looking = c.exchange(&ours.home, &Up::default()).unwrap().looking;
        if looking.is_empty() && start.elapsed() >= quiet {
            continue;
        }
        assert_eq!(looking, [door.place]);
        assert_eq!(
            line.receive(quiet + Duration::from_secs(1)),
            Err(CarryError::NotThere)
        );
        assert!(
            c.exchange(&ours.home, &Up::default())
                .unwrap()
                .looking
                .is_empty()
        );
        return;
    }
    panic!("The line never stayed open long enough to see who was looking.");
}

#[test]
fn a_waiting_line_can_end_from_another_thread() {
    let ours = Ours::new();
    let c = over_http(&ours.address);
    let door = place(&c, &ours.home, PlaceKind::Box, May::Take);
    let mut line = c.line(&[door], None).unwrap();
    let stop = line.ender();
    let wait = std::thread::spawn(move || line.receive(Duration::from_secs(2)));
    std::thread::sleep(Duration::from_millis(30));
    stop();
    assert_eq!(wait.join().unwrap(), Err(CarryError::NotThere));
}

#[test]
fn the_liar_can_swap_drop_and_mix_rooms() {
    for lie in [super::Lie::Swap, super::Lie::Drop, super::Lie::Mix] {
        let ours = Ours::new();
        let c = over_http(&ours.address);
        let a = place(&c, &ours.home, PlaceKind::Room, May::Both);
        let b = place(&c, &ours.home, PlaceKind::Room, May::Both);
        let liar = super::Lying {
            carrier: over_http(&ours.address),
            liar: super::Liar::new(&[lie], 1., 1),
        };
        let mut line = liar.line(&[a.clone(), b.clone()], None).unwrap();
        let mut writer = c.line(&[a.clone(), b.clone()], None).unwrap();
        let mut sent = vec![];
        for door in [a, b] {
            let f = frame(&door.place, Way::ToAll, 1, 1, 15);
            writer.send(&Say::Live, Some(&f)).unwrap();
            next(&mut *writer);
            next(&mut *writer);
            sent.push(f);
        }
        if lie == super::Lie::Drop {
            assert_eq!(line.receive(Duration::from_millis(150)), Ok(None));
            continue;
        }
        if lie == super::Lie::Swap {
            sent.reverse();
        } else {
            sent[1] = sent[0].clone();
        }
        for f in sent {
            assert_eq!(next(&mut *line).1, vec![f]);
        }
    }
}

#[test]
fn a_blocked_send_has_one_deadline() {
    let c = lying(|mut s| {
        let all = hello(&mut s);
        s.write_all(all.as_bytes()).unwrap();
        say(&mut s, &News::Open);
        std::thread::sleep(Duration::from_secs(2));
    });
    let mut line = c.line(&[], None).unwrap();
    let mail = frame(
        &PlaceId::random().unwrap(),
        Way::ToMac,
        1,
        1,
        8 * 1024 * 1024,
    );
    let start = Instant::now();
    assert_eq!(
        line.send(&Say::Mail, Some(&mail)),
        Err(CarryError::NotThere)
    );
    assert!(start.elapsed() < Duration::from_millis(1600));
}

#[test]
fn the_liar_repeats_steps_at_an_address_too() {
    check_line_lie(super::Lie::Repeat);
}

#[test]
fn the_liar_can_delay_a_step_at_an_address() {
    check_line_lie(super::Lie::Delay);
}

fn check_line_lie(lie: super::Lie) {
    let ours = Ours::new();
    let c = over_http(&ours.address);
    let door = place(&c, &ours.home, PlaceKind::Box, May::Take);
    let (listener, at) = super::listen(&ours.runtime);
    let before = ours.address.clone();
    let liar = std::sync::Arc::new(super::Liar::new(&[lie], 1.0, 3));
    let told = liar.clone();
    ours.runtime
        .spawn(async move { super::stand_before(listener, &before, liar).await });
    let mut line = over_http(&format!("http://{at}"))
        .line(std::slice::from_ref(&door), None)
        .unwrap();
    let before = told.told().get(&lie).copied().unwrap_or(0);
    c.exchange(
        &ours.home,
        &Up {
            frames: vec![frame(&door.place, Way::ToPhone, 1, 1, 20)],
            ..Default::default()
        },
    )
    .unwrap();
    let step = next(&mut *line);
    assert!(told.told().get(&lie).is_some_and(|n| *n > before));
    if lie == super::Lie::Repeat {
        assert_eq!(next(&mut *line), step);
    }
}

#[test]
fn a_malformed_pace_is_not_a_new_kind() {
    let c = lying(|mut s| {
        let all = hello(&mut s);
        s.write_all(all.as_bytes()).unwrap();
        say(&mut s, &News::Open);
        let bad = bundle(&serde_json::json!({"pace":{"ms":"later"}}), &[]).unwrap();
        s.write_all(&message(2, bad.len() as u64)).unwrap();
        s.write_all(&bad).unwrap();
        say(&mut s, &News::Looking);
        // A line that hangs up before the other side has said its own hello would be another refusal.
        let _ = s.read_to_end(&mut Vec::new());
    });
    let mut line = c.line(&[], None).unwrap();
    assert_eq!(
        line.receive(Duration::from_secs(1)),
        Err(CarryError::NotThere)
    );
}

#[test]
fn the_home_asks_about_once_when_two_allowances_end_together() {
    let ours = Ours::with_a_day(Some(100));
    let carrier = over_http(&ours.address);
    let mut limits = carrier.about(&ours.home).unwrap().limits;
    let end = limits.allowance[0].ends_at;
    limits.allowance.push(limits.allowance[0].clone());
    let mut used = nonlinear_server::carry::Used::default();
    for now in [end - 1, end, end + 1, i64::MAX] {
        let reply = Down {
            now,
            ..Default::default()
        };
        used.refresh(&carrier, &ours.home, &mut limits, &reply)
            .unwrap();
        if now < end {
            assert_eq!(limits.allowance.len(), 2);
        } else {
            assert_eq!(limits.allowance.len(), 1);
        }
    }
    let after = carrier.about(&ours.home).unwrap().limits;
    assert_eq!(after.allowance[0].used, Some(3));
}

#[test]
fn a_frame_header_with_the_upgrade_ends_the_line() {
    use tungstenite::client::IntoClientRequest;
    use tungstenite::protocol::frame::{
        FrameHeader,
        coding::{Data, OpCode},
    };
    let ours = Ours::new();
    let host = ours.address.strip_prefix("http://").unwrap();
    let mut stream = TcpStream::connect(host).unwrap();
    stream
        .set_read_timeout(Some(Duration::from_secs(1)))
        .unwrap();
    let request = format!("ws://{host}/v1/line")
        .into_client_request()
        .unwrap();
    let (mut packet, _) = tungstenite::handshake::client::generate_request(request).unwrap();
    FrameHeader {
        opcode: OpCode::Data(Data::Text),
        mask: Some([1, 2, 3, 4]),
        ..FrameHeader::default()
    }
    .format(512 * 1024, &mut packet)
    .unwrap();
    stream.write_all(&packet).unwrap();
    assert!(asked(&mut stream).starts_with("HTTP/1.1 101"));
    let end = stream.read(&mut [0]);
    assert!(
        matches!(end, Ok(0)) || end.is_err_and(|e| e.kind() == std::io::ErrorKind::ConnectionReset)
    );
}

#[test]
fn an_unreadable_message_time_still_opens_the_line() {
    for value in [
        "0",
        "-1",
        "",
        "None",
        "3600s",
        "3600.0",
        "3600, 3600",
        "9007199254740992",
        "1\r\nnonlinear-message: 1",
    ] {
        let c = lying(move |mut s| {
            let reply = hello(&mut s).replace(
                "nonlinear: 1",
                &format!("nonlinear: 1\r\nnonlinear-message: {value}"),
            );
            s.write_all(reply.as_bytes()).unwrap();
            say(&mut s, &News::Open);
            let _ = s.read_to_end(&mut Vec::new());
        });
        assert!(c.line(&[], None).is_ok(), "{value}");
    }
}
