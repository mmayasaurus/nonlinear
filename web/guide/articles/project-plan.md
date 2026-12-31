---
title: A project’s plan
chapter: Issues and the board
screens: [/project/:project/plan]
does: [change-project-settings]
related: [project, project-settings, inbox]
words: [overview, milestone, update, on track, at risk, off track, progress, health, dependency, goal]
files: [web/src/screens/project/, web/src/screens/planning/course.tsx, web/src/screens/planning/lines.ts, crates/core/src/updates.rs]
gallery: [planning?show=ProjectPlan, planning?show=ProjectStepAdd, planning?show=UpdateWrite]
checked: 2026-12-31 f922f5c5a7
tried: not yet
---
A project’s plan shows what you’re working toward, which milestones are next and how quickly the work is getting done.

## Good to know

- Open a project from `screen:/projects` and choose **Plan**. Choose `button:Add project goal` or `button:Edit` to describe the outcome.
- Choose `button:Add a milestone`, enter a name, set a due date if you have one and choose `button:Add milestone`. Drag the dots to put milestones in order.
- Choose **Milestone** on an issue or [several issues](guide:select-several) to assign work. Select a milestone’s progress count to see the issues behind it.
- Under **Issues, week by week**, choose a point on the chart to see its issues or `button:Show as a table` to read the numbers. If there’s no finish date, check the explanation above the chart. There may be too little history, or you may be adding work as fast as you finish it. **More options** sets how much history an estimate needs.
- Choose `button:Write update…` or `button:Edit draft…`. Set **Project health** and explain what changed. Choose `button:Save draft` if you’re still working on it. Review the text and counts before you choose `button:Publish`. Published updates can’t be edited.
- Under **Depends on**, choose which projects should finish first. See the [roadmap](guide:roadmap) to compare dates.
