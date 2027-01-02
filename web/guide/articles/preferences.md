---
title: General
chapter: Settings and backups
screens: [/settings/general]
does: [set-name-and-notices, quick-add, practice]
keys: [anywhere]
related: [notifications, appearance, first-start]
words: [preferences, owner name, login, startup, mac, word count, non, terminal, command not found, send with, enter]
files: [web/src/screens/preferences/live.tsx, web/src/screens/preferences/general.tsx]
gallery: [prefs?show=Preferences]
checked: 2026-12-31 7892ddf67
tried: not yet
---
In General, choose what agents call you, whether Nonlinear opens at login, and which keys send comments and replies. Open it from **Settings** at the bottom of the sidebar or press `key:settings`. Under **Practice** you can copy teams from Linear and try changes in a separate window.

## Good to know

- Your save status appears at the top right (**Everything is saved**, **Saving…**, or a warning if a change failed or your name is still unsaved).
- **Send with** has three choices: `key:send` in comments, replies, answers, and verdict send-backs with Enter in rooms and chats (the default), `key:send` everywhere, or Enter everywhere (with Shift and Enter for a new line). `screen:/new` and editing text in place always keep `key:send`.
- Use **Find a setting** on the left to search by a setting’s current or former name. To return to the previous screen, press `button:Back to app`, or `key:back` outside a text field.
- Agents work with Nonlinear through a small command named `non`. Under `button:More options`, **Terminal tool (non)** shows whether the link points to this app. If there’s a problem, the setting appears automatically. Press `button:Link non` once if available. If it says **Linked to this app** and Terminal can’t find `non`, use `~/.local/bin/non`. The agent’s **Sign-on instructions** include the path when needed.
