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
| 1a/7 | finished | #7, #229 | Agents can report answers in their teams, on issues they hold and on questions they asked. |
| 1a/8 | finished | #8 | |
| 1a/9 | finished | #9 | |
| 1a/10 | finished | #10, #229 | Private window uploads and files in Trash no longer count as visible attachments. An agent can attach its own upload of the same bytes. |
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
| 1b/4 | finished | #29, #229 | Agent edits of anything except issues stop before lookup. |
| 1b/4b | finished | #46 | |
| 1b/5 | finished | #44, #56, #69 | |
| 1b/6 | finished | #28 | |
| 1b/7 | begun | #35, #38, #47 | The app is built and tried from inside. Not sure: nothing says that Step 6, the tries by hand on a real Mac, was done in full (the Dock, a restart, sleep, a disk that is pulled out). |
| 1b/8 | finished | #37, #42, #61, #86 | |
| 1b/9 | begun | #70, #86, #116, #117 | The list and board work with real data. `crates/wire/src/view.rs` isn't built, and dragging with 5,000 issues isn't proved to stay under 32 ms a frame on a calm Mac. |
| 1b/10 | finished | #86, #116, #117, #202 | |
| 1b/11 | finished | #75, #86, #113, #117, #202 | |
| 1b/12 | begun | #47, #86, #116, #190, #193, #198 | Waiting on you, the Inbox and notices on the Mac work with real data. A notice on a real Mac hasn't been tried by a person yet, because test builds leave `notice_center.rs` out. |
| 1b/13 | finished | #75, #86, #116, #117, #194, #202, #227, #229 | My issues has H, Show snoozed issues and four views in ⌘K. The new browser check still needs a run. |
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
| 1c/7 | begun | #225, #229 | The pages match the drawings for key setup, team timing and warnings, folded people/status matching, progress/wait bars, report status/Linear links and the Practice top bar. Still missing: server support for team project/archived counts, Practice Agents state in the top bar, direct Compare 20 navigation and made-up issues, plus the first run with the owner's own key, "Compare 20" by eye and trying one agent. |
| 2/1 | begun | #39, #88, #98, #171 | The missing phone and threat-model screens are drawn now. Reading the plan against the code once 1b is finished and the owner's yes to the new drawings are missing. |
| 2/2 | finished | #94 | |
| 2/5 | finished | #104 | |
| 2/6 | finished | #138 | |
| 2/10 | begun | #110 | The screens are built with made-up data. They aren't connected, and nobody has tried them on a real iPhone. |
| 2/10b | begun | #108 | The page is built with a made-up company. The part in the server, and the app's own box for a key, are missing. |
| 3/1 | begun | #39, #98, #171 | The drawings are there and updated. Reading the plan against the code, saving real GraphQL answers and the tries with GitHub and git aren't written down. |
| 3/2 | begun | #232 | Clean requires two clean looks at least 45 seconds apart. Live results follow team access and expire after 10 minutes. No exception for repositories without checks, check explanations, custom base branches or merge settings yet. |
| 3/3 | begun | #232 | Read-only GraphQL with paging, allowance and retries. The owner measured 2 points, 375 kB and 6.6 seconds on a public repository. Tests use a stand-in. No extra pages of checks, threads or reviews, deployments, files or post-merge details yet. |
| 3/4 | begun | #0 | The owner links pull requests, chooses trusted authors and sets merge rules. Approval covers one commit into one branch of a linked repository. A wait ends when its pull request stops counting. A merge records checks as proof. Linked teams wait for a merge or a check. Teams choose status changes and how long a later result can finish the issue. A merge against the rule leaves a notice. |
| 3/5 | begun | #0 | Open pull requests supply paths for overlap warnings. `non start` claims an issue and makes or finds its worktree. `non pr` pushes and opens or updates the pull request. `non merge` asks GitHub to merge the checked commit. Nonlinear leaves local and remote branches alone. |
| 3/6 | begun | #0 | The owner registers main copies. The read-only judge checks git, ignored files, claims, sessions, quiet time and a recent GitHub pass. Git must confirm the worktree commit on the default branch, or the exact head of a pull request squashed directly into it. It never removes a worktree. Missing: the server looks at all worktrees before it answers; it should answer in parts, with the total first. |
| 3/9 | begun | #232, #0 | Issue checks, thread locations, marks, notices and the allowance. Team GitHub settings, manual links, approval of one commit, “Who goes first?”, assignment previews and the Worktrees page are wired. Browser verification, full thread details, filters, grouping and previews remain. |
| 4/1 | begun | #39, #98, #125, #171 | The views and their missing states are drawn. Reading the plan again once 1b is finished, checking every item named in Steps 2 and 3, and the owner's yes to the new drawings are missing. |
| 4/3 | finished | #227, #229 | Start dates, first work claims, blockers, date checks and owner snooze with time and activity wakeups. Agents can still take snoozed issues. |
| 4/4 | begun | #229 | Eight field types, issue values, search, undo, trash and agent commands. Agents list shared fields and those of their teams. The large board timing is unmeasured. Eight field types, issue values, search with field authors, undo, trash and agent commands. |
| 4/5 | begun | #229 | Saved views, favorites, folders and reactions for owners and agents. View lookup and suggestions respect team access. The full filter comparison is open. Views follow their team or project into Trash and keep agent filters through renames. Emptying labels and fields clears their filters and affected history. Issue room favorites follow team moves. |
| 4/6 | begun | #229 | The look as one value, saved looks, own fonts and the look in the page before it is painted are there. Step 4, the look on the phone, is missing. |
| 4/7a | finished | #97 | |
| 4/7b | finished | #97 | |
| 4/8a | finished | #95 | |
| 4/8b | begun | #172, #229 | Every window wears the look at once, with own colors, a font for each part, own fonts and icons. It was tried in Chromium only. The four extra looks of Step 2 in `look.spec.ts`, the look tests in WebKit and a try in the Mac app are missing. |
| 4/8c | begun | #172, #227, #229 | The live Appearance page has all three parts, saved looks and own fonts. The gallery applies another window’s look before sending a waiting color. The saved looks test waits for focus between dialogs. “Use the built-in look” in the Mac's menu compiles, but nobody has tried it there. The browser tests in WebKit are missing too. |
| 4/9 | begun | #172, #227, #229 | Saved views, favorites, snooze, reactions and custom fields are connected to the live window. Their guide articles and window behavior still need a try in WebKit. Page, room and canvas favorites follow renames and keep their names in Trash. Cancel restores the saved icon and team. |
| 4/10 | begun | #150, #181, #227, #229 | The table uses real issues, keeps column choices, and has heading menus, header drag-reorder, live resize width badges, title rename, time-in-status column and claim info. Custom fields are connected. The window still needs a WebKit check. |
| 4/11 | begun | #148, #227, #229 | Calendar uses team and project issues, with week-start/project-bars display controls, narrow Month/Week drawer, and due-only move confirmation. The live drag and undo still need a WebKit check. |
| 4/12 | begun | #148, #227, #229 | Timeline uses issue and project dates, with horizontal scrolling, left/right off-screen jump pills, undated-count display toggle, and searchable undated popover with Set dates. Moving bars in the live window still needs a WebKit check. |
| 4/13 | begun | #140, #227, #229 | Map uses live dependencies across teams, with collapse back to longest chain / fold again, circle box labels, and filtered-empty tie action. Drawing a link and undoing it still need a WebKit check. |
| 4/16 | begun | #172, #232 | Quick Add saves drafts, finds likely duplicates and files issues from its own Mac window. Both menus, ⌘K and Preferences → General are wired. The browser and window tests passed before the key and offline fixes. Rerun them and try the shortcut from three apps, including one in full screen. |

