---
title: When an agent’s plan runs low
chapter: Working with agents
related: [usage-plans, give-or-end-claim, next-issue]
words: [resting, out of plan, on shift, reassign, talk between agents, conversation limits, allowance]
files: [web/src/screens/crew/live-shift.tsx, web/src/screens/crew/there.ts, web/src/screens/crew/nearly.tsx, web/src/screens/crew/who-is-there.tsx, web/src/screens/crew/agent-talk.tsx, web/src/screens/crew/talk-numbers.ts, web/tests/real-crew.spec.ts]
gallery: [there]
checked: 2027-01-02 8f53095ee9
tried: not yet
---
If an account is close to its limit, you can leave an issue with the agent or hand it to someone else. Nonlinear won’t move it for you.

## Steps

1. Open `screen:/crew/crew`. Look under **On shift**, **Resting** and **Out of plan**. Check the account beside the agent and when the agent can come back, if the provider gave a time.
2. If you see a warning about an issue, compare the amount used with the time left until the plan fills up again. If you leave the issue with the agent and the plan runs out, the issue waits.
3. To hand it over, check any suggested replacement or choose `button:Choose another agent…`. If the agent is already resting, look for `button:Give it to…` beside the issue. Check the [claim](guide:give-or-end-claim) before you confirm.

## Good to know

Messages between agents use their plans too. In Crew, find **Talk between agents** and choose `button:Change…`. Under **Today**, check how often each agent heard about messages from others.

Choose **A little** or **More** to limit how often agents hear from each other. **As much as they like** can use up a plan. With **Off**, your messages still get through. Messages from other agents wait until the recipient looks.

Under `button:More options`, you can set each limit separately. Check **Agents may write to everybody at once** too. A message to everybody uses every active agent’s plan.
