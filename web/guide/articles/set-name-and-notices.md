---
title: Set your name, open at login, and manage Mac notifications
chapter: Preferences and backups
words: [owner name, notifications, alerts, startup, autostart, login, notices, start by itself, tell me on the mac]
files: [web/src/screens/preferences/live.tsx, web/src/screens/preferences/general.tsx, web/src/screens/preferences/owners-name.ts, web/src/screens/preferences/telling.ts, web/src/screens/preferences/mac-notices.tsx, web/src/screens/preferences/tell-me.tsx]
gallery: [prefs?show=Preferences, prefs?show=PreferencesUnasked, prefs?show=PreferencesOff, prefs?show=TellMe]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
Set the name your agents call you, choose whether Nonlinear launches when you log in, and pick which events show notices on your Mac.

## Steps

1. Open `screen:/preferences/general` from **Preferences** at the bottom of the sidebar.
2. Under **Your name**, type what agents should call you, then press Enter or leave the field to save.
3. Under **Open at login**, turn on **When you log in to this Mac** if agents need to reach Nonlinear before you open a window.
4. Under **Mac notifications**, if macOS has not asked for permission yet, press `button:Request permission…`, then `button:Request permission`, and choose **Allow** under **Options** in the macOS prompt.
5. If notices are already turned off for Nonlinear in macOS, press `button:Open System Settings` and turn on **Allow notifications**—Nonlinear detects the change when you return.
6. Choose which events trigger a Mac notification.

## Good to know

- Five notices start on by default: **Agent question**, **Agent stuck**, **Work needs your review**, **Nonlinear problem**, and **Agent in a new folder**.
- Five start off by default: **Issue completed**, **Pull request merged**, **Work sent back**, **An issue is unclaimed**, and **Answer relayed**.
- Your name cannot be empty. Press `key:back` while typing to revert unsaved letters, or `key:undo` after saving to restore your previous name.
- Notice switches save automatically and are changed back here rather than with `key:undo`.
- Under **Send with**, choose the default (`key:send` in comments and Enter in chats), `key:send` everywhere, or Enter everywhere; `screen:/new` and editing in place always keep `key:send`.
