import { flagKind } from '../../icons/marks.tsx'
import { statusSeen } from '../../store/ops.ts'
import type { Edit } from '../../wire/Edit.ts'
import type { Field } from '../../wire/Field.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { LabelView } from '../../wire/LabelView.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { endsClaim } from './ends.ts'
import { finishes } from './flags.ts'
import type { Known } from './view.ts'

// What is sent when somebody changes one or more issues. Each edit says what the owner saw
// there, so nothing that an agent wrote meanwhile is lost. An issue that is so already isn't
// in it. All of them go in one call, so one undo takes them back.

const edit = (row: IssueRow, field: Field, from: JsonValue, to: JsonValue): Edit => ({
  what: { issue: row.id }, changes: [{ field, from, to }],
})

/** Each issue gets the status of its own team that has this kind and name. One whose team has
    no such status stays as it is. */
export function toStatus(rows: readonly IssueRow[], ids: readonly number[], { teams }: Known): Edit[] {
  return rows.flatMap((row) => {
    const own = teams.find(({ prefix }) => prefix === row.team)?.statuses.find(({ id }) => ids.includes(id))
    return own && !ids.includes(row.status) ? [edit(row, 'status', statusSeen(row.status, row.claim), own.id)] : []
  })
}

export function toPriority(rows: readonly IssueRow[], priority: number): Edit[] {
  return rows.filter((row) => row.priority !== priority).map((row) => edit(row, 'priority', row.priority, priority))
}

export function toProject(rows: readonly IssueRow[], project: number | null): Edit[] {
  return rows.filter((row) => row.project !== project).map((row) => edit(row, 'project', row.project, project))
}

/** Adds an owner to the others, or takes one off. */
export function toOwner(rows: readonly IssueRow[], owner: string, isOn: boolean): Edit[] {
  return rows
    .filter(({ owners }) => owners.includes(owner) !== isOn)
    .map((row) => edit(row, 'owners', { add: row.owners, remove: [] }, { add: isOn ? [owner] : [], remove: isOn ? [] : [owner] }))
}

/** What came on and what came off, as the field wants it. */
export function onAndOff<T>(before: readonly T[], after: readonly T[]) {
  return { add: after.filter((one) => !before.includes(one)), remove: before.filter((one) => !after.includes(one)) }
}

/** The labels that can't stay beside a newly picked one. */
function replacedBy(label: number, labels: readonly LabelView[]) {
  const { group = null, pick_one = false } = labels.find(({ id }) => id === label) ?? {}
  return pick_one && group !== null ? labels.filter((one) => one.group === group && one.id !== label).map(({ id }) => id) : []
}

/** A label as an issue names it: with its group, if it is in one. Two groups can have a label of
    the same name. */
export function labelInFull({ group, name }: Pick<LabelView, 'group' | 'name'>): string {
  return group === null ? name : `${group} › ${name}`
}

/** A picker gives menu order, so put the new choices on last. A draft already has them
    in the order they were picked. In either case the last one of a pick-one group stays. */
export function pickedLabels(labels: readonly LabelView[], picked: readonly number[], before: readonly number[] = []) {
  let kept = before.filter((id) => picked.includes(id))
  for (const id of picked) {
    if (before.includes(id)) continue
    const others = replacedBy(id, labels)
    kept = kept.filter((one) => !others.includes(one))
    kept.push(id)
  }
  return kept
}

/** Puts a label on, or takes it off. Of a group that has only one, the other one goes. */
export function toLabel(rows: readonly IssueRow[], label: number, isOn: boolean, { labels }: Known): Edit[] {
  const others = replacedBy(label, labels)
  return rows.flatMap((row) => {
    if (row.labels.includes(label) === isOn) return []
    const remove = isOn ? row.labels.filter((id) => others.includes(id)) : [label]
    // Even an empty list says what was seen. With null the core would take off a label
    // that somebody else put in the group meanwhile.
    return [edit(row, 'labels', { add: row.labels, remove: [] }, { add: isOn ? [label] : [], remove })]
  })
}

export function toFlagged(rows: readonly IssueRow[], isOn: boolean): Edit[] {
  return rows.filter(({ flags }) => flags.includes('flagged') !== isOn).map((row) => edit(row, 'flagged', !isOn, isOn))
}

type Diff = { add: (string | number)[]; remove: (string | number)[] }

