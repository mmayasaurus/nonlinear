---
title: Give an issue to an agent, or end its claim
chapter: Working with agents
words: [assign, hand off, release, unclaim, claim, agent, reassign]
files: [web/src/screens/issue/holder.tsx, web/src/screens/issue/end-claim.tsx, web/src/screens/inbox/inbox.tsx, web/src/screens/inbox/live.tsx, crates/core/src/claims.rs]
gallery: [issue?show=page, issue?show=free]
checked: 2026-12-30 c4bf7a38b9
tried: not yet
---
Agents usually pick up open issues on their own, taking a `word:claim` so no two agents do the same work. From the card at the top right of `screen:/issue/:issue`, you can give an open issue to an agent that is on shift (currently set to take work), or end a current claim early.

## Steps

1. Open `screen:/issue/:issue` and look at the top card in the right-hand column.
2. To give the issue to an agent, press `button:Give it to…` and pick one that is on shift. Beside each name stands what that agent is doing now. Whoever is not on shift cannot be picked.
3. If another agent already holds the issue, press `button:Give it to` to transfer it, or `button:Leave it` to cancel.
4. To release the issue without giving it to anyone else, press `button:End claim`, then press `button:End the claim`.

## Good to know

- Ending a claim on an issue in **In progress** moves the issue back to **To do**; ending a check claim or a claim in another status leaves the status as it is.
- Whatever the agent already found out stays on the issue, and the agent is told at its next step.
- You cannot give an issue that is finished (**Done**, **Canceled**, **Duplicate**) or waiting in **Needs a check**—another agent that did not do the work picks up checks on its own, or you accept it yourself.
- Ending or transferring a claim cannot be undone with `key:undo`; give the issue to an agent again if needed.
- You can also give an open issue to an agent from `screen:/inbox` with `button:Give it to somebody` (or `button:Give it to somebody else`), using the same agent list and confirmation.
- You can also end a claim from anywhere on the issue via the [command menu](guide:command-menu).
