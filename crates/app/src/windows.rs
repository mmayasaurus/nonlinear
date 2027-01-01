//! Every window of the app is made here, in `build`, and nowhere else. `tests/rules.rs` sees to
//! that. What stands there was tried out: see docs/notes/window-trial.md.

use nonlinear_server::Log;
use serde_json::json;
use tauri::utils::config::BackgroundThrottlingPolicy;
use tauri::webview::{NewWindowResponse, PermissionResponse};
use tauri::{
    AppHandle, LogicalSize, Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
};

use crate::address::Ours;
use crate::mac;
use crate::problem::{Problem, WayOut};
use crate::region::Region;

/// Where the pages are that come with the app.
const PROBLEM: &str = "problem.html";
/// Only in an app that `scripts/build-app.sh` made: see `has_licenses`.
const LICENSES: &str = "licenses.html";
/// As Tauri gives them.
const OWN: &str = "tauri://localhost/";

/// How big the page is, without the bar above it.
const USUAL: LogicalSize<f64> = LogicalSize::new(1440.0, 900.0);
const LEAST: LogicalSize<f64> = LogicalSize::new(960.0, 640.0);
/// A chat in a window of its own: it begins as small as it can be.
const CHAT: LogicalSize<f64> = LogicalSize::new(620.0, 640.0);
/// Room for that bar.
const BAR: f64 = 40.0;

/// The chat that an address shows on its own: `/chat/12`, whatever stands behind it (`?…` or
/// `#…`), and nothing else that looks like it.
pub fn chat_of(url: &Url) -> Option<u64> {
    let number = url.path().strip_prefix("/chat/")?;
    // The largest number that a page can hold has 16 digits.
    let valid = url.scheme() == "http"
        && !number.starts_with('0')
        && (1..=16).contains(&number.len())
        && number.bytes().all(|byte| byte.is_ascii_digit());
    valid.then(|| number.parse().ok()).flatten()
}

/// Whether two addresses of this run belong to the same chat's own window.
pub fn is_same_chat(ours: Ours, one: &Url, other: &Url) -> bool {
    ours.holds(one)
        && ours.holds(other)
        && chat_of(one).is_some_and(|chat| chat_of(other) == Some(chat))
}

/// The same paths as isAt('/quick') in the page.
pub fn is_quick(url: &Url) -> bool {
    url.path() == "/quick" || url.path().starts_with("/quick/")
}

/// How big a window is at first that shows this address, and how small it can be.
fn sizes_at(url: Option<&Url>) -> (LogicalSize<f64>, LogicalSize<f64>) {
    if url.is_some_and(is_quick) {
        (LogicalSize::new(640., 156.), LogicalSize::new(320., 80.))
    } else if url.and_then(chat_of).is_some() {
        (CHAT, CHAT)
    } else {
        (USUAL, LEAST)
    }
}

/// What a window shows.
pub enum Shows {
    /// Our own page, from the server, beginning at this address.
    Page {
        ours: Ours,
        key: String,
        /// Where this Mac is, if it says so.
        region: Option<Region>,
        url: Url,
    },
    /// The page that needs no server. It tells the app which button was pressed.
    Problem {
        problem: Problem,
        pressed: Box<dyn Fn(WayOut) + Send>,
    },
    /// The licenses of everything that is inside.
    Licenses,
}

impl Shows {
    /// Where it begins.
    fn start(&self) -> WebviewUrl {
        match self {
            Shows::Page { url, .. } => WebviewUrl::External(url.clone()),
            Shows::Problem { .. } => WebviewUrl::App(PROBLEM.into()),
            Shows::Licenses => WebviewUrl::App(LICENSES.into()),
        }
    }

    /// How big it is at first, and how small it can be.
    fn sizes(&self) -> (LogicalSize<f64>, LogicalSize<f64>) {
        match self {
            Shows::Page { url, .. } => sizes_at(Some(url)),
            Shows::Problem { .. } | Shows::Licenses => sizes_at(None),
        }
    }

