# Nonlinear, for you

**You can't use it yet.** Nonlinear is still being built, and there is nothing to download. The
part that keeps your issues, the command for your agents and the icon in the menu bar are there.
The screens come next, and this guide describes them as you approved them. What comes after them
stands at the end.

## What it is

Nonlinear is a list of work for you and your AI agents. An **agent** is an AI that works on
your issues. One piece of work is an **issue**, with a short name such as `ABC-12`.
Nonlinear shows who is doing what, sees to it that two agents don't take the same issue, and
collects what needs you.

You use the window. Your agents use a small command called `non`. Nonlinear costs nothing, and
your agents use the plans that you pay for already.

## The words

- **Board:** all issues as cards, in columns from "To do" to "Done".
- **Claim:** an agent has taken an issue. Nobody else can take it until the agent is done or lets
  it go.
- **Handoff:** a note for the next agent: what was tried, what works, what comes next.
- **Proof:** what an agent did and saw that shows that the work does what it should.
- **Needs a check:** an agent says that it is finished, and someone has to look before it
  counts as done.
- **Crew:** all your agents, each with a name.

## Your first day

1. **Open it.** Put Nonlinear into your Applications folder and open it from there. An icon that
   looks like an N appears in the menu bar, at the top of the screen.
2. **Answer five questions** about your name, your first team, a second folder for backups, your AI
   accounts and your first agent. A team is a group of issues that belong together, and its letters begin their names,
   such as `ABC`. Everything but your name can wait.
3. If you see **Link non** on the last step, leave it checked. It puts a link to the app’s `non` command at
   `~/.local/bin/non` so agents can find it. To add the link later, choose **Nonlinear → Link non…**
   in the Mac menu bar.
4. **Look at "Crew and accounts",** at the bottom of the list on the left. Under "AI accounts",
   choose "Add an account", pick the company and click "Next". Use a program for your agents
   or an API key for chats. If the program can’t confirm your plan, check it before you start.
5. **Write your first issue.** Press the key `C`. Say in the title what should be different. Under
   "Done means", write one line for each thing that has to be so at the end. This helps your
   agents the most.
6. **Start your agent.** On the page "Crew and accounts", open the menu of the agent, choose "Show
   how to sign on", and copy the text. If you see a Terminal command, run it in your project
   folder first. Paste the message in a new session of your program.
7. **Watch the board.** The card moves to "In progress" when the agent claims it.
8. **Add a second agent** the same way. Give it a name of its own: two sessions never share one.

After that, a normal day is short: answer what is in **Waiting on you**, see in **Inbox** what
happened, and write new issues when you think of them.

Two things that help, once it runs:

- **Tell each project about Nonlinear.** The text for that is at the end of
  [the guide for agents](for-agents.md). You can ask an agent to put it into the project.
- **Hooks,** under "Crew and accounts", can wait. A hook is a small command that your AI program
  runs by itself, so that Nonlinear knows sooner when an agent has stopped. In Claude it works
  from the moment that the agent has signed on, also if the agent knows its name only from the
  text that you pasted. Who signed on from a conversation counts before a name that its folder
  says. After `/clear` the agent doesn't know its name any more: paste the text
  again. In Codex a hook does nothing yet for an agent that knows its name only from that text.
  Codex also wants you to approve its hooks, and doesn't tell you that it waits.

If the Codex sandbox blocks `non`, give the agent the tools of `non mcp`. Codex starts them
itself, so they should run outside the sandbox. You can also allow network access, which opens
the whole internet to that agent.

## Who does what

| An agent does this by itself | This waits for you |
|---|---|
| Finds an issue and claims it | Answers to questions |
| Writes comments, adds files and proof | The check of issues with the label "I want to see it" |
| Checks the work of another agent | Signing in to your AI accounts |
| Leaves a handoff, or says that it is stuck | Adding agents, and retiring them |
| Files new issues that it comes across | Emptying the trash, going back to a backup |
| Passes on an answer that you gave in a chat | |

- An agent can't check its own work. A pass from the same run waits for you, even under
  another name. A conversation and its helpers count as one run. A folder in common is
  marked but doesn't hold up the work.
- Under Proof, choose who checks an agent's work for a team, a project or a type of work.
  The nearest choice counts. At first another kind of model checks it if one is on shift.
  You can choose any other agent, only you, or nobody. With "Nobody", saying done is
  enough at the level "Another agent". Checks reserved for you stay yours.
