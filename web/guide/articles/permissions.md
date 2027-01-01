---
title: Permissions
chapter: Preferences and backups
screens: [/preferences/permissions]
related: [chats, project-settings, ai-accounts]
words: [permissions, go ahead, bypass permissions, full access, ask first, agents, time limit, by AI]
files: [web/src/screens/preferences/permissions.tsx, web/src/screens/chats/context.tsx, web/src/screens/chats/live.tsx, web/src/screens/chats/conversation.tsx, crates/core/src/chat_context.rs, crates/core/src/chat_permissions.rs, crates/server/src/runner.rs, crates/server/src/chats.rs]
gallery: []
checked: 2027-01-01 029e91645c
tried: not yet
---
Open `screen:/preferences/permissions` to choose what agents can do in a project without asking you. In the regular app, you’ll see **Available only in the trial app**.

## Good to know

- Under **All chats**, choose `button:Ask me before anything` or `button:Ask me for the risky things`. The second option lets agents read and edit existing files in their own copy of the project. They ask before running commands you haven’t already allowed.
- Choose a different permission next to a project or chat. Open `button:More options` for teams and agents. The default shows which permission applies and where it comes from.
- Click the permission below the chat. Choose **This chat** or **All chats**, then `button:Go ahead`. You can also press `key:command` and search for “Bypass permissions” or “Full Access”.
- Choose **1 hour**, **Custom…** or **Always**. For **Custom…**, enter minutes, hours, days or a stop time. Press `button:Turn on`. Confirm wider access on your Mac.
- **Go ahead** lets agents delete files and send data outside this Mac without asking. You’ll see when it’s on, even if you hide permissions. When time runs out, the current step can finish. The setting changes to **Ask me before anything**, even if the default allows more. Nonlinear restarts the program in the same chat before handling your next request.
- A chat’s own permissions take priority, followed by its agent’s. **By AI** groups models across accounts. To make an exception for a project, choose `button:Set permissions by AI…` beside it.
- Otherwise, the stricter of the project’s and AI’s permissions wins by default. If the project has no setting, Nonlinear uses the strictest permission across the project’s and agent’s teams. Change how conflicts are resolved under **By AI** and check the example. Your choice also applies to memory and rule files.
- Changing **All chats** leaves exceptions in place. Choose `button:Apply to all…` to review the exceptions before replacing them. Press `key:undo` once to restore them all.
- Codex asks separately for access to your project folder. Once you allow it, Codex can edit files and run commands there without asking, even after **Go ahead** ends. It can also read files outside the folder. Codex always asks for extra access. You’ll still be asked before signing in, closing accounts or granting access to folders on your Mac.
- Restoring a backup resets permissions to **Ask me before anything**. Only you can grant access.
