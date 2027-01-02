# What is drawn, and what is built

The layouts in this folder are approved. **Before you build or change a screen, look here for its drawing, and build that one.** If you have to differ, say so in the pull request, with the reason.

Read on 2026-12-30 by five readers, each drawing against the code of the branches of that day. Light, dark and small versions of one drawing are one line. `page ready` means that the page exists with made-up data and isn’t connected yet. Change a line when you build what it names.

## Everyday pages

| Drawings | What it shows | State | Where | Drawn, and missing in what is built |
|---|---|---|---|---|
| `Main`, `BoardDark` | Original board layout | replaced | — | Replaced by `FlagsBoard` (`FlagsBoardDark`). |
| `List` | Original all-issues list layout | replaced | — | Replaced by `FlagsList`. |
| `Issue` | Original issue page layout | replaced | — | Replaced by `IssuePage`. |
| `Waiting` | Original questions-only Waiting on you | replaced | — | Replaced by `WaitingAsk`, `WaitingCheck`, `WaitingSaid`, `WaitingNotice`. |
| `FlagsBoard`, `FlagsBoardDark`, `FlagsBoardSmall` | Board cards with pull requests, a right-click menu and `+N` flag details | built | `/team/:team/issues`, `/project/:project/issues` (board.tsx, row.tsx, live-why.tsx, row-menu.tsx) | |
| `FlagsList`, `FlagsListSmall` | Grouped issues with pull requests, flag details and portraits | built | `/team/:team/issues`, `/project/:project/issues` (list.tsx, row.tsx, live-why.tsx, row-menu.tsx) | |
| `WaitingLine`, `WaitingLineSmall` | Time in current status in issue list | built | `/team/:team/issues`, `/project/:project/issues` (list.tsx, row.tsx) | |
| `WaitingCard` | Time in status on board cards and Display | built | `/team/:team/issues`, `/project/:project/issues` (row.tsx, display.tsx) | |
| `NewIssue`, `NewIssueDark`, `NewIssueSmall` | New issue with duplicate check, Type and Area | built | `/new` (new-issue.tsx, live.tsx) | |
| `NewIssueNext` | New issue reset after Create another | built | `/new` (new-issue.tsx, live.tsx) | |
| `Filter`, `FilterDark`, `FilterSmall` | Filter menu with submenu and active chips | built | `/team/:team/issues`, `/project/:project/issues` (filter.tsx) | |
| `Display`, `DisplaySmall` | Display popover for grouping, sorting, card fields | built | `/team/:team/issues`, `/project/:project/issues` (display.tsx) | |
| `Several`, `SeveralDark`, `SeveralSmall` | Multi-select action bar and bulk trash prompt | built | `/team/:team/issues`, `/project/:project/issues`, `/mine` (several.tsx, trash-question.tsx) | |
| `SeveralMore` | Multi-select More menu including “Do this for each…” | begun | `/team/:team/issues`, `/project/:project/issues`, `/mine` (several.tsx) | |
| `Command`, `CommandDark`, `CommandSmall` | Command menu with contextual issue actions | built | Always-on (`⌘K`) (command-menu.tsx, live.tsx) | |
| `CommandFind` | Command menu issue search results | built | Always-on (`⌘K`) (command-menu.tsx) | |
| `Both`, `BothDark`, `BothSmall` | Long-text edit conflict dialog with diff | built | Window-wide (not-saved.tsx, both-values.tsx) | |
| `BothShort` | Short-value edit conflict two-choice dialog | built | Window-wide (not-saved.tsx, both-values.tsx) | |
| `Inbox`, `InboxDark`, `InboxSmall` | Inbox split view with activity and reply | built | `/inbox` (inbox.tsx, live.tsx) | |
| `AskedForAccess` | Nora asks to suggest changes to a page | not built | `/inbox` | Allow or refuse with an optional reply. |
| `ProjectHandOver` | Receiving a project offer | not built | `/inbox` | Accept or decline before the deadline. |
| `InboxSuggested`, `InboxSuggestedDark`, `InboxSuggestedSmall` | Inbox > Suggested with a proposed sentence from How claims work | `begun` | `/inbox` (inbox.tsx, docs/suggestions.tsx) | “Suggested” is a tab of its own beside “Activity”, with the cards of the page. `What matters` / `The rest` and suggestions for rules and issues are missing. |
| `Notice` | macOS system notification banner with Dock badge | built | Native app (notice_center.rs, notices.rs) | ? (Live macOS banner untested in automated test builds per done.md). |
| `MyIssues`, `MyIssuesSmall` | My issues with layout, Display and search controls | built | `/mine` (mine.tsx, live.tsx) | |
| `CrewWork`, `CrewWorkDark`, `CrewWorkSmall` | Agent work with links to messages, questions and rules | built | `/crew` (work-strip.tsx, live-crew.tsx) | `CrewInApp` keeps the work strip and replaces the tabs. |
| `BoardWork` | Agent work side strip beside board | built | `/team/:team/issues`, `/project/:project/issues` (work-strip.tsx, issues.tsx) | |
| `WorkStates` | Four agent work strip states side-by-side | built | work-strip.tsx | |
| `ChatWork` | Agent work beside a chat | begun | `/rooms`, rooms.tsx, rooms/live.tsx, live-crew.tsx | Direct messages show the work strip. Chats still lacks it. |
| `History`, `HistorySmall` | Issue or workspace history with Undo | built | `/issue/:issue/history`, `/history` (history.tsx, live.tsx) | |
| `HistoryChanged` | Undo conflict dialog when value changed since | built | `/issue/:issue/history`, `/history` (undo-changed.tsx) | |
| `Trash` | Trash list with per-item restore buttons | built | `/trash` (trash.tsx, live.tsx) | |
| `TrashEmpty`, `TrashEmptyDark`, `TrashEmptySmall` | Empty trash confirmation dialog with checkboxes | built | `/trash` (trash.tsx) | |
| `Held`, `HeldSmall` | Claim-end confirmation when dragging held card | built | `/team/:team/issues`, `/project/:project/issues` (board.tsx, claim-question.tsx) | |
| `Search`, `SearchSmall` | Full-page search across issues, comments, files, brain | built | `/search` (search.tsx, live.tsx) | |
| `Shortcuts`, `ShortcutsSmall` | Keyboard shortcuts reference dialog | built | Always-on (`?`) (shortcuts.tsx, keys.ts) | |
| `IssuePage`, `IssuePageDown`, `IssuePageDark`, `IssuePageSmall`, `IssuePageSmallDown` | Issue detail page, activity feed, sidebar facts | built | `/issue/:issue` (issue-page.tsx, facts.tsx, activity.tsx) | |
| `IssueWrite` | Inline description editor with Attach and Preview | built | `/issue/:issue` (in-place.tsx) | |
| `IssueLine` | Editing met Done means line with still-counts prompt | built | `/issue/:issue` (means.tsx) | |
| `IssuePick` | Label multi-select picker on issue sidebar | built | `/issue/:issue` (facts.tsx) | |
| `IssueMenu` | Issue header `…` overflow menu | built | `/issue/:issue` (menu.tsx) | |
| `IssueFree`, `IssueFreeDark` | Unclaimed issue page with Give it to button | built | `/issue/:issue` (holder.tsx, issue-page.tsx) | |
| `IssueGive` | Giving an issue to one agent on shift | begun | `/issue/:issue` (holder.tsx) | The shared “Who does it” picker is drawn only. |
| `IssueEnd` | End-claim confirmation popover on issue sidebar | built | `/issue/:issue` (holder.tsx, end-claim.tsx) | |
| `IssueStuck`, `IssueStuckDark`, `IssueStuckSmall` | Stuck issue with inline question and flag rows | built | `/issue/:issue` (issue-page.tsx, why.tsx) | |
| `IssueCheck`, `IssueCheckDark`, `IssueCheckSmall` | Issue awaiting check with Accept and Send back | built | `/issue/:issue` (issue-page.tsx, files.tsx, screen.tsx) | |
| `IssueTick` | Owner ticking Done means line with proof popup | built | `/issue/:issue` (means.tsx) | |
| `IssueTie` | Linking issue step 1: choose relationship kind | built | `/issue/:issue` (ties.tsx) | |
| `IssueTieFind` | Linking issue step 2: search target issue | built | `/issue/:issue` (ties.tsx) | |
| `IssueUntie` | Removing a link via row `…` menu | built | `/issue/:issue` (ties.tsx) | |
| `IssueUntieParent` | Removing parent link via header `…` menu | built | `/issue/:issue` (ties.tsx) | |
| `DayPick`, `DayPickDark`, `DayPickSmall` | Date picker popover with shortcuts and calendar | built | `/issue/:issue`, `/new`, calendar/table (day-pick.tsx) | |
| `DayTyped` | Date picker parsing natural typed date | built | day-pick.tsx | |
| `DayOdd` | Date picker message for unrecognized typed date | built | day-pick.tsx | |
| `DayRange`, `DayRangeSmall` | Project start-to-end date range picker | built | `/project/:project/settings` (day-pick.tsx) | |
| `WaitingAsk` | Waiting on you with filters and an open question | built | `/waiting` (waiting/live.tsx, waiting.tsx, question.tsx) | |
| `WaitingCheck`, `WaitingCheckDark`, `WaitingCheckSmall` | Waiting on you check pane with proof previews | built | `/waiting` (waiting.tsx, live.tsx) | |
| `WaitingBack` | Waiting on you expanded Send back feedback form | built | `/waiting` (waiting.tsx, verdict.tsx) | |
| `WaitingSaid`, `WaitingSaidSmall` | Waiting on you relayed-answer confirmation pane | built | `/waiting` (waiting.tsx) | |
| `WaitingNotice`, `WaitingNoticeDark`, `WaitingNoticeSmall` | Waiting on you Nonlinear system trouble notice | built | `/waiting` (waiting.tsx, live.tsx) | |
| `FilePicture`, `FilePictureDark`, `FilePictureSmall` | Image attachment viewer with zoom and versions | built | `/issue/:issue/file/:file` (file-page.tsx, live-file.tsx) | |
| `FilePdf` | PDF attachment viewer with page counter and zoom | built | `/issue/:issue/file/:file` (file-page.tsx, pdf.tsx) | |
| `FileText` | Text attachment viewer on an older version | built | `/issue/:issue/file/:file` (file-page.tsx, views.tsx) | |
| `FileHtml` | HTML or SVG shown safely as text | built | `/issue/:issue/file/:file` (file-page.tsx) | |
| `FileOther` | Unsupported file type fallback screen | built | `/issue/:issue/file/:file` (file-page.tsx) | |
| `FileLong` | Truncated long text file notice | built | `/issue/:issue/file/:file` (file-page.tsx) | |
| `FileFilm`, `FileFilmDark` | Video attachment player with controls and proof | built | `/issue/:issue/file/:file` (file-page.tsx, views.tsx) | |
| `FilmBig` | Video too large to play inline notice | built | `/issue/:issue/file/:file` (file-page.tsx) | |
| `FilmOdd` | Unplayable video format fallback notice | built | `/issue/:issue/file/:file` (file-page.tsx) | |
| `FileSound` | Audio attachment inline player | built | `/issue/:issue/file/:file` (file-page.tsx, views.tsx) | |
| `FilesDrop` | Drag-and-drop file upload overlay on issue | built | `/issue/:issue` (drop.tsx) | |
| `FilesSending`, `FilesSendingDark`, `FilesSendingSmall` | Multi-file upload queue, progress bar, too-big error | built | `/issue/:issue` (files.tsx) | |
| `FileTrashed` | Done means line whose proof is trashed | built | `/issue/:issue` (means.tsx, screen.tsx) | |
| `NoAnswer`, `NoAnswerDark` | Disconnected top banner over read-only board | built | Window-wide (bars.tsx) | |
| `NoAnswerIssue` | Disconnected issue page with disabled edit buttons | built | `/issue/:issue` (bars.tsx, issue-page.tsx) | |
| `NoAnswerNew` | Disconnected New issue saving draft locally | built | `/new` (new-issue.tsx) | |
| `ViewSearch`, `ViewSearchSmall` | In-view search bar with match count and link | built | `/team/:team/issues`, `/project/:project/issues` (view-search.tsx) | |
| `Drafts` | Drafts dropdown inside New issue modal | built | `/new`, `/drafts` (drafts.tsx, drafts-page.tsx) | |
| `AllMenu` | All issues overflow menu for History and Trash | built | `/team/:team/issues` (screen.tsx) | |
| `MoveTeam` | Dialog moving issue to another team | built | `/team/:team/issues`, `/issue/:issue`, `/mine` (move-team.tsx, moving.tsx) | |
| `MoveTeamDone` | Toast confirming team move with Open it | built | moving.tsx | |
| `PlanTable`, `PlanTableSmall` | Editable issue table with grouped rows | built | `/team/:team/issues`, `/project/:project/issues` (table.tsx, live.tsx) | |
| `TableColumns` | Table Display menu with reorderable columns | built | `/team/:team/issues`, `/project/:project/issues` (columns-list.tsx, columns.ts) | |
| `TableCell` | Confirm applying cell edit to selected rows | built | `/team/:team/issues`, `/project/:project/issues` (saving.tsx) | |
| `TableHeading` | Table column heading menu and title pencil | built | `/team/:team/issues`, `/project/:project/issues` (heading-menu.tsx, cells.tsx) | |
| `TableStates` | Column drag, live width pill, cell states | built | `/team/:team/issues`, `/project/:project/issues` (table.tsx, saving.tsx) | |
| `FieldNew` | Modal to create a custom team field | built | table/live.tsx, yours/live-fields.tsx, field-new.tsx | |
| `TeamFields` | Team fields, usage counts, order and Trash | built | `/team/:team/settings/issue-fields` (live-fields.tsx, team-fields.tsx) | |
| `IssueFields`, `IssueFieldsDark` | Custom fields section on issue right sidebar | built | `/issue/:issue` (screen.tsx, facts.tsx, own-fields.tsx) | |
| `PlanCalendar`, `PlanCalendarDark` | Month calendar with project bands and side list | built | `/team/:team/issues`, `/project/:project/issues` (calendar.tsx, live.tsx) | |
| `CalendarWeek`, `CalendarWeekDark`, `CalendarWeekSmall` | Week calendar view with issue cards | built | `/team/:team/issues`, `/project/:project/issues` (calendar.tsx, week.tsx) | |
| `CalendarDay` | Expanded full-day popover from `+N more` | built | `/team/:team/issues`, `/project/:project/issues` (day.tsx) | |
| `CalendarMonthSmall`, `CalendarDrawerSmall` | Narrow-window calendar with collapsible side drawer | built | `/team/:team/issues`, `/project/:project/issues` (calendar.tsx, side.tsx) | |
| `PlanTimeline`, `PlanTimelineSea`, `TimelineSmall` | Month timeline with project and issue bars | built | `/team/:team/issues`, `/project/:project/issues` (timeline.tsx, undated.tsx) | |
| `TimelineWeek`, `TimelineWeekDark`, `TimelineWeekSmall` | Week-zoom timeline with dashed started bars | built | `/team/:team/issues`, `/project/:project/issues` (timeline.tsx) | |
| `TimelineQuarter`, `TimelineQuarterSmall` | Quarter-zoom timeline with folded late-project warning | built | `/team/:team/issues`, `/project/:project/issues` (timeline.tsx) | |
| `TimelineEdges`, `TimelineEdgesDark` | Off-screen pills, open-ended bars, sideways scrollbar | built | `/team/:team/issues`, `/project/:project/issues` (timeline.tsx) | |
| `CalTimeStates` | Calendar/Timeline Display menus, early-due, undated popover | built | `/team/:team/issues`, `/project/:project/issues` (calendar.tsx, timeline.tsx) | |
| `PlanMap`, `PlanMapDark`, `MapSmall` | Dependency graph highlighting longest blocking chain | built | `/team/:team/issues`, `/project/:project/issues` (map.tsx, live.tsx) | |
| `MapBig`, `MapBigDark` | Compact large map with `N more` expanders | built | `/team/:team/issues`, `/project/:project/issues` (map.tsx, box.tsx, note.tsx) | |
| `MapCircle` | Dependency cycle with red boxes and drag-link | built | `/team/:team/issues`, `/project/:project/issues` (map.tsx, box.tsx) | |
| `MapStates` | Planned days, box/line menus, back from Draw all | built | `/team/:team/issues`, `/project/:project/issues` (map.tsx, note.tsx) | |
| `ViewsEmpty` | Empty states for table, calendar, timeline, map | built | table/no-issues-yet.tsx, calendar.tsx, timeline.tsx, map.tsx | |
| `SavedView` | Saved view with unsaved banner and sidebar favorites | begun | issues/screen.tsx, saved-views.tsx, live-favorites.tsx | Saved view bell built in issues/screen.tsx and yours/bell.tsx. Unsaved changes appear on a button. The full banner and Discard are missing. |
| `ViewNew` | Save, edit or save a view as new | begun | issues/screen.tsx, saved-views.tsx | The dialog has a name and icon, but no color or folder picker. |
| `FavoriteFolder` | Dragging a favorite item into another folder | built | shell.tsx, live-favorites.tsx, favorites-list.tsx | |
| `Tabs`, `TabsSmall` | Multi-tab top bar with pinned tabs and menu | not built | shell.tsx | Back and Forward are live. Window tabs and pinning are missing. |
| `TabsEverything`, `TabsEverythingDark`, `TabsEverythingSmall` | One row for pages, chats, rooms, canvases and projects | not built | shell.tsx | Pins in named sidebar sections, pin and menu at the head of a page. |
| `TabsRightClick` | Right-click on a project in the sidebar | not built | shell.tsx | Open in new tab, Open beside, Pin to sidebar, Copy link. |
| `TabsBeside` | A conversation beside a wiki page | not built | shell.tsx | A joined tab and a close button on each side. |
| `TabsLayout`, `TabsLayoutDark`, `TabsLayoutSmall` | A conversation beside a wiki page and an issue | not built | shell.tsx | The conversation has the keys. In the smallest window the issue goes back into the row. |
| `TabsDrop` | Dragging NON-14 below the wiki page | not built | shell.tsx | The lower half of the page lights up and names the destination. |
| `LayoutSave` | Saving the arrangement as Morning | not built | shell.tsx | An earlier layout is pinned in Every morning. |
| `SidebarOwn`, `SidebarOwnDark`, `SidebarOwnSmall` | Moving Docs into Every morning | begun | own-sidebar.tsx | Places in a new order, two named sections, Projects and the fixed foot. Still to try in WebKit. |
| `SidebarMenu` | Menus for a place and a section | begun | own-sidebar.tsx | Move or hide Chats, rename or remove Wool shop, find hidden places or reset the sidebar. Still to try in WebKit. |
| `RightClickTab` | Right-click on the Claims and status tab | not built | shell.tsx | Pin to sidebar and Keep at the left are separate actions. |
| `KeepInView`, `KeepInViewSmall` | A conversation kept in view at the right while a board opens at the left | not built | shell.tsx, tabs | “Kept in view” in the pane’s head lets it go. The kept tab stands at the right end of the row. In the smallest window it is a button with the agent’s face at the edge. |
| `KeepInViewOpen` | The kept conversation brought up over the right part of the board, smallest window | not built | shell.tsx, tabs | The arrow in its head puts it away, back to the button at the edge. |
| `LayoutsSet` | Preferences > General: When Nonlinear opens, and the saved layouts | not built | preferences/general.tsx | As I left it, or a saved layout. Morning and Reviews, each with Open and a menu with Rename… and Delete. |
| `PopOutMenu` | The menu of a tab with Keep in view and Pop out | not built | parts/actions/tabs.tsx | Both stand beside Pin tab and Open in new window. The other entries are today’s. |
| `PopOutChats`, `PopOutDark` | All of Chats in a small window in front of the main window | not built | chats, windows.rs | The list above the open conversation. “Move back to main window” in its head, and “Stay in front of” with Nonlinear, All apps and Nothing in its menu. |
| `PopOutWaiting` | Waiting on you in a small window over another app | not built | waiting, windows.rs | Four questions, the fourth beginning at the lower edge: answer buttons, an answer in a field, and “Answer in Nonlinear” for one that needs the pane. |
| `RightClickMessage` | Marked words in a room message | not built | | Copy, quote, make an issue or ask an agent about the selection. |
| `Snooze`, `SnoozeDark`, `SnoozeSmall` | Snooze picker and held-claim confirmation on issue | built | `/issue/:issue` (issue-page.tsx, issue-snooze.tsx, screen.tsx) | |
| `Snoozed` | Snoozed banner and sidebar fact on issue | built | `/issue/:issue` (issue-page.tsx, issue-snooze.tsx, screen.tsx) | |
| `SnoozedList` | Filtered list of snoozed issues with Wake buttons | built | issues/list.tsx, row.tsx, snoozed-row.tsx | |
| `SnoozedBoard`, `SnoozedBoardDark`, `SnoozedBoardSmall` | Snoozed board cards with wake buttons and filter | built | issues/filter.tsx, row.tsx, snoozed-row.tsx | The filter choices lack subtitles and counts. |
| `Reactions` | Emoji reactions and searchable picker on activity | built | `/issue/:issue` (activity.tsx, reactions.tsx, screen.tsx) | |
| `MenuBarWaiting` | Menu bar popover listing Waiting and Inbox items | not built | menu.rs | The native menu has Quick Add and the summary. Individual Waiting and Inbox items are missing. |
| `QuickAdd`, `QuickStates`, `QuickStatesDark` | Quick Add and its states | built | /quick, quick/live.tsx, app.rs | Full-screen placement and focus return still need a Mac try. |
| `KeysChoose`, `KeysAnswers`, `KeysRecord` | Quick Add shortcut and validation states | built | Settings → General, quick/shortcut.tsx, hotkey.rs | The global shortcut is off in test copies. |
| `YoursStates` | Edge states for snooze, fields, favorites, Quick-Add | begun | several.tsx, live-fields.tsx, live-favorites.tsx, quick/live.tsx | The warning for snoozing several issues is missing. |

