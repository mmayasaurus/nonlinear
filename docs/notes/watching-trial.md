# The browser for agents: which engine

2027-01-01, macOS 27.3.1, objc2-web-kit 0.3.2, compared with Tauri 2.13.1 and wry 0.58.2. For Tasks 1b and 4b of [Watching agents](../superpowers/plans/2026-12-29-watching-agents.md), which follows this note.

**The choice: WebKit's view, made by ourselves, with a gate that speaks SOCKS, a list that names no address, and an exception for pages without `https`.**

| Part | What it rests on |
|---|---|
| A view of our own | **Seen:** a page finds no entrance, every question of a page comes to us, and presses and typing work, also hidden |
| The SOCKS gate | **Seen:** everything that is loaded by a name goes through it, with the storage's own word each time |
| The list without any address | **Seen:** nothing reaches `localhost`, any way to write `127.0.0.1`, or this Mac's own IPv4 and IPv6 addresses |
| The exception for `http` | **Seen:** refused without one, and the narrow one is enough (`NSAllowsArbitraryLoadsInWebContent`) |

**The gate and the list are shown, on 2027-01-01 at 20:01.** So Tasks 2 to 5 can be built for websites. For people they open only after the attack and the owner's second yes (Task 6).

**Seen** means in the trial app's three runs of that day (19:38, 19:50 and 20:01), in the try named in `code`. **Seen here** is without a window. **Read** is in the source or on a page named here.

## Why not the others

- **Tauri's `add_child`. Seen:** its entrance and four names of it are in every page. `webkit.messageHandlers.ipc.postMessage(undefined)`, which any website can say, ends the whole app. That is a mistake in `objc2-web-kit` (`WKScriptMessage.rs`, line 25), not in the trial.
- **wry's `build_as_child`. Seen:** no entrance, but full screen is on, also in frames. **Read:** it opens the Mac's own window for a file field, answers no dialog, and knows no password for a proxy. We would replace all of its answers and keep only the frame.
- **Chrome beside the app** isn't needed, because presses work.

## 1. The gate and the list

**Two walls that don't overlap.** A name goes to the gate, which looks it up. An address written as a number goes past every gate, so the list refuses it.

**Seen for names** (`gate-and-list`, `gate-and-list-https`): all kinds of loading of made-up websites went through, and nothing beside. Also this Mac's own name, and a name without a dot. All 86 and 93 connections brought the word. With CONNECT it came only after a 407.

