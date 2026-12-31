---
title: A project’s issues
chapter: Issues and the board
screens: [/project/:project/issues]
does: [look-quickly, move-a-card, select-several, filter-issues, change-what-shows, read-flags]
related: [project-plan, shared-brain, project-settings]
keys: [list, board]
words: [project, board, list, group, scope]
files: [web/src/screens/project/live.tsx, web/src/screens/project/place.tsx, web/src/screens/project/top.tsx, web/src/screens/issues/screen.tsx]
gallery: [issues]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
A project groups related issues within one team. This screen shows only that project’s issues in any of the [six issue views](guide:issues). Each project keeps its own filters, order, and display choices.

## Good to know

- Pressing `button:New issue` at the top right starts a new issue already set to this team and project.
- Press the project’s name at the top left to open `screen:/project/:project/settings` (`button:Project settings`), jump to `screen:/project/:project/brain` (`button:Shared brain`), or move the project to Trash (`button:Move to Trash…`).
- Portraits beside `button:New issue` show up to five agents working in this project, with the project’s lead first.
- Use the tabs in the head to switch between **Issues**, **Plan** (see [A project’s plan](guide:project-plan)), **Room** (see [Rooms](guide:rooms)), and **Shared brain**.
