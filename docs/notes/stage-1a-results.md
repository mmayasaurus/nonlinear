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

**How it was tried.** For points 1, 2, 4 and 8 the finished programs ran as an agent meets them: a real server, a real data folder on the disk, and `non` started as a program of its own each time. The tests are in `crates/proof/tests/`. A shorter form of each runs with every check on GitHub. The long form was run on 2026-12-27 on a Mac with an M5 Pro, with the programs built as for a release. Undo and the trash came into Nonlinear after the first long runs. So there are three sets of numbers, all from the same day: a short one with the code of now (commit bef79b6), a short one from a few hours before (commit 5b545c4), and a longer one with the code before undo and the trash (commit f6d08e2, called "the earlier code"). Each number below says which it is. After these runs only the server's rule for which connection has to make room was changed again, as told under point 1. The long runs weren't repeated after that.

The `non` that was tried is the same code as in the finished app, but built without the one switch that lets the app's own copy open the owner's everyday data. The tools for agents (`non mcp`) say the same to the server in another way. They have tests of their own and weren't part of this.

**What the tests notice, and what they don't.** Each was also tried on code that was broken on purpose, in about 30 ways: two agents get the issue, a yes is said without saving, a comment lands on another issue or under another name, an attachment has somebody else's file, an issue is said to be done and isn't, a stop costs an agent its issue, the server hangs for 50 seconds, an undo brings back something else or takes a comment away, an issue comes back out of the trash without its comments, the window isn't told of a question, the backup lacks the newest work, and so on. The tests as they are now notice all of these. Twelve of them went unnoticed at first, until the tests were mended. They still don't notice if `non` takes half an answer for a yes: a test of `non` itself does. And they aren't made to measure speed: they fail only if one command takes more than 30 seconds, if nothing at all gets done for a minute, or if a whole run takes far too long.

## 1. 200 programs claim one issue at once

**What was tried.** 200 agents were on shift. All of them claimed the same issue at the same time. This was done in two ways, because "at the same time" is easy to say and hard to do:

- *Let go together.* 200 programs were started and waited. Once all 200 had said that they were ready, one signal let all of them go. This is closest to real life. But the Mac can't run 200 programs in the same instant, so they arrive over a short time.
- *All at the door.* All 200 programs were running and had already asked for the issue. The questions were held back until the last one was there, and then all went to the server.

**How often:** 5 rounds of each with the code of now, so 10 races and 2,000 claims. The same with commit 5b545c4. Before that 50 rounds of each with the earlier code, so 100 races and 20,000 claims.

**Result: holds.** In each of these 120 races exactly one agent got the issue. The other 199 were told to stand down, and each of them was told who has it. The history has one claim for each race, by the agent that was told so.

With every check on GitHub 60 agents race and not 200, three rounds of each kind. The Macs there may be too slow for 200, as told below, and a test that fails for that reason says nothing about claims. So a fault that shows only with more than 60 is found by the long run, and not by every check.

**Not tried:** more than 200 at once, and agents on more than one Mac.

**What could still go wrong.** A Mac that is too slow for 200 at once. The server talks with 100 programs at a time. The others wait at its door, and `non` waits there for up to 5 seconds. The server takes the claims one after the other and saves each, and nearly all of the time is the server's. On a quiet Mac the last of the 200 had its answer after 1.4 to 2 seconds (earlier code). In the other 20 races other people's work kept the Mac busy, and it took 3.2 to 6.8 seconds with the code of now and 4.6 to 7.3 with commit 5b545c4. Still everybody got in: the last ones have to be inside after 5 seconds, not finished.

On a Mac that is slower than that, two things happen to some of the 200:

- Some aren't let in, and are told that Nonlinear isn't running, although it is. They have to try again.
- Some got in and lost their connection again before there was an answer. They are told that it isn't known whether it was done. An agent that is told so may have the issue, and has to look. While others wait, the server makes room by ending connections that haven't shown a key yet. It did that also to some who had said everything, only because it was slow itself. That was a fault of Nonlinear, and it is mended. Whether it was the reason each time isn't known, because this can't be seen from outside. The server still ends a connection that says nothing for a tenth of a second, and a very slow Mac can make `non` that slow. That rule stays: without it, a page in a browser could keep all agents out. The mend itself first had a hole: a program that asked again and again without a key, and never waited for an answer, could keep every agent out. That is closed, and has a test of its own. Closing it had a price at first: a connection was sure of only three answers without a key, and the window's page takes itself and its files that way, 11 together. While 150 agents crowded in, 5.5 to 7 of 100 of these files got no answer. Now a connection is sure of twelve in its first second. In the same try no file was lost, and a test counts how many the page takes. That was with a reader that takes each file as fast as it can. One that paused for 20 milliseconds after each 64 KB lost about a third of its files, with the rule of three and also with the older code in main. That wasn't tried again with twelve.

The short form of this test, then still with 200, was run slowed down on purpose on the busy Mac of that morning. With that fault mended (commits a10ceba and 5b545c4) it failed in two of four tries: 4 and 40 of the 200 weren't let in, and the last one took 9.9 and 11.6 seconds. Nobody was told there that it isn't known. In one such try with the earlier code it was the other way round: of the 79 without an answer 74 were told that. The test's message says how many met which limit.

## 2. The server is killed at random moments

**What was tried.** Eight agents worked at once, and the owner beside them. They filed issues, claimed them, let them go, commented, wrote handoffs, attached files, gave them as proof, said that they were stuck, finished work, checked the work of others and asked questions. The owner answered, wrote descriptions and took some of them back, and put issues into the trash and got them out again. Meanwhile the server was ended 20 times at once, without a chance to finish anything. About half of the kills came at any moment. The others came right after the server had saved something and before anybody heard of it, which is the worst moment there is.

**How often:** One run with the code of now: 1,228 requests for a change and 20 kills. 1,007 of them were answered with yes and 219 with no, nearly all because somebody else had the issue already. For the other 2 the agent was told that it isn't known. Among the changes were 22 undos, 20 issues that went into the trash and 19 that came back out.

One run with commit 5b545c4: 1,167 requests and 20 kills, with 1,007 yes, 158 no and 2 not known, and 29 undos, 14 issues into the trash and 14 out of it.

Before that 10 runs with the earlier code, each with other choices, and without undo and the trash. Together that was 11,251 requests and 200 kills, with 10,070 yes, 1,157 no and 24 not known.

**Result: holds.** After each run all of this was looked at:

- Everything that somebody was told is done was there, exactly once.
- Nothing was there that somebody was told isn't done. What nobody could be sure of was there whole, or not at all.
- Each issue, comment, claim, handoff, question and file had its line in the history, and each such line had what it speaks of.
- The database's own two checks found nothing.
- The window follows what changes by a number. It was told of every issue that changed, with no gap, also across the kills.

These were looked at only in the two runs with undo and the trash, because the tests didn't do it before:

- Each change was on the issue that it was meant for, and by the one who had asked for it.
- What each attachment names is the file that was sent, byte for byte. Before that only the files themselves were compared.
- The status of each issue, and whether it is in the trash, were as the history says. An undo brought back what was there before.
- No comment and no file went into the trash along with an undo, with another issue, or when its own issue came back. This was looked at only in the run with the code of now.
- No agent lost its issue because the server was stopped.
- The window was also told of questions, decisions, the crew and the trash.
- No command of an agent took longer than 30 seconds.

**Not tried:** Other kinds of change: moving an issue to another team, relations, facts, projects, changes to the crew, signing off, and the trash for anything but issues. Removing something from the trash for good isn't part of it either: only the owner does that, by hand. Also not tried: a power cut, or a Mac that crashes. Then what the disk hasn't written yet can be lost too, and killing a program doesn't show that. A full disk and a disk with faults are tried in smaller tests only.