## Rooms, the orchestrator, pages and the canvas

| Task | State | Pull requests | What is missing |
|---|---|---|---|
| 5/1 | begun | #39, #125, #171 | The drawings are there, including the missing room states. The trial with real programs and the owner's yes to the new drawings aren't done. |
| 5/2 | begun | #229, #231 | Issue rooms share comments, sources and attachments. Replies, receipts and individual message Trash work across rooms. Unread mentions of retired agents no longer keep issue rooms listed. Other rooms still lack attachments. |
| 5/3 | begun | #229, #231 | Holder delivery follows the round limit. Ordinary comments and restored notices skip repeat reminders. Defaults include 2,000 characters per agent message and 90% of a known allowance. The controls, account policies and full shift states are missing. |
| 5/4 | begun | #229, #231 | Room reads keep the first read time and show reply IDs and available context. Retries recheck access. The 10,000-message browser test passed before the wave merge. |
| 5/5 | begun | #229, #231 | The owner can save a decision from a room. Its source and outside warning survive Trash. A shared project keeps its decisions, rules and facts when it changes teams. Creating issues and facts, replacing a decision and setting review dates are still open. |
| 5/6 | begun | #229, #231 | Rooms have window calls for search, decisions and hiding issue rooms. Other conversions and running chats are separate. |
| 5/7 | begun | #229, #231 | The command and MCP tool take a reply ID. Reads identify the parent. Only the typed command takes a file, on an issue. |
| 5/9 | begun | #231 | Five pause scopes, timed expiry, resume, Undo, claim and next checks, terminal confirmation, Crew, ⌘K and issues bar. The live Mac and browser checks remain. |
| 5/10 | begun | #231 | Crew previews one agent’s changes, checks the list again, protects later edits and groups the accepted changes for Undo. The browser test remains to run. |
| 5/11 | begun | #172, #229, #231 | Live reply drafts, unread jump and divider, readers, Trash with undo, search, More, issue invitations, narrow room switcher and decisions. Browser tests passed before the wave merge. Files outside issues, settling and full circle controls remain. A comment with a file, reply, mention or code quote stays together in Drafts and sends from the room. Missing rooms keep unsent words in sight. These changes still need a WebKit run. |
| 5/11b | begun | #172 | Settling and folding threads works in Rooms in the gallery with made-up data. Core storage, `non`, issue comments and real data are missing. |
| 5/13 | begun | #172, #231 | Pausing and taking back changes use the live Crew page. The remaining crew states and stop-all screens still use gallery data. |
| 6/1 | begun | #39, #125, #171 | The drawings are there, including the missing orchestrator states. The trial with real accounts and the owner's yes to the new drawings aren't done. |
| 6/2 | begun | #0 | The owner picks an eligible crew member and gives the orchestrator a name, portrait, model and effort for this project. The role can organize visible issues in that project. There is no separate permission for local models in this chat. |
| 6/3 | begun | #0 | Project conversations use the existing private chat runners. A turn gets the project goal, crew and visible open issues. A checked reply can offer a change or ask a question. There are no run keys, direct MCP edits or reports of a run’s edits. No real account trial. |
| 6/4 | begun | #173, #0 | The owner can accept or decline proposals for issues, assignment, Trash, ending a claim or marking work done. A chat question stays private. The owner can undo a refusal or a change to issues. An ended claim cannot be restored. The window trial is still to do. |
| 6/5 | begun | #173, #0 | The project’s existing Plan tab, the keyboard panel and Chats use one conversation. An issue can be brought into it. The browser, VoiceOver and small window checks are still to do. |
| 6/6 | begun | #173, #0 | Paste notes or choose a text file, check the quoted passages, edit titles and select issues. Imported notes stay marked as outside text when the model changes. Likely duplicates start unticked. One step creates the selection and one undo takes it back. No extra import limit. The browser check is still to do. |
| 6/12 | begun | #173 | The plan review and yes screen (`web/src/screens/plan/yes.tsx`) is built in the gallery with made-up data. Moving it into `web/pane/`, `Inside`, `crates/app/src/pane.rs` and real server data are missing. |
| 6/22 | begun | #173 | The Plan page with goals, plans, running pieces and logs is built in the gallery with made-up data. Core, app pane and server support and real data are missing. |
| 6c/29 | begun | #232 | Rules are stored with versions, undo, Trash and a check for keys. A rule can be for every agent, a type of agent, a model, a team, a project or one agent. Accounts, kinds of work, goals, single conversations, changes to a company’s own text and Nonlinear’s own part are missing. |
| 6c/30 | begun | #232 | Agents hear their rules with the notice of their sign-on or start, in the brief, and with `non rules`. A change reaches an agent at work once. Nothing is handed to a program by its own switches yet, and chats don’t hear rules. |
| 6c/34 | begun | #232 | The page Rules writes, changes, switches off, trashes and restores rules, and shows word for word what one agent gets. “How to work here”, the rules of a Shared brain and the instructions of a chat haven’t moved there. The browser tests haven’t run. |
| 7/1 | begun | #144 | What needs a person: reading the 40 joined pages, and ten minutes with VoiceOver, dictation and a Japanese keyboard. |
| 7/2 | begun | #125, #171 | Pages, folders and their missing states are drawn. Reading the plan against the code, the 7c repository-file drawings and the owner's yes to the new drawings are missing. |
| 7/3 | finished | #100, #127, #141, #158, #196 | |
| 7/4 | begun | #229, #231 | Saves, versions, merging, session reads, refused proposals, conflict resolution and retries use the database. Exact saves advance the session’s starting version. Conflicts follow the edited passage. Coalescing typing and notifying the owner about removals remain. Refused writes identify the writers of the passages they quote. |
| 7/5 | begun | #229, #231 | The page tree, project access, checks, links between pages, text search, trash and restore use real data. Trash counts pages, restore handles parents first and links can resolve later. Links in issues, Triage, room messages, canvas notes and replies follow renamed pages and show when a page is in Trash. The editor links to issues. Indexed search, briefs and reminders remain. Trash counts live pages and messages that go with the parent. Bulk moves handle children first and restores handle parents first. Restore resolves pending links. Undo checks for new contents. |
| 7/6 | begun | #229, #231 | `non pages`, `non page` and the three MCP tools use the server. Default output quotes page text and identifies other agents. The CLI supports sections and exact Markdown with `--raw`. Presence details and guided retries remain. Default output identifies other agents in page text, conflicts and omitted passages. |
| 7/7 | begun | #229, #231 | Pages in Docs are written where they are read, with Milkdown: blocks, checklists, callouts, tables, links, the `/` menu, the bar over chosen words, the grips of a block and of a table, pictures and files, and a part that folds. The 60 notes and changes by chance hold the text. The look of footnotes, and VoiceOver by a person remain. Pages in Docs are written where they are read, with Milkdown: blocks, checklists, callouts, tables, links, the `/` menu, the bar over chosen words and the grip of a block. Pictures and files, a part that folds, the look of footnotes, and VoiceOver by a person remain. |
| 7/8 | begun | #152, #229, #231 | Each window keeps its own text draft and flushes pending edits on navigation or close. Conflicts can be resolved on the page. What others write shows while somebody writes, and only the piece with the cursor waits. Replay after reopening, and live change and removal strips remain. |
| 7/9 | begun | #152, #229, #231 | Docs and project Pages use the store, including subpages, the side panel, versions by piece, the wiki home, a list that folds, the files of a project and filters. ⌘K finds page titles. Search includes page text before the result limit. Drafts links back to pages. Pages can be moved by dragging, by keyboard and from their menu, and copied. An empty page offers four patterns. A project’s pages show as a map. Mockups and rooms remain. Tree reordering, mockups and rooms remain. Docs handles invalid page numbers, shows loading and retry, and lets you discard an earlier draft with Undo. The new browser check still needs a run. |
| 7/9b | begun | #229, #231 | “Share…” sets what agents can do with a page: nothing, read or write. Projects, chats, “Can suggest” and other people remain. |
| 7/10 | begun | #229, #231 | Docs exports shared pages. Selecting a private page exports its entire branch. Practice mode also supports export. Files of a page are exported with it. Metadata and link conversion remain. Copying attachments, metadata and link conversion remain. |
| 7/11 | begun | #0 | In issue descriptions, comments (including the Inbox) and the project goal, “Format text” or a slash at the end opens the page editor on the same draft. Separate changes to a description join. Overlapping edits still show both texts. The browser check needs a run. |
| 7/12 | begun | #231, #0 | A page can show a live list of open issues, made with the menus of the filter or from a saved view. `non page --live` prints it. A picture from the internet shows after “Show it”. Mermaid blocks have an editor and a sandboxed renderer. The browser check needs a run. Cards for links to other apps remain. |
| 7/16 | begun | #152, #231, #0 | The tree, file previews, protected files, folder settings, removal, editing and previous versions use live data. The Mac handoff and window checks need a run. |
| 7/14 | begun | #231, #0 | The Mac confirms editing and wider agent access. Saves keep the previous text in the database. After an hour, background checks remove a displaced file only if its recorded name, identity and bytes still match. Files another program changed stay on disk. Changes by Nonlinear restores one version at a time, with a comparison before replacing newer text. A saved version can recreate a missing file. Preview also checks whether a program kept writing to the old file after the swap. Backup restore and Trash turn editing off. New files and renames never replace another name. Move to Trash uses the Mac. Its stand-in was tested. A separate grant lets agents edit existing text files with `non edit-folder` and MCP. The window shows who made the change. Protected files stay read-only. |
| 7/15 | begun | #231, #0 | The window reads directly from the folder, checks for outside changes and saves edits to existing Markdown, text and table files. Separate edits can join. If another app removes lines from the latest save within ten minutes, a preview can offer them back in a draft. If an open file goes missing, its last view or a saved draft can recreate it at a free name. Following moved notes, indexing and tracking edits while a file is closed remain. |
| 7/22 | begun | #0 | Select a saved passage and choose Note or press ⌥⌘M. N works on read-only pages. Notes and replies use the existing threads. The owner can open a note or an agent’s reply from the Inbox. Notes follow lines, respect page access and appear in `non notes --page` and `non wait`. The browser check needs a run. |
| 7/18 | begun | #0 | Text files on issues have an editor and drafts by version. Saving adds a version and tries to join separate changes. Compare versions shows both texts before replacing the newer one. Markdown uses the page editor and rectangular CSV and TSV files use the grid. During a shift, `non attach` checks the version read with `non save` and joins separate text edits. That record lasts until sign-off or server restart. The browser check and whole-project attachments remain. |
| 7/17 | begun | #152, #0 | The grid reads and writes rectangular CSV and TSV files on issues and in Mac folders. Other tables open as text. Edits to separate records can join, even with multiline cells. Changes to the same record need review. |
| 8/1 | begun | #39, #229 | The drawings are there and approved, and Excalidraw was tried in WebKit (`docs/notes/stage-8-trial.md`). The other questions of the trial are open: frames, hidden windows, "Try it", listening agents, and the app's own web view. |
| 8/2 | finished | #229, #230 | Drawing, version reads, conflict handling and undo are in place. Undo without a number follows redos. An arrow can be edited, detached or restored after its target is removed. History groups consecutive edits by the owner on one canvas. |
| 8/3 | begun | #229, #230 | Notes on spots, shapes, the whole canvas and parts of a screen, with replies, receipts and settlement. Project canvases, notes and screen requests include partner teams. After a new version each note finds its part again, or says that it may be wrong or is lost. Search, and notes of other kinds, are missing. |
| 8/4 | begun | #229, #230 | Trash counts canvases, notes and pictures. The restore proof covers screen versions, a pick, a link and an issue made from a note. Restoring a backup warns when emptied canvases or notes return. The owner can pick a design, with a reason, and turn notes into issues. The brief of an issue names both. Search and inbox entries remain open, and so does "instead of" for a pick. |
| 8/5 | begun | #229, #230 | The drawing, note, screen and picture calls, `/frame` with a policy of its own, live changes, shape cache and waiting are in place, and the window sees who waits. Pointing and pictures of a whole canvas for agents remain open. |
| 8/6 | begun | #229, #230 | The CLI and MCP read and edit drawings, add screens, versions, single parts and pictures, read the look, handle notes and wait for activity. They mark canvas text from outside and from other agents, including draw conflicts. A picture of a whole canvas, the selection and making issues are missing. |
| 8/7 | begun | #229, #230 | The canvas, Talk, Notes, Changes and Things, an empty canvas with ways to begin, renaming, and the cards of a project and an issue use live data. Moving an open canvas to Trash shows unfinished notes and offers a copy of unsaved drawings. Restore reopens the canvas. Sharing a canvas is missing. |
| 8/9 | begun | #229, #230 | Notes on a spot, an area, a loop or one part have threads with "Not yet", Before and Now. Agents that wait for notes show at the head. Cancel keeps the draft. "Yes, here" and "Put it elsewhere" need calls that the core doesn't have, and notes on HTML parts use 8/8. |
| 8/10 | begun | #230 | Picking a design and "Turn into issues" work. Two states side by side, "As it was" and "Bring this back" are missing. |
| 8/13 | begun | #230 | "Talk" sends notes and replies, about what is selected or the whole canvas. A chat that streams its answer beside the canvas, and the agent's work, are missing. |
| 8/8 | begun | #230 | Screens stand on the canvas as frames with HTML and CSS, cleaned in the core and without scripts, and keep their versions. "Try it" waits for the owner's own yes. |
| 8/14 | begun | #230 | Agents put screens and pictures beside what is there, and "Ask for versions" gives each of one to six its own frame. Only the owner or the assigned agent can change or remove it while it waits. "Make a picture" with a model is missing. |
| 8/15 | begun | #230 | Parts are outlined, chosen, noted, drawn over, changed by hand and listed in Things. Strokes turn with their shape and keep their last position when it’s removed. |
| 8/16 | begun | #230 | A project has a look with colors, fonts, sizes and corners, edited on the canvas, and "Ask for opinions" works. A logo, parts such as a button, and making a look from a picture or from CSS files are missing. |
| 8/17 | begun | #230 | The editor with its tools, filters, steps, "Compare" and "Save as a copy" is written. Nobody has seen Vision take out a background yet: it needs the Mac app. |
| 8/18 | begun | #230 | Save as offers PNG, SVG, Excalidraw and standalone HTML for working screens. Send to offers issues, agents, chats and whole-canvas links for rooms and Docs. Linked chats include updated drawings with the next message. HTML import and picture cost estimates remain open. |

