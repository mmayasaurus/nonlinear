import type { BellTarget } from '../wire/BellTarget.ts'
import type { Change } from '../wire/Change.ts'
import type { DoneMeans } from '../wire/DoneMeans.ts'
import type { Field } from '../wire/Field.ts'
import type { Had } from '../wire/Had.ts'
import type { Op } from '../wire/Op.ts'
import type { OwnerOp } from '../wire/OwnerOp.ts'
import type { Part } from '../wire/Part.ts'
import type { ReviewNumber } from '../wire/ReviewNumber.ts'
import type { Reviewers } from '../wire/Reviewers.ts'
import type { RoomId } from '../wire/RoomId.ts'
import type { What } from '../wire/What.ts'
import type { WindowOp } from '../wire/WindowOp.ts'
import type { JsonValue } from '../wire/serde_json/JsonValue.ts'
import { prefixFrom } from '../screens/welcome/prefix.ts'
import { lookPref } from '../theme/look.ts'
import { callName, kindOf } from './calls.ts'
import { withNumber } from './review-numbers.ts'
import { same } from './shown.ts'
import type { Draft } from './store.ts'

// What a call is about, and what of it can be changed before it is sent.

/** A room as one word: the key of a line, and what its drafts are about. An issue's room has the
    drafts of its issue, because what is written there is a comment on it. */
export function roomKey(room: RoomId): string {
  if (room === 'everyone') return 'room-everyone'
  if ('project' in room) return `room-project-${String(room.project)}`
  if ('issue' in room) return room.issue
  if ('one' in room) return `room-one-${String(room.one)}`
  return `room-pair-${room.pair.toSorted((a, b) => a - b).join('-')}`
}

function placeOf(op: Op) {
  return typeof op === 'object' && 'owner' in op && typeof op.owner === 'object' && 'place' in op.owner
    ? op.owner.place
    : undefined
}

type Choice = Extract<WindowOp, { set_pref: unknown }>['set_pref']
type LookChange = { key: typeof lookPref; value: Extract<OwnerOp, { set_look: unknown }>['set_look'] }
type DraftChange = Extract<WindowOp, { set_draft: unknown }>['set_draft']

const nameCall = (op: Op) => (typeof op === 'object' && 'owner' in op && typeof op.owner === 'object' && 'call_owner' in op.owner ? op.owner.call_owner : undefined)
export const ownerName = (op: Op) => nameCall(op)?.name

/** A name for the owner that was to go after another one, once that is out of the line. That one
    never got there, so this one expects what it did. */
export function nameAfter(op: Op, gone: Op): Op {
  const [next, first] = [nameCall(op), nameCall(gone)]
  if (!next || !first || first.from === undefined || next.from !== first.name) return op
  return { owner: { call_owner: { ...next, from: first.from } } }
}

/** Only the name and the start of the claim belong in a change. */
export function hadOf(claim: Had | null | undefined): Had | null {
  return claim ? { crew: claim.crew, since: claim.since } : null
}

export function statusSeen(status: number, claim: Had | null): JsonValue {
  return claim ? { status, had: hadOf(claim) } : status
}

export function statusNumber(value: JsonValue) {
  return typeof value === 'object' && value && 'status' in value ? value.status : value
}

export function claimIn(value: JsonValue): Had | null {
  if (!value || typeof value !== 'object' || !('had' in value)) return null
  const had = value.had
  return had && typeof had === 'object' && 'crew' in had && typeof had.crew === 'string' && 'since' in had && typeof had.since === 'number'
    ? { crew: had.crew, since: had.since }
    : null
}

/** What a change wants once something else stands there. Proof, cycle and estimate settings go out as a whole.
    Only the settings picked here replace what another window chose. */
