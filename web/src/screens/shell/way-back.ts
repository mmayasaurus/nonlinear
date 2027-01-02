import { dayAt } from '../../parts/days.ts'
import { changeName, type ChangeName } from '../../store/calls.ts'
import { nameOfChange } from '../../store/named.ts'
import { insideOf } from '../../store/ops.ts'
import type { SharedBasics } from '../../store/store.ts'
import type { Op } from '../../wire/Op.ts'
import { CLOSED } from '../waiting/sort.ts'

// What ⌘Z does after each change that this window sends. The core has the same in `undo_rules.rs`,
// and `tells.test.ts` compares them.

/** Why a change can't be taken back. */
interface NoWay {
  /** After what it is called: "A new label was added last." */
  last: string
  why: string
  /** What somebody can do instead. Nothing, as long as no page of this window can do that. */
  instead?: string
}

const isNew = (instead?: string): NoWay => ({ last: 'was added last.', why: 'You can’t undo creating it.', ...(instead !== undefined && { instead }) })
const wentOn = (instead: string): NoWay => ({ last: 'came last.', why: 'You can’t undo this change because an agent has already continued the work.', instead })
const isGone: NoWay = { last: 'came last.', why: 'You can’t undo this action.' }

/** `goes back`: the core takes it back. `passed over`: ⌘Z is no way to it, and goes on to the change
    before. A setting is set back where it was set, and the rest are calls of agents. A call that
    is missing here doesn't compile. */
