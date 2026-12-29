//! Only for finding the cause: many senders at once, and for a while nobody takes their connections.
#![allow(clippy::unwrap_used, clippy::expect_used)]
use std::collections::BTreeMap;
use std::io::{Read, Write};
use std::net::{Ipv4Addr, TcpStream};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Barrier, Mutex};
use std::thread;
use std::time::{Duration, Instant};

/// What Linux counts about queues that were full.
fn counters() -> String {
    let all = std::fs::read_to_string("/proc/net/netstat").unwrap_or_default();
    let lines: Vec<Vec<&str>> = all.lines().map(|l| l.split(' ').collect()).collect();
    let wanted = [
        "ListenOverflows",
        "ListenDrops",
        "TCPReqQFullDoCookies",
        "TCPReqQFullDrop",
        "TCPAbortOnTimeout",
        "EmbryonicRsts",
        "SyncookiesSent",
        "SyncookiesFailed",
    ];
    let mut say = String::new();
    for two in lines.chunks(2).filter(|two| two.len() == 2) {
        for (name, value) in two[0].iter().zip(&two[1]) {
            if wanted.contains(name) {
                say += &format!("{name}={value} ");
            }
        }
    }
    say
}

fn one(length: Option<u32>, many: usize, hangs_up: bool, still: Duration) {
    let runtime = tokio::runtime::Runtime::new().unwrap();
    let listener = runtime.block_on(async {
        match length {
            None => nonlinear_server::listen(0).await.unwrap(),
            Some(length) => {
                let socket = tokio::net::TcpSocket::new_v4().unwrap();
                socket.bind((Ipv4Addr::LOCALHOST, 0).into()).unwrap();
                socket.listen(length).unwrap()
            }
        }
    });
    let port = listener.local_addr().unwrap().port();
    let before = counters();
    let ready = Arc::new(Barrier::new(many));
    let said = Arc::new(Mutex::new(BTreeMap::<String, usize>::new()));
    let senders: Vec<_> = (0..many)
        .map(|_| {
            let (ready, said) = (ready.clone(), said.clone());
            thread::spawn(move || {
                ready.wait();
                let since = Instant::now();
                let what = match TcpStream::connect(("127.0.0.1", port)) {
                    Err(error) => format!("connect: {:?}", error.kind()),
                    Ok(mut stream) => {
                        let late = if since.elapsed() > Duration::from_millis(900) {
                            " late"
                        } else {
                            ""
                        };
                        let wrote = stream.write_all(&[b'x'; 600]).map_err(|e| e.kind());
                        if hangs_up {
                            format!("connected{late}, wrote {wrote:?}")
                        } else {
                            let long = Some(Duration::from_secs(40));
                            stream.set_read_timeout(long).unwrap();
                            let heard = stream.read(&mut [0; 9]).map_err(|e| e.kind());
                            format!("connected{late}, wrote {wrote:?}, heard {heard:?}")
                        }
                    }
                };
                *said.lock().unwrap().entry(what).or_insert(0) += 1;
            })
        })
        .collect();
    let whole = Arc::new(AtomicUsize::new(0));
    let taken = runtime.block_on(async {
        tokio::time::sleep(still).await;
        let mut taken = 0;
        let patience = Duration::from_secs(20);
        while let Ok(Ok((stream, _))) =
            tokio::time::timeout(patience, listener.accept()).await
        {
            taken += 1;
            let whole = whole.clone();
            let mut stream = stream.into_std().unwrap();
            stream.set_nonblocking(false).unwrap();
            thread::spawn(move || {
                let mut bytes = [0; 600];
                if stream.read_exact(&mut bytes).is_ok() {
                    whole.fetch_add(1, Ordering::SeqCst);
                    let _ = stream.write_all(b"yes");
                }
            });
        }
        taken
    });
    for sender in senders {
        sender.join().unwrap();
    }
    println!(
        "QUEUE {length:?}, {many} at once, hang up {hangs_up}, nobody takes them for {still:?}: \
         taken {taken}, whole {}",
        whole.load(Ordering::SeqCst)
    );
    println!("  QUEUE senders: {:?}", said.lock().unwrap());
    println!("  QUEUE before {before}");
    println!("  QUEUE after  {}", counters());
}

#[test]
fn many_senders_on_a_queue_that_is_full() {
    for length in [None, Some(1024)] {
        for hangs_up in [true, false] {
            one(length, 400, hangs_up, Duration::from_millis(1500));
        }
    }
    one(None, 400, true, Duration::from_secs(8));
}