export function putOnto({ field, from, to }: Change, now: JsonValue): JsonValue {
  if (field === 'reviewers') {
    const list = (value: JsonValue) => (value as Reviewers | null)?.rules ?? []
    const before = list(from)
    const after = list(to)
    const changed = new Set([...before, ...after].map(({ project }) => project).filter((project) =>
      !same(before.find((one) => one.project === project), after.find((one) => one.project === project)),
    ))
    const current = list(now)
    const edits = after.filter((one) => changed.has(one.project)).map((rule) => {
      const old = before.find((one) => one.project === rule.project) ?? before.find((one) => one.project === null)
      const here = current.find((one) => one.project === rule.project)
      if (!old || !here) return rule
      // A reorder replaces the list as a whole. Keep independent choices from the other window.
      return {
        ...here,
        ...Object.fromEntries(Object.entries(rule).filter(([key, value]) => !same(old[key as keyof typeof old], value))),
      }
    })
    const rules = [...current.filter((one) => !changed.has(one.project)), ...edits]
    // Each exception is a number of its own, so only the ones picked here change.
    const [had, wants, has] = [from, to, now].map((value) => (value as Reviewers | null)?.numbers ?? []) as [ReviewNumber[], ReviewNumber[], ReviewNumber[]]
    const at = (all: ReviewNumber[], { project, type }: ReviewNumber) => all.find((one) => one.project === project && one.type === type)
    const isSame = (one: ReviewNumber) => at(had, one)?.count === at(wants, one)?.count
    const numbers = [...has.filter(isSame), ...wants.filter((one) => !isSame(one))]
    // A project may have acquired a list in the other window. Its count now lives there.
    let reviewers: Reviewers | null = rules.length || numbers.length ? { rules, ...(numbers.length > 0 && { numbers }) } : null
    for (const one of numbers) {
      if (reviewers && one.type === null && rules.some((rule) => rule.project === one.project)) {
        reviewers = withNumber({ reviewers }, one, one.count)
      }
    }
    return reviewers
  }
  const isTable = (one: JsonValue): one is { [key in string]: JsonValue } => typeof one === 'object' && one !== null && !Array.isArray(one)
  if ((field !== 'proof_rules' && field !== 'cycles' && field !== 'estimates') || !isTable(from) || !isTable(to) || !isTable(now)) return to
  return { ...now, ...Object.fromEntries(Object.entries(to).filter(([kind, level]) => from[kind] !== level)) }
}

/** A later press can go on from another status. Only the claim seen at that press counts. */
export function rebase(change: Change, from: JsonValue): Change {
  if (change.field !== 'status') return { ...change, from, to: putOnto(change, from) }
  const status = statusNumber(from)
  return typeof status === 'number' ? { ...change, from: statusSeen(status, claimIn(change.from)) } : change
}

/** A yes to a call other than a drag or an edit. Only ask if we can send what was shown. */
export function confirmed(op: Op, field: Field, what: What | undefined, now: JsonValue): Op | undefined {
  if (typeof op !== 'object') return undefined
  if (field === 'labels' && 'owner' in op && typeof op.owner === 'object' && 'join_labels' in op.owner) {
    if (!now || typeof now !== 'object' || !('mark' in now) || typeof now.mark !== 'string') return undefined
    return { owner: { join_labels: { ...op.owner.join_labels, seen: now.mark } } }
  }
  const name = nameCall(op)
  if (field === 'name' && name && (now === null || typeof now === 'string')) return { owner: { call_owner: { ...name, from: now } } }
  if (field !== 'status' || !what || !('issue' in what)) return undefined
  const id = what.issue
  const had = claimIn(now)
  if ('done' in op) return { done: { ...op.done, had } }
  if ('check' in op) return { check: { ...op.check, had } }
  if (!('owner' in op) || typeof op.owner !== 'object') return undefined
  const { owner } = op
  if ('end_claim' in owner) return { owner: { end_claim: { ...owner.end_claim, had } } }
  if ('mark_done' in owner) return { owner: { mark_done: { ...owner.mark_done, had } } }
  if ('move_to_team' in owner) {
    const move = owner.move_to_team
    const claims = had ? { ...move.had, [id]: had } : Object.fromEntries(Object.entries(move.had).filter(([key]) => key !== id))
    return { owner: { move_to_team: { ...move, had: claims } } }
  }
  return undefined
}

/** A new `from` can't keep a proof that's gone or replace a different proof (lines.rs). */
export function conflictsWithProof(to: JsonValue, now: JsonValue): boolean {
  if (!Array.isArray(to) || !Array.isArray(now)) return false
  type Proof = { at?: number; proof?: string; attachment?: number; version?: number }
  type Line = { id?: number; met?: Proof | null; still_met?: boolean }
  const there = new Map((now as Line[]).map((line) => [line.id, line.met]))
  return (to as Line[]).some(({ id, met, still_met }) => {
    const other = there.get(id)
    if (met === undefined) return still_met === true && other === null
    if (!met || met.at != null || !other || (met.proof == null && met.attachment == null)) return false
    return (['proof', 'attachment', 'version'] as const).some((key) => (met[key] ?? null) !== (other[key] ?? null))
  })
}

/** What a call keeps for the owner, and under which name: a choice, or a draft. The look is a choice too,
    with a call of its own: the core checks it, and can take it back. */
