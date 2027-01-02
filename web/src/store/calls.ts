import type { PermissionSettings } from '../wire/PermissionSettings.ts'
import type { WorkStop } from '../wire/WorkStop.ts'
import type { CodeBuffer } from '../wire/CodeBuffer.ts'
import type { CodeDrafts } from '../wire/CodeDrafts.ts'
import type { CodeHits } from '../wire/CodeHits.ts'
import type { PageMap } from '../wire/PageMap.ts'
import type { FindingState } from '../wire/FindingState.ts'
import type { DocsPlace } from '../wire/DocsPlace.ts'
import type { DocsChoice } from '../wire/DocsChoice.ts'
import type { DocsRead } from '../wire/DocsRead.ts'
import type { Sidebar } from '../wire/Sidebar.ts'
import type { OwnField } from '../wire/OwnField.ts'
import type { Bell } from '../wire/Bell.ts'
import type { SavedView } from '../wire/SavedView.ts'
import type { AccountLimits } from '../wire/AccountLimits.ts'
import type { AccountRemoved } from '../wire/AccountRemoved.ts'
import type { Accounts } from '../wire/Accounts.ts'
import type { AskView } from '../wire/AskView.ts'
import type { Attached } from '../wire/Attached.ts'
import type { AttachedFile } from '../wire/AttachedFile.ts'
import type { BackedUp } from '../wire/BackedUp.ts'
import type { BackupsView } from '../wire/BackupsView.ts'
import type { Basics } from '../wire/Basics.ts'
import type { BeforeGoingBack } from '../wire/BeforeGoingBack.ts'
import type { BeforeTrash } from '../wire/BeforeTrash.ts'
import type { BrainPage } from '../wire/BrainPage.ts'
import type { CameBack } from '../wire/CameBack.ts'
import type { CanGoBack } from '../wire/CanGoBack.ts'
import type { CanvasNews } from '../wire/CanvasNews.ts'
import type { CanvasAsk } from '../wire/CanvasAsk.ts'
import type { CanvasChecked } from '../wire/CanvasChecked.ts'
import type { CanvasShown } from '../wire/CanvasShown.ts'
import type { CanvasOfChat } from '../wire/CanvasOfChat.ts'
import type { CanvasRow } from '../wire/CanvasRow.ts'
import type { CanvasView } from '../wire/CanvasView.ts'
import type { Drawn } from '../wire/Drawn.ts'
import type { StylesRead } from '../wire/StylesRead.ts'
import type { ProjectLook } from '../wire/ProjectLook.ts'
import type { ScreenSaved } from '../wire/ScreenSaved.ts'
import type { ScreenView } from '../wire/ScreenView.ts'
import type { ScreensAsked } from '../wire/ScreensAsked.ts'
import type { NoteView } from '../wire/NoteView.ts'
import type { Changes } from '../wire/Changes.ts'
import type { ChatFrom } from '../wire/ChatFrom.ts'
import type { ChatList } from '../wire/ChatList.ts'
import type { ChatOffer } from '../wire/ChatOffer.ts'
import type { OfferTaken } from '../wire/OfferTaken.ts'
import type { ChatOp } from '../wire/ChatOp.ts'
import type { ChatPage } from '../wire/ChatPage.ts'
import type { ChatSent } from '../wire/ChatSent.ts'
import type { ClaimReply } from '../wire/ClaimReply.ts'
import type { TurnFile } from '../wire/TurnFile.ts'
import type { CodeFile } from '../wire/CodeFile.ts'
import type { CodeFolder } from '../wire/CodeFolder.ts'
import type { CodeLook } from '../wire/CodeLook.ts'
import type { CommentView } from '../wire/CommentView.ts'
import type { CompanyKeys } from '../wire/CompanyKeys.ts'
import type { CrewTalkView } from '../wire/CrewTalkView.ts'
import type { CrewMember } from '../wire/CrewMember.ts'
import type { DraftView } from '../wire/DraftView.ts'
import type { Emptied } from '../wire/Emptied.ts'
import type { EngineView } from '../wire/EngineView.ts'
import type { Filed } from '../wire/Filed.ts'
import type { Fit } from '../wire/Fit.ts'
import type { GitHubNow } from '../wire/GitHubNow.ts'
import type { HistoryLine } from '../wire/HistoryLine.ts'
import type { Hit } from '../wire/Hit.ts'
import type { Finds } from '../wire/Finds.ts'
import type { HookChange } from '../wire/HookChange.ts'
import type { HookPlace } from '../wire/HookPlace.ts'
import type { InSettings } from '../wire/InSettings.ts'
import type { InboxKind } from '../wire/InboxKind.ts'
import type { InboxPage } from '../wire/InboxPage.ts'
import type { IssueRow } from '../wire/IssueRow.ts'
import type { NamedIn } from '../wire/NamedIn.ts'
import type { IssueView } from '../wire/IssueView.ts'
import type { Joining } from '../wire/Joining.ts'
import type { KeptCopies } from '../wire/KeptCopies.ts'
import type { KeyModels } from '../wire/KeyModels.ts'
import type { MacModels } from '../wire/MacModels.ts'
import type { BringPreview } from '../wire/BringPreview.ts'
import type { Brought } from '../wire/Brought.ts'
import type { KeptChats } from '../wire/KeptChats.ts'
import type { MacCatalog } from '../wire/MacCatalog.ts'
import type { MacPicked } from '../wire/MacPicked.ts'
import type { ListPreview } from '../wire/ListPreview.ts'
import type { MadeIssue } from '../wire/MadeIssue.ts'
import type { NonLink } from '../wire/NonLink.ts'
import type { LinearKey } from '../wire/LinearKey.ts'
import type { MacShows } from '../wire/MacShows.ts'
import type { MacWarning } from '../wire/MacWarning.ts'
import type { Looks as SavedLooks } from '../wire/Looks.ts'
import type { MadeLike } from '../wire/MadeLike.ts'
import type { Me } from '../wire/Me.ts'
import type { ModelView } from '../wire/ModelView.ts'
import type { MovedToTeam } from '../wire/MovedToTeam.ts'
import type { NameCounts } from '../wire/NameCounts.ts'
import type { NameFolders } from '../wire/NameFolders.ts'
import type { NextItem } from '../wire/NextItem.ts'
import type { Numbers } from '../wire/Numbers.ts'
import type { Op } from '../wire/Op.ts'
import type { Outcome } from '../wire/Outcome.ts'
import type { OwnerOp } from '../wire/OwnerOp.ts'
import type { PracticeLook } from '../wire/PracticeLook.ts'
import type { PracticeProgress } from '../wire/PracticeProgress.ts'
import type { PracticeReport } from '../wire/PracticeReport.ts'
import type { PracticeTeam } from '../wire/PracticeTeam.ts'
import type { IssuesBlock } from '../wire/IssuesBlock.ts'
import type { PageOnMap } from '../wire/PageOnMap.ts'
import type { PageFile } from '../wire/PageFile.ts'
import type { PageLine } from '../wire/PageLine.ts'
import type { PageView } from '../wire/PageView.ts'
import type { PageSuggestions } from '../wire/PageSuggestions.ts'
import type { PageVersion } from '../wire/PageVersion.ts'
import type { SuggestionsAnswered } from '../wire/SuggestionsAnswered.ts'
import type { PageCompare } from '../wire/PageCompare.ts'
import type { PageNamedIn } from '../wire/PageNamedIn.ts'
import type { ProjectFile } from '../wire/ProjectFile.ts'
import type { Wrote } from '../wire/Wrote.ts'
import type { ProjectLine } from '../wire/ProjectLine.ts'
import type { RepoChoice } from '../wire/RepoChoice.ts'
import type { Reported } from '../wire/Reported.ts'
import type { RoomId } from '../wire/RoomId.ts'
import type { SaidId } from '../wire/SaidId.ts'
import type { RoomPage } from '../wire/RoomPage.ts'
import type { RoomReading } from '../wire/RoomReading.ts'
import type { RoomView } from '../wire/RoomView.ts'
import type { Said } from '../wire/Said.ts'
import type { RowsPage } from '../wire/RowsPage.ts'
import type { RunningCount } from '../wire/RunningCount.ts'
import type { RunningNow } from '../wire/RunningNow.ts'
import type { RunningText } from '../wire/RunningText.ts'
import type { RunsOn } from '../wire/RunsOn.ts'
import type { SecondPlace } from '../wire/SecondPlace.ts'
import type { SessionFolder } from '../wire/SessionFolder.ts'
import type { Spent } from '../wire/Spent.ts'
import type { Tokens } from '../wire/Tokens.ts'
import type { Trash } from '../wire/Trash.ts'
import type { UndoAll } from '../wire/UndoAll.ts'
import type { PauseView } from '../wire/PauseView.ts'
import type { Undone } from '../wire/Undone.ts'
import type { Waiting } from '../wire/Waiting.ts'
import type { WaitingOnYou } from '../wire/WaitingOnYou.ts'
import type { WebLink } from '../wire/WebLink.ts'
import type { QuickReply } from '../wire/QuickReply.ts'
import type { WindowTabs } from '../wire/WindowTabs.ts'
import type { WindowOp } from '../wire/WindowOp.ts'
import type { WorkStats } from '../wire/WorkStats.ts'
import type { ToolInventory } from '../wire/ToolInventory.ts'

