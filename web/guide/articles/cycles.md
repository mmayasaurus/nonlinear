---
title: Cycles
chapter: Issues and the board
screens: [/team/:team/cycles]
does: [change-a-team]
related: [team-settings, new-issue, roadmap]
words: [weeks, sprint, plan, progress, carry over]
keys: []
files: [web/src/screens/cycles/screen.tsx, web/src/screens/team/planning.tsx, crates/core/src/cycles.rs]
gallery: [CycleNow, CycleNext, CycleOver]
checked: 2026-12-31 f4cf7823a
tried: not yet
---
In `screen:/team/:team/settings/general`, turn on **Cycles**. Choose the length, the day of the week to start on, and how many cycles to plan ahead. Open `screen:/team/:team/cycles` in the sidebar.

## Good to know

- Choose **Cycle** on an issue or in **New issue**. To move several issues together, select issues from the same team and choose **Cycle**. You can also filter or group issues by cycle.
- Open the next cycle to change its dates or start it early. Review what will change before you confirm. Starting early ends the current cycle. You can’t undo this.
- Choose a day on the graph to see its issues. The dates follow your Mac’s local time. Reopening an issue or emptying Trash leaves the finished cycle’s counts intact.
- Turn on **Move unfinished issues to the next cycle** to carry work over automatically. Issues in Backlog or Triage stay behind. Check your Inbox for a summary. If you leave this off, open the finished cycle to decide what to move.
- `non:next` offers agents answers, then checks, then new work. In each group, urgent issues come first. Among urgent issues and again among the rest, projects waiting on others come last. Ties go by current cycle, priority, current milestone, then oldest issue.
- Agents can read the team’s plan with `non:cycles --team TST`. Only you can change it.
