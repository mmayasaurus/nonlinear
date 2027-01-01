---
title: All issues
chapter: Issues and the board
screens: [/team/:team/issues]
does: [look-quickly, move-a-card, move-a-card-by-keyboard, select-several, filter-issues, change-what-shows]
related: [flags, claims, command-menu]
keys: [list, board]
words: [board, list, table, calendar, timeline, map, dependencies, kanban, columns, tasks, tickets]
files: [web/src/screens/issues/]
gallery: [issues, issues?layout=board]
checked: 2026-12-30 7046526b4
tried: not yet
---
Choose a view at the top left or in the command menu, or [save a view](guide:saved-views) to return to later. Each team and project remembers your choice. Filters and search words stay in place when you switch.

## Good to know

- `button:List` (`key:view-list`) shows compact rows.
- `button:Board` (`key:view-board`) shows cards in columns.
- `button:Table` (`key:view-table`) lets you edit cells, including [custom fields](guide:custom-fields). Press Enter to edit and again to save. Choose columns in `button:Display`.
- `button:Calendar` (`key:view-calendar`) shows issues by due date. Drag an issue to a day to change its due date.
- `button:Timeline` (`key:view-timeline`) shows project and issue dates. Drag a bar to move it or an end to change a date. Without a planned start, the first work claim marks when work began.
- `button:Map` (`key:view-map`) shows dependencies between unfinished issues. Draw a line from the issue that needs to finish first to the one that waits for it. Use `button:Display` to measure the longest chain in steps or planned days.
- Finished columns on the board start folded into narrow strips so active work has room. Press a strip to open it, or drag a card straight onto it.
- If your team hides a status column, any matching issues in it are counted below the board with a link to show them.
- You can search titles and issue numbers inside this view with the magnifying glass (`button:Search in this view`), or jump straight to `screen:/search` with `button:Search everything`.
- Press the menu beside `button:New issue` at the top right to open `screen:/history` or `screen:/trash`.
- [Read the flags](guide:read-flags) explains the marks that always show on cards and rows.
- Go to any row or card and press `key:look` to see what is in it, or press `key:status`, `key:priority`, `key:label`, or `key:owner` to change it without opening it.
