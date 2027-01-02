---
title: Change a project’s settings
chapter: Issues and the board
words: [edit project, project state, dates, priority, lead, labels, trash project]
files: [web/src/screens/project/live.tsx, web/src/screens/project/settings.tsx, web/src/screens/project/place.tsx, web/src/screens/trash/into-trash.tsx]
gallery: [ProjectSettings]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
Use `button:Project settings` to edit a project’s details or move it to `screen:/trash`.

## Steps

1. Open the project from the sidebar, press the project’s name at the top left, and choose `button:Project settings`.
2. Edit **Name** or **Description** directly; press Enter (or `key:send` in **Description**) or leave the field to save.
3. Under **State**, choose `button:Planned`, `button:Started`, `button:Paused`, `button:Completed`, or `button:Canceled`.
4. Under **Dates**, set a start date, an end date, or both.
5. Under **Lead**, pick an agent (or **No lead**).
6. Open `button:More options` to choose a **Color**, a **Priority** and any team **Labels** for this project.
7. To remove the project, choose `button:Move project to Trash…`. Review what will move with it, then choose `button:Move to Trash`.

## Good to know

- Picker and date changes save immediately, and the top right shows **Everything is saved**, **Saving…**, or **Not everything is saved**.
- Use `key:undo` to reverse an edit or a move to Trash.
- Trashing a project is blocked if any agent holds a `word:claim` in it; end those claims or wait until they finish first. Restoring the project from `screen:/trash` brings its issues back too.
