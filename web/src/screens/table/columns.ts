import { createElement, type ComponentType, type ReactElement } from 'react'
import type { IconName } from '../../icons/icons.ts'
import { LabelDot, PriorityMark, ProjectMark, StatusMark } from '../../icons/marks.tsx'
import type { Edit } from '../../wire/Edit.ts'
import type { Field } from '../../wire/Field.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { statusesOf, words } from '../issues/arrange.ts'
import { choicesFor, labelChoices, NONE, projectChoices, type Choice } from '../issues/choices.tsx'
import { addsUp, scaleOf } from '../estimates/scale.ts'
import { onAndOff, pickedLabels, toEstimate, toPriority, toProject, toStatus } from '../issues/edits.ts'
import type { Known } from '../issues/view.ts'
import { CountCell, DayCell, DoneCell, EstimateCell, IdCell, LabelsCell, LinkCell, NamesCell, NumberCell, OwnChoicesCell, PriorityCell, ProjectCell, StatusCell, TextCell, TitleCell, WaitedCell, WhenCell, WhoCell } from './cells.tsx'
import type { Compare, TableChoice } from './order.ts'
import { ownEdit, ownValue, type OwnField } from './own.ts'
import { typeName, typesOf } from '../said/said.ts'
import { isOfTeam } from '../issues/of-team.ts'

// Every column of the table, in one list. What stands in a cell, what can be done there, how
// it is sorted and what is added up in the head of a group: all of it is said here, and
// nowhere else. So another column is another entry, and nothing more.

/** What a cell of one value has. A day is "2026-12-26". */
export type Plain = string | number | boolean | null
/** What was ticked, and whether it is on now, by the IDs of the choices. */
export type Turned = ReadonlyMap<string, boolean>

/** What can be done in a cell. `edits` leaves out the issues that are so already. */
export type Changes =
  | {
      as: 'text' | 'number' | 'link' | 'day' | 'yes_no'
      value: (row: IssueRow) => Plain
      edits: (rows: readonly IssueRow[], to: Plain) => Edit[]
      /** Several issues never get the same one. */
      isOfOne?: true
      /** Why it can't be empty. */
      needed?: string
    }
  | {
      as: 'one'
      /** `rows`: those that change. `all`: every issue there is, for what has no list of its own. */
      choices: (rows: readonly IssueRow[], known: Known, all: readonly IssueRow[]) => Choice[]
      /** The `id` of its choice. */
      value: (row: IssueRow, known: Known) => string | null
      edits: (rows: readonly IssueRow[], to: Choice, known: Known) => Edit[]
      /** Why none can be chosen for these. */
      off?: (rows: readonly IssueRow[], known: Known) => string | undefined
      /** Another choice can be made there. */
      canAdd?: true
    }
  | {
      as: 'some'
      choices: (rows: readonly IssueRow[], known: Known) => Choice[]
      value: (row: IssueRow) => string[]
      edits: (rows: readonly IssueRow[], turned: Turned, known: Known) => Edit[]
      canAdd?: true
    }

export interface CellProps {
  row: IssueRow
  column: Column
}

export interface Column {
  /** It is kept in the view, so it stays the same for good. */
  id: string
  name: string
  /** The mark of its kind, for a field of the owner's own. */
  icon?: IconName
  /** What stands before its name in the list of columns, for one that Nonlinear has. */
  sign?: IconName | ReactElement
  /** In pixels, until somebody changes it. The title takes what the others leave. */
  width: number
  /** The same in a small window, if it is another one there. */
  narrow?: number
  /** Numbers stand at the right, and a box to tick in the middle. */
  side?: 'right' | 'middle'
  Cell: ComponentType<CellProps>
  compare: (known: Known) => Compare
  /** Without it nothing can be changed there, and a press opens the issue. */
  change?: Changes
  /** What the head of a group adds up. */
  sum?: (row: IssueRow) => number | null
  /** Without it all of them can be added up. */
  addsUp?: (known: Known, rows: readonly IssueRow[]) => boolean
  own?: OwnField
}

/** Always on the left, and never moved: they say which issue it is. */
export const TITLE = 'title'
export const ID = 'id'

const change = (row: IssueRow, field: Field, from: JsonValue, to: JsonValue): Edit => ({ what: { issue: row.id }, changes: [{ field, from, to }] })

/** For a field with one plain value. */
const plainly = (field: 'title' | 'starts_on' | 'due_on' | 'type' | 'area') => (rows: readonly IssueRow[], to: Plain) =>
  rows.filter((row) => row[field] !== to).map((row) => change(row, field, row[field], to))

