# Stage 9h: the rest of Linear. Short design and implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Everything in Linear that no other plan has is here too, each piece where a person with many agents gets the most from it.

**Architecture:** These are small additions to things that exist or are planned, so no task makes a second truth. Ten of the tasks need nothing but what is on `main` today, or 1b's screens. The others wait for the stage that they add to, and say which. What Linear does by itself is a setting here, and often off at first.

**Tech Stack:** that of the stage each task adds to. New: only Apple's `SpeechTranscriber` (Task 34).

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, sections 1.9, 2.1 and 2.13 (stage 9), and the rows marked 9h in `docs/linear-parity.md`. Linear's documentation and changelog were read on 2026-12-29; the newest entry was that of December 17.

**In plain words, for the owner:** labels say what they mean, so your agents stop inventing new ones. Space shows an issue without opening it. A board can have a row for each agent. A list you paste becomes issues. You can see what has been in review for a week. Later you type the next message while an agent still works, read chats on the phone, talk over a recording and your agent can read what you said, and bring your pages over from other programs.

## The short design

### How it works, and what was chosen

1. **A named issue isn't a related issue, at first.** Agents name issue numbers all day, and a brief prints related issues. So an issue has a list "Named in", counted from the texts. A team can turn on that each of them counts as related.
2. **How long an issue has been in its status, and how long nothing has happened on it, are two questions.** Three agents can talk about a review for a week without finishing it. This stage counts the first. `unchanged_for` of 9b counts the second.
3. **A filter is a tree from now on.** Rules, targets, insights and ways of working will all keep one. Changing its form later would mean changing each of them. The screen stays as simple as it is.
4. **Space looks, and cards move with `⌥` and an arrow.** Today Space picks a card up. Nobody uses the window yet, so the key can still change.
5. **A reminder and a snooze share one key and one window.** The first leaves the issue in sight, the second puts it away. The window asks which, so nobody hides work by habit. It is the same key and the same window everywhere, each place with its own first choice: at a chat "Until it needs me", at a pull request in the queue "Until the agent mended it". A reminder comes once. What repeats is an issue that repeats (9a).
6. **A word beats a bare number.** "Prepare for TST-12" with "Part of TST-12" in the text doesn't finish TST-12. Of several words the weakest counts.
7. **A model's answer is checked by code before anybody sees it.** Each sentence of a summary needs a message that exists. A filter made from a sentence is shown as ordinary conditions.
8. **What the owner says in a chat waits its turn, in sight.** It can be changed, moved, taken out or sent now. After a stop or a crash nothing goes out by itself.
9. **What came from outside starts nothing,** also when it comes from Slack, a film or a page.

### What can be set

The first choice is in bold. What a number below fills in can be any other number, or "Never" or "No end".

| Setting | Choices | What can go wrong | Where, and which task |
|---|---|---|---|
| Agents may make labels | **Yes** / No, they get the list | "Labels multiply." | Team settings > Issue fields > Labels. 2 |
| A named issue becomes related | **No** / Yes | "Each brief gets longer." | Team settings > General > Issue links. 10 |
| Send with | **`⌘Enter`** / `Enter` | | Settings > General > Keyboard. 9 |
| Notices of a view you follow | **On the Mac** / also on the phone | "A wide view tells you fifty times a day." | At the view. 13 |
| Sum up long talks | **When I press** / By itself from 30 messages / Never | "Each one uses your plan." | Team, General. 17 |
| When I open an issue in another tool | **Nothing changes** / It goes to In progress | "It says so although nobody has begun." | Issue menu, folded. 19 |
| While an agent works, sending means | **When it is done** / Now | "It may leave what it was doing." | At the text box. 20 |
| Chats of this project on the phone | **No** / Yes | "They hold code and what commands printed." | The project's settings. 21 |
| What the tests need | **Tell me what is missing** / Copy these files / Keep them in the Keychain | "A file that is copied can be read by every agent that works there, and goes to its company." "Whoever starts a command can also print the value." | A repository's page, "Secret files" (stage 11), in sight. 22 |
| Commits by agents | **As your git has it** / Always signed / Never signed | "A rule on GitHub can then refuse them." | A repository's page, folded. 23 |
| A suggestion, for each kind and each value | **Show it** / Do it by itself / Hide it | "Nobody looks at it then." | Team, Triage. 28 |
| Close quiet issues | **Never** / after 180 days | "An old issue is often a finding that nobody read." | Automations. 29 |
| Open parts of an issue that you accept | **Ask me** / Leave them open / Cancel them / Mark them done | "Done without proof." | Team, Reviews. 29 |
| A canceled issue's pull requests | **Ask me** / Close them / Leave them | "It closes them in your name on GitHub." | A repository's page. 31 |
| Write down what is said in a film | **Yes, on this Mac** / When I press / No | "A long film keeps the Mac busy." | Settings > General > Writing, under "More options". 34 |
| A channel for each project; what may be asked in Slack | **By hand** / For each new one · **Nothing** / Look and file | "Whoever writes there can read your issues." | Slack's page, in sight. 36 |

### What it won't do

- It starts no agent, except where a stage that may do so already has the owner's yes.
- It copies no text, picture or theme of Linear's. A theme's colors come from what somebody pastes.
- It sends no film, no recording and no page to anybody to have it read.

## What only the owner can decide

Each is decided as recommended. A word changes it.

| | Decided |
|---|---|
| 1. Space or picking a card up? | Space looks. Cards move with `⌥` and an arrow |
| 2. Does an issue that is named become related by itself? | No, it stands under "Named in". A team can switch it on |
| 3. May agents go on making labels? | Yes, but they see the list first and are told which are close |
| 4. Do quiet issues close by themselves? | Not at first. There is a ready recipe |
| 5. May Nonlinear close a pull request on GitHub? | Only after a press, with the same yes as merging (9c, decision 4) |
| 6. Do chats go to the phone? | Off, and chosen for each repository |
| 7. May somebody in Slack ask your agents something? | Off. Later only people you trust, and only to look and to file |
| 8. The pictures, in seven groups (Task 1) | Each page is built only after your yes |

## Global Constraints

Those of 1b and of the stage that a task adds to, and:

