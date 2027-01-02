//! When a request counts as answered, and which connections make way.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::future::poll_fn;
use std::io::{self, ErrorKind, Read, Write};
use std::net::TcpStream;
use std::pin::{Pin, pin};
use std::sync::{Arc, Barrier};
use std::time::Duration;

use axum::body::{Body, to_bytes};
use axum::extract::{ConnectInfo, Request};
use axum::serve::Listener;
use nonlinear_core::testing::Bench;
use rustix::process::{Resource, Rlimit, getrlimit, setrlimit};
use tokio::io::{AsyncRead, AsyncWrite, ReadBuf};
use tokio::sync::Semaphore;
use tokio::sync::mpsc::unbounded_channel;
use tokio::time::{Instant, sleep, timeout};
use tower::ServiceExt;

use super::{AGAIN, CONNECTIONS, Few, Link, Patience, SILENT, Watched, YOUNG, listen};
use crate::auth::Caller;
use crate::{App, Log, Settings};

#[tokio::test]
async fn a_request_is_being_answered_until_its_last_piece_is_gone() {
    let b = Bench::new();
    let settings = Settings {
        log: Log::new(|_| ()),
        ..Settings::default()
    };
    let app = Arc::new(App::new(Arc::new(b.store), 1, settings).unwrap());
    let link = Link::default();
    let answering = || link.facts().answering.is_some();
    let mut asked = Request::new(Body::empty());
    *asked.uri_mut() = "/v1/health".parse().unwrap();
    let host = "127.0.0.1:1".parse().unwrap();
    asked.headers_mut().insert("host", host);
    asked.extensions_mut().insert(ConnectInfo(link.clone()));
    assert!(!answering());
    let answer = app.router().oneshot(asked).await.unwrap();
    assert_eq!(answer.status(), 200);
    // A slow disk may hold up the rest of a file, and that is no silence.
    assert!(answering());
    to_bytes(answer.into_body(), 1000).await.unwrap();
    assert!(!answering());
}

/// The clock stands still, because a slow computer can take longer between two lines than a
/// connection may be silent.
#[tokio::test(start_paused = true)]
async fn who_makes_way_and_who_does_not() {
    // How long ago it came and something moved, whether a request of it is being
    // answered, whether it has shown a good key, and whether it goes.
    for (came, moved, answering, known, goes) in [
        (0, 0, false, false, false),
        (500, 0, false, false, false),
        (500, 150, false, false, true),
        (500, 150, true, false, false),
        (1100, 0, false, false, true),
        (1100, 150, true, false, true),
        (1100, 1100, false, true, false),
    ] {
        let link = Link::default();
        let ago = |ms| {
            Instant::now()
                .checked_sub(Duration::from_millis(ms))
                .unwrap()
        };
        (link.facts().came, link.facts().moved) = (ago(came), ago(moved));
        let _answering = answering.then(|| link.answering());
        if known {
            link.is_from(Some(Caller::Crew(1)));
        }
        let what = (came, moved, answering, known);
        assert_eq!(link.makes_way(), goes, "{what:?}");
        assert_eq!(link.facts().told, goes, "{what:?}");
    }
}

/// Whoever always has something more to say never lets the server wait, so the second alone would
/// spare them for ever.
#[tokio::test(start_paused = true)]
async fn whoever_goes_on_asking_without_a_key_is_young_for_twelve_answers() {
    let link = Link::default();
    for answers in 0..15 {
        link.facts().moved = Instant::now();
        assert_eq!(link.makes_way(), answers > 12, "after {answers} answers");
        link.facts().told = false;
        let working = link.working();
        assert!(
            !link.makes_way(),
            "while the server works on number {answers}"
        );
        drop(working);
    }
    // Whoever shows a key after that is known all the same, until one is refused.
    link.is_from(Some(Caller::Crew(1)));
    assert!(!link.makes_way());
    link.is_from(None);
    assert!(link.makes_way());
}

