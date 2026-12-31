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
Open `screen:/roadmap` and choose **New initiative**. Enter a name, describe the goal, select the projects and choose **Save initiative**.

## Good to know

- A project can belong to several initiatives. Choose a parent initiative to group smaller goals under a larger one. The parent counts each project once, even if several initiatives include it.
- Select a project’s end date or choose **Set dates** to set the start and end. Choose **Timeline** to compare dates and move a project. Use **Undo** to take back a change.
- Moving an initiative to Trash keeps its projects. Restore the initiative to bring back the group.
- Agents can see initiatives and project dates with `non:roadmap`. For projects you add directly, the goal also appears in issue briefs for agents with access to the team.
