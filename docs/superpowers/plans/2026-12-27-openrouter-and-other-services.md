# OpenRouter, its models as agents, and any other service. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner signs in to OpenRouter, finds a model among all that it has, and makes an agent of it. The same button works for the models of every other company, and any service with an address and a key can be added without waiting for us.

**Architecture:** OpenRouter is one more company in the tables of [More AI programs](2026-12-27-more-ai-programs.md), and its key is one more key of [the plan for keys](2026-12-27-api-keys-and-cloud-agents.md): Keychain, meter, limits or none. New are three things: a sign-in that OpenRouter made for other apps, a list of models that one can search, and "Make an agent of it". For a chat that just talks, Nonlinear asks OpenRouter itself, by the part that stage 12 has for models by address. For work in a project an agent runs inside Codex.

**Tech Stack:** That of the two plans above and of 12a. No new package.

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, 1.3, 1.7, and rule 12 in 2.1.

**In plain words, for the owner:** OpenRouter is one account for the models of many companies. You sign in on its page, once. Then you get a list of all its models, with what each costs in words that one can picture. You press "Make an agent of it", give it a name and a picture, and it is in your crew. Some models are free, so trying it costs nothing.

## Should it come first?

**Yes, it is the best one to begin with,** for four reasons:

1. **The trial is free.** With a free model the meter, the limits and the numbers can be tried with real answers, and no money is spent. Most other keys cost from the first request. Free are only a Gemini key without billing and a few small models at Z.ai, and their answers don't say what they cost.
2. **It says what it cost, in each answer,** and what is left, on asking. So the first proof of our own count is exact.
3. **Its sign-in is made for apps like this one.** No key has to be copied.
4. **One program serves it that we have already:** Codex, by OpenRouter's own page.

So the order is: the table and the form (Tasks 2 and 3 of More AI programs), **then the core of the keys (Tasks 3 to 5 of the plan for keys: what is held, limits, the Keychain),** because an account of OpenRouter is a key with limits, then **this plan's Tasks 2 to 4, right after 12a's first chats,** then the meter (its Tasks 6 and 7) **with OpenRouter as the first company at it,** then this plan's Tasks 5 and 6, then Anthropic with the first real money, then Kimi, Grok, Muse and the others. The programs with a sign-in of their own don't wait for the meter and can be built beside it.

## What you get

| | How |
|---|---|
| Sign in | "Sign in with OpenRouter" opens its page in your browser. You say yes there, and the key comes back by itself. Or "Paste a key". As many accounts as you like, each with a name |
| All its models | One list with search, and filters for price, free, length, "can use tools", "can see pictures". A star keeps yours on top. A model's name can also be typed |
| "Make an agent of it" | At every model: name, picture, how hard it thinks, custom instructions (lines on the page "Rules", 6c), jobs, which key pays. The same button stands at the models of every other company and at your own models |
| Chats | Right away, for every model |
| Work in a project | In Codex, or in Claude Code as the second choice |
| Money | Exact, from each answer. OpenRouter's limit for the key and yours beside each other, and which is reached first |
| Free models | "19 of 50 free requests used today" at the key |
| Which hosts | OpenRouter passes each request on to one of several hosts. At first only those that don't train with what is sent, for every project and every chat. You can change that. Some free models are only at other hosts, and then the list says so |
| "Another service" | An address and a key, for whatever speaks one of the three usual forms |
| "Another program" | An agent's program that we don't know |

**It works when:**

1. You sign in, pick a free model, and it answers in a chat, without having seen or copied a key.
2. You make an agent of it, and it finishes one small issue in a project.
3. The number at the key is OpenRouter's own number, to the cent.
4. You add a service that this plan has never heard of, by its address and a key, and talk with a model there.

## What was found

From OpenRouter's own pages on 2026-12-27. Nothing was tried.

