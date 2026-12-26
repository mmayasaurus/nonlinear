# The plans, and what can be built side by side

Each stage ends with something the owner can use. The order in the design still holds for *finishing*. For *building*, many parts don't wait for each other.

| Plan | State on 2026-12-26 |
|---|---|
| [1a, the core and `non`](2026-12-24-stage-1a-core-and-non.md) | Tasks 1 to 13 and the first half of 14 merged; the second half (programs, hooks, `non run`) is in its fixes; then 15 and 16 |
| [A safe start](2026-12-25-safe-start.md), added on 2026-12-25 | merged |
| [1b, the window](2026-12-26-stage-1b-the-window.md) | drawn and approved; Tasks 2, 3 and 6 merged, 4, 5, 7 and 8 being built |
| [1c, the practice copy](2026-12-26-stage-1c-the-practice-copy.md) | planned |
| [2, the phone](2026-12-26-stage-2-the-phone.md) | design and plan; goes live only after a security review and a separate yes |
| [3, GitHub in full](2026-12-26-stage-3-github-in-full.md) | design and plan |
| [4, make it yours](2026-12-26-stage-4-make-it-yours.md) | design and plan |
| [8, the canvas](2026-12-26-stage-8-the-canvas.md) | design and plan; its first part can come early |
| [11, the workbench](2026-12-26-stage-11-the-workbench.md) | design and plan; its first part can come right after stage 3 |
| [12, chats](2026-12-26-stage-12-chats.md) | drawn and approved, and planned. Its first part comes right after 1b and doesn't wait for 1c; the second needs a yes of its own |
| 5, 6, 7, 9, 10 | outlined in the design. Each gets its short design and plan when 1b is done |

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
later      5 ▸ 6a, and the canvas, second part;  7;  9a to 9f beside each other;  10
```

## Rules for working side by side

1. **One piece, one branch, one worktree, one pull request.** A piece that needs another one's code waits until that is merged.
2. **Shared places have one owner at a time:** the database's tables (`migrations/`), `crates/wire/src/call.rs`, and in the window `parts/`, `store/` and `keys.ts`. Whoever needs a change there makes it first, small, in a pull request of its own.
3. **After the first real use (1b, Task 20) the tables only change by numbered files.** The number is given when a pull request is merged, not when it is begun.
4. **Three or four builders at once** on one Mac, and long test runs one after another. More makes the tests slow, and then they fail for no reason.
5. **Every piece keeps its own check:** built with the tests first, read by somebody who didn't build it, all tests run once more before it is merged. What touches the database, keys, the internet or removing files is also attacked by a fresh agent. A screen isn't, but it is used once by hand.
6. **What only the owner can do is collected,** so that nothing waits longer than it must: drawings in groups, decisions with a recommendation, tries on the real Mac.
