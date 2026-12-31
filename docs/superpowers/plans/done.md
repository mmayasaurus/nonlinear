# What is finished, and what is begun

As of 2026-12-30. The plans have hardly any ticks, so this list says it: from the merged pull requests, the code on `main`, and the notes of the trials. `scripts/bring-plans.py` goes by it: what is **finished** or **left out** gets no issue in Nonlinear, and what is **begun** gets one that says what is missing.

- One line for each task that is finished, begun or left out. A task without a line is open.
- A task counts as finished only if nothing of it is known to be missing. Where that isn't sure, it stands here as begun, and says so.
- A pull request that is still open finishes nothing. It is named under "What is missing".
- Once a task has its issue in Nonlinear, the issue says how far it is, and this list is only a look back. A new line here changes the text of an issue that is there. It never closes one.

The names of the plans, such as `1b`, stand at the head of the script.

## The core and `non`, and a safe start

| Task | State | Pull requests | What is missing |
|---|---|---|---|
| 1a/1 | finished | #1 | |
| 1a/2 | begun | #13, #15, #36 | The hooks were tried in both programs. The note still calls two things not known: a session in the Claude desktop app, and what stays of a session in Codex. |
| 1a/3 | finished | #3 | |
| 1a/4 | finished | #4 | |
| 1a/5 | finished | #5 | |
| 1a/6 | finished | #6 | |
| 1a/7 | finished | #7 | |
| 1a/8 | finished | #8 | |
| 1a/9 | finished | #9 | |
| 1a/10 | finished | #10 | |
| 1a/11 | finished | #11 | |
| 1a/12 | finished | #12 | |
| 1a/13 | finished | #14 | |
| 1a/14 | finished | #25, #36 | |
| 1a/15 | finished | #43 | |
| 1a/16 | begun | #49 | The proofs run with the real programs. The tries with a real agent (Step 5, and points 6 and 7 of `docs/notes/stage-1a-results.md`) are the owner's and aren't written down. |
| start/1 | finished | #27 | |

## The window

| Task | State | Pull requests | What is missing |
|---|---|---|---|
| 1b/1 | finished | #20, #23, #26, #30 | |
| 1b/2 | finished | #17, #18 | |
| 1b/3 | finished | #22 | |
| 1b/4 | finished | #29 | |
| 1b/4b | finished | #46 | |
| 1b/5 | finished | #44, #56, #69 | |
| 1b/6 | finished | #28 | |
| 1b/7 | begun | #35, #38, #47 | The app is built and tried from inside. Not sure: nothing says that Step 6, the tries by hand on a real Mac, was done in full (the Dock, a restart, sleep, a disk that is pulled out). |
| 1b/8 | finished | #37, #42, #61, #86 | |
| 1b/9 | begun | #70, #86, #116, #117 | The list and board work with real data. `crates/wire/src/view.rs` isn't built, and dragging with 5,000 issues isn't proved to stay under 32 ms a frame on a calm Mac. |
| 1b/10 | finished | #86, #116, #117, #202 | |
| 1b/11 | finished | #75, #86, #113, #117, #202 | |
| 1b/12 | begun | #47, #86, #116, #190, #193, #198 | Waiting on you, the Inbox and notices on the Mac work with real data. A notice on a real Mac hasn't been tried by a person yet, because test builds leave `notice_center.rs` out. |
| 1b/13 | finished | #75, #86, #116, #117, #194, #202 | |
| 1b/14 | finished | #58, #86, #116, #117, #215 | |
| 1b/15 | finished | #69, #111, #116, #117, #154, #197, #202 | |
| 1b/16 | begun | #50, #74, #86, #107, #197, #198, #204, #213 | Everything is built and works with real data. Step 5 (hooks for one real program on this Mac) is the owner's. |
| 1b/17 | finished | #89, #107, #111, #192, #204, #209, #213 | |
| 1b/18 | finished | #66, #86, #116, #131, #163 | |
| 1b/18b | begun | #68, #86, #117, #191, #204 | Counting, per-allowance readings and the Usage and stats page work with real data and stand-ins. What the three real AI programs answer hasn't been tried with this code yet, including which usage flag the installed `agy` takes. |
| 1b/19 | begun | #216 | The long tryout ran, and what it found is mended. A day of eight real hours and VoiceOver by ear are missing. |
| 1b/20 | begun | #170, #188, #194, #217, #220 | Safe upgrades, "Who checks an agent's work", `wire::SERVER_FILE` and `scripts/bring-plans.py` are built, and `0001_init.sql` and `0002_chats.sql` are closed. What is left is the owner's: running the release app, bringing the plans over into it, and comparing a restore on the same day. |

