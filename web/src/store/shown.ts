import { sameName } from '../parts/pieces.ts'
import type { Basics } from '../wire/Basics.ts'
import type { Change } from '../wire/Change.ts'
import type { DoneMeans } from '../wire/DoneMeans.ts'
import type { Edit } from '../wire/Edit.ts'
import type { IssueRow } from '../wire/IssueRow.ts'
import type { IssueView } from '../wire/IssueView.ts'
import type { LabelView } from '../wire/LabelView.ts'
import type { Op } from '../wire/Op.ts'
import type { What } from '../wire/What.ts'
import type { WhoChecksLine } from '../wire/WhoChecksLine.ts'
import type { JsonValue } from '../wire/serde_json/JsonValue.ts'
import { asLine, withLine } from './who-checks.ts'

// What an issue looks like with a change that the server doesn't have yet. What isn't known
// here stays as it is, until the server says it.

type Rows = ReadonlyMap<string, IssueRow>
type Named = Pick<Basics, 'teams' | 'labels' | 'projects'>

/** Whether two values say the same. */
export function same(one: unknown, other: unknown): boolean {
  return one === other || JSON.stringify(one) === JSON.stringify(other)
}

const isFinished = (kind: string) => kind === 'done' || kind === 'canceled' || kind === 'duplicate'

function statusOf(id: JsonValue, { teams }: Named) {
  return teams.flatMap(({ statuses }) => statuses).find((status) => status.id === id)
}

/** The place at the top of a column. */
function top(status: JsonValue, rows: Rows): number {
  let first = 0
  for (const row of rows.values()) if (row.status === status) first = Math.min(first, row.order)
  return first - 1
}

/** The place right below another issue of a column, or at its top. */
function below(after: string | null, status: number, moved: string, rows: Rows): number {
  const above = after === null ? undefined : rows.get(after)
  if (!above) return top(status, rows)
  let next: number | undefined
  for (const row of rows.values()) {
    if (row.id === moved || row.status !== status || row.order <= above.order) continue
    next = next === undefined ? row.order : Math.min(next, row.order)
  }
  return next === undefined ? above.order + 1 : (above.order + next) / 2
}

function inStatus(row: IssueRow, id: JsonValue, order: number, basics: Named, now: number): IssueRow {
  const status = statusOf(id, basics)
  if (!status) return row
  const finished = isFinished(status.kind)
  return {
    ...row,
    status: status.id,
    status_since: status.id === row.status ? row.status_since : now,
    status_kind: status.kind,
    order,
    flags: finished ? row.flags.filter((flag) => flag === 'flagged') : row.flags,
    finished_at: finished ? (row.finished_at ?? now) : null,
  }
}

interface Both {
  add: JsonValue[]
  remove: JsonValue[]
}

function addAndRemove(to: JsonValue): Both {
  const { add, remove } = (to ?? {}) as Partial<Record<keyof Both, JsonValue>>
  return { add: Array.isArray(add) ? add : [], remove: Array.isArray(remove) ? remove : [] }
}

/** A list with some more and some less. */
function changed<T>(list: readonly T[], { add, remove }: { add: T[]; remove: T[] }): T[] {
  return [...list.filter((one) => !remove.includes(one) && !add.includes(one)), ...add]
}

const labelName = ({ group, name }: { group: string | null; name: string }) => (group ? `${group} › ${name}` : name)

/** As in Labels::of_team, one label can limit the whole group, even when the two
    picked are shared and the team spells the group with different capitals. */
export function replacedBy(id: number, labels: readonly LabelView[], team?: string) {
  const picked = labels.find((one) => one.id === id)
  const group = picked?.group
  if (group == null) return []
  const others = labels.filter((one) => one.id !== id && (team === undefined || one.team === null || one.team === team) &&
    one.group !== null && sameName(one.group, group))
  const single = picked?.pick_one || (team !== undefined && others.some((one) => one.pick_one))
  return others.filter((one) => single || one.pick_one).map((one) => one.id)
}

/** The labels of an issue by number. A new one of a group that allows only one takes the old
    one off. */
function labels(list: readonly number[], to: JsonValue, { labels: all }: Named, team?: string): number[] {
  const known = (named: JsonValue) =>
    all.find((label) => label.id === named || (typeof named === 'string' && labelName(label) === named))
  const { add, remove } = addAndRemove(to)
  const more = add.map(known).filter((label) => label !== undefined)
  const less = new Set(remove.map(known).map((label) => label?.id))
  for (const label of more) for (const old of replacedBy(label.id, all, team)) less.add(old)
  const left = list.filter((id) => !less.has(id))
  return [...new Set([...left, ...more.map(({ id }) => id)])].sort((a, b) => a - b)
}

function names(list: readonly string[], to: JsonValue): string[] {
  const { add, remove } = addAndRemove(to)
  const text = (all: JsonValue[]) => all.filter((one) => typeof one === 'string')
  return changed(list, { add: text(add), remove: text(remove) })
}

