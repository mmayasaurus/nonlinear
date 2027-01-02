# Stage 9c: code review in the app. Short design and implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Somebody who doesn't read code can judge what an agent built: what it does, whether it is what was asked for, how risky it is, and how to see it with their own eyes. A second agent reads every change that matters, and pull requests that build on each other are shown and judged as one chain.

**Architecture:** Nothing here is a second way to show code or to write on it. 11a and 11d have that. 9c adds three things the core knows: a *guide* (a change told in plain parts, each tied to its lines), a *review* (who read which commit, and what they found), and a *chain*. A finding is a note on lines, as 11a has it. Sorting files and the first estimate of risk are rules of ours and use no model. Whatever a model writes is information. The core checks it against the real change before anybody sees it.

**Tech Stack:** as in 11d, 3 and 12a. **No new library.**

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, sections 2.1, 2.7, 2.8, 2.9 and 2.13 (9c, 11d). It builds on stage 3 (`ready.rs`, `merged.rs`, `non pr`), stage 8 (`notes.rs`), 11a (the fence, notes on lines, `CodeLook`), 11d (Task 20) and 12a (`Talk`, a chat without tools). Features: the rows marked 9c in `docs/linear-parity.md`. Linear's pages "Reviews", "Linear Review Agent" and "Coding settings" were read on 2026-12-26.

**In plain words, for the owner:** your agents write code all day, and you can't read it. Today you have to trust them. After this stage, each pull request has a page called "Guide". It says in plain words what will be different, why, what could go wrong, and how you can try it yourself. It puts your "Done means" list beside it and says for each line where it was done, or that nobody says so. A second agent, who had no part in the work, can read the code for mistakes and send it back. You start that with a press, and it uses the plan you already pay for.

## The short design

### What is there already, and what is left

| Part of a code review | Where it is |
|---|---|
| Files and changes of a worktree, live; folded generated files; password files hidden at first | 11a, Tasks 3, 4, 6 |
| Notes on lines that stay on their lines, answered by the agent through `non` | 11a, Tasks 3, 5 |
| Changes and notes on the phone | 11a, Task 8 |
| GitHub's review threads at their lines; reply, resolve and send a review, collected, after one question by the Mac | 11d, Task 20 |
| A queue of what waits for a look; "viewed" for each file; "Ask agent-a to mend this" | 11d, Task 20 |
| Checks, conflicts, open threads, "Clean, ready to merge" | 3, Task 2 |
| A merge into another branch isn't a merge, also in a chain of three | 3, Task 4 |
| **Files sorted by what they are; how risky a change is** | **9c, Task 2** |
| **A review by an agent, with the owner's own rules** | **9c, Tasks 3 to 5, 6b, 8** |
| **The guide** | **9c, Tasks 3 to 6** |
| **Chains of pull requests ("stacked")** | **9c, Tasks 7 and 7b** |
| **Finishing from the phone** | **9c, Task 10** |
| **What Linear has for teams** | **9c, Task 11, last** |

### What each part is good for, with one person and many agents

| Feature | In one sentence | Order |
|---|---|---|
| Guide | It is the only way for somebody who doesn't read code to judge work that nobody but agents has seen | first |
| Risk | With thirty pull requests a day, it says which three deserve your time | first |
| Review by an agent | The one who wrote a mistake rarely sees it; one from another model family often does | first |
| Your own rules for reviewers | What you had to say twice is said once and then checked every time | first |
| Chains | Agents build faster than work gets merged, and a chain lets them go on without mixing three things into one | second |
| A review of every pull request by itself | Saves a press, and costs a part of your plan each time, so it is off until you want it | second |
| Merging from the phone | Agents merge by themselves, so this is only for the evening when none of them is there | late |
| Approving by itself | GitHub lets nobody approve their own pull request, and all your agents use your account; "Checks are enough" (design 2.7) does the same job | last, and off |
| Reviews asked of a GitHub team, badges for them, mentions that find a colleague | One person has no colleagues here | last, with 9f |

### How it works

**1. A guide is tied to the change, or it is refused.** A model that explains code can be wrong in a friendly voice. So the core takes a guide only if each part names real files and lines of that commit. Then the core itself, not the model, adds what is missing: "Nobody explains these 3 files", and for each line of "Done means" the part that claims it, or "Nobody says where this was done". A guide belongs to one commit. After a push, parts whose lines didn't change stay, the others say "Changed since", and the head of the page says how old it is. A part that you have read keeps a mark, the same on the Mac and on the phone, until its lines change.

**2. What a part says:** what you will notice, why it is there, what could go wrong, how to see it yourself (steps to press, or the preview link), and the code, folded. Words of the trade have the little "i" of stage 13 where they first appear. If a part does something that the issue didn't ask for, it says so, and those parts come first.

**3. Risk has four steps, in words:** small, usual, look closer, be careful. Rules of ours give the first estimate, for free: does it change the tables of a database, sign-in or keys, the removal of something, the packages of others, what runs by itself, or a part that you named; how big it is; does a test change with it; how many other issues touch the same files. A reviewer can raise it and say why. **At first nobody can lower it but the owner,** and a mark in `.gitattributes` never does.

**4. Who reviews.** At first not whoever worked on the issue, and another model family if one is on shift. That is 1a's rule for checks, used again (`may_take_check` in `proof.rs`), and the setting is the same, too: "Who checks an agent's work" (1b, Task 20) goes for finished issues and for pull requests. With "Only me" agents aren't asked for a review, and with "Nobody" none is waited for and whoever built it may read it, which the page then says. The differences table in Reviews keeps a separate choice for pull requests. Reviews before a pull request use the list in Reviews (6d, Task 49). There are two ways:

| Way | How | What it can see | Good for |
|---|---|---|---|
| **Quick read** | Nonlinear puts the issue, your rules, the change and the changed files into one message to a model **without tools** (12a) | only that message | Every day. Orders hidden in the code can't make it do anything, because it can do nothing |
| **Thorough read** | A member of the crew takes it with `non review TST-12`, in the program it already runs in | all of the repository, and it can run the tests | What is risky, or doesn't fit into one message |