#[test]
fn a_window_gives_up_only_the_connections_that_it_does_not_use() {
    let ago = |ms| {
        Instant::now()
            .checked_sub(Duration::from_millis(ms))
            .unwrap()
    };
    // How long ago something moved, whether a request of it is being answered, whether it
    // is the window's, and whether it goes.
    for (moved, answering, window, goes) in [
        (1100, false, true, true),
        (0, false, true, false),
        (1100, true, true, false),
        (1100, false, false, false),
    ] {
        let link = Link::default();
        (link.facts().came, link.facts().moved) = (ago(2000), ago(moved));
        link.is_from(Some(if window {
            Caller::Window
        } else {
            Caller::Crew(1)
        }));
        let _answering = answering.then(|| link.answering());
        let what = (moved, answering, window);
        // Never before those that nobody knows.
        assert!(!link.makes_way(), "{what:?}");
        assert_eq!(link.is_spare(), goes, "{what:?}");
        assert_eq!(link.facts().told, goes, "{what:?}");
    }
}

#[test]
fn only_the_request_that_said_so_takes_its_time() {
    let link = Link::default();
    let answering = link.answering();
    link.takes_its_time();
    assert!(link.facts().takes_its_time);
    drop(answering);
    assert!(!link.facts().takes_its_time);
}

#[tokio::test]
async fn a_permission_pane_can_wait_but_cannot_save_after_the_window_leaves() {
    use crate::{StandIn, Window, WorkAnswer, WorkChoice, call};
    use nonlinear_core::testing::owner_ctx;
    use serde_json::{Value, json};

    let b = Bench::new();
    let key = "chat-context.work.permission.all";
    let set = |from, to| {
        b.store
            .set_chat_context(&owner_ctx(), key, &from, &to)
            .unwrap()
    };
    set(Value::Null, json!("go"));
    let event = set(json!("go"), json!("ask"))[0];
    let (show, mut shown) = unbounded_channel();
    let desk = StandIn::with_work_pane(move |pane| {
        assert!(!pane.text.starts_with("Outside the trial"));
        let (yes, wait) = std::sync::mpsc::channel();
        show.send(yes).unwrap();
        wait.recv_timeout(Duration::from_secs(10)).unwrap();
        Some(WorkAnswer {
            suppress: false,
            choice: WorkChoice::Confirm,
            reason: String::new(),
        })
    });
    let settings = Settings {
        window: Some(Window::new(Arc::new(desk), nonlinear_wire::CopyKind::Test).unwrap()),
        ..Settings::default()
    };
    let mut app = App::new(Arc::new(b.store), 1, settings).unwrap();
    assert!(
        crate::chats::runner::confirm_permissions(&app, "Outside the trial".into(), false).is_err()
    );
    app.settings.places = Some(crate::Places::under(b.dir.path()));
    let app = Arc::new(app);
    for op in [
        json!({"window":{"set_chat_context":{"key":key, "from":"ask", "to":"go"}}}),
        json!({"window":{"set_chat_context":{"key":nonlinear_core::permissions::ASK_SWITCH, "from":null, "to":false}}}),
        json!({"owner":{"undo":{"event":event,"anyway":null}}}),
    ] {
        let link = Link::default();
        let working = link.working();
        let call = call::Arrived::read(json!({
            "request_id": uuid::Uuid::new_v4(), "place":{"program":"test","folder":"/"}, "op":op,
        }).to_string().as_bytes()).unwrap();
        let mut spot = None;
        let places = app.at_once.available_permits();
        let (result, ()) = tokio::join!(
            call::answer(&app, Caller::Window, call, Some(&link), &mut spot),
            async {
                let yes = timeout(Duration::from_secs(10), shown.recv())
                    .await
                    .unwrap()
                    .unwrap();
                let patient = link.facts().takes_its_time;
                let free = app.at_once.available_permits();
                drop(working);
                yes.send(()).unwrap();
                assert!(patient);
                assert_eq!(free, places);
            },
        );
        assert!(result.is_err());
        assert_eq!(app.store.pref(key).unwrap(), Some(json!("ask")));
        assert_eq!(
            app.store
                .pref(nonlinear_core::permissions::ASK_SWITCH)
                .unwrap(),
            None
        );
    }
}

/// How many bytes come in at once.
async fn read(from: &mut Watched) -> io::Result<usize> {
    let mut bytes = [0; 10];
    let mut into = ReadBuf::new(&mut bytes);
    poll_fn(|context| Pin::new(&mut *from).poll_read(context, &mut into)).await?;
    Ok(into.filled().len())
}

