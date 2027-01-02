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
| Anybody, while everything is stopped | Start a command all the same | It is asked before the question, after the yes, and twice under the lock that “Stop everything” takes too. What runs ends with it, and its window names it before. `nothing_starts_while_everything_is_stopped`, `stop_everything_ends_what_runs_and_names_it_before` |
| Undo, a template, an automation, an import, a backup that is put back | Bring a command along | The commands are in `run-commands.json` beside the database, and only the pane's answer writes there. Nothing of the database can name one. A restore makes a new folder without that file, and the old one stays in the folder from before |
| A project's file, or an agent that changed it | Have another line run under a name that was approved | What a command leads to is kept with the yes. If it is different, the question shows both. `a_changed_script_is_asked_about_again_with_both_versions` |
| A project's file | Have the question show a harmless line while another one runs | `leads.rs` takes a command apart as the shell does it, or not at all: a variable, a pattern, a group or a word that it doesn't know ends the trail, and the question says so each time. A `cd` counts only where it surely runs, or what comes after it is lost. `a_script_is_only_shown_from_a_folder_that_is_sure`, `a_line_is_taken_apart_as_the_shell_does_it_or_not_at_all`, `the_question_shows_what_is_behind`, `an_offer_with_a_space_shows_the_right_folder` |
| A project's file | Put a link in the place of a folder that was approved | Nothing is followed through a link, or out of the work folder. The question names it. `a_link_instead_of_a_folder_is_said` |
| A project's file | Use a letter that looks like another one | Each character that isn't plain is named below its lines, with its number. `what_a_mac_makes_of_a_command_is_refused_by_name` |
| A project's file | Put words into the command that is offered | The words of an offer are ours. Only the name of a folder gets in, as one word for the shell and with `./` in front. `a_folder_name_runs_nothing`, `an_offer_names_no_option_of_cd` |
| A change while the question is open, or a window that closes | Run what nobody saw, or where nobody sees it | All of it is read again after the yes, and once more when the owner's shell is through with its settings, right before the command begins. That includes whether the issue still has this folder. `a_yes_counts_only_for_what_was_there_when_it_was_asked` |
| A file with passwords or keys, such as `.env`, `.npmrc` or `.cargo/config.toml` | Get shown, or kept in our file | By its name or by what is in it, it is never read into either. The question says that it isn't shown, and that nobody can tell whether it changed. `a_token_for_cargo_is_neither_shown_nor_kept`, `what_programs_keep_keys_in_is_never_read` |
| The settings of the owner's shell | Bring back a key that costs money, or `CDPATH` | Both go out once more after them, right before the command. `what_costs_money_goes_out_after_the_owners_settings` |
| The settings of the owner's shell, or somebody who swaps the folder while they run | Have the command run in another folder than the question named | After the settings it goes back to that folder. When it gets the word, it makes sure that it is still in the one of that name, or it ends. `a_command_runs_in_its_folder_wherever_the_settings_went` |
| Somebody who puts a link or a file into `runs/` | Have the next start take away files of another folder | The folder is never opened through a link. Only what has the name and the form of our notes is read and taken away. `a_start_removes_nothing_through_a_link` |
| What a program prints | Write over other lines, set the clipboard or a title, hide a link, look like a question | The server makes plain lines of it and leaves out every request to a terminal. The page draws them as text in a frame, without links. `a_program_draws_nothing_but_lines`, `web/tests/code-runs.spec.ts` |
| What a program prints, sent to an issue | Pass for the owner's words to an agent | It goes into a file that is marked as from outside, and only as it was shown. The comment has the owner's words alone. It only goes to the issue for which it ran. `output_stays_in_memory_until_what_was_shown_is_sent`, `what_ran_for_one_issue_is_not_another_ones_output` |
| A program that doesn't want to end | Go on where nobody sees it | See below. `a_stop_ends_everything_that_was_started`, `a_program_ends_when_nonlinear_is_gone` |

## How a program ends

It ends when it is stopped, by itself or with “Stop everything”, when its work folder goes, with the
last window, and with the app. First comes a request, and force after five seconds, or two when the
app ends. All of it takes about ten seconds at most.

- Everything in its process group ends together.
- What left the group is found by who started whom. Somebody looks twice a second at first, and
  then every two seconds. While it ends, somebody looks without a pause until nobody new appears.
  `what_starts_while_it_ends_ends_too`
- What is left then is named in the panel, and its note stays for the next start. If the Mac doesn't
  say who is still there, the panel says that, and the note stays too.
- If Nonlinear is stopped hard, a small watcher in the group sees its pipe close and ends the group.
  Until the command begins, another one does that.
- The next start ends what the notes in `runs/` name, by number and by the time each began.

## What stays open

- **A trail ends at programs such as `vitest` or `cargo test`.** They run whatever code and tests the
  folder has now. `ENDS` in `leads.rs` has their names, and the question says nothing more about them.
  At every other program that isn't known it says that it can't tell.
- **Between the last look and the command** there are some thousandths of a second. A script is
  read later still, when its line comes, and a test when the program gets to it. A file that
  changes by then runs as it is then.
- **A program can slip away** if it leaves its group and its parent between two looks. Something
  that means to hide can do that. So can a service that it asks to start something, such as Docker.
- After a hard stop of Nonlinear, what left the group runs on until the next start.
- The command is the one place where a password could be typed. It is kept, and it is the first line
  of what is sent. The window for sending says to look for passwords.
- Somebody who can write in the data folder can change `run-commands.json`. They can already do
  what the owner can. The question shows the command, but a file that they make look approved is no
  longer shown as changed.
- The words of the owner's own shell count: what `npm` is there, nobody checks. Inside
  an npm script `node_modules/.bin` goes first, so a package can bring its own `npm` or `sh`.
- A person can press Run without reading.
