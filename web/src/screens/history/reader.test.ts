import { expect, test } from 'vitest'
import type { Answered } from '../../store/store.ts'
import type { HistoryLine } from '../../wire/HistoryLine.ts'
import { MOST, reader, type Part } from './reader.ts'

const line = (event: number): HistoryLine => ({
  event, step: event, at: event, by: 'owner', by_person: false, imported: false, issue: 'TST-1', what: 'issue.title', before: null, after: null, together: 0,
  can_undo: true, undone: false, undone_by: null, outside: false, why_not: null,
})

/** A server with so many events, and what of it has arrived. */
function made(newest: number) {
  let all = Array.from({ length: newest }, (_, i) => line(newest - i))
  const here = new Map<string, Answered<HistoryLine[]>>()
  const nothing: Answered<HistoryLine[]> = { answer: undefined, problem: undefined, isGone: false }
  const key = (part: Part) => JSON.stringify(part)
  return {
    answered: (part: Part) => here.get(key(part)) ?? nothing,
    arrives: (parts: readonly Part[]) => {
      for (const part of parts) {
        const { before, limit } = part.window.history
        here.set(key(part), { ...nothing, data: 0, answer: all.filter(({ event }) => event < (before ?? Infinity)).slice(0, limit) })
      }
    },
    fails: (part: Part, problem: string) => here.set(key(part), { ...nothing, problem }),
    happens: () => {
      all = [line(all.length + 1), ...all]
    },
  }
}

test('one line more is asked for than is shown, so it is known whether there are earlier ones', () => {
  for (const [there, hasMore] of [[99, false], [100, false], [101, true]] as const) {
    const server = made(there)
    const read = reader(server.answered)
    const first = read(null, 'everyone', 100, 0)
    expect(first).toMatchObject({ lines: [], isLoading: true, hasMore: false })
    server.arrives(first.parts)
    const now = read(null, 'everyone', 100, 0)
    expect(now.lines).toHaveLength(Math.min(there, 100))
    expect(now).toMatchObject({ hasMore, isLoading: false })
    // The same object as long as nothing is new.
    expect(read(null, 'everyone', 100, 0)).toBe(now)
  }
})

test('the lines stay while more are on their way, and never those of somebody else', () => {
  const server = made(250)
  const read = reader(server.answered)
  server.arrives(read(null, 'everyone', 100, 0).parts)
  read(null, 'everyone', 100, 0)
  const more = read(null, 'everyone', 200, 0)
  expect(more.lines).toHaveLength(100)
  expect(more).toMatchObject({ isLoading: true, hasMore: true })
  server.arrives(more.parts)
  expect(read(null, 'everyone', 200, 0).lines).toHaveLength(200)
  expect(read(null, 'agents', 100, 0)).toMatchObject({ lines: [], isLoading: true })
})

test('after going back to a backup the history starts again even if the first read fails', () => {
  let server = made(2)
  const read = reader((part) => server.answered(part))
  server.arrives(read(null, 'everyone', 1, 0).parts)
  expect(read(null, 'everyone', 1, 0).lines).toHaveLength(1)
  expect(read(null, 'everyone', 1, 1).lines).toHaveLength(0)
  server = made(1)
  const waiting = read(null, 'everyone', 1, 1)
  expect(waiting).toMatchObject({ lines: [], isLoading: true, hasMore: false })
  const [part] = waiting.parts
  if (!part) throw new Error('nothing was asked')
  server.fails(part, 'Try again.')
  expect(read(null, 'everyone', 1, 1)).toMatchObject({ lines: [], isLoading: false, problem: 'Try again.' })
})

test('a long history comes in parts without a gap, also when something new comes on top', () => {
  const server = made(MOST + 300)
  const read = reader(server.answered)
  const count = MOST + 200
  const whole = () => {
    for (let i = 0; i < 3; i++) server.arrives(read(null, 'everyone', count, 0).parts)
    return read(null, 'everyone', count, 0)
  }
  const events = () => whole().lines.map(({ event }) => event)
  expect(events()).toEqual(Array.from({ length: count }, (_, i) => MOST + 300 - i))
  expect(whole().parts).toHaveLength(2)
  server.happens()
  // The first part is here again before the second one, which begins one line higher now.
  server.arrives(read(null, 'everyone', count, 0).parts.slice(0, 1))
  expect(read(null, 'everyone', count, 0).lines).toHaveLength(count)
  expect(events()).toEqual(Array.from({ length: count }, (_, i) => MOST + 301 - i))
})

test('why it can’t be read is said, and nothing seems to be on its way then', () => {
  const server = made(5)
  const read = reader(server.answered)
  const [part] = read('TST-1', 'everyone', 100, 0).parts
  if (!part) throw new Error('nothing was asked')
  server.fails(part, 'The disk is full.')
  expect(read('TST-1', 'everyone', 100, 0)).toMatchObject({ lines: [], isLoading: false, problem: 'The disk is full.' })
})