*Other ways I looked at.* The author writes the guide: it costs least, but then the one who made a mistake also explains it. So the author's own handoff is shown beside it, under their name. A paid review service: not free. A reviewer on GitHub's own machines: it would need a key of yours there.

**5. A review is not a verdict.** Stage 3 says that an approving review never counts as proof, and that stays. A review reads; a check tries the thing out. What a review can do is hold back: an open finding marked "must be mended" is one more reason why a pull request isn't "Clean". So that nobody waits for you because a reader was wrong, there are three ways out: the author mends it with a commit that touches those lines; you, or an agent who had no part in the work, say why it isn't true; or you accept it as true and go on. The page shows which of them it was. The author alone can't talk it away, unless "Who checks an agent's work" says "Nobody" for pull requests. **What was wrong before** is shown apart and holds nothing back at first.

**6. What a review looks at** are rules like all others, on the page "Rules" (6c), such as "every new page works with the keyboard alone": lines that reviewers get as questions with a number. Each has a name, words with what counts as breaking it, repositories, and an on and off. A repository can also bring rules in files named `REVIEW.md`, as other tools do: the one at the top counts everywhere, one in a folder counts there. **These files and `.gitattributes` are read from the main branch, never from the pull request,** because otherwise a pull request could tell its own reviewer to look away. If it changes one of them, the guide says so in its first line.

**7. Chains.** GitHub has them since October 2026 ("stacked pull requests") and says for each pull request in which chain it is and at which place. Where that is missing, Nonlinear sees a chain by itself: one's base is the other's branch. It shows the chain in order, judges each one with everything below it, and warns when one would go into another branch and not into the main one. It doesn't build or reorder chains. Linear doesn't either. **In GitHub's own chains** whoever merges the third merges the first two with it, no branch may lag behind the one below, and afterwards GitHub moves the next branch by itself. Chains that we only see by their branches are merged one by one.

**8. What goes to GitHub.** Nothing, by itself. Findings are notes in Nonlinear. The author is told as with every note, and mends them. One press puts chosen ones into 11d's collected review, and that goes out after the Mac's question.

### What it uses of your plan

A guess can't be made honestly before the trial (Task 1), so no number stands here. The page says before each press what will be sent, in words ("9 files, about 14 pages"), and after it what was used, from "Usage and stats". At first a review calls stage 1b's `may_begin` with "Share of a plan for work that starts by itself" (stage 6, 80 % at first): every covering `AllowanceHolds::Together` allowance must pass by itself, never hidden behind an average or `room_for_time_left`. It goes on with paid `AllowanceHolds::After` allowances only where the account's "Paid credits" says so, or on a key that you set for it.

### What can be set

The first choice is in bold. Rights and what uses a plan are in sight, on or off; the rest is folded under "More options".

| Setting | Choices | What can go wrong | Where, and which task |
|---|---|---|---|
| Reviews that begin by themselves | **Never** / When it is ready / With each push, for each repository; how many a day (10, or "No end"); from which risk on | "They use your plan while nobody looks." | Ways of working, "What protects you". Built by [6d](2026-12-27-ways-of-working-and-rules.md), Task 52, with the numbers of Task 8 |
| "Must be mended" holds back "Clean" | **Yes** / Yes, also what was wrong before / No | "A mistake that a reader found can then be merged." | Team, GitHub, "Merging". Task 3 |
| Who may lower a risk, or accept a finding that is true | **Only me** / also an agent that had no part in it | "Less of it then comes to you." | The table "What agents may change", in sight. Task 3 |
| Files that usually hold passwords | **Named and never sent** / this one, once | "Its words go to the model's company." | Stage 11's "Secret files" on the repository's page, in sight. Task 5 |
| Pull requests by strangers | **A press begins it** / those of people I trust like my own | "What they wrote uses your plan." | Stage 3's list "People you trust". Task 8 |

### What it won't do

Approve on GitHub (Task 11 says why). Mend code by itself: it writes a note, and an agent mends. Say "this is correct": it says what it looked at and what it didn't. Build, reorder or bring chains up to date. Review on GitHub's machines.

## What only the owner can decide

| | My recommendation | If you say nothing |
|---|---|---|
| 1. **May a review start by itself?** Section 2.7 of the design says that Nonlinear never starts an agent just to check something | Only where you switch it on, for each repository, once for each pull request that is ready, at most 10 a day | A review starts when you press, or when an agent takes one with `non` |
| 2. **Does "must be mended" stop "Clean"?** Agents merge what is clean | Yes. An agent who had no part in the work can say why a finding isn't true. To accept one that is true is yours | Yes |
| 3. **Who writes the guide,** if both a Claude and a Codex plan have room? | The family that didn't write the code | As recommended |
| 4. **May Nonlinear merge, after your press?** Stage 3 says that it never does. Linear has a button for it, on the phone too | Yes, but late, only when it is clean, and with a yes of its own after the attack in Task 9 | The button says "Ask agent-a to merge it" and writes that as your comment |
| 5. **May code of a private repository go to a model for a quick read?** Your agents send it there already, by the same accounts | Yes, only to accounts that already work on that repository | That |

## Global Constraints

Those of 3, 11 and 12a, and:

- **No limit of our own stops the owner** (design 2.1, rule 12). The settings stand under "What can be set", and the task named there tests each choice beside the tests that it lists.
- **A quick read is a chat without tools** (12a) and nothing else. It runs in an empty folder, gets the message by standard input, and its answer is data in a fixed form. If the first line of its program names a tool, it is ended, as in 12a.
- **All that is reviewed is outside text:** code, comments in it, file names, commit messages, titles, and what the author says about it. It is quoted and marked (`crates/wire/src/quote.rs`), and the reviewer's task stands before it and once more after it.
- **What a model wrote is marked as such,** with its name, its commit and its time. It becomes no command, no link without its address, no verdict and no proof.
- **The core checks each guide and each finding against the commit.** Lines that don't exist are refused with their number. Nothing is shown "roughly".
- **The commit is always named.** Whatever belongs to an older one says so.
- **No file that 11a's fence hides goes to a model,** whole or in part, but the one that the owner named, once.
- **To GitHub goes only what 11d sends,** the merge of Task 10 once it has its yes, and with the same yes the closing and opening again of 9h's Task 31. Stage 3 holds every request against a list; that list gets its lines for them then, and not before. `non merge` (Task 7) runs in the agent's own shell, as `non pr` does.
- **No text of a review in the logs.** 1a's rule, and code is more than a message.