/** The name of a call: the whole of a short one, or the one key of the others. */
type Name<O> = O extends string ? O : O extends object ? keyof O : never

// What each call answers. `wire` says it only in words, so this is the one place where
// TypeScript learns it. A new call doesn't compile until it has a line here.

interface Answers extends Record<Exclude<Name<Op>, 'owner' | 'window'>, unknown> {
  ask_pause: number[]
  map: PageMap
  wait: CanvasNews
  canvas: CanvasView
  canvas_list: CanvasRow[]
  canvas_new: number
  canvas_draw: Drawn
  canvas_undo: Drawn
  canvas_release: Drawn
  canvas_screen: ScreenSaved
  canvas_html: ScreenView
  canvas_picture: Drawn
  canvas_look: ProjectLook | null
  canvas_shot: CanvasShown
  canvas_check: CanvasChecked
  notes: NoteView[]
  add_note: number
  answer_note: number
  whoami: Me
  left_out: string | null
  retired: string | null
  whose_run: string | string[] | null
  /** Only an agent's program asks this. */
  name_in_folder: NameCounts
  /** Only an agent's program asks this. */
  runs_on: RunsOn
  sign_on: string
  /** Only the companion of `non run` says this: whether it is noted. */
  runs_as: boolean
  runs: boolean
  sign_off: null
  next: NextItem[]
  cycles: import('../wire/Cycle.ts').Cycle[]
  cycles_page: import('../wire/CyclesPage.ts').CyclesPage
  roadmap: import('../wire/Roadmap.ts').Roadmap
  automations: import('../wire/Automation.ts').Automation[]
  templates: import('../wire/IssueTemplate.ts').IssueTemplate[]
  rules: import('../wire/RulesTold.ts').RulesTold
  reviews: import('../wire/ReviewPage.ts').ReviewPage
  review: number[]
  opinions: import('../wire/OpinionsPage.ts').OpinionsPage
  opinion: null
  votes: import('../wire/VotesPage.ts').VotesPage
  vote: import('../wire/VoteTaken.ts').VoteTaken
  triage: import('../wire/Triage.ts').Triage
  judge: number[]
  submit: Filed
  list: IssueView[]
  /** Each area with its number of open issues. */
  areas: [string, number][]
  projects: ProjectLine[]
  project_plan: import('../wire/ProjectPlan.ts').ProjectPlan
  draft_update: number
  edit_update: number
  folders: DocsPlace[]
  folder: DocsRead
  pages: PageLine[]
  page: PageView
  page_versions: PageVersion[]
  issues_block: IssuesBlock
  new_page: number
  write_page: Wrote
  suggestions: PageSuggestions
  answer_suggestions: SuggestionsAnswered
  check_page: null
  page_wrong: null
  mine: IssueView[]
  view: IssueView
  rooms: RoomView[]
  say: Said
  read_new: RoomReading
  read_room: RoomReading
  comments: CommentView[]
  links: WebLink[]
  file: AttachedFile
  search: Hit[]
  find: Finds
  brief: string
  claim: ClaimReply
  unclaim: null
  fields: OwnField[]
  set_field: number[]
  react: boolean
  comment: number
  handoff: null
  attach: Attached
  attach_to_page: Attached
  attach_text: Attached
  edit_folder: number
  prove: null
  check: Outcome
  ask: number
  ask_list: AskView[]
  ask_answered: AskView
  ask_not_needed: null
  stuck: null
  create: string
  create_many: string[]
  edit: number[]
  edit_issue: number[]
  relate: number[]
  unrelate: number[]
  resolve: null
  done: Outcome
  learn: number
  heard: null
  /** Only an agent's program says this. */
  run: Reported
  told: null
  repo: import('../wire/RepoView.ts').RepoView
  started: null
  to_merge: import('../wire/MergeView.ts').MergeView
}