/** The same word in the row and in an edit. */
export const plain = {
  title: 'title',
  type: 'type',
  area: 'area',
  cycle: 'cycle',
  estimate: 'estimate',
  priority: 'priority',
  starts_on: 'starts_on',
  due_on: 'due_on',
  project: 'project',
  parent: 'parent',
} as const

function withoutMilestone(row: IssueRow): IssueRow {
  const left = { ...row }
  delete left.milestone
  return left
}

function changedRow(row: IssueRow, { field, to }: Change, rows: Rows, basics: Named, now: number, tops: Map<JsonValue, number>): IssueRow {
  // A milestone is one of its project. The server shows none either once the issue is in another.
  if (field === 'project') return { ...withoutMilestone(row), project: to as number | null }
  if (field === 'milestone') return typeof to === 'number' ? { ...row, milestone: to } : withoutMilestone(row)
  if (Object.hasOwn(plain, field)) return { ...row, [plain[field as keyof typeof plain]]: to }
  switch (field) {
    case 'status': {
      const order = tops.get(to) ?? top(to, rows)
      tops.set(to, order - 1)
      return inStatus(row, to, order, basics, now)
    }
    case 'order':
      return typeof to === 'number' ? { ...row, order: to } : row
    case 'labels':
      return { ...row, labels: labels(row.labels, to, basics, row.team) }
    case 'owners':
      return { ...row, owners: names(row.owners, to) }
    case 'flagged': {
      const flags = row.flags.filter((flag) => flag !== 'flagged')
      return { ...row, flags: to === true ? [...flags, 'flagged'] : flags }
    }
    case 'not_stuck':
      return { ...row, flags: row.flags.filter((flag) => flag !== 'stuck') }
    default:
      return row
  }
}

const isAbout = ({ what }: Edit, id: string) => 'issue' in what && what.issue === id

/** A row with a change on top. The phone needs this one too (stage 2), so it stays exported. */
export function rowWith(row: IssueRow, op: Op, rows: Rows, basics: Named, now: number, tops = new Map<JsonValue, number>()): IssueRow {
  if (typeof op === 'string') return row
  if ('edit' in op) {
    return op.edit
      .filter((edit) => isAbout(edit, row.id))
      .flatMap(({ changes }) => changes)
      .reduce((so, change) => changedRow(so, change, rows, basics, now, tops), row)
  }
  if ('owner' in op && typeof op.owner === 'object' && 'place' in op.owner && op.owner.place.id === row.id) {
    const { status, after } = op.owner.place
    return inStatus(row, status, below(after, status, row.id, rows), basics, now)
  }
  return row
}

/** What an edit names, as basics has it. */
export function thingOf({ projects, crew, labels, teams }: Basics, what: What): object | undefined {
  if ('project' in what) return projects.find(({ id }) => id === what.project)
  if ('crew' in what) return crew.find(({ id }) => id === what.crew)
  if ('team' in what) return teams.find(({ prefix }) => prefix === what.team)
  if ('label' in what) return labels.find(({ id }) => id === what.label)
  if ('status' in what) return teams.flatMap(({ statuses }) => statuses).find(({ id }) => id === what.status)
  return undefined
}

// The same edits that the server will put into basics. Leave the server's copy untouched
// so a refusal shows it again, including any changes that came while we waited.
export function basicsWith(basics: Basics, { what, changes }: Edit): Basics {
  const withChanges = <T extends object>(item: T) => {
    const next = { ...item }
    for (const { field, to } of changes) {
      // An unset look or a team’s disabled cycles and estimates may be omitted.
      if (!Object.hasOwn(item, field) && field !== 'look' && field !== 'cycles' && field !== 'estimates' && field !== 'reviewers' && !field.startsWith('orchestrator_')) continue
      // One line of them, and the rest stay as they are.
      if (field === 'who_checks') {
        const line = asLine(to)
        const names = new Map(basics.projects.map(({ id, name }) => [id, name]))
        if (line && 'who_checks' in next) Object.assign(next, { who_checks: withLine(next.who_checks as WhoChecksLine[], line, names) })
        continue
      }
      if (field === 'orchestrator') Object.assign(next, { shown_name: null, orchestrator_model: null, orchestrator_face: null, orchestrator_tuning: {} })
      Object.assign(next, { [field]: field === 'labels' && 'labels' in next ? labels(next.labels as number[], to, basics) : to })
    }
    return next
  }
  const { projects, crew, labels: all, teams } = basics
  if ('project' in what) return { ...basics, projects: projects.map((one) => one.id === what.project ? withChanges(one) : one) }
  if ('crew' in what) return { ...basics, crew: crew.map((one) => one.id === what.crew ? withChanges(one) : one) }
  if ('team' in what) return { ...basics, teams: teams.map((one) => one.prefix === what.team ? withChanges(one) : one) }
  if ('label' in what) {
    const edited = all.find(({ id }) => id === what.label)
    if (!edited) return basics
    const next = withChanges(edited)
    const group = changes.some(({ field }) => field === 'pick_one') && next.group !== null
    return { ...basics, labels: all.map((one) => {
      if (one === edited) return next
      return group && one.team === next.team && one.group === next.group ? { ...one, pick_one: next.pick_one } : one
    }) }
  }
  if ('status' in what) {
    return { ...basics, teams: teams.map((team) => {
      const index = team.statuses.findIndex(({ id }) => id === what.status)
      const old = team.statuses[index]
      if (!old) return team
      const statuses = [...team.statuses]
      const position = changes.find(({ field }) => field === 'position')?.to
      statuses.splice(index, 1)
      statuses.splice(typeof position === 'number' ? position : index, 0, withChanges(old))
      return { ...team, statuses }
    }) }
  }
  return basics
}

