---
title: Waiting on you
chapter: Working with agents
screens: [/waiting]
does: [answer-what-needs-you, check-passed-on-answer, limit-new-work]
related: [proof, start-here, when-it-doesnt-answer]
words: [questions, checks, approvals, notices, pause]
files: [web/src/screens/waiting/, web/src/parts/question.tsx, web/src/parts/verdict.tsx, crates/core/src/asks.rs]
gallery: [WaitingAsk, WaitingCheck, WaitingSaid, WaitingNotice, WaitingEmpty]
checked: 2026-12-30 2d388c0f10
tried: not yet
---
This screen gathers everything across all your teams that needs a word from you: open questions from agents, finished work that only you can accept, and notices from Nonlinear itself. The number beside it in the sidebar counts how many items wait right now.

## Good to know

- Items stand in five groups: **From Nonlinear**, **To answer**, **To check**, **Passed on for you**, and **Over**.
- **Passed on for you** shows answers an agent brought over from a chat outside Nonlinear. They do not count toward the number in the sidebar—see [Check an answer an agent passed on](guide:check-passed-on-answer).
- Answered questions and closed notices stay under **Over** for a day before clearing away.
- Anything you begin typing saves as a draft on that issue. If a question or check ends while you have unsent words, those words appear at the top of the page so nothing is lost.
