---
title: Start here
chapter: Getting started
words: [intro, overview, beginner, getting started, basics, first, sidebar, fold]
files: [web/src/screens/welcome/welcome.tsx, web/src/screens/welcome/live.tsx, web/src/screens/all.ts, web/src/screens/shell/sidebar.tsx, web/src/screens/shell/shell.tsx, web/src/screens/shell/settings-side.tsx]
gallery: [prefs?show=StartYou, prefs?show=StartTeam, prefs?show=StartAccounts, prefs?show=StartAgent]
checked: 2026-12-30 c5c63e8b80
tried: not yet
---
Nonlinear is a workspace on your Mac that keeps track of work for you and your AI agents, so no two agents do the same job at once. Everything stays on your Mac and costs nothing.

## How work fits together

- A **team** holds projects and issues that belong together and gives every issue a short code like `APP-1`.
- An **issue** is a note about one piece of work, with a status (such as **To do** or **In progress**) and a **Done means** checklist of what has to work when it finishes.
- An **agent** is an AI program that takes a `word:claim` on one issue at a time, works on it, and records what it tried and proved.

## Five things to do first

1. In `screen:/welcome`, enter what agents should call you, create your first team and pick a second backup folder if you have one. Under **Your AI accounts**, check which programs are on this Mac. Sign in or [add an account](guide:add-ai-account), then choose what your first agent runs on. You can also add an API key for chats. Everything after your name can wait.
2. **Write down one piece of work:** press `key:new` to open `screen:/new`, add a clear title and a few **Done means** lines, and press `button:Create issue`. See [Write an issue so an agent can take it](guide:write-an-issue).
3. **Look over your board:** open `screen:/team/:team/issues` (`key:all`) and switch between `button:Board` (columns of cards) and `button:List` (compact rows) to see everything in your team.
4. **Answer what waits for you:** whenever a number appears beside `screen:/waiting` (`key:waiting`), open it to answer an agent’s question or accept finished work.
5. **Catch up in `screen:/inbox`:** press `key:inbox` to see what agents finished, got stuck on, or sent back while you were away.

## Finding your way around

- Press `button:Projects` or `button:On shift now` in the sidebar to fold or reopen the list while keeping your open project in sight.
- Press `key:command` anywhere to open the [command menu](guide:command-menu) and jump to any screen or issue.
- Press `key:shortcuts` when not typing to see all keyboard shortcuts (see [How keyboard shortcuts work](guide:shortcuts)), or press `key:guide` or the **?** at the right end of any screen’s head to open this guide.
