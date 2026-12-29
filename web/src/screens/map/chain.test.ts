import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { daysTo } from '../../parts/days.ts'
import { finishes } from '../issues/flags.ts'
import { chain, type Chain, type Measure } from './chain.ts'
import { circles, circleMade, inOrder, linked, type LinkedRow } from './links.ts'
import { chance, line, row } from './made-rows.ts'

const ids = (...numbers: number[]) => numbers.map((one) => `TST-${String(one)}`)

test('the longest chain begins with what waits for nothing', () => {
  const rows = [...line(1, 5), row('TST-9', ['TST-1']), row('TST-10', ['TST-9'])]
  expect(chain(rows, rows, 'steps')).toEqual({ ids: ids(1, 2, 3, 4, 5), length: 5, undated: 0 })
})

test('no lines, no chain, however long one issue takes', () => {
  const rows = [row('TST-1', [], { starts_on: '2026-12-01', due_on: '2026-12-30' }), row('TST-2')]
  expect(chain(rows, rows, 'days')).toEqual({ ids: [], length: 0, undated: 0 })
  expect(chain([], [], 'steps').ids).toEqual([])
})

test('a finished issue is in no chain, and what waited for it can begin one', () => {
  const rows = [row('TST-1', [], { status_kind: 'done' }), row('TST-2', ['TST-1']), row('TST-3', ['TST-2', 'TST-4']), row('TST-4', [], { status_kind: 'canceled' })]
  expect(chain(rows, rows, 'steps').ids).toEqual(ids(2, 3))
})

test('a chain goes across teams, and through what the filter hides', () => {
  const rows = [row('TST-1'), row('OTH-7', ['TST-1']), row('TST-2', ['OTH-7'])]
  expect(chain(rows, rows.filter(({ team }) => team === 'TST'), 'steps').ids).toEqual(['TST-1', 'OTH-7', 'TST-2'])
})

test('it is only looked for where something of the view is', () => {
  const rows = [...line(1, 2), ...line(11, 19)]
  expect(chain(rows, rows.slice(0, 1), 'steps').ids).toEqual(ids(1, 2))
  expect(chain(rows, [], 'steps').ids).toEqual([])
})

test('in days both the start and the due date count, and an issue without both counts as one', () => {
  const rows = [
    row('TST-1', [], { starts_on: '2026-12-14', due_on: '2026-12-18' }), row('TST-2', ['TST-1'], { due_on: '2026-12-20' }),
    row('TST-3'), row('TST-4', ['TST-3']), row('TST-5', ['TST-4']),
  ]
  expect(chain(rows, rows, 'days')).toEqual({ ids: ids(1, 2), length: 6, undated: 1 })
  expect(chain(rows, rows, 'steps').ids).toEqual(ids(3, 4, 5))
})

test('of two of the same length, the more urgent first issue counts, then the lower number', () => {
  const rows = (two: number, one = 0) => [
    row('TST-20', [], { priority: two }), row('TST-21', ['TST-20']), row('TST-3', [], { priority: one }), row('TST-4', ['TST-3']),
  ]
  expect(chain(rows(0), rows(0), 'steps').ids).toEqual(ids(3, 4))
  expect(chain(rows(4), rows(4), 'steps').ids).toEqual(ids(20, 21))
  expect(chain(rows(2, 1), rows(2, 1), 'steps').ids).toEqual(ids(3, 4))
})

test('a circle is told as one, nobody in it is in a chain, and nothing hangs', () => {
  const rows = [row('TST-1'), row('TST-2', ['TST-1', 'TST-4']), row('TST-3', ['TST-2']), row('TST-4', ['TST-3']), row('TST-5', ['TST-4']), row('TST-6', ['TST-5'])]
  expect(circles(linked(rows))).toEqual([ids(2, 3, 4)])
  expect(chain(rows, rows, 'steps').ids).toEqual(ids(5, 6))
  expect(circles(linked([row('TST-1', ['TST-1'])]))).toEqual([ids(1)])
  const big = line(1, 5_000)
  big[0] = row('TST-1', ['TST-5000'])
  expect(circles(linked(big))[0]).toHaveLength(5_000)
  expect(chain(big, big, 'steps').ids).toEqual([])
})

