---
title: Inbox
chapter: Working with agents
screens: [/inbox]
does: [read-and-mark-inbox, reply-from-inbox]
related: [flags, waiting, claims]
words: [updates, notifications, activity, unread, news]
files: [web/src/screens/inbox/, crates/core/src/inbox.rs]
gallery: [Inbox, InboxEmpty]
checked: 2026-12-30 2d388c0f10
tried: not yet
---
This screen shows what happened while your agents worked: work that finished, got stuck, was sent back, needs an owner, or had a pull request merged. Nothing here waits for your answer. Items that need a decision stand in `screen:/waiting`.

## Good to know

- Unread items appear at the top under **While you were away**, split into **May need a look** and **Went well**. Earlier items you read before this visit stand under **Before that**.
- If an issue moved on since the update was written, the line tells you—for example, that it finished since or that another agent has it now.
- You can jump straight to the issue with `button:Open` on the right side.
- A pull request is a set of proposed code changes waiting to be checked and combined into a project.