export function prefOf(op: Op): Choice | LookChange | DraftChange | undefined {
  if (typeof op === 'object' && 'owner' in op && typeof op.owner === 'object' && 'set_look' in op.owner) return { key: lookPref, value: op.owner.set_look }
  if (typeof op !== 'object' || !('window' in op) || typeof op.window !== 'object') return undefined
  if ('set_pref' in op.window) return op.window.set_pref
  return 'set_draft' in op.window ? op.window.set_draft : undefined
}

/** What the name of a draft begins with. The server keeps those apart from the choices. */
export const DRAFT = 'draft.'
export const isDraftKey = (key: string) => key.startsWith(DRAFT)

/** The name itself may have dots in it. */
export function draftPlace(key: string) {
  const end = key.indexOf('.', DRAFT.length)
  return { about: key.slice(DRAFT.length, end), name: key.slice(end + 1) }
}

/** What a draft for one thing is about: `TST-14`, and of anything else `project-7`. */
export function draftAbout(what: What): string {
  const [[kind, name] = ['', '']] = Object.entries(what)
  return kind === 'issue' ? String(name) : `${kind}-${String(name)}`
}

export const prefThing = (key: string) => `pref ${key}`

const ties = ['blocked_by', 'not_blocked_by', 'related', 'not_related', 'duplicate', 'not_duplicate'] as const

/** Whether this answers for a folder. The number of one that isn't in a backup is given again after
    going back to that, so in other data such an answer could be for another folder. */
export const isForFolder = (op: Op): boolean =>
  typeof op === 'object' && 'window' in op && typeof op.window === 'object' && 'answer_name_folder' in op.window

/** The same answer about a folder, from somebody who has read by now which one is there. */
export function hasSeen(op: Op, answered_at: number): Op {
  if (typeof op !== 'object' || !('window' in op) || typeof op.window !== 'object' || !('answer_name_folder' in op.window)) return op
  return { window: { answer_name_folder: { ...op.window.answer_name_folder, seen: answered_at } } }
}

/** Links belong to the edit too, but aren't fields in changesOf. */
export function changesLinks(op: Op): boolean {
  return typeof op === 'object' && 'edit_issue' in op && ties.some((key) => op.edit_issue[key]?.length)
}

// A missing met would let a later proof disappear without another question.
export function linesShown(lines: readonly DoneMeans[]): JsonValue {
  return lines.map(({ id, text, met_at, proof, attachment, gone_file }) => {
    const met: JsonValue = met_at === null ? null : attachment || gone_file || !proof ? {} : { proof }
    return { id, text, met }
  })
}

/** A draft as it is kept. One that was kept without what stood there before began from nothing. */
export function asDraft(value: JsonValue | undefined) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const { from, text, chosen } = value
  if (typeof text !== 'string') return undefined
  return { from: typeof from === 'string' ? from : '', text, ...(typeof chosen === 'number' && { chosen }) }
}

/** Whether nothing is lost of a draft if only the other one is kept. Of two choices only the
    newer one counts, and half of each would be no choice at all. Words go by `isKeptIn`. */
export function isDraftKept(kept: Draft, draft: Draft, name?: string): boolean {
  if (kept.chosen === undefined && draft.chosen === undefined) return isKeptIn(kept.text, draft.text, name)
  return (kept.chosen ?? 0) >= (draft.chosen ?? 0)
}

/** The text of a draft as it is kept. `null` if it is none: nothing is there. */
export function textOf(value: JsonValue | undefined): string | null {
  const text = typeof value === 'object' && value !== null && !Array.isArray(value) ? value['text'] : undefined
  return typeof text === 'string' ? text : null
}

/** The call that keeps something for the owner. A draft says with it which text its window
    believes is there, so that it never writes over what another window wrote. */
export const keeps = (key: string, value: JsonValue, there: string | null): Op =>
  isDraftKey(key) ? { window: { set_draft: { key, there, value } } } : { window: { set_pref: { key, value } } }

export const notificationChoice = (target: BellTarget) => `notifications ${JSON.stringify(target)}`

/** One choice that a later press replaces in full. A proof without a line
    is a comment. Of the ties only "related" goes both ways. */
