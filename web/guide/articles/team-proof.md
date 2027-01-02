---
title: "Settings of a team: Reviews"
chapter: Working with agents
screens: [/team/:team/settings/reviews]
does: [say-who-checks]
related: [proof, waiting, team-labels]
words: [proof, verification, review rules, acceptance, who checks, done means, quality]
files: [web/src/screens/team/live.tsx, web/src/screens/team/proof.tsx, web/src/store/who-checks.ts, crates/core/src/proof.rs]
gallery: [TeamProof]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
This page sets what counts as done for a team’s issues and who may review an agent’s work, for the whole team or with exceptions for projects and types of work.

## Good to know

- **What counts as done** has a choice (**Checks**, **Another agent**, or **You**) for **Docs**, **Chores**, **Bugs**, **Features**, **Everything else**, and any custom issue type that already has a rule.
- **Who may review** has the choice **Who checks an agent’s work**. It controls what **Another agent** means: **Different model if available** (the default), **Any other agent**, **Only me**, or **No review**. Pull requests go by the same choice until you pick another one.
- **Review before pull requests** is the only part that starts reviews by itself. They use the reviewer’s AI plan or API key.
- **Exceptions** let you override who checks for a single project, a single issue type, or a type inside a project—the first match in this order counts: work type in the project, project, work type in the team, team.
- Issues with the label **I want to see it** always require your own check, regardless of the rules here. See [What counts as done, and who checks it](guide:proof).
