import { afterEach, expect, test, vi } from 'vitest'
import { Listed, row } from '../../store/listed.ts'
import { Store } from '../../store/store.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { finishedNow, follow, nothingYet, type Finished } from './finished.ts'

// What was finished comes in pages. The server counts a thousand to a page, and here it is three.

const LIMIT = 3
/** Longer ago than the window has them by itself. */
const LONG_AGO = Date.now() - 30 * 24 * 60 * 60_000
const id = (number: number) => `TST-${String(number)}`
const finished = (number: number, at = LONG_AGO - number * 1_000) => row(id(number), { status: 4, status_kind: 'done', finished_at: at })
/** The first of them was finished last. */
const finishedOnes = (count: number) => Array.from({ length: count }, (_, i) => finished(i + 1))
const upTo = (count: number) => Array.from({ length: count }, (_, i) => id(i + 1))
const sorted = (ids: readonly string[]) => ids.toSorted((one, other) => Number(one.slice(4)) - Number(other.slice(4)))
const waitFor = (so: () => void) => vi.waitFor(so, { timeout: 4_000, interval: 1 })

const ends: (() => void)[] = []
afterEach(() => {
  for (const end of ends.splice(0)) end()
  vi.useRealTimers()
})

/** What the list does with it: it looks at each news of the store, and follows what it shows. */
async function shown(rows: readonly IssueRow[]) {
  const server = new Listed(rows)
  const store = new Store(server, { first: 2, longest: 5, typing: 5 })
  store.start()
  await waitFor(() => { expect(store.standing().is).toBe('here') })
  let now: Finished = nothingYet
  let end = () => {}
  /** All that somebody saw, one after the other. */
  const seen: string[][] = []
  const look = () => {
    const next = finishedNow(store, now, LIMIT)
    if (next === now) return
    now = next
    seen.push(now.rows.map((one) => one.id))
    end()
    end = follow(store, now, LIMIT)
  }
  ends.push(store.subscribe(look), () => { end() }, () => { store.close() })
  look()
  const asked = () => server.sent.flatMap(({ op }) => (typeof op === 'object' && 'window' in op && typeof op.window === 'object' && 'rows' in op.window && 'finished' in op.window.rows ? [op.window.rows.finished.before] : []))
  return { server, store, seen, ids: () => now.rows.map((one) => one.id), titleOf: (of: string) => now.rows.find((one) => one.id === of)?.title, begins: () => now.begins, asked }
}

test('all of them come, one page after the other', async () => {
  const { ids, begins } = await shown(finishedOnes(8))
  await waitFor(() => { expect(ids()).toEqual(upTo(8)) })
  expect(begins()).toEqual([null, LONG_AGO - 3_000, LONG_AGO - 6_000])
})

test('one that was just finished pushes the others down, and none is lost between two pages', async () => {
  const { server, seen, ids, titleOf } = await shown([...finishedOnes(8), row('TST-9')])
  await waitFor(() => { expect(ids()).toEqual(upTo(8)) })
  const before = seen.length
  server.change('TST-9', { status_kind: 'done', finished_at: Date.now() })
  server.change('TST-1', { title: 'Another title' })
  await waitFor(() => { expect(titleOf('TST-1')).toBe('Another title') })
  await waitFor(() => { expect(sorted(ids())).toEqual(upTo(9)) })
  // Nobody who reads further down sees the list get shorter, not even for a moment.
  for (const all of seen.slice(before)) expect(sorted(all)).toEqual(expect.arrayContaining(upTo(8)))
})

test('one that is opened again goes, and nothing is there twice or lost', async () => {
  const { server, seen, ids, begins } = await shown(finishedOnes(8))
  await waitFor(() => { expect(ids()).toEqual(upTo(8)) })
  const before = seen.length
  server.change('TST-2', { status_kind: 'todo', finished_at: null })
  const others = upTo(8).filter((one) => one !== 'TST-2')
  await waitFor(() => {
    expect(sorted(ids())).toEqual(others)
    expect(begins()).toEqual([null, LONG_AGO - 4_000, LONG_AGO - 7_000])
  })
  for (const all of seen.slice(before)) expect(sorted(all)).toEqual(others)
})

test('those that were finished in the same moment stay together, and none of them is lost', async () => {
  const at = LONG_AGO - 3_000
  const { server, ids, titleOf } = await shown([finished(1), finished(2), ...[3, 4, 5].map((one) => finished(one, at)), finished(6), finished(7), row('TST-8')])
  await waitFor(() => { expect(ids()).toEqual(upTo(7)) })
  server.change('TST-8', { status_kind: 'done', finished_at: Date.now() })
  server.change('TST-1', { title: 'Another title' })
  await waitFor(() => { expect(titleOf('TST-1')).toBe('Another title') })
  await waitFor(() => { expect(sorted(ids())).toEqual(upTo(8)) })
  // More of one moment than a page has.
  const { ids: many } = await shown(Array.from({ length: 7 }, (_, i) => finished(i + 1, at)))
  await waitFor(() => { expect(many()).toEqual(upTo(7)) })
})

test('while a page is on its way, what was in it stays, and what is newer shows', async () => {
  const { server, store, ids, titleOf, asked } = await shown([...finishedOnes(8), row('TST-9')])
  await waitFor(() => { expect(ids()).toEqual(upTo(8)) })
  server.change('TST-9', { status_kind: 'done', finished_at: Date.now() })
  await waitFor(() => { expect(store.row('TST-9')?.status_kind).toBe('done') })
  const before = asked().length
  server.byHand.add('rows')
  server.change('TST-1', { title: 'Another title' })
  const held = (has: string) => server.held.find(({ call }) => JSON.stringify(call.op).includes(has))
  await waitFor(() => { expect(held('"before":null')).toBeDefined() })
  // The row by itself is asked for in the same breath.
  for (const one of [...server.held]) one.answer()
  await waitFor(() => { expect(titleOf('TST-1')).toBe('Another title') })
  await waitFor(() => { expect(asked().length).toBe(before + 2) })
  expect(asked().at(-1)).toBe(LONG_AGO - 2_000)
  expect(sorted(ids())).toEqual(upTo(9))
  server.byHand.delete('rows')
  for (const one of [...server.held]) one.answer()
  await waitFor(() => { expect(asked().length).toBe(before + 4) })
  await waitFor(() => { expect(sorted(ids())).toEqual(upTo(9)) })
})

test('a page is asked for again by itself, if nothing in it moved', async () => {
  const { server, seen, ids, titleOf, asked } = await shown([...finishedOnes(8), row('TST-9')])
  await waitFor(() => { expect(ids()).toEqual(upTo(8)) })
  expect(asked()).toHaveLength(3)
  server.change('TST-5', { title: 'Another title' })
  await waitFor(() => { expect(titleOf('TST-5')).toBe('Another title') })
  expect(asked().slice(3)).toEqual([LONG_AGO - 3_000])
  // What is about none of them asks for nothing, and draws nothing.
  const before = seen.length
  server.change('TST-9', { title: 'Something else' })
  server.change('TST-1', { title: 'The first' })
  await waitFor(() => { expect(titleOf('TST-1')).toBe('The first') })
  expect(asked().slice(4)).toEqual([null])
  expect(seen).toHaveLength(before + 1)
})
