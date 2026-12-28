# The plans, and what can be built side by side

Each stage ends with something the owner can use. The order in the design still holds for *finishing*. For *building*, many parts don't wait for each other.

| Plan | State at the end of 2026-12-26 |
|---|---|
| [1a, the core and `non`](2026-12-24-stage-1a-core-and-non.md) | Tasks 1 to 14 merged; 15 is in its last checks; then 16 |
| [A safe start](2026-12-25-safe-start.md), added on 2026-12-25 | merged |
| [1b, the window](2026-12-26-stage-1b-the-window.md) | drawn and approved; Tasks 2, 3, 4, 6, 7 and the parts of 8 merged. In work: 5, the store of 8, and the screens of 9 to 16 without a server |
| [1c, the practice copy](2026-12-26-stage-1c-the-practice-copy.md) | planned, and read against the code |
| [2, the phone](2026-12-26-stage-2-the-phone.md) | drawn and approved, planned; goes live only after a security review and a separate yes |
| [3, GitHub in full](2026-12-26-stage-3-github-in-full.md) | drawn and approved, planned |
| [4, make it yours](2026-12-26-stage-4-make-it-yours.md) | drawn and approved, planned |
| [5, rooms and crew](2026-12-26-stage-5-rooms-and-crew.md) | drawn and approved, planned |
| [6, the orchestrator](2026-12-26-stage-6-the-orchestrator.md) | drawn and approved, planned |
| [7, files and docs](2026-12-26-stage-7-files-and-docs.md) | planned |
| [8, the canvas](2026-12-26-stage-8-the-canvas.md) | drawn and approved, planned; its first part can come early |
| 9: [planning](2026-12-26-stage-9a-planning.md), [automation and reports](2026-12-26-stage-9b-automation-and-reports.md), [code review](2026-12-26-stage-9c-code-review.md), [customers and requests](2026-12-26-stage-9d-customers-and-requests.md), [connections](2026-12-26-stage-9e-connections.md), [people and security](2026-12-26-stage-9f-people-and-security.md) | planned |
| [10, cloud agents](2026-12-26-stage-10-cloud-agents.md) | planned |
| [11, the workbench](2026-12-26-stage-11-the-workbench.md) | drawn and approved, planned; its first part can come right after stage 3 |
| [12, chats](2026-12-26-stage-12-chats.md) | drawn and approved, planned. Its first part comes right after 1b and doesn't wait for 1c; the second needs a yes of its own. How long conversations are kept is a task at the end of the first |
| [API keys, and agents in the cloud](2026-12-27-api-keys-and-cloud-agents.md), added on 2026-12-27 | planned, not drawn yet. Part A (keys, on this Mac) comes after 12b; part B (the company's cloud) is the second half of stage 10. Both need a yes of their own |
| [OpenRouter and other services](2026-12-27-openrouter-and-other-services.md), added on 2026-12-27 | planned, not drawn yet. The best one to begin with: its trial costs nothing |
| [More AI programs](2026-12-27-more-ai-programs.md): Kimi, Grok, Muse, GLM and DeepSeek beside Claude, Codex and Gemini, added on 2026-12-27 | planned, not drawn yet. Its first task needs nothing of the rest: Grok also runs the hooks that are in Claude Code. Each program can be used before its trial with a real account, and says so. Where an account is at risk by a company's own words stands there too, in one table, and so do "Sign in with ChatGPT" (chats on the plan without Codex, after a trial of one answer) and the choice whether agents may sign in for you |

**Planned doesn't mean decided.** Each plan has a part "What only the owner can decide", or names such points at the task that needs them, with a recommendation. The drawings that are approved, and what the owner decided with them, are in [the guide to the drawings](../../mockups/README.md).

**The further a plan is from today's code, the more of it will have to be corrected.** So the first step of every plan is to read it against the code as it is by then.

## Lanes

```
now        1a: 13 ▸ 14 ▸ 15 ▸ 16          safe start
           1b: drawings (1) · tools and trial (2) · small rows (3)      ← these three don't wait for 1a's end
then       1b: 4 ▸ 5   ·   6   ·   7   ·   8
           ─────────────── the foundations are there ───────────────
lane A     1b screens, up to four at a time: 9 to 18b
lane B     1c, after 1b's 3, 4, 14 and 17
lane C     the canvas, first part, after 1b's 3 to 6, 8, 14 and 18 (its tables come after 1b's)
           ─── 1b's 19 and 20: proven, and in real use ───
first      12a, chats: just talk, after 1b ▸ 12b, chats that work in a project (moves 11c forward)
lane D     3, GitHub in full
lane E     4, make it yours
lane F     2, the phone
lane G     11a, watching agents work, after 3 ▸ 11b, working by hand ▸ 11d, knowing the code
lane H     API keys, part A, after 12b (6b can use it) ▸ part B, after 3; doesn't wait for 10
lane I     more AI programs: the table and the form, after 1b's 16 ▸ one program after the other; in chats after 12a and 12b; on a key after H's part A
           beside them: agents sign in for you ▸ Sign in with ChatGPT, whose trial can come now and whose chats come with 12a
lane J     OpenRouter first, after H's tasks 3 to 5 (limits, Keychain): sign in, list, chats after 12a ▸ the first company at H's meter ▸ work in projects after 12b ▸ another service
later      5 ▸ 6a, and the canvas, second part;  7;  9a to 9f beside each other;  10
```

## Rules for working side by side

1. **One piece, one branch, one worktree, one pull request.** A piece that needs another one's code waits until that is merged.
2. **Shared places have one owner at a time:** the database's tables (`migrations/`), `crates/wire/src/call.rs`, and in the window `parts/`, `store/` and `keys.ts`. Whoever needs a change there makes it first, small, in a pull request of its own.
3. **After the first real use (1b, Task 20) the tables only change by numbered files.** The number is given when a pull request is merged, not when it is begun.
4. **Three or four builders at once** on one Mac, and long test runs one after another. More makes the tests slow, and then they fail for no reason.
5. **Every piece keeps its own check:** built with the tests first, read by somebody who didn't build it, all tests run once more before it is merged. What touches the database, keys, the internet or removing files is also attacked by a fresh agent. A screen isn't, but it is used once by hand.
6. **Whoever builds something that gets connected brings its walk in the same pull request:** the steps as data, and what each one is looked at with. The part for it is made once, in [stage 2](2026-12-26-stage-2-the-phone.md), Task 10b. Somebody who has never done it goes through the walk once before it is merged, and every stop is mended. A walk names its chapter in the setup of [stage 13](2026-12-27-stage-13-for-everybody.md), so it can't be forgotten there.
7. **What only the owner can do is collected,** so that nothing waits longer than it must: drawings in groups, decisions with a recommendation, tries on the real Mac.
