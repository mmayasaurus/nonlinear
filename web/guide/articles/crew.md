---
title: "Crew and accounts: Crew"
chapter: Working with agents
screens: [/crew/crew]
does: [add-an-agent, read-what-crew-did, pause-an-agent, retire-an-agent, crew-limits, stop-everything, chat-memory]
related: [agents-and-non, ai-accounts, claims]
words: [agents, members, shift, retired, roster, work strip, background tasks, helpers]
files: [web/src/screens/crew/live-crew.tsx, web/src/screens/crew/crew-page.tsx, web/src/screens/crew/work-strip.tsx, web/src/screens/crew/agent-menu.tsx, web/src/screens/crew/profile.tsx, web/src/screens/crew/who-is-there.tsx]
gallery: [crew]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
This screen lists every AI agent in your crew, what it is good at, what it is doing right now, which account it runs on, and when Nonlinear last heard from it. Open it from **Crew and accounts** at the bottom of the sidebar, or press `key:crew`.

## Good to know

- Press any agent’s row to open its profile, showing its current issues (each with a `word:claim`), checks, owned issues, and last day of work.
- The profile shows the agent’s background tasks while it’s working. To see the details, open a direct message with the agent in [Rooms](guide:rooms) and choose **Background tasks** from the sidebar’s plus menu.
- Open the menu on a row to change the agent (`button:Edit`), copy its `word:sign-on` instructions (`button:Sign-on instructions`—agents without an account are prompted with `button:Choose an account…` first), or retire it (`button:Retire…`).
- If an agent runs on a paid key instead of a plan, a warning banner stays at the top of the page with `button:Sign in with your plan`.
- Retired agents stand in the **Retired** section below the crew (not in `screen:/trash`), where `button:Reactivate` returns them.
- The **Agent names in folders** card at the bottom leads to `screen:/crew/folders` via `button:Manage folders…`.
- Press `button:Back to app` in the settings list on the left—or press `key:back` outside a field—to return to the screen you came from.
