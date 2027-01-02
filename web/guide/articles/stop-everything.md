---
title: Stop all agents and resume work
chapter: Working with agents
related: [pause-an-agent, crew, run-and-test]
words: [stop everything, pause, resume, commands, chats, claims, asked to stop]
files: [web/src/screens/crew/live-shift.tsx, web/src/screens/crew/live-stop.tsx, web/src/screens/crew/stop-all.tsx, web/src/screens/crew/there.ts, web/tests/real-crew.spec.ts]
gallery: [there]
checked: 2027-01-02 8f53095ee9
tried: not yet
---
Use **Stop everything** to interrupt work across the crew. If you want agents to finish their issues and take no new ones, choose [Pause new work](guide:pause-an-agent) instead.

## Steps

1. Open `screen:/crew/crew` and choose `button:Stop everything…`. Check which agents Nonlinear can stop and which it can only ask to stop.
2. Choose `button:Stop after the current step` to let agents finish a step, or `button:Stop everything now` to interrupt them. Either choice stops commands you started from an issue’s **Code** tab at once.
3. Check **Stopped** and **Asked to stop**. Agents you started elsewhere hear the request at their next step. To be sure they’ve stopped, close them where you started them. Under **Chats**, check whether a reply is still finishing.
4. If Crew says the stop hasn’t been saved, keep Nonlinear open. Follow the message and choose `button:Try again`. Once saved, the stop holds even after your Mac restarts.
5. Wait for the current steps to finish. Choose `button:Resume work` in Crew to let agents start and claim issues again. Check the work they held before handing it to someone else.

## Good to know

Stopping leaves claims, files, chats and answers in place. It doesn’t undo changes agents already made.