interface OwnerAnswers extends Record<Name<OwnerOp>, unknown> {
  settle_note: null
  place_note: null
  change_part: ScreenSaved | null
  screen_back: ScreenSaved
  canvas_back: Drawn
  ask_screens: ScreensAsked
  ask_opinions: number[]
  add_team: number
  add_team_like: MadeLike
  change_page: null
  duplicate_page: number
  move_page: number[]
  add_project: number
  add_status: number
  follow: number[]
  view_bell: number[]
  save_view: [number, number[]]
  set_favorites: number[]
  snooze: number[]
  save_field: [number, number[]]
  add_label_to_team: number
  place: number[]
  move_to_team: MovedToTeam
  add_crew: number
  rename_crew: null
  answer: null
  not_related: number[]
  reject_report: null
  mark_read: number
  end_claim: null
  mark_done: Outcome
  pause: number[]
  go_on: number[]
  undo_since: UndoAll
  undo: Undone
  trash: number[]
  restore_shown: CameBack
  put_back: CameBack
  empty_trash: Emptied
  note_to_issue: Filed
  pick_to_issue: Filed
  add_to_issue: number[]
  ask_instead: number
  give_note: null
  file_issue: Filed
  join_labels: number[]
  call_owner: number[]
  cycle_dates: number[]
  build_opinion: number[]
  ask_about_idea: string
  request_opinions: number
  end_opinions: null
  choose_summary_writer: null
  ask_for_vote: number[]
  end_vote: null
  settle_vote: number[]
  save_initiative: number[]
  save_automation: import('../wire/SavedAutomation.ts').SavedAutomation
  skip_automation: null
  undo_automation: number[]
  save_template: import('../wire/SavedTemplate.ts').SavedTemplate
  save_house_rule: import('../wire/SavedHouseRule.ts').SavedHouseRule
  save_milestone: import('../wire/SavedMilestone.ts').SavedMilestone
  discard_update: number
  publish_update: number
  triage_rule: number[]
  set_waits_for_me: number[]
  set_look: number[]
  save_look: number
  rename_look: number[]
  add_font: number
  rename_font: number[]
  set_second_backup_folder: null
  back_up_now: BackedUp
  merge_rules: number[]
  work_repo: number[]
  work_folder: number[]
  may_merge: number[]
  link_pull: number[]
  trust_author: number[]
  goes_first: number[]
}

interface ChatAnswers extends Record<Name<ChatOp>, unknown> {
  models: ModelView[]
  list: ChatList
  open: ChatPage | null
  new: number
  say: ChatSent
  go_on: number | null
  refresh: null
  ask_again: number | null
  stop: null
  tune: null
  model: null
  rename: null
  usual: null
  permissions: PermissionSettings
  who_works: number[]
  mac_engines: EngineView[]
  bring_look: BringPreview | null
  bring_in: Brought
  bring_find: number[]
  bring_forget: null
  keep_conversations: number[]
  kept: KeptChats
  mac_llama: number
  mac_discover: MacCatalog
  mac_dismiss: null
  mac_models: MacModels
  mac_refresh: null
  mac_pick: MacPicked | null
  /** The number of the model, or nothing if it was the program itself. */
  mac_add: number | null
  mac_change: null
  mac_start: null
  mac_stop: null
  mac_unload: null
  mac_before: MacWarning[]
  mac_key: string
  work_pane: null
  plan: number | null
  lead: number
  offers: ChatOffer[]
  take_offer: OfferTaken
  leave_offer: number
  branch: number
  turn_file: CodeFile
  turn_files: TurnFile[]
  suggestion: null
  said_at: ChatFrom | null
  chapter: null
}

