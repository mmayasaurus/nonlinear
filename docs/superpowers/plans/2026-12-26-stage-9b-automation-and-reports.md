# Stage 9b: automation and reports. Short design and implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** What always goes the same way happens by itself, and the owner can ask the history any question about the work and get an answer that can be checked down to each issue.

**Architecture:** An automation is a rule of stage 9a that listens to more, also to the clock. It runs inside the change that set it off, and it can do what `edit` can and make issues. It can't start a program. Every number of this stage comes out of one file, `measures.rs`, which counts from `events`, `claims` and the few tables of readings. The insights, the dashboards, the reports, the updates of 9a and 1b's "Usage and stats" all ask that one file, so the same word means the same number everywhere.

**Tech Stack:** as in 1b, stage 4 and stage 9a, and: d3-scale 4.0 and d3-shape 3.2, for the arithmetic of charts only.

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, sections 1.2, 1.3, 2.1, 2.5 to 2.9 and 2.13 (9b). It builds on 9a (Tasks 3, 4, 8 to 10, 12, 15), on stage 3 (Tasks 2 to 4: what GitHub said, links, what a merge proves), on stage 4 (Task 5: filters) and on 1b (Task 12: the inbox; Task 18b: usage). Starting agents (Task 19) also needs stages 6b and 12b. Features: the rows marked 9b in `docs/linear-parity.md`.

**In plain words, for the owner:** you can say "when this happens, do that", for example "when a check was sent back twice, tell me", or "every Monday, make this issue". Before you switch such an automation on, Nonlinear shows you what it would have done in the last month. You can set how long something urgent may wait. You can ask "how long do bugs take?" and press on any number to see the issues behind it. A short report comes when you want it. You see what is already in a version that people can use, and an agent drafts the list of what is new. Nothing here publishes, ships or starts anything by itself.

## The short design

### What each part is good for when one person works with many agents

Read on 2026-12-26 in Linear's public documentation (`linear.app/docs`) and changelog; hill charts in "Shape Up" (`basecamp.com/shapeup/3.4-chapter-13`). The order of this table is the order of building.

| Part | What it is good for here | Place |
|---|---|---|
| **Automations** | You are the narrowest place: each thing that Nonlinear sorts, tells or files by itself is one that you don't have to notice | First |
| **What has to be there first** (rules before an issue moves) | An issue without a line of "Done means" can't be checked; so it isn't handed out before somebody wrote one | First |
| **Words in commits, and rules for each branch** | Some work reaches the main branch without a pull request that names its issue, and would stay open forever | First |
| **Response-time targets** | Agents don't forget, but nobody takes an urgent issue while all are busy; a target tells you before it is late | First |
| **Daily and weekly report** | "While you were away" says what is new since you looked; a report says what a whole week came to, for you to keep or to pass on | First |
| **Insights** | Where the time goes: with agents it is seldom the work and mostly the waiting, for a check or for you | Second |
| **Time reports** | Hours of agents for each project, for somebody who has to account for them, and to see which kind of work costs most | Second |
| **Releases** | "Done" isn't "people have it"; with several apps and agents that merge at night, you want to see what is out | Second |
| **Changelogs** | Finished work already has its reasons written down, so an agent can draft what is new in a minute | Second |
| **Dashboards** | Several insights on one page; it pays once you ask the same three questions every week | Late |
| **Hill charts** | An agent says whether it still searches or already builds; a point that doesn't move for days shows one that goes in circles | Late |
| **Automations that start an agent** | Work begins while you sleep. It uses your plan while nobody looks, so it has limits and a yes of its own | Late (Task 19) |
| **What only makes sense with several people:** targets in working days, stages of a release with their own owners, dashboards for others | Nothing for one person | Last (Task 21) |

### How it works, and what was chosen

1. **An automation has three lines:** *When* (one event, or a time), *only if* (the filter of a view), *then* (a list of changes). It reads as a sentence, and that sentence is also what the history says.
2. **It never asks an AI by itself.** Linear's automations are run by its agent and cost credits for each run. Ours do fixed things and cost nothing. Where thinking is needed, the automation makes an issue from a template, and an agent on shift takes it like any other: with a claim, a brief, proof and a check.
3. **Before it is switched on, it is tried on the past.** Nonlinear goes through the events of the last 30 days, looks at each issue as it was at that moment, and lists what the automation would have done. "Try it on this issue" runs the real thing and rolls it back.
4. **It doesn't run away.** At first: three steps deep, as in 9a; the same automation touches one issue at most 10 times an hour; more than 200 changes in a minute switch it off, and you are told which and why. The numbers are yours.
5. **Two targets:** how long until somebody takes an issue, and how long until it is done. Beside them stands how long agents waited for you, without a target.
6. **An insight** is a filter, a measure, and one or two things to sort by. Each bar and each dot opens its issues. Under it stands what was left out and why.
7. **A report** is made of the same parts as an update of 9a: counted, then words. It covers fixed days, not "since you last looked". Nobody is asked to check in: what agents did stands in the log.
8. **A release** is something that GitHub already knows: a release there, a tag, or a deployment. Nonlinear finds out which issues are in it by the commits between it and the one before.
9. **A hill position** is somebody's word and never worked out. So it is said in seven words from "Start" to "Done", not in percent, and stands with who and when.

### How each measure is counted

This table is the contract. `measures.rs` has one function for each line, and nothing else may count these things.

| Word on the screen | Counted as | Not counted, and said |
|---|---|---|
| Finished | Status of the kind "done" at the end of the time asked for, and got there within it | Canceled and duplicate; done and reopened |
| From begun to done | From the first claim to work on it to the last time it became done | Issues that nobody claimed; those from Linear from before the import |
| From new to done | From when it was filed to the last time it became done | |
| In Triage | The sum of the times that it stood there | From before the import |
| Waited for you | From each question to its answer, and in "Needs a check" where only you may check; overlapping times count once | |
| Waited for a check | In "Needs a check" until somebody claimed the check, where an agent may | |
| Sent back | Checks that failed | |
| Worked | The minutes of claims to work, less what the Mac slept. A minute in which one session held three issues is a third for each | The owner's own time, unless written down |
| Tokens | 1b's readings for the sessions that worked on it | "Not read" where counting is off or a program doesn't say it, never 0 |

A middle value (half took longer) needs at least 5 issues, the "slowest twentieth" at least 20. With fewer, the dots are shown and no line.

### Open choices

| Choice | Ways, and what each costs | Pick |
|---|---|---|
| "When an issue begins to fit" (Linear has this) | Remember for each rule which issues fit: a second truth that can go wrong. **Compare the row before and after this change:** 9a's `past` gives the row before | Compare. What fits only because a day went by ("overdue") is asked by the clock |
| A time that was missed because the Mac was off | Every missed one, all at once: seven daily reports on Monday. **Once, and it says which were missed** | Once |
| Target and due date | Linear removes the due date when a target is set. **Keep both,** and show whichever comes first | Both: a date that you set doesn't vanish |
| Which commits are in a release | Ask GitHub to compare two commits: 100 for a page, no clone needed. Ask git on the Mac: quick, but only if that clone has fetched. **GitHub first;** git only if the trial shows a gap | GitHub |
| How the Mac learns of a release | Linear gives each pipeline a key, and the build reports in. Our Mac can't be reached from the internet. **Look:** stage 3's queue asks anyway | Look, every minute as for pull requests |
| Numbers inside a report | Count again whenever it is opened: a report from March would change when the counting is improved. **Keep them as they were counted,** with the version of the counting | Keep: people compare what they have read |
| Charts | See below | Our own marks, d3's arithmetic |

