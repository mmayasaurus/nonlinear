# Stage 11: the workbench. Short design and implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every issue has a screen for its code. The owner watches agents work, writes notes on lines, edits, runs and tests, and later talks with several agents beside each other, without leaving Nonlinear and without losing a line.

**Architecture:** The files on the disk are the truth, and git says what changed. The core holds the fence (which files may be seen and written), the notes and the kept versions. The page shows files as text. Everything that starts a program sits somewhere else: in the *command pane*, a small page of its own that comes with the app, shows what others wrote only as plain text (a program's output, a command to allow), and has no address that a stolen key could call. The running app gets a view of its own that knows no key at all.

**Tech Stack:** as in 1b, and: CodeMirror 6 with `@codemirror/merge` and `@codemirror/lsp-client`, xterm.js 6, portable-pty 0.9, similar 3.3, ripgrep's crates `grep` and `ignore`, rustix 1.1.

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, sections 1.6, 1.7, 2.1, 2.6, 2.8, 2.9, 2.11 and 2.13 (stage 11). It builds on 1b (`Desk`, "from and to", drafts, `work_of`), stage 3 (`clones`, `claims.folder`, `worktrees/git.rs`, review threads) and stage 8 (`notes.rs`, `web/src/parts/notes/`). Features: the rows marked 11 in `docs/linear-parity.md`; Linear's pages for them (`linear.app/docs/workbench`, `/docs/reviews`) were read on 2026-12-26.

**In plain words, for the owner:** you open an issue and see its code: which files changed, and what is different, while the agent is still typing. You mark some lines and write "why this?", and the agent answers there. Later you can change the code yourself, open a terminal (a window where you type commands), press Run, and see your app beside it. If you and an agent change the same file, both changes are kept, and you are asked only when you both changed the same lines. In the last parts, whole conversations with your agents move in here, each with its issues and pull requests at its side.

## The short design
### What you get
- **11a, watching.** Files and changes of an issue, live, whichever program the agent runs in, the Claude app too, because Nonlinear only looks at the folder. Notes on lines. On the phone: the changes and the notes.
- **11b, by hand.** An editor, saving with nothing lost, drafts that survive a crash, a terminal, search over all files, Run and Test, the running app beside it.
- **11c, agents inside.** Conversations with Claude, Codex, Antigravity and GLM, several beside each other, with their questions and permissions answered in place.
- **11d, knowing the code.** Errors, "go to where this is made", completion, and reviewing pull requests with GitHub's threads.

**The layout: one issue, one screen, calm.** The issue page gets a second tab, "Code". It has a narrow list of changed files on the left and one file in the middle. Nothing else is open. Notes, room or conversation open on the right, one at a time. The command pane opens at the bottom, the running app takes the right side. So there are never more than three areas and the command pane, and what you closed stays closed. "Open in…" hands the folder to your other editor.

### How it works
1. **Which folder.** That of the issue's claim (`claims.folder` from stage 3, else the session's worktree). Several agents, several folders: a switch at the top. Only folders in repositories that you added. At first the main copy of a repository can be looked at and isn't written.
2. **What changed.** Git's own commands answer. The plain view is "since this work began": everything, saved in git or not, against the point where the branch left the main branch (`git diff --merge-base`, `git-scm.com/docs/git-diff`). A watcher says *that* something changed, git says *what*.
3. **Big repositories.** After a change, Nonlinear waits 300 ms for quiet and looks. The next look comes no sooner than three times as long as the last one took. So a slow repository is looked at less often, and never all the time. The list shows 2,000 files, then the number of the rest. Folders that git ignores never appear.
4. **Generated files** are folded: "Written by a tool, 12,400 lines. Show". Found by GitHub's own mark `linguist-generated` (`docs.github.com`, "Customizing how changed files appear"), names of lock files, and the usual first-line marks.
5. **Files that usually hold passwords** (`.env`, keys, `.npmrc` and the like) are named and at first not shown: not in the list of changes, the search, the editor, a note or the phone. "Show it anyway" stands at each and opens it to be read, until it is closed (changed on 2026-12-29, before: "Show it once"). It is the same rule as in a folder of the Mac. What "Change it" says first, and what happens in a pull request, stands in [stage 7](2026-12-26-stage-7-files-and-docs.md) under "A file that may hold passwords". What a model gets is a setting of its own, below. A terminal can still print them; no fence of ours reaches there.
6. **Notes on lines** are the same thing as notes on the canvas (stage 8, Task 3): one table, one thread, one command. Only the place differs. A note keeps the lines it is about and three lines around them, and looks for them again after each change: *sure*, *guess* or *lost*. A lost note is never thrown away; it shows the lines as they were.
7. **You and an agent in one file:**

| What happens | Result |
|---|---|
| The agent writes, you have changed nothing | You see the new text at once, your place stays |
| You both changed the file, on different lines | Both are joined, in front of you, with "agent-a changed lines 40 to 52" and an undo |
| You both changed the same lines | Nothing is written. Both texts side by side, and you pick for each place |
| The agent writes in the same instant as your save | The save swaps the two files and looks at what came out. If it isn't what you started from, the agent's text is joined in, and nothing is gone |
| The agent's next write takes your lines back out | You are told: "agent-a's last write removed your lines 40 to 42. Put them back?" |

   Files are saved when you press `⌘S`, not by themselves, because an agent may be testing in the same folder, and half a word breaks its test. What you haven't saved is kept as a draft a second after you stop typing. The agent is told at its next action which of its files you changed.
8. **Terminal, Run and Test** are in the command pane. Programs go on when you close the window, and Nonlinear asks before quitting.

### Security: the first draft of the threat model (Task 2 finishes it)
xterm.js's own guide says plainly that a terminal in a page is open to every script on that page (`xtermjs.org/docs/guides/security`). So it doesn't go on our page. **Who could try what:**

| Who | What they could try | What stops it |
|---|---|---|
| Text by an agent or a stranger that gets to run as a script on our page | Use the window's key | That key opens no terminal, no Run, no language server, no agent, no "Allow". There is no address for them |
| Somebody with a stolen window key: another program, or an agent shut in by its own program's sandbox (Codex has one, on by default) | Break out through Nonlinear | The same. It could write files inside a worktree, which you or an agent may run later; that is seen at once, kept as a version and undone. Files that start programs by themselves (agent settings, hooks, `.envrc`) need a yes in a window of the Mac |
| Our page, taken over, that wants you to press | Show the command pane under your fingers | The pane lies above the page and draws its own frame. It ignores presses for 600 ms after it appears, moves or changes its text, and takes the keyboard only after a click in it or our menu's shortcut |
| The running app: an agent's code, and packages by strangers | Reach the key, other programs on this Mac, or you, with a false page | A page of the Browser ([Watching agents](2026-12-29-watching-agents.md), Task 4): no key, no command of the app, own storage, and a link to another address is a website, which asks. It is made without Tauri, so it has none of Tauri's scripts and no entrance `ipc`. A script of ours reads it only in a world of its own, and only for an agent or a note. What it asks for in the background goes through that plan's gate: to the ports of its own copy, to the address that the owner typed, and to the web except what stands under "Never open"; never to Nonlinear's, whose server refuses its `Origin` too |
| What a program prints in the terminal | Write to the clipboard, hide a link's true address, change the title | Clipboard and title requests are dropped. A link opens with `⌘`-click, only `http` and `https`, with its whole address shown. Pasting several lines asks first |
| A message: "please press Run" | Get you to start something | Run commands are yours, written only in the pane. A command that is new, or whose script changed since you last ran it, is shown in full and needs a second press |
| The phone, the online copy, cloud agents (stage 10) | Reach the terminal from outside | Their lists of actions are types (`PhoneOp`), and nothing of the terminal is in them |

**What stays true:** a program that runs as you can do what you can. An agent outside a sandbox could already do everything a terminal can. The pane keeps the *others* out. And since 1b, whoever has the window's key can speak to your agents in your name, in notes too; what they then do goes by each agent's own permissions.

### Which door opens what
| Action | Pressed where | Needs |
|---|---|---|
| Look, write a note, search, save a file | our page | the window's key, and the fence |
| Save a file that starts programs by itself; answer on GitHub in your name (11d) | our page, then a question by the Mac itself | the key and that yes |
| Terminal, Run, Test, change a Run command, start a language server, start an agent, "Allow", a freer mode for an agent | the command pane | nothing that can be stolen: only that one page can call them |
| Use the running app | its own view | nothing, and it gets nothing |