interface WindowAnswers extends Record<Name<WindowOp>, unknown> {
  company_keys: CompanyKeys
  save_company_key: number
  ask_company_key: string | null
  forget_company_key: null
  all_keys_limit: null
  key_models: KeyModels
  pick_key_model: ModelView
  chats: ChatAnswers
  decide_from: number
  find_in_rooms: [RoomId, SaidId][]
  read_styles: StylesRead
  canvas_since: CanvasView
  finish_shapes: null
  who_waits: string[]
  canvas_asks: CanvasAsk[]
  answer_canvas_ask: boolean
  point_at: null
  room_page: RoomPage
  seen_room: null
  list_room: null
  rows: RowsPage
  basics: Basics
  automation_runs: import('../wire/AutomationRun.ts').AutomationRun[]
  try_automation: import('../wire/AutomationTrial.ts').AutomationTrial
  house_rules: import('../wire/HouseRules.ts').HouseRules
  house_rule_versions: import('../wire/HouseRuleVersion.ts').HouseRuleVersion[]
  rules_of: import('../wire/RulesTold.ts').RulesTold
  bell: Bell
  saved_views: SavedView[]
  favorites: Sidebar
  snoozed: [string, number | null][]
  waiting_on_you: WaitingOnYou
  project_course: import('../wire/ProjectCourse.ts').ProjectCourse
  project_day: string[]
  project_updates: import('../wire/UpdatesPage.ts').UpdatesPage
  update_versions: import('../wire/UpdateVersion.ts').UpdateVersion[]
  named_in: NamedIn[]
  history: HistoryLine[]
  crew_talk: CrewTalkView
  set_crew_talk: number[]
  pauses: PauseView[]
  work_stop: WorkStop
  stop_all: null
  resume_all: null
  preview_undo: UndoAll
  can_go_back: CanGoBack
  history_texts: HistoryLine
  has_event: boolean
  changes_since: Changes
  brain: BrainPage
  alike: IssueRow[]
  read_list: ListPreview[]
  made_by: MadeIssue[]
  in_statuses: [number, number][]
  time_spent: Spent
  as_text: string
  in_settings: InSettings
  add_link: number
  trash: Trash
  before_trash: BeforeTrash
  waiting: Waiting
  inbox: InboxPage
  numbers: Numbers
  mac_notices: InboxKind[]
  before_join: Joining
  looks: SavedLooks
  set_pref: null
  set_draft: null
  drafts: DraftView[]
  drafts_named: DraftView[]
  crew: CrewMember[]
  work_of: CrewMember
  running: RunningNow
  running_counts: RunningCount[]
  running_text: RunningText
  stop_running: null
  accounts: Accounts
  add_account: number | null
  rename_account: number[]
  move_crew: number[]
  remove_account: AccountRemoved
  name_folders: NameFolders
  ask_about_folders: null
  answer_name_folder: null
  hooks: HookPlace[]
  hook_change: HookChange
  change_hooks: null
  show_docs_item: null
  pick_docs_folder: DocsChoice | null
  add_docs_folder: number
  change_docs_folder: number
  write_docs_text: number
  docs_changes: import('../wire/DocsChange.ts').DocsChange[]
  read_docs_folder: DocsRead
  export_pages: string | null
  page_compare: PageCompare
  page_named_in: PageNamedIn[]
  page_since: import('../wire/PageSince.ts').PageSince
  saw_page: null
  page_file: PageFile
  pages_map: PageOnMap[]
  finding: FindingState
  change_finding: null
  issues_lines: string
  far_picture: string
  text_page_links: [string, number][]
  issue_page_links: [number | null, string, number][]
  project_files: ProjectFile[]
  pick_folder: string | null
  save_as: string | null
  save_made: string | null
  cut_out: string
  canvases_of_chat: CanvasOfChat[]
  canvas_was_sent: null
  open_link: null
  open_file: null
  show_in_finder: null
  quick: QuickReply
  tabs: { window: number; layout: WindowTabs | null; broken: boolean }
  keep_tabs: null
  new_window: null
  ask_linear_key: LinearKey | null
  linear_key: LinearKey | null
  forget_linear_key: null
  practice_teams: PracticeTeam[]
  practice_start: null
  practice_choose: null
  practice_stop: null
  practice_progress: PracticeProgress | null
  // Copies made before the counts were saved have only the Markdown.
  practice_report: PracticeReport | Pick<PracticeReport, 'theirs' | 'outside'> | null
  practice_issue_url: string | null
  practice_save_report: boolean
  practice_discard: null
  practice_look: PracticeLook | null
  practice_open: null
  practice_agents: null
  practice_throw_away: null
  sign_in: null
  limits: AccountLimits[]
  refresh_limits: null
  tokens: Tokens
  session_folders: SessionFolder[]
  count_tokens: null
  work_stats: WorkStats
  non_link: NonLink
  link_non: NonLink
  at_login: boolean
  github: GitHubNow
  repos_to_choose: RepoChoice[]
  fit: Fit
  code_folders: CodeFolder[]
  code_look: CodeLook
  pull_review: import('../wire/PullReview.ts').PullReview
  review_file: CodeFile
  review_queue: import('../wire/QueueRows.ts').QueueRows
  issue_for_pull: Filed
  send_review: null
  code_file: CodeFile
  code_tree: string[]
  open_tool: null
  mac_shows: MacShows
  ask_for_notices: MacShows
  open_notice_settings: null
  look_inside: null
  kept_in_copies: KeptCopies
  show_kept_copies: null
  close_copy: null
  ask_to_go_back: null
  backups: BackupsView
  look_at_folder: SecondPlace
  show_backups: null
  show_from_before: null
  take_away_leftover: number
  before_going_back: BeforeGoingBack
  go_back: null
  keep_lately: null
  lately: string[]
  git_work: import('../wire/GitWork.ts').GitWork
  shared_work: import('../wire/SharedWork.ts').SharedWork[]
  where_it_would_start: import('../wire/StartPlace.ts').StartPlace | null
  show_folder: null
  worktrees: import('../wire/Worktree.ts').Worktree[]
  code_open: CodeBuffer
  code_save: CodeBuffer
  code_drafts: CodeDrafts
  code_draft: null
  code_find: CodeHits
  code_runs: import('../wire/CodeRuns.ts').CodeRuns
  code_run_text: import('../wire/CodeRunText.ts').CodeRunText
  code_run_pane: null
  code_run_stop: null
  code_run_last: import('../wire/CodeRunLast.ts').CodeRunLast
  code_run_send: number
  tools: ToolInventory
  same_tool: number[]
  set_chat_context: number[]
}