## Practice, the phone, GitHub, and make it yours

| Task | State | Pull requests | What is missing |
|---|---|---|---|
| 1c/1 | begun | #40 | The plan was read against the code. The trial with a real key isn't done. |
| 1c/2 | finished | #73 | |
| 1c/3 | finished | #193 | |
| 1c/4 | finished | #219 | |
| 1c/5 | finished | #225 | Practice has its own folder, server and keys. After a restart, choose the same teams to continue. The page and the first real run belong to 1c/7. |
| 1c/6 | finished | #219 | |
| 1c/7 | begun | #225 | The pages are built. The first run with the owner's own key, "Compare 20" by eye and trying one agent are missing. |
| 2/1 | begun | #39, #88, #98, #171 | The missing phone and threat-model screens are drawn now. Reading the plan against the code once 1b is finished and the owner's yes to the new drawings are missing. |
| 2/2 | finished | #94 | |
| 2/5 | finished | #104 | |
| 2/6 | finished | #138 | |
| 2/10 | begun | #110 | The screens are built with made-up data. They aren't connected, and nobody has tried them on a real iPhone. |
| 2/10b | begun | #108 | The page is built with a made-up company. The part in the server, and the app's own box for a key, are missing. |
| 3/1 | begun | #39, #98, #171 | The drawings are there and updated. Reading the plan against the code, saving real GraphQL answers and the tries with GitHub and git aren't written down. |
| 4/1 | begun | #39, #98, #125, #171 | The views and their missing states are drawn. Reading the plan again once 1b is finished, checking every item named in Steps 2 and 3, and the owner's yes to the new drawings are missing. |
| 4/7a | finished | #97 | |
| 4/7b | finished | #97 | |
| 4/8a | finished | #95 | |
| 4/8b | begun | #172 | Wearing a look and loading own fonts are built in the gallery under appearance. `web/src/theme/own-fonts.ts`, connecting to real looks and fonts from Task 6, and wearing them in the live app are missing. |
| 4/8c | begun | #172 | The Appearance screens (colors, fonts, icons and saved looks) are built in the gallery with made-up data. Replacing the live Preferences page, real saved looks and app menu support are missing. |
| 4/9 | begun | #172 | Snooze, reactions, favorites in folders and own fields are built in the gallery with made-up data. Saved views, core and server support, and their place in the live app are missing. |
| 4/10 | begun | #150, #181 | The table is built and shows made-up data in the gallery. Real data, own fields and its place in the app are missing. |
| 4/11 | begun | #148 | The calendar is built, and shows made-up data in the gallery. Its place in the app and real data are missing. |
| 4/12 | begun | #148 | The timeline is built, and shows made-up data in the gallery. Its place in the app and real data are missing. |
| 4/13 | begun | #140 | The map is in the gallery with made-up data. Its place in the app and real data are missing. |
| 4/16 | begun | #172 | The Quick-Add and key-picker pages are built in the gallery with made-up data. The Mac global hotkey, floating window in `crates/app` and real data are missing. |

## Rooms, the orchestrator, pages and the canvas

