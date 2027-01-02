---
title: A project’s plan
chapter: Issues and the board
screens: [/project/:project/plan]
does: [change-project-settings, orchestrator]
related: [project, project-settings, inbox]
words: [overview, milestone, update, on track, at risk, off track, progress, health, dependency, goal]
files: [web/src/screens/project/, web/src/screens/planning/course.tsx, web/src/screens/planning/lines.ts, crates/core/src/updates.rs, web/src/screens/project/pace.ts, crates/core/src/milestones.rs, crates/core/src/next.rs]
gallery: [planning?show=ProjectPlan, planning?show=ProjectStepAdd, planning?show=UpdateWrite]
checked: 2027-01-01 c501963842
tried: not yet
---
A project’s plan shows the goal, the next milestones and how quickly the work is getting done.

## Good to know

- Open a project from `screen:/projects` and choose **Plan**. Choose `button:Add project goal` or `button:Edit` to describe the outcome. Change the name, mark, labels or priority in `screen:/project/:project/settings`.
- Choose `button:Add a milestone`, enter a name and choose `button:Add milestone`. You can set a due date by day, month, quarter or year. Drag the dots on the left to reorder milestones.
- Use the three-dot menu to edit one or choose `button:Move to Trash`. Its issues stay in the project.
- Choose **Milestone** on an issue or in `screen:/new`. For [several issues](guide:select-several), use the three-dot menu on the bar at the bottom and choose `button:Set milestone…`.
- The first unfinished milestone is current even before the project starts. Agents see its issues first when other priorities match.
- Select a milestone’s progress count to see its issues. Canceled issues and duplicates don’t count.
- Under **Issues, week by week**, choose a point to see its issues or `button:Show as a table` for counts. Estimates start after three full active weeks by default. Under **More options**, choose **Other…** to wait longer. Full active weeks still count when they’re no longer visible on the chart.
- Nonlinear compares the fastest and slowest two-week stretches in up to eight recent active weeks. If you add at least as much work as you finish, there’s no finish date. Check the explanation above the chart.
- Choose `button:Write update…` or `button:Edit draft…`. Set **Project health** and explain what changed. Choose `button:Save draft` or `button:Publish`.
- Each author has a separate draft. Agents can draft with `non:update`. Choose a draft on **Updates** to review it or switch to **My draft**. Only you can publish.
- Choose **Discard draft**. You can undo this until the author saves another draft.
- Under **Earlier updates**, open a date and choose **Edit update…** to correct the text or health. The author can also correct the update with `non:update --correct VERSION`. You’ll get a notice in your `screen:/inbox`. The date and counts stay the same. To read an update’s previous text, open **Earlier versions** on the edited update.
- Under **Depends on**, choose which projects should finish first. Compare dates on the [roadmap](guide:roadmap).
- Agents can still claim issues. Until those projects finish or are canceled, `non:next` puts this project last among urgent issues and last again among the rest.
