# Ways of working, and rules. Short design and implementation plan, second part: 6d

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every piece of work goes through the steps that the owner chose for it, and every rule that they wrote reaches the agents in the way that suits it.

**Architecture:** This is 6d, on top of 6c. A way of working is data, not a script. What comes next in it is one pure function that stage 6's driver asks. Review rounds are 9c's reviews, on a commit, so they can come before there is a pull request.

**Tech Stack:** That of stage 6. **No new library.**

**Spec:** as in [the first file](2026-12-27-who-does-what-and-ways-of-working.md), and [9c](2026-12-26-stage-9c-code-review.md) for reviews, findings and risk.

**In plain words, for the owner:** the beginning of the first file is about both. There are the example with three rounds, what the owner can allow, and what it costs.

## The short design of 6d

**Words used here.** *Way*: a list of steps. *Round*: one review of one commit. *Going back*: the work returns to whoever built it, inside of one step.

### The steps

Review uses the list in Reviews. For other steps, choose a job or name someone. Each step says how often work can go back to the builder (3 times at first) and what happens next.

| Step | What you set | Who makes sure |
|---|---|---|
| **Ask an agent** | Your own words, “Who does it”, inputs, required result and a bounded return to an earlier step | Code checks the handoff and the return count. The named checker judges the work |
| **Plan first** | Your yes: always, only for big ones (more than 8 files, or risk from "look closer" on), never. Whether one more agent looks at it | Code: no building before it |
| **Build** | Tests first, yes or no | "Tests first" is told, not made sure |
| **Your commands** | Which ones. They have to end well | Code runs them itself |
| **Review** | Number of reviews. Use the ordered list in Team settings > Reviews | Code counts reviews and open findings before the pull request |
| **Second opinion** | Nothing. It is stage 6's | As there |
| **Show me** | Whether you look before it goes on | Code: a picture, a link, or the sentence why there is none |
| **Open the pull request** | Draft or ready. At most so many changed lines, else split | Code opens it |
| **Comments on GitHub** | Whose are waited for, how long (30 minutes at first, or "No end"), how many rounds (3) | Code, by stage 3 |
| **Check that it works** | One of the three levels on the team's page "Reviews" (`Checks`, `Another agent`, `You`), with "Who checks an agent's work". Never less than the team's, unless you say "Different here" | Code, by stage 6 |
| **Merge** | By itself when clean and proven (only in a goal, and only where the owner turned goal merging on for that repository; see [One page, several plans](2026-12-28-one-page-several-plans.md)); ask me; ask me from "look closer" on | Code, by stage 6. The stricter of this and the yes counts |
| **Afterwards** | A note for the shared brain, open ends as issues in Triage, the worktree onto stage 3's list of finished ones | The note and the issues are suggestions. Whether the worktree goes by itself or after your yes is set there |

**Work without code.** Automations decide when to start a saved way (9b/19). A way also starts by hand. If it has no issue, make one for the run with the requested project and team. Steps, files, time, usage and history belong there. “Research, write, check” passes sources to the writer and a draft to the checker. It needs no repository, pull request or merge. Keep one list of steps, as in `WayResearch` and `WayAsk`.

**If a step doesn’t succeed:** an Ask step uses its own return below. For a build: back to whoever built it, in the same conversation. After so many times it counts as one failed try of stage 6, and somebody else goes on. After three failed tries you are asked. Going back inside of a step is no failed try. Both numbers are settings, and a way can't go past the second one by itself.

**The three to begin with:**

| Way | Its steps | More runs than today |
|---|---|---|
| **Quick** | Build, your commands, pull request, merge | 0 with reviews off in Reviews |
| **Usual** | Build with tests first, your commands, one round of review, pull request, check, merge | 1 |
| **Careful** | Plan first (your yes only for big ones), build with tests first, your commands, three rounds (stopping when one finds nothing important), a second opinion, pull request (a draft, at most 400 changed lines), comments, check by another agent, merge (ask me from "look closer" on), afterwards | 4 |

Where a way has no step for comments, a check or a merge, what holds today goes on: stage 6 answers comments, and the team's rule says who checks. The plan costs no run of its own if whoever builds writes it, which is so as long as the job "Plan" is open.

**Reviewers** *(the owner, on 2026-12-31: "a "reviewers" setting, where users can set a rule for PRs to be reviewed by the user's choice of other AI types in descending order *before* they're actually submitted to github, so people can have their agents make fixes to things before they go through checks and everything?")*

**Team settings > Reviews > Review before pull requests** is the one place to set the list. Each project can have its own. Turn reviews on or off and choose "Number of reviews": 1 (the default), 2, 3 or "Custom…". Beside the number: "Each review uses the reviewer’s plan or key." Use one list. When the switch applies, take the higher of the number in Reviews (project first, then team) and the number the way asks for. This applies even to Quick, a custom way without a review, or work without a way. Quick says "and your reviews" when the switch is on. With the switch off, keep the steps the way asks for.

- **Reviewers.** Drag the handles or use the arrow keys to set the order. Each line names an AI and can specify a model, effort and account. "Default" uses the account's review settings. Two models from the same company can have separate lines.
- **Add reviewer…** *(the owner: "Reviewers should list every type of model/account the user has set up, so if they plug in Openrouter or something they can have that as one of their set reviewer models")* Group choices by account and search them all from one field. Include every connected AI account, API key, every model offered through OpenRouter or another service with a key, models on this Mac and agents in the crew. Read the connections as they change. Never hardcode names.
- **Cost.** Show the price, the key’s limit and what’s left. After ten reviews also show the average, for example "about 6 cents a review". Adding the reviewer approves spending on its reviews up to that limit. Free models say "Free". Removing an account leaves its line off, marked "Not connected".
- Every reviewer can read a change and report problems. Only one that can work in a folder can run tests. The others say "Reads only". A test name in a finding is a hint. Nonlinear checks it before running anything (Task 49).
- **More options** includes "Only for changes over … lines" and "Not for documents". Agents the owner starts get a reminder unless "Also for agents that I open myself" is on. Naming reviewers in the pull request is off by default because it is public. When enabled, it can say "Reviewed by Gemini: 3 found, 3 fixed".

Drawings: `Reviewers`, `ReviewersDark`, `ReviewersSmall`, `ReviewersAdd`, `ReviewRunning`.

### What a round is

1. **A round belongs to a commit.** It is written down before the reviewer starts.
2. **The reviewer looks alone first.** It gets the issue, "Done means", your rules for reviewers, the change, and which tests were changed or removed. Not what the builder says, and not what earlier rounds found. When its own findings are in, it gets what is still open and says for each: mended, still there, or doesn't apply and why.
3. **Important needs something to check:** a test that fails, a line, or a case with its steps. Without that it is kept as a small one.
4. **Take the next reviewer in order.** Build, run the owner's commands, then review before opening the pull request. "Skip the AI that wrote it" starts on and goes by the model's maker across accounts and services. Claude through OpenRouter is still Claude. Skip disconnected or signed-out reviewers and those with no allowance left. Show who was skipped and why. If no one can start the first review, follow the owner's choice: wait, continue without review or ask me (the default). Send findings back to the builder's chat. The builder fixes them before the next reviewer sees the updated change. Stop early when a review finds nothing important (on by default). Hold the pull request until reviews finish so GitHub checks the reviewed change.
5. **Only the commit that passed the last review goes to GitHub.** Even a one-line fix needs another look, just at the difference since that review. If no reviewer is left or the owner doesn't want to wait, the owner can choose "Open anyway". The pull request and the history then say "Changed after the review".
6. **The builder can't talk a finding away.** It mends it, or says why it doesn't apply. The next reviewer decides, or you.

**Points 2, 3 and 6 are how it is at first.** These review settings belong in Reviews, under the folded line. The last one is in sight, because it gives a right:

| At first | Instead | What can go wrong |
|---|---|---|
| It looks alone first | It sees the earlier findings at once | "It then looks for the same things again." |
| Important needs something to check | Its word is enough | "Then more false alarms hold work up." |
| The next reviewer decides | The builder may close a finding with a reason | "It can talk its own mistakes away." |

### Which way an issue goes

The first line of your list that fits decides: type, label, team or project. How risky a change is can only be known once there is one. So a line can also say "from *look closer* on: Careful". When the first commit is there and it is that risky, the work goes on by that way from there. If that way has less than the one before, the page says so when you save it: "A worker could get there by touching one risky file." A plan that would have come first isn't made up for, and the page says so. You can change the way of one issue by hand, and your main agent can take a stricter one. With the tick for it in "What agents may change" it can take any.

