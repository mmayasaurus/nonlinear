//! A watch belongs to one open tab. Send only a number, including after
//! lost events. The next comparison asks Git for the whole list again.

use std::collections::HashSet;
use std::convert::Infallible;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::{Duration, Instant};

use axum::response::{Response, sse::Event};
use futures_util::stream;
use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use tokio::sync::mpsc;

use crate::door::{App, blocking};
use crate::git::Git;
use crate::listen::Link;
use crate::refusal::Refusal;
use crate::{live, watch, work};

/// Changes that come so close together are one.
const QUIET: Duration = Duration::from_millis(300);

pub(crate) async fn follow(
    app: &Arc<App>,
    n: &str,
    query: Option<&str>,
    link: Option<&Link>,
) -> Result<Response, Refusal> {
    let id = query
        .and_then(|q| q.strip_prefix("issue="))
        .ok_or_else(super::missing)?
        .to_owned();
    let n = n.to_owned();
    let place = live::place(&app.live, link)?;
    // Filter known build folders before they can fill the queue.
    let ignored = Arc::new(Mutex::new((Instant::now(), HashSet::<PathBuf>::new())));
    let known = Arc::clone(&ignored);
    let (send, receive) = mpsc::channel(8192);
    let asking = Arc::clone(app);
    let (watcher, root, apart) = blocking(move || {
        let root = super::folder(&asking, &id, &n)?;
        let top = root.path().to_owned();
        let remembered = asking.settings.watching.remembered;
        let mut forget = Instant::now() + remembered;
        let mut watcher = RecommendedWatcher::new(
            move |mut event: notify::Result<notify::Event>| {
                if let Ok(event) = &mut event {
                    let mut cache = known.lock().unwrap_or_else(PoisonError::into_inner);
                    let (cleared, known) = &mut *cache;
                    if event.need_rescan()
                        || Instant::now() >= forget
                        || event.paths.iter().any(|path| {
                            path.ends_with(".gitignore")
                                || path.ends_with(".git/index")
                                || (!path.starts_with(&top) && path.ends_with("index"))
                                || path.ends_with(".git/info/exclude")
                        })
                    {
                        known.clear();
                        *cleared = Instant::now();
                        forget = *cleared + remembered;
                    }
                    if !event.need_rescan() {
                        event.paths.retain(|path| {
                            !path.strip_prefix(&top).is_ok_and(|name| {
                                name.ancestors().any(|folder| known.contains(folder))
                            })
                        });
                        if event.paths.is_empty() {
                            return;
                        }
                    }
                }
                // Never hold up the system: if there is no room, that says enough.
                let _ = send.try_send(event);
            },
            watch::watch_config(),
        )
        .map_err(|_| Refusal::invalid("Can’t watch this folder for changes. Try again later."))?;
        watcher
            .watch(root.path(), RecursiveMode::Recursive)
            .map_err(|_| {
                Refusal::invalid(
                    "Can’t start watching this folder. Check the folder and try again.",
                )
            })?;
        // A commit in a worktree changes nothing in its folder: git notes it beside the
        // repository. That place is watched by itself, without what is below it.
        let how = &asking.settings.watching;
        let git = Git {
            program: &how.git,
            patience: how.patience,
            worktree: root.path(),
        };
        let apart = git
            .read(
                &["rev-parse", "--absolute-git-dir"],
                4096,
                Instant::now() + how.patience,
            )
            .and_then(|said| String::from_utf8(said).ok())
            .and_then(|said| Path::new(said.trim_end_matches('\n')).canonicalize().ok())
            .filter(|place| !place.starts_with(root.path()));
        if let Some(place) = &apart {
            let _ = watcher.watch(place, RecursiveMode::NonRecursive);
        }
        root.check().map_err(|_| super::unavailable())?;
        Ok::<_, Refusal>((watcher, Arc::new(root), apart))
    })
    .await??;
    let start = (Arc::clone(app), watcher, root, receive, place, 0_u64);
    let messages = stream::unfold(
        start,
        move |(app, watcher, root, mut receive, place, number)| {
            let apart = apart.clone();
            let ignored = Arc::clone(&ignored);
            async move {
                // The first message closes the gap between opening the page and starting the watch.
                if number != 0 {
                    let mut pause = QUIET;
                    loop {
                        let first = tokio::select! {
                            () = app.live.over() => return None,
                            first = receive.recv() => first?,
                        };
                        tokio::time::sleep(pause).await;
                        let mut files = HashSet::new();
                        let mut all = receive.capacity() == 0;
                        for event in std::iter::once(first)
                            .chain(std::iter::from_fn(|| receive.try_recv().ok()))
                        {
                            let Ok(event) = event else { return None };
                            all |= event.need_rescan();
                            for path in event.paths {
                                let Ok(name) = path.strip_prefix(root.path()) else {
                                    all |=
                                        apart.as_ref().is_some_and(|place| path.starts_with(place));
                                    continue;
                                };
                                if name.as_os_str().is_empty() || name.starts_with(".git") {
                                    all = true;
                                } else if work::can_count(name) {
                                    files.insert(name.to_owned());
                                }
                            }
                        }
                        if files.is_empty() {
                            if all {
                                break;
                            }
                            continue;
                        }
                        let asked = Instant::now();
                        let how = app.settings.watching.clone();
                        let folder = Arc::clone(&root);
                        let found = blocking(move || {
                            let git = Git {
                                program: &how.git,
                                patience: how.patience,
                                worktree: folder.path(),
                            };
                            work::judge(
                                folder.path(),
                                &git,
                                files.into_iter().collect(),
                                how.looks_up,
                            )
                        })
                        .await
                        .ok()?;
                        let Ok(found) = found else { break };
                        {
                            // The rules can change while git is answering.
                            let mut cache = ignored.lock().unwrap_or_else(PoisonError::into_inner);
                            if cache.0 <= asked {
                                cache.1.extend(found.apart);
                            }
                        }
                        if all || found.real_work || found.unclear {
                            break;
                        }
                        // A slow repository is asked less often.
                        pause = QUIET.max(asked.elapsed() * 3);
                    }
                }
                let event = Event::default().data(number.to_string());
                Some((
                    Ok::<_, Infallible>(event),
                    (app, watcher, root, receive, place, number + 1),
                ))
            }
        },
    );
    live::response(app, messages)
}
