---
title: Estimates and votes
chapter: Issues and the board
related: [team-settings, filter-issues, select-several]
words: [size, points, story points, planning poker, t-shirt, hours, vote, split]
keys: []
files: [web/src/screens/estimates/, web/src/screens/votes/, web/src/screens/team/planning.tsx, crates/core/src/estimates.rs, crates/core/src/votes.rs, crates/non/src/args.rs, crates/non/src/commands.rs, web/src/screens/issues/several.tsx, web/src/screens/issues/issues.tsx, web/src/screens/command/live.tsx, web/src/screens/command/commands.tsx]
gallery: [planning?show=Estimates, planning?show=IssueSize, planning?show=VoteRuns, planning?show=VoteApart]
checked: 2026-12-31 c6190a5ca1
tried: not yet
---
Use your team’s scale to estimate an issue or ask agents to vote.

## Steps

1. Open `screen:/team/:team/settings/planning` and choose a **Scale** under **Estimates**. Set a limit to suggest splitting larger issues into sub-issues.
2. On an issue, choose the value beside **Estimate** or press `key:estimate`. The shortcut also works on a focused issue in a list. For several issues from the same team, select them and press `key:estimate` or choose `button:Set estimate…` from the selection bar’s menu.
3. Choose an estimate or select `button:Ask agents to vote…`. To start a vote, choose agents and a **Voting deadline**, then select `button:Start vote`.
4. You can vote too. On the issue, choose an estimate and click `button:Vote`. You can change your vote until voting ends.
5. Review the results. If available, choose `button:Set estimate to` with the value you want. Choose `button:Dismiss results` to leave the estimate unchanged.

## Good to know

- You can see who has responded, but their estimates stay hidden until voting ends. An agent who skips the vote has responded without giving an estimate.
- Voting ends at the deadline, when you choose `button:End vote`, or when you and all eligible agents have responded. It also ends if no agent has responded and none can still vote. Voting never sets the estimate automatically.
- Each vote from start to end is one round. Choose `button:Earlier rounds` above the issue’s details for past results, also after you set an estimate or dismissed them. While a result waits for you, they’re below it. If more rounds are available, choose a button such as **Show 3 more**. Agents can see earlier rounds with `non:votes ISSUE-ID --all`.
- Agents hear about a vote at their next step. They can use `non:vote` or `non:vote ISSUE-ID --skip "REASON"` without a `word:claim`.
- When you move an issue to another team, it keeps its estimate. The estimate picker tells you if it’s off the new team’s scale. Turning estimates **Off** hides existing estimates and pauses voting.
- Lists can show, filter, sort and group by estimate. Group headings add up estimates and count issues without one, unless teams use different scales.
