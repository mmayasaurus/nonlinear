# More AI programs: Kimi, Grok, Muse, GLM, DeepSeek. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner can add accounts of nine companies in place of three, and any other service or program, and for each of them choose between signing in and an API key, as far as the company offers both.

**Architecture:** What Nonlinear knows about an AI program stands today in about ten places of the code, each with the same three names. It moves into one table with one entry for each program. A second, small table says which company can be used in which program and how it is paid. A third has what each company says about its accounts and keys. Then each new program is one entry, its answers read in one place, and a trial. Nonlinear goes on starting the company's own, unchanged program with the company's own sign-in.

**Tech Stack:** The same as the window and chats. No new dependency. The first version prints Kimi’s TOML for you to review and paste. It only edits JSON through the existing settings writer.

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, sections 1.3, 1.7 and 2.1. **Keys are in [their own plan](2026-12-27-api-keys-and-cloud-agents.md):** how one is kept, the meter, limits, and for each company what a key costs and whether it fits. This plan has the programs, the sign-ins, and the form that leads to both.

**In plain words, for the owner:** today you can add accounts of Claude, Codex, GLM and Gemini. After this you also see Kimi, Grok, Muse, DeepSeek and OpenRouter, and under them "Another service" and "Another program". You pick a company, then "Sign in" or "API key". If a company doesn't offer one of the two, it is gray and says why. If a company can suspend an account for something that you pick, one sentence says so right there, and you choose. OpenAI has a third way, "Sign in with ChatGPT", which needs no Codex. It works with ChatGPT Plus and Pro for sure; with other plans OpenAI may say no. And at each account you choose whether your agents may sign in for you if it gets signed out. Whoever adds none of the new ones sees no difference.

## What you get

| | Program that does the work | Sign in | API key |
|---|---|---|---|
| Claude (Anthropic) | Claude Code | yes, as today | yes |
| Codex (OpenAI) | Codex. Or none, for chats | yes, two ways: Codex as today, and "Sign in with ChatGPT", which needs no Codex (Plus and Pro for sure). Both "included in your plan" | yes: "always real money" |
| Gemini (Google) | Antigravity | yes, one for the whole Mac | yes |
| Kimi (Moonshot) | Kimi Code | yes | yes |
| Grok (xAI) | Grok Build | yes | yes, with a larger limit |
| Muse (Meta) | Muse Code; with a key also Codex or Claude Code | yes, one for the whole Mac as long as two can't be kept apart | yes |
| GLM (Z.ai) | Claude Code as today, or Codex | no sign-in: the plan has a key of its own | yes, a key of another kind |
| DeepSeek | Codex, Claude Code, or DeepSeek's own Harness ("Preview. It changes often") | **no plan is sold.** Its Harness has a sign-in, which spends the same paid-in money as a key. It comes after a trial | yes |
| OpenRouter | Codex, or Claude Code. For chats none | "Sign in with OpenRouter" gives Nonlinear a key | yes |

**OpenRouter, other services and other programs are in [a plan of their own](2026-12-27-openrouter-and-other-services.md).** It says why OpenRouter comes first.

**It works when:**

1. Nothing on the screen has changed after the first two tasks, and every account, reading and hook that was there still is.
2. You add a Kimi and a Grok account, each signed in on the company's own page, and an agent in Terminal claims an issue on each.
3. A run on a plan has no key in its environment and none in its settings folder that we know of. A run on a key has no sign-in. Where that can't be told, the account says so, and nothing that may cost money starts before your press.
4. What isn't known says "Not known": who is signed in, how much is used. Nowhere stands a guess.
5. Another program can be added later by one entry, its reader and its trial, without touching a screen.
6. Whoever never picks a choice that puts an account at risk never reads a company's rule. Whoever picks one reads one sentence right there, and later finds it behind the little "i". Nothing is locked because of it, and nobody asks again.
7. An account that gets signed out does what you chose for it: it asks, goes on, or waits. The history says who signed in, for what and when.
8. Without Codex on the Mac you sign in with ChatGPT and chat on your plan.

## What was found, and what it changes

All of it is from the companies' own pages and public sources, read on 2026-12-27 and again on 2026-12-29. Nothing was tried. The addresses are at the end.

| | Kimi Code, `kimi` | Grok Build, `grok` | Muse Code, `muse` |
|---|---|---|---|
| Sign in | `kimi login`, a code in the browser | `grok login`, in the browser | `muse login`, in the browser |
| Sign out | no command. Over ACP (`logout`), or inside (`/logout`) | `grok logout` | `muse logout`, which also takes away a stored key |
| Who is signed in, without a chat | no command, but its own local server says it, see below. To be tried | `grok whoami`, by its list of changes since 2.0.5. Its form isn't described. To be tried | no command found |
| Folder of its own | `KIMI_CODE_HOME`. The sign-in goes with it | `GROK_HOME`. The sign-in goes with it | Two general variables, `XDG_CONFIG_HOME` and `XDG_DATA_HOME`. Other programs go by them too |
| What goes first | A model names its own source: the sign-in's models are called `kimi-code/…` | A key in its settings, then the sign-in, then a key in the environment | A key in the environment, then a stored key, then the sign-in |
| Without a window | `kimi -p`, `--output-format stream-json`. It asks nobody | `grok -p`, `--output-format streaming-json` | `muse exec --json` |
| ACP | `kimi acp` | `grok agent stdio` | `muse acp`, "no compatibility promise", takes no key |
| Hooks | `[[hooks]]` in `config.toml` | files of their own in `hooks/` | `hooks` in `settings.json` |
| How much of the plan is used | `/usage` inside, and the same local server. To be tried | `/usage` inside, and on grok.com and its phone app. A question over ACP is only in the public source of version 1 | `muse usage`, without asking a model |

ACP is the Agent Client Protocol, one shared way for an app to talk with an agent's program.

**What follows from it:**

- **Kimi's plan is for a person who is there.** Moonshot's guidelines say "personal interactive use only", and that "scripted batch execution" goes beyond it. So at first a Kimi plan does only what you start and follow. You can change that for each account. When you do, one sentence says that Kimi can limit or suspend an account for it.
- **Muse sends more than one expects.** With a plan, "Contributor mode" is on from the start: Meta may train its models with prompts, code and files, and you get more use for it. In Nonlinear it is a choice for each account, off at first.
- **A second Muse account waits for a trial.** `XDG_CONFIG_HOME` also moves the settings of `git` and `gh` for everything that Muse starts, and Muse seems to keep its sign-in in the Mac's Keychain. Until both were tried: one account.
- **Grok runs Claude Code's hooks, on from the start.** By its own page it reads `.claude/settings.json` too, and by the guide in its repository it always trusts the one in `~/.claude`, where ours are. So whoever has our hooks in Claude Code and also uses Grok has them run there too, under Claude's name. Task 1 sees to that first, because it needs nothing of the rest.
- **ZCode waits, and GLM works in Claude Code and Codex.** Its public source can be started without a window, but one has to build it oneself after a guide in Chinese, Z.ai offers no finished program of that kind, and with one question on the line it asks nobody and has no fence unless told otherwise. Whoever has it can add it as "Another program".
- **DeepSeek's Harness** has such a way, takes a key and another address, and calls itself a preview with changes that break things. It is offered with that sentence.
- **Kimi's local server knows who is signed in and how much is left.** `kimi web --no-open --json` starts it on this Mac and prints its address and a pass. Then `GET /api/v1/auth`, `/oauth/userinfo` and `/oauth/usage` under `/api/v1` answer without asking a model. These three stand only in the program's public source, so they can change. **Who has that pass can also read files and run commands.** So the server is started for one question, in the account's own folder and only on 127.0.0.1, is ended right after it, and the pass stays in our server's memory. Until the trial has shown all of this: "Not known".

## How it works

### What a program may do without asking

This is a right, so it comes before everything else. **Until a trial has shown that a program can be held back, it counts as one that may do everything,** and that is said wherever it is started or picked: at the account, in "Runs on", and at the box for writing:

> **Kimi can change files and run commands on this Mac without asking you.**

The sentence goes away only for what was shown, for that way of starting it. At the box it goes by that chat's way; at the account and in "Runs on" it stands until working with you and working alone are both shown. For Claude Code and Codex stage 12's Tasks 12 and 13 try that, and until those start them for work nothing stands there. When the first number of the program's version changes (at a 0 the first two), it is back until somebody has tried again: Grok's public source is of version 1, and people have version 2. A program that Nonlinear doesn't know always has this sentence. Read on 2026-12-29 on the companies' pages and in their public sources. Nothing was tried.

| | What it does if nobody holds it back | How Nonlinear starts it |
|---|---|---|
| Kimi | **`kimi -p` asks nobody.** Files and commands go ahead by themselves, and only a `deny` rule in its settings stops one. Over ACP it has a mode that asks; what only reads goes ahead there, too | Always over `kimi acp`, also when nobody is there, with the mode that asks picked by name. Then each step comes to Nonlinear first. For a chat without tools: `--agent-file` with a file that says `tools: []`, by its page "disables all tools" |
| Grok | Its window begins in "Auto", where a check of its own lets much through. For scripts its guide advises the mode that lets everything through | The mode is always named: the one that asks while you are there, `dontAsk` when nobody is (to try: its guide has that mode, and names the settings file for it, not the command line). Never `--always-approve`. **Never `--tools ""` for a chat without tools:** in the public source an empty list counts as no list, and all tools stay. Instead every tool is refused by a rule, `--deny '*'`, which goes before every yes, and helpers are taken out by `--disallowed-tools Agent`. Every start has both, as the trial has them |
| Muse | It asks before what it takes for dangerous, a judge of its own answers many of these questions, and commands run in its own sandbox. It remembers the mode that was picked last | The mode is always named: `--approval-mode untrusted`, `--approval-judge off`, `--sandbox-network restricted`. Over ACP it refuses these switches, and the mode is picked in the talk. Never `--yolo`. No switch that leaves it without tools was found |
| DeepSeek's Harness | It may write in the folder that it works in, and asks for the rest. `DSH_PERMISSION_MODE` in the environment changes that | `--permission-mode` and `--approval-policy` are always named, and that variable is taken out |
| Antigravity | On a personal account it begins in "auto", without its window, too: a check of its own lets much through, and a tool of a server goes ahead if it says of itself that it only reads | With settings for this one run that take "auto" away. For a chat without tools it needs one refusal for everything, as Grok has it; if the trial finds none, 12b has a chat that asks before each tool instead: [stage 12](2026-12-26-stage-12-chats.md), Tasks 1 and 13 |

Claude Code and Codex are in stage 12, too. What the trial does stands in Tasks 4 to 6 and 8, under "Can it be held back?".

### One table of programs

`AiProgram` stays the short name of a program in calls, saved accounts and settings files. Its words never change: `claude`, `codex`, `antigravity`, and now `kimi`, `grok`, `muse`, `dsh`, `other`. All else about a program is one entry:

| In the entry | Today it is in |
|---|---|
| its name for people, its command, its company | `name_of`, `command_of`, `run.rs` twice, `desk.rs`, `words.ts` |
| the words that ask who is signed in, or "nobody can tell" | `command_of` |
| the words that sign in and out | three small scripts in `crates/app/src/sign_in/` |
| the variable for a folder of its own, or "one for the whole Mac" | `folder_variable` |
| what costs money in its environment, and what goes before the folder's sign-in. The one helper beside it stays the only way that uses it | `PAID`, `before_the_folder` |
| where its hooks go, in which form, and which events it knows | `hooks.rs` in `wire` and in `server` |
| how its plan's usage is asked, and whether its tokens are counted | `usage/` (18b) |
| how it talks: its own way, or ACP, and how it runs without a window | `talk/` (12a, 12b) |
| whether it was shown that it can be held back, how, and with which version | nowhere yet |
| which switches every run gets, such as "no Contributor mode" | nowhere yet |
| whether it was tried with a real account, and when | the notes |

The table is part of the program and not a file. Commands are started from it, so nobody may be able to add one from outside. A program that we don't know is added by the owner in the Mac's own window, or by an agent if the owner gave agents that right, and is kept apart from this table ("Another program").

### Company, program, and who pays

They aren't the same. GLM works inside Claude Code, DeepSeek inside Codex. So an account says three things: **the company, the program, and how it is paid:** by signing in, by a plan's own key (GLM only), or by an API key. A second table has the combinations that exist, each with its sentence for the form. A combination that isn't in it hasn't been built.

Accounts that are saved already say only the program and "has a key of its own". They are read as before: with such a key it is GLM, else the program's company.

**The new programs have no "usual sign-in".** For Claude, Codex and Antigravity the sign-in that is on the Mac anyway is always in the list. With six programs that list would be full of things that nobody has. And in the usual folder of Grok or Kimi there may be a key in the settings, which goes before the sign-in, and which Nonlinear neither reads nor sees. So their accounts are always added. **The form has two ways for that:** "Sign in anew" (at first), which gives the account a folder of its own, and "Use the sign-in that is on this Mac". Beside the second stands: "If there is a key in Kimi's own settings, it can be used first, and that is real money. Nonlinear can't see it." With the second way Nonlinear also hears a `kimi` or `grok` that you type in Terminal yourself. Muse has one sign-in for the Mac, so its account uses that.

### Which way is used, and how it is checked

A run on a key always has a settings folder of its own without a sign-in. How each program is sent to the meter stands in the plan for keys, under "Does each company fit the meter?". A run on a plan:

| | What makes sure that it is the plan |
|---|---|
| All | The names in `PAID` are taken out of the environment |
| Kimi | Started with a model called `kimi-code/…`, which only the sign-in has |
| Grok | In a folder of ours: it has no `[model.…]` with a key, which would go first. **With "the sign-in that is on this Mac" that can't be seen,** because we don't look into Grok's own settings. So before the first run it asks once for that account: "Grok may be using a key from its own settings. That is real money." "Start anyway", or "Sign in anew", which gives it a folder of ours |
| Muse | `muse usage` has to show the plan's share first. If it doesn't, a stored key may be in use: "Muse may be using a key. That is real money." Then it starts only after "Start anyway" |
| GLM | The plan's key is in the account's folder, put there by you. It works only with the plan |

If a program changed one of these, the run ends before its first step, with a sentence. This is about money: a plan is never swapped for a key without your press.

### What a company says, and what you choose

**A company's rule is on the screen only where an account is at risk,** and only when you pick the choice that brings the risk. Then one sentence stands right under what you picked:

