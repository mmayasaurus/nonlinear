//! When a request counts as answered, and which connections make way.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::future::poll_fn;
use std::io::{self, ErrorKind, Write};
use std::net::TcpStream;
use std::pin::Pin;
use std::sync::Arc;
use std::time::Duration;

use axum::body::{Body, to_bytes};
use axum::extract::{ConnectInfo, Request};
use axum::serve::Listener;
use nonlinear_core::testing::Bench;
use tokio::io::{AsyncRead, ReadBuf};
use tokio::time::{Instant, sleep, timeout};
use tower::ServiceExt;

use super::{Few, Link, Patience, SILENT, Watched, listen};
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
            link.has_good_key();
        }
        let what = (came, moved, answering, known);
        assert_eq!(link.makes_way(), goes, "{what:?}");
        assert_eq!(link.facts().told, goes, "{what:?}");
    }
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
        link.has_good_key();
        if window {
            link.is_a_window();
        }
        let _answering = answering.then(|| link.answering());
        let what = (moved, answering, window);
        assert_eq!(link.facts().can_go(), goes, "{what:?}");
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

/// How many bytes come in at once.
async fn read(from: &mut Watched) -> io::Result<usize> {
    let mut bytes = [0; 10];
    let mut into = ReadBuf::new(&mut bytes);
    poll_fn(|context| Pin::new(&mut *from).poll_read(context, &mut into)).await?;
    Ok(into.filled().len())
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