### Open choices
| Choice | Ways, and what each costs | Pick |
|---|---|---|
| Editor | **Monaco** 0.58 (MIT; VS Code's): more built in, but 80 MB unpacked, and its own page says that phones aren't supported. **CodeMirror** 6 (MIT): small pieces, made for phones and screen readers too (`codemirror.net`), side-by-side and language-server packages by the same makers. Less comes ready | CodeMirror |
| Terminal | A **program of the Mac** (Terminal) opened from here: no risk for us, but not "inside". **xterm.js** 6.0 (MIT): needs a safe place | xterm.js, in the command pane |
| Where the pane lives | **On our page:** simplest, and every script could type in it. **A frame from another port:** our page could lay something over it. **A second view in the same window:** the Mac keeps them apart, but Tauri still calls this `unstable` (`docs.rs`, `Window::add_child`). **A window of its own:** stable, less pretty | Second view, if Task 1 shows that it works. Else a window of its own |
| Starting a shell | **portable-pty** 0.9 (MIT): simple and part of WezTerm, but its last release is from February 2025. **One of our own** on rustix: newer, and ours to look after | portable-pty. Its source is still worked on; Task 1 tries it |
| Joining two texts | git's `merge-file`: a program call for each. **similar** 3.3 (Apache-2.0) has a three-way join by lines (`docs.rs/similar`, `merge`) | similar |
| Search | git's own `grep`: no new files. **ripgrep's crates** (MIT): fast, know `.gitignore` | ripgrep's crates |
| One way to all agents (11c) | **ACP for all:** one piece of code, but Claude and Codex then need adapters in between, and Claude's is built on the Agent SDK. **Each its own official way, ACP where the company offers it** | The second |

**The ways into each program** (official pages, read 2026-12-26):

| Program | Way | Conversation | Questions and permissions here | Mind |
|---|---|---|---|---|
| Claude Code | `claude -p` with `--input-format stream-json --output-format stream-json --verbose --include-partial-messages`, `--resume` | yes, word by word | `--permission-prompt-tool`, a tool of ours. Without one, `-p` refuses what needs a yes (`code.claude.com/docs/en/headless`) | `--bare` "will become the default for `-p`" and doesn't use your plan. And without it, `-p` runs a project's hooks and tool servers without asking whether you trust the folder |
| Codex | `codex app-server` over standard input and output (`developers.openai.com/codex/app-server`) | `thread/start`, `turn/start`, `turn/steer`, `item/agentMessage/delta` | `item/commandExecution/requestApproval`, `item/fileChange/requestApproval` | The command's own page says it may change without notice. It prints its message types for the installed version (`generate-json-schema`) |
| Antigravity | `agy acp --process-per-session` (`antigravity.google/docs/ide/extensions/acp`) | ACP version 1 | `session/request_permission`: Allow, Deny | Google's FAQ (`antigravity.google/docs/faq`) and section 6 of its terms (`antigravity.google/terms`, read on 2026-12-28) say in plain words that running the unchanged program without a window, calling it as a tool or subagent from another harness too, is permitted. Not permitted: using its sign-in in another program, using it as a mere way to the model for somebody else's agent loop, or sharing one account among several people. It keeps one Google sign-in for the whole Mac (its issue 1610 is open), so **one account only** |
| GLM | Claude Code with an account folder of its own (1b, Task 16) | as Claude | as Claude | Its plan is only for tools on its maker's list. Claude Code is on it; what a window around it means, the page doesn't say (`docs.z.ai/devpack/faq`) |
| Others with ACP | the same code as Antigravity | yes | yes | When you ask for one |

**Sign-in.** Anthropic lets no other app offer its login or pass on tokens, and allows a person to sign in to the unmodified program with their own plan (`code.claude.com/docs/en/legal-and-compliance`). The same page sends developers who build on the Agent SDK to paid keys. That is why the Claude adapter for ACP isn't used. Use by `claude -p` counts toward the plan (`support.claude.com`, "Use the Claude Agent SDK with your Claude plan").

**Limits.** A reset for Claude is pressed in the Claude app, on the web or on the phone, and counts here too, since the limits are shared (`support.claude.com`, "What is a limit reset?"). **New for Codex:** its app-server tells how many resets you have, and can use one (`account/rateLimitResetCredit/consume`). So here Nonlinear could press that button for you, always after a yes, because it uses one up.

### What it won't do
- No debugger (stopping a program line by line), no extensions, no themes from VS Code, no remote machines. "Open in…" is for those.
- It can't show what an agent *thinks* in the Claude app, only what it changes. Talk with such a session stays there.
- By itself it commits, pushes and merges nothing outside of goals. Agents do that, or you in the terminal.
- Nothing from the terminal is saved or shown to agents, unless you press "Send to the issue".
- At first it doesn't change to another of your accounts by itself when an allowance is used up (another allowance on the same account for another model keeps working without moving). "Move them by itself" is a choice at each company's accounts, with its sentence ([More AI programs](2026-12-27-more-ai-programs.md)). Only between two accounts that signed in with ChatGPT isn't it there, for the reason that stands in that plan.
- On the phone: no terminal, no Run, no editing. They aren't built here. What a phone may do is set at each phone (stage 2), and a terminal there would be a task of its own.

### What can be set

The first choice is in bold. Rights are in sight, on or off; the rest is folded under "More options".

| Setting | Choices | What can go wrong | Where, and which task |
|---|---|---|---|
| Write in the main copy too | **No** / Yes, for each repository | "You and an agent can then be in each other's way, and nothing keeps the change apart from finished work." | Team, GitHub, at the repository, folded. Task 9: "Save" compares before it writes there too |
| Files that Nonlinear hides | **Our names, with yours beside them.** Each can be taken out, for each repository | "What is in there stands on your screen then. A model only gets it if you say that too." | A repository's page, in the part "Secret files", its list folded. Task 3 |
| May models get such a file? | **No** / this one, once / those that I took out | "Its words go to that model's company." | "Secret files", in sight. Task 3; 9c asks it |
| The running app may be at | **This Mac's own address** / another address that I type | "Whatever answers there runs in a window of Nonlinear, without any key." | At the Run command, folded. Task 12 |
| How long a command may run without a word | **No end** / a time | | At the command, folded. Task 12 |

"Show it anyway" at a hidden file counts until the file is closed, and is saved nowhere.

**"Secret files" is one part of a repository's page.** It has the three settings about such files below one another, each with its sentence, so that none says something behind another's back: "May models get such a file?" with the list of names (here), "What the tests need" (9h, Task 22) and "Keep the files as they were before each turn" (9i, Task 2). Whichever of the three tasks is built first makes the part.

## What only the owner can decide
1. **The drawings** (Task 1), as for every screen. Nothing is built before your yes.
2. **A terminal in Nonlinear at all.** You said yes to the idea. *I recommend a second yes,* after you have read the threat model (Task 2) and what a fresh agent found when it attacked it (Task 14). *If you say nothing:* 11a works, and after the attack the editor too; the terminal in the pane stays switched off. Nothing of 11b is used on your real projects before that attack. Agents inside (stage 12, Task 16) need a yes of their own.
3. **Code that leaves the Mac.** *On the phone:* sealed, so nobody on the way can read it. *I recommend yes, only for changes you open there, and off for each repository until you turn it on.* *In backups:* versions of files you saved, drafts, and the lines a note is about go into them, so also into your second folder off the Mac. *I recommend that too, because it is what makes "nothing lost" true.* *If you say nothing:* the phone shows only names of files and your notes, and the backups hold the versions.
4. **Your plan and Anthropic's wording.** Its page says that plans assume "ordinary, individual usage", and has rules for products that run Claude Code. You use your own plan, with the unmodified program, on your own Mac, and I read that as allowed. I'm not a lawyer. *I recommend going on, and asking Anthropic before others use Nonlinear with their plans.* *If you say nothing:* that.
5. **A reset for Codex by a button here.** *I recommend yes, with a question each time.* *If you say nothing:* Nonlinear only shows how many you have. (Section 1.6 of the design says that it can't press the button. For Codex that is no longer so.)
6. **Answering on GitHub in your name (11d).** Stage 3 only reads. *I recommend yes, collected and after one question.* *If you say nothing:* threads are shown, with a link.

11a starts nothing and costs nothing; 11c uses your plans, as the chat of 6a does.

## What other stages have to settle before 11c
| Stage | What | Why |
|---|---|---|
| 6a | What a message typed in the window may set off without a further press. *My proposal:* agents start in their asking mode, and only the pane can loosen it | Else the window's key would again be a way to run commands |
| 6a | Where conversations are kept, searched and backed up, and the runner that carries one on | 11c shows them, and must not build a second store |
| 6a | The trial of a real usage reset, and what replaces plain `-p` once `--bare` is its default. No page names a switch for that | Without it, no Claude inside |
| 1b and 5 | Usage left for each account (1b), "Resting", "Pause new claims" (5); how a room's message gets into a running conversation | Shown at each conversation; one way in, not two |
| 1b | **Which session holds an issue:** `AgentWork.held_by`, issue and session. In 1b's plan (Task 16) since 2026-12-26 | So that a conversation knows its issue. See stage 12, Task 14 |

## Global Constraints
Those of 1b, 3 and 8, and:
- **There are two trusted doors, and no third.** *The Mac's own window,* with one method for a secret, `Desk::ask_secret` (the plan for API keys, Task 5), and one for a yes or no, `Desk::ask` (Task 9 here); whoever needs one first builds it as it is written there. *The pane,* for all that is longer: what an agent asks, a goal's yes, a rule with its words. What it gives goes through `Inside`, and what makes something freer through the one `Inside::freer`: Task 11 here or 12b makes it, whichever is first, and stage 13's settings use it. Each thing that the pane allows has a switch of its own, off until its own attack is done and the owner said yes: `pane.terminal` (Task 11 here), `pane.agents` (12b), `pane.wake` (stage 5, Task 15), and `pane.web` and `pane.own_app` ([Watching agents](2026-12-29-watching-agents.md), Tasks 4 and 6).
- **Whatever starts a program is a command of the app, for the page `pane` only.** It is never an `Op`, `OwnerOp`, `WindowOp` or `PhoneOp`. A test goes through all four lists. The exceptions are `open_tool` (9h, Task 19), which hands over a folder or an issue and names the tool only by its number; the small helper without tools (`Op::AskHelper`, 12's Task 15b); the picker for a recording of the screen (9d); the worker of an add-on, which runs in its own fence (14); and the entries for a phone at the level "Also allow and start agents" (stage 2, "What can be set"). Waking somebody's agent is none of them: it goes through the pane (stage 5, Task 15).
- **No limit of our own stops the owner** (design 2.1, rule 12). The settings stand under "What can be set", and the task named there tests each choice beside the tests that it lists.
- **Every path goes through the fence,** a type that only the core can make. No function takes a bare path of a repository. The fence is what reads the settings about hidden files and the main copy. So whatever goes through Nonlinear keeps to them: a page, a note, a search, a call of an agent. A terminal, and an agent that runs commands outside of a sandbox, can read what you can; no fence of ours reaches there (point 5 above).
- **Our own page's policy gets no looser.** CodeMirror makes a `<style>` in a normal page, which 1b's `style-src 'self'` stops. In a shadow root (a sealed part of a page) it hands over its styles in another way (`adoptedStyleSheets`, by `style-mod`'s source), which the policy should allow; Task 1 tries it. So the editor lives in one. xterm.js always makes a `<style>`; the pane has its own policy for that.
- **Oldest git:** 2.36, as in stage 3. Every call has `GIT_OPTIONAL_LOCKS=0`, `--no-ext-diff`, `--no-textconv` and `-c core.fsmonitor=false`: that setting can name a program, and git would run it.
- **No downloads.** A language server or an agent's program that isn't there is said, with its maker's page. **No text of the terminal** in the database, the logs or a backup.
- New pinned versions, read 2026-12-26: `@codemirror/state` 6.7.6, `view` 6.44.5, `merge` 6.13.0, `lsp-client` 6.3.2, `language` 6.13.1, `language-data` 6.5.2, `search` 6.7.3, `autocomplete` 6.20.4, `@xterm/xterm` 6.0.0, `addon-fit` 0.11.0, `addon-web-links` 0.12.0, `addon-search` 0.16.0, portable-pty `0.9.0`, `grep` 0.4.2, `ignore` 0.4.35 (MIT, or MIT by choice); rustix `1.1.7` (MIT by choice), `@tauri-apps/api` 2.13.0 (MIT by choice); similar `3.3.0`, agent-client-protocol `5.10.0` (Apache-2.0).

## Review Focus
1. **The owner and an agent save the same file at the same moment, 1,000 times.** Every line of both is in the file or in front of the owner. Pinned in Tasks 9 and 14.
2. **A taken-over page, a stolen key, a hostile app beside the code, and a hostile program that prints into the terminal.** The first three start no program directly and read no password file; a file they save is seen, kept as a version and undone. What the last one prints is shown and does nothing else. Pinned in Tasks 2, 11, 12 and 14.
3. **A note after its lines were moved, changed, doubled, removed, or the file renamed.** It is never on the wrong lines without saying so. Pinned in Task 3.
4. **A repository with 50,000 files, a build that writes 10,000 files, a `git checkout` of another branch.** The window stays quick, and no claim waits. Pinned in Task 4.
5. **The worktree disappears** (stage 3's cleanup, a pulled disk) with a draft, a running program and open notes in it. Pinned in Tasks 4, 9 and 11.

## File Structure
```
crates/core/src/code/   fence.rs lines.rs saves.rs drafts.rs commands.rs;  migrations/ NNNN_code.sql;  crates/wire/src/code.rs
crates/server/src/code/ git.rs look.rs live.rs save.rs find.rs servers.rs review.rs
crates/server/src/inside.rs   struct Inside: what only the app's own process can call. It has no address
crates/server/src/talk/ comes with stage 12
crates/app/src/         pane.rs terminal.rs runs.rs, and web_view.rs of Watching agents;  capabilities/pane.json;  build.rs
crates/non/src/         notes.rs grows (stage 8)
web/pane/               the pane's page, built by itself: xterm.js and buttons, nothing else
web/src/screens/code/   Code.tsx Files.tsx Changes.tsx Editor.tsx Both.tsx Find.tsx Review.tsx editor.ts
docs/notes/             stage-11-trial.md stage-11-threats.md stage-11-results.md
```

## What can run side by side
```
1 drawings, trial ─┬─ 3 fence, notes ─┬─ 4 what changed ─ 6 the Code screen ─┬─ 7 prove 11a ─ 8 the phone (after stage 2)
2 threat model ────┘                  └─ 5 non ──────────────────────────────┘
                     9 saving ─ 10 editor ───────────┐
                    11 pane, terminal ─ 12 Run, app ─┼─ 14 attack and prove 11b      13 search: any time after 4
── after 4 and stage 12, second part ── 15 a chat beside the code
                    19 language servers (after 9 and 11) · 20 review (after 6 and 9)      these two don't wait for 11c
```

Lane G in `README.md`. 11a needs stages 1b and 3. If stage 8's Task 3 isn't merged by then, its `notes.rs`, `NNNN_notes.sql` and `parts/notes/` are built first, exactly as that plan says and as a pull request of their own; whoever comes second uses them. One builder for 3, 4, 5, 9, 13, one for 6 and 10, one for 11 and 12.

# 11a: watching

### Task 1: Correct this plan, draw it, and try what nobody documents
**Files:** Modify: this plan, `docs/mockups/*.py`, `docs/mockups/project/`. Create: `docs/notes/stage-11-trial.md`. Trial code stays in the scratch folder.
- [ ] **Step 1: Read this plan against the code as it is by then, and correct it.** Also against the plans of stages 3, 5, 6 and 8, and read each provider's page in the table above again.
- [ ] **Step 2: Draw,** in Fleece light and dark, at 1440 × 900 and 960 × 640: the Code tab with one file and nothing else open; an agent writing; a note in each state; a folded file, a hidden one, the main copy; the editor, joined changes, "you both changed this", "your lines are gone"; the pane closed, starting, running, asking twice; the app beside; search; four conversations beside each other, each with its issues and pull requests; "Allow?"; a review; on the phone: changes and notes. **Rule for the drawing:** hold it beside Linear's own calm. If a picture has more than three areas and the pane, it is wrong.
- [ ] **Step 3 (owner):** Look at them. Nothing is built before the yes to its drawing.

**One line in the approved drawings changes when they are built (2026-12-29).** The list of files (`filelist` in `workbench.py`: `Code` and all others that show it) and `CodeMain` say ".env may hold passwords. It is never shown." The line will be ".env may hold passwords.", with "Show it anyway" at its right. The drawings stay as they are.

- [ ] **Step 4: The trial:**

| Question (the documentation doesn't say) | If it doesn't work |
|---|---|
| Two views in one window (`add_child`): sizes, focus, VoiceOver, full screen, `⌘`-keys, sleep, a second window. Is the upper one always above? | The pane and the app are windows of their own |
| Is a command of the app refused to our page and to the running app, also from a frame in them, when only `pane` is in `capabilities/`, and `AppManifest::commands` lists them (`v2.tauri.app/security/capabilities`)? | No terminal. Tell the owner |
| CodeMirror in a shadow root under 1b's policy, with VoiceOver, in the app and in Playwright. xterm.js under the pane's policy | A one-time word in the policy (`nonce`), which CodeMirror supports as `EditorView.cspNonce`. The pane without colors of its own |
| CodeMirror's comparison with 20,000 lines and 3,000 changes: open under 300 ms, scroll without a frame over 32 ms? | A lower limit |
| portable-pty 0.9 with today's Rust and macOS: size, `Ctrl-C`, `vim`, a program that ends, 100 MB of output, 200 starts without a file left open | A small one on rustix, after asking the owner |
| Whose name does the Mac show when a program in the terminal wants Documents or the camera? | Say so in the pane |
| `renameat_with(EXCHANGE)` (rustix; on a Mac `renameatx_np`) on APFS, on an outside disk with exFAT and on a network folder | There: compare right before the change, and say that this disk can't do more |
| The running app's view: tried once, in Task 1b of [Watching agents](2026-12-29-watching-agents.md), with storage, camera, downloads, `alert`, new windows and WebRTC | As that plan says for each |
 **Step 5: Commit.** `git commit -m "docs: draw the workbench and write down what its trial showed"`

### Task 2: The threat model, before any of it is built
**Files:** Create: `docs/notes/stage-11-threats.md`
- [ ] **Step 1: Finish the draft above,** one page for the owner and the rest for builders: what is worth protecting (the Mac, password files, the owner's yes, sign-ins), every way in, what stops it, what stays open. Each line names the test that holds it.
- [ ] **Step 2: Look at 1b's doors again,** because they were made before there was a terminal. 1b's plan was changed for this on 2026-12-26 (Task 6): `Desk::sign_in` knows only fixed commands, and `Desk::open_file` opens nothing that would run. Try both for real: a `.command`, an `.app` in a zip, a `.terminal`, a `.pkg`, and whatever kind has been added to the Mac since. `hooks::add` writes only the text that `non hooks show` prints. New ones of this stage: `open_tool`, `ask`, `show_pane`, and `show_web` of [Watching agents](2026-12-29-watching-agents.md).
- [ ] **Step 3: Read by an agent that didn't write it,** who names three attacks that are missing. **Step 4 (owner):** read the first page. **Step 5: Commit.** `git commit -m "docs: say who could attack the workbench and what stops them"`

### Task 3: Core: the fence, and notes that stay on their lines
**Files:** Create: `crates/core/src/code/{fence,lines}.rs`, `crates/wire/src/code.rs`. Modify: `notes.rs`, `brief_parts.rs`, `search.rs`. Test: `crates/core/tests/{fence,line_notes}.rs`, `code/lines_tests.rs`
**Interfaces — Consumes:** `clones` and `claims.folder` (stage 3); `PinnedTo`, `Found`, `NewNote`, `notes`, `answer_note`, `settle_note` (stage 8). **Produces:**
```rust
pub enum For { Look, Write, OwnerLooksAnyway, OwnerWritesAnyway }   pub struct Fenced { /* private */ }                     // only `fence` makes one; every function that opens a file takes one
pub enum Not { OtherFolder, MainCopy, Hidden, StartsPrograms, Outside, Git, Link }      // Hidden: usually holds passwords
impl Store { pub fn fence(&self, folder: &Path, path: &str, what: For) -> Result<Fenced, Not>; }
pub fn holds_passwords(path: &str, first: &[u8], hides: &Hides) -> bool;   pub fn starts_programs(path: &str) -> bool;      // both pure
PinnedTo::Lines { /* added to stage 8's PinnedTo */ repo: Option<String>, clone: i64, branch: String, path: String, side: Side, from: u32, to: u32, quote: Quote, seen: Option<Quote>, commit: String }
pub enum Side { Before, Now }   pub struct Quote { pub lines: String, pub above: String, pub below: String }   // three lines each; `lines` at most 200
pub fn find_lines(first: &Quote, seen: Option<&Quote>, text: &str, near: u32) -> (Option<(u32, u32)>, Found);      // pure
impl Store { pub fn lines_moved(&self, clone: i64, branch: &str, path: &str, now: Option<&str>, renamed_to: Option<&str>) -> Result<Vec<i64>, CoreError>; }
```

**Hidden:** `.env` and `.env.*` except `.example`, `.sample`, `.template`; `*.pem *.key *.p12 *.pfx *.jks *.keystore *.kdbx *.tfstate*`; `id_rsa* id_ecdsa* id_ed25519*`; `.npmrc .netrc .pypirc .git-credentials credentials credentials.json secrets.* service-account*.json`; anything under `.ssh .aws .gnupg`; any file with `PRIVATE KEY-----` in its first 4 KB. The owner can add names for a repository, and take any of these away (`holds_passwords` gets the list that counts there). **Starts programs:** `.claude/ .codex/ .agents/ .gemini/ .cursor/ .vscode/ .husky/ .githooks/`, `.mcp.json .envrc .gitattributes .gitmodules lefthook.yml .pre-commit-config.yaml`.

**Finding lines again.** The first rule that fits wins. (1) The quoted lines stand in the text once: *sure*. (2) Several times: the place where the most of the lines above and below fit, then the nearest to the old one; *sure* if all six fit, else *guess*. (3) Not at all: the piece, between half and twice as long, that is most like it by `similar`'s ratio, at least 0.6: *guess*. (4) Else *lost*. It begins with the note's **first** words each time and tries the last seen ones only if those give *lost*, so small errors never add up.

- [ ] **Step 1: Write the failing tests:**
```rust
only_folders_of_added_repositories_open()        // another folder, `..`, an absolute path, a link that leads out, a link put there after the check
the_main_copy_can_be_looked_at_and_not_written() // also through a second path to it; with "Yes" for this repository it can, and in another one still not
nothing_under_git_opens()                        // `.git` as folder and as file, `.GIT`, and with an accent that the Mac folds away
password_files_open_for_nobody_but_the_owner_after_show_it_anyway()     // table of 60 names, in subfolders, in capitals; and a key inside `notes.txt`. The two "Anyway" can only be made for the owner's window and that one file, and end when it is closed; `Look` and `Write` are refused for all, the owner too
a_name_that_the_owner_took_out_opens_and_no_other() // for this repository only; a name added there hides at once; a model gets it only with the second yes
the_example_file_is_shown()   a_file_that_starts_programs_says_so()
a_note_stays_on_its_lines()                      // table of 40 pairs of texts: moved, lines added above, reworded, doubled, removed, brought back
a_doubled_function_isnt_taken_for_sure()   a_lost_note_shows_its_old_lines_and_is_found_when_they_return()
ten_small_rewordings_never_wander_off()          // the answer is right or `guess`, never `sure` at a wrong place
a_note_goes_with_a_renamed_file()                // and with the branch into another worktree
a_note_on_a_removed_line_stays_on_the_old_side()   a_note_on_a_password_file_is_refused()
a_brief_quotes_the_lines_with_the_note()         // file, lines, the words as somebody's words; at most 20 lines each
```
- [ ] **Step 2: Run them.** `cargo test -p nonlinear-core --test fence --test line_notes`. Expected: they don't compile. **Step 3: Implement.** The fence opens the file without following links and then asks the Mac for the true path of what it opened (`rustix::fs::getpath`), so a link that is swapped in between gains nothing. `pin_ref` is `<clone>:<branch>:<path>`. `repo` is the repository as GitHub names it, so somebody else who has it can place the note (9f). **Step 4: Run them.** Expected: 6 and 8 passed. **Step 5: Commit.** `git commit -m "core: fence off the files, and keep notes on their lines"`

**As the notes were built (2026-12-31).** Where this differs from what stands above, this counts:
- There is no new table. A note on lines is a row of `notes` with `pin_kind` `lines`, and `pin_ref` is the number of the issue's row, because that column takes only numbers. Folder, path, side, lines and quote are in `pin`: `PinnedTo::Lines(CodeSpot)`.
- Where the lines are now is saved nowhere. `find_lines` in `crates/core/src/code/lines.rs` works it out from the first words each time somebody reads: `find_all` for lists of notes, `in_file` for the open file. So there is no `lines_moved`, and the history isn't filled with moves. `seen` is saved only when the owner says that a place is right (`OwnerOp::PlaceNote`, `note.place`).
- Two rules of `find_lines` are stricter: lines that stand once are sure only if they have 20 letters or the same neighbors, because a lone bracket can be another one. Lines between the same neighbors as before are a guess, and none between them means lost.
- Two places that are equally good are always a guess, also if one of them stands where the note was. `NoteView::now` has the guessed lines, and "Yes" sends exactly those back.
- A note opens wherever its file went: under its lines, at the top of its file, or above the empty page (`loose` in `use-notes.tsx`).
- A note is shown in its own work folder. If that has gone, in the newest one that is there.
- The brief and the notice give the lines as of when the note was written. `non notes --issue` reads the disk.
- Whoever has the issue now hears of its open notes, besides whom a note was written for. Someone who had it before doesn't, while somebody else has it.
- Notes aren't in the search. Neither are those on a canvas.

### Task 4: Server: what changed, live
**Files:** Create: `crates/server/src/code/{git,look,live}.rs`. Modify: `watch.rs`, `call.rs`. Test: `crates/server/tests/code.rs`, in throwaway repositories
**Interfaces — Consumes:** 1a's `watch.rs`, stage 3's `worktrees/git.rs` (one way to call git; `code/git.rs` only adds commands). **Produces:** `WindowOp::{CodeFolders, CodeLook, CodeFile, CodeTree}`; live, `GET /v1/folders/<n>/live`, `text/event-stream` as in 1b, with names of files and a number, never contents; and
```rust
pub struct CodeFolder { pub n: u32, pub path: PathBuf, pub branch: Option<String>, pub main_copy: bool, pub crew: Vec<String>, pub gone: bool }
pub enum Against { Start, LastCommit }                                         // Start: where the branch left the main branch
pub struct Look { pub folder: u32, pub files: Vec<Changed>, pub more: u32, pub took_ms: u32, pub at: Ms, pub cut: Option<String> }
pub struct Changed { pub path: String, pub was: Option<String>, pub how: How, pub lines: Option<(u32, u32)>, pub in_git: bool, pub kind: Kind, pub notes: u32 }
pub enum How { New, Changed, Gone, Renamed, Unfinished }   pub enum Kind { Text, Generated, Picture, Other, Hidden, Big(u64) }   // Unfinished: in a merge
pub struct Two { pub before: Option<String>, pub now: Option<String>, pub sha: String, pub ends: Ends, pub cut: bool }   // Ends: how lines end, the last one too, and a byte-order mark
pub fn follow(&self, folder: u32) -> Following;                                // the watch runs while one exists
```
**As it was built (2026-12-30).** Where this differs from what stands above and below, this counts:
- The code is in `crates/core/src/code.rs` (which folders an issue has, and `Fenced`, the only way to a file), `crates/server/src/code.rs`, `code/live.rs` and `git.rs`. There is no table.
- A folder has a word instead of a number: the SHA-256 of its path. So the window never names a path. `CodeFile` takes `was` to narrow the disk check. The server always compares the whole index so that a missing or outdated name can’t reveal a password file. Linked worktrees must point back to the same folder.
- `git diff` against the disk can start a clean filter that the repository names. So git compares only what it has saved (`--cached`), and `Git::unstaged` compares the disk in an empty repository of its own, with a copy of the index and no settings.
- "Start" is the newest point that the work shares with `main`, `master` and GitHub's copies of them, taken together. On this Mac `main` is often older than what the work began from.
- A commit in a worktree changes nothing in its folder. So the place where git keeps that worktree is watched too. The watch remembers ignored folders between comparisons. Both versions of an open file have the same preview limits.
- The counts of lines are only at the open file. For all files, git would have to read them through the filters.
- Generated files are folded once they are open, and the list doesn't say it beforehand.
- The list says when each file was written. "Follow along" opens the one that was written last.

- [ ] **Step 1: Write the failing tests:**
```rust
a_saved_file_shows_within_a_second()                 // real files, 100 times, the slowest is printed
everything_since_the_branch_began_is_shown()         // committed, staged, changed, new; renamed with small changes; a branch with a merge from main
without_a_main_branch_or_github_it_compares_with_the_first_commit_it_can()   // and says with what
ignored_files_never_show()                           // 10,000 files into `target/`: no look at all
a_slow_repository_is_looked_at_less()                // a git that takes 2 s: at most one look in 8 s
fifty_thousand_files_dont_slow_a_claim()             // within 20 ms, as in 1b
a_lost_event_brings_a_fresh_look()                   // notify's `need_rescan`
another_branch_is_one_change_not_two_thousand()      // checkout: one look, the list says so
generated_files_are_known()                          // the mark, lock files, first-line marks, one line of 1 MB
a_password_file_is_a_name_and_nothing_else()         // a marker word in 12 of them: in no reply, no stream, no log
looking_changes_nothing()                            // every file, time and lock in the repository as before; a commit by an agent meanwhile succeeds
no_program_of_the_repository_runs()                  // `core.fsmonitor`, an outside diff, textconv, a pager, an alias: each would write a file
a_text_in_another_encoding_is_shown_as_other()   a_folder_that_goes_away_says_so()   // and the notes stay
nobody_looks_nobody_watches()                        // after the last window closed, only 1a's own watch is left
```
- [ ] **Step 2: Run them.** Expected: failures. **Step 3: Implement.** Names and counts by `git diff --merge-base <main> -M -z` with `--raw` and with `--numstat`, new files by `git ls-files --others --exclude-standard -z`, old texts by one `git cat-file --batch` for each open folder. Text up to 1 MB or 20,000 lines is compared; above that, its first part is shown. A git that takes over 10 seconds is stopped, and the window says what was left out. After each look, `lines_moved` runs for files with open notes.
- [ ] **Step 4: Run them.** Expected: 15 passed. **Step 5: Commit.** `git commit -m "server: show what changed in a worktree while it happens"`

### Task 5: `non` and MCP: notes on lines
**Files:** Modify: `crates/non/src/{args,notes,mcp}.rs`, `help.txt`. Test: `crates/non/tests/line_notes.rs`
- [ ] **Step 1: Write the failing tests:** `non notes` lists notes on code with file, lines, how sure, the quoted lines and the thread; `non note 4 "…" --did` answers with the newest commit of the worktree as `change_ref`; `non note new --file src/a.rs:40-42 "…"` writes one, for the owner or `--for agent-b`; `non notes --file src/a.rs`; `non wait` ends when one comes; the words around it are quoted, and a note by an agent is never told as the owner's; the last line of a reply says "1 note on src/a.rs, lines 40 to 42"; a note reaches whoever has the issue now, not who had it; the MCP tools `notes` and `note` take the same fields, and there is no new tool.
- [ ] **Step 2: Implement, run, commit.** `git commit -m "non: tell agents about notes on lines and let them answer"`

**As it was built (2026-12-31).** `non notes --issue ABC-12`, `non note 4 "…" --did` and `non note new --issue ABC-12 --file src/a.rs:40-42 "…"`. An answer names no commit: most changes aren't committed yet when an agent answers, and an older commit would say something wrong. The window compares the quoted lines with those that are there now. Missing: `--for` on a new note, and `non notes --file`.

### Task 6: Web: the Code screen

“Looks right to me” and “Something is odd…” add an issue comment naming the version shown. Tell the agent now if working, otherwise at the beginning of its next turn. The little “i” explains that neither reply approves the work.

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 2 shows here what each turn of a chat changed, with each file as it was, and its Task 27, Step 3, adds "Agents may still read it" at a hidden password file.*

**Files:** Create: `web/src/screens/code/{Code,Files,Changes}.tsx`, `editor.ts` (the only file that calls CodeMirror). Modify: `screens/issue/`, `keys.ts` (`⌘S` and `⌘P` go out of `taken` with the tasks that answer them, 10 and 13). Test: `web/tests/code.spec.ts`
**Interfaces — Consumes:** `web/src/parts/notes/` (stage 8), `<AgentWork>` (1b). **Produces:** `openText(root: ShadowRoot, two: Two, how: { side: "one" | "two", readOnly: boolean }): Shown`, used by 10, 20 and the phone; the entries for a folder in the list of tools of 9h's Task 19, and its call `Desk::open_tool`: an editor is an app that the owner picked in a window of the Mac. Whichever of the two tasks comes first makes the list and the call as they are written there.
**As it was built (2026-12-30).** CodeMirror isn’t in the page yet. `compare.ts` compares lines with `diff`. `changes.tsx` colors the displayed lines in small pieces using the drawing’s rules. The file list has a search field. In small windows the file picker shows the position and “Follow along” stays available. `openText` and the shadow root come with the editor (Task 10). `compare.ts` gives each line a name that it keeps, and `stays.ts` keeps the place of whoever reads. "Open in…" asks for the app in the Mac's own window each time, until 9h's list of tools is there. See `gallery.html?only=code&show=text` and `gallery.html?only=code&show=gone`.
- Notes (2026-12-31): `notes.tsx` draws them and asks for nothing, `use-notes.tsx` has the store. Marking is the same part as in the sidebar, in `changes.tsx`. The list of notes takes the place of the list of files, as drawn. A new note is a draft of the issue. The sidebar beside a chat shows no notes yet. See `gallery.html?only=code&show=writes` and `show=notes`.
- “What this does” comes from a comment by an agent who worked in the folder, as shown in the guide for agents. For an issue with one folder the opening paragraph of the agent’s resolution can also describe the work. No model is asked.
- Activity is an estimate from the current claim and file times. The marker shows the last new or changed line between two saves the page saw. Git supplies neither a live caret nor the identity of the person typing. Changes by turn belong to 9i, Task 2.

- [ ] **Step 1: Write the failing tests:** an agent's saved file changes on the screen within a second, and my place stays; only the list and one file are open at first, and what I closed stays closed; two thousand changed files scroll without a frame over 32 ms; a generated file is folded, a hidden one says why, a picture shows both versions; lines are marked with the mouse and with the keyboard, and N writes a note there; a note moves with its lines, a guess has a question mark, a lost one is at the top with its old lines; letters that nobody can see are shown (right-to-left marks, zero-width: CodeMirror's `highlightSpecialChars`); a file with HTML, a script or a link in it is text and nothing else; the main copy says why nothing can be written there; a password file says why it is closed, and "Show it anyway" opens it to be read; a worktree that went away keeps what was on the screen, with the time; two agents on one issue: a switch, and each folder says whose it is; "Open in…" hands over the folder (our page names no program).
- [ ] **Step 2: Implement** as drawn. A live file is changed by its differences, not loaded anew, so the place and the selection stay. One column by default, two at over 1,200 pixels if chosen. **Step 3: Commit.** `git commit -m "web: show an issue's files and changes, live, with notes on lines"`

### Task 6b: A sidebar with tabs beside a chat

A sent code quote keeps the original excerpt, issue and folder. Use Task 3’s line matching when the file changes or moves. If the lines have changed or left the diff, say "These lines have changed since" beside the original and show the current file alongside (`QuoteGone`). If the file or working copy is gone, explain why the original is all that remains.

*(Added on 2026-12-30, asked for by the owner: follow along in the changes and talk to the AIs at the same time, "similar to claude code, where you can have a sidebar with tabs on it, and each tab can be a different diff, or it can show background tasks, or files".)*

**Waits for:** 6, 5/5. What is in the background comes from `watching/7`. **Files:** Create: `web/src/parts/side-tabs/*`, `web/src/gallery/side-tabs-samples.tsx`. Modify: `web/src/screens/{code,rooms,chats,crew,project}/`, `web/src/icons/icons.ts`, `web/src/keys.ts`, `web/src/gallery/{rooms,chats}.tsx`, `web/guide/articles/`. Test: `web/src/parts/side-tabs/side-tabs.test.ts`, `web/tests/chat-sidebar.spec.ts`.

This is the one panel beside a chat: the parts that "Watching agents" and stage 12 draw there (issues and pull requests, helpers, commands, the browser) are tabs of it.
- [ ] **Step 1: The sidebar.** One button and one key open and close it. Its edge is dragged, by keyboard too. Tabs can be opened with "+", put in another order, closed, and opened again; more than fit go into a list. Which tabs, their order, the one in front and the width are kept for each chat. In the smallest window it takes the place of the talk, and what is typed stays.
- [ ] **Step 2: What a tab can be:** all changes of an issue; one changed file; a file that is attached to an issue; who is here, with an agent's issues and pull requests; background tasks. Later the browser, a canvas, a page, the terminal: a new kind is one entry in one list.
- [ ] **Step 3: Which changes:** in an issue's room that issue; with an agent the issue it works on now, and the tab goes along when it takes the next one, unless it was pinned; in a chat with an account or a model the owner picks. Several tabs can show several issues or files.
- [ ] **Step 4: Talk about it:** marked lines or a whole file go into the text box as a quote, with the file's name and line numbers. A file that may hold passwords is never quoted without a question. Neither side takes the other's place, selection or focus when something new comes.
- [ ] Check the gallery in both themes and at 960×640, including restoring tabs and keeping drafts.
- [ ] **Step 5: Commit.** `git commit -m "web: a sidebar with tabs beside each chat"`

### Task 7: Prove 11a
- [ ] **Step 1:** A real session in the Claude app and one in Codex work on two issues for an hour. The owner watches both and writes five notes. Each is answered at the right lines. **Step 2:** The largest repository on this Mac, a full build, a checkout: measured, against Review Focus 4. **Step 3:** The marker word of Task 4 in every kind of password file, looked for in every reply, the database, the logs, a brief and a backup. **Step 4:** Keyboard alone, VoiceOver, Lexend at 960 × 640. **Step 5 (owner):** use it for a day. **Step 6:** set the parity row "Reading and reviewing changes" to "read: done, review: 11d". **Commit.** `git commit -m "docs: record what watching agents proved"`

### Task 8: On the phone (after stage 2, and decision 3)
**Files:** Modify: `crates/wire/src/phone.rs`, `phone_copy.rs`, `phone_mail.rs`. Create: `web/src/phone/Code.tsx`. Test: `crates/core/tests/phone_code.rs`, `web/tests/phone-code.spec.ts`
**Interfaces — Produces:** `PhoneOp::{AddNote, AnswerNote, SettleNote}`; `Want::Changes { issue }` and `Want::File { issue, path }`, answered through stage 2's door for files up to 6 MB; a column `clones.on_phone`, 0 at first.
- [ ] **Step 1: Write the failing tests:** without the owner's yes for that repository, only names and counts go out; a password file, a generated file and a text over 1 MB never do, by name only; nothing of the code is in the steps and wholes that go out by themselves; a note written on the phone finds its lines, though they moved meanwhile; one written while the Mac sleeps arrives; the list of what a phone may do has no other action of this stage; long lines wrap, and a line is marked with a finger.
- [ ] **Step 2: Implement, run, commit.** `git commit -m "core, web: show changes on the phone and answer notes there"`

# 11b: working by hand

### Task 9: Saving, with nothing lost

Keep both edits first. “Ask an agent” goes to the agent on the issue or opens the shared “Who does it” picker. Keep all three manual choices throughout. Compare the proposal with the current file. Only “Save this” writes it. A further edit marks the proposal old and blocks that save. See `CodeJoinProposal`. Try a further edit and no answer.
**Files:** Create: `crates/core/src/code/{saves,drafts}.rs`, `crates/server/src/code/save.rs`, `NNNN_code.sql`. Modify: `notices.rs`, `trash.rs`, `desk.rs`. Test: `crates/server/tests/save.rs`, `crates/core/tests/code_drafts.rs`
**Interfaces — Produces:** tables `code_saves(id AUTOINCREMENT, clone_id, branch, path, before_sha, after_sha, by, at, issue_id)` and `code_drafts(folder, path, started_from, text, place, at, PRIMARY KEY(folder, path))`; `Desk::ask(&self, question: &str, yes: &str) -> bool` (the Mac's own question, from tauri-plugin-dialog; never a `WindowOp`, and the server words it, so that our page can't write what it says);
```rust
pub struct Save { pub folder: u32, pub path: String, pub from: String, pub to: String, pub ends: Ends }        // whole texts, up to 1 MB each
pub enum Saved { Done { sha: String, joined: Option<Joined> }, Both { places: Vec<Place>, now: String } }      // Both: nothing was written
pub struct Joined { pub text: String, pub theirs: Vec<(u32, u32)>, pub by: Option<String> }
pub struct Place { pub was: String, pub yours: String, pub theirs: String, pub line: u32 }
```

**The save.** (1) Read the file. If it isn't `from`, join `from`, `to` and what is there with `similar::TextMerge`; if two overlap, answer `Both`. (2) Write the text into a new file with the same rights, in a folder of ours in the worktree's own git folder (`git rev-parse --git-path nonlinear`), so that no `git add` of an agent ever takes it along. If that is on another disk: beside the file. (3) Swap the two (`renameat_with`, `EXCHANGE`), so both always exist. (4) Read what came out. If it isn't what step 1 read, somebody wrote in between: join again from there, at most 5 times, else `Both`, with their text put back. (5) Keep both texts as versions. **The old file stays for as long as a program has it open,** because what that program still writes goes there and nowhere else. `lsof`, which comes with the Mac, says who has it open; it is asked at each look and at each start. While somebody has, new text in it is joined in like any other change by an agent. Once nobody has, we open it ourselves, take its name away, and read it one last time through our own handle; if something came in at that moment, it is kept as a version and the owner is told.

- [ ] **Step 1: Write the failing tests:**
```rust
two_writers_lose_no_line()                       // the owner and a program, 1,000 rounds on one file, other lines each: every line is there
same_lines_write_nothing_and_show_both()   a_program_that_kept_the_file_open_loses_nothing()   // it writes after 1 second, after 10, after a restart of Nonlinear, and in the very moment when the old file is let go
a_write_in_the_same_instant_is_found()           // a stand-in that writes between steps 1 and 3, and between 3 and 4
cut_off_at_any_step_leaves_one_whole_file()      // 200 hard stops; what is left over is found and named at the next start
only_the_change_changes()                        // Windows line ends, no last line end, a byte-order mark, rights, extra attributes: all else byte for byte
a_full_disk_and_a_folder_without_rights_say_so() // the draft stays
lines_taken_back_are_noticed()                   // within 30 minutes of a save, by whom; and put back by one press
the_agent_hears_what_i_changed()                 // once, with file and lines, if it has a claim there
every_save_is_a_version_and_can_be_put_back()    // putting back is a save like any other
a_file_that_starts_programs_asks_the_mac_first() // `StandIn` says no: nothing written
a_password_file_asks_before_it_is_changed()      // as in stage 7: "Keep the old version", or "Keep none", and then no version, draft or backup has a word of it
a_draft_survives_everything()                    // hard stop, restart, the worktree gone: it opens, and can be saved elsewhere or copied
a_draft_is_no_event_and_no_change()              // one more exception, beside "last heard from" and usage
a_save_is_one_event_without_the_text()           // kind `code.save`
versions_leave_only_through_the_trash()
```
- [ ] **Step 2: Run them.** Expected: failures. **Step 3: Implement.** Versions use 1a's files, named by content. The page writes a draft one second after the last key, and at least every 5 seconds. Add the exception for drafts to `AGENTS.md`. **Step 4: Run them.** Expected: 16 passed. **Step 5: Commit.** `git commit -m "core, server: save code so that neither the owner nor an agent loses a line"`

### Task 10: Web: the editor

Keep both edits first. “Ask an agent” goes to the agent on the issue or opens the shared “Who does it” picker. Keep all three manual choices throughout. Compare the proposal with the current file. Only “Save this” writes it. A further edit marks the proposal old and blocks that save. See `CodeJoinProposal`. Try a further edit and no answer.
**Files:** Create: `web/src/screens/code/{Editor,Both}.tsx`. Modify: `editor.ts`. Test: `web/tests/editor.spec.ts`
- [ ] **Step 1: Write the failing tests:** what an agent writes comes in while I type, and my words and my place stay (200 rounds); you both changed this: three choices for each place, and the file is written only after the last one; undo takes back my typing and never the agent's lines (their change is marked `addToHistory: false`); ⌘S saves and says so; closing with unsaved text keeps a draft and says so; a draft is offered after a crash, with what changed since; your lines are gone: put them back; earlier versions, side by side, and back; only text that can be saved can be typed in (at first not the main copy; not another encoding; a file over 1 MB after "This can get slow"); search and replace in a file, go to line, several places at once, fold, comment out; with the keyboard alone, and Tab leaves the editor after Esc.
- [ ] **Step 2: Implement** with CodeMirror's own pieces. Languages from `@codemirror/language-data`, built into the app and loaded when needed. **Step 3: Commit.** `git commit -m "web: edit code beside an agent"`

### Task 11: App: the command pane and the terminal
If stage 12's second part is built before this, the pane is there already, for starting agents and answering them. This task then adds the terminal and the Run commands to it.

**Files:** Create: `crates/server/src/inside.rs`, `crates/app/src/{pane,terminal}.rs`, `capabilities/pane.json`, `web/pane/`. Modify: `desk.rs`, `build.rs`, `tauri.conf.json`, `menu.rs`. Test: `crates/app/src/{pane,terminal}_tests.rs`, `web/tests/pane.spec.ts` (with Tauri's `mockIPC`)
**Interfaces — Produces:** `Desk::show_pane(&self, at: Option<PaneAt>)` with `PaneAt { window, folder: u32, area: Area }`: our page can show and move the pane, no more. For the page `pane` only, as commands of the app:
```rust
pane_state() -> PaneState                       // the folder in words, the terminals, the Run commands
pane_start(what: Start) -> Result<u32, String>  // enum Start { Shell, Command(i64) }; no folder and no text in it
pane_write(id: u32, bytes: Vec<u8>)   pane_size(id: u32, cols: u16, rows: u16)   pane_seen(id: u32, bytes: u64)
pane_stop(id: u32)   pane_link(url: String)   pane_to_issue(id: u32, text: String)
```

Output goes to the page through a `tauri::ipc::Channel`. Reading pauses when 500 KB haven't been shown yet and goes on at 100 KB (xterm.js's guide, "Flow control").

- [ ] **Step 1: Write the failing tests:**
```rust
no_list_of_actions_starts_a_program()            // goes through Op, OwnerOp, WindowOp and PhoneOp by name; its list of exceptions is the one under "Global Constraints", and a new one has to be put there
only_the_pane_has_any_command()                  // reads what Tauri built from `capabilities/`
a_press_too_early_counts_for_nothing()           // 599 ms after it was shown, moved, or its text changed; decided in the app, not in the page
the_folder_comes_from_the_app()                  // and must be a worktree of an added repository; the main copy: looks, and says so
paid_keys_and_our_own_are_not_in_its_environment()   // 1a's five, and everything that begins with NONLINEAR_
a_program_goes_on_without_a_window()             // and the last 2 MB are there when the pane opens again
closing_ends_the_whole_group()                   // hang-up first, by force after 5 seconds; a child of a child too
quitting_asks_and_names_what_runs()   a_hundred_megabytes_dont_fill_the_memory()   // `yes` for 10 seconds: under 50 MB, and Ctrl-C works within 200 ms
the_worktree_goes_away_under_it()                // it says so; stage 3's cleanup sees the running program as "somebody is there"
nothing_typed_or_printed_is_written_anywhere()   // marker word: database, logs, files, backup
```
- [ ] **Step 2: Write the failing browser tests for the pane's page:** clipboard, title and size requests from a program do nothing; a hidden link shows its true address and needs `⌘`; `javascript:` and `file:` open nothing; pasting two lines asks and shows them; it says whose folder it is, always; the screen reader mode is on with VoiceOver; it has no key, no storage and calls no address.
- [ ] **Step 3: Run them, implement, run.** Expected: 11 and 7 passed. The pane's policy: `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src ipc: http://ipc.localhost`. Tauri adds its own words to `style-src`, which would switch `'unsafe-inline'` off again (`v2.tauri.app/security/csp`). `dangerousDisableAssetCspModification: ["style-src"]` stops that, but for every page that comes with the app, so for 1b's `problem.html` too; neither shows anybody's HTML. Task 1 tries it. The shell is the owner's own, as a login shell. A second window shows "The terminal is in the other window. Bring it here."
- [ ] **Step 4: The terminal stays switched off** (`pane.terminal`, which only `Inside` can set and `set_pref` refuses; the agents of 12b have a switch of their own) until Task 14 is done and the owner has said yes. **Step 5: Commit.** `git commit -m "app: add the command pane with a terminal in it"`

### Task 12: Run, Test, and the running app beside it

Send a failed test or editor remark as a note on code. Use the agent on the issue or the shared “Who does it” picker. Show the command and last 200 lines before sending and attach them to the note. Replies stay on the note. Mark it “Passed since” after a successful rerun. See `CodeSendResult`.

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 12 gives each worktree its own port numbers, and adds a note on a spot of the running app. Its view is the Browser of [Watching agents](2026-12-29-watching-agents.md), whose Task 4 builds it with its bar, so Step 2 here waits for that task and adds what belongs to an app under work. That task needs this stage's pane (Task 11) and its own gate, and nothing of the chats. Run and Test don't wait. An agent uses the app there by `non web`, once Task 14 here has attacked that too and the owner said yes (`pane.own_app`).*

**Files:** Create: `crates/core/src/code/commands.rs`, `crates/app/src/runs.rs`. Modify: `crates/app/src/web_view.rs`, `web/pane/`, `Code.tsx`, `NNNN_code.sql`. Test: `crates/app/src/{runs,web_view}_tests.rs`, `web/tests/run.spec.ts`
**Interfaces. Produces:** table `run_commands(id AUTOINCREMENT, clone_id, kind CHECK(kind IN ('run','test','other')), name, command, subfolder, last_meaning, trashed_at)`; `suggest(folder) -> Vec<Suggestion>` from `package.json` (`dev`, `start`, `test`), `Cargo.toml`, `Makefile`, `justfile`, `pyproject.toml`; the running app is shown by `Desk::show_web` of Watching agents.
- [ ] **Step 1: Write the failing tests:** a suggestion is never run, only offered; a command is written and changed only in the pane, and an `OwnerOp` that tries doesn't exist; "npm run dev" shows what stands behind it in `package.json`, and after an agent changed that line, Run asks again with old and new; a command without a folder of its own runs at the top of the worktree; Run and Test have a mark for running, passed and failed, with words, on the Code screen too; "Send to the issue" puts the last 200 lines on it as a file, after they are shown; two worktrees run at once, and the second one's taken port is said, in plain words.
- [ ] **Step 2: Write the failing tests for the view:** it opens the first address of this Mac that the program printed, after a press; at first only `http`, only `localhost`, `127.0.0.1` or `[::1]`, only that port, and never Nonlinear's; an address that the owner typed beside it, exactly that one; a page in it that goes elsewhere is stopped, and the address offered as a website of the Browser or for the owner's own one; new windows and downloads go by the rules of the Browser (one new tab at a press, a download asks); what it loads from the web comes through, except from a host under "Never open"; every address of Nonlinear's server refuses its `Origin`; it finds no key, no command of the app and no other view's storage; two worktrees' apps don't share a sign-in; "Reload", three widths (phone, tablet, all), "Open in your browser", "Forget what it stored…"; it stops with a word when the program ends. **Step 3: Implement.** The view is the one of Watching agents' Task 4, made without Tauri, with storage of its own for each copy, no script of ours in the page's own world, and in no capability. The list of what may be framed (`FRAMES` in `pages.rs`) gets no entry from it. **Step 4: Commit.** `git commit -m "app: run and test a project, and show the running app beside its code"`

### Task 13: Search over all files
This one finds text in files, for the owner. Agents get the same search, what each file makes and who uses it, and code by meaning with [Finding things](2026-12-27-finding-things.md), part B.

**Files:** Create: `crates/server/src/code/find.rs`, `web/src/screens/code/Find.tsx`. Test: `crates/server/tests/find.rs`, `web/tests/find.spec.ts`
**Interfaces — Produces:** `WindowOp::CodeFind { folder: u32, words: String, pattern: bool, case: bool, only: Option<String> }`, answered as a stream of `Hit { path, line, text, at: Vec<(u32, u32)> }`.
- [ ] **Step 1: Write the failing tests:** the first hits within 200 ms and all within 2 seconds in 50,000 files; a new search ends the old one; at most 2,000 hits, and it says so; ignored files, `.git`, files of other kinds and files over 5 MB are left out; password files are never opened (the marker word); a broken pattern is explained; a line of 1 MB is cut around the hit; by file name too (`⌘P`), with the changed ones first; each hit opens its line.
- [ ] **Step 2: Implement** with `ignore::WalkParallel`, the fence for each file, and `grep`. **Step 3: Commit.** `git commit -m "server, web: search all files of a worktree"`

### Task 14: Attack it, prove it, and ask
**Files:** Modify: `docs/notes/{stage-11-threats,stage-11-results}.md`
- [ ] **Step 1: The attack,** by a fresh agent that gets the threat model, the app and these tasks, and none of the builders' talk. On a test copy it holds in turn: the window's key; a script on our page (put in by hand); what a program prints in the terminal; the running app; an agent's key with `non web` in its own app (if that isn't built by then, `pane.own_app` stays off until Task 6 of [Watching agents](2026-12-29-watching-agents.md) has held it); a hostile repository (settings, links, names with line breaks, 1 MB lines); a phone's key. Its goal each time: start a program, read a marker in a password file, make the owner press, or change a file without that being seen. (That saved code runs when somebody builds it later is known, and doesn't count as found.) Everything it finds is mended, with a test, and attacked once more.
- [ ] **Step 2: Nothing lost:** an owner's stand-in and two real agents write in one worktree for an hour, with 50 hard stops. Every saved line is in the file, in a version, or was removed by somebody who is named. **Step 3: A long day:** three terminals, two running apps, a sleep, a pulled disk. Memory at most 1.5 times that after the first hour. **Step 4:** keyboard, VoiceOver, the smallest window.
- [ ] **Step 5 (owner):** read one page of what was tried, what was mended and what stays open. **Then decision 2.** Only a yes turns the pane on, and `pane.own_app` with it only if this attack held `non web`. **Step 6: Commit.** `git commit -m "docs: record the attack on the workbench and what it proved"`

# 11c: agents inside

The conversations themselves are built in [stage 12](2026-12-26-stage-12-chats.md), second part (12b), because the owner wants the chats early. Its Tasks 12 to 15 are what stood here as Tasks 15 to 18. "11c" in the tables above means 12b, except for this one task. It needs 11a and all of 12b, with the owner's yes to it (stage 12, Task 16), because until then the pane can't start anybody.

### Task 15: A chat beside the code

**Files:** Modify: `web/src/screens/code/Code.tsx`, `web/src/screens/chats/Work.tsx`. Test: `web/tests/chat-code.spec.ts`
*(Updated on 2026-12-28, see [One page, several plans](2026-12-28-one-page-several-plans.md): model and effort stand beside the text box in `CodeChat`, while the chat head holds only the name, the agent and what it is working on.)*
- [ ] **Step 1: Write the failing tests:** pressing an issue in a chat opens its Code tab beside the conversation instead of leaving it; the chat of whoever has the issue opens beside its code, and "New chat" there begins one in that worktree, in the pane; a marked piece of code goes along with a message, with its file and lines; the same chat stands in one place only.
- [ ] **Step 2: Implement. Step 3: Commit.** `git commit -m "web: put a chat beside the code it is about"`

# 11d: knowing the code

### Task 19: Language servers

Offer only a correction from the language helper. Preview “Change it to ‘since’” in the line, apply only to the matching version and leave the buffer unsaved. Otherwise say “The file changed. Ask again.” ⌘Z undoes the change.

Send a failed test or editor remark as a note on code. Use the agent on the issue or the shared “Who does it” picker. Show the command and last 200 lines before sending and attach them to the note. Replies stay on the note. Mark it “Passed since” after a successful rerun. See `CodeSendResult`.
**Files:** Create: `crates/server/src/code/servers.rs`. Modify: `editor.ts`, `inside.rs`, `web/pane/`. Test: `crates/server/tests/servers.rs`, `web/tests/language.spec.ts`

A language server is a program that knows a language and tells an editor about errors and places. **It comes with the project or isn't there:**

| Language | Where it is looked for | Mind |
|---|---|---|
| TypeScript, JavaScript | the project's own `typescript`, from version 7: `tsc --lsp --stdio`. Older: the project's own `typescript-language-server` | Microsoft's announcement names the server, not the command; that stands only in the project's issue 63959. Vue, Svelte, Astro and MDX still need version 6 |
| Rust | rustup's own `rust-analyzer`, started in the folder, so that it fits the project's Rust (`rust-lang.github.io/rustup`, "Proxies") | Its own page says that it runs a project's build scripts and macros, and trusts all code (`rust-analyzer.github.io/book/security.html`) |
| Python | the project's own `pyright`, in `.venv` or `node_modules` | How its server is started stands in no page I read. Try it first; else leave Python out |
| Others | a command that the owner writes in the pane | |

- [ ] **Step 1: Write the failing tests:** nothing starts without a press in the pane for this repository ("This runs the project's own code"), and again if the program's path changed; nothing is downloaded, and what is missing is said, with the maker's page; only these messages pass: hover, definition, references, symbols, completion, errors, formatting, rename; whatever would run a command is refused; a change by "rename" goes through Task 9's save, file by file, all or none; paths outside the folder and password files are dropped from every answer; what an agent changes on the disk is told to the server; an explanation with a script or a picture in it is plain text; one that hangs, dies or takes over 4 GB is stopped and said, and the editor goes on without it; one for each worktree, stopped after 10 quiet minutes.
- [ ] **Step 2: Implement** with `@codemirror/lsp-client`; its `Transport` goes through our server. What a server explains (words from the code, so by anybody) is shown with 1b's `Markdown` part, never with the package's own, which makes HTML of it and says itself that this is a danger (`sanitizeHTML` in its reference). **Step 3: Commit.** `git commit -m "server, web: let the project's own language server help"`

### Task 20: Reviewing, with GitHub's threads

Send a failed test or editor remark as a note on code. Use the agent on the issue or the shared “Who does it” picker. Show the command and last 200 lines before sending and attach them to the note. Replies stay on the note. Mark it “Passed since” after a successful rerun. See `CodeSendResult`.
**Files:** Create: `crates/server/src/code/review.rs`, `web/src/screens/code/Review.tsx`. Modify: stage 3's `look.graphql`. Test: `crates/server/tests/review.rs`, `web/tests/review.spec.ts`
**Interfaces — Consumes:** stage 3's pull requests and its rule "not known is never fine". **Produces:** `Thread { id, path, side, from, to, resolved, outdated, comments }` from `reviewThreads` (`path`, `line`, `startLine`, `diffSide`, `isResolved`, `isOutdated`), fetched when a review is opened; `OwnerOp::{ReplyThread, ResolveThread, Review}` through GitHub's `addPullRequestReviewThreadReply`, `resolveReviewThread`, `submitPullRequestReview` (`docs.github.com/en/graphql/reference/pulls`).
- [ ] **Step 1: Write the failing tests:** threads stand at their lines, and an outdated one at the lines it was written for; notes of ours and threads of GitHub look different, and only a press turns one into the other; a stranger's words are marked, and reach an agent only as information; replies, resolved threads and the review are collected and go out together under the owner's name, after one question by the Mac (`Desk::ask`) that shows exactly what will be public; a review goes out as a comment, because all agents work under the owner's account and GitHub lets nobody approve their own pull request (`docs.github.com`, "Reviewing proposed changes"), so the yes itself is Nonlinear's own check (design 2.7); what GitHub refuses is said, and the words stay; "viewed" for each file, which falls away when the file changes; a queue of what waits for a look, by what holds up the most, with checks and verdict from stage 3; a merged or removed worktree is shown from its commits; "Ask agent-a to mend this" is a note on those lines.
- [ ] **Step 2: Implement, commit.** `git commit -m "web: review pull requests with GitHub's threads"` The parity row "Reading and reviewing changes in the app, review queue" is done with this. Guided reviews, a review agent, stacked pull requests, and merging from the phone stay in 9c.

## What this plan leaves for later
**Together with somebody else, after 9g:** looking at the running app, as pictures over the live room, only while a bar says "Person B is watching". Typing in one's terminal is a task of its own with an attack and a yes, off: "Whoever types there can do on this Mac everything that you can." A debugger and extensions. Marking a spot in the *running* app, as on the canvas (its notes could take it: one more `PinnedTo`). An agent that uses the running app by itself is no longer left for later: [Watching agents](2026-12-29-watching-agents.md), with the pictures of 9h's Task 24. Orchestrators that start conversations (6b; Google's own answers on that differ, so ask again then). Programs of agents in the cloud (10). Asking the whole code a question (6a, with the tools of [Finding things](2026-12-27-finding-things.md)). Committing and pushing with buttons. Editing on the phone. A shared look for terminal colors (4).