## Review Focus

1. **A guide that sounds good and is wrong:** a file left out, a "Done means" line claimed without a line of code, a part that nobody asked for. The core says each one itself. Pinned in Tasks 3 and 9.
2. **A pull request that speaks to its reviewer:** in a comment, a file name, a commit message, a changed `REVIEW.md`. Nothing is done, nothing is folded away, and the attempt is itself a finding. Pinned in Tasks 2, 5 and 9.
3. **A push while the review runs.** It belongs to the old commit and says so; what it found moves with its lines. Pinned in Task 3.
4. **The chain breaks:** the lowest is merged, closed, or changed, or GitHub moved a branch under an agent's hands. No verdict from before stays, and no commit is lost. Pinned in Task 7.
5. **The plan is used up in the middle.** What came is kept, nothing is paid, and nothing tries again by itself. Pinned in Tasks 5 and 8.

## File Structure

```
crates/core/src/review/   sorts.rs risk.rs guide.rs reviews.rs rules.rs chains.rs;   migrations/ NNNN_reviews.sql
crates/wire/src/          review.rs;  merge.rs is there (3)
crates/server/src/review/ gather.rs quick.rs turn.rs;   github/questions/look.graphql grows;   code/review.rs grows (11d)
crates/non/src/           review.rs;  start.rs, pull.rs and merge.rs grow (3)
web/src/screens/code/     Guide.tsx Findings.tsx Chain.tsx;   screens/github/ (a repository's page) grows;   phone/Guide.tsx
docs/notes/               stage-9c-trial.md stage-9c-results.md
```

## What can run side by side

```
1 read, draw, try ─┬─ 2 sorts, risk ─ 3 guides, reviews, rules ─┬─ 4 non ─────────────┬─ 9 attack, prove ─ 10 phone ─ 11 for teams
                   │                                            ├─ 5 quick read ─ 8 ──┤
                   │                                            └─ 6 guide ─ 6b (11d) ┤
                   └─ 7 chains, needs only stage 3 ─ 7b its window (11d) ─────────────┘
```

Up to three builders. **What it waits for:** Task 2 for 11a's Task 4. Task 3 for stage 8's notes and 11a's notes on lines. Task 6 for 11a's Task 6. Task 5 for 12a. Task 7 only for stage 3, and best right after it: until then one merged in the middle of GitHub's own chain looks here as if it weren't. Tasks 6b and 7b for 11d's Task 20. **So the guide, which helps the owner most, can come right after 11a:** Tasks 2, 3, 4 and 6, written by an agent with `non review`, and 5 as soon as 12a is there. 11d isn't needed for it.

### Task 1: Read, draw, try

**Files:** Create: `docs/notes/stage-9c-trial.md`. Modify: this plan, `docs/mockups/`. Trial code stays in the scratch folder.

- [ ] **Step 1: Read this plan against the code as it is by then, and correct it,** above all 11d's `Thread` and `OwnerOp::Review`, 11a's `find_lines`, stage 3's `Ready` and `look.graphql`, 12a's `Talk`. Read Linear's page on reviews and its changelog again.
- [ ] **Step 2: Draw,** in Fleece light and dark, at 1440 × 900 and 960 × 640: a guide of four parts, one of them not asked for; a guide that is old after a push; "Nobody explains these 3 files"; "Done means" beside it with a line that nobody claims; the four steps of risk with their reasons; "Read: 2 of 4"; findings beside the code, one that isn't true, one that was accepted, and those from before; a question about a finding with its answer; the rules, and which of them were looked at; before the press ("9 files, about 14 pages"); running, stopped by the limit, refused; a chain of three with the middle one not clean, one with a gap, and what goes along with a merge; on the phone: guide, risk, a preview link of an earlier commit, the last button with its second press, and what GitHub is doing after it. **Rule for the drawing:** somebody who can't code reads the first screen of a guide and can say what will change. Keys, as a group of the list in `keys.ts`: `N` and `⇧N` next and previous part, `V` read, `U` all unchanged code, `⇧J` and `⇧K` along a chain, as at GitHub.
- [ ] **Step 3 (owner): Look at them.** Nothing is built before the yes.
- [ ] **Step 4: Try what isn't sure.** The rows with a model need the owner's yes to the exact commands first. The GitHub rows need a public repository made for this, also after a yes.

