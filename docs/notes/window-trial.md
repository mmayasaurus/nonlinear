# The window: what a trial of Tauri 2.13 showed

The window of Nonlinear will be a Tauri app that shows a page from our own server on `127.0.0.1`. The documentation leaves several things open, so a throwaway app tried them on 2026-12-26: macOS 26.4.1 on an Apple M5 Pro, Rust 1.101.0, tauri 2.13.1, wry 0.58.2, tao 0.38.0, a release build with the feature `custom-protocol`, as the real app will be built. Each answer says whether it was **seen** in the trial, **read** in the documentation or the source, or is **not known yet**.

Nobody sat at the Mac. So clicks and keys were caused **from inside the app**: the same action that the red button, a menu key or the Dock sends, or a key event made by the app itself. Where that isn't enough, the point is in the list at the end.

"Our policy" is the Content-Security-Policy planned for the server: `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; connect-src 'self'; worker-src 'self'; frame-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`.

## What follows for Nonlinear

1. **Every window is built with four settings** (the second needs macOS 14): `incognito(true)`, `background_throttling(Disabled)`, `disable_drag_drop_handler()`, and a key script for the main frame only. Without the first, the sixth window stops everything. Without the second, a window that is hidden, or only covered by another program, stands still after at most 8 to 9 minutes. Without the third, nothing can be dragged.
2. **Every new window that a page asks for is refused,** and the app opens its own. `NewWindowResponse::Allow` ends the whole app.
3. **"Quit" can only ask first with a method of our own,** `applicationShouldTerminate:`. Tauri's `prevent_exit` doesn't stop `⌘Q`.
4. **No frame ever shows a file that has a script.** A frame can be locked in well, but WebRTC still gets out. Files with scripts are shown as text, as planned.
5. **PDF.js it is.** The Mac's own PDF view can't show a file that was fetched with a key.
6. **React Aria's list stays.** It is fast enough with 5,000 rows, by mouse and by keyboard.
7. **Two licences to know about:** one crate inside the app is MPL-2.0. Tauri itself needs it; it goes along unchanged and is named. PDF.js brings four fonts under the GPL. They are left out.

## The start script and the key

| Question | Answer |
|---|---|
| Does `initialization_script` run before the page's own scripts | **Seen:** yes, before the first script in `<head>`, when the document has no `<head>` yet. Our policy doesn't stop it |
| Only in the main frame | **Seen:** yes. Frames from our address, from `srcdoc` and from `blob:` got nothing, with and without `sandbox`. With `initialization_script_for_all_frames` even a sandboxed frame could read the key |
| Again after a reload | **Seen:** yes, once for each load: reload by the page, reload by the app, another page |
| Can the page take the key and clear it away | **Seen:** yes. The first script takes it and deletes the global. Afterwards it is in no global |
| Does it run at another address too | **Seen:** yes. When the window went to another address, that page could read the key. With a look at `location.origin` first, it couldn't. Tauri's own objects are there in both cases |
| On the page that comes with the app | **Seen:** `tauri://localhost/` gets the script too, and no key, because the address isn't ours |
| When the process of the page dies | **Seen:** the window stays blank if the app has its own `on_web_content_process_terminate`, until it calls `reload()`; then the key is there again. **Read:** without a handler of our own Tauri reloads by itself |

## A page in a sandboxed frame

An attacker's page in `<iframe sandbox="allow-scripts">`. For this the policy was loosened to `frame-src 'self' blob:`. "Outside" was another port on the same Mac that wrote down everything that arrived.

