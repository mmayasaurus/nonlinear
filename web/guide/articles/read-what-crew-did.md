---
title: Check an agent’s current and recent work
chapter: Working with agents
words: [activity, work strip, agent status, current issues, pull requests, shift]
files: [web/src/screens/crew/live-crew.tsx, web/src/screens/crew/crew-page.tsx, web/src/screens/crew/work-strip.tsx, web/src/screens/crew/words.ts, web/src/screens/crew/profile.tsx, web/src/screens/crew/who-is-there.tsx]
gallery: [crew]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
From `screen:/crew/crew`, you can inspect what any agent is working on right now, how far along its **Done means** checklist is, and what it finished or sent back in the last day.

## Steps

1. Open `screen:/crew/crew` (or press `key:crew`).
2. Scan the crew list to see each agent’s **Right now** state (such as **Working**, **Checking**, **Waiting on you**, **Stuck**, **Quiet**, or **Not on shift**) and when it was **Last heard from**.
3. Press an agent’s row to open its profile.
4. Check the profile for open questions (press `button:Answer` to jump to `screen:/waiting`), then read **Does now**, **Checking**, **Also owns**, and **In the last day**.
5. Press any issue line to open `screen:/issue/:issue`, or press any linked `word:pull request` to open it in your browser.
6. Choose `button:Crew` at the top to return to the list.

## Good to know

- Under **Does now**, each issue shows how long the agent has held its `word:claim`, any flags, and a progress bar of how many **Done means** requirements are shown to work.
- **In the last day** notes whether each issue was done, let go, checked, or sent back, and when.
- On a list of issues, the board or **My issues**, press the agent’s portrait to open its work panel beside the issues. Press it again to close the panel.
- From an issue, an open item in **Waiting on you** or an open message in **Inbox**, press an agent’s portrait to see its work on `screen:/crew/crew`. You can also press an agent on shift in the sidebar or at the bottom of the settings list.
- For totals across 7, 30, or 90 days, see **By agent** on `screen:/usage/work`.
