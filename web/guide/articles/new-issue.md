---
title: New issue
chapter: Issues and the board
screens: [/new]
does: [write-an-issue, go-back-to-a-draft]
related: [drafts, proof, when-it-doesnt-answer]
words: [create, add, file, task, ticket, form]
files: [web/src/screens/new/live.tsx, web/src/screens/new/new-issue.tsx, web/src/screens/new/drafts.tsx, web/src/screens/new/several.ts]
gallery: [new, new-list]
checked: 2026-12-30 7046526b4
tried: not yet
---
This dialog lets you write down a new issue for a team, with a description, **Done means** requirements, attached files, and details like project, status, priority, labels, owners, start date, and due date. The due date can be the start date or any later day. Open it from anywhere with `key:new` or the write icon beside the team name.

## Good to know

- Only a title is required. You can leave the rest empty and fill it in later on the issue’s page.
- Choose **Use a template** to fill in a draft. You can still edit the details. Under **More**, choose **Type** or **Area**. The areas come from other issues on the team.
- As you type a title, Nonlinear checks for similar issues in the same team and lists up to three matches so you do not file the same work twice.
- Everything you type saves automatically as a draft. Closing the dialog with `key:back` or the cross keeps it, and the drafts button at the top right lets you switch drafts, discard the current one, or open `screen:/drafts`—see [Resume a saved draft](guide:go-back-to-a-draft).
- Pasting a list into an empty title or description switches to **New issues**, where you can deselect lines, keep indented parts under their parent, and add all ticked lines together with one `button:Undo`. Press `button:Write one instead` to keep the pasted text in a single issue.
