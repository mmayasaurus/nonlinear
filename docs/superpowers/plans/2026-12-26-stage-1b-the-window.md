# Stage 1b: the window Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Mac app with a window in which the owner can see, change and answer everything that agents do through `non`, and that is safe enough to hold real work.

**Architecture:** One Tauri process holds the core, the local server and the window. The window is an ordinary web page that the same server hands out, so the phone can use it later. The page has no access to the Mac at all: whatever needs the Mac (picking a folder, a notice, the badge) goes through the server to a small interface that the app fills in.

**Tech Stack:** Rust (newest stable, at least 1.95), Tauri 2.13, axum 0.8, React 19, TypeScript 7, Vite 8, React Aria Components, Playwright with WebKit.

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, sections 2.1, 2.4 to 2.12 (1b), 2.14 and 2.16. The look: `docs/mockups/`. Which features: the rows marked 1b in `docs/linear-parity.md`. Read them with this plan.

**In plain words, for the owner:** when this plan is finished you have the app. You open it, see your board, make and move issues, answer questions, look at files, undo things, and get told when something needs you. The last task moves the building of Nonlinear itself into Nonlinear.

## Global Constraints

The constraints of the 1a plan hold, with these changes and additions:

- **The real data folder** may be opened by the app only, and only by a release build. Debug builds, tests and `nonlinear-server` keep refusing it. Every copy that isn't the real one shows a colored bar that says what it is.
- **The window's key is never in a file.** It is made at each start and lives in memory. `owner.key` exists for test copies only.
- **No plan is spent.** Nothing in 1b starts an agent.
- **No sign-in is read, copied or stored.** The app asks each AI program whether it is signed in, and shows the answer.
- **No screen names a font or a color directly.** Only the names in Task 8.
- **Nothing is loaded from the internet by the window.** Fonts, icons and code come with the app. A picture that a text links to is shown as a link.
- **Status is never shown by color alone.** Every screen works with the keyboard alone and with VoiceOver.
- **Every sentence on a screen** is plain English, says what happened and what to do next, and uses the same word for the same thing as `non` does.
- **No sample names** from the drawings under `crates/` or `web/`. `scripts/check-names.sh` covers `web/` from Task 2 on.
- **Features are built from Linear's public help pages and our own drawings,** never from Linear's own app, artwork or text. The plan for 1c says why.
- Pinned versions, read on 2026-12-25: tauri `2.13`, tauri-plugin-single-instance `2.5`, -autostart `2.7`, -dialog `2.9`, -notification `2.8`, -window-state `2.5`, -opener `2.7`, ts-rs `12.0`, rust-embed `8.14`; react and react-dom `19.3`, vite `8.4`, typescript `7.1`, @vitejs/plugin-react `6.4`, react-aria-components `1.23`, react-router `8.5` (in its plain form, named in one file only), zustand `5.1`, react-markdown `10.1`, remark-gfm `4.0`, pdfjs-dist `6.5`, vitest `5.1`, @playwright/test `1.66`, @axe-core/playwright `4.14`, eslint `10.17`. Read a library's current documentation before its first use.
- Licences: whatever ships inside the app is MIT, Apache-2.0, BSD, ISC, Zlib or OFL-1.1. MPL-2.0 for tools that build or test, and for one crate inside the app that Tauri itself needs (`option-ext`, unchanged, named with the address of its source). The texts of all licences go along with the app. A check in Task 2 enforces the list for the web side too.

## Review Focus

1. **Two changes to one field at the same moment,** the owner in the window and an agent through `non`. Neither is lost without a word: the second is told what stands there now. Pinned in Task 4.
2. **An agent's text that tries to be more than text:** a comment with HTML, a link that looks like a button, a 1 MB line, an SVG with a script. It is shown as text and can't reach the key. Pinned in Tasks 6 and 14.
3. **The Mac slept, or the app was closed, with the window open.** On return the window catches up by itself, and nothing old is shown as new. Pinned in Task 8.
4. **The owner drags or deletes something an agent is working on.** The window says who has it before anything happens. Pinned in Tasks 9 and 15.
5. **The disk with the data folder goes away, or the folder is moved, while the window is open.** The window says so in plain words and saves nothing anywhere else. Pinned in Task 7.

## Decisions made in this plan

The design left these open, or the owner asked for them after it was written. They are my calls unless marked.

- **The page can't reach the Mac.** Tauri warns about pages from an address that can call the app's commands. So ours can call none. The server has a trait, `Desk`, that the app fills in, and the page asks the server. That also lets every screen be tested in a browser with a stand-in `Desk`.
- **Live updates carry names, not contents.** The server says "TST-14 changed", and the window fetches that row. So a window that missed something can never drift: it asks again from the last number it saw.
- **The window filters and sorts by itself.** It holds a small row for every open issue and every one finished in the last 14 days. Older ones come on demand.
- **Every edit says what it expects to find.** `from` and `to` for each field. If `from` isn't there any more, nothing is changed and both values come back. Undo is the same thing backward.
- **Emptying the trash really removes the words,** out of the history too. The history keeps who did what and when, with the text blanked. Backups made earlier still hold it, and the window says until when.
- **An inbox now, not in stage 2** *(asked for by the owner on 2026-12-25)*. "Waiting on you" is what needs an answer. "Inbox" is what happened, and what is new since the owner last looked stands at its top, under "While you were away". These two are the only places for news *(decided by the owner on 2026-12-26)*. Notices on the Mac and a number on the app's icon come with it. The phone's part stays in stage 2.
- **Flags** *(asked for on 2026-12-25)*. Each card shows why it needs a look: stuck, waiting on you, needs your check, needs somebody (in review, and nobody looks after it), quiet, blocked, same files, overdue. The owner can also put a flag of their own on any issue.
- **Agents may change issues, within limits.** The approved drawings show it, with an Undo beside each change. An agent changes text, priority, labels and the like on an issue that it has, or that it filed and nobody else has. What counts as done, the type (it decides how much proof is needed), owners, order and status it never changes by hand, so it can't lower its own bar. *(ruled on 2026-12-26)*
- **What an agent is working on, in one piece** *(asked for on 2026-12-26)*. A strip with the agent's issues and pull requests, live. In 1b it opens from the crew list, the sidebar and every portrait. Later every chat with an agent has it at its side, so it is built once, here. All agents work under the owner's GitHub account, so a pull request belongs to the agent that has, or last had, its issue, never to the name on GitHub.
- **A page for the AI accounts** *(asked for on 2026-12-25)*. It shows which programs are on the Mac, whether each is signed in with a plan or runs on a paid key, and has a button that opens the program's own sign-in. Several accounts for one program are separate folders.
- **A page "Usage and stats"** *(asked for on 2026-12-26)*. What is left on each AI plan and when it is full again, how many tokens went where, and what got done in Nonlinear. The three programs answer the first question themselves, without a sign-in being read, so it comes now and not in stage 5.
- **One account can have several allowances** *(proposed on 2026-12-28, and the owner said yes: "I love that idea!")*. One plan can hold several limits that count apart: Antigravity has one allowance for Gemini's models and another for Anthropic's and OpenAI's (each with five hours and a week); Claude and Codex have five-hour, weekly and sometimes single-model windows with paid credits beside them; Google AI plans also bring an extra monthly allowance in seven other programs (trial until 9 January 2027) and monthly API credit. Both "AI accounts" and "Usage and stats" show each allowance as a line of its own, ordered so the one that ends first is never hidden behind an average, and "Not known" whenever a company doesn't tell.
- **What the trial of the window showed** ([docs/notes/window-trial.md](../../notes/window-trial.md), 2026-12-26) stands in Tasks 6, 7, 8, 12, 14 and 19. In short: each window is a private one, or the sixth would stop everything; no window may be put to sleep by the Mac, or it stands still as soon as another program covers it; the app needs macOS 14.
- **The app doesn't start itself again after a crash.** It starts at login, and by hand. So there is no loop of crashes, and agents are told plainly meanwhile. Stage 13's Task 3b adds a restart, which gives up after three tries.
- **If the usual port is taken,** the app takes a free one. `non` finds it through `server.json`. That is also why nothing is kept in the browser's own storage: it goes by the port.
- **Text is written as Markdown** in a plain field with a preview. The full editor is stage 7.
- **Issues can move to another team.** They get a new number there, and the old one keeps working everywhere. The new number is known only when it has happened, so the window says it afterwards. The project and the labels that the new team doesn't have stay behind, and the window names them before and after.
- **Films and sound play inside the window,** up to 200 MB, because a film is how an agent shows that a screen works, and the owner asked to look at files inside the app. Nothing plays by itself. *(ruled on 2026-12-26)*
- **While the server doesn't answer, everything can be read and nothing changed.** A strip on top says since when. What is being typed stays in the window and is saved as a draft as soon as the server is back. There is no safe place for it meanwhile: the browser's own storage goes by the port and is empty in a private window. So the window says beside the text "Kept only in this window until Nonlinear answers". Closing the window then loses what was typed since the last save, and nothing else, because a draft is saved within a second of each pause while the server is there.
- **Only issues whose pull requests are open, or change after the repository was linked,** follow GitHub. Old merged ones move nothing.

## File Structure

```
rust-toolchain.toml            the newest stable Rust
crates/core/src/
  rows.rs changes.rs            small rows for lists; what changed since a number
  edit.rs projects.rs team_settings.rs crew_settings.rs moved_issues.rs
  undo.rs trash.rs history.rs inbox.rs drafts.rs prefs.rs pulls.rs
crates/server/src/
  window.rs pages.rs live.rs    the window's key and door; the web files; live updates
  desk.rs                       trait Desk
  programs.rs                   which AI programs are there and signed in
  hooks.rs                      showing, adding and taking away hooks
  look.rs                       opening a second folder that can only be looked at
  github.rs                     asking `gh`
crates/app/                     the Mac app (program: nonlinear-app, bundle: Nonlinear.app)
  tauri.conf.json, icons/, problem.html
  src/main.rs start.rs desk.rs windows.rs menu.rs
web/
  package.json package-lock.json vite.config.ts tsconfig.json eslint.config.js index.html
  src/wire/                     made from the Rust types, never by hand
  src/store/                    rows.ts live.ts call.ts edits.ts prefs.ts
  src/theme/                    palettes.ts fonts.ts theme.css
  src/icons/ src/parts/         icons, marks, portraits; small shared pieces
  src/screens/                  one folder for each screen
  src/keys.ts                   every keyboard shortcut, in one list
  fonts/                        font files, each with its licence
  tests/                        Playwright: one file for each screen, plus a11y.ts and helpers
docs/mockups/                   new drawings (Task 1)
docs/notes/window-trial.md, docs/notes/stage-1b-results.md
```

## What can run side by side

```
1 drawings ─────────────────────────────┐ (each screen waits for its own drawing only)
2 tools and trial ─┬─ 7 app ────────────┤
3 rows and changes ┤                     │
4 editing ─ 4b, 5 undo, trash ───────────┤
6 the window's door ┘                    ▼
8 web foundations ──▶ 9  10  11  12  13  14  15  16  17  18  18b ──▶ 19 prove it ──▶ 20 first real use
```