    /// What runs before anything of the page does.
    fn script(&self) -> String {
        let own = match self {
            Shows::Page {
                ours,
                key,
                region,
                url,
            } => {
                let mut own = key_script(*ours, key, region.as_ref());
                if is_quick(url) {
                    own.push_str(QUICK_ACTIONS);
                }
                #[cfg(feature = "trial")]
                let own = format!("{own}\n{}", crate::trial::WHAT_THE_PAGE_TAKES);
                own
            }
            Shows::Problem { problem, .. } => problem.script(),
            Shows::Licenses => String::new(),
        };
        format!("{NO_WAY_BACK}{own}")
    }

    /// Whether the window may go to an address. It is asked about each one, whoever wants to
    /// go there: the page, a link, a frame or the app itself.
    fn may_go(&self, url: &Url) -> bool {
        match self {
            Shows::Page {
                ours, url: start, ..
            } => ours.holds(url) && is_quick(start) == is_quick(url),
            Shows::Problem { pressed, .. } => {
                if let Some(way) = WayOut::of(url) {
                    pressed(way);
                }
                url.as_str() == format!("{OWN}{PROBLEM}")
            }
            Shows::Licenses => url.as_str().split('#').next() == Some(&format!("{OWN}{LICENSES}")),
        }
    }
}

/// Runs in every page of the app. In the Mac's web view Backspace goes back to the page before,
/// unless somebody types. That would take away what is on the screen, and what isn't saved.
///
/// It listens last, so that a page can still use the key.
const NO_WAY_BACK: &str = "\
addEventListener('keydown', (event) => {
  if (event.key !== 'Backspace') return
  const at = event.composedPath()[0]
  const other = ['button', 'checkbox', 'color', 'file', 'image', 'radio', 'range', 'reset', 'submit']
  const field = at instanceof HTMLTextAreaElement ||
    (at instanceof HTMLInputElement && !other.includes(at.type))
  const types = at instanceof HTMLElement && at.isContentEditable
  if (!types && !(field && !at.readOnly && !at.disabled)) event.preventDefault()
});
";

/// Runs in every page and every frame, also in empty ones, and so it has no key in it. WebRTC can
/// call any address, and asks the page's policy about none. `mac::close_off` turns it off as well,
/// with a switch that Apple doesn't document. This holds without that.
const NO_CALLS_ELSEWHERE: &str = "\
for (const name of ['RTCPeerConnection', 'webkitRTCPeerConnection']) delete window[name]";

/// Gives the page its key, and the Mac's region if there is one. Each can be taken once, and
/// whoever takes it is the page's own first script, because nothing runs before that one.
///
/// Tauri runs this in the main frame only. It looks at the address all the same: if anything
/// ever gets the window to another page, that one finds nothing here.
fn key_script(ours: Ours, key: &str, region: Option<&Region>) -> String {
    let (origin, key) = (json!(ours.origin()), json!(key));
    let region = region.map_or(String::new(), |region| {
        format!("  give('givenRegion', {})\n", json!(region.as_str()))
    });
    format!(
        "(() => {{
  if (window !== window.top || location.origin !== {origin}) return
  const give = (name, what) => Object.defineProperty(window, name, {{
    configurable: true,
    get() {{
      delete window[name]
      return what
    }},
  }})
  give('givenKey', {key})
{region}}})()"
    )
}

/// Whether the page with the licenses is inside. A build for tests can do without it, and one to
/// be used can't be made without it: see build.rs.
pub fn has_licenses(app: &AppHandle) -> bool {
    app.asset_resolver().get(LICENSES.into()).is_some()
}

