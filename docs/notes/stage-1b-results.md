# Stage 1b: what was proved about the window, and what wasn't

Stage 1b is the window: the Mac app in which the owner sees, changes and answers what agents do. The design names five points under "It works when". This page says what was tried for each, what came out, and what nobody has tried yet. All of it was measured on 2026-12-30, between 5:00 and 7:35 in the morning.

**The Mac:** an Apple M5 Pro with 18 cores and 48 GB of memory, macOS 27.3.1. Some twenty other programs were building and testing on it the whole time, so it was never quiet. Each number has the load beside it that the Mac gave for the last minute.

**The disk:** all data lay on an outside disk that the others used too, because this work had no leave to write anywhere else. The data of the owner lies on the Mac's own disk. A change is answered only once the disk has it, so what a busy disk costs is in many of these numbers. Before the mends one byte written there without Nonlinear took up to 1,373 ms, and 6 of 100 took over 400 ms.

**The code:** commit af6718961, with all mends of today but one word. Where a number is from before the mends (commit 0aeba55cd), it says "before".

**The programs:** the app, the server and `non`, built as for a release. The app was the build for tries: the same program, but it takes orders, and it has a home and a data folder of its own. The data was made up. What was measured in the browser of the tests (Playwright's WebKit) says so.

| | Point | Result |
|---|---|---|
| 1 | A change shows in every window within a second | **The windows hold it:** at most 642 ms after a change was saved, in 4,000 showings. From the start of the change it was later whenever the disk stalled, in four of six runs |
| 2 | 5,000 issues: the board is there within a second, and carrying a card is smooth | **Holds** |
| 3 | The owner needs no manual | **Not tried.** That is the owner's part |
| 4 | Every screen with the keyboard alone, and by its accessibility tree | **Holds,** with the findings below. VoiceOver itself wasn't tried |
| 5 | No text is cut off in Lexend at 960 × 640 | **Holds since the mends of today.** With larger text it doesn't |
| | A long day | **Holds in 20 minutes:** the pages end with 1.28 times the memory of the first eighth, and 1.5 was the limit. They were still growing. Eight real hours weren't tried |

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

In the finished app, with three windows that the Mac called hidden, from 6:48 on, at a load of 3 to 17:

| | End of the first eighth | End | Times | Most |
|---|---|---|---|---|
| The app with its server | 44.3 MB | 44.1 MB | 1.00 | 51.9 MB |
| The three pages together | 446.0 MB | 568.8 MB | **1.28** | 617.6 MB |
| What fetches for the pages | 6.0 MB | 6.0 MB | 1.01 | 6.5 MB |
| The three pages, before | 471.7 MB | 696.3 MB | **1.48** | 833.9 MB |

- **The pages grew until the end.** The middle of each eighth was 425, 473, 484, 505, 518, 536, 556 and 568 MB. So whether it holds for eight hours has to be seen in eight hours.
- 2,394 changes by `non` and 252 answers, and none was refused. The slowest command took 7.7 seconds, and before 16.1. Why, wasn't looked into.
- The server had a processor for 487 seconds and wrote 509 MB. The data was 10.7 MB at the end.
- **A change cost the server six times as much at the end as at the beginning:** 62 ms of a processor in the first eighth and 364 ms in the last. The first finding that isn't mended says what grows.

**The browser of the tests isn't a measure for this.** Before the mends the same day ended in it with 2.10 times the memory of the pages, and the two processes that fetch and draw for them grew from 165 to 2,091 MB. In the app the one that fetches had 6.8 MB at the end.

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

Not asked for, but it showed in the long day. This is from before the mends: processor time of the server for one comment by `non`, with one window open.

| Open window | 200 issues | 5,000 issues |
|---|---|---|
| none | 1.6 ms | 4.9 ms |
| Board | 6.9 ms | 16.4 ms |
| Waiting on you | 6.4 ms | 15.7 ms |
| Work | 9.7 ms | 29.2 ms |
| Page of an issue | 18.8 ms | 110.7 ms |
| Crew | 11.6 ms | 118.8 ms |

Each change wrote about 150 KB to the disk.

## Findings

Mended today, each in a commit of its own:

1. The history had a line "You changed a setting, inbox.visited" for each look at the Inbox.
2. On a narrow board "Overdue by 1102 days" ran over the edge of its card, and "agent-l" was broken into "agen" and "t-l".
3. In My issues a title in a narrow window ended after two words, beside empty room.
4. The whole page of My issues and of the board could be moved out of the window, with its head, because words that only VoiceOver reads made it longer.
5. VoiceOver heard "1 times stuck", and "Go on writing" for each draft without which one.
6. On the page of an issue a handoff said "let it go", while the agent still had the issue.

Not mended, the weightiest first:

1. **"Waiting on you" asks for more and more as the day goes on.** It goes on asking for the issue of each question that was answered since it was opened. In a day squeezed into nine minutes with three windows in the browser, the server's log had 13 such calls for each change at the beginning and 99 at the end, after 252 answers. They took 39 ms for each change, and then 257. A comment on another issue causes none. A claim on another issue causes 8 after 50 answers, and 24 after 150. `goesBy` in `web/src/store/store.ts` calls every fetched issue old when the crew changes, which may be why. That wasn't shown.
2. **After an answer is sent, nothing says so** to somebody who can't see it. The keyboard goes to the next question, while beside it the one that was just answered still stands. Tab leads into that one.
3. **"Esc: Close, or go back"** stands in the list of shortcuts, and does nothing on an issue, a file, the history, My issues, the Inbox, a project, the trash and Usage. It works in Search, Drafts, the crew and Preferences. ⌘[ does go back.
4. **A fact of the shared brain that Search finds opens nothing** if it belongs to no project: "This version has no page for that yet."
5. **In All issues the arrows and J and K do nothing** until Tab was pressed seven times. G and A don't help if that page is open already.
6. **On My issues the keys S, P, L and A do nothing** on an issue, though the list of shortcuts has them.
7. **Each window asks for the owner's history again after every change** of anybody, to know what ⌘Z would take back. If none of the owner's last 20 changes can go back, as after a row of answers, it asks for 200, and then for 1,000. In a day with many answers that was 330 to 350 KB for each window, up to 0.7 times for each change.
8. **The call `crew` takes the server about 80 ms with 5,000 issues,** and an open page of an issue or of the crew asks for it after every change.
9. **There is no larger text,** and Preferences finds "text size" and leads to the font. See point 4 above.
10. The history names other settings by their inner names too, such as "look.font".
11. In New issue VoiceOver hears "Priority Priority", "Project Project", "Label Label" and "Owner Owner" as long as nothing is chosen.
12. An agent's name gets a capital letter in "Agent-k’s pick", and nowhere else.

## What nobody tried

Other Macs, an older macOS, a real mouse, VoiceOver, a Mac that sleeps, a disk that is pulled out, eight hours at a stretch, and the owner without a manual.

## To run it again

`AGENTS.md` says how, at "The proof of the window".
