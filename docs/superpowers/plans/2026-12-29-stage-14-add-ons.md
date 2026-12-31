# Stage 14: add-ons and their marketplace. Short design and Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner can build add-ons for Nonlinear from plain words, put them in, and find or share them through a public list, with no server of the makers.

**Architecture:** An add-on is a folder with one description file. The simplest is a pack of files without code. A *piece* shows in a sealed frame from a second port on this Mac and speaks with our page only by messages. A *worker* runs in a small program of its own, in WebAssembly if the trial agrees. Both have the rights of an outside program of [stage 9e](2026-12-26-stage-9e-connections.md), and the core checks them. The list is a public repository, read by the app and by a website.

**Tech Stack:** That of 1b, 2, 4, 9e, 11, 12b, 13 and [Tools and skills](2026-12-27-tools-and-skills.md). `flate2` 1.1.11 is in `Cargo.lock` already. New only after Task 1 and decision 2: `wasmtime` and `wasmtime-wasi` 48.0.12, and `plugin.wasm` of Javy 9.1.0 (JavaScript inside WebAssembly).

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, 2.1 and 2.13 (stage 14). Nothing waits for it. Tasks 2 and 3 can come early and are of use by themselves.

**In plain words, for the owner:** an add-on is a small extra that makes Nonlinear work your way. You say what you want, and an agent builds it beside the chat. Each one starts in a fence, says before you put it in what it wants to do, and you can untick any of that. You can share yours and take those of others, for nothing.

## What the owner gets

- **Packs without code** (can come early): colors, icons, fonts, saved views, templates, ways of working, rules, automations and skills in one file, with a name and a picture.
- **Pieces of the window,** in your colors and font: a page, a tab beside an agent, a tile on a dashboard, a badge on an issue, a line in `⌘K` with a key, a button, a slash command in a chat, a viewer for a kind of file, a page of settings.
- **Something that works by itself:** it hears what happens, looks things up, changes what you allow, can hold a step back ("Not yet, because …"), and gives your agents a tool.
- **A new AI program or service** for AI accounts.
- **"Make me an add-on":** say what it should do, and watch it change as an agent builds it.
- **From anywhere:** a folder, a `.nladdon` file, GitHub, a person, your organization ("Everybody gets this one", which each can turn off), or "Browse add-ons". On the phone you see badges, lines in `⌘K` and settings of those that say so.
- **"Share with everybody":** Nonlinear looks for keys and private words, shows what will be public, puts it into your own repository, and proposes it for the list. A program checks each version.

**It works when:**

1. A pack from one file is in, with only what you ticked, and no line of code has run.
2. An agent builds what you said, you watch it change, and one press puts it in.
3. You untick a right, and the add-on still opens and says what is off.
4. An add-on made to do harm gets neither the window's key, another add-on's data, a folder you didn't pick, nor an address that isn't on its list.
5. Your add-on passes the check and stands on the website and in the app. Once the list names it as bad, each app turns it off at its next look at the list.

## The words

- **Add-on:** not "plug-in", which on "Tools and skills" is what Claude Code, Codex and the others call theirs. A **pack** has no code. A **piece** shows in the window. A **worker** runs by itself.
- **Fence:** what keeps an add-on from everything that you didn't tick. **Full access:** the worker's fence is off. **Slot:** a named place in the window where something can hang.
- **Frame:** a box in a page that shows another page. **Origin:** scheme, host and port of an address; a browser keeps two origins apart. **Policy** (Content Security Policy): a list that comes with a page and says what it may load.
- **WebAssembly:** a small program in a closed box that reaches only what it is handed. **Entitlement:** an exception from the Mac's rules, written into a signed program.
- **List:** the public catalog. **Blocklist:** the file beside it that names bad add-ons. **Fingerprint:** SHA-256, 64 characters that change if one byte does.

## What was found

*Seen* was tried, *read* stands in official pages or source, *told* only a third party says. On 2026-12-28.

| | Fact | From |
|---|---|---|
| WebAssembly | **Read:** the newest `wasmtime` is 52.0.1. Versions that can be divided by 12 get repairs for 24 months, others for 2. So we take **48.0.12** (48 is from 2026-08-20) | `crates.io/crates/wasmtime`, `docs.wasmtime.dev/stability-release.html` |
| | **Seen** with `cargo metadata`, for a Mac: 171 packages, 71 of them new to us. **35 have only the license "Apache-2.0 WITH LLVM-exception". `deny.toml` doesn't have it,** and `cargo-deny` counts it apart from Apache-2.0. The rest is on our list. With everything in it the library has 19 MB (on Linux) | `embarkstudios.github.io/cargo-deny/checks/licenses/cfg.html`, `docs.wasmtime.dev/examples-minimal.html` |
| | **Read:** memory is limited by `Store::limiter` with `StoreLimitsBuilder::memory_size`, time by `Config::epoch_interruption` with `set_epoch_deadline` (we take these two) or by counted steps, `consume_fuel`. WASI 1 and 2 are there. `WasiCtxBuilder` hands over nothing by itself; `preopened_dir` opens a whole folder and can't leave a file out | `docs.rs/wasmtime`, `docs.rs/wasmtime-wasi` |
| | **Read:** Apple checks only apps with the *hardened runtime*. That forbids machine code made while running, unless the program has an entitlement. wasmtime has an open issue about it. Its interpreter **Pulley** is about 10 times slower and by its source needs no such memory | `developer.apple.com/documentation/security/hardened-runtime`, `github.com/bytecodealliance/wasmtime/issues/11989`, `docs.wasmtime.dev/examples-pulley.html` |
| JavaScript | **Read:** Javy 9.1.0 (2026-07-30), the same license, QuickJS inside, ES2023, nothing of Node. Its `plugin.wasm` (**seen:** 1.3 MB) needs WASI 1 and nothing else, exports `compile-src` and `invoke`, and speaks by `Javy.IO`. ComponentizeJS is "experimental" and about 8 MB: not that one | `github.com/bytecodealliance/javy`, `…/ComponentizeJS` |
| `sandbox-exec` | **Seen** on macOS 26.4.1: "DEPRECATED" in its manual, and in use in our tests. **Told:** it works on 27.2.1. Apple never described its rules for others | `github.com/google-deepmind/gbench/pull/118`, `developer.apple.com/forums/thread/661939` |
| Frames | **Seen** in our app: from a frame with `sandbox="allow-scripts"` and a policy of its own only WebRTC got out, and that is off since. `on_navigation` hears of frames too, but not which one | `docs/notes/window-trial.md` |
| | **Read:** WebKit holds a source such as `http://127.0.0.1:4124/addon/` against the address that is loaded, not against the page's origin. So it works in a sealed frame. `'self'` failed there until about Safari 17: we don't use it | WebKit's `ContentSecurityPolicySource.cpp`, `bugs.webkit.org/show_bug.cgi?id=223848` |
| | **Read:** fonts and module scripts are fetched by CORS. `frame-ancestors` says only who may *embed* a page, not who may go there. What `sandbox` forbids at the frame and in the policy is added up. Cookies don't go by port. | `developer.mozilla.org`, `html.spec.whatwg.org` (navigation), RFC 6265, 8.5 |
| | **Read:** WebKit's policy has no `webrtc` (bug 255651 is open; **seen:** `webrtc 'block'` changes nothing) and doesn't stop `dns-prefetch` or `preconnect`. Each empty frame has a new `Window`, with all that our script took out of the first. A browser's worker has no `RTCPeerConnection`, but `WebTransport` since Safari 26.4. **Not found:** anything on sealed frames in Home Screen apps | WebKit's `ContentSecurityPolicyDirectiveNames.cpp`, `LinkLoader.cpp`, `FrameLoader.cpp`, `RTCPeerConnection.idl`, `WebTransport.idl`; `webkit.org/blog/17862`; `html.spec.whatwg.org` |
| GitHub | **Read:** a pull request from a fork gets a key that only reads, and no secrets. A `workflow_run` afterwards may write, and must not check out the stranger's code. A merge by `GITHUB_TOKEN` starts no `push` workflow; `workflow_dispatch` (`gh workflow run`) works. Daily runs stop after 60 quiet days. `GITHUB_TOKEN` has 1,000 requests an hour for a repository | `docs.github.com/en/actions`, `…/rest/using-the-rest-api/rate-limits-for-the-rest-api` |
| | **Read:** at first, workflows of everybody's first pull request wait for a press; the loosest choice is "first-time contributors who are new to GitHub". A name at GitHub that somebody gives up can be taken by anybody, so we go by the number. Usual runners cost nothing in public repositories: 20 jobs at once, 5 of them on Macs (`macos-latest` is macOS 26) | `docs.github.com` (Actions: settings of a repository, limits, billing, runners; username changes) |
| | **Read:** `stargazers_count` of a repository, `download_count` of a file in a release. **Seen:** such a file answers 302 and leads to `release-assets.githubusercontent.com`. Pages: 1 GB, about 100 GB a month, not for shops. Releases: no limit of traffic | `docs.github.com/en/rest` (repos, releases/assets), Pages limits, About releases |
| Example | **Seen:** `api.weather.gov` costs nothing, says 403 to whoever doesn't name themselves, 404 outside the US, 301 for more than four decimals | `weather.gov/documentation/services-web-api` |

**Taken from others** (2026-12-27): the places from *Paseo*, whose plug-ins are "trusted, unsandboxed code" (`paseo.sh/docs/plugins`); a list in a repository, with files at their makers, from *Obsidian*, which needed automatic checks later (`obsidian.md/blog/future-of-plugins`), so we have them from the first day; the fence from *Figma* (`developers.figma.com/docs/plugins`) and *Zed* (`zed.dev/docs/extensions/capabilities`).

## What was decided, and why

### 1. The piece: a sealed frame

**What holds strangers off today:** `at_the_right_door`, `from` and `judge` in `crates/server/src/auth.rs` (another origin is `Source::Elsewhere` and gets nothing); `POLICY` in `pages.rs` (stage 8 opens only `/frame`); `key_script`, `NO_CALLS_ELSEWHERE` and `Shows::may_go` in `crates/app/src/windows.rs`; `LIST`, `SWITCHED_OFF` and `close_off` in `mac.rs`. All of that stays. New:

- **A second port.** `crates/server/src/addons/serve.rs` listens on `127.0.0.1`, on a port that the Mac gives, only while an add-on with a piece is on. The port stays the same until Nonlinear ends. It hands out `/addon/<word>/<file>` and `/kit/<file>` (our ready parts), takes no key and has no API. `<word>` is 16 hex letters by chance, new at each start and with each version, so no page in a browser can guess it.
- **With each file goes** this policy, where `OWN` is `http://127.0.0.1:<addon port>/addon/<word>/` and `KIT` is `http://127.0.0.1:<addon port>/kit/`:

  ```
  sandbox allow-scripts; default-src 'none'; script-src OWN KIT; style-src OWN KIT; font-src OWN KIT; img-src OWN KIT data: blob:;
  connect-src 'none'; frame-src 'none'; worker-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors http://127.0.0.1:<main port>
  ```

  Then `Access-Control-Allow-Origin: *`, because the frame's origin is `null` and fonts and modules would fail. `Cross-Origin-Resource-Policy: cross-origin`, not the `same-origin` of `pages.rs`. And `nosniff`, `no-referrer`, `no-store` as there.
- **A page only for a frame.** An `.html` file is given only if the request says `Sec-Fetch-Dest: iframe`. That, and not `frame-ancestors`, keeps a window from going there.
- **Two changes to our walls.** The one list of what may be framed (`FRAMES` in `pages.rs`, stage 8) gets `http://127.0.0.1:<addon port>/addon/` while that port is open. `Shows::Page` gets `addons: Arc<OnceLock<Ours>>`, and `may_go` lets that port through. The exact text in `crates/server/tests/pages.rs` stays as it is for "no add-on" and gets a second one for "with". Nothing in `crates/app/tests/rules.rs` is taken out.
- **A policy counts from when a page is loaded.** So when the first piece is switched on, each open window loads again by itself, as soon as nothing in it is unsaved (`useUnsaved`).
- **The frame** is `<iframe sandbox="allow-scripts">` and nothing more: no pop-ups, no forms, no dialogs, no storage. Two add-ons can't see each other. What it wants from the internet it asks the server for by message, and the server holds the host against what is ticked (`where_to` of 9e, `elsewhere::connect` of 9e or 12). So unticking a host works at once.
- **Messages.** Our page (`web/src/addons/bridge.ts`) makes one `MessageChannel` for each frame and hands over one end in the first message, with slot, rights, language and colors. Each message is an `AddonMessage`. Calls go on as `WindowOp::AddonCall`, and the core checks them. The window's key never goes into a frame.
- **Small things need no frame.** Badges, lines in `⌘K`, buttons, slash commands and settings are data, drawn by our own parts (`Flag`, `Button`, `MenuItem`, `SettingsLine`), each text through `Words`. So a list of 5,000 issues stays quick, and VoiceOver reads them.
- **Nobody can look like us.** `<AddonFrame>` draws a bar "By <name of the add-on>" outside the frame that can't be taken off, with a menu to turn it off. Rights and Full access are confirmed in the command pane of stage 11 or by the Mac (`Desk::ask`, stage 11's Task 9), never on a page.

### 2. The worker: a program of its own

A worker is `worker.js` (or a `worker.wasm` that reads and writes the lines below). It runs in **`addon-worker`** (new, `crates/addon-worker`), a small program that lies beside `non` in the app, one process for each add-on.

**Why not inside the server:** the machine code that wasmtime makes needs an entitlement, and the app with the Keychain shall have none. And a fault then ends one add-on, not Nonlinear.

**WebAssembly is tried first:** a closed box without files, network or other programs, with exact limits for memory and time, also on Linux, where the list is checked. It costs 71 new packages, a license to allow, and perhaps an entitlement. **The second way** is `sandbox-exec` around the same program, with QuickJS built in (`rquickjs` 0.15.0, MIT): few packages, and our tests use it. But Apple calls it deprecated and describes its rules nowhere, it is only on a Mac, and memory and time can only be watched from outside.

**WebAssembly is taken if all six hold:** (1) `cargo deny check` passes with one new line in `deny.toml` (decision 2) and no open hole; (2) the finished app grows by less than 25 MB; (3) a cold start takes under 150 ms with the process, a warm event under 20 ms; (4) an endless loop and 1 GB of memory are stopped within 100 ms; (5) a marker file and a host that wasn't named stay out of reach; (6) it runs signed with the hardened runtime, and the app itself needs no entitlement. Pulley is measured first. If it misses (3), Cranelift is, with the one entitlement that it needs, in `addon-worker` alone. **If one fails, the second way is taken.** Everything below is the same for both.

- **From the server to `addon-worker`:** one line of JSON for each event, guard and tool call, by standard input; the answers come back by standard output. The first line has the add-on's key of 9e, from `apps.json`. `addon-worker` takes it before it loads anything of the add-on.
- **What the worker's code reads is another input:** a pipe that `addon-worker` makes itself (`WasiCtxBuilder::stdin`, never `inherit_stdin`), with events, guards and tool calls and nothing else. Its output is such a pipe, too. In the second way it has no input at all, only the functions of the wrapper.
- **From the worker to the server:** its code calls `api`, `fetch`, `readFile`, `writeFile` or `badge` of a small wrapper of ours, and waits. `addon-worker` sends that by HTTP to `/api/1/…`, with the key. The code never gets the key. If it broke out of its box and found it, the key can do no more than what is ticked.
- **Files go through the server,** in both ways, with the check of stage 11 (the fence, `holds_passwords`). Where a file really lies the fence asks the Mac, and on Windows `path_of` of [stage 15](2026-12-29-stage-15-windows.md); nothing here asks the system itself. No folder is opened for WebAssembly directly, because a password file in it couldn't be left out.
- **Full access** starts the add-on's own program instead, as the owner's user. It gets the same lines, with the key, and calls `/api/1/…` itself. **A new AI program** isn't started by us here: `"provider"` in the description (a `service` with name and address, or a `program` with file and words) goes to `SaveService` or `SaveProgram`. Both are confirmed in the pane or by the Mac.

### 3. What an add-on may ask for

**An add-on is a row in 9e's `apps`** of the new kind `add-on` (`addons.app_id`). So teams, trust, calls a minute, the history (`app:<id>`), "Undo what it did" and "Take the key back" are those of 9e. New is `projects` in `Reach`: `All`, or only some. An issue without a project isn't seen by an add-on that has only some.

**Each line can be unticked,** before and after. `GET /api/1/me` and the first message to a frame name what is ticked. A call without its right gives 403, `right_not_granted`, and a sentence that names the right.

| Right (new) | Words before the press | What it lets through | By which call |
|---|---|---|---|
| `issues.read` | Reads issues in the projects you pick | Issues, comments, relations, statuses, labels, teams, projects, changes (`May::Look`) | `GET /api/1/issues`, `/issues/{id}`, `/{teams,projects,labels,statuses}`, `/changes` |
| `issues.comment` | Writes comments on issues | `May::Comment` | `POST /api/1/issues/{id}/comments` |
| `issues.create` | Makes new issues | `May::Create`; looks for likely ones first | `POST /api/1/issues` |
| `issues.change` | Changes issues | `May::Change`, with `from` and `to`; never the trash or what is only the owner's | `PATCH /api/1/issues/{id}` |
| `files.read` | Reads attached files | With their issue, never by fingerprint alone | `GET /api/1/files/{number}` |
| `files.attach` | Attaches files to issues | `May::Attach` | `PUT /api/1/files` |
| `work.crew` | Works like one of the crew | 9e's third choice. A crew member that you pick stands behind it | `Op::{Claim, Unclaim, Handoff, Prove, Check, Ask, Learn, Done}` |
| `events.hear` | Hears when things happen | The names in `V1_EVENTS`, for what it may see | `GET /api/1/changes?after=`; `on_event` |
| `steps.guard` | Can hold back a step before it is finished | `before.done` (`non done`) and `before.pull` (`non pr`), see below | `on_guard` gives a `GuardReply` |
| `agents.tools` | Gives your agents a tool | Actions `<slug>__<action>` in the hub of Tools and skills: "Only reads", or "Can change things", which asks at first | `non mcp`, then `on_tool` |
| `network:<host>` | Talks to `<host>` (one line each) | `https` to that host alone, no redirect. A private address needs 9e's "Use it anyway"; where clouds hand out sign-ins no tick helps | `POST /api/1/addon/fetch` (new) |
| `folder.read:<path>` | Reads the folder `<path>` | What is inside. A link that leads out and files that usually hold passwords are refused. You pick the folder yourself (`Desk::pick_folder`) | `GET /api/1/addon/file` (new) |
| `folder.write:<path>` | Changes files in `<path>` | The same, also writing | `PUT /api/1/addon/file` (new) |
| `ai.provider` | Adds an AI service or program | Confirmed by the Mac. It gets no key that is there | `OwnerOp::{SaveService, SaveProgram}` |
| `full_access` | "It can do everything on this Mac that you can." | No fence for its worker. We hand it no key of the window and nothing from the Keychain | Its own program |

A badge is set with `POST /api/1/addon/badge` (new).

**A guard never blocks for long.** The server asks before the step. "Hold" makes `non` end with 2 and "Not yet, by <add-on>: <reason>", in the form of [ways of working](2026-12-27-ways-of-working-and-rules.md), Task 52. Without an answer in 2 seconds the step goes on, and the add-on's page says so. Your own press in the window is never held. Ticking this right is the owner's yes that `AGENTS.md` asks for once that Task 52 is in.

### 4. The description file

`addon.json` in the folder's top, at most 128 KB. Its paths stay inside the folder: no `..`, no slash in front, no links. `id` has 3 to 40 small letters, digits and dashes. The names under `places` are the names of the slots. `nonlinear` is the `API_VERSION` that it was made for. The lines under `settings` have the form of 13's `SettingRow`. A whole one:

```json
{
  "schema": 1,
  "id": "due-day-weather",
  "name": "Due-day weather",
  "version": "1.0.0",
  "summary": "Shows the forecast beside issues that are due in the next 7 days. Only for places in the US.",
  "icon": "icon.svg",
  "maker": { "name": "maker-a", "url": "https://github.com/maker-a/due-day-weather" },
  "license": "MIT",
  "nonlinear": "1",
  "kinds": ["window", "worker"],
  "phone": true,
  "wants": [
    { "right": "issues.read", "why": "Finds issues that have a due date." },
    { "right": "events.hear", "why": "Looks again when a due date changes." },
    { "right": "network:api.weather.gov", "why": "Fetches the forecast for the place you type." }
  ],
  "places": {
    "pages": [{ "id": "week", "title": "Week ahead", "icon": "calendar", "entry": "week.html" }],
    "issue.badges": [{ "id": "forecast", "title": "Forecast on the due day" }],
    "commands": [{ "id": "refresh", "words": "Look at the weather again", "action": "refresh_all" }],
    "settings": [
      { "id": "place", "name": "Latitude and longitude", "about": "Four decimals at most. Goes only to api.weather.gov.", "form": "text", "first": "", "why_first": "Empty until you type a place." },
      { "id": "unit", "name": "Temperature", "about": "On badges and on Week ahead.", "form": { "one_of": ["F", "C"] }, "first": "F", "why_first": "The service is for the US." }
    ]
  },
  "worker": { "runtime": "fenced", "entry": "worker.js", "events": ["v1/issue.create", "v1/issue.due_on"] }
}
```

`runtime` is `fenced`, or `program` for one that needs Full access. Our server names itself to each host as "Nonlinear add-on" and the add-on's name. **A pack** has `"kinds": ["pack"]`, `"wants": []`, no `places` and no `worker`, and `"pack": { "looks": ["look.json"], "views": ["views.nonlinear-setup"], "rules": ["rules.nonlinear-setup"], "skills": ["skills/review-checklist"] }`: the form of 9e's Task 10d, opened by its one sheet.

**Names.** On this Mac an add-on has a number (`addons.id`), which never comes again and stands in its address (`:addon`). In a list it is `<maker>/<slug>`: the maker's name at GitHub and the `id` above. If two on this Mac have the same slug, the tools of the second begin with `<slug>-2`, because the hub takes each short name once.

### 5. The slots

Read in the code on 2026-12-28. All in `web/src/screens/`, unless it says otherwise.

| Slot | Where today | A list today? | Smallest change |
|---|---|---|---|
| `pages` | `all.ts`, `shell/{screen.ts,sidebar.tsx,shell.tsx}` | Yes | Two addresses, `/addons` and `/addons/:addon/:view?` (`:page` is taken for fixed pages). `Sidebar` takes `addonEntries` for a group "Add-ons" above the foot, last in band 4 of [One page, several plans](2026-12-28-one-page-several-plans.md), only if there is one |
| `settings` | `shell/{settings-find.ts,settings-side.tsx}` | Yes (`buildSettingsGroups`) | A page "Add-ons" in Preferences, This Mac, between "Finding" and "New versions". `SettingsSide` takes `addonSettingsGroups`, so "Find a setting" and `⌘K` find them |
| `commands` | `command/{commands.tsx,command-menu.tsx}`, `web/src/keys.ts` | Half | One more `CommandGroup`, at the end of group 2 there. What changes something has `changes: true`. `Situation` gets `extra?: readonly AddonBinding[]` and `KeyRead` gets `addon?: string`. Ours and `taken` are asked first, so no add-on can take a key of ours |
| `issue.badges` | `issues/row.tsx` (`Facts`, `cardLook`) and `issue-top` in `issue/issue-page.tsx` | No | Off at first. Each stands under "Display" with the add-on's name, for each view, and is turned on there. On a card and a row it counts as one of the four quiet marks ([One page, several plans](2026-12-28-one-page-several-plans.md), 14); what has no room stands behind "+2". On the issue's page all show. Their words go into `cardLook`, so the arrows between columns stay right |
| `issue.actions` | `issue/menu.tsx` (`IssueMenu`) | No | At the end of the menu |
| `issue.panels` | `issue/issue-page.tsx` | No | After `<FirstTies>` and before `<YouWereWriting>`: between rows 10 and 11 of 6.1 there |
| `issue.facts` | `issue/facts.tsx` | No | At the end of `<dl className="issue-facts">` |
| `agent.tabs` | `crew/work-strip.tsx` (`WorkStrip`) | No | Nothing changes while empty. Else `Segments` on top, "Work" first |
| `file.viewers` | `files/{file-page.tsx,views.tsx,kinds.ts}` | No | By `endingOf(name)`: for endings that we don't know, or as a second choice "Text \| <viewer>". HTML and SVG begin as text, as now |
| `dashboard.tiles`, `chat.above`, `chat.line`, `chat.beside`, `chat.panel`, `chat.message`, `chat.slash` | 9b, 12a | In their plans | Wired when those are there (those of a chat: Task 5b) |

`web/src/addons/slots.ts` (new) has all names and `useSlot`. An unused slot gives back the same empty list each time and draws nothing.

### 6. "Make me an add-on"

`AddOnMake` has a chat of 12b at the left, with the agent that you pick, and the piece at the right in `<AddonFrame>`. "Start building" makes `addons-dev/<slug>/` in the data folder (or takes a folder that you pick) and hands the agent our skill `build-nonlinear-addon`: description file, slots, ready parts, calls, and how to go on without a right. `crates/server/src/watch.rs` waits for 300 ms of quiet after a save, checks, and loads the frame again.

**The preview begins without any right.** If the agent adds one, a bar asks "The agent added: Talks to api.weather.gov. Allow it in the preview?" "Use this add-on" opens `AddOnWants`.

`non addon` ends with 0, 1 or 2 as always, and has `--json`:

```text
$ non addon new addon-a --kind window
Created ./addon-a: addon.json (name, rights, places), icon.svg (the picture), page.html (the piece)
Next: change the files, then run non addon check ./addon-a

$ non addon check ./addon-a
ok   addon.json (schema 1, window, 1 right)
ok   places and rights
ok   nothing private (0 keys, 0 private words)
ok   nothing leads out (tags, hosts, links)
ok   starts with every right (42 ms)
ok   starts without any right (38 ms)
Passed all 6 checks.                              (else: fail, with file, line and what to do)

$ non addon pack ./addon-a
Packed addon-a-1.0.0.nladdon (14 KB, 4 files)
sha256: 9f86d081…
Nothing private was found in it.
```

- **The first four checks** are `check_dir` in the core and need no server. **The last two** need Nonlinear: the server starts the worker, and `Desk::try_piece` opens the piece in the page of stage 8 that isn't shown ("the drawing room"). If Nonlinear isn't running, the first four are printed, then the usual sentence, and it ends with 1. With `--files-only` it does only the first four, and ends with 0 if they pass.
- `pack` checks first. A `.nladdon` is one JSON line for each file, sorted by path, compressed by `flate2`, without times, rights or links. So the same folder always gives the same fingerprint. `--entry` also prints the entry for a list, `--out FILE` picks the place.

### 7. The list

A list is a public repository, or any `https` address with the same files:

- `list.json`: `schema`, `name`, `description`, `open_to_all` (`false` at first), `checker` (the version of Nonlinear that checks), `updated_at`.
- `addons/<maker>/<slug>.json`: one file for each, so two proposals never collide. `icons/<maker>/<slug>.<svg|png>`: at most 64 KB, so browsing asks no maker's server.
- `index.json`: all entries in one file, with stars, downloads and `built_at`. Questions go to the maker's page. There are no ratings.
- `blocklist.json`: `{ "id": "maker-a/bad-addon", "versions": ["1.0.0"], "sha256": "…", "reason": "…", "since": "2027-01-05" }`.

An entry has `name`, `summary`, `kinds`, `phone` and `license` as in `addon.json`, and:

```json
{
  "schema": 1, "id": "maker-a/due-day-weather", "reviewed": "auto", "first_listed": "2027-01-01",
  "icon": "icons/maker-a/due-day-weather.svg", "icon_sha256": "3b4c…",
  "maker": { "github": "maker-a", "github_id": 1001, "name": "maker-a", "repo": "https://github.com/maker-a/due-day-weather", "issues": "https://github.com/maker-a/due-day-weather/issues" },
  "versions": [{
    "version": "1.0.0", "nonlinear": "1", "size": 14320, "sha256": "9f86…", "published_at": "2027-01-01T00:00:00Z",
    "url": "https://github.com/maker-a/due-day-weather/releases/download/v1.0.0/due-day-weather-1.0.0.nladdon",
    "wants": ["issues.read", "events.hear", "network:api.weather.gov"], "places": ["pages", "issue.badges", "commands", "settings"]
  }]
}
```

**The check has two halves.** In the first a stranger's code runs, and it could change what that half says. **So the first can only stop a proposal, and its pass counts for nothing.** What lets one in is worked out anew in the second, where no such code runs, from the files themselves.

1. `check-addon.yml`, on `pull_request`, with a key that only reads, starts the add-on. It builds `non` and `nonlinear-server` from Nonlinear's source at `checker` and runs `non addon check`. `nonlinear-server --window-for-tests` takes the app's place, a script opens the address that it prints in Playwright's WebKit, and every host leads to a server that counts: 0 requests to hosts that weren't named.
2. `let-in.yml`, on `workflow_run`, runs only what is on the list's main branch and Nonlinear's own source at `checker`. It checks out nothing of the pull request and reads nothing that the first half wrote. **Its first job may only read.** From GitHub's own event it takes repository, branch and commit, finds the pull request by them, and fetches the entry at that commit and the file of the release. All of this has to hold: only `addons/<maker>/<slug>.json` and its icon changed; `maker.github_id` is the number of whoever proposes, also in the entry that is there already and in the others of that folder; `url` leads to a repository of theirs; `reviewed` is `auto`; with `open_to_all: false` it is the list's owner; the file has the size and fingerprint of the entry; `wants` is the same in both; `non addon check --files-only` passes; the first half didn't fail. **Its second job may write** and gets only that yes: `gh pr merge <n> --merge --match-head-commit <sha>`, then `gh workflow run build-site.yml`, because its merge starts nothing by itself. An add-on that wants `full_access` gets the label `needs-owner-review` and waits.

