---
title: Chats
chapter: Working with agents
related: [rooms, code-tab, ai-accounts]
keys: [chat]
words: [chats, models, sidebar, quote, tabs, code]
files: [web/src/screens/chats/chat.tsx, web/src/screens/chats/write.tsx, web/src/screens/chats/said.tsx, web/src/parts/side-tabs/live-chat-sidebar.tsx]
gallery: [chats?show=overview, chats?show=changes, chats?show=file, chats?show=tasks, chats?show=many, chats?show=empty]
checked: 2026-12-30 84381d8d5a
tried: not yet
---
Chats let you talk directly with local models on your Mac or models on your AI accounts, with an optional tabbed sidebar beside each chat.

## The sidebar beside a chat

- Each new chat starts with its sidebar closed. Press `button:Show sidebar` (or `key:sidebar`) in the chat header to open or hide it; your open tabs, order, and width are saved per chat.
- To follow an agent’s helpers and background commands, open a direct message or an issue in [Rooms](guide:rooms) and choose **Background tasks** from the sidebar’s plus menu.
- Open a **Changes** tab to pick any visible issue that has a work folder and inspect its live diffs while you write.
- Use `button:Quote in chat` on marked lines or a changed file to place a compact tag above the message box without losing what you typed. Sent messages keep the tag so you can jump back to those lines later.
- If a file may hold passwords or keys, Nonlinear asks before quoting it and names the company when the chat runs on a company model.
- Press `key:reopen-side-tab` to bring back the last closed sidebar tab, or `button:Back to chat` when using the sidebar in a small window.
