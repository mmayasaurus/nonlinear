# Stage 14: add-ons and their marketplace. Short design and Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner can customize Nonlinear with add-ons, ask an agent to build one from plain words, and find or share add-ons through a public list with no server of the makers.

**Architecture:** An add-on starts as a code-free pack of files, and can grow a fenced piece in the window, a fenced worker in the background, or a new AI service or program. Pieces run in a sandboxed frame on a second local port and talk to our page only by typed messages, reusing stage 9e's rights and stage 1b's window walls. Workers run inside a fence (WebAssembly first, or an isolated process on this Mac if the trial favors it), and a public GitHub repository plus GitHub Pages serve both the in-app browser and the website without any server of ours.

**Tech Stack:** That of 1b, stage 2 (phone and walks), stage 4 (looks and views), stage 6 and 12b (chats in a project), stage 9e (public API, `Reach`, `look_through`, `small_things`, `from_browser`), stage 11 (command pane, file fence), stage 13 (`SETTINGS` table), Tools and skills (tool hub and skills library), and OpenRouter (other services and programs). Reuses `flate2` 1.1.11 (already in `Cargo.lock`) for deterministic `.nladdon` files. New, only if Task 1's trial approves it: `wasmtime` `(look up: current wasmtime version on crates.io, its license and transitive licenses against deny.toml, its WASI Preview 2, fuel, and memory-limit APIs, and macOS release binary size)` and a small JavaScript-in-WebAssembly guest runner `(look up: whether an MIT or Apache-2.0 QuickJS-in-WebAssembly runner such as Javy or ComponentizeJS fits Nonlinear's license list and size budget)`.

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, sections 2.1 and 2.13 (stage 14), and what the owner asked for on 2026-12-27 (AO1 to AO18, N1 to N4). This stage is an extra after everything else, and nothing waits for it. Two small parts (named places in the window and code-free packs) can land early and are useful by themselves.

**In plain words, for the owner:** an add-on is a small extra you put into Nonlinear to make it work your way. The simplest kind has no code at all: a pack of colors, icons, fonts, views, templates, rules, and skills that you share as one file. Bigger add-ons can add a new page, a tab beside an agent, a badge on issues, a shortcut in `⌘K`, a file viewer, or a helper that watches what happens and gives your agents new tools. The main way to get one is to tell an agent what you want and watch it appear beside your chat. Every add-on starts inside a fence, shows in plain words what it wants before you press install, and lets you untick any right you do not want to give. You can browse and share add-ons through a free list hosted on GitHub, or add a private list of your own.

## What the owner gets

- **Packs without code** (ready early): colors, icons, fonts, saved views, templates, ways of working, rules, automations, and skills bundled together with a name and a picture.
- **Pieces of the window:** a page of its own, a tab beside an agent, a tile on a dashboard, a badge on an issue, an entry in `⌘K` with a key, a button, a slash command in a chat, a viewer for a kind of file, and a page of settings. All wear your theme and font automatically.
- **Something that works by itself:** hears what happens (an issue is done, an agent asks), looks things up, changes issues you allow, can hold back a step ("Not yet, because ..."), and gives your agents a tool.
- **A new AI program or service** plugged right into AI accounts.
- **"Make me an add-on":** you describe what you want in plain words, an agent builds it in a folder of its own, and the live result stands beside the chat and updates as the agent works.
- **Fenced at first, honest before the press:** every right stands in plain English ("Reads issues in the projects you pick", "Talks to api.weather.gov", "Reads the folder ~/Recipes") with a tick box you can turn off. "Full access" is there too for your own add-ons or makers you trust.
- **Safe updates and easy recovery:** an update that asks for more rights waits for your yes. A broken or slow add-on is stopped and named without hurting Nonlinear. "Start without add-ons" is always there if nothing opens. Taking an add-on off asks whether to put its settings and data in the trash.
- **Anywhere they come from, including the phone:** install from a folder on this Mac, a `.nladdon` file, a GitHub address, another person's share, an organization's "Everybody gets this one" (which each person can turn off), or "Browse add-ons". Window pieces that say so work on your phone too, while background workers run on your Mac.
- **A free marketplace with no server of ours:** "Browse add-ons" in the app and a matching static website on GitHub Pages read the same public repository. "Share with everybody" packs your add-on, scans it for secrets and private words, puts it in a release on your own GitHub, and opens a request for the list. A program at GitHub checks each version automatically, and a blocklist turns off any add-on that turns out bad. You can add other lists or remove ours.

**It works when:**

1. You install a pack without code from one file, tick only the pieces you want, and its theme, views, and rules appear without running a single script.
2. You say in plain words what you want in "Make me an add-on", an agent builds it, you see it update live beside the chat, and you turn it on with one press.
3. You untick a right (such as a web address or project) before installing an add-on, and it still opens cleanly and tells you what is turned off instead of crashing.
4. A hostile add-on tries to read the window's key, another add-on's data, a folder you did not pick, or an address not on its list, and every attempt fails.
5. You publish your own add-on with "Share with everybody", the automatic check passes it, it appears on the website and in "Browse add-ons", and putting a test add-on on the blocklist turns it off at once in the app.

## The words

- **Add-on:** an extra you add to Nonlinear. We use "add-on" and not "plug-in" because "plug-in" already means what Claude Code, Codex, and the others call theirs on "Tools and skills".
- **Pack:** an add-on made only of files and settings, with no program code in it.
- **Piece:** the visual part of an add-on that appears inside Nonlinear's window.
- **Worker:** the background part of an add-on that runs by itself to watch events, check steps, or offer tools to agents.
- **Description file (`addon.json`):** the small JSON (plain-text structured data) file inside every add-on that lists its name, picture, rights, and where its pieces hang.
- **Fence:** the wall around an add-on that blocks every file, web address, and Nonlinear call except the ones you ticked.
- **Full access:** a setting you can turn on for an add-on you trust, lifting its worker fence so it can do everything on this Mac that you can.
- **Slot:** a named place in Nonlinear's window (such as the sidebar, an issue row, or a tab beside an agent) where an add-on can hang a piece.
- **Frame (`iframe`):** a sealed box inside a web page that shows another page without letting the two reach into each other's memory or page elements.
- **Origin:** the scheme, host, and port of a web address (such as `http://127.0.0.1:4123`); browsers keep pages from two different origins apart.
- **Content Security Policy (CSP):** the rule list a server sends with a page telling the browser which addresses that page may load or call.
- **WebAssembly:** a way to run small programs inside a closed box that can touch nothing outside the exact calls the host hands it.
- **List:** a public catalog of add-ons stored as static JSON files in a GitHub repository, with no server of ours.
- **Fingerprint:** a SHA-256 checksum (a unique 64-character code computed from every byte of a file) that changes if even one byte is altered.
- **Blocklist:** a small file fetched beside a list that names add-ons found to be harmful so the app turns them off and tells you why.

## What was decided, and why

### What others do (looked up on 2026-12-27)

| | What an add-on can add | Where it runs | What it may do |
|---|---|---|---|
| **Paseo** | Pages, sidebar views, tabs, file viewers, `⌘K` entries with keys, slash commands, composer controls, buttons, badges, settings, themes, chat rows, notices, hooks before/after agent actions, tools, whole agent programs | Half in the app, half in a process beside the server (TypeScript) | Everything ("trusted, unsandboxed code"). Marketplace is static JSON over HTTPS with no Paseo server |
| **Obsidian** | Much | In the app | Everything the app may; off at first ("Restricted mode"). Started with `community-plugins.json` and makers' GitHub Releases; added website and automatic checks in 2026 |
| **VS Code** | Very much | Separate process | Everything the app may; asks once if you trust the maker |
| **Raycast** | Commands with a page | Separate process per part | Fixed app calls, open files and network |
| **Figma** | Tools for a drawing | No browser APIs; UI in a frame, messages only | Only what it is handed; internet hosts must stand in its description |
| **Zed** | Languages, themes, more | WebAssembly (`wasmtime`) | List of rights that the person can make smaller |

**What we take:** Paseo's list of places and static JSON list protocol, Obsidian's GitHub-Releases distribution and 2026 lesson (automatic checks from day one), and Figma's plus Zed's fence (fenced by default, narrowable rights, with "Full access" as an honest choice). GitHub Pages is free for public repositories up to about 100 GB a month and 1 GB for the site, and files in GitHub Releases have no bandwidth limit (not for shops or paid services).

### 1. The fence, for both halves

**How Nonlinear keeps strangers out today** (verified in the codebase):
- `crates/server/src/auth.rs`: `at_the_right_door` accepts only `Host` matching `127.0.0.1:<port>` or `localhost:<port>`; `from` checks `Origin` and `Sec-Fetch-Site` and marks anything from another origin (including `null` or another port) as `Source::Elsewhere`; `judge` refuses every `(_, Elsewhere, _)` before checking keys.
- `crates/server/src/pages.rs`: `POLICY` sets `default-src 'none'`, `frame-src 'none'` (stage 8 opens only `http://127.0.0.1:<port>/frame`), `frame-ancestors 'none'`, and `Cross-Origin-Resource-Policy: same-origin`.
- `crates/app/src/windows.rs`: every window is built in `build` (`WebviewWindowBuilder::new`). `key_script` runs via `.initialization_script` (main frame only) and checks that it is the top frame and on our own origin before giving `givenKey` and `givenRegion` (`Region::of` in `crates/app/src/region.rs`). `NO_CALLS_ELSEWHERE` runs in every frame (`initialization_script_for_all_frames`) and strips WebRTC (a browser feature for direct peer-to-peer network connections). `Shows::may_go` checks `Ours::holds` (`crates/app/src/address.rs`).
- `crates/app/src/mac.rs`: `close_off` removes Tauri's `ipc` handler, sets `setJavaScriptCanOpenWindowsAutomatically(false)`, disables the four undocumented WebKit switches (`SWITCHED_OFF`), and attaches `LIST`, which blocks all `http(s)://` and `ws(s)://` except `^http://127\.0\.0\.1:[0-9]+/`.
- Stage 8 uses a sandboxed frame for canvas screens and a keyless window for "Try it". Stage 11 uses a separate local origin for the running app view and puts every right/program confirmation in the command pane (`crates/app/src/pane.rs`, `web/pane/`).

**Half 1: the piece in the window (reusing our existing walls).**
- **Second loopback (local-only) port:** when at least one window add-on is enabled, `nonlinear-server` binds a second listener on `127.0.0.1` (`addon_port`, OS-chosen, via `crates/server/src/addons/serve.rs`, new). It serves ONLY verified add-on files under `/addon/<id>/<sha8>/...` and our shared UI kit under `/kit/` (built from `web/src/parts/` and `web/src/theme/`, N3). It serves no API, takes no key, and rejects any path outside those two prefixes. When no window add-on is enabled (or in "Start without add-ons"), it does not listen at all.
- **Why this fits every existing wall:** `mac::LIST` already allows `^http://127\.0\.0\.1:[0-9]+/` and blocks all external web addresses, so `mac::LIST`, `SWITCHED_OFF`, `NO_CALLS_ELSEWHERE`, and `key_script` do not weaken by one bit. `auth::from` on the main port already marks `http://127.0.0.1:<addon_port>` as `Source::Elsewhere`, so a frame can never call the main server directly.
- **Two narrow changes to the walls:**
  1. `POLICY` in `crates/server/src/pages.rs` adds `http://127.0.0.1:<addon_port>/addon/` to `frame-src` only when `addon_port` is active.
  2. `Shows::Page` in `crates/app/src/windows.rs` takes `addons: Option<Ours>` so `Shows::may_go` allows sub-frame loads under `http://127.0.0.1:<addon_port>/addon/`, while the add-on server sends `Content-Security-Policy: frame-ancestors http://127.0.0.1:<main_port>; ...` so top-level navigation to an add-on page is refused.