/** What a call answers. */
export type AnswerTo<O> = O extends { notes: { page_part: unknown } }
  ? import('../wire/NotesPart.ts').NotesPart
  : O extends { window: { docs_changes: { limit: number } } }
    ? { total: number; lines: WindowAnswers['docs_changes'] }
    : O extends { owner: infer Own }
  ? OwnerAnswers[Name<Own> & keyof OwnerAnswers]
  : O extends { window: infer Own }
    ? Own extends { chats: infer Chat }
      ? ChatAnswers[Name<Chat> & keyof ChatAnswers]
      : WindowAnswers[Name<Own> & keyof WindowAnswers]
    : Answers[Name<O> & keyof Answers]

/** What to do with a call whose answer got lost on the way.
    - `looks`: it changes nothing, so it is asked again.
    - `changes`: it is sent again as the same request. The server remembers those, and gives
      the first answer again instead of doing it twice.
    - `once`: the server doesn't remember it. A second one would open a second dialog, or make
      a second backup. So nobody sends it again by themselves. */
export type Kind = 'looks' | 'changes' | 'once'

const kinds = {
  ask_pause: 'once',
  map: 'looks',
  wait: 'looks',
  canvas: 'looks',
  canvas_list: 'looks',
  canvas_new: 'changes',
  canvas_draw: 'changes',
  canvas_undo: 'changes',
  canvas_release: 'changes',
  canvas_screen: 'changes',
  canvas_html: 'looks',
  canvas_picture: 'changes',
  canvas_look: 'looks',
  // Only agents ask for these, and a window answers.
  canvas_shot: 'once',
  canvas_check: 'once',
  notes: 'looks',
  add_note: 'changes',
  answer_note: 'changes',
  whoami: 'looks',
  left_out: 'looks',
  retired: 'looks',
  whose_run: 'looks',
  // It can ask the owner something, but never twice.
  name_in_folder: 'looks',
  runs_on: 'looks',
  sign_on: 'changes',
  runs_as: 'once',
  runs: 'once',
  sign_off: 'changes',
  next: 'looks',
  cycles: 'looks',
  cycles_page: 'looks',
  roadmap: 'looks',
  automations: 'looks',
  templates: 'looks',
  rules: 'looks',
  project_plan: 'looks',
  draft_update: 'changes',
  edit_update: 'changes',
  reviews: 'looks',
  review: 'changes',
  opinions: 'looks',
  opinion: 'changes',
  votes: 'looks',
  vote: 'changes',
  triage: 'looks',
  judge: 'changes',
  submit: 'changes',
  list: 'looks',
  areas: 'looks',
  projects: 'looks',
  folders: 'looks',
  folder: 'looks',
  pages: 'looks',
  page: 'looks',
  page_versions: 'looks',
  issues_block: 'looks',
  new_page: 'changes',
  write_page: 'changes',
  suggestions: 'looks',
  answer_suggestions: 'changes',
  check_page: 'changes',
  page_wrong: 'changes',
  mine: 'looks',
  view: 'looks',
  rooms: 'looks',
  say: 'changes',
  read_new: 'changes',
  read_room: 'changes',
  comments: 'looks',
  links: 'looks',
  file: 'looks',
  search: 'looks',
  find: 'looks',
  brief: 'looks',
  claim: 'changes',
  unclaim: 'changes',
  fields: 'looks',
  set_field: 'changes',
  react: 'changes',
  comment: 'changes',
  handoff: 'changes',
  attach: 'changes',
  attach_to_page: 'changes',
  attach_text: 'changes',
  edit_folder: 'changes',
  prove: 'changes',
  check: 'changes',
  ask: 'changes',
  ask_list: 'looks',
  ask_answered: 'changes',
  ask_not_needed: 'changes',
  stuck: 'changes',
  create: 'changes',
  create_many: 'changes',
  edit: 'changes',
  edit_issue: 'changes',
  relate: 'changes',
  unrelate: 'changes',
  resolve: 'changes',
  done: 'changes',
  learn: 'changes',
  heard: 'once',
  run: 'once',
  told: 'once',
  repo: 'looks',
  started: 'changes',
  to_merge: 'looks',
} as const satisfies Record<Exclude<Name<Op>, 'owner' | 'window'>, Kind>