| Question | Answer |
|---|---|
| Read the key | **Seen:** no. The parent, its document, storage, cookies and databases are refused (`SecurityError`), and there is no referrer. Calls to our server arrive with `Origin: null` and without the key, and are refused |
| Call a Tauri command | **Seen:** no. But the frame does see Tauri's entrance, `webkit.messageHandlers.ipc`, and can post to it. What stops it is a secret that only the main frame has. `ipc://localhost/…` answers "Origin header is not a valid URL" |
| Is that a real test | **Seen:** yes. With a right given on purpose, the main page reached a harmless command. Without it, that command and 13 of Tauri and the plugins were refused, also for the main page. One gets past the rights, `plugin:__TAURI_CHANNEL__\|fetch`. **Read:** it hands out channel data, and we have no channels. So the app may never make one. The sandboxed frame tried this call too, and got nowhere: it lacks the secret |
| Send its own frame elsewhere | **Seen:** no. `frame-src` stops `location`, links and `meta refresh` |
| New window, form, the whole window, a download | **Seen:** no, all stopped by the sandbox. With every sandbox right given except `allow-same-origin`, moving the whole window did work, until our `on_navigation` refused it |
| Load or send with `fetch`, pictures, styles, `sendBeacon`, a WebSocket, a worker, frames inside the frame | **Seen:** yes, if the file has no policy of its own. No, if the server sends it with `sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'`, and no from `srcdoc` or `blob:`, which take over the page's policy and so run no script at all |
| WebRTC | **Seen:** it gets out. Packets arrived at another port, both without a policy in the frame and with `default-src 'none'` |
| With our policy as it is | **Seen:** `frame-src 'none'` stops the frame from loading. A `srcdoc` frame appears, and its script doesn't run |

**Seen:** `on_navigation` is also asked about frames, and it gets only the address, not which frame. It is a second wall, and it has to know `about:srcdoc` and `blob:` if there are ever frames.

**Read:** if the app sets no `on_permission_request`, wry says yes when a page asks for the camera or the microphone. We should answer no. What the Mac itself does then wasn't tried.

## Closing, quitting and the Dock

All caused from inside the app.

| What | Which events arrive |
|---|---|
| Red button | **Seen:** `CloseRequested`. With `prevent_close()` and `hide()` the window goes away, the process and the stream go on |
| Last window closed | **Seen:** `ExitRequested` without a code. `prevent_exit()` works here |
| `⌘Q`, and `terminate:`, which "Quit" in the Dock should lead to | **Seen:** only `Exit`, when it is too late. `prevent_exit()` does nothing. **Read:** tao has no `applicationShouldTerminate:` |
| Our own answer to `⌘Q` | **Seen:** a method `applicationShouldTerminate:`, added to tao's delegate while the app runs, is asked by `⌘Q` and by `terminate:`, and "no" keeps the app running. A menu item of our own catches `⌘Q`, but not `terminate:` |
| Click on the Dock icon | **Seen:** `Reopen` with `has_visible_windows`. Our handler called `show()`, and the windows came back |
| `⌘W` | **Seen:** the menu that Tauri makes takes it. With a menu of our own it arrives as `MenuEvent`. That it closes the window in front needs the owner |
| `⌘` and another letter | **Seen:** the page gets the key before the menu does |
| A page asks for a new window, and `on_new_window` answers `Allow` | **Seen:** the whole app ends (`SIGSEGV` in wry) as soon as the new page calls Tauri. The script of the notification plugin does that by itself. `Deny` is safe |
| Two starts at once, with single-instance | **Seen:** the second ends with code 0, the first is told and shows its window |

**Seen:** `set_focus()` doesn't bring the app to the front when it was started by a background process. A start from the Dock or a click on a notice may differ.

## Live changes: how many windows, and for how long

**Seen:** the web view opens at most 6 connections to one address, for all windows together. Each window had one stream and made a normal call every second:

| Windows | One store for all, as Tauri does it | `incognito(true)` for each window |
|---|---|---|
| 1 to 5 | all calls answered, median 2 to 3 ms | not tried |
| 6 | the streams run, and **every other call hangs** | not tried |
| 7 to 10 | the seventh window doesn't even load | 10: all answered, median 2 ms |
| 20 | not tried | all answered, slowest 7 ms |

Pictures and files have to wait in the same way, since they use the same connections. Hiding a window doesn't free its place, closing it does. At the server, the streams of 20 windows were no trouble, so the limit is in the web view.

The ways out, each with 10 windows:

| Way | Works | With our policy | What it costs |
|---|---|---|---|
| A private window each, `incognito(true)` | yes, 20 windows too | yes | one line. Windows can't talk to each other through the browser, which we don't need |
| A store each, `profile_identifier` | yes | yes | a folder on the disk for each |
| WebSocket instead of the stream | yes, 20 windows too | yes, `'self'` covers it | another way in on the server. The key has to be the first message |
| One window holds the stream, `BroadcastChannel` for the others | yes. When that window closed, another took over | yes | more code, and the holder must not freeze |
| `SharedWorker` holds the stream | yes | yes | more code, and the worker needs the key |
| Asking every second | yes | yes | up to a second late |
| Asking with a time limit | **no** | yes | the waiting calls take the 6 places. On a quiet server normal calls waited up to 9.5 of 10 seconds |
| A second port, or `localhost` beside `127.0.0.1` | up to 6 windows. Calls go on, but the seventh window gets no changes | **no** | `connect-src` and the check of `Origin` would have to be loosened |

