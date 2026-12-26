# Mockups

The approved look, and the scripts that draw it.

- `kit.py`: palettes for every theme (light and dark), all three icon sets, status marks, crew portraits
- `board.py`, `screens.py`, `more.py`: the screens
- `daily.py`: the screens that stage 1b adds for every day: flags, New issue, menus, the bar for several issues, `⌘K`, both values.
- `needs_you.py`: what needs you: Inbox, a notice on the Mac, My issues, the strip with an agent's work, the history of an issue, the trash, moving a card that an agent has, search, the list of shortcuts
- `setup.py`: setting up: the first start, the team switcher
- `accounts.py`: AI accounts, hooks, adding an agent, retiring one
- `teams.py`: a team's settings, a project's settings, linking GitHub
- `usage.py`: Usage and stats: how full the AI plans are, tokens, and the work that was done
- `rest.py`: preferences, what the window says before the Mac asks about notifications, backups, looking inside one, the bars of the copies, empty screens, Nonlinear stopped, the menu in the Mac's menu bar
- `issue.py`: the page of an issue: reading it, changing it where it stands, its menu, who has it, an issue that nobody has
- `issue_states.py`: the page of an issue that is stuck, and of one that needs your check; ticking a line of "Done means"; tying an issue to another one
- `day.py`: a day to pick, at "Due" of an issue and at "From, to" of a project
- `waiting.py`: Waiting on you: a question, a check, an answer that was passed on, a notice of Nonlinear itself
- `files.py`: the files of an issue: a picture, a PDF, text, a film, sound, what is only shown as text or not at all, adding several, a proof that is in the trash
- `small_ones.py`: Nonlinear doesn't answer, searching inside a view, drafts, the menu of All issues, making a project or a team, the shared brain, moving an issue to another team, the link for `non`, a paid key in the crew list, two backups on the same disk, two states of Usage and stats
- `chats.py`: Chats: you and one AI at a time, on an AI account or on this Mac, several beside each other
- `chat_states.py`: chats when something comes in between, finding one, files that go along, adding a model of this Mac
- `icon.py`: the app's icon, three proposals on one sheet (`AppIcon`, on the canvas page "Themes and icons"): at 512, 128, 32 and 16 pixels, in the Dock, and as the sign in the menu bar. **C, needle and thread, is the one**
- What several of the new screens share is at the end of `kit.py`: every flag with its mark, color and word, menus, small windows, keys
- `project/`: the finished screens, made to open in a Claude Design canvas
- `python3 build.py` (Python 3.12 or newer) redraws `project/` and says whether every color can be read. The new screens are on the canvas page "New in 1b", one row for each, with dark and the app's smallest window (960 by 640) at the right. A chat in a window of its own can be smaller, and is drawn at 620 by 640. `node static.mjs` then writes plain pages to `static/` that open in any browser

These are pictures with working buttons, not app code. Take the colors, icons and spacing from here. Don't build the app on top of them.

## Read them with the plan

Names, counts, times and sums are samples, and they don't always agree from one drawing to the next. What a number counts and when a flag shows is in [the plan of stage 1b](../superpowers/plans/2026-12-26-stage-1b-the-window.md). The exact lines of a hook are those that `non hooks show` prints. Tokens are counted from the session files of Claude and Codex only; for any other program the page says "Not counted", and shows how full its plan is if the program tells.

**A day to pick:** the week begins as the Mac's region says (in the drawings on Sunday), and there are always six weeks, so that nothing jumps from month to month. The chosen day is filled, the one that the arrow keys are at has a ring, today has a dot, and days of another month stand on a gray ground. "End of the week" is the next Friday. While the end of a project is chosen, days before its beginning can't be pressed. The small window hangs beside its button and moves up as far as it has to.

