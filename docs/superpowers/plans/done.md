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
| 1c/5 | finished | #0 | Practice has its own folder, server and keys. After a restart, choose the same teams to continue. The page and the first real run belong to 1c/7. |
| 1c/6 | finished | #219 | |
| 1c/7 | begun | #0 | The pages are built. The first run with the owner's own key, "Compare 20" by eye and trying one agent are missing. |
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
| 8/1 | begun | #39 | The drawings are there and approved. The trial isn't done. |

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
| 9h/3 | begun | #168 | Parsing a pasted list, `Op::CreateMany`, `WindowOp::ReadList`, `non create --from -`, the MCP tool and the New issue pasted-list flow are built. Turning a description into sub-issues is missing. |
| 9h/4 | begun | #163 | Four link kinds in the core and `PullKind` in wire are built. `non pr --part` and choosing a link kind by hand wait on stage 3. |
| 9h/7 | begun | #208 | Space looks at an issue in the list, on the board and in My issues, and cards move with Option and an arrow. The look at a project and at a search hit is missing. |
| 9h/8 | begun | #201 | `issues.status_since`, `WindowOp::InStatuses`, the list and board display, filter and sort, and time in each status on an issue are built. The table column, the 9b measure and showing how long beside Stuck are missing. |
| 9h/9 | finished | #0 | |
| 9h/10 | finished | #205 | |
| 9h/11 | begun | #162 | `OwnerOp::AddTeamLike` in the core and the "Like" choice on Add a team are built. Copying templates and automations is missing. |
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
| 12/3b | begun | #0 | Claude Code checks the plan before taking each message and checks for tools before showing the answer. Tested with a stand-in. A second turn and an expired session still need a real trial. |
| 12/4 | begun | #0 | Codex shares one app-server per account. Stand-ins covered cancellation, retries and usage updates during an answer. The app still needs a real trial for resumed events, tool servers at startup and the configured service tier. Gemini is separate. |
| 12/5 | begun | #161 | The common engine layer, `mac_engines`, `own_tokens` and talking with Splash are built and tested with stand-ins. Starting each of the owner's real setups on a quiet Mac and comparing isn't done. |
| 12/5a | begun | #76 | It is built and in use. Not sure: the one test with the real Keychain, which only the owner runs, isn't written down. |
| 12/5d | begun | #0 | Direct chats at a selected address and busy retries share one engine. The computer setup page and certificate pinning remain. |
| 12/6 | begun | #143, #0 | One picker offers text-only plan chats, API keys and Mac models. The program table selects the account chat engine. Connected to the server in `/chats` (list, search, `/v1/words` streaming, drafts with file picks, send, stop, go on, ask again, rename, tune, usual, switch model, trash with undo, make issue, empty state linking to AI accounts, guide article, and `real-chats.spec.ts`). Missing: `ChatOp::AskToo`, `sha` on `ChatFile` for sent image previews, paid-switch `Desk::yes` confirmation on `ChatOp::Tune`, and Stage 12b tool-approval ("Allow?") prompts. |
| 12/7 | finished | #149, #0 | |
| 12/8 | begun | #143, #0 | New chat defaults omit unsupported settings. Connected to the server for chat-side model tuning, switching, `mac_start`, and `MacModels`/`EngineView` state notes. Missing: the dedicated Mac models management page ("Your own models" settings, `BigStart` dialog wiring, and adding/changing/stopping engines from Preferences). |
| 13/1 | begun | #187, #189 | Only the small lists `web/src/words/about.ts` and `elsewhere.ts` exist for the guide. The shared `SETTINGS` and `GONE` table, `MoreOptions`, the little "i" and folding Preferences are missing. |
| 13/8b | begun | #171 | The setup screens are drawn in `setup_walk.py` and `setup_rest.py`. Reading the plan against the code and the owner's yes to the drawings are missing. |
| tools/1 | begun | #72, #98, #171 | The drawings are there and updated. Reading the plan against the code, the owner's look at their own accounts, Step 2b's three drawings and the owner's yes are missing. |
| keys/1 | begun | #88, #171 | The keys are drawn, and Anthropic profiles were added. The cloud-run pages (`CloudFirst` and the rest), `KeyAddressUnknown` and the owner's yes are missing. |
| keys/9 | begun | #0 | The API keys section on AI accounts (add, edit, replace, remove, all-keys monthly limit, custom services, host privacy options, Mac password window handoff, paused-after-backup state), chat picker/spend/limit/paused handling, welcome link, gallery (`keys`), guide article (`api-keys`), and `real-keys.spec.ts` are built. Links to the company’s billing and key pages use the company catalog. Removal lists affected recent chats. Stale dialogs can’t overwrite changes in another window. Missing: agents/issues/projects/usage on keys, "Hold it exactly", issue/test limits, key walks, and running `real-keys.spec.ts` outside the sandbox. |
| openrouter/1 | begun | #72, #88, #171 | Drawn for the main screens, including `AddOpenRouterWaits` and `OpenRouterKey`. `HostsMore`, the 2026-12-29 updates to the pictures and the owner's yes are missing. |
| openrouter/3 | begun | #0 | The per-key virtualized model list (`web/src/screens/keys/key-models.tsx`) with search, filter chips, stars in preferences, plain-language + per-1M pricing (never treating missing/negative prices as free), refresh with cached error display, and direct typed model IDs is built. Missing: unified cross-account/key `models::all()` list and server-backed `NNNN_model_stars.sql`. The server keeps the lists, prices and typed names. Refreshing a list updates picker prices across windows. |
| openrouter/4 | begun | #0 | Chats on any company or custom API key work end to end in the UI (model picker under API keys with prices, never auto-defaulting to a key, live spend below the input box, per-reply bill, limit/paused/retry trouble views, and host privacy settings). Missing: "Make an agent of it" (`crew.model`/`crew.key`), `NNNN_crew_model.sql`, and project-based host selection. Removing a key stops replies and retry waits. |
| keys/4 | begun | #0 | Keys for chats, day and month limits, shared month and concurrent reservations using the higher of the prompt estimate and recent costs. Agent and exact limits remain. |
| keys/5 | begun | #0 | Native entry, checks, Keychain storage, recovery after an interrupted save, native limit and removal confirmations, and pauses after restore for chats. Only newly entered keys save their last four characters. The wider permissions counter remains. |
| keys/6 | begun | #0 | The company table and chat cost calculation are in place, including cached Messages input. Failed connections release the reservation. No agent meter yet. |
| openrouter/6 | begun | #0 | One owner-supplied service address and form per row, with an optional key and prices. Messages supports “Longest answer”. The owner can also add a command by name. Program trials remain. |
| programs/1 | finished | #91 | |
| programs/2 | begun | #0 | One program table feeds the server, app, non and window. Program-specific readers remain in Rust. No new account table. |
| programs/3 | begun | #0 | First start, company groups, Runs on with plan readings, moving several agents together, hooks, chat key choices and the guide are in place. Browser verification and the choices for automatic work remain. |
| programs/4 | begun | #0 | Kimi accounts and Terminal commands. Hooks are pasted by hand. Plan readings, direct chat and real trials remain. |
| programs/5 | begun | #0 | Grok accounts and JSON hooks. No status or sign-out command until the answer can be checked. Plan readings, direct chat and real trials remain. |
| programs/6 | begun | #0 | One Muse account and JSON hooks. No usage probes yet. Contributor mode defaults to off for exec too. Plan readings, direct chat and real trials remain. |
| programs/7 | begun | #0 | GLM Coding Plan in Codex or Claude Code with manual setup. Standard keys for chats. Automatic key setup, quota and real trials remain. |
| programs/8 | begun | #0 | DeepSeek chat keys and a separate Harness folder. Headless prompts get the permission defaults too. Check Harness settings and try it. Agent access to saved chat keys remains. |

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
