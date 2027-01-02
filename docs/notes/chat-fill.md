# What a chat reports

Checked with the programs that stand in for Claude Code, Codex and local engines,
and with the readers in this branch. No live account or real model was tried.
The comparison of ten jobs in and outside Nonlinear still needs a separate trial.

| Source | What is in context | What the answer used |
|---|---|---|
| Claude Code | [The local summary](https://code.claude.com/docs/en/agent-sdk/typescript#sdkcontrolgetcontextusageresponse) or the assistant’s context report. Use its effective window, which can be lower than the model’s maximum. Its category counts are estimates. | The result’s input, cache reads, cache writes and output. |
| Codex | The last total and model window in [the thread report](https://developers.openai.com/codex/app-server/). | The difference between consecutive thread totals. After a gap or a resume without a baseline the first total becomes the baseline. |
| A key or a local engine | Input and output for the request including the history actually sent. A percentage needs a limit from the model list or the running engine’s settings. | The returned total, or reported input and output. For Messages the cache counts are separate. Chat and Responses already include cache reads in input. |

A Claude Code compact boundary carries the previous token count. A completed
Codex context compaction item carries an ID. Only a new ID in that session
adds a line. Neither event tells us how much room remains. Only a measured
return below the chosen level arms the same reminder again.

The message number identifies the turn. Finishing it saves its counts and any
lines in one transaction. The context reading is a snapshot, never a charge.
The existing usage readers keep their own run totals. Adding chat totals to
those would count the same work twice. Output includes reasoning. The remainder
after output and reported rereads stays unknown. Characters and files sent by
Nonlinear are shown separately because a character count is not a token count.

None of these readers establishes a guaranteed cache expiry for a quiet chat.
A previous cache hit does not say what the next message will cost.