/// What the server needs for an answer counts for nobody, and forgets nothing either: how long
/// it had waited before that stays as it was, also if it looks for more meanwhile.
#[tokio::test]
async fn the_time_that_the_server_works_changes_nothing_about_how_long_it_has_waited() {
    let listener = listen(0).await.unwrap();
    let address = listener.local_addr().unwrap();
    let mut few = Few::new(listener, PATIENCE);
    let _other_end = TcpStream::connect(address).unwrap();
    let (mut here, _) = few.accept().await;
    let waited = |here: &Watched| {
        let facts = here.link.facts();
        facts.waited.checked_duration_since(facts.came)
    };
    assert!(timeout(SILENT, read(&mut here)).await.is_err());
    let before = waited(&here);
    assert!(before.is_some_and(|waited| !waited.is_zero()));
    for looks_meanwhile in [false, true] {
        let working = here.link.working();
        sleep(SILENT).await;
        if looks_meanwhile {
            assert!(timeout(SILENT, read(&mut here)).await.is_err());
        }
        drop(working);
        assert_eq!(waited(&here), before, "looks meanwhile: {looks_meanwhile}");
    }
}

#[tokio::test]
async fn whoever_is_told_to_go_stays_if_something_comes_in_after_all() {
    let patience = Patience {
        silence: Duration::from_secs(60),
        longest: Duration::from_secs(60),
    };
    let listener = listen(0).await.unwrap();
    let address = listener.local_addr().unwrap();
    let mut few = Few::new(listener, patience);
    let mut other_end = TcpStream::connect(address).unwrap();
    let (mut here, _) = few.accept().await;
    sleep(2 * SILENT).await;
    assert!(here.link.makes_way());
    // It was on its way when it was told.
    other_end.write_all(b"GET").unwrap();
    here.stream.peek(&mut [0; 1]).await.unwrap();
    assert_eq!(read(&mut here).await.unwrap(), 3);
    // By now another one has gone instead. So it stays, however silent it is.
    sleep(2 * SILENT).await;
    assert!(timeout(SILENT, read(&mut here)).await.is_err());
    assert!(here.link.makes_way());
    let error = read(&mut here).await.unwrap_err();
    assert_eq!(error.kind(), ErrorKind::ConnectionAborted);
}

const PATIENCE: Patience = Patience {
    silence: Duration::from_secs(60),
    longest: Duration::from_secs(60),
};

/// Everybody has a good key and has said all they want. Only the server is slow: it doesn't
/// get to look at a single key for more than a second.
#[tokio::test]
async fn whoever_has_asked_is_not_cut_off_because_the_server_is_slow() {
    let b = Bench::new();
    let dir = b.store.dir().to_owned();
    let settings = Settings {
        log: Log::new(|_| ()),
        ..Settings::default()
    };
    let listener = listen(0).await.unwrap();
    let address = listener.local_addr().unwrap();
    let app = App::new(Arc::new(b.store), address.port(), settings).unwrap();
    let (app, few) = (Arc::new(app), Few::new(listener, PATIENCE));
    let open = Arc::clone(&few.open);
    let slow = Arc::clone(&app.at_work).write_owned().await;
    let service = app.router().into_make_service_with_connect_info::<Link>();
    let serving = tokio::spawn(axum::serve(few, service).into_future());

    let key = std::fs::read_to_string(dir.join("read.key")).unwrap();
    let call = r#"{"request_id":"00000000-0000-4000-8000-000000000001","place":{"program":"test","folder":"/"},"op":"whoami"}"#;
    let asks = || {
        let mut stream = TcpStream::connect(address).unwrap();
        write!(
            stream,
            "POST /v1/call HTTP/1.1\r\nHost: {address}\r\nConnection: close\r\n\
             Authorization: Bearer {key}\r\nContent-Length: {}\r\n\r\n{call}",
            call.len()
        )
        .unwrap();
        stream
    };
    let mut all: Vec<_> = (0..CONNECTIONS).map(|_| asks()).collect();
    let being_answered = || {
        let open = open.all();
        let answering = |link: &&Link| link.facts().answering.is_some();
        open.values().filter(answering).count()
    };
    let since = Instant::now();
    loop {
        let now = being_answered();
        if now >= CONNECTIONS {
            break;
        }
        assert!(
            since.elapsed() < PATIENCE.longest,
            "only {now} of {CONNECTIONS} are being answered"
        );
        sleep(Duration::from_millis(5)).await;
    }
    sleep(YOUNG).await;
    // One more, and there is no room for it. It asks for some several times.
    all.push(asks());
    sleep(4 * AGAIN).await;
    drop(slow);

    let answers = tokio::task::spawn_blocking(move || {
        let read = |mut stream: TcpStream| {
            let mut answer = String::new();
            stream.read_to_string(&mut answer).map(|_| answer)
        };
        all.into_iter().map(read).collect::<Vec<_>>()
    });
    let answers = answers.await.unwrap();
    let good = |answer: &&io::Result<String>| {
        answer
            .as_ref()
            .is_ok_and(|answer| answer.starts_with("HTTP/1.1 200 "))
    };
    assert_eq!(answers.iter().filter(good).count(), CONNECTIONS + 1);
    serving.abort();
}