**Pieces that exist already,** looked at on 2026-12-26 in the npm registry. A piece has to have a free licence, load nothing, work under `style-src 'self'`, and be readable by a screen reader.

| Piece | Take or leave |
|---|---|
| d3-scale 4.0.3, d3-shape 3.2.1 (steps of an axis, places of points, stacks) | **Take.** ISC, already on our list. Together with what they need about 0.7 MB unpacked, arithmetic only. The marks are SVG made by React, in the colors of the look |
| Recharts 3.11.3 | Second choice. MIT, 9 MB unpacked, brings Redux Toolkit and its own look. The trial measures it |
| visx 4.0.0 | Leave. MIT. More than thirty packages, for kinds of chart that nothing here needs |
| Chart.js 4.6.4, uPlot 1.6.32 | Leave. MIT. Chart.js draws into a canvas, and its own page says that a screen reader can't read what is in there; no bar can get the keyboard. For uPlot the same is assumed, not looked up |
| Observable Plot 0.6.19 | Leave. ISC. Brings all of d3, and draws outside React |

### What can be set

The first choice is in bold. Rights are in sight, on or off; the rest is folded under "More options".

| Setting | Choices | What can go wrong | Where, and which task |
|---|---|---|---|
| Put agents in order | **No** / Yes, in Insights and at "Why?" | "They get different work, so the order can mislead you." | Usage and stats, folded. Task 10. "Who does what" reads it |
| How often one automation may touch an issue in an hour; how many steps deep; how many changes in a minute switch it off | **10; 3; 200,** each also "No end" | "A mistake that goes round in circles stops later." | At the automation, folded. Task 2 |
| Switch it on without looking at what it would have done | **No** / Yes | "It may touch more issues than you think." | At the automation, folded. Task 6 |
| "Don't start without 'Done means'" | **Off** / On, for each team and type | "An agent can stand still until somebody wrote one." | Team, Proof. Task 3. It is one setting, and the rules of [6d](2026-12-27-ways-of-working-and-rules.md) show it |
| May make and change automations | **Only me** / also agents | "An agent can then let things happen that you didn't see." | The table "What agents may change", in sight |
| What an automation of mine may start | **Nothing** / agents, with its limits | "It uses your plans while you aren't looking." | "May Nonlinear begin work by itself?", made in stage 6. The limits stand at the automation. Task 19 |

**People you trust** is stage 3's list: what comes from somebody on it is no event from outside.

### What it won't do
- It publishes nothing, ships nothing, and writes nothing on GitHub. A changelog leaves only as text that you copy, or in a pull request like any other work.
- At first it doesn't rank agents. They stand in the crew's order, and beside each comparison: "They get different work."
- It foretells nothing but what 9a's `pace` says.
- It asks no agent for a status round.

## What only the owner can decide

| | Recommendation | If you say nothing |
|---|---|---|
| 1. **May an automation start an agent** while nobody looks? | Not in this stage's first parts. Later, with limits that you set: a few runs a day at first, only while a plan has room, on paid credits only where the account says so (Task 19) | It stays off |
| 2. **Which automations are there from the start?** | Six recipes, all switched off. Switch on "Tell me when a check was sent back twice" and "A fact whose day to check again has come makes an issue" | All stay off |
| 3. **Should old issues that nobody touches be closed?** | No. A monthly issue "These 23 haven't moved for 6 months" asks you instead | Nothing is closed |
| 4. **Your targets** | Urgent: taken within 1 hour, done within 24. High: done within a week. The rest: none | Off |
| 5. **Which reports, and when?** | Each Monday at 8:00, one for everything. No daily one, because "While you were away" does that | None |
| 6. **Does "Done" wait until it is out?** | No. "Done" goes on meaning "somebody checked it", and the card says "Not out yet" or "Out in 1.4" | As recommended |
| 7. **May insights compare agents?** | Yes, without a ranking, because you want to see which model is good at what | As recommended |
| 8. **The drawings** (Task 1), in four groups: automations; targets and reports; insights and dashboards; releases and hill charts | | Each is built only after your yes |

**A separate yes before it goes live:** automations that start an agent (Task 19), for each one by itself.

## Global Constraints

Those of 1b, stage 4 and 9a, and:

- **No limit of our own stops the owner** (design 2.1, rule 12). The settings stand under "What can be set", and the task named there tests each choice beside the tests that it lists. "No end" and "Never" are `None`.
- **One word, one count.** The table above decides. A page that needs another count gets another word.
- **Each number opens its issues,** also in a report from last year. If one was emptied from the trash since, it says so.
- **Nothing unknown is 0.** `None` in Rust, and words on the screen.
- **An automation is the owner's.** At first only the owner makes, changes and switches on. An agent can propose one as a comment with the text of it; the owner's press makes it real.
- **An event from outside never makes an automation file work that is offered right away,** and never sets an owner, a project or a proof level. What it makes waits in Triage and is marked as from outside. Task 19 never listens to such events at all.
- **Nothing that is required may hold an agent up in the middle of its work.** Only what that agent can add itself may be asked for at `done`, and the refusal is the line to type.
- **GitHub only through stage 3's queue,** within its share, with its closed list of questions. The new questions go on that list.
- **Tables change only by new numbered files,** as everywhere since the first real use.
- **A time that came is a change too.** When the clock ran an automation and it found nothing to do, its history gets one line, because its next time was moved. So no change is without its event.
- **Emptied means gone.** A report keeps numbers of issues and questions, never their text, so 1b's promise holds that an emptied text is nowhere in the folder. Words that somebody wrote into a report or into what is new are texts of their own, with their own place in the trash.
- **No highest number of ours.** Up to 100 automations for each team and 100 for all, 40 dashboards with 24 tiles each, 20,000 issues in one insight and 15 pipelines it is tried that everything stays quick. Past that it goes on and says "This can get slow".
- New pinned versions: d3-scale `4.0.3`, d3-shape `3.2.1` (both ISC), and for types only @types/d3-scale `4.0.9`, @types/d3-shape `3.2.0` (both MIT).

## Review Focus
1. **Automations in a circle or a flood,** also across teams, by the clock, and through issues that they make themselves. They end, are switched off and named, and nobody's own change is lost. Pinned in Task 2.
2. **Orders from outside:** an issue or a commit by a stranger that is written to set something off. Pinned in Tasks 2, 4 and 5.
3. **Two pages that say different numbers for the same thing.** Pinned in Tasks 9 and 20.
4. **Days:** the week in which the clock changes, a Mac that slept through Monday, work past midnight. Pinned in Tasks 7, 12 and 13.
5. **A release that isn't what it seems:** a tag moved to another commit, a squashed or rebased merge, one that was taken back, the very first. Pinned in Task 15.

