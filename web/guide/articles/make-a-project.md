---
title: Add a project
chapter: Issues and the board
words: [new project, create project, add project, goal, lead, mark]
files: [web/src/screens/project/live.tsx, web/src/screens/project/new.tsx, web/src/screens/shell/sidebar.tsx]
gallery: [ProjectNew]
checked: 2026-12-30 6e01e3f69f
tried: not yet
---
Add a project inside the active team to group related issues under one goal, mark, lead, and shared brain.

## Steps

1. Make sure the team you want is selected at the top left of the sidebar.
2. Open `screen:/projects/new` by pressing the plus button beside **Projects** in the sidebar, pressing `button:Add a project` when the team has none yet, or choosing **Add a project** in `key:command`.
3. Type a **Name** for the project (the only required field). To add several at once, paste a list there instead: a name, below it what it is for, then an empty line. You see all of them before you press the button.
4. Optionally fill in **Description**—every agent reads this before starting work on any issue in the project.
5. Optionally choose a color under **Color** and pick yourself or an agent under **Lead**.
6. Press `button:Add` (the button shows your project’s name, or `button:Add project` while empty), or press Enter in **Name**, or `key:send` in **Description**.

## Good to know

- Closing the dialog with `button:Cancel` or `key:back` keeps your inputs as a draft for that team in `screen:/drafts`.
- Everything else—state, priority, labels, and start or due dates—lives in `screen:/project/:project/settings` once the project exists.
- If you have no team yet, the dialog offers `button:Add a team` first because every project belongs to a team.
- Press `key:undo` to move a new project to `screen:/trash` before anyone changes or uses it. Later, use `screen:/project/:project/settings` or the project’s title menu.
