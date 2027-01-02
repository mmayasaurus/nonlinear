---
title: "Team settings > Issue fields"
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
In **Issue fields**, manage your team’s **Statuses**, [Labels](guide:team-labels), and [Custom fields](guide:custom-fields). Issues move through the statuses from top to bottom. You can rename them, reorder them, hide optional ones, or add extra statuses.

## Good to know

- Every status belongs to an underlying kind (shown beside its name) that decides how Nonlinear behaves—such as moving an issue to **In review** when a `word:pull request` opens. Renaming or reordering a status keeps that behavior intact.
- Each row shows how many issues currently sit in that status.
- The **Triage** row shows whether Triage is on. To change it, open [Planning](guide:team-planning).
- At least one **To do**, **In progress**, **Needs a check**, and **Done** status must stay shown so issues always have somewhere to go.
- If no issues have a status, open **…** beside it to change its type. If no issue has ever used a status you added, you can also move it to Trash.