- **The sign-in** is OAuth with PKCE, a way in which only the app that asked can use the answer. The browser goes to `https://openrouter.ai/auth` with an address to come back to, which may be `http://localhost` on any port, or without one: then OpenRouter shows a code that one types in, good once and for ten minutes. The app then gets a key by `POST https://openrouter.ai/api/v1/auth/keys`. Three things can be filled in beforehand: the name (`key_label`), the limit (`limit`, in dollars, below a million) and the end (`expiration`), which is one of eight: an hour, a day, 7, 30, 90 or 180 days, a year, or never. The person can still change limit and end there; of the name it isn't said. Without a word they are "no limit" and "never". The limit is one sum: that address has no field for a new start each month. It says to keep the key in the Keychain on a desktop.
- **What is left:** `GET /api/v1/key` says what the key used today, this week and this month, its limit and when that starts anew, what is left of it, when the key ends, and the free requests of today, all by days of UTC. `GET /api/v1/credits` has the balance of the account. Whether it answers a key from the sign-in isn't said outright; if not, a 403 comes.
- **What it cost:** each answer has `usage.cost`, streamed or not, in the forms of Chat Completions and Responses. In Messages an answer in one piece has it too, or empty; for a streamed one no page shows it. Each answer has a number in its header `X-Generation-Id`, and `GET /api/v1/generation` tells the cost for it afterwards. The number inside of an answer can be another one, which that address doesn't take.
- **What it will cost:** the list has one price for a model, but each host has its own. On 2026-12-29 most hosts were dearer than the list, and the fast ones many times over. Each host's price is at `GET /api/v1/models/{author}/{slug}/endpoints`, `overrides` has the dearer price of a very long question, and `provider.max_price` keeps a request away from every host that is dearer. A router that picks a model has `-1` in place of a price.
- **When it says no:** 402 and 403 have a reason in `error.metadata.limit_source`: the credit doesn't cover this request (`openrouter_credits`), the key's own limit is reached (`openrouter_key_limit`), a budget of the account is (`openrouter_guardrail_budget`, `openrouter_workspace_budget`), or too much runs at this moment (`openrouter_in_flight_budget`), which passes by itself; `Retry-After` says when. 429: too many requests. 401: the key isn't good any more. 503 or 404: no host fits.
- **Free models** (their names end in `:free`): 20 requests a minute; 50 a day, or 1,000 a day once 10 credits were ever bought. The day begins at midnight UTC. An account that owes something gets a 402 for them too.
- **The list:** `GET /api/v1/models` has price, length, what goes in, which settings a model takes, and until when it is there. It can be asked for by the form that a model has to speak (`endpoints`), by tools (`supported_parameters`), by price and by hosts that keep nothing (`zdr=strict`; `zdr=true` has more, see "Hosts"). It comes without a key too, so it says nothing about whether a key is good.
- **The three forms:** the list says for each model which of them it has (`endpoints`), for Chat Completions as well. On 2026-12-29, 398 of 491 models had all three, and the other 93 had none: they are only for jobs in a batch. So nobody has to guess whether a model can work in Codex.
- **Codex:** an entry in `model_providers` with `https://openrouter.ai/api/v1`. With a command that prints the key in place of a variable, Codex also takes OpenRouter's list of models. Without that it warns "Unknown model".
- **Claude Code:** `ANTHROPIC_BASE_URL=https://openrouter.ai/api`, the key in `ANTHROPIC_AUTH_TOKEN`, and `ANTHROPIC_API_KEY` empty. OpenRouter says that this "is only guaranteed to work with the Anthropic first-party provider".
- **Hosts:** a request can say which hosts (`only`, `ignore`), in which order, whether another may step in, and that they mustn't train with what is sent (`data_collection: "deny"`). Neither Codex nor Claude Code sends that by itself. OpenRouter knows three kinds: hosts that keep nothing, hosts that may keep any request for a while, only to find abuse ("Safety Retention"), and hosts that may keep it and train with it. **`zdr: true` lets the second kind through too,** unless the person chose "ZDR only" in OpenRouter's privacy settings. No field shuts them out, but the public list `GET /api/v1/endpoints/zdr` marks them (`safety_retention`; 162 of 1,182 on 2026-12-29). None of this holds for a search that runs at OpenRouter: it goes to a search company with its own rules.
- **Its terms** forbid to resell, and several accounts of one person "for purposes of bypassing or circumventing use limits". Credit that isn't used can end after 365 days.

**Would another program serve more models?** Codex needs the Responses form, so a model that has only Chat Completions can't work in it. At OpenRouter there was none like that on 2026-12-29; at another service there can be. **OpenCode** (open source) has OpenRouter built in and speaks ACP by `opencode acp`, with allow and reject. It would serve those too. It is also one of the seven programs that open **Google's extra monthly allowance** on the plan "Google AI Ultra", in a trial until **9 January 2027** (the table in [More AI programs](2026-12-27-more-ai-programs.md) has what Google says of it). Through a proxy it can be lost for good, so nothing of ours goes in between there. What OpenCode takes: one entry in the table of programs, a reader, a trial. Its settings file still has two forms at the moment, an old and a new one, and reports of fields that get lost. Whether it moves forward now is decision 2 below.

## How it works

### Signing in

"Sign in with OpenRouter" opens the browser. Nonlinear listens on 127.0.0.1 for the one answer, for ten minutes, and on a port that it was just given. It made a secret beforehand, and only with that is the code worth anything. So another program that catches the code has nothing. The key that comes goes the way of every key: into the Keychain, and nowhere else. Its row is there before the browser opens, and the Keychain has the key before anything else is done with it. The name is filled in as "Nonlinear" with the day and the minute, and the limit as the one that you picked, or none. **That limit is OpenRouter's own, for all that this key ever spends** and not for each month, and the field says so. Yours for the month is in Nonlinear, as at every key. The ten minutes are fixed, because a door stands open for that long; "Try again" opens it for ten more. When the key ends is asked with "Never" picked at first, and beside it stand the seven others that OpenRouter takes. Limit and end can be changed on its page before you say yes, so afterwards **the key itself is asked what it may spend and until when, and the page shows that.** If the browser can't come back, one types the code that OpenRouter shows. Its page calls an app like ours "localhost" with a number, and the line beside the button says so.

**A key that was made and got lost.** A code is good once. So if OpenRouter's answer never arrives, or the Keychain refuses it, a key may be there that Nonlinear doesn't have, and OpenRouter's page describes no way for an app to take it back. The page then says so: "OpenRouter may have made a key that didn't arrive. Look for 'Nonlinear, 27 December, 14:05' there and take it away", with the button to OpenRouter's page of keys. The next try has another name, so the two can be told apart. While we still hold the key in memory, the Keychain is asked once more first.