## Planning, and the rest of stage 9

| Task | State | Pull requests | What is missing |
|---|---|---|---|
| 9a/1 | begun | #125, #171 | The light, dark, small and missing state drawings are there, with Automations. Reading the plan against the code and Linear's changelog, a few small states such as calendar export, and the owner's yes to the new drawings are missing. |
| 9a/3 | begun | #229, #231, #234 | Team and shared issue templates have separate drafts, default previews, usage counts, agent filing, undo and trash. Forms, sub-issues and project templates remain. Agents list shared templates and those of their teams. Template owners follow agent renames. |
| 9a/5 | begun | #229, #231, #234 | Team intake, reviewer permissions, required fields for To do, decisions, snooze, asking back, notices, undo and `non triage` are in place. Matching repeated declines remains. Triage calls the group Snoozed, including in announcements. Notices identify the agent who commented. |
| 9a/4 | begun | #231, #234 | Team automations run in order with savepoints, undo and loop detection. Actions can match a requirement by its exact text. The 500-issue timing check passed with 50 rules. Shared automations remain. |
| 9a/6 | begun | #229, #231, #234 | Live Triage counts suggestions from similar titles in the team. Agent suggestions, Inbox, other teams and `non` remain. |
| 9a/7 | begun | #151, #155, #172, #229, #231, #234, #0 | Triage and issue templates use live data, including missing fields, similar issues and three suggestion actions. Team Automations uses live data. Estimates use live data in team settings, on an issue, in New issue and in lists. Timed deferrals end on the open page and refresh the sidebar count on every page. Rules still use sample data in the gallery. Browser verification, forms, project templates, sub-issues, agent suggestions and the Automations page remain. |
| 9a/11 | begun | #151, #234, #235 | A page lists all projects, to search, filter and sort. A project opens on its plan, with real data: what it is for, milestones, the latest update or draft, state, lead, dates, dependencies and the chart with its forecast. The due date in the chart, the Goal view, `⇧M`, dragging issues onto a milestone, and milestones on the timeline are missing. A milestone that another window changed shows both versions, and drafts whose milestone is gone can be read and copied. |
| 9a/12 | begun | #231, #234 | Daily, weekly and monthly filings from templates follow the Mac’s local time and support skipping and one catch-up after sleep. You can set due dates, rotate assignments and wait for the last issue to close. Wider intervals remain. |
| 9a/8 | begun | #234 | Milestones of a project have a name, a note, a due date that can be a month, a quarter, half a year or a year, an order, undo and trash. An issue gets one on its page, in New issue, for several at once and with `non`. Projects can depend on others, also on those of another team, and circles are refused. `non next` offers the current milestone first and projects that wait last. Making a project out of a milestone, moving the projects that follow along, and inexact dates for projects are missing. |
| 9a/9 | begun | #234 | The course of a project goes back by the history: each week’s end for half a year, what came and what was done, and the issues behind each number. An issue that was reopened and finished again counts once. Weeks in which the project didn’t run don’t count for the finish date. Other scopes than a project, points, saved views, and a setting for the time zone are missing. |
| 9a/10 | begun | #234 | Agents draft updates with `non update`, the owner publishes them, and each keeps what was counted since the last one, by event. A draft that changed since it was read isn’t published. Older updates load 20 at a time. An agent only learns of issues and projects of its own teams. The owner gets a notice that names the project. Asking for one regularly, hours of work, moved milestones and dates in the count, and what the room said are missing. |
| 9a/2 | begun | #0 | Each team has a scale for estimates, with two larger sizes, 0 and a size above which a brief asks to split. Estimates from before, from an import or from another team stay. `non next` and claims don’t know drafted projects yet. |
| 9a/13 | finished | #0 | |
| 9a/14 | begun | #151, #0 | Votes are live on an issue’s page and for one or several issues in a list. The team tab uses the recurring issue page, and the rest of its choices remain. |
| 9a/15 | begun | #234 | Team cycles, issue assignment, local dates, progress from history, fixed results at close, catch-up after sleep or restore, optional carryover and agent reads. Breaks, automatic enrollment and recurring work remain. |
| 9a/16 | begun | #234 | Workspace initiatives, one parent, shared projects, issue counts, undo, Trash, agent reads and goals in briefs. Updates, health and search remain. |
| 9a/17 | begun | #234, #151 | Live cycle and roadmap pages, issue controls, project date edits, initiative draft recovery and saved Timeline views. The roadmap shows each project's last update, its milestones and what it depends on. Calendar (`.ics`) export, initiative updates and dragging between cycles are missing. |
| 9b/2 | begun | #234, #231 | Seven issue triggers, schedules, configurable limits, a 30-day history check and read-only CLI and MCP access. Other triggers, replay on one issue and fuller history reconstruction remain. |
| 9b/5 | begun | #234, #231 | Schedules file from templates. Filing from events, grouping and the explanation in briefs remain. |
| 9b/6 | begun | #234, #231 | The team tab has suggestions, editing, ordering, run history, a stopped rule’s recovery actions and undo. Browser verification, filtering, copying and manual runs remain. |
| 9e/14 | left out | | It is part of "Tools and skills" now. |
| 9f/1 | begun | #171 | Who can get in, the security log, sharing and people screens are drawn. Reading the plan against the code and the owner's yes to the drawings are missing. |
| 9h/1 | begun | #72, #171 | Drawings exist for time in status and chats on the phone. Reading the plan against the code and most of the drawings in Groups 1 to 6 are missing. |
| 9h/3 | begun | #168, #222 | Parsing a pasted list, `Op::CreateMany`, `WindowOp::ReadList`, `non create --from -`, the MCP tool and the New issue pasted-list flow are built. Turning a description into sub-issues is missing. |
| 9h/4 | begun | #163, #0 | Four link kinds in the core and `PullKind` in wire are built. Stage 3 adds `non pr --part` and choosing a link kind by hand. |
| 9h/7 | begun | #208 | Space looks at an issue in the list, on the board and in My issues, and cards move with Option and an arrow. The look at a project and at a search hit is missing. |
| 9h/8 | begun | #201, #222, #227, #229 | `issues.status_since`, `WindowOp::InStatuses`, the list, board and table column display, filter and sort, and time in each status on an issue are built. The undo walk checks that a later visit keeps its start time even when two moves share a millisecond. The 9b measure and showing how long beside Stuck are missing. |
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
| 11/3 | begun | #232 | Notes stay on their lines, and say when a place is a guess or the lines are gone. Whoever has the issue hears of them. Password files are refused. Missing: the owner’s own list of secret files, and looking at the main copy of a repository. |
| 11/4 | begun | #232 | The server follows work folders live, checks linked worktrees and renamed password files, and limits both previews. Calls include `WindowOp::{CodeFolders, CodeLook, CodeFile, CodeTree}` and `GET /v1/folders/<n>/live`. Missing: only folders of repositories that the owner added, the owner's own list of secret files, and new and removed lines for each file in the list. |
| 11/5 | begun | #232 | `non notes --issue`, `non note … --did`, `non note new --issue … --file FILE:LINES`, `non wait`, the notice and the brief know notes on lines, and so do the MCP tools. Missing: `--for` on a new note, and `non notes --file`. |
| 11/6 | begun | #232 | The Code tab of an issue shows the changed files and one of them, below one another or side by side, with "Follow along" and "Open in…". It shows agent summaries, syntax colors, recent saves, file search and a narrow picker. Lines are marked with the mouse or the keys, and notes on them are written, answered, moved and settled there. The WebKit test of the notes is written and hasn’t run yet. Notes in the sidebar beside a chat, exact authors and caret positions remain. |
| 11/6b | begun | #229 | The sidebar has Overview, Changes, Diff, Files, line marking and quoting. Changes and single files share the Code reader. Revealing a password file lets you read it only in that tab. The Background tasks tab follows direct messages and issue rooms. The gallery and guides cover the sidebar. WebKit tests passed before the wave merge. Changes checks work folders four at a time, refreshes on issue and crew changes and shows errors per issue. Older issues open in Changes and Diff. Open pickers keep the sidebar shortcuts out. These changes still need a WebKit run. |
| 11/9 | begun | #0 | In a linked worktree, Save joins changes, checks the branch, swaps files, keeps both versions and tells the shift with the claim. Drafts survive a restart. Two windows that edit the same draft keep separate copies. The server records the private copy before writing, waits for both folders after the exchange and never swaps back over a new edit. The Mac asks before saving files that can run commands, including project settings and Git hooks. Startup checks the copy by name and identity even if the file is gone. On the Mac it checks the volume UUID when recorded. An interrupted save stays a copyable draft if the two versions can’t be confirmed. The Mac checks for writers before letting go of an unchanged old copy. Later writes can be copied or joined. Password files stay read-only. Tests cover a full SQLite database, temporary file cleanup and an interrupted history write. Hard stops and a full work disk haven’t been tried. |
| 11/10 | begun | #0 | The issue’s Code tab opens CodeMirror with Save (⌘S), undo, drafts, joined changes, a choice at each overlap and side-by-side earlier versions. It notices lines lost from the latest save. Conflicts show long texts in parts and stack in narrow panels. The main copy and files too large for a draft stay read-only. Files with several hard links show a warning and can be opened in another app without showing their contents here. Refused drafts can be copied from Not saved. Interrupted saves open separately. Both versions can be copied. The draft shows the private file’s recorded path when available. Once recovery ends, discarding the draft asks first and offers Undo. Backspace stays in the editor. ⌘? opens the guide there. Restoring an earlier version opens the editor even for a large file. The changes need another window test. |
| 11/13 | begun | #0 | Find files (⌘P) searches all file names before lines, with changed files first in each group, case, pattern and path filters. Enter waits for the first hit for the current words. Scrolling loads batches in either direction. A restarted search keeps the old rows until the new rows arrive. It looks for the top hit up to its old position. The count is a lower bound until the total is known. The window test needs another run. Timings in 50,000 files haven’t run. |
| 12/1 | begun | #32, #34, #93 | The drawings are there. The results of the trial with real accounts aren't written down. |
| 12/2 | finished | #78 | |
| 12/3 | finished | #109 | |
| 12/3b | begun | #229 | Claude Code checks the plan before taking each message and checks for tools before showing the answer. Tested with a stand-in. A second turn and an expired session still need a real trial. |
| 12/4 | begun | #229 | Codex shares one app-server per account. Stand-ins covered cancellation, retries and usage updates during an answer. The app still needs a real trial for resumed events, tool servers at startup and the configured service tier. Gemini is separate. |
| 12/5 | begun | #161 | The common engine layer, `mac_engines`, `own_tokens` and talking with Splash are built and tested with stand-ins. Starting each of the owner's real setups on a quiet Mac and comparing isn't done. |
| 12/5a | begun | #76 | It is built and in use. Not sure: the one test with the real Keychain, which only the owner runs, isn't written down. |
| 12/5b | begun | #0 | Your own models can register llama-server and a chosen GGUF. The common launcher uses a private socket, a fresh key, offline options and the Mac sandbox by default. Startup settings, a helper model and warnings based on file size and free memory are connected. No trial with a real model or the Mac sandbox. |
| 12/5c | begun | #0 | Choose a running Ollama, LM Studio or compatible server on loopback. The owner confirms the listener and can reconnect one model. Chat, model lists, manual names, network warnings, optional keys in the native window and filtering Ollama cloud entries are connected. Unload asks first and only works for a chosen local model in Ollama or LM Studio. No real-program trial, generic socket files or remote computers. |
| 12/5d | begun | #229 | Direct chats at a selected address and busy retries share one engine. The computer setup page and certificate pinning remain. |
| 12/6 | begun | #143, #229 | One picker offers text-only plan chats, API keys and Mac models. The program table selects the account chat engine. Connected to the server in `/chats` (list, search, `/v1/words` streaming, drafts with file picks, send, stop, go on, ask again, rename, tune, usual, switch model, trash with undo, make issue, empty state linking to AI accounts, guide article, and `real-chats.spec.ts`). Missing: `ChatOp::AskToo`, `sha` on `ChatFile` for sent image previews, paid-switch `Desk::yes` confirmation on `ChatOp::Tune`, and Stage 12b tool-approval ("Allow?") prompts. Drafts links to the chat and checks for Trash. An open chat keeps unsent words in sight when moved to Trash. These changes still need a WebKit run. |
| 12/7 | finished | #149, #229 | Floating chats wait for layout before they can shrink. The scroll test covers repeated changes of width. Moving a chat still needs a WebKit run. |
| 12/8 | begun | #143, #229 | New chat defaults omit unsupported settings. Connected to the server for chat-side model tuning, switching, `mac_start`, and `MacModels`/`EngineView` state notes. Missing: the dedicated Mac models management page ("Your own models" settings, `BigStart` dialog wiring, and adding/changing/stopping engines from Preferences). |
| 12/10 | begun | #0 | A second reader reviewed the trial. `docs/notes/stage-12-threats.md` lists the remaining real trials. The owner’s read-through remains. |
| 12/11 | begun | #0 | A native Mac question takes folder and tool decisions in the trial app. The page can only ask to see it. The targets come before file contents. The everyday app stays off. A real window trial and a check of the fixes remain. |
| 12/12 | begun | #0 | Claude plan chats can use a chosen linked worktree in a test copy, with the program’s permission requests on its private pipe, step notes and file states. The Mac can confirm larger or slower folder copies. New chats inherit memory settings. Only working chats can use rule files. The Mac reviews changed project rules and imports before use, including edits by agents, unless the owner approved future changes. Writes to the verified default project memory folder have a live preview. The trial uses a stand-in. Real program checks, recovery and the account options remain. |
| 12/13 | begun | #0 | The Codex stand-in has a separate workspace process after an explicit choice in the Mac pane. The folder grant covers reported steps with paths inside it. Further approvals apply once. The footer shows the checkout and branch. Reported rule sources must match approved files through the held folder. Shared memory has no automatic file grant. A paid default or missing instruction list stops the start. The real trial, steering, effort and reset options, and ACP remain. |
| 12/15 | begun | #0 | Claude can ask once, remember an exact command in this chat or project until quit, or take a refusal with a reason. The Mac can forget commands and set how much to ask for one chat, a project or all. Tabs and the chat list show pending questions. Codex has its own choice. Lasting project rights and phone approval remain. |
| 13/1 | begun | #187, #189 | Only the small lists `web/src/words/about.ts` and `elsewhere.ts` exist for the guide. The shared `SETTINGS` and `GONE` table, `MoreOptions`, the little "i" and folding Preferences are missing. |
| 13/8b | begun | #171 | The setup screens are drawn in `setup_walk.py` and `setup_rest.py`. Reading the plan against the code and the owner's yes to the drawings are missing. |
| watching/7 | begun | #229 | Hooks, window calls, change notices and the test server example feed Background tasks. Crew and the selected agent’s work panel show counts. WebKit tests passed before the wave merge. Crew still needs a list of tasks under each agent. |
| watching/8 | begun | #229 | The server follows verified children of `non run` and offers Stop for those commands. Live process checks on a Mac, project chat streams, their launches and program-specific stops remain. |
| watching/9 | begun | #229 | Direct messages and issue rooms share a live task list and badge. Opening a task reads output. Stop waits for a list update, and asking the agent adds to the draft. Project chats and WebKit verification remain. |
| tools/1 | begun | #72, #98, #171 | The drawings are there and updated. Reading the plan against the code, the owner's look at their own accounts, Step 2b's three drawings and the owner's yes are missing. |
| tools/2 | begun | #0 | Local entries are grouped by destination and arguments. Owner answers about two tools use settings, history and Undo. Unknown lists and folder-only entries do not count as missing. A checked list of services with several addresses and command access through gh remain. |
| tools/3 | begun | #0 | The window reads local account settings, plug-in folders and skill names without starting programs. It hides private settings. The owner's examples, more list formats, live status checks and online connectors remain. |
| tools/4 | begun | #0 | Crew and accounts has Tools and skills with account and agent details, a local refresh, grouping questions and answers under More options. The settings gallery and a browser test use that page. Account-by-account instructions open in place. Richer descriptions, running setup and verification in WebKit remain. |
| tools/14 | begun | #0 | A separate read-only server function checks a selected guide and its folder for format problems, automatic actions, links, scripts, large files and possible key locations. The window does not call it. Import, copies, the owner’s choices, key handling, storage and recovery remain. |
| tools/15 | begun | #0 | A pure core function takes issue facts, approved guides and ranked description hits. It checks project and job scope before matching, keeps every Always guide, and skips manual and program copies. Library and search inputs, plan choices, usage suggestions and a trial against real issues remain. |
| tools/17 | begun | #0 | The Skills tab counts the skills and accounts found locally and shows their sources and agents. The library, import pane, settings for giving skills to agents, updates, counts of use and the issue view remain. |
| keys/1 | begun | #88, #171 | The keys are drawn, and Anthropic profiles were added. The cloud-run pages (`CloudFirst` and the rest), `KeyAddressUnknown` and the owner's yes are missing. |
| keys/9 | begun | #229 | The API keys section on AI accounts (add, edit, replace, remove, all-keys monthly limit, custom services, host privacy options, Mac password window handoff, paused-after-backup state), chat picker/spend/limit/paused handling, welcome link, gallery (`keys`), guide article (`api-keys`), and `real-keys.spec.ts` are built. Links to the company’s billing and key pages use the company catalog. Removal lists affected recent chats. Stale dialogs can’t overwrite changes in another window. Chats limit reply tokens and stop at the smallest remaining budget, keeping the partial reply. A service can still charge for hidden thinking. Missing: agents/issues/projects/usage on keys, "Hold it exactly", issue/test limits, key walks, and running `real-keys.spec.ts` outside the sandbox. |
| openrouter/1 | begun | #72, #88, #171 | Drawn for the main screens, including `AddOpenRouterWaits` and `OpenRouterKey`. `HostsMore`, the 2026-12-29 updates to the pictures and the owner's yes are missing. |
| openrouter/3 | begun | #229 | The per-key virtualized model list (`web/src/screens/keys/key-models.tsx`) with search, filter chips, stars in preferences, plain-language + per-1M pricing (never treating missing/negative prices as free), refresh with cached error display, and direct typed model IDs is built. Missing: unified cross-account/key `models::all()` list and server-backed `NNNN_model_stars.sql`. The server keeps the lists, prices and typed names. Refreshing a list updates picker prices across windows. |
| openrouter/4 | begun | #229 | Chats on any company or custom API key work end to end in the UI (model picker under API keys with prices, never auto-defaulting to a key, live spend below the input box, per-reply bill, limit/paused/retry trouble views, and host privacy settings). Missing: "Make an agent of it" (`crew.model`/`crew.key`), `NNNN_crew_model.sql`, and project-based host selection. Removing a key stops replies and retry waits. |
| keys/4 | begun | #229 | Keys for chats, day and month limits, shared month and concurrent reservations using the higher of the prompt estimate and recent costs. Agent and exact limits remain. |
| keys/5 | begun | #229 | Native entry, checks, Keychain storage, recovery after an interrupted save, native limit and removal confirmations, and pauses after restore for chats. Only newly entered keys save their last four characters. The wider permissions counter remains. |
| keys/6 | begun | #229 | The company table and chat cost calculation are in place, including cached Messages input. Failed connections release the reservation. No agent meter yet. |
| openrouter/6 | begun | #229 | One owner-supplied service address and form per row, with an optional key and prices. Messages supports “Longest answer”. The owner can also add a command by name. Program trials remain. |
| programs/1 | finished | #91 | |
| programs/2 | begun | #229 | One program table feeds the server, app, non and window. Program-specific readers remain in Rust. No new account table. |
| programs/3 | begun | #229 | First start, company groups, Runs on with plan readings, moving several agents together, hooks, chat key choices and the guide are in place. Browser verification and the choices for automatic work remain. |
| programs/4 | begun | #229 | Kimi accounts and Terminal commands. Hooks are pasted by hand. Plan readings, direct chat and real trials remain. |
| programs/5 | begun | #229 | Grok accounts and JSON hooks. No status or sign-out command until the answer can be checked. Plan readings, direct chat and real trials remain. |
| programs/6 | begun | #229 | One Muse account and JSON hooks. No usage probes yet. Contributor mode defaults to off for exec too. Plan readings, direct chat and real trials remain. |
| programs/7 | begun | #229 | GLM Coding Plan in Codex or Claude Code with manual setup. Standard keys for chats. Automatic key setup, quota and real trials remain. |
| programs/8 | begun | #229 | DeepSeek chat keys and a separate Harness folder. Headless prompts get the permission defaults too. Check Harness settings and try it. Agent access to saved chat keys remains. |

