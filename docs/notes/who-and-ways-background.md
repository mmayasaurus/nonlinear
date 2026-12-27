# Background of the plans for who does what and for ways of working

Nobody needs this to build. It says what others do, what we took from it, where the plans differ from what was there before, and what was read. The plans are [the first](../superpowers/plans/2026-12-27-who-does-what-and-ways-of-working.md) (6c) and [the second](../superpowers/plans/2026-12-27-ways-of-working-and-rules.md) (6d).

## Picking somebody, and instructions: how others do it

Read on 2026-12-27, official pages and papers only.

| Who | How | What we take, and what not |
|---|---|---|
| **Claude Code's helpers** (`code.claude.com/docs/en/sub-agents`) | Each is a file with a description, and "Claude uses each subagent's description to decide when to delegate". The model is that of the conversation, or one that is named | A job has a name and one sentence what it is for. **Not:** the choice left to a model alone, one company only |
| **Codex's roles** (`learn.chatgpt.com/docs/agent-configuration/subagents`) | Three are there: `default`, `worker`, `explorer`. Own ones in a file with name, description, model and effort. Without a model it takes the parent's | Model and effort belong to the job |
| **Copilot's "Auto"** (`docs.github.com/en/copilot/concepts/models/auto-model-selection`) | "One system tracks real-time system health and availability, while the other evaluates task complexity." It changes models only "along natural cache boundaries" | First who can, then who suits. No change in the middle. The page doesn't say how it decides |
| **Grok Build's router**, behind its choice "Auto" (`docs.grok.com/build/agents-window/cursor-router`) | A classifier for each request. Whether people see the model is a setting, "Hidden is the default and recommended" | **The opposite:** it is always said who it was |
| **RouteLLM** (`github.com/lm-sys/RouteLLM`, Apache-2.0) | A trained router between two models, a strong one and a cheap one. Needs keys for both and one of OpenAI's for its embeddings, and a threshold that is set by examples | Not used. Two models only, and it works by paid keys. It knows nothing of plans, limits or who built what |
| **Papers on picking a model for code:** RouteMatrix (arXiv 2612.09311), CodeRouteBench (2612.10245), Agent-as-a-Router (2606.22902). I read their summaries | 28 routers solved fewer tasks than simply the best model of the pool, and at no lower cost. "Request-only routing remains difficult." What helped was knowing how such tasks went before | So the words of a request decide little here. What you say, room and your own counts decide. And "I choose" is a good first setting |
| **Claude's own advice on its instructions** (`code.claude.com/docs/en/agent-sdk/modifying-system-prompts`) | Adding is "the lowest-risk customization". With a text of one's own, tool guidance is "Lost (unless included)" and built-in safety "Must be added" | "Add to it" is the first setting, and the warning says why |

**Why ours is needed:** nothing of this knows several companies' plans together with their limits, who built what, and a yes. The ranking is about 200 lines. A library for it would bring more than it saves.

**On long instructions:** in one test models followed one instruction in about 96 % of the cases, and with twenty at once some followed as few as 20 % (arXiv 2608.02639; I read its summary).

**Anthropic's terms on its own text** (the Consumer Terms, section 3, and "Legal and compliance" of Claude Code). As read on 2026-12-27: they forbid to "decompile, reverse engineer, disassemble" and to "crawl, scrape, or otherwise harvest data"; the program "must not be modified". Reading one's own requests by the documented switch is none of these, as far as I understand it.

## Steps, rounds and rules: how others do it

Read on 2026-12-27, official pages and papers only.

