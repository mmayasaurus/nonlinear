---
title: Say what counts as done and who checks an agent’s work
chapter: Working with agents
words: [number of reviews, no review for docs, who checks, proof rules, verification, review, exception, project rule, only me]
files: [web/src/screens/team/live.tsx, web/src/screens/team/proof.tsx, web/src/store/who-checks.ts, web/src/store/review-numbers.ts, crates/core/src/proof.rs]
gallery: [TeamProof]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
Configure how thoroughly finished work must be checked in a team—by issue type, for the whole team, or with specific overrides for one project or type of work. For how the rules interact, see [What counts as done, and who checks it](guide:proof).

## Steps

1. Open `screen:/team/:team/settings/reviews` (press the team name at the top left, choose `button:Team settings`, then **Reviews**).
2. Under **What counts as done**, pick a level for each type of work (**Docs**, **Chores**, **Bugs**, **Features**, **Everything else**, and any custom type that already has a rule): `button:Checks`, `button:Another agent`, or `button:You`.
3. Under **Who checks an agent’s work**, choose the team’s default for issues set to **Another agent**: `button:Different model if available`, `button:Any other agent`, `button:Only me`, or `button:No review`.
4. To choose a different reviewer for a project, a work type, or both, press `button:Add…` under **Exceptions**.
5. Pick a **Project**, a **Type of work**, or both. Choose **Who checks an agent’s work**. If reviews before pull requests are on, you can set **Reviews before pull requests** instead or choose both. Then press `button:Add exception` (or `button:Save changes` if that line already exists).
6. To edit an exception later, open the checker menu on its row and pick a new choice. To remove it, press `button:Remove`.

## Good to know

- Nonlinear uses the first match in this order: type of work in a project, then the project, then the type in the team, then the team itself.
- For issues at **Another agent**, choosing `button:No review` means **Done** relies only on the agent saying it finished, with no second check. Issues at **You** or with **I want to see it** still wait for you.
- Exceptions for finished issues don’t apply to **You**. For **Checks**, they apply only if a requirement isn’t marked as met. In that case, **No review** falls back to **Different model if available**.
- If reviews before pull requests are on, you can set a different number of reviews for each exception. Choose **No review** to allow pull requests without a review. Nonlinear still uses the project’s reviewer list if it has one, or the team’s list otherwise.
- Every change here saves immediately and can be undone with `key:undo`.