**A key that is pasted,** here or for another service, goes into the app's own field and never into the page, as every key (the plan for keys, "A key goes in"). So does the code that OpenRouter shows.

This is no exception to "no sign-in form of ours": the page is OpenRouter's, and it is made for this.

### The list

**Prices and a way to a model's own page** *(the owner, on 2026-12-31: "since we surface all of the OpenRouter models for users to specifically select, can we also display their pricing next to where it says "paid", and of course that would be in every place where we show the Openrouter models. And should anything link to the model's page on Openrouter so users can just go straight there and get more info before choosing? Or is that overkill/bad UX?" Shown to the owner and approved, one link for the highlighted model: "And I love your suggestions for reviewers and also the openrouter link!")*

Use one price component and `formatModelPrice` wherever a model can be chosen or is shown as the choice. This includes chat, agent and orchestrator forms, reviewers, Who does what, ways of working and helpers, for every service and key. Refresh prices with their list and show its date. Align the price on the right. Once at the top show "Prices for 1M tokens" with an i saying ‘One million tokens are about 1,400 pages. "In" is what the model reads, "out" is what it writes.’

- A paid line reads "from $1.25 in · $10 out". Keep "from" on OpenRouter because hosts set their own prices. Below the list, give the highlighted or chosen model’s price in words, for example "From about 9 cents to read 100 pages, 7 cents to write 10." After ten reviews with a reviewer, also show what a review cost on average, for example "about 6 cents a review".
- Use "Free" only for a known free model, "Included in your plan" for a sign-in, "Depends on the model it picks" for a router (`-1`) and "Price not reported" for an unknown price. The full list has "Any price" and can sort by price.
- Show "More on OpenRouter ↗" once under the picker for that model. Also offer it on right-click and in each full-list row’s "…" menu. Tab reaches the link from the list. Arrow keys skip it. Open the browser without selecting a model, closing the picker or changing its search, highlight or scroll position.
- Only for a model from OpenRouter’s own list, append its ID to `https://openrouter.ai/`, encoding each path segment separately, including `:free` and `:extended`. Never build a link from a typed name. Other services need a known page for that model. Omit the link when only a home page is known.

Refresh the list when the page opens and keep the date with it. In the full list, show both prices on each line.

> **Name of the model** · by whom · reads 1,000 pages at once · can use tools · can see pictures
> From about 4 cents to read 100 pages, 2 cents to write 10. *from $0.60 in · $2.40 out*

Count 700 tokens per page. At OpenRouter each price begins with "from", because every host has its own; behind the "i" stand the hosts that your choice allows, with theirs. A router says "Depends on the model it picks". Once agents have finished issues on a model, the line has our own number too: "Your issues of this kind cost about 40 cents." A model that will go says until when. One that has no tools says "Can chat, help and review. Can't work in a project, because it can't use tools." One that has no form for Codex says that, and which program could. One that is only for jobs in a batch isn't shown, because no chat and no agent can use it.

### An agent made of a model

It is somebody of the crew like everybody else. The crew gets a model and an effort of its own, next to the account. Several agents on one model, each with its own rules, are fine. The form is the one that adds an agent today, with the model filled in. At a free one stands: "An agent asks many times for one issue, so 50 can be gone after one or two." It is allowed all the same.

**The button stands at every model:** of an account, of a key, of OpenRouter, of one's own.

### Which hosts

What OpenRouter says stands in the table of [More AI programs](2026-12-27-more-ai-programs.md), "What a company says, and what you choose", with what it keeps itself. Only one entry is ever on the screen as a rule: when "Move them by itself" is picked for two accounts, because OpenRouter can end an account for that.

**The choice "Which hosts",** for each key: "Only hosts that don't train with it" (at first, for all) / "Any host for public projects" / "Any host" / "Only hosts that keep nothing". Their second lines stand in that table. Behind the "i" of the first: "Some of them may keep it for a while, to look for abuse." Under "More options": which hosts, in which order, and whether another may step in. The programs don't send this by themselves, so **the meter adds it** (the field is called `provider`, and OpenRouter's page names it for all three forms). **Only what the owner chose stands there.** It goes for chats as for agents: where a chat just talks, our server puts it in. **Should a request have a form that takes no such field,** it isn't sent, and the line says why, with "Change the choice" and the way to OpenRouter's own privacy settings, which hold for the whole account. By OpenRouter's page none of the three is like that, so one issue in Codex on a free model goes through as soon as a host fits. With fewer hosts a model can be missing, and then OpenRouter's own words say so. At a free model that no such host has stands "Only at hosts that may train with it", with the way to the choice.