/** The smaller number, or the word that is first in an alphabet, comes first. */
const by = (of: (row: IssueRow, known: Known) => string | number | null) => (known: Known): Compare => ({
  of: (one, other) => {
    const [a, b] = [of(one, known) ?? '', of(other, known) ?? '']
    return typeof a === 'number' && typeof b === 'number' ? a - b : words.compare(String(a), String(b))
  },
  isEmpty: (row) => of(row, known) === null,
})

/** A filter needs only what some issue has. Here one can be the first of its type, as on its page. */
const typeChoices = (rows: readonly IssueRow[], known: Known, all: readonly IssueRow[]): Choice[] => {
  const prefixes = new Set(rows.map(({ team }) => team))
  return [
    ...typesOf(known.teams.filter(({ prefix }) => prefixes.has(prefix)), all.filter(({ team }) => prefixes.has(team)))
      .map((type): Choice => ({ id: type, values: [type], name: typeName(type), icon: 'shape' })),
    ...choicesFor('type', [], known),
  ]
}

const oneOfTexts = (field: 'type' | 'area', none: string): Changes => ({
  as: 'one',
  choices: (rows, known, all) => (field === 'area' ? choicesFor(field, all, known) : typeChoices(rows, known, all)).map((choice) => (choice.id === NONE ? { ...choice, name: none } : choice)),
  value: (row) => row[field] ?? NONE,
  edits: (rows, { values: [to = null] }) => plainly(field)(rows, to),
})

const statusChange: Changes = {
  as: 'one',
  choices: (rows, known) => {
    // Only what each of their teams has.
    const teams = known.teams.filter(({ prefix }) => rows.some(({ team }) => team === prefix))
    return choicesFor('status', rows, { ...known, teams })
      .filter(({ values }) => teams.every(({ statuses }) => statuses.some(({ id, hidden }) => !hidden && values.includes(id))))
  },
  value: ({ status }, known) => choicesFor('status', [], known).find(({ values }) => values.includes(status))?.id ?? null,
  edits: (rows, { values }, known) => toStatus(rows, values.filter((one) => typeof one === 'number'), known),
}

/** The labels or the owners of an issue after some were turned on or off. */
function turnedOf<T extends string | number>(before: readonly T[], turned: Turned, asId: (id: string) => T): T[] {
  const on = [...turned].flatMap(([id, isOn]) => (isOn && !before.includes(asId(id)) ? [asId(id)] : []))
  return [...before.filter((one) => turned.get(String(one)) !== false), ...on]
}

/** One edit for each issue that changes. It says what was seen there. */
const several = <T extends string | number>(field: 'labels' | 'owners', of: (row: IssueRow) => readonly T[], next: (before: readonly T[], turned: Turned, known: Known, team: string) => readonly T[]) =>
  (rows: readonly IssueRow[], turned: Turned, known: Known) =>
    rows.flatMap((row) => {
      const before = of(row)
      const { add, remove } = onAndOff(before, next(before, turned, known, row.team))
      return add.length + remove.length === 0 ? [] : [change(row, field, { add: [...before], remove: [] }, { add, remove })]
    })

/** Where a number of an issue comes from: `TST-14` is 14. */
const numberOf = ({ id }: IssueRow) => Number(id.slice(id.lastIndexOf('-') + 1))
const urgency = ({ priority }: IssueRow) => (priority === 0 ? null : priority)

