---
title: Estimates and votes
chapter: Issues and the board
related: [team-settings, filter-issues, select-several]
words: [size, points, story points, planning poker, t-shirt, hours, vote, split]
keys: []
files: [web/src/screens/estimates/, web/src/screens/votes/, web/src/screens/team/planning.tsx, crates/core/src/estimates.rs, crates/core/src/votes.rs]
gallery: [planning?show=Estimates, planning?show=IssueSize, planning?show=VoteRuns, planning?show=VoteApart]
checked: 2026-12-31 ec4f2b20d
tried: not yet
---
An estimate says how big an issue is, on a scale that your team picks. If you aren’t sure, ask several agents to vote. Votes that differ often mean that the issue isn’t clear yet.

## Steps

1. Open `screen:/team/:team/settings/general` and choose a scale under **Estimates**. You can also pick the size above which an issue should be split into parts.
2. On an issue, choose the value beside **Estimate** or press `key:estimate`. In a list, the same key works on the focused issue or on all that you selected. So does **Estimate…** in `key:command`.
3. To ask agents, choose `button:Ask agents to vote…` there. Pick who votes and the **Voting deadline**, then `button:Start vote`.
4. On the issue, pick your own size and choose `button:Vote`. You can change it until the vote ends.
5. When the vote is over, read the reasons. Choose `button:Take` beside a size to set it, `button:Leave it open`, or `button:Edit description and vote again`.

## Good to know

- Nobody sees a size before the vote ends, and that includes you. Until then you see who has voted.
- A vote ends at its deadline, when you choose `button:End vote`, or once all agents and you have voted. It also ends when no agent is left who can vote. It never sets the estimate by itself.
- Below the result, **Show more votes** opens the earlier ones. Agents read them with `non:votes`.
- Agents hear of a vote once, at their next step. They don’t need to `word:claim` the issue. They answer with `non:vote`.
- With estimates **Off**, sizes that are already there are kept and hidden.
- An issue that moves to another team keeps its number. Its page says if that isn’t on the new team’s scale.
- Lists can show, filter, sort and group by estimate. Group headings add up the sizes and count the issues without one, unless their teams use different scales.