export function choiceOf(op: Op): string | undefined {
  if (typeof op === 'string') return undefined
  if ('check' in op) return `check ${op.check.id}`
  if ('stuck' in op) return `stuck ${op.stuck.id}`
  if ('prove' in op && op.prove.line !== null) return `proof ${op.prove.id} ${String(op.prove.line)}`
  if ('relate' in op || 'unrelate' in op) {
    const { kind, from, to } = 'relate' in op ? op.relate : op.unrelate
    return JSON.stringify([kind, ...(kind === 'related' && from > to ? [to, from] : [from, to])])
  }
  if ('window' in op && typeof op.window === 'object') {
    if ('change_hooks' in op.window) return `hooks ${op.window.change_hooks.place}`
    if ('set_pref' in op.window) return prefThing(op.window.set_pref.key)
    if ('set_chat_context' in op.window) return prefThing(op.window.set_chat_context.key)
    if ('answer_name_folder' in op.window) return `folder ${String(op.window.answer_name_folder.id)}`
    if ('ask_about_folders' in op.window) return 'ask about folders'
    if ('count_tokens' in op.window) return 'count tokens'
    if ('same_tool' in op.window) {
      const { one, other } = op.window.same_tool.pair
      return `tools ${one} ${other}`
    }
  }
  if (!('owner' in op) || typeof op.owner === 'string') return undefined
  const { owner } = op
  if ('follow' in owner) return notificationChoice(owner.follow.what)
  if ('view_bell' in owner) {
    const { view, begins } = owner.view_bell
    return `${notificationChoice({ view })} ${begins === undefined ? 'finished' : 'begins'}`
  }
  if ('answer' in owner) return `ask ${String(owner.answer.ask)}`
  if ('reject_report' in owner) return `ask ${String(owner.reject_report.ask)}`
  if ('end_claim' in owner) return `claim ${owner.end_claim.id}`
  if ('rename_crew' in owner) return `crew name ${String(owner.rename_crew.id)}`
  if ('set_look' in owner) return prefThing(lookPref)
  if ('call_owner' in owner) return 'owner.name'
  if ('set_waits_for_me' in owner) return 'owner.waits_for_me'
  if ('set_second_backup_folder' in owner) return 'second backup folder'
  return undefined
}

/** These forms send a whole value and show it again from a separate read. A new item
    has no earlier version to check. Even the absence of an update draft is checked. */
export function savedForm(op: Op): {
  part: 'projects' | 'teams' | 'rules'
  read: 'project_plan' | 'roadmap' | 'cycles' | 'automations' | 'house_rules' | 'git_work'
  thing: string
  checks: boolean
} | undefined {
  if (typeof op === 'string') return
  if ('edit_update' in op) return { part: 'projects', read: 'project_plan', thing: `update ${op.edit_update.project}`, checks: true }
  if ('draft_update' in op) return { part: 'projects', read: 'project_plan', thing: `update ${op.draft_update.project}`, checks: true }
  if (!('owner' in op) || typeof op.owner === 'string') return
  const { owner } = op
  if ('discard_update' in owner) return { part: 'projects', read: 'project_plan', thing: `update ${String(owner.discard_update.project)}`, checks: true }
  if ('publish_update' in owner) return { part: 'projects', read: 'project_plan', thing: `update ${String(owner.publish_update.project)}`, checks: true }
  if ('merge_rules' in owner) return { part: 'teams', read: 'git_work', thing: 'merging ' + owner.merge_rules.team, checks: true }
  if ('work_repo' in owner) return { part: 'teams', read: 'git_work', thing: 'repository ' + owner.work_repo.repo.toLowerCase(), checks: true }
  if ('cycle_dates' in owner) return { part: 'teams', read: 'cycles', thing: `cycle ${String(owner.cycle_dates.cycle)}`, checks: true }
  if ('save_milestone' in owner) {
    const { from, to } = owner.save_milestone
    return { part: 'projects', read: 'project_plan', thing: `milestone ${String(to.id)}`, checks: from !== null }
  }
  if ('save_initiative' in owner) {
    const { from, to } = owner.save_initiative
    return { part: 'projects', read: 'roadmap', thing: `initiative ${String(to.id)}`, checks: from !== null }
  }
  if ('save_automation' in owner) {
    const { from, to } = owner.save_automation
    return { part: 'teams', read: 'automations', thing: `automation ${String(to.id)}`, checks: from !== null }
  }
  if ('save_house_rule' in owner) {
    const { from, to } = owner.save_house_rule
    return { part: 'rules', read: 'house_rules', thing: `house_rule ${String(to.id)}`, checks: from !== null }
  }
  return undefined
}