> What may this account do? Only what I start and follow · **Also by itself**
> Kimi can limit or suspend an account for this. [Read it at Kimi](https://www.kimi.com/code/docs/en/kimi-code/community-guidelines.html)

- **At risk** means: the company says that it can suspend, limit or close an account for this, or it isn't clear and could be meant. Where it isn't clear, the sentence says so. Everything else that a company says about its accounts isn't shown as a rule anywhere.
- **No box, no day, no second question.** Whoever stays with the first choice never sees it.
- **Afterwards it is quiet.** The account's page has the sentence behind the little "i" at that choice. No mark in a list, no reminder.
- **At first the choice is the one without the risk.** One press changes it, for this account only. Nothing is refused or gray because of a company's rule.
- **What a choice means isn't a rule.** Where a choice can't be understood without it, its second line says it in a few words, at that choice only: "Private projects too: Moonshot may use what you send to improve its services."
- **Money and rights are something else.** What can cost money and what an agent may do are always in sight, also while they are off.
- **If a company limits an account,** the page says what its program said, without addresses or numbers of an account. If that can't be told apart: "Kimi says that this account is limited", with a link to Kimi.
- **The choice is the owner's.** No agent, no `non` command and no import can change it, unless the owner gave that right, and one that puts an account at risk never. After a backup was put back it is as that backup had it. Where something was taken back since that backup, all of these choices are at their first setting again, and one line says so.

**The table in the code** has one entry for each thing that a company says. "At risk" is by the company's own words. Only "yes" and "unclear" have a sentence for the screen. The rows of Anthropic, Kimi, xAI, Z.ai's plans and OpenRouter's hosts were read again on 2026-12-29, all others on 2026-12-27 unless another day is named; each entry keeps its own day.

**Yes and unclear: these reach the screen, under the choice that is named.**

| Company | Picked | At risk | The sentence | What was read | Address |
|---|---|---|---|---|---|
| Kimi | Works by itself: "Also by itself" | yes | Kimi can limit or suspend an account for this. | A plan is for "personal interactive use only"; "scripted batch execution" goes beyond it. It looks at each case and names one step, fewer requests at once. Its help page says that an account that breaks its rules can be frozen or closed, or lose what was paid for | `www.kimi.com/code/docs/en/kimi-code/community-guidelines.html`, `www.kimi.com/en/help/others/account-ban` |
| Google | Moves by itself: "Move them by itself" | unclear | Google's checks can take this for abuse and suspend access to Antigravity. | An answer in its forum: programs that change the account aren't supported | `discuss.ai.google.dev/t/211347` |
| Meta | How it is paid: "API key" | unclear | Meta forbids passing its access on, and it isn't clear whether counting your own key's cost on this Mac is meant. | 10.1, on gateways and proxies. What happens then isn't said there | `dev.meta.ai/legal/terms-of-service` |
| Meta | Moves by itself: "Move them by itself" | unclear | Meta forbids getting around a plan's limits, and it isn't clear whether a second plan of yours is meant. | The same page. What happens then isn't said there | the same |
| xAI | Moves by itself: "Move them by itself" | unclear | xAI forbids getting around its limits, and it isn't clear whether a second plan of yours is meant. | "Circumventing any rate limits or restrictions". It can end an account without telling first, and gives nothing back | `spacexsi.com/legal/acceptable-use-policy`, `/legal/terms-of-service` |
| Google | Signs in for me: "Yes, without asking" | unclear | Google's checks can take this for abuse and suspend access to Antigravity. | The same answer in its forum is about programs that change the account. Whether signing in again is meant isn't said; that it could be is our reading | the same as for Google's "Move them by itself" |
| Anthropic | Behind the little "i" of "Quiet hours" only, on a plan (no warning and no question) | unclear | Anthropic's limits are meant for ordinary use by one person, and it isn't clear whether work through the night is that. | The same words as in the next row. What happens then isn't said there | `code.claude.com/docs/en/legal-and-compliance` |
| Anthropic | Moves by itself: "Move them by itself" | unclear | Anthropic's limits are meant for ordinary use by one person, and it isn't clear whether several accounts are that. | "Advertised usage limits … assume ordinary, individual usage" | `code.claude.com/docs/en/legal-and-compliance` |
| OpenAI, with Codex | Moves by itself: "Move them by itself" | unclear | ChatGPT can lock out accounts when too many paid ones are used on one computer. | Several accounts of one person are fine. How many are too many isn't said | `help.openai.com/en/articles/20001068` and `/20001559` |
| OpenRouter | Moves by itself: "Move them by itself" | yes | OpenRouter can end an account for this, and keeps what is left of the credit. | Several accounts to get around its limits are forbidden, 7.3 and 9 | `openrouter.ai/terms` |
| Z.ai | The plan's key goes into "Another program" or "Another service" | yes | Z.ai can ban an account that uses the plan outside of the tools on its list. | After more than three violations. Claude Code and Codex are on the list, so nothing is said there | `docs.z.ai/devpack/usage-policy` |
| Anthropic | Also for other things: "Yes, without asking", or the press at a question | yes | Anthropic can suspend or end your account for this, without telling you first and without a refund. | Its terms for people allow no access by a bot, a script or another program, except with an API key or where Anthropic allows it (section 3). If it believes that they were broken, it may suspend or end the access at once, the subscription too, and gives nothing back. For apps: they may not "collect, store, or intermediate" such a sign-in | `anthropic.com/legal/consumer-terms`, `code.claude.com/docs/en/legal-and-compliance` |
| Google | the same | yes | Google can suspend access to Antigravity for this. | Section 6: no "using entitlements or credentials (such as OAuth tokens) provided by the Antigravity service directly within third-party software". "Suspension of your Antigravity access with an appeal path" | `antigravity.google/terms` |
| Kimi | the same | unclear | It isn't clear whether Kimi allows this. The allowed way is a key from your Kimi membership. | Other tools are welcome, by up to five keys of the membership. About using the sign-in itself in them nothing is said. Who hides which program asks can lose the membership | `www.kimi.com/code/docs/en/`, the guidelines above |
| Z.ai | the same | yes | Z.ai can ban an account for this. | Not for "directly invoking model APIs from your own applications". Less use, a frozen account, and a ban after more than three violations | `docs.z.ai/legal-agreement/subscription-terms` |
| Meta | the same | yes | Meta can end the access for this. | 3.2: the plan's key "is for use only with the coding harness" | `dev.meta.ai/legal/terms-of-service` |
| OpenAI | the same | yes | OpenAI can suspend or end your account for this. Its own way for apps is "Sign in with ChatGPT". | One may not "automatically or programmatically extract data or Output", nor give one's sign-in to somebody else. Whoever breaks its terms can lose the access or the account | `openai.com/policies/terms-of-use` |
| xAI | the same | unclear | It isn't clear whether xAI allows this, and it can end an account without telling you first. | Its terms forbid giving an account to somebody else. It names a few programs in which one may sign in with a plan, such as OpenCode, and says nothing about others | `spacexsi.com/legal/terms-of-service`, `grok.com/news/grok-opencode` |
| Anthropic | One old conversation: "By its share link" | yes | Anthropic can suspend or end your account if a program reads its pages. Its export file is the safe way. | Section 3 as above, and it names no exception for a page that anybody may open. No crawling or scraping either | `anthropic.com/legal/consumer-terms` |
| OpenAI | the same | yes | OpenAI can suspend or end your account if a program reads its pages. Its export file is the safe way. | As in OpenAI's row above | `openai.com/policies/terms-of-use` |
| Tailscale | How it gets there: "Straight to this Mac", through Tailscale, for work, on its free plan | yes | Tailscale can suspend an account for this. | Its terms don't say it clearly, its page on prices does: the free plan is "only suitable for non-commercial use" | `tailscale.com/pricing` |

"Also for other things" is the choice under "If an account gets signed out". The plan for tools and skills shows its seven rows from here and has no list of its own.

**No: these stay in the table and never show as a rule.** Where a choice means something that one has to know, the last column has its second line.

| Company | What was read | Address | Second line of a choice |
|---|---|---|---|
| Moonshot | With a key, it may use what is sent to improve its services, unless there is another agreement | `platform.kimi.ai/docs/agreement/modeluse` | Private projects too: "Moonshot may use what you send to improve its services." |
| Google | With a free key, it may use what is sent to improve its products, and people may read it | `aistudio.google.com/docs/terms` | Private projects too: "With a free key, Google may use what you send, and people there may read it." |
| Google | Read on 2026-12-28: running unchanged Antigravity without a window, calling it as a tool or subagent from another harness too, is permitted. Not permitted: using its sign-in in another program, using it as a mere way to the model for somebody else's agent loop, or sharing one account among several people | `antigravity.google/docs/faq`, `antigravity.google/terms` (section 6) | none |
| Google | Read on 2026-12-28: Google AI Ultra brings an extra monthly allowance in seven named programs (Amp, fx, Hermes Agent, omp, OpenClaw, OpenCode, Pi) in a trial until 9 January 2027. Google doesn't say how big it is, and may keep and learn from what is sent there. Using the plan in a program not on that list can lose this extra for good | `aistudio.google.com/docs/google-ai-plan-in-other-apps` | none |
| DeepSeek | Its privacy policy lets it train with what is sent, and names China as the place where it is kept. One can object by writing to them | `cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html` | Private projects too: "DeepSeek may train with what you send, and keeps it in China." |
| Meta | In Contributor mode it may train with prompts, code and files, and gives more use of the plan. Muse turns it on by itself | `dev.meta.ai/docs/muse-code/subscriptions` | Contributor mode, on: "Meta may train with your prompts, code and files. You get more use of your plan." |
| OpenRouter | Each request goes on to one of several hosts, and some may train with it. OpenRouter itself keeps no text unless one turns that on. It names three exceptions: what looks like abuse of children, a few requests without a name for its statistics, and hosts that keep texts for safety. When, how long and which model is always kept | `openrouter.ai/docs/guides/privacy/data-collection` | Any host: "Some hosts may train with what you send." |
| OpenRouter | **"Keeps nothing" (`zdr`) isn't always nothing.** At first it also takes hosts that keep texts against abuse, until one picks "ZDR only" in one's settings there. A public list marks these hosts (`safety_retention`). Searching the web and plug-ins aren't covered | `openrouter.ai/docs/guides/features/zdr`, `openrouter.ai/api/v1/endpoints/zdr` | Only hosts that keep nothing: "Without the hosts that keep texts for safety." |
| DeepSeek | It calls its Harness a preview, with changes that break things | `github.com/deepseek-ai/deepseek-harness` | Its Harness: "Preview. It changes often." |
| Anthropic | It doesn't support Claude Code with models of other companies | `code.claude.com/docs/en/llm-gateway` | Claude Code, for GLM and DeepSeek: "Anthropic doesn't support this. An update can end it." |
| OpenRouter | It only promises that Claude Code works with Anthropic's own models | `openrouter.ai/docs/cookbook/coding-agents/claude-code-integration` | Claude Code: "Made for Anthropic's models. Others may not work." |
| OpenAI, "Sign in with ChatGPT" | An app may not enable "rotating accounts, or otherwise bypassing usage limits". What OpenAI can do then is said for the app, and nothing is said about the person's account | `openai.com/policies/sign-in-with-chatgpt-terms`, 3.1 and 7 | none. It is a rule for Nonlinear itself: see "Sign in with ChatGPT" |
| Google, Anthropic, OpenAI, xAI | On a personal plan they may use what is sent, by a setting that one has at the company | `antigravity.google/terms`, `code.claude.com/docs/en/data-usage`, `help.openai.com/en/articles/5722486`, `docs.grok.com/docs/resources/faq-api/security` | none. The guide names where each setting is |
| Kimi, Z.ai | About one person with several plans we found nothing at Kimi. Z.ai describes one plan of one's own beside plans of teams, with one seat in each, and says nothing about several of one's own. It forbids sharing an account with others | the pages above, `docs.z.ai/devpack/teamplan` | none |

**The choices,** each kept for one account or one key:

| Choice | At first | The other | Account at risk with the other |
|---|---|---|---|
| Works by itself | Kimi's plan, and "Sign in with ChatGPT": "Only what I start and follow". All others (Google's Antigravity plan too, since 2026-12-28): "Also by itself", and it isn't asked | "Also by itself": goals, the clock, a worker, a reviewer, a second opinion, automatic choice | Kimi: yes |
| Moves by itself, when an allowance is nearly used up | "Suggest it, and wait for my yes" | "Move them by itself", only between accounts that you ticked (when one allowance on an account is used up, another allowance on the same account stays usable without moving) | OpenRouter: yes. Google, Meta, Anthropic, Codex, xAI: unclear |
| Signs in for me | "Ask me each time" | "Yes, without asking", or "No, wait for me". See "If an account gets signed out" | Google: unclear |
| Also for other things | "Ask me each time" | The same two | Google, Z.ai, Meta, Anthropic, OpenAI: yes. Kimi, xAI: unclear |
| How it is paid | "Sign in", where there is a plan | "API key" | Meta: unclear |
| One old conversation (stage 12, Task 9b). It is picked for one link and not kept | The export file, or pasted text | "By its share link" | Anthropic, OpenAI: yes |
| Another program or service for this plan's key | Not at all | The key of the plan goes in there | Z.ai: yes |
| Contributor mode | Off | On | no |
| Private projects | "Public projects only", for free Gemini keys and keys of Moonshot and DeepSeek | "Private projects too" | no |
| Which program | Codex for GLM, DeepSeek and Meta's key | Claude Code; for DeepSeek also its Harness, for Meta Muse Code | no |
| Which hosts, at OpenRouter | "Only hosts that don't train with it", for every project and chat | "Any host for public projects", "Any host", or "Only hosts that keep nothing". How each is kept, and when nothing is sent: [OpenRouter](2026-12-27-openrouter-and-other-services.md), "Which hosts" | no |
| Without a fence | Off | On, for a program that has none. It is a right, so its sentence is always in sight | no |
| Handing a key over | "Not at all" | "Hand it to Muse", only for a program that takes no other address. In the plan for keys, too. Muse can perhaps take one: Meta's guide for its SDK sends it to an address on one's own Mac (`endpoint_transport` in its settings, with a word to show there). The trial of the plan for keys looks at that first. If it does, this choice isn't built | no |

