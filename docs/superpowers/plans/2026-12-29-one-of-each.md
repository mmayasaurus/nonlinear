# One of each

Many plans need the same thing: a setting, a list, a word on the screen, a store, a way in. This page says where the one of it lives and which task builds it. All others use it and point there. What stands on a page, and in which order, is in [One page, several plans](2026-12-28-one-page-several-plans.md).

"9i 6" is Task 6 of stage 9i. "13 1 or 12b 15" means whichever comes first, as it is written at the first one named.

## What a person sees

| Was there more than once | There is now | Where it lives | Built by |
|---|---|---|---|
| What agents may do without asking | Ask me before anything (at first) / Ask me for the risky things / Go ahead. "Use for new chats" leaves it out | For all, a project or one chat; the nearest counts. Goals go by it | 12 15; the setup (13 12) shows the same part |
| Who looks at finished work | "Who checks finished issues": Another kind of model / Any other agent / Only me / Nobody | A team, "Proof" (`teams.who_checks`) | 1b 20 |
| Who reviews a pull request | "An agent doesn't review its own pull request" | Crew, Rules, "What protects you" | 6d 45 |
| Agents on a page of Docs | "Agents on this page": Can't see it / Can read it / Can suggest / Can write | At the page's name (`pages.agents`) | 7 5; "Can suggest" 9i 22 |
| "Share…" | Only for other people, and nowhere while sharing is off | At the thing | 9f 11b |
| Who can see a thing | "Who can see this", with "Only me" as one of its choices | At the thing | 9f 7i, 11e |
| Who is at work where | "Who is where", two lines: who works on an issue, where I am in a page or a canvas | Preferences, People | 9f 7f; 9g 5 |
| All that leaves this Mac, and who gets in | "Who can see what". The setup shows a part of it | Preferences | 9f 11e, with `LEAVES` of 13 6 |
| Hours in which no agent starts | "Quiet hours". A goal can have hours of its own, and both have to allow a start | AI accounts | More AI programs 3; a goal's: 6 11 |
| How many agents at once | "Agents at once" | Crew, Rules, the numbers | 6 10; shown by 6d 54 |
| How much of a plan runs without you | "Share of a plan for work that starts by itself", 80 % at first. An automation may have a smaller one | Crew, Rules, the numbers | 6 10; an automation's: 9b 19 |
| A limit in dollars | One at each key, and one for all keys | API keys | API keys 4, 7 |
| What costs money beside a plan | "Paid credits of this account" (once the plan is used up) and "Paid fast modes" | At the account | 12 8 |
| How much of a free online day is used | One setting with two steps: from half on slower, from 70 percent on only what waits for you | How it gets there | Where it runs 8 |
| Files with passwords in a repository | "Secret files", three sentences below one another: what models get, what the tests need, what is kept before each turn | A repository's page | 9i 2, 9h 22 or 11 3 makes the part |
| Being away | One "I'm away" with one end and two choices, both off at first: tell other people, let agents go on with small questions | The menu bar, Crew, your profile (`owner.away`) | 9i 26; "Tell other people" 9f 7h |
| Putting something off | `H`, one window, each place with its own first choice. A reminder comes once; what repeats is an issue that repeats | Issues, projects, pages, chats, reviews | 4 3 and 9; 9h 12, 20 |
| What happened meanwhile | "While you were away", the newest part of the inbox | The Inbox, on the Mac and the phone | 1b 12; 2 4 |
| What is new after an update | "What is new", with what moved, links to the guide and the settings that are new. Nothing opens by itself | Preferences, New versions | 13 5 |
| Notices of the phone at night | "Notices at night", off at first. Pairing offers it | Phones | 2 4, 11 |
| Phones, another Mac, a browser elsewhere | One page, "Phones and other devices" | Preferences | 13 12c or 9i 27 gives it that name |
| The phone's files online aren't ours | Sending and taking stop, it shows what changed, and ours go up again only after a look | Phones | 2 8, 11 |
| Opening something in another program | "Open folder in…" and "Hand to another tool…", from one list (`open_in`) | A folder; an issue's menu | 9h 19 or 11 6 |
| A backup, also the locked one online | One page | Preferences, Backups | 1b 17; Where work is saved 11 |
| Word of an issue that enters a view | The bell at the view tells. An automation does something | The view; Automations | 9h 13; 9b 2 |
| What a word means | A word of ours opens the guide. For one of the project's own a model is asked, and only after a press | Marked words | 9i 20 |
| Trying things out | "Trial copy of Linear" is your own data. "Practice project" is made up | A window of its own; the setup | 1c 4; 13 11 |

## Words

