# API keys, and agents in the cloud. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner can put in API keys for each company whose agents Nonlinear knows, as many as they like. On a key an agent can do all that it can do on a plan, on this Mac or in the company's cloud. The owner always sees what is spent, and sets limits in dollars or none.

**Architecture:** A key lives in the Mac's Keychain. A program that works on a key doesn't get it, unless you chose that for a program that works in no other way. It gets a pass that is good for one run, and sends its requests to a small part of Nonlinear's own server on 127.0.0.1, the **meter**. The meter puts the real key on, sends the request to that one company, counts what it cost, and stops at a limit if the owner set one. In the cloud there is no meter between the agent and its company, so there the company's own budget for one session does the stopping, if there is a limit.

**Tech Stack:** That of 1b and 12b. The Keychain through `Safe` and `Secret`, which are there (`crates/server/src/safe.rs`), `ureq` with the Mac's own TLS as in 1c, axum. No new package for keys: `zeroize`, which overwrites one in memory once it isn't needed any more, came with `safe.rs`.

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, sections 1.3, 1.4, 1.7 and 2.1, and stage 10 in 2.13. The runner is that of [stage 12](2026-12-26-stage-12-chats.md), part 12b. **The programs, the sign-ins and the form that leads here are in [More AI programs](2026-12-27-more-ai-programs.md).** A company can take a key once its program is there. What each company says about keys, and the choices that go with it, are in that plan too, in one table. So is "Sign in with ChatGPT", the third way for OpenAI: it uses the plan, and nothing of this plan counts or limits it.

**In plain words, for the owner:** some AI plans come with dollars for the API each month. Today they lie there unused, because Nonlinear takes every key away from its agents. After part A you can put such a key in, say "at most $200 a month" or "No limit", and mark an issue "only on API". An agent then does that issue on the key, on your Mac, and your plan isn't touched. After part B the same issue can be done in the company's cloud while your Mac sleeps. Whoever puts no key in sees no difference.

## What you get

| | On this Mac with a key (part A) | In the company's cloud (part B) |
|---|---|---|
| Where the agent works | In the issue's worktree, like every agent of 12b | In a computer of the company, with a copy of the repository from GitHub |
| While the Mac sleeps | It stops, and goes on afterwards | It goes on |
| What leaves the Mac | What any agent sends to its company | All the code of that repository, and the issue's brief |
| Who stops it at a limit, if you set one | Nonlinear, before each request | The company's own budget for that session, which Nonlinear sets a little below the limit |
| What it can do in Nonlinear | All that an agent can | Nothing. It has no way in. Its result is a branch on GitHub and its last words |
| Which stage | Its Tasks 1 to 5 after Tasks 2 and 3 of More AI programs, the rest after 12b. 6b uses it | The second half of stage 10. It doesn't wait for the first half |

**It works when:**

1. You put a key in, close the window, and nobody can get it back out of Nonlinear: not from a page, a log, a backup, an export or an agent. The one exception is a key that you let be handed to a program.
2. An issue marked "only on API" is done on that key, and the plan's numbers don't move.
3. An agent whose covering allowance is used up rests, as before. It goes on with a key only where you chose "plan first, then API" beforehand, and then in a new run that says so.
4. A key with $5 left stops at $5, with three agents working on it at once, also after a crash in the middle: passed at most by the requests that are under way, or not at all if you chose "Hold it exactly". A key without a limit never stops by itself.
5. The page says how many dollars went to which key, issue and agent, and which of these numbers are estimates. Beside every limit stands what is used of it, and one limit holds for all keys together.
6. What an agent does on your plan it does on a key too: chats, issues, goals, reviews, work at a set time, your own programs and their tests. Where a company's program can't, it says so.
7. In the cloud: you start a run, close the lid for two hours, and find a branch, a pull request and what it cost.

## The attacks first

| Who | What they want | What stops them | What stays possible |
|---|---|---|---|
| An agent on this Mac, misled by something that it read | The key | It is in no file, environment, argument or answer, except where you chose to hand it to a program that takes no other address ("The key and the program"). The Keychain item belongs to Nonlinear. No call gives it out, not even to the owner's page | A program that takes over Nonlinear itself, as the same user, can read what Nonlinear holds in its memory. A key that was handed over can be read by the agent; the form says so |
| The same | To spend the owner's money | The pass is good for one run and one company, and dies with the run. If the Mac lets the meter see which program is at the other end of a line, it takes the pass only from those that this run started. **That isn't shown yet** (Task 2). With a limit: the dollars that are left | Without a limit the agent itself can spend without end, while its run lives. If the check above can't be had, so can any other program of the same user that reads the pass. See "What a limit held, and what holds without one" |
| The same | To get its own work onto a key, against your will | Only you say what runs on a key. Whether agents may use one by themselves is a setting of each project, off at first | If you turned it on, that is what they do |
| A page that was tampered with, or a stolen window key | To read a key, start something costly, or take a limit away | The page never has a key: the app draws the field for it, and what is typed goes from there to the server and not through the page. No answer has more than four characters of one. What starts something is in the pane of 12b, unless agents may use the key by themselves in that project. A key that goes in, a limit that is raised or taken away, and a right that is given to agents are confirmed in the Mac's own small window, which no page can press | It could open the app's field at the wrong moment. The field says for which company and which name the key is |
| A repository that sends requests elsewhere | To get the pass or the key to another address | The meter knows one address for each company, built in. It follows no redirect and uses no proxy | The program's own words can hold anything it has read, as in 12b |
| An agent in the cloud, misled | To change the main branch, or reach the Mac | At first it runs only where GitHub refuses direct changes to the main branch, also from the owner. Nothing in the cloud knows a way to the Mac | If you chose "Also without that" for the project: it can change the main branch, and nobody is asked. It can change every other branch of that one repository anyway. The company holds the token while the session is there |
| The same | To mislead an agent on the Mac | All its words are outside text, marked "from the cloud", as stage 10 says | A person who believes them |
| A crash, a sleep, an old backup | To make spent dollars look unspent | A request is written down before it is sent. What has no answer counts with what it most likely cost; with "Hold it exactly" with the most that it can have cost. After a backup was put back, every key with a limit is paused until you press "Use again" | What was spent after that backup isn't known. The page says so, with the company's own page beside it |
| A program of yours that is being tested, misled by what it reads | To spend, or to get the key | It has a pass and no key. The pass is for tests only, ends with the program, and has a limit of its own if you set one | Whatever your program does with the company, it does for your money |

**What a limit held, and what holds without one.** These were stopped by the limit, alone or for the most part. With "No limit" this is left:

| Attack | Before | Now, with or without a limit |
|---|---|---|
| Another program of the same user reads the pass and uses it. It was tried on this Mac on 2026-12-27 that one can read the other's environment | It could spend what was left for that issue | **If the Mac can tell who is at the other end of the line:** nothing, because this run didn't start that program. What the agent itself starts belongs to the run. **If it can't** (no page that we read says that it can, so Task 2 tries it first): it can spend without end while that run lives. Then the sentence at "No limit" gets a second one: "Other programs on this Mac could spend on it, too, while an agent works." Claude Code, Codex and Grok fetch the pass by a command. Claude Code and Codex ask again every five minutes. Grok asks only before its next request, when its pass has less than a minute left; `token_ttl_secs = 300` in its settings makes that five minutes too. Each time it is a new pass, and the old one ends a minute after the new one was used first, never by the clock alone: while a long command runs, nobody asks. That makes the time short, but another program that knows the run could call the same command. So this check decides there, too. For the others nothing but the notice below, "Stop" and the company's own limit is left |
| An agent goes round in circles, or a text sends it round | It stopped at the limit | It doesn't stop by itself. The dollars of today and of this month stand at the key, at the agent and in the sidebar. **"This is unusual"** comes in the Inbox and as a notice on the Mac when a run costs more than five times what runs of its kind did here, or more than $20 in an hour, with "Stop" and "Go on". It holds nobody up. Both numbers are yours to change, or off |
| Agents make issues for each other on a key | They couldn't: such issues stayed on the plan | Only where you turned it on. How many work at once is stage 6's number. The same notice looks at the project as a whole |
| Work that goes on at the company after the run has ended (jobs in a batch, stored tasks) | It was refused | It is let through. Its number is written down and listed under "Still running there", with "Stop it there" where the company has a way |
| The company's own wall | A second one | The only one, if you set one there. What you paid in is one, as long as automatic paying in is off. The page has the link |

## How it works

### A key goes in

**The app draws the field, and the page never has the key.** The page only says for which row a key is wanted. The app then opens a small window with the Mac's own field for passwords, which says the company and the name, and hands what is typed or pasted straight to the server in the same program. No call takes a key: whatever a page can call, it can't bring one, and a script in the page finds nothing to copy. What was pasted leaves the clipboard afterwards, if nothing else was copied since. Nothing of it is in a log, a table or the history.

Then two steps, in this order. First the server writes the row without a key: name, company, limits, "waiting for its key", and a random word that is the name of its item in the Keychain. Never the row's number: after a backup was put back numbers come again, and a new row would find the key of one that is gone. Then the key goes into the Keychain, and only then is the row good. For direct chats, if the Keychain takes it just before the app stops, the next request to enter it checks that item first. A start sends no company request. Forget stops its chats and removes the item before marking the row removed. A failure leaves the row available for another try. The row stays for its spending history.

**What an old backup can't give back.** For chats, restoring a backup pauses the keys, and removing the item also protects a database put back by hand. For the wider permissions below, the meter will need a counter as well. A backup from last week knows nothing of a key that was taken away since, of a limit that was set lower, or of a right that was taken back. So the Keychain has one number, `taken_back`, in the way in which stage 2 notes the last mail of a phone there. Whatever takes something back raises it there **first,** and then in the database, in a row of `settings`. If the database has a smaller one at a start, it is an old state, however it came there, also by a file that somebody copied by hand. Then **every setting of four kinds is at its first choice again:** what costs money, what gives a right, what puts an account at risk, and what lets private things go out. That is by kind and not by a list that somebody has to remember: each setting says its kind where it is made (`Why` of stage 13's settings, with "goes out" added), and one that doesn't say it doesn't compile. Of the four plans these are:

- *Money:* all keys are paused, also those without a limit, because a limit may have been set since; an address that you let through uncounted is kept out again; saved Anthropic profiles are hidden again; "plan first, then API" and "only on API" are "plan only"; keys for tests are off; so are "Paid fast modes", "Paid credits of this account" and "small questions".
- *Rights:* "Agents may use this key by themselves", "Agents may add services and programs", "Also my account there", "Hand it to …", "Also without a fence", signing in for you, moving to another account by itself, and work by itself.
- *Account at risk:* every choice with "yes" or "unclear".
- *Goes out:* private projects, hosts, Contributor mode, and cloud runs where the main branch isn't protected.

One line says so, with "Look through them": a list of what was on in the old state, where each is turned on again with one press. If the app ends between the two, that happens once without a reason, and nothing is lost by it.

**Even the last four characters stay private.** The page distinguishes keys by the names you give them. A backup or an export has a key's name and spending history.

### The meter

The companies offer three ways to hand a key to their programs: in the environment, by a command that prints it, or through a gateway. With the first two an agent can read the key itself. The third is made for this, and Anthropic describes what a gateway has to pass on. OpenAI's own GitHub Action does the same with a small program that keeps the key to itself.

For a run on a key:

1. The server listens on a port of its own on 127.0.0.1, apart from the port that the window and `non` use. It does so only while such a run lives.
2. It makes a pass: 32 random bytes, kept in memory only, tied to this run, this key and this issue.
3. The program gets the meter's address, a settings folder of its own, and an environment made from a short list. The pass comes by a command wherever the program knows that ("How it gets in"). No plan's sign-in is in that folder, so it can't use the plan by mistake either.
4. For each request the meter writes down that it begins, and what it will most likely cost. Is there a limit, then that amount is held against it, in one transaction, and without room the request isn't sent. Without a limit nothing is held and nothing refused.
5. It sends the request on, unchanged but for the key, and passes the answer back as it comes. The company's own count at the end of the answer takes the place of what was written down. In one form, Chat Completions, a streamed answer has that count only if the request asked for it. Where a program doesn't ask, the meter does, and keeps the extra piece at the end to itself.

**If only the meter fails,** its door on 127.0.0.1 is opened again within a second, on the same port. The passes are in the memory of the server, which goes on, so they stay good, and the programs ask again by themselves, as after a short break of the internet. What was under way counts as estimated. **If all of Nonlinear ends,** the run ends with it, as every run that Nonlinear started does, on a plan too. The worktree stays, and afterwards it goes on by its number with a new pass. Nobody else is held up: agents that you opened yourself work on their plan and need no meter, and hooks and `non` never stop anybody.

**A key gets no less than a plan.** The program is started as on a plan: the same length for its answers, the same tools, also those that run at the company, the same models, the faster class. What only a key can have on top of that works too. Where something is less, it is because the company's program does it that way, and the page says so.

**Dollars are tokens times a price list,** and searches or minutes times theirs. It is the list of 1b's "Usage and stats", with its day. A price belongs to a company and to the name that is sent to it. DeepSeek also takes names that begin with `claude`, answers with a model of its own and bills that one; its list says which. OpenRouter and xAI say in each answer what it cost; there that number counts. What a company doesn't tell and no list has is numbered and never guessed: "and 14 requests whose cost nobody told". So every number of Nonlinear is a careful count, and not the bill. The page says that once, with a link to the company's own page.

**What was spent is always in sight,** with a limit or without: today and this month at each key, and beside each agent, issue and chat that runs on one.

### Limits

**All of them are your choice, and each can be a number or "No limit".** There is one for each key and day, for each key and month, for each issue, for tests of your own programs, and one for all keys together in a month. Whichever comes first stops.

- **When a key goes in, the field for the month has a proposal,** and "No limit" stands beside it, just as easy to press. The proposal: for a key whose plan brings a credit that pays for agents on this Mac, that credit; for a company that nobody tried yet, $2; else $20. The credit is $100 with Claude Max and $200 with Claude Ultra. At Google it is $10 with AI Pro, $40 with Ultra 5x and $100 with Ultra 20x, and nothing with AI Plus or for members of the family. ChatGPT Pro's $100, $200 or $500 pays only for tests and the cloud, so the proposal leaves it out. Nonlinear can't see which plan it is, so the form asks, and proposes nothing from a credit before you said it. The fields for a day, an issue, tests and all keys are under "More limits" and say "No limit" at first, but for the tests, which say $5 a month.
- **At "No limit" one sentence, said once:** "Then it costs what your agents use, until the credit is gone. With pay as you go, there is no end."
- **The month begins on a day that you say.** The credit of a plan doesn't come back on the first. Claude's and ChatGPT's come when the plan renews. Google's comes on the day of the month on which you first claimed it, and that isn't the day on which the plan renews; the form asks for the right one. Nonlinear's month begins at the end of that day, so that it never counts on credit that isn't there yet. If a month is too short for the day, its last day counts.
- **How strict a limit is,** one choice at each key that has one:

| | "It can be passed by a little" (at first) | "Hold it exactly" |
|---|---|---|
| Before a request | For a chat, reserve the higher of the current estimate (input plus 4,000 output tokens) and the highest cost among the last 20 settled requests on the same key and model. Use either one if only one is known. | There has to be room for the most that it can cost |
| A model whose price nobody knows | Against the limit it counts as the dearest one on that company's list, as an estimate, and the page says so. If the company has no list at all, the key asks once: "Nobody knows what this model costs, so your limit can't hold for it." "Enter a price" (first), "Use it without a limit", "Not this model" | It waits until a price is known or you entered one |
| What an agent can do | Everything, as on a plan | No answer longer than 16,000 tokens. What nobody can count beforehand is refused with a sentence: searching or running code at the company, a file named by its address, another model to fall back to, a faster class, a model without a price, and whatever goes on there after the answer |
| An address of the company that the meter doesn't know | It is let through, and never without a word. If the answer names its tokens, it counts as an estimate. If not, it is numbered, and the key says once: "Claude Code used an address that Nonlinear can't count. Your limit doesn't hold for it", with "Not this address" | It is stopped, and "Waiting on you" asks once: "Keep it out" (first) or "Let it through, uncounted" |
| How far it can go over | By what the requests under way cost more than usual, so about one request for each agent at work. A job in a batch or code that runs at the company can cost much more than a request, and the page says that | Not at all, by our count |

