---
title: Change a project’s settings
chapter: Issues and the board
words: [edit project, project state, dates, priority, lead, labels, trash project]
files: [web/src/screens/project/live.tsx, web/src/screens/project/settings.tsx, web/src/screens/project/place.tsx, web/src/screens/trash/into-trash.tsx]
gallery: [ProjectSettings]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
Update a project’s details—name, goal, colored mark, state, priority, labels, dates, and lead—or move the project into `screen:/trash`.

## Steps

1. Open the project from the sidebar, press the project’s name at the top left, and choose `button:Settings of this project`.
2. Edit **Name** or **What it is for** directly; press Enter (or `key:send` in **What it is for**) or leave the field to save.
3. Under **Mark**, pick a color, and under **State**, choose `button:Planned`, `button:Started`, `button:Paused`, `button:Completed`, or `button:Canceled`.
4. Under **Priority, labels**, choose a priority level and tick any team labels for this project.
5. Under **From, to**, press the date button to set a start date, due date, or range.
6. Under **Who leads it**, pick an agent (or **Nobody**). If that agent is also the project’s orchestrator (an agent set up to coordinate the project), a **called here** field lets you give it a name used only in this project.
7. To remove the project, press `button:Put this project in the trash…`, check what goes along, and press `button:Put it in the trash`.

## Good to know

- Picker and date changes save immediately, and the top right shows **Everything is saved**, **Saving…**, or **Not everything is saved**.
- Every edit and trashing a project can be undone with `key:undo`.
- Trashing a project is blocked if any agent holds a `word:claim` in it; end those claims or wait until they finish first. Restoring the project from `screen:/trash` brings its issues back too.