| Task | State | Pull requests | What is missing |
|---|---|---|---|
| 5/1 | begun | #39, #125, #171 | The drawings are there, including the missing room states. The trial with real programs and the owner's yes to the new drawings aren't done. |
| 5/11 | begun | #172 | The Rooms screens are built in the gallery with made-up data (brought in from pull request 164). Core and server support, the sidebar and real data are missing. |
| 5/11b | begun | #172 | Settling and folding threads works in Rooms in the gallery with made-up data. Core storage, `non`, issue comments and real data are missing. |
| 5/13 | begun | #172 | The crew states, pausing, take-back and stop-all screens are built in the gallery with made-up data. Core and server support and connecting them to the live Crew page are missing. |
| 6/1 | begun | #39, #125, #171 | The drawings are there, including the missing orchestrator states. The trial with real accounts and the owner's yes to the new drawings aren't done. |
| 6/4 | begun | #173 | Offered buttons and orchestrator questions (`web/src/screens/plan/offer.tsx`) are built in the gallery with made-up data. `crates/core/src/offers.rs`, server ops and wiring to the live app are missing. |
| 6/5 | begun | #173 | The Plan page and orchestrator chat panel are built in the gallery with made-up data. Core and server support and their place in the live app are missing. |
| 6/6 | begun | #173 | Turning notes into issues is built in the gallery with made-up data. Server offers and connecting it to the live app are missing. |
| 6/12 | begun | #173 | The plan review and yes screen (`web/src/screens/plan/yes.tsx`) is built in the gallery with made-up data. Moving it into `web/pane/`, `Inside`, `crates/app/src/pane.rs` and real server data are missing. |
| 6/22 | begun | #173 | The Plan page with goals, plans, running pieces and logs is built in the gallery with made-up data. Core, app pane and server support and real data are missing. |
| 7/1 | begun | #144 | What needs a person: reading the 40 joined pages, and ten minutes with VoiceOver, dictation and a Japanese keyboard. |
| 7/2 | begun | #125, #171 | Pages, folders and their missing states are drawn. Reading the plan against the code, the 7c repository-file drawings and the owner's yes to the new drawings are missing. |
| 7/3 | finished | #100, #127, #141, #158, #196 | |
| 7/8 | begun | #152 | Side-by-side conflicts, the change strip and left-out paragraphs (`web/src/screens/docs/both.tsx`, `change-strip.tsx`, `left-out.tsx`) are built in the gallery with made-up data. `web/src/store/pages.ts`, the live editor of Task 7, `Op::WritePage` and real data are missing. |
| 7/9 | begun | #152 | Docs, the page tree, the side panel and versions are built in the gallery with made-up data. Core and server support, the editor of Task 7 and real data are missing. |
| 7/16 | begun | #152 | Looking through folders and reading or editing notes and files as text are built in the gallery with made-up data. Server and core support and real data are missing. |
| 7/17 | begun | #152 | The table grid for files is built in the gallery with made-up data. `crates/core/src/table.rs` and reading or saving real files are missing. |
| 8/1 | begun | #39, #0 | The drawings are there and approved, and Excalidraw was tried in WebKit (`docs/notes/stage-8-trial.md`). The other questions of the trial are open: frames, hidden windows, "Try it", listening agents, and the app's own web view. |
| 8/2 | finished | #0 | Drawing, version reads, conflict handling and undo are in place. An arrow can be edited, detached or restored after its target is removed. History groups consecutive edits by the owner on one canvas. |
| 8/3 | begun | #0 | Notes on spots, shapes, the whole canvas and parts of a screen, with replies, receipts and settlement. After a new version each note finds its part again, or says that it may be wrong or is lost. Search, and notes of other kinds, are missing. |
| 8/4 | begun | #0 | Trash counts canvases, notes and pictures. Restoring a backup warns when emptied canvases or notes return. The owner can pick a design, with a reason, and turn notes into issues. The brief of an issue names both. Search and inbox entries remain open, and so does "instead of" for a pick. |
| 8/5 | begun | #0 | The drawing, note, screen and picture calls, `/frame` with a policy of its own, live changes, shape cache and waiting are in place, and the window sees who waits. Pointing and pictures of a whole canvas for agents remain open. |
| 8/6 | begun | #0 | The CLI and MCP read and edit drawings, add screens, versions, single parts and pictures, read the look, handle notes and wait for activity. A picture of a whole canvas, the selection and making issues are missing. |
| 8/7 | begun | #0 | The canvas, Talk, Notes, Changes and Things, an empty canvas with ways to begin, renaming, and the cards of a project and an issue use live data. The browser checks in `web/tests/canvas.spec.ts` and `real-canvas.spec.ts` have to be run, and nobody has looked at the new parts in a window yet. Sharing a canvas is missing. |
| 8/9 | begun | #0 | Notes on a spot, an area, a loop or one part have threads with "Not yet", Before and Now. Agents that wait for notes show at the head. Cancel keeps the draft. "Yes, here" and "Put it elsewhere" need calls that the core doesn't have, and parts of an HTML screen need 8/8. |
| 8/10 | begun | #0 | Picking a design and "Turn into issues" work. Two states side by side, "As it was" and "Bring this back" are missing. |
| 8/13 | begun | #0 | "Talk" sends notes and replies, about what is selected or the whole canvas. A chat that streams its answer beside the canvas, and the agent's work, are missing. |
| 8/8 | begun | #0 | Screens stand on the canvas as frames with HTML and CSS, cleaned twice and without scripts, and keep their versions. `web/tests/screens.spec.ts` has to be run, and nobody has looked at them in a window yet. "Try it" waits for the owner's own yes. |
| 8/14 | begun | #0 | Agents put screens and pictures beside what is there, and "Ask for versions" gives each of one to six its own frame. "Make a picture" with a model is missing. The browser tests have to be run. |
| 8/15 | begun | #0 | Parts are outlined, chosen, noted, drawn over, changed by hand and listed in Things. The browser tests have to be run, and nobody has looked at it in a window yet. |
| 8/16 | begun | #0 | A project has a look with colors, fonts, sizes and corners, edited on the canvas, and "Ask for opinions" works. A logo, parts such as a button, and making a look from a picture or from CSS files are missing. |

