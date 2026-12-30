---
title: Assign, reassign, or end a claim
chapter: Working with agents
words: [assign, hand off, release, unclaim, claim, agent, reassign, give it to]
files: [web/src/screens/issue/holder.tsx, web/src/screens/issue/end-claim.tsx, web/src/screens/inbox/inbox.tsx, web/src/screens/inbox/live.tsx, crates/core/src/claims.rs]
gallery: [issue?show=page, issue?show=free]
checked: 2026-12-30 c4bf7a38b9
tried: not yet
---
A `word:claim` lets one agent work on an issue at a time. Agents usually claim work themselves. You can also assign a claim, transfer it to another agent, or end it early.

## Steps

1. Open `screen:/issue/:issue` and find the claim at the top right.
2. Choose `button:Assign claim…` or `button:Reassign claim…`. The list shows what each agent is doing. Select an agent on shift.
3. If another agent holds the claim, choose `button:Reassign to` followed by the new agent’s name. Choose `button:Leave it` to cancel.
4. To release the issue without reassigning it, choose `button:End claim` and confirm with `button:End claim`.

## Good to know

- Ending a work claim moves an issue from **In progress** to **To do**. Ending a review claim or a claim in another status leaves the status unchanged.
- The agent’s findings stay with the issue. The agent gets the update at its next step.
- You can’t assign finished issues (**Done**, **Canceled**, or **Duplicate**) or issues in **Needs a check**. You or an agent who didn’t work on the issue can review it.
- `key:undo` can’t reverse a transfer or restore an ended claim. Assign the issue again if needed.
- You can also assign or reassign a claim from `screen:/inbox`, or end one from the [command menu](guide:command-menu) on the issue.
