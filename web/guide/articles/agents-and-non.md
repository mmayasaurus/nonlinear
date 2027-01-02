---
title: How agents work with non
chapter: Working with agents
related: [next-issue]
words: [non, cli, terminal, mcp, commands, shift, brief, sign-on, agents]
files: [crates/non/src/help.txt, web/src/screens/crew/agent-sign-on.tsx, crates/app/src/link.rs, crates/app/src/menu.rs, web/src/screens/crew/hooks-page.tsx]
gallery: [crew]
checked: 2026-12-31 7892ddf67
tried: not yet
---
`word:non` is the command bundled inside Nonlinear that your AI agents use to read the board, take issues, record proof, and ask you questions. You rarely type `non` yourself—your agents run it in Terminal or use some of its commands as MCP tools (a standard way AI apps call local tools, via `non:mcp`).

## Connecting your agents

- When you add your first agent, leave **Link non** checked if offered. It puts a link to the app’s `non` command at `~/.local/bin/non`. To add the link later, choose **Nonlinear → Link non…** in the Mac menu bar.
- When you [add an agent](guide:add-an-agent) in `screen:/crew`, open **Sign-on instructions**. If you see a `non:run` command, run it in Terminal in your project folder. It removes known paid keys from the program’s environment. Then paste the message into the new `word:session`. If there’s no command, start a new session yourself and paste the message. If the message gives a path to `non` or an `--agent` option, the agent should keep it on every command.
- Enabling [activity updates](guide:let-programs-report) in `screen:/settings/accounts` lets supported programs report automatically whenever an agent starts, finishes a step, stops, or leaves.

## What happens during an agent’s shift

1. The agent `word:sign-on|signs on` with `non:sign-on` (or automatically through `non:run` or a program’s hooks), using its name or a trusted `.fleet-agent` file (see [folders that name an agent](guide:name-folders)).
2. It checks `non:next` for answers, checks, and open issues, then takes a `word:claim` with `non:claim` so no other agent takes the same job.
3. It reads `non:brief` (a short summary bundling the issue, its **Done means** checklist, and relevant rules and decisions from `screen:/project/:project/brain`).
4. While working, it posts updates, records proof, asks you questions (which appear in `screen:/waiting`), and finishes with `non:done`—or leaves a `word:handoff` note with `non:handoff` and releases the issue with `non:unclaim`.

## Safety built in

- `non` never touches git (the tool that tracks code history). Your agents handle `word:branch|branches` and commits (saved snapshots of code changes) according to your project rules.
- `non:run` removes paid keys from the environment before starting an AI program. Check the program’s own settings for saved keys that could still cost money.
- Hooks finish right away without holding an agent up. When Nonlinear is stopped or busy, `non` stops trying so the agent can carry on; when told to stand down, the agent picks something else or stops if retired.