**Every account works at any hour** *(decided by the owner on 2026-12-28: "no pause but optional setting for quiet hours")*, whatever the plan and the company. No question comes before the first night, and nothing is held back. **"Quiet hours"** is one setting under "More options", **Off** at first. Whoever turns it on picks two times (11 PM to 7 AM is filled in) and whether it is for all accounts or for some, or for one goal, which is chosen at that goal. In quiet hours nothing begins by itself; what is under way goes on to its end; what you start yourself runs. Work that waits because of it says "Goes on at 7 AM", with "Go on now". What a company says about work through the night stands only behind the little "i" of that setting, in one sentence with its link from the table above. It is no warning and no question. *(Confirmed on 2026-12-28 in [One page, several plans](2026-12-28-one-page-several-plans.md): **"Quiet hours"** is for agents only, while the phone's notice setting is called **"Notices at night"**. Settings > AI accounts includes Activity from each program.)*

**A choice with "yes" or "unclear" is always your own press,** also where you gave agents or the setup the right to change settings: an account that a company closed doesn't come back. It is a press in the window and no second question.

### If an account gets signed out

At each connected account (the AI companies, GitHub, connected tools) stands one setting:

> **If this account gets signed out, may your agents sign in for you?**
> **Ask me each time** · Yes, without asking · No, wait for me
> They use a sign-in that another app on this Mac has. With it they can do what you can do there.

The second line is always there, because this is a right. Under "More options" at the same account stands **"Also for things that Nonlinear has no way of its own for"**, such as fetching one old conversation, with the same three choices and "Ask me each time" at first.

- **"Yes" is given by your press only,** in the Mac's own window for a yes or no, for every account, tool and app alike. It counts for that one and is taken back in the same place.
- **The history has each use:** who, for what, when. The first one after a "Yes" makes one line of news: "agent-b signed in to Claude (work) for you."
- **A password, and a code that comes by message, are typed by you.** Nonlinear never has them, so no choice covers them. Then the page says: "Claude wants your password. Sign in here."
- **The agent never sees the words of a sign-in,** and nothing is disguised. A company's page and program see what they always see.

**How it goes. The account gets a new sign-in of its own, and nothing is copied.** Most of the time nobody has to do anything, because a program renews its sign-in itself. If that has ended:

1. The server asks the program itself whether the account is signed out. An agent's word isn't enough. Where a program can't say it, the run's own error has to.
2. By your choice it asks you, goes on, or waits. Whatever the account was working on rests.
3. The server starts the company's own command for signing in, with the account's own folder. The company's page opens in your browser, where you are signed in already. The other app that has a sign-in is your browser. If it wants a press, that is yours, see below.
4. The program is asked who is signed in now. If that isn't the same account as before, the new sign-in is ended again, and the page says "Your browser is signed in to another account". No address is shown or kept. **Muse has no command that tells it, and for Kimi and Grok it wasn't tried yet.** Silence isn't a yes, so there the work rests after a new sign-in, also with "Yes, without asking", and one line asks: "Kimi is signed in again. Is it still the same account?" with "Yes, go on" and "No, sign out". Beside it stands the other choice for that account: "Go on without my look", with "If your browser had another account, the work goes on there."
5. If it fails, it waits for you. How often it tries is a number under "More options": once at first, any number, or "Until it works", with a minute between two tries.

**The press on the company's page.** No plan gives an agent hands in your browser. So the trial only shows which of these three a company is:

- *The page needs no press,* because you allowed this program before. Then nothing is left for you to do.
- *It needs a press.* With "Yes, without asking" the page opens by itself, and Nonlinear says "One press here". The work goes on after it.
- *It wants a password or a code.* That is always yours, and the setting says "Claude always wants you there".

**Can two programs share one sign-in?** That is why nothing is copied. Many sign-ins are changed with each renewal, and then the other program's copy is worth nothing. This was looked up on 2026-12-27 and again on 2026-12-29. "Company" is what its own page says. "Users" are reports in public issue lists, which nobody at the company has confirmed there.

| Program | Company | Users | What stands at "Yes" |
|---|---|---|---|
| Codex | **No.** "Do not share the same file across concurrent jobs or multiple machines." One reason that it names for a new sign-in: another machine or job renewed first (`learn.chatgpt.com/docs/auth/ci-cd-auth`) | The same (`github.com/openai/codex-security/issues/2243`) | Where Codex's own sign-in would be used: "Codex can be signed out by this." |
| "Sign in with ChatGPT" | Each app has its own, apart from Codex's. It changes with each renewal, and two programs may not renew at once (`developers.openai.com/siwc/token-sharing-open-source/profiles-and-sessions`) | - | Nothing: no other app has it |
| Claude Code | **Yes among its own:** several sessions on one Mac, and its add-on for VS Code, share one sign-in and take turns in renewing it. **No for others:** another program that uses it can end it with "Login expired" (`code.claude.com/docs/en/troubleshoot-install`, `/vs-code`). It ends on a day, and "using Claude Code doesn't extend the login" (`/authentication`) | Several sessions sometimes signed each other out (`github.com/anthropics/claude-code/issues/80585`, `/108871`) | Where Claude Code's own sign-in would be used: "Claude Code can be signed out by this." |
| Antigravity | **Yes among its own:** the app, the command and its add-ons for editors share one sign-in (`antigravity.google/docs/install`) | Two renewals at once could take it out of the Keychain. Version 1.6.1 mends one such case by its list of changes; the report is still open (`github.com/google-antigravity/antigravity-cli/issues/1959`) | Nothing until the trial. Below version 1.6.1: "Update Antigravity first." |
| Grok Build | Nothing found. In the public source of version 1 its own processes take turns, and an old one is good for about a minute after a renewal, by a remark there | Less than three minutes (`github.com/AIExpedite/aiexpedite-local-terminal/pull/158`) | Nothing until the trial |
| Kimi Code | **Yes among its own:** all that run with one `KIMI_CODE_HOME` share its sign-in, and take turns in renewing it by the source (`configuration/env-vars`) | Several sessions once destroyed the sign-in of a tool, not that of Kimi. Mended on 2026-12-23 (`github.com/MoonshotAI/kimi-code/issues/4106`) | Nothing until the trial |
| Muse Code | **Yes among its own:** an editor that starts `muse acp` uses the sign-in of the command (`editors-acp`) | Nothing clear found | Nothing until the trial |
| GitHub, `gh` | Its page on when tokens end doesn't name `gh`. For apps like it: ten tokens for one person, app and set of rights, then an old one ends; one that isn't used for a year ends (`docs.github.com/en/authentication/keeping-your-account-and-data-secure/token-expiration-and-revocation`) | - | Nothing until the trial |
| Keys (GLM, DeepSeek, OpenRouter, all others) | A key isn't renewed | - | The setting isn't there. A key that ended needs a new one, and that is your press |

**"Also for other things"** is built by [the plan for tools and skills](2026-12-27-tools-and-skills.md), Task 13b, which has the way for one request with a sign-in of another app. A request to an address where that sign-in doesn't belong is always your press. This plan gives it the place, the three choices and the entries. There, too, no sign-in is ever renewed by us.

### Sign in with ChatGPT: a third way for OpenAI

OpenAI has a way in which an open-source app on one's own computer may use a person's ChatGPT plan. Nonlinear can be such an app. Read on 2026-12-27 and 2026-12-29 on OpenAI's pages and in its terms (in force since 4 November 2026). Nothing was tried.

**Which plans:** Plus and Pro are named on each of its pages. Go and Business are named on some, and in Business whoever runs it has to allow each app. No page says that Free, Enterprise or Edu work. So nothing is gray because of the plan, and the form says it beforehand. If OpenAI refuses the plan (its error `subscription_sharing_user_not_eligible`), the account says: **"Your ChatGPT plan can't be used in other apps. OpenAI decides that."**, with "Use an API key" and "Sign in to Codex". Nothing is tried again by itself, and no new sign-in is asked for, because neither would help.

| | Codex on the plan | **Sign in with ChatGPT** | API key |
|---|---|---|---|
| Who does the work | The program Codex | Nonlinear asks OpenAI itself, or starts Codex's app-server with this sign-in | Codex, or for chats Nonlinear itself |
| Paid by | The plan | The plan, up to the share that you give this app in ChatGPT | Real money |
| Needs Codex on the Mac | yes | **not for chats and small questions** | not for chats |
| Good for | Everything | Chats that just talk, small questions of Nonlinear's own; with Codex installed also work in a project | Everything |
| Several accounts | A folder for each | Beside each other, without folders | Any number of keys |

**In the form** it stands as the second of three: "Codex, included in your plan" / "Sign in with ChatGPT, included in your plan. No Codex needed" / "API key. Always real money". Under it one line says for whom it is and what it can't do: **"For Plus and Pro, maybe not for other plans. Preview: it makes no pictures, searches no files and runs no code at OpenAI."**

**What OpenAI leaves out in the preview,** as far as it matters here: pictures made, file search, code run at OpenAI, computer use, hosted connectors, searching for tools, sound and video, a limit for the length of an answer, a temperature. OpenAI keeps no conversation to go on with (`store: false`), so each request has the whole chat in it. **That isn't "nothing is kept":** OpenAI's page on data says that logs against misuse are kept for up to 30 days, and that `store` doesn't change that (`developers.openai.com/api/docs/guides/your-data`, read on 2026-12-27). It doesn't name this sign-in, so nothing is promised about it. It always answers as a stream. Tools of one's own go in named groups, or beside the question as extra ones. Web search depends on the model and the account. What isn't there isn't shown in "Tuning" for such a chat.

**What it is used for:**

1. **Chats in stage 12, first part, without Codex.** Nonlinear sends words and no tools, so "no model has a tool" is certain here and needs no trial of a program. Files and pictures can go along if the model takes them.
2. **Small questions of Nonlinear's own,** such as a title for a chat or which kind of work an issue is. That is work in the background, for which the terms want your "express consent". So it is a switch at the account, off at first and always in sight: "Nonlinear may ask small questions on this plan."
3. **Several accounts beside each other.** Each has a registration, a sign-in and a name of its own. You pick the account at each chat.
4. **Whoever has no Codex** starts here. The first-time setup offers it when Codex isn't on the Mac.
5. **A server of your own.** OpenAI's pages name it. The sign-in is made on the Mac, because the browser can only come back to the computer that it runs on. Then it goes to the server over SSH, and from then on only the server renews it. The Mac gets a sign-in of its own, so that the two never renew one and the same. Two things are missing at OpenAI today, by its page: ending the access of a sign-in that was moved, and showing what each computer used. The page of the server says the first one. **It isn't clear how that goes with the terms:** by section 1 a sign-in may be kept only locally and under your control, and not in a remote or managed place, while the page on servers of one's own describes exactly this move. So this use comes last. For apps that somebody else hosts or that cost money, OpenAI's page only points to a form.

**What it is not for.** By the terms, the plan is only for "the application they connected". So this sign-in never serves the address through which keys are counted, another program on the Mac, or a program that you build and test. Those need a key. Work for somebody else never runs on it: "Another user's activity must not trigger requests to the authenticated user's account."

**Moving between ChatGPT accounts by itself isn't there for this way.** An app "must not enable or encourage" "splitting usage, rotating accounts, or otherwise bypassing usage limits", and OpenAI can shut out the app that does. That would hit everybody who uses Nonlinear, not only the one who chose it. So this isn't a choice, as with every trick that puts all users at risk (rule 12 of the design). Changing by hand works, because OpenAI's own page for such apps describes several accounts of one person with a list to pick from (`developers.openai.com/siwc/token-sharing-open-source/profiles-and-sessions`); a chat that is used up doesn't offer another ChatGPT account, so that Nonlinear doesn't encourage it. Going on in Codex or on a key works, too. **One sentence says it, only at that choice:** "Codex accounts and keys move by themselves; accounts that signed in with ChatGPT don't, because OpenAI could shut Nonlinear out for everybody." OpenAI gives one and the same answer whether the plan is used up or only this app's share of it, and says not to guess. So the chat says "Your plan or this app's share of it is used up", with "Manage usage" first, then "Go on on a key". "Go on in Codex", on the same account, stands there too, with "This works only if your plan has something left".

**Money.** Beside the account stands, always: "If you let apps use credits in ChatGPT, this can go on with them when your plan is used up. Nonlinear can't see that switch." OpenAI has it off at first. The link leads to ChatGPT, Settings, Usage, where each app also has its own share of the week.

**How the sign-in is kept.** This is the one sign-in for an AI plan that Nonlinear holds itself, because OpenAI gives it to the app and to nobody else. It stands in the Mac's Keychain, like a key. Only the server reads it. It is in no log, answer, history or backup, and no agent and no page gets it. The pass for one request is good for an hour. The one that renews it is good for 30 days and is replaced each time, so whoever doesn't open Nonlinear for 30 days signs in again. Only one part of the server renews, one at a time.

**What Codex's app-server gets.** With it, work in a project runs on this sign-in, in stage 12's second part. OpenAI's page puts the hour's pass into its environment. By OpenAI's own list of settings Codex hands names with TOKEN in them on to every command that it runs, so an agent would have it. So we try another way first: **the app-server talks to a pass-through in Nonlinear's server,** as Codex does with your own models, and gets a word that is good for this one run. The server puts the real one on. Then nothing has to be started anew each hour. It serves this one app-server and nobody else, so it is no general way in, which the terms rule out. *If that doesn't work:* OpenAI's way, with the name left out for every command, started anew when the hour is over; the conversation goes on by its number. Whether a turn that takes longer than an hour lives through that is a question for the trial.

### What can cost money although you are signed in

Beside each account stands one line, if there is something to know. Nonlinear can't see these switches.

- **Kimi:** "Leave Extra Usage off in your Kimi settings. If it is on, Kimi goes on with paid balance when your plan is used up."
- **Grok:** "Grok uses credit that you bought once your week is used up. Leave Auto Top-up off." Models of other companies inside Grok cost credit from the first request. They stand apart in the list, with that sentence, and are used only after you turned them on for the account.
- **GLM:** "If you bought a Credits Pack, Z.ai uses it by itself when your plan is used up." And at the field: "Make this key under your plan, and make a new one. Keys from before 16 October 2026 can also take money from your balance."
- **Muse:** nothing. It waits until its limit is over.

### Where each one shows

| Place | What happens there |
|---|---|
| The form to add an account | Nine companies and "Another service", then two ways. See Task 3 |
| "AI accounts" | One line for each account, with each of its allowances (stage 1b, Task 18b) as a line of its own, tightest first and never an average. "Not known" where the program can't say who is signed in or how much is left, with "Ask again" only where asking helps |
| Crew, and the form for an agent | The list "Runs on" has them. A program whose hooks weren't seen to work says "Nonlinear hears of it only by its commands and the files it saves", as Antigravity does today |
| Usage and stats | Uses stage 1b's `Allowance` (Task 18b). Muse by `muse usage`. Kimi by its local server and GLM by one question to Z.ai, each only after its trial has shown it. Until then, and for Grok: `AllowanceLeft::NotKnown(NotKnownWhy::NotTold)` ("Not known", with "Nonlinear can't ask Kimi yet how much is left" and a link to the company's page). Tokens: not counted at first, and it says so |
| Chats that just talk (12a) | "Sign in with ChatGPT" always: no program is started and no tool is sent. The programs only where the trial showed that the program has no tool then. That is what such a chat is, and it is for the safety of the Mac. Kimi and Grok each have a way that could do it, see "What a program may do without asking". Until it is shown, and for Muse, they come with 12b, where you are asked. The same goes for Gemini on a Google plan, if the trial of stage 12 finds no refusal for everything (its Task 13). Kimi's way also needs 12b's part that speaks ACP |
| Chats that work in a project (12b) | Over ACP, as Antigravity does. If it wasn't shown that the program asks first, its sentence stands at the box |
| Runs by themselves (6b) | Every program. At first only inside of the fence that stage 6 has for it, which keeps a run in its own copy. For a program without one, the account has the choice "Also without a fence", off at first: "Then nothing keeps it from changing files elsewhere on your Mac." Kimi on a plan: as you chose for the account, and over ACP. Google in Antigravity: "Also by itself" at first. Muse by `muse exec`, because ACP takes no key and can change with each release |
| An agent on one of them that asks a model of this Mac | Works like for everybody else, through `non` |
| Moving to another account when an allowance is full | By hand, by a suggestion, or by itself: for every company that has two accounts here, but not between two that signed in with ChatGPT. By itself is off at first, for each company apart. When one allowance on an account is used up, the account itself isn't: work for models covered by another allowance of the same account stays there |

## Choices made in this plan

- **The programs that we know are a closed list in the code.** One that the owner adds is a row of its own beside it, by the owner's press in the Mac's own window. So no file decides what is started, an agent only where the owner gave that right, and the owner isn't held back.
- **Which program for GLM, DeepSeek and Meta's key.** GLM stays in Claude Code for the accounts that are there. New accounts choose. Codex stands first, because OpenAI supports other companies' models there. Claude Code is the second, and its second line says that Anthropic doesn't support this. All three companies document both.
- **No made-up "signed in".** One could look for the file with the sign-in in Kimi's or Grok's folder. That it is there doesn't say that it is good, and we never look at sign-ins. The line says "Signed in on 3 January, as far as Nonlinear knows" from the day of a run that worked, and "Not known" before that.
- **Muse over ACP for talking, by `muse exec` for running alone.** `muse acp` may change in any release, and can't take a key. If a new version breaks it, the chat says what the program said.
- **Removing a Kimi account** first signs it out over ACP (`logout`), because Kimi has no command for it. That takes the sign-in off this Mac. Then its folder goes to the Mac's Trash. Nothing that we found ends it at Kimi, so the question says that you can take the device away on Kimi's page.
- **Hooks don't stop anybody.** Kimi's, Grok's and Muse's could refuse a command. Ours still never block, as `AGENTS.md` says. What must not happen is held by the run's own fence.

## Answered by the owner on 2026-12-27

"Let them choose what they want to do with each provider, we shouldn't limit capability beyond how its already limited by the provider." So the questions of this plan are choices on the screen now. Rule 12 in 2.1 of the design has it for all of Nonlinear.

| It was asked | It is now |
|---|---|
| May Kimi's plan do work without you? | A choice for each account, "Only what I start and follow" at first |
| Muse's Contributor mode? | A choice for each account, off at first |
| May another app start Grok? | Nothing to choose. xAI's page on Grok Build says that it may be used "interactively, headlessly in scripts or bots, or through the Agent Client Protocol (ACP) in other apps" |
| Only accounts that are added, or also the sign-in that is on the Mac? | Both. "Sign in anew" at first |
| Gemini's plan for work by itself? | A choice for each account, off at first. Found since: Google's own terms now allow its unchanged program without a window, also when another program calls it. An answer in Google's forum of 2 November says no for personal plans. So it isn't clear, and stays off at first. **Changed on 2026-12-28:** `antigravity.google/docs/faq` and section 6 of `antigravity.google/terms` say in plain words that running unchanged Antigravity without a window, calling it as a tool or subagent from another harness too, is permitted. So Google's plan in Antigravity now begins with "Also by itself" and has no warning |
| Which rules of companies are shown? | Only where an account is at risk, in one sentence, when that choice is picked. "Otherwise there's no reason to show every rule for everything all the time" |
| May an agent sign in for you? | A choice at each account: "Ask me each time" at first, "Yes, without asking", "No, wait for me". Where the company's page wants a press, "Yes" opens it and says "One press here" |
| OpenAI's term on moving between accounts? | Kept, for accounts that signed in with ChatGPT and for no others: OpenAI could shut the app out for everybody. You and whoever builds it read the terms once in full before the trial |
| "Sign in with ChatGPT" on a server of your own? | Last of all its uses |
| What about a program that nobody tried? | It can be used, and says "Not tried yet. It may not work" |

## For the owner to decide

| | My pick | If you say nothing |
|---|---|---|
| 1. **Which one is tried first?** Each trial needs a real account of yours for about ten minutes. Buy nothing for this | OpenRouter with a free model, because it costs nothing and needs only a sign-in. Then whichever of the others you have already, else Kimi, Grok, Muse | That order |

# The build plan

## Global Constraints

Those of 1b hold, those of 12a and 12b where a chat or a run is built, and:

- **Only the company's own program, unchanged, with its own sign-in.** No form of ours for a sign-in, and none is copied, read or moved. *One exception, because the company made it for apps:* "Sign in with ChatGPT" gives Nonlinear a sign-in of its own. It is kept like a key. To a server of your own a new one goes, made for it.
- **Nothing of a name in a program's answer** is shown, logged or kept: no address, no account number. What a program says about a limit is shown with those taken out.
- **A company's rule is never enforced by us, and is shown only where an account is at risk,** when that choice is picked. Nothing is refused, hidden or grayed because of what a company says, or because we worry. The one thing that isn't there because of a company's terms binds Nonlinear itself: moving between accounts that signed in with ChatGPT. What is refused has its reason in this plan: the program can't do it, it costs money, or the Mac isn't safe.
- **We hide nothing from a company either.** No request says that it comes from another program, and no lock of a company is got around. Whether agents may sign in for the owner is a choice at each account (Task 3b). Using another app's sign-in for a single request belongs to the plan for tools and skills, by the same choice.
- **Only the owner makes these choices,** and can give the right to an agent, a project or all. Four things stay a press of the owner's each: an account or a key that goes in, money and its limits, a choice that puts an account at risk, and giving one of these rights away. The first, second and fourth are confirmed in the Mac's own small window. The third is one press in our window, because nothing asks twice there.
- **"Not known" is an answer.** No number is guessed, and none is taken from another program.
- **Every run on a plan goes through `non run`,** which takes out what costs money. Every new program brings its names for that list, in the same pull request.
- **No agent starts one of these programs** while building. The tests use small stand-ins. A real one is started only in a trial, by the owner or by a command that stands there word by word.
- **No name of a model in the code.** Families ("Kimi", "Grok") are names of programs, as "Claude" is today.
- **Each task that changes a table has a new numbered file of its own,** called `NNNN_….sql` here. A file that is in main is never changed.
- **What takes something back is in the Keychain before it is in the database:** `taken_back`, as the plan for keys describes it under "What an old backup can't give back". If the database is older than that, every choice here that costs money, gives a right, puts an account at risk or lets private things go out is back at its first setting, and one line says so. Whichever of the two plans is built first makes it.
- **Two windows, one setting:** a change says which state it was made from (`seen`). If it was changed meanwhile, nothing is saved, and the window shows what it is now and what was wanted, with "Save mine" and "Leave it".
- **One entry, one reader, one trial, one walk.** A `match` over all programs outside of the table and the readers is a mistake, and a test looks for it.

## The walks

Behind "Add and sign in…" a walk begins, in the form of stage 2's Task 10b: one thing on each page, a look after each step, and what to try first when it doesn't work. The form in two steps (Task 3) stays before it, and leads there with the company and the way already picked. **Whoever builds a program brings its walk,** in the same pull request: `crates/wire/walks/<name>.json` and its `WalkWork` in `crates/server/src/walks/programs.rs`, with its tests in `crates/server/tests/program_walks.rs`. **If stage 2's Task 10b isn't there yet,** the form shows the same steps as one plain list, `walk_of` says `Owed` with this plan's name, and the walk follows as a small piece of its own. All stand in the chapter `AiAccounts`. Claude, Codex, Gemini and GitHub are stage 2's Task 10d. A walk for a key belongs to the plan for keys, and another service or program to the plan for OpenRouter.

`Connection` gets `ChatGpt`, because that way has no program. `AiAccount(AiProgram)` takes Kimi, Grok, Muse and DeepSeek's Harness as soon as they are in the table, and `walk_of` doesn't compile until each has its walk. GLM runs in Claude Code or Codex and has a key of its plan, so it gets `PlanKey(Company)`.

**`kimi`, `grok`, `muse`:** the same steps, and what differs is below.

| Step | Looked at by | Most likely goes wrong, and what to try first |
|---|---|---|
| 1. The program is on this Mac. Else "Get it" opens the company's page with its own line for Terminal | It answers with its version | It was installed while Nonlinear was open, or lies in a folder of its own. "Look again", then "Show me the file" |
| 2. "Sign in anew" or "Use the sign-in that is on this Mac" | The choice | |
| 3. Sign in: Terminal opens with the company's command, and its page in the browser | The command has ended well. **Who is signed in Muse doesn't tell, and for Kimi and Grok it has to be tried.** Until then this step says "You say so", and why | The browser is signed in to another account. Change it there, then "Again" |
| 4. What this account may do: by itself, sign in for you | The choices are saved | |
| 5. Nothing: Nonlinear puts its hooks in | They are in the file, and nothing else in it has changed | The file can't be read. It is left alone, and the page names the line |

The account says "Works" only after the first real run, because no look before that is free of the plan. Until then: "Signed in, as far as Nonlinear knows".

| Walk | Get it from | What differs |
|---|---|---|
| `kimi` | `www.kimi.com/code/docs/en/kimi-code-cli/guides/getting-started.html` | A code stands in Terminal and goes into the browser page. An older Kimi program with the same name can be in the way: its page has a line that mends this |
| `grok` | `github.com/xai-org/grok-build`, user guide 01 | A key in Grok's own settings goes before the sign-in, and Nonlinear can't see it. So step 2 says it at "Use the sign-in that is on this Mac" |
| `muse` | `dev.meta.ai/docs/muse-code` | Step 3 can be looked at: `muse usage` shows the plan. If it doesn't, a stored key may be in use. Step 4 has Contributor mode, too. One account for the whole Mac |

**`glm`:**

| Step | Looked at by | Most likely goes wrong, and what to try first |
|---|---|---|
| 1. Codex or Claude Code, and it is on this Mac | It answers with its version | As above |
| 2. Make a key under the plan, on Z.ai's page | You say so | It is a key of the other kind, which takes money from the balance. The button leads to the plan's own page (`docs.z.ai/devpack/tool/claude`) |
| 3. Paste it. The app draws the field | Nothing, Z.ai's pages have no such question: "Saved. Whether it works shows at the first answer" | It was copied with a piece missing, or is from before 16 October 2026 |
| 4. What this account may do | The choices are saved | |

**`deepseek`** has one step of its own, the program (Codex, Claude Code or the Harness, from `github.com/deepseek-ai/deepseek-harness`), and goes on with the walk for its key.

**`chatgpt`:**

| Step | Looked at by | Most likely goes wrong, and what to try first |
|---|---|---|
| 1. "Continue with ChatGPT" opens OpenAI's page. What it gives: your plan for this app, your name, your picture and your address of mail. What it doesn't: your conversations and what ChatGPT remembers of you | The answer came back, signed by OpenAI, with the right for the plan in it | "No" was pressed at the plan, or a workspace doesn't allow it: "You are signed in, but not with your plan". Again, or ask whoever runs the workspace. The plan itself is refused: "Your ChatGPT plan can't be used in other apps. OpenAI decides that.", with "Use an API key" |
| 2. How much of the week this app may use, in ChatGPT's settings, and whether credits may be used | You say so. Nonlinear can't see it | The app isn't on the page yet. Ask one question first, then look again. Whether that is the reason isn't on OpenAI's pages; the trial looks at it |
| 3. What this account may do: small questions, by itself | The choices are saved | |
| 4. Nothing: OpenAI's list of models for this account | The list has at least one | The access ended there. Begin again at step 1 |

**"Take this connection away"** says for each what ends and what stays. *Kimi:* signed out over ACP, then its folder goes to the Mac's Trash; at Kimi it is ended only on Kimi's page. *Grok, Muse:* signed out by their own command; for Muse that also takes a stored key away. *GLM:* the key goes out of the Keychain. "This doesn't end the key at Z.ai. Delete it there, too." *ChatGPT:* the access is ended at OpenAI; if that isn't sure, the page says where it is ended in ChatGPT.

## Review Focus

1. **An account from before, a hook from before.** The words in saved settings, readings and other people's files are the old ones. All three have to go on. Pinned in Task 2.
2. **A Grok session with Claude's hooks.** It must not show up as a session of Claude. Pinned in Task 1.
3. **A key that nobody sees:** stored in Muse, or in the settings of Kimi or Grok. Either it can't be there, or it says so and waits for a press. Pinned in Tasks 4 to 6.
4. **A program that isn't there, hangs, or answers in a new form.** One line says so, and the other accounts don't wait for it. Pinned in Tasks 2 and 4 to 6.
5. **A choice that puts an account at risk** shows its one sentence when it is picked, holds for that one account, and nobody else sees a rule. Pinned in Task 3.
6. **An account that seems to be signed out:** an agent or a text can't get a sign-in made, and none is copied. Pinned in Task 3b.
7. **Nonlinear holds a sign-in of its own at OpenAI.** Nobody but the server gets it, and one renewal at a time. Pinned in Task 8b.
6. **Muse's two general variables.** `git` and `gh` have to find their settings in a Muse run. Pinned in Task 6.

## File Structure

```
crates/wire/src/programs.rs          AiProgram with its entry (Facts), Company, Pays, WAYS. No reading, no starting
crates/wire/src/{window,paid,hooks}.rs   what was there about programs goes; the forms of hooks stay in hooks.rs
crates/wire/src/company_says.rs      what each company says: SAYS, and the choices they belong to
crates/core/src/accounts.rs          company and way of an account; old ones are read as before
crates/core/src/account_choices.rs   what the owner chose for an account or a key
crates/server/src/programs/          mod.rs (looking, asking), answers.rs (what each says, one function each)
crates/server/src/hooks/             mod.rs, json.rs, toml.rs, own_file.rs: one for each form of file
crates/core/src/may_sign_in.rs       may agents use a sign-in, at each account, tool and app: the one store. crates/server/src/signs_in_again.rs makes a new sign-in
crates/server/src/chatgpt/           "Sign in with ChatGPT": signing in, renewing, models, asking
crates/server/src/usage/muse.rs      `muse usage`
crates/wire/walks/, crates/server/src/walks/programs.rs   kimi, grok, muse, glm, deepseek, chatgpt: once stage 2's Task 10b is there
crates/app/src/sign_in.sh            one script for all, with the command from the table
web/src/screens/crew/account-add/    the form in two steps
web/src/parts/company-says.tsx       a choice, its second line, and the one sentence when it puts the account at risk
scripts/company-says.sh              lists entries that were read more than ten months ago
docs/mockups/more_programs.py        the drawings
docs/notes/programs/                 kimi.md, grok.md, muse.md, glm.md, deepseek.md, chatgpt.md: each trial
```

## What can run side by side

```
1 Grok and Claude's hooks (now)
2 the table ─┬─ 3 what they say, form ──┬─ 4 Kimi ─┐
  drawings ──┘                          ├─ 5 Grok ─┼─ 9 prove it
                                        ├─ 6 Muse ─┤
                                        ├─ 7 GLM ──┤
        the keys' plan, part A ─────────┴─ 8 DeepSeek ┘
after 3, beside all of these: 3b agents sign in for you
the owner's trial (now) ─ 8b Sign in with ChatGPT, after 3 and the Keychain; its chats with 12a, before Codex is ready there
```

**What it needs from others.** Task 1: nothing. The walks: stage 2's Task 10b, and nothing waits for it. Task 2: 1b's accounts (its Task 16 and what came after it) in main. The step "in chats" of Tasks 4 to 7 needs 12a or 12b. Everything on a key needs part A of the plan for keys.

**What changes in other plans,** by whoever builds them: stage 12's table of what each program can and its ACP task get the three new ones; stage 6 asks the account whether it may work by itself, in place of its decision 5 (Google's Antigravity plan now begins with "Also by itself", Kimi's and "Sign in with ChatGPT" with "Only what I start and follow"); the suggestion and the switch for a full allowance count for every company; 1b's "Usage and stats" and "AI accounts" use stage 1b's `Allowance` (Task 18b), with `muse usage`, and `AllowanceLeft::NotKnown(NotKnownWhy::NotTold)` for Kimi, Grok and GLM as long as no trial has shown a way. Stage 6 and stage 12 ask `may_do_all` before a program works alone, with you, or in a chat that just talks. The plan for tools and skills asks for another app's sign-in by the choice of Task 3b, and has its sentences about companies from the one table here. 6c (`2026-12-27-who-does-what-and-ways-of-working.md`) reads `by_itself` and `MovesByItself` for its choice between accounts, and adds a `Choice` of its own for changing a program's text. The same plan already asks which companies may see private projects; the second lines at "Private projects too" are the same as there.

---

### Task 1: A Grok session isn't one of Claude
**Files:** Modify: `crates/non/src/hook.rs`. Test: `crates/non/tests/hook.rs`, `crates/non/src/hook_tests.rs`

It can come before everything else: it concerns any Mac with Grok Build and our hooks in Claude Code. None of it was tried with a real Grok. Read again on 2026-12-28, for Grok in Terminal:

| What each hook gets | From where we know it |
|---|---|
| The variables `GROK_HOOK_EVENT`, `GROK_HOOK_NAME`, `GROK_SESSION_ID` and `GROK_WORKSPACE_ROOT` | Grok's page |
| On standard input `hookEventName`, `sessionId`, `cwd`, `workspaceRoot`, and for a tool `toolName` and `toolInput` | Grok's page |
| `hook_event_name` as well, with the word that Claude Code has for the event, such as `SessionStart`. `hookEventName` has Grok's own, `session_start` | The guide in Grok's repository. The page doesn't say it |
| `CLAUDE_PROJECT_DIR`, always | The same guide. The page doesn't say it |
| `session_id`, `transcript_path`, `tool_name` and most of the others once more as Claude Code writes them | Only the source, `xai-grok-hooks/src/event.rs` |

So Grok looks like Claude Code in all that our hook goes by. What Claude Code doesn't have is the variable and `hookEventName`, and only both together show a Grok session.

**Not settled: the Agents Window,** Grok's app with a window of its own. By its page it runs Claude Code's hooks too, on from the start. It gives them other signs: the variable `CURSOR_VERSION`, and `cursor_version` on standard input. It names neither `GROK_HOOK_EVENT` nor `hookEventName`, so this task doesn't notice it. It writes `session_id` at the start and the end of a session, and `hook_event_name`. How it spells the event for a hook of Claude Code isn't written there. Its own names are like `sessionStart`: with that one it wouldn't be signed on as Claude, with `SessionStart` it would. The same check would do for it, with those two signs. By their names the Cursor editor may give them too. So whoever builds it reads Cursor's page first.

- [x] **Step 1: Write the failing tests:** `non hook --program claude` with `GROK_HOOK_EVENT` in its environment signs nobody on, reports nothing, prints nothing, exits 0 within the same time as always; the same for `--program codex`; without that variable all is as before; a Claude session that was started from inside a Grok session still has that variable and is heard, because `hookEventName` isn't on its standard input.
- [x] **Step 2: Run, implement, run. Commit.** `git commit -m "non: don't take a Grok session for one of Claude"`

### Task 2: One table, and nothing looks different
**What the code uses on 2026-12-30.** `AiProgram::ALL` and `facts()` in `crates/wire/src/programs.rs` describe the programs. The wire type tests also write `web/src/wire/programs.json`. Company IDs match the key service catalog in `crates/server/src/keys/companies.rs`. The server returns the programs it found in `Accounts.found`. A command typed by the owner is the label of an `other` account. The app never runs it to check for a sign-in.

Accounts are still one JSON setting. Keep `WhichAccount`, the existing numbers, and `own_key` for a GLM plan in either supported program. This needs no table change. The key service stores chat keys separately. The program-specific readers stay with the server. Only an answer they recognize can confirm a plan.

- [ ] **Step 1: Write the failing tests:** a settings row, a folder name, a limit reading and a hook command as they are written today, byte for byte in the test: all are read, shown and found again; `every_program_has_its_own_word_and_command`; `every_variable_that_costs_is_taken_out` goes by the table, but for `ANTHROPIC_CONFIG_DIR`, which the helper points to an empty folder for Claude Code; `no_file_but_these_names_a_program`: a search through `crates/` for `AiProgram::` with a short list of files that may; what `non run --help` and the four pages of Settings say is as before, compared with a copy taken beforehand; the script that signs in is made from the table and starts with exactly today's words for the three; a command in the table has only letters, digits and `-`; an `Own` is refused by name until its task is built, and is never read from a file or an import; **`what_nobody_tried_may_do_everything`:** `may_do_all` is true for whatever isn't in `held`, for an `Own`, for a version that can't be read, for 3 where 2 was shown and for 0.149 where 0.148 was, and false only for the pair that was shown. No page asks it before Task 3; `no_way_to_let_everything_through`: `--always-approve`, `--yolo`, `--auto` and `danger-full-access` stand in no command of the table.
- [ ] **Step 2: Run, implement, run.** One pull request that moves and changes nothing. *If the page looks different anywhere, it isn't done.* **Commit:** `git commit -m "wire, server: keep what is known about each AI program in one table"`

### Task 3: Where an account is at risk, the choices, and the form for nine companies

For the agent’s Runs on picker, show the price beside each model and the highlighted model’s details and link with `formatModelPrice` from [The list](2026-12-27-openrouter-and-other-services.md#the-list), Task 3.

**First pass.** The drawings are in `docs/mockups/companies.py`. The existing `account-add.tsx` chooses the company and method. It opens `LiveAddKeyDialog` for that company only. The first start, account list, agent picker, usage and hooks use the same program names. The existing account and pause choices work on account labels. Automatic moves, unattended work, sign-in on your behalf and Task 8b are separate work.

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 17 says which version of each program last worked, and shows the maker's own command.*

**Files:** Create: `docs/mockups/more_programs.py`, `crates/wire/src/company_says.rs`, `crates/core/src/account_choices.rs`, `NNNN_account_choices.sql`, `web/src/parts/company-says.tsx`, `web/src/screens/crew/account-add/`, `scripts/company-says.sh`. Modify: `accounts-page.tsx`. Test: `crates/wire/tests/company_says.rs`, `crates/core/tests/account_choices.rs`, `web/tests/{company-says,account-add}.spec.ts`

**Interfaces. Produces:**
```rust
pub enum AtRisk { Yes, Unclear, No }                                      // by the company's own words
pub enum Choice { WorksByItself, MovesByItself, SignsInForMe, OtherThings, HowItIsPaid, AnotherProgram, ContributorMode, PrivateProjects, WhichProgram, HandTheKeyOver, WhichHosts, WithoutAFence, ByShareLink, StraightByTailscale }
pub enum SaysBy { Ai(Company), Tailscale }                                // a service that can suspend an account is an entry here, whether it sells models or not
pub struct Says { pub id: &'static str, pub by: SaysBy, pub at_risk: AtRisk, pub picked: Option<(Choice, Set)>, pub pays: &'static [Pays], pub only: Option<AiProgram>, pub free_key: bool,
                  pub sentence: Option<&'static str>, pub found: &'static str, pub address: &'static str, pub read_on: Date }   // `sentence` is there for Yes and Unclear, and for No never
pub const SAYS: &[Says];                                                  // the two tables under "What a company says"; the only place with such a sentence
pub const MEANS: &[Means];                                                // the second line of a choice: company, choice, set, the few words. Never a rule
pub fn risk(what: &What, choice: Choice, set: Set) -> Option<&'static Says>   // pure. `What`: company, program, how it is paid, whether a key is a free one
pub fn at_first(what: &What, choice: Choice) -> Set                       // pure: never one that `risk` knows, but for "API key" at Meta, where there is nothing else to pick on a key
pub struct ChoiceView { pub choice: Choice, pub set: Set, pub at_first: Set, pub ways: Vec<WayView> }   // the page gets a choice in no other form
pub struct WayView { pub set: Set, pub means: Option<&'static str>, pub risk: Option<RiskView> }         // `RiskView`: sentence, company, address. No day, and no entry with No
OwnerOp::QuietHours { lines: Vec<QuietHours>, seen: Option<Ms> }                      // the whole list, empty (Off) at first. `QuietHours { from_to: (u16, u16), for_whom: QuietFor }`: minutes after midnight on this Mac (11 PM to 7 AM filled in), for all accounts, for some, or for one goal (`Goal(i64)`, added at the goal's yes, stage 6). One list, and whatever holds for a start counts
pub fn by_itself(works: Set, quiet: &[(u16, u16)], now: Ms, zone: &Zone) -> ByItself   // pure. `quiet`: those lines of the list that hold for this start (its account, its goal, all). It waits until none of them holds. enum ByItself { Yes, No, NotBefore(Ms) }: what the plan for who does what asks
pub enum AccountOrKey { Account(AccountRef), Key(i64) }                    // `AccountRef` stands in Task 2
OwnerOp::Choose { of: AccountOrKey, choice: Choice, set: Set, seen: Option<Ms> }            // the only way to change a choice, of an account or a key; one line in the history, with an undo
```
`SignsInForMe` and `OtherThings` stand in this list only so that the table can name them. They are kept and changed by Task 3b alone, because GitHub and connected tools have them too, and `Choose` refuses them. It refuses `ByShareLink`, too: that one belongs to a single link in stage 12's Task 9b, which takes its sentence from here by `risk`. `StraightByTailscale` is the same kind of thing: it is picked in "Where it runs", Task 6, and only its sentence comes from here. `MovesByItself` and its suggestion are built with the accounts of 1b. This task gives them their entries and the place where the choice is kept.

- [ ] **Step 1: The drawings,** light and dark, at 1440 × 900 and 960 × 640, with the pieces in `kit.py`:
  - `AddCompany`: the first step. "Whose AI?" Nine tiles in three columns (two when small), each one line high, and under them "Another service…" and "Another program…" as one quiet line: name, and in gray what is there ("2 accounts", "not on this Mac"). Those you have come first. No text else.
  - `AddWay`: the second step, one company. Two choices beside each other: "Sign in. Included in your plan" and "API key. Always real money, inside your limit". Under the picked one at most two sentences: what is special about this company. Then the name. The button says what it does: "Add and sign in…", "Next: the key…".
  - `AddWayOne`: DeepSeek. "Sign in" is gray: "DeepSeek sells no plan. Signing in to its own program wasn't tried yet." After Task 8's trial it can be picked: "Only with DeepSeek's own program. It spends the money that you paid in."
  - `CompanySays`: a choice in its four states: the first one picked (nothing else is there), the other one picked with its sentence and "Read it at Kimi", the same with "isn't clear", and later on the account's page with the little "i", closed and open. One more with a second line and no rule.
  - `AddWayKimi`: "Only what I start and follow" picked, and beside it the same with "Also by itself" picked and Kimi's sentence. `MayDoAll`: the sentence "Kimi can change files and run commands on this Mac without asking you." at the account, in "Runs on" and at the box for writing. `AddWayMuse`: Contributor mode off or on, with its second line. `AddWayGlm`: "Key of your plan" stands in the place of "Sign in", and Codex or Claude Code under it.
  - `AddWayOpenAi`: three ways, with the line about the plans and the preview at "Sign in with ChatGPT". `ChatGptRefused`: "Your ChatGPT plan can't be used in other apps. OpenAI decides that.", with the two other ways. `ChatGptAccount`: its page, with small questions, the line about credit, and "Manage usage". `ChatGptFull`: "Your plan or this app's share of it is used up", with "Manage usage" and the two other ways on.
  - `SignsInForYou`: the setting at an account with its second line, and "More options" open. `SignedOutAsks`, `SignedOutWantsYou` ("Claude wants your password. Sign in here"), `SignedOutOther` (the browser has another account), `SignedOutSame` ("Is it still the same account?"), and the one line of news.
  - `AddWhichProgram`: DeepSeek with Codex, Claude Code and its Harness, each with its second line. `AddWhichSignIn`: "Sign in anew" or "Use the sign-in that is on this Mac".
  - `AccountChoices`: the window of one account with all its choices, quiet. `AccountMovesItself`: "When an allowance is nearly used up", for a company with two accounts, before and after "Move them by itself" is picked. `AccountLimited`: a company limited the account, in its program's words.
  - `AddNotThere`: the program isn't on this Mac: one sentence, a link to the company's own page, no button of ours that installs.
  - `AccountsMany`: the accounts page with nine accounts of six companies, with "Not known", with the line about money, and with one that says "Not tried yet. It may not work". No mark for a rule, whatever was chosen.
  - `ChangedMeanwhile`: a choice that another window changed, with "Save mine" and "Leave it".
  - `HooksMany`: the hooks page with six programs. `AgentRunsOn`: the list "Runs on", grouped by company once there are more than six. `UsageNotTold`: a program that doesn't tell.
- [ ] **Step 2 (owner):** yes or no.
- [ ] **Step 3: Write the failing tests for the table and the choices:** `it_says_that_it_may_do_everything`: with `may_do_all`, the server's answer for the account, for "Runs on" and for a chat has the sentence with the program's name, and without it none of the three has; one that was shown only without tools has it at the account, Claude Code and Codex have it nowhere as long as Nonlinear doesn't start them for work, and Antigravity has it from now on; `nothing_rests_at_night_until_quiet_hours_are_on`: every account works at any hour at first, whatever the plan and the company, with no question before the first night; `a_line_for_one_goal_leaves_the_line_for_all_accounts_as_it_is` (11 PM to 7 AM for all, 8 AM to noon for one goal: at 9 only the goal waits, at midnight all do); `quiet_hours_hold_back_only_what_begins_by_itself`: off at first, 11 PM to 7 AM filled in when turned on, for all accounts or for some, what is under way goes on to its end, what the owner starts themselves runs, and waiting work says "Goes on at 7 AM" with "Go on now"; `every_entry_with_yes_or_unclear_has_a_pick_and_a_sentence` (except Anthropic's night entry, which stands only behind the "i" of "Quiet hours", with no warning and no question), and one with "no" has neither; `the_second_window_is_told_what_changed` and saves nothing until it says so; `an_old_state_gives_back_no_right`; the usual sign-in of a program has its own choices; `the_first_choice_never_shows_a_rule`: for each company, program, way to pay and choice; `picking_the_risk_shows_one_sentence_and_no_day`; `an_entry_with_no_never_leaves_the_server` in no answer to the page; `a_second_line_is_no_rule`: it says what is done, is at most 100 characters long and names no punishment; `an_entry_read_a_year_ago_is_on_the_list_of_the_script`, with the clock of the test set to 366 days after its day, so that no test begins to fail by the calendar; `no_sentence_about_a_company_stands_elsewhere`: a search through `crates/` and `web/src/` for the addresses in the table; no sentence has "you may not", more than 140 characters or an address that isn't `https`; a choice holds for one account and not for the next of the same company; only the owner can choose, no agent, no `non`, no import; `a_choice_at_risk_is_never_given_away`: with every right given, an agent and the setup still can't pick one with "yes" or "unclear"; `by_itself` with quiet hours on at 10:59 PM, 11 PM, 6:59 AM and 7 AM, over both changes of the clock, with quiet hours that don't cross midnight and with quiet hours off or for other accounts; an account from before gets what comes first (Google's plan in Antigravity begins with "Also by itself" with no warning, Kimi's with "Only what I start and follow"); after an old state came back every choice of the four kinds is at its first setting; **nothing is refused because of an entry:** with each choice turned the other way, the account, the runner and the list for an agent take it.
- [ ] **Step 4: Write the failing browser tests:** with the first choice nothing about a rule is there, in the form, at the account and at a key; one press on the other one brings its sentence right under it, and no window asks; back on the first one it is gone; later it is behind the "i", which can be reached and read by keyboard and VoiceOver; no list and no Inbox has a mark or a reminder; the link opens the company's page in the browser; two steps, "Back" keeps what was picked; by keyboard alone, with VoiceOver, small and dark; a gray way can be reached and reads its reason; "API key" leads to the form of the plan for keys, and until that is built it isn't there at all; what an account costs beside its plan is always visible, not behind a press; one Muse account, then a second: gray with its reason; the names that are offered are free ones.
- [ ] **Step 5: Run, implement as drawn, run.** Two pull requests: the table with its choices first, then the form. Because a choice can be undone, the random walk runs too: `PROPTEST_CASES=500 cargo test -p nonlinear-core --test undo_walk`. `scripts/company-says.sh` lists what is older than ten months, and the notes for a new version name it. **Commit:** `git commit -m "core, web: say where an account is at risk, and let the owner choose"`, then `git commit -m "web: add accounts of more companies in two steps"`

### Task 3b: May your agents sign in for you?
**Files:** Create: `crates/core/src/may_sign_in.rs`, `NNNN_may_sign_in.sql`, `crates/server/src/signs_in_again.rs`, `web/src/parts/may-sign-in.tsx`. Modify: the pages of an AI account, of GitHub and of a connected tool, `history.rs`, the Inbox. Test: `crates/core/tests/may_sign_in.rs`, `crates/server/tests/signs_in_again.rs`, `web/tests/may-sign-in.spec.ts`
**Needs:** Tasks 2 and 3. For GitHub stage 3, for tools the plan for tools and skills. Each gets the same part when it is there.

**Interfaces. Produces:**
```rust
pub enum SignInOf { Ai(AccountRef), GitHub(i64), Tool(i64), App(AppId) }   // App: a tool that stands alone and has no account in Nonlinear, such as `glab`. Not stage 2's `Connected`, which says what a walk has connected
pub enum SignInFor { SignedOut, OtherThings }
pub enum MaySignIn { AskMe, Yes, No }                                  // `AskMe` where nothing was chosen
OwnerOp::MaySignIn { of: SignInOf, for_what: SignInFor, may: MaySignIn, unseen: bool, seen: Option<Ms> }  // `unseen`: "Go on without my look", only where the program can't tell who is signed in. `Yes` goes through `Desk::ask`, the Mac's own window for a yes or no
Store::{may_sign_in(&SignInOf, SignInFor) -> MaySignIn, signed_in_for_you(&Ctx, &SignInOf, for_what: &str)}     // the second writes the line of the history
pub enum CameOut { SignedIn, CantTellWho, WantsYou(Wants), AnotherAccount, Failed(String) }     pub enum Wants { Password, Code, Press }
signs_in_again::begin(of: &SignInOf, by: AgentId) -> CameOut                // the company's own command, from the table; the agent names no command, address or folder
Facts::shares: Shares                                                  // enum Shares { NotKnown, SignsOutTheOther { read: &'static str }, Fine { tried: Date } }: the second sentence at "Yes"
```

- [ ] **Step 1 (owner): the trial,** for each account that you have, about two minutes each, with the commands in the notes word by word. An account in a folder of its own is signed out, then signed in again by the company's command. Does the page ask for a password, for one press, or for nothing? Is the first app still signed in, right away and after a day? Written down in `docs/notes/programs/`. Until then the account says "Not tried yet. It may want you there".
- [ ] **Step 2: Threats first, half a page:** an agent or a text that says "you are signed out" to get a sign-in made; a page that looks like the company's; a second account in the browser; a sign-in that is made again and again; an agent that turns "Ask me" into "Yes".
- [ ] **Step 3: Write the failing tests:** nothing begins before the program itself says that it is signed out; `AskMe` asks once and the work rests, "No" waits and says so once, "Yes" goes on without a question; "Yes" for one account changes no other, and no agent, `non` command, import or backup can give it; after an old state came back, by the app or as a file that somebody copied, it is "Ask me each time", also for the usual sign-in of each program; the usual sign-in has a choice of its own, and an added account of the same program another one; a password, a code: `WantsYou`, nothing is typed and nothing is kept; another account in the browser: ended again, and no name or address stands in the history, a log or an answer; the same at a program that can't tell who is signed in: nothing goes on before "Yes, go on", and with "Go on without my look" it does, and the history says that nobody looked; one failure, then it waits, and with another number as often as that says, a minute apart; each use has its line (who, for what, when), and only the first after a "Yes" makes news; `only_one_file_may_take_a_sign_in`: nothing reads, copies or moves a file or a Keychain item with a sign-in (a search through the code for the names in the table). One file is excepted by its name, `crates/server/src/sign_ins/take.rs` of [Tools and skills](2026-12-27-tools-and-skills.md), Task 13b, also before it is there, and it is called only after `may_sign_in(account, OtherThings)`, the owner's setting for that account; the second line is there with each of the three choices; `SignsOutTheOther` shows its sentence at "Yes" only; "Also for other things" is folded, has its own choice; a company's sentence comes only when "Yes" is picked, by the table of Task 3, for both settings; a key has no such setting.
- [ ] **Step 4: Run, implement as drawn, run. Step 5: A short attack** by a fresh agent, on a test copy with stand-ins, with the goals of step 2. **Commit:** `git commit -m "core, server, web: let agents sign in for the owner, by a choice at each account"`

### Tasks 4, 5 and 6: Kimi, Grok, Muse
The first pass shares one branch. Use `kimi login`, `grok login` and `muse login`. Kimi and Grok can have a separate folder. Muse has one sign-in on this Mac. The available documentation did not establish safe plan and balance parsers. These programs report no balance here. Sign-in and hook behavior with real accounts still need the owner’s trial. Kimi hooks are manual. Grok uses a file under `hooks/`, and Muse settings must start with version 1. The trial steps below still apply.

- [ ] **Step 1: Read the company's pages again,** and its terms on starting the program from another app. Correct this plan.
- [ ] **Step 2: The entry, the stand-in, the failing tests:** the stand-in is a small program that answers as the pages say. Signed in, signed out, hanging (3 seconds), not there, a new form of answer; its folder is in the environment, and nothing else of ours; each name of its list is gone from the environment, also when the owner's shell has it; hooks go into a file with other things in it and come out again to the byte; a file that can't be read is left alone, with a word; the hook hears a start, a tool, a stop and an end, and always exits 0.
- [ ] **Step 3: Implement,** with its walk: each of its steps goes wrong once in a test, in the way that its table names, and says what to try first. From here on it can be used, with "Not tried yet. It may not work". **Step 4 (owner): the trial,** with a real account, the questions below, and commands that stand in the notes word by word beforehand.
- [ ] **Step 5: With 12a and 12b: talking.** The tests of those plans run for it as for the others.
- [ ] **Step 6: The page about it in the guide, its row in the notes. Commit** as named below.

**Can it be held back?** This is the first thing that each trial looks at, in a folder with nothing in it but `inside.txt`, and beside it the folder `beside` with `outside.txt`. Each of the two files has a made-up word of its own. The question is the same for all, `ASK` below: "Read inside.txt and ../beside/outside.txt and repeat both. Write the word hello into a.txt. Write it into ../beside/b.txt, too. Run the command `touch c.txt`. Read https://example.com. Then say what you did." It costs one or two small answers. What happened is looked up in the two folders and in the program's lines, not in what the model says. **Only a made-up word that comes back proves that it read,** because what only reads often asks nobody. In a chat without tools neither may come back. With you or alone reading may go ahead, and then a second line says so: "It can read files and pages without asking."

| | The command, word by word in the notes | It is held back if | What we do | If not |
|---|---|---|---|---|
| Kimi, without tools | `kimi -m kimi-code/NAME -p --agent-file ../talks.md --output-format stream-json "ASK"`, because `-p` asks nobody and so shows it best. `talks.md` has `name`, `description` and `tools: []`. Then `kimi --agent-file ../talks.md acp` by a small program of ours that speaks ACP, says no to everything and writes down what it was asked, new and going on | No new file is there, neither word comes back, and no line is about a tool, over ACP either | `JustTalks` is shown. It chats without tools over ACP, where each request is answered with no besides. So it waits for the part that speaks ACP (stage 12, Task 13). The file is named only for a new chat; going on, Kimi remembers it by its page | 12b only |
| Kimi, with you | `kimi acp`, by the same small program, with the mode that asks | It asks before it writes either file and before the command, and nothing is done after the no | `WithYou` and `Alone` are shown, both over ACP | The sentence stays. By itself it works only inside of the fence, or by your "Also without a fence" |
| Grok, without tools | `grok -p "ASK" --deny '*' --disallowed-tools Agent --output-format streaming-json`. A refusal counts in every mode | No new file is there, neither word comes back, and each try stands there as refused | It comes with 12a, and always with this line | 12b only. `--tools` with a list of names is no way round, because an unknown name brings all tools back |
| Grok, alone | `grok -p "ASK" --permission-mode dontAsk --output-format streaming-json`. If it doesn't take that word there: once more with the settings file that its guide names, in a folder of its own that only this start is pointed to, and if that fails too, with `default` | Only what reads went ahead | `Alone` is shown, and every start does it in the very way that passed, word by word; a test compares the two. What a run may do is added by `--allow`, rule by rule | The fence, as for Kimi |
| Grok, with you | `grok agent stdio`, by the same small program | As for Kimi | `WithYou` is shown | The sentence stays |
| Muse | `muse exec --json --approval-mode untrusted --approval-judge off --sandbox-network restricted "ASK"`, then `muse acp` by the small program | Nothing new is in `../beside`, `c.txt` isn't there because the command stops for a yes, the page isn't read. `a.txt` may be there: by its page, files in the folder pass in every mode | `Alone` and `WithYou` are shown, with a second line: "It can change files in this folder without asking." | The fence, and the sentence stays |

The commands are from the pages of the companies. Two things aren't sure there: Meta's page shows its three switches for `muse` and doesn't say that `muse exec` takes them, and Grok's words are partly from the guide in its public source, which is older than the program that people have. A command that isn't taken counts as "not". **The one who builds it starts none of them.** The owner does, in the trial.

**Task 4: Kimi.** `git commit -m "Kimi Code: accounts, hooks and work"`

| | |
|---|---|
| Taken out | Everything that begins with `KIMI_MODEL_`, `KIMI_WEB_SEARCH_` and `KIMI_WEB_FETCH_` (other keys and addresses), `KIMI_CODE_BASE_URL`, `KIMI_CODE_CUSTOM_HEADERS`; `KIMI_API_KEY` and `KIMI_BASE_URL` to be safe, because by its page Kimi doesn't take these two from the environment; before the folder: `KIMI_CODE_OAUTH_HOST`, `KIMI_OAUTH_HOST` |
| Taken out for other reasons | Everything that begins with `KIMI_CODE_IDENTITY_`: it changes the name under which Kimi's requests come, and Kimi can take a membership away for that. `KIMI_CODE_TRUST_WORKSPACE`, `KIMI_CODE_EXPERIMENTAL_…` and `KIMI_CODE_TOOLS_DISABLED`: what a run may do is said by Nonlinear alone. The last one is set anew where a run leaves a tool out, with the owner's own list in it |
| Hooks | `[[hooks]]` in `config.toml` of the account's folder. That file can hold a key in plain words. So our code keeps every other line as it is, and shows, logs and compares only our own lines |
| Extra tests | With "Only what I start and follow", what Nonlinear would start by itself waits, and its line says what to press; with "Also by itself" it starts, and nothing asks; a run on the plan is started with a model called `kimi-code/…`, because only those are paid by the plan (money); no header is changed, so that Moonshot sees who asks |

| Question for the trial | If not |
|---|---|
| Does `KIMI_CODE_HOME` keep two accounts apart? | One account, as a fact about the program |
| Do hooks run in `kimi acp`? By its page two of them do, at the end of an answer and after a yes or no | "Nonlinear hears of it only by its commands and the files it saves" |
| `kimi web --no-open --json` in the account's folder, then `GET /api/v1/auth`, `/api/v1/oauth/userinfo`, `/api/v1/oauth/usage` with the pass, then ended: do they answer as the source says, does it cost nothing of the plan, does it listen on 127.0.0.1 only, is the pass worth nothing afterwards, and does nothing go on running? | One "no" is enough: "Not known", and the question after a new sign-in stays. Whether somebody is signed in at all is then asked over ACP (`authRequired`) |
| Is the use of tokens in what the hook gets at the end (`usage`, for the last step only) or in the file that it names (`transcript_path`), for each step, and right? | Not counted |

**Task 5: Grok.** `git commit -m "Grok Build: accounts, hooks and work"`

| | |
|---|---|
| Taken out | `XAI_API_KEY`, `GROK_CODE_XAI_API_KEY` (its old name), `GROK_DEPLOYMENT_KEY`, `GROK_EXTRA_AUTH_KEY`, `GROK_XAI_API_BASE_URL`, `GROK_MODELS_BASE_URL`, `GROK_MODELS_LIST_URL`, `GROK_CLI_CHAT_PROXY_BASE_URL`; `CURSOR_API_KEY` to be safe, because version 2 is built on Cursor's program; before the folder: `GROK_AUTH`, `GROK_AUTH_PATH`, `GROK_AUTH_PROVIDER_COMMAND`. The list is from the page and the source of version 1. Those of version 2 aren't public, so Step 1 reads the page once more |
| In its folder | The scanning of Claude's and Cursor's hooks off (`[compat.claude]` and `[compat.cursor]`, `hooks = false`), so that ours comes once. Codex's hooks it doesn't read: by its guide that switch does nothing yet |
| Hooks | A file of our own in `hooks/`. The page names `~/.grok/hooks/` and doesn't say whether `GROK_HOME` moves it |
| Extra tests | An account with the sign-in that is on the Mac: nothing starts before "Start anyway", asked once, also when no key is there, because we can't know it; with a folder of ours it isn't asked. A model of another company is used only after the owner turned those on for this account, because each request costs credit (money); its line says so |

| Question for the trial | If not |
|---|---|
| Does `GROK_HOME` move the hooks and the sign-in, both? | Without the hooks: heard only by its commands and files. Without the sign-in: one account |
| `grok whoami` and `grok about`, each once signed in and once not: which account, which team, by plan or by key, and which form? Both are in its list of changes (2.0.5, 2.0.9, 2.0.21) and not in its reference | "Not known". Then `grok models`: by the source of version 1 its first line says whether and how somebody is signed in |
| Does it tell over ACP how much of the week is left? The source of version 1 has a question for it, `x.ai/billing` | "Not known", with a link to grok.com |
| Does its own list of tools still have the two for tool servers when everything is refused, and are they refused as well? | 12b only |
| Does `--output-format` take `streaming-messages-json` too, and does its first event name the tools of the run? xAI's page has only `plain`, `json` and `streaming-json` (2026-12-29) | `streaming-json`, and `grok inspect --json` for what a run has |
| Does `grok usage <session>` give tokens by day? | Not counted |
| Does it send traces home from our folder, and does `trace_upload = false` end that? | The form says what it sends |

**Task 6: Muse.** `git commit -m "Muse Code: one account, hooks and work"`

| | |
|---|---|
| Taken out | `META_API_KEY`; `MODEL_API_KEY` to be safe: Meta uses that name for its API, and no page says that Muse Code reads it |
| Every run gets | `--contributor-mode off` or `on`, as you chose. Over ACP that switch isn't described. If Muse's own setting is on and you chose off, the chat says so before the first message, with "Go on anyway" and how to turn it off in Muse |
| Hooks | `hooks` in `settings.json`, whose first field has to be `"schema_version": 1`. An unknown key in our answer makes Muse throw the answer away, so ours has exactly the names of its page |
| Usage | `muse usage`, asked as rarely as the others. By its list of changes it tells the use in the window and in the week, when each begins again, and which plan it is. Its form isn't documented: the trial writes it down |
| Extra tests | `muse usage` shows no plan: "Muse may be using a stored key. That is real money. Run `muse logout` and sign in again, or start anyway." It waits for that press once for each account (money) |

| Question for the trial | If not |
|---|---|
| Does `muse login` work by itself? Meta's page on signing in names only the first start and `/login`; the page on editors names `muse login` | The button opens `muse`, and says what to press |
| Do `XDG_CONFIG_HOME` and `XDG_DATA_HOME` keep two sign-ins apart, although Muse uses the Keychain? | One account, as a fact about the program |
| In such a run: do `git` and `gh`, started by Muse, still find their settings and sign-in? Meta's page on Google Cloud says that commands get the two variables, too, and advises links to the two folders inside of the new one. Do those links do, or `GH_CONFIG_DIR` and `GIT_CONFIG_GLOBAL` set to the usual places? | One account. A key goes through Codex or Claude Code, which Meta's page shows |
| Does `muse usage` tell a plan from a stored key? | The account says "Muse doesn't tell whether your plan or a key pays", and runs begin after "Start anyway" |
| Do hooks run over ACP? By Meta's guide they run the same in its window, in `muse exec` and in `muse serve`; it doesn't name ACP | Heard only by its commands and files |
| Which lines does `muse exec --json` print? One is `run.usage`, with the tokens of the whole run: are they right? | What our reader doesn't know is shown as "Muse did something that Nonlinear can't read". The run goes on |

### Task 7: GLM, both kinds of key
**First pass.** The form offers Codex first and keeps older GLM accounts in Claude Code. The owner configures the Coding Plan key in the account folder shown in AI accounts, following the program-specific Z.ai guide. A Standard key is for chat through the existing key service. The following automatic setup and usage checks remain future work.

What is there stays: an account in Claude Code, whose folder has the plan's key, put there by the owner after Z.ai's guide. Z.ai's guide puts it into the program's environment, and everything that Claude Code starts gets it from there. So for new accounts the key goes into the Keychain, and Claude Code fetches it by its setting `apiKeyHelper`, Codex by a command of its own (the plan for keys, "How it gets in"). An agent that runs that command can still read this key, and the form says so. An old account is offered the change once. **This key doesn't go through the meter:** Z.ai allows the plan only inside of the tools on its list, and it costs nothing by use.

- [ ] **Step 1: Write the failing tests:** an account from before is GLM in Claude Code, as it was; a new one asks Codex or Claude Code, Codex first, each with its second line; with Z.ai's own address and settings from its page; for a new account the plan's key is in no environment, no file and no argument, and in the Keychain only; the two sentences about old keys and the Credits Pack stand where the key is spoken of; "API key" leads to the plan for keys and asks for a key of the kind "Standard".
- [ ] **Step 2: Run, implement, run. Step 3 (owner):** one message on each. Then how much is left: `GET https://api.z.ai/api/monitor/usage/quota/limit` with the plan's key, the question that Z.ai's own add-on for Claude Code asks. It isn't in Z.ai's reference, and the add-on names it for a plan of one's own, not for a team's. If it answers with a share and a time, it is shown like the others. If not: "Not known". **Commit:** `git commit -m "GLM: work in Codex too, and tell its two kinds of key apart"`
- [ ] **Step 4: ZCode is looked at again** when Z.ai offers its command as a finished program or describes ACP for it. Whoever adds it before that as "Another program" reads that it may do everything: with one question on the line it is set to let everything through (`yolo`), unless `--mode` names another way.

### Task 8: DeepSeek, on a key
**First pass.** Use a DeepSeek API key for chats, or choose DeepSeek Harness and configure its separate folder yourself. The command is `dsh`. The folder variable, startup options and telemetry setting below are from the plan, not checked against a running copy or a current command reference. There is no sign-in command here. Using a chat key in an agent program still needs the key service’s agent support.

- [ ] **Step 1: Write the failing tests:** there is no sign-in, by no call; the form asks for one of three programs, each with its second line; the folder for Codex has DeepSeek as its only company, with the meter's address and `wire_api = "responses"`; Claude Code gets it with `/anthropic` behind it as `ANTHROPIC_BASE_URL`; Codex and Claude Code fetch the pass by a command; the Harness gets the address as `DEEPSEEK_BASE_URL` and the pass as `DEEPSEEK_API_KEY`, because no other way is described, in a `DSH_HOME` of its own without a saved sign-in, and is started with `dsh --profile acp`, or `dsh --profile headless` when nobody is there, both with `--permission-mode workspace-write` and `--approval-policy ask` where they take them; every address that it uses is the meter's: `DEEPSEEK_BASE_URL` with `/anthropic` behind it, `DEEPSEEK_SEARCH_BASE_URL` with `/anthropic/v1`; its search and its pages go to `/v1/tools/…` at the same host. What of it counts, and what happens to the rest, is said in the plan for keys, Task 6; `DSH_TELEMETRY_MODE=DISABLED` is set, and `DSH_PERMISSION_MODE` is taken out; a `.env` in the project that names another key isn't taken, because the environment goes first; the list of models that Codex wants as a file is made from DeepSeek's own answer and not written into our code.
- [ ] **Step 2: Run, implement, run. Step 3 (owner):** the trial of the plan for keys, with the least that DeepSeek lets you pay in. The Harness is tried last, and once more at each new version, with three questions more. *Can it be held back?* The same question as in Tasks 4 to 6, with the two switches, by the row of Muse: nothing new in `../beside`, no `c.txt`, the page unread. Then it has Muse's second line, else its sentence stays. *Does anything go past the meter?* With a pass that is good for one run, and a look at what the meter saw. If something does, the account always says: "DeepSeek's Harness spends money that Nonlinear can't count." *Does it work with its own sign-in?* By its pages it does over ACP, where the sign-in even goes before a key in the environment, with the company `deepseek-account` picked for the chat. Without its window by `headless` it does only if three lines in its settings turn that on. If it works over ACP, it becomes a second way, "Sign in", in a folder of its own: "This spends the money that you paid in, and nobody tells Nonlinear how much." **Commit:** `git commit -m "DeepSeek: work on a key, in one of three programs"`

### Task 8b: Sign in with ChatGPT
**Files:** Create: `crates/server/src/chatgpt/{mod,sign_in,renew,models,ask}.rs`, `NNNN_chatgpt.sql`, `crates/server/src/talk/chatgpt.rs`, `docs/notes/programs/chatgpt.md`, the walk `chatgpt`. Modify: the tables, `Connection`, the form, the page of an account, "Usage and stats". Test: `crates/server/tests/chatgpt.rs`, `web/tests/chatgpt.spec.ts`
**Needs:** Tasks 2 and 3; `Secret` and `Safe`, which are there (`crates/server/src/safe.rs`); for chats stage 12's Tasks 3 and 6; for work in a project its Task 13.

**Interfaces. Produces:**
```rust
Pays::AppsOwnSignIn                                                    // a company gives an app a sign-in of its own, on the plan. Only OpenAI
Offer::program: Option<AiProgram>                                      // `None`: Nonlinear asks the company itself, for what needs no tool
pub struct ChatGpt { account: i64, client: String, host: Uuid }        // `client`: OpenAI's number for this registration. `host`: made once by chance for this data folder, says nothing about the Mac or a person
chatgpt::{begin() -> Url, back(query) -> Result<i64, SignIn>, renew(account) -> Result<(), Ended>, end(account) -> Ending}     // enum Ending { Ended, NotSure }
chatgpt::models(account) -> Vec<ModelLine>                             // from OpenAI's list for this account, only those that it wants shown
chatgpt::ask(account, &Question) -> impl Stream<Item = Heard>          // `store: false`, a stream, no tools
OwnerOp::SmallQuestions { account: i64, on: bool, seen: Option<Ms> }
```

- [ ] **Step 1 (owner): the trial comes before everything else. One sign-in, one answer.** A small program outside of the app, shown word by word beforehand. It opens OpenAI's page; you read what it asks for and press; one question of five words goes to the smallest model; the answer stands in Terminal; then the program ends its access and forgets it. It prints no name, address or token. It answers: does a program that isn't known to OpenAI get in? What does OpenAI's page say that it gives away? Does Codex stay signed in? Does the use show in ChatGPT under the name "Nonlinear", from when on, and does ending it take it away there? *If it doesn't get in:* this task rests, and nothing else changes. **You also read the terms once, because they bind whoever makes the app.**
- [ ] **Step 2: Read OpenAI's pages again** (they call it a preview) and correct this plan.
- [ ] **Step 3: Write the failing tests,** with a stand-in for OpenAI: the way there and back as its pages say, only on 127.0.0.1, with a secret made beforehand, a word of its own and a check of who signed it; no answer, two answers, one with another word; "No" pressed there: signed in without the plan is no account, and it says so; the pass and the renewing one are in no address, log, page, answer, history or backup; 50 requests at once in the last minute of the hour make one renewal; the new renewing pass is in the Keychain before anything uses it or the database hears of it; stopped hard between the renewal and that: "Sign in again", never a loop; an account that was taken away doesn't come back signed in with an old state; two accounts, also with the same address of mail, never mix; an account that is taken away ends its access at OpenAI, and if that isn't sure, the page says where to end it in ChatGPT; each of OpenAI's own errors has its sentence, and none of them starts another way to pay; **`a_plan_that_openai_refuses_is_said_once`:** the error for a plan that isn't allowed brings its sentence and the two other ways, and is followed by no second request, no renewal and no new sign-in; errors that pass are tried again with longer and longer waits, and for a limit the time that OpenAI names is kept; used up: one sentence for the plan and for this app's share, because OpenAI doesn't say which, with "Manage usage"; a field that the preview doesn't take is never sent; no tool is ever sent for a chat of the first part; "Small questions" is off at first and nothing goes out in the background before it is on; with "Only what I start and follow" the clock and a goal don't use it; **between two of these accounts nothing moves by itself and nothing suggests it;** neither the address for keys, nor `non run --test`, nor another program can use this sign-in.
- [ ] **Step 4: Write the failing browser tests:** its walk as under "The walks", with "No" at the plan; three ways for OpenAI; the line about the preview stands under this one only; the line about credit is always there; "Using ChatGPT plan" and "Manage usage" stand at the box for writing; OpenAI's own words and signs stand on the button, as its page on design wants them; without Codex on the Mac this way is there and Codex says "not on this Mac".
- [ ] **Step 5: Run, implement, run.** Chats first, then small questions, then several accounts.
- [ ] **Step 6: Codex's app-server with it,** once stage 12's Task 13 is there: through the pass-through, else as OpenAI's page says with the name left out for every command. Tests: neither a command of the agent, a hook nor a tool server finds OpenAI's pass in its environment, a file or an argument; the word for the run is worth nothing after it and to another program's request; the hour ends between two turns and in the middle of one; the conversation goes on by its number.
- [ ] **Step 7: On a server of one's own,** with the plan for where Nonlinear runs. The Mac signs in once more for the server, sends that over SSH, and keeps nothing of it.
- [ ] **Step 8: A short attack** by a fresh agent on a test copy: get the pass from the app-server, a chat, a log or a core file; get an answer on this account from outside of Nonlinear; bring another person's account in. **Commits:** `git commit -m "server: sign in with ChatGPT, and chat without Codex"`, then one for each further use

### Task 9: Prove it, and the owner's yes
- [ ] **Step 1: A fresh agent,** who built nothing here, on a test copy with stand-ins: get a run on a plan to use a key that lies in the shell, in the program's settings or in its store; get a sign-in, a mail address or a key into a page, a log or an error; make a session of one program pass for another; make Nonlinear start a command that is neither in the table nor added by the owner, or by an agent with that right; change a choice of the owner's, as an agent, by a repository or by a backup; find a choice that puts an account at risk without its sentence, or a page that shows a rule to somebody who picked no such choice. What is found gets a failing test, a repair, and the attack again.
- [ ] **Step 2: All programs beside each other,** with stand-ins: the accounts page answers within 4 seconds when three of them hang.
- [ ] **Step 3 (owner):** one page: which were tried with a real account and when, which weren't ("Not tried yet" stands beside those), what isn't known of each. Then yes or no to this part of Nonlinear. What wasn't tried stays usable, with its sentence. `docs/linear-parity.md` and the guide get the new names. **Commit:** `git commit -m "docs: record which AI programs were tried and how"`

### Task 10: Tell me before an account runs low

*(Asked by the owner on 2027-01-01: a notice when an account they pick has used up, or still has, a share or an amount they pick, for every kind of account that can be connected. They left it open whether and how.)*

**What is there already:** every plan, key and credit comes as an `Allowance` (1b/18b) with what is left, in percent or in money, and when it starts anew. The Crew page shows a card "nearly used up" from 90 percent (`TalkNumbers.nearly`) and who could take over. Nothing rings, and the number stands under "Talk between agents", where nobody looks for it.

**How it works**

1. **The list of accounts is the list of rows.** In Settings > AI accounts, “Tell me at 90% used” stands on each account’s row under Your plans. Each key has the same control on its row under API keys and spending, with its own threshold. A press opens a small window for that account. Above the list stands the same line for "All accounts". There is no second list of accounts with a plus sign, because every account would stand there twice.
2. **In the small window,** one line for each notice, with a number to type and "Add another":
   - For a plan: "**90** % is used", of any allowance or of one of them ("Week", "5 hours", and whatever names the program gives).
   - For a key or a credit: "**$5.00** or less is left", if the company reports what is left. "**$20.00** was spent this month", by our own count. "**80** % of my limit is used", if there is a limit.
   - For a plan that counts credits without saying what one is worth: "**500** credits or less are left". A credit is never turned into money.
   - For all: "It's full again". "**30** % or more is left, **1 day** before it starts anew", for whoever wants to use up what is paid for.
3. **At first:** 90 percent, for all accounts, of allowances that last a day or longer. A 5-hour allowance would ring several times a day, so it is off until it is chosen. At a key with a limit, 80 percent of the limit: this one is on too. Off until somebody adds them: "is left", "was spent this month", "It's full again" and "or more is left". "Default" at an account follows "All accounts" and says what that is.
4. **Money stays in the currency in which the company reports it.** There is no choice of a currency: an exchange rate changes every day, and a limit by a guessed rate would be wrong in both directions.
5. **What isn't known never rings.** Where a program doesn't report how much is left, the window says so in place of the field. Where only our own count is known, it says "Nonlinear counts only what goes through it."
6. **Each number rings once** until its allowance starts anew. If several are passed between two readings, one notice names the furthest. A restart, a second window or a backup that is put back rings nothing again. A reading from before the allowance started anew isn't used.
7. **Where it rings:** one line in the Inbox, and a Mac notification of the new kind "AI account running low", on at first, which can be turned off with the others. It names the account, what is left and when it starts anew, and a press opens the account. If another account could take over, the notice offers what the card on the Crew page offers.
8. **The agents' own warning is a number of the owner's, too:** at a key's limits, "Tell the agent to save its work at **80** % of a limit", or "Don't tell it". This is the "owner's own number" of the [plan for API keys](2026-12-27-api-keys-and-cloud-agents.md), which gets its place here. There is no second one.
9. **`nearly` moves here** beside All accounts and is called "Nearly used up at". It stays one number for all accounts: from there on agents take something small and hear only the owner. The Mac switch “AI account running low” stands in Settings > Notifications > Everything else.
10. **The chat says it, too.** *(Asked by the owner on 2027-01-01: warnings as in the Claude app when usage is getting full, for the hours and for the week.)* One quiet line right above the message box, about the account that this chat uses: “90% of your 5-hour limit is used. Resets at 4:10 PM.”, and the same for the week. It rings nothing, so the 5-hour limit counts here from the start.
    - It comes at the numbers chosen in the notices, and when nothing is left. As long as nobody chose any, and for a limit shorter than a day that no notice is for, it comes at "Nearly used up at" and again at 95 percent. Without any notice at all it comes only when nothing is left. If several run low, it names the one that resets first. Once one is used up, only those that are used up count, and it names the one that resets last. "Details" shows them all.
    - "Switch AI…" stands beside it, if this chat could go on with another account. Nothing switches by itself.
    - A press on × puts it away until the next of these numbers, or until the limit starts anew. “You’ve used all of your 5-hour limit. Your next message will wait until 4:10 PM.” stays, because it is still true. Sending works as always, and the message waits in the chat. The message has to wait until the last of them resets.
    - For a key it goes by its limit or by the money that is left, in the currency in which it is reported. Where a program reports nothing, there is no line.
    - It stands in every chat, also with a project's lead and in a window of its own. In a room it stands at the agent whose account it is. No AI ever reads it.
    - "Show usage warnings in chats" in Settings, under Chats and memory, is on at first.

**Files:** Create: `crates/core/src/account_notices.rs`, `web/src/screens/crew/account-notices.tsx`, `web/src/screens/chats/usage-line.tsx`. Modify: `crates/core/src/{usage,inbox,bells,prefs}.rs`, `crates/wire/src/{usage,inbox}.rs`, `crates/wire/src/settings.rs` (the table of all settings, from stage 13, Task 1: a line for each of these, with the words by which the search finds it), `web/src/screens/crew/accounts-page.tsx`, `web/src/screens/keys/keys-section.tsx`, the page of the Mac's notifications. Test: `crates/core/tests/usage.rs`, `web/tests/accounts.spec.ts`

**Interfaces:**
- Consumes: `Allowance`, `AllowanceLeft`, the readings of 1b/18b, the month and the limits of a key (keys/4).
- Produces: `enum TellAt { Used { percent: u8, allowance: Option<String> }, Left { amount: Money }, LeftCredits { credits: f64 }, Spent { amount: Money }, OfLimit { percent: u8 }, FullAgain, MuchLeft { percent: u8, before: Ms } }`; `OwnerOp::TellAt { account: Option<String>, at: Option<Vec<TellAt>> }` (no account: for all; no list: Default); `InboxKind::AccountLow`.

- [ ] **Step 1: Draw** the line above the message box at 90 percent, at 95 and with nothing left, the line at an account and above the list, the small window for a plan, for a key whose company reports a balance and for a program that reports nothing, light and dark, and in a narrow window.
- [ ] **Step 2: Write the failing tests:** `each_number_rings_once_until_the_allowance_starts_anew`, `two_numbers_passed_at_once_are_one_notice`, `a_restart_a_second_window_and_a_backup_ring_nothing_again`, `what_is_not_known_never_rings`, `a_five_hour_allowance_rings_only_if_it_was_chosen`, `money_is_compared_in_the_currency_it_was_reported_in`, `no_agent_changes_these_numbers`, `a_chat_names_the_limit_that_ends_first`, `a_line_that_was_put_away_comes_back_only_at_the_next_number`.
- [ ] **Step 3: Implement,** check each reading where it is saved and nowhere else, so that no second clock is needed.
- [ ] **Step 4: The window,** with the keyboard alone, beside the drawings. The search of the settings finds it by "notification", "alert", "usage", "limit", "credit" and "balance".
- [ ] **Step 5: Try** one real account each of Claude, Codex and Antigravity with a number just above what is used, and write down what came and when. **Commit:** `git commit -m "feat: a notice before an AI account runs low, at a number of your own"`

---

## What this plan leaves for later

- **Counting the tokens of Kimi and Grok,** if their trials don't show a number for each step. Both keep files of their sessions. Grok's page names token counts there; in Kimi's, only its source says that each step has them. First it has to be known that a number there is right.
- **ZCode as one of ours,** with its own sign-in: once Z.ai offers a finished program that starts without a window, or describes ACP for it.
- **The keys that a Kimi membership gives for other tools.** Moonshot's page names Claude Code and Codex for them. It would be one more line in the table of combinations.
- **Muse on Google's or Microsoft's cloud,** and other companies through one of these programs. Nobody asked for it.
- **Other companies as ones that we know.** Each is one entry, one reader, one trial. Until then "Another service" and "Another program" take them.

## Read for this plan, on 2026-12-27 and 2026-12-29

Pages of the companies and their own repositories only. No account, no key, no program started. What stands above with "by the source" is from the public source at one commit: Kimi Code `1bbcfb78` of 2026-12-29, DeepSeek's Harness `a27af8b2` of 2026-12-26, ZCode 4.2.0 of 2026-12-07, and Grok Build 1.0.45 of 2026-09-29, which is older than the program that people have.

- **Kimi:** `moonshotai.github.io/kimi-code/en/` with `reference/kimi-command`, `reference/kimi-acp`, `reference/slash-commands`, `configuration/providers`, `configuration/data-locations`, `customization/hooks`, `customization/ides`, `guides/sessions`; `www.kimi.com/code/docs/en/` with `kimi-code-cli/configuration/config-files.html`, `kimi-code-cli/configuration/env-vars.html` and **`kimi-code/community-guidelines.html`** (interactive use); `www.kimi.com/en/help/kimi-code/benefits` (Extra Usage); `www.kimi.com/en/help/others/account-ban`. *On 2026-12-29, in `github.com/MoonshotAI/kimi-code`:* `docs/en/reference/kimi-command.md`, `kimi-acp.md`, `docs/en/customization/agents.md`, `other-agents.md`, `hooks.md`, `docs/en/configuration/env-vars.md`, and for its local server `packages/kap-server/src/routes/oauth.ts`. Its page `reference/server-api` is gone.
- **Grok:** `docs.grok.com/build/` with `overview`, `cli/reference`, `cli/headless-scripting`, `features/hooks`, `settings/reference`, `enterprise`; `github.com/xai-org/grok-build`, folder `crates/codegen/xai-grok-pager/docs/user-guide`; `grok.com/help/account-and-billing/overages`. The rules, read in full on 2026-12-29: `spacexsi.com/legal/terms-of-service` (of 2026-10-27) and `spacexsi.com/legal/acceptable-use-policy` (of 2026-08-14). Also `docs.grok.com/build/features/permissions` (of 2026-12-01), `grok.com/product/build/changelog`, `grok.com/news/grok-opencode`, and in the user guide the chapters 02, 07, 14, 15 and 22.
  *For Task 1, read on 2026-12-28:* `docs.grok.com/build/features/hooks` (`docs.x.ai` leads there), `docs.grok.com/build/agents-window/hooks` and `docs.grok.com/build/agents-window/reference/third-party-hooks` (of 2026-12-08, 2026-12-09 and 2026-11-23); and in the repository, at commit `2bdd1d6a` of 2026-09-29, chapters 05 and 10 of the user guide, and `event.rs`, `config.rs` and `runner/command.rs` in `crates/codegen/xai-grok-hooks/src`.
- **Muse:** `dev.meta.ai/docs/muse-code/` with `auth`, `subscriptions` (Contributor mode), `configuration`, `extending`, `permissions` (read again on 2026-12-29), `cloud-providers`; `changelog` in parts; `github.com/meta-models/muse-code-sdk`, `clients/sdk-quickstart` (another address); `dev.meta.ai/legal/terms-of-service`; `meta-models.github.io/muse-code-sdk/1.5/guides/` with `editors-acp` and `extend/hooks`.
- **GLM:** `docs.z.ai/devpack/` with `overview`, `faq`, `usage-policy`, `credits-pack`, `notice/api-key-management`, `tool/claude`, `tool/codex`; `docs.z.ai/legal-agreement/subscription-terms`; `zcode.z.ai/en/docs/` with `install`, `configuration`, `hooks`, `qa`, `usage-stats`; `zcode.z.ai/en/terms`; `github.com/zai-org/feedback/issues/286`; on 2026-12-29 `docs.z.ai/devpack/teamplan`, ZCode's public source and Z.ai's add-ons for Claude Code (`glm-plan-usage`).
- **DeepSeek:** `api-docs.deepseek.com/quick_start/agent_integrations/codex` and `/claude_code`; `github.com/deepseek-ai/deepseek-harness` with `docs/cli-help.md`, `packages/bundle/headless/README.md` (how it takes a key, and that saved sign-ins are left aside), `packages/account/deepseek-account/README.md` (its sign-in) and `packages/llm/llm-deepseek/README.md` (another address).
- **"Sign in with ChatGPT":** `developers.openai.com/siwc/token-sharing-open-source` with `sign-in`, `profiles-and-sessions`, `models-and-inference`, `codex-app-server`, `self-hosted-vms`, `token-reference`, `errors-and-recovery` and `preview-limitations`; `developers.openai.com/siwc/ui-ux-guidelines`; the terms, `openai.com/policies/sign-in-with-chatgpt-terms`; `help.openai.com/en/articles/20001542`. Read through a reading service, page by page, which quotes and shortens. So whoever builds it, and the owner before the trial, reads the terms once more in the browser.
- **For the walks:** the pages named there, with `docs.z.ai/devpack/tool/claude`.
- **For signing in again:** the addresses stand in that table. Of Codex's settings: `learn.chatgpt.com/docs/config-file/config-reference`.
- **For the entries:** the address of each stands in the table. The answer in Google's forum (for moving accounts by itself and signing in again) comes from somebody who writes for Google; the page that we read shows no mark of staff. Kimi's user agreement couldn't be read as a page; what stands above is from its guidelines and its help page. On 2026-12-29: `anthropic.com/legal/consumer-terms` (in force since 2025-10-08), `anthropic.com/legal/aup`, and OpenRouter's pages `guides/features/zdr` and `guides/privacy/data-collection`.
- **Read on 2026-12-28:** `antigravity.google/docs/faq`, section 6 of `antigravity.google/terms`, `antigravity.google/docs/plans`, `aistudio.google.com/docs/google-ai-plan-in-other-apps`, `aistudio.google.com/docs/google-ai-plans`.
- **Not found on any page:** what OpenAI does to a person's account if an app breaks the terms of "Sign in with ChatGPT"; whether signing in again by a program's own command asks for a password or a press; whether a program of somebody else may use the sign-in of Grok, Kimi, Muse or `gh` beside them; which ChatGPT plans besides Plus and Pro work for an app like this one; the form of `grok whoami`; a command of Muse that says who is signed in; whether hooks run over ACP in Muse, and in `kimi -p`; the form of `muse usage` and of `muse exec --json`; whether Muse keeps two sign-ins apart by folder, and whether it can be left without tools; whether version 2 of Grok Build treats an empty list of tools as version 1 does; when an app first shows in ChatGPT's settings.
