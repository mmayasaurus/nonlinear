---
title: "Preferences: General"
chapter: Preferences and backups
screens: [/preferences/general]
does: [set-name-and-notices, quick-add, practice]
keys: [anywhere]
related: [appearance, backups, first-start]
words: [settings, owner name, login, startup, notifications, notices, mac, non, terminal, command not found, send with, enter]
files: [web/src/screens/preferences/live.tsx, web/src/screens/preferences/general.tsx, web/src/screens/preferences/telling.ts, web/src/screens/preferences/mac-notices.tsx, web/src/screens/preferences/tell-me.tsx]
gallery: [prefs?show=Preferences, prefs?show=PreferencesUnasked, prefs?show=PreferencesOff]
checked: 2026-12-31 7892ddf67
tried: not yet
---
This screen sets what agents call you, whether Nonlinear starts when you log in to your Mac, which key sends comments and replies, and which events show notices on your Mac. Open it from **Preferences** at the bottom of the sidebar. Under `screen:/preferences/practice` you can copy teams from Linear and try changes in a separate window.

## Good to know

- Your save status appears at the top right (**Everything is saved**, **Saving…**, or a warning if a change failed or your name is still unsaved).
- **Send with** has three choices: `key:send` in comments, replies, answers, and verdict send-backs with Enter in rooms and chats (the default), `key:send` everywhere, or Enter everywhere (with Shift and Enter for a new line). `screen:/new` and editing text in place always keep `key:send`.
- Notices on your Mac are optional—`screen:/inbox` and `screen:/waiting` always show everything even if every notice switch is turned off.
- To protect privacy on a locked screen, a notice on your Mac never includes issue descriptions or comments—only what happened, which agent acted, and the issue title.
- Use **Find a setting** in the settings list on the left to jump to any setting in Preferences or Crew and accounts, and press `button:Back to app` or `key:back` (outside a text field) to return to the screen you left.
- Agents work with Nonlinear through a small command named `non`. **The non command** shows whether the link points to this app. If it offers `button:Link non`, press that once. If it says **Linked to this app** and Terminal can’t find `non`, use `~/.local/bin/non`. The agent’s **Sign-on instructions** include the path when needed.