## File Structure
```
crates/wire/src/      rule.rs (more of When and Effect)  target.rs  insight.rs  report.rs  release.rs
crates/core/src/      automations.rs rule_trial.rs recipes.rs needs_first.rs commit_words.rs targets.rs
                      measures.rs insights.rs dashboards.rs hours.rs reports.rs pipelines.rs releases.rs release_notes.rs hills.rs
crates/core/src/migrations/  NNNN_automations.sql NNNN_needs_first.sql NNNN_branches.sql NNNN_targets.sql NNNN_dashboards.sql
                             NNNN_hours.sql NNNN_reports.sql NNNN_releases.sql NNNN_hills.sql
crates/server/src/github/    releases.rs, questions/{releases,commits}.graphql
crates/non/src/       reports.rs (insight, report, release, notes, hill; one line each in the list of commands)
web/src/parts/chart/  bars.tsx dots.tsx areas.tsx number.tsx scale.ts      (lines are 9a's graph.tsx)
web/src/screens/      automations/ targets/ insights/ dashboards/ time/ reports/ releases/ hills/
docs/notes/stage-9b-trial.md, docs/notes/stage-9b-results.md
```

## What can run side by side
```
1 read, draw, try ─────────┐ (each screen waits for its own drawing only)
2 automations ─ 3 what has to be there ─ 4 commits and branches ─ 5 issues for agents   ──▶ 6 web: automations
7 targets (after 2)                                                                     ──▶ 8 web: targets
9 measures and insights ─ 10 web: insights and charts ─ 11 dashboards
12 hours (after 9) ─ 13 reports (after 9a's 10 and 12)                                  ──▶ 14 web: time and reports
15 releases (after stage 3) ─ 16 what is new                                            ──▶ 17 web: releases
18 hill charts (after 9a's 8)
19 starting an agent (after 6b and 12b, and a yes)              20 prove it             21 for several people
```
**Three lines that hardly touch:** 2 to 8; 9 to 14; 15 to 17. In each, one task with a table at a time, and over all of them one open pull request with a table.

**Who builds what:** one *rule builder* (2 to 5, 7), one *count builder* (9, 12, 13), one *release builder* (15, 16), one *view builder* (6, 8, 10, 11, 14, 17, 18). With the other stages never more than four at once.

**What doesn't wait for 9a's end:** Tasks 9, 10, 11 and 12 (after 9a's Task 9), and 15 to 17 (16 needs 9a's Task 3). `ReleaseOut` is joined to the automations by whichever of Tasks 2 and 15 comes second.

| Shared place | Who else touches it | How |
|---|---|---|
| `migrations/`, `core/src/{store,events,rows}.rs`, `wire/src/{call,rows}.rs`, the generated `web/src/wire/` | 9a and every other stage | One open pull request with a table change at a time |
| `core/src/{rules,rule_effects}.rs`, `wire/src/rule.rs` | 9a Task 4 | This stage only adds to the two lists |
| `core/src/stats.rs`, `screens/usage/` | 1b Task 18b | Task 9 moves its counting into `measures.rs`; its numbers stay the same, and a test holds that |
| `server/src/github/` | 3 | New questions in files of their own, one line each in the closed list |
| `core/src/inbox.rs`, `screens/inbox/` | 2, 4, 9a | New kinds only |

### Task 1: Correct this plan, draw, and try what no documentation says
**Files:** Modify: this plan, `docs/mockups/*.py`, `docs/mockups/project/`. Create: `docs/notes/stage-9b-trial.md`. Trial code stays in the scratch folder
- [ ] **Step 1: Read this plan against the code as it is by then, and correct it.** Read Linear's pages for each part again, and its changelog since 2026-12-26.
- [ ] **Step 2: Try each, and write down what happens:**

| Question | If it doesn't work |
|---|---|
| GitHub's compare: its page says "refs (branches or tags) and commit SHAs" in one place and "Both must be branch names" in another. Does it take two commits by their SHA? | Turn a tag into its commit first; else git on the Mac |
| `mergeCommit` in GraphQL after a merge, a squash and a rebase: is it the same as `merge_commit_sha`, which REST documents for all three? | Ask REST for each merged pull request, once |
| Which fields list tags with their day and releases with their state in GraphQL, and what do they cost by GitHub's formula? | REST, with "only if it changed" |
| The last commits of the main branch with their messages in stage 3's question for each repository: still 1 point? | A question of its own every 5 minutes |
| 2,000 dots as SVG in the Mac's web view, with the keyboard on them; the same with Recharts under `style-src 'self'` | Bundle dots that lie on each other: "14 here" |

- [ ] **Step 3: Draw with the pieces in `kit.py`,** Fleece light and dark, at 1440 × 900 and 960 × 640: the list of automations, one being made, its trial on the past, one that was switched off; a target on an issue in each state, and their settings; a daily and a weekly report; an insight as bars, dots and areas, with a table, with too little to say, and with what was left out; a dashboard being arranged; hours of a week with a correction; a pipeline, a release that is out, one that is planned, "Not out yet" on a card; the draft of what is new; a hill; each empty state.
- [ ] **Step 4:** `check_contrast()`, both sizes. Colors of series are told apart in light and dark and by people who don't see red and green: checked with numbers, not by eye, and each series also has its word at its end.
- [ ] **Step 5 (owner):** Say yes or no to each of the four groups, and decide the points above.
- [ ] **Step 6: Commit.** `git commit -m "docs: draw automation and reports, and record the trial"`

### Task 2: Core: automations, by event and by the clock
**Files:** Create: `crates/core/src/{automations,rule_trial,recipes}.rs`, `NNNN_automations.sql`. Modify: `rules.rs`, `rule_effects.rs`, `store.rs` (`tick`), `inbox.rs`, `crates/wire/src/rule.rs`. Test: `crates/core/tests/{automations,rule_trial}.rs`. **Waits for:** 9a's Tasks 4, 9 and 12

