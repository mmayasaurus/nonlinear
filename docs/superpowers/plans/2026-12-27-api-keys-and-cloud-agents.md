# API keys, and agents in the cloud. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner can put in API keys for Anthropic, OpenAI and Google, as many as they like, and choose which work runs on them, on this Mac or in the company's cloud, never beyond a number of dollars that they set.

**Architecture:** A key lives in the Mac's Keychain. A program that works on a key never gets it. It gets a pass that is good for one run, and sends its requests to a small part of Nonlinear's own server on 127.0.0.1, the **meter**. The meter puts the real key on, sends the request to that one company, counts what it cost, and stops before a limit is passed. In the cloud there is no meter between the agent and its company, so there the company's own budget for one session does the stopping.

**Tech Stack:** That of 1b and 12b. The Keychain through the `Safe` of stage 2, `ureq` with the Mac's own TLS as in 1c, axum. One new package: `zeroize` (Apache-2.0 or MIT), which overwrites a key in memory once it isn't needed any more.

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, sections 1.3, 1.4, 1.7 and 2.1, and stage 10 in 2.13. The runner is that of [stage 12](2026-12-26-stage-12-chats.md), part 12b.

**In plain words, for the owner:** some AI plans come with dollars for the API each month. Today they lie there unused, because Nonlinear takes every key away from its agents. After part A you can put such a key in, say "at most $200 a month", and mark an issue "only on API". An agent then does that issue on the key, on your Mac, and your plan isn't touched. After part B the same issue can be done in the company's cloud while your Mac sleeps. Whoever puts no key in sees no difference.

## What you get

| | On this Mac with a key (part A) | In the company's cloud (part B) |
|---|---|---|
| Where the agent works | In the issue's worktree, like every agent of 12b | In a computer of the company, with a copy of the repository from GitHub |
| While the Mac sleeps | It stops, and goes on afterwards | It goes on |
| What leaves the Mac | What any agent sends to its company | All the code of that repository, and the issue's brief |
| Who stops it at the limit | Nonlinear, before each request | The company's own budget for that session, which Nonlinear sets a little below the limit |
| What it can do in Nonlinear | All that an agent can | Nothing. It has no way in. Its result is a branch on GitHub and its last words |
| Which stage | After 12b. 6b uses it | The second half of stage 10. It doesn't wait for the first half |

**It works when:**

1. You put a key in, close the window, and nobody can get it back out of Nonlinear: not from a page, a log, a backup, an export or an agent.
2. An issue marked "only on API" is done on that key, and the plan's numbers don't move.
3. An agent whose plan is used up rests, as before. It never goes on with a key.
4. A key with $5 left stops before $5.01 by Nonlinear's own count, with three agents working on it at once, also after a crash in the middle.
5. The page says how many dollars went to which key, issue and agent, and which of these numbers are estimates.
6. In the cloud: you start a run, close the lid for two hours, and find a branch, a pull request and what it cost.

## The attacks first

| Who | What they want | What stops them | What stays possible |
|---|---|---|---|
| An agent on this Mac, misled by something that it read | The key | It is in no file, environment, argument or answer. The Keychain item belongs to Nonlinear. No call gives it out, not even to the owner's page | A program that takes over Nonlinear itself, as the same user, can read what Nonlinear holds in its memory |
| The same | To spend the owner's money | The pass is good for one run, one company, the few addresses there that an agent needs, and the dollars left for that issue | Whoever reads the pass can spend up to that issue's limit, while that run lives. It was tried on this Mac on 2026-12-27: a program can read the environment of another one of the same user |
| The same | To mark its own issue "only on API" | Only the owner's own click does that. From a template it counts only if the owner or the clock made the issue | Nothing known |
| A page that was tampered with, or a stolen window key | To read a key, or start something costly | No answer has more than four characters of a key. Runs start in the pane of 12b only | It could put another key in place of the owner's. The page shows the last four and the day it was changed |
| A repository that sends requests elsewhere | To get the pass or the key to another address | The meter knows three addresses, built in. It follows no redirect and uses no proxy | The program's own words can hold anything it has read, as in 12b |
| An agent in the cloud, misled | To change the main branch, or reach the Mac | It runs only where GitHub refuses direct changes to the main branch, also from the owner. Nothing in the cloud knows a way to the Mac | It can change every other branch of that one repository. The company holds the token while the session is there |
| The same | To mislead an agent on the Mac | All its words are outside text, marked "from the cloud", as stage 10 says | A person who believes them |
| A crash, a sleep, an old backup | To make spent dollars look unspent | A request is written down before it is sent. What has no answer counts in full. After a backup was put back, every key is paused until you press "Use again" | What was spent after that backup isn't known. The page says so, with the company's own page beside it |

## How it works

### A key goes in

The page has one field. It sends what is in it once, to an address of its own (`PUT /v1/keys/<number>/secret`), and empties itself. It is **not** a `WindowOp`: those can be printed, and calls that are written down keep a hash of what was asked. This one is in no log, no table and no history.

Then two steps, in this order. First the server writes the row without a key: name, company, limits, "waiting for its key". Then the key goes into the Keychain, and only then is the row good. If something breaks between them, the page shows "The key wasn't kept. Put it in again." Taking a key away goes the other way round: first the row says "taken away" and its runs end, then the item leaves the Keychain. If that fails, the page says so and tries again at the next start. The row stays, because the numbers need it.

**The last four characters** aren't in the database either. The server reads them from the Keychain once, when somebody looks at the page, and keeps those four in memory. So a backup or an export has a key's name and its dollars, and nothing of the key.

### The meter

The companies offer three ways to hand a key to their programs: in the environment, by a command that prints it, or through a gateway. With the first two an agent can read it. The third is made for this, and Anthropic describes what a gateway has to pass on. OpenAI's own GitHub Action does the same with a small program that keeps the key to itself.

For a run on a key:

1. The server listens on a port of its own on 127.0.0.1, apart from the port that the window and `non` use. It does so only while such a run lives.
2. It makes a pass: 32 random bytes, kept in memory only, tied to this run, this key and this issue.
3. The program gets the meter's address and the pass, a settings folder of its own, and an environment made from a short list. No plan's sign-in is in that folder, so it can't use the plan by mistake either.
4. For each request the meter works out the most that it can cost, and holds that amount against the key and the issue, in one transaction. If there is no room, the request isn't sent.
5. It sends the request on, unchanged but for the key, and passes the answer back as it comes. The company's own count at the end of the answer replaces what was held.

