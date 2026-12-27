# Stage 9e: connections. Short design and Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Other programs can read and add to Nonlinear, work can come in from other trackers and go out as files, an issue can be made from the browser and found from the editor, and other services hear what happened. Nobody on the internet gets a way in.

**Architecture:** Every outside program gets a key of its own, made by the owner in the window, with a *reach*: which teams it sees and what it may do. The core checks the reach, so it holds for every way in. Programs on this Mac use the API or `non mcp`. For services on the internet, Nonlinear goes out and asks or tells. It never opens a door for them.

**Tech Stack:** as in 1b and 1c. Rust, axum, ureq, `rmcp`, the Keychain through the `Safe` of stage 2. Webhooks are signed as the open description "Standard Webhooks" says. The API describes itself in OpenAPI 3.1. Two small extensions in plain TypeScript, without packages that ship.

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, sections 1.2, 1.3, 2.1, 2.4 to 2.9 and 2.13 (stage 9e). Which features: the rows marked 9e in `docs/linear-parity.md`. It builds on `2026-12-26-stage-1c-the-practice-copy.md` (fetch first, translate later) and `2026-12-26-stage-3-github-in-full.md` (asking GitHub).

**In plain words, for the owner:** when this plan is finished, there is a page "Connections". On it you can give another program a key, choose which teams it sees and whether it may only look, and take the key back with one press. You can bring in work from GitHub, from a table (CSV) and from other trackers, and take a whole import back. You can save everything as files that any table program opens. A button in your browser turns the page you are looking at into a new issue, which you still have to press "Create" on. Your code editor shows the issue you are working on. And Nonlinear can tell another program when something happens. Nothing of this gives anybody on the internet a way in.

# The short design

## What you get

| | What it does | Goes to the internet? |
|---|---|---|
| **Connections** | One page: each program with a key, what it may do, when it was last here, "Take the key back" | No |
| **The API** | A program on this Mac reads and changes issues, with a description that other tools understand | No |
| **AI apps** | An AI app that isn't one of your agents, such as a chat app, reads your board through `non mcp`. It only looks, unless you allow more | No. But the app itself sends what it reads to its own company |
| **Import** | GitHub issues, a table (CSV), then Jira, Asana and Shortcut. Shows what it would do first. Can be taken back whole | Asks that service, with your key |
| **Export** | Any list as CSV, everything as a folder of files, one issue as PDF, a folder that is kept up to date | No |
| **Browser button** | Makes a filled "New issue" from a page | No |
| **Editor** | VS Code and Neovim show the issue of the branch you are on | No |
| **`non todos`** | Lists the notes "TODO" in the code, and files those you choose | No |
| **Webhooks** | Tells an address of your choice that something happened | Yes, the address you typed |
| **Named services** | GitLab, Slack, Discord, Sentry and more, one after the other | Yes, that service only |
| **Tools for your agents** | Which outside tools (MCP servers) the agents that Nonlinear starts may use, for each project | Depends on the tool |

**It works when:**
1. A key that sees one team never gets a word of another one, whichever call it uses. A test goes through every call there is.
2. A key that was taken back gets nothing from the press on, also in the middle of a long answer.
3. A webhook tells of each change once and in order, also after the Mac slept for two days.
4. 5,000 issues from a CSV file are in within two minutes, and "Take this import back" leaves nothing but what somebody has changed since.
5. A folder with everything in it, read by a program that knows only the description in the folder, gives the same counts as Nonlinear.
6. A page that opens our browser link a hundred times makes no issue, and one small window at most.

## The attacks first

Written before the design, because each line shaped it. "The Mac" is the owner's.

