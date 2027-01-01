import type { IssueRow } from '../../wire/IssueRow.ts'
import { dayAt, daysTo, later } from '../../parts/days.ts'
import { finishes, flagsOf } from './flags.ts'
import { isOwn, type OwnBy, nothingKnown, type Condition, type Due, type Known, type Value, type View } from './view.ts'

export function rowsBySnooze(rows: readonly IssueRow[], mode: View['snoozed'], asleep?: ReadonlyMap<string, unknown>) {
  if (!asleep || mode === 'show') return rows
  return rows.filter(({ id }) => asleep.has(id) === (mode === 'only'))
}

function ownValues(row: IssueRow, by: OwnBy) {
  const value = row.fields?.[by.slice(4)]
  if (value === undefined) return []
  if (Array.isArray(value)) return value
  return [typeof value === 'boolean' ? String(value) : value]
}

export function ownName(known: Known, by: OwnBy, value: string | number) {
  const field = known.fields?.find((f) => f.id === Number(by.slice(4)))
  if (field?.kind === 'yes_no') return value === 'true' ? 'Yes' : 'No'
  return field?.choices.find((c) => c.id === value)?.name ?? String(value)
}

/** What the issues of a group have in common. `null` is "has none". */
export type GroupOf =
  | { by: 'stuck' }
  /** Statuses of several teams with the same name are one group. */
  | { by: 'status'; kind: string; name: string | null; statuses: number[] }
  | { by: 'who'; crew: string | null }
  | { by: 'cycle'; cycle: number | null }
  | { by: 'estimate'; size: number | null }
  | { by: 'project'; project: number | null }
  | { by: 'priority'; level: number }
  | { by: 'labels'; label: number | null }
  | { by: 'own'; name: string }
  | { by: 'area'; area: string | null }
  | { by: 'parent'; parent: string | null }
  | { by: 'nothing' }

export interface Group {
  /** Stays the same when its issues change. */
  id: string
  of: GroupOf
  rows: IssueRow[]
}

/** The issues of a view, filtered, in groups and in order. The same rows always give the
    same, in whatever order they come.

    `today` is like "2026-12-26": what is overdue changes at midnight. `known` has the names
    and the order of what the rows only have numbers of. */
export function arrange(rows: readonly IssueRow[], view: View, today: string, known: Known = nothingKnown): Group[] {
  const statuses = statusGroups(known, view.layout)
  const isBoard = view.layout === 'board'
  const goesFirst = view.groupBy === 'nothing' ? noGroups : groupsBy(view.groupBy, known, statuses)
  const isIn = fitsView(view, today, statuses.hidden)

  const found = new Map<string, Ranked>()
  const add = (group: Ranked) => {
    const there = found.get(group.id) ?? group
    found.set(group.id, there)
    return there
  }
  if (isBoard && view.groupBy === 'status') {
    for (const group of statuses.all) {
      const isUsual = usual.includes(group.of.kind) && !(finishes(group.of.kind) && view.finished === 'none')
      if (isUsual && !group.of.statuses.every((id) => statuses.hidden.has(id))) add({ ...group, rows: [] })
    }
  }
  for (const row of rows) {
    if (!isIn(row)) continue
    const isStuck = !isBoard && row.flags.includes('stuck')
    add(isStuck ? { id: 'stuck', of: { by: 'stuck' }, rank: [-1], rows: [] } : { ...goesFirst(row), rows: [] }).rows.push(row)
  }

  const order = inOrder(view.sortBy, (row) => statuses.of(row).rank)
  return [...found.values()]
    .sort((one, other) => byRank(one.rank, other.rank))
    .map(({ id, of, rows: its }) => ({ id, of, rows: its.sort(order) }))
}

// ---------- What shows ----------

export function fitsView(view: View, today: string, hidden: ReadonlySet<number>) {
  return (row: IssueRow) =>
    isRecent(row, view.finished, today) &&
    // A team that hides a status wants it on no board.
    !(view.layout === 'board' && hidden.has(row.status)) &&
    view.filter.every((condition) => holds(row, condition, today))
}

/** Whether an issue shows at all, as far as it is finished. */
export function isRecent({ status_kind, finished_at }: IssueRow, finished: View['finished'], today: string): boolean {
  if (!finishes(status_kind) || finished === 'all') return true
  if (finished === 'none') return false
  return finished_at === null || dayAt(finished_at) >= later(today, { days: -14 })
}

export function daysInStatus(since: number, today: string): number {
  return Math.max(0, daysTo(today, dayAt(since)))
}

function holds(row: IssueRow, { by, is, any }: Condition, today: string): boolean {
  if (any.length === 0) return true
  if (by === 'in_status') return (daysInStatus(row.status_since, today) > Number(any[0])) === is
  const has = valuesOf(row, by, today)
  return any.some((one) => (one === null ? has.length === 0 : has.includes(one))) === is
}