**What could still go wrong.** The test chooses its moments by chance. 240 kills make a hole unlikely, and don't rule one out. And a very busy Mac makes Nonlinear slow: while somebody else's whole test run was going, 28 changes once took 17 seconds. Nothing got lost by that. One earlier long run was even given up by the test itself. It allowed one minute for the changes until the next kill, which were up to 98, and most likely the busy Mac needed longer just then. The same run passed six times while the cause was looked for, and once with the test as it was then. Now the test gives up when nothing at all gets done for a minute, when one command takes longer than 30 seconds, or when the whole run takes longer than two hours.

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

**How often:** In the run with the code of now `non` sent 96 requests again after a kill, and then got an answer. 15 of them had been done already before the kill. For 9 of those the test itself had the answer lost, right after the server gave it. For the other 6 that happened by chance. In the run with commit 5b545c4 it was 104 requests, of which 14 had been done, 8 and 6. In the 10 earlier runs it was 1,118, of which 146 had been done, 96 and 50.

That a change had been saved before the kill was compared for all 29 of the first two runs. In the 10 earlier ones that was compared only for the 50.

**Result: holds.** Each of these changes was there once. Whoever had asked got the very answer that had been lost.

**Not tried:** the same request again after more than seven days. By then Nonlinear has forgotten the answer. `non` gives up after 5 seconds, so it never does that.

**What could still go wrong.** In the run with the code of now there was a server again within 0.2 seconds each time, in the one with commit 5b545c4 within 1.8, and in the 10 earlier ones within 0.3. In other earlier runs on a very busy Mac it took up to 2.5 seconds, and once 8.4. If the server stays away for longer than those 5 seconds, `non` says that it isn't known whether the change was done, and that the agent should look first. An agent that doesn't look and repeats the command makes a second change.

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

**What was tried.** A data folder got some of everything: two teams, a project, labels, issues that belong together or block each other, a finished one, one that waits for a check, one that was sent back, one that moved to another team, comments, handoffs, questions with and without an answer, a fact, and files, one of them with two versions and one of 3 MB. There was an issue in the trash with a comment and a file on it, and one more of each that had gone there by themselves before it, one that had come back out, and a description that was taken back. An agent was still working on one of the issues. Then the server was ended at once, without a chance to finish anything, so that the newest work was only in the log beside the database. The next one made a backup by itself. Then the backup was put into a new folder by hand, with the steps that the text for people gives, and a server was started there.

**How often:** once with every check. For this page: three times with the code of now, and five times in a row with the earlier code, without the trash and without the hard end.

**Result: holds.**

- `non list` and `non view` said the same on both servers for every issue, and so did its comments, the open questions, the areas and the search.
- Every version of every file was the same, byte for byte.
- Every row of the old database was in the new one, except when Nonlinear was last there. Only what a start makes was new: a new key for each agent, because no backup has the keys.
- The agent that had an issue still had it, and went on. Another one was told who has it, claimed a free one, and filed a new issue, which got the next free number.
- The issue that was in the trash came back out of it as it had been.

**Not tried:** a backup on another Mac or from a second backup folder on another disk, and a very large one. The settings of the window aren't in it, because only the window can make them.

**What could still go wrong.** Nobody but a person can put a backup back so far, by copying files. The text for people says how, and is about going back in the same folder. For a new folder nobody has written the steps down yet.

## To run it again

```sh
cargo test --release -p nonlinear-proof --locked -- --ignored
```

This runs the 50 rounds of point 1, and one run of points 2 and 4. `ROUNDS=5` in front of it makes it 5 rounds. `CHANCE=7` in front of it gives a run the choices of number 7 again. The moments are never quite the same, because the Mac shares its time in another way each time. How long each test took is in `tmp/proof-times.txt` in the build folder afterwards.
