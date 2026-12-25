//! When a request counts as answered.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::sync::Arc;

use axum::body::{Body, to_bytes};
use axum::extract::{ConnectInfo, Request};
use nonlinear_core::testing::Bench;
use tower::ServiceExt;

use super::Link;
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