**Interfaces. Produces:**
```rust
pub enum When { EntersTriage, Filed, Becomes(String), Changed(Field), BeginsToFit, GotStuck, LostItsAgent { times: u8 }, SentBack { times: u8 }, Commented(Whom), Answered,                            // Whom takes a person, too (9f). A rule of one's own never runs in somebody else's Nonlinear
  PullMerged, ChecksFailed, ProjectBecomes(String), UpdateOut, CycleEnds, ReleaseOut, TargetNear, TargetMissed, FactDue, Clock(Repeat), OnlyByHand }
pub enum Effect { /* 9a's */ Tell(String), Relate { kind: String, to: String }, EndSnooze }           // Task 5 adds `File`
pub struct Would { pub at: Ms, pub issue: String, pub changes: Vec<(Field, Value, Value)>, pub said: Vec<String> }
pub struct Trial { pub would: Vec<Would>, pub looked_at: u32, pub from: Ms, pub not_known: u32 }
impl Store { pub fn try_on_the_past(&self, rule: &Rule, days: u16) -> Result<Trial, CoreError>;
             pub fn try_on(&self, rule: &Rule, id: &str) -> Result<Would, CoreError>; }               // runs it, and rolls it back
OwnerOp::{RunNow { rule, id: Option<String> }, SwitchRule { rule, on: bool }};  Op::Rules { team }     // agents may read them
// rules: next_at, scope TEXT ('issue', 'project', 'all').   Recipes are data in `recipes.rs`, never rows
// Filter (stage 4) gets `unchanged_for: Option<u16>`, in days; its cases go into `cases.json`, which Rust and TypeScript both read
```
`TargetNear`, `TargetMissed` and `ReleaseOut` are in the list from the start and are set off once Tasks 7 and 15 are in; until then the page doesn't offer them.
- [ ] **Step 1: Write the failing tests:**
```rust
each_when_is_set_off_by_its_event_and_by_no_other()       // table: every kind of event there is, against every When
begins_to_fit_is_told_once()                              // still fitting after another change: silence; out and in again: once more
the_clock_runs_a_rule_for_everything_that_fits_now();  three_missed_mornings_run_once()
the_trial_says_what_really_happened()                     // proptest: switch a rule on, let random things happen, then try the same rule on the same time: the same issues at the same moments. The rule only tells, so it doesn't change the course itself
the_trial_changes_nothing();  try_on_one_issue_rolls_everything_back()       // not one row, no event, no number used up
what_the_past_cant_say_is_counted_as_not_known()          // before the import, and emptied texts
a_flood_switches_it_off_and_names_it()                    // 201 changes in a minute; 11 for one issue in an hour; other numbers, and "No end"; what was done stays and can be undone in one go
a_circle_over_two_teams_and_the_clock_ends()
an_event_from_outside_sets_no_owner_project_or_proof()    // and leaves nothing in To do
an_agent_reads_rules_and_cant_change_them();  /* at first; with the owner's tick it can */  a_switched_off_rule_keeps_its_history()
a_new_version_of_a_rule_says_what_changed()               // history, and "Put back"
the_six_recipes_are_valid_and_off()
```
- [ ] **Step 2: Run, implement, run.** Expected: 15 passed. The six recipes: a check that was sent back twice tells you; a fact whose "check again" day has come becomes an issue; an issue that lost its agent twice tells you; one that becomes urgent while nobody has it tells you; the last open part done: the issue above it goes to "Needs a check"; once a month a list of what hasn't moved for six months. **This task is attacked by a fresh agent.**
- [ ] **Step 3: Commit.** `git commit -m "core: let rules listen to every event and to the clock, and try them on the past"`

### Task 3: Core and `non`: what has to be there before an issue moves
**Files:** Create: `crates/core/src/needs_first.rs`, `NNNN_needs_first.sql`. Modify: `issues.rs`, `claims.rs`, `proof.rs`, `triage.rs`, `team_settings.rs`, `crates/non/src/show.rs`. Test: `crates/core/tests/needs_first.rs`. **Waits for:** Task 2, and stage 4's Task 4 (own fields)

**Interfaces. Produces:** `Gate { ToDo, Done }`; `Need { DoneMeans, Estimate, Priority, Project, Type, Label { group: String }, Own(i64), PullRequest, Handoff }`; `Field::NeedsFirst` of a team: `[{ gate, only_if: Filter, needs: Vec<Need> }]`, kept in `teams.needs_first`; `CoreError::Missing { what: Vec<Need>, type_this: String }`. 9a's `TriageSettings.needs` becomes the gate `ToDo` for issues that come from Triage.
- [ ] **Step 1: Write the failing tests:** `an_agents_new_issue_that_lacks_something_goes_to_backlog_and_says_what` (exit 0, never refused); `the_owner_is_asked_and_can_go_on_anyway` (kept in the history); `done_names_everything_that_is_missing_with_the_line_to_type` (exit 1); `only_what_an_agent_can_add_itself_can_be_asked_at_done` (a project or a proof level is refused when the setting is saved); `issues_that_were_there_before_stay_where_they_are`; `a_rule_that_moves_an_issue_is_held_by_the_gate_too`; `several_at_once_name_each_that_lacks_something`; `an_own_field_in_the_trash_is_asked_of_nobody`.
- [ ] **Step 2: Run, implement, run.** Expected: 8 passed. **Commit.** `git commit -m "core, non: ask for what is missing before an issue moves"`

### Task 4: Core and server: words in commits, and rules for each branch
**Files:** Create: `crates/core/src/commit_words.rs`, `crates/server/src/github/questions/commits.graphql`, `NNNN_branches.sql`. Modify: `pulls.rs`, `merged.rs`, `github/{queue,look}.rs`. Test: `crates/core/tests/commit_words.rs`, `crates/server/tests/github.rs`. **Waits for:** Task 2, stage 3 merged. *(Stage 3 left both here.)*

**Interfaces. Produces:** `commit_words::read(message: &str) -> Vec<(String, How)>`, pure, with the words of stage 3 ("fixes", "part of", "skip"); tables `branch_rules(id, repo_id, pattern, on_merge, position)`, where `on_merge` is a kind of status, "leave it" or "as the team says", and `commits_seen(repo_id, sha, at, by_us)`; `When::PullMerged` gets the branch as a condition.
- [ ] **Step 1: Write the failing tests:** `a_commit_on_the_main_branch_counts_like_a_merge_without_checks` (Needs a check, never Done by itself; the evidence names repository and commit); `a_commit_that_came_with_a_pull_request_counts_once`; `only_commits_since_the_repository_was_linked_count`; `the_first_branch_rule_that_fits_wins` (`release/*`, `main`); `merged_into_a_side_branch_isnt_done` (as in stage 3, unless a branch rule says otherwise); `a_commit_by_a_stranger_moves_nothing` (somebody who can't push there: one line in the inbox); `a_message_with_an_order_is_text`; `a_history_that_was_rewritten_doubles_nothing`; `within_githubs_share` (stage 3's counting stand-in).
- [ ] **Step 2: Run, implement, run.** Expected: 9 passed. **Commit.** `git commit -m "core, server: read issue numbers in commits and follow rules for branches"`

### Task 5: Core: automations that make work for agents
**Files:** Modify: `rule_effects.rs`, `automations.rs`, `next.rs` (the reason). Test: `crates/core/tests/automation_work.rs`. **Waits for:** Task 2, 9a's Task 3

**Interfaces. Produces:** `Effect::File { template: i64, under: bool, owner: Option<String>, once: Once }`, `enum Once { Always, WhileOpen, PerIssue }`; an issue that was made this way says which automation it was and what set it off (`issues.made_by_rule`, `issues.made_for_event`, in `NNNN_automations.sql`, or in a file of its own if that is merged).
- [ ] **Step 1: Write the failing tests:** `an_issue_it_makes_is_like_any_other` (claim, brief, proof, check); `its_brief_says_why_it_exists` ("Made by "Failed checks", because the checks of pull request 33 failed"); `while_one_is_open_no_second_one_comes`; `what_it_made_doesnt_set_it_off_again`; `an_owner_who_has_retired_gets_nothing_and_it_says_so`; `from_an_event_outside_it_waits_in_triage`; `words_of_the_event_are_quoted_and_marked` (they never become the title or a line of "Done means"); `nobody_is_started`.
- [ ] **Step 2: Run, implement, run.** Expected: 8 passed. **Commit.** `git commit -m "core: let automations file work from a template"`

