---
title: Read what happened and mark it as read
chapter: Working with agents
words: [inbox, unread, mark read, catch up, updates]
files: [web/src/screens/inbox/live.tsx, web/src/screens/inbox/inbox.tsx, web/src/screens/inbox/lines.ts]
gallery: [Inbox, InboxEmpty]
checked: 2026-12-30 7046526b4
tried: not yet
---
Your `screen:/inbox` keeps a running list of finished work, stuck issues, merged pull requests (sets of code changes combined into a project), and hand-backs, with a dot marking each unread line. You can read them one by one or clear the whole list at once.

## Steps

1. Open `screen:/inbox` in the sidebar, or press `key:inbox`.
2. To read an unread item and mark it read, click it in the left list—or move to it with the arrow keys and press Enter.
3. Moving to another line marks both the new line and the previously open one (including the first line that opened on arrival) as read.
4. To mark every unread line as read at once, press `button:Mark all as read` at the top right (it turns off when nothing is unread).
5. To load older items, scroll to the bottom of the left list and press `button:Show earlier ones`.

## Good to know

- The first line opens by itself when you visit `screen:/inbox`, so it stays marked **New** until you press it, move to another line, or press `button:Mark all as read`.
- Anything that arrives while you press `button:Mark all as read` stays unread so you do not miss it.
- Marking lines as read cannot be undone, because every item stays in `screen:/inbox` under **Before that**.
