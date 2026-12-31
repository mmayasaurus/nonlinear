---
title: Add an agent
chapter: Working with agents
words: [new agent, create agent, hire, sign on, portrait, team access, good at, strengths]
files: [web/src/screens/crew/live-crew.tsx, web/src/screens/crew/crew-page.tsx, web/src/screens/crew/agent-form.tsx, web/src/screens/crew/agent-sign-on.tsx]
gallery: [crew]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
Each agent in your crew has its own name, face, AI account, and team access so you can always see who did what. Adding one also gives you the short `word:sign-on` text to paste into a new `word:session` once it has an account.

## Steps

1. Open `screen:/crew/crew` (or press `key:crew`) and press `button:Add an agent` at the top right.
2. Pick an unused **Face** (if every face is taken, the agent’s initial stands in) and type a unique **Name**.
3. Under **Account**, choose a program account from [AI accounts](guide:ai-accounts). API keys for chats are separate. You can pick **No accounts yet** to assign one later.
4. Optionally fill in **Strengths** to help you remember what work fits this agent.
5. Under **Teams**, keep `button:Every team` or switch to `button:Only some` and pick at least one team.
6. Press `button:Add` (the button shows your agent’s name).
7. In the sign-on dialog that opens next, press `button:Copy the text`—or, if you see a Terminal command, `button:Copy` on the Terminal command and then on the first message—and paste it into a new session. If you chose **No accounts yet**, the dialog tells you the agent needs an account first and offers `button:Choose an account…`. After you choose one, the dialog comes back with the text to copy. Press `button:Done`.

## Good to know

- Closing the form with `button:Cancel` keeps what you wrote as a draft, and the top button changes to `button:Resume draft`.
- Open an agent’s three-dots menu later to choose `button:Edit` (edits can be undone with `key:undo`) or `button:Sign-on instructions` anytime.
- Adding an agent cannot be undone with `key:undo`—[retire it](guide:retire-an-agent) instead.
- If someone edits the same agent in another window while your form is open, Nonlinear asks which value to keep rather than overwriting either.