| Who | How | What we take, and what not |
|---|---|---|
| **Claude's workflows** (`code.claude.com/docs/en/workflows`) | A script holds the steps. Agents can "adversarially review each other's findings before they're reported". Finished parts keep their results. In a repository they lie in `.claude/workflows/` | The steps in code, the rounds, "stop when a round finds nothing new". **Not:** a script that a model writes, one company, and "No mid-run user input" |
| **Symphony** (`github.com/openai/symphony`, `SPEC.md`) | One file `WORKFLOW.md` in the repository, with settings and one text for the agent. What a review is stands in that text. A change counts for future starts | A change counts for new work only. **Not:** steps that exist only as words to an agent |
| **Spec Kit's workflows** (`github.github.com/spec-kit/workflows/overview.html`; I read the overview, not the page on steps) | Steps in a file: agent, command, a stop for a person. "Existing runs keep the workflow definition saved when they started" | The version that a run began with. The warning to read a file of somebody else before using it |
| **Papers on rounds of review:** "More Rounds, More Noise" (arXiv 2603.16244, read in part) and "When Does a Second Model Help?" (2610.01471, read in part) | One pass was right in 30 % of what it reported, two passes in 17 to 20 %, a trial of three in 14 %. Two reviews by different models found 57 % of the planted mistakes, two by the same model 43 % | Another family; something to check for each finding; stop early; a round only after something changed. **Limits:** one author, planted mistakes, mostly texts and small pieces of code, no peer review |
| **Claude's hooks** (`code.claude.com/docs/en/hooks`) | A hook can add words at the start, at a message, before and after a tool, after shortening. "Write the text as factual statements rather than imperative system instructions", else the model may take it for an attack | Our line is a statement with the owner's words in quotation marks |

**Why ours is needed:** nothing here keeps to the steps when the program or the Mac stops in the middle, over agents of several companies. And none of them decides how a rule in plain words reaches an agent.

## What was asked for, and the task that builds it

| Asked for | Task |
|---|---|
| One main agent on a chosen account, for everything that has none of its own; what happens when it rests | 37, 41 |
| Certain agents or accounts for certain work, also several in order; "Always" and "Usually" | 26, 27, 41 |
| Three settings of one switch, the first is "I choose" | 26, 41 |
| Which account may get which work, private projects too, asked once in plain words | 26, 28, 41 |
| Code makes the list, the main agent may take from it, the core checks | 27, 38 |
| Prompts: answered, handed on, or offered as work; "Automatic" in all other chats; work inside of work | 28, 40 |
| Never in the middle of a piece; never hidden who it was; "Why?" | 28, 38, 41 |
| Learning by counting; now and then somebody else | 27, 36 |
| The yes for "whoever suits" | 38 |
| Plan only, plan first then key, only the key; the best key | 27, 39 |
| Model and effort beside the text box | A small change to 12a, in the second file under "What changes in other papers"; 28 |
| Instructions for all, a company, an account, a model, a kind of work, a team, a project, one agent | 29, 30, 34 |
| Add to the company's text, revise it, or use one's own; the warning; what still fits after an update | 29, 31 to 34 |
| What an agent really gets, how long it is, contradictions | 29, 34 |
| So many rounds of adversarial review before a pull request, by somebody certain or picked | 44, 48, 49 |
| Steps with who, numbers, and what happens if it doesn't work out | 44, 48, 51 |
| Own commands, written in the pane | 50 |
| Rules in one's own words; how agents hear of them; every way for every rule | 45, 46, 47, 54 |
| "Nonlinear decides" first, in one sentence; it goes on deciding, with "Undo"; what it never does by itself | 46, 47, 54 |
| One box for everything, "What should be different?", also in the main agent's chat | 54b |
| What was "no rule can turn this off": a setting for each, on at first; no highest number of ours | 45, 54 |
| Rights that the owner gives away, for one agent, a project or all | Named here: the first file's Global Constraints, and the second half of each "only the owner" test |
| "Done means" before a start, "Nobody", who checks, joining | Made elsewhere (the same table); what a way does with them: 45, 48, 49, 52 |
| "Go on with somebody else now"; an order of agents in "Why?"; Nonlinear's own part left out; how long a yes counts | 38; 28; 29, 34; 45 |
| Seen while it happens; changes count from now on; at first only the owner changes them | 44, 48, 54 |
| What it costs and what can't be done, beforehand | 53, 54 |
| Agents from outside are told, and held back only if the owner turns that on | 47, 52 |
| To share | 57 |
| Used first for Nonlinear itself | 56 |
| Easy things in sight, the rest folded in its own section; a row for each setting in the one table | The first file, "Easy first"; 34, 41, 54 |
| A sentence or a little "i" at every option | Not here: the plan of stage 13 |

