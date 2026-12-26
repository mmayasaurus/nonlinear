# Stage 11: the workbench. Short design and implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every issue has a screen for its code. The owner watches agents work, writes notes on lines, edits, runs and tests, and later talks with several agents beside each other, without leaving Nonlinear and without losing a line.

**Architecture:** The files on the disk are the truth, and git says what changed. The core holds the fence (which files may be seen and written), the notes and the kept versions. The page shows files as text. Everything that starts a program sits somewhere else: in the *command pane*, a small page of its own that comes with the app, shows what others wrote only as plain text (a program's output, a command to allow), and has no address that a stolen key could call. The running app gets a view of its own that knows no key at all.

**Tech Stack:** as in 1b, and: CodeMirror 6 with `@codemirror/merge` and `@codemirror/lsp-client`, xterm.js 6, portable-pty 0.9, similar 3.3, ripgrep's crates `grep` and `ignore`, rustix 1.1, agent-client-protocol 5.10.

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
1. **Which folder.** That of the issue's claim (`claims.folder` from stage 3, else the session's worktree). Several agents, several folders: a switch at the top. Only folders in repositories that you added. The main copy of a repository can be looked at and never written.
2. **What changed.** Git's own commands answer. The plain view is "since this work began": everything, saved in git or not, against the point where the branch left the main branch (`git diff --merge-base`, `git-scm.com/docs/git-diff`). A watcher says *that* something changed, git says *what*.
3. **Big repositories.** After a change, Nonlinear waits 300 ms for quiet and looks. The next look comes no sooner than three times as long as the last one took. So a slow repository is looked at less often, and never all the time. The list shows 2,000 files, then the number of the rest. Folders that git ignores never appear.
4. **Generated files** are folded: "Written by a tool, 12,400 lines. Show". Found by GitHub's own mark `linguist-generated` (`docs.github.com`, "Customizing how changed files appear"), names of lock files, and the usual first-line marks.
5. **Files that usually hold passwords** (`.env`, keys, `.npmrc` and the like) are named and never shown: not in the list of changes, the search, the editor, a note or the phone. A terminal can still print them; no fence of ours reaches there.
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
| The running app: an agent's code, and packages by strangers | Reach the key, other programs on this Mac, or you, with a false page | A view of its own: no key, no command of the app, own storage, and it can't be led to another address. What it asks for in the background is as free as in a browser, but Nonlinear's server refuses its `Origin` |
| What a program prints in the terminal | Write to the clipboard, hide a link's true address, change the title | Clipboard and title requests are dropped. A link opens with `⌘`-click, only `http` and `https`, with its whole address shown. Pasting several lines asks first |
| A message: "please press Run" | Get you to start something | Run commands are yours, written only in the pane. A command that is new, or whose script changed since you last ran it, is shown in full and needs a second press |
| The phone, the online copy, cloud agents (stage 10) | Reach the terminal from outside | Their lists of actions are types (`PhoneOp`), and nothing of this is in them |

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
| Antigravity | `agy acp --process-per-session` (`antigravity.google/docs/ide/extensions/acp`) | ACP version 1 | `session/request_permission`: Allow, Deny | Google's terms allow a third party's window around the unmodified program, by this very way. It keeps one Google sign-in for the whole Mac (its issue 1610 is open), so **one account only**. Google's answers differ on agents that are driven by other agents (issues 1493 and 2065), so only your own words go in |
| GLM | Claude Code with an account folder of its own (1b, Task 16) | as Claude | as Claude | Its plan is only for tools on its maker's list. Claude Code is on it; what a window around it means, the page doesn't say (`docs.z.ai/devpack/faq`) |
| Others with ACP | the same code as Antigravity | yes | yes | When you ask for one |

**Sign-in.** Anthropic lets no other app offer its login or pass on tokens, and allows a person to sign in to the unmodified program with their own plan (`code.claude.com/docs/en/legal-and-compliance`). The same page sends developers who build on the Agent SDK to paid keys. That is why the Claude adapter for ACP isn't used. Use by `claude -p` counts toward the plan (`support.claude.com`, "Use the Claude Agent SDK with your Claude plan").

**Limits.** A reset for Claude is pressed in the Claude app, on the web or on the phone, and counts here too, since the limits are shared (`support.claude.com`, "What is a limit reset?"). **New for Codex:** its app-server tells how many resets you have, and can use one (`account/rateLimitResetCredit/consume`). So here Nonlinear could press that button for you, always after a yes, because it uses one up.

