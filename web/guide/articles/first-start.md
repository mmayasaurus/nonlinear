---
title: Welcome to Nonlinear
chapter: Getting started
screens: [/welcome]
does: [set-name-and-notices, add-a-team, add-ai-account, add-an-agent]
related: [start-here, preferences, backups]
words: [first start, setup, onboarding, welcome, initial, get started]
files: [web/src/screens/welcome/live.tsx, web/src/screens/welcome/welcome.tsx, web/src/screens/welcome/step.tsx, web/src/screens/welcome/how-far.ts, web/src/screens/crew/accounts-page.tsx, web/src/screens/crew/account-add.tsx, web/src/screens/crew/sign-ins.ts]
gallery: [prefs?show=StartYou, prefs?show=StartTeam, prefs?show=StartBackup, prefs?show=StartBackupFolder, prefs?show=StartAccounts, prefs?show=StartAccountsSigningIn, prefs?show=StartAgent]
checked: 2026-12-31 7892ddf67
tried: not yet
---
The first time you open Nonlinear without a team, five steps help you set up your workspace and your first agent.

## Good to know

- **Step 1 (Your name):** enter the name your agents call you and press `button:Continue`. This is the only step you must complete before moving on.
- **Step 2 (Your first team):** check the **Issue ID prefix** below the team name (1 to 7 letters or digits starting with a letter). Once you create the team, its prefix is permanent. If you’re unsure, press `button:Do this later`.
- **Step 3 (Second backup folder)** picks **iCloud Drive** if Nonlinear already knows it’s on when you reach the choices and you haven’t picked a folder. Press `button:Use iCloud Drive` to confirm. Otherwise **Another folder** is picked. Press `button:Choose a folder…` to pick one. You’ll see a warning if it’s on the same disk as your data and Nonlinear doesn’t recognize it as a synced folder. Press `button:Use this folder` to confirm, or `button:Do this later` to skip this step. Nonlinear creates its own subfolder there. Whoever can open it can read the copies.
- **Step 4 (Your AI accounts)** lets you choose a program for your agents or add an API key for chats. If you see `button:Sign in…`, press it, follow the instructions in Terminal, then press `button:Check again`. If Nonlinear can’t confirm your plan, check which account the program is using before you start. A paid key costs money with each request. For a second account, press `button:Add another account…`. Press `button:Continue` if offered, or `button:Do this later` at any time.
- **Step 5 (Your first agent)** lets you pick a face, enter a name, and choose which account the agent runs on. Check the account name if you have two with the same company. Leave **Link non** checked if offered, then press **Add** followed by the agent’s name, or `button:Add this agent` if the name is long. To skip this step, press `button:Do this later`. If you added an agent, press `button:Open Crew` in the message to find its **Sign-on instructions**.
- If you close the window partway through, Nonlinear saves your progress and unfinished text as drafts and resumes at the same step next time.
- Once finished, you are never sent back here automatically. Any leftover unused text from setup appears in a message at the edge of the window until you close it so you can copy it.
