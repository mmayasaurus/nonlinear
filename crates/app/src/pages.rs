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
pub const MORE: &str = "more-";

/// How long a page has to say that it took something.
const TO_TAKE_IT: Duration = Duration::from_secs(5);

pub fn is_ours(label: &str) -> bool {
    label.starts_with(PAGE) || label.starts_with(MORE)
}

/// Never on the main thread.
pub struct Pages {
    pub app: AppHandle,
}

impl Pages {
    fn all(&self) -> impl Iterator<Item = WebviewWindow> {
        let windows = self.app.webview_windows().into_iter();
        windows
            .filter(|(label, _)| is_ours(label))
            .map(|(_, window)| window)
    }

    /// The one that gets the keys. While another program is in front, none does.
    fn in_front(&self) -> Option<WebviewWindow> {
        self.all()
            .find(|window| window.is_focused().unwrap_or(false))
    }
}

/// True if the page called `preventDefault`.
fn saying(event: &str, detail: &Value) -> String {
    let what = json!({ "cancelable": true, "detail": detail });
    format!(
        "!window.dispatchEvent(new CustomEvent({}, {what}))",
        json!(event)
    )
}

impl Page for Pages {
    fn is_in_front(&self) -> bool {
        self.in_front().is_some()
    }

    fn tell_the_front(&self, event: &str, detail: &Value) -> bool {
        let Some(window) = self.in_front() else {
            return false;
        };
        let (say, said) = mpsc::channel();
        let asked = window.eval_with_callback(saying(event, detail), move |answer| {
            let _ = say.send(answer == "true");
        });
        asked.is_ok() && said.recv_timeout(TO_TAKE_IT).unwrap_or(false)
    }

    fn tell_all(&self, event: &str, detail: &Value) {
        for window in self.all() {
            let _ = window.eval(saying(event, detail));
        }
    }
}