const builtIn: readonly Column[] = [
  { id: ID, name: 'ID', width: 70, Cell: IdCell, compare: () => ({ of: (one, other) => words.compare(one.team, other.team) || numberOf(one) - numberOf(other), isEmpty: () => false }) },
  {
    id: TITLE, name: 'Issue', width: 330, Cell: TitleCell, compare: by(({ title }) => title),
    change: { as: 'text', value: ({ title }) => title, edits: plainly('title'), isOfOne: true, needed: 'Enter an issue title.' },
  },
  {
    id: 'status', name: 'Status', sign: createElement(StatusMark, { kind: 'todo', size: 15, silent: true }), width: 118, Cell: StatusCell, change: statusChange,
    compare: (known) => {
      const order = new Map(statusesOf(known).flatMap(({ statuses }, i) => statuses.map((id) => [id, i])))
      return by(({ status }) => order.get(status) ?? order.size)(known)
    },
  },
  { id: 'who', name: 'Claimed by', sign: 'crew', width: 112, narrow: 122, Cell: WhoCell, compare: by(({ claim }) => claim?.crew ?? null) },
  { id: 'start', name: 'Starts', sign: 'calendar', width: 80, narrow: 76, Cell: DayCell, compare: by(({ starts_on }) => starts_on), change: { as: 'day', value: ({ starts_on }) => starts_on, edits: plainly('starts_on') } },
  { id: 'due', name: 'Due', sign: 'calendar', width: 80, narrow: 76, Cell: DayCell, compare: by(({ due_on }) => due_on), change: { as: 'day', value: ({ due_on }) => due_on, edits: plainly('due_on') } },
  {
    id: 'priority', name: 'Priority', sign: createElement(PriorityMark, { level: 2, size: 15, silent: true }), width: 112, Cell: PriorityCell, compare: by(urgency),
    change: {
      as: 'one', choices: (rows, known) => choicesFor('priority', rows, known), value: ({ priority }) => String(priority),
      edits: (rows, { values: [to] }) => toPriority(rows, Number(to)),
    },
  },
  {
    id: 'labels', name: 'Labels', sign: 'tag', width: 168, Cell: LabelsCell,
    compare: by(({ labels: [first] }, known) => known.labels.find(({ id }) => id === first)?.name ?? null),
    change: {
      as: 'some',
      choices: (rows, known) => labelChoices({ ...known, labels: known.labels.filter(({ team }) => team === null || rows.every((row) => row.team === team)) }),
      value: ({ labels }) => labels.map(String),
      edits: several('labels', ({ labels }) => labels, (before, turned, known, team) => pickedLabels(known.labels, turnedOf(before, turned, Number), before, team)),
    },
  },
  {
    id: 'project', name: 'Project', sign: createElement(ProjectMark, { color: 'mut', size: 15 }), width: 156, Cell: ProjectCell,
    compare: by(({ project }, known) => known.projects.find(({ id }) => id === project)?.name ?? null),
    change: {
      as: 'one',
      // Teams can share a project.
      choices: (rows, known) => [
        ...projectChoices({ ...known, projects: known.projects.filter((one) => rows.every((row) => isOfTeam(one, row.team))) }),
        { id: NONE, values: [null], name: 'No project', icon: 'close' },
      ],
      value: ({ project }) => (project === null ? NONE : String(project)),
      edits: (rows, { values: [to = null] }) => toProject(rows, to === null ? null : Number(to)),
    },
  },
  {
    id: 'owners', name: 'Owner', sign: 'person', width: 124, Cell: NamesCell, compare: by(({ owners: [first] }) => first ?? null),
    change: {
      as: 'some', choices: (rows, known) => choicesFor('owner', rows, known).filter(({ id }) => id !== NONE), value: ({ owners }) => owners,
      edits: several('owners', ({ owners }) => owners, (before, turned) => turnedOf(before, turned, String)),
    },
  },
  { id: 'type', name: 'Type', sign: 'shape', width: 104, Cell: TextCell, compare: by(({ type }) => type), change: oneOfTexts('type', 'No type') },
  { id: 'area', name: 'Area', sign: 'folder', width: 104, Cell: TextCell, compare: by(({ area }) => area), change: oneOfTexts('area', 'No area') },
  {
    // With any number the choices are those that the team uses. A new one comes from the issue's menu or its page.
    id: 'estimate', name: 'Estimate', sign: 'number', width: 92, side: 'right', Cell: EstimateCell, compare: by(({ estimate }) => estimate ?? null),
    change: {
      as: 'one',
      off: ([first, ...others], known) => {
        if (others.some(({ team }) => team !== first?.team)) return 'Select issues from one team to change their estimates.'
        return scaleOf(known, first?.team) ? undefined : 'This team doesn’t use estimates. Choose a scale in its settings.'
      },
      choices: ([first], known, all) => {
        const scale = scaleOf(known, first?.team)
        const used = scale?.scale === 'any' ? all.filter(({ team }) => team === first?.team) : []
        return choicesFor('estimate', used, { ...known, teams: known.teams.filter(({ prefix }) => prefix === first?.team) })
      },
      value: ({ estimate }) => (estimate == null ? NONE : String(estimate)),
      edits: (rows, { values: [to = null] }) => toEstimate(rows, to === null ? null : Number(to)),
    },
    sum: ({ estimate }) => estimate ?? null, addsUp,
  },
  { id: 'parent', name: 'Part of', sign: 'link', width: 92, Cell: TextCell, compare: by(({ parent }) => parent) },
  { id: 'done_means', name: 'Done means', sign: 'check', width: 108, side: 'right', Cell: DoneCell, compare: by(({ done_means: [met, of] }) => (of === 0 ? null : met / of)) },
  { id: 'files', name: 'Files', sign: 'clip', width: 76, side: 'right', Cell: CountCell, compare: by(({ files }) => files || null) },
  { id: 'comments', name: 'Comments', sign: 'comment', width: 100, side: 'right', Cell: CountCell, compare: by(({ comments }) => comments || null) },
  { id: 'created', name: 'Created', sign: 'calendar', width: 108, Cell: WhenCell, compare: by(({ created_at }) => created_at) },
  { id: 'updated', name: 'Last changed', sign: 'calendar', width: 118, Cell: WhenCell, compare: by(({ updated_at }) => updated_at) },
  { id: 'in_status', name: 'Time in status', sign: 'away', width: 148, Cell: WaitedCell, compare: () => ({ of: (one, other) => other.status_since - one.status_since, isEmpty: () => false }) },
]

