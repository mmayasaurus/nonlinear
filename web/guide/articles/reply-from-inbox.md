---
title: Reply to an agent from the inbox
chapter: Working with agents
words: [comment, message, write, inbox, agent, reply]
files: [web/src/screens/inbox/inbox.tsx, web/src/screens/inbox/live.tsx]
gallery: [Inbox]
checked: 2026-12-30 2d388c0f10
tried: not yet
---
When an agent still holds the issue behind an `screen:/inbox` update, you can leave a note for it without leaving the inbox. Your note is saved as a comment on that issue and shown to the agent at its next step.

## Steps

1. Open `screen:/inbox` and select the update you want to reply to.
2. Check the right pane for the comment box labeled with the agent’s name.
3. Type your note in the box.
4. To send it, press `button:Send` or `key:send`.

## Good to know

- The comment box appears when an agent holds a `word:claim` on the issue, or when you already have an unsent comment draft for that issue.
- If no agent holds the issue right now, press `button:Open` to open the issue and leave a comment there instead.
- Unsent words stay saved as a draft on the issue. If the inbox line disappears before you send, your draft appears at the top of `screen:/inbox` and on the issue’s page.
- Press `key:undo` to move your comment to `screen:/trash` before someone replies to it, changes it or uses it. You can also open the issue to edit the comment.
- Choose whether `key:send` or Enter sends replies under **Send with** in `screen:/preferences/general`.
