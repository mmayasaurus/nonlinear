---
title: Add a label or make a new one
chapter: Issues and the board
words: [tag, category, group, color, pick one, labels]
files: [web/src/screens/issue/facts.tsx, web/src/screens/issues/change-menu.tsx, web/src/screens/team/labels.tsx, web/src/screens/team/live.tsx]
gallery: [issue?show=page, issues]
checked: 2026-12-30 2d388c0f10
tried: not yet
---
A label is a short colored tag you put on issues to group or filter them any way you like. You add existing labels right on an issue or board, and create new labels or label groups in your team’s settings.

## Steps

1. To add labels on `screen:/issue/:issue`, press **Labels** in the right-hand column, then tick the labels you want.
2. To add labels on `screen:/team/:team/issues` or a project’s issues, focus a card or row (or select several) and press `key:label`—or press `button:Label` in the selection bar—then tick the labels you want.
3. To make a new label, open `screen:/team/:team/settings/labels`. You can reach it from the team name at the top left (under **Settings of this team**, then **Labels**) or via the **settings of the team** link at the bottom of an issue’s **Labels** picker.
4. Press `button:Add a label` (or `button:Add a group` to start a new group with its first label).
5. Type a name, pick a color, optionally choose a **Group**, and press `button:Add it`.

## Good to know

- Inside a label group, turning on **Only one of these on an issue** makes picking a second label from that group replace the first.
- On `screen:/team/:team/settings/labels`, each label’s three-dots menu lets you rename it, change its color, move it to another group, join two labels together (moving all issues to the second label), or put it in the trash.
- The **I want to see it** label cannot be renamed or joined. Any issue wearing it always requires your own check before it is done.
- Adding or removing labels on issues can be undone with `key:undo`. A newly created label cannot be undone—put it in the trash instead.
