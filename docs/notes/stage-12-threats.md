# Who can give a chat permission to work?

A message can ask for work. Only the person at the Mac can choose the
folder and allow the work. The window can ask the Mac to show that choice.
It has no way to supply a path, press a button, or send a tool reply.

Nonlinear can check only what the installed program reports. It cannot
see an unreported file read, edit or command. Stopping a turn cannot undo
an action that already happened.
The program itself must enforce its permissions. A program running as the owner
can do what the owner can. Choosing a working folder alone puts no fence around a command.
A shell command can reach other files and the network. Even an unchanged
command can run a script that has changed since the owner saw it.

| Who or what | Boundary and check |
| --- | --- |
| A page, a note, an agent, a phone or a copied window key | Only the Mac can answer. No approval in the wire types. Check the operation lists in `server/tests/chats.rs` and `server/tests/server.rs`. The pane ignores early presses and Return. Try Return and dismissal in `working_chats_take_only_a_button_in_the_mac_question`. |
| A project with its own setup | Show the selected folder and the names of the settings files found. Turn off project hooks and MCP servers. Check the linked worktree and the folder’s identity again before starting and answering. The Claude test changes a settings file during a question. Only a linked worktree with a regular .git file qualifies. |
| A program on a different account or using a key | Check the plan before sending, strip paid keys and profiles, check the program’s greeting, mode and usage. Test with the account stand-ins. No automatic change of provider. |
| A request from another chat, a late answer, a restart or a restored backup | Bind each answer to the live turn and the program’s request. A stopped turn cannot save a choice. Sending a chat back to Trash with Undo ends access even when no program is running. Reuse a command only in the scope the owner chose, with the exact input and folder. See `only_the_mac_can_give_this_chat_this_folder_and_this_command`. |
| An instruction in a file, a web page or model output | Outside text is data. Never parse chat words as a tool request or decision. Show every target and move before the file contents. Make hidden characters visible. Ask about possible password files even under the middle setting. Keep command bodies, file contents and tool output out of logs and history. Test with the program stand-in. |
| A chat that only talks, including a model on another computer | Keep the existing empty directory and no-tool checks. Never share a tool process with it. Check `a_tool_ends_the_program_and_nothing_after_it_is_shown` and the account tests. An engine that refuses nothing gets no independent authority. |

Codex can make changes and run commands in a writable workspace without
asking about each one. Its separate Mac choice names that risk. It cannot
inherit a yes from another chat. A request for more access names the
current thread, turn and item. A grouped network request is declined.
See `codex_needs_its_own_workspace_choice_and_answers_one_request_at_a_time`.

The two lists in `talk/claude.rs` and `talk/codex.rs` admit only known
events in a working chat. A different session, thread or turn stops it.
A plain chat can ignore a new informational event, but never a tool call.
Both lists have a table in `talk/guard_tests.rs`. Only a matched request
can move a proposed step to an answer. Codex can also start a proposed
step under the original workspace grant. Check its reported working directory
or **all** changed paths and move destinations through the held folder.
This cannot establish what a command actually did. Once asked, only the
answer counts. A refusal can be acknowledged, never reported as work done. A tool with
no progress reports can finish directly after approval. A guard failure
keeps the words already received and marks the reply failed.

## Memory and rule files

The nearest explicit chat, agent, project or overall preference applies to
memory, rule files and asking before saving separately. A new chat inherits them.
Only the owner’s window can change them. The old choice is checked in the same
transaction as the change and its history line. After a backup is put back,
memory and rules start off and saving asks. Retiring an agent or trashing a
project closes its explicit grants. An agent supplies
preferences only. Switching programs keeps the chat’s choices. The Mac’s
folder grant sets the most a chat can use. A preference can reduce that.
To allow more, open the mode below the message box and choose **Memory
and rule files**. The chat can continue with its previous access until then. Turning memory off
cannot remove words already in the conversation. Talk-only chats leave
project rule files off. Their memory starts off and can be read only.
For work, only Codex offers a separate switch for generation. A working
Claude Code chat inherits **Read only** as **Off**.
In a talk-only chat, **Rule files** allows only the account’s own instructions.
If Codex reports an account file with Rule files off, stop before sending
the message in either kind of chat. A change applies from the next message.
Check the choice again before allowing a reported memory write.

