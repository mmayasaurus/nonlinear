---
title: Work with one chat message
chapter: Working with agents
related: [chats, chat-suggestions, drafts]
words: [fork, branch, new chat from here, quote, chapter, bookmark, jump, copy link, message to issue, message to page, files changed, diff]
files: [web/src/screens/chats/at-message.tsx, web/src/screens/chats/chapters.tsx, web/src/screens/chats/turn-files.tsx, web/src/screens/chats/chat.tsx, crates/core/src/chat_points.rs, crates/core/src/turn_changes.rs, crates/server/src/chats.rs]
gallery: []
tip: { rule: message-to-issue, says: "Any message can become an issue.", action: message-menu }
checked: 2027-01-01 d35944037
tried: not yet
---
Each message in a chat has its own menu. Use it to try another direction without losing this one, to reuse what was said, or to find a place again.

## Steps

1. Open a chat from `screen:/chats`.
2. Point at a message, or reach its buttons with the keyboard. You can also right-click the message.
3. Choose **New chat from here** to copy the conversation through that message. The original chat stays unchanged. Each chat links to the other.
4. Choose `button:Quote` to put the message in your draft. To quote only a part, select the words first.
5. Choose **Mark as chapter…** and write a name. A chapter is a name for a place in a long chat. Open **Chapters** in the chat’s menu and choose one to jump there.
6. Choose **Create issue…** or **Create page** to turn the message into an issue or a page. Both link back to the message. The page is private until you share it.

## Good to know

- The new chat keeps the model, account, model settings and instructions. The account is next to the chat’s name, and you can choose another one before you send anything. Claude may continue from its own copy if you start from its latest completed reply and keep the account. Otherwise Nonlinear supplies the conversation history. When it sends a saved copy to an AI account, you’ll see a note in the chat.
- The new chat can’t open files or run commands until you choose a project folder for it.
- Imported chats are copies. Choose `button:Go on from here…` below the copy, or **Continue with messages shown…** if earlier messages haven’t loaded. You can’t start a new chat from a project conversation.
- In a chat that works in a project, a reply shows how many files it changed. Open the list and choose a file to see it beside the chat, as it was right after that reply.
- Nonlinear excludes changes by other people and agents when it can tell them apart. The list warns you when a command may have picked up someone else’s changes. It also says when some lines couldn’t be counted.
- Files that may hold passwords are listed by name only.
