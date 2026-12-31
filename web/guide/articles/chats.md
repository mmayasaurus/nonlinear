---
title: Chats
chapter: Working with agents
screens: [/chats, /chat/:chat]
related: [ai-accounts, drafts, trash]
words: [conversation, models, prompt, streaming, side by side, tabs]
files: [web/src/screens/chats/live.tsx, web/src/screens/chats/many.tsx, web/src/screens/chats/chat.tsx, crates/wire/src/chats.rs, crates/server/src/chats.rs]
gallery: [chats]
keys: [chat]
checked: 2026-12-30 2ffbd22b4
tried: not yet
---
Chat with a model through a signed-in Claude Code or Codex account, an [API key](guide:api-keys), or a model running on your Mac. Answers stream in as they are written, and chats stay saved in Nonlinear alongside your work. Open `screen:/chats` from the sidebar, with `key:chats`, or through `key:command`.

## Good to know

- If your program doesn’t support chats here, choose a provider under **Connect with an API key** in the model picker. Check the price and spending limits before sending a message.
- Pick a model on the start screen or choose `button:New chat` (or `button:Every model…`) to start a conversation and adjust model settings before the first message.
- Unsent messages and attached files are kept automatically as drafts and appear on `screen:/drafts` if you leave before sending.
- While a model is answering, press `button:Stop` to halt it. What arrived so far stays on screen, and you can choose `button:Go on` or `button:Ask again`.
- Use the settings control beside the message box to adjust effort, instructions, and other options offered by that model, or choose `button:Go on with another model…` to switch models mid-conversation.
- You can keep several chats open at once as tabs, side by side, floating over the workspace, or in their own windows. Use `button:Arrange`, `key:command`, or `key:fill-page` to rearrange panes.
- Choose `button:All chats` to search across your chats, and use a chat’s three-dots menu to `button:Rename` it, `button:Make an issue from this`, or `button:Move to the trash` (which you can undo with `key:undo` or restore from `screen:/trash`).
