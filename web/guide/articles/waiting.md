---
title: Waiting on you
chapter: Working with agents
screens: [/waiting]
does: [answer-what-needs-you, check-passed-on-answer, limit-new-work]
related: [proof, start-here, when-it-doesnt-answer]
words: [questions, checks, approvals, notices, pause]
files: [web/src/screens/files/player.tsx, web/src/screens/waiting/, web/src/parts/question.tsx, web/src/parts/verdict.tsx, crates/core/src/asks.rs]
gallery: [WaitingAsk, WaitingCheck, WaitingSaid, WaitingNotice, WaitingEmpty]
checked: 2026-12-30 ed86b6ddee
tried: not yet
---
This screen gathers everything across all your teams that needs a word from you: open questions from agents, finished work that only you can accept, and notices from Nonlinear itself. The number beside it in the sidebar counts how many items wait right now.

## Good to know

- Items stand in five groups: **From Nonlinear**, **To answer**, **To check**, **Answers relayed by agents**, and **Closed**.
- In **To check**, press Play on a film or sound to check the version that was shown as proof. Press its name to see the other versions.
- **Answers relayed by agents** shows answers an agent brought over from a chat outside Nonlinear. They do not count toward the number in the sidebar—see [Check an answer relayed by an agent](guide:check-passed-on-answer).
- When an agent starts in a new folder, Nonlinear asks under **To answer** whether you recognize the agent. You can change your answer anytime under `setting:folders` in **Settings > Permissions > Folders that name an agent**.
- Answered questions and closed notices stay under **Closed** for a day before clearing away.
- Anything you begin typing saves as a draft on that issue. If a question or check ends while you have unsent words, those words appear at the top of the page so nothing is lost.
