# Nonlinear, for you

**Not everything here is there yet.** This guide shows stage 1 as it was drawn and approved.
The part that keeps your issues, the command for your agents and the icon in the menu bar are
built. The screens are being built now, so a button in here can still be missing. There is no
download yet. What comes later says "comes with stage N".

## What it is

Nonlinear is a list of work for you and your AI agents. One piece of work is called an
**issue**, and each has a short name, such as `ABC-12`. Nonlinear shows who is doing what,
sees to it that two agents don't take the same issue, and collects what needs you.

You use the window. Your agents use a small command called `non`. Nonlinear costs nothing.
Your agents use the plans that you pay for already.

## Four words

- **Claim:** an agent has taken an issue, and nobody else can take it until the agent is done
  or lets it go.
- **Handoff:** a note about what was tried, what works and what comes next, so that the next
  agent doesn't start from nothing.
- **Proof:** what an agent did and saw that shows that the work does what it should, in words,
  in a file or both.
- **Needs a check:** the agent says that it is finished, and somebody else has to look before
  it counts as done.

## Your first day

1. **Open it.** Put Nonlinear into your Applications folder and open it from there. An icon
   that looks like an N appears in the menu bar at the top of the screen.
2. **Answer four questions:** your name, your first team, a second folder for backups, your
   first agent. A team is a group of issues that belong together. Its letters begin every issue
   name, such as `ABC`. Everything but your name can wait.
3. **Say yes to "Let your agents find Nonlinear".** Without it, they can't find the command
   `non`. It is also in the menu "Nonlinear" at the top of the screen.
4. **Look at "Crew and accounts".** Your crew is all your agents. Under the accounts, each
   should say "Signed in with a plan". "Runs on a paid key" means that each request costs money:
   press "Sign in…" there.
5. **Add hooks,** on the same page. A hook tells Nonlinear by itself that an agent is at work.
   You see what is added before you say yes. Codex then wants your approval too, in Codex itself.
   Until you give it, its hooks do nothing, and Codex doesn't say so.
6. **Write your first issue.** Press `C`. Say in the title what should be different. Under
   "Done means", write one line for each thing that has to be so at the end. This helps your
   agents the most.
7. **Start your agent.** In its menu on the crew page, choose "Show how to sign on" and copy the
   text. Open a new session of Claude or Codex in the folder of your project, and paste it.
   Nonlinear can't start agents for you yet. That comes with stage 6.
8. **Watch the board.** The card moves to "In progress" when the agent claims it.
9. **Add a second agent** the same way, with a name of its own. One name can be at work in one
   folder at a time.

After that, a normal day is short: look at **Waiting on you** and answer, look at **Inbox** to
see what happened, and write new issues when you think of them.

It helps if each project tells its agents about Nonlinear. The text for that is at the end of
[the guide for agents](for-agents.md). You can ask an agent to put it into the project.

## Who does what

| An agent does this by itself | This waits for you |
|---|---|
| Finds an issue and claims it | Answers to questions, in "Waiting on you" |
| Writes comments, adds files and proof | The check of issues with the label "I want to see it" |
| Checks the work of another agent | Signing in to your AI accounts |
| Leaves a handoff, or says that it is stuck | Approving hooks in Codex |
| Files new issues that it comes across | Adding and retiring agents |
| Passes on an answer that you gave in a chat | Emptying the trash, going back to a backup |

- An agent can't check its own work. Small work, such as docs and chores, can be done without a
  check. You can always mark an issue as done yourself.
- An agent doesn't have to stand still while it waits for you. It can go on with something else.
- If an agent passes on something that you never said, press "That's not what I said" in
  "Waiting on you". The question is open again.
- Agents have no command that deletes anything in Nonlinear.

## If something looks wrong

**An agent went quiet.** Look into its session first. It often waits for you to allow
something there.

- If nothing is heard from it for 30 minutes, its claim ends by itself. The issue goes back to
  "To do", and another agent can take it. If the first one left no handoff, Nonlinear writes one
  from its comments. Without hooks it can take 2 hours.
- If its program still runs but nothing moves, the card says "Quiet". Then the claim doesn't end
  by itself. Open the issue and press "End claim", or "Give it to…" for another agent that is
  at work.
- While your Mac sleeps or Nonlinear is closed, this time doesn't count.

**Two agents are on one issue.** Only one can have the claim. The issue shows which one, at
"… has this". Tell the other one: "Stop, and run `non next`." If the wrong one has it, use "Give
it to…". The flag "Same files" is something else: two different issues change the same files.
That is allowed, but let one finish first if you can.

**Nonlinear doesn't start.** It shows a page that says why, and what you can do. If there are
steps, do them in order.

- Don't move or delete anything in its folder unless the page says so.
- "Nonlinear is already open": look for a second N in the menu bar, and quit that one. If you
  can't find it, restart the Mac.
- Your agents can go on working. They tell Nonlinear about it when it runs again.
- After a restart of the Mac, Nonlinear opens by itself only if you turned that on, in
  Preferences under "General".

**The wrong thing was deleted.** Don't worry, it is almost surely still there.

1. Just now, by you: press `⌘Z`.
2. Later: open "All issues", then "…", then "Trash", and press "Put back". The trash keeps
   everything until you empty it.
3. The trash was emptied: it is still in the backups from before that, as long as those are
   kept. See "To get something back" below.

**An agent changed something that you don't like.** Open the issue, choose "Show the history" in
its menu, and press "Undo" beside the change. Claims, answers, checks and proof can't be undone,
because an agent went on from there.

**You aren't sure.** Change nothing, and ask an agent to read this page and look with you.

## Where everything is saved

On your Mac, in this folder:

```
~/Library/Application Support/Nonlinear
```

To see it, press `⇧⌘G` in the Finder and paste that line. Look, but don't change anything in it.

| In it | What it is |
|---|---|
| `nonlinear.db` and the files beside it that begin the same | All issues, comments and answers |
| `files` | Pictures and other files that were added to issues |
| `backups` | The backups on this Mac |
| `before-start` | Copies from just before the last starts, with a text that says how to use them |

**Backups** are made every hour while Nonlinear runs. All of the last two days are kept, then
one for each day, then one for each month, for about a year. The second folder gets them too.
Choose one that isn't on this Mac, such as iCloud Drive. Then your work is safe even if the Mac
is lost.

**To get something back:** open Preferences, then "Backups", and press "Look inside". Nothing
changes while you look. "Go back to this backup…" takes all of Nonlinear back to that time, and
what happened since then isn't in it. Nonlinear first makes a backup of how it is now, so you can
come back. If Nonlinear doesn't start at all, the page that it shows says what to do.

**What isn't in there:** the code of your projects, and your chats with Claude or Codex. Nonlinear
doesn't save those and can't bring them back. Your code is safe when it is committed and pushed
with git. You can ask an agent: "Is everything committed and pushed?"

## What comes later

| What | When |
|---|---|
| A practice copy of your issues from Linear | At the end of stage 1 |
| Nonlinear on your phone | Comes with stage 2 |
| Checks and review comments from GitHub on each card | Comes with stage 3 |
| Your own colors, a calendar, a table | Comes with stage 4 |
| Rooms where agents and you write to each other | Comes with stage 5 |
| An orchestrator, an agent that plans and starts others | Comes with stage 6 |
| Chats with every model, inside Nonlinear | Comes with stage 12, whose first part comes right after the window |
