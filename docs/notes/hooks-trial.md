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
| A copy of a session, `--resume ID --fork-session`, while the first one is still open | **Seen:** the copy gets a new id, `SessionStart` with `source: "fork"` and a `transcript_path`, and events of its own. The first one goes on under its old id |
| Ended normally | **Seen:** `SessionEnd` with `reason: "other"` |
| Does the hook's text reach the agent | **Seen:** yes, from `SessionStart`, `PostToolUse` and `Stop`, each as `hookSpecificOutput.additionalContext` |
| What the text at `Stop` does | **Seen:** the agent goes on for one more turn, and the next `Stop` has `stop_hook_active: true` |
| Does a hook see what a wrapper has set | **Seen:** yes, a variable set for the program is there in every hook |
| Does the folder have to be trusted first | **Read:** not under `-p`. In a normal session yes, once |
| Time the hook adds | **Seen:** about 31 ms for a small Python script, measured by itself |

**Not known yet:** the same in the Claude desktop app, and what a session says that is branched with `/branch` or moved to the background.

## Codex: the command (0.172.0) and the app (0.180.0-alpha, inside ChatGPT.app)

One session in the app, in a trusted worktree with approved hooks.

| Question | Answer |
|---|---|
| Which events arrive | **Seen:** `SessionStart`, `PostToolUse` and `Stop`. No `SessionEnd` for this session in the six minutes after its last answer; whether its chat was closed by then isn't known |
| Is `cwd` the right worktree | **Seen:** yes, in all 7 events, and the hook also runs there |
| Is there a `session_id` | **Seen:** in every event. The hook's own variables don't have it. The agent's commands have a variable `CODEX_SESSION_ID`, and in `codex exec` also `CODEX_THREAD_ID`; their values weren't compared |
| Does the hook's text reach the agent | **Seen:** yes. From `SessionStart` and `PostToolUse` as `additionalContext`, from `Stop` as `decision: "block"` with a `reason` |
| What the text at `Stop` does | **Seen:** one more turn, and the next `Stop` has `stop_hook_active: true` |
| A second session that nobody started | **Seen:** one second after the last `Stop` a `SessionStart` with `source: "fork"` came in the same folder, with a new id and no `transcript_path`, and 5.5 seconds later its `SessionEnd`. The app made it by itself; what for isn't known |
| A folder that isn't trusted | **Seen** with `codex exec`: no hook runs, the exit code is 0, and only standard error says why |
| A trusted folder whose hooks nobody has approved | **Seen:** no hook runs, and nothing on the screen made the owner notice. The app's own list (`hooks/list` of `codex app-server`) shows them as `untrusted`, afterwards as `trusted` |
| Where hooks are approved | **Seen:** in the app under Settings > Hooks. **Read:** also "Review hooks" at the text field; in the command `/hooks`. A changed hook has to be approved again |
| Do trust and approval in the app count for the command too | **Seen:** only if both use the same settings folder (`CODEX_HOME`). On the Mac of this trial they were two, so a folder trusted in the app was unknown to the command |
| Does a git worktree have hooks of its own | **Seen:** no. For a trusted worktree the app listed and ran the hooks of the main checkout's `.codex` folder. **Read in the source:** the worktree needs a `.codex` folder as well, or the project's settings aren't looked at |

**Not known yet:** whether the session id stays after compacting and clearing in Codex, and approved hooks in `codex exec`.

## What an MCP server is told

`non mcp` is started once and lives as long as the program that starts it. Which conversation asks, and from which folder, it can't find in its surroundings as a command does. This was looked up on 2026-12-26 in the documentation of both programs and in the source of Codex (0.172.0 and 0.180.0-alpha.29). **None of it was seen in a trial yet.**

| Question | Claude Code | Codex |
|---|---|---|
| The session's name in its environment | **Read:** `CLAUDE_CODE_SESSION_ID`, the one from its start. It stays the old one after `/clear`. After `--continue`, or `--resume` without a name, it can be one that no hook ever gives | **Source:** none |
| The rest of its environment | **Read:** the shell's, unless `CLAUDE_CODE_MCP_ALLOWLIST_ENV` is 1 | **Read:** only what `env_vars` in the settings names. **Source:** and eleven plain ones, such as `HOME` and `PATH` |
| The folder | **Read:** `CLAUDE_PROJECT_DIR`, where the session was started. It doesn't follow the agent | **Source:** it runs in the chat's folder |
| What comes with each call | Not documented | **Source:** `_meta` has `sessionId`, from the same place as the `session_id` of the hooks, `threadId`, and `callId`, which is the hook's `tool_use_id` |
| One process for each conversation | **Read:** it isn't started again after `/clear` | **Source:** with the MCP version of 2026-07-28 several chats in one folder share a process. With an older version each has its own |
| A hook that speaks to it | **Read:** `type: "mcp_tool"`, with values out of the event such as `${session_id}`. It runs before the tool and in the same connection | **Read:** the same. **Source:** 0.148.0 knows it. 0.147.0 doesn't, and then takes no hook at all out of that `hooks.json` |