const ownerKinds = {
  settle_note: 'changes',
  place_note: 'changes',
  change_part: 'changes',
  screen_back: 'changes',
  canvas_back: 'changes',
  ask_screens: 'changes',
  ask_opinions: 'changes',
  add_team: 'changes',
  add_team_like: 'changes',
  change_page: 'changes',
  duplicate_page: 'changes',
  move_page: 'changes',
  add_project: 'changes',
  add_status: 'changes',
  follow: 'changes',
  view_bell: 'changes',
  save_view: 'changes',
  set_favorites: 'changes',
  snooze: 'changes',
  save_field: 'changes',
  add_label_to_team: 'changes',
  place: 'changes',
  move_to_team: 'changes',
  add_crew: 'changes',
  rename_crew: 'changes',
  answer: 'changes',
  not_related: 'changes',
  reject_report: 'changes',
  mark_read: 'changes',
  end_claim: 'changes',
  mark_done: 'changes',
  pause: 'changes',
  go_on: 'changes',
  undo_since: 'changes',
  undo: 'changes',
  trash: 'changes',
  restore_shown: 'changes',
  put_back: 'changes',
  empty_trash: 'changes',
  join_labels: 'changes',
  file_issue: 'changes',
  note_to_issue: 'changes',
  pick_to_issue: 'changes',
  add_to_issue: 'changes',
  ask_instead: 'changes',
  give_note: 'changes',
  call_owner: 'changes',
  cycle_dates: 'changes',
  build_opinion: 'changes',
  ask_about_idea: 'changes',
  request_opinions: 'changes',
  end_opinions: 'changes',
  choose_summary_writer: 'changes',
  ask_for_vote: 'changes',
  end_vote: 'changes',
  settle_vote: 'changes',
  save_initiative: 'changes',
  save_automation: 'changes',
  skip_automation: 'changes',
  undo_automation: 'changes',
  save_template: 'changes',
  save_house_rule: 'changes',
  save_milestone: 'changes',
  discard_update: 'changes',
  publish_update: 'changes',
  triage_rule: 'changes',
  set_waits_for_me: 'changes',
  set_look: 'changes',
  save_look: 'changes',
  rename_look: 'changes',
  add_font: 'changes',
  rename_font: 'changes',
  set_second_backup_folder: 'changes',
  back_up_now: 'once',
  merge_rules: 'changes',
  work_repo: 'changes',
  work_folder: 'changes',
  may_merge: 'changes',
  link_pull: 'changes',
  trust_author: 'changes',
  goes_first: 'changes',
} as const satisfies Record<Name<OwnerOp>, Kind>

