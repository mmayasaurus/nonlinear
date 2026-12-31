---
title: API keys and spending limits
chapter: Working with agents
related: [ai-accounts, chats]
words: [api key, spending limit, models, cost, keychain, custom service]
files: [web/src/screens/keys/, crates/core/src/company_keys.rs]
gallery: [keys]
checked: 2026-12-31 f922f5c5a7
tried: not yet
---
An API key lets you chat with a provider that may charge you for each request.

## Steps

1. In `screen:/crew/accounts`, find **API keys** and choose `button:Add a key…`. Pick a company or compatible service and enter a name.
2. For **Daily limit** and **Monthly limit**, choose **Set a limit** and enter a dollar amount, or choose **No limit**. Check **Monthly reset**.
3. Choose `button:Save and enter key…`. Paste your key in the Mac’s password window. It goes directly to Keychain. For a service that needs no key, choose `button:Add service` instead.
4. Open the key’s menu and choose `button:Models…`. If the list is empty, choose `button:Refresh` when available or enter a model ID. Choose `button:Start chat` beside a model.
5. To cap spending across keys each calendar month, choose `button:Set all-keys limit…` or `button:Change limit…`.

## Good to know

- The first limit you reach stops new messages. If a limit is set and there’s no price, refresh the model list or choose a model with a price. Totals are estimates. Check the provider’s bill.
- After you restore a backup, totals leave out later spending. Check your bill before choosing `button:Re-enter key…` or `button:Use again`.
- `button:Remove…` removes the key from Keychain and keeps your spending history. Revoke the key at the provider to stop it from working there.
