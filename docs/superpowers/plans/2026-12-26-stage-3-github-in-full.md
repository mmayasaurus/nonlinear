# Stage 3: GitHub in full. Short Design and Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each card says truthfully how its pull request stands, work counts as done only with real check results, finished worktrees can go without losing anything, and an existing team can move over from Linear for real.

**Architecture:** One queue asks GitHub through `gh`, one question for each repository each minute, and hands plain facts to the core. The core alone decides what "clean" and "proven" mean. Every git command, the app's and `non`'s, is on a closed list. The real move uses 1c's fetching and translating, into a team that nobody sees until it is complete.

**Tech Stack:** Rust, the Mac's own `gh` and `git`, GitHub's GraphQL and REST APIs, the window as in 1b. **No new library.**

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, sections 2.1, 2.6, 2.7, 2.9, 2.12 ("Switching for real"), 2.13 (3) and 2.15. Read it with this plan, with 1b (Tasks 4, 6, 10, 12, 17, 18) and all of 1c.

**Checked on 2026-12-26** against the code of that evening, with the branches that weren't merged yet, and against GitHub: its pages, its public schema, and real answers about this repository (reading, REST only). What that changed is worked in below. No GraphQL answer has been seen yet, so Task 1 begins with one.

**In plain words, for the owner:** a pull request is a finished piece of work that waits on GitHub to be added to the project. After this stage each card shows whether its automatic checks passed, how many review comments are open, and whether it clashes with other work. Only when all of that is fine does it say "Clean, ready to merge". Your agents do the merging; Nonlinear tells you the truth about it. It also lists the finished working copies on your Mac and clears away those you tick. One that holds something that isn't safe elsewhere stays, unless you look at what is only there and say "Take it away anyway"; then it goes into the Mac's Trash. And when you say so, one of your projects moves over from Linear, with a rehearsal first and a way back.

## The short design

**What you get.** On each card: checks ("5 of 6 passed"), open review threads, "changes requested", conflicts, preview links, and one verdict. Small work becomes Done by itself when it merges with passed checks; everything else gets the result as evidence and still waits for its check. Warnings when two pull requests really change the same files. `non start TST-12` claims an issue and makes its branch and worktree, and `non pr` opens the pull request. A page of worktrees: what can go, what can't, and why. GitHub issues in step with yours, where you want it. The move from Linear, one team at a time.

### How it works, and what was chosen

**1. Asking GitHub.** A signed-in person has 5,000 points an hour for GraphQL (one question can ask for many things) and, apart from that, 5,000 requests an hour for REST (one address for each thing). Your agents' own `gh` uses the same allowance. For 10 repositories with 30 open pull requests each, every minute:

| Way | Cost | |
|---|---|---|
| REST, each thing by itself: pull request, checks, statuses, reviews | 10 + 300 × 4 = 1,210 requests a minute. Unchanged answers are free on the hourly limit, but there is a second one of 900 points a minute, and its page doesn't free them from that. And REST's answers for pull requests don't say whether a thread is resolved (seen) | No |
| **One GraphQL question for each repository** | By GitHub's formula 3 lists + 30 pull requests × 4 lists = 123, divided by 100 and rounded: **1 point**. So 10 a minute, **600 an hour, 12 %**. With 50 on a page it would be 2 points | **Pick** |
| One question for all repositories | 1,230 / 100 = 12 points. Dearer, since nothing is rounded down, and GitHub stops a question after 10 seconds, which would hit all of them | No |
| `gh event listen`, new in `gh` 2.105 (November 2026) | Nearly free, but a preview for enabled accounts, one subscription for each pull request, a limited number of them, and no event for a resolved thread or a new pull request | Later |

Read on 2026-12-26 at `docs.github.com` ("Rate limits and query limits for the GraphQL API", "Rate limits for the REST API", "Best practices for using the REST API", the public schema) and `cli.github.com/manual/gh_event_listen`. Conditional requests ("only if it changed") are described for REST only, so they are used for the one thing that goes by REST all the time: the files of a pull request. **GitHub issues go by GraphQL too.** To REST every pull request is an issue as well: of the 30 issues of this repository that changed last, all 30 were pull requests. GraphQL's list has real issues only, for 1 point.

**A `gh` that hangs is never ended in a hurry.** By its manual `gh` renews a sign-in that expires by itself, and whoever ends it in that moment can lose the sign-in. So after 20 seconds it counts as "no answer" and may go on alone. No other one starts meanwhile, and only after 10 minutes is it asked to end.

**2. "Clean"** is four things, and each has three answers: fine, not fine, **not known**. Not known is never shown as fine. Nor is "none" shown as "running": where a repository uses only GitHub Actions, REST's one word for the statuses is `pending` although there are none (seen). GitHub works conflicts out in the background and says `UNKNOWN` meanwhile. Results belong to one commit (one saved step of the work). A clean verdict needs two clean looks at the same commit at least 45 seconds apart, because right after a push a quick check can pass before the slow ones have even appeared.

**3. Clearing worktrees away.** A worktree is a separate copy of the code for one piece of work. Git's own command refuses if there are changed or new files. But by its source it doesn't look at files that the repository ignores: a `.env`, a local database, notes, even another worktree inside. They would be gone. Three ways: *trust git's refusal* (loses such files without a word); *move the folder aside for 14 days first* (safe for 14 days, but frees no space, which is the point); **ten conditions of our own, then git's command, never by force** *(pick)*. Its cost is that some finished worktrees stay, with the reason beside them. The branch always stays, and so does a note with "Bring it back".

**4. GitHub issues:** *Off* (as it starts), *From GitHub*, or *Both ways*, for each repository. Both ways publishes in the owner's name, so only what somebody marks "Also on GitHub" goes out. Linear's own sync sends every new issue out. That is less work, but a private sentence in a public repository can't be taken back.

**5. Who may move your issues.** In a public repository anybody can open a pull request from a copy of it (a fork) and write `Fixes TST-12` into it. So one from a copy is tied to the issue and marked "From outside", and moves nothing until somebody who may write there has merged it. All your agents push into the repository itself, so for them nothing changes.

**Two boards on one repository** can both have a team TST, and somebody else's `tst-12` must not finish your TST-12. So a pull request also has to show whose it is: it was opened by your own account at GitHub, by somebody on your list "People you trust", or by a program that you ticked for this repository; and if it names another board (`non pr` puts a random word of this board into the text, where GitHub doesn't show it), it isn't yours. **Who opened it decides; the word can only take one out.** A word that a stranger copies gains nothing, because their account isn't on the list. One without a word, such as one that you opened by hand, counts if its account does. Any other one stands at the issue as "From somebody else" and moves nothing. A setting for each repository says "Everybody's who may push there" instead.

**6. The old command on the day of the move.** Agents and scripts use it everywhere. *Telling every agent to use `non`:* some won't, and two boards would hand out the same issue. *Replacing it with `non`:* teams that haven't moved lose their tracker. **A small switch in its place** *(pick)*: for a moved team it calls `non`, for all others the old command, unchanged. One file of the owner's is changed, shown first, and put back byte for byte. If Nonlinear is closed, the switch never leads a moved team back to Linear.

**7. How a team enters the real database.** Not by swapping the file, because other teams work on meanwhile, and not in one long change, because that would hold everybody up. It arrives in small batches and is **invisible** until the report says that nothing is missing. One short change then makes it live.

### What the owner said yes to (2026-12-26, the drawings in `docs/mockups/github.py`)

| Drawn | What it needs | Where it is kept |
|---|---|---|
| **Who may merge** (`MergeWho`, `PullMerge`): the agent that has the issue, as soon as it is clean (as it starts); that agent after the owner's yes; or only the owner. Also how the work goes in, and what counts if a repository has no checks | From GitHub: `mergeCommitAllowed`, `squashMergeAllowed`; once after a merge `mergeCommit { oid parents { totalCount } }` (2: every step stays, 1: squashed) | `teams.merge_rules`, as JSON like `proof_rules`. A yes is for one commit: `merge_yes(pull_id, commit_id, at)` |
| **Comments to answer** (`PullThreads`): where, who began it and when, who wrote last and when. Never what it says | On each open thread its first and its last comment: `author { __typename login }`, `createdAt`, `url`; and `viewer { login }` | In memory, with the look |
| **What each check is for** (`PullIssue`): one plain sentence, written once by an agent; the owner can change it. And how long each check took | `contexts(first: 100)`: a check's `name`, `status`, `conclusion`, `startedAt`, `completedAt`, `permalink`; a status has only `context`, `state`, `createdAt`, so it shows no length | `check_words(repo_id, name, words, author, at, PRIMARY KEY(repo_id, name))` |
| **Who goes first** at the same files (`PullSame`): both are told and go on, and the owner can say who goes first. The other one is blocked until that pull request is merged | Nothing more than the files | The relation `blocks` that is there, and `goes_first(from_id, to_id, pull_id, at)`, so that Nonlinear takes away only what it made |
| **Giving an issue to an agent** (`StartIssue`, `StartDone`): claim, branch and folder are named before the yes. The agent makes the last two itself, with `non start` | `isPrivate`, and the folder of the repository on this Mac | `claims.folder`, `claims.branch` |
| **The hourly limit** (`GitHubLimit`): how much Nonlinear used and how much is left | `rateLimit { cost remaining resetAt }` in each question. Nonlinear adds up its own costs until the reset; the rest was somebody else | In memory |
| Finished worktrees are the fourth tab of "Crew and accounts" (`Worktrees`) | | |

