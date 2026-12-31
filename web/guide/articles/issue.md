---
title: An issue
chapter: Issues and the board
screens: [/issue/:issue]
does: [change-an-issue, tick-done-means, give-or-end-claim, tie-issues-together, add-or-make-a-label]
related: [claims, proof, undo]
keys: [issue]
words: [task, detail, comments, handoff, activity, proof]
files: [web/src/screens/files/player.tsx, web/src/screens/issue/screen.tsx, web/src/screens/issue/issue-page.tsx, web/src/screens/issue/facts.tsx, web/src/screens/issue/in-statuses.ts, web/src/screens/issue/holder.tsx, web/src/screens/issue/means.tsx, web/src/screens/issue/ties.tsx, web/src/screens/issue/activity.tsx, web/src/screens/issue/menu.tsx, web/src/screens/issue/quote.ts, web/src/screens/issue/quote-button.tsx]
gallery: [issue?show=page, issue?show=page&times=open, issue?show=stuck, issue?show=check, issue?show=free]
checked: 2026-12-30 ed86b6ddee
tried: not yet
---
This screen holds everything about one piece of work: its title, description, **Done means** checklist, tied issues, attached files, and full activity stream on the left, with who holds it and all its details on the right.

## Good to know

- Any open question from an agent appears near the top, and if the issue waits for your check, `button:Accept` and `button:Send back…` stay pinned at the bottom.
- In **Activity**, press Play under a comment to hear the sound or watch the film attached to it.
- Select words in the description or a comment to see `button:Quote in a comment` (also in `key:command`); it places them as a quote in the comment box without sending.
- You can drop or paste files anywhere on this page to attach them—see [add a picture or a file as proof](guide:add-proof-file).
- Press `key:status`, `key:priority`, `key:label`, or `key:owner` outside a text field to open those menus directly. `key:back` leads back to where you came from.
- Beside **Status**, the time shows how long the issue has been there. Press that time to open a breakdown of how long it spent in each status from its history.
- Press `button:Show the history` in **Activity** or in the three-dots menu at the top right to open `screen:/issue/:issue/history` and take changes back.
- Open the **Code** tab to watch live changes in the issue’s Git work folder; you can also open the same changes beside a chat or room in the [Code tab](guide:code-tab) sidebar.
- An issue that moves to another team gets a new number, and the old link leads straight to it.
- Text marked **From outside** came from outside Nonlinear, such as GitHub; read it carefully before acting on it.
