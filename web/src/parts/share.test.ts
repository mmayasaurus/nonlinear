import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { left, renew, SHARE, spend, waitForTurn } from './share.ts'

beforeEach(() => {
  vi.useFakeTimers()
  renew()
})
afterEach(() => {
  vi.useRealTimers()
})

test('what is spent is gone for three seconds, for everybody', () => {
  expect(left()).toBe(SHARE)
  spend(100)
  spend(300)
  expect(left()).toBe(100)
  vi.advanceTimersByTime(2_900)
  expect(left()).toBe(100)
  vi.advanceTimersByTime(200)
  expect(left()).toBe(SHARE)
})

/** Waits as a text does, and takes so long when it is told. */
const text = (name: string, took: number, said: string[]) =>
  waitForTurn(() => {
    said.push(name)
    // It is drawn a moment after it was told.
    setTimeout(() => {
      spend(took)
    }, 100)
  })

test('one at a time gets its turn, and after a long one the page rests', () => {
  const said: string[] = []
  spend(SHARE)
  for (const name of ['a', 'b', 'c']) text(name, 400, said)
  vi.advanceTimersByTime(2_900)
  expect(said).toEqual([])
  vi.advanceTimersByTime(300)
  expect(said).toEqual(['a'])
  // It has begun anew, so for the next one there is a bit left, but not all.
  expect(left()).toBe(100)
  vi.advanceTimersByTime(2_600)
  expect(said).toEqual(['a'])
  vi.advanceTimersByTime(500)
  expect(said).toEqual(['a', 'b'])
  vi.advanceTimersByTime(3_200)
  expect(said).toEqual(['a', 'b', 'c'])
})

test('short ones follow each other soon, but never two at once', () => {
  const said: string[] = []
  for (const name of ['a', 'b', 'c']) text(name, 10, said)
  vi.advanceTimersByTime(60)
  expect(said).toEqual(['a'])
  // It is told, but not drawn yet.
  vi.advanceTimersByTime(60)
  expect(said).toEqual(['a'])
  vi.advanceTimersByTime(600)
  expect(said).toEqual(['a', 'b', 'c'])
})

test('a second try waits until no first one is left, and until nothing was drawn for three seconds', () => {
  const said: string[] = []
  const again = waitForTurn(() => said.push('again'), true)
  for (const name of ['a', 'b']) text(name, 10, said)
  // The short ones first, although it came before them.
  vi.advanceTimersByTime(400)
  expect(said).toEqual(['a', 'b'])
  // Then the page is at rest, and it still waits: its try can take long.
  vi.advanceTimersByTime(2_500)
  expect(said).toEqual(['a', 'b'])
  vi.advanceTimersByTime(400)
  expect(said).toEqual(['a', 'b', 'again'])
  // One that goes away waits no longer.
  const other = waitForTurn(() => said.push('other'), true)
  other()
  again()
  vi.advanceTimersByTime(100)
  expect(vi.getTimerCount()).toBe(0)
})

test('whoever goes away waits no longer, and holds up nobody', () => {
  const said: string[] = []
  const leave = ['a', 'b', 'c'].map((name) => waitForTurn(() => said.push(name)))
  leave[1]?.()
  vi.advanceTimersByTime(60)
  expect(said).toEqual(['a'])
  // "a" goes before it is drawn, so it never says what it spent.
  vi.advanceTimersByTime(1_000)
  expect(said).toEqual(['a'])
  leave[0]?.()
  vi.advanceTimersByTime(60)
  expect(said).toEqual(['a', 'c'])
  leave[2]?.()
  expect(vi.getTimerCount()).toBeLessThan(2)
  vi.advanceTimersByTime(100)
  expect(vi.getTimerCount()).toBe(0)
})