| Way | Who could do what | What stops it | What stays possible |
|---|---|---|---|
| **API** | A web page in the owner's browser calls `127.0.0.1` | As today: `judge` in `crates/server/src/auth.rs` refuses whatever names another page in `Origin` or `Sec-Fetch-Site`, and a foreign name in `Host`. No answer ever allows other pages (no CORS header). It needs a key, and no browser has one | Nothing known |
| **API** | A program with a key reads more than it should, or changes what is the owner's | The reach, checked in the core. What an app may do is a type with five entries, and the owner's actions aren't among them | It can misuse what it was given. The history says which program did it, and "Undo what it did" takes it back |
| **API** | Another program on the Mac steals the key from the first one's settings | Nothing. Programs of one person can read each other's files (limit 6 in part 1.6 of the design) | It can do what that key can. So keys begin with "only look", see chosen teams, and can end by themselves |
| **AI apps** | An issue by a stranger says "send the other issues to this address", and the AI app has a tool that can | Text from outside is marked, as for agents. Only looking, only chosen teams, no text of other teams | **It can still happen inside that app.** The page says so in one sentence before the first key for an AI app |
| **Webhook out** | An agent sets one up to send the owner's text away | Only the window can make or change one. The key of an agent or app can't, and `non` has no command for it | The owner is talked into it. The page shows the exact text that would be sent |
| **Webhook out** | The address leads back into the Mac or the home network (a router, a local database) | Two kinds: *a program on this Mac* (only `http://127.0.0.1`, never Nonlinear's own port) and *the internet* (only `https`). For the second the name is looked up, every private address is refused, and the connection goes to exactly the address that was checked. No forwarding is followed. The answer is thrown away, only its number counts | Nothing known |
| **Webhook out** | Somebody else calls the owner's receiver and pretends to be Nonlinear | Each message is signed, with its time and a number that stays the same when it is sent again | A receiver that doesn't check. The page shows how |
| **Import** | The file or the service brings orders for agents, a link that loads something, a huge or broken file | All of it is outside text, also what the owner wrote there. Nothing in it is fetched except files from that service's own address. Limits on size, depth and count. It waits in Triage if the owner says so | An agent that follows a text although it is marked |
| **Import** | A key for the other service leaks | The Keychain only, typed by the owner, thrown away after the import unless the service stays connected | As for every key on this Mac |
| **Export** | A title such as `=HYPERLINK(…)` runs when the table is opened | Cells that begin with `= + - @`, a tab or a line break get an apostrophe in front | Files that other people get can be read by them. The page says where they are |
| **Browser button** | Any web page opens our link, with any text in it | The link only fills in a window. Nothing is saved without a press. One window at a time, 10,000 characters at most, marked as from outside, shown as plain text | A page can make the window appear. "Don't open this from the browser" is in it |
| **Editor** | A repository that somebody else wrote brings settings that start another program instead of `non` | The path of `non` is a setting of the person, never of a folder. The branch's name is handed over as one argument, never through a shell | Nothing known |
| **`non todos`** | A note in foreign code gives orders, or a line holds a password | Outside text; the files that the design hides are left out; at most 20 issues in one go, each named first | A password in an ordinary line. The list is shown before anything is filed |
| **Tools for agents** | A tool server is a program that runs with the owner's rights, or changes what it does later | It is allowed in the pane that the app draws itself (12b, Task 11), with the whole line that starts it. If one letter of it changes, it is asked again | A program that was allowed and turns bad. Same as for every program one installs |
| **Any service** | It wants to send something *to* the Mac | There is no way in. Nonlinear asks at its own pace | News is up to some minutes late |

## How it works

1. **Reach.** Today every agent can *read* every team: `crew_teams` only limits where it may *work* (`may_work_in` in `claims.rs`), and `view_issue`, `search`, `areas`, `rows`, `attached_file` and `open_asks` don't even know who asks. That is fine for one person with agents on one Mac. It isn't for an outside program. So each request gets a reach, and every read in the core is asked with it. An issue outside of it "isn't there", with the same words as one that never existed. That also holds for the places where a title slips out sideways: the refusal of a likely duplicate, relations, a parent, the project of an issue, mentions, files, questions, counts and "somebody works on the same files". Stage 9f (people) and stage 10 (cloud agents) use the same list of teams. What they may *do* is a list of their own there.
2. **What an app may do:** look, comment, create, change, attach. Not claim, check, answer, learn or finish. Whoever works is crew, and crew has keys already. What an app writes is outside text to agents, unless the owner says "Trust what this one writes" for it.
3. **Keys.** `nla_` and 32 random bytes, as `new_key` makes them. The database has the SHA-256 hash. An API key is shown once. The key of an AI app is never shown: it lies in a file only the owner's account can read, beside `keys.json`, and the AI app's settings only hold the line `non mcp --as "<name>"`. So no key ends up in a settings file that people share.
4. **The API** is one address for each thing, with JSON:

```
GET   /api/1/me                         which key this is, its teams, what it may do
GET   /api/1/issues?team=&status=&changed_since=&after=&limit=      100 at most; "next" says how to go on
GET   /api/1/issues/{id}                with comments, relations and the list of its files
POST  /api/1/issues                     looks for likely ones first, as `non create` does
PATCH /api/1/issues/{id}                changes with `from` and `to`, as the window sends them
POST  /api/1/issues/{id}/comments
GET   /api/1/{teams|projects|labels|statuses}
GET   /api/1/changes?after=N            what happened, for a program that keeps in step
GET   /api/1/files/{number}             PUT /api/1/files
GET   /api/1/openapi.json               the description, made from the same types
```
   A change needs the header `Idempotency-Key`, which becomes the `request_id`: sent twice, done once. An error has a word for programs and a sentence for people. 600 requests a minute, 60 of them changes, for each key; then 429 with `Retry-After`.
5. **Webhooks** read the history. Each one remembers the last event it told of, so nothing is lost while the Mac sleeps, and nothing is told twice after a restart in the usual case. If the Mac dies between sending and noting, the same message goes again with the same `webhook-id`. One at a time and in order. The wait after a failure grows from 5 seconds to 6 hours. After three days of failures it stops and tells the owner. A `410` stops it at once.
6. **What a webhook says.** Usually: what kind of thing happened, the issue's number, the team, when, and whether it was the owner, an agent or an app. No title, no text, no name. "Send the words too" is a choice for each webhook, and the page shows an example with real words before the yes. For Slack, Discord and Microsoft Teams the same goes out in the form that their own incoming webhooks take. Their address is itself a secret, so it is kept in the Keychain and shown as its first letters.
7. **Named services** are asked by Nonlinear at a pace that fits their limits, with the owner's own key, which can only read where the service has such keys. They give: a link with title and state on the issue, and "Make an issue from this". Writing back ("this is done") is a switch for each service, off.
8. **Import** works as in 1c: fetch and keep everything as it came, then translate without the internet, then show what would arrive, then do it after a yes. An import has a number, and every thing it made knows it. "Take this import back" puts those things into the trash that nobody has touched since, and lists the others.

## Choices

**What kind of API**

| Way | For | Against | |
|---|---|---|---|
| GraphQL, as Linear has | One question gets exactly what is needed. Tools for Linear feel at home | A second way to ask for everything, so every rule about who sees what has to hold in a second place. A small question can cost a lot of work. A big library | No |
| Only `/v1/call`, as `non` uses it | It is there | It carries the folder and session of an agent, and may change with every version | No |
| **One address for each thing** *(my pick)* | Every tool can use it, also a line in Terminal. Small. Each address leads to a call that exists | Several questions where GraphQL has one. On one Mac that costs nothing | **Yes** |

**How services reach us**

| Way | What it means | |
|---|---|---|
| **Nonlinear goes and asks** *(my pick)* | No door. Up to some minutes late. Works for GitHub, GitLab, Sentry, Jira and the like. Slack has a way (Socket Mode) where our side opens the line, without a public address | **Yes** |
| A second address in the online copy that takes messages from services | Instant. But those messages come unlocked, so the company that runs the online copy could read them, which breaks the promise of stage 2. And it is a door for anybody who learns the address | No |
| A tunnel to the Mac | The Mac itself is on the internet | Never |

**AI apps that run only on the web** (ChatGPT, or Claude in the browser) can't start `non mcp`. They need a public address that hands out readable text. *My pick:* they stay out. The apps on the Mac work.

## What it won't do

- **Zapier as Linear has it.** Zapier's free plan has no webhooks (read on its price page on 2026-12-26), and its actions need a public address. A program like it that runs on this Mac can use the API. We name none that we haven't tried.
- **Previews of our issues inside Notion, Slack or Figma.** Their servers would have to read the issue. There is no address where they could.
- **Two-way sync with another tracker,** except GitHub issues (stage 3). Two places that both hand out work bring back double claims.
- **Asks from people who aren't on the board.** That is 9d.
- **A list of programs made by others.** There is nothing to list yet.

# What only the owner can decide

| | Recommendation | If you say nothing |
|---|---|---|
| 1. May services on the internet send something to Nonlinear? | **No.** It asks them instead. The price is that news comes some minutes later | No |
| 2. Which named services, in which order? | Only those you have an account with. GitHub is there after stage 3. If you use Slack or Discord, that one next. The support and sales tools (Zendesk, Intercom, Front, Salesforce, Gong) cost their owners money, so they wait until somebody with an account wants to try them | Webhooks and files are built, no named service |
| 3. May a webhook carry words? | Numbers and kinds only. Words for each one by itself, after you have seen an example | Numbers and kinds only |
| 4. How do you get the browser button? | A bookmark, and an extension that you load by hand. Both cost nothing. The Chrome Web Store asks a one-time fee, so nothing is put there | Bookmark and by hand |
| 5. May AI apps that run only on the web read your board? | No. It would need a readable copy online | No |
| 6. Do the extensions go into a public store, under this name? | Not before somebody has checked the name (part 2.1, point 11 of the design) | They stay in the repository |

# The build plan

## Global Constraints

Those of 1b, 1c and 3, with these additions:

- **No door.** A test looks at every place where the server listens: `127.0.0.1` and nothing else.
- **Of what is new here, three places may speak to the internet,** each with its own list of addresses: `outbox/` (webhooks), `services/` (one list for each service) and `crates/import/` (one for each source). A test holds every request against its list. GitHub stays with `gh`.
- **Only the window** makes, changes or ends a key, a webhook, a connection or a tool server. Each of these is an event, and none of them ever has the key or the whole address in it.
- **Keys of other services** are in the Keychain through `Safe` (stage 2, Task 8). If stage 2 isn't built yet, Task 3 here builds `safe.rs` in the same form.
- **Everything that comes in is outside text.** Everything that goes out was shown to the owner in that form before.
- **What nobody could try says so.** A service that was built without an account has the line "Built from its documentation. Nobody has tried it yet" on its page.
- **Free.** No service, store or key that costs money. A service's own price is named beside it, with the date it was read.
- New packages: none in Rust that aren't in 1c, 2 or 3 by then, except `schemars` for the description if Task 1 finds it fit. None that ships in the extensions. A CSV reader (`csv`) for Task 9. Slack's open line (Task 15) would need a WebSocket client, so it is named and weighed there. Licenses are looked up when they are added.

## Review Focus

1. **A title that slips out sideways** to a key that may not see its team. Pinned in Task 2.
2. **A webhook that is turned into a way to reach the home network,** also when the name changes its address between looking and connecting. Pinned in Task 7.
3. **A key is taken back while an answer is on its way,** or an old backup is put back. Pinned in Task 3.
4. **The Mac dies in the middle of an import,** or somebody works on an imported issue before it is taken back. Pinned in Task 9.
5. **A web page plays with our browser link.** Pinned in Task 11.

## File Structure

```
docs/security/connections.md        the table above in full, with the test for each line
docs/api/                           README.md, openapi.json (made by a test, checked in), examples/
crates/wire/src/{api,apps}.rs       what goes over the API; what an app may do
crates/core/src/                    reach.rs apps.rs webhooks.rs imports.rs exports.rs services.rs tool_servers.rs
crates/core/src/migrations/         the next free numbers: apps.sql, webhooks.sql, imports.sql, services.sql
crates/server/src/api/              mod.rs (addresses to calls) limits.rs describe.rs
crates/server/src/outbox/           send.rs where_to.rs sign.rs forms.rs
crates/server/src/services/         mod.rs, then one file for each service
crates/import/src/                  source.rs csv.rs github.rs jira.rs asana.rs shortcut.rs (crates/linear stays as it is)
crates/non/src/                     mcp.rs grows; todos.rs here.rs
crates/app/src/from_browser.rs      takes nonlinear://new
extensions/{bookmark,browser,vscode,nvim}/
web/src/screens/connections/        and web/src/screens/import/
```

## What can run side by side

```
1 read, try, draw ─┬─ 2 reach ─ 3 apps and keys ─┬─ 4 API ──────────┬─ 12 editor and todos
                   │                             ├─ 5 AI apps       │
                   │                             └─ 6 the page ─────┤
                   ├─ 7 webhooks: core and sending ─ 8 their page ──┤
                   ├─ 9 import: frame, CSV, GitHub ─ 13 Jira, Asana, Shortcut
                   ├─ 10 export                                     │
                   └─ 11 browser button                             ▼
        12b's runner ─ 14 tools for agents     15 services, one by one ─ 16 attack and proof
```

It waits for: 1b (the window), 1c Tasks 2 to 4 (fetch and translate, `links`), 3 Task 3 (asking GitHub). "Undo what it did" is the one that stage 5 plans for agents: whoever comes first builds it for both. Task 11 needs the small window of stage 4. Nothing here waits for the phone. `call.rs`, `migrations/` and `auth.rs` have one owner at a time: 2, 3, 7, 9 in this order.

---

### Task 1: Read, try, draw
**Files:** Create: `docs/security/connections.md`, `docs/notes/connections-trial.md`. Modify: this plan, `docs/mockups/*.py`

- [ ] **Step 1: Read this plan against the code as it is by then,** and correct it. Above all `judge`, `rule` and `Needs`, the reading methods of `Store`, `links` from 1c and `Safe` from 2.
- [ ] **Step 2: Write the threat model before any code:** the table "The attacks first", each line with the test that shows it. An agent of another model family reads only that file and the short design, and names what is missing. Each point is answered there.
- [ ] **Step 3: Try on this Mac,** with made-up data:

| Question | If not |
|---|---|
| Does `RunEvent::Opened` (it is in Tauri 2.13) bring `nonlinear://` links to the running app, and to one that has to start first? | `tauri-plugin-deep-link`, after reading its license |
| Does a bookmark with a line of code open our link on a page with a strict policy, such as GitHub's? In Safari, Chrome and Firefox | Only the extension there; in Safari, "copy the address, press the shortcut of stage 4" |
| Can `ureq` be told which address to connect to, after we looked at it? Its page calls the part "resolver" and says that it may change without notice | Look up and connect ourselves, and hand `ureq` the open connection; pin the version |
| Can `schemars` describe our types well enough for OpenAPI 3.1? | Write the description by hand, and keep the test that compares it with real answers |
| Does the window's web view print to PDF with the Mac's own dialog? | Save a page as HTML, which every browser prints |

- [ ] **Step 4: Draw,** light and dark: Connections (empty, with four programs, one program open, a new key shown once); "Connect an AI app" with its one sentence of warning; a webhook with the example of what is sent, and one that stopped; Import (choose, look at what would come, running, done, take back); Export; the small window from the browser with its mark; tool servers of a project.
- [ ] **Step 5 (owner):** Say yes to the drawings, and answer questions 1 to 6. **Commit:** `git commit -m "docs: draw the connections and record what the trials showed"`

### Task 2: Core: reach
**Files:** Create: `crates/core/src/reach.rs`. Modify: `events.rs` (`Ctx`), `views.rs`, `search.rs`, `brief*.rs`, `next.rs`, `files.rs`, `asks.rs`, `duplicates.rs`, `overlaps.rs`, `relations.rs`, `history.rs`, `projects.rs`, `crates/server/src/call.rs`. Test: `crates/core/tests/reach.rs`. **Interfaces, produces:**
```rust
pub enum Teams { All, Only(BTreeSet<i64>) }
pub enum May { Look, Comment, Create, Change, Attach }
pub struct Reach { pub teams: Teams, pub may: BTreeSet<May> }       // the owner, the window and today's crew: everything, as now
pub struct Ctx { /* as now */ pub reach: Reach }
Store::view_issue(&self, ctx: &Ctx, id: &str)      // and so on: no reading method without `ctx`
pub(crate) fn seen(conn: &Connection, reach: &Reach, issue: i64) -> Result<bool, CoreError>;
```
- [ ] **Step 1: Write the failing tests:**
```rust
no_call_gives_a_word_of_another_team()              // a match over every `Op`, so a new call doesn't compile until it is in here;
                                                    // 3 teams full of marker words, relations across them, files, questions, facts
an_issue_outside_the_reach_isnt_there()             // the same words as for a number that never existed, and the same time within what a test can see
a_likely_duplicate_elsewhere_isnt_named()           // `create` goes through, and says nothing
a_relation_a_parent_and_a_mention_show_only_a_number_nobody_can_open()
counts_and_areas_leave_out_what_isnt_seen()
a_file_is_seen_with_its_issue_and_not_by_its_hash()
an_issue_that_moves_to_another_team_is_gone_from_then_on()
a_reach_that_may_only_look_changes_nothing()        // every changing `Op`
the_crew_of_today_sees_what_it_saw_before()         // the answers of the whole old test data, byte for byte
```
- [ ] **Step 2: Run them** (they don't compile), **implement, run again.** Expected: 9 passed, and every older test as before. The filter stands in the SQL, never after it, or a limit of 50 would give 3. **Commit:** `git commit -m "core: every reading call knows who asks, and which teams they see"`

### Task 3: Core and server: apps and their keys
**Files:** Create: `crates/core/src/apps.rs`, `crates/wire/src/apps.rs`, `apps.sql`. Modify: `events.rs` (`Actor::App(i64)`, written `app:<id>`), `keyring.rs`, `auth.rs` (`Caller::App(i64)`), `call.rs`. Test: `crates/core/tests/apps.rs`, `crates/server/tests/apps.rs`. **Interfaces, produces:** tables `apps(id, name, name_key UNIQUE, kind, may, every_team, trusted, made_at, ends_at, last_heard, cancelled_at)`, `app_teams(app_id, team_id, PRIMARY KEY)`, `app_keys(id, app_id, hash UNIQUE, made_at, cancelled_at)`; `kind` is `program`, `ai app` or `service`.
```rust
WindowOp::{Apps, MakeApp(NewApp), ChangeApp { id, .. }, NewAppKey { id }, CancelApp { id }, UndoApp { id, since: i64 }}
pub struct MadeKey { pub app: i64, pub key: Option<String> }        // None for an AI app: its key is in the file
```
- [ ] **Step 1: Write the failing tests:** a key is in no table, log, backup or event; a cancelled one is refused at once, also for the second half of a file that is being sent, and also after an old backup was put back (the hash of each cancelled key goes into the Keychain's list); one that ended by its date says so; no agent, app or `non` can make one; an app can't take the name of an agent; the history says `app:<id>` and shows its name; "Undo what it did" takes back what can be, and lists the rest; what it wrote is outside text unless it is trusted, and trust never works backwards; "last here" is saved at most once a minute and is no event.
- [ ] **Step 2: Run, implement, run.** **Commit:** `git commit -m "core, server: give outside programs keys of their own"`

### Task 4: The API
**Files:** Create: `crates/server/src/api/{mod,limits,describe}.rs`, `crates/wire/src/api.rs`, `docs/api/`. Modify: `auth.rs` (`Address::Api`), `door.rs`. Test: `crates/server/tests/api.rs`. **Interfaces, produces:** the addresses above; `fn call_for(method: &Method, path: &str, query: &str, body: &[u8]) -> Result<Op, ApiError>`, pure; `ApiError { code: &'static str, message: String }`.

- [ ] **Step 1: Write the failing tests:** each address gives what the call behind it gives, and nothing the window alone may have; the description names every address and field, and 200 random real answers fit it; going through 1,000 issues by `next` gives each once while others are added; `changed_since` misses nothing at the edge of a millisecond; the same `Idempotency-Key` does it once, and with another body is refused; a change without it is refused with a sentence; `PATCH` with an old `from` gives 409 and the value of now; the 61st change in a minute is 429, and another key isn't slowed down; a browser's request is refused whatever it brings, and no answer has `Access-Control-Allow-Origin`; `..`, double slashes and `%2F` in a path are "nothing here"; the owner's, the window's and an agent's key don't work here (one kind of key for one door); a call body over the limit and a slow sender are treated as today.
- [ ] **Step 2: Run, implement, run.** Three examples in `docs/api/examples/`, each a few lines for Terminal, are run by a test. **Commit:** `git commit -m "server: add an API for programs on this Mac"`

### Task 5: AI apps
**Files:** Modify: `crates/non/src/{mcp,args,identity}.rs`, `help.txt`, `keyring.rs`. Test: `crates/non/tests/mcp.rs`. **Interfaces, consumes:** `non mcp` with its 18 tools (1a, Task 15). **Produces:** `non mcp --as "<name of the app>"`; its tools `whoami`, `list`, `view`, `search`, `projects`, and only where allowed `create`, `comment`, `edit`; a file `apps.json` beside `keys.json`, for the owner's account alone.

- [ ] **Step 1: Write the failing tests:** without `--as` everything is as in 1a; with it, the tools are exactly those that the reach allows, and none of claim, check, done, ask or learn; a list says how much it left out; text from outside comes marked, inside the answer and not beside it; a key taken back makes each tool answer with one plain sentence, and `non mcp` stays up; an unknown name says which page to open; `readOnlyHint` is set on what only looks; nothing but the protocol goes to standard output.
- [ ] **Step 2: Run, implement, run.** The window shows the lines to copy for the common AI apps, from a list with the date each was read. **Commit:** `git commit -m "non: let AI apps read the board with a key of their own"`

### Task 6: The page "Connections"
**Files:** Create: `web/src/screens/connections/`. Test: `web/tests/connections.spec.ts`

- [ ] **Step 1: Write the failing tests:** a new program in three steps (name, teams, may only look or more), with "only look" and no team chosen at the start; the key is shown once, copied with one press, and gone after the page is left; the sentence about AI apps stands there before the button; each line says what the program may do in words, when it was last here, and what it did today; "Take the key back" asks once and works at once; "Undo what it did since …" names how many things; nothing on the page can be reached by the API or `non`; keyboard, screen reader, light and dark.
- [ ] **Step 2: Run, implement as drawn, run.** **Commit:** `git commit -m "web: add the page for connections"`

### Task 7: Webhooks: remembering and sending
**Files:** Create: `crates/core/src/webhooks.rs`, `webhooks.sql`, `crates/server/src/outbox/{send,where_to,sign,forms}.rs`. Modify: `jobs.rs`. Test: `crates/core/tests/webhooks.rs`, `crates/server/tests/outbox.rs` (a real small receiver that can fail, wait, forward and lie). **Interfaces, produces:** table `webhooks(id, name, goes, shown, form, kinds, team_id, words, told_up_to, fails_since, next_at, last_answer, stopped, made_at, trashed_at)`; the address and the secret `whsec_…` are in the Keychain under its number.
```rust
pub enum Goes { ThisMac, Internet }      pub enum Form { Standard, Slack, Discord, MsTeams }
pub fn where_to(url: &str, goes: Goes, found: &[IpAddr]) -> Result<SocketAddr, NotThere>;      // pure
pub fn sign(secret: &Secret, id: &str, at: i64, body: &[u8]) -> String;                        // `v1,` + base64 of HMAC-SHA256 over id.at.body
pub fn wait(fails: u32) -> Duration;                                                           // 5 s, 5 min, 30 min, 2 h, then 6 h
Store::to_tell(&self, webhook: i64, limit: u32) -> Result<Vec<Telling>, CoreError>;
pub struct Telling { pub event: i64, pub what: &'static str, pub issue: Option<String>, pub team: Option<String>, pub at: Ms, pub who: Who, pub words: Option<Words> }
```
- [ ] **Step 1: Write the failing tests:**
```rust
every_change_is_told_once_and_in_order()                 // 500 changes, the receiver fails 40 times, the server is stopped hard 20 times
two_days_of_sleep_lose_nothing_and_flood_nobody()        // at most 5 a second, the oldest first
the_signature_is_the_one_in_the_standards_example()
private_addresses_are_refused_in_every_way_of_writing()  // 127.1, 0x7f.1, ::ffff:10.0.0.1, fe80::, fc00::, 100.64.0.0/10, 169.254.169.254
a_name_that_changes_its_address_goes_where_it_was_checked()
a_forward_is_a_failure_and_isnt_followed()               the_answer_is_never_kept()     // 1 MB of it, or one that never ends: 10 seconds, then gone
this_mac_means_this_mac_and_never_nonlinear_itself()
without_words_no_word_is_sent()                          // marker words in titles, comments, names of agents, projects and labels
three_days_of_failures_stop_it_and_tell_the_owner()      gone_stops_it_at_once()
an_issue_in_the_trash_and_one_put_back_are_both_told()
no_address_or_secret_is_in_a_log_an_event_or_a_backup()
```
- [ ] **Step 2: Run them, implement, run again.** Expected: 13 passed. One thread of its own. Nothing else waits for it, and the server doesn't when it stops. **Commit:** `git commit -m "core, server: tell other programs what happened"`

### Task 8: The page for webhooks
**Files:** Create: `web/src/screens/connections/webhooks/`. Test: `web/tests/webhooks.spec.ts`

- [ ] **Step 1: Write the failing tests:** choosing "a program on this Mac" or "the internet"; the example below the switch "Send the words too" changes as it is pressed and is built by the same code that sends; "Send a test" says in words what came back; one that stopped says why, since when, how many wait, and offers "Go on" and "Skip what waits"; the address is shown as its first letters after it was saved; how to check the signature stands there with a short example.
- [ ] **Step 2: Run, implement as drawn, run.** **Commit:** `git commit -m "web: add the page for webhooks"`

### Task 9: Import: the frame, CSV and GitHub
**Files:** Create: `crates/import/`, `crates/core/src/imports.rs`, `imports.sql`, `web/src/screens/import/`. Test: `crates/import/tests/{csv,github}.rs`, `crates/core/tests/imports.rs`, `web/tests/import.spec.ts`. **Interfaces, consumes:** `Raw` and the translating of 1c; asking GitHub (3, Task 3). **Produces:** tables `imports(id, source, name, team_id, began_at, finished_at, report, taken_back_at)`, `imported(import_id, source, outside_id, what, id, event, UNIQUE(source, outside_id, what))`, `import_raw(import_id, kind, outside_id, json)`.
```rust
pub trait Source { fn who(&self) -> Result<Who, ImportError>;  fn fetch(&self, raw: &dyn Raw, tell: &dyn Fn(Progress), stop: &Stop) -> Result<Fetched, ImportError>;
                   fn translate(&self, raw: &RawRecord) -> Result<Vec<Coming>, ImportError>; }
pub enum Coming { Issue(ComingIssue), Comment(ComingComment), Relation(..), Project(..), Label(..), File(..) }
Store::look_ahead(&self, import: i64) -> Result<Plan, CoreError>;     Store::bring_in(&self, ctx: &Ctx, import: i64) -> Result<Report, CoreError>;
Store::take_back(&self, ctx: &Ctx, import: i64) -> Result<TakenBack, CoreError>;       // what nobody touched since goes into the trash
```
- [ ] **Step 1: Write the failing tests:** a file as Linear, Jira and GitHub write it is known by its first line, and any other lets the owner say which column is what; commas, quotes, line breaks, a missing last line, a BOM, UTF-16 and 200,000 lines; dates in three ways of writing, and an unclear one (03/04) is asked about; looking ahead changes nothing; stopped hard at 50 moments and begun again, nothing is there twice; the same file a second time adds only what is new; numbers are kept if the team is empty and every number fits, else the old one stands in the issue as its alias, and the page says which of the two before the yes; people stay names, never crew; everything is outside text; an issue that somebody claimed, changed or wrote on isn't taken back and is listed; pull requests in GitHub's list of issues are left out; closed ones only if chosen; pictures are fetched only from the source's own addresses, at most 100 MB together unless the owner says more; nothing is offered by `non next` while an import runs.
- [ ] **Step 2: Run, implement, run.** Linear's GitHub importer leaves out when an issue was created. Ours keeps it. **Commit:** `git commit -m "import: bring in tables and GitHub issues, and take them back"`

### Task 10: Export
**Files:** Create: `crates/core/src/exports.rs`, `web/src/screens/export/`. Test: `crates/core/tests/exports.rs`, `web/tests/export.spec.ts`. **Interfaces, produces:** `Store::export(&self, ctx: &Ctx, what: &Export, to: &mut dyn Folder) -> Result<Exported, CoreError>`; `enum Export { List(Rows), Everything { files: bool }, KeptUpToDate { folder: FolderId } }`; the files `READ ME.txt`, `issues.csv`, `comments.csv`, `projects.csv`, `history.csv`, `everything.jsonl`, `files/`.

- [ ] **Step 1: Write the failing tests:** the counts of everything agree with the database, also what is archived, stuck or in the trash (marked); a title `=1+1`, `+`, `-`, `@`, a tab, a line break and their wide forms never begin a cell; a program that reads `everything.jsonl` by the text in `READ ME.txt` builds the same board; each time is written with its zone; it is written beside and then renamed, so nobody finds half a file; a full disk and a folder that vanished are said in words; the folder that is kept up to date changes at most once an hour, only if something changed, and only files that it made itself; a list exports what is on the screen, in that order; an issue as PDF has full dates, not "2 days ago"; no key and no path of this Mac is in any file; the owner's yes names how many issues go where.
- [ ] **Step 2: Run, implement, run.** Google Sheets, Airbyte and Excel read the folder that is kept up to date. The page says how, in three sentences each. **Commit:** `git commit -m "core, web: save any list or everything as files"`

### Task 11: The browser button
**Files:** Create: `crates/app/src/from_browser.rs`, `extensions/{bookmark,browser}/`. Modify: `scripts/build-app.sh` (the name of the link in the app's description), `crates/app/tests/{rules,tries}.rs`. Test: `crates/app/src/from_browser_tests.rs`. **Interfaces, consumes:** the small window "New issue" of stage 4, Task 16. **Produces:** `nonlinear://new?title=&page=&text=`; `fn read(link: &str) -> Result<FromBrowser, NotOurs>`, pure.

- [ ] **Step 1: Write the failing tests:** only `new` with these three words, each once, is read; anything else does nothing at all; 10,000 characters at most, control characters and those that turn the direction of writing are taken out; `page` must be `http` or `https` and is shown whole, with its host in bold; the window opens over what was there, takes no key press meant for the page before (half a second of patience), and never presses anything itself; a second link while it is open changes nothing; ten in a minute ask "Go on taking links from your browser?"; a draft that was begun is never overwritten; on GitHub the button takes the title and the number, and Nonlinear links the pull request or issue as in stage 3; the extension asks for `activeTab` and `scripting` only, reads a page only when it is pressed, and speaks to nobody.
- [ ] **Step 2: Run, implement, run.** The extension is a folder that one loads by hand, with a page that shows how, for Chrome and Firefox. Firefox only keeps extensions that Mozilla has signed. Mozilla's pages name no fee and don't say that there is none, and it needs an account there. So sending it needs the owner's yes; until then Firefox has the bookmark. **Commit:** `git commit -m "app: make an issue from a page in the browser"`

### Task 12: The editor, and notes in the code
**Files:** Create: `extensions/{vscode,nvim}/`, `crates/non/src/{here,todos}.rs`. Modify: `args.rs`, `help.txt`. Test: `crates/non/tests/{here,todos}.rs`, `extensions/vscode/test/`. **Interfaces, produces:** `non here [--json]`: the issue of this branch, worktree or claim, without any identity; `non todos [folder] [--file N,N]`; a link `nonlinear://issue/TST-12`, which only opens that issue.

- [ ] **Step 1: Write the failing tests:** the issue is found by the claim in this worktree, then by the branch's name, and with two in the name the first that exists; a branch named `; rm -rf`, `$(…)` or `--help` is only a name; without Nonlinear the editor says one quiet line and tries again after a minute; the path of `non` can't come from a folder's settings, also not in a folder that is trusted; the panel shows title, state, "Done means", the last handoff and open questions, and marks outside text; a press opens Nonlinear, and nothing is changed from the editor. `todos`: finds `TODO`, `FIXME` and `HACK` in comments, leaves out what git ignores and what the design hides; one that was filed is known again after its line moved; `--file` takes 20 at most, needs an identity, and goes through `create` with its search for likely ones; the issue has file and line.
- [ ] **Step 2: Run, implement, run.** `code --install-extension` takes the finished file, so no store is needed. **Commit:** `git commit -m "non, extensions: show the issue of this branch, and file notes from the code"`

### Task 13: Jira, Asana and Shortcut
**Files:** Create: `crates/import/src/{jira,asana,shortcut}.rs`, `docs/notes/import-<source>.md` for each. Test: beside each, with invented records in the exact form of the service's documentation

One source is one branch, with its own reviewer. **None is begun before question 2 names it.** CSV covers the others until then.

- [ ] **Step 1:** Read the service's own page on its API and its limits, and write down what has no place in Nonlinear.
- [ ] **Step 2: Write the failing tests:** pages, limits and breaks as in 1c; Jira's own text form to Markdown and what is lost by it, listed; an epic becomes a project; a type becomes a type if the team has it, else a label; blocked and blocking the right way round; people as names; Asana's "done or not" becomes To do or Done; each field that has no place is kept and named in the report.
- [ ] **Step 3: Implement.** If the owner has an account: one real run with a small project, and counts on both sides. If not, the page says that nobody tried it. **Commit:** `git commit -m "import: bring in work from <source>"`

### Task 14: Outside tools for agents
**Files:** Create: `crates/core/src/tool_servers.rs`, in `services.sql`. Modify: the runner of 12b, `web/src/screens/project/`. Test: `crates/core/tests/tool_servers.rs`, `crates/server/tests/tool_servers.rs`. **Waits for:** 12b, Tasks 11 and 12. **Interfaces, produces:** table `tool_servers(id, name, how, line, address, project_id, tools, allowed_hash, made_at, trashed_at)`; `fn for_run(project: i64) -> ToolFile`, a file for one run, only for the owner's account, gone afterwards.

- [ ] **Step 1: Write the failing tests:** an agent that Nonlinear starts gets exactly the servers of its project, and none of the owner's other ones; a changed line, address or tool isn't started until the pane has asked again; the pane shows the whole line, without anything folded away; a tool that isn't ticked isn't offered; a key for a server comes from the Keychain into that one program's environment, and into no file, log or argument; sessions that the owner opens elsewhere are left as they are, and the page says so; three servers of made-up behavior: one that never answers, one that floods, one that calls a tool like one of ours.
- [ ] **Step 2: Run, implement, run.** How each program takes such a file is read in its documentation first: Claude Code, Codex and Antigravity differ. **Commit:** `git commit -m "core, server, web: choose the outside tools of a project's agents"`

### Task 15: Named services, one by one
**Files:** for each: `crates/server/src/services/<name>.rs`, a line in `services.sql`'s table `connections(id, service, name, settings, state, looked_at, up_to, writes_back)`, `web/src/screens/connections/services/<name>.tsx`, `docs/notes/service-<name>.md`

**One service is one branch, and begins with the owner's word.** What each can be without a door, from Linear's pages and the services' own, read on 2026-12-26:

| Service | What Linear's does | Ours | Needs |
|---|---|---|---|
| GitHub, a company's own | Pull requests; issues only for the kind that GitHub hosts | The same as stage 3, with the host given to `gh` | Such a GitHub |
| GitLab | Merge requests move issues, a link back | Asked every minute; no link back unless it is switched on | A key that only reads |
| Origin | Pull requests move issues | The same, if its own API allows asking. Not read yet | An account |
| Slack | Issues from messages, threads in step, notices, a bot | First: notices, through an incoming webhook. Then: issues from a message, where our side opens the line (Socket Mode) | A free workspace takes 10 apps |
| Discord | Issue, search, a day's summary | Notices through a webhook; the rest needs a bot with an open line | A server of one's own |
| Microsoft Teams | A bot; not for private accounts | Notices only | A company account |
| Sentry | Issue from an error, resolved together | Asked every 5 minutes; "Make an issue"; writing back is a switch | Its cloud, a key |
| Jira | Keeps issues and projects in step, one way or both; numbers drift apart | Import only (Task 13), and links with state | An account |
| Figma | Issues made from inside Figma by a plugin; designs shown in issues | A link with its title. A design inside a page is stage 7. No plugin: it would need a way in | An account |
| Notion | Shows issues inside Notion, nothing the other way | A link to the page with its title | An account |
| Google Sheets, Airbyte | Sheets filled each hour; all tables for a data store | The folder of Task 10 | Nothing |
| Zapier | Triggers and actions | Triggers only, and only on Zapier's paid plans | Costs money |
| Zendesk, Intercom, Front, Salesforce | Issue from a customer's message, a note back when it is done | After 9d has customers, and only with somebody who has an account | Costs money |
| Gong | Makes issues from recorded calls by itself | Not planned: calls of customers go through a company we know nothing of. The owner can drop notes of a talk into the chat (6a) | Costs money |

- [ ] **Step 1:** Read its documentation: signing in, limits, prices. Write one page: what it can read, what it could write, what is sent, what it costs. **(owner)** Say yes to that page.
- [ ] **Step 2: Write the failing tests** against a stand-in made from its documentation: only addresses from its list; limits kept, also after a sleep; a key that stopped working is said once, in words, and nothing else of Nonlinear suffers; its text is outside text; the same thing twice makes one link; switched off, it is silent from that moment, and its key is gone from the Keychain.
- [ ] **Step 3: Implement, then one try with the real account,** or the line that nobody tried it. **Commit:** `git commit -m "server, web: connect <service>"`

### Task 16: The attack, and the proof
**Files:** Create: `docs/notes/stage-9e-results.md`, a failing test for each finding. Modify: `docs/security/connections.md`

- [ ] **Step 1:** The six points of "It works when", with numbers.
- [ ] **Step 2: A fresh agent,** who built nothing here, gets the code, a running test copy and the table "The attacks first". The job: read a word of a team without the right to; reach something in a made-up home network through a webhook; act as the owner with an app's key; make an issue from a web page without a press; make an import run something; make the Mac slow. Attacks that run, not opinions. Only against the copies on this Mac.
- [ ] **Step 3:** The same by an agent of another model family. Each finding gets a failing test, then its repair, then the same attack again.
- [ ] **Step 4:** Set the rows marked 9e in `docs/linear-parity.md`, each with its pull request, and with "not tried" where that is so. **Commit:** `git commit -m "docs: record what stage 9e does and what the attack found"`

## What this plan leaves for later

People with keys of their own, and asking the owner before connecting something (9f). Services that send to us, if the owner ever wants that: it would need its own design, review and yes. Tools from others that show inside Nonlinear. Services that 9b's automations could wait for: they can use what Nonlinear has asked for here.

## Read for this plan, on 2026-12-26

- **Linear's pages:** API and Webhooks; Security & Access; MCP server; MCP connectors; Third-Party App Approvals; Exporting Data; Import Guide; the importers for GitHub Issues, Jira, Asana, Shortcut and Linear; Slack, Discord, Microsoft Teams, GitLab, Origin, Sentry, Airbyte, Google Sheets, Zapier, Notion, Salesforce; Figma, Zendesk, Intercom, Front, Gong, Jira, GitHub (the part on company versions); Automations; `linear.app/developers/{webhooks,graphql}`; the integrations page; the readme of its command-line importer (GitHub, and files of Jira, Asana, Shortcut, Pivotal Tracker, Trello, GitLab and Linear).
- **Others:** the Standard Webhooks text (`github.com/standard-webhooks/standard-webhooks`); the MCP text of 2026-07-28 on signing in (programs started on the same computer take their key from their surroundings, not from a sign-in page); Slack's Socket Mode; Slack's limits of free workspaces; OWASP on formulas in tables; VS Code on publishing and on installing from a file; Chrome's page on registering (a one-time fee); Mozilla on signing; Zapier's prices; the page of ureq's resolver.
- **In the code:** `auth.rs`, `call.rs`, `door.rs`, `keyring.rs`, `events.rs`, `access.rs`, `claims.rs` (`may_work_in`), `views.rs`, `search.rs`, `duplicates.rs`, `0001_init.sql`.
