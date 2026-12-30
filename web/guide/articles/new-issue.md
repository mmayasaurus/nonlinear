---
title: New issue
chapter: Issues and the board
screens: [/new]
does: [write-an-issue, go-back-to-a-draft]
related: [drafts, proof, when-it-doesnt-answer]
words: [create, add, file, task, ticket, form]
files: [web/src/screens/new/live.tsx, web/src/screens/new/new-issue.tsx, web/src/screens/new/drafts.tsx]
gallery: [new]
checked: 2026-12-30 7046526b4
tried: not yet
---
This dialog lets you write down a new issue for a team, with a description, **Done means** lines, attached files, and details like project, status, priority, labels, owners, and due date. Open it from anywhere with `key:new` or the write icon beside the team name.

## Good to know

- Only a title is required. You can leave the rest empty and fill it in later on the issue’s page.
- As you type a title, Nonlinear checks for similar issues in the same team and lists up to three matches so you do not file the same work twice.
- Everything you type saves automatically as a draft. Closing the dialog with `key:back` or the cross keeps it, and the drafts button at the top right lets you switch drafts, discard the current one, or open `screen:/drafts`—see [Go back to a saved draft](guide:go-back-to-a-draft).
