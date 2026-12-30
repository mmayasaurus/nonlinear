# What is finished, and what is begun

As of 2026-12-29. The plans have hardly any ticks, so this list says it: from the merged pull requests, the code on `main`, and the notes of the trials. `scripts/bring-plans.py` goes by it: what is **finished** or **left out** gets no issue in Nonlinear, and what is **begun** gets one that says what is missing.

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
| 1b/9 | begun | #70, #86 | The list and the board are built. Real data comes with pull request 116, which is open. |
| 1b/10 | begun | #86 | The page is built. Real data comes with pull request 116, which is open. |
| 1b/11 | begun | #75, #86, #113 | The window for a new issue, search and the command menu are built. Real data comes with pull request 117, which is open. |
| 1b/12 | begun | #47, #86 | "Waiting on you" gets real data with pull request 116, which is open. The inbox and the notices on the Mac work with real data on the branch `inbox-live`, which isn't in a pull request yet. A notice on a real Mac still has to be looked at. |
| 1b/13 | begun | #75, #86 | The screens are built. Real data comes with pull request 116, which is open. |
| 1b/14 | begun | #58, #86 | The page of a file is built. Real data comes with pull requests 116 and 117, which are open. |
| 1b/15 | begun | #69, #111, #154 | History and trash work with real data. ⌘Z on every screen comes with pull requests 116 and 117, which are open. |
| 1b/16 | begun | #50, #74, #86, #107 | The core, the server and the screens are there. The screens still show made-up data. Step 5, the hooks for one real program, is the owner's. |
| 1b/17 | begun | #89, #107, #111 | The first start and Preferences work with real data. The page of the backups isn't in the window yet. |
| 1b/18 | begun | #66, #86 | The core and the server follow pull requests. The page where a team's repositories are chosen comes with pull request 116, which is open. |
| 1b/18b | begun | #68, #86 | The counting is there. The new form in which each allowance counts apart isn't built, and the page gets real data with pull request 117, which is open. |

## Practice, the phone, GitHub, and make it yours

| Task | State | Pull requests | What is missing |
|---|---|---|---|
| 1c/1 | begun | #40 | The plan was read against the code. The trial with a real key isn't done. |
| 1c/2 | finished | #73 | |
| 2/1 | begun | #39, #88, #98 | What the threat model asks to be drawn, and one more look at the plan when the window is finished. |
| 2/2 | finished | #94 | |
| 2/5 | finished | #104 | |
| 2/6 | finished | #138 | |
| 2/10 | begun | #110 | The screens are built with made-up data. They aren't connected, and nobody has tried them on a real iPhone. |
| 2/10b | begun | #108 | The page is built with a made-up company. The part in the server, and the app's own box for a key, are missing. |
| 3/1 | begun | #39, #98 | The drawings are there. The tries with GitHub and git aren't written down. |
| 4/1 | begun | #39, #98, #125 | Not sure: the views are drawn. Nobody has compared all that the task names with what is drawn. |
| 4/7a | finished | #97 | |
| 4/7b | finished | #97 | |
| 4/8a | finished | #95 | |
| 4/10 | begun | | Pull request 150, which is open, has the page with made-up data. Real data and own fields are missing. |
| 4/11 | begun | #148 | The calendar is built, and shows made-up data in the gallery. Its place in the app and real data are missing. |
| 4/12 | begun | #148 | The timeline is built, and shows made-up data in the gallery. Its place in the app and real data are missing. |
| 4/13 | begun | #140 | The map is in the gallery with made-up data. Its place in the app and real data are missing. |

## Rooms, the orchestrator, pages and the canvas

| Task | State | Pull requests | What is missing |
|---|---|---|---|
| 5/1 | begun | #39, #125 | The drawings are there and approved. The trial with real programs isn't done. |
| 6/1 | begun | #39, #125 | The drawings are there and approved. The trial with real accounts isn't done. |
| 7/1 | begun | #144 | What needs a person: reading the 40 joined pages, and ten minutes with VoiceOver, dictation and a Japanese keyboard. |
| 7/2 | begun | #125 | Pages and folders are drawn and approved. Not sure that every picture that the task names is there. |
| 7/3 | finished | #100, #127, #141 | |
| 7/9 | begun | | Pull request 152, which is open, has the pages with made-up data. |
| 7/16 | begun | | Pull request 152, which is open, has the pages with made-up data. |
| 8/1 | begun | #39 | The drawings are there and approved. The trial isn't done. |

## Planning, and the rest of stage 9

| Task | State | Pull requests | What is missing |
|---|---|---|---|
| 9a/1 | begun | #125 | 22 light pages are drawn and approved. The small and the dark ones, and the few that the task still names, are missing. |
| 9a/7 | begun | | Pull request 155, which is open, has the pages with made-up data. |
| 9a/11 | begun | | Pull request 151, which is open, has the pages with made-up data. |
| 9a/14 | begun | | Not sure how much of it pull request 151, which is open, has: recurring issues and estimates, with made-up data. |
| 9a/17 | begun | | Pull request 151, which is open, has cycles and the roadmap with made-up data. |
| 9e/14 | left out | | It is part of "Tools and skills" now. |

## The workbench, chats, and what came with the AI programs

| Task | State | Pull requests | What is missing |
|---|---|---|---|
| 11/1 | begun | #39 | The drawings are there and approved. The trial isn't done. |
| 12/1 | begun | #32, #34, #93 | The drawings are there. The results of the trial with real accounts aren't written down. |
| 12/2 | finished | #78 | |
| 12/3 | finished | #109 | |
| 12/5a | begun | #76 | It is built and in use. Not sure: the one test with the real Keychain, which only the owner runs, isn't written down. |
| 12/6 | begun | #143 | The pages are built with made-up chats. They aren't connected to the server. |
| 12/7 | begun | | Pull request 149, which is open, has it with made-up chats. |
| 12/8 | begun | #143 | The pages are built with made-up chats. They aren't connected to the server. |
| tools/1 | begun | #72, #98 | The drawings are there. The look at the owner's own accounts, and the drawings of Step 2b, are missing. |
| keys/1 | begun | #88 | The keys are drawn. The pages for runs in the cloud, such as `CloudFirst`, are missing. |
| openrouter/1 | begun | #72 | Drawn and approved, but for `HostsMore`. Not sure whether that page has another name. |
| programs/1 | finished | #91 | |

## Where it runs, and finding things

| Task | State | Pull requests | What is missing |
|---|---|---|---|
| runs/1 | finished | #79 | |
| runs/1b | begun | #105 | The carrier in Rust has them. The online copy at Cloudflare doesn't. |
| runs/2 | begun | #106 | The list of addresses and the check are there. "What hangs on the makers" on the page "New versions" in Preferences is missing. |
| finding/1 | finished | #71 | |
| finding/2 | finished | #88 | |
| finding/3 | finished | #127 | |