## Settings, team settings and Crew

Use these layouts for the January 1 settings changes. Earlier rows still record what was built. Existing controls and dialogs keep their earlier drawings where the new page does not show them.

| Drawings | What it shows | State | Where | Drawn, and missing in what is built |
|---|---|---|---|---|
| `SettingsOne`, `SettingsOneSmall` | Settings → General | built | `/settings` (settings-side.tsx, general.tsx), from the one table `settings/table.ts` | The list and General are built. “Finish setting up” appears only if something was left for later. |
| `SettingsNotifications` | Settings → Notifications | begun | `/settings/notifications` (notifications.tsx, telling.ts) | The groups, folds and Mac permission are built. “AI account running low” has no notice behind it yet. |
| `SettingsChats`, `SettingsOneDark` | Settings → Chats and memory | built | `/settings/chats` (chat-preferences.tsx, fill.tsx) | Long conversations, the message box, memory and rule files, and chat history. |
| `SettingsAccounts` | Settings → AI accounts | begun | `/settings/accounts` (accounts-page.tsx, keys-section.tsx, hooks-page.tsx) | Plans, keys, spending and activity are on one page. Notices when a plan is nearly used up, for all accounts or one, are missing. |
| `KeyLimits` | AI accounts → Edit limits… | not built | `settings_one.py` | Monthly limit, two notices, the agent’s reminder and what stops at 100%. |
| `SettingsSearch` | Settings → Search | built | `/settings/search` (finding.tsx) | 17 options are folded away. Search model stays in sight because it can send texts to a company. |
| `SettingsAppearanceOne` | Settings → Appearance | begun | `/settings/appearance` (appearance/live.tsx, appearance.tsx) | One scroll, with the color picker and the font list as pop-ups. Text size and the menu bar switch don’t exist yet. |
| `TeamSettingsList` | Team settings → Planning | built | `/team/:team/settings/planning` (team/live.tsx, planning.tsx) | Seven entries at left. Statuses, Labels and Custom fields share “Issue fields”. |
| `TeamReviews` | Team settings → Reviews | built | `/team/:team/settings/reviews` (proof.tsx, reviewers.tsx) | Pull requests have a menu, because their default follows finished issues. |
| `CrewInApp` | Crew | built | `/crew` (crew-page.tsx, live-crew.tsx) | Crew is part of the app again, with Talk between agents beside it. |
| `AccountNearlyFull` | AI account running low | not built | `settings_one.py` | Inbox, suggested handoff and Mac notification for the same account. |

## Setting up, accounts, preferences