export const waysBack: Readonly<Record<ChangeName, 'goes back' | 'passed over' | NoWay>> = {
  canvas_new: isNew('Move it to Trash instead.'),
  canvas_draw: 'goes back',
  canvas_undo: 'goes back',
  canvas_release: 'goes back',
  give_note: { ...isGone, why: 'You can’t undo a request once it’s sent.', instead: 'Resolve the note instead.' },
  ask_instead: { ...isGone, why: 'You can’t undo a request once it’s sent.', instead: 'Stop waiting for the screen instead.' },
  canvas_screen: 'goes back',
  canvas_picture: 'goes back',
  change_part: 'goes back',
  screen_back: 'goes back',
  canvas_back: 'goes back',
  ask_screens: { ...isGone, why: 'You can’t undo a request once it’s sent.', instead: 'Remove the empty screens from the canvas instead.' },
  ask_opinions: { ...isGone, why: 'You can’t undo a request once it’s sent.', instead: 'Resolve its notes instead.' },
  add_note: isNew('Move it to Trash instead.'),
  answer_note: { ...isGone, instead: 'Add another reply to correct it.' },
  settle_note: 'goes back',
  place_note: 'passed over',
  edit: 'goes back',
  edit_issue: 'goes back',
  relate: 'goes back',
  unrelate: 'goes back',
  not_related: 'goes back',
  stuck: 'goes back',
  submit: 'goes back',
  judge: 'goes back',
  cycle_dates: 'goes back',
  build_opinion: 'goes back',
  ask_about_idea: { ...isGone, why: 'Agents may have received the request.', instead: 'End the round instead.' },
  request_opinions: { ...isGone, why: 'Agents may have received the request.', instead: 'End the round instead.' },
  opinion: 'passed over',
  end_opinions: { ...isGone, why: 'The round has ended.', instead: 'Ask again instead.' },
  choose_summary_writer: { ...isGone, instead: 'Choose another agent before the summary arrives.' },
  ask_for_vote: { ...isGone, why: 'An agent may have heard of this vote already.', instead: 'End the vote instead.' },
  vote: { ...isGone, why: 'You can’t undo a vote.', instead: 'Vote again before it ends.' },
  end_vote: { ...isGone, why: 'The estimates were shown when this vote ended.', instead: 'Start another vote instead.' },
  review: 'goes back',
  settle_vote: 'goes back',
  save_initiative: 'goes back',
  save_automation: 'goes back',
  skip_automation: 'goes back',
  undo_automation: isGone,
  save_template: 'goes back',
  save_house_rule: 'goes back',
  save_milestone: 'goes back',
  draft_update: 'goes back',
  edit_update: 'goes back',
  discard_update: 'goes back',
  publish_update: { ...isGone, why: 'Someone may have read this update.', instead: 'Edit it on the project’s Updates tab.' },
  triage_rule: 'goes back',
  create: 'goes back',
  create_many: 'goes back',
  file_issue: 'goes back',
  note_to_issue: 'goes back',
  pick_to_issue: 'goes back',
  add_to_issue: 'goes back',
  place: 'goes back',
  move_to_team: 'goes back',
  join_labels: 'goes back',
  trash: 'goes back',
  restore_shown: 'goes back',
  put_back: 'goes back',
  call_owner: 'goes back',
  follow: 'goes back',
  view_bell: 'goes back',
  save_view: 'goes back',
  set_favorites: 'goes back',
  snooze: 'goes back',
  save_field: 'goes back',
  set_waits_for_me: 'goes back',
  set_look: 'goes back',
  rename_look: 'goes back',
  move_page: 'goes back',
  duplicate_page: 'goes back',
  rename_font: 'goes back',
  rename_crew: 'goes back',
  rename_account: 'goes back',
  move_crew: 'goes back',
  set_crew_talk: 'goes back',
  pause: 'goes back',
  go_on: 'goes back',
  undo_since: 'goes back',
  undo: 'goes back',

  set_field: 'goes back',
  react: 'passed over',
  say: { last: 'was sent last.', why: 'Someone may have read this message.', instead: 'Send a correction in the room.' },
  read_new: 'passed over',
  read_room: 'passed over',
  seen_room: 'passed over',
  list_room: 'passed over',
  comment: 'goes back',
  decide_from: isNew('Move it to Trash instead.'),
  edit_folder: { ...isGone, instead: 'Open Changes by Nonlinear in the folder to restore a version.' },
  write_docs_text: { ...isGone, instead: 'Open Changes by Nonlinear in the folder to restore a version.' },
  add_docs_folder: isNew('Move it to Trash instead.'),
  change_docs_folder: { ...isGone, instead: 'Open folder settings to change access again.' },
  new_page: 'goes back',
  answer_suggestions: { ...isGone, instead: 'Open the page’s past suggestions to undo this answer.' },
  write_page: { ...isGone, instead: 'Open Versions to restore an earlier version of this page.' },
  change_page: { ...isGone, instead: 'Open the page to change it again.' },
  check_page: { ...isGone, instead: 'Open the page to check it again.' },
  page_wrong: { ...isGone, instead: 'Check the page again to clear this note.' },
  learn: isNew('Move it to Trash instead.'),
  add_team: 'goes back',
  add_team_like: 'goes back',
  add_project: 'goes back',
  add_label_to_team: isNew('Move it to Trash instead.'),
  add_status: 'goes back',
  attach: 'goes back',
  code_run_send: 'goes back',
  attach_to_page: 'goes back',
  attach_text: { ...isGone, instead: 'Open an earlier version of the file and choose Restore as new version.' },
  save_look: isNew('Move it to Trash instead.'),
  add_font: isNew('Move it to Trash instead.'),
  add_link: 'goes back',
  resolve: isNew(),
  add_crew: isNew('Retire them instead.'),
  add_account: isNew(),

  answer: wentOn('Leave a comment if something else is right.'),
  reject_report: wentOn('Answer its question.'),
  ask_not_needed: wentOn('You can still answer it on the issue.'),
  check: wentOn('Give the issue another status instead.'),
  mark_done: wentOn('Give the issue another status instead.'),
  end_claim: wentOn('Give the issue to somebody instead.'),
  // A model may have read it, or begun to answer.
  'chat new': isNew('Move it to Trash instead.'),
  'chat lead': 'passed over',
  'chat take_offer': 'goes back',
  'chat leave_offer': 'goes back',
  'chat mac_add': isNew(),
  'chat keep_conversations': 'goes back',
  'chat bring_in': { ...isGone, instead: 'Choose “Move new copies to Trash” in the import result.' },
  'chat mac_llama': 'passed over',
  'chat say': isGone,
  'chat go_on': isGone,
  'chat refresh': isGone,
  'chat ask_again': isGone,
  remove_account: isGone,
  empty_trash: isGone,

  mark_read: 'passed over',
  set_pref: 'passed over',
  set_draft: 'passed over',
  set_second_backup_folder: 'passed over',
  count_tokens: 'passed over',
  ask_about_folders: 'passed over',
  answer_name_folder: 'passed over',
  change_hooks: 'passed over',
  'chat tune': 'passed over',
  'chat model': 'passed over',
  'chat rename': 'passed over',
  'chat branch': isNew('Move it to Trash instead.'),
  'chat chapter': 'passed over',
  'chat suggestion': 'passed over',
  'chat usual': 'passed over',
  'chat mac_change': 'passed over',
  sign_on: 'passed over',
  sign_off: 'passed over',
  claim: 'passed over',
  unclaim: 'passed over',
  handoff: 'passed over',
  prove: 'passed over',
  ask: 'passed over',
  ask_answered: 'passed over',
  done: 'passed over',
  started: 'passed over',
  merge_rules: 'goes back',
  work_repo: 'goes back',
  work_folder: 'goes back',
  goes_first: 'goes back',
  may_merge: 'goes back',
  link_pull: 'goes back',
  trust_author: 'goes back',
  same_tool: 'goes back',
  set_chat_context: 'goes back',
  issue_for_pull: 'goes back',
}

