---
title: Permissions
chapter: Preferences and backups
screens: [/preferences/permissions]
related: [chats, project-settings, ai-accounts]
words: [permissions, go ahead, bypass permissions, full access, ask first, agents, time limit, by AI]
files: [web/src/screens/preferences/permissions.tsx, web/src/screens/chats/context.tsx, web/src/screens/chats/live.tsx, web/src/screens/chats/conversation.tsx, crates/core/src/chat_context.rs, crates/core/src/chat_permissions.rs, crates/server/src/runner.rs, crates/server/src/chats.rs]
gallery: []
checked: 2027-01-01 b8395c69d
tried: not yet
---
Open `screen:/preferences/permissions` to choose what agents can do in a project without asking you. In the regular app, you’ll see **Available only in the trial app**.

## Good to know

- Under **All chats**, choose `button:Ask me before anything` or `button:Ask me for the risky things`. **Ask me for the risky things** lets agents read and edit existing files in their project copy. They ask before running new commands.
- Choose different permissions beside projects or chats. For teams and agents, open `button:More options`. Defaults show their source.
- Below the chat, choose a permission for **This chat** or **All chats**. For `button:Go ahead`, try `key:command` and search for “Bypass permissions” or “Full Access”.
- Choose **1 hour**, **Custom…** or **Always**. For **Custom…**, enter minutes, hours, days or a stop time. Press `button:Turn on`. Confirm wider access on your Mac.
- **Go ahead** lets agents delete files and send data outside this Mac without asking. It stays visible. When time runs out, the current step can finish. **Ask me before anything** applies even if the default allows more. Nonlinear restarts the program in the same chat for your next request.
- Chat permissions come first, then the agent’s. **By AI** groups models across accounts. For exceptions, choose `button:Set permissions by AI…` beside a project.
- Projects inherit their teams’ strictest setting. An agent’s teams can only make permissions stricter. Outside projects, the strictest team applies. **Every team** adds no team permissions.
- The stricter project or AI setting normally wins, including for memory and rule files. See **By AI**.
- **Ask before switching AIs or accounts in project chats** is on by default. To stop these prompts, turn it off and confirm. Or select **Don’t ask again when I switch AIs or accounts**, then **Switch AI**. Canceling changes nothing.
- It applies to the whole Mac. The picker still shows the folder and permissions. Restoring a backup turns these prompts back on.
- Changing **All chats** leaves exceptions in place. Choose `button:Apply to all…` to review the exceptions before replacing them. Press `key:undo` once to restore them all.
- With folder access, Codex can edit files and run commands there even after **Go ahead** ends. It can read outside the folder. Extra access needs approval. Your Mac still asks about sign-ins, closing accounts, first folder access, spending and GitHub.
- Restoring a backup resets permissions to **Ask me before anything**. Only you can grant access.