## Where the plans differ from what was there, and why

- *A main agent whose program has tools of its own* (Gemini in Antigravity) can be chosen. Stage 6 says that who leads has "our tools and no others", and that a typed message sets off "never a program with files or commands". For such a program neither can be promised. The owner is told so at the choice, and it runs in an empty folder inside of the fence.
- *The pull request says that it was opened early* only on our card, and in its own text if `non pr` opened it. Stage 3 lets nothing of ours write on a pull request that is open already.
- *A button "Give this to…"* opens the pane and starts nothing by itself, and *a rule that an agent suggests* opens the page. So stage 6's list of what can be offered stays closed. A card "What should be different?" can be done right in the chat. That isn't against stage 6, whose list has nothing "for a rule or a setting": there the orchestrator offers something of its own. Here the words are yours, letter by letter. The place comes from our code, or from one question that sees nothing but those words. And what the card says is ours.
- *Instructions count from the next conversation on,* not from the next run: a run that goes on in its conversation keeps what it began with, because Claude Code does it so.

## Read on 2026-12-27

- **In full or nearly:** `code.claude.com/docs/en/workflows`, `/prompt-caching` ("Switching models means the next request reads the entire conversation history with no cache hits": one more reason not to change in the middle), `/agent-sdk/modifying-system-prompts`, `/legal-and-compliance`, and of `/cli-reference` all about instructions.
- **In part, or through a summary of the page,** so read again before relying on it: `code.claude.com/docs/en/sub-agents`, `/model-config`, `/hooks`, `/monitoring-usage`; `anthropic.com/legal/consumer-terms`; `learn.chatgpt.com/docs/agent-configuration/subagents`, `/docs/hooks`, `/docs/config-file/config-reference`; `github.com/openai/symphony` (`SPEC.md`), `github.com/openai/codex` (where its text lies), `github.com/lm-sys/RouteLLM`, `github.com/xai-org/grok-build`; `docs.github.com/en/copilot/concepts/models/auto-model-selection`; `docs.grok.com/build/agents-window/cursor-router`, `/build/features/hooks`, `/build/cli/reference`; `github.github.com/spec-kit/workflows/overview.html`; `antigravity.google/docs/hooks`, `/docs/subagents`, `github.com/google-antigravity/antigravity-cli/issues/50`; `kimi.com/code/docs/en/kimi-code-cli/customization/` with `agents` and `hooks`; `dev.meta.ai/docs/muse-code/` with `changelog`, `extending` and `configuration`, `meta-models.github.io/muse-code-sdk/next/guides/extend/hooks/`.
- **What a hook before a tool can refuse,** through a summary of each page: `code.claude.com/docs/en/hooks`, `learn.chatgpt.com/docs/hooks`, `docs.grok.com/build/features/hooks`, `antigravity.google/docs/hooks`, `kimi.com/code/docs/en/kimi-code-cli/customization/hooks.html`. Muse Code's page could be reached, but not the part about this.
- **Papers, by their summary or in part:** arXiv 2603.16244, 2610.01471, 2612.09311, 2612.10245, 2606.22902, 2608.02639.
- **Not found on any page:** how Copilot or Grok Build decide in detail; how long a company's program takes from its start to its first word (Task 25 measures it); whether Claude Code writes its requests to a folder without an exporter (Task 31); a way to put another text in place of Muse Code's own (its changelog only names a text of the developer's beside it); whether Muse Code's hooks can add words before a tool; whether Grok Build's two switches work without a window and fill in its placeholders; a study of rounds of review in which the code is mended in between, as here (Task 55 looks at our own).
