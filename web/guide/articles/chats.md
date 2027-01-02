---
title: Chats
chapter: Working with agents
screens: [/chats, /chat/:chat, /crew/models, /crew/conversations, /preferences/chats]
related: [chat-messages, chat-suggestions, ai-accounts]
words: [context used, handoff, reminder, conversation, models, bring in, keep conversations, llama.cpp, Ollama, LM Studio, prompt, streaming, side by side, tabs, sidebar, quote, code]
files: [web/src/screens/chats/fill.tsx, crates/core/src/fill.rs, web/src/screens/chats/live.tsx, web/src/screens/crew/own-models.tsx, web/src/screens/chats/bring-in.tsx, web/src/screens/chats/keep.tsx, web/src/screens/chats/many.tsx, web/src/screens/chats/chat.tsx, web/src/screens/chats/write.tsx, web/src/screens/chats/said.tsx, web/src/parts/side-tabs/live-chat-sidebar.tsx, crates/wire/src/chats.rs, crates/server/src/chats.rs]
gallery: [chats, chats?show=overview, chats?show=changes, chats?show=file, chats?show=tasks, chats?show=many, chats?show=empty]
keys: [chat]
checked: 2026-12-30 2ffbd22b4
tried: not yet
---
Open `screen:/chats` from the sidebar, `key:chats` or `key:command`. Choose a model from your AI account, an [API key](guide:api-keys) or your Mac. Nonlinear saves replies as they appear.

## Good to know

- By default, Nonlinear reminds you when context is 80% full. In `screen:/preferences/chats`, you can adjust **Remind me** or choose **Do nothing** or **Refresh context automatically**. You stay in the same chat. The agent continues from a handoff.
- Click the percentage or token count below the message box, then choose **Refresh context…**. Review the handoff, add any corrections and choose **Refresh context now**.
- In `screen:/crew/models`, choose `button:Add a model` for Splash, llama.cpp or a running program like Ollama or LM Studio. Local models have no memory of their own.
- Choose `button:Bring in conversations…` to import copies from files or pasted text. Originals stay untouched. Choose `button:Go on from here…` in a copy to start a new draft.
- Set a time limit in `screen:/crew/conversations`. Preview what moves to [Trash](guide:trash), optionally including chats begun here.
- Pick a model on the start screen or choose `button:New chat` or `button:Every model…`. If your program doesn’t support chats, choose **Connect with an API key**. Check prices and spending limits first.
- Click the model name beside the message box to adjust effort, change instructions or switch models. If a reply fails, you may also see `button:Go on with another model…`.
- Unsent messages, quotes and files stay in [Drafts](guide:drafts). Choose `button:Stop` to keep the reply so far, then `button:Continue` or `button:Ask again`.
- Use `button:Arrange`, `key:command` or `key:fill-page` for tabs, split views, floating panes or separate windows.
- Search with `button:All chats`. Open a chat’s menu to `button:Rename` it, `button:Make an issue from this` or `button:Move to Trash`. Press `key:undo` or restore it from [Trash](guide:trash).
- The sidebar starts closed. Choose `button:Show sidebar` or press `key:sidebar`. Chats keep tab order and sidebar width.
- Inspect an issue’s work folder in **Changes**. Choose `button:Quote in chat` on a changed file or selected lines. Quotes appear above your draft. Select a sent quote to return to the code.
- If a file might contain passwords or keys, check the destination before you confirm the quote.
- Press `key:reopen-side-tab` to reopen the last closed tab. In small windows, `button:Back to chat` returns to your message.
- To follow helpers and commands, open a direct message or an issue in [Rooms](guide:rooms). Choose **Background tasks** from the sidebar’s plus menu.
