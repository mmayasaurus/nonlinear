---
title: The Code tab and Changes sidebar
chapter: Working with agents
related: [issue, rooms, chats]
keys: [chat]
words: [code, diff, changes, quote, lines, worktree, note, annotate, comment on code]
files: [web/src/screens/code/code.tsx, web/src/screens/code/changes.tsx, web/src/screens/code/screen.tsx, web/src/screens/code/notes.tsx, web/src/parts/side-tabs/code-tabs.tsx, web/src/screens/code/use-notes.tsx]
gallery: [code, code?show=writes, code?show=notes, rooms?show=changes, chats?show=changes]
checked: 2026-12-31 c2a2120e79
tried: not yet
---
Use the Code tab to watch live changes in an issue’s Git work folder and ask an agent about specific lines.

## Steps

1. Open an [issue](guide:issue) and choose **Code**. If more than one agent has a folder for it, choose the one you want to review.
2. Choose **Since the work began** or **Since the last commit**. Open a file or turn on **Follow along** to see where the agent is working.
3. Click a line number or drag across up to 200 lines. Choose `button:Add note`, write your request and choose `button:Send`. The agent gets it at its next step or next shift.
4. Read replies under the lines or choose the speech bubble showing the note count. When the agent says it’s done, choose `button:Approve and resolve` or `button:Not yet` to say what’s missing.

## Good to know

- Choose **Review changes** on a pull request. **Viewed** clears when the file changes.
- Draft replies, resolve threads and write a review comment. **Review pending** lets you leave items out. Your Mac confirms the account and words. If interrupted, check GitHub and refresh. Drafts stay here.
- **Copy to reply** copies your local note into a GitHub draft.
- **No work folder yet** means you’ll need to start an agent in the project’s Git folder and ask it to work on this issue.
- Notes follow lines when they move. If a note looks misplaced, open the list of notes with the speech bubble and compare the lines. Use `button:No, choose other lines` or `button:Choose other lines` to mark the right ones.
- If a file may hold passwords, you can’t quote it or add notes. Comment on the issue without including sensitive details.
- In an issue [room](guide:rooms), **Changes** shows that issue’s work folder. In a direct message it follows the agent’s current issue. To stay with one, choose **Keep on** with its number, such as **Keep on APP-21**.
- In a project room or model [chat](guide:chats), choose a visible issue with a work folder. In narrow sidebars, the file list moves to a menu at the top.
- Option-click a file in **Changes** or choose `button:Open in its own tab`. Select lines and choose `button:Quote in chat`. Check the tag above the message box. Your message includes the code, file name and line numbers.
