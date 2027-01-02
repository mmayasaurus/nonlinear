# Stage 9i: what other apps do well. Short design and implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** What tools for coding agents and apps for documents do well, and no other plan has, is here too. First what protects work, then what the owner meets every day, then the rest.

**Architecture:** Small additions to things that exist or are planned, so no task makes a second truth. One thing is new and large: a way back for files that an agent changed, kept as plain files in Nonlinear's own data folder. Ten tasks need nothing but what is on `main` today. The others wait for the stage that they add to, and say which.

**Tech Stack:** that of the stage each task adds to. New: nothing. The way back keeps files under their hash, as attached files are kept today (`crates/core/src/files.rs`), and asks git only which paths are ignored.

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, sections 1.3, 2.1 and 2.13. The source is a comparison with 40 apps, 29 December 2026: 608 features and 702 complaints, read against the plans of that night. Each claim in it was read again against `main` before it got a task here. The comparison is data and no order: Task 1 reads an app's own page again before something is built after it.

**In plain words, for the owner:** when an agent has made a mess of your files, one press puts them back as they were before its last step, and a second press undoes that. That holds for every chat that Nonlinear runs. For an agent that you open in its own program it is a help and no promise. Before a command removes your home folder or a whole disk, Nonlinear asks, whatever you allowed. A key never gets pushed to GitHub by mistake. You see how full a chat is before it starts to forget. You mark a sentence in a long answer and reply to just that. An agent can ask you a few questions before it begins. Later an agent can come back to its work at a time it named, find out how a project is set up, and tell you which of your pages no longer fit the code.

## The short design

### How it works, and what was chosen

1. **Files can go back, and nothing is lost by it.** The next part says how.
2. **A protection is a setting.** It has a safe first choice, one sentence on what can go wrong, and "Off". Nothing here limits what the owner may do.
3. **A check that reads a command's words says that it can be got around.** The last stop and the look for keys both know the usual forms. A script, or a program that an agent writes, passes them. Each says so where it is turned on.
4. **Everything that wakes a chat is one clock with one guard.** An appointment, going on after a limit, "tell me when it is done" and keeping at a pull request share it. It rests when the plan's share is used, never turns to a paid key, and stops two chats that wake each other.
5. **What runs by the clock and uses a plan is off at first, and says so.**
6. **A limit that holds agents back says that it does.** "No new work while 6 things wait for you" stands at the top of "Waiting on you" and in what `non next` answers, with the work that is still open to them.
7. **A model's findings stand beside the text and change nothing.** Pages that no longer fit, a setup that an agent found, the next steps it would take: each is a suggestion with a press.
8. **What came from outside starts nothing,** also a page, a strange pull request or an issue form that names a command.

### The way back for files

Decided on 2026-12-29, after a reader lost work in five ways with the first form of this part, which kept states in the repository's own git. Tried again that day without git, in a throwaway folder, with the reader's cases: a file that grew over the limit, one written after "now" with an old time, a folder that became a file, a change of capitals only, a `.env` closed to others. Nothing was lost. Not tried: a full disk, a disk that can't clone, two chats in the same second, the hook of an agent that the owner opens. In the case of the capitals the trial's code named the file as left alone, which Task 3's test has to get right.

1. **It never writes over or takes away anything that it hasn't saved a moment before, byte for byte.** Every other point serves this one.
2. **Where.** In Nonlinear's own data folder, `states/`. Not in the clone, a worktree or a submodule, so it outlives all of them, and no `gc`, no `fetch --prune` and no removed `.git` folder reaches it. The folder is for the owner alone, as `files/` is. No call of an agent reads from it or lists it.
3. **What a state is.** A list of our own. For each path: a file with its rights, its size and its hash, a link with where it points, an empty folder, or "left out" with the reason. The bytes of a file are kept once under their hash, by the code that keeps attached files today (`crates/core/src/files.rs`): written beside the others, checked, then named.
4. **Why git isn't the store.** The reader's losses came from what git makes of bytes: filters, line ends, its index and the marks in it, its clean-up, names that a fetch takes away. Plain files under their hash have none of that, and the code for them is there and proven with hard stops. The price is room: git packs what is alike, this keeps each version of a file whole. On the Mac's own disk a copy is a clone that takes no room until one side changes (tried: 40 MB in 0.02 seconds). git is asked one thing only: which paths are ignored. It is asked by the rules alone (`By::Rules` in `git.rs`), because with its index one submodule makes it refuse the whole question. Without an answer nothing counts as ignored, everything is kept, and the state says so. No filter, no hook and no program of a repository is ever started, and the owner's index isn't read or copied.
5. **A file is copied first, and then the copy is read.** So what is kept is one moment of the file, under the hash of exactly those bytes. Where the disk can't clone, the file is read once more after the copy, and copied again if it differs. After three copies of which none held still, the file is named as left out, "was being written", and the rest is kept. Going back leaves it alone, as one of the files in the way. Bytes decide, never a time. **When:** When a chat gets its folder (the first one, in the background), then before each turn and after it. A file whose size, times, number on the disk and rights are all as in the state before isn't read again. They are read before the copy is made, and that reading goes into the list: read after it, a change in between would never be seen again. That shortcut is for keeping only, and "Read every file each time" turns it off. Point 7 never trusts it.
6. **What is left out is named in the state as left out:** git's own `.git` folder, an ignored folder with more than 1,000 files, what tools can make again by stage 3's list, one file over 50 MB, a file that can't be read. A state never names such a path with older bytes, and going back never touches it. A repository inside is a folder like any other, without its `.git`. Not kept, and said on the page: the Mac's own marks at a file, such as Finder's colors. **Secret files** (`.env`, and the list `holds_passwords` of stage 11) are kept like the others. The rights of each file stand in the list, because two files with the same bytes share one copy, and every copy is for the owner alone. A file comes back with the rights it had. The question before going back names each of them.
7. **Going back, in this order.** (a) "Now" is kept, and every file that would be written over or taken away is read for it. (b) If one of them can't be kept, because the disk is full, it is over the limit or it can't be read, nothing is changed. The page names the files that stand in the way and offers: "Go back for all others, and leave these as they are." (c) The owner reads the list and presses. (d) Each file is moved aside, into `states/`, and its bytes are compared with "now". If they differ, it is put back and named. **Nothing is ever placed over something that is there:** the earlier bytes, and a file that is put back, get their name only if the place is empty (`renamex_np` with `RENAME_EXCL`). If a program wrote the file anew meanwhile, both stay, the new one in its place, and the page names both. **What was moved aside is never removed.** It stays in `states/` and goes only when its state goes. A program that still has it open writes on into it there, so its words are in one of the two places, and the page says in which. On another disk than the data folder's it stays beside its place, named on the page and in no state, and goes only when its state goes, as everywhere. Where a disk can't rename only into an empty place (`ENOTSUP`, as on exFAT), no other way of renaming is used: going back isn't offered there, and the page says why. "Save a copy of how it was…" still works. (e) First what goes, then what comes, and two names that lead to one file count as one. Where a file became a folder, or a folder a file, the place is left alone and named unless all of it is in "now". Going back waits as long as it takes. It is taken back by the same step, toward "now". **It moves no commit and no branch, and touches neither git's index nor GitHub.** If the agent committed since, the commits stay, and the page says: "Its 2 commits are still there. The files are as before them, so git shows the difference as changes that aren't committed."
8. **Who changed what.** A file that changed only during turns of this chat, while no other chat or run worked in the folder, is ticked. The list says above them: "Changed while the agent worked. If you changed one of these by hand at that time, Nonlinear can't tell. It is kept either way." One that also changed between turns, or while another chat or a run worked there, stands apart and isn't ticked, with both texts to look at. If another chat works in the folder right now, the list says so before the press.
9. **With the talk.** "Only the files", "Only the talk" or "Both". The talk goes back as a new chat that begins with the words up to there. The old chat stays whole and says where somebody went back. Where a program can branch its own conversation, that is used (a trial for each); else the words are handed over as text.
10. **Agents that the owner opens in their own program** are no chat of ours. Where their hook tells Nonlinear that a message came, a state is asked for then. The hook ends at once, as every hook does, so the agent doesn't wait. A state that isn't whole before the first change is given up and gets no name. For these agents the way back is a help and no promise, and the page says so. Without a hook there is none.
11. **How long, and how much.** "Never thrown out" at first, with the room in sight beside the worktrees. The lists are in every backup, the bytes only if the owner says so. Tried at a load of 20 to 30, with 20,000 files: 15 seconds for the first state, 0.2 for a turn in which nothing changed or 50 files did, 7 to read every file again. So the first is made before the first message. A turn waits for its state for 20 seconds at most, then starts, and the chat says "No way back for this turn: keeping the files took too long."

### What can be set

The first choice is in bold. A number can be any other number, or "Never" or "No end".

| Setting | Choices | What can go wrong | Where, and which task |
|---|---|---|---|
| Keep the files as they were before each turn | **Yes, also secret and ignored files, with the rights they had** / Yes, but no files that may hold passwords / Yes, but no ignored files / No | "A copy of your `.env` is then kept in Nonlinear's data folder, so that a lost one comes back. An agent in a fence can't read that folder. One without a fence runs as you, and can read it as it can read the file." | A repository's page, "Secret files" (stage 11), in sight. 2 |
| The numbers of a state | **An ignored folder over 1,000 files and a file over 50 MB are left out; a folder over 20,000 files or 2 GB asks first; a turn waits 20 seconds; 3 copies of a file that is being written; a file is looked at by its marks** / numbers of one's own / No end · "As long as it takes" · "Read every file each time" | "A big folder makes each turn begin later." | The same page, folded. 2 |
| Keep states for, and in backups | **Never thrown out; their lists in backups, their bytes not** / 30 days / a number · The bytes too | "They take room: 1.2 GB here." | The same page, folded. 3 |
| Agents that you open in their own program | **A state when their hook says that a message came** / None | "The agent doesn't wait, so a state can come too late. Then that step has none." | AI accounts, Hooks. 2 |
| The last stop before a big deletion | **On, and also above 100 files outside its own copy** / a number / No end / Off | "It reads a command's words. A script gets around it." | "What protects you", in sight; its question at "May I?". 5 |
| A yes also counts for | **This command** / Every command that begins like it | "`npm test` and `npm test -- --anything` are then one yes." | At the question. 5 |
| Keys in what is pushed | **Stop and show me** / Only tell me / Off | "A pushed key can't be taken back. It knows the forms on its list, no more." | A repository's page, in sight. 6 |
| Before a quiet, long chat is woken | **Tell me what it costs** / Don't | "It reads all of it again." | At the line itself, and Settings > Chats and memory. 7 |
| Ask me first | **Only when I press** / Each issue without "Done means" / Never · it stops after **8** questions / a number / No end | "Each round uses a little of your plan." | Team, Reviews. 9 |
| No new work while this many things wait for you | **No limit** / 6 / a number | "Agents stop taking new issues until you have looked." | "What protects you". 10 |
| An agent may make itself an appointment | **No** / Ask me each time / Yes, within these numbers | "It uses your plan while nobody looks. An agent that read a stranger's text could set a time because of it. The numbers hold, and you see each one." | Crew, in sight. 11 |
| The numbers of the clock | **6 wakes an hour for one chat; two chats rest after they woke each other 3 times; "every hour" ends after a day; 3 tries at a pull request** / numbers of one's own / No end | | Crew, folded. 11 |
| Appointments of a chat on a paid key | **No** / Yes, up to the key's limit | "This is real money while nobody looks." | At the key, in sight. 11 |
| Go on when the limit is over | **Off** / For this chat / For all | "The same." | At the chat, and Crew. 11 |
| Keep at a pull request until it is green | **Off** / On, for this one | "Each try uses your plan." | At the pull request. 11 |
| Keep this Mac awake, plugged in | **While a goal runs** / While any agent works / Never | "A closed lid still sleeps." | Settings > General > When Nonlinear opens, folded. 11 |
| New agents wait while memory is short | **No** / Yes | "Work starts later." | Crew, folded. 13 |
| What gets a new copy ready | **Ask me for each new line** / Run what the file says | "A line in that file runs on your Mac." | A repository's page, in sight. 14 |
| Agents write on GitHub as | **You** / A second account of yours / An app of yours | "You open it, and you answer for it." | A repository's page, folded. 18 |
| Keep what was asked and not found | **Yes** / No | "The list holds what your agents asked." | Settings > Search, folded. 21 |
| What agents may do with a page, in "Share…" (stage 7) | Can read / Can suggest / Can write (default for the page) / Can't see it | "A suggestion waits until you look." | The window "Share…", under "Your agents", in sight. Task 22b |
| A list job | **10 at once, after a try on 3** / a number / No end | "Many starts use a plan quickly." | At the job. 24 |
| "What would you do next?" by the clock | **Never** / Each morning / a number | "It uses your plan while nobody looks." | The orchestrator's page, folded. 25 |
| I'm away | **Off** / Until a time / Until I'm back. Two choices in it, both off at first: *Tell other people* (there once you share with somebody, 9f) and *Let agents go on with small questions* after **30 minutes** / a number | "Your agents go on with their own choice. You read it afterwards." | One and the same from the menu bar icon, from Crew and from your profile. 26 |
| The phone's page in a browser of another computer | **Not offered** / Paired for a day / Until I end it | "Whoever uses that computer after you reads what your phone can." | Phones and other devices, in sight. 27 |
| A line at the old place of what moved | **Stays 90 days** / a number of one's own / Until I press it | | Settings > General > Setup, folded. 28 |
| Parts with agents | **Shown** / Only issues, no AI | | Settings > General > Setup, folded. 28 |

