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

- Arrange milestones in the order you plan to finish them. Press `button:Add a milestone` and enter a name, such as “Beta”. You can set a due date by day, month, quarter or year.
- Drag the dots to the left of a milestone to reorder it. Use its menu to edit it or choose `button:Move to Trash`. Its issues stay in the project.
- Choose **Milestone** on an issue, in `screen:/new` or for [several issues](guide:select-several) at once. The first unfinished milestone is current even before the project starts. When issues otherwise rank equally, agents see the current milestone’s issues first.
- Press a number, such as “3 of 9 done”, to see those issues. Canceled issues and duplicates aren’t counted.
- **Issues, week by week** shows progress over time. By default, estimates start after three full weeks of active work. Nonlinear looks at up to eight recent active weeks and compares the fastest and slowest two-week stretches. If you add at least as many issues as you finish, it won’t show a finish date. Choose when estimates start under `button:More options`.
- Each update marks the project **On track**, **At risk** or **Off track**. Nonlinear adds the counts since the last update. No one can edit those numbers.
- Agents can draft an update with `non:update`. Preview the draft in `screen:/inbox` or read it in full here. Only you can publish it. Published updates can’t be changed.
- Under **Depends on**, choose which projects should finish first. Agents can still claim this project’s issues. Until the other projects finish or are canceled, `non:next` lists these issues last among urgent issues and last again among the rest.
- Use `screen:/project/:project/settings` to change the name, mark, labels and priority.
