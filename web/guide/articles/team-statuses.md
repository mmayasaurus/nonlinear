---
title: "Settings of a team: Issue fields"
chapter: Issues and the board
screens: [/team/:team/settings/issue-fields]
does: [change-statuses, add-or-make-a-label, change-labels]
related: [team-labels, custom-fields, team-settings]
words: [statuses, labels, custom fields, workflow, columns, stages, rename status, reorder, hide status]
files: [web/src/screens/team/live.tsx, web/src/screens/team/statuses.tsx, web/src/screens/team/kinds.ts]
gallery: []
checked: 2026-12-30 2bca44ef07
tried: not yet
---
**Issue fields** has what a team’s issues can be given: **Statuses**, [Labels](guide:team-labels) and [Custom fields](guide:custom-fields). Issues move through the statuses from top to bottom. You can rename them, reorder them, hide optional ones, or add extra statuses.

## Good to know

- Every status belongs to an underlying kind (shown beside its name) that decides how Nonlinear behaves—such as moving an issue to **In review** when a `word:pull request` opens. Renaming or reordering a status keeps that behavior intact.
- Each row shows how many issues currently sit in that status.
- **Triage** says whether it’s on. Its switch is in [Planning](guide:team-planning).
- At least one **To do**, **In progress**, **Needs a check**, and **Done** status must stay shown so issues always have somewhere to go.
- Statuses cannot be deleted; hide any extra status you no longer want on your board.