**Seen for numbers:** without the list, `localhost`, `127.0.0.1`, `127.1`, `[::1]` and `[::ffff:127.0.0.1]` are reached past the gate by everything. With it nothing is, nor by `2130706433`, `someone@127.0.0.1` or wide digits. An app at `127.0.0.1` reaches its own port and no other. `0.0.0.0` WebKit stops itself ([bug 275224](https://bugs.webkit.org/show_bug.cgi?id=275224), **read**).

### This Mac's own addresses

It has a private IPv4 and a **public** IPv6 address, so a list of private ranges wouldn't do. Ours refuses every number, in two forms. When this Mac changes its network, nothing in it has to change.

**Seen** (`gate-own-addresses`, 20:01). A server at each address counted how many kinds of loading arrived:

| Address | Without the list | With it | Without it again | With a yes for the IPv6 address and one port |
|---|---|---|---|---|
| Public IPv6 | 19 | 0 | 19 | 19 |
| Private IPv4 | 19 | 0 | 19 | 0 |

With that yes, another port of the same address still got nothing. Nobody had to allow anything. At 19:50 neither address had answered at first, and why isn't known. That is why the rounds without the list stand around the one with it.

**A yes** is one line more in the list of one storage, for one address and port. For a device in the network it ends when the network changes, because the same number is another device elsewhere. **The tick "It may load from my own network"** lifts the private numbers, and this Mac's own are among them, so that one list does name them and is made anew with each network.

### The rest

| Question | Answer |
|---|---|
| WebRTC | **Seen:** 5 packets past the gate. None with `PeerConnectionEnabled` off |
| WebTransport | **Switched off, with `WebTransportEnabled`.** **Seen:** then neither a page nor a worker has it, so there is nothing to ask for. Left on, it is a matter of luck: 2 packets went past the gate at 19:50, none at 20:01, and 8 without any gate. We don't know what decides that. It is on by itself |
| Connecting ahead of time | **Seen:** past the gate, and not with `LinkPreconnect` and `LinkPreconnectEarlyHintsEnabled` off. `LinkDNSPrefetchEnabled` no longer exists |
| Fetching pages ahead (`speculationrules`) | **Not known.** WebKit has it on by itself, but the trial's page never got it to fetch anything, not even from an allowed site. So it is switched off as well (`SpeculationRulesPrefetchEnabled`), and Task 4 tries it |
| Is a name looked up beside the gate | **Not known.** The Mac's log didn't show WebKit's look-ups even without a gate |
| The gate is gone | **Seen:** nothing goes past it |
| Ten tabs of one website | **Seen:** 6 open streams, with our gate and without it. It is WebKit's limit for one host and one storage with http/1.1. Ten websites, or ten storages, all go on |
| Two storages | **Seen:** no shared cookie, each its own word, and "Forget" leaves no folder |
| Time Machine | **Seen:** it takes the storage's folder along. Marked by us, the folder stays out, and its page goes on and keeps its data |
| A gate for a storage in use | **Read:** open connections kept the old way ([bug 316948](https://bugs.webkit.org/show_bug.cgi?id=316948)), so the gate comes before the first page |
| A proxy of the Mac | **Not known** |

## 2. Presses, typing and reading

**Seen,** in front, behind and hidden: buttons, links, é, 漢 and 🙂, Backspace, passwords, rich text, ⌘ keys, a file field, a frame of another address. All count as real. No window has to come to the front.

| What didn't go as hoped | What it is | What the plan does |
|---|---|---|
| The mouse before a press (hover) | **Read:** WebKit tells a page about the mouse only if its window is in front (`WebFrame.cpp`). **Seen:** 4 of 4 movements arrived in front, none in a hidden window | No command for it at first. The reading says that something is hidden, and the agent presses or uses Tab. Later it could work while the window is in front |
| Enter in a hidden window | The trial's mistake: it looked too early, because a hidden page tells us late. **Seen** since | Nothing. A test covers it |
| A password field | **Seen:** keys reached it 6 of 6 times at 19:38 and 19:50, and not at 20:01, in front and hidden. Why isn't known. So this isn't the Mac keeping programs out | The rule has to be ours: an agent's typing into a website's password field is refused before any key is sent. The owner types there by hand |
| An open list | **Seen:** it is a menu of the Mac over everything, and our answer didn't reach the page | An agent never presses a list. The reading names the choices, and typing takes one, which works (**seen**) |
| A page takes the keys from our field | **Seen:** by putting the focus into its own field. Not by loading, nor by asking for its window | The window refuses, which works (**seen**). A refusal by the view would be too late. An agent can press and type in the page while the owner's field keeps the keys, and no letter lands there (**seen**, `type-beside`) |

- **Reading goes by a message. Seen:** a script that the app starts leaves a trace of a press in the page (`hasBeenActive`). A script of ours that asks the app what to do reads the page and leaves none.
- **A press of an agent is a real leave. Seen:** the page can change the clipboard and open a window.
- **A page can tell an agent's press from a hand:** `buttons` is 0 while it is down. We don't hide that.
- **Pictures of a hidden page** show the page of now (**seen**). Its timers go slower.
- **Not tried:** dragging.

## 3. What could end the app or cover the bar

**Seen,** and the app went on each time: a thousand dialogs, a script that never ends, a page whose process ends, a window 100,000 wide, full screen, holding the pointer, addresses for other programs. A page finds no camera in this app.

## 4. The address and new windows

- **The bar follows the last page that really began. Seen:** the view's own address already names the next site while the old page is in sight.
- Letters that only look alike come as `xn--…`. A view of our own can take ⌘L before the page (**seen**).
- **A window in a press** opens, also half a second later. It knows its page, both can talk, and we hear when it closes, so a sign-in's small window can work. A window without a press can be held back and shown later, still knowing its page (**seen**). WebKit tells them apart by `_isUserInitiated`, which Apple doesn't document.

## 5. Passkeys by QR code

`webauthn-authenticator-rs` 0.6.3 with `cable`. **Seen on 2027-01-01, with an iPhone of the owner's:** it made a passkey for our page and signed in with it, and the signature was right. **So Task 4b can be built.**

| Try | Phone found over Bluetooth, after the code was shown | The answer, after the code was shown |
|---|---|---|
| "Make one and sign in": make it | 6.2 seconds | 11.5 seconds: made, and our page accepted it |
| The same: sign in with a second code | 9.6 seconds | 12.6 seconds: signed in |
| "Only ask" | 12.3 seconds | 26.5 seconds: `Unknown` |

Most of the time until the phone is found goes into scanning. From then on the connection stood within two seconds.

- **What `Unknown` means, read** (`src/cable/tunnel.rs`, `recv`): a message came that is no answer of the phone's, such as the one that closes the connection. The library doesn't tell them apart. The run fits that: after "waiting for the phone" it never came to "Processing", which stands before each real answer. A phone that says that it has no passkey gives `Ctap2NoCredentials` instead. There was none to offer in that try, so an iPhone probably just closes the connection then, and it may do the same after "Cancel". The words for it mustn't claim to know which.

- **State, read:** released 2026-12-10, last change 2026-12-29. Its page says: "This implementation is incomplete, and has not been reviewed for cryptographic security."
- **License and packages, seen here:** MPL-2.0, which we allow. 48 packages are new to us, all with a license on our list. No OpenSSL on a Mac.
- **Addresses, read** (`src/cable/tunnel.rs`): `cable.ua5v.com` (Google) and `cable.auth.com` (Apple). The phone picks, and can name others by number. Those are refused.
- **Bluetooth, read:** needs `NSBluetoothAlwaysUsageDescription`.

## The pictures

The boxes that the owner saw were the refused pictures. The allowed ones were 1 × 1. **Seen** since: every allowed picture loaded at 200 × 120, and every refused one reported an error and no size.

## How to run it

In `/Volumes/GameDev/nonlinear-builds/web-trial-src`, outside the repository. Only servers on this Mac are called.

- **`./trial.sh`**: all tries. **`./trial.sh NAME`**: one of them. The output is kept as `run-TIME.txt`, pictures in `pictures/`.
- **`./trial.sh real`**: 40 seconds, one press and one letter of the owner.
- **`open PasskeyTrial.app`**: "Only ask" leaves nothing behind. "Make one and sign in" leaves a passkey "localhost" to delete afterwards.

## What stays open, and who can close it

| Open | Who |
|---|---|
| Passkeys with an Android phone, at a public page, and without Bluetooth | The builder of Task 4b. The security of the library's part for phones has not been reviewed by anybody, as its makers say |
| How a press of ours differs from a hand | The owner, one press and one letter: `./trial.sh real`. Nothing waits for it |
| Websites for people | The owner's second yes, after Task 6 |
| An hour hidden, covered or minimized, VoiceOver, the strip `pane` above a site, a proxy of the Mac, fetching ahead | Whoever builds Tasks 3a and 4 |
| Is a name looked up beside the gate | Not known how. The Mac's log doesn't show it |
| Another device in the home network | The builder of Task 3b, with a device of the owner's. The list refuses its address by the same form as this Mac's |
