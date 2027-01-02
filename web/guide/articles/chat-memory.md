---
title: Choose what a chat remembers
chapter: Working with agents
related: [work-in-a-project, permissions, rules-for-agents]
words: [memory, rule files, read only, ask before saving memories, default, project]
files: [web/src/screens/chats/context.tsx, web/src/screens/chats/tune.tsx, web/src/screens/crew/live-crew.tsx, web/src/screens/crew/profile.tsx, web/src/screens/project/settings.tsx, crates/server/src/runner.rs]
gallery: []
checked: 2027-01-02 8f53095ee9
tried: not yet
---
An AI program can keep notes to use in later conversations. That’s its memory. Rule files are instructions the program reads from files on your Mac.

## Steps

1. In `screen:/chats`, click the model name. Under **Use this agent’s settings**, choose an agent if you want the chat to follow them. **Default** tells you where a choice comes from.
2. Check **Memory**. In chats without a project, memory and rule files start off. Choose **Off** to work without saved memories. Where available, **Read only** lets the program use old notes without saving new ones. **Use the AI program’s settings** follows what you chose in the program itself.
3. In a working chat with Claude Code, set **Ask before saving memories**. Choose **Always** if you want to decide even with **Go ahead** on. **Never** allows saves without asking. **Follow chat permissions** uses the [permission you chose](guide:permissions).
4. Set **Rule files** separately. To allow more access in a [project chat](guide:work-in-a-project), choose `button:Project access…`, then `button:Memory and rule files…` on your Mac. Read any project rules it shows before choosing `button:Use them` or `button:Leave them out`.
5. Send your next message. The new choices apply from then on. Anything already in the conversation stays there.

## Good to know

- For defaults, open **Memory and rule files** in `screen:/settings/chats`. You can also set them in an agent’s profile or the project’s settings. **Project chats** and **Chats without a project** have separate defaults.
- Claude Code keeps memory by repository. In working chats, choosing **Read only** turns its memory off.
- Codex shares memory across projects on the same account on this Mac. Turn it on in Codex first if you want to use it. Codex can’t ask before saving each memory.
