---
title: Rules
chapter: Working with agents
screens: [/settings/rules]
does: []
related: [agents-and-non, crew, project]
words: [custom instructions, instructions, system prompt, guidelines, what agents follow, one agent, one model, claude.md, agents.md]
files: [web/src/screens/house-rules/, crates/core/src/house_rules.rs, crates/core/src/brief_facts.rs, crates/server/src/door.rs]
gallery: []
tip: { rule: rules, says: "Nonlinear can give this to every agent for you.", setting: new-rule }
checked: 2026-12-31 c2a2120e79
tried: not yet
---
Rules tell agents how you want them to work. Agents usually follow them, but there’s no guarantee.

## Good to know

- Open **Settings > Rules**. Under **What should be different?**, write the instruction. Choose `button:Custom instructions…` for more space. Your text carries over.
- Keep passwords and keys out of rules. Each rule goes to the AI provider behind every agent it applies to and stays in your backups. Nonlinear asks before saving text that looks like a password or key.
- Choose **Every agent** or select agents, agent types, models, projects or teams. Choose `button:Add rule`. One rule can appear under several choices.
- Team rules apply to team members and anyone working on the team’s issues. A rule for one agent takes priority over a project rule, which takes priority over a rule for everyone.
- Agents get rules at startup and in issue briefs. A project’s **How to work here** also goes in the brief. If the rules don’t fit at startup, the agent gets directions to read them all with `non:rules`.
- When you edit a rule, a working agent it applies to gets one notice with its next `non` command. The notice includes the changed rule if it fits. If a rule stops applying, the notice identifies it by number. The agent can read all its current rules with `non:rules`.
- Under **For some agents**, select an agent and open **What … gets**. Pick **Current issues** or a project. Model rules apply once the program reports the model. The preview says when it uses the last conversation’s model.
- Use the switch to turn a rule off. The three-dot menu has `button:Earlier versions…` and `button:Move to Trash`. Use `key:undo` to undo a change or restore a rule from `screen:/trash`. For actions triggered by events, see [automations](guide:automations).
