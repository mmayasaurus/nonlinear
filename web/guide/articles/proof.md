---
title: What counts as done, and who checks it
chapter: Working with agents
words: [proof, review, verify, done means, acceptance, checker, quality]
files: [crates/core/src/proof.rs, crates/core/src/views.rs, web/src/screens/team/proof.tsx, web/src/store/who-checks.ts, web/src/screens/issue/facts.tsx]
gallery: [TeamProof, issue?show=check]
checked: 2026-12-30 7046526b4
tried: not yet
---
Your team chooses what counts as proof and who reviews finished work. These settings determine when an issue moves to **Done**.

## Three levels of proof

On `screen:/team/:team/settings/proof`, you pick one level for each type of work (**Docs**, **Chores**, **Bugs**, **Features**, and **Everything else**), and you can override it on any issue under **Checked by**:

- **Checks** moves an issue to **Done** when an agent finishes the work or a qualifying `word:pull request` merges, provided all requirements are marked as met. Otherwise the issue needs a review.
- **Another agent** requires review by an agent who didn’t work on the issue or its sub-issues.
- **You** moves the issue to **Needs a check**. Open `screen:/waiting` and choose `button:Accept` or `button:Send back…`.

The **I want to see it** label always requires your review.

## Who checks an agent’s work

Below the type rules on `screen:/team/:team/settings/proof`, **Who checks an agent’s work** decides who checks issues set to **Another agent**:

- **Different model if available** is the default. An agent using a different kind of model reviews the work. If none is on shift, any other eligible agent can review it.
- **Any other agent:** any agent that did not work on the issue may check it.
- **Only me:** only you can accept finished work.
- **No review** moves work to **Done** when the agent marks it complete.

## Which rule wins

You can add exceptions under **Exceptions by project or work type** with `button:Add…`. Nonlinear picks the nearest rule in this order: type of work in a project, then the project, then the type in the team, then the team itself. An agent can never pass its own work—even under another name or in the same run.
