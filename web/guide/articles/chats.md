---
title: Chats
chapter: Working with agents
screens: [/chats, /chat/:chat, /settings/models, /settings/chats]
does: [work-in-a-project, chat-memory, save-chat]
related: [chat-messages, chat-suggestions, ai-accounts]
words: [context used, handoff, reminder, conversation, models, bring in, keep conversations, llama.cpp, Ollama, LM Studio, prompt, streaming, side by side, tabs, sidebar, quote, code]
files: [web/src/screens/chats/fill.tsx, crates/core/src/fill.rs, web/src/screens/chats/live.tsx, web/src/screens/crew/own-models.tsx, web/src/screens/chats/bring-in.tsx, web/src/screens/chats/keep.tsx, web/src/screens/chats/many.tsx, web/src/screens/chats/chat.tsx, web/src/screens/chats/write.tsx, web/src/screens/chats/said.tsx, web/src/parts/side-tabs/live-chat-sidebar.tsx, crates/wire/src/chats.rs, crates/server/src/chats.rs]
gallery: [chats, chats?show=overview, chats?show=changes, chats?show=file, chats?show=tasks, chats?show=many, chats?show=empty]
keys: [chat]
checked: 2027-01-01 1d008ce68
tried: not yet
---
Open `screen:/chats` from the sidebar, `key:chats` or `key:command`. Choose a model from your AI account, an [API key](guide:api-keys) or your Mac. Nonlinear saves replies as they appear.

## Good to know

- Nonlinear asks programs to answer without tools. In the trial app, you can choose **Work in a project** and set [Permissions](guide:permissions).
- By default, Nonlinear reminds you when context is 80% full. In `screen:/settings/chats`, change **Remind me at**, or choose **Do nothing** or **Refresh context automatically**.
- To refresh now, click the percentage or token count below the message box, then **Refresh context…**. The agent writes a handoff without tools. Review or correct it and choose **Refresh context now**. You keep the same chat and permissions. Refreshing never extends **Go ahead**.
- In `screen:/settings/models`, choose `button:Add a model` for Splash, llama.cpp or a running program like Ollama or LM Studio. Local models have no memory of their own.
- `button:Bring in conversations…` copies files or pasted text without changing originals. Choose `button:Go on from here…` to start a draft.
- Under **Chat history** in `screen:/settings/chats`, choose how long to keep temporary copies of imported chats. You can include chats started in Nonlinear and preview what will move to [Trash](guide:trash).
- Pick a model on the start screen or choose `button:New chat` or `button:Every model…`. If your program doesn’t support chats, check prices and spending limits before choosing **Connect with an API key**.
- Click the model name to adjust effort, change instructions or switch models. After a failed reply, try `button:Go on with another model…` if available.
- Unsent messages, quotes and files stay in [Drafts](guide:drafts). Choose `button:Stop` to keep the reply so far, then `button:Continue` or `button:Ask again`.
- Use `button:Arrange`, `key:command` or `key:fill-page` for tabs, split views, floating panes or separate windows.
- Search with `button:All chats`. Open a chat’s menu to `button:Rename` it, `button:Make an issue from this` or `button:Move to Trash`. Press `key:undo` or restore it from [Trash](guide:trash).
- Choose `button:Show sidebar` or press `key:sidebar`. Chats remember tab order and sidebar width.
- In **Changes**, choose `button:Quote in chat` on a file or selected lines. Check the destination for quotes containing passwords or keys. Quotes appear above your draft. Select a sent quote to return to the code.
- Press `key:reopen-side-tab` to reopen the last closed tab. In small windows, `button:Back to chat` returns to your message.
- To follow helpers and commands, open a direct message or issue in [Rooms](guide:rooms). Choose **Background tasks** from the sidebar’s plus menu.
