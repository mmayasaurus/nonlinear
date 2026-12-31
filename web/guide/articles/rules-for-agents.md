---
title: "Crew and accounts: Rules"
chapter: Working with agents
screens: [/crew/rules]
does: []
related: [agents-and-non, crew, project]
words: [custom instructions, instructions, system prompt, guidelines, what agents follow, one agent, one model, claude.md, agents.md]
files: [web/src/screens/house-rules/, crates/core/src/house_rules.rs]
gallery: []
checked: 2026-12-31 f922f5c5a7
tried: not yet
---
Rules tell agents how you want them to work, whether across all projects or on one team.

## Good to know

- Open **Crew and accounts** → **Rules**. Under **What should be different?**, write the instruction. Choose `button:Custom instructions…` for more space.
- Keep passwords and keys out of rules. Your words go to the AI provider behind each agent the rule applies to and stay in your backups.
- Choose **Every agent** or select agents, agent types, models, projects or teams. Choose `button:Add rule`. If you select several, one rule applies to all your choices.
- Agents receive rules at startup and in issue briefs. Agents already working get changes with their next command. An agent can also read its rules with `non:rules`.
- If an agent seems to be missing a rule, select it under **For some agents** and open **What … gets**. Then pick what it’s working on, such as **Current issues** or a project, and check the model used for the preview. More specific rules take priority when rules conflict.
- Use the switch beside a rule to turn it off. Open its menu for `button:Earlier versions…` or `button:Move to Trash`. To have Nonlinear act on an event, use [automations](guide:automations).
