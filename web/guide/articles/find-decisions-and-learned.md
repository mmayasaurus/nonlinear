---
title: Find, add, and check rules, decisions, and what agents learned
chapter: Working with agents
words: [shared brain, how to work here, rules, decisions, learned, agreement, check again, facts]
files: [web/src/screens/brain/live.tsx, web/src/screens/brain/brain.tsx, web/src/screens/brain/line.ts, web/src/screens/project/top.tsx]
gallery: [BrainPage]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
Use `screen:/project/:project/brain` to write a project’s working agreement, record rules and decisions, review what agents have learned, and mark lines as still accurate or due for a future check.

## Steps

1. Open a project from the sidebar, then press the **Shared brain** tab (or press the project’s name at the top left and choose `button:Shared brain`).
2. Read the three columns: **How to work here** (working agreement and **Rules**), **Decisions** (settled choices, including answers you gave in `screen:/waiting`), and **What agents have learned** (agent notes linked to their source issues).
3. To write or edit **How to work here**, click the text (or press `button:Write`, `button:Edit`, or `button:Resume draft`), edit, and press `button:Save` (or `key:send`).
4. To add a rule or decision, press `button:Add a rule` or `button:Add one`, type the line, and press `button:Add it` (or `key:send`).
5. On any existing line, open its menu to choose `button:Edit text`, `button:Confirm still accurate`, `button:Check again by…` (picks a review date), `button:Show the question` (if it came from a question on an issue not in Trash), or `button:Move to Trash`.

## Good to know

- **How to work here** and **Rules** go into every agent’s brief (the short summary given when it starts an issue; a very long working agreement can be shortened to fit). **Decisions** and **What agents have learned** go into briefs of matching issues, and each rule, decision, and learned line shows when it was last used and by whom.
- Pressing `button:Cancel` or `key:back` while writing keeps your unfinished text as a draft. The button changes to `button:Resume draft` (or `button:Resume editing` in a line’s menu).
- Editing, marking as checked, setting a review date, and trashing a line can be undone with `key:undo`. Adding a new rule or decision cannot—move it to Trash instead.
- To search decisions and learned notes across every project at once, press `key:search` to open `screen:/search`.