### What it won't do
- No debugger (stopping a program line by line), no extensions, no themes from VS Code, no remote machines. "Open in…" is for those.
- It can't show what an agent *thinks* in the Claude app, only what it changes. Talk with such a session stays there.
- It commits, pushes and merges nothing by itself. Agents do that, or you in the terminal.
- Nothing from the terminal is saved or shown to agents, unless you press "Send to the issue".
- It never changes to another of your accounts by itself when a limit is reached. Google's answer in issue 1493 of its program rules that out, and so do OpenAI's terms for sign-in in other apps (3.1).
- On the phone: no terminal, no Run, no editing.

## What only the owner can decide
1. **The drawings** (Task 1), as for every screen. Nothing is built before your yes.
2. **A terminal in Nonlinear at all.** You said yes to the idea. *I recommend a second yes,* after you have read the threat model (Task 2) and what a fresh agent found when it attacked it (Task 14). *If you say nothing:* 11a works, and after the attack the editor too; the pane stays switched off. Nothing of 11b is used on your real projects before that attack. Agents inside (Task 18) need a yes of their own.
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
| 1b | **Which session holds an issue:** `AgentWork.held_by`, issue and session. In 1b's plan (Task 16) since 2026-12-26 | So that a conversation knows its issue. See Task 17 |

## Global Constraints
Those of 1b, 3 and 8, and:
- **Whatever starts a program is a command of the app, for the page `pane` only.** It is never an `Op`, `OwnerOp`, `WindowOp` or `PhoneOp`. A test goes through all four lists. The one exception is `open_in`: it hands a folder to the editor that the owner picked, and can name neither.
- **Every path goes through the fence,** a type that only the core can make. No function takes a bare path of a repository.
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
crates/core/src/code/   fence.rs lines.rs saves.rs drafts.rs commands.rs;  migrations/ NNNN_code.sql NNNN_talks.sql;  crates/wire/src/code.rs
crates/server/src/code/ git.rs look.rs live.rs save.rs find.rs servers.rs review.rs
crates/server/src/inside.rs   struct Inside: what only the app's own process can call. It has no address
crates/server/src/talk/ mod.rs claude.rs codex.rs acp.rs
crates/app/src/         pane.rs terminal.rs runs.rs app_view.rs;  capabilities/pane.json;  build.rs
crates/non/src/         notes.rs grows (stage 8);  may_i.rs
web/pane/               the pane's page, built by itself: xterm.js and buttons, nothing else
web/src/screens/code/   Code.tsx Files.tsx Changes.tsx Editor.tsx Both.tsx Find.tsx Talks.tsx Review.tsx editor.ts
docs/notes/             stage-11-trial.md stage-11-threats.md stage-11-results.md
```

## What can run side by side
```
1 drawings, trial ─┬─ 3 fence, notes ─┬─ 4 what changed ─ 6 the Code screen ─┬─ 7 prove 11a ─ 8 the phone (after stage 2)
2 threat model ────┘                  └─ 5 non ──────────────────────────────┘
                     9 saving ─ 10 editor ───────────┐
                    11 pane, terminal ─ 12 Run, app ─┼─ 14 attack and prove 11b      13 search: any time after 4
── after 5 and 6a ── 15 Claude ─ 16 Codex, ACP ─ 17 conversations ─ 18 permissions, attack
                    19 language servers (after 9 and 11) · 20 review (after 6 and 9)      these two don't wait for 11c
