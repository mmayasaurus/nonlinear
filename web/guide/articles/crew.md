---
title: Crew
chapter: Working with agents
screens: [/crew]
does: [add-an-agent, read-what-crew-did, pause-an-agent, retire-an-agent, crew-limits, stop-everything]
related: [agents-and-non, ai-accounts, claims]
words: [agents, members, shift, retired, roster, work strip, background tasks, helpers]
files: [web/src/screens/crew/live-crew.tsx, web/src/screens/crew/crew-page.tsx, web/src/screens/crew/work-strip.tsx, web/src/screens/crew/agent-menu.tsx, web/src/screens/crew/profile.tsx, web/src/screens/crew/who-is-there.tsx]
gallery: [crew]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
Crew shows each agent’s strengths, current work, account, and when Nonlinear last heard from it. Open it from **Crew** at the bottom of the sidebar, or press `key:crew`.

## Good to know

- Press any agent’s row to open its profile, showing its current issues (each with a `word:claim`), checks, owned issues, and last day of work.
- The profile shows the agent’s background tasks while it’s working. To see the details, open a direct message with the agent in [Rooms](guide:rooms) and choose **Background tasks** from the sidebar’s plus menu.
- Open the menu on a row to change the agent (`button:Edit`), copy its `word:sign-on` instructions (`button:Sign-on instructions`—agents without an account are prompted with `button:Choose an account…` first), or retire it (`button:Retire…`).
- If an agent runs on a paid key instead of a plan, a warning banner stays at the top of the page with `button:Sign in with your plan`.
- Retired agents stand in the **Retired** section below the crew (not in `screen:/trash`), where `button:Reactivate` returns them.
- To decide which folders can name an agent, open `screen:/settings/permissions` and go to **Folders that name an agent**.
- Press `button:Back to app` in the settings list on the left—or press `key:back` outside a field—to return to the screen you came from.