**Notices on the Mac:** `TellMe` comes once, the first time that something that is turned on in Preferences happened while the window wasn't in front, and only when the window is in front again. "Yes, let my Mac ask" brings up the Mac's own question. Whoever clicks that question itself, and not "Allow" under "Options", has said no, and the Mac opens its settings (tried on macOS 26.4). So a no isn't the last word: for two minutes, and whenever the window comes to the front, Nonlinear looks again. As soon as notices are allowed, `TellMeOff` goes away by itself and a word says so. The Mac never asks a second time, so which line stands in Preferences goes by what the Mac says. After "Not now" it hasn't asked yet: `PreferencesUnasked`, and its button brings up `TellMe` again. After a no or "Leave it off", or when somebody turned notices off later: `PreferencesOff`, and its button opens the Mac's settings. While notices are allowed, neither is there.

**Chats** are a stage of their own, after 1b (section 2.13 of the design), in two steps. *Talk:* any model, with nothing to open or run. *Work in a project:* what `Merino` and `Weld` do in these drawings, "Work in a project" in the picker, and the question before a command. That second step waits for its own security review and a separate yes. Its three buttons ("Allow once"…) are drawn by the app itself and not by the page, as the plan of stage 11 says, but stand in the same place.

- A tab is an open chat. A press brings it up in the place that was used last. One that is on the page already gets the keyboard. Several tabs can be chosen at once, because several chats stand on the page, and the row of tabs says that to a screen reader too. The Tab key stops at one of them, and the arrow keys go to the others. The colored ring is around the chat that the keyboard writes in; the dot means that it is writing, the question mark that it asks something.
- A chat is moved by its tab or its head. While it is held, the place where it would land is marked, and says in words what happens. The line between two chats can be dragged, or moved with the arrow keys. The page looks the same the next time.
- The cross at a chat puts it away, and it stays in the tabs. The cross at a tab closes the tab, and the chat is still found by the search beside it. A chat that is writing goes on.
- A cloud: the words go to that company. A Mac: they stay here. A face: it is one of the crew, and the line below shows its issue and pull request, live.
- Which models there are, and what they are called, comes from each program itself. The names here are samples.
- **Tuning** is the button in the line to write in, and in the picker. It opens what this one model has to set and nothing else: which steps of effort there are, whether there is a fast mode, comes from the program. It counts for this chat, from the next message on; "Use for new chats" makes it the usual for this model. While something works in a project, more is there: Ultracode for Claude, and the last two steps of effort for Codex (Ultra, which splits big jobs among helpers, and Persistent). In a chat that just talks they aren't shown, because they need tools.
- **Gemini** runs in Antigravity, which hands its settings to other programs in a form made for that (model, thinking level, mode). "Two models together" is Google's Orchestrator, which it lists as a model.
- **Edits** ("Plans first", "Asks", "By itself…") is there in a project only. "By itself" is a freer mode. A press on it only asks for it: the choice is made in the part that the app draws itself, as every "Allow". It counts for that one chat and is shown at it all the time. "Use for new chats" leaves it out, so a new chat never begins with it.
- **The question before a command** shows the exact command, its folder and whose agent asks. "Allow in this chat" covers the same command in the same folder and nothing else, and says so.
- **A model of this Mac** has three places: the few settings that matter most in the menu; behind "Everything there is to set…" all that Splash takes with a message (`ChatFine`), each with plain words and its usual name; and what counts from its next start in its own settings (`ChatModelSet`). In both, a free line takes whatever else Splash knows, and it is checked first. What keeps it shut in can't be changed there or in the free line: this Mac only, no internet, Nonlinear's own key.
- **When something comes in between,** the chat says so in the place where the answer would go on: what happened, what is kept, and what can be done. What had come of an answer stays. What was typed stays too, and "Send" is gray while nothing can be sent. In a chat that stopped halfway it isn't, because the program comes back with the next message: "Go on" carries on the answer, and whatever is written instead goes along with what had come. Nothing is tried again by itself, and Nonlinear never changes to another account or model by itself.
- **Another model in the middle of a chat** gets the chat so far as its first message, and one line says so.
- **What costs money beyond a plan is never on by itself.** Claude's fast mode is paid from usage credits even while the plan has room, so it is off and says why. Google's AI credits, which go on after a plan is used up, stay off too. Codex's fast mode uses more of the plan, so it is an ordinary switch.
- When rooms come (stage 5), *Chats* is where you talk with one, *Rooms* where several do. So the one-to-one part of `Rooms` and `ChatWork` moves here.