/** What it changes. Of two that change the same thing, one goes after the other. */
export function thingsOf(op: Op, choice = choiceOf(op)): string[] {
  if (choice !== undefined) return [choice]
  const form = savedForm(op)
  if (form) return [form.thing]
  if (typeof op === 'object') {
    if ('answer_note' in op) return [`note ${String(op.answer_note.note)}`]
    if ('add_note' in op) {
      const { pin } = op.add_note
      if ('page' in pin) return [`new note on page ${String(pin.page.page)}`]
      return ['lines' in pin ? `new note on ${pin.lines.issue}` : `new note on canvas ${String(pin.canvas.canvas)}`]
    }
    if ('owner' in op && typeof op.owner === 'object') {
      const { owner } = op
      if ('place_note' in owner) return [`note ${String(owner.place_note.note)}`]
      if ('settle_note' in owner) return [`note ${String(owner.settle_note.note)}`]
      if ('give_note' in owner) return [`note ${String(owner.give_note.note)}`]
      if ('note_to_issue' in owner) return [`note ${String(owner.note_to_issue.note)}`]
      if ('skip_automation' in owner) return [`automation ${String(owner.skip_automation.rule)}`]
      if ('undo_automation' in owner) return [`automation ${String(owner.undo_automation.rule)}`]
      if ('trash' in owner || 'put_back' in owner || 'restore_shown' in owner) {
        const items = 'trash' in owner ? owner.trash : 'restore_shown' in owner ? owner.restore_shown : owner.put_back
        return items.flatMap(({ kind, id }) =>
          ['milestone', 'initiative', 'automation', 'house_rule', 'note'].includes(kind) ? [`${kind} ${id}`] : [],
        )
      }
    }
    if ('write_page' in op) return [`page ${String(op.write_page.page)}`]
    // Each goes by the page that the one before it made.
    if ('answer_suggestions' in op) return ['suggestions']
    if ('check_page' in op) return [`page ${String(op.check_page.page)}`]
    if ('page_wrong' in op) return [`page ${String(op.page_wrong.page)}`]
    if ('owner' in op && typeof op.owner === 'object' && 'change_page' in op.owner) return [`page ${String(op.owner.change_page.page)}`]
  }
  // A model has its own settings. Neither change may pass the other, even after the chat closes.
  if (typeof op === 'object' && 'window' in op && typeof op.window === 'object' && 'chats' in op.window) {
    const { chats } = op.window
    if (typeof chats === 'object' && ('tune' in chats || 'model' in chats)) {
      return [`chat ${String('tune' in chats ? chats.tune.chat : chats.model.chat)}`]
    }
  }
  const pref = prefOf(op)
  // Its blockers are no field, and one that changes only those has to wait for its turn too.
  if (typeof op === 'object' && 'edit_issue' in op) return [JSON.stringify({ issue: op.edit_issue.id })]
  return pref ? [prefThing(pref.key)] : changesOf(op).map(({ what }) => JSON.stringify(what))
}

/** The issues that look different once this is done. */
export function issuesOf(op: Op): string[] {
  if (typeof op === 'object') {
    if ('check' in op) return [op.check.id]
    if ('review' in op) return [op.review.id]
    if ('owner' in op && typeof op.owner === 'object' && 'end_claim' in op.owner) return [op.owner.end_claim.id]
    if ('say' in op && typeof op.say.room === 'object' && 'issue' in op.say.room) return [op.say.room.issue]
    if ('comment' in op) return [op.comment.id]
    if ('prove' in op) return [op.prove.id]
    if ('stuck' in op) return [op.stuck.id]
    if ('relate' in op) return [op.relate.from, op.relate.to]
    if ('unrelate' in op) return [op.unrelate.from, op.unrelate.to]
    if ('owner' in op && typeof op.owner === 'object' && 'not_related' in op.owner) return [op.owner.not_related.to]
    if ('owner' in op && typeof op.owner === 'object' && 'goes_first' in op.owner) return [op.owner.goes_first.first, op.owner.goes_first.then]
    if ('owner' in op && typeof op.owner === 'object' && 'link_pull' in op.owner) return [op.owner.link_pull.issue]
  }
  return changesOf(op).flatMap(({ what }) => ('issue' in what ? [what.issue] : []))
}

