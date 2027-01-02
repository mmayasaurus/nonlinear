---
title: API keys and spending limits
chapter: Working with agents
related: [ai-accounts, chats]
words: [api key, spending limit, models, cost, keychain, custom service]
files: [web/src/screens/keys/, crates/core/src/company_keys.rs, web/src/screens/chats/pick.tsx, crates/server/src/talk/keyed.rs]
gallery: [keys]
checked: 2026-12-31 c2a2120e79
tried: not yet
---
An API key lets you chat with a provider that may charge you for each request.

## Steps

1. In `screen:/settings/accounts`, under **API keys and spending**, choose `button:Add a key…`. Pick a company and enter a name.
2. For **Another service**, enter the **Service address (base URL)**. Choose the **API message format** and specify whether the service needs a key. You can enter prices per million tokens.
3. For **Daily limit** and **Monthly limit**, choose **Set a limit** and enter a dollar amount, or choose **No limit**. Check **Monthly reset**.
4. Choose `button:Save and enter key…`. Paste your key in the Mac’s password window. It goes directly to Keychain. If you chose **No key needed**, choose `button:Add service` instead.
5. In the key’s three-dot menu, choose `button:Models…`. Search or enter a model ID. The star keeps a listed model at the top. Choose `button:Start chat` to begin.
6. To cap spending across keys each calendar month, choose `button:Set a limit for all keys…` or `button:Change limit…`.

## Good to know

- Nonlinear never chooses an API key for you. In `screen:/chats`, choose `button:New chat` or `button:Every model…`, then a model under **API keys**. Look below the message box for the running cost.
- The first limit you reach stops new messages. If a provider rejects the reply limit and doesn’t report thinking tokens, it can still charge for them. **You can spend more than your limit.** Totals are estimates. Check the provider’s bill.
- **Price not reported** doesn’t mean free. With a limit, you need a price. Choose `button:Refresh` in the model list or pick a priced model. For **Another service**, enter the prices under `button:Edit…`.
- Restoring a backup pauses keys. Check spending since the backup before choosing `button:Re-enter key…` or `button:Use again`. Those charges are missing from the totals.
- The three-dot menu also has `button:Edit…`, `button:Replace the key…` and `button:Remove…`. Removing a key clears it from Keychain and keeps spending history. It still works at the provider until you revoke it there.
