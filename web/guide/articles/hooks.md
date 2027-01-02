---
title: Activity from each program
chapter: Working with agents
related: [let-programs-report, agents-and-non, ai-accounts]
words: [hooks, signs, settings.json, hooks.json, heartbeat, claude, codex, kimi, grok, muse, mcp, busy]
files: [web/src/screens/crew/live-hooks.tsx, web/src/screens/crew/hooks-page.tsx, web/src/screens/crew/hooks-change.tsx]
gallery: [crew]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
Hooks are small automatic commands inside an AI program’s settings that tell Nonlinear when an agent starts, finishes a step, stops, or leaves. You find them in **Settings > AI accounts > Activity from each program**. With them turned on, Nonlinear knows an agent is still busy so nobody else is given its issue.

## Good to know

- You can review and install hooks for Claude Code, Codex, Grok Build and Muse Code. A separate account folder gets its own line. Codex in Terminal and the Codex app share one **Codex** line unless `CODEX_HOME` points Codex in Terminal to a different folder.
- For Kimi Code, run `non hooks show --program kimi` in Terminal. Review the lines and add them to the right account’s `config.toml`. Nonlinear won’t edit that file.
- For Gemini in Antigravity, DeepSeek Harness or another program without hooks here, paste `non sign-on --agent NAME` into the session, replacing NAME with your agent’s name. If the program supports MCP, use `non mcp` as the server command.
- Nonlinear always shows the exact file path and every line it will add or remove before changing any settings file, and keeps a copy of the original file beside it.
- Each line shows when Nonlinear last received a sign from that program. A sign older than a day prompts you to start a new `word:session` to verify the hooks still fire.
- If old hooks from another copy of Nonlinear appear, adding the current ones replaces them (or take all hooks away first if both are present).
