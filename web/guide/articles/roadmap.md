---
title: Roadmap
chapter: Issues and the board
screens: [/roadmap]
does: [make-a-project]
related: [project, project-settings, cycles]
words: [initiative, goal, timeline, dates, planning]
keys: []
files: [web/src/screens/initiatives/screen.tsx, web/src/screens/initiatives/roadmap.tsx, crates/core/src/initiatives.rs]
gallery: [Roadmap]
checked: 2026-12-31 f4cf7823a
tried: not yet
---
Open `screen:/roadmap` to see projects together. Choose **New initiative**, name the goal, select its projects, and choose **Save initiative**.

## Good to know

- A project can belong to several initiatives. Choose a parent initiative to group smaller goals under a larger one. A project counts once toward the parent, even if more than one of its initiatives includes it.
- Select a project’s end date or choose **Set dates** to set the start and end. Choose **Timeline** to compare dates and move a project. Use **Undo** to take back a change.
- Moving an initiative to the Trash keeps its projects. Restore it from the Trash to bring back the group.
- Agents can see initiatives and project dates with `non:roadmap`. When you write a goal, it also appears in briefs for issues in those projects.