/** As simple as it gets: every way from every issue, one after the other. */
function slow(rows: readonly LinkedRow[], shown: readonly LinkedRow[], measure: Measure): string[] {
  const open = rows.filter((one) => !finishes(one.status_kind))
  const next = (id: string) => open.filter((one) => one.blocked_by?.includes(id)).map((one) => one.id)
  const reach = (from: string, step: (id: string) => string[]) => {
    const seen = new Set<string>()
    const go = (id: string) => {
      for (const one of step(id)) if (!seen.has(one)) { seen.add(one); go(one) }
    }
    go(from)
    return seen
  }
  const isInCircle = (id: string) => reach(id, next).has(id)
  const around = (id: string) => [...next(id), ...open.filter((one) => next(one.id).includes(id)).map((one) => one.id)]
  const counts = new Set(shown.filter((one) => !finishes(one.status_kind)).flatMap(({ id }) => [id, ...reach(id, around)]))
  const free = new Set(open.filter(({ id }) => counts.has(id) && !isInCircle(id)).map(({ id }) => id))
  const by = new Map(open.map((one) => [one.id, one]))
  const weight = (id: string) => {
    const { starts_on, due_on } = by.get(id) ?? {}
    return measure === 'days' && starts_on && due_on ? Math.max(1, daysTo(due_on, starts_on) + 1) : 1
  }
  const length = (way: readonly string[]) => way.reduce((sum, id) => sum + weight(id), 0)
  const urgent = (way: readonly string[]) => by.get(way[0] ?? '')?.priority || 9
  let best: string[] = []
  const isBetter = (way: string[]) => {
    if (length(way) !== length(best)) return length(way) > length(best)
    if (urgent(way) !== urgent(best)) return urgent(way) < urgent(best)
    const at = way.findIndex((id, i) => id !== best[i])
    return at >= 0 && inOrder(way[at] ?? '', best[at] ?? '') < 0
  }
  const go = (way: string[]) => {
    if (way.length > 1 && isBetter(way)) best = way
    for (const id of next(way.at(-1) ?? '')) if (free.has(id)) go([...way, id])
  }
  for (const id of free) go([id])
  return best
}

test('it is the same as a slow, simple search finds on 500 small maps made by chance', () => {
  const found = { chains: 0, circles: 0, longest: 0 }
  for (let seed = 1; seed <= 500; seed++) {
    const next = chance(seed)
    const count = 3 + Math.floor(next() * 9)
    const some = <T,>(of: readonly T[]) => of[Math.floor(next() * of.length)] as T
    const names = Array.from({ length: count }, (_, i) => `${some(['TST', 'OTH'])}-${String(i + 1)}`)
    const days = [null, null, '2026-12-01', '2026-12-05', '2026-12-09']
    const rows = names.map((id, i) =>
      row(id, names.filter((_, other) => (other < i ? next() < 0.3 : next() < 0.03)), {
        priority: Math.floor(next() * 5), status_kind: next() < 0.15 ? 'done' : 'todo', starts_on: some(days), due_on: some(days),
      }))
    const shown = rows.filter(() => next() < 0.5)
    for (const measure of ['steps', 'days'] as const) {
      const got: Chain = chain(rows, shown, measure)
      expect(got.ids, `map ${String(seed)}, ${measure}`).toEqual(slow(rows, shown, measure))
      if (got.ids.length > 0) found.chains++
      found.longest = Math.max(found.longest, got.ids.length)
    }
    found.circles += circles(linked(rows)).length
  }
  // Else it would be the same because there was nothing to find.
  expect(found.chains).toBeGreaterThan(500)
  expect(found.circles).toBeGreaterThan(50)
  expect(found.longest).toBeGreaterThan(4)
})

test('5,000 issues with 3,000 lines are searched in under 50 ms', () => {
  const next = chance(7)
  const by = new Map<number, string[]>()
  for (let i = 0; i < 3_000; i++) {
    const to = 2 + Math.floor(next() * 4_998)
    by.set(to, [...(by.get(to) ?? []), `TST-${String(1 + Math.floor(next() * (to - 1)))}`])
  }
  const rows = Array.from({ length: 5_000 }, (_, i) => row(`TST-${String(i + 1)}`, by.get(i + 1), { starts_on: '2026-12-01', due_on: '2026-12-09' }))
  // The fastest of ten: a busy computer makes some of them slow, and never all.
  const took = Array.from({ length: 10 }, () => {
    const began = performance.now()
    expect(chain(rows, rows, 'days').ids.length).toBeGreaterThan(2)
    return performance.now() - began
  })
  expect(Math.min(...took)).toBeLessThan(50)
})

test('a circle that a new line would make is told in the words of the core', () => {
  const rows = [...line(1, 4), row('TST-9')]
  expect(circleMade(rows, { from: 'TST-9', to: 'TST-1' })).toBeNull()
  expect(circleMade(rows, { from: 'TST-1', to: 'TST-4' })).toBeNull()
  expect(circleMade(rows, { from: 'TST-2', to: 'TST-1' })).toBe('That would make a circle: TST-2 blocks TST-1, which blocks TST-2.')
  expect(circleMade(rows, { from: 'TST-4', to: 'TST-1' })).toBe('That would make a circle: TST-4 blocks TST-1, which blocks TST-2, which blocks TST-3, which blocks TST-4.')
  expect(circleMade(rows, { from: 'TST-4', to: 'TST-4' })).toBe("TST-4 can't block itself.")
  // The core goes through finished ones too.
  const done = [row('TST-1'), row('TST-2', ['TST-1'], { status_kind: 'done' }), row('TST-3', ['TST-2'])]
  expect(circleMade(done, { from: 'TST-3', to: 'TST-1' })).toContain('which blocks TST-3.')
  const core = readFileSync(join(import.meta.dirname, '../../../../crates/core/src/relations.rs'), 'utf8')
  for (const words of ['"That would make a circle: {} {verb} {}"', '", which {verb} "', '"{} can\'t {what} itself."']) expect(core).toContain(words)
})