**"Only hosts that keep nothing" needs more than `zdr: true`,** which lets hosts through that may keep it to look for abuse. So whoever sends the request, the meter or for a chat our server, also names the hosts, in `only`: those that OpenRouter's public list has for this model without that mark, and of these only the ones that you allow under "More options". The list is public and costs nothing, so it is asked for before a request whenever ours is older than 5 minutes, and when a model isn't in it; while one question is on its way, all wait for that one. **Without a list of the last 5 minutes, or with no host left, nothing is sent,** and the line says why, with "Change the choice". The same for a request with a search or a plug-in that runs at OpenRouter, because no choice of hosts covers those. No page describes the two fields together, so the trial looks whether that holds (Task 7). A host that changes its rules within those 5 minutes can still get a request, and no list can close that gap. The "i" says so. The sure way is "ZDR only" in OpenRouter's own privacy settings, for the whole account; the link stands beside the choice.

**A limit that is held exactly needs a highest price.** What is held, for a chat too, is the dearest price among the hosts that may answer, with `overrides` for a very long question, and it goes along as `max_price`, so that no dearer host can.

**"Too much at once" passes by itself** (429, or `openrouter_in_flight_budget` as the reason), by the rule of [stage 12](2026-12-26-stage-12-chats.md), Task 5d (`again::after`): again after the time in `Retry-After`, else after 5 seconds and then twice as long each time, for a minute in all, which is a setting with "Never give up". Then OpenRouter's own answer is passed on. A program that hangs up ends the wait as "Stop" does. All tries share one hold, and it is let go if OpenRouter refused every one of them.

### Another service, and another program

**A service** is an address and a key that speak one of three forms: Chat Completions, Responses, Messages. It is the same part as a model on another computer by its address (stage 12, "On your other computers"), with a key and with a price. Its forms are tried with one harmless request each and not guessed. Each form can have an address of its own (some companies have three), so there is a field for each, and the first one fills in the others. The key goes to these addresses and to no other: whoever changes one of them puts the key in again. The models come from its list, or their names are typed. What a million tokens cost can be typed too; without it the line says "nobody told". From then on it is like every other company: chats, agents, keys, limits. Its rules aren't on the screen, because we don't know them; the guide says to look at its terms once. One is known: the key of a Z.ai plan put in here shows Z.ai's sentence, by the same table.

**A program** is one that we don't know. The owner chooses it in the Mac's own window for files, gives it a name and the words that start it, and says how it talks: by ACP, or only through `non`, and then it claims issues from Terminal and has no chats here. And how it gets its account: by itself, or by a key and the names of two variables. It has no hooks of ours, so "Nonlinear hears of it only by its commands and the files it saves". The form says "Nobody has looked at this one. It can do on this Mac what you can do.", and afterwards it has the sentence of a program that may do everything (More AI programs). Its words are shown before it is started for the first time. **The owner adds one, and the Mac's small window confirms it,** because whatever stands there gets started. An agent can suggest one. "Agents may add services and programs" is a right that you can give: **No** / Ask me each time / Yes, always in sight at the AI accounts: "Then an agent can have any program on this Mac started." It is another one than "Agents may add addresses" (stage 12), which is for the owner's own models on other computers. A key for it is always your press. A file in a repository or a text from outside never can.

## The attacks

| Who | What they want | What stops them | What stays possible |
|---|---|---|---|
| A program on this Mac that listens for the code | The key | The code is worth nothing without the secret, which never leaves Nonlinear. A second answer is refused | It can spoil a sign-in. Then one tries again |
| A page that calls 127.0.0.1 while a sign-in is under way | To put a key of its own in, so that the work runs on its account | Each sign-in has a word of its own in the address to come back to. The page shows at which account the key is, as far as OpenRouter tells | - |
| A model or a host that answers with bad intentions | To mislead an agent | What a model says has the rights of its agent and no more, as everywhere | A free model from an unknown host is somebody that you don't know. The line says who runs it |
| The address of another service | To reach something inside your network, or your key for another company | The rules of stage 12 for addresses: `https`, no redirects, no address at which clouds hand out sign-ins. A key belongs to one address and goes to no other | Whatever the service itself does with what is sent |
| A repository or an agent that brings "another program" | To have it started | Only the owner adds one, unless they gave agents that right. A repository never can | The program can do all that the owner's user can, inside of the fence that the run has |

## For the owner to decide

| | My pick | If you say nothing |
|---|---|---|
| 1. **May agents pick up free models by themselves** when "Choose the key for me" is on? They cost nothing, and are weaker and slower | Only for small chores and questions, and the issue says so | As I recommend |
| 2. **Move OpenCode forward as a program that we know?** It opens models that speak only Chat Completions (none at OpenRouter today) and Google AI Ultra's extra monthly allowance (see above) | Wait until its settings have one form, or move it forward if you want Google's extra allowance before 9 January 2027 ("Another program" in Task 6 can run it before then too) | Stays under what comes later |

# The build plan

## Global Constraints

Those of the plans for keys and for more programs, and:

- **No list of OpenRouter's models in our code,** and no name of one. They come from its list.
- **Money that OpenRouter names is the number.** Our price list isn't asked there.
- **No test uses the internet.** A stand-in plays the sign-in page, the list, the three forms, `usage.cost`, and 402, 403 and 429 with each of their reasons.
- **A free model gets no less than a paid one,** and the other way round.

## The walks

