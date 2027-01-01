---
title: Permissions
chapter: Preferences and backups
screens: [/preferences/permissions]
related: [chats, project-settings, ai-accounts]
words: [permissions, go ahead, bypass permissions, full access, ask first, agents, time limit, by AI]
files: [web/src/screens/preferences/permissions.tsx, web/src/screens/chats/context.tsx, web/src/screens/chats/live.tsx, web/src/screens/chats/conversation.tsx, crates/core/src/chat_context.rs, crates/core/src/chat_permissions.rs, crates/server/src/runner.rs, crates/server/src/chats.rs]
gallery: []
checked: 2027-01-01 8284757def
tried: not yet
---
Open `screen:/preferences/permissions` to choose what agents can do without asking in a project. Project work is available in the trial app. In the everyday app you’ll see **Comes later**.

## Good to know

- Under **All chats**, choose `button:Ask me before anything` or `button:Ask me for the risky things`. The second choice lets agents read and edit existing files in their own copy. Commands still ask unless you’ve allowed them.
- For an exception, choose beside a project or chat. Open `button:More options` for teams and agents. **Default** names the setting that applies.
- To give an agent more freedom, press the permission below the chat. Choose **This chat** or **All chats**, then `button:Go ahead`. You can also find it with `key:command` by typing “Bypass permissions” or “Full Access”.
- Choose **1 hour**, **Custom…** or **Always**. For a custom time, enter minutes, hours or days, or choose when to stop. Press `button:Turn on`. Confirm wider access on your Mac.
- **Go ahead** lets agents delete files and send data without asking. It stays visible even if you hide permissions. A running step can finish. When time runs out, that choice becomes **Ask me before anything**. Nonlinear restarts the program in the same chat before it handles the next request. A wider default stays out of effect.
- A chat’s own choice comes first, then its agent’s. With several AIs, **By AI** groups models across accounts. Choose `button:Different for one AI…` beside a project for an exception there.
- Otherwise the stricter of the project and AI settings wins. With no project choice, the strictest of the agent’s teams counts. Change which wins under **By AI** and check the example. This choice also applies to memory and rule files.
- Changing **All chats** keeps exceptions. `button:Apply to all…` lists the ones it will replace. One `key:undo` brings them back.
- Codex asks separately for its workspace. It can still run commands there after time runs out. It always asks for extra access. Questions about sign-ins, closing accounts and Mac folders stay in place.
- After restoring a backup, choose again to allow more. Only you can grant access.