- At once from the start: 1, 2, 3. Then 4 and 6 beside each other, 4b and 5 after 4, and 7 and 8 after 2 and 6.
- **Tasks 9 to 18b can be built by up to four builders at a time.** 18b comes after 16, whose accounts it asks. Each owns its own folder under `web/src/screens/`. Shared pieces (`parts/`, `keys.ts`, `store/`) belong to Task 8; whoever needs a new one adds it in a pull request of its own, first.
- `0001_init.sql` is frozen. Its original edits below are historical. Every further change needs a new numbered migration and a `FROZEN` entry.

---

### Task 1: Drawings of what isn't drawn yet

**Files:** Modify: `docs/mockups/*.py`, `docs/mockups/project/`

- [ ] **Step 1: Draw these,** with the pieces in `kit.py`, in Fleece light and dark, at 1440 × 900 and at the smallest size (960 × 640): first start; team switcher; New issue; filter and display menus; the bar for several issues at once; the `⌘K` menu; Inbox with a notice on the Mac; every flag on a card and in a row; My issues; a project's settings; history with Undo; the "both values" question; trash and emptying it; adding a crew member with its portrait; AI accounts; adding hooks; backups and "look inside"; Preferences; linking GitHub; the bars "Test copy", "Backup from …", "Practice"; empty states; "Nonlinear stopped"; the menu of the menu bar icon.
- [ ] **Step 2: Check them** with `check_contrast()` in `kit.py`, and by eye at both sizes. Text that doesn't fit is a fault in the drawing.
- [ ] **Step 3 (owner):** Look at them on the canvas. Each screen's task starts only after the owner has said yes to its drawing. They can be shown and answered in groups, so that nothing waits for all.
- [ ] **Step 4: Commit.** `git commit -m "docs: draw the screens that were missing"`

---

### Task 2: New Rust, the web tools, and a trial of the window

**Files:**
- Modify: `rust-toolchain.toml`, `Cargo.toml` (`rust-version`), `.github/workflows/ci.yml`, `scripts/check-names.sh`, `AGENTS.md`
- Create: `web/` with an empty page, `docs/notes/window-trial.md`
- Trial code goes in the scratch folder and isn't committed

- [ ] **Step 1: Move to the newest stable Rust** (1.101.0 on 2026-12-26). Tauri 2.13.1 asks for 1.95. Run every check; fix what the new clippy finds in a commit of its own.
- [ ] **Step 2: Set up `web/`** with `npm`, exact versions, a lock file, and the scripts `check` (types and eslint), `test` (vitest), `build`, `e2e`.
- [ ] **Step 3: Checks on GitHub:** a job `web` (`npm ci`, `check`, `test`, `build`, and a licence check over `web/package-lock.json` with the list from Global Constraints: what ships must be on it, tools for building and testing are listed by name; it reads forms such as `(MIT AND Zlib)` and the old field `licenses`), and a job `e2e` on `macos-latest` that builds `nonlinear-server` and runs Playwright's WebKit. Give every job `timeout-minutes`, and cargo `--locked`.
- [ ] **Step 4: The trial.** A throwaway Tauri app that shows a page from a throwaway server on `127.0.0.1`. Write down for each: what happens, and what we do if it doesn't work.

