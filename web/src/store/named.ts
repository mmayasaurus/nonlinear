import { priorityName } from '../icons/marks.tsx'
import { dayInWords, isDay } from '../parts/ago.tsx'
import { weekdayName } from '../screens/planning/words.ts'
import { scaleName } from '../screens/estimates/scale.ts'
import type { CycleSettings } from '../wire/CycleSettings.ts'
import type { Estimates } from '../wire/Estimates.ts'
import type { CanvasPick } from '../wire/CanvasPick.ts'
import { lookPref } from '../theme/look.ts'
import type { Reviewers } from '../wire/Reviewers.ts'
import type { Field } from '../wire/Field.ts'
import type { Op } from '../wire/Op.ts'
import type { What } from '../wire/What.ts'
import type { JsonValue } from '../wire/serde_json/JsonValue.ts'
import { callName, changeName } from './calls.ts'
import { changesOf, draftPlace, insideOf, isDraftKey, prefOf, statusNumber } from './ops.ts'
import type { SharedBasics } from './seen.ts'
import { reviewsName } from './review-numbers.ts'
import { asLine, lineInWords } from './who-checks.ts'

// A change in words, for whoever has to decide about one that isn't saved.

const fields: Record<Field, string> = {
  title: 'title',
  description: 'description',
  type: 'type',
  area: 'area',
  status: 'status',
  priority: 'priority',
  cycle: 'cycle',
  cycles: 'cycle settings',
  estimate: 'estimate',
  estimates: 'setting for estimates',
  reviewers: 'reviewers before pull requests',
  due_on: 'due date',
  project: 'project',
  milestone: 'milestone',
  waits_for: 'dependencies',
  parent: 'parent issue',
  proof_level: 'level of proof',
  touches: 'list of affected files',
  owners: 'list of owners',
  labels: 'list of labels',
  done_means: 'requirements under “Done means”',
  order: 'place in its column',
  flagged: 'flag',
  not_stuck: 'stuck mark',
  name: 'name',
  goal: 'goal',
  // With quotes, because it is no style: eslint.config.js looks for those.
  'color': 'color',
  lead: 'lead',
  own: 'custom fields',
  starts_on: 'start date',
  health: 'health',
  agreement: 'text “How to work here”',
  orchestrator: 'orchestrator',
  shown_name: 'name that is shown',
  orchestrator_face: 'orchestrator’s face',
  orchestrator_model: 'orchestrator’s model',
  orchestrator_tuning: 'orchestrator’s model settings',
  state: 'state',
  proof_rules: 'rules for proof',
  who_checks: 'choice of who checks',
  repos: 'list of repositories',
  related_by_name: 'setting for issues named in text',
  hidden: 'hidden status',
  position: 'place in the list',
  group: 'group',
  pick_one: 'rule for one label at most',
  portrait: 'portrait',
  family: 'family',
  strengths: 'strengths',
  account: 'account',
  teams: 'list of teams',
  text: 'text',
  checked_by: 'last check',
  check_again_on: 'day of the next check',
  picked: 'picked design',
  links: 'links of the canvas',
  look: 'look',
  body: 'text',
}
export const nameOfField = (field: Field): string => fields[field]
/** What a text in a call was written into, by its key there. */
export const nameOfKey = (key: string): string => (Object.hasOwn(fields, key) ? nameOfField(key as Field) : key.replaceAll('_', ' '))

type Named = Pick<SharedBasics, 'teams' | 'projects' | 'labels' | 'crew' | 'retired'>
/** `calledNow` of the store: an issue can have another ID by now than when it was changed. */
type CalledNow = (id: string) => string
const asItWas: CalledNow = (id) => id

function nameOfThing(what: What, { teams, projects, labels, crew }: Named, calledNow: CalledNow): string {
  if ('issue' in what) return calledNow(what.issue)
  if ('project' in what) return projects.find(({ id }) => id === what.project)?.name ?? 'a project'
  if ('team' in what) return teams.find(({ prefix }) => prefix === what.team)?.name ?? what.team
  if ('status' in what) return nameOfStatus(what.status, teams) ?? 'a status'
  if ('label' in what) return labels.find(({ id }) => id === what.label)?.name ?? 'a label'
  if ('crew' in what) return crew.find(({ id }) => id === what.crew)?.name ?? 'a crew member'
  if ('canvas' in what) return `Canvas ${String(what.canvas)}`
  return 'fact' in what ? 'a line of the shared brain' : 'a comment'
}