## What follows for Nonlinear

1. A new id after `/clear` is the same program going on, not a second one. The hook knows it by the `SessionEnd` with `reason: "clear"` that came just before.
2. A crash leaves the old id standing. The same id coming back is the same run. Another one in that folder is a new run, and is told what the last one left.
3. For Codex, the hooks belong in the owner's own file, `hooks.json` in `CODEX_HOME`, not in a project: one approval, and worktrees don't matter. If there are several such folders, each needs its own.
4. A Codex hook that isn't approved says nothing at all. So Nonlinear has to look by itself whether hooks arrive, and say "Codex hasn't approved the hooks yet. Open Settings > Hooks."
5. The short session that the Codex app made by itself must not count as another agent, or end the real one's work. It was a start with `source: "fork"` and without a `transcript_path`. Not every fork is like that: a copy made with Claude's `--fork-session` is real work beside the first session, so it counts as a run of its own and never takes over what the first one holds. Claude's documentation uses the same word for a branched conversation and one that was moved to the background; those haven't been tried.
6. Nothing may wait for a `SessionEnd`. After a crash none comes, and in Codex none was seen. The time since the last sign decides. Only for what `non run` started, the server looks for itself whether that process is still there: at each start and every 30 seconds. The companion says which process it is. If nobody can say, only the companion shows that it is there, and 3 minutes without a word from it are the end.
7. `non mcp` believes no name from its surroundings. The program's own hook says before each tool which session and which folder it is for. Without that word, a tool in Claude Code counts for nobody. It changes nothing, because a claim without the run's name would keep the agent's own commands out. It shows only what is the same for everybody, because a look under the agent's name would use up what another window is to hear. In Codex, whose commands name no run either, a tool asks the agent for its folder before it changes anything.
8. An agent that was only told its name says it with `--agent` in its commands. In Claude Code those commands name the run, so its shift knows which run it belongs to. A hook asks the server who is on shift in that run. It gets no name, one name or a list. With several names the hook counts for no one agent, but an end reaches every shift. After `/clear` the new start goes by the name in the folder or the environment. If that agent was in the conversation, its shift waits for the start. For the others the clear counts as an end, and their next commands can pick up their shifts. A run that `non run` named keeps its name. The commands of Codex name no run, so its hooks need a name in the folder or in the environment.
9. The run goes before the folder. A hook first asks whose run it is, and goes by a name in the folder or the environment only if the run is nobody's. So a conversation that signed on under another name than its folder's has its own hooks, and the agent of the folder isn't put on shift in somebody else's conversation. If the folder's name came first, because the start of the conversation was heard before anybody signed on, the sign-on by hand takes the run away from that shift: it goes on without the run, with the time of an agent without hooks, from when its agent was last really heard. Nobody works in it then, as after a run that said its end, so the agent's next command or next conversation goes on with what it holds. If that hook began it and it holds nothing, it ends.
10. Known limits of asking by the run, for an agent that was only told its name:
    - A conversation that ended in the ordinary way and is taken up again (`claude --resume`) has its old id. The end made the shift forget the run, so the start counts for nobody and says nothing. Its hooks count again after the agent's next `non` command, which names the run.
    - If a helper signs on from a conversation under a name of its own, and nobody else has signed on from it, all hooks of that conversation count for the helper, also after it is done. The run can't tell the two apart. If the agent of the conversation signs on as well, the run has two shifts and its hooks count for neither.
    - The same for an agent that its folder names, if it has typed no command of its own in this conversation yet: only the start hook says that the run is its, so the helper's sign-on takes the run away (point 9). Every command of its own ends that, also one that only looks (`non brief`, `non mine`): a look is a sign of life everywhere else, and the start hook itself tells the agent to read its issue. The price: a conversation that looked under the folder's name before it learned that it is somebody else leaves both names in the run, and the folder's agent keeps its issue for 2 hours from that look at most.
