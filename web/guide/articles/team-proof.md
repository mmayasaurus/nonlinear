---
title: "Settings of a team: Proof"
chapter: Working with agents
screens: [/team/:team/settings/proof]
does: [say-who-checks, reviewers]
related: [proof, waiting, team-labels]
words: [verification, review rules, acceptance, who checks, done means, quality]
files: [web/src/screens/team/live.tsx, web/src/screens/team/proof.tsx, web/src/store/who-checks.ts, crates/core/src/proof.rs]
gallery: [TeamProof]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
This screen sets what proof is required before a team’s issues count as **Done**, and decides who checks an agent’s finished work—for the whole team, or with exceptions for specific projects or types of work.

## Good to know

- The top section picks a proof level (**Checks**, **Another agent**, or **You**) for **Docs**, **Chores**, **Bugs**, **Features**, **Everything else**, and any custom issue type that already has a proof rule.
- Below that, **Who checks an agent’s work** controls what **Another agent** means: **Different model if available** (the default), **Any other agent**, **Only me**, or **No review**.
- **Exceptions by project or work type** lets you override who checks for a single project, a single issue type, or a type inside a project—the nearest rule wins.
- Issues with the label **I want to see it** always require your own check, regardless of the rules here. See [What counts as done, and who checks it](guide:proof).