/** Retiring somebody, or bringing them back. Nothing if it is about anything else. */
function nameOfRetiring(op: Op, { crew, retired }: Named): string | undefined {
  if (typeof op !== 'object' || !('owner' in op) || typeof op.owner !== 'object') return undefined
  const goes = 'trash' in op.owner ? op.owner.trash : undefined
  const [one, ...more] = goes ?? ('put_back' in op.owner ? op.owner.put_back : [])
  if (one?.kind !== 'crew' || more.length > 0) return undefined
  const name = [...crew, ...retired].find(({ id }) => String(id) === one.id)?.name ?? 'a crew member'
  return goes ? `Retiring ${name}` : `Reactivating ${name}`
}

const nameOfStatus = (status: number, teams: Named['teams']) =>
  teams.flatMap(({ statuses }) => statuses).find(({ id }) => id === status)?.name

/** The rest, by the name of the call. `id` is the issue that it names. */
const calls: Record<string, (id: string) => string> = {
  set_field: (id) => `A field on ${id}`,
  react: (id) => `A reaction on ${id}`,
  decide_from: () => 'A decision from a room',
  say: () => 'A message in Rooms',
  seen_room: () => 'Mark messages as read',
  list_room: () => 'Change the list of issue rooms',
  comment: (id) => `A comment on ${id}`,
  submit: () => 'A new issue',
  judge: () => 'A Triage decision',
  save_initiative: () => 'An initiative',
  cycle_dates: () => 'Cycle dates',
  build_opinion: () => 'A plan from the opinions',
  ask_about_idea: () => 'A request for opinions',
  request_opinions: () => 'A request for opinions',
  opinion: () => 'An opinion or summary',
  end_opinions: () => 'The end of an opinion round',
  choose_summary_writer: () => 'Choosing who writes the summary',
  ask_for_vote: () => 'A vote on an estimate',
  review: (id) => `Review of ${id}`,
  vote: (id) => `Your vote on ${id}`,
  end_vote: () => 'The end of a vote',
  settle_vote: () => 'Dismissing vote results',
  save_automation: () => 'An automation',
  skip_automation: () => 'Skipping a scheduled issue',
  undo_automation: () => 'Undoing automation runs',
  save_template: () => 'An issue template',
  save_house_rule: () => 'A rule',
  save_milestone: () => 'A milestone',
  edit_update: () => 'A project update',
  draft_update: () => 'A project update draft',
  discard_update: () => 'Discard project update draft',
  publish_update: () => 'A project update',
  triage_rule: () => 'Triage settings',
  create: () => 'A new issue',
  create_many: () => 'New issues',
  file_issue: () => 'A new issue',
  join_labels: () => 'Merging labels',
  empty_trash: () => 'Emptying Trash',
  call_owner: () => 'Your name',
  pause: () => 'Pausing new work',
  go_on: () => 'Resuming new work',
  undo_since: () => 'Undoing an agent’s changes',
  set_waits_for_me: () => 'The limit on new work',
  save_look: () => 'A look of your own',
  rename_look: () => 'The name of a look',
  add_font: () => 'A font of your own',
  rename_font: () => 'The name of a font',
  handoff: (id) => `A handoff for ${id}`,
  attach: (id) => `A file for ${id}`,
  attach_to_page: () => 'A file for a page',
  prove: (id) => `The proof for ${id}`,
  check: (id) => `The check of ${id}`,
  ask: (id) => `A question about ${id}`,
  stuck: (id) => `Stuck flag on ${id}`,
  resolve: (id) => `What was found out about ${id}`,
  add_docs_folder: () => 'A new folder in Docs',
  change_docs_folder: () => 'Folder settings',
  write_docs_text: () => 'A file edit on your Mac',
  attach_text: () => 'A file edit on an issue',
  edit_folder: () => 'A file edit in a shared folder',
  new_page: () => 'A new page',
  write_page: () => 'A page edit or suggestion',
  answer_suggestions: () => 'An answer to a suggestion',
  code_draft: (id) => `A code draft for ${id}`,
  check_page: () => 'A page check',
  page_wrong: () => 'A note about a page',
  change_page: () => 'A change to a page',
  duplicate_page: () => 'A copy of a page',
  move_page: () => 'A page’s place',
  canvas_new: () => 'A new canvas',
  canvas_draw: () => 'A drawing change',
  canvas_release: () => 'Stopping a screen request',
  give_note: () => 'Who a note is for',
  ask_instead: () => 'A request for a screen',
  canvas_undo: () => 'Undo a drawing change',
  canvas_screen: () => 'A screen on a canvas',
  canvas_picture: () => 'A picture on a canvas',
  change_part: () => 'A change to a screen',
  screen_back: () => 'Going back to an older version',
  canvas_back: () => 'Restoring an earlier canvas',
  ask_screens: () => 'A request for versions',
  ask_opinions: () => 'A request for opinions',
  add_note: () => 'A new note',
  answer_note: () => 'A reply to a note',
  settle_note: () => 'A note’s status',
  place_note: () => 'Where a note belongs',
  note_to_issue: () => 'A new issue',
  pick_to_issue: () => 'A new issue',
  add_to_issue: () => 'What you added to an issue',
  learn: () => 'A new line of the shared brain',
  add_team: () => 'A new team',
  add_team_like: () => 'A new team',
  add_project: () => 'A new project',
  add_status: () => 'A new status',
  add_link: (id) => `A web link on ${id}`,
  code_run_send: (id) => `Command output on ${id}`,
  restore_shown: () => 'Restoring items from Trash',
  follow: () => 'Notifications',
  view_bell: () => 'Saved view notifications',
  save_view: () => 'Saved view',
  set_favorites: () => 'Sidebar pins',
  snooze: () => 'Snooze an issue',
  save_field: () => 'Save a field',
  add_label_to_team: () => 'A new label',
  add_crew: () => 'A new crew member',
  add_account: () => 'A new account',
  save_company_key: () => 'Saving an API key',
  ask_company_key: () => 'Entering an API key',
  forget_company_key: () => 'Removing an API key',
  all_keys_limit: () => 'The monthly limit for all API keys',
  pick_key_model: () => 'Choosing a model for an API key',
  rename_crew: () => 'A new name for a crew member',
  'chat bring_in': () => 'Bringing in conversations',
  'chat keep_conversations': () => 'A change to how long conversations stay',
  'chat new': () => 'A new chat',
  'chat lead': () => 'The project’s chat',
  'chat take_offer': () => 'Accepting a proposal',
  'chat leave_offer': () => 'Declining a proposal',
  'chat say': () => 'What you said in a chat',
  'chat go_on': () => 'Letting a model go on',
  'chat refresh': () => 'Refreshing context',
  'chat ask_again': () => 'Asking a model again',
  'chat mac_add': () => 'A new model of your own',
  'chat mac_change': () => 'A change to a model of your own',
  remove_account: () => 'Removing an account',
  end_claim: (id) => `The end of the work on ${id}`,
  mark_done: (id) => `The word that ${id} is done`,
  set_second_backup_folder: () => 'Second backup folder',
  answer_name_folder: () => 'Your answer about a name in a folder',
  ask_about_folders: () => 'Whether you are asked about new folders',
  count_tokens: () => 'Whether tokens are counted',
  merge_rules: () => 'The team’s merge rules',
  work_repo: () => 'Repository settings',
  goes_first: () => 'Who goes first',
  work_folder: () => 'Repository folders',
  may_merge: () => 'Permission to merge a pull request',
  link_pull: (id) => `A pull request link on ${id}`,
  trust_author: () => 'People you trust on GitHub',
  same_tool: () => 'How your tools are grouped',
  set_chat_context: () => 'Chat settings',
}

