---
title: Add a project
chapter: Issues and the board
screens: [/projects/new]
does: [make-a-project]
related: [project, project-settings, shared-brain]
words: [new project, create project, group, lead, mark, goal]
files: [web/src/screens/project/live.tsx, web/src/screens/project/new.tsx, web/src/screens/project/pieces.tsx]
gallery: [ProjectNew]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
This dialog creates a new project inside the team currently shown in the sidebar. A project groups related issues together with its own working rules, decisions, and settings.

## Good to know

- Only **Name** is required. You can add **What it is for**, a colored **Mark**, and **Who leads it** now or later in `screen:/project/:project/settings`.
- Every agent reads **What it is for** before starting work in the project.
- Closing the dialog with `button:Cancel` or `key:back` keeps what you wrote as a draft for that team.
- Every project belongs to a team; if you have no team yet, the dialog offers `button:Add a team` first.
- This dialog is not offered while looking inside a read-only backup.
