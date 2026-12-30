---
title: Say what counts as proof and who checks an agent’s work
chapter: Working with agents
words: [who checks, proof rules, verification, review, exception, project rule, only me]
files: [web/src/screens/team/live.tsx, web/src/screens/team/proof.tsx, web/src/store/who-checks.ts, crates/core/src/proof.rs]
gallery: [TeamProof]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
Configure how thoroughly finished work must be checked in a team—by issue type, for the whole team, or with specific overrides for one project or type of work. For how the rules interact, see [What counts as done, and who checks it](guide:proof).

## Steps

1. Open `screen:/team/:team/settings/proof` (press the team name at the top left, choose `button:Settings of this team`, then press the **Proof** tab).
2. In the top list, pick a proof level for each type of work (**Docs**, **Chores**, **Bugs**, **Features**, **Everything else**, and any custom type that already has a rule): `button:Checks`, `button:Another agent`, or `button:You`.
3. Under **Who checks an agent’s work**, choose the team’s default for issues set to **Another agent**: `button:Another kind of model`, `button:Any other agent`, `button:Only me`, or `button:Nobody`.
4. To set a different checker for one project, one type of work, or a type inside a project, press `button:Add…` under **Something else for a project or a type of work**.
5. Pick a **Project**, a **Type of work**, or both, choose **Who checks an agent’s work**, and press `button:Add it` (or `button:Change it` if that line already exists).
6. To edit an exception later, open the checker menu on its row and pick a new choice. To remove it, press `button:Remove`.

## Good to know

- Nonlinear applies the nearest matching rule in this order: type of work in a project, then the project, then the type in the team, then the team itself.
- For issues at **Another agent**, choosing `button:Nobody` means **Done** relies only on the agent saying it finished, with no second check. Issues at **You** or with **I want to see it** still wait for you.
- Exceptions under **Who checks an agent’s work** do not apply to types set to **You**. For types set to **Checks**, they apply only when a **Done means** line is still unproven—and an exception set to **Nobody** uses **Another kind of model** instead.
- Every change here saves immediately and can be undone with `key:undo`.
