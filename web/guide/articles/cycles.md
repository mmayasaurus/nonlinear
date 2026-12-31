---
title: Cycles
chapter: Issues and the board
screens: [/team/:team/cycles]
does: [change-a-team]
related: [team-settings, new-issue, roadmap]
words: [weeks, sprint, plan, progress, carry over]
keys: []
files: [web/src/screens/cycles/, web/src/screens/team/planning.tsx, web/src/screens/planning/course.tsx]
gallery: [planning?show=CycleNow, planning?show=CycleNext, planning?show=CycleOver]
checked: 2026-12-31 f922f5c5a7
tried: not yet
---
A cycle groups a team’s issues into a stretch of time so you can plan the next few weeks and see what got done.

## Good to know

- If **Cycles** is missing from the sidebar, open `screen:/team/:team/settings/general` and turn on **Cycles**. Choose the cycle length, start day and how many cycles to plan ahead.
- Open **Cycles** under your team. To add work, choose **Cycle** on an issue or in `screen:/new`. You can also [select several issues](guide:select-several) from the same team.
- On the current cycle’s chart, choose a day to see the issues behind the numbers. Choose `button:Show as a table` to read the counts.
- Open the next cycle to adjust its dates. `button:Start now…` shows which dates will change. Starting early ends the current cycle and can’t be undone.
- In team settings, turn on **Move unfinished issues to the next cycle** to carry work over automatically. Backlog and Triage issues stay put. If you leave it off, open the finished cycle to move work yourself.
- If the totals look different from today’s list, check for reopened issues. The finished cycle keeps its original counts.