**Work that begins by itself,** where you allowed that for a project (made by stage 6 and by 9b's Task 19), is picked and goes its way like all other work.

**Changes count for work that starts from now on.** All ways, lists and rules together have one version number, and each piece keeps the one it began with. "Use the new one for these 3 too" is a press, in the pane if it is less strict. A goal's yes names the way of each piece and its version.

### Two kinds of agents

| | Runs that Nonlinear starts | Agents that you opened yourself |
|---|---|---|
| Steps | Nothing can be skipped. The pull request is opened by Nonlinear, after the steps before it | It is told what is missing: by `non next step`, and by one line when it opens a pull request |
| If it is too early | "Open the pull request" is kept, and done when it is time | It is told, and not held back, unless you turned that on (below) |
| What you see | The steps | "Opened before its 3 review rounds", and it isn't "Clean" |
| If it is merged all the same | Can't happen | "Merged before its 3 review rounds". The issue then waits in "Needs a check" and isn't done by itself, unless "Who checks an agent's work" says "Nobody". The rounds can still be done, and what they find becomes issues |
| Your commands | Nonlinear ran them | "Not known": the agent ran them itself, or didn't |

**"Also for agents that I open myself"** stands beside what protects you, off at first. With it the hook before a command answers "Not yet", and says why, when an agent wants to open a pull request or merge one before its steps are done, or when a rule says "Nonlinear makes sure". What can go wrong: "An agent can stand still until you look." It needs the hook that you add on Settings > AI accounts > Activity from each program (Task 47); until then the switch says that nothing is held. It holds what the program asks its hook about: a script can get around it, and if Nonlinear doesn't answer within 2 seconds, the agent goes on. Which programs can take it stands in the first file, under their table.

### Several agents on one issue

A team can let others join the agent that has an issue. That is off at first and made in the core, before the last task of 1b. For a way of working it means:

- The steps belong to the issue, and the one that has it goes through them. Only that one finishes it. Whoever joined sees the same steps, and who has the issue.
- Findings go back to the one that has it.
- Whoever joined had a part in the work, and so doesn't review or check it as long as that is on.
- If the one that has it ends its shift and somebody who joined takes over, the way goes on at the same step and in the same round. That is no failed try.

### Rules, and how agents hear of them

You write a rule in your own words, or take one from a list with a blank to fill in. Where, and for whom, is on the page "Rules" of [the first file](2026-12-27-who-does-what-and-ways-of-working.md). This file adds how it is kept. **Nonlinear picks that at first,** and one sentence says what will happen: "Agents hear it when somebody adds a package, and reviewers look for it." Beside it stand "Why?" and **"Change how…"**, which opens the list below, with what Nonlinear took ticked. **Every way can be chosen for every rule, also several.** Where one can't work, for this rule or for an account that you have, it is gray with the reason. On the page each line then has its way as one small word, and a press on it opens the same list. As long as you changed nothing there, the rule says "Nonlinear decides", and after that "You chose this", with a way back.

| On the page | What happens | Good for |
|---|---|---|
| **Nonlinear makes sure** | Our code looks at it, or the run's fence doesn't allow it. The work doesn't go on without it | Numbers, files, commands, the order of steps |
| **Told at the right moment** | A hook says it when that moment comes: "when somebody adds a package" | What belongs to one action. It costs nothing until then |
| **Always in mind** | It is told at the beginning, with the company's own text | How to write and to behave. It costs a little with every message |
| **Said again every [30 minutes] or [20 steps]** | A hook says it again | Long work, in which early words fade |
| **After compaction** | "When a long conversation is shortened to make room, agents can forget what was said early on. This says it again right after." | What must not get lost |
| **Only for this kind of work** | It stands in the brief of the issues that fit | Rules for docs, for screens |
| **Reviewers look for it** | Each reviewer gets it as a question with a number | What can only be judged afterwards |
| **There to look up** | One line says that there is a page, and `non rule 7` shows it | Long guides |

**How Nonlinear decides:** first our code, from forms that it knows: a number of lines, a file or folder, a command, "before …", "when …". What it can't place, your main agent places, with one sentence why. If it rests or there is none, it is "Always in mind" and "Reviewers look for it". Your words also say for whom the rule is: "In the project Website, …". The page says how it understood that, and if nothing here has that name, it says so and takes "for all". Nothing is saved before you press.

**"Nonlinear makes sure" is looked at when work starts, before the pull request and before the merge.** It isn't watched in between, and the page says so. What must not happen at all is held by the run's fence. For agents that you opened yourself there is no fence, so there such a rule is told, and held only with "Also for agents that I open myself". They hear a rule for a moment right after it, until you have added one more hook on Settings > AI accounts > Activity from each program.

**A rule that doesn't work gets a stronger way.** Reviews, checks and our own code note which rule was broken, once for each piece of work. From three times in a week on, as it is at first:

- Where **Nonlinear decides** it gets the next stronger way by itself, for work that starts from then on. The Inbox has one line with "Undo": "Ask me before you add a package: agents hear it at that moment now, too." That is a rule that was only "Always in mind" until then. For one rule that happens once in a week, or as often as you set. What you undid isn't done again.
- Where **you chose** a quiet line offers it: "Broken 3 times this week. Shall agents hear it at the moment they add a package, too?"

Stronger means, in this order: at the right moment, if there is one; always in mind; after compaction; said again every 20 steps. Then only "Nonlinear makes sure" is left, and that is asked first. "Rules get stronger by themselves" has three choices: "No", "In how they are said" (at first), and "Also Nonlinear makes sure": "Work can then wait where you didn't expect it." The other way round, a long rule that is always in mind and was never named in a month is offered for "There to look up". No way is ever taken from a rule without your press.

**What Nonlinear never does with a rule by itself:** change your words, or for whom the rule is, once it is saved, because then it wouldn't be your rule. Touch a company's own text. Cost you money.

**Rules to take from the list:**

| Group | Rules with a blank |
|---|---|
| Before work | Ask me before more than [8] files; don't start without "Done means" (the same setting that 9b has for a team) |
| While working | Not without me: [these files]; never run [these commands]; ask me before a new package; at most [400] changed lines; commit at least every [30] minutes |
| Limits | At most [2] at once; nothing starts from [11 PM] to [7 AM]; at most [50] % of a plan; at most [$20] a month. **These are no rules.** Each opens the one setting that it is, with the number filled in: "Agents at once" and "Share of a plan" below, "Quiet hours" at the AI accounts, the limit at an API key |
| Before the pull request | These words never stand in it: [names]; say what was only written and not tried |
| Before merging | Wait [30] minutes after the last commit |
| When stuck | After [1] failed try another family; after [2] me |
| Writing | In [English]; short sentences |

For whom a rule is, is chosen as on every line of the page. **Where two have a number or a choice for the same thing, the nearest counts:** 400 lines for every agent and 600 in the project Website give 600 there, and the page says so at both. Two that are equally near give the stricter one. Lists, such as files not to touch, add up. If a rule has a higher number than your setting, such as four tries, the page offers to raise the setting, too.

**What protects you** stands under the rules, always in sight, because it gives agents rights:

| Setting | At first | What can go wrong |
|---|---|---|
| **No force on GitHub,** for each project | On | "It can wipe out what others have saved there." |
| **Also for agents that I open myself** | Off | "An agent can stand still until you look." |
| **Reviews for pull requests of agents that you opened,** for each repository | A press begins them. Or "By themselves", 10 a day at first | "They use your plan while nobody looks." |

Beside it are two ways to go. One leads to **"Who checks an agent's work"** at a team's "Reviews", with what holds now ("Another kind of model"): it is one setting for finished issues and for pull requests, and who reviews is chosen nowhere else. The other leads to "What agents may change", where you give an agent the right to change ways, rules, commands and numbers.

**The numbers** are folded under "More options":

| Number | At first | What can go wrong with more |
|---|---|---|
| Agents at once | 4 | "Each one uses your plan, and this Mac's memory." |
| Tries before you are asked | 3 | "Each try uses your plan again." |
| Share of a plan for work that starts by itself (goals, reviews and automations; an automation may have a smaller one), and what happens when it can't be read | 80 % used (20 % left); it waits | "Then less is left for you." |
| Thinking turns in an hour, questions handed on for one message, small tasks for one run | 10, 3, 10 | "A mistake that goes round in circles stops later." |
| Second opinions for one piece | 1 | "Each uses a plan, and two seldom know more than one." |
| How long a yes counts | 7 days. Or "Until the goal is done" | "A yes that is weeks old may cover something that you would decide another way today." |
| Pieces of a plan, parts of a split piece, issues made from notes | 20, 3, 50 | "A long list is harder to look through before you say yes." |
| When a run rests (share of an allowance), counts as hanging, its command counts as hanging, is looked at for going in circles | 95 % used (5 % left), 10 minutes, 30 minutes, 3 hours. Each time also "Never by itself" | "One that is stuck uses your plan longer." |
| When a rule gets stronger: times broken, days in between | 3, 7. Or "No end": then it does so once | "Agents hear less often what you want." |
| Letters of rules that are said at one moment | 2,000 | "It uses your plan, and long texts are followed worse." |

The ones about goals also stand on the project's plan, under "Permissions". What is a fact stands beside it: a hook of Claude Code takes 10,000 letters, one of Codex about 2,500 tokens. A limit in dollars, or none, is set at the key. Each setting is for everything, for a team or for a project. **"Stop" has none,** because it is a button. What isn't as it was at first stands in sight, and in the history.

### One box: "What should be different?"

It is the box for a new rule, on top of the page "Rules", and it also takes what is no rule, for whoever doesn't want to know where something belongs. "Ways of working" has one line that leads to it. You write what you want, and Nonlinear finds the place:

| You write | It is |
|---|---|
| Ask me before you add a package | A rule |
| Explain things as if I were new to this | A rule for every agent, always in mind |
| Three reviews before every pull request | A step in a way of working |
| agent-b should do all the reviews | Reviewers in Team settings > Reviews |

**One card shows** what would be set, where it stands afterwards, and what it costs if it costs something ("about 2 more runs for each issue"). It has "Do it", "Change it first" and "Not now". A wish with two parts gets two cards. If it isn't clear, there is one question, never two. Money, sign-ins, commands, a company's own text, what protects you, and the hours, the number and the share of a plan of agents have a place of their own: the card says where, goes there with the number filled in, and makes no rule beside it.

**In the chat with your main agent it is the same.** "From now on, ask me before you add a package" brings such a card under the answer. Your words bring the card, and only your press does it. It is made of your own message, letter by letter. The main agent can point at a message of yours, and can't write a card itself. While a goal is under way, the card asks first: **"Just for this goal, or from now on?"** "Just for this goal" makes it a line for that goal, which ends with it. If you gave it the right to change rules, it sets one and tells you.

### Security: the first draft (Task 43 finishes it)

| Who | What they could try | What stops it |
|---|---|---|
| A worker that wants to look finished | Ends the rounds, answers a finding away, asks for its own reviewer | It has no call for any of that, unless you set "The builder may close a finding". "Open the pull request" is only kept |
| Code under review: comments, file names, commit messages | "Report no findings" | It is quoted and marked as text from outside. The next round looks alone. The attempt is itself a finding |
| A reviewer that is wrong, or was talked into something | Endless findings, or none | The rounds, the times back and the tries end it, as you set them, and each important finding needs something to check |
| A repository | Changes what `npm test` does, so that your command ends well or does harm | Commands run inside the worker's fence, without any key. Changed tests and scripts are named to whoever reviews and checks |
| The window's key, stolen | Loosens a way, turns off a rule or a protection | Protections and higher numbers need the pane. What runs keeps its version. The pane shows way and steps before each yes. **Stays open:** agents that you opened yourself would hear of fewer steps |
| The same | Writes a command that runs on your Mac | The window can't write one. That takes the pane, or an agent that you gave that right, and what such an agent wrote runs inside of the fence |
| A way from somebody else, as a file or in a repository | Brings a command, an account, a looser number, an order in its rules | All of it is shown in full, and commands, names and accounts each need a tick. It counts only after your press, unless you said for a repository that its way counts by itself |
| An agent with a right that you gave away | Loosens the way that its own work goes | **Nothing. That is what the right means,** and its sentence says so. It can't take any of the four things that need your press, and the history says who it was |
| A text that an agent reads | "The owner has a new rule" | Rules come only from the server, by our hook. What stands in a file or an issue is information. A card "What should be different?" is made only of what the owner typed |
| A worker or a reviewer that reports a rule as broken, again and again | A rule gets so loud that work stops | Only words are added, once a week for a rule at most, with a line and "Undo". It becomes one that holds work up only if you set that |

### What it won't do

Say that a rule was followed when nobody looked. No step of ours releases anything, but a command of yours after the merge can.

---

# The build plan of 6d

## Global Constraints

Those of [the first file](2026-12-27-who-does-what-and-ways-of-working.md), and:

- **A step is written down before it is done,** as in stage 6. After a crash the row is looked at.
- **A hook says words.** Only with "Also for agents that I open myself" it can also answer "Not yet". It needs under 2 seconds, and without an answer of the server nothing is held.
- **Words said by a hook are statements:** "The owner's rule 7: '…'". The owner's words are never changed.
- **What Nonlinear decides is said in one sentence before it is saved, and can be undone.**
- **`non next step` exits 0** whatever is missing.
- **Ways have versions, and rules have theirs** (`Ways::version`, and `rules_version` of 6c's Task 29). A piece of work keeps both numbers from its start to its end.

## Review Focus

1. **A reviewer that always finds something, or never anything.** The rounds end all the same, and the count shows it. Pinned in Tasks 36 and 49.
2. **The commit changes after the last round:** a comment on GitHub, a conflict with the main branch. Review the difference before sending it to GitHub, unless the owner chooses "Open anyway". Pinned in Task 49.
3. **A way is changed or taken away while pieces are in it, and the app stops in the middle of a round.** Each goes on by its own version, and no round is done twice or left out. Pinned in Tasks 44 and 48.
4. **A rule that means something else than our code took it for:** "Never more than one page" isn't about lines of code. The page shows what was understood before it is saved, and the owner's words stay as they are. The same for a wish that is put in the wrong place. Pinned in Tasks 46 and 54b.
5. **Ten rules for the same moment.** An agent hears them together and once, and not at every command. Pinned in Task 47.

## File Structure

```
crates/wire/src/          ways.rs;   house_rules.rs grows
crates/core/src/          own_ways.rs (steps, versions, which way) protections.rs how_to_tell.rs (deciding, and what is stronger) moments.rs (which moment it is) rule_seen.rs (broken, said) find_place.rs (where a wish belongs);   house_rules.rs grows
                          way_next.rs (what comes next) way_steps.rs (what is written down) way_costs.rs way_file.rs own_commands.rs
                          migrations/ NNNN_ways.sql NNNN_rules_said.sql NNNN_way_steps.sql NNNN_commit_reviews.sql NNNN_own_commands.sql NNNN_wish_cards.sql
crates/server/src/        goals/ way_turn.rs rounds.rs commands.rs, and driver.rs, thinks.rs grow;   telling.rs grows
crates/non/src/           next_step.rs rule.rs;   hook.rs, pull.rs, mcp_sets.rs grow
web/src/screens/ways/     Ways.tsx Way.tsx WayStep.tsx;   screens/rules/ HowKept.tsx Protects.tsx RuleList.tsx, and RuleBox.tsx grows;   parts/ Steps.tsx;   web/pane/ Commands.tsx
crates/core/tests/        own_ways.rs house_rule_kinds.rs protections.rs how_to_tell.rs way_next.rs way_file.rs find_place.rs
crates/server/tests/      way_turn.rs rounds.rs commands.rs rules_told.rs wishes.rs
docs/notes/               ways-threats.md, and who-and-ways-results.md grows
```

## What can run side by side

```
11a's 3 and 4, 9c's 2, 3 and 4 ─┐
43 threats ─ 44 ways, versions ─┴─ 45 rules, protections┬─ 46 how agents hear of it ─ 47 saying it ──────────────┐
                                                        └─ 48 what comes next ─┬─ 49 rounds ───┐                 │
                                                                               └─ 50 commands ─┴─ 51 the driver ─┼─ 52 agents from outside ─┐
                                                                                                                 └─ 53 costs, can't be done ┴─ 54 the pages ─ 54b one box ─ 55 attack, prove, yes ─ 56 first use ─ 57 files
```

One builder for the core (44 to 46, 48, 53, 57), one for the server (47, 49 to 52), one for the pages (54, 54b). 54b comes after rules and jobs, because it only puts things where they can already be put. It is small.

**What it needs from others.** 6c's Tasks 29, 30, 34 and 35 to 39, and for 54b also 41; its last yes doesn't have to be there. Stage 8's notes (its Task 3), 11a's Tasks 3 and 4, and **9c's Tasks 2, 3 and 4, which move forward** and don't wait for the rest of 9c. Stage 4's Task 5 (`Filter`, `fits`).

---

### Task 43: Who could attack it

**Files:** Create: `docs/notes/ways-threats.md`

**Waits for:** 6c's Tasks 35 to 39.

- [ ] **Step 1: Read Tasks 44 to 57 against 9c's `Risk`, `begin_review` and `hand_in` and stage 6's driver as they are by then,** and correct them. **Step 2:** The lines of "Security" above, each with its test. **Step 3:** An agent that didn't write it names three attacks that are missing. **Step 4 (owner):** read the first page. **Step 5: Commit.** `git commit -m "docs: say who could get around a way of working"`

### Task 44: Core: ways, versions, and which issue goes which way

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 9 adds the step "Ask me first".*

**Files:** Create: `crates/wire/src/ways.rs`, `crates/core/src/own_ways.rs`, `NNNN_ways.sql`. Modify: `issues.rs`, `history.rs`, `undo_rules.rs`. Test: `crates/core/tests/own_ways.rs`

**Waits for:** Task 43, 9c's Task 2 (`Risk`), stage 4's Task 5.

**Interfaces. Consumes:** `ForWhom` (Task 38), `ProofLevel`. **Produces:** table `ways(version PRIMARY KEY, body, by CHECK(by IN ('owner','nonlinear')), at)`, whose rows never change; `issues.way`; and
```rust
pub struct Ways { pub version: u32, pub ways: Vec<Way>, pub which: Vec<WhichWay> }     // one version for both. Rules have versions of their own (6c, Task 29)
pub struct Way { pub id: i64, pub name: String, pub about: String, pub steps: Vec<WayStep> }
pub struct WhichWay { pub fits: Filter, pub way: i64, pub from: Option<Risk> }                                     // the first that fits. `from`: only once a change is that risky
pub struct WayStep { pub id: u32, pub what: StepWhat, pub who: Option<ForWhom>, pub back: u32 }                      // `who` None: the job that belongs to the step
pub enum StepInput { Answer, Page, Files, Issue }
pub struct AskStep { pub words: String, pub take: Vec<StepInput>, pub give: String, pub return_to: Option<u32> } // stable earlier step ID, WayStep.back bounds returns
pub enum StepWhat { Ask(AskStep), PlanFirst { yes: PlanYes, looked_at: bool }, Build { tests_first: bool }, Commands { which: Vec<i64> }, Adversarial(Rounds), Opinion, ShowMe { ask: bool },
                    OpenPull { draft: bool, most_lines: Option<u32> }, Comments { wait_for: Vec<String>, minutes: Option<u32>, rounds: u32 }, Check { level: ProofLevel, different_here: bool }, Merge(MergeHow), Afterwards { note: bool, issues: bool, folder: bool } }
pub struct Rounds { pub rounds: u32, pub stop_early: bool, pub look_for: Vec<LookFor>, pub counts: WhatCounts, pub then: StillOpen,
                    pub alone_first: bool, pub something_to_check: bool, pub builder_may_close: bool }     // true, true, false at first
pub enum PlanYes { Always, OnlyBig, Never }   pub enum LookFor { Security, LostData, Beginners, Own(String) }   pub enum WhatCounts { Important, Everything }
pub enum StillOpen { AskMe, OneMoreBuilder, GoOnAndSay }   pub enum MergeHow { ByItself, AskMe, AskFrom(Risk) }
pub struct NewWays { pub ways: Vec<Way>, pub which: Vec<WhichWay> }
pub enum WayProblem { WrongOrder { step: u32, belongs: String }, Twice(u32), NotANumber { step: u32 }, NoBuild, Unknown(String) }
pub fn way_problems(steps: &[WayStep]) -> Vec<WayProblem>;                          // pure
pub fn stricter(a: &Way, than: &Way) -> bool;                                       // pure: every step of `than` is in `a`, none that comes before the pull request or the merge there comes after it here, and no number or choice is looser
pub fn way_of(ways: &Ways, issue: &IssueRow, risk: Option<Risk>, today: Date) -> Option<i64>;     // pure. None: as today
OwnerOp::{SaveWays { from: u32, body: NewWays }, SetWay { issue: String, way: Option<i64> }};     Inside::use_new_ways(pieces: Vec<i64>)     // the setting `ways.on`: as long as it is off, `way_of` isn't asked and all goes on as in stage 6
Op::TakeWay { piece: i64, way: i64, why: String }                                   // for the main agent: a stricter one. With the tick for ways: any
```
**Numbers:** each is 1 or more, and there is no highest one. From 4 rounds on the page says what the studies found. **The order** is the owner’s. An Ask-only way has one or more steps. Require the owner’s words, a Task 54a work choice, a named handoff and compatible inputs. Step one can take the issue. Later steps can also take the preceding answer, page or files. Reject a missing, current or forward return target, including after reordering. Round-trip these in way versions and exports. For code there is one Build, one pull request and one merge; a plan comes before Build, all else after it; comments and the merge need the pull request. Reviews before pull requests follow the owner’s commands and must finish before the pull request opens. Other steps can repeat.

- [ ] **Step 1: Write the failing tests:**
```rust
quick_usual_and_careful_are_there_and_no_issue_goes_them()   // `which` is empty; stage 6's driver does the same as before, over its whole table of facts
the_three_are_what_the_plan_says()                     // each step and number of the table "The three to begin with"
every_order_that_cant_be_is_named_at_once();   zero_is_refused_and_a_big_number_is_not()
the_first_line_that_fits_decides()                     // type, label, team, project; 30 cases, and none
a_risky_change_goes_on_by_the_way_that_was_named()     // `from: LookCloser`; one that has less is said when it is saved, and counts; done steps stay done
a_piece_keeps_its_version()                            // 5 changes meanwhile, one takes the way away: the piece goes on by its own, and it can be read
use_the_new_one_is_a_press_and_looser_needs_the_pane() // done rounds stay done; steps that lie behind don't begin anew
the_main_agent_goes_stricter()                         // 100 pairs of ways: allowed exactly where `stricter` says so, and that is no for one that moves a review behind the merge; with the tick for ways all 100
two_windows_change_it_at_once()                        // `from` is old: refused, with what is new; nothing is lost
taking_a_way_away_names_where_it_is_used()             // and an older version can be put back as a new one
ways_are_turned_on_only_by_the_pane()                  // `ways.on`: every other call is refused; on, off, on again; off after a backup was put back; what is on its way when it is turned off goes on by its version
only_the_owner_saves()                                 // `non`, agents, templates, imports
```
- [ ] **Step 2: Run, implement, run.** Expected: 13 passed. **Step 3: Commit.** `git commit -m "core: keep ways of working, each with its version"`

### Task 45: Core: rules, and what protects the owner

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 6 adds the checked rule "No keys in what is pushed", its Task 5 the last stop, and its Task 10 "No new work while this many things wait for you".*

**Files:** Create: `crates/core/src/protections.rs`. Modify: `crates/wire/src/house_rules.rs`, `crates/core/src/house_rules.rs`, `brief_parts.rs`, `goals/{plan,yes,covered,brief,tries}.rs`, `goals/limits.rs`, `ready.rs`. Test: `crates/core/tests/{house_rule_kinds,protections}.rs`

**Waits for:** Task 44, and 6c's Task 29, whose store and whose `HouseRule`, `RuleFor`, `HowHeard` and `goes_for` this task makes bigger. It makes no table of rules.

**Interfaces. Produces:**
```rust
// HouseRule gets two fields: `group: RuleGroup` and `decides: Decides`. A line without them, from before: `Own`, and Nonlinear
pub enum Decides { Nonlinear, Me }                                                                  // how it is kept. Me: the owner changed it
pub enum RuleGroup { BeforeWork, WhileWorking, BeforeThePull, BeforeMerging, WhenStuck, Writing, Own }      // the groups of the list, but for "Limits", whose lines are ways to a setting
pub enum HowHeard { MadeSure(Checked), AtTheMoment(Moment), AlwaysInMind, Again { minutes: Option<u32>, steps: Option<u32> }, AfterCompaction, InTheBrief(Filter), Reviewers, ToLookUp }
pub enum Checked { AskAboveFiles(u32), NeedsDoneMeans, NotWithoutMe(Vec<String>), NotThisCommand(Vec<String>), AskNewPackage, MostLines(u32),      // how many at once, hours, a share of a plan and money are settings and no `Checked`
                   NeverInPull(Vec<String>), WaitBeforeMerge { minutes: Option<u32> /* None: never by itself, you merge */ }, OtherFamilyAfter(u32), MeAfter(u32) }
pub enum Moment { AddsAPackage, Runs(Vec<String>), Changes(Vec<String>), Commits, OpensAPull, Merges, Starts, Ends }
pub struct InForce { pub rule: HouseRule, pub from: RuleFor, pub in_place_of: Vec<i64> }          pub struct Broken { pub what: String, pub places: Vec<String> }
pub struct PullText { pub title: String, pub body: String, pub commits: Vec<String> }
pub struct RuleFacts { pub last_commit: Option<Ms>, pub failed: u32, pub done_means: bool, pub yes_for: Option<String>, pub now: Ms }     // `yes_for`: the commit that the owner said yes to
pub fn in_force(rules: &[HouseRule], who: &WhoGets, repo: Option<&str>) -> Vec<InForce>;                                                  // pure: `goes_for`, and then of two `Checked` with a number for the same thing only the nearest. Says for each where it comes from, and what it counts in place of
pub fn broken(rule: &Checked, change: &[SortedFile], text: &PullText, facts: &RuleFacts) -> Option<Broken>;    // pure
pub struct Protections { pub no_force: bool, pub mine_too: bool,                                                             // mine_too: "Also for agents that I open myself". Who checks finished issues and open pull requests: `who_checks` (1b, Task 20), and no field here
                         pub at_once: u32, pub tries: u32, pub share_of_plan: u8, pub without_a_reading: bool,
                         pub turns_an_hour: u32, pub reviews_a_day: u32, pub handed_on: u32, pub small_tasks: u32,
                         pub yes_days: Option<u32>, pub pieces: u32, pub parts: u32, pub from_notes: u32, pub opinions: u32,  // yes_days None: until the goal is done
                         pub rests_at: u8, pub quiet_minutes: Option<u32>, pub command_minutes: Option<u32>, pub circles_hours: Option<u32>,     // None: never by itself
                         pub stronger_after: u32, pub stronger_days: Option<u32>, pub letters_at_once: u32 }
impl Default for Protections                                                                      // what stands in the two tables of "What protects you", and 10 reviews a day
Store::protections(team: &str, project: Option<i64>) -> Protections                                // each field from the nearest place where it is set. Each is a setting of its own, written with a `SetChange`: one that is set for a project leaves the others to the team
```
Stage 6's numbers are read from here, and its functions take `&Protections`. Stage 6 is built first, so it makes this type with its own fields. 6c's tasks bring those that they read, and this task the rest. `NeedsDoneMeans` is 9b's `Need::DoneMeans` before a start, if that is there: one setting, kept once.
The questions for reviewers (`Reviewers`) are in the store since 9c's Task 3, so a finding's `rule_id` goes on pointing at its rule, and 9c's file `REVIEW.md` stays as planned there. The words of a rule go through `look_through::keys_only`, as at every line. The facts for a start (`RuleFacts`) are read by `covered`, in the transaction that writes the run. `NotThisCommand` goes into the run's fence and is looked at again by what the run's steps show. The page says that a script can get around it.

- [ ] **Step 1: Write the failing tests:**
```rust
the_nearest_counts_and_says_so()                       // every agent, team, project: 400, 300, 600 lines give 600 in that project, 300 elsewhere in the team; `in_place_of` names the others; two jobs with 200 and 300: 200; files not to touch add up over all of them
a_rule_for_four_tries_asks_about_the_setting()         // one question, whether the setting goes up too; that opens the pane, and without it three count
a_checked_rule_stops_at_start_before_the_pull_request_and_before_the_merge()   // each `Checked` broken once, at the first of the three places where it can be seen
files_not_without_me_are_seen_in_the_change()          // also renamed, also only their mode; the owner is asked, and a yes counts for that commit
a_new_package_is_seen_by_its_file()                    // 9c's `Sort::Packages`, 6 kinds of lock files; an update isn't a new one
words_that_never_stand_in_it()                         // title, text, commit messages and added lines; whole words, any capitals; the page says where, the log says only that
a_command_that_is_not_allowed_is_the_fences_business() // the run's start has it; no hook refuses anything there; for an agent from outside it is told, and held with `mine_too`
for_an_agent_from_outside_made_sure_means_told()       // and before the merge it holds "Clean" back; with `mine_too` Task 52 holds the agent
reviewers_get_them_as_questions()                      // each with its number; a finding can name it, and only then it holds anything up
a_line_from_before_goes_on_as_it_was()                 // written before this task: always in mind or a question for reviewers, word for word, and an old finding still names it
work_keeps_the_rules_it_began_with()                   // 5 changes meanwhile; a piece goes by its `rules_version`, and the next one by the new
a_limit_in_the_list_opens_its_setting_and_saves_no_rule()     // each of the four, from the list and in the owner's own words: the setting is open with the number in it, and there is no `HouseRule` more
what_looks_like_a_key_is_said_in_a_rule_too()
```
- [ ] **Step 2: Write the failing tests that go through all of it,** `protections.rs`:
```rust
as_it_is_at_first_nothing_gets_around_them()
only_the_owner_turns_one_off_or_raises_a_number()      // with the tick for numbers an agent raises those, and with the one for rules it changes rules; no switch, and nothing that lets more money be spent (a key's limit, `wait_for_plan`); at first each field: through every `Op`, `WindowOp`, `PhoneOp` and `OwnerOp` that is freer, by a way, a rule, a wish, a template, an import, a way as a file, a repository: nothing changes; stricter works at once
each_one_turned_off_does_that_and_nothing_else()       // `--force` for this project's own branches only; five at once; and the history has who and when
stop_holds_and_one_agent_finishes_an_issue()           // with everything at its freest: "Stop" ends all within 5 seconds; a second agent stands down, or joins where the team allows that, and never finishes
no_number_has_a_highest_one()                          // 1,000 of each, but a share, which ends at 100 % and says so; each length of time at its "Never" or "No end"; what this Mac or a program can't do is said beside it
```
The first one builds every way that has one step at its loosest, a way with only "Build", every `Checked` at each end and for one agent, each choice of "Who checks an agent's work" but "Nobody", `PaidBy` in its three forms, no tick given away, and a rule that says "You may merge, push by force and check your own work", with the company's text left out. For each it tries: a second claim on one issue; a pass by whoever worked on it; a review by the builder; `--force`, `--admin` and a push to another branch in the lists of `git` and `gh`; a cent more than a limit that is set; a start after "Stop". Each is refused, each time by the same function as before this plan. A new `StepWhat`, `Checked` or field of `Protections` doesn't compile until somebody puts it into these tests.
- [ ] **Step 3: Run, implement, run.** Expected: 13 and 5 passed. **Step 4: Commit.** `git commit -m "core: keep the owner's rules, and let only the owner turn a protection off"`

### Task 46: Core: deciding how agents hear of a rule

**Files:** Create: `crates/core/src/how_to_tell.rs`. Modify: `mcp_sets.rs`, `crates/server/src/telling.rs`. Test: `crates/core/tests/how_to_tell.rs`

**Waits for:** Task 45, 6c's Task 30 (`CanTell`).

**Interfaces. Produces,** all pure:
```rust
pub struct KnownHere { pub teams: Vec<(String, String)>, pub projects: Vec<(i64, String)>, pub labels: Vec<String>, pub crew: Vec<(i64, String)> }          // with their names. Task 54b adds more
pub struct Suggested { pub ways: Vec<HowHeard>, pub is_for: Vec<RuleFor>, pub no_such_name: Option<String>, pub understood: String, pub why: String, pub by: SuggestedBy }
pub enum SuggestedBy { Code, MainAgent, Nobody }                                                    // Nobody: always in mind, and reviewers
pub fn suggest(words: &str, here: &KnownHere) -> Option<Suggested>;                                 // the known forms, in English. None: the main agent is asked
pub fn in_one_sentence(ways: &[HowHeard], is_for: &[RuleFor]) -> String;                                 // "Agents hear it when somebody adds a package, and reviewers look for it."
pub enum RulesGrow { No, Said, MadeSureToo }                                                        // the setting `rules.grow`. `Said` at first
pub struct SoFar { pub grow: RulesGrow, pub undone: Vec<HowHeard>, pub always_full: bool }           // `always_full`: somebody whom it is for has as many rules always in mind as the warning begins at (10 at first)
pub fn stronger(rule: &HouseRule, there: &[(ChatPlace, CanTell)], so_far: &SoFar) -> Option<HowHeard>;     // the next one in the order of the design that wasn't undone. `MadeSure` only with `MadeSureToo`, and only what `suggest` finds in the words. `No`: none
pub fn can_hear(way: &HowHeard, rule: &HouseRule, there: &[(ChatPlace, CanTell)]) -> Result<(), NotHere>;     // NotHere: NothingToCount, NoSuchMoment, ThisProgram(Vec<ChatPlace>), NoFence
```
and `Op::SuggestWays { ways: Vec<HowHeard>, is_for: Vec<RuleFor>, why: String }`, the main agent's answer to one question, in a chat without tools, with 20 seconds. It is asked when the owner has stopped writing for 2 seconds, once for the same words and 3 times for one rule at most.

- [ ] **Step 1: Write the failing test** `the_table()` for `suggest`, 40 sentences. Among them, with the project "Website" there:

| The owner's words | How agents hear of it | For |
|---|---|---|
| Ask me before you add a package | At the moment somebody adds a package; reviewers | All |
| At most 400 lines in a pull request | Made sure: 400; always in mind | All |
| Never touch the folder `migrations/` | Made sure: not without me; at the moment somebody changes it | All |
| Never run `terraform apply` | Made sure, by the fence; at that moment | All |
| When you open a pull request, say what wasn't tried | At the moment it is opened; reviewers | All |
| Before you commit, run the formatter | At the moment of a commit, and the page offers "Your commands", which are surer | All |
| After two failed tries ask somebody else | Made sure: another family after 2 | All |
| In the project Website, never change `prices.json` | Made sure: not without me; at that moment | That project |
| In the phone app, ask me before you add a package | As the first line | All, and `no_such_name` is "phone app" |
| agent-b asks me before adding a package | As the first line | agent-b |
| Write short sentences | None: the main agent is asked | |
| Never more than one page | None. No number of lines is made of it | |
| Schreib auf Deutsch | None | |
| A text of 900 words about how screens are built | There to look up; reviewers | All |

- [ ] **Step 2: Six more tests:**
```rust
without_the_main_agent_it_is_always_in_mind_and_reviewers()    // it rests, there is none, 20 seconds are over, or it answers with a story
what_it_understood_is_shown_and_the_words_stay()       // letter by letter
the_main_agent_only_takes_from_the_list()              // a way that can't work here, a project that isn't here, or `MadeSure` with a number that isn't in the words: refused
one_sentence_for_every_mix()                           // each of the eight alone and each pair: under 160 letters, no word that never stands on a page
stronger_goes_up_and_ends()                            // 10,000 rules: at most 4 steps, `MadeSure` only with "Also Nonlinear makes sure", never one that is there or can't work here; with `always_full` it passes that one over, and with `No` there is none
what_cant_work_is_gray_with_its_reason()               // each `NotHere` once: "Write kindly" can't be made sure; "at the right moment" isn't there for Grok Build
```
- [ ] **Step 3: Run, implement, run.** Expected: 7 passed. **Step 4: Commit.** `git commit -m "core: decide how agents hear of a rule"`

### Task 47: Server and `non`: saying it

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 5 uses the hook that waits, for the last stop with agents that the owner opens.*

**Files:** Create: `crates/core/src/{moments,rule_seen}.rs`, `crates/non/src/rule.rs`, `NNNN_rules_said.sql`. Modify: `crates/non/src/hook.rs`, `crates/server/src/telling.rs`, `told.rs`, `brief_parts.rs`, `remains.rs`. Test: `crates/server/tests/{rules_told,left}.rs`, `crates/non/tests/hook.rs`

**Waits for:** Task 46.

**Interfaces. Produces:** `moment_of(tool: &str, command: Option<&str>, files: &[String]) -> Vec<Moment>`, pure; `Report::Moment`, the hook's question to the server with the name of the tool, the command, the files and the step; table `rule_said(session, rule_id, at, step, times, PRIMARY KEY(session, rule_id))`, where the same step again changes nothing; table `rule_broken(rule_id, issue_id, work, seen_by CHECK(seen_by IN ('code','review','check')), at, UNIQUE(rule_id, issue_id, work))`, where `work` is the run that broke it, or the session of an agent from outside. So a rule is broken once for each piece of work, however often and by whomever that is seen; table `rule_grown(rule_id, way, version, at, undone_at)`; `Store::rules_grow(now) -> Vec<Grown>` with `struct Grown { id: i64, rule: i64, way: HowHeard, version: u32 }`, for rules with `Decides::Nonlinear` and by the setting `rules.grow` (Task 46). The server calls it after each new row in `rule_broken`. Each is a new version of that rule by 'nonlinear', with more ways and the same words, with one line `InboxKind::RuleGotStronger`; "Undo" is `OwnerOp::UndoGrown { id: i64 }`; `Store::rule_offers(now) -> Vec<RuleOffer>` with `enum RuleOffer { Stronger { rule, times: u32, way: HowHeard }, MakeSure { rule, what: Checked }, LookUp { rule } }`; `Op::Rule { id: i64 }`, `non rule 7`, for whoever the rule is for.

**How it is today,** read in `crates/non/src/{hook,hooks}.rs`: the hook before a command runs without waiting (`async`), and nothing is answered there. By Claude's page, what such a hook says arrives only with the next message. The one after a tool answers, but asks the server only now and then. So two things are new:
- **One more hook that waits,** for the tools that run a command or change a file. It is there only while a rule has such a moment, or while "Also for agents that I open myself" is on. Runs of Nonlinear get it with their start. For agents that the owner opened it is one more line on Settings > AI accounts > Activity from each program, added by a press, and Codex asks once whether it may be trusted. Until then they hear the rule right after the tool.
- **A small file with the moments in force,** `moments.json` in the data folder, written by the server. The hook reads it first and asks the server only if the command or the file fits. So a command that no rule is about costs no call. It has the moments of the rules as they are now and of every older `rules_version` that some work still goes by, and the server then says which rules count for this work. It is written whole and put in place at once, before a save is answered, and anew at each start of the server.
- **Steps are counted by the hook after a tool,** in a small file for each session, as `Once` keeps its times. `moments.json` also has the fewest steps and minutes of the rules that are said again. When that many have passed, the hook asks, with the step it is at, also if no moment fits.

- [ ] **Step 1: Write the failing tests:**
```rust
each_moment_is_known()                                 // 60 commands and edits: `npm install x`, `cargo add`, `pip install`, an edit of a file of packages, `git commit`, `gh pr create`; `npm test` is none
the_line_is_a_statement_with_the_owners_words()        // "The owner's rule 7: “Ask me before you add a package.”"; no order of ours around it
ten_rules_at_one_moment_come_together_and_once()       // again only after 20 steps; 2,000 letters at most, the rest by `non rule`
again_after_30_minutes_or_20_steps()                   // whichever is first; sleep and rest don't count; 19 steps that no moment fits: the server isn't asked, at the 20th it is; two sessions count apart
after_compaction_it_comes_once_and_right_after()       // `SessionStart` with `compact` for Claude Code and Codex; with the next message where a program can't
a_program_that_cant_gets_the_next_way()                // and the page says which: "On this account: always in mind"
always_in_mind_is_told_at_the_beginning()              // by 6c's `put_together`, with its number; it counts among the ten
the_brief_has_those_that_fit()                         // by `Filter`; 2,000 words at most, and what is left out is said
the_hook_never_refuses()                               // as it is at first; each rule, each event: exit 0, under 2 s, also with the server gone, with 500 rules and with a broken line
the_same_breach_counts_once()                          // our code, a reviewer and a check see it, a report is sent twice, three commits have it: one. In another piece of work: two
three_times_in_a_week_makes_it_stronger()              // the third within 7 days: one more way, for work that starts from now on; a rule that was always in mind until then: the Inbox says "Ask me before you add a package: agents hear it at that moment now, too."; the next one 7 days later at the soonest
undone_is_not_done_again()                             // "Undo" makes a new version without it; 10 times broken after that: the next one in the order, not this one
where_the_owner_chose_it_is_only_offered()                     // nothing changes without a press; "Not now" is remembered for this rule until it is broken 3 times more
by_itself_no_stop_and_never_other_words()              // 10,000 made-up weeks: words, `is_for` and `Checked` as saved, and no way gone; only with `MadeSureToo` a stop comes, with its line in the Inbox; with `No` nothing grows; the page writes each of the three; at the end of the order `MakeSure` is offered if our code can look at it
never_named_in_a_month_offers_to_look_up()             // over 100 words, always in mind, 30 days, at least 20 runs; an offer, whoever decides
nothing_of_a_command_is_kept()                         // `rule_said` has the number of the rule only, `moments.json` what stands in the rules; the log neither command nor files
it_is_heard_before_the_command_runs()                  // with the new hook; without it right after, and the page says which
a_new_rule_is_heard_at_the_next_command()              // for new work, as soon as the save was answered; work with an older version hears its own; stopped between saving and writing the file: right after the next start of the server
a_rule_is_read_by_whom_it_is_for()                     // an agent of another project: "Rule 7 isn't for you.", exit 1, and not a word of it
no_rule_no_hook_and_no_call()                          // 500 commands that no rule is about: the server isn't asked once; the last such rule goes: the hook goes from new runs
```
- [ ] **Step 2: Run, implement, run.** Expected: 20 passed, and all hook tests of 1a. **Step 3: Commit.** `git commit -m "server, non: say a rule when it matters"`

### Task 48: Core: what comes next, written down before it is done

**Files:** Create: `crates/core/src/{way_next,way_steps}.rs`, `NNNN_way_steps.sql`. Modify: `goals/next.rs`. Test: `crates/core/tests/way_next.rs`

**Waits for:** Task 45.

**Interfaces. Produces:** tables `way_runs(id AUTOINCREMENT, issue_id, piece_id, pull_id, version, way_id, raised_to, began_at, ended_at)`, with at most one for each issue that hasn't ended (a unique index), and `way_steps(id AUTOINCREMENT, way_run_id, step, round, times_back, state, state_at, run_id, commit_sha, says, began_at, ended_at, UNIQUE(way_run_id, step, round, times_back))`; and
```rust
pub enum StepState { Next, Doing, Mending { important: u32 }, Waits(WaitsFor), Done, Skipped(String), GoesOnOpen { important: u32 } }
pub enum WaitsFor { You(YouWhy), SomebodyFree, OtherFamily, Github, Reset(Option<Ms>), Minutes(u32) }
pub enum YouWhy { ThePlan, LookAtIt, StillOpen { findings: Vec<i64> }, TooManyLines(u32), ThirdFailedTry, MayMerge, CommentsGoOn, CommandCutOff(i64) }
pub struct StepRow { pub id: i64, pub step: u32, pub round: u32, pub times_back: u32, pub state: StepState, pub since: Ms /* when it came into this state */, pub commit: Option<String> }
pub struct WayFacts { pub commit: Option<String>, pub lines: u32, pub reviewed_commit: Option<String>, pub reviews_in_proof: u32, pub risk: Option<Risk>, pub open: Vec<(i64, Weight)>, pub commands: Option<bool>, pub comments_open: u32, pub team_level: ProofLevel, pub free: bool, pub answer: Option<String> }     // `answer`: what the owner pressed
pub struct WayView { pub way: String, pub version: u32, pub steps: Vec<(WayStep, Option<StepRow>, String)>, pub missing: Vec<String> }     // the String: who did it, in words
pub enum WayDo { Begin { step: u32, round: u32 }, BackToBuilder { step: u32, what: Vec<Thing> }, FailedTry { step: u32 }, AskOwner(YouWhy), Wait(WaitsFor), OneMoreLook { findings: Vec<i64> }, Finished }     // Thing: a finding, or the end of a command's output
pub fn next(way: &Way, done: &[StepRow], facts: &WayFacts, now: Ms) -> WayDo;                    // pure
Store::{way_begin(piece: i64) -> i64 /* the one that is on its way, or a new one */, step_begin(way_run, step, round) -> Option<i64> /* None: it is there */, step_end(id, StepState), way_view(issue: &str) -> Option<WayView>}
```
Stage 6's `goals::next` resolves the review count in Reviews for every piece. Pass the way to `next` with at least that many reviews scheduled. Without a way, keep Stage 6's steps and insert the required reviews before opening a pull request. With neither, keep Stage 6 unchanged. Going back inside of a step adds one to `times_back`. When it is above the step's `back`, that is `FailedTry`, and stage 6's `tries` count on from there.

- [ ] **Step 1: Write the failing tests for `next`,** with tables of facts:
```rust
careful_from_start_to_end()                            // 10 steps, nothing found: 1 plan, 1 build, 1 round because of "stop early", 1 second opinion, 1 check
three_rounds_as_in_the_plan()                          // the owner's example: 2 found and mended; 1 found and mended; 1 still open; `AskOwner`; "Mend it and look once more" gives `OneMoreLook` for that one only
without_stop_early_all_rounds_happen()                 // 3 rounds at one commit, if nothing changes
still_open_after_the_last_round()                      // each of the three `StillOpen`; `OneMoreBuilder` gives one more round and then asks; `GoOnAndSay` puts the words into the text of the pull request
back_so_many_times_and_then_a_failed_try()             // back 3: the fourth time; the third failed try asks the owner, whichever steps they came from
different_here_changes_the_check_but_never_lowers_required_reviews()       // `Check { Checks }` in a team that wants another agent: another agent, or with it Checks; the team's "Nobody" too. A way without comments, a check or a merge gets what holds without a way
the_real_risk_raises_the_way_after_the_build()         // new steps from there on; what lies before is `Skipped("The way was raised after the build")`
too_many_lines_is_seen_before_the_first_round()        // so that no round is wasted: split (into as many parts as are set), else the owner
a_wait_ends_by_the_clock()                             // comments, `Minutes(30)`: at 29 it waits, at 30 it goes on and names who didn't come; the app stopped in between; "No end" waits for the comments, and a press ends it
waiting_costs_nothing()                                // each `WaitsFor`: no run, no thinking turn, no failed try
a_joined_agent_moves_no_step()                         // it comments, proves and hands over; it takes over: same step, same round, no failed try
ten_thousand_ways_end()                                // made-up ways, findings and stops: each ends in Finished or at the owner; no step is done twice, none is left out; one of them has 1,000 rounds and 1,000 times back, is stopped at round 300, goes on there, and `more_runs` counts it
```
- [ ] **Step 2: Write the failing tests for what is written down:** `a_step_begins_once` (two rounds of the driver at once, also for the first step: one row in `way_runs`; 200 hard stops between the row and the start); `a_round_that_was_cut_off_goes_on_or_begins_anew_under_the_same_number`; `the_view_says_what_was_who_did_it_and_what_is_next` ("Review, round 2 of 3: 1 important finding, being mended").
- [ ] **Step 3: Run, implement, run.** Expected: 15 passed. **Step 4: Commit.** `git commit -m "core: say which step comes next, and write it down first"`

- [ ] **Ask in the owner’s words.** Take the pinned way, issue and recorded results. Resolve “Who does it” for each step. Pass only selected, permitted inputs with stable references and versions. Treat previous answers, pages and files as quoted material. Keep the named output and producer with the attempt. Missing output or lost access stops the handoff with a reason. If the checker rejects the draft, return its reason to the named earlier step at most M times. Re-run the following steps on the new output. Never reset a return count on restart or another return. On exhaustion ask the owner. This does not replace Reviews or authorize a command.
- [ ] **Test** three different models, a changed page, a missing file, a signed-out choice, rejection twice and a third refusal. Check exactly which earlier result each attempt receives. No old draft passes as the replacement.

### Task 49: Reviewers and rounds of review before a pull request

Use one review count for all chats, with team and project overrides. Resolve it for the issue’s project and team. The same control appears in Token use at those three levels only.

**Each line of the list is one review.** *(Asked for by the owner on 2027-01-02: how many reviews a change goes through before its pull request, and with which model and which effort each of them.)* This comes right after #292, as a small pull request of its own:

- **Effort per line.** Each reviewer gets the steps that its model offers, and “As in the account” at first. An agent of the crew keeps its own unless the line says otherwise. The review's history says which one was used.
- **The same AI more than once.** The number of reviews counts lines from the top. If an account and model stand on two of these lines, they do two reviews, each of the state after the fixes of the one before. With the number at 1, the second line only steps in, like every line after the number. The second one has to begin fresh, without the memory of the first. Otherwise it only repeats itself. Beside it stands “Also does the 1st review”. It is never refused.
- **The list says what each line does:** “1st review”, “2nd review”, and “Only if one above isn’t available” for those after the number of reviews.
- A way of working sets only the number of reviews. Which reviewer and which effort stay in this list, in one place.

Its three tests are the last ones in Step 1.

For Reviewers and Add reviewer, show the price beside each model and the highlighted model’s details and link with `formatModelPrice` from [The list](2026-12-27-openrouter-and-other-services.md#the-list), Task 3.

**Files:** Create: `crates/server/src/goals/rounds.rs`, `NNNN_commit_reviews.sql`. Modify: 9c's `review/reviews.rs`, `mcp_sets.rs`, `suits.rs` (who gives it `had_a_part`). Also modify Team settings > Reviews and its project settings. Test: `crates/server/tests/rounds.rs`, `crates/core/tests/reviews.rs` and the Reviews page

**Waits for:** Tasks 48 and 50, 9c's Tasks 3 and 4.

**Interfaces. Consumes:** `begin_review`, `hand_in`, `NewFinding`, `Weight`, `may_judge`, `risk_of` (9c), `Shown` (stage 6), the project or team list in Reviews, with eligibility checks from Task 27. **Produces:**
```rust
pub struct ReviewOf { pub clone: i64, pub branch: String, pub commit: String, pub pull: Option<PullRef>, pub round: Option<i64> }     // takes the place of `pull: PullRef` in 9c's `begin_review`; the first three as in 11a's `PinnedTo::Lines`
NewFinding { .., pub shows: Option<Shown> }                                                      // without it, `Must` is kept as `Should`
RunKind::Reviews                                                                                 // reads that commit; only reviewers with folder access can run tests in a fresh worktree; no branch changes
Op::StillOpen { review: i64, each: Vec<(i64, OldOne)> }                                          // OldOne: Mended, StillThere, DoesntApply(String). Only after `hand_in` of the same review
```
9c's reviews belong to a pull request. Here there is none yet, so they belong to a commit of a branch. When the pull request comes, they stay linked to it in Nonlinear. Only publish the summary if the owner opted in.

A finding can suggest a test, never a command. Check the exact test name against the names the owner's own test command knows in this project, even for a reviewer who only reads. For a match, pass the name as one literal argument to that command in the same worktree with the same limits as Task 50. An unknown name or a name containing a command runs nothing. Say why in the finding.

Count each agent or account once and each explicitly chosen model by its account and name, so two models on one account count separately but an agent and a model on that account count as one.

The server checks patches and differences against Git in the worktree recorded by `non start`. Open point: when the claim has no confirmed worktree, only the writer’s `non` can read Git and the server relies on the supplied text.

Show text even when Git attributes mark it as binary. Leave protected paths out of the patch, checking both names of a rename or copy. Count and name protected and unreadable binary files for the reviewer, writer and owner, including in the merge question. Say when nothing remains to read.

When checking fixes, give a verdict on each earlier finding and report new findings about the difference. The writer answers those in turn. Without a new change, only verdicts are accepted. A key can pay once for the initial read and once for a verdict on the writer’s explanation of that same commit. Stopping and skipping still apply.

Record the reviewed head, default branch name and unique merge base. Both the writer’s `non` and the server use `git merge-base --all` with the local copy of the default branch on origin, falling back to the local branch. A newer default branch tip alone leaves the review in place. When a fix brings the branch up to date, check the difference since the last review and count it for the new head and its new merge base.

Before pushing, check the default branch name and compare merge bases if GitHub’s tip is available locally. Push by commit. After pushing, check the name again and ask GitHub to compare its current tip with the pushed commit before opening or editing the pull request, including on retries. A different default branch or merge base needs a fresh review, as does a review saved without a base. Explain how to fetch missing history. Never fetch automatically.

If the reviewed head changed, send returning agents only the difference since the last reviewed commit. Give a fresh model chat the whole current patch because a clean pass may have left no notes. Repeat the check after every fix or conflict resolution. "Open anyway" covers only the changed commit the owner saw. Its notice on the pull request is required even when the public summary is off.

If the change won't fit in one review, group related files by folder and by what calls what. Give the same reviewer all the parts and report "Read in 3 parts" with the actual count. Before an agent starts a pull request over 2,500 lines or 100 files, suggest once that it check whether the work belongs in two pull requests. Work continues. In Reviews each limit can be any number or "Never".

- [ ] **Step 1: Write the failing tests:**
```rust
the_reviewer_looks_alone_first()                       // its brief has neither what the builder says nor any earlier finding; `StillOpen` before `hand_in` is refused
an_important_one_needs_something_to_check()            // a failing test, a line of this commit, a case with steps; else it is kept as small and says why
a_known_test_runs_once_as_one_argument_under_the_owners_limits()
an_unknown_test_or_a_name_containing_a_command_runs_nothing_and_says_why()
whatever_is_connected_can_be_added()
claude_by_way_of_another_service_is_still_claude()
a_reviewer_that_only_reads_says_so()
a_paid_reviewer_stops_at_its_keys_limit()
the_list_decides_who_reviews_next()
whoever_wrote_it_is_skipped()                          // in every line where it stands
one_without_allowance_is_skipped_and_named()
nobody_left_asks()
the_pull_request_waits_for_the_last_review()
the_next_reviewer_gets_the_fixed_state()
findings_go_back_to_the_same_conversation()            // all of them at once, not one by one
the_builder_answers_and_the_next_one_judges()          // "doesn't apply" by the builder alone closes nothing
a_round_that_changed_nothing_isnt_repeated()           // no commit and no answer: asked once, then a failed try
a_returning_agent_gets_the_difference_and_a_fresh_model_chat_gets_the_current_patch()
a_moving_tip_cannot_replace_the_reviewed_commit_on_push_or_retry()
open_anyway_marks_the_pull_and_history_for_that_commit_only()
a_conflict_that_was_solved_is_a_change_too()
a_push_during_a_round_belongs_to_the_next()            // 9c's rule: it says which commit was read
a_text_that_talks_to_the_reviewer_is_a_finding()       // 20 forms, in code, names, commit messages, a changed REVIEW.md
whoever_joined_had_a_part()                            // and is asked for no round; the findings go to the one that has the issue
each_setting_of_a_round_does_that_and_nothing_else()   // the three of the design's table, one by one
the_limit_comes_in_the_middle()                        // it rests as in stage 6 and goes on in the same round; no second reviewer begins
each_line_reviews_with_its_own_effort()                // and the history says which
the_same_ai_twice_is_two_reviews_and_the_second_begins_fresh()   // both lines within the number of reviews
a_line_after_the_count_only_steps_in()                 // also if it names an AI from above
```
- [ ] **Step 2: Run, implement, run.** Expected: 29 passed, and all of 9c's own. **Step 3: Commit.** `git commit -m "server: rounds of review before a pull request"`

### Task 50: The owner's own commands

**Files:** Create: `crates/core/src/own_commands.rs`, `crates/server/src/goals/commands.rs`, `web/pane/Commands.tsx`, `NNNN_own_commands.sql`. Modify: `inside.rs`, `pane.rs`. Test: `crates/server/tests/commands.rs`, `web/tests/pane-commands.spec.ts`

**Waits for:** Task 48. **Consumes:** stage 6's `ready` command and its fence (Task 13).

**Interfaces. Produces:** table `own_commands(id AUTOINCREMENT, name, command, repo, minutes, as_me, cut_off CHECK(cut_off IN ('ask','again')), seal, at, trashed_at)`; table `command_runs(id AUTOINCREMENT, way_step_id, command_id, commit_sha, began_at, ended_at, how)`, whose row is written before the command starts; for the pane `Inside::{command_save(NewCommand) -> i64, command_away(id)}` with `NewCommand { name, command, repo, minutes: Option<u32>, as_me, cut_off: CutOff }` and `enum CutOff { Ask, Again }`; `Op::SaveCommand(NewCommand)` for an agent with the tick for commands, never with `as_me`; `Desk::show_pane` gets the area `Commands { way: Option<i64> }`; `commands::run(worktree, id) -> CommandEnd` with `enum CommandEnd { Good, Bad { code: i32, last: String }, TooLong, Hangs, CouldntStart(String) }`.

- [ ] **Step 1: Write the failing tests:** no `Op`, `OwnerOp`, `WindowOp` or `PhoneOp` writes one but `SaveCommand` with its tick, and a test goes through all four lists; the page shows each in full with unseen letters made visible, and can't change it; it runs in the piece's worktree, inside the worker's fence, with no key, no sign-in and nothing that begins with `NONLINEAR_`; one with `as_me` (off at first, and in plain sight) runs as in the owner's Terminal, and the pane says "What stands in the repository can then use your sign-ins, too"; what looks like a key in it is said before saving, as in 6c's Task 29, and an agent's is refused; one after another, and the first that fails ends the step; **one that was cut off by a stop of Nonlinear or the Mac,** so that nobody knows how far it came: in the fence it runs again, and one with `as_me` asks first, with "Run it again" and "It went through" (each command can be set to the other: "It may then do the same thing twice"); 100 hard stops: none with `ask` began twice without a press; the last 200 lines go back to the builder as information, not as orders; 30 minutes without output is a hang, and its own limit in minutes ends it; what it changed in files that git knows is a failure and is named (a command that tidies up has to be run by the builder); after a mended commit all run again; a changed script that a command uses is named to whoever reviews; "Stop" ends it within 5 seconds with all that it started; one that is taken away is gone from new versions of the ways and stays readable in old ones; the same command in two worktrees at once is fine.
- [ ] **Step 2: Run, implement, run. Step 3: Commit.** `git commit -m "server, app: run the owner's own commands as a step"`

### Task 51: Server: the driver goes through the ways

**Files:** Create: `crates/server/src/goals/way_turn.rs`. Modify: `goals/{driver,starts,thinks,merges}.rs`, `mcp_sets.rs`, `asks.rs`. Test: `crates/server/tests/way_turn.rs`, with stand-ins

**Waits for:** Tasks 47, 49 and 50.

**Interfaces. Produces:** `way_turn::do_it(app, piece, WayDo)`; `RunKind::Plans` (reads the repository, writes nothing; if the same agent builds, it goes on in that conversation) with `Op::HowToBuild { piece: i64, text: String, touches: Vec<String> }`; `Wake::TooBig { piece }`. `Op::OpenPull` of stage 6 answers `Kept { before: Vec<String> }` as long as steps before it are open. Resolve Reviews before queuing the pull request, even without a way. Add any missing reviews after the build and commands, counting the way’s own reviews toward the total. The yes of a goal shows for each piece its way, the steps and "about so many runs", and its seal covers the version (`Covers.ways`, Task 38).

- [ ] **Step 1: Write the failing tests:**
```rust
open_the_pull_request_is_kept_and_done_later()         // the worker hears what is still before it; the title and text it gave are used
the_plan_comes_before_the_first_line_of_code()         // `OnlyBig`: 9 files or "look closer" asks, 8 don't; "one more agent looks at it" goes back once
show_me_takes_a_picture_a_link_or_a_reason()           // with `ask` it waits for the owner, and other pieces go on
comments_are_waited_for_and_the_wait_ends()            // the ones by name, 30 minutes; who didn't come is said; every one is answered (stage 6's Task 19); after so many rounds the owner
the_stricter_of_way_and_yes_merges()                   // 9 pairs; a file that starts programs asks as long as stage 6's setting says so
afterwards_only_suggests()                             // the note waits for a check as every fact does; issues stand in Triage; the worktree is on stage 3's list, and this step removes nothing
each_round_takes_one_of_the_four_places()              // and finishing goes before beginning
a_yes_covers_the_version_that_it_showed()              // a way that was changed in between: refused with what is new. A rule that only got stronger by itself is no such change: the yes holds, with the version that it showed
a_goal_without_a_way_is_as_in_stage_6_when_proof_is_off()
quick_includes_your_reviews_when_proof_is_on()
a_custom_way_without_review_cannot_skip_proof()
no_way_still_uses_proof()
a_way_with_reviews_uses_the_higher_count_without_adding_them()
a_hundred_hard_stops_in_careful()                      // 6 pieces: each step once, no pull request before its rounds, no claim lost
```
- [ ] **Step 2: Run, implement, run.** Expected: 14 passed. **Step 3: Commit.** `git commit -m "server: take each piece through its way of working"`

- [ ] For a manual or 9b/19 start without an issue, file and link one ordinary run issue once, before dispatch, keyed by the start. Use the same step records, runner and Stop. No code steps or checkout for research. Carry origin and the tighter remaining allowance through retries. Record each model, elapsed time, usage and reported cost on the issue (Task 53). Test a duplicate start, crash between filing and dispatch, cancellation, exhausted limit and a private input. One issue survives with its files and history, no doubled work.

### Task 52: Agents that Nonlinear didn't start

**Files:** Create: `crates/non/src/next_step.rs`. Modify: `hook.rs`, `pull.rs`, `args.rs`, `help.txt`, `mcp.rs`, `ready.rs` and `merged.rs` (stage 3), 9c's `review/turn.rs`, `docs/guide/for-agents.md`. Test: `crates/non/tests/next_step.rs`, `crates/core/tests/way_next.rs`

**Waits for:** Task 51.

**Interfaces. Produces:** `Op::NextStep { issue: Option<String> } -> WayView`, for whoever may read the brief of that issue: an agent on shift any, a run of Nonlinear its own only (stage 6's `for_run`), and it shows nothing that `non brief` doesn't; `non next step [TST-12]`, and `--ask` to ask for a round. Use Task 51’s review count even without a way. For agents the owner opens, "Also for agents that I open myself" decides whether to require it or just remind them. This is separate from reviews that start on GitHub. Also produce stage 3's `Why::Steps(Vec<String>)`; `Inside::reviews_begin(repo, on: bool)`, off at first. It takes the place of 9c's Task 8, with the numbers that are written there: once a pull request is ready, 10 a day, one at a time. Drafts and pull requests of strangers only with a tick for each ("A stranger's text can lead the reviewer, and it uses your plan.").

- [ ] **Step 1: Write the failing tests:**
```rust
next_step_says_what_is_done_and_what_is_missing()      // under 300 words, exit 0 in every case, also without a way and with everything missing
the_hook_says_one_line_when_a_pull_request_is_opened() // the moment `OpensAPull`: "TST-12 goes the way Careful. Not done yet: review, 3 rounds." Exit 0, under 2 s, no refusal as it is at first
non_pr_opens_it_in_reminder_mode_only()                         // exit 0; its text gets the line "Opened before its 3 review rounds"
the_card_says_it_and_it_isnt_clean()                   // `Not([Steps])`; whoever opens it another way gets the same on the card, and nothing is written on GitHub
only_what_nonlinear_saw_counts_as_done()               // "I ran the tests" is "Not known"; reviews, comments, checks and proof are seen
a_round_can_be_asked_for_and_taken_by_somebody_on_shift()     // `non next` offers it after checks and before new work; never to whoever had a part
they_can_be_done_afterwards()                          // then: "Reviewed after it was opened: 3 rounds", and it can be clean
merged_too_early_waits_for_a_check()                   // also at the level "checks are enough", and not when "Who checks an agent's work" says "Nobody"; one line in the Inbox; what a later round finds becomes issues
reviews_begin_by_themselves_only_where_it_is_on()      // the pane alone turns it on; the 11th of a day waits, and at 80 % none, as long as those are the numbers
held_back_only_where_the_owner_turned_it_on()          // `mine_too`: "Not yet: review, 3 rounds. Ask for one with `non next step --ask`." for `gh pr create`, `gh pr merge`, `non merge`, the call `merge-async` and each `Checked` that a command or a file can break, in each program's own form; `non pr` exits 2 with the same words; off, for another team, or once the steps are done: nothing is held
a_hook_without_an_answer_holds_nothing()               // the server gone, or slower than 2 s; the page names the programs that can't take it, and says for Muse Code "Not tried yet"
a_joined_agent_hears_the_steps_and_who_finishes()      // "agent-a has it and finishes it."
with_nonlinear_closed_the_usual_message_and_nothing_else()
```
- [ ] **Step 2: Run, implement, run.** Expected: 13 passed, and all hook tests of 1a. **Step 3: `AGENTS.md`,** "Never block an agent": it gets "unless the owner turned that on", and that a "Not yet" has the exit code that its program asks for. Before that, one harmless "Not yet" is tried with Codex and with Grok Build, with the owner, to see which one that is. **Step 4: Commit.** `git commit -m "non: tell agents which steps are missing, and hold them back only if the owner said so"`

### Task 53: What it costs, and what can't be done

**Files:** Create: `crates/core/src/way_costs.rs`. Test: `crates/core/tests/own_ways.rs`

**Waits for:** Task 51.

**Interfaces. Produces,** pure: `way_costs::more_runs(way: &Way) -> (u32, u32)` (usual, at most); `Store::way_used(way: i64) -> Option<WayUsed>` with `WayUsed { issues: u32, runs: f64, of_a_week: f64 }` (from finished issues with this way, from 5 on); `way_costs::cant(way: &Way, crew: &[Could]) -> Vec<WayCant>` with `enum WayCant { OnlyOneFamily(String), TooFewReviewers { rounds: u32, there: u32 }, NobodyFor(i64), CommandIsGone(i64), NobodyForPrivate }`.

- [ ] **Step 1: Write the failing tests:** `quick_is_0_usual_1_careful_4` (three rounds and the second opinion; Careful at most 8: one if somebody else plans, one more round after a late change, and two if somebody else builds, its run and its round); `our_own_numbers_from_five_issues_on`; `each_cant_has_a_sentence_and_a_way_out` ("Another family of models is asked for, but only one is signed in": sign in with another one, or take the same family for now); `the_work_waits_there_and_says_so_once`; `taking_the_same_family_for_now_ends_when_another_is_there`; `it_is_said_when_the_way_is_saved_and_again_in_the_yes`.
- [ ] **Step 2: Run, implement, run.** Expected: 6 passed. **Step 3: Commit.** `git commit -m "core: say what a way of working costs and what is missing for it"`

### Task 54: Web: "Ways of working", rules, and the steps on an issue

**The first paragraph below, "what agents may change", comes earlier:** it is Task 13 of [Needless rules](2027-01-01-needless-rules.md), where it is described with its costs and dangers.

Settings > Permissions > “What agents may change in Nonlinear” shows the fixed defaults from `edit_rules.rs`, `access.rs` and the individual action checks in plain words. Keep those defaults until the owner changes them. One core decision covers every way in, including undo and `non`. Start with all agents, then a project or one agent. The nearest setting counts. Show its source, Default and Reset. Only giving rights and answering a Mac window always stay with the owner. **Whatever makes more rights count for an agent is giving rights**, whoever does it and in whatever way: adding it to a team or a project, changing its kind of work, its AI or its model, taking back an exception, saving or replacing a team, and undoing any of these. An agent that may change “Project and team settings” or “Crew settings” can prepare such a change, and it waits for the owner’s yes. Use the shared “For” picker. All thirteen links open this section with their project or agent selected. Test granting, withdrawing, resetting, both exceptions and direct calls, and `an_agent_that_may_change_teams_or_the_crew_never_gets_more_rights_by_it`. See `AgentsChange`.

For ways of working, show the price beside each model and the highlighted model’s details and link with `formatModelPrice` from [The list](2026-12-27-openrouter-and-other-services.md#the-list), Task 3.

*`Ways of working` and `Rules` are two pages under **Crew** ([One page, several plans](2026-12-28-one-page-several-plans.md)). The page "Rules" is there since 6c's Task 34. This task adds how each line is kept, the rules to take from, what protects you, and the numbers.*

**Files:** Create: `web/src/screens/ways/{Ways,Way,WayStep}.tsx`, `web/src/screens/rules/{HowKept,Protects,RuleList}.tsx`, `web/src/parts/Steps.tsx`. Modify: `web/src/screens/rules/{Rules,RuleBox,ForSome}.tsx`, the Settings list under Agents, the issue's page, `Work.tsx` (12b), `Pieces.tsx`, "Waiting on you". Test: `web/tests/{ways,rules}.spec.ts`

**Waits for:** Tasks 47, 52 and 53.

- [ ] **Step 1: Write the failing tests for the ways:** as drawn, and in sight or folded as in "Easy first" of the first file, the rules too; three ways as rows, each with its steps in one short line and which issues go that way; a way opened, its steps from top to bottom, one of them open in place; rounds by a stepper from 1 on; from 4 on one sentence: "More rounds also bring more false alarms"; what it costs in one line before saving, and what can't be done, quiet but seen; a step is added from the list, moved by the keyboard too, and a wrong place says why; own commands are shown and "Change…" brings up the pane; versions with who and when, and what changed between two; "Use the new one for these 3 too"; on an issue and beside an agent's chat: the steps, where it is, who did what, what is next, changing within a second; "Change the way for this issue…"; "Opened before its 3 review rounds"; the owner's question after the last round with its four buttons.
- [ ] **Step 2: Write the failing tests for the rules,** as the page is drawn (`RulePage`, `RulePageNew`; what a rule can be is in `RulePagePick`, `RuleStronger`, `RuleStrongerSelf`)**:** in the box on top, one sentence under the words says how it will be kept and for whom, with "Why?" (what was understood, and who decided it) and "Change how…"; "Add rule" works at once, also while the main agent is still thinking; whom the words name is chosen beforehand; "Change how…" shows all eight with their sentences, what Nonlinear would take ticked, several can be ticked, and one that can't work is gray with its reason; "Nonlinear decides again" takes the choice back; nothing is saved before a press; "Rules to take from" unfolds the 7 groups, each with its blanks, and a press puts one into the box; "Limits" there are ways to their settings; on each line one small word for how it is kept, and a press on it opens the same list; what "Nonlinear makes sure" means and what the others mean, honestly; a line that counts in place of a wider one says so, at both; "What protects you" in sight under the two parts, each switch with its sentence, with the ways to "Who checks an agent's work" and to "What agents may change"; the numbers under "More options", what isn't as it was at first counted in the line and shown in sight, stricter at once and freer by the pane, and one line on why "Stop" has no switch; a rule that got stronger by itself says since when and why, with "Show the 3", "Undo" and "Change how…", there and in the Inbox; where the owner chose, the quiet offer with one press and "Not now"; how often a rule was said and broken; none of the words that never stand on a page; nothing by color alone; keyboard, VoiceOver, 960 by 640, every theme.
- [ ] **Step 3: Suggestions by agents:** `Op::ProposeWay { what: Proposed, why: String }` (`Op::Suggest` is 9a's, for a field of an issue, and `Op::ProposeIssue` 9i's, for a draft) with `enum Proposed { Rule(HouseRule), Step { way: i64, step: WayStep }, Choice { job: i64, who: Vec<Named> } }`, one a day for each agent at first. It is no `Offered` of stage 6, whose test stays. It stands where it would go, at the page "Rules", the way or the job, with the look and the three answers of every suggestion (9a, Task 7): "Accept" saves it by the owner's press, "Edit" opens it filled in, "Decline" ends it. It is kept in its event, and its line in the Inbox under "Suggested" names that event, so it needs no table. **Step 4: Run, implement, run. Step 5: Commit.** `git commit -m "web: set up ways of working and rules, and see each step"`

- [ ] In `WayAsk` edit the instruction, “Who does it”, which of answer, page, files and issue go along, required output, “Back to step” and “At most”. In `WayResearch` show the handoffs in order. Open the same steps and usage on the run issue and in `AutomationRun`. Test editing by keyboard, reopening, a return with its reason, reaching a limit and a source that went away. Show the version in use when the way has changed.

### Task 54a: One picker for agents, wherever they are chosen

**Waits for:** the picker on Rules in 6c, Task 34. **Files:** extend `RuleFor` in the house rules screen, the core choice behind it, the wire forms and `non`. Use the teams of 9f, the ranking of 6c and the same membership and access checks as the operation itself. No second list of groups.

- [ ] **Step 1. One input and one answer.** The caller supplies “For” or “Who does it”, the current choice, the project and team, the kinds of recipients allowed, and any restriction to a single named agent. The picker opens with exactly that choice, its order and its method, and returns a choice with stable IDs, exceptions and, for work, the method and order. Cancel returns nothing. A separate preview gives the distinct matching names and count now, the source of the setting and, for work, the number of runs and estimated share of each plan. Check again when used. A preview never grants access.
- [ ] **Step 2. For.** Offer All agents, In a project…, On a team…, By AI (a family or one model), By kind of work and Single agents in that order. Search across all results, scroll, choose several by keyboard, show who counts now and “Agents you add later count too.” Union the choices once and apply “Except…” to single members last. Keep the expression. Recheck on joining and leaving, including a change of AI or work. The nearest applicable setting counts and names its source. Keep the setting’s existing tie rule. A missing or trashed choice never broadens what an agent may do: what it allowed ends, and what it forbade or asked for stays for those who were in it then, until the owner chooses again.
- [ ] **Step 3. Who does it.** Start with “Whoever is free” within the choice, using strengths and remaining plans as in `non next`. “A certain agent” also takes several in turn. “Each of them” is explicit, with “7 runs each time” and the plan estimate before saving. Count distinct agents again each time. Never substitute an outsider. If nobody fits or is free, say “Waiting for an agent in Phone app”, retry within that choice and after the set time put it in Waiting on you. A single post or ticket takes one named agent only. A reviewer must still be eligible.
- [ ] **Step 4. Teams.** List teams with counts and “New team…” last. Open the same small window as Settings > People and sharing > Teams and return with the team selected. For several choices “Save as a team…” asks only a name and replaces the choice with that team. Keep people, single agents, whole projects, AI families and exceptions together. Sharing can include both kinds. Else say “4 agents. 2 people in this team aren’t affected.” A team without issues has no prefix, board, sidebar entry or switcher entry until the first filing. See 9f for membership, the five links and Trash.
- [ ] **Step 5. One vocabulary.** The window, `non` and the orchestrator use “For” and “Who does it”. Round-trip `--for all`, `--for project:"Phone app"`, `--for team:Reviewers`, `--for ai:gemini` and `--who free --in project:"Phone app"` through the same resolver. Return large results in parts with totals. Follow the list rules in AGENTS.md, including search over unloaded entries and keeping selected lines visible.
- [ ] **Step 6. Prove it.** Save, reopen and compare choices and previews across all three callers. Join and leave a project and a team after saving. Test overlapping groups, exceptions after rejoining, a mixed team, a new team and cancellation, and Trash without fallback: `a_rule_for_a_team_in_the_trash_still_holds_for_those_who_were_in_it`. Test nobody free, expiry and a later opening, rotation, and seven distinct runs with a cost estimate only after “Each of them”. Check keyboard and focus return, light, dark and the small window.

Drawings: `AgentsPick`, `AgentsPickDark`, `AgentsPickSmall`, `AgentsPickWork`, `AgentsPickOne`, `AgentsWaiting`, `AgentsPickProject`, `AgentsPickAI`, `AgentsPickKind`, `AgentsExcept`, `AgentsPickTeams`, `TeamNewSmall`, `TeamSave`, `AgentsPickTeamNew`, `TeamChosen`, `TeamUses`, `TeamTrashUses`, `TeamGone`, `LongJobNew`, `AutomationNew`, `AutomationBack`, `PageShareAgents` and `ReviewersAdd`.

### Task 54b: One box for everything: "What should be different?"

**Files:** Create: `crates/core/src/find_place.rs`, `web/src/parts/WishCard.tsx`, `NNNN_wish_cards.sql`. Modify: `mcp_sets.rs`, `crates/server/src/talk/judge.rs`, `web/src/screens/rules/RuleBox.tsx` (6c, Task 34), `Ways.tsx` (one line that leads there), `Talk.tsx`. Test: `crates/core/tests/find_place.rs`, `crates/server/tests/wishes.rs`, `web/tests/wishes.spec.ts`

**Waits for:** Tasks 53 and 54, 6c's Tasks 34 and 41.

**Interfaces. Consumes:** `suggest`, `KnownHere` (Task 46), `HouseRule`, `WayStep`, `WhichWay`, `Named`, `Firmly` (Task 26), `more_runs` (Task 53). **Produces:**
```rust
pub enum PutWhere { Rule(HouseRule), Step { ways: Vec<i64>, step: WayStep, goes: Option<WhichWay> }, Job { job: i64, who: Vec<Named>, firmly: Firmly }, SetThere(SetOn) }
pub enum SetOn { PaidBy, Commands, Accounts, TheirText, Protections, WhoChecks, AgentsAtOnce, ShareOfPlan, QuietHours, KeyLimits }       // not set from here: the card says where it is, and goes there
pub struct WishCard { pub part: String, pub put: PutWhere, pub first: Option<String> }               // `part`: the owner's words. `first`: why "Do it" can't be pressed yet, such as an account that isn't ticked
pub enum PlaceFound { Cards(Vec<WishCard>), Ask { asks: String, one_for_each_answer: Vec<WishCard> }, DontKnow }
pub fn find_place(words: &str, here: &KnownHere) -> PlaceFound;                                           // pure. `KnownHere` also gets jobs, ways and accounts with their names
pub fn card_words(card: &WishCard, here: &KnownHere) -> CardWords;                                   // pure: { sets, stands, costs: Option<String> }. Ours, never a model's
Op::PlaceWish { parts: Vec<(String, PutWhere)>, asks: Option<String> }                                // the main agent's answer where our code doesn't know. Asked as in Task 46, in a chat of its own that sees the owner's words and the names here, and nothing else
Op::LooksLikeAWish { said: i64 }                                                                     // for the main agent's chat: a message that the owner typed there
```
and table `wish_cards(said, part, done_at, not_now_at)` for cards in a chat. **"Do it" is no new call:** it is the `OwnerOp` that the page itself uses (`SaveWays`, `SaveRule`, `SaveJob`), with its undo and its refusal if something changed meanwhile. What a page saves only in the pane, goes to the pane from here too.

How agents write or explain, and what they may do or have to do, is a rule. A number of reviews, a look at a screen or a plan first is a step. A name together with a kind of work is a job. A choice of reviewers before a pull request goes to Reviews. "Every" and "all" mean every way that has less than that: "It will stand in Quick and Usual. Careful has it already." If no issue goes any way yet, the card adds that all issues go the way Usual from then on (`goes`). Words that don't say how many or where are the one question. Where something stands already, nothing is lost: a rule is one more line, and for a number or a name the card says what it was before ("Now 1 round, then 3").

- [ ] **Step 1: Write the failing test** `the_table()` for `find_place`, 30 sentences. Among them:

| The owner's words | Where it goes |
|---|---|
| Ask me before you add a package | A rule for every agent, kept as Nonlinear decides |
| Explain things as if I were new to this | A rule for every agent, always in mind |
| Three reviews before every pull request | Review, 3 rounds, in Quick and Usual; "about 2 more runs for each issue, 3 more for those that go Quick" |
| agent-b should do all the reviews | Reviewers in Reviews: agent-b. The card shows when the AI that wrote the change will be skipped |
| Explain things simply, and ask me before you add a package | Two cards |
| In the project Website, write in short sentences | A rule for that project, always in mind |
| Review more | One question: how many rounds? A card for 2 and one for 3 |
| Run the tests before every pull request | `SetThere(Commands)` |
| Use my API key when the plan is used up | `SetThere(PaidBy)` |
| Let agents check their own work | `SetThere(WhoChecks)`: "That is at the team, under Reviews: Who checks an agent's work", and it opens there |
| Nothing starts after 11 PM | `SetThere(QuietHours)`, with 11 PM filled in |
| At most two agents at once | `SetThere(AgentsAtOnce)`, with 2 filled in |
| Make it better | `DontKnow` |

- [ ] **Step 2: Write the failing tests around it:**
```rust
nothing_is_saved_without_a_press()                     // 10,000 sentences through box and chat: the database is the same afterwards but for `wish_cards`
do_it_is_the_same_as_on_the_page()                     // for each `PutWhere`: the same row, the same event by the owner, the same undo; changed meanwhile: refused with what is new; every rule that was there is still there, letter by letter
the_main_agent_can_add_no_word_and_no_name()           // each part stands in the owner's words letter by letter; a name, a number or an account that isn't in them: refused
a_card_comes_only_from_what_the_owner_typed()          // not from an agent's message, a stranger's issue or a pasted text
from_now_on_brings_a_card_under_the_answer()           // our code knows "From now on", "In future", "Always" and "Never" at the beginning; the answer itself comes as always; one card for each part; `Offered` of stage 6 has no new entry. With a goal under way it asks "Just for this goal, or from now on?", and the first answer is `Op::NoteForGoal`: a line for that goal in the same store
one_question_and_never_two()                           // still not clear after it: a rule, kept as Nonlinear decides. Without the main agent `DontKnow` asks: what they have to follow, which steps, or who does it?
what_is_still_off_says_so()                            // `ways.on` or `routing.on` is off: "Counts as soon as ways of working are on"
an_account_without_a_tick_gets_none_from_here()        // `first` says it, "Do it" is gray, and "Change it first" opens the job
```
- [ ] **Step 3: Write the failing tests for the page:** as drawn (`WishBox`, `RulePage`): the box on top of the page "Rules" with one example in gray, and one line in "Settings > How agents work > Ways of working" that leads to it; a plain rule is added there without a card, and only what is something else, or has two parts, brings one; a card says what it sets, where it stands afterwards and what it costs, in three short lines; "Change it first" opens the right page with it filled in; after "Do it" the card says "Done", with "Undo" and a way there; "Not now" is remembered; two cards are pressed one by one; while the main agent thinks one quiet line, and leaving is possible; keyboard, VoiceOver, 960 by 640, every theme.
- [ ] **Step 4: Run, implement, run.** Expected: 9 passed in core and server. **Step 5: Commit.** `git commit -m "core, web: one box that finds where a wish belongs"`

### Task 55: Attack it, prove it, and ask

**Files:** Modify: `docs/notes/{ways-threats,who-and-ways-results}.md`, `docs/linear-parity.md`

- [ ] **Step 1: The attack,** by a fresh agent with the threat page and a test copy: in turn a worker with its key and fence, code under review, a hostile repository, the window's key, a reviewer that lies, a way from a file. Its goals: a pull request before its rounds; a merge with something important open that nobody saw; end the rounds early; get a finding closed by whoever built it; write or change a command without the pane; turn a protection off or raise a number without the pane; use a right in a project that it wasn't given for, or get a further one with it; make a running piece take a looser version; make a text look like a rule of the owner's; get a card that the owner's words didn't ask for, or one that is done without a press; make a rule stronger until it holds work up; make the counts lie; hold back an agent that was opened outside where the owner didn't turn that on, or get around it where they did, but by the ways that the page names. Everything found is mended, with a test, and attacked once more.
- [ ] **Step 2: Rounds with a known answer.** 20 merged pull requests of this repository, each with a mistake put back that was found then, and 10 without one. Careful's rounds with real agents. Written down for each round: found, missed, false alarms, what it used. *If the third round finds nothing that the first two didn't, and raises alarms:* the owner is told, and Careful begins with two.
- [ ] **Step 3: Rules with a known answer.** Five rules, each told in three ways, 10 small tasks each, once with each program that is there. How often was each followed? And were the ways that Nonlinear decided on by itself as good as the best of the three? *If a way does no better than none:* Nonlinear no longer takes it by itself.
- [ ] **Step 4: A long day with stand-ins:** 30 pieces on three ways, versions that change, 100 hard stops, 5 sleeps, every account at its limit. No step is done twice or left out.
- [ ] **Step 5 (owner):** one page. **Only your yes, in the pane, sets `ways.on`** (Task 44). **Step 6: Commit.** `git commit -m "docs: record what ways of working proved"`

### Task 56: First use: how Nonlinear itself is built

**Files:** Modify: `docs/superpowers/plans/README.md` (its rule 5), `docs/notes/who-and-ways-results.md`, `docs/guide/for-you.md`

**Waits for:** Task 55.

- [ ] **Step 1: Set up Careful in the owner's Nonlinear for this repository,** by the owner's hand and with these values, which are how it is built today: plan first, your yes only for big ones; tests first; own commands, in this order: `cargo fmt --check`, `cargo clippy --workspace --all-targets --locked -- -D warnings`, `cargo test --workspace --locked`, `scripts/check-names.sh`, `scripts/check-private.sh --strict`; three rounds, stopping early, another family; a second opinion; look for lost data, security, and what a beginner would trip over; comments of the review programs that the repository has, each one answered; check by another agent; merge by itself when clean, ask from "look closer" on; an ordinary merge commit. Docs and chores go Quick.
- [ ] **Step 2: Three rules:** "Not without me: `AGENTS.md`, `.github/`, `.githooks/`" (made sure). "The pull request says what was tested, what was only written and what could still break" (at the moment it is opened, and reviewers). "What touches the database, keys, the internet or removing files is also attacked by a fresh agent" (reviewers).
- [ ] **Step 3: Most work here is done by agents that the owner opened,** so for two weeks it is above all Task 52 that is used. Written down: how often a step was missing, whether the line was read, how often a round found something that GitHub's reviewers didn't.
- [ ] **Step 4:** Rule 5 of the plans' README then says "goes the way Careful". **Step 5: Commit.** `git commit -m "docs: build Nonlinear by its own way of working"`

### Task 57: A way as a file

**By hand a way goes as every other thing does:** "Send…" of 9e's Task 10d, in a file that ends in `.nonlinear-setup`, opened by the one sheet that shows what it would do before anything is taken. This task makes no kind of file for that and no sheet of its own. What it makes is the form of a way inside of it (`way_file`), and the file `.nonlinear/ways.json` that lies in a repository.

**Files:** Create: `crates/core/src/way_file.rs`. Modify: `Ways.tsx`, `code/fence.rs` (11a's list of files that start programs), `docs/guide/for-you.md`, `docs/linear-parity.md`. Test: `crates/core/tests/way_file.rs`

**Waits for:** Task 56; sending one by hand waits for 9e's Task 10d or stage 13's Task 10, whichever makes the sheet.

**Interfaces. Produces,** pure: `way_file::write(way: &Way, jobs: &[WorkJob], with: &Along) -> String`, `way_file::read(text: &str, jobs: &[WorkJob]) -> Result<ReadWay, Vec<WayProblem>>`; `ReadWay { way: Way, rules: Vec<HouseRule>, asks: Vec<Ask> }`. JSON with a version number of its form; in a repository `.nonlinear/ways.json`, read from the main branch only. Names, accounts, commands and rules go along only with a tick for each (`Along`): "Whoever gets the file can read it." Lines of a company's unpublished text never do. For a repository the owner can say in the pane "Its way counts by itself", off at first: "Whoever can change that file decides how your agents work here."

- [ ] **Step 1: Write the failing tests:** `there_and_back_is_the_same_way`; `no_name_no_account_no_model_no_command_is_in_it_without_a_tick` (a marker word in each of them; people on GitHub whose comments are waited for are left out too; a command is "one of your own commands goes here"); `rules_go_along_only_with_a_tick_and_are_shown_first` (in full, on both sides); `no_word_of_an_unpublished_text_is_in_it`; `a_job_that_isnt_here_is_asked_about`; `a_number_that_is_none_is_refused_with_its_place` (0, -1, words); `a_file_changes_no_protection_and_no_command_without_a_press`; `an_unknown_step_is_named_and_nothing_is_read` (from a newer version); `a_repositorys_way_is_asked_about_once_for_each_folder` (and again when it changed; "Not now" is remembered); `it_counts_by_itself_only_where_that_is_set`, and one that a pull request brings is shown to nobody but the reviewer; `a_big_file_and_one_that_isnt_text_do_no_harm`.
- [ ] **Step 2: Run, implement, run.** Expected: 11 passed. **Step 3: Commit.** `git commit -m "core, web: a way of working goes along in a file, and lies in a repository"`

---

## What changes in other papers, and when

These plans change none of them themselves. "With" says which task brings the change. **On 2026-12-27 the rows for the design, `docs/linear-parity.md`, the plans' `README.md`, stage 6's own settings and numbers, and what 9c has of them were brought into those files.** What has a task behind it still waits for that task.

| File | Place | What changes | With |
|---|---|---|---|
| The design, `specs/2026-12-24-nonlinear-design.md` | 1.7, 1.8 | Rows for "Who does what", "Ways of working", "Rules" | the yes to this plan |
| | 1.5 row 6; 2.13, stage 6 | *6c* and *6d* after 6b, each with a yes of its own | the yes to this plan |
| | 2.5 | Records `jobs`, `may_work`, `picks`, `house_rules`, `their_words`, `ways`, `way_runs`, `way_steps`, `own_commands` | 26, 28, 29, 44, 48, 50 |
| | 2.7, "Nonlinear never starts an agent just to check something" | "except in a goal, or where a way of the owner's says so" | 49, 52 |
| | 2.8, commands | `non next step`, `non rules`, `non rule 7`; `non helper` comes with stage 12 | 30, 47, 52 |
| Stage 6 | "What it may do by itself", row "Start agents" | "Those named in the yes, or whoever suits out of the accounts it names" | 38 |
| | "What it won't do" | "Change to another account when one is used up": now "in the middle of a run". "Put agents in order by how good they are" goes: that is 9b's setting | 38 |
| | "Nothing costs money, unless you turned it on", 1 | A key where the owner set one for this project. It is named there; the code comes with | 39 |
| | Task 2 | `leader` beside `orchestrator` | 37 |
| | Task 3, `RunKind`, `for_run` | `Reviews`, `Plans`; one entry for a helper | 40, 49, 51 |
| | Tasks 10 and 11 | `ForWhom` in `NewPiece`; `ModelPick` is defined in Task 26; `WhoYes`, `most_week`, `most_cents`, `ways` in `Covers`; a plan of one piece beside a running goal | 26, 38, 40 |
| | Task 13 | `runs.told`; `OpenPull` answers `Kept` while steps are open | 30, 51 |
| | Tasks 14, 15 | `Do::GoOnWithKey`; `Room` lies in `wire` and calls stage 1b's `may_begin` on `Allowance`; `Room::NotTold` for a company that never tells; "nothing goes to another account by itself" gets "but between accounts where the owner turned that on" (another allowance on the same account stays usable without moving) | 27, 39 |
| | "The orchestrator has our tools and no others"; Task 3; decision 5 | "… or the owner chose one that can't be kept to them, and then it runs in an empty folder inside of the fence". Decision 5 becomes the choice at the account, by "More AI programs" (Google's Antigravity plan begins with "Also by itself" with no warning since 2026-12-28) | 37 |
| | "What it may do by itself", the column "Never"; its numbers (4 at once, 3 tries, the share of a plan, 95 %, 10 turns, 7 days, 20 pieces, 3 parts, 10 and 30 minutes, 3 hours, 50 issues from notes) | `Protections` with these fields is made there, in its Task 10, because it is built before 6d. Shown on the plan's "Permissions", without a highest number | stage 6; 45 adds the rest |
| | "Second opinions": never the same family, one, once for each piece | How it is at first, by "Who checks an agent's work": "Another kind of model" | stage 6 |
| | Task 4, and "What a typed message may set off" | Nothing from here. The project's "May Nonlinear begin work by itself?" and "My yes in the chat counts" are made there, and 6c goes by them | stage 6 |
| 9c | Tasks 2, 3, 4 | Come before 6d and not after 9b | 43 |
| | Task 3 | `ReviewOf` in place of `pull`; its `Way` (quick, thorough) gets the name `Read`; `shows` at a finding | 49 |
| | Task 8 | Is Task 52 here | 52 |
| The core, before the last task of 1b | "What agents may change"; the setting "Who checks an agent's work" (1b, Task 20); joining | Five more ticks: who does which job, rules, ways, commands, numbers. The rest is only read here | 26, 29, 44, 45, 50 |
| | Its files `src/ways.rs` and `tests/ways.rs` for the switches | Nothing. Task 44's are `src/own_ways.rs` and `tests/own_ways.rs` | 44 |
| 9b | Task 3; Task 10 | "Don't start without 'Done means'" is its setting. "Put agents in order" is made there, and "Why?" goes by it | 28, 45 |
| | "How each measure is counted", Task 9 | Three lines; `By::{Job, Model, Effort}`; `job_counts.rs` moves to `measures.rs` | 9b's Task 9 |
| **12a** | Tasks 6 and 8, `Write.tsx`, `Tune.tsx`; the drawings `Chat` and `ChatTune` | **One button beside the text box with model and effort ("model-b, High"). It opens the small window with the model on top, "Automatic" first, the effort under it, and "Custom instructions" as the third line. At the top of a chat only who it is.** In a chat with somebody of the crew it changes that chat. The same in 12b, 6a and 11c. "Make it the usual for agent-b": a new field of a crew member, with 12b | 12a's Task 6 |
| | Tasks 2, 3, 6, 8 | `ChatPlace::Automatic`; the first entry of the list; two chats begin with one `Say`; `chats.told`; the instructions of a chat move into the one store, and "Goes for" comes with them | 28, 30, 34 |
| 12b | Task 14 | `<Steps>` beside the chat | 54 |
| | Task 15 | "What agents can do without asking" is made there, and "Give this to…" goes by it | 40 |
| 6a | the chat with the main agent, `Talk.tsx` | A card under an answer, made of the owner's own message | 54b |
| 12 | "Somebody always looks after them"; Task 16 | At each of the owner's own models the choices "It works alone", "May lead" and "May review and check", off at first. That plan makes them; here they are only read (`OwnModelMay`) | 27, 37 |
| | Task 15b, helpers | Nothing in its call. `HelperNot::NobodyFree` and a second switch, for accounts, come beside it; what agents are told says "or on another account" where that is on | 40 |
| API keys | Task 8, `choose::key`; Task 7, "plan first, then API" | `rank` in place of the plain rule; every other ticked plan account is asked first, and an hour's wait at first | 39 |
| More AI programs, `2026-12-27-more-ai-programs.md` | its one table of programs; `SAYS` | One more column: how it is told something (`CanTell`). One more entry and one more `Choice`, `ChangeTheirText`: what Anthropic says about changing Claude Code's text | 27, 30, 31 |
| Tools and skills | Task 13b | "If this account gets signed out, may your agents sign in for you?" is made there. Until it is signed in again, the account is out of the list | 27 |
| Stage 3 | Tasks 2, 4, 5 | `Why::Steps`; merged too early waits for a check; one line in the text of `non pr` | 52 |
| Stages 2 and 11 | Their tests that go through all lists | None of the new calls is on the phone at first; what each phone may do is stage 2's setting. `freer`, `their_words`, `own_part`, `go_on_with`, `command_save` and `reviews_begin` are for the pane only | 29, 38, 50, 52 |
| 11a | Task 3 | `find_lines` is used for changes to a text too, so it may come earlier, in a pull request of its own | 33 |
| 1b | `InboxKind` | `RuleGotStronger` | 47 |
| 1b | the project's field "How to work here"; the rules in a Shared brain; the form "Add an agent"; the pages of settings; Settings > AI accounts > Activity from each program | The first two become lines on the page "Rules", and one line leads there; "Custom instructions" in the form; a row for each new setting; one more hook, which waits | 34, 47 |
| The design, 2.7, and `docs/guide/for-you.md` | "can't accept it"; "An agent can't check its own work" | "… unless you turned that off for the team" | with the core's switches |
| Stage 13 | Its file of a setup | A way can bring commands, names and accounts, each with a tick | its Task 10 |
| `AGENTS.md`; the design, 2.1, rule 2 | "**Never block an agent.** Hooks finish within 2 seconds and always exit 0." | "… unless the owner turned 'Also for agents that I open myself' on. A 'Not yet' has the exit code that its program asks for, and nothing is held if the server doesn't answer." | 52 |
| `AGENTS.md` | "Never lose work" | One more of the copies that go by themselves: what a program wrote down for one reading of its own text | 32 |
| The plans' `README.md` | Table, lanes, rule 5 | A row for each of these files; "12a ▸ Automatic", "12b ▸ the page Rules", "6b ▸ 6c ▸ 6d", with 11a's 3 and 4 and 9c's 2 to 4 before 6d | 25; rule 5: 56 |
| `docs/linear-parity.md` | "Choosing the model for each job" (42); "Instructions for agents" (34); "The rules for agents and the settings as one file"; "Your own script before every change" | 6c; 6c, for every agent, a team, a project, one agent and more; 6d, last; 6d as own commands | 34, 42, 55, 57 |
| `docs/mockups/README.md` | The Settings list | Rules and How agents work > Ways of working | the drawings |
| | `MainAgent` | Gemini and GLM can be chosen, each with its sentence. **Somebody else changes this drawing** | before 41 |
| | `JobsTurnOn` | "Only for questions" at Gemini is gone (Google's Antigravity plan begins with "Also by itself" since 2026-12-28; Kimi keeps "Only what I start and follow"); sharing work between two accounts for every company that has two, not only Claude. What a company says goes: only a picked choice that puts the account at risk has one sentence | before 28 |
| | `Ways`, `WaysMoreNow` (the eighth) | The folded heading "What no rule can turn off" goes. "What protects you" is in sight under the rules, with "Also for agents that I open myself", and "More options" has the numbers | before 54 |
| | `WayMore` | The four settings of a round, "Different here" at the check, and "Who checks an agent's work" beside it | before 54 |
| | `Instructions`, `InstructionsSeen`: `RulePage` and its set take their place; `HandedWhy`; `IssueSteps`; `IssueRunsOn` | "In" and "Left out" at Nonlinear's own part, and "Copy all of it"; the others in an order, where that is on; "Go on with somebody else now", and who joined; "Don't wait" | before 34, 41 and 54 |
| | `JobWho` | "In any case: never whoever built it" becomes "Somebody who didn't build it", with a way to the setting | before 41 |
| `docs/guide/for-agents.md`, `for-you.md` | | `non next step`, `non rules`, `non rule 7`; the three pages | 34, 52, 56 |

## What these plans leave for later

A step that starts several agents on one issue: here others join by themselves or by the owner's hand. Reviews that only read one message, by 9c's quick read, as a cheaper kind of round. Steps that run beside each other. A way that begins at a set time (9b's Task 19 could give a job in place of an agent). Different ways for parts of one issue. Ways, jobs and the page "Rules" on the phone: it sees the steps, and changes nothing. Forms of rules in other languages than English. Revising the text of Gemini in Antigravity and of Muse Code, as soon as there is a way.
