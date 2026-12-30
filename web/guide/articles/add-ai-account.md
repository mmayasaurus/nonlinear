---
title: Add and sign in to an AI account
chapter: Working with agents
words: [add account, sign in, claude, codex, glm, antigravity, paid key]
files: [web/src/screens/crew/live-accounts.tsx, web/src/screens/crew/accounts-page.tsx, web/src/screens/crew/account-add.tsx, web/src/screens/crew/account-rename.tsx, web/src/screens/crew/account-remove.tsx, web/src/screens/crew/sign-ins.ts]
gallery: [crew]
checked: 2026-12-30 9e850f702e
tried: not yet
---
You can add extra Claude, Codex, or GLM accounts so different agents can use separate plans side by side. Each account you add gets its own folder and stays signed in beside your usual one.

## Steps

1. Open `screen:/crew/accounts` (open **Crew and accounts**, then **AI accounts**).
2. Press `button:Add an account` at the top right.
3. Choose the program (**Claude**, **Codex**, or **GLM**—Google keeps one Antigravity sign-in per Mac, so a second Antigravity account cannot be added).
4. Keep the suggested name under **What do you want to call it?** or type your own unique name.
5. Press `button:Add and sign in…` (or `button:Add it` for **GLM**, which uses a key you place in its own settings).
6. When Terminal opens the maker’s own sign-in flow, follow the prompts (it may open your browser). The account line updates automatically once you are signed in.
7. If you already have an account listed as not signed in or on a paid key, press `button:Sign in…` on its line instead.

## Good to know

- While a sign-in is open in Terminal, you can press `button:Open it again` to relaunch it or `button:Never mind` to stop waiting (this does not close Terminal).
- If you took a program’s own sign-in out of the list, adding an account for that program brings it back first. The form says so, and you press `button:Add it`. If its line then says that it isn’t signed in, press `button:Sign in…` there.
- For **GLM**, press `button:Its maker’s guide` on its line to see where to put your plan’s key. Nonlinear never reads or checks that key.
- If you pick another program or edit the suggested name and close the form with `button:Cancel`, Nonlinear keeps your changes as a draft (`button:Go on writing`).
- Adding an account cannot be undone with `key:undo`. To change or remove one, open its three-dots menu and choose `button:Rename…` (which can be undone) or `button:Take out of Nonlinear…`.
