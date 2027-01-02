---
title: Let your AI programs report to Nonlinear
chapter: Working with agents
words: [hooks, install hooks, remove hooks, claude hooks, codex hooks, grok, muse, approve]
files: [web/src/screens/crew/live-hooks.tsx, web/src/screens/crew/hooks-page.tsx, web/src/screens/crew/hooks-change.tsx]
gallery: [crew]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
**Activity from each program** lets your AI program tell Nonlinear automatically when an agent starts, finishes a step, stops, or leaves a `word:session`. Nonlinear never modifies a program’s settings until you review the exact lines and approve them.

## Steps

1. Open `screen:/settings/accounts` and go to **Activity from each program**.
2. Find the program or account and press `button:Enable activity updates…`. If there’s no button, follow the instructions next to the program or account. For Grok, you may need to create a `hooks` folder in its settings folder first.
3. Check when the program will report activity, which settings file will change, and each `+` line to be added.
4. Press `button:Add` (the button names how many lines are added) to write them, or `button:Not now` to leave the file untouched.
5. For **Codex**, approve the new hooks inside Codex itself: type `/hooks` in Codex in Terminal, or open **Settings** then **Hooks** in the Codex app.
6. Start a new session for one of your agents. When Nonlinear receives the first update, the account shows **Working** and the time of the last activity.

## Good to know

- Nonlinear saves a backup copy of the settings file beside it and leaves every other setting unchanged. If the file changed while the dialog was open, press `button:Refresh` before approving.
- To remove hooks later, press `button:Remove activity updates…`, review the `−` lines, and confirm. If removing hooks changes the order of other Codex hooks, the dialog tells you how many need your approval again.
- Each account with a separate settings file appears on its own line, so add hooks to every one you use. Codex in Terminal and the Codex app share one **Codex** line unless `CODEX_HOME` points Codex in Terminal to a different settings folder.
- If you turned on Claude’s `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB` setting (`1` or `true`) in Terminal, Claude’s hooks still work though signs may not show here. If you set `CODEX_HOME` in Terminal to pick a custom Codex folder, Codex reads its settings there instead of `.codex/hooks.json` in your home folder.