const looks: Record<OwnField['kind'], { icon: IconName; width: number; narrow?: number; side?: 'right' | 'middle'; Cell: ComponentType<CellProps> }> = {
  text: { icon: 'text', width: 168, Cell: TextCell },
  number: { icon: 'number', width: 118, narrow: 84, side: 'right', Cell: NumberCell },
  date: { icon: 'calendar', width: 104, Cell: DayCell },
  yes_no: { icon: 'todo', width: 128, side: 'middle', Cell: TextCell },
  person: { icon: 'person', width: 166, Cell: OwnChoicesCell },
  one_of: { icon: 'tag', width: 166, narrow: 112, Cell: OwnChoicesCell },
  some_of: { icon: 'several', width: 176, Cell: OwnChoicesCell },
  link: { icon: 'link', width: 168, Cell: LinkCell },
}

/** A field of the owner's own as a column. */
function ownColumn(field: OwnField): Column {
  const of = (row: IssueRow) => ownValue(row, field)
  const plain = (row: IssueRow) => of(row) as Plain
  const ids = (row: IssueRow) => (of(row) as readonly number[] | null) ?? []
  const place = new Map(field.choices.map(({ id, position }) => [id, position]))
  const set = (rows: readonly IssueRow[], to: Plain) => rows.filter((row) => plain(row) !== to).map((row) => ownEdit(row, field, plain(row), to))
  const { icon, width, narrow, side, Cell } = looks[field.kind]
  const column = { id: `own ${String(field.id)}`, name: field.name, icon, width, Cell, own: field, ...(side && { side }), ...(narrow !== undefined && { narrow }) }
  switch (field.kind) {
    case 'number':
      return { ...column, compare: by((row) => plain(row) as number | null), change: { as: 'number', value: plain, edits: set }, sum: (row) => plain(row) as number | null }
    case 'yes_no':
      // One that nobody has said yes to isn't ticked, and that looks the same as "no".
      return { ...column, compare: by((row) => (plain(row) === true ? 0 : 1)), change: { as: 'yes_no', value: (row) => plain(row) === true, edits: (rows, to) => set(rows.filter((row) => (plain(row) === true) !== to), to ? true : null) } }
    case 'person':
    case 'one_of':
      return {
        ...column, compare: by((row) => place.get(plain(row) as number) ?? null),
        change: {
          as: 'one', canAdd: true, choices: () => ownChoices(field), value: (row) => (plain(row) === null ? null : String(plain(row))),
          edits: (rows, { values: [to = null] }) => set(rows, to),
        },
      }
    case 'some_of':
      return {
        ...column,
        compare: by((row) => ids(row).reduce<number | null>((least, id) => {
          const position = place.get(id)
          return position === undefined ? least : Math.min(least ?? position, position)
        }, null)),
        change: {
          as: 'some', canAdd: true, choices: () => ownChoices(field), value: (row) => ids(row).map(String),
          edits: (rows, turned) =>
            rows.flatMap((row) => {
              const { add, remove } = onAndOff(ids(row), turnedOf(ids(row), turned, Number))
              return add.length + remove.length === 0 ? [] : [ownEdit(row, field, { add: [...ids(row)], remove: [] }, { add, remove })]
            }),
        },
      }
    case 'date': return { ...column, compare: by((row) => plain(row) as string | null), change: { as: 'day', value: plain, edits: set } }
    case 'text': case 'link': return { ...column, compare: by((row) => plain(row) as string | null), change: { as: field.kind, value: plain, edits: set } }
  }
}