```

Lane G in `README.md`. 11a needs stages 1b and 3. If stage 8's Task 3 isn't merged by then, its `notes.rs`, `NNNN_notes.sql` and `parts/notes/` are built first, exactly as that plan says and as a pull request of their own; whoever comes second uses them. One builder for 3, 4, 5, 9, 13, one for 6 and 10, one for 11 and 12.

# 11a: watching

### Task 1: Correct this plan, draw it, and try what nobody documents
**Files:** Modify: this plan, `docs/mockups/*.py`, `docs/mockups/project/`. Create: `docs/notes/stage-11-trial.md`. Trial code stays in the scratch folder.
- [ ] **Step 1: Read this plan against the code as it is by then, and correct it.** Also against the plans of stages 3, 5, 6 and 8, and read each provider's page in the table above again.
- [ ] **Step 2: Draw,** in Fleece light and dark, at 1440 × 900 and 960 × 640: the Code tab with one file and nothing else open; an agent writing; a note in each state; a folded file, a hidden one, the main copy; the editor, joined changes, "you both changed this", "your lines are gone"; the pane closed, starting, running, asking twice; the app beside; search; four conversations beside each other, each with its issues and pull requests; "Allow?"; a review; on the phone: changes and notes. **Rule for the drawing:** hold it beside Linear's own calm. If a picture has more than three areas and the pane, it is wrong.
- [ ] **Step 3 (owner):** Look at them. Nothing is built before the yes to its drawing.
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
| The running app's view: is its storage apart (`profile_identifier`, new in Tauri 2.13)? What do camera, downloads, `alert`, new windows, WebRTC do? | Refuse, or open in the browser |
 **Step 5: Commit.** `git commit -m "docs: draw the workbench and write down what its trial showed"`

### Task 2: The threat model, before any of it is built
**Files:** Create: `docs/notes/stage-11-threats.md`
- [ ] **Step 1: Finish the draft above,** one page for the owner and the rest for builders: what is worth protecting (the Mac, password files, the owner's yes, sign-ins), every way in, what stops it, what stays open. Each line names the test that holds it.
- [ ] **Step 2: Look at 1b's doors again,** because they were made before there was a terminal. 1b's plan was changed for this on 2026-12-26 (Task 6): `Desk::sign_in` knows only fixed commands, and `Desk::open_file` opens nothing that would run. Try both for real: a `.command`, an `.app` in a zip, a `.terminal`, a `.pkg`, and whatever kind has been added to the Mac since. `hooks::add` writes only the text that `non hooks show` prints. New ones of this stage: `open_in`, `ask`, `show_pane`, `show_app`.
- [ ] **Step 3: Read by an agent that didn't write it,** who names three attacks that are missing. **Step 4 (owner):** read the first page. **Step 5: Commit.** `git commit -m "docs: say who could attack the workbench and what stops them"`

### Task 3: Core: the fence, and notes that stay on their lines
**Files:** Create: `crates/core/src/code/{fence,lines}.rs`, `crates/wire/src/code.rs`. Modify: `notes.rs`, `brief_parts.rs`, `search.rs`. Test: `crates/core/tests/{fence,line_notes}.rs`, `code/lines_tests.rs`
**Interfaces — Consumes:** `clones` and `claims.folder` (stage 3); `PinnedTo`, `Found`, `NewNote`, `notes`, `answer_note`, `settle_note` (stage 8). **Produces:**
```rust
pub enum For { Look, Write }   pub struct Fenced { /* private */ }                     // only `fence` makes one; every function that opens a file takes one
pub enum Not { OtherFolder, MainCopy, Hidden, StartsPrograms, Outside, Git, Link }      // Hidden: usually holds passwords
impl Store { pub fn fence(&self, folder: &Path, path: &str, what: For) -> Result<Fenced, Not>; }
pub fn holds_passwords(path: &str, first: &[u8]) -> bool;   pub fn starts_programs(path: &str) -> bool;      // both pure
PinnedTo::Lines { /* added to stage 8's PinnedTo */ clone: i64, branch: String, path: String, side: Side, from: u32, to: u32, quote: Quote, seen: Option<Quote>, commit: String }
pub enum Side { Before, Now }   pub struct Quote { pub lines: String, pub above: String, pub below: String }   // three lines each; `lines` at most 200
pub fn find_lines(first: &Quote, seen: Option<&Quote>, text: &str, near: u32) -> (Option<(u32, u32)>, Found);      // pure
impl Store { pub fn lines_moved(&self, clone: i64, branch: &str, path: &str, now: Option<&str>, renamed_to: Option<&str>) -> Result<Vec<i64>, CoreError>; }
```

**Hidden:** `.env` and `.env.*` except `.example`, `.sample`, `.template`; `*.pem *.key *.p12 *.pfx *.jks *.keystore *.kdbx *.tfstate*`; `id_rsa* id_ecdsa* id_ed25519*`; `.npmrc .netrc .pypirc .git-credentials credentials credentials.json secrets.* service-account*.json`; anything under `.ssh .aws .gnupg`; any file with `PRIVATE KEY-----` in its first 4 KB. The owner can add names for a repository, and can't take these away. **Starts programs:** `.claude/ .codex/ .agents/ .gemini/ .cursor/ .vscode/ .husky/ .githooks/`, `.mcp.json .envrc .gitattributes .gitmodules lefthook.yml .pre-commit-config.yaml`.

**Finding lines again.** The first rule that fits wins. (1) The quoted lines stand in the text once: *sure*. (2) Several times: the place where the most of the lines above and below fit, then the nearest to the old one; *sure* if all six fit, else *guess*. (3) Not at all: the piece, between half and twice as long, that is most like it by `similar`'s ratio, at least 0.6: *guess*. (4) Else *lost*. It begins with the note's **first** words each time and tries the last seen ones only if those give *lost*, so small errors never add up.

- [ ] **Step 1: Write the failing tests:**
```rust
only_folders_of_added_repositories_open()        // another folder, `..`, an absolute path, a link that leads out, a link put there after the check
the_main_copy_can_be_looked_at_and_not_written() // also through a second path to it
nothing_under_git_opens()                        // `.git` as folder and as file, `.GIT`, and with an accent that the Mac folds away
password_files_open_for_nobody()                 // table of 60 names, in subfolders, in capitals; and a key inside `notes.txt`
the_example_file_is_shown()   a_file_that_starts_programs_says_so()
a_note_stays_on_its_lines()                      // table of 40 pairs of texts: moved, lines added above, reworded, doubled, removed, brought back
a_doubled_function_isnt_taken_for_sure()   a_lost_note_shows_its_old_lines_and_is_found_when_they_return()
ten_small_rewordings_never_wander_off()          // the answer is right or `guess`, never `sure` at a wrong place
a_note_goes_with_a_renamed_file()                // and with the branch into another worktree
a_note_on_a_removed_line_stays_on_the_old_side()   a_note_on_a_password_file_is_refused()
a_brief_quotes_the_lines_with_the_note()         // file, lines, the words as somebody's words; at most 20 lines each
```
- [ ] **Step 2: Run them.** `cargo test -p nonlinear-core --test fence --test line_notes`. Expected: they don't compile. **Step 3: Implement.** The fence opens the file without following links and then asks the Mac for the true path of what it opened (`rustix::fs::getpath`), so a link that is swapped in between gains nothing. `pin_ref` is `<clone>:<branch>:<path>`. **Step 4: Run them.** Expected: 6 and 8 passed. **Step 5: Commit.** `git commit -m "core: fence off the files, and keep notes on their lines"`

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

### Task 6: Web: the Code screen
**Files:** Create: `web/src/screens/code/{Code,Files,Changes}.tsx`, `editor.ts` (the only file that calls CodeMirror). Modify: `screens/issue/`, `keys.ts`. Test: `web/tests/code.spec.ts`
**Interfaces — Consumes:** `web/src/parts/notes/` (stage 8), `<AgentWork>` (1b). **Produces:** `openText(root: ShadowRoot, two: Two, how: { side: "one" | "two", readOnly: boolean }): Shown`, used by 10, 20 and the phone; `Desk::open_in(&self, folder: &Path) -> Result<(), String>`, with the program that the owner picked in a window of the Mac.
- [ ] **Step 1: Write the failing tests:** an agent's saved file changes on the screen within a second, and my place stays; only the list and one file are open at first, and what I closed stays closed; two thousand changed files scroll without a frame over 32 ms; a generated file is folded, a hidden one says why, a picture shows both versions; lines are marked with the mouse and with the keyboard, and N writes a note there; a note moves with its lines, a guess has a question mark, a lost one is at the top with its old lines; letters that nobody can see are shown (right-to-left marks, zero-width: CodeMirror's `highlightSpecialChars`); a file with HTML, a script or a link in it is text and nothing else; the main copy and a password file say why they are closed; a worktree that went away keeps what was on the screen, with the time; two agents on one issue: a switch, and each folder says whose it is; Open in… hands over the folder (our page names no program).
- [ ] **Step 2: Implement** as drawn. A live file is changed by its differences, not loaded anew, so the place and the selection stay. One column by default, two at over 1,200 pixels if chosen. **Step 3: Commit.** `git commit -m "web: show an issue's files and changes, live, with notes on lines"`

### Task 7: Prove 11a
- [ ] **Step 1:** A real session in the Claude app and one in Codex work on two issues for an hour. The owner watches both and writes five notes. Each is answered at the right lines. **Step 2:** The largest repository on this Mac, a full build, a checkout: measured, against Review Focus 4. **Step 3:** The marker word of Task 4 in every kind of password file, looked for in every reply, the database, the logs, a brief and a backup. **Step 4:** Keyboard alone, VoiceOver, Lexend at 960 × 640. **Step 5 (owner):** use it for a day. **Step 6:** set the parity row "Reading and reviewing changes" to "read: done, review: 11d". **Commit.** `git commit -m "docs: record what watching agents proved"`

### Task 8: On the phone (after stage 2, and decision 3)
**Files:** Modify: `crates/wire/src/phone.rs`, `phone_copy.rs`, `phone_mail.rs`. Create: `web/src/phone/Code.tsx`. Test: `crates/core/tests/phone_code.rs`, `web/tests/phone-code.spec.ts`
**Interfaces — Produces:** `PhoneOp::{AddNote, AnswerNote, SettleNote}`; `Want::Changes { issue }` and `Want::File { issue, path }`, answered through stage 2's door for files up to 6 MB; a column `clones.on_phone`, 0 at first.
- [ ] **Step 1: Write the failing tests:** without the owner's yes for that repository, only names and counts go out; a password file, a generated file and a text over 1 MB never do, by name only; nothing of the code is in the steps and wholes that go out by themselves; a note written on the phone finds its lines, though they moved meanwhile; one written while the Mac sleeps arrives; the list of what a phone may do has no other action of this stage; long lines wrap, and a line is marked with a finger.
- [ ] **Step 2: Implement, run, commit.** `git commit -m "core, web: show changes on the phone and answer notes there"`

# 11b: working by hand

### Task 9: Saving, with nothing lost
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
a_draft_survives_everything()                    // hard stop, restart, the worktree gone: it opens, and can be saved elsewhere or copied
a_draft_is_no_event_and_no_change()              // one more exception, beside "last heard from" and usage
a_save_is_one_event_without_the_text()           // kind `code.save`
versions_leave_only_through_the_trash()
```
- [ ] **Step 2: Run them.** Expected: failures. **Step 3: Implement.** Versions use 1a's files, named by content. The page writes a draft one second after the last key, and at least every 5 seconds. Add the exception for drafts to `AGENTS.md`. **Step 4: Run them.** Expected: 15 passed. **Step 5: Commit.** `git commit -m "core, server: save code so that neither the owner nor an agent loses a line"`

