---
title: Answer what needs you
chapter: Working with agents
words: [reply, approve, accept, send back, question, check]
files: [web/src/screens/waiting/live.tsx, web/src/screens/waiting/waiting.tsx, web/src/parts/question.tsx, web/src/parts/verdict.tsx, crates/core/src/asks.rs, crates/core/src/proof.rs]
gallery: [WaitingAsk, WaitingCheck, WaitingNotice]
checked: 2026-12-30 53a373a180
tried: not yet
---
Agents pause and ask when they need a decision from you, and finished issues that only you can accept wait for your check. You can answer both in `screen:/waiting` or directly on the issue’s page.

## Steps

1. Open `screen:/waiting` in the sidebar, or press `key:waiting`.
2. Pick an item in the left list under **To answer**, **To check**, or **From Nonlinear**.
3. To answer a question, press one of the offered choices, or type your own words and press `button:Answer` (or `key:send`).
4. To accept finished work, read what the agent wrote, inspect each **Done means** requirement and any attached proof pictures or files, optionally add a note, and press `button:Accept`.
5. To send finished work back, press `button:Send back…`, write what is missing, and press `button:Send back` (or `key:send`).
6. To handle a notice from Nonlinear, press its action button (such as `button:View backups`) or press `button:Close for now`.

## Good to know

- The next item opens automatically after you answer or review work. Find answered questions under **Closed**.
- Your answer goes to the agent at its next step and is saved with the decisions of the project (or team, if the issue has no project).
- Answers and checks cannot be undone with `key:undo`. To replace an answer, press `button:Change answer` under **Closed** within a day, or under **Activity** on the issue at any time. The agent gets the new answer at its next step.
- If you no longer need to answer a question, press `button:Close without answering`. If no agent has claimed the issue, any agent can claim it again. Nonlinear notifies the agent that asked. Agents can also withdraw their own questions.
- **Is this one of your agents?** comes from Nonlinear when an agent starts in a new folder. After `button:Yes, that is them`, the agent works under the name in that folder. After `button:No`, nobody works under that name there, and the agent can still look at everything. You can change your answer anytime under `setting:folders` in **Settings > Permissions > Folders that name an agent**.
- After accepting or sending work back, change the issue’s status if you change your mind.
- Accepting moves the issue to **Done** and marks any remaining requirements as met. Sending it back moves it to **To do** with your feedback.