/// The server looked, nothing was there yet, and then it stood still for a while, as a busy
/// computer makes it. Meanwhile all of a call came. But the library only hears from the system
/// that there is something to read when it has a moment for that, and until then it says that
/// there is nothing. So a call that was sent whole was thrown away unread, and whoever had
/// hung up by then never heard of it.
#[tokio::test]
async fn what_came_while_the_server_stood_still_is_read() {
    let short = Patience {
        silence: SILENT,
        ..PATIENCE
    };
    // Silent for a moment, for so long that it isn't young any more, and for longer than anybody
    // may be silent at all.
    for (still, patience) in [
        (2 * SILENT, PATIENCE),
        (YOUNG + SILENT, PATIENCE),
        (3 * SILENT, short),
    ] {
        let listener = listen(0).await.unwrap();
        let address = listener.local_addr().unwrap();
        let mut few = Few::new(listener, patience);
        let mut other_end = TcpStream::connect(address).unwrap();
        let (mut here, _) = few.accept().await;
        assert!(timeout(SILENT / 10, read(&mut here)).await.is_err());
        {
            // A busy computer can take more than a second for that. Then it would be the other
            // end that let the server wait too long, and it would rightly go.
            let mut facts = here.link.facts();
            facts.came = facts.waited;
        }
        other_end.write_all(b"GET").unwrap();
        drop(other_end);
        // Everything here runs on one thread. So nobody hears from the system meanwhile.
        std::thread::sleep(still);
        let since = Instant::now();
        while !here.has_unread() {
            assert!(since.elapsed() < PATIENCE.silence, "it never came");
            std::thread::sleep(Duration::from_millis(1));
        }
        assert!(here.link.makes_way());
        assert_eq!(read(&mut here).await.unwrap(), 3, "still for {still:?}");
    }
}

/// What lies there unread keeps nobody here who doesn't take their answers. The server reads
/// nothing more from them before they do, so it would lie there for ever.
#[tokio::test]
async fn whoever_takes_no_answer_goes_although_they_have_said_more() {
    let listener = listen(0).await.unwrap();
    let address = listener.local_addr().unwrap();
    let mut few = Few::new(listener, PATIENCE);
    let mut other_end = TcpStream::connect(address).unwrap();
    let (mut here, _) = few.accept().await;
    let answer = vec![0; 64 * 1024];
    let mut write = async || {
        let write = poll_fn(|context| Pin::new(&mut here).poll_write(context, &answer));
        timeout(SILENT, write).await
    };
    // Until nothing more fits between the two.
    while let Ok(wrote) = write().await {
        assert!(wrote.unwrap() > 0);
    }
    other_end.write_all(b"GET").unwrap();
    here.stream.peek(&mut [0; 1]).await.unwrap();
    sleep(2 * SILENT).await;
    assert!(here.link.makes_way());
    let flushed = poll_fn(|context| Pin::new(&mut here).poll_flush(context)).await;
    assert_eq!(flushed.unwrap_err().kind(), ErrorKind::ConnectionAborted);
}