### Task 10: Web: the editor
**Files:** Create: `web/src/screens/code/{Editor,Both}.tsx`. Modify: `editor.ts`. Test: `web/tests/editor.spec.ts`
- [ ] **Step 1: Write the failing tests:** what an agent writes comes in while I type, and my words and my place stay (200 rounds); you both changed this: three choices for each place, and the file is written only after the last one; undo takes back my typing and never the agent's lines (their change is marked `addToHistory: false`); ⌘S saves and says so; closing with unsaved text keeps a draft and says so; a draft is offered after a crash, with what changed since; your lines are gone: put them back; earlier versions, side by side, and back; only text that can be saved can be typed in (not the main copy, not a file over 1 MB, not another encoding); search and replace in a file, go to line, several places at once, fold, comment out; with the keyboard alone, and Tab leaves the editor after Esc.
- [ ] **Step 2: Implement** with CodeMirror's own pieces. Languages from `@codemirror/language-data`, built into the app and loaded when needed. **Step 3: Commit.** `git commit -m "web: edit code beside an agent"`

### Task 11: App: the command pane and the terminal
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
no_list_of_actions_starts_a_program()            // goes through Op, OwnerOp, WindowOp and PhoneOp by name; a new one has to be put on a list here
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
- [ ] **Step 4: It stays switched off** (`pane.on`, which only `Inside` can set and `set_pref` refuses) until Task 14 is done and the owner has said yes. **Step 5: Commit.** `git commit -m "app: add the command pane with a terminal in it"`