/** What else of the window looks different once this is done. */
export function moreOf(op: Op): 'basics' | Part | undefined {
  if (typeof op === 'string') return undefined
  const form = savedForm(op)
  if (form) return form.part
  if ('add_note' in op || 'answer_note' in op) return 'notes'
  if ('learn' in op) return 'brain'
  if ('new_page' in op || 'write_page' in op || 'check_page' in op || 'page_wrong' in op || 'answer_suggestions' in op) return 'pages'
  if ('owner' in op && typeof op.owner === 'object' && 'change_page' in op.owner) return 'pages'
  if ('window' in op && typeof op.window === 'object') {
    if ('add_docs_folder' in op.window || 'change_docs_folder' in op.window || 'write_docs_text' in op.window) return 'pages'
    if ('chats' in op.window && typeof op.window.chats === 'object' && 'suggestion' in op.window.chats) return 'prefs'
    if ('chats' in op.window && kindOf(op) !== 'looks') return 'chats'
    if ('change_hooks' in op.window || 'set_crew_talk' in op.window) return 'crew'
    if ('count_tokens' in op.window) return 'usage'
    if ('same_tool' in op.window || 'set_chat_context' in op.window) return 'prefs'
    // Turned off, it closes the questions that are open. Whoever shows the folders goes by both.
    if ('answer_name_folder' in op.window || 'ask_about_folders' in op.window) return 'asks'
  }
  const pref = prefOf(op)
  if ('owner' in op && typeof op.owner === 'object') {
    if ('follow' in op.owner || 'view_bell' in op.owner) return 'prefs'
    if ('answer' in op.owner || 'reject_report' in op.owner || 'set_waits_for_me' in op.owner) return 'asks'
    if ('place_note' in op.owner || 'settle_note' in op.owner || 'note_to_issue' in op.owner || 'give_note' in op.owner) return 'notes'
    if ('skip_automation' in op.owner || 'undo_automation' in op.owner) return 'teams'
    if ('pause' in op.owner || 'go_on' in op.owner) return 'crew'
    if ('call_owner' in op.owner || 'rename_crew' in op.owner) return 'crew'
    if ('set_second_backup_folder' in op.owner) return 'backups'
    if ('work_folder' in op.owner || 'trust_author' in op.owner) return 'teams'
    if ('link_pull' in op.owner || 'may_merge' in op.owner || 'goes_first' in op.owner) return 'pulls'
  }
  if (pref) return isDraftKey(pref.key) ? 'drafts' : 'basics'
  const things = changesOf(op).map(({ what }) => what)
  if (things.some((what) => 'fact' in what)) return 'brain'
  if (things.some((what) => 'canvas' in what)) return 'canvases'
  return things.some((what) => !('issue' in what)) ? 'basics' : undefined
}

/** Each field that it changes, with what it expects to find there. A card that is dragged is a
    change of its status. */
export function changesOf(op: Op): { what: What; change: Change }[] {
  const found: { what: What; change: Change }[] = []
  eachChange(op, (change, what) => {
    found.push({ what, change })
    return change
  })
  return found
}

/** The same call with other changes in it. */
export function eachChange(op: Op, make: (change: Change, what: What) => Change): Op {
  const place = placeOf(op)
  if (place) {
    const { id, from, status } = place
    const made = make({ field: 'status', from: statusSeen(from, place.had), to: status }, { issue: id })
    const number = statusNumber(made.from)
    return typeof number === 'number' && typeof made.to === 'number'
      ? { owner: { place: { ...place, from: number, had: claimIn(made.from), status: made.to } } }
      : op
  }
  if (typeof op === 'string') return op
  // One issue, together with what it waits for.
  if ('edit_issue' in op) {
    const { id, changes } = op.edit_issue
    return { edit_issue: { ...op.edit_issue, changes: changes.map((one) => make(one, { issue: id })) } }
  }
  if (!('edit' in op)) return op
  return { edit: op.edit.map(({ what, changes }) => ({ what, changes: changes.map((one) => make(one, what)) })) }
}

const isIt = (one: What, other: unknown) => JSON.stringify(one) === JSON.stringify(other)

/** The change that a refusal is about. One call can change the same field of many things, so
    the field alone doesn't say it. `named` is the thing as the server names it in the words of
    the call. A server that names none: then the one whose ID its sentence has (`about`), or the
    only one that changes this field. Nothing if that can't be told. */
export function changedIn(op: Op, field: Field, named: unknown, about?: string): { what: What; change: Change } | undefined {
  const all = changesOf(op).filter(({ change }) => change.field === field)
  if (named !== undefined && named !== null) return all.find(({ what }) => isIt(what, named))
  return all.find(({ what }) => 'issue' in what && what.issue === about) ?? (all.length === 1 ? all[0] : undefined)
}

/** The same call without its change of one field of one thing. Nothing if it changes nothing
    else. A card that is dragged is one change. */