/** The parts of a new issue that isn't filed yet, by the names of their drafts. */
const ofNew: Partial<Record<string, string>> = {
  title: 'the title of a new issue',
  description: 'the description of a new issue',
  done_means: 'requirements for a new issue',
  picks: 'what you picked for a new issue',
}

/** What a change is about, as a sentence begins: "The priority of TST-14". */
export function nameOfChange(op: Op, basics: Named, calledNow = asItWas): string {
  const pref = prefOf(op)
  if (pref) {
    if (pref.key === lookPref) return 'How Nonlinear looks'
    if (!isDraftKey(pref.key)) return 'One of your settings'
    const { about, name } = draftPlace(pref.key)
    const what = about.startsWith('new-') && ofNew[name] !== undefined ? ofNew[name] : /^[A-Z][A-Z0-9]*-\d+$/.test(about) ? `what you began to write for ${calledNow(about)}` : 'what you began to write'
    return pref.value === null ? `Putting away ${what}` : begin(what)
  }
  const changes = changesOf(op)
  if (changes.length > 0) {
    const things = [...new Set(changes.map(({ what }) => JSON.stringify(what)))]
    const names = [...new Set(changes.map(({ change }) => `the ${nameOfField(change.field)}`))]
    const [first] = changes
    const all = first && things.length === 1 ? nameOfThing(first.what, basics, calledNow) : `${String(things.length)} ${kindOfThings(changes)}`
    if (names.length === 1 || (names.length === 2 && things.length === 1)) return begin(`${names.join(' and ')} of ${all}`)
    return things.length === 1 ? `${String(names.length)} changes to ${all}` : `Changes to ${all}`
  }
  const retiring = nameOfRetiring(op, basics)
  if (retiring !== undefined) return retiring
  const name = callName(op)
  const { id: number, issue, team, ask, from, to, line, does } = insideOf(op)
  if (typeof from === 'string' && typeof to === 'string') {
    if (name === 'relate') return `Linking ${calledNow(from)} and ${calledNow(to)}`
    if (name === 'not_related') return `Removing the link from ${calledNow(to)} to ${calledNow(from)}`
    if (name === 'unrelate') return `Removing the link between ${calledNow(from)} and ${calledNow(to)}`
  }
  if (name === 'change_hooks') return does === 'add' ? 'Enabling activity updates' : 'Removing activity updates'
  if (name === 'prove' && typeof number === 'string' && typeof line === 'number') return `Proof for requirement ${String(line)} of ${calledNow(number)}`
  if (name === 'answer' && typeof ask === 'number') return `Your answer to question ${String(ask)}`
  if (name === 'reject_report' && typeof ask === 'number') return `Disputing the relayed answer to question ${String(ask)}`
  if (name === 'move_to_team' && typeof team === 'string') return `The move to ${team}`
  const issued = [number, issue].find((one) => typeof one === 'string')
  const id = issued === undefined ? undefined : calledNow(issued)
  const key = changeName(op)
  const say = Object.hasOwn(calls, key) ? calls[key] : undefined
  return say?.(id ?? 'an issue') ?? (id === undefined ? 'A change' : `A change to ${id}`)
}