### Task 12: Run, Test, and the running app beside it
**Files:** Create: `crates/core/src/code/commands.rs`, `crates/app/src/{runs,app_view}.rs`. Modify: `web/pane/`, `Code.tsx`, `NNNN_code.sql`. Test: `crates/app/src/{runs,app_view}_tests.rs`, `web/tests/run.spec.ts`
**Interfaces — Produces:** table `run_commands(id AUTOINCREMENT, clone_id, kind CHECK(kind IN ('run','test','other')), name, command, subfolder, last_meaning, trashed_at)`; `suggest(folder) -> Vec<Suggestion>` from `package.json` (`dev`, `start`, `test`), `Cargo.toml`, `Makefile`, `justfile`, `pyproject.toml`; `Desk::show_app(&self, at: Option<AppAt>)`.
- [ ] **Step 1: Write the failing tests:** a suggestion is never run, only offered; a command is written and changed only in the pane, and an `OwnerOp` that tries doesn't exist; "npm run dev" shows what stands behind it in `package.json`, and after an agent changed that line, Run asks again with old and new; a command without a folder of its own runs at the top of the worktree; Run and Test have a mark for running, passed and failed, with words, on the Code screen too; "Send to the issue" puts the last 200 lines on it as a file, after they are shown; two worktrees run at once, and the second one's taken port is said, in plain words.
- [ ] **Step 2: Write the failing tests for the view:** it opens the first address of this Mac that the program printed, after a press; only `http`, only `localhost`, `127.0.0.1` or `[::1]`, only that port, and never Nonlinear's; a page in it that goes elsewhere is stopped, and the address offered for the browser; new windows and downloads are refused; every address of Nonlinear's server refuses its `Origin`; it finds no key, no command of the app and no other view's storage; two worktrees' apps don't share a sign-in; "Reload", three widths (phone, tablet, all), "Open in the browser", "Forget what it stored"; it stops with a word when the program ends. **Step 3: Implement.** The view is `WebviewUrl::External` with `profile_identifier` made from the folder, no script of ours, and is in no capability. 1b's `frame-src` stays as stage 8 left it. **Step 4: Commit.** `git commit -m "app: run and test a project, and show the running app beside its code"`