| Question (the documentation doesn't say) | If it doesn't work |
|---|---|
| Does the script that `initialization_script` adds run before the page's own, in the main frame only, and again after a reload? | Hand the key over with a one-time address |
| Can a page in a sandboxed frame read the key, call any Tauri command, or send its own frame to another address in spite of `frame-src`? | Show no frames at all; files as text only |
| Red button, `⌘W`, `⌘Q`, and a click on the Dock icon: which events arrive? | Our own menu, with our own handlers |
| Two windows, each with the key; one closed; the page's `EventSource` or a streamed `fetch` for an hour, and over a sleep of the Mac | Ask every second instead |
| Does the WebView show a PDF by itself? And with PDF.js (legacy build) under our Content-Security-Policy? | "Open in Preview" |
| React Aria's `GridList` with 5,000 rows in a `Virtualizer`, with dragging between lists, by mouse and by keyboard with VoiceOver | TanStack Virtual for the rows, React Aria for the rest |
| `set_badge_count`, a notice, a click on the notice | Badge and menu bar only |
| Where does `externalBin` put `non` inside the app, and does it run from there? | Copy it at the first start |
| An app signed with `-` that was built again: does the Mac ask anew for the login item, notices or the Keychain? | Say so in the app and in the notes |

- [ ] **Step 5: Commit** the notes and the tools. `git commit -m "web, docs: add the web tools and what the window trial showed"`

---

### Task 3: Core: small rows and what changed

**Files:**
- Create: `crates/core/src/{rows,changes,history,prefs}.rs`, `crates/wire/src/rows.rs`
- Modify: `crates/core/src/{store,testing}.rs`, `crates/core/src/migrations/0001_init.sql`
- Test: `crates/core/tests/{rows,changes}.rs`

**Interfaces — Produces:**

```rust
pub struct IssueRow { pub id: String, pub team: String, pub title: String, pub status: i64, pub status_kind: String,
  pub priority: u8, pub kind: Option<String>, pub area: Option<String>, pub project: Option<i64>, pub parent: Option<String>,
  pub labels: Vec<i64>, pub owners: Vec<String>, pub claim: Option<ClaimView>, pub flags: Vec<Flag>,
  pub done_means: (u32, u32), pub children: (u32, u32), pub files: u32, pub comments: u32, pub due_on: Option<String>,
  pub order: f64, pub outside: bool, pub created_at: Ms, pub updated_at: Ms, pub finished_at: Option<Ms> }
pub enum Flag { Stuck, WaitingOnYou, NeedsYourCheck, NeedsOwner, RunningQuiet, Blocked { by: Vec<String> },
  SameFiles { with: Vec<String> }, Overdue, Flagged }
pub enum Rows { Current { team: Option<String> }, These(Vec<String>), Finished { before: Option<Ms>, limit: u32 } }
pub struct RowsPage { pub rows: Vec<IssueRow>, pub gone: Vec<String>, pub at: i64 }   // `at`: the last event it includes
pub enum Part { Teams, Projects, Labels, Crew, Brain, Asks, Inbox, Backups, Prefs }
pub struct Changes { pub at: i64, pub issues: Vec<String>, pub parts: Vec<Part>, pub too_many: bool }
pub struct Basics { pub teams: Vec<TeamView>, pub projects: Vec<ProjectView>, pub labels: Vec<LabelView>,
  pub crew: Vec<CrewView>, pub prefs: BTreeMap<String, Value>, pub copy: CopyKind, pub at: i64 }
pub struct HistoryLine { pub event: i64, pub at: Ms, pub by: String, pub what: String, pub before: Option<String>,
  pub after: Option<String>, pub can_undo: bool, pub outside: bool }

impl Store {
    pub fn rows(&self, which: Rows) -> Result<RowsPage, CoreError>;
    pub fn basics(&self) -> Result<Basics, CoreError>;
    pub fn changes_since(&self, at: i64) -> Result<Changes, CoreError>;       // more than 500 issues: too_many
    pub fn when_changed(&self, tell: Box<dyn Fn(i64) + Send + Sync>);          // after each commit, never inside one
    pub fn history(&self, issue: Option<&str>, before: Option<i64>, limit: u32) -> Result<Vec<HistoryLine>, CoreError>;
    pub fn set_pref(&self, ctx: &Ctx, key: &str, value: Value) -> Result<(), CoreError>;
}
```

- [ ] **Step 1: Write the failing tests:**

```rust
five_thousand_rows_come_in_under_150_ms()          // release build; the bench fills 5,000 issues with labels, claims, comments
a_row_says_the_same_as_the_whole_issue()           // proptest: rows(These) against view_issue, for every shared field
each_flag_has_its_reason()                         // one case for each Flag, and one where it must not show
an_issue_with_three_problems_has_three_flags()     // in the order of the enum
finished_issues_leave_after_14_days()              // 14 days to the millisecond, by the test clock
a_change_is_told_after_it_is_saved_and_never_before()   // `tell` reads the row and finds the new value
a_refused_change_tells_nothing()
changes_name_each_issue_once()                     // also relations: both ends; a claim that ends by time; a status renamed: Teams
whoever_asks_from_an_old_number_gets_everything_since()  // and too_many above 500
the_history_of_an_imported_issue_marks_outside_text()
signs_of_life_are_no_change()                      // 1,000 `heard` calls: no `tell`
```

- [ ] **Step 2: Run them.** `cargo test -p nonlinear-core --test rows --test changes`. Expected: they don't compile.
- [ ] **Step 3: Implement.** One statement for the rows, one for each of the lists that hang on them, joined in memory. Look at each with `EXPLAIN QUERY PLAN`: no scan of `events`, `comments` or `claims`. `order REAL NOT NULL` on issues; a new issue goes to the top of its column. `flagged_at INTEGER` on issues.
- [ ] **Step 4: Change `0001_init.sql`** for what later tasks need and what can't be added well afterward: `AUTOINCREMENT` on `issues`, `comments`, `handoffs`, `attachments`, `asks`, `brain`, `claims`, so that a number is never used twice; `issue_aliases(old TEXT PRIMARY KEY, issue_id)`.
- [ ] **Step 5: Run the tests.** Expected: 11 passed, and all of 1a's.
- [ ] **Step 6: Commit.** `git commit -m "core: add small rows for lists and say what changed"`

---

### Task 4: Core: changing everything

Preferences > Permissions > “What agents may change in Nonlinear” shows the fixed defaults from `edit_rules.rs`, `access.rs` and the individual action checks in plain words. Keep those defaults until the owner changes them. One core decision covers every way in, including undo and `non`. Start with all agents, then a project or one agent. The nearest setting counts. Show its source, Default and Reset. Only giving rights and answering a Mac window always stay with the owner. The follow-up work belongs to Ways of working, Task 54.

**Files:**
- Create: `crates/core/src/{edit,projects,team_settings,crew_settings,moved_issues}.rs`
- Modify: `crates/core/src/{error,issues,labels,teams,brain,crew}.rs`, `crates/wire/src/call.rs`
- Test: `crates/core/tests/edit.rs`

**Interfaces — Produces:**

```rust
pub struct Change { pub field: Field, pub from: Value, pub to: Value }
pub struct Edit { pub what: What, pub changes: Vec<Change> }
pub enum What { Issue(String), Project(i64), Team(String), Status(i64), Label(i64), Crew(i64), Fact(i64), Comment(i64) }
pub enum Field {
  Title, Description, Type, Area, Status, Priority, Estimate, DueOn, Project, Parent, ProofLevel, Touches,   // issues
  Owners, Labels, DoneMeans, Order, Flagged, NotStuck,
  Name, Goal, Color, Lead, StartsOn, Health, Agreement, Orchestrator, ShownName, State,                     // projects; also Priority, Labels, DueOn
  ProofRules, WhoChecks, Repos, Hidden, Position, Group, PickOne,                                           // teams, statuses, labels
  Portrait, Family, Strengths, Account, Teams, Text, CheckedBy, CheckAgainOn, Body }                        // crew, facts, comments
CoreError::Changed { what: String, field: Field, now: Value }        // HTTP 409; stand_down is None

impl Store {
    pub fn edit(&self, ctx: &Ctx, edits: &[Edit]) -> Result<Vec<i64>, CoreError>;   // all or none, one undo; the events' numbers
    pub fn add_project(&self, ctx: &Ctx, new: NewProject) -> Result<i64, CoreError>;
    pub fn add_status(&self, ctx: &Ctx, team: &str, name: &str, kind: &str) -> Result<i64, CoreError>;
    pub fn add_label_to_team(&self, ctx: &Ctx, new: NewLabel) -> Result<i64, CoreError>;
    pub fn unrelate(&self, ctx: &Ctx, from: &str, kind: &str, to: &str) -> Result<(), CoreError>;
    pub fn place(&self, ctx: &Ctx, id: &str, status: i64, after: Option<&str>) -> Result<Vec<i64>, CoreError>;  // a drag
    pub fn move_to_team(&self, ctx: &Ctx, ids: &[String], team: &str) -> Result<Vec<Moved>, CoreError>;   // all or none
}
pub struct Moved { pub from: String, pub to: String, pub left_project: Option<String>, pub left_labels: Vec<String> }   // what stayed behind, by name; two fields, because the window says "its project" and "its labels"
```

`edit` goes by one table that says for each `Field` who may change it. Only the owner can edit anything except an issue. Check that before looking up the target, even for an empty edit. An agent may change `Title`, `Description`, `Area`, `Priority`, `Estimate`, `Own`, `StartsOn`, `DueOn`, `Project`, `Labels`, `Touches` and `Parent`, and relations, on an issue that it has claimed, or that it filed and nobody else has. Everything else is owner only. `OwnerOp` gets one variant for each call, with the same names, and `Op` gets `Edit`. If an agent rewrites the text of an outside issue, the mark "outside" stays.

- [ ] **Step 1: Write the failing tests:**

```rust
an_edit_that_finds_something_else_changes_nothing()       // CoreError::Changed with the value that is there
several_issues_change_together_or_not_at_all()            // 50 issues, each with its own `from`; the 31st has moved on: none changed, and it is named
each_field_has_one_event_with_both_values()               // table over all fields; before and after are what `undo` needs
owners_and_labels_are_sets()                              // two people adding different labels at once: both stay
done_means_lines_keep_their_proof_when_moved_or_reworded()  // a reworded line that was met asks: "still met?"
a_line_ticked_by_hand_gets_its_time_from_the_core()       // owner only, with or without proof; undo gives the time it had
moving_to_a_finished_status_ends_the_claim_with_a_handoff()  // and to todo, backlog, triage, canceled, duplicate
dragging_to_done_is_mark_done()
an_order_has_room_for_10_000_drags_in_one_place()         // renumbered when the gap gets too small, in the same change
a_renamed_status_changes_no_rule()                        // rules go by kind
the_last_status_of_a_needed_kind_cant_be_hidden()         // todo, progress, needs_check, done
a_group_that_becomes_pick_one_leaves_one_label_each()     // the newest stays; says how many issues that touches first
an_issue_in_another_team_answers_to_both_ids()            // view, claim, `Fixes` in GitHub, search; the old number is never given again
what_stays_behind_in_a_move_is_named()                    // its project, and each label that the new team doesn't have
a_claim_goes_along_if_its_agent_may_work_there()          // otherwise it ends with a handoff that says where the issue went; the agent hears of either
a_parent_cant_be_its_own_child()                          // chains of 3
agents_change_only_what_they_may()                        // a table over all fields and kinds of issues: its own claim, filed by it, somebody else's, another team's, in the trash; the refusal says who can
an_agents_new_text_on_an_outside_issue_stays_outside()
```

- [ ] **Step 2: Run them.** Expected: they don't compile.
- [ ] **Step 3: Implement.** `edit` compares every `from` inside the transaction, before it writes anything. For `Owners` and `Labels`, `from` and `to` are the differences, `{"add": [...], "remove": [...]}`, so two people don't undo each other. `find_issue` looks in `issue_aliases` when an ID isn't there.
- [ ] **Step 4: Projects** get what Linear's have: a state (`planned`, `started`, `paused`, `completed`, `canceled`), a priority and labels (`project_labels`).
- [ ] **Step 5: Finish four things that 1a left:** an answered or closed question without `answered_at` is skipped in `notice_for`; `brief` names labels; an attachment knows `outside`; `next` leaves out an issue whose only owner is the human owner.
- [ ] **Step 6: Run the tests.** Expected: 18 passed, and those for Steps 4 and 5.
- [ ] **Step 7: Commit.** `git commit -m "core: change issues, projects, teams, labels and crew"`

---

### Task 4b: `non edit`

**Files:** Modify: `crates/non/src/{args,commands,words}.rs`, `help.txt`. Test: `crates/non/tests/edit.rs`

- [ ] **Step 1: Write the failing tests,** with the real server: `non edit TST-12 --priority high --label backend --no-label ui --due 2027-01-15 --description-file text.md` changes all of it in one step or nothing; a text needs `--seen N`, the number that `non view` shows, and is refused with the text that stands there now if somebody changed it since; a field that an agent may not change says who can and what to do instead; exit codes 0, 1 and 2 as everywhere; `--json`; twice the same changes nothing the second time.
  Also `--project` and `--blocked-by ID` (repeated for each), here and in `non create`: without them an agent can't put an issue in its place, and Task 20 couldn't bring over the plans.
- [ ] **Step 2: Implement, run the tests, commit.** `git commit -m "non: let agents change the issues that they have"`

---

### Task 5: Core: undo, trash, and emptying it

**Files:**
- Create: `crates/core/src/{undo,trash}.rs`
- Modify: `crates/core/src/{files,search,brain}.rs`, `0001_init.sql` (the two triggers on `events`)
- Test: `crates/core/tests/{undo,trash}.rs`

**Interfaces — Produces:**

```rust
pub enum TrashKind { Issue, Comment, File, Project, Label, Fact, Crew, Team }
pub struct TrashItem { pub kind: TrashKind, pub id: String, pub title: String, pub by: String, pub at: Ms, pub holds: String }  // "2 files, 14 comments"
impl Store {
    pub fn undo(&self, ctx: &Ctx, event: i64, anyway: Option<&str>) -> Result<Undone, CoreError>;   // CoreError::ChangedSince if it moved on, with the mark that a yes brings back in `anyway`
    pub fn trash(&self, ctx: &Ctx, kind: TrashKind, id: &str) -> Result<(), CoreError>;
    pub fn put_back(&self, ctx: &Ctx, kind: TrashKind, id: &str) -> Result<(), CoreError>;
    pub fn trashed(&self) -> Result<Vec<TrashItem>, CoreError>;
    pub fn empty_trash(&self, ctx: &Ctx, items: &[(TrashKind, String)]) -> Result<Emptied, CoreError>;
}
```

- [ ] **Step 1: Write the failing tests:**

```rust
undo_brings_back_what_was_there()                    // proptest over every kind of edit: edit, undo -> the row is as before
undoing_an_undo_does_it_again()
undo_of_something_changed_since_shows_both_values()  // CoreError::ChangedSince; with its mark as `anyway` it is done and says so
what_an_agent_acted_on_cant_be_undone()              // claims, answers, checks, handoffs: refused, with the reason
undo_of_a_change_to_50_issues_is_one_undo()
a_trashed_issue_is_nowhere_but_in_the_trash()        // rows, search, next, brief, overlaps, children, blockers
trashing_an_issue_somebody_has_is_refused_until_the_claim_ends()   // names who has it
a_retired_crew_member_signs_nobody_on()              // its key stops working at once; its name stays in the history
retiring_somebody_with_work_ends_its_claims()        // as if it had let go: a handoff, the issue back in To do, and it owns nothing any more; bringing it back gives none of that back
a_project_takes_what_is_in_it_along()                // its issues, their files, its decisions and facts, in one change, and all of it comes back together; refused while somebody works on one of them, with the name
putting_back_restores_every_link()
only_what_was_listed_is_emptied()                    // something trashed since the list was shown stays
an_emptied_text_is_nowhere_in_the_folder()           // a marker word: not in the database file, its log, search, saved replies, events or files/
the_history_still_says_who_did_what_when()           // only before/after are blank, as {"removed":true}
the_history_cant_be_changed_in_any_other_way()       // UPDATE of at, actor, kind, or to any other text: refused by the trigger
a_file_that_another_issue_uses_stays()
emptying_that_is_cut_off_is_finished_at_the_next_start()   // 200 hard stops: never half
numbers_are_never_used_again()                       // the newest comment, issue and file emptied, then a new one
```

- [ ] **Step 2: Run them.** Expected: they don't compile.
- [ ] **Step 3: Implement.** The trigger on `events` allows an update only if every column but `before` and `after` stays the same and both become exactly `{"removed":true}`. **First,** before a single row is touched, switch on overwriting of old text: for ordinary tables on the connection that writes (SQLite's page on PRAGMA statements: it has to be on before the change), and for the search table by its own setting (its page "FTS5", 6.13). Then emptying blanks the rows in one change and takes the files away (a list of them is kept in `settings` until that is done). Last, the log is folded into the database with the kind of checkpoint that leaves the log empty, because the old text is in there too. An emptying that is finished at the next start begins with the same two settings. Files that were sent but never attached go too, once they are a day old. Which files are in use is answered by one function, `files_in_use`, and the backups ask the same one, because later stages keep files in more places (pictures of a canvas, fonts). The marker word is looked for in the raw bytes of every file in the folder.
- [ ] **Step 4: Run the tests.** Expected: all passed.
- [ ] **Step 5: Commit.** `git commit -m "core: add undo, the trash and a way to empty it"`

---

### Task 6: Server: the window's door

**Files:**
- Create: `crates/server/src/{window,pages,live,desk}.rs`
- Modify: `crates/server/src/{auth,door,call,keyring,lib}.rs`, `crates/wire/src/call.rs`
- Test: `crates/server/tests/{window,live,pages}.rs`

**Interfaces — Produces:**

```rust
pub trait Desk: Send + Sync {
    fn pick_folder(&self, why: &str) -> Option<PathBuf>;
    fn save_as(&self, name: &str, from: &Path) -> Result<Option<PathBuf>, String>;
    fn open_link(&self, url: &str) -> Result<(), String>;            // http and https only
    fn open_file(&self, path: &Path) -> Result<(), String>;          // a copy, in the program the Mac chooses; never something that would run
    fn show_in_finder(&self, path: &Path) -> Result<(), String>;
    fn tell(&self, notice: &MacNotice) -> Result<(), String>;
    fn badge(&self, waiting: u32);
    fn new_window(&self, address: &str) -> Result<(), String>;
    fn sign_in(&self, to: SignInTo) -> Result<(), String>;   // Terminal, with one of the fixed sign-in commands; no word of a call gets there
    fn at_login(&self, on: Option<bool>) -> Result<bool, String>;
    fn quit(&self);
}
pub enum AiProgram { Claude, Codex, Antigravity }
pub enum SignInTo { Ai { program: AiProgram, account: Option<i64> }, GitHub }   // `account`: the number of an `Account` of Task 16; None: the program's usual sign-in. GitHub: `gh auth login`, which has no such number
pub struct Window { pub key: String, pub desk: Arc<dyn Desk>, pub copy: CopyKind }   // Settings gets `window: Option<Window>`
pub enum CopyKind { Everyday, Test, Backup { of: Ms }, Practice { since: Ms } }
pub enum WindowOp { Rows(Rows), Basics, History {..}, SetPref {..}, PickFolder {..}, SaveAs {..}, OpenLink {..}, … }  // Op::Window(WindowOp)
```

Addresses: `GET /` and `GET /assets/…` need no key and hold nothing private. `GET /v1/changes?at=N` is the live stream. Everything else is as in 1a.

- [ ] **Step 1: Write the failing tests:**

```rust
the_window_key_opens_everything_the_owner_may_do()       // and is in no file: search the data folder for it
an_agents_key_gets_no_window_op()                        // Forbidden, for each of them
a_page_from_another_address_is_refused()                 // Origin other than http://127.0.0.1:<port>, `null`, another port; for every address
the_command_still_works_without_an_origin()              // and with one it is refused, as in 1a
pages_say_what_they_may_load()                           // Content-Security-Policy, nosniff, no-referrer, frame-ancestors 'none'
no_private_word_is_in_a_page()                           // GET / and all assets of a server with data
a_change_arrives_within_a_second()                       // 200 changes by `non`, each seen on the stream; the slowest is printed
a_stream_from_an_old_number_begins_with_what_it_missed()
ten_windows_dont_slow_an_agent_down()                    // 10 streams open: a claim takes no longer than with none, within 20 ms. The limit of 6 connections is in the web view, see Task 7
a_stream_ends_with_the_server()                          // a stop within the grace time, with streams open
a_link_that_isnt_http_is_not_opened()                    // file:, javascript:, x-apple…:, and one with a line break
a_file_that_would_run_is_not_opened()                    // .command, .app, .terminal, .pkg, .scpt, .workflow, a script, a file marked as a program, and each of them inside a zip or disk image: "Show in Finder" only
no_call_can_put_words_into_a_terminal()                  // goes through every WindowOp and OwnerOp
a_copy_that_can_only_be_looked_at_changes_nothing()      // every changing Op and OwnerOp, by key of owner and crew
```

- [ ] **Step 2: Run them.** Expected: failures.
- [ ] **Step 3: Implement.** The stream is `text/event-stream` from axum's `Sse` with `KeepAlive` every 15 seconds. The page reads it with `fetch`, because the browser's `EventSource` can't send the key. The policy: `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'sha256-38RhXrc7EdReTKsOm23ZPOCUgniTUUcjky8QOOrQx6o='; img-src 'self' blob: data:; media-src blob:; font-src 'self'; connect-src 'self'; worker-src 'self'; frame-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`. `media-src blob:` is for films and sound, which are fetched with the key and played from memory (Task 14). The checksum is that of the one small `<style>` that React Aria adds; a browser test fails if a new version needs another. The policy goes with every file, because a worker follows the one of its own file. The web files are built in with `rust-embed` behind the feature `pages`; without it `GET /` says how to build them, so that Rust alone still builds and tests.
- [ ] **Step 4: `Desk` for tests:** `StandIn`, which writes down what it was asked and gives prepared answers. `nonlinear-server --window-for-tests` prints an address with a key for a test copy, and refuses any other folder.
- [ ] **Step 5: Run the tests.** Expected: 14 passed.
- [ ] **Step 6: Commit.** `git commit -m "server: give the window a door of its own and live updates"`

---

### Task 7: The app

The link for `non` has one fixed place, `~/.local/bin/non`. Keep the line to copy for another shell. No location picker is offered.

**Files:** Create: `crates/app/`. Modify: `crates/core/src/home.rs`, `crates/non/src/client.rs` (the everyday folder), `deny.toml`, `ci.yml`. Test: `crates/app/src/start_tests.rs`, `crates/core/tests/home.rs`

**Interfaces — Produces:** `Home::everyday() -> Result<Home, CoreError>`, behind the feature `everyday`, which only a release build of `crates/app` turns on; `start::look(home) -> Start` with `enum Start { Go, New, NoDatabase { has: Vec<What> }, Problem { words: String, ways_out: Vec<WayOut> } }`.

- [ ] **Step 1: Write the failing tests:** `everyday()` isn't there in a debug build, and there it refuses as before; a folder with files or backups but no database gives `NoDatabase`, never an empty start; each refusal of the safe start becomes a `Problem` with its words and the buttons that fit; the usual port taken gives a free one, and `non` finds it; `non` without `NONLINEAR_HOME` uses the everyday folder; two starts at once give one app.
- [ ] **Step 2: Implement the start,** in this order: one copy only (single-instance; the second start shows the window of the first), look at the folder, safe start, server, window. The window opens within 1 second with 5,000 issues. If anything before the window fails, `problem.html` is shown, which comes with the app and needs no server.
- [ ] **Step 3: Every window is built in one place,** with what the trial showed to be needed, and a test that no other place builds one:
  - `incognito(true)`: the web view opens 6 connections to one address for all windows together, so with a stream in each the sixth window stops every other call. Private windows don't share them.
  - `background_throttling(Disabled)`, which needs macOS 14 (`minimumSystemVersion`): else a window that is hidden stands still after about 8 minutes, one that is covered from the start at once, and then it wakes only for a moment every 4 minutes.
  - `disable_drag_drop_handler()`: else the page can't be dragged on.
  - the key by `initialization_script`, in the main frame only, and only if `location.origin` is ours.
  - `on_new_window` always answers `Deny`: `Allow` ends the whole app. `on_navigation` lets nothing through but our own address. `on_permission_request` answers no.
  - no command of our own and no channel of Tauri's (`Channel`), and a test that searches `crates/app` for both. Reading a channel's data is the one call that no right of Tauri's stops. Whatever needs the Mac goes through the server and `Desk`.
  - no handler of our own for a page whose process died: Tauri loads it anew by itself. Neither `devUrl` nor `frontendDist` ever holds our address.
- [ ] **Step 4: Implement the rest:** the red button hides the window, and the process goes on; the menu bar icon shows how many things wait for the owner, and has Open, New issue, Waiting on you, Quit; Quit asks first if agents hold claims ("3 agents are working. They can go on, but Nonlinear can't answer them until you open it again."), and because Tauri isn't asked at `⌘Q`, the app adds `applicationShouldTerminate:` itself, as the trial did; links leave through `Desk::open_link`; every other address and every new window is refused; the window's place is remembered; start at login is off until the owner says yes; `non` comes inside the app, and the first start offers to put a link to it at `~/.local/bin/non`, showing the exact path.
- [ ] **Step 5: The folder goes away while it runs:** the server ends as in 1a, the window shows the words, and "Try again" starts everything anew. From the moment it stops, the old server answers no call with yes: unlike `nonlinear-server`, the program lives on, and what it said yes to could be lost.
- [ ] **Step 6: Try by hand, and write down each:** open, close, open from the Dock, from the menu bar and from Spotlight; `⌘Q`; log out and in; sleep for 10 minutes; pull out a disk with the data folder; two starts at once; an agent that signs on from a folder in Documents, on the Desktop and in iCloud Drive, where the Mac may ask the owner or refuse the app; the first start on an empty Mac user's folder (`HOME` set to a scratch folder).
- [ ] **Step 7: Commit.** `git commit -m "app: add the Mac app"`

---

### Task 8: Web: the foundations

**Files:** Create: `web/src/{wire,store,theme,icons,parts}/`, `web/src/keys.ts`, `web/src/screens/shell/`, `web/fonts/`, `web/tests/helpers.ts`. Modify: `crates/wire` (ts-rs behind the feature `types`)

**Interfaces — Produces:**

```ts
// store
call<T>(op: Op): Promise<T>                      // throws Refused { message, detail, changed? }
useRows(filter: Filter): IssueRow[]              // stays current by itself
edit(edits: Edit[]): Promise<void>               // shows the new values at once, takes them back if refused
useBasics(): Basics;  usePref<T>(key: string, fallback: T): [T, (v: T) => void]
// theme: every color and font by its job
--side --panel --card --well --ink --mut --line --sel --acc --onacc --soft --prog --rev --check --done --stuck --ask
--ko (what lies behind an icon or a mark)
--font-app --font-head --font-side --font-list --font-docs --font-button --font-code
// parts
Icon, StatusMark, PriorityMark, Portrait, FlagMark, Ago, Button, Menu, Dialog, Field, Picker, Toast, Empty, Markdown, BothValues
```

- [ ] **Step 1: The types.** `cargo test -p nonlinear-wire --features types` writes `web/src/wire/`. They are committed, and a check fails if they are out of date. Numbers are `number`.
- [ ] **Step 2: Themes.** Bring the eight palettes over from `T` in `docs/mockups/kit.py` (`merg` becomes `check`). A test holds 4.5 to 1 for the pairs in `check_contrast()`. Light, dark, or as the Mac is.
- [ ] **Step 3: Fonts.** The files come from each font's own release, unchanged, with its licence and a checksum: Atkinson Hyperlegible Next (the default), Inter, Lexend, Nunito, Literata, Shantell Sans, JetBrains Mono and Atkinson Hyperlegible Mono. In 1b only `--font-app` can be chosen; the others follow it.
- [ ] **Step 4: Icons, marks and portraits** from `kit.py`, as components, the pencil set. Portraits are named for what they show.
- [ ] **Step 5: The store,** test first. Everything that goes to the server or comes from it goes through one object, `interface Carrier { call, changes, file }`, and a lint rule forbids `fetch` anywhere else. The phone gets another carrier in stage 2, and every screen stays as it is.

```ts
"a change by an agent shows without a reload"
"an edit shows at once and is taken back with a word if it is refused"
"both values are shown when the field has moved on"
"after a break the window asks from the last number it saw"        // stream cut 20 times during 500 changes: same as a fresh load
"after too many changes it loads everything anew"
"a server that is gone shows a bar with the time, keeps what is on the screen, changes nothing, and comes back by itself"
"what would change something is grey meanwhile, and says why; values stay readable and don't open; a new issue can still be begun"
"what was typed while the server was gone is saved as soon as it is back, and until then the window says that only it has it"
"times such as '4 minutes ago' move on without a call"             // from the clock, never by adding up ticks: out of sight they come late
"the key is in no address, no storage and no global after the start"
```

- [ ] **Step 6: The shell:** sidebar, header and content as drawn, resizable; addresses for every screen, so that back, forward and a second window work; the sidebar shows only what exists, and has two places for news, "Waiting on you" and "Inbox"; at its bottom stand "Usage and stats", "Crew and accounts" and "Preferences"; the bar for test copies; toasts of our own, read out politely by VoiceOver, because React Aria's are marked unstable.
- [ ] **Step 7: Markdown:** `react-markdown` with `remark-gfm`; no HTML; links go out through the server; pictures from elsewhere are links; an issue ID becomes a link with its title; text from outside has its mark.
- [ ] **Step 8: Helpers for every screen's tests:** a browser context of its own for each window, as in the app, or the seventh doesn't load; no error in the console; a real `nonlinear-server` with a test copy, filled by the core's bench; `asAgent("agent-a")`; a11y check (`@axe-core/playwright`, plus a snapshot of the accessibility tree); each screen at 1440 × 900 and 960 × 640, light and dark, and once with Lexend, checked for text that is cut off.
- [ ] **Step 9: Commit** in the steps above. Last: `git commit -m "web: add the shell of the window"`

---

**For Tasks 9 to 18b.** Each has a drawing the owner said yes to. Each ends with: its Playwright file and the helper checks of Task 8 passing; the screen used in the real app, by mouse and by keyboard alone, with a picture in the pull request; its row in `docs/linear-parity.md` set to done; a commit named `web: add <the screen>`.

### Task 9: List and board

**Files:** Create: `web/src/screens/issues/`, `crates/wire/src/view.rs` (`Filter` and `View`, so that `non` can use saved views in stage 4). Test: `web/tests/issues.spec.ts`, `web/src/screens/issues/arrange.test.ts`

**Interfaces — Produces:** `arrange(rows, view: View, today): Group[]`, a pure function (`today` is given to it, or "overdue" would make it look at the clock); `View = { filter: Filter, groupBy, sortBy, show: string[], finished: "none" | "2 weeks" | "all", layout: "list" | "board" }`, kept as the preference `view.<place>` and in the address.

- [ ] **Step 1: Write the failing tests for `arrange`:** every filter by itself and two together (status, who has it, owner, priority, label, project, area, type, due, flag, "is not", "has none"); grouping by status, who has it, project, priority, label group, area, parent; sorting by hand, priority, updated, created, due, title; Stuck as a group of its own at the top of a list, while on a board a stuck issue stays in its column with a red edge; the same rows always give the same order.
- [ ] **Step 2: Write the failing browser tests:**

```ts
"a board with 5,000 issues opens within a second and drags smoothly"   // no frame over 32 ms while dragging, measured
"a drag of less than 6 pixels is a click"
"a card moves with the keyboard, and VoiceOver is told where it is"
"dragging an issue somebody has asks first"          // only where its claim would end, not to In review; the question hangs on the card and says who has it: "Move it, end the claim", "Leave it"
"a card that an agent moves while you drag it doesn't jump out of your hand"
"twenty issues change together, and one undo takes it back"
"search inside the view narrows what is shown, and one press looks for the same word everywhere"
```

- [ ] **Step 3: Implement** as drawn. Done is a narrow column that opens. Several at once: `X`, shift-click, or `⌘A`, with a bar for status, priority, label, project, owner, trash, which says who has one of them before anything changes. Moving them to another team is behind "…" in the bar, and moves all of them or none. The `Display` menu has no switch for flags: they always show.

### Task 10: The issue page

**Files:** Create: `web/src/screens/issue/`. Test: `web/tests/issue.spec.ts`

- [ ] **Step 1: Write the failing tests:** title and description are edited in place, saved on leaving the field, and never lost if the window closes meanwhile; two people edit the description: both texts are shown, and nothing is thrown away: what was there is in the history, and what the owner wrote is kept as a draft if theirs isn't taken; "Done means" lines are added, moved, reworded and ticked, each with its proof or "without proof"; an open question stands on top and is answered right there, and an issue that needs the owner's check has Accept and Send back, both with the parts of Task 12; a stuck one says why, and "It isn't stuck any more" can be undone; an answer alone doesn't end that, and the line says that the agent hears it at its next step; if both texts of a description are shown, there is a third way beside the two, "Put both in, and I'll tidy it up", and neither answer is picked by `Enter` alone; the panel changes each field, and an unknown one can't be typed; relations, sub-issues and parent, each added and taken away in the window's own words (Blocks, Is blocked by, Belongs to for the parent, Is the same as, Has to do with), with "Take it away" in the menu of each; who has it, since when, how long ago heard, with "End claim" and "Give it to…"; handoffs, questions, comments and history in one timeline, newest last, text from outside marked; comments can be edited and trashed; "Copy as Markdown" gives the text of `non view`; time spent.
- [ ] **Step 2: Implement** as drawn. "Second opinion" and "Pause" come in stages 5 and 6 and don't show.

### Task 11: New issue, search, and the keyboard

**Files:** Create: `web/src/screens/{new,find,command}/`, `crates/core/src/drafts.rs`. Test: `web/tests/{new,find,command}.spec.ts`

- [ ] **Step 1: Write the failing tests:** likely duplicates show while the title is typed, and one press opens them; a draft survives closing the window, the app and a crash, there can be several, and the owner's text that wasn't taken because somebody else's was kept is among them and opens that issue with both texts; a draft that is thrown away can be put back as long as the word about it shows; `⌘Enter` creates, with "Create another"; the last team and project are remembered; search finds by number, word, comment, fact and file name, with the place where it was found; `⌘K` offers everything that the current screen can do, "Show the history" and the trash among it, and finds issues; every shortcut in `keys.ts` works, none is used twice in the same area (a list, an issue, later the canvas and the editor), `?` shows them all, and none fires while someone types.
- [ ] **Step 2: Implement.** Shortcuts are the ones that trackers share: `C` new, `/` search, `J` `K` and arrows, `Enter`, `Esc`, `X`, `S` status, `P` priority, `L` label, `A` who, `⌘Z` undo, `G` then a letter to go somewhere (`W` Waiting on you, `I` Inbox, `M` My issues, `A` All issues, `C` Crew and accounts; what comes after `G` is an area of its own). Drafts are in the database (`prefs`, key `draft.<uuid>`), so they are in the backups too.

### Task 12: Waiting on you, inbox, flags, and notices on the Mac

**Files:** Create: `crates/core/src/inbox.rs`, `web/src/screens/{waiting,inbox}/`. Modify: `asks.rs`, `claims.rs`, `proof.rs`, `notices.rs`, `0001_init.sql`. Test: `crates/core/tests/inbox.rs`, `web/tests/{waiting,inbox}.spec.ts`

**Interfaces — Produces:** table `inbox(id INTEGER PRIMARY KEY AUTOINCREMENT, at, kind, issue_id, ask_id, event_id, read_at, done_at)`; `Store::inbox(filter, before, limit)`, `mark_read(ids | all)`; `enum InboxKind { Asked, Reported, Stuck, NeedsYourCheck, NeedsSomebody, FromNonlinear, SentBack, Finished, PullMerged }`.

- [ ] **Step 1: Write the failing core tests:** each kind is written in the same change as what it is about; the owner's own changes write none; a question that is answered marks its line done; five of the same kind about one issue within ten minutes are one line with a count; which kinds make a notice on the Mac is a preference, on for `Asked`, `Stuck`, `NeedsYourCheck`, `FromNonlinear`; an agent is told at its next command, once, when the owner commented on an issue that it has, when somebody else ended a claim of its, and when it was given an issue, with what to do now (for the last one: `non brief ID`).
  New: a choice can have an explanation, which is everything after its first line. For that `clean_choices` and `clean_pick` in `asks.rs` change, which compare the whole text today: the answer, the agent's pick and the comparison of two choices go by the first line only. A test picks by the first line, and `non help ask` shows a choice with an explanation.
- [ ] **Step 2: Write the failing browser tests:** answer by choice, with its explanation under it, by own words, and by keyboard alone; the agent's pick is marked; "That's not what I said" reopens a reported answer; a notice that closed itself doesn't look like an answer of the owner's; a notice of Nonlinear itself has its advice and no answer field; "Needs your check" shows the proof with Accept and Send back, and Accept without words sends "Accepted.", while sending back needs words; an answer that an agent passed on stands in a group of its own under "Waiting on you" and isn't in the number, because it needs none; what needs an answer or a check stands under "Waiting on you" only and never in the Inbox too, so nothing counts twice; the Inbox has "May need a look" before "Went well"; the numbers in the sidebar, on the icon and in the menu bar are the same; what came since the last visit stands at the top of the Inbox, under "While you were away", and moves down once the owner has seen it.
- [ ] **Step 3: Implement.** Tauri's plugin for notices puts a script into every page, can't tell whether the owner allowed notices, and uses an interface that Apple marks as outdated. The trial's app also has the Mac's own (`UNUserNotificationCenter`), about 70 lines. The owner has chosen the Mac's own (26 December). A notice on the Mac has the kind and the issue's title. Several within 30 seconds are one. While the window is in front, a toast takes its place. The Mac's Focus decides when it stays silent.

### Task 13: Teams, projects, shared brain, My issues

**Files:** Create: `web/src/screens/{team,project,brain,mine}/`. Modify: `crates/core/src/{brief,brain}.rs`, `0001_init.sql` (`brain` gets `last_used_by`). Test: `web/tests/{team,project,brain}.spec.ts`, `crates/core/tests/find.rs`

- [ ] **Step 1: Write the failing tests:** a team is added with its prefix, and the switcher at the top left goes from one to the other; its statuses are renamed, added, hidden and put in order, and what can't be hidden says why; its labels and groups are made, colored, joined and trashed, with the number of issues that wear them; how much proof each type of work needs is chosen in plain words; a project is made, changed, given a state, a priority, labels, a color and somebody who leads it, with a name of its own there if the owner likes, each change saved at once, and trashed with a list of what goes along; its settings open from the menu at its name; "How to work here" is edited and in the next brief; decisions, rules and what agents learned, each with its source, who used it last, "checked", "check again by" and trash; a decision made from an answer links to its question; an issue in two agents' briefs shows both; My issues is what the owner owns, flagged or filed, and what of it got done in the last 2 weeks, and has its line in the sidebar under Inbox.
- [ ] **Step 2: Implement** as drawn. A brief that holds a line of the shared brain sets `last_used_at` and `last_used_by` on it, both in one step. A project has the tabs Issues and Shared brain; the others come with their stage. See [One page, several plans](2026-12-28-one-page-several-plans.md) for the full Team settings, Project settings and project header layout (three proof levels, and "Who checks an agent's work" beside them, which Task 20 builds).

### Task 14: Files

**Files:** Create: `web/src/screens/files/`. Test: `web/tests/files.spec.ts`

- [ ] **Step 1: Write the failing tests:** drop, paste and choose, several at once, with progress and a way to stop; a file of 501 MB is refused before it is sent; a new version of the same name; pictures, PDF and text are shown, with every version; an SVG with a script and an HTML page are shown as text, and nothing in them runs; a text of 50 MB shows its first part and says so; "Save as…", "Open" (a copy) and "Show in Finder"; a file in the trash that proves something says so where it is the proof; a film and a sound play on their own page, in a check and in a comment, never by themselves, and their memory is given back when the page is left; one of more than 200 MB, or one that the web view can't play, says so and offers "Open it" if the server opens its kind (.mp4, .m4v and .mov among films), otherwise "Save as…" and "Show in Finder".
- [ ] **Step 2: Implement.** Files are fetched with the key and shown from memory. PDF.js in its legacy build with its worker from our own address, and with its folders `wasm`, `cmaps` and `iccs`, without which some pictures, Japanese text and right colors are missing. Its folder `standard_fonts` comes without the four Liberation fonts: they are under the GPL, and on a Mac it takes the Mac's own fonts and never asked for them. A test looks into the built app for them.

### Task 15: History, undo and trash

**Files:** Create: `web/src/screens/{history,trash}/`, `web/src/parts/both-values.tsx`. Test: `web/tests/{undo,trash}.spec.ts`

- [ ] **Step 1: Write the failing tests:** `⌘Z` takes back the last thing done in this window, and says what; an undo of an agent's change from the history; the history of everything, from the menu of All issues, is the same with the issue before each line and a filter by who did it; if it has moved on, both values are shown with "Keep what's there" and "Put back the old one", which sends back the mark that came with them (`shown`), so that if they are others by then the new ones are shown; what can't be undone says why; trashing an issue that somebody has names them; the trash lists what each thing holds, each with "Put back"; emptying shows every item with nothing ticked at first, removes only what the owner ticks, says until when backups still have it (worked out from the backups that are there), and needs the word `remove` typed. The trash has a line in the sidebar right above Preferences, without a number *(decided by the owner on 2026-12-28; until then it had none)*. It opens from `⌘K` and from the menu of All issues, too.
- [ ] **Step 2: Implement** as drawn.

### Task 16: Crew, AI accounts and hooks

For the agent form, show the price beside each model and the highlighted model’s details and link with `formatModelPrice` from [The list](2026-12-27-openrouter-and-other-services.md#the-list), Task 3.

**Files:** Create: `crates/server/src/{programs,hooks}.rs`, `web/src/screens/crew/`. Modify: `crates/non/src/run.rs`. Test: `crates/server/tests/{programs,hooks}.rs`, `web/tests/crew.spec.ts`

**Interfaces — Produces:** `Store::work_of(&self, crew: i64) -> Result<AgentWork, CoreError>` with `AgentWork { has: Vec<IssueRow>, checks: Vec<IssueRow>, owns: Vec<IssueRow>, lately: Vec<Lately>, waiting_on_you: u32, held_by: Vec<(String, String)> }` (`Lately { row, what: Done | LetGo | Checked | SentBack, at }`: what became of an issue in the last 24 hours; `held_by`: issue and session, so that a conversation knows its issue in 11c; it is for the owner only and not in `ClaimView`, which agents read too), and the part `<AgentWork crew={id} />`; `Program { name, path, version, signed_in: SignedIn }`, `enum SignedIn { Plan, PaidKey, No, Unknown(String) }`; `Account { label, program, folder: Option<PathBuf> }` in `settings`; `AccountView` gets `allowances: Option<KnownAllowances>` (defined in Task 18b; `None` until Task 18b fills it); `programs::look(&Account) -> Program`; `hooks::{show, add, take_away}(program) -> HookChange { file, before, after }`.

- [ ] **Step 1: Write the failing server tests,** with small stand-in programs: signed in, signed out, not there, hanging (3 seconds, then `Unknown`), an answer it doesn't know; the e-mail address in an answer is never passed on, logged or kept; an account with a folder of its own sets `CLAUDE_CONFIG_DIR` or `CODEX_HOME`, and nothing else; `non run` for a crew member uses its account; hooks are added to a file with other hooks without touching those, the file before is kept beside it, and taking them away gives back the same bytes; a file that isn't valid JSON is left alone, with a word.
- [ ] **Step 2: Implement `programs`.** Ask the programs themselves: `claude auth status` (JSON, exit 0 or 1), `codex login status`, `agy login --status` (Google's program for personal accounts since June 2026). `Sign in…` opens the program's own sign-in in Terminal (`claude auth login`, `codex login`, `agy login`). Anthropic forbids other apps to offer its sign-in themselves, so there is no form of ours, ever. Antigravity keeps one sign-in for the whole Mac, whatever folder it is given (Google's page on signing in; its issue 1610, open on 2026-12-26), so it can't have a second account here. Account folders are in `~/Library/Application Support/Nonlinear Accounts/`, outside the data folder and every backup, because the programs may keep sign-ins there. A plan that works with a key of its own (GLM) gets such a folder, and the owner puts the key into that program's own settings, following its maker's guide, which the page links to.
- [ ] **Step 3: Write the failing browser tests:** add a crew member with name, portrait (only faces that nobody has are offered), account, strengths and teams, its model family following from the account; the name rules of 1a in plain words; the crew list with who is on shift, what each has, and when it was last heard; "Show how to sign on" with the text to paste; the strip with an agent's work, 320 pixels wide wherever it stands, with a question to the owner at its top: a claim, a new status, a stuck issue and a merged pull request each show in it within a second, an issue that goes to another agent leaves it, a pull request goes to whoever has or last had its issue, with nothing to do it says so, and each line opens what it names; retire and bring back; a crew member whose account runs on a paid key has a warning, also in the form that adds one; an account counts as signed in with a plan only once the program itself says so, also after "Sign in…" for one that ran on a key; once Task 18b is in, each account on "AI accounts" shows each of its allowances as a line of its own (name, which models it is for if not all, what is left or "Not known", when it starts anew, and "Costs money" if it does), with the one that ends first on top and never an average.
- [ ] **Step 4: Implement.** The hook page shows the file, the exact lines and what they do, then asks. Codex runs a hook only after the owner has approved it (in its app Settings > Hooks, in its command `/hooks`), and says nothing until then. So the page names that place, waits for the first event from each program, and shows "No sign from Codex yet" until one comes. The Codex app and the `codex` command may have different settings folders; each gets its own line (`docs/notes/hooks-trial.md`). Crew, AI accounts and Hooks are a group in the settings' list at the left, under the pages of Preferences, as drawn in `SettingsToday` (the owner, 2026-12-28); see [One page, several plans](2026-12-28-one-page-several-plans.md).
- [ ] **Step 5 (owner):** Add the hooks for one real program on this Mac, and open one session. If it is `claude -p`: its first line must say `apiKeySource: none`, which means that it runs on the plan.

### Task 17: First start, backups, looking inside, preferences

**Files:** Create: `crates/server/src/look.rs`, `web/src/screens/{welcome,backups,preferences}/`. Modify: `crates/app/src/{start,windows}.rs`, `crates/core/src/backup_*.rs`. Test: `crates/server/tests/look.rs`, `web/tests/backups.spec.ts`

**Interfaces — Produces:** `look::open(snapshot, copy: CopyKind) -> Result<Looked, CoreError>`: a second server in the same process, on its own port, with its own folder and window, that can only be looked at. **1c uses the same for "Practice".**

- [ ] **Step 1: Write the failing tests:** the first start asks for the owner's name, one team, a second backup folder, AI accounts and the first crew member, each on a page of its own, all but the first of which can be left for later, and ends on the board; if the app can't tell that iCloud Drive is on, "Another folder" is picked beforehand; looking inside opens a second window with its bar, and nothing in it can be changed; closing that window ends its server and takes its folder away; agents never find it; putting a backup back makes a backup first, moves the present folder aside as `Nonlinear before <date>`, and starts from the restored one, in which every claim has ended with a handoff ("Nonlinear went back to the backup of …"), because the agents did more since then than it knows, and each of them is told so at its next command; the question before it counts what the backup doesn't have (new issues, comments, other changes, from the events after its last one) and says how many agents are at work; cut off at any moment, the next start has one whole folder or the other; `.restoring-…` left by a crash is shown with its size and can be taken away; the second folder is chosen, checked, and warned about if it is on the same disk; a failed backup names the real cause, also a linked database; a second disk that is unplugged every day is told once its newest copy is over a day old, not each day.
- [ ] **Step 2: Implement.** Preferences has three pages: General (the owner's name, start at login, which notices, `non`'s place), Appearance (theme, light or dark, the app's font, row height) and Backups. The whole Appearance page is stage 4. They stand in a list at the left, together with the pages of Task 16 (Crew, AI accounts, Hooks), as drawn in `SettingsToday` (the owner, 2026-12-28); see [One page, several plans](2026-12-28-one-page-several-plans.md).

### Task 18: The basic GitHub link

**Files:** Create: `crates/server/src/github.rs`, `crates/core/src/pulls.rs`, `web/src/screens/github/`. Add a numbered migration and its `FROZEN` entry. Test: `crates/core/tests/pulls.rs`, `crates/server/tests/github.rs`, `web/tests/github.spec.ts`

**Interfaces — Produces:** tables `pull_requests(id, repo, number, title, branch, state CHECK(state IN ('draft','open','merged','closed')), url, updated_at, UNIQUE(repo, number))` and `issue_pulls(issue_id, pull_id, PRIMARY KEY)`; `Store::saw_pulls(&self, repo: &str, seen: &[SeenPull]) -> Result<Vec<Moved>, CoreError>`; `IssueRow` gets `pulls: Vec<PullMark>`, which the strip with an agent's work shows too, each under its issue. Here it says whether a pull request is a draft, open, merged or closed; the lines about its checks and comments, which the drawing has, come with stage 3.

- [ ] **Step 1: Write the failing core tests:**

```rust
an_id_in_the_branch_or_title_links()                // tst-12-…, TST-12, (TST-12); not TST-123 for TST-12, not XTST-12
fixes_in_the_description_links_and_a_mention_doesnt()  // fix, fixes, fixed, close(s|d), resolve(s|d)
opened_is_in_review()                               // and a draft isn't
merged_with_enough_proof_is_done_and_without_needs_a_check()   // each proof level
closed_without_merging_goes_back()                  // to In progress if claimed, else To do
two_pull_requests_must_both_merge()
merged_into_another_branch_isnt_merged()            // only the repository's default branch counts
an_old_id_after_a_move_still_links()
what_the_owner_did_since_isnt_undone()              // moved back by hand after the merge: stays
seeing_the_same_twice_changes_nothing()
titles_from_github_are_outside_text()
```

- [ ] **Step 2: Write the failing server tests,** with a stand-in `gh`: not there; not signed in (exit 4): one notice, not one a minute; no internet: silent, tried again; a limit reached: waits as long as GitHub says; 300 pull requests on several pages; a repository that is gone or renamed.
- [ ] **Step 3: Implement.** Once a minute for each repository, with one call: `gh api "repos/OWNER/NAME/pulls?state=all&sort=updated&direction=desc&per_page=50"`, going on to the next page only while it is newer than what was seen last. That is 60 calls an hour for a repository, of 5,000. When a repository is linked, only its open pull requests and those that change from then on count. Never call `gh auth status` in the background: it may renew the sign-in. Stage 3 replaces this call by one question that also brings checks and reviews, so `SeenPull` is made to grow.
- [ ] **Step 4: The screen:** a team's repositories, chosen from `gh repo list`, with the time of the last look.

---

### Task 18b: Usage and stats

*(Asked for by the owner on 2026-12-26: "stats both for the AI subscriptions usage and stuff, and also for work that happens in nonlinear".)*
*(Updated on 2026-12-28: leave room for a third tab `API keys` between `AI plans` and `Work` once at least one API key exists; see [One page, several plans](2026-12-28-one-page-several-plans.md).)*

**What your usage would have cost at API prices** *(the owner, on 2026-12-31: "on the "stats" screen, do we show the API cost of users' token spend as well as the number of tokens? Both overall and per platform? And viewable for different periods of time? So users can see how far their usage is really taking them" Shown the same evening and approved: "Love all of that for usage and stats!!")*

**AI plans.** Keep the page in `Usage`. At the head show two separate amounts, for example "At API prices: $1,200. Spent with keys: $118.40, $2.80 of it estimated." Use "Included in your plan" for plan usage, "Spent with keys" for counted and estimated key charges and "At API prices" for what the plan tokens would have cost. Never add them or call the difference savings. The little i says "What the same tokens would cost with an API key. You didn't pay this."

- "Tokens / At API prices" changes the total, daily bars, daily table and breakdown together. Keep the "At API prices" column in both views, by agent, program, account, model and issue. Above the bars group accounts by platform in a table with Account, Tokens, At API prices and Your plan. Offer "Add price…" or a monthly price the owner can press to edit. Ask once per account what the plan costs a month. It’s optional. Never guess. Compare whole months or prorate the monthly price for the days in each month shown. Show the monthly price and an approximate multiple, without printing a prorated dollar amount.
- Offer "7 days", "30 days", "90 days", "All", "This month", "Last month" and "Custom". Compare with the immediately preceding period of equal length. Keep the period and custom dates in the address so reopening a tab or pin restores them.
- In `crates/core/src/token_sums.rs`, calculate `would_have_cost` by day and group as well as overall. Count readable Claude and Codex session files and what chats on keys report directly, each once in its own total. Say "Not counted" and why for other programs. Price "Read again" separately at its lower rate. Keep it out of the daily count of new tokens.
- In `crates/core/src/prices.rs` keep dated prices from each company’s own page. Alongside Anthropic add OpenAI, Google, xAI, Moonshot, DeepSeek, Z.ai and Meta. For missing models use OpenRouter’s public list, labeled "by OpenRouter's list". Use the price in effect on each day, with its source and date. Without one, keep the tokens, show "No price known" in the row and name the missing model beside the known subtotal. Never count an unknown price as zero.

**Drawings and tests.** `UsageIssues` uses the same dates, sum, switch and price column as By agent. Check every grouping against the same totals. `UsageAtPrices` (also Dark and Small), `UsageAtPricesPlan` and `UsageAtPricesMonth`. Test `each_group_uses_the_days_prices_including_reads_from_cache` across a rate change, fallback and missing price, `switching_units_keeps_every_group_in_step_with_the_days`, `a_pinned_period_compares_the_same_number_of_days` and `a_plan_price_is_optional_and_only_the_days_shown_count`.

**Files:** Create: `crates/server/src/usage/{mod,allowances,tokens}.rs`, `crates/core/src/stats.rs`, `web/src/screens/usage/`. Add a numbered migration and its `FROZEN` entry. Test: `crates/server/tests/usage.rs`, `crates/core/tests/stats.rs`, `web/tests/usage.spec.ts`

**Interfaces — Produces:** updates `limit_readings` in a new numbered migration to hold `(account, name, models, left_kind, left_value, left_of, left_note, window_minutes, starts_anew, holds, costs_money, at)` and keeps `token_days(run, day, model, input, output, cache_read, cache_write, PRIMARY KEY(run, day, model))`, both saved in one transaction (`without_history`) without an event, the exception that `AGENTS.md` names for readings; `allowances::ask(&Account, now: Ms) -> KnownAllowances` (returning `AllowanceLeft::NotKnown(NotKnownWhy::NoAnswer(reason))` if asking fails or can't be read, and `NotKnown(NotTold)` if the company doesn't tell); `Store::save_allowances` and `Store::known_allowances`; pure helpers in `crates/wire/src/usage.rs`: `ForModels::covers(model, family, free) -> bool`, `room_for_time_left(&Allowance, now) -> Option<f64>` (share left divided by share of the window left, so windows of five hours, a week and a month compare cleanly), `may_begin(allowances, model, family, free, share, paid_on, now) -> MayBegin` (one check and ranking score for every stage), and `runs_out(readings, now) -> Option<Ms>`; `Store::work_stats(from: Ms, to: Ms, team: Option<&str>) -> Result<WorkStats, CoreError>`, where each number carries the issues behind it.

**One type for what every account and key has left** (in `crates/wire/src/usage.rs`, taking the place of `Limit`, `LimitView` and `KnownLimits`, and separate from `carry::CarrierAllowance` (called `Allowance` until "Where it runs", Task 1b), which is for a carrier's daily limits). Every later plan refers to this type and to `may_begin`:

```rust
pub struct Allowance {
    pub name: String,                     // plain words, such as "Gemini, five hours" or "This week, all models"
    pub models: ForModels,                // which models this allowance is for
    pub left: AllowanceLeft,              // what is left if the company says so; never a guess
    pub window: Option<u32>,              // window length in minutes, if it is a window (such as 300 or 10_080)
    pub starts_anew: Option<Ms>,          // when it starts anew, if the company says so
    pub holds: AllowanceHolds,            // `Together`: holds at the same time; `After`: fallback after a `Together` limit has no room
    pub costs_money: bool,                // true for paid credits, fast mode, overage and API keys
    pub runs_out: Option<Ms>,             // at the recent pace, only if before `starts_anew`
}
pub enum AllowanceHolds {
    Together,                             // plan limits (five hours, week, single-model) and a key's limits: all covering ones must pass
    After,                                // paid credits, overage or fallback: used only after a `Together` limit has no room, never an extra limit on it
}
pub enum ForModels {
    All,                                  // every model this account or key can run
    Families(Vec<String>),                // model families as reported, such as Gemini, or Anthropic and OpenAI
    Named(Vec<String>),                   // specific models by the names the program reports
    Free,                                 // only models that cost nothing, such as OpenRouter's free models
}
pub enum AllowanceLeft {
    Percent(f64),                         // share left, 0 to 100; 0 means used up
    Money { left: u64, of: Option<u64> }, // millionths of a dollar; `of` is the limit or credit, if any
    Requests { left: u32, of: u32 },      // requests left out of a count
    NotKnown(NotKnownWhy),                // always shown as "Not known", never a guess
}
pub enum NotKnownWhy {
    NotTold,                              // this company doesn't tell other programs how much is left
    NoAnswer(String),                     // asking failed, timed out, unknown form, or reading is stale
}
pub struct KnownAllowances {
    pub at: Ms,
    pub allowances: Vec<Allowance>,       // each as its own line; tightest (ending first) on top, `After` / paid after included, "Not known" last
}
pub enum MayBegin {
    Yes { tightest: Allowance, score: Option<f64>, costs_money: bool },   // all covering `Together` limits passed (or `After` fallback with `paid_on`); `score` is the lowest `room_for_time_left` among the passed ones
    NoRoom { allowance: String, left: AllowanceLeft, starts_anew: Option<Ms> },
    WouldCost { allowance: String, starts_anew: Option<Ms> },             // no included `Together` limit has room, a covering paid allowance does, and `paid_on` is false
    NotTold,                                                              // all covering allowances are `NotKnown(NotTold)`: stays eligible after known ones, never a guess
    NoAnswer(String),                                                     // a covering reading failed or is stale
}
pub fn may_begin(allowances: &[Allowance], model: &str, family: &str, free: bool, share: u8, paid_on: bool, now: Ms) -> MayBegin
```

`may_begin` keeps two questions apart. **First ("may this begin now?"):** take the covering included `AllowanceHolds::Together` allowances (`!costs_money`). Every one of them must pass `share` by itself (`Percent(left)` needs `left > (100 - share) as f64`, so at `share = 80` a window with 10 % left fails even if it resets in a minute; `Money` and `Requests` need `left > 0` and within `share`). An `After` allowance is never an extra limit while included `Together` limits pass. If any included `Together` limit fails `share`, fall back to covering `AllowanceHolds::After` allowances: with `paid_on: true` and a passing paid `After` allowance, return `Yes { .., costs_money: true }`; with `paid_on: false` and a passing paid `After` allowance, return `WouldCost { allowance, starts_anew }` naming the failing included limit; otherwise return `NoRoom { allowance, left, starts_anew }`. If no included `Together` covers the model (as on an API key), check covering `Together` paid allowances the same way (requiring `paid_on: true`, else `WouldCost`). **Only then ("which has the most room?"):** among the covering allowances that passed, take the lowest `room_for_time_left` as `score` (and that allowance as `tightest`) to stand for this account.

**What was tried on 2026-12-26.** All three programs say by themselves how much is used, in about 2 seconds, without a model being asked: `claude -p "/usage" --output-format stream-json --verbose` (`num_turns` 0, no tokens; the text is made for people), `codex app-server` with `account/rateLimits/read` (`usedPercent`, `windowDurationMins`, `resetsAt`, `credits`), `agy usage --json` (`remaining_fraction`, `window`, `reset_time`). Another account of the same program: the same call with its `CLAUDE_CONFIG_DIR` or `CODEX_HOME`. **Tokens** are counted from the programs' own session files on this Mac, the way [ccusage](https://github.com/ccusage/ccusage) does it (MIT, in Rust since 2026). Other tools (CodexBar, MIT) also read sign-ins and browser cookies to get more; we don't.

**Read on 2026-12-28 (Google's pages).** On 26 December `agy usage --json` was tried; Google's page (`antigravity.google/docs/plans`, read on 28 December 2026) names `agy usage --output-format json`. A short trial at the beginning of this task settles which flag the installed `agy` takes, and the stand-in in the tests below uses the one that the trial finds. Without asking a model, Antigravity says how much is left and when it starts anew for two separate allowances: one for Gemini's models and another for Anthropic's and OpenAI's, each with five hours and a week (`AllowanceHolds::Together`, `costs_money: false`). In the Gemini app and on its website there is a separate allowance for a person only, with no way for programs that Google names. Google AI plans also bring two other allowances covered in later plans: an extra monthly allowance in seven other programs on Google AI Ultra (trial until 9 January 2027, size not told, Google may read and learn from what is sent there; see `2026-12-27-openrouter-and-other-services.md`), and $40 or $100 a month in credit for API keys after putting in a little money of one's own (see `2026-12-27-api-keys-and-cloud-agents.md`). Claude and Codex likewise report five-hour, weekly and any single-model windows (`AllowanceHolds::Together`, `costs_money: false`), plus paid credits where reported (`AllowanceHolds::After`, `costs_money: true`).

- [ ] **Step 1: Settle `agy`'s usage flag and how to use ccusage.** Check once which flag the installed `agy` takes (`--json` as tried on 26 December, or `--output-format json` as Google's page names on 28 December) and write it down for the stand-in below. ccusage's crates aren't on crates.io. Try in this order, and write down why: its adapters for Claude and Codex as a git dependency on one fixed commit; its program beside ours, called with `--offline --json` (that also switches off its daily usage ping); only then a reader of our own. Whatever ships carries its licence. The build must not need the internet for prices.
- [ ] **Step 2: Write the failing server tests,** with small stand-in programs and made-up session files: each answer as seen in the trial and in Google's pages, including Antigravity's four `AllowanceHolds::Together` allowances using the `agy usage` flag found in Step 1 (Gemini five hours and week, Anthropic and OpenAI five hours and week), Claude's and Codex's five-hour, weekly, single-model (`AllowanceHolds::Together`, `costs_money: false`) and paid-credit entries (`AllowanceHolds::After`, `costs_money: true`); a `used` above 100 clamped to `Percent(0.0)` (used up), a missing window, a limit that is new to us (shown with the name it came with and `ForModels::All`); a company that never tells returns `NotKnown(NotTold)`; a text that has changed its form returns `NotKnown(NoAnswer)` ("Claude answered in a way Nonlinear doesn't know yet", never a wrong number or a guess); not there, signed out, hanging (5 seconds); an answer that did use a model (`num_turns` above 0) stops the asking at once and says so; no e-mail address, name or account number is passed on, logged or kept; asking leaves no session behind; asked at most every 10 minutes for each account, and only while the page is open or an agent is on shift; only lines with numbers are read from session files, and no word of a conversation reaches the database, a log or an error; 2 GB of session files are counted without the window waiting, and the second time only what is new; counting tokens is off until the owner turns it on, and the page says what is read.
- [ ] **Step 3: Write the failing core tests:** `ForModels::covers` for all four variants; `may_begin` keeping the two questions apart: (a) five hours at 10 % left with 1 minute to go (`room_for_time_left` = 30) and week at 90 % left with 5 days to go (~1.26) at `share = 80` returns `NoRoom` naming five hours (work does not begin), (b) the reverse: week used up (0 % left) and five hours fresh (100 % left) returns `NoRoom` naming the week, (c) when all covering `Together` limits pass, `score` is the lowest `room_for_time_left` among them so two accounts order cleanly across five-hour, weekly and monthly windows, (d) `Together` vs `After`: an empty paid `After` allowance never blocks passing included `Together` limits, while a used-up included `Together` limit (even with another `Together` limit fresh) returns `WouldCost` when `paid_on: false` and `Yes { costs_money: true, .. }` when `paid_on: true`, and `NoRoom` when no `After` has room; ordering `KnownAllowances` so the tightest allowance (ending first) stands on top, never an average, `After` / paid after included, and `NotKnown` last; `runs_out` on `AllowanceLeft::Percent` with a steady pace, a pause, a reset in between, and too few readings (then it says nothing); finished and new for each day, over midnight and the change to summer time; from claimed to done with several claims by several agents; how long something waited for the owner; checks that passed the first time or were sent back; an undone "done" doesn't count; what an issue took, by the sessions that held its claim, and by time where one session had several.
- [ ] **Step 4: Write the failing browser tests:** on both "Usage and stats" and "AI accounts", each allowance of an account stands as a line of its own (plain name, which models it is for if not all, what is left in words or "Not known" with never a guess, when it starts anew, and "Costs money" if `costs_money` is true), ordered with the one that ends first on top and never hidden behind an average; when one allowance on an account is used up while another has room (such as Gemini vs Anthropic and OpenAI in Antigravity), only that allowance is marked used up and not the account; every bar has its number in words; "At this speed it runs out today around 3 PM" only when it does before `starts_anew`; an account that didn't answer says "Not known" and what to do; the two totals stay separate and the i explains "At API prices"; each number of "Work" opens the issues behind it; agents stand in the crew's order, without a ranking; a table with the same numbers beside each chart; light and dark, 960 and 1440 wide.
- [ ] **Step 5: Implement** as drawn. Stage 5 uses the same readings for "Resting" and "Pause new claims".

---

### Task 19: Prove it

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 13 gives this proof real numbers: megabytes, percent of a processor when nothing happens, and gigabytes written in a day.*

The five "It works when" points from section 2.12, in the real app.

**Files:** Create: `web/tests/proof.spec.ts`, `docs/notes/stage-1b-results.md`

- [ ] **Step 1: Ten windows** side by side: 200 changes by `non` and by hand, each seen in all of them within 1 second, also in those that are hidden or covered for 20 minutes. Print the slowest.
- [ ] **Step 2: 5,000 issues:** the app opens on the board within 1 second, measured from the click to the first cards, 10 times; dragging has no frame over 32 ms; the same with 20,000, written down, not required.
- [ ] **Step 3 (owner): Without a manual.** On a test copy: make an issue, find an old one, move one, answer a question, undo something, look at a file. An agent watches where the owner stops, and says nothing. Each stop is a finding.
- [ ] **Step 4: Keyboard and VoiceOver:** every screen done from start to end with the keyboard alone, and once by an agent that only gets the accessibility tree, not the picture. **(owner)** The board, an issue and Waiting on you with VoiceOver.
- [ ] **Step 5: Widest font, smallest window:** Lexend at 960 × 640 and with the Mac's larger text: no text cut off on any screen, by a check that measures, and by eye.
- [ ] **Step 6: A long day:** the app runs for 8 hours with 10 agents' programs going through `non`, two sleeps and one unplugged disk. Memory at the end is no more than 1.5 times that after the first hour.
- [ ] **Step 7: Write the results,** also what was not tested: other Macs, older macOS.
- [ ] **Step 8: Commit.** `git commit -m "docs: record what stage 1b proved"`

---

### Task 20: First real use

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 28, Step 3, has three to five people try the board alone right after this.*

From here on there is work in the database that must not be lost.

**Files:** Modify: `crates/core/src/{store,migrations,cut_off}.rs`, a new numbered migration and its `FROZEN` entry, for "Who checks an agent's work" `crates/core/src/{proof,views,rows,team_settings,edit_rules,changes}.rs`, `crates/wire/src/rows.rs` and the team's page "Proof", `AGENTS.md`, `README.md`. Test: `crates/core/tests/{upgrade,proof}.rs`

- [ ] **Step 1: Write the failing tests for upgrades,** with a second migration that exists only in tests: a copy is made first, one, however often the upgrade fails; foreign keys are off during it and checked after it (`foreign_key_check`), as SQLite's documentation asks; cut off at any point, the next start has the old version or the new one; a warning about a missing log is told even if the upgrade is refused; an older app refuses a newer database in plain words; the rename of the copy is on the disk before the upgrade begins.
- [ ] **Step 2: Implement them.** First the one change of a table that is still owed: the old team switch goes, and the table `who_checks(team_id, project_id, type, issues, pulls, PRIMARY KEY(team_id, project_id, type))` comes, for the one setting **"Who checks an agent's work"** on the team's page "Proof". It has four choices: **Another kind of model** (`other_kind`, at first; if none is on shift, any other agent), Any other agent (`any_other`), Only me (`owner`) and Nobody (`nobody`: "'Done' then only means that an agent said so."). **It goes for finished issues and for pull requests alike.** The differences table keeps separate choices for pull requests (`pulls`; none: the same as `issues`). The ordered list under "Review before pull requests" comes later, in 6d, Task 49. **It is set for a team. A project can have another choice, and so can a type of work, and the nearest counts:** the type in this project, the project, the type in the team, the team. `project_id` 0 means the whole team, and `type` `*` all types. The one place that decides it is `proof::who_checks(team, project, type, What::{Issue, Pull}) -> (WhoChecks, From)`, and the page says where it comes from. For finished issues it counts at the level "Another agent" alone: at "Checks" the checks have to pass, and at "You" it is you. What was 1 is `other_kind`, and what was 0 is `owner`, because that is what `proof.rs` does with it today. **Tests before it:** `each_of_the_four_decides_who_may_take_a_check`; `nobody_lets_the_agents_own_word_be_enough_only_at_the_level_another_agent`; `only_me_sends_it_to_the_owner`; `the_nearest_choice_counts` (all four places, with and without each); `pull_requests_go_by_the_same_choice_until_they_have_their_own`; `only_the_owner_changes_it`. Leave `0001_init.sql` frozen, including its comment. Test the new checksum too.
- [ ] **Step 3: One name for one file:** `wire::SERVER_FILE` everywhere.
- [ ] **Step 4 (owner):** Build the release app, open it, choose a second backup folder off the Mac, add the crew that builds Nonlinear.
- [ ] **Step 5: Bring over the whole build,** so that Nonlinear follows its own construction from here on (the owner asked for this twice). Not only the open work: **every task of every plan** in `docs/superpowers/plans/` that isn't merged yet becomes an issue.
  - Each stage is a project, with its goal as the description. Each task is an issue of it. "Done means" comes from what the task tests and what it ends with, one line for each. "Is blocked by" comes from what a task or a stage waits for.
  - What only the owner can decide in a plan becomes a question to the owner on the issue that needs it first, with the plan's own recommendation as one of the answers.
  - Nonlinear's open work from GitHub's issues, and what the notes of 1a and 1b call "later", comes along in the same way. Close those on GitHub, with a link to nowhere private.
  - **The projects come first, and the owner makes them,** because only the owner can: 45 today. `--projects` prints the list, and the owner pastes it into "Add a project" and presses the button. [The first day](../../notes/the-first-day.md) says each step. The script finds each one by its exact name, in the test copy as in the real one, and if one is missing it names it and stops before it adds anything.
  - **The script works as one of the crew,** never as the owner: an agent of the owner's choosing that is on shift. So the issues and questions are that agent's, it may edit them because it filed them, and `non ask` takes them (the owner can't ask themselves something).
  - A small script reads the plans and calls `non create`, `non edit` and `non ask`, nothing else. It has a dry run that only prints. It says which line of which plan an issue comes from, and running it again adds nothing twice. **It is run in a test copy first,** and the owner looks at the board there before it runs in the real one.
  - From then on the issue is what counts for the state of a task, and the plan for how it is done. `README.md` in that folder says so.
- [ ] **Step 6: Put a backup back** into another folder on the same day, and compare.
- [x] **Step 7: `AGENTS.md`:** how an agent finds its work with `non`, and that the real folder is only ever touched through it.
- [ ] **The guide:** the articles for the screens of this stage are Task 6 of [the guide](2026-12-29-the-guide.md). They are written from Task 19 on, so that the "?" in each screen's top bar has something to say at the first real use, or right after it. From then on a screen brings its article when it is built.
- [ ] **Step 8: Commit.** `git commit -m "core, docs: close the first version of the tables and use Nonlinear for its own work"`

---

## What this plan leaves for later

The phone, a summary by project at the top of the Inbox, priority inbox and "Notices at night" (2). Checks, reviews and "ready to merge" (3). Own colors, a font for each part, more icon sets, other views (4). Rooms, resting and pausing (5). The full editor (7). Restarting by itself after a crash (13, Task 3b), and an app that opens on other people's Macs without a warning, which needs a paid Apple account and so another way.