Tasks 2 and 6 build them, in the form of stage 2's Task 10b: `crates/wire/walks/{openrouter,other-service,other-program}.json`, `crates/server/src/walks/others.rs`, tests in `crates/server/tests/other_walks.rs`. If 10b isn't there yet, the form shows the same steps as one plain list, and `walk_of` says `Owed` with this plan's name. Chapter `Money` for the first two and `AiAccounts` for the third. `Connection` gets `OtherService(i64)` and `OtherProgram(i64)`; OpenRouter is `Key(Company::OpenRouter)` of the plan for keys, with a walk of its own because it has a sign-in.

**`openrouter`:**

| Step | Looked at by | Most likely goes wrong, and what to try first |
|---|---|---|
| 1. The limit that goes along, for all that the key ever spends, or none; and when the key ends ("Never" at first, or one of OpenRouter's seven) | The choice | |
| 2. "Sign in with OpenRouter" opens its page. Or paste a key, or type the code that it shows, both into the app's own field | The key came back and lies in the Keychain | The browser couldn't come back to Nonlinear. "Type the code instead" |
| 3. Nothing: OpenRouter is asked what this key may spend, and for its list of models | What the key itself answers (`/api/v1/key`) decides; the list comes without a key too. Limit and end stand there as OpenRouter has them, and "19 of 50 free requests used today", if it tells | A key that was pasted belongs to another company, or was taken away there |
| 4. Which hosts, and which projects | The choices are saved | OpenRouter's own privacy settings leave no host for a model. Its words say so, and the button leads there. With "Only hosts that keep nothing" the button is there from the start, for "ZDR only" |

**`other-service`:**

| Step | Looked at by | Most likely goes wrong, and what to try first |
|---|---|---|
| 1. Its address, or one for each form. If it wants a key, the app draws the field for it | It answers there, with a certificate that the Mac knows | The address is that of the web page. Take the one that its help names for OpenAI's or Anthropic's form, often with `/v1` |
| 2. Nothing: its list of models | The list came | It has none. Type the name of a model |
| 3. "Try it": one very short message in each of the three forms. It says before that this can cost a fraction of a cent | Which forms answered | Only one did. That is enough for chats; which agents can use it stands beside it |
| 4. What a million tokens cost, or "I don't know" | The numbers are saved | |

**`other-program`:**

| Step | Looked at by | Most likely goes wrong, and what to try first |
|---|---|---|
| 1. Pick the program, and how it talks: by ACP, with the words that start it so, or only through `non` | The file is there and can be started. What will be started is shown word by word, and the Mac's own small window asks | The words are missing: its help names them, often `acp` |
| 2. How it gets its account: by itself, or a key and the names of two variables | The choice | |
| 3. Nothing: by ACP it is started and asked for its first answer, which no model sees. Only through `non`: start it once in Terminal with `non run` | It answered, with its name and what it can do; or `non` was heard from it | It isn't signed in. Do that in the program itself, then "Look again" |

**"Take this connection away":** OpenRouter's key goes out of the Keychain and stays good there until you take it away on its page of keys, to which the button leads. A service and a program only go out of Nonlinear, and the program itself isn't touched.

## Review Focus

1. **The browser never comes back, comes twice, or comes after ten minutes.** Pinned in Task 2.
2. **A model goes away while an agent runs on it.** The agent says so and offers the list. It never takes another by itself, unless the owner set one. Pinned in Tasks 4 and 5.
3. **50 free requests are gone in the middle of an issue.** The run rests with its note until OpenRouter counts anew, at midnight UTC, or goes on on what the owner's order says. The page has that time in the owner's own. Pinned in Task 5.
4. **300 models, a slow line, an old list.** The page is there at once with the last list and its day. Pinned in Task 3.

## File Structure

```
crates/server/src/keys/openrouter.rs    the sign-in, what is left, which hosts
crates/server/src/models/               mod.rs (one list for all), openrouter.rs
crates/core/src/crew.rs                 model, effort and key of somebody of the crew
crates/core/src/migrations/             one new file for each task: NNNN_model_stars.sql (3) NNNN_crew_model.sql (4) NNNN_own_services.sql (6)
crates/server/src/talk/address.rs       stage 12's, with a key, a price and an address for each form
crates/server/src/programs/own.rs       a program that the owner added
crates/wire/walks/, crates/server/src/walks/others.rs   the three walks
web/src/screens/models/                 the list, "Make an agent of it"
docs/mockups/openrouter.py              the drawings
docs/notes/programs/openrouter.md       the trial
```

### Task 1: The drawings
**Files:** Create: `docs/mockups/openrouter.py`

- [ ] **Step 1: Draw,** light and dark, large and small: `AddOpenRouter` ("Sign in with OpenRouter" first, "Paste a key", the limit or none that goes along), `AddOpenRouterWaits` (the browser is open, "Type the code instead"), `ModelList` (search, filters, stars, three lines with their price in words, one free, one without tools, one that goes away soon), `ModelToAgent` (the form of an agent with the model filled in, the sentence at a free one), `OpenRouterKey` (what was used today, both limits and which comes first, "19 of 50 free requests used today", "Which hosts"), `HostsMore` (hosts and their order), `AddAnother` (service: address, key, what was found, price). Another program is drawn as `ProgramAdd` in stage 12. In the form for adding an account: nine companies, and under them in one line "Another service…" and "Another program…". **To change in the pictures that are there:** in `AddOpenRouter` "On a day…" becomes OpenRouter's seven times, and its limit is "in all" and not "a month", also in `AddOpenRouterWaits`; in `OpenRouterKey` the second line of "Only hosts that keep nothing"; in `ModelList` "from" at a price; in `AddAnother` an address for each form; in `ProgramAdd` that an agent can add one if you gave agents that right, and beside the accounts the right itself, "Agents may add services and programs", with its three answers.
- [ ] **Step 2 (owner):** yes or no. **Commit:** `git commit -m "mockups: draw OpenRouter, a list of models and other services"`

### Task 2: Sign in, and what is left
**Files:** Create: `crates/server/src/keys/openrouter.rs`, the walk `openrouter`. Modify: the tables of companies and of what they say. Test: `crates/server/tests/openrouter.rs`
**Needs:** Tasks 4 and 5 of the plan for keys (rows, limits, the field for a key); Tasks 2 and 3 of More AI programs. `Safe` and `Secret` are there (`crates/server/src/safe.rs`).

**Interfaces. Produces:** `openrouter::begin(limit: KeyLimit, ends: KeyEnds, name: &str) -> Url`; `enum KeyEnds { Never, Hour, Day, Days7, Days30, Days90, Days180, Year }`; `openrouter::back(query) -> Result<KeyId, SignIn>`; `openrouter::code(typed: &str) -> Result<KeyId, SignIn>`; `enum SignIn { TooLate, Refused, NotOurs, NoInternet }`; `openrouter::left(key) -> OpenRouterLeft { today, month, limit: KeyLimit, limit_anew: Option<Ms>, ends_at: Option<Ms>, balance: Option<Micros>, allowances: KnownAllowances }`, `None` for what nobody told, using stage 1b's `Allowance`, `AllowanceHolds` and `KnownAllowances` (Task 18b: one allowance for the key's money limit or balance with `AllowanceHolds::Together` and `costs_money: true`, and one for free models today with `ForModels::Free`, `AllowanceHolds::Together`, `AllowanceLeft::Requests` and `costs_money: false`); `Company::OpenRouter`, `Choice::WhichHosts`.

