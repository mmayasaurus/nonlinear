---
title: How agents work with non
chapter: Working with agents
words: [non, cli, terminal, mcp, commands, shift, brief, sign-on, agents]
files: [crates/non/src/help.txt, web/src/screens/crew/agent-sign-on.tsx, crates/app/src/link.rs, crates/app/src/menu.rs, web/src/screens/crew/hooks-page.tsx]
gallery: [crew]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
`non` is the small local command bundled inside Nonlinear that your AI agents use to read the board, take issues, record proof, and ask you questions. You rarely type `non` yourself—your agents run it in Terminal or call the same actions as MCP tools (a standard way AI apps call local tools, via `non:mcp`).

## Connecting your agents

- At first start, Nonlinear offers to place a link to `non` at `~/.local/bin/non` so agents can find it. You can trigger this anytime from the Mac menu bar under **Nonlinear → Let your agents find Nonlinear…**.
- When you [add an agent](guide:add-an-agent) on `screen:/crew/crew`, **Show how to sign on** gives you a short message to paste into a new session—or, for a second AI account with its own folder, a `non:run` command to start that program in Terminal without paid keys (pay-per-request keys).
- Adding [hooks](guide:let-programs-report) on `screen:/crew/hooks` lets Claude and Codex report automatically whenever an agent starts, finishes a step, stops, or leaves.

## What happens during an agent’s shift

1. The agent signs on with `non:sign-on` in your project folder (or picks up its name from a trusted `.fleet-agent` file—see `screen:/crew/folders`).
2. It checks `non:next` for answers, checks, and open issues, then takes a `word:claim` with `non:claim` so no other agent takes the same job.
3. It reads `non:brief` (a short summary bundling the issue, its **Done means** checklist, and relevant rules and decisions from `screen:/project/:project/brain`).
4. While working, it posts updates, records proof, asks you questions (which appear in `screen:/waiting`), and finishes with `non:done`—or leaves a handoff note (what was tried, what works, and what comes next) with `non:handoff` and releases the issue.

## Safety built in

- `non` never touches git; your agents handle branches (separate lines of code changes) and commits according to your project rules.
- `non:run` strips paid keys from the environment before launching an AI program so sessions stay on your plan.
- If Nonlinear is stopped or busy, `non` exits quickly without blocking the agent, and exit code 2 tells an agent to stand down and pick something else (or stop if retired).
