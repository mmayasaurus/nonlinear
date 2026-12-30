---
title: All issues
chapter: Issues and the board
screens: [/team/:team/issues]
does: [look-quickly, move-a-card, move-a-card-by-keyboard, select-several, filter-issues, change-what-shows]
related: [flags, claims, command-menu]
keys: [list, board]
words: [board, list, kanban, columns, tasks, tickets]
files: [web/src/screens/issues/]
gallery: [issues, issues?layout=board]
checked: 2026-12-30 7046526b4
tried: not yet
---
This screen shows all issues of the team selected at the top left of the sidebar. Switch between `button:Board` for columns of cards and `button:List` for compact rows.

## Good to know

- Finished columns on the board start folded into narrow strips so active work has room. Press a strip to open it, or drag a card straight onto it.
- If your team hides a status column, any matching issues in it are counted below the board with a link to show them.
- You can search titles and issue numbers inside this view with the magnifying glass (`button:Search in this view`), or jump straight to `screen:/search` with `button:Search everything`.
- Press the three-dots menu beside `button:New issue` at the top right to open `screen:/history` or `screen:/trash`.
- [Read the flags](guide:read-flags) explains the marks that always show on cards and rows.
- Go to any row or card and press `key:look` to see what is in it, or press `key:status`, `key:priority`, `key:label`, or `key:owner` to change it without opening it.