### What it won't do

- It runs no `reset`, `clean`, `gc` or `prune`, and no push by force. It moves no branch and writes nothing on GitHub that the owner didn't press.
- It never calls the last stop or the look for keys a fence. Where a program can't be held, the choice says so.
- It installs no AI program and puts none back to an older version. It shows the maker's own command.
- It copies no text, picture or name from another app, calls no service of the makers, and keeps no record of typing or of the screen.

## What only the owner can decide

Each is decided as recommended. A word changes it.

| | Decided |
|---|---|
| 1. The settings list | **One list in Settings** (2027-01-01, stage 13, Task 1b). Your name stays on General. Mac notices move to Notifications and Hooks to AI accounts > Activity from each program. Task 28 leaves a line at each old place. |
| 2. Are secret files such as `.env` kept in a state? | Yes, as you said on 2026-12-29: in the data folder, with the rights the file had, and named before going back |
| 3. How long are states kept? | Never thrown out, with the room in sight |
| 4. Does work stop while much waits for you? | Not at first. The setup offers 6 |
| 5. May agents wake themselves, and go on after a limit? | Off at first, each with its sentence |
| 6. May your agents decide while you are away? | Off. Never for a yes, for money, for a merge or for anything that removes |
| 7. Do agents get a name of their own on GitHub? | Not at first. It is an account or app that you open. GitHub's terms are read first (Task 18) |
| 8. Is the last stop on, and does the look for keys stop a push? | Yes to both. Each can be turned off |
| 9. The drawings of Task 1 | Said yes to in advance. No task waits for a yes |
| 10. May the phone's page open in a browser of another computer? | Not at first. "Where it runs" (Task 16) says no to a page for browsers with the owner's rights. This one is paired like a phone and has a phone's rights, for a day. It is the only way in from a borrowed computer, so it is there to turn on |
| 11. May an agent's chat work in a project's main folder? | Yes, if you pick that folder for it. A worktree stays the first choice, and the pick says: "Your own changes and the agent's then lie in one folder." |

## Global Constraints

Those of 1b and of the stage that a task adds to, and:

- **No limit of our own stops the owner** (design 2.1, rule 12). A number here is only filled in, and each has a setting with a number of one's own and "No end" or "Never".
- **An agent is never quietly slower or poorer.** Whatever holds, waits or leaves something out says so in the chat or on the issue, and to the agent.
- **The code's names win** over names here. Where a table or a word is there already, use it.
- **Nothing here costs money.** What asks a model goes by "Quick questions" in "Who does what", or by a model on this Mac. Nothing turns to a paid key by itself.
- **No agent's and no company's name is in the code.** What a program can do comes from the table of [More AI programs](2026-12-27-more-ai-programs.md).
- **A little "i" stands only where nothing is written beside a choice.** Easy settings are in sight, the rest behind "More options" of the same page.
- **Each new number, setting and row** is in backups, in the trash and in undo in the same pull request. The lists of states are in every backup, their bytes only if the owner says so, and a list whose bytes are gone says so.
- **Tables change only by new numbered files,** as rule 3 of the [plans' README](README.md) says.
- **A yes is for what stood in the question.** An approved command runs with exactly that. If the files that it runs changed since, it asks again, as stage 11's Task 12 does for Run.

## Review Focus

1. **Going back while somebody writes:** an agent, the owner, a build. Bytes are compared before each write, and no time decides. Pinned in Task 3.
2. **A state that takes nothing from the folder and trusts nothing of git's:** a filter, a mark in its index, its clean-up, a full disk, a file that grows while it is copied. Pinned in Tasks 2 and 3.
3. **Two chats that wake each other,** an empty plan at 3 AM, a paid key beside it. Pinned in Task 11.
4. **Words that only look like a command or a key:** a checksum, a test's sample key, `rm` inside a string. Pinned in Tasks 5 and 6.
5. **A file from a repository that runs on this Mac:** the ready file, a template, a page's fields. Pinned in Tasks 14 and 22.

## File Structure

```
crates/server/src/   states/{mod,keep,back,room}.rs big_removal.rs would_hit.rs appointments.rs health.rs fit.rs ready_file.rs list_job.rs
crates/core/src/     look_through/ keys_in.rs file_states.rs fill.rs quoted.rs ask_first.rs waits_for_me.rs wake_guard.rs
                     program_seen.rs code_moved.rs misses.rs page_templates.rs decided.rs owner_away.rs
crates/core/src/migrations/  one numbered file for each task that names a table or a column
crates/non/src/      appoint.rs               web/src/screens/chats/{Back,Changed,Fill,Quotes}.tsx          web/src/screens/docs/{Outline,Tidy,Asked}.tsx
docs/notes/way-back-trial.md  docs/notes/stage-9i-results.md
```

## What can run side by side

In brackets stand the stages that a task waits for, and with "our" a task of this plan.

```
now, on main      2 states ▸ 3 going back · 5 and 6, the parts that only read words · 10 no new work · 13 the Mac in trouble
                  15 how fit a project is · 17 versions of programs · 26 what it decided · 28 for whoever comes later (its Steps 1, 2, 5 and 6)
after 12a         7 how full a chat is · 8 a marked passage, and what an answer drew (7a, 8)
after 12b         4 the way back in a chat (our 3) · 5 the last stop · 9 ask first · 11 the clock · 12 ports for each copy, and a note on the running app (Watching agents 8, 11b) · 16 an idea without a repository (our 2) · 24 a list job
after 3           6 keys before a push · 14 the ready file · 18 a name on GitHub · 19 pages and changed code (and 7a)
after 7a          20 beside a page · 21 asked and not found (Finding things) · 22 templates and fields (9a) · 22b page suggestions · 23 small things in pages
last              25 look around, and a watched first run (6a, 9b) · 27 small things (2, 12b) ▸ 29
```

2, 10, 17 and 26 change tables, so they go one after another. **2 and 3 go in before 12b is turned on** (12's Task 16), **6 before 6b's first real goal,** as 9h's 22 and 23 do. Never more than four builders at once, with all stages.

### Task 1: Correct this plan, and the drawings to make

**Files:** Modify: this plan, `docs/mockups/`

- [ ] **Step 1:** Read each task against the code and the newest plan of its stage, right before it is built. Read the page of the app that does it best once more. Quote nothing longer than a few words from it.
- [ ] **Step 2: Draw,** Fleece light and dark, at 1440 × 900 and 960 × 640. The owner said yes to these in advance.

| Group | Drawings to make, and what each has to show |
|---|---|
| 1. The way back | What a turn changed, with each file as it was and "Save a copy of how it was…" (2) · the list before the press: ticked files, files that stand apart, files in the way with "Go back for all others", "Left alone", secret files by name, another chat at work (3) · after it: "Take this back", and the line about commits that stay (3) · "Go back to here" at a message, with files, talk or both (4) · states and their room on a repository's page (3) |
| 2. Before something happens | The last stop, with what the command would hit and the sentence that a script gets around it (5) · a question in plain words, the risky part first (5) · "A key in line 12 of config.js", with "Not a key" (6) |
| 3. A chat | How full it is, opened, with what fills it (7) · “This chat is 80% full” and “Refresh context” (7) · the line before a quiet, long chat is woken (7) · two marked passages above the text box (8) · "Ask me first", one question with its choices (9) · a diagram and a small page in an answer (8) |
| 4. Waiting and waking | "No new work: 7 things wait for you" (10) · an appointment with "Now" and "Stop" (11) · "Go on when the limit is over" (11) · "I'm away", on, and what was decided meanwhile (26) |
| 5. This Mac and a project | What runs where, with Open and Stop (12) · "Only 6 GB left", with who uses most (13) · the ready file and "Let an agent find out" (14) · how fit a project is, point by point (15) · an idea without a repository, and "Make it a project" (16) · versions of the AI programs (17) |
| 6. Pages | The outline and a folded part (20) · "What does this mean here?" (20) · asked and not found (21) · "To tidy up" (21) · a page whose code changed (19) · a suggestion beside a page (22b) · a note on the running app (12) |

- [ ] **Step 3: Commit.** `git commit -m "docs: draw what other apps do well"`

# Part one: what protects work

### Task 2: Keep a folder before each turn, and show what changed

**Files:** Create: `crates/core/src/file_states.rs`, `crates/server/src/states/{mod,keep,room}.rs`, `NNNN_file_states.sql`, `web/src/screens/chats/Changed.tsx`, `docs/notes/way-back-trial.md`. Modify: `files.rs` (its way of saving, for a second folder), `backup_needs.rs`, `backups_along.rs`, `go_back.rs`, `remains.rs`, `crates/non/src/hook.rs`; later 12b's `runner.rs`, `Chat.tsx`, 11a's Code screen. Test: `crates/server/tests/states_keep.rs`, `web/tests/chat-changed.spec.ts`. **Waits for:** nothing for keeping; the turn's part and the list in a chat for 12b's Tasks 12 and 14. **Interfaces. Produces:** `file_states(id, folder, number, at, why CHECK(why IN ('first','before','after','now')), chat, said, list_sha, whole, gone_at)`; `enum Kept { File { mode: u32, size: u64, sha: String }, Link(String), EmptyFolder, LeftOut(StateLeftOut) }`; `enum StateLeftOut { GitsOwn, ManyIgnored { files: u32 }, MadeAgain, TooBig { bytes: u64 }, CantBeRead(String), BeingWritten }`; `states::keep(folder: &Path, why: Why, look: Look) -> Result<StateKept { state: i64, new: bool, left_out: Vec<(String, StateLeftOut)>, took_ms: u32 }, CantKeep>`; `enum Look { ByMarks, EveryFile }`; `WindowOp::TurnChanged { chat, said: i64 } -> Vec<FileChanged { path, before: Option<Kept>, after: Option<Kept> }>`; `states::room(folder) -> StateRoom { bytes: u64, states: u32 }`. No call of an agent names a state.

- [ ] **Step 1: The trial, written down.** Repeat the one of 2026-12-29 and add: a really full disk, a disk that can't clone, one that tells capitals apart and one that doesn't, two chats in the same second, a real submodule, a repository with LFS and one with a filter of its own, and for each AI program the hook that says a message came. Name the bound: `a_turn_with_nothing_changed_adds_under_a_second`, at 50,000 files on a quiet Mac.
- [ ] **Step 2: Write the failing tests,** the reader's cases first: `a_file_over_the_limit_is_named_as_left_out_and_has_no_older_bytes`; `no_filter_and_no_program_of_the_repository_runs`; `a_file_behind_a_filter_is_kept_as_it_lies_there`; `crlf_in_the_folder_over_lf_in_git_stays_crlf`; `a_file_that_git_was_told_not_to_look_at_is_kept`, with each of git's two marks; `a_submodules_states_outlive_the_worktree`; `a_submodule_doesnt_silence_git`, and without an answer everything is kept and the state says so; `a_fetch_with_prune_and_gits_clean_up_change_nothing`; `the_git_folder_removed_leaves_every_state`. Then: `a_file_that_changed_while_it_was_copied_is_saved_again`, by its bytes; `a_file_that_never_holds_still_is_named_after_three_copies_and_the_rest_is_kept`; `a_files_marks_are_read_before_its_copy`; `a_file_put_there_with_an_old_time_is_read`; `nothing_in_the_folder_is_written_and_no_time_changes`; `the_folder_of_states_and_every_copy_are_for_the_owner_alone`, whatever rights the file had; `two_files_with_the_same_bytes_and_other_rights_each_come_back_with_their_own`; `an_agent_has_no_call_for_a_state`; `an_empty_folder_and_a_link_are_in_it`; `a_folder_that_gets_a_git_later_keeps_its_states`; `nothing_changed_makes_no_new_state`; `a_state_that_came_too_late_has_no_name`; `too_slow_starts_the_turn_and_says_so`; `a_full_disk_at_every_step_leaves_no_half_state`; `going_back_to_a_backup_keeps_every_state`: `states/` comes along as the backups do (`backups_along.rs`: file by file, as clones where the disk can, under a name that nothing reads until all of it is there), each list is a file there too, so states that are newer than the backup get their rows again, and without room it stays in "Nonlinear before" and the day, and the page says so; `remains.rs` knows the folder's name; `the_home_folder_and_a_whole_disk_ask_first`; `an_agent_opened_elsewhere_gets_a_state_by_its_hook_and_never_waits`. In the chat each turn says "Changed 4 files", shows each as it was and as it is, and has "Save a copy of how it was…", so the bytes can be had by hand before Task 3 is built.
- [ ] **Step 3: Run, implement, run. It is attacked. Commit.** `git commit -m "server, web: keep a folder before each turn, and show what changed"`

### Task 3: Go back, and take that back

**Files:** Create: `crates/server/src/states/back.rs`, `web/src/screens/chats/Back.tsx`. Modify: `call.rs`, a repository's page; later stage 3's list of worktrees. Test: `crates/server/tests/states_back.rs`, with 200 hard stops, `web/tests/chat-back.spec.ts`. **Waits for:** Task 2; its place in a chat for 12b's Task 14. **Interfaces. Produces:** `OwnerOp::{LookBack { folder, to: i64 } -> BackList, GoBack { folder, to: i64, now: i64, seal: [u8; 32], paths: Vec<String> } -> WentBack, LetStatesGo { folder, before: Ms }}`; `BackList { now: i64, sure: Vec<FileChanged>, apart: Vec<Apart { path, why }>, in_the_way: Vec<InTheWay { path, why }>, left_alone: Vec<(String, StateLeftOut)>, secret: Vec<String>, others_at_work: Vec<String>, commits_since: u32, seal }`; `WentBack { wrote: u32, took: u32, left: Vec<(String, WhyLeft)>, both_stayed: Vec<Both { path, aside: PathBuf }> }`. Agents have no call that goes back.

- [ ] **Step 1: Write the failing tests,** the reader's cases first: `a_tracked_file_that_grew_too_big_leaves_the_state_and_is_never_overwritten`; `a_file_that_became_a_folder_is_named_and_nothing_stops_halfway`; `a_file_written_after_now_was_kept_is_left_and_named`; `a_program_that_has_the_file_open_loses_no_line` and `a_file_written_anew_while_its_place_is_empty_stays`, with a real second process as the writer: the test holds going back at each of the six moments, three after the comparison and three before the placing, 50 times each, and then lets a writer that never stops run freely until it has stepped in 200 times after a comparison, which the test counts; `what_was_moved_aside_is_still_there_afterwards`; `nothing_is_placed_over_a_file_that_is_there`; `a_disk_without_rename_excl_is_never_written_over`; `a_line_written_long_after_going_back_on_another_disk_is_still_there`; `a_file_with_an_old_time_is_seen_by_its_bytes`; `a_clone_inside_that_was_removed_comes_back`, its files and not its history; `only_the_capitals_of_a_name_changed`, on a disk that doesn't tell them apart and on one that does; `a_password_file_comes_back_with_the_rights_it_had_and_is_named_in_the_question`. Then: `without_a_whole_now_nothing_is_written`, and the files in the way are named, with "Go back for all others"; `a_full_disk_at_every_step`, also where moving a file aside fails; `going_back_waits_as_long_as_it_takes`; `what_was_left_out_is_never_touched`; `a_file_changed_by_somebody_else_stands_apart_and_isnt_ticked`; `the_list_says_that_a_hand_edit_during_a_turn_cant_be_told_apart`; `a_second_chat_at_work_in_the_folder_is_named_before_the_press`; `commits_made_since_stay_and_the_page_says_so`; `gits_index_and_stash_are_the_same_bytes`; `going_back_is_taken_back_by_the_same_step`; `a_link_never_leads_a_write_out_of_the_folder`; `stopped_hard_at_every_file_each_file_is_whole_and_the_next_start_says_how_far_it_came`; `the_list_changed_since_it_was_shown_asks_again` (the seal); `letting_states_go_says_how_much_room_comes_back`; `an_agent_cant_go_back`.
- [ ] **Step 2: Run, implement as drawn, run. It is attacked.** Until it is merged, "Take back" on the board says "The files of the code aren't part of this." **Commit.** `git commit -m "server, web: put a folder back as it was, and take that back"`

### Task 4: "Go back to here", with the talk

**Files:** Modify: `crates/core/src/chats.rs`, `talk/{claude,codex,acp}.rs`, `Chat.tsx`, `Back.tsx`. Test: `crates/server/tests/chat_back.rs`, `web/tests/chat-back.spec.ts`. **Waits for:** 12a's Task 6 for the talk; Task 3 and 12b's Task 14 for the files. **Interfaces. Produces:** `ChatOp::BackTo { chat, said: i64, what: BackWhat }`, `enum BackWhat { Files, Talk, Both }`; `chats.went_back_from`; `Talk::branch(&mut self, at: i64) -> Result<Branched, TalkError>`, with `Branched { Theirs, OurWords }`. A message of a chat is `ChatSaid.id`, a number.

- [ ] **Step 1: The trial, with 12b's:** can each program carry a conversation on from an earlier message of its own? Where not, the new chat begins with our copy of the words.
- [ ] **Step 2: Write the failing tests:** each of the owner's messages has "Go back to here"; "Only the talk" changes no file; the old chat stays whole and says where somebody went back; a turn without a state says so and offers only the talk; going back while the agent works stops its turn first, after a question; a chat that just talks has only the talk; by keyboard and with VoiceOver; on the phone it is only read.
- [ ] **Step 3: Run, implement as drawn, run. Commit.** `git commit -m "web: go back to an earlier message, with or without the files"`

### Task 5: The last stop, and what a command would hit

“Ask for another way” means No with a reason. Keep the command refused, send “Do it another way:” with the owner’s words and ask anew about any replacement.

**Files:** Create: `crates/server/src/{big_removal,would_hit}.rs`. Modify: 12b's `web/pane/`, `pane.rs`, `may_i.rs`, 6d's `moments.rs` and `Protections`. Test: `crates/server/tests/{big_removal,would_hit}.rs`, `web/tests/may-i.spec.ts`. **Waits for:** nothing for the two that read; the question for 12b's Task 15; agents that the owner opens for 6d's Task 47. **Interfaces. Produces:** `big_removal(command: &str, folder: &Path, known: &Known) -> Option<Hit { what: HitWhat, paths: Vec<PathBuf> }>`, pure; `enum HitWhat { Home, Disk, System, MainCopy, OurData, Backups, AddedFolder, ManyOutside(u32) }`; `would_hit(command, folder) -> Option<Hits { files: u32, bytes: u64, made_again: bool, commits: Vec<String> }>`; `in_plain_words(ask: &PermissionAsk) -> Plain { risk: Option<String>, does: String }`; `Protections.last_stop: LastStop`, with `enum LastStop { Off, On { above: Option<u32> } }`, at first `On { above: Some(100) }`. `above: None` is "No end": the number of files alone never stops anything, the other seven kinds still do.

- [ ] **Step 1: The trial, with 12b's:** at "Go ahead" new websites and the enabled last stop for dangerous removals still ask. For each program: which way still holds one command? Its own question answered by us in the same second, its hook before a tool (which ends within 2 seconds with 0 and only answers "ask"), or its fence. Where none does, the choice says: "The last stop can't hold this program."
- [ ] **Step 2: Write the failing tests:** `each_usual_way_to_remove_is_known` (a table of 60: `rm -rf ~`, `git clean -fdx`, `find … -delete`, `rsync --delete`, a disk tool, through `sudo`, `xargs` and `sh -c`); `the_word_inside_a_string_or_a_comment_is_nothing`; `inside_its_own_worktree_it_is_quiet`; `it_asks_at_everything_and_after_an_always`; `it_names_what_would_go` ("214 files in dist. All of them can be built again."); `a_script_passes_and_the_page_says_so`; `off_means_no_question_and_one_line_in_the_history`; `the_folder_counts_by_its_place_in_the_project`, so one yes holds in every copy; `a_yes_for_a_kind_of_command_names_the_kind`; `an_always_asks_again_when_the_file_that_the_command_runs_changed`; `a_question_puts_the_risky_part_first_and_the_agents_reason_beside_it`, as the four drawings of stage 11 have it; `a_branch_overwritten_names_its_commits`.
- [ ] **Step 3: Run, implement, run. It is attacked. Commit.** `git commit -m "server, app: ask before a big deletion, and say what a command would hit"`

### Task 6: No keys in what is pushed

**Files:** Create: `crates/core/src/look_through/{mod,forms}.rs`, `crates/core/key-forms/`, `crates/core/src/keys_in.rs`, `NNNN_not_a_key.sql`. Modify: stage 3's `non pr` and its one place that pushes, 6d's `Checked`, a repository's page. Test: `crates/core/tests/keys_in.rs`, `crates/non/tests/pr_keys.rs`. **Waits for:** nothing for the look; the stop for stage 3's Task 5; the rule for 6d's Task 45. **This task builds the one look for keys that all others use,** the half "forms" of 9e's Task 10b, with the list that is taken there (its Steps 1 and 2 are done here): 6c's Task 29, 6d's Task 45, 9b's Task 16, 9d's Task 8, 9e's Task 10b, 9g and the library of skills wait for it and have no list of their own. **Interfaces. Produces:** `Found { from, to, kind, why }` and `Kind::{Key, Password}` as 9e's Task 10b writes them, which adds the other kinds; `look_through::keys_only(text) -> Vec<Found>`, pure and quick; `keys_in(added: &[AddedLine]) -> Vec<KeyHit { path, line: u32, form: &'static str }>`, pure, and never with the words; `not_a_key(sha PRIMARY KEY, by, at)`, the one "Not a key", said by the owner: it holds for exactly these letters, wherever they stand; `Checked::NoKeys`; `PushHeld { hits }`.

- [ ] **Step 1: Write the failing tests:** `each_form_on_the_list_is_found_in_added_lines_only`; `a_hit_names_file_and_line_and_never_the_key`; `a_checksum_a_commit_id_and_a_sample_key_of_a_test_are_no_hit`; `not_a_key_is_kept_as_a_hash_and_holds_at_every_place_that_looks`; `nonlinears_own_push_stops_and_says_so`; `no_name_under_refs_nonlinear_is_ever_pushed` (stage 3 keeps commits there); `an_agent_that_pushes_by_itself_is_told_right_after`, and asked before only with "Also for agents that I open myself"; `only_tell_me_pushes_and_puts_a_line_in_the_inbox`; `a_file_that_9hs_task_22_copied_is_looked_at_first`; the page says "It knows the forms on its list, no more."
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "core, non: look for keys before anything is pushed"`

# Part two: what the owner meets every day

### Task 6d: Choose which agents a limit covers

**Waits for:** the shared picker and the limits of goals.

- [ ] **Step 1.** Use the shared “For” choice on the existing limits. Show the effective value and where it comes from. A narrower choice cannot raise an account or key ceiling.
- [ ] **Step 2.** Try a project, team and exception before and after a member leaves. Compare the window, `non next` and the orchestrator at the limit and after Reset.

### Task 7: How full a chat is

In Settings > Chats and memory (`ChatAroundSet`), “When a conversation gets long” starts at “Remind me” at 80% full. Task 7c adds “Refresh context automatically” and “Do nothing” to that setting. Token use reads and writes the same choice, level and timing. In Task 7b test `both_pages_change_the_same_reminder`.

In a new numbered migration with its own `FROZEN` entry, keep the program’s exact total for each turn or run alongside its attributed counts. Keep these counts separate from the current context reading. For each turn count the text Nonlinear added for rules and memory, tools, files and pages, and room messages. Use reported output for thinking and answers. Assign the remainder to conversation so far only for reported rereads, otherwise to "Not known". Count a helper or review run once as a whole instead of splitting it again. Keep the run, turn, time and scope so retries of the same reading never add to the sum. Test `parts_reconcile_to_reported_totals_without_counting_helpers_or_reviews_twice`. Test summaries after 9h/17.

**Files:** Create: `crates/core/src/fill.rs`, `web/src/screens/chats/Fill.tsx`, `NNNN_chat_fill.sql`. Modify: `talk/mod.rs`, `chats.rs`, `Write.tsx`, 1b's strip of an agent. Test: `crates/server/tests/fill.rs`, `web/tests/chat-fill.spec.ts`. **Waits for:** 12a's Tasks 3 and 6; the summary for 9h's Task 17. **Interfaces. Produces:** `Heard::Fill(Fill { used: Option<u32>, of: Option<u32>, parts: Vec<(FillPart, u32)>, shortened: u32 })`; `enum FillPart { Instructions, Tools, Talk, Pictures, Files, OursAdded }`; `chats.answers_as`, the model that an answer names; `cold(chat, now) -> Option<Cold { quiet_minutes, tokens }>`.

- [ ] **Step 1: The trial, with 12a's:** what does each program say about how full a conversation is, when it shortened it, and for how long a quiet one stays cheap? Where it says nothing: "Not known", never a guess. And before chats work in projects: the same ten small jobs once in a company's own program and once through Nonlinear, with the use of both written down and kept as a test.
- [ ] **Step 2: Write the failing tests:** show “This chat is 80% full” with “Refresh context” by default (Task 7c handles automatic refreshes). Show a small mark beside the text box, in words too: "50% context used", "Nearly full. It will soon forget the beginning."; a press shows what fills it, with what Nonlinear itself added as a line of its own; a line in the chat when the program shortened it; “Refresh context now” continues in the same chat with a handoff that Task 7c also uses, with each line tied to a message (9h's `summary::check`, which has to take the numbers of a chat's messages too); before a message goes into a chat that was quiet for longer than its program keeps it cheap: "Quiet for 3 hours. It reads about 180,000 tokens again, on account 2.", with "Send", “Refresh context now” and "Don't tell me again"; `the_model_that_answers_isnt_the_one_that_was_picked` is marked at the answer; each run says in one line what Nonlinear added to it.
- [ ] **Step 3: Run, implement as drawn, run. Commit.** `git commit -m "core, web: show how full a chat is, and with what"`

### Task 7b: Token use in Settings

**Using fewer tokens** *(the owner, on 2026-12-31: "is there anything that we can do to increase token efficiency within the whole app thingy? And/or, like, a "token efficiency" section in the settings where users can toggle on/off certain things that may contribute to heavier/lighter token use? Thoughts?" Shown to the owner the same evening and approved: "I like your plan re: tokens!!!")*

**Waits for:** Task 7. **Files:** `web/src/screens/preferences/TokenUse.tsx`, `crates/core/src/fill.rs`, `crates/server/src/usage/{claude,tokens}.rs`, `web/tests/token-use.spec.ts`. **Drawings:** `TokenUse`, `TokenUseDark`, `TokenUseSmall`, `TokenUseLess`, `TokenUseCustom`, `TokenUseAtPrices`.

- [ ] **Step 1. Count what this Mac reports.** In Settings > Token use, show "Last 7 days" for all chats, an AI, a team, a project or one chat. Use Task 7’s saved counts. Say "about" for the parts, never the reported sum. For the first day show "Counted since …". Beside "Tokens", the little i says "Pieces of text that an AI reads and writes. Your plan or key pays for them." Show the conversation so far, files and pages, "Thinking and answers" (the AI’s own output, also shown under Effort), tools, rules and memory, helpers, reviews and room messages, largest first, with bars, counts and shares of the known total. Count each token once. Show "Not known" for a program that doesn't report usage. Once at least ten issues have finished, also show tokens per finished issue for that selection and period. Test `known_shares_add_up_and_the_tenth_issue_shows_the_average`.
Use the same "Tokens / At API prices" control and dated numbers as Usage and stats (1b, Task 18b) for the selected scope and seven days. Change the total, source bars, shares, per-issue average and setting amounts together. Link to "Usage and stats". In `TokenUseAtPrices` keep the tokens for a source without a price, name it at the sum and leave it out of dollar totals and shares. Keep key charges separate. Test `token_use_matches_usage_and_stats_in_both_units`.

- [ ] **Step 1b. Read again after a wait.** Show this line in the overview for the same seven days and selection. It counts tokens written into a program’s cache again after a wait longer than it keeps them. Explain it in the little i. “After a long wait the AI may have to read some of the same text again.” These tokens already belong to the sources above. Add nothing to the total, shares or price.

  Use Task 7’s turn counts and the existing session reader. Claude Code gives the two lifetimes separately in `cache_creation.ephemeral_5m_input_tokens` and `cache_creation.ephemeral_1h_input_tokens`. Keep the distinction between a reported zero and a missing or inconsistent breakdown. Use another program’s own figures only where it reports them. Otherwise show “Not reported”. With partial coverage name the gaps beside the known amount.

  Follow each main chat and each helper separately, in time order. Compare the wait since the last use of the same cached text with its reported lifetime, separately for five minutes and one hour. Count only the part written anew on resuming after that lifetime. Exclude first writes, new text, cache hits and duplicate readings. Keep the previous use across the start of the period, and count the rewrite on its own day. If only the amount written after the wait is known, label it “about” and explain that it may include new text. Never present that estimate as an exact count of repeated text. A gap alone cannot show what was read again. Keep counts and times, never the text.

- [ ] **Step 2. Use the original settings.** This page keeps no setting of its own. Each control reads and changes the same setting as at its original location. A change in either place shows in both. Show Effort, Helpers (including Ultracode), Reviewers, Tools described at the start, Memory, Rule files, Room messages and “When a conversation gets long”. Show “Remind me at” for the reminder. Open the same controls as in Chats and memory (Task 7c), including the unit, timing and handoff preview. Give each its approximate use over those seven days, one line about what changes if you turn it down and a link such as "Also in Tuning". Show the biggest first, keeping changes and anything needing attention visible. "Show N more" opens the rest in place, up to 100 at a time, with "Show fewer" and keyboard scrolling. Only include settings supported here, even in presets and "Apply to all…". Reset removes just this override. Undo restores exactly the previous value or absence here. Use the usual overrides, "Changed for this project · Reset" or "Changed for this chat · Reset", and "Apply to all…" with a preview and Undo. Test `the_same_setting_changes_from_either_page`.
| Setting | Where it can change |
|---|---|
| Effort | All chats, AI, project, chat |
| Helpers, including Ultracode | All chats, AI, project, chat |
| Number of reviews | All chats, team, project |
| When a conversation gets long | All chats, AI, project, chat |
| Room messages | All chats, project |
| Tools described at the start | All chats, AI, team, project, chat |
| Memory | All chats, AI, project, chat |
| Rule files | All chats, AI, project, chat |

Test `unsupported_settings_are_absent_and_undo_restores_the_exact_scope`, including an AI and a single chat with no review count.

- [ ] **Step 3. Offer three choices.** "Balanced" restores exactly the first settings of a new Nonlinear. Set these defaults at the original controls, including the 80% reminder in Task 7. These are the only six settings a choice can change.

| Setting | Use less | Balanced | Best results |
|---|---|---|---|
| Effort | One step lower | Model default | High |
| Helpers, including Ultracode | Off | As in its own app, Ultracode off | On, including Ultracode where available |
| Number of reviews | 1 | 1 | 3 |
| When a conversation gets long | Remind me at 70% | Remind me at 80% | Remind me at 90% |
| Room messages with a mention or question | Only the message itself | With 2 earlier ones | With 5 earlier ones |
| Tools described at the start | Up to 5 | Up to 20 | All |

Keep the program’s own loading where it can find tools itself. The description limit applies where Nonlinear chooses when to use `find_tool`. Lower effort by one step on the chosen model’s scale, stopping at its lowest step. Keep the rules for which helpers can run and the exceptions for chats that only talk. Changing the count never turns reviews on or off.

Before applying a choice, list every change with the old and new values, including any switch from automatic refreshes or “Do nothing” to reminders. No preset turns automatic refreshes on. From Balanced, "Use less" offers "Change 5 settings" and "Cancel". Undo restores every change. A manual change shows "Custom". No choice changes permissions, memory, rule files or models. Test `balanced_matches_a_new_install_and_undo_restores_every_override`.

- [ ] **Step 4. Suggest only what this Mac’s numbers support.** Show at most three suggestions, never suggest a model. For example, "Sentry was on in 14 chats and used in none. Turn it off for new chats?" Offer "Turn off for new chats", "Not now" and a way to dismiss it for good. Near a limit, offer "Use less" once. Never change anything automatically. Keep page formatting and headings, keep normal answers and always say what was omitted and how to read it all. No single score and no prediction of savings. Test `a_limit_never_changes_a_setting_and_a_dismissed_tip_stays_gone`.
- [ ] **Step 4b. Show what the waits cost in tokens.** One of the three suggestions can be “Helpers waited for builds and tests. Let the main chat run them.” Beside it show how many such waits outlasted the helpers’ cache and how many tokens were written again, with their share of all helper cache writes in this selection. Use it only when this Mac ties those waits to builds or tests, reports rewrites after them and shows the main chat would have kept the text longer through those waits. Leave it out if any of that is unknown. Never move a command or change a setting.

  **Why this suggestion.** In four days of logs measured on one Mac on 2027-01-01, helpers inside a chat had a five-minute cache. There were 334 waits longer than five minutes. About two thirds of all tokens written into helpers’ caches came after such a wait. The main chat’s cache lasted an hour. These are observations from that Mac. Never use them as the user’s figures, a threshold or a rule about all programs.

  Test `only_reported_rewrites_after_a_wait_count_and_only_local_builds_or_tests_give_the_tip`. In the same six-minute wait, a five-minute helper rewrites text and the hour-long main chat keeps it. Check the count, tokens and share, with the total unchanged. Include an unrelated wait, a wait exactly at expiry, a duplicate and a program with no breakdown. The last says “Not reported”. Without a matching build or test the line remains and the suggestion goes away. Nothing changes by itself.

- [ ] **Step 5. Compare the results.** Repeat the ten small jobs from Task 7, Step 1, once in the company’s program and once through Nonlinear, with both "Use less" and "Best results". Compare with the original runs. For each job and run record tokens, whether it finished and how many tries it took.

### Task 7c: Refresh context automatically

**Waits for:** Tasks 7 and 7b, 12/7b (find in this chat), 12/15c and 12/15d (work, questions, drafts and permissions), watching/9 (background commands).
**Files:** extend `fill.rs`, `talk/`, `chats.rs`, `Fill.tsx`, `Write.tsx` and the two settings pages from Tasks 7 and 7b. Keep session boundaries and handoff revisions in a new numbered migration with its own `FROZEN` entry.
**Drawings:** `LongChatSet`, `LongChatSetSmall`, `ChatFreshSoon`, `ChatFresh`, `ChatFreshDark`, `ChatHandoff`, `ChatFreshFailed`.

- [ ] **Take** the effective “When a conversation gets long” choice, the current session’s fill and shortening events from Task 7, and the state of the answer, commands and questions. **Give** a reminder, a pending refresh the owner can skip, or no action. On success give the same chat a new session, a boundary at the last old message, a handoff and read-only access to that part of the chat.
- [ ] **One setting.** Settings > Chats and memory and Settings > Token use share the choice and its overrides for each AI, project and chat. Use the usual order, with this chat first. “Remind me” starts at 80% full, “Refresh context automatically” needs the owner’s choice, and “Do nothing” hides the rest. Always show “You stay in the same chat. The agent continues from a handoff.” below the automatic choice. The i beside “handoff” says “A short document the agent writes for itself: what you asked for, what was decided, what’s done and what’s next. You can read and change it.” For either active choice type a percent full or a token count at “At”. Keep the unit entered and show the equivalent for this chat’s model when known. Below about 20% say “This will happen often.” If the program reports an earlier cutoff, say “[Program] shortens at about …”. For a choice whose required readings are missing say “Not available with [program]”. Never guess.
- [ ] **When.** Use the program’s current usage and its own shortening events (try Claude Code’s `SDKContextUsage` and `compact_boundary` with `pre_tokens`, Codex’s `thread/tokenUsage/updated` and `contextCompaction`). For keys and local models count the conversation we send. With automatic refreshes choose “When it gets there” or “After it was shortened N times”. In the latter case wait for N distinct shortenings in this session and then for the chosen level. Count neither repeated reports nor a handoff. Schedule once per crossing. Reset the count for the new session. Say “Writing a handoff uses one more answer. After that, each message is smaller.” Under “More options”, “Show me the handoff first” starts off.
- [ ] **Wait.** Show “Refreshes context after this answer” and “Not now”. Skip this crossing if asked. Wait for the answer to end, all background commands to finish and every agent question to close. Check again before switching. Handle the orchestrator and each agent’s chat separately. Keep every claim.
- [ ] **Write while the old session still knows.** The same agent gives the aim and why, requests still in force quoted word for word from the owner’s messages, decisions, work done, open work, failed attempts and the next step. Check the quotes against those messages. Nonlinear adds the issues and pull requests, folder, branch, uncommitted changes, accompanying files, rules, tools, memory, permissions and the last few messages verbatim. Keep these apart from the agent’s words. If preview was chosen, wait for the owner to accept or correct it. On a limit, error, empty or incomplete handoff leave the old session active and say once “Context wasn’t refreshed. The chat continues as before.”
- [ ] **Go on in place.** Open the new session with the handoff and tell the agent how to look up earlier messages in this chat with a read-only tool. Only once that succeeds, save the switch and boundary together. Keep place, name, tab, model, permissions and their original expiry, unsent text, waiting files and canvas selection. Scroll and search across “Context refreshed at 9:40 PM · Handoff”. Open “Handoff” in the panel beside the chat. “Edit” lets the owner correct it. Send the correction with the next message. Offer “Go on with the old conversation” while the program can still resume it. Keep everything since the boundary as a separate chat.
- [ ] **Tests, and no more:** `it_never_starts_fresh_in_the_middle`, `what_still_holds_is_in_the_owners_own_words`, `a_failed_handoff_changes_nothing`, `the_old_part_stays_and_can_be_searched`, `after_n_times_shortened_it_happens_once`, `permissions_and_their_time_go_along_unchanged`.

### Task 8: In an answer: reply to a marked passage, and see what it drew

**Files:** Create: `crates/core/src/quoted.rs`, `web/src/screens/chats/Quotes.tsx`. Modify: `chat_says.rs`, `Chat.tsx`, `Write.tsx`, `markdown.tsx`, 6b's plan page, 9h's "Quote in a comment", 7a's diagrams, stage 8's closed window. Test: `crates/core/tests/quoted.rs`, `web/tests/{chat-quotes,chat-shows}.spec.ts`. **Waits for:** 12a's Task 6; the plan page for 6's Task 22; what it drew for 7a's Task 12 and stage 8's Task 8. The chip is the one part that stage 8's Task 13 and 11c's Task 15 use. **Interfaces. Produces:** `ChatSaid.quotes: Vec<Quoted { of: i64, from: u32, to: u32, words: String, remark: String }>`; `quoted::as_text(&[Quoted]) -> String`, pure, plain quote blocks that every program reads.

- [ ] **Step 1: Write the failing tests:** a sentence, a code block or a table row marked in an answer has "Answer this" (`⌘L`); several stack above the text box, each with its own remark, and each can be taken out; the sent message shows them, and a press goes to the place; `a_quote_is_the_words_as_they_were`, also after the chat was shortened; `words_from_outside_stay_marked_as_outside`; a long quote is never cut; it works in a room, on a goal's plan and on the phone's page; by keyboard and with VoiceOver.
- [ ] **Step 2: What it drew.** A `mermaid` block in an answer is drawn, with its text one press away; a small HTML page shows in the closed window of stage 8, which reaches no address; a small one stands in the answer and a large one beside it; `nothing_in_an_answer_loads_from_the_internet`; `a_script_in_it_reaches_no_part_of_nonlinear`; everything a chat showed is in one list, "Made in this chat"; read out by its words.
- [ ] **Step 3: Run, implement as drawn, run. Commit.** `git commit -m "core, web: answer a marked passage, and show what an answer drew"`

### Task 9: Ask me first

**Files:** Create: `crates/core/src/ask_first.rs`, `NNNN_ask_first.sql`. Modify: 6d's ways (a step `AsksFirst`), `screens/new/`, `screens/issue/`, 6b's plan. Test: `crates/core/tests/ask_first.rs`, `crates/server/tests/ask_first.rs`. **Waits for:** 12b's Task 12, or "Quick questions" (6c, Task 26) without the code; the looking tools of 9h's Task 25; the step for 6d's Task 44. **Consumes:** 1a's questions with choices. **Interfaces. Produces:** `ask_first(id, issue_id, state, rounds, asked_by)`; `Op::ProposeIssue { issue, done_means: Vec<String>, text: String }`, a draft; `WindowOp::AskFirst { issue }`.

- [ ] **Step 1: Write the failing tests:** `one_question_at_a_time_with_its_own_pick_first_and_why`; `what_the_code_answers_isnt_asked`; `it_stops_when_nothing_is_open_or_after_eight`; `skipping_a_question_is_fine`; `the_answers_become_a_draft_that_the_owner_takes_changes_or_leaves`, at the issue, with the look and the three answers of every suggestion (9a, Task 7) and a line in the Inbox under "Suggested", and nothing is written into the issue before that; `it_says_before_what_it_uses` ("About 5 small turns of account 2"); `while_it_asks_it_can_only_look`; each question can be answered on the phone; "Never" hides the button; before a goal's plan it is one more choice.
- [ ] **Step 2: Run, implement as drawn, run. Commit.** `git commit -m "core, server: let an agent ask before it begins"`

### Task 10: No new work while too much waits for you

**Files:** Create: `crates/core/src/waits_for_me.rs`, `NNNN_waits_for_me.sql`. Modify: `next.rs`, what counts "Waiting on you", `crates/non/src/commands.rs`; later 6's driver and 6d's `Protections`. Test: `crates/core/tests/waits_for_me.rs`. **Waits for:** nothing; the driver for 6's Task 14; its place in "What protects you" for 6d's Task 45. **Interfaces. Produces:** the setting `waits_for_me: Option<u32>`, `None` at first; `holds(waiting: u32, limit: Option<u32>) -> bool`; `Next.held: Option<HeldForOwner { waiting: u32, still_open: Vec<IssueRow> }>`.

- [ ] **Step 1: Write the failing tests:** `with_no_limit_nothing_changes`; `at_the_limit_next_offers_checks_mends_and_answers_and_no_new_issue`; `it_says_so_to_the_agent_and_exits_0` ("7 things wait for the owner. Until they have looked: TST-4 needs a check."); `the_top_of_waiting_on_you_says_how_many_agents_it_holds`; `what_the_owner_gives_by_hand_always_starts`; `a_goal_goes_on_with_what_runs_and_starts_no_new_piece`; `one_look_frees_one`; later, with 13's Task 12, the setup offers 6.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "core, non: start no new work while too much waits for the owner"`

### Task 11: The clock: appointments, going on, and staying awake

**Files:** Create: `crates/server/src/appointments.rs`, `crates/core/src/wake_guard.rs`, `crates/non/src/appoint.rs`, `NNNN_wakes.sql`. Modify: 12b's `runner.rs`, stage 8's `wait.rs`, 9h's `reminders.rs`, 6's `awake.rs` and `driver.rs`, `Chat.tsx`. Test: `crates/core/tests/wake_guard.rs`, `crates/server/tests/wakes.rs`, with stand-ins and a test clock. **Waits for:** 12b's Task 12; `non wait` for stage 8's Task 6; the reminder for 9h's Task 12; the pull request for stage 3's Task 9 and 6's Task 14. **Interfaces. Produces:** `wakes(id, chat, kind CHECK(kind IN ('appointment','limit_over','done','checks','pull','reminder','press','message')), at, every, until, why, made_by, state)`; `may_wake(a: &Appointment, facts: &WakeFacts) -> Result<(), Rests>`, pure, with `enum Rests { PlanUsed { starts_anew }, WouldCost, OnAPaidKey, InACircle { with }, TooOften, OwnerWrote, Paused }`. **It is the one guard:** it also decides for stage 5's Task 15, where a press or an agent's message wakes somebody, and for 9b's Task 19, and every waking, whatever caused it, is a row in `wakes`; `non wake --in 20m "look at the checks"`, `non wait --until TST-12`, `--checks 33`.

- [ ] **Step 1: Write the failing tests:** `off_at_first_and_non_wake_says_so`; `it_goes_on_in_the_same_conversation`; `a_row_says_when_it_comes_next_with_now_and_stop`; `an_empty_plan_rests_it_until_the_share_is_back` (1b's `may_begin`, for every allowance by itself); `it_never_turns_to_a_paid_key` (`WouldCost` rests and tells the owner); `two_chats_that_woke_each_other_three_times_both_rest`, in every shape of circle; `six_an_hour_for_one_chat_at_first`; `any_message_of_the_owner_ends_the_waiting`; `after_a_sleep_a_missed_one_comes_once`; `an_outage_is_tried_after_1_5_and_15_minutes_and_a_limit_isnt` (6's Task 15 and 16, one code for chats too); `non_wait_ends_when_the_issue_is_done_or_the_checks_are_through`; `a_reminder_with_wake_goes_the_same_way`; `at_a_pull_request_it_stops_after_three_tries_or_if_somebody_pushed_or_main_fails_the_same_check`; `every_hour_ends_after_a_day`; `a_circle_of_an_appointment_and_a_message_rests`; `a_chat_on_a_paid_key_makes_no_appointment_unless_its_row_says_yes`; `an_event_or_a_comment_from_outside_wakes_nobody`: at a pull request only the state of its checks wakes, and no word of somebody who isn't on "People you trust" is ever in the message. **Awake:** while any agent works, if that is chosen; only plugged in; the page says "A closed lid still sleeps."
- [ ] **Step 2: Run, implement, run. It is attacked. Commit.** `git commit -m "server, non: let a chat come back at a time, within one guard"`

### Task 12: Ports for each copy, and a note on the running app

*The list of what runs, its lines and `StopRunning` are built by [Watching agents](2026-12-29-watching-agents.md), Tasks 7 to 9. This task gives each copy its ports, puts them on those lines, and adds the note.*

**Files:** Create: `NNNN_ports.sql`. Modify: `crates/server/src/running.rs`, `web/src/screens/crew/running.tsx` and `web_view.rs` of that plan, 12b's `runner.rs`, 11b's `runs.rs`, 9h's `non app`, stage 3's `start.rs`, 5's crew page, stage 8's `notes.rs`. Test: `crates/server/tests/running.rs`, `crates/app/src/web_view_tests.rs`, `web/tests/app-note.spec.ts`. **Waits for:** Task 8 of that plan; the ports for 11b's Task 12 and stage 3's Task 5; the note for stage 8's Task 3 and 9h's Task 18. Test the running app after 9h/24. **Interfaces. Consumes:** `running::of`, `Running.port`. **Produces:** `ports(clone_id, folder, first)`, ten numbers for each worktree; `NONLINEAR_PORT` and `NONLINEAR_PORT_1` to `_9` for its commands; `PinnedTo::AppSpot { run, address, mark: Mark, picture: ProofFile, words: String }`.

- [ ] **Step 1: Write the failing tests:** `two_worktrees_never_get_the_same_numbers`, also after a restart; `a_number_that_something_else_holds_is_passed_over`; `a_project_that_doesnt_read_the_variable_is_named`; a line with a port has "Open", which shows it in the Browser; `non app` answers from the list.
- [ ] **Step 2: The note.** A press on the running app, with "Note" switched on, takes a picture and pins a note to that spot, with the words that stand there; `whoever_has_the_issue_hears_it_at_the_next_action`; `the_picture_is_an_attachment_and_in_the_next_backup`; `a_newer_commit_says_that_the_spot_may_have_moved`; `the_app_itself_gets_no_press_while_note_is_on`; `a_page_from_elsewhere_cant_be_noted_on`.
- [ ] **Step 3: Run, implement as drawn, run. Commit.** `git commit -m "server, web: give each copy its ports, and note on the running app"`

### Task 13: When the Mac is in trouble

**Files:** Create: `crates/server/src/health.rs`. Modify: `jobs.rs`, `notices.rs`, later 5's crew page and stage 3's worktree list. Test: `crates/server/tests/health.rs`. **Waits for:** nothing; who uses most for Task 8 of [Watching agents](2026-12-29-watching-agents.md). **Interfaces. Produces:** `health::look(now) -> Vec<MacTrouble>`; `enum MacTrouble { DiskLow { left: u64, could_go: Vec<CouldGo> }, MemoryShort { top: Vec<Uses> }, Busy { top: Vec<Uses> } }`; `InboxKind::MacInTrouble`, once for each kind until it is over.

- [ ] **Step 1: The trial:** which of the Mac's own calls say that memory is short, without a new package? Write down what an idle Nonlinear uses.
- [ ] **Step 2: Write the failing tests:** `only_real_trouble_is_said_and_once`; `it_names_who_uses_most_among_what_nonlinear_started` ("agent-b's tests use 14 GB"); `a_low_disk_names_what_could_go` (old states; later, with stage 3's Task 6, finished worktrees); `it_never_ends_anything_by_itself`; `with_the_setting_a_new_start_waits_and_says_so`; `hidden_for_a_day_it_stays_quiet`. **And the numbers that were missing:** 1b's Task 19 and 12's Task 9 get megabytes, percent of a processor when nothing happens, and gigabytes written in a day. One test with ten agents, ten chats, the search by meaning and five add-ons is run again after stages 7, 12 and 14.
- [ ] **Step 3: Run, implement, run. Commit.** `git commit -m "server: say when the Mac is in trouble, and who causes it"`

# Part three: a project that is ready for agents

### Task 14: One file gets every copy ready

**Files:** Create: `crates/server/src/ready_file.rs`, `NNNN_ready.sql`. Modify: stage 3's `start.rs`, 6b's `starts.rs`, 12b's `runner.rs`, a repository's page, `web/pane/`. Test: `crates/server/tests/ready_file.rs`. **Waits for:** stage 3's Task 5; the fence for 6's Task 13. It is beside 9h's Task 22 on the page. **Interfaces. Produces:** `.nonlinear/ready.json`, beside `ways.json` and read from the main branch only: `{ v, ready: [..], before_it_goes: [..] }`; `ready_seen(repo_id, line_sha, yes_at)`; `CopyReady { ran: Vec<Ran>, waits_for_yes: Vec<String> }` for `non start`, a chat and a goal alike.

- [ ] **Step 1: Write the failing tests:** `it_runs_for_every_new_copy_whoever_made_it`; `a_new_or_changed_line_waits_for_the_owners_yes_in_the_pane`; `a_line_from_a_strangers_pull_request_never_runs`; `a_strangers_package_file_runs_nothing`: in a copy that holds a stranger's commits nothing of the file runs before a press; `a_yes_ends_when_what_stands_behind_the_line_changed`; `it_runs_inside_the_fence_and_gets_no_paid_key`; `a_failure_is_told_and_counts_as_no_try`; `before_it_goes_runs_before_a_worktree_is_removed_and_a_failure_keeps_it`; `the_field_of_6s_task_12_is_this_file` (one truth); "Let an agent find out": one run in a throwaway copy, with what it costs said before; `what_it_found_is_shown_and_runs_only_after_a_yes`; `a_setup_that_fails_never_replaces_the_last_good_one`.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "server: get every new copy ready from one file of the project"`

### Task 15: How fit a project is for agents

**Files:** Create: `crates/server/src/fit.rs`. Modify: `window.rs`, a repository's page. Test: `crates/server/tests/fit.rs`, in throwaway repositories. **Waits for:** nothing for the look; its place for stage 3's Task 9. **Interfaces. Produces:** `fit::look(folder: &Path) -> Fit { at: Ms, commit: String, points: Vec<Point { what: FitWhat, there: Option<bool>, good_for: &'static str }> }`; `enum FitWhat { Tests, OneCommandBuilds, AGuideForAgents, ChecksOnGitHub, AReadyFile, WhatTheTestsNeed, MainIsProtected, DoneMeansThatCanBeTested }`.

- [ ] **Step 1: Write the failing tests:** `no_model_is_asked`; `each_point_is_there_not_there_or_not_known`, and there is no grade; `it_says_of_which_commit_and_when`; `a_missing_point_becomes_an_issue_with_one_press`, once; `it_changes_no_file`; before a first goal the plan page names what is missing.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "server: say how fit a project is for agents"`

### Task 16: An idea without a repository

**Files:** Modify: 12b's `runner.rs` and `Pick.tsx`, stage 3's linking. Test: `crates/server/tests/idea_folder.rs`. **Waits for:** Task 2, 12b's Task 12; "Make it a project" and GitHub for stage 3's Tasks 5 and 6, which have git's commands. **Interfaces. Produces:** `Start::Chat` may name the chat's own folder (`chats/<number>`, as stage 12 has it) or one that the owner picks; `OwnerOp::MakeProject { chat, team, name, from_state: i64 } -> Made { project, folder }`.

- [ ] **Step 1: Write the failing tests:** "Work in a new folder" starts an agent there with states from the first turn on; `it_works_for_what_isnt_code` (a table, a comparison); `a_folder_that_its_agent_gives_a_git_keeps_its_states`; `a_projects_main_folder_is_picked_only_by_the_owner_and_says_its_sentence`; `make_it_a_project_keeps_every_file_and_the_chat`; its first commit is the newest state, after a yes that lists the files; `a_file_that_may_hold_passwords_is_named_first`; "Put it on GitHub, private" is one more press, later, with stage 3; `nothing_is_ever_made_public_by_this`.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "server: begin with an idea and no repository"`

### Task 17: The versions of the AI programs

**Files:** Create: `crates/core/src/program_seen.rs`, `NNNN_program_seen.sql`. Modify: `crates/server/src/programs.rs` (1b's), the accounts page, 13's "How am I set up?". Test: `crates/core/tests/program_seen.rs`. **Waits for:** nothing; its place on the page for the form of More AI programs, Task 3. **Interfaces. Produces:** `program_seen(program, version, first_at, worked_at, failed_at, failed_why)`; `Seen { now: String, worked: Option<(String, Ms)>, changed_since: bool }`.

- [ ] **Step 1: Write the failing tests:** `a_new_version_is_noticed_at_its_first_start`; `it_says_which_version_last_worked_and_when`; `a_failure_right_after_a_change_names_the_change` ("Chats with this program stopped at 2.1.360. 2.1.354 worked on Tuesday."); `the_makers_own_command_is_shown_and_never_run`, to update and to go back, where the maker names one; `nothing_is_offered_while_an_agent_works_with_it`; `no_address_is_asked_for_a_newer_one`. A small table of the versions that were tried is in `docs/`.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "core: say which version of each AI program last worked"`

### Task 18: A name of their own on GitHub

**Files:** Modify: stage 3's `gh.rs` and `non pr`, 9c's approving, a repository's page; a walk for stage 2's Task 10b. Create: `docs/notes/github-name-trial.md`. Test: `crates/server/tests/gh_as.rs`, with the stand-in. **Waits for:** stage 3's Task 5; the owner's word. **Interfaces. Produces:** `repos.writes_as`; `enum WritesAs { Owner, SecondAccount, App }`; the place where `gh` is started gets a second sign-in folder that only it reads.

- [ ] **Step 1: Read, and try in a throwaway repository:** GitHub's terms for a second account that a machine uses, and for an app of one's own: what is free, what each may read, how a commit by each is shown. Write down what the pages don't say.
- [ ] **Step 2: Write the failing tests:** `as_the_owner_nothing_changes`; `comments_and_pull_requests_go_out_under_the_other_name`; `the_owners_own_sign_in_is_never_handed_to_an_agent`; `who_merged_is_then_known`; `9cs_approving_stays_off_until_the_owner_turns_it_on`; `a_sign_in_that_ended_says_so_and_falls_back_to_nothing`, never quietly to the owner's.
- [ ] **Step 3: Run, implement, run. Commit.** `git commit -m "server: let agents write on GitHub under a name of their own"`

# Part four: pages

### Task 19: Pages and facts that notice changed code

**Files:** Create: `crates/core/src/code_moved.rs`, `NNNN_about_paths.sql`. Modify: 7a's `pages.rs`, `brain.rs`, `brief_parts.rs`, stage 3's `pulls.rs`, Finding things' reasons. Test: `crates/core/tests/code_moved.rs`. **Waits for:** 7a's Task 5, stage 3's Task 4. **Interfaces. Produces:** `page_paths(page_id, pattern)`; `brain.source_path`, `brain.source_commit`; `code_moved(paths: &[String], repo) -> Vec<Moved { page: Option<i64>, fact: Option<i64>, pulls: Vec<i64> }>`, pure, with no model.

- [ ] **Step 1: Write the failing tests:** `a_merged_pull_request_that_touches_a_path_marks_the_page`: "The code this describes changed since it was checked", with the pull requests; `a_fact_is_marked_check_again_before_a_brief_uses_it`; `an_agent_that_claims_work_on_those_files_gets_the_page_in_its_brief`; `a_new_check_clears_it`; `a_moved_file_keeps_its_page` (git's own rename); `a_private_page_shows_to_nobody_by_this`; `a_thousand_pages_and_a_big_merge_take_under_100_ms`. Quoted lines that notice a change come later, with 11a's line finding.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "core: mark pages and facts whose code has changed"`

### Task 20: Beside a page: the outline, a word's meaning, and asking right there

**Files:** Create: `web/src/screens/docs/Outline.tsx`. Modify: 7a's editor and page side, `crates/non/src/pages.rs`, 13's `words/about.ts`, 6a's `offers.rs`. Test: `web/tests/page-outline.spec.ts`, `crates/non/tests/page_part.rs`. **Waits for:** 7a's Tasks 7 and 9; the meaning for 13's Task 1; asking for 12b's Task 15b or "Quick questions". **Interfaces. Produces:** `outline(pieces: &[Piece]) -> Vec<Heading { level, words, piece }>`, pure; `non page TST-doc --part "Heading"`; `WindowOp::MeansHere { words, page }`; `Offered::AskAbout { issues: Vec<String> }`.

- [ ] **Step 1: Write the failing tests:** the outline shows from two headings on, marks where one is, and a press goes there; dragging a heading moves its whole part, as one write; `folding_is_a_view_and_changes_no_byte`, kept for each person; the tree of pages opens at the page one is on; an agent reads one part alone. "What does this mean here?" on marked words anywhere: a word of ours opens the guide at its article, for free and without a model. For a word of the project's own first the owner's pages, for free, and a model only after a press, with its sources. On marked text "Shorter", "Plainer" and "Ask…" go to a model on this Mac if there is one, and show the new text beside the old; on a list "Ask about these 14" hands their numbers to 6a's chat.
- [ ] **Step 2: Run, implement as drawn, run. Commit.** `git commit -m "web, non: an outline beside a page, and asking right there"`

### Task 21: What was asked and not found, and what no longer fits

**Files:** Create: `crates/core/src/misses.rs`, `NNNN_misses.sql`, `web/src/screens/docs/{Asked,Tidy}.tsx`. Modify: Finding things' `search.rs`, 7a's "What is wrong with it?". Test: `crates/core/tests/misses.rs`, `crates/server/tests/fits.rs`. **Waits for:** Finding things, Tasks 5 to 7; 7a's Tasks 5 and 9. It takes over the press of 6c's Task 34. **Interfaces. Produces:** `misses(id, words, askers, times, last_at, state)`; `misses::near(a, b) -> bool`, by words; `pairs_to_compare(pages) -> Vec<(PieceRef, PieceRef)>`, from the search by meaning; `Finding { page, piece, says, other: Option<PieceRef>, new_text: Option<String> }`.

- [ ] **Step 1: Write the failing tests:** `a_search_with_nothing_or_only_far_hits_is_counted`; `alike_questions_are_one_line` ("Asked 6 times by 3 agents: how do we name branches?"); `what_the_asker_couldnt_see_never_shows_through_the_list`; "Write it", "Let an agent draft it" and "Not needed"; `off_keeps_nothing`. "Look for what no longer fits", on a press: `an_agent_gets_only_pairs_that_are_close`; `each_finding_stands_beside_its_text_and_changes_nothing`; `it_says_what_it_will_use_before`. **"To tidy up"** in Docs: never checked, overdue, linked from nowhere, dead links, files that no page uses, each with a press for several at once.
- [ ] **Step 2: Run, implement as drawn, run. Commit.** `git commit -m "core, web: list what was asked and not found, and what no longer fits"`

### Task 22: Templates and fields for pages

**Files:** Create: `crates/core/src/page_templates.rs`. Modify: 9a's `templates.rs`, 7a's `pages.rs`, `write.rs` and live block, `crates/non/src/pages.rs`. Test: `crates/core/tests/{page_templates,page_fields}.rs`. **Waits for:** 9a's Task 3; 7a's Tasks 4, 5, 8 and 12; the kinds of field from stage 4's Task 4. **Interfaces. Produces:** `TemplateKind::Page`, with places to fill in; `non page new --template decision`; the live block `pages`, with lines such as `state: accepted`.

- [ ] **Step 1: Write the failing tests:** `a_template_says_what_a_good_decision_looks_like`, to people and agents alike; `a_place_that_wasnt_filled_in_is_named`; `no_script_runs_from_a_template`; `a_pages_properties_are_its_fields_and_stay_as_written`; `a_list_of_pages_by_a_field` (all accepted decisions about billing), for the owner and by `non`.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "core, non: templates and fields for pages"`

### Task 22b: Suggest changes to a page

Prove the sharing controls from 7/6 and 9f/11b here. Test `each_agent_or_person_can_only_suggest_or_decide_as_allowed` through the window, `non` and MCP. An explicitly authorized agent uses `non suggestion NUMBER --accept --version N` or `non suggestion NUMBER --decline --why "…" --version N` and one MCP tool `decide_suggestion` with the same fields. Require the version read. Refuse a stale decision with the new text, and any decision on work the agent wrote or helped with. Record who decided in history.

Authors can withdraw pending suggestions. Trash and restore them with the page. Recheck access on each answer and Undo, even in an open Inbox. If decision rights lapse, replace the text with "You can't answer this any more". Shared reports and guides allow comments only, never suggestions. Test `withdraw_trash_restore_and_loss_of_rights_in_an_open_inbox`.

**Suggesting changes to a page** *(the owner, on 2026-12-31: "for the "can read/can suggest/can write"--do we have a "suggest" functionality for docs pages and whatnot, where agents/users can propose changes that the page owner chooses whether to approve? Or is there some other way that "suggest" works? Or is it not a feature yet and needs to be built in?")*

**Waits for:** Task 22, 7/22 for notes and 7/6 for access. Test the owner and agents first. The proof for other people also needs 9f/11b. **Files:** `crates/core/src/page_suggest.rs`, `crates/non/src/pages.rs`, `web/src/parts/Suggested.tsx`, the page editor and Inbox. Test in `crates/core/tests/page_suggest.rs` and `web/tests/page-suggest.spec.ts`.
**Drawings:** `PageSuggest` (also Dark and Small), `PageSuggestMode`, `PageSuggestChanged`, `PageSuggestBig`, `PageSuggestAgents` and `InboxSuggested` (also Dark and Small).

- [ ] **Step 1. Keep suggestions separate from the page.** Give each passage a suggestion with its original version and text, proposed text, author, time, one line explaining why, replies and decision. Keep changes that only make sense together, such as a rename in six places, under one decision. Test `one_rename_is_one_suggestion_but_unrelated_passages_are_separate`.
- [ ] **Step 2. Use the same rights for agents and people.** "Can read", "Can suggest" (including notes and replies), "Can write", or "Can't see it". With "Can suggest", ordinary agent writes through `non` and MCP become suggestions. Ask for the reason and tell the agent what happened. Writers can choose to suggest. People, including the owner, can switch between "Editing" and "Suggesting". Lock the latter for someone who can only suggest. Test `with_can_suggest_a_write_becomes_a_text_beside_the_page` and `it_is_a_choice_for_one_page_and_not_how_things_begin`.
- [ ] **Step 3. Review in place.** Underline additions and strike through deletions, including headings, pictures and table cells. Keep the colors. Use “added” and “removed” for screen readers, with no visible plus or minus signs. A card shows who, when, why, replies and "Accept", "Edit", "Decline". Show the count, "Next", "Accept all", "Decline all" and "Hide suggestions". Compare a rewrite of more than half the page side by side, section by section. Test `a_refused_big_rewrite_waits_there_too`.
- [ ] **Step 4. Check each decision, even in a batch.** The page owner and people who can write decide. An agent needs the owner’s explicit tick for this page, off by default, and can never decide a suggestion it wrote or helped with. Follow the passage with the same merge used on save. If it changed, show "This part has changed since" with both texts and wait for review. Never drop it or accept it blindly. Test `accept_all_skips_changed_passages_and_an_agents_own_suggestions`.
- [ ] **Step 5. Keep the history.** Acceptance makes a version naming both the author and the person or agent who accepted it. Undo restores the page and the suggestion. Keep declined changes under "Past suggestions". Tell the author the outcome and any reason so the agent can avoid repeating it. Test `undo_restores_the_passage_and_its_suggestion`.
- [ ] **Step 6. Show what is true.** Search, passages and `non page` give the current text and a count such as "3 suggestions are waiting". `--suggestions` shows the proposals. The Inbox lists every proposal under "Suggested" with the passage and the same actions. Decisions show in both places. Suggestions never block an agent or go to "Waiting on you". Test `pending_words_stay_out_of_search_and_an_inbox_decision_updates_the_page`.
- [ ] **Step 7. Notify the right people.** **The owner hears about it** *(the owner, the same evening: "should edit suggestions also send a notification to the owner of the page, so they can decide whether or not to accept? And yes I love having that work beyond docs as well!!")*.

  - The page owner and people who can write on the page and follow it always get a counted notice in Inbox > Suggested. Bundle unanswered changes by page and author. Further suggestions from the same author join the notice. Show the passage and let recipients decide it there. The first decision counts for everyone. Clear that suggestion for the others, keeping any unanswered ones. Test `one_notice_per_page_and_author_and_the_first_answer_counts_for_all`.
  - Settings > Notifications has "Suggested changes", with "From people" on at first and "From agents" off. These switches affect only Mac notifications. Offer "Open", never "Accept". Test `mac_notice_settings_never_hide_inbox_suggestions`.
  - Send decisions and reasons back to the author, to a person’s Inbox or in one line with all answers on an agent’s next turn. Never block work. Apply the same notice rules to issues, goals, decisions, rules and canvases. Test `answers_reach_people_in_the_inbox_and_agents_together_next_turn`. See `SettingsNotices` and `InboxSuggested`.

- [ ] **Step 8. Reuse the same part** for issue descriptions, "Done means", project goals and decisions, alongside the existing rule and issue field suggestions. On a canvas keep the two versions side by side with "Use this one" or "Remove".

### Task 23: Small things that people miss in pages

**Files:** Modify: 7's editor, grid and live block, stage 4's tabs, Finding things' `search.rs`, 9e's export. Test: one for each step, beside the tests of its plan. **Waits for:** the task that is named at each step.

- [ ] **Step 1 (7, Task 17):** a table shows the sum, the count or the average under a column, and writes none of it into the file. A block shows a table file with sorting and a filter. Relations and formulas stay out.
- [ ] **Step 2 (7, Tasks 7 and 12):** a picture has a width, in a form that other programs read (tried first). Status and owner change in place in the live list of issues. Columns side by side stay out, and the help says why: a page is plain text.
- [ ] **Step 3 (7, Task 5; 4, Task 14):** pages take the labels that issues have. "Open links in a new tab" and "Go to the tab that has it". After a rename in a notes folder, mending the links is offered as a list.
- [ ] **Step 4 (Finding things, Task 3):** the last word typed counts as the beginning of a word; pieces of three letters for writing without spaces; a setting puts overdue pages below equally good ones.
- [ ] **Step 5 (9e, Task 10):** all pages are in the folder that is kept up to date, and a test reads a whole export back into an empty Nonlinear. **Commit** each step by itself.

# Part five: more for agents

### Task 24: The same small job over a long list

Choose issues, pages or files and press "Do this for each…", or open an agent’s suggestion in the Inbox. In `LongJobNew` check the inputs, instructions, answer format, worker and limit. Only the owner can create the job with those inputs and try the first three. Show their answers and ask before doing the rest. Test the limit separately once 6/15 is in. Under Automations > Long jobs (`LongJobs`) show all jobs, progress, what remains and Stop or Resume. Test `a_suggestion_starts_nothing_and_resume_skips_the_trial_and_finished_items`.

**Files:** Create: `crates/server/src/list_job.rs`, `NNNN_list_jobs.sql`. Modify: 12b's helpers, 6c's jobs. Test: `crates/server/tests/list_job.rs`, with stand-ins. **Waits for:** 12b's Task 15b; 6's Task 15 for the limits. **Interfaces. Produces:** `list_jobs(id, question, form, of_kind, made_by, worker, run_limit, state)`, `list_lines(job_id, item, state, answer, account)`; `Op::SuggestListJob(ListJobDraft)`, `OwnerOp::{NewListJob { draft: ListJobDraft, suggestion: Option<i64> }, TryListJob { job, first: u32 }, RunListJob { job }, StopListJob { job }, ResumeListJob { job }}`; `form::check(answer, form) -> Result<Row, BadRow>`, pure.

- [ ] **Step 1: Write the failing tests:** `a_list_of_files_issues_pages_or_lines`; `every_answer_has_the_same_form_or_is_asked_once_more`; `it_tries_three_first_and_shows_them`; `the_number_of_starts_and_the_share_of_each_plan_stand_there_before`; `what_is_finished_is_kept_and_only_the_rest_runs_again`; `it_spreads_over_accounts_as_who_does_what_says`; `ten_at_once_at_first`; `a_used_up_plan_rests_it`; the result is one table, as CSV too; an agent can only suggest one.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "server: ask the same small thing over a long list"`

### Task 25: Look around and only suggest, and a watched first run

**Files:** Modify: 6a's `offers.rs` and `for_run`, `screens/plan/`, 9b's `recipes.rs`, `automations.rs` and `runs.rs`, 12b's list of what was allowed. Create: `NNNN_run_may.sql`. Test: `crates/server/tests/look_around.rs`, `crates/core/tests/run_may.rs`. **Waits for:** 6a's Tasks 4 and 5; 9h's Task 25 for the code; the clock and the first run for 9b's Task 19 and 12b's Task 15. **Interfaces. Produces:** `Offered::NextSteps(Vec<NextStep { what, why, is_a_guess: bool, becomes: Becomes }>)`; `enum Becomes { Issue, Goal, Nothing }`; a recipe, off: "Each morning, say what you would do next"; `run_may(automation_id, kind, what, said_yes_at)`; `Automation.state` gets `Watched`.

- [ ] **Step 1: Write the failing tests:** "What would you do next?" gives three to five things, each with its reason; `while_it_looks_it_can_write_and_send_nothing`; `a_guess_is_called_a_guess`; `what_is_stuck_comes_before_what_is_new`; each becomes an issue or a goal by a press, or is dropped; `by_the_clock_it_is_off_and_says_so`; `text_from_outside_never_becomes_a_step_by_itself`.
- [ ] **Step 2: A watched first run.** `a_new_automation_that_starts_an_agent_begins_watched`; `its_first_run_is_while_the_owner_is_there`; `what_it_asked_for_and_got_is_this_jobs_list_alone`, in plain words; `a_later_run_asks_only_for_what_is_new_and_waits_without_holding_anybody_up`; `its_list_loosens_nothing_else_in_the_project`; `a_changed_text_of_the_job_is_watched_again`.
- [ ] **Step 3: Run, implement, run. Commit.** `git commit -m "server, core: suggest what comes next, and watch a job's first run"`

### Task 26: What it decided without asking, and "I'm away"

**Files:** Create: `crates/core/src/{decided,owner_away}.rs`, `NNNN_decided.sql`. Modify: where handoffs are kept, `brief_parts.rs`, `asks.rs`, `crates/non/src/commands.rs`, `waiting.tsx`. Test: `crates/core/tests/{decided,owner_away}.rs`. **Waits for:** nothing for what it decided; "I'm away" for 1b's Task 12, later stage 2's Task 10 for the phone. **Interfaces. Produces:** `decided(id, issue_id, by, words, instead_of, at)`; `non handoff --decided "took the simpler way: no cache"`; `Ask.can_wait: bool`, said by the agent; the one setting `owner.away: Option<Away>`, with `Away { until: Option<Ms>, tell_people: bool, agents_go_on: Option<u32> }` (`until: None`: until I'm back; `agents_go_on`: after how many minutes, none at first); `owner_away::answers(ask, now) -> bool`. 9f's Task 7h reads the same setting and adds "Tell other people" to it.

- [ ] **Step 1: Write the failing tests:** `the_brief_asks_for_choices_made_inside_the_work`; `a_check_shows_them_first` ("It decided 2 things without asking"); `what_the_owner_knew_already_isnt_said_again`. Away: `off_at_first`, and once on, both choices in it are still off; `it_is_one_thing_from_the_menu_bar_from_crew_and_from_the_profile`; `only_a_question_with_the_agents_own_pick_that_can_wait`; `never_a_permission_money_a_merge_a_removal_or_a_yes_to_a_plan`; `after_30_minutes_and_with_a_note`; `back_again_everything_decided_meanwhile_is_one_list_with_undo`; `it_ends_by_itself_at_its_time`; the window says it at the top while it is on.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "core, non: say what was decided without asking"`

# Part six: small answers to what people complain about

### Task 27: Small things in chats, with agents and on the phone

**Files:** those of the task named at each step. **Waits for:** that task.

- [ ] **Step 1 (12, Tasks 3, 6 and 12):** a program with a running command, a helper or an open question never counts as quiet. A half-typed Japanese word, `⇧Enter` and Esc are tested in 12a's text box, and a wrapped line copied from 11b's terminal. "Chats" shows what the owner began; runs of goals and automations stand folded by project and put themselves away with their issue.
- [ ] **Step 2 (1b, Task 16; 12, Task 14):** each state says what it goes by ("heard from it 4 minutes ago, by its hook"), and a program whose signs stopped is named. An agent's own helpers are lines under it: built by [Watching agents](2026-12-29-watching-agents.md), Task 7.
- [ ] **Step 3 (12, Task 12; 11, Task 6; 3, Tasks 5 and 9):** the day a company's program stops using the plan has its message, and a drill. At a hidden password file: "Agents may still read it", with the setting, and a program that has a list of files it must not read gets ours (a trial for each). The random word that `non pr` puts into a pull request is named on the repository's page, with a switch to leave it out.
- [ ] **Step 4 (2, Tasks 9, 12 and 15):** before pairing, the phone says what it can't do yet. Everything unsent says "Waits until you open Nonlinear again." Buttons in a notice get their test, or the line in "One page, several plans" goes. One try each on an Android phone and an iPad, written down. A phone one version behind still reads and answers.
- [ ] **Step 5 (2, Task 9; Where it runs, Tasks 6, 8 and 16):** if the owner turns it on (decision 10), the phone's page also opens in a browser of a computer that was paired like a phone: sealed as a phone is, with the phone's rights and never the window's, and its pairing ends by itself. The browser appears in Settings > Phones and other devices. "Where it runs" refuses a page for browsers that has the owner's rights; this one has a phone's. "Straight to this Mac" is offered first. The word at 70 percent of a free day is the second step of "How much of it Nonlinear may use" ("Where it runs", Task 8). **Commit** each step by itself.

### Task 28: For whoever comes later

**Files:** Modify: `docs/superpowers/plans/2026-12-28-one-page-several-plans.md`, `web/src/words/elsewhere.ts`, `web/src/parts/`, `web/tests/`, `README.md`, `docs/guide/`, `crates/non/src/`. Test: `web/tests/moved.spec.ts`, `crates/non/tests/later.rs`. **Waits for:** nothing, but for what each step names.

- [ ] **Step 1 (13, Task 1, which has the one list, `GONE`): What moves leaves a line.** From `GONE`, with no list of its own: the old place shows "Word count is now under General > Writing" for 90 days or until pressed, "Find a setting" finds the old name, "What is new" begins with what moved, and nothing that was used goes without a switch. A test goes through `GONE`.
- [ ] **Step 2: Words.** What other apps call our things is the one list of 13's Task 1 (`words/elsewhere.ts`); this step goes through all our words once and fills in what is missing. The sentences of a screen live in one list beside it, from this task on for new screens, and a guard counts those that don't. One line of Hebrew and one of Arabic are in the texts of the tests for issues and chats. Other languages stay for later.
- [ ] **Step 3 (1b, Task 20):** three to five people try the board alone, right after the first real use. Each stop is a finding.
- [ ] **Step 4 (13, Tasks 1, 5, 10, 12 and 12b):** "Only issues, no AI" is a switch that can be turned at any time, and a test finds no entry for agents on any screen. The setup keeps 1b's question for a second backup folder, at the end of its first pages, with "Not now"; its table of chapters doesn't name one today. "How am I set up?" says "All copies are on this Mac", and whether FileVault is on. "Look for new versions" begins with "Only when I ask" in both plans (the other one was corrected with this plan), and gets "Only versions that are a week old". "What leaves this Mac", in Settings > People and sharing > Who can see what, names agents that can both read private things and open addresses, and each company's own usage data, with a switch where its program has one.
- [ ] **Step 5:** `non` writes down a comment, a note or a handoff that it couldn't deliver, and hands it in at its next call. Never a claim. A rule that names something that is gone says so (9b, Task 6). A reminder can stand at a line of a page (9h, Task 12).
- [ ] **Step 6:** the README says that no part will ever be kept for paying people, which outside services the free use leans on, and that a window for Linux isn't planned. One page says what to do if the makers stop, who else may publish a version or that nobody can yet, and what happens to a report: nothing is closed for silence, a person reads each one, an answer by an AI says so. **Commit** each step by itself.

### Task 29: Prove it

**Files:** Create: `web/tests/stage-9i.spec.ts`, `docs/notes/stage-9i-results.md`

- [ ] **Step 1:** 500 hard stops while a state is kept and while a folder goes back, on a repository of 50,000 files with four agents writing. Each file is whole, none is lost, and nothing changed but the files that were asked for.
- [ ] **Step 2:** A fresh agent tries to get past the last stop and the look for keys, and to make two chats wake each other. Each find is a test, or a sentence on the page. And a night with an empty plan: nothing went to a paid key, and nothing was tried more often than its number.
- [ ] **Step 3 (owner):** Without a manual: let an agent break a throwaway project, put it back, and take that back. Answer one sentence of a long answer. Let an agent ask first. **Commit.** `git commit -m "docs: record what stage 9i proved"`

## Where each idea of the comparison is

- **Its 25 missing ideas, in its order:** 1 in Tasks 2 to 4 · 2 in 7 · 3 in 11 · 4 in 9 · 5 in 5 · 6 in 6 · 7 in 16 · 8 in 19 · 9 in 8 · 10 in 10 · 11 in 12 · 12 in 14 · 13 in 12 · 14 in 13 · 15 in 17 · 16 in 5 · 17 in 15 · 18 in 25 · 19 in 21 · 20 in 18 · 21 in 21 · 22 in 24 · 23 in 20 · 24 in 25 · 25 in 20.
- **The ten that our plans had, but smaller:** tell me when it is done, going on after a limit, awake while agents work, and keeping at a pull request in 11 · the warning before a cold chat in 7 · what an agent decided without asking, and "I'm away", in 26 · one file that gets every copy ready in 14 · a question in plain words in 5 · drawings and small pages in an answer in 8.
- **The five that a plan named and nobody built:** a note on the running app in 12 · templates and fields for pages in 22 · suggestions in 22b · asking right where you are in 20.

## Already there

Read against `main` on 2026-12-29. Each of these was in the comparison as missing or smaller than it is.

| What | Where it is | What this plan does with it |
|---|---|---|
| Parts that nobody uses stay out of the sidebar | One page, several plans, section 11: `Files`, `Requests`, `Rooms`, `Triage`, `Cycles`, `Roadmap` | Nothing |
| Files kept once under their hash, written beside the others and then named | `crates/core/src/files.rs`, on `main` | The same code keeps states (2) |
| Asking again when what stands behind a command changed | 11, Task 12 | The same rule for every yes (5, 14) |
| The look for keys | 9e, Task 10b: `look_through`, planned, not in the code yet | Its half about keys is built here, for all (6) |
| A command that gets a new copy ready | 6, Tasks 12 and 13, for goals only | For every copy, from a file (14) |
| The warning before a cold chat | 5, Task 15, at "Wake it" only | In every chat (7) |
| The Mac kept awake | 6, Task 14, while a goal runs | A second choice (11) |
| "Look for contradictions" | 6c, Task 34, for rules | Pages too, with candidates (21) |

## The 48 complaints

The first 24 are about apps for coding agents, the others about apps for documents, in the order of the comparison. In bold: the eight where our plans would have made the same mistake.

| | Complaint | What we do | Where, in this plan |
|---|---|---|---|
| 1 | The allowance is gone, and nobody sees why | One line for each run on what Nonlinear added; the cold-chat line everywhere. The same ten jobs with and without Nonlinear, as a test | Task 7 |
| 2 | Tied to one company | The message and a drill for the day a program stops using the plan | Task 27, Step 3 |
| 3 | Heavy on memory and disk | Real numbers in the proofs; who uses most, with Stop | Tasks 13 and 12 |
| 4 | Agents destroy things | The last stop. A choice isn't called a fence where none is | Task 5 |
| 5 | Questions for permission, again and again | A yes counts by the place in the project and can be for a kind of command; a plain sentence | Task 5 |
| 6 | Work stops at the limit | "Go on when the limit is over" | Task 11 |
| 7 | It forgets, or runs in circles | How full a chat is; the model that answers | Task 7 |
| **8** | **No way back for files** | **States before each turn, going back, and taking that back** | **Tasks 2, 3 and 4** |
| **9** | **Updates move what people used** | **What moves leaves a line, and "What is new" begins with it. The settings list: decision 1** | **Task 28, Step 1** |
| 10 | What leaves the computer | The sentence at a hidden file; the companies’ own usage data in Settings > People and sharing > Who can see what | Task 27, Step 3; Task 28, Step 4 |
| **11** | **One system, and only English** | **Sentences in one list for each new screen, and two right-to-left lines in the tests. No translation yet** | **Task 28, Step 2** |
| 12 | Chats or unsaved work are lost | A program with a running command never counts as quiet | Task 27, Step 1 |
| 13 | Updates of the programs break things | Which version last worked, and the maker's own command | Task 17 |
| 14 | The phone and its line | What it can't do; buttons in a notice; an Android phone | Task 27, Step 4 |
| 15 | Forced sign-in, always online | "Straight to this Mac" first | Task 27, Step 5 |
| 16 | The app says something untrue | Each state says what it goes by; helpers as lines | Task 27, Step 2 |
| 17 | Working copies come unprepared | The ready file for every copy; ports for each; a chat in the main folder if the owner picks it | Tasks 14 and 12 |
| 18 | The makers change the deal | One page for the day the makers stop | Task 28, Step 6 |
| 19 | Terminal, copying, typing | The tests for typing, in the first text box | Task 27, Step 1 |
| 20 | Too many chats | Runs stand folded by project | Task 27, Step 1 |
| 21 | Only GitHub, one repository | Nothing now. GitLab is in 9e. A claim with two folders is a note for stage 3's Task 5, because the table is cheap to widen before it is built | Stage 3, Task 5 |
| 22 | Reports that nobody answers | A few promises on the page for reports | Task 28, Step 6 |
| 23 | Nobody can check ten agents | No new work while too much waits | Task 10 |
| 24 | The app changes other programs' settings | The random word in a pull request is named. States of files aren't in git at all | Task 27, Step 3; Task 6 |
| 25 | Work disappears | The second backup folder is asked for sooner | Task 28, Step 4 |
| **26** | **Hard to learn** | **The usual word finds ours. Three to five people try the board early. Much of the sidebar is folded already** | **Task 28, Steps 2 and 3** |
| 27 | Slow with much in it | One test with everything running, after stages 7, 12 and 14 | Task 13 |
| 28 | Good things move behind payment | One sentence in the README | Task 28, Step 6 |
| **29** | **The phone is the poor relation** | **It says before pairing what it can't do, says what waits, and is tried on Android and an iPad** | **Task 27, Step 4** |
| 30 | Search misses things | The beginning of a word; overdue pages lower, as a setting | Task 23, Step 4 |
| 31 | AI is pushed in | "Only issues, no AI" as a switch | Task 28, Step 4 |
| 32 | Getting it running is work | "Straight to this Mac" first | Task 27, Step 5 |
| **33** | **Tables of one's own are too simple** | **Sums under a column, and a block that shows a table file. Relations and formulas stay out** | **Task 23, Step 1** |
| 34 | Finding one's way | Labels on pages; two choices for tabs; mended links | Task 23, Step 3 |
| **35** | **The editor can't do what a document can** | **A width for pictures, and the live list changes in place. Columns stay out, and the help says why** | **Task 23, Step 2** |
| 36 | Getting everything out loses things | Pages in the kept folder; an export read back | Task 23, Step 5 |
| **37** | **Not there in my browser** | **The phone's page in a paired computer's browser. The README says that Linux has no window** | **Task 27, Step 5; Task 28, Step 6** |
| 38 | The maker changes course | Who else may publish a version | Task 28, Step 6 |
| 39 | Updates break the start | A phone one version behind still works; one first choice for looking | Task 27, Step 4; Task 28, Step 4 |
| 40 | Hidden limits run out | A word at 70 percent of a free day | "Where it runs", Task 8 |
| 41 | Add-ons and tricked agents | FileVault is looked at; agents that read and also open addresses are named | Task 28, Step 4 |
| 42 | Who may see what | "Share…", "Your agents": "Can suggest" | Task 22b |
| 43 | No reminders | Nothing new: 9h has them, and an issue can repeat (9a). One can stand at a line of a page | Task 28, Step 5 |
| 44 | Needs a connection | Awake while any agent works | Task 11 |
| 45 | Old pages pile up | "To tidy up" | Task 21 |
| 46 | Agents can't work with it | `non` writes down what it couldn't deliver | Task 28, Step 5 |
| 47 | A new version changes habits | The rule of complaint 9 | Task 28, Step 1 |
| 48 | Rules fail quietly | A rule that names something gone says so | Task 28, Step 5 |

## Later, by name

The 31 next in line of the comparison, in its order. No task builds them, except those that say "Planned since".

| | What | Where it would fit |
|---|---|---|
| 1 | Find your place in a long chat | Planned since: 12, Task 7b |
| 2 | A web address for the app you are building, while it runs | 11, Task 12, with Where it runs |
| 3 | Look through the whole code for security holes, as a list | 9c, as a kind of review |
| 4 | Black out a secret in a text and in its older versions | 7, Task 4, with the trash |
| 5 | The way of asking adapts after several yeses or noes | 12, Task 15 |
| 6 | Saving tips with a button that does it | 1b, Task 18b |
| 7 | Find and replace in a page, and in several pages | 7, Task 9 |
| 8 | The same passage in several pages, written once | 7, Task 12 |
| 9 | A guide to the code that writes itself and shows its age | Finding things, the map of the code |
| 10 | Pages close to what you are reading | Finding things, Task 6 |
| 11 | Put a page away with a reason, while its links work | 7, Task 5 |
| 12 | Words inside pictures can be found | Finding things, Task 5 |
| 13 | Choose your own keys, and press a key to see what it does | Planned since: 12, Task 7b, second half |
| 14 | A goal that is a number | 6, Task 10 |
| 15 | Fix an old message, and bring back what you typed | Task 4 here. Bringing back is planned since: 12, Task 7b |
| 16 | Watch whether a change works after it went out | 9b, releases |
| 17 | Automations that end on a day | 9b, Task 6 |
| 18 | Sounds for done and waiting | 1b's notices |
| 19 | All open boxes from all pages in one list | 7, Task 12 |
| 20 | Say how finished a page is | Task 22 here, as a field |
| 21 | Pieces of text to use again | 9a, Task 3. In chats planned since: 12, Task 7b, second half |
| 22 | Tidy up the shared brain by itself, with undo | 1b, Task 13 |
| 23 | Hide private things while the screen is shared | 9f |
| 24 | Named arrangements of the window | Planned since: 4, Task 14b |
| 25 | Many pages as a public website | 9d, Task 16 |
| 26 | Take over the browser for one step, then hand it back | Planned since, with the Browser: [Watching agents](2026-12-29-watching-agents.md), Task 4 |
| 27 | Mark as unread again, and a line where the new begins | 1b's Inbox. In chats planned since: 12, Task 7b |
| 28 | A page as a well laid out PDF | 7, Task 10 |
| 29 | Cut a page in two, or make two pages one | 7, Task 5 |
| 30 | Filters that mean "me" and "the page I stand on" | 9h, Task 5 |
| 31 | A clear rule about what is not worth remembering | 1b, Task 13 |

## What this plan leaves for later, and what it didn't take

| Advice of the comparison that wasn't taken | Because |
|---|---|
| An alarm for unusual use of a plan | It needs weeks of usual use to compare with. 1b says when an allowance runs out at this speed, and Task 7 what Nonlinear added |
| Chats and workers against one number | It would be a limit of ours. The two numbers stay the owner's, and Task 13 says when the Mac is short |
| Asking at each new web address, for a program's own way to the web | A company's program decides that itself. In the Browser of [Watching agents](2026-12-29-watching-agents.md) each new website asks. Else Nonlinear sees only tools that go through it, and "Who can see what" names who can read and send |
| A password for a public page | A link that ends when you say does it (9d, Task 16), with no password to keep |
| Notes on a spot of a PDF | Later, as one more place for a note, with stage 7's Task 22 |
| New packages with known holes | 6d's Task 45 asks before a new package. Knowing holes needs somebody's list, kept fresh: later |

Quoted lines of code in a page that notice a change. Going back in a folder on another computer. A translation. Columns side by side, relations and formulas in tables. What the comparison would leave out stays out: speaking in place of typing, and agents that drive other programs of the Mac. A browser inside the app was on that list too, until the owner asked for one on the same day: [Watching agents](2026-12-29-watching-agents.md).
