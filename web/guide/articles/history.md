---
title: History
chapter: Issues and the board
screens: [/history]
does: [see-who-changed-what]
related: [undo, issue-history, command-menu]
words: [audit, log, all changes, revert, activity]
files: [web/src/screens/history/live.tsx, web/src/screens/history/history.tsx, web/src/screens/history/past.ts, web/src/screens/issues/screen.tsx]
gallery: [prefs?show=HistoryAll, prefs?show=HistorySteps]
checked: 2026-12-30 7046526b4
tried: not yet
---
This screen shows every recorded change across all of Nonlinear—issues, labels, projects, teams, agents, backups, and settings—grouped by day with the newest first. Open it from the three-dots menu beside `button:New issue` on `screen:/team/:team/issues`, or by pressing `key:command` and choosing **History**.

## Good to know

- Each line about an issue links straight to that issue, unless it is in the trash.
- When a text is shortened, choose `button:Show both texts` to compare the full versions and copy either one before you undo the change.
- Changes made together in one step stand grouped under a single `button:Undo all` button so you can see every affected issue before taking them back.
- For changes to one issue alone, open `screen:/issue/:issue/history` from that issue’s page.