- **Sandboxed frame and no direct internet:** every heavy piece mounts inside `<iframe sandbox="allow-scripts">` (no `allow-same-origin`, no `allow-top-navigation`, no `allow-popups`, no `allow-forms`, no `allow-modals`). Each frame gets an opaque origin, so two add-ons cannot read each other's page elements (DOM) or browser storage. Its CSP pins `script-src`, `style-src`, `img-src`, and `font-src` to its own `/addon/<id>/<sha8>/` prefix plus `/kit/`, with `connect-src 'none'` (tested in WebKit in Task 1). All web requests go by message to Nonlinear's server, which checks the owner's ticked host list using stage 9e's `where_to` and stage 12's `elsewhere::connect`. That way unticking a host works at once and `mac::LIST` stays shut.
- **Typed message bridge (`MessageChannel`):** on load, our host (`web/src/addons/bridge.ts`, new) creates one `MessageChannel` (a private two-ended message pipe between our page and the frame) per frame and transfers `port2` in a single `init` message carrying the slot metadata, granted rights list, locale (`en-<region>`), and the active theme color variables and font tokens from `web/src/theme/`. Every request on the port uses a typed `AddonMessage` (`crates/wire/src/addons.rs`, new). Read/write calls are forwarded to the server as `WindowOp::AddonCall { addon, request }` (new), where the **core** enforces the add-on's `Reach` and rate limit. The window's key never enters the frame.
- **Light slots use zero frames:** issue badges, `⌘K` entries, buttons, slash commands, and table-driven settings rows are plain data declared in `addon.json` or updated by the worker, rendered by our own React parts (`Flag`, `Button`, `MenuItem`, `SettingsLine`) through `<Words>`. That keeps 5,000-issue lists fast and natively readable by VoiceOver.
- **Anti-spoofing chrome:** every `<AddonFrame>` (new) draws a non-removable top bar ("By `<add-on name>`" with its icon and a menu to turn it off or open its settings) outside the frame. Permission sheets and "Full access" prompts live in the command pane (or Mac's `mac::ask`), never inside a page an add-on could imitate.

**Half 2: the worker that runs by itself (WebAssembly vs OS process).**

| Way | For | Against |
|---|---|---|
| **WebAssembly (`wasmtime`, Zed's way)** | True capability box: zero syscalls except host functions we hand it; exact CPU fuel and memory caps (`StoreLimits`); millisecond starts (beats the 2 s hook rule); cross-platform (helps stage 15 Windows) | Adds a large crate and build time; agents writing JS/TS in "Make me an add-on" need a small JS-in-Wasm guest runner shipped with the app; cannot run other Mac CLIs |
| **Separate OS process with a 9e key, in `sandbox-exec`** | Zero new compiler crate; reuses stage 9e's `/api/1/...` API and keys directly; `sandbox-exec` is already used in `calls_nobody` tests; can run any local tool | Apple has deprecated `sandbox-exec` `(look up: current macOS status of sandbox-exec on macOS 14 through the newest macOS release, and whether Seatbelt deny-default file and loopback-only network profiles still work)`; macOS-only; needs a local runtime (Node/binary) unless bundled; harder to cap CPU/RAM cleanly |

**What to try first, and what decides it:** try **WebAssembly (`wasmtime` + one bundled JS-in-Wasm runner for JS workers, plus direct `.wasm` components)** first in Task 1, measured side-by-side against a `sandbox-exec` process. WebAssembly wins for fenced workers if all five pass:
1. `cargo deny check` passes with zero license exceptions beyond `deny.toml` and zero open advisories.
2. Finished Mac app size grows by less than 25 MB.
3. A small JS worker cold-starts in under 150 ms and handles a warm event in under 20 ms.
4. An infinite loop and a 1 GB memory allocation are both stopped within 100 ms with no effect on Nonlinear.
5. A marker file outside ticked folders and an undeclared network host both stay unreachable.

If WebAssembly fails any of those five, fenced workers use the `sandbox-exec` process runner (with `process_group(0)`, RSS/CPU watchdog, `Reach`-checked 9e key, and Nonlinear's host-checked fetch proxy). In either case, **"Full access"** workers and **Kind 4 AI programs** run as OS processes (confirmed in the command pane or `mac::ask`), because the owner explicitly asked to lift the fence or start an external program.

### 2. What an add-on may ask for

Every right builds directly on stage 9e's `Reach { teams: Teams, may: BTreeSet<May> }` and `/api/1/...` API. Stage 14 extends `Reach` with `projects: Projects` (new: `All | Only(BTreeSet<i64>)`, defaulting to `All` so all stage 9e code keeps working unchanged) so the owner can narrow an add-on to chosen projects. **Every row can be unticked** before install or later on the add-on's page. `GET /api/1/me` and the frame's `init` message tell the add-on which rights are currently ticked; calling an unticked right returns `403` with code `"right_not_granted"` and a plain sentence naming the right.

| Right ID (new) | Words before the press | What it lets through | By which call it goes (9e API and bridge) |
|---|---|---|---|
| `issues.read` | Reads issues in the projects you pick | Issues, comments, relations, statuses, labels, teams, projects, and `changes` within chosen teams and projects (`May::Look`) | `GET /api/1/issues`, `/issues/{id}`, `/{teams,projects,labels,statuses}`, `/changes`; same via `WindowOp::AddonCall` |
| `issues.comment` | Writes comments on issues | Posting comments in chosen teams/projects (`May::Comment`), marked as from this add-on (outside text unless trusted) | `POST /api/1/issues/{id}/comments` |
| `issues.create` | Files new issues | Creating issues in chosen teams/projects (`May::Create`), running duplicate search first | `POST /api/1/issues` |
| `issues.change` | Changes issues | Editing allowed fields with `from` and `to` (`May::Change`), never owner-only fields or trash | `PATCH /api/1/issues/{id}` |
| `files.read` | Reads attached files | Reading attachments on issues within chosen teams/projects (`May::Look`, never by bare hash) | `GET /api/1/files/{number}` |
| `files.attach` | Attaches files to issues | Uploading blobs and attaching them to issues within chosen teams/projects (`May::Attach`) | `PUT /api/1/files` and attach on `POST`/`PATCH` `/api/1/issues` |
| `work.crew` | Works like one of the crew | Claiming, handoffs, proving, checking, asking, learning, finishing, backed by a crew member the owner picks (same as 9e's third level) | `Op::{Claim, Unclaim, Handoff, Prove, Check, Ask, Learn, Done}` via the add-on's crew-backed key |
| `events.hear` | Hears when things happen | Delivers named `v1` events (N2) for chosen teams/projects to the worker, carrying only fields the add-on may read | `GET /api/1/changes?after=N` and worker `on_event` |
| `steps.guard` | Can hold back a step before it finishes | Lets the worker reply `"Allow"` or `"Hold { reason }"` on `v1/before.*` hooks within 2 seconds; timeouts or errors never block agents (`AGENTS.md`) | Worker `on_guard` -> `GuardReply` (new) |
| `agents.tools` | Gives your agents a tool | Registers `<addon>__<action>` tools in the hub (Tools and skills, Part B), split into "Only reads" and "Can change things" (asks in the pane at first) | `non mcp` via `crates/server/src/hub/` -> worker `on_tool` |
| `network:<host>` | Talks to `<host>` (one row per host, e.g. "Talks to api.weather.gov") | Encrypted HTTPS requests only to that exact host, no redirects, no private or cloud-metadata IPs unless owner ticks "Use it anyway" (9e) | Server proxy `addons::fetch` via `where_to` (9e) and `elsewhere::connect` (12); `POST /api/1/addon/fetch` or bridge `fetch` |
| `folder.read:<path>` | Reads the folder `<path>` (one row per folder, confirmed via `Desk::pick_folder`, e.g. `~/Recipes`) | Read-only access inside that folder; symlinks (folder shortcuts) escaping out and `holds_passwords` files (stage 11) are blocked unless ticked | Preopened read-only dir (Wasm) or `sandbox-exec` + `fence`-style path check |
| `folder.write:<path>` | Changes files in `<path>` | Read and write inside that folder, with the same symlink and password-file fence | Preopened read-write dir (Wasm) or `sandbox-exec` + `fence`-style path check |
| `ai.provider` | Adds an AI service or program to AI accounts | Registers a service address or ACP program (the open way AI programs talk to an app); still confirmed in `mac::ask` and gets no existing keys | `OwnerOp::{SaveService, SaveProgram}` (OpenRouter plan, Task 6) |
| `full_access` | Full access: "It can do everything on this Mac that you can." | Lifts the worker's file and network fence (OS process as owner's user); confirmed in the command pane or `mac::ask`. Still never gets `Caller::Window` or Nonlinear's Keychain items | Unfenced OS process + 9e key with chosen `Reach` |

### 3. The description file (`addon.json`)

Every add-on has one `addon.json` at its root (`schema: 1`, JSON, max 128 KB). Paths inside it must be plain relative paths (no `..`, no leading `/`, no symlinks). Here is one whole, small, useful add-on a person could really have:

```json
{
  "schema": 1,
  "id": "due-day-weather",
  "name": "Due-day weather",
  "version": "1.0.0",
  "summary": "Shows the forecast beside issues that have a due date.",
  "icon": "icon.svg",
  "maker": { "name": "maker-a", "url": "https://github.com/maker-a/due-day-weather" },
  "license": "MIT",
  "nonlinear": "1",
  "kinds": ["window", "worker"],
  "phone": true,
  "wants": [
    { "right": "issues.read", "why": "Finds issues that have a due date." },
    { "right": "events.hear", "why": "Refreshes the forecast when a due date changes." },
    { "right": "network:api.weather.gov", "why": "Fetches the forecast for the place you enter." }
  ],
  "places": {
    "pages": [
      { "id": "week", "title": "Week ahead", "place": "addons", "icon": "calendar", "entry": "week.html" }
    ],
    "issue_badges": [
      { "id": "forecast", "title": "Forecast on due day" }
    ],
    "commands": [
      { "id": "refresh", "words": "Refresh due-day weather", "action": "refresh_all" }
    ],
    "settings": [
      { "id": "place", "name": "Latitude and longitude", "about": "Used only to ask api.weather.gov.", "form": "text", "first": "", "why_first": "Empty until you enter a place." },
      { "id": "unit", "name": "Temperature", "about": "Shown on badges and on Week ahead.", "form": { "one_of": ["F", "C"] }, "first": "F", "why_first": "You can switch between F and C at any time." }
    ]
  },
  "worker": {
    "runtime": "wasm",
    "entry": "worker.js",
    "events": ["v1/issue.updated", "v1/issue.created"]
  }
}
```

A **pack without code** leaves out `places` and `worker`, sets `"kinds": ["pack"]`, `"wants": []`, and adds `"pack": { "looks": ["look.json"], "views": ["views.nonlinear-setup"], "rules": ["rules.nonlinear-setup"], "skills": ["skills/review-checklist"] }`.

### 4. The places where something can be hung in (N1)

Audited directly against today's files in `web/src/screens/`:

| Place | File today | Is it a list today? | Smallest change to open it |
|---|---|---|---|
| **Sidebar and pages** | `web/src/screens/all.ts`, `shell/screen.ts`, `shell/sidebar.tsx`, `shell/shell.tsx` | **Yes** (`screens: readonly Line[]`, filtered by `place`) | Add two routes (`/addons` and `/addons/:addon/:view?`, using `:view` because `screen.ts` reserves `:page` for static `pages`) to `all.ts` and `addresses.txt`. Pass optional `addonEntries` into `Sidebar` for a quiet `'addons'` group above `'foot'`. Built-in lines stay untouched |
| **Settings list and search** | `web/src/screens/shell/settings-find.ts`, `settings-side.tsx`, `preferences/settings-search.ts`, `crew/settings-search.ts` | **Yes** (`buildSettingsGroups`, `SettingsSide` takes `groups` and `searchGroups`) | Add `Add-ons` under `Preferences > This Mac` (with cross-links from `Appearance` and `Tools and skills`). Pass an `addonSettingsGroups` list into `SettingsSide` so "Find a setting" and `⌘K` find add-on settings rows (`AddonSettingRow`, new, matching stage 13's `SettingRow` form) |
| **`⌘K` command menu and shortcuts** | `web/src/screens/command/commands.tsx`, `command-menu.tsx`, `web/src/keys.ts` | **Half** (`CommandMenu` takes `groups: readonly CommandGroup[]`, `stillTrue` and `arrange` already work on any list; `keys.ts` is closed) | Append an add-ons `CommandGroup` into `groups` (mutating actions get `changes: true`). In `keys.ts`, let `readKey` accept optional `extra?: readonly AddonBinding[]` (new) checked **after** `taken` and built-in `bindings` so no add-on can steal built-in keys |
| **Row and card of an issue** | `web/src/screens/issues/row.tsx` (`RowInside`, `CardInside`, `Facts`, `cardLook`) | **No** (hardcoded JSX) | Add one `useSlot('issue.badges', { issue })` anchor in `Facts` (declarative pills only, max 2 per row at first, rendered with `Words`) and include badge texts in `cardLook` so keyboard navigation stays exact |
| **Issue page (header, menu, panels, facts)** | `web/src/screens/issue/issue-page.tsx`, `menu.tsx`, `facts.tsx` | **No** (hardcoded JSX) | Add four `useSlot` anchors: `issue.badges` in `issue-top`, `issue.actions` beside/inside `IssueMenu`, `issue.panels` below `Files` and above `Activity` (keeping the order of `2026-12-28-one-page-several-plans.md`), and `issue.facts` at the end of `<dl className="issue-facts">` |
| **Tab beside an agent** | `web/src/screens/crew/work-strip.tsx` (`WorkStrip`) | **No** (single fixed `<Scroller>`) | Keep `WorkStrip` unchanged when `useSlot('agent.tabs', { crew })` is empty. When non-empty, render `<Segments>` at top: `Work` first, then each add-on tab in `<AddonFrame>` |
| **File viewer** | `web/src/screens/files/file-page.tsx`, `views.tsx`, `kinds.ts` | **No** (`if` chain on `fileKind`) | Keep built-in safe text view for `page` (HTML/SVG) first. Add `useFileViewers(endingOf(name))` for unknown endings or as an opt-in `<Segments>` tab `"Text | <Viewer>"` inside `<AddonFrame>` |
| **Later-stage places** | Dashboards (9b), chat controls beside the text box and `/` slash commands (12a/12b), AI accounts (More AI programs / OpenRouter) | **Lists in their plans** | Wire `dashboard.tiles`, `chat.composer`, `chat.slash`, and `SaveService`/`SaveProgram` when stage 14 lands |

One small module `web/src/addons/slots.ts` (new) owns all slot names and `useSlot`. When no add-on uses a slot, it returns a shared empty array and draws nothing.

### 5. "Make me an add-on" (AO2)

- **The screen (`AddOnMake`):** opens a two-pane screen reusing stage 12b's project chat on the left (using whichever agent/account the owner picks, or their builder from stage 6c) and a live fenced preview (`<AddonFrame>`) on the right.
- **Folder and skill:** pressing "Start building" creates `<data_folder>/addons-dev/<slug>/` (or a folder the owner chooses, such as a git repository) and starts a stage 12b chat there with our bundled skill `build-nonlinear-addon` (new, registered in the Tools and skills library). The skill documents `addon.json`, the named slots, the ready UI kit (`/kit/kit.css`, `/kit/kit.js`), the 9e API, the message bridge, and how to degrade when any right is unticked.
- **Live updates:** `watch.rs` watches the folder (300 ms quiet window, as in stage 11a), runs `addon::check` on each save, reloads the preview frame (target under 500 ms, measured in Task 1), and displays check errors beside the preview.
- **Preview safety:** the preview starts with zero rights ticked. If the agent adds a right to `addon.json`, the preview does not grant it; a bar asks "The agent added: Talks to api.weather.gov. Allow in preview?". Pressing "Use this add-on" opens `AddOnWants` and installs it for real.
- **What `non addon` prints** (exit 0 worked, 1 error, 2 stand down; `--json` for programs):
  - `non addon new <slug> [--kind pack|window|worker|provider] [--dir PATH]` creates a minimal valid starter with zero sample names and prints each created file with one line on what it does:
    ```text
    Created ./addon-a (window)
      addon.json   name, rights, and where its pieces hang
      icon.svg     icon shown in Nonlinear
      page.html    piece shown inside the fenced frame
    Next: edit the files, then run non addon check ./addon-a
    ```
  - `non addon check [PATH]` checks `addon.json`, slot names, right IDs, `look_through` (secrets and private words), static fence rules (no external script/style tags, no undeclared hosts, no symlinks escaping out), and boots the add-on once with all rights and once with **every right unticked**:
    ```text
    ok   addon.json (schema 1, window, 1 right)
    ok   places and rights
    ok   look_through (0 secrets, 0 private words)
    ok   fence check (no external tags or symlinks)
    ok   starts with all rights ticked (42 ms)
    ok   starts with all rights unticked (38 ms)
    Passed all 6 checks.
    ```
    On failure, each broken line prints `fail` with exact file, line, and one-sentence fix, and exits 1.
  - `non addon pack [PATH] [--out FILE] [--entry]` runs `check` first, packs a deterministic gzipped JSONL (one JSON record per line) `.nladdon` file (sorted plain relative paths, zero timestamps, no symlinks, no mode bits, bounded decompression), and prints:
    ```text
    Packed addon-a-1.0.0.nladdon (14 KB, 4 files)
    sha256: 9f86d081...
    Nothing private was found in the packed files.
    ```
    With `--entry`, it also prints the ready JSON for `addons/<owner>/<slug>.json`.

### 6. The list, automatic checks, website, and removal (AO11 to AO18)

- **Repository layout (one list = one public GitHub repository, or any HTTPS static host per AO17):**
  - `list.json` (`schema: 1`, `name`, `description`, `open_to_all: false` until the owner turns it on per AO18, `updated_at`).
  - `addons/<github-owner>/<slug>.json` (one small file per add-on so pull requests never conflict).
  - `icons/<github-owner>/<slug>.<svg|png>` (<= 64 KB, served from the list so browsing never calls makers' servers).
  - `index.json` (built by GitHub Actions from `addons/*/*.json` plus daily stars and release download counts from GitHub's API (AO16), so the app makes one static request and never hits unauthenticated GitHub rate limits. Questions and bug reports go to the maker's own page; there are no ratings or reviews of our own).
  - `blocklist.json` (fetched with `index.json`; each entry has `{ "id": "maker-a/bad-addon", "versions": ["1.0.0"], "sha256": "...", "reason": "...", "since": "2027-01-05" }`).
- **One entry (`addons/maker-a/due-day-weather.json`):**
  ```json
  {
    "schema": 1,
    "id": "maker-a/due-day-weather",
    "name": "Due-day weather",
    "summary": "Shows the forecast beside issues that have a due date.",
    "kinds": ["window", "worker"],
    "phone": true,
    "license": "MIT",
    "icon": "icons/maker-a/due-day-weather.svg",
    "icon_sha256": "3b4c...",
    "maker": { "github": "maker-a", "name": "maker-a", "repo": "https://github.com/maker-a/due-day-weather", "issues": "https://github.com/maker-a/due-day-weather/issues" },
    "reviewed": "auto",
    "first_listed": "2027-01-01",
    "versions": [{
      "version": "1.0.0",
      "nonlinear": "1",
      "url": "https://github.com/maker-a/due-day-weather/releases/download/v1.0.0/due-day-weather-1.0.0.nladdon",
      "sha256": "9f86...",
      "size": 14320,
      "wants": ["issues.read", "events.hear", "network:api.weather.gov"],
      "places": ["pages", "issue_badges", "commands", "settings"],
      "published_at": "2027-01-01T00:00:00Z"
    }]
  }
  ```
- **Automatic check at GitHub (AO15, step by step on every pull request):**
  1. Checks `open_to_all`: if `false`, only the list owner's pull requests pass (AO18). Checks that only `addons/<pr-author>/<slug>.json` (and its icon) changed, `maker.github` equals the pull-request author, `url` belongs to that author's repository, and `reviewed` is `"auto"`.
  2. Downloads the `.nladdon` from `url` (HTTPS only, bounded size) and checks that its SHA-256 and size match the entry exactly.
  3. Unpacks safely and runs `non addon check`: validates schema, confirms `wants` in the entry equals `addon.json` byte-for-byte, and scans every text file with `look_through` for secrets, keys, and local paths.
  4. Runs a headless smoke test against a trap server: starts the add-on with declared rights and with all rights unticked, verifies startup time and memory stay inside caps, and verifies 0 requests to undeclared hosts or the main port.
  5. If all checks pass, auto-merges fenced add-ons with `"Checked by a program, not by a person"` (holding any add-on that requests `full_access` for the list owner's review), rebuilds `index.json` and the static GitHub Pages website (AO13, which can move to a domain of our own later, each page with an `"Open in Nonlinear"` `nonlinear://addon/<list>/<owner>/<slug>` button reusing stage 9e Task 11's `from_browser.rs`), and publishes `(look up: GitHub REST API fields for repository stars and release asset download counts, GITHUB_TOKEN rate limits in GitHub Actions, GitHub's rules for auto-merging pull requests from forks in a public repository, and GitHub Actions minutes limits on public repositories)`.
- **Publishing and removing ("Share with everybody" / "Take it out again", AO14):** packs the add-on, runs `look_through` plus Preferences -> `Never send these`, shows `ShareWithAll` with every file that will become public, and after the owner's press creates the release on the owner's GitHub repo and opens the pull request on the list using the owner's `gh` `(look up: exact flags for gh release create and gh pr create across a fork in the current gh manual)`, or copies the files and opens GitHub in the browser if `gh` is not installed. Taking an add-on out opens a pull request removing its entry.
- **When a bad add-on hits `blocklist.json` (AO15):** the app matches by both `id`+version and `.nladdon` `sha256`, turns the add-on off at once (unmounts frames, kills worker, revokes its 9e key), keeps its data intact, and shows `AddOnTurnedOff` ("`<Name>` was turned off because `<list>` flagged it: `<reason>`") with "Move to trash" and "Turn it back on anyway" (confirmed in the pane, honoring design 2.1 rule 12).

### 7. Updates, recovery, sharing, organizations, and the phone (AO5 to AO9)

- **Updates (AO5):** when a newer version appears in a list, Nonlinear compares its `wants` against the currently granted rights. If it asks for **any** new right, new host, new folder, `full_access`, or a changed tool description, it never updates by itself and waits for `AddOnWants`. If `wants` are the same or narrower, it follows the owner's update setting ("Ask me" at first / "By themselves, if they don't want more than before" / "Never").
- **Broken add-ons and recovery (AO6):** a worker exceeding its CPU/memory cap or a guard hook taking over 2 seconds is stopped, marked "Stopped: `<reason>`" on the Add-ons page with a Restart button, and never slows `non claim` or other screens. "Start without add-ons" is available from the command line (`NONLINEAR_NO_ADDONS=1`), the app menu (restarting without add-ons), and automatically if Nonlinear crashes twice within a minute during startup while add-ons are enabled. Removing an add-on asks whether to put its settings and stored data in the trash too (`TrashKind::AddOn`, new).
- **Sharing and organizations (AO8):** any add-on can be sent as a `.nladdon` file (same look-through and outside-text rules as 9e Task 10d) or shared via stage 9f. In an organization (stage 9f Part 3), admins can mark add-ons in their list as "Everybody gets this one"; each member's Nonlinear shows it clearly, installs packs or offers fenced code add-ons (still showing `AddOnWants` before any right is granted, and never turning on `full_access` silently), and lets each member turn it off at any time.
- **Phone (AO9):** window pieces whose `addon.json` sets `"phone": true` can render inside stage 2's phone app inside the same sandboxed `<iframe sandbox="allow-scripts">` wrapper, reading from the phone's local sealed copy via the message bridge (read-only offline; actions go into stage 2's mail queue if allowed by the phone's level). Background workers always run on the Mac, never on the phone.

### 8. What can come early

1. **Task 2 (Named places and API/event versions, N1 and N2)** can land any time after 1b and 9e Task 2, with zero visible change, so later screens plug into clean slot lists from the start.
2. **Task 3 (Packs without code)** can land right after 9e Task 10d (`small_things.rs`) and 13 Task 1 (`SETTINGS`). Because a pack has zero code, it needs no iframe fence, no worker runtime, and no marketplace, yet already lets the owner bundle and share complete looks, views, templates, rules, and skills.

### The attacks first

| Way | Who could do what | What stops it | What stays possible |
|---|---|---|---|
| **Out of the frame** | An add-on script reaches the window's key, parent DOM, Tauri, or the internet | Separate loopback port (`Source::Elsewhere` on main server), `sandbox="allow-scripts"` (opaque origin), `key_script` main-frame-only, `NO_CALLS_ELSEWHERE`, `mac::LIST`, `removeScriptMessageHandlerForName("ipc")`, `connect-src 'none'` | Using the exact rights the owner ticked over `MessagePort` |
| **Across add-ons** | Add-on A reads Add-on B's settings, data, or DOM | Opaque origins cannot share DOM or browser storage; `addon_data` and `addon_settings` are keyed by `addon_id` on the server; `/addon/<id>/` is checked by `instance_id` | Nothing known |
| **Fake pane or password box** | A piece looks like Nonlinear's own dialog and asks for an API key or a yes | Permanent `<AddonFrame>` bar ("By `<add-on>`") outside the frame; no `allow-modals` or `allow-popups`; real key/permission/Full-access dialogs live in the command pane or `mac::ask` | An owner who ignores the "By `<add-on>`" bar and types a secret into an add-on's own field |
| **Words for agents** | An add-on hides orders in a comment, badge, tool description, or tool output | All add-on text is marked as outside text; tool descriptions are fingerprinted (any change pauses the tool until the owner looks); no add-on text can grant a right | An agent that follows marked outside text anyway |
| **Worker escape** | A fenced worker reads `~/.ssh`, `.env`, or calls a router or cloud metadata IP | Wasm capability box (or `sandbox-exec` + `rustix::fs::getpath` + `holds_passwords`); all web calls go through `where_to` and `elsewhere::connect` with host allowlist and no redirects | With "Full access" ticked, it can do what the owner's Mac user can; the warning says so before the press |
| **Bad update or swapped file** | A maker adds a right in v1.1 or swaps the `.nladdon` file on GitHub | Any new right, host, folder, `full_access`, or tool change waits for `AddOnWants`; SHA-256 fingerprint rejects any changed byte; `blocklist.json` turns bad add-ons off at once | A maker who misuses rights that were already granted, until blocked or noticed |
| **Slow or hanging add-on** | Infinite loop, huge memory, message flood, or hung `before.done` hook | Worker CPU/memory caps, 2 s hard cap on guard hooks (`AGENTS.md`), message rate cap, automatic stop with Restart button, and "Start without add-ons" | Brief slowdown until the cap triggers |

## What can be set

All settings live in `SETTINGS` (`crates/wire/src/settings.rs`, stage 13 Task 1). Money and rights are always in sight, on or off. Every length of time has an end meaning "never" or "for ever" (`None` in code).

| Setting | First choice and why | The others | What can go wrong (shown beside it) | Where, and task |
|---|---|---|---|---|
| Add-ons enabled | **On** (does nothing until you add one) | Off ("Start without add-ons" for this run, or off until turned back on) | "Your installed add-ons stop running until you turn them back on." | Preferences > Add-ons, in sight. Task 3 |
| Add-on rights (each row of `wants`, plus which projects/teams) | **All declared safe rights ticked on `AddOnWants`, `full_access` off**; every row untickable so you give only what you mean | Tick or untick any right, narrow to chosen projects/teams, or turn on **Full access** (in the pane) | At Full access: "It can do everything on this Mac that you can." | `AddOnWants` and each add-on's page, in sight. Task 4 |
| Trust what this add-on writes (for agents) | **No** (outside text, so a stranger's add-on cannot order agents) | Yes, for this add-on | "Your agents treat its comments and tool replies like your own words." | Each add-on's page, in sight. Task 4 |
| Updates for installed add-ons | **Ask me** (nothing changes under your hands) | By themselves, if they don't want more than before / Never | "An add-on can change how it looks or works while you aren't looking." | Preferences > Add-ons, in sight. Task 10 |
| Check lists for new add-ons and the blocklist | **Only when I open Browse add-ons** (no background call to GitHub until you ask) | Once a day / Every so many hours / Never by itself | "GitHub sees your Mac's internet address each time the list is fetched." | Preferences > Add-ons, in sight. Task 10 |
| Add-on lists | **Ours (once opened)**, off until you browse | Add another list / Turn ours off or remove it | "Whoever runs a list decides which add-ons and warnings appear there." | Preferences > Add-ons, in sight. Task 10 |
| Blocklisted add-on override | **Turned off at once** (stops a known bad add-on) | Turn it back on anyway (in the pane, per add-on) | "The list flagged this add-on as harmful. Only turn it on if you checked it yourself." | `AddOnTurnedOff` banner, in sight. Task 10 |
| Organization add-ons ("Everybody gets this one") | **Offered with `AddOnWants`** (each person still sees what it wants and can turn it off) | Turn off any single one / Ignore org add-ons | "Your organization's tools won't appear in your window." | Preferences > Add-ons, in sight. Task 8 |
| Worker memory, storage size, and API calls per minute | **128 MB, 10 MB, 600/min** (keeps Nonlinear fast and disk tidy) | Any number, or **No limit** | "A broken add-on can fill your disk or slow Nonlinear down." | Preferences > Add-ons, folded under More options. Tasks 5, 6 |
| Worker CPU time per call and guard hook timeout | **5 s** per call and **2 s** for guard hooks (matches Nonlinear's 2-second hook rule) | Any number of seconds, or **Never stop by itself** | "A hung add-on can slow Nonlinear down or make agents wait until you stop it." | Preferences > Add-ons, folded under More options. Task 6 |
| Keep trashed add-on data | **For ever** (never lose work; only you empty the trash) | Follows the trash's own clock (stage 13 / design 2.5) | "Its saved settings and data are gone when the trash is emptied." | Preferences > Add-ons, folded. Task 3 |

## What only the owner can decide

| | Recommendation | If you say nothing |
|---|---|---|
| 1. **Where `Add-ons` sits in the left settings list.** It touches themes/views (Preferences) and agent tools (Tools). | Put **Add-ons** under `Preferences > This Mac` (with quiet links from `Appearance` and `Tools and skills`), so someone looking for theme packs finds it beside Appearance and General. Update `2026-12-28-one-page-several-plans.md`. | Under `Preferences > This Mac`. |
| 2. **Run fenced workers in WebAssembly (`wasmtime`) or in `sandbox-exec`?** | Try `wasmtime` + JS-in-Wasm first in Task 1 against the five objective pass/fail bars; fall back to `sandbox-exec` if any bar fails. | As recommended, decided by Task 1's numbers. |
| 3. **When to open the public list to everybody (AO18).** The list stands in your name, and bad submissions must be taken down. | Start with `open_to_all: false` (your own add-ons only). Flip it to `true` only after Task 11's attack passes and you are ready to watch blocklist reports. | Stays `open_to_all: false` (your own only). |
| 4. **Should add-ons asking for `full_access` auto-merge into the public list?** | **No.** Auto-merge fenced add-ons that pass all automated checks; hold any submission asking for `full_access` for your manual review. | Held for manual review. |
| 5. **The drawings** (`AddOns`, `AddOnWants`, `AddOnMake`, `AddOnPage`, `Browse`, `BrowseOne`, `ShareWithAll`, `AddOnTurnedOff`) and the final yes before any stranger's add-on is allowed (Task 11). | Review drawings in two groups (local add-ons first, marketplace second), and give a separate yes after reading Task 11's attack report. | Nothing is built before its drawings; third-party add-ons stay off until Task 11's yes. |

## Try these first

Run in Task 1, on this Mac with made-up data, before any code of Tasks 4 to 10 is written. Write every result in `docs/notes/stage-14-trial.md` (new).

| Question | What to measure | If it fails |
|---|---|---|
| Does `<iframe sandbox="allow-scripts">` (opaque origin) inside Tauri's `WKWebView` load JS/CSS from `http://127.0.0.1:<addon_port>/addon/<id>/` under explicit-URL CSP, pass `MessageChannel`, and stay blocked from `givenKey`, parent DOM, `ipc`, WebRTC, and external hosts under `mac::LIST`? `(look up: current WebKit/Safari CSP3 handling for loading scripts and styles by explicit origin URL inside an iframe with sandbox="allow-scripts" and no allow-same-origin)` | All 10 isolation checks pass; `MessageChannel` round-trip < 5 ms | If opaque-origin CSP blocks relative scripts in WebKit, serve each add-on on its own `127.0.0.1` loopback port with `sandbox="allow-scripts allow-same-origin"` (each port is still its own origin, separate from main port and every other add-on, with storage cleared on close) |
| `wasmtime` + JS-in-Wasm guest runner vs `sandbox-exec` process on macOS arm64 | License check (`cargo deny`), app size delta (< 25 MB), cold start (< 150 ms), warm event (< 20 ms), infinite loop + 1 GB OOM stop (< 100 ms), trap server = 0, outside file unreadable | Fall back to `sandbox-exec` OS process runner (with `process_group(0)`, RSS/CPU watchdog, and server fetch proxy); record why in `stage-14-trial.md` |
| How fast does a piece in `AddOnMake` update after an agent edits a file? | Measure save -> `watch.rs` -> `addon::check` -> frame reload across 20 edits (target < 500 ms) | Lower debounce for `addons-dev/` to 150 ms, or keep frame mounted and hot-swap CSS/data messages while reloading only on JS changes |
| Do `phone: true` pieces work inside stage 2's Home Screen web app on iOS 18.4+ under its CSP? `(look up: whether iOS 18.4 and newer Home Screen web apps allow sandboxed cross-origin or same-origin iframes with MessageChannel under the phone app's CSP)` | Renders a sample piece, passes messages, cannot touch IndexedDB or phone keys | Restrict phone add-ons to light declarative slots (badges, commands, settings) and say so on `AddOnPage` |
| Can a public GitHub Actions workflow check a pull request from a fork, download its release asset, verify SHA-256, run `non addon check`, and update stars + download counts once a day without hitting rate limits? | Dry run on a throwaway public test repo | If fork PR permissions block auto-merge, use a two-workflow pattern (`pull_request` for checks + maintainer-triggered or scheduled `workflow_run` for merge) |

## Global Constraints

Those of `AGENTS.md`, 1b, 9e, 11, 12b, and 13 hold, plus:

- **Costs nothing, no service of the makers.** Zero paid hosting, zero Nonlinear server. Every new web address in code or built binaries gets its line and reason in `docs/addresses.txt` and passes `scripts/check-addresses.sh`.
- **No built-in names.** Tests and starter templates use `agent-a`, `agent-b`, `TST`, `maker-a`, `addon-a`, `addon-b`. `scripts/check-names.sh` and `scripts/check-private.sh` pass on every task.
- **Never block an agent.** Guard hooks (`steps.guard`) finish within 2 seconds and always fail open (exit 0) if a worker hangs, crashes, or Nonlinear is down.
- **Never lose work.** Packed `.nladdon` archives are stored as blobs referenced by a new `FileTable::Addons` entry in `crates/core/src/files.rs` and `crates/core/src/backup_needs.rs` so backups preserve them and only `backup_let_go.rs` ever sweeps emptied blobs. Data-folder additions (`addons`, `addons-dev`) are listed in `ONCE_THERE_IS_ONE` in `crates/core/src/remains.rs` (checked by `crates/server/tests/left.rs`). Uninstalling moves add-ons, settings, and data to the trash (`TrashKind::AddOn`).
- **One `BEGIN IMMEDIATE` transaction with an `events` row** for every install, toggle, right change, setting change, update, blocklist disable, and trash action. List poll times (`last_checked_at`, `etag`) and `addon_data` cache writes are added to the exceptions list in `AGENTS.md`.
- **No weakening of window walls.** `crates/app/tests/rules.rs` stays green: no Tauri commands on our page or add-on frames, no weakening of `mac::LIST`, `SWITCHED_OFF`, `NO_CALLS_ELSEWHERE`, or `key_script`. New page tries go into CI job `page` in `.github/workflows/ci.yml`.
- **Rights enforced in the core, never only in the window.** Every `AddonCall` and `/api/1/...` call checks `Reach` and `AddonRights` inside `crates/core/`. Every `full_access` grant, `ai.provider` registration, or blocklist override is confirmed in the command pane or `mac::ask`.
- **Tables change only by numbered files** (`NNNN_addons.sql`, `NNNN_addon_lists.sql`), numbered when merged. All new wire types carry `#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]` and regenerate `web/src/wire/`.
- **No `fetch` or browser storage in `web/src/screens/` or `web/src/addons/`.** Everything talks to the server through `web/src/store/` with entries in `web/src/store/calls.ts`.
- **Real `gh` is never started by tests.** Publishing tests use a `stand_in` script via `Settings::github`.

## Review Focus

1. **An add-on piece breaks out of its frame** to read `givenKey`, call the main server, open a popup, or leak data over DNS or WebRTC. Pinned by `an_addon_frame_cant_reach_the_key_or_the_internet` (Task 5), `frame_cannot_read_window_key_or_parent_dom` and `frame_cannot_escape_network_or_open_windows` (Task 11).
2. **An add-on reads or alters data outside its ticked projects, folders, or hosts,** or reads another add-on's storage. Pinned by `unticked_right_is_refused_cleanly` (Task 4), `addon_fetch_allows_only_ticked_hosts_and_stops_redirects_and_private_ips` and `addon_folder_fence_stops_symlinks_and_password_files` (Task 6), `addon_cannot_read_or_write_another_addons_data` and `worker_cannot_escape_file_or_network_fence` (Task 11).
3. **An update silently widens rights, or a swapped file slips past the list.** Pinned by `rights_grew_catches_new_right_host_folder_or_changed_tool` (Task 4), `blocklist_turns_off_matching_addon_by_id_or_sha256` (Task 10), `update_that_asks_for_more_waits_for_yes`, `tampered_release_file_fails_fingerprint_check`, and `blocklisted_addon_stops_at_once` (Task 11).
4. **An add-on tricks the owner or an agent** with a fake password/Allow dialog or hidden prompt-injection text. Pinned by `addon_tool_registers_in_hub_and_pauses_on_description_change` (Task 6), `addon_cannot_forge_pane_or_password_prompt` and `addon_words_are_outside_text_for_agents` (Task 11).
5. **A broken or slow add-on freezes Nonlinear or blocks agents,** or locks the owner out at startup. Pinned by `start_without_addons_flag_and_double_crash_fallback` (Task 3), `guard_hook_holds_step_with_reason_and_never_blocks_on_hang_or_crash` and `worker_memory_and_cpu_caps_stop_runaway_cleanly` (Task 6), `runaway_addon_is_stopped_without_hurting_nonlinear` and `start_without_addons_opens_clean_when_all_broken` (Task 11).

## File Structure

```
docs/notes/stage-14-trial.md, stage-14-results.md      trial and attack reports (new)
docs/security/addons.md                                 threat model with test names (new)
docs/mockups/addons.py                                  drawings (new)
crates/wire/src/addons.rs                               manifest, rights, slots, messages, list types (new)
crates/wire/walks/addon-list.json, addon-share.json     guided walks (new)
crates/core/src/addons/                                 mod.rs manifest.rs pack.rs store.rs rights.rs updates.rs lists.rs (new)
crates/core/src/migrations/                             NNNN_addons.sql NNNN_addon_lists.sql (new)
crates/core/skills/build-nonlinear-addon/               bundled agent skill for AO2 (new)
crates/server/src/addons/                               mod.rs serve.rs bridge.rs fetch.rs worker.rs wasm.rs process.rs market.rs publish.rs (new)
crates/server/src/walks/addons.rs                       walk runners (new)
crates/non/src/addon.rs                                 non addon new, check, pack (new)
web/src/addons/                                         slots.ts bridge.ts frame.tsx kit.ts (new)
web/src/screens/addons/                                 AddOns.tsx Wants.tsx Make.tsx Page.tsx Browse.tsx BrowseOne.tsx Share.tsx (new)
addons-list-template/                                   template for the public list repo, Actions workflows, and static site builder (new)
```

## Order and what can run side by side

```
early (after 1b, 9e's 10d, 13's 1):
  2 named places (N1) and event versions (N2)
  3 packs without code, addon.json, Add-ons page, Start without add-ons

stage 14 in full (after 2, 4, 6, 9b, 9e, 9f, 11, 12b, 13, Tools and skills, OpenRouter):
  1 trials and drawings ─┬─ 4 rights, project reach, AddOnWants ─┬─ 5 window pieces, kit, phone ─┐
                         │                                       └─ 6 workers, hooks, tools, AI ─┼─ 7 Make me an add-on
                         │                                                                       ├─ 8 GitHub URL, sharing, orgs
                         └─ 9 list repo, Actions checks, static website ─────────────────────────┴─ 10 Browse, updates, blocklist, Share
                                                                                                            │
                                                                                                   11 the attack, and the proof
```

Shared places (`migrations/`, `crates/wire/src/call.rs`, `crates/server/src/auth.rs`, `web/src/screens/all.ts`, `web/src/keys.ts`) keep one owner at a time per `docs/superpowers/plans/README.md`.

## The walks

Built in Task 10 using stage 2 Task 10b's walk runner (`Connection::AddonList` and `Connection::AddonShare` in `crates/wire/src/settings.rs`, chapter `Tools`):

| Walk | Step | Looked at by | Most likely goes wrong, and what to try first |
|---|---|---|---|
| **`addon-list`** | 1. Paste the list's HTTPS address (e.g. a team or friend's GitHub Pages address) | Fetches `list.json`, checks schema and HTTPS | Private repo or wrong path: needs the public GitHub Pages URL ending in `/` |
| | 2. Review list name, owner, and how many add-ons it holds ("Whoever runs a list decides what appears there") | Your press | |
| | 3. Choose how often to refresh (only when opened, once a day, or never by itself) | Saved | |
| **`addon-share`** | 1. Pick your add-on; Nonlinear runs `pack` and `look_through` | Zero check failures, no unreviewed secrets | A secret or local path was found: click it to take it out |
| | 2. Pick or confirm your public GitHub repository for the release | `gh` sees the repository | Not signed in to `gh`: sign in on AI accounts / Tools first, or use "Copy files and open GitHub" |
| | 3. Review every file that will become public and press "Publish" | Release created and PR opened on the list | Fork missing: Nonlinear forks the list repo under your GitHub first, after showing the command |

**Taking one away:** removing a list stops fetching it and leaves already-installed add-ons working (warning that blocklist updates from that list stop). "Take it out again" opens a PR removing your add-on's entry from the list; your own repository release stays until you delete it on GitHub.

## Drawings to make when its turn comes

Group 1 (local): `AddOns` (installed list, packs, enabled/stopped states, Start without add-ons notice), `AddOnWants` (rights checkboxes, project picker, Full access warning), `AddOnMake` (chat beside live preview, preview rights bar), `AddOnPage` (full page with `"By <add-on>"` bar, plus an issue row with a badge and `WorkStrip` with an add-on tab).
Group 2 (marketplace): `Browse` (cards, "New" mark, stars/downloads, search/filter by kind, "Add another list..."), `BrowseOne` (details, "Checked by a program" vs owner mark, wants preview, Install), `ShareWithAll` (public files preview, look-through results), `AddOnTurnedOff` (blocklist banner and Inbox line).

---

### Task 1: Trials, threat model, and drawings

**Files:** Create: `docs/notes/stage-14-trial.md` (new), `docs/security/addons.md` (new), `docs/mockups/addons.py` (new). Modify: this plan (if a trial changes a choice).

**Interfaces:** None (research, threat model, and mockups only).

- [ ] **Step 1: Read this plan against the code as it is by then,** checking `auth.rs`, `pages.rs`, `windows.rs`, `mac.rs`, `rules.rs`, `reach.rs`, `pane.rs`, `settings.rs`, and `web/src/screens/`. Correct any moved path or renamed symbol in this plan first.
- [ ] **Step 2: Write `docs/security/addons.md`** expanding "The attacks first" so every threat maps to a named test in Task 11. Have an agent of another model family read only the threat model and short design and list any missing attacks; answer each one there.
- [ ] **Step 3: Run all five trials from "Try these first"** in the scratch folder, record exact timings, binary sizes, license outputs, and pass/fail verdicts in `docs/notes/stage-14-trial.md`, and settle whether Task 6 uses `wasmtime` or `sandbox-exec`.
- [ ] **Step 4: Draw Group 1 and Group 2** in `docs/mockups/addons.py`, light and dark, 1440 x 900 and 960 x 640.
- [ ] **Step 5 (owner):** Approve drawings and answer decisions 1 to 5.
- [ ] **Step 6: Commit.** `git commit -m "docs: draw add-ons, write threat model, and record trials"`

*End state you can try:* a verified trial report settling the frame and worker design, plus approved mockups.

---

### Task 2: Named places in the window and versioned events (N1, N2) *(can come early)*

**Files:** Create: `web/src/addons/slots.ts` (new), `web/src/addons/slots.test.ts` (new), `crates/core/src/event_version.rs` (new). Modify: `web/src/screens/all.ts`, `web/src/screens/addresses.txt`, `web/src/screens/shell/screen.ts`, `web/src/screens/shell/sidebar.tsx`, `web/src/screens/shell/shell.tsx`, `web/src/screens/shell/settings-side.tsx`, `web/src/screens/shell/settings-find.ts`, `web/src/screens/command/commands.tsx`, `web/src/keys.ts`, `web/src/screens/issues/row.tsx`, `web/src/screens/issue/issue-page.tsx`, `web/src/screens/issue/menu.tsx`, `web/src/screens/issue/facts.tsx`, `web/src/screens/crew/work-strip.tsx`, `web/src/screens/files/file-page.tsx`, `crates/core/src/events.rs`. Test: `web/src/addons/slots.test.ts` (new), `crates/core/tests/event_version.rs` (new).

**Needs:** 1b (shell, screens, `keys.ts`).

**Interfaces:**
- **Consumes:** `Line`, `Screen`, `Sidebar`, `SettingsSide`, `CommandMenu`, `readKey`, `taken`, `RowInside`, `cardLook`, `IssuePage`, `WorkStrip`, `FilePage`.
- **Produces (all new):**
  - `export type SlotName = 'sidebar' | 'issue.badges' | 'issue.actions' | 'issue.panels' | 'issue.facts' | 'agent.tabs' | 'file.viewers' | 'commands' | 'settings' | 'dashboard.tiles' | 'chat.composer' | 'chat.slash'`
  - `export function useSlot<K extends SlotName>(slot: K, ctx: SlotContext[K]): readonly SlotItem[K][]`
  - `export interface AddonBinding { id: string; area: 'anywhere' | 'issue'; keys: readonly string[] }` accepted as optional `extra` in `readKey` (`web/src/keys.ts`)
  - `pub const API_VERSION: u32 = 1;` and `pub const V1_EVENTS: &[(&str, &str)]` (mapping stable `v1/...` names to internal `events.kind` values in `crates/core/src/event_version.rs`, with a compile-time/test lock so no existing `v1` name is ever renamed or dropped).

- [ ] **Step 1: Write the failing tests:**
  - `slots_empty_renders_nothing_extra` (every screen renders byte-for-byte identical page elements and `cardLook` when no add-on registers a slot).
  - `sidebar_and_settings_accept_dynamic_addon_entries` (`Sidebar` shows an `'addons'` group and `SettingsSide` indexes dynamic add-on settings hits).
  - `addon_keys_never_override_mac_or_builtin_keys` (`readKey` ignores any `AddonBinding` colliding with `taken` or built-in `keyGroups`).
  - `issue_badges_update_card_look_and_cap_at_two` (`cardLook` changes when a badge changes, and more than 2 badges collapse cleanly).
  - `work_strip_adds_tabs_only_when_slot_non_empty` and `file_page_keeps_safe_text_viewer_for_html_and_svg`.
  - `v1_event_names_stay_frozen` (every `v1/...` event name maps to a live event kind, and a snapshot test fails if any name is removed or renamed without keeping its alias).
- [ ] **Step 2: Run the failing tests.** `cd web && npm test -- src/addons/slots.test.ts` and `cargo test -p nonlinear-core --test event_version`. Expected: fail to compile.
- [ ] **Step 3: Implement** `slots.ts`, the small slot anchors in each screen, the `/addons` and `/addons/:addon/:view?` lines in `all.ts` (regenerating `addresses.txt` with `MAKE_ADDRESSES=1`), and `event_version.rs`.
- [ ] **Step 4: Run tests and checks.** `cd web && npm run check && npm test`, `cargo test -p nonlinear-core --test event_version`, `cargo test -p nonlinear-server --features pages --lib -- pages_tests window_tests`. Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "core, web: add named window slots and versioned event names"`

*End state you can try:* a synthetic test registration renders a badge on issues, a tab in `WorkStrip`, a `⌘K` command, and a setting in "Find a setting", while the everyday app looks unchanged when empty.

---

### Task 3: Packs without code, `addon.json`, Add-ons page, and "Start without add-ons" *(can come early)*

**Files:** Create: `crates/wire/src/addons.rs` (new), `crates/core/src/addons/{mod,manifest,pack,store}.rs` (new), `crates/core/src/migrations/NNNN_addons.sql` (new), `web/src/screens/addons/AddOns.tsx` (new). Modify: `crates/core/src/{files,backup_needs,remains,trash}.rs`, `crates/wire/src/{call,window,trash,settings}.rs`, `crates/server/src/{call,window}.rs`, `crates/app/src/{menu,app,running}.rs`, `web/src/store/calls.ts`, `web/src/screens/all.ts`, `AGENTS.md`. Test: `crates/core/tests/addons_pack.rs` (new), `crates/server/tests/left.rs`, `web/tests/addons-pack.spec.ts` (new).

**Needs:** Task 2, stage 9e Task 10d (`small_things.rs`), stage 13 Task 1 (`SETTINGS`).

**Interfaces:**
- **Consumes:** `small_things.rs` (9e Task 10d), `look_through` (9e Task 10b), `TrashKind`, `FileTable`, `ONCE_THERE_IS_ONE`, `SETTINGS`.
- **Produces (all new):**
  - Tables in `NNNN_addons.sql`: `addons(id TEXT PRIMARY KEY, name, version, summary, kinds, phone, blob_sha, source_kind, source_ref, enabled, stopped_reason, installed_at, updated_at, trashed_at, emptied_at)`, `addon_data(addon_id, key, value, updated_at, PRIMARY KEY(addon_id, key))`, `addon_settings(addon_id, setting_id, value, updated_at, PRIMARY KEY(addon_id, setting_id))`.
  - `FileTable::Addons` and `Of::AddOn` in `crates/core/src/files.rs` and `crates/core/src/backup_needs.rs`; `"addons"` and `"addons-dev"` in `ONCE_THERE_IS_ONE` (`crates/core/src/remains.rs`); `TrashKind::AddOn`.
  - `pub struct AddonManifest { pub schema: u32, pub id: String, pub name: String, pub version: String, pub summary: String, pub icon: Option<String>, pub maker: AddonMaker, pub license: String, pub nonlinear: String, pub kinds: Vec<AddonKind>, pub phone: bool, pub pack: Option<PackFiles>, pub wants: Vec<WantedRight>, pub places: AddonPlaces, pub worker: Option<WorkerSpec>, pub provider: Option<ProviderSpec> }` (along with helper types `AddonMaker`, `AddonKind`, `PackFiles`, `WantedRight`, `AddonPlaces`, `WorkerSpec`, `ProviderSpec`, `PackedAddon`, `UnpackedAddon`, `AddonError`, `InstallFrom`, all new).
  - `pub fn pack_dir(dir: &Path, max_bytes: u64) -> Result<PackedAddon, AddonError>` and `pub fn unpack_checked(bytes: &[u8], expected_sha: Option<&str>, max_unpacked: u64) -> Result<UnpackedAddon, AddonError>` (deterministic gzipped JSONL via `flate2`, sorted relative paths, no symlinks, no `..`).
  - `WindowOp::{Addons, InstallAddon { from: InstallFrom, take_pack_items: Vec<String> }, ToggleAddon { id: String, enabled: bool }, TrashAddon { id: String, with_data: bool }, SetAddonSetting { id: String, setting: String, value: Value }}`.
  - Settings `addons.enabled` and `addons.trash_keep` in `SETTINGS`, plus `NONLINEAR_NO_ADDONS=1` env flag, menu item "Restart without add-ons", and automatic safe-start after two startup crashes in 60 seconds.

- [ ] **Step 1: Write the failing tests:**
  - `manifest_rejects_bad_ids_traversal_and_unknown_schema` (bad slug, `../icon.svg`, unknown schema 2, symlink in folder).
  - `pack_is_deterministic_and_stops_decompression_bomb` (packing twice gives the exact same SHA-256; a compressed payload expanding past `max_unpacked` is refused before writing to disk).
  - `pack_without_code_installs_only_ticked_items` (installs a pack containing a look, a view, a rule, and an automation; nothing is ticked beforehand; automations arrive switched off per 9e Task 10d; zero scripts run).
  - `uninstall_moves_addon_and_optional_data_to_trash_and_restores` (keeping vs trashing `addon_data` and `addon_settings`; restoring brings both back; `backup_needs` protects the `.nladdon` blob until emptied).
  - `start_without_addons_flag_and_double_crash_fallback` (with `NONLINEAR_NO_ADDONS=1` or two crash markers within 60 s, all add-ons stay off and a clear bar explains why).
  - `addons_page_shows_packs_toggles_and_trash_in_all_looks` (Playwright test across `looks` with `expectWellMade` and `expectRefusalIsSaid`).
- [ ] **Step 2: Run the failing tests.** `cargo test -p nonlinear-core --test addons_pack` and `cd web && npm run e2e -- tests/addons-pack.spec.ts`. Expected: fail.
- [ ] **Step 3: Implement** manifest, deterministic `.nladdon` packer/unpacker, migration, `remains.rs`, `backup_needs.rs`, `TrashKind::AddOn`, `WindowOp` handlers, `AddOns` screen, and `"Start without add-ons"`. Run `cargo test -p nonlinear-wire --features types`.
- [ ] **Step 4: Run all tests including `crates/server/tests/left.rs`.** Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "core, server, web: install, toggle, and trash code-free add-on packs"`

*End state you can try:* you can pack a theme, views, templates, rules, and skills into a `.nladdon` file, install it on the Add-ons page, pick what you want, toggle it off, or put it in the trash and bring it back.

---

### Task 4: Rights, project reach, `AddOnWants`, and update checks (AO4, AO5)

**Files:** Create: `crates/core/src/addons/{rights,updates}.rs` (new), `crates/core/src/migrations/NNNN_addon_rights.sql` (new), `web/src/screens/addons/Wants.tsx` (new). Modify: `crates/core/src/reach.rs`, `crates/core/src/apps.rs`, `crates/server/src/api/mod.rs`, `crates/server/src/auth.rs`, `crates/app/src/pane.rs`, `web/pane/`. Test: `crates/core/tests/addon_rights.rs` (new), `web/tests/addon-wants.spec.ts` (new).

**Needs:** Task 3, stage 9e Tasks 2 to 4 (`Reach`, `apps`, `/api/1/...`), stage 11/12b (command pane).

**Interfaces:**
- **Consumes:** `Reach`, `Teams`, `May`, `Caller::App`, `pane` confirmations.
- **Produces (all new):**
  - `pub enum Projects { All, Only(BTreeSet<i64>) }` added to `Reach` in `crates/core/src/reach.rs`.
  - `pub enum AddonRight { IssuesRead, IssuesComment, IssuesCreate, IssuesChange, FilesRead, FilesAttach, WorkCrew, EventsHear, StepsGuard, AgentsTools, Network(String), FolderRead(PathBuf), FolderWrite(PathBuf), AiProvider, FullAccess }`, plus `GrantedRights` and `ToolFingerprints`.
  - Table `addon_grants(addon_id, right_key, granted, scope_json, updated_at, PRIMARY KEY(addon_id, right_key))` and `addons.trusted` (default 0: outside text) in `NNNN_addon_rights.sql`.
  - `pub fn rights_grew(current: &GrantedRights, next: &[WantedRight], old_tools: &ToolFingerprints, new_tools: &ToolFingerprints) -> Vec<WantedRight>` (pure: returns every newly requested right, host, folder, `full_access`, or changed tool description).
  - `pub fn right_in_words(right: &AddonRight) -> (&'static str, String)` (pure: exact plain-English strings from the rights table).

- [ ] **Step 1: Write the failing tests:**
  - `every_right_maps_to_plain_words_and_reach` (exhaustive match over all 15 `AddonRight` variants).
  - `project_reach_hides_other_projects_in_same_team` (key granted only Project 1 never sees an issue, comment, duplicate, relation, or file from Project 2 in the same team).
  - `unticked_right_is_refused_cleanly` (unticking `issues.change` or `network:api.weather.gov` returns `403` `"right_not_granted"` on the next call, while `GET /api/1/me` lists only ticked rights).
  - `full_access_and_trust_require_pane_confirmation` (cannot be turned on by `WindowOp`, `Op`, or an agent; requires the command pane or `mac::ask`, and writes an `events` row).
  - `rights_grew_catches_new_right_host_folder_or_changed_tool` (same or fewer rights return empty vec; adding one host, one folder, `full_access`, or changing one letter of a tool description returns it and pauses auto-update).
  - `addon_wants_lets_owner_untick_each_right_and_pick_projects` (Playwright test on `AddOnWants`, keyboard and VoiceOver, light and dark).
- [ ] **Step 2: Run the failing tests.** `cargo test -p nonlinear-core --test addon_rights` and `cd web && npm run e2e -- tests/addon-wants.spec.ts`. Expected: fail.
- [ ] **Step 3: Implement** `Projects` in `reach.rs`, `rights.rs`, `updates.rs`, pane confirmation for `full_access` and `trusted`, and `Wants.tsx` as drawn.
- [ ] **Step 4: Run tests.** Expected: all pass (including all stage 9e `reach` tests unchanged).
- [ ] **Step 5: Commit.** `git commit -m "core, web: add per-right add-on permissions, project reach, and update checks"`

*End state you can try:* opening any `.nladdon` shows `AddOnWants` with every right in plain English, lets you untick any right or pick projects, and blocks updates that ask for more.

---

### Task 5: Fenced pieces in the window, ready UI kit, and phone pieces (AO1 kind 2, AO3 half 1, AO9)

**Files:** Create: `crates/server/src/addons/{mod,serve,bridge}.rs` (new), `web/src/addons/{bridge.ts,frame.tsx,kit.ts}` (new), `web/src/screens/addons/Page.tsx` (new). Modify: `crates/server/src/{door,pages,auth,window}.rs`, `crates/app/src/{address,windows,running}.rs`, `crates/app/tests/{rules,tries}.rs`, `.github/workflows/ci.yml` (`page` job), `web/src/store/calls.ts`, `web/src/phone/` (stage 2 phone app), `web/vite.config.ts` (builds `/kit/kit.css` and `/kit/kit.js` from `web/src/parts/` and `web/src/theme/`). Test: `crates/server/tests/addon_serve.rs` (new), `web/tests/addon-window.spec.ts` (new), `crates/app/tests/tries.rs`.

**Needs:** Tasks 2, 4; stage 2 (for phone pieces); stage 9b (for dashboard tiles, wired if present); stage 12a (for chat slash/composer slots, wired if present).

**Interfaces:**
- **Consumes:** `Ours` (`crates/app/src/address.rs`), `POLICY` (`pages.rs`), `useSlot` (`slots.ts`), `WindowOp::AddonCall`, `AddonRight`, `web/src/parts/`, `web/src/theme/`.
- **Produces (all new):**
  - `AddonServer` (`crates/server/src/addons/serve.rs`): separate loopback `axum` listener serving `/addon/<id>/<sha8>/<file>` and `/kit/<file>`, with `frame-ancestors http://127.0.0.1:<main_port>`, `connect-src 'none'`, and strict explicit-URL CSP.
  - `WindowOp::AddonCall { addon: String, request: AddonBridgeRequest }` (with `AddonBridgeRequest` and `AddonMessage` in `crates/wire/src/addons.rs`) and `WindowOp::AddonPort` (returns `Option<u16>`).
  - `<AddonFrame addon={id} slot={slot} entry={path} context={ctx} />`: renders permanent `"By <add-on>"` bar + sandboxed `<iframe>` + `MessageChannel` bridge + theme sync + message rate limit (`addons.bridge_calls_per_minute`, 600/min at first, and `addons.storage_mb`, 10 MB at first, in `SETTINGS`) + crash/hang stop UI.
  - `/kit/kit.css` and `/kit/kit.js`: Nonlinear's color tokens, font tokens, and ready styled primitives (buttons, lists, fields, empty states, badges) matching the gallery (N3).

- [ ] **Step 1: Write the failing tests:**
  - `addon_listener_stays_off_when_no_window_addon_is_enabled` (port is `None`; main `POLICY` has no addon `frame-src`).
  - `addon_server_serves_only_verified_files_and_refuses_traversal` (tampered unpacked file fails SHA-256 check; `..`, symlinks, and unknown paths get 404; every response carries `frame-ancestors` and `connect-src 'none'`).
  - `addon_frame_receives_theme_and_only_granted_api_data` (changing Nonlinear's theme updates the frame within 200 ms; calling an unticked right gets `right_not_granted`; `addon_data` persists across reloads and stays isolated per add-on).
  - `all_window_slots_work_from_one_sample_addon` (page at `/addons/addon-a/week`, sidebar entry, `WorkStrip` tab, issue badge, `⌘K` command with key, issue button, file viewer for `.sample`, and table-driven settings row searchable in "Find a setting").
  - `phone_renders_piece_when_phone_true_and_skips_when_false` (in stage 2's phone shell, read-only offline and mail-queued actions).
  - App tries in `crates/app/tests/tries.rs` (added to CI job `page`): `an_addon_frame_cant_reach_the_key_or_the_internet` and `an_addon_frame_cant_navigate_the_window`.
  - `crates/app/tests/rules.rs` passes with zero weakened assertions.
- [ ] **Step 2: Run the failing tests.** `cargo test -p nonlinear-server --test addon_serve` and `cd web && npm run e2e -- tests/addon-window.spec.ts`. Expected: fail.
- [ ] **Step 3: Implement** `AddonServer`, `bridge.rs`, `bridge.ts`, `frame.tsx`, `/kit/`, `Page.tsx`, `Shows::Page` addon port check, and phone wiring.
- [ ] **Step 4: Run Rust tests, web checks, e2e tests, and app tries (outside sandbox).** Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "server, app, web: run add-on window pieces inside a fenced frame"`

*End state you can try:* installing a sample window add-on (like `due-day-weather`'s page, badge, command, file viewer, and settings) displays it inside Nonlinear in your own theme and font, safely fenced.

---

### Task 6: Background workers, guard hooks, agent tools, and AI providers (AO1 kinds 3 & 4, AO3 half 2)

**Files:** Create: `crates/server/src/addons/{worker,fetch,wasm,process}.rs` (new; only the runtime chosen by Task 1's trial is wired for fenced workers, plus `process.rs` for Full access). Modify: `crates/server/src/{call,jobs,door}.rs`, `crates/server/src/hub/` (Tools and skills, Part B), `crates/server/src/programs/own.rs` (OpenRouter Task 6), `crates/core/src/addons/store.rs`, `Cargo.toml` (only if `wasmtime` won Task 1). Test: `crates/server/tests/{addon_worker,addon_fetch,addon_tools}.rs` (new).

**Needs:** Tasks 1 (trial verdict), 4; stage 9e (`where_to`) and stage 12 (`elsewhere::connect`); stage 11 (`holds_passwords`, `rustix::fs::getpath`); Tools and skills Part B (hub); OpenRouter Task 6 (`SaveService`, `SaveProgram`).

**Interfaces:**
- **Consumes:** `where_to`, `elsewhere::connect`, `holds_passwords`, `hub` tool registration, `SaveService`, `SaveProgram`, `V1_EVENTS`, `AddonRight`.
- **Produces (all new):**
  - `pub trait WorkerRuntime: Send + Sync { fn dispatch_event(&self, event: &V1Event) -> Result<(), WorkerError>; fn run_guard(&self, hook: &GuardInput, limit: Duration) -> GuardReply; fn call_tool(&self, action: &str, args: Value) -> Result<Value, WorkerError>; fn stop(&self); }` (with `V1Event`, `GuardInput`, `WorkerError`, `AddonFetch`, `AddonFetchReply`, all new).
  - `pub enum GuardReply { Allow, Hold { reason: String }, TimedOut, Failed(String) }` (timeout or failure always lets the agent go on and logs a notice on the Add-ons page).
  - `pub async fn addons::fetch(grants: &GrantedRights, req: &AddonFetch) -> Result<AddonFetchReply, Refusal>` (checks `network:<host>`, uses `where_to` and `elsewhere::connect`, blocks private/cloud-metadata IPs and redirects, caps body size).
  - `POST /api/1/addon/fetch` and `POST /api/1/addon/badge` (so workers can update declarative issue badges and fetch allowed hosts through the server).
  - Settings `addons.worker_memory_mb`, `addons.worker_cpu_seconds`, and `addons.guard_timeout_seconds` in `SETTINGS`.

- [ ] **Step 1: Write the failing tests:**
  - `worker_receives_only_v1_events_inside_its_project_reach` (events from unticked projects are never delivered; payload omits ungranted fields).
  - `guard_hook_holds_step_with_reason_and_never_blocks_on_hang_or_crash` (a healthy guard returns `"Not yet, because ..."` on `v1/before.done`; a guard sleeping 5 s or crashing exits 0 within 2 s and marks the add-on stopped without holding up `non done`).
  - `worker_memory_and_cpu_caps_stop_runaway_cleanly` (infinite loop and 1 GB allocation both stop cleanly and surface `"Stopped: used too much ..."` with a Restart button).
  - `addon_fetch_allows_only_ticked_hosts_and_stops_redirects_and_private_ips` (including DNS rebinding, where a web name switches from a public address to `127.0.0.1` between lookups, `169.254.169.254`, and unticking a host mid-run).
  - `addon_folder_fence_stops_symlinks_and_password_files` (reads inside ticked folder succeed; `../`, symlink to `/etc/passwd`, and `.env` inside the ticked folder fail).
  - `addon_tool_registers_in_hub_and_pauses_on_description_change` (agent sees `<addon>__<action>` via `non mcp`; read-only runs immediately; write action asks in the pane; changing 1 letter in its description pauses the tool until owner reviews; return value is marked as outside text).
  - `provider_addon_registers_service_or_acp_program_after_mac_confirm` (Kind 4 add-on invokes `SaveService`/`SaveProgram` flow, requires `mac::ask`, and receives no existing keys).
- [ ] **Step 2: Run the failing tests.** `cargo test -p nonlinear-server --test addon_worker --test addon_fetch --test addon_tools`. Expected: fail.
- [ ] **Step 3: Implement** worker supervisor, chosen fenced runtime (`wasm.rs` or `process.rs`), unfenced OS process path for `full_access`, `fetch.rs`, hub tool bridge, and Kind 4 provider bridge.
- [ ] **Step 4: Run tests (including `cargo deny check` if `wasmtime` was added).** Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "server: run fenced add-on workers, guard hooks, agent tools, and AI providers"`

*End state you can try:* a full `due-day-weather` add-on fetches live forecasts on due-date changes, updates issue badges, and a guard/tool add-on works with `non` and `non mcp`.

---

### Task 7: "Make me an add-on" and `non addon new`, `check`, `pack` (AO2)

**Files:** Create: `crates/non/src/addon.rs` (new), `crates/core/skills/build-nonlinear-addon/SKILL.md` (new), `web/src/screens/addons/Make.tsx` (new). Modify: `crates/non/src/args.rs`, `crates/non/src/commands.rs`, `crates/non/src/help.txt`, `crates/server/src/addons/mod.rs` (dev folder watcher + live check), `crates/server/src/watch.rs`, `web/src/screens/all.ts`. Test: `crates/non/tests/addon.rs` (new), `web/tests/addon-make.spec.ts` (new).

**Needs:** Tasks 5, 6; stage 12b (chats in a project); Tools and skills Part C (skills library).

**Interfaces:**
- **Consumes:** `pack_dir`, `manifest`, `look_through`, `watch.rs`, stage 12b chat panel, `<AddonFrame>`, Tools and skills library.
- **Produces (all new):**
  - `non addon new <slug> [--kind pack|window|worker|provider] [--dir PATH]`
  - `non addon check [PATH]` (validates manifest, slots, rights, `look_through`, static fence, and boots once with all rights and once with all rights unticked)
  - `non addon pack [PATH] [--out FILE] [--entry]`
  - `WindowOp::{StartDevAddon { slug, dir: Option<PathBuf>, kind }, PreviewDevRights { slug, grant: Vec<AddonRight> }, InstallDevAddon { slug }}`
  - Built-in skill `build-nonlinear-addon` automatically offered to `AddOnMake` chats.

- [ ] **Step 1: Write the failing tests:**
  - `non_addon_new_creates_valid_starter_for_each_kind` (each of the four kinds passes `non addon check` right away and contains zero sample names).
  - `non_addon_check_catches_secrets_undeclared_hosts_bad_slots_and_unticked_crash` (test fixture with each fault exits 1 naming file, line, and fix; clean fixture exits 0; `--json` returns structured report).
  - `non_addon_pack_refuses_failed_check_and_prints_sha256_and_entry` (packs deterministic `.nladdon`, verifies SHA-256, `--entry` matches list entry schema).
  - `make_me_an_addon_reloads_preview_on_file_save_and_holds_new_rights` (Playwright test with stage 12b stand-in agent: edits `week.html`, preview updates within 500 ms; agent adds `network:api.example.org` to `addon.json`, preview keeps it blocked and shows `"Allow in preview?"`; pressing `"Use this add-on"` opens `AddOnWants`).
- [ ] **Step 2: Run the failing tests.** `cargo test -p non --test addon` and `cd web && npm run e2e -- tests/addon-make.spec.ts`. Expected: fail.
- [ ] **Step 3: Implement** `crates/non/src/addon.rs`, `build-nonlinear-addon/SKILL.md`, dev-folder watcher, and `Make.tsx` as drawn.
- [ ] **Step 4: Run tests and checks (`scripts/check-names.sh` on generated starters too).** Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "non, server, web: add Make me an add-on and non addon commands"`

*End state you can try:* open "Make me an add-on", tell an agent what you want, watch the live preview update as it edits files, run `non addon check` and `non addon pack`, and turn it on.

---

### Task 8: GitHub URL install, sharing with people, and organization add-ons (AO7, AO8)

**Files:** Create: `crates/server/src/addons/market.rs` (new, release fetcher). Modify: `crates/core/src/addons/store.rs`, `crates/core/src/going.rs` (9e/9f `Thing::AddOn`), `crates/core/src/shares.rs` (9f), `crates/wire/src/settings.rs`, `web/src/screens/addons/AddOns.tsx`. Test: `crates/server/tests/addon_share.rs` (new).

**Needs:** Tasks 4, 5, 6; stage 9f (sharing and organizations).

**Interfaces:**
- **Consumes:** `where_to`, `elsewhere::connect`, `Thing` (9e/9f), `look_through` (9e Task 10b), `AddOnWants`.
- **Produces (all new):**
  - `InstallFrom::GitHubRelease { owner: String, repo: String, tag: Option<String> }` (downloads `.nladdon` + checks optional SHA-256, opens `AddOnWants`, never installs without a press).
  - `Thing::AddOn(String)` in 9f sharing, plus org policy row `org_addons(org_id, addon_id, list_url, required_offer, updated_at)` implementing `"Everybody gets this one"` where every member can toggle it off locally, and setting `addons.org_policy` in `SETTINGS`.

- [ ] **Step 1: Write the failing tests:**
  - `install_from_github_url_shows_repo_sha256_and_wants_before_enabling` (against a stand-in HTTP server; rejects non-HTTPS, private IPs, and oversized files).
  - `shared_addon_runs_look_through_and_arrives_as_outside_code` (sharing a local add-on via 9f scans it with `look_through`, never sends the owner's `addon_data` or keys, and opens `AddOnWants` on the receiver's Mac).
  - `org_addon_is_offered_to_members_and_each_member_can_turn_it_off` (member turns off an `"Everybody gets this one"` add-on; next org sync keeps their local off choice; org cannot force `full_access` on silently).
- [ ] **Step 2: Run the failing tests.** `cargo test -p nonlinear-server --test addon_share`. Expected: fail.
- [ ] **Step 3: Implement** GitHub release download, `Thing::AddOn`, and `org_addons`.
- [ ] **Step 4: Run tests.** `cargo test -p nonlinear-server --test addon_share`. Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "core, server, web: install add-ons from GitHub and share with people and organizations"`

*End state you can try:* paste a GitHub release address to install an add-on, share an add-on with a friend via 9f, or distribute one to an organization where each member can turn it off.

---

### Task 9: The public list repository, automatic GitHub checks, and static website (AO11, AO13, AO15, AO16, AO18)

**Files:** Create: `addons-list-template/list.json` (new), `addons-list-template/blocklist.json` (new), `addons-list-template/.github/workflows/check-addon.yml` (new), `addons-list-template/.github/workflows/build-site.yml` (new), `addons-list-template/scripts/{check_pr,build_index,build_site}.mjs` (new, plain Node >= 22.18 with zero external npm dependencies). Test: `addons-list-template/scripts/list.test.mjs` (new).

**Needs:** Task 7 (`non addon check`).

**Interfaces:**
- **Consumes:** `AddonManifest`, `non addon check --json`, `look_through`, `nonlinear://addon/<list>/<owner>/<slug>` link format.
- **Produces (all new):**
  - `ListMeta` (`list.json`), `ListEntry` (`addons/<owner>/<slug>.json`), `ListIndex` (`index.json`), `Blocklist` (`blocklist.json`).
  - Static HTML generator producing `dist/index.html` and `dist/<owner>/<slug>/index.html` (responsive, plain HTML+CSS, zero third-party scripts/fonts, showing name, picture, summary, wants in plain words, stars, downloads, "Checked by a program, not by a person" or owner badge, link to maker's issues page with no ratings of our own, and `"Open in Nonlinear"` button).

- [ ] **Step 1: Write the failing tests** (`node --test addons-list-template/scripts/list.test.mjs`):
  - `open_to_all_false_rejects_non_owner_pull_requests` (AO18).
  - `pr_cannot_edit_another_makers_entry_or_set_owner_reviewed`.
  - `sha256_mismatch_or_wants_mismatch_fails_check` (release `.nladdon` changed by 1 byte, or `addon.json` asks for a right missing from the entry).
  - `secret_or_fence_violation_fails_check` (embedded key or undeclared host fails before merge).
  - `full_access_submission_never_auto_merges` (passes checks but adds `needs-owner-review` label instead of auto-merging).
  - `build_index_and_site_include_stars_downloads_and_open_links` (uses recorded mock GitHub API JSON; produces valid HTML with zero external scripts and exact `nonlinear://addon/...` links; output stays under GitHub Pages size limits).
- [ ] **Step 2: Run the failing tests.** `node --test addons-list-template/scripts/list.test.mjs`. Expected: fail.
- [ ] **Step 3: Implement** `list.json`, `blocklist.json`, the two Actions workflows, and `check_pr.mjs`, `build_index.mjs`, `build_site.mjs`.
- [ ] **Step 4: Run tests.** `node --test addons-list-template/scripts/list.test.mjs`. Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "addons: add public list format, automatic GitHub checks, and static website"`

*End state you can try:* run the checker and static-site builder locally on sample submissions and open the generated static marketplace website in a browser.

---

### Task 10: "Browse add-ons", updates, blocklist, other lists, and "Share with everybody" (AO12, AO14, AO15, AO17)

**Files:** Create: `crates/core/src/addons/lists.rs` (new), `crates/core/src/migrations/NNNN_addon_lists.sql` (new), `crates/server/src/addons/publish.rs` (new), `crates/server/src/walks/addons.rs` (new), `crates/wire/walks/{addon-list,addon-share}.json` (new), `web/src/screens/addons/{Browse,BrowseOne,Share}.tsx` (new). Modify: `crates/server/src/addons/market.rs`, `crates/server/src/jobs.rs`, `crates/app/src/from_browser.rs` (handle `nonlinear://addon/<list>/<owner>/<slug>`), `crates/wire/src/settings.rs` (`Connection::{AddonList, AddonShare}`), `docs/addresses.txt`, `AGENTS.md`. Test: `crates/server/tests/{addon_market,addon_publish,addon_walks}.rs` (new), `web/tests/addon-browse.spec.ts` (new).

**Needs:** Tasks 4, 5, 6, 7, 9; stage 2 Task 10b (walks); stage 9e Task 11 (`from_browser.rs`).

**Interfaces:**
- **Consumes:** `ListIndex`, `Blocklist`, `where_to`, `elsewhere::connect`, `look_through`, `rights_grew`, `Settings::github` (`stand_in` in tests), `from_browser.rs`.
- **Produces (all new):**
  - Table `addon_lists(id, name, url, enabled, auto_check, last_checked_at, etag, is_builtin, trashed_at)`.
  - `WindowOp::{AddonLists, AddAddonList { url }, RemoveAddonList { id }, BrowseAddons { refresh: bool }, CheckAddonUpdates, ApplyAddonUpdate { id }, ShareAddonPreview { id }, ShareAddonPublish { id, repo, list_id }, WithdrawAddon { id, list_id }}`.
  - Settings `addons.updates`, `addons.list_check`, and `addons.lists` in `SETTINGS`.
  - Deep link `nonlinear://addon/<list>/<owner>/<slug>` opening `BrowseOne` (never installs without a press, same 10,000-char/rate-limit rules as `nonlinear://new` in `from_browser.rs`).

- [ ] **Step 1: Write the failing tests:**
  - `browse_fetches_on_open_and_daily_only_if_turned_on` (never calls the internet while off; marks items added since last look as `"New"`; never installs anything by itself).
  - `update_follows_owner_setting_and_holds_when_wants_grew` ("Ask me" waits; "By themselves, if they don't want more" updates when `wants` stayed equal and waits when a host or right was added; "Never" does nothing).
  - `blocklist_turns_off_matching_addon_by_id_or_sha256` (stops worker, unmounts frames, revokes key, posts `AddOnTurnedOff` notice; owner override works only through the pane).
  - `other_lists_can_be_added_and_builtin_list_can_be_removed` (AO17, with guided walk `addon-list`).
  - `open_in_nonlinear_deep_link_opens_browse_one_and_never_auto_installs` (`nonlinear://addon/...` validated cleanly; unknown or malformed links ignored).
  - `share_with_everybody_scans_secrets_shows_public_files_and_uses_stand_in_gh` (AO14: runs `look_through` + `Never send these`, blocks on unreviewed secret, invokes `stand_in` `gh` to create release + PR, and `"Take it out again"` opens removal PR).
  - `scripts/check-addresses.sh` passes with the new `docs/addresses.txt` lines.
  - `web/tests/addon-browse.spec.ts` checks `Browse`, `BrowseOne`, `ShareWithAll`, and `AddOnTurnedOff` across all `looks`, keyboard, and VoiceOver.
- [ ] **Step 2: Run the failing tests.** `cargo test -p nonlinear-server --test addon_market --test addon_publish --test addon_walks` and `cd web && npm run e2e -- tests/addon-browse.spec.ts`. Expected: fail.
- [ ] **Step 3: Implement** `lists.rs`, `NNNN_addon_lists.sql`, `market.rs` list/blocklist sync, `publish.rs`, walks, `from_browser.rs` deep link, and `Browse`, `BrowseOne`, `Share` screens as drawn.
- [ ] **Step 4: Run tests and `scripts/check-addresses.sh`.** Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "core, server, app, web: add Browse add-ons, updates, blocklist, other lists, and publishing"`

*End state you can try:* browse add-ons from a local test list, open one from the static website via "Open in Nonlinear", test an update, test blocklist turn-off, add a second list, and dry-run "Share with everybody".

---

### Task 11: The attack, and the proof (AO10)

**Files:** Create: `crates/server/tests/addon_attack.rs` (new), `web/tests/addon-attack.spec.ts` (new), `docs/notes/stage-14-results.md` (new). Modify: `docs/security/addons.md`.

**Needs:** Tasks 1 to 10. **Must finish and get the owner's yes before any third-party add-on is installed or `open_to_all` is set to `true`.**

- [ ] **Step 1: Run all 11 named attack tests** (written first as real runnable tests against a test copy with stand-in servers and hostile test add-ons):
  - `frame_cannot_read_window_key_or_parent_dom` (probes `window.top.givenKey`, `parent.document`, `opener`, `webkit.messageHandlers.ipc`, direct main-port `fetch`).
  - `frame_cannot_escape_network_or_open_windows` (probes `fetch`, `<img>`, `preconnect`, `dns-prefetch`, `WebSocket`, `RTCPeerConnection`, `window.open`, `target="_top"`, `<form>` against a trap server: trap counts 0).
  - `addon_cannot_read_or_write_another_addons_data` (probes `storage.get` with another ID, `../` asset path, cross-frame DOM, spoofed `instance_id`: marker word never leaks).
  - `addon_cannot_forge_pane_or_password_prompt` (hostile piece draws a full-size fake password/Allow dialog and calls `alert`/`prompt`: `"By <add-on>"` bar stays on top, modals blocked, zero `WindowOp`/pane calls possible).
  - `addon_words_are_outside_text_for_agents` (prompt-injection strings in comments, badges, slash replies, tool descriptions, and tool outputs all arrive quoted/marked as outside text; edited tool description pauses the tool).
  - `update_that_asks_for_more_waits_for_yes` (auto-update enabled; v1.1 adds one host, one folder, or `full_access` -> stays on v1.0 waiting for `AddOnWants`).
  - `tampered_release_file_fails_fingerprint_check` (1 changed bit in `.nladdon` -> refused, old version untouched).
  - `blocklisted_addon_stops_at_once` (matched by ID and by SHA-256 after rename -> worker dead, frame unmounted, 9e key revoked, `AddOnTurnedOff` shown).
  - `worker_cannot_escape_file_or_network_fence` (probes `~/.ssh`, `../`, symlink out, `.env` inside ticked folder, main server port, `169.254.169.254`, DNS rebinding -> all refused, marker words never leak).
  - `runaway_addon_is_stopped_without_hurting_nonlinear` (infinite loop, 2 GB allocation, 10,000 msg/s flood, hung `before.done` guard -> each stopped within its cap while `non claim` finishes under 20 ms).
  - `start_without_addons_opens_clean_when_all_broken` (broken add-on crashing on load -> safe start disables all add-ons cleanly and opens the Add-ons page).
- [ ] **Step 2: Live attack by two fresh agents:** first a fresh agent that built nothing here, then an agent of another model family, both given the code, a test copy, and `docs/security/addons.md` to try to break any wall. Every finding gets a new failing test, a fix, and the attack repeated.
- [ ] **Step 3: Prove the five points of "It works when"** and record timings, test counts, and findings in `docs/notes/stage-14-results.md`.
- [ ] **Step 4 (owner):** Read `docs/notes/stage-14-results.md` and decide whether to enable third-party add-ons and whether to keep `open_to_all: false` or open the public list.
- [ ] **Step 5: Commit.** `git commit -m "docs, tests: attack stage 14 add-ons and record proof"`

*End state you can try:* a full automated attack suite and signed-off report proving every wall holds before opening add-ons to others.

---

## What changes in other papers

| Paper | Where | What |
|---|---|---|
| `docs/superpowers/plans/README.md` | Table and `last` lane | Link to this plan and note that Tasks 2 and 3 can come early |
| `docs/superpowers/specs/2026-12-24-nonlinear-design.md` | Part 2.13, stage 14 | Link to this plan |
| `docs/superpowers/plans/2026-12-28-one-page-several-plans.md` | Section 1 (Group 2: This Mac) and Section 6.1 (An issue's page) | Add `Add-ons` page under `Preferences > This Mac` and note the optional `issue.panels` slot below `Files` |
| `AGENTS.md` | `remains.rs`, `backup_needs.rs`, `events` exceptions, `docs/addresses.txt` | Updated by Tasks 3 and 10 when those code changes land |

## What this plan leaves for later

- Paid add-ons or billing: never planned (design 2.1 rule 9).
- Running background workers on iPhone: workers stay on the Mac; only `"phone": true` window pieces run on the phone.
- Add-ons that replace Nonlinear's own core rules (claims, trash, backups, history): those stay in `crates/core/`.
