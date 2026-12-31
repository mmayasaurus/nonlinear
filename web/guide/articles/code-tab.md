---
title: The Code tab and Changes sidebar
chapter: Working with agents
related: [issue, rooms, chats]
keys: [chat]
words: [code, diff, changes, quote, lines, worktree, note, annotate, comment on code]
files: [web/src/screens/code/code.tsx, web/src/screens/code/changes.tsx, web/src/screens/code/screen.tsx, web/src/screens/code/notes.tsx, web/src/parts/side-tabs/code-tabs.tsx]
gallery: [code, code?show=writes, code?show=notes, rooms?show=changes, chats?show=changes]
checked: 2026-12-30 84381d8d5a
tried: not yet
---
The **Code** tab on an issue and the **Changes** tab in a chat or room sidebar share the same live diff viewer for an agent’s Git work folder.

## Write a note on lines

1. In the **Code** tab, click a line number, or drag across several.
2. Press `button:Add note`, write your note, and press `button:Send`. The agent working on the issue reads it at its next step.
3. The answer appears under the same lines. Press `button:Approve and resolve` when you’re happy, or `button:Not yet` to say what’s missing.

A note stays with its lines when they move. If they changed so much that Nonlinear isn’t sure, the note has a question mark, and the list of notes asks whether it’s still in the right place. If the lines are gone, the note keeps them as they were until you resolve it.

Files that may hold passwords can’t have notes. A note can be about up to 200 lines.

## Follow changes in a conversation

- In an issue room, **Changes** shows that issue’s work folder. In a direct message with an agent, it follows whichever issue the agent is working on unless you press `button:Keep on` to pin the tab.
- In a project room or a model chat, choose from your visible issues that currently have a work folder.
- Open individual files side by side as separate tabs by holding Option while pressing a file in the list, or by pressing `button:Open in its own tab`.
- Click a line gutter or drag across lines to mark a range, then press `button:Quote in chat` to attach a compact tag above the message box. The sent message includes the file name, line numbers, and fenced code block so the agent or model can read them.
- In windows narrower than 1,200 pixels, the file list moves to a menu in the header. It shows your position in the list and leaves room for two columns.