/// Makes a window. It isn't in sight yet: whoever asked for it shows it when it is in its
/// place.
pub fn build(
    app: &AppHandle,
    label: &str,
    shows: Shows,
    log: &Log,
) -> tauri::Result<WebviewWindow> {
    let (usual, least) = shows.sizes();
    let mut script = shows.script();
    if crate::pages::has_our_page(label) {
        let number = crate::pages::more_window(label).map_or(0, |(_, id)| id);
        // WebKit won't close a window that wasn't opened by a script. Like Quick Add,
        // ask for the red button without loading a page or waiting for the server.
        script.push_str("\nwindow.close = () => location.assign('/window/close');");
        script.push_str(&format!("\nwindow.givenWindow = {number};"));
    }
    let mut window = WebviewWindowBuilder::new(app, label, shows.start())
        .title("Nonlinear")
        .inner_size(usual.width, usual.height)
        .min_inner_size(least.width, least.height)
        .prevent_overflow()
        .visible(false)
        // All windows that share a store have 6 connections to us together, and each window
        // follows the changes over one of them. The sixth window would stop everything.
        .incognito(true)
        // Else the Mac lets a window stand still that is hidden, or behind another program's.
        .background_throttling(BackgroundThrottlingPolicy::Disabled)
        // Else the page hears nothing of what is dragged, not even its own cards.
        .disable_drag_drop_handler()
        // In the main frame only.
        .initialization_script(script);
    let quick = label.starts_with(crate::pages::QUICK);
    if quick {
        window = window
            .title("Quick Add")
            .decorations(false)
            .always_on_top(true)
            .resizable(false);
    }
    if mac::stands("script") {
        window = window.initialization_script_for_all_frames(NO_CALLS_ELSEWHERE);
    }
    let app = app.clone();
    let label = label.to_owned();
    let window = window
        // `Allow` would end the whole app.
        .on_new_window(|_, _| NewWindowResponse::Deny)
        // Without an answer of ours, the camera and the microphone are allowed.
        .on_permission_request(|_, _| PermissionResponse::Deny)
        .on_download(|_, _| false)
        .on_navigation(move |url| {
            if !shows.may_go(url) {
                return false;
            }
            if (quick && matches!(url.path(), "/quick/hide" | "/quick/fit"))
                || url.path() == "/window/close"
            {
                if let Some(window) = app.get_webview_window(&label) {
                    if url.path() != "/quick/fit" {
                        let _ = window.close();
                    } else if let Some(height) = url.query().and_then(|n| n.parse().ok()) {
                        let _ = mac::place_quick(&window, Some(height));
                    }
                }
                return false;
            }
            true
        })
        .build()?;
    mac::close_off(&window, log.clone())?;
    Ok(window)
}

// Like buttons on the problem page, these work without the server. Neither address loads.
const QUICK_ACTIONS: &str = r"
addEventListener('keydown', event => {
  // Esc also works while the page waits for its first answer.
  if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('.quick-window')) {
    location.assign('/quick/hide')
  }
})
addEventListener('nonlinear:hide-quick', event => {
  event.preventDefault()
  location.assign('/quick/hide')
})
addEventListener('nonlinear:quick-height', event => {
  if (Number.isInteger(event.detail)) location.assign('/quick/fit?' + event.detail)
})
";

/// Gives a window the usual size if it is smaller than one can be. The owner can't make it so, but
/// the file that remembers its size may say anything, and without a size it would be in sight
/// and nobody would see it. A chat in a window of its own can be smaller than the others, also
/// after it was hidden and brought back.
pub fn mend_its_size(window: &WebviewWindow) -> tauri::Result<()> {
    // A page that didn't load has no address. Its window has to come into sight all the same.
    if window.label().starts_with(crate::pages::QUICK) {
        return Ok(());
    }
    let (usual, least) = sizes_at(window.url().ok().as_ref());
    let size: LogicalSize<f64> = window.inner_size()?.to_logical(window.scale_factor()?);
    // Half a point can get lost on the way.
    if size.width + 1.0 > least.width && size.height + 1.0 > least.height {
        return Ok(());
    }
    let mut new = usual;
    if let Some(screen) = window.current_monitor()?.or(window.primary_monitor()?) {
        let room = screen.work_area().size.to_logical(screen.scale_factor());
        new = LogicalSize::new(new.width.min(room.width), new.height.min(room.height - BAR));
    }
    window.set_size(new)?;
    window.center()
}

#[cfg(test)]
#[path = "windows_tests.rs"]
mod windows_tests;
