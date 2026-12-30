---
title: Let your AI programs report to Nonlinear
chapter: Working with agents
words: [hooks, install hooks, remove hooks, claude hooks, codex hooks, approve]
files: [web/src/screens/crew/live-hooks.tsx, web/src/screens/crew/hooks-page.tsx, web/src/screens/crew/hooks-change.tsx]
gallery: [crew]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
Adding hooks lets Claude and Codex tell Nonlinear automatically when an agent starts, finishes a step, stops, or leaves a session. Nonlinear never modifies a program’s settings until you review the exact lines and approve them.

## Steps

1. Open `screen:/crew/hooks` (open **Crew and accounts**, then **Hooks**).
2. Find the program line you want to connect and press `button:Add hooks…`.
3. Read the four moments shown in the dialog, the settings file path, and every `+` line that will be added.
4. Press `button:Add` (the button names how many lines are added) to write them, or `button:Not now` to leave the file untouched.
5. For **Codex**, approve the new hooks inside Codex itself: type `/hooks` in Codex in Terminal, or open **Settings** then **Hooks** in the Codex app.
6. Start a new session for one of your agents. The line updates to **Works** as soon as the first sign arrives.

## Good to know

- Nonlinear saves a backup copy of the settings file beside it and leaves every other setting unchanged. If the file changed while the dialog was open, press `button:Look again` to refresh before approving.
- To remove hooks later, press `button:Take away`, review the `−` lines, and confirm. Removing hooks from Codex can shift other hooks behind them; the dialog tells you if any need re-approval in Codex.
- Codex in Terminal and the Codex app have separate settings files, so add hooks to each one you use.
- If `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB` is set in Terminal, Claude’s hooks still work though signs may not show here. If `CODEX_HOME` is set, Codex reads its settings from that folder instead of `~/.codex/hooks.json`.