const windowKinds = {
  company_keys: 'looks',
  save_company_key: 'once',
  ask_company_key: 'once',
  forget_company_key: 'once',
  all_keys_limit: 'once',
  key_models: 'looks',
  pick_key_model: 'once',
  chats: {
    models: 'looks',
    list: 'looks',
    open: 'looks',
    new: 'changes',
    say: 'changes',
    go_on: 'changes',
    refresh: 'changes',
    ask_again: 'changes',
    // A second stop could end the next answer.
    stop: 'once',
    tune: 'changes',
    model: 'changes',
    rename: 'changes',
    usual: 'changes',
    permissions: 'looks',
    who_works: 'looks',
    mac_engines: 'looks',
    bring_look: 'once',
    bring_in: 'changes',
    bring_find: 'once',
    bring_forget: 'once',
    keep_conversations: 'changes',
    kept: 'looks',
    mac_llama: 'changes',
    mac_discover: 'once',
    mac_dismiss: 'once',
    mac_models: 'looks',
    mac_refresh: 'looks',
    // It opens a window of the Mac.
    mac_pick: 'once',
    mac_add: 'changes',
    mac_change: 'changes',
    // A second one could start again what was stopped meanwhile, or stop what was started.
    mac_start: 'once',
    mac_stop: 'once',
    mac_unload: 'once',
    mac_before: 'looks',
    mac_key: 'looks',
    work_pane: 'once',
    plan: 'looks',
    lead: 'changes',
    offers: 'looks',
    take_offer: 'changes',
    leave_offer: 'changes',
    branch: 'changes',
    turn_file: 'looks',
    turn_files: 'looks',
    suggestion: 'changes',
    said_at: 'looks',
    chapter: 'changes',
  },
  decide_from: 'changes',
  find_in_rooms: 'looks',
  read_styles: 'looks',
  canvas_since: 'looks',
  finish_shapes: 'once',
  who_waits: 'looks',
  canvas_asks: 'looks',
  answer_canvas_ask: 'once',
  point_at: 'once',
  room_page: 'looks',
  seen_room: 'changes',
  list_room: 'changes',
  rows: 'looks',
  basics: 'looks',
  automation_runs: 'looks',
  try_automation: 'looks',
  house_rules: 'looks',
  house_rule_versions: 'looks',
  rules_of: 'looks',
  bell: 'looks',
  saved_views: 'looks',
  favorites: 'looks',
  snoozed: 'looks',
  waiting_on_you: 'looks',
  project_course: 'looks',
  project_day: 'looks',
  project_updates: 'looks',
  update_versions: 'looks',
  named_in: 'looks',
  history: 'looks',
  crew_talk: 'looks',
  set_crew_talk: 'changes',
  pauses: 'looks',
  work_stop: 'looks',
  stop_all: 'once',
  resume_all: 'once',
  preview_undo: 'looks',
  can_go_back: 'looks',
  history_texts: 'looks',
  has_event: 'looks',
  changes_since: 'looks',
  brain: 'looks',
  alike: 'looks',
  read_list: 'looks',
  made_by: 'looks',
  in_statuses: 'looks',
  time_spent: 'looks',
  as_text: 'looks',
  in_settings: 'looks',
  add_link: 'changes',
  trash: 'looks',
  before_trash: 'looks',
  waiting: 'looks',
  inbox: 'looks',
  numbers: 'looks',
  mac_notices: 'looks',
  before_join: 'looks',
  looks: 'looks',
  set_pref: 'changes',
  set_draft: 'changes',
  drafts: 'looks',
  drafts_named: 'looks',
  crew: 'looks',
  work_of: 'looks',
  running: 'looks',
  running_counts: 'looks',
  running_text: 'looks',
  stop_running: 'once',
  accounts: 'looks',
  add_account: 'changes',
  rename_account: 'changes',
  move_crew: 'changes',
  remove_account: 'changes',
  name_folders: 'looks',
  ask_about_folders: 'changes',
  answer_name_folder: 'changes',
  hooks: 'looks',
  hook_change: 'looks',
  // A second one finds the lines as they should be, and that counts as done.
  change_hooks: 'changes',
  show_docs_item: 'once',
  pick_docs_folder: 'once',
  add_docs_folder: 'changes',
  change_docs_folder: 'changes',
  write_docs_text: 'changes',
  docs_changes: 'looks',
  read_docs_folder: 'once',
  export_pages: 'once',
  page_compare: 'looks',
  page_named_in: 'looks',
  page_since: 'looks',
  // What wasn't noted stays marked, and is noted the next time.
  saw_page: 'once',
  page_file: 'looks',
  pages_map: 'looks',
  finding: 'looks',
  change_finding: 'once',
  issues_lines: 'looks',
  far_picture: 'once',
  text_page_links: 'looks',
  issue_page_links: 'looks',
  project_files: 'looks',
  pick_folder: 'once',
  save_as: 'once',
  save_made: 'once',
  // The same picture gives the same again, and nothing is changed by it.
  cut_out: 'once',
  canvases_of_chat: 'looks',
  canvas_was_sent: 'once',
  open_link: 'once',
  open_file: 'once',
  show_in_finder: 'once',
  quick: 'once',
  tabs: 'looks',
  keep_tabs: 'once',
  new_window: 'once',
  ask_linear_key: 'once',
  linear_key: 'looks',
  forget_linear_key: 'once',
  practice_teams: 'looks',
  practice_start: 'once',
  practice_choose: 'once',
  practice_stop: 'once',
  practice_progress: 'looks',
  practice_report: 'looks',
  practice_issue_url: 'looks',
  practice_save_report: 'once',
  practice_discard: 'once',
  practice_look: 'looks',
  practice_open: 'once',
  practice_agents: 'once',
  practice_throw_away: 'once',
  sign_in: 'once',
  limits: 'looks',
  refresh_limits: 'once',
  tokens: 'looks',
  session_folders: 'looks',
  count_tokens: 'changes',
  work_stats: 'looks',
  non_link: 'looks',
  link_non: 'once',
  at_login: 'once',
  github: 'looks',
  repos_to_choose: 'looks',
  fit: 'looks',
  code_folders: 'looks',
  code_look: 'looks',
  pull_review: 'looks',
  review_file: 'looks',
  review_queue: 'looks',
  issue_for_pull: 'changes',
  send_review: 'once',
  code_file: 'looks',
  code_tree: 'looks',
  open_tool: 'once',
  mac_shows: 'looks',
  // The Mac asks the owner, and opens its settings: a second one would do that twice.
  ask_for_notices: 'once',
  open_notice_settings: 'once',
  look_inside: 'once',
  kept_in_copies: 'looks',
  show_kept_copies: 'once',
  close_copy: 'once',
  ask_to_go_back: 'once',
  backups: 'looks',
  look_at_folder: 'looks',
  show_backups: 'once',
  show_from_before: 'once',
  take_away_leftover: 'once',
  before_going_back: 'looks',
  go_back: 'once',
  keep_lately: 'once',
  lately: 'looks',
  git_work: 'looks',
  shared_work: 'looks',
  where_it_would_start: 'looks',
  show_folder: 'once',
  worktrees: 'looks',
  code_open: 'looks',
  code_save: 'once',
  code_drafts: 'looks',
  code_draft: 'once',
  code_find: 'looks',
  code_runs: 'looks',
  code_run_text: 'looks',
  code_run_pane: 'once',
  code_run_stop: 'once',
  code_run_last: 'once',
  code_run_send: 'changes',
  tools: 'looks',
  same_tool: 'changes',
  set_chat_context: 'changes',
} as const satisfies {
  [K in Name<WindowOp>]: K extends 'chats' ? Record<Name<ChatOp>, Kind> : Kind
}

type Changing<Table> = { [K in keyof Table]: Table[K] extends 'changes' ? K : never }[keyof Table]
/** Every call that changes something, by the name that `changeName` gives it. */
export type ChangeName = Changing<typeof kinds> | Changing<typeof ownerKinds> | Changing<typeof windowKinds> | `chat ${Changing<typeof windowKinds.chats>}`

type Looks<O, Table> = O extends unknown ? Table[Name<O> & keyof Table] extends 'looks' ? O : never : never
export type Look = Looks<Exclude<Op, { owner: OwnerOp } | { window: WindowOp }>, typeof kinds>
  | { window: Looks<WindowOp, typeof windowKinds> }
  | { window: { chats: Looks<ChatOp, typeof windowKinds.chats> } }

/** Those that only the owner can finish, in a dialog of the Mac. They take as long as that. */
const dialogs: ReadonlySet<string> = new Set<Name<WindowOp> | Name<ChatOp>>([
  'show_docs_item', 'pick_docs_folder', 'code_save', 'send_review', 'write_docs_text', 'bring_look',
  'ask_company_key', 'forget_company_key', 'ask_linear_key', 'export_pages', 'open_tool', 'pick_folder', 'save_as', 'save_made', 'practice_save_report', 'mac_pick', 'mac_discover', 'mac_unload', 'link_non', 'work_pane', 'code_run_pane',
])