**In the drawings, but not in stage 1b:** Calendar and Table; Docs and Rooms; the pages Plan, Docs and Room of a project; what a card, a pull request or the strip says about checks and review comments on GitHub; "Second opinion", "Pause" and "Start with a brief"; `ChatWork`. The sidebar and the tabs show only what exists.

**Where an older drawing shows the same thing, the newer one counts:**

| What | Build it like | Not like |
|---|---|---|
| Cards, rows and their flags ("Blocked by NON-21", "Stuck") | `FlagsBoard`, `FlagsList` | `Main`, `List` ("Waits for NON-21", "failed 3 times") |
| The crew | `CrewWork`, `Accounts`, `Hooks` | `Crew`, which has the limits and pauses of stage 5 |
| An issue | `IssuePage` and what belongs to it | `Issue`, which has "Second opinion", "Pause" and GitHub's checks |
| Waiting on you | `WaitingAsk`, `WaitingCheck`, `WaitingSaid`, `WaitingNotice` | `Waiting`, which has questions only |
| The shared brain | `BrainPage`, `BrainMenu` | `Brain`, which doesn't say who used a fact last or when to check it again |
| The last step of the first start | `StartNon`, with the link for `non` | `StartAgent` |
| How the app looks | `PreferencesLook` | `Appearance`, the whole page of stage 4 |

`Files` is the editor of stage 7; `FilePicture` and the drawings beside it are what stage 1b has.

## What is drawn for stage 1b, and for Chats

On the canvas page "New in 1b", from top to bottom. `…Dark` is the same screen in Fleece dark, `…Small` the smallest window.