const kindOfThings = (changes: readonly { what: What }[]) => (changes.every(({ what }) => 'issue' in what) ? 'issues' : 'things')
const begin = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** A short value as a person calls it. Nothing if that takes more than a word. */
export function nameOfValue(field: Field, value: JsonValue, { teams, projects, crew, retired }: Named, today: string): string | undefined {
  if (field === 'status') {
    const status = statusNumber(value)
    if (typeof status === 'number') return nameOfStatus(status, teams)
  }
  if (field === 'cycles') {
    if (value === null) return 'off'
    const { weeks, weekday, ahead, carry } = value as CycleSettings
    return `${weeks === 1 ? '1 week' : `${String(weeks)} weeks`}, starting ${weekdayName(weekday)}, ${String(ahead)} ahead, ${carry ? 'move' : 'leave'} unfinished issues`
  }
  if (field === 'estimates') return scaleName(value as unknown as Estimates)
  if (field === 'reviewers') {
    if (!value) return 'off'
    const nameOf = (project: number) => projects.find(({ id }) => id === project)?.name ?? `Project ${String(project)}`
    const { rules, numbers = [] } = value as Reviewers
    const exceptions = numbers.map(({ project, type, count }) =>
      `${type === null ? '' : project === null ? type : `${type} in `}${project === null ? '' : nameOf(project)} · ${reviewsName(count)}`)
    return [...rules.map(({ project, count, on, order, take_next }) => {
      const where = project === null ? 'Whole team' : nameOf(project)
      const names = order.map((who) => 'agent' in who ? [...crew, ...retired].find(({ id }) => id === who.agent)?.name ?? 'Removed agent'
        : 'model' in who ? who.model.name : who.account.id === null ? 'Usual account' : `Account ${String(who.account.id)}`)
      return on ? [where, reviewsName(count), ...names, take_next ? 'Ask the next reviewer' : 'Wait for the selected reviewer'].join(' · ') : `${where} · off`
    }), ...exceptions].join(' / ')
  }
  if (field === 'who_checks') {
    const line = asLine(value)
    return line && lineInWords(line, new Map(projects.map(({ id, name }) => [id, name])))
  }
  if (field === 'picked' && value !== null) {
    const { name, why } = value as unknown as CanvasPick
    return why === '' ? name : `${name}: ${why}`
  }
  if (value === null || value === '') return field === 'priority' ? priorityName(0) : 'none'
  if (typeof value === 'boolean') return value ? 'yes' : 'no'
  if (typeof value === 'number') {
    if (field === 'priority') return priorityName(value)
    if (field === 'project') return projects.find(({ id }) => id === value)?.name
    return String(value)
  }
  if (typeof value !== 'string') return undefined
  return isDay(value) ? dayInWords(value, today, 'date') : value
}