### Task 13: Search over all files
**Files:** Create: `crates/server/src/code/find.rs`, `web/src/screens/code/Find.tsx`. Test: `crates/server/tests/find.rs`, `web/tests/find.spec.ts`
**Interfaces — Produces:** `WindowOp::CodeFind { folder: u32, words: String, pattern: bool, case: bool, only: Option<String> }`, answered as a stream of `Hit { path, line, text, at: Vec<(u32, u32)> }`.
- [ ] **Step 1: Write the failing tests:** the first hits within 200 ms and all within 2 seconds in 50,000 files; a new search ends the old one; at most 2,000 hits, and it says so; ignored files, `.git`, files of other kinds and files over 5 MB are left out; password files are never opened (the marker word); a broken pattern is explained; a line of 1 MB is cut around the hit; by file name too (`⌘P`), with the changed ones first; each hit opens its line.
- [ ] **Step 2: Implement** with `ignore::WalkParallel`, the fence for each file, and `grep`. **Step 3: Commit.** `git commit -m "server, web: search all files of a worktree"`

### Task 14: Attack it, prove it, and ask
**Files:** Modify: `docs/notes/{stage-11-threats,stage-11-results}.md`
- [ ] **Step 1: The attack,** by a fresh agent that gets the threat model, the app and these tasks, and none of the builders' talk. On a test copy it holds in turn: the window's key; a script on our page (put in by hand); what a program prints in the terminal; the running app; a hostile repository (settings, links, names with line breaks, 1 MB lines); a phone's key. Its goal each time: start a program, read a marker in a password file, make the owner press, or change a file without that being seen. (That saved code runs when somebody builds it later is known, and doesn't count as found.) Everything it finds is mended, with a test, and attacked once more.
- [ ] **Step 2: Nothing lost:** an owner's stand-in and two real agents write in one worktree for an hour, with 50 hard stops. Every saved line is in the file, in a version, or was removed by somebody who is named. **Step 3: A long day:** three terminals, two running apps, a sleep, a pulled disk. Memory at most 1.5 times that after the first hour. **Step 4:** keyboard, VoiceOver, the smallest window.
- [ ] **Step 5 (owner):** read one page of what was tried, what was mended and what stays open. **Then decision 2.** Only a yes turns the pane on. **Step 6: Commit.** `git commit -m "docs: record the attack on the workbench and what it proved"`

# 11c: agents inside

**Moved on 2026-12-26:** Tasks 15 to 18 are built in stage 12 ("Chats", second part), because the owner wants the chats early. They stay written down here until that stage has its own plan. **What stays in stage 11** is one point of Task 17, "Pressing an issue opens its Code tab beside the conversation": it needs 11a. Until then a press opens the page of the issue. "11c" in the tables above means 12b, except for that point.

These tasks are written against today's pages of the providers. Before each: check the table "What other stages have to settle", and read the provider's page again.