/** Whether an issue is by now as it was sent. */
export function isAsSent(row: IssueRow, { changes }: Edit): boolean {
  return changes.every(({ field, to }) => {
    if (field === 'flagged') return row.flags.includes('flagged') === to
    if ((field as string) === 'own') return isOwnAsSent(row, to)
    if (field !== 'owners' && field !== 'labels') return (row as unknown as Record<string, JsonValue>)[field] === to
    const [has, { add, remove }] = [row[field] as readonly JsonValue[], to as Diff]
    return add.every((one) => has.includes(one)) && !remove.some((one) => has.includes(one))
  })
}

/** Of the owner's own fields an edit names only those that it changes: `{"7": 12, "9": null}`. */
function isOwnAsSent(row: IssueRow, to: JsonValue): boolean {
  const has = (row as { fields?: Record<string, JsonValue> }).fields ?? {}
  return Object.entries(to as Record<string, JsonValue>).every(([id, value]) => {
    const now = has[id] ?? null
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return now === value
    const [its, { add, remove }] = [(now ?? []) as JsonValue[], value as Diff]
    return add.every((one) => its.includes(one)) && !remove.some((one) => its.includes(one))
  })
}

/** Whether an issue is by now as several edits sent it, one after the other. Of what was sent
    twice, the last one counts. Owners and labels are added and taken off one by one, so each
    of those has to hold. */
export function isAllAsSent(row: IssueRow, edits: readonly Edit[]): boolean {
  const all = edits.flatMap(({ changes }) => changes)
  const last = all.filter(({ field }, i) => field === 'owners' || field === 'labels' || !all.slice(i + 1).some((later) => later.field === field))
  return isAsSent(row, { what: { issue: row.id }, changes: last })
}

// These have to stay the same unless we asked for them. Even a count can change a card's
// height. Any edit can change updated_at. A move, a claim and the flags have rules below.
const named = [
  'id', 'team', 'title', 'type', 'area', 'status', 'priority', 'due_on', 'project', 'parent', 'owners', 'labels',
  'done_means', 'children', 'files', 'pulls', 'pulls_in_all', 'comments', 'outside', 'created_by', 'created_at',
] as const

/** Whether an issue is by now as it was sent from here, and nobody else changed it in the same
    step. Only then it was the one who sits here who took it away, if it is gone. `edits` is
    all that was sent for it, in that order, and `before` what it was like before the first. */
export function isOnlyAsSent(before: IssueRow, row: IssueRow, edits: readonly Edit[]): boolean {
  const changes = edits.flatMap((edit) => edit.changes)
  const sent = new Set<string>(changes.map(({ field }) => field))
  if (sent.size === 0 || !isAllAsSent(row, edits)) return false
  // Another owner or label can come or go in the same step as the one we asked for.
  for (const field of ['owners', 'labels'] as const) {
    if (!sent.has(field)) continue
    const expected = new Set<string | number>(before[field])
    for (const change of changes) {
      if (change.field !== field) continue
      const { add, remove } = change.to as Diff
      for (const one of remove) expected.delete(one)
      for (const one of add) expected.add(one)
    }
    if (expected.size !== row[field].length || row[field].some((one) => !expected.has(one))) return false
  }
  const isSame = (field: keyof IssueRow) => JSON.stringify(before[field]) === JSON.stringify(row[field])
  const moved = sent.has('status')
  if (!moved && (before.status_kind !== row.status_kind || before.finished_at !== row.finished_at)) return false
  if (!moved && !sent.has('order') && before.order !== row.order) return false
  // A move can end a claim, but never gives one. Signs of life don't count.
  const ended = moved && before.claim !== null && row.claim === null && endsClaim(before.status_kind, row.status_kind)
  if (!ended && (before.claim?.crew !== row.claim?.crew || before.claim?.kind !== row.claim?.kind)) return false
  // Compare even the lists of blockers and shared files. Leave out only what the edit
  // itself can explain. Finishing hides every flag, but clears Stuck and ends the claim.
  if (!isSame('flags')) {
    const left = (one: IssueRow) => one.flags.filter((flag) => {
      const kind = flagKind(flag)
      if (kind === 'flagged' && sent.has('flagged')) return false
      if (!moved) return true
      if (one === before && finishes(row.status_kind)) return false
      if (one === row && finishes(before.status_kind) && (kind === 'blocked' || kind === 'waiting_on_you' || kind === 'flagged')) return false
      if (ended && one === before && (kind === 'running_quiet' || kind === 'same_files')) return false
      if (before.status_kind === row.status_kind || one.claim) return true
      if (kind === 'needs_owner') return one.status_kind !== 'review'
      if (kind === 'needs_your_check') return one.status_kind !== 'needs_check'
      return true
    })
    if (JSON.stringify(left(before)) !== JSON.stringify(left(row))) return false
  }
  return named.every((field) => sent.has(field) || isSame(field))
}