| Word | Means only |
|---|---|
| Milestones | The parts of a project |
| Pieces | The parts of a goal's plan |
| Steps | Of a way of working, and of a guided way |
| Place | Where work is saved. What carries things to the phone and to people is a way |
| Rules | What agents have to follow. A project's rules stand in its Shared brain and under Crew, Rules: one list with two doors |
| Triage rules, Automations, Required before moving, Branch checks, What a review looks at | Each what it says, and never "Rules" alone |
| Note for this goal | What the owner said for one goal. What counts from now on is a rule |

## What is built

| Was there more than once | There is now | Where it lives | Built by |
|---|---|---|---|
| Lists of settings, of moved ones, and their search | `SETTINGS`, and `GONE { id, now, since, was_on }` for the search, the news, a setup file and "moved to" | `crates/wire/src/settings.rs` | 13 1 |
| What other apps call our things | One list for `⌘K`, the search of settings and the guide | `web/src/words/elsewhere.ts` | 13 1 |
| Rules of a project, for reviews and for agents | `house_rules` | The core | 6d 45 |
| May agents use a sign-in of another app | One store, also for tools that stand alone (`SignInOf`) | `crates/core/src/may_sign_in.rs` | More AI programs 3b |
| A window for a secret | `Desk::ask_secret` | The Mac's own window | 1c 5 |
| A window for a yes or no | `Desk::ask` | The Mac's own window | 11 9 or 12 5d |
| A place for longer decisions | The pane, with a switch for each thing it allows (`pane.terminal`, `pane.agents`) and one `Inside::freer` | `web/pane/` | 11 11 or 12 11 |
| A look for keys and private words | `look_through`, with the quick `keys_only`, one list of forms, one "Never send these" and one "Not a key" | `crates/core/src/look_through/` | 9i 6 (keys); 9e 10b (the rest) |
| Secrets for a command | One helper in `non run`, which refuses the name of a paid key | `crates/non/src/run_secrets.rs` | 9h 22 |
| What companies say | `SAYS`, only where an account can be suspended or closed, Tailscale's too | `crates/wire/src/company_says.rs` | More AI programs 3 |
| Something big from the phone to the Mac | Mail in pieces of 512 KB, on the Mac's disk if it is too big for memory, with a largest size for each kind | The phone's mail; the online copy stays as it is | 7 21 |
| What was imported | `imports`, `import_raw`, `imported_ids`, with the source in each row | The core | 1c 3; 9e 9 |
| Conversations from other programs | `other_talks`, with how each was brought | The core | 12 9b, 9c |
| Keys for other programs | An app's key with its rights. The mail's key is one | The core, "Who can get in" | 9e 2, 3; 9d 18 |
| What may be framed | One list, `FRAMES` | `crates/server/src/pages.rs` | 8 7 or 7 12 |
| When an issue begins to fit a view | `view_watch::begins` | `crates/core/src/view_watch.rs` | 9h 13 or 9b 2 |
| Opening another home in the app | `other_board.rs`. Where it runs gives it the open line | `crates/app/` | 13 12c; Where it runs 16 |
| Something passed on by hand | `.nonlinear-setup`, opened by one sheet. `.nonlinear/ways.json` is what lies in a repository, and an add-on, being a program, has a file of its own | The core | 13 10 or 9e 10d; 6d 57 |
| Shortcuts that the browser has too | `⌘F`, `⌘S` and `⌘P` are ours where a screen of ours answers them, on Windows with `Ctrl` | `web/src/keys.ts` | 9h 7; 11 6; 15 7 |
| Kinds of place | `SavePlaceKind` (where work is saved), `BackupPlaceKind` (backups), `CarrierSlot` (what a carrier holds) | `crates/wire/` | Where work is saved 11b; Where it runs 1b |
| What is left of something | `Allowance` of an AI plan, `CarrierAllowance` of a carrier | `crates/wire/` | 1b 18b; Where it runs 1b |
| Where files lie on each system | `system_paths.rs`. `places.rs` is about where work is saved | `crates/wire/src/` | 15 2 |
| Proposals of agents | `Op::ProposeWay` (a rule, a step, a choice) and `Op::ProposeIssue` (a draft) | `crates/wire/src/call.rs` | 6d 54; 9i 9 |
| What a test lets start a program | One list of exceptions in stage 11's Global Constraints | `no_list_of_actions_starts_a_program` | 11 11 |

## For later plans

1. Before a plan adds a setting, a list, a word or a store, it looks in these tables and uses what is there.
2. What is missing gets its line here in the same pull request: what it is, where it lives, and the task that builds it.
3. Two tasks that need the same thing name one of the two as its builder, and the other waits for it.
4. A change is made in the sentence that is wrong, in every plan that has it, and not in a note beside it.
