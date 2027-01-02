---
title: Permissions
chapter: Settings and backups
screens: [/settings/permissions]
related: [chats, project-settings, ai-accounts]
words: [permissions, go ahead, bypass permissions, full access, ask first, agents, time limit, by AI]
files: [web/src/screens/preferences/permissions.tsx, web/src/screens/chats/context.tsx, web/src/screens/chats/live.tsx, web/src/screens/chats/conversation.tsx, crates/core/src/chat_context.rs, crates/core/src/chat_permissions.rs, crates/server/src/runner.rs, crates/server/src/chats.rs]
gallery: []
checked: 2027-01-01 b8395c69d
tried: not yet
---
Open `screen:/settings/permissions` to choose what agents can do in a project without asking you. In the regular app, you’ll see **Available only in the trial app**.

## Good to know

- Under **All chats**, choose `button:Ask me before anything` or `button:Ask me for the risky things`. The second option lets agents read and edit existing files in their own copy of the project. They ask before running commands you haven’t already allowed.
- Choose a different permission next to a project, chat, team or agent. The default shows which permission applies and where it comes from.
- Click the permission below the chat. Choose **This chat** or **All chats**, then `button:Go ahead`. You can also press `key:command` and search for “Bypass permissions” or “Full Access”.
- Choose **1 hour**, **Custom…** or **Always**. For **Custom…**, enter minutes, hours, days or a stop time. Press `button:Turn on`. Confirm wider access on your Mac.
- **Go ahead** lets agents delete files and send data outside this Mac without asking. You’ll see when it’s on, even if you hide permissions. When time runs out, the current step can finish. The setting changes to **Ask me before anything**, even if the default allows more. Nonlinear restarts the program in the same chat before handling your next request.
- Chat permissions come first, then the agent’s. **By AI** groups models across accounts. For exceptions, choose `button:Set permissions by AI…` beside a project.
- Projects inherit their teams’ strictest setting. An agent’s assigned teams can only tighten it. Without a project, the strictest setting among those assigned teams applies. **Every team** adds no team permissions.
- By default, the stricter project or AI setting wins. Check the example under **By AI** when changing this. Your choice also covers memory and rule files.
- Changing **All chats** leaves exceptions in place. Choose `button:Apply to all…` to review the exceptions before replacing them. Press `key:undo` once to restore them all.
- Codex asks separately for access to your project folder. Once you allow it, Codex can edit files and run commands there without asking, even after **Go ahead** ends. It can also read files outside the folder. Codex always asks for extra access. You’ll still be asked before signing in, closing accounts or granting access to folders on your Mac.
- Under [Folders that name an agent](guide:name-folders), choose whether to confirm agent names in new folders.
- Restoring a backup resets permissions to **Ask me before anything**. Only you can grant access.