## Planning, and the rest of stage 9

| Task | State | Pull requests | What is missing |
|---|---|---|---|
| 9a/1 | begun | #125, #171 | The light, dark, small and missing state drawings are there, with Automations. Reading the plan against the code and Linear's changelog, a few small states such as calendar export, and the owner's yes to the new drawings are missing. |
| 9a/7 | begun | #151, #155, #172 | Triage, templates, rules and estimates are built in the gallery with made-up data. Core and server support, the unified Automations page and real data are missing. |
| 9a/11 | begun | #151 | The project overview, milestones, graph and updates are built in the gallery with made-up data. Core and server support and real data are missing. |
| 9a/14 | begun | #151 | Recurring issues and estimate voting are built in the gallery with made-up data. Core and server support and real data are missing. |
| 9a/17 | begun | #151 | Cycles and the roadmap are built in the gallery with made-up data. Core and server support, calendar (`.ics`) export and real data are missing. |
| 9e/14 | left out | | It is part of "Tools and skills" now. |
| 9f/1 | begun | #171 | Who can get in, the security log, sharing and people screens are drawn. Reading the plan against the code and the owner's yes to the drawings are missing. |
| 9h/1 | begun | #72, #171 | Drawings exist for time in status and chats on the phone. Reading the plan against the code and most of the drawings in Groups 1 to 6 are missing. |
| 9h/3 | begun | #168, #222 | Parsing a pasted list, `Op::CreateMany`, `WindowOp::ReadList`, `non create --from -`, the MCP tool and the New issue pasted-list flow are built. Turning a description into sub-issues is missing. |
| 9h/4 | begun | #163 | Four link kinds in the core and `PullKind` in wire are built. `non pr --part` and choosing a link kind by hand wait on stage 3. |
| 9h/7 | begun | #208 | Space looks at an issue in the list, on the board and in My issues, and cards move with Option and an arrow. The look at a project and at a search hit is missing. |
| 9h/8 | begun | #201, #222 | `issues.status_since`, `WindowOp::InStatuses`, the list and board display, filter and sort, and time in each status on an issue are built. The table column, the 9b measure and showing how long beside Stuck are missing. |
| 9h/9 | finished | #224 | |
| 9h/10 | finished | #205 | |
| 9h/11 | begun | #162, #222 | `OwnerOp::AddTeamLike` in the core and the "Like" choice on Add a team are built. Copying templates and automations is missing. |
| 9i/2 | begun | #199 | Keeping work-folder states in the core and server, with the trial note, is built. Wiring into hooks, the chat runner, showing changed files in a chat and the Code screen are missing. |
| 9i/6 | begun | #203 | Scanning text for about 220 key forms, private keys and passwords is built in the core. The `not_a_key` table, stopping pushes in `non pr`, 6d checks and the repository page are missing. |
| 9i/10 | begun | #183, #190 | The limit in the core, `non next` and the live Waiting on you page are built. Holding new pieces in the orchestrator driver, Protections (6d) and the setup default (13) are missing. |
| 9i/15 | begun | #182 | Scanning a repository in the server (`fit.rs` and `WindowOp::Fit`) is built. Showing the points on a repository page with one-press issue creation and before a first goal is missing. |

