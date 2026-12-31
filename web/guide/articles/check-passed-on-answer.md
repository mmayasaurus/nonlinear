---
title: Check an answer relayed by an agent
chapter: Working with agents
words: [reported, chat, confirm, reject, reopen, passed on]
files: [web/src/screens/waiting/waiting.tsx, web/src/screens/waiting/sort.ts, crates/core/src/asks.rs]
gallery: [WaitingSaid]
checked: 2026-12-30 2d388c0f10
tried: not yet
---
When you answer an agent in a chat outside Nonlinear, the agent can pass that answer on to close its open question. Nonlinear keeps passed-on answers separate from your own so you can confirm or reject them in `screen:/waiting`.

## Steps

1. Open `screen:/waiting` and look under **Answers relayed by agents** in the left list.
2. Select the item to read the question and what the agent says you answered.
3. If the wording is right, press `button:Yes, I said that` to save it as your own answer. You can also leave it alone, and the agent goes on with it.
4. If the wording is wrong, press `button:That’s not what I said` to reopen the question, move its saved decision to Trash, and tell the agent.
5. If the agent did not include your words, type or pick your answer and press `button:Answer`, or press `button:I didn’t answer this` to reopen the question.

## Good to know

- Passed-on answers stay under **Answers relayed by agents** for a week if you leave them untouched.
- Rejecting a passed-on answer cannot be undone with `key:undo`; answer the reopened question instead.
- Nonlinear itself cannot pass a question from one agent to another from this screen.