## Where it runs, finding things, and the guide

| Task | State | Pull requests | What is missing |
|---|---|---|---|
| runs/1 | finished | #79 | |
| runs/1b | begun | #105, #206 | The carrier in Rust has them. The online copy at Cloudflare doesn't have logs, open lines or rooms yet. |
| runs/2 | begun | #106 | The list of addresses and the check are there. "What hangs on the makers" on the page "New versions" in Preferences is missing. |
| finding/1 | finished | #71 | |
| finding/2 | finished | #88 | |
| finding/3 | finished | #127 | |
| finding/4 | begun | #0 | A server thread reads passages, saves numbers in finding.db and falls back to words when a question takes too long. Finding offers two checked downloads or a local model the owner chooses. A stand-in answered the questions. The separate finder, real downloads, isolation and load trials are still to do. |
| finding/5 | begun | #0 | Find checks access on each search and reuses unchanged passages in memory. Hits have a place, heading, reason and page check. Chats are for the owner by words. Folder notes stay on disk. Attached text and a PDFKit sample worked. On 50,000 short passages the last three runs took 27–49 ms after a first search of 392–401 ms. Earlier runs had pauses. See [timings](../../notes/finding-results.md). The PDF reader in its sandbox still needs a try. |
| finding/6 | begun | #0 | The command and MCP gave the same map and passage on a test copy. Briefings give linked pages first, then pages that fit the title by words or meaning. A stand-in gave the older reply. Trying the previous release in both directions is still to do. |
| finding/7 | begun | #0 | Search and the command menu share results and follow reading progress. Search has previews and links to passages. Preferences has Finding and its guide article, and Docs keeps its map. The browser and VoiceOver tries are still to do. |
| guide/1 | finished | #171, #195 | |
| guide/2 | begun | #187 | Reading article heads, checking shape, the Vite plugin and the Article component are built. Resolving `setting:` forms waits on stage 13's `SETTINGS` table, and `head.ts` still accepts `tried: not yet`. |
| guide/3 | finished | #189 | |
| guide/4 | begun | #189, #229 | The panel, search, collapsible All articles with current-screen mark, nothing-found options, offline footer, Search everything card and shell wiring work in the app. `use-guide.test.ts` and the before-and-after draw timing written into `docs/notes/guide-results.md` are missing. |
| guide/5 | finished | #200 | |
| guide/6 | begun | #202, #204 | All 86 articles are written so every built screen has one. None has been tried step by step by hand yet (all say `tried: not yet`), and `scripts/guide-old.sh`, `docs/notes/guide-old.md`, `web/tests/guide-buttons.spec.ts` and checking `non:` in `crates/non/src/mentions_tests.rs` are missing. |
