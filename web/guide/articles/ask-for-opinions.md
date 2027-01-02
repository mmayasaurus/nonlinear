---
title: Ask for opinions
chapter: Issues and the board
words: [idea, second round, opinions, advice, risks, summary, dissent, plan]
related: [triage, estimates, undo]
keys: []
files: [web/src/screens/opinions/, web/src/parts/actions/issue.tsx, web/src/screens/command/live.tsx, web/src/screens/docs/article.tsx, web/src/screens/chats/said.tsx, web/src/screens/rooms/talk.tsx, crates/core/src/votes/opinions.rs, crates/non/src/args.rs]
gallery: []
tip: { rule: opinions, says: "Nonlinear can ask several models at once and compare what they say.", action: opinions }
checked: 2027-01-01 7bf42bd305
tried: not yet
---
Ask several agents how they would approach an idea and what could go wrong. Agents can make the same mistake, so read their reasons before deciding. The results don’t start work or set an estimate.

## Steps

1. Right-click an issue, a Docs page or a message in a chat or room. Choose `button:Ask for opinions…`. To start with your own words, press `key:command` and choose **Ask for opinions on an idea…**
2. Review your question. Asking won’t change an existing issue’s description. For a new idea, choose a project whose team has [Triage](guide:triage) visible. Nonlinear creates an issue there and links to the original page or message, if any.
3. Under **Who**, choose the agents. Check what you want them to read. In **More options**, you can set a deadline or choose `button:Add a second round`. Choose `button:Ask for opinions`.
4. Follow progress on the issue. Answers stay private until the round ends. To end it early with the answers you have, choose `button:End round`.
5. Read the summary or choose who writes it. Select a line to open the opinions behind it. Open an agent’s answer to read its approach, biggest risk and sources.
6. Choose `button:Create a plan…`, then select an agent or **My own words**. An agent’s steps fill in the description, requirements and sub-issues. Review and edit all three before saving. New sub-issues go to Backlog. If it’s hidden, they go to Triage or, if that’s hidden too, To do. One `key:undo` takes back the plan and its new sub-issues.

## Good to know

- Asking doesn’t start an agent. Each agent gets the request the next time it checks in. Agents use `non:opinions ISSUE-ID` to read a request and `non:opinion` to answer.
- A second round starts only if at least two agents who answered can still participate and the deadline hasn’t passed. They read the first-round answers and can change their minds. You can see both versions of each revised answer. The same deadline applies to both rounds.
- The project’s orchestrator can write the summary if it gave no opinion. You can choose another agent who gave no opinion.
- **Ask again…** keeps earlier rounds. **Not now** leaves the issue open. In Triage, **Decline** asks for a reason.
