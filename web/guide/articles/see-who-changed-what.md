---
title: See who changed what and take it back
chapter: Issues and the board
words: [history, undo, revert, audit, agents, rollback]
files: [web/src/screens/history/live.tsx, web/src/screens/history/history.tsx, web/src/screens/history/undo-changed.tsx, web/src/screens/shell/undoing.tsx]
gallery: [prefs?show=History, prefs?show=HistoryAll, prefs?show=HistoryChanged]
checked: 2026-12-30 c4bf7a38b9
tried: not yet
---
Every change made by you, an agent, or Nonlinear is logged with who made it, when, and what stood there before. You can inspect that log and take back eligible changes on `screen:/issue/:issue/history` or across everything in `screen:/history`.

## Steps

1. To see one issue’s log, open the issue and press `button:Show the history` in **Activity** or in the three-dots menu.
2. To see changes across all of Nonlinear, open the three-dots menu on `screen:/team/:team/issues` and choose `button:History`—or press `key:command`, choose **History**, and press Enter.
3. To narrow who appears, press `button:Everyone`, `button:Agents`, or `button:You` at the top right.
4. To load older lines, scroll to the bottom and press `button:Show earlier ones`.
5. To take a change back, press `button:Undo` (or `button:Undo all` when several changes happened in one step) on the right side of that line.
6. In the history of one issue, or if the step changed more than one thing, Nonlinear asks first. Check what it says and press `button:Undo all` to confirm or `button:Cancel` to stop.
7. If someone changed the same field since then, compare both values and choose `button:Keep what’s there` or `button:Put back the old one` (or `button:Put it back anyway`).

## Good to know

- Nothing is erased when you undo. The undo itself is recorded in the history, and the message at the bottom offers `button:Do it again` if you change your mind.
- To take back your most recent change without opening History, press `key:undo` or choose `button:Undo the last change` in the [command menu](guide:command-menu).
- See [What you can undo](guide:undo) for which changes cannot go back and what to do instead.
