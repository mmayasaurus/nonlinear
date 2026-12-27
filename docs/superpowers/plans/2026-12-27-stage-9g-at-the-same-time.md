# Stage 9g: at the same time. Short design and Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Any number of people have the same page, canvas or board open, all change it, and each sees the others do it.

**Architecture:** Whoever has a thing open is in its live room, a part of the carrier that passes sealed messages on and keeps nothing. A page has a live text beside its Markdown, only for as long as several are in it. Canvases and boards stay lists of things, and the home decides. Without a line everything goes as in 9f.

**Tech Stack:** that of 9f, and Yjs with Milkdown's part for it, and `yrs`.

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, section 2.13 (stage 9g). It builds on `2026-12-26-stage-9f-people-and-security.md` (rights, logs, lines, signatures: its Tasks 6 to 7d), on `2026-12-26-stage-7-files-and-docs.md` (joining by pieces), on `2026-12-26-stage-8-the-canvas.md` and on `2026-12-27-where-it-runs.md` (the carrier's rooms). Until the evening of 2026-12-27 it was a part of 9f, with the task numbers 18 to 23.

**In plain words, for the owner:** you and others write in the same page or draw on the same canvas, and you see each letter and stroke as it comes, with a face, a name and a color. The same works between your own Mac and your phone. If somebody's connection breaks, both go on, and it comes together later.

# The short design

Whoever has a page, a note, a text file in a docs folder, the text of an issue, a canvas or a board open is in its *live room*. Letters, strokes and pointers go to all others over the line, sealed with the key of its log and signed, and are kept nowhere on the way. Faces at the top say who is there. A press on one goes to where they are, "Follow" stays with them until one moves by oneself. With "less motion" nothing glides.
- *Pages: Markdown stays the truth.* From the second person or device on there is a **live text** beside it (Yjs), made by the home from the newest version. The home writes Markdown back after a pause of 3 seconds, at least every 10 seconds, and when the last one leaves. Then the live text is thrown away.
- **The live text of a page is the editor's own tree and not Markdown.** Milkdown's part for it binds a tree called `prosemirror`. So the core can check it, count it and pass it on, but it can't read it. The page that isn't shown, which stage 8 builds for pictures (the drawing room), makes the live text out of Markdown and Markdown out of it. Then the core does what stage 7 does: `keep_spelling` and `join`, so what nobody touched stays byte for byte. If that page doesn't work, the window of somebody who may change it sends the Markdown.
- *Agents* still send whole texts. The core joins them by pieces, and only the changed pieces go into the live text. A piece in which somebody's cursor stands waits.
- *Canvases* have no live text. They are things, and the home decides, as in stage 8. Everything goes out at once. If two move the same thing, the later one counts, the other state is in the list of changes, and one press brings it back. In a note only one writes at a time: the frame says "Person B is writing here".
- *Undo* is each one's own.
- **If a line is gone,** one writes on: "Person B isn't connected right now. What you write is kept." When both are back, it joins. **If the home sleeps,** the others go on together. Who may make the live text then is decided by the room's order: the first one. Each keeps it on their own side, and when they leave, **the changes of the live text themselves** go to the home as mail, with what it began from, and not the whole Markdown: such changes may come in any order and more than once, so the home puts them together without a question. Two live texts that began apart are joined by pieces, and a piece that both changed is shown to both. Whoever comes when the others have left sees what they wrote only after the home woke, in pages and in rooms, and it says so.
- *Who wrote what* goes by the signature: new letters count for whoever sent them. What one passes on of others after a break is their word for it. Those who may change a text can do that anyway.
- *One person with two devices* gets the same.
- *Boards and lists* are live, too: a card in somebody's hand has their color and moves for all. "If two move the same card, the later one counts."
- **Typed letters go out before anybody can look through them.** What is pasted, dropped in or sent as a whole message is looked through on the sender's side first (9e, Task 10b), and so is what an agent puts in. What was typed is looked through when the page is written back, and then the owner is told what the others have seen already.

**It works when:** A letter or a stroke is at the others within half a second, with up to 6 who write. 2, 5 and 25 who write end with the same page and the same canvas, and no word is missing, also after lines broke and the home slept.

## What it costs

What comes in counts, 20 messages as one request. What goes out is free. So each one bundles, and **all live rooms of a home together send at most 20 bundles a second.** One bundle has letters and pointer together. The time between two is 100 ms, or 50 ms for each one who is sending right now, if that is more:

| Sending at the same time | Bundles for each, a second | Requests in 8 hours without a pause |
|---|---|---|
| 2 | 10 | 28,800 |
| 5 | 4 | 28,800. Without this rule 72,000, and then the day is nearly gone |
| 10 | 2 | 28,800 |
| 25 | 0.8 | 28,800 |

It is the number of those who send that counts, and not of those who watch: 25 who watch two are the first line. Two hours of it a day are 7,200. **What gives way is the time between two bundles, never a letter.** Up to about 6 who send, the aim of half a second holds; with 10 it is about 0.6 seconds, with 25 over a second. When half of the day is used, the time doubles, and the page says so. *Pointers alone:* 25 people who only move theirs would be 45,000 requests an hour at 10 a second. So with more than 10 in a room only those send theirs who changed something in the last minute or whom somebody follows. Nothing goes out while nobody else is there.

## The attacks first

Those of 9f, and:

| Who | What they could do | What stops it | What stays possible |
|---|---|---|---|
| Somebody in a live room, with a changed app | Send without end, so that the sharer's day is used up. What comes in counts, also if everybody drops it | The carrier closes a line that sends more than the home allows it, and the wait until it may come back doubles. The home is told who it was | The first seconds of each try. "Suspend" ends it |
| Somebody who may only look | Send changes, or go on after they were taken out | Every message is signed, and everybody who gets it goes by the sender's right. With "Taken out" the room has a new key | Nothing known |
| Anybody in the room | A live text that grows without end or is built to be slow, a pointer with a name of 10,000 letters, a script in a page | Limits for size and pace. That person then sends changes as in 9f. Text stays text | A moment of slowness |
| Whoever carries it | Hold back, change the order, begin twice, show two people different texts | Numbers, and the home's own state. While the home sleeps, each one's changes go to it by mail | What each sees can differ until the home wakes |

# What can be set

Money and rights are always in sight. The first choice is in bold.

| Setting | Choices | Its sentence | Where | Task |
|---|---|---|---|---|
| Live bundles | **20 a second for all together** / any number | "More uses more of the day's allowance." | People, folded | 2 |
| Work live in this | **Yes** / No, then changes go as in 9f's Task 7b | "What you type is at the others at once. Nobody looks through it first." | At the first letter typed while others are there, then behind the faces, in sight | 2, 5 |
| Show where I am | **Yes** / Only that I am here / No | "Others then don't see your cursor." | People, in sight | 5 |

# The build plan

## Global Constraints

Those of 9f, and:

- **New packages for working together,** read on 2026-12-27: `yjs` 13.6.33, which brings `lib0` 0.2.121 and that `isomorphic.js` 0.2.5; `y-protocols` 1.0.7; `y-prosemirror` 1.3.7; `@milkdown/plugin-collab` 7.27.0, which brings only parts of Milkdown that `kit` has; `y-codemirror.next` 0.3.6. In Rust `yrs` 0.28.2 with its feature `small-client`: 34 packages, of which `yrs`, `arc-swap`, `dashmap` and `smallstr` are new to us and `async-trait`, `hashbrown`, `proc-macro2` and `syn` come in one more version. All are MIT, or MIT or Apache-2.0. `yjs` 14 isn't out; `yrs` counts its writers as that one will, and without `small-client` it doesn't fit 13.
- **What isn't open at two places sends nothing.** A person alone notices nothing of this stage.

## Review Focus

1. **Three write while the home sleeps, and leave one after the other.** Pinned in Task 3.
2. **A secret that is typed or pasted while others are there.** Pinned in Tasks 2 and 6.
3. **What nobody touched changes all the same,** because the live text isn't Markdown. Pinned in Tasks 1 and 3.
4. **The free day is used up by typing.** Pinned in Tasks 2 and 6.

## Order

```
1 trial ─ 2 the live room ─┬─ 3 pages ─────────────┬─ 5 faces, "since you were last here" ─ 6 attack, proof, the yes
                           └─ 4 canvases and boards ─┘
```
Pages wait for stage 7's Tasks 3, 4, 7 and 8 and stage 8's Task 8 (the drawing room); canvases for stage 8's first part.

All of it counts for both kinds of people, with a Nonlinear and in the browser or on the phone. Not for the files of a repository: Git joins those.

**For one person with two devices this can come right after stages 2 and 7:** Tasks 1, 2, 3 and the faces of 5, with a log that only one's own devices are in, the carrier's rooms, and the drawing room built here. Nothing of 9f's Tasks 5 to 13 is needed. It changes the door of stage 2, so that stage's Tasks 2 and 14 (threat model and attack) are done again for it, and it gets a yes of its own.

### Task 1: The trial
**Files:** Create: `docs/notes/stage-9g-trial.md`. Trial code stays in the scratch folder
- [ ] **Step 1: Try, with made-up texts:**

| Question that no page answers | If it doesn't work |
|---|---|
| Can the page that isn't shown make a live text out of Markdown and Markdown out of it, for the 60 notes of stage 7, also after an hour in the background? | The window of somebody who may change it does that. If that fails, too: taking turns, "Person B is writing. You can when they stop" |
| Milkdown's source says of keeping untouched text: "Leave this off there, or give every editor the same source with `setMarkdownSource`". With the same source for all, and with it off and `keep_spelling` behind it: does only what was changed change, for the 60 notes? | The better of the two. What still changes is named, and such a page asks first |
| Does `yrs` with `small-client` take what `yjs` 13 sends, and the other way round, 10,000 random changes? | The core only counts bytes and passes on; the page checks |
| Two tick the same box, add a row to the same table, make a list out of the same lines, at the same moment | A piece that breaks is joined as in stage 7, and both are shown |
| `⌘Z` with `yUndoPlugin`, after others wrote in between, and after a line came back | Undo ends where the line broke, and says so |
| Two begin at the same moment while the home sleeps. `applyTemplate` only looks whether the text is empty | The room's order: only the first may begin. The second's live text is dropped before a letter is in it |
| One copy each of `yjs` and of ProseMirror in the built page? | `overrides`, and a test that counts them |
| `updateScene({ collaborators })` 10 times a second with 2,000 things and 10 pointers: no frame over 32 ms? | 5 times a second, then our own layer for pointers above the canvas |
| Does an iPhone keep a signing key that can't be copied out as well as the one for opening (stage 2, Task 3: 7, 14 and 30 days)? | Pair again, as there |
| How long do locking, signing, checking and opening take for each bundle, on the slowest Mac and an iPhone? | Over 2 ms: one HPKE setup for each sender and minute, by the standard's own counter |
| What does one object at Cloudflare do with 20 bundles a second to 100 lines, in computing time on the free plan? (no page says a number for free) | Fewer bundles, and the table is corrected |

- [ ] **Step 2: Decide, and correct Tasks 2 to 5.** **Commit:** `git commit -m "docs: record what the trial of working together showed"`

### Task 2: The live room
**Files:** Create: `crates/wire/src/live.rs`, `crates/wire/fixtures/live.json`, `crates/server/src/live_room.rs`, `web/src/live/{room,pace}.ts`. Modify: `line.rs`, `web/src/phone/line.ts`. Test: `crates/server/tests/live_room.rs`, `web/src/live/room.test.ts`. **Interfaces, consumes:** the line, `seal_for`, `open_from` (9f, Task 6b); the carrier's *Room* and *Count*. **Produces:**
```rust
pub enum LiveKind { Here { looks: bool }, Gone, Pointer(Pointer), Text(Vec<u8>), Begin { from: Hash, state: Vec<u8> }, Want { have: Vec<u8> }, Draw(Draw), Holds(Vec<u32>), Writes, Saved { version: u32 } }
pub struct Live { pub room: i64, pub turn: u32, pub n: u64, pub kinds: Vec<LiveKind> }        // `n` counts for each sender and turn; `turn` is new each time that a room begins
pub fn may_send(right: Right, kind: &LiveKind) -> bool;                                       // pure, the same table in the web
pub fn every(sending: usize, day_used: f32) -> Duration;                                      // pure: max(100 ms, sending * 50 ms), twice that from half of the day on
```
- [ ] **Step 1: Write the failing tests,** with 2, 5 and 25 stand-ins:
```rust
what_one_sends_all_others_get_within_half_a_second()          // up to 6 who send, line of 60 ms; the slowest of 1,000 is printed
twenty_bundles_a_second_for_all_together()                    // 1, 2, 5, 25 who send, in 1 and in 3 rooms; and no letter is missing at the end
a_changed_app_cant_use_up_the_day()                           // 1,000 a second for an hour, by "Can look" and by "Can change": under 1% of a day
nothing_goes_out_when_nobody_else_is_there()                  many_who_watch_cost_nothing()
what_is_pasted_is_looked_through_before_it_goes()             // and what an agent puts in; a typed key is told to the owner when the page is written back
can_look_sends_and_nobody_takes_it()                          // `may_send` by every right and kind
taken_out_a_second_ago_hears_and_says_nothing()               // the log's new key ends the turn
an_old_message_again_does_nothing()                           // same number, an old turn, another room
a_carrier_that_holds_back_or_turns_round_is_noticed()         // a gap brings `Want`; 2,000 lies, and at the end all have the same or say that they don't
a_line_that_breaks_twenty_times_loses_nothing()
the_carrier_keeps_nothing_of_a_room()                         // its files, after an hour; and no marker word anywhere
```
- [ ] **Step 2: Run** (`cargo test -p nonlinear-server --test live_room`, `npm test` in `web/`), **implement, run again.** Expected: 12 passed. Straight to this Mac, where a phone's way is set so (stage 2), the same messages go over that line, without Cloudflare's count. **Commit:** `git commit -m "wire, server, web: a live room for whoever has the same thing open"`

### Task 3: Pages at the same time
**Files:** Create: `crates/core/src/pages/live.rs`, `web/src/parts/page/live.ts`, `web/src/parts/text/live.ts`, `web/src/looks/live-page.ts` (in the drawing room). Modify: `crates/core/src/pages/{write,versions}.rs`, `web/src/screens/docs/sync.ts`, `web/src/screens/issue/`. Test: `crates/core/tests/live_pages.rs`, `web/tests/live-page.spec.ts` (three real windows, a real server, `non` as an agent). **Interfaces, consumes:** `join`, `keep_spelling`, `write_page` (stage 7). **Produces:**
```rust
pub struct LiveText { /* yrs::Doc, who has which number, the version it began from */ }
PhoneOp::LiveChanges { page: i64, turn: u32, from: Hash, update: Vec<u8> }                       // mail: what somebody has of a live text that the home slept through
LiveText::take(&mut self, from: PersonOrMe, update: &[u8]) -> Result<Took, NotTaken>;          // NotTaken::{Broken, AnothersNumber, TooFast, TooBig}
Store::live_begin(&self, page: i64) -> Result<Begin, CoreError>;                               // the newest version, with its hash
Store::live_save(&self, page: i64, markdown: &str, by: &[Writer]) -> Result<Wrote, CoreError>;  // `keep_spelling`, then `join` with what came by other ways, then `write_page`
```
  For Markdown shown as text, and for text files, the live text *is* the text (`Y.Text`), so there the core reads and writes it by itself with `yrs`.
- [ ] **Step 1: Write the failing tests:**
```ts
"three write for ten minutes, each in their own paragraph and all in one: all have the same, and every word is there"        // 40 seconds, faster keys; again with 5 and 25 stand-ins
"what nobody touched stays byte for byte"                                    // the 60 notes, one word changed by each of two
"an agent changes 3 places while two write; the piece with a cursor waits"   "an agent that leaves out a person's paragraph is refused as in stage 7"
"⌘Z takes back my step and never theirs, also after they wrote behind it"
"the line is gone for a minute, both write in the same paragraph, both are there"
"the home sleeps, three go on, leave one after the other while the rest write on, the home wakes: every word is in the page, once"      // the mail in any order and twice; also when all three stop hard
"written hours apart in the same piece: both are shown"
"a page is written back after 3 seconds, and its live text is gone when the last one leaves"     // 8 hours of writing leave no more behind than the versions
"a version names everybody who wrote in it"
"an update with another one's number, a broken one, one that grows without end, one built to be slow: dropped, and only that person falls back to sending changes"
"a script, a frame, a name of 10,000 letters in a cursor: text, cut"
"an issue's text, its Done means, a note in a folder, a text file: the same"
```
- [ ] **Step 2: Run, implement, run.** Expected: 13 passed. **Commit:** `git commit -m "core, web: write in the same page at the same time"`

### Task 4: Canvases and boards at the same time
**Files:** Create: `web/src/screens/canvas/live.ts`, `web/src/screens/issues/live.ts`. Modify: `crates/core/src/canvas/{draw,join}.rs`, `web/src/screens/canvas/{sync,excalidraw}.ts`. Test: `crates/core/tests/live_canvas.rs`, `web/tests/live-canvas.spec.ts`

In Excalidraw 0.18.1, by its source, there are `isCollaborating`, `onPointerUpdate`, `updateScene({ collaborators })` with a pointer, a name, colors and the chosen things of each, `userToFollow`, `onUserFollow` and `CaptureUpdateAction`. `updateCollaboratorPointer` and `animateTransforms` aren't in its `types.ts`, though the site speaks of them, so nothing here uses them. We glide pointers ourselves, and not with "less motion".
- [ ] **Step 1: Write the failing tests:**
```ts
"a stroke shows while it is drawn, and is one change when the hand lets go"
"two move the same thing: the later one counts, the other is in the list, one press brings it back"      // 2, 5 and 25 stand-ins; by the home's order, and by the room's order while it sleeps
"what somebody holds has a frame in their color, and their name in words"
"a thing that somebody took away while another holds it stays with the hand, and both are told"
"⌘Z is each one's own"      "a note says who is writing in it, and the later one waits"
"the home sleeps, three draw 300 changes, it wakes: the same canvas for all, and every state is in the list"
"Can look moves something with a changed app: nobody sees it move"
"ten pointers with 2,000 things: no frame over 32 ms"
"a card in somebody's hand has their color, and two who move it end with the later one and both are told"    // list and board, 200 issues
```
- [ ] **Step 2: Run, implement, run.** Expected: 10 passed. **Commit:** `git commit -m "core, web: draw on the same canvas and move the same cards at the same time"`

### Task 5: Who is here, and what is new
**Files:** Create: `web/src/live/{Faces,Cursors,Since}.tsx`. Modify: `web/src/screens/{docs,canvas,issue,preferences}/`, `web/src/phone/`. Test: `web/tests/live-look.spec.ts`
- [ ] **Step 1: Write the failing tests:** faces at the top, folded from the fourth on, each with its name for VoiceOver; a cursor shows its name for 2 seconds after it moved and covers no text after that; a press goes there, "Follow" ends with one's own first move, and says whom one follows; more than 10 in a room: names and pointers only of those who change something or whom one follows (10 is a guess: 25 stand-ins and a person who looks decide it); "Person B isn't connected right now. What you write is kept."; "Since you were last here" marks what is new by color and in words until it was seen; "Versions" names all; "Show where I am" off: a face without a cursor, or none; less motion; contrast of the colors in every theme; phone, and 960 by 640.
- [ ] **Step 2: Run, implement as drawn, run.** **Commit:** `git commit -m "web: see who is here and what is new"`

### Task 6: The attack, the proof, the yes
- [ ] **Step 1: A long day** with stand-ins: 2, 5 and 25 people, 8 hours in fast motion, 3 rooms, 50 broken lines, the home asleep twice, everything stopped hard at random. The requests, seconds awake and bytes stand beside the tables. The slowest letter is printed.
- [ ] **Step 2: A fresh agent,** then one of another model family, against copies on this Mac: change something with "Can look"; go on after being taken out; send an old message again; make a live text endless or slow; a pointer with a name of 10,000 letters; a page with a script; write as somebody else; get a made-up key out by pasting it, or with an agent; use up the day by sending; as the carrier: hold back, turn round, begin twice, show two people different texts.
- [ ] **Step 3:** Each finding gets a failing test, its repair, and the same attack again. **Step 4 (owner):** one line more on the page of 9f's Task 13, and a yes to it. Then an hour with real people in one page and one canvas. **Commit:** `git commit -m "docs: record what working at the same time proved"`

## What this plan leaves for later

Two people in the same file of the workbench (stage 11). Two who write in the same note on a canvas. Looking at the running app or a terminal together: stage 11 has a line on it.

## Screens that have to be drawn

Working together: a page with three people in it (light, dark, 960 wide, phone); a canvas with pointers and one thing held; the line gone, and back again; "Since you were last here"; 25 in one room. A card on the board in somebody else's hand.

## Read for this plan, on 2026-12-27

Read through a tool that sums up. Milkdown (`github.com/Milkdown/milkdown`, main): `plugin-collab/src/collab-service.ts`, `core/src/internal-plugin/markdown-source.ts`. Yjs: `docs.yjs.dev/api/document-updates`, `/api/faq` ("Permissions cannot be practically enforced within a YDoc"). `docs.rs/yrs`. Excalidraw at the tag v0.18.1: `types.ts`, `index.tsx`. The versions: registry.npmjs.org and crates.io. What `yrs` brings: `cargo tree`. Cloudflare: as in 9f. **Not found:** Milkdown's own guide on working together (the page came without its text).
