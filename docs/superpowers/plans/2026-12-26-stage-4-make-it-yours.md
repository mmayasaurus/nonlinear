# Stage 4: make it yours. Short design and implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner decides how Nonlinear looks and how it shows the work: own colors that stay readable, a font for each part, three icon sets, four more ways to see the same issues, views and fields of their own, and a way in from any app on the Mac.

**Architecture:** Nothing here is a second truth. A look is a set of values for the color and font names that 1b already uses. A view is a filter plus a layout over the same rows: every layout gets its rows from 1b's `arrange` and changes them through 1b's `edit`, which takes many issues at once, each with its own values. The core learns a few new things (start dates, snooze, own fields, saved views with favorites and reactions, looks with their fonts), and every rule about them lives there. The Mac parts stay behind 1b's `Desk`, so the page still can't reach the Mac.

**Tech Stack:** as in 1b, and: colorjs.io 0.7, @xyflow/react 13.1 (React Flow), @dagrejs/dagre 3.1, emojibase-data 18, global-hotkey 0.11, skrifa 0.50.

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, sections 1.9, 1.10, 2.1, 2.5, 2.11 and 2.13 (stage 4). It builds on `2026-12-26-stage-1b-the-window.md`, mainly its Tasks 3, 4, 5, 7, 8, 9 and 12, and on lane E in `README.md` beside this file. The look: `docs/mockups/more.py` (Appearance) and `kit.py`. Features: the rows marked 4 in `docs/linear-parity.md`.

**In plain words, for the owner:** you get the Appearance page you were shown. You can change any color, and Nonlinear tells you if something gets hard to read and can fix it for you. Each part of the app can have its own font, also one you add yourself. You can see your issues on a calendar, in a table, on a timeline, and on a map that shows what waits for what. You can keep views you like, add fields of your own, and put an issue away until a date. From any app on your Mac, one key combination opens a small window where you write down a new issue or find an old one.