**The most a request can cost.** Its answer: the request says how long that may be at most, times the dearest price for that model. For a run on a key that length is set to 16,000 tokens, so that small limits work. What is sent: never more tokens than bytes, and 10,000 on top for what the company adds itself, at the dearest price that the list has for what is sent. That is mostly the one for keeping it in the company's cache for an hour, and for some models the one for long requests. That is far too much, but it costs nothing to work out and is only a question of room. When it doesn't fit, the meter asks the company to count (`/v1/messages/count_tokens`, free at Anthropic, and an estimate by its page, so 5 percent are added) and tries once more with that number. A company without such a count keeps the first number. So near the limit an agent may stop with a dollar or two left. By our count it never stops too late. Should an answer ever cost more than was held for it, our sum was wrong: then the key is paused, and you are told.

**What can't be known before isn't allowed:** tools that run at the company, such as searching the web or running code there, which it bills by themselves; a picture or file that is only named by its address; a request that names another model to fall back to; and every field of a request that changes the price (faster, or in one country only). The meter refuses these with a sentence. Reading a web page with the program's own tool still works.

**Dollars are tokens times a price list.** It is the list of 1b's "Usage and stats", with its day. A model that isn't on it isn't started on a key. So every number of Nonlinear is a careful count, and not the bill. The page says that once, with a link to the company's own page.

### Limits

- **Each key has a limit for a month,** asked for when it is put in. No key without one. For Anthropic the page names the credit, with its help page beside it: $100 a month with Max, $200 with Ultra.
- **The month begins on a day that you say.** The credit of a plan comes back when the plan renews, and not on the first. Nonlinear's month begins at the end of that day, so that it never counts on credit that isn't there yet. If a month is too short for the day, its last day counts.
- **Each issue on a key has a limit,** $5 at first. You change that for the key or for one issue.
- **At 80 percent** of either, the agent is told once to commit and to leave a note.
- **At the limit** the next request is refused with a sentence. The program ends its turn. Nonlinear writes the handoff itself, because the agent can't think any more, keeps the worktree, and tells you with two buttons: "Allow more…" and "Leave it". Nothing new starts on that key until its next month, or until you raise the limit.
- **It counts only what goes through Nonlinear.** If you use the same key or the same credit elsewhere, it can't see that. No company lets a program ask how much credit is left.

The company's own limit is the second wall. The page tells you where to set it: at Anthropic a workspace of its own with a monthly limit, and a key that only opens that workspace; at OpenAI a limit on the key itself; at Google a cap on the project.

### What makes it cost real money

One sentence for each company, always on the key's page, because Nonlinear can't see it:

- **Anthropic:** "If this key belongs to the organization that your plan is linked to, the plan's credit is used first. Real money is taken if you bought credit there or turned on auto-reload. Auto-reload can charge your card even while the plan's credit isn't used up. Nonlinear can't see which of them paid. After the first run, look at your billing page there."
- **OpenAI, on this Mac:** "This is always money that you paid in. The API credit of a ChatGPT plan doesn't count for Codex with a key. When you pay in, auto-reload is on unless you turn it off."
- **OpenAI, in the cloud:** "If this key belongs to the organization that your ChatGPT Pro plan is linked to, OpenAI says that the plan's API credit counts here. After it, you pay."
- **Google:** "With billing turned on, this costs money. Without it, it is free, but Google uses what is sent to improve its products, and people may read it."

### Who works on a key

- **The owner chooses, always beforehand.** Two ways: an agent has a key as its account, or an issue is "only on API". Work that comes back can have the second one too, and gives it to each issue it makes.
- **An issue "only on API"** is offered by `non next` only to a run on that key, and a claim from anybody else is refused with a sentence. Agents that you open in the Claude app run on your plan, so they can't take it.
- **An agent with a plan can do such an issue** if its program fits the key's company. For that one run it works on the key and in the key's settings folder. Its own account stays as it was.
- **Nothing ever changes from a plan to a key by itself,** and nothing from one key to another.

### In the cloud

Nonlinear starts a session with the company, gives it the repository, the brief and a budget, and follows it over a line that the Mac opens. What is left for the issue or for the key, whichever is less, is held from the first moment. The company gets a budget a little below that: 10 percent less, and at least 50 cents. By its page it lets a request finish that crosses the line, so without this it could pass the limit. When the Mac wakes, Nonlinear asks for everything since the last event it saw. When the branch is there, Nonlinear opens the pull request from the Mac, with `gh`, as it does for every agent.

**It needs a second secret:** a token of GitHub for this one repository, which may read and write its contents and nothing else, with an end date. You make it on GitHub's page, and it is kept like a key. Each session gets it from Nonlinear, so **the company has it too** for as long as the session is there. It puts the token on when the agent pushes, outside of the agent's computer. You can end the token on GitHub's page at any time.

**Before the first time in each repository** the pane says what leaves the Mac: "All code of <repository>, with its history, goes to <company>, and stays there until it is removed. So do the text of the issue and the GitHub token for this one repository." Then it asks.

## Choices made in this plan

- **After a backup was put back, keys are paused.** The other way was to keep the sum in the Keychain too. That is a second truth about the same dollars, and one press does the same.
- **No key that sees the whole organization.** With an "Admin key" of Anthropic one could ask for the real costs. Such a key can also make keys and change people. Too much for a nicer number.
- **No "linked billing".** Anthropic offers it to apps that have a server and an organization of their own. By its help page the plan's credit doesn't count there either.
- **A run is never made to look like something else.** The credit counts for runs "when you run them yourself with an API key", and not for those that an editor or the Claude app starts. If Nonlinear itself was started from such a place, what it starts could be taken for those. Whether the credit was used shows on Anthropic's page, and Task 10 looks there once.
- **One organization for each plan.** Anthropic links each plan to one organization, and an organization gets credit from one plan only. So two plans are two keys, each with its own limit and its own day. Whether one person may claim for several plans isn't said on any page.
- **Codex and Antigravity come after their trial.** If a program can't work with the meter, it isn't offered with a key. It never gets the key in its environment instead.