| Drawings | What it shows | State | Where | Drawn, and missing in what is built |
|---|---|---|---|---|
| `StartYou` | First start step 1: owner name | built | `/welcome`, welcome.tsx | |
| `StartTeam` | First start step 2: first team | built | `/welcome`, welcome.tsx | |
| `BringSetup` | Bring in from another AI during setup | not built | welcome.tsx | Continue while Claude prepares an export and drop the file later. |
| `StartBackup`, `StartBackupDark`, `StartBackupSmall` | First start step 3: second backup folder | built | `/welcome`, welcome.tsx | |
| `StartAgent` | First start step 4: first agent | replaced | Replaced by `StartNon` | |
| `TeamSwitch`, `TeamSwitchSmall` | Top-left team switcher menu with counts | built | web/src/screens/shell/sidebar.tsx | switch.tsx is the gallery version. |
| `PracticeBoard`, `PracticeBoardSmall`, `PracticeBoardDark` | Practice board window with made-up issues | not built | | |
| `PracticePutAway` | Dialog throwing made-up Practice away | not built | | |
| `BasicsYou` | Setup basics 1: name, theme, live preview | not built | | |
| `BasicsAccounts` | Setup basics 2: pick one AI account | not built | | |
| `BasicsJobWrite` | First job 1: write issue for agent | not built | | |
| `BasicsJobAsk` | First job 2: answer agent's question | not built | | |
| `BasicsJobCheck`, `BasicsJobCheckDark` | First job 3: check proof and accept | not built | | |
| `SetupIfWrong` | Setup chapter: five safety nets in Practice | not built | | |
| `SetupLeaves` | Setup chapter: what leaves this Mac | not built | | |
| `SetupMacAsks` | Dialog before Mac Folders permission prompt | not built | | |
| `SetupWordInfo` | Setup screen with domain-word info popover | not built | | |
| `HowSetUp`, `HowSetUpSmall`, `HowSetUpDark` | Preferences: How am I set up status | not built | | |
| `SetupAnotherMac` | Setup: bring file or connect other Mac | not built | | |
| `OtherMacBoard`, `OtherMacBoardSmall` | Connected board of another Mac | not built | | |
| `SetupBegin`, `SetupBeginSmall`, `SetupBeginDark` | First start: how do you want to begin | not built | | |
| `SetupHowMuch` | Setup: choose how much to set up | not built | | |
| `SetupWants` | Setup: pick goals with live chapter count | not built | | |
| `SetupChapter`, `SetupChapterSmall`, `SetupChapterDark` | Setup chapter with live Mac notices settings | not built | | |
| `SetupChapterTry` | Setup chapter trying a made-up agent | not built | | |
| `SetupChapterMissing` | Setup chapter with missing `gh` walkthrough | not built | | |
| `SetupChapters` | Setup chapter list with Left for later | not built | | |
| `SetupExamples` | Setup: six ready example configurations | not built | | |
| `SetupExampleOpen` | One example setup with per-team ticks | not built | | |
| `SetupFile`, `SetupFileSmall` | Opening `.nonlinear-setup` file with unticked verbatim texts | not built | | |
| `SetupForMe` | Setup: accounts and how you work prompt | not built | | |
| `SetupForMeAll`, `SetupForMeAllSmall`, `SetupForMeAllDark` | Setup summary with off switches for rights | not built | | |
| `SetupEnd`, `SetupEndSmall` | Setup end summary and left-for-later list | begun | welcome/left.tsx | General lists skipped steps. No end summary. |
| `Accounts`, `AccountsDark`, `AccountsSmall` | AI accounts list with sign-in states | built | `/settings/accounts`, accounts-page.tsx | See `SettingsAccounts` for the combined page. |
| `AccountsAsking` | AI accounts row while signing in | built | `/settings/accounts`, accounts-page.tsx | |
| `AccountAdd` | Dialog adding another AI account | built | `/settings/accounts`, account-add.tsx | |
| `Hooks`, `HooksSmall` | Hooks status list with Codex approval steps | built | `/settings/accounts`, hooks-page.tsx | Now under Activity from each program in `SettingsAccounts`. |
| `HooksAdd`, `HooksAddSmall` | Dialog showing hook lines before adding | built | `/settings/accounts`, hooks-change.tsx | |
| `AgentAdd`, `AgentAddDark`, `AgentAddSmall` | Dialog adding an agent (and taken name) | built | `/crew`, agent-form.tsx | |
| `AgentSignOn` | Dialog with sign-on text for new agent | built | `/crew`, agent-sign-on.tsx | |
| `AgentSignOnRun` | Sign-on dialog using `non run` command | built | `/crew`, agent-sign-on.tsx | |
| `AgentAddPaid` | Paid key, selected model and price in pages | begun | `/crew`, agent-form.tsx | Missing the price and model link. |
| `AgentMenu` | Agent row overflow menu on Crew | built | `/crew`, agent-menu.tsx | |
| `AgentRetire`, `AgentRetireSmall` | Dialog confirming retiring an agent | built | `/crew`, agent-retire.tsx | |
| `AgentRetired` | Retired agents section with Bring back | built | `/crew`, crew-page.tsx | |
| `AccountMenu` | Overflow menu on an AI account row | built | `/settings/accounts`, accounts-page.tsx | |
| `AccountRename` | Dialog renaming an AI account | built | `/settings/accounts`, account-rename.tsx | |
| `AccountRemove`, `AccountRemoveSmall` | Dialog removing account and reassigning agents | built | `/settings/accounts`, account-remove.tsx | |
| `AgentAccount` | Runs-on picker showing usage, reset and model prices | begun | `/crew`, account-state.tsx | Missing model prices. |
| `CrewMove`, `CrewMoveSmall` | Multi-select agents bar to move accounts | built | `/crew`, crew-page.tsx, live-crew.tsx | |
| `AccountsSuggest` | AI accounts nearly-full suggestion and choice | not built | | |
| `AccountsAuto`, `AccountsAutoDark`, `AccountsAutoSmall` | AI accounts auto-move setting with checkboxes | not built | | |
| `UsageFull`, `UsageFullDark` | Usage page suggesting agents move accounts | not built | | |
| `AccountMove` | Dialog confirming moving agents between accounts | not built | | |
| `AccountMoved` | Inbox item after agents moved automatically | not built | | |
| `UsageAccounts` | Usage tokens broken down by account | built | `/usage`, tokens.tsx | |
| `TeamGeneral` | Team settings: name, prefix, and trash | built | `/team/:team/settings`, general.tsx | Use the list in `TeamSettingsList` in place of team tabs. |
| `TeamStatuses`, `TeamStatusesSmall` | Team settings: reorder, rename, hide statuses | built | `/team/:team/settings/issue-fields`, statuses.tsx | |
| `StatusAdd` | Dialog adding a status based on kind | built | `/team/:team/settings/issue-fields`, statuses.tsx | |
| `TeamLabels`, `TeamLabelsDark` | Team settings: label groups and row menu | built | `/team/:team/settings/issue-fields`, labels.tsx | |
| `LabelJoin` | Dialog joining one label into another | built | `/team/:team/settings/issue-fields`, join.tsx | |
| `TeamProof`, `TeamProofSmall` | Team Proof levels and Who checks summary | built | `/team/:team/settings/reviews`, proof.tsx | Inline full table instead of `Per project, type or pull requests…` link; no folded `More options` (`Required before moving`, `Branch checks`). Replaced by `TeamReviews`. Triage requirements moved to `TeamSettingsList`. |
| `ProjectMenu` | Project menu with Rules and Settings on the title and in `/projects` | built | project/top.tsx, project/menu.tsx, projects/live-actions.tsx | |
| `ProjectSettings`, `ProjectSettingsDark`, `ProjectSettingsSmall` | Project settings: name, goal, mark, state, dates, lead | built | `/project/:project/settings`, settings.tsx | Choose… opens `ProjectImportedChats`. The shared lead picker and per-chat choices are drawn only. `From, to` uses one combined button instead of two separate start/end buttons |
| `ProjectWho`, `ProjectWhoDark`, `ProjectWhoSmall` | Project settings, People | not built | settings.tsx | Four audiences with counts, one list of teams and people, separate choice for agent conversations. |
| `ProjectCode` | Project settings, Code | not built | settings.tsx | Two folders on this Mac, one linked to GitHub. |
| `ProjectTrash` | Dialog confirming putting project in trash | built | putting.tsx | |
| `TeamGitHub` | Team GitHub linked repositories and missing repo | built | `/team/:team/settings/github`, github.tsx | |
| `GitHubAdd` | Dialog searching and linking GitHub repositories | built | `/team/:team/settings/github`, github.tsx | |
| `GitHubSignIn` | GitHub tab when `gh` is signed out | built | `/team/:team/settings/github`, github.tsx | |
| `GitHubMissing` | GitHub tab when `gh` is not installed | built | `/team/:team/settings/github`, github.tsx | |
| `Usage`, `UsageDark`, `UsageSmall`, `UsageSmallDown` | Usage and stats, Tokens | built | `/usage`, usage.tsx and tokens.tsx | |
| `UsageAtPrices`, `UsageAtPricesDark`, `UsageAtPricesSmall` | AI plans at API prices | built | `/usage`, tokens.tsx and at-prices.tsx | Daily costs and the account table with tokens, API cost and editable monthly prices, separate from paid key charges. Small shows the usage section scrolled into view. |
| `UsageAtPricesPlan` | Enter a monthly plan price | built | `/usage`, tokens.tsx and at-prices.tsx | Optional, asked once per account. |
| `UsageAtPricesMonth` | Last month by model | built | `/usage`, tokens.tsx and at-prices.tsx | Known subtotal, missing Haiku price and a rate from OpenRouter. |
| `UsageIssues` | Usage by issue with day tooltip, the same 30-day total, units and price column as By agent | built | `/usage`, tokens.tsx | |
| `UsageTrouble` | Usage when account didn't answer or paid | built | `/usage`, plans.tsx | Missing inline per-account `Ask again` button on the `Didn't answer` row |
| `UsageEmpty` | Usage before token counting is turned on | built | `/usage`, tokens.tsx | |
| `UsageWork`, `UsageWorkDark`, `UsageWorkSmall` | Usage Work tab: throughput, waits, checks, tables | built | `/usage/work`, work.tsx | |
| `Preferences`, `PreferencesSmall` | Preferences General: name, login, `non`, Mac notices | built | `/settings`, general.tsx | The link stays at `~/.local/bin/non`. Replaced by `SettingsOne` and `SettingsNotifications`. |
| `PreferencesLook`, `PreferencesLookDark` | Preferences Appearance: theme, mode, font, row height | built | `/settings/appearance`, preferences/live.tsx → appearance/live.tsx | look.tsx is the gallery version. Replaced by `SettingsAppearanceOne`. |
| `TellMe`, `TellMeDark`, `TellMeSmall` | Dialog explaining Mac notification prompt before asking | built | tell-me.tsx | |
| `TellMeOff` | Dialog explaining how to enable Mac notifications | built | tell-me.tsx | |
| `PreferencesUnasked` | Preferences notices banner before Mac has asked | built | `/settings`, general.tsx | |
| `PreferencesOff` | Preferences notices banner when Mac notices off | built | `/settings`, general.tsx | |
| `Backups`, `BackupsSmall` | Backups status, places, and grouped snapshots | built | `/settings/backups`, backups.tsx | |
| `BackupsTrouble` | Backups when last backup and second disk failed | built | `/settings/backups`, backups.tsx | |
| `LookInside`, `LookInsideDark`, `LookInsideSmall` | Read-only backup window with top restore bar | built | bars.tsx, live-copy.tsx | |
| `GoBack` | Dialog confirming restoring a backup | built | go-back.tsx | |
| `BarTest` | Top amber banner of a test copy | built | bars.tsx | |
| `BarPractice` | Top blue banner of Practice window | built | bars.tsx, shell.tsx, practice/live.tsx | The banner doesn’t say whether agents may work in Practice. |
| `BoardEmpty`, `BoardEmptyDark`, `BoardEmptySmall` | Empty board showing columns and To do box | built | `/team/:team/issues`, issues.tsx | |
| `InboxEmpty` | Empty Inbox with link to Waiting on you | built | `/inbox`, inbox.tsx | |
| `WaitingEmpty` | Empty Waiting on you with board button | built | `/waiting`, waiting.tsx | |
| `SearchEmpty`, `SearchEmptySmall` | Empty search results offering new issue button | built | `/search`, search.tsx | |
| `Stopped`, `StoppedDark` | App error screen when disk is disconnected | built | problem.rs, reasons.rs | No `Go back to a backup…` link (by-hand instructions per AGENTS.md) |
| `StoppedMissing` | App error screen when database is missing | built | problem.rs, reasons.rs | No `Preview the newest backup` button (by-hand instructions per AGENTS.md) |
| `MenuBar` | Mac menu bar dropdown and Dock badge | built | menu.rs, mac.rs | |
| `Quit` | Native confirmation dialog quitting while agents work | built | quit.rs | |
| `PreferencesEasy`, `PreferencesEasyDark`, `PreferencesEasySmall` | Preferences General folded under two More options | not built | | Replaced by `SettingsOne`. |
| `PreferencesEasyOpen` | Preferences General with both folded sections open | not built | | See `SettingsOne` for the new groups. |
| `PreferencesEasyChanged` | Folded Preferences showing `2 changed` count | not built | | See `SettingsOne` for the new groups. |
| `CommandSetting` | Command menu finding a folded Preferences setting | begun | command/settings.ts | Finds and focuses indexed settings. No current values |
| `SettingsGeneral`, `SettingsGeneralDark`, `SettingsGeneralSmall` | Full Preferences General in grouped left list | begun | `/settings`, shell.tsx, settings-side.tsx, general.tsx | The grouped list is live. General still lacks the drawn cards. Replaced by `SettingsOne` and `SettingsOneSmall`. |
| `SettingsNotices` | Preferences > Notices | not built | | Suggested changes from people start on, those from agents off. Replaced by `SettingsNotifications`. |
| `SettingsAppearance` | Appearance, custom colors, saved looks, fonts and icons | built | `/settings/appearance`, appearance/live.tsx, appearance.tsx | Colors, fonts and icons use tabs. Text size and the menu bar switch and title choices are drawn only. Replaced by `SettingsAppearanceOne`. |
| `SettingsSeeWhat`, `SettingsSeeWhatSmall` | Preferences: Who can see what honesty page | not built | | |
| `CrewList`, `CrewListSmall` | Crew `Who is there` in left-list frame | replaced | Replaced by `CrewWays`, `CrewNearly`, `FolderWay` | |
| `CrewAccounts`, `CrewAccountsDark` | AI accounts with Hooks summary card | not built | | Replaced by `SettingsAccounts`. |
| `SettingsFind` | Settings left list searching `night` with hits | built | settings-side.tsx | Live search works for Stage 1 settings; future split groups (`Phones`, `Quiet hours`) only in gallery. Keep the search behavior with the list in `SettingsOne`. `SettingsSearch` is for search preferences. |
| `SettingsBeside` | Comparison of left list beside sidebar | not built | | Use the single list in `SettingsOne`. |
| `SettingsToday` | Stage 1 settings left list on General | built | settings-side.tsx, `/settings` | General page lacks `More options` folding and `(i)` info icons on notices. The new list is in `SettingsOne`. |
| `RuleKimi` | Adding Kimi account with careful default picked | not built | | |
| `RuleKimiPicked`, `RuleKimiDark` | Adding Kimi with autonomous work rule sentence | not built | | |
| `RuleSwitch` | Auto-move accounts switch off, no rule text | not built | | |
| `RuleSwitchOn` | Auto-move accounts switch on with rule sentence | not built | | |
| `RulePrivate`, `RulePrivateSmall` | Public vs private projects choice for key | not built | | |
| `AddCompany`, `AddCompanyDark`, `AddCompanySmall` | Choose a company when adding an account | built | `/settings/accounts`, account-add.tsx, live-accounts.tsx | |
| `AddWay`, `AddWayDark` | Adding account: Sign in or API key | built | `/settings/accounts`, account-add.tsx, live-accounts.tsx | |
| `AddWayOne` | Adding DeepSeek with Sign in unavailable | not built | | |
| `CompanySays`, `CompanySaysDark` | Four company-rule states side by side | not built | | |
| `AddWayKimi` | Adding Kimi: default vs Also by itself | not built | | |
| `AddWayMuse` | Adding Muse with Contributor mode choice | not built | | |
| `AddWayGlm` | Adding GLM plan key for Claude/Codex | built | `/settings/accounts`, account-add.tsx | |
| `AddWayOpenAi`, `AddWayOpenAiSmall` | Adding OpenAI: three ways including ChatGPT | not built | | |
| `ChatGptAccount` | ChatGPT account detail settings page | not built | | |
| `ChatGptFull` | ChatGPT chat when plan or share used | not built | | |
| `AddWhichProgram` | Choosing which program runs DeepSeek | not built | | |
| `AddWhichSignIn` | Sign in anew or reuse Mac sign-in | built | `/settings/accounts`, account-add.tsx | |
| `AddNotThere` | Adding account when program is not installed | built | `/settings/accounts`, account-add.tsx | |
| `SignsInForYou` | Account page: may agents sign in automatically | not built | | |
| `SignedOutAsks`, `SignedOutAsksDark` | Signed-out question asking before agent signs in | not built | | |
| `SignedOutWantsYou` | Signed-out notice: company wants your password | not built | | |
| `SignedOutOther` | Signed-out notice: browser has another account | not built | | |
| `SignedOutSame` | Signed-out notice confirming same Kimi account | not built | | |
| `SignedInNews` | Inbox line when agent signed in automatically | not built | | |
| `AccountChoices`, `AccountChoicesSmall` | Quiet per-account settings page for Kimi | not built | | |
| `AccountMovesItself` | Moving agents between accounts before and after | not built | | |
| `AccountLimited` | Notice for account limited by its company | not built | | |
| `AccountsMany`, `AccountsManyDark`, `AccountsManySmall` | AI accounts with nine accounts of six companies | not built | | |
| `QuietHours`, `QuietHoursDark` | AI accounts quiet hours under More options | not built | | |
| `ChangedMeanwhile` | Notice when account setting changed elsewhere | not built | | |
| `HooksMany` | Hooks page listing six AI programs | not built | | See Activity from each program in `SettingsAccounts`. |
| `AgentRunsOn` | Agent Runs-on picker with prices by company | begun | `/crew`, agent-form.tsx, account-state.tsx | Accounts are grouped when there are more than six. Missing model prices. |
| `UsageNotTold` | Usage page when programs don't report limits | begun | `/usage`, plans.tsx | Shows `"doesn't tell Nonlinear"` line, but missing external `Open <Company>'s page` links |
| `Keys`, `KeysDark`, `KeysSmall` | API keys sub-page listing keys and spend | built | `/settings/accounts`, keys-section.tsx | Keys are part of Accounts. No separate key pages or folded More options. See `SettingsAccounts` for key rows with notices. |
| `KeysNone` | AI accounts with empty API keys card | built | `/settings/accounts`, keys-section.tsx | |
| `KeyCredit` | API key offering $200 plan credit | not built | | |
| `KeysAllLimit` | API keys page with shared all-keys limit | built | `/settings/accounts`, keys-section.tsx | No per-key breakdown under the bar or folded More options. |
| `KeyAdd`, `KeyAddDark`, `KeyAddSmall` | Dialog adding an Anthropic API key | begun | `/settings/accounts`, key-form.tsx | Generic company tile dialog; no `Ends in XXXX`, no company billing link/callout, no folded `More limits` (issue/tests/strictness) |
| `KeyAddFree` | Adding Google key with free-vs-billing choice | not built | | |
| `KeyAddPrivate` | Adding DeepSeek key: public or private projects | not built | | |
| `KeyNotTried` | Adding key of untried company at $2 | not built | | |
| `KeyLimitsDark`, `KeyLimitsSmall` | Earlier limits page, replaced by the `KeyLimits` window | begun | `/settings/accounts`, key-form.tsx | Only Day, Month, and All-keys limits exist; missing `Each issue`, `Tests of your own programs`, and `Hold it exactly` strictness |
| `KeyNoLimit` | Per-key page set to No limit | begun | `/settings/accounts`, key-form.tsx | Limits open in a dialog. No separate key page or folded More options. |
| `KeyConfirm` | Native Mac window confirming limit raise/removal | built | crates/server/src/keys/mod.rs | |
| `KeyUnusual` | High unusual spend alert notice | not built | | |
| `KeyHandedOver` | Handing an API key to Muse Code | not built | | |
| `KeyNotAllCounted` | Key page detailing uncounted/estimated requests | not built | | |
| `KeyTests` | Limit for testing your own programs | not built | | |
| `KeyWrong` | Rejected API key with wrong-company switch | begun | `/settings/accounts`, key-form.tsx, live-keys.tsx | Saves `waiting` row first; generic error only — no wrong-company detection, `Switch to <Company>`, or console link |
| `KeyReplace` | Dialog confirming replacing an API key | built | `/settings/accounts`, key-dialogs.tsx | No handoff row for active agents. |
| `KeyAway` | Dialog confirming removing an API key | built | `/settings/accounts`, key-dialogs.tsx, keys/mod.rs | No list of affected agents, issues and projects. |
| `KeyFull`, `KeyFullDark` | Waiting on you when key hits limit | begun | `/chats`, trouble.tsx | Shown in chat trouble banner only; not in Waiting on you, no 4 action buttons (`Allow more…`, `No limit`, `Go on on my plan`, `Leave it`) |
| `KeysPaused` | API keys paused after backup restore | built | `/settings/accounts`, keys-section.tsx | The backup date is missing. Each paused key has its own Review settings button. |
| `IssuePaidBy`, `IssuePaidByDark` | Issue side panel choosing plan or key | not built | | |
| `ProjectPaidBy`, `ProjectPaidBySmall` | Project settings allowing specific API keys | not built | | |
| `IssueWentOn` | Issue notice after run continued on key | not built | | |
| `AgentOnKey` | Agent form running on an API key | not built | | |
| `RunOnKey` | Agent run with spend and an unreported model price | begun | `/chats`, chat-spend.tsx | Built for talk chats (spend line + per-reply bill); missing agent issue-run header, tool-step costs, and sidebar dollar counts |
| `RunStopped` | Stopped API-key run with spend and an unreported model price | begun | `/chats`, trouble.tsx | Talk chats show basic `Stopped here`; missing run spend breakdown card, right-hand spend summary, and `Go on on my plan` |
| `UsageDollars`, `UsageDollarsDark`, `UsageDollarsSmall` | Usage and stats: API keys dollar chart | not built | | Spent with keys includes the estimated part. It and At API prices stay separate for the selected period. |
| `UsageDollarsTable` | Usage and stats: API keys table view | not built | | |
| `SettingCareful`, `SettingCarefulDark` | Careful default setting before changing | not built | | |
| `SettingCarefulChanged` | Careful setting after owner changed it | not built | | |
| `AddOpenRouterWaits` | Waiting for OpenRouter browser OAuth callback | not built | | |
| `OpenRouterKey`, `OpenRouterKeyDark`, `OpenRouterKeySmall` | OpenRouter key page with limits and hosts | begun | `/settings/accounts`, key-form.tsx | Four host-privacy choices exist in modal; missing per-key page, side-by-side OpenRouter key limit, free-request bar, `All N models` button |
| `OpenRouterKeyMore` | OpenRouter key page with host options open | begun | `/settings/accounts`, key-form.tsx | Plain comma-separated slug fields + fallback switch only; missing `Leave some out` and `OpenRouter picks / Lowest price / Fastest / My order` |
| `PlacesMore` | Places settings with More options open | not built | | |
| `ProfileMineMore` | Own profile with More options open | not built | | |
| `AddOpenRouter` | Dialog adding OpenRouter via sign-in or key | not built | | |
| `ModelList`, `ModelListDark` | Searchable model list with dated token and page prices | begun | `/settings/accounts`, key-models.tsx | Missing price sort, model links, `Free N` count, `Any price`/`Any length` filters, `Chats only` badge, deprecation date, free-request count, and `Make an agent of it` |
| `ModelRightClick` | Right-click a model in a chat picker | not built | `/chats`, pick.tsx | The menu and the price below the list both offer “More on OpenRouter ↗”. The previous choice stays selected. |
| `ModelToAgent` | Dialog turning an API model into agent | not built | | |
| `AddAnother` | Adding custom service with auto-probed API forms | begun | `/settings/accounts`, key-form.tsx | Owner must pick API format manually; no auto-probe `"What was found"` checklist or `Try it again` |
| `OwnModels`, `OwnModelsDark`, `OwnModelsSmall` | Your own models: this Mac and computers | not built | | |
| `OwnModelsEmpty` | Empty Your own models with four engines | not built | | |
| `EngineAdd` | Choosing a local engine on this Mac | not built | | |
| `LmStudioWhere` | Choosing where LM Studio models run | not built | | |
| `ComputerAdd` | Dialog adding another computer by address | not built | | |
| `ComputerAddress`, `ComputerAddressDark`, `ComputerAddressSmall` | Six address-check states adding a computer | not built | | |
| `ComputerYes`, `ComputerYesDark` | Five native Mac confirmations for computers | not built | | |
| `ComputerHome` | Dialog before Mac Local Network permission prompt | not built | | |
| `ComputerFound` | Models found on a newly added computer | not built | | |
| `ComputerTrouble` | Five trouble states on another computer | not built | | |
| `EngineCare` | Four local-engine care states on Mac | not built | | |
| `OllamaCloud` | Ollama cloud models hidden and revealed | not built | | |
| `ProgramAdd` | Adding an unknown local model program | not built | | |
| `ChatNewOwn` | New chat picker with prices, grouped by computer | begun | `/chats`, pick.tsx | Grouping and `Costs money by use` props exist; live server only exposes Splash, not other computers/Ollama cloud |
| `ChatTunesOwn` | Tuning popover for Splash, Ollama, remote, cloud | begun | `/chats`, tune.tsx | Dynamic tuning and `Costs money by use` banner exist; `Longest answer` / remote-computer tuning not wired live |
| `ChatElsewhere`, `ChatElsewhereDark`, `ChatElsewhereSmall` | Chat on another computer and no-answer state | begun | `/chats`, chat.tsx, trouble.tsx | Away-computer trouble state exists in components, not wired to live remote computers yet |
| `ChatBigOwn` | Dialog before starting big model on Mac | page ready | big-start.tsx, chats.tsx | Built in gallery only; not wired to live `/chats` |
| `OwnLine` | Waiting in line across chat, agent, page | begun | `/chats`, trouble.tsx | Chat queue banner exists; agent queue card and Your own models queue list not built |
| `AgentRunsOnOwn`, `AgentRunsOnOwnDark`, `AgentRunsOnOwnSmall` | Runs-on picker with local and paid models and prices | not built | | |
| `NobodyChecked` | Issue notice when own model ran unchecked | not built | | |
| `HelperMoves` | Moving local helper model to another computer | not built | | |
| `AgentMayAsk` | Agent switch allowing helper model requests | not built | | |
| `HelperAsked` | Helper task folded and open on issue/chat | not built | | |
| `OwnUsage`, `OwnUsageDark` | Usage and stats for your own models | not built | | |
| `Jobs`, `JobsSmall` | Crew: Who does what job assignments | not built | | |
| `JobWho` | Editing who does one kind of job | replaced | Replaced by `JobWhoNow` | |
| `MainAgent` | Choosing the main agent with prices by model | not built | | |
| `JobsTurnOn` | Confirmation before main agent picks automatically | replaced | Replaced by `JobsTurnOnNow` | |
| `HandedOn` | Main agent handing work on in chat | not built | | |
| `HandedWhy` | Explanation why main agent chose an agent | not built | | |
| `ChatAutomatic` | Chat picking its own model automatically | not built | | |
| `Ways` | Crew: Ways of working workflow list | not built | | Quick includes the reviews set in Proof. |
| `Way`, `WayDark`, `WaySmall` | One way of working opened with steps | not built | | |
| `WayMore` | Way of working with all options open | replaced | Replaced by `WayMoreNow` | |
| `WayStep` | Dialog adding a step to a way | not built | | Choose Ask an agent for `WayAsk`. |
| `RuleStronger` | Rules banner offering stronger enforcement | not built | | |
| `RuleStrongerSelf` | Rules banner after automatic stronger enforcement | not built | | |
| `WishBox` | Top "What should be different?" wish box | not built | | |
| `WayCant` | Step that cannot run with current setup | not built | | |
| `InstructionsRevise` | Revising a company's built-in system instructions | not built | | |
| `InstructionsChanged` | Notice when company changed its built-in instructions | not built | | |
| `PreferencesInfo` | Preferences settings with little `i` popover open | not built | | |
| `IssueSteps` | Issue showing its progress through a way | replaced | Replaced by `IssueStepsNow` | |
| `IssueRunsOn` | Issue side panel showing what it runs on | replaced | Replaced by `IssueRunsOnNow` | |
| `RulePage`, `RulePageSmall`, `RulePageDark` | Unified Rules page with protections below | begun | `/settings/rules`, house-rules/ | “What protects you”, “More options” and the other ways to keep a rule wait for 6d 45 to 54 |
| `RulePagePick`, `RulePagePickDark` | Shared For picker on Rules | begun | `/settings/rules`, house-rules/ | Live groups, exceptions and saved teams are drawn only. |
| `RulePageFirst` | Rules page on first day with examples | begun | `/settings/rules`, house-rules/ | Nonlinear’s own part has no text to read yet |
| `RulePageNew` | Writing a rule for two targets at once | begun | `/settings/rules`, house-rules/ | No choice yet of how agents hear of it |
| `RulePageModel` | Model's company text under Rules More options | not built | | |
| `CustomPick` | New chat model, effort, custom instructions popover | begun | `/chats`, tune.tsx | Inline instructions link exists; no new-chat empty inline composer flow |
| `CustomBox`, `CustomBoxDark` | Custom instructions modal for a new chat | begun | `/chats`, tune.tsx | Inline subview in Tune popover; missing `Goes for` scope picker and `Also hears N rules` + `Show them` |
| `CustomBoxGoes` | Custom instructions scope menu pointing to Rules | begun | `/settings/rules`, house-rules/ | On the page Rules only. The model selector of a chat doesn’t open it |
| `CustomRunning` | Custom instructions modal in a running chat | begun | `/chats`, tune.tsx | A pen marks active instructions. No scope picker, list of rules or Turn off button. |
| `CustomAgent` | New agent form with model, effort, instructions | not built | | |
| `CustomPhone` | Phone custom instructions sheet | not built | | |
| `JobWhoNow` | Updated Who does one job with helpers | not built | | |
| `JobsTurnOnNow` | Updated confirmation before main agent picks | not built | | |
| `InstructionsSeenNow`, `InstructionsSeenNowSmall`, `InstructionsSeenNowDark` | Everything one agent receives with copy button | begun | `/settings/rules`, house-rules/ | No company’s own text, no part of Nonlinear’s own, no “Look for contradictions” |
| `RevisePane` | Native pane confirming Revise it / Use mine | not built | | |
| `IssueRunsOnNow` | Issue runs-on with wait-for-plan toggle | not built | | |
| `WaysMoreNow`, `WaysMoreNowSmall`, `WaysMoreNowDark` | Rules protections and nine protection numbers open | not built | | |
| `WayMoreNow` | Way of working with review round options | not built | | The last review covers the commit sent to GitHub, even if only one line changed. |
| `IssueStepsNow`, `IssueStepsNowSmall` | Issue steps with joined agent and switch | not built | | |
| `ReviewRunning` | Reviews before a pull request | begun | issue/commit-reviews.tsx | The issue shows the review number, state and findings. It doesn’t say who’s next. |
| `ReviewLastRound` | Question after last review round (4 buttons) | not built | | |
| `OpenedEarly` | Notice when PR opened before review rounds | not built | | |
| `CommandsPane` | Native pane approving owner's own commands | not built | | |
| `WayFile` | Exporting/importing a way as `.nonlinear-setup` | not built | | |
| `ToolChangedPane` | Native pane confirming changed tool action | not built | | |
| `SkillsNow` | Updated Skills library with program copy toggle | not built | | |
| `LiveMany` | Room with 25 people and pointer rule | not built | | |
| `CardHeld`, `CardHeldDark` | Board card held by another person | not built | | |
| `LiveKeyHeld` | Typing notice holding back suspected secret key | not built | | |
| `LiveFirstLetter` | First-letter note and Who is where settings | not built | | |
| `WhoChecks`, `WhoChecksSmall`, `WhoChecksDark` | Proof: Who checks issues and pull requests | begun | `/team/:team/settings/reviews`, proof.tsx | The team can choose a pull request reviewer. No column for exceptions, Proof levels switch or folded More options. Replaced by `TeamReviews`. |
| `Reviewers`, `ReviewersDark`, `ReviewersSmall` | Team settings > Reviews | begun | team/reviewers.tsx | The team and each project can set the number and order of reviews. Rates and average costs aren’t shown. Replaced by `TeamReviews`. |
| `ReviewersAdd` | Add reviewer | begun | Team settings > Reviews, team/reviewers.tsx | Search accounts, models and agents. Prices are shown in pages, with a link to OpenRouter. |
| `AccountMoney`, `AccountMoneySmall`, `AccountMoneyDark` | AI account card: What may cost money | not built | | |
| `PracticeFind` | Practice section in Preferences General | built | `/settings`, practice.tsx | Plain Linear link instead of `Fill it with…` dropdown offering made-up issues too |
| `PracticeKey`, `PracticeKeySmall` | Practice step 1: Linear key instructions + prompt | built | `/settings/practice`, practice.tsx | |
| `PracticeKeyWrong` | Practice step 1 after Linear rejected key | built | `/settings/practice`, practice.tsx | |
| `PracticeTeams`, `PracticeTeamsDark` | Practice step 2: choose Linear teams | built | `/settings/practice`, choose.tsx | Team rows omit project and archived counts. |
| `PracticeWho`, `PracticeWhoSmall` | Practice step 3: map people and statuses | built | `/settings/practice`, choose.tsx | |
| `PracticeRuns`, `PracticeRunsDark` | Practice step 4: live copy progress | built | `/settings/practice`, practice.tsx | |
| `PracticeWaits` | Practice step 4 paused on Linear allowance | built | `/settings/practice`, practice.tsx | |
| `PracticeReport`, `PracticeReportDark` | Practice step 5: side-by-side Linear report | built | `/settings/practice`, practice.tsx, report.tsx | Compare 20 opens from General in Practice. The report footer has no button. |
| `PracticeCompare`, `PracticeCompareSmall` | Compare 20 issues side by side | built | `/settings/practice` (in Practice), compare.tsx | |
| `PracticeAgain` | Dialog warning before refilling Practice | built | `/settings/practice`, parts.tsx | |
| `PracticeAway` | Dialog confirming throwing Practice away | built | `/settings/practice`, parts.tsx | |