What an add-on does while it runs is held by the fence on each Mac.

**Taking one back** is a pull request that only removes: the entry and its icon. There is no release to fetch and nothing to start. The first job of `let-in.yml` reads the entry as it stands on the main branch, and says yes only if its `maker.github_id` is the number of whoever proposes. The second job merges as above. This also works while `open_to_all` is `false`. If anything else changes with it, it is refused. The list's owner takes any entry out with a push of their own.

`build-site.yml` runs on `workflow_dispatch`, after the owner's own pushes, and once a day. It makes `index.json` and the website: plain pages without scripts at GitHub Pages, each with "Open in Nonlinear". Counts take 2 requests for each add-on, so one run renews 450, the oldest first. If the daily run stops after 60 quiet days, only the counts get old, and `built_at` says so.

**Marks:** "Checked by a program, not by a person", or the owner's own mark (`reviewed: "owner"`), which only the owner can set.

**A link** is `nonlinear://addon?list=<address of the list>&id=<maker>/<slug>`, read by 9e's `from_browser.rs`. It opens `BrowseOne` and puts nothing in. If you don't have that list, it offers to add it.

**"Share with everybody"** packs, looks through (also for "Never send these"), and shows in `ShareWithAll` each file that will be public. After your press and the Mac's question it runs, by stage 3's `Gh`. **Each step looks first (`gh api -i`) and does only what is missing,** so the same run also works a second time and after a stop anywhere. Only 404 means "not there". Any other fault stops it with a sentence.

```sh
gh api -i "repos/maker-a/due-day-weather/releases?per_page=100"   # shows drafts, too
gh release create v1.0.0 FILE --repo maker-a/due-day-weather --title TITLE --notes-file NOTES
gh repo fork OWNER/LIST --clone=false --default-branch-only
gh repo sync maker-a/LIST
gh api -i "repos/OWNER/LIST/pulls?state=all&head=maker-a:BRANCH"
gh api -i repos/maker-a/LIST/git/ref/heads/BRANCH                 # 404: ask for main, its object.sha goes into REF.json
gh api -i --method POST repos/maker-a/LIST/git/refs --input REF.json
gh api -i "repos/maker-a/LIST/contents/PATH?ref=BRANCH"           # with its PUT: first the entry, then the icon
gh api -i --method PUT repos/maker-a/LIST/contents/PATH --input PUT.json
gh pr create --repo OWNER/LIST --base main --head maker-a:BRANCH --title TITLE --body-file BODY
```

- **Release:** public with the same `digest`: go on. With another: ask for a new version number. A draft with our title is left from a stop: `gh release upload --clobber`, then `gh release edit --draft=false`.
- **Fork:** a new one can take 5 minutes, so the sync is tried until then, never with `--force`.
- **BRANCH** is `<slug>-<version>`, with `-2`, `-3` behind it once a proposal from it was merged or closed. An open one is used again.
- **PUT.json** has `message`, `content`, `branch`, and `sha` if the file is there. Equal content isn't sent. If the list has all of it already, nothing is proposed.

(Read at `cli.github.com/manual`, `docs.github.com/en/rest` and in `gh`'s source. `--head` takes no organization, so the fork is in the person's own account.) Without `gh`, "Copy the files and open GitHub". "Take it out again" goes the same way without a release, from `<slug>-out`, with `DELETE` and the file's `sha`; 404 means gone already.

**When one is on the blocklist,** by name and version or by fingerprint, the app takes its frames away, ends its worker and its key, keeps its data, and shows `AddOnTurnedOff`: "<Name> was turned off because <list> says: <reason>", with "Move to trash" and "Turn it on anyway" (in the pane).

### 8. Updates, trouble, sharing, the phone