- [ ] **Step 1: Write the failing tests:** the whole way with the stand-in; no answer, two answers, one after ten minutes, one with another word, one from a page of another origin; "No" pressed at OpenRouter; the typed code; the secret and the key are in no address, log, answer or error; the port is open only while it waits; a limit is filled in as picked, and with "No limit" none is; each of the eight ends goes along as OpenRouter writes it; limit and end were changed on OpenRouter's page: what the key says is shown, and not what was picked; a pasted key that isn't good, while the list of models comes all the same: it isn't saved as good; what is left in all its forms, also without a limit; the balance comes, or a 403 does and the page says "not told"; the answer breaks off after the key was made, the Keychain refuses it, the app ends in between: each says that a key may be left at OpenRouter, under which name, and leads there, and the next try has another name; 401 after the key was taken away there: "This key isn't good any more. Sign in again"; two accounts beside each other.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "server: sign in to OpenRouter"`

### Task 3: One list of models

Use "The list" above throughout. Test `all_pickers_use_the_same_dated_prices` across keys, providers, free, plan, router and unknown prices, sorting and filters. `only_a_listed_model_opens_its_own_page` covers typed names, encoded ID segments and services without model pages. `tab_and_the_context_menu_open_the_browser_without_picking` checks focus, arrows, scroll and search. `the_tenth_review_shows_the_average_cost` checks the threshold. Drawings include `ModelList`, `ModelRightClick`, `ReviewersAdd` and `Reviewers`.

**Chat implementation, 2026-12-30.** The window calls `KeyModels` for one key, with `refresh: false` for its last list and `true` when the owner opens or refreshes it. The result includes prices when known and a problem if the refresh failed. `PickKeyModel` accepts a typed name too. The picker watches `KeyRow.models_at` for refreshed prices. Stars are saved in the `keys.starred` preference.

**Files:** Create: `crates/server/src/models/`, `web/src/screens/models/`, `NNNN_model_stars.sql`. Test: `crates/server/tests/models.rs`, `web/tests/models.spec.ts`

**Interfaces. Produces:** `ModelLine { of: AccountOrKey, name, by, reads: Option<u32>, price: Option<ModelPrice>, is_from: bool, by_host: Vec<(String, ModelPrice)>, free: Option<bool>, tools: Option<bool>, pictures: Option<bool>, forms: Vec<Form>, until: Option<Date>, starred, own_cost: Option<Micros> }`; `models::all() -> Vec<ModelLine>`, for every account, key, service and model of one's own; `formatModelPrice` for both the short price and its equivalent in pages.

- [ ] **Step 1: Write the failing tests:** 400 models: the page stands within 200 ms with the last list, and changes when the new one is there; search by name, maker and what it can; each filter, and several at once; a star stays after the model was renamed at OpenRouter or went away, with a word; `formatModelPrice` keeps "Free" and "Price not reported" distinct and shows the exact positive rate below one cent, for example "$0.0001", never "$0.00" (see `web/src/screens/keys/money.ts`). Also try $75; a field that is missing says "not told" and is never taken for "no", also whether a model is free; a price of `-1` is none, and never sorts as the cheapest; a model whose hosts are dearer than the list says "from"; one without any of the three forms isn't there; the filter for hosts that keep nothing asks for `zdr=strict`; at a service that names no price it says "Price not reported", and the filter "free" leaves it out; a name that was typed and isn't in the list; the list is asked for when the page opens and not else; by keyboard, with VoiceOver, small and dark.
- [ ] **Step 2: Run, implement as drawn, run. Commit.** `git commit -m "server, web: one list of all models, with what they cost in words"`

