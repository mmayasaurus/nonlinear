---
title: The Code tab and Changes sidebar
chapter: Working with agents
related: [issue, edit-code, run-and-test]
keys: [chat]
words: [code, diff, changes, quote, lines, worktree, note, annotate, comment on code]
files: [web/src/screens/code/code.tsx, web/src/screens/code/changes.tsx, web/src/screens/code/screen.tsx, web/src/screens/code/notes.tsx, web/src/parts/side-tabs/code-tabs.tsx, web/src/screens/code/use-notes.tsx]
gallery: [code, code?show=writes, code?show=notes, rooms?show=changes, chats?show=changes]
checked: 2026-12-31 c2a2120e79
tried: not yet
---
Use the Code tab to watch live changes in an issue’s Git work folder and ask an agent about specific lines.

## Steps

1. Open an [issue](guide:issue) and choose **Code**. Choose a work folder if several are listed.
2. Choose **Since the work began** or **Since the last commit**. Open a file or choose **Follow along** to watch the agent work.
3. Click a line number or drag across up to 200 lines. Choose `button:Add note`, write your request and choose `button:Send`. The agent gets it at its next step or next shift.
4. Read replies under the lines or in the speech bubble. When the agent finishes, choose `button:Approve and resolve` or `button:Not yet` to say what’s missing.

## Good to know

- Choose **Review changes** on a pull request to open the issue’s **Review** tab. Look for **Open conversations** in the **Pull requests** view. **Viewed** clears when the file changes.
- Draft replies, mark conversations as resolved or write a review comment. Choose **Choose what to send** to leave items out. Before sending, confirm the GitHub account, repository, commit and selected items on your Mac. This won’t approve the pull request. If sending is interrupted, check GitHub and refresh the review before trying again. Unsent drafts stay in Nonlinear.
- Choose **Copy to reply** to add your note to a draft reply in Nonlinear. Nothing goes to GitHub until you send it.
- If you see **No work folder yet**, start an agent on this issue in the project’s Git folder.
- Notes follow moving lines. To check a misplaced note, open the speech bubble and compare the lines. Use `button:No, choose other lines` or `button:Choose other lines` to mark the right ones.
- If a file may hold passwords, you can’t quote it or add notes. Comment on the issue without including sensitive details.
- In an issue [room](guide:rooms), **Changes** shows that issue’s work folder. In a direct message it follows the agent’s current issue. To stay with one, choose **Keep on** with its number, such as **Keep on APP-21**.
- In a project room or model [chat](guide:chats), choose a visible issue with a work folder. In narrow sidebars, the file list moves to a menu at the top.
- Option-click a file in **Changes** or choose `button:Open in its own tab`. Select lines and choose `button:Quote in chat`. Check the tag above the message box. Your message includes the code, file name and line numbers.
