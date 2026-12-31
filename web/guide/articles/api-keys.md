---
title: API keys
chapter: Working with agents
related: [ai-accounts, chats]
words: [api key, spending limit, models, cost, keychain, custom service]
files: [web/src/screens/keys/keys-section.tsx, web/src/screens/keys/key-form.tsx, web/src/screens/keys/key-dialogs.tsx, web/src/screens/keys/key-models.tsx, web/src/screens/keys/live-keys.tsx]
gallery: [keys]
checked: 2026-12-30 c89564273
tried: not yet
---
Use an API key to chat with models from a supported AI company or a compatible service of your own. Your key stays in your Mac’s Keychain, and Nonlinear shows only the last four characters. The provider may charge you for each request.

## Steps

1. Open `screen:/crew/accounts` and press `button:Add a key` under **API keys**.
2. Pick a company from the list, or choose **Another service** to enter a base URL, API format, authentication choice, and optional token prices.
3. Enter a name and choose a dollar cap or `button:No limit` for both the daily limit and the monthly limit.
4. Press `button:Save and enter key…`, then paste your key in the Mac’s password window. If you chose **No key needed** for a custom service, press `button:Add service` instead.
5. Open the key’s three-dots menu and choose `button:Models…` to search models, star favorites, or type any model ID to start a chat in `screen:/chats`.

## Good to know

- Nonlinear never picks an API key for you automatically. In `screen:/chats`, open `button:New chat` or `button:Every model…` and choose a model under **API keys**.
- In chats that use an API key, look below the message box for a reminder that the chat costs real money and a running total.
- If a company doesn’t report a model’s price, Nonlinear shows “Price not reported”. It never assumes the model is free. Press `button:Refresh` in the model list to fetch updated prices and models.
- You can set a shared calendar-month spending limit across all keys on `screen:/crew/accounts`. Spending totals are estimates, not your official bill.
- If a provider rejects the reply limit and doesn’t report thinking tokens, it can still charge for them and put you over your spending limit.
- Restoring from a backup pauses API keys until you confirm or re-enter them, because spending since the backup is not in Nonlinear’s count.
- Open a key’s three-dots menu to `button:Edit…`, `button:Replace the key…`, or `button:Remove…`. Removing a key deletes it from Keychain and keeps its spending history. The key still works at the company until you revoke it there.
