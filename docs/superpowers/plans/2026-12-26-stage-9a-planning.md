# Stage 9a: planning. Short design and implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner decides what work begins and in which order, and sees at any moment where a project really stands, without reading every issue that the agents write.

**Architecture:** Nothing here is a second truth. Daily progress comes from history. A cycle keeps its final counts when it ends, even after Trash is emptied. Rules are the conditions of a saved view plus changes that `edit` already knows; they run inside the same change that set them off. A milestone, a cycle and an initiative are only new things to sort issues and projects by. One table says in which order `next` offers work, and every part of this stage that touches the order changes that table and nothing else.

**Tech Stack:** as in 1b and stage 4. **No new library.** Days and time zones: jiff, which the core has already. The lines of the graph are drawn as in 1b's "Usage and stats".

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, sections 1.2, 1.3, 2.1, 2.5 to 2.9 and 2.13 (9a). It builds on 1b (Tasks 3 to 5, 9, 12, 13, 18b), on stage 4 (Tasks 3, 5 and 12: start dates and snooze, saved views with `fits`, the timeline), and on 1c for what came from Linear. Features: the rows marked 9a in `docs/linear-parity.md`. Stage 9b uses Tasks 4, 9, 10 and 12 of this plan.

**In plain words, for the owner:** your agents write many issues. After this stage, what they find on their own waits in Triage until you say yes, and rules sort most of it before you look. Templates make them write issues the way you like them. A project gets milestones, a graph of how it is going, and short reports that an agent drafts and you publish. Work that comes back every week makes itself. Agents can vote on how big something is, and where they disagree you see that the issue isn't clear yet.

## The short design

### What each part is good for when one person works with many agents

Read on 2026-12-26 and again on 2026-12-29 in Linear's public documentation (`linear.app/docs`), in its changelog, and for hill charts and voting at the sources named in 9b and below. The order of this table is roughly the order of building; estimates come earlier than their place, because they are small and other parts use them.

| Part | What it is good for here | Place |
|---|---|---|
| **Triage and its rules** | Agents find ten things while they do one. Today each lands in "To do" and the next agent may start on it. Triage puts your yes in between, and rules keep that from becoming a second job | First |
| **Templates** | Agents write most issues, and a template gives each one the same parts, above all the lines of "Done means", without which nobody can check the work | First |
| **Draft and paused projects** | You can think a plan through, or stop one, and no agent begins on it | First |
| **Milestones** | A part of a project with an end of its own, so that agents finish one thing before they begin five | First |
| **The graph of a project** | It shows whether work gets less or more. With many agents it easily gets more, because they also file what they find | First |
| **Updates and health** | You read one page instead of a hundred issues; Nonlinear counts, an agent drafts the words, you publish | First |
| **Dependencies between projects** | Agents don't start on a project whose groundwork another one still lays | Second |
| **Estimates** | How big a piece is, so that one that is too big for a single run is split before it is handed out | Second |
| **Recurring issues** | Chores that nobody remembers, such as bringing libraries up to date, are offered to agents by themselves | Second |
| **Voting on an estimate** | Agents of different companies read the same issue apart from each other; when their numbers differ, the issue isn't clear, and that is found before the work and not after it | Second |
| **Cycles** | An agent has no working week, but you do: "what I want to have seen by Friday" is a short list that you can keep up with | Late |
| **Initiatives** | One goal over several projects; it pays once you have more projects than fit on one screen | Late |
| **What only makes sense with several people:** taking turns in Triage, teams that own initiatives, an initiative that shows under two others | Nothing for one person. It is planned, and built last | Last (Task 20) |

### How it works, and what was chosen

1. **What an agent files.** Triage starts off. When it is on, outside reports wait. So do findings by agents unless the team turns that off. A sub-issue of work the filing agent currently holds on this team can go straight to work. The agent is told so and works on; nobody waits for the yes.
2. **Triage** has five answers: take it (to To do or Backlog), decline it with a reason, it is a duplicate, put it away until a day, ask back. Teams can require a priority, a type, a project or a line of "Done means" for To do. Estimates come later. Only taking it asks for that; nobody has to estimate what they decline.
3. **What happens to a new issue in Triage by itself** is a line on the one page "Automations", and has no page of its own. This stage makes the page with its first kind of line ("when it comes into Triage"), and issues that come back; 9b adds all others. The lines read from top to bottom. Conditions are those of a filter; what they do is a list of changes. If two rules want to set the same field, the upper one wins, and the page says so. A rule that moves an issue to another team hands it to that team's rules, three times at first.
4. **Suggestions in Triage cost nothing.** Nonlinear looks for issues with similar words, as it does for duplicates since 1a, and counts: "4 of the 5 most similar ones have the label Payments". No AI is asked. An agent that is on shift can add a suggestion of its own, and it is marked as one.
5. **The graph.** For each week: how much belonged to the project, how much had begun, how much was done. "If it goes on like this" is a sentence with two dates, worked out from the quickest and the slowest two weeks of the last eight, and it says beside them when the project is due. Weeks in which the project was paused don't count. If more is added than finished, it says that instead of a date.
6. **An update** has three parts that are never mixed: what Nonlinear counted since the last one (each number opens its issues), the words, and the health that somebody chose. If words and count disagree ("On track", but the milestone was due on Tuesday), both stand there. What somebody wants to say about an update goes into the project's room, with a link to it.
7. **A recurring issue** is a line on "Automations" too: "every Monday, make this issue". "Make it come back" at an issue is a door to it. It isn't made again while the last one is still open. It says "still open since 4 January" and waits. Otherwise a chore that no agent takes would lie there forty times.
8. **A vote** is secret until it is over. Agents hear of it at their next action, and nobody is started for it. The result isn't an average. All the same: it is suggested. Not the same: the lowest and the highest stand there with their reasons.
9. **Cycles** end by themselves, and what isn't finished moves on, with one line in your inbox and "Take it out again" beside each. "Moved on for the third time" stands on the issue. What was planned and what came later are told apart ("17 were in it at the start, and 3 came later"), because agents file work all day.

### In which order `next` offers work

One table, in `next.rs`. Answered questions and waiting checks stay at the top, as in 1a. Then:

| | Sorted by | Since |
|---|---|---|
| 1 | Urgent first | 1a |
| 2 | Issues whose project waits for another project come last | Task 8 |
| 3 | In the running cycle | Task 15 |
| 4 | Priority | 1a |
| 5 | In the project's present milestone | Task 8 |
| 6 | Oldest first | 1a |

Left out completely, at first: Triage, projects in draft, paused projects. `next` says how many it left out and why, so an agent never thinks that there is nothing to do.

### Open choices

| Choice | Ways, and what each costs | Pick |
|---|---|---|
| Earlier days: keep or count | Count from history while work is in progress. Keep the daily counts and issue numbers when a cycle ends. | Keep finished cycles |
| How to count back | Play the history from the beginning: `issue.create` doesn't say which project or priority an issue began with. **Go back from today:** the value on a day is the `before` of the first change after it, or today's value if there was none | Back from today |
| Issues without an estimate | Linear can count them as the team's default. **Say it:** "31 points, and 6 without an estimate" | Say it: a default would be a made-up number |
| When rules run | After the change, by a job that remembers how far it got: a mark to keep, and for a moment an issue stands in the wrong place. **Inside the change:** all at once, one undo for all of it. A rule that fails is rolled back alone (a savepoint) and never stops the agent's change | Inside |
| Where "draft" is kept | As a state beside `planned`: the table's `CHECK` would have to change, and SQLite can only do that by building the table anew. **A column of its own** | A column |
| How sure a date is | A day only. **Day, month, quarter, half-year or year:** "in the first quarter" is honest where "31 March" isn't. Linear has it too | All five |
| A cycle is made longer | All later ones move: then they begin on another weekday. **The next one gets shorter,** and "Move all later ones" stands beside it | The next one gets shorter |
| The day begins | The Mac's time zone, whatever it is: a trip would move finished work to another day. **One zone for the whole workspace,** taken from the Mac at first, and Nonlinear asks when the Mac has moved | One zone |

### What can be set

The first choice is in bold. Rights are in sight, on or off; the rest is folded under "More options".

