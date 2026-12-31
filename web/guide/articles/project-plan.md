---
title: A project’s plan
chapter: Issues and the board
screens: [/project/:project/plan]
does: [change-project-settings]
related: [project, project-settings, inbox]
words: [overview, milestone, update, on track, at risk, off track, progress, health, dependency, goal]
files: [web/src/screens/project/plan.tsx, web/src/screens/project/overview.tsx, web/src/screens/project/milestones.tsx, web/src/screens/project/updates.tsx, crates/core/src/milestones.rs, crates/core/src/updates.rs]
gallery: [planning?show=ProjectPlan, planning?show=ProjectStepAdd, planning?show=UpdateWrite]
checked: 2026-12-31 f4cf7823a
tried: not yet
---
A project opens here. You see what it’s for, its milestones with the progress of each, the latest update, and who leads it. Press `button:Edit` under the description to change it; it’s saved when you leave the field.

## Good to know

- A milestone is a part of the project that’s finished before the next one, such as “Beta”. Press `button:Add a milestone` to name one. Its due date can be a day, a month, a quarter, or a year.
- Drag a milestone by the dots on its left to move it, or use its menu to edit it or move it to Trash. Its issues stay in the project.
- To put an issue into a milestone, choose one under **Milestone** on the issue, in `screen:/new`, or for [several issues](guide:select-several) at once. The first unfinished milestone is current, even before the project starts. In `non:next`, it breaks ties after urgency, project dependencies, the current cycle, and priority. Older issues come next.
- Press a number, such as “3 of 9 done”, to see those issues. Canceled issues and duplicates aren’t counted.
- **Issues, week by week** shows how the work went. After three whole weeks, it estimates a finish date from your fastest and slowest weeks. Change the number of weeks under `button:More options`.
- An update says whether the project is **On track**, **At risk**, or **Off track**. Nonlinear adds what it counted since the last update. Nobody can edit those numbers.
- Agents can draft an update with `non:update`. You find it in `screen:/inbox` and here. Only you can publish it, and a published update can’t be changed.
- Under **Depends on**, choose the projects that have to finish first. Until then, agents see this project’s work last among urgent issues and last among other issues. They can still claim it.
- `screen:/project/:project/settings` has the rest: the name, the mark, labels, and priority.