### Task 6: Web: automations
**Files:** Create: `web/src/screens/automations/`. Modify: 9a's `screens/rules/` (it becomes the part for Triage), `screens/{history,team}/`. Test: `web/tests/automations.spec.ts`. **Waits for:** Tasks 1 (first group), 2 to 5
- [ ] **Step 1: Write the failing browser tests:** an automation reads as one sentence, also to VoiceOver, and each part of the sentence is what one presses to change it; "What would it have done?" lists the last 30 days with issue and change, says how many it looked at and what isn't known, and at first has to be opened once before the switch works; "Try it on an issue" says "Nothing was changed"; recipes stand at the top of an empty page; each has "Last ran", how often this week, and what it did, each line leading to its issue; "Take back what it did today" is one undo; one that was switched off stands at the top with the reason; on an issue the history says "by the automation "…"" with a link; what has to be there first is set in a team's settings and says how many open issues lack it now; it copies as text and can be made from such a text, which is shown first.
- [ ] **Step 2: Run, implement as drawn, run.** **Commit.** `git commit -m "web: make, try and switch automations"`

### Task 7: Core and `non`: targets for how long something may wait
**Files:** Create: `crates/core/src/targets.rs`, `crates/wire/src/target.rs`, `NNNN_targets.sql`. Modify: `rows.rs`, `inbox.rs`, `next.rs`, `store.rs` (`tick`), `crates/non/src/show.rs`. Test: `crates/core/tests/targets.rs`. **Waits for:** Task 2

