import { expect, test } from 'vitest'
import type { Answered } from '../../store/store.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { RowsPage } from '../../wire/RowsPage.ts'
import { AT_ONCE, rowsOf, type These } from './titles.ts'

const ids = (count: number) => Array.from({ length: count }, (_, i) => `TST-${String(i + 1)}`)

/** A server that knows these issues, and what of it has arrived. */
function made() {
  const here = new Map<string, Answered<RowsPage>>()
  const nothing: Answered<RowsPage> = { answer: undefined, problem: undefined, isGone: false }
  return {
    answered: (part: These) => here.get(JSON.stringify(part)) ?? nothing,
    arrives: (parts: readonly These[], gone: readonly string[] = []) => {
      for (const part of parts) {
        const rows = part.window.rows.these.filter((id) => !gone.includes(id)).map((id) => ({ id, title: `Title of ${id}` }) as IssueRow)
        here.set(JSON.stringify(part), { ...nothing, data: 0, answer: { rows, gone: [...gone], at: 1 } })
      }
    },
  }
}

test('what the server gives in one go is asked for, and no empty question', () => {
  const read = rowsOf(made().answered)
  expect(read([], 0).parts).toEqual([])
  for (const [count, parts] of [[1, [1]], [AT_ONCE, [1_000]], [AT_ONCE + 1, [1_000, 1]], [2_500, [1_000, 1_000, 500]]] as const) {
    expect(read(ids(count), 0).parts.map(({ window }) => window.rows.these.length)).toEqual(parts)
  }
})

test('the same issue number in a backup never borrows a title from before', () => {
  let server = made()
  const read = rowsOf((part) => server.answered(part))
  server.arrives(read(ids(3), 0).parts)
  expect(read(ids(3), 0).rows.get('TST-3')?.title).toBe('Title of TST-3')
  server = made()
  expect(read(ids(3), 1).rows.size).toBe(0)
})

test('the titles that are there stay while more come, and one that went into the trash has none', () => {
  const server = made()
  const read = rowsOf(server.answered)
  server.arrives(read(ids(3), 0).parts)
  const three = read(ids(3), 0)
  expect(three.rows.get('TST-3')?.title).toBe('Title of TST-3')
  // The same object as long as nothing is new.
  expect(read(ids(3), 0)).toBe(three)
  const more = read(ids(5), 0)
  expect([...more.rows.keys()]).toEqual(ids(3))
  server.arrives(more.parts, ['TST-2'])
  expect([...read(ids(5), 0).rows.keys()]).toEqual(['TST-1', 'TST-3', 'TST-4', 'TST-5'])
})
