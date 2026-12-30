---
title: History of an issue
chapter: Issues and the board
screens: [/issue/:issue/history]
does: [see-who-changed-what]
related: [undo, history, issue]
words: [audit, log, changes, timeline, revert]
files: [web/src/screens/history/live.tsx, web/src/screens/history/history.tsx, web/src/screens/history/past.ts]
gallery: [prefs?show=History, prefs?show=HistoryOneSteps]
checked: 2026-12-30 c4bf7a38b9
tried: not yet
---
This screen lists every change made to one issue, newest first, showing who made it, what stood there before, and what stands there since. Open it from `button:Show the history` on the issue’s page.

## Good to know

- Lines that can be taken back show an `button:Undo…` or `button:Undo all` button on the right. This page always asks first, because the same step may have changed more than this issue.
- Notes at the bottom explain why certain entries—such as claims, answers, or newly added items—cannot be undone. See [What you can undo](guide:undo).
- To see changes across every issue and setting in Nonlinear, open `screen:/history` from the three-dots menu on `screen:/team/:team/issues` or from the [command menu](guide:command-menu).