**Interfaces. Produces:**
```rust
pub enum Until { Taken, Done }
pub struct Target { pub id: i64, pub team: Option<String>, pub until: Until, pub only_if: Filter, pub minutes: u32, pub position: i64, pub on: bool }     // 0 minutes: these have none
pub enum TargetState { Runs { due: Ms }, Near { due: Ms }, Missed { since: Ms }, Met { took: Ms }, MetLate { took: Ms, by: Ms } }                      // Near: the last quarter, at most a day
IssueRow.targets: Vec<(Until, TargetState)>;  OwnerOp::{SaveTarget, SetTargetByHand { id, until, due: Option<Ms> }}
// targets(…, trashed_at)   issue_targets(id, issue_id, target_id NULL, until, from_at, due_at, ended_at, how)
pub fn waited_for_owner(conn, issue) -> Ms                                                     // Task 9 takes it over into measures.rs
```
- [ ] **Step 1: Write the failing tests:** `the_first_that_fits_counts` (for each `Until` by itself); `it_runs_from_when_the_issue_was_filed` (and from the change of priority, if that is what made it fit); `a_lower_priority_ends_it_without_a_miss`; `a_new_target_leaves_old_issues_alone` (it says how many it would fit, and asks); `due_date_and_target_stay_both_and_the_earlier_one_shows`; `done_and_reopened_runs_on_from_the_first_day`; `time_that_waited_for_the_owner_is_said_beside_it` ("Missed by 5 hours. 7 hours of it waited for you"); `the_mac_slept_over_three_targets` (one line, with the true times); `each_is_told_twice_at_most` (near, missed); `next_puts_one_that_is_near_before_others_of_its_priority` (a line added to 9a's table, after "Priority"); `an_agent_sees_its_target_in_the_brief`; `5000_rows_with_targets_under_150_ms`.
- [ ] **Step 2: Run, implement, run.** Expected: 12 passed. **Commit.** `git commit -m "core, non: watch how long something urgent waits"`

### Task 8: Web: targets
**Files:** Create: `web/src/screens/targets/`. Modify: `screens/{issue,issues,preferences}/`. Test: `web/tests/targets.spec.ts`. **Waits for:** Tasks 1 (second group), 7
- [ ] **Step 1: Write the failing browser tests:** a mark with words ("Taken within 40 minutes", "Missed by 2 hours"), the same in list, board and issue, and never by color alone; it counts down by itself without the row jumping; filter, grouping and sorting by it; set or taken away by hand from the menu of an issue; the settings show each target as a sentence and "Last month: 14 of 16 met", which opens the two; Preferences says how you are told; a list of a thousand such rows costs no measurable time while it stands still.
- [ ] **Step 2: Run, implement as drawn, run.** **Commit.** `git commit -m "web: show how long something may wait"`

### Task 9: Core and `non`: one place that counts, and insights
**Files:** Create: `crates/core/src/{measures,insights}.rs`, `crates/wire/src/insight.rs`, `crates/non/src/reports.rs`. Modify: `stats.rs` (its counting moves to `measures.rs`), `facts.rs` (9a), `targets.rs`. Test: `crates/core/tests/{measures,insights}.rs`. **Waits for:** 9a's Task 9. No table

**Interfaces. Produces:**
```rust
pub enum Measure { Issues, Points, BegunToDone, NewToDone, InTriage, WaitedForOwner, WaitedForCheck, SentBack, Worked, Tokens, Age }
pub enum By { StatusKind, Priority, Label { group: Option<String> }, Project, Milestone, Cycle, Team, Type, Area, Template, FiledBy, WorkedBy, ModelFamily, Estimate, Target, Release, Own(i64), Day, Week, Month }
pub struct Question { pub only: Filter, pub which: Which, pub from: Option<Date>, pub to: Option<Date>, pub measure: Measure, pub by: By, pub split: Option<By>, pub on_each_day: bool }
pub enum Which { Open, Filed, Finished }                                  // on_each_day: 9a's `flow`, as areas
pub struct Answer { pub cells: Vec<Cell>, pub left_out: Vec<(WhyNot, Vec<String>)>, pub known_from: Option<Date>, pub looked_at: u32, pub too_many: bool }
pub struct Cell { pub by: Key, pub split: Option<Key>, pub value: Option<f64>, pub each: Vec<(String, f64)>, pub middle: Option<f64>, pub slow: Option<f64> }   // each: issue and its own value
impl Store { pub fn insight(&self, q: &Question) -> Result<Answer, CoreError>; }     Op::Insight(Question)
```
Commands: `non insight --measure begun-to-done --by type --finished "last 30 days"`; `--json` gives the whole answer.
- [ ] **Step 1: Write the failing tests:**
```rust
each_measure_is_counted_as_the_table_says()               // one made-up fortnight with 20 issues, each number worked out by hand in the test's comments
an_issue_with_two_labels_is_in_both_bars_and_once_in_the_sum()         // and the answer says "3 are counted twice"
what_is_left_out_is_named_with_its_issues();  a_middle_needs_five_and_a_slowest_twentieth_needs_twenty()
usage_and_stats_says_the_same_as_before()                 // 1b's tests unchanged, and the same numbers through `insight`
an_update_a_report_and_an_insight_agree()                 // the same project and days
three_issues_at_once_share_the_hour();  overlapping_waits_count_once();  tokens_that_werent_read_are_none_and_not_zero()
weeks_begin_as_set_and_hold_both_clock_changes();  today_is_never_a_whole_day()        // marked "until now"
an_agent_asks_only_about_teams_it_works_in_and_sees_no_drafts()
twenty_thousand_issues_in_under_half_a_second()           // and one that is asked again without a change comes from memory
```
- [ ] **Step 2: Run, implement, run.** Expected: 13 passed. **Commit.** `git commit -m "core, non: count everything in one place and answer questions about the work"`

### Task 10: Web: charts and insights
**Files:** Create: `web/src/parts/chart/`, `web/src/screens/insights/`. Modify: `screens/{issues,usage,project}/`, `package.json`, `licenses.json`. Test: `web/src/parts/chart/scale.test.ts`, `web/tests/insights.spec.ts`. **Waits for:** Tasks 1 (third group), 9

**Interfaces. Produces:** `<Bars>`, `<Dots>`, `<Areas>`, `<Number>`, each with `answer`, `measure`, `label`, `onOpen(ids)` and its table; `ticks(from, to, room)`, pure: steps that a person would choose (5 minutes, 1 hour, 1 day, never 7.3).
- [ ] **Step 1: Write the failing tests:** any list has "Insights" at the right (`⇧⌘I`) and asks about exactly what the list shows; measure, "by" and "split by" each from a list that offers only what makes sense; what fits the measure is drawn without asking: counts as bars, times as dots, days as areas; the sentence above it says in words what is seen; a press on a bar filters the list beside it, and "Open these 14" makes it a list of its own; each bar and dot is reached by keyboard and read out with its value; the middle and the slowest twentieth are lines with words, or it says why there are none; what was left out stands below, each reason with its number, and opens; the table beside it can be sorted and copied, and saved as CSV; more than 12 things: the rest are together as "8 others", and can be opened; series keep their color when the filter changes; light, dark, three looks of stage 4, 960 and 1440 wide; no style is added by code that the page's policy refuses.
- [ ] **Step 2: Run, implement as drawn, run.** The charts of "Usage and stats" move to these parts and look as before. **Commit.** `git commit -m "web: ask questions about the work and see the issues behind each number"`

### Task 11: Dashboards
**Files:** Create: `crates/core/src/dashboards.rs`, `NNNN_dashboards.sql`, `web/src/screens/dashboards/`. Modify: `trash.rs`, `favorites.rs`. Test: `crates/core/tests/dashboards.rs`, `web/tests/dashboards.spec.ts`. **Waits for:** Task 10

**Interfaces. Produces:** `dashboards(id, whose, team_id NULL, project_id NULL, name, only_if, position, trashed_at)`, `dashboard_tiles(id, dashboard_id, name, question, shown_as CHECK(shown_as IN ('chart','table','number')), wide, position)`; `OwnerOp::{SaveDashboard, SaveTile}`; `Op::Dashboard { name }`; `What::Dashboard(i64)`; `TrashKind::Dashboard`.
- [ ] **Step 1: Write the failing tests:** `the_filter_of_the_page_and_of_a_tile_both_count`; `a_tile_whose_project_is_in_the_trash_says_so_and_the_others_go_on`; `a_question_from_a_newer_version_is_shown_as_not_known_and_never_saved_over`; `undo_brings_a_tile_back`; `an_agent_reads_one_by_name`; and in the browser: "Add to a dashboard" from any insight; tiles are moved and made wider with the mouse and by keyboard; every tile opens its insight; one new event brings the page up to date within two seconds, without anything jumping; 24 tiles over 20,000 issues are there within two seconds, each as soon as it is ready; it prints on paper. (From 9f on a table that puts people in an order has only those who show that number, its Task 7j.)
- [ ] **Step 2: Run, implement as drawn, run.** Expected: 5 passed in the core. **Commit.** `git commit -m "core, web: put insights together on a page"`

### Task 12: Core and `non`: hours, with corrections
**Files:** Create: `crates/core/src/hours.rs`, `NNNN_hours.sql`. Modify: `measures.rs`, `proof.rs` (`time_spent`), `crates/non/src/reports.rs`. Test: `crates/core/tests/hours.rs`. **Waits for:** Task 9

**Interfaces. Produces:**
```rust
pub struct Hours { pub lines: Vec<HourLine>, pub total: Ms, pub corrected: Ms, pub checks: Ms, pub shared: Ms }     // shared: minutes in which a session held more than one issue
pub struct HourLine { pub day: Date, pub issue: String, pub who: String, pub measured: Ms, pub corrected: Option<Ms>, pub why: Option<String> }
impl Store { pub fn hours(&self, only: &Filter, from: Date, to: Date) -> Result<Hours, CoreError>; pub fn hours_csv(..) -> Result<String, CoreError>; }
OwnerOp::{CorrectHours { issue, who: Option<String>, day, minutes: i32, why }, TakeBackCorrection { id }}
// hour_notes(id, issue_id, crew_id NULL, day, minutes, why, at, taken_back_at)     crew_id NULL: the owner's own time, which nobody measures
```
- [ ] **Step 1: Write the failing tests:** `a_minute_is_counted_once` (three issues, one session; the sum of the parts is the length of the session); `two_agents_on_two_issues_are_two_hours`; `sleep_and_a_clock_that_was_set_are_left_out` (as `time_spent` does); `work_past_midnight_is_split_at_midnight`; `a_correction_stands_beside_what_was_measured` (never over it; it needs a reason); `less_than_nothing_is_refused`; `checks_stand_apart`; `the_sum_is_the_sum_of_the_lines_to_the_minute`; `the_csv_opens_in_numbers_and_starts_no_formula` (a title that begins with `=`, `+`, `-` or `@`); `an_issue_that_changed_projects_counts_where_it_was_that_day`.
- [ ] **Step 2: Run, implement, run.** Expected: 10 passed. On an issue the number of 1a stays ("An agent had it for 3 hours"); in reports it is "Worked", as the table says. In a shared project (9f) hours never go along by themselves. They have a tick of their own, off: "They can see how long you and your agents worked." **Commit.** `git commit -m "core, non: report hours, each minute once, with corrections beside them"`

### Task 13: Core and `non`: reports by the day, the week and the cycle
**Files:** Create: `crates/core/src/reports.rs`, `crates/wire/src/report.rs`, `NNNN_reports.sql`. Modify: `store.rs` (`tick`), `inbox.rs`, `to_tell.rs`, `crates/non/src/reports.rs`. Test: `crates/core/tests/reports.rs`. **Waits for:** Task 9, and 9a's Tasks 10, 12 and 15

**Interfaces. Produces:**
```rust
pub enum ReportKind { Day, Week, Cycle, Hours }
pub struct ReportPlan { pub id: i64, pub kind: ReportKind, pub of: Scope, pub repeat: Repeat, pub words_by: Option<String>, pub on: bool }      // words_by: a crew member; None: only what was counted
pub struct Report { pub id: i64, pub kind: ReportKind, pub from: Ms, pub to: Ms, pub parts: Vec<(i64, Facts)>, pub waits: Vec<i64>, pub missed: Vec<String>, pub out: Vec<String>, pub before: Option<i64>, pub words: Option<String> }
OwnerOp::{SaveReportPlan, ReportNow { kind, of, from, to }};  Op::{Reports, Report { id }, ReportWords { id, text }}
// report_plans(…, next_at, trashed_at)   reports(id, plan_id NULL, kind, of, from_event, to_event, from_at, to_at, counted, form, words, words_by, at)
```
- [ ] **Step 1: Write the failing tests:** `a_report_holds_exactly_its_days` (the first and last minute; both clock changes); `two_in_a_row_leave_nothing_out_and_tell_nothing_twice`; `a_week_says_what_changed_since_the_last` ("12 finished, 4 more than the week before", and nothing if the week before isn't whole); `a_day_on_which_nothing_happened_makes_none`; `the_mac_was_off_on_monday` (made when it wakes, for the right days); `a_cycle_says_planned_added_done_and_moved_on`; `the_report_is_there_at_its_time_and_the_words_come_when_they_come` (nobody waits for an agent; after a day without words it says "No words were written"); `an_agent_writes_words_and_no_number`; `an_old_report_says_what_it_said` (an issue reopened later; one emptied from the trash: "1 was emptied since"); `it_copies_as_markdown_with_links_that_work_here_only`.
- [ ] **Step 2: Run, implement, run.** Expected: 10 passed. The marker word of 1b's Task 5 is looked for once more, with a report over an emptied issue. A report can be shared or sent as one more `Thing` (9e, Task 10b), without its hours unless they are ticked. On the phone a report is one line in the inbox with its kind and days, never its content in a notice. **Commit.** `git commit -m "core, non: make reports for a day, a week and a cycle"`

### Task 14: Web: time and reports
**Files:** Create: `web/src/screens/{time,reports}/`. Test: `web/tests/{time,reports}.spec.ts`. **Waits for:** Tasks 1 (second group), 12, 13
- [ ] **Step 1: Write the failing browser tests:** a report reads from top to bottom in two minutes: what waits for you, what was finished for each project, what got stuck, what was late, what is out; every number opens its issues and comes back to the same place; counted parts and words are told apart; the last ones are listed, and one can be laid beside the one before; a plan is made as a sentence with the next three days; a week of hours as a table by project and day, with agents or issues unfolded; a correction is made in its cell, asks why, and shows both numbers; it says in one line how the minutes of several issues at once were shared; CSV; both print on paper.
- [ ] **Step 2: Run, implement as drawn, run.** **Commit.** `git commit -m "web: show hours and reports"`

### Task 15: Core and server: releases, and what is in them
**Files:** Create: `crates/core/src/{pipelines,releases}.rs`, `crates/wire/src/release.rs`, `crates/server/src/github/releases.rs`, `questions/releases.graphql`, `NNNN_releases.sql`. Modify: `rows.rs`, `pulls.rs` (`merge_commit`), `automations.rs`. Test: `crates/core/tests/releases.rs`, `crates/server/tests/releases.rs` with the stand-in `gh`. **Waits for:** Task 1's trial, stage 3 merged

**Interfaces. Produces:**
```rust
pub enum Seen { GitHubRelease { drafts_too: bool, early_ones_too: bool }, Tag { pattern: String }, Deployment { environment: String }, ByHand }
pub struct Pipeline { pub id: i64, pub repo: i64, pub name: String, pub seen: Seen, pub paths: Vec<String>, pub planned: bool, pub move_on: bool, pub team: Option<String> }
pub enum ReleaseState { Planned, Closed, Out, TakenBack }                 // Closed: nothing new joins it
pub struct Release { pub id: i64, pub pipeline: i64, pub name: String, pub commit: Option<String>, pub planned_on: Option<Date>, pub state: ReleaseState, pub out_at: Option<Ms>, pub issues: Vec<(String, HowIn)>, pub others: u32, pub not_known: bool }
pub enum HowIn { Pull { repo: String, number: u32 }, Commit(String), Hand }   // others: commits that name no issue
pub struct SeenRelease { pub name: String, pub commit: String, pub at: Ms, pub commits: Between }     enum Between { All(Vec<String>), From(Vec<String>), CantTell(String) }
OwnerOp::{SavePipeline, PlanRelease, InRelease { id, release, on }, ReleaseIsOut { release }};  IssueRow.out: Vec<(i64, String)>;  Op::Releases { pipeline }
// pipelines(…, starts_at_commit, trashed_at)   releases(…)   release_issues(release_id, issue_id, how, ref, PRIMARY KEY(release_id, issue_id))
```
- [ ] **Step 1: Write the failing tests:**
```rust
issues_are_in_the_first_release_that_has_their_commit()   // a merge, a squash and a rebase; two pull requests for one issue: in when the last one is
the_first_release_begins_where_the_owner_says()           // never "everything since the beginning"
a_tag_that_was_moved_is_said_and_changes_nothing_by_itself()
one_that_was_taken_back_is_no_longer_out();  a_draft_isnt_out();  an_early_version_counts_only_if_chosen()
more_than_250_commits_are_all_there()                     // page by page; a page that fails: `not_known`, and it is asked again
only_the_paths_of_this_app_count()                        // by the files of the pull request (stage 3), old name and new
not_out_yet_is_said_only_where_a_pipeline_exists()        // a team without one never sees the words
out_changes_no_status()                                   // unless an automation with ReleaseOut says so
what_isnt_done_moves_to_the_next_planned_one();  a_closed_one_takes_nothing_new_but_by_hand()
a_release_name_from_outside_is_text();  it_stays_within_githubs_share();  nothing_is_ever_written_to_github()
```
- [ ] **Step 2: Run, implement, run.** Expected: 15 passed. Before the first pipeline is saved, the page shows what it would find in the last three releases. **Commit.** `git commit -m "core, server: say which issues are in which release"`

### Task 16: Core and `non`: what is new
**Files:** Create: `crates/core/src/release_notes.rs`. Modify: `NNNN_releases.sql` or a file of its own, `to_tell.rs`, `crates/non/src/reports.rs`. Test: `crates/core/tests/release_notes.rs`, `crates/non/tests/notes.rs`. **Waits for:** Task 15, 9a's Task 3 (a template for the form)

**Interfaces. Produces:** `release_notes(id, first_release_id, last_release_id, text, state CHECK(state IN ('draft','approved')), drafted_by, at, trashed_at)`; `check(text, release) -> NotesCheck { not_mentioned: Vec<String>, without_issue: Vec<String>, not_out: Vec<String>, private_words: Vec<String> }`, pure; `Op::{NotesFacts { release }, DraftNotes { release, text }}`; `OwnerOp::ApproveNotes { id, text }`. Commands: `non notes "Shop 1.4"`, `non notes "Shop 1.4" --text -`.
- [ ] **Step 1: Write the failing tests:** `the_draft_gets_what_was_done_and_why` (title, type, resolution, links; not the comments); `each_line_names_its_issue` (the numbers are taken out when it is copied for others); `what_isnt_mentioned_and_what_has_no_issue_is_said`; `an_issue_that_isnt_in_it_is_named` (a promise too early); `an_agent_drafts_and_never_approves` (at first; with the owner's tick in "What agents may change" it can); `names_of_agents_projects_and_people_are_pointed_out_before_it_leaves`; `text_from_outside_is_marked_in_what_the_agent_gets`; `several_releases_make_one_text`; `approved_ones_stand_in_order_as_a_changelog` and copy as Markdown.
- [ ] **Step 2: Run, implement, run.** Expected: 9 passed. To put it into a repository's `CHANGELOG.md`, "Make an issue of it" files one from a template, and an agent opens a pull request as for all work. A page for everybody comes with 9d. **Commit.** `git commit -m "core, non: draft what is new from finished work"`

### Task 17: Web: releases and what is new
**Files:** Create: `web/src/screens/releases/`. Modify: `screens/{issue,issues,github}/`. Test: `web/tests/releases.spec.ts`. **Waits for:** Tasks 1 (fourth group), 15, 16
- [ ] **Step 1: Write the failing browser tests:** a pipeline is made in four steps and shows what it found before it is saved; a release lists its issues by project, then "6 commits name no issue"; "Done, not out yet" is a filter and the list at the top of a pipeline; a card says "Out in 1.4"; a planned one has a day, can be closed, and shows what won't be ready; there is no button that ships anything, and the page says where that is done; the draft shows what is not mentioned and what sounds private beside the line; "Copy for others" takes out issue numbers and shows the text first; the changelog in order; all by keyboard.
- [ ] **Step 2: Run, implement as drawn, run.** **Commit.** `git commit -m "web: show releases and what is new"`

### Task 18: Hill charts
**Files:** Create: `crates/core/src/hills.rs`, `NNNN_hills.sql`, `web/src/screens/hills/`. Modify: `updates.rs`, `to_tell.rs`, `crates/non/src/reports.rs`. Test: `crates/core/tests/hills.rs`, `web/tests/hills.spec.ts`. **Waits for:** Tasks 1 (fourth group), 10, 9a's Task 8

**Interfaces. Produces:** `enum Place { Start, WorkingItOut, NearlyClear, Clear, BuildingIt, NearlyDone, Done }`; `hill_marks(id, milestone_id NULL, issue_id NULL, place, note, author, at)`, only added to; `Op::Hill { of: String, place, note }`; command `non hill "Shop › Payments" building "the form works, mails are missing"`. A point is a milestone, or an issue that has parts.
- [ ] **Step 1: Write the failing tests:** `a_place_always_has_who_and_when`; `nothing_is_worked_out_from_counts` (beside it: "8 of 20 done"); `one_that_hasnt_moved_says_since_when` ("Working it out, for 9 days"); `going_back_down_is_allowed_and_shown`; `who_leads_is_asked_together_with_the_update_and_never_by_itself`; `finished_ones_leave_the_hill_when_their_issues_are_done`; and in the browser: points are dragged and moved with the arrow keys from place to place; points in the same place stand beside each other; a slider goes back week by week; a list with the same words stands beside it.
- [ ] **Step 2: Run, implement as drawn, run.** Expected: 6 passed in the core. **Commit.** `git commit -m "core, non, web: show on a hill what is still being worked out"`

### Task 19: Automations that start an agent (after 6b and 12b, and a separate yes)
**Files:** Modify: `rule_effects.rs`, `crates/server/src/runner.rs` (12b), `screens/automations/`. Create: `NNNN_runs.sql`. Test: `crates/core/tests/runs.rs`, `crates/server/tests/automation_runs.rs` with the stand-in programs

**Interfaces. Produces:** `Effect::Start { crew: i64, template: i64, limits: RunLimits }`; `RunLimits { a_day: Option<u32>, at_once: u32, plan_below: u8, minutes: Option<u32> }`, with 3, 1, 60 percent and 60 minutes filled in, and `None` for "No end" (`plan_below` calls stage 1b's `may_begin` with `share: plan_below`: every covering `Holds::Together` allowance must pass by itself, never hidden behind an average or `room_for_time_left`, and `Holds::After` paid allowances count only if turned on for the account and never act as an extra limit on included ones); a number for all of them together (10 a day at first). The core only says that a run is due (`runs_due`); the server's runner starts it, by the same single way as a chat that works in a project.
- [ ] **Step 1: The threat model on one page,** and the owner reads it: who could set a run off, with what words, and what the run may do.
- [ ] **Step 2: Write the failing tests:** `off_until_the_owner_says_yes_to_this_one` (in the pane that the app draws itself, 12b); `an_event_from_outside_never_starts_anything` (also not through an issue, a comment, a commit or another automation in between; somebody on "People you trust" isn't outside); `no_plan_reading_no_run`, and none above the limit; `never_on_paid_credits`, unless the account's setting says so, and no key in its environment that wasn't set for this project; `a_run_is_a_chat_in_a_worktree_with_claim_and_hooks`; `it_asks_for_permission_like_any_other_and_waits_without_holding_anybody_up`; `pause_new_claims_stops_these_first`; `the_mac_slept_and_ten_were_due` (one, and it says so); `a_run_that_hangs_is_ended_and_leaves_a_handoff`; `two_starts_for_one_event_are_one`; `each_says_what_it_used_as_far_as_its_program_tells`.
- [ ] **Step 3: Run, implement, run.** Expected: 11 passed. **It is attacked by a fresh agent. Then the owner's yes, for one automation, and a week of watching it.**
- [ ] **Step 4: Commit.** `git commit -m "core, server: let an automation start an agent within limits"`

### Task 20: Prove it
**Files:** Create: `web/tests/stage-9b.spec.ts`, `crates/core/tests/one_count.rs`, `docs/notes/stage-9b-results.md`
- [ ] **Step 1: The same number everywhere.** A made-up month with 2,000 issues, 6 agents, sleep, both clock changes, undone changes, an import and an emptied trash. A slow, simple script counts every line of the table "How each measure is counted" from `events` and `claims` alone. Insights, a dashboard, a report, an update, "Usage and stats" and the hours all say what it says.
- [ ] **Step 2:** 100 automations switched on, 3 agents that work as fast as they can: no reply of `non` takes more than 100 ms longer than without them. The server is stopped hard 200 times: no automation runs twice for one event, none is lost.
- [ ] **Step 3:** A fresh agent tries to set something off from outside: by an issue, a comment, a commit, a branch, a release name.
- [ ] **Step 4:** A real repository of this project, read only: its releases and what is in them, compared by hand with GitHub's own list.
- [ ] **Step 5 (owner):** Without a manual: make an automation and say beforehand what it will do; ask how long bugs take, and open the slowest; read last week's report; say what is done and not out yet. Each stop is a finding.
- [ ] **Step 6:** Set the rows in `docs/linear-parity.md` to done with their pull requests. **Commit.** `git commit -m "docs: record what stage 9b proved"`

### Task 21: Last, for more than one person
Together with 9f: targets in working days with each person's days off; stages of a release (such as "Testing", "In the store") with somebody for each; dashboards of one's own beside shared ones; who may make automations. Before it is begun, it gets a page of its own with files and tests. If nobody asks for it by then, the owner may strike it.

## The rows of `docs/linear-parity.md` for this stage
Automations and loops, scheduled or set off by an event, with trial runs: Tasks 2, 5, 6, and 19 for those that start an agent. Response-time targets: 7, 8. Insights: 9, 10. Dashboards: 11. Releases and release pipelines: 15, 17. Changelog written from finished work: 16, 17. Time tracking, reports: 12, 14. Daily standups, cycle and progress reports: 13, 14. Hill charts: 18. Required fields and rules before an issue moves: 3, 6. From stage 3: words in commits and rules for each branch: 4, 6.

**Document automations** need documents, so they come after stage 7: a page that changed, a page whose "checked until" day has passed. They are two more lines in `When` and one in `Effect`. Until then `FactDue` does the same for the shared brain.

**When a project is shared** (9f, Task 7b): its dashboards go along. Who may make automations there: nobody but its owner at first, "It changes issues while nobody looks."

## What this plan leaves for later
Automations set off by chat programs, webhooks and other services, and connectors that they may use (9e). A changelog, a roadmap or a report that somebody outside can open (9d). Insights over projects and initiatives instead of issues: when three projects run beside each other for a quarter. Everything of this stage on the phone, but for the lines in its inbox. Alerts when a number passes a limit: `Clock` with a filter does most of it. Asking for an insight in one's own words: the orchestrator does that with `non insight` (6a). Money for each hour: Nonlinear knows no prices, and 1b already says what paid keys would have cost.