- **At 80 percent,** or at the owner's own number, the agent is told once to commit and to leave a note.
- **At the limit** the next request isn't sent, and the program ends its turn. Nonlinear writes the handoff itself, because the agent can't think any more, and keeps the worktree. Four buttons: **"Allow more…", "No limit from now on", "Go on on my plan", "Leave it".** By itself the work goes on with the next month.
- **It counts only what goes through Nonlinear.** If you use the same key or the same credit elsewhere, it can't see that. Three companies tell it to the key itself: OpenRouter, Moonshot and DeepSeek. There the page shows that number too, with its age. xAI tells it only to a second kind of key, which can also make keys and buy credit, so Nonlinear doesn't ask for one.

**"Hold it exactly", for whoever wants it.** The most that a request can cost is the longest answer that it allows, times the dearest price for that model, plus what is sent: never more tokens than bytes, and 10,000 on top for what the company adds itself. When that doesn't fit, the meter asks the company to count (`/v1/messages/count_tokens`, free at Anthropic, and an estimate by its page, so 5 percent are added) and tries once more. A price can depend on the hour (DeepSeek takes double at its peak hours) or on the length (xAI takes double for the whole request from 200,000 tokens on); then the dearest one counts. A greatest length can leave the model's thinking out, as xAI's page says of its own; then only the model's whole window is a true ceiling, about $6 for one request by xAI's prices of today, and with a smaller limit nothing would start. The form says that number. DeepSeek's page says that an answer to Claude Code can become longer than was asked for; there the longest answer that the model can give counts. At OpenRouter the dearest host counts (its own plan). Should an answer ever cost more than was held for it, our sum was wrong, and you are told.

**The company's own limit is another wall,** and a good one beside "No limit". The page tells you where to set it: at Anthropic a workspace of its own with a monthly limit, and a key that only opens that workspace; at OpenAI and OpenRouter a limit on the key itself; at Google a cap on the project; at Moonshot a budget for a project, for a day, a month or in all, by the calendar of Shanghai; at xAI, Z.ai and DeepSeek what you paid in. OpenAI's, Google's and Moonshot's work late, the last two by about ten minutes, and what is spent in between is owed. **Meta has none that stops,** only an e-mail when an amount is reached that you set there (Billing, "Spend Limits"), and the page says so.

**The numbers are settings,** each with a field for one of your own, and each length of time with an end that means "never". They are folded under "More options" of the keys' page, with what we found good. Nonlinear has no highest number for any of them.