// These replies keep the item number (or no value) in ok. The store reports the
// matching history event beside it, including when a request had to be sent again.
export const eventBeside = new Set<string>(['comment', 'attach', 'code_run_send', 'attach_to_page', 'add_project', 'add_team', 'new_page', 'duplicate_page', 'add_link', 'add_status', 'settle_note', 'skip_automation'])
export function hasEventBeside(op: Op): boolean {
  if (typeof op === 'object' && 'say' in op) return typeof op.say.room === 'object' && 'issue' in op.say.room
  return eventBeside.has(changeName(op))
}

const noWay = (op: Op): NoWay | undefined => {
  if (changeName(op) === 'cycle_dates' && insideOf(op)['starts_on'] === dayAt(Date.now())) {
    return { last: 'changed last.', why: 'You can’t undo starting a cycle early.' }
  }
  const way = (waysBack as Readonly<Record<string, (typeof waysBack)[ChangeName] | undefined>>)[changeName(op)]
  return typeof way === 'object' ? way : undefined
}

/** `none`: it can't be taken back, and `saysNoWayBack` has the words. */
export function wayBack(op: Op, events?: readonly number[]): 'none' | 'goes back' | 'after answer' | undefined {
  if (hasEventBeside(op)) return 'goes back'
  // Only the reply says whether accepting a proposal ended a claim, or whether an issue was only
  // reserved, or let go for any agent. That can go back.
  if (['chat take_offer', 'end_claim'].includes(changeName(op))) return events === undefined ? 'after answer' : events.length === 0 ? 'none' : 'goes back'
  return noWay(op) ? 'none' : (waysBack as Readonly<Record<string, unknown>>)[changeName(op)] === 'goes back' ? 'goes back' : undefined
}

/** What ⌘Z says of a change that can't be taken back. */
export function saysNoWayBack(op: Op, basics: SharedBasics | undefined, calledNow?: (id: string) => string): string | undefined {
  const way = changeName(op) === 'chat take_offer' ? waysBack.end_claim : noWay(op)
  if (typeof way !== 'object') return undefined
  // Nobody went on from a notice of Nonlinear's own.
  if (insideOf(op)['answer'] === CLOSED) return 'Your last action was closing a notice. There’s nothing to undo.'
  const { last, why, instead } = way
  return [basics && `${nameOfChange(op, basics, calledNow)} ${last}`, why, instead].filter((one) => one !== undefined).join(' ')
}