- **No limit of our own stops the owner** (design 2.1, rule 12). A number here is only filled in.
- **The code's names win** over names here. Where a table or a word is there already, use it.
- **Nothing here costs money by default.** What asks a model goes by the job "Quick questions" in "Who does what", or by a model on this Mac.
- **Each new number, setting and thing that hangs on an issue** is in backups, in the trash and in undo in the same pull request.
- **Tables change only by new numbered files,** given their number at the merge, with one such pull request open at a time over all stages. Rule 3 of the [plans' README](README.md) says what a new number and a table that names a file need for the backups.
- **Text from outside is marked and never moves by itself.** It never sets a title, a "Done means", an owner or a status.
- **Read Linear's page for a feature once more before building it.**

## Review Focus

1. **An agent writes on an issue ten times in a minute.** Named in, a view that is followed and a summary each say it once. Pinned in Tasks 10, 13 and 17.
2. **Words that only look like ours:** "relates to" in a stranger's description, a list with links and ticks, a theme line of 10 MB. Pinned in Tasks 3, 4 and 14.
3. **Something waits, and then the Mac sleeps, the plan is used up or the app dies.** It is there afterwards and wasn't sent twice. Pinned in Tasks 12 and 20.
4. **A secret in what is handed on:** on the phone, to a test, in a picture, in a skill. Pinned in Tasks 21, 22, 24 and 26.
5. **A list of 5,000 issues** with two groupings and parts under their issues. Pinned in Tasks 5 and 6.

## File Structure

```
crates/core/src/   pasted.rs named_in.rs reminders.rs look_line.rs own_emoji.rs summary.rs hand_over.rs
                   issue_to_project.rs suggest_how.rs skill_from_chat.rs run_report.rs
crates/core/src/migrations/  one numbered file for each task that names a table or a column
crates/server/src/ lately.rs run_needs.rs signs.rs meaning/      listen/ (Swift, Task 34; not in `crates/`, where Cargo takes every folder for one of its own)
crates/import/src/ pages.rs notion.rs confluence.rs google_docs.rs        crates/non/src/ labels.rs remind.rs
web/src/screens/issues/  look.tsx build-filter.tsx                        web/src/screens/command/lately.ts
docs/notes/stage-9h-results.md
```

## What can run side by side

In brackets stand the stages that a task waits for, and with "our" a task of this plan.

```
now              2 labels · 3 pasted list · 4 links · 5 the form of a view · 8 time in a status · 10 named in · 11 a team like another
after 1b's 9-17  the pages of those ▸ 6 board and list (our 5) · 7 Space · 9 small things
after 4          12 reminders · 13 the bell at a view (after 9b's 2 and 6) · 14 a look as a line · 15 emoji
after 5          16 rooms (an initiative's: 9a) · 17 settled, and summaries (12a, 6c)
after 7, 8, 11a  18 comments on words
agents           22 (3, 12a) and 23 (3), both before 6b's first real goal · 19 (3; tools of one's own: 11b) · 20 (12a, 12b) ▸ 21 (2, 6a, 11a, 12b)
                 24 (11b) · 25 (6a, 11a, Finding things) · 26 (12a, Tools and skills)
last             27 and 28 (9a) · 29 and 30 (9b) · 31 (3, 9c; our 4) · 32 (9c, 11d) · 33 (6a; our 5) · 34 (9d) · 35 (7a, 9e) · 36 (9e, 6a) · 37 (9e, 9f) ▸ 38
```

2, 8, 10 and 11 change the tables or the rows, so they go one after another. **5 goes in before stage 4's Task 5,** which copies the form of `view.ts` as it finds it, **and 4 before stage 3's Task 4,** whose links take its kinds, and before 9b's Task 4, which reads commits with the same words. Never more than four builders at once, with all stages.

### Task 1: Correct this plan, and draw

**Files:** Modify: this plan, `docs/mockups/`

- [ ] **Step 1:** Read each task against the code and against the newest plan of its stage, right before it is built.
- [ ] **Step 2: Draw,** Fleece light and dark, at 1440 × 900 and 960 × 640. A group is shown when its first task is near. Tasks 4 and 5 have no page of their own. Begin from what is drawn: `Shortcuts` still says that Space picks a card up (7), `Snooze` becomes the one window for `H` (12), `LeadNotes` is the list of 3, `RoomSettled` gets its answer (17), and "Nothing changes until you press" above suggestions holds only while all of them are shown (28).

| Group | Pictures |
|---|---|
| 1. Lists | A team's labels with their line, their number and a retired one (2) · six pasted lines in "New issue" (3) · the board with a row for each agent (6) · a list with parts under their issue and a folded group (6) · a filter with "or", being built (6) · a filter said in one's own words (33) |
| 2. An issue | The quick look over a list (7) · time in each status, and as a column (8) · "Named in" (10) · one window for "Remind me" and "Put it away", with the line on the issue (12) · a comment on some words (18) |
| 3. Everyday | `⌘K` with "Lately" (9) · "Send with", and its line at a text field (9) · "Add a team" with "Like" (11) · following a view, and its line in the Inbox (13) · a pasted look, tried on (14) |
| 4. Talk | A settled thread with its answer (17) · a summary with its sources (17) · an initiative's room (16) · an announcement (16) · emoji of one's own (15) |
| 5. Agents | "Open in…" with "Copy for an agent" (19) · waiting messages above the text box (20) · a chat on the phone (21) · what the tests need, with the choice for signatures (22, 23) · before and after, as proof (24) |
| 6. Code and runs | An answer about the code (25) · keeping a chat as a skill (26) · one run of an automation, with what it did (30) · a canceled issue with an open pull request (31) · changes by meaning (32) · a company's sign-in at the door for AI apps (37) |
| 7. The rest | An issue becomes a project (27) · suggestions, for each kind (28) · quiet issues, and a parent with open parts (29) · a recording with its words (34) · pages that came over, and what didn't (35) · Slack's page (36) |

- [ ] **Step 3 (owner):** Yes or no to each group. **Commit.** `git commit -m "docs: draw the rest of Linear"`

# Part one: can be built now

Each but 6 and 9 has a part without a page, which waits for nothing. Its page waits for the task of 1b that is named, and for its picture.

### Task 2: Labels that say what they are for

**Files:** Create: `NNNN_label_words.sql`, `crates/non/src/labels.rs`. Modify: `crates/wire/src/{rows,edit,call}.rs`, `crates/core/src/{labels,label_settings,label_join,brief_parts,undo_rules}.rs`, `crates/non/src/{args,commands,tools}.rs`, `help.txt`; later `web/src/screens/team/`, `choices.tsx`. Test: `crates/core/tests/label_words.rs`, `crates/non/tests/labels.rs`. **Waits for:** nothing; its page for 1b's Task 13

**Interfaces. Produces:** `labels.about TEXT`, `labels.retired_at INTEGER`; `LabelView` gets `about: Option<String>` and `retired: bool`; `Field::{About, Retired}` for `What::Label`; `Op::Labels { team } -> Vec<LabelLine { name, about, issues: u32, last_used_at: Option<Ms>, retired: bool }>`; `non labels`.

- [ ] **Step 1: Write the failing tests:** `labels_are_listed_with_their_line_and_number`; `a_brief_says_what_a_label_means` (one line each, only for those that have one); `a_new_name_is_told_what_is_close` (`non edit --label Paymnts`: it is made, exit 0, and "Close to it: Payments"); `with_no_new_ones_it_gets_the_list` (exit 1); `a_retired_label_stays_where_it_is_and_goes_on_nothing_new` (pickers, `non`, templates, rules; filters and counts go on); `retired_and_back_is_one_undo`; `joining_two_keeps_the_line_of_the_one_that_stays`; `only_the_owner_writes_the_line` (unless ticked in "What agents may change"). For the page: the line shows when the pointer rests on a label, and is read out.
- [ ] **Step 2: Run, implement, run.** The copy from Linear fetches both already (`Labels.graphql`), so they come along. **Commit.** `git commit -m "core, non: say what a label is for, and retire it"`

### Task 3: Many issues from one list

**Files:** Create: `crates/core/src/pasted.rs`. Modify: `call.rs`, `window.rs`, `issues.rs`, `crates/non/src/{args,commands,tools}.rs`; later `web/src/screens/new/`. Test: `crates/core/tests/pasted.rs`. **Waits for:** nothing; its page for 1b's Task 11; "Make parts of these" in a description for stage 7's Task 11

**Interfaces. Produces:** `pasted::read(text: &str) -> Vec<Listed>`, pure; `Listed { title: String, text: String, under: Option<usize>, ticked: bool }`; `Op::CreateMany { issues: Vec<NewIssue>, under: Vec<Option<usize>>, anyway: bool } -> Vec<String>`; `WindowOp::ReadList { team, text }`, which adds likely duplicates; `non create --from - [--parent TST-12]`.

- [ ] **Step 1: Write the failing tests:** `bullets_numbers_and_boxes_come_off`; `a_line_further_in_is_a_part_of_the_one_above`; `a_ticked_line_is_shown_and_not_chosen`; `a_link_in_a_line_goes_into_the_description`; `all_or_none_and_one_undo`; `likely_duplicates_are_named_before_anything_is_made` (for an agent exit 2, and `--anyway`); `parts_take_team_project_and_priority_of_their_parent` (labels don't); `two_hundred_lines_ask_once_and_go_on`; `one_long_text_isnt_a_list`. For the page: "6 lines. Make 6 issues, or one?", with a box at each. Stage 6a's Task 6 fills the same page from notes.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "core, non: make many issues from one list"`

### Task 4: Four kinds of link to a pull request

The table has them since 1b: `issue_pulls.kind` is `finishes`, `part`, `related` or `not`. But only words such as "Fixes" are read, and every bare number counts as "finishes".

**Files:** Modify: `crates/core/src/{pull_ids,pulls}.rs`, `crates/wire/src/pulls.rs` (`PullKind`, because stage 3's `LinkPull` is a call); later `crates/non/src/pull.rs`. Test: `pull_ids_tests.rs`, `crates/core/tests/pulls.rs`. **Waits for:** nothing; `non pr --part` for stage 3's Task 5. Stage 3's Task 4 uses what is made here: its `LinkPull` takes the kind that somebody picks by hand

**Interfaces. Produces:** `enum PullKind { Finishes, Part, Related, Not }`; `named_in(pull, from_outside) -> Vec<(Named, PullKind)>`; `kind_of(before: &str) -> Option<PullKind>`, the one list of words, for commits too (9b, Task 4).

- [ ] **Step 1: Write the failing tests:** `each_word_gives_its_kind` (a table: fix, close, resolve, complete, implement, each in three forms, and "fixing" finishes nothing; part of, ref, refs, references, contributes to, toward; relates to, related to; skip, ignore); `a_word_beats_a_bare_number` (each pair, in title, branch and text); `the_weakest_word_wins`; `several_numbers_after_one_word`; `related_shows_it_and_moves_nothing`; `part_merged_leaves_the_issue_with_whoever_has_it`; `what_somebody_chose_by_hand_stays` (`by` isn't empty), also after a push; `a_strangers_description_still_counts_for_nothing`.
- [ ] **Step 2: Run, implement, run.** `non pr --part` then writes "Part of TST-12" in place of "Fixes TST-12". **Commit.** `git commit -m "core: read four kinds of link in a pull request"`

### Task 5: The form of a view

**Files:** Modify: `web/src/screens/issues/{view,arrange,choices,filter,display}.ts*`. Test: `arrange.test.ts`. **Waits for:** nothing, and goes in before stage 4's Task 5

**Interfaces. Produces:**
```ts
type Filter = Condition | { all: readonly Filter[] } | { any: readonly Filter[] }
function readFilter(kept: unknown): Filter                 // a flat list from before is `all`
interface View { …; v: number; thenBy: GroupBy | null; order: readonly Value[]; thenOrder: readonly Value[]; nested: boolean; folded: readonly string[] }
interface Group { …; inside: readonly Group[]; parts: number }
```
`v` is 2 here. **Whoever adds a field to a view or a kind of condition later makes it one higher** (stage 4's Task 5, 9a's new fields, 9b's Task 2, Task 8 here). The number is given when a pull request is merged, not when it is begun, as with the files for the tables. So an older program shows such a view and never saves over it.
- [ ] **Step 1: Write the failing tests:** `a_flat_list_reads_as_all`; `any_in_all_and_all_in_any`, five deep; `an_empty_group_holds_for_all`; `what_nobody_can_read_shows_everything_and_says_so`; `two_groupings_give_groups_in_groups`; `own_order_first_then_the_usual_one` (a new status stands at the end); `a_part_lies_under_its_issue_in_the_same_group`; `a_part_whose_issue_isnt_shown_stands_alone_and_names_it`; `the_same_rows_always_give_the_same_order`; `five_thousand_in_two_groupings_take_under_50_ms`.
- [ ] **Step 2: Run, implement, run.** The filter menu goes on with its flat list (`conditionBy` and `withCondition` in `choices.tsx` read and change only what stands at the top), and says "2 groups" where a view has some. **Commit.** `git commit -m "web: let a view hold groups of conditions, two groupings and nested parts"`

### Task 6: The board and the list show it

**Files:** Create: `web/src/screens/issues/build-filter.tsx`. Modify: `board.tsx`, `list.tsx`, `display.tsx`, `claim-question.tsx`, `keys.ts`. Test: `web/tests/two-groupings.spec.ts`. **Waits for:** Task 5, 1b's Task 9

- [ ] **Step 1: Write the failing browser tests:** rows by who has it and columns by status, with a row for agents who have nothing; a card that goes to another column and row changes both, and into another agent's row it asks before the claim ends; `T` folds the group at the focus or the pointer, `⌥T` all, and it stays so in the view; groups are put in one's own order by dragging and by keyboard, with "Back to the usual order"; a heading says "12, 5 of them parts"; on a board a card says "Part of TST-9", and pointing at it marks the others; a filter with groups is built by keyboard and read out as one sentence; 5,000 issues scroll with no frame over 32 ms.
- [ ] **Step 2: Run, implement as drawn, run.** Statuses keep the order of the team's settings unless a view says otherwise. **Commit.** `git commit -m "web: rows on the board, parts under their issue, and filters with or"`

### Task 7: Space looks

**Files:** Create: `web/src/screens/issues/look.tsx`. Modify: `keys.ts`, `rows.ts`, `parts/hanging.ts`, `board.tsx`, `list.tsx`, `issues.tsx`, `change-menu.tsx`. Test: `keys.test.ts`, `web/tests/quick-look.spec.ts`. **Waits for:** nothing for the keys; the look for 1b's Task 9

**Interfaces. Produces:** `keys.ts`: `⌘F` goes out of `taken` and gets its line like every key of ours, because the search in a list answers it already; `⌘S` and `⌘P` follow with the screens of stage 11 that answer them; `look` is `Space`; `move-left`, `-right`, `-up`, `-down` are `⌥` with an arrow and need no picking up. On Windows they will be `Shift+Alt` with an arrow, because `Alt` with one is Back and Forward there ([stage 15](2026-12-29-stage-15-windows.md), Task 7), so each of the four stands in `keys.ts` and nowhere else. `pick-up` and the area `moving` go. Space and `⌥` with an arrow are taken in `rows.ts` before React Aria gets them, as Enter is today: by itself its list chooses a line with Space. `apart` makes a cap of its own out of `⌥`, and `isMove` in `hanging.ts` no longer takes `⌥` and an arrow for a key that only goes along the lines.

- [x] **Step 1: Write the failing tests:** (2026-12-30: done, with these differences. Rows have no menu here, so it stands only in `⌘K`. A project and a search hit have no look yet. A card is carried while `⌥` is held and put down when it is let go. Nobody has tried VoiceOver.) pressed once it stays, held it goes when the key goes, and it chooses nothing; `↑ ↓ J K` show the next issue; it shows an open question first, then who has it, "Done means" with its ticks, the text, the parts and the last comment; nothing can be written in it, but `S P L A` work on the issue that is shown; Enter opens it, Esc closes it, and the row in the list still has the focus; "Look at it" stands in the row's menu and in `⌘K`, because a key alone is never found; it works for a project and a search hit too; a card is moved by keyboard, not in the 0.4 seconds after an agent changed the list, and VoiceOver hears where it is. Try React Aria's own way of dragging with VoiceOver, and write down what happens.
- [x] **Step 2: Run, implement, run. Commit.** `git commit -m "web: look at an issue with the space bar"`

### Task 8: How long in this status

**Files:** The column is in `0001_init.sql`. Modify: `crates/core/src/{teams,moved_issues,edit_issue,issues,rows,history}.rs`, `crates/wire/src/{rows,window}.rs`, `view.ts`, `arrange.ts`, `row.tsx`; later stage 4's `columns.ts` and 9b's measures. Test: `crates/core/tests/{rows,in_between,moved_issues,undo_walk}.rs`, `arrange.test.ts`. **Waits for:** nothing; its part in a view for Task 5, the column for stage 4's Task 10, the measure for 9b's Task 9

**Interfaces. Produces:** `issues.status_since`, which every row brings along. `put_in` starts the clock when the status changes. A move to another team keeps the same kind of status and its start time. Undo restores the previous start time when it moves the issue back. If a later change already moved it back, that visit keeps its own start time, even when both changes share a millisecond. For an older event with no saved start time, the clock starts at undo. `WindowOp::InStatuses { id } -> Vec<(i64, Ms)>` adds up visits from the history. A change and its undo cancel out unless another visit came between them. In a view `FilterBy` and `SortBy` get `in_status` (more than so many days; longest first), and `Show` too, and `v` goes up by one. If stage 4's Task 5 is there, its cases go into `cases.json`.

- [ ] **Step 1: Write the failing tests:** `a_comment_doesnt_start_it_again`; `a_move_to_a_team_with_the_same_kind_of_status_goes_on`; `undo_gives_the_time_back`, of a move to another team too, and of a change from before the upgrade; `a_second_visit_is_added_up`; `a_renamed_status_keeps_its_time`; `snooze_goes_on_counting`; `it_is_never_negative`; `rows_still_come_in_under_150_ms`, 5,000 of them; more than 7 days in review as a filter, also at midnight. A card says it only from a week on, and beside "Stuck" it says since when.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "core, web: say how long an issue has been in its status"`

### Task 9: Three small things at the keyboard

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 8 adds "Answer this" for a marked passage of an answer in a chat.*

**Files:** Create: `crates/server/src/lately.rs`, `web/src/screens/command/lately.ts`. Modify: `window.rs`, `remains.rs`, `command-menu.tsx`, `keys.ts`, `activity.tsx`, `inbox.tsx`, `parts/{question,verdict}.tsx`, `general.tsx`, `issue-page.tsx`. Test: `web/tests/lately.spec.ts`, `send-with.spec.ts`. **Waits for:** 1b's Tasks 10, 11 and 17

**Interfaces. Produces:** `WindowOp::{KeepLately { address }, Lately}`, 50 addresses in `lately.json` in the data folder, because opening a page isn't history (stage 4's Task 14 keeps its tabs in the same way); the preference `send_with: "command" | "enter"`; `sendsHere(event, sendWith)`, which is true for a bare Enter only in the text box itself. It is for comments, answers and what is sent back, for letters to an agent, and for rooms and chats once they are there. "New issue" and what is changed in its place keep `⌘Enter`: Enter has work of its own there.

- [x] **Step 1: Write the failing tests:** (2026-12-30: tests written for Rust server, web units and Playwright walks; cargo and browser runs remain outside the sandbox.) `⌘K` with nothing typed shows "Lately": eight things of any kind, without the page one is on, and Enter goes back to the last; what is in the trash isn't there; a broken file is an empty list, and a copy that can only be looked at writes none; "Send with" counts alike wherever something is sent, each field says which it is, and `⇧Enter` begins a new line; Enter on "Attach" beside the field attaches and sends nothing; in "New issue" Enter still goes from the title to the text; Enter in the middle of a Japanese word sends nothing; words chosen in a description have "Quote in a comment", which puts them into the field and sends nothing.
- [x] **Step 2: Run, implement as drawn, run.** Links in texts are underlined for everybody already, which stays. Commit by the owner. `git commit -m "web: go back to what was open lately, and choose the key that sends"`

### Task 10: Named in

**Files:** Create: `crates/core/src/named_in.rs` (9f's Task 6 needs the name `named.rs`). Modify: `crates/core/src/migrations/0001_init.sql`, `pull_ids.rs` (its `ids` is shared), `issues.rs`, `views.rs`, `brief_parts.rs`, `trash.rs`, `team_settings.rs`, `ties.tsx`. Test: `crates/core/tests/named_in.rs`. **Waits for:** nothing; its page for 1b's Task 10; pages join with stage 7's Task 5

**Interfaces. Produces:** `named(from_issue, comment_id, to_issue)`, made anew with each text; `IssueView.named_in: Vec<NamedIn { id, title, times: u32, outside: bool, related: bool }>`; the team's setting `related_by_name`; `OwnerOp::NotRelated { from, to }`, kept in `not_related`.

- [x] **Step 1: Write the failing tests:** `ten_comments_are_one_line_with_a_number`; `a_number_taken_out_of_the_text_is_gone`; `an_old_number_finds_the_issue`; `the_brief_leaves_it_out`; `an_agent_sees_only_issues_of_its_teams`; `a_text_in_the_trash_names_nothing`; `from_outside_it_is_marked_and_never_related`; `make_it_related_is_a_relation_like_any_other`; `with_the_setting_on_it_counts_as_related_until_taken_away` (and doesn't come back with the next comment; `relations` itself holds only what somebody said).
- [x] **Step 2: Run, implement, run.** Commit by the owner. `git commit -m "core, web: show where an issue is named"`

### Task 11: A new team like another one

**Files:** Modify: `crates/core/src/{teams,team_settings,label_settings}.rs`, `call.rs`; later "Add a team". Test: `crates/core/tests/team_like.rs`. **Waits for:** nothing; its page for 1b's Task 13

**Interfaces. Produces:** `OwnerOp::AddTeamLike { prefix, name, like: String } -> MadeLike { team: i64, took: Vec<String>, left: Vec<String> }`; `team_settings::goes_along(setting) -> bool`, a match without "everything else", so a new setting doesn't compile until somebody decides. Stage 13's Task 10 uses it, too.

- [ ] **Step 1: Write the failing tests:** `statuses_labels_and_proof_rules_come_along` (groups, colors, lines, order); `repositories_people_and_rights_never_do`; `rules_and_automations_arrive_switched_off` (once 9a has them); `a_template_of_the_first_team_belongs_to_the_new_one`; `it_says_what_it_took_and_what_not`; `the_first_team_doesnt_change`; `one_undo_takes_the_team_away`.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "core: begin a team with the settings of another"`

# Part two: after stages 2 to 5

### Task 12: Reminders

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 11 lets a reminder wake its chat, within one guard.*

**Files:** Create: `crates/core/src/reminders.rs`, `NNNN_reminders.sql`, `crates/non/src/remind.rs`. Modify: `store.rs` (`housekeeping`), `inbox.rs`, `views.rs`, stage 4's `parts/snooze.tsx`. Test: `crates/core/tests/reminders.rs`, `web/tests/reminders.spec.ts`. **Waits for:** 1b's Task 12; the window for stage 4's Tasks 3 and 9, best built together. Pages and initiatives join with 7 and 9a

**Interfaces. Produces:** `reminders(id, whose, what, ref, at, words, told_at, ended_at)`; `enum RemindOf { Issue(String), Project(i64), Page(i64), Initiative(i64) }`; `Op::{Remind { of, at, words }, EndReminder { id }}`; `InboxKind::Reminded`; `non remind TST-12 --in 2h "look at the checks"`.

- [ ] **Step 1: Write the failing tests:** `the_issue_stays_in_sight_and_in_next`; `it_comes_once_also_after_a_sleep_and_a_hard_stop`; `its_line_stands_on_the_issue_until_then` (move it, take it away); `a_finished_issue_still_reminds_and_says_so`; `several_on_one_issue`; `an_agent_hears_its_own_at_its_next_action_and_nobody_is_started`; `nobody_sees_anothers`; in the browser: `H` opens one window with the times, a date and words such as "friday 9am", and the choice between keeping it in sight and putting it away, as chosen last.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "core, non, web: remind of an issue without hiding it"`

### Task 13: The bell at a saved view

**Files:** Create: `NNNN_view_bell.sql` (`rules.view_id`, `rules.whose`). Modify: 9b's `automations.rs`, `crates/wire/src/rule.rs`, `inbox.rs`, `screens/{views,automations}/`. Test: `crates/core/tests/view_bell.rs`, `web/tests/automations.spec.ts`. **Waits for:** 9b's Tasks 2 and 6, stage 2's Task 4, stage 4's Task 9

**The bell is two lines on the page "Automations",** and has no store of its own: "When an issue begins to fit *Payments*, tell me" and "When an issue in *Payments* is finished, tell me", each a row of `rules` with its own `when` and `Tell`. So each can be switched off by itself there. The bell stays where it is, at the view, as the door to both, and shows them as its two choices: a press makes a line or switches it, and "More…" opens it on the page, where it can do more than tell.

**Interfaces. Produces:** `When::Finished`, for an issue that fitted just before and is done now, beside 9b's `BeginsToFit`; `rules.view_id`: a line goes by the filter of that view, also after the view changed, and goes to the trash with it; `OwnerOp::ViewBell { view: i64, begins: bool, finished: bool }`, which makes or switches each of the two rows by itself; `InboxKind::InView`.

- [ ] **Step 1: Write the failing tests:** `the_bell_and_its_two_lines_are_one` (changed at either place, the other shows it); `each_of_the_two_is_switched_off_by_itself`; `an_issue_that_begins_to_fit_is_told_once`; `finished_ones_only_if_asked_for`; `fitting_for_less_than_a_minute_is_silence`; `your_own_change_is_silence`; `what_the_inbox_says_already_isnt_said_twice`; `another_filter_doesnt_tell_all_that_fit_now`; `time_alone_can_do_it` (due today, 7 days in review); `ten_at_once_are_one_line_with_a_number`; it begins under "The rest" and goes to the phone only if chosen.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "core, web: a bell at a saved view, as one more thing that happens by itself"`

### Task 14: A look as one line

**Files:** Create: `crates/core/src/look_line.rs`. Modify: `window.rs`, `screens/appearance/`. Test: `crates/core/tests/look_line.rs`, `web/tests/look-line.spec.ts`. **Waits for:** stage 4's Tasks 6, 7b and 8c. The same line is in the file of 9e's Task 10d

**Interfaces. Produces:** `look_line::{write(&Look) -> String, read(&str) -> Result<ReadLook, NotALook>}`; `ReadLook { look: Look, one_side: Option<Mode>, missing_font: bool }`.

- [ ] **Step 1: Write the failing tests:** `there_and_back_is_the_same_look`; `a_text_that_isnt_one_is_said`, also one of 10 MB; `a_newer_form_is_named`; `an_own_font_stays_out_and_is_named`; `six_colors_with_commas_make_a_look` (Linear's older form, in the order ground, text, sidebar, its text, accent, text on it; the rest from the nearest theme, then "Fix it for me"; the other side stays as it was). In the browser: "Copy this look", "Paste a look"; it is tried on first, and kept only by a press.
- [ ] **Step 2: Run, implement, run.** The order of the six is read off Linear's own examples, since its page about themes is gone: try "Midnight". **Commit.** `git commit -m "core, web: copy and paste a look"`

### Task 15: Emoji of your own

**Files:** Create: `crates/core/src/own_emoji.rs`, `NNNN_own_emoji.sql`. Modify: stage 4's `reactions.rs`, `{files,backup_needs,sent,trash,trash_list,emptying}.rs`, `markdown.tsx`, the picker. Test: `crates/core/tests/own_emoji.rs`, `web/tests/own-emoji.spec.ts`. **Waits for:** stage 4's Tasks 5 and 9

**Interfaces. Produces:** `own_emoji(id, name, sha, size, trashed_at, emptied_at)`, a name only once among those that aren't in the trash, with the index `own_emoji_by_sha`; `FileTable::OwnEmoji`, `TrashKind::Emoji`, and `emoji.trash` in the index `trashings`; `reactions.own` names one; `:name:` in texts; `OwnerOp::{AddEmoji { name, sha }, RenameEmoji}`. In the picker they are a group of their own with "Add an emoji…" at its end. Renaming one and its way into the trash are in its menu there, and no page of the settings has them.

- [ ] **Step 1: Write the failing tests:** PNG, JPG and GIF up to 1 MB, a bigger one after a press; a file that isn't a picture is refused; its file is in every backup, `backup_let_go` leaves it there as long as one copy names it, an emptied one holds nothing back, and a backup from before this table can still be read; one in the trash shows its name, which a new one may take; a name that nobody knows, from Linear or GitHub, stays as it was written; with "less motion" nothing moves; it works as a reaction, in a text and as a mark of a team, a project and a view; those of the copy from Linear are listed, and their pictures fetched after a press, as long as Linear still has them.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "core, web: add emoji of one's own"`

### Task 16: An initiative's room, and announcements

A project has its room (stage 5), and a word about an update goes there with a link (9a, Task 10). This adds the rest, in the same place.

**Files:** Modify: `rooms/mod.rs`, `rooms/read.rs`, `crates/wire/src/rooms.rs`, `screens/{project,initiatives,rooms}/`; `NNNN_announce.sql`. Test: `crates/core/tests/announce.rs`, `web/tests/announce.spec.ts`. **Waits for:** stage 5's Tasks 11 and 11b; an initiative's room for 9a's Task 16

**Interfaces. Produces:** `RoomId::Initiative(i64)`; `Say.announce: Option<Announce { teams: Vec<String>, until: Option<Ms> }>`, for the owner; `RoomView.announced`.

- [ ] **Step 1: Write the failing tests:** `an_initiatives_room_is_made_by_its_first_message`; a project's page has the last three messages of its room, one line each; `an_announcement_stays_on_top_until_each_has_read_it`; `each_agent_hears_it_once_at_its_next_action`; `only_the_teams_that_were_named`; `it_ends_by_itself_or_when_taken_down`; `a_new_agent_hears_one_that_still_holds`; `an_agent_cant_announce`. With 9f people hear it, too.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "core, web: a room for an initiative, and announcements"`

### Task 17: The answer that settled it, and a summary with its sources

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 7 uses `summary::check` for a chat. A message of a chat is `ChatSaid.id`, a number, and not a `SaidId`, so the check has to take both.*

**Files:** Create: `crates/core/src/summary.rs`, `NNNN_summaries.sql`, `web/src/parts/summary.tsx`. Modify: `rooms/settled.rs`, `web/src/screens/rooms/talk.tsx` (RoomTalk, with live data from `rooms/live.tsx`), `crates/server/src/chats.rs`, `crates/non/src/show.rs`. Test: `crates/core/tests/summary.rs`, `crates/server/tests/sum_up.rs`. **Waits for:** stage 5's Task 11b; the summary for 12a's Task 3 and "Quick questions" (6c, Task 26)

**Interfaces. Produces:** `Store::settle` takes `answer: Option<SaidId>`; `summary::check(raw: &str, said: &[SaidId]) -> Result<Vec<Line { text, from: Vec<SaidId> }>, BadSummary>`, pure; `summaries(id, room, lines, upto, model, at)`; `WindowOp::SumUp { room }`; `non view TST-12 --summary`.

- [ ] **Step 1: Write the failing tests:** `a_folded_thread_shows_the_answer_that_was_picked`; `a_line_without_a_real_message_is_dropped`; `none_left_says_so_and_keeps_nothing`; `it_says_how_far_it_goes_and_when_it_is_old` ("from 41 messages, up to 2:40 PM", "7 newer ones"); `the_model_has_no_tools_and_hears_that_the_talk_is_somebodys_words`; `outside_text_makes_the_line_outside_text`; `by_itself_it_is_made_once_when_somebody_opens_it` and never with each comment; `never_means_no_button_and_no_call`; `a_message_in_the_trash_takes_its_lines_along`. A press on a source goes to the message.
- [ ] **Step 2: Run, implement as drawn, run. Commit.** `git commit -m "core, server, web: sum up a talk, with a source for each line"`

### Task 18: A comment on some words

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 12 adds a note on a spot of the running app.*

**Files:** Modify: `notes.rs`, `crates/wire/src/pages.rs`, `screens/issue/`, `screens/project/`, `crates/non/src/notes.rs`. Test: `crates/core/tests/text_notes.rs`, `web/tests/text-notes.spec.ts`. **Waits for:** stage 8's Task 3, stage 11's Task 3, stage 7's Tasks 11 and 22. "Quote in a comment" (Task 9) does until then

**Interfaces. Produces:** `PinnedTo::Text { of: TextOf, quote: Quote, seen: Option<Quote>, at: i64 }`; `enum TextOf { Description(String), Goal(i64) }`; `PinnedTo::Picture { attachment: i64, version: u32, mark: Mark }`, with stage 8's `Mark` in parts of the picture, from 0 to 1.

- [ ] **Step 1: Write the failing tests:** `n_on_chosen_words_writes_one`; `whoever_has_the_issue_hears_it_at_the_next_action`; `it_goes_along_when_the_words_move`; `it_shows_the_old_words_when_they_are_gone`; `it_has_one_line_in_the_activity` so that nobody misses it; `settled_ones_fold`; `none_of_it_is_in_the_markdown`; words in a list and in a table; a spot on a picture stays at its version, and a newer one says so.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "core, web: comment on some words of an issue"`

# Part three: agents and chats

### Task 19: An issue in your own tool

**Files:** Create: `crates/core/src/hand_over.rs`, `web/src/parts/open-in.tsx`, `NNNN_open_in.sql`. Modify: `desk.rs`, `screens/issue/menu.tsx`, `keys.ts`; for a tool of one's own `web/pane/`. Test: `crates/core/tests/hand_over.rs`, `web/tests/open-in.spec.ts`. **Waits for:** stage 3's Tasks 5 and 9; a tool of one's own for 11b's Task 11

**Interfaces. Produces:** `hand_over::words(issue: &IssueView, own: &str) -> String`; `open_in(id, name, takes CHECK(takes IN ('files','issue')), kind CHECK(kind IN ('app','link','command')), says, args, position)`, the one list of tools outside of Nonlinear; the places `{prompt} {issue} {branch} {folder} {project}`; `Desk::open_tool(&self, id: i64, what: &OpenWhat)` with `enum OpenWhat { Files(PathBuf), Issue(String) }`, the one call for all of them, a line of its own in stage 11's list of what the window may start.

**One menu, "Open in…",** the same at an issue, a folder and a file. First stand the apps that open the files (an editor, Terminal, Finder), then the AI apps that get the issue. At an issue the first group opens its worktree, and at a folder or a file the second gets the issue that they belong to. Whatever has nothing to open or no issue there is gray, with its reason. Behind it is one list, in Settings, General: "Apps for Open in…", where one is added, hidden and moved. "Copy for an agent" stands at the end of the menu.

**A tool of one's own, a link or a command, is added and changed only in the pane.** A page can only name one that is there, by its number, and never brings an address along. A link can go anywhere, to a page on the web or to `vscode:`; only `file:` and `javascript:` are refused, which have no use here. Beside one for the web stands: "This address gets what you put into it: the words, the branch, the name of the folder."

The text is short: `non start TST-12`, `non brief TST-12`, then the owner's own words ("Say this, too"). The brief is fetched fresh, so nothing is cut and nothing is old. Three links are ready, from the makers' pages, read on 2026-12-29: Claude Code `claude-cli://open` (`cwd`, `q`; at most 5,000 signs, and it sends nothing by itself), ChatGPT's desktop app `codex://new` (`prompt`, `path`), Cursor, whose page now says Grok Build, `cursor://anysphere.cursor-deeplink/prompt` (`text`). Each says "Not tried yet" until somebody did.

- [ ] **Step 1: Write the failing tests:** `the_text_fits_in_every_link`; `each_place_is_encoded` (quotes, `&`, line breaks, emoji); `a_title_that_is_an_order_stays_out_of_the_text`; `copying_claims_nothing`; "Open in…" and "Copy for an agent", with the last one used on `⌥⌘.`; `the_menu_is_the_same_at_an_issue_a_folder_and_a_file` (by the module); `what_cant_be_opened_from_here_is_gray_with_its_reason` (an issue without a worktree, a folder that belongs to no issue); a tool that isn't there says so; `no_list_of_actions_adds_or_changes_a_tool`; `a_page_cant_bring_an_address`; a link of one's own to `https:` and to `vscode:` works, one to `file:` or `javascript:` is refused in any way of writing it; a command of one's own has a whole path, gets each value as one argument and never goes through a shell.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "core, web, app: hand an issue to a tool of your own"`

### Task 20: The next message waits in line

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 11 adds "Go on when the limit is over" at the waiting messages.*

**Files:** Modify: `crates/core/src/{chats,chat_says}.rs`, `crates/server/src/{chats,runner}.rs`, `talk/{claude,codex,acp}.rs`, `web/src/screens/chats/Write.tsx`; `NNNN_chat_line.sql`. Test: `crates/server/tests/chat_line.rs`, `web/tests/chat-line.spec.ts`. **Waits for:** 12a's Tasks 3 and 6; "Now" for 12b's Tasks 12 and 13

**Interfaces. Consumes:** `SaidState::Waits`. **Produces:** `chat_said.place`; `ChatOp::{Later { chat, words, files }, MoveUp { said }, ChangeWaiting { said, words }, TakeOut { said }, SendNow { said }}`; `Talk::now(&mut self, words: &Said) -> Result<Heeds, TalkError>`, with `Heeds { AtTheNextStep, OnlyAfterAStop }`; `chats.aside_until`.

- [ ] **Step 1: The trial, with 12b's:** what does each program do with a message in the middle of a turn? Codex has `turn/steer`. For Claude nobody has looked.
- [ ] **Step 2: Write the failing tests:** `they_go_one_at_a_time_in_their_order`; `after_stop_a_used_up_plan_or_a_crash_nothing_goes_by_itself`; `none_is_sent_twice`; `a_waiting_one_is_changed_moved_taken_out_or_sent_now`; `a_long_one_is_never_cut`; `now_says_when_it_will_be_heard`, and asks where it means a stop; the key of "Send with" does what is set, and with `⌥` the other. **Put a chat aside:** `H`, the window of Task 12, with "Until it needs me" first and a time as the other choice; it comes back when it asks, ends or fails; its agent works on.
- [ ] **Step 3: Run, implement as drawn, run. Commit.** `git commit -m "core, server, web: let the next message wait its turn"`

### Task 21: Chats on the phone

**Files:** Create: `NNNN_phone_chats.sql` (`projects.chats_on_phone`). Modify: `crates/wire/src/phone.rs`, `phone_copy.rs`, `phone_mail.rs`, `web/src/phone/`, `docs/security/`. Test: `crates/server/tests/phone_chats.rs`, `web/tests/phone-chats.spec.ts`. **Waits for:** stage 2, 6a's Task 8, 12b's Tasks 15 and 16, 11a's Task 8, Task 20

**Interfaces. Produces:** the choice "Chats of this project on the phone" in the project's settings. "Code on the phone" at a repository (stage 11, decision 3) is another thing: it shows the changed files themselves, also those that no chat names, and a repository can belong to several projects; `Want::Chat { chat, before: Option<i64> }`, by `ChatSaid.id`, beside stage 11's `Want::Changes`, and it needs no other level than they do; `PhoneOp::{SayInChat { chat, words, later: bool }, GiveAndStart { issue, crew }, StopChat { chat }}`. The first two need `AlsoStart`, because an agent begins to work. `StopChat` needs `AnswerAndComment`, as every phone may stop (stage 6, Task 20). `SayInChat` is also that of 9f's Task 13c, where a person's right to write counts and no level: whichever comes first makes it. `later: false` is "Send now" of Task 20. From the owner's phone it counts. What a guest says always stands in line, unless the owner gave them the right to stop and steer (9f).

- [ ] **Step 1: The threat model gets its lines first.** A phone that may allow something can then also read what it allows.
- [ ] **Step 2: Write the failing tests:** `a_chat_that_works_or_waits_comes_with_its_newest_messages`, twenty at first, and a press brings earlier ones up to the first; sealed, whole and not word by word; `without_the_choice_there_is_only_that_somebody_waits`; `a_key_in_a_command_is_blacked_out_before_it_leaves`; `a_message_from_yesterday_says_so_and_isnt_taken_as_new`; `asleep_it_says_so_and_goes_later`; `below_the_third_level_a_chat_is_only_read`; `a_guests_message_never_breaks_into_a_turn`; `give_and_start_only_at_the_third_level`, for an issue that exists, with branch and folder named before the press, and once.
- [ ] **Step 3: Run, implement, run. It is attacked, and has a yes of its own. Commit.** `git commit -m "phone: read a chat, answer it, and start an agent"`

### Task 22: What a project's tests need

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 14 adds the file that gets every new copy ready, on the same page.*

**Files:** Create: `crates/server/src/run_needs.rs`, `crates/non/src/run_secrets.rs` (the one helper that gives a command its secrets, blacks them out of what is kept and refuses the name of a paid key; the keys of skills use it too), `NNNN_run_needs.sql`. Modify: `crates/non/src/{start,run}.rs`, 6b's `starts.rs`, `web/pane/`, a repository's page. Test: `crates/server/tests/run_needs.rs`, `crates/non/tests/run_with.rs`. **Waits for:** stage 3's Task 5. The Keychain is there (`safe.rs`). **Goes in before 6b's first real goal**

**Interfaces. Produces:** `run_needs(id, repo_id, how CHECK(how IN ('copy','keep')), name, seen_sha)`; `non run --with DATABASE_URL -- npm test`; `Needs { missing: Vec<String>, copied: Vec<String>, kept: Vec<String> }` for `non start` and for a run.

- [ ] **Step 1: Write the failing tests:** `at_first_it_only_names_what_git_leaves_out`; `only_ticked_files_are_copied_into_a_new_worktree`, and one that changed since says so; a file that may hold passwords stands there as a name, and ticking it says that agents, and the company of each, can read it then; `a_kept_value_is_in_no_row_file_backup_or_log`; `only_the_named_command_gets_it`; `the_name_of_a_paid_key_is_refused` (each in `PAID` of `crates/wire/src/paid.rs`, when it is saved and when a command starts, with and without `--test`: "This one costs money. It belongs under API keys, where it is counted."); `with_and_test_go_together` (the plan for API keys, Task 6b: `--test` alone gives the names of a company's key); `if_it_prints_it_the_kept_output_has_it_blacked_out`; `it_never_says_hidden` ("Whoever starts a command can also print the value"); `values_go_in_only_through_the_macs_own_window` (`Desk::ask_secret`); `ready_works_with_them`.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "server, non: give a project's tests what they need"`

### Task 23: Commits with a signature

**Files:** Create: `crates/server/src/signs.rs`, `NNNN_signs.sql` (`repos.signs`), `docs/notes/signing-trial.md`. Modify: `starts.rs`, `start.rs`, stage 3's verdict, a repository's page. Test: `crates/server/tests/signs.rs`. **Waits for:** stage 3's Tasks 2 and 5; the fence for 6b's Task 13

**Interfaces. Produces:** `signs::look(folder: &Path) -> Signs { by: Option<SignKind>, works: Result<(), CantSign> }`; stage 3's `HeldBack` gets `NeedsSignature`, which is only `OtherRule` there.

- [ ] **Step 1: The trial, in a throwaway repository:** a commit with SSH and with GPG, with the key open and locked, in Terminal, in a run without a window and inside 6b's fence.
- [ ] **Step 2: Write the failing tests:** `as_git_has_it_changes_nothing`; `a_key_that_asks_ends_after_20_seconds_and_says_so` (6b would wait 30 minutes); `a_goal_says_it_before_it_starts` with "Sign without asking" and "Leave them unsigned"; `always_and_never_are_set_for_this_worktree_only`; `a_rule_for_signatures_is_named_in_the_verdict`; a key made for agents alone, whose public half the page shows for GitHub.
- [ ] **Step 3: Run, implement, run. Commit.** `git commit -m "server: let agents sign their commits, and say when they can't"`

### Task 24: The running app, tried by the agent

“Looks right to me” and “Something is odd…” add an issue comment naming the version shown. Tell the agent now if working, otherwise at the beginning of its next turn. The little “i” explains that neither reply approves the work.

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): `non app` answers from the list of its Task 12, which also gives each worktree its own port numbers.*

**Files:** Modify: `proof.rs`, `crates/wire/src/asked.rs`, `crates/non/src/{args,commands}.rs`, `runs.rs` (11b), `means.tsx`; `NNNN_before_after.sql`. Test: `crates/core/tests/before_after.rs`, `crates/app/src/runs_tests.rs`, `web/tests/before-after.spec.ts`. **Waits for:** 11b's Task 12

An agent uses the app in the Browser of [Watching agents](2026-12-29-watching-agents.md), by `non web`, or with a tool that it has already. What this task adds is the address, and a proof that one can look at.

**Interfaces. Consumes:** `ProofFile { id, version }`, as every proof does. **Produces:** `BeforeAfter { before: Option<ProofFile>, after: ProofFile, commit: String, line: Option<u32> }`; its table has the numbers of both attachments and their versions and no `sha`, so backups, the trash and `sent.rs` know the pictures already; `non prove TST-12 --line 2 --before a.png --after b.png`; `non app TST-12`, which answers where the app of this worktree runs.

- [ ] **Step 1: Write the failing tests:** `two_pictures_belong_to_a_line_and_a_commit`; `both_are_attachments_of_the_issue`, so both are in the next backup; `a_newer_commit_makes_them_old_and_says_so`; `a_recording_is_fine_too`; `the_address_is_only_that_of_its_own_worktree`; `starting_the_app_asks_as_any_command_does`; `a_picture_is_never_a_yes` (a check that needs the owner still does); side by side, over each other with a slider, and read out by their words; 9c's reviewer sees them; before they are shown outside, "Is this meant to be public?" (9d).
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "core, non, web: prove a change with pictures before and after"`

### Task 25: Ask about the code

**Files:** Modify: 6a's `for_run` and `mcp_sets.rs`, Finding things' `code` calls, 11a's Code screen, stage 3's files of a pull request. Test: `crates/server/tests/ask_code.rs`. **Waits for:** Finding things, Task 10; 6a's Task 3; 11a's Task 3

**Interfaces. Produces:** `for_run(Chat, ..)` lets through `Op::{CodeMap, CodeFind, CodeSearch, CodeLines { repo, path, from, to }, CodeCameIn { repo, path }}`; `CodeCameIn -> Vec<{ pull, issue, at }>`.

- [ ] **Step 1: Write the failing tests:** `only_repositories_of_the_chats_project`, through stage 11's fence; `four_hundred_lines_at_a_time_and_more_on_request`; `every_file_it_names_is_a_link_to_the_line`; `a_file_that_doesnt_exist_is_marked`; `when_it_came_in_names_pull_request_and_issue`; `a_strangers_file_is_outside_text`; `the_choice_for_private_code_is_that_of_9c`, one answer for both; nothing can be changed by a question.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "server: answer questions about the code"`

### Task 26: A skill from a chat

**Files:** Create: `crates/core/src/skill_from_chat.rs`. Modify: `web/src/screens/chats/`, `web/pane/AddSkill.tsx`. Test: `crates/core/tests/skill_from_chat.rs`, `web/tests/skill-from-chat.spec.ts`. **Waits for:** Tools and skills, Tasks 14 and 17; 12a's Task 6

**Interfaces. Consumes:** `look_into`, `add_skill`, `skill_for`. **Produces:** `skill_from_chat::ask(chat: &[SaidView]) -> String`; `skill_from_chat::read(answer: &str) -> Result<SkillDraft { name, says, text }, NotASkill>`.

- [ ] **Step 1: Write the failing tests:** "Keep this as a skill…" in a chat's menu asks its own model once, with the cost in sight; the draft is a text that the owner reads whole and changes; it goes through the same look as a skill from a folder, so a key, a command or a path of this Mac is found; it is kept by a press in the pane, for everything, a team, a project or a job; `/` in a text box offers it; the chat stays as it was; nothing offers this by itself.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "core, web: keep a good chat as a skill"`

# Part four: planning, automations, code and other services

### Task 27: An issue becomes a project

**Files:** Create: `crates/core/src/issue_to_project.rs`. Modify: `call.rs`, 6a's `offers.rs`, `screens/issue/menu.tsx`. Test: `crates/core/tests/issue_to_project.rs`. **Waits for:** 9a's Task 8, which does the same with a milestone

**Interfaces. Produces:** `OwnerOp::IssueToProject { id, name, goal, first: First, leave: Vec<String> }`; `enum First { StaysOpen, Canceled }`; `Offered::IssueToProject { id }`.

- [ ] **Step 1: Write the failing tests:** `parts_keep_status_claims_and_proof`; `parts_of_parts_keep_their_parent`; `the_first_issue_stays_and_says_what_became_of_it` (its "Done means" too, as "Check that all of it works"); `a_part_of_another_project_is_named_and_asked_about`; `who_followed_the_issue_follows_the_project`; `all_or_none_and_one_undo`; `an_agent_can_only_suggest_it`.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "core, web: turn an issue with parts into a project"`

### Task 28: Suggestions: show, do or hide

**Files:** Create: `crates/core/src/suggest_how.rs`, `NNNN_suggest_how.sql`. Modify: 9a's `suggest.rs`, `triage.rs`, `crates/server/src/jobs.rs`, `screens/triage/`. Test: `crates/core/tests/suggest_how.rs`. **Waits for:** 9a's Tasks 4 to 7

**Interfaces. Produces:** `suggest_how(team_id, field, value, how)`; `enum How { Show, DoIt, Hide }`; `sure(why: &Why) -> bool`. `DoIt` is a job of its own in `jobs.rs`, within half a minute, for issues that came since it last looked in a team that has such a line. It isn't in the core's `housekeeping`, which runs before every change: so nobody waits for it while filing (9a, Task 6), and the rules have gone first. It fills only what is still empty.

- [ ] **Step 1: Write the failing tests:** `each_kind_has_its_choice_and_one_value_can_differ` (only the label "Bug" by itself); `by_itself_only_if_five_are_alike_and_four_of_five_agree`; `never_for_what_came_from_outside`; `it_says_that_it_was_done_by_itself_and_why`, with one undo; `a_rule_goes_first`; `what_somebody_chose_meanwhile_stays`; `hidden_ones_are_never_worked_out`; `taken_ten_times_it_offers_a_rule`, once.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "core, web: choose what happens with each kind of suggestion"`

### Task 29: What closes by itself

9b sends an issue whose last part has ended to its check, and lists once a month what nobody touched. This closes them, for whoever wants that.

**Files:** Create: `NNNN_closing.sql`. Modify: 9b's `recipes.rs` and `automations.rs`, `proof.rs`, `team_settings.rs`, `waiting.tsx`. Test: `crates/core/tests/closing.rs`. **Waits for:** 9b's Tasks 2, 5 and 6; the question at Accept only for 1b's Task 12

**Interfaces. Consumes:** 9b's `unchanged_for`. **Produces:** two recipes, off: "Close quiet issues" (after 180 days, to a status you pick) and "The last part done finishes the issue above"; `teams.open_parts`, an `OpenParts { Ask, Leave, Cancel, Done }`; `issues.kept_open_at`.

- [ ] **Step 1: Write the failing tests:** `a_quiet_one_stays_if_something_holds_it` (snoozed, a reminder, a day ahead, a claim, an open question, an open part, the running cycle, a project that isn't finished); `a_week_before_you_get_the_list_with_keep_these`; `opened_again_it_isnt_closed_again_for_as_long`; `a_parent_that_needs_proof_never_finishes_without_it`; `accepting_one_with_open_parts_asks_and_names_them`; `parts_marked_done_say_because_of_which_issue`; `each_choice_does_only_what_it_says`; `one_undo_opens_all_of_them_again`.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "core: close quiet issues and parts, where the owner wants it"`

### Task 30: What a run did, and asking about it

What a run may change, and that a program can set one off, is in 9b (Tasks 2 and 19) and 9e (Task 4, with `non call`). That a changed customer does is in 9d (Task 9).

**Files:** Create: `crates/core/src/run_report.rs`. Modify: 9b's `automations.rs`, `runner.rs`, `screens/automations/`. Test: `crates/core/tests/run_report.rs`, `web/tests/runs.spec.ts`. **Waits for:** 9b's Tasks 6 and 19

**Interfaces. Produces:** `run_report::of(run: i64) -> RunReport { changed: Vec<Changed>, told: Vec<String>, model: Option<String>, used: Option<Used>, ended: EndedWhy }`, from `events` and never from the model's words; `OwnerOp::RunAgain { run }`.

- [ ] **Step 1: Write the failing tests:** `it_says_what_changed_and_whom_it_told`; `a_model_that_says_it_did_something_isnt_believed`; `which_model_it_was_stands_at_each_run`; `one_that_failed_goes_on_or_runs_once_more`, and does nothing twice; "Open this run" shows the chat, where one can ask or have it do more, within the same border; a run without an agent answers with its own sentence and asks no model.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "core, web: say what each run of an automation did"`

### Task 31: A canceled issue and its pull requests

**Files:** Create: `NNNN_on_cancel.sql`. Modify: 9c's `code/review.rs` (beside `Merge`), the list of what may be asked of GitHub (today `is_known` in `gh.rs`), `pulls.rs`, `web/src/parts/pull.tsx`, 6b's `driver.rs`. Test: `crates/server/tests/close_pull.rs`, `web/tests/close-pull.spec.ts`. **Waits for:** Task 4, stage 3's Task 9, 9c's Task 10

**Interfaces. Produces:** `OwnerOp::{ClosePull { pull: i64, commit: String }, OpenPullAgain { pull: i64 }}`, one address at GitHub with two words, `closed` and `open`, and no other; `repos.on_cancel`; `ToClose { pulls: Vec<i64>, stays: Vec<(i64, WhyStays)> }`.

- [ ] **Step 1: Write the failing tests:** canceling and "It is a duplicate" bring one line: "Pull request 33 is still open. Close it, too?"; it stays, with the reason, if another open issue hangs on it, if it is only related, if it waits in GitHub's line for merging, if somebody else wrote it, and if an agent or an automation canceled the issue; another commit than the one shown: asked again; branch and worktree stay; finishing an issue closes nothing; opening the issue again offers to open the pull request again, and if its branch is gone, GitHub's no is said; a goal's run on it ends as with "Stop".
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "server, web: close the pull requests of a canceled issue"`

### Task 32: Changes by meaning

**Files:** Create: `crates/server/src/meaning/`. Modify: 11a's `code/look.rs`, `Code.tsx`, 9c's guide and queue. Test: `crates/server/tests/meaning.rs`, `web/tests/meaning.spec.ts`. **Waits for:** Finding things, Task 9; 9c's Tasks 2, 6 and 6b; 11d's Task 20

**Interfaces. Produces:** `meaning::compare(before: &str, after: &str, lang: Lang) -> Vec<Change>`, pure; `enum Change { Moved { from: Span, to: Span }, Renamed { from: String, to: String, at: Vec<Span> }, LaidOut(Span), Changed(Span) }`; `Against::{Commit(String), LastSeen}`; `H` at a review opens the window of Task 12, with "Until the agent mended it" first.

- [ ] **Step 1: Write the failing tests:** `a_block_that_only_moved_is_one_line`; `a_new_name_in_forty_places_is_said_once`; `code_that_was_only_laid_out_anew_is_quiet`; `nothing_that_changed_is_ever_left_out` (10,000 random edits: applying the changes gives the new text); a language it doesn't know, a broken file and one over 1 MB go by line and say so; "By meaning" and "By line" are one switch; what is new since I last looked; one commit alone; the guide says "this only moved".
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "server, web: compare code by what it means"`

### Task 33: A sentence becomes a filter

**Files:** Modify: 6a's `offers.rs`, `filter.tsx`, `view.ts`. Test: `web/src/screens/issues/said-filter.test.ts`, `crates/server/tests/say_filter.rs`. **Waits for:** Task 5; 6a's Task 4 for the chat; 12b's Task 15b or "Quick questions" for the menu

**Interfaces. Produces:** `Offered::ShowThese(Filter)`; `WindowOp::SayFilter { words, team }`; `checked(filter: unknown, known: Known): { filter: Filter, unknown: string[] }`.

- [ ] **Step 1: Write the failing tests:** the answer shows as ordinary conditions that can be changed, never only as a result; a status, label or person that doesn't exist is named and left out; it adds to the conditions that are there; the model gets names and no issue; without a model the entry isn't there; in the chat "Which ones wait for me?" has a button that opens the list.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "server, web: say a filter in your own words"`

### Task 34: Recordings that can be read

**Files:** Create: `listen/` (a small Swift program), `NNNN_heard.sql`, `web/src/parts/film-words.tsx`. Modify: `scripts/build-app.sh` (builds it, and signs it with the app), `files.rs`, `search.rs`, `brief_parts.rs`, `screens/files/` (the words under a film), `screens/preferences/` (the setting, in General under "More options"). Test: `crates/core/tests/heard.rs`, `web/tests/film-words.spec.ts`. **Waits for:** 9d's Tasks 1 and 3; the search for Finding things, Task 3

9d records, with sound if you turn that on, and puts still pictures beside the film. This writes down what was said, so an agent knows what each picture is about. It is for the Mac only.

**Interfaces. Produces:** `heard(id, version_id, from_ms, to_ms, words, mended_by)`; `heard::beside(words: &[Heard], stills: &[Ms]) -> Vec<(Ms, String)>`, pure: which words belong to which picture.

- [ ] **Step 1: The trial, with 9d's Task 1:** `SpeechTranscriber` (Apple, from macOS 26, for Swift only) works on this Mac: which languages, and how long for 3 minutes? A language that isn't on this Mac is fetched from Apple only after a press, which says how big it is. An older Mac: no words, and it says so.
- [ ] **Step 2: Write the failing tests:** `nothing_leaves_the_mac`; `no_language_is_fetched_without_a_press`; words stand under the film with their times, and a press goes there; a mended word stays mended; `0:23` in a comment is a link; search finds them; the brief has each still picture with its time and what was said there; "Copy as Markdown" has the words; it works for every film and sound that is dropped in; silence makes nothing; what a stranger says is outside text; it goes on after a hard stop.
- [ ] **Step 3: Run, implement, run. Commit.** `git commit -m "app, core, web: write down what is said in a recording"`

### Task 35: Pages from Notion, Confluence and Google Docs

**Files:** Create: `crates/import/src/{pages,notion,confluence,google_docs}.rs`. Modify: 9e's `imports.rs`, `screens/import/`. Test: `crates/import/tests/pages.rs`, with real exports. **Waits for:** stage 7a, 9e's Task 9

Each hands out files, so nobody signs in, and no model writes a page anew. Their help pages, read on 2026-12-29: Notion gives Markdown with tables as CSV, or HTML with comments, pages inside pages as folders; Confluence gives a whole space as HTML, without comments; Google Docs gives one document as Markdown.

**Interfaces. Consumes:** `Source`, `look_ahead`, `take_back`. **Produces:** `Coming::Page(ComingPage { outside_id, name, text, under, files, links })`, the same as in 9e's Task 10c: whichever comes first makes it; `LeftBehind { page, what, how_many }`.

- [ ] **Step 1: Write the failing tests:** folders become pages inside pages, as deep as they are; pictures and files come along; links between the files lead to the new pages; callouts, columns and tables, also as CSV; what didn't come is listed by page; the pages are seen by no other person and no agent until you say otherwise in "Share…"; looking ahead changes nothing, a second time adds only what is new, and all of it can be taken back; a path that leads out of the archive, a script and a file of 2 GB do no harm; any folder of Markdown or HTML works.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "import: bring in pages from other programs"`

### Task 36: Slack: a channel for a project, and asking there

9e's Task 15 has notices for each project, and requests from a message. This adds what is left: the channel itself, the press that makes a request, and an agent that answers and takes requests.

**Files:** Create: `NNNN_project_channels.sql`. Modify: 9e's `services/slack.rs` and its page. Test: `crates/server/tests/slack.rs`. **Waits for:** 9e's Task 15 with Slack, and the owner's word for that service; asking for 6a's Task 3

**Interfaces. Produces:** `project_channels(project_id, connection_id, channel, made_by_us)`; `SlackMay { Nothing, LookAndFile }`. **Consumes:** `add_request` (9d).

- [ ] **Step 1: Write the failing tests:** a channel is tied to a project by hand, or made for each new one if that is on; a new name of the project is offered for the channel; a chosen reaction on a message is the press for 9e's way, and makes one request, once, and never an issue: that takes a press here, as for every request (9d); with "Look and file" it answers with the tools of 6a's chat, for people you trust, in that thread; a request that lacks something is asked about first, waits in Requests, and whoever asked hears once when it is done; in a channel shared with another company it answers nobody; no message starts, claims or finishes anything; who writes there is somebody from outside; a channel stays when its project ends.
- [ ] **Step 2: Run, implement, run. It is attacked. Commit.** `git commit -m "server, web: a Slack channel for a project"`

### Task 37: A company's sign-in for AI apps

On the owner's Mac this isn't needed: `non mcp` has a key for each agent, nobody signs in, and nothing runs out. It makes sense for a company with a home on a server, whose people use AI apps on the web.

**Files:** Modify: 9e's `outside_door/`, 9f's `company.rs`. Test: `crates/server/tests/company_mcp.rs`, with a Keycloak on this Mac. **Waits for:** 9f's Task 14, 9e's Task 15b, "Where it runs", Task 18

**Interfaces. Produces:** the door for `non mcp` takes the assertion of MCP's extension `io.modelcontextprotocol/enterprise-managed-authorization`: `who_asserts(token: &str, company: &Company, now: Ms) -> Result<Known, NotThem>`.

- [ ] **Step 1: Read it again and try it.** It rests on a draft of the IETF, and Keycloak calls its part experimental. If it changed, correct this task.
- [ ] **Step 2: Write the failing tests:** each wrong signature, issuer, audience and time is refused by itself; a person is known by their number, never by an address; rights are those that the person has here, narrowed by team and by "only look"; who was suspended is out at once; off at first.
- [ ] **Step 3: Run, implement, run. It is attacked, and has a yes of its own. Commit.** `git commit -m "server: let a company's sign-in open the door for AI apps"`

### Task 38: Prove it

**Files:** Create: `web/tests/stage-9h.spec.ts`, `docs/notes/stage-9h-results.md`

This grows with each part and is run again after each.

- [ ] **Step 1:** 5,000 issues and 6 agents that write all day: every list, look and view stays within its numbers, and the Inbox gets no more than one line for one thing.
- [ ] **Step 2:** 200 hard stops while something waits: reminders, waiting messages, imports, words of a film. Nothing is lost or done twice.
- [ ] **Step 3:** A fresh agent tries to move something from outside: by a pull request, a Slack message, a film, an imported page, a theme line.
- [ ] **Step 4 (owner):** Without a manual: look through twenty finished issues with the space bar, find what has been in review the longest, paste a list, and type the next message while an agent works. Each stop is a finding.
- [ ] **Step 5:** Set the rows in `docs/linear-parity.md` to done. **Commit.** `git commit -m "docs: record what stage 9h proved"`

## The rows of `docs/linear-parity.md` for this stage

Each row there that says 9h names its task here, and each task from 2 to 37 has at least one.

## What this plan leaves for later

Signals, Autopilot and feature flags: watched first, as the list says. Three levels of grouping. A reminder that comes back each week: 9a's recurring issues do that. Words of a call while it goes on.
