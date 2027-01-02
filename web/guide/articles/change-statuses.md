---
title: Change a team’s statuses
chapter: Issues and the board
words: [rename status, reorder status, hide status, add status, workflow, columns]
files: [web/src/screens/team/live.tsx, web/src/screens/team/statuses.tsx, web/src/screens/team/kinds.ts]
gallery: []
checked: 2026-12-30 2bca44ef07
tried: not yet
---
Give a team’s statuses any names and order you like, hide optional columns you do not use, or add extra statuses that behave like an existing kind.

## Steps

1. Open `screen:/team/:team/settings/statuses` (press the team name at the top left, choose `button:Team settings`, then press the **Statuses** tab).
2. To rename a status, click its name, type the new name, and press Enter (or click away).
3. To change the order, drag the dotted grip on the left of a row—or focus the row, press Tab to reach its grip, and move it with the keyboard.
4. To hide or show an optional status, toggle its **Shown** / **Hidden** switch on the right.
5. To add a new status, press `button:Add a status` (or `button:Resume draft` if you already started one), type a **Name**, pick a behavior under **Status type**, and press `button:Add status`.

## Good to know

- Renaming or reordering a status does not change how Nonlinear treats it—the built-in meaning stays shown beside each name.
- At least one **To do**, **In progress**, **Needs a check**, and **Done** status must stay shown, so those show **Always shown** instead of a switch.
- A new status gets the same mark as the kind you chose and stands right after it. You can base a new status on **Backlog**, **To do**, **In progress**, **In review**, **Needs a check**, **Done**, or **Canceled**.
- If no issue has a status, open **…** beside it and choose **Change type**. Each team needs at least one status of every type so issues can move between teams.
- If no issue has ever used a status you added, choose `button:Move to Trash…` in that menu. You can also undo adding it with `key:undo`.