/** Those that may need several minutes to answer. */
const longOnes: ReadonlySet<string> = new Set<Name<WindowOp>>(['look_inside', 'go_back', 'pull_review', 'review_file'])

/** Those for which the server asks somebody else first: another program, GitHub, the Mac, or a
    disk that may be slow. That can take minutes. */
const askOthers: ReadonlySet<string> = new Set<Name<WindowOp> | Name<ChatOp> | Name<OwnerOp>>([
  'ask_company_key', 'forget_company_key', 'key_models', 'save_company_key', 'all_keys_limit',
  'far_picture', 'cut_out', 'ask_linear_key', 'linear_key', 'forget_linear_key',
  'practice_teams', 'practice_start', 'practice_choose', 'practice_stop', 'practice_progress', 'practice_report',
  'practice_save_report', 'practice_discard', 'practice_issue_url',
  'practice_look', 'practice_open', 'practice_agents', 'practice_throw_away',
  'models', 'mac_models', 'mac_engines', 'mac_before', 'non_link', 'link_non', 'show_kept_copies',
  'show_docs_item', 'pick_docs_folder', 'add_docs_folder', 'change_docs_folder', 'read_docs_folder', 'write_docs_text', 'bring_in', 'bring_find',
  'pull_review', 'review_file', 'send_review',
  'code_look', 'code_file', 'code_tree', 'open_tool', 'code_open', 'code_save', 'code_find', 'code_runs', 'code_run_pane',
  'quick', 'running_text', 'stop_running',
  'accounts', 'github', 'repos_to_choose', 'fit', 'mac_shows', 'backups', 'look_at_folder', 'before_going_back', 'kept_in_copies',
  'worktrees', 'show_folder', 'where_it_would_start', 'work_folder',
  'tools',
  'docs_changes',
])

function nameOf(op: object | string): string {
  return typeof op === 'string' ? op : (Object.keys(op)[0] ?? '')
}

/** The name of a call, without what is in it: `edit`, `place`, `set_pref`. */
export function callName(op: Op): string {
  if (typeof op === 'object' && 'owner' in op) return nameOf(op.owner)
  if (typeof op === 'object' && 'window' in op) return nameOf(op.window)
  return nameOf(op)
}

/** The same, but one about a chat says which: "chat new". */
export function changeName(op: Op): string {
  const chat = chatOf(op)
  return chat === undefined ? callName(op) : `chat ${nameOf(chat)}`
}

function chatOf(op: Op): ChatOp | undefined {
  if (typeof op === 'object' && 'window' in op && typeof op.window === 'object' && 'chats' in op.window) {
    return op.window.chats
  }
  return undefined
}

function chatName(op: Op): Name<ChatOp> | undefined {
  const chat = chatOf(op)
  return chat === undefined ? undefined : nameOf(chat) as Name<ChatOp>
}

export function kindOf(op: Op): Kind {
  const choice = chatOf(op)
  if (typeof choice === 'object' && 'model' in choice && choice.model.work !== undefined) return 'once'

  const chat = chatName(op)
  if (chat !== undefined) return windowKinds.chats[chat]
  const name = callName(op)
  const of: Partial<Record<string, Kind | typeof windowKinds.chats>> =
    typeof op === 'object' && 'owner' in op
      ? ownerKinds
      : typeof op === 'object' && 'window' in op
        ? windowKinds
        : kinds
  const kind = of[name]
  return typeof kind === 'string' ? kind : 'once'
}

/** Nothing else that a window loads may wait for this one. */
/** Notes on code are looked for in their files, and git is asked. Those of a canvas aren't. */
function readsCode(op: Op): boolean {
  if (typeof op !== 'object') return false
  if ('notes' in op) return typeof op.notes === 'object' && !('canvas' in op.notes)
  return 'add_note' in op ? 'lines' in op.add_note.pin : 'owner' in op && typeof op.owner === 'object' && 'place_note' in op.owner && 'issue' in op.owner.place_note.at
}

export function asksOthers(op: Op): boolean {
  return readsCode(op) || callName(op) === 'ask_pause' || callName(op) === 'find' || askOthers.has(chatName(op) ?? callName(op))
}

/** Its answer can take minutes, and the server is at work on it all that time. */
export const takesMinutes = (op: Op): boolean => longOnes.has(callName(op))

export function dialogFor(op: Op): 'always' | 'maybe' | undefined {
  const chats = chatOf(op)
  const name = chats === undefined ? callName(op) : nameOf(chats)
  if (typeof chats === 'object') {
    if ('model' in chats && chats.model.work !== undefined) return 'maybe'
    if ('bring_look' in chats) {
      if (chats.bring_look.more !== undefined) return undefined
      if (chats.bring_look.words !== null) return undefined
    }
    if ('mac_discover' in chats && chats.mac_discover.more) return undefined
  }
  if (dialogs.has(name)) return 'always'
  if (name === 'set_chat_context' || name === 'undo') return 'maybe'
  if (name === 'add_docs_folder' || name === 'change_docs_folder' || name === 'save_company_key' || name === 'all_keys_limit') return 'maybe'
  if (typeof chats !== 'object') return undefined
  // Only the server knows what a pick stands for and what a new start would open
  // that wasn't already allowed. Give it longer, but a lost reply must still time out.
  if ('mac_add' in chats) return 'maybe'
  if ('mac_change' in chats) {
    const { change } = chats.mac_change
    if ('start' in change && Object.keys(change.start).length > 0) return 'maybe'
  }
  return undefined
}
