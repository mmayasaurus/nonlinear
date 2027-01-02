---
title: Pause an agent and undo its changes
chapter: Working with agents
related: [crew, limit-new-work, undo]
words: [pause new work, stop, resume, take back, undo changes since, history]
files: [web/src/screens/crew/agent-menu.tsx, web/src/screens/crew/live-crew.tsx, web/src/screens/crew/live-pause.tsx, web/src/screens/crew/pause.tsx, web/src/screens/crew/take-back.tsx]
gallery: [crew]
checked: 2026-12-31 f922f5c5a7
tried: not yet
---
You can pause new claims while you review an agent’s changes in Nonlinear and decide which to undo.

## Steps

1. Open `screen:/crew/crew`. In the agent’s menu, choose `button:Pause new work…`. Check **One agent** and the name, choose how long to pause and confirm. The agent can keep working on claimed issues and still receives messages.
2. To review earlier work, open the same menu and choose `button:Undo changes since…`. Beside **Changes by … since**, choose a starting time or select **Another time…**.
3. Compare **Will undo** with **Will keep**. Under **Edited again**, choose what to keep. Some changes must be undone together.
4. Check the count on the **Undo** button before you press it. If the list changes, review it again before you confirm.
5. To let the agent claim issues again, find its entry under **Paused** and choose `button:Resume`.

## Good to know

- You can add or remove pauses while everything is stopped. Work stays stopped until you choose `button:Resume work`. Any remaining pauses still apply.
- If you undid too many changes, choose `button:Undo` once to restore the entire group. Check `screen:/history` if you’re unsure what changed.