export function withoutChange(op: Op, about: What, field: Field): Op | undefined {
  if (typeof op === 'string') return undefined
  if ('edit_issue' in op) {
    const { id, changes } = op.edit_issue
    const left = isIt({ issue: id }, about) ? changes.filter((one) => one.field !== field) : changes
    return left.length > 0 || changesLinks(op) ? { edit_issue: { ...op.edit_issue, changes: left } } : undefined
  }
  if (!('edit' in op)) return undefined
  const edits = op.edit.map(({ what, changes }) => ({ what, changes: isIt(what, about) ? changes.filter((one) => one.field !== field) : changes }))
  // What named a thing without changing it stays. What changes nothing any more goes.
  const edit = edits.filter(({ changes }, i) => changes.length > 0 || op.edit[i]?.changes.length === 0)
  return edit.some(({ changes }) => changes.length > 0) ? { edit } : undefined
}

/** Fields in which somebody writes sentences. Such a value is worth keeping. */
const typed: ReadonlySet<Field> = new Set<Field>(['title', 'description', 'goal', 'agreement', 'strengths', 'text', 'body'])
export const isTyped = (field: Field) => typed.has(field)

/** What the server says is there, in the form in which an edit expects it. Three are others:
    see `CoreError::Changed` in crates/core/src/error.rs. */
export function asFrom(field: Field, now: JsonValue): JsonValue {
  const has = typeof now === 'object' && now !== null && !Array.isArray(now) ? now : undefined
  switch (field) {
    case 'status':
      return has && 'had' in has ? now : statusNumber(now) ?? now
    case 'flagged':
      return has ? true : now
    case 'labels':
    case 'owners':
    case 'links':
      return null
    default:
      return now
  }
}

/** Whether nothing of a text is lost if only the other one is kept. Each of its lines stands in
    there as a line of its own, as the core looks at it, or somebody went on writing behind it.
    A word that is only a piece of another one there was never written there. */
export function isKeptIn(kept: string, text: string, field?: string): boolean {
  // Two titles are joined on one line. A second window can find them joined already.
  if (field === 'title' && kept.endsWith(` ${text}`)) return true
  const there = new Map<string, number>()
  for (const line of kept.split('\n')) there.set(line.trim(), (there.get(line.trim()) ?? 0) + 1)
  if (text.split('\n').every((line) => {
    const word = line.trim()
    if (!word) return true
    const left = there.get(word) ?? 0
    there.set(word, left - 1)
    return left > 0
  })) return true
  const [all, said] = [kept.trimStart(), text.trim()]
  return all.startsWith(said) && !(/[\p{L}\p{N}]$/u.test(said) && /^[\p{L}\p{N}]/u.test(all.slice(said.length)))
}

/** One below the other. Those of one line stay one line. */
export function bothTexts(there: string, mine: string, field: string): string {
  return field === 'title' ? `${there} ${mine}` : `${there.trimEnd()}\n\n${mine}`
}

/** What a call has in it. */
export function insideOf(op: Op): Record<string, JsonValue> {
  let inside: unknown = op
  for (const name of ['owner', 'window', callName(op)]) {
    if (typeof inside === 'object' && inside !== null && name in inside) inside = (inside as Record<string, unknown>)[name]
  }
  return typeof inside === 'object' && inside !== null ? (inside as Record<string, JsonValue>) : {}
}

export interface Written {
  /** What it was written into: a `Field`, or what the call calls it. */
  key: string
  text: string
}

/** Fields besides the long texts into which somebody writes words of their own. */
const alsoWritten: ReadonlySet<Field> = new Set<Field>(['name', 'shown_name', 'area', 'family', 'account', 'touches', 'done_means'])
/** Whether somebody types this field, sentences or a word. */
export const isWritten = (field: Field) => typed.has(field) || alsoWritten.has(field)
/** Where a call has something that was picked and not written. Whatever isn't in here counts as
    written: rather a word too many than one that is lost. */
const picked: ReadonlySet<string> = new Set([
  'start', 'id', 'ids', 'issue', 'room', 'names', 'team', 'teams', 'like', 'sha', 'kind', 'parent', 'color', 'state', 'lead', 'portrait', 'starts_on',
  'due_on', 'move_to', 'from', 'to', 'folder', 'key', 'anyway', 'place', 'does', 'program', 'seen', 'crew', 'held_by', 'file_name', ...ties,
])