/** The lines of "Done means" as an edit names them. A new one has no number yet, so it gets
    one below 0. */
function doneMeans(lines: readonly DoneMeans[], to: JsonValue, now: number): DoneMeans[] {
  if (!Array.isArray(to)) return [...lines]
  return to.map((given, i): DoneMeans => {
    const line = (given ?? {}) as { id?: number; text?: string; met?: { proof?: string } | null; still_met?: boolean }
    const old = lines.find(({ id }) => id === line.id)
    const so: DoneMeans = old ?? { id: -1 - i, text: '', met_at: null, proof: null, by: null, attachment: null, gone_file: null }
    const text = line.text ?? so.text
    if (line.still_met === false) return { ...so, text, met_at: null, proof: null, by: null, attachment: null }
    if (line.met && so.met_at === null) {
      return { ...so, text, met_at: now, proof: line.met.proof ?? null, by: 'owner' }
    }
    return { ...so, text }
  })
}

function changedView(view: IssueView, { field, to }: Change, { teams, labels: all, projects }: Named, now: number): IssueView {
  // As in the row: a milestone is one of its project.
  if (field === 'project') {
    const { milestone, ...rest } = view
    return { ...rest, project: to as number | null, ...(milestone && to === view.project && { milestone }) }
  }
  if (Object.hasOwn(plain, field)) return { ...view, [plain[field as keyof typeof plain]]: to }
  switch (field) {
    case 'milestone': {
      const its = projects.find(({ id }) => id === view.project)?.milestones?.find(({ id }) => id === to)
      const left = { ...view }
      delete left.milestone
      return its ? { ...left, milestone: its } : left
    }
    case 'description':
      return { ...view, description: typeof to === 'string' ? to : view.description }
    case 'estimate':
      return { ...view, estimate: typeof to === 'number' ? to : null }
    case 'touches':
      return Array.isArray(to) ? { ...view, touches: to.filter((one) => typeof one === 'string') } : view
    case 'proof_level':
      return { ...view, own_proof_level: typeof to === 'string' ? to : null }
    case 'status': {
      const status = statusOf(to, { teams, labels: all, projects })
      if (!status) return view
      const finished_at = isFinished(status.kind) ? (view.finished_at ?? now) : null
      const status_since = status.name === view.status ? view.status_since : now
      return { ...view, status: status.name, status_kind: status.kind, status_since, finished_at }
    }
    case 'labels': {
      // The page names labels, but an edit names their numbers. Other teams can use the same words.
      const here = all.filter(({ team }) => team === null || team === view.team)
      const numbers = view.labels.flatMap((name) => here.find((label) => labelName(label) === name)?.id ?? [])
      const named = labels(numbers, to, { teams, labels: here, projects }, view.team)
      return { ...view, labels: named.flatMap((id) => here.filter((label) => label.id === id).map(labelName)) }
    }
    case 'owners':
      return { ...view, owners: names(view.owners, to) }
    case 'not_stuck':
      return { ...view, stuck: null, stuck_at: null, stuck_by: null }
    case 'done_means':
      return { ...view, done_means: doneMeans(view.done_means, to, now) }
    default:
      return view
  }
}

/** Everything about an issue, with a change on top. The phone needs this one too (stage 2),
    so it stays exported. */
export function viewWith(view: IssueView, op: Op, basics: Named, now: number): IssueView {
  if (typeof op === 'string') return view
  if ('edit' in op) {
    const comments = new Map(
      op.edit.flatMap(({ what, changes }) =>
        'comment' in what
          ? changes.flatMap(({ field, to }) => (field === 'body' && typeof to === 'string' ? [[what.comment, to] as const] : []))
          : [],
      ),
    )
    const so = op.edit
      .filter((edit) => isAbout(edit, view.id))
      .flatMap(({ changes }) => changes)
      .reduce((now_, change) => changedView(now_, change, basics, now), view)
    if (!so.comments.some(({ id }) => comments.has(id))) return so
    return { ...so, comments: so.comments.map((one) => ({ ...one, body: comments.get(one.id) ?? one.body })) }
  }
  if ('owner' in op && typeof op.owner === 'object' && 'place' in op.owner && op.owner.place.id === view.id) {
    const { from, status } = op.owner.place
    return changedView(view, { field: 'status', from, to: status }, basics, now)
  }
  return view
}
