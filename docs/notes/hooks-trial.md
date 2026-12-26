# Hooks in Claude Code and Codex: what a trial showed

A hook is a small command that Claude Code or Codex runs by itself at set moments. Nonlinear uses hooks to notice that an agent is busy (Task 14 of stage 1a). This was tried in a throwaway repository with two git worktrees, on macOS, on 2026-12-24 and 2026-12-26. Each answer says whether it was **seen** in the trial, **read** in the documentation or the source, or is **not known yet**.

## Claude Code 2.1.354, started as `claude -p`

Two sessions, with `--input-format stream-json`, so that several messages could go into one session, `/compact` and `/clear` among them. **Seen:** each line `{"type":"user","message":{"role":"user","content":[{"type":"text","text":"…"}]}}` is one message, and the next one goes on in the same conversation.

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

## Codex: the command (0.172.0) and the app (0.180.0-alpha, inside ChatGPT.app)

| Question | Answer |
|---|---|
| `codex exec` in a folder that isn't trusted | **Seen:** no hook runs, the exit code is 0, and only standard error says why |
| The app in a trusted folder whose hooks nobody has approved | **Seen:** no hook runs. The app's own list (`hooks/list` of `codex app-server`) shows them as `untrusted` |
| Where hooks are approved | **Read:** in the app "Review hooks" at the text field, or Settings > Hooks; in the command `/hooks`. A changed hook has to be approved again |
| Do trust and approval in the app count for the command too | **Seen:** only if both use the same settings folder (`CODEX_HOME`). On the Mac of this trial they were two, so a folder trusted in the app was unknown to the command |
| Does a git worktree have hooks of its own | **Seen:** no. For a trusted worktree the app listed the hooks of the main checkout's `.codex` folder. **Read in the source:** the worktree needs a `.codex` folder as well, or the project's settings aren't looked at |
| Is there a session id for the agent's commands | **Seen:** `CODEX_SESSION_ID` and `CODEX_THREAD_ID` |
| Does the hook's text reach the agent | **Read:** at the start and after a tool as `additionalContext`; at the stop only as `decision: "block"` with a `reason` |

**Not known yet:** what approved hooks do in Codex, and whether its session id stays after compacting and clearing.

## What follows for Nonlinear

1. A new id after `/clear` is the same program going on, not a second one. The hook knows it by the `SessionEnd` with `reason: "clear"` that came just before.
2. A crash leaves the old id standing. The same id coming back is the same run. Another one in that folder is a new run, and is told what the last one left.
3. For Codex, the hooks belong in the owner's own file, `hooks.json` in `CODEX_HOME`, not in a project: one approval, and worktrees don't matter. If there are several such folders, each needs its own.
4. A Codex hook that isn't approved says nothing at all. So Nonlinear has to look by itself whether hooks arrive, and say "Codex hasn't approved the hooks yet. Open Settings > Hooks."
5. Until approved hooks have been seen at work in Codex, `non` and changed files are its only signs of life.