export function ownChoices({ choices }: OwnField): Choice[] {
  return choices.filter((one) => !one.retired).sort((one, other) => one.position - other.position)
    .map(({ id, name, color }) => ({ id: String(id), values: [id], name, icon: createElement(LabelDot, { color }) }))
}

/** All that there can be: the ones that Nonlinear has, and the owner's own after them. */
export function allColumns(fields: readonly OwnField[]): Column[] {
  return [...builtIn, ...[...fields].sort((one, other) => one.position - other.position).map(ownColumn)]
}

/** What shows after the ID and the title as long as nobody chose. There is less room in a small
    window: the drawing has no status there, and no box to tick. */
const usualColumns = (fields: readonly OwnField[], isNarrow: boolean): string[] =>
  [...(isNarrow ? [] : ['status']), 'who', 'due', ...allColumns(fields).filter(({ own }) => own && !(isNarrow && own.kind === 'yes_no')).map(({ id }) => id)]

export type ShownColumn = Column & { chosen: number | undefined }
type Chosen = Pick<TableChoice, 'columns' | 'hidden' | 'widths'>

const isFirst = (id: string) => id === ID || id === TITLE

/** The columns that show, from left to right. The ID and the title are always the first ones, and
    only a small window has no room for the ID. A field that is in the trash is left out. */
export function columnsShown({ columns, hidden = [], widths = {} }: Chosen, fields: readonly OwnField[], isNarrow: boolean): ShownColumn[] {
  const all = allColumns(fields)
  // One that is in neither list was made after somebody chose. Its window has just said that it
  // shows in the table.
  const isNew = ({ id, own }: Column) => own !== undefined && !columns?.includes(id) && !hidden.includes(id)
  const its = columns ? [...columns, ...all.filter(isNew).map(({ id }) => id)] : usualColumns(fields, isNarrow).filter((id) => !hidden.includes(id))
  return [...(isNarrow ? [] : [ID]), TITLE, ...its.filter((id) => !isFirst(id))].flatMap((id) => {
    const column = all.find((one) => one.id === id)
    return column ? [{ ...column, chosen: widths[id] }] : []
  })
}

/** The columns kept in the view, before a small window leaves any out by itself. */
const keptColumns = (table: Chosen, fields: readonly OwnField[]) =>
  columnsShown(table, fields, false).map((one) => one.id).filter((id) => !isFirst(id))

/** These show now, in this order, and it is noted which fields were left out by then. */
function withThese<T extends Chosen>(table: T, ids: readonly string[], fields: readonly OwnField[]): T {
  const columns = ids.filter((id) => !isFirst(id))
  return { ...table, columns, hidden: allColumns(fields).flatMap(({ id, own }) => (own && !columns.includes(id) ? [id] : [])) }
}

/** Shows a column or hides it. A new one comes where it stands in the list of all. */
export function withColumn<T extends Chosen>(table: T, id: string, isOn: boolean, fields: readonly OwnField[]): T {
  if (isFirst(id)) return table
  const order = allColumns(fields).map((one) => one.id)
  if (isOn && !order.includes(id)) return table
  const had = keptColumns(table, fields)
  if (isOn && had.includes(id)) return withThese(table, had, fields)
  const now = had.filter((one) => one !== id)
  if (!isOn) return withThese(table, now, fields)
  const before = now.findLastIndex((one) => order.indexOf(one) < order.indexOf(id))
  return withThese(table, now.toSpliced(before + 1, 0, id), fields)
}

/** Puts a column before or after another one. */
export function withMoved<T extends Chosen>(table: T, id: string, to: string, place: 'before' | 'after', fields: readonly OwnField[]): T {
  const now = keptColumns(table, fields)
  if (id === to || !now.includes(id) || !now.includes(to)) return table
  const others = now.filter((one) => one !== id)
  return withThese(table, others.toSpliced(others.indexOf(to) + (place === 'after' ? 1 : 0), 0, id), fields)
}

/** A width is only that. Which columns show stays as it was, also in a window of another size. */
export function withWidth<T extends Chosen>(table: T, id: string, width: number): T {
  return { ...table, widths: { ...table.widths, [id]: width } }
}

/** Resets one column back to its default width. */
export function withoutWidth<T extends Chosen>(table: T, id: string): T {
  if (!table.widths || !(id in table.widths)) return table
  const rest = Object.fromEntries(Object.entries(table.widths).filter(([key]) => key !== id))
  const next = { ...table }
  if (Object.keys(rest).length === 0) delete next.widths
  else next.widths = rest
  return next
}
