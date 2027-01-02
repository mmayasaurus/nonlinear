---
title: Add and sign in to an AI account
chapter: Working with agents
words: [add account, sign in, claude, codex, glm, gemini, antigravity, kimi, grok, muse, deepseek, openrouter, api key, command]
files: [web/src/screens/crew/live-accounts.tsx, web/src/screens/crew/accounts-page.tsx, web/src/screens/crew/account-add.tsx, web/src/screens/crew/account-rename.tsx, web/src/screens/crew/account-remove.tsx, web/src/screens/crew/sign-ins.ts]
gallery: [crew]
checked: 2026-12-30 9e850f702e
tried: not yet
---
Choose a program for your agents or connect a service to chat with its models. You can do either during setup or later in `screen:/settings/accounts`.

## Steps

1. Open `screen:/settings/accounts` and press `button:Add an account`. Choose a company and press `button:Next`. The companies with a program on your Mac are marked **On this Mac**.
2. For an agent, choose the program or sign-in option. Under **Account name**, enter a unique name. Press `button:Add and sign in…` and follow the prompts in Terminal. If you’re using an existing sign-in, press `button:Add account`, then use `button:Sign in…` on its line if needed.
3. For chats, choose **API key** and press `button:Set up API key…`. Check the company and cost settings before entering a key in the Mac password window. You can also add a key from the model picker in Chats.

## Good to know

- Claude Code, Codex, Grok Build and Kimi Code can use separate account folders. For Kimi and Grok, you can also use the sign-in already on this Mac. Gemini uses Antigravity. Antigravity and Muse Code each use one sign-in on this Mac.
- For GLM, choose **Coding Plan key** and either Codex or Claude Code. Press `button:Add account`. Press `button:Provider’s guide` on the account line to see where to enter the key. Nonlinear can’t verify it. Use a separate Standard API key for chats.
- To use DeepSeek Harness, set it up in the account folder shown on the account line. A DeepSeek chat key stays separate.
- Choose **Another program** to enter a Terminal command name without options. Choose **Another service** for a compatible API address.
- Some programs can’t confirm which plan or key they’re using. Check in the program before you start work. **Not tried yet** means the connection hasn’t been tested with a real account.
- If you cancel while naming an account, press `button:Resume draft` to continue. You can rename or remove an account from its menu. You can’t undo adding an account.
- While you’re signing in, press `button:Open it again` to reopen the sign-in window or `button:Never mind` to stop waiting. Terminal stays open.
