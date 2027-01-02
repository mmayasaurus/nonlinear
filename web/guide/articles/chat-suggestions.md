---
title: Choose what’s around the text field
chapter: Working with agents
related: [chats, chat-messages]
words: [suggestions, slash commands, commands running, background, commit and push, run the tests, hide, order, text field]
files: [web/src/screens/chats/suggestions.ts, web/src/screens/chats/around.ts, web/src/screens/chats/around-field.tsx, web/src/screens/chats/around-settings.tsx, crates/server/src/runner.rs, crates/server/src/running.rs]
gallery: []
checked: 2027-01-01 d35944037
tried: not yet
---
Nonlinear can show a few helpful things above and below the place where you write in a chat. You decide which ones, and in which order.

## Steps

1. Open `screen:/preferences/chats` and go to **Around the text field**.
2. Turn a line on or off.
3. Drag a line by its handle to move it. With the keyboard, go to the handle and press Enter.
4. To add a suggestion of your own, choose when it shows, write the words and choose `button:Add`.
5. To choose something else for one chat, open that chat’s menu, then **Around the text field…**.

## Good to know

- Suggestions come from rules on this Mac. No model is asked, so they cost nothing.
- You may see **Commit and push** after a chat changed files, **Run the tests** after code changed, and **Refresh context…** when more than half of the context is used.
- A suggestion puts its words in the text field. Add to them or send them as they are. You can also choose to send suggestions as soon as you press them.
- Suggestions change after a reply, never while you’re writing.
- Right-click a suggestion to hide it in this chat or everywhere. Bring it back in the settings.
- Commands that keep running show in chats that work in a project. Choose the line to see them and stop one.
- **Go ahead** always shows, even if you turn off **Permissions**.