## Chats, rooms, code, the orchestrator

| Drawings | What it shows | State | Where | Drawn, and missing in what is built |
|---|---|---|---|---|
| `Chats`, `ChatsDark`, `ChatsSmall` | Multiple chats tiled beside each other with tabs | `begun` | `/chats`, live.tsx, many.tsx, chat.tsx | The agent’s issue and pull request strip and tool steps are missing. |
| `ChatNew` | New chat model picker with prices and purpose chooser | `begun` | `/chats`, pick.tsx, live.tsx | Missing prices and the company account switcher. Work in a project is disabled. |
| `ChatNewWork` | Chat picker with prices and a local model chosen for project work | `not built` | pick.tsx | Disabled ("Comes later"); project and supervisor pickers missing |
| `ChatNewCode` | A new conversation in a project | not built | chat.tsx | Change the folder, starting branch or copy above the first message. |
| `ChatMessage`, `ChatMessageDark`, `ChatMessageSmall` | Message actions in a project chat | begun | at-message.tsx, turn-files.tsx, around-field.tsx | The time, Copy, New chat from here, the menu, file counts and running commands are there. The issue at the top and the work lines are missing. |
| `ChatMessageMore` | Message menu | begun | at-message.tsx | A right-click opens the same menu. “Mark as chapter…” takes the place of “Start a chapter here”. Side question, Read aloud, Shared brain and Regenerate are missing. |
| `ChatMessageOwn` | Actions for your message | begun | at-message.tsx | Hover or focus to see the time and actions. “Edit and send again” is missing. |
| `ChatQuote` | Quote a selection | built | chat.tsx, issue/quote-button.tsx | The selected words appear in the draft with the cursor below. The menu quotes the whole message. |
| `ChatForked` | New chat from here | built | at-message.tsx | The new chat opens in a tab and links back to the last shared message. The old one links to it. |
| `ChatChapters` | Chapter lines and the list beside the chat | built | chapters.tsx | Jump to a chapter, rename it or remove it. |
| `ChatChanged`, `ChatChangedDark` | File changes in one reply | begun | turn-files.tsx, parts/side-tabs/turn-tab.tsx | Open one file or all files. “Undo these changes…” waits for going back. |
| `ChatAround`, `ChatAroundSmall` | Suggestions, commands and steps | begun | around-field.tsx, suggestions.ts | A suggestion’s menu can hide it here or everywhere. Steps are missing. |
| `UsageLine`, `UsageLineSmall` | 90% of the 5-hour limit | not built | `usage_line.py` | Below suggestions and commands. The message box stays put. |
| `UsageLineMore`, `UsageLineDark` | 95% of the weekly limit | not built | `usage_line.py` | Details shows all three limits, how much is used and when each starts anew. |
| `UsageLineNone` | The next message will wait | not built | `usage_line.py` | The draft stays. “Switch AI…” is the main action. No ×. |
| `UsageLineWaits` | A message that waits | not built | `usage_line.py` | Under the message: “Waits until 4:10 PM”. The box is empty again and the line stays. |
| `UsageLineKey` | Two chats on API keys | not built | `usage_line.py` | Spending against a limit and money left at the company. |
| `UsageLineWays` | Project lead, room, narrow chat and separate window | not built | `usage_line.py` | In a room the line belongs to the agent using that account. Only you see it. |
| `ChatAroundSet` | Preferences, Chats, Around the message box | begun | around-settings.tsx | Move or hide pieces above and below the field, and add suggestions. Pull request and Steps are missing. Go ahead always shows. Context use, reminders and refresh are built. |
| `LongChatSet`, `LongChatSetSmall` | Preferences, Chats, When a conversation gets long | begun | /settings/chats | The three choices, threshold, timing and preview are shared with Token use. Replaced by the first section of `SettingsChats`. |
| `ChatFreshSoon` | Refreshes context after this answer | built | `/chats` | “Not now” skips this time. |
| `ChatFresh`, `ChatFreshDark` | Context refreshed at 9:40 PM | built | `/chats` | Both parts stay in the chat. The handoff opens beside it. |
| `ChatHandoff` | Edit the handoff beside the chat | built | `/chats` | The owner’s exact words, the agent’s account and what Nonlinear added. Corrections go with the next message. |
| `ChatFreshFailed` | Context wasn’t refreshed | built | `/chats` | One line. The chat continues as before. |
| `ChatTools`, `ChatToolsDark` | Tools, skills and plug-ins in this chat | not built | `/chats` | Six are on. Only Notion shows “Changed for this chat” and Reset. Sentry needs a new sign-in. |
| `ChatToolsMore`, `ChatToolsMany` | A longer list, collapsed and expanded | not built | `/chats` | Scroll through all 18 tools by keyboard to reach “Show fewer”. The next message waits for the restart. |
| `ChatGoAhead`, `ChatGoAheadDark` | Go ahead for an hour in this chat | not built | `/chats` | Only the owner can open the permissions panel. The remaining time stays visible. |
| `ChatGoAheadAll` | Go ahead for all chats | not built | `/chats` | This chat still asks before risky actions. |
| `ChatGoAheadTime` | Custom time in the smallest window | not built | `/chats` | Choose minutes, hours, days or a time to stop. |
| `ChatTimeUp` | Go ahead expired | not built | `/chats` | This chat now asks. The owner can return to the project setting. |
| `TokenUse`, `TokenUseDark`, `TokenUseSmall` | Preferences, Token use | not built | Preferences | Switch between Tokens and At API prices or open Usage and stats. The total is exact. Parts are approximate. The first day shows when counting began. Each setting links to its other location. |
| `TokenUseLess` | Use less | not built | Preferences | Compare five changes including one step less effort and up to five tools described at the start. |
| `TokenUseAtPrices` | The same project at API prices | not built | Preferences | Seven days, 12 finished issues. Room messages have no price and stay out of the sum and shares. |
| `TokenUseCustom` | Token use for one project | not built | Preferences | Tokens per finished issue and Reset for the project’s tool setting. |
| `AgentsMay`, `AgentsMayDark`, `AgentsMaySmall` | Preferences, Permissions | not built | Preferences | By AI links to the group on this page when more than one AI is connected. “All chats” sets the default. Each AI, project, chat, team and agent can override it. |
| `AgentsMayMatch` | When a project and an AI don’t match | not built | Preferences | Three choices, and an example that says what will happen. |
| `AgentsMayProject` | One project’s permissions | not built | Preferences | The project can use Default or set its own permissions. |
| `AgentsMayAll` | Apply to all | not built | Preferences | Lists the AI, team, project, agent and chat settings that will change. Undo restores them all. |
| `ChatMods`, `ChatModsDark` | Add to this chat | not built | `/chats` | Ten add-ons for this chat, all chats or a project. |
| `ChatModOwn` | Create a button | not built | Add to this chat | The built-in button needs no permissions. Clicking it inserts a command in this chat without sending it. |
| `ChatModMake` | Build with an agent | not built | Add to this chat | Preview the add-on in a sample chat and choose its permissions. |
| `ChatMove` | Dragging a chat tile to another drop zone | `built` | `/chats`, many.tsx, carry.ts | |
| `ChatFloat` | Floating chat with menu; command approval in chat | `begun` | `/chats`, many.tsx, chat.tsx | Command approval is missing. Work in a project is disabled. |
| `ChatTune` | Model tuning popover from chat composer | `begun` | `/chats`, chat.tsx, tune.tsx | No permission choices for project work or link to What may cost money. |
| `ChatTunes` | Tuning popovers for four model provider types | `begun` | `/chats`, chat.tsx, tune.tsx | No permission choices for project work or link to What may cost money. |
| `ChatFine` | Full local-model chat parameters dialog | `built` | `/chats`, chat.tsx, fine.tsx | |
| `ChatModelSet` | Local model startup memory and engine settings | `page ready` | mac-model.tsx | |
| `ChatStart` | Local model starting while user writes ahead | `built` | `/chats`, chat.tsx, live.tsx | |
| `ChatModels` | List of local models under On this Mac | `replaced` | `own_models.py` (`OwnModels`) | Replaced by "Your own models" |
| `ChatFirst` | Empty chats screen offering quick-start models | `built` | `/chats`, chats.tsx, first-chat.tsx | |
| `ChatBig` | Warning dialog before starting a large local model | `replaced` | `own_models.py` (`ChatBigOwn`), big-start.tsx | Replaced by `ChatBigOwn`, which `big-start.tsx` builds |
| `ChatTroubles`, `ChatTroublesDark` | Four chat interruption cards and recovery actions | `begun` | `/chats`, chat.tsx, trouble.tsx | `UsageLineNone` replaces the card for a used-up plan. No What it said button after a failed local start. |
| `ChatSearch` | Search dialog across all chats and trash count | `built` | `/chats`, chats.tsx, find.tsx | |
| `ChatFiles` | Attached files and text-only model picture refusal | `built` | `/chats`, live.tsx, write.tsx, said.tsx | |
| `ChatModelAdd` | Adding a local model from disk or script | `replaced` | `own_models.py` (`EngineAdd`, `ComputerAdd`) | Replaced by multi-engine/computer setup |
| `ChatNoSplash` | Empty state when local runner is missing | `replaced` | `own_models.py` (`OwnModelsEmpty`) | Replaced by multi-engine empty state |
| `ChatWindow` | Single chat opened in its own window | `built` | `/chats`, live.tsx, own-window.tsx | |
| `RoomAll`, `RoomAllDark` | Everyone room with search, favorite star and More menu | `built` | `/rooms`, rooms.tsx, talk.tsx, find.tsx | No inline issue-room card or usage and read counts for facts and decisions. |
| `RoomProject` | Project room tab with embedded agent question | `built` | project/live.tsx, rooms/live.tsx, talk.tsx | No plan update below the lead’s messages. |
| `RoomIssue`, `RoomIssueSmall` | Issue room with participants and open-issue button | `built` | `/rooms`, rooms.tsx, live.tsx | |
| `RoomTurn` | Message menu to turn message into tracked item | `begun` | `/rooms`, talk.tsx, live.tsx | A message can become a decision. Creating an issue or fact is missing. |
| `RoomMake` | Dialog saving a room message as a fact | `page ready` | become.tsx | |
| `RoomMakes` | Three message-conversion dialogs: issue, decision, fact | `begun` | `/rooms`, become.tsx, live.tsx | Only the decision dialog is connected. |
| `Shift` | Crew grouped by shift status with plan meters | `page ready` | who-is-there.tsx | Right-hand "Used of your plans" column (omitted in newer left-list crew drawings) |
| `StopAll` | Confirmation dialog before stopping all agents | `page ready` | stop-all.tsx | |
| `StopDone` | Crew page after everything was stopped | `replaced` | `lead_more.py` (`LeadStopped`) | Replaced by `LeadStopped` (README table) |
| `LeadNone` | Project Plan empty state without an orchestrator | `page ready` | lead-set.tsx | |
| `LeadSet` | Project orchestrator, face and model with prices | `begun` | lead-set.tsx | Missing prices. Custom face `+` slot; model/effort pickers sit above account list rather than inline on the selected account card |
| `LeadChat` | Orchestrator chat in Chats with goal summary sidebar | `begun` | talk.tsx | Right-hand goal progress sidebar (`Open the plan`, `Pause`, working agents, `At once`/`Runs on`/`Used of the week`, `What it may do by itself`) |
| `LeadAgents`, `LeadAgentsDark` | Goal and agents beside the main conversation | not built | talk.tsx | Needs you, Working, Waiting with reasons, Finished folded. |
| `LeadAgentOpen` | An agent’s conversation in the panel | not built | talk.tsx | Issue, pull request, Open as a tab and a field to write in. |
| `LeadHelperOpen` | A helper’s instructions and answer | not built | talk.tsx | Read only. Write to the agent that started it. |
| `LeadAgentAsk` | Writing to an agent about its helper | not built | talk.tsx | The agent’s own text field, with the helper named in it. |
| `LeadSideBySide` | Four agents beside the main conversation | not built | talk.tsx | Two rows of two conversations under one row of window tabs. |
| `LeadMay` | Orchestrator permissions page ("What it may do") | `not built` | | Entire permissions page missing |
| `GoalPlan`, `GoalPlanSmall` | Proposed goal plan awaiting approval beside chat | `page ready` | plan-waits.tsx | |
| `GoalRun`, `GoalRunDark` | Running goal plan grouped by status beside chat | `page ready` | plan-runs.tsx | |
| `GoalFailed` | Old four-choice three-tries failure question | `replaced` | `lead_more.py` (`LeadFailed`) | Replaced by `LeadFailed` (README table) |
| `GoalRests` | Running plan while orchestrator's plan is used up | `not built` | plan-runs.tsx | Keep the resting banner with “Let it go on with…”. `UsageLineNone` replaces the card in the lead’s chat. |
| `GoalDone` | All pieces proven; asking if goal is reached | `not built` | plan-runs.tsx | Goal-reached confirmation card ("Yes, it's reached" / "Something is missing…" / "Look at the proof") |
| `RoomName`, `RoomNameSmall` | `@`-mention picker showing when each agent hears | `built` | `/rooms`, write.tsx, naming.ts | |
| `RoomHeard`, `RoomHeardDark`, `RoomHeardSmall` | Per-mention delivery and read status under messages | `built` | `/rooms`, rooms.tsx, talk.tsx, live.tsx | |
| `RoomCircles`, `RoomCirclesDark` | Room banner when two agents loop back-and-forth | `page ready` | talk.tsx | |
| `RoomCirclesInbox` | Inbox entry showing two agents going in circles | `page ready` | inbox.tsx | Not connected in live.tsx |
| `RoomSettled` | Folded, expanded, and reopened settled room threads | `page ready` | talk.tsx | |
| `RoomEmpty` | Empty project room state | `built` | `/rooms`, rooms.tsx, talk.tsx, live.tsx | |
| `PairTalk`, `PairTalkSmall` | Private room between two agents plus owner | `built` | `/rooms`, rooms.tsx, talk.tsx, live.tsx | |
| `PairIssue` | Two-agent talk embedded inside an issue's activity | `page ready` | pair-here.tsx, activity.tsx | Not wired to live data in screen.tsx |
| `Letters`, `LettersDark` | Async letters with agent in another app | `not built` | | Entire Letters view and delivery-only chat bar missing |
| `LettersChat` | Letters history above newly started in-app chat | `not built` | | "Before this chat" letters history and transition divider missing |
| `CrewNearly`, `CrewNearlyDark`, `CrewNearlySmall` | Nearly-used-up plan card suggesting an issue handoff | `page ready` | nearly.tsx, who-is-there.tsx | |
| `PauseNew`, `PauseNewSmall` | Dialog pausing new claims by scope and duration | `built` | `/crew`, live-crew.tsx, live-pause.tsx, pause.tsx | |
| `PausedCrew` | Active pauses listed above crew on Who is there | `built` | `/crew`, live-crew.tsx, live-pause.tsx, pause.tsx | |
| `PausedBoard`, `PausedBoardDark`, `PausedBoardSmall` | Paused board with resume and change controls | `built` | issues/screen.tsx, live-pause.tsx, pause.tsx | |
| `AgentTalk`, `AgentTalkSmall` | Settings for how much agents talk together | `page ready` | agent-talk.tsx | |
| `AgentTalkMore` | Agent-talk settings with numeric limits unfolded | `page ready` | agent-talk.tsx | |
| `CrewWays` | Who is there with agent menu and talk card | `page ready` | who-is-there.tsx | Use `CrewInApp` for the page around the menu. |
| `TakeBack`, `TakeBackDark`, `TakeBackSmall` | Preview dialog taking back an agent's recent changes | `built` | `/crew`, live-pause.tsx, take-back.tsx | |
| `PhoneInboxRooms` | Phone Inbox with Inbox/Rooms top segmented switch | `not built` | inbox.tsx | Inbox/Rooms segmented switch missing |
| `PhoneRooms`, `PhoneRoomsDark` | Phone list of rooms inside Inbox tab | `not built` | | Entire phone rooms list missing |
| `PhoneRoomOne`, `PhoneRoomOneDark` | Single room conversation on the phone | `not built` | | Entire phone room screen missing |
| `PhoneRoomAt` | Phone room composer with `@`-mention picker | `not built` | | Phone `@`-mention picker missing |
| `LeadBoard`, `LeadBoardDark`, `LeadBoardSmall` | Orchestrator chat panel beside board with undo lines | `page ready` | beside.tsx, talk.tsx, changed.tsx | |
| `LeadIssue`, `LeadIssueSmall` | Orchestrator panel beside issue with Ask about this | `page ready` | beside.tsx, talk.tsx, issue-page.tsx | Not wired in screen.tsx |
| `LeadOffers` | Orchestrator action offer card and neutral question card | `page ready` | offer.tsx, talk.tsx | Right-hand goal progress sidebar in Chats |
| `LeadNotes`, `LeadNotesDark`, `LeadNotesSmall` | Turning pasted notes into editable proposed issues | `page ready` | notes.tsx | |
| `LeadGoal`, `LeadGoalSmall` | Drafting a new goal and Done means beside chat | `page ready` | goal-new.tsx | "More options 2" foldout is disabled ("Comes later") |
| `LeadYes`, `LeadYesDark`, `LeadYesSmall` | Native-frame plan approval sheet with scope settings | `page ready` | yes.tsx | "Quiet hours" row missing; "Without asking" still uses older 3-choice labels; still in web gallery rather than `web/pane/` |
| `LeadChanged` | Plan changes since last approval with reasons | `page ready` | plan-changed.tsx | "N pieces as before" foldout is disabled ("Comes later") |
| `LeadFew` | Plan banner noting crew smaller than parallel waves | `page ready` | plan-waits.tsx | |
| `LeadLog` | Chronological goal decision log with actor and reason | `page ready` | log.tsx | |
| `LeadPaused` | Paused goal plan with resting agent notice | `page ready` | plan-runs.tsx, offer.tsx | |
| `LeadStopped`, `LeadStoppedDark` | Stopped goal showing merged PRs and external agents | `page ready` | plan-runs.tsx | Crew page (there.ts) still uses old `StopDone` labels instead of `LeadStopped` |
| `LeadFailed`, `LeadFailedDark`, `LeadFailedSmall` | Five-option question after three failed issue tries | `page ready` | several.tsx | |
| `LeadMainFails` | Question when main branch fails a CI check | `page ready` | several.tsx | |
| `RoomUnread`, `RoomUnreadDark` | Room unread divider, in-room search, and inline reply | `built` | `/rooms`, talk.tsx, find.tsx, live.tsx | |
| `RoomMessageStates` | Room settle check, trash, read list, menu, notices | `begun` | `/rooms`, talk.tsx, become.tsx, find.tsx, live.tsx | No Resolve action, unread reply warning, unnamed-agent limit notice or notice about other sessions. |
| `RoomSwitchSmall` | Small-window rooms dropdown switcher and unread bar | `built` | `/rooms`, rooms.tsx, talk.tsx | |
| `LeadMainMerge`, `LeadMainMergeDark` | Merging PR anyway while main fails, plus pane | `not built` | plan-runs.tsx | Main-failing banner with "Allow merges again", "Merge anyway…" button, and merge-while-failing confirmation pane |
| `LeadStopping` | Stopping in progress with agent ending its command | `not built` | plan-runs.tsx | "Stopping everything since…" banner, "Still working" group, disabled "Go on…", folded Next/Proven summary |
| `LeadYesChanged` | Changed-plan yes frame with two repositories and durations | `not built` | yes.tsx | Changed-plan approval mode, per-repository cards, "Quiet hours", and "Other…" duration option |
| `LeadStates` | Extra orchestrator states: options, changes, replies, empty/loading | `begun` | goal-new.tsx, plan-changed.tsx, offer.tsx | Unfolded goal options, goal usage card, `Left out`/`Checked by` changes, unfolded unchanged pieces, reply-marked choices, board/chat notes offer card, empty/loading plan states |
| `LeadFailedButtonsSmall` | Small-window three-tries screen with Pause and Stop | `page ready` | several.tsx, plan-runs.tsx | |
| `PageMove` | Moving and folding pages inside a nested tree | `built` | `/docs`, page-tree.tsx, moving.ts | |
| `PageSuggest`, `PageSuggestDark`, `PageSuggestSmall` | Three suggestions on How claims work | `built` | `/docs`, `/project/:project/pages` (suggestions.tsx, parts/suggested.tsx) |  |
| `PageSuggestMode` | Suggesting mode | `built` | suggesting.tsx, article.tsx | The small window opens from “Suggest…” below the page, so it never lies over the text while somebody writes. |
| `PageSuggestChanged` | The passage changed | `built` | parts/suggested.tsx | Both texts stand in the card. “Edit” puts them together, then “Accept” works. |
| `PageSuggestBig` | Rewrite of more than half the page | `built` | suggestions.tsx, versions.tsx |  |
| `PageSuggestAgents` | Share… > Your agents | `begun` | share.tsx | “Only some…” and who can decide are built. Groups of agents and Send to… are missing. |
| `PageShare` | Sharing a page with agents and other people | `begun` | `/project/:project/pages`, article.tsx, share.tsx | Agents can be kept out, read only, suggest or edit. No sharing with people. |
| `PageShareAgents`, `PageShareAgentsSmall` | Share a page with selected agents | `begun` | share.tsx | “Only some…” lists all agents with their rights, instead of a picker. “Send to…” is missing. |
| `DocsFileBoth`, `DocsFileBothDark` | Text file conflict picker and Open-in apps menu | `not built` | text-file.tsx, file-frame.tsx | Inline side-by-side file conflict picker, joined-lines notice, Versions button, and Open-in app dropdown menu |
| `DocsFileVersions` | Side-by-side version history of a folder file | `not built` | text-file.tsx | Per-file versions view and diff comparison |
| `DocsPasswords` | Choice before editing a file holding passwords | `page ready` | keys-file.tsx | |
| `DocsFolderStates` | Folder file actions, password notices, Docs filter, table | `begun` | folders/live.tsx, preview.tsx, docs-table.tsx, keys-file.tsx, add-folder.tsx, home.tsx, grid.tsx, file-actions.tsx, write-file.tsx | Mac Trash window trial, Docs home Folders & Filter cards, and table column sort/add/remove & multi-cell copy |
| `DocsListSmall` | Small-window Pages dropdown button and tree drawer | `begun` | article.tsx, pages.tsx | The Pages drawer still opens from an icon instead of a labeled button. |
| `WatchBrowser`, `WatchBrowserDark` | Built-in agent browser beside chat with activity log | `not built` | | Entire agent browser pane, tabs, press marker, Take over, and activity strip |
| `WatchAsks` | Native pane asking before opening a new website | `not built` | | Website permission prompt pane |
| `WatchYours` | Owner took over browser tab to sign in | `not built` | | Owner-control banner, "Give it back", and agent-paused state |
| `WatchWebsites` | Rules page for browser websites and sign-ins | `not built` | | Browser/websites rules section |
| `WatchSide` | Chat side panel showing helpers and background commands | `begun` | rooms/live.tsx, side-tabs/tasks.tsx | The panel opens in Rooms. It’s missing from Chats. |
| `WatchHelper` | Read-only helper transcript opened beside a chat | `begun` | rooms/live.tsx, side-tabs/tasks.tsx | Rooms shows the latest output and a stop button when available. No full transcript. |
| `WatchCommand` | Background command output with shared-server stop check | `built` | rooms/live.tsx, side-tabs/tasks.tsx | |
| `WatchHidden` | Chat with side panel hidden behind count button | `begun` | rooms/rooms.tsx, side-tabs/toggle.tsx | Rooms shows a task count. The Browser button is missing. |
| `WatchCrew` | Crew page listing every agent's helpers and commands | `begun` | crew-page.tsx, live-crew.tsx | Crew shows counts without nested rows. |
| `WatchPhone` | Phone view of an agent's helpers and commands | `not built` | | Phone helpers, background commands, and Stop controls |
| `WatchPhonePage` | Phone screenshot of page an agent has open | `not built` | | Phone browser snapshot view with Refresh and Stop |
| `Code`, `CodeDark`, `CodeSmall` | Live issue Code tab watching an agent write | `begun` | `/issue/:issue?view=code`, code.tsx, changes.tsx | The writer badge marks the last edit. The trial app offers App and Tests for a linked worktree. No top buttons for Chat, Terminal, Show me or Edit. |
| `CodeBeside` | Side-by-side Before and Now file diff | `built` | `/issue/:issue?view=code`, code.tsx, changes.tsx | |
| `CodeBelow` | Unified diff of one changed file | `built` | `/issue/:issue?view=code`, code.tsx, changes.tsx | |
| `CodeNote` | Marking code lines and writing an inline note | `built` | `/issue/:issue?view=code`, changes.tsx, notes.tsx | |
| `CodeNotes` | Answered line note thread and right-hand notes list | `begun` | `/issue/:issue?view=code`, notes.tsx, use-notes.tsx | The thread is the one of the canvas, with its own head and buttons |
| `CodeAgents` | At-work view showing several agents' live diffs | `not built` | | Multi-agent side-by-side live workbench screen |
| `CodeChat` | Agent chat and work strip beside issue code | `not built` | | Three-pane code + chat + work-strip layout |
| `QuoteGone` | A sent code quote has changed | not built | Code | Original excerpt, issue and folder beside the current file. |
| `CodeEdit` | Editing a file while an agent edits elsewhere | `begun` | `/issue/:issue?view=code`, writing.tsx | CodeMirror, Save `⌘S`, drafts and a live join banner. No author badges yet. |
| `CodeBoth` | Resolving overlapping edits by owner and agent | `begun` | Both.tsx | Choose theirs, yours or both side by side, then save. |
| `CodeGone` | Alert when another write removes the owner's lines | `begun` | writing.tsx | Removed lines from the latest save, Put them back, Leave them out and Earlier versions. |
| `CodeFind` | Search overlay across files, code symbols, and issue | `begun` | Find.tsx | File names and lines of text in the work folder. |
| `CodeError` | Compiler error inline card with plain explanation | `not built` | | Diagnostic banner, inline fix card, and error counts |
| `CodeTerminal` | Embedded terminal pane below issue code | `not built` | | Bottom command pane with terminal and "Send it to the issue…" |
| `CodeApp` | Running app preview beside issue code | `not built` | | Right-hand live app view with Stop and "Point at something and write a note" |
| `CodeTests` | Plain-English test results pane below code | `begun` | `/issue/:issue?view=code`, runs.tsx | The command, its state in words and its output. No list of single tests, and no line in the code. Only in the trial app. |
| `ShowMe`, `ShowMeDark`, `ShowMeSmall` | Plain-English and visual summary of code changes | `not built` | | Entire "Show me what changed" view, proof checklist, and video/approve actions |
| `AskLook` | Command approval pane for a read-only command | `not built` | | Native command-approval pane (read-only) |
| `AskSend`, `AskSendDark`, `AskSendSmall` | Command approval requiring tick before sending out | `not built` | | Native command-approval pane with send-out checkbox gate |
| `AskUnknown` | Command approval for an unrecognized local script | `not built` | | Ask for another way opens `AskAnotherWay`. The command stays refused. |
| `AskChanged` | Warning pane when a previously allowed script changed | `not built` | | Changed-script before/now diff approval pane |
| `CodeMain` | Read-only main branch tree with edit-target chooser | `not built` | | Main-copy read-only browser and "Where shall this be changed?" popover |
| `CodeReview` | Pull request review with GitHub conversations | begun | `/issue/:issue?view=review`, code/review.tsx | Review changes opens the issue’s own Review tab, beside Issue and Code, as approved here. |
| `CodeReviewSend` | Confirmation before posting review replies | built | code/review-answer.tsx, github/send.rs | The Mac asks once before sending the selected replies, resolutions and review comment to GitHub. |
| `PhoneCode`, `PhoneCodeDark` | Phone summary of what changed and file list | `not built` | | Phone "What changed" screen |
| `PhoneFile` | Phone view of one diff with inline note | `not built` | | Phone file diff and note thread |
| `PhoneNote` | Phone sheet for writing a note on lines | `not built` | | Phone line-note composer |
| `PhoneCodeOff` | Phone file list when code stays on Mac | `not built` | | Phone code-disabled notice and file list |
| `Docs` | Old project wiki page with open sidebar | `replaced` | `docs_pages.py` (`PageWrite`) | Replaced by `PageWrite` (README table) |
| `AllDocs` | Docs home listing project wikis and all items | `built` | `/docs`, home.tsx, docs-table.tsx, live.tsx | Canvas rows and New canvas are drawn only. Canvases open from the project. |
| `Mockup` | Old in-app mockup canvas with three phone versions | `replaced` | `canvas.py` (`CanvasVersions`) | Replaced by `CanvasVersions` (README table) |
| `Appearance` | Old all-in-one Appearance settings page | `replaced` | `rest.py` (`PreferencesLook`), `yours.py` (`LookColors`, `LookFonts`, `LookIcons`) | Replaced by `PreferencesLook` and Stage 4 Appearance pages (README table) |

