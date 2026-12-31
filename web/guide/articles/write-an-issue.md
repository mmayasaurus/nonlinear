---
title: Write an issue so an agent can take it
chapter: Issues and the board
words: [create, file, new, done means, agent, brief]
files: [web/src/screens/new/live.tsx, web/src/screens/new/new-issue.tsx, web/src/screens/new/draft.ts, web/src/screens/new/several.ts]
gallery: [new, new-list]
checked: 2026-12-30 2d388c0f10
tried: not yet
---
A clear title and a few **Done means** requirements give an agent everything it needs to pick up an issue without guessing. You can open `screen:/new` from anywhere and fill in as much or as little as you know right now.

## Steps

1. To open `screen:/new`, press `key:new` (or the write icon beside the team name, or `button:New issue` on a list).
2. Confirm the team in the top picker, then type a short title describing what needs doing.
3. To add context, press Enter to move to the description. Press `button:Preview` at the bottom to check how your formatting looks.
4. To list what must work when it finishes, press `button:List the requirements for completing this issue` (or `button:Add requirement`) under **Done means**. Press Enter for the next line, or paste several lines at once.
5. Choose `button:Attach` to add files. Set **Project**, **Status**, **Priority**, **Label**, **Owner**, or **Due** at the bottom of the form.
6. To file the issue, press `button:Create issue` or `key:send`.

## Good to know

- Turn on `button:Create another` before filing if you are writing several issues in a row. The next form keeps your team, project, and priority and shows `button:Open it` for the one you filed.
- Right after filing, a message at the bottom offers `button:Undo`. That puts the new issue into `screen:/trash` as long as nothing else has happened to it.
- To file a sub-issue under an existing issue, open that issue and press `button:Add a sub-issue` instead.
- To add several issues at once from a list, paste it into an empty title or description, deselect any lines you do not want, and press `button:Add` or `key:send`.