**Read:** HTTP/2 would send everything over one connection, but no browser speaks it without a certificate.

**Recommended: `incognito(true)` for each window.** It holds with our policy, needs nothing in the page, and leaves nothing on the disk. **Seen:** six private windows took as much memory and time as six that share a store. An ordinary window kept a file on the disk that was allowed to be cached; answers with `no-store` were in neither.

**Seen:** in Playwright's WebKit 27.2, 8 tabs in one context had the same limit: six loaded, and every call hung. With a context for each, all was well. So tests with several windows need a context for each window. Chromium 161 answered every call with 8 tabs in one context.

### For an hour, and out of sight

One change each second, read by `fetch` from `text/event-stream`, one window with `EventSource`.

| Window | What was seen |
|---|---|
| In sight, `fetch` and `EventSource`, 65 minutes | **Seen:** 3,901 of 3,901 changes each, one connection, no break, never more than 0.13 seconds late |
| Hidden, `background_throttling(Disabled)`, 65 minutes | **Seen:** all 3,899, one connection. In 6 of the 64 minutes a change came up to 1 second late, else under 0.1. The Mac was busy with other tests |
| Hidden, covered or minimized, private window, `Disabled`, 32 minutes | **Seen:** all changes, at most 0.1 seconds late |
| Hidden, `Throttle`, 32 minutes | **Seen:** all changes, at most 0.2 seconds late |
| Hidden, with Tauri's default, 65 minutes | **Seen:** normal for 8 minutes. Then the page stands still and wakes for a moment every 4 minutes 20 seconds |
| Minimized, with the default | **Seen:** the same |
| Covered by other programs' windows, with the default | **Seen:** the same, and without the first 8 minutes if it was covered from the start |
| A frozen window comes back | **Seen:** nothing is lost. After 2 seconds it had caught up on all it had missed, with one connection all the time |
| One of two windows closed | **Seen:** its stream ended at once, the others went on |
| Over a sleep of the Mac | **Not known yet**, needs the owner |

- The documentation speaks of about 5 minutes and of windows that are minimized or hidden. A window that is only covered isn't mentioned, and that is an ordinary case.
- While out of sight, the page draws nothing, and its timers can be a second or two late, also with `Disabled`. So no screen may count time by adding up ticks.
- The memory of the app stayed at about 100 MB over the hour.

## Dragging

**Seen:** with Tauri's drop handler on, which is the default, the page gets no drag event at all, neither for cards nor for files. After `disable_drag_drop_handler()` the page gets them: a dropped text, and a dropped file with name and content. These drops were made inside the app, with a pasteboard of its own.

## A list with 5,000 rows

React Aria Components 1.23.0, `GridList` in a `Virtualizer`, in the app's own web view, production build, 1200 × 760. The page's frames come 60 times a second there, although the screen can do 120.

| | One list, 5,000 rows | Board, 5 × 1,000 cards | Board with TanStack Virtual |
|---|---|---|---|
| First paint after the start of the page | 137 ms | 142 to 205 ms | 98 to 199 ms |
| Rows in the page at a time | 27 | 70 | 80 |
| Slowest frame while scrolling, 20 to 900 px a frame | 22 ms | 20 ms | 19 ms |
| Frames over 32 ms, of about 540 | 0; in an earlier run one of 52 ms | 0 | 0 |
| Empty rows while scrolling | 0 | 0 | 0 |
| Slowest frame during a drag | 19 ms | 19 ms | not tried |
| Dropping a card | 21 ms | 23 ms | not tried |
| Memory of the page: at first, right after hard scrolling, calm again | 108, 1307, 346 MB | 128, 361, 135 MB | 91, 262 MB, not tried |