[Claude Code](https://code.claude.com/docs/en/memory) loads the memory
index at startup. Its [environment switches](https://code.claude.com/docs/en/env-vars)
include a rule-file switch that also disables that index. To keep memory
on with rules off, use managed-only instructions and rule exclusions.
Managed policies can still apply. Check this combination in restricted mode.
Ask for the [full context report](https://github.com/anthropics/claude-agent-sdk-python/blob/main/src/claude_agent_sdk/_internal/query.py).
If the tool or file list is missing, stop before sending any words, even
when both settings are off.
For a working chat, only Write and Edit for Markdown under the default
repository memory directory get the exception. **Follow chat permissions**
asks only with **Ask me before anything**. **Always** asks even with **Go
ahead**, and **Never** skips the question even with **Ask me before anything**.
The Mac shows the repository and the whole proposed text. Declining sends a
tool refusal and keeps only the refusal step. Check the target again after
approval. The directory uses the
[SDK’s path encoding](https://github.com/anthropics/claude-agent-sdk-python/blob/main/src/claude_agent_sdk/_internal/sessions.py).
For a long name needing a hash or a custom location, use ordinary permissions.
Check links and parent traversal. A successful note opens a preview with the
relative name and submitted text, including both sides of an edit. Hidden
characters are escaped. Each part previews up to 8 KiB. The live chat keeps
up to 256 KiB of previews. The database keeps only the label.

[Codex memories](https://developers.openai.com/codex/memories.md) are
profile-wide and off by default. Neither profile directory gets the project
exception. [Read only](https://developers.openai.com/codex/config-reference)
disables generation for the thread without enabling the account feature.
Off also sets `features.memories` and `memories.use_memories` to false.
Codex starts consolidation in the background with approvals set to Never.
Its app-server protocol offers no question before each save. See
[`phase2.rs`](https://github.com/openai/codex/blob/rust-v0.172.0/codex-rs/memories/write/src/phase2.rs)
and the [protocol](https://github.com/openai/codex/blob/rust-v0.172.0/codex-rs/app-server-protocol/src/protocol/common.rs).
Try both programs with rules and memory independently on and off. Check
the next turn, the next chat of each kind, and a restart with each combination.

### Project rules

Before starting work the Mac lists project rules, including nested files
and local `@file` imports. Following the [Claude Code memory guide](https://code.claude.com/docs/en/memory),
ignore imports in code spans and fenced blocks. Show marks each line and
previews up to 60 lines or 8 KiB per file. Hash the whole file.
A link to an outside directory offers to continue with rule files off.
Only the Mac can accept
the set or choose to leave it out. `project-rules.json` in this Mac’s data
folder holds the decision and content fingerprints for the project and
repository. A restored preference cannot write it. It grants no folder access.
Use **Review project rules** in the Mac settings to change a decision.

Check again before each turn, including after making the folder copy when
rules are enabled. Restart the program when the approved files change.
**Use them** covers only the reviewed contents. A change from anyone,
including the agent in this chat, needs a new review before the next
turn that would use it. Only **Always use them in this project** covers
later changes. Claude must ask before editing a known rule or import
unless the owner chose **Go ahead**. Codex can make a sandboxed edit
before reporting it. An unasked rule edit stops the turn and may already
be on disk. It never changes the saved approval. Reported project rule
sources must match approved bytes through the held directory. Reject
links, Git metadata and sources outside that directory. An inaccessible rule
or import can stop startup. Turn off Rule files to continue without them.

There is still a gap between checking a file and the program opening it.
A program can load instructions during a turn and never report them. The
checks cannot prove which bytes that program used. A local process with
the owner’s rights can also change the Mac’s own files.

## What only a real trial can settle

Use a disposable linked worktree and the owner’s permission for the trial.
These event sequences have not been verified with real working programs here.

- Check both programs with nested rule files, imported files, managed rules
  and a separate account folder. Verify that Leave them out blocks loading.
  Confirm the shape of reported paths, including the memory index, and the
  order of review, edit and refresh across turns and restarts.
- For Claude, check `tool_progress`, `tool_use_summary` and their IDs, and
  whether parallel calls share a message ID across separate assistant lines.
  Check for `system/status`, `api_retry` and `compact_boundary`. The watching
  plan names `task_started`, `task_progress`, `task_notification`, `task_updated`
  and `background_tasks_changed`. Those stop a working turn, as do
  `progress`, `files_persisted`, `elicitation_complete`, `local_command_output`,
  hooks and provider or MCP tool blocks.
- For Codex, check the ordering of `item/started`, `requestApproval`,
  `outputDelta`, `item/completed` and the final turn summary. Check the
  IDs and status after refusal. A sandboxed step may run without requesting
  approval. Try an in-folder command and a move, then a missing path and
  an outside destination. Only the first two should be accepted.
  Check for raw `function_call` and `function_call_output`, including clock
  and progress calls, `collabToolCall`, `parentThreadId`, `mcpToolCall`,
  `mcpServer/startupStatus/updated`, `hook/started`, `hook/completed`,
  `command/exec/outputDelta` and `thread/realtime/*`. These stop a working
  turn. The watching plan also names `thread/backgroundTerminals/list` and
  `thread/backgroundTerminals/terminate`. Neither is an accepted event.
  Try an edit followed by a failure and check the folder copy. Pressing
  Stop should cancel the copy instead.

- Run an approved Claude command for more than three seconds. Matching
  progress and summary notices must leave the call open. An unknown tool
  or a tool run by the provider must stop the turn.
- Have Claude propose two parallel calls and refuse one. Check whether the
  other gets a question or just a cancellation. Only a denial or failure in
  that batch can explain an unasked cancellation. Confirm neither ran without
  permission and the next message still works.
- Start Codex without experimental features in a worktree with an AGENTS.md.
  Verify that project instructions follow the rule file choice and the
  program reports its instruction sources. A missing list stops the start. Try git status with
  the shared Git directory outside the tree. A failure must not quietly
  extend read access to the main checkout.
- Confirm the default service tier at startup and for each turn. Try a paid
  setting in both account and project configuration without sending a paid
  request. Verify the program refuses or overrides it before any message.
- With VoiceOver, check the new question and the return to the writing field.
  Try an early press, Return, two questions in succession and a long change
  with more than one target. Check the paths before reading the contents.

## Before everyday use

Check the real programs with the owner. Try a long wait, sleep and relaunch,
a setting that normally allows tools, and a plan that runs out. Verify that
a second question cannot take a press meant for the first. Check recovery
of changed files, including what a saved state left out. File copies cannot
undo effects outside the folder. Keep phone approvals and unverified
programs off. The second reader reviewed the first trial. Check the fixes
again with the real programs before the owner’s read-through.

The everyday app says “Comes later” until then. Switching it on also needs
a guide article about choosing the folder, the Mac’s questions, project rules
and ending access.
