import { expect, test } from 'vitest'
import { quoteFromRows } from './changes.tsx'
import { compare, folded, linesOf, named } from './compare.ts'

const text = (...lines: (string | number)[]) => lines.map((line) => `${String(line)}\n`).join('')
const upTo = (last: number) => Array.from({ length: last }, (_, i) => i + 1)

test('a line keeps its name while others come and go, so whoever reads keeps their place', () => {
  const before = text(...upTo(40))
  const first = named(text(...upTo(29), 'new', ...upTo(40).slice(30)))
  const second = named(text('top', ...upTo(29), 'newer', ...upTo(40).slice(30)), first)
  const idOf = (now: typeof first, line: string) => compare(before, now, false).rows.find(({ left }) => left?.text === line && left.after !== undefined)?.id
  for (const line of ['1\n', '29\n', '31\n', '40\n']) expect(idOf(second, line)).toBe(idOf(first, line))

  // Three lines stay around the change, and the rest opens when somebody wants it.
  const { rows, added, removed } = compare(before, first, true)
  expect([added, removed]).toEqual([1, 1])
  expect(rows[29]).toMatchObject({ left: { before: 30, text: '30\n' }, right: { after: 30, text: 'new\n' } })
  const unified = compare(before, first, false).rows
  const texts = { before: linesOf(before), now: first.lines }
  expect(quoteFromRows(unified, { start: 29, end: 30 }, texts)).toEqual({ side: 'now', from: 30, to: 30, code: 'new' })
  expect(quoteFromRows(unified, { start: 29, end: 29 }, texts)).toEqual({ side: 'before', from: 30, to: 30, code: '30' })
  const sizes = (opened: ReadonlySet<string>) => folded(rows, opened).map((one) => ('folded' in one ? one.folded.length : 1))
  expect(sizes(new Set())).toEqual([26, 1, 1, 1, 1, 1, 1, 1, 7])
  expect(sizes(new Set(rows.slice(0, 26).map(({ id }) => id)))).toEqual([...Array.from({ length: 33 }, () => 1), 7])
})