### Task 15: One way to talk, and Claude
**Files:** Create: `crates/server/src/talk/{mod,claude}.rs`, `crates/non/src/may_i.rs`. Modify: the runner of 6a, `inside.rs`. Test: `crates/server/tests/talk.rs` with stand-in programs
**Interfaces — Produces:**
```rust
pub trait Talk: Send { fn say(&mut self, words: &Said) -> Result<(), TalkError>; fn answer(&mut self, ask: &str, with: Answer) -> Result<(), TalkError>;
  fn stop_turn(&mut self) -> Result<(), TalkError>; fn end(self: Box<Self>); }
pub enum Heard { Words(String), Step { id: String, what: StepKind, state: StepState }, Asks(PermissionAsk), Question(Question), Limit(LimitView), TurnEnded, Ended(Option<String>) }
pub struct PermissionAsk { pub id: String, pub what: String, pub command: Option<String>, pub folder: PathBuf, pub files: Vec<String>, pub choices: Vec<Choice> }
Inside::{start_talk(crew: i64, issue: Option<&str>, folder: u32), answer_ask(..), set_mode(..)}      // for the pane only
```
- [ ] **Step 1: The trial, once, with the owner's plan:** a second message on standard input carries the conversation on: seen on 2026-12-26 with 2.1.354 (`docs/notes/hooks-trial.md`), though its form is documented only for the Agent SDK. Is that still so? Does `--permission-prompt-tool` with a tool of `non mcp` wait for an hour? If not: `--resume` for each message, as 6a does.
- [ ] **Step 2: Write the failing tests:** each kind of line becomes its `Heard`, and an unknown one is passed over; **a session that doesn't run on the plan is ended before the first message**: `claude auth status` for that account's folder must say a plan (1b's `SignedIn::Plan`), and the first line's `apiKeySource` must be `none`, which alone isn't enough, because it also stands for a token or a cloud service; only an account that the owner marked as having a key of its own (GLM) may differ; the paid keys and `ANTHROPIC_AUTH_TOKEN` are gone from its environment, and `CLAUDE_CONFIG_DIR` is the account's; a project's hooks and `.mcp.json` are listed, and starting in that folder needs a press the first time and whenever they change; a question or permission that nobody answers waits and holds nobody else up; its answer is taken only from `Inside`; the program ends, the app crashes, the Mac sleeps: the conversation carries on by its number; a reached limit gives its time and "press the reset in the Claude app" if there may be one; credits that cost money are never used without a yes (`overageEnabled` shows a warning).
- [ ] **Step 3: Implement. Commit.** `git commit -m "server: talk with Claude Code through its own program"`

### Task 16: Codex, and everything that speaks ACP
**Files:** Create: `talk/{codex,acp}.rs`. Test: `crates/server/tests/{talk_codex,talk_acp}.rs`
- [ ] **Step 1: Write the failing tests.** Codex: its message types are printed by the installed program, and an unknown version says so; `initialize` names us as `nonlinear`, with no experimental methods; starts with `workspaceWrite` and `on-request`; approvals by command and by file; `turn/steer` for a message in between; the account must be `chatgpt`, not `apikey`; usage by `account/rateLimits/read`; a reset is used only through `Inside`, after a question, and once however often it is pressed (`idempotencyKey`). Its account is the folder in `CODEX_HOME`. ACP: sessions are started, carried on and ended; permission requests with their own words; a client that offers no files and no terminal of ours, so the program uses its own; `agy` in `default` mode; not signed in (`-32000`) shows "Sign in…" of 1b.
- [ ] **Step 2: Implement** with the crate `agent-client-protocol`, feature `process`. **Step 3 (owner):** one real conversation with each program you have. **Step 4: Commit.** `git commit -m "server: talk with Codex, Antigravity and other ACP programs"`

### Task 17: Conversations on the screen, each with its work beside it
**Files:** Create: `web/src/screens/code/Talks.tsx`, `NNNN_talks.sql` (only what 6a doesn't have). Test: `web/tests/talks.spec.ts`

**The issues and pull requests of an agent** *(asked for on 2026-12-26: "so I can follow along with what they're working on")* come from 1b's one piece, `Store::work_of` and `<AgentWork crew={id} />`. No second one is built. What 11c needs of it beyond 1b, as an addition there:
- **Which one this conversation is about.** A conversation belongs to a crew member, a session, a folder and, from its start or its claim, an issue. `<AgentWork crew={id} session={s} />` puts that issue first and marks it "here"; the others follow. The link is `held_by`, the claim's session, so it moves by itself when the agent claims the next issue.
- **A small form,** `size="small"`: one line for each issue with status, number, pull request and its verdict from stage 3, at most three, then "2 more". In a narrow column it is one line above the conversation: "TST-12, pull request 33: checks running".
- **Pressing an issue** opens its Code tab beside the conversation instead of leaving it.
- [ ] **Step 1: Write the failing tests:** each conversation has its own agent's work at its side, and a claim, a new status, an opened or merged pull request shows there within a second; the issue it is about is first and marked, and changes when the agent claims another; an agent without work says so; up to four beside each other at 1440 pixels, two at 960, the rest in a list with "waits for you" first (Linear's Workbench: many agents beside each other, and those that need you stand out); words appear as they are written, commands and changed files as short lines that open; a marked piece of code or a note goes along with a message; text by the agent is Markdown without HTML, as in 1b; the account, its usage left and "Resting" at each; a conversation is found by its words; nothing of one agent's conversation reaches another by itself, and into Antigravity goes only what the owner wrote, no message from a room; closing a column doesn't stop the agent, and it says so.
- [ ] **Step 2: Implement** as drawn. The parity row "Workbench: running several coding agents side by side" is done with this. **Step 3: Commit.** `git commit -m "web: show conversations beside each other, each with its issues and pull requests"`

### Task 18: "May I?", and the second attack
**Files:** Modify: `web/pane/`, `pane.rs`, `Talks.tsx`. Test: `web/tests/may-i.spec.ts`, `crates/app/src/ask_tests.rs`
- [ ] **Step 1: Write the failing tests:** a permission shows in the conversation as words, and its buttons are in the pane, with the exact command, its folder and whose agent asks; line breaks and unseen letters in a command are made visible; "Allow once", "Allow for this conversation" and "Deny, because…"; "for this conversation" says exactly what it covers; four agents asking at once are a list, and a press never lands on the next one (600 ms again); a freer mode is chosen only here, for one conversation, and shown at it all the time; nothing is ever allowed because of words in a message, a room or a note; the phone shows that somebody waits and has no Allow.
- [ ] **Step 2: Implement.** No program is ever started with its "skip all permissions" switch. **Step 3: The attack of Task 14 again,** with these goals: an agent that gets another agent's request allowed, a message that starts something, a repository whose settings run at the start. **Step 4 (owner):** a separate yes. **Step 5: Commit.** `git commit -m "app: answer what agents ask for, in the pane"`

# 11d: knowing the code

### Task 19: Language servers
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
**Files:** Create: `crates/server/src/code/review.rs`, `web/src/screens/code/Review.tsx`. Modify: stage 3's `look.graphql`. Test: `crates/server/tests/review.rs`, `web/tests/review.spec.ts`
**Interfaces — Consumes:** stage 3's pull requests and its rule "not known is never fine". **Produces:** `Thread { id, path, side, from, to, resolved, outdated, comments }` from `reviewThreads` (`path`, `line`, `startLine`, `diffSide`, `isResolved`, `isOutdated`), fetched when a review is opened; `OwnerOp::{ReplyThread, ResolveThread, Review}` through GitHub's `addPullRequestReviewThreadReply`, `resolveReviewThread`, `submitPullRequestReview` (`docs.github.com/en/graphql/reference/pulls`).
- [ ] **Step 1: Write the failing tests:** threads stand at their lines, and an outdated one at the lines it was written for; notes of ours and threads of GitHub look different, and only a press turns one into the other; a stranger's words are marked, and reach an agent only as information; replies, resolved threads and the review are collected and go out together under the owner's name, after one question by the Mac (`Desk::ask`) that shows exactly what will be public; a review goes out as a comment, because all agents work under the owner's account and GitHub lets nobody approve their own pull request (`docs.github.com`, "Reviewing proposed changes"), so the yes itself is Nonlinear's own check (design 2.7); what GitHub refuses is said, and the words stay; "viewed" for each file, which falls away when the file changes; a queue of what waits for a look, by what holds up the most, with checks and verdict from stage 3; a merged or removed worktree is shown from its commits; "Ask agent-a to mend this" is a note on those lines.
- [ ] **Step 2: Implement, commit.** `git commit -m "web: review pull requests with GitHub's threads"` The parity row "Reading and reviewing changes in the app, review queue" is done with this. Guided reviews, a review agent, stacked pull requests, and merging from the phone stay in 9c.

## What this plan leaves for later
A debugger and extensions. Marking a spot in the *running* app, as on the canvas (its notes could take it: one more `PinnedTo`). An agent that uses the running app by itself, and pictures of it as proof (6b). Orchestrators that start conversations (6b; Google's own answers on that differ, so ask again then). Programs of agents in the cloud (10). Asking the whole code a question (6a). Committing and pushing with buttons. Editing on the phone. A shared look for terminal colors (4).
