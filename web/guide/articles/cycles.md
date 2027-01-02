---
title: Cycles
chapter: Issues and the board
screens: [/team/:team/cycles]
does: [change-a-team]
related: [team-settings, new-issue, roadmap]
words: [weeks, sprint, plan, progress, carry over]
keys: []
files: [web/src/screens/cycles/, web/src/screens/team/planning.tsx, web/src/screens/planning/course.tsx, crates/core/src/cycles.rs, crates/core/src/next.rs]
gallery: [planning?show=CycleNow, planning?show=CycleNext, planning?show=CycleOver]
checked: 2026-12-31 c2a2120e79
tried: not yet
---
A cycle groups a team’s issues into a stretch of time so you can plan the next few weeks and see what got done.

## Good to know

- If **Cycles** is missing from the sidebar, open `screen:/team/:team/settings/planning` and turn on **Plan work in cycles**. Choose the cycle length, start day and how many cycles to plan ahead. Choose `button:Other…` in either list to enter a positive whole number. The date below the field shows when the last planned cycle ends.
- Open **Cycles** in the sidebar. To add work, choose **Cycle** on an issue or in `screen:/new`. You can also [select several issues](guide:select-several) from the same team. In the issue list, you can filter or group by cycle.
- On the current cycle’s chart, choose a day to see its issues or `button:Show as a table` to read the counts. Dates follow your Mac’s local time.
- Choose `button:Change end date…` on the current cycle to end it today or later. Its first day stays the same. Moving the next cycle’s start also changes when the current one ends.
- Open the next cycle, then select the planned cycle you want to change. Check the dates of the preceding and following cycles before saving. `button:Start now…` shows which dates will change. Starting early ends the current cycle and can’t be undone.
- In team settings, turn on **Move unfinished issues to the next cycle** to carry work over automatically. Otherwise, open the finished cycle to choose what to move to the current one. Backlog and Triage issues stay put. If any issues qualify for carryover, you’ll see a summary in `screen:/inbox`.
- Reopening issues or emptying Trash leaves the finished cycle’s counts intact, even if the list changes.
- Agents can read the plan with `non:cycles --team APP`, which shows a long plan in parts. Only you can change the schedule.
- `non:next` offers answered questions first, the agent’s own before others, then checks, then new work. Within each group, urgent issues come first. Projects waiting on others come last among urgent issues and last again among the rest. Ties favor the current cycle, then higher priority, then the first unfinished milestone, then the oldest issue.
