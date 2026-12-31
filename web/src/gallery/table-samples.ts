import { pickedColors } from '../icons/marks.tsx'
import { later } from '../parts/days.ts'
import type { NewOwnField, OwnField, OwnValue, OwnValues } from '../screens/table/own.ts'
import type { IssueRow } from '../wire/IssueRow.ts'
import { known as usuallyKnown, madeUp, many, today } from './made-up.ts'

// Issues that nobody has, with fields that nobody made: those of the drawing `PlanTable`.

const field = (id: number, name: string, kind: OwnField['kind'], choices: NewOwnField['choices'] = []): OwnField => ({
  id, team: null, name, kind, agents_may_set: true, position: id,
  choices: choices.map((choice, i) => ({ ...choice, id: id * 10 + i, position: i })),
})

const [ochre, sky, plum, moss, rust, , stone] = pickedColors

export const fields: OwnField[] = [
  field(1, 'How much it helps', 'one_of', [{ name: 'A lot', color: moss }, { name: 'Some', color: sky }, { name: 'A little', color: stone }]),
  field(2, 'Hours saved', 'number'),
  field(3, 'Show me first', 'yes_no'),
]
/** One of every other kind, so that the table can have 25 columns. */
export const moreFields: OwnField[] = [
  field(4, 'Notes', 'text'), field(5, 'Look again', 'date'), field(6, 'Link', 'link'),
  field(7, 'Where it shows', 'some_of', [{ name: 'Mac', color: ochre }, { name: 'Phone', color: plum }, { name: 'Everywhere', color: rust }]),
  field(8, 'Cost', 'number'),
]

export type OwnRow = IssueRow & { fields: OwnValues }

const ALOT = 10
const SOME = 11
const LITTLE = 12
type Line = [number: number, kind: string, crew: string | null, due: number | null, helps: number | null, hours: number, first: boolean, title: string]
const lines: Line[] = [
  [21, 'progress', 'agent-c', -2, ALOT, 12, true, 'Bring issues over from another tracker'],
  [14, 'progress', 'agent-a', 2, ALOT, 6, false, 'Two agents can’t claim the same issue'],
  [15, 'progress', 'agent-b', 2, null, 4, true, 'Waiting on you inbox'],
  [34, 'progress', 'agent-d', 4, SOME, 3, false, 'Match labels and people to ours'],
  [33, 'progress', null, 4, LITTLE, 2, false, 'Bring over closed and archived issues'],
  [12, 'review', 'agent-b', 2, SOME, 5, true, 'Drag a card between columns'],
  [28, 'review', 'agent-a', 3, ALOT, 8, false, 'Work without the internet, catch up later'],
  [9, 'review', null, 4, LITTLE, 3, true, 'Draw the pencil icon set'],
  [23, 'todo', null, -2, SOME, 2, false, 'Show pull request checks on the card'],
  [37, 'todo', null, 4, LITTLE, 4, false, 'Drag a card between columns with the keyboard'],
  [35, 'todo', null, 5, ALOT, 2, true, 'Compare both sides and list anything missing'],
  [36, 'todo', null, 9, SOME, 1, true, 'Review the whole import'],
  [17, 'todo', null, 10, ALOT, 4, false, 'Claims expire when an agent goes quiet'],
  [13, 'todo', null, 12, ALOT, 9, true, 'Name an agent’s branch after its issue'],
  [19, 'todo', null, null, SOME, 3, false, 'Look for duplicates before filing a new issue'],
]

const like = (number: number): IssueRow => {
  const its = madeUp.find(({ id }) => id === `TST-${String(number)}`) ?? madeUp.find(({ id }) => id === 'TST-17')
  if (!its) throw new Error('The made-up issues have changed.')
  return its
}

/** An empty field isn't there at all. */
const values = (all: readonly (readonly [number, OwnValue | null | undefined])[]): OwnValues =>
  Object.fromEntries(all.flatMap(([id, value]) => (value == null ? [] : [[String(id), typeof value === 'object' ? [...value] : value] as const])))

export const ownRows: OwnRow[] = lines.map(([number, kind, crew, due, helps, hours, first, title], i) => {
  const { statuses } = usuallyKnown.teams[0] ?? { statuses: [] }
  const now = Date.now()
  return {
    ...like(number), id: `TST-${String(number)}`, title, order: i, status_kind: kind, status: statuses.find((one) => one.kind === kind)?.id ?? 1,
    claim: crew === null ? null : { crew, kind: 'work', since: now - 600_000, last_heard: now - 60_000, running_quiet: false, ends_at: now + 29 * 60_000 },
    due_on: due === null ? null : later(today, { days: due }), finished_at: null, flags: number === 21 ? ['stuck'] : [],
    fields: values([[1, helps], [2, hours], [3, first || null]]),
  }
})

/** So many issues, with something in most of the fields. */
export function manyOwn(count: number): OwnRow[] {
  return many(count).map((row, i) => {
    const all: [number, OwnValue | null][] = [
      [1, i % 4 === 3 ? null : 10 + (i % 4)], [2, i % 5 === 0 ? null : (i % 40) / 2], [3, i % 3 === 0],
      [4, i % 2 === 0 ? `A note about ${row.id}` : null], [5, i % 6 === 0 ? later(today, { days: i % 90 }) : null],
      [6, i % 7 === 0 ? `https://example.com/${String(i)}` : null], [7, i % 3 === 1 ? [70, 72] : null], [8, i % 9],
    ]
    return { ...row, fields: values(all) }
  })
}
