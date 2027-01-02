---
title: "Settings of a team: Statuses"
chapter: Issues and the board
screens: [/team/:team/settings/statuses]
does: [change-statuses]
related: [team-settings, issues, team-proof]
words: [workflow, columns, stages, rename status, reorder, hide status]
files: [web/src/screens/team/live.tsx, web/src/screens/team/statuses.tsx, web/src/screens/team/kinds.ts]
gallery: []
checked: 2026-12-30 2bca44ef07
tried: not yet
---
This screen lets you customize the statuses an issue moves through from top to bottom in one team: rename them, reorder them, hide optional ones, or add extra statuses.

## Good to know

- Every status belongs to an underlying kind (shown beside its name) that decides how Nonlinear behaves—such as moving an issue to **In review** when a `word:pull request` opens. Renaming or reordering a status keeps that behavior intact.
- Each row shows how many issues currently sit in that status.
- At least one **To do**, **In progress**, **Needs a check**, and **Done** status must stay shown so issues always have somewhere to go.
- If no issues have a status, open **…** beside it to change its type. If no issue has ever used a status you added, you can also move it to Trash.
