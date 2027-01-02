# Needless rules: take out what protects nobody. Short designs and implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nobody meets a "no", a detour or a limit in Nonlinear that protects nothing, and nobody adds a new one.

**Architecture:** Most of these rules are one check in the core and one control in the window. Each part takes out a group of them that share files, in one pull request. The bigger ones have a short design below. At the end somebody looks through the whole app once more.

**Tech Stack:** what is there. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, section 2.1, rule 12: "Nonlinear sets no limits of its own". This plan finds the places where the code doesn't keep to it yet.

**In plain words, for the owner:** three readers looked for rules that protect nobody. Their lists have 113 rows, and some rows stand in two lists. You said yes to taking them out. Afterwards you can correct what you have published, undo what you have just added, plan a cycle as long as you like, rename the letters of your issue IDs, share a project between teams, and switch the AI of a chat that works in a project. What stays has its reason at the end of this page.

## Why, and the test for every new refusal

Many rules in the app came from the order in which things were built, and not from a danger. Each one costs somebody a detour, and together they make the app feel stubborn. The owner wants people to decide for themselves, so a rule needs a reason or it goes.

**The test.** Before you write a refusal, a limit or an extra step, ask: **What does it protect? Words, files, keys, money, or what only the owner may do. Nothing: leave it out.**

- If it does protect something, say what in the message, and give the way on.
- A limit that a company, GitHub or the Mac really sets is a fact. Say whose it is.
- A number that keeps the Mac from stalling is generous and measured. Where the work can be done in portions, do that and leave the number out.
- "It isn't built yet" is no rule. Then the app says that it comes later.

The same test stands in `AGENTS.md`.

## How to read the tasks

- **W, B and F** are the three lists: W went through the app as a person, B read the code behind the window, F read the window. The number is the row. Each row stands here once, in a task or under "Stays, and why".
- **Where** is the place in the code on 1 January 2027, before any part was built. Short paths: `core/` is `crates/core/src/`, `server/` is `crates/server/src/`, `wire/` is `crates/wire/src/`, `non/` is `crates/non/src/`, `app/` is `crates/app/src/`, and `web/` is `web/src/`.
- **Safe** is what has to go on working.
- Tasks 1 to 8 and 10 are the parts with the same numbers. Part 8 was too much for one pull request, so it also has 8b. **Part 9, the bigger ones, is Tasks 11 to 18.** There is no Task 9, because 9a to 9i are names of stages.

**For every row:**

1. Read the code around it first. If the rule has a reason after all, leave it, and move its row to "Stays, and why" with that reason.
2. The core allows it, the window offers it where somebody looks for it, and an agent can do it with `non` and its tool if the owner lets agents do such things.
3. Undo, history, Trash, backups and "changed in another window" still work.
4. One question is enough where a question takes the place of a rule.
5. A number that was a limit becomes the first choice. Any other number can be typed.
6. The guide, the command help and the refusals say nothing of the old rule any more. Each task names the articles that were found.
7. Write a test only for data that could be lost, for rights, and for what would break again without anybody noticing (`AGENTS.md`, "Checks to run").

## What can run side by side

```
now              1 cycles and planning  ·  2 undo and Trash  ·  3 agents and crew
then             4 fields and types  ·  8 docs and files  ·  8b code, keys and GitHub  ·  7 finding things in pickers
after their own  5 chats and rooms, after the open work on messages (12's 15d)
open work        6 canvas, after the open work on the canvas (8's 10 and 19)
                 10 switching the AI, after permissions by AI (12's 15d)
bigger           11 a project in several teams, after 2 and 4  ·  12 the ID prefix  ·  13 what agents may change
                 14 to 16 chats that work, after 10  ·  17 Ultrafast  ·  18 the main copy
last             19 the audit once more, after stage 13's Task 15 and before its Task 16
```

