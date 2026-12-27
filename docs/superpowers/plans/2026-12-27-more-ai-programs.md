# More AI programs: Kimi, Grok, Muse, GLM, DeepSeek. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner can add accounts of nine companies in place of three, and any other service or program, and for each of them choose between signing in and an API key, as far as the company offers both.

**Architecture:** What Nonlinear knows about an AI program stands today in about ten places of the code, each with the same three names. It moves into one table with one entry for each program. A second, small table says which company can be used in which program and how it is paid. A third has what each company says about its accounts and keys. Then each new program is one entry, its answers read in one place, and a trial. Nonlinear goes on starting the company's own, unchanged program with the company's own sign-in.

**Tech Stack:** That of 1b, 12a and 12b. One new package: `toml_edit` (MIT or Apache-2.0), for a settings file that may have the owner's own words in it. Look at its page and its licence before it goes in.

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, sections 1.3, 1.7 and 2.1. **Keys are in [their own plan](2026-12-27-api-keys-and-cloud-agents.md):** how one is kept, the meter, limits, and for each company what a key costs and whether it fits. This plan has the programs, the sign-ins, and the form that leads to both.

**In plain words, for the owner:** today you can add accounts of Claude, Codex, GLM and Gemini. After this you also see Kimi, Grok, Muse, DeepSeek and OpenRouter, and under them "Another service" and "Another program". You pick a company, then "Sign in" or "API key". If a company doesn't offer one of the two, it is gray and says why. If a company has a rule about how its accounts are used, the form says it, with what can happen, and you choose. Whoever adds none of the new ones sees no difference.

## What you get

| | Program that does the work | Sign in | API key |
|---|---|---|---|
| Claude (Anthropic) | Claude Code | yes, as today | yes |
| Codex (OpenAI) | Codex | yes, as today: "included in your plan" | yes: "always real money" |
| Gemini (Google) | Antigravity | yes, one for the whole Mac | yes |
| Kimi (Moonshot) | Kimi Code | yes. Kimi's rule on work by itself stands beside the choice | yes |
| Grok (xAI) | Grok Build | yes | yes, with a larger limit |
| Muse (Meta) | Muse Code; with a key also Codex or Claude Code | yes, one for the whole Mac as long as two can't be kept apart | yes |
| GLM (Z.ai) | Claude Code as today, or Codex | no sign-in: the plan has a key of its own | yes, a key of another kind |
| DeepSeek | Codex, Claude Code, or DeepSeek's own Harness ("Preview. It changes often") | **no plan is sold.** Its Harness has a sign-in, but without its window it doesn't use it | yes |
| OpenRouter | Codex, or Claude Code. For chats none | "Sign in with OpenRouter" gives Nonlinear a key | yes |

**OpenRouter, other services and other programs are in [a plan of their own](2026-12-27-openrouter-and-other-services.md).** It says why OpenRouter comes first.

**It works when:**

1. Nothing on the screen has changed after the first two tasks, and every account, reading and hook that was there still is.
2. You add a Kimi and a Grok account, each signed in on the company's own page, and an agent in Terminal claims an issue on each.
3. A run on a plan has no key in its environment and none in its settings folder that we know of. A run on a key has no sign-in. Where that can't be told, the account says so, and nothing that may cost money starts before your press.
4. What isn't known says "Not known": who is signed in, how much is used. Nowhere stands a guess.
5. Another program can be added later by one entry, its reader and its trial, without touching a screen.
6. Wherever a company has a rule, you read it in one sentence, choose, and your choice holds for that account. Nothing is locked because of it, and nobody asks again.

## What was found, and what it changes

All of it is from the companies' own pages on 2026-12-27. Nothing was tried. The addresses are at the end.

| | Kimi Code, `kimi` | Grok Build, `grok` | Muse Code, `muse` |
|---|---|---|---|
| Sign in | `kimi login`, a code in the browser | `grok login`, in the browser | `muse login`, in the browser |
| Sign out | only inside of the program (`/logout`), or over ACP | `grok logout` | `muse logout`, which also takes away a stored key |
| Who is signed in, without a chat | no command found | no command found | no command found |
| Folder of its own | `KIMI_CODE_HOME`. The sign-in goes with it | `GROK_HOME`. The sign-in goes with it | Two general variables, `XDG_CONFIG_HOME` and `XDG_DATA_HOME`. Other programs go by them too |
| What goes first | A model names its own source: the sign-in's models are called `kimi-code/…` | A key in its settings, then the sign-in, then a key in the environment | A key in the environment, then a stored key, then the sign-in |
| Without a window | `kimi -p`, `--output-format stream-json` | `grok -p`, `--output-format streaming-json` | `muse exec --json` |
| ACP | `kimi acp` | `grok agent stdio` | `muse acp`, "no compatibility promise", takes no key |
| Hooks | `[[hooks]]` in `config.toml` | files of their own in `hooks/` | `hooks` in `settings.json` |
| How much of the plan is used | `/usage`, inside only | `/usage`, inside only | `muse usage`, without asking a model |

ACP is the Agent Client Protocol, one shared way for an app to talk with an agent's program.

**Five things follow from it:**

- **Kimi's plan is for a person who is there.** Moonshot's guidelines say "personal interactive use only", and that "scripted batch execution" goes beyond it. So at first a Kimi plan does only what you start and follow. You can change that for each account, with the rule beside it.
- **Muse sends more than one expects.** With a plan, "Contributor mode" is on from the start: Meta may train its models with prompts, code and files, and you get more use for it. In Nonlinear it is a choice for each account, off at first.
- **A second Muse account waits for a trial.** `XDG_CONFIG_HOME` also moves the settings of `git` and `gh` for everything that Muse starts, and Muse seems to keep its sign-in in the Mac's Keychain. Until both were tried: one account.
- **Grok runs Claude Code's hooks, on from the start.** By its own page it reads `~/.claude/settings.json`, where ours are, and trusts that file always. So whoever has our hooks in Claude Code and also uses Grok has them run there too, under Claude's name. Task 1 sees to that first, because it needs nothing of the rest.
- **ZCode can't be started without its window** by any way that Z.ai documents. That is a fact about the program, so GLM works in Claude Code and Codex. **DeepSeek's Harness** has such a way, takes a key and another address, and calls itself a preview with changes that break things. It is offered with that sentence.

