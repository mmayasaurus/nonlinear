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
Rules tell your agents how you want them to work, in your own words. A rule can be for every agent, or only for some: one agent, one type of agent, one model, one project or one team. Only you can add or change rules.

## Good to know

- Write a rule under **What should be different?**, choose who it is for, and press `button:Add rule`. For a longer text, press `button:Custom instructions…` to open a larger box with the same words.
- A rule can be for several at once. It shows under each of them, so you write it only once.
- Agents get their rules when they start and again in the brief of each issue. If you change a rule while an agent works, the agent hears about it with its next `non` command, once.
- Agents mostly follow what they are told, but a rule is no guarantee.
- A rule for a team counts for every agent in that team, and for any other agent that works on one of its issues.
- If two rules contradict each other, the more specific one counts: a rule for one agent goes before a rule for its project, and that one before a rule for every agent.
- Choose an agent under **For some agents** and press **What … really gets** to read its rules word for word. Rules for a model apply once the agent’s program has said which model it uses. Before that, the page goes by the model of its last conversation and says so.
- Turn a rule off with its switch, or open its menu for `button:Earlier versions…` and `button:Move to Trash`. You can undo each change with `key:undo`, and restore a rule from `screen:/trash`.
- Don’t put a password or key into a rule. Its words go to the AI company of every agent it is for, and stay in your backups. Nonlinear asks you if something looks like one.
- An agent can read its own rules with `non:rules`.
- A project’s “How to work here” is separate. It is in the brief of that project’s issues.