- **Seen:** the memory after long, very fast scrolling is high for a moment and then falls. Worth another look when the real list exists.
- **Seen:** a card dragged from list to list with real key events of the window: Tab, arrows, Enter, Tab, arrows, Enter. Each step is announced ("Started dragging. Press Tab to navigate to a drop target, …", "Drop complete.").
- **Seen:** the same with the mouse in Playwright's WebKit 27.2. The drag in the app was made by a script; a real mouse and VoiceOver need the owner.
- **Seen:** React Aria adds one small `<style>`, and our policy refuses it, which leaves an error in the console. It says only `touch-action`. Its checksum in the policy mends that: `style-src 'self' 'sha256-38RhXrc7EdReTKsOm23ZPOCUgniTUUcjky8QOOrQx6o='`. A new version of React Aria may need a new one.
- **Seen:** `style-src-attr 'unsafe-inline'` isn't needed, neither by React Aria nor by PDF.js.

## PDF

| Question | Answer |
|---|---|
| Does the web view show a PDF by itself, with `frame-src` and `object-src` loosened | **Seen:** yes, in `iframe`, `embed` and `object`, but only from an address that opens without a key. From memory (`blob:`) and in a sandboxed frame it stays empty |
| PDF.js 6.5.438, legacy build, worker from our address, with our policy | **Seen:** works, without one complaint. First page after 0.1 to 0.3 seconds. The text can be selected |
| What it needs | **Seen:** its folders `wasm`, `cmaps`, `iccs`. Without them a JPEG 2000 picture and Japanese text were missing, and only a warning said so |
| Its folder `standard_fonts` | **Seen:** on this Mac PDF.js took the Mac's own fonts for Helvetica, Times and Courier. The four Liberation fonts were never asked for, and without them everything looked the same |
| `'wasm-unsafe-eval'` | **Seen:** only for speed and color profiles. Without it PDF.js takes its slower way, and colors with a profile are a little off |
| A script inside a PDF | **Seen:** nothing of it happened in PDF.js, used as here without its viewer |

A worker follows the policy that came with its own file, so the server has to send the policy with every file.

## A number on the icon, and notices

| Question | Answer |
|---|---|
| `set_badge_count` | **Seen:** the Dock icon says that its label is "3", and none after `None`. How it looks needs the owner |
| A number in the menu bar | **Seen:** made and changed without an error. Whether it shows needs the owner |
| A notice, and a click on it | **Not known yet**, needs the owner. **Read:** the plugin reports a click in Rust with `on_action`. It uses an interface that Apple marks as outdated since macOS 11, and it always says "granted", whatever the owner chose |
| What the plugin does to our page | **Seen:** it puts a script into every page, which calls a command that we don't allow. That leaves one error in the console for each load |

The app can speak to `UNUserNotificationCenter` itself instead. That is about 70 lines, and it can ask whether the owner has allowed notices. The prepared app has both.

## `non` inside the app

**Seen:** `externalBin` puts it at `Contents/MacOS/non`, beside the app's own program, without the name of the processor, and signs it. It runs from there, and through a link from another folder. Through the link, `current_exe()` gives the place of the link. The app wasn't put into `/Applications`.

**Seen:** building the bundle needs only `--bundles app`. A disk image wasn't built.

## An app signed with `-`, built again

**Seen:** the identity of such an app is the checksum of that one build (`designated => cdhash H"…"`). Any change gives a new identity; the same source, built twice, gave the same one. **Read:** Apple writes that the Mac can't keep track of such an app from one version to the next, and asks again for protected things such as the microphone (technical note TN3127). So we have to expect new questions after each update.

**Not known yet:** which of the three really ask again: notices, start at login, Keychain. Point 6 below. **Read:** the autostart plugin writes a file into `~/Library/LaunchAgents` that names the path, not the identity. The newer way of the Mac, `SMAppService`, isn't offered by the plugin.

## Licences

`cargo deny check licenses` over a project with tauri and the six plugins:

| What | Licence | Where |
|---|---|---|
| `option-ext` 0.2.0, needed by `dirs`, needed by tauri itself | MPL-2.0 | **inside the app** |
| `cssparser`, `cssparser-macros`, `dtoa-short`, `selectors` | MPL-2.0 | only help to build |
| `target-lexicon` 0.13.5 | Apache-2.0 WITH LLVM-exception | only on Linux. The one crate that our `deny.toml` refuses today |
| Four Liberation fonts in PDF.js's `standard_fonts` | GPL-2.0 with exceptions | would be inside the app. The package says Apache-2.0, so a check of packages doesn't see it |

