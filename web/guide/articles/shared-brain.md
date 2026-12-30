---
title: Shared brain
chapter: Working with agents
screens: [/project/:project/brain]
does: [find-decisions-and-learned]
related: [project, project-settings, agents-and-non]
words: [how to work here, agreement, rules, decisions, learned, facts, brief, memory]
files: [web/src/screens/brain/live.tsx, web/src/screens/brain/brain.tsx, web/src/screens/brain/line.ts, web/src/screens/project/place.tsx]
gallery: [BrainPage]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
This screen holds the shared knowledge that applies to this project—its own lines plus team-wide and global ones—in three columns: **How to work here** (its working agreement and rules), **Decisions** (settled choices), and **What agents have learned**. Nonlinear automatically feeds relevant lines into each agent’s brief (the short summary given when it starts an issue).

## Good to know

- Open it from the **Shared brain** tab on a project’s page, or press the project’s name at the top left and choose `button:Shared brain`.
- Every answer you give to an agent’s question on an issue in `screen:/waiting` is saved automatically under **Decisions** (for that issue’s project, or for its team if the issue has no project) so nobody asks the same question twice.
- Each line shows who wrote it, when it was last used in an agent’s brief (and by whom), when it was last checked, and whether a scheduled review date is due.
- If a line you were editing disappears—for example, when an answered question is taken away—your unsaved words appear at the top of the screen so nothing is lost.
- To search decisions and learned facts across all projects at once, open `screen:/search` (`key:search`).
