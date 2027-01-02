---
title: Customize the chat message box
chapter: Working with agents
related: [chats, chat-messages]
words: [suggestions, slash commands, commands running, background, commit and push, run the tests, hide, order, message box, text field]
files: [web/src/screens/chats/suggestions.ts, web/src/screens/chats/around.ts, web/src/screens/chats/around-field.tsx, web/src/screens/chats/around-settings.tsx, crates/server/src/runner.rs, crates/server/src/running.rs]
gallery: []
checked: 2027-01-01 d35944037
tried: not yet
---
Choose what appears above and below the message box and in what order.

## Steps

1. Open `screen:/settings/chats` and go to **Around the message box**.
2. Turn each item on or off.
3. Drag an item by its handle to move it. With the keyboard, focus the handle, press Enter, use the arrow keys to move the item, then press Enter again.
4. To add a suggestion, choose when it should appear, enter the message and choose `button:Add`.
5. To customize one chat, choose **Around the message box…** from its menu.

## Good to know

- Suggestions come from rules on this Mac. No model is asked, so they cost nothing.
- You may see **Commit and push** for uncommitted changes, **Run the tests** when code has changed since the last test run, and **Refresh context…** when context is more than half full.
- Suggested messages go into your draft so you can edit them before sending. Turn on **Send suggested messages immediately** to skip this step when the message box is empty and there are no attachments.
- Suggestions change after a reply, never while you’re writing.
- Right-click a suggestion to hide it in this chat or everywhere. Bring it back in the settings.
- Commands that keep running show in chats that work in a project. Choose the line to see them and stop one.
- **Tips** show a quiet line after you send a message when a built-in feature can help, using rules on this Mac. Close a tip to hide it everywhere, or choose **Show closed tips again** in the settings.
- **Go ahead** always shows, even if you turn off **Permissions**.