/** What an issue has of something. Nothing at all is "has none". */
export function valuesOf(row: IssueRow, by: Condition['by'], today: string): Exclude<Value, null>[] {
  if (isOwn(by)) return ownValues(row, by)
  const all = (...values: Value[]) => values.filter((one) => one !== null)
  switch (by) {
    case 'flag': return flagsOf(row, today)
    case 'status': return [row.status]
    case 'in_status': return [daysInStatus(row.status_since, today)]
    case 'who': return all(row.claim?.crew ?? null)
    case 'priority': return [row.priority]
    case 'label': return row.labels
    case 'due': return all(dueOf(row, today))
    case 'owner': return row.owners
    case 'type': return all(row.type)
    case 'area': return all(row.area)
    case 'cycle': return all(row.cycle ?? null)
    case 'estimate': return all(row.estimate ?? null)
    case 'project': return all(row.project)
    case 'milestone': return all(row.milestone ?? null)
  }
}

/** An issue that is finished has none of these once its day is over: 'overdue' would be wrong. */
function dueOf({ due_on, status_kind }: IssueRow, today: string): Due | 'over' | null {
  if (due_on === null) return null
  const days = daysTo(due_on, today)
  if (days < 0) return finishes(status_kind) ? 'over' : 'overdue'
  return days === 0 ? 'today' : days <= 7 ? 'week' : 'later'
}

// ---------- Groups ----------

/** By its parts, the first one that differs counts. A number is before a word. */
type Rank = readonly (number | string)[]
interface Place<Of extends GroupOf = GroupOf> {
  id: string
  of: Of
  rank: Rank
}
type Ranked = Place & { rows: IssueRow[] }

/** After everything that has a name. */
const LAST = Number.MAX_SAFE_INTEGER
/** Names in their order: "Agent 2" is before "agent 10". */
export const words = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })

function byRank(one: Rank, other: Rank): number {
  for (let i = 0; i < Math.max(one.length, other.length); i++) {
    const [a = -1, b = -1] = [one[i], other[i]]
    if (a === b) continue
    if (typeof a === 'number' && typeof b === 'number') return a - b
    if (typeof a === 'string' && typeof b === 'string') {
      const by = words.compare(a, b)
      // Two names that only differ in big and small letters still have an order.
      if (by !== 0) return by
      return a < b ? -1 : 1
    }
    return typeof a === 'number' ? (a === LAST ? 1 : -1) : b === LAST ? -1 : 1
  }
  return 0
}

/** A board goes the way that the work goes. A list has first what is being worked on. */
const kindOrder = {
  board: ['triage', 'backlog', 'todo', 'progress', 'review', 'needs_check', 'done', 'canceled', 'duplicate'],
  list: ['progress', 'review', 'needs_check', 'todo', 'backlog', 'triage', 'done', 'canceled', 'duplicate'],
}
/** A board has these columns even if nothing is in them. */
const usual = ['todo', 'progress', 'review', 'needs_check', 'done']

export type OfStatus = Extract<GroupOf, { by: 'status' }>

function columnOf(kind: string, name: string): string {
  return `status ${kind} ${name.toLowerCase()}`
}

/** A team can hide a status, and then no board has its issues. With this they are there, for
    the columns that `isShown` says, by the ID of the group. */
export function withHidden(known: Known, isShown: (column: string) => boolean): Known {
  if (!known.teams.some(({ statuses }) => statuses.some(({ hidden }) => hidden))) return known
  const teams = known.teams.map((team) => ({
    ...team,
    statuses: team.statuses.map((status) => (status.hidden && isShown(columnOf(status.kind, status.name)) ? { ...status, hidden: false } : status)),
  }))
  return { ...known, teams }
}

function statusGroups({ teams }: Known, layout: View['layout']) {
  const order = layout === 'board' ? kindOrder.board : kindOrder.list
  const kindRank = (kind: string) => (order.includes(kind) ? order.indexOf(kind) : order.length)
  const groups = new Map<string, Place<OfStatus>>()
  const byNumber = new Map<number, Place<OfStatus>>()
  const hidden = new Set<number>()
  for (const { statuses } of teams) {
    for (const { id, name, kind, hidden: isHidden } of statuses) {
      // Its place among those of its own kind. A team may have more of another kind.
      const at = statuses.filter((one) => one.kind === kind).findIndex((one) => one.id === id)
      const key = columnOf(kind, name)
      const group = groups.get(key) ?? { id: key, of: { by: 'status', kind, name, statuses: [] }, rank: [kindRank(kind), at, name] }
      group.of.statuses.push(id)
      groups.set(key, group)
      byNumber.set(id, group)
      if (isHidden) hidden.add(id)
    }
  }
  return {
    all: [...groups.values()],
    hidden,
    of: ({ status, status_kind }: IssueRow): Place<OfStatus> =>
      byNumber.get(status) ?? {
        id: `status ${String(status)}`,
        of: { by: 'status', kind: status_kind, name: null, statuses: [status] },
        rank: [kindRank(status_kind), LAST, status],
      },
  }
}

