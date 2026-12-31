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
Projects open on **Plan**, which shows the goal, lead, progress on each milestone and latest update. Press `button:Add project goal` or `button:Edit` to write the goal. It’s saved when you leave the field.

## Good to know

- Milestones divide a project into stages you complete in order. Press `button:Add a milestone` and enter a name, such as “Beta”. You can set a due date by day, month, quarter or year.
- Drag the dots to the left of a milestone to reorder it. Use its menu to edit it or choose `button:Move to Trash`. Its issues stay in the project.
- Choose **Milestone** on an issue, in `screen:/new` or for [several issues](guide:select-several) at once. The first unfinished milestone is the current one. When issues are otherwise equal, agents see those in it first.
- Press a number, such as “3 of 9 done”, to see those issues. Canceled issues and duplicates aren’t counted.
- **Issues, week by week** shows progress over time. By default, after three full weeks it estimates a finish date using your fastest and slowest weeks. Change the number of weeks under `button:More options`.
- Each update marks the project **On track**, **At risk** or **Off track**. Nonlinear adds the counts since the last update. No one can edit those numbers.
- Agents can draft an update with `non:update`. Review the draft here or in `screen:/inbox`. Only you can publish it. Published updates can’t be changed.
- Under **Depends on**, choose which projects should finish first. Until they do, agents see this project’s issues after other work, except urgent ones. They can still claim them.
- Use `screen:/project/:project/settings` to change the name, mark, labels and priority.