## The canvas and Docs

| Drawings | What it shows | State | Where | Drawn, and missing in what is built |
|---|---|---|---|---|
| `CanvasAll` | Project canvases grid with previews and filters | `built` | `/project/:project/canvases`, all.tsx | The header lacks the crew portraits. |
| `CanvasEmpty` | Empty canvas starter with draw and agent cards | `built` | `/canvas/:canvas`, canvas.tsx, start.tsx | |
| `CanvasSketch` | Hand sketch beside agent screen and Changes | `begun` | `/canvas/:canvas`, canvas.tsx, changes.tsx | No banner for undoing a screen made from a sketch. |
| `CanvasMark`, `CanvasMarkDark` | Marking spot, area, or part with note | `built` | `/canvas/:canvas`, canvas.tsx, tools.tsx | Draft notes have no number. The picture notice and agent status don’t appear together. |
| `CanvasThread` | Note reply thread with diff and settle | `built` | `/canvas/:canvas`, notes.tsx, canvas.tsx | The screen-change banner is missing. |
| `CanvasWait` | Small window note recipient picker with statuses | `begun` | `/canvas/:canvas`, canvas.tsx, live.tsx | Shows who is waiting for notes or on shift. No busy or last-seen time, copy shortcut or narrow side rail. |
| `CanvasTalk`, `CanvasTalkSmall` | Chat beside canvas with selection chip | `begun` | `/canvas/:canvas`, canvas.tsx, talk.tsx | The agent work panel is missing. See `CanvasChat` for the current Talk design. |
| `CanvasTwo` | Two agents working and inline conflict card | `begun` | `/canvas/:canvas`, canvas.tsx | Conflict shows as top banner instead of inline card beside the shape and omits what the agent wrote; missing dual agent presence pills and "Being made" screen placeholder. |
| `CanvasVersions`, `CanvasVersionsDark` | Comparing screen versions and picking one | `begun` | `/canvas/:canvas`, canvas.tsx, screens.tsx, ask.tsx, compare.tsx | Ask for alternatives and Pick design are live, with the reason and “Instead of”. The question is a dialog and not a card below the screens. |
| `CanvasChanged` | Side-by-side diff of two screen versions | `begun` | `/canvas/:canvas`, compare.tsx, differences.ts | Built as `CanvasCompare`. “One over the other” and which note asked for each change are missing. |
| `CanvasIssues` | Dialog turning screen and notes into issues | `built` | `/canvas/:canvas`, canvas.tsx, into-issues.tsx | |
| `CanvasTry` | Floating screen bar and sandboxed preview window | `begun` | `/canvas/:canvas`, screens.tsx | Screens have a version menu. The separate Try it window, device picker and Start over are missing. |
| `CanvasGuess` | Uncertain note confirmation with Before/Now thumbnails | `begun` | `/canvas/:canvas`, notes.tsx, said.ts | Shows `?` badge and status text only; missing "notes need a look" / "where they belong" grouping, dedicated confirmation card with Before/Now thumbnails, "Yes, here", and "Put it elsewhere". |
| `CanvasLost` | Lost note card with old-version snapshot | `begun` | `/canvas/:canvas`, notes.tsx, said.ts | Shows dashed pin and status text only; missing dedicated "lost its place" card, old-version snapshot, "Put it elsewhere" button, and side-panel grouping. |
| `CanvasPlace` | Re-pinning lost note to a screen part | `not built` | — | Full-width blue re-pinning instruction bar, "Leave it where it was" button, and hover part-picking mode. |
| `CanvasList`, `CanvasListSmall` | Keyboard Things list and item action menu | `built` | `/canvas/:canvas`, things.tsx | |
| `CanvasIssue` | Canvases section on an issue page | `built` | `/issue/:issue`, all.tsx, screen.tsx | Names the version that the issue was made of. “Compare” is not drawn. |
| `CanvasNoAnswer`, `CanvasNoAnswerDark` | Offline canvas editing and unsaved state | `begun` | `/canvas/:canvas`, canvas.tsx, changes.tsx | New note field and "Add note" are disabled offline instead of queueing locally; missing on-canvas "Not saved yet" pill, header "Nothing new since…", and Changes-tab "This still works / This waits" block plus local unsaved rows. |
| `CanvasNoAnswerClose` | Window close warning listing unsaved canvas work | `begun` | leaving.rs, quit.rs, live.tsx | Generic app quit/close check instead of in-window sheet listing the specific unsaved strokes and notes with "Close it anyway" / "Keep it open". |
| `PageFoot`, `PageFootDark`, `PageFootSmall` | Word count while editing | not built | Docs, Stage 7 Task 7 | Compare changes since editing began or go to another editor’s section. Only words and save status in narrow windows. |
| `PageFootWords` | Word count window | not built | Docs, Stage 7 Task 7 | Selection, reading time and about how many tokens the whole page takes. |
| `PageFootLong` | Long page | not built | Docs, Stage 7 Task 7 | A one-time hint when agents get headings first. |
| `PageWrite`, `PageWriteDark`, `PageWriteSmall` | Project page tree and rich block editor | `built` | `/project/:project/pages`, pages.tsx, article.tsx, page-tree.tsx | The edit time opens Versions. The writer links to a profile. This line, Canvases and New canvas are missing in the app. |
| `PageSlash`, `PageSlashDark`, `PageSlashSmall` | Slash `/` block insertion menu on page | `begun` | `/docs`, insert-menu.tsx | Diagram is under More. Mockups are missing. |
| `PageChosen` | Floating formatting bar over selected page text | `built` | `/docs`, format-bar.tsx | |
| `PagesEmpty` | Empty project Pages state with New page | `built` | `/project/:project/pages`, pages.tsx | |
| `PageChanged`, `PageChangedDark` | Strip and inline marks of agent edits | `built` | change-strip.tsx, marks.ts, changed-passages.tsx, since.ts, in-front.ts | Marks what others changed since the owner last had the page in front of them. The page can be written in meanwhile. Shown as text, the changes stand above it. |
| `PageTable` | Table row/column handles and two-column menu | `built` | `/docs`, table-grips.tsx | |
| `PageAbout`, `PageAboutSmall` | "About this page" panel with live reader | `built` | `/project/:project/pages`, about-page.tsx, live.tsx | Links from rooms are missing. |
| `PageBoth`, `PageBothDark`, `PageBothSmall` | Inline side-by-side conflict card for paragraph | `built` | `/project/:project/pages`, both.tsx, live.tsx | |
| `PageLeftOut` | Banner and dashed box for removed paragraphs | `built` | left-out.tsx, since.ts |  |
| `PageVersions`, `PageVersionsDark`, `PageVersionsSmall` | Version list and aligned side-by-side diff | `built` | `/project/:project/pages`, versions.tsx, live.tsx | |
| `PageCheck` | "Is this page still right?" review card | `built` | `/project/:project/pages`, check.tsx, live.tsx | |
| `PageWrong` | "What is wrong with it?" feedback card | `built` | `/project/:project/pages`, check.tsx, live.tsx | "Make an issue of it…" opens `/new` but always resolves `false`, leaving the draft open instead of clearing it after filing. |
| `PagePrivate` | Private page banner with Share access bar | `built` | only-me.tsx, article.tsx, share.tsx | No sharing with other people. |
| `DocsFolderAdd`, `DocsFolderAddDark`, `DocsFolderAddSmall` | Add Mac folder with two permission questions | `built` | `/docs`, folders/live.tsx, add-folder.tsx, folders.tsx | Folder settings and Mac confirmation use live data. Editing by agents needs its own grant. |
| `DocsFolder`, `DocsFolderSmall` | Folder tree and file listing table | `built` | `/docs`, folders/live.tsx, folders.tsx, listing.tsx | |
| `DocsFolderKeys` | Password-file warning sheet before opening | `built` | `/docs`, folders/live.tsx, preview.tsx | |
| `DocsFolderNote` | Markdown note in folder with properties | `begun` | note.tsx, folders.tsx | The live view uses PageText with Save. The full page sidebar remains in the gallery. |
| `DocsFolderText`, `DocsFolderTextDark` | Plain-text code file editor with Save | `begun` | text-file.tsx, file-frame.tsx, folders.tsx | Editing and Save use real files. Open in uses the Mac handoff. |
| `DocsFolderBack` | Nonlinear's folder changes with Put back | `built` | way-back.tsx, folders.tsx | The window previews and restores one version at a time. |
| `DocsFolderGrid` | Table/CSV file grid editor with Save | `begun` | table-file.tsx, grid.tsx, folders.tsx | Rectangular CSV and TSV files use the grid and Save. Other tables open as text. |
| `DocsFolderOutside` | Note edited outside showing removed lines | `begun` | note.tsx, left-out.tsx, write-file.tsx | Latest save only. Separate changes can be recovered into a draft. |
| `DocsFolderAway` | Unmounted disk banner over cached listing | `built` | `/docs`, folders/live.tsx, listing.tsx | |
| `FindHits`, `FindHitsDark`, `FindHitsSmall` | Split-pane search by words and meaning | `not built` | — | Missing split preview pane with highlighted passage, "Means nearly the same" / "Same words" tags, "By words and by meaning" indicator, and collapsed author hits ("Show them"). |
| `FindNothing`, `FindNothingDark` | No meaning hit, showing closest word match | `not built` | — | Missing "Nothing fits" view with "Closest by words" card ("Only 1 word matched"). |
| `FindWordsOnly`, `FindWordsOnlyDark` | Words-only search while Mac indexes pages | `not built` | — | Missing indexing progress bar ("96 of 412 pages are read"), "Finding settings" link, split preview, and semantic-pending note. |
| `DocsMap`, `DocsMapDark` | Project Docs Map view with link counts | `built` | `/project/:project/pages?shows=map`, map.tsx | No `(i)`: the names of the columns say it. |
| `BriefWithPages`, `BriefWithPagesDark` | Agent briefing showing matched pages and map | `not built` | — | Entire Briefing screen ("Pages that fit", "Change in Finding", "The rest of the briefing" with Shared brain and Map of named files). |
| `FindingBefore`, `FindingBeforeDark` | Preferences > Finding before model setup | `not built` | — | Entire Preferences > Finding tab and model setup card ("Get it ready" / "Use an engine on this Mac…"). Use the `SettingsSearch` frame for this download state. |
| `FindingReady`, `FindingReadyDark`, `FindingReadySmall` | Preferences > Finding ready with 13 options | `not built` | — | Entire Preferences > Finding ready banner, "Make it all anew", and all 13 Finding options. Replaced by `SettingsSearch` with More options closed. |
| `FindingTrouble`, `FindingTroubleDark` | Preferences > Finding when model can't run | `not built` | — | Entire Finding trouble alert ("Try again", "Copy details") and "What works right now" status list. |
| `FolderFound`, `FolderFoundDark` | Folder settings with "Found by me" switch | `not built` | — | Entire folder settings page ("May agents see it?", "Found by me, too", "Nonlinear’s access to this folder", "Remove from Nonlinear"). |
| `RepoMapSwitch`, `RepoMapSwitchDark` | Repository settings with map and code meaning | `not built` | — | Entire "Finding in this repository" section ("The map", "Code by meaning" with `(i)` tooltip). |
| `CodeMapBeside`, `CodeMapBesideDark`, `CodeMapBesideSmall` | Code map panel beside issue Code tab | `not built` | `/issue/:issue?view=code`, code.tsx | The Code tab has no map of files, symbols, agents and linked issues. |
| `CommandCode`, `CommandCodeDark` | Command menu showing code definitions and uses | `not built` | — | Missing "Made in the code" and "Used in the code" groups with file/line jumps and "Show N more places" in `⌘K`. |
| `FolderAsk`, `FolderAskDark`, `FolderAskSmall` | Waiting on you: confirm agent in folder | `built` | `/waiting`, folder.tsx, folder-name.tsx | |
| `FolderAskTwo` | Two folder questions in Waiting on you | `built` | `/waiting`, folder.tsx, waiting.tsx | |
| `FolderAnswered` | Answered folder question states (Yes and No) | `built` | `/waiting`, folder.tsx | |
| `FolderSettings`, `FolderSettingsSmall` | Crew > Names in folders switch and list | `built` | `/settings/permissions`, folders-page.tsx, live-folders.tsx | |
| `FolderSettingsEmpty` | Names in folders empty state with tooltip | `built` | `/settings/permissions`, folders-page.tsx | |
| `FolderWay` | Crew page with "Names in folders" card | `built` | `/crew`, crew-page.tsx, folders-page.tsx | |
| `FolderNotice` | macOS notification for agent in new folder | `built` | words_tests.rs (`InboxKind::NewFolder`) | |