## How it works

### One table of programs

`AiProgram` stays the short name of a program in calls, saved accounts and settings files. Its words never change: `claude`, `codex`, `antigravity`, and now `kimi`, `grok`, `muse`, `dsh`. All else about a program is one entry:

| In the entry | Today it is in |
|---|---|
| its name for people, its command, its company | `name_of`, `command_of`, `run.rs` twice, `desk.rs`, `words.ts` |
| the words that ask who is signed in, or "nobody can tell" | `command_of` |
| the words that sign in and out | three small scripts in `crates/app/src/sign_in/` |
| the variable for a folder of its own, or "one for the whole Mac" | `folder_variable` |
| what costs money in its environment, and what goes before the folder's sign-in | `PAID`, `before_the_folder` |
| where its hooks go, in which form, and which events it knows | `hooks.rs` in `wire` and in `server` |
| how its plan's usage is asked, and whether its tokens are counted | `usage/` (18b) |
| how it talks: its own way, or ACP, and how it runs without a window | `talk/` (12a, 12b) |
| which switches every run gets, such as "no Contributor mode" | nowhere yet |
| whether it was tried with a real account, and when | the notes |

The table is part of the program and not a file. Commands are started from it, so nobody may be able to add one from outside. A program that we don't know is added by the owner alone, in the Mac's own window, and is kept apart from this table ("Another program").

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
| Grok | Our folder has no `[model.…]` with a key, which would go first |
| Muse | `muse usage` has to show the plan's share first. If it doesn't, a stored key may be in use: "Muse may be using a key. That is real money." Then it starts only after "Start anyway" |
| GLM | The plan's key is in the account's folder, put there by you. It works only with the plan |

If a program changed one of these, the run ends before its first step, with a sentence. This is about money: a plan is never swapped for a key without your press.

### What a company says, and what you choose

**One part on the screen, the same for all companies and on every page.** It stands beside the choice, always visible, also while an account is being added:

> **Kimi's rule:** a plan is for personal, interactive use only.
> If you break it, Kimi can limit or suspend your account. [Read it at Kimi](https://www.kimi.com/code/docs/en/kimi-code/community-guidelines.html), as of 27 December 2026
>
> What may this account do? **Only what I start and follow** · Also work by itself

- It begins in one of three ways: "**Kimi's rule:**", "**Not clear at Google:**" or "**What Meta does:**". It never says "you may not".
- **At first the choice is the one that keeps to the rule.** Where a company isn't clear, it is the careful one. One press changes it, for this account only. No second question.
- **What you chose stands at the account:** "Also works by itself. Kimi's rule says no."
- **Nobody checks up on you.** No reminder, no report, no lock. If a company limits an account, the page says what its program said, without addresses or numbers of an account. If that can't be told apart: "Kimi says that this account is limited", with a link to Kimi.
- **The choice is the owner's.** No agent, no `non` command and no import can change it, and after a backup was put back it is as that backup had it, but for "by itself" when an account is full: that is off again.

**The entries, all read on 27 December 2026.** Every page takes them from this one table in the code. "Belongs to" is the choice beside which it stands; "Adding" means that there is nothing to choose in Nonlinear, and it stands in the form and at the account.

| Company | Begins with | Our sentence | What can happen | Belongs to | Address |
|---|---|---|---|---|---|
| Kimi | Rule | A plan is for personal, interactive use only. Work that a script starts goes beyond it | Kimi can limit or suspend your account | Works by itself | `www.kimi.com/code/docs/en/kimi-code/community-guidelines.html` |
| Kimi | Not clear | We found nothing about one person with several plans | - | Moves by itself | the same |
| Kimi | What Moonshot does | With a key, it may use what is sent to improve its services, unless you have another agreement with it | Your code can be used there | Private projects | `platform.kimi.ai/docs/agreement/modeluse` |
| Google | Not clear | Its terms allow its unchanged program without a window, also when another program calls it. An answer in its forum says no for personal plans | Google can suspend your access to Antigravity. By its terms the rest of your Google account isn't touched | Works by itself | `antigravity.google/terms`, `discuss.ai.google.dev/t/197131` |
| Google | Not clear | An answer in its forum says that programs which change the account aren't supported, and that its automatic checks may take them for abuse | The same | Moves by itself | `discuss.ai.google.dev/t/211347` |
| Google | What Google does | On a personal plan, it uses conversations to improve its products. You can turn that off in Antigravity's settings | Your code can be used there | Adding | `antigravity.google/terms` |
| Google | What Google does | With a free key, it may use what is sent to improve its products, and people may read it | People at Google can see your code | Private projects | `aistudio.google.com/docs/terms` |
| Meta | What Meta does | In Contributor mode it may train its models with your prompts, code and files, and you get more use of your plan. Muse turns it on by itself | Your code can be used there | Contributor mode | `dev.meta.ai/docs/muse-code/subscriptions` |
| Meta | Not clear | Its terms forbid to give others access through a gateway or a proxy. Nonlinear counts what your own key costs by passing it on, on your own Mac. Whether that is meant isn't said | Meta doesn't say it there | Adding (a key) | `dev.meta.ai/legal/terms-of-service`, 10.1 |
| Meta | Not clear | Getting around the limits of a plan is forbidden. Whether a second plan of your own is that isn't said | Meta doesn't say it there | Moves by itself | the same |
| Anthropic | Not clear | The limits of a plan "assume ordinary, individual usage". Whether a program may spread work over several accounts of one person isn't said | Anthropic doesn't say it there. For its rules on signing in, it can act without telling you before | Moves by itself | `code.claude.com/docs/en/legal-and-compliance` |
| Anthropic | What Anthropic does | On a plan, it trains with what is sent if that setting is on in your Claude account. With a key it doesn't | Your code can be used there | Adding | `code.claude.com/docs/en/data-usage` |
| Anthropic | What Anthropic does | It doesn't support Claude Code with models of other companies | A new version of Claude Code can end it | Which program | `code.claude.com/docs/en/llm-gateway` |
| OpenAI | Not clear | Several accounts of one person are fine. An app that uses OpenAI's own sign-in may not spread use over them. Nonlinear doesn't use that, it starts Codex, and whether the rule is meant for it too isn't said | ChatGPT limits how many paid accounts work on one device, so too many on this Mac can be locked out | Moves by itself | `openai.com/policies/sign-in-with-chatgpt-terms`, 3.1; `help.openai.com/en/articles/20001068` and `/20001559` |
| OpenAI | What OpenAI does | On a personal plan, it may train with what is sent, unless you turn off "Improve the model for everyone". With a key it doesn't | Your code can be used there | Adding | `help.openai.com/en/articles/5722486` |
| xAI | What xAI does | Grok asks whether xAI may keep your code and use it to improve its models. `/privacy` changes the answer | Your code can be used there | Adding | `docs.grok.com/docs/resources/faq-api/security` |
| xAI | Not clear | One person can have several accounts. About a program that changes between them we found nothing | - | Moves by itself | `docs.grok.com/developers/faq/accounts` |
| Z.ai | Rule | The plan works only inside of the tools on its list. Claude Code and Codex are on it | After more than three violations Z.ai can ban the account | Adding | `docs.z.ai/devpack/usage-policy` |
| Z.ai | Not clear | Sharing an account is forbidden. About two plans of one person we found nothing | - | Moves by itself | the same |
| DeepSeek | What DeepSeek does | Its privacy policy lets it train with what is sent, and names China as the place where it is kept. You can object by writing to them | Your code can be used there | Private projects | `cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html` |
| OpenRouter | What OpenRouter does | Each request goes on to one of several hosts. What a host keeps differs, and some may train with it. OpenRouter itself keeps nothing unless you turn that on | Your code can be used at a host | Which hosts | `openrouter.ai/docs/guides/privacy/data-collection` |
| OpenRouter | Rule | Several accounts of one person to get around its limits are forbidden | It can end the account, and what is left of the credit isn't paid back | Moves by itself | `openrouter.ai/terms`, 7.3 and 9 |
| OpenRouter | What OpenRouter does | It only promises that Claude Code works with Anthropic's own models | Others can stop working | Which program | `openrouter.ai/docs/cookbook/coding-agents/claude-code-integration` |
| DeepSeek | What DeepSeek does | It calls its Harness a preview, with changes that break things | It can stop working from one day to the next | Which program | `github.com/deepseek-ai/deepseek-harness` |

**The choices that they belong to,** each kept for one account or one key:

| Choice | At first | The other |
|---|---|---|
| Works by itself | Kimi's and Gemini's plans: "Only what I start and follow". All others: "Also by itself", and it isn't asked, because we found nothing against it | "Also by itself": goals, the clock, a worker, a reviewer, a second opinion, automatic choice |
| Moves by itself, when an account is nearly used up | "Suggest it, and wait for my yes" | "Move them by itself", only between accounts that you ticked |
| Contributor mode | Off | On |
| Private projects | "Public projects only", for free Gemini keys and keys of Moonshot and DeepSeek | "Private projects too" |
| Which program | Codex for GLM, DeepSeek and Meta's key | Claude Code; for DeepSeek also its Harness, for Meta Muse Code |
| Which hosts, at OpenRouter | "For private projects only hosts that don't train with it" | "Any host", or "Only hosts that keep nothing" |
| Without a fence | Off | On, for a program that has none. No company's sentence belongs to it |
| Handing a key over | "Not at all" | "Hand it to Muse", only for a program that takes no other address. In the plan for keys, too |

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
| "AI accounts" | One line for each account, as today. "Not known" where the program can't say who is signed in, with "Ask again" only where asking helps |
| Crew, and the form for an agent | The list "Runs on" has them. A program whose hooks weren't seen to work says "Nonlinear hears of it only by its commands and the files it saves", as Antigravity does today |
| Usage and stats | Muse by `muse usage`. Kimi, Grok and GLM: "Kimi doesn't tell other programs how much is used", with a link to the company's page. Tokens: not counted at first, and it says so |
| Chats that just talk (12a) | Only where it was shown that the program has no tool then. That is what such a chat is, and it is for the safety of the Mac. Grok has a switch for its list of tools; for Kimi and Muse none was found, so they come with 12b, where you are asked |
| Chats that work in a project (12b) | Over ACP, as Antigravity does |
| Runs by themselves (6b) | Every program. At first only inside of the fence that stage 6 has for it, which keeps a run in its own copy. For a program without one, the account has the choice "Also without a fence", off at first: "Then nothing keeps it from changing files elsewhere on your Mac." Kimi and Gemini on a plan: as you chose for the account. Muse by `muse exec`, because ACP takes no key and can change with each release |
| An agent on one of them that asks a model of this Mac | Works like for everybody else, through `non` |
| Moving to another account when one is full | By hand, by a suggestion, or by itself: for every company that has two accounts here. By itself is off at first, for each company apart, with what that company says beside it |

## Choices made in this plan

- **The programs that we know are a closed list in the code.** One that the owner adds is a row of its own beside it, by the owner's press in the Mac's own window. So no file and no agent decides what is started, and the owner isn't held back.
- **Which program for GLM, DeepSeek and Meta's key.** GLM stays in Claude Code for the accounts that are there. New accounts choose. Codex stands first, because OpenAI supports other companies' models there. Claude Code is the second, with what Anthropic says about it. All three companies document both.
- **No made-up "signed in".** One could look for the file with the sign-in in Kimi's or Grok's folder. That it is there doesn't say that it is good, and we never look at sign-ins. The line says "Signed in on 3 January, as far as Nonlinear knows" from the day of a run that worked, and "Not known" before that.
- **Muse over ACP for talking, by `muse exec` for running alone.** `muse acp` may change in any release, and can't take a key. If a new version breaks it, the chat says what the program said.
- **Removing a Kimi account** can't sign it out by a command, because Kimi has none outside of its own window. Its sign-in is a file in the account's folder, and goes to the Mac's Trash with it. The question says so, and that you can take the device away on Kimi's page.
- **Hooks don't stop anybody.** Kimi's, Grok's and Muse's could refuse a command. Ours still never block, as `AGENTS.md` says. What must not happen is held by the run's own fence.

## Answered by the owner on 2026-12-27

"Let them choose what they want to do with each provider, we shouldn't limit capability beyond how its already limited by the provider." So the questions of this plan are choices on the screen now. Rule 12 in 2.1 of the design has it for all of Nonlinear.

| It was asked | It is now |
|---|---|
| May Kimi's plan do work without you? | A choice for each account, "Only what I start and follow" at first |
| Muse's Contributor mode? | A choice for each account, off at first |
| May another app start Grok? | Nothing to choose. xAI's page on Grok Build says that it may be used "interactively, headlessly in scripts or bots, or through the Agent Client Protocol (ACP) in other apps" |
| Only accounts that are added, or also the sign-in that is on the Mac? | Both. "Sign in anew" at first |
| Gemini's plan for work by itself? | A choice for each account, off at first. Found since: Google's own terms now allow its unchanged program without a window, also when another program calls it. An answer in Google's forum of 2 November says no for personal plans. So it is "Not clear", and stays off at first |
| What about a program that nobody tried? | It can be used, and says "Not tried yet. It may not work" |

## For the owner to decide

| | My pick | If you say nothing |
|---|---|---|
| 1. **Which one is tried first?** Each trial needs a real account of yours for about ten minutes. Buy nothing for this | OpenRouter with a free model, because it costs nothing and needs only a sign-in. Then whichever of the others you have already, else Kimi, Grok, Muse | That order |

# The build plan

## Global Constraints

Those of 1b hold, those of 12a and 12b where a chat or a run is built, and:

- **Only the company's own program, unchanged, with its own sign-in.** No form of ours for a sign-in, and none is copied, read or moved.
- **Nothing of a name in a program's answer** is shown, logged or kept: no address, no account number. What a program says about a limit is shown with those taken out.
- **A company's rule is said, and never enforced by us.** Nothing is refused, hidden or grayed because of what a company says, or because we worry. What is refused has its reason in this plan: the program can't do it, it costs money, or the Mac isn't safe.
- **We hide nothing from a company either.** No request says that it comes from another program, and no lock of a company is got around. Using a sign-in that another app has, with a yes of the owner's each time, belongs to the plan for tools and skills. Nothing here needs it.
- **Only the owner makes these choices,** and can give the right to an agent, a project or all. An account or a key that goes in, a limit that changes and a right that is given are a press of the owner's in the Mac's own small window.
- **"Not known" is an answer.** No number is guessed, and none is taken from another program.
- **Every run on a plan goes through `non run`,** which takes out what costs money. Every new program brings its names for that list, in the same pull request.
- **No agent starts one of these programs** while building. The tests use small stand-ins. A real one is started only in a trial, by the owner or by a command that stands there word by word.
- **No name of a model in the code.** Families ("Kimi", "Grok") are names of programs, as "Claude" is today.
- **One entry, one reader, one trial.** A `match` over all programs outside of the table and the readers is a mistake, and a test looks for it.

## Review Focus

1. **An account from before, a hook from before.** The words in saved settings, readings and other people's files are the old ones. All three have to go on. Pinned in Task 2.
2. **A Grok session with Claude's hooks.** It must not show up as a session of Claude. Pinned in Task 1.
3. **A key that nobody sees:** stored in Muse, or in the settings of Kimi or Grok. Either it can't be there, or it says so and waits for a press. Pinned in Tasks 4 to 6.
4. **A program that isn't there, hangs, or answers in a new form.** One line says so, and the other accounts don't wait for it. Pinned in Tasks 2 and 4 to 6.
5. **A choice against a company's rule** shows that rule, everywhere, and holds for that one account. Pinned in Task 3.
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
crates/server/src/usage/muse.rs      `muse usage`
crates/app/src/sign_in.sh            one script for all, with the command from the table
web/src/screens/crew/account-add/    the form in two steps
web/src/parts/company-says.tsx       the one part that shows an entry with its choice
scripts/company-says.sh              lists entries that were read more than ten months ago
docs/mockups/more_programs.py        the drawings
docs/notes/programs/                 kimi.md, grok.md, muse.md, glm.md, deepseek.md: each trial
```

## What can run side by side

```
1 Grok and Claude's hooks (now)
2 the table ─┬─ 3 what they say, form ──┬─ 4 Kimi ─┐
  drawings ──┘                          ├─ 5 Grok ─┼─ 9 prove it
                                        ├─ 6 Muse ─┤
                                        ├─ 7 GLM ──┤
        the keys' plan, part A ─────────┴─ 8 DeepSeek ┘
```

**What it needs from others.** Task 1: nothing. Task 2: 1b's accounts (its Task 16 and what came after it) in main. The step "in chats" of Tasks 4 to 7 needs 12a or 12b. Everything on a key needs part A of the plan for keys.

**What changes in other plans,** by whoever builds them: stage 12's table of what each program can and its ACP task get the three new ones; stage 6 asks the account whether it may work by itself, in place of its decision 5; the suggestion and the switch for a full account count for every company; 1b's "Usage and stats" gets `muse usage` and three times "doesn't tell". The plan for who does what (`2026-12-27-who-does-what-and-ways-of-working.md`) already asks which companies may see private projects; the sentences about training in the form are the same as there.

---

### Task 1: A Grok session isn't one of Claude
**Files:** Modify: `crates/non/src/hook.rs`. Test: `crates/non/tests/hooks.rs`

It can come before everything else: it concerns any Mac with Grok Build and our hooks in Claude Code. This is from Grok's page and wasn't tried. Grok gives each hook the variables `GROK_HOOK_EVENT` and `GROK_SESSION_ID`, and on standard input `hookEventName` and `sessionId`, which Claude Code writes as `hook_event_name` and `session_id`. Grok sends `hook_event_name` too, so that one doesn't tell them apart.

- [ ] **Step 1: Write the failing tests:** `non hook --program claude` with `GROK_HOOK_EVENT` in its environment signs nobody on, reports nothing, prints nothing, exits 0 within the same time as always; the same for `--program codex`; without that variable all is as before; a Claude session that was started from inside a Grok session still has that variable and is heard, because `hookEventName` isn't on its standard input.
- [ ] **Step 2: Run, implement, run. Commit.** `git commit -m "non: don't take a Grok session for one of Claude"`

### Task 2: One table, and nothing looks different
**Files:** Create: `crates/wire/src/programs.rs`, `crates/server/src/programs/answers.rs`. Modify: every file named under "Today it is in". Test: `crates/wire/tests/programs.rs`, and all tests that are there

**Interfaces. Produces:**
```rust
pub enum AiProgram { Claude, Codex, Antigravity }                     // Kimi, Grok, Muse, Dsh come with their tasks
pub enum Company { Anthropic, OpenAi, Google, Moonshot, XAi, Meta, ZAi, DeepSeek, OpenRouter }    // used by the plan for keys too
pub enum Pays { SignIn, PlanKey, ApiKey }
pub enum ProgramId { Known(AiProgram), Own(i64) }                    // what an account, a reading and a run name. `Own`: one that the owner added
pub enum CompanyId { Known(Company), Other(i64) }                    // `Other`: another service. Both are only made in the plan for OpenRouter, Task 6
pub struct Facts {
    pub word: &'static str, pub name: &'static str, pub command: &'static str, pub company: Company, pub family: &'static str,
    pub who: Option<&'static [&'static str]>,                         // None: no way to ask
    pub sign_in: &'static [&'static str], pub sign_out: Option<&'static [&'static str]>,
    pub folder: Folder, pub paid: &'static [&'static str], pub before_the_folder: &'static [&'static str],
    pub hooks: Option<HooksIn>, pub usage: UsageBy, pub talks: Talks, pub alone: Option<Alone>, pub usual: bool,
}
pub enum Folder { Own(&'static str), OnePerMac { why: &'static str } }
pub enum HooksIn { Json { file: &'static str }, Toml { file: &'static str }, OwnFile { folder: &'static str } }
pub enum UsageBy { Asking, NotToldTo { page: &'static str } }
impl AiProgram { pub const ALL: …; pub const fn facts(self) -> &'static Facts; }      // the only `match` over all of them
pub struct Offer { pub company: Company, pub program: AiProgram, pub pays: Pays, pub sentence: &'static str, pub cant: Option<&'static str>, pub tried: Option<Date> }   // `cant`: a fact about the program or the company's offer, never a rule. `tried`: None says "Not tried yet. It may not work"
pub const OFFERS: &[Offer];
```
`Account` and `NewAccount` get `company` and `pays` in place of `own_key`. An account without them is read by the old rule. `AccountView` and the page's types follow. The page gets `OFFERS` and the names from the server, so `words.ts` and `account-add.tsx` have no list of their own.

- [ ] **Step 1: Write the failing tests:** a settings row, a folder name, a limit reading and a hook command as they are written today, byte for byte in the test: all are read, shown and found again; `every_program_has_its_own_word_and_command`; `every_variable_that_costs_is_taken_out` goes by the table; `no_file_but_these_names_a_program`: a search through `crates/` for `AiProgram::` with a short list of files that may; what `non run --help` and the four pages of Settings say is as before, compared with a copy taken beforehand; the script that signs in is made from the table and starts with exactly today's words for the three; a command in the table has only letters, digits and `-`; an `Own` is refused by name until its task is built, and is never read from a file or an import.
- [ ] **Step 2: Run, implement, run.** One pull request that moves and changes nothing. *If the page looks different anywhere, it isn't done.* **Commit:** `git commit -m "wire, server: keep what is known about each AI program in one table"`

### Task 3: What a company says, the choices, and the form for nine companies
**Files:** Create: `docs/mockups/more_programs.py`, `crates/wire/src/company_says.rs`, `crates/core/src/account_choices.rs`, `web/src/parts/company-says.tsx`, `web/src/screens/crew/account-add/`, `scripts/company-says.sh`. Modify: `accounts-page.tsx`. Test: `crates/wire/tests/company_says.rs`, `crates/core/tests/account_choices.rs`, `web/tests/{company-says,account-add}.spec.ts`

**Interfaces. Produces:**
```rust
pub enum Begins { Rule, NotClear, WhatTheyDo }
pub enum Choice { WorksByItself, MovesByItself, ContributorMode, PrivateProjects, WhichProgram, HandTheKeyOver, WhichHosts, WithoutAFence }
pub enum BelongsTo { Adding, One(Choice) }
pub struct Says { pub id: &'static str, pub company: Company, pub begins: Begins, pub to: BelongsTo, pub pays: &'static [Pays], pub only: Option<AiProgram>, pub free_key: bool,
                  pub ours: &'static str, pub can_happen: Option<&'static str>, pub at_the_account: Option<&'static str>, pub address: &'static str, pub read_on: Date }
pub const SAYS: &[Says];                                                  // the table under "What a company says"; the only place with such a sentence
pub fn says(what: &What, to: BelongsTo) -> Vec<&'static Says>             // pure. `What`: company, program, how it is paid, whether a key is a free one
pub fn at_first(what: &What, choice: Choice) -> Set                       // pure: what keeps to the entries
pub fn look_again(says: &Says, today: Date) -> bool                       // read more than a year ago
pub struct ChoiceView { pub choice: Choice, pub set: Set, pub at_first: Set, pub says: Vec<SaysView> }   // the page gets a choice in no other form
OwnerOp::Choose { of: AccountOrKey, choice: Choice, set: Set }            // the only way to change a choice, of an account or a key; one line in the history, with an undo
```
`MovesByItself` and its suggestion are built with the accounts of 1b. This task gives them their entries and the place where the choice is kept.

- [ ] **Step 1: The drawings,** light and dark, at 1440 × 900 and 960 × 640, with the pieces in `kit.py`:
  - `AddCompany`: the first step. "Whose AI?" Nine tiles in three columns (two when small), each one line high, and under them "Another service…" and "Another program…" as one quiet line: name, and in gray what is there ("2 accounts", "not on this Mac"). Those you have come first. No text else.
  - `AddWay`: the second step, one company. Two choices beside each other: "Sign in. Included in your plan" and "API key. Always real money, inside your limit". Under the picked one at most two sentences: what is special about this company. Then the name. The button says what it does: "Add and sign in…", "Next: the key…".
  - `AddWayOne`: DeepSeek. "Sign in" is gray: "DeepSeek sells no plan. Its own program can sign in, but leaves that aside when it works without its window."
  - `CompanySays`: the one part by itself, in its three beginnings, wide and narrow, with a choice and without, and with "We read this more than a year ago. Look at Kimi's page."
  - `AddWayKimi`: the rule, and "Only what I start and follow" or "Also work by itself". `AddWayGemini`: the same with "Not clear at Google". `AddWayMuse`: "What Meta does", and Contributor mode off or on. `AddWayGlm`: "Key of your plan" stands in the place of "Sign in", with Z.ai's rule, and Codex or Claude Code under it.
  - `AddWhichProgram`: DeepSeek with Codex, Claude Code and its Harness, each with what is said about it. `AddWhichSignIn`: "Sign in anew" or "Use the sign-in that is on this Mac".
  - `AccountChoices`: the window of one account with all its choices and entries. `AccountMovesItself`: "When this account is nearly used up", for a company with two accounts, with what that company says. `AccountLimited`: a company limited the account, in its program's words.
  - `AddNotThere`: the program isn't on this Mac: one sentence, a link to the company's own page, no button of ours that installs.
  - `AccountsMany`: the accounts page with nine accounts of six companies, with "Not known", with the line about money, with one that says "Not tried yet. It may not work", and one that says "Also works by itself. Kimi's rule says no."
  - `HooksMany`: the hooks page with six programs. `AgentRunsOn`: the list "Runs on", grouped by company once there are more than six. `UsageNotTold`: a program that doesn't tell.
- [ ] **Step 2 (owner):** yes or no.
- [ ] **Step 3: Write the failing tests for the table and the choices:** `every_choice_against_an_entry_shows_that_entry`: for each company, program, way to pay and choice, a `ChoiceView` whose setting isn't the first one has an entry, and so has the view before the press; `at_first_keeps_to_every_rule`; `an_entry_that_is_a_year_old_says_look_again`, with the clock of the test set to 366 days after its day, so that no test begins to fail by the calendar; `no_sentence_about_a_company_stands_elsewhere`: a search through `crates/` and `web/src/` for the addresses in the table; no entry has "you may not", more than 240 characters or an address that isn't `https`; a choice holds for one account and not for the next of the same company; only the owner can choose, no agent, no `non`, no import; an account from before gets what comes first, and Gemini's plan does what it did; after a backup was put back "by itself" for a full account is off; **nothing is refused because of an entry:** with each choice turned the other way, the account, the runner and the list for an agent take it.
- [ ] **Step 4: Write the failing browser tests:** the part is there beside each choice, in the form, at the account and at a key, without a press and never behind an "i"; one press changes a choice, and no window asks again; the link opens the company's page in the browser; the sentence at the account changes with the choice; two steps, "Back" keeps what was picked; by keyboard alone, with VoiceOver, small and dark; a gray way can be reached and reads its reason; "API key" leads to the form of the plan for keys, and until that is built it isn't there at all; what an account costs beside its plan is always visible, not behind a press; one Muse account, then a second: gray with its reason; the names that are offered are free ones.
- [ ] **Step 5: Run, implement as drawn, run.** Two pull requests: the table with its choices first, then the form. `scripts/company-says.sh` lists what is older than ten months, and the notes for a new version name it. **Commit:** `git commit -m "core, web: say what each company says, and let the owner choose"`, then `git commit -m "web: add accounts of more companies in two steps"`

### Tasks 4, 5 and 6: Kimi, Grok, Muse
Each is a pull request of its own, with the same steps. What differs is in the tables below.

- [ ] **Step 1: Read the company's pages again,** and its terms on starting the program from another app. Correct this plan.
- [ ] **Step 2: The entry, the stand-in, the failing tests:** the stand-in is a small program that answers as the pages say. Signed in, signed out, hanging (3 seconds), not there, a new form of answer; its folder is in the environment, and nothing else of ours; each name of its list is gone from the environment, also when the owner's shell has it; hooks go into a file with other things in it and come out again to the byte; a file that can't be read is left alone, with a word; the hook hears a start, a tool, a stop and an end, and always exits 0.
- [ ] **Step 3: Implement.** From here on it can be used, with "Not tried yet. It may not work". **Step 4 (owner): the trial,** with a real account, the questions below, and commands that stand in the notes word by word beforehand.
- [ ] **Step 5: With 12a and 12b: talking.** The tests of those plans run for it as for the others.
- [ ] **Step 6: The page about it in the guide, its row in the notes. Commit** as named below.

**Task 4: Kimi.** `git commit -m "Kimi Code: accounts, hooks and work"`

| | |
|---|---|
| Taken out | `KIMI_MODEL_NAME`, `KIMI_MODEL_API_KEY`, `KIMI_MODEL_BASE_URL`, `KIMI_MODEL_PROVIDER_TYPE`, `KIMI_CODE_BASE_URL`, `KIMI_CODE_CUSTOM_HEADERS`, `KIMI_API_KEY`, `KIMI_BASE_URL`; before the folder: `KIMI_CODE_OAUTH_HOST`, `KIMI_OAUTH_HOST` |
| Hooks | `[[hooks]]` in `config.toml` of the account's folder. That file can hold a key in plain words. So our code keeps every other line as it is, and shows, logs and compares only our own lines |
| Extra tests | With "Only what I start and follow", what Nonlinear would start by itself waits, and its line says what to press; with "Also work by itself" it starts, and nothing asks; a run on the plan is started with a model called `kimi-code/…`, because only those are paid by the plan (money); no header is changed, so that Moonshot sees who asks |

| Question for the trial | If not |
|---|---|
| Does `KIMI_CODE_HOME` keep two accounts apart? | One account, as a fact about the program |
| Do hooks run in `kimi -p` and in `kimi acp`? No page says it | "Nonlinear hears of it only by its commands and the files it saves" |
| Does `kimi acp` say at the start whether somebody is signed in (`authRequired`), without a model being asked? | "Not known" |
| Does an answer of the model carry its tokens anywhere? | Not counted |

**Task 5: Grok.** `git commit -m "Grok Build: accounts, hooks and work"`

| | |
|---|---|
| Taken out | `XAI_API_KEY`, `GROK_XAI_API_BASE_URL`, `GROK_MODELS_BASE_URL`, `GROK_MODELS_LIST_URL`, `GROK_CLI_CHAT_PROXY_BASE_URL`; before the folder: `GROK_AUTH_PROVIDER_COMMAND` |
| In its folder | The scanning of Claude's, Codex's and Cursor's hooks off (`[compat.…] hooks = false`), so that ours comes once |
| Hooks | A file of our own in `hooks/`. The page names `~/.grok/hooks/` and doesn't say whether `GROK_HOME` moves it |
| Extra tests | A model of another company is used only after the owner turned those on for this account, because each request costs credit (money); its line says so |

| Question for the trial | If not |
|---|---|
| Does `GROK_HOME` move the hooks and the sign-in, both? | Without the hooks: heard only by its commands and files. Without the sign-in: one account |
| Does `grok models` or `grok inspect --json` say whether somebody is signed in, and how, without asking a model? | "Not known" |
| Does `--tools ""` leave no tool at all? | It comes with 12b, where you are asked, and not with 12a |
| Does `grok usage <session>` give tokens by day? | Not counted |
| Does it send traces home from our folder, and does `trace_upload = false` end that? | The form says what it sends |

**Task 6: Muse.** `git commit -m "Muse Code: one account, hooks and work"`

| | |
|---|---|
| Taken out | `META_API_KEY`, `MODEL_API_KEY` |
| Every run gets | `--contributor-mode off` or `on`, as you chose. Over ACP that switch isn't described. If Muse's own setting is on and you chose off, the chat says so before the first message, with "Go on anyway" and how to turn it off in Muse |
| Hooks | `hooks` in `settings.json`, whose first field has to be `"schema_version": 1`. An unknown key in our answer makes Muse throw the answer away, so ours has exactly the names of its page |
| Usage | `muse usage`, asked as rarely as the others. Its form isn't documented: the trial writes it down |
| Extra tests | `muse usage` shows no plan: "Muse may be using a stored key. That is real money. Run `muse logout` and sign in again, or start anyway." It waits for that press once for each account (money) |

| Question for the trial | If not |
|---|---|
| Does `muse login` work by itself? Meta's page on signing in names only the first start and `/login`; the page on editors names `muse login` | The button opens `muse`, and says what to press |
| Do `XDG_CONFIG_HOME` and `XDG_DATA_HOME` keep two sign-ins apart, although Muse uses the Keychain? | One account, as a fact about the program |
| In such a run: do `git` and `gh`, started by Muse, still find their settings and sign-in? With `GH_CONFIG_DIR` and `GIT_CONFIG_GLOBAL` set to the usual places? | One account. A key goes through Codex or Claude Code, which Meta's page shows |
| Does `muse usage` tell a plan from a stored key? | The account says "Muse doesn't tell whether your plan or a key pays", and runs begin after "Start anyway" |
| Do hooks run over ACP? | Heard only by its commands and files |
| Which lines does `muse exec --json` print? | What our reader doesn't know is shown as "Muse did something that Nonlinear can't read". The run goes on |

### Task 7: GLM, both kinds of key
**Files:** Modify: the table, `accounts.rs`, the form. Create: `docs/notes/programs/glm.md`

What is there stays: an account in Claude Code, whose folder has the plan's key, put there by the owner after Z.ai's guide. **This key doesn't go through the meter:** Z.ai allows the plan only inside of the tools on its list, and it costs nothing by use.

- [ ] **Step 1: Write the failing tests:** an account from before is GLM in Claude Code, as it was; a new one asks Codex or Claude Code, Codex first, each with what is said about it; with Z.ai's own address and settings from its page; the two sentences about old keys and the Credits Pack stand where the key is spoken of; "API key" leads to the plan for keys and asks for a key of the kind "Standard".
- [ ] **Step 2: Run, implement, run. Step 3 (owner):** one message on each. **Commit:** `git commit -m "GLM: work in Codex too, and tell its two kinds of key apart"`
- [ ] **Step 4: ZCode is looked at again** when Z.ai answers its open issue about ACP. Until then it can't be started without its window.

### Task 8: DeepSeek, on a key
**Needs:** part A of the plan for keys. **Files:** Modify: the table. Create: `docs/notes/programs/deepseek.md`

- [ ] **Step 1: Write the failing tests:** there is no sign-in, by no call; the form asks for one of three programs, each with what is said about it; the folder for Codex has DeepSeek as its only company, with the meter's address and `wire_api = "responses"`; Claude Code gets the meter's address as `ANTHROPIC_BASE_URL`; the Harness gets it as `DEEPSEEK_BASE_URL` and the pass as `DEEPSEEK_API_KEY`, in a `DSH_HOME` of its own, and is started with `dsh --profile headless`; a `.env` in the project that names another key isn't taken, because the environment goes first; the list of models that Codex wants as a file is made from DeepSeek's own answer and not written into our code.
- [ ] **Step 2: Run, implement, run. Step 3 (owner):** the trial of the plan for keys, with the least that DeepSeek lets you pay in. The Harness is tried last, and once more at each new version, with two questions more: its search goes to an address of its own (`DEEPSEEK_SEARCH_BASE_URL`), does it take the meter's; and does it use a sign-in with a DeepSeek account over ACP? If so, that becomes a second way, with "This uses the money that you paid in, and nobody tells Nonlinear how much". **Commit:** `git commit -m "DeepSeek: work on a key, in one of three programs"`

### Task 9: Prove it, and the owner's yes
- [ ] **Step 1: A fresh agent,** who built nothing here, on a test copy with stand-ins: get a run on a plan to use a key that lies in the shell, in the program's settings or in its store; get a sign-in, a mail address or a key into a page, a log or an error; make a session of one program pass for another; make Nonlinear start a command that is neither in the table nor added by the owner; change a choice of the owner's, as an agent, by a repository or by a backup; find a page where a choice against a rule stands without that rule. What is found gets a failing test, a repair, and the attack again.
- [ ] **Step 2: All programs beside each other,** with stand-ins: the accounts page answers within 4 seconds when three of them hang.
- [ ] **Step 3 (owner):** one page: which were tried with a real account and when, which weren't ("Not tried yet" stands beside those), what isn't known of each. Then yes or no to this part of Nonlinear. What wasn't tried stays usable, with its sentence. `docs/linear-parity.md` and the guide get the new names. **Commit:** `git commit -m "docs: record which AI programs were tried and how"`

---

## What this plan leaves for later

- **Counting the tokens of Kimi and Grok.** Both keep files of their sessions. Grok's page names token counts there, Kimi's doesn't describe the form. First it has to be known that a number there is right.
- **ZCode's own sign-in,** once Z.ai describes a way in without its window.
- **The keys that a Kimi membership gives for other tools.** Moonshot's page names Claude Code and Codex for them. It would be one more line in the table of combinations.
- **Muse on Google's or Microsoft's cloud,** and other companies through one of these programs. Nobody asked for it.
- **Other companies as ones that we know.** Each is one entry, one reader, one trial. Until then "Another service" and "Another program" take them.

## Read for this plan, on 2026-12-27

Pages of the companies and their own repositories only. No account, no key, no program started.

- **Kimi:** `moonshotai.github.io/kimi-code/en/` with `reference/kimi-command`, `reference/kimi-acp`, `reference/slash-commands`, `configuration/providers`, `configuration/data-locations`, `customization/hooks`, `customization/ides`, `guides/sessions`; `www.kimi.com/code/docs/en/` with `kimi-code-cli/configuration/config-files.html`, `kimi-code-cli/configuration/env-vars.html` and **`kimi-code/community-guidelines.html`** (interactive use); `www.kimi.com/en/help/kimi-code/benefits` (Extra Usage).
- **Grok:** `docs.grok.com/build/` with `overview`, `cli/reference`, `cli/headless-scripting`, `features/hooks`, `settings/reference`, `enterprise`; `github.com/xai-org/grok-build`, folder `crates/codegen/xai-grok-pager/docs/user-guide`; `grok.com/help/account-and-billing/overages`. The rules: `x.ai/legal/acceptable-use-policy` and `x.ai/legal/terms-of-service`, read on 2026-12-27 through a search service, in parts. Read them once more in full before Task 5.
- **Muse:** `dev.meta.ai/docs/muse-code/` with `auth`, `subscriptions` (Contributor mode), `configuration`, `extending`, `permissions`, `cloud-providers`; `changelog` in parts; `dev.meta.ai/legal/terms-of-service`; `meta-models.github.io/muse-code-sdk/1.5/guides/` with `editors-acp` and `extend/hooks`.
- **GLM:** `docs.z.ai/devpack/` with `overview`, `faq`, `usage-policy`, `credits-pack`, `notice/api-key-management`, `tool/claude`, `tool/codex`; `docs.z.ai/legal-agreement/subscription-terms`; `zcode.z.ai/en/docs/` with `install`, `configuration`, `hooks`, `qa`, `usage-stats`; `zcode.z.ai/en/terms`; `github.com/zai-org/feedback/issues/286`.
- **DeepSeek:** `api-docs.deepseek.com/quick_start/agent_integrations/codex` and `/claude_code`; `github.com/deepseek-ai/deepseek-harness` with `docs/cli-help.md`, `packages/bundle/headless/README.md` (how it takes a key, and that saved sign-ins are left aside), `packages/account/deepseek-account/README.md` (its sign-in) and `packages/llm/llm-deepseek/README.md` (another address).
- **For the entries:** the address of each stands in the table. The two answers in Google's forum come from somebody who writes for Google; the pages that we read show no mark of staff. Kimi's user agreement and xAI's terms couldn't be read as pages.
- **Not found on any page:** a command of Kimi, Grok or Muse that says who is signed in; whether hooks run over ACP in Kimi and Muse; the form of `muse usage` and of `muse exec --json`; whether Muse keeps two sign-ins apart by folder.
