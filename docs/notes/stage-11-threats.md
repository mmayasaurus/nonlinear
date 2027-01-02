# Who can start a command of Run or Test?

Only the person at the Mac, in the Mac's own question, each time. This page is about what is
built: Run and Test in the Code tab. The terminal and the view of the running app aren't built,
and Task 14's attack hasn't happened. Until then the everyday app offers none of it.

A program that is started this way can do whatever its owner can. Nothing here is a fence around
it. What is kept out are the others: a page, an agent, a file of the project, a stolen key.

| Who or what | What they could try | What stops it, and the test that holds it |
| --- | --- | --- |
| A script on our page, or a stolen window key | Start a command, change one, or say yes | The calls name an issue, a folder and “run” or “test”. They have no field for a command or an answer, and an unknown field is refused. `nothing_but_a_person_in_the_pane_starts_a_command` |
| An agent | The same with its own key | Only a window may call them. The same test |
| The page again | Put the question under somebody's fingers | The Mac draws the question. It ignores presses for 600 ms and Return. `accepts_work_press` in `mac_tests.rs` |
| Undo, a template, an automation, an import, a backup that is put back | Bring a command along | The commands are in `run-commands.json` beside the database, and only the pane's answer writes there. Nothing of the database can name one. A restore makes a new folder without that file, and the old one stays in the folder from before |
| A project's file, or an agent that changed it | Have another line run under a name that was approved | What stands behind a command is kept with the yes. If it is different, the question shows both. `a_changed_script_is_asked_about_again_with_both_versions`, `a_script_brings_along_what_it_starts` |
| A project's file | Put words into the command that is offered | The words of an offer are ours. Only the name of a folder gets in, as one word for the shell |
| A change while the question is open | Run what nobody saw | The folder, the files and the kept command are read again after the yes. If anything is different, nothing starts |
| A file with passwords that a command reads | Get shown, or kept in our file | It is never read. The question says each time that nobody can tell whether it changed. The second test above |
| What a program prints | Write over other lines, set the clipboard or a title, hide a link, look like a question | The server makes plain lines of it and leaves out every request to a terminal. The page draws them as text in a frame, without links. `a_program_draws_nothing_but_lines`, `web/tests/code-runs.spec.ts` |
| What a program prints, sent to an issue | Pass for the owner's words to an agent | It goes into a file that is marked as from outside, and only as it was shown. The comment has the owner's words alone. `output_stays_in_memory_until_what_was_shown_is_sent` |
| A program that doesn't want to end | Go on where nobody sees it | See below. `a_stop_ends_everything_that_was_started`, `a_program_ends_when_nonlinear_is_gone` |

## How a program ends

It ends when it is stopped, when its work folder goes, with the last window, and with the app.
First comes a request, and force after five seconds, or two when the app ends.

- Everything in its process group ends together.
- What left the group is found by who started whom. Somebody looks twice a second at first, and
  then every two seconds.
- If Nonlinear is stopped hard, a small watcher in the group sees its pipe close and ends the group.
- The next start ends what the note in `runs/` names, by its number and the time it began.

## What stays open

- **Only the nearest lines are compared.** A line can start another program, and that one can have
  changed: `vitest` runs the tests that are in the folder now. Nobody could list all of that.
- **A program can slip away** if it leaves its group and its parent between two looks. Something
  that means to hide can do that. So can a service that it asks to start something, such as Docker.
- After a hard stop of Nonlinear, what left the group runs on until the next start.
- The command is the one place where a password could be typed. It is kept, and it is the first line
  of what is sent. The window for sending says to look for passwords.
- Somebody who can write in the data folder can change `run-commands.json`. They can already do
  what the owner can, and the question still shows what is about to run.
- A person can press Run without reading.