| What | Drawings |
|---|---|
| **Every day** | |
| Flags on the board and in a list | `FlagsBoard`, `FlagsList`, `FlagsBoardDark`, `FlagsBoardSmall`, `FlagsListSmall` |
| New issue, and again after "Create another" | `NewIssue`, `NewIssueNext`, `NewIssueDark`, `NewIssueSmall` |
| The filter menu | `Filter`, `FilterDark`, `FilterSmall` |
| The display menu | `Display`, `DisplaySmall` |
| Several issues at once; small: the question before the trash | `Several`, `SeveralDark`, `SeveralSmall` |
| `⌘K`, empty and with something typed | `Command`, `CommandFind`, `CommandDark`, `CommandSmall` |
| Two people changed the same thing: a long text, a short value | `Both`, `BothShort`, `BothDark`, `BothSmall` |
| **What needs you** | |
| Inbox, and a notice on the Mac | `Inbox`, `InboxDark`, `InboxSmall`, `Notice` |
| My issues | `MyIssues`, `MyIssuesSmall` |
| The strip with an agent's work: on the crew page, on the board, four agents, beside a chat (later) | `CrewWork`, `BoardWork`, `WorkStates`, `ChatWork`, `CrewWorkDark`, `CrewWorkSmall` |
| The history of an issue, with Undo; when it has changed since; after an Undo | `History`, `HistoryChanged`, `HistorySmall` |
| The trash, and emptying it | `Trash`, `TrashEmpty`, `TrashEmptyDark`, `TrashEmptySmall` |
| Moving a card that an agent has | `Held`, `HeldSmall` |
| Search | `Search`, `SearchSmall` |
| The list of shortcuts | `Shortcuts`, `ShortcutsSmall` |
| **Setting up** | |
| The first start, four steps | `StartYou`, `StartTeam`, `StartBackup`, `StartAgent`, `StartBackupDark`, `StartBackupSmall` |
| The team switcher | `TeamSwitch`, `TeamSwitchSmall` |
| AI accounts; while signing in; adding one | `Accounts`, `AccountsAsking`, `AccountAdd`, `AccountsDark`, `AccountsSmall` |
| Hooks, and adding them | `Hooks`, `HooksAdd`, `HooksSmall`, `HooksAddSmall` |
| Adding an agent; how it signs on, also on an account with a folder of its own; its account has a paid key; small: the name is taken | `AgentAdd`, `AgentSignOn`, `AgentSignOnRun`, `AgentAddPaid`, `AgentAddDark`, `AgentAddSmall` |
| Retiring an agent, and bringing it back | `AgentMenu`, `AgentRetire`, `AgentRetired`, `AgentRetireSmall` |
| A team's settings: name, statuses, labels, how much proof | `TeamGeneral`, `TeamStatuses`, `StatusAdd`, `TeamLabels`, `LabelJoin`, `TeamProof`, `TeamLabelsDark`, `TeamStatusesSmall`, `TeamProofSmall` |
| A project's menu, its settings, and the trash question | `ProjectMenu`, `ProjectSettings`, `ProjectTrash`, `ProjectSettingsDark`, `ProjectSettingsSmall` |
| GitHub: linked, choosing, not signed in, its program missing | `TeamGitHub`, `GitHubAdd`, `GitHubSignIn`, `GitHubMissing` |
| **Usage and stats** | |
| AI plans; tokens by issue; an account that didn't answer; nothing counted yet; small and scrolled down | `Usage`, `UsageIssues`, `UsageTrouble`, `UsageEmpty`, `UsageDark`, `UsageSmall`, `UsageSmallDown` |
| Work | `UsageWork`, `UsageWorkDark`, `UsageWorkSmall` |
| **The rest** | |
| Preferences | `Preferences`, `PreferencesLook`, `PreferencesLookDark`, `PreferencesSmall` |
| Notices on the Mac: before it asks, after a no, after "Not now", and while they are turned off | `TellMe`, `TellMeOff`, `PreferencesUnasked`, `PreferencesOff`, `TellMeDark`, `TellMeSmall` |
| Backups; the last one failed; looking inside one; going back | `Backups`, `BackupsTrouble`, `LookInside`, `GoBack`, `LookInsideDark`, `BackupsSmall`, `LookInsideSmall` |
| The bars of a test copy and of the practice copy | `BarTest`, `BarPractice` |
| Empty: the board, Inbox, Waiting on you, search | `BoardEmpty`, `InboxEmpty`, `WaitingEmpty`, `SearchEmpty`, `BoardEmptyDark`, `BoardEmptySmall`, `SearchEmptySmall` |
| Nonlinear stopped, or can't start | `Stopped`, `StoppedDark`, `StoppedMissing` |
| The menu in the Mac's menu bar, and quitting while agents work | `MenuBar`, `Quit` |
| **One issue** | |
| The page of an issue, from the top and scrolled down to what happened | `IssuePage`, `IssuePageDown`, `IssuePageDark`, `IssuePageSmall`, `IssuePageSmallDown` |
| Changing it where it stands: its text, a line of "Done means", its labels; its menu | `IssueWrite`, `IssueLine`, `IssuePick`, `IssueMenu` |
| Nobody has it; giving it to somebody; small: ending a claim | `IssueFree`, `IssueGive`, `IssueFreeDark`, `IssueEnd` |
| Stuck, with an open question that is answered right there; one that needs your check, with Accept and Send back | `IssueStuck`, `IssueCheck`, `IssueStuckDark`, `IssueCheckDark`, `IssueStuckSmall`, `IssueCheckSmall` |
| Ticking a line of "Done means" yourself; tying it to another issue, first how, then which one; small: taking a tie away, and what it belongs to | `IssueTick`, `IssueTie`, `IssueTieFind`, `IssueUntie`, `IssueUntieParent` |
| A day to pick, at "Due"; one that is typed; typed, but no day; "From, to" of a project; small: just opened on an issue without a day, and a project with its end | `DayPick`, `DayTyped`, `DayOdd`, `DayRange`, `DayPickDark`, `DayPickSmall`, `DayRangeSmall` |
| **Waiting on you** | |
| A question; a check with its proof; sending it back | `WaitingAsk`, `WaitingCheck`, `WaitingBack`, `WaitingCheckDark`, `WaitingCheckSmall` |
| An answer that an agent passed on; a notice of Nonlinear itself | `WaitingSaid`, `WaitingNotice`, `WaitingNoticeDark`, `WaitingSaidSmall`, `WaitingNoticeSmall` |
| **Files** | |
| A picture with its versions; a PDF; text, and an older version | `FilePicture`, `FilePdf`, `FileText`, `FilePictureDark`, `FilePictureSmall` |
| A web page or an SVG, shown as text; a kind that can't be shown; small: a very long text | `FileHtml`, `FileOther`, `FileLong` |
| A film, playing on the page (the web view brings the controls); one that is too big for that; small: one that can't be played here, and sound | `FileFilm`, `FileFilmDark`, `FilmBig`, `FilmOdd`, `FileSound` |
| Dropping several; on their way, one too big; a proof that is in the trash | `FilesDrop`, `FilesSending`, `FileTrashed`, `FilesSendingDark`, `FilesSendingSmall` |
| **The small ones** | |
| Nonlinear doesn't answer for a moment: the board, an issue where what changes something is grey, and a new issue that can be begun | `NoAnswer`, `NoAnswerIssue`, `NoAnswerNew`, `NoAnswerDark` |
| Searching inside a view; drafts, opened from New issue; the menu of All issues, with the ways to the history and the trash | `ViewSearch`, `Drafts`, `AllMenu`, `ViewSearchSmall` |
| Making a project; adding a team; a project that can't go to the trash, because somebody works in it | `ProjectNew`, `TeamNew`, `ProjectHeld` |
| The shared brain; the menu of a decision | `BrainPage`, `BrainMenu`, `BrainPageDark`, `BrainPageSmall` |
| Moving an issue to another team, and what is said afterwards; small: moving several | `MoveTeam`, `MoveTeamDone`, `SeveralMore` |
| The first start with the link for `non`; agents on a paid key; backups on the same disk, and something left over | `StartNon`, `CrewPaid`, `BackupsSame` |
| Usage and stats: an answer that nobody knows yet; the numbers as a table | `UsageOdd`, `UsageTable` |
| **Chats** (after stage 1b) | |
| Several beside each other; which model, just to talk or to work in a project; dark; small | `Chats`, `ChatNew`, `ChatNewWork`, `ChatsDark`, `ChatsSmall` |
| Moving one; one that floats, and one that asks before it runs a command | `ChatMove`, `ChatFloat` |
| Tuning a chat; what there is to set for Claude, Codex, Gemini and a model of this Mac; everything that Splash takes with a message, and when a model starts | `ChatTune`, `ChatTunes`, `ChatFine`, `ChatModelSet` |
| A model of this Mac: while it starts, all of them, before a big one starts; the very first chat | `ChatStart`, `ChatModels`, `ChatBig`, `ChatFirst` |
| A chat that stopped, a plan that is used up, not signed in, a model that didn't start; dark | `ChatTroubles`, `ChatTroublesDark` |
| Finding a chat; files that go along, and one that can't; a chat in a window of its own | `ChatSearch`, `ChatFiles`, `ChatWindow` |
| Adding a model of this Mac; nothing there to run one | `ChatModelAdd`, `ChatNoSplash` |