### Task 4: Talk, and "Make an agent of it"

**Chat implementation, 2026-12-30.** The shared engine is `talk/keyed.rs`. `keys/hosts.rs` applies the choice for a private chat. A key removed during a reply leaves a stopped answer. The crew fields and agent workflow below remain separate.

**Files:** Modify: `crates/core/src/crew.rs`, the form for an agent, 12a's picker and its part for models by address. Create: `NNNN_crew_model.sql`. Test: `crates/core/tests/crew_model.rs`, `web/tests/model-to-agent.spec.ts`
**Needs:** 12a, its Tasks 3 to 6. A chat that just talks needs no program and no meter: the server asks OpenRouter itself. It uses the same `Store::hold` and `settle` as the meter, so the limits and the numbers hold for chats, too, and `usage.cost` is the number.

**Interfaces. Produces:** `crew.model: Option<String>`, `crew.effort: Option<String>`, `crew.key: Option<i64>`; `NewCrew` and `SaveCrew` take them; where a crew member has none, all is as today. `openrouter::provider(which: WhichHosts, yours: &OwnHosts, list: &HostList, price_held: Option<Micros>, body: &Value) -> Result<Provider, NotSent>`, pure: all of "Which hosts", for a chat here and for the meter in Task 5.

- [ ] **Step 1: Write the failing tests:** a chat with a free and a paid model, streamed; what this chat cost stands beside it (`Store::chat_cost`), and at a free one "free"; each request of a chat has the hosts that were chosen in it, for a chat in a private project, a public one and in none, and where they can't be put in, nothing is sent and the line says why; `provider`: a host that you left out stays out with "Only hosts that keep nothing", no host left, an old list, a search at OpenRouter: each isn't sent, with its reason; "Hold it exactly" holds for a chat, with `max_price`; a limit that is reached stops a chat as it stops an agent, and "No limit" nothing; two chats and an agent at once are counted together; each reason of 402, 403 and 429 in its own words, with what can be done; "Too much at once" isn't said to be used up: with the time named and without, longer than the minute, six times in a row, with "Never give up", and with "Stop" in the middle: nothing goes out afterwards, and nothing stays held; an agent made at a model of each kind (an account, a key, OpenRouter, one's own) has name, picture, custom instructions and that model, and is in the crew, the picker and every list; several on one model; the model goes away: the agent says so and offers the list; a crew member from before is as it was; an agent can't change its own model or key.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "core, web: make an agent of any model"`

### Task 5: Work in a project
**Files:** Modify: `keys/meter.rs`, `keys/companies.rs`, `talk/codex.rs`, `talk/claude.rs`. Test: `crates/server/tests/key_runs.rs`
**Needs:** the plan for keys, its Tasks 4, 6 and 7, and 12b.

- [ ] **Step 1: Write the failing tests:** Codex with an entry for OpenRouter that leads to the meter and a command that prints the pass, so that its list of models is there and "Unknown model" isn't said; only models with the Responses form and with tools are offered for it, the others say why; Claude Code as the second choice, with both entries beside it, `ANTHROPIC_API_KEY` empty and models with the Messages form; the cost of each answer is OpenRouter's own, in all forms, and where an answer doesn't have it, as a streamed one in Messages, it is asked for by the number in its header, also when the one inside of the answer is another; until then it counts as estimated; OpenRouter's limit and ours: the one that is reached first is said, and after 402 or 403 for credit, the key's limit or a budget the four buttons of the plan for keys stand there; after "Too much at once" they don't: the meter waits by the same rule, and a program that hangs up meanwhile and asks anew is sent once; which hosts: the meter adds what `provider` says, never without it where a choice other than "Any host" counts, and to no other company; a host that isn't there: OpenRouter's words, for 503 and for 404; the free requests are used up: the run rests with its note until midnight UTC, and the owner's order for the project counts.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "server: let agents work on OpenRouter's models"`

### Task 6: Another service, and another program

**Chat implementation, 2026-12-30.** Use `KeySettings.service` on the window's `SaveCompanyKey` for one base address, one form, optional key and optional prices. Messages uses the chat’s “Longest answer” setting, and its input count includes cache reads and writes. A new destination needs a new row. Adding a program remains separate.

**Files:** Modify: stage 12's `talk/address.rs`, the form for an account. Create: `crates/server/src/programs/own.rs`, `NNNN_own_services.sql`, the walks `other-service` and `other-program`. Modify: `Connection`. Test: `crates/server/tests/{another_service,another_program}.rs`
**Needs:** stage 12's Task 5d for the service, its Task 13 (ACP) for the program.

