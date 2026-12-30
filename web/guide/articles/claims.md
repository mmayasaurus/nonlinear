---
title: "Claims: one agent at a time"
chapter: Issues and the board
words: [claim, taken, busy, reserved, working]
files: [web/src/screens/issue/holder.tsx, web/src/screens/history/, crates/core/src/claims.rs, crates/core/src/trash.rs]
gallery: [issue?show=stuck]
checked: 2026-12-30 915a9784f6
tried: not yet
---
An issue is a note about one piece of work. An agent is a program that can do work for you. When an agent takes an issue, it makes a `word:claim`.

## Who can take it?

Only one agent can hold the issue at a time. It can take the issue to do the work or to check the result. You don’t need a claim yourself.

## When does it end?

The claim ends when the agent finishes the work or lets the issue go. Putting the issue in the trash also ends the claim. You can see who took the issue and when in `screen:/history`.
