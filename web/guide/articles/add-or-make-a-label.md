---
title: Add a label or make a new one
chapter: Issues and the board
words: [tag, category, group, color, pick one, labels]
files: [web/src/screens/issue/facts.tsx, web/src/screens/issues/change-menu.tsx, web/src/screens/team/labels.tsx, web/src/screens/team/live.tsx]
gallery: [issue?show=page, issues]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
Add existing `word:label|labels` right on an issue or board, and create new labels or label groups in your team’s settings to group or filter issues any way you like.

## Steps

1. To add labels on `screen:/issue/:issue`, press **Labels** in the right-hand column, then tick the labels you want.
2. To add labels on `screen:/team/:team/issues` or a project’s issues, focus a card or row (or select several) and press `key:label`—or press `button:Label` in the selection bar—then tick the labels you want.
3. To make a new label, open `screen:/team/:team/settings/issue-fields`. You can reach it from the team name at the top left (under `button:Team settings`, then **Issue fields**) or via the **team settings** link at the bottom of an issue’s **Labels** picker.
4. Press `button:Add a label` (or `button:Add a group` to start a new group with its first label).
5. Type a name, pick a color, optionally choose a **Group**, and press `button:Add label`.

## Good to know

- To rename, recolor, regroup, merge, or remove existing labels—or turn on **Only one of these on an issue** for a group—see [Rename, color, group, merge, or remove labels](guide:change-labels).
- Adding or removing labels on issues can be undone with `key:undo`. A newly created label cannot be undone—move it to Trash instead.