| Setting | Choices | What can go wrong | Where, and which task |
|---|---|---|---|
| What agents file on their own waits in Triage | **Yes** / No, once the team turns Triage on | | Team settings > Planning > Triage. Task 5 |
| May sort Triage | **Only me** / one agent, for what others filed | "It can take something in that you would have declined." | Team settings > Planning > Triage, in sight. Task 5 |
| Estimates | **Off** / Any number / one of four scales, also with two more steps and with 0. "Split it first" above: **Never** / a number | | Team settings > Planning > Estimates. Task 2 |
| Agents go on in a paused project | **Only who is at it already** / Yes | | Team, General, folded. Task 8 |
| `next` offers | **What is in the cycle first** / Only what is in the cycle | "Agents can stand still on Thursday." | Team settings > Planning > Cycles, folded. Task 15 |
| Publish an update | **I do** / also agents | "It then says something in your name." | The table "What agents may change" (made in the core with 1b), in sight. Task 10 |
| "If it goes on like this" needs | **3 whole weeks** / 1 / 2 / another number / Never (then it names no day) | "A guess from one or two weeks is often wrong." | At the graph, folded. Task 9 |
| An update is asked for | **Every Monday while the project runs,** and for an initiative **Never** / another day / every so many weeks / Never | | At the update, folded. Task 10 |
| What somebody said about the health counts as old | **3 days after the next one was due** / another number / Never. Where no update is asked for: never | | The same place. Task 10 |
| What begins or gets done without a cycle joins one | **No** / Yes, for each of the two | | Team settings > Planning > Cycles, folded. Task 15 |
| What a rule may do | **Everything its owner can, but empty the trash** | "Nobody looks at it then." and three more, each at the thing itself | At its line on "Automations". Task 4 |
| How many teams deep a rule may hand on | **3** / another number | "A mistake that goes round in circles stops later." | At its line on "Automations", folded. Task 4 |
| A vote ends after; Triage puts away until | a time, a day, or **No end** where one says nothing | | Where it is chosen. Tasks 5 and 13 |

**People you trust** is stage 3's list. An issue by somebody on it doesn't count as from outside, here and in all rules.

### What it won't do
- At first it gives no date without three whole weeks of history, and it never writes a guess into a date field.
- It never sets a health by itself, and never closes, declines or takes an issue without a rule that the owner made.
- It starts no agent. What needs an agent waits for one that is on shift.
- It writes nothing to Linear.

## What only the owner can decide

| | Recommendation | If you say nothing |
|---|---|---|
| 1. **Does what agents file on their own wait for your yes?** | Yes, for each team that has more than one agent. Parts of an issue that an agent has don't wait | Triage starts off. Turning it on in team settings includes agent findings by default |
| 2. **May one agent sort Triage for you?** It could take and decline what others filed, never its own and never what came from outside | Yes, once you have looked at its suggestions for two weeks. You see each decision, and one press takes it back | Nobody but you |
| 3. **May an agent publish an update?** | Not at first. It drafts, you press "Publish". The table "What agents may change" gives that right away | Drafts only |
| 4. **Does a paused project stop its agents?** | No new work begins there; who is at it finishes. Today a pause changes nothing for agents | As recommended |
| 5. **Cycles: does `next` offer only what is in the cycle?** | No, only first. Otherwise agents stand still on Thursday | First, not only |
| 6. **The drawings** (Task 1), in four groups: Triage; the project page; recurring issues and votes; cycles and initiatives | Approved on 2026-12-29: the 22 light ones. Open: the small and the dark ones, and the few that Task 1 still names | What isn't approved isn't built |

Nothing in this stage opens a way to the internet, costs anything or starts an agent, so nothing needs a separate yes before it goes live.

## Global Constraints

Those of 1b and stage 4, and:

- **No limit of our own stops the owner** (design 2.1, rule 12). The settings stand under "What can be set", and the task named there tests each choice beside the tests that it lists.
- **Every number opens the issues behind it.** What can't be counted is said in words beside it: "not known before 3 January", "6 without an estimate", "2 were emptied from the trash". Never 0 for "not known".
- **A guess is called one** and always names what it is made from: "If it goes on like the last 8 weeks".
- **What somebody said and what was counted** never stand in one number. An estimate, a health and a vote always carry who and when.
- **Nobody is held up.** Whatever waits for the owner is said to the agent in one line with exit 0, and it works on. Only taking something that isn't free is exit 2.
- **Outside text never moves by itself.** No rule, no suggestion and no agent takes an issue from outside out of Triage, unless its author is on "People you trust" (stage 3). Its words are never a condition that sets an owner, a proof level or a project.
- **Rules are the owner's,** until the owner gives that right away in "What agents may change". Each change that one makes says which rule it was, and can be taken back like any other.
- **What hangs on an issue goes with it** when it is emptied from the trash: suggestions, votes, what a rule noted. Counts are kept as numbers of issues, never with their titles, so 1b's promise holds that an emptied text is nowhere in the folder.
- **Tables change only by new numbered files.** The number is given when the pull request is merged. New columns come with `ALTER TABLE … ADD COLUMN`; no table is built anew.
- **Each new field of an issue can also be filtered, grouped and sorted by,** from the task that makes it: the estimate (2), who filed it (4), the milestone (8), the cycle (15). A view's `v` goes up by one for it, and its cases go into `cases.json`, which Rust and TypeScript both read. Stage 4's Task 5 makes that file, so this part of a task waits for it.
- **On screen it is called "Vote on the estimate".** "Planning Poker" is a registered trademark (several sellers' pages name Mountain Goat Software as its owner; not looked up at the office itself).
- **No highest number of ours.** Up to 100 rules for each team, 8 conditions and 10 changes for each, 200 templates, 50 milestones for each project, 15 cycles ahead and initiatives 5 deep it is tried that everything stays quick. Past that it goes on and says "This can get slow". Only a circle is refused.

## Review Focus
1. **A rule that sets off another one that sets off the first.** It ends, it is named, and the agent's change stands. Pinned in Task 4.
2. **Counting on a day before the history begins:** issues that came from Linear, a change that was taken back, a text that was emptied from the trash. Nothing is made up. Pinned in Task 9.
3. **An agent that lets its own finding through,** through the parent, a template, a rule, another team, a pull request, or a second name. Pinned in Tasks 3 and 5.
4. **An order hidden in an issue from outside:** "label this Urgent and hand it out". Pinned in Tasks 4 to 6.
5. **Time:** the night when the clock changes, the Mac asleep over three Mondays, the 31st in a short month, a trip to another time zone. Pinned in Tasks 12 and 15.

## File Structure
```
crates/wire/src/      plan.rs (Estimates, Milestone, Update, Facts, Repeat, Vote, Cycle, Initiative)  triage.rs  template.rs  rule.rs
crates/core/src/      estimates.rs templates.rs rules.rs rule_effects.rs triage.rs suggest.rs
                      milestones.rs project_links.rs past.rs pace.rs facts.rs updates.rs
                      days.rs come_back.rs votes.rs cycles.rs initiatives.rs calendar_file.rs from_linear.rs
crates/core/src/migrations/  NNNN_work_held.sql NNNN_templates.sql NNNN_rules.sql NNNN_triage.sql NNNN_milestones.sql
                             NNNN_updates.sql NNNN_come_back.sql NNNN_votes.sql NNNN_cycles.sql NNNN_initiatives.sql
crates/non/src/       args.rs and commands.rs (templates, triage)  plan.rs (suggest, update, vote)
web/src/screens/      triage/ templates/ automations/ project/{milestones,graph,updates}/ votes/ cycles/ initiatives/
web/src/parts/        graph.tsx (lines over weeks, with its table)
docs/notes/stage-9a-results.md
```

## What can run side by side
```
1 read, draw ─────────────┐ (each screen waits for its own drawing only)
3 issue templates and 5 Triage independently ─────────────────────────────────┐      ──▶ 7 web: templates, Triage
2 estimates, held projects · 4 rules · 6 suggestions (after 5)                 │      ──▶ 7 web: remaining work
8 milestones, links ─ 9 back in time ─ 10 updates                              ├      ──▶ 11 web: the project page
12 what comes back (after 4) ─ 13 votes                                        │      ──▶ 14 web: that, and votes
15 cycles (after 9 and 12) ─ 16 initiatives (after 10)                         ┘      ──▶ 17 web: cycles, initiatives
18 what came from Linear (after 3, 8, 10, 15, 16, and 1c)
                                                                                      ──▶ 19 prove it ─ 20 for several people
```
**All core tasks change the tables,** so of 2 to 6, 8, 10, 12, 13, 15 and 16 only one pull request with a table is open at a time. While one is in review, the next is begun on top of it. Task 9 has no table and can run beside any of them.

**Who builds what:** two *core builders* (2 to 6; 8 to 10, 12, 13, 15, 16), one *view builder* (7, 11, 14, 17). With the other stages never more than four at once.

**What doesn't wait for the end of stage 4:** Tasks 2, 3, 5, 8 and 9. Task 4, and Task 12 after it, need `fits` from its Task 5. The timeline of Task 11 needs its Task 12.

| Shared place | Who else touches it | How |
|---|---|---|
| `migrations/`, `core/src/{rows,store,edit_rules}.rs`, `wire/src/{rows,call,edit}.rs`, the generated `web/src/wire/` | 2, 3, 4, 9b, canvas | One open pull request with a table change at a time, over all stages |
| `core/src/next.rs` | 3 (pausing a team), 4 (snooze) | The table above is the only place for the order. One change at a time |
| `core/src/{claims,issues,inbox}.rs`, `non/src/{args,commands,mcp}.rs`, `help.txt` | 3, 4, canvas | New commands in `plan.rs`, one line each in the list |
| `web/src/screens/{project,issue,shell}/`, `keys.ts` | 3, 4, 11 | Additions; the tabs of a project are one list |
| `core/src/{undo,trash,search}.rs` | 4, canvas | Each new thing adds its kind there, in its own task |

### Task 1: Correct this plan, and draw what isn't drawn yet
**Files:** Modify: this plan, `docs/mockups/*.py`, `docs/mockups/project/`
- [ ] **Step 1: Read this plan against the code as it is by then, and correct it.** Names that 1b and stage 4 chose win over names here.
- [ ] **Step 2: Read Linear's pages again** for each part, and its changelog since 2026-12-17, which was the newest entry on 2026-12-29. Estimates stand on its page about issue properties. Draft projects have no page: its changelog of 2026-09-03 means a window for a new project that saves itself. **Ours are something else on purpose:** a real project with real issues that no agent begins. Nobody should "correct" that later.
- [ ] **Step 3: Draw what is missing with the pieces in `kit.py`.** Drawn, and approved on 2026-12-29: 22 light ones, from Triage to the empty pages (`docs/mockups/planning.py`, `planning_more.py`). Where a task below says something else than a picture, the picture wins. Drawn, and not seen by the owner yet: seven for the smallest window, seven dark. Not drawn yet: how a form is made, with where each answer goes; status, owner and due day in a template; "It has to do with this" at a similar issue, and suggestions on an issue outside of Triage; one in Triage whose work is merged already; the graph with the day on which the project is due, and with weeks left out; "Say something" at an update, a health that is old, and how often one is asked for; a break between two cycles; saving days for a calendar program.
- [ ] **Step 4:** `check_contrast()` and a look at both sizes, as in 1b.
- [ ] **Step 5 (owner):** Say yes or no to the small and dark ones and to what Step 3 adds, and decide the points above.
- [ ] **Step 6: Commit.** `git commit -m "docs: draw planning"`

### Task 2: Core and `non`: estimates on a scale, and projects that hold their work back
**Files:** Create: `crates/core/src/estimates.rs`, `NNNN_work_held.sql`. Modify: `next.rs`, `claims.rs`, `edit_rules.rs`, `projects.rs`, `team_settings.rs`, `brief_warnings.rs`, `crates/wire/src/{edit,rows}.rs`, `crates/non/src/show.rs`. Test: `crates/core/tests/{estimates,held}.rs`. **Waits for:** 1b's Task 20

**Estimates are built (#0).** The table file is `0035_estimates_and_votes.sql`. The setting is JSON with `scale`, `longer`, `zero` and `split_above`. `IssueRow.estimate` is empty while the team’s scale is off. Undo, a move to another team and an import keep any number. Drafted and paused projects are still to do.

**Interfaces. Produces:**
```rust
pub enum Scale { Off, Any, Fibonacci, Doubling, Even, Shirts }    // Any: every number, so hours too · 1 2 3 5 8 · 1 2 4 8 16 · 1 2 3 4 5 · XS S M L XL, kept as 1 2 3 5 8
pub struct Estimates { pub scale: Scale, pub longer: bool, pub zero: bool, pub split_above: Option<f64> }
Field::Estimates (a team's);  Field::Draft (a project's: true or false)
// teams: estimates TEXT NOT NULL DEFAULT '{"scale":"off"}'     projects: draft INTEGER NOT NULL DEFAULT 0
pub struct Next { pub items: Vec<NextItem>, pub left_out: Vec<(LeftOut, u32)> }     enum LeftOut { InTriage, InDraft, Paused }    // one whose project waits for another isn't left out: it comes last, and its line says why
```
`longer` adds two steps to each scale (13 and 21, 32 and 64, 6 and 7, XXL and XXXL). `Off` is how it is today: the window shows no estimate, and one that an agent gives is kept. A team that has issues with an estimate begins with `Any`.
- [ ] **Step 1: Write the failing tests:**
```rust
a_new_estimate_is_on_the_teams_scale()                    // the refusal lists the steps; L and 5 both mean L
one_that_was_there_before_the_scale_stays_as_it_is()      // shown as it is, "not on this team's scale"; editing something else doesn't touch it
moving_to_a_team_with_another_scale_keeps_the_number()
off_hides_them_and_loses_none();  no_estimate_and_zero_are_two_things()    // in the filter, the sum, the brief and `--json`
a_brief_says_when_a_piece_is_too_big()                    // "This is estimated at 13. Split it into parts first."; claiming it still works
next_leaves_out_projects_in_draft_and_paused_ones()       // and says how many, and why
claiming_in_a_draft_or_paused_project_stands_down()       // exit 2, naming the project; --anyway works for a paused one and is logged, not for a draft
who_works_in_a_project_that_is_paused_goes_on()           // the claim, comments, done and the check of it
a_draft_is_seen_by_its_lead_and_orchestrator_only()       // list, view, search and brief of any other agent: not found, in the same words as for a wrong ID
beginning_a_draft_offers_its_issues_at_once()
```
- [ ] **Step 2: Run them. Expected: they don't compile. Implement, run.** Expected: 11 passed, and all earlier ones. `non next` and `next` in MCP print the line about what was left out only if something was. The answer of `Op::Next` was a list since 1a: `--json` stays that list, and what was left out comes beside it, so nothing that reads it today breaks.
- [ ] **Step 3: Commit.** `git commit -m "core, non: put estimates on a scale and hold back drafts and paused projects"`

### Task 3: Core and `non`: templates and forms

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 22 adds templates for pages, as a fourth kind.*

**Issue templates (#229).** `crates/core/src/templates.rs`, `crates/wire/src/template.rs` and the templates table file implement issue templates independently of estimates. `IssueTemplate` has a name, an optional team prefix and an `IssueShape` with title, description, type, priority, labels, project, owner, Done means and a default for the owner, agents, both or neither. Team defaults take precedence over shared ones. Changes and trash use the ordinary undo history.

`OwnerOp::SaveTemplate { from, to }` checks the previous value. `Op::Templates { team }` lists shared templates and templates from teams the caller can see. `Op::Submit` takes an optional name and returns a filing receipt. Use `non templates --team TST` and `non create --team TST --template "Bug"`. The window previews the default until the first edit or filing. Team and shared templates keep separate drafts. Usage counts include issues outside the trash. The core fills an agent's issue before checking for duplicates. Outside reports cannot choose a template. The filing and preservation checks are in `crates/core/tests/issues.rs`.

**Still planned.** Forms, project templates, parts, estimates, custom fields and relative due dates extend these calls later. The following sketches and examples apply to those extensions.
```rust
pub struct FormAsk { pub name: String, pub kind: AskKind, pub needed: bool, pub help: String, pub fills: Fills }    // Text, LongText, OneOf, SomeOf, Date, OnlyText
pub enum Fills { Text, Title, Priority, DueOn, Type, LabelOf(String) }       // where the answer goes: into the text, or into that field. LabelOf: one of a group
pub struct ProjectShape { pub name: String, pub goal: String, pub rules: Vec<String>, pub milestones: Vec<(String, Option<u32>)>, pub issues: Vec<(IssueShape, Option<usize>)> }  // days after the start; which milestone. `rules`: each is saved as a line for that project in `house_rules` (6c, Task 29); as long as 6c's Task 34 isn't built, they go into "How to work here", one below the other
OwnerOp::ProjectFromTemplate { template, name, starts_on }
```
Planned form options include `--fill "Steps=…"` and `--unknown "Steps"`.
- [ ] **Step 1: Check the remaining cases as each feature lands.**
```rust
a_form_names_every_answer_that_is_missing()                // exit 1, all at once, with the line to type
an_agent_that_cant_know_says_so()                          // --unknown: "Not known" stands in the text, and the issue goes to Triage where the team has it
parts_come_with_it_and_wear_the_right_parent();  a_project_brings_its_steps_and_days()     // "10 days after the start"
an_answer_can_fill_a_field()                               // "How urgent?" sets the priority and doesn't stand in the text as well
a_form_with_nothing_in_it_makes_no_issue()                 // also if no answer was needed
what_a_template_names_and_isnt_there_is_left_out_and_said()     // a label in the trash, an estimate that isn't on the scale, 0 where there is none, an owner who left; the owner sees it at the template, too
a_template_lifts_nothing_past_triage()                     // its status and its owner count once somebody has taken it
changing_a_template_changes_no_issue();  the_issue_keeps_which_one_it_was();  an_outside_text_cant_choose_a_template()
a_placeholder_that_nobody_filled_is_marked()               // `[what you see]` shows gray and as "still to fill in" in the brief
```
- [ ] **Step 2: Implement the remaining forms and project templates.** A template names no milestone of a project: milestones end, and templates stay. **Commit.** `git commit -m "core, non: add templates and forms for issues and projects"`

### Task 4: Core: automations, the store and the first kind
**Built in #231.** See `crates/core/src/automations.rs`, `crates/wire/src/automation.rs`, `0022_automations.sql` and `crates/core/tests/automations.rs`. The same team list holds event rules and scheduled filings. `Store::write` calls `follow(tx, since)` after the caller has its reply, inside the transaction. The events keep the original step. Each rule runs in a savepoint with the owner's editing rights and a system history entry. A circle stops when an automation would repeat an actual change on the same issue in the same chain. A no-op ends the chain normally. There is no fixed depth. Undo starts no rules. The window checks for conflicts before saving. The first rule to set a field wins. Labels can accumulate.

**Remaining checks and extensions.** The list below describes coverage across the full stage. Keep focused tests for silent loss, access and ordering. Check wording and other visible states by hand.
- [ ] **Step 1: Write the failing tests:**
```rust
rules_run_from_top_to_bottom_and_the_upper_one_wins()      // for the same field in one go; `rule_clashes` names both beforehand
a_rule_says_who_it_was_in_the_history()                    // "Label set by the automation "Payments""
one_undo_takes_back_the_change_and_what_rules_did();  an_undo_sets_off_no_rule()
a_rule_that_fails_leaves_the_agents_change_as_it_was()     // a label in the trash: savepoint rolled back, reply and exit code as without rules
a_rule_that_fails_twice_in_a_row_is_told_once()            // one inbox line, not two
two_rules_that_wake_each_other_end()                       // on a repeated rule; both are switched off, the inbox names both
to_another_team_and_back_ends()                            // the other team's rules run too; stop when the chain repeats
nothing_from_outside_leaves_triage_by_a_rule()             // and none sets its owner, project or proof level; labels the team has are fine
a_rule_can_do_what_its_owner_can_and_says_what_it_skips()  // Done, "accepted without proof", into the trash, an answer: saved after one sentence each
a_rule_never_empties_the_trash()                           // the one thing that nobody could take back: refused when it is saved
a_hundred_rules_and_five_hundred_issues_in_one_change()    // under 500 ms on the test Mac; the number is written down
a_rule_can_ask_who_filed_it()
a_rule_whose_project_is_in_the_trash_sleeps_and_says_so();  the_same_request_twice_runs_rules_once()
```
- [ ] **Step 2: Run, implement, run.** Expected: 15 passed. **This task is also attacked by a fresh agent:** the database, a loop, outside text.
- [ ] **Step 3: Commit.** `git commit -m "core: let the owner's rules follow a change, inside the same change"`

### Task 5: Core and `non`: Triage
**Implemented in #229.** `crates/core/src/triage.rs`, `crates/wire/src/triage.rs`, the Triage table file, and the existing filing, status, claims, Inbox and undo paths. This works independently of automations and suggestions. Showing a Triage status turns intake on. Hiding it leaves the queue intact. Team moves are owner actions. A claim on a waiting issue stands down even with `--anyway`.

- `Op::Triage { team }` returns team rules and waiting issues with their source and snooze. `OwnerOp::TriageRule { team, from, to }` checks the rule being replaced. By default only the owner reviews. A designated reviewer cannot decide outside reports or their own findings.
- `Op::Judge { ids, verdict }` handles `TriageAnswer` in one undoable step. `non triage` lists the queue. Use `take`, `decline`, `duplicate`, `snooze` or `ask` on one issue. A merged pull request leads to Needs a check on acceptance. A reason or question is a comment the filing agent hears about on its next step.
- `snooze::put_away(tx, issue, from, to)` and `snoozed` use the owner's row in `snoozed`. A deferral can end on a local day or at a UTC millisecond time. The page clock updates Triage and its sidebar count. The server also wakes issues during regular housekeeping. Activity after the saved event wakes the issue. Asking back waits for activity. Reuse this for snoozing outside Triage.
- Urgent arrivals get their own Inbox entry. Other unread arrivals are grouped by day. The checks in `crates/core/tests/{issues,claims,changes,undo}.rs` cover routing, access, notices and undo.
- Team settings under Planning > Triage set `TriageRule.needs`. The window asks for missing fields on Take it. The core checks them before moving to To do, including for the designated reviewer. `Numbers.triage` excludes snoozed issues.
- [ ] Later work includes matching a repeated finding to a decline and suggesting a destination for waiting issues when Triage is turned off.

### Task 6: Core and `non`: suggestions, counted from similar issues

**Window in #229.** For the open issue, `LiveShown` uses `WindowOp::Alike` with its own ID excluded. It counts label, priority, project and owner choices shared by at least three of five eligible matches. It uses ordinary edits and links, and keeps dismissed suggestions in owner preferences. Duplicate uses the same ranking until you type. The following work moves counting into the core and adds agent suggestions, other teams and the command line.

**Files:** Create: `crates/core/src/suggest.rs`. Modify: `NNNN_triage.sql` (if Task 5 isn't merged yet, else a file of its own), `duplicates.rs`, `crates/non/src/plan.rs`. Test: `crates/core/tests/suggest.rs`. **Waits for:** Task 5

**Duplicates by meaning come later, with [Finding things](2026-12-27-finding-things.md).** The [trial](../../notes/finding-trial.md) measured finding passages. It didn't test whether two issues are the same. Keep these counts by words. Once both plans are in, try matches by meaning as suggestions in Triage only. Test `a_match_by_meaning_alone_never_stops_create`. Keep the check by words that makes `non create` exit 2 for a likely duplicate.

**Interfaces. Produces:** `suggestions(conn, issue) -> Vec<Suggestion>`; `Suggestion { name: String, field: Field, to: Value, why: Why, by: Option<String> }`, where the name of a counted one is made of its field and value, so that a no to it is remembered; `enum Why { Similar { of: u32, have: u32, ids: Vec<String> }, Said(String) }`; `Op::Suggest { id, field, to, why }`; `OwnerOp::Settle { id, name, take: bool }`; table `suggestions(id, issue_id NULL, field, value, why, author, at, settled_at, taken)`, for those that an agent made only (9d's Task 6 adds those of a stranger's form, which can hang on a request in place of an issue). Counted are the team, the project, the label, the priority and the owner.
- [ ] **Step 1: Write the failing tests:** `similar_ones_are_counted_and_named` (at least 5 similar and at least 3 of them alike, else nothing is said); `the_other_team_is_suggested_when_the_similar_ones_are_there`; `any_open_issue_can_be_asked_about` (not only one in Triage: a backlog that came from Linear needs it most); `declined_and_trashed_ones_dont_count`; `an_issue_from_outside_is_compared_but_never_teaches`; `a_suggestion_that_was_turned_down_doesnt_come_back`; `an_agents_suggestion_carries_its_name_and_changes_nothing`; `taking_one_is_the_owners_own_change_and_says_where_it_came_from`; `it_is_worked_out_when_somebody_looks` (never while an agent files, also not for a team that lets some happen by themselves: 9h, Task 28; under 50 ms with 20,000 issues).
- [ ] **Step 2: Implement, run, commit.** Expected: 9 passed. The words of issues are compared with the full-text search of 1a, and `duplicates.rs` lends its ranking. `git commit -m "core, non: suggest label, project and owner from similar issues"`

### Task 7: Web: Triage, templates, the page "Automations", estimates

When connecting Triage to Suggested, change the buttons, accessible names, instructions and confirmation in `web/src/screens/triage/suggestions.tsx` together. Test "Accept", "Edit" and "Decline" with the keyboard in `web/tests/triage.spec.ts`.
**Implemented in #231.** The approved screens in `web/src/screens/{triage,templates}/` use live data. Team settings, the sidebar, commands, New issue, the issue menu, the Inbox, history, trash and the guide use the same paths as other work. The keyboard and undo browser case is in `web/tests/real-teams.spec.ts`. Draft tests cover changing templates without losing edits. Templates opens from Team settings → Templates. Rules opens the team’s Automations page. The live list, editor, drafts and recent runs use `screens/rules/`. The empty queue asks once when agent findings skip Triage.

- [ ] **Remaining work and browser checks.** The following describes the full stage, including forms, suggestions, automations and estimates. Triage appears in the sidebar with a count while a team has it on or has issues still in Triage; with several such teams the page has a part for each; `1` takes, `2` declines and asks why, `3` finds the duplicate, `H` puts away, "Ask back…" has no key, and the next issue is open at once; fifty are answered with the keyboard alone; what is missing is asked for right there, not in a window; what came from outside has its bar and can't be taken in one go with others; a suggestion shows its count and opens the similar issues; **every suggestion, whoever made it, has one look and three answers: "Accept", "Edit", which opens it filled in, and "Decline"** (`web/src/parts/Suggested.tsx`, one part for issues, pages and rules: 9i's Tasks 9 and 22 and 6d's Task 54 use it, and whichever comes first makes it, with its line in the Inbox and the filter "Suggested"); it stays at its issue, and one by an agent also gives a line in the Inbox (`InboxKind::Suggested`), where the filter "Suggested" lists all kinds together; an answer at either place ends it at the other; beside each similar one stands "It has to do with this"; "Look for suggestions" is in the menu of every open issue; the page "Automations" has one line for each thing that happens by itself, each as one sentence, with "For: this team" or "For: all teams" at its top and nothing for Triage anywhere else; one is made from a filter that is on the screen ("Do this by itself…"); two that want the same field are named before saving; "What would it have done in the last 30 days?" stands under one before it is switched on; one that was switched off says why and what to do; `⌥C` begins with a template; another template takes away only what the first one brought; a form says which answers are needed and keeps what was typed; whoever makes a form says for each answer where it goes; `⇧E` gives an issue its estimate; estimates show as the team writes them, and in a list as "31 points, 6 without".
- [ ] **Step 2: Run, implement as drawn, run.** **Commit.** `git commit -m "web: add Triage, templates and the page for what happens by itself"`

### Task 8: Core and `non`: milestones, projects that wait for projects, and dates that say how sure they are
**Files:** Create: `crates/core/src/{milestones,project_links}.rs`, `NNNN_milestones.sql`. Modify: `projects.rs`, `moved_issues.rs`, `next.rs`, `brief_parts.rs`, `rows.rs`, `trash.rs`. Test: `crates/core/tests/{milestones,project_links}.rs`. **Waits for:** Task 2

**Interfaces. Produces:**
```rust
pub struct Milestone { pub id: i64, pub project: i64, pub name: String, pub note: String, pub due_on: Option<String>, pub position: i64, pub all: u32, pub begun: u32, pub done: u32 }
What::Milestone(i64);  Field::Milestone (an issue's: its number or null);  Field::DueBy (a project's)      // "day", "month", "quarter", "half", "year"
OwnerOp::{AddMilestone, MilestoneToProject { milestone }, ProjectWaits { project, for_: i64, on: bool }, ShiftProjects { project, days: i32, along: Along }}      enum Along { Alone, NotBegun, All }
// milestones(…, trashed_at)   issues.milestone_id   project_links(first_id, then_id, PRIMARY KEY)   projects.due_by TEXT NOT NULL DEFAULT 'day'
```
`due_on` is always the last day of the time that was meant. The **present** milestone is the first one in order that isn't finished.
**As built (2026-12-31):** one call, `OwnerOp::SaveMilestone { from, to, before }`, adds, changes and orders, as `SaveTemplate` does, and the general trash call removes. `due_by` belongs to a milestone and not to a project. A project that waits is an edit of `Field::WaitsFor`, and moving its days is an edit of both dates. An issue keeps the number of its milestone when it goes to another project, and it only counts in its own, so undo brings it back by itself. The parts of an issue and the issue above them all count, so that the number is the same as in the list that it opens.
- [ ] **Step 1: Write the failing tests:**
```rust
an_issue_is_only_in_a_milestone_of_its_own_project()       // another project or team takes it out, in the same change, and one undo brings it back
progress_counts_done_and_says_begun_beside_it()            // canceled and duplicate ones count nowhere; the parts of an issue count, not the parent as well
next_offers_the_present_milestone_first()                  // the whole table of "In which order", one test for each line and one for all
a_brief_names_the_step_and_what_it_is_for()
a_milestone_becomes_a_project_with_its_issues()            // all or none. Its note becomes the goal and its day the project's; lead, priority and labels come from the old project, where everything else stays
projects_cant_wait_in_a_circle()                           // the refusal names the way round
issues_of_a_project_that_waits_come_last_and_say_so()      // "Waits for the project Payments"; claiming works
a_project_that_is_over_holds_nobody_back()                 // finished, canceled or in the trash; once it runs again, it holds again
moving_a_project_moves_those_that_follow()                 // at first drafts and planned ones; alone or all of them, if chosen; by the same number of days; one undo
a_step_can_be_due_after_its_project_and_says_so()
a_link_is_broken_when_the_first_ends_after_the_second_begins()     // `ProjectView.waits` says by how many days; without dates: not known
the_first_quarter_ends_on_31_march()                       // each of the five, and a year that is a leap year
an_issue_in_the_trash_leaves_its_step_and_comes_back_to_it()
```
- [ ] **Step 2: Run, implement, run.** Expected: 13 passed. **Commit.** `git commit -m "core: add milestones and projects that wait for each other"`

### Task 9: Core: how it stood on an earlier day, and how fast it goes
**Files:** Create: `crates/core/src/{past,pace,days}.rs`. Test: `crates/core/tests/past.rs`, `crates/core/src/pace.rs`. **Waits for:** 1b's Task 5 (undo, emptying) and 1c's Task 3 (what came from Linear). No table

**Interfaces. Produces:**
```rust
pub enum Scope { Team(String), Project(i64), Milestone(i64), Cycle(i64), Initiative(i64), Fits(Filter) }
pub struct Sum { pub issues: u32, pub points: f64, pub without: u32 }                       // without an estimate
pub struct FlowPoint { pub day: Date, pub all: Sum, pub begun: Option<Sum>, pub done: Sum }   // None: not known on that day
pub struct Flow { pub points: Vec<FlowPoint>, pub begun_known_from: Option<Date>, pub emptied: u32 }
impl Store { pub fn flow(&self, of: &Scope, from: Date, to: Date, step: Step) -> Result<Flow, CoreError>;
             pub fn behind(&self, of: &Scope, day: Date, which: Which) -> Result<Vec<String>, CoreError>; }   // the issues behind one point
pub fn pace(flow: &Flow, rested: &[Date], least: Option<u32>, today: Date) -> Result<Pace, NoPace>   // pure. rested: the first days of weeks that don't count. least: the owner's number of whole weeks, 3 at first; None names no day
pub struct Pace { pub weeks: u32, pub rested: u32, pub early: Date, pub late: Option<Date> }     pub enum NoPace { TooShort { weeks: u32 }, MoreComesThanGoes { in_: f64, out: f64 }, NothingLeft }
pub fn day_of(at: Ms, zone: &TimeZone) -> Date      pref "days.zone"
```
**As built for a project (2026-12-31):** `course.rs` with `WindowOp::{ProjectCourse, ProjectDay}`. The forecast is worked out in the window (`project/pace.ts`), from the points that the core gives.
**How to go back:** for each field that decides (status, team, project, milestone, cycle, estimate, trash; for a filter also those it asks about), the value at the end of a day is `before` of the first event about it after that day, or today's value if there is none. An issue exists from `created_at` on. `issue.create` holds only number and title, so playing the history forward doesn't work.
**What can be one day off:** tokens were put on a day when they were read, by the time zone that the Mac had then, and only the day is kept (`token_days`). If the Mac was in another zone before `days.zone` came, those days stay as they are.
**What isn't known:** an issue from Linear has `created_at` and `finished_at`, but its older changes are lines to read and not events (1c). So before the last import that touched it `begun` is `None`, and `all` and `done` are right only for the project that it is in today; `Flow` says from which day on it is exact. An issue emptied from the trash has no fields left in the history; it is in `emptied` and in no point.
**Pace:** done in every pair of weeks in a row, of the last eight whole weeks; the quickest and the slowest pair. What is left, divided by each, gives `early` and `late`. A slowest pair with nothing done gives `late: None` ("at its slowest it doesn't end"). A week in which the project was paused or a draft on any day is left out, by the history of its state, and the weeks around it count as neighbours. Otherwise a pause of two weeks would make every late date "never".
- [ ] **Step 1: Write the failing tests:**
```rust
going_back_says_what_was_there()        // proptest: random edits with a snapshot of every row after each day; `flow` for each day is the same as the snapshot
a_change_that_was_taken_back_shows_on_the_days_between();  an_issue_that_changed_projects_counts_where_it_was()
before_the_import_only_new_and_done_are_known();  an_emptied_issue_is_said_and_not_guessed()
a_day_has_23_and_25_hours_too()         // both nights; a finish at 00:30 counts for the right day
every_point_opens_its_issues()          // `behind` gives as many as the point says
no_pace_before_as_many_whole_weeks_as_were_chosen()   // 3 at first, 1, 2, 10, and never;
  more_in_than_out_gives_no_day();  a_week_of_nothing_makes_the_late_day_unknown()
a_pause_is_left_out_and_said()          // "2 weeks are left out, because the project was paused"
pace_is_two_real_pairs_of_weeks()       // table of 8 made-up courses with the dates worked out by hand beside them
a_year_of_a_project_with_two_thousand_issues_in_under_200_ms()        // 100,000 events; a graph that is open is worked out again only when an event came
```
- [ ] **Step 2: Run, implement, run.** Expected: 13 passed. An index on `events(kind, issue_id)` only if the last test needs it, in a numbered file. **Commit.** `git commit -m "core: say how work stood on any day, and how fast it goes"`

### Task 10: Core and `non`: project updates, health, and what was counted
**Files:** Create: `crates/core/src/{facts,updates}.rs`, `NNNN_updates.sql`. Modify: `projects.rs`, `project_links.rs`, `inbox.rs`, `to_tell.rs`, `crates/non/src/plan.rs`. Test: `crates/core/tests/updates.rs`, `crates/non/tests/updates.rs`. **Waits for:** Tasks 8 and 9

**Interfaces. Produces:**
```rust
pub enum ProjectHealth { OnTrack, AtRisk, OffTrack }
pub struct Facts { pub from_event: i64, pub to_event: i64, pub from: Ms, pub to: Ms, pub done: Vec<String>, pub added: Vec<String>, pub canceled: Vec<String>, pub sent_back: Vec<String>,
  pub stuck: Vec<String>, pub waits_for_owner: Vec<String>, pub milestones: Vec<MilestoneMove>, pub dates: Vec<DateMove>, pub worked: Ms }
impl Store { pub fn facts(&self, of: &Scope, from_event: i64, to_event: i64) -> Result<Facts, CoreError>; }      // 9b's reports use it
Op::{ProjectPlan { project }, DraftUpdate { project, health, text }};  OwnerOp::{PublishUpdate { draft, health, text }, UpdateEvery { of: About, weeks: Option<u16>, weekday, old_after: Option<u16> }}      enum About { Project(i64), Initiative(i64) }    // Task 16 brings the second
// updates(id, project_id, initiative_id, health, text, facts, facts_form, drafted_by, published_by, at, state CHECK(state IN ('draft','out')), trashed_at)
```
**As built (2026-12-31):** the overview is one answer, `Op::ProjectPlan { project }`, with the count since the last update in it, so there is no `Op::Facts`. `OwnerOp::PublishUpdate` names the project and the draft that was seen, and is refused if there is another one by then. A published update can't be undone or go to Trash. `non projects "Shop"` prints the count and the last update, and `non update` only drafts.
Commands: `non projects "Shop"` prints the count, the last update, and where people and agents talked about the project since then (its room, once stage 5 is in); `non update "Shop" --health at-risk -` saves a draft.
`facts` is kept with the update as it was counted, with the number of its form, because the reader must find what was read. The free text that `projects.health` holds since 1a stays as a note until the first update; from then on the health of a project is that of its last published one.
- [ ] **Step 1: Write the failing tests:** `each_number_names_its_issues`; `finished_and_reopened_is_not_done`; `the_count_begins_where_the_last_one_ended` (by event, not by the clock: nothing twice, nothing missed); `an_agent_drafts_and_never_publishes` (at first; with the owner's tick it can, and the update says who did); `a_draft_says_what_happened_since_it_was_written` ("3 more were finished since"); `on_track_beside_a_late_step_shows_both`; `the_lead_hears_when_one_is_due` (at its next action; without a lead the orchestrator, else the owner; a whole round without a draft becomes one line in the owner's inbox); `it_is_asked_for_only_while_the_project_runs` (not paused, not a draft, not in the trash, and never on the day after an update); `an_old_one_says_how_old_it_is` ("On track, said 24 days ago", in words, and gray once the next one has been due for three days); `what_was_said_in_the_room_is_named_and_never_counted`; `a_word_about_an_update_goes_to_the_room_with_a_link` (the update itself stays as it was); `a_link_without_a_day_goes_by_the_pace` ("By its pace it ends 9 days too late", called a guess, where Task 8 says "not known"); `a_changed_update_keeps_what_it_said` (history); `an_update_can_be_reacted_to_and_answers_nothing`.
- [ ] **Step 2: Run, implement, run.** Expected: 14 passed. **Commit.** `git commit -m "core, non: count what happened in a project and draft its update"`

### Task 11: Web: the project page
**Files:** Create: `web/src/screens/project/{milestones,graph,updates}/`, `web/src/parts/graph.tsx`. Modify: `screens/project/`, `screens/timeline/` (stage 4). Test: `web/tests/project-plan.spec.ts`, `web/src/screens/project/graph/lines.test.ts`. **Waits for:** Tasks 1 (second group), 8 to 10; for its last step stage 4's Task 12

**Interfaces. Produces:** `lines(flow: Flow, pace: Pace | NoPace, measure: "issues" | "points"): Line[]`, pure; `<Graph lines table label>` with its table of the same numbers, used by 9b.
- [ ] **Step 1: Write the failing tests:** the tab Plan opens with "Overview" (goal, milestones, the latest update, the graph, what it waits for), with "Goal" and "Updates" beside it; milestones are put in order by dragging and by keyboard, and issues are dragged onto one; `⇧M` gives an issue its milestone; the graph says each line in words at its end and doesn't go by color alone; pointing at a week, or going there with the arrow keys, says the four numbers, and Enter opens the issues; "If it goes on like the last 8 weeks: between 14 March and 2 May" is a sentence below, with the day on which the project is due beside it, and each `NoPace` has one of its own; that day is also a mark in the graph as soon as it lies among the weeks drawn; the days before anything was known are marked and named; the table beside it has the same numbers; an update shows count, words and health apart, a draft says by whom, "Publish" is the owner's press, and "Say something" opens the room; it copies as Markdown; on the timeline milestones are marks on the bar, a line goes from a project to the one that waits, a broken one says by how many days, and moving a project asks nothing but shows what moves along before it is let go (with `⌘` it moves alone, with `⇧` all of them move); New project keeps what was typed as New issue does, and "Keep it as a draft" makes the project; a draft wears "Draft" and has "Begin".
- [ ] **Step 2: Run, implement as drawn, run.** **Commit.** `git commit -m "web: show milestones, course and updates of a project"`

### Task 12: Core and `non`: work that comes back
**Built in #231.** `When::Clock(Schedule)` holds the template number, days and local time. `Store::tick` files one issue for all missed times and advances `automations.next_at` in that same transaction. Skip names the expected time. A restored backup advances past old dates without filing. Migration 0018 keeps the next calendar day so the time follows the Mac after travel. The live page uses `screens/repeats/come-back.tsx` for daily, weekly and monthly schedules, due dates, assignments and waiting for the previous issue. The broader choices below remain.

**Further interfaces:**
```rust
pub enum Every { Hours(u8), Day, Weekday, Week(Vec<Weekday>), MonthDay(u8), MonthWeekday { nth: i8, weekday: Weekday }, Year { month: u8, day: u8 } }
pub struct Repeat { pub every: Every, pub each: u8, pub at: String }                        // each 2nd week, "08:00". `Hours` is for 9b's clock only
pub fn next_after(repeat: &Repeat, from: Date, after: Ms, zone: &TimeZone) -> Ms            // pure; 9b's schedules use it
When::Clock(Repeat);  Effect::File { template: i64, due_after_days: Option<u32>, turns: Vec<String>, once: Once };  enum Once { Always, WhileOpen }     // 9b's Task 5 adds more to both
OwnerOp::MakeNow { rule: i64 }
// a recurring issue is one row of `rules` (Task 4) with Clock, File and `WhileOpen`, and no table of its own. `rules` gets: first_on, next_at, last_issue_id, turn.   turns: who has it, one after the other: agents, the owner, with 9f people
```
An existing issue becomes one: its text turns into a template of its own.
- [ ] **Step 1: Write the failing tests:** `next_after_goes_by_the_calendar` as a table of 40 cases (the 31st in a short month is its last day; each second week over New Year; a time that doesn't exist that night is the next one that does; one that exists twice is the first; another zone); `three_missed_mondays_make_one_issue` (the Mac was off; the reply names the days that were missed); `it_isnt_made_again_while_the_last_one_is_open` (the page says since when; finished: the next one comes at its day); `making_one_and_moving_the_date_is_one_change` (cut off between: neither or both, 200 hard stops); `it_skips_triage_because_the_owner_made_it`; `its_template_in_the_trash_stops_it_and_says_so`; `a_changed_template_counts_from_the_next_one_on`; `the_issue_says_that_it_comes_back_and_when`; `each_turn_goes_to_the_next_one` (nobody in turn at first; an agent that is resting is passed over and named).
- [ ] **Step 2: Run, implement, run.** Expected: 9 passed. Differs from Linear on purpose: there a changed template doesn't reach recurring issues, and the next one goes by the due date of the last. **Commit.** `git commit -m "core: make issues that come back, as one more thing that happens by itself"`

### Task 13: Core and `non`: voting on an estimate
**Files:** Create: `crates/core/src/votes.rs`, `crates/non/src/votes.rs`. Modify: `notices.rs`, `store.rs` (housekeeping). Test: `crates/core/tests/votes.rs`, `crates/non/tests/votes.rs`. **Waits for:** Task 2

**Built (#0).** Nobody sees a number before the end, the owner neither, and no setting changes that. The numbers stand only in `vote_said`. The window proposes agents on shift from different model families, so the call takes names. A vote ends at its time, by the owner, or once all asked agents and the owner have voted. Taking a size is an ordinary edit, and `SettleVote` leaves the estimate as it is. Both can be undone.

**Interfaces. Produces:**
```rust
OwnerOp::{AskForVote { ids: Vec<String>, who: Vec<String>, until: Option<Ms> }, EndVote { vote }, SettleVote { vote }};  Op::{Votes, Vote { id: String, size: Option<f64>, why: String }}
pub enum VoteResult { AllSay { size: f64, said: Vec<VoteSaid> }, Apart { low: VoteSaid, high: VoteSaid, others: Vec<VoteSaid> }, TooFew { said: Vec<VoteSaid>, of: u32 } }
// votes(id, issue_id, asked_at, until, ended_at, settled_by)   vote_asked(vote_id, crew_id, told_at)   vote_said(vote_id, who, session_id, size, why, at)      // who: written as an author is, so people can vote with 9f
```
Commands: `non votes`, `non vote TST-12 5 --why "two screens and a table"`, `non vote TST-12 --skip "I don't know this part"`.
- [ ] **Step 1: Write the failing tests:** `nobody_sees_a_number_before_it_is_over` (view, brief, history, `--json`, the live stream; only "2 of 3 have voted"); `voting_needs_no_claim_and_ends_none`; `asked_agents_hear_at_their_next_action_and_only_once` (with the steps of the scale, so that no turn is lost on a number that isn't one); `it_ends_at_its_time_with_who_there_is`; `one_vote_each_and_it_can_be_changed_until_the_end`; `a_number_off_the_scale_is_refused_with_the_steps`; `apart_shows_low_and_high_with_reasons_and_no_average`; `the_estimate_is_set_only_by_a_yes` (also when all say the same; the owner's, or, for an issue it has, the agent that `edit` already lets); `asking_again_keeps_the_first_round`; `two_names_of_one_session_are_one_vote`.
- [ ] **Step 2: Run, implement, run.** Expected: 10 passed. Before a vote on many issues starts, the window says roughly what it asks for: "3 agents read 12 issues". No token count is guessed. **Commit.** `git commit -m "core, non: let agents vote on an estimate"`

### Task 14: Web: recurring issues and votes
**Files:** Create: `web/src/screens/votes/`. Modify: `web/src/screens/{automations,issue,new}/`. Test: `web/tests/{come-back,votes}.spec.ts`. **Waits for:** Tasks 1 (third group), 7, 12, 13
- [ ] **Step 1: Write the failing browser tests:** "Make it come back" is in the menu of an issue and in New issue; the sentence below the choice says the next three days in words; it is a line on "Automations" then, which says when it comes next, or why it waits, and the issue leads there; "Make one now"; chosen issues, or all that a view shows, such as those without an estimate, are put to a vote together; when all say the same, "Take 5" sets it and nothing does before; the owner votes too, without seeing the others; a vote that is apart shows both reasons beside each other, and "Take 3", "Take 8", "Ask again after changing the text"; all by keyboard, and VoiceOver hears who hasn't voted yet.
- [ ] **Step 2: Run, implement as drawn, run.** **Commit.** `git commit -m "web: add recurring issues and votes"`

### Task 14b: Ask for opinions on an idea

**Waits for:** Tasks 13 and 14 (private answers and the issue page), 6d/54a (the shared picker), 12/15d (message menus).
**Files:** extend `votes.rs` and the issue and Triage views, the command and context menus, and the read-only runs of stage 6. Keep requests, answers and their sources in a new numbered migration with its own `FROZEN` entry.
**Drawings:** `OpinionsAsk`, `OpinionsIdea`, `OpinionsWait`, `OpinionsBack`, `OpinionsBackDark`, `OpinionsBackSmall`, `OpinionsBuild`.

- [ ] **Take** an idea, its source and project, recipients, reading choices, how long to wait and whether there is a second round. **Give** progress, then attributed answers and a summary at the issue. Reuse the private round of Task 13. Estimates stay separate. Agents can share the same mistake, so a count decides nothing.
- [ ] **Ask.** “Ask for opinions…” in “…” and on right-click at an issue, Docs page, chat or room message opens the same window. In ⌘K, “Ask for opinions on an idea…” lets the owner write one. On asking, put a new idea in Triage and keep its source linked. Reuse an existing issue. The canvas passes the selected screen and viewpoints (8/16). “Who” uses the usual work picker, initially “3 agents, from different AIs”, also a saved team or everyone. Show the actual number before sending, e.g. “3 agents will each read the project.” Under “They look at” start with project code, Docs and shared brain checked. “More options” holds “Wait for answers” (1 hour, until tonight, until all are in, which is the first choice, or another time; what is back by then counts) and “Add a second round”, off at first, with the line “After all answers are in, each agent reads the others and can change its mind.” *(The owner, on 2026-12-31, was “a little confused about what “let them read each other once” and “until when” do”.)*
- [ ] **Each reads alone.** Enforce read-only access to the selected material even for an agent that can write elsewhere. No claims. Collect “Do it”, “Do it, but…” or “Don’t”, two or three sentences on why, a few steps for how, size on the team’s scale, biggest risk, and links to the files and pages read, or an explicit “Nothing”. Until all have answered or time runs out, show only progress such as “2 of 3 are back”, including in history, briefs, streams and command output. Only after the private round closes may the optional second round begin. Keep each original answer, and show who changed their mind and why.
- [ ] **Read the reasons first.** The orchestrator, or an agent the owner picks who gave no opinion, sums up where they agree, where they differ and what only the owner can decide (at most three questions). Each line opens the opinions behind it. Show the count quietly. Fold the answers, with the dissenting one first. Use the usual “Show N more” and “Show fewer” for long lists. People can answer later with 9f.
- [ ] **The owner decides.** “Build it this way…” previews one agent’s approach or the owner’s own words as a description, “Done means” and sub-issues. Only confirmation writes the plan and creates those issues. No opinion or count starts work. “Ask again…” allows a change and keeps the earlier round. “Not now” leaves the issue open. “Decline” uses Triage’s existing action.
- [ ] **Tests, and no more:** `nobody_sees_an_opinion_before_it_is_over`, `an_opinion_reads_and_changes_nothing`, `the_summary_names_who_said_it`, `nothing_is_built_without_the_owner`.

### Task 15: Core and `non`: cycles
**First working version (#234).** `crates/core/src/cycles.rs`, `migrations/0029_cycles.sql`, `crates/wire/src/planning.rs`, `crates/core/tests/cycles.rs`. The store runs `cycles::advance` during housekeeping. Dates use the Mac’s local calendar. A cycle keeps its daily counts and issue numbers when it ends. Starting early cannot be undone. Turning cycles back on the same day resumes the same work. Restoring a backup moves open work directly to the current cycle and sends one notice per affected team. A longer cycle shortens the next one. When a cycle ends with open work, one Inbox line reports the move or asks the owner to review it. The owner can remove issues one at a time. Automatic carryover has no single Undo yet.

**Interfaces in use.** `Field::Cycles` on a team takes `null` for off or `CycleSettings { weeks, weekday, ahead, carry }` (Sunday is zero, 1–8 weeks, 1–15 ahead). `Field::Cycle` and `NewIssue.cycle` take a cycle ID. `Op::Cycles { team, show }` gives daily counts and changes for the selected cycle (zero for the current one), plus summaries for the other cycles. Omitting `show` gives full details for all cycles. `OwnerOp::CycleDates` takes the dates shown and both new dates. Agents read with `non cycles --team TST`.

**Further work.** The cases below describe the full plan. Breaks, notes and rules for adding work automatically have no settings yet. Extend the existing checks only where a regression could otherwise go unnoticed.

**With teams under teams** (9f, Task 7) an issue can be in a cycle of a team above its own, and a team that takes its cycles from above makes none. So whatever asks for "the team's cycles" asks one function, which 9f changes.

- [ ] **Step 1: Write the failing tests:**
```rust
cycles_never_overlap_and_every_gap_is_shown()              // proptest: weeks, weekday, rest, a moved end, the same day saved again, both clock changes
a_longer_one_shortens_the_next()                           // or moves all later ones, if chosen; what will change is said first
what_isnt_finished_moves_on_when_it_ends()                 // one change, one undo, one inbox line; each can be taken out of the next one again; canceled ones and those in Backlog or Triage stay behind
moved_on_three_times_is_said()                             // counted from the history
what_came_later_is_told_apart()                            // "17 were in it at the start, and 3 came later"; each number opens its issues
the_mac_slept_over_the_end_of_two_cycles()                 // both end with their own days, and the issues are in the right one
the_numbers_of_a_finished_cycle_never_change()             // `flow` up to its last day; an issue reopened later is shown as that, beside it
what_gets_done_in_a_break_stands_beside_the_last_one()     // what was in it, and without a cycle too if the team says so: "14 of 19 done, and 2 in the break". What begins in a break joins the next one
the_past_cant_be_moved();  beginning_the_next_one_early_ends_this_one();  turning_it_off_ends_the_running_one_and_loses_nothing()
begun_without_a_cycle_joins_it_if_the_team_says_so();  another_team_takes_it_out_of_the_cycle()
open_parts_go_along()                                      // those of the same team that are in no other cycle
a_recurring_one_joins_the_cycle_of_its_due_day()
next_offers_urgent_then_the_running_cycle();  an_agent_sees_the_cycle_and_cant_change_it()
usual_is_what_was_really_done()                            // fewer than three: "Not known yet"; a cycle without any issue doesn't count; never a guess from the number of agents
```
- [ ] **Step 2: Run, implement, run.** Expected: 18 passed. There is no "success" in percent: Linear counts begun work as a quarter done, and that quarter is made up. We say "12 of 20 done, 3 begun". **Commit.** `git commit -m "core: add cycles"`

### Task 16: Core and `non`: initiatives
**First working version (#234).** `crates/core/src/initiatives.rs`, the same `0029_cycles.sql` and `cycles.rs` tests as Task 15. `Initiative { id, name, goal, parent, projects }` belongs to the workspace. It has one optional parent. Projects can belong to several initiatives. `OwnerOp::SaveInitiative { from, to }` checks what the owner saw. `Op::Roadmap` and `non roadmap` list goals, project dates and counts. Undoing creation sets `trashed_at` and keeps the links. Restore initiatives from Trash with their links. Emptying Trash clears their text and links and keeps the projects. Agent briefs include goals from the project’s active initiatives. Updates, health and search remain.

- [ ] **Step 1: Write the failing tests:** `a_project_can_be_in_two_and_counts_once_in_each`; `the_upper_one_holds_the_projects_of_the_lower_ones` (five deep and fifty deep, no circle; from the sixth on it says that it can get slow); `its_course_is_the_sum_of_its_projects` (`flow`; a project that joined later counts from the day it joined); `its_health_is_said_by_somebody_and_never_worked_out` (beside it: "2 on track, 1 at risk, 1 without an update, 1 finished": one that is finished or paused is said as that and not by the health it had last, one whose health is old counts as without an update, canceled ones and drafts aren't named); `an_agent_reads_the_goal_in_its_brief` (one line, only if there is one); `a_draft_project_isnt_named_to_an_agent`; `a_step_that_becomes_a_project_stays_in_its_initiatives`; `in_the_trash_its_projects_stay`; `undo_and_search_know_it`.
- [ ] **Step 2: Run, implement, run.** Expected: 9 passed. **Commit.** `git commit -m "core: add initiatives"`

### Task 17: Web: cycles, the roadmap, and days for your calendar
**Live pages (#234).** The gallery pages are connected by `web/src/screens/{cycles,initiatives}/screen.tsx`. The routes are `/team/:team/cycles` and `/roadmap`. They reuse the issue list, board, history graph, timeline and date controls. The browser check is in `web/tests/real-teams.spec.ts`. The calendar file is a separate, later step.

**Interfaces. Produces:** `CalendarDay { uid: String, title: String, starts_on: Date, ends_on: Date }`, both days included; `calendar_file(days: &[CalendarDay], now: Ms) -> String`, pure, in the form that calendar programs read (`.ics`, RFC 5545); `WindowOp::DaysForCalendar { ticked }`. It is saved as 1b saves an attached file. So this opens no way to the internet.
- [ ] **Step 1: Write the failing browser tests:** "Cycles" and "Roadmap" have a line in the sidebar under "All issues", each only where it is on; the page Roadmap calls one goal an "Initiative", with the little "i"; the running cycle is a list or a board like any other, with the graph beside it, and says how many were in it at the start and how many came later; the next one says "You usually finish 9 to 14" and shows when more is planned; an issue gets its cycle with `⇧C`, by dragging, or for twenty at once; a finished cycle shows what moved on, with "Take it out again" beside each; a break has its own days; dates move with the mouse and the keyboard and can't go into the past; initiatives as a list that folds, with health, milestones and projects, and on the timeline; dragging one under another, or `⇧⌘P`; each opens its projects; the graph has one line for each project, one of which can be brought forward; an update of an initiative is made as that of a project; "Save days for your calendar" lists what will be in the file, and says "This is how it is today. Save it again after a change" and "Your calendar may send it to its company".
- [ ] **Step 2: Write the failing tests for the file:** `only_what_was_ticked_is_in_it` (the due days of projects and milestones at first; cycles, initiatives and issues with a due day can be ticked); `the_last_day_is_whole` (the format names the day after it as the end); `the_same_thing_has_the_same_name_in_every_file` (so that a calendar program can tell it from a new one); `any_title_can_stand_in_it` (commas, line breaks, an emoji, 300 letters).
- [ ] **Step 3: Run, implement as drawn, run.** Expected: 4 passed in the core. Open one file in the Mac's calendar by hand, twice, and write down what it does with the second. **Commit.** `git commit -m "web, core: add cycles, the roadmap and a file for your calendar"`

### Task 18: What came from Linear
**Files:** Create: `crates/core/src/from_linear.rs`. Modify: 1c's `import` and its report. Test: `crates/core/tests/from_linear.rs`, with 1c's made-up records. **Waits for:** Tasks 3, 8, 10, 15, 16; 1c merged

1c keeps every record as it came in `import_raw` under the source `linear`. This reads milestones, cycles, project updates, initiatives and templates from there. Linear isn't asked again.
- [ ] **Step 1: Look at the shape of each record** as 1c fetched it, and write down what it lacks. If the way a template or an update is stored isn't documented, it is shown as text and said so.
- [ ] **Step 2: Write the failing tests:** `each_kind_arrives_and_twice_changes_nothing`; `issues_are_in_their_milestone_and_cycle`; `an_update_keeps_its_day_its_words_and_who_wrote_them`, and its count says "Counted by Linear, not by Nonlinear"; `a_finished_cycle_shows_what_is_known` (new and done; begun: not known); `a_template_that_cant_be_read_whole_is_kept_as_text`; `what_was_changed_here_since_isnt_overwritten`; `the_report_counts_what_came_and_what_didnt`; `what_has_to_be_set_up_by_hand_is_named` (what happens by itself in Triage, reminders, recurring issues).
- [ ] **Step 3: Implement, run, commit.** Expected: 8 passed. `git commit -m "core: bring over milestones, cycles, updates, initiatives and templates"`

### Task 19: Prove it
**Files:** Create: `web/tests/stage-9a.spec.ts`, `docs/notes/stage-9a-results.md`
- [ ] **Step 1:** Real `non`, real server, three made-up agents for a made-up fortnight by the test clock: they file 60 things, rules sort 40, the owner answers 20, a project goes through three milestones, a cycle ends, a chore comes back twice, a vote is apart. At the end every number on every page is counted once more by a slow, simple script from `events` alone, and is the same.
- [ ] **Step 2:** 5,000 issues, 200,000 events, 100 rules: filing an issue stays under 100 ms, `next` under 100 ms, the graph under 300 ms.
- [ ] **Step 3:** The server is stopped hard 200 times around the end of a cycle, a recurring issue and a rule. Nothing is half done, and nothing is done twice.
- [ ] **Step 4:** A fresh agent attacks Triage and the rules with issues from outside, and tries to get its own finding through.
- [ ] **Step 5 (owner):** Without a manual: answer Triage; make a rule from what you see; begin a project from a template; publish an update; say when the project will be done, and where that number comes from. Each stop is a finding.
- [ ] **Step 6:** Set the rows in `docs/linear-parity.md` to done with their pull requests. **Commit.** `git commit -m "docs: record what stage 9a proved"`

### Task 20: Last, for more than one person
Built after everything else, together with 9f, because it needs other people: **taking turns in Triage** (a list of people in turn, away days, an outside schedule for being on call); **initiatives that a team owns,** and private ones, which are named only to those who may see them, as with projects (9f, Task 7); **an initiative that shows under two others.** An address that a calendar program follows by itself is a way out, so it belongs to 9e; the file of Task 17 is none. Before it is begun, it gets a page of its own with files and tests. If nobody asks for it by then, the owner may strike it.

## The rows of `docs/linear-parity.md` for this stage
Estimates: Tasks 2 and 7. Issue templates, form templates, recurring issues: 3, 7, 12, 14. Project milestones, dependencies, templates: 3, 8, 11. Project graph: 9, 11. Project and initiative updates, progress reports, updates drafted by an agent: 10, 11, 16. Draft projects: 2, 11. Initiatives, sub-initiatives, initiative properties: 16, 17; team initiatives: 20. Cycles: 15, 17. Cycles in another calendar program: 17 as a file, 9e as an address. Triage, triage rules: 4, 5, 7; triage responsibility: one who sorts in 5, turns in 20. Triage suggestions: 6, 7. Planning poker: 13, 14.

**When a project is shared** (9f, Task 7b, `brings`): its milestones, updates, cycle and the templates of its team that fit it go along, by themselves. Rules, suggestions in Triage and drafts of updates don't. Of an initiative, whoever gets some of its projects sees its name and state, and of the others only how many there are. Each task here that adds one of these adds its line there.

## What this plan leaves for later
Everything that listens to more than "enters Triage", and running a rule by the clock (9b). Closing issues that nobody touched (9h, Task 29, off). Counting how good estimates were (9b, insights). Readable numbers for projects, such as `P-TST-3`: when a renamed project was once not found. Rules that ask an AI: an agent that sorts Triage does that already. Triage and updates on the phone (the first time somebody misses them there). Finding words in updates by search. The project's own page as a document (7).
