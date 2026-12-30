# Stage 1b: what was proved about the window, and what wasn't

Stage 1b is the window: the Mac app in which the owner sees, changes and answers what agents do. The design names five points under "It works when". This page says what was tried for each, what came out, and what nobody has tried yet. All of it was measured on 2026-12-30, between 5:00 and 6:30 in the morning.

**The Mac:** an Apple M5 Pro with 18 cores and 48 GB of memory, macOS 27.3.1. Some twenty other programs were building and testing on it the whole time. So each number has the load beside it that the Mac gave for the last minute.

**The programs:** the app, the server and `non`, built as for a release. The app was the build for tries: the same program, but it takes orders, and it has a home and a data folder of its own. The data was made up. What was measured in the browser of the tests (Playwright's WebKit) says so.

| | Point | Result |
|---|---|---|
| 1 | A change shows in every window within a second | **Holds** in the run at once. After 20 minutes out of sight nearly: 2 of 2,000 were later, the slowest by 33 ms |
| 2 | 5,000 issues: the board is there within a second, and carrying a card is smooth | **Holds** |
| 3 | The owner needs no manual | **Not tried.** That is the owner's part |
| 4 | Every screen with the keyboard alone, and by its accessibility tree | **Holds,** with the findings below. VoiceOver itself wasn't tried |
| 5 | No text is cut off in Lexend at 960 × 640 | **Holds since the mends of today.** With larger text it doesn't |
| | A long day | **Holds, but only just.** Squeezed into 20 minutes, the pages end with 1.48 times the memory of the first eighth, and 1.5 was the limit. Eight real hours weren't tried |

## 1. Ten windows side by side

Ten windows of the app: four lists, three boards and three pages of an issue. The first was closed with its red button, three were in the Dock, and the others lay over each other. The title of one issue was changed 200 times, by turns with the real `non` and with the call that the window itself sends. The time runs from before `non` is started until the title stands in the page.

| Run | Load | Half within | Slowest | Over 1 second | Never there |
|---|---|---|---|---|---|
| At once | 8.2 to 6.8 | 83 to 125 ms | 557 ms | 0 of 2,000 | 0 |
| Out of sight for 21 minutes | 14.6 to 14.9 | 286 to 312 ms | 2,586 ms | 37 of 2,000 | 0 |
| Out of sight for 20 minutes, once more | 8.1 to 12.2 | 297 to 324 ms | 1,033 ms | 2 of 2,000 | 0 |

- **The Mac called all ten windows hidden** in every run, also the one in front. So this is the hard case, and windows in sight were tried only in the browser of the tests: 40 changes in ten windows, six times, at most 136 ms after each was saved.
- **What came late came late everywhere at once.** In the second run it was three or four changes, each in all windows. For the two of the third run the answer to whoever made the change took 358 of the 1,033 ms. A change is only answered once the disk has it, and the data lay on an outside disk that everybody shared. One byte written there without Nonlinear took up to 1,373 ms, and 6 of 100 took over 400 ms.
- **After 20 minutes out of sight** a change took about three times as long as at once: half of them came within 0.3 seconds instead of 0.1. The load was higher, too, so it isn't known how much of that comes from being out of sight.
- **With only 150 ms between two changes** some lists went on to the newer title and never showed the one between: 155 of 2,000. With 350 ms it happened 5 times in the second run, and never in the first and the third.

**Not tried:** a made-up clock in the app. In the browser of the tests one window's clock was put on by 20 minutes, and it had caught up before the next change.

## 2. 5,000 issues

| | Load | 5,000 issues | 20,000 issues |
|---|---|---|---|
| The app starts, until its first screen, 10 times | 10.2 to 12.1 | 379 to 432 ms | not tried |
| One more window of the app on the board, until its first cards, 10 times | 10.2 to 12.1 | 243 to 258 ms | not tried |
| Browser: a page on the board, until its first cards, 10 times | 3.3 to 5.2 | 227 to 254 ms | 501 to 2,886 ms; 9 of 10 within 780 ms |
| Browser: a click on "All issues", until its first cards, 10 times | 3.3 to 5.2 | 52 to 65 ms | 105 to 139 ms |
| Browser: pictures while a card is carried for some 20 seconds | 3.3 to 5.2 | 1,401, the slowest 23 ms, 0 over 32 ms | 1,364, the slowest 22 ms, 0 over 32 ms |

The app starts on "Waiting on you" and not on the board. An earlier run with 20,000 issues at load 3.3 had 481 to 513 ms for all ten pages.

**Not tried:** carrying a card in the app itself with a real mouse, and a screen with 120 pictures a second.

## 3. The keyboard alone

Every screen with real data was gone through once with Tab, the arrows, Enter and the shortcuts. On all 33 pages Tab gets to everything that can be pressed or written in. What is done by keys from start to end in a test that stays:

| Screen | Where |
|---|---|
| New issue, Search, command menu, shortcuts | `real-new-and-find.spec.ts` |
| List, board, page of an issue | `real.spec.ts`, `real-late.spec.ts` |
| Crew | `real-crew.spec.ts` |
| AI plans | `real-usage.spec.ts` |
| Trash, your name, a team in the first start | `real-preferences.spec.ts` |
| New team, new project, statuses | `real-teams.spec.ts` |
| Waiting on you, Inbox, My issues, a project with its shared brain and settings, a team's name, history, drafts | `proof.spec.ts` (new) |

Tried once by hand and in no test of its own: Appearance, Backups, AI accounts, Hooks, Labels, Proof, a file, Work, putting something back out of the trash, and all four steps of the first start.

Then six things were done with nothing but the accessibility tree: make an issue, find one, move one in the list and on the board, answer a question, undo, and open a file. All six can be done. Where somebody would stop stands under "Findings".

**Not tried:** VoiceOver itself. The tree says what it could read, and not how that sounds.

## 4. The widest font in the smallest window

All 33 pages in Lexend at 960 × 640, by the check that measures and by eye. Two had something wrong, the board and My issues, and both are mended: findings 2 to 4 below. What the check still says about the page of an issue is the room beside quiet buttons, 9 pixels, where no word is cut.

**Larger text:** Nonlinear has no setting for it, and doesn't ask the Mac for one: nearly all sizes are fixed numbers. So all text was made larger by a fifth in the page. Then three places break: "Waiting on you" and "Crew and accounts" in the sidebar lose their ends, the right half of the switches in Preferences, General is out of the window, and in Work "Show as a table" lies on a date. Changing the text size of the Mac itself wasn't tried, because that is a setting of whoever uses it.

## 5. A long day

Ten agents worked through the real `non`: file, claim, comment, change the priority, ask, hand off, finish, and check the work of another one. The owner answered and went from screen to screen. 2,400 changes are one every two minutes for each agent in eight hours. Here they were squeezed into 20 minutes, so "the first hour" is the first eighth.

In the finished app, with three windows, from 5:48 on, at a load of 9 to 15:

| | End of the first eighth | End | Times | Most |
|---|---|---|---|---|
| The app with its server | 43.9 MB | 49.0 MB | 1.12 | 54.9 MB |
| The three pages together | 471.7 MB | 696.3 MB | **1.48** | 833.9 MB |
| What fetches for the pages | 5.9 MB | 6.8 MB | 1.16 | 9.8 MB |

- **The pages were still growing at the end.** The middle of each eighth was 474, 457, 479, 493, 507, 530, 600 and 703 MB. So whether it holds for eight hours has to be seen in eight hours.
- 2,388 changes by `non` and 252 answers, and none was refused. The slowest command took 16.1 seconds. When, and why, wasn't looked into.
- The server had a processor for 407 seconds and wrote 505 MB. The data was 11 MB at the end.
- **A change cost the server three times as much at the end as at the beginning:** 83 ms of a processor in the first eighth and 242 ms in the last. Two things that windows ask for grow with the day. They stand under "Findings".

**The browser of the tests isn't a measure for this.** In it the same day ended with 2.10 times the memory of the pages, and the two processes that fetch and draw for them grew from 165 to 2,091 MB. In the app the one that fetches had 6.8 MB at the end.

**Not tried:** eight real hours, the Mac asleep, and a disk that is pulled out.

## 6. What doing nothing costs

The finished app with 5,000 issues and one window. After five minutes without a change, five more were measured. The Mac called the window hidden, and the load was 13 to 30, all of it from others.

| | Memory | Of one processor | Written to the disk |
|---|---|---|---|
| The app with its server | 35.6 MB | 0.13% | 196 KB |
| The page | 103.8 MB | 0.11% | 0 |
| What fetches and draws for it | 17.7 MB | 0.06% | 0 |
| Together | 157.1 MB | 0.30% | 196 KB |

**Not tried:** the same with a window in sight, which draws, and for longer than ten minutes.

## 7. What a change costs the server

Not asked for, but it showed in the long day: processor time of the server for one comment by `non`, with one window open.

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

Not mended, the weightiest first:

1. **After an answer is sent, nothing says so** to somebody who can't see it. The keyboard goes to the next question, while beside it the one that was just answered still stands. Tab leads into that one.
2. **"Esc: Close, or go back"** stands in the list of shortcuts, and does nothing on an issue, a file, the history, My issues, the Inbox, a project, the trash and Usage. It works in Search, Drafts, the crew and Preferences. ⌘[ does go back.
3. **A fact of the shared brain that Search finds opens nothing** if it belongs to no project: "This version has no page for that yet."
4. **In All issues the arrows and J and K do nothing** until Tab was pressed seven times. G and A don't help if that page is open already.
5. **On My issues the keys S, P, L and A do nothing** on an issue, though the list of shortcuts has them.
6. **Each window asks for the owner's history again after every change** of anybody, to know what ⌘Z would take back. If none of the owner's last 20 changes can go back, as after a row of answers, it asks for 200, and then for 1,000. In a day with many answers that was 330 to 350 KB for each window, up to 0.7 times for each change.
7. **"Waiting on you" asks for the issue of each question that was answered since,** and for all of them again and again: up to 17 times for each change, where one would do.
8. **The call `crew` takes the server about 80 ms with 5,000 issues,** and an open page of an issue or of the crew asks for it after every change.
9. **There is no larger text,** and Preferences finds "text size" and leads to the font. See point 4 above.
10. The history names other settings by their inner names too, such as "look.font".
11. In New issue VoiceOver hears "Priority Priority", "Project Project", "Label Label" and "Owner Owner" as long as nothing is chosen.
12. An agent's name gets a capital letter in "Agent-k’s pick", and nowhere else.

## What nobody tried

Other Macs, an older macOS, a real mouse, VoiceOver, a Mac that sleeps, a disk that is pulled out, eight hours at a stretch, and the owner without a manual.

## To run it again

`AGENTS.md` says how, at "The proof of the window".