/// More come at once than a short queue holds, while nobody takes them. Each of them says all it
/// has to say and hangs up. Linux tells them that all went well also if the queue is full, and
/// then throws some of them away. A Mac lets them wait outside, or tells them at once that there
/// was no room (since macOS 27). Whoever hears that comes again. Now and then such a Mac drops
/// one and tells nobody: 3 of 400 waited here for 45 minutes. So nobody waits longer than `HEARS`.
#[tokio::test(flavor = "multi_thread")]
async fn whoever_got_in_is_heard_however_many_came_at_once() {
    const MANY: usize = 400;
    const HEARS: Duration = Duration::from_secs(5);
    may_open_more_files(2 * MANY as u64);
    let listener = listen(0).await.unwrap();
    let address = listener.local_addr().unwrap();
    let ready = Arc::new(Barrier::new(MANY));
    let (tell, mut told) = unbounded_channel();
    for _ in 0..MANY {
        let (ready, tell) = (Arc::clone(&ready), tell.clone());
        std::thread::spawn(move || {
            ready.wait();
            let sent = loop {
                let sent = TcpStream::connect(address).and_then(|mut to| {
                    to.write_all(b"GET")?;
                    // A Mac can say so also after it took the words. Until somebody has heard them
                    // and hangs up, nothing is sure.
                    if cfg!(target_os = "macos") {
                        to.set_read_timeout(Some(HEARS))?;
                        to.read_exact(&mut [0; 1])
                            .or_else(|error| match error.kind() {
                                ErrorKind::UnexpectedEof => Ok(()),
                                _ => Err(error),
                            })?;
                    }
                    Ok(())
                });
                match sent {
                    Err(error) if cfg!(target_os = "macos") && turned_away(&error) => {
                        std::thread::sleep(Duration::from_millis(20));
                    }
                    sent => break sent,
                }
            };
            let _ = tell.send(sent);
        });
    }
    drop(tell);
    let mut all_sent = async || {
        while let Some(sent) = told.recv().await {
            sent.expect("a sender got through");
        }
    };
    // Until all of them have hung up, or no more get in.
    let _ = timeout(YOUNG, all_sent()).await;
    // Both at once, so that a sender that failed says why, and nobody waits for it here. Whoever
    // came again can be heard twice, so this goes on until all of them are through.
    let mut sending = pin!(all_sent());
    let (mut heard, mut are_through) = (0, false);
    while heard < MANY || !are_through {
        let next = tokio::select! {
            () = &mut sending, if !are_through => {
                are_through = true;
                continue;
            }
            next = timeout(PATIENCE.silence, listener.accept()) => next,
        };
        let (stream, _) = next
            .unwrap_or_else(|_| panic!("only {heard} came"))
            .unwrap();
        let mut bytes = [0; 3];
        let mut read = 0;
        while read < bytes.len() {
            stream.readable().await.unwrap();
            match stream.try_read(&mut bytes[read..]) {
                Ok(0) => panic!("number {heard} was cut off"),
                Ok(more) => read += more,
                Err(error) => assert_eq!(error.kind(), ErrorKind::WouldBlock),
            }
        }
        assert_eq!(&bytes, b"GET");
        heard += 1;
    }
}

/// The system ended the connection before anybody here had seen it, or seems to have done so
/// without a word. A time that is up has two names. A Mac calls each setting of a connection
/// that is over already an "Invalid argument".
fn turned_away(error: &std::io::Error) -> bool {
    matches!(
        error.kind(),
        ErrorKind::ConnectionReset
            | ErrorKind::InvalidInput
            | ErrorKind::BrokenPipe
            | ErrorKind::WouldBlock
            | ErrorKind::TimedOut
    )
}

/// A Mac lets a program have 256 files open, and all the tests here share them.
fn may_open_more_files(enough: u64) {
    let limit = getrlimit(Resource::Nofile);
    // A computer that allows fewer gives as many as it can.
    let enough = limit.maximum.map_or(enough, |most| enough.min(most));
    if limit.current.is_some_and(|now| now < enough) {
        let more = Rlimit {
            current: Some(enough),
            ..limit
        };
        setrlimit(Resource::Nofile, more).unwrap();
    }
}