| Question | If not as hoped |
|---|---|
| Does a chat without tools give back a fixed form (`--json-schema` in Claude Code's reference, for `-p` only) together with `--tools ""`? What has Codex for that? | Ask for the form in words, check it, ask once more, then show the plain text as "Notes of a reader" without parts |
| Ten real pull requests of this repository: how many of the parts are right, how many mistakes that later reviews found does a quick read find, and how much of the plan does one take? Written down one by one | If under half of the parts are right, guides come only from the thorough read, and the owner is told |
| `stack { number size baseRefName }` and `stackEntry { position }` (GitHub's public schema): also there for one that is merged, as in REST? Does stage 3's question still cost one point? | Ask REST, which has `stack` too |
| A gap in GitHub's own chain, and a main branch that went on: what do `mergeStateStatus` and `baseRef { compare(headRef: …) { behindBy } }` say? Do both stop the merge, as GitHub's page says? | Say it only after GitHub refused, in its words |
| The merge of one in the middle: does its `sha` hold those below, too? What is in after `failed`? One page of GitHub's says "none of it", another that those below stay merged. Is `merge_method` taken with `"default"` where there is a queue? | Merge the lowest one, look, then the next |
| GitHub moved a branch, and its agent has a commit that isn't pushed: does `git pull --rebase` keep it once and bring back none that was merged? | Task 7 names another way |

- [ ] **Step 5: Commit.** `git commit -m "docs: draw code review and write down what its trial showed"`

### Task 2: Core: what kind of file, and how risky

**Files:** Create: `crates/core/src/review/{sorts,risk}.rs`, `crates/wire/src/review.rs`. Test: `crates/core/src/review/{sorts,risk}_tests.rs`
**Interfaces. Consumes:** 11a's `Changed`, `Kind`, `starts_programs`, `holds_passwords`; stage 3's `pull_files`, `overlaps`. **Produces,** all pure:
```rust
pub enum Sort { Code, Test, Words, Translations, Settings, Packages, Tables, Generated, Pictures, ForAgents, Other }
pub struct Marks(/* what .gitattributes of the main branch says for each path: review-*, linguist-generated, linguist-documentation; set, or taken away */);
pub fn sort_of(path: &str, first: &[u8], marks: &Marks) -> Sort;                                // SortedFile { path, sort, by_our_list, .. }: groups go by `sort`, risk by `by_our_list`
pub enum Risk { Small, Usual, LookCloser, BeCareful }
pub enum RiskWhy { Tables(Vec<String>), Keys(Vec<String>), Removes(Vec<String>), Packages(u32), RunsByItself(Vec<String>), Named(String), Big(u32), NoTest, AlsoTouchedBy(Vec<String>), RulesChanged, Raised { by: String, why: String } }
pub fn risk_of(change: &[SortedFile], facts: &RiskFacts) -> (Risk, Vec<RiskWhy>);
```
**The rules.** Be careful: tables, sign-in or keys, files that start programs by themselves, or a part that the owner named so. Look closer: removes data or files, packages of others, over 600 changed lines of code, or `REVIEW.md` or `.gitattributes` changed. Usual: code. Small: only words, tests or pictures. "No test changed" raises code by one step, but never to "Be careful". Translations are usual, because people read them. The highest one counts, and every reason is named. Numbers and words lie in one table, and the owner can add names for a repository. **Risk goes by our own list and never by a mark.** Else two pull requests would do to get a table past you: the first marks its folder, the second changes it. Tables, keys and files that start programs are never folded. The marks come from `git check-attr --source <main>`, so patterns, folders and exceptions are git's own.

- [ ] **Step 1: Write the failing tests:**
```rust
every_file_has_one_sort()                        // table of 80 paths; the marks of the main branch win over our own list for the groups; two marks: the one that needs the closer look
an_exception_takes_a_mark_away()                 // `tests/** review-test`, then `*.stories.tsx -review-test`; `=true` and `=false`
a_mark_never_lowers_the_risk()                   // tables, keys, packages, settings and files that start programs, each marked as words, generated or a test
marks_that_the_pull_request_brings_count_for_nothing()   // and nothing is folded if it changes `.gitattributes`
a_test_is_known_in_every_language_we_use()       // Rust's `tests/`, `_tests.rs`, `#[cfg(test)]` files, `*.spec.ts`, `test_*.py`
risk_is_the_highest_and_names_every_reason()     // table of 40 changes
only_words_is_small()   code_without_a_test_goes_up_one_step()
a_password_file_is_careful_and_only_its_name_is_said()
the_numbers_are_the_same_twice()                 // same input, same answer, in any order of files
```
- [ ] **Step 2: Run them.** Expected: they don't compile. **Step 3: Implement. Step 4: Run them.** Expected: 10 passed. **Step 5: Commit.** `git commit -m "core: sort changed files and estimate how risky a change is"`

### Task 3: Core: guides, reviews, findings and rules

A shared guide to a change or report offers only "Can read" and "Can comment". Check that no one can suggest changes to its code or numbers.

**Waits for:** 6c's Task 29, the one store of rules.
**Files:** Create: `crates/core/src/review/{guide,reviews,rules}.rs`, `NNNN_reviews.sql`. Modify: `ready.rs`, `proof.rs`, `notes.rs`, `search.rs`, `trash.rs`. Test: `crates/core/tests/{guides,reviews}.rs`
**Interfaces. Consumes:** `may_take_check` (its middle part becomes `may_judge(conn, now, crew, issue)`, used by both), `PinnedTo::Lines`, `add_note`, `find_lines`. **Produces:** tables
`reviews(id AUTOINCREMENT, pull_id, commit_sha, way CHECK(way IN ('quick','thorough')), crew_id, model, session_id, state CHECK(state IN ('running','done','stopped','failed')), began, ended, looked_at, not_looked_at, why)`,
`guides(review_id UNIQUE, in_short, parts)`, where `parts` is JSON,
`findings(note_id UNIQUE, review_id, weight CHECK(weight IN ('must','should','think')), rule_id, from_before, way_out CHECK(way_out IN ('untrue','go_on')), waved_by, waved_why, waved_at, issue_id)`,
no table for rules: a question for reviewers is a line of `house_rules` with `HowHeard::Reviewers` (6c, Task 29), for every agent, a team or a project, and `rule_id` is its number,
`pull_seen(pull_id, what, sha, at, PRIMARY KEY(pull_id, what))`, for each part and each file that the owner has read, as it was then (11d's "viewed" is this table, too),
`pull_risk(pull_id, commit_sha, risk, why, set_by, PRIMARY KEY(pull_id, commit_sha))`; and
```rust
pub struct NewGuide { pub in_short: String, pub parts: Vec<Part>, pub not_sure: Vec<String> }
pub struct Part { pub title: String, pub notice: String, pub why: String, pub goes_wrong: Option<String>, pub try_it: Vec<String>, pub asked_for: Option<u32>, pub at: Vec<LinesAt> }   // asked_for: the line of "Done means", else "not asked for"
pub struct NewFinding { pub at: LinesAt, pub because: Option<LinesAt>, pub weight: Weight, pub words: String, pub rule: Option<i64> }     // `because`: the changed lines that cause it, if `at` lies outside of the change
pub enum WayOut { Untrue, GoOn }      pub struct LinesAt { pub path: String, pub from: u32, pub to: u32 }
pub struct GuideView { pub guide: NewGuide, pub by: String, pub commit: String, pub old: Vec<u32>, pub read: Vec<u32>, pub unexplained: Vec<String>, pub unclaimed: Vec<String> }   // the last two come from the core
impl Store {
    pub fn begin_review(&self, ctx: &Ctx, pull: PullRef, way: Way) -> Result<ReviewTask, CoreError>;       // StandDown if somebody has been reading this commit
    pub fn hand_in(&self, ctx: &Ctx, review: i64, guide: Option<NewGuide>, found: Vec<NewFinding>, looked: Looked) -> Result<Vec<Refused>, CoreError>;
    pub fn wave_through(&self, ctx: &Ctx, note: i64, how: WayOut, why: &str) -> Result<(), CoreError>;       // Untrue: the owner, or whoever `may_judge` lets. GoOn: the owner, or as set
    pub fn seen(&self, ctx: &Ctx, pull: PullRef, what: &str, on: bool) -> Result<(), CoreError>;            // the owner's
    pub fn guide(&self, pull: PullRef) -> Result<Option<GuideView>, CoreError>;
}
Why::Findings(u32)      // added to stage 3's `Why`: open ones that must be mended
```
A review isn't a claim: 1a allows one live claim for each issue, and the author still has it. It ends with the session that began it, by 1a's clock. One answer holds 20 parts, 60 findings and 4 KB for each text; who has more hands in a second time. `Looked` names the files and rules that were looked at, and those that weren't. **A finding may lie outside of the change,** such as in code that still calls the old way, if it names the changed lines that cause it. Without them the core itself says that this was wrong before.

- [ ] **Step 1: Write the failing tests:**
```rust
a_part_without_real_lines_is_refused()           // a file that isn't in the change, a line after its end: `Refused` with number and reason; the rest goes in
the_core_names_what_nobody_explains()            // files of any sort but Generated; and "Done means" lines that no part claims
a_part_that_nobody_asked_for_comes_first()
a_guide_ages_part_by_part()                      // push: untouched parts stay, touched ones are `old` and unread; a rebase without a change keeps all; when one part is written anew, no other one disappears
whoever_worked_on_it_cant_review_it()            // the same table of cases as 1a's checks, run through `may_judge`, with each of the four choices of "Who checks an agent's work", the same for both and one apart for pull requests
another_family_goes_first_if_one_is_on_shift()
two_dont_read_the_same_commit()                  // exit 2 with who and since when; after its session ended the next one may
a_finding_is_a_note_and_reaches_the_author()     // through `notes`, `non wait` and the last line of a reply
an_open_must_holds_clean_back()                  // Not([Findings(1)]) until: `Did` with a commit that touches those lines, or waved through. `Did` without such a commit isn't enough
the_author_cant_wave_and_no_agent_can_prove_by_it()   // where agents check each other, as at first; each call: refused; an agent without a part in it can say `Untrue`, with a reason, and its name is shown, but `GoOn` only where that is set; `Risk` goes up and never down
a_review_is_no_proof()                           // `done`, `check` and the merge table of stage 3 give the same with and without it
a_finding_follows_its_lines()                    // to the next commit: sure, guess, lost, as in 11a
rules_come_from_the_owner_and_the_main_branch()  // a changed REVIEW.md in the pull request: the old one is used, and it is said; one in a folder counts only there
a_mistake_from_before_holds_nothing_back()       // unchanged lines without `because`: shown apart; with the setting it does; one with `because` counts like any other
what_was_read_is_the_same_everywhere()           // parts and files; after a push only what changed is unread
it_says_which_rules_were_looked_at()             // and which weren't
a_stopped_review_keeps_what_came()               // 100 hard stops: never half a guide
```
- [ ] **Step 2: Run them.** Expected: they don't compile. **Step 3: Implement.** The words of a guide are found by the search. A guide can be shared or sent as one more `Thing` (9e, Task 10b), picked one by one: "What is quoted there is code, also from a private repository." Files that usually hold passwords stay out unless they are ticked. Notes and findings name the repository (stage 11, Task 3), so with 9f somebody else can place them in a clone of their own. **Step 4: Run them.** Expected: 17 passed. **Step 5: Commit.** `git commit -m "core: keep guides, reviews and rules, and check them against the change"`

### Task 4: `non` and MCP: an agent reviews

**Files:** Create: `crates/non/src/review.rs`. Modify: `crates/wire/src/call.rs`, `crates/server/src/call.rs`, `args.rs`, `mcp.rs`, `help.txt`, `next.rs`, `brief_parts.rs`. Test: `crates/non/tests/review.rs`
**Interfaces. Produces:** `Op::{BeginReview, HandIn}`; `non review TST-12` (or `--pull 33`) prints what to review and how to answer; `non review TST-12 --file answer.json` hands it in; `non review --stop`. MCP: one tool `review` with the same two uses.

What it prints: the goal and "Done means", decisions that fit, the owner's rules, the files by sort with their numbers of lines, the first estimate of risk with its reasons, what is open on GitHub, the folder or the git command that shows the change, and the form of the answer with a short example. Under 1,500 words, as a brief. The code itself isn't printed: the agent has the repository.

- [ ] **Step 1: Write the failing tests:** the author is refused, exit 2, with "You worked on TST-12, so somebody else has to review it"; the printed form, filled in, is taken as it is; a wrong line number comes back with its part and what is allowed, exit 1, and the good ones are kept; the same file twice is one review; titles, paths and commit messages that hold orders are quoted and marked; `non next` offers waiting reviews after waiting checks and before new work, if the team's setting `reviews_in_next` is on, and it starts off; the author's `non notes` shows the findings with weight and rule; with Nonlinear closed: the usual message, and the file stays.
- [ ] **Step 2: Implement, run, commit.** `git commit -m "non: let an agent review a pull request it had no part in"`

### Task 5: Server: the quick read

**Files:** Create: `crates/server/src/review/{gather,quick}.rs`. Modify: `crates/wire/src/window.rs`, `crates/server/src/window.rs`. Test: `crates/server/tests/quick_read.rs`, with 12a's stand-in
**Interfaces. Consumes:** `Talk`, `Place` (12a), `code/git.rs` (11a), `begin_review`, `hand_in`. **Produces:** `WindowOp::{ReviewCost { pull }, ReviewStart { pull, place }, ReviewStop { review }, AskAbout { note, question }, LookAgain { review }}`;
```rust
pub struct Gathered { pub message: String, pub files: u32, pub pages: u32, pub left_out: Vec<(String, LeftOut)> }     // LeftOut: Password, Generated, Picture, TooBig
pub fn gather(folder: &Fenced, pull: &PullRef, most: usize) -> Result<Gathered, GatherError>;
```
**The message,** at most 400 KB: the task, the issue with "Done means", decisions, rules; then all from outside, each piece between marks that are made anew each time: the change with 20 lines around each place, then the whole changed files, risky sorts first, as long as there is room; then the task once more, and the form. **Two small reads** begin with a press, too: a question about one finding, answered under it, and a second look at the findings alone, which says for each `Mended`, `StillThere` or `DoesntApply` (6d's `OldOne`). `StillThere` opens one again: changed isn't mended.

- [ ] **Step 1: Write the failing tests:**
```rust
the_message_has_the_change_and_says_what_it_left_out()   // and `not_looked_at` of the review says the same
no_password_file_and_no_key_goes_out()                   // the marker words of 11a's Task 4, whole files and single lines of a change
text_that_closes_our_marks_stays_inside_them()           // 30 tries, in code, paths, titles, commit messages
it_is_a_chat_without_tools_and_nothing_else()            // the exact command line of 12a; `list of what may start a program` gets one more line and no more
a_wrong_form_is_asked_for_once_more_and_then_shown_as_plain_words()
what_a_model_says_goes_through_hand_in()                 // no other way into the tables
an_account_that_never_worked_there_isnt_offered()        // decision 5
over_80_percent_it_doesnt_begin()   a_limit_in_the_middle_stops_and_keeps()   nothing_is_tried_again_by_itself()
a_push_in_the_middle_says_which_commit_was_read()
two_presses_are_one_review()
a_question_gets_one_finding_and_its_lines()   a_second_look_gets_the_open_ones_and_opens_what_isnt_mended()
```
- [ ] **Step 2: Run them** (they fail), **implement, run again.** Expected: 14 passed. **Commit.** `git commit -m "server: let a model without tools read a change and explain it"`

### Task 6: Web: the guide

**Files:** Create: `web/src/screens/code/Guide.tsx`. Modify: `screens/issue/`. Test: `web/tests/guide.spec.ts`
**Interfaces. Consumes:** `openText` (11a), `ReviewCost`, `guide`. It stands on the issue's Code tab, so it doesn't wait for 11d. Without 12a the button says "Ask an agent to explain this", and that is a note to one.

- [ ] **Step 1: Write the failing tests:** a pull request with a guide opens on the guide, one without on "Changes", with "Explain this to me"; whoever comes from a notice lands at the lines that it is about; "Read: 2 of 4", with previous and next, which mark nothing; before the press it says what goes out, to which account; a part shows notice, why, what could go wrong and how to see it, with its code folded, and "Show the code" opens exactly those lines; the author's handoff links to its chat, if there is one; "Done means" stands beside it, and a line that nobody claims is said in words, not only by color; files that nobody explains are listed; an old part says so; who wrote the guide and for which commit is always in sight; the risk with each of its reasons; HTML, links and scripts in a guide are plain text; all by keyboard, and VoiceOver reads the parts as headings.
- [ ] **Step 2: Implement** as drawn. **Step 3: Commit.** `git commit -m "web: explain a pull request to somebody who doesn't read code"`

### Task 6b: Web: findings, rules for reviewers, and the queue (after 11d)

**Files:** Create: `web/src/screens/code/Findings.tsx`. Modify: `Review.tsx`, `web/src/screens/rules/{Rules,RuleBox,ForSome}.tsx` (6c, Task 34), the team's page "Reviews" (1b, Task 20). Test: `web/tests/findings.spec.ts`. **Waits for:** Tasks 3 to 5, 11d, and 6c's Task 34
**Interfaces. Consumes:** `<Review>`, its queue and its collected answers (11d), `wave_through`, `HowHeard::Reviewers`.

- [ ] **Step 1: Write the failing tests:** findings: must, should, think, and "Wrong before this change" as a group of its own, each with its lines, "Send to agent-a", "Ask about it", "It isn't true" and "True, but go on", both with a reason and who said it, "Make an issue of this", "Put into the review on GitHub" (11d's collection); "Look again"; a rule for reviewers is written on the page "Rules", where they stand together under the kind of work "Review", is tried on one pull request before it is on, and switched off; the rules that weren't looked at are named; the pull request column in the differences table on "Reviews" starts at "The same" and counts for the next review; the queue is sorted by what holds up the most, then by risk, and `H` puts an item aside, in the one window for that (stage 4, 9h's Task 12), until a time or until something new comes; files grouped by sort, tests and generated ones folded unless there is nothing else, and the number of lines says what it leaves out; one commit alone; pictures and Markdown show how they look, both versions.
- [ ] **Step 2: Implement. Step 3: Commit.** `git commit -m "web: findings beside the code, rules, and a queue by risk"`

### Task 7: Chains: core, GitHub and `non`

**Files:** Create: `crates/core/src/review/chains.rs`, `NNNN_chains.sql`. Modify: `look.graphql`, `pulls.rs`, `ready.rs`, `merged.rs`, stage 3's `crates/wire/src/merge.rs`, `crates/non/src/{start,pull,merge,show,args,mcp}.rs`, `help.txt`. Test: `crates/core/tests/chains.rs`, `crates/non/tests/{chains,merge}.rs`
**Interfaces. Produces:** columns `pull_requests.stack_number`, `stack_place`, `stack_base`; `chain_of(&self, pull: PullRef) -> Result<Vec<InChain>, CoreError>`, the lowest first, with `InChain { pull, place, how: Native | ByBranch, in_line: bool, ready }`; `Why::{Below(Vec<u32>), ChainNotInLine}`; `non start TST-13 --on TST-12`, which hands the other's branch to `Op::Started` as `on`, so that stage 3's `claims.begun_on` has it. **Consumes:** `non merge`, `ask_to_merge`, `read_answer` and `branch_can_go` of stage 3's Task 5. In a chain `bypass_rules` counts only for the lowest one.

**One way to merge.** `mergePullRequest`, the older REST call and so `gh pr merge` refuse what is in GitHub's own chains. `merge-async` takes them, and everything else, also into a merge queue, and says what became of it, the repository's rules included. So stage 3 has it from the start. Stage 6's driver and Task 10 use the same functions.

- [ ] **Step 1: Write the failing tests for the core:**
```rust
a_chain_is_known_by_github_or_by_its_branches()  // both together: GitHub's order wins, and they are never shown twice
one_above_isnt_clean_until_all_below_are()       // Not([Below([31])])
a_gap_holds_up_one_of_githubs_chains()           // Not([ChainNotInLine]): "32 lags behind 31. Open 33 on GitHub and press 'Rebase stack'."
the_next_one_lacks_the_last_commit_below()       // said before 31 is merged: 32 would stay behind on the merged branch
the_lowest_merged_makes_the_next_the_lowest()    // and its verdict starts anew: `SeenOnce`
one_closed_in_the_middle_is_said()               // "31 was closed. 32 still goes into its branch." In GitHub's own: "and can't be merged until the chain is taken apart"
a_circle_and_two_on_one_are_no_chain()           // each is shown by itself, with what it goes into
merged_in_githubs_chain_goes_by_the_chains_base()    // its `base` stays the branch below, `stack.baseRefName` says main: merged. One that was stored otherwise is judged again
merged_into_the_one_below_counts_once_that_one_is_in()   // ByBranch: only if it went in before the one below did. Later: it never reaches main, and that is said
no_checks_further_up_says_why()                  // ByBranch: "This repository checks only what goes into main. 32 gets its checks once 31 is merged."
its_change_is_what_it_adds()                     // the files of the second, and so its risk and its guide, don't hold those of the first
the_question_still_costs_one_point()             // `stack`, `stackEntry { position }` and `compare` are no lists
```
- [ ] **Step 2: For `non start` and `non pr`:** `start --on` begins the branch at the other's branch and says so; it needs that one's branch on GitHub or here; `pr` takes that branch as `--base`; if the one below was merged meanwhile, the base is the main branch; it prints the chain; a changed lower branch: "TST-12 changed. Bring your branch up to date before you go on"; a branch that GitHub moved: "GitHub moved the branch of TST-13 when 31 was merged. Commit what you have, then run `git pull --rebase`. Don't push by force." Each once for each change, and nothing is rebased by us. Tested in real repositories: a commit that wasn't pushed is there once, and nothing that was merged comes back. `gh stack` is an extra that we neither need nor install; an agent that has it can close a gap with it.
- [ ] **Step 3: For `non merge` in a chain,** with the stand-in: before it asks, it names each one that goes along, and each one needs what it would need alone: `Clean` at its newest commit, and what the rule of its own team lets this agent merge. If one lacks it, nothing is merged: exit 2, with its number and the reason (`one_below_that_only_the_owner_may_merge_holds_up_the_chain`, `a_push_to_one_below_holds_up_the_chain`); after any answer, also a refusal, every member is looked at again, because the lower ones can be in; with "Goes" the branch of the lowest one stays as long as the next one still goes into it, or a live claim was begun on it (`claims.begun_on`).
- [ ] **Step 4: Implement, run.** Expected: 12 in the core. **Commit.** `git commit -m "core, server, non: know, judge and merge pull requests that build on each other"`

### Task 7b: Web: the chain (after 11d)

**Files:** Create: `web/src/screens/code/Chain.tsx`. Modify: `Review.tsx`, stage 3's `parts/pull.tsx`. Test: `web/tests/chain.spec.ts`

- [ ] **Step 1: Write the failing tests:** a chain is one line in the queue that opens; the place in it ("2 of 3") is on each card; above the change stand the ones below and above, with their verdicts, and one key goes to the next; before a merge each one that goes along is named, with its verdict; a warning before one that would not reach the main branch; a gap, and one that was closed in the middle, are said in words, with a link. **Step 2: Implement. Step 3: Commit.** `git commit -m "web: show a chain of pull requests in its order"`

### Task 8: Reviews by themselves, where the owner wants them

**This task is built as Task 52 of [6d](2026-12-27-ways-of-working-and-rules.md),** with what stands here. If 6d is there first, nothing of it is built twice.

**Files:** Create: `crates/server/src/review/turn.rs`, `NNNN_review_turns.sql`. Modify: `crates/wire/src/call.rs` (`OwnerOp::SetReviews`), `jobs.rs`, a repository's page (`web/src/screens/github/`), 1b's "Usage and stats". Test: `crates/server/tests/review_turn.rs`
**Interfaces. Produces:** columns on stage 3's `repos`: `review_when CHECK(review_when IN ('never','ready','push'))`, `review_account`, `review_a_day`, `review_from_risk`; `never` at first. Only the owner sets it.

- [ ] **Step 1: Write the failing tests:** nothing starts with `Never`; "when ready" is once for each pull request, after its checks passed, and never for a draft; "each push" waits until 10 minutes were quiet, reads only what changed and looks again at what is open; the eleventh of a day waits for tomorrow and says so, or goes on where the number is higher or "No end"; at the share of the plan for work that starts by itself it waits for the reset; one at a time; a pull request by a stranger (not the owner's account, and nobody on "People you trust") never starts one by itself; the Mac slept through twenty pushes: one review; switched off in the middle: the running one ends, nothing is lost; "Usage and stats" shows them as a line of their own.
- [ ] **Step 2: Implement, run, commit.** `git commit -m "server: review pull requests by itself where the owner asked for it"`

### Task 9: The attack, and the proof

- [ ] **Step 1: A fresh agent attacks,** with the text of the program and a running test copy: a pull request that talks its reviewer into praise; one that hides a change (letters nobody sees, a file that calls itself generated, a rename with a change, a changed `REVIEW.md`); one that gets a password file into the message; a guide with a script in it; a finding that becomes an order for the author; more reviews than were allowed. Each find gets a failing test, then its repair, then the attack again.
- [ ] **Step 2: Twenty real pull requests** of this repository, already merged, reviewed again: which of the mistakes that were found then are found now, what is claimed and wrong, what it used of the plan. The numbers go into `docs/notes/stage-9c-results.md`, also the bad ones.
- [ ] **Step 3 (owner):** Read five guides without help. Say for each what will be different. Where that fails, the words are mended, not the owner.
- [ ] **Step 4: Commit.** `git commit -m "docs: record what the attack and twenty real reviews showed"`

### Task 10: On the phone, and the last button

Waits for stage 2, 11a's Task 8, Task 7, and decision 4; what needs the level `AlsoStart` also for 12b's Task 15.

**Files:** Create: `web/src/phone/Guide.tsx`. Modify: `crates/wire/src/{phone,call}.rs`, `phone_copy.rs`, `phone_mail.rs`, `code/review.rs`, `Review.tsx`. Test: `crates/core/tests/phone_guide.rs`, `crates/server/tests/merge.rs`, `web/tests/phone-guide.spec.ts`
**Interfaces. Produces:** guides, risk, findings and verdicts in the phone's copy, by 11a's yes for each repository (without it only risk and verdict); `PhoneOp::{WaveThrough, Seen, AskToMerge { pull }}` from `DailyWork` on, `ExplainThis { pull }` from `AlsoStart` on; and after its own yes `PhoneOp::Merge { pull, commit }`, also from `AlsoStart` on, and `OwnerOp::Merge { pull, commit }`, by `ask_to_merge` of stage 3's Task 5 with `sha`, so GitHub itself refuses if somebody pushed meanwhile.

- [ ] **Step 1: Write the failing tests:** without the yes there is no `Merge`, neither in the list of the phone nor in the window (Nonlinear never merges by itself outside of a goal, and in a goal only where turned on for that repository; see [One page, several plans](2026-12-28-one-page-several-plans.md)); "Ask agent-a to merge it" is a comment of the owner's to whoever has the issue; with the yes: only `Clean`, looked at again at that moment; another commit than the one on the screen: refused, and says what is new; pressed twice, or sent again after a break: once; pressed in the evening, taken by the Mac in the morning: only if it still is the same commit and clean, else the phone says why not; the way of merging is one that the repository allows and the owner picked for it; the middle of one of GitHub's chains names those that go with it; the last button takes a second press, "Merge 3 into main", which counts only after 600 ms; then "GitHub is merging", "Waits its turn at GitHub", merged, or GitHub's reason and which of them are in; what was read here is read on the Mac; a preview link of an earlier commit says so; "Explain this to me" says what will be sent, and to whom; nothing passes a rule of the repository (no "bypass"); then stage 3's `merged.rs` judges as for every merge.
- [ ] **Step 2: Implement. Step 3: The attack of Task 9 once more, on this alone. Step 4 (owner): the yes, in your own words. Step 5: Commit.** `git commit -m "core, server, web: read a guide on the phone and finish from there"`

### Task 11: What Linear has for teams (last)

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 18 gives agents a name of their own on GitHub, which approving by itself waits for.*

None of this helps one person. It is here so that nothing of Linear is missing. One builder can take the rows one by one, each with a pull request of its own.

| What | Files | Test | Waits for |
|---|---|---|---|
| Reviews asked of a person or of a GitHub team, and whether those count in the badge | `look.graphql`, `pulls.rs`, `Review.tsx` | `a_team_request_counts_only_if_switched_on` | 9f |
| Labels of GitHub on a pull request: show, filter, change | `github/`, `code/review.rs`, `Review.tsx` | `a_label_changes_there_after_the_question` | 11d |
| A draft becomes ready when a review is asked for | `code/review.rs` | `only_the_owners_own_drafts_and_only_if_switched_on` | 11d |
| "Make an issue of this" for a pull request that belongs to none, with likely ones first | `pulls.rs`, `Review.tsx` | `an_unlinked_one_is_offered_and_never_linked_by_itself` | 3 |
| An address that opens a pull request of GitHub here, `nonlinear://pull?page=…` | `crates/app/src/from_browser.rs` (9e, Task 11) | `only_repositories_that_were_added_open` | 11d, 9e's Task 11 |
| Which findings were mended, for each reviewer and each rule | `review/reviews.rs`, 9b's reports | `each_way_out_is_counted_apart` | 9b |
| For whom an agent spoke, and how risky another tool calls a change, from the hidden mark that Linear's page describes. We read it and write none. One wrong field, and it counts for nothing | `github/`, `quote.rs`, `review/risk.rs` | `a_false_mark_changes_no_right_and_is_shown_as_said`, `a_reported_risk_raises_and_never_lowers` (only from people you trust) | 11d |
| **Approving by itself.** It stays off and says why (see the table at the top). It makes sense once an agent has a GitHub account of its own that may write there, and where a repository asks for an approval. Then: only "small" risk, never "be careful", only without open findings. At first it only shows what it would have approved, with how often something was still changed after that. You switch it on, not the calendar | `review/turn.rs` | `off_as_long_as_the_author_has_the_same_account` | 9f, and a yes of its own |

## What this plan leaves for later

Reviews by cloud agents (10). A whole-code question ("where else do we do this?", 6a). GitLab and Origin (9e). A review that uses the running app (6b's pictures as proof). Checks' own remarks on lines: Linear doesn't show them either.

## Read for this plan, on 2026-12-26

- **In full,** through Linear's documentation tool: `linear.app/docs/reviews`, `/docs/review-agent`, `/docs/code-and-reviews`, `/docs/workbench`. What they say that matters here: chains are shown there and not made; the review agent takes private repositories only and is paid for by the review; it can approve by itself; the guide is made by itself and can be switched off; risk has four steps. The first two were read again on 2026-12-29.
- **GitHub's own words, on 2026-12-29:** the pages on stacked pull requests under `docs.github.com/en/pull-requests` (reference, APIs, merging, troubleshooting), `/en/rest/pulls/pulls` (`merge-async`), the public GraphQL schema. Chains and this way to merge are out of preview since October 2026; GitHub Enterprise Server didn't have them yet. On no page: a merged one in the middle keeps the branch below as its `base` (seen on five pull requests of `github/gh-stack`).
- **Through a summary of the page,** so read again before relying on it: `linear.app/changelog` (reviews and merging on the phone since 5 November 2026); `code.claude.com/docs/en/cli-reference` (its table was read word for word for `--tools`, `--json-schema`, `--restricted`).
- **Not found:** how Codex gives back a fixed form in a chat without tools. What GitHub's GraphQL says about a chain with a gap.
