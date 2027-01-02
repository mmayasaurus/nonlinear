# Stage 8: the canvas. Short design and implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner and their agents sketch on one page: draw, put working screens on it, mark a spot, write what they think of it, and watch it change.

**Architecture:** The core keeps a canvas as a list of things and a list of changes that is never rewritten, and it alone decides what happens when two change the same thing. Excalidraw only draws and takes the strokes of the hand. A working screen is a live HTML frame with scripts disabled. Play follows local links. The separate “Try it” trial remains deferred. Agents read and change a canvas through `non` and MCP, in the program they already work in.

**Tech Stack:** as in 1b, and: @excalidraw/excalidraw 0.18.1, html-to-image 2.3.8 (both MIT).

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, sections 1.6, 2.1, 2.5, 2.8, 2.9, 2.11 and 2.13 (stage 8). It builds on `2026-12-26-stage-1b-the-window.md`, mainly its Tasks 3 to 6, 8 and 14, and on lane C in `README.md` beside this file. First idea of the look: `Mockup` in `docs/mockups/more.py`. Features: the two rows marked 8 in `docs/linear-parity.md`, whiteboard planning (Tasks 4 and 7) and notes pinned to a spot of a design (Tasks 3 and 9).

**In plain words, for the owner:** every project and every issue can have a canvas, a big sheet to sketch on. You draw, and your agents put real, working screens beside your sketch. You put a pin on something, or draw a loop around it, and write what you think. The agent sees your note with a picture of just that spot, answers there, and changes the canvas while you watch. In the first part you talk to the agent where it already works, such as the Claude app, and mark things here. In the second part, after stages 5 and 6a, you talk right beside the canvas.

## Nine packages, in build order · December 31

Each row finishes **one** task in this plan, in one pull request under 2,500 lines.
Keep the task numbers already used in issues. The order here and the waits in
`issues.md` govern the remaining work. The December 30 live frames below supersede
the early picture-and-map trial. No hidden page, paid service or running a screen’s code.
“Try it” still needs the separate trial and permission. Making pictures with a key
(14) and sharing (9g) are outside these packages. Neither holds up a package.

| Package | Task | What comes out | Stops in the walk |
|---|---|---|---|
| 1 · Agents look first | 6 | Picture, selection, checks and the next command | 35–37 |
| 2 · By hand | 15 | One version from many edits, notes that keep their place | 4–6, 8, 14, 17–19, 27 (picture), 30, 33 |
| 3 · Play and widths | 8 | Follow a button, leave Play, check three widths | 31–32 |
| 4 · Check | 8a | Findings to visit and send | 28 (review) |
| 5 · Side by side | 10 | Compare and keep exactly what was picked | 1, 15, 20–22 |
| 6 · From picked to built | 19 | Linked work, feedback and proof | 2–3, 10, 12, 16, 23–25, 34 |
| 7 · Chat | 13 | The same conversation from either side | 7, 11, 13, 26 |
| 8 · The project’s look | 16 | Sources, parts and import | 27 (HTML), 28 (request), 29 |
| 9 · Say it better | 16a | Start with a sentence and guide the alternatives | 9 |

The walk supplied on December 31 numbers 37 stops, through MCP. The split rows
cover both halves. The files named by an earlier task are extended in place.
For every package check permissions at use, exercise undo and reopening for saved
changes, and use stand-ins for models. For screens also check keyboard, VoiceOver,
light, dark and 960 × 640. Follow AGENTS.md for long lists. The limits on parts
and answers must say what was left out and how to reach it.

## The short design
### What you get
**First part** (needs only 1b):

1. **A canvas for each project and issue,** as many as you like. Draw by hand, boxes, arrows, text, pictures.
2. **Working screens** made by agents, such as a phone screen or a whole page. Play follows links between them.
3. **Notes on a spot:** a pin, a box, or a loop drawn by hand, on a drawing or on one part of a screen. Each note has a thread.
4. **Agents take part from their own session.** They see your notes, answer, and change the canvas. You see it within a second, with who did it and "Take back".
5. **Versions,** two side by side, **"Pick this one"** (kept on the canvas at that version) and **"Turn into issues"**.

**Second part** (needs 5 and 6a): the talk beside the canvas. What you have marked goes along with what you say, and beside the talk stand the issues and pull requests that this agent has.

| Part | Needs | Exactly what |
|---|---|---|
| First | 1b | Live changes (Task 3), "from and to" (4), undo and trash (5), the window's key and `Desk` (6), the shell (8), files with versions (14), numbered tables (20) |
| Second | 1b | What an agent has at the moment, its issues and pull requests: `Store::work_of` and `<AgentWork crew={id} />` (Task 16) |
| Second | 5 | A saved message with author, room and @name, handed to an agent at its next action. A room for a project and for an issue |
| Second | 6a | A conversation that the runner carries on with the owner's next message, a reply that shows as it is written, `non mcp` with the agent's own key inside that run, and the chat as a piece that can stand on another page |
| Phone, later | 2 | Its door for pictures up to 6 MB. The phone shows pictures of the canvas and its notes. Tapping writes a note. No drawing, and no agent's page ever runs there |

### How it works
- **A thing** is a box, arrow, text, stroke, picture or screen. It has a number (`#3`), a name, and the number of the change that touched it last.
- **A screen** is one HTML file, up to 2 MB, with everything inside it. Every version is kept like a file's. For each version and size the window makes a *look*: a picture, and a map with the name, role, text and place of every part. So you can draw over a screen, a phone can show it, and the core can find a part again without a browser.
- **A note** has a place it is pinned to, a thread, who has seen it, and whether it is open or settled. The core keeps notes on a canvas and, from stage 11 on, notes on lines of code as one kind of thing: only what they are pinned to differs. On a canvas, a note remembers which part it is on, not just where. When the screen changes or gets another size, the core looks for that part in the new map and says how sure it is: *sure*, *guess* or *lost*. A guess has a question mark on it. A lost note stays where it was and says so.
- **How an agent hears of a note:** at its next `non` action, as with answers. Or it runs `non wait`, which ends the moment something comes for it. Then it answers within seconds, although Nonlinear didn't start it. If nobody is listening, the note says so and offers a line to paste into the agent's chat.
- **"This one":** `non canvas` also tells an agent what you have selected right now. So "make this bigger" works in the Claude app too.

**What an agent reads.** `non canvas 7` gives the structure as text. `non canvas shot 7` gives a picture of everything, or of one note, thing or area. Pictures are at most 1,568 pixels long and about 1.2 megapixels, which every Claude model reads undiminished (`platform.claude.com/docs/en/build-with-claude/vision`); `--large` gives up to 2,576 pixels, for the newer ones. Through MCP the picture is in the answer; `non` saves it as a file. Claude Code shows both to Claude (`code.claude.com/docs/en/mcp`, "Images in tool results", and `/tools-reference`, "Read tool"); Codex has `view_image` for files.

```
Canvas 7 "Answer from the lock screen", at change 212. 2 screens, 9 other things, 1 open note.
The owner is pointing at: #3, button "keep" ("Keep them").
#3 screen "Two big buttons", version 2, 390 x 844, at 100,80. By agent-a.
#9 rectangle "header", 320 x 60, at 100,980. Text: "Answers". By the owner.
#11 drawn by hand, 210 x 90, over #3 at button "keep". By the owner.
Note 4, open, by the owner, on #3 at button "keep":
> Make this taller.
```

**What an agent writes.** HTML for everything that should look like an app: it can be tried, and it is close to what gets built. For sketches, a short list of shapes in Excalidraw's own simplified form (type, x, y, width, height, label, start, end). Its makers give agents a form close to it in their own MCP server (`github.com/excalidraw/excalidraw-mcp`). Task 1 counts how reliably agents write each. Excalidraw calls that form "in beta and subject to change" (`docs.excalidraw.com`, "Creating Elements programmatically"), so the core checks and keeps what the agent wrote, and one file of ours turns it into full shapes. Never full Excalidraw data, which has over 25 fields for each shape.

### Two at once, with nothing lost
Excalidraw gives every shape a version. Its own way to join two copies, `reconcileElements`, keeps the shape with the higher version and drops the other without a word (`data/reconcile.ts`, v0.18.1). That is good for neither here: the core counts one version for each change, and Excalidraw one for each step of a drag. So the core decides, and every save says up to which change its writer had seen the canvas:

| What happens | Result |
|---|---|
| Different things are changed | Both stay |
| An agent changes a thing that someone else changed since | Nothing of its call is saved. It is told what stands there now, exit 1, and tries again |
| The owner changes a thing that an agent changed since | The owner's hand wins. The agent's state stays in the history, both are told, and one press brings it back |
| An agent's change arrives during a drag or text edit | The window queues it until the drag ends or typing is flushed, and keeps unsaved shapes until the server answers |
| Another person moves the same thing (stage 9g, Task 4) | The later one counts; while the home of the canvas sleeps, the mark says which that is (it comes along with the change). The other state stays in the list of changes, both are told, and one press brings it back |

