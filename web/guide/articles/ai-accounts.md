---
title: "Crew and accounts: AI accounts"
chapter: Working with agents
screens: [/crew/accounts]
does: [add-ai-account, see-how-full-plans-are]
related: [crew, hooks, usage-plans]
words: [sign in, login, plans, paid key, api key, claude, codex, glm, antigravity]
files: [web/src/screens/crew/live-accounts.tsx, web/src/screens/crew/accounts-page.tsx, web/src/screens/crew/account-add.tsx, web/src/screens/crew/account-rename.tsx, web/src/screens/crew/account-remove.tsx, web/src/screens/crew/account-state.tsx]
gallery: [crew]
checked: 2026-12-30 9e850f702e
tried: not yet
---
This screen shows the AI accounts your agents run on and how each program is signed in. You sign in through each program itself in Terminal—Nonlinear never sees your password or keys.

## Good to know

- Each line shows the program’s own reported state—such as signed in with a plan, running on a paid key, not signed in, or not installed—along with portraits of the agents using it and compact plan-limit lines when available.
- If an account is running on a paid key, every request costs money instead of using your plan. Press `button:Sign in…` to switch to your plan.
- Press `button:Ask again` at the bottom (or on a line) to ask each AI program for its current sign-in status. The page also checks again automatically when you return while a sign-in is open, or after a minute since the last check.
- For an account signed in with a plan, open its three-dots menu to choose `button:Ask again` or `button:Sign in again…`.
- Open the three-dots menu of any account to choose `button:Rename…` (can be undone with `key:undo`) or `button:Take out of Nonlinear…`. If you close the form with `button:Cancel`, the new name is kept, and the menu says `button:Go on renaming…`.
- Taking an account out moves any active agents on it to another account. Your account at its company and your usage numbers stay as they are.
- If you added the account, its folder goes to the Mac’s Trash, and its program signs out there first if it uses a sign-in. That cannot be undone.
- If it is the sign-in that the program itself uses on this Mac, it only leaves the list, and nobody signs out. `button:Add an account` brings it back.
- Separate account folders live on your Mac outside Nonlinear’s backups.