## Planning, GitHub, people, the phone, the guide

| Drawings | What it shows | State | Where | Drawn, and missing in what is built |
|---|---|---|---|---|
| `Triage`, `TriageDark`, `TriageSmall` | Triage with five answers and suggestions for labels, priority, project and owners | built | `/triage` (live.tsx, triage.tsx, suggestions.tsx) | The header links to Automations instead of Rules. |
| `TriageEmpty` | Empty triage asking if agent findings wait | built | `/triage` (live.tsx, triage.tsx) | The header links to Automations instead of Rules. |
| `TriageAnswers` | Popovers for all five triage answers and missing fields | built | `/triage` (live.tsx, answers.tsx, take.tsx) | Repeated declines aren’t matched. |
| `ProjectPlan`, `ProjectPlanDark`, `ProjectPlanSmall` | Project Plan overview: milestones, burn-up chart, update | built | `/project/:project` (plan.tsx, overview.tsx, milestones.tsx) | The Goal view and the Settings tab are missing. The project’s menu leads to its settings. |
| `ProjectStepAdd`, `ProjectStepAddDark` | Adding a milestone in the list; a draft update with Publish and Say something | built | `/project/:project` (milestones.tsx, overview.tsx, course.tsx) | The chart shows future end dates. Points and paused weeks are missing. |
| `CycleNow`, `CycleNowDark`, `CycleNowSmall` | Active cycle issues, burn-up graph, next cycle | built | cycle.tsx, planning.tsx | Live at `/team/:team/cycles` when enabled in team settings |
| `Roadmap`, `RoadmapDark`, `RoadmapSmall` | Nested initiatives and projects with health, progress | built | `/roadmap` (roadmap.tsx, planning.tsx) | Only projects have health updates. |
| `TriageRuleNew` | New triage rule dialog with priority conflict warning | page ready | rule-form.tsx, team-steps.tsx | Gallery only; not connected to team settings |
| `Templates` | Team issue templates, usage counts and editor | built | `/team/:team/settings/templates` (live.tsx, templates.tsx) | No forms, project templates, sub-issues or estimates. General stays selected. |
| `FormFill` | Form template modal with missing required answer | page ready | fill.tsx, team-steps.tsx | Gallery only; not wired into New issue |
| `UpdateWrite`, `UpdateWriteDark`, `UpdateWriteSmall` | Project update composer beside counted facts, earlier updates | built | `/project/:project?way=updates` (plan.tsx, updates.tsx) | Nobody is asked for an update every week, and hours of work aren’t counted. |
| `GraphNoDay` | Burn-up chart when too young or growing | built | `/project/:project` (course.tsx, pace.ts) | |
| `ProjectWaits` | Project overview warning of overlapping prerequisite project | built | `/project/:project` (waits.tsx) | |
| `TeamPlanning`, `TeamPlanningSmall` | Team General settings: Triage, estimates, cycles, More | begun | `/team/:team/settings` (live.tsx, planning.tsx) | Triage, Estimates, Cycles, Custom fields and Automations are live. The folded `More options` are missing (gallery `More options` still lists old Triage rules/Recurring). Replaced by `TeamSettingsList`. |
| `Estimates` | Issue estimate picker, list totals, too-big, legacy value | built | `/issue/:issue`, issue lists (size.tsx, size-popup.tsx, votes/live.tsx) | |
| `VoteRuns`, `VoteRunsDark`, `VoteRunsSmall` | Active agent estimate vote beside an issue | built | `/issue/:issue` (running.tsx, votes/live.tsx) | |
| `VoteOver` | Starting a vote, unanimous and split vote results | built | `/issue/:issue`, issue lists (ask.tsx, over.tsx, votes/live.tsx) | "Show votes: Immediately" is left out. Nobody sees a size before the end. |
| `OpinionsAsk`, `OpinionsIdea` | Ask for opinions on an issue or an idea from ⌘K | not built | Issue, Docs, Chats, Rooms, Canvas, command menu | Shared picker and reading choices. A new idea goes to Triage on sending. |
| `OpinionsWait` | 2 of 3 are back | not built | Issue | The answers stay private until the round ends. |
| `OpinionsBack`, `OpinionsBackDark`, `OpinionsBackSmall` | Read the summary and individual opinions | not built | Issue | The faces point to the answers. The dissenting opinion comes first. |
| `OpinionsBuild` | Build it this way | not built | Issue | Preview the plan and two sub-issues before saving. |
| `CycleNext`, `CycleNextSmall` | Next cycle planning, capacity bar, dates, begin button | built | next.tsx, planning.tsx | Live in Cycles |
| `CycleDays` | Confirm changed dates | begun | cycles/screen.tsx | Preview the neighboring cycles. The following cycle keeps its end date. |
| `CycleOver` | Finished cycle: moved-on, done, canceled, past list | built | over.tsx, planning.tsx | Live in Cycles |
| `PlanEmpty` | Empty states for all Stage 9a planning pages | begun | triage.tsx, templates.tsx, planning.tsx | Triage/Templates/Milestones/Updates/Cycles/Roadmap live. See AutomationsEmpty below. |
| `Automations`, `AutomationsSmall`, `AutomationsDark` | Team Automations tab with a kind filter | built | `/team/:team/settings/automations` (rules/rules.tsx, rules/live.tsx) | Long jobs, the agent and limit on each line, and the link to starting points are drawn only. Each automation belongs to one team. Run limits are set per automation. Saved view bells are unavailable. |
| `LongJobNew` | Do this for each… | not built | Automations | Check the first 3 results before running the other 21. |
| `LongJobs` | Long jobs | not built | Automations | Progress, Stop, Resume and results. |
| `AutomationNew`, `AutomationNewSmall`, `AutomationNewDark` | New automation dialog with When, Only if, Then and a preview | built | rules/rule-form.tsx | The shared Who does it picker is drawn only. The name is required. Schedules open their own editor. The engine has no GitHub, saved view or pull request triggers. Sent back twice has a fixed count. |
| `AutomationBack`, `AutomationBackSmall` | Recurring issue detail with skip, schedule and preview | built | rules/live.tsx, repeats/come-back.tsx | The five dates and shared Who does it picker are drawn only. Choose a template and save changes explicitly. Edit templates opens the team’s template list. |
| `AutomationBell` | Saved view bell popover linking to Automations | not built | | The engine can’t trigger an automation from a saved view yet. |
| `AutomationDid`, `AutomationDidDark` | Run history with Undo for one run or today’s changes | built | rules/live.tsx | Shows the last 30 days. The menu also holds Move to Trash. |
| `AutomationsEmpty` | Empty Automations with three suggestions, all off | built | rules/rules.tsx | Uses three supported Inbox notifications. |
| `AutomationRefused`, `AutomationRefusedDark` | Stopped automation with repair actions | built | rules/rules.tsx | Edit automation opens the full form. Restore from Trash appears when the missing item can be identified. |
| `AutomationPhone` | Phone list to view and toggle automations | begun | rules/rules.tsx, rules/rules.css | The narrow web layout keeps editing available. There’s no separate phone screen. |
| `PullStates` | Reference sheet of every pull request card state | not built | | |
| `PullBoard`, `PullBoardDark` | Board with PR check rings and why-not-ready popover | begun | issues/row.tsx, issue/pulls.tsx | `GitHubOnBoard` replaces the counts on cards. Reasons appear on hover. There’s no popover. |
| `PullList` | Pull requests grouped by status | begun | issues/pull-list.tsx | Pull requests is a separate view beside the other issue views for teams and projects. It has its own filters, group descriptions and Review queue. |
| `PullIssue`, `PullIssueDark`, `PullIssueSmall` | Pull request detail block on issue page | replaced | | Replaced by `PullIssueFixed` |
| `PullThreads` | Unresolved PR review comments popover | replaced | | Replaced by `PullThreadsAccount` |
| `PullSame` | Same-files conflict warning between two agents | not built | | |
| `StartIssue` | Dialog showing branch and worktree made on start | not built | | |
| `StartDone` | Issue page after starting worktree and branch | not built | | |
| `Worktrees`, `WorktreesSmall` | Finished worktrees list in Crew and accounts | replaced | | Replaced by `WorktreesAuto` |
| `WorktreesAsk` | Confirmation dialog before clearing selected worktrees | not built | | |
| `WorktreesDone` | Finished worktrees list after clearing selected folders | not built | | |
| `GitHubAway` | Top banner and cards when GitHub is unreachable | built | shell/bars.tsx, issue/pulls.tsx | |
| `GitHubLimit` | GitHub rate limit warning on team settings | replaced | | Replaced by `GitHubLimitFixed` |
| `GitHubEnded` | Banner and modal when GitHub sign-in expired | begun | shell/bars.tsx | The banner links to GitHub settings. No sign-in dialog. |
| `PullMerge` | Confirmation dialog before merging a pull request | not built | | |
| `MergeWho` | Team setting for who may merge pull requests | replaced | | Replaced by `MergeWhoFixed` |
| `RepoSync` | Repository settings for GitHub issue sync | replaced | | Replaced by `RepoSyncFull` |
| `RepoBoth` | Confirmation dialog before enabling two-way GitHub sync | not built | | |
| `AlsoGitHub` | Issue marked Also on GitHub with sync note | not built | | |
| `Stranger`, `StrangerDark` | Issue from outside GitHub before letting it in | not built | | |
| `StrangerIn` | Stranger's issue after pressing Let it in | not built | | |
| `TeamProofChecks` | Team Proof with GitHub checks and PR reviewer row | begun | `/team/:team/settings/reviews` (proof.tsx) | The reviewer picker is live. The GitHub checks note and folded More options are missing. See `TeamReviews` for the new layout. |
| `PullOutside`, `PullOutsideDark` | Fork/outside PR shown on issue without moving status | built | issue/issue-page.tsx, pulls.tsx | |
| `PullThreadsAccount` | Review conversations across issues | begun | issue/pulls.tsx | For conversations on one issue, use `GitHubOnIssueOpen`. Keep this drawing for the list across issues. |
| `PullIssueFixed` | Pull request details and manual linking | begun | issue/issue-page.tsx, pulls.tsx | `GitHubOnIssue` replaces the pull request block. Keep this drawing for linking and unlinking by hand. |
| `GitHubOnIssue`, `GitHubOnIssueSmall` | Checks, comments and links to the other issues | begun | issue/issue-page.tsx, issue/pulls.tsx | Review changes opens the Review tab in `CodeReview`. The checks and file locations exist. The compact summary, links to the other issues and one Activity link to the shared review are drawn here. |
| `GitHubOnIssueOpen`, `GitHubOnIssueDark` | People’s comments open, bots folded together | not built | issue/pulls.tsx | Reply opens the same review from every linked issue. Each comment belongs to the pull request alone. |
| `GitHubOnIssueRed` | Failed check with the last lines of its log | not built | issue/pulls.tsx | Ask an agent to fix it or open the check on GitHub. |
| `GitHubOnBoard` | Checks and open conversations on cards and in rows | begun | issues/row.tsx, issue/pulls.tsx | The check ring exists. Show the conversation count beside it only when there’s at least one open conversation. |
| `GitHubCommentToIssue` | New issue from a review comment | not built | | Keep a link to the comment. Offer all linked issues as possible parents, with none selected by default. |
| `MergeWhoFixed` | Who-may-merge setting with inbox prompt and Pro limits | not built | | |
| `GitHubLimitFixed` | GitHub 5,000-point hourly allowance breakdown | not built | | |
| `RepoSyncFull`, `RepoSyncFullDark`, `RepoSyncFullSmall` | Repository trust, public titles, sync, and Secret files | not built | | |
| `WorktreesAuto`, `WorktreesAutoDark`, `WorktreesAutoSmall` | Finished worktrees with auto-clear, quiet time, Trash move | not built | | |
| `MoveStoppedAnyway` | Linear move pause with Wait or Move anyway | not built | | |
| `MoveTry` | Linear move rehearsal inside Practice copy | not built | | |
| `MoveReady` | Linear move checklist before fetching everything | not built | | |
| `MoveReport`, `MoveReportSmall` | Linear move comparison report counting both sides | not built | | |
| `MoveYes` | Final confirmation before switching team from Linear | not built | | |
| `MovePause` | Brief pause during final Linear cutover minutes | not built | | |
| `MoveDone` | Completion screen after moving team from Linear | not built | | |
| `MoveStopped` | Linear move halted automatically on count mismatch | replaced | | Replaced by `MoveStoppedAnyway` |
| `MoveBack` | Switching a team back to Linear after moving | not built | | |
| `PageTogether`, `PageTogetherDark`, `PageTogetherSmall` | Collaborative page with live cursors, selections, agent edits | not built | | |
| `PageAlone` | Collaborative page while offline | not built | | |
| `PageBack` | Collaborative page after reconnecting and merging edits | not built | | |
| `PageSince` | Collaborative page showing changes since last visit | `begun` | change-strip.tsx, changed-text.tsx | The strip and who changed each place are built. The list by person in the side column and a color for each person are missing. |
| `CanvasTogether` | Collaborative canvas with live pointers and held items | not built | | |
| `People`, `PeopleDark` | Preferences People list with access summaries | not built | | |
| `Person` | Single person sharing settings with three easy choices | not built | | |
| `PersonMore` | Single person sharing with unfolded per-kind table | not built | | |
| `SeeAsThey` | Board previewed from another person's permission view | not built | | |
| `ProjectPeople` | Project People tab showing nine members' access | not built | | |
| `RoomPeople`, `RoomPeopleDark` | Room with multiple people and agents answering | not built | | |
| `RoomAdd` | Adding a person to a room | not built | | |
| `RoomAddAgent` | Bringing an agent into a shared room | not built | | |
| `RoomRights` | Setting who may talk to an agent | not built | | |
| `RoomRightsWork` | Letting chosen room members give an agent work | not built | | |
| `OnlyMe` | Private conversation inside a shared project | not built | | |
| `PhonePage` | Collaborative page with live cursors on phone | not built | | |
| `InviteWalk`, `InviteWalkDark`, `InviteWalkSmall` | Guided invite step with six-digit verification code | not built | | |
| `TakeInvitation` | Accepting an invitation with address, clash, digits | not built | | |
| `LeaveWalk` | Guided walk to leave a shared home | not built | | |
| `SharedWithMe`, `SharedWithMeDark`, `SharedWithMeSmall` | Shared with me list across five homes | not built | | |
| `SharedWithMeEmpty` | Empty Shared with me screen | not built | | |
| `SharedIssue` | Shared issue states: waiting, refused, conflict, locked | not built | | |
| `SharedPageChat` | Shared page conflict beside shared chat continuation | not built | | |
| `PeopleAllowance` | 25 people list with free allowance meter | not built | | |
| `GroupShareAll` | People group detail and Share everything modal | not built | | |
| `ProjectShareWith` | Project sharing picker with Not this one override | not built | | |
| `CantOpenRoom` | Unreadable shared room link and agent hourly limit | not built | | |
| `ProfileStatus` | Profile status duration, Away until, GitHub sync | not built | | |
| `WhoCanSeeThis` | Old-backup guard and reusable Who can see picker | not built | | |
| `BudgetAndTool`, `BudgetAndToolDark` | Shared API-key budget and lent tool confirmation panes | not built | | |
| `TeamPeopleRoles`, `TeamPeopleRolesDark`, `TeamPeopleRolesSmall` | Team people list with editable role ticks | not built | | |
| `TeamBothKinds` | One team with people on this board and people with their own Nonlinear | not built | | One list with the same choices for both. |
| `TeamMakePrivate` | Making a team private and who loses access | not built | | |
| `TeamPage` | Team home page with people, crew, docs, links | not built | | |
| `ProfileMine` | Own profile with per-section visibility pickers | not built | | |
| `ProfileSeen`, `ProfileSeenDark` | Another person's profile page | not built | | |
| `ProfileLittle` | Minimal profile showing only name and username | not built | | |
| `ProfileCard` | Hover card on a person's face | not built | | |
| `ProfileAgent` | Agent profile page with program and owner badge | not built | | |
| `PeopleList` | Organization directory grid of 25 people | not built | | |
| `PersonNoProject` | Somebody you share no project with | not built | | Shared teams, Write, Share and Add to a project. |
| `WhoSeesWhat` | Preferences list of everything visible to others | not built | | |
| `ProfilePhone` | Another person's profile page on phone | not built | | |
| `WhoCanGetIn`, `WhoCanGetInDark`, `WhoCanGetInSmall` | All six kinds of connections with Close buttons | not built | | |
| `CloseOneDoor` | Confirmation before closing one connection/key | not built | | |
| `CloseAllDoors` | Confirmation before closing every connection except this window | not built | | |
| `SecurityLog`, `SecurityLogDark`, `SecurityLogSmall` | Filterable security log with diff and retention setting | not built | | |
| `SealBroken`, `SealBrokenDark` | Alert when history no longer matches its seal | not built | | |
| `TeamRetire` | Retiring a team with open issues and claim | not built | | |
| `ShareOne`, `ShareOneDark`, `ShareOneSmall` | Unified Share modal: Your agents and Other people | not built | | |
| `ShareLookThrough`, `ShareLookThroughDark` | Pre-share redaction review with blacked-out items | not built | | |
| `ShareChat` | Dialog for sharing a chat snapshot or live | not built | | |
| `AllShares` | Preferences list of all shares and master switch | not built | | |
| `ShareDetail` | Single share detail page with Stop sharing | not built | | |
| `HeldBack` | Secret held back notice in Inbox and issue | not built | | |
| `Tools`, `ToolsDark`, `ToolsSmall` | Tools and skills tab with connected tools | replaced | | Replaced by `ToolsUpdated` |
| `ToolsMore` | Tools tab with folded More options open | begun | `/settings/tools` (tools.tsx) | Past grouping answers, folder-only entries and unknown lists. Hub settings remain. |
| `ToolOpen` | Opened tool detail with three permission groups | replaced | | Replaced by `ToolOpenTwoGroups` |
| `ToolEverywhere` | Signing into one tool across all accounts | not built | | |
| `ToolEverywhereEach` | Tool sign-in showing separate-account option open | begun | `/settings/tools` (tools.tsx) | Per-account instructions only. No sign-in or installation action. |
| `ToolKey` | Adding a tool with a manually pasted key | not built | | |
| `ToolAdd` | Suggested tool preview before adding | replaced | | Replaced by `ToolAddChecked` |
| `SkillsFirst` | First-look Skills screen importing from accounts | begun | `/settings/tools` (tools.tsx) | Skills found in accounts, with origin and agents. Import is missing. |
| `Skills` | Skills library list with per-skill controls | not built | | |
| `SkillsMore` | Skills library with folded max-per-run option open | not built | | |
| `IssueSkills` | Skills used and opened by an issue run | not built | | |
| `ToolsUpdated`, `ToolsUpdatedSmall` | Updated Tools tab with same-tool check, app sign-ins | begun | `/settings/tools` (tools.tsx) | Local inventory and grouping questions. No live checks, borrowed sign-ins or hub. |
| `ToolStore`, `ToolStoreDark`, `ToolStoreSmall` | Find more in Tools and skills | not built | | Suggestions and the Registry switch move here from `ToolsUpdated`. GitHub is already set up through `gh`. Oak Reports needs a key. |
| `ToolStoreOpen` | Setting up a database tool | not built | | One sign-in for three AIs, with a choice of where to use it. |
| `ToolStoreSteps` | Setting up a Claude Code plug-in | not built | | Paste the key in Nonlinear’s own panel. Import both skills into Codex. |
| `ToolsWhere` | Where Notion is enabled | not built | | By AI links to the group on this page when more than one AI is connected. “All chats” sets the default. Projects and chats offer Default, On and Off. More options covers teams and agents. |
| `ToolOpenTwoGroups`, `ToolOpenTwoGroupsDark`, `ToolOpenTwoGroupsSmall` | Tool detail with Only reads and Can change groups | not built | | |
| `ToolAddChecked` | Pane confirmation for adding an unchecked tool | not built | | |
| `ToolChanged` | Diff pane when a connected tool's description changed | not built | | |
| `MayToolPane`, `MayToolPaneDark` | Pane approval for a changing tool call | not built | | |
| `MaySignInPane`, `MaySignInPaneDark` | Pane approval for using another app's sign-in | not built | | |
| `MaySignInMore` | Bundled reads, ended agent, Never-ask sign-in panes | not built | | |
| `SignInTrouble` | Two sign-in failure end states in pane | not built | | |
| `AddSkillOdd` | Skill import pane listing odd/key skills first | not built | | |
| `PhoneAdd` | Phone pairing step 1: add to Home Screen | page ready | add.tsx, phone.tsx | Gallery only; not connected |
| `PhoneScan` | Phone pairing step 2: scan QR code | page ready | pair.tsx, phone.tsx | Gallery only; not connected |
| `PhoneDigits` | Phone pairing step 3: confirm matching digits | page ready | pair.tsx, phone.tsx | Gallery only; not connected |
| `PhoneTell` | Paired confirmation asking for phone notification permission | page ready | pair.tsx, phone.tsx | Gallery only; not connected |
| `PhoneWaits`, `PhoneWaitsSmall` | Phone Waiting on you list | page ready | waiting.tsx, phone.tsx | Gallery only; not connected |
| `PhoneAsk`, `PhoneAskDark`, `PhoneAskSmall` | Phone agent question screen with choices | page ready | one.tsx, phone.tsx | Gallery only; not connected |
| `PhoneNext` | Phone 5-second undo bar advancing to next item | page ready | one.tsx, phone.tsx | Gallery only; not connected |
| `PhoneCheck`, `PhoneCheckDark`, `PhoneCheckSmall` | Phone proof review with Accept and Send back | page ready | one.tsx, phone.tsx | Gallery only; not connected |
| `PhoneBack` | Phone Send-back reason sheet | page ready | one.tsx, phone.tsx | Gallery only; not connected |
| `PhoneInbox`, `PhoneInboxDark`, `PhoneInboxSmall` | Phone Inbox with While you were away | page ready | inbox.tsx, phone.tsx | Gallery only; not connected |
| `PhoneLock` | iPhone lock screen notification without issue text | not built | | |
| `PhoneSettings` | Older phone settings screen | replaced | | Replaced by `PhoneSettingsNow` |
| `PhoneList` | Older phone issues list | replaced | | Replaced by `PhoneListNow` |
| `PhoneIssue`, `PhoneIssueSmall` | Phone issue detail screen | page ready | issue.tsx, phone.tsx | Gallery only; not connected |
| `PhoneTalk` | Phone issue comments and reply bar | page ready | issue.tsx, phone.tsx | Gallery only; not connected |
| `PhoneIssueMenu` | Phone issue action sheet | page ready | change.tsx, phone.tsx | Gallery only; not connected |
| `PhoneNew` | Phone New issue form | page ready | new.tsx, phone.tsx | Gallery only; not connected |
| `PhoneSearch` | Phone search screen | page ready | search.tsx, phone.tsx | Gallery only; not connected |
| `PhoneAsleep` | Phone top banner when Mac is asleep | page ready | band.tsx, phone.tsx | Gallery only; not connected |
| `PhoneAsleepMore` | Sheet explaining what works while Mac sleeps | page ready | band.tsx, phone.tsx | Gallery only; not connected |
| `PhoneOffline` | Phone top banner when offline | page ready | band.tsx, phone.tsx | Gallery only; not connected |
| `PhoneOfflineMore` | Sheet listing queued actions while offline | page ready | band.tsx, phone.tsx | Gallery only; not connected |
| `PhoneBoth` | Phone conflict resolution when two changed same field | page ready | both.tsx, phone.tsx | Gallery only; not connected |
| `PhoneGone` | Phone screen after cancellation from Mac | page ready | gone.tsx, phone.tsx | Gallery only; not connected |
| `Phones` | Older Mac Preferences Phones page | replaced | | Replaced by `PhonesNow` |
| `PhonesAdd` | Mac add-phone dialog step 1 | not built | | |
| `PhonesPair` | Mac add-phone QR code step 2 | not built | | |
| `PhonesSame` | Mac add-phone digit confirmation step 3 | not built | | |
| `PhonesCancel` | Older Mac cancel-phone dialog | replaced | | Replaced by `PhonesCancelNow` |
| `PhonesGone` | Mac Phones list showing canceled phone awaiting clear | not built | | |
| `PhoneCrew` | Phone Crew list showing active agents | page ready | crew.tsx, phone.tsx | Gallery only; not connected |
| `PhoneCrewOne` | Phone single agent detail and message bar | page ready | agent.tsx, phone.tsx | Gallery only; not connected |
| `PhoneSaid` | Phone view of an agent's passed-on answer | page ready | one.tsx, phone.tsx | Gallery only; not connected |
| `PhoneSaidNot` | Phone taking back a passed-on answer | page ready | one.tsx, phone.tsx | Gallery only; not connected |
| `PhoneUsedUp` | Phone banner when daily free allowance ran out | page ready | band.tsx, phone.tsx | Gallery only; not connected |
| `PhoneUsedUpMore` | Sheet explaining free-allowance pause on phone | page ready | band.tsx, phone.tsx | Gallery only; not connected |
| `PhonePaste` | Phone pairing by pasting code instead of scanning | page ready | pair.tsx, phone.tsx | Gallery only; not connected |
| `PhonePasteOld` | Phone pairing error for expired pasted code | page ready | pair.tsx, phone.tsx | Gallery only; not connected |
| `IssueBell` | Per-issue notification bell popover on Mac | built | issue/issue-page.tsx, yours/bell.tsx | |
| `PhonesQuiet` | Older Mac Phones night-hours dropdown | replaced | | Replaced by `PhonesNow` |
| `PhonesUsedUp` | Mac Phones view when free allowance ran out | not built | | |
| `PhonesNow`, `PhonesNowSmall`, `PhonesNowDark` | Updated Mac Preferences Phones with permission levels | not built | | |
| `PhoneLevelPane` | Mac confirmation pane for changing phone permission level | not built | | |
| `PhonesCancelNow` | Updated cancel dialog listing agent-sent and undoable actions | not built | | |
| `PhonesReplace` | Post-pairing dialog asking to replace older phone | not built | | |
| `PhonesNoKey` | Recovery states for copied Mac or missing Keychain key | not built | | |
| `PhonesFilesWrong`, `PhonesFilesWrongDark` | Integrity mismatch alert stopping phone sync | not built | | |
| `MailWaits` | Mac Inbox cards for mismatched or 30-day phone mail | not built | | |
| `ProjectBell` | Per-project three-level notification bell menu | built | project/top.tsx, yours/bell.tsx | |
| `PhoneListNow`, `PhoneListSmall` | Updated phone Issues list with Stuck and queued note | page ready | issues.tsx, phone.tsx | Gallery only; not connected |
| `PhoneSettingsNow` | Updated phone settings with answer wait, Guide, More | page ready | settings.tsx, phone.tsx | Gallery only; `Answer waits` and `More options` sit inside `What stays on this phone` sheet instead of top-level rows; no `Guide` row |
| `PhonePairTrouble` | Camera refused, unknown box, Mac put back states | begun | pair.tsx, phone.tsx | Gallery only; camera-refused and unknown-box built, Mac-put-back state missing |
| `PhoneCopyLimits` | 4 KB cut text, Mac files, retry, late accept | begun | issue.tsx, one.tsx | Gallery only; cut-text banner, retry, late-accept exist, Mac-only file limits card incomplete |
| `PhoneChat`, `PhoneChatDark` | Phone agent chat with earlier load, redacted secret, Stop | not built | | |
| `PhoneChatWays` | Phone chats: Give and start, read-only, chats off | not built | | |
| `FileDamaged`, `FileDamagedDark` | Damaged file screen with backup restore, Finder, keep | begun | files/file-page.tsx, live-file.tsx | Save or show a damaged copy after a warning. No individual restore or dismissal. |
| `AccountProfiles` | Account detail with paid credits, fast modes, Anthropic profiles | not built | | |
| `AccountGeminiOut` | Main-agent picker showing signed-out Gemini row | not built | | |
| `HowItGets`, `HowItGetsSmall`, `HowItGetsDark` | Preferences How it gets there listing all relay ways | not built | | |
| `HowItGetsNone` | How it gets there before choosing a way | not built | | |
| `HowItGetsUse` | Opened relay way with allowance, migration, Try it | not built | | |
| `HowItGetsAnother` | Adding a custom relay way and capability checks | not built | | |
| `HowItGetsMove` | Moving phones and people to another relay way | not built | | |
| `HowItGetsEnd` | Ending a relay way | not built | | |
| `HowItGetsWalk`, `HowItGetsWalkSmall`, `HowItGetsWalkDark` | Cloudflare guided setup steps 1 and 3 | not built | | |
| `HowItGetsBroken` | Relay way error state when unreachable | not built | | |
| `Places`, `PlacesDark` | Preferences Places list with This Mac and cloud stores | not built | | |
| `AddPlace` | Adding a storage place | not built | | |
| `ProjectSaves` | Project settings section for where work is saved | not built | | |
| `IssueSaveTo` | Per-issue Save to picker in sidebar | not built | | |
| `FileWhere` | Issue files showing five storage sync states | not built | | |
| `KeepConversations` | Global and per-account conversation retention settings | not built | | See Chat history in `SettingsChats`. |
| `WalkBefore`, `WalkBeforeDark` | Guided setup intro: what you get, cost, needs | page ready | before-page.tsx, walk.tsx | Gallery only; not wired to server or native key box |
| `WalkStep` | Guided setup step with schematic, Do it for me | page ready | step-page.tsx, walk.tsx | Gallery only |
| `WalkFailed`, `WalkFailedDark`, `WalkFailedSmall` | Failed guided step with plain diagnosis and raw copy | page ready | failed.tsx, walk.tsx | Gallery only |
| `WalkDone` | Completed guided setup with Delete the key now | page ready | done-page.tsx, walk.tsx | Gallery only |
| `WalkOneSheet`, `WalkOneSheetSmall` | Guided setup all-fields-on-one-sheet mode | page ready | sheet.tsx, walk.tsx | Gallery only |
| `WalkAsk`, `WalkAskDark`, `WalkAskSmall` | Ask-an-agent pane beside a failed guided step | page ready | ask-agent.tsx, walk.tsx | Gallery only |
| `WalkHalfDone` | Resuming a half-finished guided setup after restart | page ready | half-page.tsx, walk.tsx | Gallery only |
| `WalkConnectHere` | Missing-setup callout card on Preferences, Phones | page ready | connect-here.tsx, walk.tsx | Gallery only |
| `ChatsBringIn`, `ChatsBringInDark` | Five sources for importing old AI conversations | not built | | |
| `BringOtherAi` | Choose a source and what to bring in | not built | | Replaces the first choice in ChatsBringIn. Conversations, projects and what the AI remembers are separate choices. |
| `BringRemembers`, `BringRemembersDark` | Review seven lines pasted from Claude | not built | | Choose who gets each note. The email address and another person’s name start unchecked. |
| `ChatsBringClaude` | Importing a Claude export with drop zone and missing file | not built | | |
| `ChatsBringMac` | Local Claude Code and Codex chats found on Mac | not built | | |
| `ChatsBringChoose`, `ChatsBringChooseDark`, `ChatsBringChooseSmall` | Picking chats to import with search and project | not built | | The tick counts for the chats chosen here, not for earlier or later ones. |
| `ChatBrought`, `ChatBroughtDark`, `ChatBroughtSmall` | Imported conversation with missing picture and Go on | not built | | |
| `ChatsNoneBring` | Empty Chats screen offering Bring in chats | not built | | |
| `DiskImage` | macOS DMG Finder window dragging app to Applications | not built | | |
| `AppWrongPlace` | Warning when app is opened outside Applications | not built | | |
| `VersionNew`, `VersionNewDark` | Preferences Version showing available update and changelog | not built | | |
| `VersionDownloading` | Preferences Version showing update download progress | not built | | |
| `VersionReady`, `VersionReadyDark` | Update ready while agents work, with backup note | not built | | |
| `VersionSettings`, `VersionSettingsSmall` | Preferences Version with all four update settings | not built | | |
| `VersionOlder` | Going back to an older version via pre-update backup | not built | | |
| `LeaveMac`, `LeaveMacDark`, `LeaveMacSmall` | Uninstall sheet with user data unticked and export | not built | | |
| `ReportTrouble` | Trouble report sheet with facts, optional logs, preview | not built | | |
| `GuideBoard`, `GuideBoardDark`, `GuideBoardSmall` | Board with guide panel open beside or over it | built | panel.tsx, shell.tsx | No `Show me` card and no `Ask the guide` footer (both deferred to later stages by guide plan) |
| `GuideBoardClosed` | Board with quiet `?` button closed at top right | built | guide-button.tsx, page-head.tsx | |
| `GuideArticle`, `GuideArticleDark`, `GuideArticleSmall` | Opened guide article with steps and Good to know | built | article.tsx, guide.css | Plain `1.` markers instead of circular step badges; no `Read in Docs`, schematic picture, or `Ask` footer (deferred by guide plan) |
| `GuideSearch` | Guide search hits explaining other-app term match | built | panel.tsx, search.ts | No Ask footer. |
| `GuideNothing` | Guide search no-match screen with fallback options | built | panel.tsx | No `Ask about …` card. |
| `GuideAsk` | Guide AI answer citing two articles and Practice | not built | | |
| `GuideSettings` | Preferences General beside open guide panel | built | `/settings` (general.tsx), panel.tsx | No `Show me` card or `Ask` footer (deferred); Preferences itself is Stage 1b layout until Stage 13 |
| `GuideBook`, `GuideBookDark` | Read-only How Nonlinear works book inside Docs | not built | | |
| `GuideKeys` | Shortcuts dialog with `⌘?` and footer guide button | built | shortcuts.tsx | No `Read in Docs` link in footer (deferred to Docs task) |
| `GuidePalette` | `⌘K` command menu with `From the guide` last | built | command-menu.tsx, commands.tsx | |
| `GuideNew` | Post-update What is new screen with live settings | not built | | |
| `GuideFirstStart` | First-start card with quiet `?` at top right | built | `/welcome` (screen-frame.tsx, shell.css) | |
| `GuideDialog`, `GuideDialogDark`, `GuideDialogSmall` | New issue dialog shifted left beside guide panel | built | dialog.tsx, dialog.css | |
| `GuideIssue`, `GuideIssueDark`, `GuideIssueSmall` | Issue page making room beside or under guide panel | built | `/issue/:issue` (screen-frame.tsx, shell.css) | |
| `GuideAll` | All articles in panel, folded chapters, current marked | built | panel.tsx | |
| `GuidePartA` | Part A guide panel beside Trash screen | built | `/trash` (panel.tsx, trash.md) | |
| `GuideAway` | Guide working offline with quiet bottom note | built | shell.tsx, panel.tsx | |
| `GuideHelpMenu`, `GuideHelpMenuDark` | macOS Help menu with search and Open the guide | built | menu.rs, mac.rs | |
| `GuidePhone` | Phone settings showing Guide row | not built | | |
| `GuidePhoneArticle` | Phone full-screen guide article view | not built | | |