## The short design
### What you get, and how it works
1. **Looks.** A *look* is everything on the Appearance page together: theme, light or dark, row height, icons, seven fonts, own colors. Own colors are kept for each theme and for light and dark apart. Trying another theme and coming back brings them back. (In the drawing, choosing a theme throws them away. We don't do that.) A look can be saved under a name.
2. **The readability check.** It uses the international rule for text, a contrast of at least 4.5 to 1, not rounded (WCAG 2.2, 1.4.3, `w3.org/TR/WCAG22`). It looks at all 38 pairs in `check_contrast()` in `kit.py`; the drawing looks at 14. "Fix it for me" changes only the text and marks that can't be read, keeps their hue, and moves them as little as possible. Only if that isn't enough does it move the backgrounds, and then it says so.
3. **Four more layouts** beside list and board: calendar, table, timeline, map. Filter, grouping and sorting stay as they are when you switch.
4. **Own fields.** Text, number, date, yes or no, one choice, several choices, link. They show on the issue, in filters, in the table, in briefs and in `non`.
5. **Snooze.** An issue is out of sight until a date, or until something happens on it. Its status stays what it was.
6. **Saved views and favorites** in the sidebar, favorites in folders. **Tabs** in the window, each with its own way back. **Reactions** on issues and comments.
7. **On the Mac:** the menu bar icon lists what waits for you, and a key combination opens the small window over any app.

### Every view with 5,000 issues
| View | What is drawn | What keeps it quick |
|---|---|---|
| Table | about 40 rows, and only the columns in sight | React Aria's `TableLayout` draws only what is visible, both ways (`react-aria.adobe.com/Virtualizer`) |
| Calendar | at most 6 weeks, 4 issues a day, then "12 more" | Issues are sorted into days once; the list of issues without a date draws only what is visible |
| Timeline | about 40 rows with one bar each | As the table. The bar's place is plain arithmetic |
| Map | only issues that wait for others or are waited for, at most 500 in one piece | The places are worked out beside the page, in a *worker*, so the window never stands still. "4,100 issues have no links" is said, not drawn |

### Open choices
| Choice | Ways, and what each costs | Pick |
|---|---|---|
| Which color rule | **WCAG 2.2:** a standard, and easy to test; criticized, above all for dark themes (`colorjs.io/docs/contrast`). **APCA:** newer; not part of WCAG 2.2, and its own package has a licence that isn't on our list | WCAG, as in 1b |
| Choosing a color | The browser's own color field: nothing to build, but it would need a trial in the Mac's web view. **React Aria's ColorPicker:** an area, a slider and a field for `#rrggbb`, made of parts we already use | React Aria |
| Font files | Any kind: needs a way to unpack each. **TTF and OTF:** what font sites hand out, and we can read weight and name | TTF and OTF, up to 20 MB |
| Timeline shows | Projects only, as Linear's does (`linear.app/docs/timeline`): simple. **Projects with their issues inside:** more to draw, but agents' work happens in issues | Both, issues folded in |
| Length of the longest chain (the "critical path") | Estimates: come in 9a. Planned days: wrong while most issues have no dates. **Steps:** always true | Steps, with a switch to planned days |
| Tabs | The Mac's own window tabs: each is a window with a page of its own in memory. **Our own:** one page, more to build, can be pinned, and can be tested in a browser | Our own |
| Menu bar | **A plain Mac menu** that opens the right place: light, works with VoiceOver. A small window to answer in: a second page, and a slip of the hand is an answer | The menu |
| The key combination | Tauri's plugin 2.4 (`v2.tauri.app/plugin/global-shortcut`): documented, but it is built on global-hotkey 0.8, which says "done" even when the keys never arrive. **global-hotkey 0.11** itself, from the same people: says "taken" more often (its changelog, 0.10) | global-hotkey, and the owner presses it once to prove it |

**Pieces that exist already,** looked at on 2026-12-26 (versions and licences from the npm registry and crates.io). A piece has to have a free licence, load nothing from the internet, work under 1b's page policy (`style-src 'self'`: no styles added by code) and work with the keyboard alone.

| Piece | Take or leave |
|---|---|
| elkjs 0.12 (places for a map) | Leave: EPL-2.0 or GPL-3.0, neither is on our list |
| @dagrejs/dagre 3.1.5 (the same) | **Take.** MIT, released this month. Slow on big graphs: 175 ms for 500 issues, 3 s for 1,441, measured by a contributor (its pull request 554, not merged). So: pieces of at most 500, in a worker |
| d3-dag 2.0 (the same) | Second choice. MIT, takes dagre's calls. By its own page its "fast" setting is about 4 times quicker than dagre and its normal one 2 times slower. The trial measures it too |
| React Flow 13.1 (moving about on a map) | **Take.** MIT. Every box can be reached by keyboard and comes into view (`reactflow.dev/learn/advanced-use/accessibility`). It asks for its small credit to stay visible, so it stays |
| FullCalendar 7.2, react-big-calendar 1.20, Schedule-X 4.9 | Leave. All MIT. FullCalendar adds its styles by code (documented for version 6), and its accessibility page says nothing about dragging by keyboard. A month is 42 boxes, and 1b already drags between lists with React Aria |
| AG Grid Community 37 | Leave. MIT, and editing in cells is free. But it is 26 MB unpacked, adds its styles by code unless told otherwise, and has a look and keys of its own beside ours |
| TanStack Table 9.3 | Leave. MIT. It sorts, filters and groups, which `arrange` does |
| SVAR React Gantt 2.8, Frappe Gantt 1.4, vis-timeline 8.8 | Leave. All free at the core. SVAR's free part has no grouping, no tasks without dates and no today line; those cost money. Frappe and vis-timeline draw into an element of their own, outside React, so parts, keys and pickers would be built twice |
| Frimousse 0.4 (emoji picker) | Leave: gets its data from the internet unless told otherwise. React Aria shows a picker with emojibase-data (MIT), one file of which we ship |

### What it won't do
- It never refuses a color. It warns, and the warning itself is always drawn in readable colors.
- It doesn't guess when something will be finished, and moves no dates by itself.
- Saved views aren't shared with other people (9f). "Shared" means: your agents can list a view by its name, and you can copy it as text. The phone gets your look, your fonts and snooze, but not the four new layouts. Views and favorites from Linear stay in the practice copy's records; they aren't translated.
- The small window never reads what is marked in another app. That would need the Mac's strongest permission.

## What only the owner can decide
1. **The drawings** of table, calendar, timeline, map and the smaller pieces (Task 1). Each is built only after your yes.
2. **May agents fill in your own fields?** Recommended: yes, with a switch on each field, but never over a value you set yourself. *If you say nothing: that.*
3. **Should a snoozed issue come back early when something happens on it?** Recommended: yes, with a line in the inbox that says why. *If you say nothing: yes.*
4. **The key combination.** Recommended: `⇧⌥⌘N`. It isn't in Apple's list of Mac shortcuts (`support.apple.com/102650`). *If you say nothing: it stays off.*
5. **Titles in the menu bar's list?** Somebody looking over your shoulder could read them once the menu is open. Recommended: yes, with a switch to show only the number. *If you say nothing: titles.*

Nothing in this stage opens a new way to the internet, costs anything or starts an agent, so nothing needs a separate yes before it goes live. Once your phone is in, your look and your fonts reach it through stage 2's door, sealed like everything else.

## Global Constraints
Those of 1b, and:

- **A look can't lock the owner out.** The Appearance page's own warning and buttons use the built-in theme's colors, and the Mac's menu has "Use the built-in look".
- **Font files never enter the repository,** and are kept, backed up and put in the trash like every file. Beside "Add a font file" it says: "Only add fonts you may use."
- **Tables change only by new numbered files.** The number is given when the pull request is merged (rule 3 in `README.md`). Below they are called `NNNN_….sql`.
- **A reaction is never an answer, a proof or a permission.** Agents see it as what it is.
- **What goes from the app to the page** is one of a fixed list of words, or an address made of IDs. Never text.
- **Nothing asks for Accessibility, Input Monitoring or "System & App Protection Override"** (its name since macOS 27.3, Apple's release notes). If something seems to need it, stop and ask the owner.
- New pinned versions: colorjs.io `0.7.1`, @xyflow/react `13.1.0`, @dagrejs/dagre `3.1.5`, emojibase-data `18.0.0` (all MIT), global-hotkey `0.11.0`, skrifa `0.50.0` (both MIT or Apache-2.0). `@internationalized/date` (Apache-2.0) comes with React Aria.

## Review Focus
1. **Colors where nothing can be read,** such as a white page beside a black sidebar, or a middle gray. "Fix it for me" ends, and ends readable. Pinned in Task 7.
2. **A font file that is broken, huge or not a font,** and one that is in use when it is put in the trash. The app stays readable. Pinned in Tasks 6 and 8.
3. **Many things changed at once,** some of which moved on meanwhile: 12 issues dragged to another week while an agent finishes one. All or none, and it is named. Pinned in Tasks 3 and 11.
4. **An agent that takes a snoozed issue, or fills in a field the owner has set.** It is told plainly, exit 2, and isn't held up. Pinned in Tasks 3 and 4.
5. **The key combination while the Mac shows something in full screen,** the disk is gone, or another app has the keys. What was typed is never lost. Pinned in Tasks 2 and 16.

## File Structure
```
crates/wire/src/      view.rs (Filter, View, SavedView)  fields.rs  looks.rs
crates/core/src/      snooze.rs own_fields.rs views_saved.rs view_filter.rs favorites.rs reactions.rs looks.rs fonts.rs
crates/core/src/migrations/  NNNN_plans.sql NNNN_looks.sql NNNN_own_fields.sql NNNN_views.sql
crates/server/src/    fonts.rs tabs.rs
crates/app/src/       hotkey.rs quick.rs waiting_menu.rs        crates/non/src/  own_fields.rs
web/src/theme/        pairs.ts derive.ts fix.ts look.ts
web/src/icons/        ink.ts (one drawing, three inks)
web/src/screens/      appearance/ table/ calendar/ timeline/ map/ views/ fields/ tabs/ quick/
web/src/screens/issues/cases.json   one list of filter cases, read by Rust and by TypeScript
docs/notes/stage-4-trial.md, docs/notes/stage-4-results.md
```

## What can run side by side
```
1 drawings ───────────────┐ (each screen waits for its own drawing only)
2 trial ──────────────────┤
3 plans ─ 6 looks ─ 4 own fields ─ 5 views, favorites, reactions      one after another: all change the tables
7 colors ─ 8 Appearance (after 6)
          9 screens for 4 and 5 ·  10 table (after 4)  ·  11 calendar  ·  12 timeline  ·  13 map (after 3)
14 tabs ─ 15 menu bar ─ 16 small window                                all change the app's menu
                                                                      ──▶ 17 prove it
```

**Who builds what:** one *core builder* (3, 6, 4, 5), one *look builder* (7, 8), one or two *view builders* (9 to 13), one *Mac builder* (2, 14 to 16). Together with the other stages never more than four at once.

**What doesn't wait for 1b's end:** Task 1 at any time; Task 7 after 1b's Task 8; the pure functions of 11, 12 and 13 after 1b's Task 9. The core tasks wait for 1b's Task 20, because from then on tables change by numbered files.

**Beside stages 2 and 3 and the canvas.** Checked against the first versions of their three plans on 2026-12-26; check again before starting.

| Shared place | Who else touches it | How |
|---|---|---|
| `migrations/`, `core/src/{rows,store}.rs`, `wire/src/{rows,call}.rs`, the generated `web/src/wire/` | 2, 3, canvas | One open pull request with a table change at a time, over all stages. The generated files are made again, never merged by hand |
| `screens/issues/` with `arrange.ts` | 3 (its marks on cards, and four filters such as "Ready to merge") | Task 5 adds own fields to the filters in `wire`, so it goes in before stage 3's screens or after them. Otherwise this stage changes only the switch between layouts. The phone has screens of its own |
| `screens/{shell,issue,inbox,preferences}/`, `parts/`, `keys.ts`, `core/src/inbox.rs` | 2 (following, quiet hours, its Tasks 4 and 11), canvas (its entry in the sidebar) | Tasks 3, 9 and 14 go in before or after stage 2's Tasks 4 and 11, never beside them |
| `core/src/{claims,next,files}.rs`, `non/src/{args,commands,mcp}.rs`, `help.txt` | 3 (pausing, `start`, `pr`, the old command), canvas (its commands, the list of files in use) | Task 3 and stage 3's pausing one after the other. New commands in files of their own, one line each in the list |
| `app/src/{menu,windows}.rs`, `server/src/desk.rs`; `wire/src/phone.rs`, `core/src/{phone_copy,phone_mail}.rs`, `web/src/phone/` | canvas; 2 | Additions only. Task 6's Step 3 waits until 2 has merged them |
| `theme/`, `icons/`, `appearance/` | nobody | Free at any time |
| `docs/mockups/*.py`, `package-lock.json`, `Cargo.lock`, `linear-parity.md` | all | Small, own pull request, first come |

### Task 1: Correct this plan, and draw what isn't drawn yet
**Files:** Modify: this plan, `docs/mockups/*.py`, `docs/mockups/project/`
- [ ] **Step 1: Read this plan against the code as it is by then, and correct it.** Also against the plans of stages 2, 3 and 8. Names that 1b chose win over names here.
- [ ] **Step 2: Bring the Appearance drawing up to date:** "Needs a check" instead of "Needs proof", all 38 pairs, saved looks as tiles, own colors that survive a change of theme, a font of one's own, "Use the built-in look".
- [ ] **Step 3: Draw with the pieces in `kit.py`,** Fleece light and dark, at 1440 × 900 and 960 × 640: table with a cell being edited and columns being chosen; calendar as month and week, with the list of issues without a date and "12 more"; timeline at three zooms, with a project open and one folded, an issue without a start and one that is late; map with the longest chain, a piece that was too big, and an issue from another team; saved view and favorites with a folder in the sidebar; own fields in a team's settings and on an issue; snooze; reactions; tabs with two pinned; the menu bar's menu; the small window empty, finding and done; choosing the key combination; each empty state.
- [ ] **Step 4:** `check_contrast()` and a look at both sizes, as in 1b.
- [ ] **Step 5 (owner):** Say yes or no to each, in four groups: looks; table and calendar; timeline and map; the rest. Decide the five points above.
- [ ] **Step 6: Commit.** `git commit -m "docs: draw the views and pages of stage 4"`

### Task 2: Try what no documentation says
**Files:** Create: `docs/notes/stage-4-trial.md`. Trial code stays in the scratch folder.
- [ ] **Step 1: Try each in a throwaway Tauri app and write down what happens:**

| Question | If it doesn't work |
|---|---|
| On a fresh Mac user: does `⇧⌥⌘N` arrive with another app in front, without the Mac asking for anything? (We found no Apple page that says. Two write-ups from 2026 report that signing up for keys works without a permission on macOS 15 and 27.2, but nobody pressed them there.) Also while a password field has the cursor | The menu bar's "New issue" only |
| Does global-hotkey 0.11 work inside Tauri's own loop, made on the main thread as its page asks? | Tauri's plugin, with the same "press it once" |
| Keys that another app holds: what does the call say, and who gets them? | The "press it once" check decides, not the call |
| A window with `always_on_top`, `decorations(false)`, `visible_on_all_workspaces`: does it show over another app in full screen, with the cursor in its field? | tauri-nspanel 2.1 (MIT or Apache-2.0); else it opens on the desktop |
| After it closes, is the app from before in front again, with our main window open or hidden, with `AppHandle::hide` or without? How long from the keys to a blinking cursor, and how much memory does the hidden page hold? | Our app stays in front, and the notes say so; make the page at each use |
| A font from bytes (`new FontFace(name, bytes)`) under `font-src 'self'`; a broken one; one of 20 MB | Serve fonts at an address with a one-time name |
| React Aria's Table in a `Virtualizer` with 5,000 rows and 25 columns: the first column stays in place, widths can be changed, a field opens in a cell, VoiceOver reads it | TanStack Virtual for the rows; the first column scrolls along |
| 43 lists that can be dragged between (a month and the side list) by mouse and keyboard | A date field on `D` for the keyboard |
| dagre in a worker under `worker-src 'self'`: 100, 500 and 1,000 issues, each way of `ranker`; the same with d3-dag's "fast". React Flow with 500 boxes under `style-src 'self'`: does it look right, move smoothly and complain about nothing? | The quicker one; if both are too slow, pieces of 200. For React Flow: our own SVG with d3-zoom (ISC) |
| Does a menu bar menu that is open survive being replaced (`TrayIcon::set_menu`)? | Replace it only while it is closed |
| `⌘W`, `⌘T`, `⇧⌘T`, `⌃Tab`: menu or page? Does `WebviewWindow::eval` reach a page under `script-src 'self'`? | All in the Mac's menu; the page hears of it through 1b's live stream |

- [ ] **Step 2: Commit.** `git commit -m "docs: record what the trial for stage 4 showed"`

### Task 3: Core: start dates, snooze, and rows that know what they wait for
**Files:** Create: `crates/core/src/snooze.rs`, `NNNN_plans.sql`. Modify: `crates/core/src/{rows,edit,claims,next,inbox,views,brief_parts}.rs`, `crates/wire/src/{rows,call}.rs`. Test: `crates/core/tests/plans.rs`
**Interfaces — Produces:** `issues` gets `starts_on TEXT` and `snoozed_until INTEGER`. `IssueRow` gets `starts_on: Option<String>`, `began_at: Option<Ms>` (the first claim to work on it), `snoozed_until: Option<Ms>`, `blocked_by: Vec<String>` (every blocker that isn't in the trash, finished ones too). `Field::StartsOn` now also fits issues. `OwnerOp::Snooze { ids: Vec<String>, until: Option<Ms>, end_claim: bool }`. `InboxKind::Woke`.
- [ ] **Step 1: Write the failing tests:**
```rust
nothing_is_due_before_it_starts()                      // issues and projects; also when only one of the two changes
twelve_issues_with_different_dates_move_together_or_not_at_all()   // each has its own `from`; the 7th moved on: none changed, it is named
a_row_names_all_it_waits_for()                         // also from another team, and finished ones
a_snoozed_issue_isnt_offered_by_next()
claiming_a_snoozed_issue_is_refused_with_the_day()     // exit 2, "Put away until Monday, 4 January"; --anyway takes it and wakes it
snoozing_an_issue_somebody_has_is_refused_unless_the_claim_ends()   // end_claim: true ends it with a handoff
its_open_question_stays_in_waiting_on_you();  only_the_owner_snoozes();  snoozing_changes_no_status_and_can_be_undone()
it_wakes_at_its_time_and_after_a_sleep_of_the_mac()    // by the test clock, at the next tick; one inbox line
it_wakes_early_with_the_reason()                       // a comment by somebody else, an answer, a file, a pull request that opens or merges
five_thousand_rows_still_come_in_under_150_ms()        // with 3,000 links
```
- [ ] **Step 2: Implement.** Waking is a change of its own with an event, made by `tick`, so every window hears of it. "Tomorrow morning" is 8:00 in the Mac's time zone, worked out by the window; the core only gets a time.
- [ ] **Step 3: Run the tests.** Expected: 12 passed, and all earlier ones. **Commit.** `git commit -m "core: add start dates and snooze, and say what an issue waits for"`

### Task 4: Core and `non`: fields of the owner's own
**Files:** Create: `crates/core/src/own_fields.rs`, `crates/wire/src/fields.rs`, `crates/non/src/own_fields.rs`, `NNNN_own_fields.sql`. Modify: `rows.rs`, `edit.rs`, `issues.rs`, `views.rs`, `brief_parts.rs`, `search.rs`, `trash.rs`, `crates/non/src/{args,commands,show,mcp}.rs`. Test: `crates/core/tests/own_fields.rs`, `crates/non/tests/own_fields.rs`

**Interfaces — Produces:**
```rust
pub enum FieldKind { Text, Number, Date, YesNo, OneOf, SomeOf, Link }
pub struct OwnField { pub id: i64, pub team: Option<String>, pub name: String, pub kind: FieldKind, pub choices: Vec<OwnChoice>,
  pub agents_may_set: bool, pub position: i64 }              // team None: every team. OwnChoice { id, name, color, position }
Field::Own(i64)                                              // in `edit`; SomeOf takes {"add": [...], "remove": [...]}, as labels do
What::OwnField(i64);  OwnerOp::AddOwnField(NewOwnField);  TrashKind::OwnField;  Part::Fields;  Basics.fields: Vec<OwnField>
Op::Fields { team: Option<String> };  Op::SetField { id: String, field: String, value: Option<String> }   // by name, as typed; None empties it
IssueRow.fields: BTreeMap<String, Value>                     // the field's number -> its value; empty ones are left out
ListFilter.fields: Vec<(String, String)>;  NewIssue.fields: Vec<(String, String)>
// tables: own_fields, own_choices, issue_fields(issue_id, field_id, value, author), issue_choices(issue_id, choice_id, author)
```
Commands: `non fields`, `non set TST-12 "Size" "Large"`, `non set TST-12 "Size" --clear`, `non create … --field "Size=Large"`, `non list --field "Size=Large"` (several: all must fit). The same as tools in `non mcp`.
- [ ] **Step 1: Write the failing tests:**
```rust
each_kind_takes_what_fits_and_says_what_does()         // table: 7 kinds; a wrong choice lists the right ones; a link is http or https
a_name_is_used_once_for_a_team_and_for_all_teams()     // capitals don't matter; no "=" in a name
an_agent_sets_a_field_on_an_issue_nobody_else_has()   // no claim needed; another agent's claim: exit 2, naming them
an_agent_never_sets_over_the_owners_value()            // exit 2: "The owner set Size to Large. If that's wrong, ask them."
an_agent_sees_the_fields_in_view_and_in_the_brief()    // only those with a value; `non fields` shows the rest
a_field_closed_to_agents_is_read_only_for_them();  two_agents_adding_choices_both_stay()
a_choice_in_the_trash_leaves_the_field_empty_and_comes_back();  a_field_keeps_its_kind()   // another kind is a new field
words_in_text_fields_are_found_by_search();  undo_and_history_know_own_fields_by_name()
moving_to_a_team_without_the_field_keeps_the_value()   // hidden there, back when it returns
rows_with_five_fields_each_come_in_under_150_ms()
```
- [ ] **Step 2: Implement, run, commit.** Expected: 13 passed. `git commit -m "core, non: add fields of the owner's own"`

### Task 5: Core and `non`: saved views, favorites, reactions
**Files:** Create: `crates/core/src/{views_saved,view_filter,favorites,reactions}.rs`, `NNNN_views.sql`, `web/src/screens/issues/cases.json`. Modify: `crates/wire/src/view.rs`, `trash.rs`, `views.rs`, `crates/non/src/{args,show}.rs`, `web/src/screens/issues/arrange.ts`. Test: `crates/core/tests/{saved_views,favorites,reactions}.rs`
**Interfaces — Produces:** `Filter` and `View` are in `wire` since 1b's Task 9. `View` gets `layout: "list" | "board" | "table" | "calendar" | "timeline" | "map"`, `columns: [{ id, width }]`, `zoom`, `measure: "steps" | "days"`, `snoozed: "hide" | "show" | "only"`; filters, `groupBy` (one choice, yes or no) and `sortBy` take own fields. `SavedView { id, name, icon, color, team, project, view, position }`. `fits(row: &IssueRow, filter: &Filter, today: Date) -> bool`. `ListFilter.view: Option<String>`. `FavoriteKind { Issue, Project, View, Label, Crew }`, folders one level deep. `OwnerOp::{SaveView, Favorite, FavoriteFolder, React, TakeBackReaction}`; `reactions(id, issue_id, comment_id, author, emoji, at, taken_back_at)`. `Part::Views`; `Basics` gets `views` and `favorites`.
- [ ] **Step 1: Write the failing tests:** `rust_and_typescript_agree_on_every_case` (60 cases or more: rows, filter, today, and the IDs that fit; read by cargo test and by vitest); `a_view_that_says_today_moves_with_the_day`; `an_agent_lists_a_saved_view_by_name` (`non list --view "Ready to check"`; only teams it may work in; an unknown name lists the names); `a_view_whose_label_is_in_the_trash_says_so`, and shows what the rest finds; `a_view_from_a_newer_version_is_shown_and_never_saved_over`; `a_favorite_of_something_in_the_trash_hides_and_comes_back`; `a_folder_that_is_taken_away_leaves_its_favorites`; `one_reaction_of_a_kind_for_each_person`, and again takes it back; `a_reaction_answers_nothing` (a thumbs-up on a question or a check: still open; view and comments say who reacted); `only_an_emoji_is_a_reaction` (at most 40 bytes, no letters, digits, spaces or controls; joined ones such as a family pass).
- [ ] **Step 2: Implement, run, commit.** Expected: 10 passed. Only the owner reacts in this stage; agents see it. `git commit -m "core, non: add saved views, favorites and reactions"`

### Task 6: Core and server: looks and font files
**Files:** Create: `crates/core/src/{looks,fonts}.rs`, `crates/wire/src/looks.rs`, `crates/server/src/fonts.rs`, `NNNN_looks.sql`. Modify: `crates/core/src/{files,backup_files,trash,prefs}.rs`, and for Step 3 `crates/wire/src/phone.rs`, `crates/core/src/{phone_copy,phone_mail}.rs`, `web/src/phone/`. Test: `crates/core/tests/looks.rs`, `crates/server/tests/fonts.rs`

**Interfaces — Produces:**
```rust
pub struct Look { pub v: u32, pub theme: String, pub mode: Mode, pub rows: RowHeight, pub icons: IconSet,
  pub fonts: BTreeMap<Job, FontRef>, pub own: BTreeMap<String, Own> }     // own: theme -> { light, dark }, each name -> "#rrggbb"
pub enum Job { App, Head, Side, List, Docs, Button, Code }                // the seven of 1b; one that is missing follows App, Code its own
pub enum FontRef { Built(String), Mac, Own(i64) }                         // OwnFont { id, name, files: Vec<FontFile> }
pub struct FontFile { pub sha: String, pub weight: (u16, u16), pub italic: bool }   // a variable font has a range
OwnerOp::{SetLook(Look), SaveLook { name, look }, AddFont { sha, file_name }};  TrashKind::{Look, Font};  Part::Looks;  GET /v1/fonts/{sha}, with the key
```
- [ ] **Step 1: Write the failing tests:** 1b's single preferences (theme, light or dark, the app's font, row height) become a `Look` with nothing lost; a color that isn't `#rrggbb`, an unknown name or an unknown job is refused; name, weight and slant are read from the file with skrifa, and files of one family become one font; a WOFF file, a collection (`.ttc`), a text file and a font of 21 MB are refused in plain words, before anything is kept; **a font's file is in every backup and survives the clearing of files that were never attached** (1b's `files_in_use` answers for both; fonts are added there); a font that a look uses can go in the trash, and the look says so; an agent can neither add a font nor change a look; a backup put back brings look and fonts along.
- [ ] **Step 2: Implement, run.** A change of the look is one event for each pause of half a second, not for each step of a slider.
- [ ] **Step 3: The phone's part of this stage,** once stage 2 is in (its plan leaves it to this one): the look is in `Whole` and `Step`; a font file up to 6 MB is fetched with `Want`, as a picture is, and kept there; for a bigger one the phone takes a built-in font and says so; `PhoneOp::Snooze`, and what is snoozed is out of sight there too. Tests: `the_look_comes_along_and_a_font_over_6_mb_doesnt`, `an_issue_is_snoozed_from_the_phone`, `a_snooze_whose_time_is_over_when_the_mac_gets_it_changes_nothing`.
- [ ] **Step 4: Commit.** `git commit -m "core, server: keep looks and the owner's fonts"`

### Task 7: Web: colors that can be read
**Files:** Create: `web/src/theme/{pairs,derive,fix}.ts`. Test: `web/src/theme/fix.test.ts`
**Interfaces — Produces:** `PAIRS: [text, surface][]`, the 38 of `check_contrast()`, used by 1b's test too; `derive(theme, own): Colors` (all 17 names and `--ko`, by the rules of `vals()` in the drawing); `unread(colors): { pair, contrast }[]`; `fix(theme, own): { own: Own, moved: Name[], surfaces: boolean }`. Pure functions.

How `fix` works, because it isn't obvious. Tried on 2026-12-26 with a throwaway script: 3,000 random sets, and all 256 grays as page, light and dark, came out with all 38 pairs readable. The page moved in a third of the random sets, by 0.13 in lightness at most, and fixing twice changed nothing. (A simpler rule, which moved only lightness and never the page, failed for 23 of 400 sets.)
1. List the pairs under 4.5, measured on the rounded `#rrggbb`.
2. For each *text* color in the list, and no other: keep its hue, and take the lightness nearest to the present one, up or down in steps of 0.005 in OKLCH, at which all its pairs pass. Lower its strength (chroma) only as far as the screen's colors need.
3. If a text color finds none, the surfaces lie too far apart, or the page is too near the middle between black and white. Mix every other surface, also the derived ones, a tenth of the way toward `--panel` (and all the way when rounding would stop it), and go back to 2. From the sixth round on, `--panel` itself also moves by 0.01 in lightness, away from a luminance of 0.18.
4. `--onacc` follows the accent: a changed accent gets `#000000` or `#ffffff`, whichever reads better. The drawing's `#14181c` leaves an accent such as `#7a7a7a` with no readable text.
- [ ] **Step 1: Write the failing tests:**
```ts
"the eight built-in palettes pass, and fix changes nothing in them"
"any colors at all come out readable"                      // 2,000 random sets for the 9 colors: unread(...) is empty; one fix takes under 50 ms
"a readable color that was chosen by hand stays exactly as it was"
"a fixed color keeps its hue"                              // within 3 degrees, if enough color is left to have one
"a white page beside a black sidebar"  "every gray as page"  "text in the color of the page"   // `surfaces` says whether a background moved
"4.499 is not enough"                                      // never rounded
"fixing twice is fixing once"
"light and dark never touch each other"
"every text on every surface in the app is one of PAIRS"   // axe's contrast rule on 1b's screens, with four random fixed looks
```
- [ ] **Step 2: Implement, run, commit.** `git commit -m "web: check that colors can be read, and mend them"`

### Task 8: Web: the Appearance page, fonts and icon sets
**Files:** Create: `web/src/screens/appearance/`, `web/src/theme/look.ts`, `web/src/icons/ink.ts`. Modify: `web/src/theme/fonts.ts`, `web/src/icons/`, 1b's Preferences (it links here). Test: `web/tests/appearance.spec.ts`
- [ ] **Step 1: Write the failing tests:** each of the 9 colors is changed by mouse, by keyboard and by typing `#rrggbb`, and shows at once in this window and within a second in another; the note says which color is hard to read and on what; "Fix it for me" shows what it changed, and one undo takes it back; another theme and back keeps the own colors; "Back to the theme" is one step that can be undone; changing the dark side while the Mac is light shows a dark preview; a look is saved, chosen, renamed and put in the trash; each of the seven jobs gets its font, and nothing else changes; "One font everywhere"; a font is added by choosing and by dropping, in several weights; a font file that breaks while loading leaves the text in the app's font, with a word; with the worst look of Task 7 the note and its buttons can still be read; "Use the built-in look" in the Mac's menu works while the page is unreadable; the widest own font passes 1b's measuring of cut-off text on this page, or the page says which part will cut off.
- [ ] **Step 2: Icons.** `ink(name, "pencil" | "stamp" | "yarn")` draws the same paths in the three ways of `symbol()` in `kit.py`. `--ko` is the color of what lies behind, set by each surface. Every icon in all three sets at 16, 18 and 24 pixels, light and dark, in one picture that a person looks at.
- [ ] **Step 3: Implement** as drawn, own fonts from bytes as in Task 2. **Commit.** `git commit -m "web: add the Appearance page"`

**For Tasks 9 to 16.** The rule of 1b's Tasks 9 to 18b holds: a drawing with a yes; its Playwright file and the helper checks passing, once with a random own look; used by hand in the real app, by mouse and by keyboard alone, with a picture; its row in `docs/linear-parity.md` set to done; a commit named `web: add <the screen>`.

### Task 9: Saved views, favorites, own fields, snooze and reactions in the window
**Files:** Create: `web/src/screens/{views,fields}/`, `web/src/parts/{snooze,reactions}.tsx`. Modify: `screens/{issue,issues,shell}/`. Test: `web/tests/{views,fields,snooze}.spec.ts`
- [ ] **Step 1: Write the failing tests:** `⌥V` saves what is on the screen as a view; a changed view says "Save" and "Save as new", and never saves by itself; a view copies as a Markdown list; the star and `⌥F` add a favorite, and dragging puts it in a folder, also by keyboard; a field is added in a team's settings, with its choices in order and "Agents may fill this in"; it shows at once on the issue, in filters, grouping and sorting; a value an agent set says so; `H` snoozes: later today, tomorrow, Monday, a date; an issue somebody has asks first; "Snoozed" is a filter, and on the issue it says until when, with "Wake it"; six reactions are one press away, all others are searched by name, and nothing is loaded from the internet.
- [ ] **Step 2: Implement** as drawn.

### Task 10: Table
**Files:** Create: `web/src/screens/table/`. Test: `web/tests/table.spec.ts`
- [ ] **Step 1: Write the failing tests:** 5,000 issues and 25 columns open within a second and scroll with no frame over 32 ms, never with more than 80 rows in the page; every column that can be changed is changed in its cell (`Enter` opens, `Enter` saves and goes down, `Tab` saves and goes right, `Esc` gives up); a cell that an agent changed meanwhile shows both values; changing a cell of 20 chosen rows changes all, after asking, and one undo takes it back; columns are shown, hidden, moved and made wider, also by keyboard, and stay so in the view; a click on a heading sorts by it, own fields too; groups fold; the row in use stays in sight when another one moves.
- [ ] **Step 2: Implement** with React Aria's `Table`, `TableLayout` and the pickers of the issue page. What a cell may do comes from one list, `columns.ts`, so that stage 3 adds "Checks" with one entry.

### Task 11: Calendar
**Files:** Create: `web/src/screens/calendar/`. Test: `days.test.ts`, `web/tests/calendar.spec.ts`
**Interfaces — Produces:** `byDay(groups: Group[], from: CalendarDate, days: number): { day, issues, more }[]`, pure; an issue stands on the day it is due.
- [ ] **Step 1: Write the failing tests:** months with 4, 5 and 6 weeks; weeks begin as the Mac's region says, or as chosen; the change to summer time loses no day; with 5,000 issues another month shows within 100 ms; dragging to a day sets the due date, and to the side list takes it away; an issue without a date is dragged in from the side list, which can be searched; 12 chosen issues move together by the same number of days; a day before the issue's start asks whether to move the start too; `D` does the same without dragging; late ones stand at the top of the side list; "12 more" opens the whole day; projects' dates show as a thin line; an issue that an agent finishes while it is dragged is named, and nothing moves.
- [ ] **Step 2: Implement** with `GridList` for each day and `@internationalized/date`. Month and week.

### Task 12: Timeline
**Files:** Create: `web/src/screens/timeline/`. Test: `bars.test.ts`, `web/tests/timeline.spec.ts`
**Interfaces — Produces:** `bars(groups: Group[], projects: ProjectView[], today): Bar[]`, pure. An issue's bar begins at `starts_on`, else on the day of `began_at` (drawn soft, "began"), and ends at `due_on`, or when it was finished. Without a begin there is only a mark on the due date. Without either it is counted under its project: "9 without dates".
- [ ] **Step 1: Write the failing tests:** each of the six cases of begin and end; week, month and quarter with 32, 10 and 4 pixels a day, and the day in the middle stays there on a change; 5,000 issues open within a second and scroll with no frame over 32 ms; dragging a bar moves both dates in one change, dragging an end moves one; `⌥←` and `⌥→` move by a day, with `⇧` the end; VoiceOver hears "14 to 18 January"; an end can't pass the begin; a project's bar moves only the project, and says how many of its issues now lie outside; projects fold and stay folded; today has a line; late has a word, not only a color.
- [ ] **Step 2: Implement** in the same virtual list as the list view, with React Aria's `useMove` for the bars. What waits for what is on the map, not here.

### Task 13: Map of what waits for what
**Files:** Create: `web/src/screens/map/`, `web/src/screens/map/places.worker.ts`. Test: `chain.test.ts`, `pieces.test.ts`, `web/tests/map.spec.ts`
**Interfaces — Produces:** `pieces(shown): Row[][]` (what hangs together); `chain(all, shown, measure: "steps" | "days"): { ids: string[], length: number, undated: number }`, both pure. `shown` is what `arrange` let through. The longest chain is looked for among *all* unfinished issues that hang together with a shown one, because a chain with a hole would lie; those that the filter hides are small, faint boxes with "Not in this view". In days, an issue counts from start to due, both included, and one without both dates counts as 1 and is named. Of two chains of the same length, the one with the more urgent first issue, then the lower number.
- [ ] **Step 1: Write the failing tests:** the longest chain of 5,000 issues with 3,000 links is found in under 50 ms, and is the same as a slow, simple search finds on 500 random small maps; a finished issue breaks no chain and is in none; a chain goes across teams, and through issues that the filter hides; a circle that came from elsewhere is shown as one, and nothing hangs (the core refuses circles, imported data might have some); 1,000 linked issues among 5,000 are on the screen within a second, and the window never stands still for 50 ms; a piece of more than 500 shows the longest chain and two steps around it, and more on request; a line drawn from one issue to another makes it wait, and a circle is refused with the core's words; a line is chosen and taken away, and one undo brings it back; every issue can be reached and opened by keyboard, along the lines.
- [ ] **Step 2: Implement.** `nodesDraggable: false`, `deleteKeyCode: null`; an empty map explains how an issue comes to wait for another. The chain has a thicker line and the words "Longest chain, 7 steps". The credit stays, and its link leaves through `Desk`.

### Task 14: Tabs
**Files:** Create: `web/src/screens/tabs/`, `crates/server/src/tabs.rs`. Modify: `web/src/screens/shell/`, `keys.ts`, `crates/app/src/menu.rs`. Test: `web/tests/tabs.spec.ts`
**Interfaces — Produces:** `Tab { id, entries: string[], at: number, pinned: boolean }`, one router with a memory history for each (`tanstack.com/router`, History Types). `WindowOp::{KeepTabs, Tabs, CloseWindow}`. They are kept in `tabs.json` in the data folder, not in the database: opening a page isn't history. A broken file means one tab with the board.
- [ ] **Step 1: Write the failing tests:** `⌘T`, `⌘W`, `⇧⌘T`, `⌃Tab`, `⌘1` to `⌘9`, and `⌘`-click; back and forward stay inside a tab; `⇧⌘T` brings back the last 20, each with its way back; the last tab closes the window, not the app; a pinned tab stays at the left, isn't closed by `⌘W`, and opens other pages in a new tab; tabs can be moved, also by keyboard; they are there again after quitting and after a crash; a tab whose issue is in the trash says so; two windows keep their own; a copy that can only be looked at writes no `tabs.json`; 30 tabs need no more memory than one plus 20 MB, because only the one in front is built.
- [ ] **Step 2: Implement.** The menu tells the page with one of the fixed words, by the way that Task 2 found. Linear's changelog of 2026-06-18 describes pins and separate histories. We found no page about reopening a closed tab; ours works as in browsers.

### Task 15: The menu bar's list
**Files:** Create: `crates/app/src/waiting_menu.rs`. Modify: `crates/app/src/menu.rs`. Test: in `waiting_menu.rs`
**Interfaces — Produces:** `lines(waiting: &[AskView], inbox: &[InboxLine], titles: bool) -> Vec<Line>`, pure; `Line { text: String, address: String }`.
- [ ] **Step 1: Write the failing tests:** up to 10 that wait, the oldest first, then up to 5 unread from the inbox, then "And 4 more…"; a title is cut after 60 characters, never inside an emoji; `&` in a title is shown (Tauri's menus swallow a single one, `docs.rs/tauri`, `MenuItem`); without titles there are only numbers and kinds; an address holds only IDs; nothing waits: "Nothing is waiting for you."; 100 changes in a second make one new menu; a practice copy never shows in it.
- [ ] **Step 2: Implement.** A click opens the window at that place; answers are given there. The page about it says where the Mac lets people hide the icon: System Settings, Menu Bar, "Allow in the Menu Bar".
- [ ] **Step 3: Commit.** `git commit -m "app: list what is waiting in the menu bar"`

### Task 16: The small window, from any app
**Files:** Create: `crates/app/src/{hotkey,quick}.rs`, `web/src/screens/quick/`. Modify: `crates/server/src/desk.rs`, `screens/appearance/` or Preferences (the key combination). Test: `crates/app/src/hotkey.rs`, `web/tests/quick.spec.ts`
**Interfaces — Produces:** `Desk` gets `fn quick(&self, show: bool)` and `fn hotkey(&self, keys: Option<&str>) -> Result<Hotkey, String>`; `enum Hotkey { Off, Waiting, Works }`: it is `Works` only after it was pressed once.
- [ ] **Step 1: Write the failing tests for the keys:** a combination needs `⌘` or `⌃`; `⌃⌥` together is refused, because VoiceOver uses it (Apple's VoiceOver guide); keys for sound and playing are refused, because global-hotkey listens for those in the way that the Mac asks permission for; keys that are taken are said to be, with "Choose others"; "Now press it once" changes to "It works", or after 15 seconds to "It didn't arrive. Another app may be using it."; off means given back; test and practice copies never sign up.
- [ ] **Step 2: Write the failing browser tests:** typing finds issues and shows likely duplicates; `Enter` with nothing chosen creates, in the last team and project; an arrow and `Enter` open the found one in the main window; `⌘Enter` creates and opens; `Esc` closes and keeps the words as a draft; "TST-41 is added" shows for a moment, then it closes; if the disk is gone or saving fails, the words stay and it says why; pressing the combination again closes it.
- [ ] **Step 3: Implement** as the trial showed. The page is the same web app at `/quick`, with the window's key as in 1b.
- [ ] **Step 4 (owner):** Choose the combination, and use it from three apps, one of them in full screen.
- [ ] **Step 5: Commit.** `git commit -m "app, web: add an issue from any app"`

### Task 17: Prove it
**Files:** Create: `web/tests/stage-4.spec.ts`, `docs/notes/stage-4-results.md`
- [ ] **Step 1:** 5,000 issues, 5 own fields on each, 3,000 links, 400 dates: every layout opens within a second in the real app and scrolls or drags with no frame over 32 ms. The same with 20,000, written down, not required.
- [ ] **Step 2:** One change by an agent shows in all six layouts, in two windows, within a second.
- [ ] **Step 3:** Every screen of 1b and of this stage with three looks: stamp icons with a different font for each job; yarn icons with the widest font; the ugliest colors that `fix` can make. No text cut off, nothing unreadable.
- [ ] **Step 4:** On a fresh Mac user: everything here is used once, and what the Mac asked is written down. Expected: nothing beyond 1b's notices.
- [ ] **Step 5 (owner):** Without a manual: make a look of your own and save it; plan a week on the calendar; add a field; find the longest chain; write an issue from another app. Each stop is a finding.
- [ ] **Step 6:** Back up, put back into a scratch folder, compare: looks, fonts, views, fields. **Commit.** `git commit -m "docs: record what stage 4 proved"`

## Settled with 1b on 2026-12-26
These are in 1b's plan now: `edit` takes a list, each issue with its own `from`; `arrange` is given today's date; `Filter` and `View` are in `crates/wire`; `--ko` is one of the color names; one function, `files_in_use`, answers for the sweep and the backups.

## What this plan leaves for later
Notices about a saved view, snoozing a line in the inbox, saved views and the new layouts on the phone: when somebody misses them. Checks as a column (3). Agents that react (5). Boxes placed by hand (8, the canvas). Estimates, milestones, dependencies between projects and Linear's project graph (9a). Emoji of one's own, WOFF files and a text size for each part: when somebody misses them too.