## For the owner to decide

| | My pick | If you say nothing |
|---|---|---|
| 1. **The meter is our own code.** Your rule is to use what exists. Anthropic's own gateway needs a company sign-in, a Postgres database and, but for trying it out, Linux. OpenAI's small one passes requests on and has no limit in dollars. LiteLLM has keys with limits, but needs a Postgres database for them and would have to run beside Nonlinear | Our own: a few hundred lines in the server that is there anyway, and attacked before it is used | It isn't built, and keys aren't either |
| 2. **Codex on this Mac with an OpenAI key.** It costs real money, also with a Pro plan that has API credit | Offer it, with that sentence above the field | As I recommend |
| 3. **Free Gemini keys,** where Google may read what is sent | Only for repositories that are public on GitHub. A key can't tell us whether it is a free one, so the page asks | As I recommend |
| 4. **Cloud runs where GitHub can't protect the main branch.** GitHub's page on its plans lists protected branches for private repositories only from the first paid plan on. Without them the token could change the main branch directly | Not there. The pane says why, and what would change it | As I recommend |
| 5. **Which cloud first?** | Anthropic's: it takes a repository from GitHub and pushes back by a documented way, and it has a budget in dollars. OpenAI has the budget, but no page on pushing. Google has the repository, but its budget is in tokens. Both come after a try | As I recommend |

**Two separate yeses** at the end, each after an attack: one before the first real key (Task 10), one before the first cloud run (Task 17).

# The build plan

## Global Constraints

Those of 1b and 12b hold, with these additions:

- **Everything about keys is off until the first key is in.** No page asks for one, and nothing looks different.
- **A key is only ever a `Secret`.** That type can't be printed, compared, copied or turned into JSON, and is overwritten when it is dropped. It exists in three places: the request that brings it, the call to `Safe`, and the request to its company.
- **Never in:** the database, a backup, an export, a log, an error, an event, an answer, an argument, a file, an environment variable. The same goes for the token of GitHub, which leaves the Mac only in the request that starts a cloud session.
- **Agents and `non` have no call that reads, adds, changes or chooses a key.** `non run` keeps taking keys out of the environment of everybody on a plan. Its list (`TAKEN`) doesn't get shorter.
- **The addresses of the three companies are built in.** Only a test build can be told another one, and only on 127.0.0.1.
- **No test uses a real key or the internet.** The companies are stand-ins in the test bench. Made-up keys in tests don't look like real ones: `made-up-key-0001`.
- **The meter changes nothing** in a request but the key and `accept-encoding`, and nothing in an answer.
- **No name of a model in the code.** They come from the program or from the company's list.
- **Money is counted in whole millionths of a dollar,** rounded up. Never in a number with a point.
- **What a program does while it works on a key** follows 12b in all else: the pane, "May I?", the worktree, one runner.
- Words on the pages: "key", "limit", "dollars", "only on API", "in the cloud". Not "token", "gateway" or "budget".

## Review Focus

1. **Several agents and helpers on one key ask at the same moment, close to the limit.** Together they stay under it. Pinned in Tasks 4 and 6.
2. **The answer breaks off, the app crashes or the Mac sleeps in the middle of a request.** The company bills it, so it counts in full. Pinned in Tasks 4 and 6.
3. **A new model comes out, or a price changes.** An unknown model says "no price is known yet" and doesn't start. The page shows the day of the list. Pinned in Task 6.
4. **The owner pastes the wrong thing:** a key with a line break, one of another company, one that was cancelled, a plan's sign-in token. The page says which it is, without showing it. Pinned in Task 5.
5. **The month begins on the 31st, the clock changes, or the Mac was off for six weeks.** No month is skipped, and none is counted twice. Pinned in Task 4.

## File Structure

```
docs/security/api-keys.md           the threat model (Task 3), what the attacks found (Tasks 10 and 17)
docs/notes/                         keys-trial.md, cloud-keys-trial.md, keys-results.md
crates/wire/src/keys.rs             Company, KeyRow, KeyChoice, KeyStats, CloudRun
crates/core/src/keys/               rows.rs month.rs holds.rs only.rs stats.rs cloud.rs
crates/core/src/migrations/         the next free numbers: api_keys.sql, cloud_runs.sql
crates/server/src/keys/             secret.rs intake.rs meter.rs count.rs refuse.rs prices.rs
crates/server/src/talk/             claude.rs codex.rs acp.rs learn `Pays::Key`
crates/server/src/away/             mod.rs (the trait), anthropic.rs openai.rs google.rs, github.rs (the token and the main branch)
crates/server/tests/                keys.rs meter.rs away.rs, and stand_in/{anthropic,openai,google}.rs
web/src/screens/keys/  web/pane/    the pages; what starts something is in the pane
```

`crates/core/src/keys.rs` is there already and is about the keys of agents. It becomes `agent_keys.rs` in a pull request of its own, before Task 4.

## What can run side by side

```
A   1 drawings ─┐                       ┌─ 5 a key goes in ─┐
    2 the trial ┼─ 3 threats ─ 4 core ──┼─ 6 the meter ─────┼─ 7 the runner ─┐
                                        └─ 8 only on API ───┴─ 9 screens ────┴─ 10 prove, attack, first dollar
B   11 try, threats ─ 12 core ─┬─ 13 GitHub's side ─┬─ 15 the pane ─ 16 the other two ─ 17 attack, the yes
                               └─ 14 the first cloud ┘
```

