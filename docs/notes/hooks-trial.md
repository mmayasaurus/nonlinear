# Hooks in Claude Code and Codex: what a trial showed

A hook is a small command that Claude Code or Codex runs by itself at set moments. Nonlinear uses hooks to notice that an agent is busy (Task 14 of stage 1a). This was tried in a throwaway repository with two git worktrees, on macOS, on 2026-12-24 and 2026-12-26. Each answer says whether it was **seen** in the trial, **read** in the documentation or the source, or is **not known yet**.

## Claude Code 2.1.354, started as `claude -p`

Two sessions, with messages streamed in, so that `/compact` and `/clear` could be sent too.

| Question | Answer |
|---|---|
| Which events arrive | **Seen:** `SessionStart`, `PostToolUse`, `Stop`, `SessionEnd`, each time |
| Is `cwd` the right worktree | **Seen:** yes, in all 22 events, and the hook also runs there |
| Is there a `session_id` | **Seen:** in every event, and the same as `CLAUDE_CODE_SESSION_ID`, which the agent's own commands can read |
| After `/compact` | **Seen:** the same id. `SessionStart` comes again with `source: "compact"` |
| After `/clear` | **Seen:** a new id. First `SessionEnd` with `reason: "clear"` for the old one, 0.2 seconds later `SessionStart` with `source: "clear"` for the new one |
| Stopped hard (`kill -9`) in the middle of a command | **Seen:** no `SessionEnd`. `--resume` goes on with the same id and `source: "resume"` |
| Ended normally | **Seen:** `SessionEnd` with `reason: "other"` |
| Does the hook's text reach the agent | **Seen:** yes, from `SessionStart`, `PostToolUse` and `Stop`, each as `hookSpecificOutput.additionalContext` |
| What the text at `Stop` does | **Seen:** the agent goes on for one more turn, and the next `Stop` has `stop_hook_active: true` |
| Does a hook see what a wrapper has set | **Seen:** yes, a variable set for the program is there in every hook |
| Does the folder have to be trusted first | **Read:** not under `-p`. In a normal session yes, once |
| Time the hook adds | **Seen:** about 31 ms for a small Python script, measured by itself |

**Not known yet:** the same in the Claude desktop app.

## Codex CLI 0.172.0

| Question | Answer |
|---|---|
| `codex exec` in a folder that isn't trusted | **Seen:** no hook runs, the exit code is 0, and only standard error says why |
| Does a git worktree have hooks of its own | **Read in the source and the documentation:** no. They are read from the `.codex` folder of the main checkout |
| Is there a session id for the agent's commands | **Seen:** `CODEX_SESSION_ID` and `CODEX_THREAD_ID` |
| Does the hook's text reach the agent | **Read:** at the start and after a tool as `additionalContext`; at the stop only as `decision: "block"` with a `reason` |

**Not known yet:** everything that needs a trusted folder, in `codex exec` and in the Codex app.

## What follows for Nonlinear

1. A new id after `/clear` is the same program going on, not a second one. The hook knows it by the `SessionEnd` with `reason: "clear"` that came just before.
2. A crash leaves the old id standing. The same id coming back is the same run. Another one in that folder is a new run, and is told what the last one left.
3. Until Codex has been seen with a trusted folder, `non` and changed files are its only signs of life.