/// Asks how the server is, without a key, and waits for all of the answer. None comes on a
/// connection that had to make way.
fn is_answered(mut on: &TcpStream) -> bool {
    let host = on.peer_addr().unwrap();
    if write!(on, "GET /v1/health HTTP/1.1\r\nHost: {host}\r\n\r\n").is_err() {
        return false;
    }
    let mut answer = Vec::new();
    let mut piece = [0; 4096];
    while !answer.ends_with(b"}") {
        match on.read(&mut piece) {
            Ok(0) | Err(_) => return false,
            Ok(read) => answer.extend_from_slice(&piece[..read]),
        }
    }
    answer.starts_with(b"HTTP/1.1 200 ")
}

/// The window's page takes its files like this, one after the other and without a key, while
/// agents wait for room. It is sure of twelve answers in its first second. Waiting for each of
/// them gives it no more than those, or a flood that waits would keep the agents out.
///
/// The clock moves only between two answers. So it makes no difference how fast the computer is.
#[tokio::test(start_paused = true)]
async fn whoever_waits_for_each_answer_gets_twelve_without_a_key_and_then_makes_way() {
    // Longer than the one that waits for room takes to ask again, and no silence yet.
    const PAUSE: Duration = Duration::from_millis(60);
    let b = Bench::new();
    let settings = Settings {
        log: Log::new(|_| ()),
        ..Settings::default()
    };
    let listener = listen(0).await.unwrap();
    let address = listener.local_addr().unwrap();
    let app = Arc::new(App::new(Arc::new(b.store), address.port(), settings).unwrap());
    let mut few = Few::new(listener, PATIENCE);
    few.room = Arc::new(Semaphore::new(1));
    let service = app.router().into_make_service_with_connect_info::<Link>();
    let serving = tokio::spawn(axum::serve(few, service).into_future());
    let connect = || {
        let stream = TcpStream::connect(address).unwrap();
        stream.set_read_timeout(Some(PATIENCE.longest)).unwrap();
        Arc::new(stream)
    };
    // The clock stands still for as long as this takes.
    let asks = |on: &Arc<TcpStream>| {
        let on = Arc::clone(on);
        tokio::task::spawn_blocking(move || is_answered(&on))
    };

    let since = Instant::now();
    let page = connect();
    assert!(asks(&page).await.unwrap());
    // There is room for one. So this one waits, and tells the page to go as soon as it can.
    let agent = connect();
    for answer in 2..=12 {
        sleep(PAUSE).await;
        assert!(asks(&page).await.unwrap(), "number {answer} got lost");
    }
    // One more begins while it is still young. After that it goes, although its second isn't over.
    sleep(PAUSE).await;
    assert!(asks(&page).await.unwrap());
    sleep(PAUSE).await;
    assert!(since.elapsed() < YOUNG);
    assert!(!asks(&page).await.unwrap());
    assert!(asks(&agent).await.unwrap());
    serving.abort();
}

/// What was said in time counts, also if the server only gets to read it later. Whoever lets
/// the server wait for the rest for a second goes, however often a little of it comes.
#[tokio::test]
async fn the_second_counts_only_while_the_server_waits_for_words() {
    let listener = listen(0).await.unwrap();
    let address = listener.local_addr().unwrap();
    let mut few = Few::new(listener, PATIENCE);
    let mut other_end = TcpStream::connect(address).unwrap();
    other_end.write_all(b"GET").unwrap();
    let (mut here, _) = few.accept().await;
    sleep(YOUNG).await;
    assert!(here.link.makes_way());
    assert_eq!(read(&mut here).await.unwrap(), 3);

    // It has read all there is, and waits for more.
    assert!(timeout(SILENT / 10, read(&mut here)).await.is_err());
    sleep(YOUNG).await;
    assert!(timeout(SILENT / 10, read(&mut here)).await.is_err());
    other_end.write_all(b" ").unwrap();
    here.stream.peek(&mut [0; 1]).await.unwrap();
    assert!(here.link.makes_way());
    let error = read(&mut here).await.unwrap_err();
    assert_eq!(error.kind(), ErrorKind::ConnectionAborted);
}
