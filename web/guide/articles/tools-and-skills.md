---
title: "Crew and accounts: Tools and skills"
chapter: Working with agents
screens: [/crew/tools]
related: [ai-accounts, hooks, agents-and-non]
words: [mcp, mcp server, plug-in, plugin, connector, extension, skill, integration]
files: [web/src/screens/tools/tools.tsx, web/src/screens/tools/live.tsx, crates/server/src/inventory, crates/core/src/tools_same.rs]
gallery: []
checked: 2026-12-31 9f2a0353fd
tried: not yet
---
See which tools and skills each of your AI accounts already has. Tools are also called MCP servers: programs that let an AI work with something else, such as a database. A skill is a folder with instructions for one kind of work.

## Good to know

- Nonlinear reads these lists from the settings of each AI program on this Mac. It changes nothing there and starts nothing.
- `button:Check now` reads the settings again. It doesn’t check whether you’re signed in to a tool.
- A tool that several accounts have takes one line, even under different names. `button:Show accounts` shows who has it, which agents use that account and where the setting is.
- If two entries might be the same tool, Nonlinear asks. Choose `button:Yes, same` or `button:No, two tools`. You can change your answer later under `button:More options`.
- Under `button:Show accounts`, `button:Use it everywhere` tells you how to add a tool to the accounts that don’t have it. You do this in each program yourself.
- Skills are grouped by the name of their folder. Two accounts can have a different guide under the same name.
- Private settings such as keys stay hidden. Nonlinear only says that there are some.
- If Nonlinear couldn’t read the whole list of an account, that account stands at the top, and a line may say “Not known” for it. Connectors that you set up online and settings of a single project may also be missing here.