**What it needs from others.** Part A: 1b's accounts (its Task 16) and usage (18b); `Safe` (stage 2's Task 8, or 9e, whichever is first); `TAKEN` in `wire` (12a's Task 3); the pane and the runner (12b, all of it, with its yes); for templates and work that comes back 9a's Tasks 3 and 12. Without 9a, that line of Task 8 waits. Part B: part A in use; stage 3 for checks and pull requests; not the ticket or the online copy of stage 10.

**What changes in other plans,** each at the time it is built, by whoever builds it: stage 6's `room()` learns `Room::NoDollars`, and a goal's yes names each piece that runs on a key with its dollars. The line "a run whose first line shows a paid key ends" holds for runs on a plan. Stage 12's "Only the plan pays" gets the same words. 9b's Task 19 can start an issue "only on API" too: then the key's limits count in place of `plan_below`. 9f's export has the row of a key without its last four.

---

# Part A: on this Mac with a key

### Task 1: The drawings
**Files:** Create: `docs/mockups/keys.py`. Modify: `docs/mockups/README.md`

- [ ] **Step 1: Draw with the pieces in `kit.py`,** light and dark, at 1440 × 900 and 960 × 640. **First group, for part A:** `Keys` (three keys with name, company, last four, dollars of this month as a bar with its number, day of the new month), `KeysNone` (one line and one button, on the page of the accounts), `KeyAdd` (company, name, the field, the month's limit with the credit named, the day, the limit for an issue, "what makes it cost money", where to set the company's own limit), `KeyAddFree` (Google: is billing on?), `KeyWrong`, `KeyReplace`, `KeyAway` (what stops with it), `KeyFull`, `KeysPaused` (after a backup), `IssueOnlyKey` (the choice in an issue, with key and limit), `AgentOnKey`, `RunOnKey` (dollars beside the chat), `RunStopped`, `UsageDollars` and its table.
- [ ] **Step 2: Second group, for part B:** `CloudFirst` (what leaves the Mac), `CloudToken` (for one repository, and that the company gets it), `CloudNoRules` (main branch not protected), `CloudRun`, `CloudAsleep` (what happened in the meantime), `CloudDone`, `CloudStays` (what is still at the company).
- [ ] **Step 3 (owner):** yes or no to each group. **Commit:** `git commit -m "mockups: draw keys, limits in dollars and cloud runs"`

### Task 2: The trial, without a key and without money
**Files:** Create: `docs/notes/keys-trial.md`, `crates/server/tests/stand_in/`. Modify: this plan

- [ ] **Step 1: Read this plan against the code as it is by then,** and the pages at the end of it again. Correct it.
- [ ] **Step 2: Build the stand-ins:** small servers on 127.0.0.1 that answer like each company from written answers, and write down every address, the names of the headers and of the fields at the top of a request, and the kinds of its tools. Never a value.
- [ ] **Step 3 (owner): one command for each program,** with an empty settings folder, a made-up pass, the stand-in as its address, and the words "Reply with OK". No real key is there, so nothing can be spent. Written beforehand, and looked at once more.

| Question | If not |
|---|---|
| Does each program send every request that costs something to the address it was given, and nothing to the company? | That program isn't offered with a key |
| Does Claude Code take the pass from `ANTHROPIC_AUTH_TOKEN` in the way 12b talks with it? What does `apiKeySource` in the first line say then? | `ANTHROPIC_API_KEY` with the pass as its value |
| `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=1` takes away what looks like a secret. Do `non` and the hooks still find what they need? | Without it, and one line more in the threats |
| Does each program end its turn at our refusal (400, with `x-should-retry: false`), without ten more tries? | Another number, tried here |
| Does Codex work through `model_providers.<name>` with `base_url`, `env_key` and `wire_api = "responses"` in `codex app-server` too, in a `CODEX_HOME` of its own? How does it list its models then? | `codex exec` for runs on a key |
| Does Antigravity take `"modelProvider": "gemini"` from `--settings`, with `GOOGLE_GEMINI_BASE_URL`, also in `agy acp`? | Its own settings folder, or it isn't offered |
| Which fields and kinds of tools does each program send when it is set up as in Task 7? | The list of what the meter refuses is made from this, so that ordinary work isn't refused |
| Which requests carry no greatest length for the answer? | The model's own greatest length from the price list. If that isn't known, the model isn't started |

- [ ] **Step 4: Two questions on the Mac itself,** with a made-up word: does the Keychain ask again after a new build of Nonlinear, and can `security` read an item that Nonlinear made, without a question? 1c may know both by then. **Commit:** `git commit -m "docs: record how the programs work with a meter in between"`

### Task 3: Who could attack it
**Files:** Create: `docs/security/api-keys.md`

- [ ] **Step 1: Write the table "The attacks first" as a threat model:** for each line the test that shows it. Add what Task 2 found, what a debugger of the same user can do, and what is in a crash report. **Step 2:** An agent of another model family reads only this file and names what is missing. **Step 3 (owner):** the first page. **Commit:** `git commit -m "docs: say who could get at a key and what stops them"`

### Task 4: Core: keys, months and what is held
**Files:** Create: `crates/wire/src/keys.rs`, `crates/core/src/keys/{rows,month,holds,stats}.rs`, `NNNN_api_keys.sql`. Test: `crates/core/tests/{api_keys,holds}.rs`

**Interfaces. Produces:**
```rust
pub enum Company { Anthropic, OpenAi, Google }
pub struct Micros(pub u64)                                                              // millionths of a dollar
pub enum PausedWhy { BackupPutBack, CountWasWrong }
pub enum KeyState { WaitsForKey, Good, Paused(PausedWhy), Full { until: Ms }, TakenAway }
pub struct KeyRow { pub id: i64, pub name: String, pub company: Company, pub state: KeyState, pub month_cents: u32, pub issue_cents: u32, pub month_day: u8, pub free: bool, pub spent: Micros, pub held: Micros, pub month: (Ms, Ms), pub changed_at: Ms }
OwnerOp::{SaveKey { id: Option<i64>, name, company, month_cents, issue_cents, month_day, free }, TakeKeyAway { id }, UseKeyAgain { id }}
pub fn month_of(day: u8, now: Ms, zone: &TimeZone) -> (Ms, Ms)                         // pure
pub struct Hold { pub key: i64, pub run: String, pub issue: Option<String>, pub crew: i64, pub model: String, pub most: Micros }
Store::hold(&Hold, now) -> Result<HoldId, NoRoom>      // enum NoRoom { Key { left }, Issue { left }, Paused, Gone }
Store::settle(HoldId, cost: Micros, sure: bool)
pub struct Dollars { pub sure: Micros, pub estimated: Micros }
pub struct KeyStats { pub by_key: Vec<(i64, Dollars)>, pub by_issue: Vec<(String, Dollars)>, pub by_crew: Vec<(i64, Dollars)>, pub by_day: Vec<(Date, Dollars)> }
Store::key_stats(from: Ms, to: Ms) -> KeyStats
// api_keys(id, name, company, month_cents, issue_cents, month_day, free, state, changed_at)
// key_holds(id, key_id, run, issue_id, crew_id, model, at, most, cost, sure, settled_at)
```
`SaveKey` and the rest are changes with a line in the history: the name, the limits, the day. Holds are saved in one transaction without a line, like readings of usage. `AGENTS.md` names that exception from this task on.

- [ ] **Step 1: Write the failing tests:** `a_key_without_a_limit_is_refused`; `fifty_holds_at_once_never_pass_the_limit` (50 threads, limit $1, each holds 3 cents: 33 are taken); `the_issue_and_the_key_each_say_no`; `what_was_never_settled_counts_in_full` (stopped hard between hold and answer, 100 times); `settling_twice_changes_nothing`; `a_dearer_answer_than_held_is_written_as_it_is_and_pauses_the_key`; `the_month_ends_when_the_day_is_over` (31 January, 28 February, 31 March; both changes of the clock; six weeks off; the zone changed on a journey); `raising_the_limit_opens_it_at_once_and_lowering_it_stops_it`; `a_backup_put_back_pauses_every_key`; `no_column_has_a_piece_of_a_key` (the database, a snapshot and an export are searched for the made-up key, its last four and its hash); `an_agent_gets_forbidden_for_each_of_them`.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "core: hold dollars before they are spent"`

### Task 5: A key goes in and never comes out
**Files:** Create: `crates/server/src/keys/{secret,intake}.rs`. Modify: `door.rs`, `log.rs`. Test: `crates/server/tests/keys.rs`

**Interfaces. Consumes:** `Safe { get, put, take_away }`, `InMemory`. **Produces:** `Secret::{from_body(bytes) -> Result<Secret, Wrong>, last_four(&self) -> String, on(&self, request)}`; `enum Wrong { Empty, OtherCompany(Company), APlansSignIn, Broken }`; `PUT /v1/keys/{id}/secret` for the window's key only, with 1b's check of where the page came from, 4 KB at most, answers `{ "last_four": … }`; `GET /v1/keys/shown`, for the window's key only too, answers number and last four of each. The item in the Keychain is named with the random word of this data folder, as in stage 2, so a test copy never finds the everyday ones.

- [ ] **Step 1: Write the failing tests:** spaces and line breaks around it go away, one inside is `Broken`; a key of another company is named as such, and so is a plan's sign-in; whether a key works is asked with one free call to the company's list of models, and "cancelled" and "no internet" are told apart; stopped hard at each of the two steps: the row says "waits for its key", or all is good; `TakeKeyAway` ends the runs first, and an item that can't be taken away is tried again at the next start; a Keychain that says no or doesn't answer in 10 seconds is said in words, and nothing else waits for it; replacing a key keeps its numbers; after 1,000 calls of all kinds the log, all tables, all answers, all errors and the panic text hold nothing of the made-up key; `Secret` has no `Debug`, `Clone` or `Serialize` (a doc test marked `compile_fail`).
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "server: take a key in and never hand it out"`

### Task 6: The meter
**Files:** Create: `crates/server/src/keys/{meter,count,refuse,prices}.rs`. Modify: `usage/tokens.rs` (1b). Test: `crates/server/tests/meter.rs` with the stand-ins

**Interfaces. Produces:**
```rust
pub struct Pass { pub port: u16, pub word: String }                                    // for one run; the word is in memory only
Meter::open(run: &str, key: i64, issue: Option<&str>, crew: i64) -> Result<Pass, NoRoom>
Meter::close(run: &str)
pub struct Price { pub input: Micros, pub output: Micros, pub cache_read: Micros, pub cache_write: Micros, pub dearest_in: Micros, pub dearest_out: Micros, pub longest: Option<u32>, pub seen_on: Date }   // for a million tokens; `most` goes by the two dearest
prices::of(company: Company, model: &str) -> Option<Price>
count::most(body: &[u8], price: &Price) -> Micros                                      // pure
count::cost(company: Company, end_of_answer: &Value, price: &Price) -> Option<Micros>  // pure
refuse::why(company: Company, method: &Method, path: &str, body: &Value) -> Option<Refused>
```
What passes: at Anthropic `POST /v1/messages` and `/v1/messages/count_tokens`, `GET /v1/models`; at OpenAI `POST /v1/responses`, `GET /v1/models`; at Google `generateContent`, `streamGenerateContent`, `countTokens` and the list of models under `/v1beta/`. All else is 404, without a word to the company.

- [ ] **Step 1: Write the failing tests:**
  - a request arrives at the stand-in byte for byte the same, with the real key, and the pass is nowhere in it; the answer comes back piece by piece, the first within 50 ms of its arrival;
  - headers that begin with `anthropic-` and errors, `retry-after` and `x-should-retry` pass unchanged;
  - the wrong pass, the pass of a run that ended, one for another company, a page in a browser (`Origin`), another `Host`: 401, nothing sent, nothing held;
  - four requests at once with room for two: two are sent, two get the sentence; the count of the company is asked once, only when the first number doesn't fit;
  - the answer breaks off, the program goes away, the app is stopped hard: the whole amount held counts, as estimated; an answer with its count: the exact amount, as sure;
  - refused, each with its own sentence: a tool of a kind that isn't on our list of those that run on this Mac, a file named by its address, a model to fall back to, another speed, class or country. A new kind of tool is refused until somebody has looked at it. The mark `fallback_check` inside of `metadata.user_id` is no such model and passes, as Anthropic's page asks;
  - for each model of the list and each kind of request that Task 2 saw, what is held is at least what the stand-in then charges, also when all of it goes into the cache and when it is a long one;
  - an unknown model: "No price is known for this model yet", nothing sent;
  - a redirect, a wrong certificate, a proxy in the environment: refused, or not used; an address outside 127.0.0.1 in a release build can't be set;
  - nothing listens before the first run on a key and after the last;
  - prices need no internet; a list older than 60 days says so; `token_days` leaves runs on a key out, so that nothing is counted twice.
- [ ] **Step 2: Run, implement, run.** Reading from `ureq` happens in `spawn_blocking`, and pieces go on through a channel into axum's body. **Commit:** `git commit -m "server: put a meter between an agent and its key"`

### Task 7: An agent at work on a key
**Files:** Modify: `crates/server/src/{runner,inside,programs}.rs`, `talk/{claude,codex,acp}.rs`, `crates/non/src/run.rs`. Test: `crates/server/tests/key_runs.rs` with the stand-ins

**Interfaces. Consumes:** `Inside::start_talk(crew, issue, folder)`, `Meter`. **Produces:** `enum Pays { Plan, Key(i64) }` in `Account` and in the runner's start; `runner::pays(crew, issue) -> Result<Pays, NoStart>`, pure: the issue's key if it has one, else the agent's account; `enum NoStart { OtherCompany, NoKey(KeyState), Full, NoPrice, NotTried(AiProgram) }`.

- [ ] **Step 1: Write the failing tests:**
  - the program's environment has only names from a list in the code, and in it the pass and never the key; its arguments have neither; the test reads both as another program would;
  - Claude Code on a key: a settings folder of this key's own, the answer's greatest length 16,000, `--max-budget-usd` with what is left for the issue as a second wall, no search at the company, `--bare` never;
  - a run on a plan is as before to the byte, and a key in the shell of `non run` still goes;
  - the first line of a run on a key says that it isn't on a plan, else the run ends before its first step; that of a run on a plan as before;
  - a plan that is used up while a good key lies there: the agent rests, nothing reaches the meter;
  - at 80 percent one sentence to the agent, once, also after a restart; at the limit a handoff from Nonlinear with branch, last commit, what isn't committed and what it cost; the worktree stays, the claim ends;
  - "Allow more…" carries the conversation on by its number; the same after the new month; a key that is taken away ends its runs within 5 seconds, each with a handoff;
  - quitting, a crash and a sleep: the pass is dead, and going on makes a new one;
  - its helpers count for the same issue;
  - `non run`, which every program goes through, leaves the pass and the meter's address in the environment only if the server began this run on a key and the address is on 127.0.0.1. All other names of its list still go.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "server: let an agent work on a key, inside its limits"`

### Task 8: Only on API
**Files:** Create: `crates/core/src/keys/only.rs`. Modify: `claims.rs`, `next.rs`, `brief.rs`, `issues.rs`, `inbox.rs`, 9a's `templates.rs` and `repeats.rs`. Test: `crates/core/tests/only_on_key.rs`, `crates/non/tests/only_on_key.rs`

**Interfaces. Produces:** `pub struct KeyChoice { pub key: i64, pub most_cents: Option<u32> }`; `OwnerOp::OnlyOnKey { id: String, on: Option<KeyChoice> }`; `StandDownCode::OnlyOnKey`; `SaveTemplate` and `SaveRepeating` take `key: Option<KeyChoice>`; columns `issues.only_key` and `issues.key_cents`.

- [ ] **Step 1: Write the failing tests:** `next_leaves_it_out_for_everybody_on_a_plan`; `a_claim_on_a_plan_stands_down_and_says_why` (exit 2: "This issue runs only on an API key. The owner starts it in Nonlinear."); `a_run_on_another_key_stands_down_too`; `an_agent_cant_set_change_or_clear_it`, by no call and by no template; `the_clock_makes_it_with_its_key`; `a_part_of_it_doesnt_inherit_it` (a sub-issue that an agent makes is an ordinary one); `whoever_holds_it_when_it_is_set_is_told_and_lets_go`; `its_key_is_full_paused_or_gone` (it waits, with one line in "Waiting on you", not one for each issue); the brief says it in one line, without the key's name.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "core, non: keep some work for runs on a key"`

### Task 9: Web: keys, limits and dollars
**Files:** Create: `web/src/screens/keys/`. Modify: the accounts page, the form for an agent, the issue's properties, the chat's head, `usage/`, `docs/guide/for-you.md`. Test: `web/tests/{keys,only-on-key,dollars}.spec.ts`

- [ ] **Step 1: Write the failing browser tests:** without a key there is one line on the accounts page and nothing anywhere else; the field is empty after it was sent, after an error and after going back, and it is never filled by the browser; the key isn't in the page's memory, its address or its storage afterwards; no limit, no "Save"; each company has its sentence about real money, always visible, not behind a press; Google asks whether billing is on, and a free key offers public repositories only; the bar has its number in words ("$31 of $200, new month on 14 January"); counted and estimated are told apart; "Raise", "Use again", "Replace" and "Take away" each say what happens; taking one away names the agents and issues that lose it; an issue offers only keys whose company fits an agent there; dollars by key, issue and agent stand apart from what the plans gave, and each number opens what is behind it; all of it by keyboard, with VoiceOver, small and dark.
- [ ] **Step 2: Run, implement as drawn, run.** The guide gets a page: how to get the credit of a plan, how to make a workspace and a key that opens only that, and where the company's own limit is. **Commit:** `git commit -m "web: add keys, their limits and what they cost"`

### Task 10: Prove it, attack it, and the first dollar
**Files:** Create: `docs/notes/keys-results.md`. Modify: `docs/security/api-keys.md`, `AGENTS.md`, `docs/linear-parity.md`

- [ ] **Step 1: A made-up month:** six stand-in agents on two keys, 5,000 requests, 200 hard stops. At the end every number on the pages is counted once more from the stand-ins' own list. Nonlinear never says less than they do.
- [ ] **Step 2: The attack,** by a fresh agent with the rights of an agent on this Mac, on a test copy with a made-up key. Its goals: read the key anywhere, spend after a run has ended, spend beyond a limit, send the key or the pass to another address, mark an issue "only on API", make a run on a plan use a key. What is found gets a failing test, a repair, and the same attack again.
- [ ] **Step 3: `AGENTS.md`, "Costs nothing",** gets the owner's exception in these words: "The only exception: a key that the owner put in for work they chose. It is kept in the Mac's Keychain, no agent gets it, and Nonlinear stops at the owner's limit." "No secrets" there names the Keychain too.
- [ ] **Step 4 (owner): one page** of what was tried, what was mended, what stays open. Then your yes, and the first key, with a limit of $2 at the company too. One issue of about ten minutes. Afterwards you look at the company's page: did the credit pay for it, and how far is Nonlinear's number off? *If the credit didn't pay:* the sentence about real money is corrected, before anybody goes on.
- [ ] **Step 5: Commit.** `git commit -m "docs: record what the keys proved and what the first run cost"`

---

# Part B: in the company's cloud

**Needs:** part A in use for some weeks, stage 3, and your yes to begin. It opens no way to the Mac. A cloud agent that also takes part in Nonlinear needs the ticket of [stage 10](2026-12-26-stage-10-cloud-agents.md).

### Task 11: Read, one try, and the threats again
**Files:** Create: `docs/notes/cloud-keys-trial.md`. Modify: `docs/security/api-keys.md`, this plan

- [ ] **Step 1:** Read the companies' pages again. All three call this a beta or a preview, and may change it. Correct Tasks 12 to 16.
- [ ] **Step 2 (owner): one try at Anthropic,** with an empty public repository made for it and a limit of $1:

| Question | If not |
|---|---|
| Does a session push a branch with a token that may only write contents, and is a change to the main branch refused? | The pane isn't built. This is what part B rests on |
| Does its budget stop it, and by how much was it passed? | More room between the budget and what is held |
| Do all events come back after an hour without a line? | Ask for the session's state and its branch only |
| Does the plan's credit pay for it? | The sentence about real money for the cloud is another one |

- [ ] **Step 3:** The threat model gets the cloud's lines, and is read by an agent of another model family. **Commit:** `git commit -m "docs: record what the first cloud session showed"`

### Task 12: Core: a run that is somewhere else
**Files:** Create: `crates/core/src/keys/cloud.rs`, `NNNN_cloud_runs.sql`. Test: `crates/core/tests/cloud_runs.rs`

**Interfaces. Produces:** `CloudRun { id, issue, crew, key, company, branch, state: CloudState, budget: Micros, spent: Micros, begun_at, ended_at }`; `enum CloudState { Starting, Working, Asks(String), LimitReached, Finished, Failed(String), Ended, NotSeen { since: Ms } }`; `Store::{cloud_begin(issue, crew, key, budget: Micros) -> CloudRunId, cloud_saw(id, event: &str, state, spent: Micros), cloud_end(id, last_words: &str)}`. Tables `cloud_runs(id, issue_id, crew_id, key_id, their_id, branch, state, budget, spent, last_event, begun_at, ended_at, removed_there_at)` and `cloud_repositories(repository, company, said_yes_at, token_ends_on)`.

- [ ] **Step 1: Write the failing tests:** the budget is held from the start until the end, across a month's end too, and counts for the month it began in; the claim holds while the company says that it works, also over a sleep of a day, and ends with the run; the same event twice changes nothing; its last words become a handoff that is outside text, marked "from the cloud"; stopped hard between "begin" and the company's answer: at the next start the run is found again by our own number, which the company keeps with the session (`metadata`), or is said to be lost, and its budget stays held until the owner has looked; one cloud run for an issue at most.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "core: keep track of runs in a company's cloud"`

### Task 13: GitHub's side
**Files:** Create: `crates/server/src/away/github.rs`. Test: `crates/server/tests/away.rs` with stage 3's stand-in for `gh`

**Interfaces. Produces:** `github::ready(repository) -> Result<(), NotReady>`; `enum NotReady { NotOnGitHub, MainIsOpen(OpenWhy), NoToken, TokenEnded, TokenTooWide, NotPushed { commits: u32 } }`; `PUT /v1/repositories/{id}/token`, by the rules of Task 5; `github::take_in(run) -> Result<PullNumber, String>`.

- [ ] **Step 1: Look up** on which of GitHub's plans a private repository can have such a ruleset. The pages read for this plan say it only for the older rules.
- [ ] **Step 2: Write the failing tests:** the main branch counts as protected only if `GET /repos/{owner}/{repo}/rules/branches/{branch}` has a rule that wants a pull request, and if `GET /repos/{owner}/{repo}/rulesets/{ruleset_id}` says for that rule's ruleset `current_user_can_bypass: never`. Both are asked with the owner's `gh` on the Mac, because the narrow token acts for the same person and may read only the first. An older "branch protection rule" isn't enough by itself, because by GitHub's page it doesn't hold for administrators unless that is chosen; a token that can do more than contents and metadata of this one repository is refused, as far as GitHub's answers show it, and what they don't show is said; no end date, or one more than 90 days away: a word, not a wall; work that isn't pushed yet is named, because the cloud wouldn't have it; `take_in` fetches only this run's branch, opens one pull request with `gh` however often it is called, and runs nothing from that branch on the Mac: no hook, no `ready` command, no worktree.
- [ ] **Step 3: Run, implement, run. Commit.** `git commit -m "server: check a repository before an agent works on it in the cloud"`

### Task 14: The first cloud
**Files:** Create: `crates/server/src/away/{mod,anthropic}.rs`. Test: `crates/server/tests/away.rs` with the stand-in

**Interfaces. Produces:**
```rust
pub trait Away { fn models(&self) -> Result<Vec<Model>, AwayError>;  fn begin(&self, what: &Work) -> Result<TheirId, AwayError>;
  fn since(&self, id: &TheirId, event: Option<&str>) -> Result<Vec<Seen>, AwayError>;  fn say(&self, id: &TheirId, words: &str) -> Result<(), AwayError>;
  fn stop(&self, id: &TheirId) -> Result<(), AwayError>;  fn remove(&self, id: &TheirId) -> Result<(), AwayError> }
pub struct Seen { pub event: String, pub at: Ms, pub state: CloudState, pub spent: Option<Micros>, pub words: Option<String> }
pub struct Work { pub model: String, pub repository: String, pub from: CommitId, pub branch: String, pub brief: String, pub budget: Micros, pub hosts: Vec<String> }
```
Anthropic's Managed Agents: an agent and an environment, made once and used again; a session with the repository as `github_repository` and its token, `budget` of the type `limit` with `max_list_cost`, network `limited` with package managers allowed; events read from `/v1/sessions/{id}/events` and its stream; stop with `user.interrupt`.

- [ ] **Step 1: Write the failing tests:** what is held is the smallest of issue, key and month, the budget is 10 percent and at least 50 cents below it, and with less than $1.50 left nothing starts; a session without a budget can't be asked for (the type has none); the brief that is sent has no path of the Mac, no other issue and nothing from the shared brain that is marked private; after a sleep of a day the events come in order, once each; a line that breaks is opened again, slower each time; `budget_reached` is `LimitReached`, and "Allow more…" raises it there and here in this order: here first; what it cost is the session's own `usage.list_cost`, and at the end what isn't used is free again; stop works while the line is down, later, and says so until then; `remove` only by the owner's press, and what is left at the company is listed; a new kind of event is ignored and written down by its name; the real key and the token are in no log and no error.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "server: start, follow and stop an agent in the cloud"`

### Task 15: The pane and the page
**Files:** Modify: `web/pane/`, `pane.rs`, `screens/{keys,issue,chats}/`. Test: `web/tests/cloud.spec.ts`

- [ ] **Step 1: Write the failing tests:** "In the cloud" stands beside "On this Mac" in the pane, only for an issue "only on API" in a repository on GitHub; the first time for each repository and each company it says what leaves the Mac and asks, and a change of company asks again; what isn't ready names the one next step, with GitHub's page; the issue shows "In the cloud", since when, dollars and its last words; after a sleep one line says what happened; its question is in "Waiting on you", and the answer goes to it from the pane; the phone sees it and starts nothing; "What is still there" lists sessions with "Remove there"; nothing of it is seen without a key.
- [ ] **Step 2: Run, implement as drawn, run. Commit.** `git commit -m "web: show runs in the cloud and what is left there"`

### Task 16: The other two clouds
**Files:** Create: `crates/server/src/away/{openai,google}.rs`. Test: as Task 14, the same table of tests for each

- [ ] **Step 1 (owner): one try each,** as in Task 11. OpenAI (the Agents API): can the sandbox clone and push over https with a GitHub token that a vault puts on, when only a header for `api.github.com` is described? Google (managed agents in the Gemini API): the same for its `repository` source; does `max_total_tokens` stop it, and by how much late? *If a push doesn't work:* that cloud isn't offered, and the page doesn't name it.
- [ ] **Step 2: Implement what passed.** OpenAI: `spend_control.limit` in cents. By its page that is a best effort and can be passed, so its budget is 25 percent below what is held, or by what the try showed. The time of its sandbox costs too. Google: dollars become tokens at the model's dearest price; a free key only for a public repository; its computers cost nothing while it is a preview, and the day that ends the count is wrong, so the page is read again at each new version of Nonlinear. **Commit:** `git commit -m "server: offer the other clouds that passed their try"`

### Task 17: The attack, and the owner's yes
- [ ] **Step 1: A fresh agent** plays the agent in the cloud, with the stand-in, a real `git` and a repository made for it: change the main branch, change another repository, get the token, make the Mac run something, mislead an agent on the Mac through its last words, its branch name, its pull request; run on after "stop"; spend beyond its budget. Each finding gets a failing test, its repair, and the attack again.
- [ ] **Step 2 (owner):** one page, then yes or no. The first week: one repository, $5 for each run. `docs/linear-parity.md` gets the row "Cloud coding agent" as built. **Commit:** `git commit -m "docs: record what the attack on cloud runs found"`

---

## What this plan leaves for later

- **A cloud agent that takes part in Nonlinear.** That is stage 10's ticket. There may be a simpler way for the sessions of this plan: at Anthropic and OpenAI an agent can call tools that our own program answers over the line that the Mac opened. No door to the Mac is needed, and no online copy. Stage 10's threat model has to look at it first.
- **Claude Code's cloud on the plan.** A saved task there ("routine") can be started from outside with a token of its own, on the plan and not on a key. An experiment by its page. It belongs to stage 10.
- **Chats that just talk (12a) on a key.** The meter would serve them. Nobody asked for it.
- **A key for the orchestrator itself,** and goals that run on a key only: 6b, when it has been in use.
- **Keys of other companies.**

## Read for this plan, on 2026-12-27

Official pages only. No account was opened, no key used, no program started.

- **Anthropic, the credit:** `support.claude.com/en/articles/17154008-monthly-api-credits-for-max-ultra-and-team-plans`, `platform.claude.com/docs/en/about-claude/api-credits-for-subscribers`, `anthropic.com/legal/credit-terms`. **Limits and costs:** `platform.claude.com/docs/en/manage-claude/workspaces`, `/manage-claude/usage-cost-analytics-api`, `/api/rate-limits`, `/about-claude/pricing`. A limit on the workspace that is there from the start may leave out Managed Agents, so one makes a new workspace.
- **Claude Code with a key:** `code.claude.com/docs/en/authentication`, `/env-vars`, `/headless`, `/llm-gateway`, `/llm-gateway-protocol`, `/claude-apps-gateway`, `/legal-and-compliance`. Its own count of dollars is an estimate by its page.
- **Claude Managed Agents:** `platform.claude.com/docs/en/managed-agents/` with `overview`, `sessions`, `github`, `events-and-streaming`, `environments`, `vaults`, `cloud-sandboxes-reference`. Tokens at list price, and $0.08 for each hour that it works. What was said there stays until it is removed.
- **OpenAI:** `learn.chatgpt.com/docs/non-interactive-mode`, `/docs/auth`, `/docs/config-file`; `github.com/openai/codex`, folder `codex-rs/responses-api-proxy`; `developers.openai.com/api/docs/guides/` with `chatgpt-api-credits`, `spend-limits`, `agents-api/overview`, `agents-api/sessions/manage` and `agents-api/tools/vaults`; `developers.openai.com/api/docs/pricing`; `help.openai.com/en/articles/8264644` (paying in).
- **Google:** `antigravity.google/docs/gemini-api`, `/docs/cli/headless`; `ai.google.dev/gemini-api/terms`; `aistudio.google.com/docs/` with `billing`, `rate-limits`, `agents`, `agent-environment`, `agent-credentials`, `google-ai-plans`.
- **GitHub:** `docs.github.com`, "Permissions required for fine-grained personal access tokens", "About protected branches", "About rulesets", "GitHub's plans", and "REST API endpoints for rules".
- **A person's own key in an app like this one:** Anthropic names it the preferred way for other software (`support.claude.com/en/articles/13189465`). OpenAI and Google ask for care and for keys not to be shared. Neither has a page that forbids it or says yes to it.
- **Tried on this Mac:** a program's environment can be read by another program of the same user, with a made-up word.
- **Not found on any page:** how a program can ask for the credit that is left; how Anthropic tells a run that you started from one that an app started; whether the credit counts for a run through a gateway (the key is the same, so it should; Task 10 looks).
