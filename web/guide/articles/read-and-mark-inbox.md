---
title: Read what happened and mark it as read
chapter: Working with agents
words: [inbox, unread, mark read, catch up, updates, bell, notifications]
files: [web/src/screens/inbox/live.tsx, web/src/screens/inbox/inbox.tsx, web/src/screens/inbox/lines.ts, web/src/screens/yours/bell.tsx, crates/core/src/bells.rs]
gallery: [Inbox, InboxEmpty]
checked: 2026-12-31 c7b4928d4d
tried: not yet
---
Your `screen:/inbox` keeps a running list of completed issues, stuck issues, merged `word:pull request|pull requests`, and hand-backs, with a dot marking each unread line. You can read them one by one or clear the whole list at once.

## Steps

1. Open `screen:/inbox` in the sidebar, or press `key:inbox`.
2. To read an unread item and mark it read, click it in the left list—or move to it with the arrow keys and press Enter.
3. Moving to another line marks both the new line and the previously open one (including the first line that opened on arrival) as read.
4. To mark every unread line as read at once, press `button:Mark all as read` at the top right (it turns off when nothing is unread).
5. Scroll down the list on the left to load older items.

## Good to know

- Open an issue or project and click the bell at the top. Choose `button:All activity`, `button:Only when I’m needed`, or `button:Mute`. Press `key:bell` to switch between All activity and the default setting. An issue’s notification setting overrides its project’s. If neither has a setting, your **Mac notifications** preferences apply. You’ll still see questions and other items in **Waiting on you**.
- Open a saved view and click the bell. Choose whether to get notifications when issues appear in the view, when they’re completed, or both. Press `key:bell` to turn notifications for issues added to the view on or off. An issue must stay in the view for a minute before you get a notification that it was added. You won’t get notifications for issues already in the view or for your own changes. If several issues appear at once, you’ll get one notification.
- The first line opens automatically when you visit `screen:/inbox`, so it stays marked **New** until you press it, move to another line, or press `button:Mark all as read`.
- Anything that arrives while you press `button:Mark all as read` stays unread so you do not miss it.
- Marking lines as read cannot be undone, because every item stays in `screen:/inbox` under **Before that**.