## The workbench, chats, what came with the AI programs, and the setup

| Task | State | Pull requests | What is missing |
|---|---|---|---|
| 11/1 | begun | #39 | The drawings are there and approved. The trial isn't done. |
| 12/1 | begun | #32, #34, #93 | The drawings are there. The results of the trial with real accounts aren't written down. |
| 12/2 | finished | #78 | |
| 12/3 | finished | #109 | |
| 12/5 | begun | #161 | The common engine layer, `mac_engines`, `own_tokens` and talking with Splash are built and tested with stand-ins. Starting each of the owner's real setups on a quiet Mac and comparing isn't done. |
| 12/5a | begun | #76 | It is built and in use. Not sure: the one test with the real Keychain, which only the owner runs, isn't written down. |
| 12/6 | begun | #143 | The pages are built with made-up chats. They aren't connected to the server. |
| 12/7 | begun | #149 | Many chats side by side with tabs, floating and chat window minimum size are built. The pages show made-up chats in the gallery and aren't connected to the server. |
| 12/8 | begun | #143 | The pages are built with made-up chats. They aren't connected to the server. |
| 13/1 | begun | #187, #189 | Only the small lists `web/src/words/about.ts` and `elsewhere.ts` exist for the guide. The shared `SETTINGS` and `GONE` table, `MoreOptions`, the little "i" and folding Preferences are missing. |
| 13/8b | begun | #171 | The setup screens are drawn in `setup_walk.py` and `setup_rest.py`. Reading the plan against the code and the owner's yes to the drawings are missing. |
| tools/1 | begun | #72, #98, #171 | The drawings are there and updated. Reading the plan against the code, the owner's look at their own accounts, Step 2b's three drawings and the owner's yes are missing. |
| keys/1 | begun | #88, #171 | The keys are drawn, and Anthropic profiles were added. The cloud-run pages (`CloudFirst` and the rest), `KeyAddressUnknown` and the owner's yes are missing. |
| openrouter/1 | begun | #72, #88, #171 | Drawn for the main screens, including `AddOpenRouterWaits` and `OpenRouterKey`. `HostsMore`, the 2026-12-29 updates to the pictures and the owner's yes are missing. |
| programs/1 | finished | #91 | |

## Where it runs, finding things, and the guide

| Task | State | Pull requests | What is missing |
|---|---|---|---|
| runs/1 | finished | #79 | |
| runs/1b | begun | #105, #206 | The carrier in Rust has them. The online copy at Cloudflare doesn't have logs, open lines or rooms yet. |
| runs/2 | begun | #106 | The list of addresses and the check are there. "What hangs on the makers" on the page "New versions" in Preferences is missing. |
| finding/1 | finished | #71 | |
| finding/2 | finished | #88 | |
| finding/3 | finished | #127 | |
| guide/1 | finished | #171, #195 | |
| guide/2 | begun | #187 | Reading article heads, checking shape, the Vite plugin and the Article component are built. Resolving `setting:` forms waits on stage 13's `SETTINGS` table, and `head.ts` still accepts `tried: not yet`. |
| guide/3 | finished | #189 | |
| guide/4 | begun | #189 | The panel, search and shell wiring work in the app. `use-guide.test.ts` and the before-and-after draw timing written into `docs/notes/guide-results.md` are missing. |
| guide/5 | finished | #200 | |
| guide/6 | begun | #202, #204 | All 86 articles are written so every built screen has one. None has been tried step by step by hand yet (all say `tried: not yet`), and `scripts/guide-old.sh`, `docs/notes/guide-old.md`, `web/tests/guide-buttons.spec.ts` and checking `non:` in `crates/non/src/mentions_tests.rs` are missing. |
