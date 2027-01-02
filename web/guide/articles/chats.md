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
tip: { rule: long-chat, says: "Nonlinear can write the handoff and continue in this chat when it gets long.", setting: long-chat }
checked: 2027-01-01 1d008ce68
tried: not yet
---
Open `screen:/chats` from the sidebar, `key:chats` or `key:command`. Choose a model from your AI account, an [API key](guide:api-keys) or your Mac. Nonlinear saves replies as they appear.

## Good to know

- Nonlinear asks programs to answer without tools. In the trial app, choose **Work in a project** for folder access.
- Between replies, click the model name, then click it again at the top. Check the folder and [Permissions](guide:permissions). **Go ahead** stays on within the same AI and account. Your Mac normally asks before you switch either. If a model can’t work there, choose `button:Project access…`, then `button:Just talk`.
- A message marks the switch. The new model receives the conversation. In long chats, it writes a handoff.
- Nonlinear reminds you when context is 80% full. In `screen:/settings/chats`, choose **Remind me**, **Do nothing** or **Refresh context automatically**.
- Under **Chat history** there, set a time limit. Preview what moves to [Trash](guide:trash), optionally including chats begun here.
- To refresh, click the percentage or token count, then **Refresh context…**. The agent writes a handoff without tools. Review or correct it. Choose **Refresh context now**. Permissions stay the same. Refreshing never extends **Go ahead**.
- In `screen:/settings/models`, choose `button:Add a model` for Splash, llama.cpp, Ollama or LM Studio. Local models have no memory of their own.
- `button:Bring in conversations…` copies files or pasted text without changing originals. Choose `button:Go on from here…` to start a draft.
- Choose `button:New chat` or `button:Every model…`. Check prices and spending limits before choosing **Connect with an API key**.
- Click the model name for effort and instructions. After a failed reply, try `button:Go on with another model…`.
- Unsent messages, quotes and files stay in [Drafts](guide:drafts). Choose `button:Stop` to keep the reply so far, then `button:Continue` or `button:Ask again`.
- Use `button:Arrange`, `key:command` or `key:fill-page` for tabs, split views, floating panes or separate windows.
- Search with `button:All chats`. Open a chat’s menu to `button:Rename` it, `button:Make an issue from this` or `button:Move to Trash`. Press `key:undo` or restore it from [Trash](guide:trash).
- Choose `button:Show sidebar` or press `key:sidebar`. Chats remember tab order and sidebar width.
- In **Changes**, choose `button:Quote in chat` for files or lines. Check quotes above your draft for passwords or keys. Sent quotes link back to code.
- Press `key:reopen-side-tab` to reopen the last closed tab. In small windows, `button:Back to chat` returns to your message.
- Follow helpers and commands in [Rooms](guide:rooms) or **Background tasks** in the sidebar’s plus menu.
