---
title: Let a chat work in a project
chapter: Working with agents
related: [permissions, chat-memory, code-tab]
words: [worktree, folder, ask before some things, go ahead, stop, project access, commands]
files: [web/src/screens/chats/chat.tsx, web/src/screens/chats/pick.tsx, web/src/screens/chats/conversation.tsx, web/src/screens/code/code.tsx, crates/app/src/desk.rs, crates/app/src/trial.rs, crates/app/src/running.rs, crates/server/src/runner.rs, crates/server/src/chats.rs, crates/core/src/chat_permissions.rs]
gallery: [chats?may=1]
checked: 2027-01-02 8f53095ee9
tried: not yet
---
A chat can read and change files and run commands in a folder you choose. For now, only the trial app offers this, with test programs standing in for Claude Code and Codex.

## Steps

1. In `screen:/chats`, open the chat’s menu and choose `button:Work in a project…`. If the choice is dimmed, check which model you’re using.
2. Choose the project you’re working on. Click `button:Choose folder…`. On your Mac, select a linked Git worktree for that project. That’s a separate working copy. You can’t use the main copy.
3. Read **Work in this folder?** on your Mac. Check the path and what the program can do without asking. Once you agree, look below the message box for the project, folder and branch.
4. Tell the agent what to do. Answer questions about the work in the chat. When **May I?** appears, click `button:Review request…`. Read the proposed change or command on your Mac and decide there. Choose `button:Don’t allow` or `button:Allow once`. For some commands you can also choose `button:Allow in this chat` or `button:Allow in this project until quit`.
5. Read the steps in the chat. For an issue’s work folder, open its [Code tab](guide:code-tab), choose that folder and select **Since the last commit**. This includes other edits in the folder too.
6. Click `button:Stop` or press `key:back` to interrupt the reply. Changes already made stay in the folder. To end access, choose `button:Project access…`, then `button:Just talk` on your Mac. Quitting Nonlinear also ends access.

## Good to know

Click the permission below the chat to change it. To withdraw permission for a command, choose `button:Project access…`, then `button:Allowed commands…` and `button:Forget this command`. Nonlinear can check only the steps a program reports.

- **Ask me before anything** asks before each reported step unless you’ve already allowed it.
- **Ask me for the risky things** lets the agent read and edit ordinary existing files in this copy. It asks before new commands.
- **Go ahead** lets the agent delete files and send data outside your Mac without asking. Check [how long it lasts](guide:permissions).

Codex can’t ask before every step. Once you grant access, it can read outside the folder, edit files inside it and run commands there without asking.