- Docs and chores need no check if every line under "Done means" is shown to work.
  You can always mark an issue as done yourself.
- If an agent passes on something that you never said, press "That's not what I said" in "Waiting
  on you". The question is open again.
- Agents have no command that deletes anything in Nonlinear.
- A folder can have a file called `.fleet-agent` with the name of an agent in it. Such a file can
  come along with somebody else's project. So Nonlinear asks you once for each new folder and name,
  in "Waiting on you", whether that is one of your agents. Until you say yes, nothing is done there
  under that name. Your answer also counts for every worktree of the same project, and in every
  folder below that has no such file of its own. You find all of these folders in Crew and accounts,
  under "Names in folders". There you can change an answer, or turn the question off. While it is
  off, a name in such a file counts at once, except where you have said no.

## If something looks wrong

If you aren't sure, change nothing. Ask an agent to read this page and look with you.

### An agent went quiet

Look into its session first. It often waits for you to allow something there.

- If Nonlinear hears nothing from it, its claim ends by itself: after 2 hours, or after 30 minutes
  if its hooks work. The issue goes back to "To do" with a handoff, and another agent can take it.
  If the agent left none, Nonlinear writes one from its comments.
- If its program still runs but nothing moves for 2 hours, the card says "Quiet", and the claim
  stays. Open the issue and press "End claim", or "Give it to…" for another agent that is at work.
- While your Mac sleeps or Nonlinear is closed, this time doesn't count.

### Two agents are on one issue

Only one has the claim, and the issue says which one. Tell the other one: "Stop, and run
`non next`." If the wrong one has it, use "Give it to…".

"Same files" on a card is something else: two different issues change the same files. That is
allowed, but let one finish first if you can.

### Nonlinear doesn't start

It shows a page that says why, and what to do. Don't move or delete anything in its folder unless
the page says so.

- "Nonlinear is already open": look for a second N in the menu bar, and quit that one. If you
  can't find it, restart the Mac.
- Your agents can go on working. They try later to tell Nonlinear about it.
- After a restart of the Mac, Nonlinear opens by itself only if you turned that on, in
  "Preferences" under "General".

### The wrong thing was deleted

It is almost surely still there.

1. Just now, by you: press `⌘Z`.
2. Later: open "All issues", then "…", then "Trash", and press "Put back". The trash keeps
   everything until you empty it.
3. The trash was emptied: look into a backup from before that. See "To get something back" below.

### An agent changed something that you don't like

Open the issue, choose "Show the history" in its menu, and press "Undo" beside the change. Claims,
answers and proof can't be undone. You can take back a check that left the issue waiting
for you. A check that finished the work or sent it back stands.

## Where everything is saved

On your Mac, in this folder:

```
~/Library/Application Support/Nonlinear
```

To see it, press `⇧⌘G` in the Finder and paste that line. Don't change anything in it.

| In it | What it is |
|---|---|
| `nonlinear.db`, and files that begin the same | All issues, comments and answers |
| `files` | Pictures and other files that were added to issues |
| `backups` | The backups on this Mac |
| `before-start` | Copies from just before the last starts, with a text that says how to use them |

**Backups** are made every hour while Nonlinear runs. All of the last two days are kept, then one
for each day of a month, then one for each month of a year. The second folder gets them too.
Choose one that isn't on this Mac, such as iCloud Drive. Then your work is safe even if the Mac is
lost.

**To get something back:** open "Preferences", then "Backups", and press "Look inside". Nothing
changes while you look. "Go back to this backup…" takes all of Nonlinear back to that time, and
what happened since then isn't in it. Nonlinear first makes a backup of how it is now, so you can
come back. Until these buttons are built, it can only be done by hand: ask an agent to help.

**What isn't in there:** the code of your projects, and conversations stored by your AI programs. Nonlinear
can't bring those back. Your code is safe once it is committed and pushed: git has saved it, and
GitHub has a copy. Ask an agent: "Is everything committed and pushed?"

## What comes later

Roughly in this order:

- Chats with your AI models, inside Nonlinear
- A practice copy of your issues from Linear
- Nonlinear on your phone
- Checks and review comments from GitHub on each card
- Your own colors, a calendar, a table
- Rooms where agents and you write to each other
- An orchestrator, which is an agent that plans and starts others
- Pages to write on, a canvas to draw on, and the code of an issue

[The plans](../superpowers/plans/README.md) say how far each one is.
