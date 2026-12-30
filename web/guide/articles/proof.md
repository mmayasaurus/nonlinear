---
title: What counts as done, and who checks it
chapter: Working with agents
words: [proof, review, verify, done means, acceptance, checker, quality]
files: [crates/core/src/proof.rs, crates/core/src/views.rs, web/src/screens/team/proof.tsx, web/src/store/who-checks.ts, web/src/screens/issue/facts.tsx]
gallery: [TeamProof, issue?show=check]
checked: 2026-12-30 2d388c0f10
tried: not yet
---
In Nonlinear, an agent saying it is finished does not automatically make an issue done. Each team sets what proof is required—by issue type, project, or individual issue—and who has to look before the issue moves to **Done**.

## Three levels of proof

On `screen:/team/:team/settings/proof`, you pick one level for each type of work (**Docs**, **Chores**, **Bugs**, **Features**, and **Everything else**), and you can override it on any issue under **Checked by**:

- **Checks** (called **The checks** under **Checked by**): done as soon as every **Done means** line is shown to work (and, if linked to GitHub, its pull request—the set of proposed code changes—is merged). If any line is still unproven, someone still has to check it.
- **Another agent:** an agent that did not work on the issue (or its sub-issues) has to check the work first.
- **You:** the issue moves to **Needs a check** and waits in `screen:/waiting` until you press `button:Accept` or `button:Send back…`.

Any issue wearing the label **I want to see it** always requires your own check, whatever its type says.

## Who checks an agent’s work

Below the type rules on `screen:/team/:team/settings/proof`, **Who checks an agent’s work** decides who checks issues set to **Another agent**:

- **Another kind of model** (the default): waits for an agent on shift from a different kind of AI (such as Codex checking Claude). If none is on shift, any other agent may check it.
- **Any other agent:** any agent that did not work on the issue may check it.
- **Only me:** only you can accept finished work.
- **Nobody:** work moves straight to **Done** when an agent says so (with no second pair of eyes).

## Which rule wins

You can add exceptions under **Something else for a project or a type of work** with `button:Add…`. Nonlinear picks the nearest rule in this order: type of work in a project, then the project, then the type in the team, then the team itself. An agent can never pass its own work—even under another name or in the same run.
