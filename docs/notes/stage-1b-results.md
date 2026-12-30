# Stage 1b: what was proved about the window, and what wasn't

Stage 1b is the window: the Mac app in which the owner sees, changes and answers what agents do. The design names five points under "It works when". This page says what was tried for each, what came out, and what nobody has tried yet. It was measured on 2026-12-30, between 5:00 and 7:35 in the morning. Then the list of findings was mended, and what those mends change was measured again between 7:55 and 9:37. Those numbers say "mended".

**The Mac:** an Apple M5 Pro with 18 cores and 48 GB of memory, macOS 27.3.1. Some twenty other programs were building and testing on it the whole time, so it was never quiet. Each number has the load beside it that the Mac gave for the last minute.

**The disk:** all data lay on an outside disk that the others used too, because this work had no leave to write anywhere else. The data of the owner lies on the Mac's own disk. A change is answered only once the disk has it, so what a busy disk costs is in many of these numbers. Before the mends one byte written there without Nonlinear took up to 1,373 ms, and 6 of 100 took over 400 ms.

**The code:** commit af6718961, with all mends of today but one word. Where a number is from before the mends (commit 0aeba55cd), it says "before". What says "mended" is from commits f20a98d6f to 61f1a2fce.

**The programs:** the app, the server and `non`, built as for a release. The app was the build for tries: the same program, but it takes orders, and it has a home and a data folder of its own. The data was made up. What was measured in the browser of the tests (Playwright's WebKit) says so.

| | Point | Result |
|---|---|---|
| 1 | A change shows in every window within a second | **The windows hold it:** at most 642 ms after a change was saved, in 4,000 showings. From the start of the change it was later whenever the disk stalled, in four of six runs |
| 2 | 5,000 issues: the board is there within a second, and carrying a card is smooth | **Holds** |
| 3 | The owner needs no manual | **Not tried.** That is the owner's part |
| 4 | Every screen with the keyboard alone, and by its accessibility tree | **Holds,** with the findings below. VoiceOver itself wasn't tried |
| 5 | No text is cut off in Lexend at 960 × 640 | **Holds since the mends of today.** With larger text it doesn't |
| | A long day | **Holds in 20 minutes:** the pages end with 1.26 times the memory of the first eighth, and 1.5 was the limit. A change costs the server at the end what it cost at the beginning. Eight real hours weren't tried |

## 1. Ten windows side by side

Ten windows of the app: four lists, three boards and three pages of an issue. The first was closed with its red button, three were in the Dock, and the others lay over each other. The title of one issue was changed 200 times, by turns with the real `non` and with the call that the window itself sends. The time runs from before `non` is started until the title stands in the page.

| Run | Load | Half within | Slowest | Over 1 second | Never there |
|---|---|---|---|---|---|
| At once, nothing of ours beside it | 12.0 to 9.4 | 101 to 142 ms | 555 ms | 0 of 2,000 | 0 |
| After 20 minutes out of sight, nothing of ours beside it | 12.8 to 12.0 | 132 to 180 ms | 1,737 ms | 20 of 2,000 | 0 |
| At once, a few minutes after our own builds | 7.1 to 4.8 | 332 to 361 ms | 3,551 ms | 182 of 2,000 | 0 |
| Before: at once | 8.2 to 6.8 | 83 to 125 ms | 557 ms | 0 of 2,000 | 0 |
| Before: after 21 minutes out of sight, with our own day and tests beside it | 14.6 to 14.9 | 286 to 312 ms | 2,586 ms | 37 of 2,000 | 0 |
| Before: after 20 minutes out of sight, right after our own day | 8.1 to 12.2 | 297 to 324 ms | 1,033 ms | 2 of 2,000 | 0 |

- **It is the disk, and not the windows.** The first two runs also measured the windows alone, from when a change was answered: half within 100 and 114 ms, the slowest 541 and 642 ms, and none over a second. The disk alone, with one byte 100 times, was measured beside them. In the first run it never took more than 30 ms, and no change was late. Before the second it took up to 1,409 ms, and the two changes that came late had waited 1,493 and 1,085 ms for their own answer.
- **The Mac called all ten windows hidden** in every run, also the one in front. So this is the hard case, and windows in sight were tried only in the browser of the tests: 40 changes in ten windows, six times, at most 136 ms after each was saved.
- **With only 150 ms between two changes** some lists went on to the newer title and never showed the one between: 155 of 2,000, before the mends. The runs above had 350 ms between two.

**Not tried:** a made-up clock in the app. In the browser of the tests one window's clock was put on by 20 minutes, and it had caught up before the next change.

## 2. 5,000 issues

| | Load | 5,000 issues | 20,000 issues |
|---|---|---|---|
| The app starts, until its first screen, 10 times | 9.4 to 9.9 | 382 to 420 ms | not tried |
| One more window of the app on the board, until its first cards, 10 times | 9.4 to 9.9 | 242 to 309 ms | not tried |
| Browser: a page on the board, until its first cards, 10 times | 17.4 to 7.9 | 277 to 331 ms | 594 to 889 ms |
| Browser: a click on "All issues", until its first cards, 10 times | 17.4 to 7.9 | 62 to 85 ms | 100 to 127 ms |
| Browser: pictures while a card is carried for some 20 seconds | 17.4 to 7.9 | 1,357, the slowest 21 ms, 0 over 32 ms | 1,330, the slowest 27 ms, 0 over 32 ms |

The app starts on "Waiting on you" and not on the board. Half an hour before, right after our own builds, ten starts of the app took 457 to 5,689 ms, four of them over 2 seconds. How busy the disk was then wasn't measured. Before the mends, at a load of 3.3 to 5.2, the page needed 227 to 254 ms with 5,000 issues, and one of ten pages with 20,000 took 2,886 ms.

**Not tried:** carrying a card in the app itself with a real mouse, and a screen with 120 pictures a second.

## 3. The keyboard alone

Every screen with real data was gone through once with Tab, the arrows, Enter and the shortcuts. On all 33 pages Tab gets to everything that can be pressed or written in. What is done by keys from start to end in a test that stays:

| Screen | Test | What it does by keys |
|---|---|---|
| New issue, Search, command menu, shortcuts | `real-new-and-find.spec.ts` | From the shortcut on, to the end |
| List, board, page of an issue | `real.spec.ts`, `real-late.spec.ts` | Status, priority, owner, label, carrying a card, comments. The way there is partly a press |
| Crew, AI plans, trash, the first start, new team, new project, statuses | `real-crew`, `real-usage`, `real-preferences`, `real-teams` | What is done there. The test itself puts the keyboard on the first button |
| Waiting on you, Inbox, My issues, a project with its shared brain and settings, a team's name, history, drafts | `proof.spec.ts` (new) | All of it with Tab, the arrows, Enter and shortcuts |

Gone through once with Tab, the arrows and Enter by a script that wasn't kept, and in no test from start to end: Appearance, Backups, AI accounts, Hooks, Labels, Proof, a file, Work, putting something back out of the trash, and all four steps of the first start.

Then six things were done with nothing but the accessibility tree: make an issue, find one (also one that was finished 20 days ago, by its ID), move one in the list and on the board, answer a question, undo, and open a file. All six can be done. Where somebody would stop stands under "Findings".

**Not tried:** VoiceOver itself. The tree says what it could read, and not how that sounds.

## 4. The widest font in the smallest window

All 33 pages in Lexend at 960 × 640, by the check that measures and by eye. Two had something wrong, the board and My issues, and both are mended: findings 2 to 4 below. The check still names the page of an issue: 4 to 9 pixels around quiet buttons. All of that page was looked at, and no word is cut.

**Larger text:** Nonlinear has no setting for it, and doesn't ask the Mac for one: nearly all sizes are fixed numbers. So all text was made larger by a fifth in the page. Then three places break: "Waiting on you" and "Crew and accounts" in the sidebar lose their ends, the right half of the switches in Preferences, General is out of the window, and in Work "Show as a table" lies on a date. Changing the text size of the Mac itself wasn't tried, because that is a setting of whoever uses it.

## 5. A long day

Ten agents worked through the real `non`: file, claim, comment, change the priority, ask, hand off, finish, and check the work of another one. The owner answered and went from screen to screen. 2,400 changes are one every two minutes for each agent in eight hours. Here they were squeezed into 20 minutes, so "the first hour" is the first eighth.

In the finished app, with three windows that the Mac called hidden. Mended: from 9:05 on, at a load of 3 to 21. The morning: from 6:48 on, at a load of 3 to 17. Before: from 5:48 on, at a load of 5 to 16.

| | End of the first eighth | End | Times | Most |
|---|---|---|---|---|
| The app with its server, mended | 45.8 MB | 44.1 MB | 0.96 | 46.7 MB |
| The three pages together, mended | 471.5 MB | 592.2 MB | **1.26** | 636.1 MB |
| What fetches for the pages, mended | 5.8 MB | 5.8 MB | 0.99 | 6.2 MB |
| The three pages, in the morning | 446.0 MB | 568.8 MB | **1.28** | 617.6 MB |
| The three pages, before | 471.7 MB | 696.3 MB | **1.48** | 833.9 MB |

- **Whether the pages still grow can't be said.** Mended, the middle of each eighth was 457, 444, 517, 476, 558, 504, 526 and 578 MB. So whether it holds for eight hours has to be seen in eight hours.
- 2,399 changes by `non` and 252 answers, and none was refused. The slowest command took 9.9 seconds, in the morning 7.7. "What a slow command waits for" below says why.
- The server wrote 509 MB, as in the morning. The data was 10.7 MB at the end.
- **A change costs the server the same all day:** 33 ms of a processor in the first eighth and 31 ms in the last. In the morning it was 64 and then 364 ms. Over the whole day the server had a processor for 90 seconds, and in the morning for 488.

The same day squeezed into nine minutes, with three windows in the browser of the tests, shows what each mend did. The numbers are for each change, in the first and in the last sixth of the day:

| | Before | With the first mend | With all of them |
|---|---|---|---|
| Calls for one whole issue | 12.6, then 98.5 | 0.8, then 0.7 | 0.7, then 0.7 |
| What they took | 39 ms, then 257 ms | 2.0 ms, then 2.2 ms | 1.6 ms, then 1.6 ms |
| What the calls for the owner's history took | 21 ms, then 44 ms | 21 ms, then 36 ms | 2.0 ms, then 4.2 ms |
| The server had a processor for | 374 seconds | 108 seconds | 59 seconds |
| Load | not noted | 8 to 19 | 3 to 31 |

**The browser of the tests isn't a measure for this.** Before the mends the same day ended in it with 2.10 times the memory of the pages, and the two processes that fetch and draw for them grew from 165 to 2,091 MB. In the app the one that fetches had 6.8 MB at the end.

**What a slow command waits for: the disk, and its turn.** The same day was run once more from 10:30 on, with one byte written to the same disk again and again beside it, without Nonlinear. 220 commands took over 0.7 seconds, nearly all of them in three minutes in which builds and tests wrote to that disk too. The slowest took 7.6 seconds. In these minutes the one byte alone took up to 2.0 seconds. Changes are saved one after the other, and each waits until the disk has it, so that a power cut takes nothing away. So ten agents at once wait for each other, and one stall is paid by all of them. Of 151 commands over 2 seconds, 141 had such a stall in them. `non` itself took 1.3 seconds to start once. Nothing was changed for this. The data of the owner lies on the Mac's own disk, and there it wasn't measured.

**Not tried:** eight real hours, the Mac asleep, and a disk that is pulled out.

## 6. What doing nothing costs

The finished app with 5,000 issues and one window. After five minutes without a change, five more were measured. The Mac called the window hidden, and the load was 13 to 30. This is from before the mends.

| | Memory | Of one processor | Written to the disk |
|---|---|---|---|
| The app with its server | 35.6 MB | 0.13% | 196 KB |
| The page | 103.8 MB | 0.11% | 0 |
| What fetches and draws for it | 17.7 MB | 0.06% | 0 |
| Together | 157.1 MB | 0.30% | 196 KB |

**Not tried:** the same with a window in sight, which draws, and for longer than ten minutes.

## 7. What a change costs the server

Not asked for, but it showed in the long day. Processor time of the server for one comment by `non`, with one window open. Mended: at a load of about 10.

| Open window | 200 issues, before | Mended | 5,000 issues, before | Mended |
|---|---|---|---|---|
| none | 1.6 ms | 2.6 ms | 4.9 ms | 6.6 ms |
| Board | 6.9 ms | 5.8 ms | 16.4 ms | 14.3 ms |
| Waiting on you | 6.4 ms | 5.6 ms | 15.7 ms | 14.2 ms |
| Work | 9.7 ms | 8.2 ms | 29.2 ms | 30.2 ms |
| Page of an issue | 18.8 ms | 15.0 ms | 110.7 ms | 33.6 ms |
| Crew | 11.6 ms | 8.5 ms | 118.8 ms | 26.2 ms |

The call `crew` alone took 80 ms with 5,000 issues, and takes 8 now.

Each change wrote about 150 KB to the disk.

## Findings

Mended today, each in a commit of its own:

1. The history had a line "You changed a setting, inbox.visited" for each look at the Inbox.
2. On a narrow board "Overdue by 1102 days" ran over the edge of its card, and "agent-l" was broken into "agen" and "t-l".
3. In My issues a title in a narrow window ended after two words, beside empty room.
4. The whole page of My issues and of the board could be moved out of the window, with its head, because words that only VoiceOver reads made it longer.
5. VoiceOver heard "1 times stuck", and "Go on writing" for each draft without which one.
6. On the page of an issue a handoff said "let it go", while the agent still had the issue.

Then these, that stood here as not mended:

1. **"Waiting on you" asked for more and more as the day went on,** for two reasons. Everything about an issue was asked for anew whenever the crew changed, and each claim is such a change, though only the names of the crew stand in there. The server says now when a name changes. And the page let go of all issues that it watches, and watched them anew, whenever one came to them: beyond 30 that meant asking again. `proof.spec.ts` counts the calls after 45 answers.
2. Each window read the owner's history again after every change, up to 1,000 lines. Now only the window in front asks, and the server gives only what can still go back: 0.4 KB in place of 316 KB after 1,000 comments of the owner. ⌘Z itself asks at each press, and takes nothing back if it gets no answer within three seconds.
3. The call `crew` read what everybody owns, did in the last day and has as pull requests. Only the page of one agent shows that, and asks for it by itself. That call takes 38 ms in the test data, where each agent did over 1,000 things in one day.
4. In All issues the arrows, J and K did nothing until Tab was pressed seven times. Now the first of them finds the list on every page with one, also in the crew, the trash, the history and the drafts.
5. Esc leaves a page that was opened from another one: an issue, its history, a file, the inner pages of a project, the history.
6. After an answer is sent, the next question is open and has the keyboard, and VoiceOver hears both.
7. A fact of the shared brain that is for no project folds out in Search.
8. The history calls settings by names. A picker without a choice says its name once. An agent's name has no capital letter in "agent-k's pick".
9. On My issues the keys S, P, L and A work. That came with another branch.

Not mended:

1. **There is no larger text,** and Preferences finds "text size" and leads to the font. See point 4 above. It gets a piece of work of its own.
2. In a field Esc does what it did: where the field has no use for it, nothing. So whoever writes a comment gets out of the field with Tab, and then Esc leaves the page.
3. In the test data an agent's own page in the crew costs 38 ms for each change while it is open.
4. A command of `non` can take seconds while something else keeps the disk busy. See "A long day".

## What nobody tried

Other Macs, an older macOS, a real mouse, VoiceOver, a Mac that sleeps, a disk that is pulled out, eight hours at a stretch, and the owner without a manual.

## To run it again

`AGENTS.md` says how, at "The proof of the window".