/** The statuses of all teams, each name once, in the order of a list. */
export function statusesOf(known: Known): OfStatus[] {
  const { all } = statusGroups(known, 'list')
  return all.sort((one, other) => byRank(one.rank, other.rank)).map(({ of }) => of)
}

const noGroups = (): Place => ({ id: 'nothing', of: { by: 'nothing' }, rank: [0] })

/** Where an issue goes. */
function groupsBy(
  by: Exclude<View['groupBy'], 'nothing'>,
  known: Known,
  statuses: ReturnType<typeof statusGroups>,
): (row: IssueRow) => Place {
  const { projects, labels } = known
  if (isOwn(by)) return (row) => {
    const [value] = ownValues(row, by)
    const name = value === undefined ? 'No value' : ownName(known, by, value)
    return { id: value === undefined ? by : `${by} ${String(value)}`, of: { by: 'own', name }, rank: [value ?? LAST] }
  }
  /** Its name says where it stands, and those without one are at the end. */
  const place = (of: GroupOf, value: string | number | null, name: string | null = null): Place => ({
    id: value === null ? of.by : `${of.by} ${String(value)}`,
    of,
    rank: value === null ? [LAST] : [name ?? value, value],
  })
  if (typeof by === 'object') {
    const names = new Map(labels.map(({ id, name }) => [id, name]))
    const counts = new Set(labels.filter(({ group }) => by.labels === null || group === by.labels).map(({ id }) => id))
    return (row) => {
      const label = row.labels.find((id) => counts.has(id) || (by.labels === null && !names.has(id))) ?? null
      return place({ by: 'labels', label }, label, label === null ? null : names.get(label))
    }
  }
  switch (by) {
    case 'status': return statuses.of
    case 'who': return ({ claim }) => place({ by, crew: claim?.crew ?? null }, claim?.crew ?? null)
    case 'cycle': {
      const numbers = new Map(known.teams.flatMap((team) => (team.cycle_choices ?? []).map(([id, number]) => [id, number] as const)))
      return ({ team, cycle }) => ({
        ...place({ by, cycle: cycle ?? null }, cycle ?? null),
        rank: cycle == null ? [LAST] : [team, numbers.get(cycle) ?? cycle, cycle],
      })
    }
    case 'estimate': return ({ estimate: size = null }) => place({ by, size }, size)
    case 'project': {
      const names = new Map(projects.map(({ id, name }) => [id, name]))
      return ({ project }) => place({ by, project }, project, project === null ? null : names.get(project))
    }
    case 'priority': return ({ priority: level }) => ({ id: `priority ${String(level)}`, of: { by, level }, rank: [urgency(level)] })
    case 'area': return ({ area }) => place({ by, area }, area)
    case 'parent': return ({ parent }) => place({ by, parent }, parent)
  }
}

// ---------- Order ----------

/** 1 is urgent, and none comes after low. */
function urgency(level: number): number {
  return level === 0 ? LAST : level
}

type Compare = (one: IssueRow, other: IssueRow) => number

function inOrder(sortBy: View['sortBy'], statusRank: (row: IssueRow) => Rank): Compare {
  const number = (id: string) => Number(id.slice(id.lastIndexOf('-') + 1))
  const byId: Compare = (one, other) =>
    one.team === other.team ? number(one.id) - number(other.id) : one.team < other.team ? -1 : 1
  // The order by hand is one within a status. So where several are together, that comes first.
  const byHand: Compare = (one, other) =>
    (one.status === other.status ? 0 : byRank(statusRank(one), statusRank(other))) || one.order - other.order
  const first: Record<View['sortBy'], Compare> = {
    hand: byHand,
    cycle: (one, other) => (one.cycle ?? Number.MAX_SAFE_INTEGER) - (other.cycle ?? Number.MAX_SAFE_INTEGER),
    // The biggest first: that is what to look at.
    estimate: (one, other) => (other.estimate ?? -1) - (one.estimate ?? -1),
    in_status: (one, other) => one.status_since - other.status_since,
    priority: (one, other) => urgency(one.priority) - urgency(other.priority),
    updated: (one, other) => other.updated_at - one.updated_at,
    created: (one, other) => other.created_at - one.created_at,
    // The number goes on where two came in the same moment.
    oldest: (one, other) => one.created_at - other.created_at || byId(one, other),
    due: (one, other) => {
      const [a, b] = [one.due_on ?? '9999', other.due_on ?? '9999']
      return a === b ? 0 : a < b ? -1 : 1
    },
    title: (one, other) => words.compare(one.title, other.title),
  }
  const compare: Compare = isOwn(sortBy)
    ? (one, other) => byRank([ownValues(one, sortBy)[0] ?? LAST], [ownValues(other, sortBy)[0] ?? LAST])
    : first[sortBy]
  return (one, other) => compare(one, other) || byHand(one, other) || byId(one, other)
}