## Other drawings from the earlier sets

| Drawing | What it shows | State | Where | Drawn, and missing in what is built |
|---|---|---|---|---|
| `Rooms` | Rooms: agents talking together | replaced |  | See RoomAll, RoomProject and RoomIssue. |
| `Brain` | Shared brain | replaced |  | See BrainPage. |
| `Plan` | Plan: the orchestrator at work, and a chat with it | replaced |  | See ProjectPlan, GoalPlan and GoalRun. |
| `Files` | Files: open and edit in the app | replaced |  | See DocsFolder and the Code tab. |
| `Crew` | Crew and accounts | replaced |  | See CrewWays. |
| `PhoneWaiting` | Phone: waiting on you | replaced |  | See PhoneWaits. |
| `PhoneIssues` | Phone: issues | replaced |  | See PhoneListNow. |
| `PhoneRoom` | Phone: a room | replaced |  | See PhoneInboxRooms. |
| `FleeceLight` | Fleece, light, pencil icons | built | web/src/theme/palettes.ts |  |
| `FleeceDark` | Fleece, dark, pencil icons | built | web/src/theme/palettes.ts |  |
| `SheepLight` | Black Sheep, light, pencil icons | built | web/src/theme/palettes.ts |  |
| `ThemeSheep` | Black Sheep, dark, pencil icons | built | web/src/theme/palettes.ts |  |
| `IndigoLight` | Indigo, light, yarn icons | built | web/src/theme/palettes.ts |  |
| `ThemeIndigo` | Indigo, dark, yarn icons | built | web/src/theme/palettes.ts |  |
| `ThemeMadder` | Madder, light, stamp icons | built | web/src/theme/palettes.ts |  |
| `MadderDark` | Madder, dark, stamp icons | built | web/src/theme/palettes.ts |  |
| `Icons` | Icon sets and crew portraits | built | appearance/icons.tsx |  |
| `AppIcon` | The app’s icon: three proposals | built | scripts/make-icons.py | Design proposals. The script uses the selected design. |
| `ProjectNew` | Making a project | begun | project/new.tsx | The shared lead picker is drawn only. |
| `TeamNew` | Adding a team | begun | team/new.tsx | The live form asks for issue letters up front. The drawing waits until the first issue. |
| `ProjectHeld` | A project that somebody works in can’t go to the trash | built | Project settings | Replaced: the question in `ProjectTrash` lists the claims, and one yes ends them. |
| `BrainPage` | The shared brain | built | brain/live.tsx, brain/brain.tsx |  |
| `BrainMenu` | The menu of a decision | built | brain/live.tsx, brain/brain.tsx |  |
| `BrainPageDark` | The shared brain, dark | built | brain/live.tsx, brain/brain.tsx |  |
| `BrainPageSmall` | The shared brain, smallest window | built | brain/live.tsx, brain/brain.tsx |  |
| `StartNon` | First start, 4, with the link for the command | built | /welcome · welcome/live.tsx | The last step includes the link for non. |
| `CrewPaid` | Agents on a paid key, in the crew list | not built | Crew and accounts |  |
| `BackupsSame` | Backups: the same disk, and something left over | built | backups/backups.tsx |  |
| `UsageOdd` | Usage and stats: an answer that nobody knows yet | built | usage/plans.tsx |  |
| `UsageTable` | Usage and stats: the numbers as a table | built | usage/tokens.tsx |  |
| `LookColors` | Appearance: a theme, and your own colors | built | appearance/colors.tsx, appearance/readable.ts |  |
| `LookFaint` | Appearance: three colors can’t be read well | built | appearance/colors.tsx, appearance/readable.ts |  |
| `LookFixed` | Appearance: after “Fix it for me” | built | appearance/colors.tsx, appearance/readable.ts |  |
| `LookFonts` | Appearance: a font for each part, and one of your own | built | appearance/fonts.tsx |  |
| `LookIcons` | Appearance: three icon sets on the real sidebar | built | appearance/icons.tsx |  |
| `LookMarigold` | A theme that is quite different: Marigold, light and dark | built | web/src/theme/palettes.ts |  |
| `LookSeaGlass` | Another one: Sea Glass, light and dark | built | web/src/theme/palettes.ts |  |
| `LookSaved` | Appearance: your saved looks, and the menu of one | begun | appearance/live.tsx, appearance/looks-list.tsx | See the remaining Appearance work in 4/8c. |
| `LookRename` | Appearance: one look gets another name, one is in the trash | begun | appearance/live.tsx, appearance/looks-list.tsx | See the remaining Appearance work in 4/8c. |
| `LookSavedDark` | Appearance: your saved looks, dark | begun | appearance/live.tsx, appearance/looks-list.tsx | See the remaining Appearance work in 4/8c. |
| `LookDarkSide` | Appearance: the dark side, while the window is light | begun | appearance/live.tsx, appearance/looks-list.tsx | See the remaining Appearance work in 4/8c. |
| `LookColorsSmall` | Appearance: colors, smallest window | built | appearance/colors.tsx, appearance/readable.ts |  |
| `LookFontsCode` | Appearance: the two fonts for code | built | appearance/fonts.tsx |  |
| `LookFontsMac` | Appearance: your Mac’s own font, and a file that can’t be used | built | appearance/fonts.tsx |  |
| `LookFontsSmall` | Appearance: fonts, smallest window | built | appearance/fonts.tsx |  |
| `LookStates` | Appearance: saving a look, small window, kept colors and font files | begun | appearance/live.tsx, appearance/looks-list.tsx | See the remaining Appearance work in 4/8c. |
| `GoalNew` | Roadmap: making a new initiative | begun | Roadmap | Initiatives are live. Updates, health and search remain. |
| `GoalPage` | An initiative’s own page: projects, Paused, Canceled, old health and multi-project graph | begun | Roadmap | Initiatives are live. Updates, health and search remain. |
| `PlanStates` | Projects, updates, cycles, votes and team settings: more states | begun | Planning | Cycles and updates are live. Estimate votes remain. |
| `TriageTeams` | Triage: several teams, Put away unfolded, and an outside issue open | begun | triage/triage.tsx | See Triage, Templates and Automations for the live controls. |
| `TriageStates` | Triage, rules and templates: more states | begun | triage/triage.tsx | See Triage, Templates and Automations for the live controls. |
| `TriageTeamsDark` | Triage: several teams and an outside issue, dark | begun | triage/triage.tsx | See Triage, Templates and Automations for the live controls. |
| `DataFolderDrive` | Another folder: a network drive and Use it anyway | not built | saved_more.py |  |
| `DataFolderCloud` | Another folder: cloud app folder and disk away at start | not built | saved_more.py |  |
| `BackupsLocked` | Backups: locked at Cloudflare R2 | not built | saved_more.py |  |
| `RecoveryPage` | Locked backups: recovery page to keep | not built | saved_more.py |  |
| `NewMacRestore` | Coming back on a new Mac | not built | saved_more.py |  |
| `BackupsLockedSmall` | Backups: locked at Cloudflare R2, small window | not built | saved_more.py |  |
| `BackupsLockedDark` | Backups: locked at Cloudflare R2, dark | not built | saved_more.py |  |
| `DatabaseCopy` | Copy in a database: up to date, with ticks | not built | saved_more.py |  |
| `DatabaseCopyStates` | Copy in a database: behind and full | not built | saved_more.py |  |
| `DatabaseWishes` | Copy in a database: changes that come back, with a refused wish | not built | saved_more.py |  |
| `DatabaseCopySmall` | Copy in a database: up to date, small window | not built | saved_more.py |  |
| `DatabaseCopyDark` | Copy in a database: up to date, dark | not built | saved_more.py |  |
| `SupabaseAsleep` | Supabase asleep after a week | not built | saved_more.py |  |
| `AllowanceNearly` | Month’s free allowance nearly used | not built | saved_more.py |  |
| `ProjectWay` | A project with a way of its own | not built | saved_more.py |  |
| `HangsOnMakers` | What hangs on the makers | not built | saved_more.py |  |
| `ProjectNewHome` | This project lives with Captain now | not built | saved_more.py |  |
| `LentModelLender` | A lent model: lender side | not built | saved_more.py |  |
| `LentModelBorrower` | A lent model: borrower side | not built | saved_more.py |  |
| `ServerHomeStatus` | Home on a server: how it is | not built | saved_more.py |  |
| `ServerHomeMove` | Home on a server: moving there | not built | saved_more.py |  |
| `ServerHomeSettings` | Home on a server: its settings | not built | saved_more.py |  |
| `WalksFailedFour` | Four guided ways when a step fails | not built | saved_more.py |  |
| `ServerHomeStatusDark` | Home on a server: how it is, dark | not built | saved_more.py |  |
| `PhoneMoved` | Phone after a move: Scan once more | not built | saved_more.py |  |