- **An update that wants more waits.** More is: a new right, host or folder, `full_access`, or a tool whose description changed. One that wants the same or less follows your setting.
- **A broken one is stopped** and says why, with "Restart". **"Start without add-ons"** is in the app's menu and in `NONLINEAR_NO_ADDONS=1`. It comes by itself after two crashes within a minute. **Taking one off** asks whether its settings and data go into the trash, too.
- **With people:** as a `.nladdon` file, or as one more `Thing` of 9f. Its data and its key never go along. In an organization, whoever may ("Offer an add-on to everybody", a new line in 9f's table of roles, the admin at first) marks one. Each person still sees `AddOnWants`, and can turn it off for good. Full access is never on by itself.
- **On the phone no code of an add-on runs at first,** not even yours. Our app holds a piece on the Mac (a script in every frame, `LIST`, `SWITCHED_OFF`). A page on the Home Screen has none of that: by WebRTC or a `<link>` a piece could send what it reads to anybody, whatever its policy says. So `"phone": true` shows only data, drawn by our own parts: badges, lines in `⌘K`, settings. A press goes into the outbox, if that phone may, and the worker on the Mac does it. For the rest `AddOnWants` and `AddOnPage` say: "This part opens only on your Mac. On a phone it could send what it reads to anybody." Task 1 tries whether more is safe.

## The attacks first

Each line has its test in Task 11.

| Way | What stops it | What stays possible | Test |
|---|---|---|---|
| A piece reads the window's key or our page | Another origin, sealed; `key_script` only in the main frame; no `ipc` | What you ticked | `frame_cannot_read_window_key_or_parent_dom` |
| It speaks to the internet or opens a window | `connect-src 'none'`, `LIST`, `SWITCHED_OFF`, `NO_CALLS_ELSEWHERE`, the bare `sandbox`. On the phone none of its code runs | Nothing known | `frame_cannot_escape_network_or_open_windows` |
| One add-on reads another's data | No storage in frames; data goes by the add-on that the server knows, never by one that a message names; `<word>` | Nothing known | `addon_cannot_read_or_write_another_addons_data` |
| It looks like Nonlinear and asks for a password | The bar outside the frame; no dialogs; real questions only in the pane or from the Mac | **Somebody who overlooks the bar and types a password** | `addon_cannot_forge_pane_or_password_prompt` |
| Orders for agents in its words | All of it is outside text, unless you trust it; a tool rests when its description changes | An agent that follows marked words anyway | `addon_words_are_outside_text_for_agents` |
| An update wants more | It waits for `AddOnWants` | A maker who misuses what was ticked before | `update_that_asks_for_more_waits_for_yes` |
| The file was swapped | The fingerprint | Nothing known | `tampered_release_file_fails_fingerprint_check` |
| A bad one is known | The blocklist, by name and by fingerprint | It runs until your app fetches the list | `blocklisted_addon_stops_at_once` |
| A worker gets out | The closed box; files and calls only through the server, which calls exactly the address that it looked at | With Full access all that you can do. It says so before | `worker_cannot_escape_file_or_network_fence` |
| It hangs, fills the memory or floods us | Limits of `addon-worker`; 2 seconds for a guard; a frame that sends ten times what it may in a minute is taken out | A short delay | `runaway_addon_is_stopped_without_hurting_nonlinear` |
| Nothing opens any more | "Start without add-ons" | | `start_without_addons_opens_clean_when_all_broken` |

## What can be set

Rows of `SETTINGS` (stage 13). Rights are always in sight. "Never" and "For ever" are `None` in the code. "Add-ons" is the page in Preferences. Trust ("No" at first) and calls a minute (600, 60 of them changes) are 9e's own settings and stand on each add-on's page.

| Setting | First choice, and why | The others | What can go wrong | Where, and task |
|---|---|---|---|---|
| Add-ons (`addons.enabled`) | **On.** It does nothing until you have one | Off | "Your add-ons stand still until you turn this on again." | Add-ons, in sight. 3 |
| What one may do | **What it wants is ticked, Full access isn't.** You see each line before the press | Any line off; only some projects or teams; Full access (in the pane) | "It can do everything on this Mac that you can." | `AddOnWants` and its page, in sight. 4 |
| Updates (`addons.updates`) | **Ask me.** Nothing changes under your hands | By themselves, if they don't want more / Never | "It can look or work differently while you aren't looking." | Add-ons, in sight. 10 |
| Fetch the lists (`addons.list_check`) | **Only when I open "Browse add-ons".** Nobody is called before | Once a day / Every so many hours / Never by itself | "GitHub sees this Mac's address each time. Without it, you hear later that an add-on turned out bad." | Add-ons, in sight. 10 |
| Lists (`addons.lists`) | **Ours** | Add another / Take ours out | "Whoever runs a list decides what stands in it." | Add-ons, in sight. 10 |
| One that is on the blocklist | **Turned off at once** | Turn it on anyway (in the pane, for this one) | "The list says that it does harm. Only do this if you looked at it yourself." | `AddOnTurnedOff`, in sight. 10 |
| From your organization (`addons.org_policy`) | **Shown to me, with what it wants** | Off for one / Don't show me any | "What the others use is missing in your window." | Add-ons, in sight. 8 |
| Memory of a worker, room for its data, time for one call (`addons.worker_memory_mb`, `addons.storage_mb`, `addons.worker_cpu_seconds`) | **128 MB, 10 MB, 5 seconds.** Enough for a small helper | Any number / No limit, for the time "Never stop it" | "One mistake can fill your disk or keep this Mac busy until you stop it." | Add-ons, folded. 5, 6 |
| Very big add-ons (`addons.biggest_mb`) | **Ask first,** over 20 MB, or 100 MB unpacked | Any number / Never ask | "It can fill your disk." | Add-ons, folded. 3 |
| What was in the trash (`addons.trash_keep`) | **For ever** | As the trash does | "Its settings and data are gone then." | Add-ons, folded. 3 |

**What has no setting:** the 2 seconds of a guard (decision 6).

## What only the owner can decide

| | Recommendation | If you say nothing |
|---|---|---|
| 1. Where does "Add-ons" stand in the settings? | **Preferences, This Mac,** between "Finding" and "New versions", with a quiet link from "Appearance" and "Tools and skills" | There |
| 2. **May the license "Apache-2.0 WITH LLVM-exception" go on our list?** Without it there is no WebAssembly. It is Apache-2.0, which is on the list, but asks for less | **Yes** | It isn't added. Workers get the Mac's older fence, `sandbox-exec` |
| 3. When does the list open to everybody? It stands in your name, and something bad has to come out quickly | **Not at first:** only your own add-ons. After Task 11, when you want to look after it | Only your own |
| 4. Do add-ons with Full access go in by themselves, too? | **No.** You look at each | They wait for you |
| 5. The drawings, in two groups, and a yes after the attack before an add-on with code by somebody else may be put in | When their turn comes | Nothing is built without its drawing, and no such add-on can be put in |
| 6. May the 2 seconds that a guard has be changed? Two rules meet here: no limit of ours is closed to you, and nothing holds an agent up (`AGENTS.md`) | **No.** An add-on that hangs would hold up every agent, also at night | It stays at 2 seconds |

## Try these first

Task 1, on this Mac, with made-up data, before Tasks 4 to 10. Nothing waits for the one on the iPhone. Results go into `docs/notes/stage-14-trial.md` (new).

| Question | Good is | If it fails |
|---|---|---|
| A frame from the second port in the app's web view, with the policy and headers above: do script, module, style and font load? Does `Sec-Fetch-Dest: iframe` come, and is the page refused when a window goes there? Is the whole list of `window-trial.md` still shut? | All load, nothing gets out, a message there and back under 5 ms | A port for each add-on, which also has `/kit/`, and `allow-scripts allow-same-origin` in **both** places, at the frame and in the policy: a browser keeps to what both allow. Each port is an origin of its own, and `Access-Control-Allow-Origin` goes. Then the whole trial again, with two add-ons against each other: storage, `BroadcastChannel`, each other's page, and cookies, which aren't kept apart by port. Storage is emptied when the frame closes. If one gets through, there are no frames, only the small things |
| The six points for WebAssembly, signed as stage 13 signs, first with Pulley, then with Cranelift | All six | `sandbox-exec` with QuickJS. If that doesn't hold on macOS 27 (this Mac has 26.4.1): workers only with Full access, and the page says why |
| Does `plugin.wasm` compile and run a `worker.js` by `compile-src` and `invoke`, without Javy's own program? Does a promise come to its end? | Both | Build a plug-in of our own from `javy-plugin-api`. Without promises: only calls that wait |
| From saving a file to the new piece, 20 times | Under 500 ms | 150 ms of quiet. Styles are exchanged without loading the frame again |
| On an iPhone's Home Screen (iOS 18.4 and the newest), against a server that counts: a sealed frame with only our code starts an add-on's script as a browser's worker, from `blob:`, with `connect-src 'none'`. Does anything get out (`fetch`, `WebSocket`, `EventSource`, `WebTransport`, `importScripts`, a worker of its own)? Does it see keys or IndexedDB? As a proof, a page there tries `preconnect` and WebRTC, also from an empty frame and `srcdoc` | The page is counted, the script never. Then a piece may bring such a script: it says what to draw, and our parts draw it. Tried again with each new iOS. A page of its own waits for WebKit | It stays at badges, lines in `⌘K` and settings |
| Both workflows, on a throwaway public repository with a fork: does a pull request that changes the first one get in? Does the second find the pull request by branch and commit, merge, start the website and count? A release in a repository without a commit? | It doesn't, and the rest runs | Merging stays a press of the owner's |

## Global Constraints

Those of `AGENTS.md`, 1b, 9e, 11, 12b and 13, and:

- **Addresses:** the list, `github.com` and `release-assets.githubusercontent.com` get their lines in `docs/addresses.txt`.
- **Names in tests and starters:** `agent-a`, `TST`, `maker-a`, `addon-a`, `addon-b`.
- **Rights are checked in the core.** Full access, a new AI program, trust and "Turn it on anyway" need the pane or the Mac.
- **Nothing is lost.** A `.nladdon` lies in `files/`, named by `FileTable::Addons`, so backups have it. `addons` and `addons-dev` stand in `ONCE_THERE_IS_ONE`.
- **Each change is one transaction with an event.** Two are without: when a list was fetched (`last_checked_at`, `etag`), and `addon_data`. Both go into the list in `AGENTS.md`.
- **The walls of the window stay,** but for the two changes under 1. New tries go into the job `mac` in `ci.yml`.
- **No test starts the real `gh`.** `is_known` in `gh.rs` stays for looking. The commands of "Share with everybody" are a closed list of their own.

## Review Focus

1. **A piece gets out of its frame.** `an_addon_frame_cant_reach_the_key_or_the_internet`, `an_addon_frame_cant_navigate_the_window` (5), the first two of the table (11).
2. **An add-on gets at what wasn't ticked.** `project_reach_hides_other_projects_in_same_team`, `unticked_right_is_refused_cleanly` (4), `addon_fetch_allows_only_ticked_hosts_and_stops_redirects_and_private_ips`, `addon_folder_fence_stops_symlinks_and_password_files` (6), `worker_cannot_escape_file_or_network_fence` (11).
3. **An update or a swapped file brings more.** `rights_grew_catches_new_right_host_folder_or_changed_tool` (4), `blocklist_turns_off_matching_addon_by_id_or_sha256` (10), `tampered_release_file_fails_fingerprint_check` (11).
4. **It deceives the owner or an agent.** `addon_tool_registers_in_hub_and_pauses_on_description_change` (6), `addon_cannot_forge_pane_or_password_prompt` (11).
5. **It stops Nonlinear or an agent.** `start_without_addons_flag_and_double_crash_fallback` (3), `guard_hook_holds_step_with_reason_and_never_blocks_on_hang_or_crash`, `worker_memory_and_cpu_caps_stop_runaway_cleanly` (6).

## File Structure

All new.

```
docs/                                      notes/stage-14-trial.md  notes/stage-14-results.md  security/addons.md  mockups/addons.py
crates/wire/                               src/addons.rs  walks/addon-list.json  walks/addon-share.json
crates/core/src/event_version.rs
crates/core/src/addons/                    mod.rs manifest.rs pack.rs check.rs store.rs rights.rs updates.rs lists.rs
crates/core/skills/build-nonlinear-addon/  SKILL.md
crates/addon-worker/                       src/main.rs  javy/plugin.wasm
crates/server/src/addons/                  mod.rs serve.rs bridge.rs worker.rs fetch.rs folders.rs market.rs publish.rs
crates/server/src/walks/addons.rs          crates/non/src/addon.rs
web/src/addons/                            slots.ts bridge.ts frame.tsx kit.ts
web/src/screens/addons/                    AddOns.tsx Wants.tsx Make.tsx Page.tsx Browse.tsx BrowseOne.tsx Share.tsx
addons-list-template/                      README.md, list.json, blocklist.json, workflows, scripts
```

## What can run side by side

```
early:   2 slots and names of events (after 1b)  ▸  3 packs (after 9e's 10d, 13's 1, and the drawing `AddOns`, made then)
then:    1 trials, drawings ─ 4 rights ─┬─ 5 pieces ──┬─ 7 make me one ─ 9 the list ─┬─ 10 browse, share ─ 11 attack
                                        └─ 6 workers ─┴─ 8 from GitHub, people ──────┘
```

## The walks

In the form of [stage 2](2026-12-26-stage-2-the-phone.md)'s Task 10b, chapter `Tools`, as `Connection::{AddonList, AddonShare}`. Task 10 builds both.

| Walk | Step | Looked at by | Most likely goes wrong, and what to try first |
|---|---|---|---|
| **`addon-list`** | 1. Paste its address | `list.json` is there, by `https` | It is the address of the repository. The one of its website has `github.io` in it |
| | 2. Its name and how many it has | Your press | |
| | 3. How often lists are fetched: `addons.list_check`, the same for all | The choice | |
| **`addon-share`** | 1. Pick your add-on | It passes the check, and nothing private is in it | A key was found. Press on it to take it out |
| | 2. Pick your public repository | `gh` sees it, and it has a commit | Not signed in to `gh`: the walk `github` of stage 2. Or "Copy the files and open GitHub" |
| | 3. Each file that will be public, then "Publish" | The release and the proposal are there | GitHub asks for a press on a new account's first proposal. It can take a day |

**Taking one away:** a list is no longer fetched, its add-ons stay, and the page says that no warning comes from there any more. After "Take it out again" your release stays at GitHub.

---

### Task 1: Trials, threats, drawings
**Files:** Create: `docs/notes/stage-14-trial.md`, `docs/security/addons.md`, `docs/mockups/addons.py`. Modify: this plan.

- [ ] **Step 1: Read this plan against the code and the plans as they are by then,** and correct it. Take the newest repair of `wasmtime` 48, or the next version that can be divided by 12.
- [ ] **Step 2: Write `docs/security/addons.md`** from the table above. An agent of another model family names what is missing. Each point is answered there.
- [ ] **Step 3: Make the six trials,** and write down numbers, sizes and licenses. Then this plan says which way workers go.
- [ ] **Step 4: Draw,** light and dark, 1440 × 900 and 960 × 640. *First group:* `AddOns` (with packs, one that stopped, "Start without add-ons"), `AddOnWants` (ticks, projects, Full access), `AddOnMake` (with the bar for a new right), `AddOnPage` (with its bar; also a row with badges and `WorkStrip` with a tab). *Second group:* `Browse` (with "New", stars, search, "Add another list…"), `BrowseOne` (with both marks), `ShareWithAll`, `AddOnTurnedOff`.
- [ ] **Step 5 (owner):** Look at them, lend an iPhone for its trial, and answer decisions 1 to 6. **Commit:** `git commit -m "docs: draw add-ons, write down their threats and what the trials showed"`

### Task 2: Slots, and names of events that stay *(can come early)*
**Files:** Create: `web/src/addons/slots.ts`, `crates/core/src/event_version.rs`. Modify: `all.ts`, `addresses.txt`, `shell/{screen.ts,sidebar.tsx,shell.tsx,settings-side.tsx,settings-find.ts}`, `command/commands.tsx`, `issues/{row.tsx,view.ts,display.tsx}`, `issue/{issue-page,menu,facts}.tsx`, `crew/work-strip.tsx`, `files/file-page.tsx` (all in `web/src/screens/`), `web/src/keys.ts`. Test: `web/src/addons/slots.test.ts`, `crates/core/tests/event_version.rs`. **Needs:** 1b, and 9h's Task 5, which gives a view its `v`.

**Interfaces. Produces:**
```ts
export type SlotName = 'pages' | 'settings' | 'commands' | 'issue.badges' | 'issue.actions' | 'issue.panels' | 'issue.facts'
  | 'agent.tabs' | 'file.viewers' | 'dashboard.tiles' | 'chat.slash'
  | 'chat.above' | 'chat.line' | 'chat.beside' | 'chat.panel' | 'chat.message'
export function useSlot<K extends SlotName>(slot: K, ctx: SlotContext[K]): readonly SlotItem[K][]
export interface AddonBinding { id: string; area: 'anywhere' | 'issue'; keys: readonly string[] }
```
```rust
pub const API_VERSION: u32 = 1;
pub const V1_EVENTS: &[(&str, &str)];     // ("v1/issue.create", "issue.create"): the name outside, and the kind in `events`
```
It is the one list of what can happen, and its lines stand in [9e](2026-12-26-stage-9e-connections.md), Task 4. If that is built, this task only takes it. If not, it is made here, whole, as it stands there. At first the two names are the same but for `v1/`. If a kind gets another name, the left side stays.

For the five places in Task 5b, each name has its own entry in `SlotContext` and `SlotItem`. A place grants no rights. Reading the chat still needs `chats.read`.

| Place | Given (`SlotContext`) | Can return (`SlotItem`) |
|---|---|---|
| `chat.above` | Chat ID and maximum width | One line above the text field with text, a bar or a button |
| `chat.line` | Chat ID and maximum width | A short status or button in the line below the text field |
| `chat.beside` | Chat ID and available size | A small view beside the text field in a sealed frame |
| `chat.panel` | Chat ID and available size | A named panel with a view in a sealed frame |
| `chat.message` | Chat ID and message ID | One menu item with a label and an action |

**A view keeps which marks of add-ons it shows:** `Show` in `view.ts` also takes one by the add-on's name and the badge's `id`, and the view's `v` goes up by one (9h, Task 5). If stage 4's Task 5 is there, `View` in `crates/wire` gets the same. A mark whose add-on is gone or switched off shows nothing, and stays in the view.

- [ ] **Step 1: Write the failing tests:** `slots_empty_renders_nothing_extra` (each screen and `cardLook` as before, byte for byte); `sidebar_and_settings_accept_dynamic_addon_entries`; `addon_keys_never_override_mac_or_builtin_keys`; `issue_badges_are_off_until_display_turns_them_on`; `issue_badges_update_card_look_and_count_among_the_four_marks`; `work_strip_adds_tabs_only_when_slot_non_empty`; `file_page_keeps_safe_text_viewer_for_html_and_svg`; `v1_event_names_stay_frozen` (each name leads to a kind that is written somewhere, and a list in the test fails if one goes).
- [ ] **Step 2: Run, implement, run.** `cd web && npm test -- src/addons`; `cargo test -p nonlinear-core --test event_version`. The two lines in `all.ts` have no `screen` yet. `MAKE_ADDRESSES=1` as `AGENTS.md` says, then its server tests. **Commit:** `git commit -m "core, web: give places in the window and events names that stay"`

*You can try:* a made-up entry in the gallery shows a badge once "Display" has it on, a tab, a line in `⌘K` and a setting. Else nothing looks different.

### Task 3: Packs, the page "Add-ons", "Start without add-ons" *(can come early)*
**Files:** Create: `crates/wire/src/addons.rs`, `crates/core/src/addons/{mod,manifest,pack,store}.rs`, `NNNN_addons.sql`, `web/src/screens/addons/AddOns.tsx`. Modify: `crates/core/src/{files,backup_needs,sent,remains,trash,trash_list,emptying}.rs`, `crates/wire/src/{call,window,trash,settings}.rs`, `crates/server/src/{call,window}.rs`, `crates/app/src/{menu,app,running}.rs`, `calls.ts`, `all.ts`, `AGENTS.md`. Test: `crates/core/tests/addons_pack.rs`, `crates/server/tests/left.rs`, `web/tests/addons-pack.spec.ts`. **Needs:** Task 2; 9e's Tasks 10b (`look_through`) and 10d (`small_things.rs`); 13's Task 1; the drawing `AddOns`, with the owner's yes. If Task 1 hasn't come yet, that one is drawn first.

**Interfaces. Produces:** tables `addons(id INTEGER PRIMARY KEY AUTOINCREMENT, slug, maker, name, version, summary, kinds, phone, sha, size, source_kind, source_ref, enabled, stopped_reason, installed_at, updated_at, trashed_at, emptied_at)` with the index `addons_by_sha`, `addon_data(addon_id, key, value, updated_at, PRIMARY KEY(addon_id, key))`, `addon_settings(addon_id, setting_id, value, updated_at, PRIMARY KEY(addon_id, setting_id))`; `FileTable::Addons`, `Of::AddOn(i64)`, `TrashKind::AddOn`; `AddonManifest`, which is `addon.json` field by field, with `AddonMaker`, `AddonKind`, `PackFiles`, `WantedRight`, `AddonPlaces`, `WorkerSpec`, `ProviderSpec`; settings `addons.enabled`, `addons.trash_keep`, `addons.biggest_mb`; and
```rust
pub fn pack_dir(dir: &Path, max_bytes: u64) -> Result<PackedAddon, AddonError>;
pub fn unpack_checked(bytes: &[u8], expected_sha: Option<&str>, max_unpacked: u64) -> Result<UnpackedAddon, AddonError>;
WindowOp::{Addons, InstallAddon { from: InstallFrom, take_pack_items: Vec<String> }, ToggleAddon { id: i64, enabled: bool },
           TrashAddon { id: i64, with_data: bool }, SetAddonSetting { id: i64, setting: String, value: Value }}
```

- [ ] **Step 1: Write the failing tests:** `manifest_rejects_bad_ids_traversal_and_unknown_schema`, also a link in the folder; `pack_is_deterministic_and_stops_decompression_bomb` (nothing on the disk before); `pack_without_code_installs_only_ticked_items` (nothing is ticked beforehand, an automation arrives switched off, a pack that has code is refused); `uninstall_moves_addon_and_optional_data_to_trash_and_restores`, a backup has the file until the trash is emptied, a backup from before this table can still be read, and the clearing of files that nobody attached leaves that of an add-on there (`sent::needed` goes by `FileTable`, and `IS_NAMED` names the new table); `start_without_addons_flag_and_double_crash_fallback`, with a bar that says why; `addons_page_shows_packs_toggles_and_trash_in_all_looks`.
- [ ] **Step 2: Run, implement as drawn, run,** with `left.rs` and the types of `nonlinear-wire`. **Commit:** `git commit -m "core, server, web: put in, switch off and take out packs without code"`

*You can try:* put a look, a view and a rule into one file, and take two of the three on another copy.

### Task 4: Rights, and what an update wants
**Files:** Create: `crates/core/src/addons/{rights,updates}.rs`, `NNNN_addon_rights.sql`, `web/src/screens/addons/Wants.tsx`. Modify: `crates/core/src/reach.rs` and each file that 9e's Task 2 names as reading with a reach, `apps.rs`, `crates/server/src/{lib,auth}.rs`, `crates/server/src/api/mod.rs`, `crates/app/src/{app,pane}.rs`, `web/pane/`. Test: `crates/core/tests/{addon_rights,reach}.rs`, `web/tests/addon-wants.spec.ts`. **Needs:** Tasks 1 and 3; 9e's Tasks 2 to 4; 11's Task 11 (the pane).

**Interfaces. Produces:** `pub enum Projects { All, Only(BTreeSet<i64>) }` in `Reach`, `All` for everybody else; `apps.kind` `add-on`; tables `app_projects(app_id, project_id, PRIMARY KEY(app_id, project_id))`, `addon_grants(addon_id, right_key, granted, updated_at, PRIMARY KEY(addon_id, right_key))`, column `addons.app_id`; `GrantedRights`, `ToolFingerprints`; `Settings::others_code: bool` of the server, `false` in the app until Task 11: then an add-on with code that wasn't made in `addons-dev` on this Mac is refused with a sentence, whichever way it comes. Tests turn it on; and
```rust
pub enum AddonRight { IssuesRead, IssuesComment, IssuesCreate, IssuesChange, FilesRead, FilesAttach, WorkCrew, EventsHear, StepsGuard, AgentsTools,
                      Network(String), FolderRead(PathBuf), FolderWrite(PathBuf), AiProvider, FullAccess }
pub fn right_in_words(right: &AddonRight) -> (&'static str, String);                 // pure: the table above
pub fn rights_grew(current: &GrantedRights, next: &[WantedRight], old_tools: &ToolFingerprints, new_tools: &ToolFingerprints) -> Vec<WantedRight>;   // pure
```

- [ ] **Step 1: Write the failing tests:** `every_right_maps_to_plain_words_and_reach` (a `match` without "else"); `project_reach_hides_other_projects_in_same_team` (every reading call; the filter stands in the SQL; an issue without a project isn't seen; a new one needs a project from the list); `unticked_right_is_refused_cleanly`, on the next call; `full_access_and_trust_require_pane_confirmation`; `rights_grew_catches_new_right_host_folder_or_changed_tool`, and gives nothing for the same or less; `addon_wants_lets_owner_untick_each_right_and_pick_projects`, by keyboard and VoiceOver; `code_by_others_stays_out_until_the_owners_yes` (packs come in).
- [ ] **Step 2: Run, implement as drawn, run.** All of 9e's tests stay as they are. **Commit:** `git commit -m "core, web: say what an add-on wants, and let each right be unticked"`

*You can try:* open any `.nladdon`, read what it wants, untick two lines and pick one project.

### Task 5: Pieces of the window
**Files:** Create: `crates/server/src/addons/{mod,serve,bridge}.rs`, `web/src/addons/{bridge.ts,frame.tsx,kit.ts}`, `Page.tsx`. Modify: `crates/server/src/{lib,listen,door,pages,auth,window}.rs`, `crates/app/src/{windows,running}.rs`, `crates/app/tests/{rules,tries}.rs`, `crates/server/tests/pages.rs`, `ci.yml`, `calls.ts`, `web/vite.config.ts`, `web/src/phone/`. Test: `crates/server/tests/addon_serve.rs`, `web/tests/addon-window.spec.ts`, `web/tests/phone/addon.spec.ts`. **Needs:** Tasks 2 and 4; 2 for the phone, 9b for tiles, 12a for the slots in a chat: what isn't there yet is left out.

**Interfaces. Consumes:** `Ours`, `Shows`, `POLICY`, `useSlot`. **Produces:** `AddonServer`; `WindowOp::{AddonCall { addon: i64, request: AddonBridgeRequest }, AddonPort}` (`Option<u16>`); `AddonMessage`; `<AddonFrame addon slot entry context />`; `/kit/kit.css` and `/kit/kit.js`, made from `web/src/theme/` and `web/src/parts/`: buttons, lists, fields, empty, badge, as in the gallery; setting `addons.storage_mb`.

- [ ] **Step 1: Write the failing tests:** `addon_listener_stays_off_when_no_window_addon_is_enabled`, and `POLICY` is then what it was; `addon_server_serves_only_verified_files_and_refuses_traversal` (a changed file, `..`, a link, another `Host`, a wrong `<word>`, `Sec-Fetch-Dest: document`: all the same 404; each answer has the headers of 1); `open_windows_load_again_when_the_first_piece_is_switched_on`, and one with unsaved words waits; `addon_frame_receives_theme_and_only_granted_api_data` (a new look within 200 ms, data after a reload); `all_window_slots_work_from_one_sample_addon`; `phone_shows_only_the_data_of_an_addon_and_runs_none_of_its_code`, and nothing with `"phone": false`; in the app `an_addon_frame_cant_reach_the_key_or_the_internet` and `an_addon_frame_cant_navigate_the_window`.
- [ ] **Step 2: Run, implement as drawn, run,** the app's tries outside of a command sandbox. **Commit:** `git commit -m "server, app, web: show pieces of add-ons in a sealed frame"`

*You can try:* a small add-on with a page, a badge, a command, a viewer and settings, in each look.

### Task 5b: Small pieces for a conversation, ready made and your own *(asked for on 2026-12-31)*

*The owner: "a small selection of little mods that users can add to their conversation windows, and if possible, the ability to make their own similar to claude mods".* They are add-ons and nothing beside them: one word on screen, one page, one list. "Mods" finds them in search and in `⌘K`. There are three ways to one, and the first two need no foreign code. So **these two come early, with stage 12's Task 15d,** and don't wait for the rest of this stage.

**1. Ready made, by us.** "Add to this chat…" in a chat's menu and at "Around the text field…" opens a small page with a picture of each, moving, in the chat it is meant for. One press puts it in, one takes it out: for this chat, for all, for a project.

| Piece | What it shows | Where |
|---|---|---|
| Suggestions | Commands that fit now (12/15d) | Above the text field |
| In the background | What runs, and for how long | Above the text field |
| What's left | Of the week, of the five hours, of a key's limit | In the line below |
| Checks | The pull request's checks as small dots, a red one opens | In the line below |
| Last test run | Green or red, when, and how many | In the line below |
| My list | A few boxes to tick for yourself. The agent sees it only if you say so | In the panel |
| Scratchpad | Words you don't want to send yet. Can be made a page | In the panel |
| Changed files | All of this conversation, with plus and minus | In the panel |
| Timer | How long you have been at it, and a quiet word after a time you choose. Off at first, also here | In the line below |
| A sheep that knits | It knits while the agent works, sleeps when it waits, and looks at you when it needs you. The scarf gets longer with the day. Still if the Mac is set to less motion | Beside the text field |

**2. Without code.** "Make your own" › "Create a button": *When* (the conditions of the automations: files changed, a check fails, half full, an hour went by …) *show* (words, a number, a bar, a button that puts a command into the text field). Nonlinear draws this button itself. It is not an add-on and needs no permissions. Only the owner's click puts the command in that chat's text field. The button never sends or runs it.

**3. With an agent.** "Make your own" › "Build with an agent": the page of part 6 above, with a made-up conversation at the right in which the piece already stands. "Show me how many tests are left" is enough. It becomes an add-on like any other, sealed, with its rights to untick.

**New places** beside those of part 5: `chat.above`, `chat.line`, `chat.beside`, `chat.panel`, `chat.message` (an entry in the menu of a message), and `chat.slash` from there. Each piece in `chat.above` and `chat.line` has one line and a largest width, and can't push the text field away.

**New rights:** `chats.read` "Read this chat" (this one, or those you pick), `chats.draft` "Fill in the message field", `chats.send` "Sends messages in your name". The last one begins unticked, always.

**What none may do, and the page says so:** answer "May I?", switch on "Go ahead", change what was said, or draw something that looks like our own questions: a piece always has its name at hover, and what asks for a right stands in the app's own trusted page. *In Claude Code a mod can approve a command by itself (`code.claude.com/docs/en/plugins/mods/admin`). Here it can hold one back (`steps.guard`), but not wave one through. Who wants that has "Go ahead".*

**A mod made for Claude Code** draws inside Claude Code and can't be put in here. "Build with an agent" takes its folder as a pattern, and the agent builds the same thing for here.

Drawings: `ChatMods`, `ChatModOwn`, `ChatModMake`.

- [ ] **Step 1: Write the failing tests:** `a_piece_never_moves_the_text_field`; `a_line_of_my_own_runs_nothing`; `a_piece_without_chats_read_sees_no_word`; `no_piece_answers_may_i_or_switches_go_ahead_on`; `a_piece_that_crashes_leaves_the_chat_alone`; `the_sheep_is_still_with_less_motion`.
- [ ] **Step 2: Run, implement as drawn, run. Commit:** first the ready ones and the lines of one's own (`git commit -m "web: small pieces around a conversation"`), later the frame's places.

*You can try:* add the sheep and the checks to one chat, make a line of your own, and take all of it out again.

### Task 6: Workers, guards, tools, AI programs
**On Windows only WebAssembly counts,** because `sandbox-exec` is the Mac's. If the trial chose the second way, add-ons with a fenced worker stay off there, and the page says so.

**Files:** Create: `crates/addon-worker/`, `crates/server/src/addons/{worker,fetch,folders}.rs`. Modify: `crates/server/src/{call,jobs,door}.rs`, `crates/server/src/api/`, `hub/`, `programs/own.rs`, `Cargo.toml`, `deny.toml`, `scripts/build-app.sh` (puts `addon-worker` in and signs it), `crates/app/licenses/`. Test: `crates/server/tests/{addon_worker,addon_fetch,addon_tools}.rs`. **Needs:** Tasks 1 and 4; 9e (`where_to`, `apps.json`); 11 (the fence); Tools and skills, part B; [OpenRouter](2026-12-27-openrouter-and-other-services.md), Task 6.

**Interfaces. Produces:** `addon-worker` with its lines (`WorkerLine` in `crates/wire/src/addons.rs`); `POST /api/1/addon/{fetch,badge}`, `GET` and `PUT /api/1/addon/file`; settings `addons.worker_memory_mb`, `addons.worker_cpu_seconds`; and
```rust
pub trait WorkerRuntime: Send + Sync {
    fn dispatch_event(&self, event: &V1Event) -> Result<(), WorkerError>;
    fn run_guard(&self, step: &GuardInput, limit: Duration) -> GuardReply;
    fn call_tool(&self, action: &str, args: Value) -> Result<Value, WorkerError>;
    fn stop(&self);
}
pub enum GuardReply { Allow, Hold { reason: String }, TimedOut, Failed(String) }     // the last two let the step go on
pub async fn fetch(grants: &GrantedRights, req: &AddonFetch) -> Result<AddonFetchReply, Refusal>;
```

- [ ] **Step 1: Write the failing tests:** `worker_receives_only_v1_events_inside_its_project_reach`; `guard_hook_holds_step_with_reason_and_never_blocks_on_hang_or_crash` (`non done` and `non pr`; hung, crashed, Nonlinear gone); `worker_memory_and_cpu_caps_stop_runaway_cleanly`, with "Restart"; `addon_fetch_allows_only_ticked_hosts_and_stops_redirects_and_private_ips` (also a name that changes its address in between, 169.254.169.254, and a host that is unticked meanwhile); `addon_folder_fence_stops_symlinks_and_password_files`; `addon_tool_registers_in_hub_and_pauses_on_description_change`, and what it gives back is outside text; `provider_addon_registers_service_or_acp_program_after_mac_confirm`; `worker_code_never_sees_its_key` (it reads its raw input to the end, its environment and its arguments, as `worker.js` and as `worker.wasm`).
- [ ] **Step 2: Run, implement the way that Task 1 chose, run,** with `cargo deny check`. **Commit:** `git commit -m "server: run workers of add-ons in a program of their own"`

`plugin.wasm` is the file of Javy's release 9.1.0, kept in the repository. A test holds its fingerprint. `cargo-deny` doesn't see it, so the licenses of Javy and QuickJS go into `crates/app/licenses/kept.json` by hand.

*You can try:* the weather on a badge changes when you move a due date.

### Task 7: "Make me an add-on", and `non addon`
**Files:** Create: `crates/core/src/addons/check.rs`, `crates/non/src/addon.rs`, `crates/core/skills/build-nonlinear-addon/SKILL.md`, `Make.tsx`. Modify: `crates/non/src/{args,commands}.rs`, `help.txt`, `crates/server/src/{watch,call,desk}.rs`, `crates/app/src/desk.rs`, `crates/server/src/addons/mod.rs`, `all.ts`. Test: `crates/non/tests/addon.rs`, `web/tests/addon-make.spec.ts`. **Needs:** Tasks 5 and 6; stage 8 (the drawing room); 12b; Tools and skills, part C.

**Interfaces. Produces:** `check_dir(dir: &Path) -> Vec<CheckLine>`; `Desk::try_piece(&self, addon: &Path, granted: &GrantedRights) -> Tried`; `Op::TryAddon { dir: PathBuf }`; `non addon new <slug> [--kind pack|window|worker|provider] [--dir PATH]`, `non addon check [PATH] [--files-only]`, `non addon pack [PATH] [--out FILE] [--entry]`; `WindowOp::{StartDevAddon { slug, dir: Option<PathBuf>, kind }, PreviewDevRights { slug, grant: Vec<AddonRight> }, InstallDevAddon { slug }}`.

- [ ] **Step 1: Write the failing tests:** `non_addon_new_creates_valid_starter_for_each_kind`; `non_addon_check_catches_secrets_undeclared_hosts_bad_slots_and_unticked_crash`, each with file, line and what to do; `non_addon_pack_refuses_failed_check_and_prints_sha256_and_entry`; `make_me_an_addon_reloads_preview_on_file_save_and_holds_new_rights`, with a stand-in for the agent.
- [ ] **Step 2: Run, implement as drawn, run,** with `scripts/check-names.sh` over the starters. **Commit:** `git commit -m "non, server, web: let an agent build an add-on beside the chat"`

*You can try:* say what you want, watch it, use it.

### Task 8: From GitHub, with people, for an organization
**Files:** Create: `crates/server/src/addons/market.rs`, `NNNN_org_addons.sql`. Modify: `addons/store.rs`, `crates/core/src/{going,shares}.rs`, `crates/wire/src/settings.rs`, `AddOns.tsx`, `docs/addresses.txt`. Test: `crates/server/tests/addon_share.rs`. **Needs:** Tasks 4 to 6; 9f.

**Interfaces. Produces:** `InstallFrom::GitHubRelease { owner: String, repo: String, tag: Option<String> }`; `Thing::AddOn(i64)`; table `org_addons(id, maker, slug, list_url, sha256, offered_by, at, ended_at)` in the home that has the organization; setting `addons.org_policy`.

A file of a release is fetched from `github.com`. **One redirect is followed, and only to `release-assets.githubusercontent.com`.**

- [ ] **Step 1: Write the failing tests:** `install_from_github_url_shows_repo_sha256_and_wants_before_enabling` (against a stand-in; a redirect to another host, a second one, `http`, a private address and one that is too big are refused); `shared_addon_runs_look_through_and_arrives_as_outside_code`; `org_addon_is_offered_to_members_and_each_member_can_turn_it_off`, and off stays off.
- [ ] **Step 2: Run, implement, run.** **Commit:** `git commit -m "core, server, web: take add-ons from GitHub and share them with people"`

*You can try:* paste the address of a release, and send an add-on to a second copy.

### Task 9: The list's repository, its check, its website
**Files:** Create, in `addons-list-template/`: `README.md`, `list.json`, `blocklist.json`, `.github/workflows/{check-addon,let-in,build-site}.yml`, `scripts/{check_pr,let_in,build_index,build_site}.mjs` (the Node of `web/.node-version`, no packages), `scripts/list.test.mjs`. **Needs:** Task 7.

`README.md` names what the owner sets once: Actions may write; approval only for "First-time contributors who are new to GitHub"; Pages from Actions; each action by its full commit.

**Interfaces. Produces:** `ListMeta`, `ListEntry`, `ListIndex`, `Blocklist`; `dist/index.html` and `dist/<maker>/<slug>/index.html`, plain pages without scripts or fonts from elsewhere, with rights in words, both marks, stars, downloads, the maker's page for questions, and "Open in Nonlinear".

- [ ] **Step 1: Write the failing tests** (`node --test`): `open_to_all_false_rejects_non_owner_pull_requests`; `pr_cannot_edit_another_makers_entry_or_set_owner_reviewed`; `pr_that_changes_a_workflow_is_never_let_in`; `a_pass_of_the_first_half_lets_nothing_in_by_itself` (it says yes, and the files have each fault in turn); `a_maker_takes_an_entry_back_without_a_release`; `nobody_else_takes_an_entry_back` (another maker, somebody who has the maker's old name now, a removal with a change beside it); `sha256_mismatch_or_wants_mismatch_fails_check`; `secret_or_fence_violation_fails_check`; `full_access_submission_never_auto_merges`; `a_commit_added_after_the_check_is_never_merged`; `build_index_and_site_include_stars_downloads_and_open_links`, from saved answers of GitHub.
- [ ] **Step 2: Run, implement, run.** **Commit:** `git commit -m "addons: add the list, its automatic check and its website"`

*You can try:* run the check on three made-up proposals, and open the website in a browser.

### Task 10: Browse, update, turn off, share with everybody
**Files:** Create: `addons/lists.rs`, `NNNN_addon_lists.sql`, `crates/server/src/addons/publish.rs`, `crates/server/src/walks/addons.rs`, both walks, `{Browse,BrowseOne,Share}.tsx`. Modify: `market.rs`, `jobs.rs`, stage 3's `Gh`, `from_browser.rs`, `crates/wire/src/settings.rs`, `docs/addresses.txt`, `AGENTS.md`. Test: `crates/server/tests/{addon_market,addon_publish,addon_walks}.rs`, `web/tests/addon-browse.spec.ts`. **Needs:** Tasks 4 to 9; 2's Task 10b; 3's Task 3; 9e's Task 11.

**Interfaces. Produces:** table `addon_lists(id, name, url, enabled, last_checked_at, etag, is_builtin, trashed_at)` (ours gets its address once the owner has made that repository); `WindowOp::{AddonLists, AddAddonList { url }, RemoveAddonList { id }, BrowseAddons { refresh: bool }, CheckAddonUpdates, ApplyAddonUpdate { id }, ShareAddonPreview { id }, ShareAddonPublish { id, repo, list_id }, WithdrawAddon { id, list_id }}`; `enum PublishStep { Release, Fork, Sync, Branch, PutFile, DeleteFile, PullRequest }`; settings `addons.updates`, `addons.list_check`, `addons.lists`.

- [ ] **Step 1: Write the failing tests:** `browse_fetches_on_open_and_daily_only_if_turned_on`, marks what is new, and puts nothing in; `update_follows_owner_setting_and_holds_when_wants_grew`; `blocklist_turns_off_matching_addon_by_id_or_sha256`, and only the pane turns it on again; `other_lists_can_be_added_and_builtin_list_can_be_removed`; `open_in_nonlinear_deep_link_opens_browse_one_and_never_auto_installs` (an unknown list, a wrong link, a hundred links); `share_with_everybody_scans_secrets_shows_public_files_and_uses_stand_in_gh`, with exactly the commands above, stopped after each and begun again, a second version, one after a closed proposal, and "Take it out again"; the four screens in all `looks`.
- [ ] **Step 2: Run, implement as drawn, run,** with `scripts/check-addresses.sh`. **Commit:** `git commit -m "core, server, app, web: browse, update and share add-ons through a public list"`

*You can try:* a list from a folder on this Mac: browse, put in, update, turn off, and a dry run of sharing.

### Task 11: The attack, and the proof
**Files:** Create: `crates/server/tests/addon_attack.rs`, `web/tests/addon-attack.spec.ts`, `docs/notes/stage-14-results.md`. Modify: `docs/security/addons.md`. **Needs:** all of it. **Before the owner's yes at its end no add-on with code can be put in that somebody else made, and `open_to_all` stays `false`.** Packs can.

- [ ] **Step 1: Write the 11 tests of the table "The attacks first",** with add-ons made to do harm and a server that counts. They try at least: `window.top.givenKey`, `parent.document`, `opener`, `webkit.messageHandlers.ipc`, the main port; `fetch`, pictures, `preconnect`, `dns-prefetch`, `WebSocket`, `RTCPeerConnection`, `window.open`, `target="_top"`, a form; another add-on's number in a message, `../`, storage, `BroadcastChannel`, cookies; a false password box, `alert`, `prompt`; orders in comments, badges, slash replies, tools; one host, folder or `full_access` more; one changed bit; a new name with an old fingerprint; `~/.ssh`, a link that leads out, `.env` in a ticked folder, 169.254.169.254, a name with two addresses; an endless loop, 2 GB, 10,000 messages a second, a guard that hangs, while `non claim` stays under 20 ms.
- [ ] **Step 2: Two fresh agents attack it,** one that built nothing here, then one of another model family, on a test copy. What they find gets a failing test, a repair, and the attack again.
- [ ] **Step 3: Prove the five points of "It works when",** and write down numbers and findings.
- [ ] **Step 4 (owner):** Read the results. May add-ons with code by others be put in (`others_code` becomes `true`)? Does the list open? **Commit:** `git commit -m "docs, tests: attack add-ons and write down the proof"`

## What changes in other papers

| Paper | What |
|---|---|
| [One page, several plans](2026-12-28-one-page-several-plans.md) | "Add-ons" in 1 (This Mac), the group in 11 and the marks in 14 stand there already. The lines in 12 and the panels between rows 10 and 11 of 6.1 come after decision 1 |
| [9e](2026-12-26-stage-9e-connections.md) | `projects` in `Reach`, the kind `add-on`, `nonlinear://addon`. The list `V1_EVENTS` stands there already |
| [9f](2026-12-26-stage-9f-people-and-security.md) | `Thing::AddOn`, and "Offer an add-on to everybody" in the table of roles |
| [13](2026-12-27-stage-13-for-everybody.md) | `AddonList` and `AddonShare` in the list of `Connection`; `addon-worker` is signed, too |
| `AGENTS.md` | With Tasks 3 and 10 |

## What this plan leaves for later

- Workers and pages of add-ons on the phone. Add-ons that change the rules of the core: claims, trash, backups, history. Makers whose repository belongs to an organization: the check goes by the person who proposes.
- Not planned at all: add-ons that cost money.
