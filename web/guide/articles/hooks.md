---
title: "Crew and accounts: Hooks"
chapter: Working with agents
screens: [/crew/hooks]
does: [let-programs-report]
related: [agents-and-non, crew, ai-accounts]
words: [signs, settings.json, hooks.json, heartbeat, claude, codex, busy]
files: [web/src/screens/crew/live-hooks.tsx, web/src/screens/crew/hooks-page.tsx, web/src/screens/crew/hooks-change.tsx]
gallery: [crew]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
Hooks are small automatic commands inside an AI program’s settings that tell Nonlinear when an agent starts, finishes a step, stops, or leaves. With hooks turned on, Nonlinear knows an agent is still busy so nobody else is given its issue.

## Good to know

- This page lists Claude and Codex installations found on your Mac, plus each extra Claude, Codex, or GLM account with its own folder. Codex in Terminal and the Codex app share one **Codex** line unless `CODEX_HOME` points Codex in Terminal to a different folder.
- Antigravity has no hooks here; Nonlinear tracks it through its commands and saved files instead.
- Nonlinear always shows the exact file path and every line it will add or remove before changing any settings file, and keeps a copy of the original file beside it.
- Each line shows when Nonlinear last received a sign from that program. A sign older than a day prompts you to start a new `word:session` to verify the hooks still fire.
- If old hooks from another copy of Nonlinear appear, adding the current ones replaces them (or take all hooks away first if both are present).
