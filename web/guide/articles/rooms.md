---
title: Rooms
chapter: Working with agents
screens: [/rooms, /project/:project/room]
related: [chats, code-tab, crew]
keys: [chat]
words: [rooms, sidebar, talk, messages, direct, tabs, background tasks, helpers, commands]
files: [web/src/screens/rooms/rooms.tsx, web/src/screens/rooms/live.tsx, web/src/screens/rooms/talk.tsx, web/src/screens/rooms/write.tsx, web/src/parts/side-tabs/side-tabs.tsx, web/src/parts/side-tabs/tasks.tsx, web/src/parts/side-tabs/running.ts]
gallery: [rooms?show=overview, rooms?show=changes, rooms?show=file, rooms?show=tasks, rooms?show=many, rooms?show=empty]
checked: 2026-12-30 84381d8d5a
tried: not yet
---
Rooms include messages for everyone, discussions about projects and issues, direct messages with an agent and conversations between two agents.

## Good to know

- Press `button:Show sidebar` (or `key:sidebar`) in the header to show or hide the tabbed sidebar beside any room. Drag the divider or use the arrow keys to resize it.
- **Overview** replaces the right-hand panel and shows who is in the room or what an agent is working on. Press the plus button to open **Changes**. In an issue room, you can also open the issue’s attached files there. In any room, Option-click a file link to open it in a tab.
- In a direct message or an issue room, press the plus button and choose **Background tasks**. A direct message shows that agent’s tasks. An issue room follows the current work or review claim.
- The sidebar button counts tasks that are running or waiting for your approval. Open a task to read its latest output. Some programs report only helpers, and some commands have no saved output.
- Use `button:Stop` when available. Wait for the task’s status to change. Otherwise, `button:Ask the agent to stop it` adds a request to your draft. Review it and press `button:Send`.
- Hold Option when you click an issue or file link in a message to open it in a sidebar tab. Click without Option to open it as usual.
- Reorder tabs by dragging or with Option and the Left or Right arrow key. Close a tab with its close button, middle click, or Delete, and press `key:reopen-side-tab` to reopen the last closed tab.
- In a small window, opening the sidebar fills the view with `button:Back to chat` at the top while keeping anything you typed in the message box.
