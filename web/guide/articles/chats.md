---
title: Chats
chapter: Working with agents
screens: [/chats, /chat/:chat, /crew/models, /crew/conversations, /preferences/chats]
related: [ai-accounts, rooms, code-tab]
words: [context used, handoff, reminder, conversation, models, bring in, keep conversations, llama.cpp, Ollama, LM Studio, prompt, streaming, side by side, tabs, sidebar, quote, code]
files: [web/src/screens/chats/fill.tsx, crates/core/src/fill.rs, web/src/screens/chats/live.tsx, web/src/screens/crew/own-models.tsx, web/src/screens/chats/bring-in.tsx, web/src/screens/chats/keep.tsx, web/src/screens/chats/many.tsx, web/src/screens/chats/chat.tsx, web/src/screens/chats/write.tsx, web/src/screens/chats/said.tsx, web/src/parts/side-tabs/live-chat-sidebar.tsx, crates/wire/src/chats.rs, crates/server/src/chats.rs]
gallery: [chats, chats?show=overview, chats?show=changes, chats?show=file, chats?show=tasks, chats?show=many, chats?show=empty]
keys: [chat]
checked: 2026-12-30 2ffbd22b4
tried: not yet
---
Open `screen:/chats` from the sidebar, `key:chats` or `key:command`. Choose a model from your AI account, an [API key](guide:api-keys) or your Mac. Nonlinear saves replies as they appear.

## Good to know

- In `screen:/preferences/chats`, **Remind me** starts at 80% full. Choose **Do nothing** or **Refresh context automatically**. You stay in the same chat. The agent continues from a handoff.
- Press the context reading, then **Refresh context now**. Check the handoff and edit it before continuing.
- In `screen:/crew/models`, choose `button:Add a model` for Splash, llama.cpp or a running program like Ollama or LM Studio. Local models have no memory of their own.
- Choose `button:Bring in conversations…` and select copies from a file or pasted text. Originals stay untouched. Choose `button:Go on from here…` in a copy to start a new draft.
- Set a time limit in `screen:/crew/conversations`. Review how many copies would move to [Trash](guide:trash). You can include chats begun here too.
- Pick a model on the start screen or choose `button:New chat` or `button:Every model…`. If your program doesn’t support chats, choose **Connect with an API key**. Check prices and spending limits first.
- Beside the message box, adjust effort and instructions or choose `button:Go on with another model…`.
- Unsent messages, quotes and files stay in [Drafts](guide:drafts). Choose `button:Stop` to keep the reply so far, then `button:Continue` or `button:Ask again`.
- Use `button:Arrange`, `key:command` or `key:fill-page` to work in tabs, side by side, in floating panes or in separate windows.
- Search with `button:All chats`. Open a chat’s menu to `button:Rename` it, `button:Make an issue from this` or `button:Move to Trash`. Press `key:undo` or restore it from [Trash](guide:trash).
- Each chat starts with its sidebar closed. Choose `button:Show sidebar` or press `key:sidebar`. Each chat keeps its tabs, their order and the sidebar width.
- Open **Changes** to inspect an issue’s work folder. Choose `button:Quote in chat` on a changed file or selected lines. The quote appears above your draft. Select a sent quote to return to the code.
- If a file might contain passwords or keys, check the destination before you confirm the quote.
- Press `key:reopen-side-tab` to reopen the last closed tab. In a small window, choose `button:Back to chat` to return to your message.
- To follow helpers and commands, open a direct message or an issue in [Rooms](guide:rooms). Choose **Background tasks** from the sidebar’s plus menu.