Everything else that ends up inside has at least one licence from our list. MPL-2.0 asks that the source of that one crate stays available, also when we ship it unchanged.

## Five minutes with the owner

The prepared app and a script `trial` lie in the owner's trial folder, not in the repository. One command for each point. The window says what to click, and the app writes down what it saw.

| | Command | Look for |
|---|---|---|
| 1 | `./trial 1` | Red button, Dock, `⌘W`, `⌘Q`, Quit in the Dock: the window comes back from the Dock, and `⌘Q` asks first |
| 2 | `./trial 2` | Put the Mac to sleep for two minutes: after waking, the number goes on by itself |
| 3 | `./trial 3` | Drag a card with the mouse, scroll with the track pad, drop a file, then VoiceOver: it moves smoothly, and VoiceOver says where the card is |
| 4 | `./trial 4` | Allow notices, click both: "notice_clicked" appears twice |
| 5 | `./trial 5` | A red 3 on the Dock icon, and a 3 in the menu bar |
| 6 | `./trial 6`, quit, then `./trial 6b` | A second build in the same place: does the Mac ask again for notices, start at login and the Keychain? At the end, the last two buttons take everything back |

## Two crashes below Tauri, and two ways out of a page

Found on 2026-12-26 in a review of the app, with the versions above and objc2-web-kit 0.3.2. **Nobody has told the authors of these crates yet.** Each point says what the app does about it.

**A script in a page can end the whole app.** Each of these panics in a call from the Mac, and the process ends with signal 6.

| What | Where | What the app does |
|---|---|---|
| `webkit.messageHandlers.ipc.postMessage(undefined)`, in any page and any frame | **Seen:** objc2-web-kit, `src/generated/WKScriptMessage.rs`, line 25. `body` is said to be always there, and WebKit gives nothing for `undefined`. wry asks for it for each message (`wry_web_view_delegate.rs`, line 45) | It takes the entrance `ipc` away from every window, so there is no `webkit` in any page |
| `window.open()` in a window that is on no screen, which only a hidden one is | **Seen:** wry 0.58.2, `src/wkwebview/class/wry_web_view_ui_delegate.rs`, line 193: `current_window.screen().unwrap()`. It comes before the app is asked whether the new window may open | It sets `javaScriptCanOpenWindowsAutomatically` to no. With a click the crash is still there, and a hidden window gets none |

**A script in a page can send something to another computer,** and neither our policy nor `on_navigation` is asked.

| What | What the app does |
|---|---|
| WebRTC: a server of the page's choice gets a name and a password in the first packet. **Seen:** `webrtc 'block'` in the policy changed nothing | A script in all frames takes `RTCPeerConnection` away, and WebKit's switch `PeerConnectionEnabled` is off |
| `preconnect`, `dns-prefetch`, and any link that a script clicks: WebKit connects ahead of time, and with `https` the name of the host stands in the first words. The name can be anything | WebKit's switches `LinkPreconnect`, `LinkPreconnectEarlyHintsEnabled` and `LinkDNSPrefetchEnabled` are off. **Apple documents none of these switches.** Beside them each window has a list of what a page may load (`WKContentRuleList`, which is documented). **Seen:** with the list alone, `preconnect` reaches nobody, and a link that a script clicks still does. So it takes both. The list compares the whole text of an address. **Seen:** `http://127.0.0.1:1@word.localhost/` begins like ours and got past it, until the rule went up to the slash behind the port |
| The same on other versions of macOS | **Read** in WebKit's source: `LinkDNSPrefetchEnabled` is there in 7622 to 7624 only, and this Mac has 7624. In 7621 and from 7625 on, WebKit looks names up without a switch, and asks the list first. **Not known yet:** a lookup itself, which no trial could show. A try fails if one of the other three is missing |

## Not tried

Sleep of the Mac, log out and in, a real mouse and VoiceOver, a notice, the login item and the Keychain, the app in `/Applications`, a downloaded copy of the app, a JBIG2 picture and a protected PDF, `mailto:` and other addresses that open programs, and other versions of macOS. The page process was not stopped with Tauri's own handler in place.
