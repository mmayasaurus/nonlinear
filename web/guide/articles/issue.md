---
title: An issue
chapter: Issues and the board
screens: [/issue/:issue]
does: [change-an-issue, ask-for-opinions, tick-done-means, give-or-end-claim, tie-issues-together, add-or-make-a-label, edit-code, run-and-test, reviewers]
related: [claims, proof, undo]
keys: [issue]
words: [task, detail, comments, handoff, activity, proof]
files: [web/src/screens/files/player.tsx, web/src/screens/issue/screen.tsx, web/src/screens/issue/issue-page.tsx, web/src/screens/issue/facts.tsx, web/src/screens/issue/in-statuses.ts, web/src/screens/issue/holder.tsx, web/src/screens/issue/means.tsx, web/src/screens/issue/ties.tsx, web/src/screens/issue/activity.tsx, web/src/screens/issue/menu.tsx, web/src/screens/issue/quote.ts, web/src/screens/issue/quote-button.tsx, web/src/screens/code/code.tsx, web/src/screens/issue/git.tsx, web/src/screens/issue/same-files.tsx]
gallery: [issue?show=page, issue?show=page&times=open, issue?show=stuck, issue?show=check, issue?show=free]
checked: 2026-12-31 c2a2120e79
tried: not yet
---
An issue describes one piece of work. On the left, you’ll find the description, **Done means** requirements, linked issues, files, and activity. The right side shows who holds the claim and the issue’s details.

## Good to know

- Choose **Who goes first?** to compare shared files and let one issue wait for a merge.
- Under **Link a pull request by hand**, choose its number and what it does. `button:Unlink` keeps it off this issue.
- If [your team](guide:team-github) asks for approval, check the commit first. A push needs another yes. Undo can’t reverse a merge.
- Any open question from an agent appears near the top, and if the issue waits for your check, `button:Accept` and `button:Send back…` stay pinned at the bottom.
- In **Activity**, press Play under a comment to hear the sound or watch the film attached to it.
- Select words in the description or a comment to see `button:Quote in a comment` (also in `key:command`). It adds the quote to the comment box without sending.
- You can drop or paste files anywhere on this page to attach them—see [add a picture or a file as proof](guide:add-proof-file).
- Press `key:status`, `key:priority`, `key:label`, or `key:owner` outside a text field to open those menus directly. `key:back` leads back to where you came from.
- Choose **Starts on** and **Due** to plan a date range. You can set either date on its own. Choose **No date** to clear it.
- Beside **Status**, the time shows how long the issue has been there. Press that time to open a breakdown of how long it spent in each status from its history.
- Press `button:Show history` in **Activity** or in the three-dot menu at the top right to open `screen:/issue/:issue/history` and take changes back.
- Open the [Code tab](guide:code-tab) to watch live changes in the issue’s Git work folder and leave notes on lines. In a chat or room, look under **Changes** in the sidebar.
- An issue that moves to another team gets a new number, and the old link leads straight to it.
- Text marked **From outside** came from outside Nonlinear, such as GitHub; read it carefully before acting on it.