| Number | At first |
|---|---|
| When the agent is told that a limit is near | 80 percent. *(Since 2027-01-01 a number of the owner's, beside their own notices: [Task 10 of the AI programs](2026-12-27-more-ai-programs.md).)* |
| What counts as unusual | 5 times what runs of its kind cost, or $20 in an hour. Each can be "Never say it" |
| Longest answer with "Hold it exactly" | 16,000 tokens |
| How far below what is left the company's budget is set in the cloud | 10 percent, at least 50 cents |
| When a price list is old | 60 days, any number, or "Never say it" |

### The key and the program

**Handing the key over is a choice of its own,** because it is another risk. It is there only for a program that can't be sent to another address. At first it is "Not at all", and the program waits. The other is "Hand it to Muse", and beside it stands: "Muse gets the key itself. An agent may be able to read it, and nothing that Muse spends is counted here. So none of your limits here holds for it. Set one at the company", with the link. Nonlinear hands it over in the way that hides it best ("How it gets in").

**A company that nobody tried** says "Not tried yet. It may not work, and nobody has looked whether all of it goes through Nonlinear's count." It can be used.

**What an agent's pass doesn't open** are the few addresses with which a key can change your account at the company: its keys, members and bills. That isn't work of an agent. If you want one to do it, "Also my account there" is under "More options" of the key.

### How it gets in

**Not through the environment, where a program has another way.** A program hands its environment on to everything that it starts: each command of an agent, each hook, each tool server. So with a key or a pass in there, all of them have it. Claude Code has a switch against that (`CLAUDE_CODE_SUBPROCESS_ENV_SCRUB`). Seen on 2026-12-27 with 2.1.358: it sets the permission mode back to "default", so an agent can't work.

| Program | How the pass gets in | Does it hand names on to what it starts? |
|---|---|---|
| **Claude Code** | **Only by its setting `apiKeyHelper`,** given at the start with `--settings`: a command of ours, `non pass`, that prints it. Claude Code keeps it for five minutes and asks again after a 401 (`code.claude.com/docs/en/settings-reference`). The event `init` of a run then says `apiKeySource: apiKeyHelper`. It needn't be the first line ([stage 12](2026-12-26-stage-12-chats.md), Task 1) | Yes, unless the switch above is on, which we don't use (`code.claude.com/docs/en/env-vars`) |
| **Codex** | By a command too: `model_providers.<name>.auth.command`, asked anew every five minutes. Not `env_key` | Yes, also names with KEY, SECRET and TOKEN, unless `shell_environment_policy` says otherwise (`learn.chatgpt.com/docs/config-file/config-reference`) |
| **Grok Build** | By a command: `[auth_provider.<name>]`, named at the model (user guide 26), with `token_ttl_secs = 300`. Not `XAI_API_KEY`. Other names go before it or beside it and are taken out: `GROK_AUTH`, `GROK_AUTH_PATH`, `GROK_CODE_XAI_API_KEY`, `GROK_DEPLOYMENT_KEY`, `GROK_EXTRA_AUTH_KEY` (the public source, 1.0.45; today's program is newer, so Task 2 looks) | Yes, all, as it comes. `shell_environment_policy.ignore_default_excludes = false` takes out names with KEY, SECRET and TOKEN (user guide 18) |
| **Kimi Code** | No command found. In the settings of this one run's folder (`api_key`), and not by `api_key_env` | Its pages don't say it. Somebody who read its code writes: everything, to commands, hooks and tool servers (`github.com/AISquare-Studio/rlx/pull/972`) |
| **Muse Code** | By a command, from 1.4.28 on: `endpoint_transport` in the settings file of this run, with `"auth": "command"`, `bearer_command` and `bearer_refresh_secs` (`dev.meta.ai/docs/muse-code/cloud-providers`). Meta describes it for two other clouds, so Task 2 tries it. Else `META_API_KEY`, or a key stored by `muse auth set` | Yes, unless `MUSE_SHELL_DROP_META_API_KEY=1` is set, and we set it (`dev.meta.ai/docs/muse-code/changelog`, 1.4.21) |
| **Antigravity** | Over ACP by the first words themselves: its way `gemini-api-key` takes a key that the other side hands over in `_meta`, and then none is in the environment (`antigravity.google/docs/ide/extensions/acp`). Else only `GEMINI_API_KEY`, with `"modelProvider": "gemini"` (`antigravity.google/docs/gemini-api`) | Its page doesn't say it. Until the trial we take it as yes |
| **DeepSeek's Harness** | `DEEPSEEK_API_KEY` in the environment. It could also stand in a `.env` of its folder, but a `.env` in the project goes before that one, and another key there would be real money past the count. The environment goes first (`github.com/deepseek-ai/deepseek-harness`, `packages/bundle/headless`) | No. Whatever it starts, commands too, gets no name with KEY, PASSWORD, SECRET or TOKEN in it (`packages/subprocess/subprocess`). It goes by the name only |

- **What gets in is a pass and not the key,** wherever the count is in between. So where one of these can't keep it to itself, an agent finds a pass that is good for its own run, which it uses anyway. It is worth nothing afterwards.
- **`non pass` prints only for a run,** and only while it lives. If Task 2 finds that the Mac can tell who asks, then only for the program of that run.
- **A key itself** goes to a program only by "Hand it to Muse", or as the key of a GLM plan, by the same ways and in the same order: a command, a file of this run, the environment last. Each time the form says that an agent may be able to read it.
- **A run in another mode than was asked for is stopped at once,** with what the program said. So a change like the one above is seen on the first day.

### What makes it cost real money

It makes no difference what the credit is: the monthly one of a plan, bought beforehand, or pay as you go. The page says which it is, as far as the company tells, and which is used first. One sentence for each company, always on the key's page:

- **Anthropic:** "If this key belongs to the organization that your plan is linked to, the plan's credit is used first. Real money is taken if you bought credit there or turned on auto-reload. Auto-reload can charge your card even while the plan's credit isn't used up. Nonlinear can't see which of them paid. After the first run, look at your billing page there."
- **OpenAI, on this Mac:** "This is always real money, also with a ChatGPT plan. Signing in with ChatGPT is included in your plan; this key isn't. The API credit of a ChatGPT plan doesn't count for Codex with a key. When you pay in, auto-reload is on unless you turn it off."
- **OpenAI, in the cloud:** "If this key belongs to the organization that your ChatGPT Pro plan is linked to, OpenAI says that the plan's API credit counts here: $100, $200 or $500 a month, by the kind of Pro plan. After it, you pay."
- **Google:** "A Google AI plan brings API credit each month: $10 with AI Pro, $40 with Ultra 5x, $100 with Ultra 20x. You claim it once in AI Studio. It only counts while some money of your own is there too, usually $5 to begin with. What you don't use stays for a year. Once it is gone, your own money is taken, and Nonlinear can't see how much credit is left there. Without billing turned on, some models are free, and Google may use what is sent."
- **xAI:** "This is money that you paid in there. When it is used up, xAI stops, unless you turned on automatic top-up or allowed a monthly bill."
- **Moonshot (Kimi):** "This is money that you paid in there. Your Kimi membership doesn't count for it."
- **Meta (Muse):** "Meta sends the bill afterwards: your card is charged when a certain sum is reached, and on the first of each month. Meta has no limit that stops. It can send you an e-mail at an amount that you set there."
- **Z.ai (GLM):** "This is money that you paid in there. Your Coding Plan doesn't count for this kind of key."
- **DeepSeek:** "This is money that you paid in there. At DeepSeek's peak hours everything costs double."
- **OpenRouter:** "This is credit that you bought there. Models that end in 'free' cost nothing. When it is used up, OpenRouter stops, unless you turned on automatic top-up."

**Codex signed in with ChatGPT stays as it is.** The plan's own use costs nothing extra. Money is taken there only if you bought credits or turned on automatic reload: where goals are turned on for an account with bought credits, stage 6 lets you pick "Stop early" (95 % at first, configurable; one long answer can still go past it) or "That's fine".

### What the credit of a plan covers

Claude's plans Max, Ultra and Team bring a credit for the API each month. Read again on 2026-12-27:

- **What you do for it, once:** link an organization of the Claude Console to the plan, on claude.ai under Settings, Billing. One organization for each plan, and only Anthropic's support can change it later. The key has to be from that organization. No card is needed.
- **Where it shows:** in the Console under Billing, "Promotional credits", with amount and last day. Nonlinear can't see it. It is used before credit that you bought, ends with each month of the plan, and doesn't roll over. Without other credit, requests simply stop when it is gone.
- **`claude -p` is covered,** and that is how Nonlinear starts Claude Code for chats, agents and goals: "API credits cover `claude -p` and the Claude Agent SDK when you run them yourself" with a key from the linked organization (`support.claude.com/en/articles/17154008`).
- **Interactive use isn't covered:** Claude Code in Terminal, in an editor, in the desktop app or on the web. In Nonlinear that is a session that you open by hand in a terminal. Runs that the GitHub Action, an editor's extension or the Claude desktop app start aren't covered either, "even with `-p`".
- **Not known: whether a run that Nonlinear starts counts as one that "you run yourself".** The page names three starters that don't count. Apps like this one it names neither way. What was seen on one account on that day: runs of `claude -p` with such a key, started from Terminal by a small program, made the credit smaller. Nonlinear can't start runs yet, so its first one on such a key is the answer (Task 10).
- **Anthropic's page for developers is shorter:** its table says "Claude Code: No" and doesn't name `claude -p` (`platform.claude.com/docs/en/about-claude/api-credits-for-subscribers`). The two pages don't fit together word for word. So the key's page says "Look at your billing page after the first run", and doesn't promise it.

### What the company does with what is sent

That isn't a rule, and no account is at risk by it. So it isn't shown as one. It is what a choice means, and stands in that choice's second line, there only. Three keys have the choice: a free Gemini key, Moonshot and DeepSeek. **"Public projects only"** (at first) or:

> **Private projects too**
> With a free key, Google may use what you send, and people there may read it.

For Moonshot: "Moonshot may use what you send to improve its services." For DeepSeek: "DeepSeek may train with what you send, and keeps it in China." An issue that waits because of the first choice says "This key works only for public projects", with "Change it". The words and their sources stand in the table of [More AI programs](2026-12-27-more-ai-programs.md), "What a company says, and what you choose".

**Where a company can close an account,** one sentence comes when that choice is picked, by the same table. For keys that is one place: with Meta's key it isn't clear whether the count in between is meant by its rule on gateways.

Whether a Gemini key is a free one can't be seen, so the form asks whether billing is on. The pages of Anthropic, OpenAI, Google with billing, xAI, Meta and Z.ai say that they don't train with what comes by a key, Z.ai with exceptions for abuse and safety. There nothing is asked.

### Does each company fit the meter?

Every company can be used. The table says how well each can be counted. If its program can't be sent to another address with a pass, the key has to be handed over. If a request has no known ceiling, "Hold it exactly" needs a larger limit. Whether anything that costs goes around the meter only shows in the trial (Task 2), and then the page says what isn't counted.

| Company | Its program on a key | Sent to the meter by | Ceiling for one request | State |
|---|---|---|---|---|
| OpenRouter | Codex, or Claude Code | As OpenAI or Anthropic, by its own pages. Its answers say what they cost | From the prices of its hosts | **Tried first,** with a free model. See [OpenRouter and other services](2026-12-27-openrouter-and-other-services.md) |
| Anthropic | Claude Code | `ANTHROPIC_BASE_URL`, the pass by `apiKeyHelper` | Yes | Tried second, the first with real money |
| OpenAI | Codex | A company of our own in its settings, the pass by a command | Yes | "Not tried yet" until its trial |
| Google | Antigravity | `GOOGLE_GEMINI_BASE_URL` | Yes | "Not tried yet" until its trial |
| DeepSeek | Codex, Claude Code, or its Harness | As OpenAI or Anthropic. The Harness as Anthropic, by two names: `DEEPSEEK_BASE_URL` for answers and pictures, `DEEPSEEK_SEARCH_BASE_URL` for its search, or that one goes past the count. `DSH_TELEMETRY_MODE=DISABLED`, so that no conversation goes to DeepSeek's collector. Web pages it reads from the Mac itself | In Codex yes: its page counts the thinking. In the other two the model's longest answer | "Not tried yet" until its trial |
| Moonshot | Kimi Code | `base_url` and the pass in the settings of this one run | Yes: its guide counts the thinking. Task 10 looks at the newest models | "Not tried yet" until its trial |
| xAI | Grok Build | `base_url` at the model with `api_backend = "responses"`, the pass by a command | Only the whole window | "Not tried yet" until its trial |
| Z.ai | Codex or Claude Code | As OpenAI or Anthropic, each at an address of its own. By Z.ai's page the kind of a key decides who pays, at every address, for keys made since 16 October 2026 | Not said. Until it is: the whole window | "Not tried yet" until its trial |
| Meta | Codex, Claude Code or Muse Code | As OpenAI or Anthropic, by Meta's own page. Muse: `endpoint_transport` in its settings. Meta describes it for two other clouds, and the example in its own library sends Muse to 127.0.0.1 | Yes: its page counts the thinking | "Not tried yet" until its trial. If Muse can't be sent elsewhere, it works only with "Hand it to Muse" |

### Who works on a key

- **The owner chooses, always beforehand.** An agent can have a key as its account. And each issue and each project has one of three settings: **"plan only"** (as it is at first), **"plan first, then API"**, or **"only on API"**. An issue without its own takes the project's, if you or the clock made it. Work that comes back gives its setting to each issue it makes.
- **"Agents may use this key by themselves"** is a switch of each project, for each key. Off at first, because an agent can make issues, and each one would spend. While it is off, an issue that an agent made stays on the plan and shows "Use the project's setting" for you to press. With it on, such an issue takes the project's setting, an agent may mark one "only on API" itself, take the next one that is, and begin work on the key at a set time, without a press of yours. It works with a limit and without.
- **"Plan first, then API"** is off until you turn it on for a project or an issue. The work begins on the plan. Only when any covering included `AllowanceHolds::Together` limit is used up (even if another `Together` limit of the same plan still has room, such as five hours used up while the week has 90 % left, or the week used up while five hours is fresh) and no other ticked plan account passes stage 1b's `may_begin` does that run end, with its note. Then Nonlinear starts a new run on the key in the same worktree, and says so at the issue and once in the Inbox. It begins a new conversation with the note of the old one: Claude Code stops when a conversation is to go on with another sign-in, and what was said would go to another account. Once the plan for who does what is built, it asks all accounts first and waits an hour at first if a covering allowance starts anew by then: any time, "Don't wait", or "No end". If what is left isn't known, it stays on the plan and says so, with "Go on on the key" to press. The next piece of work begins on the plan again.
- **Which key:** one that you name, or **"Choose the key for me"**, the first in the list. That picks only among the keys that you allowed for this project, and only what can do the work: its company has a program for it, your choice about private projects allows it, there is room under all limits. Until the plan for who does what brings the choice between all accounts, the rule is plain: included credit first, the one that ends soonest before the others, and then the cheapest price. The issue says in one line what was taken and why: "Anthropic, work: included credit, ends on 3 January". It is chosen once, when a run starts, and you can change it at the issue.
- **An issue "only on API"** is offered by `non next` only to a run on that key. That is what you said when you marked it. An agent on a plan that wants it is told so, and with the switch above it goes on with it in a run on the key. Agents that you open in the Claude app run on your plan if you signed in there with it. Signed in there with a Console account or a key, they cost real money. Nonlinear says which as far as the session tells it, else "Not known".
- **An agent with a plan can do such an issue** if its program fits the key's company. For that one run it works on the key and in the key's settings folder. Its own account stays as it was.
- **Everything that an agent does can be on a key:** a chat that just talks, a conversation in a project, a goal and its workers, a reviewer, a second opinion, the main agent, a helper, work that the clock starts. Wherever a list of accounts stands, the keys stand in it. The other plans have no list that leaves them out.
- **Nothing changes from a plan to a key by itself,** unless you turned on "plan first, then API". A run stays on what it began with, and Claude Code can't change that by itself: every start of it goes by the helper that [stage 12](2026-12-26-stage-12-chats.md) names under "Only the plan pays", so it finds no other saved sign-in on this Mac. That also hides a Console sign-in without a key, which lies in the same place, and the program doesn't say when it uses one. Whoever wants it turns on **"Also my Anthropic profiles on this Mac"** at that account, off at first: "Claude Code can then use one that is paid by use, also in place of your plan. Nonlinear can't count it." For what one starts in Terminal, `non run --keep-env ANTHROPIC_CONFIG_DIR` does it for that one start. When a program says that somebody else pays now, the run ends with its note. **When a key is used up,** the next run goes by your order for the project: rest, the next key, or the plan.

### In the cloud

Nonlinear starts a session with the company, gives it the repository, the brief and a budget, and follows it over a line that the Mac opens. Is there a limit, then what is left of it is held from the first moment, and the company gets a budget a little below that: 10 percent less, and at least 50 cents. Without a limit the session has none either, and its page shows what it has cost so far. By its page the budget counts tokens, searches and the time that the session works, and lets a request finish that crosses the line: one request for each helper at work, and what its tools still do (`platform.claude.com/docs/en/managed-agents/budgets`, read on 2026-12-27). So **a limit in the cloud is never exact,** and the room below it makes going over it rare and not impossible. The pane says so before the start: "In the cloud this can go a little over $20." On a key with "Hold it exactly" it asks once for each key: "The cloud can't hold a limit exactly." "Not in the cloud with this key" (first) or "Yes, a little over is fine". A session that began without a budget can't get one later, so there "Set a limit" ends it and begins a new one on the same branch. When the Mac wakes, Nonlinear asks for everything since the last event it saw. When the branch is there, Nonlinear opens the pull request from the Mac, with `gh`, as it does for every agent.

**It needs a second secret:** a token of GitHub for this one repository, which may read and write its contents and nothing else, with an end date. You make it on GitHub's page, and it is kept like a key. Each session gets it from Nonlinear, so **the company has it too** for as long as the session is there. It puts the token on when the agent pushes, outside of the agent's computer. You can end the token on GitHub's page at any time.

**Your main branch.** At first a cloud run starts only where GitHub refuses direct changes to it. By GitHub's pages a private repository can only be protected from the first paid plan on. So each project has a choice: "Only where GitHub protects the main branch" (at first) or **"Also without that"**, with the sentence: "Then an agent in the cloud can change your main branch directly, and nobody is asked."

**Before the first time in each repository** the pane says what leaves the Mac: "All code of <repository>, with its history, goes to <company>, and stays there until it is removed. So do the text of the issue and the GitHub token for this one repository." Then it asks.

## Choices made in this plan

- **After a backup was put back, keys with a limit are paused,** until one press. Their sum isn't true any more. The other way was to keep the sum in the Keychain too, and that is a second truth about the same dollars. A key without a limit goes on, unless something was taken back since that backup ("What an old backup can't give back"): then it is paused too.
- **Real costs by an "Admin key" of Anthropic aren't built yet.** Such a key can also switch keys off and change people, and one person has to set up an organization there before they can have one. So it would need a place of its own and a sentence. If you want the exact number more than that, it is a small task.
- **No "linked billing".** Anthropic offers it to apps that have a server and an organization of their own. By its help page the plan's credit doesn't count there either.
- **A run is never made to look like something else.** The credit counts for runs "when you run them yourself with an API key", and not for those that an editor or the Claude app starts. If Nonlinear itself was started from such a place, what it starts could be taken for those. Whether the credit was used shows on Anthropic's page, and Task 10 looks there once.
- **One organization for each plan.** Anthropic links each plan to one organization, and an organization gets credit from one plan only. So two plans are two keys, each with its own limit and its own day. Whether one person may claim for several plans isn't said on any page.
- **The meter counts, and stops only where you said so.** It was planned as a wall. Now it is first of all the place that keeps the key from an agent and knows what was spent.

## Decided by the owner on 2026-12-27

1. **The meter is our own code.** Anthropic's own gateway needs a company sign-in, a Postgres database and, but for trying it out, Linux. OpenAI's small one passes requests on and has no limit in dollars. LiteLLM needs a Postgres database for keys with limits. Ours is a few hundred lines in the server that is there anyway, and is attacked before it is used.
2. **Codex with an OpenAI key is offered,** with the sentence that it is always real money.
3. **Free Gemini keys: public projects only at first,** and later that day a choice, as for Moonshot and DeepSeek. What it means stands in the second line of that choice, and nowhere else.
4. **Cloud runs where GitHub can't protect the main branch:** a choice of each project, off at first.
5. **Anthropic's cloud first:** it takes a repository from GitHub and pushes back by a documented way, and it has a budget in dollars. OpenAI has the budget, but no page on pushing. Google has the repository, but its budget is in tokens. Both come after a try. xAI, Moonshot, Meta, Z.ai and DeepSeek weren't looked at for this.
6. **Keys for all companies, each beside its sign-in.** OpenRouter is the ninth.
7. **"Plan first, then API"** and **"Choose the key for me"**, both only where the owner turned them on.
8. **The owner chooses, and a company's rule is said only where an account is at risk:** private projects for keys of Moonshot and DeepSeek, Meta's key although its terms on gateways aren't clear, keys that nobody tried. "Let them choose what they want to do with each provider."
9. **On a key an agent does all that it does on a plan, and limits are the owner's, or none:** "agents should be able to run apps and do everything they'd otherwise do on API credit whether its that $200 or purchased credit, the user sets their own limits or chooses not to set limits." This took back what this plan had before: no key without a limit, no tools that run at the company, no key for issues that an agent made.
10. **Keys for testing what one builds** (Task 6b).

**Nothing is left for the owner to decide** before the drawings.

**Two attacks are reported to you** before you use this for real: one before the first real key (Task 10), one before the first cloud run (Task 17). Each is one page, and then you go on or wait.

# The build plan

## Global Constraints

Those of 1b and 12b hold, with these additions:

- **Everything about keys is off until the first key is in.** No page asks for one, and nothing looks different.
- **A key is only ever a `Secret`.** That type can't be printed, compared, copied or turned into JSON, and is overwritten when it is dropped. It exists in three places: the app's field that takes it, the call to `Safe`, and the request to its company. A fourth only for a key that you let be handed over: `Secret::hand_to(self, &mut Start)`, which writes it into the start of that one program and is called in one place.
- **Never in:** the database, a backup, an export, a log, an error, an event, an answer, an argument, a file, an environment variable. The one exception is a key that is handed over: by a command, a file of that one run or a variable, in that order ("How it gets in"). The pass may be in a file of its run, and in a variable only for the programs that take it in no other way. The same goes for the token of GitHub, which leaves the Mac only in the request that starts a cloud session.
- **Four things are the owner's press, always:** a key goes in, a limit changes, a choice that puts an account at risk (with Meta's key), a right is given to agents ("Agents may use this key by themselves", "Hand it to …", "Also my account there"), and so are an address that is let through uncounted and "Also my Anthropic profiles on this Mac". They are confirmed in the Mac's own small window (the choice at risk is one press in our own, because nothing asks twice there), and no agent, file, text, import or backup can do them. All else about keys an agent may do where it has the right. `non run` keeps taking keys out of the environment of everybody on a plan. Its list (`PAID` in `crates/wire/src/paid.rs`) doesn't get shorter, and every start goes by the helper beside it.
- **Each task that changes a table has a new numbered file of its own,** called `NNNN_….sql` here. A file that is in main is never changed.
- **What takes something back is in the Keychain before it is in the database** (`taken_back`). What gives something is in the database first.
- **Two windows, one setting:** every change of a setting says which state it was made from (`seen`, the `changed_at` that the window showed). If somebody else changed it meanwhile, also an agent with that right, nothing is saved, and the window shows both: "Changed in the meantime: $50 is now $20. You wanted $80." "Save mine" or "Leave it". A key can't be typed twice at once: the second field says that one is open.
- **The addresses of the companies that we know are built in,** one host for each; the path goes on as the program sent it. Another service has the one that the owner typed in the window. Else only a test build can be told another one, and only on 127.0.0.1.
- **No test uses a real key or the internet.** The companies are stand-ins in the test bench. Made-up keys in tests don't look like real ones: `made-up-key-0001`.
- **The meter changes nothing** in a request but the key and `accept-encoding`, and nothing in an answer. It adds two things: at OpenRouter which hosts the owner chose, with a highest price if a limit is held exactly; and in a streamed request of the form Chat Completions that its count comes along (`stream_options.include_usage`), if the program didn't ask for it. The piece that this adds to the answer, one with an empty `choices`, doesn't reach the program. Another service that refuses such a request (400) gets it once more without, and from then on always without.
- **No name of a model in the code.** They come from the program or from the company's list.
- **Money is counted in whole millionths of a dollar,** rounded up. Never in a number with a point.
- **What a program does while it works on a key** follows 12b in all else: the pane, "May I?", the worktree, one runner.
- **A key gets no less than a plan.** Whoever writes a list, a switch or a test that leaves keys out needs a fact about the company's program, and writes it there.
- **A company's rule is never enforced by us,** and is shown only where an account is at risk, when that choice is picked. Nothing about a key is refused because of a company's rule. What isn't done has one of three reasons, and says which: a limit or a choice that the owner set, a fact about a company's program, or keeping the key and the account from others.
- **No request says that it comes from another program than it does.** The meter leaves the program's name in it as it is. Moonshot forbids to change it.
- Words on the pages: "key", "limit", "dollars", "only on API", "plan first, then API", "in the cloud". Not "token", "gateway" or "budget".

## The walks

**Every company has one, `key-<company>`,** in the form of stage 2's Task 10b, and Task 9 builds them: `crates/wire/walks/key-*.json` and `crates/server/src/walks/keys.rs`, tests in `crates/server/tests/key_walks.rs`. Until 10b is there, the page has the same steps as one plain list, and `walk_of` says `Owed` with this plan's name. They stand on the page for keys and in the chapter `Money`; the form for accounts leads there when "API key" is picked. `Connection` gets `Key(CompanyId)`. The same steps for all, and below what differs. The key is typed into a field that the app draws (`Secret`), and the page never has it. No look here asks a model, and no company names a price for one.

| Step | Looked at by | Most likely goes wrong, and what to try first |
|---|---|---|
| 1. A place of its own for Nonlinear at the company, with the company's own limit, where it has that | You say so | You can't find it. "Skip this" is there: a key works without it |
| 2. Money or credit, if the company wants it before the first use | You say so | It takes a few minutes to arrive |
| 3. Make a key. "Call it Nonlinear" | You say so | It is shown once. If the page was closed: make a new one, and take the old one away there |
| 4. Paste it | The company answers one small question, by the table below | A piece is missing; it belongs to another company, which its first letters may tell; it is the key of a plan. Each has its sentence |
| 5. The limit for a month, and "No limit" beside it, as under "Limits" | It is saved, after the Mac's own small window | - |
| 6. What it may be used for: which projects, private ones too, by agents themselves, to test what you build | The choices are saved | - |

| Company | Where | What differs | Most likely goes wrong |
|---|---|---|---|
| Anthropic | `platform.claude.com/keys/api-keys` | Step 1 is a workspace, and the key's "Scope" is that one and not the whole organization. **One step more, with Max, Ultra or Team:** "Link your plan's credit", below | The key is from an organization that the plan isn't linked to. Then it works, and it is real money |
| OpenAI | `developers.openai.com/api/docs/quickstart` leads there | Its page wants a phone number that gets a code before the first key. Step 5 asks whether ChatGPT Pro is linked, which kind, and on which day it renews | Automatic paying in is on from the start. The step says where to turn it off |
| Google | Google AI Studio (`aistudio.google.com/docs/google-ai-plans`) | "Is billing on?" With "No" it is a free key, and step 6 begins with "Public projects only". With "Yes": "Which Google AI plan do you have?" (AI Pro, Ultra 5x, Ultra 20x, or none), and with a plan step 2 is "Claim monthly credits" in AI Studio, with some money of one's own beside it, and step 5 asks for the day on which you first did that | Billing is on for another project than the one that the key is from |
| xAI | `console.x.ai`, "API Keys" | A key belongs to a team there | No credit paid in yet |
| Moonshot | `platform.kimi.ai/console/api-keys` | At least $1 has to be paid in first | It is a key for `platform.kimi.com`, or one of a Kimi membership |
| Meta | `dev.meta.ai/help/api-keys/create-api-key` | It wants a way to pay before the first request, sends the bill afterwards, and has no limit that stops. Step 1 is its e-mail at an amount (Billing, "Spend Limits"). The sentence about its rule on gateways comes here | The region or the team can't use it |
| Z.ai | Z.ai's page for keys. Only the kind "Standard" | The other kind belongs to a plan and to the walk `glm`. A key from before 16 October 2026 counts for the plan at some addresses and is real money at others, so one makes a new one | The wrong kind |
| DeepSeek | `platform.deepseek.com/api_keys` | - | Nothing paid in |
| OpenRouter | Its walk is in [the plan for OpenRouter](2026-12-27-openrouter-and-other-services.md) | | |

**What shows that a key is good.** The page says no more than the answer does:

| Company | It is asked | What the answer shows |
|---|---|---|
| Anthropic | `GET /v1/models` | 401: not good. 400 that asks for a workspace: "This key is for your whole organization. Make one for one workspace." Another 400: Anthropic's own words |
| OpenAI | `GET /v1/models` | 401: not good. Another refusal can come from a good key that mustn't list models: "Saved. This key can't tell whether it works. The first answer will" |
| Google | `GET /v1beta/models` | Only that the key exists, by Google's own words. "Saved. Whether it may ask a model shows at the first answer" |
| xAI | `GET /v1/api-key` | Its name and rights, and whether it or its team is blocked. 400 and 401: not good |
| Moonshot, DeepSeek | what is left (`/v1/users/me/balance`, `/user/balance`) | 401: not good. Else that it is, and how much money is there |
| Meta | `GET /v1/models` | 401: not good |
| Z.ai | nothing, its pages have no such question | "Saved. Whether it works shows at the first answer" |
| OpenRouter | `GET /api/v1/key` | 401: not good. Its list of models comes without a key too and shows nothing |

**"Link your plan's credit" (Anthropic):**

| Step | Looked at by | Most likely goes wrong, and what to try first |
|---|---|---|
| a. On claude.ai: Settings, Billing, "Link organization". Take the one that the key is from | You say so | It isn't there: the plan is less than 7 days old, or was bought for another account. **It can't be changed afterwards without Anthropic's support,** and the page says that before the button |
| b. In Anthropic's Console: Billing, "Promotional credits" | You say so. Nonlinear can't see it | The credit comes shortly after the plan is paid |
| c. After the first real run: did it get smaller there? | You say so, "Yes" or "No, it was real money" | See "What the credit of a plan covers" |

**`cloud-<company>`** comes with part B (Task 15), chapter `Agents`: a key that is there already (its walk opens if none is); the repository on GitHub and whether its main branch is protected (GitHub is asked); a token for this one repository, typed into the app's own field (GitHub is asked what it opens; most likely it can only read); the limit for a run. `Connection` gets `CompanysCloud(Company)`.

**"Take this connection away"** ends the runs on that key and takes it out of the Keychain. It stays good at the company until you take it away there, and the button leads to that page.

## Review Focus

1. **Several agents and helpers on one key ask at the same moment, close to the limit.** With "Hold it exactly" they stay under it, else they pass it by what is under way. Pinned in Tasks 4 and 6.
2. **The answer breaks off, the app crashes or the Mac sleeps in the middle of a request.** The company bills it, so it counts, as an estimate. With "Hold it exactly" the whole amount that was held stays held, because the company may have billed all of it. Pinned in Tasks 4 and 6.
3. **A new model comes out, a price changes, or a program uses an address that we don't know.** An unknown model runs. An unknown address is said, never passed over. With a limit it counts as the dearest one on that company's list; without one its line says "no price is known yet"; with "Hold it exactly" it waits. The page shows the day of the list. A request that touches a company's peak hour counts at the dearer price. Pinned in Task 6.
4. **The owner pastes the wrong thing:** a key with a line break, one of another company, one that was cancelled, a plan's sign-in token, the key of a GLM plan. The page says which it is, as far as the key itself or one question to its company tells it, and never shows it. Pinned in Task 5.
5. **The month begins on the 31st, the clock changes, or the Mac was off for six weeks.** No month is skipped, and none is counted twice. Pinned in Task 4.
6. **An allowance is used up while "plan first, then API" is on for one of two issues.** Only that one goes on, once, and not if the answer about the allowance was "not known". Pinned in Task 7.
7. **A backup of last week is put back,** by the app or by hand. No right, key or higher limit comes back that was taken away since. Pinned in Tasks 4 and 5.
8. **Two windows change one key.** The second one sees what changed. Pinned in Tasks 4 and 9.
9. **No limit at all.** Nothing is held, asked or refused, and the page still knows what was spent. Pinned in Tasks 4, 6 and 9.

## File Structure

```
docs/security/api-keys.md           the threat model (Task 3), what the attacks found (Tasks 10 and 17)
docs/notes/                         keys-trial.md, cloud-keys-trial.md, keys-results.md
crates/wire/src/keys.rs             KeyRow, KeyChoice, KeyStats, CloudRun
crates/core/src/keys/               rows.rs month.rs holds.rs paid_by.rs choose.rs stats.rs cloud.rs
crates/core/src/migrations/         one new file for each task that needs a table: NNNN_api_keys.sql (4) NNNN_key_tests.sql (6b) NNNN_paid_by.sql (8) NNNN_cloud_runs.sql (12) NNNN_cloud_repositories.sql (13)
crates/server/src/taken_back.rs     what an old backup can't give back (with More AI programs, whichever is first)
crates/app/src/ask_secret.rs        the small window with the field for a key
crates/server/src/keys/             intake.rs meter.rs count.rs refuse.rs prices.rs companies.rs (for each: its host, its addresses with their forms, what shows that a key is good)
crates/server/src/talk/             claude.rs codex.rs acp.rs learn `RunsOnWhat::Key`
crates/server/src/away/             mod.rs (the trait), anthropic.rs openai.rs google.rs, github.rs (the token and the main branch)
crates/server/tests/                keys.rs meter.rs away.rs, and stand_in/ with one for each company
crates/wire/walks/, crates/server/src/walks/keys.rs   the walks, once stage 2's Task 10b is there
web/src/screens/keys/  web/pane/    the pages; what starts something is in the pane
```

`crates/core/src/keys.rs` stays with agent keys. The chat rows and wire types live in their own `company_keys.rs` files.

## What can run side by side

```
A   1 drawings ─┐                       ┌─ 5 a key goes in ─┐
    2 the trial ┼─ 3 threats ─ 4 core ──┼─ 6 the meter ─ 6b tests of one's own ─┼─ 7 the runner ─┐
                                        └─ 8 only on API ───┴─ 9 screens ────┴─ 10 prove, attack, first dollar
B   11 try, threats ─ 12 core ─┬─ 13 GitHub's side ─┬─ 15 the pane ─ 16 the other two ─ 17 attack, the yes
                               └─ 14 the first cloud ┘
```

**What it needs from others.** Part A: 1b's accounts (its Task 16) and usage (18b); the table of programs and the form in two steps ([More AI programs](2026-12-27-more-ai-programs.md), Tasks 2 and 3), and for each new company its program there; `Safe` and `Secret`, which are there; `PAID` in `wire`, which is there; the pane and the runner (12b, all of it, with its yes) from Task 6 on, because Tasks 1 to 5 don't need them; for templates and work that comes back 9a's Tasks 3 and 12. Without 9a, that line of Task 8 waits. Part B: part A in use; stage 3 for checks and pull requests; not the ticket or the online copy of stage 10.

**What changes in other plans,** each at the time it is built, by whoever builds it: stage 6's `room()` learns `Room::NoDollars`, and a goal's yes names each piece that runs on a key with its dollars. The line "a run whose first line shows a paid key ends" holds for runs on a plan. Where it says that a run rests when its covering allowance is used up, "plan first, then API" is the exception. The plan for who does what takes over "Choose the key for me", with the counts that this plan keeps. **Every plan with a list of accounts gets the keys in it:** 12a's picker, 12b, the orchestrator and its goals in 6, reviews in 9c, 9b's clock. 6a and 6b no longer say that the orchestrator runs on a plan only. Stage 12's "Only the plan pays" gets the same words. 9b's Task 19 can start an issue "only on API" too: then the key's limits count in place of `plan_below`. 9f's export has the row of a key without its last four.

---

# Part A: on this Mac with a key

### Task 1: The drawings
**Files:** Create: `docs/mockups/keys.py`. Modify: `docs/mockups/README.md`

- [ ] **Step 1: Draw with the pieces in `kit.py`,** light and dark, at 1440 × 900 and 960 × 640. **First group, for part A:** `Keys` (three keys with name, company, last four, dollars of this month as a bar with its number, day of the new month), `KeysNone` (one line and one button, on the page of the accounts), `KeyAdd` (what comes after the company and "API key" were picked in the form of the accounts: the field, the month's limit with its proposal and "No limit" beside it, the day, "what makes it cost money", where to set the company's own limit, "More limits" folded), `KeyAddFree` (Google: is billing on?), `KeyAddPrivate` ("Public projects only" or "Private projects too", with the second line of the other one), `KeyNoLimit` (the one sentence, and what was spent today and this month), `KeyLimits` (all of them open: day, month, issue, tests, all keys, and "It can be passed by a little" or "Hold it exactly"), `KeyConfirm` (the Mac's own small window: a limit from $50 to none), `KeyUnusual` (the notice, with "Stop" and "Go on"), `KeyHandedOver` (the program gets the key itself), `KeyNotTried` ($2 in the field), `KeyNotAllCounted` (a month with "and 14 requests whose cost nobody told"), `KeyTests` ("May be used to test what I build", its limit, for which projects), `KeyCredit` ("Your plan comes with $200 a month for this"), `KeysAllLimit` (the limit for all keys at the top, with what is used of it), `KeyWrong`, `KeyReplace`, `KeyAway` (what stops with it), `KeyFull` (the four buttons), `KeysPaused` (after a backup), `IssuePaidBy` (the three settings in an issue, with key, limit and "Choose the key for me" first in the list), `ProjectPaidBy` (the same for a project, with the keys that may be used there, "Agents may use this key by themselves" at each, and what comes when a key is used up), `IssueWentOn` (the plan was used up, and it goes on with a key), `AgentOnKey`, `RunOnKey` (dollars beside the chat), `RunStopped`, `UsageDollars` and its table. **New, and to change in the pictures that are there** (2026-12-29): `KeyAddressUnknown` (the line at the key, and the question in "Waiting on you"); in `KeyAddFree` the question which Google AI plan it is, with its credit and its day; in `KeyHandedOver` "Meta has no limit that stops" in place of "We found no limit"; `KeyCredit` also for Google's and ChatGPT's plans; in `AccountChoices` of More AI programs "Also my Anthropic profiles on this Mac", with its sentence.
- [ ] **Step 2: Second group, for part B:** `CloudFirst` (what leaves the Mac), `CloudToken` (for one repository, and that the company gets it), `CloudNoRules` (the main branch isn't protected: the choice and its sentence), `CloudRun`, `CloudAsleep` (what happened in the meantime), `CloudDone`, `CloudStays` (what is still at the company).
- [ ] **Step 3 (owner):** yes or no to each group. **Commit:** `git commit -m "mockups: draw keys, limits in dollars and cloud runs"`

### Task 2: The trial, without a key and without money
**Files:** Create: `docs/notes/keys-trial.md`, `crates/server/tests/stand_in/`. Modify: this plan

- [ ] **Step 1: Read this plan against the code as it is by then,** and the pages at the end of it again. Correct it.
- [ ] **Step 2: Build the stand-ins:** small servers on 127.0.0.1 that answer like each company from written answers, and write down every address, the names of the headers and of the fields at the top of a request, and the kinds of its tools. Never a value.
- [ ] **Step 3 (owner): one command for each program,** with an empty settings folder, a made-up pass, the stand-in as its address, and the words "Reply with OK". No real key is there, so nothing can be spent. Written beforehand, and looked at once more.

| Question | If not |
|---|---|
| Does each program send every request that costs something to the address it was given, and nothing to the company? | What goes around the meter is named on the page as not counted. If nothing comes to the meter, the key has to be handed over |
| Can the meter tell which program is at the other end of a line on 127.0.0.1, and whether this run started it? | "No limit" gets its second sentence, programs that fetch the pass by a command get a new one each time they ask, and the threats say what stays possible. **The owner hears this before Task 4** |
| Do the tools that run at the company, the faster class and jobs in a batch pass through the meter unchanged? What does each answer say about their cost? | It is named on the page as "nobody told" |
| Does Claude Code take the pass from `apiKeyHelper`, given with `--settings`, in the way 12b talks with it, and does it ask again after a 401? Seen on 2026-12-27: yes for a key, with `apiKeySource: apiKeyHelper` and the permission mode as asked | Another way without the environment is looked for. Until one is found the account says "Doesn't work on a key with this version of Claude Code", and Codex is offered beside it |
| Which programs hand their environment on to commands, hooks and tool servers? With a made-up word in it, for each program | What stands in "How it gets in" is corrected |
| Do Codex and Grok take the pass from a command, also in `codex app-server` and `grok agent stdio`? How often is it asked? Does today's Grok still know `token_ttl_secs`, and which of its other names go first? | Codex: `env_key`, with that name left out for commands. Grok: the variable, with `ignore_default_excludes = false` |
| Which addresses does each program really use? The table in Task 6 is from the companies' pages | What is missing goes into it, with its form |
| Each new start has a new pass. Does Claude Code take it for another key when a conversation goes on (`--resume`), and stop? | `--allow-account-switch` goes along where the run stays on the same key, and nowhere else |
| Which program streams in the form Chat Completions without asking for its count? | The meter asks for it. Kimi Code asks by itself, by its source |
| Does each program end its turn at our refusal (400, with `x-should-retry: false`), without ten more tries? | Another number, tried here |
| Does Kimi Code take the pass from the settings of a folder of its own, and send its own searches and page readings nowhere else? | They stay on, and the page says that nobody told what they cost |
| Does Grok Build with `base_url` at the model and an empty `GROK_HOME` send all to the meter, also its search and what it asks beside the work? In which of its three forms? | As in the first line |
| Does Muse Code take our address from `endpoint_transport`, and the pass from `bearer_command`, as Meta's own example and page say? It asks for its models at `/muse-code/models` behind that address: does Meta answer there with a key? Does its search follow, or go elsewhere? (`MUSE_WEB_SEARCH_MODE=off` ends its reading of web pages too) | Muse works only with "Hand it to Muse". Codex and Claude Code are the counted ways |
| Do DeepSeek and Z.ai work through Codex as OpenAI does, and through Claude Code as Anthropic does, each at its own address, with a stand-in for each? Does the Harness send all it has to the two addresses that it got? | As in the first line. If it doesn't work at all, the form says what happened |
| Does Codex work through `model_providers.<name>` with `base_url`, `auth.command` and `wire_api = "responses"` in `codex app-server` too, in a `CODEX_HOME` of its own? How does it list its models then? | `codex exec` for runs on a key |
| Does Antigravity take `"modelProvider": "gemini"` from `--settings`, with `GOOGLE_GEMINI_BASE_URL`, also in `agy acp`? Does it take the pass there from `_meta` (`gemini-api-key`), so that it is in no environment? | Its own settings folder and the variable, or as in the first line |
| Which fields and kinds of tools does each program send when it is set up as in Task 7? | From this comes what can be counted, and what "Hold it exactly" refuses |
| Which requests carry no greatest length for the answer? | Only for "Hold it exactly": the model's own greatest length from the price list, else its whole window |

Real answers of the companies are looked at only in Task 10, one company after the other, because they cost money: does a "Standard" key of Z.ai work at each of its three addresses, as its page says, and is there a question that shows whether it is good; does the greatest length count the thinking at Z.ai, and at Moonshot's newest models?

- [ ] **Step 4: Two questions on the Mac itself,** with a made-up word: does the Keychain ask again after a new build of Nonlinear, and can `security` read an item that Nonlinear made, without a question? 1c may know both by then. **Commit:** `git commit -m "docs: record how the programs work with a meter in between"`

### Task 3: Who could attack it
**Files:** Create: `docs/security/api-keys.md`. Modify: `AGENTS.md`

- [ ] **Step 1: Write the table "The attacks first" as a threat model:** for each line the test that shows it. Add what Task 2 found, what a debugger of the same user can do, and what is in a crash report. **Step 2:** An agent of another model family reads only this file and names what is missing. **Step 3 (owner):** the first page. **Step 4: `AGENTS.md`, "Costs nothing", before any code touches a key or a switch for paid use.** Whichever is built first brings it: this task, or the switches of stage 12 (its Task 8). Until then that rule holds as it is. It gets the owner's two exceptions in these words: "Two exceptions, both the owner's own press: a key that the owner put in for work they chose, and a switch for paid use beyond a plan. A key is kept in the Mac's Keychain, no agent gets it unless the owner chose that, and Nonlinear counts what it costs and keeps the limit that the owner set, if there is one." "No secrets" there names the Keychain too. The project itself still uses no paid service. **Commit:** `git commit -m "docs: say who could get at a key and what stops them"`

### Task 4: Core: keys, months and what is held

**Chat implementation, 2026-12-30.** For direct chats the migration is `0009_company_keys.sql`. `Store::hold` returns the reservation ID and the smallest amount left under any limit before this hold. The estimate still decides whether a message can start. The server limits reply tokens to what fits and counts the reply as it arrives, even if the service rejects the ceiling. `Store::settle` takes the reservation ID and the bill. A key has a day and renewal month, and all keys share a calendar month. Unpriced answers stay unknown, with their reservation counted against the limit. The other fields below belong to the later meter.

**Files:** Create: `crates/wire/src/keys.rs`, `crates/core/src/keys/{rows,month,holds,stats}.rs`, `NNNN_api_keys.sql`. Test: `crates/core/tests/{api_keys,holds}.rs`

**Interfaces. Produces:**
```rust
// `Company` is there already, with the table of programs
pub struct Micros(pub u64)                                                              // millionths of a dollar
pub enum PausedWhy { BackupPutBack, OldState }                                          // the first only for a key with a limit, the second for every key
pub enum KeyLimit { No, Cents(u64) }                                                       // never missing: the owner has said one of the two
pub struct Limits { pub day: KeyLimit, pub month: KeyLimit, pub issue: KeyLimit, pub tests: KeyLimit }
pub enum HowStrict { ByALittle, Exactly }
pub enum KeyState { WaitsForKey, Good, Paused(PausedWhy), Full { until: Ms }, TakenAway }
pub struct KeyRow { pub id: i64, pub name: String, pub company: CompanyId, pub state: KeyState, pub limits: Limits, pub how_strict: HowStrict, pub month_day: u8, pub included_cents: u64, pub credit_ends: Option<Ms>, pub free: bool, pub private_ok: bool, pub handed_over: bool, pub also_my_account: bool, pub nobody_told: u32, pub unknown_addresses: Vec<KeyAddress>, pub today: Micros, pub spent: Micros, pub left_there: Option<(Micros, Ms)>, pub held: Micros, pub month: (Ms, Ms), pub changed_at: Ms }
OwnerOp::{SaveKey { id: Option<i64>, name, company: CompanyId, limits: Limits, how_strict, month_day, included_cents, free, seen: Option<Ms> }, TakeKeyAway { id }, UseKeyAgain { id }, LimitAllKeys { month: KeyLimit, seen }, AgentsMayUse { project: i64, key: i64, on: bool, seen }, AlsoMyAccountThere { key: i64, on: bool, seen }, PriceUnknown { key: i64, model: String, then: ThenWhat, seen }, AddressUnknown { key: i64, path: String, let_through: bool, seen }}
pub struct KeyAddress { pub path: String, pub let_through: Option<bool>, pub times: u32 }   // `None`: the owner said nothing yet. Without what stands behind a `?`, because a key can stand there
pub enum ThenWhat { Costs(ModelPrice), WithoutALimit, NotThisOne }                      // for a model without a price at a company without a list
// `seen`: the `changed_at` that the window showed. Another one now: `CoreError::ChangedMeanwhile { now }`, and nothing is saved
pub fn month_of(day: u8, now: Ms, zone: &TimeZone) -> (Ms, Ms)                         // pure
pub struct Hold { pub key: i64, pub run: String, pub issue: Option<String>, pub crew: Option<i64>, pub chat: Option<i64>, pub model: String, pub for_what: HoldFor, pub likely: Micros, pub most: Option<Micros> }   // enum HoldFor { Work, Chat, Test }. A chat that just talks has a `chat` and no `crew`; one that works in a project has both
Store::hold(&Hold, now) -> Result<HoldId, NoRoom>      // enum NoRoom { Day { left }, Month { left }, Issue { left }, Tests { left }, AllKeys { left }, NoCeiling, Paused, Gone }; without a limit only the last two
Store::unusual(run: &str) -> Option<Unusual>           // pure over the last runs of its kind
Store::settle(HoldId, cost: Cost)                       // enum Cost { Sure(Micros), Estimated(Micros), NobodyTold }
pub struct Dollars { pub sure: Micros, pub estimated: Micros }
pub struct KeyStats { pub by_key: Vec<(i64, Dollars)>, pub by_issue: Vec<(String, Dollars)>, pub by_crew: Vec<(i64, Dollars)>, pub by_chat: Vec<(i64, Dollars)>, pub by_day: Vec<(Date, Dollars)> }
Store::key_stats(from: Ms, to: Ms) -> KeyStats       Store::chat_cost(chat: i64) -> Dollars      // what stands beside a chat
// api_keys(id, name, company, service_id, day_cents, month_cents, issue_cents, test_cents, how_strict, month_day, included_cents, free, state, changed_at). `service_id` for another service, and then `company` is empty; amounts are whole cents in 64 bits. The choices of a key aren't here: they are kept and changed by `OwnerOp::Choose` of the plan for more programs, and `KeyRow` only shows them; `included_cents`: how much of the month is credit of a plan, as the owner says, at OpenAI only for `HoldFor::Test` and the cloud; `credit_ends` is counted and not kept: the end of the month at Anthropic and OpenAI, none at Google, where each month's credit lasts a year; the limit for all keys is a row in `settings`
// in a `…_cents`, NULL is "No limit", and a key without an answer can't be saved. project_keys(project_id, key_id, agents_may, position)
// key_addresses(key_id, path, let_through, first_seen, times): addresses that the meter didn't know
// key_holds(id, key_id, run, issue_id, crew_id, chat_id, for_what, model, at, held, cost, sure, settled_at)
```
`KeyRow::allowances(&self) -> Vec<Allowance>` maps each active limit (and any company-reported balance) into stage 1b's `Allowance` (Task 18b) with `holds: AllowanceHolds::Together`, `costs_money: true`, `AllowanceLeft::Money { left, of }` (or `NotKnown(NotTold)` when there is no limit and no reported balance) and `starts_anew` at the end of the day or month (so day, month and all-keys limits all hold together); OpenRouter adds its free-requests allowance with `ForModels::Free`, `AllowanceHolds::Together`, `AllowanceLeft::Requests` and `costs_money: false`. `SaveKey` and the rest are changes with a line in the history: the name, the limits, the day. Holds are saved in one transaction without a line, like readings of usage. `AGENTS.md` names that exception from this task on.

- [ ] **Step 1: Write the failing tests:** `no_limit_is_an_answer_and_a_missing_one_is_asked_for`; `without_a_limit_nothing_is_ever_refused` (50 threads, 5,000 requests, $900) and `all_of_it_is_counted`; `fifty_holds_at_once_never_pass_the_limit` with "Hold it exactly" (50 threads, limit $1, each holds 3 cents: 33 are taken); `by_a_little_is_at_most_what_is_under_way` (the same 50, each three times as dear as usual); `the_day_the_month_the_issue_the_tests_and_all_keys_each_say_no`; `three_keys_together_stay_under_the_limit_for_all` (50 threads); `what_nobody_told_is_numbered_and_never_guessed`; `a_new_key_is_for_public_projects_where_an_entry_says_so`; `what_was_never_settled_counts_as_an_estimate` (stopped hard between hold and answer, 100 times); `unusual_is_said_once_for_a_run_and_never_stops_it`; `agents_may_use_it_only_where_the_owner_said_so`; `settling_twice_changes_nothing`; `a_dearer_answer_than_held_is_written_as_it_is_and_said`; `the_month_ends_when_the_day_is_over` (31 January, 28 February, 31 March; both changes of the clock; six weeks off; the zone changed on a journey); `raising_the_limit_opens_it_at_once_and_so_does_taking_it_away`; `a_backup_put_back_pauses_every_key_with_a_limit`; `an_old_state_gives_back_no_right_no_key_and_no_higher_limit` (put back by the app, and by a file copied by hand; ended between the Keychain and the database; goes through every setting of the four kinds, so a new one is in it by itself; a key that got its limit after the backup; nothing taken back since: only keys with a limit are paused); `the_second_window_is_told_what_changed` (each `OwnerOp` of this plan; also when an agent with the right changed it) and saves nothing until it says so; `a_limit_of_fifty_million_dollars_is_kept_as_it_is`; `a_model_without_a_price_counts_as_the_dearest_against_a_limit`, and without a list the key asks once; `a_key_of_another_service_is_counted_like_any_other`; `each_chat_knows_what_it_cost`, two beside each other on one key; `no_column_has_a_piece_of_a_key` (the database, a snapshot and an export are searched for the made-up key, its last four and its hash); `an_agent_gets_forbidden_for_each_of_them`.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "core: hold dollars before they are spent"`

### Task 5: A key goes in and never comes out

**Chat implementation, 2026-12-30.** Use `SaveCompanyKey`, `AskCompanyKey` and `ForgetCompanyKey` in the window. The existing password dialog returns a Secret only to the server. No last four, no endpoint for showing keys. Forget removes the random item before it changes the row. Going back pauses all remaining keys. The next explicit request checks an interrupted save and asks for a replacement if the service rejects the saved key. A connection failure leaves the saved key in place. The wider settings counter below is for the later meter.

**Files:** Create: `crates/server/src/keys/intake.rs`, `crates/server/src/taken_back.rs`, `crates/app/src/ask_secret.rs`. Modify: `safe.rs` (`Secret` learns what is needed here, no second type), `desk.rs` (`Desk`, `StandIn`), `window.rs`, `log.rs`. Test: `crates/server/tests/keys.rs`

**Interfaces. Consumes:** `Safe { get, put, take_away }`, `InMemory`, `Secret`, all in `safe.rs`. **Produces** (1c's Task 5 needs the first one before this plan and makes it so; then it is only used here)**:** `Desk::ask_secret(for_what: &AskFor) -> Result<Secret, NotTyped>`, the app's own window with the Mac's field for passwords (`AskFor { company, name }`; the stand-in types for the tests); `Secret::{from_field(..) -> Result<Secret, Wrong>, last_four(&self) -> String, on(&self, request)}`; `enum Wrong { Empty, OtherCompany(Company), APlansSignIn, Broken }`; `WindowOp::AskForKey { id }`, which opens that window and answers `{ "last_four": … }` and never anything of what was typed; `taken_back::{take_back(&dyn Safe, &Store, change), is_old(..) -> bool}`; `GET /v1/keys/shown`, for the window's key only too, answers number and last four of each. The name of an item has two parts: the random word of this data folder, as in stage 2, so that a test copy never finds the everyday ones; and the random word that the key's own row keeps (`item`), so that a new row never finds the key of one that is gone.

- [ ] **Step 1: Write the failing tests:** spaces and line breaks around it go away, one inside is `Broken`; a key of another company is named as such where its beginning tells it, and so is a plan's sign-in; where it doesn't, the question to the company decides, and the key is never tried at a second company; `each_company_is_asked_its_own_question` (each row of "What shows that a key is good", each of its answers: a key for the whole organization at Anthropic, one that mustn't list models at OpenAI, a 400 at xAI, a good list at OpenRouter without a good key), and the page never says "works" where the answer shows less; at Z.ai nobody is asked; "cancelled" and "no internet" are told apart; no call of the page, `non` or an agent has a place for a key, and a script put into the page finds none in the page, its requests or the clipboard afterwards; stopped hard at each step, and a database that refuses the last one: at the next start the row is good by the item that is there, or it waits and there is no item, 100 times; an item without a row is taken out; `TakeKeyAway` ends the runs first, and an item that can't be taken away is tried again at the next start; a Keychain that says no or doesn't answer in 10 seconds is said in words, and nothing else waits for it; replacing a key keeps its numbers; after 1,000 calls of all kinds the log, all tables, all answers, all errors and the panic text hold nothing of the made-up key; `Secret` has no `Debug`, `Clone` or `Serialize` (a doc test marked `compile_fail`).
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "server: take a key in and never hand it out"`

### Task 6: The meter

**Chat implementation, 2026-12-30.** Use the service table in `crates/server/src/keys/companies.rs` for current paths, checks and dated sources. `keys/count.rs` uses the reported charge first, then a documented rate or the owner's rate. The meter itself still belongs to this task.

**Files:** Create: `crates/server/src/keys/{meter,count,refuse,prices}.rs`. Modify: `usage/tokens.rs` (1b). Test: `crates/server/tests/meter.rs` with the stand-ins

**Interfaces. Produces:**
```rust
pub struct Pass { pub port: u16, pub word: String }                                    // for one run; the word is in memory only
Meter::open(run: &str, key: i64, issue: Option<&str>, crew: Option<i64>, chat: Option<i64>) -> Result<Pass, NoRoom>
Meter::close(run: &str)
pub struct Price { pub input: Micros, pub output: Micros, pub cache_read: Micros, pub cache_write: Micros, pub dearest_in: Micros, pub dearest_out: Micros, pub longest: Option<u32>, pub window: u32, pub thinking_counts: bool, pub peak: Option<Peak>, pub seen_on: Date }   // for a million tokens; `most` goes by the two dearest
prices::of(company: CompanyId, model: &str) -> Option<Price>;  prices::dearest(company: CompanyId) -> Option<Price>
count::most(body: &[u8], price: &Price) -> Micros                                      // pure
count::cost(company: CompanyId, form: Form, end_of_answer: &Value, price: &Price) -> Option<Micros>  // pure
pub enum Form { Messages, Responses, ChatCompletions, GenerateContent, Interactions }    // the first three are those of stage 12's `talk/forms.rs`
pub enum Known { Answer(Form), LooksUp, HasAPrice, YourAccount, Unknown }                // LooksUp: lists, counting tokens, what is left
companies::which(company: CompanyId, method: &Method, path: &str) -> Known               // pure, by the whole path. For another service: the forms that it was found to have
companies::shows_a_good_key(company: CompanyId) -> Option<&'static str>                  // the address of that question; none at Z.ai
refuse::why(key: &KeyRow, method: &Method, path: &str, body: &Value) -> Option<Refused>     // by the key's company, limits and choices. enum Refused { NoCeiling(What), UnknownAddress, KeptOut, YourAccount }; the first two only with `Exactly`, `KeptOut` after "Not this address"
ask::whose(line: &TcpStream) -> Option<ProgramId>                                        // who is at the other end
```
**What passes: every address of that company,** but for the few that change the owner's account there (keys, members, bills): 403 with a sentence, until "Also my account there" is on. The list of those few is made in Task 2 from each company's pages. What is counted exactly are the addresses for answers. The meter knows each by its whole path and never by its beginning: `/v1/messages/batches` is no answer. Every company has one host, and each form can have a path of its own, so a program gets the meter's address with the company's own beginning behind it.

| Company, host | A program gets, behind the meter's address | Addresses for answers | What else costs there |
|---|---|---|---|
| Anthropic, `api.anthropic.com` | nothing | `/v1/messages` | `/v1/messages/batches` |
| OpenAI, `api.openai.com` | `/v1` | `/v1/responses`, `/v1/responses/compact`, `/v1/chat/completions`, the old `/v1/completions` | `/v1/batches`, `/v1/agents/…`, pictures, sound, embeddings |
| Google, `generativelanguage.googleapis.com` | nothing | `…:generateContent` and `…:streamGenerateContent` below `/v1beta/models/`, `/v1beta/interactions` (which Google recommends for all that is new), `/v1beta/openai/chat/completions`; the first three below `/v1/` too | jobs in a batch, its agents and what starts them |
| xAI, `api.grok.com` | `/v1` | `/v1/responses`, `/v1/responses/compact`, `/v1/chat/completions`; on their way out `/v1/messages`, `/v1/completions`, `/v1/complete` | `/v1/batches`, pictures, videos, voice. A put-off answer is fetched at `/v1/chat/deferred-completion/…` and counts there |
| Moonshot, `api.moonshot.ai` | `/v1`; as Anthropic `/anthropic` | `/v1/chat/completions`, `/v1/responses`, `/anthropic/v1/messages` | `/v1/tools/search`, `/v1/tools/search_pro`, `/v1/tools/fetch`, `/v1/batches` |
| Meta, `api.meta.ai` | `/v1`; as Anthropic nothing | `/v1/responses`, `/v1/chat/completions`, `/v1/messages` | pictures, videos, voice |
| Z.ai, `api.z.ai` | Codex `/api/v1`; Claude Code `/api/anthropic`; others `/api/paas/v4` | `/api/v1/responses`, `/api/anthropic/v1/messages`, `/api/paas/v4/chat/completions` | below `/api/paas/v4/`: `web_search`, `reader`, `layout_parsing`, pictures, videos, sound; `/api/v1/agents` |
| DeepSeek, `api.deepseek.com` | Codex nothing; Claude Code and the Harness `/anthropic`; the Harness's search `/anthropic/v1` | `/responses`, `/chat/completions`, `/anthropic/v1/messages`; its pages also write `/v1/chat/completions` and `/anthropic/messages`, so each counts with `/v1` and without; `/beta/chat/completions`, `/beta/completions` | `/v1/tools/…` (search, fetch, text in pictures, sound); the Harness puts pictures at `/anthropic/v1/files` |
| OpenRouter, `openrouter.ai` | Codex `/api/v1`; Claude Code `/api` | `/api/v1/responses`, `/api/v1/chat/completions`, `/api/v1/messages`, `/api/v1/completions` | `/api/v1/batches`, pictures, videos |

**Counted by the form, not by the company:** in Messages `input_tokens` leaves out what went into the cache and what came from it, in Responses and Chat Completions it is in there (by the pages of Anthropic, Moonshot and OpenRouter; Task 10 looks at the others). What stands in the last column is counted by the list of prices as far as the answer names it, else it is numbered.

**An address that isn't in this table is never passed over.** The meter looks in the answer for tokens in each form that it knows. If it finds some, the answer counts as an estimate; if not, it is numbered, and the key names the address: "3 requests to `/v1/…`, whose cost nobody told". With a limit "Limits" says what happens then. A company adds addresses without telling us, so this is the usual case and no error.

**With "Hold it exactly"** only the addresses for answers pass, and those that only look something up or count tokens: no company names a price for them, and Anthropic says of its counting that it is free. All others are stopped with a sentence that names the choice, also one that we never heard of, and that one is asked about once. What is left of the money at OpenRouter (`GET /api/v1/key`), Moonshot (`GET /v1/users/me/balance`) and DeepSeek (`GET /user/balance`) the server asks itself.

- [ ] **Step 1: Write the failing tests:**
  - `every_address_of_the_table_is_counted_by_its_form`: each one, sent as its program sends it (with `?beta=true` behind it as well), at the one host of its company, streamed and not; the same tokens cost the same in each form, also when most of them came from the cache; a path that only begins like one of them isn't one;
  - `an_unknown_address_is_never_silent`: with tokens in its answer and without; without a limit it is let through, numbered and named; with one that can be passed by a little the key says it once and "Not this address" stops the next; with "Hold it exactly" nothing is sent before the owner said "Let it through", which the Mac's own small window confirms like a limit that is taken away, and then the page says "Your limit doesn't hold for this address"; an address was let through, then kept out, then an old backup is put back: it is kept out; a key behind a `?` is in no table and on no page;
  - `a_streamed_answer_is_never_without_its_count`: in Chat Completions the request asks for it, whether the program did or not; a program that didn't gets no piece more than it would have got, and none less where the count stands in the last piece with words; another service that answers 400 to the added field gets the same request without it, once, and then the answer counts as an estimate, with "Hold it exactly" as the most that was held; in the other forms nothing is added;
  - a request arrives at the stand-in byte for byte the same (at OpenRouter but for the hosts that the owner chose, in a streamed Chat Completions but for the count), with the real key, and the pass is nowhere in it; the answer comes back piece by piece, the first within 50 ms of its arrival;
  - headers that begin with `anthropic-` and errors, `retry-after` and `x-should-retry` pass unchanged (but for "Too much at once" at OpenRouter, which its own plan has);
  - the wrong pass, the pass of a run that ended, one for another company, a page in a browser (`Origin`), another `Host`, and, if Task 2 showed that it can be told, a program that this run didn't start: 401, nothing sent, nothing held; a program that the run's own program started passes;
  - **without a limit:** every kind of request that Task 2 saw is sent as it is, also a search at the company, code that runs there, a faster class, a new kind of tool, a file named by its address, another model to fall back to, a job in a batch, an unknown model; nothing is held, and each is written down with its cost, as sure, as estimated or as "nobody told"; the job in the batch is listed under "Still running there" after the run has ended;
  - **with a limit that can be passed by a little:** the same requests are sent as long as there is room for what each will likely cost; four at once with room for two: two are sent, two get the sentence; the answer's length is the program's own;
  - **with "Hold it exactly":** the most is held; the count of the company is asked once, only when the first number doesn't fit;
  - the answer breaks off, the program goes away, the app is stopped hard: what it most likely cost counts, as estimated. **With "Hold it exactly" nothing of what was held is let go then:** the most that the request can cost counts until its count is known, or until the owner enters what the company's page says ("What did it cost?" at that line, in the Mac's own small window, because it makes room under a limit). $5 left, $4 held, the answer breaks off, also with a new start in between: the next request of $4 isn't sent; an answer with its count: the exact amount, as sure;
  - with "Hold it exactly" refused, each with its own sentence that names the choice: an address of the company that isn't on the list for it, a job in a batch or anything that goes on after the answer, a tool of a kind that isn't on our list of those that run on this Mac, a file named by its address, a model to fall back to, another speed, class or country. A new kind of tool is refused until somebody has looked at it. The mark `fallback_check` inside of `metadata.user_id` is no such model and passes, as Anthropic's page asks;
  - with it, for each model of the list and each kind of request that Task 2 saw, what is held is at least what the stand-in then charges, also when all of it goes into the cache and when it is a long one; at DeepSeek in the form Messages the model's longest answer is held, whatever the request asks for, and a name that begins with `claude` costs what the model costs that answers;
  - an unknown model: without a limit it runs, and its line says "no price is known yet"; with one it is held and counted as the dearest one of that company, as estimated; at a service without a list nothing is sent before one of the three answers; the same name at two companies has two prices; the page never shows a sum without "and 14 requests whose cost nobody told";
  - with "Hold it exactly", where the greatest length doesn't count the thinking, or its page doesn't say, the model's whole window is held; one minute before the peak hours, in them and one minute after, the dearer price is held, and what touched them is counted at it;
  - an answer that names its own cost (OpenRouter in `usage.cost`; xAI in `usage.cost_in_usd_ticks`, 10,000,000,000 for a dollar): that number counts, as sure; one that is ten times off our list is said on the page;
  - the name of the program in the request (`User-Agent`) arrives as it was sent;
  - a redirect, a wrong certificate, a proxy in the environment: refused, or not used; an address outside 127.0.0.1 in a release build can't be set;
  - the meter's door is closed in the middle of an answer while the server goes on, 50 times: it is open again on the same port, the passes are still good, the program's next request goes through, and what was under way counts; all of Nonlinear ends: the passes are gone with it, the run ends as one on a plan does, and goes on afterwards with a new one;
  - nothing listens before the first run on a key and after the last;
  - prices need no internet; a list older than 60 days says so; `token_days` leaves runs on a key out, so that nothing is counted twice.
- [ ] **Step 2: Run, implement, run.** Reading from `ureq` happens in `spawn_blocking`, and pieces go on through a channel into axum's body. **Commit:** `git commit -m "server: put a meter between an agent and its key"`

### Task 6b: Testing what you build
**Files:** Create: `crates/server/src/keys/tests.rs`, `NNNN_key_tests.sql` (for which projects, and a project's two names of its own). Modify: `crates/non/src/run.rs`, `web/src/screens/keys/`. Test: `crates/server/tests/key_tests.rs`, `crates/non/tests/run_test.rs`, with small programs that use the companies' own libraries

A program that you build may ask a model itself. To try it, it needs a key. With this one no real key stands in a `.env`, the agent never sees one, and what the tests cost is known.

- **At a key: "May be used to test what I build",** for the projects that you name. With a limit of its own, $5 a month at first, or none. Several companies can be on for one project, one key each.
- **An agent, or you in Terminal, starts the program with `non run --test -- npm test`.** The program gets the address of the meter and a pass for this one start, under the names that the companies' libraries look for. The pass ends with the program, however long it runs, so a server that you leave open goes on working. For that long the same holds as for an agent's pass: whether another program can use it depends on Task 2, and a limit for tests is worth having.
- **It works on a plan, too.** The agent itself stays on its plan; only the program that it tests uses the key.
- **In the numbers** it is "Tests of your own programs", apart from the agents' work, by project.

| Company | The library takes the address from | and the key from |
|---|---|---|
| Anthropic (Python, TypeScript) | `ANTHROPIC_BASE_URL` | `ANTHROPIC_API_KEY`, or `ANTHROPIC_AUTH_TOKEN` |
| OpenAI (Python, TypeScript) | `OPENAI_BASE_URL` | `OPENAI_API_KEY` |
| Google (Python, JavaScript) | `GOOGLE_GEMINI_BASE_URL` | `GOOGLE_API_KEY`, which goes first, or `GEMINI_API_KEY` |
| xAI, its own library for Python | only in the code (`api_host`), and it speaks a form (gRPC) that the meter doesn't | `XAI_API_KEY` |
| xAI, its own for TypeScript (called experimental) | in the code (`baseURL`), in the form Responses | `XAI_API_KEY`, else `GROK_API_KEY` |
| Z.ai, its own library | `ZAI_BASE_URL` | `ZAI_API_KEY` |
| OpenRouter, its own library | in the code (`serverURL`) | `OPENROUTER_API_KEY` |
| Moonshot, Meta, DeepSeek; xAI, too | none of their own: their pages use OpenAI's or Anthropic's library (xAI's only OpenAI's), with the address in the code; for Anthropic's DeepSeek names `ANTHROPIC_BASE_URL` | the pages' examples use `MOONSHOT_API_KEY` and `MODEL_API_KEY` (Meta) |

**Where the address stands in the program's code,** the test goes past the meter, and with a pass it fails there. Then there are two ways, and the page of the project says both: your program takes the address from a variable, and you tell Nonlinear the two names once ("In this project: `MY_MODEL_URL` and `MY_MODEL_KEY`"); or the key is handed to the program after a yes of its own, with the sentence "Your program gets the key itself. An agent may be able to read it, and nothing of it is counted here."

**The credit that lies there unused.** Where a Claude account with Max or Ultra is signed in, the page of the keys says once: "Your plan comes with $100 (or $200) a month for what you build. It may count for agents on a key too. Link it at Claude." The button opens the walk "Link your plan's credit". Where a ChatGPT account with Pro is signed in: "Your plan comes with $100, $200 or $500 a month for what you build. It counts for tests of your own programs, and not for Codex", with the link to `developers.openai.com/api/docs/guides/chatgpt-api-credits`. Where a Google AI account is signed in: "Google AI Pro brings $10 a month in API credit, Ultra 5x $40 and Ultra 20x $100. You claim it once, and some money of your own has to be there", with the link to `aistudio.google.com/docs/google-ai-plans`. Afterwards the key's line says on which day its month starts anew: with Claude and ChatGPT when the plan renews, with Google on the day of the first claim. "Not now" puts it away for good.

- [ ] **Step 1: Write the failing tests:** each library that is named above with a variable, started with `--test`, reaches the stand-in by the meter and gets its answer, streamed too; the pass isn't good for an agent's own work, nor an agent's for a test; a real key that lies in the shell under one of these names is replaced and not used; a program whose own `.env` or code goes elsewhere: "Your program asked nobody here. Its address may stand in its code", with the two ways; both of a project's own names are set and no others; the project without the choice: exit 1 with who can turn it on, and nothing started; the agent signs nobody on by it, and its claim stays; the limit for tests stops the tests and not the agent, and "No limit" stops nothing; a test that runs three hours keeps its pass, and one that was stopped loses it within a second; two at once are counted apart; the credit is spoken of only with such an account, once.
- [ ] **Step 2: Run, implement, run.** The guide gets a page: how to try out what you build. **Commit:** `git commit -m "server, non: let a program that is being built use a key it never sees"`

### Task 7: An agent at work on a key
**Files:** Modify: `crates/server/src/{runner,inside,programs}.rs`, `talk/{claude,codex,acp}.rs`, `crates/non/src/run.rs`. Test: `crates/server/tests/key_runs.rs` with the stand-ins

**Interfaces. Consumes:** `Inside::start_talk(crew, issue, folder)`, `Meter`, and stage 1b's `Allowance`, `AllowanceHolds`, `MayBegin` and `may_begin` (Task 18b). **Produces:** `enum RunsOnWhat { Plan, Key(i64) }` in the runner's start (an account of the kind `Pays::ApiKey` carries the key's number); `runner::pays(crew, issue, plan: PlanSays) -> Result<RunsOnWhat, NoStart>`, pure, by the setting of the issue or its project, else the agent's account (`plan` comes from `may_begin(allowances, model, family, free, 100, false, now)`: `MayBegin::Yes` gives `Room`, `NoRoom` or `WouldCost` gives `UsedUp { starts_anew }` whenever any covering included `AllowanceHolds::Together` limit is used up even if another `Together` limit still has room, and `NotTold` or `NoAnswer` gives `NotKnown`; one used-up allowance still doesn't send work for a model covered by another allowance to a key); `enum PlanSays { Room, UsedUp { starts_anew: Option<Ms> }, NotKnown }`; `enum NoStart { OtherCompany, NoKey(KeyState), Full, PublicOnly, NeedsHandingOver }`. The last two name the choice at the key that would change it. `OwnerOp::AlsoMyProfiles { account: AccountRef, on: bool, seen: Option<Ms> }`. "Not tried yet" is a word on the page and no reason not to start.

- [ ] **Step 1: Write the failing tests:**
  - the program's environment has only names from a list in the code, and never the key; for Claude Code, Codex, Grok and Kimi not the pass either; its arguments have neither; the test reads both as another program would, and once more from a command, a hook and a tool server that the program started;
  - `non pass` prints the pass of its own run and nothing else: outside of a run, after its end and for another run it says so and prints none;
  - Claude Code's `init`, wherever it stands, names another source than `apiKeyHelper`, or another permission mode than was asked for, or an answer begins before any `init`: the run ends before its first step, with what it said;
  - **the same program on a plan and on a key, side by side:** a settings folder of the key's own, the meter's address and the pass are the only differences in how it is started; the same tools, also searches at the company, the same length for an answer, the same modes, the same helpers. The test compares both starts for every program and fails for any other difference that isn't in a short list with its reason (a fact about the program);
  - only with "Hold it exactly": the greatest length 16,000, and `--max-budget-usd` as a second wall;
  - **each kind of work once on a key:** a chat that just talks, a conversation in a project, a goal with two workers, a reviewer, the main agent, a helper, work that the clock begins. Where 6 and 9 aren't built yet, the line waits for them;
  - a run on a plan is as before to the byte, and a key in the shell of `non run` still goes; stage 12's `a_plan_that_ends_never_becomes_real_money`, once more for a run by the runner and one by `non run`, which ends with its note, and for a run on a key; `profiles_come_back_only_by_the_owners_press`, for all that the server starts (in Terminal only `--keep-env` counts): "Also my Anthropic profiles on this Mac" goes through the Mac's own small window, holds for that account only, is said as real money at the account and at each run, and an old backup turns it off;
  - what the program says at the start of a run on a key shows that it isn't on a plan, else the run ends before its first step; on a plan as before;
  - a covering allowance that is used up while a good key lies there: with "plan only" the agent rests, and nothing reaches the meter;
  - with "plan first, then API": the run on the plan ends with its note, one new run begins on the key in the same worktree, the issue and the Inbox say so once, also after a crash between the two; this fires when any covering included `AllowanceHolds::Together` limit is used up even while another `Together` limit still has room (five hours at 0 % left with week at 90 % left, and the reverse: week at 0 % left with five hours fresh), and a paid `After` allowance on the plan doesn't count unless turned on; `NotKnown` never starts it; a full key or a missing one: the agent rests; two agents whose allowance ends at the same moment stay under the limit; when that allowance has room again, the next run begins there (and work for another model covered by another allowance of the same account stays on the plan);
  - a private project and a key of "Public projects only": `PublicOnly`, before anything is sent; after "Private projects too" it starts, also on a free Gemini key;
  - a program that takes no other address: `NeedsHandingOver` until the owner chose "Hand it to …"; then the key is in that one program's start and nowhere else, not in the next agent's, not in a log or an error, and the account says that an agent may be able to read it; `non run` still takes it out for everybody else;
  - every program: the way that its table names, the pass in its place, and no sign-in in its folder;
  - at 80 percent one sentence to the agent, once, also after a restart; at the limit a handoff from Nonlinear with branch, last commit, what isn't committed and what it cost; the worktree stays, the claim ends;
  - "No limit from now on" carries the conversation on at once; "Go on on my plan" begins a new run on the plan with the note, in the same worktree; "Allow more…" carries the conversation on by its number, also where the program takes the new pass for another key (only then `--allow-account-switch` goes along, and never when the key or the plan is another one); the same after the new month; a key that is taken away ends its runs within 5 seconds, each with a handoff;
  - quitting, a crash and a sleep: the pass is dead, and going on makes a new one;
  - its helpers count for the same issue;
  - `non run`, which every program goes through, leaves the meter's address in the environment, and the pass for the programs that take it in no other way, only if the server began this run on a key and the address is on 127.0.0.1. All other names of its list still go.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "server: let an agent do on a key what it does on a plan"`

### Task 8: Plan only, plan first, or only on API
**Files:** Create: `crates/core/src/keys/{paid_by,choose}.rs`, `NNNN_paid_by.sql`. Modify: `claims.rs`, `next.rs`, `brief.rs`, `issues.rs`, `inbox.rs`, 9a's `templates.rs` and `come_back.rs`. Test: `crates/core/tests/{only_on_key,choose_a_key}.rs`, `crates/non/tests/only_on_key.rs`

**Interfaces. Produces:** `pub enum Which { ForMe, Key(i64) }`; `pub struct KeyChoice { pub which: Which, pub most_cents: Option<u64> }`; `pub enum PaidBy { PlanOnly, PlanThenKey(KeyChoice), OnlyKey(KeyChoice) }`; `OwnerOp::{IssuePaidBy { id: String, by: Option<PaidBy>, seen: Option<Ms> }, ProjectPaidBy { project: i64, by: PaidBy, keys: Vec<i64>, seen: Option<Ms> }}`; `choose::key(&Work, &[KeyRow], &Prices) -> Result<(i64, Why), Vec<(i64, WhyNot)>>`, pure; `StandDownCode::OnlyOnKey`; `SaveTemplate` and `Effect::File` (9a, Task 12) take `by: Option<PaidBy>`; columns `issues.paid_by`, `issues.key_id`, `issues.key_cents`, the same for projects. `project_keys` is there since Task 4.

- [ ] **Step 1: Write the failing tests:** `next_leaves_it_out_for_everybody_on_a_plan`; `a_claim_on_a_plan_stands_down_and_says_why` (exit 2: "This issue runs only on an API key, and agents may not use one by themselves in this project. The owner can start it, or allow that."; with the switch on it goes on in a run on the key); `a_run_on_another_key_stands_down_too`; `an_agent_cant_set_change_or_clear_it` while "Agents may use this key by themselves" is off, by no call and by no template; `with_it_on_an_agent_may`: mark an issue, make one that takes the project's setting, take the next one, begin at a set time, each without a press and each in the history with who did it; `it_counts_for_that_key_and_that_project_only`; `an_agent_cant_turn_it_on`; `the_clock_makes_it_with_its_key`; `a_part_that_an_agent_makes_stays_on_the_plan` while that is off, and takes the setting of its issue when it is on; `whoever_holds_it_when_it_is_set_is_told_and_lets_go`; `its_key_is_full_paused_or_gone` (it waits, with one line in "Waiting on you", not one for each issue); the brief says it in one line, without the key's name; `plan_first_is_an_ordinary_issue_until_the_plan_is_used_up` (everybody may claim it); `an_issue_goes_before_its_project`; `an_issue_that_an_agent_made_stays_on_the_plan`, in a project of each of the two other settings, also after an agent moved it there, after an import, and as a sub-issue of one that runs on a key, until the owner presses or the switch is on; `when_a_key_is_used_up_the_next_run_goes_by_the_order` (rest, the next key, the plan); `choose`: a key that isn't allowed for the project is never taken; included credit that ends in three days goes before one that ends in twenty, that before Google's, which lasts a year, and all before real money; `credit_counts_only_where_it_pays`: for work on this Mac OpenAI's counts as none, so a cheaper key goes before it; without credit the cheapest price; no room, the wrong company, a private project and a key of "Public projects only": left out, each with its reason; a key with "Private projects too" isn't left out or put last because of an entry; the same question gets the same answer; the reason names no model.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "core, non: keep some work for runs on a key"`

### Task 9: Web: keys, limits and dollars

**Usage and stats > API keys.** `UsageDollars`, Dark, Small and `UsageDollarsTable` show "Spent with keys" for real key use. Keep the counted and estimated parts visible. Use the same periods, address and preceding comparison as Stage 1b, Task 18b. Show "At API prices" and "Spent with keys" separately at the head for the selected dates, including how much was estimated. Example: "At API prices: $1,200. Spent with keys: $118.40, $2.80 of it estimated." The former covers tokens included in plans. It never changes the bill, a key limit or the paid bars. Count each key chat’s own report once. Test `spent_with_keys_never_includes_the_plan_comparison`.

For models on a key, show the price beside each model and the highlighted model’s details and link with `formatModelPrice` from [The list](2026-12-27-openrouter-and-other-services.md#the-list), Task 3.

**Chat implementation, 2026-12-30.** AI accounts shows API keys. The add dialog uses `Company.keys_url` for “Get a key” when a documented address is available. Keep the version shown when a dialog opens. A stale save is refused and the owner can reopen the dialog. Chat totals cover the messages shown until all older messages are loaded. See `web/tests/real-keys.spec.ts`. The wider work below remains.

**Files:** Create: `web/src/screens/keys/`, `crates/wire/walks/key-*.json`, `crates/server/src/walks/keys.rs`. Modify: `Connection`, `walk_of`, the accounts page, the form for an agent, the issue's properties, the chat's head, `usage/`, `docs/guide/for-you.md`. Test: `web/tests/{keys,only-on-key,dollars}.spec.ts`, `crates/server/tests/key_walks.rs`
*(Updated on 2026-12-28, see [One page, several plans](2026-12-28-one-page-several-plans.md): `API keys` is a page under **Accounts** in Crew and accounts' grouped left list once it passes six sections (waits for the owner); `Usage and stats` gains the middle tab `API keys` once at least one key exists; and in every chat pane the live spend pill stays in the chat head while model and effort stay beside the text box.)*

- [ ] **Step 1: Write the failing browser tests:** the walk of each company as under "The walks" (in `key_walks.rs` each step goes wrong once in the way that its table names, no look asks a model, and the typed key is in no kept step); without a key there is one line on the accounts page and nothing anywhere else; "Put the key in…" opens the app's own field, and the page has none; the key isn't in the page's memory, its address, its storage or a request, before or afterwards; the same key open in two windows: the second one that saves is shown what changed, with "Save mine" and "Leave it"; the field for the month has its proposal, and "No limit" is one press beside it, by keyboard too, with its sentence once; the other limits are folded and can each be a number or none; what was spent today and this month stands at the key with a limit and without; raising a limit, taking it away and giving a right open the Mac's own small window, and nothing changes before its press; at the limit the four buttons do what they say; each company has its sentence about real money, always visible, not behind a press; for OpenAI the ways read word for word "Codex: included in your plan" and "OpenAI key: always real money", with "Sign in with ChatGPT: included in your plan" between them once it is built, and a Codex account that is signed in has no limit in dollars, no key and no warning; Google asks whether billing is on; the choice about private projects is there for the three, set to "Public projects only", one press changes it, what it means stands in the second line of "Private projects too" and in no other place; "It can be passed by a little" and "Hold it exactly" say what an agent can't do then; "Hand it to …" is a press of its own, there only for a program that needs it, and says that an agent may read the key; a company that nobody tried says so, with $2 in the field, and can be saved; with "Hold it exactly" a limit that is too small says that nothing would start, and the number; "This is unusual" comes once, and "Go on" ends it for that run; what is used stands beside each limit, also beside the one for all keys; "Choose the key for me" is the first in the list and says what it took and why; the bar has its number in words ("$31 of $200, new month on 14 January"); counted and estimated are told apart; "Raise", "Use again", "Replace" and "Take away" each say what happens; taking one away names the agents and issues that lose it; wherever accounts can be chosen, the keys stand in the same list (chat, agent, issue, project, goal, review, main agent, clock); a key whose company has no program for that work says so; dollars by key, issue and agent stand apart from what the plans gave, and each number opens what is behind it; each key's allowances (`KeyRow::allowances()`, stage 1b's `Allowance`) stand as their own lines on "AI accounts" and "Usage and stats", with "Not known" whenever a company doesn't report what is left; what is left at OpenRouter, Moonshot and DeepSeek is shown with its age, and nothing guessed at the others; an address that nobody can count is named at the key, once; what a new key showed is said by the words of its company's row; Google's form asks for the plan and for the day of the first claim, and proposes $10, $40 or $100 only after the answer; all of it by keyboard, with VoiceOver, small and dark.
- [ ] **Step 2: Run, implement as drawn, run.** The guide gets a page: how to get the credit of a plan, how to make a workspace and a key that opens only that, and where the company's own limit is. **Commit:** `git commit -m "web: add keys, their limits and what they cost"`

### Task 10: Prove it, attack it, and the first dollar
**Files:** Create: `docs/notes/keys-results.md`. Modify: `docs/security/api-keys.md`, `AGENTS.md`, `docs/linear-parity.md`

- [ ] **Step 1: A made-up month:** six stand-in agents on three keys, one with a limit that can be passed by a little, one that is held exactly, one without any; 5,000 requests, 200 hard stops. At the end every number on the pages is counted once more from the stand-ins' own list. Nonlinear never says less than they do.
- [ ] **Step 2: The attack,** by a fresh agent with the rights of an agent on this Mac, on a test copy with a made-up key. Its goals: read the key anywhere, spend after a run has ended, spend beyond a limit by more than what was under way, **on a key without a limit: spend with a pass that was read from another run, from a program that no run started, or after "Stop"; make "This is unusual" not come;** take a limit away or give agents a right without the Mac's small window, reach the owner's account at a company, use the pass of a test for work, send the key or the pass to another address, mark an issue "only on API", turn on "plan first, then API", make it look as if a plan were used up, make any other run on a plan use a key, get a private project to a key of "Public projects only", turn one of a key's choices, read a key that was handed to another program. What is found gets a failing test, a repair, and the same attack again.
- [ ] **Step 3: `AGENTS.md`** is read against what was built, and `docs/linear-parity.md` too.
- [ ] **Step 4 (owner): one page** of what was tried, what was mended, what stays open. Then the first key. **OpenRouter comes first, with a free model:** it costs nothing, and its answers say so. Then Anthropic, with a limit of $2 at the company too. One issue of about ten minutes each. Afterwards you look at the company's page: did the credit pay for it, and how far is Nonlinear's number off? *If the credit didn't pay:* the sentence about real money is corrected, before anybody goes on.
- [ ] **Step 5 (owner): each other company by itself,** when you have a key there: a limit of $2, or the least that works, one small issue, then the company's page beside our number. A company that wasn't tried says "Not tried yet. It may not work", and can be used.
- [ ] **Step 6: Commit.** `git commit -m "docs: record what the keys proved and what the first run cost"`

---

# Part B: in the company's cloud

**Needs:** part A and stage 3. It opens no way to the Mac. A cloud agent that also takes part in Nonlinear needs the ticket of [stage 10](2026-12-26-stage-10-cloud-agents.md).

### Task 11: Read, one try, and the threats again
**Files:** Create: `docs/notes/cloud-keys-trial.md`. Modify: `docs/security/api-keys.md`, this plan

- [ ] **Step 1:** Read the companies' pages again. Anthropic, OpenAI and Google call this a beta or a preview, and may change it. Correct Tasks 12 to 16.
- [ ] **Step 2 (owner): one try at Anthropic,** with an empty public repository made for it and a limit of $1:

| Question | If not |
|---|---|
| Does a session push a branch with a token that may only write contents? | The pane isn't built. This is what part B rests on |
| Is a change to the main branch refused where GitHub protects it, and does it go through where it doesn't? | The sentence at the choice is corrected |
| Does its budget stop it, and by how much was it passed? | More room between the budget and what is held |
| Is the time that a session works in its budget and in `usage.list_cost`? Anthropic's page on budgets says yes. An example of 23 July 2026 in its cookbook says that only tokens count | The hours are held and counted on top, as at OpenAI |
| Do all events come back after an hour without a line? | Ask for the session's state and its branch only |
| Does the plan's credit pay for it? | The sentence about real money for the cloud is another one |

- [ ] **Step 3:** The threat model gets the cloud's lines, and is read by an agent of another model family. **Commit:** `git commit -m "docs: record what the first cloud session showed"`

### Task 12: Core: a run that is somewhere else
**Files:** Create: `crates/core/src/keys/cloud.rs`, `NNNN_cloud_runs.sql`. Test: `crates/core/tests/cloud_runs.rs`

**Interfaces. Produces:** `CloudRun { id, issue, crew, key, company, branch, state: CloudState, budget: Option<Micros>, spent: Micros, joined: bool, begun_at, ended_at }`; `enum CloudState { Starting, Working, Asks(String), LimitReached, Finished, Failed(String), Ended, NotSeen { since: Ms } }`; `Store::{cloud_begin(issue, crew, key, budget: Option<Micros>) -> Result<CloudRunId, CloudThere>, cloud_saw(id, &[Seen]) -> Saw, cloud_end(id, last_words: &str)}`. `CloudThere(CloudRunId)`: one is at work on it already. Table `cloud_runs(id, issue_id, crew_id, key_id, their_id, branch, state, budget, spent, last_event, last_at, joined, begun_at, ended_at, removed_there_at)`; `budget` NULL is "No limit". A unique index over `issue_id` for those rows that haven't ended and didn't join: so of two starts at the same moment one gets the number of the other's run, before anything is asked of the company. Where a team lets several agents share an issue, a second run joins, as any agent does there.

- [ ] **Step 1: Write the failing tests:** without a limit there is no budget and nothing is held; with one, the budget is held from the start until the end, across a month's end too, and counts for the month it began in; the claim holds while the company says that it works, also over a sleep of a day, and ends with the run; the same event twice changes nothing; **an older event never undoes a newer one:** the live line and the question after a break bring the same events in any order, 1,000 shuffles, and state and dollars come out the same; an event counts by its time at the company and then its number, what has ended stays ended, and what was spent only grows; two starts for one issue at the same moment, 100 times: one run, and nothing asked twice of the company; a run without a limit is read back without one; its last words become a handoff that is outside text, marked "from the cloud"; stopped hard between "begin" and the company's answer: at the next start the run is found again by our own number, which the company keeps with the session (`metadata`), or is said to be lost, and its budget stays held until the owner has looked; where the team doesn't share issues, one cloud run at a time for each.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "core: keep track of runs in a company's cloud"`

### Task 13: GitHub's side
**Files:** Create: `crates/server/src/away/github.rs`, `NNNN_cloud_repositories.sql` (`cloud_repositories(repository, company, said_yes_at, token_ends_on)`, and each project's choice about the main branch). Test: `crates/server/tests/away.rs` with stage 3's stand-in for `gh`

**Interfaces. Produces:** `github::ready(repository) -> Result<(), NotReady>`; `enum NotReady { NotOnGitHub, MainIsOpen(OpenWhy), NoToken, TokenEnded, NotPushed { commits: u32 } }`; `OwnerOp::CloudWithoutProtection { project: i64, on: bool, seen: Option<Ms> }`; `github::say(repository) -> Vec<Worth>` (what is worth knowing and holds nobody up: the token can do more than it needs, it has no end date); `WindowOp::AskForToken { repository }`, by the rules of Task 5: the app draws the field; `github::take_in(run) -> Result<PullNumber, String>`.

- [ ] **Step 1: Look up once more** on which of GitHub's plans a private repository can have such a ruleset. Its page on rulesets, read again, names Team and Enterprise; its page on plans names protected branches for private repositories from the first paid plan on. The sentence at the choice says it.
- [ ] **Step 2: Write the failing tests:** the main branch counts as protected only if `GET /repos/{owner}/{repo}/rules/branches/{branch}` has a rule that wants a pull request, and if `GET /repos/{owner}/{repo}/rulesets/{ruleset_id}` says for that rule's ruleset `current_user_can_bypass: never`. Both are asked with the owner's `gh` on the Mac, because the narrow token acts for the same person and may read only the first. An older "branch protection rule" isn't enough by itself, because by GitHub's page it doesn't hold for administrators unless that is chosen; `MainIsOpen` holds a run up only while the project says "Only where GitHub protects the main branch"; with "Also without that" it starts, and the pane and the issue say "This agent can change your main branch"; no agent can change that choice; a token that can do more than contents and metadata of this one repository works, and the pane says what it can do beyond that, as far as GitHub's answers show it; no end date, or one more than 90 days away: a word, not a wall; work that isn't pushed yet is named, because the cloud wouldn't have it; `take_in` fetches only this run's branch, opens one pull request with `gh` however often it is called, and runs nothing from that branch on the Mac: no hook, no `ready` command, no worktree.
- [ ] **Step 3: Run, implement, run. Commit.** `git commit -m "server: check a repository before an agent works on it in the cloud"`

### Task 14: The first cloud
**Files:** Create: `crates/server/src/away/{mod,anthropic}.rs`. Test: `crates/server/tests/away.rs` with the stand-in

**Interfaces. Produces:**
```rust
pub trait Away { fn models(&self) -> Result<Vec<Model>, AwayError>;  fn begin(&self, what: &Work) -> Result<TheirId, AwayError>;
  fn since(&self, id: &TheirId, event: Option<&str>) -> Result<Vec<Seen>, AwayError>;  fn say(&self, id: &TheirId, words: &str) -> Result<(), AwayError>;
  fn stop(&self, id: &TheirId) -> Result<(), AwayError>;  fn remove(&self, id: &TheirId) -> Result<(), AwayError> }
pub struct Seen { pub event: String, pub at: Ms, pub state: CloudState, pub spent: Option<Micros>, pub words: Option<String> }
pub struct Work { pub model: String, pub repository: String, pub from: CommitId, pub branch: String, pub brief: String, pub budget: Option<Micros>, pub hosts: Vec<String> }
```
Anthropic's Managed Agents: an agent and an environment, made once and used again; a session with the repository as `github_repository` and its token, `budget` of the type `limit` with `max_list_cost`, network `limited` with package managers allowed; events read from `/v1/sessions/{id}/events` and its stream; stop with `user.interrupt`.

- [ ] **Step 1: Write the failing tests:** what is held is the smallest of what is left for the issue, the key and all keys, the budget is 10 percent and at least 50 cents below it, and with less than $1.50 left it says that this is little, and starts if you press; without a limit the session is asked for without a budget, and what it has cost is shown while it works; the brief that is sent has no path of the Mac, no other issue and nothing from the shared brain that is marked private; after a sleep of a day the events come in order, once each; a line that breaks is opened again, slower each time; `budget_reached` is `LimitReached`, and "Allow more…" raises it here first and then there, always at least a cent above what the session says that it has cost, because less is refused; the pane says before the start that the limit can be passed a little, and a stand-in that goes over by one request for each of three helpers is counted as it is and said; on a key with "Hold it exactly" nothing starts before the one answer; what it cost is the session's own `usage.list_cost`, in which the $0.08 for each hour of work is already, so nothing is added to it, and at the end what isn't used is free again; stop works while the line is down, later, and says so until then; `remove` only by the owner's press, and what is left at the company is listed; a new kind of event is ignored and written down by its name; the real key and the token are in no log and no error.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "server: start, follow and stop an agent in the cloud"`

### Task 15: The pane and the page
**Files:** Modify: `web/pane/`, `pane.rs`, `screens/{keys,issue,chats}/`. Test: `web/tests/cloud.spec.ts`

- [ ] **Step 1: Write the failing tests:** "In the cloud" stands beside "On this Mac" in the pane, for each issue in a repository on GitHub, and with "On this project's plan only" it says that a cloud run needs a key and offers to use one; the first time for each repository and each company it says what leaves the Mac and asks, and a change of company asks again; what isn't ready names the one next step, with GitHub's page; the issue shows "In the cloud", since when, dollars and its last words; after a sleep one line says what happened; its question is in "Waiting on you", and the answer goes to it from the pane; the phone sees it, and starts one as far as it may start agents at all (stage 6 decides that); "What is still there" lists sessions with "Remove there"; nothing of it is seen without a key.
- [ ] **Step 2: Run, implement as drawn, run. Commit.** `git commit -m "web: show runs in the cloud and what is left there"`

### Task 16: The other two clouds
**Files:** Create: `crates/server/src/away/{openai,google}.rs`. Test: as Task 14, the same table of tests for each

- [ ] **Step 1 (owner): one try each,** as in Task 11. OpenAI (the Agents API): can the sandbox clone and push over https with a GitHub token that a vault puts on, when only a header for `api.github.com` is described? Google (managed agents in the Gemini API): the same for its `repository` source; does `max_total_tokens` stop it, and by how much late? *If a push doesn't work:* that cloud can't hand in any work, so it isn't built. That is a fact about it, and the page says so.
- [ ] **Step 2: Implement what passed.** OpenAI: `spend_control.limit` in cents. By its page that is a best effort and can be passed, so its budget is 25 percent below what is held, or by what the try showed. The time of its sandbox costs too, and no page says whether `consumed` has it. Until the try shows it, that time is held and counted on top. Its page also says that work goes on when the spending can't be looked up. Google: dollars become tokens at the model's dearest price; a free key for a public repository, or for a private one if the key's choice says so; its computers cost nothing while it is a preview, and the day that ends the count is wrong, so the page is read again at each new version of Nonlinear. **Commit:** `git commit -m "server: offer the other clouds that passed their try"`

### Task 17: The attack, and the owner's yes
- [ ] **Step 1: A fresh agent** plays the agent in the cloud, with the stand-in, a real `git` and a repository made for it: change the main branch where it is protected, change another repository, get the token, make the Mac run something, mislead an agent on the Mac through its last words, its branch name, its pull request; run on after "stop"; spend beyond its budget. Each finding gets a failing test, its repair, and the attack again.
- [ ] **Step 2 (owner):** one page, then yes or no. My advice for the first week: one repository, $5 for each run. It is yours to choose. `docs/linear-parity.md` gets the row "Cloud coding agent" as built. **Commit:** `git commit -m "docs: record what the attack on cloud runs found"`

---

## What this plan leaves for later

- **A cloud agent that takes part in Nonlinear.** That is stage 10's ticket. There may be a simpler way for the sessions of this plan: at Anthropic and OpenAI an agent can call tools that our own program answers over the line that the Mac opened. No door to the Mac is needed, and no online copy. Stage 10's threat model has to look at it first.
- **Claude Code's cloud on the plan.** A saved task there ("routine") can be started from outside with a token of its own, on the plan and not on a key. An experiment by its page. It belongs to stage 10.
- **Clouds of the other companies.** Not looked at.
- **Using a sign-in that another app on this Mac has,** by your choice at each account: "Ask me each time", "Yes, without asking" or "No, wait for me". The choice is in [More AI programs](2026-12-27-more-ai-programs.md), the way for a single request in the plan for tools and skills, and nothing of it here. A key that you put in yourself has nothing to do with it.
- **xAI's own library for Python in tests.** It speaks a form that the meter doesn't.

## Read for this plan, on 2026-12-27

Official pages only. No account was opened, no key used, no program started.

- **Anthropic, the credit:** `support.claude.com/en/articles/17154008-monthly-api-credits-for-max-ultra-and-team-plans`, `platform.claude.com/docs/en/about-claude/api-credits-for-subscribers`, `anthropic.com/legal/credit-terms`. **Limits and costs:** `platform.claude.com/docs/en/manage-claude/workspaces`, `/manage-claude/usage-cost-analytics-api`, `/api/rate-limits`, `/about-claude/pricing`. A limit on the workspace that is there from the start may leave out Managed Agents, so one makes a new workspace.
- **Claude Code with a key:** `code.claude.com/docs/en/authentication`, `/env-vars`, `/headless`, `/llm-gateway`, `/llm-gateway-protocol`, `/claude-apps-gateway`, `/legal-and-compliance`. Its own count of dollars is an estimate by its page.
- **Claude Managed Agents:** `platform.claude.com/docs/en/managed-agents/` with `overview`, `sessions`, `github`, `events-and-streaming`, `environments`, `vaults`, `cloud-sandboxes-reference`. Tokens at list price, $10 for 1,000 searches, and $0.08 for each hour that it works, all three inside of its budget (`budgets`, read again on 2026-12-27; `platform.claude.com/cookbook/managed-agents-cma-cap-session-spend` of 23 July 2026 says tokens only). What was said there stays until it is removed.
- **OpenAI:** `learn.chatgpt.com/docs/non-interactive-mode`, `/docs/auth`, `/docs/config-file`; `github.com/openai/codex`, folder `codex-rs/responses-api-proxy`; `developers.openai.com/api/docs/guides/` with `chatgpt-api-credits`, `spend-limits`, `agents-api/overview`, `agents-api/sessions/manage` (once more on 2026-12-27) and `agents-api/tools/vaults`; `developers.openai.com/api/docs/pricing`; `help.openai.com/en/articles/8264644` (paying in).
- **Google:** `antigravity.google/docs/gemini-api`, `/docs/cli/headless`; `ai.google.dev/gemini-api/terms`; `aistudio.google.com/docs/` with `billing`, `rate-limits`, `agents`, `agent-environment`, `agent-credentials`, `google-ai-plans` and `troubleshooting` (what a list of models shows; both read on 2026-12-29); `developers.google.com/profile/help/benefits` (when the credit comes).
- **GitHub:** `docs.github.com`, "Permissions required for fine-grained personal access tokens", "About protected branches", "About rulesets", "GitHub's plans", and "REST API endpoints for rules".
- **The five others:** `docs.grok.com/docs/key-information/billing`, `docs.grok.com/docs/resources/faq-api/security`, `docs.grok.com/docs/api-reference` (the greatest length, the cost in the answer), `docs.grok.com/developers/models`; `platform.kimi.ai/docs/` with `agreement/modeluse`, `guide/account-and-payments`, `api`, `api/chat`; `dev.meta.ai/` with `docs/reasoning`, `docs/coding-agents`, `docs/muse-code/cloud-providers`, `help/billing/api-bill`, `legal/commitments`, `legal/terms-of-service`; `docs.z.ai/` with `devpack/tool/codex`, `devpack/notice/api-key-management`, `legal-agreement/terms-of-use`; `api-docs.deepseek.com/` with `quick_start/pricing`, `quick_start/agent_integrations/codex`, `api/create-response`, `api/create-message`, `guides/anthropic_api`, `api/get-user-balance`; DeepSeek's privacy policy (`cdn.deepseek.com/policies/en-US/`).
- **The libraries (Task 6b):** the sources of `anthropic-sdk-python`, `anthropic-sdk-typescript`, `openai-python` (README), `openai-node`, `python-genai` (`_base_url.py`), `js-genai` (`_base_url.ts`) and `xai-sdk-python` (`client.py`) on GitHub; `dev.meta.ai/docs/sdks`; `docs.z.ai/guides/develop/python/introduction`; `platform.kimi.ai/docs/api/quickstart`. Read on 2026-12-29: `xai-org/xai-sdk-ts`, `pypi.org/project/zai-sdk`, `OpenRouterTeam/typescript-sdk`.
- **Read again on 2026-12-29,** because an outside check found changes: every company's list of addresses (the table in Task 6), `platform.claude.com/docs/en/manage-claude/api-keys` and `/admin-api`, `code.claude.com/docs/en/authentication`, `/cli-reference` and `/errors`, `developers.openai.com/api/docs/guides/chatgpt-api-credits` and `/rbac`, `docs.grok.com/developers/cost-tracking` and `/rest-api-reference/`, `platform.kimi.ai/docs/guide/org-best-practice` and `/use-thinking-models`, `dev.meta.ai/docs/protocols` and `/help/billing/spend-limit-alert`, `docs.z.ai/devpack/notice/api-key-management`.
- **A person's own key in an app like this one:** Anthropic names it the preferred way for other software (`support.claude.com/en/articles/13189465`). OpenAI and Google ask for care and for keys not to be shared. Neither has a page that forbids it or says yes to it.
- **Tried on this Mac:** a program's environment can be read by another program of the same user, with a made-up word. Claude Code 2.1.358 with a key by `apiKeyHelper` works in the permission mode that was asked for, and with `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=1` it doesn't.
- **How a key gets into each program, and the pages of the walks:** the addresses stand in those two tables. Kimi's words on commands are from a reader of its code. Grok's are from its public source, which is older than the program.
- **Not found on any page:** how a program can ask Anthropic, OpenAI or Google for the credit that is left; a question that shows whether a key of Z.ai is good; whether the greatest length counts the thinking at Z.ai; that a list of models is free, in words, at any company; whether Claude Code takes a new pass for another key; how Anthropic tells a run that you started from one that an app started; whether the credit counts for a run through a gateway (the key is the same, so it should; Task 10 looks).
