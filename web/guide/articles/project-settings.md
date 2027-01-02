---
title: Settings of a project
chapter: Issues and the board
screens: [/project/:project/settings]
does: [change-project-settings]
related: [project, shared-brain, new-project]
words: [project settings, goal, state, priority, dates, lead, trash project]
files: [web/src/screens/project/live.tsx, web/src/screens/project/settings.tsx, web/src/screens/project/place.tsx]
gallery: [ProjectSettings]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
This screen lets you update everything about one project: its name, what it is for, colored mark, state, priority, labels, start and due dates, lead, and the button to move it to Trash. Open it by pressing the project’s name at the top left and choosing `button:Project settings`.

## Good to know

- Picker and date changes save right away; text fields save when you press Enter (or `key:send` in **Description**) or leave the field. The top right shows whether everything is saved.
- Labels come from the project’s team; create new ones on `screen:/team/:team/settings/labels`.
- Moving a project to Trash sends its issues, files, and Shared brain entries to `screen:/trash` together. Review any claims listed before you confirm. They end when you move the project.
- Decisions answered on this project’s issues that belong to the whole team or to another project stay in the shared brain even if this project goes to the trash.
