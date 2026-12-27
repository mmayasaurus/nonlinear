# Stage 1a: what was proved, and what wasn't

Stage 1a is the part of Nonlinear that keeps the work: the database, the server, and `non`, the command that agents use. The design names eight points under "It works when". This page says for each of them what was tried, what came out, what nobody has tried yet, and what could still go wrong. It was written on 2026-12-27.

**In short:** four points hold (1, 2, 4 and 8). Point 3 holds in tests that move the clock, and still needs a real agent. Three points (5, 6 and 7) need the real programs of Claude and Codex, and that trial is the owner's. Nonlinear has broken none of its promises in what was tried.

| | Point | Result |
|---|---|---|
| 1 | 200 programs claim one issue at once, and one gets it | **Holds** |
| 2 | The server is killed again and again, and nothing is lost or half done | **Holds** |
| 3 | A claim ends after 30 quiet minutes, and never too early | **Holds with a clock that the tests move.** Not tried yet with a real agent |
| 4 | The same request sent twice makes one change | **Holds** |
| 5 | A real Claude session signs on, claims, hears an answer and leaves a handoff | **Not tried yet** |
| 6 | A real Codex session does the same | **Not tried yet** |
| 7 | With the app closed, an agent's work goes on and the message is clear | **Not tried yet** with a real agent |
| 8 | A backup is put back, and everything is there | **Holds** |

**How it was tried.** For points 1, 2, 4 and 8 the finished programs ran as an agent meets them: a real server, a real data folder on the disk, and `non` started as a program of its own each time. The tests are in `crates/proof/tests/`. A shorter form of each runs with every check on GitHub. The long form was run on 2026-12-27 on a Mac with an M5 Pro, with the programs built as for a release.

Each test was also tried on code that was broken on purpose, in 14 ways: 200 agents get the issue, a yes is said without saving, the server stands still, the same request is done twice, the window isn't told of something, the backup lacks a file, and so on. Every time the test noticed.

## 1. 200 programs claim one issue at once

**What was tried.** 200 agents were on shift. All of them claimed the same issue at the same time. This was done in two ways, because "at the same time" is easy to say and hard to do:

- *Let go together.* 200 programs were started and waited. Once all 200 had said that they were ready, one signal let all of them go. This is closest to real life. But the Mac can't run 200 programs in the same instant, so they arrive over a short time.
- *All at the door.* All 200 programs were running and had already asked for the issue. The questions were held back until the last one was there, and then all went to the server.

**How often:** 50 rounds of each, so 100 races and 20,000 claims.

**Result: holds.** In each of the 100 races exactly one agent got the issue. The other 199 were told to stand down, and each of them was told who has it. The history has one claim for each race, by the agent that was told so.

**Not tried:** more than 200 at once, and agents on more than one Mac.

**What could still go wrong.** The server talks with 100 programs at a time. The others wait at its door, and `non` waits there for up to 5 seconds. The server takes the claims one after the other and saves each, and nearly all of the time is the server's. On a quiet Mac the last of the 200 had its answer after 1.4 to 2 seconds. In three rounds while other people's tests kept the Mac very busy it took up to 7.1 seconds, and still everybody got in: the last ones have to be inside after 5 seconds, not finished. On a Mac that is a good deal slower than that, some agents would be told that Nonlinear isn't running. They wouldn't get the issue by mistake, but they would have to try again.

## 2. The server is killed at random moments

**What was tried.** Eight agents worked at once, and the owner beside them. They filed issues, claimed them, let them go, commented, wrote handoffs, attached files, gave them as proof, said that they were stuck, finished work, checked the work of others and asked questions. The owner answered, and wrote descriptions. Meanwhile the server was killed 20 times, the hard way, as when the power of a program is cut. About half of the kills came at any moment. The others came right after the server had saved something and before anybody heard of it, which is the worst moment there is.

**How often:** 10 runs, each with other choices. Each run made at least 1,000 changes. Together that was 11,251 requests for a change and 200 kills. 10,070 of them were answered with yes and 1,157 with no, mostly because somebody else had the issue already. For the other 24 the agent was told that it isn't known.

**Result: holds.** After each run all of this was looked at:

- Everything that an agent was told is done was there, exactly once.
- Nothing was there that an agent was told isn't done. Each of the 24 that nobody could be sure of was there whole, or not at all.
- Each issue, comment, claim, handoff, question and file had its line in the history, and each such line had what it speaks of.
- Every attached file was whole, byte for byte.
- The window follows what changes by a number. It was told of every change, with no gap, also across the kills.
- The database's own two checks found nothing.

**Not tried:** a power cut, or a Mac that crashes. Then what the disk hasn't written yet can be lost too, and killing a program doesn't show that. A full disk and a disk with faults are tried in smaller tests only. Things in the trash aren't in this test yet, because the trash is being built just now. The place for them is marked.

