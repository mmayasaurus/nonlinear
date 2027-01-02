---
title: Work with one chat message
chapter: Working with agents
related: [chats, chat-suggestions, drafts]
words: [fork, branch, new chat from here, quote, chapter, bookmark, jump, copy link, message to issue, message to page, files changed, diff]
files: [web/src/screens/chats/at-message.tsx, web/src/screens/chats/chapters.tsx, web/src/screens/chats/turn-files.tsx, web/src/screens/chats/chat.tsx, crates/core/src/chat_points.rs, crates/core/src/turn_changes.rs, crates/server/src/chats.rs]
gallery: []
checked: 2027-01-01 d35944037
tried: not yet
---
Each message in a chat has its own menu. Use it to try another direction without losing this one, to reuse what was said, or to find a place again.

## Steps

1. Open a chat from `screen:/chats`.
2. Point at a message, or reach its buttons with the keyboard. You can also right-click the message.
3. Choose **New chat from here** to start another chat with everything up to that message. The old chat stays as it is. Each links to the other.
4. Choose `button:Quote` to put the message in your draft. To quote only a part, select the words first.
5. Choose **Mark as chapter…** and write a name. A chapter is a name for a place in a long chat. Open **Chapters** in the chat’s menu and choose one to jump there.
6. Choose **Create issue…** or **Create page** to continue with the words elsewhere. Both link back to the message. Only you can see the new page until you share it.

## Good to know

- A new chat starts with the same model, account and settings. The account is next to the chat’s name, and you can choose another one before you send anything. Claude can copy its own conversation if you start from its last reply and keep the account. Otherwise the model gets Nonlinear’s copy of what was said, and the chat says so.
- The new chat can’t open files or run commands until you choose a project folder for it.
- A chat you brought in is a copy. Choose `button:Go on from here…` below it instead. A project’s conversation stays in one place.
- In a chat that works in a project, a reply shows how many files it changed. Open the list and choose a file to see it beside the chat, as it was right after that reply.
- Changes by other people or agents aren’t counted. If something else changed while the chat was running a command, Nonlinear can’t always tell. The list says when that’s possible. It also says when some lines couldn’t be counted.
- Files that may hold passwords are listed by name only.