`undo_rules.rs`, `call.rs` and the tables are touched by several tasks. The [plans' README](README.md) gives them one owner at a time. Tasks 1 to 3 run side by side all the same, because each changes other rows there. Whoever lands second joins them by hand and runs the undo walk again. Tasks 1, 4, 5 and 8 each need a table file. Its number is given when the pull request is merged.

---

# The smaller ones

### Task 1: Cycles and planning

**Waits for:** nothing.

- [ ] **Change the dates of any planned cycle.** The cycles beside it follow. Today only the running one's successor has dates. **Where:** `core/cycles.rs:638`, `web/screens/cycles/next.tsx:48`. **Safe:** finished cycles and their results stay as they are. *(B4, F14)*
- [ ] **End the running cycle earlier or later.** The end is today or after. Today an edit is refused even if the start stays the same. **Where:** `core/cycles.rs:618`, `:639`. **Safe:** the start and the days already worked. *(B5)*
- [ ] **Begin the next cycle a few days earlier.** The question says what that does to the running one. Today there is only "Start now". **Where:** `web/screens/cycles/next.tsx:68`, `cycles/screen.tsx:213`. **Safe:** the running cycle keeps at least one day. *(F15)*
- [ ] **Make a cycle as long as you like, and plan as many as you like.** 1 to 8 weeks and 1 to 15 ahead stay as quick choices. **Where:** `core/edit_forms.rs:243`, `core/cycles.rs:185`, `:620`, `:662`, `:676`, `web/screens/team/planning.tsx:244`, `:263`, `cycles/next.tsx:76`. **Safe:** dates stay real days, and no two cycles overlap. Calculate long plans in portions. Measure 200 weekly cycles and write the time down. *(B6, F13, W27)*
- [ ] **Wait for 26 weeks or more before a project gets a finish date.** Today the setting takes the number, and then the project says "Choose 25 weeks or fewer". Count whole weeks apart from the graph. **Where:** `web/screens/planning/lines.ts:68`, `core/course.rs:17`, `web/screens/project/pace.ts:19`. **Safe:** the pace still goes by the last eight weeks. *(F16)*
- [ ] **Make another template the default in one step.** "Replace it?" names the old one, and one undo takes back both changes. **Where:** `core/templates.rs:106`. **Safe:** there is still only one default for each audience. *(B8, W30)*
- [ ] **Each author has their own draft of a project update.** Today an agent writes over another agent's draft, and can't write one while the owner has one. **Where:** `core/updates.rs:222`. The index `one_draft` in `0032_drafts_and_reports.sql` allows one draft for each project, so this needs a table file. **Safe:** nothing comes out without the owner's yes, and every draft's words are kept. *(B7, W29)*
- [ ] **Correct a published project update.** Its author and the owner can. It says "Edited", and the earlier words can be read. **Where:** `core/undo_rules.rs:181`. **Safe:** nobody else changes the author's words without a trace. *(W28)*

**Drawings:** `CycleNext`, `CycleNow`, `TeamPlanning`, `Templates`, `UpdateWrite`. "Edited" on an update isn't drawn: take the look that a comment has.
**Guide:** `cycles`, `project-plan`, `templates`.

- [ ] **Commit.** `git commit -m "Plan cycles of any length, and correct what was published"`

### Task 2: Undo and Trash

**Waits for:** nothing.

- [ ] **⌘Z takes back something you have just added:** a comment, a project, a team, a page or a file. It goes to Trash through the operation that is there. **Where:** `core/undo_rules.rs:304`, `:309`, `:312`, `:323`, `:347`. **Safe:** what others have answered, changed or used since stays, and the message says why. *(W15)*
- [ ] **⌘Z takes back a link you have just added.** **Where:** `core/undo_rules.rs:132`. The event has the link's number already (`core/links.rs:56`). **Safe:** a link that was changed since stays. *(B25)*
- [ ] **The same sentence stands at eleven more things.** "You can't undo creating an item" (`NEW`, `core/undo_rules.rs:475`) also stands at a new label, font, look, canvas, note, chat, fact, decision, docs folder and copy of a page, and at the note on how an issue was resolved. No list names them. Go through each: undo it in the same way, or write down its reason.
- [ ] **⌘Z takes back resolving or reopening a note.** **Where:** `core/undo_rules.rs:121`, `core/notes.rs:866`. The event has no state from before yet. `AGENTS.md` says how the form of an event changes. **Safe:** not if somebody has acted on the note since. *(B26)*
- [ ] **⌘Z takes back skipping a scheduled issue.** **Where:** `core/undo_rules.rs:150`. Both dates are in the event (`core/automations.rs:1693`). **Safe:** only while the old date is ahead and the schedule hasn't changed or run. *(B13)*
- [ ] **Remove a status that was added by mistake, or change its type.** **Where:** `core/undo_rules.rs:305`. **Safe:** it can only go if no issue has ever used it, and its type can only change while no issue is in it. The last status of a needed type stays. *(W16)*
- [ ] **"Restore both"** brings a comment or subpage back together with its issue or page, in one step with one undo. **Where:** `core/trash.rs:846`. **Safe:** nothing else comes out of Trash with it. *(W31)*
- [ ] **Add a link again that is in Trash.** The app says whether it is on the issue or in Trash, and offers "Restore it". **Where:** `core/links.rs:48`. **Safe:** the link is never there twice. *(B24)*
- [ ] **Move a project or team to Trash while agents work in it.** One list shows who works on what, and one yes ends those claims. **Where:** `core/trash.rs:573`, `wire/trash.rs:99`. **Safe:** if somebody else has an issue by now, the question comes again, as it does when an agent is retired. *(W9)*

Each row needs these three cases: somebody else changed it meanwhile, two windows, and undo after a restart. Run the undo walk that `AGENTS.md` names.

**Drawings:** `Trash`, `ProjectTrash`, `HistoryChanged`, `StatusAdd`. "Restore both" isn't drawn: draw it first.
**Guide:** `undo`, `bring-back`, `make-a-project`, `add-a-team`, `add-proof-file`, `reply-from-inbox`, `change-statuses`, `team-statuses`, `add-or-make-a-label`.

- [ ] **Commit.** `git commit -m "Undo what you have just added, and restore two things in one step"`

### Task 3: Agents and crew

**Waits for:** nothing.

- [ ] **Take back a question that no longer matters.** The agent that asked can, and the owner can say "Not needed any more". **Where:** `core/undo_rules.rs:237`, `core/next.rs:175`. **Safe:** an answer that was given stays, and the agent hears that the question is closed. *(W8)*
- [ ] **Give an issue to an agent that isn't on shift.** It is kept as "next for this agent" and handed over at sign-on. **Where:** `core/claims.rs:2388`, `core/next.rs:176`. **Safe:** nobody else gets it meanwhile, unless the owner changes that. The issue says since when it waits, so an agent that never comes back is noticed. *(W6)*
- [ ] **Give finished work to one agent for review.** **Where:** `web/screens/issue/holder.tsx:171`, `core/claims.rs:2359`. **Safe:** nobody checks their own work. Use the test that holds when an agent takes a review itself (`core/proof.rs:1212`). *(W7)*
- [ ] **Change pauses while everything is stopped.** Crew shows them then, too. **Where:** `core/pause.rs:176`, `web/screens/crew/live-pause.tsx:25`, `crew/who-is-there.tsx:117`. **Safe:** nothing starts because of it. *(W26, F2)*
- [ ] **Lead a project yourself.** "You" stands in the list, as it does for an issue's owner. **Where:** `core/people.rs:113`, `core/projects.rs:223`. **Safe:** whatever asks the lead to do something can handle a lead who isn't an agent. *(W10)*
- [ ] **An agent corrects its own comment.** It says "Edited", and the earlier words are kept. **Where:** `core/edit_rules.rs:115`. **Safe:** only the author gets through (`core/texts.rs:146`). *(W13)*
- [ ] **Several agents sort Triage.** Each new issue goes to one of them. **Where:** `wire/triage.rs:14`. **Safe:** no issue is sorted twice, and a rule with one agent still reads as before. *(W36)*
- [ ] **Change an answer after more than a day,** on the issue's page. **Where:** `core/asks.rs:41` is how long "Waiting on you" shows an answered question. The core would still take a new answer. **Safe:** the list stays short, and the agent hears of the change. *(W18)*
- [ ] **Snooze an issue that an agent works on, and leave the claim alone.** Snoozing only hides it from the owner. Then the extra question before it goes, too (`web/screens/yours/snooze.tsx:52`): its only reason was that the claim ended. **Where:** `core/snooze.rs:52`. **Safe:** a question from that agent still comes through. *(W14, and F's "Looks arbitrary" 4)*
- [ ] **Snooze several issues at once, and outside reports too.** **Where:** `web/screens/issues/row-menu.tsx:149`, `core/triage.rs:193`. **Safe:** outside reports are still accepted one by one. *(W40, B23)*
- [ ] **"Refresh" in Usage looks again at once.** **Where:** `server/usage/follow.rs:317`. **Safe:** the ten minutes stay for what the app asks by itself. If a company says that it was asked too often, the page says so. *(W37)*

**Drawings:** `IssueGive`, `PausedCrew`, `Snooze`, `ProjectSettings`, `Usage`. "Next for this agent" and "Not needed any more" aren't drawn.
**Guide:** `answer-what-needs-you`, `give-or-end-claim`, `limit-new-work`, `see-how-full-plans-are`, `usage-plans`, `snooze`, `triage`.

- [ ] **Commit.** `git commit -m "Withdraw a question, line up work for an agent, and snooze without ending a claim"`

### Task 4: Fields, types, and several issues at once

**Waits for:** nothing.

**Fields and types**

- [ ] **Add, rename and recolor the choices of a custom field.** Then change its type and its team, too: the question says first how many values don't fit. **Where:** `core/own_fields.rs:137`, `:165`, `web/screens/yours/team-fields.tsx:181`. Today a choice's number is its place in the list. **Safe:** old choices keep their numbers, so no issue gets another value. Values that don't fit stay in the history, and one undo brings them back. *(W1, B2, F1)*
- [ ] **Use a comma in a choice and an equals sign in a field's name.** **Where:** `core/own_fields.rs:108`, `:121`, `:296`, `:306`. Only the text form in Terminal needs these signs, so that form gets a way to escape them. **Safe:** commands that work today still mean the same. *(B31)*
- [ ] **Decide who reviews an issue type of your own.** "Reviewers by issue type" lists all types of the team, as the exceptions below it do. **Where:** `web/screens/team/proof.tsx:69`. **Safe:** a type without a rule still follows "Everything else". *(F6)*
- [ ] **Put a type back under "Everything else".** **Where:** `web/screens/team/proof.tsx:71`. The core falls back already (`core/issues.rs:625`). **Safe:** work that is being checked right now goes on. *(F7)*
- [ ] **Choose who reviews pull requests without choosing who reviews issues.** **Where:** `core/team_settings.rs:266`. The column `issues` of `who_checks` can't be empty (`0001_init.sql:37`), so the table is built anew in a table file. **Safe:** `who_checks` in `core/proof.rs` stays the one place that decides, and every line that is there decides the same as before. *(B12)*
- [ ] **Set rules for more than 100 types.** **Where:** `core/team_settings.rs:372`, `:465`. **Safe:** each type is still checked. *(B34)*
- [ ] **Use a team's label in all teams.** "Use in all teams" stands in the label's menu. Labels of two teams still can't be merged as they are, because no issue could wear both, but the message offers this way. **Where:** `core/label_join.rs:208`. **Safe:** if another team has a label of that name, one question joins them. "I want to see it" stays as it is. *(W21)*

**Several at once**

- [ ] **Give issues of several teams their shared project, or none.** The table does that already. **Where:** `web/screens/issues/change-menu.tsx:171`. Only the early refusal has to go: the line below it picks the projects that fit all of them. **Safe:** an issue only goes into a project of its team. *(F5)*
- [ ] **Clear milestones and cycles of a mixed selection.** "No milestone" and "No cycle" stay there. **Where:** `web/screens/issues/change-menu.tsx:41`, `:163`, `:184`. **Safe:** a real milestone or cycle is only offered where it fits all. *(F19)*
- [ ] **Set an estimate on issues of teams with the same scale.** **Where:** `web/screens/issues/several.tsx:136`, `issues/change-menu.tsx:121`, `table/columns.ts:207`. **Safe:** each team's scale and its choice about zero. *(F17)*
- [ ] **Type a new number into an Estimate cell of the table.** **Where:** `web/screens/table/columns.ts:202`. Use the field that the issue's page has (`estimates/size.tsx`). **Safe:** only if the team takes any number. *(F18)*

**Board and timeline**

- [ ] **Drop a card into another priority, project, owner or agent.** It sets what the board is grouped by. **Where:** `web/screens/issues/carry.ts:32`. **Safe:** dropping on an agent is assigning, with the same questions. What can't be set by hand, such as the parent of a finished issue, says so before the drop. *(W17)*
- [ ] **Hide flags on cards.** One more switch in Display. **Where:** `web/screens/issues/display.tsx:121`. **Safe:** flags stay on the issue's page, and a stuck issue still comes to "Waiting on you". *(W38)*
- [ ] **Move the due date of a one-day issue to an earlier day on the timeline.** Ask what Calendar asks: move the start, too, or clear it. **Where:** `web/screens/timeline/bars.ts:137`, `calendar/calendar.tsx:832`. **Safe:** an issue is never due before it starts. *(F20)*

**Drawings:** `TeamFields`, `TeamProof`, `TeamLabels`, `LabelJoin`, `SeveralMore`, `Display`, `CalTimeStates`. Editing a choice isn't drawn. The shape of `TeamLabels`, with a name and a color, fits it.
**Guide:** `custom-fields`, `proof`, `team-proof`, `team-labels`, `change-labels`, `select-several`, `move-a-card`, `change-what-shows`, `flags`, `estimates`.

- [ ] **Commit.** `git commit -m "Change fields and types later, and edit issues of several teams together"`

### Task 5: Chats and rooms

**Waits for:** stage 12's Task 15d, because its open work changes the same files.

**Chats**

- [ ] **Find a word in the whole conversation.** Today it can say "No matches" while earlier messages were never searched. **Where:** `web/screens/chats/conversation.tsx:92`. **Safe:** the window loads the part it needs and not everything. *(F3)*
- [ ] **Copy or save the whole conversation in one press.** **Where:** `web/screens/chats/transcript.tsx:39`. The app fetches the rest first. **Safe:** if fetching fails, nothing is copied and it says so. Half a conversation never looks like a whole one. *(F4)*
- [ ] **Rename an imported conversation.** **Where:** `core/chats.rs:159`, `:700`. **Safe:** its messages stay as they came, and importing again still recognizes it. *(B3)*
- [ ] **Keep one imported conversation for good.** **Where:** `web/screens/chats/keep.tsx:66`, `core/other_talks.rs:198`. The change exists, but only while importing again. **Safe:** the time limit stays for all others. *(F10)*
- [ ] **Import what is ticked while the list still loads.** **Where:** `web/screens/chats/bring-in.tsx:147`, `:179`. **Safe:** "Select all" waits for the whole list, and says so. *(F12)*
- [ ] **Send more than 20 files with one message.** **Where:** `core/chat_says.rs:799`, `core/sizes.rs:82`. Check the size of all of them together and what the chosen AI takes. **Safe:** the message stays whole. If it doesn't fit, nothing is sent and the files stay in the draft. *(B17)*

**Rooms and the Inbox**

- [ ] **Attach several files to a comment, and files in project rooms and direct messages.** **Where:** `core/rooms/mod.rs:297`, `:309`. A comment has room for one file, and a room's message for none, so this needs a table file. **Safe:** every table that names a file goes into `FileTable` and `IS_NAMED`, or the file is in no backup and goes after a day. Only who can read the room can open its files. *(W23, B14)*
- [ ] **Send a long comment through an issue's room.** It takes as much as a comment on the issue's page. **Where:** `core/rooms/mod.rs:290`. **Safe:** a smaller limit that the owner chose for agents. *(B15)*
- [ ] **Search all rooms to the end.** **Where:** `core/rooms/mod.rs:492`. Today it stops at 500 matches, and one busy room can use them all up. Answer in parts, and say how many there are. **Safe:** an agent only finds what it may read. *(B11)*
- [ ] **Mark a room as read, or hide it, without opening it.** **Where:** `web/screens/rooms/rooms.tsx:221`, `web/parts/actions/lines.tsx:18`. **Safe:** a message that comes in the same moment stays unread. *(F21)*
- [ ] **Hide resolved messages when they are older than what is loaded.** **Where:** `web/screens/rooms/live.tsx:332`, `rooms/words.ts:101`. Ask the server how many are resolved. **Safe:** the switch doesn't jump away while the room loads. *(F22)*
- [ ] **Answer an Inbox line whose issue nobody has.** **Where:** `web/screens/inbox/inbox.tsx:449`. **Safe:** it says who reads it. The sentence is there already: "This issue is unclaimed. Your message will be saved as a comment." *(W22)*

**Drawings:** `ChatFiles`, `RoomUnread`, `RoomMessageStates`, `Inbox`. Files in a room aren't drawn: take the look of `ChatFiles`.
**Guide:** `chats`, `rooms`, `inbox`, `reply-from-inbox`.

- [ ] **Commit.** `git commit -m "Find, copy and answer in chats and rooms without loading them by hand first"`

### Task 6: Canvas

**Waits for:** stage 8's Tasks 10 and 19, because their open work changes the same files.

- [ ] **Ask for as many versions and opinions as you like.** Six and ten stay as quick choices. Show the whole request before it goes, and send a big one in portions. **Where:** `core/canvas/screens.rs:26`, `core/notes.rs:14`, `web/screens/canvas/ask.tsx:28`, `:82`. **Safe:** the whole request goes or none of it. Versions past Z need names, too. *(W34, B30, F28)*
- [ ] **Start a canvas with several agents.** Use the picker that "Ask for a screen" has. **Where:** `web/screens/canvas/start.tsx:90`. **Safe:** each agent gets at least one version. *(F27)*
- [ ] **Duplicate the same part twice.** The next free name is `…-copy-2`. **Where:** `web/screens/canvas/canvas.tsx:503`, `canvas/hand.ts:110`, `core/canvas/html.rs:1185`. **Safe:** names on a screen stay unique, and the window and the core choose the same one. *(F29)*
- [ ] **Write one note about nine parts or more.** **Where:** `core/canvas/spots.rs:54`, `web/screens/canvas/canvas.tsx:968`, `:1105`. **Safe:** how much can be drawn still has its own limit (`POINTS`). *(B29, F30)*
- [ ] **Point at any part of a big screen.** List the parts in portions, and look for one part in the whole screen. **Where:** `core/canvas/html.rs:18`, `:471`, `web/screens/canvas/things.tsx:317`. **Safe:** the limits on elements and nesting stay. *(B27, F31)*
- [ ] **Keep more than 60 styles.** **Where:** `core/canvas/look.rs:11`. They go into every screen, so limit the length of that text and not their number. **Safe:** each value is still checked. *(B28)*
- [ ] **Send a canvas to a finished issue.** **Where:** `web/screens/canvas/places.tsx:62`. The core allows it. **Safe:** finished issues show their status and come after the open ones. *(F23)*
- [ ] **Move a canvas to another project or issue.** "Move to…" in its menu. **Where:** `core/canvas/mod.rs:165` makes one in its place, and nothing moves it later. **Safe:** the question says which agents can read it there and which can't any more. Links, notes and versions come along. *(W19)*

**Drawings:** `CanvasVersions`, `CanvasSeveral`. "Move to…" isn't drawn.
**Guide:** `canvas`, `canvases`.

- [ ] **Commit.** `git commit -m "Ask for any number of versions, and move a canvas"`

### Task 7: Finding things in pickers

**Waits for:** nothing. It goes by "Long lists, everywhere the same" in `AGENTS.md`: a picker looks through all entries, also those that aren't loaded, and what is cut says how many there are.

- [ ] **Find an issue by its title when many other things mention it.** Look for issues only, and count after that. **Where:** `web/screens/issue/screen.tsx:199`, `core/search.rs:330`. **Safe:** an exact ID still comes first. *(F8)*
- [ ] **Find finished and older issues in every picker.** Rooms, pages and canvases only know the issues that the window has, and a finished one leaves those after 14 days. **Where:** `web/screens/rooms/live.tsx:452`, `docs/live.tsx:51`, `canvas/live.tsx:197`, `web/store/store.ts:191`. **Safe:** what is in the window comes at once, and the rest when somebody types. *(F9)*
- [ ] **Go on to all matches.** Today the lists stop at 30, 40, 50 or 200, and some don't say so. **Where:** `web/screens/canvas/places.tsx:23`, `:63`, `:79`, `:83`, `rooms/live.tsx:452`, `map/tie-menus.tsx:67`, `canvas/start.tsx:109`. Use `usePortion`, which the canvas uses for chats already. **Safe:** the focus stays on its line when more come. *(F24)*
- [ ] **Look for a long pasted passage.** Only its first 32 words count today, and nobody is told. **Where:** `core/search.rs:21`, `:259`, `core/chats.rs:263`. The number keeps the database from being busy for too long. So look for the first 32, and check the other words in what was found. **Safe:** measure the slowest search before and after. *(B10)*

**Drawings:** `IssueTieFind`, `Search`.
**Guide:** `search`, `find-anything`, `tie-issues-together`.

- [ ] **Commit.** `git commit -m "Every picker finds every issue"`

### Task 8: Docs, files and single limits

**Waits for:** nothing.

- [ ] **Add a second folder called `docs`.** You give it another name in Docs. **Where:** `core/docs_folders.rs:90`, `server/docs_folders.rs:283`. **Safe:** agents find a folder by its name, so names stay unique. Folders still can't overlap. *(B1)*
- [ ] **Move a page to another project.** **Where:** `core/pages/place.rs:51`. **Safe:** the question says who can read it there. Its subpages go along, links go on working, and one undo brings all of it back. *(W20)*
- [ ] **An agent lists a page's versions and records its check with the tools.** **Where:** `non/tools.rs:44`. Both commands exist (`non/pages.rs:557`). **Safe:** the same rights as in Terminal. *(B35)*
- [ ] **An agent compares two versions that it can read.** **Where:** `core/pages/side_by_side.rs:206`. **Safe:** it must be able to read both, and private suggestions stay private. *(B36)*
- [ ] **Prove one requirement with several files.** **Where:** `wire/call.rs:434`. A line of "Done means" has room for one file (`0001_init.sql:56`), so this needs a table file. **Safe:** each file keeps the version that was looked at. Backups know the new table. *(W35)*
- [ ] **Zoom a PDF beyond 400%.** **Where:** `web/screens/files/pdf.tsx:140`. **Safe:** how much is drawn at once has its own limit (`pdf.tsx:214`). *(F37)*
- [ ] **React with any emoji.** Paste it into the picker. **Where:** `web/screens/yours/emoji.ts:5`, `yours/reactions.tsx:117`. **Safe:** the core checks that it is a single emoji (`core/reactions.rs:16`). *(F32)*
- [ ] **Open a long link that was saved.** Saving takes 8,192 bytes and opening 2,048. Use one length. **Where:** `core/links.rs:19`, `server/window.rs:33`. **Safe:** only web addresses leave the app. *(B9)*
- [ ] **Edit a long goal of an imported project.** **Where:** `core/projects.rs:84`, `core/imported.rs:1716`. Use the import's length for both. **Safe:** nothing gets cut off. *(B16)*
- [ ] **Create an issue with more than 50 files.** **Where:** `core/issues.rs:679`, `core/sizes.rs:21`. Look at the size and not at the number. **Safe:** all of them are attached or the issue isn't made. *(B32)*
- [ ] **Offer more than 20 choices in a question.** **Where:** `core/asks.rs:518`, `core/sizes.rs:23`. **Safe:** the whole question has a length, and choices stay different from each other. *(B33)*

`core/sizes.rs` has more such numbers, such as 50 labels on an issue and 100 teams for an agent. Go through the file once with the test above.

**Drawings:** `DocsFolderAdd`, `PageMove`, `IssueTick`, `FilePdf`, `Reactions`. A name for a folder and several files at a line aren't drawn.
**Guide:** `mac-folders`, `pages`, `tick-done-means`, `reactions`, `issue-files`.

- [ ] **Commit.** `git commit -m "Move pages between projects, and prove a line with several files"`

### Task 8b: Code, keys, GitHub and the window

**Waits for:** nothing.

**Code**

- [ ] **Write a note about more than 200 lines.** The limit of 64 KB beside it is enough. **Where:** `core/code/lines.rs:12`, `web/screens/code/changes.tsx:83`. **Safe:** lines that may hold a password still can't be quoted. *(W32)*
- [ ] **Add a picture to a note on code.** Notes on a canvas have one, and the column is there. **Where:** `core/notes.rs:431`. **Safe:** backups and Trash know the picture. *(W33)*
- [ ] **Quote a whole file in a chat.** Today the app takes 120 lines around the first change without saying so. Show the lines that would go, and let somebody choose the whole file. **Where:** `web/screens/code/changes.tsx:81`, `:179`. **Safe:** the look for passwords. *(F35)*
- [ ] **Read all of a long quote when comparing it.** **Where:** `web/parts/side-tabs/quote-tags.tsx:97`. Show further portions. **Safe:** very long text is still drawn in parts. *(F34)*
- [ ] **Compare side by side in a narrow window.** "Unified" stays the first choice there. **Where:** `web/screens/code/changes.tsx:190`, `:428`. **Safe:** places that only have room for one column keep it. *(F33)*
- [ ] **Search in big source files.** Files over 5 MB are skipped, and nobody is told. Say how many were skipped, and go on through them in portions. **Where:** `server/code/find.rs:14`, `:224`. **Safe:** the look for passwords covers the whole file. *(B18)*
- [ ] **Go through more than 2,000 changed files.** **Where:** `server/code.rs:29`, `:237`. Keep the first portion and offer the next. **Safe:** the list doesn't jump while files change. *(B19)*

**GitHub and keys**

- [ ] **Choose a repository after the 1,000th.** **Where:** `server/github.rs:39`, `:622`. Archived ones use up places, too. Keep the address of the next page and ask when somebody wants more. **Safe:** GitHub's own limits. *(B20)*
- [ ] **Link more than 100 repositories to a team.** **Where:** `core/team_settings.rs:26`, `:492`. **Safe:** how often GitHub is asked stays as it is. *(B21)*
- [ ] **Say in seconds how long a key tries again.** **Where:** `web/screens/keys/key-form.tsx:70`. Today a saved 120 seconds turns into 60 when somebody edits something else. That loses a setting, so mend it first. **Safe:** "Until Stop" stays. *(F11)*

**The window**

- [ ] **Use a common shortcut for Quick Add.** Say what it takes away ("Copy won't work in other apps"), offer "Use anyway", and then run the test that is there. **Where:** `web/screens/quick/may-be-keys.ts:58`, `quick/quick-keys.tsx:237`. **Safe:** if the Mac says no, that counts. *(F25)*
- [ ] **Open another pane while one fills the window.** Do both steps in one. **Where:** `web/screens/tabs/panes.tsx:87`, `web/parts/panes/layout.ts:543`, `:552`. **Safe:** only if it has room afterwards. *(F26)*
- [ ] **Look at two backups at the same time.** **Where:** `server/inside.rs:248`, `web/screens/backups/backups.tsx:103`. Each has a copy and a key of its own already. **Safe:** each preview is read-only, keeps its one window, and is cleared when it closes. Look at the free space before each. *(F36)*

**Drawings:** `CodeNote`, `KeysAnswers`, `Backups`, `GitHubAdd`, `KeyAdd`. The choice of lines before a quote isn't drawn.
**Guide:** `code-tab`, `quick-add`, `look-into-a-backup`, `api-keys`, `link-github`, `window-tabs`.

- [ ] **Commit.** `git commit -m "Read, quote and search code to the end"`

### Task 10: Switch the AI of a chat that works in a project

**Waits for:** stage 12's Task 15d, because permissions by AI change the same lines.

The owner asked: "Wait, why can't chats that work in projects switch their AI?" Today any other model is refused with "Choose Just talk before switching models.", even another one of the same AI on the same account (`switching` in `server/chats.rs:570`). [Stage 12](2026-12-26-stage-12-chats.md) says that the owner can pick another model in the middle ("Nonlinear keeps the words"). No list has this row, because it was known when they were written.

- [ ] **Another model of the same AI on the same account: at once, without a question.** The folder, the permissions and a running "Go ahead" stay. "Same AI" means the same family as in permissions by AI. With an OpenRouter key another family is another AI.
- [ ] **Another AI or another account: one question by the Mac, before anything goes there.** It names the new AI and account, the folder, and what it may do there by the owner's settings. Then the chat goes on with everything said so far, or with a handoff if the chat is too long for it.
- [ ] **Only between answers.** While one is being written, the picker says so.
- [ ] **The chat has a line where it happened:** "Goes on with … from here."
- [ ] **It never happens by itself,** nor by an agent or a retry. Without a yes everything stays as it was, also what was typed.
- [ ] **An AI that can't work in a folder yet** says so in the picker, and offers "Just talk".
- [ ] **The question can be turned off.** The owner asked for "an off switch, add a check box they can check for 'don't show me this again'". The box says "Don't ask me again when I switch AIs", and it only counts together with the yes. The Mac's `NSAlert` has such a box (`showsSuppressionButton`), and the question for chats that work is one (`ask_work` in `app/mac.rs`).
- [ ] **The same thing is a switch in Settings > Permissions:** "Ask before another AI works in a chat's folder", on at first, and found by the search for settings. Turning it on needs nothing. Turning it off goes through the Mac's own question, as everything that gives more rights, so that no page and no agent can do it.
- [ ] **With it off a switch happens at once.** The picker still says which folder the AI gets and what it may do there, and the line in the chat stays. Only the owner can switch.
- [ ] **It is for this question only.** The first yes for a folder, money, and everything else that the Mac asks stay as they are.

**Tests:** `the_same_ai_switches_without_a_question`, `another_account_gets_nothing_before_the_yes`, `a_ticked_box_without_a_yes_changes_nothing`, `no_page_and_no_agent_turns_the_question_off`.
**Drawings:** `AgentsMay` has the page for the switch, without this line. The question with its box and the line in the chat aren't drawn.
**Guide:** `chats`.

- [ ] **Commit.** `git commit -m "Switch the AI of a chat that works in a project"`

---

# The bigger ones

Each has a short design: what changes, what it costs, what could go wrong, and what the screen looks like.

### Task 11: A project in several teams, and moving it

*(W2)* **Waits for:** Tasks 2 and 4.

**What changes.** A project gets the field "Teams" in its settings. One team leads, and others can join. To move a project, add the new team, make it the leading one, and take the old one out. "Move to team…" in the project's menu does all three at once. The tables are there: `projects.team_id` leads, and `project_teams` has the others. Until now only an import fills them (`core/imported.rs:1743`). `core/edit_rules.rs:226` has no rule for teams.

**What it costs.** About a day, and most of it is looking. 27 files of the core read the leading team of a project, in about 50 places. Some of them know partner teams already: what an agent may see (`access.rs:38`), whether an issue fits (`projects.rs:182`), pages (`pages/tree.rs:28`), and Trash (`trash.rs:643`). Go through the others one by one:

| Where | What to look at |
|---|---|
| `bells.rs:366`, `views_saved.rs:64` | A saved view of a project takes the leading team only. A bell there misses the issues of the others |
| `inbox.rs` (ten places), `history.rs`, `reads.rs:228` | Whether a line shows, and what happens to it when the leading team is in Trash |
| `canvas/mod.rs:35`, `rooms/mod.rs:79`, `chat_context.rs:143` | Who may see the project's canvases, its room and its chats |
| `pause.rs:141`, `milestones.rs:266`, `initiatives.rs:43`, `token_sums.rs:506` | Lists and counts of projects by team |
| `label_join.rs:340`, `things.rs:55` | Which labels a project can have |

**What could go wrong.**

- *More agents can read it.* Who works for the new team sees the project, its pages, files, canvases and room. That gives rights, so only the owner can do it, and the question names the agents.
- *Agents lose access to the folder on the Mac.* That switch goes off when a team joins (`docs_folders.rs:100`), and undo doesn't turn it on again. That stays. The question says it before.
- *Issues of a team that leaves.* They can't stay in the project. The question says how many there are and offers two ways: take them out of the project, or move them to another team of it. Their milestones come back with the undo.
- *An import that runs again.* It writes the teams anew (`imported.rs:1735`). Once the owner has chosen here, the import leaves them alone, as it does with estimates.

**The screen.** "Teams" stands below "Lead" in `ProjectSettings`, as chips with the leading one first. **The field and both questions aren't drawn.**

- [ ] **Step 1: Draw** the field, "Move to team…" and the two questions.
- [ ] **Step 2: Write the failing tests:** `a_team_that_joins_sees_the_project_and_nothing_else_of_the_other_team`, `a_team_that_leaves_leaves_no_issue_behind`, `moving_a_project_is_one_change_with_one_undo`, `folder_access_goes_off_and_undo_doesnt_bring_it_back`, `a_second_import_keeps_the_owners_teams`.
- [ ] **Step 3: Core,** with an event of its own (`project.teams`), and each place of the table above.
- [ ] **Step 4: Window and `non`.** The pickers know partner teams already (`issues/of-team.ts`).
- [ ] **Step 5: Guide:** `project-settings`, `change-project-settings`, `project`. **Commit.** `git commit -m "Share a project between teams, and move it to another one"`

### Task 12: Rename an issue ID prefix, and make it longer

*(W11, B22)* **Waits for:** nothing.

**What changes.** "Issue ID prefix" becomes a field (`web/screens/team/general.tsx:30`). ABC-12 is then ABCD-12 everywhere in Nonlinear, and ABC-12 still finds it. An import does this already when a team was renamed in Linear (`core/imported.rs:977`): it keeps the old ID of each issue in `issue_aliases`, keeps the old prefix's numbers from being given out again, and takes drafts along. Take that piece out and use it for both. **Seven letters were our own choice** (`core/teams.rs:19`, `wire/merge.rs:63`). Both numbers change together. They become 20: long enough for a word, and short enough for a card.

**What it costs.** About a day. Each issue of the team gets a line in `issue_aliases`. Measure it with 5,000 issues.

**What it touches:**

| What | How |
|---|---|
| Issues, in Trash too | One alias each. The prefix stands only at the team, so the issues themselves don't change |
| Drafts | `take_drafts_along` handles an issue's drafts. A team's own drafts have the prefix in their name (`draft.team-…`, `core/prefs.rs:438`) and have to come along, too |
| Automations | "Move to team" keeps the prefix in its words (`wire/automation.rs:26`, `core/automations.rs:492`). Rewrite it, or keep the team's number from now on |
| Saved places | Favorites, the sidebar and kept tabs have addresses such as `/team/ABC/issues`. `core/favorites.rs:119` follows an issue that moved, and no team yet |
| Open windows | The window finds a team by its prefix (`web/store/shown.ts:184`, `store.ts:223`). It hears of the change and goes to the new address |
| Branches, pull requests and work folders | They keep their old names. A branch `abc-12` still finds its issue (`core/pull_moves.rs:56` asks for old IDs, too). The search in a team's GitHub work only knows today's ID (`core/git_work.rs:304`) |
| Old words in comments, pages and history | They stay as written, and their links work |
| Agents at work | An old ID in a command still works. Their next brief says the new one |

**What could go wrong.**

- *The prefix is taken,* by another team, one in Trash, or one that was removed for good. Then it is refused, as for a new team (`core/teams.rs:530`).
- *A new ID was once somebody else's old one.* The import refuses that case (`core/imported.rs:993`), and so does this.
- *Another team takes the free prefix later.* Its numbers begin above all old ones (`core/put_back.rs:909`).
- *Going back to the old prefix* has to work as well, and it is how undo does it.

**The screen.** `TeamGeneral` has the prefix as plain text. The field is the one for "Name". The question says: "312 issues get new IDs. Old IDs still find them. Branches and pull requests keep their names." **The question isn't drawn.**

- [ ] **Step 1: Write the failing tests:** `old_ids_find_their_issues_after_two_renames`, `renaming_back_gives_the_old_ids_again`, `no_number_is_given_out_twice`, `an_automation_still_finds_its_team`, `a_teams_drafts_and_saved_places_come_along`, `a_pull_request_with_the_old_id_still_moves_its_issue`.
- [ ] **Step 2: Core:** one function for the import and the owner, with an event of its own (`team.prefix`). **Step 3: Window and `non`.** Agents can't do it unless the owner lets them change team settings.
- [ ] **Step 4: Guide:** `change-a-team`, `team-settings`, `add-a-team`, `new-team` and `first-start` all say that the prefix is permanent. **Commit.** `git commit -m "Rename an issue ID prefix, and keep every old ID"`

### Task 13: What agents may change

*(W12)* **Waits for:** nothing.

**What changes.** This is planned, in the first paragraph of Task 54 of [Ways of working and rules](2026-12-27-ways-of-working-and-rules.md). Nothing new is designed here. That paragraph just comes now, because it needs nothing of the rest of Task 54. Settings > Permissions gets the section "What agents may change in Nonlinear": for all agents, a project or one agent. The nearest one counts. Everything begins as it is today.

**What it costs.** More than a day. The refusals stand in two lists and in many single checks: `May::Owner` in `core/edit_rules.rs:103`, and for example `core/trash.rs:169`, `core/pages/tree.rs:457` and `core/links.rs:36`. First find them all, then make one decision for all of them.

**What could go wrong.**

- *An agent gives itself more rights.* Giving rights always stays with the owner. So does everything that makes more rights count, as Task 54 lists it.
- *An agent makes its own work easier to finish.* The type of an issue and "Done means" decide how much proof it needs. An agent that may change them still can't change them on an issue that it works on, and it never checks its own work.
- *Undo gives back something that is no longer allowed.* Undo asks the same decision.

**Until it is built,** the refusals say what comes: "Only the owner can do this for now. You'll be able to change that in Settings."

**The screen.** Drawn: `AgentsChange`, `AgentsChangeAll`, `AgentsChangeProject`, `AgentsChangeProjectAll`, `AgentsChangeAgent`, `AgentsChangeAgentAll`.

- [ ] **Step 1: List every owner-only check,** with what it is called on the drawn page. What has no line there gets one, or its reason.
- [ ] **Step 2: Write the failing tests** that Task 54 names, among them `an_agent_that_may_change_teams_or_the_crew_never_gets_more_rights_by_it`, and `an_agent_never_lowers_the_proof_for_its_own_work`.
- [ ] **Step 3: One decision in the core** for every way in: window, `non`, tools and undo. **Step 4: The page.** Then mark that paragraph of Task 54 as built.
- [ ] **Step 5: Commit.** `git commit -m "The owner chooses what agents may change in Nonlinear"`

### Task 14: Pictures and files in chats on a plan

*(W3)* **Waits for:** Task 10.

**What changes.** A chat on a Claude or Codex plan takes pictures and files, as a chat with an API key does (`server/talk/forms.rs:156`). Today it refuses them: "This chat only accepts text." (`server/talk/accounts.rs:170`, `web/screens/chats/live.tsx:967`). Our code sends one piece of text to each program (`server/talk/claude.rs:332`, `server/talk/codex.rs:549`).

**What it costs.** About a day, and a short try with real accounts. Pictures use more of the plan.

**What could go wrong.**

- *We don't know yet what each program takes.* Read its current pages first: which kinds of picture, how big, how many, and whether other files go along at all. A program that takes none says so for itself, by its name.
- *A chat that only talks has no tools.* So a file's contents go into the message. A path alone would make the program ask for a tool, and the chat would end.
- *A file goes to a company.* The look for passwords comes first, as at a key.
- *Switching the AI.* The new one gets the pictures, too, or the line in the chat says that it can't see them.

**Until it is built,** the refusal says: "Files in chats on a plan come later. Paste the text for now."

**The screen.** Drawn: `ChatFiles`, with the refusal for a model that only reads text.

- [ ] **Step 1: Read the pages of each program,** and write down what they say, with the day. **Step 2 (owner): one picture and one text file** in a chat on each plan.
- [ ] **Step 3: Write the failing tests** with the stand-ins: `a_picture_reaches_each_program_in_its_own_form`, `a_file_that_cant_go_stays_in_the_draft`, `a_file_never_makes_a_chat_ask_for_a_tool`.
- [ ] **Step 4: Implement. Guide:** `chats`. **Commit.** `git commit -m "Send pictures and files in chats on a plan"`

### Task 15: A chat works in a project's main folder

*(W4)* **Waits for:** Task 10, and Tasks 2 and 3 of [stage 9i](2026-12-29-stage-9i-what-other-apps-do-well.md).

**What changes.** The owner can pick the project's main folder for a chat. Today only a linked worktree counts (`server/runner.rs:280`, `:876`). The owner decided this in [stage 9i](2026-12-29-stage-9i-what-other-apps-do-well.md), question 11: yes, if you pick it. A worktree stays the first choice, and the Mac's question says: "Your own changes and the agent's then lie in one folder."

**What it costs.** A few hours for the folder, and some for the guard.

**What could go wrong.**

- *The agent writes over changes that aren't saved in git yet.* 9i's Task 2 keeps the files before each turn, and its Task 3 brings them back. Both come first: a warning alone brings nothing back.
- *`.git` lies inside the folder.* In a worktree it lies outside. An agent that can write in `.git` can put a command there that runs the next time somebody uses git. So writing there always asks, also under "Go ahead". The program's own sandbox has to hold that, and not only its tools for files: a command, a link and another spelling of the path count, too. A program that can't be held to it doesn't get the main folder, and the picker says why.
- *Two agents in one folder.* The question names who else works there.
- *The branch is `main`.* The line under the chat says so, as it does for every branch.

**The screen.** The Mac's own panel for folders, and the question that is there. Nothing new to draw.

- [ ] **Step 1: Correct `docs/notes/stage-12-threats.md`:** the row that says "Only a linked worktree … qualifies", and a new row for `.git`.
- [ ] **Step 2: Write the failing tests:** `the_main_folder_needs_its_own_sentence`, `writing_into_git_always_asks`, `a_command_a_link_and_another_spelling_reach_git_no_better`, `a_folder_that_was_swapped_ends_the_grant`, `a_worktree_goes_on_as_before`.
- [ ] **Step 3: Implement.** A fresh agent attacks it, because it gives an agent more room. **Step 4: Guide:** `chats`. **Commit.** `git commit -m "Let a chat work in a project's main folder"`

### Task 16: Codex can ask for more rights

*(W5)* **Waits for:** Task 10, and stage 12's Task 15d.

**What changes.** When Codex asks for the network, for a whole folder or for other rights, the owner gets the Mac's question. Today the answer is always no (`server/talk/codex.rs:826`), and nobody is asked.

**What it costs.** About a day.

**What could go wrong.**

- *One yes covers more than it looks.* A request for the network can stand for several commands. So the question names what Codex would really open. If a yes can be held to one host, it names that host, and the next one asks again. If it opens the whole network, the question says "the whole internet" and not a host. It also says how long the yes counts: for this step, or for this chat until quit. A request for a folder names its whole path.
- *A yes outlives its moment.* It is tied to the turn and the request, as every other answer.
- *A new form of question.* What Nonlinear doesn't know is still refused, and the chat says so.
- *"Go ahead" is on.* New websites still ask, as everywhere.

**The screen.** The Mac's own question for commands, with one more kind of text. `WatchAsks` shows how a website is asked about. **The questions for a folder and for other rights aren't drawn.**

- [ ] **Step 1: Read the message types** of the Codex version that we go by, and write down what each request can hold.
- [ ] **Step 2: Correct the threat note** ("A grouped network request is declined") and the test `codex_needs_its_own_workspace_choice_and_answers_one_request_at_a_time`.
- [ ] **Step 3: Write the failing tests:** `a_request_for_the_network_names_what_it_opens`, `a_yes_for_one_host_opens_no_other`, `a_yes_for_one_step_isnt_one_for_the_next`, `an_unknown_request_is_refused_and_said`, `no_page_can_answer`.
- [ ] **Step 4: Implement.** A fresh agent attacks it. **Commit.** `git commit -m "Ask the owner when Codex wants more rights"`

### Task 17: Ultrafast as a choice

*(W24)* **Waits for:** stage 12's Task 8, which makes "What may cost money".

**What changes.** Ultrafast can be turned on. Today it is refused, because it can cost real money (`server/chats.rs:760`). The design wants it off at first, and not refused. Its place is "Paid fast modes" under "What may cost money" at the account, off at first. That switch is planned, and there is no second one. In the chat's tuning Ultrafast is gray while the switch is off, and leads there.

**What it costs.** A few hours.

**What could go wrong.** Money, and only that. So the first yes goes through the Mac's own question: "This is real money, also on a plan. Nonlinear can't count it." It is only offered if the account lists it. Undo, a new chat or an agent never turns it on.

**The screen.** Drawn: `AccountMoney`, `ChatTunes`.

- [ ] **Step 1: Write the failing tests:** `ultrafast_is_off_until_the_owner_says_yes_at_the_account`, `an_account_without_it_doesnt_show_it`, `undo_never_turns_a_paid_mode_on`.
- [ ] **Step 2: Implement. Commit.** `git commit -m "Turn on Ultrafast where its price is said"`

### Task 18: Edit files of the main copy

*(W25)* **Waits for:** nothing.

**What changes.** The Code tab can save files in the main copy of a repository. Today it only shows them (`server/code/save.rs:734`). The setting is planned in [stage 11](2026-12-26-stage-11-the-workbench.md): "Write in the main copy too", No at first, for each repository, in the team's GitHub settings. It stands in sight, because it is about what may be lost.

**What it costs.** A few hours. Saving with a comparison is there, and so are drafts and both versions.

**What could go wrong.** The sentence at the setting says it: "You and an agent can then be in each other's way, and nothing keeps the change apart from finished work." Saving compares with the file on the disk first. In the main copy there may be no agent to tell, so a save there tells everybody who works in that folder.

**Until it is built,** the line in the Code tab says: "This is the main copy. You can read it here. Editing it comes later."

**The screen.** Drawn: `CodeMain`, where you choose where a change goes. The setting isn't drawn: it is one line with No and Yes in `TeamGitHub`.

- [ ] **Step 1: Write the failing tests:** `the_main_copy_is_read_only_until_the_owner_says_yes`, `the_yes_is_for_one_repository`, `a_file_that_changed_outside_is_compared_first`, `an_agent_doesnt_get_it_by_this_setting`.
- [ ] **Step 2: Implement. Guide:** `code-tab`, `team-github`. **Commit.** `git commit -m "Edit files in the main copy if the owner says so"`

---

# At the end

### Task 19: The audit once more, over the whole app

**Waits for:** Tasks 1 to 18, and stage 13's Task 15. It comes right before stage 13's Task 16, the last one of that stage. The owner asked for it before Nonlinear is called done.

Three readers who didn't build any of it go through the app at the same time and know nothing of each other. Each gets this plan's test and "Stays, and why", and one of the three orders.

**What all three get:**

> Look for arbitrary rules. Arbitrary is: a "no" that protects nobody. A detour where one step would do. A limit that somebody could reach in ordinary use and that nothing needs. "Only one" or "only when" that came from the order in which things were built. Something that can't be changed or taken back afterwards, though it could. A rule that holds in one place and not in the same case elsewhere. Something that people can do and agents can't, or the other way round, without a reason. A question that can't be turned off though nothing is at stake. A control that is off and doesn't say why.
>
> Not arbitrary is: a limit that an AI company, GitHub or the Mac really sets. What keeps words, files, keys or money from being lost or sent unasked. What keeps an agent, a web page or somebody else's text from doing what only the owner may do. A generous number without which the Mac would stall. What isn't built yet, if the app says so.
>
> Don't sample. Make the whole list first, then judge each entry. Read the code around each one that looks arbitrary until you know why it is there. `git log -S'the sentence'` and the plans often say why. Change nothing.
>
> Answer with a table, the most annoying first: what somebody wants to do, what the app says or does now, file and line, why it is there, the simplest mend, and the size. Then what looks arbitrary and has a reason. Then how much you looked at, and what you didn't get to.

**The three orders:**

- [ ] **Behind the window:** `crates/core`, `crates/server`, `crates/non`, `crates/app`, and `online`. Every refusal and every limit: search for `Invalid(`, `Refusal::`, `Forbidden`, `at_most`, and every constant that is a number.
- [ ] **In the window:** `web/src`, without the gallery and the tests. Every control that can be off, missing or refused: search for `isDisabled`, `off=`, `whyNot`, `isReadOnly`, `slice(0,`, "can't", "only" and "first". Look also for what is simply absent: an action that the same thing has elsewhere, or a setting that can be set once and never changed.
- [ ] **As a person:** in the running app with a test copy, on the Mac and on the phone. Go through every article of the guide and every command of `non`, and try to do what somebody would want to do next: change it, undo it, do it for several, do it again, do it from the other side. Write down each "no". The first audit read the guide and the code for this and tried nothing in the running app, so this time it is done by hand.

**Then:**

- [ ] **Step 1: Put the three lists together.** Each row gets a mend, or its reason in "Stays, and why".
- [ ] **Step 2: Look at "Stays, and why" again.** Is each reason still true?
- [ ] **Step 3: Mend what was found,** in parts as above. Nothing is put off without the owner's word.
- [ ] **Step 4 (owner): Read one page:** what was found, what was mended, and what stays. **Commit.** `git commit -m "docs: record the last look for needless rules"`

---

## Stays, and why

These look arbitrary and have a reason. Don't take them out by mistake. The numbers are those of the second parts of the lists, so Ws1 is the first line there in W. Ws15 is about one preview having one window. That two previews can't be open at once is another rule, and it goes (Task 8b).

**Agents and checks**

- An agent can't check its own work, also under another name. Otherwise a check proves nothing. `core/proof.rs:1212` *(Ws1)*
- Claims, given answers and proof can't be undone. An agent has gone on from them. `core/undo_rules.rs:229` *(Ws2)*
- Nobody edits somebody else's comment. It would put words in their mouth. `core/texts.rs:146` *(Ws3)*
- "Waiting on you" stays in the sidebar. Agents wait there, and nothing else shows it. It can be moved. `core/favorites.rs:77` *(W39, Bs11, Fs3)*
- "I want to see it" can't be renamed or merged. Nonlinear knows your own check by that name. `core/label_names.rs:12` *(Ws9, Fs2)*
- The last visible status of To do, In progress, Needs a check and Done stays. Issues would have nowhere to go. `core/team_settings.rs:629` *(Ws8, Bs10, Fs1)*
- Rules never give outside reports a project, an owner or a status. Somebody else's text would start work. `web/screens/rules/kinds.tsx:103` *(Fs5)*
- A merge doesn't move issues by itself for some pull requests that a program opened. Their titles and branches can hold somebody else's ID. `core/pull_moves.rs:45` *(Bs8)*

**Accounts and money**

- An AI account can't be removed while an agent runs on it. Its folder has the sign-in. `core/accounts.rs:617` *(Ws4, Fs6)*
- Some programs have one sign-in for the whole Mac. That is the program's own limit. `core/accounts.rs:1031` *(Ws5)*
- `non run` takes paid keys out. Money would go unasked. `--keep-env` lets one through. `wire/paid.rs` *(Ws6)*
- A model without a known price is refused while a limit in dollars counts. The limit couldn't be kept. `core/company_keys.rs:367` *(Bs9)*
- The model picker never picks a paid key by itself. That would spend money without a decision. `web/screens/chats/pick.tsx:272` *(Fs8)*

**Files, folders and secrets**

- Code that may hold passwords can't be quoted. It would go to an AI company, and a key can stand anywhere in a file. `core/code/lines.rs:38` *(Ws7, Fs14)*
- Docs takes no hidden or system folder and not the whole home folder. Sign-ins and system files lie there. `core/docs_folders.rs:174` *(Ws10)*
- Folders in Docs can't overlap. A file could then be reached by two ways with different rights. `core/docs_folders.rs:85` *(Bs4)*
- Agents lose access to a project's folders when another team joins. The yes was for fewer people. `core/docs_folders.rs:99` *(Bs3)*
- Through Docs agents only edit documents and no programs. A right to change texts must not become one to change what runs. `core/docs_folders/writing.rs:51` *(Bs5)*
- A file with several hard links isn't saved. Its other names would keep the old contents. `server/code/save.rs:707` *(Bs6)*
- A preview that is cut short or has broken letters can't be edited. Saving it would destroy the rest. `web/screens/files/edit-file.tsx:14` *(Fs10)*
- Attached HTML and SVG are shown as text. Opening them could run somebody else's code. `web/screens/files/file-page.tsx:124` *(Fs11)*
- A subpage can't give agents more access than its parent. They could read what is hidden. `core/pages/tree.rs:512` *(Ws11)*
- Public repositories get only the issue ID as a branch name at first. A private title would be published. `non/pull.rs:59` *(Bs7)*

**Backups and the Mac**

- No second backup by hand within a minute. Each is a whole copy, and a loop would fill the disk. `server/jobs.rs:364` *(Ws13, Bs1)*
- A preview of a backup is read-only and has one window. The Mac would open a second one in the everyday app. `server/window.rs:1393` *(Ws15)*
- Paths of data and backup folders have a length. SQLite needs room for its own names. `core/sizes.rs:54` *(Bs2)*
- At most 20 more windows. Each follows every change, and the server has room for 40. `app/app.rs:54` *(Ws12)*
- Backspace doesn't lead to the page before. It could throw away what isn't saved. `app/windows.rs:145` *(Bs15)*
- Where a local model's program lies can't be undone. Each new place needs the Mac's yes. `core/undo_rules.rs:402` *(Bs14)*

**Chats**

- A chat's access to a folder ends when you quit. No old yes counts later. A lasting yes is planned (12's Task 15). `docs/notes/stage-12-threats.md` *(Ws14)*
- An imported conversation goes on through a draft. Its old messages stay quotes, and nothing is sent by itself. `web/screens/chats/live.tsx:554` *(Fs9)*

**Cycles, canvas and long texts**

- Starting a cycle now can't be undone. It closes another one, records its results and can move issues. `core/cycles.rs:642` *(Bs13)*
- Finished cycles can't be changed. Their results say what was true then. `core/cycles.rs:45` *(Fs7)*
- A screen on the canvas has at most 10,000 elements and 200 levels. A small file could otherwise take all of the memory. `core/canvas/html.rs:19` *(Bs12)*
- A part whose name isn't unique can't be edited by hand. The change could land on another part. `web/screens/canvas/hand.ts:74` *(Fs13)*
- Very long text is drawn in parts. WebKit needed 20 seconds for some texts of 100,000 letters. `web/screens/files/kinds.ts:191` *(Fs12)*
- An issue's list of changes stops at 1,000. "View full history" has the rest. `web/screens/issue/screen.tsx:162` *(Fs15)*