/** Every text in a call that somebody would have to write once more if it were gone. */
export function writtenIn(op: Op): Written[] {
  const pref = prefOf(op)
  if (pref) return isDraftKey(pref.key) ? textsIn('text', pref.value, new Set(['from'])) : []
  // The editor already kept the whole draft, including anything typed after this send.
  if (typeof op === 'object') {
    if ('window' in op && typeof op.window === 'object' && 'code_draft' in op.window) {
      const { draft } = op.window.code_draft
      return draft ? [{ key: 'text', text: draft.edit.to }] : []
    }
    if ('write_page' in op) return []
    if ('canvas_picture' in op) return textsIn('say', op.canvas_picture.say, picked)
    if ('window' in op && typeof op.window === 'object' && ('same_tool' in op.window || 'set_chat_context' in op.window)) return []
    // The lines of a file or the spot on a canvas were marked, and only the note was written.
    if ('add_note' in op) return textsIn('body', op.add_note.body, picked)
    if ('owner' in op && typeof op.owner === 'object') {
      // A name is already kept in the page draft. The other calls contain only choices.
      // The account was picked, and its family goes with it.
      if ('add_crew' in op.owner) return textsIn('', op.owner.add_crew, new Set([...picked, 'account_label', 'family']))
      // As long as nobody writes another prefix, it was made from the name.
      const team = 'add_team' in op.owner ? op.owner.add_team : 'add_team_like' in op.owner ? op.owner.add_team_like : undefined
      if (team?.prefix === prefixFrom(team?.name ?? '')) return textsIn('', team, new Set([...picked, 'prefix']))
      if ('change_page' in op.owner || 'pause' in op.owner || 'go_on' in op.owner || 'undo_since' in op.owner) return []
    }
  }
  const changes = changesOf(op)
  if (changes.length > 0) {
    return changes.flatMap(({ change: { field, to } }) =>
      // Of a design that was picked, only the reason was written.
      field === 'picked' ? textsIn(field, to, new Set(['name'])) :
      isTyped(field) || alsoWritten.has(field) ? textsIn(field, to, picked) : [],
    )
  }
  return textsIn('', insideOf(op), picked)
}

function textsIn(key: string, value: JsonValue, without: ReadonlySet<string>): Written[] {
  if (typeof value === 'string') return without.has(key) || value.trim() === '' ? [] : [{ key, text: value }]
  if (Array.isArray(value)) return value.flatMap((one) => textsIn(key, one, without))
  if (typeof value !== 'object' || value === null) return []
  // The lines of a list are called by the list. In a look everything was picked.
  return Object.entries(value).flatMap(([name, one]) =>
    name === 'look' ? [] : textsIn(name === 'text' && key !== '' ? key : name, one ?? null, without),
  )
}

/** Where each text of a call is kept when the call itself can't be saved: as the draft of its
    field, or of anything else by the name of the call. */
export function draftsOf(op: Op): { about: string; name: string; draft: { from: string; text: string } }[] {
  const changes = changesOf(op)
  if (changes.length > 0) {
    return changes.flatMap(({ what, change }) => {
      const { field, from, to } = change
      const lines = writtenIn({ edit: [{ what, changes: [change] }] }).map(({ text }) => text)
      const text = isTyped(field) && typeof to === 'string' ? to : lines.join('\n')
      return text.trim() === '' ? [] : [{ about: draftAbout(what), name: field, draft: { from: typeof from === 'string' ? from : '', text } }]
    })
  }
  const written = writtenIn(op)
  if (typeof op === 'object' && 'say' in op) {
    return written.map(({ text }) => ({ about: roomKey(op.say.room), name: 'comment', draft: { from: '', text } }))
  }
  const { id, issue } = insideOf(op)
  const name = callName(op)
  const about = [id, issue].find((one) => typeof one === 'string') ?? name
  return written.map(({ key, text }) => ({ about, name: written.length === 1 ? name : `${name}.${key}`, draft: { from: '', text } }))
}

/** A choice as it is kept, if it is of the kind that is asked for. Else `fallback`: after a
    change of what a choice holds, an old value could break the screen that reads it. Without
    `isIt`, the kind is that of `fallback`: a text, a number, yes or no, a list, or anything
    with names in it. */
export function asKept<T extends JsonValue>(kept: JsonValue | undefined, fallback: T, isIt?: (value: JsonValue) => value is T): T {
  if (kept === undefined || kept === null) return fallback
  const kindOf = (value: JsonValue) => (Array.isArray(value) ? 'list' : value === null ? 'nothing' : typeof value)
  const fits = isIt ? isIt(kept) : kindOf(kept) === kindOf(fallback)
  return fits ? (kept as T) : fallback
}