**Interfaces. Consumes:** `ProgramId::Own` and `CompanyId::Other` of More AI programs, Task 2. **Produces:** `OwnerOp::{SaveService { id: Option<i64>, name, addresses: Vec<(Form, String)>, price: Option<ModelPrice>, seen: Option<Ms> }, SaveProgram { id: Option<i64>, name, file: PathBuf, words: Vec<String>, talks: ByAcp | OnlyNon, account: ByItself | ByNames { address: String, key: String }, seen: Option<Ms> }}`. A key of a service is a `KeyRow` of the plan for keys with `CompanyId::Other(service)`, so the meter, the limits and the numbers know it.

- [ ] **Step 1: Write the failing tests for a service:** each of the three forms alone and together, also with three addresses; an address with and without `/v1`; no list of models; a wrong key; a key goes to its addresses and to no other, also after one of the three was changed (then it asks for the key again); chats, an agent in Codex if it has the Responses form, limits and none; a price that was typed, and none (with a limit the key asks once, as the plan for keys says); two services with the same name of a model have two prices; its page says nothing about rules; a service that was taken away doesn't come back with an old state; the second window that changes one is told what changed.
- [ ] **Step 2: Write the failing tests for a program,** with a stand-in under a made-up name: chosen in the Mac's own window, its words shown before the first start; by ACP it chats, works in a project and in goals, and asks "May I?" as others do; only through `non` it has no chats, and says so; paid keys are taken out of its environment as for all; it has no hooks, and what else it can't do is found out and said; it isn't there, or hangs: said in words, and nothing waits for ever; the file was changed or is gone since: it asks again; one that doesn't speak ACP: "This program doesn't answer in the way that Nonlinear knows (ACP)"; no import, no backup, no file in a repository, no page and no agent can add or change one; with "Agents may add services and programs" at "Yes" an agent can, with "Ask me each time" it can after a yes that shows the words, it stands in the history, and the key for it is still the owner's press; that right is "No" at first, no agent can change it, and "Agents may add addresses" doesn't give it; a copy of the database that is opened elsewhere starts nothing.
- [ ] **Step 3: Run, implement, run. Commit.** `git commit -m "server, web: add a service or a program that Nonlinear doesn't know"`

### Task 7: Prove it, for nothing
- [ ] **Step 1: The attack,** by a fresh agent on a test copy with stand-ins: get the key during the sign-in, put another account's key in, have a private project or a chat go to a host that trains against the choice, have a key sent to another address, have a program started that nobody with the right to do so added, or give agents that right. What is found gets a failing test, a repair, and the attack again.
- [ ] **Step 2 (owner): about fifteen minutes, with a free model.** Sign in once. If the free model is only at hosts that may train with it, pick "Any host for public projects" for this trial, with a public repository. One chat. "Make an agent of it". One small issue in Codex. Then look at OpenRouter's page beside ours: are the numbers the same, and is the cost nothing? Does Codex send everything to the meter? Does each of the three forms go only to the hosts that were chosen, as OpenRouter's page of requests shows them, and name its cost, also streamed in Messages? Does "Only hosts that keep nothing" keep to its list, and `max_price` to its price? Does this key get the account's balance? Written down in `docs/notes/programs/openrouter.md`. **This is also the first trial of the meter** (the plan for keys, Task 10).
- [ ] **Step 3: Commit.** `git commit -m "docs: record what OpenRouter showed"`

---

## What this plan leaves for later

- **OpenCode as a program that we know.** What speaks for it and against it stands at the end of "What was found". Whether it moves forward is open (decision 2 above).
- **Pictures, voices and videos** of OpenRouter's models. The list shows only what writes text.
- **OpenRouter's own router** (`openrouter/auto`), which picks a model by itself. It can be typed as a model's name. Its price isn't known beforehand, so with "Hold it exactly" it waits.

## Read for this plan, on 2026-12-27

- `openrouter.ai/docs/` with `guides/overview/auth/oauth`, `api/api-reference/models/list-all-models-and-their-properties`, `api_reference/responses/overview`, `cookbook/coding-agents/codex-cli`, `cookbook/coding-agents/claude-code-integration`, `guides/privacy/data-collection`; `openrouter.ai/terms`. **Only through a search service, in parts:** `cookbook/administration/usage-accounting` (the cost in each answer), `openrouter.ai/pricing` (free models), `guides/features/in-region-routing`.
- `opencode.ai/docs/acp`, `/docs/cli`.
- **Read on 2026-12-28 and again on 2026-12-29:** `aistudio.google.com/docs/google-ai-plan-in-other-apps`.
- **Read on 2026-12-29, all at `openrouter.ai/docs/`:** `guides/features/zdr`, `guides/routing/provider-selection`, `guides/privacy/provider-logging`, `guides/features/server-tools`, `guides/features/response-caching` (the header with the number), `api_reference/limits`, `api_reference/errors-and-debugging`, `api_reference/models`, `api/api-reference/anthropic-messages/create-a-message`, `api/api-reference/generations/get-generation`; the public lists `openrouter.ai/api/v1/models` and `/endpoints/zdr`; the source of `OpenRouterTeam/typescript-sdk`.
- **Not found:** whether a streamed answer in the form of Messages names its cost; whether `zdr` and `only` hold together; whether a key from the sign-in gets the account's balance.