## Choices of agents, permissions, the workbench, setup and imported chats

The shared “For” and “Who does it” controls are drawn only, including on earlier pages marked built. See the [list of callers](README.md#choosing-agents) and the checks in Ways of working and rules, Task 54a.

| Drawing | What it shows | State | Where | Drawn, and missing in what is built |
|---|---|---|---|---|
| `AgentsPick` | For | not built | agent_choices.py |  |
| `AgentsPickDark` | For, dark | not built | agent_choices.py |  |
| `AgentsPickSmall` | For, small window | not built | agent_choices.py |  |
| `AgentsPickWork` | Who does it | not built | agent_choices.py |  |
| `AgentsPickTeams` | Teams in the picker | not built | agent_choices.py |  |
| `TeamNewSmall` | New team over the picker | not built | agent_choices.py |  |
| `TeamSave` | Save as a team | not built | agent_choices.py |  |
| `AgentsPickTeamNew` | Back in the picker, with the new team chosen | not built | agent_choices.py |  |
| `AgentsWaiting` | Nobody is free | not built | agent_choices.py |  |
| `AgentsPickProject` | Agents in a project | not built | agent_choices.py |  |
| `AgentsPickAI` | By AI or model | not built | agent_choices.py |  |
| `AgentsPickKind` | By kind of work | not built | agent_choices.py |  |
| `AgentsExcept` | Except one agent | not built | agent_choices.py |  |
| `AgentsPickOne` | A single named agent | not built | agent_choices.py |  |
| `AgentsPickProjectWork` | Who does it · project | not built | agent_choices.py |  |
| `AgentsPickTeamsWork` | Who does it · team | not built | agent_choices.py |  |
| `AgentsPickAIWork` | Who does it · AI or model | not built | agent_choices.py |  |
| `AgentsPickKindWork` | Who does it · kind of work | not built | agent_choices.py |  |
| `AgentsExceptWork` | Who does it · exceptions | not built | agent_choices.py |  |
| `TeamChosen` | A team chosen on Rules | not built | agent_choices.py |  |
| `TeamUses` | Teams · Used in 5 places | not built | agent_choices.py |  |
| `TeamTrashUses` | Before a team goes to the Trash | not built | agent_choices.py |  |
| `TeamGone` | A choice in the Trash | not built | agent_choices.py |  |
| `CodeJoinProposal` | Review the proposed join | not built | choices_more.py |  |
| `CodeJoinOld` | The file changed again | not built | choices_more.py |  |
| `AskAnotherWay` | Refuse with a reason | not built | choices_more.py |  |
| `CodeSendResult` | Send a test result | `begun` | `/issue/:issue?view=code`, runs.tsx | Goes to the issue as a comment with a file. Not a note on a line, and no “Who does it”. |
| `CodePassedSince` | A test passed since the note | not built | choices_more.py |  |
| `CodeSendRemark` | Send a remark from the editor | not built | choices_more.py |  |
| `CodeFixOld` | A correction for an older version | not built | choices_more.py |  |
| `AgentsChange` | What agents may change | not built | choices_more.py |  |
| `AgentsChangeAll` | All permission defaults | not built | choices_more.py |  |
| `AgentsChangeProject` | A project override | not built | choices_more.py |  |
| `AgentsChangeProjectAll` | All project choices | not built | choices_more.py |  |
| `AgentsChangeAgent` | One agent’s inherited choices | not built | choices_more.py |  |
| `AgentsChangeAgentAll` | All choices for one agent | not built | choices_more.py |  |
| `MemoryAgents` | Memory and what agents know | begun | context.tsx | Memory and rule files. What agents know remains. See Memory and rule files in `SettingsChats`. |
| `ProjectImportedChats` | Which imported chats agents can search | not built | choices_more.py |  |
| `HooksClaude` | Preview the Claude Code hooks | not built | choices_more.py |  |
| `InviteAsk` | Ask about comparing the six digits | not built | choices_more.py |  |
| `TakeInvitationAsk` | Ask about joining | not built | choices_more.py |  |

## The canvas in Chats and ways started by automations · December 31

| Drawing | What it shows | State | File | Notes |
|---|---|---|---|---|
| `CanvasChats` | First visit to Talk, before choosing a chat | not built | canvas_work.py | |
| `CanvasChatPick` | The same picker over an open chat | not built | canvas_work.py | |
| `CanvasChat`, `CanvasChatDark`, `CanvasChatSmall` | Chat beside the canvas, with selection, live work and Stop | not built | canvas_work.py | |
| `CanvasComments` | Four comments, two visible, sent as one message | not built | canvas_work.py | |
| `CanvasAway` | Terminal agent away, with two ways to ask now | not built | canvas_work.py | |
| `ChatCanvasTab` | Selection in a Canvas tab beside Changes and Files | not built | canvas_work.py | |
| `ChatCanvasCard` | A canvas offered without moving the chat | not built | canvas_work.py | |
| `ChatCanvasBeside` | The offered canvas opened beside the same conversation | not built | canvas_work.py | |
| `ChatCanvas`, `ChatCanvasDark`, `ChatCanvasSmall` | A requested canvas opens beside its chat | not built | canvas_work.py | |
| `ChatCanvasHome` | Recent projects when the chat has no project or issue | not built | canvas_work.py | |
| `CanvasEdit`, `CanvasEditDark`, `CanvasEditSmall` | A selected button and the small panel for changing it | not built | canvas_work.py | |
| `CanvasWrite` | Editing a label in place | not built | canvas_work.py | |
| `CanvasSeveral` | Three selected rows with shared controls | not built | canvas_work.py | |
| `CanvasBefore` | Four edits before saving one version | not built | canvas_work.py | |
| `CanvasPlay` | Following Quiet hours with Back, Start over and Exit | not built | canvas_work.py | |
| `CanvasWidths`, `CanvasWidthsSmall` | A note at tablet width beside phone and desktop | not built | canvas_work.py | |
| `CanvasCheck` | Three findings and Ask for a fix | not built | canvas_work.py | |
| `CanvasCompare` | Two versions of alternative B and their differences | built | `/canvas/:canvas`, compare.tsx | Nobody has seen it in a window yet. A list of all versions stands below the differences, with stars. |
| `CanvasPicked` | A later change beside the picked version | built | `/canvas/:canvas`, compare.tsx | Keep leaves the pick alone and dismisses the reminder for the design shown in this pane. |
| `CanvasBuild` | One issue from the pick, its files and selected notes | built | `/canvas/:canvas`, build-this.tsx | Also shows the description, and an issue that may be the same. |
| `CanvasLook` | Spacing, shadows and the source of each value | not built | canvas_work.py | |
| `CanvasSentence` | The first sentence, a suggested name and who draws each idea | not built | canvas_work.py | |
| `CanvasQuestions` | Answer two questions before drawing | not built | canvas_work.py | |
| `AutomationWeekly`, `AutomationWeeklySmall` | The saved schedule of every Monday at 8:00 AM and the next five times | not built | automation_ways.py | |
| `AutomationTime`, `AutomationTimeDark`, `AutomationTimeSmall` | Changed to every other week, with the next five times | not built | automation_ways.py | |
| `AutomationCron`, `AutomationCronDark`, `AutomationCronSmall` | Custom cron line and five upcoming dates and times | not built | automation_ways.py | |
| `WayAsk` | An Ask an agent step with inputs, output and a bounded return | not built | automation_ways.py | |
| `WayResearch` | Research, write and check in order | not built | automation_ways.py | |
| `AutomationWay` | A schedule that starts a way, off until approved | not built | automation_ways.py | |
| `AutomationRun` | Run issue, progress, results and usage by step | not built | automation_ways.py | |
| `AutomationStarters` | Four examples with agents and limits, all off | not built | automation_ways.py | |

## Tips in chats · January 2

| Drawing | What it shows | State | File | Notes |
|---|---|---|---|---|
| `ChatTip`, `ChatTipDark`, `ChatTipSmall` | One quiet tip line above the chat message box with Show setting, Learn more and Close | built | chat_tips.py | Light, dark and 960 × 640 window. No colored box, no blinking icon, no exclamation mark. |
| `ChatTipSuggestions` | The tip line alongside suggestions above the message box | built | chat_tips.py | Shown in `.around-above` without moving the message box while writing. |
| `ChatTipsSettings` | Tips switch and Show closed tips again in Settings > Chats and memory > Around the message box | built | chat_tips.py | Fourth piece under Above the message box, on at first. |
