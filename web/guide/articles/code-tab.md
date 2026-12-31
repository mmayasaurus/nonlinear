---
title: The Code tab and Changes sidebar
chapter: Working with agents
related: [issue, rooms, chats]
keys: [chat]
words: [code, diff, changes, quote, lines, worktree, note, annotate, comment on code]
files: [web/src/screens/code/code.tsx, web/src/screens/code/changes.tsx, web/src/screens/code/screen.tsx, web/src/screens/code/notes.tsx, web/src/parts/side-tabs/code-tabs.tsx]
gallery: [code, code?show=writes, code?show=notes, rooms?show=changes, chats?show=changes]
checked: 2026-12-31 f922f5c5a7
tried: not yet
---
Use the Code tab to see what changed in an issue’s Git work folder and ask an agent about specific lines.

## Steps

1. Open an [issue](guide:issue) and choose **Code**. If more than one agent has a folder for it, choose the one you want to review.
2. Choose **Since the work began** or **Since the last commit**. Open a file, or turn on **Follow along** to see where the agent is working.
3. Click a line number or drag across up to 200 lines. Choose `button:Add note`, write your question or request and choose `button:Send`.
4. Open **Notes** to review replies. When the agent says it’s done, choose `button:Approve and resolve` or `button:Not yet`.

## Good to know

- **No work folder yet** means you’ll need to start an agent in the project’s Git folder and ask it to work on this issue.
- Notes follow lines when they move. If the location looks wrong, compare the lines in **Notes**. Use `button:No, choose other lines` or `button:Choose other lines` to mark the right ones.
- If a file may hold passwords, you can’t quote it or add notes. Leave a comment on the issue without including sensitive details.
- In a direct message, **Changes** follows the agent’s current issue. To stay with one, choose **Keep on** with its number, such as **Keep on APP-21**.
- In the **Changes** tab beside a [chat](guide:chats) or [room](guide:rooms), select lines and choose `button:Quote in chat`. Check the selection before sending. Your message includes the code, file name and line numbers.