**Updated on 2026-12-28 (see [One page, several plans](2026-12-28-one-page-several-plans.md)):** Nonlinear never merges by itself outside of a goal; in a goal it merges by itself only where the owner turned that on for that repository (so `MergeWho` states the rule outside a goal). Who may mark something `"Also on GitHub"` stays a choice for each repository, as drawn in `RepoBoth`: `"Only me"` at first, or `"My agents too"`. `Worktrees` moves into the grouped left list under **Tools** once Crew and accounts passes six sections (waits for the owner). `TeamProof` keeps three levels, with GitHub checks counted under `Checks` and `"Who checks an agent's work"` stands beside them.

**What GitHub can't say as it is drawn.** These drawings change by a few words, in Task 1:

1. *The name of an agent at a comment* (who began it, who answered). All agents write with the owner's sign-in, so GitHub has one name for all of them and for the owner. The page says "Answered 3 min ago from your account". A program shows as "A review program" (`Bot`), anybody else with their name on GitHub, as outside text. Who *takes care* of it is known, because that is who has the issue.
2. *"In `sync.rs`" at a conflict.* GitHub says only that there is one. So the line goes without the file.
3. *"Tells you if one didn't keep to them."* It can tell a merge that wasn't clean, that had no yes for that commit, or that went in the other way. It can't tell who merged: that is always the owner's account. So with "Only me" the inbox asks: "Pull request 33 was merged from your account. Was that you?"
4. *"Only a rule on GitHub itself can" stop an agent.* It can hold everybody back until the checks passed and the comments are settled, if "Do not allow bypassing the above settings" is ticked, because the owner's account may otherwise pass. It can't let the owner through and stop the agents, while they share an account. **In a private repository such a rule needs GitHub Pro, which costs money** (GitHub's page "GitHub's plans"); in a public one it is free. The page behind "Show me how" says all of that.
5. *"Your agents 4,210".* It is what was used and wasn't Nonlinear: agents, and every other program with the owner's sign-in. The bar is GraphQL's 5,000. REST has 5,000 of its own, and is named only when that one runs out first.

### What can be set

The first choice is in bold. Rights are in sight, on or off; the rest is folded under "More options".

| Setting | Choices | What can go wrong | Where, and which task |
|---|---|---|---|
| People you trust | **Nobody** / these names on GitHub / everybody who may push there. For them work goes on as if you had let it in | "Their words can lead your agents. Whoever takes over their account can do that too." | Team, GitHub, at each repository, in sight. Task 4 makes the list, because its pull requests go by it first; Task 8 lets issues from GitHub go by it, too, and Task 9 has the page. 9a, 9b, 9c, 9e and 9f only read it |
| Whose pull requests count here | **Mine, those of people I trust, and programs I ticked** / Everybody's who may push there | "Another board with the same team letters can then finish your issues." | The same place, in sight. Task 4 |
| Who may merge, how the work goes in, and what counts without checks | As drawn (`MergeWho`) | As drawn | Team, GitHub, "Merging". Task 2 |
| The branch after a merge | **Stays** / Goes | "Somebody who still works on that branch has to begin a new one." | At the repository, folded: one answer for each, also if two teams use it. "Goes" is only for a branch that one of your agents made for that issue, and only at GitHub. A branch on your Mac stays. Task 5: whoever merges by `non merge` takes it away afterwards, by a call of its own, if nobody else builds on it. Stages 6 and 9c do the same |
| In public repositories | **Only the number** / Also the title | "Everybody can read it." | At each repository, in sight. Task 5 |
| Finished worktrees | **I tick them** / Those that can go, go by themselves | "Files that git ignores and that no rule here knows are gone then." | Crew and accounts, Worktrees, in sight. Task 7 |
| A worktree counts as quiet after | **24 hours** / another number / It doesn't matter | "Somebody may still be at work in it." | The same page, folded. Task 6 |
| How much of GitHub's hourly allowance Nonlinear takes | **1,500 of 5,000 points** / another number | "Then less is left for your agents." | GitHub, folded. Task 3 |
| How long it waits for a check that is late | **24 hours** / another number / Until it is there | | The same place, folded. Task 4 |

Two choices stand where they are needed and are saved nowhere: **"Take it away anyway"** at a worktree that stays, with each file and commit that is only there (Task 7), and **"Move anyway"** at each thing that is missing in a move from Linear (Task 11).

**What it won't do.** Merge outside of a goal (in a goal only where turned on for that repository; see [One page, several plans](2026-12-28-one-page-several-plans.md)), resolve a thread, run a check again or write on a pull request. Judge comments that aren't in a thread: the card says "4 other comments, newest 10 minutes ago", and somebody has to read them. Show what a review says: it shows how many threads are open, where, by whom, and a link. Remove a stash (work that git keeps on the side), or a branch or a worktree without a yes of yours, given once or for all. Write anything to Linear, on the way in or back.

## What only the owner can decide

| | Recommendation | If you say nothing |
|---|---|---|
| 1. ~~Small work merges, but the repository has no checks. Is it Done?~~ | Answered with `MergeWho`: it waits for a look, and a team can say that none is fine | |
| 2. What may vanish with a worktree without being asked about? | Only what tools can make again: `node_modules`, `.DS_Store`, and folders with the standard mark for throwaway files (`CACHEDIR.TAG`; Rust's build folder has it). You can add names for each repository | As recommended. Everything else keeps the worktree |
| 3. ~~In a **public** repository, may an issue's title be in the branch and the pull request?~~ | Answered on 2026-12-27: a setting at each repository. At first the branch is `tst-12`, and the agent writes a title for the public. In private ones the title is used | |
| 4. Which repositories sync issues, in which direction? | "From GitHub" for a public project where strangers report things | Off |
| 5. Which team moves first, and when? | The smallest, once Nonlinear has carried its own work for two weeks | Nothing moves |
| 6. ~~May a stranger's pull request, from a copy of a public repository, move your issue to In review?~~ | Answered on 2026-12-27: not at first. It is shown at the issue, marked, and counts only when it is merged. "People you trust" lets it in | |
| 7. Which repositories can be chosen? | All that you may open, also those of an organization | As recommended |
| 8. GitHub has one name for you and all your agents. What stands at a comment? | "From your account". The other way, a line with the agent's name under each of its comments, makes those names public | As recommended |

**A separate yes before it goes live:** each repository that syncs both ways, the switch in place of the old command, and each team's move.

## Global Constraints

Those of 1b and 1c, and:

- **No limit of our own stops the owner** (design 2.1, rule 12). The settings stand under "What can be set", and the task named there tests each choice beside the tests that it lists. A time is an `Option`, and `None` means "Never", "Always" or what the row says.
- **GitHub only through `gh`,** as the owner is signed in. Never `gh auth token`, `gh auth status` or `--verbose`. Taken out of its environment: `GH_TOKEN`, `GITHUB_TOKEN`, `GH_ENTERPRISE_TOKEN`, `GITHUB_ENTERPRISE_TOKEN`, `GH_HOST`, `GH_REPO`, `GH_DEBUG`, `DEBUG`, `GH_FORCE_TTY`, `CLICOLOR_FORCE`. Set: `GH_PROMPT_DISABLED=1`, `GH_NO_UPDATE_NOTIFIER=1`, `GH_TELEMETRY=false`, `NO_COLOR=1`, and `--hostname github.com` with each call. It starts in a folder that is no repository, because it fills in `{owner}` and `{repo}` from the one it stands in. An app opened from the Dock doesn't have the owner's `PATH`, so `gh` is found the way 1b's Task 16 finds programs. The owner's sign-in may do nearly everything on GitHub (`repo`), so our own list of requests is the only wall.
- **Never end `gh` in a hurry,** also not when Nonlinear quits (see 1 above). It runs in a session of its own.
- **Go by the status line that `gh api -i` prints first,** not by its exit code or its words. Unchanged (304) ends with exit 1, and with `--jq` its words are only "unexpected end of JSON input" (seen with 2.96.0).
- **A repository's name is checked before it stands in an address:** `OWNER/NAME`, letters, digits, `-`, `_` and `.` only, and neither part is `.` or `..`. Today a team's list takes any line of text.
- **One call at a time,** and 1 second between two that write. GitHub asks for both.
- **The agents need their share:** Nonlinear takes at most 1,500 points an hour, or what the owner set. What is left is kept by name and reset time together, and the smallest that hasn't passed counts: GitHub was seen giving two counters with one name within a minute. Below 2,000 left, it looks every 5 minutes. Below 500, not at all until the reset, and the cards say how old their facts are. GitHub also allows only 60 seconds of its own working time a minute for GraphQL, so at most 30 seconds of waiting for answers in a minute; what doesn't fit goes first in the next.
- **Two doors lead out to GitHub, no third:** the sync, and `non pr` in the agent's own shell. A test holds every request against a list, as 1c does for Linear.
- **Everything from GitHub is outside text,** also what the owner's account wrote there, since agents share it: titles, branches, check names, paths, labels, logins, environments, issue texts, comments, and `gh`'s own error messages. It is marked as in 1a and never becomes part of a command. Links open only if they begin with `https://`.
- **One thing is removed from the Mac: a worktree, by git, after a yes.** Our code removes no file in a repository. No `prune`, `gc` or `branch -d`, and never `--force`: at "Take it away anyway" the folder goes into the Mac's Trash, and git then only forgets this one worktree.
- **When GitHub was last looked at is no history.** It lives in memory, so after a start everything is "not known" until the first look.
- **What every change in the core needs:** a new kind of event stands in `changes.rs` (`changed_by`), or every window loads everything anew; in `history.rs`, or nobody can read it; and the name of each `Store::write` stands in `CALLS` of `undo_rules.rs`, with whether it can be taken back.
- **Copies stay quiet.** A backup that is looked into, and "Practice", never ask GitHub.
- Oldest git: 2.36, for `git worktree list --porcelain -z`. Oldest `gh`: 2.96.0. Reading by REST was tried with it, GraphQL not yet.

## Review Focus

1. **A push between two looks,** or a quick check that is green before the others exist. Never "Clean". Pinned in Task 2.
2. **A finished worktree with a `.env`, a local database, hidden changes or another worktree inside.** It stays and says why. Pinned in Task 6.
3. **Something changes between the list, the yes and the removal.** That worktree stays, the others go. Pinned in Task 7.
4. **A stranger files an issue with orders for agents.** It waits in Triage, marked, and `non next` offers it to nobody. Pinned in Task 8.
5. **The Mac dies in the middle of the move.** At no moment does the old command let one issue be claimed in both. Other ways into Linear are closed by the owner. Pinned in Tasks 11 and 13.
6. **A stranger's pull request from a copy names your issue,** is opened, closed and opened again. The issue doesn't move. Pinned in 1b's Task 18 and here in Task 4.

## File Structure

```
crates/core/src/       pulls.rs overlaps.rs (grow); ready.rs merged.rs clones.rs github_issues.rs pause.rs arriving.rs
                       migrations/: two files, numbered when they are merged (see the plans' README)
crates/server/src/     github/ queue.rs look.rs issues.rs questions/*.graphql   (1b's github.rs moves here)
                       git.rs (is there: cleans git's environment) grows; worktrees/ judge.rs remove.rs;   moving.rs
crates/linear/src/     since.rs
crates/non/src/        start.rs pull.rs merge.rs old_way.rs
crates/wire/src/       pulls.rs (what 1b's Task 18 begins) merge.rs (how everybody merges)
web/src/               screens/github/ (grows) screens/worktrees/ screens/moving/ parts/pull.tsx
docs/notes/            github-trial.md stage-3-results.md
```

## The walks

Both are built with the page that opens them, in the form of stage 2's Task 10b. If that isn't there yet, the page shows the same steps as one plain list, and `walk_of` says `Owed("3")`. Chapter `Projects`. `Connection` gets `Repository` and `Tracker(TrackerKind)`, whose first kinds are GitHub's issues and, from 1c, Linear.

**`repository`** (Task 9; its first step was built in 1b, Task 18). First: `github` has to work.

| Step | Looked at by | Most likely goes wrong, and what to try first |
|---|---|---|
| 1. Choose the repository from the list, or type its name | GitHub answers for it, with your sign-in | It belongs to an organization that hasn't let this sign-in in. The button opens GitHub's page for that |
| 2. Which team it belongs to, and which branch counts | The choice. The main branch is filled in | |
| 3. Where it lies on this Mac, or "Not on this Mac" | The folder has a repository with this address | The folder of a worktree was picked. The page offers the main one |
| 4. Who may merge | The choice, as in `MergeWho` | |
| 5. Nothing to do: the first look | Its open pull requests are there, with "7 found, 5 with an issue" | None names an issue. The page shows one, and how a branch names its issue |

**`github-issues`** (Task 8). First: `repository`.

| Step | Looked at by | Most likely goes wrong, and what to try first |
|---|---|---|
| 1. "From GitHub" or "Both ways" | GitHub says whether issues are turned on there | They are off in this repository. The button opens its settings |
| 2. *Both ways:* what will be public, by an example | The choice, after the sentence | |
| 3. Take the open ones along, or only new ones | The number of them | Many at once. They wait in Triage and aren't offered to anybody |
| 4. People you trust | The choice. "Nobody" is set | A name is spelled another way there. GitHub is asked, and the page says who it found |
| 5. Nothing to do: the first round | One issue from there is here, or the line "There are none" | GitHub's allowance is used up. The page says until when |

**Taking them away** ends the looking. What came from there stays here, and what is there stays there.

## What can run side by side

```
1 read, try, draw ─┬─ 2 clean ─┬─ 3 asking GitHub ── 8 GitHub issues ─┐
                   │           ├─ 4 what a merge proves               ├─ 9 window ─ 12 prove it ─ 13 first real move
                   │           ├─ 5 files, start, pr (after 1a's 15)   │
                   │           └─ 6 judging worktrees ─ 7 removing ───┘
                   └─ 10 pause and switch ─ 11 the move (needs 1c finished)
```

Up to four builders. 2 comes first and alone, because it changes the tables and what is sent (`crates/wire`). 3, 4 and 6 don't touch each other's files. 5 waits for the hooks, `non run` and the tools for MCP (1a, Tasks 14 and 15), and changes `claims.rs`, which 10 does too: one after the other. 10 can begin at once. 11 needs all of 1c. Tasks 7, 8 and 11 are attacked by a fresh agent before they are merged.

### Task 1: Read, try, draw

**Files:** Create: `docs/notes/github-trial.md`. Modify: `docs/mockups/`. Trial code stays in the scratch folder.

- [ ] **Step 1: Read this plan against the code as it is by then, and correct it.** Above all 1b's Task 18, `Store::done`, `overlaps`, `notice_for`, and 1c's `Choices` and `Store::import`.
- [ ] **Step 2: Save one real answer of each GraphQL question first,** with the names taken out, for the made-up GitHub of the tests. The schema says which fields exist. How they behave has only been read.
- [ ] **Step 3: Try what no documentation says.** Reading only, on a public repository that isn't the owner's; git's rows in throwaway repositories. If a guard on the builder's Mac refuses a command, ask the owner. Don't write it another way.

| Question | If not as hoped |
|---|---|
| Cost and time of Task 3's question? `rateLimit(dryRun: true) { cost nodeCount }` tells the cost. Good: 1 point, under 3 seconds with 30 open | 20 on a page, then the two longest lists only every fifth time |
| ~~How does `gh api -i` end on `304`?~~ Seen: exit 1, the head on stdout, nothing off the allowance, and the `etag` of a list sorted by `updated` was the same 3 minutes later | |
| Does an issue's `updatedAt` move when one of its comments is edited, or removed? | Read the comments of open issues again once an hour |
| Does `gh` 2.96.0 have a sign-in that expires already, or only a newer one? The manual is for 2.108.0 | Nothing changes: it is never ended in a hurry |
| What is `reviewDecision` where no review is required, but one person requests changes? What people write about it differs | `latestOpinionatedReviews`, asked for anyway, decides |
| What does the checks' one-word result say with one skipped, neutral, cancelled or stale? How long is it empty after a push? | Our own count by state decides, never the one word |
| Are a merged pull request's checks still there when its branch is gone, and do late ones arrive? | Ask for the commit: `object(oid:)` |
| Does GraphQL also set off the working out of conflicts, as REST's page says of REST? | One REST request for that pull request |
| Does `git worktree remove` take ignored files, files hidden by `status.showUntrackedFiles=no`, and `assume-unchanged` changes without a word? And commits that only that worktree's log knew? By git 2.51's `builtin/worktree.c`: yes. Does `git -c status.showUntrackedFiles=all` reach the look that git takes itself? | Tasks 6 and 7 stay as they are in any case |
| Does Linear's `updatedAt` filter find an issue when only a comment changed? | Ask for comments by their own `updatedAt` |
| Does GitHub's `merge-async` refuse when somebody pushed after the `sha` that it was given? Does it take both `merge` and `squash`? | Look at the newest commit right before, and say that a push in between can slip in |

- [ ] **Step 4: Draw what is missing.** Twenty drawings are there and approved: how a pull request stands, comments, the same files, giving an issue away, worktrees, GitHub in trouble, who may merge. Change the few words that GitHub can't give (above). Then draw, as in 1b's Task 1: a repository's page with its sync; an issue that is also on GitHub, and a stranger's; the move with its report, the yes and the way back; a pull request from outside; and `TeamProof` anew, because from this stage on "Checks" also means that the checks passed.
- [ ] **Step 5 (owner):** Look at the drawings and answer the decisions that are open.
- [ ] **Step 6: Commit.** `git commit -m "docs: record how GitHub and git behave, and draw stage 3"`

### Task 2: Core: what GitHub said, and "clean"

**Read-only work in #0.** After `saw_pulls`, `Store::saw_checks` takes the repository number and a map of `PullFacts` by pull request number. `crates/core/src/ready.rs` keeps the last look in memory. Each reader checks the head and state. An agent sees live results only through a linked team it can see. Results expire after 10 minutes, twice the slow polling interval. A change of verdict on that head goes into history as `pull.verdict` under `saw_pulls`. No check names or paths go into history. `PullMark.status` and `PullView.status` give the same `PullStatus`, with the reasons and the time. Only the view gets `PullDetails`. The tests are in `crates/core/tests/pulls.rs`.

**Later work.** The persistent settings, check explanations, files and previews below still need a migration. No checks means unknown. The proposed interfaces below describe that later work. Keep the existing observations separate from the facts used to link and move issues.

**Which branch counts.** In 1b only a merge into the repository's main branch finishes an issue. Whoever collects work in another branch first (`develop`) says so here, for each repository: `repos.counts`, the names of the branches that count, the main one if nothing is said.

**Interfaces — Produces:** 1b's `SeenPull` has the title, the text and the branch already. It also gets `by: Option<GitHubUser { id: i64, login: String }>` (who opened it; `None` is "GitHub didn't say" and counts as somebody else), `checks: Option<Checks { passed, running, failed: u32, failed_names: Vec<String> }>`, `threads: Option<Threads { open: u32, more: bool }>`, `changes_asked: Option<bool>`, `conflicts: Option<bool>`, `held_back: Option<HeldBack>`, `other_comments: Option<(u32, Option<Ms>)>`, `changed_files: u32`, `merge: Option<Merge { commit, parents, at }>`. `None` is "not known". 1b has made the tables `repos(id, github_id UNIQUE, name, private, default_branch)`, where a name can come twice because somebody else can take an old one, and `repo_teams(team_id, repo_id, linked_at)`; here `repos` gets `sync` and `branch_after CHECK(branch_after IN ('stays','goes'))`. `teams.merge_rules` is new: `{ who: "agent" | "yes" | "owner", how: "merge" | "squash", no_checks: "look" | "fine" }`, with a `Field::MergeRules` for the edit. `check_words` as above, with `Op::SayWhatFor { repo, check, words }`: an agent fills in only what nobody has said, the owner changes anything. `teams.repos` stays what the owner chose, a list of names, and one repository can belong to two teams. New tables `pull_files(pull_id, path, was)`, `previews(pull_id, name, url, state, at)`. What was seen, when, and at which commit lives in memory (`Store` keeps it, as it keeps `news`), and only what a verdict becomes is an event.

```rust
pub enum HeldBack { NeedsReview, Behind, OtherRule, InTheQueue }        // GitHub's own rules, beside our four: reviewDecision REVIEW_REQUIRED,
                                                                       // mergeStateStatus BEHIND, else BLOCKED; isInMergeQueue
pub enum Ready { Clean, HeldBack(HeldBack), Not(Vec<Why>), NotKnown(Vec<Why>) }     // PullMark in IssueRow gets `ready`
pub enum Why { Draft, ChecksFailed(Vec<String>), ChecksRunning(u32), NoChecks, Threads(u32), ChangesAsked, Conflicts, StillWorkingItOut, SeenOnce, OldNews(Ms) }
impl Store { pub fn ready(&self, team: &str, repo: &str, number: u32) -> Result<Ready, CoreError>; }     // a team can say that no checks are fine
```

- [ ] **Step 1: Write the failing tests:** `clean_needs_all_four_to_be_fine` (each of the 16 combinations); `what_isnt_known_is_never_fine` (UNKNOWN, no checks yet, more threads than were fetched, a look older than 10 minutes); `one_look_is_not_enough` (two clean looks at the same commit, 45 s apart; at 44 s: SeenOnce); `a_new_commit_starts_anew` (green on the old one says nothing about the new one); `skipped_and_neutral_pass_and_cancelled_and_stale_dont` (each CheckRunState and StatusState of the schema; `EXPECTED`, `WAITING` and `COMPLETED` without a result are running; `ACTION_REQUIRED`, `TIMED_OUT`, `STARTUP_FAILURE` and `ERROR` failed; a value we don't know: not known); `no_checks_is_not_known_unless_the_team_says_fine` (two teams with one repository: each its own answer; and then only 5 minutes after the commit was first seen); `an_open_thread_on_changed_lines_still_counts` (isOutdated); `github_holding_it_back_is_said_beside_it` ("All four are fine, but GitHub asks for a review first"); `a_look_that_finds_nothing_new_leaves_no_history` (1,000 looks: no event, no `tell`; after a start: nothing is known); `an_agent_says_once_what_a_check_is_for` (a second agent is told what stands there; the owner changes it; a check's name is outside text, the sentence is its author's).
- [ ] **Step 2: Implement.** `mergeStateStatus` is GitHub's own verdict and only ever makes ours stricter: `CLEAN` alone never makes one clean, because it says nothing about threads. Bad wins over unknown, unknown over fine, and every reason is named. A draft is never clean. Skipped and neutral pass, as in GitHub's page "About protected branches". Cancelled and stale don't: our choice.
- [ ] **Step 3: Run the tests.** Expected: 10 passed. **Commit.** `git commit -m "core: say whether a pull request is clean, and what isn't known"`

### Task 3: Server: asking GitHub

**Read-only work in #0.** `crates/server/src/github/questions/look.graphql` replaces the REST list. `Question::look` supplies only variables. `github/look.rs` reads it and `github/allowance.rs` counts the points. The existing independent task in `github.rs` starts a pass for each repository at most once a minute. It reads further pages in the same turn while the time and point limits allow. The first 100 checks and threads and 20 reviews travel with the question. A short list compared with its total cannot establish that everything passed. No comment text is requested. The stand-in in `crates/server/tests/github.rs` supplies the answers until Task 1 has real ones.

**Measured on GitHub.** The owner tried the query on `cli/cli`. GitHub accepted it and charged 2 of 5,000 points. The response was 375 kB and took 6.6 seconds. The header counters and stack fields still need checking. Deployments, separate details beyond those limits, files, and checks after merge remain below for later work.

**Earlier proposal, superseded by the fixed question above.** `Gh::graphql(&self, question: &str, with: Value) -> Result<Answer, GhError>`; `Gh::get(&self, address: &str, etag: Option<&str>) -> Result<Got, GhError>` with `enum Got { New { body: Value, etag: Option<String>, next: Option<String> }, Same }`; `Look::now(&self, repo: &str)`. **It replaces 1b's REST call; it doesn't come on top of it.**

- [ ] **Step 1: Write the questions.** `look`, for one repository: `isPrivate`, the default branch, the 30 open pull requests changed last, the last 20 merged or closed ones, the 30 newest deployments (`commitOid`, `latestStatus { state environmentUrl }`; GitHub gives the oldest first if the order isn't said). `repository` also gives `databaseId` and `nameWithOwner`: a new name is followed by itself, and another number under the old name is another repository. On each open one `headRefOid`, `headRefName`, `baseRefName`, `isCrossRepository`, `isInMergeQueue`, `isDraft`, `mergeable`, `mergeStateStatus`, `reviewDecision` and four lists: `statusCheckRollup.contexts(first: 1) { checkRunCountsByState { state count } statusContextCountsByState { state count } }` (GitHub counts all of them, however few it is asked to list), `reviewThreads(first: 100) { isResolved }`, `latestOpinionatedReviews(first: 20) { state }`, `comments(last: 1) { totalCount nodes { updatedAt } }`. No comment's text. `details`, for one pull request and only when something about it changed: each check with its name, result, times and link; and for each open thread `path`, `line` (can be `null`), `isOutdated`, `subjectType` and its first and last comment (author, time, link, no text); threads and checks beyond 100. With 100 threads that is 2 points. After a merge it is asked once more: the checks of the merged commit, and `mergeCommit { oid parents { totalCount } }`. These aren't in `look`: lists on the 20 finished ones would make it 2 points, and ten repositories would then use 1,200 of the 1,500.
- [ ] **Step 2: Write the failing tests:** `ten_repositories_of_thirty_take_ten_points_a_minute` (the stand-in counts by GitHub's formula, from the question's own text); `nothing_but_known_questions_leaves` (against the list; no mutation in this task); `every_open_one_is_seen` (0, 30, 31 and 300); `a_merge_while_the_mac_slept_is_seen` (50 finished since: further pages; one in neither list is asked for by number); `files_are_asked_for_once_for_each_commit` (with the name before a rename); `half_an_answer_is_no_answer` (data and errors together: that repository stays as it was, and grows old); `a_limit_waits_as_long_as_github_says` (retry-after; x-ratelimit-reset; neither: 1 minute, then 2, 4, 8; also when it comes with status 200, and after a question that took over 10 seconds, which costs extra); `below_2000_it_slows_and_below_500_it_stops` (also when agents used it up); `a_quiet_repository_is_looked_at_every_5_minutes` (none open, or 60 minutes without a change; a live claim there wakes it); `two_calls_never_run_at_once` (also while one hangs); `one_that_hangs_is_no_answer_and_isnt_ended` (after 20 s the cards say how old they are; the stand-in is still there, and still there when Nonlinear has quit); `the_first_line_says_what_it_is` (200, 304 with exit 1 and other words, 301, 401, 403, 404, 502, nothing at all); `no_key_reaches_a_log` (the stand-in prints a made-up token on both outputs).
- [ ] **Step 3: Implement.** `gh api graphql -i --input -`; what is left is read from the headers, as GitHub advises. Files: `repos/O/N/pulls/7/files?per_page=100` with `--jq`, so that the changes themselves never arrive. GitHub names 3,000 files at most; if there are more, the overlap says "and others". This runs beside the regular jobs and not in `Jobs::round`, which does one thing after another: a slow GitHub must not hold up claims or backups. New work can wake a quiet repository at the next one-minute turn. A new link gets a first look at once.
- [ ] **Step 4: Run the tests.** Expected: 13 passed. **Commit.** `git commit -m "server: ask GitHub one question for each repository and keep within a share"`

### Task 4: Core: links in full, and what a merge proves

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 19 marks pages and facts whose code a merged pull request changed.*

**Files:** Create: `merged.rs`. Modify: `pulls.rs`, `proof.rs`, `changes.rs`, `history.rs`, `undo_rules.rs`, `crates/wire/src/views.rs`, `crates/non/src/show.rs`. Test: `crates/core/tests/{pulls,merged}.rs`

**Interfaces — Produces:** `OwnerOp::MayMerge { pull: i64, commit: String }` and the table `merge_yes`; `Outcome::WaitsForMerge { pull: String }`; `OwnerOp::{LinkPull { issue, pull, kind: PullKind }, UnlinkPull { issue, pull }}`, which write `issue_pulls.kind` as 1b made it (`finishes`, `part`, `related`, `not`; `UnlinkPull` writes `not`) and who said so in `by`. `PullKind` and the words that lead to each kind are those of [9h](2026-12-29-stage-9h-the-rest-of-linear.md), Task 4, which can be built now; team setting `on_pull: { draft, open, merged }`, each a kind of status or "leave it". **"People you trust":** `trusted(repo_id, github_id, login)`, `repos.trust`, the word of this board (`settings.board_word`, made once), and one function `from_outside(repo, by: Option<&GitHubUser>)` that everybody asks. An account is known by its number, because a login can be given to somebody else.

| When it merged | "Checks are enough" | "Another agent", "The owner" |
|---|---|---|
| Checks passed, every "Done means" line proven | Done, by Nonlinear | Needs a check, with the result as evidence |
| Checks passed, a line not proven | Needs a check, and names the line | The same |
| Some still running | Needs a check; looks again for 24 hours, then as the result says | The same |
| One failed, or there were none | Needs a check, says which, and a line in the owner's inbox | The same |

In 1b a merge alone was enough at the level "checks", because no results were known. From here on they count, and a team without any in its repository has to look, or say once that it is fine there.

`Store::done` refuses `Actor::System`, and rightly: it is what somebody says. A merge goes its own way through `teams::move_to`, `hand_to_checkers` and `claims::end`, and notes the evidence as `comments.kind = 'proof'` by `system`.

- [ ] **Step 1: Write the failing tests:** `a_merge_proves_what_the_table_says` (each cell; the evidence names repository, number, commit, "6 of 6"); `only_the_merged_commits_checks_count`; `a_late_check_finishes_it`; `done_before_the_merge_waits_for_it` (level "checks", an open pull request: `WaitsForMerge`, exit 0, the claim stays); `done_without_a_pull_request_needs_a_check` (in a team with repositories; without any: Done as in 1a); `an_approving_review_is_never_a_verdict`; `merged_into_another_branch_isnt_merged` (until that branch's pull request is merged too; a chain of 3); `part_of_links_and_doesnt_finish` and `related_moves_nothing` (chosen by hand; 9h's tests have the words); `unlink_takes_a_link_away` (and it stays away after the next push); `several_ids_after_one_word`; `one_from_a_copy_moves_nothing_until_it_is_merged`; `another_boards_tst_12_moves_nothing` (another account, or the word of another board in the text: no In review, no Done, also after its merge; one whose account GitHub doesn't name; a word of this board that a stranger copied: nothing either. Without any word from the owner's own account, an account on the list, a ticked program and the other choice: it counts); `two_teams_on_one_repository_have_one_answer_for_the_branch`; `a_yes_is_for_one_commit` (a push after it: it asks anew); `a_merge_against_the_rules_is_said_once` (not clean, no yes, the other way in; with "only me" it asks and doesn't accuse); `who_goes_first_blocks_until_that_merge` (not until Done; a relation that was there before stays).
- [ ] **Step 2: Implement.** `non done` says: "Pull request 33 isn't merged yet. When it merges with its checks passed, TST-12 is Done by itself. Until then it is yours."
- [ ] **Step 3: What agents see.** `view` and `brief` say the verdict, each reason, its age, and "Nonlinear can't judge the 4 other comments. Read them on GitHub." A reply's last line says once for each change "TST-12: 2 review comments to answer" or, by the team's rule, "TST-12 is clean. Merge it: `non merge 7`", "TST-12 is clean and waits for the owner's yes" or "TST-12 is clean. The owner merges it". `non merge` (Task 5) names the commit that was looked at, so GitHub refuses if somebody pushed meanwhile. No line ever names a way past GitHub's rules. When an agent was told what is kept (`Notice` gets `pulls` beside `asks` and `moves`), because the page of an issue says "told 6 min ago". One test for each place with outside text: a check named `"; echo x"`, a branch with a line break, a login that is an order.
- [ ] **Step 4: Run the tests.** Expected: 16, and all of 1b's. **Commit.** `git commit -m "core: let a merge prove only what its checks proved"`

### Task 5: Real files, `non start`, `non pr` and `non merge`

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 6 looks for keys before anything is pushed, its Task 14 runs the ready file in `non start`, its Task 12 gives each worktree its own port numbers, its Task 18 can let agents write under a name of their own, and its Task 27 names the random word of `non pr` on the page. From the same comparison: one issue can need two folders one day. `claims.folder` and `claims.branch` below stay as they are and name the first; the others would get a table of their own then, so nothing has to be made ready for it now.*

**Files:** Create: `crates/non/src/{start,pull,merge}.rs`, `crates/wire/src/merge.rs`. Modify: `overlaps.rs`, `changes.rs`, `claims.rs`, `args.rs`, and `mcp.rs` from 1a's Task 15. Test: `crates/core/tests/overlaps.rs`, `crates/non/tests/{start,pull,merge}.rs`

**Interfaces — Produces:** `Overlap.real: bool`; `claims.folder TEXT`, `claims.branch TEXT`, `claims.made_branch` (yes only if `non start` or a worker of stage 6 made it new), `claims.begun_on TEXT` (the branch that this one was begun on, if it isn't the main one; 9c's `non start --on` fills it, and until then it is empty); `WindowOp::{WhereItWouldStart { issue } -> { branch, folder, private }, ShowFolder { issue }}`: the window names both before the yes, and opens only folders that a claim has; `Op::Started { id, branch, folder, made: bool, on: Option<String> }`; `Op::Repo { name } -> RepoView { private, default_branch, teams }`; `non start ID`; `non pr [--draft] [--title "…"] [--text "…"]`; `non merge [7]`. And in `merge.rs`, pure, for everybody who merges, here, in stage 6 and in 9c:
```rust
pub fn ask_to_merge(repo: &str, number: u32, commit: &str, how: &str, past_rules: bool) -> (String, String);      // PUT /repos/{repo}/pulls/{number}/merge-async with `sha`, `merge_method`, `merge_action: "default"`; `bypass_rules` only by stage 6's setting
pub enum MergeSays { Waits { uuid: String }, Merged, InTheQueue, Refused(String) }      pub fn read_answer(status: u16, body: &str) -> Result<MergeSays, String>;
pub struct MergedPull { pub branch: String, pub newest: String, pub merged: String, pub from_a_copy: bool, pub made_for_its_issue: bool, pub counts: Vec<String> }    // newest: the branch's last commit now; merged: the last commit of the pull request itself (`head.sha`) when it was merged, never the commit that the merge made (`merge_commit_sha`); counts: the main branch and `repos.counts`
pub struct OpenPull { pub number: u32, pub into: String }
pub fn branch_can_go(pull: &MergedPull, open: &[OpenPull], in_use: &[String]) -> Result<(), BranchStays>;      // in_use: the branches of live claims on other issues, and their `claims.begun_on`. The claim of the issue itself doesn't count: whoever merges still has it
pub enum BranchStays { NotOurs, SomebodyBuildsOnIt(Vec<u32>), NewCommits, InUse, FromACopy, ItCounts }
```
**One way to merge.** Nonlinear and its agents use no other; only a company's own GitHub server that doesn't have it gets the older call (9e, Task 15c). `merge-async` answers at once with a number (202, or 409 with that of the one under way), and `GET …/merge-async/{uuid}` says for 24 hours what became of it. It can't take a branch away. So with `branch_after = 'goes'` whoever merged removes the branch at GitHub by a second call, once GitHub says "merged". That call is GraphQL's `updateRefs` with `beforeOid` = `merged` and `afterOid` = forty zeros: GitHub removes the branch only if it still ends at that commit, so a push between the look and the removal keeps it (`NewCommits`). And only if `branch_can_go`: one of our own agents made that branch for this issue (`claims.made_branch`, also of an earlier claim on it), no open pull request goes into it, no live claim on another issue has it, nobody pushed to it since the merged commit, it isn't in a stranger's copy, and it isn't the main branch or one that counts. Else it stays, and the line says why. The branch in the copy on the owner's Mac always stays.

Three functions in `overlaps.rs` answer the same question (`overlaps`, `same_files_now`, `with_the_same_files`), today within one team and only for issues that somebody has. All three change together, and so do `Others::SameFiles` and `Others::AtWork` in `changes.rs`, or a card keeps an old warning.

- [ ] **Step 1: Write the failing tests for overlaps:** a ready pull request counts by its real files and no longer by the planned ones, a draft by both; it counts even if nobody has the issue now; a renamed file counts under both names; two teams with one repository are compared, two repositories never; lock files that tools write (`Cargo.lock`, `package-lock.json`, and what the team adds) alone make no warning; each of the two agents is told once; 200 pull requests with 300 files each take under 100 ms.
- [ ] **Step 2: Write the failing tests for `start`:** `a_refused_claim_makes_nothing` (exit 2); `the_claim_watches_the_new_folder` (watching goes by the session's worktree, not by the claim; so `Started` tells the session where it is now, or the next command from there would count as somebody else's); `a_branch_that_exists_is_carried_on` (here or only on GitHub), and then it isn't `made`; `a_branch_that_is_open_somewhere_gives_that_folder`; `the_wrong_repository_is_said_before_the_claim`; `without_the_internet_it_starts_from_what_is_there`; `if_git_fails_the_claim_stays_and_both_are_said` (exit 1); `a_public_repository_gets_only_the_id`.
- [ ] **Step 3: Write the failing tests for `pr`:** the text has `Fixes TST-12`, the agent's own words and nothing else of the issue; a public repository needs `--title`; an issue that is also on GitHub adds `Fixes #7`; the word of this board stands in a part that GitHub doesn't show; one that is open already is shown, exit 0; uncommitted files are named, and it goes on; a refused push is said and never forced; `$(…)`, quotes and line breaks arrive exactly; with Nonlinear closed the pull request is made all the same.
- [ ] **Step 3b: Write the failing tests for `merge`,** which runs `gh api` in the agent's own shell, with the stand-in: only what is `Clean` and what the team's rule lets this agent merge, else exit 2 with the reason; it looks for 2 minutes, then "GitHub is still merging. `non merge 7` looks again"; merged, in the queue, or refused in GitHub's words; a push in between: refused; the answer gets lost: it asks what became of it before it tries again; `the_branch_stays_at_first`; `with_goes_the_branch_goes_only_after_the_merge`, by a merge commit, a squash and a rebase alike (after a squash the main branch never holds `merged`); `a_push_between_the_look_and_the_removal_keeps_the_branch` (the stand-in moves the branch in between); `it_stays_for_each_reason_and_says_which` (each `BranchStays`: also one that somebody else made, or that was there before the agent carried it on); `the_branch_on_the_mac_stays`; `the_claim_of_whoever_merges_holds_nothing_up`; a second call that fails leaves the merge as it is.
- [ ] **Step 4: Implement,** all three in the agent's own shell, with a list of git commands that Task 6's test holds too: `push`, but never with force. `start`: check, claim, `git fetch origin <default>`, `git worktree add -b` (never `-B`), `Op::Started`. The folder is `.worktrees/<branch>` in the main copy if git ignores that name there (`git check-ignore`), else `<repository>-worktrees/<branch>` beside it. `pr`: `git push -u origin HEAD:<branch>`, then `gh pr create --head … --base … --title … --body-file -`. `merge`: it asks the server for the verdict, the commit and the team's rule, sends what `ask_to_merge` gives by `gh api`, looks every 5 seconds what became of it, and only then, with "Goes", asks `branch_can_go`.
- [ ] **Step 5: Run the tests.** Expected: 7, 8, 8 and 12 passed. **Commit.** `git commit -m "core, non: warn by real files, start an issue, open its pull request and merge it"`

### Task 6: Worktrees: judging

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 2 asks git one thing only, which paths are ignored, as `git.rs` does today. Its Task 16 needs this list for "Make it a project".*

**Files:** Create: `worktrees/judge.rs`, `clones.rs`. Modify: `crates/server/src/git.rs`. Test: `crates/server/tests/worktrees.rs`, in throwaway repositories

**Interfaces — Produces:** `clones(id, repo_id, folder UNIQUE)`: only repositories whose folder the owner added; those where a session has been are offered.

```rust
pub struct Worktree { pub folder: PathBuf, pub branch: Option<String>, pub commit: String, pub issue: Option<String>, pub pull: Option<String>,
  pub size: Option<u64>, pub verdict: Verdict, pub seal: [u8; 32] }           // SHA-256 of everything the verdict went by
pub enum Verdict { CanGo, Stays(Vec<Stay>) }
pub enum Stay { Main, Locked, Submodules, NoBranch, NotMerged, NewerThanTheMerge(u32), Uncommitted(Vec<PathBuf>), Hidden(Vec<PathBuf>), Unfinished(String),
  LeftOut(Vec<PathBuf>), Nested(PathBuf), SomebodyIsThere(String), TouchedToday(Ms), CantTell(String) }
```

A worktree **can go** only if all ten hold. For any other one there is "Take it away anyway" (Task 7). What can't be answered counts as "stays".

1. It is a linked worktree, not the main copy, not locked, without submodules, and its path has no symbolic link in it.
2. It has a branch, and GitHub said within the last 5 minutes that this branch's pull request is merged and that no other one of it is open.
3. Its commit is that pull request's last one (`headRefOid`) or one before it (`git merge-base --is-ancestor`). So everything committed here is on GitHub, whichever way it was merged, also when the branch is gone there.
4. `git status --porcelain=v2 -z --untracked-files=all --ignored=matching --ignore-submodules=none` shows nothing changed and nothing new.
5. No file is hidden from that answer by `assume-unchanged` or `skip-worktree` (`git ls-files -v`).
6. Each ignored file may vanish by the owner's decision 2, or is the same, byte for byte, as the one at that place in the main copy.
7. No rebase, merge, cherry-pick, revert or bisect is under way.
8. No other `.git` and no other worktree is inside, also not in folders that may vanish.
9. No live session and no live claim is in it.
10. No file in it has changed for 24 hours, or for the time that the owner set.

- [ ] **Step 1: Write the failing tests:** one for each condition, broken alone and found with the file's name; and `a_squashed_merge_with_its_branch_gone_can_go`; `a_commit_after_the_merge_keeps_it` (also a pushed one); `a_worktree_inside_an_ignored_folder_keeps_the_outer_one`; `the_owners_git_settings_change_no_verdict` (`status.showUntrackedFiles=no`, `core.fsmonitor`, `core.excludesFile`); `a_cache_mark_needs_its_right_first_line` (the 43 letters of the standard, a real file); `odd_names_are_whole` (a line break, a leading dash); `judging_changes_nothing` (`GIT_OPTIONAL_LOCKS=0`); `without_a_good_git_everything_stays` (missing, too old, hanging).
- [ ] **Step 2: Implement.** `git.rs` alone starts git. It is there already, for one question (`check-ignore`), and has what every one of these needs: no `GIT_…` from outside, no program that a repository names, no window from Apple's git, an end to waiting. It grows by an enum of commands with typed arguments. A test reads the whole enum: no `--force`, no `-f`, `prune`, `gc`, `clean`, `reset`, `branch`, `push`. Sizes come later, in the background.
- [ ] **Step 3: Run the tests.** Expected: 18 passed, and the enum's. **Commit.** `git commit -m "server: list worktrees and say which can go and why others stay"`

### Task 7: Worktrees: removing after a yes, and bringing back

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 2 keeps the files of a folder before each turn of a chat, in Nonlinear's data folder and not in git, so they stay when a worktree goes. Its Task 3 shows their room in this list. A reader of that plan found, in a trial: in a clone made with `--mirror`, one `git fetch --prune` takes away every name under `refs/nonlinear/`, also the ones made here, and nobody is told. This task needs a line for that.*

**Files:** Create: `worktrees/remove.rs`. Modify: `clones.rs`. Test: `crates/server/tests/worktrees_remove.rs`

**Interfaces — Produces:** `OwnerOp::{RemoveWorktrees(Vec<(PathBuf, [u8; 32])>), BringBack(i64)}`, with `Went { freed }`, `Stayed(Vec<Stay>)` or `Half { left, words }` for each; `OwnerOp::RemoveAnyway { folder: PathBuf, seal: [u8; 32], lost: Vec<PathBuf> }` for one alone, never for a list; table `worktrees_gone(id, clone_id, folder, branch, commit_id, issue_id, pull_id, kept, at)`. **Agents have no `Op` for it:** `non worktrees` only lists.

For each ticked worktree by itself: (a) judge it anew, all ten, and leave it if the seal isn't the one the owner saw; (b) write its row; (c) give each newest commit that only this worktree's log knows a name, `refs/nonlinear/kept/<branch>/<commit>`, with `git update-ref --stdin` and `create`, which never replaces one; (d) judge 3 to 6 and 9 once more; (e) `git -c status.showUntrackedFiles=all worktree remove <whole path>`, with that setting meant for git's own last look (tried in Task 1; (d) doesn't depend on it). If git refuses, the folder stays, with git's words.

**"Take it away anyway"** goes the same way for one worktree: the page names each file and each commit that isn't anywhere else, and the owner presses once more. **Then the whole folder goes into the Mac's Trash,** as the folder of an account does in 1b, and git is told that this one worktree is gone (how, without touching others: tried in Task 1). `--force` is never used. So a file that somebody wrote in the last moment is in the Trash with the rest. The commits get their names in (c) all the same. If that disk has no Trash, the folder stays, and the page says so. A live claim or session in it is ended first, with a handoff. **"Those that can go, go by themselves"** is a standing yes: once an hour the job does (a) to (e) for those with the verdict `CanGo`, and the inbox names them with "Bring it back".

- [ ] **Step 1: Write the failing tests:**

```rust
only_what_was_ticked_goes()
a_file_written_after_the_list_keeps_it()              // new, changed, ignored; a claim made since; the other four ticked ones go
the_branch_and_the_stash_stay()
a_commit_that_only_this_worktree_knew_has_a_name()
it_comes_back_as_it_was()                             // folder, branch, commit; without the internet; also if the branch was removed since
an_agent_cant_ask_for_it()                            // Forbidden for every key but the owner's
a_crash_at_any_step_loses_nothing()                   // whole, or gone with its row
half_removed_is_said_and_never_finished_by_us()       // a folder without write permission
never_a_path_outside_the_repositories_the_owner_added()
anyway_puts_the_whole_folder_into_the_trash()          // a file written between the last look and the move is in there, too; a disk without a Trash: it stays; the commits come back by their names; two at once can't be asked for
```

- [ ] **Step 2: Implement,** one at a time. Before the yes the page says what won't come back: "Build files (3.1 GB). The next build makes them again."
- [ ] **Step 3: Run the tests.** Expected: 10 passed. Then give it to an agent who hasn't seen it, with one task: lose a file. Each success becomes a test. What is left over is an ignored file written in the instant between (d) and (e). A day of quiet makes that unlikely, not impossible, so the page says "Nothing has changed here since yesterday", not "safe".
- [ ] **Step 4: Commit.** `git commit -m "server: let git remove finished worktrees after the owner's yes"`

### Task 8: GitHub issues in step

**Files:** Create: `github_issues.rs`, `github/issues.rs`. Test: `crates/core/tests/github_issues.rs`, `crates/server/tests/github_issues.rs`

**Interfaces — Produces:** tables `github_issues(issue_id UNIQUE, repo_id, number, seen, UNIQUE(repo_id, number))`, where `seen` is what both sides had when they last agreed, and `github_outbox(id, issue_id, comment_id, what, state CHECK(state IN ('waits','sending','sent','failed')), mark UNIQUE)`; `enum Sync { Off, FromGitHub, BothWays }`; `github: bool` in `Op::Comment` and `Op::Create`. In step are title, description, open or closed with its reason, labels with the same name on both sides, and comments; new issues, and the open ones if the owner ticks that. **What compares both sides knows nothing of GitHub:** it takes a `TrackerKind` and what that one can, because 9e (Task 13b) keeps teams in step with other trackers by the same part. **"People you trust"** is there since Task 4 (`trusted`, `repos.trust`, `from_outside`); here issues and comments go by it. Switching it on shows the team's Triage if that was hidden, and says so.

- [ ] **Step 1: Write the failing tests:** `a_strangers_issue_waits_in_triage` (outside, in no `next`; the owner lets it in); `whoever_is_trusted_is_let_in` (a name on the list, everybody who may push, another writing of the name; taken off the list: what comes from then on waits again; an agent can't change the list); `nothing_goes_out_without_the_mark` (and with Off or FromGitHub not even with it); `one_side_changed_goes_to_the_other` (each field, both ways); `both_changed_loses_neither` (both values, as in 1b; ours stays until the owner chooses); `what_we_sent_doesnt_come_back_as_new` (100 rounds without a change: nothing is written); `sent_once_even_if_it_dies_while_sending` (50 random stops; `<!-- nonlinear:… -->` in the text finds what arrived); `closed_as_completed_is_like_a_merge` (Task 4's rules: evidence. Not planned: Canceled. Duplicate: Duplicate. Reopened: To do); `closing_there_takes_nobodys_work_away` (somebody has it: it stays, and says "Closed on GitHub"); `an_outsider_who_closes_their_own_issue_leaves_a_line` (`closed_by` is the author, who isn't owner, member or collaborator); `finishing_here_closes_it_there`; `thirty_pull_requests_hide_no_issue` (30 pull requests changed after the only issue; also `closed_by` of a number that is a pull request); `at_most_500_new_things_an_hour_go_out` (GitHub's limit; the rest waits and says so).
- [ ] **Step 2: Implement.** One GraphQL question a minute for each such repository, 1 point: `issues(first: 30, orderBy: {field: UPDATED_AT, direction: DESC}, filterBy: {since: …})` with title, body, state and its reason, author and `authorAssociation`, 20 labels and the 20 comments changed last, with further pages only while they are newer than what was seen. Not REST's two addresses: they mix in every pull request and its comments, 590 KB a minute here, and a page can be full without one issue on it. Who closed one (`closed_by`) is asked for by its number, once, when it was closed. What goes out goes by REST: `POST` and `PATCH`, one a second. GitHub's new issue statuses are "in public preview and subject to change", so they aren't touched.
- [ ] **Step 3: Run the tests.** Expected: 13 passed. **Commit.** `git commit -m "core, server: keep chosen issues in step with GitHub"`

### Task 9: The window

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 15 adds how fit a project is for agents, point by point, and its Task 11 the switch "Keep at it until it is green" at a pull request.*

**Read-only work in #0.** `web/src/screens/issue/pulls.tsx` shows the checks and unresolved thread locations, and supplies the mark for both the list and board. The page clock expires a clean verdict. `screens/shell/bars.tsx` gives one notice for all linked teams. The team’s existing GitHub page in `screens/team/github.tsx` shows the allowance and handles sign-in. The browser check is in `web/tests/real-teams.spec.ts`. The other controls, filters, grouping, and worktree pages below remain separate work.

- [ ] **Step 1: Write the failing browser tests for pull requests:** each verdict and reason in words and a mark, read out by VoiceOver; "Clean, ready to merge" turns into "Not known for 11 min" by itself when GitHub can't be reached; filters "Ready to merge", "Checks failed", "Threads to answer", "Conflicts"; preview links from deployments that succeeded and from links in the description that end in "Preview", opened in the browser only; a link made and taken away by hand; one from outside, marked; pull requests without an issue under their repository, with "Make an issue"; the allowance that is left.
- [ ] **Step 2: For the rules and what the owner decides:** who may merge, how, and without checks (`MergeWho`); "Let agent-a merge it…" with the yes (`PullMerge`), which names the commit and is gone after a push; comments by issue, with "Nobody takes care of these" (`PullThreads`); what each check is for, said and changed; who goes first (`PullSame`); giving an issue away with branch and folder (`StartIssue`, `StartDone`); GitHub away, the limit, the sign-in ended (`GitHubAway`, `GitHubLimit`, `GitHubEnded`: an answer 401, or exit code 4).
- [ ] **Step 3: For issues and worktrees:** "Both ways" names the repository, says what will be public, and asks; a stranger's issue has a bar "From outside" with "Let it in"; Worktrees in three groups (can go, stays, can't tell) with each reason and its file, sizes, a tick for each, one question that names every folder, a result for each, and "Bring it back"; 200 of them by keyboard alone.
- [ ] **Step 4: Implement** as drawn, and set the rows of `docs/linear-parity.md` to done. **Commit.** `git commit -m "web: show how each pull request stands, worktrees and GitHub issues"`

### Task 10: Pausing a team, and the switch for the old command

**Files:** Create: `pause.rs`, `crates/non/src/old_way.rs`. Modify: `claims.rs`, `next.rs`, `args.rs`. Test: `crates/core/tests/pause.rs`, `crates/non/tests/old_way.rs`, with a stand-in for the old command

**Interfaces — Consumes:** `HookChange` of 1b's Task 16. **Produces:** `OwnerOp::{Pause { team, why, until: Option<Ms> }, GoOn { team }}`, `StandDownCode::Paused` (stage 5's "Pause new claims" uses the same); hidden command `non old-way --real <path> -- <arguments>`; `teams-moved.json` beside `server.json`, with `moving { until }` or `moved` and the repositories for each team; `OwnerOp::{ShowSwitch, AddSwitch, TakeSwitchAway} -> HookChange`.

- [ ] **Step 1: Write the failing tests for the pause:** nobody gets a new claim (exit 2, "TST takes no new work for a few minutes. What you have stays yours."); all else goes on; `next` leaves the team out; a pause with a time ends by itself.
- [ ] **Step 2: Write the failing tests for the switch:** `a_team_that_hasnt_moved_notices_nothing` (the same bytes in and out, exit code, signals, 100 MB of output); `a_moved_team_goes_to_non` (by the ID in the command, else by the folder's repository); `while_moving_reading_goes_on_and_changing_waits` (`claim` and `next` exit 2, other changes exit 1 with "Try again in a few minutes"); `a_forgotten_pause_ends` (only if the team hasn't moved); `with_nonlinear_closed_a_moved_team_never_goes_back_to_linear` (1a's sentence, exit 1; also if `teams-moved.json` is half written or was taken away); `ids_of_both_kinds_in_one_command_are_refused`; `the_switch_goes_in_and_out_byte_for_byte` (permissions and links too).
- [ ] **Step 3: Implement.** `old-way` reads the file, never the server, and adds less than 50 ms.
- [ ] **Step 4: Run the tests.** Expected: 4 and 7 passed. **Commit.** `git commit -m "core, non: pause a team and lead the old command to the right board"`

### Task 11: Switching for real

**Files:** Create: `arriving.rs`, `crates/linear/src/since.rs`, `moving.rs`, `web/src/screens/moving/`, a migration. Modify: `imported.rs`, `report.rs`. Test: `crates/core/tests/arriving.rs`, `crates/server/tests/moving.rs`, `web/tests/moving.spec.ts`

**Interfaces — Consumes:** 1c's `fetch`, `translate`, `compare`, `Store::import`, and `Choices`, which holds in both databases, because it goes by Linear's own number for a person and by the crew member's name (1c, Task 4). **Produces:** `teams.arriving_at`, a table `moves`, and

```rust
pub enum Target { Rehearsal, Real }          // Rehearsal: the practice copy, and a stand-in for the old command in a scratch folder
pub struct MovePlan { pub team: String, pub choices: Choices, pub repos: Vec<String>, pub has: Vec<Holder>, pub asks: Vec<OldAsk>, pub old_command: Option<PathBuf> }
pub struct Holder { pub issue: String, pub crew: Option<String>, pub last_change: Ms, pub still: bool }   // from Linear's assignee or delegate; `still` is the owner's tick
pub struct OldAsk { pub issue: Option<String>, pub question: String, pub asked_by: Option<String>, pub asked_at: Option<Ms> }   // pasted by the owner, one on a line
pub enum MoveState { Getting, Paused { until: Ms }, Live { at: Ms, after_event: i64 }, Stopped { why: String }, WentBack { at: Ms } }
impl Linear { pub fn fetch_since(&self, teams: &[String], since: Ms, raw: &dyn Raw, stop: &Stop) -> Result<Fetched, Error>; }
impl Store { pub fn go_live(&self, ctx: &Ctx, team: &str, has: &[Holder], asks: &[OldAsk]) -> Result<i64, CoreError>; }
```

**The way in.**
1. *No pause yet.* A backup is made and checked. Everything is fetched, translated into the arriving team, and compared. This may take an hour, and everybody works on in Linear.
2. *The owner's yes,* on a page with the report, who has what, the open questions and the exact change to the old command. The owner types the team's prefix.
3. *Pause, 15 minutes at most,* or as long as the owner set on that page. The switch goes in. Only what changed since step 1 is fetched and translated, and both sides are counted anew.
4. *Nothing missing:* `teams-moved.json` says `moved`, then one change makes the team live, gives the claims and questions, and ends the pause. *Something missing:* the page names each thing, "What is missing stays only in Linear: 1 comment at ABC-12", with "Wait" and "Move anyway". *"Wait", or less than a minute of the pause left:* the pause ends, Linear stays the one, and the page says why. The file is written before the change, and made anew from the database at each start and after a change that failed. So if the Mac dies between the two, nobody can claim on either side until Nonlinear is back.

**The way back,** at any time: the team can only be looked at from then on, its claims end with handoffs, the switch leads to Linear again, and everything since `after_event` is saved as a list: made, changed, commented, finished. Linear may give the numbers of new issues again, and the list marks them. The team's prefix becomes `TSTOLD`, and what 1c remembers about where its records came from goes with it, so another go starts from nothing.

- [ ] **Step 1: Write the failing tests:** `the_rehearsal_and_the_real_move_are_one_code` (the same steps in the same order; only `Target` differs); `an_arriving_team_is_nowhere` (each Op and WindowOp, by owner and crew); `what_changed_in_linear_meanwhile_arrives` (edited, commented, made, archived and trashed between the two fetches); `a_second_go_after_a_stop_doubles_nothing` (`import` brings an arriving team's records up to date); `one_missing_comment_stops_it` (Linear is still the one, and agents notice nothing; with "Move anyway" the team moves, and what is missing stands in the report and in the inbox); `other_teams_dont_wait` (a claim elsewhere during the whole move: under 200 ms); `a_claim_that_came_along_goes_to_that_agents_first_session` (30 minutes; 2 hours while there is no sign to go by, as in 2.6); `nobody_ticked_gets_no_claim` (To do, with a handoff "agent-a had this in Linear"); `open_questions_are_in_waiting_on_you` (with who asked and since when); `pull_requests_find_their_issues` ("7 open on GitHub, 7 matched"); `killed_at_every_step_one_side_is_the_one` (200 hard stops: never claimable in both); `nothing_is_written_to_linear` (on both ways); `the_way_back_lists_everything_since` (against the history, event by event); `another_go_after_the_way_back_starts_from_nothing` (`TST-12` finds the new one); `a_move_needs_its_rehearsal` (of this team, within 7 days, nothing missing, "Compare 20" all right, a second backup folder; or "Move anyway" at each of these that isn't so, by name).
- [ ] **Step 2: Implement.** A claim that came along is held by a session without a folder that the move makes for each agent, until that agent's own first one takes it over. A team whose prefix is here already is refused. For a week after the move `fetch_since` looks once a day, reading only, and the inbox names what was changed in Linear since. Links to a team that moves later become relations then. The practice copy is kept as `Practice <team> <date>`.
- [ ] **Step 3: Run the tests.** Expected: 15 passed. Then in the browser, on a rehearsal: the whole way in and back, by keyboard. **Commit.** `git commit -m "server, web: move a team over from Linear, with a rehearsal and a way back"`

### Task 12: Prove it

**Files:** Create: `docs/notes/stage-3-results.md`

- [ ] **Step 1 (owner says yes to making a throwaway private repository):** one pull request fails, passes, gets a thread and has it resolved, gets changes requested, conflicts, is clean, is merged. Each shows within 2 minutes, and never a wrong "Clean", looked at every 10 seconds.
- [ ] **Step 2: A day with the real repositories:** points for each hour, the slowest look, under 1,500 an hour. 20 pull requests picked by chance match GitHub's own page by eye.
- [ ] **Step 3 (owner): Worktrees.** An agent holds each "can go" against the folder itself. Then the owner ticks the first **three**, brings one back, and only then the rest.
- [ ] **Step 4: `non start` and `non pr`** by a real session of each program, from claim to merge.
- [ ] **Step 5: Write the results,** also what wasn't tested: company versions, merge queues, over 300 open pull requests in one repository. **Commit.** `git commit -m "docs: record what stage 3 proved"`

### Task 13: The first real move

Nothing here starts without the owner's yes on that day.

- [ ] **Step 1 (owner):** Choose the team and a quiet hour.
- [ ] **Step 2: The rehearsal,** the whole way in and back, with the real choices, each step timed. One agent of that team works in it for an hour through the old command: what does it stumble over?
- [ ] **Step 3 (owner): Close the other ways into Linear** for this team: its connection in each agent's program, and Linear's own GitHub link for these repositories. The switch can't see those. Then **the yes,** and the move, with an agent watching the log.
- [ ] **Step 4: In the first hour:** each live claim is heard from; one issue is claimed, finished and merged; nothing new appears in Linear.
- [ ] **Step 5 (owner): A week later:** stay, or go back. No other team moves before that. **Commit** numbers only. `git commit -m "docs: record the first move from Linear"`

## The rows of `docs/linear-parity.md` for this stage

Pull requests linked to issues, status moves by itself, full: Tasks 2 to 5 and 9. Two-way sync with GitHub issues: 8. Preview links: 3 and 9. Start an issue, get a branch, open the pull request: 5. GitHub: all; company versions stay in 9e, as the row says.

**Needed first from 1b's Task 18:** the table `repos` with GitHub's own number, `SeenPull` with the branch's own repository, and the queue that never ends `gh`. They stand in its notes.

**Moved, with the reason:** links by words in a commit and rules for each target branch (9b, with the other automations); assignee, priority and sub-issues in the sync (9e: agents have no GitHub accounts); reviewers' pictures and reading changes (11). **Left out:** closing a pull request because its issue was canceled, and comments with a link back, because Nonlinear doesn't write on pull requests.

## What this plan leaves for later

`gh event listen` for quicker news, once it isn't a preview. Checks that a team says don't count. Which old branches could go. Foreseeing conflicts between two open pull requests, and naming the file of a conflict: git could tell (`git merge-tree`, 2.38), but it needs both commits on this Mac, and the server fetches nothing. Retiring the old command, when the last team has moved. Merging by the orchestrator (6b). Reading and answering reviews in the app (11).
