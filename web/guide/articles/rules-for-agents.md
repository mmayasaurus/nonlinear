---
title: "Crew and accounts: Rules"
chapter: Working with agents
screens: [/crew/rules]
does: []
related: [agents-and-non, crew, project]
words: [custom instructions, instructions, system prompt, guidelines, what agents follow, one agent, one model, claude.md, agents.md]
files: [web/src/screens/house-rules/, crates/core/src/house_rules.rs]
gallery: []
checked: 2026-12-31 c740069488
tried: not yet
---
Write rules in your own words to tell agents how to work. You can set rules for everyone or choose specific agents, types of agents, models, projects or teams. Only you can add or change rules.

## Good to know

- Under **What should be different?**, write a rule, choose who it applies to and press `button:Add rule`. For more space, press `button:Custom instructions…`. Your text carries over.
- You can choose several at once. The same rule appears under each choice.
- Agents get rules when they start and in each issue brief. If some rules don’t fit at startup, Nonlinear tells the agent to run `non:rules` to read them all. If you edit a rule while an agent works, it gets one notice with its next `non` command.
- Agents usually follow rules, but there’s no guarantee.
- Team rules apply to every agent on the team and any other agent working on the team’s issues.
- If rules conflict, the more specific rule takes priority. An agent’s own rule takes priority over a project rule, which takes priority over a rule for everyone.
- Under **For some agents**, choose an agent and press **What … gets** to read its rules word for word. Model rules apply once the agent’s program reports which model it uses. Until then, the preview tells you when it’s using the model from the last conversation.
- Turn a rule off with its switch, or open its menu for `button:Earlier versions…` and `button:Move to Trash`. You can undo each change with `key:undo`, and restore a rule from `screen:/trash`.
- Keep passwords and keys out of rules. Each rule goes to the AI company behind every agent it applies to and stays in your backups. Nonlinear asks before saving anything that looks like a password or key.
- An agent can read its own rules with `non:rules`.
- Each issue brief also includes the project’s “How to work here”, separate from the rules.