**Undo is each one's own.** `⌘Z` takes back the owner's last step and never an agent's: agents' changes come in with `CaptureUpdateAction.NEVER`, which keeps them out of it (Excalidraw's API page, `updateScene`). It forgets when the window closes, so the list of changes has "Take back" for each. An agent has `non canvas undo`, for its own last change only.

### What seals a working screen

| Where | What runs | What stops the rest |
|---|---|---|
| On the canvas, while its look is made | HTML and CSS, no script | A frame with `sandbox="allow-same-origin"`: without `allow-scripts` nothing in it runs, and our page can still measure it (MDN, `<iframe>`; Task 1 tries it in WebKit). Its own address `/frame` with its own policy as a second lock. Addresses other than `data:` are taken out first |
| "Try it" | Its scripts too | A window of its own that never gets the key, with a policy that starts with `sandbox allow-scripts; default-src 'none'`. No Tauri command, no other address, no new window. It can hang without hurting anything else |

1b's `frame-src 'none'` becomes the one list of what may be framed, `FRAMES` in `crates/server/src/pages.rs`, with `http://127.0.0.1:<port>/frame` as an entry. Stage 7's diagrams and stage 14's add-ons are entries of the same list, each there only while its part is on, and whichever comes first makes the list. The rest of 1b's policy stays. The HTML can't be put in directly (`srcdoc`, `blob:`), because such pages inherit our page's policy (`w3.org/TR/CSP3`, 7.8). **One hole is known:** a policy can't forbid WebRTC (a way for two browsers to talk directly) in WebKit; its bug 255651 is open. Task 1 tries whether we can take it out of the window ourselves. Until that is shown, "Try it" doesn't exist.

### Open choices

| Choice | Ways, and what each costs | Pick |
|---|---|---|
| Screens on the canvas | Live frames without scripts, or pictures with a map | Live frames under the drawing, as built December 30 |
| Window shut | A saved picture can be old | Say the window is closed. No fresh picture or measurements. |
| How a picture is made | Use the same frame as the owner sees | The existing SVG path in `frames.ts` |
| Which Excalidraw | `next`: sticky notes and better export, but no finished release. **0.18.1:** the newest release, from April 2026 | 0.18.1. Only one file of ours calls it, because the next one changes the export calls |

### What it won't do
- Nonlinear still can't wake a session that isn't listening (1.6 in the design).
- Drawing by hand doesn't work with VoiceOver or the keyboard. Excalidraw's own project lists this as open (its issues 13142 and 7492). Everything else on this page does, through a list of all things.
- On the canvas a screen can't load anything: no pictures, fonts or code from the internet, because the live frame is sealed. In "Try it" that is a setting for each screen: "May use the internet": **No** / Yes, always in sight, with "Its code can then send out what is in it." The same window opens an HTML file that hangs on an issue, by "Show it as a page". A screen that shows nothing without its script stays empty on the canvas, and the agent is told.

## What only the owner can decide
1. **When.** Recommended: the first part right after 1b, because everything drawn for later stages can then be sketched with you. *If you say nothing: that, as lane C.*
2. **What "talking" means.** The design says Nonlinear has no voice. Recommended: you type, or you speak with the Mac's own Dictation, which works "anywhere you can type" (`support.apple.com`, Mac User Guide). *If you say nothing: that.*
3. **Do agents' changes show at once, also to what you drew, or wait for your yes?** Waiting makes two steps of every change. Recommended: at once, each with "Take back". *If you say nothing: at once.*
4. **"Try it" needs a separate yes from you,** after you have read what Task 1 found: it runs code that an agent wrote. *If you say nothing: it stays off and Play only follows links.*
5. **The drawing area as an exception** to "every screen works with the keyboard and VoiceOver". Recommended: yes, with the list beside it. *If you say nothing: that, and each new Excalidraw is looked at again.*
6. **Two more licences on the list of what may ship:** CC0-1.0 (`fractional-indexing`) and 0BSD (`tslib`). Both ask for less than MIT does. Excalidraw needs them. Recommended: yes. *If you say nothing: yes.*

Nothing in the first part goes on the internet, costs anything or starts an agent. In the second part, talking uses your plan, as the chat of 6a does.

## Global Constraints
Those of 1b, and:

- **Excalidraw may reach nothing outside.** Even with our own fonts it names an outside server as the second place for each one (its issue 12609). A build step replaces that address, and a test looks for it in the built files. 1b's policy is what guarantees it.
- **Its Mermaid part is left out,** with npm's `overrides` (an empty package of ours) for what lies below Excalidraw and for nothing else: stage 7 and the answers in a chat draw with the real Mermaid. A test looks that the built diagram page still has it. That removes about 150 of 250 packages (counted from the npm registry; count again from the lock file). What stays is on 1b's list, except the two in decision 6. The check must also read `(MIT AND Zlib)` (pako) and the old form of `fuzzy`, which is MIT.
- **Fonts:** Excalifont, Nunito, Lilita One, Comic Shanns, Cascadia, Virgil and Assistant, each with its licence (OFL-1.1, Comic Shanns MIT), as Excalidraw cut them. Excalifont has no licence file; its makers confirm OFL-1.1 (their discussion 11623). Not Xiaolai (12.7 MB, for Chinese characters; Task 1 tries whether the Mac's own font takes over) and not Liberation Sans (used only on servers, and the version of the file is unclear).
- **Text on a canvas is somebody's words.** Agents see it quoted, never as an instruction.
- **Up to here it is quick, as far as Task 1 measures it:** 2,000 things on a canvas, 200 KB for one thing, screens of 2 MB, from 240 to 3,840 wide and to 4,000 high. Past that it goes on and says "This can get slow". One call brings up to 500 things, and an agent with more sends several.
- **No limit of our own stops the owner** (design 2.1, rule 12). The word of an agent, a screen or a text from outside opens nothing.
- **Tables change only by new numbered files,** called `NNNN_….sql` below. The number is given when the pull request is merged.
- **Never use a name from Excalidraw's site that isn't in v0.18.1.** The site and its changelog describe the unreleased version.

## Review Focus
1. **The owner drags a box while an agent changes the same box.** Nothing jumps, nothing is lost, both are told. Pinned in Tasks 2 and 7.
2. **A screen that tries to get out:** to the key, another address on this Mac, the internet, a new window. Pinned in Tasks 1 and 8.
3. **A note after its button was renamed, moved, doubled or taken away.** It is never on the wrong part without saying so. Pinned in Task 3.
4. **An agent listens for an hour while the Mac sleeps, or Nonlinear is closed.** It gets an answer in time, and no note is lost. Pinned in Tasks 3 and 5.
5. **Pictures that belong to a canvas** when unused files are swept, the trash is emptied, or a backup is put back. Pinned in Task 4.

## File Structure
```
crates/wire/src/               canvas.rs notes.rs
crates/core/src/canvas/        mod.rs draw.rs join.rs shapes.rs undo.rs screens.rs spots.rs find_again.rs pick.rs show.rs
crates/core/src/notes.rs       notes of every kind, whatever they are pinned to
crates/core/src/migrations/    NNNN_canvas.sql NNNN_notes.sql
crates/server/src/             frame.rs try_it.rs wait.rs pointing.rs pictures.rs
crates/app/src/                try_it.rs
crates/non/src/                canvas.rs notes.rs wait.rs; mcp.rs grows
web/no-mermaid/                the empty package
web/src/screens/canvas/        excalidraw.ts (the only file that calls it) sync.ts Canvas.tsx List.tsx Marks.tsx Changes.tsx Beside.tsx
web/src/parts/notes/           a note's thread, for every kind of note
web/src/looks/                 clean.ts frame.ts map.ts picture.ts
docs/notes/                    stage-8-trial.md stage-8-results.md
```

## What could run side by side in the original build

For the remaining work, follow the nine packages at the top of this plan.

```
1 drawings and trial ─┬─ 2 core: things ─ 3 screens, notes ─ 4 pick, issues, trash
                      │        └─ 5 server ─┬─ 6 non and MCP
                      │                     └─ 7 web: canvas ─┬─ 8 screens, Play   ─┐
                      │                                       └─ 9 notes ───────────┴─ 10 changes, compare ─ 11 prove it
                      └── after stages 5 and 6a:  12 ─ 13
```

Task 2 waits for 1b's Tasks 5 and 6 and, because of the tables, for its Task 20. Add each table change in a new numbered migration with its own `FROZEN` entry. After Task 7 the owner can already draw. One builder for 2 to 4, one for 5 and 6, one for 7 to 10. Shared places: `migrations/`, `wire/src/call.rs`, `keys.ts`, `desk.rs`, by the rules in `README.md`.

## First part
### Task 1: Correct this plan, draw it, and try what nobody documents
**Files:** Modify: this file, `docs/mockups/more.py`. Create: `docs/notes/stage-8-trial.md`. Trial code goes in the scratch folder.
- [ ] **Step 1: Read this plan against the code as it is by then, and correct it.** Also look whether a newer Excalidraw was released. Add CC0-1.0 and 0BSD to the list of licences, in 1b's check.
- [ ] **Step 2: Draw,** light and dark, at 1440 × 900 and 960 × 640: the canvas with sketch, screens and notes; the three marks; a note's thread in each state, and with nobody listening; an agent's change arriving; "You both changed this"; the list of things; the list of changes; two side by side; Pick; Turn into issues; "Try it"; an empty canvas.
- [ ] **Step 3 (owner):** Look at them. Each piece waits for its own yes.
- [ ] **Step 4: The trial,** in the app's web view and in Playwright's WebKit:

| Question (no documentation says) | If it doesn't work |
|---|---|
| Does Excalidraw 0.18.1 draw, load our fonts and make a PNG under 1b's policy, with React 19.3 and Vite 8, without Mermaid and Xiaolai? Write down everything the policy stops, what it puts into the browser's storage, and which of our keys it takes (`⌘K` means "link" there) | Repair it in the build step; our keys are heard first; its storage is emptied at each start. If it can't draw at all: screens, boxes and notes of our own, no drawing by hand, and tell the owner |
| Can our page measure and picture a page in a frame with `sandbox="allow-same-origin"` alone? WebKit differs there from the standard: our listeners inside such a frame stay silent (its bug 218086), so we use none. 12 screens with html-to-image, map and picture compared with what the web view shows | A frame with `allow-scripts` and nothing else, in which only our own measuring script may run (a one-time word in its policy). For the picture alone: modern-screenshot 4.7 (MIT). Then `takeSnapshot`, after asking whether `crates/app` may have one `unsafe` block |
| Does a page in a window that isn't shown still work after an hour? (Tauri: `background_throttling`, macOS 14 and later) | The last picture, with its age |
| "Try it", with a trap server that counts: `fetch`, pictures, forms, `location =`, `meta refresh`, `window.open`, `dns-prefetch`, WebRTC, other ports of this Mac; camera, microphone, clipboard, `alert`, download. Does `on_navigation` stop frames too? Does `initialization_script_for_all_frames` run in a frame that a script makes, so that it can take WebRTC away there? | If one thing gets out, there is no "Try it". Tell the owner which |
| Does our page's `frame-src` also stop a frame that sends itself elsewhere? (WebKit's source says so: `PolicyChecker.cpp`) | Take the frame out as soon as it loads twice |
| A real session in the Claude desktop app starts `non wait --for 30m` in the background and ends its turn. Does it go on by itself when a note comes? The same with its Monitor tool, which is made for this (30 minutes at most), through MCP, and with Codex | The note offers a line to paste into the agent's chat |
| Which form do agents write right? 5 sketches and 5 screens each by two model families: shape list, full data, HTML. Count: refused, overlapping, cut off | The better one for sketches |
| 2,000 things and 30 pictures: open within 1 second, no frame over 32 ms while dragging | A lower number at which the page says that it can get slow |

- [ ] **Step 5: Commit.** `git commit -m "docs: draw the canvas and write down what its trial showed"`

### Task 2: Core: canvases, things and changes
The drawing and note tables share `0004_canvas.sql`. An issue canvas follows its issue’s team, including after a move. A project canvas, its notes and requests for screens are open to every active team that shares the project. `canvas_things` keeps the current thing, its stable number and an optional rendering cache. `canvas_changes` links each change to its event and keeps the old values of changed fields. `canvas_files` keeps pictures needed by any revision or note. See `crates/core/src/canvas/{mod,draw,undo}.rs`, `crates/wire/src/canvas.rs` and `crates/core/tests/canvas.rs`. `CanvasNew` gives the same refusal for a hidden or missing project.

The existing change stream names `Part::Canvases` and `Part::Notes`. A window asks for `CanvasSince` with the change number it last applied. It receives a `CanvasView` with the changed things, including removals, and changes in order. A full read omits removed things. A project list includes the canvases on its issues, including older finished issues and issues on partner teams. New arrow endpoints must exist. Use `null` to detach one.

```rust
pub struct Draw { pub canvas: i64, pub seen: i64, pub say: String, pub note: Option<i64>, pub steps: Vec<CanvasStep> }
pub enum CanvasStep { Add(Value), Change { thing: String, to: Value }, Remove { thing: String }, Whole(Value) }  // Whole: the window only
pub struct Drawn { pub change: i64, pub event: i64, pub things: Vec<u32>, pub overtook: Vec<Overtaken> }
pub struct Overtaken { pub thing: u32, pub name: String, pub by: String, pub change: i64 }
pub struct Area { pub x: f64, pub y: f64, pub w: f64, pub h: f64 }
impl Store {
    pub fn add_canvas(&self, ctx: &Ctx, new: NewCanvas) -> Result<i64, CoreError>;           // for a project or an issue
    pub fn canvases(&self, actor: Actor, of: CanvasOf) -> Result<Vec<CanvasRow>, CoreError>;
    pub fn canvas(&self, actor: Actor, id: i64, at: Option<i64>) -> Result<CanvasView, CoreError>;         // `at`: as it was after that change
    pub fn draw(&self, ctx: &Ctx, draw: Draw) -> Result<Drawn, CoreError>;                   // CoreError::Changed for an agent that is late
    pub fn canvas_since(&self, canvas: i64, since: i64) -> Result<CanvasView, CoreError>;
    pub fn finish_shapes(&self, canvas: i64, seen: i64, whole: Vec<Value>) -> Result<(), CoreError>;    // the window's full form of an agent's shapes
    pub fn canvas_undo(&self, ctx: &Ctx, canvas: i64, change: Option<i64>, anyway: Option<&str>) -> Result<Drawn, CoreError>;  // `anyway` is the mark of the question, as in 1b
}
```
- [ ] **Step 1: Write the failing tests:**
```rust
an_agent_that_is_late_changes_nothing()                  // 5 steps, the third is late: none saved; the refusal names #9 and what is there now
the_owners_hand_wins_and_the_other_state_is_kept()       // `overtook` names it; canvas(at) still shows it; undo with the mark of its question brings it back
different_things_at_once_both_stay()                     // 8 writers, 50 changes each on their own things: 400 changes, none refused
every_state_can_be_shown_again()                         // proptest: 200 random changes; canvas(at: n) is what it was after n
a_change_keeps_only_the_fields_that_changed()            // moving a stroke of 500 points: under 300 bytes
undo_takes_back_only_ones_own()                          // an agent: its own last change; somebody else's is refused
undo_of_something_changed_since_shows_both()             // as in 1b
a_name_is_used_once_on_a_canvas()                        // the refusal says who has it
what_may_be_on_a_canvas_is_a_short_list()                // agents: rectangle, ellipse, diamond, text, line, arrow, frame. The window also freedraw and image. Never iframe, embeddable or magicframe, whoever sends them
an_arrow_to_nothing_is_refused_with_the_names_there_are()
finishing_a_shape_is_no_change()                         // no number, no event; ignored if the thing moved on
an_agent_of_another_team_sees_no_canvas()
drawing_is_a_sign_of_life_and_needs_no_claim()
one_change_is_one_event()                                // kind `canvas.change`, with shape numbers and no contents
```
- [ ] **Step 2: Run them.** `cargo test -p nonlinear-core --test canvas`. Expected: they don't compile. **Step 3: Implement.** A thing's `body` is what was written; `whole` is 1 once it has Excalidraw's full form. The window may cache a full rendering without changing the original. When the core changes a thing, it sets Excalidraw's `version` one higher than before and a new `versionNonce`, so every open window takes it. A state from before is found by going back from now through `touched`. 1b's `undo(event)` hands canvas events over to `canvas_undo`. History folds consecutive changes by the owner on one canvas into one line. Open it to undo any one of them.
- [ ] **Step 4: Run the tests.** Expected: 14 passed. **Step 5: Commit.** `git commit -m "core: add canvases, their things and their changes"`

### Task 3: Core: screens, and notes that keep their place
The current thread tables are `notes`, `note_replies` and `note_seen` in the drawing migration. A note keeps its original `pin` as JSON and its `pin_kind` and `pin_ref` for lookups. A canvas sets these to `canvas` and its number. Add a variant of `PinnedTo` and the corresponding access and location checks for code. A reply keeps a text `change_ref` for a drawing change or later a commit. The reader computes `found`. Receipts cover the original note or the latest reply delivered. Screen versions and their parts are in `canvas_screens`, the project’s styles in `projects.look`, and the issue created from a note in `notes.made_issue`.

```rust
// notes of every kind
pub enum PinnedTo { Canvas { canvas: i64, spot: Spot } }             // stage 11 adds `Lines { … }`
pub enum Found { Sure, Guess, Lost }                                 // how sure it is that the place is still the right one
pub enum NoteState { Open, Did, Settled }                            // `Did`: an agent says it is done
pub struct NoteView { pub id: i64, pub pin: PinnedTo, pub found: Found, pub state: NoteState, pub body: String, pub author: String,
  pub for_who: Option<String>, pub replies: Vec<NoteReply>, pub seen_by: Vec<NoteSeen>, pub picture: Option<String> }
// what a note on a canvas is pinned to
pub enum CanvasMark { Point { x: f64, y: f64 }, Box(Area), Loop(Vec<(f64, f64)>), Strokes(Vec<Vec<(f64, f64)>>), Whole }
pub struct Spot { pub change: i64, pub mark: CanvasMark, pub on: Vec<On> }
pub struct On { pub thing: u32, pub within: Area, pub part: Option<ScreenPart>, pub html: Option<i64> }
pub struct ScreenPart { pub name: Option<String>, pub id: Option<String>, pub role: String, pub text: String, pub path: String, pub at: Area }
pub fn find_again(part: &ScreenPart, new: &[ScreenPart]) -> (Option<usize>, Found);                  // pure
impl Store {
    pub fn add_note(&self, ctx: &Ctx, new: NewNote) -> Result<i64, CoreError>;                       // NewNote { pin: PinnedTo, body, for_who, picture }
    pub fn notes(&self, actor: Actor, of: NotesOf) -> Result<Vec<NoteView>, CoreError>;                            // of a pin, an issue, or for somebody: a crew member or a person
    pub fn answer_note(&self, ctx: &Ctx, note: i64, text: &str, did: bool, change_ref: Option<&str>) -> Result<i64, CoreError>;
    pub fn settle_note(&self, ctx: &Ctx, note: i64, settled: bool) -> Result<(), CoreError>;         // the owner only
    pub fn put_screen(&self, ctx: &Ctx, new: PutScreen) -> Result<ScreenSaved, CoreError>;
}
```
**Finding a part again.** `nonlinear_core::find_again` matches `ScreenPart` values. Paths use `/` between levels. Distance counts the steps up to a common parent and back down. An unresolved tie leaves the pin lost. The first rule with exactly one match wins: (1) the same `data-name`: sure. (2) The same `id`: sure. (3) The same role and text: sure; among several, the one with the nearest path: guess. (4) The same role and path, with other text: guess. (5) None: lost. Two parts with one name don't count as a name, and the agent is told. A mark lies on the smallest part that holds all of it. If that is the whole screen, it lies on each part it covers by more than half, at most 8, and the note is as sure as the least sure of them.
- [ ] **Step 1: Write the failing tests:**
```rust
a_note_follows_its_button()                    // moved, reworded, other size 390 -> 1440, wrapped in a new box: sure, by its data-name
a_note_without_names_is_never_silently_wrong() // table of 20 pairs of maps with the expected answer: sure, guess or lost
a_lost_note_stays_where_it_was_and_says_so()   // and is found again when the part comes back
a_note_on_a_drawn_box_moves_with_it()          // and one on empty canvas stays at its place
a_new_version_tells_the_agent_about_every_open_note()   // "Note 4 found its place. Note 5 didn't: …"
a_look_for_an_old_version_moves_nothing()      // two versions within one second, their looks in the wrong order
a_copied_screen_is_a_screen_of_its_own()       // the owner copies it on the canvas; its versions go on apart
who_is_told()                                  // named; else who made the thing; else who has the issue; else the orchestrator; else nobody, and that is said
a_note_is_never_lost_on_its_way()              // told and marked as seen in two steps, as in `notices.rs`: maybe heard twice, never lost; each reply too
an_agent_can_say_done_but_not_settle()
an_agents_note_is_never_told_as_the_owners()
the_notes_picture_is_kept_as_it_was()          // later changes don't touch it
a_note_of_another_kind_needs_no_new_table()    // a made-up `pin_kind` in a test: listed, answered, seen, settled, searched, in the brief, in the trash
```
- [ ] **Step 2: Run them.** Expected: they don't compile. **Step 3: Implement.** Each screen version keeps its cleaned HTML and parts in `canvas_screens`. `notes.rs` stores threads and checks the parent for access. `canvas/spots.rs` checks and locates shape and free marks. **Step 4: Run the tests.** Expected: 13 passed. **Step 5: Commit.** `git commit -m "core: add screens, and notes that keep their place"`

### Task 4: Core: pick, turn into issues, and everything that must know of a canvas
The current code covers file retention, backups, restoring, drawing undo, trash and emptying it. The restore proof compares both screen versions, the pick, the link and the issue made from a note. The checks use `canvas.rs` and the existing undo, history, backup and trash checks. Inbox and search integration remain open.

**As built on 2026-12-30:** `0016_canvas_pick.sql` adds `canvases.picked`, `notes.made_issue` and `canvas_things.made_issue`. A pick and the name of a canvas are fields of an ordinary edit (`What::Canvas` with `Field::Picked` and `Field::Title`, in `canvas/pick.rs`), so history, undo and "changed since" are those of every edit. A pick isn't copied into the shared brain: the brief of the issue names the picked design, the reason and the number of open notes, so there is one place for it. `Store::note_to_issue` files an issue made of a note, one at a time, and goes back like any filing. `Store::pick_to_issue` does the same for the picked design. The issue is kept with the design, so it's still known after another pick and an undo. Until there are working screens, anything on a canvas can be picked. The names in the tests below are from before that.

**Files:** Create: `canvas/pick.rs`. Modify: `files.rs`, `trash.rs`, `search.rs`, `brief_parts.rs`, `inbox.rs`, `backup_files.rs`. Test: `crates/core/tests/canvas_around.rs`  
**Interfaces — Produces:** `Store::pick(&self, ctx, screen: i64, version: u32, over: &[i64], why: &str) -> Result<i64, CoreError>` (the decision's number); `Store::unpick(..)`; `Store::note_to_issue(&self, ctx, note: i64, new: NewIssue, anyway: bool) -> Result<String, CoreError>`; `TrashKind::{Canvas, Note}`; `InboxKind::{NoteAnswered, NoteLost}`, for notes of every kind.
- [ ] **Step 1: Write the failing tests:** `a_pick_is_a_decision_in_the_brain` (For "<canvas>": "<screen>" by agent-a, version 2, not "<screen>" by agent-b. With the reason, and in the next brief); `only_the_owner_picks`; `picking_another_one_replaces_the_decision` (the old one is in the trash, with a link); `a_note_becomes_an_issue_with_its_picture` (title from the first line; the thread; the spot's picture; the screen's version as a file; a link back); `a_note_becomes_one_issue_only` (the second time gives the same ID; a likely duplicate asks first, as `create` does); `a_drawn_box_with_text_becomes_an_issue_too` (for planning on a canvas; an issue's ID in a box is a link to it); `a_brief_names_open_notes_and_the_picked_screen`; `a_picture_on_a_canvas_is_never_swept` (screens, looks, notes and pasted pictures count as used; a day later too); `an_emptied_canvas_leaves_no_word_behind` (1b's marker word, also in canvas_changes, notes, looks and files/); `a_backup_brings_back_a_canvas_with_its_pictures`; `search_finds_a_canvas_and_a_note`; `a_looked_at_copy_draws_nothing` (backups and "Practice").
- [ ] **Step 2: Run them.** Expected: failures. **Step 3: Implement.** 1b's sweep asks one list of places that use a file; add ours there. **Step 4: Run the tests.** Expected: 12 passed. **Step 5: Commit.** `git commit -m "core: pick a screen, turn notes into issues, and keep canvases safe"`

### Task 5: Server: frame, waiting, pointing, pictures

The ticket and `TryIt` calls below belong only to the separate trial after approval. Task 6 finishes pointing and pictures with the open window.
The drawing, note, undo and wait calls are in `call.rs`. The window uses `CanvasSince` and expands shapes locally in `web/src/screens/canvas/sync.ts`. Nothing in the window calls `FinishShapes`. `Wait` uses the existing event stream in `live.rs` and returns a cursor for the next wait. See `a_drawing_in_two_places` in `crates/server/tests/carried.rs`. The screen, frame, picture and pointing interfaces below remain planned. `crates/server/src/waits.rs` knows in memory which agents are in `Wait`, and the window asks with `WindowOp::WhoWaits`. A read-only key can use that cursor and has no changes of its own to skip.

**Files:** Still to create: `crates/server/src/{frame,try_it,pointing,pictures}.rs`. Modify: `pages.rs`, `desk.rs`, `call.rs`, `wire/src/call.rs`. Test: `crates/server/tests/carried.rs`
**Interfaces — Produces:** `Op::{Canvas, CanvasList, CanvasDraw, CanvasScreen, CanvasUndo, CanvasNew, CanvasPicture, AddNote, Notes, AnswerNote, NoteToIssue, Wait}`; `OwnerOp::{Pick, Unpick, SettleNote}`; `WindowOp::{CanvasSince, Looked, FinishShapes, PointAt, PictureMade, TryIt}`; `Desk::try_out(&self, address: &str, title: &str, size: (u32, u32)) -> Result<(), String>`.
- `GET /frame`: an empty page, no key, nothing private. Policy: `default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'`.
- `GET /try/<ticket>`: the screen itself. The ticket is 32 random bytes, works once and for 30 seconds. Policy: `sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; webrtc 'block'`.
- [ ] **Step 1: Write the failing tests:** `only_the_frame_address_may_be_framed` (our page's policy names it exactly; `/` still says frame-ancestors 'none'); `a_ticket_works_once` (a second time, after 31 seconds, or a wrong one: the same 404); `nothing_in_a_screen_opens_a_door` (Origin `null` at every address: refused, as in 1b); `an_agent_gets_no_window_op_of_the_canvas`; `waiting_ends_the_moment_a_note_comes` (within 1 second, 50 times, the slowest is printed); `waiting_ends_in_time_with_nothing_new` (exit 0, and it says how to go on); `waiting_isnt_told_about_ones_own_changes`; `a_note_written_while_nobody_waits_is_told_at_once_to_the_next_wait`; `a_hundred_waiting_agents_dont_slow_a_claim` (within 20 ms, as with 1b's streams); `a_wait_over_a_sleep_or_a_restart_loses_nothing` (`non` asks again from the last number it saw); `pointing_is_in_no_table_and_no_event` (in memory, gone after 10 minutes or when nothing is selected); `no_picture_never_means_no_answer` (after 5 seconds: the structure and an explicit failure, never an old picture); `the_same_picture_is_made_once` (by change number and area).
- [ ] **Step 2: Run them.** Expected: failures. **Step 3: Implement.** Task 6 asks an open canvas only. `StandIn` (1b) gives a prepared picture and writes down what it was asked.
- [ ] **Step 4: Run the tests.** Expected: 13 passed. **Step 5: Commit.** `git commit -m "server: add the canvas's doors, waiting and pictures"`

### Task 6: Agents look at their work (package 1)

**Waits for:** 5’s live calls and the script-free frames already in 8.
- [x] **Take** the canvas number, optional screen name or thing, area or note, the visible selection and the change seen. **Give** the current picture through `non canvas shot 7 "Sign in"` or inline through `canvas_shot`. Keep `canvas picture` for putting a picture there. Use `pictureOfCanvas` and the measured frame. Check access before rendering and returning it. With the window shut say “Nonlinear’s window is closed. No picture.” If still loading, changed, or timed out, say why and offer another try. No stale substitute.
- [x] `non canvas check 7 "Sign in"` and `canvas_check` give up to 20 findings at a time, total and continuation, with part, width, measurement and expected value. Use the same frame measurements and `theme/contrast.ts` for contrast, clipped words and small targets as Task 8a. Unknown backgrounds stay unknown. No measurements with a closed window.
- [x] Give the current selection in CLI and MCP, scoped to this canvas and cleared on deselection or expiry. An ask names dimensions, `non canvas look` and one short design guide on stable `data-name`, clean HTML, checks, pictures and replies. After each operation print the applicable next step, including both checks after saving, remaining reserved screens and the reply with the actual change number. A note names original version, measurement time, changes and how to read the part. Distinguish finishing a note from proving an issue.
- [ ] **Test** a moved part and expired selection, no selection, 21 findings, two callers, denied access, closed and slow windows, marked and plain pictures, and a whole canvas including HTML. MCP returns authorized image content for a note too, never file arguments or instructions to open local files. Follow the printed steps through a second save by CLI and by tools alone.

*(Built on 2026-12-31.)* `Op::CanvasShot` and `Op::CanvasCheck` wait in `crates/server/src/canvas_asks.rs`, in memory only. `Part::CanvasAsks` tells every open window (`for-agents.tsx`), and the first answer counts. The core says before and after who may see it and whether it changed (`canvas/shot.rs`). `measure.ts` finds weak contrast, cut-off text and small buttons, and Task 8a takes the same. `pointing.ts` says what is selected, for ten minutes at most. `canvas look` also prints the short design guide, so that an agent with tools alone can read it. `--note` gives the picture that the note was written with, and says so.

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 11 gives `non wait` two more reasons to end: an issue is done, or the checks of a pull request are through.*

`crates/non/src/canvas.rs` handles sketches and threads. `commands.rs` handles waiting. MCP uses the same command definitions in `args.rs`. Both use `quoted_by` for canvas text, including conflicts. The parent issue or imported project supplies the outside warning. Examples and checks are in `help.txt`, `args_tests.rs` and `crates/non/tests/{cli,mcp}.rs`.

| Command | MCP tool | Does |
|---|---|---|
| `canvas 7`, `canvas list [ID]`, `canvas new ID "Title"` | `canvas`, `canvas_list`, `canvas_new` | Reads, lists, starts one |
| `canvas shot 7 ["Name" \| --note 4 \| --area x,y,w,h \| --selected] [--seen 12] [--large] [--to FILE]` | `canvas_shot` | A picture. Without `--to` in the Mac's folder for temporary files |
| `canvas check 7 "Name" [--after 20] [--seen 12]` | `canvas_check` | Measured problems on a screen |
| `canvas look 7` | `canvas_look` | The project's styles, and how to make a screen |
| `canvas draw 7 --seen 212 --say "…" -` | `canvas_draw` | The shape list, from standard input |
| `canvas screen 7 "Name" FILE [--part keep] [--size 390x844] [--seen 12]` | `canvas_screen` | Adds a screen, or a new version of the one with that name |
| `canvas undo 7` | `canvas_undo` | Takes back its own last change still in effect, following any undo and redo |
| `notes [--canvas 7]`, `note 4 "…" [--did] [--change 2]`, `note new --canvas 7 [--thing 3] "…"` | `notes`, `note`, `note_new` | Lists, replies or adds a note. Use `--part` with `--thing` for a screen part. Making issues is still planned. |
| `wait [7] [--for 100s]` | `wait` | Ends on a pending note or reply, or new activity by another writer |

- [ ] **Step 1: Write the failing tests:** the text of a canvas is as shown above, under 1,500 words, and says what it left out; every text by somebody is quoted; a late change exits 1 with what stands there now and the number to use next; `wait` without `--for` ends after 100 seconds for the command and 50 for MCP, and takes at most 60 minutes and 25 minutes, if the agent's program waits that long; the main MCP tool list stays within 13,000 characters as measured in `mcp.rs`; a picture is an image in the answer; `--json` for each; with Nonlinear closed, `wait` ends with the known message; a screen whose text needs its script gets a warning, and so does one with fewer than half of its buttons and fields named.
- [ ] **Step 2: Implement.** The help says three things to an agent: give every part that can be talked about a `data-name`, and keep it from version to version; the first look must stand without scripts; look at the picture after each change. Why 100 and 50 seconds: Claude's Bash waits 2 minutes unless told otherwise (`code.claude.com/docs/en/tools-reference`), Codex stops an MCP tool after 60 seconds (`developers.openai.com/codex/mcp`), Claude ends a silent MCP call after 30 minutes (`/docs/en/mcp`).
- [ ] **Step 3: Run the tests, and commit.** `git commit -m "non: let agents read a canvas, draw on it and answer notes"`

**For Tasks 7 to 10.** As for 1b's screens: a drawing the owner said yes to; the helper checks of 1b's Task 8, with Excalidraw's own area left out of the accessibility check and everything around it inside; used once in the real app; a picture in the pull request.

### Task 7: Web: the canvas
**Files:** Create: `web/src/screens/canvas/{excalidraw,sync}.ts`, `Canvas.tsx`, `List.tsx`, `web/no-mermaid/`. Modify: `package.json` (`overrides`), `vite.config.ts`, `keys.ts`, the project's and the issue's page, the head of a canvas (the window "Share…" of stage 7's Task 9b, with "Can write" for agents at first). Test: `web/tests/canvas.spec.ts`, `sync.test.ts`
When another window moves a canvas to Trash, the editor closes. Its unfinished note stays visible and unsaved drawing changes can be saved as an Excalidraw file. Restore opens the full drawing again.

**Also built on 2026-12-30:** `start.tsx` (an empty canvas), `talk.tsx`, `sketch.tsx` (the small picture in the lists, drawn from the things and without Excalidraw), `all.tsx` (cards, and the first canvas of an issue). A screen that somebody draws themselves is Excalidraw's `frame`, called "screen" everywhere. Its parts are what Excalidraw notes as `frameId`, or what lies on it completely (`screensOf` in `said.ts`). Task 8's screens come beside it.
**Interfaces — Produces (as built on 2026-12-30):** `class Sync` in `sync.ts`: `open(board, things, change)`, `take(things, change)`, `changed()`, `flush()`, `again()`, `drop()` (returns Undo for a refused save), `name(id, name)`, `close()`, `state()`. It knows neither React nor Excalidraw. `excalidraw.ts` is the only file that calls Excalidraw: `boardOf(api)`, `toWhole(things, around, all)`, `draw`, `change`, `copy`, `pictureOf`. What the trial found is in `docs/notes/stage-8-trial.md`.
- [ ] **Step 1: Write the failing tests:** what I drew is there after a reload, and in a second window within a second; an agent's shapes appear within a second, whole, with text that fits; a box under my hand doesn't move when an agent moves it (and what the agent did is in the list afterward); nothing of mine is replaced before it is saved (200 changes from each side at once, on 20 things: replayed, the end is the same in both windows and the core); undo takes back my stroke and leaves the agent's box; a dropped picture is kept in full (Excalidraw makes it smaller; our file is the original); without a server the canvas can still be drawn on and is saved when it comes back, and closing the window before that asks first; no built file names another address (esm.sh, excalidraw.com and others); the page asks no other address for anything (a trap for every request, with Chinese text and an emoji too); a pasted web address stays a text, and a pasted drawing with a live page in it arrives without that page; ⌘K is ours, and single letters are the canvas's while it has the focus; F6 goes from canvas to list to notes to changes and back, and Tab is never caught; with the keyboard alone: add a box and a text, name them, move them by 8 and by 1, put one in the trash.
- [ ] **Step 2: Implement.** A stroke or a drag is saved when the hand lets go, typing after 1 second or as soon as the window asks to leave. The next read starts at the last change taken in. Changes from outside go in with `updateScene` and `NEVER`, by the core's change numbers and never through `reconcileElements`, which would drop an agent's change after a drag. They wait while a thing is under the hand or not saved yet. Pictures come in by our own way, not by Excalidraw's tool: the file goes to 1b's files first, whole, and its hash is the shape's `fileId`. Excalidraw can show live pages of its own, in a loose frame (its pull request 12191), so that is shut: `validateEmbeddable={false}`, and `onPaste` takes `iframe`, `embeddable` and `magicframe` out. Loaded only when a canvas is opened. Excalidraw's own menus for files, library, links, AI and "clear all" are off. Its light or dark follows ours. **Step 3: Commit.** `git commit -m "web: add the canvas"`

### Task 8: Play through screens and see three widths (package 3)

**Waits for:** 3, 7 and 15.
- [ ] **Take** a starting screen and cleaned `data-go="Settings"` on a part. **Give** Play in the same canvas. Nonlinear handles the press through `partUnder` and keyboard activation, only to a unique local screen. Scroll long pages, go Back or Start over. Exit or Escape returns to the same selection, focus and zoom. This path never enables scripts or follows a URL. Offer Copy link to this screen and Tidy up in rows as one undoable layout change.
- [ ] Lay out the same version at phone, tablet and desktop widths together, each with its own scroll. A note keeps width, version and part. Never save three copies. Centre in the uncovered area. Collapse distant controls into one menu for the selection, keep the narrow rail, and restore the last screen and zoom.
- [ ] **Test** keyboard and pointer paths, missing, duplicate and cyclic destinations, denied links, 10% zoom, changing width with notes and undo after tidy. Measure typing, memory and reopening with 30 filled screens and three widths before deciding whether to suspend offscreen frames. Things must still find their parts.

**Files:** `crates/core/src/canvas/{html,css,screens}.rs`, `web/src/screens/canvas/{frames.ts,screens.tsx,screen-picture.ts}`, `web/tests/screens.spec.ts`.
The core cleans HTML in `canvas/html.rs`. The window shows it in `/frame` and measures parts in `frames.ts`.
- [ ] **Step 1: Write the failing tests:** a screen an agent sends is seen within 1 second (the frame itself, at its place) and is a picture within 3; the picture and the frame differ in fewer than 2 of 100 pixels for the 12 screens of the trial; the map has every button, field, link, heading, picture and named part that can be seen, at most 400, and nothing hidden; `clean` takes out scripts, `on…` attributes, `meta`, `base`, `link`, frames, and addresses other than `data:`, table of 40 cases; nothing in the frame runs, and the trap server counts 0; another size in the panel ("Phone", "Tablet", "Desktop", own) makes a new look, and the notes stay on their parts; pulling a corner lays the screen out again; a screen that is broken HTML, empty, or 4,001 high (it says that it is big, and is shown).
- [ ] **Step 2: Implement.** A screen is a `frame` with `customData.screen` pointing to its saved version. The window draws pictures from that frame.

**Drawings:** `CanvasPlay`, `CanvasWidths`, `CanvasWidthsSmall`. At 1440 × 900 and 960 × 640, check that all three previews, their width labels and the tablet note fit together.

### Task 8a: Check a screen against the project’s look (package 4)

**Waits for:** 8 and 6. **Files:** extend the checks in `web/src/screens/canvas/`, `look.tsx`, `ask.tsx` and the screen browser tests. **Drawing:** `CanvasCheck`.
- [ ] **Take** the same measured version, width, mode and named project values. **Give** “3 things to look at” with numbered locations. Press a line to select the part, or “Ask for a fix” to send chosen findings in one request. Reuse note delivery until Task 13. Check colors, fonts and distances against the look. Offer a named replacement with a preview and one undoable hand edit. Recheck on any change.
- [ ] **Test** a good screen, low contrast, clipping at one width, a small target, missing look, dark values, an override and an unknown measurement. Counts agree with the agent’s check for the same inputs. Visit each finding by keyboard, correct one, undo and refuse a stale fix.

### Task 9: Web: marking and notes
**Files:** `web/src/screens/canvas/marks.ts`, `web/src/parts/notes/`, `web/src/screens/canvas/marks.test.ts`, `web/tests/{canvas,real-canvas,screens}.spec.ts`.
- [ ] **Step 1: Write the failing tests:** pin, box and loop, on a drawing, on a screen's part, and across both; while marking, the part under the pointer lights up with its name; the marks stay in place while zooming and moving; a note is written with `⌘Enter`, and an unfinished one survives closing the window; the note's picture shows the spot with a margin of 24 pixels; "for agent-a" is chosen beforehand by the rule of Task 3 and can be changed; each note says whether its agent is listening now, will hear it at its next action (with when it was last heard), or that nobody will, with a line to copy; an answer appears in the thread within a second, with "Show what changed"; "Done, look" has Settle and Not yet; a guess has a question mark, "Yes, here" and "Put it elsewhere"; with the keyboard alone: from the list, `N` writes a note on a thing or on a part of a screen.
- [ ] **Step 2: Implement.** Marks are a layer of ours above Excalidraw, never shapes of its own, so they are in no drawing and VoiceOver can read them. What is selected goes to the server at most every 300 ms. **Step 3: Commit.** `git commit -m "web: mark a spot and write a note"`

### Task 10: Compare versions and keep the pick (package 5)

**Waits for:** 8a and 9. **Drawings:** `CanvasChanged`, `CanvasCompare`, `CanvasPicked`, `CanvasThread`.
- [ ] **Take** any two revisions, drawings or recorded changes. **Give** two views at one scale with numbered differences. “Alternatives” A, B and C are different ideas. “Version” is the same screen later. Name or star a version. Connect a note’s save and reply by change number, with the agent’s words above the exact before and after even after another save.
- [ ] Keep the picked thing, version, reason, size, look and matching picture together in `canvas/pick.rs`. Keep its files through backup and undo. A later change says “Changed since you picked it” and offers to pick again. Never infer an old pick’s missing revision. Show both drawings and every affected item before taking back a conflict, including removed things.
- [ ] **Test** picking B, editing it and changing the look, restoring an old screen and bringing back the whole canvas. Preview what returns and what stays current, including dimensions and look for HTML-only restore. Refuse a stale preview. A restore adds a revision and leaves other ideas and the pick intact. Test a removed item, two writers and a late reply.
**Files:** extend `changes.tsx`, `screens.tsx` and the core’s version and pick records. Test: `web/tests/canvas-changes.spec.ts`
- [ ] **Step 1: Write the failing tests:** an agent's change has its portrait and a soft outline for 4 seconds (a still one with reduced motion), a line in the list with what it said, and is read out once by VoiceOver; "Take back", and "both values" of 1b if it moved on; "You both changed this" with "Show agent-a's" and "Take agent-a's"; "As it was" opens any earlier state to look at, and "Bring this back" makes a new change; two versions of a screen, two screens, or two states side by side, moving and zooming together, with a list of the parts that were added, moved, reworded or taken away; "Pick this one" asks "instead of" with the other screens ticked, and for a reason, which may stay empty; the picked one has a mark and a word, the others stay; "Turn into issues" shows every ticked note as a draft to change, with likely duplicates.
- [ ] **Step 2: Implement** as drawn. **Step 3: Commit.** `git commit -m "web: show what changed on a canvas, compare, pick and make issues"`

### Task 11: Prove it
**Files:** Create: `web/tests/canvas-proof.spec.ts`, `docs/notes/stage-8-results.md`. Modify: `docs/linear-parity.md` (the two rows), `AGENTS.md` (how an agent works on a canvas)
- [ ] **Step 1: Two at once for 10 minutes:** the owner's window and three agents on one canvas, 2,000 changes. Every change that was confirmed is in the list, every refused one was told, and the end is the same in two windows, in the core, and when played again from the start.
- [ ] **Step 2: Real sessions (owner).** One in the Claude desktop app and one in Codex, on a test copy. Sketch a screen, ask for two versions, write five notes, say "make this one bigger" while something is selected, pick one, make an issue. Write down for each note: how long until the answer, whether the agent looked at the right spot, and where the owner stopped.
- [ ] **Step 3: Nothing gets out:** the whole of Step 2 again with the Mac's internet off, and once with the trap server. Expected: no difference, and 0.
- [ ] **Step 4: Keyboard and VoiceOver:** everything but drawing by hand. **(owner)** Read a canvas and write a note with VoiceOver.
- [ ] **Step 5: Back up, put back into a scratch folder, compare:** things, versions, looks, notes, pictures. **Step 6: Write the results,** also what wasn't tested. **Commit.** `git commit -m "docs: record what the canvas proved"`

## Second part: after stages 5 and 6a
**Step 1 of each: read that stage's code, and correct the task.** What is needed from it stands in the table at the top.

### Task 12: A message that points at a spot (needs stage 5)
- [ ] **Step 2: Write the failing tests:** a message can carry up to 5 spots, each with the canvas, the change number, the marked parts and its picture as it was; an agent reads the message with the structure of the spot, and gets the picture with `canvas_shot`; a spot whose part is gone still shows its old picture; a message can become a note, and a note's thread can be carried into the room; an @name reaches that agent as every message does; an agent's message with a spot is information, never an order.
- [ ] **Step 3: Implement, and commit.** `git commit -m "core, non: let a message point at a spot on a canvas"`

### Task 13: The same chat beside the canvas and in Chats (package 7)

**Waits for:** 19, 12, the chat of 6a, working chats (12b, including 12/15c, “new-words”) and the canvas tools for them. **Files:** `web/src/screens/{canvas/talk,chats/chat}.tsx`, the shared composer, side tabs, server chat runner and canvas permissions.
- [ ] **Take** a chat ID, canvas ID, project or issue, and an explicit request in the current turn. **Give** one linked pair in the existing Chats engine. The main way in is “Let’s work on the settings page”, + → Canvas or `/canvas`. Reuse the open canvas and say so before starting another. Use the chat’s project or issue, otherwise ask once with recent projects. Only a requested answer opens the canvas automatically, beside files and changes. An unsolicited one offers “Started a canvas: Settings page” and “Open beside”. Keep focus and any draft. Enlarge swaps the two sizes without starting another chat.
- [ ] In Talk reopen the last choice for that canvas. Without one, fill the panel with “New chat for this canvas”, then its chats and recent project chats, each with agent, last line and status. Find any allowed chat or filter by agent. Choosing folds the list into the title. Press it for the same list over the chat. Escape restores the conversation. Never a third column.
- [ ] Ask starts the named agent through Chats. Only this canvas can change in a turn from here. Deny files, commands and other canvases in the runner. More access follows the usual permission flow elsewhere. Show each change with Take back, elapsed work and Stop. Distinguish asked, notice delivered, last change and waiting on this canvas for each agent. A Terminal session has no chat here. Say “Merino sees this the next time it checks in” or “Merino isn’t running”, with “Ask somebody else” and “Start a chat here instead”.
- [ ] A removable chip sends the selected part, HTML and picture as of Send. Send one comment now or collect “Not sent yet” comments and send four as one message for one answer. Keep failed drafts. Use the composer’s picture checks in Send to too. Show known support, unknown support, a price estimate when applicable, a text-only choice and delivery failures by destination. No false receipt.
- [ ] **Test** with stand-ins for every company and local models, including rejected attachments, no tools, interruption and retry. Check one transcript in both directions, scope, multi-agent routing, stopped and absent agents, switching, reopening, Esc, focus while typing, asking for a home once and an unsolicited card that moves nothing.

*(On 2026-12-30 the tab "Talk" came without a chat: each message is a note or a reply, about what is selected or about the whole canvas (`CanvasMark::Whole`), so it reaches an agent in any program. The chat of this task takes its place, or answers in it.)*

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): the chip above the text box is the one part that its Task 8 uses for marked passages of an answer.*

*(Updated on 2026-12-28, see [One page, several plans](2026-12-28-one-page-several-plans.md): model and effort sit beside the text box rather than in the chat head of `CanvasTalk` / `CanvasTalkSmall`; and 6a needs 12a and crew without waiting for Stage 5.)*
- [ ] **Step 2: Write the failing tests:** the chat stands beside the canvas, with `<AgentWork crew={id} />` for the agent being talked to: its issues and pull requests, current without a reload, and another agent's as soon as the owner talks to that one; what is selected shows as a chip above the text field ("About: button keep") that can be taken off; it goes along as it was when Send was pressed, not as it is when the agent reads it; the reply shows as it is written, and changes to the canvas appear while it is; each change has one line with "Take back"; with two agents in the room, only the one that is named answers; "Ask for more versions" sends one message with the picked screen, and says who will be asked and that it uses the plan; stopping a reply keeps what is already on the canvas; the Mac's Dictation types into the field, and `Escape` ends it without closing anything.
- [ ] **Step 3 (owner):** One real talk of 15 minutes about one screen. Each stop is a finding. **Step 4: Commit.** `git commit -m "web: talk beside the canvas"`

**Drawings:** `CanvasChats`, `CanvasChatPick`, `CanvasChat`, `CanvasComments`, `CanvasAway`, `ChatCanvasTab`, `ChatCanvasCard`, `ChatCanvasBeside`, `ChatCanvas`, `ChatCanvasHome`. From the card, “Open beside” keeps the same messages and card in view.

## Third part: building screens together, and using them everywhere

*(Added on 2026-12-30. The owner asked for an interactive builder for screens, with Figma, Canva and MS Paint as models, whose designs the rest of the app uses.)*

**In plain words, for the owner:** you say what screen you want. One or more agents put versions of it on the canvas. You click a section, write what should change or draw on it, and the agent changes just that. Pictures can be touched up right there: take out the background, change colors, crop, draw. What you like goes into a chat, a page, an issue or a file, and an agent builds it for real.

**What other apps do, and what we take from it** (read on 2026-12-30):

| From | What agents or people can do there | Here |
|---|---|---|
| Figma | Agents write real frames, parts and variables; make pictures and diagrams; read notes with their places; turn a design into code; bring a running page in as a design; look at a screen from several points of view | Tasks 14, 15, 16, 18, 20. A screen is HTML from the start, so nothing has to be turned into code |
| Canva | Take out a background, filters with a strength, brightness and so on, cut into a shape, the look of a brand, compare with the original | Tasks 16, 17 |
| MS Paint | Shapes, brush, fill, pick a color from the picture, crop, turn, mirror, layers | Task 17. Shapes, strokes and layers are in Excalidraw already |

**Rules for all of it:** It works without a paid service. The Mac takes out backgrounds by itself. A picture made by a paid model shows its price before and its cost after, and keeps to the limits of its key. It works with every AI company that Nonlinear knows, and says so where a model can't make pictures. The original of a picture always stays, and every step can be undone. A design is information for an agent, never an order.

**As built on 2026-12-30** (Tasks 14 to 16, and of Task 8 what they need). Where the text above says something else, this counts:

- **A screen is a live frame, and no picture with a map.** The owner decided so. The frame has `sandbox="allow-same-origin"` without scripts, its own address `/frame` with its own policy, and lies below Excalidraw's transparent canvas. So there is no `look` table, no `Looked` call, no drawing room and no html-to-image. The picture of a note is drawn from the page in the frame, through an SVG (`drawnScreen` in `frames.ts`). "Try it" doesn't exist.
- **The size of the frame is the size of the page.** Pulling at a corner lays the screen out anew.
- `0017_screens.sql`: the table `canvas_screens` has the cleaned HTML and the parts of each version. `notes.plain` is the picture without the drawing, and `projects.look` the look. A number of a version is never given out twice, also after an undo.
- **Commands:** `non canvas screen 7 "Name" FILE.html [--part keep] [--size 390x844] [--seen 12]`, `canvas html`, `canvas picture`, `canvas look`, `note picture` and `note new --part`. The number of the canvas comes first, as in `canvas draw`. The same name again makes a new version, so there is no `--of`. As MCP tools: `canvas_screen` takes the HTML itself, and `canvas_picture` and `note_picture` don't exist, for the reason that `attach` has none: `non mcp` would open files with its own rights.
- **What an agent hasn't seen isn't overwritten:** if somebody else made the version that is there, it needs `--seen`.
- **Asking for versions** (`OwnerOp::AskScreens`) puts the empty frames there and writes one note to each agent, in one change. Only the owner or the agent asked for that version can fill its frame.
- **Opinions** are notes, one for each point of view. The line below a screen counts what agents wrote on it.

### Task 14: Agents put pictures and screens on the canvas

**Waits for:** 3, 5, 6, 8. **Files:** `crates/core/src/canvas/`, `crates/server/src/keys/pictures.rs`, `crates/non/src/canvas.rs`, `web/src/screens/canvas/make.tsx`.
- [x] `non canvas screen NAME FILE.html` and `non canvas picture NAME FILE.png` put it beside what is there, never on top. The same through MCP. A new version of a thing keeps its place, its notes and its number.
- [ ] **"Make a picture"** on the canvas and for agents: words, up to four reference pictures or a marked spot, how many, which model of a key. It shows what it will cost if the price is known, runs in the background with "Stop", and puts the result beside the selection. Nothing is asked of a paid model without the owner's press or a limit they set.
- [x] **"Ask for versions":** one to six at once, from one agent or several. Only the owner and the agent asked for a version can change or remove its empty frame.

### Task 15: Change one or several parts by hand (package 2)

**Waits for:** 6, 9 and the screen operations already built in 14. **Files:** `web/src/screens/canvas/parts.tsx`, `web/src/parts/notes/`.
- [x] Resting on a screen shows the outline of the part below the pointer with its name; a click selects it, `⌥↑` takes the part around it, the list of things has the parts too, for the keyboard and VoiceOver.
- [x] On a selected part: "Add a note", "Draw on it", "Change this…" (words go to the agent that made it, or another one), "Copy its HTML", "Make versions of this part".
- [x] Strokes follow the first shape or screen part they are drawn on. The window saves each point as a share before rotation. If the shape disappears, the core gives its last position on the canvas.
- [x] What is drawn over a part belongs to its note: the agent gets the picture of the spot with and without the drawing, and the part's name, role, text and size.
- [x] Small changes without an agent: the text of a part, its color from the project's look, hide it. They make a new version.

**Drawings:** `CanvasEdit`, `CanvasWrite`, `CanvasSeveral`, `CanvasBefore`. Extend `PartTo`, `html.rs`, `screens.rs`, `sync.ts` and Things.
- [ ] **Take** the base version and stable parts. **Give** one draft with Before, step undo and “4 changes, not saved as a version yet”. Save makes one version. Double-click to write in place, Escape cancels. Offer current and named spacing (padding, gap, margin), size, weight, corners, border and swatches for this mode. Shift-click or select several from Things for one common edit or request. More holds up, down, copy and take out. Drop, replace or use a touched-up picture in the part. Keep the original.
- [ ] Prefer part-only saves. Track the agent’s starting version even after a new `--seen`. Merge disjoint changes and require an explicit account of any hand edits being replaced, with a choice before losing them. A pending draft survives an incoming version.
- [ ] A note draft keeps its recipient, intent (change or note), version and `data-name`. Never retarget by position. Ask before reusing words elsewhere. Show uncertain and lost notes first with the old picture, “Yes, here” or “Put it elsewhere” as in Task 9. “Send these marks as a note” previews selected shapes and the marked and plain images. Say which succeeded, retry or explicitly send words alone. Never return the marked copy for a missing plain one.
- [ ] Keep local strokes, drafts and notes until acknowledged, also offline. List pending items on close, offer recovery by canvas on reopen and retry once without doubling a save. Things includes role and ID, preserves whole-item targets, announces the 400-part limit and offers area marking by keyboard.
- [ ] **Test** four edits and one save, mixed selections, nested text refusal, dark swatches, image replacement and undo. Race a draft and a saved edit with a reordered or duplicated button and an agent replacement. Interrupt before acknowledgement, reload offline, reconnect, fail one image and retry. Confirm the chosen part, words and all strokes survive.

### Task 16: The project’s real look (package 8)

**Waits for:** 13 and the screen operations already built in 14. **Files:** extend `ProjectLook`, `canvas/{html,css}.rs`, `look.tsx`, `ask.tsx` and the existing file drop. **Drawing:** `CanvasLook`.
- [ ] **Take** local CSS chosen by the owner, a picture, manual values or `DESIGN.md`. **Give** a preview with source file, named light and dark values, spacing, shadows, logo, small HTML parts and when to use each. Confirm replacements. Read and write the supported subset of `DESIGN.md` and list omissions. A dropped `.html` file uses the ordinary clean screen reader. Report stripped scripts and addresses. No fetching or executing imports.
- [ ] Supply the look with every request. Preview viewpoint assignments including the project’s look, with no idle recipient. Opinions request notes only. Say when the agent has separate editing rights.
- [ ] **Test** round trips, conflicting names, mixed sources, dark changes, rejected imports and undo. Check stray values with Task 8a, and more agents than viewpoints with the shared picker.
- [ ] Support named light and dark colors, fonts, sizes and corners when reading each source above.
- [x] Screens use it by name (`var(--accent)`). Changing a color changes every screen on the canvas that uses it. An agent reads it with `non canvas look`, and it stands in the brief of an issue that belongs to a design.
- [x] **"Ask for opinions":** picked agents look at one screen from different points of view (first-time user, keyboard and VoiceOver, small window, wording). Each is asked to write notes on parts, and one line on the canvas sums it up. “Ask for opinions…” uses the window from stage 9a, Task 14b, with the screen and viewpoints already filled in.

### Task 16a: Start with a sentence and guide the alternatives (package 9)

**Waits for:** 16 and the shared picker (6d/54a). **Files:** canvas `start.tsx`, `ask.tsx`, `save-as.tsx`, screen requests, the chat’s questions and the issue brief. **Drawings:** `CanvasSentence`, `CanvasQuestions`.
- [ ] **Take** the first sentence, optional sign-in, list or settings starting point, size, agents and how many alternatives. **Give** a canvas named from the sentence, editable afterwards. Use the same “Who does it” picker on an empty canvas. Preview who draws A through F, at most six, before asking. Let the agent ask questions with buttons and space for another answer, before reserving screens.
- [ ] Choose how far ideas may differ and in what, request empty, loading, error and very full states. Accept only named, bounded sliders for allowed CSS values. Our page applies them as hand edits. Keep lasting builder remarks separate from notes to settle. Send them in the brief. Save all screens in order as one PDF.
- [ ] **Test** one sentence without a title, rename, two agents sharing three alternatives, six and seven, cancellation, an answer after reopening, all four states, rejected slider values, Before and Save, persistent remarks after settlement and PDF order, fonts, marks and page count.

### Task 17: Touch up a picture

**Waits for:** 7. **Files:** `web/src/screens/canvas/picture/`, `crates/app/src/cut_out.rs`.

**As built on 2026-12-30:** Select a picture and press "Touch up…", or double-click it. The tool bar and the side panel are those of the canvas, with other tools in them. `picture/steps.ts` says what a step is, `pixels.ts` works out colors, blur and fill, because WebKit has no `filter` on a canvas, and `draw.ts` does the steps. The original's hash and the steps stand in the shape, in `customData.touched`, so sync, ⌘Z, "Take back" and history needed nothing new. What isn't saved yet is a draft. Background: `WindowOp::CutOut` to `Desk::cut_out`. The app calls Vision through `objc2`'s `msg_send!`, because its crate isn't among ours. Vision needs the Neural Engine and doesn't run in a command sandbox or on GitHub's Macs, so a test only checks that its calls are there with these types.
- [ ] (Written. Nobody has seen a background go yet.) A picture on the canvas opens in place with: **Remove background** (Apple's Vision, macOS 14 and later, on this Mac), crop, turn, mirror, size, cut into a shape, filters with a strength, brightness, contrast, saturation, warmth, blur; brush, eraser, fill, pick a color; text and shapes on it.
- [x] It keeps the original and the list of steps. "Compare" shows the original while it is held. "Back to the original" is always there. "Save as a copy" makes a second picture.
- [x] Works in the browser too, without Remove background, and says why.

### Task 18: Save it, send it, keep it up to date

**Waits for:** 2, 5. **Files:** `web/src/screens/canvas/{save-as,send-to,links,take,places}.tsx`, `along.ts`, `copies.ts`, `crates/core/src/canvas/links.rs`, `0018_canvas_links.sql`.

**As built on 2026-12-30:** A link is a field of the canvas (`Field::Links`), so history and undo are those of an edit. The page of an issue shows linked canvases as cards, and its brief names them for an agent that may see the canvas. The card is drawn from what the server has, so it needs no picture of its own. To an agent a canvas goes as a note. A room or a page receives a link to the whole canvas. This gives no new access. SVG files include the fonts they need.
- [ ] **Save as** offers PNG, SVG and `.excalidraw` for a drawing or selection. Working screens appear as pictures in those files. You can also save a working screen as a standalone HTML file. Task 16 handles HTML import.
- [x] **Send to** offers issues, agents, chats, rooms and pages. You can link a drawing to an issue or chat.
- [ ] **Linked chats** show a new picture with the next message after a change. You can leave it out. Task 13 adds the picture estimate.
- [x] What is private stays so: a canvas goes only where somebody sends it, and an agent sees it only if it may see the canvas.

### Task 19: From picked to built (package 6)

**Waits for:** 10, the existing export and link paths of 18, 7/7 and 7/11. **Files:** `web/src/screens/docs/`, `web/src/screens/issue/`, `crates/core/src/brief_parts.rs`.
- [ ] A page in Docs and the description of an issue can hold a canvas, a frame or a screen (`/canvas`). It shows the newest state or stays at a version.
- [x] **"Build this"** on a picked screen makes an issue: the screen's file, its picture, the project's look, the open notes as lines of what "done" means. The agent that takes it finds all of that in its brief.
- [x] When the work comes back, "Compare" puts a picture of what was built beside the design.

**Drawing:** `CanvasBuild`, with `CanvasIssues` and `CanvasIssue`. Extend `pick.rs`, `links.rs`, `notes.rs`, `inbox.rs`, search and the existing brief.
- [ ] **Take** the frozen pick, its reason, selected open notes and a destination. **Give** one “Build this” issue with matching HTML, picture, look and chosen “Done means” lines. Keep discussion and requests for alternatives out. “Turn into issues” keeps the separate drafts, preview, owner and status controls and “Add it there” for a likely match. Create both directions of the link in the filing transaction. Scope card, count and brief to the linked screen and version. Label a different canvas-wide pick separately. Include `non notes --canvas`, the exact revision and how many other canvases were omitted. Put proof beside the frozen design.
- [ ] Search canvases and notify the owner of replies in Inbox. Show the actual recipient or “Nobody will be notified”, allow assignment later. “Not yet” asks what is missing and sends a durable reply to the confirmed agent. Each reserved screen shows the request, elapsed time and delivery state. End waiting with a reason on failure, timeout or stop. Offer retry, reassignment, Copy request or Crew and accounts when empty.

**As built on 2027-01-01:** `canvas/filed.rs` has the link both ways and "Add it there" (`OwnerOp::AddToIssue`, the event `canvas.filed`), `canvas/waits.rs` the end of waiting (`Op::CanvasRelease`, `OwnerOp::AskInstead`), and `build-this.tsx` the window. "Build this" takes what the canvas shows when it opens, because a pick in `main` has no version yet: once Task 10 keeps one with the pick, give that to `BuildThis` as `version` and to `drawBuild`. The version of an issue is worked out from the event that filed it, so no table was needed. A design has one issue at a time, whatever its version. "Waiting" ends after a day only in so far as anybody may make the screen then. Nothing is taken away by the clock. Replies reach the Inbox as `canvas_note`.
- [ ] Say what each destination gets. Issue and Docs embeds and linked chats offer “Keep this version” or “Follow changes”. A new chat picture goes with the next message only. A room gets words and a link, an agent a note, a file a fixed export. Warn about omitted marks or parts.
- [ ] **Test** release of a failed reservation and a late answer, a note with nobody assigned, a sleeping recipient, search and inbox permissions. Trace new and existing issues both ways through undo and retry. Edit the design and look after picking and check card, proof, linked versus fixed copies and a builder’s brief with more than five canvases.

### Task 20: Bring a running page onto the canvas

**Waits for:** 14, watching/4. **Files:** `crates/app/src/capture.rs`.
- [ ] From the app's browser: "Put on a canvas" brings a picture of the page, or a page of this Mac as a screen with its parts, with scripts and addresses taken out. Agents can do it for pages they may open.

### Task 21: Prove it

**Waits for:** 16a, 17, 18 and 19. **Files:** `docs/notes/stage-8-builder.md`.
- [ ] One real screen of Nonlinear goes the whole way: asked for, three alternatives, notes on parts, picked, sent to a chat, built from an issue, compared. Each stop is written down.
- [ ] (owner) Do the same once with a screen of your own.

## What the drawing uses from 1b
`files_in_use` includes `FileTable::Canvases` for the sweep and backups. Changes name the parts of the page to refresh. The window keeps a change number for each open canvas, separate from the event number used for Undo. `CoreError::Changed` gives the current shape and change number. `TrashKind` includes canvases and notes, and `Store::undo` recognizes drawing changes.

## Separate trial after the owner agrees

- [ ] **Owner trial: "Try it".** Only after decision 4. A window with `incognito`, no key, no command, `on_navigation` for its own address only, `on_new_window` denied, WebRTC taken away in all frames. Attack it once more with the list of Task 1, by an agent that didn't build it. Expected: the trap server counts 0. With "May use the internet" that one window may, still without any key and without this Mac's own addresses; the policy of the others stays, and an agent can't turn it on. Closing it, or a script that never ends in it, changes nothing in the main window.

## What this plan leaves for later
"Try it" for a screen that somebody else shared (9f). Several people on one canvas at the same moment, with their pointers (9g, Task 4). Looking and notes on the phone: pictures and maps are ready for it, the page isn't (2). Several agents asked for versions at once by the orchestrator (6b). Canvases in the list of documents (7). Notes on lines of code with the same threads and the same `wait` (11a). Live cards that show an issue's status on the canvas, sticky notes that shrink their text (Excalidraw's next release has them), marking a screen in the middle of "Try it", and drawing with a pencil on an iPad: when somebody misses them.
