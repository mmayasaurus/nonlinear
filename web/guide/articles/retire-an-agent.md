---
title: Retire an agent, and what happens to its issues
chapter: Working with agents
words: [remove agent, deactivate, bring back, former, release claims, retired]
files: [web/src/screens/crew/live-crew.tsx, web/src/screens/crew/agent-retire.tsx, web/src/screens/crew/words.ts, web/src/screens/crew/bringing-back.ts]
gallery: [crew]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
Retiring an agent stops it from `word:sign-on|signing on` and releases any issues it holds, while keeping its name on everything it already did. You can bring a retired agent back at any time.

## Steps

1. Open `screen:/crew/crew` (or press `key:crew`).
2. On the agent’s row, open the three-dots menu and choose `button:Retire…`.
3. Read the confirmation dialog to see every issue the agent holds, is checking, or owns right now.
4. Press `button:Retire` (the button shows the agent’s name) to confirm, or `button:Cancel` to leave it active.

## Good to know

- **Issues in progress** go back to **To do** with a note on how far the agent got.
- **Claimed issues in other statuses** stay in their current status with no `word:claim` on them.
- **Issues the agent is checking** lose its check claim so another agent (or you) can check them.
- **Open issues the agent owns** lose their owner. Finished issues keep the agent’s name unless reopened.
- If the agent takes another issue while the dialog is open, Nonlinear refuses the request so you see the updated list before confirming.
- Retired agents move to the **Retired** section at the bottom of `screen:/crew/crew`—not to `screen:/trash`. Press `button:Bring back` (or `key:undo`) to return an agent to the crew; its previous issues do not come back with it.
