---
title: Add and sign in to an AI account
chapter: Working with agents
words: [add account, sign in, claude, codex, glm, antigravity, paid key]
files: [web/src/screens/crew/live-accounts.tsx, web/src/screens/crew/accounts-page.tsx, web/src/screens/crew/account-add.tsx, web/src/screens/crew/account-rename.tsx, web/src/screens/crew/account-remove.tsx, web/src/screens/crew/sign-ins.ts]
gallery: [crew]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
You can add accounts for Claude, Codex, GLM, or Gemini in Antigravity so different agents can use separate plans side by side. Each extra account gets its own folder and stays signed in beside the first.

## Steps

1. Open `screen:/crew/accounts` (open **Crew and accounts**, then **AI accounts**).
2. Press `button:Add an account` at the top right.
3. Choose the program (**Claude**, **Codex**, **GLM**, or **Gemini, in Antigravity**).
4. Keep the suggested name under **What do you want to call it?** or type your own unique label.
5. Press `button:Add and sign in…` (or `button:Add it` for **GLM**, which uses a key you place in its own settings).
6. When Terminal opens the maker’s own sign-in flow, follow the prompts (it may open your browser). The account line updates automatically once you are signed in.
7. If you already have an account listed as not signed in or on a paid key, press `button:Sign in…` on its line instead.

## Good to know

- While a sign-in is open in Terminal, you can press `button:Open it again` to relaunch it or `button:Never mind` to stop waiting (this does not close Terminal).
- For **GLM**, press `button:Its maker’s guide` on its line to see where to put your plan’s key. Nonlinear never reads or checks that key.
- Google keeps one Antigravity sign-in per Mac, so you cannot add a second Antigravity account.
- Closing the form with `button:Cancel` saves your inputs as a draft (`button:Go on writing`). Adding an account cannot be undone with `key:undo`—to change or remove an account you added, open its three-dots menu and choose `button:Rename…` (which can be undone with `key:undo`) or `button:Take out of Nonlinear…`.
