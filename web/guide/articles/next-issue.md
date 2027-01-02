---
title: How agents choose their next issue
chapter: Working with agents
related: [agents-and-non, cycles, claims]
words: [non next, queue, priority, answered questions, checks, claim, blocked]
files: [crates/core/src/next.rs, crates/core/src/views.rs, crates/non/src/args.rs, web/src/store/calls.ts, web/src/screens/issue/activity.tsx, web/src/screens/plan/words.ts]
gallery: []
checked: 2027-01-02 8f53095ee9
tried: not yet
---
An agent on shift asks `non:next` for work it can take. The list depends on who asks and what’s happening now. There’s no shared **Next** list to open or rearrange in the window.

## What comes first?

The agent sees issues with answered questions first, starting with questions it asked. Next come issues it can check, then other work. Looking at the list doesn’t reserve an issue. The first five suggestions appear by default. The agent takes a `word:claim` when it chooses one.

Within each group, urgent issues come first. A project waiting for another project comes last among urgent issues and last again among the rest. The [current cycle](guide:cycles), priority, current milestone and age settle ties, in that order. Older issues come first when everything else matches.

## How can I change what comes up?

Open the [issue](guide:issue). Set its priority or add it to the current cycle. To put work on the list, move it out of the backlog into **To do**. Changing how you sort the board leaves the agent’s list alone.

If an issue doesn’t come up, check who’s allowed to work on its team and who’s claimed it. An issue assigned only to you stays with you. Check for a [blocking issue](guide:tie-issues-together) too. A stuck issue, an open question or a paused project can also keep work off the list.

In [Waiting on you](guide:waiting), answer a question to bring the issue back to the agent’s attention. A [limit on new work](guide:limit-new-work) can let agents finish what they started while other issues wait.
