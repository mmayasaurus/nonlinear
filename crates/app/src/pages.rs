//! What our own page hears from the app: an event in the window. Nothing comes back but whether
//! somebody took it, and no page can call the app.

use std::sync::mpsc;
use std::time::Duration;

use serde_json::{Value, json};
use tauri::{AppHandle, Manager, WebviewWindow};

use crate::notices::Page;

/// What the label of a window with our page begins with. A number follows, because no two
/// windows ever have the same one. Only of a page's first window the place is remembered.
pub const PAGE: &str = "page-";
pub const QUICK: &str = "quick-";
pub const MORE: &str = "more-";
/// The window on a copy of a backup that is looked into. The port of its server follows.
pub const COPY: &str = "copy-";
pub const PRACTICE: &str = "practice-";

// An old window with unsaved work may outlive its server. Keep the number on
// disk, but give the new window a different label until the app quits.
pub fn more_label(start: u64, id: u32) -> String {
    let label = format!("{MORE}{}", id - 1);
    if start == 1 {
        label
    } else {
        format!("{label}-{start}")
    }
}

pub fn more_window(label: &str) -> Option<(u64, u32)> {
    let rest = label.strip_prefix(MORE)?;
    let (index, start) = rest.split_once('-').unwrap_or((rest, "1"));
    Some((
        start.parse().ok()?,
        index.parse::<u32>().ok()?.checked_add(1)?,
    ))
}

/// How long a page has to say that it took something.
pub(crate) const TO_TAKE_IT: Duration = Duration::from_secs(5);

pub fn is_ours(label: &str) -> bool {
    label.starts_with(PAGE) || label.starts_with(MORE)
}

/// Ask every window that can hold a draft before quitting or going back.
pub fn can_edit(label: &str) -> bool {
    is_ours(label) || label.starts_with(PRACTICE) || label.starts_with(QUICK)
}

/// Every window that shows our page, including one looking into a backup.
pub fn has_our_page(label: &str) -> bool {
    can_edit(label) || label.starts_with(COPY)
}

/// Never on the main thread.
pub struct Pages {
    pub app: AppHandle,
}

impl Pages {
    fn matching(&self, counts: fn(&str) -> bool) -> impl Iterator<Item = WebviewWindow> {
        let windows = self.app.webview_windows().into_iter();
        windows
            .filter(move |(label, _)| counts(label))
            .map(|(_, window)| window)
    }

    fn all(&self) -> impl Iterator<Item = WebviewWindow> {
        self.matching(is_ours)
    }

    /// The one that gets the keys. While another program is in front, none does.
    fn in_front(&self, counts: fn(&str) -> bool) -> Option<WebviewWindow> {
        self.matching(counts)
            .find(|window| window.is_focused().unwrap_or(false))
    }

    /// Tells whichever window of our page is in front, including one looking into a backup.
    pub fn tell_any_in_front(&self, event: &str, detail: &Value) -> bool {
        let Some(window) = self.in_front(has_our_page) else {
            return false;
        };
        tell(&window, event, detail)
    }
}

/// True if the page called `preventDefault`.
pub(crate) fn saying(event: &str, detail: &Value) -> String {
    let what = json!({ "cancelable": true, "detail": detail });
    format!(
        "!window.dispatchEvent(new CustomEvent({}, {what}))",
        json!(event)
    )
}

fn tell(window: &WebviewWindow, event: &str, detail: &Value) -> bool {
    let (say, said) = mpsc::channel();
    let asked = window.eval_with_callback(saying(event, detail), move |answer| {
        let _ = say.send(answer == "true");
    });
    asked.is_ok() && said.recv_timeout(TO_TAKE_IT).unwrap_or(false)
}

impl Page for Pages {
    fn is_in_front(&self) -> bool {
        self.in_front(is_ours).is_some()
    }

    fn tell_the_front(&self, event: &str, detail: &Value) -> bool {
        let Some(window) = self.in_front(is_ours) else {
            return false;
        };
        tell(&window, event, detail)
    }

    fn tell_all(&self, event: &str, detail: &Value) {
        for window in self.all() {
            let _ = window.eval(saying(event, detail));
        }
    }
}