**What could still go wrong.** The test chooses its moments by chance. 200 kills make a hole unlikely, and don't rule one out. And a very busy Mac makes Nonlinear slow: while somebody else's whole test run was going, 28 changes once took 17 seconds. Nothing got lost by that. One earlier long run was even given up by the test itself. It allowed one minute for the changes until the next kill, which were up to 98, and most likely the busy Mac needed longer just then. Now the test gives up only when nothing at all gets done for a minute. The same run then passed seven times.

## 3. A claim ends after 30 quiet minutes, and never too early

**What was tried.** Only in tests that move the clock, so that nobody has to wait. They were there before, and run with every check:

- A claim ends after 30 quiet minutes (`thirty_quiet_minutes_ends_it`), and doesn't because the Mac slept (`sleep_ends_nothing`).
- An agent that comes back after that can't change the issue (`a_returning_agent_is_refused`).
- A worker that only changes files for 45 minutes keeps its claim (`file_changes_keep_a_silent_worker_going`). That the real server sees such files change is tried with real files (`the_real_program_sees_files_that_change_also_after_a_crash`).
- Many made-up working days, with everything that has cost an agent its issue before (`crates/core/tests/walk.rs`).

**Result:** holds there.

**Not tried yet:** a real Codex worker that writes code for 45 minutes, and a Mac that really sleeps. The owner will start Codex through `non run` on a copy for tests, with a quiet time of 3 minutes instead of 30, give it more than 5 minutes of work, and look whether it still has its claim.

**What could still go wrong.** A real program may be quiet in a way that nobody thought of.

## 4. The same request sent twice makes one change

**What was tried.** This happens when the server has done something, and is gone before its answer is out. `non` can't know then whether it was done. So it sends the same request again as soon as there is a server. It was part of the runs of point 2, with the real `non` and the real server.

**How often:** In the 10 runs `non` sent 1,118 requests again after a kill, and then got an answer. 146 of them had been done already before the kill. For 96 of those the test itself had the answer lost, right after the server gave it. For the other 50 that happened by chance.

**Result: holds.** Each of these changes was there once. Whoever had asked got the very answer that had been lost.

**Not tried:** the same request again after more than seven days. By then Nonlinear has forgotten the answer. `non` gives up after 5 seconds, so it never does that.

**What could still go wrong.** In these runs there was a server again within 0.3 seconds each time. On a very busy Mac it took up to 2.5 seconds in other runs, and once 8.4. If the server stays away for longer than those 5 seconds, `non` says that it isn't known whether the change was done, and that the agent should look first. An agent that doesn't look and repeats the command makes a second change.

## 5. A real Claude session

**Not tried yet.** What Claude's hooks send was seen in a trial (`hooks-trial.md`), and the tests of `non hook` send the same by themselves.

**What the owner will do:** put the text from `non hooks show` into the settings of a throwaway folder, open a session there on a copy for tests, and ask it to take the next issue. In the history there should be: it signed on by itself, claimed the issue, was told about an answered question, and left a handoff. After that the hooks are taken out again.

## 6. A real Codex session

**Not tried yet.** The tests of `non run` start small programs in the place of Codex.

**What the owner will do:** the same with `non run -- codex exec`, together with the 45 minutes of point 3.

## 7. With the app closed, work goes on

**Not tried yet with a real agent.** The tests show that `non` says one plain sentence when there is no server ("Nonlinear isn't running. Carry on with your work and try again later."), that `non run` starts the program all the same, and that a hook never slows an agent down (`the_server_being_closed_is_plain`, `a_server_that_is_closed_keeps_nobody_from_working`, `a_closed_server_never_slows_the_agent`).

**What the owner will do:** close Nonlinear while the Codex of point 6 is working, and see whether it carries on.

## 8. A backup is put back

**What was tried.** A data folder got some of everything: two teams, a project, labels, issues that belong together or block each other, a finished one, one that waits for a check, one that was sent back, one that moved to another team, comments, handoffs, questions with and without an answer, a fact, and files, one of them with two versions and one of 3 MB. An agent was still working on one of the issues. The server made a backup by itself. Then the backup was put into a new folder by hand, with the steps that the text for people gives, and a server was started there.

**How often:** once with every check, and five times in a row for this page.

**Result: holds.**

- `non list` and `non view` said the same on both servers for every issue, and so did its comments, the open questions, the areas and the search.
- Every version of every file was the same, byte for byte.
- Every row of the database was there. Only what a start makes was new: a new key for each agent, because no backup has the keys.
- The agent that had an issue still had it, and went on. Another one was told who has it, claimed a free one, and filed a new issue, which got the next free number.

**Not tried:** a backup on another Mac or from a second backup folder on another disk, and a very large one. Things in the trash aren't in this test yet either. The settings of the window aren't, because only the window can make them.

**What could still go wrong.** Nobody but a person can put a backup back so far, by copying files. The text for people says how, and is about going back in the same folder. For a new folder nobody has written the steps down yet.

## To run it again

```sh
cargo test --release -p nonlinear-proof --locked -- --ignored
```

This runs the 50 rounds of point 1, and one run of points 2 and 4. `CHANCE=7` in front of it gives a run the choices of number 7 again. The moments are never quite the same, because the Mac shares its time in another way each time.
